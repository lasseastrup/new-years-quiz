import * as THREE from 'three';
import { clamp, lerp, rand } from '../engine/util.ts';
import { EDGE, HIGH, WIDE } from './glass.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT STICKS TO THE SCREEN: snow, whipped cream, water and egg white.
//
//  A splash is a heap of soft, round blobs. They're first drawn on top of each
//  other into a picture nobody sees, one colour channel for each kind of stuff:
//  that's how thick it is, everywhere. Then the thickness is made into something
//  wet – with an edge, a surface that catches the light, and a shadow on the show
//  behind it. So blobs that meet flow together, and a drop leaves a trail.
// ─────────────────────────────────────────────────────────────────────────────

export const STUFF = { snow: 0, cream: 1, water: 2, egg: 3 } as const;
export type Stuff = keyof typeof STUFF;

/** It covers a little more than the frame (windows aren't always 16:9). */
const COVER = 1.35;
const MOST = 1600;

interface Blob {
  x: number;
  y: number;
  /** Radii, and which way the first one points. */
  rx: number;
  ry: number;
  turn: number;
  /** Thickness when it's fully there, and how thick it is now. */
  h: number;
  now: number;
  age: number;
  /** Seconds before it begins to go away, and how long that takes. */
  stay: number;
  fade: number;
  kind: number;
  /** Part of something that slides. */
  body: Body | null;
  dx: number;
  dy: number;
}

/** Everything that slides down together. */
interface Body {
  x: number;
  y: number;
  vy: number;
  age: number;
  /** Rests this long first. */
  rest: number;
  /** How fast it would like to go. */
  want: number;
  /** Catches and lets go on its way. */
  phase: number;
  size: number;
  /** Units left before it leaves the next bit of its trail. */
  trail: number;
  kind: number;
  /** Told where it is (the yolk sits on it). */
  follow?: (x: number, y: number, body: Body) => void;
  over: boolean;
}

const FIELD_VERT = /* glsl */ `
  attribute vec4 aPlace;
  attribute vec4 aShape;
  varying vec2 vQ;
  varying vec4 vH;
  uniform vec2 uHalf;
  void main() {
    vQ = position.xy;
    float c = cos(aShape.x), s = sin(aShape.x);
    vec2 p = position.xy * aPlace.zw;
    p = vec2(p.x * c - p.y * s, p.x * s + p.y * c) + aPlace.xy;
    float k = aShape.z;
    vH = aShape.y * vec4(k < 0.5, k > 0.5 && k < 1.5, k > 1.5 && k < 2.5, k > 2.5);
    gl_Position = vec4(p / uHalf, 0.0, 1.0);
  }
`;
const FIELD_FRAG = /* glsl */ `
  varying vec2 vQ;
  varying vec4 vH;
  void main() {
    float k = max(0.0, 1.0 - dot(vQ, vQ));
    gl_FragColor = vH * k * k * (0.4 + 0.6 * k);
  }
`;

const WET_VERT = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vP;
  void main() {
    vUv = uv;
    vP = position.xy;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const WET_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec2 vP;
  uniform sampler2D uField;
  uniform vec2 uStep;
  uniform float uT;

  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float noise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0)), f.x), f.y);
  }
  // rough edges and small lumps
  float rough(vec2 p) { return noise(p * 3.1) * 0.5 + noise(p * 8.3) * 0.3 + noise(p * 21.0) * 0.2; }

  // the surface's height where the stuff is this thick (0 = nothing there)
  float swell(float f, float from, float soft) { return pow(max(f - from, 0.0), soft); }
  float snowHeight(vec2 uv, vec2 p) {
    float f = texture2D(uField, uv).r;
    return swell(f, 0.2 + 0.3 * rough(p), 0.62) * (0.7 + 0.5 * rough(p * 1.7 + 4.0));
  }

  // the studio's big lamp, seen in something wet
  float lampIn(vec3 n, float soft) {
    vec3 r = reflect(vec3(0.0, 0.0, -1.0), n);
    vec2 q = r.xy / max(r.z, 0.12) - vec2(-0.72, 0.86);
    q = abs(q) - vec2(0.42, 0.26);
    return 1.0 - smoothstep(0.0, soft, max(q.x, q.y));
  }
  vec3 toScreen(vec3 c) { return mix(c * 12.92, 1.055 * pow(max(c, 0.0), vec3(0.4167)) - 0.055, step(0.0031, c)); }
  void lay(inout vec4 all, vec3 c, float a) { all = vec4(toScreen(c) * a, a) + all * (1.0 - a); }

  const vec3 LIGHT = vec3(-0.36, 0.53, 0.77);

  void main() {
    vec4 f = texture2D(uField, vUv);
    // its shadow on the picture: what is up towards the lamp
    vec4 up = texture2D(uField, vUv + vec2(-5.0, 8.0) * uStep) * 0.6 + texture2D(uField, vUv + vec2(-9.0, 14.0) * uStep) * 0.4;
    float thick = max(max(up.r, up.g), up.a * 0.7);
    float dark = smoothstep(0.22, 0.75, thick) * 0.46 + smoothstep(0.2, 0.6, up.b) * 0.12;
    vec4 all = vec4(0.0, 0.0, 0.0, dark);
    if (max(max(f.r, f.g), max(f.b, f.a)) < 0.03) {
      if (dark < 0.004) discard;
      gl_FragColor = all;
      return;
    }
    vec2 dx = vec2(uStep.x, 0.0), dy = vec2(0.0, uStep.y);
    vec4 gx = texture2D(uField, vUv + dx * 1.5) - texture2D(uField, vUv - dx * 1.5);
    vec4 gy = texture2D(uField, vUv + dy * 1.5) - texture2D(uField, vUv - dy * 1.5);

    // ── water: hardly any colour, but an edge and a glint ──
    if (f.b > 0.12) {
      float edge = f.b - 0.2;
      float in_ = smoothstep(0.0, 0.05, edge);
      vec2 g = vec2(gx.b, gy.b) * (2.4 / (0.35 + sqrt(max(edge, 0.0)) * 2.2));
      vec3 n = normalize(vec3(-g * 3.0, 1.0));
      // (a drop turns the picture upside down: dark at the top, light at the bottom)
      float lens = n.y;
      vec3 c = lens > 0.0 ? vec3(0.02, 0.05, 0.1) : vec3(0.85, 0.94, 1.0);
      lay(all, c, in_ * (0.05 + 0.5 * smoothstep(0.12, 0.85, abs(lens))));
      lay(all, vec3(1.0), in_ * 0.95 * lampIn(n, 0.2));
    }

    // ── egg white: like glass that has forgotten to be clear ──
    if (f.a > 0.1) {
      float edge = f.a - 0.2;
      float in_ = smoothstep(0.0, 0.04, edge);
      vec2 g = vec2(gx.a, gy.a) * (1.9 / (0.35 + sqrt(max(edge, 0.0)) * 1.7));
      vec3 n = normalize(vec3(-g * 2.6, 1.0));
      float lit = dot(n, LIGHT);
      vec3 c = mix(vec3(0.66, 0.63, 0.52), vec3(1.0, 0.99, 0.92), smoothstep(0.1, 0.95, lit));
      lay(all, c, in_ * (0.34 + 0.4 * (1.0 - n.z) + 0.2 * smoothstep(0.3, 1.2, f.a)));
      lay(all, vec3(1.0), in_ * 0.9 * lampIn(n, 0.16));
    }

    // ── whipped cream ──
    if (f.g > 0.1) {
      float edge = f.g - 0.24;
      float in_ = smoothstep(0.0, 0.035, edge);
      vec2 g = vec2(gx.g, gy.g) * (2.6 / (0.3 + sqrt(max(edge, 0.0)) * 1.6));
      // (whipped: soft folds in it)
      vec2 q = vP * 2.3 + vec2(noise(vP * 1.7), noise(vP * 1.7 + 9.0)) * 1.6;
      g += vec2(cos(q.x * 2.7 + q.y), sin(q.y * 2.3 - q.x)) * 0.085 * smoothstep(0.02, 0.5, edge);
      vec3 n = normalize(vec3(-g * 2.6, 1.0));
      float lit = dot(n, LIGHT);
      vec3 c = mix(vec3(0.6, 0.42, 0.34), vec3(0.93, 0.83, 0.7), smoothstep(-0.15, 0.45, lit));
      c = mix(c, vec3(1.0, 0.985, 0.94), smoothstep(0.35, 0.9, lit));
      lay(all, c, in_);
      lay(all, vec3(1.0), in_ * 0.42 * lampIn(n, 0.5));
    }

    // ── snow: crumbs, blue shadows, and a glitter now and then ──
    if (f.r > 0.08) {
      float h = snowHeight(vUv, vP);
      float hx = snowHeight(vUv + dx, vP + vec2(uStep.x * ${(WIDE * COVER).toFixed(2)}, 0.0));
      float hy = snowHeight(vUv + dy, vP + vec2(0.0, uStep.y * ${(HIGH * COVER).toFixed(2)}));
      float in_ = smoothstep(0.02, 0.12, h);
      vec3 n = normalize(vec3((h - hx) * 13.0, (h - hy) * 13.0, 1.0));
      float lit = dot(n, LIGHT);
      vec3 c = mix(vec3(0.2, 0.3, 0.56), vec3(0.62, 0.74, 0.95), smoothstep(-0.2, 0.45, lit));
      c = mix(c, vec3(0.97, 0.985, 1.0), smoothstep(0.3, 0.92, lit));
      float grain = hash(floor(vP * 46.0));
      c += step(0.988, grain) * (0.5 + 0.5 * sin(uT * 2.0 + grain * 900.0)) * 0.8;
      lay(all, c, in_);
    }
    gl_FragColor = all;
  }
`;

export class Goo {
  /** Put this in the glass's scene. */
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly field: THREE.WebGLRenderTarget;
  private readonly inner = new THREE.Scene();
  private readonly eye = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly blobs: Blob[] = [];
  private bodies: Body[] = [];
  private readonly place = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly shape = new THREE.InstancedBufferAttribute(new Float32Array(MOST * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly geo = new THREE.InstancedBufferGeometry();
  private t = 0;

  constructor() {
    const [w, h] = [1296, 729];
    this.field = new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, magFilter: THREE.LinearFilter, minFilter: THREE.LinearFilter });
    const quad = new THREE.PlaneGeometry(2, 2);
    this.geo.index = quad.index;
    this.geo.setAttribute('position', quad.getAttribute('position'));
    this.geo.setAttribute('aPlace', this.place);
    this.geo.setAttribute('aShape', this.shape);
    this.geo.instanceCount = 0;
    const add = { blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.OneFactor, blendDstAlpha: THREE.OneFactor } as const;
    const dots = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        name: 'GooField', vertexShader: FIELD_VERT, fragmentShader: FIELD_FRAG, transparent: true, depthTest: false, depthWrite: false, ...add,
        uniforms: { uHalf: { value: new THREE.Vector2((WIDE * COVER) / 2, (HIGH * COVER) / 2) } },
      }),
    );
    dots.frustumCulled = false;
    this.inner.add(dots);
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(WIDE * COVER, HIGH * COVER),
      new THREE.ShaderMaterial({
        // (it's tested against what's in front of it: the yolk and the ducks are)
        name: 'Goo', vertexShader: WET_VERT, fragmentShader: WET_FRAG, transparent: true, depthWrite: false, premultipliedAlpha: true,
        uniforms: { uField: { value: this.field.texture }, uStep: { value: new THREE.Vector2(1 / w, 1 / h) }, uT: { value: 0 } },
      }),
    );
    this.mesh.renderOrder = -5;
    this.mesh.position.z = 0.02;
    this.mesh.visible = false;
  }

  get busy(): boolean {
    return this.blobs.length > 0;
  }

  private blob(kind: number, x: number, y: number, r: number, h: number, o: Partial<Blob> = {}): Blob | null {
    if (this.blobs.length >= MOST) return null;
    const b: Blob = { x, y, rx: r, ry: r, turn: 0, h, now: 0, age: 0, stay: 6, fade: 2, kind, body: null, dx: 0, dy: 0, ...o };
    if (b.body) {
      b.dx = x - b.body.x;
      b.dy = y - b.body.y;
    }
    this.blobs.push(b);
    return b;
  }

  /** Something soft hits the screen at x, y. `size` 1 = a snowball. */
  splash(stuff: Stuff, x: number, y: number, size = 1, follow?: Body['follow']): void {
    const kind = STUFF[stuff];
    const how = {
      snow: { r: 0.95, h: 0.95, rays: 13, reach: 1.9, bits: 34, stay: 5.5, fade: 5, rest: 1.6, want: 0.3 },
      cream: { r: 1.25, h: 1.0, rays: 12, reach: 1.7, bits: 26, stay: 11, fade: 4, rest: 1.2, want: 0.22 },
      water: { r: 1.05, h: 0.62, rays: 20, reach: 2.5, bits: 70, stay: 1.2, fade: 2.6, rest: 0.05, want: 2.2 },
      egg: { r: 0.95, h: 0.8, rays: 8, reach: 1.5, bits: 12, stay: 6.5, fade: 3, rest: 0.5, want: 0.55 },
    }[stuff];
    const R = how.r * size;
    const body: Body = { x, y, vy: 0, age: 0, rest: how.rest * rand(0.8, 1.3), want: how.want * rand(0.85, 1.25), phase: rand(0, 10), size: R, trail: 0, kind, follow, over: false };
    this.bodies.push(body);
    const life = { stay: how.stay, fade: how.fade };
    // the heap in the middle
    this.blob(kind, x, y, R * 1.12, how.h, { ...life, body });
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2 + rand(-0.3, 0.3);
      const d = R * rand(0.35, 0.75);
      this.blob(kind, x + Math.cos(a) * d, y + Math.sin(a) * d, R * rand(0.45, 0.72), how.h * rand(0.5, 0.95), { ...life, stay: how.stay * rand(0.85, 1.1), body });
    }
    // rays all the way round …
    for (let i = 0; i < how.rays; i++) {
      const a = ((i + rand(-0.35, 0.35)) / how.rays) * Math.PI * 2;
      const len = R * rand(0.6, 1) * how.reach;
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const w = R * rand(0.15, 0.26);
      this.blob(kind, x + c * len * 0.55, y + s * len * 0.55, len * 0.5, how.h * 0.72, { ry: w * 1.5, turn: a, ...life, stay: how.stay * rand(0.4, 0.8), body: stuff === 'water' ? null : body });
      this.blob(kind, x + c * len, y + s * len, w * 1.25, how.h * 0.85, { rx: w * 1.7, ry: w * 1.15, turn: a, ...life, stay: how.stay * rand(0.3, 0.7) });
    }
    // … and drops and crumbs far out
    for (let i = 0; i < how.bits; i++) {
      const a = rand(0, Math.PI * 2);
      const d = R * (1.1 + Math.abs(rand(-1, 1) * rand(0, 1)) * how.reach * 1.5);
      const r = R * rand(0.05, 0.2) * (stuff === 'water' ? 0.85 : 1);
      const far = this.blob(kind, x + Math.cos(a) * d, y + Math.sin(a) * d, r, how.h * rand(0.75, 1.2), { rx: r * rand(1, 1.8), turn: a, ...life, stay: how.stay * rand(0.2, 1.2) });
      if (far && stuff === 'water' && r > R * 0.1) this.run(far);
    }
    if (stuff === 'water') {
      // it runs down in many small streams
      for (let i = 0; i < 9; i++) {
        const b = this.blob(kind, x + rand(-1, 1) * R * 1.2, y + rand(-0.9, 0.5) * R, R * rand(0.13, 0.24), 0.95, { stay: 3.4, fade: 1.4 });
        if (b) this.run(b);
      }
    }
  }

  /** Snow that settles on the lower edge of the TV. */
  heap(x: number): void {
    const high = 0.35 + 0.3 * Math.sin(x * 0.9 + 1.3) + 0.22 * Math.sin(x * 2.3);
    this.blob(STUFF.snow, x, -EDGE.y + rand(-0.35, 0.25) + high * 0.6, rand(0.5, 0.95), rand(0.5, 0.9), { ry: rand(0.35, 0.6), stay: rand(9, 15), fade: 6 });
  }
  /** A few drops the squeegee has missed. */
  drip(x: number, y: number): void {
    const b = this.blob(STUFF.water, x, y, rand(0.09, 0.16), 0.9, { stay: 1.6, fade: 0.8 });
    if (b) this.run(b);
  }

  /** A single drop that finds its own way down. */
  private run(b: Blob): void {
    const body: Body = {
      x: b.x, y: b.y, vy: 0, age: 0, rest: rand(0.1, 1.1), want: 1.4 + b.rx * 9 * rand(0.7, 1.3), phase: rand(0, 20), size: b.rx, trail: 0, kind: b.kind, over: false,
    };
    b.body = body;
    b.dx = b.dy = 0;
    this.bodies.push(body);
  }

  /** Whatever is to the left of `x` is gone (the window wiper comes past). */
  wipe(x: number): void {
    for (const b of this.blobs) if (b.x < x) b.stay = b.fade = 0;
    for (const b of this.bodies) if (b.x < x) b.over = true;
  }
  clear(): void {
    this.blobs.length = 0;
    this.bodies = [];
  }

  update(dt: number): void {
    this.t += dt;
    for (const b of this.bodies) {
      b.age += dt;
      if (b.age < b.rest) continue;
      // it holds on, lets go, holds on again
      const grip = 0.5 + 0.5 * Math.sin(b.age * 1.3 + b.phase) + 0.35 * Math.sin(b.age * 3.7 + b.phase * 2);
      const want = b.want * clamp(0.15 + grip);
      b.vy += (want - b.vy) * (1 - Math.exp(-dt * 2.4));
      const step = b.vy * dt;
      b.y -= step;
      if (b.kind === STUFF.water) b.x += Math.sin(b.y * 2.1 + b.phase) * step * 0.16;
      b.trail -= step;
      if (b.trail < 0) {
        const wet = b.kind === STUFF.snow;
        b.trail = b.size * (b.kind === STUFF.water ? 0.55 : 0.34);
        const n = b.kind === STUFF.water ? 1 : 3;
        for (let i = 0; i < n; i++) {
          // (what a snowball leaves behind is water)
          const kind = wet ? STUFF.water : b.kind;
          const off = n === 1 ? 0 : rand(-0.62, 0.62) * b.size;
          const r = b.kind === STUFF.water ? b.size * rand(0.5, 0.72) : b.size * rand(0.16, 0.34);
          this.blob(kind, b.x + off, b.y + b.size * 0.4, r, wet ? 0.4 : b.kind === STUFF.water ? 0.5 : 0.55, { stay: b.kind === STUFF.water ? 0.25 : rand(0.6, 2.4), fade: b.kind === STUFF.water ? 0.9 : 2.6 });
        }
      }
      if (b.y < -HIGH * 0.72) b.over = true;
      b.follow?.(b.x, b.y, b);
    }
    this.bodies = this.bodies.filter((b) => !b.over);
    let n = 0;
    const [P, Q] = [this.place.array, this.shape.array];
    for (let i = 0; i < this.blobs.length; i++) {
      const b = this.blobs[i];
      b.age += dt;
      const gone = b.age - b.stay;
      if (gone >= b.fade || (b.body?.over && b.body.y < -HIGH * 0.7)) {
        this.blobs[i--] = this.blobs[this.blobs.length - 1];
        this.blobs.pop();
        continue;
      }
      if (b.body) {
        b.x = b.body.x + b.dx;
        b.y = b.body.y + b.dy;
      }
      // it spreads in a tenth of a second
      const out = clamp(b.age / 0.11);
      const grow = 1 - (1 - out) ** 3;
      b.now = b.h * (gone > 0 ? 1 - gone / b.fade : 1) * lerp(0.6, 1, grow);
      const k = lerp(0.35, 1, grow) * (gone > 0 ? lerp(1, 0.72, gone / b.fade) : 1);
      P[n * 4] = b.x;
      P[n * 4 + 1] = b.y;
      P[n * 4 + 2] = b.rx * k * 1.5;
      P[n * 4 + 3] = b.ry * k * 1.5;
      Q[n * 4] = b.turn;
      Q[n * 4 + 1] = b.now;
      Q[n * 4 + 2] = b.kind;
      n++;
    }
    this.geo.instanceCount = n;
    this.place.needsUpdate = this.shape.needsUpdate = true;
    this.mesh.visible = n > 0;
    this.mesh.material.uniforms.uT.value = this.t;
  }

  /** How thick everything is (before the glass is drawn). */
  render(r: THREE.WebGLRenderer): void {
    if (!this.mesh.visible) return;
    const was = r.getRenderTarget();
    r.setRenderTarget(this.field);
    r.clear();
    r.render(this.inner, this.eye);
    r.setRenderTarget(was);
  }
}
