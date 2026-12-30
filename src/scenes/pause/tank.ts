import * as THREE from 'three';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';
import { skyEnvironment } from '../../engine/gfx/light.ts';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { quality } from '../../engine/gfx/quality.ts';
import type { Show } from '../../engine/show.ts';
import { ArcadeView } from '../../games/arcade/view.ts';
import { LIGHT } from '../../games/final/bulbs.ts';
import { Rng } from '../../games/kit.ts';
import { Build, Mats } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE WATER. An aquarium is mostly light: it comes down through the waves, and
//  they draw it as a net that wanders over the sand, the cake and the cod. The
//  net is one small picture, painted anew thirty times a second, and the big
//  lamp above the tank shines through it like a slide projector – so it lies
//  right on everything, and nothing needs to know about it.
//
//  It has to be cheap: this may be on the screen for an hour. No contact shadows,
//  no sun rays from the pipeline, and everything that floats (specks, confetti,
//  bubbles) is a fixed number of things that are used again and again.
// ─────────────────────────────────────────────────────────────────────────────

/** Where the surface is, and the sides (for whoever swims about in front). */
export const TOP = 13.6;
export const SIDE = 10.6;

const { lerp, smoothstep } = THREE.MathUtils;
const c0 = new THREE.Color();

/** How high the sand is. Flat where things stand; it rises at the back and at the sides, so nobody sees where it ends. */
export function sand(x: number, z: number): number {
  const waves = Math.sin(x * 0.42 + 1.3) * 0.09 + Math.sin(z * 0.7 + x * 0.21) * 0.08 + Math.sin(x * 0.13 - z * 0.33) * 0.14;
  return waves + smoothstep(-z, 7, 30) * 3 + smoothstep(Math.abs(x), 10, 24) * 2.4;
}

/** The water in the afternoon, and at night. */
const WATER = {
  high: ['#3fb8ea', '#2c63b8'],
  mid: ['#0e62ae', '#0e2a68'],
  low: ['#093a74', '#061234'],
} as const;
/** From one afternoon to the next (seconds). */
const DAY = 17 * 60;
/** 0 = day, 1 = night: a while of each, and two or three minutes to get there. */
const dusk = (age: number): number => {
  const k = (age / DAY) % 1;
  return smoothstep(k, 0.4, 0.56) * (1 - smoothstep(k, 0.84, 1));
};

const NET = /* glsl */ `
  float ridge(vec2 p) { return 1.0 - abs(mNoise(p) * 2.0 - 1.0); }
  float net(vec2 q, float t) {
    q += 0.55 * vec2(mNoise(q * 0.8 + t * 0.19), mNoise(q.yx * 0.8 - t * 0.16));
    mat2 r = mat2(0.8, 0.6, -0.6, 0.8);
    float a = ridge(q * 1.02 + vec2(t * 0.15, t * 0.1));
    float b = ridge(r * q * 1.27 + 7.3 - vec2(t * 0.12, -t * 0.1));
    return pow(min(a, b), 4.5);
  }
`;

const BACK_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform float uT; uniform float uTop; uniform vec3 uHigh; uniform vec3 uMid; uniform vec3 uLow; uniform float uFog;
  ${MAT_NOISE}
  ${NET}
  void main() {
    vec3 d = normalize(vDir);
    vec3 c = mix(uMid, uHigh, 0.75 * pow(clamp(d.y * 1.9, 0.0, 1.0), 0.9));
    c = mix(c, uLow, pow(clamp(-d.y * 2.6 + 0.12, 0.0, 1.0), 0.75));
    // it's lighter in the middle, where the lamp is
    float side = d.x / max(0.2, -d.z);
    c *= 0.72 + 0.5 * exp(-side * side * 2.2);
    c = mix(c, c * vec3(1.05, 0.72, 1.35), 0.55 * smoothstep(0.25, 0.75, abs(side)));
    if (d.y > 0.02) {
      // the surface from below
      float far = (uTop - cameraPosition.y) / d.y;
      vec2 p = cameraPosition.xz + d.xz * far;
      float fog = exp(-far * uFog * 0.62);
      float w = net(p * vec2(0.42, 0.3), uT * 1.6);
      float w2 = net(p * vec2(0.17, 0.12) + 5.0, uT * 1.1);
      float lamp = exp(-dot(p - vec2(-2.0, -15.0), p - vec2(-2.0, -15.0)) * 0.0035);
      vec3 s = mix(uMid * 1.1, uHigh * 1.25, 0.3 + 0.5 * w2 + 0.35 * lamp);
      s += vec3(0.75, 0.95, 1.0) * (w * (0.55 + 1.5 * lamp) + w2 * 0.3 * lamp);
      c = mix(c, s, fog);
    }
    gl_FragColor = vec4(c, 1.0);
  }
`;

const NET_FRAG = /* glsl */ `
  varying vec2 vUv; uniform float uT;
  ${MAT_NOISE}
  ${NET}
  void main() {
    vec2 q = vUv * 30.0;
    float c = net(q, uT);
    float wide = net(q * 0.45 + 11.0, uT * 0.8);
    gl_FragColor = vec4(vec3(0.42) + vec3(2.0, 2.3, 2.15) * c + vec3(0.7, 0.75, 0.8) * wide, 1.0);
  }
`;

/** The picture, plus the net of light that's painted for it. */
class TankView extends ArcadeView {
  private readonly at: THREE.WebGLRenderTarget;
  private readonly paint = new THREE.ShaderMaterial({
    vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }',
    fragmentShader: NET_FRAG,
    uniforms: { uT: { value: 0 } },
    depthTest: false,
    depthWrite: false,
    blending: THREE.NoBlending,
    toneMapped: false,
  });
  private readonly quad = new FullScreenQuad(this.paint);
  private painted = -9;
  /** The water's own time. */
  t = 0;

  constructor(private readonly card: THREE.WebGLRenderer) {
    super(card, 1);
    const size = quality.tier.shadow >= 2048 ? 1024 : 512;
    this.at = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.at.texture.name = 'net';
  }
  get net(): THREE.Texture {
    return this.at.texture;
  }
  override render(): void {
    if (Math.abs(this.t - this.painted) > 0.03) {
      this.painted = this.t;
      this.paint.uniforms.uT.value = this.t;
      const old = this.card.getRenderTarget();
      this.card.setRenderTarget(this.at);
      this.quad.render(this.card);
      this.card.setRenderTarget(old);
    }
    super.render();
  }
  override dispose(): void {
    super.dispose();
    this.at.dispose();
    this.paint.dispose();
    this.quad.dispose();
  }
}

export class Tank {
  readonly view: TankView;
  readonly scene: THREE.Scene;
  readonly root = new THREE.Group();
  readonly mats = new Mats(0, '#bfe9ff');
  readonly rng = new Rng(2026);
  readonly bubbles: Bubbles;
  t = 0;
  /**
   * How long the break has lasted (seconds). Once in a while evening falls in the tank: so slowly that
   * nobody sees it happen, and then the letters and the jellyfish are what one sees by. (And a television
   * that shows the same picture for an hour is glad of a change.)
   */
  age = 0;
  /** 0 = day, 1 = night (also for the shaders). */
  readonly night = { value: 0 };
  /** Lamps that belong to the things down here: at night they get to shine more. */
  readonly lights: { o: THREE.PointLight; day: number; night: number }[] = [];
  private readonly tone = { high: new THREE.Color(), mid: new THREE.Color(), low: new THREE.Color() };
  private sun!: THREE.SpotLight;
  private sky!: THREE.HemisphereLight;
  /** What moves by itself, and what has to be thrown away in the end. */
  private readonly movers: ((dt: number, t: number) => void)[] = [];
  private readonly rest: (() => void)[] = [];
  private readonly clock = { value: 0 };

  constructor(show: Show) {
    const { renderer } = show.stage;
    const view = (this.view = new TankView(renderer));
    this.scene = view.scene;
    this.scene.add(this.root);
    const fog = new THREE.FogExp2(0, 0.024);
    fog.color = this.tone.mid;
    this.scene.fog = fog;
    view.pipe.ao.strength = 0;
    view.pipe.rays.dir = null;
    view.pipe.dof.amount = 0;
    view.pipe.setGrade({ contrast: 0.1, saturation: 1.12, vignette: 0.3, grain: 0.012, shadows: [0, 0.004, 0.02], highlights: [0.03, 0.015, -0.01] });
    view.pipe.setBloom([0.36, 0.6, 1.0]);
    view.exposure = 1.04;

    this.lamps(renderer);
    this.water();
    this.floor();
    this.shafts();
    this.specks();
    this.confetti();
    this.bubbles = new Bubbles(this.root, this.clock);
    this.weather();
  }

  /** What time of the day it is down here. */
  private weather(): void {
    const k = (this.night.value = dusk(this.age));
    for (const n of ['high', 'mid', 'low'] as const) this.tone[n].set(WATER[n][0]).lerp(c0.set(WATER[n][1]), k);
    this.view.pipe.clearColor.copy(this.tone.low);
    this.sun.intensity = lerp(1.75, 0.5, k);
    this.sun.color.set('#f2fbff').lerp(c0.set('#8fb2ff'), k);
    this.sky.intensity = lerp(0.95, 0.5, k);
    this.scene.environmentIntensity = lerp(0.36, 0.17, k);
    for (const l of this.lights) l.o.intensity = lerp(l.day, l.night, k);
  }

  onMove(fn: (dt: number, t: number) => void): void {
    this.movers.push(fn);
  }
  onEnd(fn: () => void): void {
    this.rest.push(fn);
  }

  // ───────────────────────────── light ─────────────────────────────

  private lamps(renderer: THREE.WebGLRenderer): void {
    const env = skyEnvironment(renderer, {
      top: '#bff0ff',
      horizon: '#2f86c6',
      ground: '#3a4f58',
      lamps: [
        { dir: [-0.3, 1, 0.25], color: '#ffffff', strength: 7, size: 0.4 },
        { dir: [0.8, 0.25, 0.6], color: '#ffb46a', strength: 2.2, size: 0.3 },
        { dir: [-0.8, 0.2, 0.6], color: '#7fd8ff', strength: 1.6, size: 0.35 },
      ],
    });
    this.scene.environment = env.texture;
    this.onEnd(() => env.dispose());

    this.sky = new THREE.HemisphereLight('#7fcfff', '#4b4f5c', 1);
    this.root.add(this.sky);
    // the big lamp, with the net in front of it
    const sun = (this.sun = new THREE.SpotLight('#ffffff', 1, 0, 0.6, 0.3, 0));
    sun.position.set(-7, 46, 15);
    sun.target.position.set(0, 0, -5);
    sun.map = this.view.net;
    const shadow = () => {
      const size = Math.min(2048, quality.tier.shadow);
      sun.castShadow = size > 0;
      if (size) sun.shadow.mapSize.set(size, size);
      sun.shadow.map?.dispose();
      sun.shadow.map = null;
    };
    sun.shadow.camera.near = 25;
    sun.shadow.camera.far = 70;
    sun.shadow.bias = -0.0006;
    sun.shadow.normalBias = 0.035;
    sun.shadow.radius = 3;
    sun.shadow.intensity = 0.72;
    shadow();
    this.onEnd(quality.onChange(shadow));
    this.onEnd(() => sun.shadow.map?.dispose());
    this.root.add(sun, sun.target);
  }

  // ───────────────────────────── water and sand ─────────────────────────────

  private water(): void {
    const m = new THREE.ShaderMaterial({
      name: 'Water',
      side: THREE.BackSide,
      depthWrite: false,
      vertexShader: 'varying vec3 vDir; void main() { vec4 w = modelMatrix * vec4(position, 1.0); vDir = w.xyz - cameraPosition; gl_Position = projectionMatrix * viewMatrix * w; }',
      fragmentShader: BACK_FRAG,
      uniforms: {
        uT: this.clock,
        uTop: { value: TOP },
        uHigh: { value: this.tone.high },
        uMid: { value: this.tone.mid },
        uLow: { value: this.tone.low },
        uFog: { value: 0.045 },
      },
    });
    const dome = new THREE.Mesh(new THREE.SphereGeometry(180, 40, 24), m);
    dome.renderOrder = -10;
    dome.frustumCulled = false;
    this.root.add(dome);
  }

  private floor(): void {
    const g = new THREE.PlaneGeometry(110, 62, 150, 90).rotateX(-Math.PI / 2).translate(0, 0, -18);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, sand(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const [a, b, c] = [new THREE.Color('#dcb981'), new THREE.Color('#b08a5a'), new THREE.Color('#f0d6a4')];
    const n = (x: number, z: number) => 0.5 + 0.5 * Math.sin(x * 0.5 + Math.sin(z * 0.6) * 1.7) * Math.sin(z * 0.43 + x * 0.17);
    const b0 = new Build();
    // (soft hollows and no single grains: they'd be as small as the pixels, and flicker – and this has to be calm)
    b0.add(this.mats.get('plaster', 2.8, { world: true, bump: 0.62, tint: 0.42 }), g, (x, y, z, out) => out.copy(a).lerp(b, n(x, z) * 0.75).lerp(c, smoothstep(y, 0.1, 0.35) * 0.4));
    for (const m of b0.into(this.root)) {
      m.receiveShadow = true;
      m.frustumCulled = false;
    }
  }

  // ───────────────────────────── what floats in it ─────────────────────────────

  /** Light one can see on its way down. */
  private shafts(): void {
    const list: [x: number, z: number, wide: number, k: number][] = [[-11, -7, 3.4, 0.9], [-6.5, -9, 2.4, 0.7], [-3.4, -5, 1.7, 0.5], [0.6, -10, 4.4, 1], [4.2, -6, 2, 0.55], [7.6, -9, 3.2, 0.8], [12, -8, 4, 0.8], [-1.6, 2.6, 1.3, 0.22], [6.4, 3, 1.6, 0.2]];
    const g = new THREE.PlaneGeometry(1, 1, 1, 6);
    const at = new Float32Array(list.length * 4);
    list.forEach((l, i) => at.set(l, i * 4));
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = g.index;
    ig.attributes = g.attributes;
    ig.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    ig.instanceCount = list.length;
    const m = new THREE.ShaderMaterial({
      name: 'WaterShafts',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...LIGHT,
      uniforms: { uT: this.clock, uNight: this.night, uC: { value: new THREE.Color('#8fdcff') } },
      vertexShader: /* glsl */ `
        attribute vec4 at; uniform float uT; varying vec2 vP; varying float vK; varying float vSeed;
        void main() {
          float down = 0.5 - position.y;
          vSeed = at.x * 1.7;
          vP = vec2(position.x * 2.0, down);
          vK = at.w * (0.62 + 0.38 * sin(uT * 0.21 + at.x)) ;
          float x = at.x + down * 2.6 + sin(uT * 0.11 + at.x * 0.7) * 0.7 * (0.4 + down) + position.x * at.z * (0.55 + down * 0.9);
          gl_Position = projectionMatrix * viewMatrix * vec4(x, mix(14.6, -0.6, down), at.y, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uT; uniform float uNight; uniform vec3 uC; varying vec2 vP; varying float vK; varying float vSeed;
        ${MAT_NOISE}
        void main() {
          float edge = pow(max(0.0, 1.0 - vP.x * vP.x), 1.6);
          float fine = mNoise(vec2(vP.x * 3.2 + vSeed + uT * 0.07, uT * 0.05 + vSeed)) * 0.65 + mNoise(vec2(vP.x * 7.5 - uT * 0.06, vSeed)) * 0.35;
          float fall = smoothstep(0.0, 0.08, vP.y) * pow(max(0.0, 1.0 - vP.y), 1.25);
          gl_FragColor = vec4(uC * edge * (0.35 + 0.9 * fine) * fall * vK * mix(0.13, 0.045, uNight), 1.0);
        }`,
    });
    const mesh = new THREE.Mesh(ig, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 4;
    this.root.add(mesh);
    this.onEnd(() => g.dispose());
  }

  private specks(): void {
    const n = Math.round(150 + 190 * Math.min(1, quality.tier.density));
    const pos = new Float32Array(n * 3);
    const seed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      pos.set([this.rng.range(-15, 15), this.rng.range(0, 14), this.rng.range(-13, 9)], i * 3);
      seed[i] = this.rng.next();
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
    const m = new THREE.ShaderMaterial({
      name: 'Specks',
      transparent: true,
      depthWrite: false,
      ...LIGHT,
      uniforms: { uT: this.clock, uNight: this.night, uPx: { value: 1080 } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uT; uniform float uNight; uniform float uPx; varying float vK;
        void main() {
          vec3 p = position;
          p.x = mod(p.x + 15.0 + uT * (0.05 + seed * 0.12) + sin(uT * 0.3 + seed * 40.0) * 0.5, 30.0) - 15.0;
          p.y = mod(p.y + uT * (0.03 - seed * 0.09) + sin(uT * 0.23 + seed * 17.0) * 0.3 + 14.0, 14.0);
          vec4 mv = viewMatrix * vec4(p, 1.0);
          vK = (0.35 + 0.65 * sin(uT * (0.3 + seed * 0.4) + seed * 60.0) * sin(uT * 0.17 + seed * 9.0)) * (0.3 + 0.7 * seed) * (1.0 + 1.6 * uNight);
          gl_Position = projectionMatrix * mv;
          gl_PointSize = min(9.0, uPx * (0.05 + seed * 0.06) / -mv.z);
        }`,
      fragmentShader: 'varying float vK; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; gl_FragColor = vec4(vec3(0.65, 0.9, 1.0) * max(0.0, vK) * pow(max(0.0, 1.0 - r), 1.5) * 0.55, 1.0); }',
    });
    const pts = new THREE.Points(g, m);
    pts.frustumCulled = false;
    pts.renderOrder = 5;
    this.root.add(pts);
    this.onMove(() => (m.uniforms.uPx.value = this.view.pixelHeight));
  }

  /** It is New Year's Eve, after all: a little gold and paper sinks slowly through the water, and never arrives. */
  private confetti(): void {
    const n = 64;
    const ig = new THREE.InstancedBufferGeometry();
    const g = new THREE.PlaneGeometry(0.17, 0.11);
    ig.index = g.index;
    ig.attributes = g.attributes;
    const at = new Float32Array(n * 4);
    const tone = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      at.set([this.rng.range(-13, 13), this.rng.range(0, 14), this.rng.range(-8, 3.4), this.rng.next()], i * 4);
      c.set(this.rng.pick(['#ffd45a', '#ffd45a', '#ff7ab0', '#7fe6ff', '#fff3d8', '#b48cff', '#7ee8a8']));
      tone.set([c.r, c.g, c.b], i * 3);
    }
    ig.setAttribute('at', new THREE.InstancedBufferAttribute(at, 4));
    ig.setAttribute('tone', new THREE.InstancedBufferAttribute(tone, 3));
    ig.instanceCount = n;
    const m = new THREE.ShaderMaterial({
      name: 'SunkenConfetti',
      side: THREE.DoubleSide,
      uniforms: { uT: this.clock, uNight: this.night, uFog: { value: this.tone.mid } },
      vertexShader: /* glsl */ `
        attribute vec4 at; attribute vec3 tone; uniform float uT; uniform float uNight; varying vec3 vC; varying float vFog;
        void main() {
          float s = at.w;
          float a = uT * (0.35 + s * 0.5) + s * 40.0;
          float b = uT * (0.27 + s * 0.35) + s * 91.0;
          vec3 q = position;
          q = vec3(q.x, q.y * cos(a), q.y * sin(a));
          q = vec3(q.x * cos(b) + q.z * sin(b), q.y, -q.x * sin(b) + q.z * cos(b));
          vec3 nn = vec3(0.0, -sin(a), cos(a)); nn = vec3(nn.z * sin(b), nn.y, nn.z * cos(b));
          vec3 p = at.xyz;
          p.y = mod(p.y - uT * (0.09 + s * 0.09), 14.0) - 0.2;
          p.x += sin(uT * 0.33 + s * 30.0) * 0.7;
          vec4 mv = viewMatrix * vec4(p + q, 1.0);
          float shine = pow(abs(dot(nn, normalize(vec3(-0.3, 0.75, 0.6)))), 3.0);
          vC = tone * (0.3 + 0.45 * abs(nn.y) + 0.9 * shine) * mix(1.0, 0.5, uNight);
          vFog = 1.0 - exp(-pow(0.024 * length(mv.xyz), 2.0));
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'uniform vec3 uFog; varying vec3 vC; varying float vFog; void main() { gl_FragColor = vec4(mix(vC, uFog, vFog), 1.0); }',
    });
    const mesh = new THREE.Mesh(ig, m);
    mesh.frustumCulled = false;
    this.root.add(mesh);
    this.onEnd(() => g.dispose());
  }

  // ───────────────────────────── every frame ─────────────────────────────

  update(dt: number): void {
    this.t += dt;
    this.clock.value = this.view.t = this.t;
    this.weather();
    for (const m of this.movers) m(dt, this.t);
    this.bubbles.update(dt);
  }

  dispose(): void {
    for (const f of this.rest) f();
    this.view.dispose();
  }
}

// ───────────────────────────── bubbles ─────────────────────────────

const BIG = 14;
const SMALL = 170;

/** A bubble that means something to somebody: whoever has it moves it. */
export interface Big {
  x: number;
  y: number;
  z: number;
  /** 0 = it isn't there. */
  r: number;
}

/**
 * All the bubbles in the tank are one thing to draw. The small ones look after
 * themselves (they rise, wobble and are gone at the surface); the big ones
 * belong to whoever has blown them.
 */
export class Bubbles {
  readonly big: Big[] = Array.from({ length: BIG }, () => ({ x: 0, y: 0, z: 0, r: 0 }));
  private readonly p = new Float32Array(SMALL * 4);
  private readonly v = new Float32Array(SMALL * 3);
  private readonly seed = new Float32Array(BIG + SMALL);
  private next = 0;
  private readonly spot: THREE.InstancedBufferAttribute;

  constructor(root: THREE.Object3D, clock: THREE.IUniform<number>) {
    const g = new THREE.PlaneGeometry(2, 2);
    const ig = new THREE.InstancedBufferGeometry();
    ig.index = g.index;
    ig.attributes = g.attributes;
    this.spot = new THREE.InstancedBufferAttribute(new Float32Array((BIG + SMALL) * 4), 4).setUsage(THREE.DynamicDrawUsage);
    ig.setAttribute('spot', this.spot);
    for (let i = 0; i < this.seed.length; i++) this.seed[i] = (i * 0.618) % 1;
    ig.setAttribute('seed', new THREE.InstancedBufferAttribute(this.seed, 1));
    ig.instanceCount = BIG + SMALL;
    const m = new THREE.ShaderMaterial({
      name: 'Bubbles',
      transparent: true,
      depthWrite: false,
      uniforms: { uT: clock },
      vertexShader: /* glsl */ `
        attribute vec4 spot; attribute float seed; uniform float uT; varying vec2 vP; varying float vBig; varying float vSeed; varying float vFog;
        void main() {
          vP = position.xy; vSeed = seed; vBig = smoothstep(0.25, 0.7, spot.w);
          float q = sin(uT * 4.2 + seed * 40.0) * 0.045 * smoothstep(0.05, 0.4, spot.w);
          vec4 mv = viewMatrix * vec4(spot.xyz, 1.0);
          mv.xy += position.xy * spot.w * vec2(1.0 + q, 1.0 - q);
          vFog = exp(-pow(0.024 * length(mv.xyz), 2.0));
          gl_Position = spot.w > 0.001 ? projectionMatrix * mv : vec4(2.0, 2.0, 2.0, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uT; varying vec2 vP; varying float vBig; varying float vSeed; varying float vFog;
        void main() {
          float r = length(vP);
          float aa = fwidth(r) + 0.004;
          float in_ = 1.0 - smoothstep(1.0 - aa * 1.6, 1.0, r);
          if (in_ <= 0.0) discard;
          float rim = smoothstep(0.55, 0.98, r); rim *= rim;
          float hi = 1.0 - smoothstep(0.1, 0.2, length((vP - vec2(-0.4, 0.46)) * vec2(1.0, 1.25)));
          float hi2 = 1.0 - smoothstep(0.035, 0.08, length(vP - vec2(-0.16, 0.68)));
          vec2 dir = vP / max(r, 0.001);
          float low = (1.0 - smoothstep(0.0, 0.2, abs(r - 0.76))) * pow(max(0.0, dot(dir, normalize(vec2(0.62, -0.78)))), 3.0);
          vec3 film = 0.5 + 0.5 * cos(6.2831 * (vec3(0.0, 0.33, 0.67) + r * 1.3 + vP.y * 0.55 + vSeed + uT * 0.06));
          vec3 c = mix(vec3(0.62, 0.9, 1.0), film * 1.15, 0.6 * vBig) * (rim * 0.95 + low * 0.6) + vec3(1.0) * (hi * 1.1 + hi2 * 0.9);
          float a = clamp(rim * 0.62 + low * 0.38 + hi * 0.95 + hi2 * 0.8 + 0.05, 0.0, 1.0) * in_;
          gl_FragColor = vec4(c / max(0.35, a), a * (0.25 + 0.75 * vFog));
        }`,
    });
    const mesh = new THREE.Mesh(ig, m);
    mesh.frustumCulled = false;
    mesh.renderOrder = 6;
    root.add(mesh);
  }

  /** One small bubble. The oldest one makes room for it. */
  blow(x: number, y: number, z: number, r: number, vx = 0, vy = 0.6, vz = 0): void {
    const i = this.next;
    this.next = (this.next + 1) % SMALL;
    this.p.set([x, y, z, r], i * 4);
    this.v.set([vx, vy, vz], i * 3);
  }
  /** A puff of them around a place. */
  puff(x: number, y: number, z: number, n: number, spread: number, r = 0.1, up = 0.8): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * 6.283;
      const d = Math.sqrt(Math.random()) * spread;
      this.blow(x + Math.cos(a) * d, y + Math.sin(a) * d, z + (Math.random() - 0.5) * spread, r * (0.35 + Math.random() * 0.9), Math.cos(a) * d * 1.4, up * (0.4 + Math.random()) + Math.sin(a) * d, (Math.random() - 0.5) * d);
    }
  }

  update(dt: number): void {
    const { p, v, spot } = this;
    const to = spot.array as Float32Array;
    for (let i = 0; i < BIG; i++) {
      const b = this.big[i];
      to[i * 4] = b.x;
      to[i * 4 + 1] = b.y;
      to[i * 4 + 2] = b.z;
      to[i * 4 + 3] = b.r;
    }
    const slow = Math.exp(-dt * 1.8);
    for (let i = 0; i < SMALL; i++) {
      const [a, b] = [i * 4, i * 3];
      const r = p[a + 3];
      if (r > 0) {
        // the bigger, the faster; they all find their own way up
        const want = 0.75 + r * 5;
        v[b] *= slow;
        v[b + 1] += (want - v[b + 1]) * (1 - Math.exp(-dt * 1.5));
        v[b + 2] *= slow;
        const w = Math.sin(p[a + 1] * 2.4 + this.seed[i] * 40) * 0.32 * (1 - Math.min(0.8, r));
        p[a] += (v[b] + w) * dt;
        p[a + 1] += v[b + 1] * dt;
        p[a + 2] += v[b + 2] * dt;
        if (p[a + 1] > TOP - 0.1) p[a + 3] = 0;
      }
      const o = (BIG + i) * 4;
      to[o] = p[a];
      to[o + 1] = p[a + 1];
      to[o + 2] = p[a + 2];
      to[o + 3] = p[a + 3];
    }
    spot.needsUpdate = true;
  }
}
