import * as THREE from 'three';
import { NOISE3 } from './fur.ts';
import { quality } from './quality.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What things are made of. A plain material gets the small details that make
//  it look like wood, cloth, stone, bark, sand … – worked out in the shader at
//  every point, so it's as sharp close up as it is far away and needs no
//  pictures. It can also have snow lying on top.
// ─────────────────────────────────────────────────────────────────────────────

export type Grain = 'none' | 'cloth' | 'wood' | 'stone' | 'bark' | 'sand' | 'plaster' | 'sugar' | 'metal' | 'knit' | 'leaf';

export interface SurfaceOpts {
  grain?: Grain;
  /** How big the pattern is: 1 = suits a thing the size of a figure; 2 = twice as big. */
  size?: number;
  /** How deep it is. */
  bump?: number;
  /** How much the colour varies (0–1). */
  tint?: number;
  /** How much the shine varies (0–1). */
  shine?: number;
  /** Snow on everything that faces up: 0 = none, 1 = thick. */
  snow?: number;
  /** Soft light from the edge, and how much light passes into the shadow side. */
  rim?: THREE.ColorRepresentation;
  rimK?: number;
  wrap?: number;
  /** Sways in the wind: how much, at one unit above the thing's own floor (grows with the height). */
  sway?: number;
  /** The pattern is fixed in the world, not on the thing (for a ground of several pieces). */
  world?: boolean;
}

/** Shared by everything that sways: call `windTime(t)` once per frame. */
const WIND = { uWind: { value: new THREE.Vector4(0, 1, 0.35, 0) } };
export function windTime(t: number, strength = 1): void {
  WIND.uWind.value.x = t;
  WIND.uWind.value.w = strength;
}
export const wind = WIND;

/**
 * How many times a pattern is worked out for each pixel. With 3 it's also done one pixel to the right and one
 * pixel up, which gives every pixel its own slope. With 1 the slope is what dFdx says, and that's the same for
 * two by two pixels: faster, but wood, knitting and brushed steel look as if they were made of small squares.
 */
export const SLOPES = { value: 3 };
const slopes = () => void (SLOPES.value = quality.tier.ao ? 3 : 1);
slopes();
quality.onChange(slopes);

/** Bend a surface by a height that is only known point by point (the names can't clash with three's). */
export const BUMP = /* glsl */ `
  // (dh = how much higher it is one pixel to the right, and one pixel up)
  vec3 sBump(vec3 pos, vec3 n, vec2 dh) {
    vec3 sx = dFdx(pos); vec3 sy = dFdy(pos);
    vec3 r1 = cross(sy, n); vec3 r2 = cross(n, sx);
    float det = dot(sx, r1);
    vec3 g = sign(det) * (dh.x * r1 + dh.y * r2);
    // on the very edge of a triangle there may be nothing to measure (0/0 would leave a hole in the picture)
    vec3 b = abs(det) * n - g;
    float l = dot(b, b);
    return l > 1e-26 ? b * inversesqrt(l) : n;
  }
  vec3 sBump(vec3 pos, vec3 n, float h, float k) { return sBump(pos, n, vec2(dFdx(h), dFdy(h)) * k); }
`;

/**
 * Each pattern: from the point `p` and the way the surface faces `n`, a height
 * `h` (0–1) and a tint `t` (−1 … 1). `nz(q, f)` is noise that calms down to
 * grey by itself when it gets finer than the pixels (`f` = its frequency).
 */
const GRAIN: Record<Exclude<Grain, 'none'>, { scale: number; code: string }> = {
  cloth: {
    scale: 9,
    code: `
      vec3 s = sin(p * 6.2832) * fine(3.4); vec3 w = abs(n);
      h = 0.5 + 0.5 * (w.z * s.x * s.y + w.x * s.y * s.z + w.y * s.x * s.z);
      h = h * 0.75 + nz(p * 1.7, 1.7) * 0.25;
      t = (nz(p * 0.12, 0.12) - 0.5) * 1.6 + (h - 0.5) * 0.8;`,
  },
  knit: {
    scale: 3.2,
    code: `
      vec3 w = abs(n);
      vec2 q = w.y > w.x && w.y > w.z ? p.xz : (w.x > w.z ? p.zy : p.xy);
      float u = fract(q.x) - 0.5;
      float v = fract(q.y + abs(u) * 0.9) - 0.5;
      h = mix(0.55, (1.0 - smoothstep(0.05, 0.5, abs(u) * 1.1)) * (1.0 - smoothstep(0.12, 0.5, abs(v))), fine(1.7));
      t = (h - 0.6) * 1.3 + (nz(p * 0.3, 0.3) - 0.5) * 0.5;`,
  },
  wood: {
    scale: 1,
    code: `
      vec3 q = p + vec3(0.0, nz(p * vec3(0.12, 0.5, 0.5), 0.5) * 1.5, nz(p * vec3(0.1, 0.4, 0.4) + 9.0, 0.4) * 1.5);
      float r = length(q.yz * vec2(1.0, 0.75)) * 1.5;
      float ring = mix(0.5, smoothstep(0.1, 0.9, abs(fract(r) - 0.5) * 2.0), fine(1.5));
      float fibre = nz(p * vec3(0.5, 9.0, 9.0), 9.0) * 0.6 + nz(p * vec3(1.1, 21.0, 21.0), 21.0) * 0.4;
      h = ring * 0.3 + fibre * 0.7;
      t = (ring - 0.5) * 0.7 + (fibre - 0.5) * 1.3 + (nz(p * 0.35, 0.35) - 0.5) * 0.4;`,
  },
  stone: {
    scale: 0.9,
    code: `
      h = nz(p, 1.0) * 0.44 + nz(p * 2.3 + 5.0, 2.3) * 0.28 + nz(p * 5.7 + 11.0, 5.7) * 0.18 + nz(p * 13.0, 13.0) * 0.1;
      float crack = (1.0 - smoothstep(0.0, 0.03, abs(nz(p * 0.7 + 20.0, 0.7) - 0.5))) * fine(4.0) * smoothstep(0.4, 0.6, nz(p * 0.4 + 40.0, 0.4));
      h -= crack * 0.3;
      t = (h - 0.5) * 1.8 - crack * 0.6;`,
  },
  bark: {
    scale: 1.6,
    code: `
      float a = nz(p * vec3(2.6, 0.45, 2.6), 2.6); float b = nz(p * vec3(7.0, 1.2, 7.0) + 3.0, 7.0);
      float ridge = 1.0 - abs(a - 0.5) * 2.6;
      h = ridge * 0.65 + b * 0.35;
      t = (h - 0.55) * 1.8;`,
  },
  sand: {
    scale: 1,
    code: `
      float w = sin(p.x * 1.9 + p.z * 0.7 + mNoise3(p * 0.35) * 7.0) * 0.5 * fine(0.7) + 0.5;
      float g = nz(p * 17.0, 17.0); float f = nz(p * 41.0, 41.0);
      h = w * 0.42 + nz(p * 1.4, 1.4) * 0.3 + g * 0.16 + f * 0.12;
      t = (nz(p * 0.6, 0.6) - 0.5) * 0.7 + (g - 0.5) * 0.5 + (f - 0.5) * 0.9 + (w - 0.5) * 0.18;`,
  },
  plaster: {
    scale: 2,
    code: `
      h = nz(p * 1.3, 1.3) * 0.5 + nz(p * 4.1, 4.1) * 0.3 + nz(p * 11.0, 11.0) * 0.2;
      t = (nz(p * 0.4, 0.4) - 0.5) * 0.9 + (h - 0.5) * 0.4;`,
  },
  sugar: {
    scale: 14,
    code: `
      float c = mHash3(floor(p)); vec3 f = fract(p) - 0.5;
      h = mix(0.35, (1.0 - smoothstep(0.12, 0.55, length(f))) * step(0.35, c), fine(1.2));
      t = h * 0.9 - 0.3;`,
  },
  metal: {
    scale: 3,
    code: `
      float s = nz(p * vec3(0.7, 24.0, 24.0), 24.0);
      h = s * 0.7 + nz(p * 2.0, 2.0) * 0.3;
      t = (nz(p * 0.8, 0.8) - 0.5) * 0.8 + (s - 0.5) * 0.35;`,
  },
  leaf: {
    scale: 2.2,
    code: `
      h = nz(p * 2.2, 2.2) * 0.6 + nz(p * 6.0, 6.0) * 0.4;
      t = (nz(p * 0.5, 0.5) - 0.5) * 1.4 + (h - 0.5) * 0.7;`,
  },
};

const WRAPPED = new WeakSet<THREE.Material>();

/** Make a standard (or physical) material out of something. Returns the same material. */
export function surface<T extends THREE.MeshStandardMaterial>(m: T, o: SurfaceOpts): T {
  if (WRAPPED.has(m)) throw new Error('surface(): already made of something');
  WRAPPED.add(m);
  const kind = o.grain ?? 'none';
  const g = kind === 'none' ? null : GRAIN[kind];
  const snow = o.snow ?? 0;
  const rim = new THREE.Color(o.rim ?? '#cfe0ff').multiplyScalar(o.rimK ?? 0);
  const n = (v: number) => v.toFixed(3);
  const scale = g ? g.scale / (o.size ?? 1) : 1;
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before?.call(m, s, r);
    s.uniforms.uSRim = { value: rim };
    s.uniforms.uWind = WIND.uWind;
    s.uniforms.uSlopes = SLOPES;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform vec4 uWind;\nvarying vec3 vSP; varying vec3 vSN; varying vec3 vSW;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          mat4 sm = modelMatrix;
          #ifdef USE_INSTANCING
            sm = modelMatrix * instanceMatrix;
          #endif
          vSP = position;
          vSN = objectNormal;
          vec3 wn = normalize(mat3(sm) * objectNormal);
          vec3 up = normalize((vec4(0.0, 1.0, 0.0, 0.0) * sm).xyz);
          ${snow > 0 ? `transformed += up * smoothstep(0.35, 0.95, wn.y) * ${n(0.16 * snow)};` : ''}
          ${
            o.sway
              ? `vec3 o0 = (sm * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
          float hgt = max(0.0, position.y);
          float gust = sin(uWind.x * 1.3 + o0.x * 0.17 + o0.z * 0.11) * 0.6 + sin(uWind.x * 2.9 + o0.x * 0.5 + o0.z * 0.7) * 0.4;
          float lean = ${n(o.sway)} * hgt * hgt * uWind.w * (0.45 + gust);
          vec3 dir = (vec4(uWind.y, 0.0, uWind.z, 0.0) * sm).xyz;
          transformed += normalize(dir) * lean;`
              : ''
          }
          vSW = wn;
          ${o.world ? 'vSP = (sm * vec4(position, 1.0)).xyz; vSN = wn;' : ''}
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform vec3 uSRim; uniform int uSlopes;\nvarying vec3 vSP; varying vec3 vSN; varying vec3 vSW;\n${NOISE3}\n${BUMP}\nfloat sH = 0.5; float sT = 0.0; float sSnow = 0.0; float sW = 0.0; vec2 sD = vec2(0.0);
      float fine(float f) { return 1.0 - smoothstep(0.3, 0.95, sW * f); }
      float nz(vec3 q, float f) { float k = fine(f); return k <= 0.0 ? 0.5 : mix(0.5, mNoise3(q), k); }`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          ${
            g
              ? `vec3 at = vSP * ${n(scale)}; vec3 n = normalize(vSN);
          vec3 ax = dFdx(at); vec3 ay = dFdy(at);
          sW = max(fwidth(at.x), max(fwidth(at.y), fwidth(at.z)));
          for (int i = 0; i < uSlopes; i++) {
            vec3 p = i == 0 ? at : (i == 1 ? at + ax : at + ay);
            float h = 0.5; float t = 0.0;
            ${g.code}
            if (i == 0) { sH = h; sT = t; } else if (i == 1) sD.x = h - sH; else sD.y = h - sH;
          }
          vec2 rough = vec2(dFdx(sH), dFdy(sH));
          if (uSlopes < 3) sD = rough;
          diffuseColor.rgb *= 1.0 + sT * ${n((o.tint ?? 0.3) * 0.5)};`
              : ''
          }
          ${
            snow > 0
              ? `float sn = mNoise3(vSP * 1.7) * 0.6 + mNoise3(vSP * 6.0) * 0.4;
          sSnow = smoothstep(0.62, 0.78, normalize(vSW).y * 0.8 + sn * 0.42 + ${n((snow - 1) * 0.25)});
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.80, 0.87, 0.98), sSnow);`
              : ''
          }
        }`,
      )
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = clamp(roughnessFactor + sT * ${n((o.shine ?? 0.2) * 0.5)}, 0.05, 1.0);\nroughnessFactor = mix(roughnessFactor, 0.9, sSnow);`)
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        ${g ? `normal = sBump(-vViewPosition, normal, (sD * (1.0 - sSnow) - sH * vec2(dFdx(sSnow), dFdy(sSnow))) * ${n(((o.bump ?? 1) * 0.055 * (o.size ?? 1) * 9) / g.scale)});` : ''}`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          float f = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.6);
          outgoingLight += uSRim * f * (0.35 + 0.65 * diffuseColor.rgb) * (0.4 + 0.6 * clamp(normalize(vSW).y + 0.4, 0.0, 1.0));
          outgoingLight += diffuseColor.rgb * ${n(o.wrap ?? 0)};
          ${snow > 0 ? 'outgoingLight += sSnow * diffuseColor.rgb * vec3(0.03, 0.05, 0.1);' : ''}
        }
        #include <opaque_fragment>`,
      );
  };
  const key = `surface|${kind}|${n(scale)}|${n(o.bump ?? 1)}|${n(o.tint ?? 0.3)}|${n(o.shine ?? 0.2)}|${n(snow)}|${n(o.wrap ?? 0)}|${n(o.sway ?? 0)}|${o.world ? 1 : 0}`;
  m.customProgramCacheKey = () => key;
  return m;
}
