import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { Pass } from 'three/addons/postprocessing/Pass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CONFIG } from '../config.ts';
import type { StageView } from '../engine/stage.ts';
import { disposeObject } from '../engine/textures.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Split screen for the head-to-head games (Racerløbet, Skattejagt): one 3D
//  scene seen through two cameras, the kids on the left and the parents on
//  the right. `split` slides between one camera on the whole screen (0) and
//  two halves (1), so an intro fly-over can open up into the race.
// ─────────────────────────────────────────────────────────────────────────────

export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Renders the scene once per camera, each into its own part of the frame. */
class SplitPass extends Pass {
  constructor(private view: SplitView) {
    super();
    this.needsSwap = false;
  }

  render(renderer: THREE.WebGLRenderer, _write: THREE.WebGLRenderTarget, read: THREE.WebGLRenderTarget): void {
    const v = this.view;
    const target = this.renderToScreen ? null : read;
    const W = read.width;
    const H = read.height;
    const autoClear = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(target);
    renderer.setClearColor(v.clearColor, 1);
    renderer.clear(true, true, true);
    for (let i = 0; i < 2; i++) {
      const r = v.rect(i, W, H);
      if (r.w < 2) continue;
      const cam = v.cams[i];
      cam.aspect = r.w / r.h;
      cam.updateProjectionMatrix();
      v.beforeRender?.(i, cam);
      if (target) {
        target.viewport.set(r.x, r.y, r.w, r.h);
        target.scissor.set(r.x, r.y, r.w, r.h);
        target.scissorTest = true;
        renderer.setRenderTarget(target);
      } else {
        const pr = renderer.getPixelRatio();
        renderer.setViewport(r.x / pr, r.y / pr, r.w / pr, r.h / pr);
        renderer.setScissor(r.x / pr, r.y / pr, r.w / pr, r.h / pr);
        renderer.setScissorTest(true);
      }
      renderer.render(v.scene, cam);
    }
    if (target) {
      target.viewport.set(0, 0, W, H);
      target.scissor.set(0, 0, W, H);
      target.scissorTest = false;
      renderer.setRenderTarget(target);
    } else {
      renderer.setScissorTest(false);
      const pr = renderer.getPixelRatio();
      renderer.setViewport(0, 0, W / pr, H / pr);
    }
    renderer.autoClear = autoClear;
  }
}

export class SplitView implements StageView {
  readonly scene = new THREE.Scene();
  /** Camera 0 = the kids (left half), camera 1 = the parents (right half). */
  readonly cams: [THREE.PerspectiveCamera, THREE.PerspectiveCamera] = [
    new THREE.PerspectiveCamera(64, 1, 0.1, 3000),
    new THREE.PerspectiveCamera(64, 1, 0.1, 3000),
  ];
  /** 0 = one camera fills the screen, 1 = two halves. */
  split = 1;
  /** Which camera fills the screen when `split` is 0. */
  solo: 0 | 1 = 0;
  clearColor = new THREE.Color('#000000');
  readonly bloom: UnrealBloomPass;
  private composer: EffectComposer;
  private size = { w: 1920, h: 1080 };
  /** Per-frame game logic (called by the stage). */
  onUpdate: ((dt: number) => void) | null = null;
  /** Called right before a camera renders (e.g. to hide that player's own name tag). */
  beforeRender: ((index: number, cam: THREE.PerspectiveCamera) => void) | null = null;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new SplitPass(this));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1920, 1080), 0.55 * CONFIG.look.bloom, 0.45, 0.82);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
    this.setSize(window.innerWidth, window.innerHeight);
  }

  /**
   * The part of a W×H frame (GL pixels, origin bottom left) that camera i draws
   * into. With split = 0 the solo camera gets everything, the other nothing.
   */
  rect(i: number, W: number, H: number): ViewRect {
    const k = THREE.MathUtils.clamp(this.split, 0, 1);
    // the solo camera shrinks from the full width to its half; the other grows in from its edge
    const half = Math.round(W / 2);
    const soloW = Math.round(W - (W - half) * k);
    const otherW = W - soloW;
    const leftIsSolo = this.solo === 0;
    const leftW = leftIsSolo ? soloW : otherW;
    if (i === 0) return { x: 0, y: 0, w: leftW, h: H };
    return { x: leftW, y: 0, w: W - leftW, h: H };
  }

  /** Same as rect(), in 1920×1080 frame coordinates with the origin top left (for DOM overlays). */
  frameRect(i: number): ViewRect {
    const r = this.rect(i, 1920, 1080);
    return { x: r.x, y: 1080 - r.y - r.h, w: r.w, h: r.h };
  }

  /** Project a world point seen by camera i to 1920×1080 frame coordinates. */
  project(i: number, p: THREE.Vector3, out = new THREE.Vector3()): { x: number; y: number; visible: boolean } {
    const r = this.frameRect(i);
    out.copy(p).project(this.cams[i]);
    const visible = out.z < 1 && Math.abs(out.x) < 1.2 && Math.abs(out.y) < 1.2 && r.w > 2;
    return { x: r.x + ((out.x + 1) / 2) * r.w, y: r.y + ((1 - out.y) / 2) * r.h, visible };
  }

  /** A game world's bloom: [strength, radius, threshold], the strength toned by CONFIG.look.bloom. */
  setBloom([strength, radius, threshold]: readonly [number, number, number]): void {
    this.bloom.strength = strength * CONFIG.look.bloom;
    this.bloom.radius = radius;
    this.bloom.threshold = threshold;
  }

  update(dt: number): void {
    this.onUpdate?.(dt);
  }

  render(): void {
    this.composer.render();
  }

  setSize(w: number, h: number): void {
    this.size = { w, h };
    this.composer.setSize(w, h);
    // as in the main world: bloom radius as if the screen were 1080p
    this.bloom.setSize(Math.round((1080 * w) / h), 1080);
  }

  get pixelHeight(): number {
    return this.size.h * this.renderer.getPixelRatio();
  }

  dispose(): void {
    for (const child of [...this.scene.children]) {
      this.scene.remove(child);
      disposeObject(child);
    }
    this.composer.dispose();
  }
}
