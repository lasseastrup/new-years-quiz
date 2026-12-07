import * as THREE from 'three';
import { World3D } from './world.ts';
import { Fx2D } from './fx2d.ts';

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
}

const BACK_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;
const BACK_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform float uTime;
  uniform float uEnergy;
  uniform vec2 uRes;
  uniform vec3 uA;
  uniform vec3 uB;
  uniform vec3 uC;
  uniform vec3 uBase;
  float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  float blob(vec2 p, vec2 c, float r) { vec2 d = p - c; return r * r / (dot(d, d) + 0.002); }
  void main() {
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
    float star = smoothstep(0.08, 0.0, length(f)) * step(0.93, h) * (0.5 + 0.5 * sin(uTime * 3.0 + h * 50.0));
    col += star * 0.6 * uEnergy;
    float vig = smoothstep(1.15, 0.35, length(vUv - 0.5) * 1.5);
    gl_FragColor = vec4(col * (0.55 + 0.45 * vig), 1.0);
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
        uRes: { value: new THREE.Vector2(1920, 1080) },
        uA: { value: new THREE.Color('#ff4d8d') },
        uB: { value: new THREE.Color('#3ddcff') },
        uC: { value: new THREE.Color('#a66bff') },
        uBase: { value: new THREE.Color('#140a33') },
      },
    });
    this.scene.add(new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.mat));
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
  private _world: World3D | null = null;
  private time = 0;

  constructor() {
    const canvas = document.getElementById('gl') as HTMLCanvasElement;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.fx = new Fx2D(document.getElementById('fx') as HTMLCanvasElement);
    window.addEventListener('resize', () => this.resize());
    this.resize();
  }

  /** The 3D world is created the first time someone asks for it. */
  get world(): World3D {
    if (!this._world) {
      const w = new World3D(this.renderer);
      this._world = w;
      w.setSize(window.innerWidth, window.innerHeight);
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

  /** Set by the show: plays firework sounds. */
  onFireworkSound: ((name: 'launch' | 'boom' | 'crackle', vol: number, delay: number) => void) | null = null;

  /** Compile all shaders of the 3D world now, so the first 3D frame doesn't stutter. */
  warmUp(): void {
    const w = this.world;
    this.renderer.compile(w.scene, w.camera);
  }

  get hasWorld(): boolean {
    return this._world !== null;
  }

  setMode(mode: StageMode): void {
    this.mode = mode;
    document.body.dataset.stage = mode;
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.renderer.setSize(w, h);
    this.scale = Math.min(w / 1920, h / 1080);
    const x = (w - 1920 * this.scale) / 2;
    const y = (h - 1080 * this.scale) / 2;
    this.frame.style.transform = `translate(${x}px, ${y}px) scale(${this.scale})`;
    this.fx.resize(this.scale * Math.min(window.devicePixelRatio, 2));
    this.backdrop.mat.uniforms.uRes.value.set(w, h);
    this._world?.setSize(w, h);
    this.view?.setSize(w, h);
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
  }

  render(): void {
    if (this.mode === 'world') this.world.render();
    else if (this.mode === 'backdrop') this.renderer.render(this.backdrop.scene, this.backdrop.camera);
    else if (this.mode === 'window') this.renderWindow();
    else if (this.mode === 'game' && this.view) this.view.render();
  }

  private renderWindow(): void {
    const r = this.windowRect;
    const W = window.innerWidth;
    const H = window.innerHeight;
    const ox = (W - 1920 * this.scale) / 2;
    const oy = (H - 1080 * this.scale) / 2;
    const x = ox + r.x * this.scale;
    const y = oy + r.y * this.scale;
    const w = r.w * this.scale;
    const h = r.h * this.scale;
    const world = this.world;
    const cam = world.camera;
    const aspect = cam.aspect;
    cam.aspect = w / h;
    cam.updateProjectionMatrix();
    const glY = H - y - h;
    this.renderer.setScissorTest(true);
    this.renderer.setScissor(x, glY, w, h);
    this.renderer.setViewport(x, glY, w, h);
    this.renderer.render(world.scene, cam);
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, W, H);
    cam.aspect = aspect;
    cam.updateProjectionMatrix();
  }
}
