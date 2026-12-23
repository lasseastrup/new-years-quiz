import * as THREE from 'three';
import { Pipeline, ViewFx, type PipeView } from '../../engine/gfx/pipeline.ts';
import type { StageView } from '../../engine/stage.ts';
import { disposeObject } from '../../engine/textures.ts';
import { StylePass } from './style.ts';

/**
 * The picture of an arcade game: a modern 3D scene seen by one camera, which
 * the style pass then turns into 1980, 1989 … or leaves alone. Old looks also
 * show fewer pictures per second.
 */
export class ArcadeView implements StageView {
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, 600);
  readonly fx = new ViewFx();
  readonly pipe: Pipeline;
  readonly style = new StylePass();
  exposure = 1;
  /** Pictures per second (0 = every frame). */
  fps = 0;
  /** Called right before the scene is drawn. */
  beforeRender: ((cam: THREE.PerspectiveCamera) => void) | null = null;
  private target: THREE.WebGLRenderTarget;
  private view: PipeView;
  private time = 0;
  private since = 1;
  private drawn = false;

  constructor(private renderer: THREE.WebGLRenderer) {
    this.pipe = new Pipeline(renderer);
    this.view = { camera: this.cam, rect: { x: 0, y: 0, w: 1, h: 1 }, fx: this.fx };
    this.target = this.makeTarget();
    this.pipe.beforeView = () => this.beforeRender?.(this.cam);
  }

  private makeTarget(): THREE.WebGLRenderTarget {
    const s = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    const t = new THREE.WebGLRenderTarget(Math.max(2, Math.floor(s.x)), Math.max(2, Math.floor(s.y)), {
      depthBuffer: false,
      generateMipmaps: true,
      minFilter: THREE.LinearMipmapLinearFilter,
      magFilter: THREE.LinearFilter,
    });
    t.texture.name = 'arcade';
    this.drawn = false;
    return t;
  }

  setSize(): void {
    this.pipe.resize();
    this.target.dispose();
    this.target = this.makeTarget();
  }

  update(dt: number): void {
    this.time += dt;
    this.since += dt;
    this.fx.decay(dt);
  }

  render(): void {
    if (!this.drawn || this.fps === 0 || this.since >= 1 / this.fps) {
      this.since = 0;
      this.drawn = true;
      this.pipe.exposure = this.exposure;
      this.pipe.render(this.scene, [this.view], this.target);
    }
    this.style.render(this.renderer, this.target.texture, this.target.width, this.target.height, this.time);
  }

  get pixelHeight(): number {
    return this.pipe.pixelHeight;
  }

  /** A point in the scene → 1920×1080 screen coordinates, wherever the picture is and however it's turned. */
  project(p: THREE.Vector3, out = new THREE.Vector3()): { x: number; y: number; visible: boolean } {
    out.copy(p).project(this.cam);
    const at = this.style.place((out.x + 1) / 2, (out.y + 1) / 2, 16 / 9);
    return { x: at.x * 1920, y: (1 - at.y) * 1080, visible: out.z < 1 && Math.abs(out.x) < 1.15 && Math.abs(out.y) < 1.15 };
  }

  /** The same point in the picture itself (0–1, from the bottom left), for the spotlights. */
  inPicture(p: THREE.Vector3, out = new THREE.Vector3()): { x: number; y: number } {
    out.copy(p).project(this.cam);
    return { x: (out.x + 1) / 2, y: (out.y + 1) / 2 };
  }

  dispose(): void {
    for (const child of [...this.scene.children]) {
      this.scene.remove(child);
      disposeObject(child);
    }
    this.scene.environment = null;
    this.target.dispose();
    this.style.dispose();
    this.pipe.dispose();
  }
}
