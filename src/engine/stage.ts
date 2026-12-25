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
 * world    – full 3D world with bloom
 * window   – the 3D world rendered only inside `windowRect` (a "picture" on a slide)
 * game     – a game renders itself through `view` (e.g. split screen)
 */
export type StageMode = 'off' | 'world' | 'window' | 'game';

/** Something that draws the whole canvas itself (the split-screen games). */
export interface StageView {
  update(dt: number): void;
  render(): void;
  setSize(w: number, h: number): void;
  /** It sees to the host's look by itself (see Stage.wear) – unless it's off, and something else is drawn in its place. */
  styled?: boolean;
  off?: boolean;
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
