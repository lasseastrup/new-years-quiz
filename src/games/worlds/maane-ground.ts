import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import type { Ctx } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The surface of the Moon: hills and craters big enough to walk in, a finer
//  net for them than other worlds need (a crater's edge has to be sharp), and
//  the grey dust itself with thousands of small craters and stones, worked out
//  in the shader so they cost nothing and never repeat.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;

export interface Crater {
  x: number;
  z: number;
  r: number;
  /** How deep it is, and how high its edge stands (shares of the radius). */
  deep?: number;
  rim?: number;
  /** Fresh craters have bright streaks around them (0–1). */
  fresh?: number;
}

/** Noise in the plane, 0–1, always the same in the same place. */
export function noise2(x: number, y: number): number {
  const i = Math.floor(x);
  const j = Math.floor(y);
  const u = x - i;
  const v = y - j;
  const a = u * u * (3 - 2 * u);
  const b = v * v * (3 - 2 * v);
  return lerp(lerp(hash2(i, j), hash2(i + 1, j), a), lerp(hash2(i, j + 1), hash2(i + 1, j + 1), a), b);
}
function hash2(i: number, j: number): number {
  let h = Math.imul(i, 374761393) + Math.imul(j, 668265263);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** One crater seen from the side: a bowl, a sharp edge, and a slope of everything that was thrown out. */
export function craterShape(c: Crater, x: number, z: number): number {
  const dx = x - c.x;
  const dz = z - c.z;
  const far = c.r * 2.6;
  if (Math.abs(dx) > far || Math.abs(dz) > far) return 0;
  // no crater is a perfect circle
  const a = Math.atan2(dz, dx);
  const s = c.x * 1.7 + c.z * 0.9;
  const R = c.r * (1 + 0.05 * Math.sin(a * 3 + s) + 0.035 * Math.sin(a * 5 - s * 1.3) + 0.02 * Math.sin(a * 11 + s * 2.1));
  const d = Math.hypot(dx, dz) / R;
  if (d >= 2.5) return 0;
  const deep = (c.deep ?? 0.24) * c.r;
  const rim = (c.rim ?? 0.09) * c.r * (1 + 0.3 * Math.sin(a * 4 + s * 0.7));
  if (d < 1) {
    // a flat floor with walls that get steeper towards the edge
    const w = d * d * (0.55 + 0.45 * d * d);
    return lerp(-deep, rim, w);
  }
  const o = 1 - (d - 1) / 1.5;
  return rim * o * o * o;
}

/** The landscape one travels in: long hills, some small ones, and the world's craters. */
export function landHeight(x: number, z: number, craters: readonly Crater[]): number {
  const n1 = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4);
  const n2 = Math.sin(x * 0.053 + z * 0.041) * 0.5 + Math.cos(x * 0.031 - z * 0.067) * 0.5;
  let h = n1 * 2.4 + n2 * 1.3 + (noise2(x * 0.11, z * 0.11) - 0.5) * 1.1;
  for (const c of craters) h += craterShape(c, x, z);
  return h;
}

// ───────────────────────────── the net ─────────────────────────────

/** How bright the dust is at a point: old plains are dark, and fresh craters have thrown light dust far around them. */
function dust(x: number, z: number, y: number, craters: readonly Crater[]): number {
  let k = 0.5 + (noise2(x * 0.045 + 9, z * 0.045 - 4) - 0.5) * 0.55 + (noise2(x * 0.17, z * 0.17 + 30) - 0.5) * 0.25 + clamp(y * 0.02, -0.12, 0.12);
  for (const c of craters) {
    const fresh = c.fresh ?? (c.r < 11 ? 0.7 : 0.25);
    const dx = x - c.x;
    const dz = z - c.z;
    const reach = c.r * 5;
    if (Math.abs(dx) > reach || Math.abs(dz) > reach) continue;
    const d = Math.hypot(dx, dz) / c.r;
    if (d > 5) continue;
    const a = Math.atan2(dz, dx);
    const s = c.x * 3.1 + c.z;
    if (d < 0.9) k += fresh * 0.1 - 0.08;
    else k += fresh * 0.42 * Math.exp(-Math.pow((d - 1.05) * 2.4, 2));
    // the streaks
    const ray = Math.max(0, Math.sin(a * 7 + s) * 0.5 + Math.sin(a * 13 - s * 1.7) * 0.35 + Math.sin(a * 23 + s * 0.6) * 0.25);
    if (d > 1) k += fresh * 0.5 * ray * Math.exp(-(d - 1) * 0.8) * (1 - smoothstep(d, 3.6, 5));
  }
  return clamp(k, 0, 1.15);
}

/**
 * Lay a finer net over the world's ground: same heights, but small enough
 * squares near the middle that a crater's edge is an edge. `near` = the size
 * of a square there, `half` = how far out it goes.
 */
export function fineGround(ctx: Ctx, craters: readonly Crater[], o: { seg: number; near: number; half: number }): void {
  const mesh = ctx.root.getObjectByName('ground') as THREE.Mesh;
  const n = o.seg;
  // squares of the same size in the middle, growing towards the edge
  const A = (o.near * n) / 2;
  const far = (u: number) => A * u + (o.half - A) * u * u * u * u * u;
  const row = new Float64Array(n + 1);
  for (let i = 0; i <= n; i++) row[i] = far((i / n) * 2 - 1);
  const count = (n + 1) * (n + 1);
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const lo = new THREE.Color(ctx.theme.ground[0]);
  const hi = new THREE.Color(ctx.theme.ground[1]);
  const c = new THREE.Color();
  for (let j = 0, q = 0; j <= n; j++) {
    for (let i = 0; i <= n; i++, q += 3) {
      const x = row[i];
      const z = row[j];
      let y = ctx.heightAt(x, z);
      // far out the land rises into mountains and hides the end of the world (not on the small round moon of a stage)
      if (!ctx.stage) {
        const edge = Math.max(Math.abs(x), Math.abs(z));
        const k = smoothstep(edge, ctx.extent + 40, o.half);
        if (k > 0) y += k * k * 70 + k * (noise2(x * 0.02, z * 0.02) * 46 + noise2(x * 0.06 + 7, z * 0.06) * 16);
      }
      pos[q] = x;
      pos[q + 1] = y;
      pos[q + 2] = z;
      c.copy(lo).lerp(hi, dust(x, z, y, craters));
      col[q] = c.r;
      col[q + 1] = c.g;
      col[q + 2] = c.b;
    }
  }
  const index = new Uint32Array(n * n * 6);
  for (let j = 0, q = 0; j < n; j++)
    for (let i = 0; i < n; i++) {
      const a = j * (n + 1) + i;
      const b = a + n + 1;
      // every other square is cut the other way, so slopes don't get a grain
      if ((i + j) % 2) {
        index[q++] = a; index[q++] = b; index[q++] = a + 1;
        index[q++] = a + 1; index[q++] = b; index[q++] = b + 1;
      } else {
        index[q++] = a; index[q++] = b; index[q++] = b + 1;
        index[q++] = a; index[q++] = b + 1; index[q++] = a + 1;
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(new THREE.BufferAttribute(index, 1));
  g.computeVertexNormals();
  mesh.geometry.dispose();
  mesh.geometry = g;
}

// ───────────────────────────── the dust ─────────────────────────────

const DUST = /* glsl */ `
  varying vec3 vG;
  ${MAT_NOISE}
  /** Noise and its slope. */
  vec3 noiseD(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p);
    vec2 u = f * f * (3.0 - 2.0 * f); vec2 du = 6.0 * f * (1.0 - f);
    float a = mHash(i); float b = mHash(i + vec2(1.0, 0.0)); float c = mHash(i + vec2(0.0, 1.0)); float d = mHash(i + vec2(1.0, 1.0));
    float k = a - b - c + d;
    return vec3(a + (b - a) * u.x + (c - a) * u.y + k * u.x * u.y, du * (vec2(b - a, c - a) + k * u.yx));
  }
  const mat2 TURN = mat2(0.8, 0.6, -0.6, 0.8);
  /**
   * One size of craters, about one in every square of the plane: gives their slope (xy) and their light and dark (z).
   * px = how wide a pixel is on the ground; what gets smaller than that fades away instead of flickering.
   */
  vec3 craters(vec2 p, float cell, float seed, float px) {
    float k = smoothstep(1.0, 3.5, cell * 0.24 / px);
    vec3 sum = vec3(0.0);
    if (k <= 0.0) return sum;
    vec2 q = p / cell + seed;
    vec2 b = floor(q - 0.5);
    for (int i = 0; i < 4; i++) {
      vec2 id = b + vec2(float(i & 1), float(i >> 1));
      float h0 = mHash(id); float h1 = mHash(id + 17.3); float h2 = mHash(id + 41.9);
      float r = mix(0.06, 0.3, h0 * h0);
      vec2 d = q - id - 0.25 - 0.5 * vec2(h1, h2);
      float l = length(d);
      float x = l / r;
      if (x > 2.2) continue;
      float young = 0.3 + 0.7 * fract(h1 * 7.7 + h2 * 3.1);
      float w = clamp(px / (r * cell), 0.03, 1.0);
      float s = mix(x * 1.05, -0.5 * exp(-(x - 1.0) * 2.4), smoothstep(1.0 - w, 1.0 + w, x));
      sum.xy += d / max(l, 1e-4) * s * young * smoothstep(2.2, 1.5, x);
      sum.z += young * (0.3 * exp(-pow((x - 1.12) * 2.6, 2.0)) - 0.14 * smoothstep(0.95, 0.2, x));
    }
    return sum * k;
  }
  /** Small stones lying about: slope (xy), light and dark (z), and how much of the ground they hide (w). */
  vec4 stones(vec2 p, float cell, float seed, float px) {
    float k = smoothstep(1.0, 3.0, cell * 0.2 / px);
    if (k <= 0.0) return vec4(0.0);
    vec2 q = p / cell + seed;
    vec2 id = floor(q);
    float h0 = mHash(id); float h1 = mHash(id + 23.1); float h2 = mHash(id + 57.7);
    if (h0 < 0.45) return vec4(0.0);
    float r = mix(0.05, 0.2, h1 * h1);
    vec2 d = q - id - 0.25 - 0.5 * vec2(h2, fract(h1 * 9.1));
    float x = length(d) / r;
    if (x > 1.6) return vec4(0.0);
    float on = smoothstep(1.1, 0.85, x);
    return vec4(d / r * -1.5, on * (fract(h2 * 5.3) * 0.5 - 0.2) - 0.35 * smoothstep(1.6, 1.0, x) * (1.0 - on), on) * k;
  }
`;

/**
 * Moon dust. `shade` = the same dust with the sun taken away (for the long
 * shadows of things too far off to be in the shadow map).
 */
export function regolith(o: { shade?: boolean } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, metalness: 0 });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vG;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 gw = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        gw = instanceMatrix * gw;
      #endif
      vG = (modelMatrix * gw).xyz;`,
    );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n${DUST}\nvec2 gSlope = vec2(0.0);`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 p = vG.xz;
          float px = max(length(dFdx(p)), length(dFdy(p)));
          // (a turned copy of the plane for every other layer: turning the slope back is what "* TURN" does)
          vec3 c0 = craters(p, 7.3, 3.7, px); vec3 c1 = craters(TURN * p, 2.9, 11.2, px);
          vec3 c2 = craters(p, 1.13, 5.9, px); vec3 c3 = craters(TURN * p, 0.46, 8.4, px);
          vec2 g = c0.xy + c1.xy * TURN + c2.xy + c3.xy * TURN;
          float a = c0.z + c1.z + c2.z + c3.z;
          // soft lumps, then grit
          vec3 n0 = noiseD(p * 0.42); vec3 n1 = noiseD(TURN * p * 1.3 + 7.0); vec3 n2 = noiseD(p * 4.7 + 3.0); vec3 n3 = noiseD(TURN * p * 13.0);
          float f2 = 1.0 - smoothstep(0.25, 0.9, px * 4.7); float f3 = 1.0 - smoothstep(0.25, 0.9, px * 13.0);
          g += n0.yz * 0.16 + (n1.yz * TURN) * 0.2 + n2.yz * 0.17 * f2 + (n3.yz * TURN) * 0.2 * f3;
          a += (n0.x - 0.5) * 0.16 + (n1.x - 0.5) * 0.16 + (n2.x - 0.5) * 0.2 * f2 + (n3.x - 0.5) * 0.34 * f3;
          vec4 s0 = stones(p, 1.7, 2.3, px); vec4 s1 = stones(TURN * p, 0.62, 7.1, px);
          g = mix(mix(g, s0.xy, s0.w), s1.xy * TURN, s1.w);
          a += s0.z + s1.z;
          gSlope = g;
          diffuseColor.rgb *= clamp(1.0 + a, 0.45, 1.6);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          vec3 wn = inverseTransformDirection(normal, viewMatrix);
          wn = normalize(wn - vec3(gSlope.x, 0.0, gSlope.y) * max(wn.y, 0.0));
          normal = normalize((viewMatrix * vec4(wn, 0.0)).xyz);
        }`,
      );
    if (o.shade) {
      const chunk = THREE.ShaderChunk.lights_fragment_begin.replace('#if ( NUM_DIR_LIGHTS > 0 ) && defined( RE_Direct )', '#if 0');
      s.fragmentShader = s.fragmentShader.replace('#include <lights_fragment_begin>', chunk);
    }
  };
  m.customProgramCacheKey = () => `regolith|${o.shade ? 1 : 0}`;
  m.name = 'regolith';
  return m;
}
