import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { wind, type SurfaceOpts } from '../../engine/gfx/surface.ts';
import type { Ctx, Mats } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Where things meet the water: how high the waves are at a point (so a duck
//  can ride on them), foam and rings around whatever stands in the sea, drops
//  that fly – and the sand, which is dark and shiny where a wave has just been.
// ─────────────────────────────────────────────────────────────────────────────

type SeaUniforms = Record<'uTime' | 'uChop' | 'uSpan' | 'tFloor' | 'uFogCol' | 'uFogDensity', THREE.IUniform>;

/** The waves of water.ts (keep in step with its vertex shader). */
const WAVES = /* glsl */ `
  float seaWave(vec2 p, float t) {
    return sin(p.x * 0.11 + t * 1.1) * 0.2 + sin(p.y * 0.083 - t * 0.9) * 0.2 + sin((p.x + p.y) * 0.24 + t * 1.7) * 0.09;
  }
`;

/** One ring of foam around something that stands in the water. */
export interface Ring {
  x: number;
  z: number;
  /** How big the thing is where it goes through the surface. */
  r: number;
  /** 0 = nothing to see. */
  power: number;
}

const RING_VERT = /* glsl */ `
  attribute vec4 ring; attribute float seed;
  uniform float uTime; uniform float uChop; uniform float uSpan; uniform sampler2D tFloor; uniform float uLevel;
  varying vec2 vP; varying float vR; varying float vPower; varying float vSeed; varying float vDist; varying float vDeep;
  ${WAVES}
  void main() {
    // each square is a good deal bigger than its ring, so the ripples have room to run out
    float size = ring.z * 1.25 + 2.4;
    vec2 p = ring.xy + position.xz * size;
    vP = position.xz * size; vR = ring.z; vPower = ring.w; vSeed = seed;
    float ground = texture2D(tFloor, p / (uSpan * 2.0) + 0.5).r;
    vDeep = uLevel - ground;
    float deep = clamp(vDeep * 0.5, 0.12, 1.0);
    vec4 w = vec4(p.x, uLevel + seaWave(p, uTime) * deep * uChop + 0.035, p.y, 1.0);
    vDist = distance(cameraPosition, w.xyz);
    gl_Position = projectionMatrix * viewMatrix * w;
    if (ring.w <= 0.001) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  }
`;
const RING_FRAG = /* glsl */ `
  uniform float uTime; uniform vec3 uFoam; uniform vec3 uFogCol; uniform float uFogDensity;
  varying vec2 vP; varying float vR; varying float vPower; varying float vSeed; varying float vDist; varying float vDeep;
  ${MAT_NOISE}
  void main() {
    float a = atan(vP.y, vP.x);
    float wob = mNoise(vP * 0.9 + vSeed * 7.0 + uTime * 0.25) - 0.5;
    float d = length(vP) - vR - wob * 0.55;
    float lace = mNoise(vP * 3.1 + vec2(uTime * 0.3, -uTime * 0.2) + vSeed) * 0.62 + mNoise(vP * 8.0 - uTime * 0.35) * 0.38;
    // a collar of foam close in …
    float collar = smoothstep(-0.55, -0.05, d) * (1.0 - smoothstep(0.02, 0.62, d + (lace - 0.5) * 0.9));
    // … and rings that run outwards and die
    float run = sin(d * 4.6 - uTime * 3.4 + vSeed * 6.0);
    float k = max(fwidth(d) * 4.6, 0.001);
    float thin = smoothstep(0.72, 0.99, run) * (1.0 - smoothstep(0.5, 1.6, k));
    float rings = thin * smoothstep(0.1, 0.5, d) * exp(-max(d, 0.0) * 0.95) * smoothstep(0.2, 0.55, lace + 0.16);
    float f = max(collar, rings * 0.75) * vPower * smoothstep(0.02, 0.25, vDeep);
    float edge = 1.0 - smoothstep(0.75, 1.0, length(vP) / (vR * 1.25 + 2.4));
    f *= edge;
    if (f < 0.004) discard;
    float fog = 1.0 - exp(-pow(uFogDensity * vDist, 2.0));
    gl_FragColor = vec4(mix(uFoam, uFogCol, fog), f * 0.94);
  }
`;

/** The surface of this world's sea, for everything that floats, stands or splashes in it. */
export class Surf {
  readonly rings: Ring[] = [];
  /** Still water. */
  readonly level: number;
  /** How high the slow swell has lifted it just now. */
  lift = 0;
  t = 0;
  private readonly mesh: THREE.Mesh | null;
  private readonly u: SeaUniforms;
  private foam: THREE.InstancedMesh | null = null;
  private readonly most: number;
  private readonly uLevel = { value: 0 };

  constructor(ctx: Ctx, most = 28) {
    this.most = most;
    this.level = ctx.theme.water!.level;
    this.uLevel.value = this.level;
    // the sea was put into the world before the scenery
    const m = ctx.root.children.find((o) => ((o as THREE.Mesh).material as THREE.ShaderMaterial | undefined)?.uniforms?.tFloor) as THREE.Mesh | undefined;
    this.mesh = m ?? null;
    this.u = m
      ? ((m.material as THREE.ShaderMaterial).uniforms as SeaUniforms)
      : { uTime: { value: 0 }, uChop: { value: 1 }, uSpan: { value: 100 }, tFloor: { value: null }, uFogCol: { value: new THREE.Color() }, uFogDensity: { value: 0 } };
    const g = new THREE.PlaneGeometry(2, 2, 14, 14).rotateX(-Math.PI / 2);
    g.setAttribute('ring', new THREE.InstancedBufferAttribute(new Float32Array(most * 4), 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('seed', new THREE.InstancedBufferAttribute(new Float32Array(most).map((_, i) => (i * 0.618) % 1), 1));
    const mat = new THREE.ShaderMaterial({
      vertexShader: RING_VERT,
      fragmentShader: RING_FRAG,
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      uniforms: { uTime: this.u.uTime, uChop: this.u.uChop, uSpan: this.u.uSpan, tFloor: this.u.tFloor, uFogCol: this.u.uFogCol, uFogDensity: this.u.uFogDensity, uLevel: this.uLevel, uFoam: { value: new THREE.Color(ctx.theme.water!.foam ?? '#fff6ee') } },
    });
    const f = new THREE.InstancedMesh(g, mat, most);
    const one = new THREE.Matrix4();
    for (let i = 0; i < most; i++) f.setMatrixAt(i, one);
    f.frustumCulled = false;
    f.renderOrder = 2;
    f.userData.noShadow = true;
    this.foam = f;
    ctx.add(f);
  }

  /** Foam around something. Change its numbers whenever the thing moves. */
  ring(x: number, z: number, r: number, power = 1): Ring {
    const o = { x, z, r, power };
    if (this.rings.length < this.most) this.rings.push(o);
    return o;
  }

  /** The height of the water at a point, waves and all (over deep water). */
  at(x: number, z: number): number {
    const t = this.t;
    return this.level + this.lift + (Math.sin(x * 0.11 + t * 1.1) * 0.2 + Math.sin(z * 0.083 - t * 0.9) * 0.2 + Math.sin((x + z) * 0.24 + t * 1.7) * 0.09) * this.u.uChop.value;
  }

  update(t: number): void {
    this.t = t;
    // a slow swell: the water creeps up the sand and sinks back again
    this.lift = Math.sin(t * 0.62) * 0.055 + Math.sin(t * 0.27 + 1) * 0.035;
    if (this.mesh) this.mesh.position.y = this.level + this.lift;
    this.uLevel.value = this.level + this.lift;
    const f = this.foam;
    if (!f) return;
    const a = f.geometry.attributes.ring as THREE.InstancedBufferAttribute;
    for (let i = 0; i < this.most; i++) {
      const r = this.rings[i];
      a.setXYZW(i, r?.x ?? 0, r?.z ?? 0, r?.r ?? 0, r?.power ?? 0);
    }
    a.needsUpdate = true;
  }
}

// ───────────────────────────── drops ─────────────────────────────

/** Water that flies: a handful of shiny drops that fall and are gone. */
export class Spray {
  readonly mesh: THREE.InstancedMesh;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  private readonly life: Float32Array;
  private readonly size: Float32Array;
  private next = 0;
  /** Drawn (as nothing) for the first moments, so the first splash doesn't have to wait for its shader. */
  private warm = 0.6;

  constructor(
    private readonly n: number,
    private readonly floor: (x: number, z: number) => number,
  ) {
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.life = new Float32Array(n);
    this.size = new Float32Array(n);
    const m = new THREE.MeshStandardMaterial({ color: '#7fd6ee', roughness: 0.12, transparent: true, depthWrite: false });
    m.onBeforeCompile = (s) => {
      // clear in the middle, with a bright edge and a glint: water, not pebbles
      s.fragmentShader = s.fragmentShader.replace(
        '#include <opaque_fragment>',
        `vec3 dn = normalize(normal);
        float edge = 1.0 - clamp(dot(dn, normalize(vViewPosition)), 0.0, 1.0);
        float glint = smoothstep(0.9, 0.97, dot(dn, normalize(vec3(-0.45, 0.6, 0.66))));
        outgoingLight = mix(outgoingLight + vec3(0.02, 0.09, 0.12), vec3(0.96, 0.97, 0.98), smoothstep(0.1, 1.0, edge) * 0.72);
        outgoingLight = mix(outgoingLight, vec3(1.35), glint);
        diffuseColor.a = max(0.5 + 0.36 * smoothstep(0.1, 0.9, edge), glint);
        #include <opaque_fragment>`,
      );
    };
    m.customProgramCacheKey = () => 'drops';
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 2), m, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noShadow = true;
    for (let i = 0; i < n; i++) this.mesh.setMatrixAt(i, NOWHERE);
  }

  drop(x: number, y: number, z: number, vx: number, vy: number, vz: number, size: number): void {
    const i = this.next;
    this.next = (this.next + 1) % this.n;
    this.p.set([x, y, z], i * 3);
    this.v.set([vx, vy, vz], i * 3);
    this.life[i] = 1.6;
    this.size[i] = size;
  }

  /** A crown of drops around a point. */
  crown(at: THREE.Vector3, n: number, out: number, up: number, size: number, r = 0.6): void {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + Math.random() * 0.5;
      const k = 0.55 + Math.random() * 0.6;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      this.drop(at.x + s * r, at.y + 0.1, at.z + c * r, s * out * k, up * (0.5 + Math.random() * 0.7), c * out * k, size * (0.35 + Math.random() ** 2 * 1.25));
    }
  }

  update(dt: number): void {
    const { p, v, life, size, n, mesh } = this;
    let any = false;
    for (let i = 0; i < n; i++) {
      if (life[i] <= 0) continue;
      any = true;
      life[i] -= dt;
      const j = i * 3;
      v[j + 1] -= 21 * dt;
      p[j] += v[j] * dt;
      p[j + 1] += v[j + 1] * dt;
      p[j + 2] += v[j + 2] * dt;
      if (life[i] <= 0 || (v[j + 1] < 0 && p[j + 1] < this.floor(p[j], p[j + 2]))) {
        life[i] = 0;
        mesh.setMatrixAt(i, NOWHERE);
        continue;
      }
      // a drop is long in the way it flies
      dir.set(v[j], v[j + 1], v[j + 2]);
      const speed = dir.length();
      q.setFromUnitVectors(UP, dir.divideScalar(speed || 1));
      const s = size[i];
      const long = 1 + Math.min(1.1, speed * 0.07);
      mesh.setMatrixAt(i, m4.compose(at.set(p[j], p[j + 1], p[j + 2]), q, sc.set(s, s * long, s)));
    }
    if (any || mesh.visible) mesh.instanceMatrix.needsUpdate = true;
    this.warm -= dt;
    mesh.visible = any || this.warm > 0;
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const NOWHERE = new THREE.Matrix4().makeScale(0, 0, 0);
const dir = new THREE.Vector3();
const at = new THREE.Vector3();
const sc = new THREE.Vector3();
const q = new THREE.Quaternion();
const m4 = new THREE.Matrix4();

// ───────────────────────────── what things are made of ─────────────────────────────

/** The materials of this world. Every size and every kind is a shader of its own, so everybody shares these few. */
export const stuff = (mats: Mats) => ({
  matte: mats.get('matte'),
  gloss: mats.get('gloss'),
  cloth: mats.get('cloth', 0.45),
  wood: mats.get('wood', 1.5),
  varnish: mats.get('varnish', 1.3),
  bark: mats.get('bark', 1.4, { bump: 0.5, tint: 0.35 }),
  stone: mats.get('stone', 2.4),
  glow: mats.get('glow'),
  // (these two run on the same shader as `matte`)
  gold: mats.get('gold', 1, { wrap: 0.03 }),
  skin: mats.get('wax', 1, { wrap: 0.03 }),
});

// ───────────────────────────── thin things ─────────────────────────────

/** Leaves, sails and parasols: they light up when the sun is behind them. `sun` = the way to the sun. */
export function thin(mats: Mats, sun: THREE.Vector3, color: THREE.ColorRepresentation, k = 0.9, o: SurfaceOpts = {}, p: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62, side: THREE.DoubleSide, ...p }), { rimK: 0.08, wrap: 0.05, ...o });
  const inner = m.onBeforeCompile;
  const u = { uSunW: { value: sun.clone() }, uThrough: { value: new THREE.Color(color).multiplyScalar(k) } };
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r);
    Object.assign(s.uniforms, u);
    s.fragmentShader = s.fragmentShader
      .replace('void main() {', 'uniform vec3 uSunW; uniform vec3 uThrough;\nvoid main() {')
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 sv = normalize((viewMatrix * vec4(uSunW, 0.0)).xyz);
          float back = max(dot(-normal, sv), 0.0) * 0.8 + 0.2 * max(dot(-geometryViewDir, sv), 0.0);
          outgoingLight += diffuseColor.rgb * uThrough * back;
        }
        #include <opaque_fragment>`,
      );
  };
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|thin`;
  return m;
}

// ───────────────────────────── the sand ─────────────────────────────

/** Where grass grows on the island: above 0 = a meadow. (The sand's shader asks the same question.) */
export const meadow = (x: number, z: number) => Math.sin(x * 0.047 + 1) * Math.cos(z * 0.055 - 0.4) + 0.45 * Math.sin(x * 0.11 - z * 0.083 + 2.1);

/**
 * The beach: soft ripples from the wind, grains of all colours, and dark, shiny
 * sand at the water's edge with sunlight dancing on the bottom of the sea.
 * `userData.green` = how much of the `meadow` is overgrown (0 around a court, 1 on the island).
 */
export function wetSand(mats: Mats, level: number, o: SurfaceOpts = {}): THREE.Material {
  const m = mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.94, specularIntensity: 0.5 }), { grain: 'none', world: true, rimK: 0, wrap: 0.05, ...o });
  const inner = m.onBeforeCompile;
  const green = { value: 0 };
  m.userData.green = green;
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r);
    s.uniforms.uWind = wind.uWind;
    s.uniforms.uGreen = green;
    const L = level.toFixed(3);
    s.fragmentShader = s.fragmentShader
      .replace(
        'void main() {',
        /* glsl */ `uniform vec4 uWind; uniform float uGreen;
        ${MAT_NOISE}
        float wGrass = 0.0; float wWet = 0.0; float wFilm = 0.0; float wPix = 0.0;
        float wRidge(vec2 p) { return max(0.0, 1.0 - abs(mNoise3(vec3(p, uWind.x * 0.22)) * 2.0 - 1.0)); }
        // how high the sand lies: lumps, and here and there ripples from the wind
        float wLie(vec2 p) {
          float warp = mNoise(p * 0.21) * 5.0 + mNoise(p * 0.8) * 0.9;
          float patch_ = smoothstep(0.38, 0.72, mNoise(p * 0.085 + 3.0));
          float k = 1.0 - smoothstep(0.16, 0.5, wPix * 2.3 / 3.1416);
          float rip = sin(p.x * 0.9 + p.y * 2.1 + warp * 1.6);
          rip = 0.5 + 0.5 * rip; rip *= rip;
          return mNoise(p * 0.3) * 0.12 + mNoise(p * 0.8) * 0.045 + mNoise(p * 1.9 + 4.0) * 0.03 * k + rip * 0.07 * patch_ * k;
        }
        void main() {`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        /* glsl */ `{
          vec2 p = vSP.xz;
          sW = max(fwidth(p.x), fwidth(p.y));
          wPix = sW;
          float t = uWind.x;
          // the same slow swell as in Surf
          float sea = ${L} + sin(t * 0.62) * 0.055 + sin(t * 0.27 + 1.0) * 0.035;
          float n = mNoise(p * 0.42) * 0.7 + mNoise(p * 1.7 + 5.0) * 0.3;
          // grains: a few big ones, many small, and crumbs of shell
          float g = (nz(vec3(p * 9.0, 0.0), 9.0) - 0.5) * 0.12 + (nz(vec3(p * 23.0, 3.0), 23.0) - 0.5) * 0.2;
          diffuseColor.rgb *= 1.0 + g + (mNoise(p * 0.11) - 0.5) * 0.22 + (mNoise(p * 0.9 + 9.0) - 0.5) * 0.09;
          vec2 id = floor(p * 2.6); float h = mHash(id);
          if (h > 0.86) {
            vec2 c = vec2(mHash(id + 3.3), mHash(id + 8.8)) * 0.7 + 0.15;
            float d = (1.0 - smoothstep(0.06, 0.11, length(fract(p * 2.6) - c))) * fine(5.0);
            diffuseColor.rgb = mix(diffuseColor.rgb, h > 0.95 ? vec3(0.95, 0.86, 0.78) : h > 0.91 ? vec3(0.42, 0.25, 0.2) : vec3(0.8, 0.42, 0.33), d * 0.75);
          }
          if (uGreen > 0.0) {
            // meadows: thick in the middle, single tufts at the edge
            float e = sin(p.x * 0.047 + 1.0) * cos(p.y * 0.055 - 0.4) + 0.45 * sin(p.x * 0.11 - p.y * 0.083 + 2.1);
            e += (mNoise(p * 0.23) - 0.5) * 0.9 + (mNoise(p * 1.1 + 3.0) - 0.5) * 0.5 + (nz(vec3(p * 4.0, 2.0), 4.0) - 0.5) * 0.5;
            wGrass = smoothstep(-0.1, 0.16, e) * smoothstep(${L} + 1.1, ${L} + 1.6, vSP.y + (n - 0.5) * 0.4) * uGreen;
            float bl = nz(vec3(p * 6.5, 1.0), 6.5) * 0.38 + nz(vec3(p.x * 17.0, p.y * 14.0, 5.0), 17.0) * 0.36 + nz(vec3(p * 33.0, 9.0), 33.0) * 0.26;
            vec3 gc = mix(vec3(0.035, 0.1, 0.02), vec3(0.2, 0.36, 0.06), smoothstep(0.2, 0.75, bl));
            gc = mix(gc, vec3(0.36, 0.34, 0.09), smoothstep(0.42, 0.85, mNoise(p * 0.31 + 8.0)) * 0.45);
            gc *= 0.82 + 0.36 * mNoise(p * 0.12 + 5.0);
            diffuseColor.rgb = mix(diffuseColor.rgb * mix(1.0, 0.8, smoothstep(-0.5, 0.0, e) * uGreen * step(${L} + 1.1, vSP.y)), gc, wGrass);
          }
          wWet = 1.0 - smoothstep(${L} + 0.2 + n * 0.12, ${L} + 0.36 + n * 0.34, vSP.y);
          wFilm = 1.0 - smoothstep(sea + 0.03 + n * 0.05, sea + 0.17 + n * 0.12, vSP.y);
          diffuseColor.rgb *= mix(vec3(1.0), vec3(0.6, 0.5, 0.47), wWet);
          // what's left of the froth from the last wave
          float line = vSP.y - (${L} + 0.3 + n * 0.22);
          float froth = (1.0 - smoothstep(0.0, 0.05, abs(line))) * smoothstep(0.42, 0.72, mNoise(p * 2.3 + 2.0)) * smoothstep(0.3, 0.6, nz(vec3(p * 7.0, 1.0), 7.0));
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.84, 0.76), froth * 0.4);
          // light through the waves draws a net on the bottom
          float under = sea - vSP.y;
          if (under > 0.0) {
            vec2 q = p * 0.62 + vec2(sin(t * 0.4 + p.y * 0.4), cos(t * 0.33 + p.x * 0.4)) * 0.3;
            float c = pow(min(wRidge(q * 1.1), wRidge(q.yx * 1.35 + 7.3)), 5.0);
            diffuseColor.rgb *= 1.0 + c * 2.6 * smoothstep(0.02, 0.5, under) * exp(-under * 0.28) * fine(1.4);
          }
        }
        #include <roughnessmap_fragment>`,
      )
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.42, wWet * 0.8);\nroughnessFactor = mix(roughnessFactor, 0.13, wFilm);')
      .replace(
        '#include <clearcoat_normal_fragment_begin>',
        /* glsl */ `{
          vec2 p = vSP.xz; float e = 0.05 + wPix * 0.7;
          float h0 = wLie(p);
          vec3 tilt = vec3(h0 - wLie(p + vec2(e, 0.0)), 0.0, h0 - wLie(p + vec2(0.0, e))) / e;
          normal = normalize(normal + (viewMatrix * vec4(tilt, 0.0)).xyz * 0.85 * (1.0 - max(wWet * 0.7, wFilm)) * (1.0 - wGrass * 0.75));
        }
        #include <clearcoat_normal_fragment_begin>`,
      );
  };
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|beach${level}`;
  return m;
}
