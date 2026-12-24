import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { MAGI, MAGI_TEKST as T } from '../content/magi.ts';
import { enableShadows, SunShadow } from '../engine/gfx/light.ts';
import { studio } from '../engine/gfx/studio.ts';
import { Kurt3D } from '../engine/kurt3d.ts';
import type { Show } from '../engine/show.ts';
import { allMembers, memberKey, type Member } from '../engine/state.ts';
import { clamp, ease, el, esc, lerp, pick, rand, shuffle } from '../engine/util.ts';
import type { Figure } from '../figures/figure.ts';
import { figureOf } from '../figures/portrait.ts';
import { BULBS } from '../games/final/bulbs.ts';
import { shot } from '../games/worlds/kit.ts';
import { CHUTE, D, DOOR, FLOOR, heap, KURT, Machine, REST, STICK, tent, type Post } from './claw-set.ts';
import { breathe } from './print.ts';
import { duckShape } from './throw.ts';
import { SetAct } from './tv-act.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  DRAWING LOTS. "Who's going to fetch more sweets?" It's decided by Kurt's claw
//  machine, which is completely fair: it hovers over everybody, frightens them,
//  comes up with a rubber duck, and at last it takes … whoever the host has
//  chosen on the phone. (If the host hasn't chosen, it really is a draw.)
//
//  On the phone: "tease them a little more", "take them now!", and who's next.
// ─────────────────────────────────────────────────────────────────────────────

/** The plush toys are a little smaller than the people are elsewhere. */
const SIZE = 0.8;
/** From their feet to the top of their heads. */
const TALL = 2.34 * SIZE;
/** From where the cable holds the claw to the top of what's in it. */
const HOLD = 1.12;
/** Where the winner stands. */
const WIN = new THREE.Vector3(2.3, 0.1, 6.3);
/** … and where Kurt comes to congratulate them. */
const BESIDE = new THREE.Vector3(-2.35, 0.25, 4.3);

const SHOTS = {
  sign: shot([-7.5, 4.6, 12.5], [-1.2, 10.4, 2], 42),
  signTo: shot([-3.4, 5.4, 14.5], [-0.4, 9.2, 2], 42),
  all: shot([0.6, 6.6, 21.4], [-0.2, 6.95, 0], 36),
  main: shot([-0.3, 6.5, 14.6], [-0.55, 5.35, 0], 34),
  mainTo: shot([-0.9, 6.4, 13.6], [-0.55, 5.3, 0], 34),
  door: shot([5.6, 1.5, 12.8], [2.7, 1.7, 3.6], 30),
  win: shot([3.6, 1.7, 14.2], [0.9, 2.05, 5], 32),
  winTo: shot([2.7, 1.55, 12.9], [0.95, 1.95, 5], 32),
};

interface Toy {
  m: Member;
  key: string;
  fig: Figure;
  /** Where the feet are, down among the balls. */
  home: THREE.Vector3;
  turn: number;
  at: 'in' | 'held' | 'out';
  /** 0 = up as usual, 1 = right under. */
  duck: number;
  duckTo: number;
  fear: number;
  fearTo: number;
}

/** The spotlight on the winner. */
const LIGHT = 60;

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

export class ClawMachine extends SetAct {
  readonly title = '🕹️ Lodtrækning';
  private machine!: Machine;
  private readonly toys: Toy[] = [];
  private kurt!: Kurt3D;
  private duck!: THREE.Group;
  private spot!: THREE.SpotLight;
  private shadow!: SunShadow;
  /** What hangs in the claw, and how far it is from its origin to its top. */
  private held: { root: THREE.Object3D; top: number } | null = null;
  /** Falling through the machine. */
  private readonly speed = new THREE.Vector3();
  private readonly ask = el('div', 'cl-ask');
  private readonly tag = el('div', 'cl-tag');
  private under: Toy | null = null;
  private who: Toy | null = null;
  /** The host wants more of it (or none at all). */
  private more = 0;
  private now = false;
  private again: string | null = null;
  private operating = true;
  private beat = 0;
  private readonly bulbs = { power: BULBS.uPower.value, party: BULBS.uParty.value };

  constructor(
    show: Show,
    private readonly text: string,
    /** Who it's going to be (null = nobody knows). */
    private readonly rigged: string | null,
    private readonly among: string[],
  ) {
    super(show, 'claw');
    this.ask.textContent = text;
    if (text.length > 40) this.ask.style.fontSize = `${Math.max(46, Math.round(2650 / text.length))}px`;
    this.layer.append(this.tag, this.ask);
  }

  // ── the place ──

  protected async build(): Promise<void> {
    const { scene, view, mats, show, waste } = this;
    const { renderer } = show.stage;
    view.pipe.clearColor.set('#1a0b33');
    view.pipe.setBloom([0.28, 0.5, 1.5]);
    view.pipe.setGrade({ saturation: 1.12, contrast: 0.12, vignette: 0.3 });
    view.exposure = 1.0;
    const room = studio(renderer);
    waste.push(room);
    scene.environment = room.texture;
    scene.environmentIntensity = 0.42;
    scene.add(new THREE.HemisphereLight('#cbb6ff', '#5a2438', 0.75));
    const sun = new THREE.DirectionalLight('#fff0dc', 2.1);
    scene.add(sun, sun.target);
    this.shadow = new SunShadow(sun, new THREE.Vector3(-0.42, 0.8, 0.85), { range: 10.5, softness: 4, strength: 0.8, depth: 50 });
    this.shadow.focus(new THREE.Vector3(0, 4, 2));
    waste.push(this.shadow);
    // the lamp in the machine, one from behind on the tent, and one for whoever it's going to be
    const inside = new THREE.PointLight('#fff2d0', 11, 14, 1.2);
    inside.position.set(0, 7.0, 3.6);
    const back = new THREE.PointLight('#ff7ad0', 105, 40, 1.6);
    back.position.set(0, 9, -8);
    const spot = (this.spot = new THREE.SpotLight('#fff6e0', 0, 40, 0.17, 0.5, 1.2));
    spot.position.set(5, 14, 17);
    spot.target.position.set(WIN.x, 1, WIN.z);
    scene.add(inside, back, spot, spot.target);
    await breathe();

    // (gold and chrome need something bright to reflect)
    const chrome = mats.get('metal') as THREE.MeshStandardMaterial;
    const gold = mats.get('gold') as THREE.MeshStandardMaterial;
    for (const [m, k] of [[chrome, 0.95], [gold, 1.25]] as const) {
      m.envMap = room.texture;
      m.envMapIntensity = k;
    }
    this.machine = new Machine(mats, chrome, this.text);
    await this.machine.build();
    scene.add(this.machine.root, tent(mats));
    await breathe();

    // the family, the parents at the back (they're the ones who stand in the way otherwise)
    const all = allMembers();
    for (const team of ['kids', 'adults'] as const) {
      const row = all.filter((m) => m.team === team);
      for (const [i, m] of row.entries()) {
        const k = row.length > 1 ? i / (row.length - 1) : 0.5;
        const x = team === 'kids' ? lerp(-3.45, 1.7, k) : lerp(-2.55, 2.75, k);
        const z = team === 'kids' ? 0.85 : -1.05;
        const fig = figureOf(show.state, m);
        fig.shadow.visible = false;
        fig.root.scale.setScalar(SIZE);
        const toy: Toy = { m, key: memberKey(m.team, m.index), fig, home: new THREE.Vector3(x, heap(x, z) - (team === 'kids' ? 0.72 : 0.42), z), turn: -x * 0.07, at: 'in', duck: 0, duckTo: 0, fear: 0, fearTo: 0 };
        fig.beatFree = false;
        this.machine.body.add(fig.root);
        this.toys.push(toy);
        await breathe();
      }
    }

    this.duck = new THREE.Group();
    const rubber = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.18 });
    this.duck.add(...duckShape().build(() => rubber));
    this.duck.scale.setScalar(0.6);
    this.duck.position.set(0, FLOOR - 3, 0);
    this.machine.body.add(this.duck);

    const kurt = (this.kurt = new Kurt3D());
    kurt.root.visible = true;
    kurt.root.position.copy(KURT);
    kurt.root.rotation.y = 0.5;
    scene.add(kurt.root);
    enableShadows(scene);
    this.tent();
  }
  /** (the tent only makes the shadows blurry: it's far away) */
  private tent(): void {
    this.scene.traverse((o) => {
      if (o.userData.noShadow) o.castShadow = o.receiveShadow = false;
    });
  }

  // ── what happens ──

  protected async play3D(): Promise<void> {
    const { s, lens, show, toys } = this;
    const pool = toys.filter((t) => this.among.includes(t.key));
    if (!pool.length) pool.push(...toys);
    this.who = toys.find((t) => t.key === this.rigged) ?? pick(pool);
    BULBS.uPower.value = 0;
    lens.sway = 0.07;
    lens.cut(SHOTS.sign, SHOTS.signTo, 4.6, ease.inOutSine);
    await this.enter(T.lotsWord);
    show.audio.setMusic('tivoli', 0.3, true);
    show.audio.setIntensity(0.35, 0);
    this.sound('clunk');
    s.aside(() => s.glide(0.5, (k) => (BULBS.uPower.value = k > 0.3 && k < 0.45 ? 0.1 : k), ease.linear));
    s.aside(() => this.say(show.wand.line(MAGI.lots)));
    await this.rest(1.5);
    lens.go(SHOTS.all, 1.6);
    this.sound('swoosh-up');
    await this.rest(3.4);
    lens.go(SHOTS.main, 1.4);
    await this.rest(1.0);

    let quick = false;
    for (;;) {
      const { who } = this;
      await this.round(who, quick);
      quick = true;
      this.note = 'Skal der trækkes en til?';
      const left = toys.filter((t) => t.at === 'in');
      this.buttons = left.length ? [{ cmd: 'igen', label: '🎲 Helt tilfældig', kind: 'big' }, ...left.map((t) => ({ cmd: `igen:${t.key}`, label: t.m.name }))] : [];
      this.again = null;
      await s.pause(11, () => this.again !== null);
      if (this.again === null || !left.length) return;
      this.who = left.find((t) => t.key === this.again) ?? pick(left);
      await this.back();
    }
  }

  private menu(): void {
    this.note = `🤫 Den ender med at tage ${this.who!.m.name}`;
    this.buttons = [
      { cmd: 'more', label: '😈 Dril dem lidt mere' },
      { cmd: 'now', label: '🎯 Tag den nu!', kind: 'big' },
    ];
  }

  private async round(who: Toy, quick: boolean): Promise<void> {
    const { s, show, toys } = this;
    this.more = 0;
    this.now = false;
    this.menu();
    const others = shuffle(toys.filter((t) => t !== who && t.at === 'in'));
    const next = (() => {
      let i = 0;
      return () => others[i++ % others.length];
    })();
    if (others.length) {
      for (let i = 0; !this.now && i < (quick ? 1 : 2); i++) await this.tease(next());
      if (!quick && !this.now) await this.miss(next());
      if (!quick && !this.now) await this.tease(who, 0.5);
      do {
        if (!this.now) await this.tease(next(), 0.55);
      } while (!this.now && this.more-- > 0);
    }
    this.buttons = [];
    show.audio.setIntensity(0.75, 0.6);
    await this.take(who);
    await this.out(who);
    await s.pause(0.4);
  }

  /** It goes to somebody, comes a little closer, thinks about it … and goes away again. */
  private async tease(t: Toy, secs = 0.75): Promise<void> {
    await this.go(t.home.x, t.home.z);
    if (this.now) return;
    this.point(t);
    t.fearTo = 1;
    t.fig.mood('wow');
    await this.lift(REST - 0.75, 0.3);
    this.sound('ooh', { vol: 0.35, pitch: rand(1, 1.25) });
    await this.s.pause(secs, () => this.now);
    this.point(null);
    t.fearTo = 0;
    t.fig.mood('happy', 3);
    await this.lift(REST, 0.25);
  }

  /** The first time it comes up with the wrong thing. */
  private async miss(t: Toy): Promise<void> {
    const { s, machine, duck, lens, show } = this;
    await this.go(t.home.x, t.home.z);
    this.point(t);
    t.fearTo = 1;
    t.fig.mood('scream');
    this.near(t.home, 0.8);
    this.sound('drumroll', { vol: 0.6 });
    await s.pause(0.75);
    await this.push();
    duck.position.set(t.home.x, heap(t.home.x, t.home.z) - 1.3, t.home.z);
    duck.rotation.set(0, 0.3, 0);
    s.aside(async () => {
      await s.pause(0.2);
      t.duckTo = 1;
      this.sound('plop', { pitch: 0.8 });
    });
    await this.lift(t.home.y + TALL + HOLD - 0.75, 0.5, ease.inQuad);
    await this.shut();
    machine.balls.burst(t.home.x, t.home.z, 10);
    this.point(null);
    this.held = { root: duck, top: 0.78 };
    await s.pause(0.25);
    s.aside(async () => {
      await s.pause(0.45);
      this.sound('quack', { pitch: 0.95 });
      await s.pause(0.35);
      for (const x of this.toys) if (x.at === 'in' && x !== t) x.fig.play('laugh');
      this.sound('laugh', { vol: 0.5 });
      this.kurt.setMood('sad', 2);
    });
    await this.lift(REST - 0.5, 0.9, ease.outBack);
    void s.aside(() => this.say(show.wand.line(MAGI.lotsMiss)));
    await s.pause(0.9);
    // … and there it goes
    this.sound('squeak', { pitch: 0.7 });
    machine.claw.grip = 0.3;
    this.held = null;
    let v = 0;
    let hits = 0;
    // (in front, between two people)
    const to = v1.set(t.home.x + (t.home.x > 0 ? -0.86 : 0.86), 0, 1.85).clone();
    const stop = s.each((dt) => {
      v -= 19 * dt;
      duck.position.y += v * dt;
      const k = 1 - Math.exp(-dt * 3.4);
      duck.position.x += (to.x - duck.position.x) * k;
      duck.position.z += (to.z - duck.position.z) * k;
      duck.rotation.z += (0.22 - duck.rotation.z) * k;
      const ground = heap(duck.position.x, duck.position.z) + 0.42;
      if (duck.position.y > ground || v > 0) return;
      duck.position.y = ground;
      v *= -0.45;
      if (hits++ < 3) this.sound('quack', { pitch: 1.2 + hits * 0.2, vol: 0.5 / hits });
    });
    s.aside(() => s.glide(0.3, (k) => (machine.claw.grip = 0.3 * (1 - k))));
    await s.pause(0.8);
    t.duckTo = t.fearTo = 0;
    t.fig.mood('happy', 4);
    this.sound('boing', { pitch: 1.3, vol: 0.5 });
    lens.go(SHOTS.mainTo, 1.2);
    await s.pause(0.8);
    stop();
    for (const x of this.toys) x.fig.play(null);
    await this.lift(REST, 0.3);
  }

  /** This time it's real. */
  private async take(t: Toy): Promise<void> {
    const { s, machine, lens } = this;
    await this.go(t.home.x, t.home.z);
    this.point(t);
    t.fearTo = 1;
    t.fig.mood('scream');
    this.near(t.home, 1.1);
    this.sound('drumroll');
    await this.lift(REST - 0.5, 0.9, ease.inOutSine);
    await s.pause(0.35);
    await this.push();
    await this.lift(t.home.y + TALL + HOLD, 0.42, ease.inQuad);
    await this.shut();
    this.show.wand.rumble(0.7, 0.7, 220);
    machine.balls.burst(t.home.x, t.home.z, 18, 1.15);
    this.sound('pop', { pitch: 0.7 });
    t.at = 'held';
    t.fig.play(null);
    t.fearTo = 0;
    this.held = { root: t.fig.root, top: TALL };
    await s.pause(0.2);
    this.point(null);
    lens.follow((o) => {
      const p = machine.hook;
      o.pos.set(p.x * 0.55 + 0.3, 7.2, 13.6);
      o.look.set(p.x * 0.85, p.y - 1.9, 0);
      o.fov = 36;
    }, 3.2);
    this.sound('whoosh', { pitch: 0.7, vol: 0.5 });
    for (const x of this.toys) if (x.at === 'in') x.fig.mood('wow', 5);
    await this.lift(REST, 1.25, ease.inOutSine);
    this.sound('scratch', { vol: 0.25 });
    // it slips. No, it doesn't
    s.aside(async () => {
      await s.pause(0.7);
      this.sound('squeak');
      machine.claw.grip = 0.85;
      this.held!.top = TALL + 0.45;
      this.sound('ooh', { vol: 0.6 });
      await s.pause(0.45);
      machine.claw.grip = 1;
      await s.glide(0.15, (k) => (this.held!.top = TALL + 0.45 * (1 - k)));
    });
    await this.go(t.home.x, CHUTE.z, 3.4);
    await this.go(CHUTE.x, CHUTE.z, 3.6);
    await s.pause(0.55);
    // … and down
    this.sound('clunk', { pitch: 1.3 });
    this.held = null;
    const root = t.fig.root;
    this.speed.set(0, -1, 0);
    s.aside(() => s.glide(0.2, (k) => (machine.claw.grip = 1 - k)));
    this.sound('svup', { pitch: 0.8 });
    const stop = s.each((dt) => {
      this.speed.y -= 24 * dt;
      root.position.y += this.speed.y * dt;
      root.position.x += (CHUTE.x - root.position.x) * dt * 8;
      root.position.z += (CHUTE.z - root.position.z) * dt * 8;
      root.rotation.y += dt * 5;
    });
    await s.pause(2, () => root.position.y < FLOOR - 2.2);
    stop();
    root.visible = false;
  }

  /** Clatter, bang – and there they are. */
  private async out(t: Toy): Promise<void> {
    const { s, machine, lens, kurt, show } = this;
    const color = CONFIG.teams[t.m.team].color;
    lens.cut(SHOTS.door, shot([5.0, 1.45, 11.6], [2.75, 1.65, 3.8], 30), 2.4, ease.linear);
    machine.claw.root.visible = true;
    show.audio.setIntensity(0.15, 0.1);
    for (const [at, k] of [[0, 0.7], [0.32, 0.85], [0.62, 1]] as const) {
      s.aside(async () => {
        await s.pause(at);
        machine.rumble = k;
        lens.shake(0.12 * k);
        this.sound('rattle', { vol: 0.8, pitch: 0.75 + at * 0.4 });
        this.sound('thud', { vol: 0.6, pitch: 0.7 + at * 0.5 });
        show.wand.rumble(0.35 * k, 0.2, 110);
      });
    }
    await s.pause(1.35);
    // out through the door, head over heels
    const { fig } = t;
    const root = fig.root;
    this.scene.add(root);
    root.visible = true;
    t.at = 'out';
    fig.play(null);
    fig.pose({ a0: [-1.6, 0.2], a1: [-1.6, 0.2], l0: [-1.7, 0.1], l1: [-1.7, 0.1], hx: 0.5 });
    fig.mood('scream');
    const mid = 0.95 * SIZE;
    const from = new THREE.Vector3(DOOR.x, 0.98, DOOR.z - 1.6);
    machine.rumble = 1;
    this.sound('crunch');
    this.sound('boing', { pitch: 0.8 });
    this.dust.emit(v0.set(DOOR.x, 0.6, DOOR.z + 0.3), { count: 8, jitter: 0.7, spread: 1.4, vel: v1.set(0, 0.4, 2), colors: ['#c9a8d8', '#e8c8d8'], size: [0.35, 0.8], life: [0.4, 0.9], gravity: -0.4, drag: 2.2, grow: 1 });
    s.aside(() => s.glide(0.16, (k) => (machine.door = k * 1.1)));
    BULBS.uParty.value = 1;
    await s.glide(0.95, (k) => {
      const turn = ease.outQuad(k) * Math.PI * 4;
      const y = lerp(from.y, mid + WIN.y, k) + Math.sin(k * Math.PI) * 0.7;
      v0.set(lerp(from.x, WIN.x, k), y, lerp(from.z, WIN.z, k));
      root.rotation.set(turn, 0, 0);
      root.position.set(v0.x, v0.y - mid * Math.cos(turn), v0.z - mid * Math.sin(turn));
    }, ease.linear);
    s.aside(() => s.glide(0.7, (k) => (machine.door = 1.1 * (1 - k)), ease.outBounce));
    root.rotation.set(0, 0, 0);
    root.position.copy(WIN);
    this.sound('thud');
    lens.shake(0.25);
    show.wand.rumble(1, 0.8, 260);
    fig.mood('dizzy', 1.3);
    fig.play('dizzy');
    this.sound('sparkle', { vol: 0.5, pitch: 1.4 });
    // the light finds them, and Kurt comes over
    this.operating = false;
    kurt.puppet(null);
    kurt.root.position.copy(BESIDE);
    kurt.root.rotation.y = 0.45;
    kurt.setMood('happy', 6);
    lens.cut(SHOTS.win, SHOTS.winTo, 9, ease.outCubic);
    s.aside(() => s.glide(0.5, (k) => (this.spot.intensity = LIGHT * k)));
    await s.pause(0.55);
    this.ask.classList.add('on');
    const name = this.html('cl-name', esc(`${t.m.name}!`));
    name.style.setProperty('--c', color);
    if (t.m.name.length > 7) name.style.fontSize = `${Math.round(2100 / t.m.name.length)}px`;
    show.audio.setIntensity(1, 0.1);
    this.sound('tada');
    this.sound('cheer', { vol: 0.9 });
    show.wand.rumble(0.5, 1, 420);
    this.party(color);
    kurt.wave(2);
    for (const x of this.toys) if (x.at === 'in') {
      x.fig.mood('happy', 9);
      x.fig.play(pick(['cheer', 'laugh', 'cheer', 'wave']));
    }
    await s.pause(0.7);
    fig.mood('star', 9);
    fig.play(pick(['cheer', 'flex', 'arms', 'disco']));
    void s.aside(() => this.say(show.wand.line(MAGI.lotsGot)));
    await s.pause(1.6);
  }

  /** Those who have been drawn step aside, and it begins all over again. */
  private async back(): Promise<void> {
    const { s, lens, machine, kurt, show } = this;
    this.layer.querySelectorAll('.cl-name').forEach((n) => n.classList.add('out'));
    this.ask.classList.remove('on');
    BULBS.uParty.value = 0;
    show.audio.setIntensity(0.45, 0.5);
    s.aside(() => s.glide(0.4, (k) => (this.spot.intensity = LIGHT * (1 - k))));
    const out = this.toys.filter((t) => t.at === 'out');
    lens.go(SHOTS.mainTo, 1.4);
    s.aside(async () => {
      await s.pause(0.25);
      out.forEach((t, i) => {
        t.fig.root.position.set(6.9 + i * 1.25, 0.1, 5.4 - i * 0.3);
        t.fig.root.rotation.y = -0.6;
        t.fig.play('clap');
        t.fig.mood('happy', 20);
      });
    });
    await s.glide(0.5, (k) => kurt.root.position.lerpVectors(BESIDE, KURT, k), ease.inOutSine);
    kurt.root.rotation.y = 0.5;
    this.operating = true;
    for (const t of this.toys) if (t.at === 'in') t.fig.play(null);
    machine.at.set(CHUTE.x, REST, CHUTE.z);
    await s.pause(0.4);
  }

  private party(color: string): void {
    const colors = [color, '#ffffff', '#ffd23f', '#ff5c9a', '#3ddcff'];
    for (const x of [-5.5, 7.5]) this.bits.emit(v0.set(x, 0.4, 7.5), { count: 110, jitter: 0.3, spread: 3.2, vel: v1.set(-Math.sign(x) * 3.4, 12.5, -0.6), colors, size: [0.13, 0.26], life: [2.4, 4], gravity: 9, drag: 0.9 });
    this.glow.emit(v0.set(WIN.x, 2, WIN.z), { count: 60, jitter: 0.6, spread: 5, colors: ['#fff2b0', '#ffd23f', '#ffffff'], size: [0.08, 0.2], life: [0.5, 1.1], gravity: 3, drag: 1.6 });
  }

  // ── small pieces ──

  /** Wait – unless the host has had enough. */
  private rest(secs: number): Promise<void> {
    return this.s.pause(secs, () => this.now);
  }
  /** The trolley drives there. */
  private async go(x: number, z: number, speed = 4.3): Promise<void> {
    const { at } = this.machine;
    const [x0, z0] = [at.x, at.z];
    const secs = Math.max(0.35, Math.hypot(x - x0, z - z0) / speed + 0.25);
    let next = 0;
    const stop = this.s.each((dt) => {
      next -= dt;
      if (next > 0) return;
      next = 0.235;
      this.sound('crane', { vol: 0.8 });
    });
    await this.s.glide(secs, (k) => {
      at.x = lerp(x0, x, k);
      at.z = lerp(z0, z, k);
    }, ease.inOutSine);
    stop();
  }
  /** The cable is let out (or wound in) till the claw is that high. */
  private async lift(y: number, secs: number, how = ease.inOutSine): Promise<void> {
    const { at } = this.machine;
    const y0 = at.y;
    this.sound('crane', { vol: 0.6, pitch: y > y0 ? 1.5 : 0.75 });
    await this.s.glide(secs, (k) => (at.y = lerp(y0, y, k)), how);
  }
  private async push(): Promise<void> {
    const { machine, s } = this;
    this.sound('lock', { pitch: 0.8 });
    this.sound('beep', { pitch: 1.5, vol: 0.5 });
    await s.glide(0.12, (k) => (machine.pressed = k));
    s.aside(async () => {
      await s.pause(0.3);
      await s.glide(0.2, (k) => (machine.pressed = 1 - k));
    });
  }
  private async shut(): Promise<void> {
    const { claw } = this.machine;
    this.sound('clunk', { pitch: 1.1 });
    await this.s.glide(0.16, (k) => (claw.grip = k), ease.inQuad);
  }
  /** Whose name it says. */
  private point(t: Toy | null): void {
    this.under = t;
    this.tag.classList.toggle('on', t !== null);
    if (!t) return;
    this.tag.textContent = `${t.m.name}?`;
    this.tag.style.setProperty('--c', CONFIG.teams[t.m.team].color);
    this.sound('tick', { pitch: 1.4 });
  }
  /** The camera goes close to somebody. */
  private near(p: THREE.Vector3, secs: number): void {
    this.lens.go(shot([p.x * 0.55, 6.9, 13.2], [p.x * 0.85, 5.6, 0], 33), secs, ease.inOutCubic);
  }

  override cmd(name: string): void {
    if (name === 'more') {
      this.more++;
      this.sound('coin', { vol: 0.25 });
    } else if (name === 'now') this.now = true;
    else if (name.startsWith('igen')) this.again = name.slice(5) || 'pick';
  }

  protected move(dt: number): void {
    const { machine, kurt, show, toys } = this;
    BULBS.uTime.value += dt;
    this.beat = show.audio.beats() ?? this.beat + dt * 2.2;
    const { hook } = machine;

    const posts: Post[] = [];
    for (const t of toys) {
      const { fig } = t;
      const { root } = fig;
      fig.beat = this.beat + t.m.index * 0.31 + (t.m.team === 'kids' ? 0 : 0.5);
      if (t.at === 'in') {
        // whatever swings past over their heads makes them duck
        const load = this.held && this.held.root !== root ? hook.y - HOLD - this.held.top : 99;
        const over = Math.hypot(hook.x - t.home.x, hook.z - t.home.z) < 1.0 && load < t.home.y + TALL + 0.45;
        t.duck += (Math.max(t.duckTo, over ? 0.45 : 0) - t.duck) * (1 - Math.exp(-dt * 13));
        t.fear += (t.fearTo - t.fear) * (1 - Math.exp(-dt * 10));
        const tremble = t.fear * Math.sin(this.time * 46 + t.m.index) * 0.025;
        root.position.set(t.home.x + tremble, t.home.y - t.duck * 1.75 + Math.abs(Math.sin(fig.beat * Math.PI)) * 0.05 * (1 - t.fear), t.home.z);
        root.rotation.set(0, t.turn, 0);
        if (!fig.playing) this.watch(t, dt);
        posts.push({ x: t.home.x, z: t.home.z, y: root.position.y, r: 0.4 * clamp(1.25 - t.duck * 1.3) });
      } else if (t.at === 'held') {
        const k = 1 - Math.exp(-dt * 12);
        const kick = this.time * 11;
        fig.pose({ a0: [-2.5 + Math.sin(kick) * 0.3, 0.5], a1: [-2.5 - Math.sin(kick * 1.1) * 0.3, 0.5], l0: [Math.sin(kick) * 0.7, 0.12], l1: [-Math.sin(kick) * 0.7, 0.12], hx: 0.25, hz: Math.sin(kick * 0.4) * 0.12 }, k);
      }
      fig.update(dt);
    }
    // (the claw makes room for itself, too)
    if (machine.at.y < 6.6) posts.push({ x: hook.x, z: hook.z, y: hook.y - 2.4, r: 0.35 });
    if (this.duck.position.y > FLOOR) posts.push({ x: this.duck.position.x, z: this.duck.position.z, y: this.duck.position.y - 0.4, r: 0.34 });

    machine.update(dt, posts);
    if (this.held) {
      const { root, top } = this.held;
      const r = machine.claw.root.rotation;
      root.rotation.set(r.x, root.rotation.y, r.z);
      root.position.copy(v0.set(0, -HOLD - top, 0).applyEuler(r)).add(machine.hook);
    }

    // Kurt pulls the stick (and presses the button)
    if (this.operating) {
      const button = v1.set(STICK.x + 0.02, STICK.y - 0.2, STICK.z - 1.05);
      const at = machine.knob(v0).lerp(button, machine.pressed);
      kurt.poseSpeed = 16;
      kurt.puppet({ armL: [0.4, 0.2, 1], armR: kurt.reachFor(1, at), lean: 0.06 + machine.pressed * 0.08, roll: -machine.swing.x * 0.2, turn: 0, nod: -0.06 });
      kurt.eyeLook.set(clamp((hook.x + 6) / 9, 0.1, 1), 0.35);
    } else kurt.eyeLook.set(0.5, -0.1);
    kurt.update(dt, show.kurt.mouth, show.kurt.speaking);

    if (this.under && this.on) {
      const p = this.view.project(v0.set(this.under.home.x, this.under.home.y + 0.62, this.under.home.z + 0.5));
      this.tag.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, 0) rotate(${(Math.sin(this.time * 9) * 1.6).toFixed(2)}deg)`;
    }
    const { dof } = this.view.pipe;
    dof.amount = 0.55;
    dof.focus = this.lens ? this.view.cam.position.distanceTo(v0.set(hook.x * 0.4, 4.5, D * 0.5)) : 14;
    dof.range = 9;
  }

  /** Eyes on the claw. Whoever is under it holds their arms over their head. */
  private watch(t: Toy, dt: number): void {
    const { hook } = this.machine;
    const p = t.fig.root.position;
    const [dx, dy, dz] = [hook.x - p.x, hook.y - 1.2 - (p.y + 1.5), hook.z + 0.6 - p.z];
    const flat = Math.hypot(dx, dz);
    const near = clamp((flat - 0.35) / 1.2);
    let yaw = Math.atan2(dx, dz + 1.6) - t.turn;
    if (yaw > Math.PI) yaw -= Math.PI * 2;
    if (yaw < -Math.PI) yaw += Math.PI * 2;
    const up = Math.atan2(dy, flat + 1.6);
    const f = t.fear;
    const b = t.fig.beat;
    t.fig.pose(
      {
        a0: [lerp(-1.15 + Math.sin(b * 0.7) * 0.08, -2.55, f), lerp(0.42, 0.12, f)],
        a1: [lerp(-1.15 - Math.sin(b * 0.7) * 0.08, -2.55, f), lerp(0.42, 0.12, f)],
        hx: -clamp(up, -0.2, 0.62) * (1 - f * 0.5),
        hy: clamp(yaw, -0.9, 0.9) * lerp(0.35, 1, near),
        hz: Math.sin(b * Math.PI * 0.5) * 0.05 * (1 - f),
        rx: f * 0.08,
      },
      1 - Math.exp(-dt * 9),
    );
  }

  protected override tidy(): void {
    BULBS.uPower.value = this.bulbs.power;
    BULBS.uParty.value = this.bulbs.party;
    for (const t of this.toys) t.fig.dispose();
    super.tidy();
  }
}
