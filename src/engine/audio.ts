import { CONFIG } from '../config.ts';
import { clamp, hash, voiceText } from './util.ts';

/**
 * All sound is synthesized live with the Web Audio API – no sound files.
 * (Written by an AI, of course.)
 */

export type SfxName =
  | 'click' | 'type' | 'glitch' | 'boot' | 'install' | 'correct' | 'wrong' | 'buzz' | 'lock' | 'tick'
  | 'whoosh' | 'pop' | 'boom' | 'crackle' | 'launch' | 'fanfare' | 'drumroll' | 'coin' | 'stamp'
  | 'thud' | 'perfect' | 'beep' | 'error' | 'sparkle' | 'shatter' | 'join' | 'swoosh-up' | 'tada' | 'bell'
  | 'whistle' | 'bump' | 'kick' | 'freeze' | 'cheer';

export type TrackName = 'lounge' | 'groove' | 'synthwave' | 'chiptune' | 'tension' | 'finale';

/** A running engine sound (see AudioEngine.motor). */
export interface Motor {
  /** speed 0 … ~1.4 (1 = top speed), boost 0 … 1. */
  set(speed: number, boost: number, vol?: number): void;
  stop(): void;
}

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12); // MIDI → Hz

export class AudioEngine {
  ctx: AudioContext | null = null;
  private master!: GainNode;
  private sfxBus!: GainNode;
  private musicBus!: GainNode;
  private voiceBus!: GainNode;
  private analyser!: AnalyserNode;
  private analyserData!: Uint8Array<ArrayBuffer>;
  private noiseBuf!: AudioBuffer;
  private reverb!: ConvolverNode;
  private reverbSend!: GainNode;
  muted = false;

  // music sequencer
  private track: TrackName | null = null;
  private seqTimer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private musicGain = 1;
  private trackT0 = 0;
  private bpm = 120;

  // voice
  private voiceManifest: Record<string, string> | null = null;
  private voiceSource: AudioBufferSourceNode | null = null;
  private fakeMouthUntil = 0;
  private speakingToken = 0;

  /** Must be called from a user gesture (key press / click). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state === 'suspended') void this.ctx.resume();
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.master = ctx.createGain();
    this.master.gain.value = 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    this.master.connect(comp).connect(ctx.destination);

    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = CONFIG.audio.sfxVolume;
    this.sfxBus.connect(this.master);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = CONFIG.audio.music ? CONFIG.audio.musicVolume : 0;
    this.musicBus.connect(this.master);
    this.voiceBus = ctx.createGain();
    this.voiceBus.gain.value = 1;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyserData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.voiceBus.connect(this.analyser);
    this.voiceBus.connect(this.master);

    // white noise buffer
    const len = ctx.sampleRate * 2;
    this.noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = this.noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;

    // simple synthetic reverb (decaying noise impulse)
    this.reverb = ctx.createConvolver();
    const irLen = Math.floor(ctx.sampleRate * 1.8);
    const ir = ctx.createBuffer(2, irLen, ctx.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const c = ir.getChannelData(ch);
      for (let i = 0; i < irLen; i++) c[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / irLen, 3);
    }
    this.reverb.buffer = ir;
    this.reverbSend = ctx.createGain();
    this.reverbSend.gain.value = 0.25;
    this.reverbSend.connect(this.reverb).connect(this.master);

    void this.loadVoiceManifest();
  }

  setMuted(m: boolean): void {
    this.muted = m;
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 1, this.ctx.currentTime, 0.05);
  }

  // ───────────────────────────── helpers ─────────────────────────────

  private env(g: GainNode, t: number, a: number, peak: number, d: number, sustain = 0, r = 0.05) {
    g.gain.cancelScheduledValues(t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + a);
    g.gain.exponentialRampToValueAtTime(Math.max(0.0001, sustain || 0.0001), t + a + d);
    if (sustain) g.gain.exponentialRampToValueAtTime(0.0001, t + a + d + r);
  }

  private osc(type: OscillatorType, freq: number, t: number, dur: number, vol: number, dest: AudioNode, opts: {
    slideTo?: number; attack?: number; detune?: number; filter?: number; q?: number;
  } = {}) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(Math.max(1, opts.slideTo), t + dur);
    if (opts.detune) o.detune.value = opts.detune;
    const g = ctx.createGain();
    this.env(g, t, opts.attack ?? 0.005, vol, dur);
    let node: AudioNode = o;
    if (opts.filter) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.filter;
      f.Q.value = opts.q ?? 1;
      node.connect(f);
      node = f;
    }
    node.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.1);
    return o;
  }

  private noise(t: number, dur: number, vol: number, dest: AudioNode, opts: {
    type?: BiquadFilterType; freq?: number; freqTo?: number; q?: number; attack?: number;
  } = {}) {
    const ctx = this.ctx!;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuf;
    src.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = opts.type ?? 'lowpass';
    f.frequency.setValueAtTime(opts.freq ?? 8000, t);
    if (opts.freqTo) f.frequency.exponentialRampToValueAtTime(opts.freqTo, t + dur);
    f.Q.value = opts.q ?? 0.7;
    const g = ctx.createGain();
    this.env(g, t, opts.attack ?? 0.002, vol, dur);
    src.connect(f).connect(g).connect(dest);
    src.start(t, Math.random() * 1.5);
    src.stop(t + dur + 0.1);
  }

  /**
   * A continuous engine hum for a kart (racing game). `pan` −1 … 1.
   * Returns null while audio is still locked.
   */
  motor(pan = 0): Motor | null {
    const ctx = this.ctx;
    if (!ctx) return null;
    const t = ctx.currentTime;
    const a = ctx.createOscillator();
    const b = ctx.createOscillator();
    a.type = 'sawtooth';
    b.type = 'square';
    a.frequency.value = 50;
    b.frequency.value = 25;
    b.detune.value = 7;
    const wob = ctx.createOscillator();
    const wobGain = ctx.createGain();
    wob.frequency.value = 9;
    wobGain.gain.value = 3;
    wob.connect(wobGain);
    wobGain.connect(a.frequency);
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 400;
    f.Q.value = 2;
    const g = ctx.createGain();
    g.gain.value = 0;
    const sub = ctx.createGain();
    sub.gain.value = 0.6;
    const p = ctx.createStereoPanner();
    p.pan.value = pan;
    a.connect(f);
    b.connect(sub).connect(f);
    f.connect(g).connect(p).connect(this.sfxBus);
    a.start(t);
    b.start(t);
    wob.start(t);
    let stopped = false;
    return {
      set(speed: number, boost: number, vol = 1) {
        if (stopped) return;
        const now = ctx.currentTime;
        const s = Math.max(0, speed);
        const freq = 42 + s * 105 + boost * 40;
        a.frequency.setTargetAtTime(freq, now, 0.08);
        b.frequency.setTargetAtTime(freq / 2, now, 0.08);
        f.frequency.setTargetAtTime(280 + s * 1300 + boost * 900, now, 0.08);
        wob.frequency.setTargetAtTime(7 + s * 18, now, 0.1);
        g.gain.setTargetAtTime((0.035 + Math.min(1, s) * 0.05 + boost * 0.03) * vol, now, 0.1);
      },
      stop() {
        if (stopped) return;
        stopped = true;
        const now = ctx.currentTime;
        g.gain.setTargetAtTime(0, now, 0.08);
        for (const o of [a, b, wob]) o.stop(now + 0.5);
      },
    };
  }

  // ───────────────────────────── SFX ─────────────────────────────

  play(name: SfxName, opts: { vol?: number; pitch?: number; delay?: number } = {}): void {
    if (!this.ctx) return;
    const t = this.ctx.currentTime + 0.005 + (opts.delay ?? 0);
    const v = opts.vol ?? 1;
    const p = opts.pitch ?? 1;
    const out = this.sfxBus;
    switch (name) {
      case 'click':
        this.osc('square', 1400 * p, t, 0.03, 0.15 * v, out);
        break;
      case 'type':
        this.noise(t, 0.025, 0.25 * v, out, { type: 'highpass', freq: 2500 + Math.random() * 2500 });
        this.osc('square', (180 + Math.random() * 60) * p, t, 0.02, 0.05 * v, out);
        break;
      case 'glitch':
        for (let i = 0; i < 7; i++) {
          const tt = t + i * 0.045 + Math.random() * 0.02;
          this.osc('square', (80 + Math.random() * 1600) * p, tt, 0.04, 0.12 * v, out, { slideTo: 60 + Math.random() * 2000 });
          this.noise(tt, 0.03, 0.15 * v, out, { type: 'bandpass', freq: 500 + Math.random() * 6000, q: 4 });
        }
        break;
      case 'boot':
        this.osc('sine', 110 * p, t, 0.9, 0.25 * v, out, { slideTo: 880 * p, attack: 0.05 });
        [523, 659, 784, 1047].forEach((f, i) => this.osc('triangle', f * p, t + 0.75 + i * 0.07, 0.5, 0.15 * v, out));
        break;
      case 'install':
        [784, 988, 1175, 1568].forEach((f, i) => this.osc('sine', f * p, t + i * 0.06, 0.3, 0.14 * v, out));
        break;
      case 'correct':
        this.osc('triangle', 660 * p, t, 0.18, 0.3 * v, out);
        this.osc('triangle', 990 * p, t + 0.12, 0.45, 0.3 * v, out);
        this.osc('sine', 1320 * p, t + 0.12, 0.45, 0.12 * v, out);
        break;
      case 'wrong': {
        // sad trombone "wah wah wah waaah"
        const notes = [311, 294, 277, 262];
        notes.forEach((f, i) => {
          const last = i === notes.length - 1;
          this.osc('sawtooth', f * p, t + i * 0.32, last ? 0.9 : 0.28, 0.22 * v, out, {
            filter: 1100, slideTo: last ? f * 0.94 * p : undefined, attack: 0.03,
          });
        });
        break;
      }
      case 'buzz':
        this.osc('square', 220 * p, t, 0.45, 0.22 * v, out, { filter: 2400 });
        this.osc('square', 233 * p, t, 0.45, 0.22 * v, out, { filter: 2400 });
        break;
      case 'lock':
        this.osc('sine', 900 * p, t, 0.12, 0.35 * v, out, { slideTo: 300 });
        this.noise(t, 0.04, 0.2 * v, out, { type: 'highpass', freq: 3000 });
        break;
      case 'tick':
        this.osc('square', 2000 * p, t, 0.015, 0.08 * v, out);
        break;
      case 'beep':
        this.osc('sine', 880 * p, t, 0.15, 0.3 * v, out);
        break;
      case 'error':
        this.osc('square', 200 * p, t, 0.18, 0.18 * v, out, { filter: 1500 });
        this.osc('square', 150 * p, t + 0.2, 0.3, 0.18 * v, out, { filter: 1500 });
        break;
      case 'whoosh':
        this.noise(t, 0.5, 0.35 * v, out, { type: 'bandpass', freq: 300 * p, freqTo: 3000 * p, q: 2, attack: 0.15 });
        break;
      case 'swoosh-up':
        this.noise(t, 0.7, 0.3 * v, out, { type: 'bandpass', freq: 200 * p, freqTo: 6000 * p, q: 3, attack: 0.3 });
        this.osc('sine', 200 * p, t, 0.7, 0.1 * v, out, { slideTo: 1200 * p, attack: 0.3 });
        break;
      case 'pop':
        this.osc('sine', 700 * p, t, 0.12, 0.6 * v, out, { slideTo: 120 });
        this.noise(t, 0.05, 0.3 * v, out, { type: 'highpass', freq: 1500 });
        break;
      case 'boom': {
        this.osc('sine', 90 * p, t, 0.8, 0.8 * v, out, { slideTo: 35 });
        this.noise(t, 1.6, 0.6 * v, out, { type: 'lowpass', freq: 3000 * p, freqTo: 120, attack: 0.003 });
        const send = this.ctx.createGain();
        send.gain.value = 0.6;
        send.connect(this.reverbSend);
        this.noise(t, 1.2, 0.4 * v, send, { type: 'lowpass', freq: 1500, freqTo: 100 });
        break;
      }
      case 'crackle':
        for (let i = 0; i < 26; i++) {
          this.noise(t + 0.05 + Math.random() * 1.0, 0.012, (0.1 + Math.random() * 0.25) * v, out, {
            type: 'highpass', freq: 2500 + Math.random() * 4000,
          });
        }
        break;
      case 'launch':
        this.osc('sine', 500 * p, t, 0.9, 0.08 * v, out, { slideTo: 2200 * p, attack: 0.05 });
        this.noise(t, 0.9, 0.12 * v, out, { type: 'bandpass', freq: 800, freqTo: 4000, q: 1.5, attack: 0.05 });
        break;
      case 'fanfare': {
        const seq: [number, number, number][] = [
          [67, 0, 0.14], [67, 0.15, 0.14], [67, 0.3, 0.14], [72, 0.45, 0.7],
          [67, 0.45, 0.7], [76, 0.45, 0.7], [79, 1.15, 1.2], [72, 1.15, 1.2], [76, 1.15, 1.2],
        ];
        for (const [n, dt, d] of seq) {
          this.osc('sawtooth', NOTE(n) * p, t + dt, d, 0.12 * v, out, { filter: 2600, attack: 0.02, detune: -6 });
          this.osc('sawtooth', NOTE(n) * p, t + dt, d, 0.12 * v, out, { filter: 2600, attack: 0.02, detune: 6 });
        }
        break;
      }
      case 'tada':
        [60, 64, 67, 72].forEach((n) => {
          this.osc('triangle', NOTE(n) * p, t, 0.08, 0.2 * v, out);
          this.osc('sawtooth', NOTE(n + 12) * p, t + 0.12, 1.1, 0.07 * v, out, { filter: 3000 });
        });
        break;
      case 'drumroll':
        for (let i = 0; i < 40; i++) {
          const tt = t + i * 0.05;
          this.noise(tt, 0.06, (0.08 + 0.3 * (i / 40)) * v, out, { type: 'bandpass', freq: 1800, q: 0.8 });
        }
        this.noise(t + 2.0, 0.8, 0.6 * v, out, { type: 'lowpass', freq: 5000, freqTo: 800 }); // cymbal-ish
        this.osc('sine', 80, t + 2.0, 0.5, 0.6 * v, out, { slideTo: 40 });
        break;
      case 'coin':
        this.osc('square', 988 * p, t, 0.08, 0.12 * v, out);
        this.osc('square', 1319 * p, t + 0.08, 0.35, 0.12 * v, out);
        break;
      case 'stamp':
        this.osc('sine', 140 * p, t, 0.25, 0.8 * v, out, { slideTo: 50 });
        this.noise(t, 0.12, 0.5 * v, out, { type: 'lowpass', freq: 1800 });
        break;
      case 'thud':
        this.osc('sine', 180 * p, t, 0.18, 0.6 * v, out, { slideTo: 70 });
        this.noise(t, 0.06, 0.25 * v, out, { type: 'lowpass', freq: 900 });
        break;
      case 'perfect':
        [1047, 1319, 1568, 2093].forEach((f, i) => this.osc('sine', f * p, t + i * 0.05, 0.35, 0.15 * v, out));
        break;
      case 'sparkle':
        for (let i = 0; i < 6; i++) this.osc('sine', (1800 + Math.random() * 2400) * p, t + i * 0.04, 0.2, 0.06 * v, out);
        break;
      case 'shatter':
        this.noise(t, 1.2, 0.6 * v, out, { type: 'highpass', freq: 1200, freqTo: 6000 });
        for (let i = 0; i < 14; i++) {
          this.osc('sine', 2000 + Math.random() * 4000, t + Math.random() * 0.8, 0.12, 0.08 * v, out);
        }
        this.osc('sine', 120, t, 0.6, 0.5 * v, out, { slideTo: 40 });
        break;
      case 'join':
        [523, 784, 1047].forEach((f, i) => this.osc('square', f * p, t + i * 0.07, 0.12, 0.1 * v, out, { filter: 4000 }));
        break;
      case 'whistle': {
        // referee's pea whistle: a high tone with a fast trill
        const ctx = this.ctx;
        const len = 0.5;
        const o = ctx.createOscillator();
        o.type = 'triangle';
        o.frequency.setValueAtTime(2750 * p, t);
        const lfo = ctx.createOscillator();
        lfo.frequency.value = 31;
        const depth = ctx.createGain();
        depth.gain.value = 230 * p;
        lfo.connect(depth).connect(o.frequency);
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.16 * v, t + 0.02);
        g.gain.setValueAtTime(0.16 * v, t + len - 0.08);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        o.connect(g).connect(out);
        o.start(t);
        lfo.start(t);
        o.stop(t + len + 0.05);
        lfo.stop(t + len + 0.05);
        this.noise(t, len, 0.05 * v, out, { type: 'bandpass', freq: 3200, q: 3, attack: 0.02 });
        break;
      }
      case 'bump':
        // rubbery "boing" when two cars hit each other
        this.osc('sine', 260 * p, t, 0.2, 0.5 * v, out, { slideTo: 95 * p });
        this.osc('square', 130 * p, t, 0.07, 0.1 * v, out, { filter: 900 });
        this.noise(t, 0.05, 0.2 * v, out, { type: 'lowpass', freq: 1200 });
        break;
      case 'kick':
        this.osc('sine', 170 * p, t, 0.14, 0.7 * v, out, { slideTo: 55 });
        this.noise(t, 0.06, 0.45 * v, out, { type: 'bandpass', freq: 1700 * p, q: 1.4 });
        break;
      case 'freeze':
        this.osc('sine', 3200 * p, t, 0.7, 0.12 * v, out, { slideTo: 500 * p });
        this.osc('triangle', 1600 * p, t + 0.05, 0.6, 0.08 * v, out, { slideTo: 3000 * p });
        this.noise(t, 0.7, 0.28 * v, out, { type: 'highpass', freq: 3500, freqTo: 9000, attack: 0.02 });
        for (let i = 0; i < 8; i++) this.osc('sine', (2500 + Math.random() * 3500) * p, t + 0.1 + i * 0.06, 0.25, 0.05 * v, out);
        break;
      case 'cheer': {
        // a stadium crowd: a swell of noise plus lots of little "yaaay"s
        this.noise(t, 2.6, 0.3 * v, out, { type: 'bandpass', freq: 900, q: 0.6, attack: 0.25 });
        this.noise(t, 2.2, 0.16 * v, out, { type: 'bandpass', freq: 2400, q: 0.9, attack: 0.3 });
        for (let i = 0; i < 18; i++) {
          const tt = t + Math.random() * 1.3;
          const f0 = (330 + Math.random() * 520) * p;
          this.osc('sawtooth', f0, tt, 0.3 + Math.random() * 0.4, 0.022 * v, out, { filter: 1500, slideTo: f0 * (1.15 + Math.random() * 0.4), attack: 0.06 });
        }
        break;
      }
      case 'bell': {
        // big tower bell: inharmonic partials, the low ones ring longest
        const f = 196 * p;
        const partials: [number, number, number][] = [
          [0.5, 0.32, 5], [1, 0.45, 4], [1.19, 0.22, 3], [1.5, 0.16, 2.6], [2, 0.26, 2.2], [2.52, 0.1, 1.6], [3.01, 0.08, 1.2], [4.16, 0.05, 0.8],
        ];
        for (const [r, a, d] of partials) this.osc('sine', f * r, t, d, a * 0.55 * v, out, { attack: 0.004 });
        this.noise(t, 0.04, 0.18 * v, out, { type: 'bandpass', freq: 2600, q: 2 });
        break;
      }
    }
  }

  // ───────────────────────────── MUSIC ─────────────────────────────

  setMusic(track: TrackName | null, fade = 1.0): void {
    if (!this.ctx) {
      this.track = track;
      return;
    }
    if (track === this.track && this.seqTimer !== null) return;
    const ctx = this.ctx;
    const target = CONFIG.audio.music ? CONFIG.audio.musicVolume : 0;
    this.musicBus.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
    const start = () => {
      this.track = track;
      this.step = 0;
      this.nextStepTime = ctx.currentTime + 0.05;
      this.trackT0 = this.nextStepTime;
      this.bpm = track ? TRACKS[track].bpm : 120;
      if (this.seqTimer !== null) clearInterval(this.seqTimer);
      this.seqTimer = null;
      if (!track) return;
      this.musicBus.gain.cancelScheduledValues(ctx.currentTime);
      this.musicBus.gain.setTargetAtTime(target * this.musicGain, ctx.currentTime, 0.4);
      this.seqTimer = window.setInterval(() => this.schedule(), 25);
    };
    if (this.seqTimer !== null) window.setTimeout(start, fade * 1000);
    else start();
  }

  /** 1 on every beat of the music, decaying to 0 before the next (for things that dance). */
  pulse(): number {
    if (!this.ctx || !this.track) return 0;
    const beats = ((this.ctx.currentTime - this.trackT0) * this.bpm) / 60;
    if (beats < 0) return 0;
    return Math.exp(-(beats - Math.floor(beats)) * 5);
  }

  /** Duck music under speech. */
  duck(on: boolean): void {
    if (!this.ctx) return;
    this.musicGain = on ? 0.35 : 1;
    const target = (CONFIG.audio.music ? CONFIG.audio.musicVolume : 0) * this.musicGain;
    if (this.track) this.musicBus.gain.setTargetAtTime(target, this.ctx.currentTime, 0.25);
  }

  private schedule(): void {
    const ctx = this.ctx!;
    const track = this.track;
    if (!track) return;
    const spec = TRACKS[track];
    const stepDur = 60 / spec.bpm / 4;
    while (this.nextStepTime < ctx.currentTime + 0.12) {
      spec.play(this, this.step, this.nextStepTime, stepDur);
      this.nextStepTime += stepDur;
      this.step++;
    }
  }

  // instruments used by the tracks
  kick(t: number, v = 1) {
    this.osc('sine', 150, t, 0.25, 0.9 * v, this.musicBus, { slideTo: 42 });
  }
  snare(t: number, v = 1) {
    this.noise(t, 0.16, 0.45 * v, this.musicBus, { type: 'highpass', freq: 1200 });
    this.osc('triangle', 220, t, 0.08, 0.25 * v, this.musicBus, { slideTo: 140 });
  }
  clap(t: number, v = 1) {
    for (let i = 0; i < 3; i++) this.noise(t + i * 0.012, 0.09, 0.3 * v, this.musicBus, { type: 'bandpass', freq: 1400, q: 1.2 });
  }
  hat(t: number, v = 1, open = false) {
    this.noise(t, open ? 0.18 : 0.04, 0.18 * v, this.musicBus, { type: 'highpass', freq: 7000 });
  }
  bass(t: number, midi: number, dur: number, v = 1, type: OscillatorType = 'sawtooth') {
    this.osc(type, NOTE(midi), t, dur, 0.32 * v, this.musicBus, { filter: 700, q: 4, attack: 0.008 });
  }
  pluck(t: number, midi: number, dur: number, v = 1, type: OscillatorType = 'square', filter = 3000) {
    this.osc(type, NOTE(midi), t, dur, 0.09 * v, this.musicBus, { filter, attack: 0.004 });
  }
  pad(t: number, midis: number[], dur: number, v = 1) {
    for (const m of midis) {
      for (const det of [-9, 9]) {
        this.osc('sawtooth', NOTE(m), t, dur, 0.035 * v, this.musicBus, { filter: 1400, attack: dur * 0.3, detune: det });
      }
    }
  }

  // ───────────────────────────── VOICE ─────────────────────────────

  private async loadVoiceManifest(): Promise<void> {
    try {
      const res = await fetch(`${import.meta.env.BASE_URL}voice/manifest.json`, { cache: 'no-cache' });
      if (res.ok) this.voiceManifest = (await res.json()) as Record<string, string>;
    } catch {
      this.voiceManifest = null;
    }
  }

  /** Current mouth openness 0..1 while Kurt speaks. */
  mouth(): number {
    if (!this.ctx) return 0;
    if (this.voiceSource) {
      this.analyser.getByteTimeDomainData(this.analyserData);
      let sum = 0;
      for (let i = 0; i < this.analyserData.length; i++) {
        const s = (this.analyserData[i] - 128) / 128;
        sum += s * s;
      }
      return clamp(Math.sqrt(sum / this.analyserData.length) * 5);
    }
    if (performance.now() < this.fakeMouthUntil) {
      const t = performance.now() / 1000;
      return clamp(0.35 + 0.35 * Math.sin(t * 17) * Math.sin(t * 7.3));
    }
    return 0;
  }

  stopVoice(): void {
    this.speakingToken++;
    try {
      this.voiceSource?.stop();
    } catch {
      /* already stopped */
    }
    this.voiceSource = null;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    this.fakeMouthUntil = 0;
    this.duck(false);
  }

  /**
   * Speak a line. Uses a pre-generated AI voice file (public/voice/<hash>.mp3)
   * if one exists for exactly this text, otherwise the browser's Danish voice,
   * otherwise stays silent. Resolves when finished (or when a reader would be done).
   */
  async speak(text: string): Promise<void> {
    this.stopVoice();
    const token = this.speakingToken;
    const mode = CONFIG.audio.voice;
    const plain = voiceText(text);
    const readingTime = 1200 + plain.length * 62;
    if (!this.ctx || mode === 'off') {
      await sleep(readingTime);
      return;
    }
    const id = hash(plain);
    if ((mode === 'auto' || mode === 'files') && this.voiceManifest && id in this.voiceManifest) {
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}voice/${id}.mp3`);
        const buf = await this.ctx.decodeAudioData(await res.arrayBuffer());
        if (token !== this.speakingToken) return;
        const src = this.ctx.createBufferSource();
        src.buffer = buf;
        src.connect(this.voiceBus);
        this.voiceSource = src;
        this.duck(true);
        await new Promise<void>((resolve) => {
          src.onended = () => resolve();
          src.start();
        });
        if (this.voiceSource === src) this.voiceSource = null;
        this.duck(false);
        return;
      } catch (e) {
        console.warn('Kunne ikke afspille stemmefil', id, e);
      }
    }
    if ((mode === 'auto' || mode === 'browser') && 'speechSynthesis' in window) {
      const voice = danishVoice();
      if (voice) {
        this.duck(true);
        await new Promise<void>((resolve) => {
          const u = new SpeechSynthesisUtterance(plain);
          u.voice = voice;
          u.lang = voice.lang;
          u.rate = 1.0;
          u.pitch = 1.25;
          this.fakeMouthUntil = performance.now() + readingTime * 2;
          u.onend = () => resolve();
          u.onerror = () => resolve();
          window.speechSynthesis.speak(u);
          // safety net – some browsers never fire onend
          window.setTimeout(resolve, readingTime * 2.5);
        });
        this.fakeMouthUntil = 0;
        this.duck(false);
        return;
      }
    }
    // No voice available: animate the mouth while the subtitle is on screen.
    this.fakeMouthUntil = performance.now() + Math.min(readingTime, 4000);
    await sleep(readingTime);
  }
}

function danishVoice(): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  return voices.find((v) => v.lang?.toLowerCase().startsWith('da')) ?? null;
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

// ───────────────────────────── TRACKS ─────────────────────────────
// Each track is a tiny step sequencer (16th notes) built from chord progressions.

interface TrackSpec {
  bpm: number;
  play: (a: AudioEngine, step: number, t: number, sd: number) => void;
}

// chord tones as MIDI numbers
const C = [60, 64, 67, 71];
const Am = [57, 60, 64, 67];
const F = [53, 57, 60, 64];
const G = [55, 59, 62, 65];
const Dm = [50, 57, 62, 65];
const Em = [52, 59, 64, 67];

const TRACKS: Record<TrackName, TrackSpec> = {
  lounge: {
    bpm: 92,
    play(a, s, t, sd) {
      const bar = Math.floor(s / 16) % 4;
      const chord = [C, Am, F, G][bar];
      const i = s % 16;
      if (i === 0) a.pad(t, chord, sd * 16, 0.8);
      if (i === 0 || i === 10) a.bass(t, chord[0] - 12, sd * 3, 0.7, 'triangle');
      if (i % 4 === 2) a.hat(t, 0.5);
      if (i === 4 || i === 12) a.clap(t, 0.35);
      if (i % 2 === 0 && Math.random() < 0.3) a.pluck(t, chord[(i / 2) % 4] + 12, sd * 2, 0.6, 'triangle');
    },
  },
  groove: {
    bpm: 112,
    play(a, s, t, sd) {
      const bar = Math.floor(s / 16) % 4;
      const chord = [Am, F, C, G][bar];
      const i = s % 16;
      if (i % 4 === 0) a.kick(t, 0.8);
      if (i === 4 || i === 12) a.clap(t, 0.6);
      if (i % 2 === 1) a.hat(t, 0.6);
      const bassPat = [1, 0, 0, 1, 0, 0, 1, 0, 0, 0, 1, 0, 1, 0, 0, 0];
      if (bassPat[i]) a.bass(t, chord[0] - 12 + (i === 10 ? 7 : 0), sd * 1.5, 0.9);
      if (i === 2 || i === 6 || i === 11) for (const n of chord.slice(1)) a.pluck(t, n, sd, 0.5, 'square', 1800);
    },
  },
  synthwave: {
    bpm: 100,
    play(a, s, t, sd) {
      const bar = Math.floor(s / 16) % 4;
      const chord = [Am, F, C, G][bar];
      const i = s % 16;
      if (i === 0) a.pad(t, chord.map((n) => n + 12), sd * 16, 0.9);
      if (i % 4 === 0) a.kick(t, 0.9);
      if (i === 4 || i === 12) a.snare(t, 0.7);
      if (i % 2 === 1) a.hat(t, 0.4);
      a.bass(t, chord[0] - 24 + (i % 2 ? 12 : 0), sd * 0.9, 0.7);
      const arp = [0, 1, 2, 3, 2, 1, 2, 3];
      a.pluck(t, chord[arp[i % 8]] + 12, sd * 0.9, 0.7, 'sawtooth', 2400);
    },
  },
  chiptune: {
    bpm: 140,
    play(a, s, t, sd) {
      const bar = Math.floor(s / 16) % 4;
      const chord = [C, G, Am, F][bar];
      const i = s % 16;
      if (i % 4 === 0) a.kick(t, 0.8);
      if (i % 8 === 4) a.snare(t, 0.6);
      if (i % 2 === 0) a.hat(t, 0.5);
      a.bass(t, chord[0] - 12 + (i % 4 === 2 ? 12 : 0), sd * 0.8, 0.6, 'square');
      const melody = [0, -1, 2, -1, 1, 2, 3, -1, 2, -1, 1, 0, 1, -1, 2, 3];
      const m = melody[(i + bar * 3) % 16];
      if (m >= 0) a.pluck(t, chord[m] + 12, sd * 1.6, 1.0, 'square', 5000);
    },
  },
  tension: {
    bpm: 120,
    play(a, s, t, sd) {
      const i = s % 16;
      if (i % 4 === 0) a.pluck(t, 45, sd * 3, 1.2, 'triangle', 800);
      if (i % 2 === 0) a.hat(t, 0.25);
      if (i === 0 && Math.floor(s / 16) % 2 === 0) a.pad(t, [57, 60, 63], sd * 32, 0.5);
    },
  },
  finale: {
    bpm: 124,
    play(a, s, t, sd) {
      const bar = Math.floor(s / 16) % 4;
      const chord = [C, Em, F, G][bar];
      const prog = [Dm, G, C, C];
      const c2 = Math.floor(s / 64) % 2 === 1 ? prog[bar] : chord;
      const i = s % 16;
      if (i === 0) a.pad(t, c2.map((n) => n + 12), sd * 16, 1.0);
      if (i % 4 === 0) a.kick(t, 1);
      if (i === 4 || i === 12) a.snare(t, 0.8);
      a.hat(t, i % 2 ? 0.5 : 0.25, i % 4 === 2);
      a.bass(t, c2[0] - 24 + (i % 2 ? 12 : 0), sd * 0.9, 0.8);
      const arp = [0, 1, 2, 3, 2, 3, 1, 2];
      a.pluck(t, c2[arp[i % 8]] + 24, sd * 0.8, 0.6, 'square', 3500);
    },
  },
};
