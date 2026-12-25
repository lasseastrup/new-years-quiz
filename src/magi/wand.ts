import { EFFEKTER, LYDE, MAGI, MAGI_TEKST, SVAR_LISTE } from '../content/magi.ts';
import type { PadEvent } from '../engine/input.ts';
import type { Show } from '../engine/show.ts';
import { allMembers, memberKey, TEAM_IDS } from '../engine/state.ts';
import { clamp, el, pick, rand } from '../engine/util.ts';
import { THROWS, type EffectId, type WandCmd, type WandInfo } from '../remote/protocol.ts';
import { Kurt3D } from '../engine/kurt3d.ts';
import type { Act } from './act.ts';
import { Card } from './act-card.ts';
import { Contest } from './act-contest.ts';
import { ClawMachine } from './act-claw.ts';
import { News } from './act-news.ts';
import { DullPause, Pause } from './act-pause.ts';
import { Replay } from './act-replay.ts';
import { Sky } from './act-sky.ts';
import { Wanted } from './act-wanted.ts';
import { Effects } from './effects.ts';
import { Front } from './front.ts';
import { Ink } from './ink.ts';
import { Laser } from './laser.ts';
import { Looks } from './looks.ts';
import { HostPhotos } from './photos.ts';
import { cut } from './print.ts';
import { PopKurt } from './popup.ts';
import { Watch } from './watch.ts';
import '../styles/magi.css';

// ─────────────────────────────────────────────────────────────────────────────
//  THE MAGIC WAND: what the host conjures up in front of the show from the phone.
//  Small things (a snowball, a drawing, a sound) come and go while the show goes
//  on. The big ones are "acts": the show stands still while one is on, and goes on
//  from exactly the same place afterwards. One act at a time; the others wait.
//
//  Nothing in here may ever hurt the show: it's all called through guards, and
//  "next" on the computer always ends an act.
// ─────────────────────────────────────────────────────────────────────────────

/** Seconds an act waits for Kurt to finish his sentence before it cuts him off. */
const MANNERS = 2.6;

export class Wand {
  /** The layer in front of the TV: everything in here is 1920 × 1080. */
  readonly dom = el('div', 'magi-dom');
  private readonly box = document.getElementById('magi')!;
  private readonly fit = el('div', 'fit');
  /** … and one behind the glass, for what takes the show's place for a while. */
  private readonly low = el('div', 'fit magi-low');

  private act: Act | null = null;
  /** The one that's getting ready. */
  private coming: Act | null = null;
  private contest: Contest | null = null;
  private queue: Act[] = [];
  /** Lets the show go on again. */
  private thaw: (() => void) | null = null;
  /** The show has been drawn since it stopped (after that it's just the same picture). */
  private drawn = 0;
  /** The next act is on its way (Kurt is finishing his sentence). */
  private starting = false;
  /** Seconds left of "3 – 2 – 1" before a game goes on. */
  private count = 0;
  private counter: HTMLElement | null = null;

  /** Everything three-dimensional in front of the TV (made when it's needed, or when the phone connects). */
  private _front: Front | null = null;
  private ink: Ink | null = null;
  private laser: Laser | null = null;
  readonly effects: Effects;
  /** Which computer draws the picture. */
  readonly looks: Looks;
  readonly pop: PopKurt;
  /** What the host has photographed. */
  readonly photos: HostPhotos;
  private readonly watch: Watch;
  private readonly reactions = el('div', 'magi-reactions');
  private warming = false;
  /** The mirror ball has brought its own music. */
  private disco = false;
  private beat = 0;

  constructor(private readonly show: Show) {
    this.fit.append(this.dom);
    this.box.append(this.low, this.fit);
    this.dom.append(this.reactions);
    this.effects = new Effects(show, this.dom, this.low);
    this.effects.onChange = (id, on) => this.effect(id, on);
    this.pop = new PopKurt(show, this.dom, () => this.front);
    this.looks = new Looks(show, this.dom, (line) => void this.pop.say(line));
    this.watch = new Watch(show);
    this.photos = new HostPhotos(show);
    show.stage.onResize.add(() => (this.drawn = 0));
    show.stage.resize();
  }

  get front(): Front {
    if (!this._front) {
      this._front = new Front(this.show, this.low, (amount) => this.effects.hit(amount));
      const w = this._front.wiper;
      w.onSqueak = (n) => this.show.audio.play('squeak', { pitch: 0.8 + n * 0.16, vol: 0.5 });
      w.onSweep = (x, done) => this.sweep(x, done);
      const ink = (this.ink = new Ink(this._front.glass, this.show.audio));
      this.dom.prepend(ink.root);
      // (the stardust is in the glass)
      this._front.tenants.add({ get busy() { return ink.busy; }, update() {} });
      this.laser = new Laser(this.show, this._front);
    }
    return this._front;
  }
  /** The phone has gone away, perhaps with its finger on the screen: nobody is pointing any more. */
  letGo(): void {
    this.effects.point(null);
    this.laser?.point(null);
  }

  /** A phone is there: get everything ready, so nothing stutters when it's used the first time. */
  private warm(): void {
    this.warming = true;
    const later = (window as { requestIdleCallback?: (fn: () => void) => void }).requestIdleCallback ?? ((fn: () => void) => window.setTimeout(fn, 200));
    later(() => void this.front.warm().catch((err) => console.warn('Glasset blev ikke varmt', err)));
  }

  // ── what the show asks ──

  /** How fast the show goes: 1 = as usual, 0 = it stands still. */
  get pace(): number {
    return this.thaw ? 0 : this.effects.pace;
  }
  /** Something has stopped the show. */
  get still(): boolean {
    return this.thaw !== null;
  }
  /** … and its picture needn't be drawn again. */
  get frozen(): boolean {
    return this.thaw !== null && (this.show.stage.covered ? false : this.drawn > 2);
  }

  tick(dt: number): void {
    if (!this.warming && this.show.remote?.phones) this.warm();
    this.beat = this.show.audio.beats() ?? this.beat + dt * 2;
    this.effects.update(dt);
    this.looks.tick(dt);
    this.pop.tick(dt);
    this.ink?.update(dt);
    this.laser?.tick(dt);
    this._front?.update(dt, this.beat);
    if (this.act) this.act.tick(dt);
    if (this.count > 0) this.countIn(dt);
    // (there are things that wait for nobody)
    if (this.show.current?.urgent) {
      if (this.act || this.starting || this.count || this.queue.length) this.sceneChange();
      return;
    }
    if (!this.act && !this.starting && !this.count && this.queue.length && !this.show.changing) void this.start(this.queue.shift()!);
  }

  draw(): void {
    // (an act's own set has been drawn where the show was: that has to be drawn again afterwards)
    if (this.thaw) this.drawn = this.show.stage.covered ? 0 : this.drawn + 1;
    this.act?.draw();
    this._front?.draw();
    this.watch.take();
  }

  /** The host's "next". True = it was meant for us. */
  next(): boolean {
    if (this.act) {
      this.act.next();
      return true;
    }
    if (this.pop.listening) {
      void this.pop.listen(false);
      return true;
    }
    // (don't jump out of the game while it's counting in, or a front page is on its way)
    return this.starting || this.count > 0;
  }
  prev(): boolean {
    if (!this.act) return false;
    this.act.skip();
    return true;
  }
  onPad(e: PadEvent): boolean {
    if (!this.thaw) return false;
    this.act?.press(e);
    return true;
  }

  /** The show goes to another scene: nothing of the old one must hang on to it. */
  sceneChange(): void {
    for (const a of this.queue) a.end();
    this.queue = [];
    this.act?.end();
    this.act = null;
    this.starting = false;
    this.pop.cancel();
    this.effects.sceneChange();
    // (at once: "3, 2, 1" is for a game that goes on, not for one that's over)
    this.go();
  }

  // ── acts ──

  /** Let an act begin as soon as there's room for it. */
  add(act: Act): void {
    if (this.show.current?.urgent) {
      act.end();
      this.show.hud.whisper(MAGI_TEKST.live, 5000);
      return;
    }
    this.queue.push(act);
    if (!act.atOnce) void act.prepare().catch((err) => console.error('Kunne ikke gøres klar', err));
  }

  /** The host wants a break, or it's over. */
  private pause(on: boolean): void {
    const now = [this.act, this.coming, ...this.queue].find((a) => a?.id === 'pause');
    if (!on) {
      if (!now) return;
      if (now === this.act) now.close();
      else if (now === this.coming) now.end();
      else this.queue = this.queue.filter((a) => a !== now);
      return;
    }
    if (now) return;
    if (this.show.current?.urgent) return void this.show.hud.whisper(MAGI_TEKST.live, 5000);
    // (whatever is on may say goodbye first)
    this.act?.close();
    // before the family has met Kurt it's a slide like all the others
    const dull = this.show.state.part === 'slides2023';
    this.queue.unshift(dull ? new DullPause(this.show, 'pause') : new Pause(this.show));
  }

  private async start(act: Act): Promise<void> {
    const { kurt } = this.show;
    this.starting = true;
    this.coming = act;
    const scene = this.show.current;
    // the scene mustn't say anything more; what Kurt is saying right now he may finish
    const open = kurt.wait();
    const from = performance.now();
    let sign: HTMLElement | null = null;
    if (act.atOnce) {
      this.hold(open);
      sign = el('div', 'magi-stop', '<i></i><i></i>');
      this.dom.append(sign);
      this.show.audio.play('clack', { pitch: 0.8 });
      // (let that be seen before the heavy work begins)
      await frame();
      await frame();
    }
    if (this.pop.listening) void this.pop.listen(false);
    while ((kurt.speaking || this.pop.busy) && performance.now() - from < MANNERS * 1000) await frame();
    this.pop.cancel();
    try {
      await Promise.race([act.prepare(), sleep(6000)]);
    } catch (err) {
      console.error(err);
    }
    this.coming = null;
    if (sign) window.setTimeout(() => sign.remove(), 500);
    if (!this.starting || scene !== this.show.current) {
      // the show has moved on in the meantime
      open();
      act.end();
      return;
    }
    this.starting = false;
    if (act.done) {
      // (or the host has thought better of it)
      if (this.thaw) this.release();
      else open();
      return;
    }
    if (!act.atOnce) this.hold(open);
    this.act = act;
    const back = kurt.lend(this.dom);
    try {
      await act.play(act.behind ? this.low : this.dom);
    } catch (err) {
      console.error('Tryllestaven gik i stykker', err);
      act.end();
    }
    back();
    if (this.act !== act) return;
    this.act = null;
    if (this.queue.length) return;
    this.release();
  }

  /** Everything stops: the scene, its world, the music and the animations. */
  private hold(open: () => void): void {
    if (this.thaw) return open();
    const { show } = this;
    show.audio.hold(true);
    const moving = document.getAnimations().filter((a) => {
      const at = (a.effect as KeyframeEffect | null)?.target;
      return a.playState === 'running' && !!at && show.stage.frame.contains(at);
    });
    for (const a of moving) a.pause();
    this.drawn = 0;
    this.thaw = () => {
      for (const a of moving) if (a.playState === 'paused') a.play();
      show.audio.hold(false);
      open();
    };
  }

  /** On with the show – if a game is being played, after a "3, 2, 1". */
  private release(): void {
    if (!this.thaw) return;
    if (this.show.current?.hostInfo()?.stop && this.show.current.tl.isAlive && !this.count) {
      this.count = 2.4;
      return;
    }
    this.go();
  }
  private go(): void {
    this.count = 0;
    this.counter?.remove();
    this.counter = null;
    const thaw = this.thaw;
    this.thaw = null;
    thaw?.();
  }
  private countIn(dt: number): void {
    const was = Math.ceil(this.count / 0.8);
    this.count = Math.max(0, this.count - dt);
    const now = Math.ceil(this.count / 0.8);
    if (now !== was || !this.counter) {
      this.counter?.remove();
      if (now) {
        this.counter = el('div', 'magi-count', `<b>${now}</b>`);
        this.dom.appendChild(this.counter);
        this.show.audio.play('tick', { pitch: 1 + (3 - now) * 0.12 });
      }
    }
    if (!this.count) {
      this.show.audio.play('whistle', { vol: 0.5 });
      this.go();
    }
  }

  // ── the phone ──

  handle(m: WandCmd): void {
    const { audio } = this.show;
    switch (m.type) {
      case 'sound': {
        const s = LYDE.find((l) => l.id === m.id);
        for (const [name, delay, pitch] of s?.play ?? []) audio.play(name, { delay, pitch });
        break;
      }
      case 'react':
        this.react(String(m.emoji));
        break;
      case 'throw':
        if (THROWS.includes(m.what)) this.front.throws.throw(m.what, clamp(num(m.x, 0.5)), clamp(num(m.y, 0.5)));
        break;
      case 'ink':
        if (!Array.isArray(m.pts)) break;
        void this.front;
        this.ink!.draw(num(m.stroke), m.pen, String(m.color), m.pts.slice(0, 600).map((n) => num(n)));
        break;
      case 'stamp':
        void this.front;
        this.ink!.stamp(String(m.emoji), clamp(num(m.x, 0.5)), clamp(num(m.y, 0.5)));
        this.effects.hit(0.25);
        break;
      case 'wipe':
        this.front.wiper.start();
        audio.play('whoosh', { pitch: 0.8, vol: 0.4 });
        break;
      case 'effect':
        // (the disco game is danced to the clock: it can't go slower or faster)
        if (m.id in EFFEKTER && !((m.id === 'langsom' || m.id === 'turbo') && this.show.subId?.startsWith('dance'))) this.effects.toggle(m.id);
        break;
      case 'look':
        // (while the show stands still, there's something else in front of it)
        if (!this.thaw) this.looks.choose(m.id);
        break;
      case 'curve':
        if (!this.thaw) this.show.current?.throwCurve(m.id);
        break;
      case 'point': {
        const at = Array.isArray(m.at) ? ([clamp(num(m.at[0])), clamp(num(m.at[1]))] as [number, number]) : null;
        if (m.what === 'lygte') this.effects.point(at);
        else {
          void this.front;
          this.laser!.point(at);
        }
        break;
      }
      case 'answer':
        if (SVAR_LISTE[m.n]) void this.pop.say(SVAR_LISTE[m.n]);
        break;
      case 'say': {
        const text = String(m.text).replace(/[<>&]/g, '').trim().slice(0, 400);
        if (text) void this.pop.say(text, m.own ? this.show.remote.voice(text) : undefined);
        break;
      }
      case 'listen':
        void this.pop.listen(!!m.on);
        break;
      case 'photo':
        void this.photo(m).catch((err) => {
          console.error(err);
          this.show.hud.whisper('📸 Billedet kunne ikke hentes');
        });
        break;
      case 'clip':
        this.add(new Replay(this.show, String(m.media)));
        break;
      case 'lots':
        this.add(new ClawMachine(this.show, String(m.text ?? '').trim().slice(0, 90), m.who, Array.isArray(m.among) ? m.among : []));
        break;
      case 'contest':
        void this.statues(m).catch((err) => {
          console.error(err);
          this.show.hud.whisper('📸 Billedet kunne ikke hentes');
        });
        break;
      case 'pause':
        this.pause(!!m.on);
        break;
      case 'watch':
        this.watch.look(!!m.on);
        break;
      case 'faces':
        void this.faces();
        break;
      case 'act':
        if (m.cmd === 'luk') this.act?.close();
        else this.act?.cmd(m.cmd, m.value);
        break;
    }
  }

  /** A picture from the phone's camera. */
  private async photo(m: Extract<WandCmd, { type: 'photo' }>): Promise<void> {
    const { show } = this;
    if (!m.media) {
      // Kurt gets his own face back
      if (m.as === 'kurt') Kurt3D.picture = null;
      return;
    }
    const keys = allMembers().map((x) => memberKey(x.team, x.index));
    const who = Array.isArray(m.who) ? m.who.filter((k) => keys.includes(k)) : [];
    const photo = await this.photos.get(String(m.media), [clamp(num(m.focus?.[0], 0.5)), clamp(num(m.focus?.[1], 0.42))], who);
    const text = String(m.text ?? '').trim().slice(0, 90);
    // (from now on it's no secret any more, unless it's only for the album)
    if (m.as !== 'album') photo.seen = true;
    if (m.as !== 'album' && show.current?.onPhoto(photo, m.as)) return;
    switch (m.as) {
      case 'fan':
        // (the stadium has just been left)
        show.hud.whisper(MAGI_TEKST.noFans, 4000);
        break;
      case 'avis':
        this.add(new News(show, this.front, photo, text));
        break;
      case 'efterlyst':
        this.add(new Wanted(show, this.front, photo, text));
        break;
      case 'kort':
        this.add(new Card(show, this.front, photo, text));
        break;
      case 'himmel':
        photo.sky = true;
        this.add(new Sky(show, this.front, photo));
        break;
      case 'kurt':
        // (the photograph itself, on his screen, until he gets his own face back)
        Kurt3D.picture = cut(photo, 512, 384);
        show.audio.play('glitch', { vol: 0.6 });
        void this.pop.say(this.line(MAGI.face));
        break;
      default:
        // just for the album: nobody is to know about that yet
        break;
    }
  }

  /** The statue contest: it begins, a team's picture has come, or the host has decided. */
  private async statues(m: Extract<WandCmd, { type: 'contest' }>): Promise<void> {
    const on = this.contest && !this.contest.done ? this.contest : null;
    if (m.cmd === 'start') {
      if (on) return;
      this.contest = new Contest(this.show, String(m.theme ?? '').trim().slice(0, 60));
      this.add(this.contest);
      return;
    }
    if (m.cmd === 'win') {
      if (m.team === 'both' || TEAM_IDS.includes(m.team)) on?.choose(m.team);
      return;
    }
    if (!TEAM_IDS.includes(m.team)) return;
    // (also when it comes too late: then it's at least in the album)
    const who = allMembers().filter((x) => x.team === m.team).map((x) => memberKey(x.team, x.index));
    const photo = await this.photos.get(String(m.media), [0.5, 0.45], who);
    if (on && !on.done) on.got(m.team, photo);
    else this.show.hud.whisper('🏛️ Statuelegen er slut. Start en ny på telefonen');
  }

  /** What an effect needs in the glass. */
  private effect(id: EffectId, on: boolean): void {
    const { audio } = this.show;
    switch (id) {
      case 'konfetti':
        if (!on) break;
        this.front.confetti.fire();
        audio.play('pop', { pitch: 0.8 });
        audio.play('pop', { pitch: 0.95, delay: 0.07 });
        audio.play('cheer', { vol: 0.6, delay: 0.1 });
        break;
      case 'raketter':
        if (on) this.front.rockets.salvo();
        break;
      case 'sne':
        this.front.storm.want = on ? 1 : 0;
        if (on) for (let i = 0; i < 4; i++) audio.play('whoosh', { pitch: 0.42 + 0.06 * i, vol: 0.5, delay: i * 2.2 });
        break;
      case 'rim': {
        const { frost } = this.front;
        frost.want = on ? 1 : 0;
        this.ink!.scratch = on ? (x0, y0, x1, y1) => frost.scratch(x0, y0, x1, y1) : null;
        audio.play(on ? 'freeze' : 'plop', { vol: 0.8 });
        break;
      }
      case 'disko':
        this.front.ball.want = on ? 1 : 0;
        if (on === this.disco || this.thaw) break;
        this.disco = on;
        audio.hold(on);
        if (on) audio.setMusic('disko', 0.2, true);
        break;
    }
  }

  /** The window wiper has come this far. */
  private sweep(x: number, done: boolean): void {
    const { goo, throws, frost } = this.front;
    goo.wipe(x);
    throws.wipe(x);
    frost.wipe(x, done);
    this.ink!.wipe((x + 9.6) * 100);
    if (!done && Math.random() < 0.12) goo.drip(x - 0.3, rand(-4.5, 4.5));
    if (done) {
      this.effects.end('rim');
      this.effects.end('sne');
    }
  }

  /** An emoji on its way up over the picture. */
  private react(emoji: string): void {
    if (this.reactions.childElementCount > 44) return;
    for (let i = 0; i < 3; i++) {
      const d = el('i');
      d.textContent = emoji.slice(0, 8);
      const x = rand(140, 1780);
      d.style.left = `${x}px`;
      const [w1, w2] = [rand(-70, 70), rand(-90, 90)];
      const s = rand(0.75, 1.5);
      this.reactions.append(d);
      const a = d.animate(
        [
          { transform: `translate(0, 0) scale(${s * 0.3})`, opacity: 0 },
          { transform: `translate(${w1}px, -260px) scale(${s})`, opacity: 1, offset: 0.2 },
          { transform: `translate(${-w1}px, -640px) scale(${s})`, opacity: 1, offset: 0.65 },
          { transform: `translate(${w2}px, -1080px) scale(${s * 1.15})`, opacity: 0 },
        ],
        { duration: rand(2400, 3600), delay: i * 130, easing: 'cubic-bezier(.3, .2, .6, 1)', fill: 'both' },
      );
      a.onfinish = a.oncancel = () => d.remove();
    }
    this.show.audio.play('plop', { pitch: rand(1.1, 1.7), vol: 0.4 });
  }

  /** Small pictures of the family's figures, for the phone's buttons. */
  private async faces(): Promise<void> {
    const faces: Record<string, string> = {};
    for (const m of allMembers()) {
      try {
        const pic = this.show.photos.photo(m, { crop: 'bust', size: 160 });
        faces[memberKey(m.team, m.index)] = pic.toDataURL('image/webp', 0.7);
      } catch (err) {
        console.warn('Intet billede af', memberKey(m.team, m.index), err);
      }
      await sleep(30);
    }
    await this.show.remote.extra({ type: 'faces', faces });
  }

  /** There's a pause (or it's about to begin). */
  get paused(): boolean {
    return [this.act, this.coming, ...this.queue].some((q) => q?.id === 'pause');
  }

  info(): WandInfo {
    const a = this.act;
    return {
      act: a ? { id: a.id, title: a.title, note: a.note || undefined, buttons: a.buttons, slider: a.slider } : null,
      waiting: this.queue.length + (this.starting ? 1 : 0),
      paused: this.paused,
      effects: [...this.effects.left.keys()],
      look: this.looks.now,
      listening: this.pop.listening,
      live: !!this.show.remote.info?.live,
      round: this.pop.round,
      sky: true,
      face: Kurt3D.picture !== null,
      contest: this.contest && !this.contest.done ? this.contest.state : null,
    };
  }

  /** Everybody's controller shakes. */
  rumble(strong: number, weak: number, ms: number): void {
    for (const t of TEAM_IDS) this.show.input.rumble(t, strong, weak, ms);
  }
  line(list: readonly string[]): string {
    return pick([...list]);
  }
}

const sleep = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms));
const frame = () => new Promise<void>((r) => requestAnimationFrame(() => r()));
/** A number from the phone (or something else, if it isn't one). */
const num = (v: unknown, or = 0) => (typeof v === 'number' && Number.isFinite(v) ? v : or);
