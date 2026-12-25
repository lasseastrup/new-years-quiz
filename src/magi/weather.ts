import * as THREE from 'three';
import { Fireworks, type LaunchOpts } from '../engine/fireworks.ts';
import { quality } from '../engine/gfx/quality.ts';
import { clamp, ease, pick, rand } from '../engine/util.ts';
import { EDGE, Glass, HIGH, WIDE } from './glass.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What can come down in front of the TV: confetti, a snowstorm, frost on the
//  glass, a mirror ball, and rockets. All of it is in the glass's scene, so it
//  throws light and shadow on the show behind it.
// ─────────────────────────────────────────────────────────────────────────────

/** Light and nothing else: added to whatever is behind the glass. */
const LIGHT = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
const PAPER = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff', '#ff9f1c', '#ffffff', '#e9b949'];

// ── confetti ──

interface Scrap {
  p: THREE.Vector3;
  v: THREE.Vector3;
  r: THREE.Euler;
  s: THREE.Vector3;
  size: number;
  /** How it sways on its way down. */
  sway: number;
}

export class Confetti {
  private readonly most = Math.round(900 * Math.max(0.5, quality.tier.density));
  private readonly mesh: THREE.InstancedMesh;
  private bits: Scrap[] = [];

  constructor(glass: Glass) {
    const m = new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.42, metalness: 0.05, envMapIntensity: 3 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.2, 0.12), m, this.most);
    this.mesh.castShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.count = 0;
    const c = new THREE.Color();
    for (let i = 0; i < this.most; i++) this.mesh.setColorAt(i, c.set(pick(PAPER)));
    glass.scene.add(this.mesh);
  }
  get busy(): boolean {
    return this.bits.length > 0;
  }

  /** Two cannons from the lower corners, and a rain from above. */
  fire(): void {
    const n = Math.min(this.most - this.bits.length, Math.round(this.most * 0.6));
    for (let i = 0; i < n; i++) {
      const left = i % 2 === 0;
      const rain = i % 5 === 0;
      const a = rand(0.7, 1.4);
      const s = rand(17, 46);
      this.bits.push({
        p: rain ? new THREE.Vector3(rand(-1, 1) * (EDGE.x + 0.4), EDGE.y + rand(0.6, 6.6), rand(0.3, 3)) : new THREE.Vector3((left ? -1 : 1) * (EDGE.x + 0.8), -EDGE.y - 0.6, rand(0.5, 3)),
        v: rain ? new THREE.Vector3(0, -1, 0) : new THREE.Vector3((left ? 1 : -1) * Math.cos(a) * s, Math.sin(a) * s, rand(-1, 2.4)),
        r: new THREE.Euler(rand(0, 6), rand(0, 6), rand(0, 6)),
        s: new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-5, 5)),
        size: rand(0.8, 1.7),
        sway: rand(0, 6),
      });
    }
  }
  clear(): void {
    this.bits = [];
    this.mesh.count = 0;
  }

  update(dt: number): void {
    if (!this.bits.length) return;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    this.bits = this.bits.filter((b) => b.p.y > -7);
    this.bits.forEach((b, i) => {
      b.v.y -= 9 * dt;
      const drag = Math.exp(-dt * 3.1);
      b.v.multiplyScalar(drag);
      b.sway += dt * 3;
      b.p.addScaledVector(b.v, dt);
      b.p.x += Math.sin(b.sway) * dt * 0.9;
      if (b.p.z < 0.12) {
        b.p.z = 0.12;
        b.v.z = Math.abs(b.v.z) * 0.3;
      }
      b.r.x += b.s.x * dt;
      b.r.y += b.s.y * dt;
      b.r.z += b.s.z * dt;
      this.mesh.setMatrixAt(i, m.compose(b.p, q.setFromEuler(b.r), s.setScalar(b.size)));
    });
    this.mesh.count = this.bits.length;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ── the snowstorm ──

const FLAKE_VERT = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uT;
  uniform float uK;
  uniform float uPx;
  uniform float uGust;
  varying float vA;
  varying float vSoft;
  varying float vTurn;
  void main() {
    float fast = 0.65 + aSeed.w * 0.8;
    vec3 box = vec3(32.0, 18.0, 15.0);
    vec3 p = aSeed.xyz * box;
    p.x += uGust * fast + sin(uT * 1.7 * fast + aSeed.w * 40.0) * 0.6;
    p.y -= uT * 6.0 * fast + sin(uT * 2.3 + aSeed.x * 30.0) * 0.4;
    p = mod(p, box) - box * 0.5;
    p.z += 7.6;
    // close to one's nose they're large and out of focus
    float near = smoothstep(7.0, 14.6, p.z);
    vSoft = mix(0.45, 0.98, near);
    vA = step(aSeed.w * 0.96, uK) * mix(1.0, 0.3, near) * (1.0 - smoothstep(14.4, 15.1, p.z));
    vTurn = uT * (aSeed.w - 0.5) * 5.0 + aSeed.x * 20.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    float size = 0.055 + 0.13 * aSeed.y * aSeed.y;
    gl_PointSize = min(size * uPx / -mv.z, 260.0);
    gl_Position = projectionMatrix * mv;
  }
`;
const FLAKE_FRAG = /* glsl */ `
  varying float vA;
  varying float vSoft;
  varying float vTurn;
  void main() {
    vec2 d = (gl_PointCoord - 0.5) * 2.0;
    float r = length(d);
    if (r > 1.0) discard;
    // a clump of crystals: nearly round, never quite
    float a = atan(d.y, d.x + 1e-5) + vTurn;
    float edge = 0.86 + 0.09 * sin(a * 2.0) + 0.05 * sin(a * 5.0 + 1.3);
    float k = (1.0 - smoothstep(edge * (1.0 - vSoft), edge, r)) * vA;
    vec3 c = mix(vec3(0.72, 0.82, 1.0), vec3(1.0), clamp(0.65 - d.y * 0.4, 0.0, 1.0));
    gl_FragColor = vec4(c * k, k);
  }
`;
/** Behind all the flakes: air that's white with snow, on its way past. */
const WHITE_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uK;
  uniform float uT;
  uniform float uGust;
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.1))) * 45758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h(i), h(i + vec2(1.0, 0.0)), f.x), mix(h(i + vec2(0.0, 1.0)), h(i + vec2(1.0)), f.x), f.y);
  }
  void main() {
    vec2 p = vUv * vec2(3.4, 5.5) + vec2(-uGust * 0.16, uT * 0.9);
    p.y += p.x * 0.45;
    float n = noise(p) * 0.5 + noise(p * vec2(1.7, 3.1) + vec2(-uGust * 0.13, 3.0)) * 0.32 + noise(p * vec2(3.0, 8.0) + vec2(-uGust * 0.3, 9.0)) * 0.18;
    float a = uK * (0.1 + 0.62 * smoothstep(0.32, 0.85, n)) * (0.75 + 0.35 * (1.0 - vUv.y));
    gl_FragColor = vec4(vec3(0.8, 0.88, 1.0) * a, a);
  }
`;

export class Storm {
  /** 0 = clear weather, 1 = one can hardly see the TV. */
  want = 0;
  private k = 0;
  private t = 0;
  private gust = 0;
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly air: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;

  constructor(private readonly glass: Glass) {
    const n = Math.round(4200 * Math.max(0.5, quality.tier.density));
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(Float32Array.from({ length: n * 4 }, () => Math.random()), 4));
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        name: 'Storm', vertexShader: FLAKE_VERT, fragmentShader: FLAKE_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true,
        uniforms: { uT: { value: 0 }, uK: { value: 0 }, uPx: { value: 1000 }, uGust: { value: 0 } },
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 30;
    this.points.visible = false;
    this.air = new THREE.Mesh(
      new THREE.PlaneGeometry(WIDE * 1.4, HIGH * 1.4),
      new THREE.ShaderMaterial({
        name: 'WhiteAir', fragmentShader: WHITE_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        uniforms: { uT: { value: 0 }, uK: { value: 0 }, uGust: { value: 0 } },
      }),
    );
    this.air.position.z = 0.5;
    this.air.renderOrder = 28;
    this.air.visible = false;
    glass.scene.add(this.points, this.air);
  }
  get busy(): boolean {
    return this.want > 0 || this.k > 0.004;
  }
  /** How far it has come. */
  get level(): number {
    return this.k;
  }

  update(dt: number): void {
    this.k += (this.want - this.k) * (1 - Math.exp(-dt * (this.want ? 0.9 : 1.6)));
    this.points.visible = this.air.visible = this.busy;
    if (!this.busy) return;
    this.t += dt * (0.4 + 0.75 * this.k);
    this.gust += dt * (3 + 13 * this.k * (0.6 + 0.4 * Math.sin(this.t * 0.8)));
    for (const { uniforms: u } of [this.points.material, this.air.material]) {
      u.uT.value = this.t;
      u.uK.value = this.k;
      u.uGust.value = this.gust;
    }
    this.points.material.uniforms.uPx.value = pixels(this.glass);
  }
}

const pixels = (g: Glass) => g.canvas.height / (2 * Math.tan(THREE.MathUtils.degToRad(g.camera.fov / 2)));

// ── frost on the glass ──

const FROST_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vP;
  // (the scratches are drawn on the 16:9 picture; the ice covers the whole window)
  void main() { vP = position.xy; vUv = vP / vec2(${WIDE.toFixed(1)}, ${HIGH.toFixed(1)}) + 0.5; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const FROST_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vP;
  uniform float uK;
  uniform float uT;
  uniform float uWipe;
  uniform vec2 uEdge;
  uniform sampler2D uScratch;

  vec2 h2(vec2 p) { return fract(sin(vec2(dot(p, vec2(127.1, 311.7)), dot(p, vec2(269.5, 183.3)))) * 43758.5453); }
  float h1(vec2 p) { return fract(sin(dot(p, vec2(41.7, 289.1))) * 45758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(h1(i), h1(i + vec2(1.0, 0.0)), f.x), mix(h1(i + vec2(0.0, 1.0)), h1(i + vec2(1.0)), f.x), f.y);
  }
  float fbm(vec2 p) { return noise(p) * 0.5 + noise(p * 2.1 + 3.7) * 0.27 + noise(p * 4.3 + 9.1) * 0.15 + noise(p * 8.9) * 0.08; }

  // frost flowers: from every seed, needles grow out in all directions with small barbs on them
  float flowers(vec2 p, float scale, out float near) {
    vec2 q = p * scale;
    vec2 i = floor(q), f = fract(q);
    float best = 0.0;
    near = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 c = vec2(float(x), float(y));
      vec2 s = h2(i + c);
      vec2 d = c + s - f;
      float r = length(d);
      near = min(near, r);
      float a = atan(d.y, d.x + 1e-5) + s.x * 6.28;
      float arms = 6.0 + floor(s.y * 3.0);
      float w = abs(fract(a * arms / 6.2832) - 0.5) * 6.2832 / arms * r;       // how far from the nearest needle
      float needle = 1.0 - smoothstep(0.004, 0.035, w);
      float along = fract(r * 9.0 - w * 13.0);                                  // the barbs lie slanting on it
      float barb = (1.0 - smoothstep(0.05, 0.3, abs(along - 0.5))) * (1.0 - smoothstep(0.05, 0.24, w));
      best = max(best, max(needle, barb * 0.75) * (1.0 - smoothstep(0.45, 1.15, r)));
    }
    return best;
  }
  float ice(vec2 p) {
    float n0, n1;
    vec2 q = p + (vec2(noise(p * 1.3), noise(p * 1.3 + 7.0)) - 0.5) * 0.7;
    return max(flowers(q, 0.46, n0), flowers(q + 3.3, 1.15, n1) * 0.7) * 0.75 + fbm(p * 2.4) * 0.45;
  }
  vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(0.4167)) - 0.055, step(0.0031, c)); }

  void main() {
    // it comes from the edges
    vec2 e = uEdge - abs(vP);
    float d = min(e.x, e.y);
    float front = uK * 6.6 - 0.9 + (fbm(vP * 0.55) - 0.5) * 3.4;
    float cover = smoothstep(0.0, 1.5, front - d);
    if (cover <= 0.002 || vP.x < uWipe) discard;
    float h = ice(vP);
    float s = texture2D(uScratch, vUv).r;
    float hx = ice(vP + vec2(0.02, 0.0));
    float hy = ice(vP + vec2(0.0, 0.02));
    vec3 n = normalize(vec3((h - hx) * 5.0, (h - hy) * 5.0, 1.0));
    float lit = dot(n, vec3(-0.36, 0.53, 0.77));
    vec3 c = mix(vec3(0.33, 0.52, 0.8), vec3(0.86, 0.94, 1.0), smoothstep(0.15, 0.95, lit) * 0.6 + h * 0.5);
    c += vec3(1.0) * pow(max(lit, 0.0), 22.0) * 0.55;
    float grain = h1(floor(vP * 38.0));
    c += step(0.992, grain) * (0.5 + 0.5 * sin(uT * 2.4 + grain * 700.0));
    float a = cover * (0.42 + 0.56 * smoothstep(0.15, 0.85, h));
    a = mix(a, min(1.0, a * 1.35), smoothstep(0.6, 3.0, front - d));
    // scratched away, with what was scraped off along the edges
    float free = smoothstep(0.42, 0.62, s + (noise(vP * 11.0) - 0.5) * 0.35);
    float bank = smoothstep(0.08, 0.34, s) * (1.0 - free);
    c = mix(c, vec3(0.97, 0.99, 1.0), bank * 0.8);
    a = mix(max(a, bank * 0.95 * cover), 0.035 * cover, free);
    gl_FragColor = vec4(toScreen(c) * a, a);
  }
`;

export class Frost {
  want = 0;
  private k = 0;
  private t = 0;
  private readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly page: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;

  constructor(glass: Glass) {
    const c = document.createElement('canvas');
    c.width = 1280;
    c.height = 720;
    this.page = c.getContext('2d')!;
    this.page.lineCap = this.page.lineJoin = 'round';
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(WIDE * 1.4, HIGH * 1.4),
      new THREE.ShaderMaterial({
        name: 'Frost', vertexShader: FROST_VERT, fragmentShader: FROST_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true,
        uniforms: { uK: { value: 0 }, uT: { value: 0 }, uWipe: { value: -99 }, uEdge: { value: EDGE }, uScratch: { value: this.tex } },
      }),
    );
    this.mesh.renderOrder = -7;
    this.mesh.position.z = 0.01;
    this.mesh.visible = false;
    glass.scene.add(this.mesh);
  }
  get busy(): boolean {
    return this.want > 0 || this.k > 0.01;
  }

  /** A finger in the ice (frame pixels). */
  scratch(x0: number, y0: number, x1: number, y1: number): void {
    const g = this.page;
    const s = 1280 / 1920;
    for (const [w, a] of [[46, 0.3], [30, 0.6], [20, 1]]) {
      g.lineWidth = w;
      g.strokeStyle = `rgba(255,255,255,${a})`;
      g.beginPath();
      g.moveTo(x0 * s, y0 * s);
      g.lineTo(x1 * s + 0.1, y1 * s);
      g.stroke();
    }
    this.tex.needsUpdate = true;
  }
  /** The window wiper has come this far. */
  wipe(x: number, done: boolean): void {
    this.mesh.material.uniforms.uWipe.value = done ? -99 : x;
    if (done) this.k = 0;
  }
  clean(): void {
    this.page.clearRect(0, 0, 1280, 720);
    this.page.fillStyle = '#000';
    this.page.fillRect(0, 0, 1280, 720);
    this.tex.needsUpdate = true;
  }

  update(dt: number): void {
    const was = this.busy;
    this.k += (this.want - this.k) * (1 - Math.exp(-dt * (this.want ? 0.75 : 0.9)));
    this.t += dt;
    this.mesh.visible = this.busy;
    if (was && !this.busy) this.clean();
    this.mesh.material.uniforms.uK.value = this.k;
    this.mesh.material.uniforms.uT.value = this.t;
  }
}

// ── the mirror ball ──

const SPOTS = 260;
const HUES = ['#ff2f7d', '#29d3ff', '#ffd23f', '#8dff57', '#b45bff', '#ff7a1c'];

/** Where the coloured lamps of the disco hang, seen from the ball. */
const LAMPS: [string, number, number, number][] = [
  ['#ff2f7d', -0.75, 0.35, 0.6], ['#29d3ff', 0.8, 0.45, 0.45], ['#ffd23f', 0.1, 0.92, 0.42], ['#8dff57', 0.62, -0.42, 0.68], ['#b45bff', -0.5, -0.55, 0.66],
  ['#ff7a1c', -0.2, 0.25, 0.95], ['#fff6e0', 0.36, 0.66, 0.68], ['#5b7cff', -0.92, -0.12, 0.38], ['#ffffff', 0.25, -0.12, 0.96],
];
const TILES = [36, 23];

/** Hundreds of little mirrors, each with its own bit of a room full of coloured lamps. */
function mirrors(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'MirrorBall', toneMapped: false,
    uniforms: { uBeat: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vN, vV; varying vec2 vUv;
      void main() {
        vUv = uv;
        vN = normalize(mat3(modelMatrix) * normal);
        vec4 w = modelMatrix * vec4(position, 1.0);
        vV = cameraPosition - w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN, vV; varying vec2 vUv; uniform float uBeat;
      void main() {
        vec3 n = normalize(vN), v = normalize(vV);
        vec3 r = reflect(-v, n);
        // a dark room with a bright strip of light along the wall
        vec3 c = mix(vec3(0.05, 0.05, 0.13), vec3(0.42, 0.45, 0.68), smoothstep(-0.7, 0.9, r.y));
        c += vec3(0.75, 0.8, 1.0) * (1.0 - smoothstep(0.0, 0.1, abs(r.y - 0.34 + 0.12 * sin(r.x * 9.0)))) * 0.55;
        ${LAMPS.map(([hex, x, y, z]) => {
          const h = new THREE.Color().setStyle(hex, THREE.LinearSRGBColorSpace);
          const d = new THREE.Vector3(x, y, z).normalize();
          const vec = (a: number, b: number, e: number) => `vec3(${a.toFixed(3)}, ${b.toFixed(3)}, ${e.toFixed(3)})`;
          return `{ float k = max(dot(r, ${vec(d.x, d.y, d.z)}), 0.0); c += ${vec(h.r, h.g, h.b)} * (pow(k, 60.0) * (1.9 + uBeat) + pow(k, 7.0) * 0.22); }`;
        }).join('\n        ')}
        // darker towards the edge, and dark seams between the mirrors
        c *= 0.45 + 0.65 * pow(max(dot(normalize(vN), v), 0.0), 0.6);
        vec2 g = fract(vUv * vec2(${TILES[0]}.0, ${TILES[1]}.0));
        vec2 e = min(g, 1.0 - g);
        c *= mix(0.16, 1.0, smoothstep(0.03, 0.12, min(e.x, e.y)));
        gl_FragColor = vec4(c, 1.0);
      }`,
  });
}

const GLINTS = 7;

export class MirrorBall {
  want = 0;
  private k = 0;
  private t = 0;
  private readonly root = new THREE.Group();
  private readonly ball: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Stars of light where a mirror sends a lamp straight at you. */
  private readonly glints: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>[] = [];
  private readonly spots: THREE.InstancedMesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  private readonly rays: THREE.Vector3[] = [];
  /** Somebody has turned the lights down. */
  private readonly dusk = new THREE.Mesh(new THREE.PlaneGeometry(WIDE * 1.4, HIGH * 1.4), new THREE.MeshBasicMaterial({ color: '#05030f', transparent: true, opacity: 0, depthWrite: false, toneMapped: false }));

  constructor(glass: Glass) {
    // every mirror is flat, so each one shows its own bit of the studio
    const geo = new THREE.SphereGeometry(1.25, TILES[0], TILES[1]).toNonIndexed();
    const n = geo.attributes.normal as THREE.BufferAttribute;
    const p = geo.attributes.position as THREE.BufferAttribute;
    const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < p.count; i += 6) {
      a.set(0, 0, 0);
      for (let j = 0; j < 6 && i + j < p.count; j++) a.add(b.fromBufferAttribute(p, i + j));
      a.normalize().add(c.set(rand(-1, 1), rand(-1, 1), rand(-1, 1)).multiplyScalar(0.09)).normalize();
      for (let j = 0; j < 6 && i + j < p.count; j++) n.setXYZ(i + j, a.x, a.y, a.z);
    }
    this.ball = new THREE.Mesh(geo, mirrors());
    this.ball.castShadow = true;
    const steel = new THREE.MeshStandardMaterial({ color: '#c9cfe0', metalness: 0.9, roughness: 0.3, envMapIntensity: 2 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.32, 0.26, 20), steel);
    cap.position.y = 1.3;
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 9, 8), steel);
    wire.position.y = 5.7;
    this.root.add(this.ball, cap, wire);
    const star = new THREE.PlaneGeometry(2, 2);
    for (let i = 0; i < GLINTS; i++) {
      const g = new THREE.Mesh(star, new THREE.ShaderMaterial({
        name: 'Glint', transparent: true, depthWrite: false, depthTest: false, ...LIGHT,
        uniforms: { uK: { value: 0 }, uC: { value: new THREE.Color().setStyle(LAMPS[(i * 2) % LAMPS.length][0], THREE.LinearSRGBColorSpace) } },
        vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vQ; uniform float uK; uniform vec3 uC; void main() { vec2 a = abs(vQ); float s = 0.012 / (a.x * 1.6 + a.y * 0.16 + 0.012) + 0.012 / (a.y * 1.6 + a.x * 0.16 + 0.012); float r = length(vQ); float k = (s * 0.55 + 0.35 * exp(-r * r * 26.0)) * (1.0 - smoothstep(0.35, 1.0, r)); gl_FragColor = vec4(mix(uC, vec3(1.0), 0.45) * k, uK); }',
      }));
      g.renderOrder = 6;
      this.glints.push(g);
      this.root.add(g);
    }
    this.root.visible = false;
    this.spots = new THREE.InstancedMesh(
      new THREE.CircleGeometry(1, 20),
      new THREE.ShaderMaterial({
        name: 'DiscoSpots', transparent: true, depthWrite: false, ...LIGHT,
        uniforms: { uK: { value: 0 } },
        vertexShader: 'varying vec2 vQ; varying vec3 vC; void main() { vQ = position.xy; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vQ; varying vec3 vC; uniform float uK; void main() { float r = length(vQ); gl_FragColor = vec4(vC * (1.0 - smoothstep(0.55, 1.0, r)), uK); }',
      }),
      SPOTS,
    );
    this.spots.frustumCulled = false;
    this.spots.renderOrder = -2;
    this.spots.visible = false;
    for (let i = 0; i < SPOTS; i++) {
      // spread evenly all the way round
      const y = 1 - ((i + 0.5) / SPOTS) * 2;
      const r = Math.sqrt(1 - y * y);
      const f = i * 2.39996;
      this.rays.push(new THREE.Vector3(Math.cos(f) * r, y, Math.sin(f) * r));
      this.spots.setColorAt(i, new THREE.Color(i % 3 ? HUES[i % HUES.length] : '#ffffff'));
    }
    this.dusk.position.z = 0.005;
    this.dusk.renderOrder = -9;
    this.dusk.visible = false;
    glass.scene.add(this.root, this.spots, this.dusk);
  }
  get busy(): boolean {
    return this.want > 0 || this.k > 0.01;
  }

  update(dt: number, beat: number): void {
    this.k += (this.want - this.k) * (1 - Math.exp(-dt * 2.2));
    this.root.visible = this.spots.visible = this.dusk.visible = this.busy;
    if (!this.busy) return;
    this.dusk.material.opacity = clamp(this.k) * 0.5;
    this.t += dt;
    // (a hint of the beat: the light mustn't flash)
    const hit = 0.25 * Math.exp(-(((beat % 1) + 1) % 1) * 3.4);
    const at = new THREE.Vector3(0, 2.35 + (1 - ease.outBack(this.k)) * 7 + Math.sin(this.t * 1.3) * 0.06, 2.6);
    this.root.position.copy(at);
    this.root.rotation.z = Math.sin(this.t * 1.1) * 0.03;
    this.ball.rotation.y = this.t * 0.7;
    this.ball.material.uniforms.uBeat.value = hit * 1.6;
    this.glints.forEach((g, i) => {
      // each flares up now and then, somewhere on the side one can see
      const turn = this.t * (0.9 + i * 0.13) + i * 1.7;
      const n = Math.floor(turn / Math.PI);
      const a = ((n * 2.39996 + i) % 1.9) - 0.95;
      const b = ((n * 1.618 + i * 0.77) % 1.5) - 0.6;
      g.position.set(Math.sin(a) * Math.cos(b), Math.sin(b), Math.cos(a) * Math.cos(b)).multiplyScalar(1.27);
      g.scale.setScalar(0.75 + (i % 3) * 0.3);
      g.material.uniforms.uK.value = clamp(this.k) * Math.max(0, Math.sin(turn)) ** 9;
    });
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const s = new THREE.Vector3();
    const d = new THREE.Vector3();
    const up = new THREE.Vector3(0, 1, 0);
    for (let i = 0; i < SPOTS; i++) {
      d.copy(this.rays[i]).applyAxisAngle(up, this.t * 0.7);
      // only the ones that hit the picture
      if (d.z > -0.13) {
        s.setScalar(0);
        d.set(0, 0, -99);
      } else {
        const far = -at.z / d.z;
        d.multiplyScalar(far).add(at);
        s.set(0.13 + far * 0.026, 0.13 + far * 0.026, 1);
      }
      this.spots.setMatrixAt(i, m.compose(d.setZ(0.04), q, s));
    }
    this.spots.instanceMatrix.needsUpdate = true;
    this.spots.material.uniforms.uK.value = clamp(this.k) * (0.45 + 0.5 * hit);
  }
}

// ── rockets ──

/** The fireworks were made for the sky: this makes them fit in front of a TV. */
const SMALL = 0.115;

export class Rockets {
  private readonly works: Fireworks;
  private readonly root = new THREE.Group();
  private busyFor = 0;
  onSound: Fireworks['onSound'] = null;

  constructor(private readonly glass: Glass) {
    this.works = new Fireworks();
    this.works.wind = 0;
    this.works.camera = glass.camera;
    this.works.onSound = (...a) => this.onSound?.(...a);
    this.root.scale.setScalar(SMALL);
    this.root.position.z = 1.4;
    this.root.add(this.works.points);
    this.works.points.renderOrder = 25;
    this.root.visible = false;
    glass.scene.add(this.root);
  }
  get busy(): boolean {
    return this.busyFor > 0;
  }

  salvo(): void {
    this.root.visible = true;
    this.busyFor = 7.5;
    const at = (x: number, y: number, z = 0) => new THREE.Vector3(x / SMALL, y / SMALL, z);
    const shapes = ['peony', 'brocade', 'heart', 'palm', 'ring', 'chrys', 'star', 'crossette', 'smiley'] as const;
    for (let i = 0; i < 9; i++) {
      this.works.later(i * 0.34 + rand(0, 0.15), () => {
        const x = rand(-7.6, 7.6);
        this.works.launch({ from: at(x * 0.7, -6.6), to: at(x, rand(-0.6, 3.9)), shape: shapes[i % shapes.length], size: rand(0.62, 0.95), flight: rand(0.65, 0.9) });
      });
    }
  }
  /** A rocket of one's own choice: where it bursts and how tall its picture or word is are in the glass's units. */
  fire(o: Omit<LaunchOpts, 'from' | 'to'> & { x: number; y: number }): void {
    this.root.visible = true;
    const { x, y, height = 8, flight = 0.8, ...rest } = o;
    this.busyFor = Math.max(this.busyFor, flight + (o.hold ?? 0) + 4.5);
    this.works.launch({
      ...rest,
      flight,
      from: new THREE.Vector3((x * 0.8) / SMALL, -6.6 / SMALL, 0),
      to: new THREE.Vector3(x / SMALL, y / SMALL, 0),
      height: height / SMALL,
      textScale: height / SMALL,
    });
  }
  /** A single one that bursts here (0–1 from the top left). */
  one(u: number, v: number): void {
    this.root.visible = true;
    this.busyFor = Math.max(this.busyFor, 4.5);
    const to = Glass.at(u, v);
    this.works.launch({ from: new THREE.Vector3((to.x * 0.8) / SMALL, -6.6 / SMALL, 0), to: new THREE.Vector3(to.x / SMALL, to.y / SMALL, 0), size: 0.9, flight: 0.7 });
  }

  update(dt: number): void {
    if (!this.root.visible) return;
    this.busyFor -= dt;
    this.works.setViewportHeight(this.glass.canvas.height * SMALL * 1.9);
    this.works.update(dt);
    if (this.busyFor <= 0) {
      this.root.visible = false;
      this.works.clear();
    }
  }
}
