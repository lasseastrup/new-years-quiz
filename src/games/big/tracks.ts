import * as THREE from 'three';
import { GroundMemory } from '../arcade/soft.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A world's own ground that remembers: feet leave prints in the snow, somebody
//  who slides leaves a furrow, and a water balloon leaves a dark, wet patch in
//  the sand that dries again. It works on the material the ground already has,
//  so there is no seam between the court and the world around it.
// ─────────────────────────────────────────────────────────────────────────────

export interface TrackOpts {
  /** The middle of the piece of ground that remembers, and its size. */
  x?: number;
  z?: number;
  w: number;
  h: number;
  look: 'snow' | 'sand';
  /** How deep a track gets (units). */
  depth?: number;
  /** Seconds until it has filled up again. */
  heal?: number;
}

export class Tracks {
  private readonly memory: GroundMemory;
  private readonly x: number;
  private readonly z: number;
  private readonly u: Record<string, THREE.IUniform>;

  constructor(
    renderer: THREE.WebGLRenderer,
    private readonly o: TrackOpts,
  ) {
    this.x = o.x ?? 0;
    this.z = o.z ?? 0;
    this.memory = new GroundMemory(renderer, o.w, o.h, o.heal ?? 20, 36);
    this.u = {
      tTrk: this.memory.map,
      uTrkBox: { value: new THREE.Vector4(this.x, this.z, 1 / o.w, 1 / o.h) },
      uTrkDeep: { value: o.depth ?? 0.2 },
      uTrkStep: { value: new THREE.Vector4(1 / this.memory.width, 1 / this.memory.height, ((o.depth ?? 0.2) * this.memory.width) / o.w / 2, ((o.depth ?? 0.2) * this.memory.height) / o.h / 2) },
    };
  }

  /** Put it into the ground's material (before the ground is drawn for the first time). */
  attach(m: THREE.Material): void {
    const inner = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    const snow = this.o.look === 'snow';
    m.onBeforeCompile = (s, r) => {
      inner.call(m, s, r);
      Object.assign(s.uniforms, this.u);
      if (snow) {
        // the snow is modelled finely enough for a furrow to be a furrow (the small prints are only painted light)
        s.vertexShader = s.vertexShader.replace('void main() {', 'uniform sampler2D tTrk; uniform vec4 uTrkBox; uniform float uTrkDeep;\nvoid main() {').replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            vec2 q_ = ((modelMatrix * vec4(position, 1.0)).xz - uTrkBox.xy) * uTrkBox.zw + 0.5;
            vec2 e_ = abs(q_ - 0.5);
            if (max(e_.x, e_.y) < 0.5) { vec4 m_ = texture2D(tTrk, vec2(q_.x, 1.0 - q_.y)); transformed.y += (m_.a * 0.45 - m_.r) * uTrkDeep; }
          }`,
        );
      }
      s.fragmentShader = s.fragmentShader
        .replace(
          'void main() {',
          /* glsl */ `uniform sampler2D tTrk; uniform vec4 uTrkBox; uniform vec4 uTrkStep;
          float trkH(vec2 uv) { vec4 m = texture2D(tTrk, uv); return m.a * 0.45 - m.r; }
          void main() {`,
        )
        .replace(
          '#include <lights_physical_fragment>',
          /* glsl */ `{
            // where on the ground are we, seen from above?
            vec3 w_ = (vec4(-vViewPosition, 0.0) * viewMatrix).xyz + cameraPosition;
            vec2 q_ = (w_.xz - uTrkBox.xy) * uTrkBox.zw + 0.5;
            vec2 e_ = abs(q_ - 0.5);
            float in_ = (1.0 - smoothstep(0.48, 0.5, max(e_.x, e_.y)));
            if (in_ > 0.0) {
              vec2 uv_ = vec2(q_.x, 1.0 - q_.y);
              vec4 t_ = texture2D(tTrk, uv_) * in_;
              vec2 d_ = uTrkStep.xy;
              // (further away the pixels are bigger than the tracks: then they fade, or they would flicker)
              float k_ = in_ * (1.0 - smoothstep(1.5, 5.0, max(fwidth(uv_.x) / d_.x, fwidth(uv_.y) / d_.y) * 0.5));
              float sx_ = (trkH(uv_ + vec2(d_.x, 0.0)) - trkH(uv_ - vec2(d_.x, 0.0))) * uTrkStep.z;
              float sz_ = (trkH(uv_ - vec2(0.0, d_.y)) - trkH(uv_ + vec2(0.0, d_.y))) * uTrkStep.w;
              vec3 n_ = (vec4(normal, 0.0) * viewMatrix).xyz;
              ${
                snow
                  ? `diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.6, 0.82), t_.r * 0.85);
              n_ -= vec3(sx_, 0.0, sz_) * k_;`
                  : `float wet_ = smoothstep(0.0, 0.5, t_.b); float film_ = smoothstep(0.15, 0.8, t_.g);
              diffuseColor.rgb *= 1.0 - 0.3 * t_.r * (1.0 - wet_);
              diffuseColor.rgb *= mix(vec3(1.0), vec3(0.5, 0.41, 0.38), wet_);
              roughnessFactor = mix(roughnessFactor, 0.34, wet_ * 0.85);
              roughnessFactor = mix(roughnessFactor, 0.07, film_);
              n_ = mix(n_, vec3(0.0, 1.0, 0.0), film_ * 0.8);
              n_ -= vec3(sx_, 0.0, sz_) * k_ * (1.0 - film_ * 0.6);`
              }
              normal = normalize((viewMatrix * vec4(n_, 0.0)).xyz);
            }
          }
          #include <lights_physical_fragment>`,
        );
    };
    m.customProgramCacheKey = () => `${key}|tracks|${this.o.look}`;
  }

  /** Something presses the ground down on its way from one place to another. `deep` 0–1. */
  press(x0: number, z0: number, x1: number, z1: number, r: number, deep = 0.6): void {
    this.memory.mark(x0 - this.x, z0 - this.z, x1 - this.x, z1 - this.z, r, deep);
  }

  /** A hole with a raised edge. */
  crater(x: number, z: number, r: number, deep = 0.8): void {
    this.press(x, z, x, z, r, deep);
  }

  /** Water: one big patch, and drops all around it. */
  splash(x: number, z: number, r: number, dirX = 0, dirZ = 0): void {
    const at = (px: number, pz: number, size: number, film: number) => this.memory.mark(px - this.x, pz - this.z, px - this.x + dirX * size * 0.8, pz - this.z + dirZ * size * 0.8, size, 0.16, film, 1);
    at(x, z, r * 0.72, 1);
    const n = 9;
    for (let i = 0; i < n; i++) {
      const a = ((i + Math.random() * 0.8) / n) * Math.PI * 2;
      const d = r * (0.75 + Math.random() * 0.75);
      at(x + Math.cos(a) * d, z + Math.sin(a) * d, r * (0.08 + Math.random() * 0.17), 0.6);
    }
  }

  update(dt: number): void {
    this.memory.update(dt);
  }

  dispose(): void {
    this.memory.dispose();
  }
}

/** Somebody's feet: call `step` every frame, and there is a print for every step it takes. */
export class Footprints {
  private at = new Map<object, { x: number; z: number; left: boolean }>();

  constructor(
    private readonly tracks: Tracks,
    /** How long a step is, how big a foot, and how deep it goes. */
    private readonly o: { stride?: number; foot?: number; deep?: number; apart?: number } = {},
  ) {}

  /** `heavy` = it isn't walking but sliding or rolling: a furrow instead of prints. Returns true when a foot comes down. */
  step(who: object, x: number, z: number, vx: number, vz: number, on: boolean, heavy = 0): boolean {
    const { stride = 1.05, foot = 0.2, deep = 0.55, apart = 0.27 } = this.o;
    let a = this.at.get(who);
    if (!a) this.at.set(who, (a = { x, z, left: true }));
    const d = Math.hypot(x - a.x, z - a.z);
    if (!on || d > 4) {
      a.x = x;
      a.z = z;
      return false;
    }
    if (heavy > 0) {
      if (d < 0.12) return false;
      this.tracks.press(a.x, a.z, x, z, heavy, deep * 0.9);
      a.x = x;
      a.z = z;
      return false;
    }
    if (d < stride) return false;
    const v = Math.hypot(vx, vz) || 1;
    const [ux, uz] = [vx / v, vz / v];
    const s = a.left ? 1 : -1;
    const [px, pz] = [x + uz * apart * s, z - ux * apart * s];
    this.tracks.press(px - ux * foot * 0.9, pz - uz * foot * 0.9, px + ux * foot * 0.9, pz + uz * foot * 0.9, foot, deep);
    a.x = x;
    a.z = z;
    a.left = !a.left;
    return true;
  }
}
