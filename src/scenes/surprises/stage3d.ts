import * as THREE from 'three';
import type { Show } from '../../engine/show.ts';
import { disposeObject } from '../../engine/textures.ts';
import { ease, type Ease } from '../../engine/util.ts';
import { Particles } from '../../games/race/fx.ts';
import { over } from '../tivoli/route.ts';
import type { CubeHome } from './homes.ts';
import { Surprise } from './surprise.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A surprise in the 3D world around the board of round 2. It has a stage of
//  its own (`set`) that disappears with it, and it borrows the camera and Kurt.
//
//  No lights in `set`, please: a new light in the world means that every
//  material in it has to be compiled again, and that can be seen.
// ─────────────────────────────────────────────────────────────────────────────

export const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

export abstract class Stage3D extends Surprise<CubeHome> {
  protected readonly set = new THREE.Group();
  protected readonly glow = new Particles(900, 'glow', 1, 90);
  protected readonly bits = new Particles(700, 'confetti', 1, 60);
  /** Clouds of snow. */
  protected readonly snow = new Particles(260, 'soft', 0.8, 320);
  private camId = 0;
  private fov0: number;
  private light0: number;

  constructor(show: Show, home: CubeHome) {
    super(show, home);
    this.set.add(this.glow.points, this.bits.points, this.snow.points);
    this.glow.floor = 0;
    this.bits.floor = 0.05;
    home.world.content.add(this.set);
    this.fov0 = home.world.camera.fov;
    this.light0 = home.world.pipe.exposure;
  }

  /** Everything is built: let the graphics card get ready before it's shown. */
  protected ready(): void {
    this.home.world.shadows(this.set);
    this.show.stage.prepare(this.home.world.scene, this.home.world.camera);
  }

  /** Move the camera (0 seconds = a cut). */
  protected cam(pos: THREE.Vector3, look: THREE.Vector3, secs: number, e: Ease = ease.inOutCubic, fov = this.fov0): Promise<void> {
    const r = this.home.rig;
    const c = this.home.world.camera;
    const id = ++this.camId;
    if (secs <= 0) {
      r.pos.copy(pos);
      r.target.copy(look);
      c.fov = fov;
      c.updateProjectionMatrix();
      return Promise.resolve();
    }
    const p0 = r.pos.clone();
    const t0 = r.target.clone();
    const f0 = c.fov;
    // (the last thing from the KAOS package may have left us on the other side of the houses)
    const mid = id === 1 ? over(p0, pos) : null;
    const path = mid && new THREE.CatmullRomCurve3([p0, mid, pos.clone()]);
    return this.tl.tween(secs, (k) => {
      if (id !== this.camId) return;
      if (path) path.getPoint(k, r.pos);
      else r.pos.lerpVectors(p0, pos, k);
      r.target.lerpVectors(t0, look, k);
      if (f0 !== fov || c.fov !== fov) {
        c.fov = f0 + (fov - f0) * k;
        c.updateProjectionMatrix();
      }
    }, e);
  }
  protected camHome(secs: number, e?: Ease): Promise<void> {
    return this.cam(this.home.eye, this.home.aim, secs, e);
  }
  /** Turn the light in the whole world down (1 = as usual). */
  protected dusk(k: number, secs: number): void {
    const p = this.home.world.pipe;
    const from = p.exposure;
    void this.tl.tween(secs, (v) => (p.exposure = from + (this.light0 * k - from) * v), ease.inOutSine);
  }
  /** Something heavy lands in the snow. */
  protected thump(at: THREE.Vector3, k: number): void {
    this.snow.emit(at, { count: Math.round(18 * k), jitter: 1.1 * k, spread: 5 * k, vel: V(0, 0.7 * k, 0), colors: ['#8fa4e0', '#7a8fd0', '#a9b9ea'], size: [0.5 * k, 1.1 * k], life: [0.5, 1.2], gravity: -2.5, drag: 2.2, grow: 1.5 });
    this.home.rig.shake(0.5 * k);
    this.sound('thud', { pitch: 1 / (0.6 + 0.4 * k), vol: 0.5 + 0.5 * k });
  }
  /** Where a point in the world is in the picture (1920 × 1080). */
  protected on2D(v: THREE.Vector3): { x: number; y: number } {
    return this.show.stage.project(v, this.home.world.camera);
  }

  tick(dt: number): void {
    super.tick(dt);
    const c = this.home.world.camera;
    for (const p of [this.glow, this.bits, this.snow]) {
      p.setScale(this.show.stage.renderer.domElement.height, c.fov);
      p.update(dt);
    }
  }

  protected tidy(): void {
    this.set.removeFromParent();
    disposeObject(this.set);
    const c = this.home.world.camera;
    c.fov = this.fov0;
    c.updateProjectionMatrix();
    this.home.world.pipe.exposure = this.light0;
    for (const q of this.home.cubes()) this.home.hold(q, false);
    this.home.meter(true);
    this.home.hide(false);
  }
}
