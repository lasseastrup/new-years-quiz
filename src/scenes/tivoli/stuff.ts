import * as THREE from 'three';
import { NOISE3 } from '../../engine/gfx/fur.ts';
import type { V3 } from '../../figures/shapes.ts';
import { LIGHT } from '../../games/final/bulbs.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT THE FAIR IS MADE OF: one material for everything that's built with a
//  `Toy` (race-toy.ts) – each point knows whether it's wood, brass or a lamp –
//  with stage lights in the shader, so that a whole attraction can be switched
//  on and off without a single real lamp. And all the small bulbs, in one go.
// ─────────────────────────────────────────────────────────────────────────────

const SPOTS = 4;

export class FairPaint {
  readonly mat: THREE.MeshPhysicalMaterial;
  /** 0 = everything is off, 1 = on. (More than 1 for a moment, when something happens.) */
  readonly on = { value: 0 };
  private readonly at = { value: Array.from({ length: SPOTS }, () => new THREE.Vector4(0, 0, 0, 0)) };
  private readonly tint = { value: Array.from({ length: SPOTS }, () => new THREE.Color(0, 0, 0)) };

  constructor() {
    const m = (this.mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.1 }));
    m.name = 'fair';
    m.onBeforeCompile = (s) => {
      s.uniforms.uOn = this.on;
      s.uniforms.uSpot = this.at;
      s.uniforms.uTint = this.tint;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute vec4 toy; attribute float grain; varying vec4 vToy; varying float vGrain; varying vec3 vObj; varying vec3 vWp; varying vec3 vWn;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vToy = toy; vGrain = grain; vObj = position;
          {
            mat4 w = modelMatrix;
            #ifdef USE_INSTANCING
              w = modelMatrix * instanceMatrix;
            #endif
            vWp = (w * vec4(position, 1.0)).xyz; vWn = mat3(w) * normal;
          }`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nvarying vec4 vToy; varying float vGrain; varying vec3 vObj; varying vec3 vWp; varying vec3 vWn; uniform float uOn; uniform vec4 uSpot[${SPOTS}]; uniform vec3 uTint[${SPOTS}];\n${NOISE3}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            vec3 p = vObj; float w = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z)));
            if (vGrain > 0.5 && vGrain < 1.5) {
              float k = 1.0 - smoothstep(0.03, 0.12, w);
              vec3 q = vec3(p.x * 13.0, p.y * 1.4, p.z * 13.0);
              diffuseColor.rgb *= 1.0 + ((mNoise3(q) * 0.6 + mNoise3(q * 2.3) * 0.4) - 0.5) * 0.5 * k;
            } else if (vGrain > 1.5 && vGrain < 2.5) diffuseColor.rgb *= 0.84 + 0.32 * (mNoise3(p * 4.0) * 0.6 + mNoise3(p * 11.0) * 0.4);
            else if (vGrain > 4.5) diffuseColor.rgb *= 0.9 + 0.2 * mNoise3(vec3(p.x * 5.0, p.y * 34.0, p.z * 5.0));
          }`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vToy.x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vToy.y;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = clamp(vToy.z, 0.0, 1.0);\n#endif')
        .replace(
          '#include <opaque_fragment>',
          `{
            vec3 n = normalize(vWn); vec3 eye = normalize(cameraPosition - vWp); vec3 r = reflect(-eye, n); vec3 own = vec3(0.0);
            for (int i = 0; i < ${SPOTS}; i++) {
              vec3 l = uSpot[i].xyz - vWp; float d2 = dot(l, l); l /= sqrt(d2);
              float lam = clamp(dot(n, l) * 0.86 + 0.14, 0.0, 1.0);
              // (metal has no colour of its own: it only shows the lamps)
              float hot = pow(clamp(dot(r, l), 0.0, 1.0), mix(46.0, 5.0, vToy.x));
              own += uTint[i] * uSpot[i].w / (1.0 + d2 * 0.16) * (diffuseColor.rgb * lam * (1.0 - 0.55 * vToy.y) + mix(vec3(0.16 * (1.0 - vToy.x)), diffuseColor.rgb * 1.6, vToy.y) * hot);
            }
            float f = pow(1.0 - clamp(dot(n, eye), 0.0, 1.0), 3.0);
            own += diffuseColor.rgb * f * 0.35;
            outgoingLight += own * uOn * (1.0 - min(1.0, vToy.w)) + diffuseColor.rgb * vToy.w * (0.02 + 0.98 * uOn);
          }
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => 'fair';
  }

  /** Stage light number `i`: where it hangs (in the world), its colour and how strong it is. */
  spot(i: number, at: THREE.Vector3, color: THREE.ColorRepresentation, k: number): this {
    this.at.value[i].set(at.x, at.y, at.z, k);
    this.tint.value[i].set(color);
    return this;
  }

  dispose(): void {
    this.mat.dispose();
  }
}

// ───────────────────────────── the bulbs ─────────────────────────────

export interface Bulb {
  x: number;
  y: number;
  z: number;
  /** Which number it has in its row: the light runs along it. */
  n: number;
  color?: THREE.ColorRepresentation;
  size?: number;
}
/** Groups of bulbs that are switched on by themselves: one for each attraction, and then the square, the gate and the coaster. */
export const GROUPS = 12;

export class Bulbs {
  readonly mesh: THREE.Mesh;
  /** How bright each group is (0 = off). */
  readonly power: number[] = Array.from({ length: GROUPS }, () => 0);
  /** … and how much the light runs in it. */
  readonly run: number[] = Array.from({ length: GROUPS }, () => 0.35);
  private readonly u = { uPower: { value: this.power }, uRun: { value: this.run }, uTime: { value: 0 } };

  constructor(groups: readonly (readonly Bulb[])[], size = 0.075, color: THREE.ColorRepresentation = '#ffc873') {
    const base = new THREE.SphereGeometry(1, 7, 5);
    const g = new THREE.InstancedBufferGeometry();
    g.index = base.index;
    g.setAttribute('position', base.attributes.position);
    const n = groups.reduce((s, l) => s + l.length, 0);
    const at = new Float32Array(n * 4);
    const tone = new Float32Array(n * 4);
    const row = new Float32Array(n);
    const c = new THREE.Color();
    let i = 0;
    groups.forEach((list, k) => {
      for (const b of list) {
        at.set([b.x, b.y, b.z, b.size ?? size], i * 4);
        c.set(b.color ?? color);
        tone.set([c.r, c.g, c.b, k], i * 4);
        row[i++] = b.n;
      }
    });
    g.setAttribute('lamp', new THREE.InstancedBufferAttribute(at, 4));
    g.setAttribute('tone', new THREE.InstancedBufferAttribute(tone, 4));
    g.setAttribute('row', new THREE.InstancedBufferAttribute(row, 1));
    g.instanceCount = n;
    const mat = new THREE.ShaderMaterial({
      name: 'FairBulbs',
      uniforms: this.u,
      vertexShader: /* glsl */ `
        attribute vec4 lamp; attribute vec4 tone; attribute float row;
        uniform float uPower[${GROUPS}]; uniform float uRun[${GROUPS}]; uniform float uTime;
        varying vec3 vC; varying vec3 vN; varying vec3 vV; varying float vOn;
        void main() {
          int g = int(tone.w + 0.5);
          // three in a row: one of them is always resting
          float wave = 0.5 + 0.5 * cos(6.2832 * (row / 3.0 - uTime * 0.55));
          vOn = uPower[g] * mix(1.0, 0.3 + 0.7 * smoothstep(0.1, 0.8, wave), uRun[g]);
          vC = tone.rgb;
          vec4 mv = modelViewMatrix * vec4(position * lamp.w + lamp.xyz, 1.0);
          vN = normalMatrix * position; vV = -mv.xyz;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec3 vC; varying vec3 vN; varying vec3 vV; varying float vOn;
        void main() {
          float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
          vec3 glass = vC * (0.10 + 0.12 * pow(1.0 - f, 2.0)) + vec3(0.10) * pow(f, 20.0);
          gl_FragColor = vec4(glass + mix(vC, vec3(1.0, 0.95, 0.85), 0.6 * f * f) * (0.7 + 1.5 * f) * vOn, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.name = 'fair bulbs';
    this.mesh.frustumCulled = false;
    this.mesh.userData.noShadow = true;
  }

  update(dt: number): void {
    this.u.uTime.value = (this.u.uTime.value + dt) % 600;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    (this.mesh.material as THREE.Material).dispose();
  }
}

/** Bulbs along a line through the points (`sag` = how much it hangs between them). */
export function along(points: V3[], gap: number, o: { from?: number; sag?: number; colors?: string[]; size?: number; end?: boolean } = {}): Bulb[] {
  const out: Bulb[] = [];
  let n = o.from ?? 0;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const k = Math.max(1, Math.round(Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]) / gap));
    const last = o.end && i === points.length - 2 ? k : k - 1;
    for (let j = 0; j <= last; j++) {
      const t = j / k;
      out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t - 4 * t * (1 - t) * (o.sag ?? 0), z: a[2] + (b[2] - a[2]) * t, n, color: o.colors?.[n % o.colors.length], size: o.size });
      n++;
    }
  }
  return out;
}

// ───────────────────────────── lightning that takes its time ─────────────────────────────

/** Arcs of electricity between pairs of points. They writhe about, but they don't flash. */
export class Arcs {
  readonly mesh: THREE.Mesh;
  private readonly u: { uTime: { value: number }; uK: { value: number }; uC: { value: THREE.Color } };

  constructor(pairs: readonly (readonly [V3, V3])[], color: THREE.ColorRepresentation, wide = 0.06, wild = 0.22) {
    const N = 26;
    const pos: number[] = [];
    const to: number[] = [];
    const uv: number[] = [];
    const seed: number[] = [];
    const idx: number[] = [];
    pairs.forEach(([a, b], k) => {
      for (let i = 0; i <= N; i++) for (const s of [-1, 1]) {
        pos.push(...a);
        to.push(...b);
        uv.push(i / N, s);
        seed.push(k * 3.71 + 0.4);
      }
      const o = k * (N + 1) * 2;
      for (let i = 0; i < N; i++) idx.push(o + i * 2, o + i * 2 + 1, o + i * 2 + 2, o + i * 2 + 1, o + i * 2 + 3, o + i * 2 + 2);
    });
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('to', new THREE.Float32BufferAttribute(to, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 1));
    g.setIndex(idx);
    this.u = { uTime: { value: 0 }, uK: { value: 1 }, uC: { value: new THREE.Color(color) } };
    const mat = new THREE.ShaderMaterial({
      name: 'FairArcs',
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...LIGHT,
      vertexShader: /* glsl */ `
        attribute vec3 to; attribute float seed; uniform float uTime; varying vec2 vUv; varying float vS;
        vec3 way(float u) {
          vec3 p = mix(position, to, u); float t = uTime * 1.7 + seed * 9.0; float e = sin(3.1416 * u);
          vec3 w = vec3(sin(u * 9.0 + t * 1.3 + seed) + 0.55 * sin(u * 23.0 - t * 2.1) + 0.3 * sin(u * 51.0 + t * 3.0), cos(u * 8.0 - t * 1.1 + seed * 2.0) + 0.55 * sin(u * 21.0 + t * 1.9 + 1.0) + 0.3 * cos(u * 47.0 - t * 2.6), sin(u * 7.0 + t + seed * 3.0));
          return p + w * e * ${wild.toFixed(3)} * vec3(1.0, 1.0, 0.6);
        }
        void main() {
          vUv = uv; vS = seed;
          vec4 a = modelViewMatrix * vec4(way(uv.x), 1.0); vec4 b = modelViewMatrix * vec4(way(min(1.0, uv.x + 0.02)) + (to - position) * 0.002, 1.0);
          vec2 d = normalize(b.xy - a.xy + 1e-5);
          a.xy += vec2(-d.y, d.x) * uv.y * ${wide.toFixed(3)};
          gl_Position = projectionMatrix * a;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; varying float vS; uniform float uTime; uniform float uK; uniform vec3 uC;
        void main() {
          float d = abs(vUv.y); float core = smoothstep(0.35, 0.0, d); float halo = pow(max(0.0, 1.0 - d), 2.0);
          float breathe = 0.72 + 0.28 * sin(uTime * 2.3 + vS * 4.0);
          gl_FragColor = vec4((uC * halo * 0.9 + vec3(1.0) * core * 1.5) * uK * breathe, 1.0);
        }`,
    });
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.noShadow = true;
  }

  update(dt: number, k: number): void {
    this.u.uTime.value += dt;
    this.u.uK.value = k;
    this.mesh.visible = k > 0.01;
  }
}
