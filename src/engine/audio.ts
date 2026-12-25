import { CONFIG } from '../config.ts';
import { clamp, hash, levelVoice, voiceText } from './util.ts';

/**
 * All sound is synthesized live with the Web Audio API – no sound files.
 * (Written by an AI, of course.)
 */

export type SfxName =
  | 'click' | 'type' | 'glitch' | 'boot' | 'install' | 'correct' | 'wrong' | 'buzz' | 'lock' | 'tick'
  | 'whoosh' | 'pop' | 'boom' | 'crackle' | 'sizzle' | 'launch' | 'fanfare' | 'drumroll' | 'coin' | 'stamp'
  | 'thud' | 'perfect' | 'beep' | 'error' | 'sparkle' | 'shatter' | 'join' | 'swoosh-up' | 'tada' | 'bell'
  | 'whistle' | 'bump' | 'kick' | 'freeze' | 'cheer' | 'pin' | 'roll' | 'choo' | 'paper' | 'crane' | 'pump' | 'squeak' | 'shutter'
  | 'splash' | 'squish' | 'wave' | 'meow' | 'growl' | 'boing' | 'zap' | 'hum' | 'slap' | 'crunch' | 'gong'
  | 'heart' | 'splat' | 'svup' | 'clack' | 'cluck' | 'quack' | 'oink' | 'croak' | 'phone' | 'whip'
  | 'horn' | 'hooter' | 'ooh' | 'clunk' | 'snore' | 'crowd' | 'drum' | 'cymbal' | 'braam' | 'riser'
  | 'plop' | 'psst' | 'poweroff' | 'poweron' | 'gnaw' | 'scratch' | 'rattle' | 'flap' | 'step' | 'raspberry'
  | 'rimshot' | 'applause' | 'laugh' | 'boo' | 'trombone' | 'crickets' | 'moo' | 'cuckoo' | 'projector' | 'giant' | 'slide' | 'gavel' | 'shout' | 'glass';

export type TrackName = 'lounge' | 'groove' | 'synthwave' | 'chiptune' | 'tension' | 'finale' | 'disko' | 'duel' | 'boss' | 'gala' | 'nyt' | 'vest' | 'museum' | 'tivoli' | 'hjem' | 'slag' | 'midnat' | 'trailer' | 'ret' | 'aquarium';

/** The music's intensity (see AudioEngine.setIntensity) in scenes that don't set their own. */
export const DEFAULT_INTENSITY = 0.6;

/** A running engine sound (see AudioEngine.motor). */
export interface Motor {
  /** speed 0 … ~1.4 (1 = top speed), boost 0 … 1. */
  set(speed: number, boost: number, vol?: number): void;
  stop(): void;
}

const NOTE = (n: number) => 440 * Math.pow(2, (n - 69) / 12); // MIDI → Hz

// ───────────────────────────── the balance ─────────────────────────────
//  Set by measuring, not by ear (loudness as in ITU-R BS.1770). Kurt lies around
//  -17 LUFS, so there's room above him for what is meant to be bigger than a
//  voice: a cannon, a full stadium, the bells at midnight. The music lies about
//  7 below him, and 16 below while he speaks.

/** How loud the voice is … */
const VOICE_OUT = 0.6;
/** … and everything around it: effects and music. */
const AROUND = 1.42;

/**
 * The effects were each made on their own, and some came out thirty times softer
 * than others: nobody would have heard the clock tick. This evens them out, so that
 * `vol: 1` means "as loud as such a thing should be".
 */
const EVEN: Partial<Record<SfxName, number>> = {
  // the smallest: ticks, clicks and little feet
  tick: 8, click: 3.4, type: 1.2, flap: 3, pin: 3.7, clack: 3.2, crane: 2.7, squish: 3, gnaw: 2.6, crunch: 2.8, squeak: 2.1, pump: 2.6,
  beep: 2.9, lock: 2.2, projector: 1.5, plop: 1.7, pop: 1.4, bump: 1.4, thud: 1.45, kick: 1.5, drum: 2, slap: 1.9, splat: 2, zap: 1.7,
  // things that move
  whoosh: 2, launch: 1.8, rattle: 1.3, scratch: 1.45, paper: 1.4, shutter: 1.7, boing: 1.4,
  // something good happens
  coin: 1.5, sparkle: 1.4, join: 2.1, tada: 1.9, cheer: 1.3, stamp: 1.45, gavel: 2.6, glitch: 1.3, buzz: 1.4,
  // people, and what they do
  crowd: 2, applause: 2.7, laugh: 3, ooh: 1.9, boo: 1.2, crickets: 1.65, snore: 1.3, raspberry: 1.7, horn: 1.5, hooter: 1.45,
  oink: 1.3, croak: 1.25, quack: 1.2, cuckoo: 1.2,
  // the biggest
  boom: 1.25, giant: 1.25, whistle: 0.75,
};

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
  /** Effects and music meet here on their way to the master (the voice goes straight there). */
  private deck!: GainNode;
  /** … and leave through these: how big they are next to the voice, and room for its words (see duck). */
  private around!: GainNode;
  private room!: BiquadFilterNode;
  private oldSpeaker: { clean: GainNode; dirty: GainNode; high: BiquadFilterNode; low: BiquadFilterNode; steps: WaveShaperNode; post: GainNode; age: number } | null = null;

  // music sequencer
  private track: TrackName | null = null;
  /** The track asked for last; `switching` is the pending fade over to it. */
  private wanted: TrackName | null = null;
  private switching: number | null = null;
  private seqTimer: number | null = null;
  private nextStepTime = 0;
  private step = 0;
  private musicGain = 1;
  private trackT0 = 0;
  private bpm = 120;
  /** The music that's waiting while the show stands still (see hold). */
  private kept: { track: TrackName | null; step: number; played: number; ahead: number; bpm: number; lv: number } | null = null;
  private readonly beat: Beat = { s: 0, i: 0, bar: 0, B: false, t: 0, sd: 0.125, lv: DEFAULT_INTENSITY };

  // music intensity: glides from lvFrom to lvTo, and every bar takes one reading as it starts
  private lvFrom = DEFAULT_INTENSITY;
  private lvTo = DEFAULT_INTENSITY;
  private lvT0 = 0;
  private lvRamp = 0;
  private lvBar = -1;
  private barLv = DEFAULT_INTENSITY;

  // the music's mixing desk (see buildMusic)
  private mix!: GainNode;
  private trim!: GainNode;
  private padBus!: GainNode;
  private leadBus!: GainNode;
  private arpBus!: GainNode;
  private verbRet!: GainNode;
  private echo!: DelayNode;
  private echoRet!: GainNode;
  private waves!: Record<WaveName, PeriodicWave>;
  private kit!: Kit;
  private pumpUntil = 0;

  // voice
  /** Kurt's voice files, best first (see loadVoiceSets). */
  private voiceSets: VoiceSet[] = [];
  private voiceSource: AudioBufferSourceNode | null = null;
  private fakeMouthUntil = 0;
  private speakingToken = 0;
  private onPhone: { clean: GainNode; phone: GainNode; pane: BiquadFilterNode } | null = null;

  /** When each effect was last heard, and as number how many in that moment (see play). */
  private readonly latest = new Map<SfxName, { t: number; n: number }>();

  // looking after it (see lookAfter)
  private caretaker: number | null = null;
  private clockWas = -1;
  /** For how many seconds the sound engine has stood still. */
  private goneFor = 0;
  /** The sound has been away for a while, or is back again. */
  onSound: ((there: boolean) => void) | null = null;

  /** Must be called from a user gesture (key press / click). */
  unlock(): void {
    if (this.ctx) {
      if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => {});
      return;
    }
    const ctx = new AudioContext();
    this.ctx = ctx;
    this.caretaker ??= window.setInterval(() => this.lookAfter(), 1000);
    this.master = ctx.createGain();
    this.master.gain.value = 1;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 4;
    // … and a fence at the very end: a cannon, a cheering crowd and Kurt all at once must not crackle
    const fence = ctx.createDynamicsCompressor();
    fence.threshold.value = -3;
    fence.knee.value = 0;
    fence.ratio.value = 20;
    fence.attack.value = 0.001;
    fence.release.value = 0.12;
    const edge = ctx.createGain();
    edge.gain.value = 0.92;
    this.master.connect(comp).connect(fence).connect(edge).connect(ctx.destination);

    this.deck = ctx.createGain();
    this.around = ctx.createGain();
    this.around.gain.value = AROUND;
    this.room = ctx.createBiquadFilter();
    this.room.type = 'peaking';
    this.room.frequency.value = 1700;
    this.room.Q.value = 0.5;
    this.room.gain.value = 0;
    this.around.connect(this.room).connect(this.master);
    this.buildOldSpeaker(ctx);
    this.sfxBus = ctx.createGain();
    this.sfxBus.gain.value = CONFIG.audio.sfxVolume;
    this.sfxBus.connect(this.deck);
    this.musicBus = ctx.createGain();
    this.musicBus.gain.value = CONFIG.audio.music ? CONFIG.audio.musicVolume : 0;
    this.musicBus.connect(this.deck);
    this.voiceBus = ctx.createGain();
    this.voiceBus.gain.value = 1;
    this.analyser = ctx.createAnalyser();
    this.analyser.fftSize = 512;
    this.analyserData = new Uint8Array(new ArrayBuffer(this.analyser.fftSize));
    this.voiceBus.connect(this.analyser);
    this.buildPhone(ctx);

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
    this.reverbSend.connect(this.reverb).connect(this.around);

    this.buildMusic(ctx);
    void this.loadVoiceSets();
    // a track asked for before the sound was unlocked (a scene opened with ?scene=) starts now
    const pending = this.track;
    if (pending) {
      this.track = null;
      this.setMusic(pending, 0);
    }
  }

  /**
   * Somebody switches the TV off and on, pulls out a cable, or the loudspeaker runs out
   * of battery: the browser may then stop the whole sound engine, and leaves it at that.
   * Once a second this has a look: first the engine is asked to go on, and if that
   * doesn't help, there'll be a new one.
   */
  private lookAfter(): void {
    const ctx = this.ctx;
    if (!ctx) return;
    const gone = ctx.state !== 'running' || ctx.currentTime === this.clockWas;
    this.clockWas = ctx.currentTime;
    if (!gone) {
      if (this.goneFor > 8) this.onSound?.(true);
      this.goneFor = 0;
      return;
    }
    this.goneFor++;
    if (this.goneFor === 9) this.onSound?.(false);
    if (this.goneFor % 5 === 0) this.startOver();
    else void ctx.resume().catch(() => {});
  }

  /** A new sound engine: the music goes on from where the old one stopped. */
  private startOver(): void {
    const old = this.ctx!;
    const age = this.oldSpeaker?.age ?? 0;
    const held = this.kept !== null;
    if (!held) this.hold(true);
    this.ctx = this.oldSpeaker = this.onPhone = this.voiceSource = null;
    void old.close().catch(() => {});
    this.unlock();
    this.setAge(age, 0);
    if (this.muted) this.master.gain.value = 0;
    if (!held) this.hold(false);
  }

  /** The way of a voice: straight out, or through a telephone (see setPhone). */
  private buildPhone(ctx: AudioContext): void {
    const clean = ctx.createGain();
    const phone = ctx.createGain();
    phone.gain.value = 0;
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    high.frequency.value = 480;
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    low.frequency.value = 2900;
    const nose = ctx.createBiquadFilter();
    nose.type = 'peaking';
    nose.frequency.value = 1500;
    nose.Q.value = 1.2;
    nose.gain.value = 8;
    const bite = ctx.createWaveShaper();
    const curve = new Float32Array(512);
    for (let i = 0; i < 512; i++) curve[i] = Math.tanh(((i / 511) * 2 - 1) * 3) * 0.6;
    bite.curve = curve;
    const out = ctx.createGain();
    out.gain.value = VOICE_OUT;
    out.connect(this.master);
    const pane = ctx.createBiquadFilter();
    pane.type = 'lowpass';
    pane.frequency.value = 22000;
    this.voiceBus.connect(pane).connect(clean).connect(out);
    this.voiceBus.connect(high).connect(low).connect(nose).connect(bite).connect(phone).connect(out);
    this.onPhone = { clean, phone, pane };
  }

  /** He's on the other side of a window: one hears him, but without the sharp sounds. */
  setBehindGlass(on: boolean): void {
    if (this.ctx) this.onPhone?.pane.frequency.setTargetAtTime(on ? 1300 : 22000, this.ctx.currentTime, 0.02);
  }

  /** The next lines come out of a telephone. */
  setPhone(on: boolean): void {
    if (!this.ctx || !this.onPhone) return;
    const t = this.ctx.currentTime;
    this.onPhone.clean.gain.setTargetAtTime(on ? 0 : 1, t, 0.02);
    this.onPhone.phone.gain.setTargetAtTime(on ? 1 : 0, t, 0.02);
  }

  /** A loudspeaker from another time, for the games with old graphics (see setAge). */
  private buildOldSpeaker(ctx: AudioContext): void {
    const clean = ctx.createGain();
    const dirty = ctx.createGain();
    dirty.gain.value = 0;
    const high = ctx.createBiquadFilter();
    high.type = 'highpass';
    const low = ctx.createBiquadFilter();
    low.type = 'lowpass';
    // an old machine only knew "loud": without this, soft music would fall between
    // two of its few steps, and there'd be nothing left of it
    const squash = ctx.createDynamicsCompressor();
    squash.threshold.value = -38;
    squash.knee.value = 6;
    squash.ratio.value = 7;
    squash.attack.value = 0.002;
    squash.release.value = 0.09;
    const pre = ctx.createGain();
    pre.gain.value = 3.4;
    const steps = ctx.createWaveShaper();
    const post = ctx.createGain();
    this.deck.connect(clean).connect(this.around);
    this.deck.connect(high).connect(low).connect(squash).connect(pre).connect(steps).connect(post).connect(dirty).connect(this.around);
    this.oldSpeaker = { clean, dirty, high, low, steps, post, age: 0 };
  }

  /**
   * How old the sound card is: 0 = today, 0.3 = the nineties, 1 = a beeping
   * calculator: fewer steps in the wave, and no bass or treble. Kurt's voice is never touched.
   */
  setAge(age: number, seconds = 0.15): void {
    const o = this.oldSpeaker;
    if (!o || !this.ctx || o.age === age) return;
    o.age = age;
    const t = this.ctx.currentTime;
    if (age > 0) {
      const levels = Math.round(2 + 60 * Math.pow(1 - age, 1.6));
      const n = 1024;
      const curve = new Float32Array(n);
      for (let i = 0; i < n; i++) curve[i] = Math.round(((i / (n - 1)) * 2 - 1) * levels) / levels;
      o.steps.curve = curve;
      o.high.frequency.setTargetAtTime(40 + 420 * age * age, t, 0.05);
      o.low.frequency.setTargetAtTime(11000 * Math.pow(0.22, age), t, 0.05);
      // (the fewer steps, the squarer the wave, and the louder)
      o.post.gain.setTargetAtTime(levels < 4 ? 0.09 : 0.12, t, 0.05);
    }
    o.clean.gain.setTargetAtTime(age > 0 ? 0 : 1, t, seconds / 3);
    o.dirty.gain.setTargetAtTime(age > 0 ? this.oldLevel : 0, t, seconds / 3);
  }

  /** (it makes everything equally loud, so it has to be turned down afterwards while Kurt speaks) */
  private get oldLevel(): number {
    return this.musicGain < 1 ? 0.45 : 1;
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
    let f: BiquadFilterNode | null = null;
    if (opts.filter) {
      f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.frequency.value = opts.filter;
      f.Q.value = opts.q ?? 1;
      node.connect(f);
      node = f;
    }
    node.connect(g).connect(dest);
    o.start(t);
    o.stop(t + dur + 0.1);
    o.onended = () => {
      o.disconnect();
      f?.disconnect();
      g.disconnect();
    };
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
    src.onended = () => {
      src.disconnect();
      f.disconnect();
      g.disconnect();
    };
  }

  /**
   * Somebody opens their mouth: a buzz from the throat, coloured by the three
   * resonances of a mouth that says `vowel` (they are what tells an "a" from an "u").
   */
  private throat(freq: number, t: number, dur: number, vol: number, dest: AudioNode, vowel: readonly [number, number, number], opts: {
    slideTo?: number; attack?: number; shaky?: number;
  } = {}) {
    const ctx = this.ctx!;
    const o = ctx.createOscillator();
    o.type = 'sawtooth';
    o.frequency.setValueAtTime(freq, t);
    if (opts.slideTo) o.frequency.exponentialRampToValueAtTime(opts.slideTo, t + dur);
    const g = ctx.createGain();
    this.env(g, t, opts.attack ?? 0.015, vol, dur);
    const all: AudioNode[] = [o, g];
    vowel.forEach((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = 'bandpass';
      b.frequency.value = f;
      b.Q.value = 5 + i * 2;
      const k = ctx.createGain();
      k.gain.value = [2.6, 1.5, 0.7][i];
      o.connect(b).connect(k).connect(g);
      all.push(b, k);
    });
    if (opts.shaky) {
      const w = ctx.createOscillator();
      w.frequency.value = 5.5;
      const d = ctx.createGain();
      d.gain.value = freq * opts.shaky;
      w.connect(d).connect(o.frequency);
      w.start(t);
      w.stop(t + dur + 0.1);
      all.push(w, d);
    }
    g.connect(dest);
    o.start(t);
    o.stop(t + dur + 0.1);
    o.onended = () => all.forEach((n) => n.disconnect());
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
    // four rockets in the very same moment aren't four times as loud as one, and a sound
    // that's asked for in every single picture (two things scraping together) is no machine gun
    const last = this.latest.get(name);
    const n = last && Math.abs(t - last.t) < 0.022 ? last.n + 1 : 1;
    this.latest.set(name, { t, n });
    if (n > 6) return;
    const v = ((opts.vol ?? 1) * (EVEN[name] ?? 1)) / n;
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
      case 'sizzle':
        // golden rain: a long soft hiss with a thousand tiny ticks in it
        this.noise(t, 2.4, 0.1 * v, out, { type: 'highpass', freq: 5200, freqTo: 2600, attack: 0.25 });
        for (let i = 0; i < 34; i++) {
          this.noise(t + 0.1 + Math.pow(Math.random(), 1.4) * 2.1, 0.008, (0.04 + Math.random() * 0.12) * v, out, {
            type: 'highpass', freq: 3800 + Math.random() * 5000,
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
      case 'drum':
        // one stroke on a drum with a loose skin
        this.osc('sine', 165 * p, t, 0.17, 0.5 * v, out, { slideTo: 72 * p });
        this.noise(t, 0.1, 0.26 * v, out, { type: 'bandpass', freq: 1900 * p, q: 0.7 });
        this.noise(t, 0.03, 0.2 * v, out, { type: 'highpass', freq: 5200 });
        break;
      case 'cymbal':
        this.noise(t, 2.1, 0.34 * v, out, { type: 'highpass', freq: 4300, attack: 0.003 });
        this.noise(t, 0.35, 0.32 * v, out, { type: 'bandpass', freq: 7800 * p, q: 0.5, attack: 0.002 });
        for (const f of [3170, 4230, 5410, 6870]) this.osc('square', f * p, t, 0.9, 0.012 * v, out, { filter: 9000 });
        this.osc('sine', 88, t, 0.4, 0.5 * v, out, { slideTo: 42 });
        break;
      case 'braam':
        // every film trailer has one of these
        for (const [n, k] of [[29, 1], [36, 0.9], [41, 0.6], [48, 0.45], [53, 0.25]] as const) {
          for (const d of [-9, 7]) this.osc('sawtooth', NOTE(n) * p, t, 2.6, 0.16 * k * v, out, { filter: 900, attack: 0.05, detune: d, slideTo: NOTE(n) * p * 0.985 });
        }
        this.osc('sine', NOTE(29) * p, t, 2.4, 0.5 * v, out, { attack: 0.02 });
        this.noise(t, 0.5, 0.3 * v, out, { type: 'lowpass', freq: 700, freqTo: 120 });
        break;
      case 'riser':
        this.noise(t, 2.0, 0.26 * v, out, { type: 'bandpass', freq: 300, freqTo: 6000, q: 1.4, attack: 1.8 });
        this.osc('sawtooth', 110 * p, t, 2.0, 0.07 * v, out, { slideTo: 880 * p, attack: 1.7, filter: 3000 });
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
      case 'pin': {
        // a wooden bowling pin knocked over: a hollow "tok" and a short clatter
        const f = (900 + Math.random() * 700) * p;
        this.osc('triangle', f, t, 0.08, 0.2 * v, out, { slideTo: f * 0.75 });
        this.osc('sine', f * 2.6, t, 0.045, 0.07 * v, out);
        this.noise(t, 0.04, 0.32 * v, out, { type: 'bandpass', freq: (2200 + Math.random() * 1600) * p, q: 2.2 });
        break;
      }
      case 'choo': {
        // a steam train's whistle: a breathy three-note chord that swoops up, holds and fades
        const ctx = this.ctx;
        const len = 0.85;
        const g = ctx.createGain();
        g.gain.setValueAtTime(0.0001, t);
        g.gain.linearRampToValueAtTime(0.06 * v, t + 0.06);
        g.gain.setValueAtTime(0.06 * v, t + len - 0.25);
        g.gain.exponentialRampToValueAtTime(0.0001, t + len);
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 2400;
        g.connect(lp).connect(out);
        const oscs = [1, 1.19, 1.5].map((m) => {
          const o = ctx.createOscillator();
          o.type = 'sawtooth';
          o.frequency.setValueAtTime(420 * m * p * 0.9, t);
          o.frequency.exponentialRampToValueAtTime(420 * m * p, t + 0.12);
          o.connect(g);
          o.start(t);
          o.stop(t + len + 0.05);
          return o;
        });
        oscs[0].onended = () => {
          for (const o of oscs) o.disconnect();
          g.disconnect();
          lp.disconnect();
        };
        this.noise(t, len, 0.1 * v, out, { type: 'bandpass', freq: 1500 * p, q: 1.4, attack: 0.05 });
        break;
      }
      case 'roll':
        // a heavy ball rumbling away down a lane
        this.noise(t, 1.1, 0.55 * v, out, { type: 'lowpass', freq: 340 * p, freqTo: 150 * p, attack: 0.06 });
        this.osc('sine', 55 * p, t, 0.9, 0.28 * v, out, { attack: 0.06 });
        break;
      case 'paper':
        // a sheet of card flicked round
        this.noise(t, 0.07, 0.3 * v, out, { type: 'bandpass', freq: 2600 * p, freqTo: 5200 * p, q: 0.8, attack: 0.012 });
        this.noise(t + 0.075, 0.05, 0.34 * v, out, { type: 'highpass', freq: 3200 * p, attack: 0.002 });
        this.osc('triangle', 190 * p, t + 0.075, 0.05, 0.14 * v, out, { slideTo: 90 * p });
        break;
      case 'crane':
        // an electric motor with worn cogs (a quarter of a second of it: play it again as long as it turns)
        this.osc('sawtooth', 82 * p, t, 0.27, 0.075 * v, out, { slideTo: 90 * p, filter: 700, q: 3, attack: 0.04 });
        this.osc('square', 247 * p, t, 0.26, 0.022 * v, out, { slideTo: 262 * p, filter: 1500, attack: 0.05 });
        for (let i = 0; i < 4; i++) this.noise(t + i * 0.062, 0.018, 0.09 * v, out, { type: 'bandpass', freq: (1900 + (i % 2) * 700) * p, q: 7, attack: 0.002 });
        break;
      case 'pump':
        // the handle goes down, and the air goes out through the hose
        this.osc('sine', 120 * p, t, 0.12, 0.3 * v, out, { slideTo: 62 * p, attack: 0.008 });
        this.noise(t, 0.16, 0.26 * v, out, { type: 'bandpass', freq: 700 * p, freqTo: 1900 * p, q: 1.6, attack: 0.03 });
        break;
      case 'squeak':
        // rubber that is being filled
        this.osc('triangle', 640 * p, t, 0.13, 0.13 * v, out, { slideTo: 1180 * p, attack: 0.02 });
        this.osc('sine', 1290 * p, t + 0.02, 0.1, 0.07 * v, out, { slideTo: 2300 * p, attack: 0.02 });
        break;
      case 'raspberry': {
        // a balloon that has been let go of: the rubber flaps, and the note wanders with the air that's left
        let f = 150 * p;
        for (let i = 0; i < 34; i++) {
          const at = t + i * 0.031;
          const k = 1 - i / 34;
          f = Math.max(70, Math.min(330, f * (0.86 + Math.random() * 0.29)));
          this.osc('sawtooth', f, at, 0.034, (0.1 + 0.12 * k) * v, out, { slideTo: f * 0.72, attack: 0.003 });
          this.noise(at, 0.026, 0.13 * v * (0.4 + k), out, { type: 'bandpass', freq: 900 * p + f * 2, q: 1.6, attack: 0.002 });
        }
        break;
      }
      case 'shutter':
        // an old camera: click – and the film winds on
        this.noise(t, 0.03, 0.5 * v, out, { type: 'highpass', freq: 2400, attack: 0.001 });
        this.osc('square', 210, t, 0.03, 0.2 * v, out, { slideTo: 80 });
        this.noise(t + 0.09, 0.03, 0.4 * v, out, { type: 'highpass', freq: 1800, attack: 0.001 });
        for (let i = 0; i < 9; i++) this.noise(t + 0.42 + i * 0.055, 0.03, 0.16 * v, out, { type: 'bandpass', freq: 1500 + i * 90, q: 2, attack: 0.002 });
        break;
      case 'splash':
        // a slap on the water, and the drops that follow
        this.noise(t, 0.34, 0.5 * v, out, { type: 'bandpass', freq: 1500 * p, freqTo: 380 * p, q: 0.7, attack: 0.004 });
        this.noise(t + 0.02, 0.5, 0.16 * v, out, { type: 'highpass', freq: 3600, attack: 0.02 });
        for (let i = 0; i < 7; i++) {
          const f = (700 + Math.random() * 1700) * p;
          this.osc('sine', f, t + 0.06 + Math.random() * 0.3, 0.06, 0.09 * v, out, { slideTo: f * 1.7 });
        }
        break;
      case 'squish':
        this.osc('triangle', 210 * p, t, 0.11, 0.3 * v, out, { slideTo: 95 * p });
        this.noise(t, 0.13, 0.3 * v, out, { type: 'bandpass', freq: 520 * p, freqTo: 1300 * p, q: 3, attack: 0.012 });
        break;
      case 'wave':
        this.noise(t, 1.5, 0.5 * v, out, { type: 'lowpass', freq: 260 * p, freqTo: 1900 * p, attack: 0.8 });
        this.noise(t + 0.9, 1.9, 0.2 * v, out, { type: 'highpass', freq: 2400 * p, freqTo: 5200 * p, attack: 0.25 });
        break;
      case 'meow':
        this.osc('sawtooth', 470 * p, t, 0.2, 0.2 * v, out, { slideTo: 800 * p, attack: 0.05, filter: 1500 * p, q: 5 });
        this.osc('sawtooth', 800 * p, t + 0.18, 0.42, 0.22 * v, out, { slideTo: 400 * p, attack: 0.02, filter: 1900 * p, q: 6 });
        this.osc('triangle', 1600 * p, t + 0.18, 0.36, 0.06 * v, out, { slideTo: 820 * p, attack: 0.03 });
        break;
      case 'growl':
        this.osc('sawtooth', 96 * p, t, 0.75, 0.34 * v, out, { slideTo: 58 * p, attack: 0.08, filter: 520 * p, q: 3 });
        this.osc('sawtooth', 101 * p, t, 0.7, 0.28 * v, out, { slideTo: 63 * p, attack: 0.1, filter: 700 * p, q: 2 });
        this.noise(t, 0.7, 0.14 * v, out, { type: 'bandpass', freq: 320 * p, q: 1.4, attack: 0.1 });
        break;
      case 'boing':
        // a spring: up and down, a little less each time
        for (let i = 0; i < 5; i++) {
          const up = i % 2 === 0;
          this.osc('triangle', (up ? 150 : 330) * p, t + i * 0.075, 0.09, (0.34 * v) / (1 + i * 0.45), out, { slideTo: (up ? 400 - i * 30 : 170) * p, attack: 0.006 });
        }
        break;
      case 'zap':
        this.osc('sawtooth', 2100 * p, t, 0.28, 0.2 * v, out, { slideTo: 110 * p, filter: 4200, q: 2 });
        this.osc('square', 1400 * p, t + 0.02, 0.24, 0.1 * v, out, { slideTo: 70 * p, filter: 3000 });
        this.noise(t, 0.2, 0.14 * v, out, { type: 'bandpass', freq: 3600 * p, freqTo: 500, q: 1.5 });
        break;
      case 'hum':
        // something large that floats
        for (const [f, d] of [[110, 0], [165, 7], [220, -6]] as const) this.osc('sawtooth', f * p, t, 1.1, 0.1 * v, out, { slideTo: f * 1.5 * p, attack: 0.25, detune: d, filter: 900 * p, q: 4 });
        this.osc('sine', 660 * p, t, 1.0, 0.08 * v, out, { slideTo: 1320 * p, attack: 0.3 });
        break;
      case 'slap':
        this.noise(t, 0.06, 0.7 * v, out, { type: 'highpass', freq: 900 * p, attack: 0.001 });
        this.noise(t, 0.14, 0.4 * v, out, { type: 'bandpass', freq: 700 * p, freqTo: 240 * p, q: 1, attack: 0.001 });
        this.osc('sine', 170 * p, t, 0.12, 0.4 * v, out, { slideTo: 60 * p });
        break;
      case 'crunch':
        // a foot in dry snow
        for (let i = 0; i < 4; i++) this.noise(t + i * 0.022 + Math.random() * 0.01, 0.035, 0.26 * v, out, { type: 'bandpass', freq: (1500 + Math.random() * 1500) * p, q: 1.3, attack: 0.003 });
        this.osc('sine', 120 * p, t, 0.06, 0.16 * v, out, { slideTo: 70 * p });
        break;
      case 'heart':
        // du-dum
        for (const [d, k] of [[0, 1], [0.17, 0.7]] as const) {
          this.osc('sine', 78 * p, t + d, 0.16, 0.75 * k * v, out, { slideTo: 38 * p, attack: 0.006 });
          this.noise(t + d, 0.05, 0.12 * k * v, out, { type: 'lowpass', freq: 220 * p, attack: 0.004 });
        }
        break;
      case 'splat':
        // a cake in the face
        this.osc('sine', 300 * p, t, 0.14, 0.5 * v, out, { slideTo: 62 * p });
        this.noise(t, 0.2, 0.7 * v, out, { type: 'lowpass', freq: 2600 * p, freqTo: 260 * p, q: 1.2, attack: 0.001 });
        for (let i = 0; i < 5; i++) this.noise(t + 0.05 + i * 0.05 + Math.random() * 0.03, 0.05, 0.22 * v, out, { type: 'bandpass', freq: (500 + Math.random() * 700) * p, freqTo: (1500 + Math.random() * 900) * p, q: 5, attack: 0.008 });
        break;
      case 'svup':
        // a rubber plunger gets hold of something
        this.noise(t, 0.09, 0.5 * v, out, { type: 'bandpass', freq: 300 * p, freqTo: 1500 * p, q: 3, attack: 0.03 });
        this.osc('sine', 170 * p, t + 0.05, 0.09, 0.6 * v, out, { slideTo: 760 * p, attack: 0.01 });
        this.noise(t + 0.13, 0.03, 0.5 * v, out, { type: 'highpass', freq: 1200 * p, attack: 0.001 });
        break;
      case 'clack':
        // a sign that flips over
        for (const [d, k] of [[0, 1], [0.045, 0.55]] as const) {
          this.noise(t + d, 0.022, 0.5 * k * v, out, { type: 'bandpass', freq: 2300 * p, q: 1.2, attack: 0.001 });
          this.osc('square', 760 * p, t + d, 0.018, 0.16 * k * v, out, { slideTo: 380 * p });
        }
        break;
      case 'cluck':
        for (const [d, f, to, len] of [[0, 640, 480, 0.06], [0.11, 660, 490, 0.06], [0.23, 600, 1050, 0.2]] as const) this.osc('sawtooth', f * p, t + d, len, 0.3 * v, out, { slideTo: to * p, attack: 0.008, filter: 1500 * p, q: 6 });
        break;
      case 'quack':
        for (const d of [0, 0.17]) {
          this.osc('sawtooth', 330 * p, t + d, 0.13, 0.4 * v, out, { slideTo: 235 * p, attack: 0.006, filter: 1250 * p, q: 9 });
          this.osc('square', 165 * p, t + d, 0.12, 0.08 * v, out, { slideTo: 120 * p, filter: 900 * p });
        }
        break;
      case 'oink':
        for (const d of [0, 0.2]) {
          this.osc('sawtooth', 210 * p, t + d, 0.15, 0.32 * v, out, { slideTo: 150 * p, attack: 0.02, filter: 700 * p, q: 7 });
          this.noise(t + d, 0.14, 0.16 * v, out, { type: 'bandpass', freq: 900 * p, freqTo: 500 * p, q: 3, attack: 0.02 });
        }
        break;
      case 'croak':
        for (let i = 0; i < 9; i++) this.osc('square', (150 + i * 6) * p, t + i * 0.034, 0.024, 0.2 * v, out, { filter: (600 + i * 60) * p, q: 6 });
        break;
      case 'phone':
        // somebody has got a message
        this.osc('sine', 1318 * p, t, 0.35, 0.24 * v, out, { attack: 0.002 });
        this.osc('sine', 2637 * p, t, 0.2, 0.06 * v, out, { attack: 0.002 });
        this.osc('sine', 1760 * p, t + 0.13, 0.5, 0.24 * v, out, { attack: 0.002 });
        this.osc('sawtooth', 145 * p, t, 0.34, 0.07 * v, out, { filter: 400 });
        break;
      case 'whip':
        this.noise(t, 0.16, 0.24 * v, out, { type: 'bandpass', freq: 700 * p, freqTo: 5200 * p, q: 2, attack: 0.1 });
        this.noise(t + 0.15, 0.05, 0.95 * v, out, { type: 'highpass', freq: 1900 * p, attack: 0.0008 });
        this.osc('triangle', 1300 * p, t + 0.15, 0.06, 0.24 * v, out, { slideTo: 200 * p });
        break;
      case 'gong':
        for (const [k, vol] of [[1, 0.34], [1.48, 0.2], [2.03, 0.18], [2.74, 0.12], [3.62, 0.08], [5.1, 0.05]] as const) this.osc('sine', 98 * k * p, t, 3 / Math.sqrt(k), vol * v, out, { slideTo: 96 * k * p, attack: 0.006 });
        this.noise(t, 0.5, 0.12 * v, out, { type: 'bandpass', freq: 1600 * p, freqTo: 500, q: 0.8 });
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
      case 'plop':
        // something round that fits exactly
        this.osc('sine', 260 * p, t, 0.09, 0.5 * v, out, { slideTo: 900 * p, attack: 0.002 });
        this.osc('sine', 700 * p, t + 0.08, 0.06, 0.2 * v, out, { slideTo: 420 * p });
        break;
      case 'psst':
        // a spray can
        this.noise(t, 0.75, 0.34 * v, out, { type: 'highpass', freq: 4200 * p, attack: 0.03 });
        this.noise(t, 0.6, 0.16 * v, out, { type: 'bandpass', freq: 7600 * p, q: 3, attack: 0.05 });
        break;
      case 'poweroff':
        // everything electric runs down
        this.osc('sawtooth', 210 * p, t, 1.5, 0.34 * v, out, { slideTo: 18, filter: 900, q: 3 });
        this.osc('sine', 1600 * p, t, 0.9, 0.12 * v, out, { slideTo: 40 });
        this.noise(t, 0.09, 0.5 * v, out, { type: 'lowpass', freq: 2400, freqTo: 300 });
        this.osc('sine', 62, t, 0.3, 0.7 * v, out, { slideTo: 30 });
        break;
      case 'poweron':
        this.osc('sawtooth', 30, t, 0.75, 0.24 * v, out, { slideTo: 240 * p, filter: 1300, q: 3 });
        this.osc('sine', 60, t, 0.8, 0.14 * v, out, { slideTo: 1500 * p });
        this.noise(t + 0.72, 0.08, 0.35 * v, out, { type: 'highpass', freq: 3000 });
        this.osc('triangle', 880 * p, t + 0.74, 0.5, 0.2 * v, out);
        break;
      case 'gnaw':
        for (let i = 0; i < 4; i++) this.noise(t + i * 0.085, 0.045, (0.22 + (i % 2) * 0.1) * v, out, { type: 'bandpass', freq: (2300 + (i % 2) * 700) * p, q: 5 });
        break;
      case 'scratch':
        // the needle across a record
        this.noise(t, 0.16, 0.5 * v, out, { type: 'bandpass', freq: 700 * p, freqTo: 4200 * p, q: 5 });
        this.noise(t + 0.15, 0.24, 0.55 * v, out, { type: 'bandpass', freq: 3800 * p, freqTo: 380 * p, q: 5 });
        this.osc('sawtooth', 520 * p, t + 0.02, 0.34, 0.16 * v, out, { slideTo: 70, filter: 1600 });
        break;
      case 'rattle':
        // something in the bin wants out
        for (let i = 0; i < 9; i++) {
          this.osc('square', (300 + ((i * 137) % 260)) * p, t + i * 0.055, 0.05, 0.09 * v, out, { filter: 2400 });
          this.noise(t + i * 0.055, 0.035, 0.2 * v, out, { type: 'bandpass', freq: 1500 + ((i * 571) % 1700), q: 6 });
        }
        break;
      case 'flap':
        // a large sheet of paper, used as a wing
        this.noise(t, 0.13, 0.42 * v, out, { type: 'bandpass', freq: 500 * p, freqTo: 1700 * p, q: 1.1, attack: 0.03 });
        break;
      case 'step':
        // far away, and much too heavy
        this.osc('sine', 52 * p, t, 0.9, 0.95 * v, out, { slideTo: 22, attack: 0.012 });
        this.noise(t, 0.5, 0.3 * v, out, { type: 'lowpass', freq: 170 });
        break;
      // ── the finale: a small rink and a large crowd ──
      case 'horn':
        // a tiny car with far too big a horn: two notes that don't quite fit together
        for (const d of [0, 0.11, 0.2]) {
          this.osc('sawtooth', 349 * p, t + d, 0.2, 0.12 * v, out, { filter: 2100, q: 2, attack: 0.012 });
          this.osc('sawtooth', 446 * p, t + d, 0.2, 0.1 * v, out, { filter: 2100, q: 2, attack: 0.012 });
          this.osc('square', 174 * p, t + d, 0.2, 0.07 * v, out, { filter: 900, attack: 0.012 });
        }
        break;
      case 'hooter':
        // what one hears all over town when there's a goal
        for (const f of [116.5, 146.8, 174.6, 233])
          for (const d of [0, 0.34, 0.7, 1.05]) this.osc('sawtooth', f * p, t + d, d < 1 ? 0.55 : 0.8, 0.085 * v, out, { filter: 1300, q: 1.4, attack: 0.03, detune: (f % 7) * 2 });
        break;
      case 'ooh':
        // everybody in the stand at once: so close
        this.noise(t, 1.2, 0.26 * v, out, { type: 'bandpass', freq: 760 * p, freqTo: 340 * p, q: 1.6, attack: 0.12 });
        for (let i = 0; i < 9; i++) this.osc('sawtooth', (250 + i * 23) * p, t + Math.random() * 0.1, 0.9 + Math.random() * 0.3, 0.02 * v, out, { filter: 720, slideTo: (165 + i * 13) * p, attack: 0.12 });
        break;
      case 'clunk':
        // somebody pulls a very large switch
        this.osc('sine', 96 * p, t, 0.28, 0.85 * v, out, { slideTo: 38 });
        this.noise(t, 0.05, 0.5 * v, out, { type: 'bandpass', freq: 1500 * p, q: 1.5 });
        this.noise(t + 0.045, 0.16, 0.3 * v, out, { type: 'lowpass', freq: 420 });
        this.osc('sawtooth', 100, t + 0.05, 0.9, 0.05 * v, out, { filter: 700, attack: 0.05 });
        break;
      case 'snore':
        // in … and out
        this.noise(t, 0.85, 0.3 * v, out, { type: 'bandpass', freq: 190 * p, freqTo: 430 * p, q: 5, attack: 0.3 });
        this.osc('sawtooth', 62 * p, t + 0.1, 0.65, 0.12 * v, out, { filter: 380, q: 4, slideTo: 84 * p, attack: 0.2 });
        this.osc('sine', 760 * p, t + 1.0, 0.75, 0.05 * v, out, { slideTo: 430 * p, attack: 0.12 });
        this.noise(t + 1.0, 0.7, 0.05 * v, out, { type: 'bandpass', freq: 1900 * p, freqTo: 1100 * p, q: 3, attack: 0.15 });
        break;
      case 'projector':
        // a strip of film with holes in it, a second of it, and a motor that ought to be oiled
        for (let i = 0; i < 18; i++) {
          const at = t + i * (1 / 18) + (i % 5 === 3 ? 0.006 : 0);
          this.noise(at, 0.016, (i % 2 ? 0.1 : 0.15) * v, out, { type: 'bandpass', freq: (i % 2 ? 1900 : 2600) * p, q: 2.2 });
          this.osc('square', (i % 2 ? 96 : 118) * p, at, 0.02, 0.05 * v, out, { filter: 700 });
        }
        this.osc('triangle', 58 * p, t, 1.02, 0.07 * v, out, { attack: 0.03, filter: 240 });
        break;
      case 'giant':
        // somebody very big puts down a foot, on the other side of the wood
        this.osc('sine', 74 * p, t, 0.85, 1 * v, out, { slideTo: 26 * p });
        this.osc('triangle', 41 * p, t + 0.02, 0.6, 0.5 * v, out, { slideTo: 22 * p, filter: 160 });
        this.noise(t, 0.5, 0.5 * v, out, { type: 'lowpass', freq: 260 * p, freqTo: 60, q: 0.7 });
        // (and snow falls off the trees)
        this.noise(t + 0.22, 0.9, 0.09 * v, out, { type: 'highpass', freq: 2600, q: 0.5, attack: 0.25 });
        break;
      case 'slide':
        // a slide whistle: something's on its way down
        this.osc('sine', 1900 * p, t, 0.8, 0.2 * v, out, { slideTo: 420 * p, attack: 0.03 });
        this.osc('triangle', 1912 * p, t, 0.8, 0.07 * v, out, { slideTo: 424 * p, attack: 0.03 });
        this.noise(t, 0.75, 0.035 * v, out, { type: 'bandpass', freq: 3800 * p, freqTo: 900 * p, q: 4, attack: 0.05 });
        break;
      case 'gavel':
        // wood on wood, in a room with a high ceiling
        for (const [at, k] of [[0, 1], [0.11, 0.16], [0.23, 0.07]] as const) {
          this.osc('triangle', 310 * p, t + at, 0.09, 0.62 * v * k, out, { slideTo: 190 * p, attack: 0.001 });
          this.osc('square', 690 * p, t + at, 0.03, 0.2 * v * k, out, { slideTo: 420 * p, attack: 0.001, filter: 2400 });
          this.noise(t + at, 0.035, 0.5 * v * k, out, { type: 'bandpass', freq: 1700 * p, q: 1.1, attack: 0.0008 });
        }
        this.osc('sine', 104 * p, t, 0.17, 0.62 * v, out, { slideTo: 60 * p, attack: 0.001 });
        break;
      case 'glass': {
        // a wet finger on the rim of a wine glass: one round note that comes and goes by itself
        const f = 392 * p;
        this.osc('sine', f, t, 2.2, 0.2 * v, out, { attack: 0.05 });
        this.osc('sine', f * 2.004, t, 1.5, 0.075 * v, out, { attack: 0.03 });
        this.osc('sine', f * 3.01, t, 0.8, 0.03 * v, out, { attack: 0.02 });
        break;
      }
      case 'shout': {
        // somebody who is VERY cross, in no language at all
        const n = 3 + Math.floor(Math.random() * 3);
        const mouths = [[720, 1250, 2600], [430, 1900, 2700], [520, 950, 2500], [340, 780, 2300]] as const;
        let at = t;
        for (let i = 0; i < n; i++) {
          const len = 0.07 + Math.random() * 0.07 + (i === n - 1 ? 0.13 : 0);
          const f = (205 + Math.random() * 70 + (i === n - 1 ? 40 : 0)) * p;
          this.throat(f, at, len, 0.5 * v, out, mouths[Math.floor(Math.random() * mouths.length)], { slideTo: f * (i === n - 1 ? 0.7 : 1.15), attack: 0.012 });
          at += len + 0.018;
        }
        break;
      }
      case 'cuckoo':
        // two little wooden pipes with a bellows behind them
        for (const [k, f] of [[0, 740], [1, 587]] as const) {
          const at = t + k * 0.36;
          this.osc('triangle', f * p, at, 0.3, 0.26 * v, out, { attack: 0.02, filter: 1900 * p });
          this.osc('sine', f * 2.01 * p, at, 0.24, 0.05 * v, out, { attack: 0.02 });
          this.noise(at, 0.16, 0.05 * v, out, { type: 'bandpass', freq: f * 2.4 * p, q: 3, attack: 0.015 });
        }
        this.noise(t + 0.72, 0.03, 0.08 * v, out, { type: 'bandpass', freq: 1400, q: 2 });
        break;
      case 'rimshot':
        // ba-dum … tss!
        this.osc('sine', 170 * p, t, 0.2, 0.55 * v, out, { slideTo: 90 * p });
        this.noise(t, 0.07, 0.2 * v, out, { type: 'bandpass', freq: 1700, q: 0.8 });
        this.osc('sine', 120 * p, t + 0.17, 0.24, 0.6 * v, out, { slideTo: 62 * p });
        this.noise(t + 0.17, 0.07, 0.18 * v, out, { type: 'bandpass', freq: 1300, q: 0.8 });
        this.osc('sine', 95, t + 0.5, 0.3, 0.6 * v, out, { slideTo: 42 });
        this.noise(t + 0.5, 0.14, 0.26 * v, out, { type: 'bandpass', freq: 2100, q: 0.6 });
        this.noise(t + 0.5, 1.5, 0.3 * v, out, { type: 'highpass', freq: 5200, attack: 0.002 });
        break;
      case 'applause':
        // everybody claps, each with their own hands and in their own time
        for (let who = 0; who < 22; who++) {
          const hands = 900 + Math.random() * 1900;
          const every = 0.17 + Math.random() * 0.12;
          const from = Math.random() * 0.5;
          const until = 2.2 + Math.random() * 1.3;
          for (let at = from; at < until; at += every * (0.9 + Math.random() * 0.2)) {
            const k = Math.min(1, (at + 0.25) * 2) * Math.min(1, (until - at) * 1.6 + 0.25);
            this.noise(t + at, 0.022 + Math.random() * 0.02, 0.15 * k * v, out, { type: 'bandpass', freq: hands * p, q: 1.1, attack: 0.001 });
          }
        }
        break;
      case 'laugh':
        // an audience that gets the joke: a dozen people go ha-ha-ha
        for (let who = 0; who < 13; who++) {
          let f = (who % 3 === 0 ? 135 : who % 3 === 1 ? 235 : 330) * (0.85 + Math.random() * 0.35) * p;
          let at = t + (who < 3 ? who * 0.06 : 0.1 + Math.random() * 0.55);
          const n = 5 + Math.floor(Math.random() * 6);
          const beat = 0.15 + Math.random() * 0.05;
          for (let i = 0; i < n; i++) {
            const k = (1 - i / (n + 2)) * (0.05 + Math.random() * 0.02) * v;
            this.noise(at, 0.05, k * 0.55, out, { type: 'bandpass', freq: 1500, q: 0.7, attack: 0.01 });
            this.throat(f * 1.12, at + 0.03, 0.1, k, out, who % 2 ? [820, 1250, 2700] : [620, 1050, 2500], { slideTo: f * 0.9 });
            f *= 0.965;
            at += beat * (1 + i * 0.03);
          }
        }
        break;
      case 'boo':
        for (let who = 0; who < 11; who++) {
          const f = (who % 2 ? 125 : 205) * (0.85 + Math.random() * 0.35) * p;
          const at = t + Math.random() * 0.35;
          this.throat(f, at, 1.5 + Math.random() * 0.6, 0.07 * v, out, [330, 780, 2300], { slideTo: f * 0.74, attack: 0.09, shaky: 0.012 });
        }
        this.noise(t, 1.9, 0.07 * v, out, { type: 'bandpass', freq: 500, q: 0.7, attack: 0.3 });
        break;
      case 'trombone':
        // somebody has lost: vuh, vuh, vuh, vuuuuuh
        [233, 220, 208, 196].forEach((f, i) => {
          const last = i === 3;
          const at = t + i * 0.36;
          const dur = last ? 1.5 : 0.32;
          this.osc('sawtooth', f * p, at, dur, 0.2 * v, out, { attack: 0.04, filter: 780, q: 3, slideTo: last ? f * 0.9 * p : f * 0.985 * p });
          this.osc('sawtooth', f * 1.004 * p, at, dur, 0.12 * v, out, { attack: 0.05, filter: 1500, q: 1, slideTo: last ? f * 0.9 * p : f * 0.985 * p });
          // (a hand in front of the bell: wah)
          if (last) for (let w = 0; w < 6; w++) this.osc('triangle', f * (0.99 - w * 0.016) * p, at + 0.2 + w * 0.2, 0.17, 0.13 * v, out, { attack: 0.07 });
        });
        break;
      case 'crickets':
        // nobody laughs. Somewhere a cricket. And then somebody coughs
        for (const [pitch, off, vol] of [[4350, 0, 0.075], [4870, 0.33, 0.045]]) {
          for (let at = off; at < 3; at += 0.62) {
            for (let i = 0; i < 4; i++) this.osc('sine', pitch * p, t + at + i * 0.042, 0.03, vol * v, out, { attack: 0.006 });
          }
        }
        for (const [at, k] of [[2.15, 1], [2.42, 0.7]]) {
          this.noise(t + at, 0.13, 0.2 * k * v, out, { type: 'bandpass', freq: 780, freqTo: 420, q: 1.1, attack: 0.004 });
          this.throat(150, t + at, 0.1, 0.09 * k * v, out, [560, 1100, 2300], { slideTo: 105 });
        }
        break;
      case 'moo':
        this.throat(118 * p, t, 0.42, 0.24 * v, out, [260, 640, 1900], { slideTo: 138 * p, attack: 0.09 });
        this.throat(138 * p, t + 0.3, 1.15, 0.34 * v, out, [430, 820, 2200], { slideTo: 92 * p, attack: 0.16, shaky: 0.01 });
        this.noise(t + 0.3, 1.0, 0.03 * v, out, { type: 'bandpass', freq: 700, q: 0.8, attack: 0.2 });
        break;
      case 'crowd':
        // … when nothing special happens (played over and over: it swells and fades)
        this.noise(t, 3.8, 0.1 * v, out, { type: 'bandpass', freq: 520 * p, q: 0.7, attack: 1.5 });
        this.noise(t, 3.4, 0.035 * v, out, { type: 'bandpass', freq: 1750 * p, q: 0.9, attack: 1.3 });
        break;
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

  /**
   * The music's mixing desk, built once: instruments → mix → a gentle
   * compressor → musicBus (the fader setMusic and duck move) → master, with a
   * reverb and an echo that return into the mix. The drums and the bass are
   * voices that are reused for every hit (see Voice); melodic notes are built
   * per note and disconnected when they end.
   */
  private buildMusic(ctx: AudioContext): void {
    this.mix = ctx.createGain();
    this.mix.gain.value = MIX_LEVEL;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18;
    comp.knee.value = 10;
    comp.ratio.value = 2.5;
    comp.attack.value = 0.008;
    comp.release.value = 0.2;
    this.trim = ctx.createGain();
    this.mix.connect(comp).connect(this.trim).connect(this.musicBus);

    // reverb: a long, darkening tail of noise
    const verbIn = ctx.createGain();
    const verb = ctx.createConvolver();
    verb.buffer = hallImpulse(ctx);
    this.verbRet = ctx.createGain();
    verbIn.connect(verb).connect(this.verbRet).connect(this.mix);

    // echo: each repeat a little darker than the last
    this.echo = ctx.createDelay(1);
    const echoTone = ctx.createBiquadFilter();
    echoTone.type = 'lowpass';
    echoTone.frequency.value = 2600;
    const echoFb = ctx.createGain();
    echoFb.gain.value = 0.32;
    this.echoRet = ctx.createGain();
    this.echoRet.gain.value = 0;
    this.echo.connect(echoTone).connect(echoFb).connect(this.echo);
    echoTone.connect(this.echoRet).connect(this.mix);

    /** A bus into the mix, with sends to the reverb and the echo. */
    const bus = (wet: number, echo = 0): GainNode => {
      const g = ctx.createGain();
      g.connect(this.mix);
      if (wet) {
        const s = ctx.createGain();
        s.gain.value = wet;
        g.connect(s).connect(verbIn);
      }
      if (echo) {
        const s = ctx.createGain();
        s.gain.value = echo;
        g.connect(s).connect(this.echo);
      }
      return g;
    };
    this.padBus = bus(0.4);
    this.leadBus = bus(0.3, 0.5);
    this.arpBus = bus(0.2, 0.15);
    const room = bus(0.2);
    const dry = this.mix;

    this.waves = {
      pulse25: pulseWave(ctx, 0.25),
      pulse12: pulseWave(ctx, 0.125),
      vibes: harmonics(ctx, [1, 0, 0, 0.25, 0, 0, 0, 0, 0, 0.05]),
      ep: harmonics(ctx, [1, 0.32, 0.1, 0.05]),
    };

    // one endless noise source feeds every noise drum through its own filter
    const noise = ctx.createBufferSource();
    noise.buffer = this.noiseBuf;
    noise.loop = true;
    noise.start();
    const filtered = (type: BiquadFilterType, freq: number, q = 0.7): BiquadFilterNode => {
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.Q.value = q;
      noise.connect(f);
      return f;
    };
    const osc = (type: OscillatorType): OscillatorNode => {
      const o = ctx.createOscillator();
      o.type = type;
      o.start();
      return o;
    };
    const voice = (src: AudioNode, dest: AudioNode, ...params: AudioParam[]) => new Voice(ctx, src, dest, params);
    const kickOsc = osc('sine');
    const snareOsc = osc('triangle');
    const woodOsc = osc('sine');
    const tomOsc = osc('sine');
    const bassOsc = osc('sawtooth');
    const bassF = ctx.createBiquadFilter();
    bassF.type = 'lowpass';
    bassF.frequency.value = 700;
    bassF.Q.value = 4;
    bassOsc.connect(bassF);
    const chipOsc = osc('square');
    chipOsc.setPeriodicWave(this.waves.pulse12);
    const riserF = filtered('bandpass', 400, 1.4);
    const riser = ctx.createGain();
    riser.gain.value = 0;
    riserF.connect(riser).connect(room);
    const kit = {
      kick: voice(kickOsc, dry, kickOsc.frequency),
      snare: voice(filtered('highpass', 1200), room),
      snareTone: voice(snareOsc, room, snareOsc.frequency),
      clap: voice(filtered('bandpass', 1400, 1.2), room),
      hat: voice(filtered('highpass', 7000), dry),
      shaker: voice(filtered('bandpass', 6500, 0.9), dry),
      crash: voice(filtered('highpass', 4200, 0.5), room),
      wood: voice(woodOsc, room, woodOsc.frequency),
      tom: voice(tomOsc, room, tomOsc.frequency),
      bass: voice(bassF, dry, bassOsc.frequency, bassF.frequency),
      chip: voice(chipOsc, this.padBus, chipOsc.frequency),
    };
    this.kit = { ...kit, kickOsc, snareOsc, woodOsc, tomOsc, bassOsc, bassF, chipOsc, riser, riserF, all: Object.values(kit) };
  }

  /**
   * How wild the music is, 0..1. As it rises the tracks add layers: more
   * percussion, then a counter-melody and a lead that trades phrases with an
   * answering instrument, then fuller drums, fills, crashes and pumping pads,
   * and at 1 a riser into every phrase. New layers only ever come in on a bar
   * line; the level itself glides to `level` over `ramp` seconds.
   */
  setIntensity(level: number, ramp = 2): void {
    const to = Number.isFinite(level) ? clamp(level) : this.lvTo;
    if (!this.ctx) {
      this.lvFrom = this.lvTo = to;
      this.lvRamp = 0;
      return;
    }
    const now = this.ctx.currentTime;
    this.lvFrom = this.intensityAt(now);
    this.lvTo = to;
    this.lvT0 = now;
    this.lvRamp = Math.max(0, ramp);
  }

  private intensityAt(t: number): number {
    const k = this.lvRamp > 0 ? (t - this.lvT0) / this.lvRamp : 1;
    return k >= 1 ? this.lvTo : this.lvFrom + (this.lvTo - this.lvFrom) * Math.max(0, k);
  }

  /** Fade to another track (null = silence). `over`: it's played while the show stands still (see hold). */
  setMusic(track: TrackName | null, fade = 1.0, over = false): void {
    if (this.kept && !over) {
      // the show stands still (see hold): this is for when it goes on
      if (track !== this.kept.track) this.kept = { ...this.kept, track, step: 0, played: 0, ahead: 0 };
      return;
    }
    if (!this.ctx) {
      this.track = track;
      return;
    }
    const ctx = this.ctx;
    const target = CONFIG.audio.music ? CONFIG.audio.musicVolume : 0;
    let calledOff = false;
    if (this.switching !== null) {
      if (track === this.wanted) return; // already on its way
      window.clearTimeout(this.switching);
      this.switching = null;
      calledOff = true;
    }
    this.wanted = track;
    if (track === this.track && this.seqTimer !== null) {
      // still playing: if a switch away from it was called off, just come back up
      if (calledOff) this.musicBus.gain.setTargetAtTime(target * this.musicGain, ctx.currentTime, 0.25);
      return;
    }
    this.musicBus.gain.setTargetAtTime(0, ctx.currentTime, fade / 4);
    const start = () => {
      this.switching = null;
      this.track = track;
      this.step = 0;
      this.nextStepTime = ctx.currentTime + 0.05;
      this.trackT0 = this.nextStepTime;
      this.bpm = track ? TRACKS[track].bpm : 120;
      if (this.seqTimer !== null) clearInterval(this.seqTimer);
      this.seqTimer = null;
      if (!track) return;
      this.prepare(TRACKS[track], this.nextStepTime);
      this.musicBus.gain.cancelScheduledValues(ctx.currentTime);
      this.musicBus.gain.setTargetAtTime(target * this.musicGain, ctx.currentTime, 0.4);
      this.seqTimer = window.setInterval(() => this.schedule(), 25);
    };
    if (this.seqTimer !== null) this.switching = window.setTimeout(start, fade * 1000);
    else start();
  }

  /** A new track starts at `t`: cut off what the old one left scheduled, and set up the mix for it. */
  private prepare(spec: TrackSpec, t: number): void {
    const k = this.kit;
    for (const v of k.all) v.reset(t);
    for (const p of [k.riser.gain, k.riserF.frequency, this.padBus.gain]) p.cancelScheduledValues(t);
    k.riser.gain.setValueAtTime(0, t);
    this.padBus.gain.setValueAtTime(1, t);
    this.pumpUntil = 0;
    this.lvBar = -1;
    this.trim.gain.setValueAtTime(spec.gain, t);
    this.verbRet.gain.setValueAtTime(spec.verb, t);
    this.echoRet.gain.setValueAtTime(spec.echo, t);
    this.echo.delayTime.setValueAtTime(45 / spec.bpm, t); // a dotted eighth
  }

  /** 1 on every beat of the music, decaying to 0 before the next (for things that dance). */
  pulse(): number {
    if (!this.ctx || !this.track) return 0;
    const beats = ((this.ctx.currentTime - this.trackT0) * this.bpm) / 60;
    if (beats < 0) return 0;
    return Math.exp(-(beats - Math.floor(beats)) * 5);
  }

  /**
   * The show stands still: the music stops where it is, and goes on from exactly
   * there afterwards. Something else may be played in the meantime.
   */
  hold(on: boolean): void {
    const ctx = this.ctx;
    if (on === (this.kept !== null)) return;
    if (!ctx) {
      this.kept = on ? { track: this.track, step: 0, played: 0, ahead: 0, bpm: this.bpm, lv: this.lvTo } : null;
      return;
    }
    const now = ctx.currentTime;
    if (this.switching !== null) {
      // on its way to another track: that's the one it'll come back to
      window.clearTimeout(this.switching);
      this.switching = null;
    }
    if (this.seqTimer !== null) clearInterval(this.seqTimer);
    if (on) {
      const same = this.seqTimer !== null && (this.wanted === this.track || this.wanted === null);
      this.kept = {
        track: same ? this.track : this.wanted,
        step: same ? this.step : 0,
        played: same ? now - this.trackT0 : 0,
        ahead: same ? this.nextStepTime - now : 0,
        bpm: this.bpm,
        lv: this.lvTo,
      };
      this.seqTimer = null;
      this.track = this.wanted = null;
      this.musicBus.gain.cancelScheduledValues(now);
      this.musicBus.gain.setTargetAtTime(0, now, 0.06);
      return;
    }
    const k = this.kept!;
    this.kept = null;
    this.setIntensity(k.lv, 0.3);
    this.seqTimer = null;
    this.track = this.wanted = null;
    if (!k.track) {
      this.musicBus.gain.setTargetAtTime(0, now, 0.1);
      return;
    }
    if (!k.played) {
      this.setMusic(k.track, 0);
      return;
    }
    const t = now + 0.08;
    this.track = this.wanted = k.track;
    this.step = k.step;
    this.bpm = k.bpm;
    this.trackT0 = t - k.played;
    this.nextStepTime = Math.max(t, t + k.ahead);
    this.prepare(TRACKS[k.track], t);
    this.musicBus.gain.cancelScheduledValues(now);
    this.musicBus.gain.setTargetAtTime((CONFIG.audio.music ? CONFIG.audio.musicVolume : 0) * this.musicGain, now, 0.15);
    this.seqTimer = window.setInterval(() => this.schedule(), 25);
  }

  /** The music's position in beats since the track began, exactly as it's heard (null = no music). */
  beats(): number | null {
    if (!this.ctx || !this.track || this.seqTimer === null) return null;
    const heard = this.ctx.currentTime - (this.ctx.outputLatency || this.ctx.baseLatency || 0);
    return ((heard - this.trackT0) * this.bpm) / 60;
  }
  get tempo(): number {
    return this.bpm;
  }
  /** Play the current track faster or slower from the next 16th on (the disco game speeds up). */
  setTempo(bpm: number): void {
    if (!this.ctx || !this.track || this.seqTimer === null) return;
    this.trackT0 = this.nextStepTime - ((this.step / 4) * 60) / bpm;
    this.bpm = bpm;
  }

  /**
   * Make way for speech: the music goes down a lot, the effects a little, and
   * everything steps aside in the middle, where the words are. That way a race
   * keeps its rumble and its sparkle while Kurt comments on it.
   */
  duck(on: boolean): void {
    if (!this.ctx) return;
    this.musicGain = on ? 0.35 : 1;
    const t = this.ctx.currentTime;
    this.sfxBus.gain.setTargetAtTime(CONFIG.audio.sfxVolume * (on ? 0.6 : 1), t, on ? 0.08 : 0.25);
    this.room.gain.setTargetAtTime(on ? -9 : 0, t, on ? 0.06 : 0.25);
    const target = (CONFIG.audio.music ? CONFIG.audio.musicVolume : 0) * this.musicGain;
    if (this.track) this.musicBus.gain.setTargetAtTime(target, t, 0.25);
    if (this.oldSpeaker?.age) this.oldSpeaker.dirty.gain.setTargetAtTime(this.oldLevel, t, on ? 0.08 : 0.25);
  }

  private schedule(): void {
    const ctx = this.ctx!;
    const track = this.track;
    if (!track) return;
    const spec = TRACKS[track];
    const sd = 60 / this.bpm / 4;
    // the page was too busy to keep up: skip what's late rather than play it all at once
    while (this.nextStepTime < ctx.currentTime - 0.08) {
      this.nextStepTime += sd;
      this.step++;
    }
    const b = this.beat;
    while (this.nextStepTime < ctx.currentTime + 0.12) {
      const s = this.step;
      const bar = Math.floor(s / 16);
      if (bar !== this.lvBar) {
        // layers only change on a bar line
        this.lvBar = bar;
        this.barLv = this.intensityAt(this.nextStepTime);
      }
      b.s = s;
      b.i = s % 16;
      b.bar = bar % 8;
      b.B = Math.floor(bar / 8) % 2 === 1;
      b.sd = sd;
      b.t = this.nextStepTime + swingAt(spec, b.i) * sd;
      b.lv = this.barLv;
      spec.play(this, b);
      this.nextStepTime += sd;
      this.step++;
    }
  }

  // instruments used by the tracks – the drums and the bass are reused voices (see Voice)
  kick(t: number, v = 1) {
    const k = this.kit;
    const tt = k.kick.hit(t, 0.85 * v, 0.002, 0.055);
    k.kickOsc.frequency.setValueAtTime(155, tt);
    k.kickOsc.frequency.setTargetAtTime(48, tt, 0.03);
  }
  snare(t: number, v = 1) {
    const k = this.kit;
    const tt = k.snare.hit(t, 0.42 * v, 0.001, 0.04);
    k.snareTone.hit(tt, 0.22 * v, 0.001, 0.022);
    k.snareOsc.frequency.setValueAtTime(240, tt);
    k.snareOsc.frequency.setTargetAtTime(150, tt, 0.025);
  }
  clap(t: number, v = 1) {
    const c = this.kit.clap;
    c.hit(t, 0.3 * v, 0.001, 0.005);
    c.hit(t + 0.011, 0.3 * v, 0.001, 0.005);
    c.hit(t + 0.022, 0.32 * v, 0.001, 0.035);
  }
  hat(t: number, v = 1, open = false) {
    this.kit.hat.hit(t, 0.18 * v, 0.001, open ? 0.07 : 0.011);
  }
  shaker(t: number, v = 1) {
    this.kit.shaker.hit(t, 0.12 * v, 0.006, 0.022);
  }
  /** A woodblock click – a rimshot, or a clock ticking. */
  wood(t: number, v = 1, hz = 1700) {
    const k = this.kit;
    const tt = k.wood.hit(t, 0.22 * v, 0.0008, 0.012);
    k.woodOsc.frequency.setValueAtTime(hz, tt);
  }
  tom(t: number, midi: number, v = 1) {
    const k = this.kit;
    const hz = NOTE(midi);
    const tt = k.tom.hit(t, 0.5 * v, 0.002, 0.11);
    k.tomOsc.frequency.setValueAtTime(hz * 1.7, tt);
    k.tomOsc.frequency.setTargetAtTime(hz, tt, 0.02);
  }
  crash(t: number, v = 1) {
    this.kit.crash.hit(t, 0.16 * v, 0.002, 0.45);
  }
  /** A noise sweep that rises for `dur` seconds, into the next downbeat. */
  riser(t: number, dur: number, v = 1) {
    const k = this.kit;
    k.riser.gain.setValueAtTime(0, t);
    k.riser.gain.linearRampToValueAtTime(0.1 * v, t + dur);
    k.riser.gain.setTargetAtTime(0, t + dur, 0.03);
    k.riserF.frequency.setValueAtTime(300, t);
    k.riserF.frequency.exponentialRampToValueAtTime(8000, t + dur);
  }
  bass(t: number, midi: number, dur: number, v = 1, type: OscillatorType = 'sawtooth') {
    const k = this.kit;
    if (k.bassOsc.type !== type) k.bassOsc.type = type;
    const tt = k.bass.hit(t, 0.3 * v, 0.006, Math.max(0.025, dur * 0.4));
    k.bassOsc.frequency.setValueAtTime(NOTE(midi), tt);
    k.bassF.frequency.setValueAtTime(1600, tt);
    k.bassF.frequency.setTargetAtTime(650, tt, 0.06);
  }
  /** One note of a fast chiptune arpeggio (a pulse wave that pumps with the pads). */
  chip(t: number, midi: number, v = 1) {
    const k = this.kit;
    const tt = k.chip.hit(t, 0.05 * v, 0.001, 0.08);
    k.chipOsc.frequency.setValueAtTime(NOTE(midi), tt);
  }
  pluck(t: number, midi: number, dur: number, v = 1, type: Wave = 'square', filter = 3000) {
    this.note(t, midi, dur, 0.09 * v, this.arpBus, { wave: type, vol: 1, attack: 0.004, release: dur / 4.5, plucked: true, cutoff: filter, sweep: 1.6 });
  }
  pad(t: number, midis: number[], dur: number, v = 1, cutoff = 1400) {
    const ctx = this.ctx!;
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = cutoff;
    const g = ctx.createGain();
    const peak = 0.03 * v;
    // swell in, settle, and fade out into the next chord
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + dur * 0.25);
    g.gain.setTargetAtTime(peak * 0.55, t + dur * 0.25, dur * 0.35);
    g.gain.setTargetAtTime(0, t + dur, dur * 0.07);
    f.connect(g).connect(this.padBus);
    const oscs: OscillatorNode[] = [];
    for (const m of midis) {
      for (const det of [-9, 9]) {
        const o = ctx.createOscillator();
        o.type = 'sawtooth';
        o.frequency.value = NOTE(m);
        o.detune.value = det;
        o.connect(f);
        o.start(t);
        o.stop(t + dur * 1.45);
        oscs.push(o);
      }
    }
    if (!oscs.length) return;
    oscs[0].onended = () => {
      for (const o of oscs) o.disconnect();
      f.disconnect();
      g.disconnect();
    };
  }
  /** A melody note (with echo). */
  lead(t: number, midi: number, dur: number, v: number, p: Patch) {
    this.note(t, midi, dur, p.vol * v, this.leadBus, p);
  }
  /** A short chord (comping, stabs). */
  stab(t: number, midis: number[], dur: number, v: number, p: Patch) {
    for (const m of midis) this.note(t, m, dur, p.vol * v, this.arpBus, p);
  }
  /** Duck the pads and let them swell back over `len` seconds – sidechain-style pumping. */
  pump(t: number, depth: number, len: number) {
    if (t < this.pumpUntil) return;
    const g = this.padBus.gain;
    g.setValueAtTime(1, t);
    g.linearRampToValueAtTime(1 - clamp(depth), t + 0.012);
    g.linearRampToValueAtTime(1, t + len);
    this.pumpUntil = t + len;
  }

  /** One melodic note: oscillator(s) → [lowpass] → envelope → `dest`, all disconnected again when it ends. */
  private note(t: number, midi: number, dur: number, vol: number, dest: AudioNode, p: Patch): void {
    const ctx = this.ctx!;
    const g = ctx.createGain();
    const parts: AudioNode[] = [g];
    let into: AudioNode = g;
    if (p.cutoff) {
      const f = ctx.createBiquadFilter();
      f.type = 'lowpass';
      f.Q.value = p.q ?? 0.8;
      f.frequency.setValueAtTime(p.cutoff * (p.sweep ?? 1), t);
      if (p.sweep) f.frequency.setTargetAtTime(p.cutoff, t, Math.max(0.02, dur / 3));
      f.connect(g);
      parts.push(f);
      into = f;
    }
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + p.attack);
    let end: number;
    if (p.plucked) {
      g.gain.setTargetAtTime(0, t + p.attack, p.release);
      end = t + p.attack + p.release * 7;
    } else {
      const off = t + Math.max(p.attack, dur * 0.92);
      g.gain.setValueAtTime(vol, off);
      g.gain.setTargetAtTime(0, off, p.release);
      end = off + p.release * 7;
    }
    g.connect(dest);
    const oscs: OscillatorNode[] = [];
    for (const det of p.detune ? [-p.detune, p.detune] : [0]) {
      const o = ctx.createOscillator();
      if (p.wave === 'sine' || p.wave === 'square' || p.wave === 'sawtooth' || p.wave === 'triangle') o.type = p.wave;
      else o.setPeriodicWave(this.waves[p.wave]);
      o.frequency.value = NOTE(midi);
      o.detune.value = det;
      o.connect(into);
      o.start(t);
      o.stop(end);
      oscs.push(o);
    }
    oscs[0].onended = () => {
      for (const n of [...oscs, ...parts]) n.disconnect();
    };
  }

  // ───────────────────────────── VOICE ─────────────────────────────

  /** Reads the manifest of each voice-file folder in use (see voiceDirs); a folder without one is left out. */
  private async loadVoiceSets(): Promise<void> {
    const sets = await Promise.all(
      voiceDirs().map(async (dir): Promise<VoiceSet | null> => {
        try {
          const res = await fetch(`${import.meta.env.BASE_URL}${dir}/manifest.json`, { cache: 'no-cache' });
          return res.ok ? { dir, lines: (await res.json()) as VoiceSet['lines'] } : null;
        } catch {
          return null; // no files yet (or the dev server's index page instead of JSON)
        }
      }),
    );
    this.voiceSets = sets.filter((s): s is VoiceSet => s !== null);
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

  /** One mp3 of speech. Resolves when it has been said (or cut off). */
  private async playVoice(data: ArrayBuffer, rate: number, token: number): Promise<void> {
    const buf = await this.ctx!.decodeAudioData(data);
    if (token !== this.speakingToken) return;
    const ctx = this.ctx!; // (there may be a new one by now, see startOver)
    // every line at about the same loudness, whichever AI voice made it (see levelVoice)
    levelVoice(
      Array.from({ length: buf.numberOfChannels }, (_, i) => buf.getChannelData(i)),
      buf.sampleRate,
    );
    const src = ctx.createBufferSource();
    src.buffer = buf;
    // (slower is deeper too: somebody large borrows Kurt's voice)
    src.playbackRate.value = rate;
    src.connect(this.voiceBus);
    this.voiceSource = src;
    this.duck(true);
    await new Promise<void>((resolve) => {
      src.onended = () => resolve();
      src.start();
      // (if the loudspeaker disappears in the middle of it, nobody ever says that it's over)
      window.setTimeout(resolve, (buf.duration / rate) * 1000 + 1500);
    });
    if (this.voiceSource === src) this.voiceSource = null;
    this.duck(false);
  }

  /**
   * Speak a line. Uses a pre-generated AI voice file (public/voice/<hash>.mp3, or
   * public/voice-elevenlabs/ first when that's chosen) if one exists for exactly
   * this text, otherwise the browser's Danish voice, otherwise stays silent.
   * Resolves when finished (or when a reader would be done).
   *
   * `rate` makes somebody else out of Kurt (slow and deep, say). A guest who has
   * a voice of their own brings their own speed instead (see content/stemmer.ts).
   */
  async speak(text: string, rate = 1, clip?: ArrayBuffer): Promise<void> {
    this.stopVoice();
    const token = this.speakingToken;
    const mode = CONFIG.audio.voice;
    const plain = voiceText(text);
    const readingTime = (1200 + plain.length * 62) / rate;
    if (!this.ctx || mode === 'off') {
      await sleep(readingTime);
      return;
    }
    if (clip) {
      try {
        return await this.playVoice(clip, rate, token);
      } catch (e) {
        console.warn('Kunne ikke afspille stemmen', e);
      }
    }
    const id = hash(plain);
    for (const set of mode === 'auto' || mode === 'files' ? this.voiceSets : []) {
      if (!(id in set.lines)) continue;
      try {
        const res = await fetch(`${import.meta.env.BASE_URL}${set.dir}/${id}.mp3`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const said = set.lines[id];
        const speed = typeof said === 'object' ? (said.fart ?? rate) : rate;
        return await this.playVoice(await res.arrayBuffer(), speed, token);
      } catch (e) {
        console.warn('Kunne ikke afspille stemmefil', `${set.dir}/${id}.mp3`, e);
      }
    }
    if (token !== this.speakingToken) return;
    if ((mode === 'auto' || mode === 'browser') && 'speechSynthesis' in window) {
      const voice = danishVoice();
      if (voice) {
        this.duck(true);
        await new Promise<void>((resolve) => {
          const u = new SpeechSynthesisUtterance(plain);
          u.voice = voice;
          u.lang = voice.lang;
          u.rate = 1.0;
          u.pitch = 1.0;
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

/**
 * A folder of voice files in public/ and the lines it has (its manifest.json:
 * id → text, or more about it: `fart` = a guest with their own voice says it, at that speed).
 */
interface VoiceSet {
  dir: string;
  lines: Record<string, string | { text: string; fart?: number }>;
}

/**
 * The folders in public/ that Kurt's voice files are taken from, best first:
 * ElevenLabs' when it's chosen (CONFIG.audio.voiceFiles, or ?voices=elevenlabs
 * in the address), then OpenAI's – so a line ElevenLabs hasn't got yet still
 * gets an AI voice.
 */
function voiceDirs(): string[] {
  const asked = new URLSearchParams(location.search).get('voices');
  const which = asked === 'elevenlabs' || asked === 'openai' ? asked : CONFIG.audio.voiceFiles;
  return which === 'elevenlabs' ? ['voice-elevenlabs', 'voice'] : ['voice'];
}

/**
 * The best Danish voice the browser has. Edge's online "Natural" voices and
 * macOS's premium/enhanced ones sound far more human than the old built-in ones;
 * a male voice is preferred because Kurt's AI voice is one.
 */
function danishVoice(): SpeechSynthesisVoice | null {
  const danish = window.speechSynthesis.getVoices().filter((v) => v.lang?.toLowerCase().startsWith('da'));
  const score = (v: SpeechSynthesisVoice) =>
    (/natural|neural|online|premium|enhanced/i.test(v.name) ? 2 : 0) + (/jeppe|magnus/i.test(v.name) ? 1 : 0);
  return danish.sort((a, b) => score(b) - score(a))[0] ?? null;
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));

// ───────────────────────────── MUSIC PARTS ─────────────────────────────

/** The music's level into its compressor (each track's `gain` trims what comes out). */
const MIX_LEVEL = 0.4;
/** From this intensity on, everything plays – the riser too. */
const FULL = 0.97;

/**
 * A drum or bass voice that is built once and then played by automating its
 * gain (the caller automates its pitch), so a hit creates no new nodes. A new
 * hit starts from wherever the last one's decay has got to: no clicks, and it
 * chokes the last one, like a closed hi-hat cutting off an open one.
 */
class Voice {
  readonly out: GainNode;
  private readonly params: AudioParam[];
  /** When the last hit's decay began (-1: silent). */
  private from = -1;
  private peak = 0;
  private tau = 1;

  constructor(ctx: BaseAudioContext, src: AudioNode, dest: AudioNode, params: AudioParam[]) {
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    src.connect(this.out).connect(dest);
    this.params = params;
  }

  /** Rise to `peak` in `attack` s, then decay with time constant `tau` s. Returns when the hit really starts. */
  hit(t: number, peak: number, attack: number, tau: number): number {
    const g = this.out.gain;
    t = Math.max(t, this.from + 0.001);
    g.setValueAtTime(this.from < 0 ? 0 : this.peak * Math.exp(-(t - this.from) / this.tau), t);
    g.linearRampToValueAtTime(peak, t + attack);
    g.setTargetAtTime(0, t + attack, tau);
    this.from = t + attack;
    this.peak = peak;
    this.tau = tau;
    return t;
  }

  /** Forget everything scheduled from `t` on (a new track starts there). */
  reset(t: number): void {
    const g = this.out.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0, t);
    for (const p of this.params) {
      p.cancelScheduledValues(t);
      p.setValueAtTime(p.value, t);
    }
    this.from = -1;
  }
}

/** The music's drum and bass voices and the nodes their notes are played on. */
interface Kit {
  kick: Voice;
  kickOsc: OscillatorNode;
  snare: Voice;
  snareTone: Voice;
  snareOsc: OscillatorNode;
  clap: Voice;
  hat: Voice;
  shaker: Voice;
  crash: Voice;
  wood: Voice;
  woodOsc: OscillatorNode;
  tom: Voice;
  tomOsc: OscillatorNode;
  bass: Voice;
  bassOsc: OscillatorNode;
  bassF: BiquadFilterNode;
  chip: Voice;
  chipOsc: OscillatorNode;
  riser: GainNode;
  riserF: BiquadFilterNode;
  all: Voice[];
}

type WaveName = 'pulse25' | 'pulse12' | 'vibes' | 'ep';
type Wave = 'sine' | 'square' | 'sawtooth' | 'triangle' | WaveName;

/** How a melodic instrument sounds. */
interface Patch {
  wave: Wave;
  vol: number;
  attack: number;
  /** Time constant of the fade after a held note – or, plucked, of its decay. */
  release: number;
  /** Plucked notes only decay (vibes, plucks); the others hold for as long as the note lasts. */
  plucked?: boolean;
  /** Two oscillators this many cents apart, for a fatter sound. */
  detune?: number;
  /** Lowpass cutoff in Hz; notes start at `sweep` × cutoff and close down to it. */
  cutoff?: number;
  sweep?: number;
  q?: number;
}

/** A pulse wave with the given duty cycle: the "square" channels of the old game consoles. */
function pulseWave(ctx: BaseAudioContext, duty: number): PeriodicWave {
  const re = [0];
  const im = [0];
  for (let k = 1; k < 48; k++) {
    re.push(Math.sin(2 * Math.PI * k * duty) / (Math.PI * k));
    im.push((1 - Math.cos(2 * Math.PI * k * duty)) / (Math.PI * k));
  }
  return ctx.createPeriodicWave(re, im);
}

/** A wave built from harmonics: amps[0] is the fundamental, amps[1] the octave, … */
function harmonics(ctx: BaseAudioContext, amps: number[]): PeriodicWave {
  return ctx.createPeriodicWave([0, ...amps.map(() => 0)], [0, ...amps]);
}

/** A synthetic hall: noise that decays and gets darker as it does, after a short pre-delay. */
function hallImpulse(ctx: BaseAudioContext, seconds = 2.2): AudioBuffer {
  const rate = ctx.sampleRate;
  const len = Math.floor(rate * seconds);
  const pre = Math.floor(rate * 0.015);
  const ir = ctx.createBuffer(2, len, rate);
  for (let ch = 0; ch < 2; ch++) {
    const d = ir.getChannelData(ch);
    let lp = 0;
    for (let i = pre; i < len; i++) {
      const k = (i - pre) / (len - pre);
      lp += (Math.random() * 2 - 1 - lp) * (0.85 - 0.7 * k);
      d[i] = lp * Math.pow(1 - k, 2.2);
    }
  }
  return ir;
}

/** One 16th of a track, as the sequencer hands it to TrackSpec.play. */
interface Beat {
  /** 16th since the track started, and within the bar (0–15). */
  s: number;
  i: number;
  /** Bar within the 8-bar phrase (0–7); every second phrase is the B section. */
  bar: number;
  B: boolean;
  /** When the 16th sounds (swing included) and how long a 16th is, in seconds. */
  t: number;
  sd: number;
  /** Intensity 0..1 – read when the bar started, so layers change on bar lines only. */
  lv: number;
}

interface TrackSpec {
  bpm: number;
  /** Swing: the share of each pair of 16ths (or 8ths, with swing8) that the first one gets. 0.5 = straight. */
  swing?: number;
  swing8?: boolean;
  /** Reverb and echo return levels. */
  verb: number;
  echo: number;
  /** Output level trim, set by measuring: see "the balance" at the top. */
  gain: number;
  play: (a: AudioEngine, b: Beat) => void;
}

/** How late a 16th comes because of swing, in 16ths. */
function swingAt(spec: TrackSpec, i: number): number {
  const r = spec.swing ?? 0.5;
  if (spec.swing8) return i % 4 === 2 ? 4 * r - 2 : i % 2 ? 2 * r - 1 : 0;
  return i % 2 ? 2 * r - 1 : 0;
}

/** A note in a melody: MIDI number and length in 16ths. */
interface Note {
  n: number;
  len: number;
}
/** A melody as [bar][16th]: the note that starts there, or null. */
type Line = (Note | null)[][];
/** A bass figure: per 16th the note that starts there, in semitones above the chord's root. */
type Riff = ({ n: number; len: number; lead: boolean } | null)[];

const PITCH: Record<string, number> = { c: 0, d: 2, e: 4, f: 5, g: 7, a: 9, b: 11 };

/** "e5", "f#4", "bb3" → MIDI. */
function toMidi(name: string): number {
  const m = /^([a-g])(#|b)?(\d)$/.exec(name);
  if (!m) throw new Error(`Unknown note "${name}"`);
  return 12 * (Number(m[3]) + 1) + PITCH[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
}

/** Splits a bar into its 16 steps, and finds where each note starts and how long it lasts. */
function steps<T extends { len: number }>(bar: string, make: (token: string) => T): (T | null)[] {
  const out = new Array<T | null>(16).fill(null);
  if (!bar.trim()) return out;
  const tok = bar.trim().split(/\s+/);
  if (tok.length !== 16) throw new Error(`A bar needs 16 steps: "${bar}"`);
  let last: T | null = null;
  tok.forEach((x, k) => {
    if (x === '-') {
      if (last) last.len++;
      return;
    }
    last = x === '.' ? null : make(x);
    out[k] = last;
  });
  return out;
}

/**
 * A melody, one string per bar: 16 steps (16ths) separated by spaces – a note
 * ("e5", "f#4", "bb3"), "-" to hold the note before it, or "." for silence.
 * An empty string is a silent bar.
 */
function line(...bars: string[]): Line {
  return bars.map((bar) => steps(bar, (x) => ({ n: toMidi(x), len: 1 })));
}

/** A bass figure: 16 steps of semitones above the chord's root, "-" holds, "." is silence, ">" leads into the next chord. */
function riff(bar: string): Riff {
  return steps(bar, (x) => {
    const n = x === '>' ? 0 : Number(x);
    if (Number.isNaN(n)) throw new Error(`Unknown bass step "${x}"`);
    return { n, len: 1, lead: x === '>' };
  });
}

/** This bar's chord and the next bar's, from the A and B progressions (8 bars each). */
function chordsAt(b: Beat, A: number[][], B: number[][]): [number[], number[]] {
  const prog = b.B ? B : A;
  return [prog[b.bar], b.bar < 7 ? prog[b.bar + 1] : (b.B ? A : B)[0]];
}

/** Calls `fn` with the note of `l` that starts on this 16th, if there is one. */
function at(l: Line, b: Beat, fn: (n: number, len: number) => void): void {
  const note = l[b.bar][b.i];
  if (note) fn(note.n, note.len);
}

/** The note of an A/B pair of melodies that starts on 16th `s` of the track. */
function noteAt(A: Line, B: Line, s: number): Note | null {
  if (s < 0) return null;
  const bar = Math.floor(s / 16);
  return (Math.floor(bar / 8) % 2 ? B : A)[bar % 8][s % 16];
}

/** Plays a bass figure over `root`; ">" approaches `next` from a semitone away. */
function playRiff(a: AudioEngine, b: Beat, r: Riff, root: number, next: number, gate: number, v: number, type: OscillatorType): void {
  const st = r[b.i];
  if (!st) return;
  const n = st.lead ? next + (next < root ? 1 : -1) : root + st.n;
  a.bass(b.t, n, st.len * b.sd * gate, v, type);
}

/** A layer that comes in at intensity `from`: silent below it, then 0.6 rising to 1 over the next quarter. */
function amt(lv: number, from: number): number {
  return lv < from ? 0 : 0.6 + 0.4 * clamp((lv - from) / 0.25);
}

const FILL_SNARE = [0.7, 0.3, 0.55, 0.75, 0, 0, 0, 0];
const FILL_TOMS = [0, 0, 0, 0, 55, 52, 48, 43];

/**
 * What every track gets as the show escalates: from 0.25 a fill ends each
 * phrase; from 0.75 a bigger fill every 4th bar, a crash on each phrase and
 * pumping pads; at full intensity a riser into every phrase. `roll` swaps the
 * fills for a snare roll through the last bar. Returns true on the 16ths where
 * a fill takes over from the backbeat.
 */
function escalate(a: AudioEngine, b: Beat, vol = 1, roll = false): boolean {
  const { i, t, sd, lv, bar } = b;
  if (lv >= 0.75) {
    if (bar === 0 && i === 0) a.crash(t, (0.6 + 0.4 * lv) * vol);
    if (i % 4 === 0) a.pump(t, 0.3 + 1.6 * (lv - 0.75), sd * 3);
  }
  if (lv >= FULL && bar === 7 && i === 0) a.riser(t, sd * 16, vol);
  if (roll) {
    if (lv < 0.75 || bar !== 7) return false;
    a.snare(t, (0.1 + 0.55 * (i / 15)) * vol);
    return true;
  }
  if (lv >= 0.75 && bar % 4 === 3) {
    if (i < 8) return false;
    if (FILL_SNARE[i - 8]) a.snare(t, FILL_SNARE[i - 8] * vol);
    if (FILL_TOMS[i - 8]) a.tom(t, FILL_TOMS[i - 8], 0.9 * vol);
    return true;
  }
  if (lv >= 0.25 && bar === 7 && i >= 12) {
    a.snare(t, [0.3, 0.45, 0.6, 0.85][i - 12] * vol);
    return true;
  }
  return false;
}

// ───────────────────────────── TRACKS ─────────────────────────────
// Each track is a small step sequencer (16ths) over 8-bar phrases that take
// turns between an A and a B section, each with its own chord progression.
// What plays depends on the intensity: ~0 is the plain groove, 0.25 adds
// percussion, 0.5 a counter-melody and a lead that trades phrases with an
// answering instrument, 0.75 fuller drums, fills, crashes and pumping pads,
// and full intensity a riser into every phrase.

// chord voicings (MIDI), root first
const C = [60, 64, 67, 71]; // Cmaj7
const Am = [57, 60, 64, 67]; // Am7
const F = [53, 57, 60, 64]; // Fmaj7
const G = [55, 59, 62, 65]; // G7
const Dm = [50, 53, 57, 60]; // Dm7
const Em = [52, 55, 59, 62]; // Em7
const E = [52, 56, 59, 62]; // E7
const Ab = [56, 60, 63, 67]; // Abmaj7
const Bb = [58, 62, 65, 70]; // Bb
const Cm = [60, 63, 67, 70]; // Cm7
const Fm = [53, 56, 60, 63]; // Fm7
const Eb = [51, 55, 58, 62]; // Ebmaj7

// melodic instruments
const VIBES: Patch = { wave: 'vibes', vol: 0.12, attack: 0.003, release: 0.4, plucked: true };
const FLUTE: Patch = { wave: 'triangle', vol: 0.08, attack: 0.06, release: 0.15 };
const EPIANO: Patch = { wave: 'ep', vol: 0.045, attack: 0.004, release: 0.2, plucked: true };
const CLAV: Patch = { wave: 'square', vol: 0.07, attack: 0.003, release: 0.09, plucked: true, cutoff: 1800, sweep: 2.2, q: 3 };
const WHISTLE: Patch = { wave: 'sine', vol: 0.09, attack: 0.02, release: 0.08 };
const SAWLEAD: Patch = { wave: 'sawtooth', vol: 0.045, attack: 0.015, release: 0.18, detune: 7, cutoff: 2400, sweep: 1.6, q: 2 };
const GLASS: Patch = { wave: 'triangle', vol: 0.09, attack: 0.002, release: 0.35, plucked: true };
const BRASS: Patch = { wave: 'sawtooth', vol: 0.05, attack: 0.03, release: 0.12, detune: 10, cutoff: 1600, sweep: 2 };
const PULSE50: Patch = { wave: 'square', vol: 0.06, attack: 0.002, release: 0.04 };
const PULSE25: Patch = { wave: 'pulse25', vol: 0.05, attack: 0.002, release: 0.04 };
const GHOST: Patch = { wave: 'sine', vol: 0.07, attack: 0.15, release: 0.35 };
const LOW: Patch = { wave: 'triangle', vol: 0.08, attack: 0.1, release: 0.3 };

const LOUNGE = {
  A: [C, Am, F, G, C, Am, Dm, G],
  B: [F, Em, Dm, C, F, Em, Dm, G],
  // the vibraphone's tune: sparse enough to talk over
  vibesA: line(
    '.  .  .  .  e5 -  g5 -  b5 -  -  -  a5 -  g5 -',
    'e5 -  -  -  -  -  .  .  .  .  .  .  .  .  .  .',
    '.  .  .  .  a5 -  c6 -  e6 -  -  -  d6 -  c6 -',
    'b5 -  -  -  -  -  .  .  .  .  .  .  d5 -  f5 -',
    'e5 -  -  -  g5 -  b5 -  d6 -  -  -  c6 -  b5 -',
    'c6 -  -  -  -  -  .  .  .  .  a5 -  g5 -  e5 -',
    'f5 -  -  -  a5 -  c6 -  -  -  a5 -  f5 -  d5 -',
    'g5 -  -  -  -  -  .  .  .  .  .  .  .  .  .  .',
  ),
  vibesB: line(
    'a5 -  -  -  c6 -  -  -  e6 -  -  -  c6 -  a5 -',
    'b5 -  -  -  -  -  -  -  .  .  g5 -  e5 -  .  .',
    'a5 -  -  -  f5 -  -  -  c6 -  -  -  a5 -  f5 -',
    'e5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    'a5 -  c6 -  e6 -  -  -  d6 -  c6 -  a5 -  -  -',
    'd6 -  -  -  b5 -  -  -  g5 -  -  -  e5 -  -  -',
    'f5 -  a5 -  c6 -  -  -  d6 -  c6 -  a5 -  -  -',
    'b5 -  -  -  -  -  -  -  d6 -  -  -  g5 -  -  -',
  ),
  // a flute answers in the gaps; in B it hums a slow line underneath instead
  answerA: line(
    '',
    '.  .  .  .  .  .  .  .  c6 -  b5 -  a5 -  g5 -',
    '',
    '.  .  .  .  .  .  g5 -  a5 -  b5 -  .  .  .  .',
    '',
    '.  .  .  .  .  .  e5 -  d5 -  .  .  .  .  .  .',
    '',
    '.  .  .  .  .  .  .  .  d6 -  b5 -  g5 -  f5 -',
  ),
  answerB: line(
    'c5 -  -  -  -  -  -  -  e5 -  -  -  -  -  -  -',
    'd5 -  -  -  -  -  -  -  b4 -  -  -  -  -  -  -',
    'c5 -  -  -  -  -  -  -  a4 -  -  -  -  -  -  -',
    '.  .  .  .  .  .  .  .  g5 -  a5 -  b5 -  d6 -',
    'c5 -  -  -  -  -  -  -  e5 -  -  -  -  -  -  -',
    'd5 -  -  -  -  -  -  -  g5 -  -  -  -  -  -  -',
    'f5 -  -  -  -  -  -  -  e5 -  -  -  -  -  -  -',
    'd5 -  -  -  -  -  -  -  f5 -  -  -  -  -  -  -',
  ),
  bass: riff('0  -  -  .  .  .  .  .  .  .  0  -  -  .  .  .'),
  walk: riff('0  -  -  .  .  .  7  -  .  .  0  -  -  .  >  -'),
};

const GROOVE = {
  A: [Am, F, C, G, Am, F, C, G],
  B: [Dm, Em, F, G, Dm, Em, F, E],
  bass: riff('0  .  .  0  .  .  0  .  .  .  7  .  0  .  .  .'),
  bassPop: riff('0  .  .  0  .  .  0  .  .  .  7  .  0  .  12 .'),
  bassBusy: riff('0  .  .  0  .  12 0  .  .  0  7  .  0  .  12 .'),
  // a clav riff (the call) and a whistle (the answer)
  callA: line(
    'e5 -  .  e5 .  .  d5 .  e5 -  .  g5 -  .  e5 .',
    'c5 -  -  .  a4 .  .  .  .  .  .  .  .  .  .  .',
    '',
    '',
    'e5 -  .  e5 .  .  d5 .  e5 -  .  g5 -  .  e5 .',
    'c5 -  -  .  a4 .  c5 .  f5 -  e5 .  c5 .  .  .',
    '',
    '',
  ),
  answerA: line(
    '',
    '',
    '.  .  .  .  g5 .  e5 .  g5 -  a5 .  g5 .  e5 .',
    'd5 -  -  .  b4 .  .  .  .  .  .  .  .  .  .  .',
    '',
    '',
    '.  .  .  .  g5 .  e5 .  g5 -  a5 .  c6 -  .  .',
    'b5 -  -  .  a5 .  g5 .  .  .  .  .  d5 .  .  .',
  ),
  callB: line(
    'd5 .  f5 .  a5 -  .  g5 -  .  f5 .  d5 .  .  .',
    '',
    'c5 .  f5 .  a5 -  .  c6 -  .  a5 .  f5 .  .  .',
    '',
    'd5 .  f5 .  a5 -  .  g5 -  .  f5 .  d5 .  .  .',
    '',
    'c5 .  f5 .  a5 -  .  c6 -  .  a5 .  e5 .  .  .',
    '',
  ),
  answerB: line(
    '',
    '.  .  .  .  e5 .  g5 .  b5 -  .  g5 -  .  e5 .',
    '',
    '.  .  .  .  d5 .  g5 .  b5 -  .  d6 -  .  b5 .',
    '',
    '.  .  .  .  e5 .  g5 .  b5 -  .  g5 -  .  e5 .',
    '',
    '.  .  .  .  g#5 - .  e5 .  .  d5 .  b4 -  .  .',
  ),
};

const SYNTH = {
  A: [Am, F, C, G, Am, F, C, G],
  B: [F, G, Em, Am, F, G, E, E],
  // a saw lead (the call) above the arpeggio, a glassy pluck answering
  callA: line(
    'a5 -  -  c6 -  -  e6 -  -  -  -  -  d6 -  c6 -',
    'c6 -  -  -  -  -  -  -  a5 -  -  -  -  -  -  -',
    '',
    '',
    'a5 -  -  c6 -  -  e6 -  -  -  -  -  d6 -  e6 -',
    'f6 -  -  -  e6 -  -  -  c6 -  -  -  a5 -  -  -',
    '',
    '',
  ),
  answerA: line(
    '',
    '',
    '.  .  .  .  g5 -  -  -  e5 -  -  -  g5 -  c6 -',
    'b5 -  -  -  -  -  -  -  -  -  -  -  .  .  .  .',
    '',
    '',
    '.  .  .  .  e5 -  g5 -  c6 -  -  -  b5 -  g5 -',
    'd6 -  -  -  -  -  -  -  b5 -  -  -  -  -  -  -',
  ),
  // B is the chorus: the lead sings all the way through
  callB: line(
    'a5 -  -  -  -  -  g5 -  a5 -  -  -  c6 -  -  -',
    'b5 -  -  -  -  -  a5 -  g5 -  -  -  d5 -  -  -',
    'e5 -  -  -  -  -  -  -  g5 -  -  -  b5 -  -  -',
    'a5 -  -  -  -  -  -  -  -  -  -  -  .  .  .  .',
    'a5 -  -  -  -  -  g5 -  a5 -  -  -  c6 -  -  -',
    'd6 -  -  -  -  -  c6 -  b5 -  -  -  g5 -  -  -',
    'g#5 - -  -  -  -  -  -  b5 -  -  -  e6 -  -  -',
    'd6 -  -  -  -  -  -  -  b5 -  -  -  g#5 - -  -',
  ),
  answerB: line('', '', '', '.  .  .  .  .  .  .  .  c6 -  b5 -  a5 -  e5 -', '', '', '', ''),
};

const CHIP = {
  A: [C, G, Am, F, C, G, Am, F],
  B: [Dm, G, Em, Am, F, G, C, G],
  tuneA: line(
    'c6 -  g5 -  e5 -  g5 -  c6 -  d6 -  e6 -  -  -',
    'd6 -  -  -  b5 -  g5 -  d6 -  -  -  b5 -  -  -',
    'c6 -  -  -  a5 -  e5 -  a5 -  b5 -  c6 -  -  -',
    'a5 -  -  -  -  -  .  .  g5 -  f5 -  e5 -  d5 -',
    'c6 -  g5 -  e5 -  g5 -  c6 -  d6 -  e6 -  c6 -',
    'd6 -  -  -  b5 -  g5 -  a5 -  b5 -  d6 -  -  -',
    'e6 -  -  -  c6 -  a5 -  c6 -  -  -  b5 -  a5 -',
    'a5 -  -  -  g5 -  -  -  f5 -  -  -  g5 -  -  -',
  ),
  tuneB: line(
    'f5 -  a5 -  d6 -  a5 -  f5 -  a5 -  d6 -  -  -',
    'b5 -  d6 -  b5 -  g5 -  f5 -  g5 -  b5 -  d6 -',
    'e6 -  -  -  b5 -  -  -  g5 -  -  -  b5 -  -  -',
    'a5 -  -  -  e5 -  -  -  a5 -  b5 -  c6 -  d6 -',
    'c6 -  -  -  a5 -  f5 -  a5 -  -  -  c6 -  -  -',
    'd6 -  -  -  b5 -  g5 -  b5 -  d6 -  g5 -  -  -',
    'e6 -  -  -  c6 -  g5 -  c6 -  -  -  e6 -  -  -',
    'd6 -  -  -  -  -  -  -  b5 -  -  -  d6 -  -  -',
  ),
  // the old tune, now a counter-melody: chord tones by index, -1 = rest
  counter: [0, -1, 2, -1, 1, 2, 3, -1, 2, -1, 1, 0, 1, -1, 2, 3],
};

const DIM = [57, 60, 63, 69]; // A C Eb A – the old tension chord
const AMIN = [57, 60, 64, 69]; // A C E A
const E7B9 = [52, 56, 59, 65]; // E G# B F

const TENSION = {
  // pads change every 2 bars over a pedal: A in the A section, F and E in B
  A: [DIM, DIM, AMIN, AMIN, DIM, DIM, AMIN, AMIN],
  B: [F, F, E7B9, E7B9, F, F, E7B9, E7B9],
  // a high, slow voice asks; a lower one answers
  callA: line('eb5 - -  -  -  -  -  -  .  .  .  .  d5 -  eb5 -', '', '', '', 'eb5 - -  -  -  -  -  -  .  .  .  .  f5 -  eb5 -', '', '', ''),
  answerA: line('', '', '.  .  .  .  c5 -  -  -  -  -  -  -  b4 -  -  -', '', '', '', '.  .  .  .  e5 -  -  -  -  -  -  -  c5 -  -  -', ''),
  callB: line('c6 -  -  -  -  -  -  -  b5 -  -  -  a5 -  -  -', '', '', '', 'a5 -  -  -  -  -  -  -  c6 -  -  -  e6 -  -  -', '', '', ''),
  answerB: line('', '', '.  .  .  .  g#4 - -  -  -  -  -  -  f4 -  -  -', '', '', '', '.  .  .  .  b4 -  -  -  -  -  -  -  d5 -  -  -', ''),
};

const FINALE = {
  A: [C, Em, F, G, Dm, G, C, C],
  B: [Am, F, C, G, F, G, Ab, Bb],
  // a big saw lead, and brass answering in the gaps
  callA: line(
    'g5 -  -  -  -  -  e5 -  g5 -  -  -  c6 -  -  -',
    'b5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    'a5 -  -  -  -  -  c6 -  -  -  a5 -  f5 -  -  -',
    'g5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    'a5 -  -  -  -  -  f5 -  a5 -  -  -  d6 -  -  -',
    'd6 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    'e6 -  -  -  -  -  -  -  c6 -  -  -  -  -  -  -',
    '',
  ),
  answerA: line(
    '',
    '.  .  .  .  .  .  .  .  g5 -  e5 -  b4 -  e5 -',
    '',
    '.  .  .  .  .  .  .  .  d5 -  g5 -  b5 -  d6 -',
    '',
    '.  .  .  .  .  .  .  .  b5 -  a5 -  g5 -  f5 -',
    '',
    '.  .  .  .  .  .  .  .  g5 -  a5 -  b5 -  .  .',
  ),
  callB: line(
    'c6 -  -  -  -  -  b5 -  a5 -  -  -  e5 -  -  -',
    'f5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    'e5 -  -  -  -  -  g5 -  c6 -  -  -  e6 -  -  -',
    'd6 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    'c6 -  -  -  -  -  a5 -  f5 -  -  -  a5 -  -  -',
    'b5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    'c6 -  -  -  -  -  eb6 - -  -  -  -  ab5 - -  -',
    'd6 -  -  -  -  -  -  -  f6 -  -  -  -  -  -  -',
  ),
  answerB: line(
    '',
    '.  .  .  .  .  .  .  .  a5 -  g5 -  f5 -  c5 -',
    '',
    '.  .  .  .  .  .  .  .  b5 -  c6 -  d6 -  g5 -',
    '',
    '.  .  .  .  .  .  .  .  d6 -  c6 -  b5 -  g5 -',
    '',
    '',
  ),
};

/** Four on the floor, a bass that jumps octaves, strings that swoop and a wah-wah guitar. */
const DISKO = {
  A: [Am, Am, F, G, Am, Am, Dm, E],
  B: [F, G, C, Am, F, G, E, E],
  // the strings sing, the brass answers
  stringsA: line(
    'e5 -  -  -  -  -  d5 e5 -  -  c5 -  a4 -  -  -',
    '.  .  .  .  a4 -  c5 -  d5 -  -  e5 -  -  -  -',
    'f5 -  -  -  -  -  e5 f5 -  -  e5 -  c5 -  -  -',
    'd5 -  -  -  -  -  -  -  b4 -  d5 -  g5 -  -  -',
    'e5 -  -  -  -  -  d5 e5 -  -  g5 -  a5 -  -  -',
    '.  .  .  .  a5 -  g5 -  e5 -  -  d5 -  -  c5 -',
    'd5 -  -  -  f5 -  -  -  a5 -  -  -  f5 -  -  -',
    'e5 -  -  -  g#5 - -  -  b5 -  -  -  -  -  -  -',
  ),
  brassA: line(
    '',
    'a5 .  a5 .  .  .  .  .  .  .  .  .  .  .  .  .',
    '',
    '.  .  .  .  .  .  .  .  .  .  .  .  .  g5 a5 b5',
    '',
    'c6 .  c6 .  .  .  .  .  .  .  .  .  .  .  .  .',
    '',
    '.  .  .  .  .  .  .  .  .  .  .  .  e5 g#5 b5 e6',
  ),
  stringsB: line(
    'a5 -  -  -  -  -  c6 -  -  -  a5 -  f5 -  -  -',
    'b5 -  -  -  -  -  d6 -  -  -  b5 -  g5 -  -  -',
    'c6 -  -  -  b5 -  g5 -  e5 -  -  -  g5 -  -  -',
    'a5 -  -  -  -  -  -  -  e5 -  g5 -  a5 -  -  -',
    'a5 -  -  -  -  -  c6 -  -  -  f6 -  e6 -  c6 -',
    'd6 -  -  -  -  -  b5 -  -  -  g5 -  b5 -  d6 -',
    'e6 -  -  -  -  -  -  -  d6 -  -  -  b5 -  -  -',
    'g#5 - -  -  b5 -  -  -  d6 -  -  -  e6 -  -  -',
  ),
  brassB: line(
    '.  .  .  .  .  .  .  .  .  .  .  .  .  .  f5 a5',
    '.  .  .  .  .  .  .  .  .  .  .  .  .  .  g5 b5',
    '',
    '.  .  .  .  .  .  .  .  .  .  a5 .  a5 .  .  .',
    '.  .  .  .  .  .  .  .  .  .  .  .  .  .  a5 c6',
    '.  .  .  .  .  .  .  .  .  .  .  .  .  .  b5 d6',
    'e5 .  e5 .  .  .  e5 .  e5 .  .  .  e5 .  g#5 .',
    'b5 .  b5 .  .  .  b5 .  b5 .  .  .  e6 .  e6 .',
  ),
};
const STRINGS: Patch = { wave: 'sawtooth', vol: 0.036, attack: 0.05, release: 0.2, detune: 12, cutoff: 3600, sweep: 1.3 };
const WAH: Patch = { wave: 'square', vol: 0.038, attack: 0.002, release: 0.05, plucked: true, cutoff: 1500, sweep: 3, q: 6 };

// a showdown: a lonely whistle over a guitar … and the horses come when it gets serious
const DUEL = {
  A: [[50, 53, 57], [50, 53, 57], [46, 50, 53], [45, 49, 52], [50, 53, 57], [53, 57, 60], [45, 49, 52], [50, 53, 57]],
  B: [[46, 50, 53], [53, 57, 60], [43, 46, 50], [50, 53, 57], [46, 50, 53], [48, 52, 55], [45, 49, 52], [45, 49, 52]],
  whistleA: line(
    'a4 -  d5 -  -  -  -  -  e5 -  f5 -  -  -  e5 d5',
    'a4 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    'a#4 - d5 -  -  -  -  -  f5 -  g5 -  -  -  f5 d5',
    'e5 -  -  -  -  -  -  -  -  -  .  .  .  .  .  .',
    'a5 -  -  -  g5 -  f5 -  e5 -  -  -  d5 -  -  -',
    'f5 -  -  -  e5 -  c5 -  -  -  -  -  .  .  .  .',
    'c#5 - -  -  e5 -  -  -  g5 -  -  -  f5 -  e5 -',
    'd5 -  -  -  -  -  -  -  -  -  .  .  .  .  .  .',
  ),
  whistleB: line(
    'd5 -  -  -  f5 -  -  -  a#5 - -  -  a5 -  f5 -',
    'a5 -  -  -  -  -  -  -  g5 -  f5 -  e5 -  f5 -',
    'g5 -  -  -  -  -  d5 -  -  -  a#4 - d5 -  g5 -',
    'f5 -  -  -  -  -  -  -  e5 -  d5 -  -  -  -  -',
    'a#5 - -  -  -  -  a5 -  g5 -  f5 -  -  -  d5 -',
    'g5 -  -  -  -  -  e5 -  c5 -  -  -  e5 -  g5 -',
    'a5 -  -  -  -  -  -  -  g5 -  -  -  e5 -  -  -',
    'c#5 - -  -  -  -  -  -  e5 -  -  -  a5 -  -  -',
  ),
  // two trumpets that have ridden far
  trumpet: line(
    '.  .  .  .  .  .  .  .  .  .  .  .  d5 d5 d5 .',
    'f5 -  -  .  c5 .  .  .  .  .  .  .  c5 c5 c5 .',
    'd5 -  -  .  g4 .  .  .  .  .  .  .  a4 a4 a4 .',
    'd5 -  -  .  .  .  .  .  .  .  .  .  .  .  .  .',
    '.  .  .  .  .  .  .  .  .  .  .  .  f5 f5 f5 .',
    'e5 -  -  .  c5 .  .  .  .  .  .  .  c5 d5 e5 .',
    'c#5 - -  -  -  -  .  .  e5 -  -  -  -  -  .  .',
    'a5 -  -  -  -  -  -  -  -  -  -  -  .  .  .  .',
  ),
};
/** A guitar whose sound trembles. */
const TWANG: Patch = { wave: 'sawtooth', vol: 0.085, attack: 0.002, release: 0.5, plucked: true, cutoff: 1500, sweep: 2.4, q: 2 };
const LONELY: Patch = { wave: 'sine', vol: 0.1, attack: 0.045, release: 0.16 };

// KEDEZILLA: the cosy tune from the evening's first slide, note for note, but in
// minor – and with an office for a drum kit (a typewriter, and a stamp for a snare)
const BOSS = {
  A: [Cm, Ab, Fm, G, Cm, Ab, [50, 53, 56, 60], G],
  B: [Fm, Eb, [50, 53, 56, 60], Cm, Fm, Eb, Ab, G],
  tuneA: line(
    '.  .  .  .  eb5 - g5 -  bb5 - -  -  ab5 - g5 -',
    'eb5 - -  -  -  -  .  .  .  .  .  .  .  .  .  .',
    '.  .  .  .  ab5 - c6 -  eb6 - -  -  d6 -  c6 -',
    'b5 -  -  -  -  -  .  .  .  .  .  .  d5 -  f5 -',
    'eb5 - -  -  g5 -  bb5 - d6 -  -  -  c6 -  bb5 -',
    'c6 -  -  -  -  -  .  .  .  .  ab5 - g5 -  eb5 -',
    'f5 -  -  -  ab5 - c6 -  -  -  ab5 - f5 -  d5 -',
    'g5 -  -  -  -  -  .  .  .  .  .  .  b4 -  d5 -',
  ),
  tuneB: line(
    'ab5 - -  -  c6 -  -  -  eb6 - -  -  c6 -  ab5 -',
    'bb5 - -  -  -  -  -  -  .  .  g5 -  eb5 - .  .',
    'ab5 - -  -  f5 -  -  -  c6 -  -  -  ab5 - f5 -',
    'eb5 - -  -  -  -  -  -  .  .  .  .  c5 -  d5 -',
    'ab5 - c6 -  eb6 - -  -  d6 -  c6 -  ab5 - -  -',
    'eb6 - -  -  bb5 - -  -  g5 -  -  -  eb5 - -  -',
    'f5 -  ab5 - c6 -  -  -  d6 -  c6 -  ab5 - -  -',
    'b5 -  -  -  -  -  -  -  d6 -  -  -  g5 -  -  -',
  ),
  // slow feet … and then they run
  walk: riff('0  -  -  -  .  .  .  .  0  -  -  -  .  .  3  2'),
  run: riff('0  .  0  12 .  0  11 .  0  .  0  7  .  6  5  >'),
};
/** Something big that breathes through a tube. */
// The prize-giving: a big band that has been told to keep quiet while Kurt talks.
const F6 = [53, 57, 60, 62]; // F A C D
const D7 = [50, 54, 57, 60];
const Gm = [55, 58, 62, 65]; // Gm7
const C7 = [48, 52, 55, 58];
const Bb6 = [58, 62, 65, 67];
const Bo = [59, 62, 65, 68]; // B diminished
const A7 = [57, 61, 64, 67];
const MUTED: Patch = { wave: 'square', vol: 0.03, attack: 0.012, release: 0.1, cutoff: 2100, sweep: 1.5, q: 5 };
const SECTION: Patch = { wave: 'sawtooth', vol: 0.046, attack: 0.014, release: 0.1, detune: 9, cutoff: 2300, sweep: 1.9, q: 1.4 };
const GALA = {
  A: [F6, D7, Gm, C7, F6, D7, Gm, C7],
  B: [Bb6, Bo, F6, D7, Gm, A7, Gm, C7],
  tuneA: line(
    '.  .  c5 -  f5 -  a5 -  c6 -  -  -  a5 -  .  .',
    'd6 -  -  -  c6 -  a5 -  f#5 - -  -  .  .  .  .',
    '.  .  bb5 - -  -  d6 -  -  -  bb5 - g5 -  -  -',
    'e5 -  -  -  g5 -  bb5 - a5 -  g5 -  .  .  .  .',
    '.  .  c5 -  f5 -  a5 -  c6 -  -  -  a5 -  .  .',
    'd6 -  -  -  f6 -  d6 -  c6 -  -  -  a5 -  -  -',
    'bb5 - a5 -  g5 -  bb5 - d6 -  -  -  c6 -  bb5 -',
    'c6 -  -  -  -  -  .  .  .  .  g5 -  a5 -  bb5 -',
  ),
  tuneB: line(
    'd6 -  -  -  -  -  bb5 - g5 -  -  -  f5 -  -  -',
    'd6 -  -  -  -  -  b5 -  g#5 - -  -  f5 -  -  -',
    'c6 -  -  -  -  -  a5 -  f5 -  a5 -  c6 -  -  -',
    'd6 -  c6 -  a5 -  f#5 - d5 -  -  -  .  .  .  .',
    '.  .  d5 -  g5 -  bb5 - d6 -  -  -  bb5 - -  -',
    'c#6 - -  -  a5 -  g5 -  e5 -  -  -  c#6 - -  -',
    'd6 -  -  -  bb5 - g5 -  d5 -  g5 -  bb5 - -  -',
    'c6 -  -  -  .  .  c6 -  c6 -  .  .  c6 -  -  -',
  ),
  walk1: riff('0  -  -  -  7  -  -  -  12 -  -  -  >  -  -  -'),
  walk2: riff('0  -  -  -  12 -  -  -  7  -  -  -  >  -  -  -'),
  // where the brass shouts back, bar by bar (16ths)
  shoutA: [[14], [12, 14], [0], [12, 14], [14], [], [], [6, 8]],
  shoutB: [[], [], [], [12, 14], [0], [], [], [2, 6, 8, 12]],
};
/** The `k` nearest notes of a chord under a note: what the rest of the section plays. */
function under(n: number, chord: number[], k: number): number[] {
  const out: number[] = [];
  for (let m = n - 3; out.length < k && m > n - 16; m--) if (chord.some((c) => (((m - c) % 12) + 12) % 12 === 0)) out.push(m);
  return out;
}

/** Little steel tongues, and a drum with pins that plucks them. */
const CELESTA: Patch = { wave: 'sine', vol: 0.12, attack: 0.001, release: 0.7, plucked: true };
const TUBA: Patch = { wave: 'sawtooth', vol: 0.085, attack: 0.035, release: 0.14, detune: 9, cutoff: 700, sweep: 2.6, q: 2.5 };

// the film trailer: D minor, naturally, and nothing is too big
const FILM = {
  A: [[50, 57, 62, 65], [46, 53, 58, 62], [41, 53, 57, 60], [48, 55, 60, 64], [50, 57, 62, 65], [46, 53, 58, 62], [43, 55, 58, 62], [45, 52, 57, 61]],
  B: [[46, 53, 58, 62], [48, 55, 60, 64], [50, 57, 62, 65], [41, 53, 57, 60], [46, 53, 58, 62], [48, 55, 60, 64], [43, 55, 58, 62], [45, 52, 57, 61]],
  hurry: [0, 0, 12, 0, 7, 0, 12, 0, 0, 0, 12, 7, 0, 12, 7, 5],
  drums: [2, 0, 0, 1, 0, 0, 2, 0, 0, 1, 0, 1, 2, 0, 1, 1],
  tuneA: line(
    'd5 -  -  -  -  -  a4 -  d5 -  -  -  e5 -  -  -',
    'f5 -  -  -  -  -  -  -  e5 -  -  -  d5 -  -  -',
    'c5 -  -  -  -  -  f5 -  a5 -  -  -  -  -  -  -',
    'g5 -  -  -  -  -  -  -  -  -  -  -  e5 -  f5 -',
    'a5 -  -  -  -  -  d5 -  a5 -  -  -  bb5 - -  -',
    'a5 -  -  -  g5 -  -  -  f5 -  -  -  d5 -  -  -',
    'g5 -  -  -  -  -  bb5 - a5 -  -  -  g5 -  -  -',
    'a5 -  -  -  -  -  -  -  c#6 - -  -  -  -  -  -',
  ),
  tuneB: line(
    'd6 -  -  -  -  -  c6 -  bb5 - -  -  f5 -  -  -',
    'g5 -  -  -  -  -  e5 -  g5 -  -  -  c6 -  -  -',
    'a5 -  -  -  -  -  f5 -  d5 -  -  -  -  -  -  -',
    'a5 -  -  -  -  -  c6 -  f6 -  -  -  -  -  -  -',
    'd6 -  -  -  -  -  f6 -  d6 -  -  -  bb5 - -  -',
    'c6 -  -  -  -  -  e6 -  c6 -  -  -  g5 -  -  -',
    'bb5 - -  -  -  -  d6 -  bb5 - -  -  a5 -  g5 -',
    'a5 -  -  -  -  -  -  -  -  -  -  -  -  -  -  -',
  ),
};

// ── what the host's phone brings along (src/magi/) ──

// stop press: a telegraph that won't be quiet, and an orchestra in a hurry
const NEWS = {
  A: [[50, 53, 57, 62], [50, 53, 57, 62], [46, 50, 53, 58], [48, 52, 55, 60], [50, 53, 57, 62], [53, 57, 60, 65], [46, 50, 53, 58], [45, 49, 52, 57]],
  fanfare: line(
    'd5 -  .  d5 d5 -  f5 -  a5 -  -  -  -  -  .  .',
    '.  .  .  .  a5 -  g5 -  f5 -  g5 -  a5 -  -  -',
    'bb5 - .  bb5 bb5 - a5 - f5 -  -  -  -  -  .  .',
    'g5 -  .  g5 g5 -  a5 -  bb5 - -  -  c6 -  -  -',
    'd6 -  .  d5 d5 -  f5 -  a5 -  -  -  -  -  .  .',
    '.  .  .  .  c6 -  a5 -  f5 -  a5 -  c6 -  -  -',
    'd6 -  -  -  c6 -  bb5 - a5 -  -  -  g5 -  f5 -',
    'e5 -  -  -  a5 -  -  -  c#6 - -  -  -  -  -  -',
  ),
  morse: [1, 1, 1, 0, 1, 0, 1, 1, 1, 0, 1, 0, 1, 1, 1, 0],
};
// somewhere out west: a horse at a walk, a guitar, and somebody who whistles
const WEST = {
  A: [[45, 57, 60, 64], [45, 57, 60, 64], [41, 57, 60, 65], [40, 56, 59, 64], [45, 57, 60, 64], [43, 55, 59, 62], [38, 57, 62, 65], [45, 57, 60, 64]],
  whistle: line(
    'e5 -  -  -  a5 -  -  -  g5 -  e5 -  -  -  -  -',
    'd5 -  -  -  e5 -  -  -  c5 -  -  -  -  -  .  .',
    'a4 -  -  -  c5 -  -  -  d5 -  e5 -  f5 -  -  -',
    'e5 -  -  -  -  -  -  -  -  -  .  .  .  .  .  .',
    'e5 -  -  -  a5 -  -  -  c6 -  a5 -  -  -  -  -',
    'b5 -  -  -  g5 -  -  -  e5 -  -  -  -  -  .  .',
    'd5 -  -  -  f5 -  e5 -  d5 -  c5 -  b4 -  -  -',
    'a4 -  -  -  -  -  -  -  -  -  -  -  .  .  .  .',
  ),
};
// very fine art: a harpsichord and a violin with its nose in the air
/** The way home: a music box, a drum, and in the end everybody. */
const HOME = {
  A: [[53, 57, 60, 65], [52, 55, 60, 67], [50, 57, 62, 65], [46, 58, 62, 65], [53, 57, 60, 65], [48, 58, 64, 67], [46, 58, 62, 65], [48, 55, 60, 64]],
  B: [[50, 57, 62, 65], [45, 57, 60, 64], [46, 58, 62, 65], [53, 57, 60, 65], [43, 58, 62, 67], [45, 57, 60, 65], [46, 58, 62, 65], [48, 58, 64, 67]],
  tuneA: line(
    'a5 -  -  -  g5 -  f5 -  c5 -  -  -  f5 -  g5 -',
    'g5 -  -  -  -  -  a5 -  g5 -  e5 -  c5 -  -  -',
    'f5 -  -  -  e5 -  d5 -  a4 -  -  -  d5 -  e5 -',
    'd5 -  -  -  -  -  -  -  .  .  bb4 - c5 -  d5 -',
    'c5 -  -  -  f5 -  -  -  a5 -  -  -  c6 -  -  -',
    'bb5 - -  -  a5 -  g5 -  e5 -  -  -  g5 -  -  -',
    'd5 -  f5 -  bb5 - -  -  a5 -  g5 -  f5 -  e5 -',
    'f5 -  -  -  e5 -  -  -  c5 -  -  -  -  -  .  .',
  ),
  tuneB: line(
    'd6 -  -  -  -  -  c6 -  a5 -  -  -  f5 -  a5 -',
    'c6 -  -  -  -  -  a5 -  e5 -  -  -  a5 -  -  -',
    'bb5 - -  -  -  -  a5 -  g5 -  -  -  f5 -  g5 -',
    'a5 -  -  -  -  -  -  -  .  .  c5 -  f5 -  a5 -',
    'bb5 - -  -  a5 -  g5 -  d5 -  -  -  g5 -  a5 -',
    'a5 -  -  -  g5 -  f5 -  c5 -  -  -  f5 -  -  -',
    'd5 -  f5 -  g5 -  a5 -  bb5 - -  -  d6 -  -  -',
    'c6 -  -  -  bb5 - g5 -  e5 -  -  -  g5 -  -  -',
  ),
  celloA: line(
    'a3 -  -  -  -  -  -  -  c4 -  -  -  -  -  -  -',
    'g3 -  -  -  -  -  -  -  e4 -  -  -  d4 -  c4 -',
    'a3 -  -  -  -  -  -  -  f4 -  -  -  e4 -  -  -',
    'd4 -  -  -  -  -  -  -  f4 -  -  -  -  -  -  -',
    'a3 -  -  -  -  -  -  -  f4 -  -  -  -  -  -  -',
    'e4 -  -  -  -  -  -  -  bb3 - -  -  c4 -  -  -',
    'd4 -  -  -  -  -  -  -  g4 -  -  -  f4 -  -  -',
    'f4 -  -  -  e4 -  -  -  g4 -  -  -  -  -  -  -',
  ),
  celloB: line(
    'f4 -  -  -  -  -  -  -  a4 -  -  -  -  -  -  -',
    'e4 -  -  -  -  -  -  -  c4 -  -  -  -  -  -  -',
    'd4 -  -  -  -  -  -  -  f4 -  -  -  -  -  -  -',
    'c4 -  -  -  -  -  -  -  f4 -  -  -  a4 -  -  -',
    'g4 -  -  -  -  -  -  -  bb4 - -  -  -  -  -  -',
    'a4 -  -  -  -  -  -  -  f4 -  -  -  -  -  -  -',
    'bb4 - -  -  -  -  -  -  g4 -  -  -  f4 -  -  -',
    'e4 -  -  -  -  -  -  -  g4 -  -  -  bb4 - -  -',
  ),
};

const FINE = {
  A: [[48, 64, 67, 72], [45, 64, 69, 72], [50, 65, 69, 74], [43, 62, 67, 71], [48, 64, 67, 72], [41, 65, 69, 72], [43, 65, 67, 71], [48, 64, 67, 72]],
  violin: line(
    'e5 -  -  -  -  -  f5 e5 d5 -  -  -  g5 -  -  -',
    'c5 -  -  -  e5 -  -  -  a5 -  -  -  -  -  g5 -',
    'f5 -  -  -  -  -  g5 f5 e5 -  -  -  d5 -  -  -',
    'b4 -  -  -  d5 -  -  -  g5 -  -  -  -  -  -  -',
    'g5 -  -  -  e5 -  -  -  c6 -  -  -  -  -  b5 -',
    'a5 -  -  -  f5 -  -  -  c5 -  -  -  a5 -  -  -',
    'g5 -  -  -  f5 -  e5 -  d5 -  -  -  e5 d5 c5 d5',
    'c5 -  -  -  -  -  -  -  -  -  -  -  .  .  .  .',
  ),
};
// the court is in session: D minor, dotted, and a wig on top
const OBOE: Patch = { wave: 'pulse12', vol: 0.03, attack: 0.03, release: 0.06, cutoff: 3200 };
const COURT = {
  scale: [0, 2, 4, 5, 7, 9, 10],
  A: [[38, 62, 65, 69], [41, 60, 65, 69], [40, 60, 67, 70], [38, 62, 65, 69], [43, 62, 67, 70], [41, 60, 65, 69], [33, 61, 64, 67], [38, 62, 65, 69]],
  B: [[38, 57, 62, 65], [36, 60, 64, 67], [34, 58, 62, 65], [33, 57, 61, 64], [41, 60, 65, 69], [43, 58, 62, 67], [33, 57, 61, 67], [38, 57, 62, 65]],
  tuneA: line(
    'd5 -  -  -  -  -  .  e5 f5 -  -  -  -  -  .  g5',
    'a5 -  -  -  -  -  .  bb5 a5 - -  -  g5 -  f5 -',
    'e5 -  -  -  -  -  .  f5 g5 -  -  -  -  -  .  bb5',
    'a5 -  -  g5 f5 -  -  e5 d5 -  -  -  a4 -  -  -',
    'bb5 - -  -  -  -  .  a5 g5 -  -  -  -  -  .  f5',
    'a5 -  -  -  -  -  .  g5 f5 -  -  -  -  -  .  e5',
    'd5 -  -  c#5 d5 - e5 -  c#5 - -  -  -  -  .  d5',
    'd5 -  -  -  -  -  -  -  a4 -  -  -  .  .  .  .',
  ),
  tuneB: line(
    'd5 -  a4 -  f5 -  e5 -  d5 -  f5 -  a5 -  -  -',
    'g5 -  f5 -  e5 -  d5 -  c5 -  e5 -  g5 -  -  -',
    'f5 -  e5 -  d5 -  c5 -  bb4 - d5 -  f5 -  -  -',
    'e5 -  d5 -  c#5 - d5 -  e5 -  -  -  a4 -  -  -',
    'a5 -  f5 -  c5 -  f5 -  a5 -  c6 -  a5 -  -  -',
    'bb5 - a5 -  g5 -  f5 -  d5 -  g5 -  bb5 - -  -',
    'a5 -  g5 -  f5 -  e5 -  d5 -  e5 -  c#5 - e5 -',
    'd5 -  -  -  a4 -  -  -  d5 -  -  -  .  .  .  .',
  ),
};
// the fair: an organ with a little too much air in it
const FAIR = {
  A: [[41, 57, 60, 65], [43, 58, 62, 67], [36, 55, 58, 64], [41, 57, 60, 65], [41, 57, 60, 65], [46, 58, 62, 65], [36, 55, 58, 64], [41, 57, 60, 65]],
  organ: line(
    'f5 -  a5 -  c6 -  a5 -  f5 -  a5 -  c6 -  -  -',
    'd6 -  c6 -  bb5 - a5 -  g5 -  -  -  .  .  .  .',
    'e5 -  g5 -  bb5 - g5 -  e5 -  g5 -  bb5 - -  -',
    'c6 -  bb5 - a5 -  g5 -  f5 -  -  -  .  .  .  .',
    'f5 -  a5 -  c6 -  a5 -  f6 -  -  -  c6 -  -  -',
    'd6 -  -  -  bb5 - d6 -  c6 -  a5 -  -  -  .  .',
    'bb5 - a5 -  g5 -  f5 -  e5 -  f5 -  g5 -  -  -',
    'f5 -  -  -  c6 -  -  -  f6 -  -  -  .  .  .  .',
  ),
};

// midnight: a tune one can hum while one waits for it, and jump up and down to when it's there
const BM = [47, 54, 59, 62];
const GG = [43, 55, 59, 62];
const DD = [50, 57, 62, 66];
const AA = [45, 57, 61, 64];
const DF = [42, 57, 62, 66];
const MIDNIGHT = {
  A: [BM, GG, DD, AA, BM, GG, DD, AA],
  B: [GG, AA, BM, DF, GG, AA, DD, [45, 57, 62, 64]],
  tuneA: line(
    'f#5 - -  -  -  -  e5 -  d5 -  -  -  f#5 - -  -',
    'b5 -  -  -  -  -  a5 -  f#5 - -  -  d5 -  -  -',
    'a5 -  -  -  -  -  f#5 - d5 -  -  -  e5 -  f#5 -',
    'e5 -  -  -  -  -  -  -  c#5 - -  -  e5 -  -  -',
    'f#5 - -  -  -  -  e5 -  d5 -  -  -  f#5 - -  -',
    'b5 -  -  -  -  -  a5 -  d6 -  -  -  b5 -  -  -',
    'a5 -  -  -  -  -  d6 -  f#6 - -  -  e6 -  d6 -',
    'e6 -  -  -  -  -  -  -  c#6 - -  -  a5 -  -  -',
  ),
  tuneB: line(
    'd5 -  -  -  g5 -  -  -  b5 -  -  -  a5 -  g5 -',
    'a5 -  -  -  -  -  -  -  e5 -  -  -  -  -  -  -',
    'f#5 - -  -  b5 -  -  -  d6 -  -  -  c#6 - b5 -',
    'a5 -  -  -  -  -  -  -  f#5 - -  -  -  -  -  -',
    'g5 -  -  -  a5 -  -  -  b5 -  -  -  d6 -  -  -',
    'c#6 - -  -  -  -  b5 -  a5 -  -  -  e6 -  -  -',
    'd6 -  -  -  -  -  -  -  f#6 - -  -  -  -  e6 -',
    'e6 -  -  -  -  -  -  -  -  -  -  -  -  -  .  .',
  ),
  /** Which of the chord's notes the little steel tongues play. */
  drops: [1, 3, 2, 3, 1, 2, 3, 2],
  bass: riff('0  .  0  12 .  0  12 .  0  .  0  12 .  0  7  >'),
};

// For the break between the rounds: it may play for an hour, and people talk to each other
// meanwhile. No drums, and never twice the same: four phrases take turns, the last of them
// says nothing, and the bubbles go up wherever they like.
const AQUARIUM = {
  A: [[46, 58, 62, 65, 72], [43, 58, 62, 65, 69], [39, 58, 62, 67, 70], [41, 57, 60, 63, 67], [46, 57, 62, 65, 69], [38, 57, 60, 65, 69], [39, 58, 62, 65, 67], [41, 58, 60, 65, 67]],
  B: [[39, 58, 62, 67, 69], [38, 57, 60, 65, 69], [36, 58, 62, 63, 67], [43, 57, 58, 62, 65], [39, 58, 62, 65, 67], [41, 57, 60, 62, 67], [46, 57, 60, 62, 65], [41, 58, 60, 63, 67]],
  // four tunes that all fit over the chords of their phrase (0 and 2 over A, 1 and 3 over B)
  tunes: [
    line(
      '.  .  .  .  f5 -  -  -  d5 -  -  -  c5 -  -  -',
      'd5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
      '.  .  .  .  g5 -  -  -  f5 -  -  -  d5 -  -  -',
      'c5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
      '.  .  .  .  a5 -  -  -  f5 -  -  -  c5 -  -  -',
      'a4 -  -  -  -  -  -  -  .  .  .  .  c5 -  -  -',
      'd5 -  -  -  -  -  -  -  g5 -  -  -  f5 -  -  -',
      'c5 -  -  -  -  -  -  -  .  .  .  .  .  .  .  .',
    ),
    line(
      'bb5 - -  -  -  -  -  -  g5 -  -  -  -  -  -  -',
      'a5 -  -  -  -  -  -  -  f5 -  -  -  -  -  -  -',
      'g5 -  -  -  -  -  -  -  eb5 - -  -  -  -  -  -',
      'd5 -  -  -  -  -  -  -  -  -  -  -  .  .  .  .',
      'g5 -  -  -  -  -  -  -  f5 -  -  -  -  -  -  -',
      'd5 -  -  -  -  -  -  -  a4 -  -  -  -  -  -  -',
      'c5 -  -  -  -  -  -  -  d5 -  -  -  -  -  -  -',
      'f5 -  -  -  -  -  -  -  -  -  -  -  .  .  .  .',
    ),
    line(
      'd6 -  -  -  -  -  c6 -  -  -  f5 -  -  -  -  -',
      '.  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .',
      'bb5 - -  -  -  -  g5 -  -  -  d5 -  -  -  -  -',
      '.  .  .  .  .  .  .  .  .  .  .  .  .  .  .  .',
      'c6 -  -  -  -  -  a5 -  -  -  f5 -  -  -  -  -',
      '.  .  .  .  .  .  .  .  .  .  c5 -  f5 -  -  -',
      'g5 -  -  -  -  -  -  -  bb5 - -  -  -  -  -  -',
      'g5 -  -  -  f5 -  -  -  -  -  -  -  .  .  .  .',
    ),
    line('', '', '', '', '', '', '', ''),
  ],
  // the notes that never sound wrong here
  drops: [70, 72, 74, 77, 79, 82, 84, 86, 89],
};

const TRACKS: Record<TrackName, TrackSpec> = {
  // twelve strokes of the bell are exactly this long: it begins as a breath, and ends right before the first beat of the year
  slag: {
    bpm: 128,
    verb: 1.8,
    echo: 0.2,
    gain: 1.1,
    play(a, b) {
      const { i, t, sd, bar, s } = b;
      if (s >= 128) return;
      const k = s / 128;
      const chord = [BM, GG, DD, AA][bar >> 1];
      if (i === 0 && bar % 2 === 0) {
        a.pad(t, [...chord, ...chord.map((n) => n + 12)], sd * 30, 0.7 + k * 0.9, 600 + 3600 * k * k);
        a.lead(t, [71, 74, 78, 81][bar >> 1], sd * 31, 0.7 + k * 0.8, STRINGS);
        a.lead(t, [59, 62, 66, 69][bar >> 1], sd * 31, 0.8 + k * 0.5, SECTION);
        a.bass(t, chord[0] - 12, sd * 26, 0.7, 'triangle');
      }
      // somebody has begun to roll on a very big drum
      if (bar >= 3) a.tom(t, 38 + (i % 2 ? 0 : 1), (0.1 + 0.5 * ((s - 48) / 80) ** 2) * (i % 2 ? 0.7 : 1));
      if (bar >= 6) a.snare(t, 0.06 + 0.5 * ((s - 96) / 32) ** 2);
      if (bar >= 4 && i % 4 === 0) a.pluck(t, chord[1 + ((s >> 2) % 3)] + 24, sd * 3, 0.3 + k * 0.4, 'triangle', 5200);
      if (bar === 6 && i === 0) a.riser(t, sd * 32, 1.3);
    },
  },
  trailer: {
    bpm: 120,
    verb: 1.7,
    echo: 0.22,
    gain: 1.2,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const F = FILM;
      const [chord] = chordsAt(b, F.A, F.B);
      const root = chord[0];
      // somebody's heart, in a very big cellar
      if (lv < 0.2) {
        if (i === 0 || i === 3) a.kick(t, i ? 0.34 : 0.55);
        if (i === 0 && bar % 2 === 0) a.pad(t, [38, 45, 50, 53], sd * 31, 0.85, 420);
        if (i === 8 && bar % 2 === 1) a.lead(t, [74, 77, 76, 69][bar >> 1], sd * 14, 0.42, GLASS);
        return;
      }
      const loud = lv >= 0.75;
      const fill = escalate(a, b, 0.9);
      // strings in a hurry
      const n = F.hurry[i];
      a.lead(t, root + 12 + n, sd * 0.62, (i % 4 === 0 ? 1.5 : 0.95) * (0.55 + 0.45 * lv), SECTION);
      if (lv >= 0.45) a.lead(t, root + 24 + n, sd * 0.5, (i % 4 === 0 ? 0.9 : 0.55) * amt(lv, 0.45), STRINGS);
      if (i === 0) a.pad(t, chord, sd * 15.5, 0.55 + 0.5 * lv, 700 + 2200 * lv);
      // drums as big as houses
      if (!fill) {
        const d = F.drums[i];
        if (d) {
          a.tom(t, d > 1 ? 36 : 41, (d > 1 ? 1.5 : 0.85) * (0.6 + 0.4 * lv));
          if (d > 1) a.kick(t, 0.7 + 0.5 * lv);
        }
        if (lv >= 0.45 && i === 8) {
          a.snare(t, 0.75 * amt(lv, 0.45));
          a.tom(t, 45, 0.8);
        }
        if (loud && i % 2 === 0) a.hat(t, i % 4 === 2 ? 0.4 : 0.22, i === 14);
      }
      // a horn that thinks it's saving the world
      if (lv >= 0.45 && i === 0) {
        a.lead(t, root - 12 < 33 ? root : root - 12, sd * 12, 1.15 * amt(lv, 0.45), TUBA);
        a.lead(t, root, sd * 12, 0.8 * amt(lv, 0.45), TUBA);
      }
      if (loud) at(b.B ? F.tuneB : F.tuneA, b, (m, len) => {
        a.lead(t, m - 12, len * sd, 1.35, BRASS);
        a.lead(t, m, len * sd, 0.75, SECTION);
        for (const u of under(m - 12, chord, 1)) a.lead(t, u, len * sd, 0.85, BRASS);
        if (lv >= FULL) a.lead(t, m + 12, len * sd, 0.6, STRINGS);
      });
    },
  },
  midnat: {
    bpm: 128,
    verb: 1.25,
    echo: 0.24,
    gain: 1.12,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const M = MIDNIGHT;
      const [chord, next] = chordsAt(b, M.A, M.B);
      const tune = b.B ? M.tuneB : M.tuneA;
      const round = Math.floor(b.s / 128);
      const box = (n: number, v: number) => {
        a.lead(t, n, sd * 5, v, CELESTA);
        a.lead(t, n + 12, sd * 3, v * 0.3, CELESTA);
      };
      // ── we wait: snow, and little steel tongues (the tune only now and then: it may take an hour) ──
      if (i === 0) a.pad(t, chord.map((n) => n + 12), sd * 15.5, 0.5 + 0.5 * lv, 900 + 2600 * lv * lv);
      if (lv < 0.6) {
        if (i % 4 === 0) box(chord[M.drops[(i >> 2) + (bar % 2) * 4]] + 12, i ? 0.3 : 0.44);
        if (lv >= 0.3 || round % 4 === 1 || round % 4 === 2) at(tune, b, (n) => box(n, 0.8));
      }
      if (lv < 0.12) return;
      const full = lv >= 0.75;
      const fill = escalate(a, b, 0.9);
      if (lv < 0.35) {
        if (i === 0 || i === 10) a.bass(t, chord[0] - 12, sd * (i ? 4 : 8), 0.6, 'triangle');
        if (i === 0 || i === 8) a.kick(t, 0.42);
        if (i % 4 === 2) a.shaker(t, 0.4);
        return;
      }
      // ── it can be danced to ──
      playRiff(a, b, M.bass, chord[0] - 12, next[0] - 12, 0.85, full ? 0.95 : 0.7, full ? 'sawtooth' : 'triangle');
      if (i % 4 === 0) a.kick(t, full ? 1.1 : 0.7);
      if (!fill && (i === 4 || i === 12)) {
        a.clap(t, full ? 0.7 : 0.35);
        if (full) a.snare(t, 0.75);
      }
      a.hat(t, i % 4 === 2 ? 0.55 : 0.2, full && i % 4 === 2);
      if (i % 2) a.shaker(t, 0.35);
      const arp = [0, 1, 2, 3, 2, 1, 3, 2][i % 8];
      a.pluck(t, chord[arp] + (arp ? 24 : 36), sd * 1.1, 0.24 + 0.24 * lv, 'square', 2200 + 2600 * lv);
      if (lv < 0.6) return;
      const k = amt(lv, 0.6);
      at(tune, b, (n, len) => {
        a.lead(t, n, len * sd * 0.95, 1.05 * k, SAWLEAD);
        if (!full) return;
        a.lead(t, n - 12, len * sd * 0.95, 0.9, STRINGS);
        for (const m of under(n, chord, 2)) a.lead(t, m, len * sd * 0.93, 0.6, SECTION);
        box(n + 12, 0.6);
      });
      if (full && !fill && (i === 0 || i === 3 || i === 6 || i === 10)) a.stab(t, chord.slice(1).map((n) => n + 12), sd * 1.6, i ? 0.7 : 1, BRASS);
    },
  },
  nyt: {
    bpm: 126,
    verb: 0.8,
    echo: 0.05,
    gain: 1.1,
    play(a, b) {
      const { i, t, sd, bar } = b;
      const chord = NEWS.A[bar];
      if (NEWS.morse[(i + bar * 3) % 16]) a.pluck(t, 86, sd * 0.45, 0.42, 'square', 5200);
      if (i % 2 === 0) a.stab(t, chord.slice(1), sd * 0.9, i % 4 ? 0.55 : 0.8, STRINGS);
      a.bass(t, chord[0] - 12 + (i % 8 === 6 ? 12 : 0), sd * 0.8, i % 2 ? 0.35 : 0.6);
      if (i === 0 || i === 6 || i === 8) a.kick(t, i ? 0.55 : 0.95);
      a.snare(t, i % 4 === 0 ? 0.34 : i % 2 ? 0.07 : 0.15);
      if (i === 0 || (bar % 2 && i >= 12)) a.tom(t, chord[0] - (i % 4 === 2 ? 5 : 0), 0.8);
      at(NEWS.fanfare, b, (n, len) => {
        a.lead(t, n, len * sd * 0.9, 1, SECTION);
        for (const m of under(n, chord, 2)) a.lead(t, m, len * sd * 0.9, 0.6, SECTION);
      });
    },
  },
  vest: {
    bpm: 88,
    swing: 0.62,
    swing8: true,
    verb: 1.4,
    echo: 0.26,
    gain: 1.28,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const chord = WEST.A[bar];
      if (i === 0 || i === 2 || i === 8 || i === 10) a.wood(t, i % 8 ? 0.5 : 0.75, i % 8 ? 820 : 1120);
      if (i === 0 || i === 8) a.lead(t, chord[0] + (i ? 7 : 0), sd * 5, 1.1, TWANG);
      if (i === 4 || i === 12 || i === 14) for (const [k, n] of chord.slice(1).entries()) a.lead(t + k * 0.018, n, sd * 2, i === 14 ? 0.35 : 0.6, TWANG);
      if (i === 0 && bar % 4 === 0) a.pad(t, chord, sd * 60, 0.4, 700);
      if (lv >= 0.75 && i % 4 === 2) a.shaker(t, 0.5);
      at(WEST.whistle, b, (n, len) => a.lead(t, n + 12, len * sd, 1.05, LONELY));
    },
  },
  ret: {
    bpm: 84,
    verb: 1.5,
    echo: 0.03,
    gain: 2,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const R = COURT;
      const chord = (b.B ? R.B : R.A)[bar];
      // the harpsichord: every note is plucked twice, an octave apart
      const harp = (at0: number, n: number, len: number, v: number): void => {
        a.pluck(at0, n, len, v, 'sawtooth', 6400);
        a.pluck(at0, n + 12, len * 0.7, v * 0.4, 'sawtooth', 7600);
      };
      // dotted and very dignified, or walking about with its hands on its back
      const [low, ...rest] = chord;
      if (b.B) {
        if (i % 4 === 0) {
          const walk = [0, 7, 12, 7][i / 4];
          harp(t, low + walk, sd * 3, 0.5);
          a.bass(t, low + walk, sd * 3, 0.42, 'triangle');
        }
        if (i % 4 === 2) rest.forEach((n, k) => harp(t + k * 0.008, n, sd * 1.5, 0.26));
      } else {
        if ([0, 6, 8, 14].includes(i)) {
          harp(t, low + (i === 8 ? 12 : 0), sd * (i % 8 ? 1.5 : 5), i % 8 ? 0.4 : 0.6);
          a.bass(t, low + (i === 8 ? 12 : 0), sd * (i % 8 ? 1.6 : 5), i % 8 ? 0.35 : 0.5, 'triangle');
        }
        if (i === 0 || i === 8) rest.forEach((n, k) => harp(t + 0.014 + k * 0.022, n, sd * 5, 0.32));
      }
      if (lv >= 0.3) {
        at(b.B ? R.tuneB : R.tuneA, b, (n, len) => {
          if (len < 5) harp(t, n, len * sd * 1.3, 0.72);
          else {
            // nobody plays a long note in a wig without a trill on it
            const over = n - (n % 12) + (R.scale.find((x) => x > n % 12) ?? 12);
            for (let k = 0; k < 4; k++) harp(t + k * sd * 0.5, k % 2 ? n : over, sd * 0.7, 0.55);
            harp(t + sd * 2, n, (len - 2) * sd * 1.2, 0.72);
          }
        });
      }
      if (lv >= 0.55) at(b.B ? R.tuneB : R.tuneA, b, (n, len) => a.lead(t, under(n, rest, 1)[0] ?? n, len * sd * 0.9, 0.7, OBOE));
      if (lv >= 0.8) {
        if (i === 0 || i === 8 || (bar % 4 === 3 && i >= 12)) a.tom(t, i === 8 ? 45 : 38, i >= 12 ? 0.45 : 0.8);
        if (bar === 0 && i === 0) a.crash(t, 0.5);
        at(b.B ? R.tuneB : R.tuneA, b, (n, len) => len > 1 && a.lead(t, n, len * sd * 0.9, 0.7, STRINGS));
      }
    },
  },
  museum: {
    bpm: 80,
    verb: 1.8,
    echo: 0.04,
    gain: 1.55,
    play(a, b) {
      const { i, t, sd, bar } = b;
      const chord = FINE.A[bar];
      const pat = [0, 1, 2, 3, 2, 1, 2, 3, 0, 2, 1, 3, 2, 3, 1, 2];
      a.pluck(t, chord[pat[i]] + (pat[i] ? 0 : 12), sd * 1.6, i % 4 ? 0.5 : 0.75, 'sawtooth', 5200);
      if (i === 0 || i === 8) a.bass(t, chord[0] - (i ? 0 : 12), sd * 7, 0.5, 'triangle');
      at(FINE.violin, b, (n, len) => {
        a.lead(t, n, len * sd * 0.96, 1.15, STRINGS);
        if (len > 3) a.lead(t, under(n, chord, 1)[0] ?? n, len * sd * 0.96, 0.6, STRINGS);
      });
    },
  },
  tivoli: {
    bpm: 132,
    swing: 0.55,
    verb: 0.7,
    echo: 0.1,
    gain: 1.25,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const chord = FAIR.A[bar];
      // OOM – pah – OOM – pah
      if (i === 0 || i === 8) a.lead(t, chord[0] + (i ? 7 : 0), sd * 3, 0.9, TUBA);
      if (i === 4 || i === 12) a.stab(t, chord.slice(1), sd * 1.4, 0.9, MUTED);
      if (i === 0 || i === 8) a.kick(t, 0.6);
      if (i === 4 || i === 12) a.snare(t, 0.3);
      if (i % 4 === 2) a.hat(t, 0.4, lv >= 0.5 && i === 14);
      if (lv >= 0.25) {
        at(FAIR.organ, b, (n, len) => {
          a.lead(t, n, len * sd * 0.85, 0.9, WHISTLE);
          a.lead(t, n + 12, len * sd * 0.85, 0.35, PULSE25);
          a.lead(t, under(n, chord, 1)[0] ?? n, len * sd * 0.85, 0.5, WHISTLE);
        });
      } else if (i % 4 === 0) a.wood(t, 0.4, i ? 1500 : 1900);
      if (lv >= 0.75) a.shaker(t, i % 2 ? 0.35 : 0.6);
    },
  },
  hjem: {
    bpm: 96,
    verb: 1.7,
    echo: 0.16,
    gain: 1,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const H = HOME;
      const [chord] = chordsAt(b, H.A, H.B);
      const full = lv >= 0.75;
      // a music box that somebody has wound up
      const box = (n: number, v: number) => {
        a.lead(t, n, sd * 5, v, CELESTA);
        a.lead(t, n + 12, sd * 3, v * 0.34, CELESTA);
        a.lead(t, n + 24, sd * 1.5, v * 0.13, CELESTA);
      };
      const tune = b.B ? H.tuneB : H.tuneA;
      at(tune, b, (n) => box(n, 1.25));
      const step = [1, 2, 3, 2, 1, 3, 2, 3][(i >> 1) % 8];
      if (i % 2 === 0) a.pluck(t, chord[step] + 12, sd * 1.8, i % 8 ? 0.3 : 0.45, 'triangle', 3400);
      if (lv < 0.15) return;
      if (i === 0 || i === 8) a.bass(t, chord[0] - (i || chord[0] > 50 ? 12 : 0), sd * 6, 0.62, 'triangle');
      if (i === 14 && bar % 2) a.bass(t, chord[0] - 5, sd * 1.6, 0.4, 'triangle');
      if (lv < 0.35) return;
      // the little one in the middle of the row has got a drum: dum, da, dum
      const fill = escalate(a, b, 0.5);
      if (i === 0 || i === 8) a.tom(t, i ? 45 : 43, 0.75);
      if (!fill && (i === 2 || i === 4 || i === 10 || i === 12)) a.snare(t, i % 4 ? 0.13 : 0.26);
      if (i % 4 === 0) a.shaker(t, 0.5);
      else if (i % 2 === 0) a.shaker(t, 0.28);
      if (lv < 0.55) return;
      const k = amt(lv, 0.55);
      if (i === 0) a.pad(t, chord.map((n) => n + 12), sd * 15.5, 0.55 * k, 1500);
      at(b.B ? H.celloB : H.celloA, b, (n, len) => a.lead(t, n, len * sd * 0.97, 1.15 * k, STRINGS));
      if (!full) return;
      if (i % 8 === 0) a.kick(t, 0.6);
      at(tune, b, (n, len) => {
        a.lead(t, n, len * sd * 0.94, 0.85, STRINGS);
        a.lead(t, n - 12, len * sd * 0.92, 0.75, SECTION);
        for (const m of under(n - 12, chord, 1)) a.lead(t, m, len * sd * 0.92, 0.5, SECTION);
      });
    },
  },
  gala: {
    bpm: 138,
    swing: 0.64,
    swing8: true,
    verb: 1.25,
    echo: 0.08,
    gain: 1.25,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const G = GALA;
      const [chord, next] = chordsAt(b, G.A, G.B);
      const root = (n: number) => (n > 52 ? n - 24 : n - 12);
      // they hold their breath: only a finger that clicks
      if (lv < 0.08) {
        if (i === 4 || i === 12) a.wood(t, 0.4, 1500);
        if (i === 0) a.bass(t, root(chord[0]), sd * 2, 0.6, 'triangle');
        return;
      }
      const full = lv >= 0.75;
      const fill = escalate(a, b, 0.75);
      playRiff(a, b, bar % 2 ? G.walk2 : G.walk1, root(chord[0]), root(next[0]), 0.9, 1, 'triangle');
      // ding, ding-a-ding
      if (i === 0 || i === 4 || i === 6 || i === 8 || i === 12 || i === 14) a.hat(t, (i % 4 ? 0.3 : 0.5) * (full ? 1.2 : 1), full && i % 8 === 4);
      if (full) {
        if (i % 4 === 0) a.kick(t, i % 8 ? 0.55 : 0.8);
        if (!fill && (i === 4 || i === 12)) {
          a.snare(t, 0.75);
          a.clap(t, 0.35);
        } else if (!fill && (i === 10 || i === 14)) a.snare(t, 0.16);
      } else {
        if (i % 4 === 0) a.kick(t, 0.3);
        if (!fill && (i === 4 || i === 12)) a.snare(t, 0.16);
        if (i % 2 === 0) a.shaker(t, i % 4 ? 0.45 : 0.25);
      }
      // the piano has an elbow of its own
      if (i === 6 || (bar % 2 === 1 && i === 2) || (full && i === 14)) a.stab(t, chord.slice(1).map((n) => n + 12), sd * 1.4, 0.8, EPIANO);
      at(b.B ? G.tuneB : G.tuneA, b, (n, len) => {
        if (!full) {
          // (a trumpet with a bowler hat over it)
          if (lv >= 0.25) a.lead(t, n, len * sd * 0.86, 0.6 + lv * 0.5, lv >= 0.5 ? MUTED : VIBES);
          return;
        }
        a.lead(t, n, len * sd * 0.86, 1, SECTION);
        for (const m of under(n, chord, 3)) a.lead(t, m, len * sd * 0.86, 0.62, SECTION);
        a.lead(t, n - 12, len * sd * 0.86, 0.5, TUBA);
      });
      if (full && (b.B ? G.shoutB : G.shoutA)[bar].includes(i)) a.stab(t, chord.map((n) => n + 12), sd * 1.5, 1.15, BRASS);
    },
  },
  boss: {
    bpm: 100,
    verb: 1.1,
    echo: 0.22,
    gain: 1.15,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const K = BOSS;
      const [chord, next] = chordsAt(b, K.A, K.B);
      const tune = b.B ? K.tuneB : K.tuneA;
      // it begins as nearly nothing: the same vibraphone as at the start of the evening
      if (lv < 0.25) {
        if (i === 0) a.pad(t, chord, sd * 16, 0.9, 700);
        if (i === 0 || i === 8) a.kick(t, 0.35);
        at(tune, b, (n, len) => a.lead(t, n, len * sd, 0.9, VIBES));
        return;
      }
      const fill = escalate(a, b);
      const fast = lv >= 0.5;
      playRiff(a, b, fast ? K.run : K.walk, chord[0] - 24, next[0] - 24, 0.92, fast ? 1 : 1.25, 'sawtooth');
      if (i === 0) a.pad(t, chord.map((n) => n + 12), sd * 16, 0.55 + 0.3 * lv, 900 + 900 * lv);
      if (fast) {
        if (i === 0 || i === 6 || i === 10) a.kick(t, i ? 0.8 : 1.1);
        if (lv >= 0.75 && i === 3) a.kick(t, 0.6);
        if (!fill && (i === 4 || i === 12)) {
          a.snare(t, 0.9);
          a.clap(t, 0.5);
        }
        a.hat(t, i % 2 ? 0.25 : 0.5, i % 8 === 6);
      } else {
        // boom … SMACK
        if (i === 0 || i === 3) a.kick(t, i ? 0.6 : 1.2);
        if (!fill && i === 8) {
          a.snare(t, 1);
          a.tom(t, 43, 0.8);
        }
      }
      // somebody is typing, and at the end of the line it goes ding
      const key = (i * 7 + bar * 5) % 11;
      if (key < 7) a.wood(t, 0.16 + 0.05 * (key % 3), 2100 + 190 * (key % 4));
      if (bar % 2 === 1 && i === 14) a.lead(t, 91, sd * 6, 0.5, GLASS);
      at(tune, b, (n, len) => {
        a.lead(t, n - 12, len * sd, 1, TUBA);
        if (fast) a.lead(t, n, len * sd, 0.75 * amt(lv, 0.5), SAWLEAD);
        if (lv >= 0.9) a.lead(t, n + 12, len * sd, 0.4, STRINGS);
      });
      if (lv >= 0.75 && (i === 0 || i === 6)) a.stab(t, chord.slice(0, 3), sd * 1.6, 0.8, BRASS);
    },
  },
  duel: {
    bpm: 96,
    verb: 1.5,
    echo: 0.3,
    gain: 1.45,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const D = DUEL;
      const [chord] = chordsAt(b, D.A, D.B);
      const fill = escalate(a, b, 0.8);
      // a bell far away, and the guitar: dum … da-dum
      if (bar % 4 === 0 && i === 0) a.lead(t, 50, sd * 16, 1.1, GLASS);
      if (i === 0 || i === 6 || i === 8 || i === 14) a.lead(t, chord[0] - (i === 6 ? 0 : 12), sd * 3, i === 0 ? 1.1 : 0.75, TWANG);
      if (i === 4 || i === 12) a.stab(t, chord.map((n) => n + 12), sd * 2.4, 0.42, TWANG);
      if (i === 0) a.pad(t, chord.map((n) => n + 12), sd * 16, 0.35 + 0.35 * lv, 700 + 700 * lv);
      if (lv >= 0.25) at(b.B ? D.whistleB : D.whistleA, b, (n, len) => {
        a.lead(t, n + 12, len * sd, 0.75 * amt(lv, 0.25), LONELY);
        a.lead(t + 0.012, n + 12.06, len * sd, 0.3 * amt(lv, 0.25), LONELY);
      });
      // horses
      if (lv >= 0.5 && !fill && i % 4 !== 1) {
        const k = amt(lv, 0.5);
        a.wood(t, (i % 4 === 0 ? 0.75 : 0.4) * k, i % 8 < 4 ? 900 : 760);
        a.snare(t, (i % 4 === 0 ? 0.2 : 0.11) * k);
      }
      if (lv >= 0.4 && (i === 0 || i === 8)) a.kick(t, 0.6);
      if (lv >= 0.4 && i % 4 !== 1) a.bass(t, chord[0] - 12 + (i % 4 === 3 ? 7 : 0), sd * 0.9, 0.55, 'triangle');
      if (lv >= 0.75) at(D.trumpet, b, (n, len) => a.stab(t, [n, n - 3], len * sd, 0.9, BRASS));
    },
  },
  disko: {
    bpm: 118,
    verb: 0.9,
    echo: 0.16,
    gain: 1.15,
    play(a, b) {
      const { i, t, sd, lv } = b;
      const D = DISKO;
      const [chord, next] = chordsAt(b, D.A, D.B);
      const fill = escalate(a, b);
      if (i % 4 === 0) a.kick(t, 0.95);
      if (!fill && (i === 4 || i === 12)) {
        a.clap(t, 0.6);
        a.snare(t, 0.35);
      }
      // the hats that make it disco: closed, closed, OPEN, closed
      if (i % 4 === 2) a.hat(t, 0.62, true);
      else a.hat(t, i % 4 === 0 ? 0.3 : 0.42);
      if (lv >= 0.5) a.shaker(t, i % 2 ? 0.35 : 0.6);
      // the bass jumps between the octaves, and leans into the next chord
      const root = chord[0] - 24;
      if (i % 2 === 0) a.bass(t, i === 14 ? next[0] - 24 + (next[0] < chord[0] ? 1 : -1) : root + (i % 4 === 2 ? 12 : 0), sd * 1.5, 0.95);
      else if (i === 7 || i === 11) a.bass(t, root + 12, sd * 0.7, 0.6);
      // chicka-chicka
      if ([2, 3, 6, 9, 10, 11, 14].includes(i)) a.stab(t, chord.slice(1).map((n) => n + 12), sd * (i === 6 || i === 14 ? 1.4 : 0.6), i % 4 === 2 ? 1 : 0.65, WAH);
      if (i === 0) a.pad(t, chord.map((n) => n + 12), sd * 16, 0.5 + 0.2 * lv, 1500 + 1200 * lv);
      at(b.B ? D.stringsB : D.stringsA, b, (n, len) => {
        a.lead(t, n, len * sd, 1, STRINGS);
        if (lv >= 0.6) a.lead(t, n + 12, len * sd, 0.4, STRINGS);
      });
      if (lv >= 0.4) at(b.B ? D.brassB : D.brassA, b, (n, len) => a.stab(t, [n, n - 5], len * sd, 1, BRASS));
    },
  },
  aquarium: {
    bpm: 66,
    verb: 2.1,
    echo: 0.34,
    gain: 0.8,
    play(a, b) {
      const { i, t, sd, lv, s } = b;
      const Q = AQUARIUM;
      const phrase = Math.floor(s / 128);
      const [chord] = chordsAt(b, Q.A, Q.B);
      const [root, ...rest] = chord;
      // a chord that breathes: in over half a bar, and still there when the next one comes
      if (i === 0) a.pad(t, rest, sd * 17, 0.85, 760 + 240 * Math.sin(phrase * 1.7));
      if (i === 0) a.bass(t, root, sd * 13, 0.42, 'sine');
      // a slow hand on the electric piano, now from below, now from above
      const way = phrase % 3;
      const k = i / 4;
      if (Number.isInteger(k) && (way !== 2 || k % 2 === 0)) a.lead(t, rest[way === 1 ? 3 - k : k] + (way === 2 ? 12 : 0), sd * 6, 0.62 - 0.12 * k, EPIANO);
      // the tune: a vibraphone, a flute far away, a glass
      const voice = [VIBES, FLUTE, GLASS, VIBES][phrase % 4];
      at(Q.tunes[phrase % 4], b, (n, len) => a.lead(t, n, len * sd, voice === FLUTE ? 0.5 : 0.62, voice));
      // bubbles: two or three little notes on their way up
      if (Math.random() < 0.035) {
        const from = Math.floor(Math.random() * (Q.drops.length - 3));
        for (let q = 0; q < 2 + Math.round(Math.random()); q++) a.pluck(t + q * sd * 0.8, Q.drops[from + q], sd * 3, 0.16 - q * 0.03, 'sine', 6000);
      }
      // something is about to happen (the last minutes before the gong)
      if (lv < 0.75) return;
      if (i % 8 === 0) a.kick(t, 0.26);
      if (i % 4 === 2) a.shaker(t, 0.3);
    },
  },
  lounge: {
    bpm: 92,
    swing: 0.6,
    swing8: true,
    verb: 1.2,
    echo: 0.15,
    gain: 1.25,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const L = LOUNGE;
      const [chord, next] = chordsAt(b, L.A, L.B);
      const fill = escalate(a, b, 0.5);
      if (i === 0) a.pad(t, chord, sd * 16, 0.8, 1300 + 900 * lv);
      playRiff(a, b, lv >= 0.5 ? L.walk : L.bass, chord[0] - 12, next[0] - 12, 1, 0.7, 'triangle');
      // brushes: hats on the off-beats and a soft clap; a shaker and ghost clicks from 0.25
      if (i % 4 === 2) a.hat(t, 0.5, lv >= 0.25 && i === 14 && bar % 2 === 1);
      if (!fill && (i === 4 || i === 12)) a.clap(t, 0.35);
      if (lv >= 0.25) {
        a.shaker(t, (i % 2 ? 0.45 : 0.75) * amt(lv, 0.25));
        if (!fill && (i === 7 || i === 15)) a.wood(t, 0.35);
      }
      if (lv >= 0.75 && (i === 0 || i === 10)) a.kick(t, 0.5);
      at(b.B ? L.vibesB : L.vibesA, b, (n, len) => a.lead(t, n, len * sd, 1, VIBES));
      if (lv >= 0.5) {
        const k = amt(lv, 0.5);
        at(b.B ? L.answerB : L.answerA, b, (n, len) => a.lead(t, n, len * sd, k, FLUTE));
        if (i === 6 || i === 14) a.stab(t, chord.slice(1), sd * 1.5, k, EPIANO);
      }
    },
  },
  groove: {
    bpm: 112,
    swing: 0.56,
    verb: 0.8,
    echo: 0.12,
    gain: 1.22,
    play(a, b) {
      const { i, t, sd, lv } = b;
      const Gr = GROOVE;
      const [chord] = chordsAt(b, Gr.A, Gr.B);
      const fill = escalate(a, b);
      const full = lv >= 0.75;
      if (i % 4 === 0) a.kick(t, 0.8);
      else if (full && i === 14) a.kick(t, 0.45);
      if (!fill && (i === 4 || i === 12)) a.clap(t, 0.6);
      if (lv >= 0.25 && (i === 14 || (lv >= 0.5 && i === 6))) a.hat(t, 0.45, true);
      else if (i % 2 === 1) a.hat(t, 0.6);
      else if (full) a.hat(t, 0.25);
      if (lv >= 0.25) {
        if (i % 2 === 0) a.shaker(t, (i % 4 === 2 ? 0.8 : 0.5) * amt(lv, 0.25));
        if (!fill && (i === 7 || i === 9)) a.snare(t, 0.18);
      }
      const r = full ? Gr.bassBusy : lv >= 0.5 ? Gr.bassPop : Gr.bass;
      playRiff(a, b, r, chord[0] - 12, chord[0] - 12, 1.5, 0.9, 'sawtooth');
      if (i === 2 || i === 6 || i === 11) for (const n of chord.slice(1)) a.pluck(t, n, sd, 0.5, 'square', 1800);
      if (lv >= 0.5) {
        const k = amt(lv, 0.5);
        if (i === 0) a.pad(t, chord, sd * 16, 0.45 * k, 900 + 700 * lv);
        at(b.B ? Gr.callB : Gr.callA, b, (n, len) => a.lead(t, n, len * sd, k, CLAV));
        at(b.B ? Gr.answerB : Gr.answerA, b, (n, len) => a.lead(t, n, len * sd, k, WHISTLE));
      }
    },
  },
  synthwave: {
    bpm: 100,
    verb: 1.1,
    echo: 0.4,
    gain: 1.26,
    play(a, b) {
      const { i, t, sd, lv } = b;
      const S = SYNTH;
      const [chord] = chordsAt(b, S.A, S.B);
      const fill = escalate(a, b);
      const full = lv >= 0.75;
      if (i === 0) a.pad(t, chord.map((n) => n + 12), sd * 16, 0.9, 1500 + 1500 * lv);
      if (i % 4 === 0) a.kick(t, 0.9);
      else if (full && i === 10) a.kick(t, 0.5);
      if (!fill && (i === 4 || i === 12)) {
        a.snare(t, 0.7);
        if (lv >= 0.25) a.clap(t, 0.35);
      }
      if (lv >= 0.25 && i === 14) a.hat(t, 0.4, true);
      else if (i % 2 === 1) a.hat(t, 0.4);
      else if (full) a.hat(t, 0.2);
      if (lv >= 0.25) {
        if (i % 4 === 2) a.shaker(t, 0.6 * amt(lv, 0.25));
        if (!fill && (i === 7 || i === 9)) a.snare(t, 0.15);
      }
      a.bass(t, chord[0] - 24 + (i % 2 ? 12 : 0), sd * 0.9, 0.7);
      const arp = [0, 1, 2, 3, 2, 1, 2, 3];
      a.pluck(t, chord[arp[i % 8]] + 12, sd * 0.9, 0.7, 'sawtooth', 2400);
      if (lv >= 0.5) {
        const k = amt(lv, 0.5);
        at(b.B ? S.callB : S.callA, b, (n, len) => a.lead(t, n, len * sd, k, SAWLEAD));
        at(b.B ? S.answerB : S.answerA, b, (n, len) => a.lead(t, n, len * sd, k, GLASS));
      }
    },
  },
  chiptune: {
    bpm: 140,
    verb: 0.35,
    echo: 0,
    gain: 1.2,
    play(a, b) {
      const { s, i, t, sd, lv, bar } = b;
      const Ch = CHIP;
      const [chord] = chordsAt(b, Ch.A, Ch.B);
      const fill = escalate(a, b);
      const full = lv >= 0.75;
      if (i % 4 === 0) a.kick(t, 0.8);
      else if (full && i === 14) a.kick(t, 0.5);
      if (!fill && i % 8 === 4) a.snare(t, 0.6);
      if (lv >= 0.25 && i % 8 === 6) a.hat(t, 0.4, true);
      else if (i % 2 === 0) a.hat(t, 0.5);
      else if (lv >= 0.25) a.hat(t, 0.22);
      if (lv >= 0.25 && !fill && (i === 7 || i === 15)) a.snare(t, 0.2);
      a.bass(t, chord[0] - 12 + (i % 4 === 2 ? 12 : 0), sd * 0.8, 0.6, 'square');
      at(b.B ? Ch.tuneB : Ch.tuneA, b, (n, len) => a.lead(t, n, len * sd, 1, PULSE50));
      if (lv >= 0.5) {
        const k = amt(lv, 0.5);
        // a second channel echoes the tune a dotted eighth later – an old console trick
        const echo = noteAt(Ch.tuneA, Ch.tuneB, s - 3);
        if (echo) a.lead(t, echo.n, echo.len * sd, 0.6 * k, PULSE25);
        if (!full) {
          const m = Ch.counter[(i + bar * 3) % 16];
          if (m >= 0) a.pluck(t, chord[m], sd * 1.6, 1.15 * k, 'pulse12', 4000);
        }
      }
      if (full) {
        // the counter-melody becomes a buzzing 32nd-note arpeggio
        const tri = chord.slice(0, 3);
        a.chip(t, tri[(2 * i) % 3] + 12);
        a.chip(t + sd / 2, tri[(2 * i + 1) % 3] + 12);
      }
    },
  },
  tension: {
    bpm: 120,
    verb: 1.3,
    echo: 0.3,
    gain: 1.4,
    play(a, b) {
      const { i, t, sd, lv, bar } = b;
      const T = TENSION;
      const chord = (b.B ? T.B : T.A)[bar];
      const root = chord[0] - 12;
      escalate(a, b, 1, true);
      if (i % 4 === 0) a.pluck(t, root, sd * 3, 1.4, 'triangle', 800);
      if (i % 2 === 0) a.hat(t, 0.25);
      if (i === 0 && bar % 2 === 0) a.pad(t, chord, sd * 32, 0.65, 900 + 900 * lv);
      if (lv >= 0.25) {
        // a clock ticks and a heart beats – until 0.75, when the kick drives every beat
        const k = amt(lv, 0.25);
        if (i % 2 === 1) a.wood(t, (i % 4 === 3 ? 0.35 : 0.2) * k, 2400);
        if (lv < 0.75 && (i === 0 || i === 3 || i === 8 || i === 11)) a.kick(t, (i % 8 === 0 ? 0.3 : 0.2) * k);
      }
      if (lv >= 0.75 && i % 4 === 0) a.kick(t, 0.33);
      if (lv >= 0.5) {
        const k = amt(lv, 0.5);
        // the bass jumps up an octave between the beats (and gallops from 0.75)
        if (i % 4 === 2 || (lv >= 0.75 && i % 4 === 3)) a.bass(t, root + 12, sd * 1.2, 0.42 * k);
        at(b.B ? T.callB : T.callA, b, (n, len) => a.lead(t, n, len * sd, k, GHOST));
        at(b.B ? T.answerB : T.answerA, b, (n, len) => a.lead(t, n, len * sd, k, LOW));
      }
    },
  },
  finale: {
    bpm: 124,
    verb: 1.0,
    echo: 0.25,
    gain: 1.33,
    play(a, b) {
      const { i, t, sd, lv } = b;
      const Fi = FINALE;
      const [chord] = chordsAt(b, Fi.A, Fi.B);
      const fill = escalate(a, b);
      const full = lv >= 0.75;
      if (i === 0) a.pad(t, chord.map((n) => n + 12), sd * 16, 1.0, 1600 + 1400 * lv);
      if (i % 4 === 0) a.kick(t, 1);
      else if (full && i === 14) a.kick(t, 0.55);
      if (!fill && (i === 4 || i === 12)) {
        a.snare(t, 0.8);
        if (lv >= 0.25) a.clap(t, 0.5);
      }
      a.hat(t, i % 2 ? 0.5 : 0.25, i % 4 === 2);
      if (lv >= 0.25) {
        if (i % 2 === 1) a.shaker(t, 0.6 * amt(lv, 0.25));
        if (!fill && (i === 7 || i === 9)) a.snare(t, 0.15);
      }
      a.bass(t, chord[0] - 24 + (i % 2 ? 12 : 0), sd * 0.9, 0.8);
      const arp = [0, 1, 2, 3, 2, 3, 1, 2];
      a.pluck(t, chord[arp[i % 8]] + 24, sd * 0.8, lv >= 0.5 ? 0.45 : 0.6, 'square', 3500);
      if (lv >= 0.5) {
        const k = amt(lv, 0.5);
        at(b.B ? Fi.callB : Fi.callA, b, (n, len) => a.lead(t, n, len * sd, k, SAWLEAD));
        at(b.B ? Fi.answerB : Fi.answerA, b, (n, len) => a.lead(t, n, len * sd, k, BRASS));
      }
    },
  },
};
