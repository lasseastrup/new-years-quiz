import * as THREE from 'three';
import type { Particles } from '../race/fx.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Explosions for the arcade games: balls of fire that boil and turn to
//  smoke, rings that race along the ground, sparks and bits. All the balls are
//  drawn in one go, so a whole street can blow up at once.
// ─────────────────────────────────────────────────────────────────────────────

const WARM = new THREE.Color('#ffd9a0');
const MAX = 150;
const RINGS = 24;

const VERT = /* glsl */ `
  attribute vec2 aFx;
  attribute vec3 aCol;
  varying vec3 vN; varying vec3 vV; varying float vH; varying float vT; varying vec3 vCol;
  float h(vec3 p) { return fract(sin(dot(p, vec3(12.98, 78.23, 37.7))) * 43758.5); }
  float n(vec3 p) {
    vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
    return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y),
               mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z);
  }
  void main() {
    vec3 p = position;
    float t = aFx.x, seed = aFx.y;
    float d = n(p * 2.6 + seed + t * 1.6) * 0.65 + n(p * 5.5 - seed - t * 2.4) * 0.35;
    vH = d; vT = t; vCol = aCol;
    p *= 0.72 + d * 0.62;
    vec4 mv = modelViewMatrix * instanceMatrix * vec4(p, 1.0);
    vN = normalize(mat3(modelViewMatrix) * mat3(instanceMatrix) * normal);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }`;
const FRAG = /* glsl */ `
  varying vec3 vN; varying vec3 vV; varying float vH; varying float vT; varying vec3 vCol;
  void main() {
    float heat = clamp(vH * 1.5 + 0.55 - vT * 1.55, 0.0, 1.0);
    float rim = pow(1.0 - clamp(dot(vN, vV), 0.0, 1.0), 1.5);
    vec3 smoke = mix(vec3(0.05, 0.04, 0.06), vec3(0.2, 0.17, 0.22), vH);
    vec3 fire = mix(vCol * 1.25, mix(vCol, vec3(1.0, 0.8, 0.4), 0.6) * 2.1, smoothstep(0.5, 1.0, heat));
    vec3 c = mix(smoke, fire, smoothstep(0.12, 0.5, heat));
    float a = (1.0 - smoothstep(0.72, 1.0, vT + (1.0 - vH) * 0.35)) * (1.0 - rim * 0.55);
    if (a < 0.01) discard;
    gl_FragColor = vec4(c, a);
  }`;
const RING_VERT = /* glsl */ `
  attribute vec2 aFx;
  attribute vec3 aCol;
  varying vec2 vP; varying float vT; varying vec3 vCol;
  void main() {
    vP = position.xz; vT = aFx.x; vCol = aCol;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }`;
const RING_FRAG = /* glsl */ `
  varying vec2 vP; varying float vT; varying vec3 vCol;
  void main() {
    float r = length(vP);
    float a = smoothstep(0.72, 0.95, r) * (1.0 - smoothstep(0.96, 1.0, r)) * (1.0 - vT) * (1.0 - vT);
    if (a < 0.004) discard;
    gl_FragColor = vec4(vCol * 2.2, a);
  }`;

export interface BoomOpts {
  color?: string;
  size?: number;
  /** How many sparks and bits (1 = normal, 0 = only fire). */
  bits?: number;
  /** Seconds the fire lasts. */
  life?: number;
  /** Seconds before it goes off. */
  delay?: number;
  /** Leave out the ring along the ground. */
  noRing?: boolean;
}

interface Blast {
  t: number;
  delay: number;
  life: number;
  size: number;
  seed: number;
  at: THREE.Vector3;
  color: THREE.Color;
  bits: number;
  hex: string;
}

export class Booms {
  readonly root = new THREE.Group();
  private balls: THREE.InstancedMesh<THREE.IcosahedronGeometry, THREE.ShaderMaterial>;
  private rings: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private lights: THREE.PointLight[] = [];
  private nextLight = 0;
  private list: Blast[] = [];
  private waves: Blast[] = [];
  private v = new THREE.Vector3();
  private m = new THREE.Matrix4();

  constructor(
    private glow: Particles,
    private bits: Particles,
    private smoke: Particles,
  ) {
    const make = <G extends THREE.BufferGeometry>(geo: G, n: number, vertexShader: string, fragmentShader: string, extra: THREE.ShaderMaterialParameters) => {
      geo.setAttribute('aFx', new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage));
      geo.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
      const im = new THREE.InstancedMesh(geo, new THREE.ShaderMaterial({ vertexShader, fragmentShader, transparent: true, depthWrite: false, ...extra }), n);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.count = 0;
      im.frustumCulled = false;
      im.userData.noShadow = true;
      this.root.add(im);
      return im;
    };
    this.rings = make(new THREE.RingGeometry(0.7, 1, 56).rotateX(-Math.PI / 2) as THREE.BufferGeometry, RINGS, RING_VERT, RING_FRAG, { blending: THREE.AdditiveBlending, side: THREE.DoubleSide });
    this.balls = make(new THREE.IcosahedronGeometry(1, 5), MAX, VERT, FRAG, {});
    // the two latest bangs light up everything around them
    for (let i = 0; i < 2; i++) {
      const l = new THREE.PointLight('#ffffff', 0, 16, 1.5);
      this.lights.push(l);
      this.root.add(l);
    }
    this.rings.renderOrder = 2;
    this.balls.renderOrder = 3;
  }

  fire(at: THREE.Vector3, o: BoomOpts = {}): void {
    const hex = o.color ?? '#ff7a1a';
    const b: Blast = { t: 0, delay: o.delay ?? 0, life: o.life ?? 0.75, size: o.size ?? 1, seed: Math.random() * 50, at: at.clone(), color: new THREE.Color(hex), bits: o.bits ?? 1, hex };
    if (this.list.length >= MAX) this.list.shift();
    this.list.push(b);
    if (!o.noRing) {
      const l = this.lights[this.nextLight];
      this.nextLight = (this.nextLight + 1) % this.lights.length;
      l.position.set(at.x, at.y + 1.4 * b.size, at.z);
      l.color.set(hex).lerp(WARM, 0.35);
      l.intensity = 46 * b.size;
      l.distance = 9 + b.size * 5;
      if (this.waves.length >= RINGS) this.waves.shift();
      this.waves.push({ ...b, at: at.clone().setY(Math.max(0.06, at.y - b.size * 0.7)) });
    }
    if (!b.delay) this.sparks(b);
  }

  private sparks(b: Blast): void {
    const { size, bits: k, at, hex } = b;
    if (k <= 0) return;
    this.glow.emit(at, { count: Math.round(46 * k), jitter: 0.25 * size, spread: 9 * Math.sqrt(size), vel: this.v.set(0, 4 * size, 0), gravity: 11, drag: 1.6, colors: [hex, '#ffe14d', '#ffffff'], size: [0.14 * size, 0.42 * size], life: [0.35, 0.95] });
    this.bits.emit(at, { count: Math.round(18 * k), jitter: 0.3 * size, spread: 6 * Math.sqrt(size), vel: this.v.set(0, 6 * size, 0), gravity: 16, drag: 0.5, colors: [hex, '#3a3048', '#ffffff'], size: [0.12 * size, 0.28 * size], life: [0.6, 1.2] });
    this.smoke.emit(at, { count: Math.round(8 * k), jitter: 0.5 * size, spread: 1.6 * size, vel: this.v.set(0, 1.8, 0), drag: 1.2, colors: ['#4a4358', '#6a6078', '#2f2a3c'], size: [0.7 * size, 1.4 * size], life: [0.7, 1.5], grow: 1.9 });
  }

  update(dt: number): void {
    for (const l of this.lights) l.intensity = l.intensity < 0.05 ? 0 : l.intensity * Math.exp(-dt * 6.5);
    const go = (b: Blast): boolean => {
      if (b.delay > 0) {
        b.delay -= dt;
        return true;
      }
      b.t += dt / b.life;
      return b.t < 1;
    };
    for (const b of this.list) if (b.delay > 0 && b.delay - dt <= 0) this.sparks(b);
    this.list = this.list.filter(go);
    this.waves = this.waves.filter(go);
    this.write(this.balls, this.list, (b, e) => {
      const s = b.size * (0.35 + e * 1.15);
      this.m.makeScale(s, s, s).setPosition(b.at.x, b.at.y + b.t * b.life * b.size * 0.7, b.at.z);
    });
    this.write(this.rings, this.waves, (b, e) => {
      const s = b.size * (0.4 + e * 3.4);
      this.m.makeScale(s, 1, s).setPosition(b.at);
    });
  }

  private write(im: THREE.InstancedMesh, list: Blast[], place: (b: Blast, e: number) => void): void {
    const fx = im.geometry.attributes.aFx as THREE.InstancedBufferAttribute;
    const col = im.geometry.attributes.aCol as THREE.InstancedBufferAttribute;
    let n = 0;
    for (const b of list) {
      if (b.delay > 0) continue;
      place(b, 1 - Math.pow(1 - b.t, 4));
      im.setMatrixAt(n, this.m);
      fx.setXY(n, b.t, b.seed);
      col.setXYZ(n, b.color.r, b.color.g, b.color.b);
      n++;
    }
    im.count = n;
    if (!n) return;
    im.instanceMatrix.needsUpdate = fx.needsUpdate = col.needsUpdate = true;
  }

  dispose(): void {
    for (const im of [this.balls, this.rings]) {
      im.geometry.dispose();
      im.material.dispose();
      im.dispose();
    }
  }
}
