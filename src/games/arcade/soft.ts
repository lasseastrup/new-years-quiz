import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A soft ground – snow, whipped cream – that remembers what has moved across
//  it: feet leave prints, worms leave grooves with raised edges, explosions
//  melt it down to what lies underneath and leave it smoking. It fills up
//  again little by little.
//
//  The memory is a small picture on the graphics card, seen from above:
//  red = how deep, green = heat, blue = soot, alpha = the raised edge.
// ─────────────────────────────────────────────────────────────────────────────

const SPLATS = 24;
const RINGS = 10;

export interface SoftOpts {
  /** Size in x and z. */
  w: number;
  h: number;
  kind: 'snow' | 'cream';
  color?: string;
  /** What comes out at the bottom: a colour, or a picture that covers the whole ground. */
  under?: string;
  underMap?: THREE.Texture;
  /** How deep the ground is. */
  depth?: number;
  /** Seconds until a track has filled up again. */
  heal?: number;
  /** Memory: pixels per unit. */
  res?: number;
  /**
   * Light and colour of the game's own on the ground, written in GLSL. `p` is
   * the place (x, z); add to `glow`, change `diffuseColor.rgb`.
   */
  extra?: { uniforms: Record<string, THREE.IUniform>; pars: string; code: string };
}

const MEM_FRAG = /* glsl */ `
  precision highp float;
  varying vec2 vUv;
  uniform sampler2D tPrev; uniform vec2 uSize; uniform float uDt; uniform float uHeal; uniform int uN;
  uniform vec4 uA[${SPLATS}]; uniform vec4 uB[${SPLATS}];
  ${MAT_NOISE}
  void main() {
    vec2 p = (vUv - 0.5) * uSize; p.y = -p.y;
    vec4 v = texture2D(tPrev, vUv);
    v.r = max(0.0, v.r - uDt / uHeal);
    v.a = max(0.0, v.a - uDt / uHeal * 0.7);
    v.g *= exp(-uDt * 1.1);
    v.b = max(0.0, v.b - uDt / (uHeal * 1.3));
    float rough = mNoise(p * 3.1) - 0.5;
    for (int i = 0; i < ${SPLATS}; i++) {
      if (i >= uN) break;
      vec4 a = uA[i], b = uB[i];
      vec2 d = a.zw - a.xy;
      float L = dot(d, d);
      float s = L > 0.0001 ? clamp(dot(p - a.xy, d) / L, 0.0, 1.0) : 0.0;
      float q = length(p - a.xy - d * s) / b.x;
      q += rough * 0.5 * step(0.05, b.z + b.w);
      float k = (1.0 - smoothstep(0.6, 1.0, q));
      float rim = smoothstep(0.82, 1.06, q) * (1.0 - smoothstep(1.06, 1.5, q)) * b.y;
      v.a = max(v.a * (1.0 - k), rim);
      v.r = max(v.r, k * b.y);
      v.g = max(v.g, k * b.z);
      v.b = max(v.b, (1.0 - smoothstep(0.4, 1.25, q)) * b.w);
    }
    gl_FragColor = v;
  }`;

/** What has happened to a ground of `w` × `h` units (its middle at 0, 0). */
export class GroundMemory {
  /** The picture, for a shader (it changes places with another one every frame, so keep the uniform, not the texture). */
  readonly map: THREE.IUniform<THREE.Texture>;
  /** Pixels. */
  readonly width: number;
  readonly height: number;
  private rt: THREE.WebGLRenderTarget[];
  private quad: FullScreenQuad;
  private mem: THREE.ShaderMaterial;
  private queue: [number, number, number, number, number, number, number, number][] = [];

  constructor(
    private renderer: THREE.WebGLRenderer,
    w: number,
    h: number,
    /** Seconds until a track has filled up again. */
    heal = 16,
    res = 34,
  ) {
    const W = (this.width = Math.round(Math.min(1400, w * res)));
    const H = (this.height = Math.round(Math.min(1400, h * res)));
    this.rt = [0, 1].map(() => new THREE.WebGLRenderTarget(W, H, { type: THREE.HalfFloatType, depthBuffer: false, minFilter: THREE.LinearFilter, magFilter: THREE.LinearFilter }));
    this.mem = new THREE.ShaderMaterial({
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
      fragmentShader: MEM_FRAG,
      depthTest: false,
      depthWrite: false,
      blending: THREE.NoBlending,
      uniforms: {
        tPrev: { value: null },
        uSize: { value: new THREE.Vector2(w, h) },
        uDt: { value: 0 },
        uHeal: { value: heal },
        uN: { value: 0 },
        uA: { value: Array.from({ length: SPLATS }, () => new THREE.Vector4()) },
        uB: { value: Array.from({ length: SPLATS }, () => new THREE.Vector4(1, 0, 0, 0)) },
      },
    });
    this.quad = new FullScreenQuad(this.mem);
    this.map = { value: this.rt[0].texture };
    // start with an untouched surface
    const was = renderer.getRenderTarget();
    const clear = renderer.getClearColor(new THREE.Color());
    const alpha = renderer.getClearAlpha();
    renderer.setClearColor(0, 0);
    for (const t of this.rt) {
      renderer.setRenderTarget(t);
      renderer.clear(true, false, false);
    }
    renderer.setRenderTarget(was);
    renderer.setClearColor(clear, alpha);
  }

  /** Something moves from one place to another: how wide (`r`) and deep (0–1) its track is, and what it leaves behind in green and blue (0–1). */
  mark(x0: number, z0: number, x1: number, z1: number, r: number, deep: number, green = 0, blue = 0): void {
    this.queue.push([x0, z0, x1, z1, r, deep, green, blue]);
  }

  update(dt: number): void {
    const m = this.mem.uniforms;
    const n = Math.min(SPLATS, this.queue.length);
    for (let i = 0; i < n; i++) {
      const s = this.queue[i];
      (m.uA.value as THREE.Vector4[])[i].set(s[0], s[1], s[2], s[3]);
      (m.uB.value as THREE.Vector4[])[i].set(s[4], s[5], s[6], s[7]);
    }
    this.queue.splice(0, n);
    m.uN.value = n;
    m.uDt.value = dt;
    m.tPrev.value = this.rt[0].texture;
    const was = this.renderer.getRenderTarget();
    this.renderer.setRenderTarget(this.rt[1]);
    this.quad.render(this.renderer);
    this.renderer.setRenderTarget(was);
    this.rt.reverse();
    this.map.value = this.rt[0].texture;
  }

  dispose(): void {
    for (const t of this.rt) t.dispose();
    this.mem.dispose();
    this.quad.dispose();
  }
}

export class SoftGround {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private memory: GroundMemory;
  private u: Record<string, THREE.IUniform>;
  private nextRing = 0;

  constructor(
    renderer: THREE.WebGLRenderer,
    private o: SoftOpts,
  ) {
    this.memory = new GroundMemory(renderer, o.w, o.h, o.heal, o.res);
    const { width: W, height: H } = this.memory;
    const depth = o.depth ?? 0.22;
    this.u = {
      tMem: this.memory.map,
      uTexel: { value: new THREE.Vector2(1 / W, 1 / H) },
      uDepth: { value: depth },
      uSlope: { value: (depth * W) / o.w / 2 },
      uUnder: { value: new THREE.Color(o.under ?? '#6a5a4a') },
      tUnder: { value: o.underMap ?? null },
      uPower: { value: 1 },
      uPlain: { value: new THREE.Color() },
      uPlainK: { value: 0 },
      uRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, 99, 0)) },
      uRingCol: { value: Array.from({ length: RINGS }, () => new THREE.Color()) },
      ...(o.extra?.uniforms ?? {}),
    };
    const snow = o.kind === 'snow';
    const mat = new THREE.MeshStandardMaterial({ color: o.color ?? (snow ? '#c6d2f0' : '#fff1dc'), roughness: snow ? 0.9 : 0.42, metalness: 0 });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform sampler2D tMem; uniform float uDepth; uniform float uPlainK; varying vec2 vGrd; varying vec2 vGrdUv;')
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          vGrd = vec2(position.x, -position.y);
          vGrdUv = uv;
          { vec4 m_ = texture2D(tMem, uv); transformed.z += (m_.a * 0.45 - m_.r) * uDepth * (1.0 - uPlainK); }`,
        );
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          uniform sampler2D tMem; uniform vec2 uTexel; uniform float uSlope; uniform vec3 uUnder; uniform float uPower; uniform vec3 uPlain; uniform float uPlainK;
          uniform vec4 uRings[${RINGS}]; uniform vec3 uRingCol[${RINGS}];
          ${o.underMap ? 'uniform sampler2D tUnder;' : ''}
          varying vec2 vGrd; varying vec2 vGrdUv;
          ${MAT_NOISE}
          float grdH(vec2 uv) { vec4 m = texture2D(tMem, uv); return m.a * 0.45 - m.r; }
          ${o.extra?.pars ?? ''}`,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          vec4 grdM = texture2D(tMem, vGrdUv);
          grdM *= 1.0 - uPlainK;
          vec3 glow = vec3(0.0);
          {
            vec2 p = vGrd;
            vec3 under = ${o.underMap ? 'texture2D(tUnder, vGrdUv).rgb' : 'uUnder'};
            ${snow ? 'diffuseColor.rgb *= 0.93 + 0.07 * mNoise(p * 0.7);' : ''}
            diffuseColor.rgb = mix(diffuseColor.rgb, under, smoothstep(0.42, 0.85, grdM.r + (mNoise(p * 7.0) - 0.5) * 0.16));
            diffuseColor.rgb *= 1.0 - 0.72 * grdM.b * (0.6 + 0.4 * mNoise(p * 5.0));
            float lava = mNoise(p * 1.9 + mNoise(p * 3.7) * 1.3);
            float ember = grdM.g * grdM.g * smoothstep(0.25, 0.95, lava + grdM.g * 0.3);
            glow += mix(vec3(1.5, 0.16, 0.02), vec3(3.2, 1.25, 0.25), ember) * ember;
            diffuseColor.rgb = mix(diffuseColor.rgb, uPlain, uPlainK);
            ${o.extra?.code ?? ''}
            for (int i = 0; i < ${RINGS}; i++) {
              vec4 r = uRings[i];
              if (r.w <= 0.001) continue;
              float d = length(p - r.xy) - r.z * 15.0;
              glow += uRingCol[i] * exp(-d * d * 0.9) * r.w * exp(-r.z * 2.6) * 0.6;
            }
          }`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          `#include <roughnessmap_fragment>
          roughnessFactor = mix(roughnessFactor, ${snow ? '0.55' : '0.3'}, smoothstep(0.4, 0.9, grdM.r));`,
        )
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `#include <normal_fragment_maps>
          {
            vec2 e = uTexel;
            float hx = grdH(vGrdUv + vec2(e.x, 0.0)) - grdH(vGrdUv - vec2(e.x, 0.0));
            float hy = grdH(vGrdUv + vec2(0.0, e.y)) - grdH(vGrdUv - vec2(0.0, e.y));
            vec3 nw = vec3(-hx * uSlope, 1.0, hy * uSlope);
            vec2 p = vGrd;
            float e2 = 0.09;
            #define GRD_B(q) (${snow ? 'mNoise((q) * 0.8) * 0.9 + mNoise((q) * 3.0) * 0.28 + mNoise((q) * 10.0) * 0.05' : 'sin(length(fract((q) * 0.27) - 0.5) * 22.0 - atan(fract((q).y * 0.27) - 0.5, fract((q).x * 0.27) - 0.5)) * 0.11 + mNoise((q) * 1.4) * 0.35'})
            float b0 = GRD_B(p);
            nw.xz += vec2(b0 - GRD_B(p + vec2(e2, 0.0)), b0 - GRD_B(p + vec2(0.0, e2))) / e2 * 0.24 * (1.0 - smoothstep(0.3, 0.9, grdM.r));
            nw = mix(normalize(nw), vec3(0.0, 1.0, 0.0), uPlainK);
            normal = normalize((viewMatrix * vec4(nw, 0.0)).xyz);
          }`,
        )
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += glow * max(uPower, 0.25);')
        .replace(
          '#include <opaque_fragment>',
          /* glsl */ `{
            float soft = (1.0 - uPlainK) * (1.0 - smoothstep(0.3, 0.8, grdM.r));
            ${
              snow
                ? `vec2 g = vGrd * 9.0; vec2 id = floor(g);
            vec3 v = normalize((vec4(normalize(vViewPosition), 0.0) * viewMatrix).xyz);
            vec3 flake = normalize(vec3(mHash(id + 3.1) - 0.5, 1.1, mHash(id + 7.7) - 0.5));
            float s = pow(max(dot(reflect(-v, flake), normalize(vec3(-0.35, 1.0, 0.42))), 0.0), 30.0);
            outgoingLight += vec3(0.85, 0.93, 1.0) * s * (1.0 - smoothstep(0.05, 0.36, length(fract(g) - 0.5))) * step(0.7, mHash(id)) * 1.6 * soft;
            outgoingLight += diffuseColor.rgb * vec3(0.04, 0.065, 0.12) * soft;`
                : `// light goes a little way into cream
            outgoingLight += diffuseColor.rgb * vec3(0.16, 0.1, 0.07) * soft;`
            }
          }
          #include <opaque_fragment>`,
        );
    };
    mat.customProgramCacheKey = () => `soft|${o.kind}|${o.underMap ? 1 : 0}|${o.extra ? o.extra.code.length : 0}`;
    const seg = (n: number) => Math.min(220, Math.round(n * 7));
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h, seg(o.w), seg(o.h)), mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
    this.mesh.userData.noCast = true;
  }

  /** Press something into the ground, from one place to another. `deep` 0–1. */
  press(x0: number, z0: number, x1: number, z1: number, r: number, deep = 0.6): void {
    this.memory.mark(x0, z0, x1, z1, r, deep);
  }
  /** Burn it away: everything along the line melts, glows and is black afterwards. */
  melt(x0: number, z0: number, x1: number, z1: number, r: number, heat = 1): void {
    this.memory.mark(x0, z0, x1, z1, r, 1, heat, 1);
  }
  /** A ring of light that runs across the ground. */
  ring(x: number, z: number, color: THREE.ColorRepresentation, strength = 1): void {
    const i = this.nextRing;
    this.nextRing = (this.nextRing + 1) % RINGS;
    (this.u.uRings.value as THREE.Vector4[])[i].set(x, z, 0, strength);
    (this.u.uRingCol.value as THREE.Color[])[i].set(color);
  }

  /** Old computers can't do light or bumps: turn it down (0–1), and use a flat colour instead. */
  dress(power: number, plain: string | null): void {
    this.u.uPower.value = power;
    this.u.uPlainK.value = plain ? 1 : 0;
    if (plain) (this.u.uPlain.value as THREE.Color).set(plain);
  }

  update(dt: number): void {
    for (const r of this.u.uRings.value as THREE.Vector4[]) {
      if (r.w <= 0) continue;
      r.z += dt;
      if (r.z > 2.4) r.w = 0;
    }
    this.memory.update(dt);
  }

  /** One of the ground's own settings (those from `extra` too). */
  uniform(name: string): THREE.IUniform | undefined {
    return this.u[name];
  }

  dispose(): void {
    this.memory.dispose();
    this.o.underMap?.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
