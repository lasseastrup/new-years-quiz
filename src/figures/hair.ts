import * as THREE from 'three';
import type { HairId } from './looks.ts';
import { ball, chance, lock, ring, scalp, sheet, soft, tube } from './sculpt.ts';
import { Clay } from '../engine/gfx/clay.ts';
import { Model, type Part, type Stuff, type V3, type Wind } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Hair: a cap of it close to the head, and lots of locks on top. Whatever hangs
//  (pigtails, braids, a ponytail) is a part of its own, and swings.
//
//  Places on the head are given as [turn, lift, out]: how far round from the
//  nose (+ = the figure's left), how far up from the ears, and how far out.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const S = Math.sin;
const C = Math.cos;
const lerp = THREE.MathUtils.lerp;
type Spot = readonly [number, number, number?];

export interface HairCtx {
  color: string;
  /** Ribbons and bands. */
  team: string;
  grown: boolean;
}

/** Hair isn't the same colour everywhere: each lock gets its own. */
function dyer(color: string, seed: number): () => THREE.Color {
  const rnd = chance(seed);
  const base = new THREE.Color(color);
  const hsl = { h: 0, s: 0, l: 0 };
  base.getHSL(hsl);
  return () => new THREE.Color().setHSL(hsl.h + (rnd() - 0.5) * 0.014, Math.min(1, hsl.s * (0.94 + rnd() * 0.16)), Math.min(0.94, hsl.l * (0.86 + rnd() * 0.3)));
}

/** Close to the skin, from the hairline up to the crown. */
function cap(m: Model, color: THREE.ColorRepresentation, line: (turn: number) => number, out = 0.026, o: { crown?: Spot; strands?: number } = {}): void {
  const [nu, nv] = [72, 14];
  const pos: number[] = [];
  const pat: number[] = [];
  const idx: number[] = [];
  const [ct, cl] = o.crown ?? [PI, 1.25];
  // the way each strand goes: from the crown (a little behind the top) down to the hairline
  const top = new THREE.Vector3(S(ct) * C(cl), S(cl), C(ct) * C(cl));
  const end = new THREE.Vector3();
  const d = new THREE.Vector3();
  for (let i = 0; i <= nu; i++) {
    const turn = (i / nu) * PI * 2 - PI;
    const l = line(turn);
    end.set(S(turn) * C(l), S(l), C(turn) * C(l));
    const all = top.angleTo(end);
    for (let j = 0; j <= nv; j++) {
      const k = j / nv;
      // (round the head, not through it)
      const [a, b] = [S((1 - k) * all) / S(all), S(k * all) / S(all)];
      d.copy(top).multiplyScalar(a).addScaledVector(end, b).normalize();
      const edge = Math.sqrt(Math.max(0, 1 - Math.pow(k, 9)));
      pos.push(...scalp(Math.atan2(d.x, d.z), Math.asin(Math.max(-1, Math.min(1, d.y))), out * edge - 0.012 * (1 - edge)));
      pat.push((i / nu) * (o.strands ?? 120), k);
    }
  }
  const w = nv + 1;
  for (let i = 0; i < nu; i++) {
    for (let j = 0; j < nv; j++) {
      const a = i * w + j;
      idx.push(a, a + 1, a + w, a + 1, a + w + 1, a + w);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('pat', new THREE.Float32BufferAttribute(pat, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // the ends of the round meet without a seam
  const n = g.attributes.normal;
  for (let j = 0; j <= nv; j++) {
    const [a, b] = [j, nu * w + j];
    const v = new THREE.Vector3(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, v.x, v.y, v.z);
    n.setXYZ(b, v.x, v.y, v.z);
  }
  g.userData.raw = true;
  m.add(g, color, 'hair');
}

const at = (p: Spot): V3 => scalp(p[0], p[1], p[2] ?? 0.03);
const comb = (m: Model, color: THREE.ColorRepresentation, spots: Spot[], width: number, thick = 0.034, o: { tip?: number; rings?: number; strands?: number } = {}): void => {
  m.add(lock(spots.map(at), width, thick, { rings: 11, strands: 6, ...o }), color, 'hair');
};

/**
 * Long, narrow locks that lie over each other and all flow from the crown, a little to one side: what one sees of short
 * hair from behind. Each row: where the locks begin and end (up from the ears), how many, how wide, how far out.
 */
function flow(m: Model, dye: () => THREE.Color, rows: { top: number; low: number; n: number; width: number; out: number; from?: number; to?: number }[], o: { seed: number; mess?: number; whirl?: number }): void {
  const rnd = chance(o.seed);
  const mess = o.mess ?? 0.6;
  for (const r of rows) {
    const [a, b] = [r.from ?? -PI, r.to ?? PI];
    for (let i = 0; i < r.n; i++) {
      const turn = lerp(a, b, (i + 0.5) / r.n) + (rnd() - 0.5) * 0.2 * mess;
      const w = (o.whirl ?? 0.3) * (0.7 + rnd() * 0.6) + (rnd() - 0.5) * 0.24 * mess;
      const top = r.top + (rnd() - 0.5) * 0.14 * mess;
      const low = r.low + (rnd() - 0.5) * 0.3 * mess;
      const at4 = (k: number, q: number): Spot => [turn + w * k * k, lerp(top, low, k), q];
      const flick = r.out * (0.42 + rnd() * 0.75 * mess);
      comb(m, dye(), [at4(0, 0.012), at4(0.3, r.out * 0.9), at4(0.66, r.out), at4(1, flick)], r.width * (0.85 + rnd() * 0.3), 0.032, { rings: 11, tip: 0.05 });
    }
  }
}

/** A bow of ribbon: `size` = half its width. */
export function bow(m: Model, color: THREE.ColorRepresentation, made: Stuff, where: V3, rot: V3, size: number, tails = 0.9): void {
  const q = new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot));
  const v = new THREE.Vector3();
  const put = (x: number, y: number, z: number): V3 => v.set(x * size, y * size, z * size).applyQuaternion(q).add(new THREE.Vector3(...where)).toArray() as V3;
  for (const s of [-1, 1]) {
    // each loop is a cushion, pinched at the knot
    for (const f of [1, -1]) {
      m.add(sheet((u, w) => {
        const h = 0.13 + 0.42 * Math.pow(S(Math.min(1, u * 1.12) * PI * 0.52), 1.2) * (u > 0.86 ? 1 - Math.pow((u - 0.86) / 0.14, 2) * 0.3 : 1);
        const y = (w - 0.5) * 2 * h * s;
        const puff = 0.26 * S(Math.pow(u, 0.8) * PI) * Math.sqrt(Math.max(0, 1 - (w * 2 - 1) ** 2));
        return put(s * u, y + 0.05 * u, f * (puff + 0.02) + 0.035 * S(w * 13) * (1 - u) * (1 - u));
      }, 0.05 * size, 14, 10), color, made);
    }
    if (tails > 0) {
      m.add(sheet((u, w) => put(s * (0.08 + u * 0.55 * tails) + (w - 0.5) * (0.24 + 0.16 * u), -u * 0.95 * tails + (u > 0.8 ? -(Math.abs(w - 0.5) - 0.25) * (u - 0.8) * 1.6 : 0), 0.06 + 0.12 * S(u * 5)), 0.045 * size, 6, 12), color, made);
    }
  }
  m.add(ball(size * 0.19, 14, 10), color, made, where, rot, [0.85, 1.1, 0.95]);
}

/** Swings from where it's fastened: `gain` = how much, `late` = how long it takes to follow. */
export function swing(gain = 1, late = 8): (o: THREE.Object3D, w: Wind) => void {
  return (o, w) => {
    const u = o.userData as { x?: number; z?: number; vx?: number; vz?: number; rest?: THREE.Euler; seed?: number };
    u.rest ??= o.rotation.clone();
    u.seed ??= Math.random() * 9;
    const h = Math.min(w.dt, 0.033);
    const k = late * 11;
    u.vx = (u.vx ?? 0) + ((w.x * gain - (u.x ?? 0)) * k - (u.vx ?? 0) * 5.5) * h;
    u.vz = (u.vz ?? 0) + ((w.z * gain - (u.z ?? 0)) * k - (u.vz ?? 0) * 5.5) * h;
    u.x = (u.x ?? 0) + u.vx * h;
    u.z = (u.z ?? 0) + u.vz * h;
    o.rotation.set(u.rest.x + u.x + S(w.t * 1.3 + u.seed) * 0.02, u.rest.y, u.rest.z + u.z + S(w.t * 1.1 + u.seed * 2) * 0.02);
  };
}

/** Three strands woven together, hanging from 0. */
function braid(m: Model, dye: () => THREE.Color, path: (t: number) => V3, long: number, thick: number, weaves: number): void {
  const n = Math.round(weaves * 9);
  for (let k = 0; k < 3; k++) {
    const pts: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = t * weaves * PI + (k * PI * 2) / 3;
      const r = thick * lerp(1, 0.62, t);
      const p = path(t);
      pts.push([p[0] + S(a) * r * 0.78, p[1], p[2] + S(a * 2) * r * 0.42]);
    }
    m.add(tube(pts, (t) => thick * lerp(0.72, 0.42, t), { sides: 9, rings: Math.round(weaves * 11), strands: 7, flat: 0.85, up: [0, 0, 1] }), dye(), 'hair');
  }
  void long;
}

const HAIRLINE = (turn: number): number => {
  const a = Math.abs(turn);
  // forehead, temple, in front of the ear, over it, behind it, neck
  const pts: [number, number][] = [[0, 0.64], [0.5, 0.6], [0.85, 0.44], [1.1, 0.12], [1.28, 0.02], [1.42, 0.2], [1.7, 0.2], [1.95, -0.1], [2.3, -0.5], [PI, -0.66]];
  for (let i = 1; i < pts.length; i++) {
    if (a <= pts[i][0]) return lerp(pts[i - 1][1], pts[i][1], soft(0, 1, (a - pts[i - 1][0]) / (pts[i][0] - pts[i - 1][0])));
  }
  return -0.66;
};
/** Pulled back: a higher forehead, and no hair in front of the ears. */
const TIGHT = (turn: number): number => {
  const a = Math.abs(turn);
  return a < 1.45 ? lerp(0.8, 0.24, soft(0.15, 1.35, a)) : HAIRLINE(turn);
};

type Cut = (m: Model, parts: Part[], c: HairCtx) => void;

const CUTS: Record<HairId, Cut> = {
  skaldet: () => undefined,

  kort: (m, _p, c) => {
    const dye = dyer(c.color, 3);
    cap(m, c.color, HAIRLINE, 0.03);
    // the sides and the back, short and close
    flow(m, dye, [
      { top: 0.06, low: -0.64, n: 13, width: 0.072, from: 2.0, to: 2 * PI - 2.0, out: 0.034 },
      { top: 0.5, low: -0.36, n: 17, width: 0.076, from: 1.82, to: 2 * PI - 1.82, out: 0.047 },
      { top: 0.86, low: 0.12, n: 24, width: 0.078, from: 1.06, to: 2 * PI - 1.06, out: 0.06 },
      { top: 1.32, low: 0.42, n: 20, width: 0.086, from: 1.0, to: 2 * PI - 1.0, out: 0.076 },
    ], { seed: 5, mess: c.grown ? 0.4 : 1, whirl: c.grown ? 0.16 : 0.42 });
    if (c.grown) {
      // combed back over the head from a side parting
      for (let i = 0; i < 8; i++) {
        const k = i / 7;
        const t = lerp(0.62, -0.74, k);
        comb(m, dye(), [[t, 0.62, 0.012], [t * 0.95 - 0.02, 0.78, 0.095 - 0.03 * k], [t * 0.8 - 0.12, 1.04, 0.118 - 0.02 * k], [t * 0.4 - 0.5, 1.34, 0.085], [-1.9 - k * 0.5, 1.24, 0.05]], 0.1, 0.042, { rings: 14 });
      }
      for (let i = 0; i < 5; i++) comb(m, dye(), [[0.72 + i * 0.13, 0.62 + i * 0.05, 0.02], [0.98 + i * 0.15, 0.6 + i * 0.05, 0.062], [1.4 + i * 0.16, 0.4 + i * 0.06, 0.05]], 0.085, 0.032);
    } else {
      // a mop: over the forehead, swept to one side, with a cowlick on top
      const rnd = chance(8);
      for (let i = 0; i < 9; i++) {
        const k = i / 8;
        const t0 = lerp(0.95, -0.95, k);
        const t1 = t0 - 0.34 - 0.1 * rnd();
        const low = 0.5 + 0.07 * Math.abs(k - 0.4) * 2 + rnd() * 0.05;
        comb(m, dye(), [[t0 * 0.6 + 0.12, 1.26, 0.035], [t0 * 0.82 + 0.06, 0.98, 0.11], [t0 - 0.1, 0.74, 0.105], [t1, low, 0.055 + rnd() * 0.02]], 0.105, 0.046, { rings: 13, tip: 0.05 });
      }
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * PI * 2;
        comb(m, dye(), [[a, 1.42, 0.03], [a + 0.35, 1.2, 0.1], [a + 0.62, 0.94, 0.09]], 0.11, 0.04);
      }
      for (const [x, z, h] of [[0.03, -0.12, 0.19], [-0.05, -0.17, 0.15], [0.09, -0.19, 0.13]]) m.add(lock([[x, 0.42, z], [x + 0.02, 0.52, z - 0.02], [x + 0.07, 0.42 + h, z - 0.07]], 0.045, 0.024, { from: [0, 0.3, 0] }), dye(), 'hair');
    }
  },

  pigget: (m, _p, c) => {
    const dye = dyer(c.color, 11);
    const rnd = chance(12);
    cap(m, c.color, HAIRLINE, 0.03);
    flow(m, dye, [{ top: 0.06, low: -0.62, n: 13, width: 0.07, from: 1.98, to: 2 * PI - 1.98, out: 0.034 }, { top: 0.5, low: -0.3, n: 17, width: 0.074, from: 1.8, to: 2 * PI - 1.8, out: 0.05 }], { seed: 5, mess: 0.8 });
    const spike = (turn: number, lift: number, long: number, wide: number) => {
      const [a, b] = [scalp(turn, lift, 0.0), scalp(turn, lift, long * 0.55)];
      const tip = scalp(turn + (rnd() - 0.5) * 0.2, lift + 0.12, long);
      m.add(lock([a, [b[0], b[1] + 0.015, b[2]], [tip[0], tip[1] + long * 0.24, tip[2]]], (t) => wide * (0.8 + 0.35 * S(Math.min(1, t * 2.4) * PI * 0.5)) * Math.pow(1 - t * 0.985, 0.8), wide * 0.62, { rings: 9, from: [0, 0.05, -0.05] }), dye(), 'hair');
    };
    for (const [lift, n, long, wide, from, to] of [[0.66, 7, 0.17, 0.085, -0.85, 0.85], [0.9, 9, 0.23, 0.09, -1.5, 1.5], [1.2, 9, 0.26, 0.095, -PI, PI], [1.48, 4, 0.28, 0.095, -PI, PI], [0.78, 9, 0.2, 0.09, 1.3, 2 * PI - 1.3], [0.42, 11, 0.15, 0.085, 1.15, 2 * PI - 1.15]] as const) {
      for (let i = 0; i < n; i++) spike(lerp(from, to, (i + 0.5) / n) + (rnd() - 0.5) * 0.12, lift, long * (0.85 + rnd() * 0.3), wide);
    }
  },

  krollet: (m, _p, c) => {
    const dye = dyer(c.color, 21);
    const rnd = chance(22);
    cap(m, c.color, HAIRLINE, 0.045);
    // corkscrews, everywhere
    const curl = (turn: number, lift: number, r: number, long: number) => {
      const p = new THREE.Vector3(...scalp(turn, lift, 0.035));
      const n = p.clone().normalize();
      const down = new THREE.Vector3(0, -1, 0).addScaledVector(n, 0.55 + 0.25 * S(lift)).normalize();
      const u = new THREE.Vector3().crossVectors(down, n).normalize();
      const w = new THREE.Vector3().crossVectors(u, down);
      const pts: V3[] = [];
      const turns = 1.9;
      const a0 = rnd() * 6;
      for (let i = 0; i <= 14; i++) {
        const t = i / 14;
        const a = a0 + t * turns * PI * 2;
        const q = r * (0.55 + 0.45 * S(Math.min(1, t * 2.2) * PI * 0.5)) * (1 - 0.25 * t);
        pts.push(p.clone().addScaledVector(down, long * t).addScaledVector(u, C(a) * q).addScaledVector(w, S(a) * q + r * 0.4).toArray() as V3);
      }
      m.add(tube(pts, (t) => 0.025 * (1 - 0.55 * Math.pow(t, 3)), { sides: 6, rings: 19, strands: 5 }), dye(), 'hair');
    };
    for (const [lift, n, from, to] of [[1.4, 5, -PI, PI], [1.08, 11, -PI, PI], [0.76, 14, -PI, PI], [0.42, 12, 0.95, 2 * PI - 0.95], [0.1, 10, 1.5, 2 * PI - 1.5], [-0.24, 7, 2.0, 2 * PI - 2.0]] as const) {
      for (let i = 0; i < n; i++) curl(lerp(from, to, (i + 0.5) / n) + (rnd() - 0.5) * 0.2, lift + (rnd() - 0.5) * 0.12, 0.042 + rnd() * 0.02, 0.13 + rnd() * 0.05);
    }
  },

  afro: (m, _p, c) => {
    const k = new Clay([-0.8, -0.42, -0.86], [0.8, 0.98, 0.62], 0.036);
    k.egg([0, 0.22, -0.09], [0.63, 0.6, 0.58], '#ffffff');
    for (const s of [-1, 1]) k.egg([s * 0.42, -0.02, -0.12], [0.2, 0.26, 0.28], '#ffffff', 0.14);
    // (it opens round the face)
    k.scoop([0, -0.14, 0.62], [0.46, 0.5, 0.42], null, 0.1);
    k.warp((d, x, y, z) => d + 0.016 * S(x * 31 + y * 9) * S(y * 29 + z * 11) * S(z * 33 + x * 7) + 0.008 * S(x * 63 + 1) * S(y * 67) * S(z * 61 + 2));
    const base = new THREE.Color(c.color);
    m.add(k.skin(), (x, y, z, o) => void o.copy(base).multiplyScalar(0.78 + 0.32 * soft(0, 0.75, Math.hypot(x, y - 0.2, z)) + 0.1 * S(x * 40) * S(y * 37) * S(z * 41)), { of: 'felt', fine: 1 });
  },

  page: (m, _p, c) => {
    const dye = dyer(c.color, 31);
    cap(m, c.color, HAIRLINE, 0.045);
    const rnd = chance(32);
    // long smooth panels from the crown, turned in under the cheeks
    for (let layer = 0; layer < 2; layer++) {
      const n = layer ? 15 : 17;
      for (let i = 0; i < n; i++) {
        const t = lerp(0.86, 2 * PI - 0.86, (i + 0.5 * layer) / (n - 1));
        if (t > 2 * PI - 0.86) continue;
        const o = 0.075 + 0.028 * layer;
        const back = soft(1.6, 2.6, Math.abs(Math.atan2(S(t), C(t))));
        const low = lerp(-0.66, -0.84, back) + layer * 0.16;
        comb(m, dye(), [[t * 0.92 + PI * 0.08, 1.34, 0.03], [t, 0.92, o * 0.98], [t, 0.45, o + 0.022], [t, -0.05, o + 0.034], [t, low + 0.26, o + 0.03 - 0.02 * back], [t, low, 0.02 + rnd() * 0.012]], 0.112, 0.042, { rings: 17, tip: 0.34 });
      }
    }
    // the fringe
    for (let i = 0; i < 9; i++) {
      const t = lerp(-0.84, 0.84, i / 8);
      comb(m, dye(), [[t * 0.55, 1.3, 0.05], [t * 0.86, 1.0, 0.108], [t * 0.98, 0.74, 0.104], [t, 0.49 + 0.035 * Math.abs(t), 0.05]], 0.098, 0.04, { rings: 12, tip: 0.36 });
    }
  },

  langt: (m, _p, c) => {
    const dye = dyer(c.color, 41);
    const rnd = chance(42);
    cap(m, c.color, HAIRLINE, 0.042);
    // parted in the middle: along the face, over the shoulders and down
    for (const s of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const k = i / 4;
        const w = 0.02 * S(i * 2.1);
        const root = at([s * (0.04 + 0.05 * k), 1.36 - 0.1 * k, 0.045]);
        const a = at([s * (0.52 + 0.2 * k), 0.92, 0.1]);
        const b = at([s * (0.98 + 0.13 * k), 0.42, 0.075 + 0.02 * k]);
        const x = s * (0.465 + 0.035 * S(k * PI));
        const z = lerp(0.2, -0.1, k);
        m.add(lock([root, a, b, [x, -0.12, z], [x + s * 0.012, -0.36, z + 0.05], [s * (0.42 - 0.05 * k) + w, -0.62, lerp(0.29, 0.1, k)], [s * (0.36 - 0.06 * k) - w, -0.86 - 0.05 * S(i * 3), lerp(0.33, 0.2, k)]], (t) => 0.088 * (0.75 + 0.35 * S(Math.min(1, t * 1.6) * PI * 0.5)) * Math.pow(1 - Math.pow(t, 5), 0.8), 0.04, { rings: 26, strands: 7, from: [0, -0.2, 0] }), dye(), 'hair');
      }
      // wisps by the forehead
      m.add(lock([at([s * 0.05, 1.18, 0.07]), at([s * 0.42, 0.86, 0.115]), at([s * 0.8, 0.5, 0.075]), [s * 0.425, -0.02, 0.235], [s * 0.405, -0.2, 0.27]], 0.05, 0.026, { rings: 16, from: [0, 0, 0] }), dye(), 'hair');
    }
    // the back: a long fall with waves in it
    for (let layer = 0; layer < 2; layer++) {
      for (let i = 0; i < 11 - layer; i++) {
        const t = lerp(1.42, 2 * PI - 1.42, (i + layer * 0.5) / 10);
        const a = Math.atan2(S(t), C(t));
        const [x, z] = [S(t), C(t)];
        const wave = 0.03 * S(i * 1.7 + layer);
        m.add(lock([at([PI + a * 0.1, 1.42, 0.03]), at([t, 0.9, 0.075 + layer * 0.03]), at([t, 0.25, 0.085 + layer * 0.035]), [x * 0.47, -0.3, z * 0.42 - 0.05 - layer * 0.03], [x * 0.44 + wave, -0.6, z * 0.3 - 0.2 - layer * 0.03], [x * 0.38 - wave, -0.92 - rnd() * 0.08, z * 0.2 - 0.27 - layer * 0.02]], (q) => 0.108 * (0.72 + 0.35 * S(Math.min(1, q * 1.7) * PI * 0.5)) * Math.pow(1 - Math.pow(q, 4), 0.8), 0.045, { rings: 24, strands: 8, from: [0, -0.2, 0] }), dye(), 'hair');
      }
    }
  },

  rottehaler: (m, parts, c) => {
    const dye = dyer(c.color, 51);
    cap(m, c.color, TIGHT, 0.034);
    pulled(m, dye, 1.72, 0.5);
    fringe(m, dye, 0.6);
    for (const s of [-1, 1]) {
      const [x, y, z] = scalp(s * 1.72, 0.5, 0.05);
      const p = new Model();
      const rnd = chance(52);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * PI * 2;
        const [u, w] = [C(a) * 0.055, S(a) * 0.055];
        const long = 0.5 + 0.07 * rnd();
        p.add(lock([[0, 0, 0], [s * (0.1 + u * 0.4), 0.075 + w * 0.5, u * 0.9], [s * (0.23 + u), 0.01 + w, w * 1.3], [s * (0.27 + u * 0.8), -0.2, w * 1.4], [s * (0.21 + u * 0.4 + 0.05 * rnd()), -long, w * 0.8]], (t) => 0.062 * S(Math.min(1, 0.25 + t * 1.5) * PI * 0.5) * Math.pow(1 - Math.pow(t, 4), 0.7), 0.034, { rings: 16, strands: 6, from: [s * 0.2, -0.2, 0] }), dye(), 'hair');
      }
      p.add(ring(0.045, 0.026, 22, 10), c.team, { of: 'knit', fine: 1.6 }, [s * 0.03, 0.01, 0], [0, PI / 2, 0]);
      bow(p, c.team, 'satin', [s * 0.05, 0.075, 0.03], [0.2, s * 0.9, 0], 0.13, 0.7);
      parts.push({ model: p, at: [x, y, z], move: swing(1.7, 7) });
    }
  },

  hestehale: (m, parts, c) => {
    const dye = dyer(c.color, 61);
    cap(m, c.color, TIGHT, 0.034, { crown: [PI, 0.72] });
    // combed back to one place high on the back of the head
    for (let i = 0; i < 22; i++) {
      const t = lerp(-PI, PI, (i + 0.5) / 22);
      const low = Math.max(TIGHT(t), -0.6) + 0.03;
      const w = Math.abs(t) < 0.9;
      comb(m, dye(), [[t, low, 0.008], [t + (t > 0 ? 1 : -1) * (w ? 0.3 : 0.12), lerp(low, 0.86, 0.45), 0.062], [t + (t > 0 ? 1 : -1) * (PI - Math.abs(t)) * 0.7, lerp(low, 0.86, w ? 0.95 : 0.8), 0.07], [t > 0 ? PI - 0.06 : -PI + 0.06, 0.8, 0.055]], 0.088, 0.034, { rings: 14, tip: 0.4 });
    }
    fringe(m, dye, 0.35);
    const [x, y, z] = scalp(PI, 0.76, 0.06);
    const p = new Model();
    const rnd = chance(62);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      const [u, w] = [C(a), S(a)];
      const long = 0.72 + 0.12 * rnd();
      p.add(lock([[0, 0, 0], [u * 0.045, 0.085 + w * 0.03, -0.1], [u * 0.105, 0.02 + w * 0.05, -0.23], [u * 0.12, -0.25, -0.3 - w * 0.06], [u * 0.1 + 0.03 * S(i), -0.5, -0.27 - w * 0.06], [u * 0.05 + 0.05 * S(i * 2), -long, -0.16 - w * 0.04]], (t) => 0.072 * S(Math.min(1, 0.25 + t * 1.6) * PI * 0.5) * Math.pow(1 - Math.pow(t, 4), 0.7), 0.038, { rings: 19, strands: 6, from: [0, -0.3, -0.12] }), dye(), 'hair');
    }
    p.add(ring(0.052, 0.03, 24, 10), c.team, { of: 'velvet' }, [0, 0.02, -0.035], [0.35, 0, 0]);
    parts.push({ model: p, at: [x, y, z], move: swing(1.9, 6) });
    // a loose lock by each ear
    for (const s of [-1, 1]) m.add(lock([at([s * 0.72, 0.62, 0.02]), at([s * 1.02, 0.36, 0.055]), [s * 0.432, -0.06, 0.2], [s * 0.4, -0.23, 0.225]], 0.036, 0.02, { rings: 12, from: [0, 0, 0] }), dye(), 'hair');
  },

  knold: (m, _p, c) => {
    const dye = dyer(c.color, 71);
    cap(m, c.color, TIGHT, 0.034, { crown: [PI, 1.32] });
    for (let i = 0; i < 22; i++) {
      const t = lerp(-PI, PI, (i + 0.5) / 22);
      const low = Math.max(TIGHT(t), -0.6) + 0.02;
      comb(m, dye(), [[t, low, 0.008], [t + 0.05, lerp(low, 1.3, 0.35), 0.06], [t + 0.12, lerp(low, 1.3, 0.72), 0.068], [t + 0.3, 1.3, 0.05]], 0.09, 0.034, { rings: 13, tip: 0.4 });
    }
    // the bun: locks wound round each other
    const o: V3 = [0, 0.56, -0.12];
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * PI * 2;
      const pts: V3[] = [];
      for (let k = 0; k <= 7; k++) {
        const q = k / 7;
        const b = a + q * 2.6;
        const e = lerp(-0.7, 1.25, q);
        const r = 0.135 * C(e) + 0.03;
        pts.push([o[0] + C(b) * r, o[1] + S(e) * 0.12, o[2] + S(b) * r]);
      }
      m.add(lock(pts, (t) => 0.062 * S(Math.min(1, 0.3 + t * 1.4) * PI * 0.5) * (1 - 0.45 * t), 0.036, { rings: 16, strands: 6, from: o }), dye(), 'hair');
    }
    m.add(ball(0.135, 20, 14), c.color, 'hair', o, [0, 0, 0], [1, 0.85, 1]);
    m.add(ring(0.128, 0.026, 32, 10), c.team, { of: 'velvet' }, [0, 0.47, -0.105], [PI / 2 - 0.2, 0, 0]);
    fringe(m, dye, 0.35);
    for (const s of [-1, 1]) m.add(lock([at([s * 0.72, 0.62, 0.02]), at([s * 1.02, 0.36, 0.055]), [s * 0.43, -0.06, 0.2], [s * 0.385, -0.25, 0.235]], 0.038, 0.02, { rings: 12, from: [0, 0, 0] }), dye(), 'hair');
  },

  fletninger: (m, parts, c) => {
    const dye = dyer(c.color, 81);
    cap(m, c.color, TIGHT, 0.034);
    pulled(m, dye, 1.98, -0.12);
    fringe(m, dye, 1);
    for (const s of [-1, 1]) {
      const [x, y, z] = scalp(s * 1.8, -0.1, 0.05);
      const p = new Model();
      const long = 0.6;
      // out from the head and then down on the outside of the shoulder (straight down it would hang right through it)
      const path = (t: number): V3 => [s * (0.012 + 0.2 * soft(-0.1, 0.62, t)), -long * (t - 0.16 * S(t * PI)) - 0.01, 0.09 * soft(0, 0.7, t)];
      braid(p, dye, path, long, 0.058, 5);
      p.add(ball(0.066, 18, 12), dye(), 'hair', [0, 0, 0]);
      const e = path(1);
      p.add(ring(0.032, 0.02, 20, 9), c.team, { of: 'knit', fine: 1.8 }, [e[0], e[1] - 0.01, e[2]], [PI / 2, 0, 0]);
      const rnd = chance(82);
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * PI * 2;
        p.add(lock([[e[0], e[1], e[2]], [e[0] + C(a) * 0.04, e[1] - 0.055, e[2] + S(a) * 0.036], [e[0] + C(a) * 0.024, e[1] - 0.14 - 0.03 * rnd(), e[2] + S(a) * 0.02]], 0.03, 0.02, { rings: 8, strands: 4, from: [e[0], e[1] - 0.08, e[2]] }), dye(), 'hair');
      }
      bow(p, c.team, 'satin', [e[0], e[1] + 0.012, e[2] + 0.052], [0.1, s * 0.2, 0], 0.115, 0.75);
      const hang = swing(1.5, 6);
      parts.push({
        model: p,
        at: [x, y, z],
        // (it swings out from the shoulder, but not into it)
        move: (o, w) => {
          hang(o, w);
          o.rotation.z = s * Math.max(-0.05, s * o.rotation.z);
        },
      });
    }
  },

  hanekam: (m, _p, c) => {
    const dye = dyer(c.color, 91);
    const stubble = new THREE.Color(c.color).multiplyScalar(0.5);
    cap(m, stubble, HAIRLINE, 0.008, { strands: 220 });
    const rnd = chance(92);
    for (let i = 0; i < 17; i++) {
      const k = i / 16;
      const lift = lerp(0.68, PI + 0.42, k);
      const [t, l] = lift > PI / 2 ? [PI, PI - lift] : [0, lift];
      const tall = 0.3 * S(lerp(0.32, 0.86, k) * PI) + 0.1;
      for (const s of [-1, 0, 1]) {
        const a = scalp(t, l, 0);
        const n = new THREE.Vector3(...a).normalize();
        const x = s * 0.05;
        m.add(lock([[x, a[1], a[2]], [x * 1.1, a[1] + n.y * tall * 0.5, a[2] + n.z * tall * 0.5], [x * 0.3 + (rnd() - 0.5) * 0.03, a[1] + n.y * tall + 0.02, a[2] + n.z * tall - 0.05]], 0.075, 0.05, { rings: 9, from: [-s * 0.2, a[1] - n.y * 0.1, a[2] - n.z * 0.1], tip: 0.1 }), dye(), 'hair');
      }
    }
  },
};

/** Combed from a parting in the middle, tight over the head to a place on each side. */
function pulled(m: Model, dye: () => THREE.Color, turn: number, lift: number): void {
  for (const s of [-1, 1]) {
    const n = 13;
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      // from the parting: in front, over the top and down to the neck
      const back = lerp(0.92, PI + 0.55, k);
      const [t, l] = back > PI / 2 ? [PI, PI - back] : [0, back];
      const root: Spot = [t === 0 ? s * 0.03 : s * (PI - 0.03), l, 0.02];
      const mid = new THREE.Vector3(...at(root)).normalize().add(new THREE.Vector3(S(s * turn) * C(lift), S(lift), C(turn) * C(lift)));
      const arc = (q: number, out: number): V3 => {
        const a = new THREE.Vector3(...at(root)).normalize();
        const b = new THREE.Vector3(S(s * turn) * C(lift), S(lift), C(turn) * C(lift));
        const w = a.angleTo(b) || 1e-3;
        const d = a.multiplyScalar(S((1 - q) * w) / S(w)).addScaledVector(b, S(q * w) / S(w)).normalize();
        return scalp(Math.atan2(d.x, d.z), Math.asin(d.y), out);
      };
      void mid;
      m.add(lock([arc(0, 0.018), arc(0.25, 0.058), arc(0.55, 0.066), arc(0.82, 0.056), arc(1, 0.045)], (q) => lerp(0.092, 0.03, soft(0.35, 1, q)) * (0.8 + 0.2 * soft(0, 0.2, q)), 0.032, { rings: 13, strands: 7 }), dye(), 'hair');
    }
  }
}

/** Short hair over the forehead (0–1: how much of it), parted in the middle. */
function fringe(m: Model, dye: () => THREE.Color, much: number): void {
  const rnd = chance(17);
  for (const s of [-1, 1]) {
    const n = much > 0.8 ? 4 : much > 0.5 ? 3 : 2;
    for (let i = 0; i < n; i++) {
      const k = (i + 0.4) / n;
      const t = s * lerp(0.05, 0.62, k);
      comb(m, dye(), [[s * 0.03, 1.16 - 0.05 * i, 0.045], [t * 0.75, 0.96, 0.088], [t + s * 0.06, 0.74, 0.088], [t + s * (0.14 + 0.08 * k), 0.5 + 0.05 * (1 - k) + rnd() * 0.03, 0.048]], 0.07, 0.032, { rings: 11 });
    }
  }
}

/**
 * What a hat does to the hair (nothing may stick out through it). A hat one
 * pulls down over the head: how high up it begins to cover it. A little thing
 * that sits on top: how wide its foot is and how high up, and all the hair
 * round it stays as thick as it was.
 */
export type Cover = number | { r: number; y: number };

/** The hair of the head, and what hangs from it. */
export function hair(id: HairId, c: HairCtx, under: Cover | null): { model: Model; parts: Part[] } {
  const model = new Model();
  const parts: Part[] = [];
  CUTS[id](model, parts, c);
  if (under !== null && typeof under === 'object') {
    model.bend((v) => {
      const out = soft(under.r * 0.95, under.r + 0.2, Math.hypot(v.x, v.z + 0.01));
      const top = under.y + 0.12 * out;
      if (v.y <= top) return;
      // (a big head of hair gives way, but it isn't cut off)
      const roof = lerp(top, v.y, 0.42 * out);
      const r = Math.hypot(...scalp(Math.atan2(v.x, v.z), Math.atan2(v.y, Math.hypot(v.x, v.z)), 0));
      const now = v.length();
      const most = Math.max(r + 0.012 * soft(r, r + 0.12, now), (now * roof) / v.y);
      if (now > most) v.multiplyScalar(most / now);
    });
  } else if (under !== null) {
    model.bend((v) => {
      const over = v.y - under;
      if (over < -0.14) return;
      // pressed flat against the head
      const lift = Math.atan2(v.y, Math.hypot(v.x, v.z));
      const p = scalp(Math.atan2(v.x, v.z), lift, 0);
      const r = Math.hypot(...p);
      const now = v.length();
      const most = r + lerp(0.11, 0.012, soft(-0.14, 0.05, over)) + 0.012 * soft(r, r + 0.12, now);
      if (now > most) v.multiplyScalar(most / now);
    });
  }
  return { model, parts };
}
