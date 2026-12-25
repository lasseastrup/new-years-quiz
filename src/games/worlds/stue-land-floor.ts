import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { taper, type V3 } from '../../figures/shapes.ts';
import type { Hero } from './kit.ts';
import { lot, sheet, type Room, type RoomBox } from './stue-land-kit.ts';
import { WALL, WINDOWS } from './stue-land-plan.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The two things the players see most of: the parquet and the round rug.
//
//  The parquet is lacquered, so it mirrors the windows, the fire, the lamp and
//  the cake in long soft streaks. A real mirror would mean drawing the room
//  twice for each of the four players; instead every point of the floor works
//  out what it would see of the few things that shine, and looks at a small
//  floor plan (heights and soft shade) to find out what's in the way.
// ─────────────────────────────────────────────────────────────────────────────

/** The plan covers ±PLAN units, with SIDE × SIDE points. */
const PLAN = 72;
const SIDE = 240;
/** Heights are stored in steps of TALL / 255. */
const TALL = 40;

/** r = open sky (for soft shade), g = how high something stands here, b = light from the hall and from small candles, a = the underside of a roof. */
function plan(room: Room): THREE.DataTexture {
  const open = new Float32Array(SIDE * SIDE).fill(1);
  const high = new Float32Array(SIDE * SIDE);
  const hung = new Float32Array(SIDE * SIDE).fill(1e3);
  const hall = new Float32Array(SIDE * SIDE);
  const cell = (PLAN * 2) / SIDE;
  /** Go through all points within `reach` of a turned box: `d` = the distance to its outline (negative inside). */
  const around = (b: { x: number; z: number; hx: number; hz: number; rot: number }, reach: number, fn: (i: number, d: number) => void) => {
    const R = Math.hypot(b.hx, b.hz) + reach;
    const [c, s] = [Math.cos(b.rot), Math.sin(b.rot)];
    const lo = (v: number) => Math.max(0, Math.floor((v - R + PLAN) / cell));
    const hi = (v: number) => Math.min(SIDE - 1, Math.ceil((v + R + PLAN) / cell));
    for (let j = lo(b.z); j <= hi(b.z); j++)
      for (let i = lo(b.x); i <= hi(b.x); i++) {
        const [dx, dz] = [(i + 0.5) * cell - PLAN - b.x, (j + 0.5) * cell - PLAN - b.z];
        const u = Math.abs(dx * c - dz * s) - b.hx;
        const v = Math.abs(dx * s + dz * c) - b.hz;
        const d = Math.hypot(Math.max(u, 0), Math.max(v, 0)) + Math.min(Math.max(u, v), 0);
        if (d < reach) fn(j * SIDE + i, d);
      }
  };
  const stand = (b: { x: number; z: number; hx: number; hz: number; rot: number }, h: number) =>
    around(b, Math.min(26, h * 2.4 + 1, Math.max(b.hx, b.hz) * 7 + 1), (i, d) => {
      if (d <= 0.2) high[i] = Math.max(high[i], h);
      // a wall takes away the part of the sky behind it; a thin leg only a little
      const e = Math.max(d, 0.05);
      const wide = Math.min(1, (Math.max(b.hx, b.hz) * 1.6) / (e + 0.6));
      open[i] *= 1 - 0.5 * (1 - e / Math.hypot(e, h)) * wide;
    });
  const solid: RoomBox[] = [...room.info.boxes, ...room.bulk];
  for (const b of solid) if (b.y0 <= 0) stand(b, b.y1);
  for (const p of room.info.posts) stand({ x: p.x, z: p.z, hx: p.r * 0.85, hz: p.r * 0.85, rot: 0 }, p.h);
  for (const r of room.info.roofs)
    around(r, r.y * 3, (i, d) => {
      open[i] *= 1 - 0.5 * (1 - d / Math.hypot(d, r.y)) * 0.94;
      if (d < 0) hung[i] = Math.min(hung[i], r.y);
    });
  // the hall's light falls through the open door in a long wedge
  const lamp = [-1, WALL.s + 27];
  for (let j = 0; j < SIDE; j++)
    for (let i = 0; i < SIDE; i++) {
      const [x, z] = [(i + 0.5) * cell - PLAN, (j + 0.5) * cell - PLAN];
      const at = (wz: number) => lamp[0] + ((x - lamp[0]) * (lamp[1] - wz)) / (lamp[1] - z);
      const soft = 0.4 + (WALL.s - z) * 0.03;
      const s = (v: number, e: number) => THREE.MathUtils.smoothstep(v, e - soft, e + soft);
      hall[j * SIDE + i] = s(at(77), -1.4) * (1 - s(at(WALL.s), 6)) * Math.exp(-(WALL.s - z) / 62);
    }
  for (const l of room.lamps) around({ x: l.p.x, z: l.p.z, hx: 0.1, hz: 0.1, rot: 0 }, l.r * 2.4, (i, d) => {
    hall[i] = Math.min(1, hall[i] + Math.exp(-((d / l.r) ** 2) * 1.6) * l.k * 0.8);
  });
  const data = new Uint8Array(SIDE * SIDE * 4);
  for (let i = 0; i < SIDE * SIDE; i++) {
    data[i * 4] = Math.round(open[i] * 255);
    data[i * 4 + 1] = Math.min(255, Math.round((high[i] / TALL) * 255));
    data[i * 4 + 2] = Math.round(hall[i] * 255);
    data[i * 4 + 3] = Math.min(255, Math.round((hung[i] / TALL) * 255));
  }
  const t = new THREE.DataTexture(data, SIDE, SIDE, THREE.RGBAFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

export interface Shine {
  uTime: THREE.IUniform<number>;
  /** The television's light right now. */
  uTv: THREE.IUniform<THREE.Color>;
  /** A rocket outside. */
  uFlash: THREE.IUniform<THREE.Color>;
  uPlan: THREE.IUniform<THREE.Texture | null>;
}

const f1 = (v: number) => v.toFixed(2);

/** Herringbone parquet, 12 × 3 units a plank; no two planks look the same. */
export function lacquer(room: Room, shine: Shine): THREE.Material {
  const map = (shine.uPlan.value = plan(room));
  room.bin.push(map);
  const m = new THREE.MeshStandardMaterial({ roughness: 0.5 });
  m.name = 'parquet';
  const w = WINDOWS;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, shine);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vFw;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvFw = (modelMatrix * vec4(position, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        /* glsl */ `#include <common>
        varying vec3 vFw; uniform sampler2D uPlan; uniform float uTime; uniform vec3 uTv; uniform vec3 uFlash;
        ${MAT_NOISE}
        vec4 fPlan(vec2 p) { return texture2D(uPlan, p / ${f1(PLAN * 2)} + 0.5); }
        /** How much of a bright rectangle (b = x0, x1, y0, y1) a ray hits; the lacquer isn't perfectly even, so far things blur, mostly up and down. */
        float fRect(vec2 p, vec4 b, float s) {
          vec2 e = vec2(s, s * 2.6);
          return smoothstep(b.x - e.x, b.x + e.x, p.x) * (1.0 - smoothstep(b.y - e.x, b.y + e.x, p.x)) * smoothstep(b.z - e.y, b.z + e.y, p.y) * (1.0 - smoothstep(b.w - e.y, b.w + e.y, p.y));
        }
        vec3 fRoom(vec3 o, vec3 r) {
          vec3 c = vec3(0.045, 0.03, 0.022);
          if (r.z < -0.02) {
            float t = (${f1(WALL.n)} - o.z) / r.z; vec3 p = o + r * t; float s = 0.8 + t * 0.028;
            float win = fRect(p.xy, vec4(${f1(w.x[0] - w.hw)}, ${f1(w.x[0] + w.hw)}, ${f1(w.y0)}, ${f1(w.y1)}), s) + fRect(p.xy, vec4(${f1(w.x[1] - w.hw)}, ${f1(w.x[1] + w.hw)}, ${f1(w.y0)}, ${f1(w.y1)}), s) + fRect(p.xy, vec4(${f1(w.x[2] - w.hw)}, ${f1(w.x[2] + w.hw)}, ${f1(w.y0)}, ${f1(w.y1)}), s);
            c += (vec3(0.16, 0.24, 0.62) + uFlash) * win;
            // (the mirror ball in the middle window)
            c += vec3(0.55, 0.6, 0.95) * (1.0 - smoothstep(3.5, 6.5 + s, length(p.xy - vec2(${f1(w.x[1])}, ${f1(w.y0 + 32)}))));
          } else if (r.z > 0.02) {
            float t = (${f1(WALL.s - 8)} - o.z) / r.z; vec3 p = o + r * t; float s = 0.8 + t * 0.03;
            c += uTv * fRect(p.xy, vec4(23.0, 77.0, 18.5, 50.5), s);
            c += vec3(1.3, 0.72, 0.28) * fRect(p.xy, vec4(-1.0, 6.5, -4.0, 62.0), s);
          }
          if (r.x > 0.02) {
            float t = (${f1(WALL.e - 13)} - o.x) / r.x; vec3 p = o + r * t; float s = 0.8 + t * 0.03;
            float fl = 0.85 + 0.15 * sin(uTime * 9.0) * sin(uTime * 5.7);
            c += (vec3(2.4, 0.78, 0.13) * fRect(p.zy, vec4(-15.0, 15.0, 2.0, 24.0), s) + vec3(0.32, 0.07, 0.01) * fRect(p.zy, vec4(-21.0, 21.0, 0.0, 36.0), s * 2.0)) * fl;
          } else if (r.x < -0.02) {
            // the cake: ring upon ring, with a string of lights around it
            vec2 T = vec2(-76.0, 4.0) - o.xz; float L = dot(r.xz, r.xz); float t = dot(T, r.xz) / L;
            vec3 p = o + r * t; float d = length(p.xz - vec2(-76.0, 4.0)); float R = 20.0 - (p.y - 15.0) * 0.267;
            float in_ = (1.0 - smoothstep(R * 0.86, R + 1.4, d)) * smoothstep(13.0, 17.0, p.y) * step(p.y, 72.0) * step(0.0, t);
            float side = dot(vec2(-r.z, r.x) / sqrt(L), p.xz - vec2(-76.0, 4.0));
            float spark = smoothstep(0.55, 0.95, mNoise(vec2(side * 0.34, p.y * 0.2)));
            c = mix(c, vec3(0.36, 0.19, 0.075) * (0.8 + 0.2 * sin(p.y * 2.03)) + vec3(1.2, 0.6, 0.2) * spark, in_);
          }
          // the lamp
          vec3 l = vec3(-88.0, 47.0, 34.0) - o; float t = dot(l, r); float d = length((o + r * t - vec3(-88.0, 47.0, 34.0)) * vec3(1.0, 0.45, 1.0));
          c += vec3(1.7, 0.85, 0.3) * (1.0 - smoothstep(5.0, 13.0 + t * 0.02, d)) * step(0.0, t);
          return c;
        }`,
      )
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        vec4 fSpot = fPlan(vFw.xz);
        vec3 fLot; vec2 fTilt; float fGap;
        {
          // which plank of the herringbone is this, and where on it are we? (q = along it 0–12, across it 0–3)
          vec2 c = floor(vFw.xz / 3.0); vec2 f = vFw.xz - c * 3.0; float k = mod(c.x + c.y + 1.0, 8.0);
          bool lies = k < 3.5;
          vec2 id = lies ? vec2(c.x - k, c.y) : vec2(c.x + 0.5, c.y + 7.0 - k);
          vec2 q = lies ? vec2(k * 3.0 + f.x, f.y) : vec2((7.0 - k) * 3.0 + 3.0 - f.y, f.x);
          fLot = vec3(mHash(id), mHash(id + 37.0), mHash(id + 71.0));
          float w = max(fwidth(vFw.x), fwidth(vFw.z));
          float near = 1.0 - smoothstep(0.02, 0.11, w); float mid = 1.0 - smoothstep(0.1, 0.5, w);
          // oak: long flames from the year rings, fibres, and small dark pores
          vec2 s = vec2(q.x + fLot.x * 90.0, q.y + fLot.y * 40.0);
          float bend = (mNoise(vec2(s.x * 0.22, fLot.z * 30.0)) - 0.5) * 2.4 + (mNoise(s * vec2(0.5, 0.9)) - 0.5) * 0.7;
          float ring = abs(fract((s.y + bend) * (1.1 + fLot.y * 0.9)) - 0.5) * 2.0;
          float fibre = mNoise(s * vec2(0.55, 9.0)) * 0.6 + mNoise(s * vec2(1.3, 23.0)) * 0.4;
          float pore = smoothstep(0.7, 0.86, mNoise(s * vec2(1.7, 19.0))) * smoothstep(0.25, 0.7, ring);
          vec3 light = mix(vec3(0.33, 0.158, 0.06), vec3(0.235, 0.098, 0.034), fLot.x);
          light = mix(light, vec3(0.3, 0.115, 0.045), fLot.y * 0.6);
          vec3 wood = light * (1.0 + (ring - 0.5) * 0.42 * mid + (fibre - 0.5) * 0.75 * mix(0.25, 1.0, near));
          wood *= 1.0 - pore * 0.42 * near;
          // years of feet and toys
          float worn = mNoise(vFw.xz * 0.045 + 3.0) * 0.6 + mNoise(vFw.xz * 0.13) * 0.4;
          wood *= 0.8 + 0.4 * worn;
          float e = min(min(q.y, 3.0 - q.y), min(q.x, 12.0 - q.x));
          fGap = (1.0 - smoothstep(0.035, 0.035 + w, e));
          diffuseColor.rgb = wood * (1.0 - 0.86 * fGap * mix(0.45, 1.0, near)) * (1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.16, e)) * near);
          fTilt = (fLot.yz - 0.5) * 0.02 + (vec2(mNoise(vFw.xz * 0.55), mNoise(vFw.zx * 0.55 + 20.0)) - 0.5) * 0.028;
          fTilt += (fibre - 0.5) * 0.012 * near;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = 0.42 + 0.22 * fLot.z + 0.4 * fGap;')
      .replace(
        '#include <aomap_fragment>',
        /* glsl */ `
        {
          reflectedLight.indirectDiffuse *= fSpot.r;
          #ifndef USE_SHADOWMAP
            // (the simplest setting has no shadows: at least it's dark under the furniture)
            reflectedLight.directDiffuse *= 0.16 + 0.84 * fSpot.r * fSpot.r; reflectedLight.directSpecular *= fSpot.r * fSpot.r;
          #endif
          reflectedLight.indirectSpecular *= 0.16 * fSpot.r;
          // what the lamp, the cake, the hall and the television add close by
          vec2 a = vFw.xz - vec2(-88.0, 34.0); vec2 b = vFw.xz - vec2(-76.0, 4.0); vec2 tv = vFw.xz - vec2(50.0, 88.0);
          vec3 near = vec3(1.0, 0.56, 0.24) * exp(-dot(a, a) / 1300.0) * 1.5 + vec3(1.0, 0.6, 0.24) * exp(-dot(b, b) / 1500.0) * 0.5;
          near += vec3(1.0, 0.62, 0.28) * fSpot.b * 1.35 / (0.35 + 0.65 * fSpot.r) + uTv * exp(-dot(tv, tv) / 1900.0) * 1.1;
          reflectedLight.indirectDiffuse += diffuseColor.rgb * near * (0.35 + 0.65 * fSpot.r);
          // the mirror in the lacquer
          vec3 v = normalize(cameraPosition - vFw);
          vec3 r = reflect(-v, normalize(vec3(fTilt.x, 1.0, fTilt.y)));
          r.y = max(r.y, 0.004);
          float F = 0.03 + 0.97 * pow(1.0 - clamp(v.y, 0.0, 1.0), 5.0);
          float hid = 0.0; float t = 0.7;
          for (int i = 0; i < 13; i++) {
            vec3 q = vFw + r * t; vec4 h = fPlan(q.xz);
            float top = h.g * ${f1(TALL)}; float under = h.a * ${f1(TALL)};
            hid = max(hid, smoothstep(-0.25 - t * 0.02, 0.25 + t * 0.02, top - q.y));
            hid = max(hid, smoothstep(under - 1.0, under + 1.0, q.y) * step(h.a, 0.98) * step(q.y, 34.0));
            t = t * 1.38 + 0.35;
          }
          vec3 seen = mix(fRoom(vFw, r), vec3(0.05, 0.034, 0.024), hid);
          reflectedLight.indirectSpecular += seen * F * (0.72 + 0.28 * fLot.z) * (0.4 + 0.6 * fSpot.r) * (1.0 - 0.9 * fGap);
        }`,
      );
  };
  m.customProgramCacheKey = () => 'stue-parquet';
  return m;
}

// ───────────────────────────── the rug ─────────────────────────────

/** The pattern is worked out stitch by stitch, so it's a real woven rug from two centimetres and a clean ornament from across the room. */
const RUG = /* glsl */ `
  const vec3 rPlum = vec3(0.19, 0.03, 0.2); const vec3 rBlue = vec3(0.02, 0.045, 0.15); const vec3 rCream = vec3(0.6, 0.47, 0.3); const vec3 rGold = vec3(0.52, 0.25, 0.045); const vec3 rSea = vec3(0.03, 0.14, 0.19); const vec3 rPink = vec3(0.45, 0.05, 0.22);
  float rIn(float d, float a) { return (1.0 - smoothstep(-a, a, d)); }
  /** The nearest of n equal slices of a ring: x = along the ring, y = outwards. */
  vec2 rSlice(vec2 p, float n, float at, float turn) {
    float a = atan(p.x, p.y) / 6.28318 * n + turn; float r = length(p);
    return vec2((fract(a) - 0.5) / n * 6.28318 * r, r - at);
  }
  float rStar(vec2 q, float r) { q = abs(q); vec2 e = abs(vec2(q.x + q.y, q.x - q.y)) * 0.7071; return min(max(q.x * 2.4 + q.y, q.y * 2.4 + q.x) - r * 1.55, max(e.x * 2.4 + e.y, e.y * 2.4 + e.x) - r * 1.15) * 0.4; }
  float rHeart(vec2 q, float s) { q /= s; q.x = abs(q.x); q.y += 0.32; float d = q.x + q.y > 1.0 ? length(q - vec2(0.25, 0.75)) - 0.3536 : min(length(q - vec2(0.0, 1.0)), length(q - 0.5 * max(q.x + q.y, 0.0))) * sign(q.x - q.y); return d * s; }
  float rLeaf(vec2 q, float w, float h) { return (length(vec2(abs(q.x) + (h * h - w * w) / (2.0 * w), q.y)) - (h * h + w * w) / (2.0 * w)); }
  vec3 rPattern(vec2 p, float a) {
    float r = length(p); vec3 c = rPlum;
    // the middle: a big flower
    c = mix(c, rBlue, rIn(r - 11.4, a));
    vec2 q = rSlice(p, 12.0, 6.4, 0.0); c = mix(c, rGold, rIn(rLeaf(q, 1.35, 4.3), a)); c = mix(c, rPlum, rIn(rLeaf(q, 0.75, 3.1), a));
    q = rSlice(p, 12.0, 8.6, 0.5); c = mix(c, rCream, rIn(rLeaf(q, 0.7, 1.7), a));
    c = mix(c, rCream, rIn(abs(r - 11.4) - 0.3, a)); c = mix(c, rGold, rIn(abs(r - 12.3) - 0.22, a));
    // the plum field with leaves in two directions
    q = rSlice(p, 18.0, 16.0, 0.0); c = mix(c, rSea, rIn(rLeaf(q, 1.5, 3.3), a)); c = mix(c, rCream, rIn(rLeaf(q, 1.0, 2.6), a)); c = mix(c, rPlum, rIn(rLeaf(q, 0.42, 1.9), a));
    q = rSlice(p, 18.0, 14.4, 0.5); c = mix(c, rGold, rIn(length(q) - 0.62, a)); q.y -= 2.6; c = mix(c, rGold, rIn(rLeaf(q, 0.5, 1.5), a));
    // stars and hearts take turns
    c = mix(c, rBlue, rIn(abs(r - 22.1) - 2.35, a));
    q = rSlice(p, 24.0, 22.1, 0.0); c = mix(c, rCream, rIn(rStar(q, 1.75), a)); c = mix(c, rPlum, rIn(length(q) - 0.52, a));
    q = rSlice(p, 24.0, 21.9, 0.5); c = mix(c, rPink, rIn(rHeart(q, 1.7), a));
    c = mix(c, rGold, rIn(abs(r - 19.75) - 0.24, a)); c = mix(c, rCream, rIn(abs(r - 24.45) - 0.2, a));
    // teeth along the edge
    q = rSlice(p, 84.0, 25.6, 0.0); c = mix(c, rCream, rIn(abs(q.x) * 1.35 + q.y - 0.55, a) * step(24.6, r));
    c = mix(c, rBlue, rIn(26.55 - r, a));
    return c;
  }`;

export function rug(room: Room, h: Hero): void {
  const { ctx } = room;
  const R = h.scale ?? 27;
  const m = new THREE.MeshStandardMaterial({ roughness: 1 });
  m.name = 'rug';
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vRug;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvRug = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vRug;\n${MAT_NOISE}\n${RUG}\nfloat rH = 0.5; float rNear = 1.0;`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        {
          vec2 p = vRug.xz * ${f1(27)} / ${f1(R)};
          float w = max(fwidth(p.x), fwidth(p.y));
          // rows of loops, each one colour, pushed a little to the side like hand-made ones
          const float C = 0.34;
          vec2 q = p / C; q.x += 0.5 * mod(floor(q.y), 2.0);
          vec2 id = floor(q); vec2 f = fract(q) - 0.5;
          vec2 at = (id + 0.5) * C; at.x -= 0.5 * C * mod(id.y, 2.0);
          rNear = 1.0 - smoothstep(0.35, 0.9, w / C);
          vec3 fine = rPattern(at + (vec2(mHash(id), mHash(id + 9.0)) - 0.5) * 0.12, 0.02);
          vec3 even = rPattern(p, max(w, 0.05));
          float lot = mHash(id + 3.0);
          // a loop of soft yarn: no hard edge between it and the next, and you see its threads
          float yarn = mNoise(vec2(f.x * 5.0 + f.y * 9.0 + lot * 40.0, f.y * 3.0 - f.x * 2.0 + lot * 70.0));
          rH = clamp(1.0 - dot(f * vec2(1.25, 1.5), f * vec2(1.25, 1.5)), 0.0, 1.0) * 0.8 + yarn * 0.34;
          vec3 c = mix(even, fine * (0.76 + 0.3 * rH) * (0.9 + 0.2 * lot) * (0.88 + 0.24 * yarn), rNear);
          float worn = mNoise(p * 0.16 + 4.0) * 0.6 + mNoise(p * 0.5) * 0.4;
          diffuseColor.rgb = c * (0.8 + 0.34 * worn);
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        /* glsl */ `
        {
          float h = rH * 0.062 * rNear;
          vec3 sx = dFdx(-vViewPosition); vec3 sy = dFdy(-vViewPosition);
          vec3 r1 = cross(sy, normal); vec3 r2 = cross(normal, sx); float det = dot(sx, r1);
          vec3 b = abs(det) * normal - sign(det) * (dFdx(h) * r1 + dFdy(h) * r2);
          float l = dot(b, b); if (l > 1e-26) normal = b * inversesqrt(l);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        {
          // wool catches the light from behind at its edge
          float f = pow(1.0 - clamp(dot(normalize(vViewPosition), normalize(vNormal)), 0.0, 1.0), 3.0);
          outgoingLight += diffuseColor.rgb * f * vec3(0.16, 0.13, 0.12);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'stue-rug';
  const g = new THREE.LatheGeometry([[R, 0], [R, 0.16], [R - 0.12, 0.34], [R - 0.5, 0.42], [R * 0.5, 0.42], [0.001, 0.42]].map(([x, y]) => new THREE.Vector2(x, y)), 96);
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'rug';
  mesh.position.set(h.x, h.y ?? 0, h.z);
  mesh.rotation.y = h.rot ?? 0;
  mesh.userData.noCast = true;
  ctx.add(mesh);
  // the fringes: bundles of woollen threads that lie as they fell, cut by somebody with a steady hand and a small glass of port
  const n = 168;
  const THREADS = 10;
  const deep: number[] = [];
  const cords = room.many(
    (f) => {
      const { matte } = f.room.m;
      let k = 0;
      f.add(matte, sheet(THREADS * 2, 4, (u, v): V3 => {
        const t = u * THREADS;
        const i = Math.min(THREADS - 1, Math.floor(t + 1e-6));
        // every other row of points lies in the groove between two threads
        const top = Math.sin((t - i) * Math.PI);
        deep.push(top);
        const long = 1.75 + lot(i + 11) * 0.7 - Math.abs(u - 0.5) * 0.5;
        const wide = 0.44 + 0.62 * Math.sin(Math.min(1, v * 1.5) * 1.5);
        return [(0.5 - u) * wide + Math.sin(v * 3.1 + i * 2.3) * 0.075 * v, 0.05 + (1 - v) * 0.17 + top * 0.075, 0.28 + v * long];
      }), (_x, _y, z, out) => out.setScalar((0.56 + 0.44 * deep[k++]) * (0.84 + 0.08 * z)));
      f.add(matte, taper([[0, 0.24, -0.5], [0, 0.22, 0.2]], [0.17, 0.2], 5, 2), '#e6e0d4');
      f.add(matte, new THREE.SphereGeometry(0.25, 7, 5), '#ffffff', [0, 0.2, 0.32]);
    },
    [...Array(n).keys()].map((i) => {
      const a = ((i + lot(i) * 0.4) / n) * Math.PI * 2;
      return { x: h.x + Math.sin(a) * (R - 0.1), y: h.y ?? 0, z: h.z + Math.cos(a) * (R - 0.1), rot: a + (lot(i + 300) - 0.5) * 0.3, scale: 0.86 + lot(i + 600) * 0.26, sx: 0.9 + lot(i + 900) * 0.3 };
    }),
    ['#cdb88f', '#bda77d', '#d8c49c'].map((c) => new THREE.Color(c)),
  );
  cords.userData.noCast = true;
  ctx.add(cords);
}
