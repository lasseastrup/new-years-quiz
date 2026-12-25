import * as THREE from 'three';
import { Rng } from '../kit.ts';
import { SNOW, Shape, wobble } from './skov-snow.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The trees of Skoven. A spruce is built the way a snowed-up spruce looks:
//  storey upon storey of heavy paws, each a dark branch with a fat cushion of
//  snow on its back and needles sticking out along the edge. Everything is
//  grown from a seed, in three qualities: beside the court, in a landscape, and
//  far away.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sm = THREE.MathUtils.smoothstep;

const C = {
  snow: new THREE.Color(SNOW),
  needle: new THREE.Color('#16423c'),
  needleTip: new THREE.Color('#3d7a62'),
  inside: new THREE.Color('#0a201f'),
  bark: new THREE.Color('#4a3529'),
  twig: new THREE.Color('#3d2b2a'),
  birch: new THREE.Color('#dce3f0'),
  mark: new THREE.Color('#241d1b'),
};

export interface SpruceOpts {
  h: number;
  r: number;
  /** Storeys, and branches in the lowest one. */
  tiers: number;
  paws: number;
  /** How far the branches hang (0–1). */
  droop: number;
  /** How thick the snow is (1 = a good winter). */
  snow: number;
  seed: number;
  /** 2 = right beside the court, 1 = in a landscape, 0 = far off. */
  lod: 0 | 1 | 2;
  /** How far the top leans over (snow is heavy). */
  bend?: number;
  /** A cushion of snow instead of a pointed top. */
  stub?: boolean;
  /** Gets the tips of some branches: that's where lights can hang. */
  tips?: THREE.Vector3[];
}

/** The outline of a branch and its snow, seen from its end: across, up, and what it is (1 = snow, 0 = needles, −1 = dark inside). */
const PAW2: [number, number, number][] = [[1, -0.35, 0], [0.86, -0.02, 0], [0.84, 0.3, 1], [0.66, 0.74, 1], [0.35, 0.96, 1], [0, 1.02, 1], [-0.35, 0.96, 1], [-0.66, 0.74, 1], [-0.84, 0.3, 1], [-0.86, -0.02, 0], [-1, -0.35, 0], [-0.5, -0.8, -1], [0.5, -0.8, -1], [1, -0.35, 0]];
const PAW1: [number, number, number][] = [[1, -0.3, 0], [0.84, 0.35, 1], [0.05, 1, 1], [-0.84, 0.35, 1], [-1, -0.3, 0], [0, -0.8, -1], [1, -0.3, 0]];

const q1 = V(0, 0, 0);
const q2 = V(0, 0, 0);
const q3 = V(0, 0, 0);
const cA = new THREE.Color();
const cB = new THREE.Color();

/** A little twig with needles: a narrow leaf that bends down at the tip. */
export function sprig(s: Shape, at: THREE.Vector3, dir: THREE.Vector3, side: THREE.Vector3, normal: THREE.Vector3, len: number, w: number, frost: number): void {
  q1.copy(at).addScaledVector(dir, len * 0.4).addScaledVector(side, w);
  q2.copy(at).addScaledVector(dir, len * 0.4).addScaledVector(side, -w);
  q3.copy(at).addScaledVector(dir, len);
  q3.y -= len * 0.2;
  cA.copy(C.needleTip).lerp(C.snow, frost * 0.5);
  cB.copy(C.needleTip).lerp(C.snow, frost);
  s.tuft(q1, q2, at, normal, cA, C.needle);
  s.tuft(q2, q1, q3, normal, cA, cB);
}

export function spruce(o: SpruceOpts): THREE.BufferGeometry {
  const rng = new Rng(o.seed * 7919 + 13);
  // the twigs have dice of their own: then the branches fall out the same however finely the tree is drawn
  const dice = new Rng(o.seed * 4409 + 29);
  const s = new Shape();
  const { h, r, lod } = o;
  if (o.bend) {
    const a = rng.range(0, 6.28);
    const [bx, bz] = [Math.cos(a) * o.bend, Math.sin(a) * o.bend];
    s.warp = (p) => {
      const t = Math.max(0, p.y / h);
      const k = t * t * t * h * 0.5;
      p.x += bx * k;
      p.z += bz * k;
      p.y -= Math.abs(o.bend!) * k * t * 0.7;
    };
  }

  // the trunk, and a dark inside so nobody can look through the tree
  s.patch(2, lod === 2 ? 9 : 6, (u, v, p) => {
    const a = -v * Math.PI * 2;
    const q = h * 0.021 * (1.5 - u * 0.9) * (1 + (1 - u) * 0.25 * wobble(a, o.seed));
    p.set(Math.cos(a) * q, u * h * 0.24 - 0.3, Math.sin(a) * q);
  }, (_u, _v, k) => k.copy(C.bark), true);
  s.patch(2, lod === 2 ? 10 : 7, (u, v, p) => {
    const a = -v * Math.PI * 2;
    const q = r * 0.5 * Math.pow(1 - u, 0.9) * (1 + 0.12 * wobble(a, o.seed + 3));
    p.set(Math.cos(a) * q, h * (0.09 + u * 0.84), Math.sin(a) * q);
  }, (_u, _v, k) => k.copy(C.inside), true);

  if (lod === 0) {
    // from far away a storey is one skirt with lumps of snow in it, and dark gaps between them
    const n = Math.min(7, o.tiers);
    for (let i = 0; i < n; i++) {
      const t = i / (n - 0.25);
      const y = h * (0.15 + 0.8 * t);
      const R = r * (Math.pow(1 - t, 0.82) + 0.1) * rng.range(0.92, 1.08);
      const seed = rng.range(0, 20);
      const lumps = Math.max(4, 7 - Math.floor(i * 0.6));
      // every storey sits a little askew
      const [ox, oz] = [rng.range(-0.05, 0.05) * r, rng.range(-0.05, 0.05) * r];
      const lump = [...Array(lumps)].map(() => ({ long: rng.range(0.86, 1.2), drop: rng.range(0.85, 1.2), bare: rng.chance(0.2) }));
      const of = (v: number) => {
        const j = Math.round(v * lumps * 2) % (lumps * 2);
        return { gap: j % 2 === 1, l: lump[j >> 1] };
      };
      s.patch(3, lumps * 2, (u, v, p) => {
        const { gap, l } = of(v);
        const k = Math.round(u * 3);
        const a = -v * Math.PI * 2 + seed;
        const long = k < 1 ? 1 : gap ? 0.8 : l.long;
        const q = [0.05, 0.58, 1, 0.5][k] * long;
        const down = [0, 0.24, 0.8, 0.66][k] * (0.5 + o.droop * 0.5) * (gap ? 1.04 : l.drop);
        p.set(ox + Math.cos(a) * R * q, y + h * [0.05, 0.034, 0.004, 0][k] * (gap ? 0.3 : 1.2) - down * R * 0.74, oz + Math.sin(a) * R * q);
      }, (u, v, k) => {
        const { gap, l } = of(v);
        if (u > 0.9) k.copy(C.inside);
        else if (u < 0.1) k.copy(C.snow).multiplyScalar(0.6);
        else if (gap) k.copy(C.needle).lerp(C.snow, u < 0.5 ? 0.4 : 0.05);
        else k.copy(C.needle).lerp(C.snow, l.bare ? 0.25 : u < 0.5 ? 1 : 0.8);
      }, true);
    }
    return s.geometry();
  }

  const near = lod === 2;
  const nu = near ? 8 : 4;
  const cut = near ? PAW2 : PAW1;
  const T = V(0, 0, 0);
  const N = V(0, 0, 0);
  const B = V(0, 0, 0);
  const D = V(0, 0, 0);
  const p0 = V(0, 0, 0);
  const side = V(0, 0, 0);
  for (let i = 0; i < o.tiers; i++) {
    // the storeys sit closer together towards the top
    const t = 1 - Math.pow(1 - i / (o.tiers - 0.3), 1.2);
    const y0 = h * (0.16 + 0.8 * t);
    const R = r * (Math.pow(1 - t, 0.84) + 0.1);
    const n = Math.max(4, Math.round(o.paws * (0.4 + 0.6 * Math.pow(1 - t, 0.75))));
    const spin = rng.range(0, 6.28);
    for (let j = 0; j < n; j++) {
      const a = spin + ((j + rng.range(-0.2, 0.2)) / n) * Math.PI * 2;
      const L = R * rng.range(0.8, 1.16);
      const W = ((Math.PI * R) / n) * rng.range(0.95, 1.2);
      const y = y0 + rng.range(-0.05, 0.05) * h * 0.4 + (j % 2) * h * 0.014;
      const drop = o.droop * rng.range(0.82, 1.18) * (1.02 - 0.35 * t);
      const S = Math.min(0.55, 0.12 + 0.12 * L) * o.snow * rng.range(0.7, 1.25);
      // now and then most of the snow has slid off
      const bare = rng.chance(0.16 / o.snow);
      const q0 = rng.range(0, 30);
      const curl = rng.range(0.04, 0.17);
      T.set(Math.cos(a), 0, Math.sin(a));
      B.set(-Math.sin(a), 0, Math.cos(a));
      const line = (u: number, p: THREE.Vector3) => {
        const down = drop * L * (0.2 * u + 0.62 * u * u) - curl * L * sm(u, 0.68, 1) ** 2;
        return p.set(T.x * L * u, y - down, T.z * L * u);
      };
      const frame = (u: number) => {
        line(Math.min(1, u + 0.02), D).sub(line(Math.max(0, u - 0.02), N)).normalize();
        N.crossVectors(B, D);
        if (N.y < 0) N.negate();
      };
      const wide = (u: number) => {
        const q = Math.max(0, (u - 0.52) / 0.48);
        return W * (0.32 + 0.68 * sm(u, 0, 0.55)) * Math.pow(Math.max(0, 1 - Math.pow(q, 2.3)), 0.52);
      };
      const at = (u: number, x: number, up: number, p: THREE.Vector3) => {
        frame(u);
        const w = wide(u);
        const end = Math.sqrt(Math.max(0, 1 - Math.max(0, (u - 0.72) / 0.28) ** 2));
        const lump = 1 + 0.2 * Math.sin(u * 6.3 + q0) * Math.cos(x * 2.1 + q0 * 1.3) + 0.08 * Math.sin(u * 13 + x * 4 + q0);
        const thick = up > 0 ? (bare ? 0.3 : 1) * S * (0.45 + 0.65 * Math.sin(Math.PI * Math.min(1, u * 0.84 + 0.1))) * lump * (0.12 + 0.88 * end) : (0.1 + 0.055 * L) * (0.4 + 0.6 * end);
        line(u, p);
        p.addScaledVector(B, x * w * (1 + 0.06 * Math.sin(u * 9 + q0 + x)));
        // the sides hang down, like the back of a hand
        p.addScaledVector(N, up * thick - x * x * w * 0.42);
      };
      s.patch(nu, cut.length - 1, (u, v, p) => {
        const q = cut[Math.round(v * (cut.length - 1))];
        // the rings crowd together at the tip, so that it's round
        at((1 - Math.pow(1 - u, 1.65)) * 0.99, q[0], q[1], p);
      }, (u, v, k) => {
        const what = cut[Math.round(v * (cut.length - 1))][2];
        if (what < 0) k.copy(C.inside);
        else if (what === 0) k.copy(C.needle).lerp(C.needleTip, 0.2 + 0.4 * u);
        else if (bare) k.copy(C.needle).lerp(C.needleTip, 0.3).lerp(C.snow, 0.42 + 0.14 * Math.sin(u * 9 + j) * Math.cos(v * 20 + i));
        else k.copy(C.snow).multiplyScalar(0.55 + 0.45 * sm(u, 0.05, 0.6));
      }, true);
      if (near) {
        // a fringe of twigs along the edge, from the root along one side, round the tip and back
        const m = Math.round(16 + L * 9);
        for (let k = 0; k < m; k++) {
          const e = ((k + dice.range(0.1, 0.9)) / m) * 2 - 1;
          const u = 1 - Math.abs(e) ** 1.25 * 0.74;
          const x = e < 0 ? -1 : 1;
          at(Math.min(0.97, u), x * dice.range(0.7, 0.95), -0.3, p0);
          D.copy(B).multiplyScalar(x * (0.3 + 0.6 * Math.abs(e) + dice.range(-0.2, 0.2))).addScaledVector(T, 0.4 + 0.75 * (1 - Math.abs(e)) + dice.range(-0.15, 0.2));
          D.y -= 0.32 + 0.42 * u * drop + dice.range(-0.12, 0.2);
          D.normalize();
          side.set(-D.z, dice.range(-0.3, 0.3), D.x).normalize();
          N.set(D.x * 0.5, 0.75, D.z * 0.5).normalize();
          sprig(s, p0, D, side, N, dice.range(0.65, 1.35) * (0.2 + 0.1 * L), 0.022 + 0.008 * L, dice.chance(0.35) ? 0.36 : 0.04);
        }
        // and some that stick up through the snow (many where there is little of it)
        const up = bare ? Math.round(9 + L * 6) : dice.chance(0.4) ? 3 : 0;
        for (let k = 0; k < up; k++) {
          const u = dice.range(0.25, 0.9);
          at(u, dice.range(-0.7, 0.7), bare ? 0.7 : 0.9, p0);
          D.copy(T).multiplyScalar(0.9).addScaledVector(B, dice.range(-0.7, 0.7));
          D.y += dice.range(-0.5, bare ? 0.2 : 0.45);
          D.normalize();
          side.set(-D.z, 0, D.x).normalize();
          N.set(D.x * 0.3, 0.9, D.z * 0.3).normalize();
          sprig(s, p0, D, side, N, dice.range(0.7, 1.2) * (0.18 + 0.09 * L), 0.022 + 0.008 * L, dice.chance(0.5) ? 0.4 : 0.1);
        }
      }
      if (o.tips && (i + j) % 2 === 0) {
        const p = V(0, 0, 0);
        at(0.96, 0, -0.6, p);
        p.y -= 0.07;
        s.warp?.(p);
        o.tips.push(p);
      }
    }
  }
  if (o.stub) {
    s.patch(5, near ? 12 : 7, (u, v, p) => {
      const a = -v * Math.PI * 2;
      const f = (1 - u) * 1.75;
      const q = r * 0.4 * Math.sin(Math.min(f, 1.57)) * (1 + 0.22 * wobble(a, o.seed + 5));
      p.set(Math.cos(a) * q + r * 0.06, h * 0.72 + Math.cos(f) * r * 0.36, Math.sin(a) * q);
    }, (_u, _v, k) => k.copy(C.snow), true);
    return s.geometry();
  }
  // the top: a lump of snow on a last little spike
  const lean = rng.range(0, 6.28);
  s.patch(6, near ? 10 : 6, (u, v, p) => {
    const a = -v * Math.PI * 2;
    const k = Math.round(u * 6);
    const q = r * 0.1 * [0.7, 1.05, 1.1, 0.8, 0.62, 0.4, 0][k] * (1 + 0.16 * wobble(a, o.seed + 9 + k * 0.4));
    const off = r * 0.05 * u * u;
    p.set(Math.cos(a) * q + Math.cos(lean) * off, h * 0.95 + r * [-0.1, -0.02, 0.08, 0.18, 0.27, 0.36, 0.41][k] * (0.75 + 0.3 * o.snow), Math.sin(a) * q + Math.sin(lean) * off);
  }, (u, _v, k) => (u === 0 ? k.copy(C.needle) : k.copy(C.snow)), true);
  return s.geometry();
}

/** A spruce on a hillside far away: four little roofs. */
export function speck(h: number, r: number, seed: number): THREE.BufferGeometry {
  const s = new Shape();
  for (let i = 0; i < 4; i++) {
    const t = i / 4;
    const R = r * (1 - t * 0.86);
    s.patch(1, 6, (u, v, p) => {
      const a = -v * Math.PI * 2 + seed + i;
      const q = R * u * (1 + 0.15 * Math.sin(a * 3 + i));
      p.set(Math.cos(a) * q, h * (0.42 + 0.58 * t - u * (0.36 - 0.1 * t) + (i === 3 ? 0.06 * (1 - u) : 0)), Math.sin(a) * q);
    }, (u, v, k) => k.copy(C.needle).lerp(C.snow, u < 0.5 ? 0.85 : Math.round(v * 6) % 2 ? 0.75 : 0.3), true);
  }
  return s.geometry();
}

// ───────────────────────────── bare trees ─────────────────────────────

/** A tube along points that carries snow on its back. `r` = radius at each point. */
export function limb(s: Shape, pts: THREE.Vector3[], r: number[], sides: number, snow: number, paint: (u: number, a: number, k: THREE.Color) => void): void {
  const T = V(0, 0, 0);
  const S = V(0, 0, 0);
  const N = V(0, 0, 0);
  const last = V(1, 0, 0);
  const n = pts.length - 1;
  const frames = pts.map((_, i) => {
    T.subVectors(pts[Math.min(n, i + 1)], pts[Math.max(0, i - 1)]).normalize();
    // the reference direction is carried along, so the tube doesn't twist
    S.crossVectors(T, V(0, 1, 0));
    if (S.lengthSq() < 0.02) S.copy(last).addScaledVector(T, -last.dot(T));
    S.normalize();
    if (S.dot(last) < -0.2 && i > 0 && Math.abs(T.y) > 0.8) S.copy(last).addScaledVector(T, -last.dot(T)).normalize();
    last.copy(S);
    N.crossVectors(S, T);
    return { s: S.clone(), n: N.clone(), flat: 1 - Math.abs(T.y) };
  });
  const white = (i: number, j: number) => {
    const f = frames[i];
    const a = (j / sides) * Math.PI * 2;
    const ny = f.s.y * Math.cos(a) + f.n.y * Math.sin(a);
    return sm(ny, 0.12, 0.62) * sm(f.flat, 0.12, 0.4);
  };
  s.patch(n, sides, (u, v, p) => {
    const i = Math.round(u * n);
    const j = Math.round(v * sides);
    const a = v * Math.PI * 2;
    const f = frames[i];
    const w = white(i, j);
    p.copy(pts[i]).addScaledVector(f.s, Math.cos(a) * r[i] * (1 + 0.25 * w)).addScaledVector(f.n, Math.sin(a) * r[i]);
    p.y += w * snow * (0.35 + 0.65 * Math.sin(Math.PI * Math.min(1, 0.12 + u * 0.85))) * (1 + 0.25 * Math.sin(i * 2.7 + pts[0].x * 9));
  }, (u, v, k) => {
    paint(u, v * Math.PI * 2, k);
    const w = white(Math.round(u * n), Math.round(v * sides));
    if (w > 0.25) k.lerp(C.snow, w > 0.5 ? 1 : 0.55);
  }, true);
}

/** Lets a branch wander from `from` in the direction `dir`. */
export function wander(rng: Rng, from: THREE.Vector3, dir: THREE.Vector3, len: number, n: number, o: { bend?: number; pull?: number } = {}): THREE.Vector3[] {
  const out = [from.clone()];
  const d = dir.clone().normalize();
  const b = o.bend ?? 0.25;
  for (let i = 1; i <= n; i++) {
    d.x += rng.range(-b, b);
    d.y += rng.range(-b, b) * 0.6 + (o.pull ?? 0) / n;
    d.z += rng.range(-b, b);
    d.normalize();
    out.push(out[i - 1].clone().addScaledVector(d, len / n));
  }
  return out;
}

const thin = (n: number, r0: number, r1: number, p = 1) => [...Array(n + 1)].map((_, i) => THREE.MathUtils.lerp(r0, r1, Math.pow(i / n, p)));

export interface BareOpts {
  h: number;
  seed: number;
  lod: 1 | 2;
  kind: 'birch' | 'beech';
  /** Gets the ends of the branches: that's where lanterns can hang. */
  tips?: THREE.Vector3[];
}

/** A birch (white, slender, hanging twigs) or an old beech that has lost its leaves; snow along every branch. */
export function bareTree(o: BareOpts): THREE.BufferGeometry {
  const rng = new Rng(o.seed * 104729 + 5);
  const s = new Shape();
  const near = o.lod === 2;
  const birch = o.kind === 'birch';
  const { h } = o;
  const r0 = h * (birch ? 0.027 : 0.045);
  const n = 14;
  const trunk = wander(rng, V(0, -0.3, 0), V(rng.range(-0.1, 0.1), 1, rng.range(-0.1, 0.1)), h, n, { bend: birch ? 0.05 : 0.09, pull: 0.3 });
  const tr = thin(n, r0, r0 * 0.16, 0.85);
  tr[0] *= 1.5;
  // snow blown against one side of the trunk
  const wind = rng.range(-0.4, 0.4) + 2.4;
  // finer than the bends: the marks of a birch need more points than its shape
  const rings = near ? (birch ? 104 : 20) : birch ? 20 : 8;
  // short dark strokes all the way up, and a black eye wherever there once was a branch
  const dice = new Rng(o.seed * 7919 + 3);
  const marks = [...Array(birch ? 40 : 0)].map((_, i) => {
    const eye = i % 4 === 0;
    return { u: dice.range(0.05, 0.74), a: dice.range(0, 6.28), high: Math.max((eye ? dice.range(0.15, 0.27) : dice.range(0.05, 0.085)) / h, 0.5 / rings), wide: eye ? dice.range(0.45, 0.7) : dice.range(0.4, 1.15) };
  });
  const fine: THREE.Vector3[] = [];
  const fr: number[] = [];
  const curve = new THREE.CatmullRomCurve3(trunk);
  for (let i = 0; i <= rings; i++) {
    const f = (i / rings) * n;
    const k = Math.min(n - 1, Math.floor(f));
    fine.push(curve.getPoint(i / rings));
    fr.push(THREE.MathUtils.lerp(tr[k], tr[k + 1], f - k));
  }
  limb(s, fine, fr, near ? (birch ? 20 : 10) : birch ? 6 : 5, 0, (u, a, k) => {
    if (birch) {
      let dark = 1 - sm(u, 0.03, 0.045);
      for (const m of marks) {
        const da = Math.abs(((a - m.a + 9.42) % 6.28) - 3.14) / m.wide;
        if (da < 1) dark = Math.max(dark, 1 - sm(Math.abs(u - m.u) / (m.high * (1 - da * da)), 0.5, 1.15));
      }
      k.copy(C.birch).lerp(C.mark, 0.92 * dark);
      if (u > 0.72) k.lerp(C.twig, sm(u, 0.72, 0.95));
    } else {
      k.copy(C.bark).multiplyScalar(0.85 + 0.3 * Math.sin(a * 4 + u * 20));
      if (Math.cos(a - wind) > 0.55 + 0.25 * Math.sin(u * 30)) k.copy(C.snow);
    }
  });
  const bark = (_u: number, _a: number, k: THREE.Color) => k.copy(birch ? C.twig : C.bark);
  const nb = birch ? 22 : 13;
  for (let i = 0; i < nb; i++) {
    const t = (birch ? 0.34 : 0.3) + (i / nb) * (birch ? 0.6 : 0.62);
    const at = curve.getPoint(t);
    const a = i * 2.4 + rng.range(-0.4, 0.4);
    const L = h * (birch ? 0.21 : 0.4) * (1.12 - t * 0.85) * rng.range(0.8, 1.2);
    const k = 6;
    const pts = wander(rng, at, V(Math.cos(a), birch ? 1.05 : 0.62, Math.sin(a)), L, k, { bend: birch ? 0.16 : 0.3, pull: birch ? -0.75 : 0.1 });
    const w = r0 * (1 - t) * (birch ? 0.5 : 0.62) + 0.03;
    o.tips?.push(pts[k].clone(), pts[3].clone());
    const some = near ? pts : [pts[0], pts[2], pts[4], pts[6]];
    limb(s, some, thin(some.length - 1, w, w * 0.3), near ? 6 : 3, 0.07 + w * 0.9, bark);
    const nt = 6;
    for (let j = 0; j < nt; j++) {
      const q = 0.25 + (j / nt) * 0.75;
      const f = q * k;
      const m = Math.min(k - 1, Math.floor(f));
      const from = pts[m].clone().lerp(pts[m + 1], f - m);
      const b = a + (j % 2 ? 1 : -1) * rng.range(0.5, 1.3);
      const l2 = L * rng.range(0.3, 0.52) * (1.2 - q * 0.5);
      const p2 = wander(rng, from, V(Math.cos(b), birch ? 0.25 : 0.45, Math.sin(b)), l2, 4, { bend: 0.28, pull: birch ? -1.5 : 0 });
      if (near) limb(s, p2, thin(4, w * 0.42 + 0.012, 0.014), 4, 0.06 + w * 0.4, bark);
      else if (j % 2) limb(s, [p2[0], p2[2], p2[4]], thin(2, w * 0.5 + 0.014, 0.018), 3, 0.07 + w * 0.4, bark);
      for (let z = 0; z < 2; z++) {
        const g = p2[1 + z * 2].clone();
        const e = b + (z ? 1 : -1) * rng.range(0.5, 1.2);
        const p3 = wander(rng, g, V(Math.cos(e), birch ? -0.1 : 0.4, Math.sin(e)), l2 * 0.55, 3, { bend: 0.25, pull: birch ? -1.6 : 0 });
        if (near) limb(s, p3, thin(3, 0.024, 0.01), 3, 0.045, bark);
      }
    }
  }
  return s.geometry();
}

/** What's left to see of a small spruce when it has been snowing for a week. */
export function bush(seed: number, lod: 1 | 2): THREE.BufferGeometry {
  return spruce({ h: 1.75, r: 1.55, tiers: 3, paws: 8, droop: 0.72, snow: 1.75, seed: seed + 40, lod, stub: true });
}

/** Dry grass and twigs that stick out of the snow. */
export function straws(seed: number, n: number): THREE.BufferGeometry {
  const rng = new Rng(seed * 31 + 3);
  const s = new Shape();
  const a = new THREE.Color('#8b7448');
  const b = new THREE.Color('#cbb583');
  for (let i = 0; i < n; i++) {
    const t = rng.range(0, 6.28);
    const d = Math.sqrt(rng.next()) * 0.3;
    const h = rng.range(0.35, 1);
    const [x, z] = [Math.cos(t) * d, Math.sin(t) * d];
    const [lx, lz] = [Math.cos(t) * (0.1 + d) * h, Math.sin(t) * (0.1 + d) * h];
    const w = 0.014;
    const mid = V(x + lx * 0.4, h * 0.62, z + lz * 0.4);
    const tip = V(x + lx, h * 0.92, z + lz);
    const side = V(-Math.sin(t) * w, 0, Math.cos(t) * w);
    const nn = V(0, 1, 0);
    s.tuft(V(x, -0.1, z).add(side), V(x, -0.1, z).sub(side), mid, nn, a, b);
    s.tuft(mid.clone().add(side), mid.clone().sub(side), tip, nn, b, b);
    s.tuft(mid.clone().sub(side), mid.clone().add(side), tip.clone().add(V(0, -0.12, 0)), nn, a, b);
  }
  return s.geometry();
}
