import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { MAGI, MAGI_TEKST as T } from '../content/magi.ts';
import type { PadEvent } from '../engine/input.ts';
import { newYear } from '../engine/newyear.ts';
import type { Show } from '../engine/show.ts';
import { ease, el, esc } from '../engine/util.ts';
import { DEN_CHAIR } from '../games/worlds/stue-land-den.ts';
import { shot, type Shot } from '../games/worlds/kit.ts';
import { chalkCup, chalkStar, chalkText, chalkVac, chalkWave } from './chalk.ts';
import { Den } from './den.ts';
import { Dream } from './dream.ts';
import { night } from './paintings.ts';
import { breathe, cut, kurtPicture, type Pen, sheetOf } from './print.ts';
import { Sweepers } from './sweepers.ts';
import { SetAct, TvAct } from './tv-act.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE BREAK. Everything stops, and Kurt goes home and has a nap in his armchair.
//  He dreams jokes, the host's photographs hang over the fire, and whoever stays
//  in the living room can drive the vacuum cleaners.
//
//  The host decides on the phone how long it takes (or doesn't), and calls the
//  others back. After a while nobody touches anything any more: then the camera
//  goes for a little walk now and then.
// ─────────────────────────────────────────────────────────────────────────────

/** So close to midnight a break is a bad idea (seconds). */
const LATE = 12 * 60;
/** … and he says so again when this much is left. */
const AGAIN = [LATE, 5 * 60, 2 * 60, 60];
/** Seconds between two walks, and how long one takes. */
const REST = 58;
const WALK = 12;

const SHOTS = {
  hello: shot([-34, 42, 44], [43, 34, -23], 26),
  helloTo: shot([-28, 41, 40], [43, 35, -23], 24),
  cosy: shot([-64, 47, 86], [35, 27, -9], 45),
  // (as high as one can get without a head in the stucco)
  play: shot([-54, 79, 86], [20, 10, 4], 52),
  wake: shot([-10, 41, 24], [44, 39, -24], 27),
  wakeTo: shot([-4, 40, 18], [44, 40, -24], 25),
};

const two = (n: number) => String(n).padStart(2, '0');
/** 14:32, or 1:04:10. */
function clock(secs: number): string {
  const s = Math.max(0, Math.ceil(secs));
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return h ? `${h}:${two(m)}:${two(s % 60)}` : `${m}:${two(s % 60)}`;
}

export class Pause extends SetAct {
  readonly title = '⏸️ Pause';
  override readonly atOnce = true;
  private den!: Den;
  private sweep!: Sweepers;
  private readonly dream: Dream;
  private readonly help = el('div', 'pa-help', `🎮 <span>${esc(T.pauseHelp)}</span>`);
  private readonly chip = el('div', 'pa-chip');
  private readonly score = el('div', 'pa-score');
  private readonly clean = el('div', 'pa-clean');
  /** When it goes on (null = when the host says so). */
  private until: number | null = null;
  private called = false;
  /** How often he has said that it's nearly midnight. */
  private alarms = 0;
  /** Everything runs by itself now. */
  private free = false;
  private playing = false;
  private idle = 0;
  /** The walk it's on: seconds left. */
  private walk = 0;
  private walks = 0;
  private wantJoke = false;
  private hung = 14;
  private pic = 0;
  private painted = false;
  private mumbled = -99;
  private snored = 5;
  private sneezes = 0;
  private readonly was: { perTeam: 1 | 2; voice: number };

  constructor(show: Show) {
    super(show, 'pause');
    this.was = { perTeam: show.input.perTeam, voice: show.kurt.voice };
    this.dream = new Dream(this.layer);
    this.layer.append(this.help, this.chip, this.score, this.clean);
    this.menu();
  }

  // ── the place ──

  protected async build(): Promise<void> {
    const { view, show } = this;
    this.den = new Den(show.stage.renderer, this.scene, view.pipe);
    this.waste.push(this.den);
    view.beforeRender = (cam) => this.den.before(cam);
    this.den.focus(16, 6);
    await breathe();
    this.sweep = new Sweepers(this.den, show, view, this.layer, this.dust, this.glow);
    this.waste.push(this.sweep);
    this.sweep.onChair = () => this.mumble();
    this.sweep.onClean = () => this.s.aside(() => this.sneeze());
    this.sweep.onShake = (k) => this.lens.shake(k * 0.8);
    this.den.clock.onCall = () => {
      this.sound('cuckoo', { vol: 0.8 });
    };
    this.den.clock.time = newYear.now();
    this.lens.sway = 0.5;
    this.lens.cut(SHOTS.hello);
    this.sign();
  }

  // ── what happens ──

  protected async play3D(): Promise<void> {
    const { s, lens, show, den } = this;
    show.input.perTeam = 2;
    lens.cut(SHOTS.hello, SHOTS.helloTo, 9, ease.inOutSine);
    await this.enter(T.pause);
    show.audio.setMusic('lounge', 0.8, true);
    show.audio.setIntensity(0.2, 0);
    this.picture();
    s.aside(async () => {
      await s.pause(0.5);
      await this.say(show.wand.line(MAGI.pause));
      den.kurt.setMood('wow', 0.9);
      await s.pause(0.9);
      den.doze();
      show.kurt.voice = this.was.voice * 0.86;
      this.sound('snore', { vol: 0.34, delay: 1 });
    });
    await s.pause(7.5);
    lens.go(SHOTS.cosy, 4.2);
    await s.pause(4);
    this.free = true;
    s.aside(() => this.dreams());
    await s.pause(1e9);
  }

  /** One dream after the other. */
  private async dreams(): Promise<void> {
    const { s, dream } = this;
    const order = ['vits', 'får', 'vits', 'vits', 'point'];
    for (let i = 0; ; ) {
      await s.pause(i ? 6 : 1.5, () => this.wantJoke);
      // (nobody reads jokes while the camera is somewhere else)
      while (!this.wantJoke && (this.playing || this.walk > 0 || this.late)) await s.pause(0.4);
      const asked = this.wantJoke;
      this.wantJoke = false;
      const enough = () => this.wantJoke || (!asked && (this.playing || this.late));
      const what = asked ? 'vits' : order[i++ % order.length];
      if (what === 'får') await dream.count(s, enough);
      else if (what === 'point' && this.show.current?.showScores !== false && document.body.dataset.level !== '0') {
        const { teams } = this.show.state;
        await dream.points(s, enough, { kids: teams.kids.score, adults: teams.adults.score });
      } else await dream.joke(s, enough);
    }
  }

  /** The floor is clean. Kurt can't stand the dust in the air. */
  private async sneeze(): Promise<void> {
    const { s, den, sweep, show } = this;
    const { kids, adults } = sweep.counts;
    const played = !sweep.fresh;
    if (played) {
      const won = kids === adults ? null : kids > adults ? 'kids' : 'adults';
      if (won) sweep.stars[won]++;
      this.clean.innerHTML = `<b>${esc(T.pauseClean)}</b><span>${esc(won ? T.pauseCleanWon.replace('{HOLD}', CONFIG.teams[won].name).replace('{A}', String(Math.max(kids, adults))).replace('{B}', String(Math.min(kids, adults))) : T.pauseCleanTie.replace('{A}', String(kids)))}</span>`;
      this.clean.style.setProperty('--c', won ? CONFIG.teams[won].color : '#ffd23f');
      this.clean.classList.add('on');
      this.sound('tada', { vol: 0.5 });
      await s.pause(1.7);
    }
    // twice he says it, after that it's only a sneeze
    const spoken = this.sneezes++ < 2;
    let said = false;
    if (spoken) void this.say(MAGI.sneeze[0]).then(() => (said = true), () => {});
    else this.sound('riser', { pitch: 1.5, vol: 0.25 });
    await s.glide(spoken ? 1.25 : 0.95, (k) => den.tickle(Math.round(k * 3) / 3), (k) => k);
    den.sneeze();
    this.lens.shake(1);
    this.sound('boom', { pitch: 1.5, vol: 0.5 });
    this.sound('pop', { pitch: 0.7 });
    this.sound('whoosh', { pitch: 1.3, vol: 0.7 });
    for (const t of ['kids', 'adults'] as const) if (this.playing) show.input.rumble(t, 0.6, 0.8, 260);
    const at = den.face.clone();
    at.x += Math.sin(DEN_CHAIR.rot) * 9;
    at.z += Math.cos(DEN_CHAIR.rot) * 9;
    this.dust.emit(at, { count: 26, jitter: 3, spread: 16, vel: new THREE.Vector3(Math.sin(DEN_CHAIR.rot) * 24, 6, Math.cos(DEN_CHAIR.rot) * 24), colors: ['#caa88a', '#a98a72', '#8a6a55'], size: [6, 13], life: [0.7, 1.5], gravity: -2, drag: 2.6, grow: 2 });
    sweep.scatter(at, Math.min(1.5, 0.85 + this.sneezes * 0.12));
    await s.pause(0.4);
    den.settle();
    this.clean.classList.remove('on');
    if (spoken) await s.pause(3, () => said);
  }

  /** Somebody has run into his chair. */
  private mumble(): void {
    const { show } = this;
    if (this.time - this.mumbled < 20 || !this.free || show.kurt.speaking) return;
    this.mumbled = this.time;
    this.s.aside(async () => {
      this.den.peek(true);
      await this.say(show.wand.line(MAGI.mumble));
      this.den.peek(false);
    });
  }

  /** Everybody back to the sofa! */
  private call(line: string): void {
    const { show, den } = this;
    den.clock.call(4);
    this.sound('gong', { vol: 0.7 });
    for (const t of ['kids', 'adults'] as const) show.input.rumble(t, 0.5, 0.5, 500);
    show.audio.setIntensity(0.75, 2);
    this.s.aside(async () => {
      den.peek(true);
      await this.say(line);
      den.peek(false);
    });
  }

  /** The host is back, and so is Kurt (after a moment). */
  protected override async farewell(): Promise<void> {
    const { s, lens, den, show } = this;
    this.free = false;
    this.dream.hide();
    this.sweep.stop();
    this.layer.classList.add('bye');
    show.wand.dom.classList.remove('pa-high');
    this.view.fx.dark = 0;
    this.depth(0);
    show.kurt.voice = this.was.voice;
    lens.cut(SHOTS.wake, SHOTS.wakeTo, 6, ease.outCubic);
    this.sound('clack');
    await s.pause(0.45);
    den.wake();
    this.sound('boing', { pitch: 0.9 });
    lens.shake(0.7);
    await s.pause(1.15);
    den.awake();
    await this.say(show.wand.line(MAGI.pauseEnd));
    await s.pause(0.15);
  }

  // ── the phone ──

  private menu(): void {
    const b = [
      { cmd: 'vits', label: '😄 Ny vits' },
      { cmd: 'fem', label: '⏱️ +5 min' },
      { cmd: 'et', label: '⏱️ +1 min' },
    ];
    if (this.until !== null) b.push({ cmd: 'ingen', label: 'Uden tid' });
    this.buttons = [{ cmd: 'kald', label: '🔔 Kald alle ind', kind: 'big' }, ...b];
  }
  override cmd(name: string): void {
    const now = Date.now();
    switch (name) {
      case 'vits':
        this.wantJoke = true;
        break;
      case 'fem':
      case 'et':
        this.until = Math.max(now, this.until ?? now) + (name === 'fem' ? 5 : 1) * 60_000;
        this.called = false;
        this.show.audio.setIntensity(0.2, 2);
        this.sound('tick');
        break;
      case 'ingen':
        this.until = null;
        this.called = false;
        break;
      case 'kald':
        if (!this.free) break;
        this.called = true;
        this.call(this.show.wand.line(MAGI.call));
        break;
    }
    this.menu();
  }
  override press(e: PadEvent): void {
    if (this.free) this.sweep.press(e);
  }

  // ── what the blackboard says ──

  private get late(): boolean {
    return newYear.left > 0 && newYear.left < LATE;
  }

  private sign(): void {
    const { late } = this;
    const left = this.until === null ? null : (this.until - Date.now()) / 1000;
    const { counts, stars, fresh } = this.sweep;
    const played = !fresh || stars.kids + stars.adults > 0;
    const over = this.called || (left !== null && left <= 0);
    const mid = newYear.left;
    // (in the afternoon of the thirty-first it begins to be interesting)
    const far = mid > 0 && mid < 9 * 3600 ? `${Math.floor(mid / 3600)} t ${Math.floor(mid / 60) % 60} min ${T.toMidnight}` : '';
    const big = late ? clock(mid) : left !== null && !over ? clock(left) : '';
    const key = [late, over, big, played, played && `${counts.kids}|${counts.adults}|${stars.kids}|${stars.adults}`, far, over && Math.floor(this.time * 2) % 2].join('·');
    this.den.slate.write(key, (g, w, h) => {
      const alarm = late || over;
      const blink = !over || Math.floor(this.time * 2) % 2 === 0;
      chalkText(g, late ? T.pauseLate : over ? T.pauseOver[0] : T.pause, w / 2, 160, alarm ? 176 : 250, w * 0.9, late ? '#ff7a6b' : blink ? '#f7f5ea' : '#ffd23f', 700);
      chalkWave(g, w / 2, 286, 520, late ? '#ff7a6b' : '#ff9f1c');
      if (played) this.tally(g, w, 448);
      else chalkCup(g, w / 2, 490, 236);
      if (big) {
        chalkText(g, late ? T.toMidnight : T.pauseBack, w / 2, late ? 870 : 682, 84, w * 0.86);
        chalkText(g, big, w / 2, late ? 745 : 806, 190, w * 0.8, late ? '#ff7a6b' : '#ffd23f', 700);
      } else {
        const words = over ? T.pauseOver[1] : T.pauseSub;
        const at = words.lastIndexOf(' ', Math.ceil(words.length * 0.62));
        chalkText(g, words.slice(0, at), w / 2, 700, 92, w * 0.86);
        chalkText(g, words.slice(at + 1), w / 2, 806, 92, w * 0.86);
      }
      if (far && !late) chalkText(g, far, w / 2, h - 118, 62, w * 0.86, 'rgba(247,245,234,.8)');
    });
    this.note = late ? `⚠️ ${clock(mid)} til midnat!` : over ? 'Tiden er gået. Tryk på "Luk", når alle er klar.' : big ? `Fortsætter om ${big}. Børnene kan styre robotstøvsugerne med controllerne.` : 'Børnene kan styre robotstøvsugerne med controllerne.';
    this.chip.innerHTML = `⏸ ${esc(big && !late ? `${T.pause} · ${big}` : late ? `${big} ${T.toMidnight}` : T.pause)}`;
  }
  /** Who has the most confetti in the bag, and how often they've won. */
  private tally(g: Pen, w: number, y: number): void {
    const { counts, stars } = this.sweep;
    (['kids', 'adults'] as const).forEach((t, i) => {
      const x = w * (i ? 0.73 : 0.27);
      const color = CONFIG.teams[t].color;
      chalkVac(g, x, y - 58, 118, color);
      chalkText(g, String(counts[t]), x, y + 34, 122, w * 0.36, color, 700);
      const n = Math.min(5, stars[t]);
      for (let k = 0; k < n; k++) chalkStar(g, x + (k - (n - 1) / 2) * 50, y + 124, 22, '#ffd23f');
    });
  }

  // ── the picture over the fire ──

  /** The next one. Only pictures the family has already seen: the others are a secret. */
  private picture(): void {
    const { frame } = this.den;
    const seen = this.show.wand.photos.list.filter((p) => p.seen && p.pic.width);
    this.hung = 0;
    if (seen.length) {
      if (seen.length > 1 || !this.pic) frame.show(cut(seen[seen.length - 1 - (this.pic++ % seen.length)], 1200, Math.round(1200 / frame.ratio)), !this.on);
      return;
    }
    if (this.painted) return;
    this.painted = true;
    void kurtPicture().then(night).then((c) => {
      if (this.done || this.pic) return;
      const [out, g] = sheetOf(1200, Math.round(1200 / frame.ratio));
      g.imageSmoothingQuality = 'high';
      const high = c.width / frame.ratio;
      g.drawImage(c, 0, (c.height - high) * 0.3, c.width, high, 0, 0, out.width, out.height);
      frame.show(out);
    }).catch((err) => console.error(err));
  }

  // ── every frame ──

  private depth(amount: number, focus = 60, range = 26): void {
    const { dof } = this.view.pipe;
    dof.amount = amount;
    dof.focus = focus;
    dof.range = range;
  }

  protected move(dt: number): void {
    const { den, sweep, show, view } = this;
    den.clock.time = newYear.now();
    sweep.update(dt);
    den.update(dt, this.free || this.time ? show.kurt.mouth : 0, show.kurt.speaking);
    if (!dt) return;
    this.sign();
    this.hung += dt;
    if (this.hung > 14) this.picture();
    if (this.free) this.film(dt);
    this.breathe(dt);
    // the cloud hangs on to his head
    if (this.dream.open) {
      const p = view.project(den.face);
      this.dream.aim(p.x, p.y - 60);
    }
    sweep.tags(dt);

    if (!this.free) return;
    if (this.late && newYear.left < (AGAIN[this.alarms] ?? 0)) {
      while (newYear.left < (AGAIN[this.alarms] ?? 0)) this.alarms++;
      this.call(MAGI.late[0]);
    } else if (this.until !== null && Date.now() >= this.until && !this.called) {
      this.called = true;
      this.call(show.wand.line(MAGI.call));
    }
  }

  /** He snores. Not all the time: somebody may want to talk. */
  private breathe(dt: number): void {
    const { den } = this;
    this.snored -= dt;
    if (this.snored > 0 || den.sleep < 0.9 || den.kurt.breath > 0.06 || this.show.kurt.speaking) return;
    this.snored = 9 + Math.random() * 9;
    this.sound('snore', { vol: this.idle > 90 ? 0.1 : 0.2 });
  }

  /** Who has the camera: those who play, or somebody who has all evening. */
  private film(dt: number): void {
    const { sweep, lens, view, layer } = this;
    const playing = sweep.active;
    if (playing !== this.playing) {
      this.playing = playing;
      if (this.walk) lens.cut(playing ? SHOTS.play : SHOTS.cosy);
      else lens.go(playing ? SHOTS.play : SHOTS.cosy, 2);
      this.walk = 0;
      this.depth(0);
      view.fx.dark = 0;
    }
    this.idle = playing ? 0 : this.idle + dt;
    // nobody plays: then it needn't be drawn so often (the computer has a long night ahead of it)
    view.fps = this.idle > 45 ? 30 : 0;
    if (!playing) {
      if (this.walk > 0) {
        this.walk -= dt;
        // a short dip to black in and out
        view.fx.dark = Math.max(0, 1 - this.walk / 0.35, 1 - (WALK - this.walk) / 0.35);
        if (this.walk <= 0) {
          this.walk = 0;
          this.idle = Math.min(this.idle, 1000);
          this.depth(0);
          lens.cut(SHOTS.cosy);
          view.fx.dark = 0;
          this.walks++;
        }
      } else if (this.idle > 30 && (this.idle - 30) % REST > REST - 1 && !this.dream.open && !this.called) this.stroll();
    }
    const out = this.walk > 0;
    layer.classList.toggle('walk', out);
    layer.classList.toggle('play', playing);
    // (what he mumbles stands beside his head, not in the way of the vacuum cleaners)
    this.show.wand.dom.classList.toggle('pa-high', playing);
    this.help.classList.toggle('on', !out && !playing && this.show.input.connectedCount() > 0);
    const { counts, stars } = sweep;
    if (playing) {
      const side = (t: 'kids' | 'adults') => `<div style="--c:${CONFIG.teams[t].color}"><s>${'⭐'.repeat(Math.min(5, stars[t]))}</s><b>${counts[t]}</b></div>`;
      const html = side('kids') + side('adults');
      if (this.score.dataset.html !== html) {
        this.score.dataset.html = html;
        this.score.innerHTML = html;
      }
    }
  }

  /** Off for a little walk round the room. */
  private stroll(): void {
    const { lens, sweep } = this;
    const c = sweep.catAt;
    const go = (a: Shot, b: Shot, blur: number, focus: THREE.Vector3) => {
      lens.cut(a, b, WALK + 0.5, ease.linear);
      this.depth(blur, a.pos.distanceTo(focus), a.pos.distanceTo(focus) * 0.32);
    };
    this.walk = WALK;
    const cat = new THREE.Vector3(c.x, 4, c.z);
    // (from whichever side her nose is on)
    const nose = new THREE.Vector3(Math.sin(c.a), 0, Math.cos(c.a));
    const side = new THREE.Vector3(nose.z, 0, -nose.x);
    const by = (n: number, r: number, y: number): Shot => ({ pos: cat.clone().addScaledVector(nose, n).addScaledVector(side, r).setY(y), look: cat.clone().setY(4.4), fov: 30 });
    switch (this.walks % 5) {
      case 0:
        go(shot([-16, 39, 36], [43, 37, -24], 25), shot([-6, 38, 28], [44, 38, -24], 23), 0.6, new THREE.Vector3(44, 37, -24));
        break;
      case 1:
        go(by(33, -13, 11), by(28, 11, 8), 0.75, cat);
        break;
      case 2:
        go(shot([22, 52, 34], [86, 66, 8], 44), shot([30, 57, 24], [87, 67, 10], 40), 0, new THREE.Vector3(86, 66, 8));
        break;
      case 3: {
        // close behind one of the robots, through all the confetti
        const v = sweep.vacs[this.walks % 4];
        this.depth(0.5, 24, 18);
        const want = () => sweep.clear(v.x - Math.sin(v.a) * 21, v.z - Math.cos(v.a) * 21, 5);
        lens.cut({ pos: new THREE.Vector3(want().x, 12, want().z), look: new THREE.Vector3(v.x, 5, v.z), fov: 46 });
        lens.follow((o) => {
          const p = want();
          o.pos.set(p.x, 12, p.z);
          o.look.set(v.x + Math.sin(v.a) * 9, 4, v.z + Math.cos(v.a) * 9);
          o.fov = 46;
        }, 1.6);
        break;
      }
      default:
        go(shot([44, 34, -46], [31, 43, -96], 50), shot([38, 36, -50], [31, 46, -96], 46), 0, new THREE.Vector3(31, 44, -96));
    }
  }

  protected override tidy(): void {
    const { show } = this;
    show.input.perTeam = this.was.perTeam;
    show.kurt.voice = this.was.voice;
    show.wand.dom.classList.remove('pa-high');
    if (this.sweep) this.sweep.stop();
    super.tidy();
  }
}

/** A break before Kurt has turned up: the dullest one there is. */
export class DullPause extends TvAct {
  readonly title = '⏸️ Pause';
  override readonly atOnce = true;

  protected async script(): Promise<void> {
    this.layer.innerHTML = `<div class="pa-dull"><h1>${esc(T.pauseDull[0])}</h1><ul>${T.pauseDull.slice(1).map((l) => `<li>${esc(l)}</li>`).join('')}</ul></div>`;
    this.show.current?.root.classList.add('pa-under');
    await this.s.pause(1e9);
  }
  override onNext(): boolean {
    return false;
  }
  protected override tidy(): void {
    this.show.current?.root.classList.remove('pa-under');
    super.tidy();
  }
}
