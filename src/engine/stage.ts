import * as THREE from 'three';
import { World3D } from './world.ts';
import { Fx2D } from './fx2d.ts';
import type { FireSound } from './fireworks.ts';
import { compileScene } from './gfx/pipeline.ts';
import { LookPass } from './gfx/lookpass.ts';
import { quality } from './gfx/quality.ts';
import type { LookId } from '../remote/protocol.ts';

/**
 * off      – WebGL hidden (plain DOM slides)
 * backdrop – animated 2D gradient behind the DOM
 * world    – full 3D world with bloom
 * window   – the 3D world rendered only inside `windowRect` (a "picture" on a slide)
 * game     – a game renders itself through `view` (e.g. split screen)
 */
export type StageMode = 'off' | 'backdrop' | 'world' | 'window' | 'game';

/** Something that draws the whole canvas itself (the split-screen games). */
export interface StageView {
  update(dt: number): void;
  render(): void;
  setSize(w: number, h: number): void;
  /** It sees to the host's look by itself (see Stage.wear) – unless it's off, and something else is drawn in its place. */
  styled?: boolean;
  off?: boolean;
}

const BACK_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const BACK_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uEnergy;
  uniform float uStars;
  uniform float uBeams;
  uniform float uSynth;
  uniform float uGrey;
  uniform float uShade;
  uniform vec2 uRes;
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uC;
  uniform vec3 uBase;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float blob(vec2 p, vec2 c, float r) { vec2 d = p - c; return r * r / (dot(d, d) + 0.002); }

  // one layer of twinkling stars (the brightest get a little cross)
  vec3 stars(vec2 uv, float scale, float speed, float size, float seed) {
    vec2 g = uv * scale + vec2(uTime * speed, 0.0);
    vec2 id = floor(g);
    vec2 f = fract(g) - 0.5;
    float h = hash(id + seed);
    if (h < 0.84) return vec3(0.0);
    vec2 o = (vec2(hash(id + seed + 1.3), hash(id + seed + 2.7)) - 0.5) * 0.7;
    vec2 q = f - o;
    float d = length(q);
    float core = (1.0 - smoothstep(0.0, size, d));
    float tw = 0.55 + 0.45 * sin(uTime * (1.5 + h * 5.0) + h * 80.0);
    vec3 tint = mix(vec3(0.7, 0.82, 1.0), vec3(1.0, 0.86, 0.7), hash(id + seed + 5.1));
    float cross = h > 0.975 ? ((1.0 - smoothstep(0.0, 0.02, abs(q.x))) + (1.0 - smoothstep(0.0, 0.02, abs(q.y)))) * (1.0 - smoothstep(0.0, 0.4, d)) : 0.0;
    return tint * (core + cross * 0.7) * tw;
  }

  void main() {
    // #212121, the background of the 2023 slides
    if (uGrey >= 0.999) {
      gl_FragColor = vec4(vec3(0.1294 * uShade), 1.0);
      return;
    }
    vec2 p = vUv;
    float asp = uRes.x / uRes.y;
    p.x *= asp;
    float t = uTime * 0.25 * uEnergy;
    vec2 c1 = vec2(asp * (0.5 + 0.38 * sin(t * 1.3)), 0.5 + 0.32 * cos(t * 1.1));
    vec2 c2 = vec2(asp * (0.5 + 0.42 * cos(t * 0.9 + 2.0)), 0.5 + 0.35 * sin(t * 1.4 + 1.0));
    vec2 c3 = vec2(asp * (0.5 + 0.35 * sin(t * 0.7 + 4.0)), 0.5 + 0.38 * sin(t * 0.8 + 3.0));
    float f1 = blob(p, c1, 0.32);
    float f2 = blob(p, c2, 0.28);
    float f3 = blob(p, c3, 0.30);
    vec3 col = (uA * f1 + uB * f2 + uC * f3) / (f1 + f2 + f3);
    float glow = clamp((f1 + f2 + f3) * 0.25, 0.0, 1.0);
    col = mix(uBase, col, 0.35 + 0.55 * glow);
    // drifting sparkles
    vec2 g = vUv * vec2(48.0 * asp, 48.0) + vec2(0.0, uTime * 0.6 * uEnergy);
    vec2 id = floor(g);
    float h = hash(id);
    vec2 f = fract(g) - 0.5;
    float star = (1.0 - smoothstep(0.0, 0.08, length(f))) * step(0.93, h) * (0.5 + 0.5 * sin(uTime * 3.0 + h * 50.0));
    col += star * 0.6 * uEnergy * (1.0 - uStars);

    // deep space: darker, with three layers of parallax stars
    if (uStars > 0.0) {
      col = mix(col, col * 0.42 + vec3(0.012, 0.0, 0.035), uStars * 0.7);
      vec2 sp = vec2(vUv.x * asp, vUv.y);
      vec3 s = stars(sp, 26.0, 0.006, 0.1, 0.0) * 1.1 + stars(sp, 52.0, 0.012, 0.08, 11.0) * 0.8 + stars(sp, 104.0, 0.024, 0.07, 23.0) * 0.6;
      col += s * uStars;
    }

    // searchlights sweeping from below
    if (uBeams > 0.0) {
      vec2 q = vec2(vUv.x * asp, vUv.y);
      for (int i = 0; i < 4; i++) {
        float fi = float(i);
        vec2 o = vec2((0.1 + 0.267 * fi) * asp, -0.12);
        float ang = 0.62 * sin(uTime * (0.33 + 0.06 * fi) + fi * 1.9);
        vec2 dir = vec2(sin(ang), cos(ang));
        vec2 v = q - o;
        float along = dot(v, dir);
        float across = abs(v.x * dir.y - v.y * dir.x);
        float width = 0.012 + along * 0.075;
        float beam = (1.0 - smoothstep(width * 0.2, width, across)) * smoothstep(0.0, 0.15, along) * exp(-along * 0.75);
        vec3 bc = i == 0 ? uA : (i == 1 ? uB : (i == 2 ? uC : vec3(1.0, 0.86, 0.45)));
        col += bc * beam * 0.45 * uBeams;
      }
    }

    // synthwave: striped sun and a neon grid floor rushing towards us
    if (uSynth > 0.0) {
      float hz = 0.34;
      vec2 q = vec2(vUv.x * asp, vUv.y);
      vec2 sc = vec2(0.5 * asp, hz + 0.17);
      float r = length(q - sc);
      float sunR = 0.27;
      col += vec3(1.0, 0.25, 0.6) * 0.35 * (1.0 - smoothstep(0.0, 0.75, r)) * uSynth;
      if (vUv.y > hz) {
        float yy = (vUv.y - (sc.y - sunR)) / (2.0 * sunR);
        float band = fract(yy * 11.0 + uTime * 0.25);
        float gap = mix(0.45, 0.0, smoothstep(0.05, 0.6, yy));
        float sunMask = (1.0 - smoothstep(sunR - 0.004, sunR, r)) * step(gap, band);
        vec3 sun = mix(vec3(1.0, 0.16, 0.55), vec3(1.0, 0.86, 0.3), clamp(yy, 0.0, 1.0));
        col = mix(col, sun * 1.25, sunMask * uSynth);
      } else {
        float d = hz - vUv.y;
        float z = 0.1 / (d + 0.003);
        float gx = (vUv.x - 0.5) * asp * z * 3.0;
        float gz = z * 1.4 + uTime * 1.6;
        float lx = abs(fract(gx + 0.5) - 0.5);
        float lz = abs(fract(gz + 0.5) - 0.5);
        float wx = fwidth(gx) * 1.4;
        float wz = fwidth(gz) * 1.4;
        float line = max(1.0 - smoothstep(0.0, wx, lx), 1.0 - smoothstep(0.0, wz, lz));
        float fade = smoothstep(0.0, 0.1, d);
        vec3 floorCol = vec3(0.05, 0.0, 0.1) + vec3(1.0, 0.2, 0.85) * line * fade * 1.4 + vec3(0.4, 0.05, 0.4) * (1.0 - smoothstep(0.0, 0.06, d));
        col = mix(col, floorCol, uSynth);
      }
    }

    float vig = (1.0 - smoothstep(0.35, 1.15, length(vUv - 0.5) * 1.5));
    gl_FragColor = vec4(mix(col * (0.55 + 0.45 * vig), vec3(0.1294), uGrey) * uShade, 1.0);
  }
`;

/** Animated gradient background for the 2D acts. */
export class Backdrop {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  readonly mat: THREE.ShaderMaterial;

  constructor() {
    this.mat = new THREE.ShaderMaterial({
      vertexShader: BACK_VERT,
      fragmentShader: BACK_FRAG,
      depthTest: false,
      depthWrite: false,
      uniforms: {
        uTime: { value: 0 },
        uEnergy: { value: 1 },
        uStars: { value: 0 },
        uBeams: { value: 0 },
        uSynth: { value: 0 },
        /** 1 = as grey as a slide from 2023 (drawn here, so it fills screens of any shape). */
        uGrey: { value: 0 },
        /** < 1 = darker, behind a window. */
        uShade: { value: 1 },
        uRes: { value: new THREE.Vector2(1920, 1080) },
        uA: { value: new THREE.Color('#ff4d8d') },
        uB: { value: new THREE.Color('#3ddcff') },
        uC: { value: new THREE.Color('#a66bff') },
        uBase: { value: new THREE.Color('#140a33') },
      },
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat));
  }

  /** Switch off the extras (stars, beams, synthwave) – done for every new scene. */
  resetExtras(): void {
    const u = this.mat.uniforms;
    u.uStars.value = 0;
    u.uBeams.value = 0;
    u.uSynth.value = 0;
    u.uGrey.value = 0;
    u.uShade.value = 1;
  }

  setColors(a: string, b: string, c: string, base = '#140a33'): void {
    const u = this.mat.uniforms;
    (u.uA.value as THREE.Color).set(a);
    (u.uB.value as THREE.Color).set(b);
    (u.uC.value as THREE.Color).set(c);
    (u.uBase.value as THREE.Color).set(base);
  }
}

/**
 * Owns the WebGL canvas (full window) and the 1920×1080 DOM frame that holds
 * slides, 2D effects, HUD and host overlays. The frame is scaled to fit.
 */
export class Stage {
  readonly renderer: THREE.WebGLRenderer;
  readonly frame = document.getElementById('frame')!;
  readonly sceneLayer = document.getElementById('scene')!;
  readonly hudLayer = document.getElementById('hud')!;
  readonly hostLayer = document.getElementById('host')!;
  readonly fx: Fx2D;
  readonly backdrop = new Backdrop();
  mode: StageMode = 'off';
  scale = 1;
  /** Used in 'game' mode. Cleared on every scene change. */
  view: StageView | null = null;
  /** Something that fills the whole picture instead of the scene (see cover). */
  private over: StageView | null = null;
  /** Lets another computer draw the picture, while the host wants it to (see wear). */
  private pass: LookPass | null = null;
  /** Everything that must follow the frame's place and size in the window. */
  private readonly fitted = document.getElementsByClassName('fit') as HTMLCollectionOf<HTMLElement>;
  /** Told when the window has got another size. */
  readonly onResize = new Set<() => void>();
  private readonly barsEl = document.createElement('div');
  private _world: World3D | null = null;
  private time = 0;

  constructor() {
    const canvas = document.getElementById('gl') as HTMLCanvasElement;
    // (no antialiasing here: the 3D pictures are drawn, antialiased, by gfx/pipeline.ts)
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    quality.onChange(() => this.resize());
    this.fx = new Fx2D(document.getElementById('fx') as HTMLCanvasElement);
    this.barsEl.id = 'bars';
    this.sceneLayer.before(this.barsEl);
    this.bars(0);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** The browser draws everything itself, without a graphics card. That's far too slow for this. */
  get software(): boolean {
    const gl = this.renderer.getContext();
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    return /swiftshader|llvmpipe|basic render/i.test(String(gl.getParameter(info?.UNMASKED_RENDERER_WEBGL ?? gl.RENDERER)));
  }

  /** The 3D world is created the first time someone asks for it. */
  get world(): World3D {
    if (!this._world) {
      const w = new World3D(this.renderer);
      this._world = w;
      w.setSize(window.innerWidth, window.innerHeight);
      this.onWorld?.(w);
      // Fireworks are heard later the further away they are (sound is slow!).
      w.fireworks.onSound = (name, vol, delay, at) => {
        // only in full 3D – the 2023 slides are silent ("Ingen lyd!")
        if (!this.onFireworkSound || this.mode !== 'world') return;
        const dist = at.distanceTo(w.camera.position);
        const v = vol * Math.min(1, 140 / Math.max(1, dist));
        this.onFireworkSound(name, v, delay + Math.min(1.4, dist / 343) * 0.8);
      };
    }
    return this._world;
  }

  /** Set by the show: called once, when the 3D world has been created. */
  onWorld: ((w: World3D) => void) | null = null;

  /** Set by the show: plays firework sounds. */
  onFireworkSound: ((name: FireSound, vol: number, delay: number) => void) | null = null;

  /** Compile all shaders of the 3D world now, so the first 3D frame doesn't stutter. */
  warmUp(): void {
    const w = this.world;
    compileScene(this.renderer, w.scene, w.camera).catch(() => {});
  }

  get hasWorld(): boolean {
    return this._world !== null;
  }

  setMode(mode: StageMode): void {
    this.mode = mode;
    document.body.dataset.stage = mode;
  }

  /** How far the window goes on outside the 16:9 picture, on each side (frame pixels; in css: --beyond-x, --beyond-y). */
  beyond = { x: 0, y: 0 };

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setPixelRatio(quality.ratio(w, h));
    this.renderer.setSize(w, h);
    this.scale = Math.min(w / 1920, h / 1080);
    const x = (w - 1920 * this.scale) / 2;
    const y = (h - 1080 * this.scale) / 2;
    for (const f of this.fitted) f.style.transform = `translate(${x}px, ${y}px) scale(${this.scale})`;
    this.beyond = { x: x / this.scale, y: y / this.scale };
    const css = document.documentElement.style;
    css.setProperty('--beyond-x', `${this.beyond.x.toFixed(1)}px`);
    css.setProperty('--beyond-y', `${this.beyond.y.toFixed(1)}px`);
    this.fx.resize(this.scale * Math.min(window.devicePixelRatio, 2));
    this.backdrop.mat.uniforms.uRes.value.set(w, h);
    this._world?.setSize(w, h);
    this.view?.setSize(w, h);
    this.over?.setSize(w, h);
    for (const fn of this.onResize) fn();
  }

  /**
   * Let something else have the whole picture for a while: the scene stays where it
   * is, unseen, whatever its mode is. null = back to the scene.
   */
  cover(view: StageView | null): void {
    this.over = view;
    view?.setSize(window.innerWidth, window.innerHeight);
    document.body.toggleAttribute('data-cover', view !== null);
  }
  get covered(): boolean {
    return this.over !== null;
  }

  /**
   * On a screen that isn't 16:9 the pictures behind the slides fill the strips above and
   * below, too (or at the sides). When something covers the whole slide, they must be
   * covered as well, and by the same colour: 1 = all of it, 0 = nothing there.
   */
  bars(k: number, color = k > 0 ? '#000' : '', secs = 0): void {
    const s = this.barsEl.style;
    s.transition = secs > 0 ? `opacity ${secs}s, visibility ${secs}s, color ${secs}s` : 'none';
    // (on its way out it keeps the colour it had)
    if (color) s.color = color;
    s.opacity = String(k);
    s.visibility = k > 0 ? 'visible' : 'hidden';
  }

  /** The scene has gone white: so do the strips, and they fade as fast. */
  flash(k: number, secs: number): void {
    this.bars(k, '#fff');
    void this.barsEl.offsetWidth;
    this.bars(0, '', secs);
  }

  /** Project a 3D point to 1920×1080 frame coordinates (for DOM labels). */
  project(v: THREE.Vector3, cam: THREE.Camera): { x: number; y: number; behind: boolean } {
    const p = v.clone().project(cam);
    const W = window.innerWidth;
    const H = window.innerHeight;
    const wx = ((p.x + 1) / 2) * W;
    const wy = ((1 - p.y) / 2) * H;
    const ox = (W - 1920 * this.scale) / 2;
    const oy = (H - 1080 * this.scale) / 2;
    return { x: (wx - ox) / this.scale, y: (wy - oy) / this.scale, behind: p.z > 1 };
  }

  /** The other way: what one sees at a place in the frame, `far` away. */
  reach(x: number, y: number, cam: THREE.PerspectiveCamera, far: number, out = new THREE.Vector3()): THREE.Vector3 {
    const W = window.innerWidth;
    const H = window.innerHeight;
    const wx = x * this.scale + (W - 1920 * this.scale) / 2;
    const wy = y * this.scale + (H - 1080 * this.scale) / 2;
    out.set((wx / W) * 2 - 1, 1 - (wy / H) * 2, 0.5).unproject(cam).sub(cam.position);
    return out.setLength(far).add(cam.position);
  }

  /** Rect in 1920×1080 frame coordinates used by the 'window' mode. */
  windowRect = { x: 0, y: 0, w: 1920, h: 1080 };
  /** Freeze the 3D world (used to make the "picture" look like a still image). */
  worldPaused = false;

  update(dt: number): void {
    this.time += dt;
    this.backdrop.mat.uniforms.uTime.value = this.time;
    if ((this.mode === 'world' || this.mode === 'window') && !this.worldPaused) this.world.update(dt);
    if (this.mode === 'game') this.view?.update(dt);
    this.fx.update(dt);
    this.pass?.update(dt);
    if (this.pass?.idle) {
      this.pass.dispose();
      this.pass = null;
    }
  }

  /** What the finished picture is made to look like: the host's choice on the phone (magi/looks.ts). */
  wear(look: LookId, atOnce = false): void {
    if (look === 'ultra' && !this.pass) return;
    this.pass ??= new LookPass(this.renderer);
    this.pass.wear(look, atOnce);
  }

  render(): void {
    this.picture();
    const own = this.mode === 'game' && this.view?.styled && !this.view.off && !this.over;
    if (this.pass && !own && (this.over || this.mode !== 'off')) this.pass.draw();
  }
  private picture(): void {
    if (this.over) this.over.render();
    else if (this.mode === 'world') this.world.render();
    else if (this.mode === 'backdrop') this.renderer.render(this.backdrop.scene, this.backdrop.camera);
    else if (this.mode === 'window') this.renderWindow();
    else if (this.mode === 'game' && this.view) this.view.render();
  }

  /** Only inside `windowRect`: a "picture" on a slide. */
  private renderWindow(): void {
    const r = this.windowRect;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const x = (W - 1920 * this.scale) / 2 + r.x * this.scale;
    const y = (H - 1080 * this.scale) / 2 + r.y * this.scale;
    const w = r.w * this.scale;
    const h = r.h * this.scale;
    this.world.render({ x: x / W, y: (H - y - h) / H, w: w / W, h: h / H });
  }

  /**
   * Compile the shaders of everything in a scene before it is shown (in the
   * background, where the graphics driver can), so its first frame doesn't stutter.
   */
  async prepare(scene: THREE.Scene, camera: THREE.Camera): Promise<void> {
    try {
      await compileScene(this.renderer, scene, camera);
    } catch (err) {
      console.warn('Shaderne kunne ikke gøres klar på forhånd', err);
    }
    quality.settle();
  }
}
