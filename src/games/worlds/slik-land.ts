import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import type { Ctx, Mats } from './kit.ts';
import { C, Outline, Stuff, after, drips, glazeCap, layer, more } from './slik-stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The lie of the land in Slikland. Everything stands on icing: mint, with
//  pools of pink and cream that somebody has poured over it. A river of
//  chocolate winds through. The court lies on top of a giant layer cake with
//  feathered icing; around it one step down, and behind it a valley.
// ─────────────────────────────────────────────────────────────────────────────

const { smoothstep, clamp, lerp } = THREE.MathUtils;

// ───────────────────────────── the icing ─────────────────────────────

/** Half the court's size: the feathered rings follow its edge. */
const COURT = [12.35, 6.65] as const;

/** Icing on the ground. `rings`: feathered rings around the court instead of poured pools. */
export function icing(mats: Mats, rings = false): THREE.MeshPhysicalMaterial {
  const m = mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.55, clearcoat: 0.6, clearcoatRoughness: 0.22 }), { world: true, rimK: 0.04, wrap: 0.02 });
  const c = (hex: string) => {
    const k = new THREE.Color(hex);
    return `vec3(${k.r.toFixed(3)}, ${k.g.toFixed(3)}, ${k.b.toFixed(3)})`;
  };
  // sprinkles that are only painted on (near the court there are real ones)
  const krymmel = /* glsl */ `
    vec4 sprinkles(vec2 p, float size) {
      vec2 g = p / size; vec2 id = floor(g); vec2 f = fract(g) - 0.5; float w = max(fwidth(g.x), fwidth(g.y));
      float h = mHash(id); float h2 = mHash(id + 17.3);
      f -= (vec2(h, h2) - 0.5) * 0.3;
      float a = h2 * 6.2832; vec2 u = vec2(cos(a), sin(a)); float t = clamp(dot(f, u), -0.17, 0.17);
      float d = length(f - u * t) - 0.085;
      vec3 k = h < 0.24 ? ${c(C.white)} : h < 0.42 ? ${c(C.lemon)} : h < 0.6 ? ${c(C.sky)} : h < 0.8 ? ${c(C.berry)} : ${c('#6fcf9f')};
      return vec4(k, smoothstep(w, -w, d) * step(0.42, mHash(id + 5.0)) * (1.0 - smoothstep(0.22, 0.6, w)));
    }`;
  const pools = /* glsl */ `
    float pour(vec2 p) {
      vec2 q = p + (vec2(mNoise(p * 0.09), mNoise(p * 0.09 + 7.0)) - 0.5) * 11.0;
      return mNoise(q * 0.05) * 0.66 + mNoise(q * 0.13 + 3.0) * 0.24 + mNoise(p * 0.42 + 9.0) * 0.1;
    }`;
  const court = /* glsl */ `
    // how far outside the court, and how far around it
    vec2 round2(vec2 p) {
      vec2 b = vec2(${(COURT[0] - 2).toFixed(2)}, ${(COURT[1] - 2).toFixed(2)});
      vec2 a = abs(p); vec2 q = a - b;
      float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - 2.0;
      float R = 6.0; float s;
      if (q.x < 0.0) s = a.x; else if (q.y < 0.0) s = b.x + R * 1.5708 + b.y - a.y; else s = b.x + R * atan(q.x, q.y);
      return vec2(d, s);
    }`;
  return more(m, `icing${rings}`, (s) => {
    s.fragmentShader = after(s.fragmentShader, 'common', `${MAT_NOISE}\n${krymmel}\n${rings ? court : pools}\nfloat iShine = 0.0;`);
    s.fragmentShader = after(
      s.fragmentShader,
      'color_fragment',
      rings
        ? /* glsl */ `{
          vec2 p = vSP.xz; float px = max(fwidth(p.x), fwidth(p.y));
          vec2 q = round2(p);
          // a stick has been pulled through the wet rings, out and in by turns
          float per = 3.3; float a = abs(fract(q.y / per) - 0.5) * per; float b = abs(fract(q.y / per + 0.5) - 0.5) * per;
          float d = q.x + (exp(-a * 2.6) - exp(-b * 2.6)) * 0.95 + (mNoise(p * 0.5) - 0.5) * 0.25;
          float k = d / 0.92; float n = floor(k); float f = abs(fract(k) - 0.5);
          float w = fwidth(k) + 0.02;
          float line = smoothstep(0.17 + w, 0.17 - w, f) * step(0.0, n) * step(n, 6.0) * (1.0 - smoothstep(0.5, 1.4, w));
          vec3 col = mod(n, 2.0) < 0.5 ? ${c('#fff3e2')} : ${c('#ee7fa4')};
          float big = mNoise(p * 0.13) * 0.6 + mNoise(p * 0.37 + 5.0) * 0.4;
          diffuseColor.rgb *= 0.9 + 0.2 * big;
          diffuseColor.rgb = mix(diffuseColor.rgb, col, line * 0.92);
          sH = line * 0.05 + big * 0.35;
          iShine = 0.55 + 0.45 * line;
        }`
        : /* glsl */ `{
          vec2 p = vSP.xz; float px = max(fwidth(p.x), fwidth(p.y));
          float v = pour(p); float e = 0.3;
          float g = max(length(vec2(pour(p + vec2(e, 0.0)) - v, pour(p + vec2(0.0, e)) - v)) / e, 0.012);
          float pink = (v - 0.565) / g; float cream = (0.4 - v) / g;
          // nothing is poured where the ground is chocolate
          float wet = smoothstep(0.3, 0.12, diffuseColor.g);
          pink -= wet * 30.0; cream -= wet * 30.0;
          float w = px * 0.7 + 0.02;
          float inP = smoothstep(-w, w, pink); float inC = smoothstep(-w, w, cream);
          float d = max(pink, cream);
          vec3 lit = diffuseColor.rgb / max(0.72, diffuseColor.g) ;
          float shade = clamp(diffuseColor.g / 0.62, 0.35, 1.12);
          float big = mNoise(p * 0.13) * 0.6 + mNoise(p * 0.37 + 5.0) * 0.4;
          diffuseColor.rgb *= 0.88 + 0.24 * big;
          // the light can't get in under the thick edge
          diffuseColor.rgb *= 1.0 - 0.42 * exp(-max(0.0, -d) * 1.9) * (1.0 - max(inP, inC)) * (1.0 - smoothstep(0.2, 1.4, px));
          diffuseColor.rgb = mix(diffuseColor.rgb, ${c('#f08fb0')} * shade * (0.92 + 0.16 * big), inP);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${c('#fbe8cf')} * shade, inC);
          vec4 k = sprinkles(p, 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, k.rgb * shade, k.a * smoothstep(0.7, 1.2, pink));
          float t = clamp(d / 1.1, 0.0, 1.0);
          sH = sqrt(1.0 - (1.0 - t) * (1.0 - t)) * 0.42 + big * 0.5 + k.a * 0.05 * inP;
          iShine = max(inP, inC * 0.7);
        }`,
    );
    s.fragmentShader = after(s.fragmentShader, 'normal_fragment_maps', '{ float px = max(fwidth(vSP.x), fwidth(vSP.z)); normal = sBump(-vViewPosition, normal, sH, 1.0 - smoothstep(0.12, 0.6, px)); }');
    s.fragmentShader = after(s.fragmentShader, 'roughnessmap_fragment', 'roughnessFactor = mix(0.62, 0.3, iShine);');
    s.fragmentShader = after(s.fragmentShader, 'lights_physical_fragment', 'material.clearcoat *= 0.25 + 0.75 * iShine;');
  });
}

// ───────────────────────────── the river ─────────────────────────────

/** A line through the land: x, z, how high the chocolate stands, half its width. */
export class River {
  private readonly n: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly y: Float32Array;
  readonly half: Float32Array;
  readonly len: number;

  constructor(points: [number, number, number, number][]) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    curve.arcLengthDivisions = 800;
    this.len = curve.getLength();
    this.n = Math.round(this.len / 0.9);
    const n1 = this.n + 1;
    this.x = new Float32Array(n1);
    this.z = new Float32Array(n1);
    this.y = new Float32Array(n1);
    this.half = new Float32Array(n1);
    for (let i = 0; i <= this.n; i++) {
      const t = curve.getUtoTmapping(i / this.n, 0);
      const p = curve.getPoint(t);
      const f = t * (points.length - 1);
      const k = Math.min(points.length - 2, Math.floor(f));
      this.x[i] = p.x;
      this.z[i] = p.z;
      const e = smoothstep(f - k, 0, 1);
      this.y[i] = lerp(points[k][2], points[k + 1][2], e);
      this.half[i] = lerp(points[k][3], points[k + 1][3], e) * (1 + 0.1 * Math.sin(i * 0.23) + 0.07 * Math.sin(i * 0.57 + 2));
    }
  }

  /** The nearest place on the river: how far its edge is (negative = in it), and how high it stands there. */
  near(x: number, z: number): { d: number; y: number } {
    let best = 1e9;
    let k = 0;
    for (let i = 0; i <= this.n; i += 3) {
      const d = (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
      if (d < best) {
        best = d;
        k = i;
      }
    }
    return { d: Math.sqrt(best) - this.half[k], y: this.y[k] };
  }

  /** A point at t (0–1) along it, `side` across it (−1 … 1 = from bank to bank). */
  at(t: number, side = 0): THREE.Vector3 {
    const i = clamp(Math.round(t * this.n), 1, this.n - 1);
    const dx = this.x[i + 1] - this.x[i - 1];
    const dz = this.z[i + 1] - this.z[i - 1];
    const l = Math.hypot(dx, dz) || 1;
    const o = side * this.half[i];
    return new THREE.Vector3(this.x[i] - (dz / l) * o, this.y[i], this.z[i] + (dx / l) * o);
  }

  ribbon(mat: THREE.Material): THREE.Mesh {
    const across = 8;
    const pos: number[] = [];
    const nor: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= this.n; i++)
      for (let j = 0; j <= across; j++) {
        const p = this.at(i / this.n, (j / across - 0.5) * 2.5);
        pos.push(p.x, p.y, p.z);
        nor.push(0, 1, 0);
        uv.push((j / across - 0.5) * 2.5 * this.half[i], (i / this.n) * this.len);
        if (i < this.n && j < across) {
          const a = i * (across + 1) + j;
          idx.push(a, a + 1, a + across + 2, a, a + across + 2, a + across + 1);
        }
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    const m = new THREE.Mesh(g, mat);
    m.userData.noCast = true;
    return m;
  }
}

// ───────────────────────────── around the court ─────────────────────────────

/** How far below the court the land around it lies. */
export const STEP = 1.9;

export const stageRiver = new River([
  [-74, 18, -2.7, 4],
  [-50, 0, -2.8, 3.8],
  [-33, -14, -2.9, 3.6],
  [-19, -24, -3.1, 3.4],
  [-4, -30, -3.4, 3.3],
  [9, -34, -3.8, 3.3],
  [19, -42, -4.8, 3.4],
  [19, -54, -6.0, 3.6],
  [6, -66, -7.2, 3.8],
  [-5, -80, -8.2, 4.2],
  [2, -98, -8.8, 4.8],
  [22, -116, -9.0, 5.4],
  [30, -140, -9.0, 6],
  [14, -170, -9.0, 7],
  [30, -230, -9.0, 9],
]);

/** The top of the cake the court lies on. */
export const topEdge = new Outline(
  [
    [-17.4, -7.2], [-14.6, -9.5], [-8, -9.3], [0, -9.7], [8, -9.35], [14.8, -9.6], [17.5, -7],
    [17.9, 0], [17.4, 8], [18.1, 17], [17.2, 27], [13, 31.5], [0, 32.4], [-13, 31.6], [-17.3, 27], [-18, 17], [-17.3, 8], [-18, 0],
  ],
  0.24,
);

const wave = (x: number, z: number) => Math.sin(x * 0.083 + 1.3) * Math.cos(z * 0.071 - 0.4) * 0.6 + Math.sin(x * 0.19 + z * 0.13) * 0.25 + Math.cos(x * 0.11 - z * 0.23) * 0.2;

/** The land around the court (without the cake it stands on). */
export function stageLand(x: number, z: number): number {
  // the valley in the middle falls away from the viewer; its sides rise
  let y = -STEP - 5.8 * smoothstep(-z, 20, 78);
  const side = Math.abs(x + 2) - 20;
  y += smoothstep(side, 0, 34) * (3.2 + 5 * smoothstep(-z, 20, 80)) * (1 - 0.5 * smoothstep(z, 0, 30));
  y += wave(x, z) * (0.35 + 1.4 * smoothstep(Math.hypot(x, z + 5), 26, 70));
  // hills all around at the end of the world
  const r = Math.hypot(x, z + 10);
  y += smoothstep(r, 130, 300) ** 2 * 46;
  // flat where the big things stand
  const near = smoothstep(r, 16, 26);
  y = lerp(-STEP, y, z > -13 ? near : smoothstep(-z, 17, 26));
  const s = stageRiver.near(x, z);
  const bank = smoothstep(s.d, 0.2, 11);
  y = lerp(s.y + 0.5, y, bank);
  return y - (1 - smoothstep(s.d, -1.3, 0.35)) * 1.5;
}

/** Final height of the ground on the stage: the cake, or the land. */
export const stageGround = (x: number, z: number): number => (Math.abs(x) < 17.2 && z > -9.2 && z < 31 ? 0 : topEdge.distance(x, z) < -0.2 ? 0 : stageLand(x, z));

/** Something that keeps the sun off the ground: where, how wide, how high, how dark. */
export interface Shade {
  x: number;
  z: number;
  r: number;
  h: number;
  k?: number;
}

/** The land as one fine mesh (the world's own is too coarse for river banks). Far things get their shadows painted on it. */
export function layStage(ctx: Ctx, shades: Shade[]): void {
  const stuff = Stuff.of(ctx);
  // the world's own ground isn't needed
  const old = ctx.root.getObjectByName('ground');
  if (old) old.visible = false;

  const n = 300;
  const far = (v: number) => Math.sign(v) * (0.23 * Math.abs(v) + 0.77 * v ** 4) * 330;
  const g = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const mint = new THREE.Color('#86d3b3');
  const pale = new THREE.Color('#b7ead3');
  const farC = new THREE.Color('#a9dfd6');
  const choc = new THREE.Color('#5b2f17');
  const c = new THREE.Color();
  const sx = stuff.sun.x / stuff.sun.y;
  const sz = stuff.sun.z / stuff.sun.y;
  for (let i = 0; i < p.count; i++) {
    const x = far(p.getX(i));
    const z = far(p.getZ(i)) - 14;
    const y = stageLand(x, z);
    p.setXYZ(i, x, y, z);
    c.copy(mint).lerp(pale, clamp(0.35 + wave(x * 0.7, z * 0.7) * 0.6, 0, 1)).lerp(farC, smoothstep(-z, 60, 170) * 0.8);
    // the bank is smeared with chocolate
    const s = stageRiver.near(x, z);
    c.lerp(choc, 1 - smoothstep(s.d + Math.sin(x * 1.7 + z * 1.3) * 0.18, 0.15, 0.75));
    // shadows of far things (near the court the shadows are real)
    let dark = 0;
    for (const q of shades) {
      const dx = x - q.x;
      const dz = z - q.z;
      if (Math.abs(dx) + Math.abs(dz) > q.r * 3 + q.h * 3) continue;
      // along the shadow: from the foot to where the top's shadow falls
      const lx = -sx * q.h;
      const lz = -sz * q.h;
      const t = clamp((dx * lx + dz * lz) / (lx * lx + lz * lz), 0, 1);
      const d = Math.hypot(dx - lx * t, dz - lz * t);
      dark = Math.max(dark, (1 - smoothstep(d, q.r * 0.75, q.r * 1.25 + 0.5 + t * 1.2)) * (0.5 - 0.12 * t) * (q.k ?? 1));
      dark = Math.max(dark, (1 - smoothstep(Math.hypot(dx, dz), q.r * 0.9, q.r * 1.35 + 0.4)) * 0.55 * (q.k ?? 1));
    }
    c.multiplyScalar(1 - dark);
    c.b *= 1 + dark * 0.35;
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  const land = new THREE.Mesh(g, icing(ctx.mats));
  land.name = 'land';
  land.userData.noCast = true;
  ctx.add(land);
  ctx.add(stageRiver.ribbon(stuff.flow(1, '#5a2c14')));
}

/** The cake under the court: sponge, cream and jam, and mint icing that has run down over the edge. */
export function cakeTop(ctx: Ctx, add: (mat: THREE.Material, g: THREE.BufferGeometry, color: string) => void): void {
  const stuff = Stuff.of(ctx);
  const run = drips(ctx.rng, topEdge.len, { every: 2.7, least: 0.45, long: [0.5, 1.9], width: [0.34, 0.6] });
  const [rim, plate] = glazeCap(topEdge, 0, 0.26, run, { edge: 0.5, step: 0.2, inner: 1.3 });
  add(stuff.glaze, rim, '#8ed8b8');
  const g = plate;
  const col = new Float32Array(g.attributes.position.count * 3);
  const c = new THREE.Color('#8ed8b8');
  for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const top = new THREE.Mesh(g, icing(ctx.mats, true));
  top.name = 'top';
  top.userData.noCast = true;
  ctx.add(top);
  const under = new Outline([...Array(24).keys()].map((i) => {
    const k = Math.round((i / 24) * topEdge.n);
    return [topEdge.x[k] - topEdge.nx[k] * 0.1, topEdge.z[k] - topEdge.nz[k] * 0.1] as [number, number];
  }), 0.6);
  add(stuff.crumb, layer(under, -1.05, 0.05, { bulge: 0.05 }), '#f1c987');
  add(stuff.cream, layer(under, -1.45, -1.02, { bulge: 0.14 }), '#fff1dd');
  add(stuff.glaze, layer(under, -1.62, -1.4, { bulge: 0.2 }), '#c4123c');
  add(stuff.crumb, layer(under, -3.4, -1.6, { bulge: 0.05 }), '#e9bd7c');
}
