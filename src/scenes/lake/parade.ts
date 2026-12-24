import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import type { Kurt3D } from '../../engine/kurt3d.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers } from '../../engine/state.ts';
import type { Figure } from '../../figures/figure.ts';
import { figureOf } from '../../figures/portrait.ts';
import { cyl, taper, type V3 } from '../../figures/shapes.ts';
import { Finn } from '../../games/big/finn.ts';
import { LittleKede } from '../../games/boss/friend.ts';
import { onlyLight } from '../../games/final/bulbs.ts';
import { byeKede, slim } from '../../games/final/guards.ts';
import { UP } from '../../games/kit.ts';
import { Particles } from '../../games/race/fx.ts';
import { sparkler } from '../../games/worlds/birthe-body.ts';
import { flame } from '../../games/worlds/fire.ts';
import { box, Build, glow, type Mats } from '../../games/worlds/kit.ts';
import { kransekage } from '../gala/cake.ts';
import { paradeDrum } from '../gala/drummer.ts';
import { Press } from '../gala/press.ts';
import { at, ground, pool, RING } from './lake.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE PROCESSION round the lake: Kurt in front with a torch, the children with
//  sparklers, the grown-ups with torches, the little one with the drum, the
//  penguin with its camera, and Finn, who pulls the cake.
//
//  They all walk the same way round, each a bit behind the one in front. At the
//  end they leave the path and gather out on the ice.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const R = RING.path;
/** Where they leave the path again (radians, all the way round and a little less). */
const LEAVE = PI * 2 - 0.3;
/** The family is as big as Kurt here. */
export const TALL = 1.35;

export interface Spot {
  x: number;
  z: number;
  turn: number;
}

const q1 = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const v1 = new THREE.Vector3();
const TILT = new THREE.Vector3(1, 0, 0);

/** Whatever the hand does, what's in it points upwards (leaning `tilt` forwards of whoever looks that way). */
function upright(o: THREE.Object3D, turn: number, tilt: number): void {
  o.parent!.updateWorldMatrix(true, false);
  o.parent!.getWorldQuaternion(q1).invert();
  o.quaternion.copy(q1).multiply(q2.setFromAxisAngle(UP, turn)).multiply(q2.setFromAxisAngle(TILT, tilt));
}

/** A torch: hold it at the origin. */
export function torch(mats: Mats, long = 1.5): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('wood', 0.7), cyl(0.05, 0.085, long, 8), '#8a5a34', [0, long * 0.28, 0]);
  b.add(mats.get('cloth', 0.4), cyl(0.12, 0.15, 0.3, 10), '#3c2a24', [0, long * 0.76, 0]);
  b.into(g);
  const f = flame(0.72, 1.35, { power: 2.1 });
  f.position.y = long * 0.82;
  const halo = glow('#ff8a34', 3.4, 0.4);
  halo.position.y = long * 0.98;
  g.add(f, halo);
  onlyLight(g);
  return g;
}

abstract class Walker {
  /** Out on the ice, at the end. */
  spot: Spot = { x: 0, z: 0, turn: 0 };
  private curve: THREE.CubicBezierCurve3 | null = null;
  private len = 1;
  /** It has got there. */
  there = false;
  readonly p = new THREE.Vector3();
  turn = 0;

  constructor(
    /** How far behind the first one, and how far out from the middle of the path. */
    readonly back: number,
    readonly lane: number,
  ) {}

  /** Where it is when the first one has walked `head` units. */
  route(head: number): void {
    const s = head - this.back;
    const from = LEAVE * R;
    if (s <= from) {
      const a = s / R;
      at(a, R + this.lane, 0, this.p);
      this.turn = PI / 2 - a;
      this.there = false;
    } else {
      this.curve ??= this.wayOut();
      const u = Math.min(1, (s - from) / this.len);
      this.curve.getPointAt(u, this.p);
      this.curve.getTangentAt(u, v1);
      const way = Math.atan2(v1.x, v1.z);
      const k = THREE.MathUtils.smoothstep(u, 0.93, 1);
      this.turn = way + Math.atan2(Math.sin(this.spot.turn - way), Math.cos(this.spot.turn - way)) * k;
      this.there = u >= 1;
    }
    this.p.y = Math.max(ground(this.p.x, this.p.z), 0.06);
  }

  private wayOut(): THREE.CubicBezierCurve3 {
    const p0 = at(LEAVE, R + this.lane);
    const p3 = new THREE.Vector3(this.spot.x, 0, this.spot.z);
    const dir = new THREE.Vector3(Math.cos(LEAVE), 0, Math.sin(LEAVE));
    const p2 = p3.clone().add(new THREE.Vector3(Math.sin(this.spot.turn) * -13, 0, Math.cos(this.spot.turn) * -13));
    const c = new THREE.CubicBezierCurve3(p0, p0.clone().addScaledVector(dir, 9), p2, p3);
    this.len = c.getLength();
    return c;
  }

  /** How long its own way is (as long as `head` of the first one, when this one is there). */
  get whole(): number {
    this.curve ??= this.wayOut();
    return LEAVE * R + this.len + this.back;
  }

  abstract update(dt: number, moving: number, beat: number): void;
}

// ───────────────────────────── who walks ─────────────────────────────

export class KurtWalk extends Walker {
  private readonly torch: THREE.Group;
  private k = 0;
  /** Somebody else moves him. */
  free = false;
  /** He waves for so many seconds. */
  wave = 0;
  /** Whom he's talking to while he stands still (in the world). */
  readonly to = new THREE.Vector3();
  /** How much he turns to them (0–1). */
  talk = 0;
  private talkNow = 0;

  constructor(private readonly kurt: Kurt3D, mats: Mats, scene: THREE.Object3D) {
    super(0, 0);
    this.torch = torch(mats, 1.7);
    kurt.handL.add(this.torch);
    void scene;
  }

  update(dt: number, moving: number, beat: number): void {
    const { kurt, p } = this;
    this.wave = Math.max(0, this.wave - dt);
    upright(this.torch, kurt.root.rotation.y, 0.16);
    if (this.free) return;
    this.k += ((this.there ? 0 : 1) - this.k) * (1 - Math.exp(-dt * 4));
    kurt.root.position.set(p.x, p.y - 0.1 + Math.abs(Math.sin(beat * PI)) * 0.14 * moving, p.z);
    this.talkNow += (this.talk - this.talkNow) * (1 - Math.exp(-dt * 5));
    const own = this.turn - 0.72 * this.k;
    const there = Math.atan2(this.to.x - p.x, this.to.z - p.z);
    kurt.root.rotation.y = own + Math.atan2(Math.sin(there - own), Math.cos(there - own)) * this.talkNow;
    const hi = this.wave > 0;
    kurt.puppet({ armL: [0.5 + this.talkNow * 0.45, 2.05, 1.05], armR: hi ? [0.75 + Math.sin(this.wave * 9) * 0.35, 2.5, 1] : [0.32, Math.sin(beat * PI) * 0.75 * moving, 1], lean: 0.1 * moving, roll: Math.sin(beat * PI) * 0.05 * moving, turn: 0, nod: 0 });
    kurt.eyeLook.set(-0.35 * this.k, 0);
  }

  /** The torch stays here when he's needed for something else. */
  drop(): void {
    this.torch.removeFromParent();
  }
}

/** Somebody in the family. */
export class FigureWalk extends Walker {
  readonly fig: Figure;
  readonly kid: boolean;
  private readonly held: THREE.Group;
  private readonly star: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  private glance = 0;
  private lookT: number;
  private look = 0;
  private hopK = 0;
  private t = Math.random() * 9;
  /** The end of the sparkler, in the world. */
  readonly tip = new THREE.Vector3();
  /** Somebody else decides what they do. */
  free = false;

  constructor(
    show: Show,
    readonly key: { team: 'kids' | 'adults'; index: number },
    mats: Mats,
    back: number,
    lane: number,
  ) {
    super(back, lane);
    this.kid = key.team === 'kids';
    this.fig = figureOf(show.state, key);
    this.fig.root.scale.setScalar(TALL);
    this.fig.shadow.visible = false;
    this.fig.ring.visible = false;
    this.lookT = 2 + Math.random() * 6;
    if (this.kid) {
      const s = sparkler(mats);
      this.held = s.root;
      this.star = s.star;
      this.held.scale.setScalar(0.26);
      this.star.material.uniforms.uK.value = 0.5;
      for (const o of this.held.children) if ((o as THREE.Sprite).isSprite) (o as THREE.Sprite).material.opacity *= 0.45;
      onlyLight(this.held);
    } else this.held = torch(mats, 1.25);
    this.held.position.set(0, -0.56, 0.06);
    this.fig.arms[0].add(this.held);
    enableShadows(this.fig.root);
  }

  /** Up in the air, for joy. */
  leap(k = 1): void {
    if (this.hopK <= 0.05) this.hopK = k;
  }

  /** Put away what's in the hand (or take it out again). */
  set lit(on: boolean) {
    this.held.visible = on;
  }

  update(dt: number, moving: number, beat: number): void {
    const { fig, p } = this;
    this.t += dt;
    // now and then they look at us, and wave
    this.lookT -= dt;
    if (this.lookT < 0) {
      this.lookT = this.look ? 3.5 + Math.random() * 7 : 1.6 + Math.random() * 1.8;
      this.look = this.look ? 0 : 1;
      if (this.look) fig.mood('happy', 2.4);
    }
    this.glance += (this.look * moving - this.glance) * (1 - Math.exp(-dt * 5));
    // (children don't walk: they hop)
    this.hopK = Math.max(0, this.hopK - dt * 1.9);
    const hop = (this.kid ? Math.abs(Math.sin(beat * PI)) * 0.26 * moving : 0) + Math.abs(Math.sin(this.hopK * PI)) * 1.2;
    fig.root.position.set(p.x, p.y + hop, p.z);
    fig.root.rotation.y = this.turn - 0.3 * this.glance;
    if (!this.free) {
      const phase = beat * PI + this.key.index * (this.kid ? 0 : 0.25);
      fig.animate(phase, 0.82 * moving, false);
      fig.head.rotation.y = -0.75 * this.glance;
      fig.head.rotation.z = 0.08 * this.glance;
      const [near, far] = fig.arms;
      if (this.kid) {
        near.rotation.x = -2.0 + Math.sin(this.t * 7 + this.key.index) * 0.24;
        near.rotation.z = -0.5 + Math.cos(this.t * 5.3 + this.key.index * 2) * 0.35;
      } else {
        near.rotation.x = -1.85 + Math.sin(phase * 2) * 0.05 * moving;
        near.rotation.z = -0.3;
      }
      if (this.glance > 0.05 && !this.kid) {
        far.rotation.x += (-2.7 - far.rotation.x) * this.glance;
        far.rotation.z += (0.45 + Math.sin(this.t * 9) * 0.4 - far.rotation.z) * this.glance;
      }
      if (moving < 0.05) {
        fig.body.position.y = Math.abs(Math.sin(beat * PI + this.key.index)) * (this.kid ? 0.09 : 0.03);
      }
    }
    fig.update(dt);
    if (!this.held.visible) return;
    upright(this.held, fig.root.rotation.y, this.kid ? 0.35 + Math.sin(this.t * 6 + this.key.index) * 0.3 : 0.14);
    if (this.star) {
      this.star.material.uniforms.uTime.value = this.t;
      this.held.updateWorldMatrix(true, false);
      this.held.localToWorld(this.tip.set(0, 3.35, 0));
    }
  }
}

export class KedeWalk extends Walker {
  readonly little: LittleKede;
  private readonly drum: THREE.Group;
  private side = 0;
  private was = 0;
  private jump = 0;
  free = false;

  constructor(parent: THREE.Object3D, mats: Mats, back: number) {
    super(back, 0.1);
    this.drum = paradeDrum(mats, false);
    this.drum.scale.setScalar(1.25);
    enableShadows(this.drum);
    parent.add(this.drum);
    // (the monster itself lives in the world: its slides don't like to be moved by others)
    this.little = slim(new LittleKede(parent, 0.076));
    this.little.dancing = false;
    this.little.mood('happy');
  }

  hit(): void {
    this.side = 1 - this.side;
    this.jump = 1;
    const { kede } = this.little;
    kede.speed = 26;
    kede.hands[this.side].set(this.side ? 5 : -5, 15.5, 18);
    kede.hands[1 - this.side].set(this.side ? -8 : 8, 28, 14);
    kede.to.tilt = (this.side ? 1 : -1) * 0.09;
  }

  update(dt: number, moving: number, beat: number): void {
    const { kede } = this.little;
    const turn = this.turn - 0.25 * (this.there ? 0 : 1);
    kede.root.position.copy(this.p);
    kede.root.rotation.y = turn;
    const b = Math.floor(beat * 2);
    if (!this.free) {
      if (b !== this.was) {
        this.was = b;
        if (b % 4 !== 3) this.hit();
      }
      // one foot, and then the other
      kede.feet.forEach((f, i) => {
        const w = beat * PI + i * PI;
        f.set(i ? 6.4 : -6.4, Math.max(0, Math.sin(w)) * 4.5 * moving, 1 + Math.cos(w) * 5 * moving);
      });
      kede.to.side = Math.sin(beat * PI) * 0.1 * moving;
      kede.to.crouch = 1 + Math.abs(Math.sin(beat * PI)) * 1.4;
    }
    this.jump *= Math.exp(-dt * 14);
    this.drum.position.set(this.p.x + Math.sin(turn) * 1.42, this.p.y + 0.12, this.p.z + Math.cos(turn) * 1.42);
    this.drum.rotation.y = turn;
    this.drum.scale.set(1.25 + this.jump * 0.04, 1.25 - this.jump * 0.07, 1.25 + this.jump * 0.04);
    this.little.update(dt, beat);
  }

  dispose(): void {
    byeKede(this.little);
  }
}

export class PressWalk extends Walker {
  readonly bird: Press;
  private snap = 4;
  /** It goes off (0–1): whoever films may use it. */
  burst = 0;

  constructor(mats: Mats, back: number) {
    super(back, -0.5);
    this.bird = new Press(mats);
    this.bird.broom.visible = false;
    this.bird.camera.visible = true;
    this.bird.root.scale.setScalar(1.25);
    enableShadows(this.bird.root);
  }

  update(dt: number, moving: number): void {
    const { bird, p } = this;
    this.snap -= dt;
    this.burst = Math.max(0, this.burst - dt * 7);
    // every now and then it stops looking where it's going, because of us
    const k = this.there ? 0 : THREE.MathUtils.smoothstep(1.4 - Math.abs(this.snap - 0.4), 0, 0.8);
    if (this.snap < 0) {
      if (this.burst === 0 && this.snap > -dt * 1.5) {
        this.burst = 1;
        bird.click();
      }
      if (this.snap < -1.2) this.snap = 5 + Math.random() * 6;
    }
    bird.root.position.copy(p);
    bird.root.rotation.y = this.turn - 1.45 * k;
    bird.marching = 2.4 * moving;
    bird.update(dt);
  }
}

export class FinnWalk extends Walker {
  readonly finn: Finn;
  readonly sledge = new THREE.Group();
  readonly cake: THREE.Group;
  private readonly rope: THREE.Mesh;
  private readonly at = new THREE.Vector3();
  private toldTurn: number | null = null;

  constructor(mats: Mats, back: number) {
    super(back, 0.2);
    this.finn = new Finn(mats);
    this.finn.root.scale.setScalar(0.72);
    // a sledge: two runners that curl up in front, and boards across
    const b = new Build();
    const red = mats.get('gloss');
    const wood = mats.get('wood', 1);
    for (const s of [-1, 1]) {
      const line: V3[] = [[s * 0.8, 0.09, -1.7], [s * 0.8, 0.07, 0], [s * 0.8, 0.09, 1.5], [s * 0.8, 0.42, 2.2], [s * 0.8, 0.95, 2.25], [s * 0.8, 1.08, 1.85]];
      b.add(red, taper(line, [0.085, 0.085, 0.085, 0.08, 0.07, 0.05], 8, 40), '#d42a3c');
      for (const z of [-1.2, 0.1, 1.3]) b.add(red, cyl(0.06, 0.06, 0.55, 8), '#d42a3c', [s * 0.8, 0.36, z]);
    }
    for (let i = 0; i < 6; i++) b.add(wood, box(2.05, 0.1, 0.46, 0.04), i % 2 ? '#c98a4c' : '#d69a5c', [0, 0.67, -1.45 + i * 0.58]);
    b.into(this.sledge);
    this.cake = kransekage(mats, 2.9, 13);
    this.cake.position.set(0, 0.72, -0.1);
    this.sledge.add(this.cake);
    this.rope = new THREE.Mesh(cyl(0.035, 0.035, 1, 5), mats.get('cloth', 0.4));
    enableShadows(this.finn.root);
    enableShadows(this.sledge);
  }

  get parts(): THREE.Object3D[] {
    return [this.finn.root, this.sledge, this.rope];
  }

  update(dt: number, moving: number): void {
    const { finn, sledge, rope, p } = this;
    finn.pos.copy(p);
    finn.heading = finn.want = this.turn;
    finn.speed = 0;
    finn.update(dt, 0, (x, z) => Math.max(ground(x, z), 0.06));
    // the sledge is on a rope: it follows wherever he pulls it
    const { at: s } = this;
    if (this.toldTurn === null || s.distanceTo(p) > 9) s.set(p.x - Math.sin(this.turn) * 4, 0, p.z - Math.cos(this.turn) * 4);
    this.toldTurn = this.turn;
    v1.subVectors(s, p).setY(0);
    const d = v1.length() || 1;
    s.set(p.x + (v1.x / d) * 4, 0, p.z + (v1.z / d) * 4);
    s.y = Math.max(ground(s.x, s.z), 0.05);
    sledge.position.copy(s);
    const yaw = Math.atan2(p.x - s.x, p.z - s.z);
    const [a, b] = [ground(s.x + Math.sin(yaw) * 1.5, s.z + Math.cos(yaw) * 1.5), ground(s.x - Math.sin(yaw) * 1.5, s.z - Math.cos(yaw) * 1.5)];
    sledge.rotation.set(-Math.atan2(Math.max(0.05, a) - Math.max(0.05, b), 3), yaw, 0, 'YXZ');
    this.cake.rotation.z = Math.sin(finn.pos.x * 1.7) * 0.02 * moving;
    // (from his back to the front of the runners)
    const from = v1.set(p.x - Math.sin(this.turn) * 1.35, p.y + 0.45, p.z - Math.cos(this.turn) * 1.35).clone();
    const to = sledge.localToWorld(new THREE.Vector3(0, 0.75, 2.2));
    rope.position.lerpVectors(from, to, 0.5);
    rope.scale.y = Math.max(0.05, from.distanceTo(to));
    rope.quaternion.setFromUnitVectors(UP, to.sub(from).normalize());
  }
}

// ───────────────────────────── all of them ─────────────────────────────

/** Where everybody stands at the end, seen from in front of them (the picture has the middle). */
const LAST: Spot[] = [
  { x: 4.3, z: -9.6, turn: -0.2 },
  { x: -8.7, z: -8.4, turn: 0.3 }, { x: 6.8, z: -7.4, turn: -0.28 }, { x: -10.7, z: -9.6, turn: 0.35 }, { x: 9.0, z: -8.6, turn: -0.32 },
  { x: -9.5, z: -12.4, turn: 0.3 }, { x: 7.6, z: -11.6, turn: -0.26 }, { x: 10.6, z: -11.9, turn: -0.3 },
];

export class Parade {
  readonly root = new THREE.Group();
  readonly walkers: Walker[] = [];
  readonly family: FigureWalk[] = [];
  readonly kurt: KurtWalk;
  readonly kede: KedeWalk | null = null;
  readonly press: PressWalk;
  readonly finn: FinnWalk;
  /** How far the first one has walked (units; one gets round the lake in 265). */
  head = 0;
  /** 0 = they stand and wait, 1 = they walk. */
  moving = 0;
  private go = 0;
  private readonly sparks = new Particles(420, 'glow', 1, 14);
  private readonly pools: { m: THREE.Mesh; w: Walker }[] = [];
  /** The torches light up whoever walks where we look. */
  readonly lamp = new THREE.PointLight('#ff9a4a', 0, 26, 1.5);
  private t = 0;

  constructor(show: Show, mats: Mats, withKede: boolean) {
    this.kurt = new KurtWalk(show.kurt3d, mats, this.root);
    const add = <T extends Walker>(w: T): T => (this.walkers.push(w), w);
    add(this.kurt);
    // the children two and two, and then the grown-ups
    let back = 5.2;
    const kids = allMembers().filter((m) => m.team === 'kids');
    const adults = allMembers().filter((m) => m.team === 'adults');
    kids.forEach((m, i) => {
      this.family.push(add(new FigureWalk(show, { team: 'kids', index: m.index }, mats, back + (i % 2) * 1.5, i % 2 ? 0.95 : -0.85)));
      if (i % 2) back += 4.6;
    });
    if (kids.length % 2) back += 4.6;
    back += 0.8;
    adults.forEach((m, i) => {
      this.family.push(add(new FigureWalk(show, { team: 'adults', index: m.index }, mats, back, i % 2 ? 0.7 : -0.4)));
      back += 3.5;
    });
    if (withKede) {
      this.kede = add(new KedeWalk(this.root, mats, back + 1.4));
      back += 5.4;
    }
    this.press = add(new PressWalk(mats, back + 0.4));
    back += 5;
    this.finn = add(new FinnWalk(mats, back));
    for (const f of this.family) this.root.add(f.fig.root);
    this.root.add(this.press.bird.root, ...this.finn.parts, this.sparks.points, this.lamp);
    for (const w of [this.kurt, ...this.family.filter((f) => !f.kid)]) {
      const m = pool('#ff8f3c', 4.4, 0.42);
      this.root.add(m);
      this.pools.push({ m, w });
    }
    this.kurt.spot = LAST[0];
    this.family.forEach((f, i) => (f.spot = LAST[1 + (i % (LAST.length - 1))]));
    if (this.kede) this.kede.spot = { x: -12.4, z: -7.6, turn: 0.5 };
    this.press.spot = { x: 12.6, z: -7.6, turn: -0.5 };
    this.finn.spot = { x: 13.4, z: -14.5, turn: -0.35 };
    this.root.name = 'parade';
  }

  /** Everybody is in place out on the ice when the first one has walked this far. */
  get whole(): number {
    return Math.max(...this.walkers.map((w) => w.whole));
  }
  get there(): boolean {
    return this.walkers.every((w) => w.there);
  }
  /** The ground shook: up they all go. */
  jump(k = 1): void {
    for (const f of this.family) f.leap(Math.min(1, k * (0.75 + Math.random() * 0.4)));
  }
  /** Off they go, `head` = where the first one stands. */
  walk(on: boolean): void {
    this.go = on ? 1 : 0;
  }

  /** `speed` = units a second when everybody walks, `beat` = the music's, `look` = where the camera looks (the lamp goes there). */
  update(dt: number, speed: number, beat: number, look: THREE.Vector3): void {
    this.t += dt;
    this.moving += (this.go - this.moving) * (1 - Math.exp(-dt * 3));
    this.head += speed * this.moving * dt;
    for (const w of this.walkers) {
      w.route(this.head);
      w.update(dt, w.there ? 0 : this.moving, beat);
    }
    for (const { m, w } of this.pools) {
      m.position.set(w.p.x, w.p.y + 0.05, w.p.z);
      (m.material as THREE.ShaderMaterial).uniforms.uK.value = 0.4 + Math.sin(this.t * 11 + w.back) * 0.03 + Math.sin(this.t * 17.3 + w.back) * 0.03;
    }
    this.lamp.position.copy(look);
    this.lamp.intensity = 34 * (0.94 + Math.sin(this.t * 9.1) * 0.04 + Math.sin(this.t * 15.7) * 0.03);
    // the children's sparklers
    for (const f of this.family) {
      if (!f.kid || Math.random() > dt * 34) continue;
      this.sparks.emit(f.tip, { count: 2, jitter: 0.05, spread: 2.6, vel: v1.set(0, 0.6, 0), colors: ['#ffd98a', '#ffb04a', '#fff3d0'], size: [0.07, 0.15], life: [0.25, 0.7], gravity: -5, drag: 1.2 });
    }
    this.sparks.update(dt);
  }

  setScale(pixels: number, fov: number): void {
    this.sparks.setScale(pixels, fov);
  }

  dispose(): void {
    this.kurt.drop();
    for (const f of this.family) f.fig.dispose();
    this.kede?.dispose();
  }
}
