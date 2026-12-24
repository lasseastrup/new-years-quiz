import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers, type Member } from '../../engine/state.ts';
import { clamp, ease as E, lerp, rand } from '../../engine/util.ts';
import type { Emote, Figure, Pose } from '../../figures/figure.ts';
import { figureOf } from '../../figures/portrait.ts';
import { ball, cyl, plate, ring, turned } from '../../figures/shapes.ts';
import { box, Build, type Mats, pillow, stripes } from '../../games/worlds/kit.ts';
import { TALL } from './parade.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  ON THE CHAIRS. In Denmark one stands on a chair when the old year is nearly
//  over, and jumps down from it into the new one. So the whole family has
//  dragged a chair out on the ice, and no two of them are alike.
//
//  They wait beside them (and look up when something goes off), climb up when
//  there's a minute left, wobble, jump – and end with their backs to us, black
//  against all the light.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** On the ice. */
export const ICE = 0.06;

// ───────────────────────────── seven kinds of chair ─────────────────────────────

interface Kind {
  /** How high one stands. */
  seat: number;
  build(b: Build, mats: Mats): void;
}

const WOOD = '#c98a4c';
const KINDS: Kind[] = [
  {
    // from the dining room
    seat: 1.32,
    build(b, mats) {
      const wood = mats.get('varnish', 1);
      for (const x of [-0.56, 0.56]) for (const z of [-0.5, 0.52]) b.add(wood, cyl(0.075, 0.095, 1.22, 10), WOOD, [x, 0.61, z], [z < 0 ? 0.05 : -0.05, 0, x < 0 ? -0.04 : 0.04]);
      b.add(wood, box(1.42, 0.13, 1.3, 0.05), '#d89c5e', [0, 1.25, 0]);
      for (const x of [-0.58, 0.58]) b.add(wood, box(0.14, 1.75, 0.13, 0.05), WOOD, [x, 2.08, -0.66], [-0.1, 0, 0]);
      for (const [y, h] of [[1.72, 0.14], [2.12, 0.14], [2.62, 0.34]]) b.add(wood, box(1.12, h, 0.08, 0.035), '#d89c5e', [0, y, -0.63 - (y - 1.25) * 0.1], [-0.1, 0, 0]);
      b.add(wood, cyl(0.045, 0.045, 1.1, 8), WOOD, [0, 0.42, 0.52], [0, 0, PI / 2]);
    },
  },
  {
    // the red stool from the kitchen
    seat: 1.42,
    build(b, mats) {
      const paint = mats.get('gloss');
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * PI * 2 + PI / 4;
        b.add(paint, cyl(0.075, 0.06, 1.34, 10), '#f4efe4', [Math.sin(a) * 0.56, 0.65, Math.cos(a) * 0.56], [-Math.cos(a) * 0.13, 0, Math.sin(a) * 0.13]);
      }
      b.add(paint, ring(0.56, 0.045, 36, 8), '#f4efe4', [0, 0.52, 0], [PI / 2, 0, 0]);
      b.add(paint, turned([[0, 1.24], [0.66, 1.24], [0.74, 1.29], [0.74, 1.37], [0.66, 1.42], [0, 1.42]], 44), '#d8283a');
    },
  },
  {
    // white plastic, stolen from the garden
    seat: 1.2,
    build(b, mats) {
      const p = mats.get('gloss', 1, { rimK: 0.2 });
      const W = '#e9eef8';
      b.add(p, box(1.44, 0.1, 1.34, 0.05), W, [0, 1.15, 0]);
      for (const x of [-1, 1]) {
        b.add(p, box(0.17, 1.95, 0.1, 0.04), W, [x * 0.76, 0.97, 0.58], [-0.07, 0, x * 0.05]);
        b.add(p, box(0.17, 1.2, 0.1, 0.04), W, [x * 0.68, 0.6, -0.64], [0.12, 0, x * 0.06]);
        b.add(p, box(0.2, 0.09, 1.42, 0.04), W, [x * 0.78, 1.92, -0.04], [0.03, 0, 0]);
      }
      const back = plate((s) => {
        s.moveTo(-0.7, 0);
        s.lineTo(0.7, 0);
        s.lineTo(0.74, 1.1);
        s.quadraticCurveTo(0.7, 1.62, 0, 1.68);
        s.quadraticCurveTo(-0.7, 1.62, -0.74, 1.1);
        s.closePath();
        for (const x of [-0.42, -0.14, 0.14, 0.42]) {
          const h = new THREE.Path();
          h.moveTo(x - 0.06, 0.24);
          h.lineTo(x + 0.06, 0.24);
          h.lineTo(x + 0.06, 1.24);
          h.lineTo(x - 0.06, 1.24);
          h.closePath();
          s.holes.push(h);
        }
      }, 0.07, 0.02);
      b.add(p, back, W, [0, 1.16, -0.66], [-0.17, 0, 0]);
    },
  },
  {
    // on wheels: whose idea was that?
    seat: 1.38,
    build(b, mats) {
      const dark = mats.get('gloss');
      const metal = mats.get('metal');
      const cloth = mats.get('cloth', 0.45);
      for (let i = 0; i < 5; i++) {
        const a = (i / 5) * PI * 2;
        b.add(metal, box(0.14, 0.1, 0.86, 0.04), '#8d98b3', [Math.sin(a) * 0.44, 0.27, Math.cos(a) * 0.44], [0.1, a, 0]);
        b.add(dark, cyl(0.12, 0.12, 0.16, 16), '#1c1f30', [Math.sin(a) * 0.84, 0.12, Math.cos(a) * 0.84], [0, a, PI / 2]);
      }
      b.add(metal, cyl(0.1, 0.1, 0.8, 16), '#aeb8cc', [0, 0.68, 0]);
      b.add(dark, box(1.0, 0.1, 0.9, 0.04), '#1c1f30', [0, 1.08, 0]);
      b.add(cloth, pillow(1.5, 0.42, 1.4), '#3b6fd8', [0, 1.24, 0]);
      b.add(dark, box(0.16, 1.1, 0.1, 0.04), '#1c1f30', [0, 1.55, -0.78], [-0.08, 0, 0]);
      b.add(cloth, pillow(1.24, 0.4, 1.34).rotateX(PI / 2), '#3b6fd8', [0, 2.26, -0.72], [-0.08, 0, 0]);
    },
  },
  {
    // that isn't a chair at all
    seat: 1.76,
    build(b, mats) {
      const yellow = mats.get('gloss');
      const metal = mats.get('metal');
      for (const x of [-0.58, 0.58]) {
        b.add(yellow, box(0.1, 1.95, 0.17, 0.03), '#f7b91c', [x, 0.9, 0.42], [-0.3, 0, 0]);
        b.add(metal, box(0.07, 1.86, 0.08, 0.02), '#aeb8cc', [x * 0.92, 0.88, -0.5], [0.26, 0, 0]);
      }
      for (const [y, z] of [[0.5, 0.56], [1.08, 0.38]]) b.add(yellow, box(1.1, 0.09, 0.36, 0.03), '#ffd23f', [0, y, z]);
      b.add(yellow, box(1.3, 0.13, 0.86, 0.05), '#f7b91c', [0, 1.69, 0]);
      b.add(metal, box(1.06, 0.06, 0.06, 0.02), '#aeb8cc', [0, 0.72, -0.56]);
    },
  },
  {
    // the good armchair. (Nobody has asked.)
    seat: 1.3,
    build(b, mats) {
      const velvet = mats.get('cloth', 0.35, { rimK: 0.4 });
      const wood = mats.get('varnish', 1);
      const C = '#8e2f55';
      for (const x of [-0.72, 0.72]) for (const z of [-0.6, 0.62]) b.add(wood, cyl(0.07, 0.1, 0.3, 10), '#6b3f22', [x, 0.15, z]);
      b.add(velvet, box(1.9, 0.62, 1.66, 0.2, 4), C, [0, 0.6, 0]);
      b.add(velvet, pillow(1.32, 0.56, 1.36), '#a83e68', [0, 1.08, 0.1]);
      for (const x of [-0.92, 0.92]) b.add(velvet, box(0.42, 1.24, 1.6, 0.2, 4), C, [x, 0.96, 0.02]);
      b.add(velvet, box(1.96, 1.9, 0.48, 0.22, 4), C, [0, 1.62, -0.76], [-0.1, 0, 0]);
      for (const x of [-0.42, 0, 0.42]) for (const y of [1.75, 2.15]) b.add(mats.get('gold'), ball(0.05, 10, 8), '#ffc04a', [x, y, -0.49 - (y - 1.62) * 0.1]);
    },
  },
  {
    // and somebody came too late, and took what was left in the shed
    seat: 1.24,
    build(b, mats) {
      const p = mats.get('gloss');
      const G = '#1f9d6a';
      b.add(p, box(1.62, 0.1, 1.2, 0.04), G, [0, 1.19, 0]);
      for (const z of [-0.56, 0.56]) {
        b.add(p, box(1.62, 0.3, 0.08, 0.03), G, [0, 1.0, z]);
        b.add(p, box(1.62, 0.26, 0.08, 0.03), G, [0, 0.13, z]);
        for (let i = 0; i < 6; i++) b.add(p, box(0.12, 0.72, 0.07, 0.03), '#23b57b', [-0.72 + i * 0.288, 0.56, z]);
      }
      for (const x of [-0.77, 0.77]) {
        b.add(p, box(0.08, 0.3, 1.2, 0.03), G, [x, 1.0, 0]);
        b.add(p, box(0.08, 0.26, 1.2, 0.03), G, [x, 0.13, 0]);
        for (const z of [-0.36, 0, 0.36]) b.add(p, box(0.07, 0.72, 0.12, 0.03), '#23b57b', [x, 0.56, z]);
      }
      // (it's upside down, so all the bottles are gone)
      b.add(mats.get('matte'), box(1.5, 0.04, 1.08, 0.01), stripes(['#187a52', '#1f9d6a'], 0.27, 'x', 0.13), [0, 1.13, 0]);
    },
  },
];

/** Kurt has brought his own. */
function pouf(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('cloth', 0.35, { rimK: 0.4 }), turned([[0, 0.1], [0.84, 0.1], [0.98, 0.3], [0.98, 0.62], [0.86, 0.84], [0.4, 0.93], [0, 0.94]], 44), '#5a3fd0');
  b.add(mats.get('gold'), ring(0.99, 0.04, 44, 8), '#ffc04a', [0, 0.46, 0], [PI / 2, 0, 0]);
  for (let i = 0; i < 12; i++) b.add(mats.get('gold'), cyl(0.05, 0.02, 0.24, 8), '#ffc04a', [Math.sin((i / 6) * PI) * 1.0, 0.32, Math.cos((i / 6) * PI) * 1.0]);
  b.into(g);
  enableShadows(g);
  return g;
}

// ───────────────────────────── somebody with a chair ─────────────────────────────

/** Arms and legs, for as long as one is in the air. */
const FLY = (t: number, i: number): Pose => ({
  a0: [-0.5 + Math.sin(t * 7 + i) * 0.35, 2.15 + Math.sin(t * 5 + i * 2) * 0.35],
  a1: [-0.5 - Math.sin(t * 7 + i) * 0.35, 2.15 - Math.sin(t * 5 + i * 2) * 0.35],
  l0: [-0.75 + Math.sin(t * 4 + i) * 0.4, 0.42],
  l1: [0.35 - Math.sin(t * 4 + i) * 0.4, 0.42],
  hx: -0.28,
});
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** What they do when nobody tells them what to do. */
const IDLE: Emote[] = ['idle', 'idle', 'idle', 'clap', 'twist', 'arms', 'laugh', 'wave', 'floss', 'disco', 'robot'];
const PARTY: Emote[] = ['cheer', 'cheer', 'jump', 'arms', 'disco', 'clap', 'cheer', 'floss', 'dab', 'twist'];

export class Guest {
  readonly fig: Figure;
  readonly chair = new THREE.Group();
  readonly kid: boolean;
  /** `wait` = beside the chair, `up` = on it, `air` = between the years, `sky` = in the new one. */
  state: 'wait' | 'climb' | 'up' | 'air' | 'sky' = 'wait';
  /** Where one stands on the chair, in the world. */
  readonly top: THREE.Vector3;
  /** Beside it. */
  private readonly side: THREE.Vector3;
  /** Out in front of it, where one lands. */
  private readonly land: THREE.Vector3;
  private readonly seat: number;
  private turn: number;
  private home: number;
  private t = rand(0, 9);
  /** Time in this state. */
  private u = 0;
  private next = rand(1, 6);
  /** For how long they look up at something, and where. */
  private gazeFor = 0;
  private readonly gazeAt = new THREE.Vector3();
  /** How much a bump lifts them (and it falls back by itself). */
  private hop = 0;
  private hopV = 0;
  private wob = 0;
  /** How the chair rocks. */
  private rock = 0;
  private rockV = 0;
  private flips: number;
  private squash = 0;
  /** It has just landed. */
  onLand: ((at: THREE.Vector3, g: Guest) => void) | null = null;
  onStep: ((g: Guest) => void) | null = null;

  constructor(
    show: Show,
    readonly who: Member,
    mats: Mats,
    readonly n: number,
    x: number,
    z: number,
    turn: number,
  ) {
    this.kid = who.team === 'kids';
    const kind = KINDS[n % KINDS.length];
    this.seat = kind.seat;
    const b = new Build();
    kind.build(b, mats);
    b.into(this.chair);
    this.chair.position.set(x, ICE, z);
    this.chair.rotation.y = turn;
    enableShadows(this.chair);
    this.top = new THREE.Vector3(x, ICE + kind.seat, z);
    // (all on the same side of it, or they'd stand two and two in front of each other)
    const away = -1;
    const f = new THREE.Vector3(Math.sin(turn), 0, Math.cos(turn));
    const s = new THREE.Vector3(f.z, 0, -f.x);
    this.side = new THREE.Vector3(x, ICE, z).addScaledVector(s, away * 1.25).addScaledVector(f, 1.1 + (n % 3) * 0.35);
    this.land = new THREE.Vector3(x * 0.92, ICE, z).addScaledVector(f, 4.3 + (n % 3) * 0.5);
    this.turn = this.home = turn - away * rand(0.15, 0.55);
    this.fig = figureOf(show.state, who);
    this.fig.root.scale.setScalar(TALL);
    this.fig.shadow.visible = this.fig.ring.visible = false;
    this.fig.beatFree = false;
    this.fig.play('idle');
    this.fig.root.position.copy(this.side);
    enableShadows(this.fig.root);
    // (the young ones turn over on their way down, and the rest only turn round)
    this.flips = this.kid ? (n % 4 === 2 ? 2 : 1) : 0;
  }

  /** Something up there goes off. */
  look(at: THREE.Vector3, secs = 2.2): void {
    if (this.state === 'climb' || this.state === 'air') return;
    this.gazeAt.copy(at);
    this.gazeFor = secs;
    if (this.state !== 'wait') return;
    this.fig.mood('wow', secs);
    this.fig.play(Math.random() < 0.4 ? 'cheer' : null);
  }
  /** Up on the chair (after so many seconds). */
  climb(delay = 0): void {
    if (this.state !== 'wait') return;
    this.state = 'climb';
    this.u = -delay;
  }
  /** On the chair at once. */
  stand(): void {
    this.state = 'up';
    this.u = 1;
    this.fig.play(null);
  }
  /** The ice shook. */
  bump(k: number): void {
    if (this.state === 'up' || this.state === 'wait' || this.state === 'sky') this.hopV = Math.max(this.hopV, k * rand(3.2, 4.6));
    this.wob = Math.min(1, this.wob + k * 0.6);
    this.rockV += k * rand(-1.4, 1.4);
  }
  /** Now! */
  jump(): void {
    this.state = 'air';
    this.u = -rand(0, 0.07);
    this.fig.play(null);
    this.fig.mood('happy', 0);
    this.rockV += this.n % 2 ? 2.4 : -2.4;
  }
  /** In the new year (without having jumped). */
  after(): void {
    this.state = 'sky';
    this.u = 1;
    this.next = 0;
    this.fig.root.position.copy(this.land);
  }

  /** `slow`: how fast things fall (1 = as usual), `beat` = the music's. */
  update(dt: number, slow: number, beat: number): void {
    const { fig, chair } = this;
    this.t += dt;
    this.u += dt * (this.state === 'air' ? slow : 1);
    fig.beat = beat + this.n * 0.06;
    this.gazeFor = Math.max(0, this.gazeFor - dt);
    // the chair rocks back into place
    this.rockV += (-this.rock * 90 - this.rockV * 4.5) * Math.min(dt, 0.03);
    this.rock = clamp(this.rock + this.rockV * Math.min(dt, 0.03), -0.3, 0.3);
    chair.rotation.z = this.rock;
    // (it's on wheels, and it knows it)
    if (this.n % KINDS.length === 3) chair.rotation.y = this.home + Math.sin(this.t * 0.7) * (this.state === 'up' ? 0.55 : 0.1);

    this.hopV -= 21 * dt;
    this.hop = Math.max(0, this.hop + this.hopV * dt);
    if (this.hop === 0) this.hopV = Math.max(0, this.hopV);
    this.wob *= Math.exp(-dt * 1.2);
    this.squash *= Math.exp(-dt * 7);
    fig.body.scale.set(1 + this.squash * 0.35, 1 - this.squash * 0.5, 1 + this.squash * 0.35);

    if (this.state === 'wait') this.waiting(dt);
    else if (this.state === 'climb') this.climbing(dt);
    else if (this.state === 'up') this.wobbling(dt);
    else if (this.state === 'air') this.flying(dt);
    else this.partying(dt);
    fig.update(dt);
    // (after the emote has had its say)
    if (this.gazeFor > 0 && this.state !== 'air' && this.state !== 'climb') {
      const k = Math.min(1, this.gazeFor * 3);
      fig.head.rotation.x = lerp(fig.head.rotation.x, -0.55, k);
    }
  }

  /** They turn to look at it, and then back to us. */
  private face(dt: number, want: number, speed = 6): void {
    this.turn += wrap(want - this.turn) * damp(speed, dt);
    this.fig.root.rotation.set(0, this.turn, 0);
  }
  private toSky(): number {
    const p = this.fig.root.position;
    return Math.atan2(this.gazeAt.x - p.x, this.gazeAt.z - p.z);
  }

  private waiting(dt: number): void {
    const { fig } = this;
    this.next -= dt;
    if (this.next < 0 && !this.gazeFor) {
      this.next = rand(3, 9);
      fig.play(IDLE[Math.floor(rand(0, IDLE.length))]);
      if (Math.random() < 0.5) fig.mood('happy', 3);
      this.home = this.chair.rotation.y + rand(-0.75, 0.75);
    }
    this.face(dt, this.gazeFor > 0 ? this.toSky() + 0.5 * (this.n % 2 ? 1 : -1) : this.home);
    fig.root.position.set(this.side.x, this.side.y + this.hop, this.side.z);
    if (!fig.playing) fig.pose({ a0: [-0.25, 0.4], a1: [-0.25, 0.4], hx: -0.55 }, damp(9, dt));
  }

  private climbing(dt: number): void {
    const { fig, u } = this;
    const T = 0.78;
    if (u < 0) return this.waiting(dt);
    fig.play(null);
    const k = clamp((u - 0.16) / (T - 0.16));
    // down in the knees first
    const crouch = u < 0.16 ? E.outQuad(u / 0.16) : 0;
    this.face(dt, this.chair.rotation.y, 11);
    const h = Math.sin(k * PI) * (1.1 + this.seat * 0.35);
    fig.root.position.lerpVectors(this.side, this.top, E.inOutSine(k));
    fig.root.position.y = lerp(this.side.y, this.top.y, k) + h;
    fig.body.scale.y = 1 - crouch * 0.2;
    fig.pose(k > 0 ? { a0: [-2.5, 0.5], a1: [-2.5, 0.5], l0: [-0.9, 0.15], l1: [0.2, 0.15], hx: -0.1 } : { a0: [0.7, 0.3], a1: [0.7, 0.3] }, damp(16, dt));
    if (u < T) return;
    this.state = 'up';
    this.squash = 0.5;
    this.rockV += rand(-2, 2);
    this.wob = 1;
    this.u = 0;
    this.onStep?.(this);
  }

  private wobbling(dt: number): void {
    const { fig, t } = this;
    this.face(dt, this.gazeFor > 0 ? this.toSky() : this.chair.rotation.y, 7);
    const w = 0.12 + this.wob;
    const s = Math.sin(t * 5.3 + this.n) * w;
    fig.root.position.set(this.top.x + Math.sin(this.rock) * -this.seat, this.top.y + this.hop, this.top.z);
    fig.pose({ a0: [-0.15, 0.55 + s * 0.8 + w * 0.6], a1: [-0.15, 0.55 - s * 0.8 + w * 0.6], rz: s * 0.16, hz: -s * 0.2, l0: [0, 0.08], l1: [0, 0.08], y: 0, hx: this.gazeFor > 0 ? -0.5 : 0 }, damp(10, dt));
  }

  private flying(dt: number): void {
    const { fig, u } = this;
    const T = 1.02;
    const k = clamp(u / T);
    const p = fig.root.position;
    p.lerpVectors(this.top, this.land, k);
    p.y = lerp(this.top.y, this.land.y, k * k) + 4 * k * (1 - k) * (this.kid ? 2.7 : 2.1);
    fig.pose(FLY(this.t, this.n), damp(12, dt));
    // (round their own middle, not round their feet)
    const over = E.inOutSine(clamp((k - 0.12) / 0.72)) * PI * 2;
    if (this.flips === 1) {
      fig.root.rotation.set(0, this.turn + (this.n % 2 ? 1 : -1) * over, 0);
    } else if (this.flips === 2) {
      fig.root.rotation.set(over, this.turn, 0, 'YXZ');
      const mid = 0.95 * TALL;
      p.y += mid * (1 - Math.cos(over));
      p.z -= Math.sin(over) * mid * Math.cos(this.turn);
      p.x -= Math.sin(over) * mid * Math.sin(this.turn);
    } else fig.root.rotation.set(0, this.turn, Math.sin(k * PI) * 0.16 * (this.n % 2 ? 1 : -1));
    if (k < 1) return;
    this.state = 'sky';
    this.u = 0;
    this.squash = 1;
    this.next = rand(1.1, 1.6);
    fig.root.rotation.order = 'XYZ';
    fig.root.rotation.set(0, this.turn, 0);
    fig.play('cheer');
    fig.mood('happy', 0);
    this.onLand?.(p, this);
  }

  private partying(dt: number): void {
    const { fig } = this;
    this.next -= dt;
    if (this.next < 0) {
      this.next = rand(3.5, 7);
      fig.play(PARTY[Math.floor(rand(0, PARTY.length))]);
      // most of the time they look up, now and then at each other or at us
      this.home = this.u < 2 || Math.random() < 0.78 ? PI + rand(-0.4, 0.4) + (this.land.x > 0 ? 0.14 : -0.14) : rand(-1.4, 1.4);
    }
    if (this.u > 1.1) this.face(dt, this.home, 5);
    fig.root.position.set(this.land.x, this.land.y + this.hop, this.land.z);
  }

  dispose(): void {
    this.fig.dispose();
  }
}

/** All of them, and what they stand on. */
export class Chairs {
  readonly root = new THREE.Group();
  readonly guests: Guest[] = [];
  /** Kurt's own, and where he stands on it. */
  readonly pouf: THREE.Group;
  readonly kurtAt = new THREE.Vector3(12.0, ICE + 0.94, -4.6);

  constructor(show: Show, mats: Mats) {
    // the children and the grown-ups between each other
    const kids = allMembers().filter((m) => m.team === 'kids');
    const adults = allMembers().filter((m) => m.team === 'adults');
    const row: Member[] = [];
    while (kids.length || adults.length) {
      if (kids.length >= adults.length && kids.length) row.push(kids.shift()!);
      else row.push(adults.shift()!);
    }
    const n = row.length;
    row.forEach((m, i) => {
      const u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
      const x = u * Math.min(9.2, 1.55 * n);
      const z = -6.4 + u * u * 1.5;
      this.guests.push(new Guest(show, m, mats, i, x, z, -u * 0.3));
    });
    this.pouf = pouf(mats);
    this.pouf.position.set(this.kurtAt.x, ICE, this.kurtAt.z);
    this.root.add(this.pouf, ...this.guests.flatMap((g) => [g.chair, g.fig.root]));
    this.root.name = 'chairs';
  }

  /** Something goes off up there: some of them look, and all of them if it's a big one. */
  look(at: THREE.Vector3, share = 0.5, secs = 2.2): void {
    for (const g of this.guests) if (Math.random() < share) g.look(at, secs * rand(0.8, 1.2));
  }
  bump(k: number): void {
    for (const g of this.guests) g.bump(k);
  }

  update(dt: number, slow: number, beat: number): void {
    for (const g of this.guests) g.update(dt, slow, beat);
  }

  dispose(): void {
    for (const g of this.guests) g.dispose();
  }
}
