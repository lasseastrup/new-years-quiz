import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { pictureDots, wordDots, type Dot } from './fire/pictures.ts';
import { drawShape, FAVOURITES } from './fire/shapes.ts';
import { BEE, CROWD, FORM, HOT, ink, Sheet, SMOKE, SPARK, SPARKLE, STROBE, TWINKLE } from './fire/sheet.ts';
import { quality } from './gfx/quality.ts';
import { pick, rand } from './util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  FIREWORKS. Every star is told once where it starts, how fast it goes and how
//  long it burns; from then on the graphics card works out by itself where it is
//  at any moment. That's why there can be a couple of hundred thousand of them,
//  why the glowing sparks they drop on the way can stay hanging in the air, and
//  why it all can stand still or run backwards when the show's time does.
//
//  · launch()  a rocket that bursts into a shape, a word or a picture
//  · burst()   the same without the rocket
//  · comet()   just the rocket: a thick golden tail and nothing more
//  · emit()    a handful of sparks close by (cubes that explode, crumbs …)
//  · later()   something that must happen on the fireworks' own clock
//
//  Shapes: fire/shapes.ts. Words and pictures: fire/pictures.ts.
//  Additive, meant to be used with bloom.
// ─────────────────────────────────────────────────────────────────────────────

export type BurstShape =
  | 'peony' | 'ring' | 'heart' | 'willow' | 'crackle' | 'palm' | 'smiley' | 'flag'
  | 'chrys' | 'brocade' | 'strobe' | 'dahlia' | 'crossette' | 'saturn' | 'spiral' | 'star' | 'bees' | 'horsetail' | 'snowflake';

export interface LaunchOpts {
  from?: THREE.Vector3;
  to?: THREE.Vector3;
  shape?: BurstShape;
  colors?: string[];
  size?: number;
  /** Spell a word with the burst. */
  text?: string;
  textScale?: number;
  /** Draw a picture with the burst (on a transparent background), `height` units tall. */
  picture?: HTMLCanvasElement;
  height?: number;
  /** How long a word or a picture stays. */
  hold?: number;
  /** Flat things are made for whoever sits here (otherwise for the camera that's on right now). */
  seat?: THREE.Camera;
  /** The word glows in its own colours instead of sparkling (what sparkles looks white from far away). */
  calm?: boolean;
  /** Strength of the light flash (default 1). Use ~0 for rockets close to the camera. */
  flash?: number;
  /** Seconds in the air before it bursts. */
  flight?: number;
  /** So many sparks (default 1). Fewer when a lot is going on at once: there's only room for so many. */
  plenty?: number;
  /** Thickness of the rocket's own tail (default 1, 0 = one only sees the burst). */
  tail?: number;
  /** How loud (default 1). */
  loud?: number;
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

export type FireSound = 'launch' | 'boom' | 'crackle' | 'sizzle';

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

/** How many can be alight at the same time. */
const room = (): number => ({ lav: 36_000, mellem: 80_000, høj: 150_000, ultra: 220_000 })[quality.tier.name];
const WHITE_C = new THREE.Color('#ffffff');
const GLOWS = 4;
/** A burnt-out star is remembered this long: time may be about to run backwards. */
const KEEP = 3;

const VERT = /* glsl */ `
  attribute vec3 aVel;
  attribute vec4 aTime;
  attribute vec4 aLook;
  attribute vec3 aCol;
  attribute vec3 aCol2;
  uniform float uTime;
  uniform float uScale;
  uniform float uWind;
  uniform vec4 uGlow[${GLOWS}];
  uniform vec3 uGlowC[${GLOWS}];
  varying vec3 vCol;
  varying float vA;
  varying float vHot;
  varying vec2 vSmoke;

  float h1(float n) { return fract(sin(n * 91.3458 + 1.7) * 47453.5453); }

  void main() {
    float t = uTime - aTime.x;
    float left = 1.0 - t / max(aTime.y, 0.001);
    vCol = vec3(0.0);
    vA = 0.0;
    vHot = 1.0;
    vSmoke = vec2(0.0);
    gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
    gl_PointSize = 1.0;
    // not lit yet, or burnt out
    if (t < 0.0 || left <= 0.0) return;

    int what = int(aLook.y + 0.5);
    float seed = aLook.z;
    float when = aLook.w;
    float size = aLook.x;
    float g = 9.8 * aTime.w;
    vec3 p = position;
    float open = 1.0;
    // how long the wind has had hold of it
    float blown = t;

    if ((what & ${FORM}) != 0) {
      // into its place in the picture, stay there, and then let go
      float e = 1.0 - min(t, 1.0);
      p += aVel * (1.0 - e * e * e);
      float over = max(0.0, t - 1.0 - when);
      blown = over;
      p.y -= 2.45 * over * over;
      p += (vec3(h1(seed), h1(seed + 3.1), h1(seed + 7.7)) - 0.5) * over * over * 2.6;
    } else {
      float k = max(aTime.z, 0.02);
      open = 1.0 - exp(-k * t);
      float s = open / k;
      p += aVel * s;
      p.y -= g * (t - s) / k;
      if ((what & ${BEE}) != 0) {
        // these have a will of their own
        float w = min(t * 1.6, 1.0) * (1.4 + 1.6 * h1(seed + 5.0)) * size;
        p += vec3(sin(t * 7.0 + seed * 40.0), sin(t * 9.0 + seed * 71.0), cos(t * 8.0 + seed * 13.0)) * w;
      }
    }

    float a;
    if ((what & ${SMOKE}) != 0) {
      p.x += uWind * t;
      size *= 0.45 + 1.4 * (1.0 - exp(-t * 0.7));
      a = smoothstep(0.0, 0.12, t / aTime.y) * left;
      // one only sees it when something burns nearby
      vec3 lit = vec3(0.012, 0.012, 0.022);
      for (int i = 0; i < ${GLOWS}; i++) {
        vec3 d = p - uGlow[i].xyz;
        lit += uGlowC[i] * uGlow[i].w * 0.42 * exp(-dot(d, d) / 1500.0);
      }
      vCol = lit;
      vSmoke = vec2(1.0, seed * 6.2831 + t * 0.12 * (h1(seed) - 0.5));
    } else {
      p.x += uWind * blown * blown * 0.12;
      vCol = mix(aCol, aCol2, (what & ${FORM}) != 0 ? 0.0 : smoothstep(when - 0.05, when + 0.06, 1.0 - left));
      a = min(1.0, left * 2.5);
      size *= 0.4 + 0.6 * min(1.0, left * 2.0);
      if ((what & ${SPARK}) != 0) {
        // glows up as it's dropped, and dies slowly
        a = left * (0.45 + 0.55 * left);
        vHot = left * left * 0.8;
        size *= 1.25;
      }
      if ((what & ${SPARKLE}) != 0) a *= h1(floor(uTime * 30.0) * 0.713 + seed * 913.0) < 0.5 ? 1.0 : 0.25;
      if ((what & ${TWINKLE}) != 0) {
        // (a picture: calmer, and without the white middle, or its colours drown)
        a *= 0.62 + 0.38 * h1(floor(uTime * 18.0) * 0.713 + seed * 913.0);
        vHot = 0.16;
      }
      if ((what & ${STROBE}) != 0) a *= 0.04 + 1.9 * step(0.74, fract(uTime * (3.2 + 2.6 * h1(seed)) + h1(seed + 2.0) * 7.0));
      if ((what & ${HOT}) != 0) {
        float hot = exp(-t * 11.0);
        vCol = mix(vCol, vec3(1.6, 1.5, 1.25), hot * 0.85);
        size *= 1.0 + hot * 0.7;
      }
      if ((what & ${CROWD}) != 0) a *= clamp(open * open * 2.2, 0.03, 1.0);
    }

    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    if (mv.z > -0.1) return;
    // (the sizes were chosen with a lens of 50 degrees; a longer one shows them bigger)
    float px = size * uScale * projectionMatrix[1][1] * 0.4663 / -mv.z;
    // smaller than a pixel can't be drawn: then it's just less bright
    float least = 1.6;
    vA = a * min(1.0, px / least);
    gl_PointSize = clamp(px, least, 900.0);
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  uniform sampler2D uSmoke;
  varying vec3 vCol;
  varying float vA;
  varying float vHot;
  varying vec2 vSmoke;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    float r = length(d);
    if (r > 0.5) discard;
    if (vSmoke.x > 0.5) {
      float c = cos(vSmoke.y);
      float s = sin(vSmoke.y);
      float puff = texture2D(uSmoke, vec2(c * d.x - s * d.y, s * d.x + c * d.y) + 0.5).r;
      gl_FragColor = vec4(vCol, puff * vA);
      return;
    }
    float core = 1.0 - smoothstep(0.0, 0.5, r);
    float hot = 1.0 - smoothstep(0.0, 0.18, r);
    vec3 col = vCol * (0.6 + core * 2.2) + vec3(hot * 1.2 * vHot);
    gl_FragColor = vec4(col, core * vA);
  }
`;

/** A puff of smoke: a soft ball with a ragged edge. */
function puffTexture(): THREE.DataTexture {
  const n = 96;
  const data = new Uint8Array(n * n);
  // a few octaves of soft noise
  const grid = (cells: number) => {
    const g = Float32Array.from({ length: (cells + 1) ** 2 }, () => Math.random());
    return (u: number, v: number) => {
      const x = u * cells;
      const y = v * cells;
      const i = Math.min(cells - 1, Math.floor(x));
      const j = Math.min(cells - 1, Math.floor(y));
      const f = (t: number) => t * t * (3 - 2 * t);
      const a = f(x - i);
      const b = f(y - j);
      const at = (p: number, q: number) => g[(j + q) * (cells + 1) + i + p];
      return (at(0, 0) * (1 - a) + at(1, 0) * a) * (1 - b) + (at(0, 1) * (1 - a) + at(1, 1) * a) * b;
    };
  };
  const o = [grid(4), grid(9), grid(19)];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = (x + 0.5) / n;
      const v = (y + 0.5) / n;
      const r = Math.hypot(u - 0.5, v - 0.5) * 2;
      const cloud = o[0](u, v) * 0.55 + o[1](u, v) * 0.3 + o[2](u, v) * 0.15;
      const k = Math.max(0, 1 - r * (1.15 - cloud * 0.4)) * (0.35 + cloud);
      data[y * n + x] = Math.round(255 * Math.min(1, k * k * 1.4));
    }
  }
  const t = new THREE.DataTexture(data, n, n, THREE.RedFormat);
  t.minFilter = t.magFilter = THREE.LinearFilter;
  t.needsUpdate = true;
  return t;
}

interface Batch {
  start: number;
  n: number;
  dies: number;
}

export class Fireworks {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial[]>;
  readonly flash: THREE.PointLight;
  /** Sound hook: (name, volume, delaySeconds, where) */
  onSound: ((name: FireSound, vol: number, delay: number, at: THREE.Vector3) => void) | null = null;
  /** Camera used to orient text/heart shapes towards the viewer. */
  camera: THREE.Camera | null = null;
  /** The wind the smoke drifts with (units a second, towards +x). */
  wind = 1.6;

  private readonly max = room();
  private readonly geo = new THREE.BufferGeometry();
  private readonly attr: Record<'pos' | 'vel' | 'time' | 'look' | 'col' | 'col2', THREE.BufferAttribute>;
  private readonly sheet = new Sheet();
  private readonly u = {
    uScale: { value: 300 },
    uTime: { value: 0 },
    uWind: { value: 1.6 },
    uSmoke: { value: null as THREE.Texture | null },
    uGlow: { value: [...Array(GLOWS)].map(() => new THREE.Vector4()) },
    uGlowC: { value: [...Array(GLOWS)].map(() => new THREE.Color()) },
  };
  /** What is in the buffer, oldest first. */
  private batches: Batch[] = [];
  private head = 0;
  /** Where the buffer ended when it last started over. */
  private top = 0;
  private time = 0;
  private events: { at: number; fn: () => void }[] = [];
  private flashLevel = 0;
  /** The light over the ground swells and fades towards these: with many rockets at once it would flicker otherwise. */
  private lit = 0;
  private readonly litAt = new THREE.Vector3();
  private readonly litColor = new THREE.Color();
  private glow = 0;

  constructor() {
    const { max, geo } = this;
    const f = (size: number) => new THREE.BufferAttribute(new Float32Array(max * size), size).setUsage(THREE.DynamicDrawUsage);
    const b = () => new THREE.BufferAttribute(new Uint8Array(max * 3), 3, true).setUsage(THREE.DynamicDrawUsage);
    this.attr = { pos: f(3), vel: f(3), time: f(4), look: f(4), col: b(), col2: b() };
    geo.setAttribute('position', this.attr.pos);
    geo.setAttribute('aVel', this.attr.vel);
    geo.setAttribute('aTime', this.attr.time);
    geo.setAttribute('aLook', this.attr.look);
    geo.setAttribute('aCol', this.attr.col);
    geo.setAttribute('aCol2', this.attr.col2);
    geo.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5000);
    this.u.uSmoke.value = puffTexture();
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      // (light is added to the picture; the picture's alpha means something else, see gfx/pipeline.ts)
      blending: THREE.CustomBlending,
      blendSrc: THREE.SrcAlphaFactor,
      blendDst: THREE.OneFactor,
      blendSrcAlpha: THREE.ZeroFactor,
      blendDstAlpha: THREE.OneFactor,
    });
    mat.name = 'Fireworks';
    // (a list with one material: then only the parts of the buffer that are alight are drawn)
    this.points = new THREE.Points(geo, [mat]);
    this.points.frustumCulled = false;
    this.points.renderOrder = 5;
    this.flash = new THREE.PointLight('#ffffff', 0, 400, 1.2);
    // (something to draw when the shaders are prepared)
    geo.addGroup(0, 1, 0);
  }

  setViewportHeight(h: number): void {
    this.u.uScale.value = h * 0.5;
  }

  /** The fireworks' own clock (seconds). */
  get now(): number {
    return this.time;
  }

  /** Something that must happen in a moment, on the same clock as the rockets. */
  later(secs: number, fn: () => void): void {
    this.events.push({ at: this.time + secs, fn });
  }

  /** Launch a rocket that bursts at `to`. Returns how long it's in the air. */
  launch(o: LaunchOpts = {}): number {
    const from = o.from?.clone() ?? new THREE.Vector3(rand(-60, 60), 0, rand(-120, -60));
    const to = o.to?.clone() ?? new THREE.Vector3(from.x + rand(-15, 15), rand(45, 85), from.z + rand(-10, 10));
    const flight = o.flight ?? rand(1.1, 1.6);
    if (o.tail !== 0) this.climb(from, to, flight, o.tail ?? 1);
    this.later(flight, () => this.burst(to, o));
    this.onSound?.('launch', 0.5 * (o.loud ?? 1), 0, from);
    return flight;
  }

  /** A rocket with a big golden tail and nothing at the end. */
  comet(from: THREE.Vector3, to: THREE.Vector3, o: { flight?: number; thick?: number; color?: string; loud?: number } = {}): number {
    const flight = o.flight ?? 1.4;
    this.climb(from, to, flight, o.thick ?? 2.6, o.color, 1.9);
    this.onSound?.('launch', 0.4 * (o.loud ?? 1), 0, from);
    return flight;
  }

  /** The tail of a rocket: sparks along the way, each lit as it comes past. */
  private climb(from: THREE.Vector3, to: THREE.Vector3, flight: number, thick: number, color = '#ffcf8a', life = 1): void {
    const s = this.sheet.begin(this.time, from);
    const n = Math.round(flight * 85 * Math.max(0.5, Math.min(1.6, thick)) * Math.max(0.6, quality.tier.density));
    const d = to.clone().sub(from);
    const turn = rand(0, 6);
    const wild = rand(0.1, 0.5);
    s.color(ink(color), ink('#ff7a2a'));
    for (let j = 0; j < n; j++) {
      const t = ((j + Math.random()) / n) * flight;
      const k = 1 - Math.pow(1 - t / flight, 1.45);
      s.pen(rand(0.35, 0.8) * life, rand(0.8, 1.3) * (0.6 + 0.4 * thick), 3, 0.5, SPARK);
      s.change = 0.45;
      s.delay = t;
      const w = wild * Math.sin(t * 9 + turn);
      s.star(rand(-1, 1) * thick, rand(-3, -1), rand(-1, 1) * thick, d.x * k + w, d.y * k, d.z * k + wild * Math.cos(t * 9 + turn));
    }
    // the rocket itself: a white-hot point that never falls behind
    for (let j = 0; j < 30; j++) {
      const t = (j / 30) * flight;
      const k = 1 - Math.pow(1 - t / flight, 1.45);
      const v = (1.45 / flight) * Math.pow(Math.max(0.02, 1 - t / flight), 0.45);
      s.pen(flight / 30, 1.7 * (0.6 + 0.4 * thick), 0.02, 0, 0);
      s.color(ink('#fff1c8'));
      s.delay = t;
      s.star(d.x * v, d.y * v, d.z * v, d.x * k, d.y * k, d.z * k);
    }
    this.light();
  }

  /** Instant burst at a position. */
  burst(at: THREE.Vector3, o: LaunchOpts = {}): void {
    const colors = o.colors ?? pick(PALETTES);
    const size = o.size ?? 1;
    const loud = o.loud ?? 1;
    // flat shapes face the viewer
    const right = new THREE.Vector3(1, 0, 0);
    const up = new THREE.Vector3(0, 1, 0);
    const eye = o.seat ?? this.camera;
    if (eye) {
      right.setFromMatrixColumn(eye.matrixWorld, 0).normalize();
      up.setFromMatrixColumn(eye.matrixWorld, 1).normalize();
    }
    this.shine(at, colors[0], size * (o.flash ?? 1));

    const s = this.sheet.begin(this.time, at);
    s.plenty = Math.min(1.25, 0.35 + 0.65 * quality.tier.density) * (o.plenty ?? 1);
    if (o.text || o.picture) {
      const tall = o.picture ? (o.height ?? 40) : (o.textScale ?? 40) * size;
      this.form(o.picture ? pictureDots(o.picture) : wordDots(o.text!, colors), right, up, tall, o.hold ?? 3, o.picture || o.calm ? TWINKLE : SPARKLE, o.calm ? 1.35 : 1);
      this.onSound?.('boom', loud, 0, at);
      this.onSound?.('crackle', 0.6 * loud, 0.4, at);
    } else {
      const shape = o.shape ?? pick(FAVOURITES);
      s.crowd = true;
      const noise = drawShape(s, shape, size, colors.map(ink), right, up);
      this.onSound?.('boom', size * loud, 0, at);
      if (noise) this.onSound?.(noise, 0.7 * loud, 0.45, at);
    }
    if (size >= 1.2 && quality.tier.density >= 0.6) this.smoke(size);
    this.light();
  }

  /** What's left hanging in the air afterwards. */
  private smoke(size: number): void {
    const s = this.sheet;
    const n = Math.round(5 * s.plenty);
    for (let i = 0; i < n; i++) {
      const a = rand(0, Math.PI * 2);
      const r = rand(0.2, 1) * 9 * size;
      s.pen(rand(5, 8), rand(13, 20) * Math.min(3, size), 1.1, -0.012, SMOKE);
      s.star(Math.cos(a) * 2.5 * size, Math.sin(a) * 2 * size, rand(-2, 2), Math.cos(a) * r, Math.sin(a) * r * 0.8, rand(-5, 5));
    }
  }

  /** Dots that fly out and form a picture. */
  private form(dots: Dot[], right: THREE.Vector3, up: THREE.Vector3, tall: number, hold: number, light: number, big: number): void {
    const s = this.sheet;
    // (a computer with little to spare gets every second dot, but bigger ones)
    const share = quality.tier.density < 0.6 ? 0.45 : 1;
    s.pen(hold + 2.2, 2, 0, 0, FORM | HOT | light);
    s.change = hold;
    for (const d of dots) {
      if (share < 1 && Math.random() > share) continue;
      const x = d.x * tall;
      const y = d.y * tall;
      s.life = hold + rand(1.5, 2.6);
      s.size = d.size * tall * big * rand(0.8, 1.2) * (share < 1 ? 1.4 : 1);
      s.color(d.ink);
      s.star(right.x * x + up.x * y, right.y * x + up.y * y, right.z * x + up.z * y);
    }
  }

  /** A burst lights up what's under it, and the smoke around it. */
  private shine(at: THREE.Vector3, color: string, k: number): void {
    this.flashLevel = Math.min(1.7, this.flashLevel + 1.2 * k);
    if (k > 0.08) {
      this.litAt.copy(at);
      this.litColor.set(color);
      if (this.lit < 0.05) {
        this.flash.position.copy(at);
        this.flash.color.copy(this.litColor);
      }
    }
    const i = (this.glow = (this.glow + 1) % GLOWS);
    this.u.uGlow.value[i].set(at.x, at.y, at.z, Math.min(1.6, 0.5 + 0.3 * k) * (k > 0 ? 1 : 0.4));
    this.u.uGlowC.value[i].set(color).lerp(WHITE_C, 0.25);
  }

  /** Copy what's on the sheet to the graphics card. */
  private light(): void {
    const { sheet: s, max, attr } = this;
    const n = Math.min(s.n, max);
    if (!n) return;
    if (this.head + n > max) {
      this.top = this.head;
      this.head = 0;
    }
    const start = this.head;
    // (when there's no more room, the oldest go out)
    this.batches = this.batches.filter((b) => b.start >= start + n || b.start + b.n <= start);
    const put = (a: THREE.BufferAttribute, from: Float32Array | Uint8Array) => {
      const k = a.itemSize;
      (a.array as Float32Array).set(from.subarray(0, n * k), start * k);
      a.addUpdateRange(start * k, n * k);
      a.needsUpdate = true;
    };
    put(attr.pos, s.pos);
    put(attr.vel, s.vel);
    put(attr.time, s.time);
    put(attr.look, s.look);
    put(attr.col, s.col);
    put(attr.col2, s.col2);
    this.batches.push({ start, n, dies: s.dies });
    this.head = start + n;
    s.n = 0;
  }

  /**
   * Close-range particle burst where count and size are independent of each
   * other (exploding cubes, crumbs, thruster sparks …).
   */
  emit(at: THREE.Vector3, o: EmitOpts = {}): void {
    const colors = (o.colors ?? ['#ffffff']).map(ink);
    const n = o.count ?? 200;
    const v = new THREE.Vector3();
    const s = this.sheet.begin(this.time, at);
    for (let k = 0; k < n; k++) {
      v.randomDirection().multiplyScalar((o.speed ?? 8) * rand(0.25, 1));
      if (o.dir) v.add(o.dir);
      s.pen((o.life ?? 1.2) * rand(0.6, 1.2), (o.size ?? 0.15) * rand(0.7, 1.3), o.drag ?? 1.5, o.grav ?? 0.6, o.sparkle ? SPARKLE : 0);
      s.color(colors[k % colors.length]);
      s.star(v.x, v.y, v.z);
    }
    this.light();
  }

  /** Something of one's own: draw on the sheet, and it's lit. */
  draw(at: THREE.Vector3, fn: (s: Sheet) => void): void {
    const s = this.sheet.begin(this.time, at);
    s.plenty = Math.min(1.25, 0.35 + 0.65 * quality.tier.density);
    fn(s);
    this.light();
  }

  /** Fire `n` random rockets over the next few seconds. */
  salvo(n: number, area = 1): void {
    for (let i = 0; i < n; i++) this.later((i * rand(120, 380)) / 1000, () => this.launch({ from: new THREE.Vector3(rand(-80, 80) * area, 0, rand(-140, -60)) }));
  }

  /** (Time may also go backwards: then everything flies back to where it came from.) */
  update(dt: number): void {
    this.time += dt;
    if (dt > 0 && this.events.length) {
      const due = this.events.filter((e) => e.at <= this.time);
      if (due.length) {
        this.events = this.events.filter((e) => e.at > this.time);
        for (const e of due.sort((a, b) => a.at - b.at)) e.fn();
      }
    }
    while (this.batches.length && this.batches[0].dies < this.time - KEEP) this.batches.shift();
    // only what may be alight is drawn
    const { geo, batches, head } = this;
    geo.clearGroups();
    if (batches.length) {
      const first = batches[0].start;
      if (first < head) geo.addGroup(first, head - first, 0);
      else {
        geo.addGroup(first, this.top - first, 0);
        geo.addGroup(0, head, 0);
      }
    } else {
      geo.addGroup(0, 1, 0);
      // nothing in the sky: a good moment to set the clock back, so that it never becomes imprecise
      if (this.time > 900 && !this.events.length) this.time = 0;
    }
    this.u.uTime.value = this.time;
    this.u.uWind.value = this.wind;

    this.flashLevel *= Math.exp(-Math.abs(dt) * 3.2);
    this.lit += (this.flashLevel - this.lit) * (1 - Math.exp(-Math.abs(dt) * 9));
    const k = 1 - Math.exp(-Math.abs(dt) * 2.8);
    this.flash.position.lerp(this.litAt, k);
    this.flash.color.lerp(this.litColor, k);
    this.flash.intensity = this.lit * 700 * (0.2 + 0.8 * CONFIG.look.flash);
    for (const g of this.u.uGlow.value) g.w *= Math.exp(-Math.abs(dt) * 1.5);
  }

  clear(): void {
    this.batches = [];
    this.events = [];
    this.head = this.top = 0;
    this.flashLevel = this.lit = 0;
    for (const g of this.u.uGlow.value) g.w = 0;
  }
}
