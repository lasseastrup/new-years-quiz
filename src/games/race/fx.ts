import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Cheap particles for the race: one Points object per blend mode, updated on
//  the CPU. Sparks, boost flames, dust clouds and confetti.
// ─────────────────────────────────────────────────────────────────────────────

const VERT = /* glsl */ `
  attribute vec3 color;
  attribute float size;
  attribute float alpha;
  uniform float uScale;
  uniform float uMax;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vTurn;
  void main() {
    vTurn = size * 97.0 + alpha * 11.0;
    vColor = color;
    vAlpha = alpha;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = min(size * uScale / max(0.5, -mv.z), uMax);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG_SOFT = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    gl_FragColor = vec4(vColor, uOpacity * vAlpha * smoothstep(0.5, 0.1, r));
  }
`;
const FRAG_SQUARE = /* glsl */ `
  uniform float uOpacity;
  varying vec3 vColor;
  varying float vAlpha;
  varying float vTurn;
  void main() {
    // little strips of paper that tumble as they fall
    float c = cos(vTurn), s = sin(vTurn);
    vec2 q = gl_PointCoord - 0.5;
    vec2 p = abs(vec2(q.x * c - q.y * s, q.x * s + q.y * c));
    float flip = cos(vTurn * 2.3);
    if (p.x > 0.42 || p.y > 0.06 + 0.2 * abs(flip)) discard;
    gl_FragColor = vec4(vColor * (flip > 0.0 ? 1.0 : 0.72), uOpacity * min(1.0, vAlpha * 1.6));
  }
`;

export interface Emit {
  count?: number;
  /** Random spread of the start position. */
  jitter?: number;
  vel?: THREE.Vector3;
  /** Random extra speed in every direction. */
  spread?: number;
  colors: string[];
  size?: [number, number];
  life?: [number, number];
  gravity?: number;
  drag?: number;
  /** Grow (+) or shrink (−) over the lifetime (multiplier at the end). */
  grow?: number;
}

export class Particles {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private max: number;
  private pos: Float32Array;
  private vel: Float32Array;
  private col: Float32Array;
  private size: Float32Array;
  private size0: Float32Array;
  private alpha: Float32Array;
  private life: Float32Array;
  private life0: Float32Array;
  private grav: Float32Array;
  private drag: Float32Array;
  private grow: Float32Array;
  private next = 0;
  private c = new THREE.Color();

  /** `maxPx`: no particle gets bigger than this on the screen. */
  constructor(max: number, mode: 'glow' | 'confetti' | 'soft', opacity = 1, maxPx = 48) {
    this.max = max;
    this.pos = new Float32Array(max * 3);
    this.vel = new Float32Array(max * 3);
    this.col = new Float32Array(max * 3);
    this.size = new Float32Array(max);
    this.size0 = new Float32Array(max);
    this.alpha = new Float32Array(max);
    this.life = new Float32Array(max);
    this.life0 = new Float32Array(max);
    this.grav = new Float32Array(max);
    this.drag = new Float32Array(max);
    this.grow = new Float32Array(max);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('size', new THREE.BufferAttribute(this.size, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: mode === 'confetti' ? FRAG_SQUARE : FRAG_SOFT,
      uniforms: { uScale: { value: 600 }, uOpacity: { value: opacity }, uMax: { value: maxPx } },
      transparent: true,
      depthWrite: false,
      blending: mode === 'glow' ? THREE.AdditiveBlending : THREE.NormalBlending,
    });
    this.points = new THREE.Points(g, mat);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
  }

  /** Pixels per world unit at distance 1 – call before rendering with each camera. */
  setScale(viewHeightPx: number, fovDeg: number): void {
    this.points.material.uniforms.uScale.value = viewHeightPx / (2 * Math.tan(THREE.MathUtils.degToRad(fovDeg) / 2));
  }

  emit(at: THREE.Vector3, o: Emit): void {
    const n = o.count ?? 1;
    const j = o.jitter ?? 0;
    const sp = o.spread ?? 0;
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const q = i * 3;
      this.pos[q] = at.x + (Math.random() * 2 - 1) * j;
      this.pos[q + 1] = at.y + (Math.random() * 2 - 1) * j;
      this.pos[q + 2] = at.z + (Math.random() * 2 - 1) * j;
      this.vel[q] = (o.vel?.x ?? 0) + (Math.random() * 2 - 1) * sp;
      this.vel[q + 1] = (o.vel?.y ?? 0) + (Math.random() * 2 - 1) * sp;
      this.vel[q + 2] = (o.vel?.z ?? 0) + (Math.random() * 2 - 1) * sp;
      this.c.set(o.colors[Math.floor(Math.random() * o.colors.length)]);
      this.col[q] = this.c.r;
      this.col[q + 1] = this.c.g;
      this.col[q + 2] = this.c.b;
      const s = o.size ? o.size[0] + Math.random() * (o.size[1] - o.size[0]) : 0.4;
      this.size0[i] = s;
      this.size[i] = s;
      const l = o.life ? o.life[0] + Math.random() * (o.life[1] - o.life[0]) : 0.6;
      this.life[i] = l;
      this.life0[i] = l;
      this.alpha[i] = 1;
      this.grav[i] = o.gravity ?? 0;
      this.drag[i] = o.drag ?? 0;
      this.grow[i] = o.grow ?? 1;
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      if (this.life[i] <= 0) {
        if (this.alpha[i] !== 0) {
          this.alpha[i] = 0;
          this.size[i] = 0;
        }
        continue;
      }
      this.life[i] -= dt;
      const q = i * 3;
      const d = Math.exp(-this.drag[i] * dt);
      this.vel[q] *= d;
      this.vel[q + 1] = this.vel[q + 1] * d - this.grav[i] * dt;
      this.vel[q + 2] *= d;
      this.pos[q] += this.vel[q] * dt;
      this.pos[q + 1] += this.vel[q + 1] * dt;
      this.pos[q + 2] += this.vel[q + 2] * dt;
      const t = 1 - Math.max(0, this.life[i]) / this.life0[i];
      this.alpha[i] = t < 0.7 ? 1 : 1 - (t - 0.7) / 0.3;
      this.size[i] = this.size0[i] * (1 + (this.grow[i] - 1) * t);
    }
    const g = this.points.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.color.needsUpdate = true;
    g.attributes.size.needsUpdate = true;
    g.attributes.alpha.needsUpdate = true;
  }
}
