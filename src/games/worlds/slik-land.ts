import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import type { Ctx, Mats } from './kit.ts';
import { C, Outline, Stuff, after, drips, glazeCap, layer, more, sheet, smooth } from './slik-stuff.ts';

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

/** How high the chocolate stands between the hills of the landscape. */
export const SEA = -2.1;

/**
 * Icing on the ground. `rings`: feathered rings around the court instead of
 * poured pools. `userData.sea.value` is the height of the chocolate: along its
 * shore runs a thick lip of custard (put it far down when there's none).
 */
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
      return vec4(k, (1.0 - smoothstep(-w, w, d)) * step(0.42, mHash(id + 5.0)) * (1.0 - smoothstep(0.22, 0.6, w)));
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
  const sea = (m.userData.sea = { value: SEA });
  return more(m, `icing${rings}`, (s) => {
    s.uniforms.uSea = sea;
    // a road lies only a hand's breadth above the ground, and on a steep slope the ground's big triangles would stick
    // up through it. So when it's decided what hides what, the ground counts as lying a little lower than it's drawn.
    if (!rings) s.vertexShader = after(s.vertexShader, 'project_vertex', '{ float over = max(1.5, cameraPosition.y - (modelMatrix * vec4(transformed, 1.0)).y); gl_Position.z = projectionMatrix[2][2] * mvPosition.z + projectionMatrix[3][2] / (1.0 + 0.05 / over); }');
    s.fragmentShader = after(s.fragmentShader, 'common', `${MAT_NOISE}\n${krymmel}\n${rings ? court : pools}\nuniform float uSea; float iShine = 0.0; vec2 iTilt = vec2(0.0); float iLip = 0.0;`);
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
          float line = (1.0 - smoothstep(0.17 - w, 0.17 + w, f)) * step(0.0, n) * step(n, 6.0) * (1.0 - smoothstep(0.5, 1.4, w));
          vec3 col = mod(n, 2.0) < 0.5 ? ${c('#fff3e2')} : ${c('#e76a94')};
          float big = mNoise(p * 0.13) * 0.6 + mNoise(p * 0.37 + 5.0) * 0.4;
          diffuseColor.rgb *= 0.9 + 0.2 * big;
          diffuseColor.rgb = mix(diffuseColor.rgb, col, line * 0.92);
          sH = big * 0.35;
          iShine = 0.55 + 0.45 * line;
        }`
        : /* glsl */ `{
          vec2 p = vSP.xz; float px = max(fwidth(p.x), fwidth(p.y));
          float v = pour(p); float e = 0.3;
          vec2 gv = vec2(pour(p + vec2(e, 0.0)) - v, pour(p + vec2(0.0, e)) - v) / e; float g = max(length(gv), 0.012);
          float far = smoothstep(45.0, 130.0, length(vViewPosition));
          float pink = (v - 0.585) / g; float cream = (0.36 - 0.05 * far - v) / g;
          // nothing is poured where the ground is chocolate
          float wet = (1.0 - smoothstep(0.12, 0.3, diffuseColor.g));
          float shore = vSP.y - uSea + (mNoise(p * 0.45) - 0.5) * 0.3;
          wet = max(wet, (1.0 - smoothstep(1.0, 1.3, shore)));
          pink -= wet * 30.0; cream -= wet * 30.0;
          // how much of the slope across the edge one pixel covers
          vec2 gn = gv / g; float w = 0.5 * (abs(dot(gn, dFdx(p))) + abs(dot(gn, dFdy(p)))) + 0.015;
          float inP = smoothstep(-w, w, pink); float inC = smoothstep(-w, w, cream);
          float d = max(pink, cream);
          float shade = clamp(diffuseColor.g / 0.62, 0.3, 1.1);
          float big = mNoise(p * 0.13) * 0.6 + mNoise(p * 0.37 + 5.0) * 0.4;
          diffuseColor.rgb *= 0.88 + 0.24 * big;
          // the light can't get in under the thick edge
          diffuseColor.rgb *= 1.0 - 0.42 * exp(-max(0.0, -d) * 1.9) * (1.0 - max(inP, inC)) * (1.0 - smoothstep(0.2, 1.4, px));
          float away = smoothstep(70.0, 230.0, length(vViewPosition)) * 0.35;
          diffuseColor.rgb = mix(diffuseColor.rgb, ${c('#ec7ba1')} * shade * (0.92 + 0.16 * big), inP * (1.0 - away));
          diffuseColor.rgb = mix(diffuseColor.rgb, ${c('#f8dfb4')} * shade, inC * (1.0 - away));
          vec4 k = sprinkles(p, 0.85);
          diffuseColor.rgb = mix(diffuseColor.rgb, k.rgb * shade, k.a * smoothstep(0.7, 1.2, pink));
          // the edge is round like that of something poured: how much higher it is at one side of the pixel than at
          // the other (worked out, not measured between pixels: that would leave teeth, and far away crawling dots)
          float q0 = 1.0 - clamp((d - w) / 1.1, 0.0, 1.0); float q1 = 1.0 - clamp((d + w) / 1.1, 0.0, 1.0);
          float slope = min(1.7, 0.23 * (sqrt(1.0 - q1 * q1) - sqrt(1.0 - q0 * q0)) / w);
          iTilt = gn * (pink > cream ? 1.0 : -1.0) * slope * (1.0 - smoothstep(0.3, 1.2, w));
          sH = big * 0.5;
          iShine = max(inP, inC * 0.7);
          // the lip: from the chocolate up to about 0.9 higher, round across
          float lw = fwidth(shore) + 0.03; float lip = (1.0 - smoothstep(0.92 - lw, 0.92 + lw, shore));
          iLip = lip * (shore - 0.42) / 0.5;
          diffuseColor.rgb *= 1.0 - 0.35 * (1.0 - smoothstep(0.92, 1.5, shore)) * (1.0 - lip);
          diffuseColor.rgb = mix(diffuseColor.rgb, ${c('#f7dcae')} * (0.82 + 0.18 * smoothstep(-0.05, 0.5, shore)), lip);
          iShine = max(iShine, lip);
        }`,
    );
    s.fragmentShader = after(s.fragmentShader, 'normal_fragment_maps', '{ float px = max(fwidth(vSP.x), fwidth(vSP.z)); normal = sBump(-vViewPosition, normal, sH, 1.0 - smoothstep(0.12, 0.6, px)); normal = normalize(normal - (viewMatrix * vec4(iTilt.x, 0.0, iTilt.y, 0.0)).xyz); vec2 downhill = normalize(vSW.xz + vec2(1e-4)); normal = normalize(normal + (viewMatrix * vec4(downhill.x, 0.0, downhill.y, 0.0)).xyz * -iLip * 1.1 * (1.0 - smoothstep(0.1, 0.6, px))); }');
    // far away it's dull: otherwise whole hillsides turn into one white sun glint
    s.fragmentShader = after(s.fragmentShader, 'roughnessmap_fragment', 'float iNear = 1.0 - smoothstep(50.0, 150.0, length(vViewPosition)); roughnessFactor = mix(0.7, 0.3, iShine * iNear);');
    s.fragmentShader = after(s.fragmentShader, 'lights_physical_fragment', 'material.clearcoat *= (0.25 + 0.75 * iShine) * iNear;');
  });
}

// ───────────────────────────── the river ─────────────────────────────

/** A line through the land: x, z, how high the chocolate stands, half its width. */
class River {
  private readonly n: number;
  readonly x: Float32Array;
  readonly z: Float32Array;
  readonly y: Float32Array;
  readonly half: Float32Array;
  readonly len: number;
  private readonly rough: Float32Array;

  constructor(points: [number, number, number, number][]) {
    const curve = new THREE.CatmullRomCurve3(points.map(([x, z]) => new THREE.Vector3(x, 0, z)), false, 'centripetal');
    curve.arcLengthDivisions = 800;
    this.len = curve.getLength();
    this.n = Math.round(this.len / 0.9);
    const n1 = this.n + 1;
    this.rough = new Float32Array(Math.floor(this.n / 12) + 2);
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
    // every point of the land asks this, often twice
    if (x === this.asked[0] && z === this.asked[1]) return this.answer;
    this.asked = [x, z];
    const { rough } = this;
    const off = (i: number) => (this.x[i] - x) ** 2 + (this.z[i] - z) ** 2;
    let near = 1e9;
    for (let q = 0; q < rough.length; q++) near = Math.min(near, (rough[q] = off(Math.min(q * 12, this.n))));
    // the points lie 0.9 apart: only around some of the rough ones can there be a nearer one
    const within = (Math.sqrt(near) + 6) ** 2;
    let best = 1e9;
    let k = 0;
    for (let q = 0; q < rough.length; q++) {
      if (rough[q] > within) continue;
      for (let i = Math.max(0, q * 12 - 6); i <= Math.min(this.n, q * 12 + 6); i += 3) {
        const d = off(i);
        if (d < best) {
          best = d;
          k = i;
        }
      }
    }
    return (this.answer = { d: Math.sqrt(best) - this.half[k], y: this.y[k] });
  }
  private asked: [number, number] = [NaN, NaN];
  private answer = { d: 0, y: 0 };

  /** A point at t (0–1) along it, `side` across it (−1 … 1 = from bank to bank). */
  at(t: number, side = 0): THREE.Vector3 {
    const i = clamp(Math.round(t * this.n), 1, this.n - 1);
    const dx = this.x[i + 1] - this.x[i - 1];
    const dz = this.z[i + 1] - this.z[i - 1];
    const l = Math.hypot(dx, dz) || 1;
    const o = side * this.half[i];
    return new THREE.Vector3(this.x[i] - (dz / l) * o, this.y[i], this.z[i] + (dx / l) * o);
  }

  /** A thick rim of cream along one bank (−1 or 1), tucked under the land on the outside and hanging into the chocolate. */
  bank(side: number, land: (x: number, z: number) => number): THREE.BufferGeometry {
    const rows = this.n * 2;
    // how far out from the edge, how high over the chocolate
    const shape: [number, number][] = [[2.1, 0], [1.6, 0.5], [1.0, 0.74], [0.4, 0.78], [-0.1, 0.62], [-0.38, 0.32], [-0.46, 0.02], [-0.42, -0.4]];
    const m = shape.length - 1;
    return sheet(
      rows,
      m * 2,
      (u, v, out) => {
        const f = u * this.n;
        const i = clamp(Math.floor(f), 0, this.n - 1);
        const k = f - i;
        const a = clamp(i - 1, 0, this.n);
        const b = clamp(i + 2, 0, this.n);
        const dx = this.x[b] - this.x[a];
        const dz = this.z[b] - this.z[a];
        const l = Math.hypot(dx, dz) || 1;
        const w = f * 0.9;
        const wob = 0.34 * Math.sin(w * 0.52 + side) + 0.22 * Math.sin(w * 1.13 + side * 2) + 0.12 * Math.sin(w * 2.3);
        const j = v * m;
        const q = Math.min(m - 1, Math.floor(j));
        const e = smoothstep(j - q, 0, 1) * 0.35 + (j - q) * 0.65;
        const off = lerp(shape[q][0], shape[q + 1][0], e) + wob * (1 - v * 0.2);
        const o = side * (lerp(this.half[i], this.half[i + 1], k) + off);
        const x = lerp(this.x[i], this.x[i + 1], k) - (dz / l) * o;
        const z = lerp(this.z[i], this.z[i + 1], k) + (dx / l) * o;
        const y = lerp(this.y[i], this.y[i + 1], k) + lerp(shape[q][1], shape[q + 1][1], e);
        out.set(x, v < 0.001 ? land(x, z) - 0.25 : v < 0.16 ? Math.max(y, land(x, z) - 0.04) : y, z);
      },
      { flip: side < 0 },
    );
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

// ───────────────────────────── the landscape ─────────────────────────────

/** The brook that runs from the birthday cake to the lake on the other side (it has to keep 20 away from the race track). */
const brook = new River([
  [-46, 2, 0, 3.4],
  [-34, 13, 0, 4.2],
  [-16, 24, 0, 5.6],
  [5, 27, 0, 6],
  [28, 24, 0, 6.6],
  [46, 17, 0, 8],
  [62, 13, 0, 10],
]);
/** x, z, radius. */
const LAKES: readonly [number, number, number][] = [
  [67, 13, 15],
  [10, -46, 15],
  [-80, 4, 7],
];

/** Rolling hills of icing, with a brook and a few lakes of chocolate in them. */
export function hills(x: number, z: number): number {
  const a = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4);
  const b = Math.sin(x * 0.053 + z * 0.041) * 0.5 + Math.cos(x * 0.031 - z * 0.067) * 0.5;
  const r = Math.hypot(x, z);
  let y = 1.5 + a * 3.2 + b * 1.7 + smoothstep(r, 120, 230) * (5 + 6 * Math.sin(x * 0.033 + 2) * Math.cos(z * 0.029));
  // low country at the foot of the cake
  if (r < 130) {
    let d = brook.near(x, z).d;
    for (const [lx, lz, lr] of LAKES) d = Math.min(d, Math.hypot(x - lx, z - lz) - lr);
    d += Math.sin(x * 0.27 + z * 0.13) * 0.9 + Math.sin(z * 0.31 - x * 0.11) * 0.7;
    y = lerp(SEA - 2.4, Math.max(y, SEA + 1.7), smoothstep(d, -2.5, 9));
  }
  // the birthday cake needs a level place
  return lerp(0.9, y, smoothstep(Math.hypot(x + 56, z + 2), 12.5, 19));
}

/** Chocolate in every hollow of the landscape. */
export function sea(ctx: Ctx): THREE.Mesh {
  const g = new THREE.PlaneGeometry(2, 2, 24, 24).rotateX(-Math.PI / 2).scale(ctx.extent + 120, 1, ctx.extent + 120).translate(0, SEA, 0);
  const p = g.attributes.position;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i), p.getZ(i));
  const m = new THREE.Mesh(g, Stuff.of(ctx).flow(0.7, '#754420', true));
  m.name = 'sea';
  m.userData.noCast = true;
  return m;
}

// ───────────────────────────── around the court ─────────────────────────────

/** How far below the court the land around it lies. */
const STEP = 1.9;

export const stageRiver = new River([
  [-96, -6, -2.6, 5],
  [-66, -19, -2.7, 5],
  [-46, -26.5, -2.8, 4.8],
  [-31, -30, -2.9, 4.6],
  [-18, -33, -3.0, 4.6],
  [-5, -36, -3.2, 4.5],
  [7, -39, -3.6, 4.4],
  [16.5, -45, -4.4, 4.4],
  [19, -55, -5.6, 4.6],
  [9, -66, -6.8, 4.8],
  [-6, -77, -7.8, 5],
  [-6, -94, -8.5, 5.4],
  [12, -108, -8.9, 6],
  // here it disappears behind a hill of ice cream
  [38, -122, -9.0, 6],
]);

/** The top of the cake the court lies on. */
export const topEdge = new Outline(
  [
    [-8, -9.3], [0, -9.7], [8, -9.35], [14.5, -9.8], [20.5, -10.6], [24.4, -7.6], [23.8, -2.4], [19.6, 1.8], [17.6, 8],
    [18.1, 17], [17.2, 27], [13, 31.5], [0, 32.4], [-13, 31.6], [-17.3, 27], [-18, 17], [-17.4, 9], [-19.6, 2.6], [-24, -1.6], [-24.6, -7.2], [-20.8, -10.5], [-14.5, -9.8],
  ],
  0.24,
);

const wave = (x: number, z: number) => Math.sin(x * 0.083 + 1.3) * Math.cos(z * 0.071 - 0.4) * 0.6 + Math.sin(x * 0.19 + z * 0.13) * 0.25 + Math.cos(x * 0.11 - z * 0.23) * 0.2;

/** The land around the court (without the cake it stands on). */
function stageLand(x: number, z: number): number {
  // the valley in the middle falls away from the viewer; its sides rise
  let y = -STEP - 5.8 * smoothstep(-z, 20, 78);
  const side = Math.abs(x + 2) - 20;
  y += smoothstep(side, 0, 34) * (3.2 + 5 * smoothstep(-z, 20, 80)) * (1 - 0.5 * smoothstep(z, 0, 30));
  y += wave(x, z) * (0.35 + 1.4 * smoothstep(Math.hypot(x, z + 5), 26, 70));
  // hills all around at the end of the world
  const r = Math.hypot(x, z + 10);
  y += smoothstep(r, 130, 300) ** 2 * 46;
  // flat where the big things stand
  y = lerp(-STEP, y, smoothstep(Math.max(Math.abs(x) - 27, -z - 18, z - 34), 0, 9));
  const s = stageRiver.near(x, z);
  const bank = smoothstep(s.d, 0.2, 11);
  y = lerp(s.y + 0.5, y, bank);
  // level where the big things stand
  for (const [fx, fz, fr, fy] of FLAT) y = lerp(fy, y, smoothstep(Math.hypot(x - fx, z - fz), fr, fr + 5));
  return y - (1 - smoothstep(s.d, 0.1, 1.2)) * 1.7;
}
/** x, z, radius, height. */
const FLAT: readonly [number, number, number, number][] = [
  [-35, -44.5, 7.6, -3.1],
  [-14, -45, 4, -3.3],
];

/** Final height of the ground on the stage: the cake, or the land. */
export const stageGround = (x: number, z: number): number => (Math.abs(x) < 17 && z > -9 && z < 31 ? 0 : topEdge.distance(x, z) < -0.2 ? 0 : stageLand(x, z));

/** Something that keeps the sun off the ground: where, how wide, how high, how dark. */
export interface Shade {
  x: number;
  z: number;
  r: number;
  h: number;
  k?: number;
}

/** How dark it is at a place: along each shadow, from the foot of the thing to where its top's shadow falls, and close around it. */
function darkness(shades: readonly Shade[], sun: THREE.Vector3): (x: number, z: number) => number {
  const list = shades.map((q) => {
    const lx = (-sun.x / sun.y) * q.h;
    const lz = (-sun.z / sun.y) * q.h;
    const l = Math.hypot(lx, lz);
    // a circle around all of it, to get past most of them quickly
    return { ...q, k: q.k ?? 1, lx, lz, ll: l * l || 1, mx: q.x + lx / 2, mz: q.z + lz / 2, room: (l / 2 + q.r * 1.35 + 1.8) ** 2 };
  });
  return (x, z) => {
    let dark = 0;
    for (const q of list) {
      if ((x - q.mx) ** 2 + (z - q.mz) ** 2 > q.room) continue;
      const dx = x - q.x;
      const dz = z - q.z;
      const t = clamp((dx * q.lx + dz * q.lz) / q.ll, 0, 1);
      const d = Math.hypot(dx - q.lx * t, dz - q.lz * t);
      dark = Math.max(dark, (1 - smoothstep(d, q.r * 0.75, q.r * 1.25 + 0.5 + t * 1.2)) * (0.5 - 0.12 * t) * q.k);
      dark = Math.max(dark, (1 - smoothstep(Math.hypot(dx, dz), q.r * 0.9, q.r * 1.35 + 0.4)) * 0.55 * q.k);
    }
    return dark;
  };
}

/** Paint the shadows of big things on the world's own ground (in the landscape). */
export function paintShades(ctx: Ctx, shades: readonly Shade[]): void {
  const g = (ctx.root.getObjectByName('ground') as THREE.Mesh | undefined)?.geometry;
  if (!g || !shades.length) return;
  const dark = darkness(shades, Stuff.of(ctx).sun);
  const p = g.attributes.position;
  const c = g.attributes.color as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const d = dark(p.getX(i), p.getZ(i));
    if (d > 0) c.setXYZ(i, c.getX(i) * (1 - d), c.getY(i) * (1 - d), c.getZ(i) * (1 - d * 0.65));
  }
}

/** The land as one fine mesh (the world's own is too coarse for river banks). Far things get their shadows painted on it. */
export function layStage(ctx: Ctx, shades: Shade[], add: (mat: THREE.Material, g: THREE.BufferGeometry, color: string) => void): void {
  const stuff = Stuff.of(ctx);
  // the world's own ground isn't needed
  const old = ctx.root.getObjectByName('ground') as THREE.Mesh | undefined;
  if (old) old.visible = false;
  const mat = (old?.material as THREE.Material | undefined) ?? icing(ctx.mats);
  (mat.userData.sea as { value: number }).value = -1000;

  const n = 300;
  const far = (v: number) => Math.sign(v) * (0.23 * Math.abs(v) + 0.77 * v ** 4) * 330;
  const g = new THREE.PlaneGeometry(2, 2, n, n).rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const mint = new THREE.Color('#6ecaa6');
  const pale = new THREE.Color('#9adfc3');
  const farC = new THREE.Color('#68c1ab');
  const choc = new THREE.Color('#5b2f17');
  const c = new THREE.Color();
  const shade = darkness(shades, stuff.sun);
  for (let i = 0; i < p.count; i++) {
    const x = far(p.getX(i));
    const z = far(p.getZ(i)) - 14;
    const y = stageLand(x, z);
    p.setXYZ(i, x, y, z);
    c.copy(mint).lerp(pale, clamp(0.35 + wave(x * 0.7, z * 0.7) * 0.6, 0, 1)).lerp(farC, smoothstep(-z, 60, 170) * 0.8);
    // the bed under the river
    c.lerp(choc, 1 - smoothstep(stageRiver.near(x, z).d, 0.2, 0.9));
    // shadows of far things (near the court the shadows are real)
    const dark = shade(x, z);
    c.multiplyScalar(1 - dark);
    c.b *= 1 + dark * 0.35;
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  smooth(g);
  const land = new THREE.Mesh(g, mat);
  land.name = 'land';
  land.userData.noCast = true;
  ctx.add(land);
  ctx.add(stageRiver.ribbon(stuff.flow(1, '#754420')));
  for (const side of [-1, 1]) add(stuff.glaze, stageRiver.bank(side, stageLand), '#f7dcae');
}

/** The cake under the court: sponge, cream and jam, and mint icing that has run down over the edge. */
export function cakeTop(ctx: Ctx, add: (mat: THREE.Material, g: THREE.BufferGeometry, color: string) => void): void {
  const stuff = Stuff.of(ctx);
  const run = drips(ctx.rng, topEdge.len, { every: 2.7, least: 0.45, long: [0.5, 1.9], width: [0.34, 0.6] });
  const [rim, plate] = glazeCap(topEdge, 0, 0.26, run, { edge: 0.5, step: 0.2, inner: 1.3 });
  add(stuff.glaze, rim, '#7fd3b1');
  const g = plate;
  const col = new Float32Array(g.attributes.position.count * 3);
  const c = new THREE.Color('#7fd3b1');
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
