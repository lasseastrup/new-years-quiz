import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Everything that burns: flames (fireplace, torches, candles) and fireworks
//  far away in the sky.
// ─────────────────────────────────────────────────────────────────────────────

const flameTime = { value: 0 };

/** A flame that always turns to the camera. Place it with its foot at the origin; all flames share one clock. */
export function flame(width: number, height: number, o: { hot?: string; cool?: string; power?: number; calm?: number } = {}): THREE.Mesh {
  const g = new THREE.PlaneGeometry(width, height);
  g.translate(0, height / 2, 0);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uTime: flameTime,
        uSeed: { value: Math.random() * 50 },
        uHot: { value: new THREE.Color(o.hot ?? '#ffd889') },
        uCool: { value: new THREE.Color(o.cool ?? '#ff4a0a') },
        uPower: { value: o.power ?? 2.2 },
        uCalm: { value: o.calm ?? 0 },
      },
      vertexShader: /* glsl */ `
        varying vec2 vUv;
        void main() {
          vUv = uv;
          // stands upright, but faces the viewer
          vec4 foot = modelMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          vec3 to = cameraPosition - foot.xyz;
          vec2 f = normalize(to.xz + 1e-4);
          vec3 right = vec3(f.y, 0.0, -f.x);
          float sx = length(modelMatrix[0].xyz); float sy = length(modelMatrix[1].xyz);
          vec3 w = foot.xyz + right * position.x * sx + vec3(0.0, position.y * sy, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform float uTime; uniform float uSeed; uniform vec3 uHot; uniform vec3 uCool; uniform float uPower; uniform float uCalm;
        ${MAT_NOISE}
        void main() {
          float y = vUv.y; float x = (vUv.x - 0.5) * 2.0;
          float t = uTime * mix(1.0, 0.45, uCalm) + uSeed;
          float n = mNoise(vec2(x * 2.2 + uSeed, y * 2.6 - t * 2.4)) * 0.62 + mNoise(vec2(x * 5.5, y * 6.0 - t * 4.1 + uSeed)) * 0.38;
          x += (n - 0.5) * y * mix(1.35, 0.35, uCalm);
          float w = mix(0.62, 0.34, uCalm) * pow(max(0.0, 1.0 - y), 0.62) * smoothstep(-0.02, 0.16, y + 0.06);
          float d = abs(x) / max(w, 0.001);
          float body = (1.0 - smoothstep(0.35, 1.0, d + (n - 0.45) * mix(1.1, 0.25, uCalm) * (0.3 + y)));
          float core = (1.0 - smoothstep(0.0, 0.75, d + y * 0.75));
          vec3 c = mix(uCool, uHot, clamp(core * 1.2 + (1.0 - y) * 0.25 - 0.1, 0.0, 1.0));
          c = mix(c, vec3(0.2, 0.35, 1.0), (1.0 - smoothstep(0.0, 0.12, y)) * 0.55 * uCalm);
          gl_FragColor = vec4(c * uPower * body * (0.45 + core), 1.0);
        }`,
    }),
  );
  m.renderOrder = 4;
  m.frustumCulled = false;
  m.userData.noShadow = true;
  return m;
}

/** Call once per frame if there are flames about. */
export function flameClock(t: number): void {
  flameTime.value = t;
}

const COLORS = ['#ff4d6d', '#ffd23f', '#3ddcff', '#7dff6a', '#c77dff', '#ff9e3d', '#ffffff'];

/** Fireworks at a distance: they go off by themselves inside a box. */
export class FarFireworks {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** A rocket has gone off (to light something up). */
  onBurst: ((at: THREE.Vector3, color: THREE.Color) => void) | null = null;
  /** Rockets per second. */
  rate = 1.1;
  private readonly each = 130;
  private next = 0.4;
  private slot = 0;
  private t = 0;

  constructor(
    private center: THREE.Vector3,
    private spread: THREE.Vector3,
    /** How far the stars fly. */
    size: number,
    private readonly slots = 9,
  ) {
    const n = this.each * slots;
    const g = new THREE.BufferGeometry();
    const dir = new Float32Array(n * 3);
    const v = new THREE.Vector3();
    for (let i = 0; i < n; i++) {
      v.randomDirection().multiplyScalar(0.72 + Math.random() * 0.35);
      dir.set([v.x, v.y, v.z], i * 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('dir', new THREE.BufferAttribute(dir, 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('born', new THREE.BufferAttribute(new Float32Array(n).fill(-100), 1));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 }, uSize: { value: size }, uDot: { value: 1 } },
        vertexShader: /* glsl */ `
          attribute vec3 dir; attribute vec3 color; attribute float born; uniform float uTime; uniform float uSize; uniform float uDot; varying vec3 vC;
          void main() {
            float a = uTime - born;
            float k = 1.0 - exp(-a * 2.6);
            vec3 p = position + dir * uSize * k - vec3(0.0, a * a * 0.11 * uSize, 0.0);
            float life = clamp(1.0 - a / 2.2, 0.0, 1.0);
            float tw = 0.65 + 0.35 * sin(a * 31.0 + dir.x * 60.0);
            vC = mix(color, vec3(1.0, 0.95, 0.85), exp(-a * 6.0)) * life * life * tw * (a < 0.0 ? 0.0 : 1.0) * 3.2;
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_PointSize = clamp(uSize * uDot * 34.0 / -mv.z, 1.5, 9.0) * step(0.001, life);
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vC;
          void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(vC * (1.0 - smoothstep(0.0, 0.5, r)), 1.0); }`,
      }),
    );
    this.points.frustumCulled = false;
    this.points.userData.noShadow = true;
  }

  burst(at?: THREE.Vector3, color?: string): void {
    const g = this.points.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const col = g.attributes.color as THREE.BufferAttribute;
    const born = g.attributes.born as THREE.BufferAttribute;
    const p = at ?? new THREE.Vector3((Math.random() * 2 - 1) * this.spread.x, (Math.random() * 2 - 1) * this.spread.y, (Math.random() * 2 - 1) * this.spread.z).add(this.center);
    const a = new THREE.Color(color ?? COLORS[Math.floor(Math.random() * COLORS.length)]);
    const b = Math.random() < 0.4 ? new THREE.Color(COLORS[Math.floor(Math.random() * COLORS.length)]) : a;
    const o = this.slot * this.each;
    this.slot = (this.slot + 1) % this.slots;
    for (let i = o; i < o + this.each; i++) {
      pos.setXYZ(i, p.x, p.y, p.z);
      const c = i % 3 === 0 ? b : a;
      col.setXYZ(i, c.r, c.g, c.b);
      born.setX(i, this.t);
    }
    pos.needsUpdate = col.needsUpdate = born.needsUpdate = true;
    this.onBurst?.(p, a);
  }

  update(dt: number): void {
    this.t += dt;
    this.points.material.uniforms.uTime.value = this.t;
    this.next -= dt;
    if (this.next <= 0) {
      this.next = (0.35 + Math.random() * 1.3) / this.rate;
      this.burst();
    }
  }
}
