import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { Clay } from '../engine/gfx/clay.ts';
import type { V3 } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Shapes for the figures: soft tubes, turned things, sheets of cloth, locks of
//  hair – and the sculpted parts everybody has: head, body, hands and shoes.
//  The sculptures take a while to make, so each is made once and copied.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const TAU = PI * 2;
const lerp = THREE.MathUtils.lerp;
export const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
export const soft = (a: number, b: number, v: number): number => {
  const k = clamp01((v - a) / (b - a));
  return k * k * (3 - 2 * k);
};

/** A smooth line through points [x, value]. */
export function line(pts: readonly (readonly [number, number])[]): (x: number) => number {
  return (x) => {
    if (x <= pts[0][0]) return pts[0][1];
    const n = pts.length - 1;
    if (x >= pts[n][0]) return pts[n][1];
    let i = 0;
    while (x > pts[i + 1][0]) i++;
    const [x0, y0] = pts[i];
    const [x1, y1] = pts[i + 1];
    const h = x1 - x0;
    const slope = (j: number) => (j <= 0 ? (pts[1][1] - pts[0][1]) / (pts[1][0] - pts[0][0]) : j >= n ? (pts[n][1] - pts[n - 1][1]) / (pts[n][0] - pts[n - 1][0]) : (pts[j + 1][1] - pts[j - 1][1]) / (pts[j + 1][0] - pts[j - 1][0]));
    const t = (x - x0) / h;
    const [m0, m1] = [slope(i) * h, slope(i + 1) * h];
    const [t2, t3] = [t * t, t * t * t];
    return (2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * m0 + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * m1;
  };
}

// ───────────────────────────── simple shapes ─────────────────────────────

export const ball = (r: number, w = 28, h = 20): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h);
export const dome = (r: number, angle: number, w = 44, h = 18): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h, 0, TAU, 0, angle);
export const ring = (r: number, thick: number, seg = 48, sides = 14, arc = TAU): THREE.BufferGeometry => new THREE.TorusGeometry(r, thick, sides, seg, arc);
export const pill = (r: number, len: number, seg = 18): THREE.BufferGeometry => new THREE.CapsuleGeometry(r, len, 8, seg);
/** A box with round edges. (three's own gives every triangle its own three points; a small box gets by with a twentieth of them.) */
export const block = (w: number, h: number, d: number, r = 0.02, seg = r < 0.0045 ? 1 : r < 0.012 ? 2 : 3): THREE.BufferGeometry =>
  once(`block|${w}|${h}|${d}|${r}|${seg}`, () => mergeVertices(new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2, h / 2, d / 2)), 1e-5));
/** A disc or a short post, with round edges. */
export const post = (r: number, h: number, edge = 0.01, seg = 40, top = r): THREE.BufferGeometry =>
  turned([[0, -h / 2, 1], [r - edge, -h / 2], [r - edge * 0.3, -h / 2 + edge * 0.3], [r, -h / 2 + edge], [top, h / 2 - edge], [top - edge * 0.3, h / 2 - edge * 0.3], [top - edge, h / 2], [0, h / 2, 1]], { seg, straight: true });
export const spike = (r: number, h: number, seg = 24): THREE.BufferGeometry => turned([[0, -h / 2, 1], [r * 0.86, -h / 2], [r, -h / 2 + r * 0.14], [r * 0.08, h / 2 - r * 0.1], [0, h / 2]], { seg, straight: true });

/** Give vertices that lie in the same place the same direction (the ends of a round meet without a seam). */
function weld(g: THREE.BufferGeometry, pairs: [number, number][]): void {
  const n = g.attributes.normal.array as Float32Array;
  for (const [a, b] of pairs) {
    const v = [0, 1, 2].map((k) => n[a * 3 + k] + n[b * 3 + k]);
    const l = Math.hypot(...v) || 1;
    for (let k = 0; k < 3; k++) n[a * 3 + k] = n[b * 3 + k] = v[k] / l;
  }
}

function build(pos: number[], pat: number[], idx: number[], pairs: [number, number][] = [], raw = false): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('pat', new THREE.Float32BufferAttribute(pat, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  weld(g, pairs);
  if (raw) g.userData.raw = true;
  return g;
}

/**
 * Something turned on a lathe: the profile is [radius, height], from the BOTTOM to the TOP on the outside (the other
 * way round and it's inside out). A third number (1) makes that point a sharp edge.
 */
export function turned(profile: readonly (readonly [number, number, number?])[], o: { seg?: number; rows?: number; straight?: boolean; squash?: number; fn?: (a: number, y: number) => number } = {}): THREE.BufferGeometry {
  const seg = o.seg ?? 48;
  const rows = o.straight ? 1 : (o.rows ?? 5);
  const pos: number[] = [];
  const pat: number[] = [];
  const idx: number[] = [];
  const pairs: [number, number][] = [];
  let long = 0;
  const strip = (pts: readonly (readonly [number, number, number?])[]) => {
    const line2: [number, number][] = [];
    if (o.straight || pts.length < 3) {
      for (let i = 0; i < pts.length - 1; i++) for (let k = 0; k < rows; k++) line2.push([lerp(pts[i][0], pts[i + 1][0], k / rows), lerp(pts[i][1], pts[i + 1][1], k / rows)]);
      line2.push([pts[pts.length - 1][0], pts[pts.length - 1][1]]);
    } else {
      const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(p[0], p[1], 0)), false, 'centripetal');
      const n = (pts.length - 1) * rows;
      for (let i = 0; i <= n; i++) {
        const p = c.getPoint(i / n);
        line2.push([Math.max(0, p.x), p.y]);
      }
    }
    const first = pos.length / 3;
    line2.forEach(([r, y], i) => {
      if (i) long += Math.hypot(r - line2[i - 1][0], y - line2[i - 1][1]);
      for (let j = 0; j <= seg; j++) {
        const a = (j / seg) * TAU;
        const q = Math.max(0.0002, r) * (o.fn ? o.fn(j === seg ? 0 : a, y) : 1);
        pos.push(Math.sin(a) * q, y, Math.cos(a) * q * (o.squash ?? 1));
        pat.push(j / seg, long);
      }
      pairs.push([first + i * (seg + 1), first + i * (seg + 1) + seg]);
    });
    for (let i = 0; i < line2.length - 1; i++) {
      for (let j = 0; j < seg; j++) {
        const a = first + i * (seg + 1) + j;
        const b = a + 1;
        const c = a + seg + 1;
        idx.push(a, b, c, b, c + 1, c);
      }
    }
  };
  let from = 0;
  for (let i = 1; i < profile.length; i++) {
    if (i === profile.length - 1 || profile[i][2]) {
      strip(profile.slice(from, i + 1));
      from = i;
    }
  }
  return build(pos, pat, idx, pairs);
}

export interface TubeOpts {
  sides?: number;
  rings?: number;
  /** How round the ends are: 1 = half a ball, 0.3 = nearly flat, 0 = open. */
  start?: number;
  end?: number;
  /** Flatter one way: how thick it is in the direction of `up`, compared to its width. */
  flat?: number | ((t: number) => number);
  /** The direction that counts as the front of it (angle 0). */
  up?: V3;
  /** Turns around itself on the way (radians in all). */
  twist?: number;
  /** The two ends meet (a ring). */
  closed?: boolean;
  /** It's hair: so many strands run along it. */
  strands?: number;
}

/** A soft tube along a curve: sleeves, legs, horns, tails, cords. The radius follows a list, or a function of (how far along, angle). */
export function tube(points: V3[], radius: number[] | ((t: number, a: number) => number), o: TubeOpts = {}): THREE.BufferGeometry {
  const sides = o.sides ?? 22;
  const rings = o.rings ?? Math.max(10, points.length * 8);
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), o.closed ?? false, 'centripetal');
  curve.arcLengthDivisions = 60;
  const rad = typeof radius === 'function' ? radius : (t: number) => {
    const f = t * (radius.length - 1);
    const k = Math.min(radius.length - 2, Math.floor(f));
    const s = f - k;
    return lerp(radius[k], radius[k + 1], s * s * (3 - 2 * s) * 0.5 + s * 0.5);
  };
  const flat = typeof o.flat === 'function' ? o.flat : () => (o.flat as number | undefined) ?? 1;
  const P: THREE.Vector3[] = [];
  const T: THREE.Vector3[] = [];
  const N: THREE.Vector3[] = [];
  const up = new THREE.Vector3(...(o.up ?? [0, 0, 1]));
  for (let i = 0; i <= rings; i++) {
    P.push(curve.getPointAt(i / rings));
    T.push(curve.getTangentAt(i / rings));
  }
  const n0 = up.clone().addScaledVector(T[0], -up.dot(T[0]));
  if (n0.lengthSq() < 1e-4) n0.set(0.01, 1, 0).addScaledVector(T[0], -T[0].y);
  N.push(n0.normalize());
  for (let i = 1; i <= rings; i++) {
    const n = N[i - 1].clone().addScaledVector(T[i], -N[i - 1].dot(T[i]));
    N.push(n.normalize());
  }
  if (o.closed) {
    // (share out what's missing, so that it meets itself)
    const b = new THREE.Vector3().crossVectors(T[rings], N[rings]);
    const off = Math.atan2(N[0].dot(b), N[0].dot(N[rings]));
    for (let i = 1; i <= rings; i++) N[i].applyAxisAngle(T[i], (off * i) / rings);
  }
  const pos: number[] = [];
  const pat: number[] = [];
  const pairs: [number, number][] = [];
  let rows = 0;
  let long = 0;
  const last = new THREE.Vector3();
  const v = new THREE.Vector3();
  const B = new THREE.Vector3();
  const row = (c: THREE.Vector3, i: number, t: number, shrink: number, push: number) => {
    B.crossVectors(T[i], N[i]);
    const turn = (o.twist ?? 0) * t;
    const f = flat(t);
    for (let j = 0; j <= sides; j++) {
      const a = ((j % sides) / sides) * TAU;
      const r = rad(t, a) * shrink;
      const [x, y] = [Math.sin(a + turn) * r, Math.cos(a + turn) * r * f];
      v.copy(c).addScaledVector(N[i], y).addScaledVector(B, x).addScaledVector(T[i], push);
      pos.push(v.x, v.y, v.z);
      if (j === 0) {
        if (rows) long += last.distanceTo(v);
        last.copy(v);
      }
      pat.push(o.strands ? (j / sides) * o.strands : j / sides, o.strands ? t : long);
    }
    pairs.push([rows * (sides + 1), rows * (sides + 1) + sides]);
    rows++;
  };
  const K = 6;
  if (!o.closed && (o.start ?? 1) > 0) {
    const r = rad(0, 0);
    for (let k = K; k > 0; k--) {
      const th = (k / K) * (PI / 2);
      row(P[0], 0, 0, Math.max(0.001, Math.cos(th)), -Math.sin(th) * r * (o.start ?? 1) * Math.min(1, flat(0) * 1.2));
    }
  }
  for (let i = 0; i <= rings; i++) row(P[i], i, i / rings, 1, 0);
  if (!o.closed && (o.end ?? 1) > 0) {
    const r = rad(1, 0);
    for (let k = 1; k <= K; k++) {
      const th = (k / K) * (PI / 2);
      row(P[rings], rings, 1, Math.max(0.001, Math.cos(th)), Math.sin(th) * r * (o.end ?? 1) * Math.min(1, flat(1) * 1.2));
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < rows - 1; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const c = a + sides + 1;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  if (o.closed) for (let j = 0; j <= sides; j++) pairs.push([j, (rows - 1) * (sides + 1) + j]);
  return build(pos, pat, idx, pairs, !!o.strands);
}

/** A piece of cloth, card or metal with some thickness: `at(u, v)` says where each point is (u and v run from 0 to 1). */
export function sheet(at: (u: number, v: number) => V3, thick = 0.012, nu = 18, nv = 14): THREE.BufferGeometry {
  const pos: number[] = [];
  const pat: number[] = [];
  const idx: number[] = [];
  const e = 0.004;
  const [a, b, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (const s of [1, -1]) {
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const [u, v] = [i / nu, j / nv];
        const p = at(u, v);
        a.set(...at(Math.min(1, u + e), v)).sub(b.set(...at(Math.max(0, u - e), v)));
        n.set(...at(u, Math.min(1, v + e))).sub(b.set(...at(u, Math.max(0, v - e))));
        n.crossVectors(a, n.clone()).normalize();
        const rim = i === 0 || j === 0 || i === nu || j === nv ? 0.55 : 1;
        pos.push(p[0] + n.x * thick * 0.5 * s * rim, p[1] + n.y * thick * 0.5 * s * rim, p[2] + n.z * thick * 0.5 * s * rim);
        pat.push(u, v);
      }
    }
  }
  const w = nu + 1;
  const m = w * (nv + 1);
  for (let j = 0; j < nv; j++) {
    for (let i = 0; i < nu; i++) {
      const q = j * w + i;
      idx.push(q, q + 1, q + w, q + 1, q + w + 1, q + w);
      idx.push(m + q, m + q + w, m + q + 1, m + q + 1, m + q + w, m + q + w + 1);
    }
  }
  // the four edges
  const edge = (p: number, q: number) => idx.push(p, m + p, q, q, m + p, m + q);
  for (let i = 0; i < nu; i++) {
    edge(i, i + 1);
    edge(nv * w + i + 1, nv * w + i);
  }
  for (let j = 0; j < nv; j++) {
    edge((j + 1) * w, j * w);
    edge(j * w + nu, (j + 1) * w + nu);
  }
  return build(pos, pat, idx);
}

/** A flat shape with some thickness and rounded edges (stars, emblems, soles). */
export function plate(draw: (s: THREE.Shape) => void, depth: number, bevel = 0.012, curve = 20): THREE.BufferGeometry {
  const s = new THREE.Shape();
  draw(s);
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.0001, depth - bevel * 2), bevelEnabled: bevel > 0, bevelSize: bevel, bevelOffset: -bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: curve });
  g.translate(0, 0, -Math.max(0.0001, depth - bevel * 2) / 2);
  return smoothed(g);
}

/** Round where it's round and sharp where it's sharp, and no point more often than needed. */
export function smoothed(g: THREE.BufferGeometry, sharp = 0.7): THREE.BufferGeometry {
  g.deleteAttribute('uv');
  g.deleteAttribute('normal');
  const joined = mergeVertices(g, 1e-5);
  const creased = toCreasedNormals(joined, sharp);
  const out = mergeVertices(creased, 1e-4);
  for (const x of [g, joined, creased]) x.dispose();
  return out;
}

/** A slab with a given outline (x and z; going round the way from +z towards +x) and round edges: `h` high, from y = 0 up. */
export function slab(outline: readonly (readonly [number, number])[], h: number, round = 0.012): THREE.BufferGeometry {
  const n = outline.length;
  const inward = outline.map((_, i) => {
    const [a, b] = [outline[(i + n - 1) % n], outline[(i + 1) % n]];
    const [dx, dz] = [b[0] - a[0], b[1] - a[1]];
    const l = Math.hypot(dx, dz) || 1;
    return [dz / l, -dx / l] as const;
  });
  const rows: [number, number][] = [[round, 0], [round * 0.3, round * 0.3], [0, round], [0, h - round], [round * 0.3, h - round * 0.3], [round, h]];
  const pos: number[] = [];
  const pat: number[] = [];
  const idx: number[] = [];
  const pairs: [number, number][] = [];
  rows.forEach(([d, y], r) => {
    for (let i = 0; i <= n; i++) {
      const [p, q] = [outline[i % n], inward[i % n]];
      pos.push(p[0] + q[0] * d, y, p[1] + q[1] * d);
      pat.push(i / n, y);
    }
    pairs.push([r * (n + 1), r * (n + 1) + n]);
  });
  for (let r = 0; r < rows.length - 1; r++) {
    for (let i = 0; i < n; i++) {
      const a = r * (n + 1) + i;
      const c = a + n + 1;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  // the two flat sides
  for (const [r, up] of [[0, false], [rows.length - 1, true]] as const) {
    const at = pos.length / 3;
    let [x, z] = [0, 0];
    for (const p of outline) {
      x += p[0] / n;
      z += p[1] / n;
    }
    pos.push(x, rows[r][1], z);
    pat.push(0.5, 0);
    for (let i = 0; i < n; i++) {
      const o = r * (n + 1) + i;
      pos.push(pos[o * 3], pos[o * 3 + 1], pos[o * 3 + 2]);
      pat.push(i / n, 0.1);
    }
    for (let i = 0; i < n; i++) {
      const [a, b] = [at + 1 + i, at + 1 + ((i + 1) % n)];
      if (up) idx.push(at, a, b);
      else idx.push(at, b, a);
    }
  }
  return build(pos, pat, idx, pairs);
}

export function star(s: THREE.Shape, r: number, inner = 0.5, points = 5): void {
  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * TAU + PI / 2;
    const q = i % 2 === 0 ? r : r * inner;
    if (i === 0) s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
    else s.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
}

let salt = 1;
/** Always the same "random" numbers, so nobody's hair changes from picture to picture. */
export const chance = (seed: number): (() => number) => {
  let s = (seed * 9301 + 49297) % 233280;
  return () => (s = (s * 9301 + 49297) % 233280) / 233280;
};

/**
 * A lock of hair: flat, a little creased, thick at the root and thin at the tip. `from` is the middle of the head: that
 * side of the lock lies inwards.
 */
export function lock(points: V3[], width: number | ((t: number) => number), thick: number, o: { from?: V3; rings?: number; sides?: number; strands?: number; tip?: number } = {}): THREE.BufferGeometry {
  const rings = o.rings ?? 12;
  const sides = o.sides ?? 9;
  const from = new THREE.Vector3(...(o.from ?? [0, 0, 0]));
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const tip = o.tip ?? 0.04;
  const w = typeof width === 'function' ? width : (t: number) => width * (0.72 + 0.28 * soft(0, 0.3, t)) * lerp(tip, 1, Math.pow(1 - Math.pow(t, 2.6), 0.75));
  const strands = o.strands ?? 7;
  const start = ((salt++ * 7.31) % 40) * 3;
  const pos: number[] = [];
  const pat: number[] = [];
  const idx: number[] = [];
  const pairs: [number, number][] = [];
  const [T, N, B, v] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const big = typeof width === 'function' ? Math.max(...[0.2, 0.4, 0.6].map(width)) : width;
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    const p = curve.getPointAt(t);
    curve.getTangentAt(t, T);
    N.copy(p).sub(from);
    N.addScaledVector(T, -N.dot(T)).normalize();
    B.crossVectors(T, N);
    const ww = w(t);
    const hh = thick * (ww / big);
    for (let j = 0; j <= sides; j++) {
      const a = ((j % sides) / sides) * TAU;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      // two soft ridges along the outside
      const crease = c > 0 ? 1 + 0.2 * Math.cos(s * 6.5) * c : 0.6;
      v.copy(p).addScaledVector(B, s * ww).addScaledVector(N, c * hh * crease);
      pos.push(v.x, v.y, v.z);
      pat.push(start + (s * 0.5 + 0.5) * strands + (c < 0 ? 31 : 0), t);
    }
    pairs.push([i * (sides + 1), i * (sides + 1) + sides]);
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * (sides + 1) + j;
      const c = a + sides + 1;
      idx.push(a, a + 1, c, a + 1, c + 1, c);
    }
  }
  return build(pos, pat, idx, pairs, true);
}

// ───────────────────────────── sculptures ─────────────────────────────

const made = new Map<string, THREE.BufferGeometry>();
/** Made once, and copied after that. */
export function once(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = made.get(key);
  if (!g) made.set(key, (g = make()));
  return g.clone();
}

/** Half the width of a head, its top above the middle, and how far out the forehead is. */
export const HEAD = { w: 0.45, top: 0.455, front: 0.425, chin: -0.375 } as const;
/** Where the eyes are, and how big. */
export const EYE = { x: 0.158, y: 0.03, z: 0.298, r: 0.15 } as const;

const heads = new Map<boolean, Clay>();
function headClay(grown: boolean): Clay {
  let c = heads.get(grown);
  if (c) return c;
  const s = '#ffffff';
  c = new Clay([-0.6, -0.5, -0.56], [0.6, 0.56, 0.6], 0.0245);
  c.egg([0, 0.05, -0.015], [HEAD.w - 0.012, HEAD.top - 0.05, HEAD.front], s);
  // cheeks, and a jaw that's a little longer when one has grown up
  for (const x of [-1, 1]) c.egg([x * 0.18, -0.14, 0.13], grown ? [0.185, 0.165, 0.21] : [0.215, 0.18, 0.225], s, 0.14);
  c.egg([0, grown ? -0.265 : -0.245, 0.15], grown ? [0.165, 0.115, 0.175] : [0.165, 0.1, 0.17], s, 0.13);
  // the back of the neck
  c.limb([0, -0.2, -0.1], [0, -0.46, -0.03], 0.17, 0.125, s, 0.12);
  // the nose: a button
  c.egg([0, -0.062, grown ? 0.446 : 0.438], grown ? [0.05, 0.042, 0.042] : [0.043, 0.037, 0.036], s, 0.03);
  // ears: a leaf that stands out, and a hollow in it
  for (const x of [-1, 1]) {
    c.egg([x * 0.458, -0.015, -0.035], [0.04, 0.108, 0.082], s, 0.035, [0, x * -0.42, x * -0.14]);
    c.scoop([x * 0.503, 0.0, -0.005], [0.024, 0.064, 0.042], null, 0.02);
    c.egg([x * 0.462, -0.045, 0.02], [0.018, 0.03, 0.016], s, 0.02);
  }
  heads.set(grown, c);
  return c;
}
export const headSkin = (grown: boolean): THREE.BufferGeometry => once(`head-${grown}`, () => headClay(grown).skin());

/** A point on the head, in a direction from its middle (`turn` = sideways, `lift` = upwards; radians), `out` above the skin. */
export function onHead(grown: boolean, turn: number, lift: number, out = 0): V3 {
  const d: V3 = [Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift)];
  const r = headClay(grown).reach([0, 0, 0], d, 1) + out;
  return [d[0] * r, d[1] * r, d[2] * r];
}

/** The same on a head without ears, nose or cheeks: where hair lies. */
export function scalp(turn: number, lift: number, out = 0): V3 {
  const d: V3 = [Math.sin(turn) * Math.cos(lift), Math.sin(lift), Math.cos(turn) * Math.cos(lift)];
  const [a, b, c] = [HEAD.w - 0.012, HEAD.top - 0.05, HEAD.front];
  const [cy, cz] = [0.05, -0.015];
  const A = (d[0] / a) ** 2 + (d[1] / b) ** 2 + (d[2] / c) ** 2;
  const B = (d[1] * cy) / (b * b) + (d[2] * cz) / (c * c);
  const C = (cy / b) ** 2 + (cz / c) ** 2 - 1;
  const r = (B + Math.sqrt(B * B - A * C)) / A + out;
  return [d[0] * r, d[1] * r, d[2] * r];
}

/** A piece of the head's own skin, a hair's breadth above it, to paint on. */
export function facePatch(grown: boolean, turn: number, low: number, high: number, out: number, nu = 30, nv = 22): THREE.BufferGeometry {
  return once(`patch-${grown}-${turn}-${low}-${high}-${out}`, () => {
    const pos: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        pos.push(...onHead(grown, (i / nu - 0.5) * 2 * turn, lerp(low, high, j / nv), out));
        uv.push(i / nu, j / nv);
      }
    }
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const a = j * (nu + 1) + i;
        idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  });
}

/** How the clothes on the body fit. */
export type Fit = 'shirt' | 'tight' | 'puffy' | 'long';

interface Girth {
  a: (y: number) => number;
  b: (y: number) => number;
  c: (y: number) => number;
  low: number;
}
const GIRTH: Record<string, Girth> = {};
function girth(fit: Fit, grown: boolean): Girth {
  return (GIRTH[`${fit}${grown}`] ??= (() => {
    const p = fit === 'puffy' ? 0.035 : fit === 'tight' ? -0.014 : 0;
    const w: [number, number, number, number][] = grown
      ? [[0.62, 0.285, 0.245, 0.0], [0.7, 0.318, 0.272, 0.0], [0.78, 0.328, 0.282, 0.005], [0.88, 0.32, 0.274, 0.01], [1.0, 0.32, 0.268, 0.012], [1.12, 0.334, 0.27, 0.012], [1.23, 0.342, 0.262, 0.004], [1.32, 0.3, 0.226, -0.006], [1.39, 0.2, 0.18, -0.008], [1.46, 0.145, 0.14, -0.008]]
      : [[0.62, 0.29, 0.255, 0.0], [0.7, 0.334, 0.296, 0.008], [0.78, 0.35, 0.315, 0.02], [0.88, 0.346, 0.316, 0.03], [1.0, 0.336, 0.302, 0.03], [1.12, 0.316, 0.276, 0.02], [1.23, 0.298, 0.25, 0.008], [1.32, 0.255, 0.216, 0], [1.39, 0.186, 0.176, -0.004], [1.46, 0.145, 0.14, -0.006]];
    const low = fit === 'long' ? 0.6 : 0.69;
    const add = (y: number) => p * soft(1.42, 1.28, y);
    const [a, b, c] = [1, 2, 3].map((k) => line(w.map((q) => [q[0], q[k]] as const)));
    return { a: (y) => a(y) + add(y), b: (y) => b(y) + add(y), c, low };
  })());
}

const bodies = new Map<string, Clay>();
function bodyClay(fit: Fit, grown: boolean): Clay {
  const key = `${fit}${grown}`;
  let k = bodies.get(key);
  if (k) return k;
  const g = girth(fit, grown);
  const s = '#ffffff';
  k = new Clay([-0.68, 0.5, -0.44], [0.68, 1.58, 0.5], 0.0275);
  k.shape([-0.42, g.low, -0.38], [0.42, 1.46, 0.4], s, 0, (x, y, z) => {
    const [a, b] = [g.a(y), g.b(y)];
    const q = (Math.hypot(x / a, (z - g.c(y)) / b) - 1) * Math.min(a, b) * 0.96;
    // the bottom edge is a soft roll of cloth
    const e = 0.03;
    const w = g.low + e - y;
    return w > 0 ? Math.hypot(Math.max(0, q + e), w) - e : Math.max(q, y - 1.455);
  });
  const r = fit === 'puffy' ? 0.146 : fit === 'tight' ? 0.128 : 0.136;
  for (const x of [-1, 1]) k.limb([x * 0.17, 1.265, -0.005], [x * 0.458, 1.35, 0], r + 0.008, r, s, 0.09);
  if (fit === 'tight') {
    // somebody who does push-ups
    for (const x of [-1, 1]) k.egg([x * 0.135, 1.2, 0.2], [0.135, 0.095, 0.085], s, 0.05, [0.12, x * 0.32, x * -0.1]);
    for (const x of [-1, 1]) for (const [y, z] of [[1.045, 0.262], [0.94, 0.272]]) k.egg([x * 0.062, y, z], [0.062, 0.05, 0.036], s, 0.035);
  } else {
    // cloth never lies quite still: folds over the waist, and from the armpits
    const m = fit === 'puffy' ? 1.5 : 1;
    k.warp((d, x, y, z) => {
      const a = Math.atan2(x, z);
      const waist = soft(1.0, 0.8, y) * soft(0.68, 0.76, y);
      const arm = soft(0.1, 0.3, Math.abs(x)) * soft(1.0, 1.14, y) * soft(1.34, 1.24, y);
      return d + m * (0.0085 * waist * Math.sin(y * 58 + Math.sin(a * 3 + 0.7) * 2.1) + 0.0075 * arm * Math.sin((y * 0.8 - Math.abs(x) * 1.2) * 46 + z * 5));
    });
  }
  bodies.set(key, k);
  return k;
}
/** The upper body in its clothes, with a stub for each arm. */
export const bodySkin = (fit: Fit, grown: boolean): THREE.BufferGeometry =>
  once(`body-${fit}-${grown}`, () => {
    const g = bodyClay(fit, grown).skin();
    // (round an arm the cloth is sewn like a sleeve, see `open` in stuff.ts)
    g.userData.sleeves = true;
    return g;
  });
/** A point on the clothes: how far round (0 = the middle of the chest), and how high up. */
export function onBody(fit: Fit, grown: boolean, turn: number, y: number, out = 0): V3 {
  const g = girth(fit, grown);
  const d: V3 = [Math.sin(turn), 0, Math.cos(turn)];
  const r = bodyClay(fit, grown).reach([0, y, g.c(y)], d, 1) + out;
  return [d[0] * r, y, g.c(y) + d[2] * r];
}
/** The same, but found by how far it is to the side (x), also where the chest runs into the shoulders. */
export function onChestAt(fit: Fit, grown: boolean, x: number, y: number, out = 0): V3 {
  const c = girth(fit, grown).c(y);
  let turn = 0;
  for (let k = 0; k < 4; k++) turn = Math.asin(Math.max(-0.97, Math.min(0.97, x / bodyClay(fit, grown).reach([0, y, c], [Math.sin(turn), 0, Math.cos(turn)], 1))));
  return onBody(fit, grown, turn, y, out);
}

/** The seat of the trousers, down to where the legs begin. */
export const seat = (wide = 1): THREE.BufferGeometry =>
  once(`seat-${wide}`, () => {
    const c = new Clay([-0.42, 0.44, -0.36], [0.42, 0.96, 0.36], 0.025);
    const s = '#ffffff';
    c.egg([0, 0.76, 0], [0.305 * wide, 0.17, 0.262 * wide], s);
    for (const x of [-1, 1]) c.limb([x * 0.16, 0.74, 0], [x * 0.17, 0.62, 0], 0.15 * wide, 0.146 * wide, s, 0.05);
    return c.skin();
  });

export type Grip = 'rest' | 'open' | 'fist' | 'point';
/** A right hand: the wrist is at 0, the fingers point down, the thumb forwards and the palm towards +x. */
export const hand = (grip: Grip): THREE.BufferGeometry =>
  once(`hand-${grip}`, () => {
    const c = new Clay([-0.13, -0.32, -0.15], [0.17, 0.07, 0.2], 0.0115);
    const s = '#ffffff';
    c.limb([0, 0.04, 0], [0, -0.03, 0], 0.062, 0.06, s);
    c.egg([0.0, -0.085, 0.0], [0.05, 0.08, 0.079], s, 0.04);
    const finger = (z: number, pts: V3[], r = 0.0325) => {
      for (let i = 0; i < pts.length - 1; i++) c.limb([pts[i][0], pts[i][1], pts[i][2] + z], [pts[i + 1][0], pts[i + 1][1], pts[i + 1][2] + z], r - i * 0.0012, r - (i + 1) * 0.0012, s, i ? 0.012 : 0.022);
    };
    const curled: V3[] = [[0, -0.125, 0], [0.028, -0.172, 0], [0.078, -0.165, 0], [0.085, -0.118, 0]];
    const Z = [0.05, 0, -0.049];
    if (grip === 'rest') {
      Z.forEach((z, i) => finger(z, [[0, -0.13, 0], [0.012, -0.185, z * 0.06], [0.04, -0.226 - (i === 1 ? 0.01 : 0), z * 0.04]]));
      finger(0, [[0.008, -0.055, 0.052], [0.026, -0.105, 0.096], [0.042, -0.15, 0.104]], 0.034);
    } else if (grip === 'open') {
      Z.forEach((z, i) => finger(z, [[0, -0.13, 0], [-0.003, -0.19, z * 0.42], [-0.002, -0.245 - (i === 1 ? 0.014 : 0), z * 0.78]], 0.0335));
      finger(0, [[0.004, -0.05, 0.05], [0.01, -0.085, 0.112], [0.008, -0.13, 0.15]], 0.0345);
    } else {
      Z.forEach((z, i) => finger(z, grip === 'point' && i === 0 ? [[0, -0.13, 0], [0, -0.2, 0.004], [0, -0.268, 0.004]] : curled, 0.034));
      finger(0, [[0.01, -0.055, 0.052], [0.062, -0.09, 0.088], [0.105, -0.12, 0.052]], 0.034);
    }
    return c.skin();
  });

export type ShoeId = 'sneaker' | 'boot' | 'smart' | 'paw' | 'moon';
/** A shoe without its sole: the ground is at y = 0, the toe points towards +z and the ankle is at z = 0. */
export const shoe = (kind: ShoeId): THREE.BufferGeometry =>
  once(`shoe-${kind}`, () => {
    const c = new Clay([-0.19, -0.03, -0.2], [0.19, 0.34, 0.32], 0.0135);
    const s = '#ffffff';
    // straight sides all the way down to the sole (an egg on a plate has air under its edges, and that shows when somebody jumps)
    const side = (y: number, z: number, rx: number, rz: number) =>
      c.shape([-rx, 0, z - rz], [rx, y, z + rz], s, 0.02, (px, py, pz) => Math.max((Math.hypot(px / rx, (pz - z) / rz) - 1) * Math.min(rx, rz), py - y, -py));
    if (kind === 'paw') {
      c.egg([0, 0.08, 0.05], [0.125, 0.085, 0.16], s);
      for (const [x, z] of [[-0.075, 0.17], [0, 0.2], [0.075, 0.17]]) c.egg([x, 0.062, z], [0.05, 0.055, 0.06], s, 0.03);
      c.limb([0, 0.1, -0.01], [0, 0.22, 0], 0.112, 0.115, s, 0.06);
    } else if (kind === 'moon') {
      c.egg([0, 0.1, 0.075], [0.118, 0.09, 0.175], s);
      c.egg([0, 0.1, -0.035], [0.112, 0.095, 0.11], s, 0.05);
      c.limb([0, 0.14, -0.01], [0, 0.27, 0], 0.115, 0.125, s, 0.04);
      side(0.1, 0.075, 0.114, 0.17);
      side(0.1, -0.035, 0.108, 0.106);
      c.warp((d, _x, y) => d + 0.006 * Math.cos(y * 88) * soft(0.13, 0.17, y));
    } else if (kind === 'smart') {
      c.egg([0, 0.066, 0.125], [0.083, 0.048, 0.128], s);
      c.egg([0, 0.084, -0.01], [0.078, 0.066, 0.115], s, 0.05);
      c.limb([0, 0.09, -0.02], [0, 0.18, -0.01], 0.078, 0.08, s, 0.04);
      side(0.066, 0.125, 0.081, 0.124);
      side(0.084, -0.01, 0.076, 0.111);
    } else {
      const high = kind === 'boot';
      c.egg([0, 0.078, 0.125], [0.094, 0.062, 0.104], s);
      c.egg([0, 0.09, 0.03], [0.086, 0.075, 0.125], s, 0.05);
      c.egg([0, 0.1, -0.05], [0.08, 0.085, 0.068], s, 0.04);
      c.limb([0, 0.13, 0.035], [0, 0.18, -0.005], 0.062, 0.075, s, 0.05);
      c.limb([0, 0.11, -0.02], [0, high ? 0.29 : 0.19, -0.005], 0.082, high ? 0.112 : 0.088, s, 0.045);
      side(0.078, 0.125, 0.091, 0.1);
      side(0.09, 0.03, 0.083, 0.12);
      side(0.1, -0.05, 0.077, 0.064);
    }
    // flat underneath
    c.warp((d, _x, y) => Math.max(d, 0.02 - y));
    return c.skin();
  });

/** The sole under a shoe, `grow` bigger than the shoe all the way round, from the ground up. */
export const sole = (grow: number, high: number, long = 1): THREE.BufferGeometry => {
  const s = new THREE.Shape();
  const [w, t, b] = [0.09 + grow, 0.228 * long + grow, -0.118 - grow];
  s.moveTo(0, t);
  s.bezierCurveTo(w * 0.85, t, w * 1.12, t - 0.075, w, 0.08);
  s.bezierCurveTo(w * 0.92, 0.03, w * 0.86, 0.0, w * 0.88, -0.05);
  s.bezierCurveTo(w * 0.88, b - 0.004, w * 0.4, b, 0, b);
  s.bezierCurveTo(-w * 0.4, b, -w * 0.88, b - 0.004, -w * 0.88, -0.05);
  s.bezierCurveTo(-w * 0.86, 0.0, -w * 0.92, 0.03, -w, 0.08);
  s.bezierCurveTo(-w * 1.12, t - 0.075, -w * 0.85, t, 0, t);
  const p = s.getPoints(7).slice(0, -1).map((q): [number, number] => [q.x, q.y]);
  return slab(p, high, Math.min(0.012, high * 0.4));
};
