import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { Pipeline, ViewFx, type PartRect, type PipeView } from '../../engine/gfx/pipeline.ts';
import type { StageView } from '../../engine/stage.ts';
import { disposeObject } from '../../engine/textures.ts';
import { everyShadow } from '../final/rehearse.ts';
import { StylePass } from './style.ts';

/** A small picture with its own camera, on top of the big one (a close-up of somebody's eyes …). */
export interface Inset {
  cam: THREE.PerspectiveCamera;
  /** Where it is: 0–1 from the bottom left. */
  rect: PartRect;
  fx: ViewFx;
  on: boolean;
}

/** A scene that isn't the game's own: the evening's winter night (engine/world.ts). */
export interface BorrowedWorld {
  scene: THREE.Scene;
  pipe: Pipeline;
  /** Its things follow this camera (the snow, the glow of far lights). */
  camera: THREE.PerspectiveCamera;
  update(dt: number): void;
}

/** Somebody wants a photograph of the scene (see paparazzi.ts). */
export interface Photo {
  cam: THREE.PerspectiveCamera;
  /** The player it's about, and how far away he or she is. */
  index: number;
  focus: number;
  /** How much what's near and far away is out of focus (0–1). */
  blur: number;
  /** What must be seen, even if it's blinking right now. */
  shown: THREE.Object3D[];
  /** … and what mustn't. */
  gone: THREE.Object3D[];
  /** "Look over here!" Gets everybody ready, and gives back how to undo it. */
  pose?: () => () => void;
  /** Whose face it is, and how big the head is: something may be standing in front of it. */
  face?: { head: THREE.Object3D; r: number };
  /** `clear` comes a moment later: could the face be seen? */
  done(picture: HTMLCanvasElement, clear: Promise<boolean>): void;
}
/** Photographs are 4:3. */
const PHOTO = { w: 1120, h: 840 };

const { clamp, lerp } = THREE.MathUtils;
const NOWHERE: PartRect = { x: 0, y: 0, w: 0, h: 0 };
const EVERYWHERE: PartRect = { x: 0, y: 0, w: 1, h: 1 };

/**
 * The picture of a game: a modern 3D scene, which the style pass then turns
 * into 1980, 1989 … or leaves alone. Old looks also show fewer pictures per
 * second.
 *
 * Most games have one camera. With two or four, everybody has their own part
 * of the screen: the kids on the left and the parents on the right, the second
 * players below. `split` slides between one camera on the whole screen (0) and
 * everybody's own (1). Camera numbers are the players' `index`.
 */
export class ArcadeView implements StageView {
  readonly scene: THREE.Scene;
  readonly cams: THREE.PerspectiveCamera[] = [];
  /** The first camera (the only one in most games). */
  readonly cam: THREE.PerspectiveCamera;
  /** Effects on everybody's picture … */
  readonly fx = new ViewFx();
  /** … and on one player's own (with one camera it's the same thing). */
  readonly own: ViewFx[] = [];
  readonly pipe: Pipeline;
  /** Nothing is drawn (something else covers the whole screen). */
  off = false;
  readonly style = new StylePass();
  exposure = 1;
  /** Pictures per second (0 = every frame). */
  fps = 0;
  /** 0 = the first camera fills the screen, 1 = everybody has their own part. */
  split = 0;
  /** Which camera fills the screen when `split` is 0. */
  solo = 0;
  /** Four players: 1 = this team's two pictures have become one (the first player's camera has the whole column). */
  readonly join: Record<TeamId, number> = { kids: 0, adults: 0 };
  /** Another way to share the screen than halves and quarters: each camera's part (0–1, from the bottom left). */
  layout: ((i: number) => PartRect) | null = null;
  /** Called right before a camera draws the scene. */
  beforeRender: ((cam: THREE.PerspectiveCamera, index: number) => void) | null = null;
  /** Taken with the next picture, in the look that's on the screen. */
  photo: Photo | null = null;
  private exposing = false;
  /** Its own style pass has the look the host has chosen: nobody else has to change the picture (see Stage). */
  styled = false;
  /** Small pictures on top (see addInset). Their camera numbers come after the ordinary ones. */
  readonly insets: Inset[] = [];
  private target: THREE.WebGLRenderTarget | null = null;
  private views: PipeView[] = [];
  private mixed: ViewFx[] = [];
  private time = 0;
  private since = 1;
  private drawn = false;
  /** What was in a borrowed scene before the game came: that's left alone. */
  private readonly before: Set<THREE.Object3D>;

  constructor(
    private renderer: THREE.WebGLRenderer,
    readonly count: 1 | 2 | 4 = 1,
    private lent: BorrowedWorld | null = null,
  ) {
    this.scene = lent?.scene ?? new THREE.Scene();
    this.pipe = lent?.pipe ?? new Pipeline(renderer);
    this.before = new Set(this.scene.children);
    for (let i = 0; i < count; i++) {
      const cam = new THREE.PerspectiveCamera(35, 16 / 9, 0.1, count > 1 || lent ? 3000 : 600);
      this.cams.push(cam);
      this.own.push(count === 1 ? this.fx : new ViewFx());
      this.mixed.push(count === 1 ? this.fx : new ViewFx());
      this.views.push({ camera: cam, rect: { x: 0, y: 0, w: 1, h: 1 }, fx: this.mixed[i] });
    }
    this.cam = this.cams[0];
    this.pipe.beforeView = (i, cam) => this.beforeRender?.(cam, i);
  }

  /** `focus` = how far away its subject is (the big picture's depth of field doesn't fit a close-up). */
  addInset(focus: number): Inset {
    const cam = new THREE.PerspectiveCamera(12, 2.4, 0.1, this.cam.far);
    const o: Inset = { cam, rect: { x: 0, y: 0, w: 0, h: 0 }, fx: new ViewFx(), on: false };
    this.insets.push(o);
    this.views.push({ camera: cam, rect: { x: 0, y: 0, w: 0, h: 0 }, fx: o.fx, over: true, focus });
    return o;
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
    this.target?.dispose();
    this.target = null;
    this.drawn = false;
  }

  update(dt: number): void {
    this.time += dt;
    this.since += dt;
    this.fx.decay(dt);
    if (this.count > 1) for (const f of this.own) f.decay(dt);
    for (const o of this.insets) o.fx.decay(dt);
    if (this.lent) {
      const c = this.lent.camera;
      c.position.copy(this.cam.position);
      c.quaternion.copy(this.cam.quaternion);
      c.fov = this.cam.fov;
      c.updateMatrixWorld();
      this.lent.update(dt);
    }
  }

  /** The part of the picture (0–1, from the bottom left) that a camera draws into. */
  rect(i: number): PartRect {
    if (this.exposing) return EVERYWHERE;
    if (i >= this.count) return this.insets[i - this.count].on ? this.insets[i - this.count].rect : NOWHERE;
    if (this.layout) return this.layout(i);
    if (this.count === 1) return { x: 0, y: 0, w: 1, h: 1 };
    const k = clamp(this.split, 0, 1);
    // the solo camera shrinks from the whole screen to its part; the others grow in from the edges
    const a = 1 - k / 2;
    const left = this.solo % 2 === 0 ? a : 1 - a;
    const x = i % 2 === 0 ? 0 : left;
    const w = i % 2 === 0 ? left : 1 - left;
    if (this.count === 2) return { x, y: 0, w, h: 1 };
    const top = lerp(this.solo < 2 ? a : 1 - a, 1, clamp(this.join[i % 2 ? 'adults' : 'kids'], 0, 1));
    return i < 2 ? { x, y: 1 - top, w, h: top } : { x, y: 0, w, h: 1 - top };
  }

  /** What everybody sees plus what this player sees. */
  private mix(i: number): void {
    if (this.count === 1) return;
    const [a, b, o] = [this.fx, this.own[i], this.mixed[i]];
    for (const k of ['zoom', 'gray', 'flash', 'edge', 'chroma', 'wobble', 'dark'] as const) o[k] = Math.max(a[k], b[k]);
    o.flashColor.copy(a.flash > b.flash ? a.flashColor : b.flashColor);
    o.edgeColor.copy(a.edge > b.edge ? a.edgeColor : b.edgeColor);
    o.spot.copy(a.dark > b.dark ? a.spot : b.spot);
  }

  /** Called after every picture (also when nothing is drawn): for a canvas on top. */
  after: (() => void) | null = null;

  render(): void {
    this.draw();
    this.after?.();
  }
  private draw(): void {
    if (this.off) return;
    this.pipe.exposure = this.exposure;
    this.views.forEach((v, i) => {
      Object.assign(v.rect, this.rect(i));
      if (i < this.count) this.mix(i);
    });
    this.target ??= this.makeTarget();
    if (this.photo) this.expose(this.target);
    if (!this.drawn || this.fps === 0 || this.since >= 1 / this.fps) {
      this.since = 0;
      this.drawn = true;
      this.pipe.render(this.scene, this.views, this.target);
    }
    this.style.render(this.renderer, this.target.texture, this.target.width, this.target.height, this.time);
  }

  /** The photographer tries the camera behind the curtain (that goes straight in the bin), so the first real picture comes without a jolt. */
  practise(): void {
    if (this.photo) return;
    const cam = new THREE.PerspectiveCamera().copy(this.cams[0], false);
    // (every kind of shadow is in that picture as well, so that none of them has to be made in the middle of a match)
    const kinds = everyShadow();
    kinds.root.visible = false;
    this.scene.add(kinds.root);
    this.photo = { cam, index: 0, focus: 20, blur: 0.85, shown: [kinds.root], gone: [], face: { head: this.scene, r: 0.5 }, done: () => kinds.dispose() };
  }

  /** For one picture that nobody gets to see on the screen, the photographer's camera takes over. */
  private expose(target: THREE.WebGLRenderTarget): void {
    const p = this.photo!;
    this.photo = null;
    const { pipe, style } = this;
    const { dof } = pipe;
    const before = pipe.beforeView;
    const was = { dof: { ...dof }, style: { turn: style.turn, zoom: style.zoom, mirror: style.mirror, tiles: style.tiles, dark: style.dark, a: style.a, b: style.b, wipe: style.wipe }, window: { ...style.window } };
    Object.assign(dof, { amount: p.blur, focus: p.focus, range: p.focus * 0.45 });
    Object.assign(style, { turn: 0, zoom: 1, mirror: false, tiles: 1, dark: 0, wipe: 0 });
    // (the album gets tonight's best graphics, whatever is on the screen)
    style.a = style.b = 'ultra';
    const hidden = p.shown.filter((o) => !o.visible);
    const seen = p.gone.filter((o) => o.visible);
    for (const o of hidden) o.visible = true;
    for (const o of seen) o.visible = false;
    Object.assign(style.window, { x: 0.5, y: 0.5, size: 1 });
    this.exposing = true;
    let relax: (() => void) | undefined;
    try {
      relax = p.pose?.();
      pipe.beforeView = (_i, cam) => this.beforeRender?.(cam, p.index);
      pipe.render(this.scene, [{ camera: p.cam, rect: { ...EVERYWHERE }, fx: new ViewFx() }], target);
      const clear = p.face ? this.sees(p.cam, p.face.head, p.face.r) : Promise.resolve(true);
      style.render(this.renderer, target.texture, target.width, target.height, this.time);
      const from = this.renderer.domElement;
      const c = document.createElement('canvas');
      const k = Math.min(1, from.height / PHOTO.h, from.width / PHOTO.w);
      c.width = Math.round(PHOTO.w * k);
      c.height = Math.round(PHOTO.h * k);
      const h = Math.min(from.height, (from.width * 3) / 4);
      const w = (h * 4) / 3;
      const g = c.getContext('2d')!;
      g.imageSmoothingQuality = 'high';
      g.drawImage(from, (from.width - w) / 2, (from.height - h) / 2, w, h, 0, 0, c.width, c.height);
      p.done(c, clear);
    } finally {
      this.exposing = false;
      relax?.();
      for (const o of hidden) o.visible = false;
      for (const o of seen) o.visible = true;
      pipe.beforeView = before;
      Object.assign(dof, was.dof);
      Object.assign(style, was.style);
      Object.assign(style.window, was.window);
      // (the old looks don't draw every frame: what's there now is the photograph)
      this.drawn = false;
    }
  }

  /** Is this head in the picture that has just been drawn, and not behind something? */
  private async sees(cam: THREE.PerspectiveCamera, head: THREE.Object3D, r: number): Promise<boolean> {
    head.updateWorldMatrix(true, false);
    const mid = head.localToWorld(new THREE.Vector3(0, 0.5, 0));
    const far = -mid.clone().applyMatrix4(cam.matrixWorldInverse).z;
    const [right, up] = [new THREE.Vector3(), new THREE.Vector3()];
    cam.matrixWorld.extractBasis(right, up, new THREE.Vector3());
    const at = [[0, 0], [-0.5, 0.1], [0.5, 0.1], [0, 0.45], [0, -0.45]].map(([x, y]) => {
      const p = mid.clone().addScaledVector(right, x * r).addScaledVector(up, y * r).project(cam);
      return { x: (p.x + 1) / 2, y: (p.y + 1) / 2 };
    });
    if (at.some((p) => p.x < 0 || p.x > 1 || p.y < 0 || p.y > 1)) return false;
    try {
      const seen = await this.pipe.probe(at, cam, far * 1.5);
      return seen.filter((d) => d > far - 2 * r).length >= 3;
    } catch {
      return true;
    }
  }

  get pixelHeight(): number {
    return this.pipe.pixelHeight;
  }

  /** A point in the scene → 1920×1080 screen coordinates, wherever the picture is and however it's turned. */
  project(p: THREE.Vector3, out = new THREE.Vector3(), i = 0): { x: number; y: number; visible: boolean } {
    const q = this.inPicture(p, out, i);
    const at = this.style.place(q.x, q.y, 16 / 9);
    const r = this.rect(i);
    return { x: at.x * 1920, y: (1 - at.y) * 1080, visible: out.z < 1 && Math.abs(out.x) < 1.15 && Math.abs(out.y) < 1.15 && r.w > 0.01 && r.h > 0.01 };
  }

  /** The same point in the picture itself (0–1, from the bottom left), for the spotlights. */
  inPicture(p: THREE.Vector3, out = new THREE.Vector3(), i = 0): { x: number; y: number } {
    out.copy(p).project(i < this.count ? this.cams[i] : this.insets[i - this.count].cam);
    const r = this.rect(i);
    return { x: r.x + ((out.x + 1) / 2) * r.w, y: r.y + ((out.y + 1) / 2) * r.h };
  }

  /** A camera's part in 1920×1080 screen coordinates from the top left (for texts on top). */
  frameRect(i: number): PartRect {
    const r = this.rect(i);
    return { x: r.x * 1920, y: (1 - r.y - r.h) * 1080, w: r.w * 1920, h: r.h * 1080 };
  }

  dispose(): void {
    for (const child of [...this.scene.children]) {
      if (this.before.has(child)) continue;
      this.scene.remove(child);
      disposeObject(child);
    }
    this.target?.dispose();
    this.style.dispose();
    this.pipe.beforeView = null;
    if (this.lent) {
      this.pipe.bloomK = 1;
      return;
    }
    this.scene.environment = null;
    this.pipe.dispose();
  }
}
