import * as THREE from 'three';
import { wind } from '../../engine/gfx/surface.ts';
import { ball, type V3 } from '../../figures/shapes.ts';
import type { Placement, Rng } from '../kit.ts';
import { stuff, thin } from './hav-sea.ts';
import { Build, type Ctx, type Mats } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What grows on the island: palms whose leaves are made of many thin leaflets
//  and nod in the wind, stiff grass on the dunes, and bushes with big leaves
//  and red flowers. Everything thin lights up when the sun is behind it.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const dyes = new Map<string, THREE.Color>();
/** A colour by its name. Paint asks for the same few tens of thousands of times, so each is only read once; it belongs to everybody: don't change it. */
export function dye(name: string): THREE.Color {
  let c = dyes.get(name);
  if (!c) dyes.set(name, (c = new THREE.Color(name)));
  return c;
}
/** The same as a colour of your own. */
const C = (c: string) => dye(c).clone();
const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;

// ───────────────────────────── a loom for ribbons ─────────────────────────────

const along = V();
const nn = V();

/** Leaves, straw and cloth: ribbons put together corner by corner, each with its own colour. */
export class Loom {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];

  corner(p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color): void {
    this.pos.push(p.x, p.y, p.z);
    this.nor.push(n.x, n.y, n.z);
    this.col.push(c.r, c.g, c.b);
  }

  /** A ribbon along `mid`, `half` as wide to each side in the direction `across`; it faces across × forwards. */
  ribbon(mid: THREE.Vector3[], half: number[], across: THREE.Vector3 | THREE.Vector3[], cols: THREE.Color[], round = 0): void {
    const n = mid.length;
    const L: THREE.Vector3[] = [];
    const R: THREE.Vector3[] = [];
    const nl: THREE.Vector3[] = [];
    const nr: THREE.Vector3[] = [];
    for (let i = 0; i < n; i++) {
      const a = Array.isArray(across) ? across[i] : across;
      along.copy(mid[Math.min(n - 1, i + 1)]).sub(mid[Math.max(0, i - 1)]);
      nn.crossVectors(a, along).normalize();
      L.push(mid[i].clone().addScaledVector(a, -half[i]));
      R.push(mid[i].clone().addScaledVector(a, half[i]));
      // `round`: the edges lean away from each other, as if the ribbon were bent
      nl.push(nn.clone().addScaledVector(a, -round).normalize());
      nr.push(nn.clone().addScaledVector(a, round).normalize());
    }
    for (let i = 0; i < n - 1; i++) {
      const [c0, c1] = [cols[Math.min(i, cols.length - 1)], cols[Math.min(i + 1, cols.length - 1)]];
      this.corner(L[i], nl[i], c0);
      this.corner(R[i], nr[i], c0);
      this.corner(R[i + 1], nr[i + 1], c1);
      if (half[i + 1] < 1e-4) continue;
      this.corner(L[i], nl[i], c0);
      this.corner(R[i + 1], nr[i + 1], c1);
      this.corner(L[i + 1], nl[i + 1], c1);
    }
  }

  /**
   * A bent sheet (cloth, a hull, a leaf): `at` puts the point (u, v) (0–1) somewhere, `paint` colours it.
   * It faces along-u × along-v. `crisp`: each little square has one colour, so stripes get sharp edges.
   */
  sheet(nu: number, nv: number, at: (u: number, v: number, out: THREE.Vector3) => void, paint: (u: number, v: number, out: THREE.Color) => void, crisp = false, flip = false): void {
    const P: THREE.Vector3[] = [];
    const N: THREE.Vector3[] = [];
    const K: THREE.Color[] = [];
    const e = 2e-3;
    const [a, b, c, d] = [V(), V(), V(), V()];
    for (let j = 0; j <= nv; j++) {
      for (let i = 0; i <= nu; i++) {
        const [u, v] = [i / nu, j / nv];
        const p = V();
        at(u, v, p);
        at(Math.min(1, u + e), v, a);
        at(Math.max(0, u - e), v, b);
        at(u, Math.min(1, v + e), c);
        at(u, Math.max(0, v - e), d);
        const n = V().crossVectors(a.sub(b), c.sub(d));
        if (n.lengthSq() < 1e-16) {
          // the sheet runs together in a point here: look a little further in
          const v1 = Math.min(0.98, Math.max(0.02, v));
          at(Math.min(1, u + 0.02), v1, a);
          at(Math.max(0, u - 0.02), v1, b);
          at(u, Math.min(1, v1 + 0.02), c);
          at(u, Math.max(0, v1 - 0.02), d);
          n.crossVectors(a.sub(b), c.sub(d));
          if (n.lengthSq() < 1e-16) n.set(0, 1, 0);
        }
        n.normalize();
        if (flip) n.negate();
        P.push(p);
        N.push(n);
        const k = C('#fff');
        if (!crisp) paint(u, v, k);
        K.push(k);
      }
    }
    const one = C('#fff');
    const put = (i: number) => this.corner(P[i], N[i], crisp ? one : K[i]);
    for (let j = 0; j < nv; j++) {
      for (let i = 0; i < nu; i++) {
        const q = j * (nu + 1) + i;
        if (crisp) paint((i + 0.5) / nu, (j + 0.5) / nv, one);
        const [p0, p1, p2, p3] = flip ? [q, q + nu + 1, q + nu + 2, q + 1] : [q, q + 1, q + nu + 2, q + nu + 1];
        put(p0);
        put(p1);
        put(p2);
        put(p0);
        put(p2);
        put(p3);
      }
    }
  }

  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    return g;
  }
}

/**
 * A plank: a box whose edges are cut off, and lit as if they were round. (Rounded boxes make
 * hair-thin triangles along a long plank, and those burst into dots of light from far away.)
 */
export function box(w: number, h: number, d: number, r = 0.05): THREE.BufferGeometry {
  const half = [w / 2, h / 2, d / 2];
  const k = Math.min(r, ...half.map((v) => v * 0.98));
  const pos: number[] = [];
  const nor: number[] = [];
  /** The corner with the signs `s`, as it is on the side that looks along `axis`. */
  const at = (s: number[], axis: number) => ({ p: V(...(s.map((v, i) => v * (i === axis ? half[i] : half[i] - k)) as V3)), n: V(...(s.map((v, i) => (i === axis ? v : 0)) as V3)) });
  type Corner = ReturnType<typeof at>;
  const tri = (a: Corner, b: Corner, c: Corner) => {
    const out = b.p.clone().sub(a.p).cross(c.p.clone().sub(a.p)).dot(a.n.clone().add(b.n).add(c.n)) > 0;
    for (const v of out ? [a, b, c] : [a, c, b]) {
      pos.push(v.p.x, v.p.y, v.p.z);
      nor.push(v.n.x, v.n.y, v.n.z);
    }
  };
  const four = (a: Corner, b: Corner, c: Corner, e: Corner) => (tri(a, b, c), tri(a, c, e));
  for (const x of [-1, 1]) {
    for (const y of [-1, 1]) {
      for (const axis of [0, 1, 2]) {
        const [i, j] = [(axis + 1) % 3, (axis + 2) % 3];
        const s = (a: number, b: number, c: number) => {
          const o = [0, 0, 0];
          [o[axis], o[i], o[j]] = [a, b, c];
          return o;
        };
        // the sides (each comes by once), and the twelve edges
        if (y > 0) four(at(s(x, -1, -1), axis), at(s(x, 1, -1), axis), at(s(x, 1, 1), axis), at(s(x, -1, 1), axis));
        four(at(s(-1, x, y), i), at(s(1, x, y), i), at(s(1, x, y), j), at(s(-1, x, y), j));
      }
      for (const z of [-1, 1]) tri(at([x, y, z], 0), at([x, y, z], 1), at([x, y, z], 2));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/** Take the hard edges off a shape made of loose triangles. `keep` = how much of them stays (0 = as smooth as a pebble). */
export function soften(g: THREE.BufferGeometry, keep = 0.2): THREE.BufferGeometry {
  g.computeVertexNormals();
  const [p, n] = [g.attributes.position, g.attributes.normal];
  const sum = new Map<number, THREE.Vector3>();
  // corners in the same place (to half a millimetre) get the same number
  const cell = (v: number) => Math.round(v * 2e3) + 65536;
  const key = (i: number) => (cell(p.getX(i)) * 131072 + cell(p.getY(i))) * 131072 + cell(p.getZ(i));
  const v = V();
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const at = sum.get(k);
    v.fromBufferAttribute(n, i);
    if (at) at.add(v);
    else sum.set(k, v.clone());
  }
  for (const s of sum.values()) s.normalize();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(n, i).multiplyScalar(keep).add(sum.get(key(i))!).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** Add a piece that already has its own colours. */
export function own(b: Build, mat: THREE.Material, geo: THREE.BufferGeometry, pos?: V3, rot?: V3, scale?: V3 | number): void {
  const g = geo.index ? geo.toNonIndexed() : geo;
  const c = g.attributes.color;
  let i = 0;
  b.add(mat, g, (_x, _y, _z, out) => void out.setRGB(c.getX(i), c.getY(i), c.getZ(i++)), pos, rot, scale);
}

// ───────────────────────────── wind ─────────────────────────────

/** Who is moving? */
const KINDS = { frond: 0, grass: 1, bush: 2, gull: 3, flag: 4 } as const;

/**
 * Thin things that move by themselves: leaves nod, grass leans, gulls beat their wings, flags fly.
 * They all share one shader (a number says who's who), so it's only compiled once. For instanced
 * meshes with a colour per copy.
 */
export function windy(mats: Mats, sun: THREE.Vector3, kind: keyof typeof KINDS, light: string, through: number, roughness: number, rimK = 0.08): THREE.MeshStandardMaterial {
  const m = thin(mats, sun, light, through, { rimK }, { roughness });
  const inner = m.onBeforeCompile;
  const uKind = { value: KINDS[kind] };
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r);
    s.uniforms.uWind = wind.uWind;
    s.uniforms.uKind = uKind;
    s.vertexShader = s.vertexShader
      .replace('void main() {', `${/uniform vec4 uWind/.test(s.vertexShader) ? '' : 'uniform vec4 uWind;'} uniform float uKind;\nvoid main() {`)
      .replace(
        '#include <beginnormal_vertex>',
        /* glsl */ `#include <beginnormal_vertex>
        float t = uWind.x;
        vec3 hub = (modelMatrix * instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        float ph = dot(hub, vec3(0.61, 0.37, 0.53)) + instanceMatrix[0].x * 2.1 + instanceMatrix[0].z * 1.7;
        float fly = position.x * 6.5 - t * 6.0 + ph + position.y * 0.9;
        if (uKind > 3.5) objectNormal = normalize(vec3(-(cos(fly) * 0.52 * position.x + sin(fly) * 0.08), 0.0, 1.0));`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        if (uKind < 0.5) {
          // a palm leaf: the further out, the more; and the leaflets flutter
          float q = position.x * position.x * 0.047;
          transformed.y += q * (sin(t * 1.7 + ph) * 0.22 + sin(t * 3.1 + ph * 1.7 - position.x * 0.6) * 0.08);
          transformed.z += q * (sin(t * 1.15 + ph * 1.3) * 0.2 + sin(t * 2.7 + ph - position.x) * 0.06);
          transformed.y += sin(t * 5.2 + position.x * 2.6 + ph) * abs(position.z) * 0.035;
        } else if (uKind < 1.5) {
          float q = position.y * position.y;
          transformed.x += q * (sin(t * 1.8 + ph + hub.x * 0.35) * 0.16 + 0.1);
          transformed.z += q * sin(t * 1.3 + ph * 1.4) * 0.09;
        } else if (uKind < 2.5) {
          float q = length(position.xz) * 0.5;
          transformed.y += q * sin(t * 1.6 + ph + position.x * 1.3) * 0.07;
          transformed.x += q * sin(t * 1.1 + ph * 1.3 + position.z) * 0.06;
        } else if (uKind < 3.5) {
          // a gull: mostly it glides, now and then it beats its wings; the tips come after
          float w = abs(position.z);
          float me = float(gl_InstanceID) * 2.4;
          float beat = smoothstep(-0.15, 0.55, sin(t * 0.55 + me));
          float f = sin(t * 8.5 + me - w * 1.1) * beat;
          transformed.y += w * (0.2 + f * 0.62) - w * w * (0.13 + f * 0.1) + sin(t * 8.5 + me + 1.6) * beat * 0.05;
        } else {
          transformed.z += sin(fly) * 0.08 * position.x;
          transformed.y -= position.x * position.x * 0.07;
        }`,
      );
  };
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|windy`;
  return m;
}

/** An instanced mesh of something windy. */
export function flock(geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Matrix4[], tone?: (c: THREE.Color, i: number) => void): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, Math.max(1, at.length));
  im.count = at.length;
  const c = new THREE.Color();
  at.forEach((m, i) => {
    im.setMatrixAt(i, m);
    c.setRGB(1, 1, 1);
    tone?.(c, i);
    im.setColorAt(i, c);
  });
  im.computeBoundingSphere();
  return im;
}

// ───────────────────────────── palms ─────────────────────────────

/** The rings of a trunk grew on top of each other: each is a little wider at its upper edge. */
function trunk(line: THREE.Curve<THREE.Vector3>, r0: number, r1: number, steps: number, sides: number, rng: Rng): THREE.BufferGeometry {
  const f = line.computeFrenetFrames(steps, false);
  const loom = new Loom();
  const p = [V(), V()];
  const thick = (t: number) => r1 + (r0 - r1) * Math.pow(1 - t, 1.5) + r0 * 0.75 * Math.pow(Math.max(0, 1 - t * 7), 2);
  const bark = ['#8f6a50', '#a37a5a', '#b88f6c', '#7d5b46'].map(C);
  const moss = C('#6f7a48');
  const pt = (i: number, j: number, r: number, k: number) => {
    const a = (j / sides) * Math.PI * 2;
    const [n, b] = [f.normals[i], f.binormals[i]];
    const wob = 1 + Math.sin(a * 3 + i * 1.7) * 0.03;
    return p[k].clone().addScaledVector(n, Math.cos(a) * r * wob).addScaledVector(b, Math.sin(a) * r * wob);
  };
  for (let i = 0; i < steps; i++) {
    const [t0, t1] = [i / steps, (i + 1) / steps];
    line.getPointAt(t0, p[0]);
    line.getPointAt(t1, p[1]);
    const ra = thick(t0) * 0.93;
    const rb = thick(t1) * 1.1;
    const c = bark[rng.int(0, 3)].clone().lerp(moss, 0.5 * smooth(1 - t0, 0.72, 1) * rng.next());
    const lo = c.clone().multiplyScalar(0.55);
    const hi = c.clone().multiplyScalar(1.12);
    for (let j = 0; j < sides; j++) {
      const [a0, a1] = [pt(i, j, ra, 0), pt(i, j + 1, ra, 0)];
      const [b0, b1] = [pt(i + 1, j, rb, 1), pt(i + 1, j + 1, rb, 1)];
      const n0 = a0.clone().sub(p[0]).normalize();
      const n1 = a1.clone().sub(p[0]).normalize();
      loom.corner(a0, n0, lo);
      loom.corner(a1, n1, lo);
      loom.corner(b1, n1, hi);
      loom.corner(a0, n0, lo);
      loom.corner(b1, n1, hi);
      loom.corner(b0, n0, hi);
      // the ledge on top
      const up = f.tangents[i + 1];
      const [c0, c1] = [p[1].clone().lerp(b0, 0.8), p[1].clone().lerp(b1, 0.8)];
      loom.corner(b0, up, hi);
      loom.corner(b1, up, hi);
      loom.corner(c1, up, lo);
      loom.corner(b0, up, hi);
      loom.corner(c1, up, lo);
      loom.corner(c0, up, lo);
    }
  }
  return loom.done();
}

/** One palm leaf, 4.6 long, growing out along +x: a bent stalk with thin leaflets that hang from it. */
function frond(rng: Rng, pairs: number, bend: number, old: number): THREE.BufferGeometry {
  const loom = new Loom();
  const LEN = 4.6;
  const N = 24;
  const line: THREE.Vector3[] = [V()];
  const dirs: THREE.Vector3[] = [];
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = 0.62 - bend * Math.pow(t, 1.25);
    dirs.push(V(Math.cos(a), Math.sin(a), Math.sin(t * 2.2) * 0.07).normalize());
    if (i < N) line.push(line[i].clone().addScaledVector(dirs[i], LEN / N));
  }
  const at = (t: number, from: THREE.Vector3[]) => {
    const f = Math.min(N - 1e-3, t * N);
    const i = Math.floor(f);
    return from[i].clone().lerp(from[i + 1], f - i);
  };
  // the stalk: two ribbons back to back, thick at the root
  const stalk = [C('#8a7a3a'), C('#a5a548'), C('#9fb84a')];
  const mids = [0, 0.12, 0.3, 0.5, 0.7, 0.88, 1].map((t) => at(t, line));
  const wide = [0.13, 0.085, 0.062, 0.05, 0.036, 0.022, 0.008];
  loom.ribbon(mids, wide, V(0, 0, 1), stalk, 0.8);
  loom.ribbon(mids.map((m) => m.clone().add(V(0, -0.05, 0))), wide, V(0, 0, -1), stalk, 0.8);

  const deep = C('#1d6338');
  const green = C('#3f9440');
  const lime = C('#a9c94a');
  const dry = C('#c79a4c');
  const S = V(0, 0, 1);
  for (let i = 0; i < pairs; i++) {
    const t = 0.1 + 0.885 * Math.pow(i / (pairs - 1), 0.92);
    for (const s of [1, -1]) {
      if (rng.chance(0.035)) continue;
      const T = at(t, dirs).normalize();
      const N0 = V().crossVectors(S, T).normalize(); // up, out of the leaf
      const phi = mix(1.18, 0.42, t) + rng.range(-0.09, 0.09);
      const D = T.clone().multiplyScalar(Math.cos(phi)).addScaledVector(S, Math.sin(phi) * s);
      const len = LEN * 0.36 * Math.pow(Math.sin(Math.PI * (0.1 + t * 0.84)), 0.6) * rng.range(0.88, 1.08);
      const droop = rng.range(0.42, 0.72) * (1 + old * 0.5);
      const root = at(t, line);
      const W = T.clone().addScaledVector(D, -T.dot(D)).normalize();
      const pts = [0, 0.3, 0.66, 1].map((k) => root.clone().addScaledVector(D, len * k).addScaledVector(N0, len * 0.34 * k * (1 - k * 0.6)).add(V(0, -len * droop * k * k, 0)));
      const w = LEN * 0.0145 * rng.range(0.85, 1.15) * mix(1.15, 0.7, t);
      const base = deep.clone().lerp(green, rng.range(0.15, 0.75));
      const tip = base.clone().lerp(rng.chance(0.12 + old * 0.5) ? dry : lime, rng.range(0.4, 0.75));
      // ribbons face up on both sides of the stalk
      const across = s > 0 ? W.clone().negate() : W;
      loom.ribbon(pts, [w * 0.7, w * 1.1, w * 0.72, 0], across, [base, base.clone().lerp(tip, 0.3), base.clone().lerp(tip, 0.7), tip], 0.35);
    }
  }
  return loom.done();
}

/** How one palm grows. */
export interface Palm {
  x: number;
  y: number;
  z: number;
  /** How high the crown is, and how far it leans out (in x and z). */
  high: number;
  lean: [number, number];
  /** The size of the crown (1 = leaves of 4.6 units). */
  size?: number;
  /** Leaves. */
  leaves?: number;
}

/** All the palms of a world: their leaves are one instanced mesh per kind of leaf. */
export class Palms {
  /** Where the crowns are (for a string of lights, a gull, a star). */
  readonly crowns: THREE.Vector3[] = [];
  private readonly young: THREE.Matrix4[] = [];
  private readonly olden: THREE.Matrix4[] = [];
  private readonly mat: THREE.MeshStandardMaterial;

  constructor(
    private readonly mats: Mats,
    sun: THREE.Vector3,
    private readonly rng: Rng,
    /** Pairs of leaflets on a leaf. */
    private readonly pairs = 30,
  ) {
    this.mat = windy(mats, sun, 'frond', '#ffb45a', 1.15, 0.5, 0.1);
  }

  /** The line of a trunk: it starts out leaning and rights itself towards the light. */
  static line(p: Palm): THREE.CatmullRomCurve3 {
    const { x, y, z, high: h, lean: [dx, dz] } = p;
    return new THREE.CatmullRomCurve3([
      V(x, y - 0.5, z),
      V(x + dx * 0.12, y + h * 0.12, z + dz * 0.12),
      V(x + dx * 0.44, y + h * 0.38, z + dz * 0.44),
      V(x + dx * 0.78, y + h * 0.7, z + dz * 0.78),
      V(x + dx, y + h, z + dz),
    ]);
  }

  /** Leaves around a crown; `to` puts a whole palm somewhere else. */
  private crown(at: THREE.Vector3, axis: THREE.Vector3, size: number, leaves: number, turn: number, to?: THREE.Matrix4): void {
    const { rng } = this;
    const lean = new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), axis);
    lean.slerp(new THREE.Quaternion(), 0.45);
    const qy = new THREE.Quaternion();
    const qz = new THREE.Quaternion();
    for (let i = 0; i < leaves; i++) {
      const k = i / (leaves - 1);
      const a = turn + i * 2.39996 + rng.range(-0.14, 0.14);
      // from the young ones in the middle to the old ones that hang down
      const tilt = mix(0.72, -0.86, Math.pow(k, 0.9)) + rng.range(-0.09, 0.09);
      const s = size * mix(0.78, 1.05, smooth(k, 0, 0.45)) * rng.range(0.92, 1.08);
      qy.setFromAxisAngle(V(0, 1, 0), a);
      qz.setFromAxisAngle(V(0, 0, 1), tilt);
      const m = new THREE.Matrix4().compose(at, lean.clone().multiply(qy).multiply(qz), V(s, s, s * rng.range(0.92, 1.06)));
      if (to) m.premultiply(to);
      (k > 0.62 ? this.olden : this.young).push(m);
    }
  }

  /** Nuts and the shaggy knot the leaves grow out of. */
  private heart(b: Build, at: THREE.Vector3, size: number, nuts: number): void {
    const { rng, mats } = this;
    const fine = this.pairs > 20;
    b.add(stuff(mats).bark, ball(0.42 * size, fine ? 12 : 8, fine ? 8 : 5), '#8d6a44', [at.x, at.y - 0.05, at.z], [0, 0, 0], [1, 1.15, 1]);
    for (let i = 0; i < nuts; i++) {
      const a = (i / nuts) * Math.PI * 2 + rng.range(0, 1);
      const r = 0.46 * size;
      b.add(stuff(mats).varnish, ball(0.3 * size * rng.range(0.9, 1.15), fine ? 14 : 7, fine ? 10 : 5), rng.pick(['#6d4527', '#7f5a2c', '#8b8a38']), [at.x + Math.cos(a) * r, at.y - (0.32 + rng.range(0, 0.2)) * size, at.z + Math.sin(a) * r], [0, 0, 0], [1, 1.14, 1]);
    }
  }

  /** One palm of its own. */
  add(b: Build, p: Palm): THREE.Vector3 {
    const { rng, mats } = this;
    const size = p.size ?? 1;
    const line = Palms.line(p);
    own(b, stuff(mats).bark, trunk(line, 0.4 * size, 0.24 * size, Math.round(p.high * 2.1), 10, rng));
    const top = line.getPoint(1);
    this.heart(b, top, size, rng.int(2, 4));
    this.crown(top, line.getTangent(1), size, p.leaves ?? 14, rng.range(0, 6));
    this.crowns.push(top);
    return top;
  }

  /** A few shapes in many places. */
  spread(places: Placement[], shapes: number, leaves: number): THREE.Group {
    const { rng, mats } = this;
    const out = new THREE.Group();
    for (let k = 0; k < shapes; k++) {
      const mine = places.filter((_, i) => i % shapes === k);
      if (!mine.length) continue;
      const p: Palm = { x: 0, y: 0, z: 0, high: [8.5, 10.4, 7][k % 3], lean: [[2.6, 0], [1.2, 0.5], [3.4, -0.6]][k % 3] as [number, number] };
      const line = Palms.line(p);
      const one = new Build();
      own(one, stuff(mats).bark, trunk(line, 0.42, 0.25, 11, 6, rng));
      const top = line.getPoint(1);
      this.heart(one, top, 1, 3);
      out.add(one.many(mine, rng));
      for (const pl of mine) {
        const to = new THREE.Matrix4().compose(V(pl.x, pl.y, pl.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), pl.rot), V(pl.scale, pl.scale, pl.scale));
        this.crown(top, line.getTangent(1), 1.05, leaves, rng.range(0, 6), to);
        this.crowns.push(top.clone().applyMatrix4(to));
      }
    }
    return out;
  }

  /** The leaves themselves, when all palms are there. */
  finish(ctx: Ctx): void {
    for (const [list, bend, old] of [[this.young, 1.45, 0], [this.olden, 1.95, 1]] as const) {
      if (!list.length) continue;
      const { rng } = this;
      const leaves = flock(frond(rng, this.pairs, bend, old), this.mat, list, (c) => {
        const v = rng.range(0.82, 1.12);
        c.setRGB(v * rng.range(0.95, 1.1), v, v * 0.95);
      });
      // (on the island the shadow of the young leaves is enough)
      if (old && !ctx.stage) leaves.userData.noCast = true;
      ctx.add(leaves);
    }
  }
}

// ───────────────────────────── grass, bushes, flowers ─────────────────────────────

/** How grass looks: pale and stiff on the dunes, or (`lush`) green and thick further in. */
export interface GrassLook {
  tall?: number;
  blades?: number;
  lush?: boolean;
}

/** A tuft of grass. */
export function tuft(rng: Rng, { tall = 1.3, blades = 16, lush = false }: GrassLook = {}): THREE.BufferGeometry {
  const loom = new Loom();
  for (let i = 0; i < blades; i++) {
    const a = rng.range(0, Math.PI * 2);
    const h = tall * rng.range(0.55, 1.1);
    const out = rng.range(0.15, 0.62) * tall;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const r = rng.range(0, lush ? 0.7 : 0.3);
    const mid = [0, 0.4, 0.75, 1].map((k) => V(c * (r + out * k * k), h * (k - 0.22 * k * k * k), s * (r + out * k * k)));
    const base = lush ? C('#2d6a2c').lerp(dye('#5f9c36'), rng.next()) : C('#6f7f45').lerp(dye('#a89a55'), rng.next());
    const tip = C(lush ? '#c2dc60' : '#f0dc9c');
    const w = lush ? 1.7 : 1;
    loom.ribbon(mid, [0.026 * w, 0.024 * w, 0.015 * w, 0], V(-s, 0, c), [base.clone().multiplyScalar(0.6), base, base.clone().lerp(tip, 0.5), tip], 0.4);
  }
  return loom.done();
}

/** Grass in many places. */
export function grass(mats: Mats, sun: THREE.Vector3, places: Placement[], rng: Rng, look: GrassLook = {}): THREE.InstancedMesh {
  const qt = new THREE.Quaternion();
  const at = places.map((p) => new THREE.Matrix4().compose(V(p.x, p.y - 0.05, p.z), qt.setFromAxisAngle(V(0, 1, 0), p.rot), V(p.scale, p.scale * rng.range(0.85, 1.2), p.scale)));
  return flock(tuft(rng, look), windy(mats, sun, 'grass', '#ffb45a', 0.9, 0.8, 0.05), at, (c) => void c.setScalar(rng.range(0.8, 1.15)));
}

/** A bush of big, glossy leaves, about 2 units high; its flowers are a second piece. */
export function bush(rng: Rng, leaves = 26): { leaves: THREE.BufferGeometry; flowers: THREE.BufferGeometry } {
  const loom = new Loom();
  const deep = C('#0f4a3a');
  const green = C('#2c8a48');
  const steps = [0, 0.16, 0.36, 0.58, 0.8, 1];
  const wide = [0.025, 0.04, 0.3, 0.36, 0.23, 0];
  const tips: THREE.Vector3[] = [];
  for (let i = 0; i < leaves; i++) {
    const a = i * 2.39996 + rng.range(-0.2, 0.2);
    const k = i / (leaves - 1);
    // the outer ones lie low, the inner ones stand up
    const lift = mix(0.28, 1.36, Math.pow(k, 0.8));
    const long = rng.range(1.35, 1.8) * mix(1.02, 0.95, k);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    const side = V(-s, 0, c);
    const mid = steps.map((q) => {
      const bend = lift - q * q * 1.15;
      const out = 0.06 + long * q * Math.cos((lift + bend) / 2);
      return V(c * out, 0.05 + long * q * Math.sin((lift + bend) / 2) * 1.1, s * out);
    });
    tips.push(mid[3]);
    const tone = deep.clone().lerp(green, rng.next() * 0.6 + k * 0.4);
    const cols = steps.map((q) => tone.clone().lerp(dye('#9fcf5a'), q * 0.4));
    // two halves with a fold between them
    for (const h of [1, -1]) {
      const edge = mid.map((m, j) => m.clone().addScaledVector(side, wide[j] * 0.5 * h).add(V(0, wide[j] * 0.16, 0)));
      loom.ribbon(edge, wide.map((v) => v * 0.5), side.clone().add(V(0, 0.32 * h, 0)).normalize(), cols, 0);
    }
  }
  const bloom = new Loom();
  const reds = ['#ff2f55', '#ff6a3c', '#ff4f9a'].map(C);
  for (let i = 0; i < 7; i++) {
    const at = tips[Math.floor(leaves * 0.3) + i * 2].clone().multiplyScalar(1.02).add(V(0, 0.16, 0));
    const face = at.clone().setY(0.9).normalize();
    const u = V().crossVectors(V(0, 1, 0), face).normalize();
    const v = V().crossVectors(face, u);
    const red = rng.pick(reds);
    for (let p = 0; p < 5; p++) {
      const b = (p / 5) * Math.PI * 2;
      const d = u.clone().multiplyScalar(Math.cos(b)).addScaledVector(v, Math.sin(b));
      const w = V().crossVectors(d, face).negate();
      const mid = [0, 0.35, 0.75, 1].map((q) => at.clone().addScaledVector(d, q * 0.33).addScaledVector(face, 0.05 + q * 0.16 - q * q * 0.14));
      bloom.ribbon(mid, [0.03, 0.12, 0.16, 0.05], w, [red.clone().multiplyScalar(0.45), red, red, red.clone().lerp(dye('#ffffff'), 0.25)], 0.2);
    }
    bloom.ribbon([0, 1].map((q) => at.clone().addScaledVector(face, 0.05 + q * 0.3)), [0.03, 0.035], u, [C('#ffd24a')], 0.4);
    // its stalk
    bloom.ribbon([at.clone().multiplyScalar(0.4), at.clone().add(V(0, 0.04, 0))], [0.02, 0.02], u, [C('#2c7a40')], 0.4);
  }
  return { leaves: loom.done(), flowers: bloom.done() };
}

export function bushes(mats: Mats, sun: THREE.Vector3, places: Placement[], rng: Rng): THREE.Group {
  const out = new THREE.Group();
  if (!places.length) return out;
  const parts = bush(rng);
  const green = windy(mats, sun, 'bush', '#ffb45a', 0.75, 0.34, 0.12);
  const qt = new THREE.Quaternion();
  const at = places.map((p) => new THREE.Matrix4().compose(V(p.x, p.y - 0.08, p.z), qt.setFromAxisAngle(V(0, 1, 0), p.rot), V(p.scale, p.scale, p.scale)));
  out.add(flock(parts.leaves, green, at), flock(parts.flowers, green, at));
  return out;
}
