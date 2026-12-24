import * as THREE from 'three';
import { NOISE3 } from '../../engine/gfx/fur.ts';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { BUMP, wind } from '../../engine/gfx/surface.ts';
import type { Rng } from '../kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SNOW – what Skoven is made of. One material for everything the snow lies on
//  (white paint = snow: it glitters, and the shade in it is blue; dark paint =
//  the needles, bark or stone underneath), a small kit for soft shapes, and
//  everything that floats: flakes, powder, smoke and the halos around lights.
// ─────────────────────────────────────────────────────────────────────────────

/** Snow in the shade between two branches, and in the light. */
export const SNOW = '#e6eefc';
export const SNOW_SHADE = '#c3d0ee';

/** The lanterns, all together, flicker a little: one number for the whole forest. */
export const lampFlicker = { value: 1 };
/** Candlelight. Yellower than a candle really is: on snow that is blue from the moon, orange turns pink. */
export const CANDLE = '#ffc06a';
const WARM = { value: new THREE.Color(CANDLE) };
/** The brightest candlelight the plan can hold. */
export const PLAN_LIGHT = 4;

/** The snow seen from straight above (a landscape has one, see skov-forest.ts): red = candlelight, green = the moon's shadows, blue = the dark right under things. */
export interface PlanUniforms {
  uPlan: { value: THREE.Texture };
  /** Its corner, and 1 / its width. */
  uBox: { value: THREE.Vector4 };
}

/** An empty one: no lanterns, no shadows. */
export function blankPlan(): PlanUniforms {
  const t = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  t.needsUpdate = true;
  return { uPlan: { value: t }, uBox: { value: new THREE.Vector4() } };
}

export interface WinterOpts {
  /**
   * Where the light of the lanterns comes from. 'points': it was worked out
   * beforehand and lies in the attribute `lit` (things that stand still).
   * 'lamp': every tree knows its nearest lantern (instanced attribute `lamp`:
   * where it is, and how strong).
   */
  lit: 'points' | 'lamp';
  /** The ground: snow all over, with ripples from the wind, and what the plan says about light and shade. */
  ground?: PlanUniforms;
  /** Snow settles by itself on what faces up (for things whose paint knows nothing about snow, like logs). */
  settles?: boolean;
  /** Leans in the wind: how much, one unit above its foot. */
  sway?: number;
  twoSided?: boolean;
  /** How much it glitters (1 = as snow on a cold night). */
  glitter?: number;
  /** How bright it is when it's so far away that the night has swallowed it (1 = like the snow on the hills). */
  far?: number;
}

/** Everything with snow on it. */
export function winter(o: WinterOpts): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: o.twoSided ? THREE.DoubleSide : THREE.FrontSide });
  m.name = 'snow';
  const ground = !!o.ground;
  const n = (v: number) => v.toFixed(5);
  m.onBeforeCompile = (s) => {
    s.uniforms.uWind = wind.uWind;
    s.uniforms.uFlick = lampFlicker;
    s.uniforms.uWarm = WARM;
    if (o.ground) Object.assign(s.uniforms, o.ground);
    s.vertexShader = s.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWP; varying vec3 vLit; varying float vUp; varying float vDim;
        uniform vec4 uWind; uniform float uFlick; uniform vec3 uWarm;
        attribute ${o.lit === 'lamp' ? 'vec4 lamp' : 'vec3 lit'};`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        ${
          o.sway
            ? `{
          vec3 o0 = vec3(0.0);
          #ifdef USE_INSTANCING
            o0 = instanceMatrix[3].xyz;
          #endif
          float hg = max(0.0, position.y);
          float g = sin(uWind.x * 0.8 + o0.x * 0.21 + o0.z * 0.13) * 0.65 + sin(uWind.x * 1.9 + o0.x * 0.7 + position.y * 0.3) * 0.35;
          transformed.xz += vec2(1.0, 0.4) * g * hg * hg * ${n(o.sway)};
        }`
            : ''
        }`,
      )
      .replace(
        '#include <project_vertex>',
        `#include <project_vertex>
        {
          vec4 w_ = vec4(transformed, 1.0);
          #ifdef USE_INSTANCING
            w_ = instanceMatrix * w_;
          #endif
          vWP = (modelMatrix * w_).xyz;
          vec3 wn = objectNormal;
          #ifdef USE_INSTANCING
            // the instances are stretched: a normal goes the other way round
            mat3 im = mat3(instanceMatrix); wn /= vec3(dot(im[0], im[0]), dot(im[1], im[1]), dot(im[2], im[2])); wn = im * wn;
          #endif
          wn = normalize(mat3(modelMatrix) * wn); vUp = wn.y;
          // how much moonlight a tree gets is written in its colour (for logs it is a colour)
          vDim = 1.0;
          ${o.settles ? '' : '#ifdef USE_INSTANCING_COLOR\n vDim = max(instanceColor.r, 0.05);\n #endif'}
          ${
            o.lit === 'lamp'
              ? `vec3 to = lamp.xyz - vWP; float r2 = dot(to, to);
          vLit = uWarm * lamp.w * (0.3 + 0.7 * max(dot(wn, to * inversesqrt(max(r2, 1e-4))), 0.0)) / (1.0 + r2 * 0.075) * uFlick;`
              : 'vLit = lit * uFlick;'
          }
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vWP; varying vec3 vLit; varying float vUp; varying float vDim; uniform vec4 uWind;
        ${ground ? 'uniform sampler2D uPlan; uniform vec4 uBox; uniform float uFlick; uniform vec3 uWarm; float gFar = 0.0;' : ''}
        ${MAT_NOISE}
        ${NOISE3}
        ${BUMP}
        float gSnow = 1.0; float gPx = 0.01; float gFine = 0.01; float gMott = 0.5;
        float calm(float f) { return 1.0 - smoothstep(0.3, 0.95, gPx * f); }
        float n3(float f, float o) { float k = calm(f); return k <= 0.0 ? 0.5 : mix(0.5, mNoise3(vWP * f + o), k); }
        float n2(vec2 q, float f) { float k = calm(f); return k <= 0.0 ? 0.5 : mix(0.5, mNoise(q), k); }
        // now and then a flake in a little cell, each tilted its own way: it flashes when it mirrors the moon
        float glint(float f, vec3 hv, vec3 nw) {
          vec3 q = vWP * f; vec3 id = floor(q);
          float a = mHash3(id); float b = mHash3(id + 19.7); float c = mHash3(id + 71.3);
          float d = length(fract(q) - 0.5 - (vec3(a, b, c) - 0.5) * 0.5);
          vec3 fn = normalize(nw + (vec3(b, c, a) - 0.5) * 1.9 + 0.08 * sin(uWind.x * (0.5 + a) + b * 40.0));
          float big = mHash3(id + 5.1);
          return (1.0 - smoothstep(0.06, 0.3, d)) * step(0.45, big) * (0.25 + 1.6 * pow(big, 9.0)) * pow(max(dot(fn, hv), 0.0), 60.0);
        }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float a = length(dFdx(vWP)); float b = length(dFdy(vWP));
          gPx = max(a, b); gFine = sqrt(a * b);
        }
        gMott = n3(2.1, 0.0) * 0.55 + n3(6.7, 3.0) * 0.45;
        ${
          ground
            ? `vec3 plan = texture2D(uPlan, (vWP.xz - uBox.xy) * uBox.z).rgb;
        diffuseColor.rgb *= (0.6 + 0.06 * gMott) * (1.0 - 0.5 * plan.b);
        // near the action the shadows are real; the painted ones take over where the shadow map ends
        gFar = plan.g;
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          { vec2 c = vDirectionalShadowCoord[0].xy / vDirectionalShadowCoord[0].w; c = min(c, 1.0 - c); gFar *= 1.0 - smoothstep(0.0, 0.07, min(c.x, c.y)); }
        #endif`
            : `{
          // between a white corner and a dark one the snow ends in a ragged line, not in a smear
          vec3 cS = vec3(0.79, 0.855, 0.973); vec3 d = diffuseColor.rgb / vDim;
          // (snow is bluish: light paint that isn't is stone, or the bark of a birch)
          float t = clamp((min(d.r, min(d.g, d.b)) - 0.05) / 0.72, 0.0, 1.0) * smoothstep(1.02, 1.13, d.b / max(d.r, 0.001));
          float w = 0.06 + 0.3 * smoothstep(0.02, 0.3, gPx);
          gSnow = smoothstep(0.42 - w, 0.42 + w, t + (gMott - 0.5) * 0.5);
          ${o.settles ? 'float lies = smoothstep(0.58, 0.72, vUp + (gMott - 0.5) * 0.5); gSnow = max(gSnow, lies); t = max(t, lies);' : ''}
          vec3 under = max(vec3(0.0), (d - cS * t) / max(0.35, 1.0 - t));
          diffuseColor.rgb = mix(under * (0.3 + 0.7 * gMott + 0.9 * n3(15.0, 7.0) * n3(5.0, 1.0)), cS * mix(0.34, 0.72, smoothstep(0.3, 1.0, t)) * (0.95 + 0.1 * gMott), gSnow) * vDim;
        }`
        }`,
      )
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        {
          ${
            ground
              ? `vec2 p = vWP.xz; vec2 r = vec2(p.x * 0.83 + p.y * 0.56, p.y * 0.83 - p.x * 0.56);
          float hh = n2(p * 0.55, 0.55) * 0.2 + n2(r * vec2(0.8, 2.3) + n2(p * 0.3, 0.3) * 3.0, 2.3) * 0.045 + n2(p * 6.1, 6.1) * 0.012 + n2(p * 19.0, 19.0) * 0.006;`
              : 'float hh = mix(gMott * 0.09, n3(1.5, 9.0) * 0.16 + n3(5.0, 2.0) * 0.03 + n3(17.0, 5.0) * 0.007, gSnow);'
          }
          normal = sBump(-vViewPosition, normal, hh, 1.0);
        }`,
      )
      .replace('#include <lights_fragment_begin>', ground ? THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= 1.0 - 0.9 * gFar;') : '#include <lights_fragment_begin>')
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 candle = vLit${ground ? ` + uWarm * plan.r * plan.r * ${n(PLAN_LIGHT)} * uFlick` : ''};
          float fr = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
          vec3 snowLight = vec3(0.012, 0.022, 0.06);
          #if NUM_DIR_LIGHTS > 0
            vec3 M = directionalLights[0].direction; vec3 Mc = directionalLights[0].color;
            // the moonlight creeps a little way round into the shade, and turns blue on the way
            float nl = dot(normal, M);
            snowLight += Mc * vec3(0.03, 0.065, 0.15) * smoothstep(-0.8, 0.1, nl) * (1.0 - smoothstep(0.05, 0.8, nl));
            // glitter: always a few pixels wide, near and far
            float lum = dot(reflectedLight.directDiffuse, vec3(0.34));
            float want = gSnow * smoothstep(0.03, 0.2, lum) * (1.0 - smoothstep(0.09, 0.3, gPx));
            if (want > 0.01) {
              vec3 mw = (vec4(M, 0.0) * viewMatrix).xyz; vec3 nw = (vec4(normal, 0.0) * viewMatrix).xyz;
              vec3 hv = normalize(mw + normalize(cameraPosition - vWP));
              float L = min(log2(1.0 / max(gFine * 4.0, 1e-4)), 5.0); float i = floor(L); float k = L - i;
              float g = glint(exp2(i), hv, nw) * (1.0 - k) + glint(exp2(i + 1.0), hv, nw) * k;
              outgoingLight += (0.35 * vec3(lum) + reflectedLight.directDiffuse) * g * want * ${n(9 * (o.glitter ?? 1))};
            }
          #endif
          outgoingLight += diffuseColor.rgb * (candle + snowLight * gSnow);
          // where the candles shine, the blue of the night gives way: gold, not pink
          float gold = 1.0 - exp(-1.5 * candle.r);
          outgoingLight *= vec3(1.0, 1.0 - 0.05 * gold, 1.0 - 0.52 * gold);
          outgoingLight += mix(vec3(0.02, 0.045, 0.075), vec3(0.035, 0.05, 0.1), gSnow) * fr;
        }
        #include <opaque_fragment>`,
      )
      .replace(
        '#include <fog_fragment>',
        // the mist between the nearest trees is bright; the hills behind it sink into the night, or they would glow against the sky
        `#ifdef USE_FOG
          vec3 air = mix(fogColor, vec3(0.0095, 0.027, 0.135) * ${n(o.far ?? 1)}, smoothstep(80.0, 270.0, vFogDepth));
          gl_FragColor.rgb = mix(gl_FragColor.rgb, air, 1.0 - exp(-fogDensity * fogDensity * vFogDepth * vFogDepth));
        #endif`,
      );
  };
  m.customProgramCacheKey = () => `winter|${o.lit}|${ground ? 1 : 0}|${o.settles ? 1 : 0}|${n(o.sway ?? 0)}|${n(o.glitter ?? 1)}|${n(o.far ?? 1)}`;
  return m;
}

// ───────────────────────────── soft shapes ─────────────────────────────

const pA = new THREE.Vector3();
const pB = new THREE.Vector3();
const pN = new THREE.Vector3();

/** Builds smooth surfaces out of formulas: a branch, a drift, a whole tree in one geometry. */
export class Shape {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private idx: number[] = [];
  /** Moves every point that is added from now on (bends a tree, for example). */
  warp: ((p: THREE.Vector3) => void) | null = null;

  get triangles(): number {
    return this.idx.length / 3;
  }

  /** A surface through a grid of points. Seen from its front, u runs to the right and v upwards. `loop` = v goes all the way round. */
  patch(nu: number, nv: number, at: (u: number, v: number, p: THREE.Vector3) => void, paint: (u: number, v: number, c: THREE.Color) => void, loop = false): this {
    const start = this.pos.length / 3;
    const p = new THREE.Vector3();
    const c = new THREE.Color();
    const w = nv + 1;
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        at(i / nu, j / nv, p);
        this.warp?.(p);
        this.pos.push(p.x, p.y, p.z);
        paint(i / nu, j / nv, c);
        this.col.push(c.r, c.g, c.b);
      }
    }
    const P = (i: number, j: number, out: THREE.Vector3) => out.fromArray(this.pos, (start + i * w + j) * 3);
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        P(Math.min(nu, i + 1), j, pA).sub(P(Math.max(0, i - 1), j, pB));
        const du = pN.copy(pA);
        const j1 = loop ? (j + 1 > nv ? 1 : j + 1) : Math.min(nv, j + 1);
        const j0 = loop ? (j - 1 < 0 ? nv - 1 : j - 1) : Math.max(0, j - 1);
        P(i, j1, pA).sub(P(i, j0, pB));
        // where a row shrinks to a point, borrow the direction from the row next to it
        if (pA.lengthSq() < 1e-10) P(i === 0 ? 1 : i - 1, j1, pA).sub(P(i === 0 ? 1 : i - 1, j0, pB));
        du.cross(pA);
        const L = du.length() || 1;
        this.nor.push(du.x / L, du.y / L, du.z / L);
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const a = start + i * w + j;
        this.idx.push(a, a + w, a + w + 1, a, a + w + 1, a + 1);
      }
    }
    return this;
  }

  /** One loose triangle (a tuft of needles): two points at its root, one at the tip. */
  tuft(a: THREE.Vector3, b: THREE.Vector3, tip: THREE.Vector3, normal: THREE.Vector3, root: THREE.Color, end: THREE.Color): this {
    const s = this.pos.length / 3;
    for (const p of [a, b, tip]) {
      pA.copy(p);
      this.warp?.(pA);
      this.pos.push(pA.x, pA.y, pA.z);
      this.nor.push(normal.x, normal.y, normal.z);
    }
    for (const c of [root, root, end]) this.col.push(c.r, c.g, c.b);
    this.idx.push(s, s + 1, s + 2);
    return this;
  }

  geometry(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.pos.length / 3 > 65535 ? new THREE.Uint32BufferAttribute(this.idx, 1) : new THREE.Uint16BufferAttribute(this.idx, 1));
    return g;
  }
}

/** A quiet bumpy number, −1 … 1, that goes round with the angle `a` without a seam. */
export const wobble = (a: number, seed: number): number => Math.sin(a * 2 + seed) * 0.45 + Math.sin(a * 3 + seed * 2.3) * 0.33 + Math.sin(a * 5 + seed * 4.1) * 0.22;

/** Smooth noise over the plane, 0–1 (the same everywhere it's asked for). */
export function hills(x: number, z: number): number {
  const i = Math.floor(x);
  const j = Math.floor(z);
  const u = x - i;
  const v = z - j;
  const h = (a: number, b: number) => {
    const s = Math.sin(a * 127.1 + b * 311.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const p = u * u * (3 - 2 * u);
  const q = v * v * (3 - 2 * v);
  return (h(i, j) * (1 - p) + h(i + 1, j) * p) * (1 - q) + (h(i, j + 1) * (1 - p) + h(i + 1, j + 1) * p) * q;
}

/**
 * A cushion of snow: round, lumpy, a little flat on top, and with an edge that
 * curls in under itself. Its foot is at y = 0; `rx`, `rz` = how far it reaches.
 */
export function cushion(rx: number, h: number, rz = rx, o: { seed?: number; rings?: number; seg?: number; lumps?: number; square?: number } = {}): THREE.BufferGeometry {
  const { seed = 0, rings = 6, seg = 18, lumps = 1, square = 2 } = o;
  const s = new Shape();
  s.patch(
    rings,
    seg,
    (u, v, p) => {
      const a = -v * Math.PI * 2;
      // from the middle (0) over the shoulder and round under the edge (1)
      const f = u * 2.05;
      const r = Math.min(1, Math.sin(Math.min(f, Math.PI / 2)) ** 0.85) * (f > Math.PI / 2 ? 1 - (f - Math.PI / 2) * 0.22 : 1);
      const y = Math.cos(Math.min(f, 2.05)) ** 1;
      const c = Math.cos(a);
      const k = Math.sin(a);
      // `square` 2 = an ellipse, more = a rounded box
      const e = square === 2 ? 1 : Math.pow(Math.abs(c) ** square + Math.abs(k) ** square, -1 / square);
      const w = 1 + wobble(a, seed) * 0.07 * lumps * u;
      const bump = 1 + (Math.sin(c * r * 3.1 + seed) * 0.09 + Math.sin(k * r * 4.3 + seed * 1.7) * 0.08) * lumps;
      p.set(c * r * rx * e * w, y > 0 ? Math.pow(y, 0.72) * h * bump : y * h * 0.42, k * r * rz * e * w);
    },
    (_u, _v, c) => c.set(SNOW),
    true,
  );
  return s.geometry();
}

// ───────────────────────────── things that always face the viewer ─────────────────────────────

/** Many small squares that turn to every camera. `n` of them, with the attributes given per piece. */
function cards(n: number, attrs: Record<string, [Float32Array, number]>, mat: THREE.ShaderMaterial): THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial> {
  const q = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = q.index;
  g.setAttribute('position', q.attributes.position);
  g.setAttribute('uv', q.attributes.uv);
  for (const [name, [data, size]] of Object.entries(attrs)) g.setAttribute(name, new THREE.InstancedBufferAttribute(data, size));
  g.instanceCount = n;
  const m = new THREE.Mesh(g, mat);
  m.frustumCulled = false;
  m.userData.noShadow = true;
  return m;
}

/** Snowflakes in the air. They fill a box in front of whichever camera is drawing, so every player gets a full sky of them. */
export class Snowfall {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(rng: Rng, n: number, box: [number, number, number] = [70, 34, 70]) {
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < seed.length; i++) seed[i] = rng.next();
    this.mesh = cards(
      n,
      { seed: [seed, 4] },
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: { uTime: { value: 0 }, uBox: { value: new THREE.Vector3(...box) } },
        vertexShader: /* glsl */ `
          attribute vec4 seed; uniform float uTime; uniform vec3 uBox; varying vec2 vQ; varying float vA;
          void main() {
            vec3 ahead = -vec3(viewMatrix[0][2], viewMatrix[1][2], viewMatrix[2][2]);
            vec3 mid = cameraPosition + ahead * uBox.z * 0.46;
            float w = seed.w * 40.0;
            vec3 p = seed.xyz * uBox;
            p.y -= uTime * (1.0 + fract(w) * 1.1);
            p.x += uTime * 0.45 + sin(uTime * (0.5 + fract(w * 1.7) * 0.7) + w) * 0.8;
            p.z += sin(uTime * (0.4 + fract(w * 2.3) * 0.6) + w * 1.3) * 0.7;
            p = mid + mod(p - mid + uBox * 0.5, uBox) - uBox * 0.5;
            vec4 mv = viewMatrix * vec4(p, 1.0);
            float d = -mv.z;
            // never smaller than a pixel: it gets fainter instead
            float real = 0.035 + 0.05 * fract(w * 3.1);
            float px = d / projectionMatrix[1][1] / 360.0;
            float s = max(real, px * 1.5);
            vec3 e = abs(p - mid) / uBox * 2.0;
            vA = smoothstep(1.2, 3.5, d) * (1.0 - smoothstep(0.75, 1.0, max(e.x, max(e.y, e.z)))) * min(1.0, real * real / (s * s) * 1.6) * 0.75;
            // far off they are only a shimmer: bright dots in front of the hills would pass for stars
            vA *= 1.0 - 0.72 * smoothstep(9.0, 30.0, d);
            vQ = position.xy * 2.0;
            mv.xy += position.xy * s * 2.0;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vQ; varying float vA;
          void main() { gl_FragColor = vec4(vec3(0.62, 0.74, 1.0), (1.0 - smoothstep(0.25, 1.0, length(vQ))) * vA); }`,
      }),
    );
    this.mesh.renderOrder = 6;
  }
  update(t: number): void {
    this.mesh.material.uniforms.uTime.value = t;
  }
}

export interface Halo {
  at: THREE.Vector3;
  color: THREE.Color;
  size: number;
  power: number;
  /** 0 = steady, 1 = like a fire. */
  flicker: number;
}

/** The soft glow around every light in the forest: one draw call. */
export class Halos {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(list: Halo[]) {
    const n = list.length;
    const at = new Float32Array(n * 4);
    const col = new Float32Array(n * 4);
    list.forEach((h, i) => {
      at.set([h.at.x, h.at.y, h.at.z, h.size], i * 4);
      col.set([h.color.r * h.power, h.color.g * h.power, h.color.b * h.power, h.flicker], i * 4);
    });
    this.mesh = cards(
      n,
      { at: [at, 4], tone: [col, 4] },
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec4 at; attribute vec4 tone; uniform float uTime; varying vec2 vQ; varying vec3 vC;
          void main() {
            float s = dot(at.xyz, vec3(1.7, 0.3, 2.9));
            float f = 1.0 - tone.w * (0.16 + 0.1 * sin(uTime * 11.0 + s) + 0.08 * sin(uTime * 17.3 + s * 2.0) + 0.06 * sin(uTime * 5.1 + s * 3.0));
            vC = tone.rgb * f; vQ = position.xy * 2.0;
            vec4 mv = modelViewMatrix * vec4(at.xyz, 1.0);
            // a little towards the viewer, or half of it would sit inside the lantern
            mv.z += min(at.w * 0.12, 0.5);
            mv.xy += position.xy * at.w * (0.92 + 0.08 * f);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vQ; varying vec3 vC;
          void main() { float r = length(vQ); float k = max(0.0, 1.0 - r); gl_FragColor = vec4(vC * (k * k * 0.55 + pow(k, 7.0) * 1.2), 1.0); }`,
      }),
    );
    this.mesh.renderOrder = 5;
  }
  update(t: number): void {
    this.mesh.material.uniforms.uTime.value = t;
  }
}

export interface Smoke {
  at: THREE.Vector3;
  /** How high it gets, how wide it ends, and how long one puff lives. */
  rise: number;
  size: number;
  life: number;
  n: number;
  /** How thick (0–1). */
  thick: number;
  color?: string;
}

const PUFF_FRAG = /* glsl */ `
  float puff(vec2 q, float s) {
    float r = length(q);
    float n = mNoise(q * 1.7 + s) * 0.6 + mNoise(q * 4.1 + s * 2.0) * 0.4;
    return (1.0 - smoothstep(0.15, 1.0, r + (n - 0.5) * 0.75));
  }
`;

/** Smoke from the chimney, steam from the porridge: puffs that rise and thin out, all in one draw call. */
export class Smokes {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;

  constructor(list: Smoke[], rng: Rng) {
    const n = list.reduce((s, x) => s + x.n, 0);
    const at = new Float32Array(n * 4);
    const how = new Float32Array(n * 4);
    const tone = new Float32Array(n * 4);
    let i = 0;
    const c = new THREE.Color();
    for (const s of list) {
      c.set(s.color ?? '#8fa3d6');
      for (let k = 0; k < s.n; k++, i++) {
        at.set([s.at.x, s.at.y, s.at.z, (k + rng.next() * 0.6) / s.n], i * 4);
        how.set([s.rise, s.size, s.life, rng.next()], i * 4);
        tone.set([c.r, c.g, c.b, s.thick], i * 4);
      }
    }
    this.mesh = cards(
      n,
      { at: [at, 4], how: [how, 4], tone: [tone, 4] },
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: { uTime: { value: 0 } },
        vertexShader: /* glsl */ `
          attribute vec4 at; attribute vec4 how; attribute vec4 tone; uniform float uTime; varying vec2 vQ; varying vec4 vC; varying float vS;
          void main() {
            float k = fract(uTime / how.z + at.w);
            float turn = floor(uTime / how.z + at.w);
            vS = how.w * 50.0 + turn * 7.0;
            float bow = k * k;
            vec3 p = at.xyz + vec3(bow * how.x * 0.42 + sin(k * 5.0 + how.w * 6.0) * how.y * 0.16 * k, how.x * (k * 1.25 - 0.25 * bow), sin(k * 4.0 + how.w * 9.0) * how.y * 0.14 * k);
            float s = how.y * (0.16 + 0.84 * pow(k, 0.7));
            vC = vec4(tone.rgb, tone.a * smoothstep(0.0, 0.12, k) * pow(1.0 - k, 1.4));
            float a = vS + k * 1.4;
            vec2 q = position.xy * 2.0;
            vQ = q;
            q = mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            mv.xy += q * s * 0.5;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vQ; varying vec4 vC; varying float vS;
          ${MAT_NOISE}
          ${PUFF_FRAG}
          void main() { gl_FragColor = vec4(vC.rgb, vC.a * puff(vQ, vS)); }`,
      }),
    );
    this.mesh.renderOrder = 5;
  }
  update(t: number): void {
    this.mesh.material.uniforms.uTime.value = t;
  }
}

interface PuffOpts {
  at: THREE.Vector3;
  /** Units per second; the air stops it again at once. */
  vel?: THREE.Vector3;
  size: number;
  /** How many times bigger it gets. */
  grow?: number;
  life: number;
  alpha?: number;
  /** Sinks (> 0) or rises (< 0), units per second². */
  fall?: number;
}

/** Soft clouds that come and go: breath, powder snow, dust. All of them are one draw call. */
export class Puffs {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private next = 0;
  private t = 0;

  constructor(
    private n = 72,
    tone = '#b4c8f4',
  ) {
    this.mesh = cards(
      n,
      { at: [new Float32Array(n * 4).fill(-99), 4], vel: [new Float32Array(n * 4).fill(1), 4], how: [new Float32Array(n * 4), 4] },
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: { uTime: { value: 0 }, uTone: { value: new THREE.Color(tone) }, uFloor: { value: -999 } },
        vertexShader: /* glsl */ `
          attribute vec4 at; attribute vec4 vel; attribute vec4 how; uniform float uTime; varying vec2 vQ; varying float vA; varying float vS; varying float vUp; varying float vY;
          void main() {
            float age = uTime - at.w; float k = clamp(age / max(vel.w, 0.01), 0.0, 1.0);
            vS = fract(at.w * 13.7 + at.x) * 60.0;
            float go = (1.0 - exp(-age * 3.6)) / 3.6;
            vec3 p = at.xyz + vel.xyz * go; p.y -= how.w * age * age * 0.5;
            float s = how.x * mix(1.0, how.y, 1.0 - (1.0 - k) * (1.0 - k)) * step(0.0, age) * step(k, 0.999);
            vA = how.z * (1.0 - k) * (1.0 - k) * smoothstep(0.0, 0.08, k);
            vQ = position.xy * 2.0; vUp = position.y;
            float a = vS + k * 1.2;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * position.xy * s * 2.0 * length(modelMatrix[1].xyz);
            vY = cameraPosition.y + dot(viewMatrix[1].xyz, mv.xyz);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vQ; varying float vA; varying float vS; varying float vUp; varying float vY; uniform vec3 uTone; uniform float uFloor;
          ${MAT_NOISE}
          ${PUFF_FRAG}
          void main() {
            // thins out towards the floor, or the floor would cut it off in a straight line
            gl_FragColor = vec4(uTone * (0.8 + 0.4 * vUp), vA * puff(vQ, vS) * smoothstep(uFloor, uFloor + 1.1, vY));
          }`,
      }),
    );
    this.mesh.renderOrder = 7;
    for (const name of ['at', 'vel', 'how']) (this.mesh.geometry.attributes[name] as THREE.InstancedBufferAttribute).setUsage(THREE.DynamicDrawUsage);
  }

  /** Where the ground is (in the world). */
  set floor(y: number) {
    this.mesh.material.uniforms.uFloor.value = y;
  }

  emit(o: PuffOpts): void {
    const i = this.next;
    this.next = (i + 1) % this.n;
    const { at, vel, how } = this.mesh.geometry.attributes as Record<string, THREE.InstancedBufferAttribute>;
    at.setXYZW(i, o.at.x, o.at.y, o.at.z, this.t);
    vel.setXYZW(i, o.vel?.x ?? 0, o.vel?.y ?? 0, o.vel?.z ?? 0, o.life);
    how.setXYZW(i, o.size, o.grow ?? 2, o.alpha ?? 0.6, o.fall ?? 0);
    at.needsUpdate = vel.needsUpdate = how.needsUpdate = true;
  }

  /** A whole cloud at once, thrown out to all sides. */
  cloud(at: THREE.Vector3, n: number, power: number, o: { up?: number; size?: number; life?: number } = {}): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random();
      const up = Math.random() ** 1.5;
      const v = power * (4 + Math.random() * 9) * (1 - up * 0.5);
      pA.set(Math.cos(a) * 0.4 * power, 0.2 + up * 0.7 * power, Math.sin(a) * 0.4 * power).add(at);
      pB.set(Math.cos(a) * v, power * (1 + up * 11) * (o.up ?? 1), Math.sin(a) * v);
      this.emit({ at: pA, vel: pB, size: (o.size ?? 0.7) * power * (0.7 + Math.random() * 0.7), grow: 2.6, life: (o.life ?? 1) * (0.7 + Math.random() * 0.8), alpha: 0.8, fall: 0.9 });
    }
  }

  update(dt: number): void {
    this.t += dt;
    this.mesh.material.uniforms.uTime.value = this.t;
  }
}

/** Lumps of snow that fly, fall and lie there for a moment. */
export class Lumps {
  readonly mesh: THREE.InstancedMesh;
  private vel: THREE.Vector3[] = [];
  private spin: THREE.Vector3[] = [];
  private size: number[] = [];
  private age = 99;
  private from = new THREE.Vector3();
  private power = 1;
  private floor = 0;

  constructor(n: number, mat: THREE.Material) {
    this.mesh = new THREE.InstancedMesh(warmed(lumpGeo(2, 0.16), 0.3), mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    for (let i = 0; i < n; i++) {
      this.vel.push(new THREE.Vector3());
      this.spin.push(new THREE.Vector3((Math.random() - 0.5) * 14, (Math.random() - 0.5) * 14, 0));
      this.size.push(0.09 + Math.random() ** 2 * 0.32);
    }
  }

  /** Bang! `at` in the parent's space; `floor` = where they come to rest. */
  fire(at: THREE.Vector3, power = 1, floor = at.y): void {
    this.age = 0;
    this.from.copy(at);
    this.power = power;
    this.floor = floor;
    for (const v of this.vel) {
      const a = Math.random() * Math.PI * 2;
      const r = (1.5 + Math.random() * 5.5) * Math.sqrt(power);
      v.set(Math.cos(a) * r, (3 + Math.random() * 7.5) * Math.sqrt(power), Math.sin(a) * r);
    }
    this.mesh.visible = true;
    this.update(0);
  }

  update(dt: number): void {
    if (!this.mesh.visible) return;
    this.age += dt;
    const t = this.age;
    if (t > 2.6) {
      this.mesh.visible = false;
      return;
    }
    const g = 24;
    const y0 = this.from.y - this.floor;
    for (let i = 0; i < this.vel.length; i++) {
      const v = this.vel[i];
      // when it hits the floor, and what's left of it after that
      const land = (v.y + Math.sqrt(v.y * v.y + 2 * g * Math.max(0, y0))) / g;
      const q = Math.min(t, land);
      const r = this.size[i] * this.power * (1 - THREE.MathUtils.smoothstep(t, land + 0.25, land + 1.1));
      tE.set(this.spin[i].x * q, this.spin[i].y * q, 0);
      tM.compose(pA.set(this.from.x + v.x * q, this.floor + Math.max(r * 0.5, y0 + v.y * q - (g * q * q) / 2), this.from.z + v.z * q), tQ.setFromEuler(tE), pB.setScalar(Math.max(1e-4, r)));
      this.mesh.setMatrixAt(i, tM);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A lump of snow about one unit in radius, pressed by hand. */
export function lumpGeo(detail = 1, rough = 0.22): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const c = new THREE.Color(SNOW);
  for (let i = 0; i < p.count; i++) {
    pA.fromBufferAttribute(p, i);
    const w = 1 + rough * Math.sin(pA.x * 3.1 + 1) * Math.cos(pA.y * 2.7 + pA.z * 1.9) + rough * 0.4 * Math.sin(pA.x * 7 + pA.z * 5) * Math.sin(pA.y * 6);
    pA.multiplyScalar(w);
    pN.copy(pA).normalize();
    p.setXYZ(i, pA.x, pA.y, pA.z);
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (detail < 2) g.computeVertexNormals();
  else {
    // round all over: neighbours that share a corner share its normal too
    const n = g.attributes.normal as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      pA.fromBufferAttribute(p, i).normalize();
      n.setXYZ(i, pA.x, pA.y, pA.z);
    }
  }
  return g;
}

/** For snow that flies through the air: it has a little of the candles' light with it, wherever it goes. */
export function warmed(g: THREE.BufferGeometry, k: number): THREE.BufferGeometry {
  const c = WARM.value;
  const lit = new Float32Array(g.attributes.position.count * 3);
  for (let i = 0; i < lit.length; i += 3) lit.set([c.r * k, c.g * k, c.b * k], i);
  return g.setAttribute('lit', new THREE.BufferAttribute(lit, 3));
}

/** A stone that the ice has rolled round. */
export function pebble(rng: Rng, flat = 0.75, detail = 2, rough = 0.3): THREE.BufferGeometry {
  const g = lumpGeo(detail, rough);
  g.rotateY(rng.range(0, 6.28));
  g.rotateX(rng.range(-0.5, 0.5));
  return g.scale(rng.range(0.85, 1.1), flat * rng.range(0.85, 1.1), rng.range(0.8, 1.05));
}

/** A piece of something: its shape and its paint (none = it has colours already). */
export interface Piece {
  geo: THREE.BufferGeometry;
  paint?: (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color) => void;
}

/** Paint for the snow on top. */
export const white = (_p: THREE.Vector3, _n: THREE.Vector3, c: THREE.Color) => void c.set(SNOW);

/** Several pieces become one, each with its own paint. */
export function fuse(list: Piece[]): THREE.BufferGeometry {
  const all = list.map(({ geo, paint }) => {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (paint) {
      const [p, n] = [new THREE.Vector3(), new THREE.Vector3()];
      const c = new THREE.Color();
      const col = new Float32Array(g.attributes.position.count * 3);
      for (let i = 0; i < g.attributes.position.count; i++) {
        paint(p.fromBufferAttribute(g.attributes.position as THREE.BufferAttribute, i), n.fromBufferAttribute(g.attributes.normal as THREE.BufferAttribute, i), c);
        c.toArray(col, i * 3);
      }
      g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    }
    return g;
  });
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const a = new Float32Array(all.reduce((n, g) => n + g.attributes.position.count, 0) * 3);
    let i = 0;
    for (const g of all) {
      a.set(g.attributes[name].array, i);
      i += g.attributes[name].count * 3;
    }
    out.setAttribute(name, new THREE.BufferAttribute(a, 3));
  }
  return out;
}

const tM = new THREE.Matrix4();
const tQ = new THREE.Quaternion();
const tE = new THREE.Euler();
