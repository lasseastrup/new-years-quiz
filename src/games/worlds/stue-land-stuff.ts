import * as THREE from 'three';
import { NOISE3 } from '../../engine/gfx/fur.ts';
import { BUMP, SLOPES } from '../../engine/gfx/surface.ts';
import type { Paint } from '../../figures/shapes.ts';
import type { Placement } from '../kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  One material for the whole living room. A sofa with everything on it would
//  be a dozen draw calls if wood, wool and brass each had a material of their
//  own, and four cameras would pay for them four times. Here every corner of
//  a shape knows what it's made of (a row in the table below), so a piece of
//  furniture with all its odds and ends is ONE draw call.
// ─────────────────────────────────────────────────────────────────────────────

/** What something is made of. `sheet`: thin things (cloth, paper) that are seen from both sides. */
export interface Stuff {
  id: number;
  sheet: boolean;
}

interface Row {
  grain?: 'cloth' | 'knit' | 'wood' | 'plaster' | 'stone' | 'crumb' | 'brushed' | 'pore' | 'glow';
  /** How big the pattern is, how deep, how much the colour and the shine vary. */
  size?: number;
  bump?: number;
  tint?: number;
  shine?: number;
  rough: number;
  metal?: number;
  /** Soft light from the edge, and how much light gets into the shadow side. */
  rim?: number;
  wrap?: number;
}

const TABLE = {
  matte: { rough: 0.85, rim: 0.14, wrap: 0.03 },
  gloss: { rough: 0.17, rim: 0.12, wrap: 0.03 },
  cloth: { grain: 'cloth', size: 2.2, rough: 0.95, rim: 0.3, wrap: 0.04, tint: 0.35 },
  /** Bookbinder's linen: a weave so fine that one only sees it with one's nose on it. */
  linen: { grain: 'cloth', size: 0.8, rough: 0.8, rim: 0.2, wrap: 0.03, tint: 0.2, bump: 0.5 },
  velvet: { grain: 'plaster', size: 1.6, rough: 0.95, rim: 0.7, wrap: 0.03, tint: 0.3, bump: 0.01 },
  knit: { grain: 'knit', size: 2.4, rough: 0.95, rim: 0.3, wrap: 0.05, tint: 0.48, bump: 1.7 },
  wood: { grain: 'wood', size: 1.4, rough: 0.6, rim: 0.12, tint: 0.4, bump: 0.022, shine: 0.26 },
  /** Painted wood: smooth and satin, the grain only just shows through. */
  paint: { grain: 'wood', size: 2.6, rough: 0.4, rim: 0.12, wrap: 0.02, tint: 0.17, bump: 0.006, shine: 0.2 },
  varnish: { grain: 'wood', size: 3, rough: 0.27, rim: 0.08, tint: 0.6, bump: 0.01, shine: 0.22 },
  gold: { rough: 0.28, metal: 0.92, wrap: 0.06 },
  metal: { grain: 'brushed', size: 1, rough: 0.34, metal: 0.92, tint: 0.2, bump: 0.05, shine: 0.36, wrap: 0.03 },
  plaster: { grain: 'plaster', size: 3, rough: 0.88, tint: 0.18, bump: 0.05 },
  stone: { grain: 'stone', size: 3, rough: 0.9, tint: 0.65, bump: 0.55 },
  wax: { rough: 0.42, rim: 0.3, wrap: 0.2 },
  cake: { grain: 'crumb', size: 1, rough: 0.6, tint: 0.5, bump: 2, wrap: 0.05 },
  /** Marzipan, skin, soap: smooth, and a little light gets in. */
  soft: { grain: 'plaster', size: 0.7, rough: 0.55, rim: 0.25, wrap: 0.1, tint: 0.16, bump: 0.12 },
  /** Orange peel. */
  peel: { grain: 'pore', size: 0.6, rough: 0.36, rim: 0.2, wrap: 0.08, tint: 0.4, bump: 1 },
  paper: { grain: 'plaster', size: 0.9, rough: 0.6, rim: 0.12, wrap: 0.07, tint: 0.1, bump: 0.05 },
  /** Shiny gift wrapping. */
  foil: { rough: 0.24, metal: 0.35, rim: 0.12, wrap: 0.04 },
  /** Shines by itself, up to eight times as bright as white. */
  glow: { grain: 'glow', rough: 1 },
} satisfies Record<string, Row>;

export type StuffName = keyof typeof TABLE;
const NAMES = Object.keys(TABLE) as StuffName[];
const ROWS = NAMES.map((n): Row => TABLE[n]);
const GRAINS = ['', 'cloth', 'knit', 'wood', 'plaster', 'stone', 'crumb', 'brushed', 'pore', 'glow'];
const SCALE = [1, 9, 3.2, 1, 2, 0.9, 14, 3, 9, 1];

/** All the stuffs, solid and as sheets. */
export const STUFF = Object.fromEntries(NAMES.map((n, id) => [n, { id, sheet: false }])) as Record<StuffName, Stuff>;
export const SHEET = Object.fromEntries(NAMES.map((n, id) => [n, { id, sheet: true }])) as Record<StuffName, Stuff>;

const LOOK_A = ROWS.map((r) => new THREE.Vector4(r.rough, r.metal ?? 0, r.rim ?? 0, r.wrap ?? 0));
const LOOK_B = ROWS.map((r) => {
  const scale = SCALE[GRAINS.indexOf(r.grain ?? '')];
  const size = r.size ?? 1;
  return new THREE.Vector4(scale / size, (r.tint ?? 0.3) * 0.5, ((r.bump ?? 1) * 0.5 * size) / scale, (r.shine ?? 0.2) * 0.5);
});
const LOOK_G = ROWS.map((r) => GRAINS.indexOf(r.grain ?? ''));

/** The brightest a glowing thing can be. */
const BRIGHT = 8;
const GLOW_ID = NAMES.indexOf('glow');

/** The material (one for solid things, one for sheets). */
export function roomStuff(sheet: boolean): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, side: sheet ? THREE.DoubleSide : THREE.FrontSide });
  m.name = sheet ? 'sheets' : 'stuff';
  const n = ROWS.length;
  m.onBeforeCompile = (s) => {
    s.uniforms.uLookA = { value: LOOK_A };
    s.uniforms.uLookB = { value: LOOK_B };
    s.uniforms.uLookG = { value: LOOK_G };
    s.uniforms.uSlopes = SLOPES;
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        attribute float stuff; uniform vec4 uLookA[${n}]; uniform vec4 uLookB[${n}]; uniform float uLookG[${n}];
        varying vec3 vSP; varying vec3 vSN; varying float vUp; flat varying vec4 vLA; flat varying vec4 vLB; flat varying float vLG;`,
      )
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          int k = int(stuff + 0.5); vLA = uLookA[k]; vLB = uLookB[k]; vLG = uLookG[k];
          vSP = position; vSN = objectNormal;
          mat4 sm = modelMatrix;
          #ifdef USE_INSTANCING
            sm = modelMatrix * instanceMatrix;
          #endif
          vUp = normalize(mat3(sm) * objectNormal).y;
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vSP; varying vec3 vSN; varying float vUp; flat varying vec4 vLA; flat varying vec4 vLB; flat varying float vLG;
        ${NOISE3}
        ${BUMP}
        uniform int uSlopes; float sH = 0.5; float sT = 0.0; float sW = 0.0; vec2 sD = vec2(0.0);
        // (detail that gets finer than the pixels calms down to grey by itself)
        float fine(float f) { return 1.0 - smoothstep(0.3, 0.95, sW * f); }
        float nz(vec3 q, float f) { float k = fine(f); return k <= 0.0 ? 0.5 : mix(0.5, mNoise3(q), k); }`,
      )
      .replace(
        '#include <color_fragment>',
        /* glsl */ `#include <color_fragment>
        {
          vec3 e = fwidth(vSP); sW = max(e.x, max(e.y, e.z)) * vLB.x;
          vec3 at = vSP * vLB.x; vec3 ax = dFdx(at); vec3 ay = dFdy(at); vec3 w = abs(normalize(vSN));
          int g = int(vLG + 0.5);
          // (the height here, and one pixel to the right and one up: see SLOPES)
          for (int i = 0; i < uSlopes; i++) {
            vec3 p = i == 0 ? at : (i == 1 ? at + ax : at + ay); float h = 0.5; float t = 0.0;
            if (g == 1) { // cloth
              vec3 s = sin(p * 6.2832) * fine(3.4);
              h = 0.5 + 0.5 * (w.z * s.x * s.y + w.x * s.y * s.z + w.y * s.x * s.z);
              h = h * 0.75 + nz(p * 1.7, 1.7) * 0.25;
              t = (nz(p * 0.12, 0.12) - 0.5) * 1.6 + (h - 0.5) * 0.8;
            } else if (g == 2) { // knitting
              vec2 q = w.y > w.x && w.y > w.z ? p.xz : (w.x > w.z ? p.zy : p.xy);
              float u = fract(q.x) - 0.5; float v = fract(q.y + abs(u) * 0.9) - 0.5;
              h = mix(0.55, (1.0 - smoothstep(0.05, 0.5, abs(u) * 1.1)) * (1.0 - smoothstep(0.12, 0.5, abs(v))), fine(1.7));
              t = (h - 0.6) * 1.3 + (nz(p * 0.3, 0.3) - 0.5) * 0.5;
            } else if (g == 3) { // wood
              vec3 q = p + vec3(0.0, nz(p * vec3(0.12, 0.5, 0.5), 0.5) * 1.5, nz(p * vec3(0.1, 0.4, 0.4) + 9.0, 0.4) * 1.5);
              float r = length(fract(q.yz * 0.031) * 32.0 * vec2(1.0, 0.75)) * 1.5;
              float ring = mix(0.5, smoothstep(0.1, 0.9, abs(fract(r) - 0.5) * 2.0), fine(1.5));
              float fibre = nz(p * vec3(0.5, 9.0, 9.0), 9.0) * 0.6 + nz(p * vec3(1.1, 21.0, 21.0), 21.0) * 0.4;
              h = ring * 0.3 + fibre * 0.7;
              t = (ring - 0.5) * 0.7 + (fibre - 0.5) * 1.3 + (nz(p * 0.35, 0.35) - 0.5) * 0.4;
            } else if (g == 4) { // plaster, paper
              h = nz(p * 1.3, 1.3) * 0.5 + nz(p * 4.1, 4.1) * 0.3 + nz(p * 11.0, 11.0) * 0.2;
              t = (nz(p * 0.4, 0.4) - 0.5) * 0.9 + (h - 0.5) * 0.4;
            } else if (g == 5) { // stone
              h = nz(p, 1.0) * 0.5 + nz(p * 2.3 + 5.0, 2.3) * 0.3 + nz(p * 5.7 + 11.0, 5.7) * 0.2;
              t = (h - 0.5) * 1.8;
            } else if (g == 6) { // crumbs
              float c = mHash3(floor(p)); vec3 f = fract(p) - 0.5;
              h = mix(0.35, (1.0 - smoothstep(0.12, 0.55, length(f))) * step(0.35, c), fine(1.2)) * 0.7 + nz(p * 0.31, 0.31) * 0.6;
              t = h * 0.9 - 0.45;
            } else if (g == 7) { // brushed metal
              float s = nz(p * vec3(0.7, 24.0, 24.0), 24.0);
              h = s * 0.7 + nz(p * 2.0, 2.0) * 0.3;
              t = (nz(p * 0.8, 0.8) - 0.5) * 0.8 + (s - 0.5) * 0.35;
            } else if (g == 8) { // pores
              float c = mHash3(floor(p)); vec3 f = fract(p) - 0.5;
              h = 1.0 - (1.0 - smoothstep(0.1, 0.42, length(f + (c - 0.5) * 0.3))) * fine(1.2) * 0.8;
              t = (nz(p * 0.2, 0.2) - 0.5) * 1.2 + (h - 0.8) * 0.8;
            }
            if (i == 0) { sH = h; sT = t; } else if (i == 1) sD.x = h - sH; else sD.y = h - sH;
          }
          if (uSlopes < 3) sD = vec2(dFdx(sH), dFdy(sH));
          diffuseColor.rgb *= 1.0 + sT * vLB.y;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(vLA.x + sT * vLB.w, 0.05, 1.0);')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vLA.y;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = sBump(-vViewPosition, normal, sD * vLB.z);')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `{
          float f = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.6);
          outgoingLight += vec3(0.82, 0.86, 1.0) * vLA.z * f * (0.35 + 0.65 * diffuseColor.rgb) * (0.4 + 0.6 * clamp(vUp + 0.4, 0.0, 1.0));
          outgoingLight += diffuseColor.rgb * vLA.w;
          if (vLG > 8.5) outgoingLight = vColor.rgb * ${BRIGHT.toFixed(1)};
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'stue-stuff';
  return m;
}

// ───────────────────────────── building ─────────────────────────────

const tmpC = new THREE.Color();
const tmpM = new THREE.Matrix4();
const N3 = new THREE.Matrix3();

/** Many painted shapes, melted into one as they come. */
export class Heap {
  /** Corners and triangles so far. */
  nv = 0;
  ni = 0;
  pos = new Float32Array(3 * 1024);
  /** Normal and stuff. */
  nor = new Int16Array(4 * 1024);
  col = new Uint16Array(4 * 1024);
  private idx = new Uint32Array(6 * 1024);

  private room(v: number, i: number): void {
    const grow = <T extends Float32Array | Int16Array | Uint16Array | Uint32Array>(a: T, need: number): T => {
      if (need <= a.length) return a;
      const b = new (a.constructor as new (n: number) => T)(Math.max(need, a.length * 2));
      b.set(a);
      return b;
    };
    this.pos = grow(this.pos, (this.nv + v) * 3);
    this.nor = grow(this.nor, (this.nv + v) * 4);
    this.col = grow(this.col, (this.nv + v) * 4);
    this.idx = grow(this.idx, this.ni + i);
  }

  /** `local` places the shape (paint sees it like that), `base` puts the result into the room. */
  add(id: number, geo: THREE.BufferGeometry, paint: Paint, local: THREE.Matrix4, base: THREE.Matrix4): void {
    if (!geo.attributes.normal) geo.computeVertexNormals();
    const p = geo.attributes.position;
    const n = geo.attributes.normal;
    const count = p.count;
    const tri = geo.index ? geo.index.count : count;
    this.room(count, tri);
    const { pos, nor, col, idx, nv } = this;
    const L = local.elements;
    const B = base.elements;
    N3.getNormalMatrix(tmpM.multiplyMatrices(base, local));
    const Q = N3.elements;
    const flip = tmpM.determinant() < 0;
    const k = id === GLOW_ID ? 65535 / BRIGHT : 65535;
    const fn = typeof paint === 'function' ? paint : null;
    if (!fn) tmpC.set(paint as string | THREE.Color);
    const put = (j: number) => {
      col[j] = Math.min(65535, Math.max(0, tmpC.r * k));
      col[j + 1] = Math.min(65535, Math.max(0, tmpC.g * k));
      col[j + 2] = Math.min(65535, Math.max(0, tmpC.b * k));
    };
    for (let i = 0; i < count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const u = L[0] * x + L[4] * y + L[8] * z + L[12];
      const v = L[1] * x + L[5] * y + L[9] * z + L[13];
      const w = L[2] * x + L[6] * y + L[10] * z + L[14];
      const a = (nv + i) * 3;
      pos[a] = B[0] * u + B[4] * v + B[8] * w + B[12];
      pos[a + 1] = B[1] * u + B[5] * v + B[9] * w + B[13];
      pos[a + 2] = B[2] * u + B[6] * v + B[10] * w + B[14];
      const [nx, ny, nz] = [n.getX(i), n.getY(i), n.getZ(i)];
      const X = Q[0] * nx + Q[3] * ny + Q[6] * nz;
      const Y = Q[1] * nx + Q[4] * ny + Q[7] * nz;
      const Z = Q[2] * nx + Q[5] * ny + Q[8] * nz;
      const s = 32767 / (Math.hypot(X, Y, Z) || 1);
      const j = (nv + i) * 4;
      nor[j] = X * s;
      nor[j + 1] = Y * s;
      nor[j + 2] = Z * s;
      nor[j + 3] = id;
      if (fn) fn(u, v, w, tmpC);
      put(j);
    }
    for (let i = 0; i < tri; i += 3) {
      const o = this.ni + i;
      const at = (q: number) => nv + (geo.index ? geo.index.getX(i + q) : i + q);
      idx[o] = at(0);
      idx[o + 1] = at(flip ? 2 : 1);
      idx[o + 2] = at(flip ? 1 : 2);
    }
    this.nv += count;
    this.ni += tri;
    geo.dispose();
  }

  /** Is corner i a glowing one? (Shade doesn't touch it.) */
  glows(i: number): boolean {
    return this.nor[i * 4 + 3] === GLOW_ID;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos.slice(0, this.nv * 3), 3));
    // (three numbers in steps of four: graphics cards like whole words, and the stuff fits in the gap)
    const n = new THREE.InterleavedBuffer(this.nor.slice(0, this.nv * 4), 4);
    g.setAttribute('normal', new THREE.InterleavedBufferAttribute(n, 3, 0, true));
    g.setAttribute('stuff', new THREE.InterleavedBufferAttribute(n, 1, 3, false));
    g.setAttribute('color', new THREE.InterleavedBufferAttribute(new THREE.InterleavedBuffer(this.col.slice(0, this.nv * 4), 4), 3, 0, true));
    const i = this.idx.subarray(0, this.ni);
    g.setIndex(new THREE.BufferAttribute(this.nv > 65535 ? i.slice() : new Uint16Array(i), 1));
    this.pos = new Float32Array(0);
    this.nor = new Int16Array(0);
    this.col = new Uint16Array(0);
    this.idx = new Uint32Array(0);
    this.nv = this.ni = 0;
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** The same thing in many places. `colors`: an extra tint each. */
export function many(geo: THREE.BufferGeometry, mat: THREE.Material, places: Placement[], colors?: THREE.Color[]): THREE.InstancedMesh {
  const im = new THREE.InstancedMesh(geo, mat, places.length);
  const [q, qt, axis] = [new THREE.Quaternion(), new THREE.Quaternion(), new THREE.Vector3()];
  places.forEach((p, i) => {
    q.setFromAxisAngle(UP, p.rot);
    if (p.tilt) q.multiply(qt.setFromAxisAngle(axis.set(1, 0, 0), p.tilt));
    im.setMatrixAt(i, tmpM.compose(axis.set(p.x, p.y, p.z), q, new THREE.Vector3(p.scale * (p.sx ?? 1), p.scale * (p.sy ?? 1), p.scale * (p.sz ?? 1))));
  });
  if (colors) places.forEach((_p, i) => im.setColorAt(i, colors[i % colors.length]));
  im.computeBoundingSphere();
  return im;
}
