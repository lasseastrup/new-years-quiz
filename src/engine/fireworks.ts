import * as THREE from 'three';
import { rand, pick } from './util.ts';
import { textPoints } from './textures.ts';

export type BurstShape = 'peony' | 'ring' | 'heart' | 'willow' | 'crackle' | 'palm' | 'smiley' | 'flag';

export interface LaunchOpts {
  from?: THREE.Vector3;
  to?: THREE.Vector3;
  shape?: BurstShape;
  colors?: string[];
  size?: number;
  /** Spell a word with the burst. */
  text?: string;
  textScale?: number;
  hold?: number;
  /** Strength of the light flash (default 1). Use ~0 for rockets close to the camera. */
  flash?: number;
}

export interface EmitOpts {
  count?: number;
  speed?: number;
  size?: number;
  colors?: string[];
  life?: number;
  grav?: number;
  drag?: number;
  /** Added to every particle's velocity (e.g. a push upwards). */
  dir?: THREE.Vector3;
  sparkle?: boolean;
}

const PALETTES = [
  ['#ff3b3b', '#ffd23f'],
  ['#3ddcff', '#ffffff'],
  ['#4ce0a0', '#ffd23f'],
  ['#ff4dd2', '#a66bff'],
  ['#ffb347', '#fff2a8'],
  ['#ff3b3b', '#ffffff'],
  ['#7df9ff', '#ff4dd2', '#ffd23f'],
  ['#ffd23f'],
];

const MAX = 30000;

interface Rocket {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  target: THREE.Vector3;
  opts: LaunchOpts;
  trail: number;
}

const VERT = /* glsl */ `
  attribute float size;
  attribute float alpha;
  attribute vec3 color;
  varying vec3 vColor;
  varying float vAlpha;
  uniform float uScale;
  void main() {
    vColor = color;
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * uScale / max(0.1, -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    float core = smoothstep(0.5, 0.0, r);
    float hot = smoothstep(0.18, 0.0, r);
    vec3 col = vColor * (0.6 + core * 2.2) + vec3(hot * 1.2);
    gl_FragColor = vec4(col, core * vAlpha);
  }
`;

/** GPU point-sprite fireworks. Additive, meant to be used with bloom. */
export class Fireworks {
  readonly points: THREE.Points;
  readonly flash: THREE.PointLight;
  private pos = new Float32Array(MAX * 3);
  private col = new Float32Array(MAX * 3);
  private size = new Float32Array(MAX);
  private alpha = new Float32Array(MAX);
  private vel = new Float32Array(MAX * 3);
  private life = new Float32Array(MAX);
  private maxLife = new Float32Array(MAX);
  private drag = new Float32Array(MAX);
  private grav = new Float32Array(MAX);
  private baseSize = new Float32Array(MAX);
  /** text-forming particles: start pos, target pos, timings */
  private formFrom = new Float32Array(MAX * 3);
  private formTo = new Float32Array(MAX * 3);
  private formT = new Float32Array(MAX); // >0 = forming, counts up
  private formHold = new Float32Array(MAX);
  private sparkle = new Uint8Array(MAX);
  private cursor = 0;
  private rockets: Rocket[] = [];
  private geo: THREE.BufferGeometry;
  private mat: THREE.ShaderMaterial;
  private flashLevel = 0;
  /** Sound hook: (name, volume, delaySeconds, where) */
  onSound: ((name: 'launch' | 'boom' | 'crackle', vol: number, delay: number, at: THREE.Vector3) => void) | null = null;
  /** Camera used to orient text/heart shapes towards the viewer. */
  camera: THREE.Camera | null = null;

  constructor() {
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    this.geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: { uScale: { value: 300 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
    });
    this.points = new THREE.Points(this.geo, this.mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.flash = new THREE.PointLight('#ffffff', 0, 400, 1.2);
  }

  setViewportHeight(h: number): void {
    this.mat.uniforms.uScale.value = h * 0.5;
  }

  private spawn(p: THREE.Vector3, v: THREE.Vector3, color: THREE.Color, life: number, size: number, drag: number, grav: number): number {
    const i = this.cursor;
    this.cursor = (this.cursor + 1) % MAX;
    const i3 = i * 3;
    this.pos[i3] = p.x; this.pos[i3 + 1] = p.y; this.pos[i3 + 2] = p.z;
    this.vel[i3] = v.x; this.vel[i3 + 1] = v.y; this.vel[i3 + 2] = v.z;
    this.col[i3] = color.r; this.col[i3 + 1] = color.g; this.col[i3 + 2] = color.b;
    this.life[i] = life;
    this.maxLife[i] = life;
    this.baseSize[i] = size;
    this.size[i] = size;
    this.alpha[i] = 1;
    this.drag[i] = drag;
    this.grav[i] = grav;
    this.formT[i] = 0;
    this.sparkle[i] = 0;
    return i;
  }

  /** Launch a rocket that bursts at `to`. */
  launch(o: LaunchOpts = {}): void {
    const from = o.from ?? new THREE.Vector3(rand(-60, 60), 0, rand(-120, -60));
    const to = o.to ?? new THREE.Vector3(from.x + rand(-15, 15), rand(45, 85), from.z + rand(-10, 10));
    const flight = rand(1.1, 1.6);
    const vel = to.clone().sub(from).divideScalar(flight);
    this.rockets.push({ pos: from.clone(), vel, target: to, opts: o, trail: 0 });
    this.onSound?.('launch', 0.5, 0, from);
  }

  /** Instant burst at a position. */
  burst(at: THREE.Vector3, o: LaunchOpts = {}): void {
    const colors = (o.colors ?? pick(PALETTES)).map((c) => new THREE.Color(c));
    const s = o.size ?? 1;
    const shape = o.shape ?? pick<BurstShape>(['peony', 'peony', 'ring', 'willow', 'crackle', 'palm', 'heart']);
    const v = new THREE.Vector3();
    const col = new THREE.Color();
    // basis facing the camera, for planar shapes
    const right = new THREE.Vector3(1, 0, 0);
    const up = new THREE.Vector3(0, 1, 0);
    if (this.camera) {
      right.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
      up.setFromMatrixColumn(this.camera.matrixWorld, 1).normalize();
    }
    this.flashLevel = Math.min(2, this.flashLevel + 1.2 * s * (o.flash ?? 1));
    this.flash.position.copy(at);
    this.flash.color.copy(colors[0]);

    if (o.text) {
      const n = Math.min(4000, 900 + o.text.length * 450);
      const pts = textPoints(o.text, n);
      const sc = (o.textScale ?? 40) * s;
      for (const p of pts) {
        col.copy(pick(colors));
        const target = at.clone().addScaledVector(right, p.x * sc).addScaledVector(up, p.y * sc);
        const i = this.spawn(at, v.set(0, 0, 0), col, (o.hold ?? 3) + 2.2, rand(1.6, 2.4) * s, 0, 0.0);
        this.formFrom.set([at.x, at.y, at.z], i * 3);
        this.formTo.set([target.x, target.y, target.z], i * 3);
        this.formT[i] = 0.0001;
        this.formHold[i] = o.hold ?? 3;
        this.sparkle[i] = 1;
      }
      this.onSound?.('boom', 1, 0, at);
      this.onSound?.('crackle', 0.6, 0.4, at);
      return;
    }

    const count = Math.round((shape === 'willow' ? 380 : shape === 'heart' || shape === 'smiley' ? 420 : 520) * s);
    const speed = 26 * s;
    for (let k = 0; k < count; k++) {
      col.copy(colors[k % colors.length]);
      let life = rand(1.4, 2.2);
      let drag = 1.6;
      let grav = 1;
      let size = rand(1.3, 2.0) * s;
      switch (shape) {
        case 'peony':
        case 'crackle': {
          v.randomDirection().multiplyScalar(speed * rand(0.85, 1.05));
          break;
        }
        case 'palm': {
          const arm = k % 7;
          const a = (arm / 7) * Math.PI * 2;
          v.set(Math.cos(a), rand(0.3, 0.9), Math.sin(a)).normalize().multiplyScalar(speed * rand(0.4, 1.1));
          size *= 1.2;
          break;
        }
        case 'ring': {
          const a = (k / count) * Math.PI * 2;
          v.copy(right).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a)).multiplyScalar(speed * rand(0.95, 1.05));
          v.z += rand(-1, 1);
          break;
        }
        case 'heart': {
          const tt = (k / count) * Math.PI * 2;
          const hx = 16 * Math.pow(Math.sin(tt), 3) / 16;
          const hy = (13 * Math.cos(tt) - 5 * Math.cos(2 * tt) - 2 * Math.cos(3 * tt) - Math.cos(4 * tt)) / 16;
          v.copy(right).multiplyScalar(hx).addScaledVector(up, hy).multiplyScalar(speed * 1.1);
          grav = 0.3;
          break;
        }
        case 'smiley': {
          const part = k % 10;
          if (part < 6) {
            const a = rand(0, Math.PI * 2);
            v.copy(right).multiplyScalar(Math.cos(a)).addScaledVector(up, Math.sin(a));
          } else if (part < 8) {
            const a = rand(Math.PI * 1.15, Math.PI * 1.85);
            v.copy(right).multiplyScalar(Math.cos(a) * 0.6).addScaledVector(up, Math.sin(a) * 0.6);
          } else {
            const eye = part === 8 ? -0.3 : 0.3;
            v.copy(right).multiplyScalar(eye + rand(-0.04, 0.04)).addScaledVector(up, 0.3 + rand(-0.04, 0.04));
          }
          v.multiplyScalar(speed);
          grav = 0.25;
          break;
        }
        case 'flag': {
          // Dannebrog: red field with a white cross
          const fx = rand(-1.3, 1.3);
          const fy = rand(-0.8, 0.8);
          const white = Math.abs(fx + 0.35) < 0.14 || Math.abs(fy) < 0.14;
          col.set(white ? '#ffffff' : '#ff1f3d');
          v.copy(right).multiplyScalar(fx).addScaledVector(up, fy).multiplyScalar(speed * 0.8);
          grav = 0.2;
          life = rand(2.2, 2.8);
          break;
        }
        case 'willow': {
          v.randomDirection().multiplyScalar(speed * rand(0.6, 0.9));
          col.set('#ffcf6b');
          life = rand(2.8, 3.8);
          drag = 2.2;
          grav = 2.2;
          size *= 0.9;
          break;
        }
      }
      const i = this.spawn(at, v, col, life, size, drag, grav);
      if (shape === 'crackle' || shape === 'willow') this.sparkle[i] = 1;
    }
    this.onSound?.('boom', s, 0, at);
    if (shape === 'crackle' || shape === 'willow') this.onSound?.('crackle', 0.7, 0.5, at);
  }

  /**
   * Close-range particle burst where count and size are independent of each
   * other (exploding cubes, crumbs, thruster sparks …).
   */
  emit(at: THREE.Vector3, o: EmitOpts = {}): void {
    const colors = (o.colors ?? ['#ffffff']).map((c) => new THREE.Color(c));
    const n = o.count ?? 200;
    const v = new THREE.Vector3();
    for (let k = 0; k < n; k++) {
      v.randomDirection().multiplyScalar((o.speed ?? 8) * rand(0.25, 1));
      if (o.dir) v.add(o.dir);
      const i = this.spawn(
        at,
        v,
        colors[k % colors.length],
        (o.life ?? 1.2) * rand(0.6, 1.2),
        (o.size ?? 0.15) * rand(0.7, 1.3),
        o.drag ?? 1.5,
        o.grav ?? 0.6,
      );
      if (o.sparkle) this.sparkle[i] = 1;
    }
  }

  /** Fire `n` random rockets over the next few seconds. */
  salvo(n: number, area = 1): void {
    for (let i = 0; i < n; i++) {
      window.setTimeout(() => {
        this.launch({
          from: new THREE.Vector3(rand(-80, 80) * area, 0, rand(-140, -60)),
        });
      }, i * rand(120, 380));
    }
  }

  /** (Time may also go backwards: then everything flies back to where it came from.) */
  update(dt: number): void {
    // rockets
    const g = new THREE.Vector3();
    const trailCol = new THREE.Color('#ffcf8a');
    this.rockets = this.rockets.filter((r) => {
      r.pos.addScaledVector(r.vel, dt);
      r.trail += dt;
      while (r.trail > 0.012) {
        r.trail -= 0.012;
        g.set(rand(-1, 1), rand(-3, -1), rand(-1, 1));
        this.spawn(r.pos, g, trailCol, rand(0.35, 0.7), rand(0.8, 1.3), 3, 0.5);
      }
      if (dt < 0) return r.pos.y > 0;
      if (r.pos.y >= r.target.y) {
        this.burst(r.pos, r.opts);
        return false;
      }
      return true;
    });

    // particles
    const p = this.pos;
    const vv = this.vel;
    for (let i = 0; i < MAX; i++) {
      if (this.life[i] <= 0) continue;
      this.life[i] -= dt;
      const i3 = i * 3;
      if (this.life[i] <= 0 || (dt < 0 && this.life[i] >= this.maxLife[i])) {
        this.life[i] = 0;
        this.alpha[i] = 0;
        continue;
      }
      if (this.formT[i] > 0) {
        // fly into letter shape, hold, then drift down
        this.formT[i] = Math.max(0.001, this.formT[i] + dt);
        const ft = this.formT[i];
        const k = Math.min(1, ft / 1.0);
        const e = 1 - Math.pow(1 - k, 3);
        if (ft < 1.0 + this.formHold[i]) {
          p[i3] = this.formFrom[i3] + (this.formTo[i3] - this.formFrom[i3]) * e;
          p[i3 + 1] = this.formFrom[i3 + 1] + (this.formTo[i3 + 1] - this.formFrom[i3 + 1]) * e;
          p[i3 + 2] = this.formFrom[i3 + 2] + (this.formTo[i3 + 2] - this.formFrom[i3 + 2]) * e;
        } else {
          vv[i3 + 1] -= 9.8 * 0.5 * dt;
          p[i3] += vv[i3] * dt;
          p[i3 + 1] += vv[i3 + 1] * dt;
          p[i3 + 2] += vv[i3 + 2] * dt;
        }
      } else {
        const d = Math.exp(-this.drag[i] * dt);
        vv[i3] *= d;
        vv[i3 + 1] = vv[i3 + 1] * d - 9.8 * this.grav[i] * dt;
        vv[i3 + 2] *= d;
        p[i3] += vv[i3] * dt;
        p[i3 + 1] += vv[i3 + 1] * dt;
        p[i3 + 2] += vv[i3 + 2] * dt;
      }
      const lf = this.life[i] / this.maxLife[i];
      let a = Math.min(1, lf * 2.5);
      if (this.sparkle[i]) a *= Math.random() < 0.5 ? 1 : 0.25;
      this.alpha[i] = a;
      this.size[i] = this.baseSize[i] * (0.4 + 0.6 * Math.min(1, lf * 2));
    }
    this.geo.attributes.position.needsUpdate = true;
    this.geo.attributes.color.needsUpdate = true;
    this.geo.attributes.size.needsUpdate = true;
    this.geo.attributes.alpha.needsUpdate = true;

    this.flashLevel *= Math.exp(-Math.abs(dt) * 5);
    this.flash.intensity = this.flashLevel * 700;
  }

  clear(): void {
    this.rockets = [];
    this.life.fill(0);
    this.alpha.fill(0);
    this.formT.fill(0);
  }
}
