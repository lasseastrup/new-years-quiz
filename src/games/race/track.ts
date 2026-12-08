import * as THREE from 'three';
import type { WorldId } from '../../content/questions.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { canvasTex } from '../kit.ts';
import type { Hero } from '../props.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Racerløbet: the five tracks. A track is a closed spline sampled every
//  metre; everything (road, walls, boost pads, presents, ground shaping) is
//  built from those samples, and the karts ask it "where am I?".
// ─────────────────────────────────────────────────────────────────────────────

/** [x, z, y] – y is the road height. */
type P3 = [number, number, number];

export interface TrackHero {
  kind: string;
  /** Layout coordinates … */
  x?: number;
  z?: number;
  /** … or a place on the track (fraction of the lap) plus a sideways offset. */
  at?: number;
  side?: number;
  /** Room it needs (keeps scenery away). */
  r: number;
  scale?: number;
  /** 'track' = turn to face the road; 'across' = span the road (local z across it); a number = fixed angle. */
  face?: 'track' | 'across' | number;
  /** Fixed height instead of the ground. */
  y?: number;
}

export interface TrackDef {
  id: WorldId;
  /** Control points in driving order. */
  points: P3[];
  /** Metres from the first control point to the start/finish line. */
  start: number;
  /** Road width. */
  width: number;
  /** Distance from the centre line to the barrier. */
  wall: number;
  /** The whole road is raised this much (the toy track lies on the floor). */
  lift: number;
  /** Boost pads: [fraction of the lap from the first control point, sideways offset]. */
  boosts: [number, number][];
  /** Rows of presents. */
  items: number[];
  /** Jump ramps: [fraction, height]. */
  jumps: [number, number][];
  /** Stretches on stilts (no ground under the road): [from, to] fractions. */
  bridges: [number, number][];
  heroes: TrackHero[];
  /** Havet: the island (polygon in layout coordinates); everything else is sea. */
  island?: [number, number][];
}

export const TRACKS: Record<WorldId, TrackDef> = {
  slik: {
    id: 'slik',
    points: [
      [-30, 0, 0], [30, 0, 0], [70, 4, 0], [100, -14, 0], [108, -50, 2], [88, -78, 4], [56, -80, 3], [36, -58, 1],
      [10, -50, 0], [-14, -70, 0], [-30, -100, 2], [-62, -108, 4], [-92, -92, 6], [-100, -60, 9], [-92, -30, 2], [-66, -6, 0],
    ],
    start: 22,
    width: 14,
    wall: 10,
    lift: 0,
    boosts: [[0.07, 0], [0.45, -3], [0.58, 3], [0.905, 0]],
    items: [0.16, 0.5, 0.7],
    jumps: [[0.805, 1.5]],
    bridges: [],
    heroes: [
      { kind: 'cake', x: -52, z: -54, r: 15 },
      { kind: 'rainbow', at: 0.655, side: 0, r: 4, face: 'across' },
    ],
  },
  stue: {
    id: 'stue',
    points: [
      [-40, 0, 0], [30, 0, 0], [64, 10, 0], [80, 40, 0], [70, 72, 0], [40, 84, 0], [10, 70, 0], [-6, 44, 0],
      [-30, 34, 3], [-60, 44, 6], [-86, 34, 6], [-98, 4, 2], [-88, -20, 0], [-64, -18, 0],
    ],
    start: 14,
    width: 14,
    wall: 7.6,
    lift: 0.35,
    boosts: [[0.115, 0], [0.47, -3], [0.565, 0], [0.925, 3]],
    items: [0.32, 0.62, 0.97],
    jumps: [[0.15, 1.3]],
    bridges: [[0.565, 0.905]],
    heroes: [
      { kind: 'rug', x: -12, z: 34, r: 0, scale: 72 },
      { kind: 'table', at: 0.072, side: 0, r: 0, scale: 30, face: 'across' },
      { kind: 'sofa', x: -2, z: -50, r: 32, face: 0 },
      { kind: 'lamp', x: -46, z: -50, r: 7 },
      { kind: 'tv', x: 16, z: 132, r: 26, face: Math.PI },
      { kind: 'tree', x: -142, z: 10, r: 22, face: 'track' },
      { kind: 'armchair', x: 116, z: 52, r: 17, face: 'track' },
    ],
  },
  maane: {
    id: 'maane',
    points: [
      [-50, 0, 0], [40, 0, 0], [90, 12, 0], [118, 50, 2], [104, 96, 6], [60, 116, 2], [16, 100, 0], [-6, 64, 5],
      [-36, 44, 0], [-80, 56, 0], [-116, 36, 5], [-118, -4, 4], [-92, -16, 0],
    ],
    start: 24,
    width: 15,
    wall: 11,
    lift: 0,
    boosts: [[0.08, 0], [0.17, 3], [0.565, 0], [0.71, -3], [0.955, 0]],
    items: [0.12, 0.47, 0.77],
    jumps: [[0.39, 1.5], [0.59, 1.2]],
    bridges: [],
    heroes: [
      { kind: 'rocket', x: 40, z: 56, r: 14 },
      { kind: 'base', x: 0, z: -50, r: 28 },
      { kind: 'lander', x: 74, z: 72, r: 9, face: 'track' },
      { kind: 'flag', x: 84, z: 60, r: 3, face: 'track' },
      { kind: 'ufo', x: -98, z: 22, r: 0 },
    ],
  },
  skov: {
    id: 'skov',
    points: [
      [-30, 0, 0], [30, 0, 0], [62, -10, 0], [74, -40, 1], [56, -66, 2], [24, -64, 1], [10, -86, 0], [8, -112, 0],
      [-14, -134, 1], [-44, -126, 2], [-56, -94, 4], [-84, -76, 2], [-92, -40, 0], [-70, -12, 0],
    ],
    start: 22,
    width: 13,
    wall: 9.5,
    lift: 0,
    boosts: [[0.103, 0], [0.47, 0], [0.73, 3], [0.9, -3]],
    items: [0.2, 0.42, 0.8],
    jumps: [[0.125, 1.3]],
    bridges: [],
    heroes: [
      { kind: 'cottage', x: -30, z: -62, r: 13, face: 'track' },
      { kind: 'oak', x: 2, z: -38, r: 9 },
      { kind: 'campfire', x: -12, z: -80, r: 6 },
    ],
  },
  hav: {
    id: 'hav',
    points: [
      [-40, 0, 0], [30, 0, 0], [70, 8, 0], [96, 36, 0], [98, 76, 3], [102, 118, 3], [88, 140, 3], [64, 138, 3], [54, 114, 3],
      [52, 80, 0], [24, 60, 0], [-12, 74, 0], [-50, 70, 0], [-80, 46, 0], [-86, 14, 0], [-66, -4, 0],
    ],
    start: 26,
    width: 14,
    wall: 10,
    lift: 0,
    boosts: [[0.08, 0], [0.345, 0], [0.53, 0], [0.7, -3], [0.88, 3]],
    items: [0.13, 0.43, 0.82],
    jumps: [[0.735, 1.3]],
    bridges: [[0.27, 0.565]],
    island: [[-40, 0], [30, 0], [70, 8], [96, 36], [98, 76], [52, 80], [24, 60], [-12, 74], [-50, 70], [-80, 46], [-86, 14], [-66, -4]],
    heroes: [
      { kind: 'lighthouse', x: 78, z: 112, r: 9, y: -1.2 },
      { kind: 'duck', x: 156, z: 56, r: 12, scale: 1.6, face: -2.2 },
      { kind: 'hut', x: 2, z: 30, r: 9, face: 'track' },
    ],
  },
};

/** Length of a jump ramp. */
const RAMP = 7;

export interface Proj {
  /** Nearest sample. */
  i: number;
  /** Distance along the lap. */
  s: number;
  /** Sideways offset from the centre line (+ = right). */
  lat: number;
  /** Road height (with ramps) and the plain road height. */
  y: number;
  yb: number;
  /** Track direction. */
  tx: number;
  tz: number;
}

const smooth = (x: number, a: number, b: number) => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

export class Track {
  readonly def: TrackDef;
  readonly n: number;
  readonly len: number;
  readonly step: number;
  readonly halfW: number;
  readonly wall: number;
  /** The layout is moved so the track is centred on the origin. */
  readonly cx: number;
  readonly cz: number;
  /** Bounding half-size of the centred track. */
  readonly extent: number;
  readonly px: Float32Array;
  readonly pz: Float32Array;
  /** Road height for driving (with jump ramps). */
  readonly py: Float32Array;
  /** Road height as drawn. */
  readonly by: Float32Array;
  readonly dx: Float32Array;
  readonly dz: Float32Array;
  /** Signed turn rate (radians per metre, + = left). */
  readonly curv: Float32Array;
  /** 1 = the road lies on the ground, 0 = on stilts. */
  readonly solid: Float32Array;
  /** 0 … 1 how much this sample is a bridge (for drawing stilts). */
  readonly bridge: Float32Array;
  private grid = new Map<number, number[]>();
  private readonly cell = 12;

  constructor(def: TrackDef) {
    this.def = def;
    this.halfW = def.width / 2;
    this.wall = def.wall;
    const ctrl = def.points.map(([x, z, y]) => new THREE.Vector3(x, y, z));
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (const v of ctrl) {
      minX = Math.min(minX, v.x);
      maxX = Math.max(maxX, v.x);
      minZ = Math.min(minZ, v.z);
      maxZ = Math.max(maxZ, v.z);
    }
    this.cx = (minX + maxX) / 2;
    this.cz = (minZ + maxZ) / 2;
    this.extent = Math.max(maxX - minX, maxZ - minZ) / 2;
    for (const v of ctrl) {
      v.x -= this.cx;
      v.z -= this.cz;
    }
    const curve = new THREE.CatmullRomCurve3(ctrl, true, 'centripetal', 0.5);
    this.len = curve.getLength();
    const n = (this.n = Math.round(this.len));
    this.step = this.len / n;
    const pts = curve.getSpacedPoints(n);
    const k0 = Math.round(def.start / this.step);
    this.px = new Float32Array(n);
    this.pz = new Float32Array(n);
    this.py = new Float32Array(n);
    this.by = new Float32Array(n);
    this.dx = new Float32Array(n);
    this.dz = new Float32Array(n);
    this.curv = new Float32Array(n);
    this.solid = new Float32Array(n).fill(1);
    this.bridge = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const p = pts[(i + k0) % n];
      this.px[i] = p.x;
      this.pz[i] = p.z;
      this.by[i] = p.y + def.lift;
    }
    // jump ramps (only for driving; the ramp itself is a separate mesh)
    this.py.set(this.by);
    for (const [f, h] of def.jumps) {
      const sj = this.index(this.sAt(f)) * this.step;
      for (let i = 0; i < n; i++) {
        const ds = this.diff(i * this.step, sj);
        if (ds >= -RAMP && ds <= 0) {
          const t = (ds + RAMP) / RAMP;
          this.py[i] += h * (t * 0.55 + t * t * 0.45);
        }
      }
    }
    for (let i = 0; i < n; i++) {
      const a = (i - 1 + n) % n;
      const b = (i + 1) % n;
      const ddx = this.px[b] - this.px[a];
      const ddz = this.pz[b] - this.pz[a];
      const l = Math.hypot(ddx, ddz) || 1;
      this.dx[i] = ddx / l;
      this.dz[i] = ddz / l;
    }
    const head = (i: number) => Math.atan2(this.dx[(i + n) % n], this.dz[(i + n) % n]);
    for (let i = 0; i < n; i++) {
      let d = head(i + 5) - head(i - 5);
      while (d > Math.PI) d -= Math.PI * 2;
      while (d < -Math.PI) d += Math.PI * 2;
      this.curv[i] = d / (10 * this.step);
    }
    // bridges fade in and out over a few metres (so the ground doesn't jump)
    for (const [f0, f1] of def.bridges) {
      const s0 = this.sAt(f0);
      const s1 = this.sAt(f1);
      const span = this.diff(s1, s0);
      for (let i = 0; i < n; i++) {
        const d = this.diff(i * this.step, s0);
        if (d < -10 || d > span + 10) continue;
        const k = Math.min(smooth(d, -8, 2), 1 - smooth(d, span - 2, span + 8));
        this.solid[i] = Math.min(this.solid[i], 1 - k);
        this.bridge[i] = Math.max(this.bridge[i], d >= 0 && d <= span ? 1 : 0);
      }
    }
    for (let i = 0; i < n; i++) {
      const key = this.key(Math.floor(this.px[i] / this.cell), Math.floor(this.pz[i] / this.cell));
      let list = this.grid.get(key);
      if (!list) this.grid.set(key, (list = []));
      list.push(i);
    }
  }

  private key(ix: number, iz: number): number {
    return (ix + 1000) * 4096 + (iz + 1000);
  }

  /** Lap distance of a fraction measured from the first control point. */
  sAt(f: number): number {
    return this.wrap(f * this.len - this.def.start);
  }

  wrap(s: number): number {
    return ((s % this.len) + this.len) % this.len;
  }

  /** a − b along the lap, in (−len/2, len/2]. */
  diff(a: number, b: number): number {
    let d = this.wrap(a - b);
    if (d > this.len / 2) d -= this.len;
    return d;
  }

  /** Sample index at a lap distance. */
  index(s: number): number {
    return Math.round(this.wrap(s) / this.step) % this.n;
  }

  /** The nearest sample within maxD (−1 if none). */
  nearSample(x: number, z: number, maxD = 40): { i: number; d: number } {
    const c = this.cell;
    const r = Math.ceil(maxD / c);
    const ix = Math.floor(x / c);
    const iz = Math.floor(z / c);
    let best = -1;
    let bd = maxD * maxD;
    for (let a = -r; a <= r; a++)
      for (let b = -r; b <= r; b++) {
        const list = this.grid.get(this.key(ix + a, iz + b));
        if (!list) continue;
        for (const i of list) {
          const ddx = this.px[i] - x;
          const ddz = this.pz[i] - z;
          const d2 = ddx * ddx + ddz * ddz;
          if (d2 < bd) {
            bd = d2;
            best = i;
          }
        }
      }
    return { i: best, d: best >= 0 ? Math.sqrt(bd) : Infinity };
  }

  /** Nearest sample, searching only around `hint` (last frame's sample) so close stretches never get mixed up. */
  locate(x: number, z: number, hint: number): number {
    const n = this.n;
    if (hint >= 0) {
      let best = hint;
      let bd = Infinity;
      for (let k = -12; k <= 12; k++) {
        const i = (hint + k + n) % n;
        const ddx = this.px[i] - x;
        const ddz = this.pz[i] - z;
        const d2 = ddx * ddx + ddz * ddz;
        if (d2 < bd) {
          bd = d2;
          best = i;
        }
      }
      if (bd < 30 * 30) return best;
    }
    const q = this.nearSample(x, z, 300);
    return q.i >= 0 ? q.i : 0;
  }

  /** Where (x, z) is relative to the track near sample i. */
  project(i: number, x: number, z: number, o: Proj): Proj {
    const n = this.n;
    const { px, pz } = this;
    const s2 = this.step * this.step;
    let a = i;
    let b = (i + 1) % n;
    let t = ((x - px[a]) * (px[b] - px[a]) + (z - pz[a]) * (pz[b] - pz[a])) / s2;
    if (t < 0) {
      b = a;
      a = (i - 1 + n) % n;
      t = ((x - px[a]) * (px[b] - px[a]) + (z - pz[a]) * (pz[b] - pz[a])) / s2;
    }
    t = Math.min(1, Math.max(0, t));
    const cx = px[a] + (px[b] - px[a]) * t;
    const cz = pz[a] + (pz[b] - pz[a]) * t;
    let tx = this.dx[a] + (this.dx[b] - this.dx[a]) * t;
    let tz = this.dz[a] + (this.dz[b] - this.dz[a]) * t;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    o.i = t < 0.5 ? a : b;
    o.s = (a + t) * this.step;
    o.lat = (x - cx) * -tz + (z - cz) * tx;
    o.y = this.py[a] + (this.py[b] - this.py[a]) * t;
    o.yb = this.by[a] + (this.by[b] - this.by[a]) * t;
    o.tx = tx;
    o.tz = tz;
    return o;
  }

  /** A point at lap distance s, `lat` to the side, on the drawn road. */
  pointAt(s: number, lat: number, out = new THREE.Vector3()): THREE.Vector3 {
    const n = this.n;
    const f = this.wrap(s) / this.step;
    const a = Math.floor(f) % n;
    const b = (a + 1) % n;
    const t = f - Math.floor(f);
    let tx = this.dx[a] + (this.dx[b] - this.dx[a]) * t;
    let tz = this.dz[a] + (this.dz[b] - this.dz[a]) * t;
    const l = Math.hypot(tx, tz) || 1;
    tx /= l;
    tz /= l;
    out.set(
      this.px[a] + (this.px[b] - this.px[a]) * t - tz * lat,
      this.by[a] + (this.by[b] - this.by[a]) * t,
      this.pz[a] + (this.pz[b] - this.pz[a]) * t + tx * lat,
    );
    return out;
  }

  /** Track direction at lap distance s. */
  dirAt(s: number, out = new THREE.Vector3()): THREE.Vector3 {
    const i = this.index(s);
    return out.set(this.dx[i], 0, this.dz[i]);
  }

  /** The final ground height: flattened under the road, an island in the sea for Havet. */
  ground(x: number, z: number, base: number): number {
    if (this.def.id === 'stue') return 0;
    let b = base;
    if (this.def.island) b = this.islandHeight(x, z, base);
    const q = this.nearSample(x, z, this.wall + 16);
    if (q.i < 0) return b;
    const solid = this.solid[q.i];
    if (solid <= 0) return b;
    const k = smooth(q.d, this.wall + 0.6, this.wall + 15);
    const flat = this.by[q.i] - 0.08 + (b - (this.by[q.i] - 0.08)) * k;
    return b + (flat - b) * solid;
  }

  private islandHeight(x: number, z: number, sea: number): number {
    const poly = this.def.island!;
    // signed distance to the island outline (negative inside)
    let inside = false;
    let dmin = Infinity;
    for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
      const ax = poly[j][0] - this.cx;
      const az = poly[j][1] - this.cz;
      const bx = poly[i][0] - this.cx;
      const bz = poly[i][1] - this.cz;
      if (bz > z !== az > z && x < ((ax - bx) * (z - bz)) / (az - bz) + bx) inside = !inside;
      const ex = ax - bx;
      const ez = az - bz;
      const t = Math.max(0, Math.min(1, ((x - bx) * ex + (z - bz) * ez) / (ex * ex + ez * ez)));
      dmin = Math.min(dmin, Math.hypot(x - (bx + ex * t), z - (bz + ez * t)));
    }
    const land = 0.75 + Math.sin(x * 0.08) * Math.cos(z * 0.07) * 0.3 + (inside ? Math.min(dmin, 30) * 0.03 : 0);
    if (inside) return land;
    return land + (sea - land) * smooth(dmin, 11, 46);
  }

  /** May scenery of radius r stand here? (not on or right next to the road) */
  free(x: number, z: number, r: number): boolean {
    const clear = this.wall + r + 4;
    const q = this.nearSample(x, z, clear + 2);
    return q.d >= clear;
  }

  /** The landmarks, in world coordinates. */
  heroes(): Hero[] {
    return this.def.heroes.map((h) => {
      let x: number;
      let z: number;
      if (h.at !== undefined) {
        const p = this.pointAt(this.sAt(h.at), h.side ?? 0);
        x = p.x;
        z = p.z;
      } else {
        x = (h.x ?? 0) - this.cx;
        z = (h.z ?? 0) - this.cz;
      }
      const q = this.nearSample(x, z, 600);
      const i = Math.max(0, q.i);
      let rot = 0;
      if (h.face === 'track') rot = Math.atan2(this.px[i] - x, this.pz[i] - z);
      else if (h.face === 'across') rot = Math.atan2(-this.dz[i], this.dx[i]);
      else if (typeof h.face === 'number') rot = h.face;
      return { kind: h.kind, x, z, rot, scale: h.scale, r: h.r, y: h.y };
    });
  }
}

// ═════════════════════════════ drawing ═════════════════════════════

interface Style {
  road(): THREE.Texture;
  /** Metres of road per texture repeat. */
  roadLen: number;
  roadRough: number;
  roadEmissive?: () => THREE.Texture;
  curb: [string, string] | null;
  wall:
    | { kind: 'solid'; colors: [string, string]; h: number; t: number; glow?: string; metal?: number }
    | { kind: 'rail'; wood: string; post: string; h: number }
    | { kind: 'lip'; color: string; h: number };
  stilts: 'books' | 'pier' | null;
  sign: [string, string];
  pad: [string, string];
}

function blocks(a: string, b: string): THREE.CanvasTexture {
  const t = canvasTex(8, 64, (c, w, h) => {
    c.fillStyle = a;
    c.fillRect(0, 0, w, h / 2);
    c.fillStyle = b;
    c.fillRect(0, h / 2, w, h / 2);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.magFilter = THREE.NearestFilter;
  return t;
}

function repeatV(t: THREE.Texture): THREE.Texture {
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

const STYLES: Record<WorldId, Style> = {
  slik: {
    // a road made of chocolate bars
    road: () =>
      repeatV(
        canvasTex(256, 256, (c, w, h) => {
          c.fillStyle = '#3b1d0c';
          c.fillRect(0, 0, w, h);
          const cols = 3;
          const rows = 2;
          const gw = w / cols;
          const gh = h / rows;
          const g = 8;
          for (let i = 0; i < cols; i++)
            for (let j = 0; j < rows; j++) {
              const x = i * gw + g / 2;
              const y = j * gh + g / 2;
              const bw = gw - g;
              const bh = gh - g;
              const grd = c.createLinearGradient(x, y, x + bw, y + bh);
              grd.addColorStop(0, '#93542c');
              grd.addColorStop(0.5, '#74401f');
              grd.addColorStop(1, '#5a2f15');
              c.fillStyle = grd;
              c.fillRect(x, y, bw, bh);
              c.fillStyle = 'rgba(255,220,180,0.22)';
              c.fillRect(x, y, bw, 5);
              c.fillRect(x, y, 5, bh);
              c.fillStyle = 'rgba(0,0,0,0.28)';
              c.fillRect(x, y + bh - 5, bw, 5);
              c.fillRect(x + bw - 5, y, 5, bh);
            }
        }),
      ),
    roadLen: 7,
    roadRough: 0.35,
    curb: ['#ff4f9a', '#ffffff'],
    wall: { kind: 'solid', colors: ['#ff2d55', '#ffffff'], h: 1.1, t: 0.7 },
    stilts: null,
    sign: ['#ff4f9a', '#ffffff'],
    pad: ['#3ddcff', '#ffffff'],
  },
  stue: {
    // an orange plastic toy-car track
    road: () =>
      repeatV(
        canvasTex(256, 256, (c, w, h) => {
          c.fillStyle = '#ff7417';
          c.fillRect(0, 0, w, h);
          c.fillStyle = 'rgba(120,30,0,0.12)';
          c.fillRect(w * 0.08, 0, w * 0.37, h);
          c.fillRect(w * 0.55, 0, w * 0.37, h);
          c.fillStyle = 'rgba(255,240,220,0.75)';
          c.fillRect(w * 0.49, 0, w * 0.02, h * 0.5);
          c.fillStyle = 'rgba(255,255,255,0.12)';
          c.fillRect(0, 0, w, 3);
          c.fillStyle = 'rgba(90,20,0,0.35)';
          c.fillRect(0, h - 3, w, 3);
        }),
      ),
    roadLen: 6,
    roadRough: 0.52,
    curb: null,
    wall: { kind: 'lip', color: '#ff6a0a', h: 0.75 },
    stilts: 'books',
    sign: ['#1d3557', '#ffd23f'],
    pad: ['#ffe14d', '#ffffff'],
  },
  maane: {
    road: () =>
      repeatV(
        canvasTex(256, 512, (c, w, h) => {
          c.fillStyle = '#3a3d48';
          c.fillRect(0, 0, w, h);
          for (let i = 0; i < 4000; i++) {
            const v = 40 + Math.random() * 50;
            c.fillStyle = `rgba(${v},${v},${v + 8},0.6)`;
            c.fillRect(Math.random() * w, Math.random() * h, 2, 2);
          }
          // panel seams
          c.fillStyle = 'rgba(0,0,0,0.35)';
          for (let y = 0; y < h; y += 128) c.fillRect(0, y, w, 3);
          c.fillStyle = '#e8ecf5';
          c.fillRect(w * 0.04, 0, 4, h);
          c.fillRect(w * 0.96 - 4, 0, 4, h);
          c.fillStyle = '#7ff4ff';
          c.fillRect(w * 0.5 - 3, 0, 6, h * 0.45);
        }),
      ),
    roadEmissive: () =>
      repeatV(
        canvasTex(64, 512, (c, w, h) => {
          c.fillStyle = '#000000';
          c.fillRect(0, 0, w, h);
          c.fillStyle = '#ffffff';
          c.fillRect(w * 0.5 - 1, 0, 2, h * 0.45);
        }),
      ),
    roadLen: 10,
    roadRough: 0.55,
    curb: ['#33e1ff', '#1d2030'],
    wall: { kind: 'solid', colors: ['#9aa3b5', '#7b8496'], h: 1.0, t: 0.6, glow: '#33e1ff', metal: 0.7 },
    stilts: null,
    sign: ['#11131c', '#33e1ff'],
    pad: ['#ff4fd8', '#ffffff'],
  },
  skov: {
    // a dirt road with ruts and grassy edges
    road: () =>
      repeatV(
        canvasTex(256, 256, (c, w, h) => {
          c.fillStyle = '#8f6c45';
          c.fillRect(0, 0, w, h);
          for (let i = 0; i < 3500; i++) {
            const v = Math.random();
            c.fillStyle = v < 0.5 ? 'rgba(70,48,28,0.5)' : 'rgba(190,160,120,0.45)';
            c.fillRect(Math.random() * w, Math.random() * h, 2 + Math.random() * 2, 2 + Math.random() * 2);
          }
          c.fillStyle = 'rgba(60,40,22,0.35)';
          for (const x of [0.3, 0.7]) c.fillRect(w * x - 10, 0, 20, h);
          for (const [x0, x1] of [[0, 0.06], [0.94, 1]]) {
            for (let i = 0; i < 260; i++) {
              const g = 90 + Math.random() * 70;
              c.fillStyle = `rgb(${g * 0.45},${g},${g * 0.35})`;
              c.fillRect(w * (x0 + Math.random() * (x1 - x0)), Math.random() * h, 2, 6 + Math.random() * 6);
            }
          }
        }),
      ),
    roadLen: 8,
    roadRough: 0.95,
    curb: null,
    wall: { kind: 'rail', wood: '#6b4a2b', post: '#4e3420', h: 1.1 },
    stilts: null,
    sign: ['#2b2d42', '#ffb703'],
    pad: ['#ffb703', '#ffffff'],
  },
  hav: {
    // a wooden boardwalk
    road: () =>
      repeatV(
        canvasTex(256, 512, (c, w, h) => {
          const n = 32;
          const ph = h / n;
          for (let i = 0; i < n; i++) {
            const tone = 0.85 + Math.random() * 0.25;
            c.fillStyle = `rgb(${Math.min(255, 196 * tone)},${Math.min(255, 150 * tone)},${Math.min(255, 104 * tone)})`;
            c.fillRect(0, i * ph, w, ph);
            c.strokeStyle = 'rgba(90,55,25,0.25)';
            for (let k = 0; k < 4; k++) {
              c.beginPath();
              const y = i * ph + Math.random() * ph;
              c.moveTo(0, y);
              c.bezierCurveTo(w * 0.3, y + 2, w * 0.6, y - 2, w, y + 1);
              c.stroke();
            }
            c.fillStyle = 'rgba(50,28,10,0.8)';
            c.fillRect(0, i * ph, w, 2);
            c.fillStyle = 'rgba(40,30,20,0.6)';
            for (const x of [0.05, 0.5, 0.95]) c.fillRect(w * x - 2, i * ph + ph / 2 - 2, 4, 4);
          }
        }),
      ),
    roadLen: 8,
    roadRough: 0.8,
    curb: ['#8a5a32', '#7a4e2a'],
    wall: { kind: 'rail', wood: '#f4f1ea', post: '#e8e2d4', h: 1.1 },
    stilts: 'pier',
    sign: ['#e63946', '#ffffff'],
    pad: ['#3ddcff', '#ffffff'],
  },
};

/** Sweep a cross-section along part of the track. `prof` = [sideways, height above the road] points. */
function sweep(
  tr: Track,
  prof: [number, number][],
  vLen: number,
  o: { from?: number; to?: number; lift?: (i: number) => number } = {},
): THREE.BufferGeometry {
  const n = tr.n;
  const i0 = o.from ?? 0;
  const count = o.to !== undefined ? o.to - i0 : n;
  // a whole number of texture repeats per lap avoids a seam at the start line
  const reps = Math.max(1, Math.round(tr.len / vLen));
  const vScale = reps / tr.len;
  const m = prof.length;
  const pos = new Float32Array((count + 1) * m * 3);
  const uv = new Float32Array((count + 1) * m * 2);
  // u: across the profile (by length)
  const us: number[] = [0];
  for (let j = 1; j < m; j++) us.push(us[j - 1] + Math.hypot(prof[j][0] - prof[j - 1][0], prof[j][1] - prof[j - 1][1]));
  const total = us[m - 1] || 1;
  for (let k = 0; k <= count; k++) {
    const i = (i0 + k) % n;
    const lift = o.lift ? o.lift(i) : 0;
    const rx = -tr.dz[i];
    const rz = tr.dx[i];
    for (let j = 0; j < m; j++) {
      const [lat, dy] = prof[j];
      const q = (k * m + j) * 3;
      pos[q] = tr.px[i] + rx * lat;
      pos[q + 1] = tr.by[i] + dy + lift;
      pos[q + 2] = tr.pz[i] + rz * lat;
      const w = (k * m + j) * 2;
      uv[w] = us[j] / total;
      uv[w + 1] = (i0 + k) * tr.step * vScale;
    }
  }
  const idx: number[] = [];
  for (let k = 0; k < count; k++)
    for (let j = 0; j < m - 1; j++) {
      const a = k * m + j;
      const b = a + m;
      idx.push(a, a + 1, b, a + 1, b + 1, b);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

function chevronTex(bg: string, fg: string): THREE.CanvasTexture {
  return canvasTex(256, 128, (c, w, h) => {
    c.fillStyle = bg;
    c.beginPath();
    c.roundRect(0, 0, w, h, 14);
    c.fill();
    c.fillStyle = fg;
    for (let i = 0; i < 3; i++) {
      const x = 40 + i * 70;
      c.beginPath();
      c.moveTo(x, 18);
      c.lineTo(x + 46, h / 2);
      c.lineTo(x, h - 18);
      c.lineTo(x - 22, h - 18);
      c.lineTo(x + 24, h / 2);
      c.lineTo(x - 22, 18);
      c.closePath();
      c.fill();
    }
  });
}

function padTex(a: string, b: string): THREE.CanvasTexture {
  const t = canvasTex(128, 256, (c, w, h) => {
    c.fillStyle = 'rgba(0,0,0,0)';
    c.clearRect(0, 0, w, h);
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, a);
    g.addColorStop(0.5, b);
    g.addColorStop(1, a);
    c.fillStyle = g;
    for (let i = 0; i < 2; i++) {
      const y = i * (h / 2);
      c.beginPath();
      c.moveTo(w * 0.1, y + h * 0.36);
      c.lineTo(w * 0.5, y + h * 0.1);
      c.lineTo(w * 0.9, y + h * 0.36);
      c.lineTo(w * 0.9, y + h * 0.46);
      c.lineTo(w * 0.5, y + h * 0.22);
      c.lineTo(w * 0.1, y + h * 0.46);
      c.closePath();
      c.fill();
    }
    c.strokeStyle = a;
    c.lineWidth = 6;
    c.strokeRect(3, -10, w - 6, h + 20);
  });
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

function giftTex(color: string): THREE.CanvasTexture {
  return canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = color;
    c.fillRect(0, 0, w, h);
    c.fillStyle = 'rgba(255,255,255,0.25)';
    for (let i = 0; i < 14; i++) {
      c.beginPath();
      c.arc(Math.random() * w, Math.random() * h, 4 + Math.random() * 5, 0, Math.PI * 2);
      c.fill();
    }
    c.fillStyle = '#ffd23f';
    c.fillRect(w / 2 - 10, 0, 20, h);
    c.fillRect(0, h / 2 - 10, w, 20);
    c.fillStyle = 'rgba(255,255,255,0.5)';
    c.fillRect(w / 2 - 10, 0, 4, h);
  });
}

export interface Gift {
  root: THREE.Group;
  s: number;
  lat: number;
  pos: THREE.Vector3;
  /** Seconds until it comes back (0 = there). */
  away: number;
  phase: number;
}

export interface Pad {
  s: number;
  lat: number;
}

export interface TrackBuild {
  root: THREE.Group;
  gifts: Gift[];
  pads: Pad[];
  /** Start lights: how many red lamps are lit, or green. */
  setLights(red: number, green: boolean): void;
  update(dt: number, t: number): void;
}

/** Build everything you can see of a track. */
export function buildTrack(tr: Track): TrackBuild {
  const st = STYLES[tr.def.id];
  const root = new THREE.Group();
  root.name = 'track';
  const n = tr.n;
  const hw = tr.halfW;
  const animators: ((dt: number, t: number) => void)[] = [];

  // ── road ──
  const roadMat = new THREE.MeshStandardMaterial({
    map: st.road(),
    roughness: st.roadRough,
    metalness: 0.02,
    polygonOffset: true,
    polygonOffsetFactor: -2,
    polygonOffsetUnits: -2,
  });
  if (st.roadEmissive) {
    roadMat.emissiveMap = st.roadEmissive();
    roadMat.emissive.set('#33e1ff');
    roadMat.emissiveIntensity = 2.2;
  }
  const road = new THREE.Mesh(sweep(tr, [[-hw, 0], [hw, 0]], st.roadLen), roadMat);
  road.name = 'road';
  root.add(road);

  // the road's edges go down into the ground (no gaps where the ground dips)
  const skirtMat = new THREE.MeshStandardMaterial({ color: '#2a2320', roughness: 0.95, side: THREE.DoubleSide });
  const edge = st.curb ? hw + 1.2 : hw;
  for (const s of [-1, 1]) root.add(new THREE.Mesh(sweep(tr, [[s * edge, 0.02], [s * edge, -0.9]], 10), skirtMat));

  // curbs
  if (st.curb) {
    const tex = blocks(st.curb[0], st.curb[1]);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
    if (tr.def.id === 'maane') {
      mat.emissiveMap = tex;
      mat.emissive.set('#ffffff');
      mat.emissiveIntensity = 0.8;
    }
    for (const s of [-1, 1]) {
      const g = sweep(tr, s < 0 ? [[-hw - 1.2, 0.04], [-hw, 0.04]] : [[hw, 0.04], [hw + 1.2, 0.04]], 4);
      root.add(new THREE.Mesh(g, mat));
    }
  }

  // ── walls ──
  const W = tr.wall;
  const wall = st.wall;
  if (wall.kind === 'solid') {
    const tex = blocks(wall.colors[0], wall.colors[1]);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.4, metalness: wall.metal ?? 0.05, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const a = s * W;
      const b = s * (W + wall.t);
      root.add(new THREE.Mesh(sweep(tr, [[a, -1.2], [a, wall.h], [b, wall.h], [b, -1.2]], 3), mat));
      if (wall.glow) {
        const glowMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(wall.glow).multiplyScalar(2.2), toneMapped: false });
        const c = s * (W + wall.t * 0.5);
        root.add(new THREE.Mesh(sweep(tr, [[c - 0.12, wall.h + 0.02], [c + 0.12, wall.h + 0.02]], 10), glowMat));
      }
    }
  } else if (wall.kind === 'lip') {
    const mat = new THREE.MeshStandardMaterial({ color: wall.color, roughness: 0.3, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const a = s * hw;
      const b = s * (hw + 0.6);
      root.add(new THREE.Mesh(sweep(tr, [[a, 0], [a, wall.h], [b, wall.h], [b, -0.45], [a, -0.45]], 6), mat));
    }
    // the plastic strip has a thickness
    root.add(new THREE.Mesh(sweep(tr, [[-hw - 0.6, -0.45], [hw + 0.6, -0.45]], 6), mat));
  } else {
    // a wooden fence: two rails and posts
    const wood = new THREE.MeshStandardMaterial({ color: wall.wood, roughness: 0.85 });
    for (const s of [-1, 1]) {
      for (const h of [0.45, wall.h]) {
        const a = s * W;
        const b = s * (W + 0.25);
        root.add(new THREE.Mesh(sweep(tr, [[a, h - 0.2], [a, h], [b, h], [b, h - 0.2], [a, h - 0.2]], 4), wood));
      }
    }
    const posts: THREE.Matrix4[] = [];
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i += 3) {
      for (const s of [-1, 1]) {
        const lat = s * (W + 0.12);
        const x = tr.px[i] - tr.dz[i] * lat;
        const z = tr.pz[i] + tr.dx[i] * lat;
        posts.push(m.clone().makeTranslation(x, tr.by[i] + wall.h / 2 - 0.4, z));
      }
    }
    const pm = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, wall.h + 0.8, 0.32), new THREE.MeshStandardMaterial({ color: wall.post, roughness: 0.85 }), posts.length);
    posts.forEach((mm, i) => pm.setMatrixAt(i, mm));
    pm.computeBoundingSphere();
    root.add(pm);
  }

  // ── stilts under bridges ──
  if (st.stilts) {
    const ranges: [number, number][] = [];
    let start = -1;
    for (let i = 0; i <= n; i++) {
      const on = i < n && tr.bridge[i] > 0;
      if (on && start < 0) start = i;
      if (!on && start >= 0) {
        ranges.push([start, i]);
        start = -1;
      }
    }
    const deckMat = new THREE.MeshStandardMaterial({ color: st.stilts === 'books' ? '#e85d0c' : '#7a5230', roughness: 0.8, side: THREE.DoubleSide });
    for (const [a, b] of ranges) {
      const e = st.stilts === 'books' ? hw + 0.6 : W + 0.3;
      root.add(new THREE.Mesh(sweep(tr, [[-e, -0.02], [-e, -0.6], [e, -0.6], [e, -0.02]], 6, { from: a, to: b }), deckMat));
      if (st.stilts === 'pier') {
        // wide deck so the fence stands on something
        root.add(new THREE.Mesh(sweep(tr, [[-W - 0.3, -0.03], [-hw, -0.03]], 8, { from: a, to: b }), roadMat));
        root.add(new THREE.Mesh(sweep(tr, [[hw, -0.03], [W + 0.3, -0.03]], 8, { from: a, to: b }), roadMat));
      }
    }
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const col = new THREE.Color();
    if (st.stilts === 'books') {
      // stacks of books hold up the toy track
      const mats: THREE.Matrix4[] = [];
      const cols: string[] = [];
      const bookCols = ['#8e2c48', '#2c5d8e', '#2e7d4f', '#c9a227', '#6b3fa0', '#d1495b', '#edae49', '#00798c'];
      for (const [a, b] of ranges) {
        for (let i = a + 4; i < b - 2; i += 11) {
          const top = tr.by[i] - 0.6;
          if (top < 0.6) continue;
          let y = 0;
          let k = 0;
          const yaw = Math.atan2(tr.dx[i], tr.dz[i]);
          while (y < top - 0.05) {
            const th = Math.min(top - y, 0.9 + ((i * 7 + k * 13) % 5) * 0.18);
            q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), yaw + (((i + k * 3) % 7) - 3) * 0.04);
            v.set(tr.px[i] + (((k * 5) % 3) - 1) * 0.3, y + th / 2, tr.pz[i]);
            sc.set(12 - (k % 3) * 0.8, th, 6 - (k % 2) * 0.6);
            mats.push(m.clone().compose(v, q, sc));
            cols.push(bookCols[(i + k * 3) % bookCols.length]);
            y += th;
            k++;
          }
        }
      }
      const books = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.75 }), Math.max(1, mats.length));
      mats.forEach((mm, i) => {
        books.setMatrixAt(i, mm);
        books.setColorAt(i, col.set(cols[i]));
      });
      books.count = mats.length;
      books.computeBoundingSphere();
      root.add(books);
      // white page edges
      const pages = new THREE.InstancedMesh(new THREE.BoxGeometry(1, 1, 1), new THREE.MeshStandardMaterial({ color: '#f4efe1', roughness: 0.9 }), Math.max(1, mats.length));
      const shrink = new THREE.Matrix4().makeScale(1.006, 0.82, 0.94);
      mats.forEach((mm, i) => pages.setMatrixAt(i, mm.clone().multiply(shrink)));
      pages.count = mats.length;
      pages.computeBoundingSphere();
      root.add(pages);
    } else {
      // wooden piles down into the sea
      const mats: THREE.Matrix4[] = [];
      for (const [a, b] of ranges) {
        for (let i = a; i < b; i += 5) {
          for (const lat of [-W, -hw * 0.35, hw * 0.35, W]) {
            const x = tr.px[i] - tr.dz[i] * lat;
            const z = tr.pz[i] + tr.dx[i] * lat;
            const top = tr.by[i] - 0.5;
            const bottom = -6;
            mats.push(m.clone().compose(v.set(x, (top + bottom) / 2, z), q.identity(), sc.set(1, top - bottom, 1)));
          }
        }
      }
      const piles = new THREE.InstancedMesh(new THREE.CylinderGeometry(0.32, 0.38, 1, 10), new THREE.MeshStandardMaterial({ color: '#5c4026', roughness: 0.9 }), Math.max(1, mats.length));
      mats.forEach((mm, i) => piles.setMatrixAt(i, mm));
      piles.count = mats.length;
      piles.computeBoundingSphere();
      root.add(piles);
    }
  }

  // ── start / finish ──
  const checker = canvasTex(256, 64, (c, w, h) => {
    const s = h / 2;
    for (let x = 0; x < w / s; x++)
      for (let y = 0; y < 2; y++) {
        c.fillStyle = (x + y) % 2 ? '#111111' : '#ffffff';
        c.fillRect(x * s, y * s, s, s);
      }
  });
  {
    const g = sweep(tr, [[-hw, 0.05], [hw, 0.05]], 1000, { from: n - 1, to: n + 1 });
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, (Math.floor(i / 2) / 2) * 1);
    const line = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: checker, roughness: 0.6, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }));
    root.add(line);
  }
  const lamps: THREE.MeshBasicMaterial[] = [];
  {
    const gantry = new THREE.Group();
    const p0 = tr.pointAt(0, 0);
    gantry.position.copy(p0);
    gantry.rotation.y = Math.atan2(tr.dx[0], tr.dz[0]);
    const span = W + 1.2;
    const pillarMat = new THREE.MeshStandardMaterial({ map: checker, roughness: 0.5 });
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.BoxGeometry(1.1, 9, 1.1), pillarMat);
      p.position.set(-s * span, 4.5, 0);
      gantry.add(p);
    }
    const banner = canvasTex(1024, 160, (c, w, h) => {
      c.fillStyle = '#16123a';
      c.fillRect(0, 0, w, h);
      const sq = h / 4;
      for (const x0 of [0, w - sq * 4])
        for (let x = 0; x < 4; x++)
          for (let y = 0; y < 4; y++) {
            c.fillStyle = (x + y) % 2 ? '#111111' : '#ffffff';
            c.fillRect(x0 + x * sq, y * sq, sq, sq);
          }
      c.font = `700 104px ${FONT_FUN}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineWidth = 10;
      c.strokeStyle = '#c8102e';
      c.strokeText('START · MÅL', w / 2, h / 2 + 6);
      c.fillStyle = '#ffd23f';
      c.fillText('START · MÅL', w / 2, h / 2 + 6);
    });
    const beam = new THREE.Mesh(new THREE.BoxGeometry(span * 2 + 1.1, 2, 0.8), [
      new THREE.MeshStandardMaterial({ color: '#16123a' }),
      new THREE.MeshStandardMaterial({ color: '#16123a' }),
      new THREE.MeshStandardMaterial({ color: '#16123a' }),
      new THREE.MeshStandardMaterial({ color: '#16123a' }),
      new THREE.MeshStandardMaterial({ map: banner, emissive: '#ffffff', emissiveMap: banner, emissiveIntensity: 0.25 }),
      new THREE.MeshStandardMaterial({ map: banner, emissive: '#ffffff', emissiveMap: banner, emissiveIntensity: 0.25 }),
    ]);
    beam.position.y = 9;
    // the banner faces the karts coming towards the line (local −z)
    beam.rotation.y = Math.PI;
    gantry.add(beam);
    for (let k = 0; k < 4; k++) {
      const mat = new THREE.MeshBasicMaterial({ color: '#331111', toneMapped: false });
      const lamp = new THREE.Mesh(new THREE.CircleGeometry(0.55, 24), mat);
      lamp.position.set((k - 1.5) * 1.6, 7.4, -0.45);
      lamp.rotation.y = Math.PI;
      gantry.add(lamp);
      const back = new THREE.Mesh(new THREE.CircleGeometry(0.75, 24), new THREE.MeshBasicMaterial({ color: '#111111' }));
      back.position.set((k - 1.5) * 1.6, 7.4, -0.43);
      back.rotation.y = Math.PI;
      gantry.add(back);
      lamps.push(mat);
    }
    const panel = new THREE.Mesh(new THREE.BoxGeometry(7, 1.8, 0.3), new THREE.MeshStandardMaterial({ color: '#16123a' }));
    panel.position.set(0, 7.4, -0.25);
    gantry.add(panel);
    root.add(gantry);
  }

  // ── corner signs ──
  {
    const tex = chevronTex(st.sign[0], st.sign[1]);
    const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.18, side: THREE.DoubleSide });
    const postMat = new THREE.MeshStandardMaterial({ color: '#d8d8d8', roughness: 0.5 });
    let last = -1000;
    for (let i = 0; i < n; i++) {
      const c = tr.curv[i];
      const s = i * tr.step;
      if (Math.abs(c) < 1 / 30 || s - last < 26 || tr.bridge[i] > 0) continue;
      // is this the sharpest point nearby?
      let peak = true;
      for (let k = -8; k <= 8; k++) if (Math.abs(tr.curv[(i + k + n) % n]) > Math.abs(c)) peak = false;
      if (!peak) continue;
      last = s;
      const outer = c > 0 ? 1 : -1; // left turn → the outside is on the right
      for (const ds of [-12, 0, 12]) {
        const j = tr.index(s + ds);
        const lat = outer * (W + (wall.kind === 'lip' ? 1.6 : 1.4));
        const g = new THREE.Group();
        g.position.set(tr.px[j] - tr.dz[j] * lat, tr.by[j], tr.pz[j] + tr.dx[j] * lat);
        // face the karts coming round the corner
        g.rotation.y = Math.atan2(-tr.dx[j], -tr.dz[j]) - outer * 0.5;
        const board = new THREE.Mesh(new THREE.PlaneGeometry(3.2, 1.6), mat);
        board.position.y = 2.6;
        // arrows point into the corner: right turn → right
        board.scale.x = c > 0 ? -1 : 1;
        g.add(board);
        for (const x of [-1.1, 1.1]) {
          const p = new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 2.4, 6), postMat);
          p.position.set(x, 1.2, -0.05);
          g.add(p);
        }
        root.add(g);
      }
    }
  }

  // ── boost pads ──
  const pads: Pad[] = [];
  {
    const tex = padTex(st.pad[0], st.pad[1]);
    const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, toneMapped: false, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -5, polygonOffsetUnits: -5 });
    mat.color.setScalar(1.6);
    for (const [f, lat] of tr.def.boosts) {
      const s = tr.sAt(f);
      const i0 = tr.index(s - 3.5);
      const g = sweep(tr, [[lat - 2.3, 0.06], [lat + 2.3, 0.06]], 1000, { from: i0, to: i0 + 7 });
      const uv = g.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setY(i, Math.floor(i / 2) / 7);
      root.add(new THREE.Mesh(g, mat));
      pads.push({ s, lat });
    }
    animators.push((dt) => (tex.offset.y -= dt * 1.6));
  }

  // ── jump ramps ──
  for (const [f, h] of tr.def.jumps) {
    const i1 = tr.index(tr.sAt(f));
    const sj = i1 * tr.step;
    const i0 = i1 - RAMP;
    const lift = (i: number) => {
      const ds = tr.diff(i * tr.step, sj);
      const t = Math.max(0, Math.min(1, (ds + RAMP) / RAMP));
      return h * (t * 0.55 + t * t * 0.45);
    };
    const stripes = canvasTex(128, 128, (c, w, hh) => {
      c.fillStyle = '#ffd23f';
      c.fillRect(0, 0, w, hh);
      c.fillStyle = '#1b1240';
      for (let k = -4; k < 8; k++) {
        c.beginPath();
        c.moveTo(k * 32, 0);
        c.lineTo(k * 32 + 16, 0);
        c.lineTo(k * 32 + 16 + hh, hh);
        c.lineTo(k * 32 + hh, hh);
        c.fill();
      }
    });
    stripes.wrapS = stripes.wrapT = THREE.RepeatWrapping;
    const top = sweep(tr, [[-hw, 0.08], [hw, 0.08]], 4, { from: (i0 + n) % n, to: (i0 + n) % n + RAMP, lift });
    root.add(new THREE.Mesh(top, new THREE.MeshStandardMaterial({ map: stripes, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 })));
    // the front face and the sides
    const p = tr.pointAt(sj, 0);
    const front = new THREE.Mesh(new THREE.PlaneGeometry(tr.def.width, h), new THREE.MeshStandardMaterial({ color: '#1b1240', side: THREE.DoubleSide }));
    front.position.set(p.x, tr.by[i1] + h / 2 + 0.04, p.z);
    front.rotation.y = Math.atan2(tr.dx[i1], tr.dz[i1]);
    root.add(front);
    const sideMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.6, side: THREE.DoubleSide });
    for (const s of [-1, 1]) {
      const shape: THREE.Vector3[] = [];
      for (let k = 0; k <= RAMP; k++) {
        const i = (i0 + k + n) % n;
        const x = tr.px[i] - tr.dz[i] * s * hw;
        const z = tr.pz[i] + tr.dx[i] * s * hw;
        shape.push(new THREE.Vector3(x, tr.by[i] + 0.04, z), new THREE.Vector3(x, tr.by[i] + lift(i) + 0.08, z));
      }
      const pos = new Float32Array(shape.length * 3);
      shape.forEach((v, k) => pos.set([v.x, v.y, v.z], k * 3));
      const idx: number[] = [];
      for (let k = 0; k < RAMP; k++) idx.push(k * 2, k * 2 + 2, k * 2 + 1, k * 2 + 1, k * 2 + 2, k * 2 + 3);
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      g.setIndex(idx);
      g.computeVertexNormals();
      root.add(new THREE.Mesh(g, sideMat));
    }
  }

  // ── presents (item boxes) ──
  const gifts: Gift[] = [];
  {
    const colors = ['#e63946', '#2a9d8f', '#7b2cbf', '#1d6fe8', '#f77f00'];
    const mats = colors.map((c) => {
      const t = giftTex(c);
      return new THREE.MeshStandardMaterial({ map: t, emissive: '#ffffff', emissiveMap: t, emissiveIntensity: 0.35, roughness: 0.4 });
    });
    const bowMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb000', emissiveIntensity: 0.6, roughness: 0.3, metalness: 0.3 });
    const box = new THREE.BoxGeometry(1.5, 1.5, 1.5);
    const bow = new THREE.TorusGeometry(0.32, 0.1, 8, 16);
    let k = 0;
    for (const f of tr.def.items) {
      const s = tr.sAt(f);
      for (const u of [-0.72, -0.24, 0.24, 0.72]) {
        const lat = u * hw;
        const g = new THREE.Group();
        const b = new THREE.Mesh(box, mats[k % mats.length]);
        g.add(b);
        for (const side of [-1, 1]) {
          const loop = new THREE.Mesh(bow, bowMat);
          loop.position.set(side * 0.28, 0.9, 0);
          loop.rotation.set(0, 0, side * 0.7);
          g.add(loop);
        }
        const pos = tr.pointAt(s, lat);
        pos.y += 1.3;
        g.position.copy(pos);
        root.add(g);
        gifts.push({ root: g, s, lat, pos, away: 0, phase: k * 0.7 });
        k++;
      }
    }
    animators.push((dt, t) => {
      for (const gf of gifts) {
        if (gf.away > 0) {
          gf.away = Math.max(0, gf.away - dt);
          const back = gf.away < 0.5 ? 1 - gf.away / 0.5 : 0;
          gf.root.visible = back > 0;
          gf.root.scale.setScalar(Math.max(0.001, back));
        } else {
          gf.root.visible = true;
          gf.root.scale.setScalar(1);
        }
        gf.root.rotation.y = t * 1.6 + gf.phase;
        gf.root.rotation.x = Math.sin(t * 1.3 + gf.phase) * 0.25;
        gf.root.position.y = gf.pos.y + Math.sin(t * 2.4 + gf.phase) * 0.25;
      }
    });
  }

  return {
    root,
    gifts,
    pads,
    setLights(red: number, green: boolean) {
      lamps.forEach((m, k) => {
        if (green) m.color.set('#39ff6a').multiplyScalar(1.5);
        else if (k < red) m.color.set('#ff2a2a').multiplyScalar(1.6);
        else m.color.set('#331111');
      });
    },
    update(dt: number, t: number) {
      for (const fn of animators) fn(dt, t);
    },
  };
}
