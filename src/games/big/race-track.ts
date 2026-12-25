import * as THREE from 'three';
import type { Hero, Shot } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The three tracks of Racerløbet: where the road runs, how it rises, leans and
//  bends, and how the land has to lie around it.
//
//  Everything on a track is measured along the road (`s`, metres from the
//  finishing line, in the driving direction) and across it (`lat`, metres from
//  the middle, positive to the right). Places are given as shares of a lap.
//
//  The points are in the worlds' own coordinates: bears, signs, bathing huts
//  and a sandcastle stand along the old outline, so it has been kept where they
//  are, and the new parts run where nothing had been put by hand.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const shot = (p: [number, number, number], l: [number, number, number], fov: number): Shot => ({ pos: new THREE.Vector3(...p), look: new THREE.Vector3(...l), fov });

export type RaceWorld = 'slik' | 'hav' | 'skov';

export interface Ramp {
  at: number;
  lat: number;
  /** Half its width, its length, and how high it ends. */
  half: number;
  long: number;
  high: number;
}

export interface TrackDef {
  /** The middle of the road in driving order: x, z, height. It closes by itself. */
  points: readonly [number, number, number][];
  /** Metres from the first point to the finishing line. */
  start: number;
  /** Half the road's width, and how far out the barriers stand. */
  half: number;
  wall: number;
  /** Boost pads: where, and how far to the side. */
  pads: readonly [number, number][];
  /** Rows of boxes. */
  gifts: readonly number[];
  ramps: readonly Ramp[];
  /** Where the road stands on posts: from, to. */
  bridges: readonly [number, number][];
  /** Arches over the road (besides the one at the finishing line). */
  arches: readonly number[];
  /** Something big to drive through: where, how long it is, and how far from its middle nothing else may stand. */
  tunnel: { at: number; long: number; room: number };
  heroes: readonly Hero[];
  /** The one who lives here: where it sits, and which parts of the road it can reach. */
  resident: Hero;
  strikes: readonly number[];
  /** On the last lap a cannon stands here, a little to one side. It shoots you to `to`. */
  cannon: { at: number; lat: number; to: number; secs: number; high: number };
  /** How far out the world is decorated. */
  extent: number;
  /** The flight in; the start grid comes last. */
  tour: () => Shot[];
}

export const TRACKS: Record<RaceWorld, TrackDef> = {
  // Past the audience, round the lake of chocolate, up between the ice cream mountains, under the rainbow and round the birthday cake.
  slik: {
    points: [
      [-34, 52, 0], [26, 52, 0], [66, 56, 0], [97, 38, 0.4], [105, 2, 2], [114, -34, 4.4], [104, -72, 6.2], [74, -92, 5.6], [47, -84, 4], [38, -58, 2.4],
      [47, -32, 1.4], [33, -5, 0.8], [6, 2, 0.4], [-18, -18, 0.8], [-34, -48, 2.4], [-66, -56, 4.4], [-96, -40, 6], [-104, -8, 6.8], [-97, 22, 3.2], [-70, 46, 0.5],
    ],
    start: 22,
    half: 7,
    wall: 10,
    pads: [[0.075, 0], [0.25, -3.2], [0.47, 3], [0.7, 0], [0.93, 0]],
    gifts: [0.12, 0.37, 0.6, 0.82],
    ramps: [{ at: 0.868, lat: 0, half: 7, long: 9, high: 1.7 }],
    bridges: [],
    arches: [0.31, 0.545],
    tunnel: { at: 0.415, long: 9, room: 20 },
    heroes: [{ kind: 'cake', x: -56, z: -2, r: 15 }],
    resident: { kind: 'viggo', x: 31, z: 84, r: 9, rot: Math.PI },
    strikes: [0.05, 0.07, 0.09],
    // (lands right in front of the doughnut, and goes on through the hole)
    cannon: { at: 0.24, lat: 5.4, to: 0.4, secs: 3.6, high: 21 },
    extent: 130,
    tour: () => [shot([-12, 30, 118], [-20, 2, 20], 50), shot([-86, 17, 34], [-52, 7, -6], 52), shot([-30, 7, 26], [-6, 3, 52], 54), shot([4, 5.4, 66], [31, 6, 84], 50)],
  },
  // Along the beach, out on the pier around Birthe, across a small island, and home past the sandcastle.
  hav: {
    points: [
      [-48, -68, 0.6], [22, -68, 0.6], [62, -60, 0.6], [88, -32, 0.6], [92, 6, 1.4], [98, 46, 4], [84, 80, 5], [48, 94, 5], [8, 95, 5], [-30, 104, 3.2],
      [-62, 88, 4.4], [-64, 60, 5], [-38, 46, 5], [-4, 47, 5], [28, 45, 4.4], [50, 28, 2.6], [46, 2, 0.9], [18, -9, 0.6], [-20, 5, 0.8], [-58, 2, 0.8], [-88, -22, 0.6], [-94, -54, 0.6], [-74, -72, 0.6],
    ],
    start: 26,
    half: 7,
    wall: 10,
    pads: [[0.07, 0], [0.205, 0], [0.4, 3], [0.545, -3], [0.7, 0], [0.87, 3]],
    gifts: [0.115, 0.325, 0.5, 0.79],
    ramps: [{ at: 0.745, lat: 0, half: 7, long: 9, high: 1.7 }],
    bridges: [[0.215, 0.42], [0.475, 0.675]],
    arches: [0.285, 0.62],
    tunnel: { at: 0.44, long: 12, room: 18 },
    heroes: [
      { kind: 'lighthouse', x: 68, z: 50, r: 9, y: -1.2 },
      { kind: 'duck', x: 148, z: -12, r: 12, scale: 1.6, rot: -2.2 },
      { kind: 'hut', x: -6, z: -38, r: 9, rot: Math.PI },
    ],
    resident: { kind: 'birthe', x: 12, z: 70, r: 10, rot: 1.6, scale: 1.35 },
    strikes: [0.33, 0.36, 0.56, 0.59],
    cannon: { at: 0.235, lat: 5.4, to: 0.41, secs: 4.8, high: 24 },
    extent: 120,
    tour: () => [shot([-70, 26, 134], [20, 3, 60], 50), shot([54, 12, 104], [14, 7, 70], 48), shot([60, 9, 8], [22, 6, -30], 52), shot([-2, 5.6, -52], [-20, 2, -68], 54)],
  },
  // Through the dark forest, over the bridge, round the great oak – and back under the bridge, past Børge.
  skov: {
    points: [
      [-34, 78, 0], [30, 78, 0], [74, 68, 0.4], [99, 34, 1.4], [90, -4, 3.4], [56, -24, 5.6], [18, -20, 7], [-22, -7, 6.6], [-58, 0, 3.6], [-88, -18, 1.4],
      [-94, -54, 2], [-62, -82, 3], [-24, -76, 1.6], [-5, -44, 0.3], [2, -10, 0], [-6, 20, 0.2], [-36, 34, 0.6], [-72, 32, 1], [-96, 42, 1], [-98, 64, 0.7], [-74, 77, 0.2],
    ],
    start: 24,
    half: 7,
    wall: 10,
    pads: [[0.075, 0], [0.24, 3], [0.375, 0], [0.61, -3], [0.755, 0], [0.945, 0]],
    gifts: [0.12, 0.29, 0.5, 0.79],
    ramps: [{ at: 0.83, lat: 0, half: 7, long: 9, high: 1.6 }],
    bridges: [[0.302, 0.358]],
    arches: [0.17, 0.655],
    tunnel: { at: 0.55, long: 16, room: 17 },
    heroes: [
      { kind: 'cottage', x: 44, z: 30, r: 13 },
      { kind: 'campfire', x: 14, z: 48, r: 6 },
      { kind: 'oak', x: -52, z: -38, r: 9 },
    ],
    resident: { kind: 'troll', x: 27, z: -50, r: 9, rot: -0.9 },
    strikes: [0.625, 0.66, 0.69],
    cannon: { at: 0.205, lat: 5.4, to: 0.392, secs: 4.8, high: 25 },
    extent: 118,
    tour: () => [shot([-8, 40, 122], [0, 0, 0], 50), shot([-28, 10, -20], [10, 5, -48], 50), shot([24, 8, 60], [44, 6, 30], 50), shot([-6, 5, 60], [-10, 3, 74], 54)],
  },
};

/** A place on the road. */
export interface OnRoad {
  /** Metres from the finishing line (0 – len), and from the middle (+ = right). */
  s: number;
  lat: number;
}

const wrap = (v: number, n: number) => ((v % n) + n) % n;

/** How thick the bottle of the last lap is, so many metres in from its opening. (Its glass is blown in race-gates.ts.) */
const BELLY: readonly [at: number, r: number][] = [[0, 2.95], [6.6, 3.05], [7.8, 2.9], [9.1, 2.4], [10.4, 1.7], [11.6, 1.32], [16, 1.36]];
const g0 = new THREE.Vector3();
const g1 = new THREE.Vector3();

export class Track {
  /** One sample for every metre (about). */
  readonly n: number;
  readonly len: number;
  readonly step: number;
  readonly x: Float32Array;
  readonly y: Float32Array;
  readonly z: Float32Array;
  /** The way it runs. */
  readonly dx: Float32Array;
  readonly dz: Float32Array;
  /** How it bends (1 / radius, + = to the right), and how much lower it is a metre further to the right. */
  readonly bend: Float32Array;
  readonly tilt: Float32Array;
  /** 1 = lies on the ground, 0 = stands on posts. */
  readonly solid: Float32Array;
  readonly half: number;
  readonly wall: number;
  readonly def: TrackDef;
  private readonly cells = new Map<number, number[]>();
  /** The bottle: the middle of its opening, the way it points, what's to its left and above it, and how far to the right one sees past it. */
  private flask?: { eye: THREE.Vector3; yaw: number; aim: THREE.Vector3; out: THREE.Vector3; up: THREE.Vector3; free: number };
  /** Where the road goes under its own bridge. */
  readonly under?: { at: number; long: number };
  /** The same without what is on posts: only that has land beside it. */
  private readonly near = { i: 0, d: 1e9 };

  constructor(def: TrackDef) {
    this.def = def;
    this.half = def.half;
    this.wall = def.wall;
    const curve = new THREE.CatmullRomCurve3(def.points.map(([x, z, y]) => new THREE.Vector3(x, y, z)), true, 'centripetal');
    curve.arcLengthDivisions = 3000;
    this.len = curve.getLength();
    const n = (this.n = Math.round(this.len));
    this.step = this.len / n;
    const make = () => new Float32Array(n);
    [this.x, this.y, this.z, this.dx, this.dz, this.bend, this.tilt, this.solid] = [make(), make(), make(), make(), make(), make(), make(), make()];
    const p = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      curve.getPointAt(wrap((i * this.step + def.start) / this.len, 1), p);
      this.x[i] = p.x;
      this.y[i] = p.y;
      this.z[i] = p.z;
    }
    this.smooth(this.y, 7);
    const w = (i: number) => wrap(i, n);
    for (let i = 0; i < n; i++) {
      const [a, b] = [w(i - 1), w(i + 1)];
      const [dx, dz] = [this.x[b] - this.x[a], this.z[b] - this.z[a]];
      const l = Math.hypot(dx, dz) || 1;
      this.dx[i] = dx / l;
      this.dz[i] = dz / l;
    }
    for (let i = 0; i < n; i++) {
      const [a, b] = [w(i - 4), w(i + 4)];
      // (right = −dz, dx: how much the way it runs has swung in that direction)
      const turn = Math.atan2(this.dx[a] * this.dz[b] - this.dz[a] * this.dx[b], this.dx[a] * this.dx[b] + this.dz[a] * this.dz[b]);
      this.bend[i] = turn / (8 * this.step);
    }
    this.smooth(this.bend, 4);
    for (const [from, to] of def.bridges) {
      const [a, b] = [from * n, to * n];
      for (let i = 0; i < n; i++) if (i > a && i < b) this.solid[i] = 1;
    }
    for (let i = 0; i < n; i++) this.solid[i] = 1 - this.solid[i];
    // a road leans into its bends: the outer edge is the higher one
    for (let i = 0; i < n; i++) this.tilt[i] = -clamp(this.bend[i] * 2.7, -0.115, 0.115) * (0.45 + 0.55 * this.solid[i]);
    this.smooth(this.tilt, 11);
    // flat at the finishing line
    for (let i = -34; i < 26; i++) this.tilt[w(i)] *= smoothstep(Math.abs(i + 4), 14, 30);
    for (let i = 0; i < n; i++) {
      const k = this.key(this.x[i], this.z[i]);
      const list = this.cells.get(k);
      if (list) list.push(i);
      else this.cells.set(k, [i]);
    }
    this.under = this.roofed();
  }

  /** Average over ± `r` samples, twice: no corners left. */
  private smooth(v: Float32Array, r: number): void {
    const { n } = this;
    for (let k = 0; k < 2; k++) {
      const src = v.slice();
      for (let i = 0; i < n; i++) {
        let sum = 0;
        for (let j = -r; j <= r; j++) sum += src[wrap(i + j, n)];
        v[i] = sum / (r * 2 + 1);
      }
    }
  }

  // ───────────────────────────── along the road ─────────────────────────────

  /** A share of the lap → metres. */
  at(share: number): number {
    return wrap(share, 1) * this.len;
  }
  wrap(s: number): number {
    return wrap(s, this.len);
  }
  /** How far it is from `b` to `a` along the road (− = behind). */
  gap(a: number, b: number): number {
    const d = wrap(a - b, this.len);
    return d > this.len / 2 ? d - this.len : d;
  }
  index(s: number): number {
    return Math.floor(wrap(s, this.len) / this.step) % this.n;
  }

  private mix(v: Float32Array, s: number): number {
    const f = wrap(s, this.len) / this.step;
    const i = Math.floor(f) % this.n;
    return lerp(v[i], v[(i + 1) % this.n], f - Math.floor(f));
  }
  bendAt(s: number): number {
    return this.mix(this.bend, s);
  }
  tiltAt(s: number): number {
    return this.mix(this.tilt, s);
  }
  solidAt(s: number): number {
    return this.solid[this.index(s)];
  }
  /** Which way the road runs there: the turn of something that drives along it. */
  yawAt(s: number): number {
    const f = wrap(s, this.len) / this.step;
    const i = Math.floor(f) % this.n;
    const j = (i + 1) % this.n;
    const k = f - Math.floor(f);
    return Math.atan2(lerp(this.dx[i], this.dx[j], k), lerp(this.dz[i], this.dz[j], k));
  }

  /** How high the road itself is (without the ramps). */
  deck(s: number, lat: number): number {
    return this.mix(this.y, s) + clamp(lat, -this.wall, this.wall) * this.mix(this.tilt, s);
  }
  /** … and with them: what the wheels stand on. */
  height(s: number, lat: number): number {
    let y = this.deck(s, lat);
    for (const r of this.def.ramps) {
      const d = this.gap(s, this.at(r.at));
      if (d < 0 || d > r.long || Math.abs(lat - r.lat) > r.half) continue;
      const t = d / r.long;
      y += r.high * (0.35 * t + 0.65 * t * t);
    }
    return y;
  }

  /** The point `s` along the road, `lat` to the right of its middle, `up` above it. */
  point(s: number, lat = 0, up = 0, out = new THREE.Vector3()): THREE.Vector3 {
    const f = wrap(s, this.len) / this.step;
    const i = Math.floor(f) % this.n;
    const j = (i + 1) % this.n;
    const k = f - Math.floor(f);
    const [dx, dz] = [lerp(this.dx[i], this.dx[j], k), lerp(this.dz[i], this.dz[j], k)];
    return out.set(lerp(this.x[i], this.x[j], k) - dz * lat, this.deck(s, lat) + up, lerp(this.z[i], this.z[j], k) + dx * lat);
  }

  /** Where on the road a point is, looking only near where it was (`from`): two parts of the road may cross. */
  locate(x: number, z: number, from: number, out: OnRoad, look = 14): OnRoad {
    const { n } = this;
    const mid = Math.floor(from / this.step);
    let best = 1e18;
    let k = 0;
    for (let j = -look; j <= look; j++) {
      const i = wrap(mid + j, n);
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < best) {
        best = d;
        k = i;
      }
    }
    // From there straight along the road. But on the outside of a bend one comes further than the road does,
    // so look again from the place that gives (or the answer would jump back at every sample of the road).
    let s = k * this.step;
    let lat = 0;
    for (let i = 0; i < 3; i++) {
      const f = wrap(s, this.len) / this.step;
      const a = Math.floor(f) % n;
      const b = (a + 1) % n;
      const t = f - Math.floor(f);
      const [dx, dz] = [lerp(this.dx[a], this.dx[b], t), lerp(this.dz[a], this.dz[b], t)];
      const [ox, oz] = [x - lerp(this.x[a], this.x[b], t), z - lerp(this.z[a], this.z[b], t)];
      lat = -ox * dz + oz * dx;
      s += (ox * dx + oz * dz) / Math.max(0.35, 1 - lerp(this.bend[a], this.bend[b], t) * lat);
    }
    out.s = wrap(s, this.len);
    out.lat = lat;
    return out;
  }

  // ───────────────────────────── the land around it ─────────────────────────────

  private key(x: number, z: number): number {
    return (Math.floor(x / 14) + 500) * 1000 + Math.floor(z / 14) + 500;
  }

  /** The nearest sample within 42 metres. `ground` = only what lies on the ground; `not` = nothing within 45 metres of this one. */
  private closest(x: number, z: number, ground: boolean, not = -1): { i: number; d: number } {
    const o = this.near;
    o.d = 1e9;
    o.i = -1;
    const [cx, cz] = [Math.floor(x / 14), Math.floor(z / 14)];
    for (let a = -3; a <= 3; a++)
      for (let b = -3; b <= 3; b++) {
        const list = this.cells.get((cx + a + 500) * 1000 + cz + b + 500);
        if (!list) continue;
        for (const i of list) {
          if (ground && this.solid[i] < 1) continue;
          if (not >= 0) {
            const q = Math.abs(i - not);
            if (Math.min(q, this.n - q) < 45) continue;
          }
          const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
          if (d < o.d) {
            o.d = d;
            o.i = i;
          }
        }
      }
    o.d = o.i < 0 ? 1e9 : Math.sqrt(o.d);
    return o;
  }

  /** The height of the road's edge as seen from a point beside sample `i`. */
  private edge(i: number, x: number, z: number): number {
    const lat = -(x - this.x[i]) * this.dz[i] + (z - this.z[i]) * this.dx[i];
    return this.y[i] + clamp(lat, -this.wall, this.wall) * this.tilt[i];
  }

  /** The land as it looks: level with the road beside it, and its own again some way off. */
  land(x: number, z: number, base: number): number {
    const { wall } = this;
    const a = this.closest(x, z, true);
    const [i, d] = [a.i, a.d];
    let y = base;
    if (i >= 0) {
      let road = this.edge(i, x, z);
      // between two parts of the road: a slope from the one to the other
      const b = this.closest(x, z, true, i);
      if (b.i >= 0) road = lerp(road, this.edge(b.i, x, z), smoothstep(d / (d + b.d + 1e-3), 0.28, 0.5) * 0.5);
      y = lerp(road, base, smoothstep(d, wall + 1.5, wall + 24));
    }
    // under a bridge there's room for its posts
    const c = this.closest(x, z, false);
    if (c.i >= 0 && this.solid[c.i] < 1 && c.d < wall + 6) {
      const top = this.edge(c.i, x, z) - 1.1;
      if (y > top) y = lerp(top, y, smoothstep(c.d, wall + 1, wall + 6));
    }
    return y;
  }

  /**
   * The world's own ground. It's a coarse net (a point for every three metres),
   * so it's kept well below the road: a fine strip of land lies along it (see
   * race-road.ts), and the two meet outside the barriers.
   */
  ground(x: number, z: number, base: number): number {
    const y = this.land(x, z, base);
    const { d } = this.closest(x, z, false);
    return y - 0.75 * (1 - smoothstep(d, this.wall + 3, this.wall + 7));
  }

  /** May something of radius `r` stand here? */
  free(x: number, z: number, r: number): boolean {
    // the thing one drives through needs more room than the road does
    const t = this.index(this.at(this.def.tunnel.at) + this.def.tunnel.long / 2);
    if (Math.hypot(this.x[t] - x, this.z[t] - z) < this.def.tunnel.room + r) return false;
    return this.closest(x, z, false).d > this.wall + 4 + r;
  }

  /**
   * The cannon of the last lap (a bottle, see race-gates.ts): where its opening
   * is, which way it's turned, and where one comes out of its neck.
   */
  cannon(): { home: THREE.Vector3; yaw: number; pitch: number; aim: THREE.Vector3; mouth: THREE.Vector3 } {
    const { at, lat, to } = this.def.cannon;
    const s = this.at(at);
    const home = this.point(s, lat);
    const goal = this.point(this.at(to));
    const road = this.yawAt(s);
    // some of the way from the road one comes along to the way one is going
    const turn = Math.atan2(goal.x - home.x, goal.z - home.z) - road;
    const yaw = road + Math.atan2(Math.sin(turn), Math.cos(turn)) * 0.42;
    const pitch = 0.36;
    const aim = new THREE.Vector3(Math.sin(yaw) * Math.cos(pitch), Math.sin(pitch), Math.cos(yaw) * Math.cos(pitch));
    return { home, yaw, pitch, aim, mouth: home.clone().setY(home.y + 2.35).addScaledVector(aim, 16.5) };
  }

  /**
   * Is `p` in the glass of the bottle, or closer to it than `room`? Then it slides
   * round it to where there's air: beside it, or under it if that isn't lower than
   * `floor`. `before`: so many metres in front of the opening it begins to give way.
   * `left`: only that way round (on the right there's the barrier).
   */
  outOfGlass(p: THREE.Vector3, room: number, floor: number, before = 0, left = false): boolean {
    const { eye, aim, out, up } = this.glass();
    const q = g0.subVectors(p, eye);
    const t = q.dot(aim);
    if (t < -before || t > 16) return false;
    let i = 1;
    while (i < BELLY.length - 1 && t > BELLY[i][0]) i++;
    const [[t0, r0], [t1, r1]] = [BELLY[i - 1], BELLY[i]];
    const need = (lerp(r0, r1, clamp((t - t0) / (t1 - t0), 0, 1)) + room) * (t < 0 ? smoothstep(t, -before, 0) : 1);
    let [s, h] = [q.dot(out), q.dot(up)];
    if (left) s = Math.max(s, 0.01);
    const r = Math.hypot(s, h);
    if (r >= need) return false;
    const side = s < 0 ? -1 : 1;
    const low = (floor - eye.y - aim.y * t) / up.y;
    [s, h] = r > 0.01 ? [(s * need) / r, (h * need) / r] : [need, 0];
    if (h < low) {
      h = low;
      s = side * Math.sqrt(Math.max(0, need * need - low * low));
    }
    p.copy(eye).addScaledVector(aim, t).addScaledVector(out, s).addScaledVector(up, h);
    return true;
  }

  private glass(): NonNullable<Track['flask']> {
    if (this.flask) return this.flask;
    const { home, yaw, pitch, aim } = this.cannon();
    const [s, c] = [Math.sin(yaw), Math.cos(yaw)];
    // (where it leans across the road, it hangs over those who drive past)
    const across = Math.sin(yaw - this.yawAt(this.at(this.def.cannon.at))) > 0;
    return (this.flask = { eye: home.setY(home.y + 2.35), yaw, aim, out: new THREE.Vector3(c, 0, -s), up: new THREE.Vector3(-s * Math.sin(pitch), Math.cos(pitch), -c * Math.sin(pitch)), free: across ? -0.8 : 1.2 });
  }

  /** How far to the right a picture may be when its vehicle is at `s`, so that the bottle doesn't get in between. At most `lim`. */
  sight(s: number, lim: number): number {
    const d = this.gap(s, this.at(this.def.cannon.at));
    return lerp(lim, this.glass().free, smoothstep(d, -5, 6) * (1 - smoothstep(d, 16, 23)));
  }

  /** Where on the road somebody who's `room` wide on each side gets past the bottle here, to the left of it. */
  pastGlass(s: number, lat: number, room: number, before: number): number {
    const p = this.point(s, lat, 0.9, g1);
    const [x, z] = [p.x, p.z];
    if (!this.outOfGlass(p, room, p.y, before, true)) return lat;
    const yaw = this.yawAt(s);
    // (it lies at an angle: sideways along the road takes a little longer)
    const across = Math.cos(this.glass().yaw - yaw);
    return lat + ((z - p.z) * -Math.sin(yaw) + (x - p.x) * Math.cos(yaw)) / (across * across);
  }

  /** The stretch where another part of the road passes overhead. */
  private roofed(): { at: number; long: number } | undefined {
    const { n, x, y, z } = this;
    let [a, b] = [n, -1];
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j += 2) {
        const [up, apart] = [y[j] - y[i], Math.abs(j - i)];
        if (up < 3 || up > 14 || Math.min(apart, n - apart) < 40 || (x[i] - x[j]) ** 2 + (z[i] - z[j]) ** 2 > this.wall ** 2) continue;
        [a, b] = [Math.min(a, i), Math.max(b, i)];
        break;
      }
    return b < 0 || b - a > n / 4 ? undefined : { at: ((a + b) / 2) * this.step, long: ((b - a) / 2) * this.step };
  }

  /** Is there something low overhead here, or soon – a gate, or the thing one drives through? */
  low(s: number): boolean {
    const { arches, tunnel } = this.def;
    const over = (at: number, long: number) => {
      const ahead = this.gap(at, s);
      return ahead > -long - 3 && ahead < 28;
    };
    return over(1.2, 1) || arches.some((a) => over(this.at(a), 1)) || over(this.at(tunnel.at), tunnel.long) || (!!this.under && over(this.under.at, this.under.long));
  }

  /** Turned towards the road, from (x, z). */
  facing(x: number, z: number): number {
    const { i } = this.closest(x, z, false);
    return i < 0 ? 0 : Math.atan2(this.x[i] - x, this.z[i] - z);
  }

  /** The landmarks, and the one who lives here. */
  heroes(world: RaceWorld): Hero[] {
    const list: Hero[] = this.def.heroes.map((h) => ({ ...h, rot: h.rot ?? this.facing(h.x, h.z) }));
    if (world === 'slik') {
      const s = this.at(0.6);
      const p = this.point(s);
      const yaw = this.yawAt(s);
      list.push({ kind: 'rainbow', x: p.x, z: p.z, y: p.y - 0.3, r: 4, rot: yaw - Math.PI / 2 });
    }
    return [...list, { ...this.def.resident }];
  }

  /** The outline for a map of w × h: points, and how to turn a place in the world into one on the map. */
  map(w: number, h: number, room: number): { path: [number, number][]; to: (x: number, z: number) => [number, number] } {
    let [x0, x1, z0, z1] = [1e9, -1e9, 1e9, -1e9];
    for (let i = 0; i < this.n; i++) {
      x0 = Math.min(x0, this.x[i]);
      x1 = Math.max(x1, this.x[i]);
      z0 = Math.min(z0, this.z[i]);
      z1 = Math.max(z1, this.z[i]);
    }
    const k = Math.min((w - room * 2) / (x1 - x0), (h - room * 2) / (z1 - z0));
    const to = (x: number, z: number): [number, number] => [w / 2 + (x - (x0 + x1) / 2) * k, h / 2 + (z - (z0 + z1) / 2) * k];
    const path: [number, number][] = [];
    for (let i = 0; i < this.n; i += 4) path.push(to(this.x[i], this.z[i]));
    return { path, to };
  }
}
