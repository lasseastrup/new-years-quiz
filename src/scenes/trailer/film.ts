import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { TRAILER as V, TRAILER_TEKST as T } from '../../content/trailer.ts';
import type { SfxName } from '../../engine/audio.ts';
import { Fireworks } from '../../engine/fireworks.ts';
import { fontsReady } from '../../engine/fonts.ts';
import { Kurt3D } from '../../engine/kurt3d.ts';
import { calm, type Script } from '../../engine/script.ts';
import type { Show } from '../../engine/show.ts';
import { ease as E, lerp } from '../../engine/util.ts';
import type { Pose } from '../../figures/figure.ts';
import { brush } from '../../games/big/canvases.ts';
import { cushionOf } from '../../games/big/cushion.ts';
import { plunger, rubberDuck, stain, type Stain } from '../../games/big/duel-set.ts';
import { rehearse } from '../../games/final/rehearse.ts';
import { onlyLight } from '../../games/final/bulbs.ts';
import { flame, flameClock } from '../../games/worlds/fire.ts';
import { shot, type Shot } from '../../games/worlds/kit.ts';
import { sparkler } from '../../games/worlds/birthe-body.ts';
import { breathe } from '../../magi/print.ts';
import type { SayOpts } from '../../ui/kurt.ts';
import { MOODS } from './moods.ts';
import { crisps, helm, spade } from './props.ts';
import type { Screen } from './screen.ts';
import { Asphalt, Ballroom, castAll, DEEP, Darkness, Hole, HOLE, PAINT, Ridge, Road, starRing, West, WhiteRoom } from './sets.ts';
import { type Actor, type FilmSet, type Mood, Studio } from './studio.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE FILM: about a minute and a half, cut on the beat. Everything that moves
//  in a shot is worked out from the film's own time (`t` = seconds since the
//  cut), so that slow motion slows all of it down and nothing drifts.
//
//  What is said is waited for, and then the next cut comes on the beat after it:
//  another voice, or a slower one, doesn't disturb anything.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const S = Math.sin;
const UP = new THREE.Vector3(0, 1, 0);
const RIGHT = new THREE.Vector3(1, 0, 0);
const { clamp, smoothstep } = THREE.MathUtils;
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Color();
const q0 = new THREE.Quaternion();
const at = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Both arms on a steering wheel. */
const WHEEL: [number, number] = [-1.02, -0.25];

/** How they stand when they're presented, and what they've brought. The hand with the thing in it is number 0. */
const HEROES: { prop: string; pose: Pose; mood: 'stern' | 'smug' | 'happy' | 'effort'; hue: string }[] = [
  { prop: 'spade', pose: { a0: [-2.25, 0.62], a1: [0.35, 0.62], l0: [0, 0.22], l1: [0, 0.22], hx: -0.06 }, mood: 'stern', hue: '#ffb02e' },
  { prop: 'pillow', pose: { a0: [-2.35, 0.75], a1: [-0.5, 0.75], l0: [-0.2, 0.2], l1: [0.25, 0.2], rx: 0.08 }, mood: 'smug', hue: '#5aa8ff' },
  { prop: 'brush', pose: { a0: [-2.1, 0.42], a1: [0.3, 0.7], l0: [-0.25, 0.16], l1: [0.25, 0.2] }, mood: 'effort', hue: '#ff4fa3' },
  { prop: 'plunger', pose: { a0: [-1.85, 0.42], a1: [-0.25, 0.85], l0: [-0.3, 0.2], l1: [0.3, 0.24], rx: 0.05 }, mood: 'stern', hue: '#ff6a2a' },
  { prop: 'helm', pose: { a0: WHEEL, a1: WHEEL, l0: [0, 0.24], l1: [0, 0.24], rz: 0.14, hz: 0.12, hx: -0.05 }, mood: 'smug', hue: '#37e0a0' },
  { prop: 'duck', pose: { a0: [-1.3, 0.95], a1: [0.35, 0.62], l0: [0, 0.2], l1: [0, 0.2], hx: -0.04 }, mood: 'stern', hue: '#ffd23f' },
  { prop: 'star', pose: { a0: [-2.3, 0.62], a1: [0.35, 0.62], l0: [0, 0.2], l1: [0, 0.2], hx: -0.12 }, mood: 'happy', hue: '#b06cff' },
];

/** A hero at rest. */
const TOUGH: Pose = { a0: [0.12, 0.42], a1: [0.12, 0.42], l0: [0, 0.2], l1: [0, 0.2] };

/** The grown-ups evenly spread among the children. */
function lineup(kids: Actor[], adults: Actor[]): Actor[] {
  const n = kids.length + adults.length;
  const out: (Actor | null)[] = Array.from({ length: n }, () => null);
  adults.forEach((a, i) => (out[adults.length === 1 ? n >> 1 : Math.round((i * (n - 1)) / (adults.length - 1))] = a));
  const rest = [...kids];
  return out.map((a) => a ?? rest.shift()!);
}

export class Film {
  readonly s: Studio;
  /** Kurt plays a part himself, of course. */
  readonly kurt = new Kurt3D();
  /** The host wants to see the end. */
  enough = false;

  private ridge!: Ridge;
  private asphalt!: Asphalt;
  private hole!: Hole;
  private road!: Road;
  private hall!: Ballroom;
  private white!: WhiteRoom;
  private west!: West;
  private dark!: Darkness;
  private bowl!: THREE.Group;
  private stars!: THREE.Group;
  private works!: Fireworks;
  private readonly fires: THREE.Mesh[] = [];
  private mark!: Stain;
  private star!: ReturnType<typeof sparkler>;
  private readonly kids: Actor[];
  private readonly adults: Actor[];
  private readonly crew: Actor[];

  // the clock: beats of the music, or our own if there isn't any
  private own = 0;
  private bpm = 120;
  private due = 0;
  private zoom = 0;
  /** Seconds that nothing slows down. */
  private clock = 0;

  constructor(
    private readonly show: Show,
    private readonly script: Script,
    private readonly screen: Screen,
  ) {
    const s = (this.s = new Studio(show));
    this.kids = s.actors.filter((a) => a.who.team === 'kids');
    this.adults = s.actors.filter((a) => a.who.team === 'adults');
    if (!this.kids.length) this.kids = this.adults;
    if (!this.adults.length) this.adults = this.kids;
    this.crew = lineup(this.kids === this.adults ? [] : this.kids, this.adults);
    // (his lamps belong to the set's light from the start)
    s.scene.add(this.kurt.root);
    this.away();
  }

  private kid(i: number): Actor {
    return this.kids[i % this.kids.length];
  }
  private adult(i: number): Actor {
    return this.adults[i % this.adults.length];
  }
  /** Kurt isn't in the picture: he waits far below (his lamps must stay on). */
  private away(): void {
    this.kurt.reset();
    this.kurt.root.visible = true;
    this.kurt.root.position.set(0, -400, 0);
  }

  // ───────────────────────────── before it starts ─────────────────────────────

  /** Bit by bit, so that nothing on the screen stands still for long. `alive` = is there still somebody to build it for? */
  async build(alive: () => boolean): Promise<boolean> {
    const { s } = this;
    const { mats } = s;
    await fontsReady('700 Cinzel', '600 Fredoka');
    const jobs: (() => void)[] = [
      () => (this.dark = s.add(new Darkness(s.shine.texture))),
      () => (this.ridge = s.add(new Ridge())),
      () => (this.asphalt = s.add(new Asphalt(mats))),
      () => (this.hole = s.add(new Hole(mats))),
      () => (this.road = s.add(new Road(mats))),
      () => (this.hall = s.add(new Ballroom(mats))),
      () => (this.white = s.add(new WhiteRoom(s.view.cam))),
      () => s.scene.add(s.view.cam),
      () => (this.west = s.add(new West(mats))),
      () => this.props(),
      () => {
        this.works = new Fireworks();
        this.works.camera = s.view.cam;
        this.asphalt.root.add(this.works.points);
        for (let i = 0; i < 9; i++) {
          const f = flame(5.5, 8.5, { power: 1.05 });
          onlyLight(f);
          f.position.set((i - 4) * 3.4 + S(i * 5) * 0.8, -0.2, -10 - (i % 3) * 1.6);
          f.scale.setScalar(0.001);
          this.fires.push(f);
          this.asphalt.root.add(f);
        }
      },
    ];
    for (const j of jobs) {
      j();
      await breathe();
      if (!alive()) return false;
    }
    for (const j of castAll(this.dark)) {
      j();
      await breathe();
      if (!alive()) return false;
    }
    await this.show.stage.prepare(s.scene, s.view.cam);
    if (!alive()) return false;
    const { renderer } = this.show.stage;
    for (const set of [this.dark, this.ridge, this.asphalt, this.hole, this.road, this.hall, this.white, this.west]) {
      s.cut(set, MOODS.ridge);
      for (const a of s.actors) a.at(0, 0, 0);
      s.update(0.001);
      rehearse(renderer, s.scene, set.root, s.view.cam);
      await breathe();
      if (!alive()) return false;
    }
    rehearse(renderer, s.scene, s.scene, s.view.cam);
    s.cut(this.dark, MOODS.logo);
    return true;
  }

  private props(): void {
    const { mats } = this.s;
    const make: Record<string, (c: string) => THREE.Object3D> = {
      spade: (c) => spade(mats, c),
      pillow: (c) => {
        const g = new THREE.Group();
        const p = cushionOf(mats, c, 0.82);
        p.position.set(0, -0.42, 0);
        p.rotation.set(PI / 2, 0, PI / 2);
        g.add(p);
        return g;
      },
      brush: (c) => brush(mats, c),
      plunger: (c) => {
        const g = new THREE.Group();
        const p = plunger(mats, c, 0.8).root;
        // the cup in front
        p.rotation.x = PI;
        p.position.y = -0.62;
        g.add(p);
        return g;
      },
      helm: (c) => {
        const g = helm(mats, c);
        // (between the two hands, and turned towards us although the arm isn't)
        g.position.set(0.32, -0.08, 0);
        g.rotation.set(WHEEL[0], 0, -WHEEL[1]);
        g.quaternion.invert();
        return g;
      },
      duck: () => {
        const g = new THREE.Group();
        const d = rubberDuck(mats);
        // (it stands on the palm of the hand: `heroes` keeps it upright)
        d.scale.setScalar(0.42);
        d.position.y = 0.1;
        g.add(d);
        return g;
      },
      star: () => {
        this.star = sparkler(mats);
        this.star.root.scale.setScalar(0.34);
        const g = new THREE.Group();
        this.star.root.rotation.x = PI;
        g.add(this.star.root);
        return g;
      },
    };
    const has = new Map<Actor, Set<string>>();
    const give = (a: Actor, name: string) => {
      const set = has.get(a) ?? new Set<string>();
      has.set(a, set);
      if (set.has(name)) return;
      set.add(name);
      a.give(name, make[name](CONFIG.teams[a.who.team].color));
    };
    this.crew.forEach((a, i) => give(a, HEROES[i % HEROES.length].prop));
    for (const a of [this.kid(0), this.kid(1), this.adult(0)]) give(a, 'spade');
    give(this.adult(0), 'brush');
    give(this.kid(1), 'plunger');
    give(this.adult(1), 'plunger');
    // what the one who blinks gets for it
    this.mark = stain('maane', mats, 0, CONFIG.teams[this.kid(1).who.team].color);
    this.mark.root.visible = false;
    const head = new THREE.Group();
    head.position.y = 0.42;
    head.add(this.mark.root);
    this.adult(1).fig.head.add(head);
    // … and what Kurt has come for
    this.bowl = crisps(mats);
    this.bowl.visible = false;
    this.bowl.position.set(0, 0.32, 1.05);
    this.kurt.body.add(this.bowl);
    this.stars = starRing(mats);
    this.dark.logo.add(this.stars);
  }

  dispose(): void {
    this.works?.points.removeFromParent();
    this.works?.points.geometry.dispose();
    this.s.dispose();
  }

  // ───────────────────────────── every frame ─────────────────────────────

  update(dt: number): void {
    const { s, show } = this;
    this.own = show.audio.beats() ?? this.own + (dt * this.bpm) / 60;
    this.clock += dt;
    this.zoom *= Math.exp(-dt * 7);
    s.view.fx.zoom = this.zoom;
    const d = dt * s.slow;
    flameClock(performance.now() / 1000);
    s.update(dt);
    if (this.works && this.asphalt.root.visible) {
      this.works.setViewportHeight(s.view.pixelHeight);
      this.works.update(d);
    }
    if (this.star) this.star.star.material.uniforms.uTime.value += d;
    if (this.mark?.root.visible) this.mark.update(s.t);
    this.kurt.update(dt, show.kurt.mouth, show.kurt.speaking);
  }

  // ───────────────────────────── the cutting table ─────────────────────────────

  /** Another shot. */
  private cut(set: FilmSet, mood: Mood, from: Shot, to?: Shot, secs = 5, ease = E.linear): Studio {
    const { s, screen } = this;
    for (const a of s.actors) if (a.root.parent !== s.scene) s.scene.add(a.root);
    s.cut(set, mood);
    s.lens.cut(from, to, secs, ease);
    s.lens.sway = 0.05;
    s.look = Math.min(30, from.pos.distanceTo(from.look));
    this.mark.root.visible = false;
    this.away();
    screen.who(null);
    screen.review(null);
    screen.boring(false);
    screen.black(0);
    s.lens.update(0);
    return s;
  }

  private sfx(name: SfxName, vol = 0.8, pitch = 1, delay = 0): void {
    this.show.audio.play(name, { vol, pitch, delay });
  }

  /** Something lands on the beat. (One hears it more than one sees it: a cut is quite enough for the eyes.) */
  private hit(k = 1): void {
    const { s } = this;
    this.zoom = 0.15 * k;
    s.view.fx.flash = 0.1 * k;
    s.view.fx.flashColor.set('#fff0d8');
    s.lens.shake(0.2 * k);
    this.sfx('drum', 0.95 * k);
    this.sfx('thud', 0.7 * k, 0.6);
  }

  /** Beats since the music began, as one hears them. */
  private get beats(): number {
    return this.own;
  }
  private until(beat: number): Promise<void> {
    // (if the music should stand still, the film doesn't)
    const secs = Math.max(0, ((beat - this.beats) * 60) / this.bpm);
    return this.script.pause(secs + 0.35, () => this.beats >= beat);
  }
  /** `n` beats later. */
  private beat(n: number): Promise<void> {
    this.due += n;
    return this.until(this.due);
  }
  /** On the next beat that can be divided by `n`. */
  private on(n: number): Promise<void> {
    this.due = Math.ceil((this.beats + 0.2) / n) * n;
    return this.until(this.due);
  }
  private async music(track: 'trailer' | 'duel', lv: number, bpm: number): Promise<void> {
    const { audio } = this.show;
    audio.setMusic(track, 0);
    audio.setIntensity(lv, 0);
    this.bpm = bpm;
    await this.script.pause(0.1);
    this.own = this.due = 0;
  }
  private wild(lv: number, ramp = 0): void {
    this.show.audio.setIntensity(lv, ramp);
  }

  /** Somebody says something, and it's written below. Done when it has been said. */
  private voice(line: string, o: SayOpts = {}): Promise<void> {
    const { show, screen } = this;
    let done = false;
    screen.say(line);
    void show.kurt.say(line, { look: 'none', bubble: false, guest: 0.72, ...o }).then(() => (done = true));
    return calm(
      this.script.pause(16, () => done).then(() => {
        screen.say('');
      }),
    );
  }
  /** Something goes on while we wait for something else. */
  private glide(secs: number, fn: (k: number) => void, ease = E.outCubic, delay = 0): Promise<void> {
    return this.script.glide(secs, fn, ease, delay);
  }

  /** Somebody walks: `far` = how far they have come. */
  private stride(a: Actor, far: number, k = 0.8): void {
    a.pose = null;
    a.fig.animate(far * 2.7, k, false);
  }

  /** Two lines in gold. The voice reads them. */
  private async card(key: keyof typeof T.cards, line: string, mood: Mood, sparks: string[]): Promise<void> {
    const { s, dark } = this;
    const from = shot([-0.5, -0.35, 16.4], [0, 0.05, 0], 34);
    this.cut(dark, mood, from, shot([0.4, 0.15, 14.2], [0, 0, 0], 34), 5);
    const c = dark.show(key, 13)!;
    const [one, two] = c.lines;
    two.visible = false;
    s.act = (_t, dt) => this.embers(dt, sparks);
    this.hit(0.8);
    const slam = (m: THREE.Mesh) => void this.glide(0.2, (k) => {
      m.scale.setScalar(1.35 - 0.35 * k);
      m.position.z = (1 - k) * 3;
    });
    slam(one);
    const said = this.voice(line);
    await this.beat(3);
    two.visible = true;
    slam(two);
    this.hit(1);
    this.sfx('braam', 0.55, 0.841);
    await said;
    await this.on(2);
  }

  /** Sparks from something that burns below the picture. */
  private embers(dt: number, colors: string[], z = 0, wide = 9): void {
    const { s } = this;
    if (Math.random() < dt * 34) s.glow.emit(at((Math.random() * 2 - 1) * wide, -5, z + Math.random() * 6 - 1), { count: 1, jitter: 0.6, spread: 0.7, vel: v0.set(0.5, 2.6 + Math.random() * 2, 0.4), colors, size: [0.05, 0.15], life: [2, 4], gravity: -0.15, drag: 0.1 });
  }

  // ───────────────────────────── the film ─────────────────────────────

  /** All of it, in order. Each piece can be jumped over by itself. */
  get reels(): (() => Promise<void>)[] {
    return [
      () => this.logo(),
      () => this.world(),
      () => this.heroes(),
      () => this.dig(),
      () => this.drive(),
      () => this.toss(),
      () => this.paint(),
      () => this.duel(),
      () => this.behind(),
      () => this.reviews(),
      () => this.walk(),
      () => this.title(),
    ];
  }

  /** Between two pieces, also when one was jumped over: nothing of it may be left. */
  tidy(): void {
    this.screen.clear();
    this.show.kurt.skip();
    this.white.clean();
    this.asphalt.tidy();
    this.works.clear();
    for (const f of this.fires) f.scale.setScalar(0.001);
    this.hole.loot.set('off');
    this.hole.creep = null;
    for (const a of this.s.actors) for (const p of a.props.values()) p.rotation.set(0, 0, 0);
    this.s.slow = 1;
    this.s.act = null;
  }

  // ── KURT PICTURES ──

  private async logo(): Promise<void> {
    const { dark, kurt, script } = this;
    const { s } = this;
    this.cut(dark, MOODS.logo, shot([0, -0.7, 22.4], [0, -0.82, 0], 36), shot([0, -0.7, 20.6], [0, -0.82, 0], 36), 9);
    dark.show('logo', 10.5);
    this.screen.black(1);
    kurt.root.position.set(0, -2.95, -0.5);
    kurt.thrust = 0;
    kurt.setMood('sleep');
    s.act = (_t, dt) => {
      this.stars.rotation.z += dt * 0.16;
    };
    void this.glide(1.1, (k) => this.screen.black(1 - k), E.linear);
    this.sfx('sparkle', 0.4);
    await script.pause(1.7);
    kurt.setMood('normal');
    void this.glide(0.3, (k) => (kurt.eyeLook.x = -k));
    await script.pause(0.7);
    void this.glide(0.3, (k) => (kurt.eyeLook.x = -1 + 2 * k));
    await script.pause(0.7);
    void this.glide(0.25, (k) => (kurt.eyeLook.x = 1 - k));
    // a deep breath, as any lion would …
    kurt.puppet({ armL: [0.5, 0, 1], armR: [0.5, 0, 1], lean: -0.16, roll: 0, turn: 0, nod: -0.34 });
    this.sfx('drumroll', 0.55);
    await script.pause(1.15);
    kurt.puppet({ armL: [1.2, 0.4, 1], armR: [1.2, 0.4, 1], lean: 0.2, roll: 0, turn: 0, nod: 0.1 });
    s.lens.shake(0.12);
    await this.voice(V.meow, { guest: undefined });
    kurt.setMood('happy', 1);
    this.sfx('bell', 0.4, 1.498);
    await script.pause(0.9);
    await this.glide(0.5, (k) => this.screen.black(k), E.linear);
  }

  // ── I en verden … ──

  private async world(): Promise<void> {
    const { ridge, crew, script } = this;
    await this.music('trailer', 0.1, 120);
    const s = this.cut(ridge, MOODS.ridge, shot([-5, 2.7, 37], [-1.6, 9, 0], 32), shot([-1, 2.3, 32], [-0.4, 8.6, 0], 31), 8);
    s.act = (_t, dt) => this.snowstorm(dt);
    this.screen.black(1);
    this.sfx('braam', 0.5, 0.841);
    void this.glide(2, (k) => this.screen.black(1 - k), E.linear);
    await this.beat(3);
    await this.voice(V.world);
    await this.on(2);

    this.cut(ridge, MOODS.ridge, shot([0, 1.8, 26], [0, 7.7, 0], 27), shot([0, 2, 21.5], [0, 7.4, 0], 27), 7.5);
    s.slow = 0.7;
    const n = crew.length;
    const gap = Math.min(1.55, 10 / n);
    const x = (i: number) => (i - (n - 1) / 2) * gap;
    crew.forEach((a, i) => {
      a.at(x(i), 0, -9);
      a.fig.mood('stern');
    });
    s.act = (t, dt) => {
      this.snowstorm(dt);
      crew.forEach((a, i) => {
        // (whoever stands in the middle comes first)
        const far = Math.min(8.7, Math.max(0, t - 0.25 - Math.abs(i - (n - 1) / 2) * 0.1) * 2.9);
        const z = -9 + far;
        a.root.position.set(x(i), ridge.height(x(i), z) - 0.03, z);
        if (far < 8.7) this.stride(a, far, 0.85);
        else a.hold(TOUGH, false, 7);
      });
    };
    await this.beat(1);
    const said = this.voice(crew.length === 7 ? V.seven : V.flock);
    await script.pause(4.4);
    await said;
    await this.on(2);
    this.wild(0.32);
  }

  private snowstorm(dt: number): void {
    const { s, ridge } = this;
    if (Math.random() < dt * 15) {
      const x = -16 + Math.random() * 28;
      const z = -1.5 + Math.random() * 5;
      s.dust.emit(at(x, ridge.height(x, z) + 0.25, z), { count: 1, spread: 0.3, vel: v0.set(5.5, 0.5, 0.6), colors: ['#24325f', '#2e3f74', '#1c2850'], size: [1, 2.6], life: [1.2, 2.6], grow: 1.8, drag: 0.1 });
    }
    if (Math.random() < dt * 60) s.glow.emit(at(-15 + Math.random() * 20, 1 + Math.random() * 10, 6 + Math.random() * 14), { count: 1, spread: 0.5, vel: v0.set(5, -0.4, 0), colors: ['#c8d6ff', '#9fb4f0'], size: [0.04, 0.09], life: [1.5, 3] });
  }

  // ── the seven ──

  private async heroes(): Promise<void> {
    const { crew, asphalt, screen, show } = this;
    this.wild(0.32);
    await this.on(2);
    for (const [i, a] of crew.entries()) {
      const h = HEROES[i % HEROES.length];
      const side = i % 2 ? -1 : 1;
      const smoke = `#${v2.set(h.hue).multiplyScalar(0.3).getHexString()}`;
      const s = this.cut(
        asphalt,
        MOODS.hero(h.hue, side),
        shot([-side * 0.8, 1.02, 5.9], [-side * 1.28, 1.78, 0], 33),
        shot([side * 0.05, 1.1, 5.1], [-side * 1.2, 1.76, 0], 33),
        2.6,
      );
      asphalt.shine(h.hue, 0.13);
      a.at(0, 0, 0, side * 0.12);
      // (first they look at something far away, as heroes do …)
      a.hold({ ...h.pose, hy: -side * 0.85, hx: (h.pose.hx ?? 0) - 0.08 }, true);
      a.use(h.prop);
      a.fig.mood('neutral');
      s.act = (t, dt) => {
        if (Math.random() < dt * 11) s.haze([0, 0.5, -3.2], [11, 1.2, 2], [smoke], 1, [1.8, 3.6], [1.6, 3], [side * 0.8, 0.15, 0]);
        this.embers(dt, [h.hue, '#fff0d0'], -3, 5);
        // (nobody stands quite still)
        a.root.rotation.y = side * (0.12 - t * 0.05);
        if (h.prop === 'duck') {
          const d = a.props.get('duck')!;
          d.parent!.getWorldQuaternion(d.quaternion).invert().multiply(q0.setFromAxisAngle(UP, -0.25 + 0.5 * smoothstep(t, 0.5, 0.75)));
        }
      };
      for (let k = 0; k < 8; k++) s.haze([0, 0.5, -3.4], [11, 1.4, 2], [smoke], 1, [2, 4], [1.6, 3], [side * 0.8, 0.15, 0]);
      s.focus(5.2, 1.6, 0.8);
      this.hit(0.75);
      this.sfx('whoosh', 0.4, 1.1);
      const hat = show.state.look(a.who.team, a.who.index).hat;
      screen.who(a.who.name.toUpperCase(), T.roles[hat] ?? T.roles.none, side < 0 ? 1 : -1, h.hue);
      // … and then at us
      await this.beat(1);
      a.hold(h.pose, false, 15);
      a.fig.mood(h.mood);
      screen.part();
      this.sfx('whip', 0.35, 1.3);
      // (a very big family gets less time each)
      await this.beat(crew.length > 8 ? 2 : 3);
      if (i === crew.length - 2) this.wild(0.5);
    }
  }

  // ── De gravede … for dybt. ──

  private async dig(): Promise<void> {
    const { hole, script } = this;
    await this.card('dig', V.dig, MOODS.card('#ffb43a'), ['#ffd76a', '#ffb43a']);
    const crew = [this.kid(0), this.adult(0), this.kid(1)];
    let s = this.cut(hole, MOODS.pit, shot([0, -DEEP + 1.15, 0.95], [0, 1, -1.35], 60), shot([0, -DEEP + 1.6, 0.8], [0, 1, -1.5], 45), 3.4, E.inOutSine);
    hole.box.visible = true;
    hole.open(0);
    hole.glow(0);
    s.lamp.position.set(0, -2.9, -0.2);
    s.lamp.color.set('#ffb23a');
    // three heads over the edge
    crew.forEach((a, i) => {
      const w = (i - 1) * 0.62;
      const r = HOLE + 1.66;
      a.at(S(w) * r, 0.16, -Math.cos(w) * r, -w);
      a.hold({ rx: 1.38, hx: -0.42, a0: [-2.5, 0.35], a1: [-2.5, 0.35], l0: [0, 0.1], l1: [0, 0.1] }, true);
      a.fig.mood('effort');
    });
    s.act = (t, dt) => {
      if (t > 0.6 && Math.random() < dt * 26) s.glow.emit(at((Math.random() - 0.5) * 2, -3.2, (Math.random() - 0.5) * 1.6), { count: 1, spread: 0.2, vel: v0.set(0, 1.1, 0), colors: ['#ffd76a', '#fff0b0'], size: [0.02, 0.06], life: [1.5, 3] });
      crew.forEach((a, i) => (a.fig.head.rotation.z = 0.12 * S(t * 2.4 + i * 2)));
    };
    this.sfx('squeak', 0.5, 0.45);
    this.sfx('rattle', 0.35, 0.8);
    await script.pause(0.3);
    void this.glide(1.1, (k) => {
      hole.open(k);
      s.lamp.intensity = 19 * k;
    }, E.inOutSine);
    await script.pause(0.55);
    for (const a of crew) a.fig.mood('star');
    this.sfx('sparkle', 0.8);
    this.sfx('ooh', 0.6);
    await this.on(2);

    // … and up it comes
    s = this.cut(hole, MOODS.night, shot([5.6, 1.35, 10.2], [0.5, 2.5, 0], 37), shot([5, 1.25, 9.6], [0.8, 2.2, 0.6], 36), 5);
    hole.box.visible = false;
    hole.glow(0.44);
    s.lamp.position.set(0, 1.6, 0.4);
    s.lamp.color.set('#ffb23a');
    s.lamp.intensity = 34;
    const { loot } = hole;
    loot.set('air');
    loot.openTo = 0;
    loot.turn.identity();
    this.hit(1.1);
    this.sfx('boom', 0.8);
    this.sfx('coin', 0.7, 1, 0.1);
    this.sfx('coin', 0.6, 1.2, 0.3);
    this.wild(0.6);
    // (not too many: gold that turns in the air flickers)
    hole.coins.burst(at(0, -0.6, 0), 42, 13, 3.4, undefined, 2.6);
    hole.clods.burst(at(0, 0, 0), 44, 11, 5, undefined, 2.4);
    crew.forEach((a, i) => {
      const w = (i - 1) * 1.05 - 0.15;
      a.at(S(w) * (HOLE + 1.5), 0.1, -Math.cos(w) * (HOLE + 1.5), -w * 0.5);
      a.fig.mood('scream');
      a.fig.play('shock');
    });
    let step = 0;
    s.act = (t, dt) => {
      const b = 1.05;
      const { pos } = loot;
      if (t < b) {
        const u = t / b;
        pos.set(2.6 * u, lerp(-2.6, 0.02, u) + 4 * 5.2 * u * (1 - u), 5.6 * u);
        loot.turn.setFromEuler(new THREE.Euler(-t * 6.6, t * 2, t * 1.2));
        if (Math.random() < dt * 40) s.glow.emit(pos, { count: 2, jitter: 0.5, spread: 1, colors: ['#ffd76a', '#ffb43a'], size: [0.05, 0.14], life: [0.4, 0.9], gravity: 4 });
      } else {
        if (step === 0) {
          step = 1;
          loot.set('rest');
          loot.squashV = 9;
          loot.shiver = 0.5;
          pos.set(2.6, 0.02, 5.6);
          loot.yaw = 0.45;
          this.sfx('thud', 0.9);
          this.sfx('coin', 0.6, 0.8);
          s.lens.shake(0.5);
          hole.coins.burst(at(2.6, 0.8, 5.6), 12, 6, 3);
        }
        // "Is anybody there? … Oh no."
        if (t < 2) loot.yaw = 0.45 + 0.65 * S((t - b) * 7);
        loot.openTo = t < 2 ? 0.25 + 0.25 * S(t * 16) : 0.5;
        if (t >= 2) {
          if (step === 1) {
            step = 2;
            loot.set('run');
            loot.shiver = 0;
            this.sfx('squeak', 0.8, 1.5);
            this.sfx('step', 0.8);
          }
          const far = (t - 2) * 8.5;
          pos.set(2.6 + far * 0.93, Math.abs(S(t * 13)) * 0.14, 5.6 + far * 0.37);
          loot.yaw = 1.2;
          if (Math.random() < dt * 30) s.haze([pos.x, 0.2, pos.z], [0.6, 0.1, 0.6], ['#4a3826', '#5c4630'], 1, [0.5, 1.1], [0.5, 1], [-1, 0.4, 0]);
        }
        loot.upright(dt, 14);
      }
      // the others need a moment
      crew.forEach((a, i) => {
        const go = Math.max(0, t - 1.9 - i * 0.16);
        if (!go) return;
        if (a.fig.playing) {
          a.fig.play(null);
          a.use('spade');
          a.fig.mood(i === 1 ? 'effort' : 'happy');
          this.sfx('step', 0.5, 1 + i * 0.1);
        }
        const w = (i - 1) * 1.05 - 0.15;
        const [x, z] = [S(w) * (HOLE + 1.5), -Math.cos(w) * (HOLE + 1.5)];
        const far = go * 6.6;
        // round the hole, and after it
        const k = Math.min(1, far / 7.5);
        const e = far - 7.5 * k;
        const [mx, mz] = [3.4, 2.6 + i * 0.7];
        a.root.position.set(lerp(x, mx, k) + S(k * PI) * 0.9 + e * 0.93, 0.05, lerp(z, mz, k) + e * 0.37);
        a.root.rotation.y = k < 1 ? Math.atan2(mx - x, mz - z) : 1.2;
        this.stride(a, far, 1);
        a.fig.arms[0].rotation.set(-2.7 + 0.2 * S(far * 2), 0, -0.3);
      });
    };
    await script.pause(3.5);
    await this.on(2);
  }

  // ── De kørte … for stærkt. ──

  private async drive(): Promise<void> {
    const { road } = this;
    const { tub, chair, duck } = road;
    await this.card('drive', V.drive, MOODS.card('#ff6a2a'), ['#ff9a4a', '#ff5a1a']);
    // straight at us, with the sun in the back
    let s = this.cut(road, MOODS.dusk([-1, 0.13, -0.2]), shot([-51, 1, 3.6], [-60, 1.5, 0], 34));
    road.ramp.visible = false;
    road.speed = 20;
    tub.board(this.kid(2));
    chair.board(this.adult(1));
    tub.burn = chair.burn = 1;
    this.kid(2).fig.mood('happy');
    this.adult(1).fig.mood('effort');
    tub.body.rotation.set(0, 0, 0);
    chair.body.rotation.set(0, 0, 0);
    const lead = (t: number) => -60 + 20 * t;
    s.act = (t, dt) => {
      const x = lead(t);
      const push = smoothstep(t, 0.9, 2.2);
      tub.root.position.set(x, 0, 1.5 + 0.35 * S(t * 3.1));
      chair.root.position.set(x - 3.6 + push * 4.2, 0, -1.7 + 0.4 * S(t * 2.6 + 1));
      for (const r of [tub, chair]) {
        const w = r === tub ? 3.1 : 2.6;
        r.steer = 0.4 * S(t * w + (r === tub ? 1.6 : 2.6));
        r.root.rotation.set(0, PI / 2 - r.steer * 0.12, 0);
        r.body.rotation.set(0.02 * S(t * 23), 0, -r.steer * 0.12 + 0.015 * S(t * 31));
        r.body.position.y = 0.03 * S(t * 27 + w);
        if (Math.random() < dt * 34) s.haze([r.root.position.x - 2.6, 0.3, r.root.position.z], [0.6, 0.2, 1.6], ['#8a5a38', '#a86a3c', '#6d4530'], 1, [1, 2.4], [0.7, 1.5], [6, 0.9, 0]);
        if (Math.random() < dt * 30) s.glow.emit(at(r.root.position.x - 1.6, 0.12, r.root.position.z + (Math.random() - 0.5) * 1.8), { count: 1, spread: 1.4, vel: v0.set(4, 2, 0), colors: ['#ffd98a', '#ff8a3a'], size: [0.04, 0.1], life: [0.2, 0.5], gravity: 9 });
      }
      duck.position.copy(tub.root.position).add(v0.set(-1.7, 1.75 + 0.05 * S(t * 25), 0.55));
      duck.rotation.set(0, 0.5 * S(t * 4), 0.1 * S(t * 19));
    };
    s.lens.follow((q) => {
      const x = lead(s.t);
      const k = clamp(s.t / 3, 0, 1);
      q.pos.set(x + lerp(9.8, 7.8, k), lerp(0.75, 1.15, k), lerp(4.4, 1.2, k));
      q.look.set(x + 0.2, 1.45, 0);
      q.fov = 34;
    }, 60);
    this.hit(0.9);
    this.wild(0.6);
    this.sfx('whoosh', 0.6, 0.7);
    this.sfx('horn', 0.4, 1.2, 0.5);
    await this.beat(5);

    // the ramp
    s = this.cut(road, MOODS.dusk([0.1, 0.3, -1], 0.21), shot([13.5, 0.85, 14.5], [13.5, 5.6, 0], 41), shot([17, 0.8, 13.5], [17.2, 5.3, 0], 41), 4.4);
    road.ramp.visible = true;
    tub.board(this.kid(2));
    chair.board(this.adult(1));
    this.kid(2).hold({ a0: [-2.9, 0.5], a1: [-2.9, 0.5], l0: [-1.42, 0.12], l1: [-1.42, 0.12], hx: -0.2 }, true);
    this.kid(2).fig.mood('star');
    this.adult(1).fig.mood('scream');
    road.speed = 9;
    tub.steer = chair.steer = 0;
    s.slow = 0.3;
    /** Along the ramp and through the air; `late` = seconds behind. */
    const fly = (r: typeof tub, t: number, z: number, lazy: number) => {
      const G = 14;
      const u = Math.max(0, t);
      const up = 7.6 * lazy;
      const x = 7.9 + 15 * t;
      const y = t < 0 ? 2.93 + (x - 7.9) * 0.322 : 2.93 + up * u - (G / 2) * u * u;
      r.root.position.set(x, Math.max(0, y), z);
      const nose = t < 0 ? 0.312 : 0.312 + 0.12 * u - 0.55 * u * u;
      r.root.rotation.set(0, 0, 0);
      r.root.rotateY(PI / 2);
      r.root.rotateX(-nose);
      r.body.rotation.set(0, 0, 0.1 * S(u * 5));
      r.body.position.y = 0.12 * clamp(u * 4, 0, 1);
    };
    s.act = (t, dt) => {
      const k = t - 0.16;
      fly(tub, k, 1.3, 1);
      fly(chair, k - 0.4, -1.9, 1.1);
      const q = Math.max(0, k);
      // the duck has never flown before
      duck.position.set(tub.root.position.x - 1.9 - q * 1.2, tub.root.position.y + 1.8 + 1.8 * q - 0.3 * q * q, 1.7);
      duck.rotation.set(q * 3, q * 2.2, q * 4.5);
      if (k > 0 && Math.random() < dt * 170) s.bits.emit(at(tub.root.position.x - 1.2 + Math.random(), tub.root.position.y + 1.3, 1.3 + (Math.random() - 0.5)), { count: 1, spread: 1.6, vel: v0.set(9, 2.5, 0), colors: ['#eaf7ff', '#bfe4ff', '#ffffff'], size: [0.07, 0.2], life: [0.6, 1.3], gravity: 12 });
    };
    this.hit(0.8);
    this.sfx('launch', 0.8, 0.6);
    this.sfx('wave', 0.6, 0.6);
    await this.beat(8);

    // and down again. In front of somebody who has put his camera on the ground.
    s = this.cut(road, MOODS.dusk([-1, 0.16, -0.12]), shot([42, 0.42, 2.6], [32, 1.7, 0.4], 40));
    road.speed = 18;
    tub.board(this.kid(2));
    chair.board(this.adult(1));
    s.lens.sway = 0.02;
    let done = 0;
    s.act = (t, dt) => {
      const drop = (r: typeof tub, late: number, z: number) => {
        const q = t - late;
        r.root.visible = q > -0.3;
        const x = 32 + q * 21;
        r.root.position.set(x, q < 0 ? 0.5 * 26 * q * q + 1.2 * -q : Math.abs(S(q * 9)) * 0.28 * Math.exp(-q * 5), z);
        r.root.rotation.set(0, PI / 2, 0);
        r.body.rotation.set(q < 0 ? -0.12 : 0.1 * Math.exp(-q * 8), 0, 0);
        if (q > 0 && q < 0.5 && Math.random() < dt * 130) s.glow.emit(at(x - 1, 0.1, z + (Math.random() - 0.5) * 2), { count: 2, spread: 3, vel: v0.set(10, 4, 1), colors: ['#ffe9a0', '#ffb43a', '#ff7a2a'], size: [0.05, 0.14], life: [0.3, 0.7], gravity: 14 });
        return q;
      };
      if (drop(tub, 0.22, 0.2) > 0 && done === 0) {
        done = 1;
        s.lens.shake(0.5);
        this.sfx('crunch', 0.8);
        this.sfx('boom', 0.6, 1.2);
        this.sfx('whoosh', 0.8, 0.8, 0.25);
        for (let i = 0; i < 10; i++) s.haze([31, 0.3, 0.5], [3, 0.3, 4], ['#8a5a38', '#a86a3c'], 1, [1.4, 3], [0.8, 1.6], [5, 1, 0]);
      }
      if (drop(chair, 0.62, -2.9) > 0 && done === 1) {
        done = 2;
        s.lens.shake(0.35);
        this.sfx('boom', 0.5, 1.4);
        this.sfx('whoosh', 0.7, 0.7, 0.25);
      }
      // the duck always lands on its bottom
      const q = clamp(t - 1.0, 0, 9);
      const hops = [0, 0.42, 0.76, 1.02, 1.2];
      const i = Math.max(0, hops.filter((h) => q >= h).length - 1);
      const len = (hops[i + 1] ?? hops[i] + 0.12) - hops[i];
      const u = clamp((q - hops[i]) / len, 0, 1);
      const hop = i < 4 ? 4 * u * (1 - u) * len * len * 5.4 : 0;
      const x = lerp(33.2, 39.0, Math.min(1, q / 1.2));
      duck.position.set(x, 0.02 + (q ? hop : 9), lerp(0.3, 1.95, Math.min(1, q / 1.2)));
      duck.rotation.set(0, lerp(3, -0.3, Math.min(1, q / 1.2)), hop * 0.4);
      const squash = 1 - 0.3 * Math.max(0, S(clamp((q - hops[i]) * 14, 0, PI))) * (q ? 1 : 0);
      duck.scale.set(0.55 / Math.sqrt(squash), 0.55 * squash, 0.55 / Math.sqrt(squash));
      if (q > 0 && done < 3 + i) {
        done = 3 + i;
        this.sfx('squeak', 0.9 - i * 0.12, 1 + i * 0.12);
      }
    };
    await this.beat(6);
    await this.on(2);
    duck.scale.setScalar(0.55);
  }

  // ── De kastede … med alt. ──

  private async toss(): Promise<void> {
    const { hall, script } = this;
    const { down, pillow } = hall;
    await this.card('toss', V.toss, MOODS.card('#8fb0ff'), ['#c8d8ff', '#8fb0ff']);
    const [a, b] = [this.kid(3), this.adult(2)];
    const s = this.cut(hall, MOODS.moonlight, shot([4.6, 2.5, 3.4], [-1.6, 1.65, 0], 37), shot([4.1, 2.3, 3], [-0.4, 1.75, 0], 35), 1.6);
    a.at(-7.5, 0, 0, PI / 2);
    b.at(1.9, 0, 0, -PI / 2);
    a.fig.mood('effort');
    b.fig.mood('neutral');
    b.hold({ a0: [-0.5, 0.3], a1: [-0.5, 0.3], hy: -0.2 }, true);
    const HIT = 1.2;
    const BIG = 0.66;
    /** The cushion, right in front of the face, wherever that is just now. */
    const press = (gap: number, spin = 0): void => {
      b.fig.head.localToWorld(pillow.position.set(0, 0.42, 0.44 + gap));
      b.fig.head.getWorldQuaternion(pillow.quaternion);
      pillow.quaternion.multiply(q0.setFromAxisAngle(RIGHT, PI / 2)).multiply(q0.setFromAxisAngle(UP, spin));
    };
    const off = at(0, 0, 0);
    let stuck = true;
    s.act = (t, dt) => {
      // a run, a jump, and all the strength there is
      const run = Math.min(t, 0.62);
      const air = clamp((t - 0.62) / 0.95, 0, 1);
      a.root.position.set(-7.5 + run * 6.4 + air * 1.7, 4 * 1.05 * air * (1 - air), 0);
      if (t < 0.62) {
        this.stride(a, run * 6.4, 1);
        a.fig.arms[0].rotation.set(-2.9, 0, -0.25);
      } else if (t < HIT + 0.35) {
        const w = clamp((t - 0.82) / 0.16, 0, 1);
        a.hold({ a0: [lerp(-3.5, -1.15, w), 0.1], a1: [-0.7, 0.9], l0: [-0.9, 0.12], l1: [0.75, 0.12], rx: lerp(-0.2, 0.32, w), hx: -0.12 }, true);
      }
      if (t < HIT) {
        const hand = a.fig.arms[0].localToWorld(v1.set(0, -0.72, 0.1));
        const u = clamp((t - 0.93) / (HIT - 0.93), 0, 1);
        press(0.3, (1 - u) * 3);
        pillow.position.lerp(hand, 1 - u);
        pillow.scale.setScalar(BIG);
        return;
      }
      const q = t - HIT;
      // heels up, arms out: that's where time stops
      const lean = smoothstep(q, -0.03, 0.12);
      const fly = Math.max(0, q - 0.22);
      b.root.position.set(1.9 + 0.3 * lean + fly * 13, 0.16 * lean + Math.max(0, fly * 3.4 - fly * fly * 7), 0);
      b.hold({ rx: -0.52 * lean - fly * 3.4, hx: 0.3 * lean, a0: [-0.5 - 0.95 * lean, 0.3 + 0.75 * lean], a1: [-0.5 - 0.6 * lean, 0.3 + 1.0 * lean], l0: [-1.05 * lean, 0.25], l1: [-0.5 * lean, 0.35] }, true);
      if (q < 0.24) {
        const flat = 0.5 * Math.exp(-q * 5);
        press(0.3 * (1 - flat));
        pillow.scale.set(BIG * (1 + 0.3 * flat), BIG * (1 - flat), BIG * (1 + 0.3 * flat));
        off.copy(pillow.position);
      } else {
        // … and then it can't hold on any more
        if (stuck) {
          stuck = false;
          pillow.scale.setScalar(BIG);
        }
        const go = q - 0.24;
        pillow.position.set(off.x - go * 1.6, Math.max(0.3, off.y + go * 2.6 - go * go * 9), off.z + go * 0.8);
        pillow.rotation.set(go * 3, go * 2, PI / 2 + go * 4);
      }
    };
    this.hit(0.8);
    this.sfx('step', 0.5);
    this.sfx('step', 0.5, 1.1, 0.25);
    this.sfx('whoosh', 0.7, 1.2, 0.8);
    await script.pause(HIT - 0.012);

    // now nothing moves. Except us.
    s.act(HIT + 0.012, 0);
    const bang = pillow.position.clone();
    // (a burst goes upwards by itself: these also go down and out to all sides)
    // (and not more than one can fly past slowly: white on dark flickers when it's quick)
    down.burst(bang, 52, 15, 0.36, ['#e8edfb', '#d6def2'], at(-9, -17, 0));
    down.burst(bang, 48, 13, 0.3, ['#e8edfb', '#d6def2'], at(-7, -38, 0));
    down.burst(bang, 40, 5, 0.3, ['#f4f7ff'], at(-3, -8, 0));
    b.fig.mood('dizzy');
    a.fig.mood('star');
    await script.pause(0.1);
    s.slow = 0.012;
    s.view.fx.chroma = 0.5;
    this.sfx('freeze', 0.8, 0.7);
    this.sfx('slap', 0.9);
    this.sfx('hum', 0.7, 0.5);
    this.wild(0.1);
    s.lens.follow((q) => {
      const k = E.inOutSine(clamp((this.clock - began) / 4, 0, 1));
      const w = 0.4 - 1.65 * k;
      const r = 7.9 - 1.1 * S(k * PI);
      q.pos.set(0.5 + S(w) * r, 1.75 + 0.9 * S(k * PI), Math.cos(w) * r);
      q.look.set(0.55, 1.62, 0);
      q.fov = 33;
    }, 18);
    const began = this.clock;
    await script.pause(3.95);
    // and there time is again
    s.slow = 1;
    this.hit(1);
    this.wild(0.62);
    this.sfx('boom', 0.8, 1.1);
    this.sfx('whoosh', 0.7, 0.9, 0.05);
    this.sfx('crunch', 0.6, 0.8, 0.5);
    s.lens.cut(shot([0.8, 1.3, 8.8], [0.9, 1.55, 0], 35), shot([-0.9, 1.25, 6.4], [-1.35, 1.35, 0], 32), 1.1, E.inOutCubic);
    await script.pause(0.55);
    a.at(a.root.position.x, 0, 0, 0.35);
    a.fig.mood('smug');
    s.act = null;
    a.fig.play('dab');
    this.sfx('cheer', 0.5);
    b.root.visible = false;
    pillow.position.set(1.4, 0.28, 0.7);
    pillow.rotation.set(0.1, 0.6, 0.08);
    await this.on(2);
    await this.beat(1);
    pillow.position.y = -9;
  }

  // ── Og de tørrede … ikke op efter sig. ──

  private async paint(): Promise<void> {
    const { white, script } = this;
    await this.card('paint', V.paint, MOODS.card('#ff4fb0'), ['#ff8ad0', '#ffd23f', '#5ad8ff']);
    this.wild(0.1);
    const p = this.adult(0);
    let s = this.cut(white, MOODS.white, shot([3.75, 1.66, 4.45], [0, 1.44, 1.15], 31), shot([3.55, 1.62, 4.3], [0, 1.4, 1.2], 30), 2.4);
    const tool = p.props.get('brush')!;
    const ink = CONFIG.teams[p.who.team].color;
    tool.rotation.set(0, 0, 0);
    p.at(0, 0, 0, 0.06);
    p.use('brush');
    p.hold({ a0: [-1.32, 0.02], a1: [-0.7, 0.55], hx: 0.12, hy: 0.05 }, true);
    p.fig.mood('effort');
    // one drop. One.
    const { drip } = white;
    drip.material.color.set(ink);
    drip.visible = true;
    const LET = 0.95;
    const tip = at(0, 0, 0);
    let wet = false;
    s.act = (t) => {
      const q = t - LET;
      if (q < 0) tool.localToWorld(tip.set(0, -1.87, 0));
      const k = smoothstep(t, 0.2, LET);
      drip.scale.set(0.075 * k, 0.075 * k * (q < 0 ? 0.7 + 0.5 * k : 1.35), 0.075 * k);
      drip.position.set(tip.x, tip.y - 0.1 * k - 7.5 * Math.max(0, q) ** 2, tip.z);
      if (wet || drip.position.y > 0.06) return;
      wet = true;
      drip.visible = false;
      white.spill(tip.x, tip.z, 0.3, ink);
      this.sfx('plop', 1, 1.1);
    };
    await script.pause(LET);
    s.lens.go(shot([2.9, 0.95, 5.1], [tip.x, 0.06, tip.z], 28), 0.5, E.inOutCubic);
    await script.pause(1.35);
    drip.visible = false;

    // "Nobody saw that."
    s = this.cut(white, MOODS.white, shot([0, 1.6, 9.7], [0, 1.28, 0], 33), shot([0, 1.6, 9.2], [0, 1.28, 0], 33), 3);
    p.at(0, 0, -0.6);
    p.use('brush');
    p.hold({ a0: [-1.22, 0.3], hx: 0.42 }, true);
    p.fig.mood('neutral');
    await script.pause(0.75);
    // (well hidden, one would think)
    p.hold({ a0: [0.62, -0.12], a1: [0.62, -0.12], hx: -0.05 }, false, 14);
    void this.glide(0.24, (k) => tool.rotation.set((PI - 0.62) * k, 0, 0.2 * k));
    p.fig.mood('smug');
    this.sfx('whistle', 0.35, 1);
    await script.pause(0.85);

    // Yes, somebody did.
    this.wild(0.62);
    p.fig.mood('scream');
    p.hold({ a0: [-1.2, 1.5], a1: [-1.2, 1.5], l0: [0, 0.4], l1: [0, 0.4], hx: -0.2 }, true);
    tool.rotation.set(0, 0, 0);
    s.view.fx.chroma = 0.3;
    s.lens.shake(0.4);
    this.sfx('splat', 1, 0.8);
    this.sfx('splash', 0.9);
    this.sfx('boom', 0.7);
    const sliders = [this.kid(0), this.kid(1), this.kid(3)].filter((a, i, l) => l.indexOf(a) === i && a !== p);
    sliders.forEach((a, i) => {
      a.at(-12 - i * 3.2, 0.32, 3.4 - i * 1.7, PI / 2);
      a.hold({ rx: 1.45, hx: -1.1, a0: [-2.9, 0.4], a1: [-2.9, 0.4], l0: [0.1, 0.25], l1: [-0.1, 0.25] }, true);
      a.fig.mood('star');
    });
    let n = 0;
    s.act = (t, dt) => {
      const tt = t - 1.6;
      // from both sides, and from above (each of them big and slow enough to be seen: many small ones flicker)
      if (Math.random() < dt * 8 && tt < 2.2) {
        const side = Math.random() < 0.5 ? -1 : 1;
        const ink = n++ % PAINT.length;
        white.strand(at(side * 7.5, 0.8 + Math.random() * 3, Math.random() * 5 - 3.4), v0.set(-side * (7 + Math.random() * 6), 3.4 + Math.random() * 3.6, Math.random() * 2 - 1), 0.17 + Math.random() * 0.12, ink);
        if (n % 3 === 1) white.drops.crown(at(side * (3 + Math.random() * 3.5), 0.3 + Math.random() * 1.5, -2.5 + Math.random() * 4), 8, 6.5, 0.12, PAINT[ink], ink, 1.1);
      }
      sliders.forEach((a, i) => {
        const x = -12 - i * 3.2 + Math.max(0, tt) * 13;
        const z = 3.4 - i * 1.7;
        a.root.position.set(x, 0.3 + 0.03 * S(t * 30), z);
        a.root.rotation.z = 0.05 * S(t * 9 + i);
        if (Math.random() < dt * 40) white.spill(x - 1.2, z + (Math.random() - 0.5) * 0.5, 0.55 + Math.random() * 0.4, PAINT[i * 2]);
        if (Math.random() < dt * 26) white.drops.throw(at(x - 0.4, 0.3, z), v0.set(-2 + Math.random() * 3, 3 + Math.random() * 3, Math.random() * 4 - 2), 0.06 + Math.random() * 0.09, PAINT[i * 2], -1);
      });
    };
    await script.pause(1.15);
    white.hit();
    this.sfx('splat', 0.9, 1.1);
    this.sfx('splat', 0.8, 0.9, 0.12);
    await script.pause(0.85);
    white.hit(true);
    for (let i = 0; i < 6; i++) this.sfx('splat', 0.9, 0.8 + Math.random() * 0.5, i * 0.06);
    await script.pause(0.62);
    await this.on(1);
    white.clean();
  }

  // ── De blinkede … for tidligt. ──

  private async duel(): Promise<void> {
    const { west, script, screen } = this;
    await this.card('duel', V.duel, MOODS.card('#ff8a3a'), ['#ffb46a', '#ff7a2a']);
    await this.music('duel', 0.3, 96);
    const [a, b] = [this.kid(1), this.adult(1)];
    let s = this.cut(west, MOODS.sunset, shot([0.02, 0.36, 7.4], [0, 1.15, -8], 36), shot([0.02, 0.34, 7.1], [0, 1.2, -8], 33), 4);
    const pair = () => {
      a.at(0, 0, 5.4, PI);
      b.at(0, 0, -8.5, 0);
      for (const q of [a, b]) {
        q.hold({ a0: [-0.35, 0.55], a1: [-0.35, 0.55], l0: [0.04, 0.44], l1: [-0.04, 0.44], hx: 0.05 }, true);
        q.fig.mood('stern');
      }
    };
    pair();
    s.act = (t, dt) => {
      // whose ball of yarn is that?
      const x = -7 + t * 3.4;
      west.yarn.position.set(x, 0.82 + Math.abs(S(t * 4)) * 0.4, -2.2);
      west.yarn.rotation.z = -x / 0.82;
      for (const [i, q] of [a, b].entries()) for (const h of [0, 1] as const) q.fig.arms[h].rotation.x = -0.35 + 0.1 * S(t * 23 + i + h * 2);
      if (Math.random() < dt * 9) s.haze([0, 0.3, -4], [18, 0.4, 8], ['#a8683a', '#c07a42'], 1, [1.4, 3.4], [2, 4], [1.8, 0.05, 0]);
    };
    await this.beat(5);

    // eyes
    const eyes = (q: Actor, far = 3.2): void => {
      const head = q.root.position.clone().add(v0.set(0, 1.86 * q.size, 0));
      const dir = q === a ? -1 : 1;
      s = this.cut(west, q === a ? MOODS.faceAway : MOODS.sunsetFace, shot([head.x + 0.12, head.y, head.z + dir * far], [head.x, head.y + 0.02, head.z], 17), shot([head.x + 0.05, head.y, head.z + dir * (far - 0.25)], [head.x, head.y + 0.02, head.z], 16), 2);
      pair();
      west.yarn.position.y = -9;
      screen.strip(0.62);
    };
    const close: [Actor, number][] = [[b, 3], [a, 2], [b, 2], [a, 1], [b, 1], [a, 1]];
    for (const [q, n] of close) {
      eyes(q);
      this.sfx('drum', 0.5, 0.8);
      await this.beat(n);
    }
    eyes(b, 2.9);
    await this.beat(1);
    // … oh no
    b.fig.mood('blink');
    this.sfx('plop', 0.7, 0.8);
    await script.pause(0.28);
    screen.black(1);
    this.show.audio.setMusic(null, 0.02);
    this.sfx('whip', 0.9);
    this.sfx('svup', 0.9);
    this.sfx('splat', 1, 0.9, 0.18);
    this.sfx('boing', 0.7, 0.9, 0.24);
    await script.pause(0.75);

    screen.strip(0);
    s = this.cut(west, MOODS.sunset, shot([2.6, 1.35, -3.2], [-0.05, 1.5, -8.5], 29), shot([2.4, 1.3, -3.6], [-0.05, 1.35, -8.5], 29), 3);
    west.yarn.position.y = -9;
    b.at(0, 0, -8.5, 0.35);
    b.fig.mood('dizzy');
    b.hold({ a0: [0.05, 0.12], a1: [0.05, 0.12] }, true);
    this.mark.root.visible = true;
    await script.pause(0.95);
    // stiff as a board
    this.sfx('crane', 0.5, 0.6);
    await this.glide(0.85, (k) => b.hold({ a0: [0.05, 0.12], a1: [0.05, 0.12], rx: -1.5 * k, y: 0.16 * k }, true), E.inQuad);
    this.sfx('thud', 1);
    this.sfx('boom', 0.5, 1.5);
    s.lens.shake(0.5);
    for (let i = 0; i < 12; i++) s.haze([(i % 2 ? 1 : -1) * 0.9, 0.15, -9.6], [0.8, 0.1, 2.6], ['#8a5230', '#a0622e', '#74452a'], 1, [0.5, 1.2], [0.7, 1.4], [(i % 2 ? 1 : -1) * (1 + Math.random() * 2.4), 0.5, 0.2]);
    await script.pause(0.95);
    this.screen.black(1);
    this.mark.root.visible = false;
    await this.music('trailer', 0.35, 120);
  }

  // ── … and the treasure would like its gold back ──

  /** Nobody says anything here. That's the worst of it. */
  private async behind(): Promise<void> {
    const { hole, script, screen } = this;
    const { loot } = hole;
    this.wild(0.1);
    /** By the hole, long after everybody ought to have gone home. */
    const night = (mood: Mood, from: Shot, to: Shot, secs: number): Studio => {
      const s = this.cut(hole, mood, from, to, secs);
      hole.box.visible = false;
      hole.glow(0.06);
      s.lamp.position.set(0, 2.6, -2.2);
      s.lamp.color.set('#ff3048');
      s.lamp.intensity = 34;
      return s;
    };
    const fog = (n: number) => this.s.haze([0, 0.35, 0], [18, 0.4, 9], ['#1f6a5c', '#2a7f78', '#174a58'], n, [2, 4.4], [2.5, 5], [0.5, 0.05, 0.1]);
    const drift = (dt: number) => {
      if (Math.random() < dt * 16) fog(1);
    };

    // there's still somebody at home
    let s = night(MOODS.haunted, shot([-3.1, 1.25, 8.2], [0, 0.75, 0], 33), shot([-2.3, 1.15, 6.9], [0, 0.85, 0], 32), 4.6);
    fog(16);
    s.act = (_t, dt) => drift(dt);
    screen.black(1);
    void this.glide(0.9, (k) => screen.black(1 - k), E.linear);
    const [DEEP_DOWN, EYES] = [-2.6, -0.75];
    loot.set('rest');
    loot.shiver = loot.openTo = 0;
    loot.turn.identity();
    loot.pos.set(0, DEEP_DOWN, 0);
    const rise = (from: number, to: number, ease: (k: number) => number) => void this.glide(0.45, (k) => (loot.pos.y = lerp(from, to, k)), ease);
    const look = (from: number, to: number) => {
      void this.glide(0.22, (k) => loot.turn.setFromAxisAngle(UP, lerp(from, to, k)));
      this.sfx('clack', 0.4, 0.75);
    };
    await script.pause(0.9);
    this.sfx('squeak', 0.4, 0.4);
    rise(DEEP_DOWN, EYES, E.outCubic);
    await script.pause(0.75);
    look(0, -0.6);
    await script.pause(0.5);
    look(-0.6, 0.5);
    await script.pause(0.55);
    rise(EYES, DEEP_DOWN, E.inQuad);
    this.sfx('riser', 0.5);
    await script.pause(0.6);
    await this.on(1);

    // they have no idea
    const pair = [this.kid(2), this.adult(2)];
    const [X, Z] = [1.55, 7.4];
    s = night(MOODS.haunted, shot([0, 1.55, Z + 6.2], [0, 1.65, Z - 2.4], 31), shot([0, 1.6, Z + 5.1], [0, 1.75, Z - 2.4], 38), 4.5);
    fog(12);
    pair.forEach((a, i) => {
      a.at(i ? X : -X, 0, Z, i ? -0.18 : 0.18);
      a.fig.mood('happy');
      a.fig.play(i ? 'floss' : 'cheer');
    });
    this.sfx('cheer', 0.4);
    this.sfx('coin', 0.6);
    hole.coins.burst(at(0, 1, Z), 16, 7, 2.2, undefined, 4);
    // it looks up, climbs out, and comes on tiptoe
    loot.turn.identity();
    const STEPS = 3;
    let heard = 0;
    s.act = (t, dt) => {
      drift(dt);
      const hop = clamp((t - 1.05) / 0.35, 0, 1);
      const walk = STEPS * E.inOutSine(clamp((t - 1.45) / 1.35, 0, 1));
      hole.creep = walk;
      loot.pos.set(0, lerp(DEEP_DOWN, EYES, smoothstep(t, 0.15, 0.6)) + 1.6 * hop + 2.6 * hop * (1 - hop) + 0.1 * Math.abs(S(walk * PI)), 2.7 * hop + 0.87 * walk);
      loot.openTo = 0.2 * smoothstep(t, 2.4, 3.2);
      if (hop === 1 && heard <= walk) this.sfx('step', 0.5, 0.7 + 0.05 * heard++);
    };
    await script.pause(2.35);
    const [a, b] = pair;
    a.fig.play(null);
    a.hold({ a0: [-2.6, 0.4], a1: [-2.6, 0.4] }, false, 5);
    a.fig.mood('neutral');
    this.wild(0.02);
    await script.pause(0.5);
    b.fig.play(null);
    b.hold({ a0: [-0.4, 0.3], a1: [-0.4, 0.3] }, false, 5);
    b.fig.mood('neutral');
    await script.pause(0.45);
    // one looks at the other, and then nobody wants to look back
    a.hold({ hy: 0.75, a0: [-0.2, 0.15], a1: [-0.2, 0.15] }, false, 6);
    b.hold({ hy: -0.75, a0: [-0.2, 0.15], a1: [-0.2, 0.15] }, false, 6);
    await script.pause(0.6);
    loot.squashV = 7;
    this.sfx('clack', 0.9, 0.7);
    await script.pause(0.4);
    for (const [q, x] of [[a, -X], [b, X]] as const) {
      const y = 1.75 * q.size;
      s = night(MOODS.scream, shot([x, y, Z + 2.7], [x, y + 0.07, Z], 27), shot([x, y, Z + 2.1], [x, y + 0.07, Z], 30), 0.8);
      q.at(x, 0, Z);
      q.fig.mood('scream');
      q.hold({ a0: [-2.35, -0.25], a1: [-2.35, -0.25], hx: -0.12 }, true);
      loot.pos.set(x, 0.85, Z - 2);
      s.act = (t) => {
        q.fig.body.position.x = 0.014 * S(t * 34);
        loot.openTo = 0.5 + 0.3 * t;
      };
      this.hit(0.9);
      this.sfx('ooh', 0.9, x < 0 ? 1.7 : 1.2);
      this.sfx('squeak', 0.7, x < 0 ? 1.6 : 1.1);
      await script.pause(0.8);
    }
    // … and shut
    screen.black(1);
    hole.creep = null;
    loot.set('off');
    this.sfx('clack', 1, 0.6);
    this.sfx('crunch', 0.9, 0.8);
    this.sfx('raspberry', 0.5, 0.5, 0.6);
    await script.pause(1.1);
    await this.on(2);
  }

  // ── what people say about it ──

  private async reviews(): Promise<void> {
    const { screen, dark, script } = this;
    this.wild(0.8);
    await this.on(2);
    const clips = [() => this.clipRidge(), () => this.clipHall(), () => this.clipRoad()];
    for (const [i, r] of T.reviews.entries()) {
      const mood = MOODS.card(['#ffc24a', '#8a8fa8', '#ff8a4a'][i % 3]);
      const s = this.cut(dark, mood, shot([0, 0, 16], [0, 0, 0], 34), shot([0, 0, 15], [0, 0, 0], 34), 3);
      dark.show(null);
      s.act = (_t, dt) => this.embers(dt, ['#ffd76a', '#ffb43a']);
      this.hit(0.7);
      screen.review(r);
      await this.beat(4);
      clips[i % clips.length]();
      this.hit(0.6);
      await this.beat(i ? 2 : 3);
    }

    // the man behind it all
    this.heroKurt();
    this.hit(0.8);
    await this.voice(V.from);
    // (nobody has forgotten it)
    screen.boring(true);
    this.show.audio.setMusic(null, 0.02);
    this.sfx('scratch', 0.9);
    this.sfx('crickets', 0.6, 1, 0.5);
    await script.pause(2.1);
    screen.boring(false);
    await this.music('trailer', 1, 120);

    // everything at once (but nobody gets dizzy: each picture may be looked at)
    const all: [() => void, number][] = [
      [() => this.clipDuck(), 2],
      [() => this.clipLeap(), 1.5],
      [() => this.clipChest(), 1.5],
      [() => this.clipPaint(), 2],
      [() => this.clipYarn(), 1.5],
      [() => this.clipHall(), 1.5],
      [() => this.clipJump(), 2],
    ];
    for (const [fn, n] of all) {
      fn();
      this.zoom = 0.1;
      this.sfx('drum', 0.7, n < 2 ? 1.2 : 1);
      await this.beat(n);
    }
    screen.black(1);
    this.show.audio.setMusic(null, 0.05);
    this.white.clean();
  }

  /** Along the ridge, in front of the moon: the treasure, and those who would like to have it. */
  private clipRidge(): void {
    const { ridge, crew } = this;
    const s = this.cut(ridge, MOODS.ridge, shot([-2, 2.1, 26], [-1, 7.4, 0], 27), shot([2, 2.1, 26], [1, 7.4, 0], 27), 2.5);
    crew.forEach((a) => {
      a.at(0, 0, 0, PI / 2);
      a.fig.mood('happy');
    });
    s.act = (t, dt) => {
      this.snowstorm(dt);
      crew.forEach((a, i) => {
        const x = -9.4 + i * 1.7 + t * 6;
        a.root.position.set(x, ridge.height(x, 0) + Math.abs(S(t * 9 + i)) * 0.22, 0);
        this.stride(a, t * 6 + i, 1);
        for (const h of [0, 1] as const) a.fig.arms[h].rotation.x = -2.7 + 0.35 * S(t * 17 + i + h * 2);
      });
    };
  }

  /** Everybody against everybody. */
  private clipHall(): void {
    const { hall, crew } = this;
    const s = this.cut(hall, MOODS.moonlight, shot([-4.6, 0.7, 7.4], [0, 2.1, 0], 40), shot([-2.4, 0.7, 8], [0, 2.1, 0], 40), 2.4);
    s.slow = 0.45;
    hall.pillow.position.set(0.8, 3.4, 1.6);
    hall.pillow.rotation.set(0.4, 0.3, 0.9);
    hall.down.burst(at(0, 2.4, 0), 200, 9, 0.6, ['#ffffff', '#eef3ff']);
    crew.forEach((a, i) => {
      const w = (i / crew.length) * PI * 2;
      a.at(S(w) * 2.7, 0, Math.cos(w) * 1.9 - 0.4, w + PI + 0.4);
      a.fig.mood(i % 2 ? 'happy' : 'star');
      a.fig.beat = i * 0.37;
      a.fig.play((['cheer', 'jump', 'laugh'] as const)[i % 3]);
    });
    s.act = (t, dt) => {
      hall.pillow.rotation.x += dt * 3;
      hall.pillow.position.x = 0.8 + t * 1.8;
    };
  }

  private clipRoad(): void {
    const { road } = this;
    const { tub, chair, duck } = road;
    const s = this.cut(road, MOODS.dusk([-1, 0.13, 0.25]), shot([-51, 1, 3.6], [-60, 1.5, 0], 34));
    road.ramp.visible = false;
    road.speed = 22;
    chair.board(this.adult(1));
    tub.board(this.kid(2));
    this.adult(1).fig.mood('scream');
    this.kid(2).fig.mood('happy');
    chair.burn = tub.burn = 1;
    duck.position.y = -9;
    s.act = (t, dt) => {
      const x = 40 + 22 * t;
      chair.root.position.set(x, 0, 0);
      chair.root.rotation.set(0, PI / 2, 0);
      // on two wheels
      chair.root.rotateZ(0.34 + 0.05 * S(t * 9));
      chair.root.position.y = 0.32;
      tub.root.position.set(x - 6, 0, -2.6);
      tub.root.rotation.set(0, PI / 2, 0);
      if (Math.random() < dt * 40) s.haze([x - 2.6, 0.3, 0], [0.6, 0.2, 1.6], ['#8a5a38', '#a86a3c'], 1, [1, 2.4], [0.7, 1.5], [6, 0.9, 0]);
    };
    s.lens.cut(shot([48.5, 0.9, -2], [40, 1.7, 0], 32));
    s.lens.follow((q) => {
      const x = 40 + 22 * s.t;
      q.pos.set(x + 8.2, 0.8, -2 + s.t);
      q.look.set(x, 1.75, 0);
      q.fov = 32;
    }, 60);
  }

  /** It has never been so high up. */
  private clipDuck(): void {
    const { road } = this;
    const { duck, tub, chair } = road;
    const s = this.cut(road, MOODS.dusk([0.05, 0.24, -1], 0.2), shot([0, 6.2, 6.6], [0, 7.3, 0], 34), shot([0.4, 6.4, 5.2], [0, 7.2, 0], 34), 1.6);
    road.ramp.visible = false;
    tub.root.position.set(0, -40, 0);
    chair.root.position.set(0, -40, 0);
    s.slow = 0.5;
    s.act = (t) => {
      duck.position.set(0, 6.4 + 1.6 * t - 0.9 * t * t, 0);
      duck.rotation.set(0.3 + t * 0.7, -1.1 + t * 0.5, t * 1.1);
    };
  }

  private clipYarn(): void {
    const { west } = this;
    const s = this.cut(west, MOODS.sunset, shot([0.4, 0.5, 6.5], [0, 1.2, -6], 38));
    s.act = (t, dt) => {
      const z = -9 + t * 19;
      west.yarn.position.set(0.3 * S(t * 5), 0.82 + Math.abs(S(t * 8)) * 0.5, z);
      west.yarn.rotation.x = z / 0.82;
      if (Math.random() < dt * 40) s.haze([0, 0.3, z - 1], [1.4, 0.2, 1], ['#a8683a', '#c07a42'], 1, [0.8, 1.8], [0.6, 1.4], [0, 0.7, 2]);
    };
  }

  /** Sideways through the air, with a plunger: without that it isn't a film. */
  private clipLeap(): void {
    const { west } = this;
    const a = this.kid(1);
    const s = this.cut(west, MOODS.sunset, shot([0.5, 0.75, 5.4], [0, 1.75, 0], 38), shot([-0.3, 0.7, 5], [0.1, 1.75, 0], 38), 1);
    s.slow = 0.4;
    west.yarn.position.y = -9;
    a.at(0, 0, 0);
    a.use('plunger');
    a.fig.mood('effort');
    a.hold({ a0: [-1.5, 0.05], a1: [-0.5, 1.5], l0: [0.75, 0.3], l1: [-0.35, 0.35], hx: -0.15 }, true);
    s.act = (t, dt) => {
      const u = t / 0.3;
      a.root.position.set(-1.9 + 1.9 * u, 1.35 + 0.9 * u * (1 - u), 0);
      a.root.rotation.set(0, 0.15, -1.15 - 0.25 * u);
      if (Math.random() < dt * 60) s.haze([-2 + 2 * u, 0.3, -0.6], [2, 0.3, 1], ['#a8683a', '#c07a42'], 1, [0.8, 1.8], [0.6, 1.4], [1.5, 0.7, 0]);
    };
  }

  private clipPaint(): void {
    const { white, crew } = this;
    white.clean();
    const s = this.cut(white, MOODS.white, shot([-4, 0.8, 10], [0, 2, 0], 36), shot([-2.6, 0.8, 9.6], [0, 2, 0], 36), 1.4);
    s.slow = 0.6;
    crew.forEach((a, i) => {
      a.at((i - (crew.length - 1) / 2) * 1.5, 0, -0.5 + (i % 2) * 1.2, 0);
      a.fig.mood(i % 2 ? 'star' : 'happy');
      a.fig.beat = i * 0.3;
      a.fig.play(i % 2 ? 'jump' : 'cheer');
    });
    for (let i = 0; i < 22; i++) {
      const c = PAINT[i % PAINT.length];
      white.spill((Math.random() - 0.5) * 13, (Math.random() - 0.5) * 6 + 1, 0.7 + Math.random() * 1.1, c);
      white.drops.crown(at((Math.random() - 0.5) * 11, 0.3 + Math.random() * 2.5, -2 + Math.random() * 3), 26, 8, 0.13, c, -1, 1.2);
    }
  }

  private clipChest(): void {
    const { hole } = this;
    const { loot } = hole;
    const s = this.cut(hole, MOODS.night, shot([1.2, 0.7, 12.5], [0, 1.2, 4], 36), shot([1.2, 0.6, 12], [0, 1.4, 6], 36), 1);
    hole.box.visible = false;
    hole.glow(0.6);
    s.lamp.position.set(0, 1.6, 0.4);
    s.lamp.color.set('#ffb23a');
    s.lamp.intensity = 50;
    loot.set('run');
    loot.turn.identity();
    loot.yaw = 0.05;
    s.act = (t, dt) => {
      loot.pos.set(0.4 + 0.5 * S(t * 6), Math.abs(S(t * 13)) * 0.2, 3.6 + t * 9.5);
      loot.openTo = 0.5;
      loot.upright(dt, 20);
    };
  }

  private clipJump(): void {
    const { asphalt, crew } = this;
    const s = this.cut(asphalt, MOODS.hero('#ff7a3a', 1), shot([0, 0.45, 9.4], [0, 2.3, 0], 37), shot([0, 0.45, 8.6], [0, 2.4, 0], 37), 1.2);
    asphalt.shine('#ffb06a', 0.3);
    s.slow = 0.5;
    crew.forEach((a, i) => {
      a.at((i - (crew.length - 1) / 2) * 1.35, 0, -Math.abs(i - (crew.length - 1) / 2) * 0.3, 0);
      a.fig.mood(i % 2 ? 'happy' : 'star');
    });
    for (let i = 0; i < 120; i++) s.bits.emit(at((Math.random() - 0.5) * 12, 3 + Math.random() * 5, -2 + Math.random() * 4), { count: 1, spread: 2, vel: v0.set(0, 1, 0), colors: ['#ff4d6d', '#ffd23f', '#3ddcff', '#7dff6a', '#ffffff'], size: [0.1, 0.2], life: [2, 4], gravity: 2.4, drag: 0.8 });
    s.act = (t) => {
      crew.forEach((a, i) => {
        const u = clamp((t * 1.5 - 0.04 * (i % 3)) / 1, 0, 1);
        a.root.position.y = 4 * 1.7 * u * (1 - u);
        a.hold({ a0: [-2.9, 0.4], a1: [-2.9, 0.4], l0: [0.3 + 0.7 * S(u * PI), 0.4], l1: [0.3 + 0.7 * S(u * PI), 0.4], hx: -0.25 }, true);
      });
    };
  }

  private heroKurt(): void {
    const { asphalt, kurt } = this;
    const s = this.cut(asphalt, MOODS.hero('#5ad8ff', 1, [0.02, 0.215, -1]), shot([-0.9, 0.5, 9.6], [0, 2.35, 0], 34), shot([0.45, 0.5, 8.4], [0, 2.4, 0], 34), 6);
    asphalt.shine('#8fe4ff', 0.3);
    kurt.root.position.set(0, 0, 0);
    kurt.setMood('brave');
    kurt.puppet({ armL: [0.85, -0.25, 0.8], armR: [0.85, -0.25, 0.8], lean: -0.05, roll: 0, turn: 0, nod: -0.08 });
    s.act = (_t, dt) => {
      if (Math.random() < dt * 12) s.haze([0, 0.4, -3.2], [12, 0.8, 2], ['#2a6a80', '#1d4a60'], 1, [2, 4], [1.6, 3], [0.8, 0.15, 0]);
    };
    for (let k = 0; k < 9; k++) s.haze([0, 0.4, -3.4], [12, 1, 2], ['#2a6a80', '#1d4a60'], 1, [2, 4], [1.6, 3], [0.8, 0.15, 0]);
  }

  // ── nobody looks back ──

  private async walk(): Promise<void> {
    const { asphalt, crew, kurt, script, works } = this;
    const s = this.cut(asphalt, MOODS.calm, shot([0, 1.05, 10.5], [0, 1.7, 0], 32), shot([0, 1.05, 9.7], [0, 1.7, 0], 32), 9);
    asphalt.shine('#6f86c8', 0.1);
    const n = crew.length;
    const gap = Math.min(1.5, 10 / n);
    const x = (i: number) => (i - (n - 1) / 2) * gap;
    crew.forEach((a, i) => {
      a.at(x(i), 0, -2 - Math.abs(i - (n - 1) / 2) * 0.32);
      a.hold(TOUGH, true);
      a.fig.mood('stern');
    });
    for (let k = 0; k < 8; k++) s.haze([0, 0.4, -5], [16, 0.8, 3], ['#1c2440', '#141a30'], 1, [2.4, 5], [3, 6], [0.4, 0.05, 0]);
    this.screen.black(0);
    s.focus(12, 4, 0.6);
    this.sfx('wave', 0.25, 0.5);
    await script.pause(1.5);

    // there's always somebody
    kurt.reset();
    kurt.root.visible = true;
    kurt.root.scale.setScalar(0.62);
    kurt.thrust = 0;
    this.bowl.visible = true;
    kurt.puppet({ armL: [-0.1, 1.15, 1], armR: [-0.1, 1.15, 1], lean: 0.05, roll: 0, turn: 0, nod: 0 });
    const pop = (k: number) => kurt.root.position.set(0.1, lerp(-3.2, 0.06, k), 5);
    pop(0);
    this.sfx('squeak', 0.4, 1.3);
    void this.glide(0.6, pop, E.outBack);
    s.focus(4.6, 2, 1);
    await script.pause(0.65);
    kurt.setMood('normal');
    await this.voice(V.chips, { guest: undefined });
    // (only one of them moves, and only the eyes)
    await script.pause(0.7);

    // BOOM.
    kurt.setMood('peek');
    void this.glide(0.7, (k) => {
      kurt.root.position.set(0.1 + 7.5 * k, 0.06 + 5.5 * k, 5 + k);
      kurt.root.rotation.z = -7 * k;
    }, E.outQuad);
    await this.music('trailer', 1, 120);
    s.light(MOODS.blast);
    s.view.fx.flash = 0.35;
    s.view.fx.flashColor.set('#ffe2b0');
    s.view.fx.chroma = 0.4;
    s.lens.cut(shot([0, 0.85, 9.6], [0, 2.15, -1], 38), shot([0, 0.95, 11.8], [0, 2.0, 0], 34), 9);
    s.lens.shake(0.8);
    s.view.pipe.dof.amount = 0;
    s.t = 0;
    // (there were crisps left, after all)
    s.bits.emit(at(0.1, 0.9, 5.6), { count: 26, jitter: 0.3, spread: 3, vel: v0.set(2, 5, 1), colors: ['#f0b63a', '#ffd36a', '#d9922a'], size: [0.1, 0.17], life: [2, 4], gravity: 7, drag: 0.4 });
    this.sfx('boom', 1, 0.7);
    this.sfx('boom', 0.9, 0.5, 0.12);
    this.sfx('cymbal', 0.8);
    this.sfx('braam', 0.8, 0.841);
    asphalt.shine('#ffb06a', 0.2);
    asphalt.blow(at(0, 0, -9));
    s.lamp.position.set(0, 4, -8);
    s.lamp.color.set('#ff8a2a');
    s.slow = 0.36;
    const names = ['#ffd23f', '#ff4d6d', '#3ddcff', '#7dff6a', '#ff8af0', '#ffffff'];
    const bang = (t: number, f: () => void) => works.later(t, f);
    // the last of the children has to see it
    const last = this.kids[this.kids.length - 1];
    // (few enough that each of them can be seen: one after the other, from side to side)
    for (let i = 0; i < 10; i++) {
      bang(i * 0.24 * (0.85 + Math.random() * 0.3), () => {
        const c = names[i % 5];
        works.burst(at([-22, 15, -6, 27, -30, 5, 21, -14, 32, -2][i] * (0.9 + Math.random() * 0.2), 9 + ((i * 5) % 9) + Math.random() * 2, -50 - Math.random() * 14), { shape: (['peony', 'dahlia', 'ring', 'chrys', 'palm'] as const)[i % 5], size: 0.5 + Math.random() * 0.32, colors: [c, names[(i + 2) % 5]] });
        this.sfx('boom', 0.5, 0.8 + Math.random() * 0.5);
        if (i % 3 === 0) this.sfx('crackle', 0.5);
      });
    }
    for (let i = 0; i < 260; i++) s.bits.emit(at((Math.random() - 0.5) * 16, 1 + Math.random() * 4, -8 + Math.random() * 3), { count: 1, spread: 5, vel: v0.set(0, 8, 6), colors: names, size: [0.12, 0.26], life: [3, 6], gravity: 3, drag: 0.5 });
    const start = -3.4;
    s.act = (t, dt) => {
      const heat = Math.min(1, t * 7) * (0.88 + 0.12 * S(t * 7) * S(t * 4.7));
      s.lamp.intensity = 38 * heat;
      this.fires.forEach((f, i) => f.scale.setScalar(clamp((t - 0.03 * (i % 4)) * 7, 0.001, 1) * (0.75 + 0.2 * S(i * 3.1))));
      crew.forEach((a, i) => {
        const far = t * 2.1;
        const z = start + far - Math.abs(i - (n - 1) / 2) * 0.32;
        a.root.position.set(x(i), 0, z);
        // nobody turns round … well.
        const joy = a === last ? smoothstep(t, 1.15, 1.6) : 0;
        a.root.rotation.y = PI * joy;
        if (joy > 0.5) {
          a.hold({ a0: [-2.8 + 0.3 * S(t * 16), 0.45], a1: [-2.8 - 0.3 * S(t * 16), 0.45], l0: [0.3 * S(t * 12), 0.12], l1: [-0.3 * S(t * 12), 0.12], y: Math.abs(S(t * 8)) * 0.4 }, false, 20);
        } else this.stride(a, far + i * 0.4, 0.95);
      });
      if (Math.random() < dt * 40) s.haze([0, 1.2, -9], [22, 2.4, 3], ['#8a3a14', '#5a2410', '#3a1a12'], 1, [2, 4.6], [1.2, 2.6], [0, 1.6, 0.5]);
      if (Math.random() < dt * 150) s.glow.emit(at((Math.random() - 0.5) * 20, 0.4, -9 + Math.random() * 3), { count: 2, spread: 2, vel: v0.set(0, 5, 3), colors: ['#ffd98a', '#ff9a3a', '#ff5a1a'], size: [0.05, 0.17], life: [1, 2.6], gravity: 0.6, drag: 0.3 });
    };
    await this.beat(11);
    s.slow = 0.3;
    await this.beat(4);
    await this.glide(0.45, (k) => this.screen.black(k), E.linear);
    await this.on(2);
  }

  // ── DE STORE SPIL ──

  private async title(): Promise<void> {
    const { dark, screen, script } = this;
    if (this.show.audio.beats() === null || this.bpm !== 120) this.bpm = 120;
    this.wild(0.6);
    let s = this.cut(dark, MOODS.title, shot([0, -0.5, 22], [0, 0, 0], 32), shot([0, -0.1, 18.6], [0, 0, 0], 32), 6);
    const c = dark.show('name', 14.5)!;
    const [one, two] = c.lines;
    two.visible = false;
    s.act = (_t, dt) => {
      this.embers(dt * 2, ['#ffd76a', '#ffb43a', '#ff7a2a'], 0, 12);
      if (Math.random() < dt * 7) s.haze([0, -2.5, -4], [18, 2, 2], ['#4a2a0e', '#351c0a'], 1, [3, 6], [2.5, 5], [0.4, 0.3, 0]);
    };
    for (let k = 0; k < 9; k++) s.haze([0, -2.4, -4], [18, 2.4, 2], ['#4a2a0e', '#351c0a'], 1, [3, 6], [2.5, 5], [0.4, 0.3, 0]);
    const slam = (m: THREE.Mesh, z: number) => void this.glide(0.26, (k) => {
      m.scale.setScalar(1.6 - 0.6 * k);
      m.position.z = (1 - k) * z;
    });
    slam(one, 5);
    this.hit(1);
    const said = this.voice(V.title);
    await this.beat(2);
    two.visible = true;
    slam(two, 8);
    this.hit(1.3);
    this.sfx('braam', 0.9, 0.841);
    this.sfx('cymbal', 0.7);
    for (let i = 0; i < 120; i++) s.glow.emit(at((Math.random() - 0.5) * 12, -2 + Math.random() * 3, 0.6), { count: 1, spread: 4, vel: v0.set(0, 1.5, 3), colors: ['#ffe9a0', '#ffb43a'], size: [0.05, 0.16], life: [0.8, 2], gravity: 1.6, drag: 0.8 });
    await said;
    await this.on(4);

    this.wild(0.3);
    s = this.cut(dark, MOODS.card('#ffb43a'), shot([0, -0.1, 17], [0, 0, 0], 32), shot([0, 0, 15.6], [0, 0, 0], 32), 5);
    dark.show('tonight', 11.5);
    s.act = (_t, dt) => this.embers(dt, ['#ffd76a', '#ffb43a']);
    this.hit(0.8);
    await this.voice(V.tonight);
    await script.pause(0.55);
    await this.on(2);
    // … but there's something that comes first
    s = this.cut(dark, MOODS.card('#ff8a3a'), shot([0, -0.9, 17.5], [0, -1.05, 0], 32), shot([0, -0.9, 16], [0, -1.05, 0], 32), 7);
    const [round, when] = dark.show('after', 11)!.lines;
    when.visible = false;
    s.act = (_t, dt) => this.embers(dt * 2, ['#ffd76a', '#ffb43a', '#ff7a2a'], 0, 12);
    screen.credits(true);
    slam(round, 6);
    this.hit(1);
    await this.beat(3);
    when.visible = true;
    slam(when, 4);
    this.hit(1.2);
    this.sfx('braam', 0.8, 0.841);
    await this.voice(V.after);
    await script.pause(2);
    this.show.audio.setMusic(null, 1.6);
    await this.glide(1, (k) => screen.black(k), E.linear);
  }
}
