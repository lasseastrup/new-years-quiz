import '../styles/lake.css';
import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { VITSER } from '../content/magi.ts';
import { MIDNAT as M, NYTAAR_TEKST as T, TOENDER } from '../content/nytaar.ts';
import { DEFAULT_INTENSITY, type SfxName } from '../engine/audio.ts';
import { pictureDots } from '../engine/fire/pictures.ts';
import type { PadEvent } from '../engine/input.ts';
import { newYear } from '../engine/newyear.ts';
import { Scene } from '../engine/scene.ts';
import { Script } from '../engine/script.ts';
import { allMembers, TEAM_IDS } from '../engine/state.ts';
import { clamp, ease as E, el, esc, lerp, pick, rand, shuffle } from '../engine/util.ts';
import { rehearse } from '../games/final/rehearse.ts';
import { Particles } from '../games/race/fx.ts';
import { shot, type Shot } from '../games/worlds/kit.ts';
import { medal } from '../magi/act-sky.ts';
import type { HostPhoto } from '../magi/photos.ts';
import { breathe, kurtPicture, namesOf, sheetOf } from '../magi/print.ts';
import type { PhotoUse, SceneHostInfo } from '../remote/protocol.ts';
import type { SayOpts } from '../ui/kurt.ts';
import { CONFETTI } from './gala/hall.ts';
import { Lens } from './gala/lens.ts';
import { print } from './gala/snaps.ts';
import { Keepsakes } from './keepsakes.ts';
import { Barrels } from './lake/barrels.ts';
import { Chairs, ICE } from './lake/chairs.ts';
import { Digits, HERE, TALL_AS } from './lake/digits.ts';
import { BEAT, type Face, FireworkShow, NORTHERN, STROKE } from './lake/firework-show.ts';
import { bannerFonts, portrait } from './lake/hang.ts';
import { LAMPS } from './lake/lake.ts';
import { Lanterns } from './lake/lanterns.ts';
import type { Mum } from './lake/mum.ts';
import { FinnWalk, KedeWalk, PressWalk } from './lake/parade.ts';
import { leavePlace, type Place, takePlace } from './lake/place.ts';
import { FAR, Shooters, type Shot as Rocket } from './lake/rockets.ts';
import { Fountain, Tourist } from './lake/wonders.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  MIDNIGHT. The only thing in the whole evening that waits for nobody. So
//  nothing in here is timed by the show: everything looks at the clock
//  (engine/newyear.ts), every single frame, and does what belongs to that second.
//
//    · waiting     everybody lets off rockets, and fills seven barrels with powder
//    · 62 seconds  up on the chairs · 33: the tower's bells play
//    · 10          numbers of gold, as tall as houses, fall from the sky
//    · 0           down from the chairs, in slow motion
//    · + 15        twelve strokes, and a clock made of fire
//    · + 90        the big show (scenes/lake/firework-show.ts)
//    · then        all the pictures of the evening fly away as lanterns
//
//  The numbers that count on the screen don't need any of the 3D: whatever goes
//  wrong with the lake, the family knows when to jump.
//
//  S rehearses it: midnight in 15 seconds. (Also: ?midnight=90)
// ─────────────────────────────────────────────────────────────────────────────

type Phase = 'wait' | 'chairs' | 'ten' | 'zero' | 'show' | 'party';
const ORDER: readonly Phase[] = ['wait', 'chairs', 'ten', 'zero', 'show', 'party'];
/** Seconds left when everybody must get up on the chairs, and when the numbers start to fall. */
const UP = 62;
const TEN = 10.6;
/** From now on nothing may stop the show. */
const SERIOUS = 66;
/** So many seconds before the real midnight there's no time left for a rehearsal. */
const REHEARSAL = 150;

const WAIT: [Shot, Shot] = [shot([-2.6, 3.1, 24.5], [-0.6, 14.2, -40], 50), shot([2.8, 3.5, 23], [0.9, 15.2, -40], 50)];
const ROW: [Shot, Shot] = [shot([-5.5, 2.4, 6.6], [2.2, 4.4, -12], 48), shot([1.5, 2.9, 9.6], [0.2, 5.6, -14], 47)];
/** Along everybody's faces, one after the other. */
const FACES: [Shot, Shot] = [shot([8.4, 3.3, 1.4], [8.9, 3.5, -5.4], 40), shot([-8.4, 3.2, 1.4], [-8.9, 3.4, -5.4], 40)];
/** Somebody has landed badly. */
const OUCH: [Shot, Shot] = [shot([8.6, 1.25, 6.3], [10.6, 1.5, -0.2], 40), shot([9.1, 1.2, 5.6], [10.7, 1.5, -0.2], 38)];
const COUNT: [Shot, Shot] = [shot([1.6, 7.3, 14.6], [-1.1, 8.0, -16], 48), shot([0.6, 5.6, 11.8], [-1.2, 8.3, -16], 47)];
const LEAP: [Shot, Shot] = [shot([0.7, 0.9, 7.6], [-0.7, 6.7, -11], 60), shot([0.2, 1.0, 8.3], [-0.6, 7.9, -12], 60)];
/** From here one sees the big show: everybody's back, the tower, and the whole sky. */
const SEAT: Shot = shot([0, 2.6, 17], [0, 21, -40], 55);
const SEAT2: Shot = shot([0.9, 2.9, 18], [0.35, 21.6, -40], 55);
const HOME: [Shot, Shot] = [shot([-1.6, 2.4, 15.5], [1, 15.5, -40], 52), shot([1.6, 3.1, 17.5], [0.4, 17.5, -40], 53)];

/** The melody before the hour strikes (it's older than all of us): which bell, and how many beats it rings. */
const [FI, EE, DE, LA] = [1.888, 1.682, 1.498, 1.122];
const CHIME = [[DE, FI, EE, LA], [DE, EE, FI, DE], [FI, DE, EE, LA], [LA, EE, FI, DE]];

/** After midnight the moon is behind us: fire needs a dark sky. */
const MOON_AWAY = new THREE.Vector3(-560, 430, 900);
/** Here the photographer gets the best pictures. */
const PRESS = { x: 14.2, z: -0.4, turn: -1.15 };
/** The way round everybody, for a robot with a cake: how wide it is, and where on it he parks (in radians). */
const ROUND = { x: 17, z: 8.5, mid: -4, home: 1.95 };
/** Where Kedezilla's mother stands to see it all: not in front of the fireworks, and not in front of the moon. */
const MUM = { a: 0.76, r: 118 };

const v = new THREE.Vector3();
const two = (n: number) => String(n).padStart(2, '0');
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

/** A photograph, ready to be shot into the sky. (It needs more fire than a drawing, or one can't see who it is.) */
const fiery = (photo: HostPhoto): HTMLCanvasElement => {
  const pic = medal(photo);
  pictureDots(pic, 10500, 1.75);
  return pic;
};

/** Something Kurt says. Two lines = a riddle, and then the answer. */
type Line = string | [string, string];

/** The host has asked for a rehearsal: so many seconds. */
let again: number | null = null;
/** ?midnight= counts once. */
let asked = false;

export class Midnight extends Scene {
  override mode: 'off' | 'world' = 'off';
  override level = 5;
  override showScores = false;

  private phase: Phase = 'wait';
  private script = new Script();
  /** What Kurt says has its own: it goes on when the pictures change. */
  private readonly voice = new Script();
  private speech: { line: Line; until: number; then?: () => void }[] = [];
  private jokes: Line[] = [];
  private quiet = 0;

  private place: Place | null = null;
  private chairs!: Chairs;
  private digits!: Digits;
  private barrels!: Barrels;
  private fountain!: Fountain;
  private tourist!: Tourist;
  private lanterns!: Lanterns;
  private shooters!: Shooters;
  private fire!: FireworkShow;
  private press!: PressWalk;
  private finn!: FinnWalk;
  private kede: KedeWalk | null = null;
  private mum: Mum | null = null;
  private lens!: Lens;
  private keep!: Keepsakes;
  private dust!: Particles;
  private gold!: Particles;
  private bits!: Particles;
  private confetti!: Particles;
  private photos: HTMLCanvasElement[] = [];
  private built = false;
  /** The clock was already past twelve when we got here. */
  private late = false;

  /** How far they've got with the powder: whole barrels, and the one they're filling. */
  private full = 0;
  private powder = 0;
  private need = 20;
  private told = new Set<string>();
  /** Scene time at midnight. */
  private t0: number | null = null;
  /** How fast things fall. */
  private slow = 1;
  private t = 0;
  private was = Infinity;
  private flashK = 0;
  private kurtJump: number | null = null;
  /** How much the lamps dance. */
  private party = 0;
  private ring = -1;

  private dark!: HTMLElement;
  private panel!: HTMLElement;
  private flaps: HTMLElement[] = [];
  private shownTime = '';
  /** The clock at the top keeps out of the way until then. */
  private shy = 0;
  private lastSec = -1;
  private nowEl!: HTMLElement;
  private bigEl!: HTMLElement;
  private gauge!: HTMLElement;
  private help!: HTMLElement;
  private white!: HTMLElement;
  private plainEl!: HTMLElement;
  private plainDone = false;

  // ───────────────────────────── in and out ─────────────────────────────

  override enter(): void {
    const { show } = this;
    const param = asked ? null : new URLSearchParams(location.search).get('midnight');
    asked = true;
    const secs = again ?? (param ? Number(param) : NaN);
    again = null;
    if (Number.isFinite(secs) && secs > 0) newYear.rehearse(secs);
    const { left } = newYear;
    if (left <= 0) {
      if (show.state.get('midnight.done', false)) this.phase = 'party';
      else this.late = true;
    }
    show.input.perTeam = 2;
    show.kurt.setLook('none');
    this.lens = new Lens(this.world.camera);
    this.lens.sway = 0.05;

    this.dark = this.html('ny-dark');
    this.panel = this.html('ny-panel', `<div class="ny-title">${esc(T.count)}</div><div class="ny-time"></div><div class="ny-now"></div>`);
    this.nowEl = this.panel.querySelector('.ny-now')!;
    this.gauge = this.html('ny-powder', `<b>${esc(T.powder)}</b>${TOENDER.map((t) => `<i><s></s><u>${t.icon}</u></i>`).join('')}`);
    this.help = this.html('ny-help');
    this.shooters = new Shooters(show, this.root, (x, y, far, out) => show.stage.reach(x, y, this.world.camera, far, out));
    this.shooters.beat = (s) => this.untilBeat(s);
    this.shooters.onShot = (s) => this.shot(s);
    this.bigEl = this.html('ny-big');
    this.plainEl = this.html('ny-plain');
    this.keep = new Keepsakes(show, this.html('cr-keep'));
    this.white = this.html('cr-flash');
    if (this.trying) this.html('ny-rehearsal', `<b>${esc(T.rehearsal)}</b>`);
    this.panel.classList.toggle('hidden', this.phase === 'party' || this.late);
    this.clockFace(left);
    // (it's remembered from the test run: nobody should find out when the bells ring too soon)
    if (newYear.shift && !newYear.rehearsal && left > 15) this.tellShift(7000);
    if (left < UP) show.audio.setMusic(null, 0.5);

    void this.voice.run(() => this.talking());
    void this.build().catch((e) => {
      console.error('Søen kunne ikke bygges. Nedtællingen kører videre uden.', e);
      this.dark.classList.add('plain');
    });
  }

  override exit(): void {
    const { show } = this;
    this.script.stop();
    this.voice.stop();
    if (again === null) newYear.rehearse(null);
    if (this.fire) this.fire.stop();
    if (this.place) leavePlace(this.place);
    this.chairs?.dispose();
    this.lanterns?.dispose();
    this.kede?.dispose();
    const kurt = show.kurt3d;
    kurt.puppet(null);
    kurt.thrust = 1;
    show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    LAMPS.uLampOn.value = LAMPS.uLampK.value = 1;
    this.world.autoFireworks = 0.25;
    this.world.camera.fov = 50;
    this.world.camera.updateProjectionMatrix();
  }

  private async breathe(): Promise<boolean> {
    await breathe();
    await breathe();
    return this.alive;
  }

  private async build(): Promise<void> {
    const { show, world } = this;
    await this.breathe();
    if (!this.alive) return;
    world.spectacle.clear();
    world.autoFireworks = 0;
    const place = (this.place = takePlace(show));
    place.clock = () => newYear.now();
    LAMPS.uLampOn.value = LAMPS.uLampK.value = 1;
    // (a darker sky than in the credits: tonight it's for rockets)
    world.pipe.rays.strength = 0.13;
    world.sky.material.uniforms.uAurora.value = NORTHERN;
    const mats = place.lake.mats;
    const { tower } = place;
    if (this.phase === 'party') tower.year(CONFIG.nextYear);
    else tower.year(CONFIG.year);
    if (!(await this.breathe())) return;
    const kurt = show.kurt3d;
    kurt.reset();
    kurt.root.visible = true;
    this.chairs = new Chairs(show, mats);
    for (const g of this.chairs.guests) {
      g.onLand = (at) => this.landed(at);
      g.onStep = () => this.sound('thud', { vol: 0.5, pitch: rand(1, 1.5) });
    }
    if (!(await this.breathe())) return;
    this.digits = new Digits(tower.gold);
    this.digits.onHit = (n, was) => this.hit(n, was);
    await this.digits.build(async () => void (await this.breathe()));
    if (!this.alive) return;
    const met = !!show.state.get('boss.done', false);
    this.press = new PressWalk(mats, 0);
    this.finn = new FinnWalk(mats, 0);
    const early = newYear.left > UP + 8;
    this.stands(this.press, early ? 20.4 : PRESS.x, early ? -4.4 : PRESS.z, -1.15);
    this.stands(this.finn, 0, 0, 0);
    this.round(0);
    if (met) {
      this.kede = new KedeWalk(world.content, mats, 0);
      this.stands(this.kede, -13.4, -4.4, 0.55);
    }
    if (!(await this.breathe())) return;
    this.barrels = new Barrels(mats);
    this.barrels.onLand = () => {
      this.sound('thud', { vol: 0.9, pitch: 0.7 });
      this.lens.shake(0.12);
    };
    this.fountain = new Fountain();
    this.tourist = new Tourist(tower.gold);
    this.lanterns = new Lanterns(show.stage.hasWorld ? 170 : 0);
    if (!(await this.breathe())) return;
    // (she's only here if she stayed after the credits)
    if (place.mum?.root.visible || show.state.get('mum', false)) {
      const mum = (this.mum = place.mother());
      mum.root.visible = true;
      mum.stand(MUM.a, MUM.r);
      mum.light.value = 0.4;
      mum.party(1);
      mum.pose();
      mum.kede.face.set('happy');
      mum.eyes.set(0, 20, -60);
      if (!(await this.breathe())) return;
    }
    this.dust = new Particles(420, 'soft', 0.5, 220);
    this.gold = new Particles(620, 'confetti', 1, 34);
    this.gold.floor = ICE + 0.02;
    this.bits = new Particles(900, 'glow', 1, 26);
    this.confetti = new Particles(1300, 'confetti', 1, 26);
    this.confetti.vivid(true);
    this.confetti.floor = ICE + 0.02;
    for (const o of [this.chairs.root, this.digits.root, this.press.bird.root, ...this.finn.parts, this.barrels.root, this.fountain.root, this.tourist.root, this.lanterns.root, this.dust.points, this.gold.points, this.bits.points, this.confetti.points]) this.add3D(o);

    const faces = await this.faces();
    if (!this.alive) return;
    this.fire = new FireworkShow({
      show, place, barrels: this.barrels, fountain: this.fountain, tourist: this.tourist, seat: SEAT, faces, kurt: await this.kurtsFace(), photos: this.photos,
      look: (at, size) => {
        this.chairs.look(at, Math.min(1, 0.25 + size * 0.14), 1.6);
        this.lens.shake(Math.min(0.5, size * 0.045));
      },
      sound: (name, vol = 1, pitch = 1) => this.sound(name, { vol, pitch }),
    });
    await this.fire.prepare(async () => void (await this.breathe()));
    if (!this.alive) return;
    for (const p of show.wand.photos.list.filter((p) => p.sky || p.seen).sort((a, b) => Number(!!b.sky) - Number(!!a.sky)).slice(0, 3)) {
      this.photos.push(fiery(p));
      if (!(await this.breathe())) return;
    }
    this.full = newYear.rehearsal ? 0 : Math.min(TOENDER.length, show.state.get('midnight.barrels', 0));
    for (let i = 0; i < this.full; i++) this.barrels.put(i);
    this.fill();

    place.thrift(this.chairs.root, this.press.bird.root, ...this.finn.parts, this.barrels.root, kurt.root, ...(this.kede ? [this.kede.little.root] : []));

    // everything once behind the curtain, or the first number would arrive too late
    tower.prepare(CONFIG.nextYear);
    this.lens.cut(COUNT[0]);
    this.lens.update(0);
    this.beings(0);
    await show.stage.prepare(world.scene, world.camera);
    if (!this.alive) return;
    rehearse(show.stage.renderer, world.scene, world.content, world.camera);
    this.lens.cut(...WAIT, 40, E.inOutSine);
    this.lens.update(0);
    world.update(1 / 60);
    if (this.late) newYear.rehearse(27);
    this.built = true;
    this.mode = 'world';
    show.stage.setMode('world');
    this.dark.classList.add('gone');
    if (this.phase === 'party') this.begin('party');
    else if (this.plainDone) this.begin('show');
    else this.follow(newYear.left);
    if (this.script === this.nothing) this.begin('wait');
    void this.pictures().catch((e) => console.warn('Billederne kunne ikke hentes', e));
  }
  private readonly nothing = this.script;

  /** Everybody's face, for the sky. */
  private async faces(): Promise<Face[]> {
    const { photos } = this.show;
    const out: Face[] = [];
    for (const m of allMembers()) {
      const pic = photos.photo(m, { crop: 'bust', size: 420, turn: m.team === 'kids' ? 0.22 : -0.22, mood: 'happy' });
      out.push({ team: m.team, name: m.name, pic });
      this.shooters.face(m.team, pic);
      if (!(await this.breathe())) return out;
    }
    return out;
  }
  private async kurtsFace(): Promise<HTMLCanvasElement | null> {
    try {
      const img = await kurtPicture();
      const [c, g] = sheetOf(440, 520);
      g.drawImage(img, 0, 0, 440, 520);
      return c;
    } catch (e) {
      console.warn(e);
      return null;
    }
  }
  /** What flies away in the end: the evening's best pictures. (There's plenty of time.) */
  private async pictures(): Promise<void> {
    const { album, stage } = this.show;
    await album.ready;
    for (const s of album.best(26)) {
      await this.voice.pause(0.4);
      if (!this.alive) return;
      const c = await print(album, s, 640);
      if (c) this.lanterns.add(c);
    }
    await bannerFonts();
    for (let i = 0; this.lanterns.count < 7; i++) {
      this.lanterns.add(portrait(this.show, i));
      await this.voice.pause(0.4);
      if (!this.alive) return;
    }
    this.lanterns.ready(stage.renderer);
  }

  private stands(w: PressWalk | FinnWalk | KedeWalk, x: number, z: number, turn: number): void {
    w.p.set(x, ICE, z);
    w.turn = turn;
    w.there = true;
  }

  // ───────────────────────────── the clock decides ─────────────────────────────

  private begin(p: Phase): void {
    this.phase = p;
    this.script.stop();
    this.script = new Script();
    const what: Record<Phase, () => Promise<void>> = {
      wait: () => this.waiting(), chairs: () => this.climbing(), ten: () => this.counting(), zero: () => this.midnight(), show: () => this.fireworks(), party: () => this.afterwards(),
    };
    void this.script.run(what[p]);
  }
  /** Is it time for something else? */
  private follow(left: number): void {
    const i = ORDER.indexOf(this.phase);
    if (i > 2) return;
    const want = left <= 0 ? 3 : left <= TEN ? 2 : left <= UP ? 1 : 0;
    // (the host has moved the clock a second or two: that's no reason to climb down again)
    if (want > i || (want < i && left > UP + 5)) this.begin(ORDER[want]);
  }
  private until(left: number): Promise<void> {
    return this.script.pause(9999, () => newYear.left <= left);
  }
  /** How long there is until the first beat that's at least `s` away. */
  private untilBeat(s: number): number {
    const b = this.show.audio.beats();
    if (b === null) return s;
    const at = Math.ceil((b * BEAT + s) / BEAT) * BEAT;
    return at - b * BEAT;
  }

  override get urgent(): boolean {
    if (this.phase === 'party') return false;
    return this.phase !== 'wait' || newYear.left < SERIOUS;
  }

  /** The numbers at the top, and what one hears every second. */
  private clockFace(left: number): void {
    const s = Math.max(0, Math.ceil(left));
    if (s === this.lastSec) return;
    this.lastSec = s;
    const d = newYear.now();
    this.nowEl.textContent = `${T.now} ${two(d.getHours())}.${two(d.getMinutes())}.${two(d.getSeconds())}`;
    if (ORDER.indexOf(this.phase) > 2 || this.late !== newYear.rehearsal && this.late) return;
    const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
    const text = h ? `${h}:${two(m)}:${two(s % 60)}` : `${two(m)}:${two(s % 60)}`;
    const box = this.panel.querySelector('.ny-time')!;
    if (text.length !== this.shownTime.length) {
      box.innerHTML = '';
      this.flaps = [...text].map((ch) => box.appendChild(el('span', ch === ':' ? 'dot' : 'flap', `<b>${ch}</b>`)));
    } else [...text].forEach((ch, i) => {
      if (ch === this.shownTime[i]) return;
      this.flaps[i].innerHTML = `<b>${ch}</b>`;
    });
    this.shownTime = text;
    this.panel.classList.toggle('soon', s <= UP);
    this.panel.classList.toggle('away', this.built && s <= 10);
    if (s <= 60 && s > 10 && left > 0) this.sound('tick', { vol: s > 34 || s < 13 ? 0.5 : 0.16, pitch: s % 2 ? 1 : 0.9 });
  }

  /** The countdown when there's no lake (yet): plain numbers. */
  private plain(left: number): void {
    if (this.late) return;
    const n = left > 0 && left <= 10 ? Math.ceil(left) : 0;
    const text = n ? String(n) : left <= 0 && left > -5 ? T.happy : '';
    if (this.plainEl.textContent !== text) {
      this.plainEl.innerHTML = text ? `<b class="${n ? '' : 'word'}">${esc(text)}</b>` : '';
      if (n) this.sound('beep', { vol: 0.9, pitch: n <= 3 ? 1.5 : 1 });
    }
    if (left > 0 || this.plainDone || this.phase === 'party') return;
    this.plainDone = true;
    this.done();
    this.flash(1);
    for (let i = 0; i < 12; i++) this.sound('bell', { vol: 0.9, pitch: 0.749, delay: i * STROKE });
    this.sound('cheer');
    for (const x of [300, 960, 1620]) this.show.stage.fx.confetti(x, 240, 220);
    this.show.audio.setMusic('slag', 0);
    void this.show.kurt.say(LINES.midnightGo, { look: 'none' });
  }

  /** From now on it has been. */
  private done(): void {
    if (this.trying) return;
    this.show.state.set('midnight.done', true);
  }

  // ───────────────────────────── what Kurt says ─────────────────────────────

  sound(name: SfxName, o: { vol?: number; pitch?: number; delay?: number } = {}): void {
    this.show.audio.play(name, o);
  }
  /** When there's room for it. If that takes too long, never mind. */
  private tell(line: Line, within = 12, then?: () => void): void {
    this.speech.push({ line, until: this.time + within, then });
  }
  /** At once. */
  private now(line: string, o: SayOpts = {}): void {
    this.speech = [];
    this.quiet = 0;
    void this.show.kurt.say(line, { look: 'none', ...o }).then(() => this.alive && this.show.kurt.hide());
  }
  private async talking(): Promise<void> {
    const { voice, show } = this;
    for (;;) {
      await voice.pause(9999, () => this.speech.length > 0 && !show.kurt.speaking);
      const s = this.speech.shift()!;
      if (this.time > s.until) continue;
      s.then?.();
      const lines = typeof s.line === 'string' ? [s.line] : s.line;
      for (const [i, line] of lines.entries()) {
        // (there are 30 seconds to go: never mind the answer)
        if (i && newYear.left > 0 && newYear.left < UP) break;
        let done = false;
        void show.kurt.say(line, { look: 'none', hold: i < lines.length - 1 ? 1.5 : 0.4 }).then(() => (done = true));
        await voice.pause(60, () => done);
      }
      if (!this.speech.length) show.kurt.hide();
      this.quiet = 0;
      await voice.pause(0.5);
    }
  }
  override next(): boolean {
    const { show } = this;
    if (show.kurt.speaking) {
      show.kurt.skip();
      return true;
    }
    if (this.phase === 'party' && this.trying) {
      // that was the rehearsal: back to the real countdown
      show.goto(show.index);
      return true;
    }
    // the alarm had called them away from something: back to that
    const { back } = this;
    if (back === null || this.phase !== 'party') return this.urgent;
    show.state.set('midnight.back', null);
    show.goto(back);
    return true;
  }
  /** Somebody only wants to see how it will be. (Those who come too late get a midnight of their own: that one counts.) */
  private get trying(): boolean {
    return newYear.rehearsal && !this.late;
  }
  /** The part of the show we were called away from. */
  private get back(): number | null {
    return this.show.state.get<number | null>('midnight.back', null);
  }
  private tellShift(ms: number): void {
    this.show.hud.toast(`🕛 ${esc(T.shifted)} <b>${newYear.shift > 0 ? '+' : ''}${newYear.shift}</b>`, ms, 'midnat');
  }
  override onKey(e: KeyboardEvent): boolean {
    if (this.keep.onKey(e)) return true;
    if ((e.key === '+' || e.key === '-') && !newYear.rehearsal) {
      // (not while the key is held down: that's two minutes in no time)
      if (e.repeat) return true;
      newYear.shift += e.key === '+' ? 1 : -1;
      this.tellShift(2200);
      return true;
    }
    // (with Shift: S on its own is a way to aim for whoever plays on the keyboard, and this shows them the whole thing)
    if (e.code !== 'KeyS' || !e.shiftKey || e.repeat) return false;
    // (not while the real one is almost here)
    if (newYear.near(REHEARSAL)) {
      this.show.hud.whisper(T.tooLate, 3000);
      return true;
    }
    again = 15;
    this.show.goto(this.show.index);
    return true;
  }
  override hostInfo(): SceneHostInfo | null {
    const back = this.phase !== 'party' ? null : this.trying ? T.rehearsalBack : this.back !== null ? this.show.scenes[this.back]?.title : null;
    return { clock: { left: Math.round(newYear.left), shift: newYear.shift, rehearsal: this.trying, back } };
  }

  // ───────────────────────────── · we wait ─────────────────────────────

  private async waiting(): Promise<void> {
    const { script, show, lens, world, shooters } = this;
    const { audio } = show;
    const { left } = newYear;
    this.panel.classList.remove('hidden');
    LAMPS.uLampOn.value = 1;
    audio.setMusic('midnat', 0.8);
    audio.setIntensity(left > 180 ? 0.06 : 0.25, 0);
    world.autoFireworksFlash = 0.15;
    script.aside(async () => {
      for (;;) for (const s of WAIT) {
        lens.go(s, 38, E.inOutSine);
        await script.pause(38);
      }
    });
    lens.cut(...WAIT, 30, E.inOutSine);
    this.gauge.classList.add('on');
    shooters.on = true;
    this.need = this.barrel();
    if (left > 80) this.tell(LINES.midnight1);
    const explain = () => {
      this.help.innerHTML = shooters.help();
      this.help.classList.add('on');
    };
    if (left > 95) this.tell(M.shoot, 40, explain);
    else explain();
    if (left > 120 && this.full < TOENDER.length) this.tell(M.powder, 60, () => this.gauge.classList.add('look'));
    this.jokes = shuffle([...M.wait, ...shuffle([...VITSER]).slice(0, 14)]);
    script.each((dt) => {
      this.quiet += dt;
      const l = newYear.left;
      // the more there is to look forward to, the more goes off over the town
      world.autoFireworks = lerp(0.6, 0.12, clamp((l - 60) / 900));
      if (this.quiet > 46 && l > 100 && !this.speech.length && !show.kurt.speaking) {
        this.quiet = 0;
        const j = this.jokes.shift();
        if (j) this.tell(j);
        this.jokes.push(...(j ? [j] : []));
      }
    });
    // (nobody presses anything: then Kurt lets one off himself now and then)
    script.each((dt) => {
      if (shooters.awake || Math.random() > dt / 9) return;
      const at = show.stage.reach(rand(250, 1670), rand(170, 480), world.camera, FAR);
      const flight = this.untilBeat(1.1);
      world.fireworks.launch({ from: v.set(at.x * 0.5, 0, -80).clone(), to: at, flight, size: rand(1.6, 2.6), loud: 0.4, flash: 0.4 });
      world.fireworks.later(flight, () => this.chairs.look(at, 0.4));
    });
    script.aside(async () => {
      await this.until(181);
      audio.setIntensity(0.22, 3);
      await this.until(121);
      audio.setIntensity(0.33, 3);
    });
    // everybody gets to see all of the show, whether they've pressed or not
    await this.until(72);
    this.rest();
  }
  /** What the clock says, as we pass it. */
  private passing(left: number): void {
    const at = (secs: number) => this.was > secs && left <= secs && this.was !== Infinity;
    if (this.phase !== 'wait') return;
    if (at(600)) this.tell(M.min10, 25);
    if (at(300)) this.tell(M.min5, 25);
    if (at(180)) this.tell(M.min3, 20);
    if (at(120)) this.tell(M.min2, 16);
  }

  /** How many rockets there have to go into the next barrel: there should be time for all seven. */
  private barrel(): number {
    const l = newYear.left - 80;
    const n = Math.max(1, this.shooters.awake);
    return clamp(Math.round((l / Math.max(1, TOENDER.length - this.full)) * 0.34 * (1 + 0.5 * (n - 1))), 8, 46);
  }
  private shot(s: Rocket): void {
    this.quiet = Math.min(this.quiet, 30);
    this.chairs.look(s.at, s.all || s.face ? 1 : 0.35, 1.7);
    if (s.all) {
      this.big(T.together, 1.6);
      this.lens.shake(0.35);
      this.once('together', () => this.tell(M.together, 6));
    }
    if (s.face) this.once('face', () => this.tell(M.face, 6));
    if (this.phase !== 'wait' || this.full >= TOENDER.length) return;
    this.powder += (s.all ? 6 : s.face ? 3 : 1 + s.power * 1.4) / this.need;
    if (this.powder >= 1) {
      this.powder = 0;
      this.another();
      this.need = this.barrel();
    }
    this.fill();
  }
  private once(what: string, fn: () => void): void {
    if (this.told.has(what)) return;
    this.told.add(what);
    fn();
  }

  /** One more barrel is full. */
  private another(quiet = false): void {
    const i = this.full++;
    this.barrels.roll(i);
    this.sound('roll', { vol: 0.7, pitch: 0.7 });
    if (!newYear.rehearsal) this.show.state.set('midnight.barrels', this.full);
    if (quiet) return;
    this.sound('tada', { vol: 0.5 });
    this.tell(TOENDER[i].say, 10);
    this.big(`${TOENDER[i].icon} ${TOENDER[i].name}`, 2, T.filled);
    if (this.full === TOENDER.length) this.tell(M.full, 20);
  }
  private fill(): void {
    this.gauge.querySelectorAll('i').forEach((n, i) => {
      n.classList.toggle('full', i < this.full);
      n.classList.toggle('now', i === this.full);
      (n as HTMLElement).style.setProperty('--k', i < this.full ? '1' : i === this.full ? this.powder.toFixed(3) : '0');
    });
    this.gauge.classList.toggle('done', this.full >= TOENDER.length);
  }
  /** The ones they didn't get round to. */
  private rest(): void {
    const missing = TOENDER.length - this.full;
    if (!missing) return;
    if (this.phase === 'wait') this.tell(M.rolled, 5);
    for (let i = 0; i < missing; i++) window.setTimeout(() => {
      if (!this.alive || this.full >= TOENDER.length) return;
      this.another(true);
      this.powder = 0;
      this.fill();
    }, 160 + i * 330);
  }

  // ───────────────────────────── · up on the chairs ─────────────────────────────

  /** From here on nobody shoots, and everything the phone has done to the picture is over. */
  private serious(): void {
    this.shooters.on = false;
    this.shooters.letGo();
    this.help.classList.remove('on');
    this.gauge.classList.remove('on', 'look');
    this.show.wand.effects.sceneChange();
    this.speech = [];
  }

  private async climbing(): Promise<void> {
    const { script, show, lens, chairs, world } = this;
    const { audio } = show;
    const { left } = newYear;
    this.panel.classList.remove('hidden');
    this.serious();
    if (this.full < TOENDER.length) this.rest();
    world.autoFireworks = 0.1;
    if (this.late) this.now(M.late);
    if (left > 24) {
      this.big(T.chairs, 3.4, T.glass);
      this.sound('hooter', { vol: 0.7 });
    }
    if (left > 38) {
      if (audio.beats() === null) audio.setMusic('midnat', 0.2);
      audio.setIntensity(0.5, 0.5);
      if (left > 50) this.now(M.min1);
    }
    lens.cut(...ROW, Math.max(5, left - 34), E.inOutSine);
    // one after the other, and the last one at last
    chairs.guests.forEach((g, i) => g.climb(0.9 + i * (left > 40 ? 0.62 : 0.2)));
    script.aside(async () => {
      await script.pause(left > 40 ? 2.4 : 0.4);
      this.show.kurt3d.setMood('brave', 3);
      this.kurtUp = 0;
      this.sound('boing', { vol: 0.5 });
    });
    script.each(() => (this.barrels.lit = Math.min(1, this.barrels.lit + 0.01)));
    if (left > 31) {
      // ── the melody everybody knows ──
      await this.until(35.6);
      audio.setMusic(null, 2.2);
      world.autoFireworks = 0;
      await this.until(33.9);
      await this.chime();
    } else audio.setMusic(null, 0.6);
    await this.until(14.7);
    lens.cut(shot([0.4, 3.4, 11.4], [0.2, 4.9, -10], 45), COUNT[0], 4, E.inOutCubic);
    if (newYear.left > 12) this.now(LINES.midnightLast);
  }

  private async chime(): Promise<void> {
    const { script, lens } = this;
    const { tower } = this.place!;
    const { bellsAt: b, dialAt: d } = tower;
    const beat = 0.8;
    // the bells, the hands of the clock – and then everybody who's waiting for them
    const shots: [Shot, Shot, number][] = [
      [shot([b.x - 8, b.y - 4.2, b.z + 17], [b.x, b.y + 0.4, b.z], 36), shot([b.x + 1.5, b.y - 1.6, b.z + 13.5], [b.x, b.y + 0.2, b.z], 34), 10.4],
      [shot([d.x - 4.4, d.y - 3.4, d.z + 11.5], [d.x, d.y, d.z], 38), shot([d.x - 2.2, d.y - 1.4, d.z + 8.2], [d.x, d.y + 0.2, d.z], 38), 4.8],
      [...FACES, 4.6],
    ];
    const cuts = [33.9, 23.6, 18.8];
    script.aside(async () => {
      for (const [i, s] of shots.entries()) {
        await this.until(cuts[i]);
        if (newYear.left > (cuts[i + 1] ?? 15)) lens.cut(s[0], s[1], s[2], i === 2 ? E.linear : E.inOutSine);
        // (so close it would only be a white plate)
        tower.shine.value = i === 1 ? 0.5 : 1;
      }
    });
    // (each line ends on a long note)
    const from = 33.1;
    for (const [i, line] of CHIME.entries()) for (const [j, note] of line.entries()) {
      await this.until(from - (i * 6 + j) * beat);
      if (newYear.left < from - (i * 6 + j) * beat - 0.5) continue;
      this.sound('bell', { vol: 0.62, pitch: note });
      tower.strike(0.55, true);
    }
    await script.pause(0.2);
  }

  // ───────────────────────────── · ten, nine, eight ─────────────────────────────

  private async counting(): Promise<void> {
    const { show, lens, chairs, world } = this;
    this.serious();
    // (from now on the whole room does the talking)
    show.audio.stopVoice();
    show.kurt.hide();
    this.panel.classList.remove('hidden');
    show.audio.setMusic(null, 0.4);
    world.autoFireworks = 0;
    if (this.full < TOENDER.length) this.rest();
    for (const g of chairs.guests) if (g.state === 'wait') g.climb(rand(0, 0.5));
    if (this.kurtUp === null) this.kurtUp = 0;
    lens.cut(...COUNT, 11, E.inOutSine);
    this.barrels.lit = 1;
    await this.until(2.05);
    this.sound('riser', { vol: 0.9 });
  }

  /** A number has landed on the one before it. */
  private hit(n: number, was: THREE.Object3D | null): void {
    const { show, lens, chairs, world, place } = this;
    const k = (10 - n) / 9;
    lens.shake(0.45 + k * 0.4);
    this.sound('stamp', { vol: 1, pitch: 0.75 });
    this.sound('giant', { vol: 0.55 + k * 0.35, pitch: 1.1 });
    this.sound('beep', { vol: 0.5 + k * 0.3, pitch: 0.8 + k * 0.7 });
    if (n <= 3) this.sound('drum', { vol: 0.9, pitch: 0.7 });
    for (const t of TEAM_IDS) show.input.rumble(t, 0.45 + k * 0.5, 0.5, 130 + 60 * k);
    chairs.bump(0.55 + k * 0.5);
    for (const g of chairs.guests) g.fig.mood(pick(['wow', 'happy', 'wow', 'effort'] as const), 0);
    const { state } = place!.lake;
    state.uHit.value.set(HERE.x, HERE.z, 5 + k * 26, 0.35 + k * 1.1);
    // the lamps go out one after another, from the far end
    LAMPS.uLampOn.value = clamp((n - 1) / 9);
    LAMPS.uLampK.value = 0.25 + 0.75 * clamp((n - 1) / 9);
    world.cityLight = 0.12 + 0.88 * clamp((n - 1) / 9);
    place!.tower.itch = 0.1 + k * 0.9;
    // snow is thrown up all round it
    this.dust.emit(v.copy(HERE).setY(0.5), { count: 26, jitter: 5, spread: 9, vel: new THREE.Vector3(0, 3.5, 2), colors: ['#7a8fd0', '#8fa4e0', '#a4b5ea'], size: [1.6, 4.2], life: [0.7, 1.7], gravity: -1.5, drag: 1.7, grow: 1.4 });
    if (was) this.shatter(0.7 + k * 0.3);
  }
  /** What's left of a number: pieces of gold. */
  private shatter(k: number): void {
    for (let i = 0; i < 9; i++) {
      v.set(HERE.x + rand(-3.4, 3.4), rand(1, TALL_AS), HERE.z + 1);
      this.gold.emit(v, { count: Math.round(7 * k), jitter: 1.2, spread: 9, vel: new THREE.Vector3(rand(-3, 3), 7, 10), colors: ['#ffcf5a', '#ffe9a8', '#d98a1f', '#fff6da'], size: [0.2, 0.62], life: [1.4, 3], gravity: -17, drag: 0.5 });
    }
    this.bits.emit(v.set(HERE.x, TALL_AS * 0.5, HERE.z + 1), { count: 44, jitter: 4, spread: 12, vel: new THREE.Vector3(0, 5, 8), colors: ['#ffd98a', '#ffb04a', '#fff3d0'], size: [0.16, 0.5], life: [0.4, 1.1], gravity: -7, drag: 1.5 });
  }

  // ───────────────────────────── · twelve ─────────────────────────────

  private async midnight(): Promise<void> {
    const { script, show, lens, chairs, world, place } = this;
    const { audio } = show;
    const { lake, tower } = place!;
    this.t0 = this.time;
    this.done();
    this.serious();
    this.panel.classList.add('away');
    const at = () => this.time - this.t0!;
    const later = (secs: number) => script.pause(99, () => at() >= secs);

    // ── NOW ──
    lens.cut(...LEAP, 2.6);
    this.flash(1);
    this.big(T.hop, 1.5);
    this.sound('boom', { vol: 1 });
    this.sound('giant', { vol: 1 });
    this.sound('cheer', { vol: 1, delay: 0.08 });
    this.sound('cymbal', { vol: 0.8 });
    for (const t of TEAM_IDS) show.input.rumble(t, 1, 1, 1100);
    audio.setMusic('slag', 0);
    audio.setIntensity(1, 0);
    LAMPS.uLampOn.value = LAMPS.uLampK.value = 1;
    world.cityLight = 1;
    // (nobody sees where it goes: right now everything is white)
    world.setMoon(MOON_AWAY);
    this.party = 1;
    this.ring = 0;
    lake.state.uHit.value.w = 1.9;
    tower.itch = 0;
    tower.year(CONFIG.nextYear);
    for (const g of chairs.guests) {
      if (g.state !== 'up') g.stand();
      g.jump();
    }
    this.kurtJump = 0;
    show.kurt3d.setMood('happy', 20);
    this.press.bird.click();
    this.kede?.little.cheer();
    this.slow = 0.42;
    for (let i = 0; i < 3; i++) this.shatter(1);
    for (const x of [-9, 0, 9]) this.shower(x, 90);
    this.barrels.lit = 0.3;
    script.aside(async () => {
      await script.glide(0.7, (k) => (this.slow = lerp(0.42, 1, k)), E.inQuad, 1.25);
    });
    // (the sky has to be empty: somebody is about to draw a clock on it)
    world.autoFireworks = 0;

    await later(2.15);
    this.now(LINES.midnightGo, { bubble: false });
    this.banner(T.happy, 4.2);
    lens.go(SEAT, 2.9, E.inOutCubic);
    show.stage.fx.confetti(260, 260, 130);
    show.stage.fx.confetti(1660, 260, 130);
    this.mum?.wave(0);
    await later(6.7);
    lens.cut(...OUCH, 3.4, E.inOutSine);
    show.kurt3d.setMood('sad', 3);
    this.now(M.fell);
    await later(9.9);
    this.kurtJump = null;
    show.kurt3d.thrust = 1;
    show.kurt3d.setMood('happy', 20);
    lens.cut(shot([-0.5, 2.5, 16.4], [-0.4, 20.4, -40], 55), SEAT, 6, E.inOutSine);
    // (the first rockets of the show have to be on their way before the bell has finished)
    await later(12 * STROKE - 1.6);
    this.fire.start();
    await later(12 * STROKE - 0.02);
    audio.setMusic('midnat', 0);
    audio.setIntensity(1, 0);
    this.begin('show');
  }

  private async fireworks(): Promise<void> {
    const { script, show, lens, shooters, world } = this;
    if (!this.fire.running) {
      // (we got here some other way)
      show.audio.setMusic('midnat', 0.2);
      show.audio.setIntensity(1, 0);
      this.t0 ??= this.time - 12 * STROKE;
      LAMPS.uLampOn.value = 1;
      world.setMoon(MOON_AWAY);
      this.party = 1;
      for (const g of this.chairs.guests) if (g.state !== 'sky') g.after();
      this.place!.tower.year(CONFIG.nextYear);
      lens.go(SEAT, 1.2);
      this.fire.start();
    }
    this.rest();
    // (everything that goes off is planned, down to the beat: no rockets of the town's own)
    world.autoFireworks = 0;
    shooters.on = true;
    script.aside(async () => {
      await script.pause(4);
      for (;;) for (const s of [SEAT2, SEAT]) {
        lens.go(s, 15, E.inOutSine);
        await script.pause(15);
      }
    });
    await script.pause(200, () => !this.fire.running);
    this.begin('party');
  }

  // ───────────────────────────── · and then ─────────────────────────────

  private async afterwards(): Promise<void> {
    const { script, show, lens, shooters, world, lanterns, chairs } = this;
    const { audio } = show;
    const fresh = this.t0 !== null;
    this.panel.classList.add('hidden');
    if (!fresh) {
      for (const g of chairs.guests) g.after();
      this.t0 = this.time - 99;
      world.setMoon(MOON_AWAY);
      lens.cut(HOME[0]);
      audio.setMusic('midnat', 0.6);
    }
    audio.setIntensity(0.16, 1.5);
    this.fire.stop();
    this.party = 0.35;
    LAMPS.uLampOn.value = 1;
    shooters.on = true;
    world.autoFireworks = 0.7;
    world.autoFireworksFlash = 0.15;
    this.place!.lake.state.uHit.value.w = 0.25;
    if (fresh) {
      await script.pause(2.6);
      this.tell(M.hug, 20);
      for (const g of chairs.guests) g.fig.mood('happy', 0);
      await script.pause(7);
    } else await script.pause(1.2);
    lens.go(HOME[0], 7, E.inOutSine);
    lanterns.release(chairs.guests.map((g) => g.fig.root.position.clone().add(v.set(0.3, 3.4, 0.5))));
    this.sound('whoosh', { vol: 0.4, pitch: 0.6 });
    await script.pause(1.4);
    this.tell(M.lanterns, 20);
    lanterns.go();
    script.aside(async () => {
      await script.pause(8);
      for (;;) for (const s of [HOME[1], HOME[0]]) {
        lens.go(s, 30, E.inOutSine);
        await script.pause(30);
      }
    });
    await script.pause(9);
    const { back } = this;
    if (this.trying) this.html('ny-back', `<b>${esc(T.tried)}</b><span><kbd>Mellemrum</kbd> tilbage til ${esc(T.rehearsalBack)}</span>`);
    else if (back === null) this.keep.offer();
    else this.html('ny-back', `<b>${esc(T.back)}</b><span><kbd>Mellemrum</kbd> ${esc(T.backTo)} ${esc(show.scenes[back]?.title ?? '')}</span>`);
    this.help.innerHTML = shooters.help();
    this.help.classList.add('on');
    await script.pause(34);
    // (there's no good night as long as there's still something to win)
    if (back === null) this.tell(M.night, 30);
    this.help.classList.remove('on');
    // and so on, for as long as anybody's here
    const words = [String(CONFIG.nextYear), ...T.words];
    for (let i = 0; ; i++) {
      await script.pause(rand(9, 14));
      const at = show.stage.reach(rand(420, 860), rand(230, 400), world.camera, 250);
      const flight = this.untilBeat(1.4);
      const from = new THREE.Vector3(at.x * 0.5, 0, -90);
      if (i % 3 === 1) world.fireworks.launch({ from, to: at, flight, text: words[Math.floor(i / 3) % words.length], textScale: 30, hold: 3.2, colors: ['#ffffff', '#ffd98a', '#ff8ad0'] });
      else world.fireworks.launch({ from, to: at, flight, shape: i % 3 ? 'willow' : undefined, size: rand(2.4, 3.4), loud: 0.6 });
    }
  }

  // ───────────────────────────── the controllers and the phone ─────────────────────────────

  override onPad(e: PadEvent): void {
    if (e.team === null || e.btn === 'HOME' || !this.built) return;
    if (e.btn === 'X' || e.btn === 'Y') this.shooters.press(e.team, e.slot, 'A');
    else if (e.btn === 'A' || e.btn === 'B' || e.btn === 'UP' || e.btn === 'DOWN' || e.btn === 'LEFT' || e.btn === 'RIGHT') this.shooters.press(e.team, e.slot, e.btn);
  }

  override onPhoto(photo: HostPhoto, as: PhotoUse): boolean {
    if (!this.built || (as !== 'himmel' && !this.urgent)) return false;
    photo.sky = true;
    void this.send(photo).catch((e) => console.warn('Billedet kom ikke op', e));
    return true;
  }
  /** A picture from the phone, straight up. */
  private async send(photo: HostPhoto): Promise<void> {
    const pic = fiery(photo);
    await breathe();
    if (!this.alive) return;
    // (before the big show it's saved up for it, too)
    if (this.phase !== 'party' && this.photos.length < 3) this.photos.push(pic);
    if (this.phase === 'chairs' || this.phase === 'ten' || this.phase === 'zero') return;
    const { show, world } = this;
    const waiting = this.phase === 'wait';
    const at = show.stage.reach(waiting ? 640 : rand(560, 860), waiting ? 320 : 380, world.camera, 250);
    const flight = this.untilBeat(1.5);
    // (the clock is in the way: they'll manage without it for a moment)
    this.shy = this.time + flight + 5.5;
    world.fireworks.launch({ from: new THREE.Vector3(at.x * 0.5, 0, -90), to: at, flight, picture: pic, height: waiting ? 112 : 128, hold: 4.5, tail: 2.6 });
    const name = namesOf(photo.who);
    if (name) world.fireworks.later(flight + 0.6, () => world.fireworks.burst(at.clone().add(v.set(0, waiting ? -70 : -84, 0)), { text: name.toLocaleUpperCase('da-DK'), textScale: Math.min(20, 190 / name.length), hold: 3.4, calm: true, loud: 0.2, flash: 0.2 }));
    world.fireworks.later(flight, () => {
      this.chairs.look(at, 1, 4);
      this.sound('cheer', { vol: 0.5 });
    });
    if (waiting) this.tell(M.photo, 8);
  }

  // ───────────────────────────── bits and pieces ─────────────────────────────

  private flash(k: number): void {
    this.flashK = Math.max(this.flashK, k);
  }
  /** A word in the middle. */
  private big(text: string, secs: number, small = ''): void {
    // (while we wait, the clock is up there)
    const n = el('div', `ny-word${this.phase === 'wait' ? ' low' : ''}`, `<b>${esc(text).replace(/\n/g, '<br>')}</b>${small ? `<small>${esc(small)}</small>` : ''}`);
    this.bigEl.replaceChildren(n);
    window.setTimeout(() => n.classList.add('out'), secs * 1000);
    window.setTimeout(() => n.remove(), secs * 1000 + 400);
  }
  private banner(text: string, secs: number): void {
    const n = el('div', 'ny-banner', `<b>${esc(text)}</b>`);
    this.root.appendChild(n);
    window.setTimeout(() => n.classList.add('out'), secs * 1000);
    window.setTimeout(() => n.remove(), secs * 1000 + 700);
  }
  private shower(x: number, n: number): void {
    v.set(x, rand(9, 13), rand(-12, -3));
    this.confetti.emit(v, { count: n, jitter: 3.4, spread: 7, vel: new THREE.Vector3(0, 3, 3), colors: [...CONFETTI], size: [0.14, 0.32], life: [3.5, 7], gravity: -3.4, drag: 1.3 });
  }
  private landed(at: THREE.Vector3): void {
    this.sound('thud', { vol: 0.7, pitch: rand(0.8, 1.2) });
    this.lens.shake(0.3);
    this.dust.emit(v.copy(at).setY(0.3), { count: 9, jitter: 0.6, spread: 3.2, vel: new THREE.Vector3(0, 1.6, 0), colors: ['#7a8fd0', '#a4b5ea'], size: [0.7, 1.6], life: [0.5, 1.1], gravity: -1, drag: 2, grow: 1.4 });
  }

  /** Kurt gets up on his pouf (seconds since he started, null = he hasn't), and down from it. */
  private kurtUp: number | null = null;
  private kurtNow(dt: number): void {
    const { kurtAt } = this.chairs;
    const kurt = this.show.kurt3d;
    const up = this.kurtUp;
    const side = v.set(kurtAt.x + 2.3, ICE, kurtAt.z + 1.6);
    const talking = this.show.kurt.speaking;
    const front = this.phase === 'show' || this.phase === 'party' || (this.phase === 'zero' && this.time - this.t0! > 3.4);
    let turn = front && !talking ? Math.PI + 0.25 : -0.42;
    if (this.kurtJump !== null) {
      // he has switched his flame off, to jump like everybody else. That was the plan, anyway
      this.kurtJump += dt * this.slow;
      const T = 0.92;
      const k = clamp(this.kurtJump / T);
      const p = kurt.root.position;
      p.set(kurtAt.x - 1.2 * k, lerp(kurtAt.y, ICE - 0.66, k * k) + 4 * k * (1 - k) * 1.5, kurtAt.z + 4.4 * k);
      kurt.thrust = k < 1 ? 0.15 : 0;
      kurt.puppet(k < 1 ? { armL: [0.5, 2.5, 1.1], armR: [0.5, 2.5, 1.1], lean: 0.05, roll: Math.sin(k * 9) * 0.12, turn: 0, nod: -0.15 } : { armL: [0.35, 0.7, 1], armR: [0.35, 0.7, 1], lean: 0.12, roll: 0.17, turn: 0, nod: 0.12 });
      if (k >= 1 && this.kurtJump - dt * this.slow < T) {
        this.sound('clunk', { vol: 1, pitch: 0.7 });
        this.sound('rattle', { vol: 0.7, delay: 0.1 });
        kurt.setMood('wow', 3);
        this.landed(p);
      }
      if (this.t0 !== null && this.time - this.t0 < 6.6) turn = -0.42;
      kurt.root.rotation.y += Math.atan2(Math.sin(turn - kurt.root.rotation.y), Math.cos(turn - kurt.root.rotation.y)) * damp(3, dt);
      return;
    }
    const p = kurt.root.position;
    if (this.t0 !== null) {
      v.set(kurtAt.x - 1.2, ICE + 0.1, kurtAt.z + 4.4);
      p.lerp(v, damp(2.5, dt));
      kurt.puppet(null);
    } else if (up === null) p.copy(side);
    else {
      this.kurtUp = up + dt;
      const k = clamp(up / 0.9);
      p.lerpVectors(side, kurtAt, E.inOutSine(k));
      p.y += Math.sin(k * Math.PI) * 1.7;
    }
    kurt.root.rotation.y += Math.atan2(Math.sin(turn - kurt.root.rotation.y), Math.cos(turn - kurt.root.rotation.y)) * damp(4, dt);
    kurt.eyeLook.set(front ? 0 : -0.1, talking ? 0 : 0.6);
  }

  /** Finn drives round and round with the cake, as long as there's nothing more important to look at. */
  private finnA = ROUND.home;
  private round(dt: number): number {
    const TAU = Math.PI * 2;
    const free = this.phase === 'party' || (this.phase === 'wait' && newYear.left > UP + 24);
    let step = (free ? 2.4 : 4.2) * dt;
    const a = this.finnA;
    const [dx, dz] = [ROUND.x * Math.cos(a), -ROUND.z * Math.sin(a)];
    step /= Math.hypot(dx, dz);
    if (!free) {
      // (home, but never backwards: he has a trailer)
      const left = (((ROUND.home - a) % TAU) + TAU) % TAU;
      step = left < 0.02 || left > TAU - 0.02 ? 0 : Math.min(step, left);
    }
    this.finnA = a + step;
    this.finn.p.set(ROUND.x * Math.sin(this.finnA), ICE, ROUND.mid + ROUND.z * Math.cos(this.finnA));
    this.finn.turn = Math.atan2(dx, dz);
    return step ? 1 : 0;
  }
  /** The photographer goes where the pictures are. */
  private snapping(dt: number): number {
    const { press } = this;
    const to = v.set(PRESS.x, ICE, PRESS.z).sub(press.p);
    const far = to.length();
    const go = this.phase !== 'wait' && far > 0.02;
    const want = go ? Math.atan2(to.x, to.z) : PRESS.turn;
    press.turn += Math.atan2(Math.sin(want - press.turn), Math.cos(want - press.turn)) * damp(6, dt);
    if (go) press.p.addScaledVector(to, Math.min(1, (1.9 * dt) / far));
    return go ? 1 : 0;
  }

  /** Everybody who moves. */
  private beings(dt: number): void {
    const { show, place, chairs } = this;
    const beat = show.audio.beats() ?? this.t / BEAT;
    chairs.update(dt, this.slow, beat);
    this.kurtNow(dt);
    this.press.update(dt, this.snapping(dt));
    this.finn.update(dt, this.round(dt));
    this.kede?.update(dt, 0, beat);
    if (this.mum) {
      const cheers = this.phase === 'zero' || this.phase === 'show';
      if (cheers) this.mum.wave(this.t);
      else this.mum.pose();
    }
    const { lake } = place!;
    if (this.party > 0) lake.party(this.party, beat);
    if (this.ring >= 0) {
      this.ring += dt;
      lake.state.uWave.value.set(this.ring * 26, Math.max(0, 1.6 * (1 - this.ring / 1.9)));
      if (this.ring > 1.9) this.ring = -1;
    }
    place!.update(dt);
  }

  override update(dt: number): void {
    // the real one is almost here: then nobody rehearses any longer
    if (this.trying && newYear.near(UP + 40)) return this.show.goto(this.show.index);
    const { left } = newYear;
    this.voice.update(dt);
    this.clockFace(left);
    this.flashK *= Math.exp(-dt * 3.6);
    this.white.style.opacity = this.flashK > 0.01 ? this.flashK.toFixed(3) : '0';
    if (!this.built || !this.place) {
      this.plain(left);
      return;
    }
    if (this.plainEl.textContent) this.plainEl.textContent = '';
    this.t += dt;
    this.help.classList.toggle('hush', this.show.kurt.speaking);
    if (this.phase === 'wait') this.panel.classList.toggle('hidden', this.time < this.shy);
    this.passing(left);
    this.was = left;
    this.follow(left);
    this.script.update(dt);
    this.shooters.update(dt);
    const { lens, show, world } = this;
    if (this.phase === 'chairs' || this.phase === 'ten' || this.phase === 'zero') this.digits.update(left, dt);
    if (this.t0 !== null && this.phase !== 'party') {
      const n = this.fire.bell(this.time - this.t0);
      if (n) {
        this.sound('bell', { vol: 1, pitch: 0.749 });
        this.place.tower.strike(1, n === 1);
        lens.shake(0.12);
      }
    }
    lens.update(dt);
    this.beings(dt);
    this.barrels.update(dt);
    this.fountain.update(dt);
    this.tourist.update(dt);
    this.lanterns.update(dt);
    this.fire.update(dt);
    for (const p of [this.dust, this.gold, this.bits, this.confetti]) p.update(p === this.gold || p === this.confetti ? dt * lerp(0.6, 1, this.slow) : dt);
    if (this.phase === 'show' && Math.random() < dt * 1.4) this.shower(rand(-10, 10), 7);
    world.shadow.focus(v.set(0, 0, -6));
    world.shadow.setRange(24);
    const pixels = show.stage.renderer.domElement.height;
    const { fov } = world.camera;
    for (const p of [this.dust, this.gold, this.bits, this.confetti]) p.setScale(pixels, fov);
    this.barrels.setScale(pixels, fov);
    this.fountain.setScale(pixels, fov);
  }
}
