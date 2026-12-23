import * as THREE from 'three';
import type { StageView } from '../engine/stage.ts';
import { disposeObject } from '../engine/textures.ts';
import { Pipeline, ViewFx, type PipeView } from '../engine/gfx/pipeline.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Split screen for the 3D games: one scene seen through two or four cameras.
//  The kids are on the left and the parents on the right; with four players
//  each side has its two players above each other. `split` slides between one
//  camera on the whole screen (0) and everybody's own (1), so an intro
//  fly-over can open up into the game.
//
//  Camera numbers: 0 = the kids' first player, 1 = the parents' first player,
//  2 = the kids' second player, 3 = the parents' second player.
// ─────────────────────────────────────────────────────────────────────────────

export interface ViewRect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export class SplitView implements StageView {
  readonly scene = new THREE.Scene();
  readonly cams: THREE.PerspectiveCamera[] = [];
  /** Every player's own picture effects (speed blur, dizzy, frozen …). */
  readonly fx: ViewFx[] = [];
  readonly pipe: Pipeline;
  /** 0 = one camera fills the screen, 1 = everybody has their own part. */
  split = 1;
  /** Which camera fills the screen when `split` is 0. */
  solo = 0;
  private views: PipeView[] = [];
  /** Per-frame game logic (called by the stage). */
  onUpdate: ((dt: number) => void) | null = null;
  /** Called right before a camera renders (e.g. to hide that player's own name tag). */
  beforeRender: ((index: number, cam: THREE.PerspectiveCamera) => void) | null = null;

  constructor(
    private renderer: THREE.WebGLRenderer,
    readonly count: 1 | 2 | 4 = 2,
  ) {
    this.pipe = new Pipeline(renderer);
    for (let i = 0; i < count; i++) {
      const cam = new THREE.PerspectiveCamera(64, 1, 0.1, 3000);
      this.cams.push(cam);
      this.fx.push(new ViewFx());
      this.views.push({ camera: cam, rect: { x: 0, y: 0, w: 1, h: 1 }, fx: this.fx[i] });
    }
    this.pipe.beforeView = (i, cam) => this.beforeRender?.(i, cam);
  }

  get clearColor(): THREE.Color {
    return this.pipe.clearColor;
  }
  get bloom(): { strength: number; radius: number; threshold: number } {
    return this.pipe.bloom;
  }

  /**
   * The part of a W×H frame (origin bottom left) that camera i draws into.
   * With split = 0 the solo camera gets everything, the others nothing.
   */
  rect(i: number, W: number, H: number): ViewRect {
    if (this.count === 1) return { x: 0, y: 0, w: W, h: H };
    const k = THREE.MathUtils.clamp(this.split, 0, 1);
    // the solo camera shrinks from the full width to its half; the other grows in from its edge
    const soloW = W - (W / 2) * k;
    const leftW = this.solo % 2 === 0 ? soloW : W - soloW;
    const x = i % 2 === 0 ? 0 : leftW;
    const w = i % 2 === 0 ? leftW : W - leftW;
    if (this.count === 2) return { x, y: 0, w, h: H };
    const soloH = H - (H / 2) * k;
    const topH = this.solo < 2 ? soloH : H - soloH;
    return i < 2 ? { x, y: H - topH, w, h: topH } : { x, y: 0, w, h: H - topH };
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
    const visible = out.z < 1 && Math.abs(out.x) < 1.2 && Math.abs(out.y) < 1.2 && r.w > 2 && r.h > 2;
    return { x: r.x + ((out.x + 1) / 2) * r.w, y: r.y + ((1 - out.y) / 2) * r.h, visible };
  }

  /** A game world's bloom: [strength, radius, threshold], the strength toned by CONFIG.look.bloom. */
  setBloom(b: readonly [number, number, number]): void {
    this.pipe.setBloom(b);
  }

  update(dt: number): void {
    this.onUpdate?.(dt);
    for (const f of this.fx) f.decay(dt);
  }

  render(): void {
    // the games set the brightness on the renderer, as three.js does it
    this.pipe.exposure = this.renderer.toneMappingExposure;
    for (let i = 0; i < this.count; i++) Object.assign(this.views[i].rect, this.rect(i, 1, 1));
    this.pipe.render(this.scene, this.views);
  }

  setSize(): void {
    this.pipe.resize();
  }

  get pixelHeight(): number {
    return this.pipe.pixelHeight;
  }

  dispose(): void {
    for (const child of [...this.scene.children]) {
      this.scene.remove(child);
      disposeObject(child);
    }
    this.scene.environment = null;
    this.pipe.dispose();
  }
}
