import * as THREE from 'three';
import { NOISE3 } from '../../engine/gfx/fur.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT FISH ARE MADE OF. A body is a row of slices from the nose (+x) to the
//  root of the tail (−x), with thin fins on it. It swims in the shader: a wave
//  runs along the spine from the neck to the tail, bigger and bigger, and in a
//  turn the whole spine curves. The same sums are done here for whatever isn't
//  part of the body and has to follow it (eyes, hats, jaws).
// ─────────────────────────────────────────────────────────────────────────────

/** One slice of a body: where it is, how far it reaches up and down from the middle line, and how wide it is to each side. */
export type Slice = [x: number, top: number, low: number, wide: number];

const lerp = THREE.MathUtils.lerp;
/** A soft curve through numbers (Catmull–Rom), t = 0–1. */
function curve(at: readonly number[], t: number): number {
  const f = THREE.MathUtils.clamp(t, 0, 1) * (at.length - 1);
  const i = Math.min(at.length - 2, Math.floor(f));
  const k = f - i;
  const [a, b, c, d] = [at[Math.max(0, i - 1)], at[i], at[i + 1], at[Math.min(at.length - 1, i + 2)]];
  return 0.5 * (2 * b + (c - a) * k + (2 * a - 5 * b + 4 * c - d) * k * k + (3 * b - a - 3 * c + d) * k * k * k);
}

/** The slices, as smooth as you like. */
export class Shape {
  private readonly cols: number[][];
  constructor(slices: readonly Slice[]) {
    this.cols = [0, 1, 2, 3].map((k) => slices.map((s) => s[k]));
  }
  /** t = 0 at the nose, 1 at the tail. */
  at(t: number): Slice {
    return this.cols.map((c) => curve(c, t)) as Slice;
  }
  /** The slice at a place along the body. */
  near(x: number): Slice {
    let [a, b] = [0, 1];
    for (let i = 0; i < 24; i++) {
      const m = (a + b) / 2;
      if (curve(this.cols[0], m) > x) a = m;
      else b = m;
    }
    return this.at((a + b) / 2);
  }
  /** A point on the skin: `a` goes round from the side (0) over the top (π/2) to the other side (π). */
  skin(x: number, a: number, out = 1): THREE.Vector3 {
    const [, top, low, wide] = this.near(x);
    const [c, s] = [Math.cos(a), Math.sin(a)];
    return new THREE.Vector3(x, round(s) * (s > 0 ? top : -low) * out, round(c) * wide * out);
  }
}
/** Neither an ellipse nor a box, but something in between. */
const round = (v: number): number => Math.sign(v) * Math.abs(v) ** 0.9;

/** A body: `rings` slices with `sides` corners each, closed at both ends. */
export function body(shape: Shape, rings: number, sides: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= rings; i++) {
    // (closer together at the nose, where it's roundest)
    const [x, top, low, wide] = shape.at((i / rings) ** 1.25);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      pos.push(x, round(s) * (s > 0 ? top : -low), round(c) * wide);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const [a, b] = [i * sides + j, i * sides + ((j + 1) % sides)];
      idx.push(a, a + sides, b, b, a + sides, b + sides);
    }
  }
  for (const [ring, dir] of [[0, 1], [rings, -1]] as const) {
    const c = pos.length / 3;
    const [x, top, low] = shape.at(ring / rings);
    pos.push(x, (top + low) / 2, 0);
    for (let j = 0; j < sides; j++) {
      const [a, b] = [ring * sides + j, ring * sides + ((j + 1) % sides)];
      if (dir > 0) idx.push(c, a, b);
      else idx.push(c, b, a);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export interface FinOpts {
  /** Where it grows, from its front end to its back end. */
  from: [number, number];
  to: [number, number];
  /** How far its edge is from its root, u = 0 (front) – 1 (back). */
  tall: (u: number) => number;
  /** Which way it points at the front and at the back. */
  lean: [[number, number], [number, number]];
  color: string;
  edge: string;
  /** Stiff rays that can be seen in it. */
  rays?: number;
  /** How far the rays stick out of the edge (0–1). */
  jag?: number;
  /** How loosely it hangs (0–1.5). */
  loose?: number;
}

/** A thin fin in the plane of the body (x, y). `loose` in the geometry says how much of it flutters. */
export function fin(o: FinOpts): THREE.BufferGeometry {
  const rays = o.rays ?? 9;
  const n = rays * 2;
  const m = 6;
  const pos: number[] = [];
  const col: number[] = [];
  const loose: number[] = [];
  const idx: number[] = [];
  const [inner, outer, c] = [new THREE.Color(o.color), new THREE.Color(o.edge), new THREE.Color()];
  for (let i = 0; i <= n; i++) {
    const u = i / n;
    const ray = i % 2 === 0;
    const tall = o.tall(u) * (ray ? 1 : 1 - (o.jag ?? 0.1));
    const dx = lerp(o.lean[0][0], o.lean[1][0], u);
    const dy = lerp(o.lean[0][1], o.lean[1][1], u);
    const l = Math.hypot(dx, dy) || 1;
    for (let j = 0; j <= m; j++) {
      const v = j / m;
      // (the rays bend backwards a little on their way out)
      pos.push(lerp(o.from[0], o.to[0], u) + (dx / l) * tall * v - v * v * tall * 0.12, lerp(o.from[1], o.to[1], u) + (dy / l) * tall * v, 0);
      c.copy(inner).lerp(outer, v ** 1.6).multiplyScalar(ray ? 1.12 : 0.86);
      col.push(c.r, c.g, c.b);
      loose.push(v * v * (o.loose ?? 1));
      if (i < n && j < m) {
        const a = i * (m + 1) + j;
        idx.push(a, a + m + 1, a + 1, a + 1, a + m + 1, a + m + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('loose', new THREE.Float32BufferAttribute(loose, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** For a body that shares its material with fins: one colour, or paint by place. */
export function paint(g: THREE.BufferGeometry, how: string | ((x: number, y: number, z: number, out: THREE.Color) => void)): THREE.BufferGeometry {
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    if (typeof how === 'string') c.set(how);
    else how(p.getX(i), p.getY(i), p.getZ(i), c);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (!g.attributes.loose) g.setAttribute('loose', new THREE.BufferAttribute(new Float32Array(p.count), 1));
  return g;
}

// ───────────────────────────── swimming ─────────────────────────────

const SPINE = /* glsl */ `
  uniform vec4 uSwim;   // where in the wave, how wide it swings, how many waves there are on the body, how much it curves
  uniform vec2 uSpine;  // where the neck is, and 1 / the length from there to the end of the tail
  uniform float uFlap;
  float spineAt(float x) {
    float k = (uSpine.x - x) * uSpine.y;
    float b = max(k, 0.0);
    return uSwim.y * (0.07 + 0.93 * pow(b, 1.6)) * sin(uSwim.x - uSwim.z * k) + uSwim.w * b * b;
  }
  float slopeAt(float x) { return (spineAt(x + 0.04) - spineAt(x - 0.04)) * 12.5; }
`;

/** How one fish moves its body. Shared by all the materials it's made of. */
export class Swim {
  readonly uniforms: { uSwim: THREE.IUniform<THREE.Vector4>; uSpine: THREE.IUniform<THREE.Vector2>; uFlap: THREE.IUniform<number> };
  /** Where the wave is (radians; it keeps on growing). */
  phase = Math.random() * 6;
  amp = 0;
  bend = 0;

  constructor(
    readonly neck: number,
    readonly tail: number,
    readonly waves = 3.4,
  ) {
    this.uniforms = {
      uSwim: { value: new THREE.Vector4(0, 0, waves, 0) },
      uSpine: { value: new THREE.Vector2(neck, 1 / (neck - tail)) },
      uFlap: { value: 0 },
    };
  }

  /** `beat` = strokes per second, `amp` = how far the tail swings, `bend` = how far it's turned to one side. */
  update(dt: number, beat: number, amp: number, bend: number): void {
    // (after an hour the number is still small: a sine of a million isn't smooth any more)
    this.phase = (this.phase + dt * beat * Math.PI * 2) % (Math.PI * 200);
    const k = 1 - Math.exp(-dt * 4);
    this.amp += (amp - this.amp) * k;
    this.bend += (bend - this.bend) * k;
    this.uniforms.uSwim.value.set(this.phase, this.amp, this.waves, this.bend);
    this.uniforms.uFlap.value = (this.uniforms.uFlap.value + dt * (2.2 + beat * 2)) % (Math.PI * 200);
  }

  private side(x: number): number {
    const k = (this.neck - x) / (this.neck - this.tail);
    const b = Math.max(k, 0);
    return this.amp * (0.07 + 0.93 * b ** 1.6) * Math.sin(this.phase - this.waves * k) + this.bend * b * b;
  }
  /** Something that sits at `p` on the body: where it is now, and how far it's turned (about y). */
  follow(p: THREE.Vector3, o: THREE.Object3D, turn = 0): void {
    const slope = (this.side(p.x + 0.04) - this.side(p.x - 0.04)) * 12.5;
    const l = Math.hypot(1, slope);
    o.position.set(p.x - (slope / l) * p.z, p.y, this.side(p.x) + p.z / l);
    o.rotation.y = turn - Math.atan(slope);
  }

  /** Let a material follow the spine. `skin`: glsl that paints `diffuseColor.rgb`, given `b` = the place on the body. */
  dress<T extends THREE.Material>(m: T, skin = '', key = ''): T {
    const before = m.onBeforeCompile;
    const named = m.customProgramCacheKey;
    m.onBeforeCompile = (s, r) => {
      before?.call(m, s, r);
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\nattribute float loose;\nvarying vec3 vBody;\n${SPINE}`)
        .replace(
          '#include <beginnormal_vertex>',
          `#include <beginnormal_vertex>
          { float sl = slopeAt(position.x); float l = inversesqrt(1.0 + sl * sl); vec3 n0 = objectNormal; objectNormal = vec3((n0.x - sl * n0.z) * l, n0.y, (n0.x * sl + n0.z) * l); }`,
        )
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            vBody = position;
            float sl = slopeAt(position.x); float l = inversesqrt(1.0 + sl * sl);
            transformed = vec3(position.x - sl * l * position.z, position.y, spineAt(position.x) + position.z * l);
            transformed.z += loose * 0.085 * sin(uFlap - position.x * 2.6 + position.y * 1.7);
          }`,
        );
      if (skin) {
        s.fragmentShader = s.fragmentShader
          .replace('#include <common>', `#include <common>\nvarying vec3 vBody;\n${s.fragmentShader.includes('float mNoise3(') ? '' : NOISE3}`)
          .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 b = vBody; ${skin} }`);
      }
    };
    const own = named.call(m);
    m.customProgramCacheKey = () => `swim|${key}|${own}`;
    return m;
  }

  private depth: THREE.MeshDepthMaterial | null = null;
  /** … and its shadow as well. */
  shade(mesh: THREE.Mesh): THREE.Mesh {
    mesh.customDepthMaterial = this.depth ??= this.dress(new THREE.MeshDepthMaterial());
    mesh.castShadow = mesh.receiveShadow = true;
    return mesh;
  }
  dispose(): void {
    this.depth?.dispose();
  }
}
