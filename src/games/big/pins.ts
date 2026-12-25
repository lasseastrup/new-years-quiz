import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Keglekampen: pins as real bodies. Each pin is six balls stuck together
//  (three around the foot, belly, shoulder, head) with weight, spin and
//  friction; the big ball ploughs through them. A pin sleeps, standing as
//  still as a stone, until something touches it.
// ─────────────────────────────────────────────────────────────────────────────

/** Height of a pin, and how far its middle is above the floor. */
export const PIN_H = 2.3;
export const PIN_MID = 0.95;
const FOOT = 0.27;
/** The balls a pin is made of, from its middle. */
const PARTS: [number, number, number, number][] = [
  [FOOT, 0.17 - PIN_MID, 0, 0.17],
  [-FOOT * 0.5, 0.17 - PIN_MID, FOOT * 0.866, 0.17],
  [-FOOT * 0.5, 0.17 - PIN_MID, -FOOT * 0.866, 0.17],
  [0, 0.72 - PIN_MID, 0, 0.5],
  [0, 1.32 - PIN_MID, 0, 0.34],
  [0, 1.94 - PIN_MID, 0, 0.36],
];

export interface Pin {
  pos: THREE.Vector3;
  q: THREE.Quaternion;
  v: THREE.Vector3;
  w: THREE.Vector3;
  size: number;
  /** Points for it. */
  worth: number;
  gold: boolean;
  awake: boolean;
  /** Seconds it has lain still. */
  still: number;
  down: boolean;
  /** Where it was put. */
  home: THREE.Vector3;
  on: boolean;
  /** It stands on others (they wake it when they move). */
  rests: boolean;
  /** Its feet run (or it sways) before the ball is there. */
  phase: number;
}

export interface Ball {
  pos: THREE.Vector3;
  v: THREE.Vector3;
  w: THREE.Vector3;
  r: number;
  mass: number;
  on: boolean;
  /** It has hopped over what lies behind the deck. */
  over?: boolean;
}

/** The floor the pins stand on: a deck with a gutter on both sides and a drop behind it. */
export interface Deck {
  /** Half its width, and the gutters'. */
  bed: number;
  gutter: number;
  /** Where it ends (z), and how high it is over the ground. */
  end: number;
  height: number;
  /** Something soft behind it that can be landed on: from where to where, half its width, and its top. */
  pad?: { from: number; to: number; half: number; y: number };
}

const a = new THREE.Vector3();
const b = new THREE.Vector3();
const n = new THREE.Vector3();
const rc = new THREE.Vector3();
const rd = new THREE.Vector3();
const vel = new THREE.Vector3();
const vel2 = new THREE.Vector3();
const t = new THREE.Vector3();
const imp = new THREE.Vector3();
const tq = new THREE.Quaternion();
const qi = new THREE.Quaternion();
const up = new THREE.Vector3();

export class PinField {
  readonly pins: Pin[] = [];
  readonly balls: Ball[] = [];
  gravity = 26;
  /** Called when something is hit (how hard, where). */
  onHit: (power: number, at: THREE.Vector3) => void = () => {};
  /** Called when a pin has fallen. */
  onDown: (p: Pin) => void = () => {};

  private readonly deck: Deck;

  constructor(deck: Deck) {
    this.deck = deck;
  }

  /** Put up pins at these places (on the deck's floor, y = 0 there). */
  set(list: { x: number; y?: number; z: number; size?: number; worth?: number; gold?: boolean; rests?: boolean; turn?: number }[]): void {
    this.pins.length = 0;
    for (const p of list) {
      const s = p.size ?? 1;
      const pos = new THREE.Vector3(p.x, (p.y ?? 0) + PIN_MID * s, p.z);
      this.pins.push({
        pos,
        q: new THREE.Quaternion().setFromAxisAngle(up.set(0, 1, 0), p.turn ?? 0),
        v: new THREE.Vector3(),
        w: new THREE.Vector3(),
        size: s,
        worth: p.worth ?? 1,
        gold: !!p.gold,
        awake: false,
        still: 0,
        down: false,
        home: pos.clone(),
        on: true,
        rests: !!p.rests,
        phase: Math.random() * 6,
      });
    }
  }

  /** The height of the floor under a point. */
  floor(x: number, z: number): number {
    const d = this.deck;
    const e = Math.abs(x);
    if (d.pad && z < d.pad.from && z > d.pad.to && e < d.pad.half) return d.pad.y;
    if (z < d.end || z > 60) return -d.height;
    if (e < d.bed) return 0;
    if (e < d.bed + d.gutter) return -Math.sin(((e - d.bed) / d.gutter) * Math.PI) * 0.55;
    return e < d.bed + d.gutter + 0.4 ? 0.1 : -d.height;
  }

  wake(p: Pin): void {
    if (p.awake || !p.on) return;
    p.awake = true;
    p.still = 0;
  }

  /** A blow from somewhere (a bomb, a bear that lands): everything within reach flies. */
  blast(at: THREE.Vector3, reach: number, power: number): number {
    let k = 0;
    for (const p of this.pins) {
      if (!p.on) continue;
      a.copy(p.pos).sub(at);
      const d = Math.max(0.5, a.length());
      if (d > reach) continue;
      this.wake(p);
      const f = (1 - d / reach) * power;
      p.v.addScaledVector(a.divideScalar(d), f);
      p.v.y += f * 0.7;
      p.w.set((Math.random() - 0.5) * f * 1.4, (Math.random() - 0.5) * f, (Math.random() - 0.5) * f * 1.4);
      k++;
    }
    return k;
  }

  update(dt: number): void {
    const steps = Math.max(1, Math.ceil(dt / (1 / 170)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) this.step(h);
    // nobody stays up in the air when somebody they stood on has been knocked away
    for (const p of this.pins) if (p.rests && !p.awake && this.pins.some((q) => q.awake && q.home.y < p.home.y && Math.abs(q.home.x - p.home.x) < 0.7)) this.wake(p);
    for (const p of this.pins) {
      if (!p.on || !p.awake) continue;
      up.set(0, 1, 0).applyQuaternion(p.q);
      if (!p.down && (up.y < 0.72 || p.pos.y < PIN_MID * p.size - 0.35)) {
        p.down = true;
        this.onDown(p);
      }
    }
  }

  /** Has everything come to rest? */
  get quiet(): boolean {
    return this.pins.every((p) => !p.on || !p.awake || p.still > 0.15);
  }

  private step(h: number): void {
    for (const p of this.pins) {
      if (!p.on || !p.awake) continue;
      p.v.y -= this.gravity * h;
      const drag = Math.exp(-h * 0.25);
      p.v.multiplyScalar(drag);
      p.w.multiplyScalar(Math.exp(-h * 0.9));
      // on the floor
      for (const [cx, cy, cz, cr] of PARTS) {
        const r = cr * p.size;
        rc.set(cx, cy, cz).multiplyScalar(p.size).applyQuaternion(p.q);
        const x = p.pos.x + rc.x;
        const z = p.pos.z + rc.z;
        const pen = this.floor(x, z) + r - (p.pos.y + rc.y);
        if (pen <= 0) continue;
        rc.y -= r;
        n.set(0, 1, 0);
        this.bounce(p, rc, n, 0.22, 0.45, h);
        p.pos.y += Math.min(pen, 0.2) * 0.35;
      }
      p.pos.addScaledVector(p.v, h);
      const w = p.w.length();
      if (w > 28) p.w.multiplyScalar(28 / w);
      tq.set(p.w.x * h * 0.5, p.w.y * h * 0.5, p.w.z * h * 0.5, 0).multiply(p.q);
      p.q.set(p.q.x + tq.x, p.q.y + tq.y, p.q.z + tq.z, p.q.w + tq.w).normalize();
      if (p.v.lengthSq() < 0.12 && p.w.lengthSq() < 0.25) p.still += h;
      else p.still = 0;
    }
    for (const c of this.balls) {
      if (!c.on) continue;
      c.v.y -= this.gravity * h;
      const f = this.floor(c.pos.x, c.pos.z);
      if (c.pos.y - c.r < f) {
        // a big step up is a wall
        const edge = this.deck.bed;
        if (c.pos.y - c.r < f - 0.4) c.v.x *= -0.4;
        else {
          c.pos.y = f + c.r;
          if (c.v.y < 0) c.v.y *= -0.2;
        }
        if (Math.abs(c.pos.x) > edge && c.pos.z > this.deck.end) c.v.x += -Math.sign(c.pos.x) * (Math.abs(c.pos.x) - edge - this.deck.gutter / 2) * 60 * h;
      }
      c.pos.addScaledVector(c.v, h);
      for (const p of this.pins) if (p.on) this.ballPin(c, p);
    }
    for (let i = 0; i < this.pins.length; i++) {
      const p = this.pins[i];
      if (!p.on) continue;
      for (let j = i + 1; j < this.pins.length; j++) {
        const q = this.pins[j];
        if (!q.on || (!p.awake && !q.awake)) continue;
        const reach = 1.35 * (p.size + q.size);
        if (p.pos.distanceToSquared(q.pos) > reach * reach) continue;
        this.pinPin(p, q);
      }
    }
  }

  /** I⁻¹·v for a pin (light around its long axis, heavy across it). */
  private inertia(p: Pin, v: THREE.Vector3): THREE.Vector3 {
    const s = p.size * p.size * p.size ** 3;
    qi.copy(p.q).invert();
    v.applyQuaternion(qi);
    v.set(v.x / (0.42 * s), v.y / (0.13 * s), v.z / (0.42 * s));
    return v.applyQuaternion(p.q);
  }
  private speedAt(p: Pin, r: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
    return out.crossVectors(p.w, r).add(p.v);
  }
  private push(p: Pin, r: THREE.Vector3, j: THREE.Vector3): void {
    const m = p.size ** 3;
    p.v.addScaledVector(j, 1 / m);
    p.w.add(this.inertia(p, b.crossVectors(r, j)));
  }
  /** How much a push along `d` at `r` moves the point (1/effective mass). */
  private give(p: Pin, r: THREE.Vector3, d: THREE.Vector3): number {
    this.inertia(p, b.crossVectors(r, d));
    return 1 / p.size ** 3 + b.cross(r).dot(d);
  }

  /** A contact with something that doesn't move. */
  private bounce(p: Pin, r: THREE.Vector3, normal: THREE.Vector3, e: number, mu: number, _h: number): void {
    this.speedAt(p, r, vel);
    const vn = vel.dot(normal);
    if (vn >= 0) return;
    const j = (-(1 + (vn < -1.2 ? e : 0)) * vn) / this.give(p, r, normal);
    this.push(p, r, imp.copy(normal).multiplyScalar(j));
    if (vn < -4) this.onHit(-vn * 0.35, p.pos);
    // friction
    this.speedAt(p, r, vel);
    t.copy(vel).addScaledVector(normal, -vel.dot(normal));
    const vt = t.length();
    if (vt < 1e-4) return;
    t.divideScalar(-vt);
    const jt = Math.min(vt / this.give(p, r, t), mu * j);
    this.push(p, r, imp.copy(t).multiplyScalar(jt));
  }

  private ballPin(c: Ball, p: Pin): void {
    const far = c.r + 1.35 * p.size;
    if (p.pos.distanceToSquared(c.pos) > far * far) return;
    let best = 0;
    for (const [cx, cy, cz, cr] of PARTS) {
      a.set(cx, cy, cz).multiplyScalar(p.size).applyQuaternion(p.q);
      const r = cr * p.size;
      b.copy(p.pos).add(a).sub(c.pos);
      const d = b.length();
      const pen = c.r + r - d;
      if (pen <= best || d < 1e-5) continue;
      best = pen;
      n.copy(b).divideScalar(d);
      rc.copy(a).addScaledVector(n, -r);
    }
    if (best <= 0) return;
    this.wake(p);
    this.speedAt(p, rc, vel);
    vel2.copy(c.v).sub(vel);
    const vn = vel2.dot(n);
    if (vn > 0) {
      const j = (1.35 * vn) / (this.give(p, rc, n) + 1 / c.mass);
      imp.copy(n).multiplyScalar(j);
      // the ball lifts what it hits
      imp.y += j * 0.55;
      this.push(p, rc, imp);
      c.v.addScaledVector(n, -j / c.mass);
      if (vn > 1.5) this.onHit(vn, p.pos);
    }
    p.pos.addScaledVector(n, best * 0.8);
  }

  private pinPin(p: Pin, q: Pin): void {
    let best = 0.0001;
    for (const [cx, cy, cz, cr] of PARTS) {
      a.set(cx, cy, cz).multiplyScalar(p.size).applyQuaternion(p.q);
      const ra = cr * p.size;
      const ax = p.pos.x + a.x;
      const ay = p.pos.y + a.y;
      const az = p.pos.z + a.z;
      for (const [dx, dy, dz, dr] of PARTS) {
        b.set(dx, dy, dz).multiplyScalar(q.size).applyQuaternion(q.q);
        const rb = dr * q.size;
        const x = q.pos.x + b.x - ax;
        const y = q.pos.y + b.y - ay;
        const z = q.pos.z + b.z - az;
        const d = Math.sqrt(x * x + y * y + z * z);
        const pen = ra + rb - d;
        if (pen <= best || d < 1e-5) continue;
        best = pen;
        n.set(x / d, y / d, z / d);
        rc.copy(a).addScaledVector(n, ra);
        rd.copy(b).addScaledVector(n, -rb);
      }
    }
    if (best <= 0.0001) return;
    // standing shoulder to shoulder isn't a blow
    this.speedAt(p, rc, vel);
    this.speedAt(q, rd, vel2);
    const vn = vel.sub(vel2).dot(n);
    if (!p.awake || !q.awake) {
      if (vn < 0.35 && best < 0.12) return;
      this.wake(p);
      this.wake(q);
    }
    if (vn > 0) {
      const j = (1.32 * vn) / (this.give(p, rc, n) + this.give(q, rd, n));
      this.push(p, rc, imp.copy(n).multiplyScalar(-j));
      this.push(q, rd, imp.copy(n).multiplyScalar(j));
      if (vn > 2) this.onHit(vn * 0.8, p.pos);
    }
    const m = p.size ** 3 / (p.size ** 3 + q.size ** 3);
    p.pos.addScaledVector(n, -best * 0.45 * (1 - m));
    q.pos.addScaledVector(n, best * 0.45 * m);
  }
}
