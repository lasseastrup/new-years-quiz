import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import type { Timeline } from './tween.ts';
import { ease as E, type Ease } from './util.ts';

type V3 = THREE.Vector3 | [number, number, number];
const v3 = (v: V3): THREE.Vector3 => (Array.isArray(v) ? new THREE.Vector3(...v) : v.clone());

/**
 * Smooth camera mover for the 3D scenes: tweens position + look-at target,
 * with optional hand-held sway, slow orbit and screen shake.
 * Call update(dt) every frame from the scene.
 */
export class CamRig {
  readonly pos = new THREE.Vector3();
  readonly target = new THREE.Vector3();
  /** Hand-held sway amount (world units). */
  sway = 0;
  /** Orbit speed around the target (radians per second). */
  orbit = 0;
  /** Extra roll (radians). */
  roll = 0;
  private shakeAmt = 0;
  private t = 0;
  private moveId = 0;

  constructor(
    readonly camera: THREE.PerspectiveCamera,
    private tl: Timeline,
  ) {
    this.pos.copy(camera.position);
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    this.target.copy(camera.position).addScaledVector(dir, 20);
  }

  set(pos: V3, target: V3): this {
    this.moveId++;
    this.pos.copy(v3(pos));
    this.target.copy(v3(target));
    this.update(0);
    return this;
  }

  /** Glide to a new position and look-at target. */
  to(pos: V3, target: V3, duration: number, ease: Ease = E.inOutCubic): Promise<void> {
    const id = ++this.moveId;
    const p0 = this.pos.clone();
    const t0 = this.target.clone();
    const p1 = v3(pos);
    const t1 = v3(target);
    return this.tl.tween(
      duration,
      (k) => {
        if (id !== this.moveId) return;
        this.pos.lerpVectors(p0, p1, k);
        this.target.lerpVectors(t0, t1, k);
      },
      ease,
    );
  }

  /** Fly along a curved path through the given points. */
  path(points: V3[], target: V3, duration: number, ease: Ease = E.inOutCubic): Promise<void> {
    const id = ++this.moveId;
    const curve = new THREE.CatmullRomCurve3([this.pos.clone(), ...points.map(v3)]);
    const t0 = this.target.clone();
    const t1 = v3(target);
    return this.tl.tween(
      duration,
      (k) => {
        if (id !== this.moveId) return;
        curve.getPoint(k, this.pos);
        this.target.lerpVectors(t0, t1, k);
      },
      ease,
    );
  }

  shake(amount: number): void {
    this.shakeAmt = Math.max(this.shakeAmt, amount * CONFIG.look.shake);
  }

  update(dt: number): void {
    this.t += dt;
    if (this.orbit && dt > 0) {
      const off = this.pos.clone().sub(this.target);
      off.applyAxisAngle(new THREE.Vector3(0, 1, 0), this.orbit * dt);
      this.pos.copy(this.target).add(off);
    }
    const p = this.camera.position.copy(this.pos);
    if (this.sway) {
      const t = this.t;
      p.x += Math.sin(t * 0.63) * this.sway + Math.sin(t * 1.7) * this.sway * 0.25;
      p.y += Math.sin(t * 0.81 + 1.3) * this.sway * 0.6;
    }
    if (this.shakeAmt > 0.001) {
      // (a rumble, not a rattle: it swings, it doesn't jump from place to place)
      const t = this.t * 30;
      p.x += (Math.sin(t) + Math.sin(t * 1.7 + 1)) * 0.3 * this.shakeAmt;
      p.y += (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.1)) * 0.3 * this.shakeAmt;
      this.shakeAmt *= Math.exp(-dt * 7);
    }
    this.camera.up.set(Math.sin(this.roll), Math.cos(this.roll), 0);
    this.camera.lookAt(this.target);
  }
}
