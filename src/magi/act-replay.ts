import { MAGI, MAGI_TEKST as T } from '../content/magi.ts';
import type { Show } from '../engine/show.ts';
import { clamp, el, esc, pick, rand } from '../engine/util.ts';
import { kurtSvg } from '../ui/kurt.ts';
import { TvAct } from './tv-act.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  REPLAY! Something funny has just happened in the living room, and the host has
//  filmed it. It's shown like on a sports channel: once as it was, then the tape
//  runs backwards, and then again very, very slowly – with voices to match.
//
//  As soon as the host touches the slider or a button on the phone, they're the
//  one who runs the tape. One can draw on it, too (Kaos on the phone).
// ─────────────────────────────────────────────────────────────────────────────

type Mode = 'stop' | 'play' | 'slow' | 'back';

const SLOW = 0.32;
/** So many small pictures are kept for running it backwards. */
const FRAMES = 170;
/** The first time, and slowly: no more of the clip than this (seconds). The host can see it all with the slider. */
const LONGEST = 15;

export class Replay extends TvAct {
  readonly title = `🎬 ${T.replay}`;
  private readonly video = document.createElement('video');
  private readonly back = document.createElement('canvas');
  private readonly tape = document.createElement('canvas');
  private readonly low = el('div', 'rp-low', '<b></b><div><i></i></div><span></span>');
  private readonly noise = el('div', 'rp-noise', '<i></i><i></i>');
  private readonly reel: { at: number; pic: ImageBitmap }[] = [];
  private mode: Mode = 'stop';
  /** Where it is while it runs backwards. */
  private at = 0;
  private pace = 1;
  private broken = false;
  /** The host has taken over. */
  private mine = false;
  private kept = false;
  private ready: Promise<void> | null = null;
  private filming = 0;
  /** Where the slider wants it (seconds, −1 = nowhere). It can't look for a new place before it has found the last one. */
  private want = -1;

  constructor(show: Show, media: string) {
    super(show, 'replay');
    const { video } = this;
    video.src = show.remote.media(media);
    video.preload = 'auto';
    video.playsInline = true;
    video.className = 'rp-video';
    video.preservesPitch = false;
    video.addEventListener('seeked', () => this.seek());
    this.back.className = 'rp-back';
    this.back.width = 96;
    this.back.height = 54;
    this.tape.className = 'rp-tape';
    this.layer.append(this.back, video, this.tape, this.noise, el('div', 'rp-frame'), el('div', 'rp-bug', `${kurtSvg().replace('class="k-mouth"', 'display="none"')}<span>${esc(T.replay)}</span>`), el('div', 'rp-tv', esc(T.replayTv)), this.low);
  }

  override prepare(): Promise<void> {
    return (this.ready ??= new Promise<void>((done) => {
      const { video } = this;
      video.addEventListener('canplay', () => done(), { once: true });
      video.addEventListener('error', () => ((this.broken = true), done()), { once: true });
      video.load();
    }));
  }

  private get auto(): boolean {
    return !this.mine && !this.bye;
  }
  override onNext(): boolean {
    return !this.broken && super.onNext();
  }
  private get long(): number {
    const d = this.video.duration;
    return Number.isFinite(d) && d > 0 ? d : 10;
  }

  protected async script(): Promise<void> {
    const { s, video } = this;
    if (this.broken || !video.videoWidth) {
      // (usually a film the browser has no player for)
      this.layer.hidden = true;
      this.show.hud.whisper(T.replayBad, 9000);
      return;
    }
    this.layer.classList.toggle('wide', video.videoWidth > video.videoHeight * 1.4);
    this.layer.style.opacity = '0';
    this.note = 'Du kan tegne på det under Kaos.';
    this.menu();
    video.muted = this.show.audio.muted;
    const most = Math.min(this.long, LONGEST);

    this.sound('horn', { vol: 0.5, pitch: 1.2 });
    s.aside(() => this.say(pick(MAGI.replay), { hold: 0 }));
    await this.wipe(T.replay, () => this.show.audio.setMusic(null, 0.2, true));
    // as it was
    this.run('play');
    this.film();
    await this.until(() => video.ended || video.currentTime >= most - 0.05, most + 6);
    if (this.auto) {
      this.run('stop');
      await s.pause(0.35);
    }
    // … and back again
    if (this.auto && this.reel.length > 8) {
      this.at = video.currentTime;
      this.run('back', Math.max(1.4, this.at / 2.4));
      this.sound('scratch', { vol: 0.6 });
      const stop = s.each(() => Math.random() < 0.3 && this.sound('rattle', { vol: 0.12, pitch: rand(1.8, 2.6) }));
      await this.until(() => this.at <= 0.01, 8);
      stop();
    }
    if (this.auto) {
      await this.wipe(T.replaySlow, () => {
        video.currentTime = 0;
        this.run('stop');
      });
      this.show.audio.setMusic('museum', 1.2, true);
      this.run('slow');
      await this.until(() => video.ended || video.currentTime >= most - 0.02, most / SLOW + 8);
    }
    if (this.auto) {
      this.run('stop');
      this.sound('shutter');
      this.keep();
      await this.until(() => false, 2.2);
    }
    // the host runs the tape: until they've had enough
    if (this.mine) await s.pause(1e6, () => this.bye);
    this.show.audio.setMusic(null, 0.6, true);
    await this.wipe('', () => {}, true);
  }

  /** Wait for something – unless the host takes over. */
  private until(done: () => boolean, most: number): Promise<void> {
    return this.s.pause(most, () => !this.auto || done());
  }

  private run(mode: Mode, pace = 1): void {
    const { video } = this;
    this.want = -1;
    this.mode = mode;
    this.pace = pace;
    this.layer.classList.toggle('back', mode === 'back');
    if (mode === 'play' || mode === 'slow') {
      video.playbackRate = mode === 'slow' ? SLOW : 1;
      if (video.ended) video.currentTime = 0;
      void video.play().catch((err) => console.warn('Klippet ville ikke starte', err));
    } else video.pause();
    this.menu();
  }

  /** On to where the finger is now – and above all to where it let go. */
  private seek(): void {
    const { video, want } = this;
    if (want < 0 || (video.seeking && Math.abs(video.currentTime - want) < 1)) return;
    this.want = -1;
    if (Math.abs(video.currentTime - want) > 0.005) video.currentTime = want;
  }

  /** Keep small copies of its pictures while it plays: a film can only run forwards by itself. */
  private film(): void {
    const { video, reel } = this;
    const step = Math.max(1 / 24, Math.min(this.long, LONGEST) / FRAMES);
    const k = Math.min(1, 960 / Math.max(video.videoWidth, video.videoHeight));
    const [w, h] = [Math.round(video.videoWidth * k), Math.round(video.videoHeight * k)];
    this.tape.width = w;
    this.tape.height = h;
    let last = -1;
    const next = () => {
      this.filming = video.requestVideoFrameCallback((_now, m) => {
        if (this.done || reel.length >= FRAMES) return;
        if (m.mediaTime - last >= step - 0.004) {
          last = m.mediaTime;
          void createImageBitmap(video, { resizeWidth: w, resizeHeight: h }).then((pic) => {
            if (this.done) pic.close();
            else reel.push({ at: m.mediaTime, pic });
          }, () => {});
        }
        next();
      });
    };
    next();
  }

  /** A picture of it for the album. */
  private keep(): void {
    if (this.kept) return;
    this.kept = true;
    const { video } = this;
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 960;
    const k = Math.max(c.width / video.videoWidth, c.height / video.videoHeight);
    const [w, h] = [video.videoWidth * k, video.videoHeight * k];
    c.getContext('2d')!.drawImage(video, (c.width - w) / 2, (c.height - h) * 0.4, w, h);
    this.show.wand.photos.keep(c);
  }

  private menu(): void {
    const b = (cmd: Mode | 'again', label: string) => ({ cmd, label, kind: cmd === this.mode ? ('on' as const) : undefined });
    this.buttons = [b('slow', '🐌 Langsomt'), b('play', '▶️ Afspil'), b('back', '⏪ Baglæns'), b('stop', '⏸ Stop'), b('again', '⏮ Forfra')];
  }

  override cmd(name: string, value = 0): void {
    const { video } = this;
    if (this.broken) return;
    if (!this.mine) {
      this.mine = true;
      this.keep();
    }
    switch (name) {
      case 'scrub': {
        if (this.mode !== 'stop') this.run('stop');
        this.want = clamp(value) * this.long;
        this.seek();
        break;
      }
      case 'again':
        video.currentTime = 0;
        this.run(this.mode === 'slow' ? 'slow' : 'play');
        break;
      case 'back':
        this.at = video.currentTime < 0.1 ? this.long : video.currentTime;
        this.run('back');
        break;
      case 'play':
      case 'slow':
      case 'stop':
        this.run(name);
        break;
    }
  }

  protected override update(dt: number): void {
    const { video, mode, reel, low } = this;
    if (this.broken) return;
    if (mode === 'back') {
      this.at = Math.max(0, this.at - dt * this.pace);
      let best = reel[0];
      for (const f of reel) if (Math.abs(f.at - this.at) < Math.abs(best.at - this.at)) best = f;
      if (best) this.tape.getContext('2d')!.drawImage(best.pic, 0, 0);
      this.noise.style.setProperty('--y', `${((this.time * 620) % 1300) - 120}px`);
      this.tape.style.transform = `translate(${rand(-3, 3).toFixed(1)}px, ${rand(-2, 2).toFixed(1)}px)`;
      if (this.at <= 0) {
        video.currentTime = 0;
        if (this.mine) this.run('stop');
      }
    }
    const at = mode === 'back' ? this.at : video.currentTime;
    this.slider = clamp(at / this.long);
    low.style.setProperty('--k', this.slider.toFixed(4));
    low.children[0].textContent = mode === 'slow' ? `🐌 ${T.replaySlow}` : mode === 'back' ? `⏪ ${T.replayBack}` : mode === 'play' ? '▶' : '⏸';
    low.children[2].textContent = `${at.toFixed(1).replace('.', ',')} s`;
    // slowly closer while it's slow
    const near = mode === 'slow' ? 1 + 0.09 * this.slider : 1;
    video.style.transform = `scale(${near.toFixed(4)})`;
    // what fills the sides of a tall picture
    if (!this.layer.classList.contains('wide')) this.back.getContext('2d')!.drawImage(mode === 'back' ? this.tape : video, 0, 0, 96, 54);
  }

  protected override tidy(): void {
    super.tidy();
    const { video } = this;
    if (this.filming) video.cancelVideoFrameCallback(this.filming);
    video.pause();
    video.removeAttribute('src');
    video.load();
    for (const f of this.reel) f.pic.close();
  }
}
