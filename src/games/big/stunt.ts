import * as THREE from 'three';
import type { Figure, Pose } from '../../figures/figure.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A figure that has lost its footing: it flies through the air as one stiff
//  body that turns about its middle, bounces, lies there with the stars around
//  its head, and gets up again. While a stunt is running it moves the figure;
//  the game only decides where to and how hard.
// ─────────────────────────────────────────────────────────────────────────────

/** 'held' = the game itself moves `at` and `turn`. */
export type StuntMode = 'off' | 'air' | 'lie' | 'up' | 'held';

/** The middle of the body above the feet, and how thick somebody is who lies down (a figure of size 1). */
const MID = 1.02;
const THICK = 0.4;

const UP = new THREE.Vector3(0, 1, 0);
const v = new THREE.Vector3();
const w = new THREE.Vector3();
const q = new THREE.Quaternion();
const m = new THREE.Matrix4();

export class Stunt {
  mode: StuntMode = 'off';
  /** The middle of the body, its speed, and how fast it turns (radians a second about the world's axes). */
  readonly at = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  readonly spin = new THREE.Vector3();
  readonly turn = new THREE.Quaternion();
  /** In the air: turn towards this instead of spinning. */
  aim: THREE.Quaternion | null = null;
  gravity = 26;
  /** Seconds in this mode. */
  t = 0;
  /** It hit the ground this hard. Return true to handle it yourself. */
  onLand: ((speed: number) => boolean | void) | null = null;
  /** Arms and legs go everywhere (0–1). */
  flail = 1;
  private bounced = 0;
  private yaw = 0;
  private readonly lieTo = new THREE.Quaternion();
  private readonly from = { at: new THREE.Vector3(), turn: new THREE.Quaternion() };

  constructor(
    private readonly fig: Figure,
    private readonly size: number,
    private readonly floor: (x: number, z: number) => number,
  ) {}

  get on(): boolean {
    return this.mode !== 'off';
  }

  /** Take over from the way the figure stands right now. */
  grab(): void {
    const { root, body } = this.fig;
    if (this.mode === 'off') {
      this.turn.copy(root.quaternion).multiply(q.setFromEuler(body.rotation));
      v.copy(body.position).add(w.set(0, MID, 0).applyEuler(body.rotation)).multiplyScalar(this.size).applyQuaternion(root.quaternion);
      this.at.copy(root.position).add(v);
    }
    this.fig.play(null);
    body.rotation.set(0, 0, 0);
    body.position.set(0, 0, 0);
    this.set('held');
    this.place();
  }

  launch(vel: THREE.Vector3, spin: THREE.Vector3): void {
    if (this.mode === 'off') this.grab();
    this.vel.copy(vel);
    this.spin.copy(spin);
    this.aim = null;
    this.bounced = 0;
    this.set('air');
  }

  /** Get up again, and turn this way. */
  rise(yaw: number): void {
    this.yaw = yaw;
    this.from.at.copy(this.at);
    this.from.turn.copy(this.turn);
    this.set('up');
  }

  /** Stand here, right now. */
  stand(x: number, y: number, z: number, yaw: number): void {
    this.set('off');
    const { root, body } = this.fig;
    root.position.set(x, y, z);
    root.rotation.set(0, yaw, 0);
    body.rotation.set(0, 0, 0);
    body.position.set(0, 0, 0);
  }

  private set(mode: StuntMode): void {
    this.mode = mode;
    this.t = 0;
  }

  /** Put the figure where the body is. */
  place(): void {
    const { root } = this.fig;
    root.quaternion.copy(this.turn);
    root.position.copy(this.at).sub(v.set(0, MID * this.size, 0).applyQuaternion(this.turn));
  }

  update(dt: number): void {
    if (this.mode === 'off') return;
    this.t += dt;
    const s = this.size;
    if (this.mode === 'air') {
      this.vel.y -= this.gravity * dt;
      this.at.addScaledVector(this.vel, dt);
      if (this.aim) this.turn.slerp(this.aim, 1 - Math.exp(-dt * 13));
      else {
        const a = this.spin.length() * dt;
        if (a > 1e-6) this.turn.premultiply(q.setFromAxisAngle(v.copy(this.spin).normalize(), a)).normalize();
      }
      // how far down it reaches depends on how it's turned
      const up = Math.abs(v.set(0, 1, 0).applyQuaternion(this.turn).y);
      const low = this.floor(this.at.x, this.at.z) + s * (THICK + (MID - THICK) * up);
      if (this.at.y < low && this.vel.y < 0) {
        const hard = -this.vel.y;
        if (!this.onLand?.(hard)) {
          this.at.y = low;
          if (hard > 5 && this.bounced < 1) {
            this.bounced++;
            this.vel.set(this.vel.x * 0.55, hard * 0.3, this.vel.z * 0.55);
            this.spin.multiplyScalar(0.35);
          } else this.lie();
        }
      }
      this.pose(dt);
    } else if (this.mode === 'lie') {
      this.turn.slerp(this.lieTo, 1 - Math.exp(-dt * 14));
      this.vel.multiplyScalar(Math.exp(-dt * 5));
      this.at.addScaledVector(this.vel, dt);
      const y = this.floor(this.at.x, this.at.z) + THICK * s;
      this.at.y += (y - this.at.y) * (1 - Math.exp(-dt * 16));
      this.pose(dt);
    } else if (this.mode === 'up') {
      const k = Math.min(1, this.t / 0.5);
      const e = k * k * (3 - 2 * k);
      const f = this.floor(this.at.x, this.at.z);
      q.setFromAxisAngle(UP, this.yaw);
      this.turn.slerpQuaternions(this.from.turn, q, e);
      this.at.y = THREE.MathUtils.lerp(this.from.at.y, f + MID * s, e) + Math.sin(k * Math.PI) * 0.7;
      this.fig.pose({ a0: [-0.6 * (1 - k), 0.13 + 0.9 * (1 - k)], a1: [-0.6 * (1 - k), 0.13 + 0.9 * (1 - k)], l0: [-0.7 * (1 - k), 0.1], l1: [0.4 * (1 - k), 0.1] }, 0.4);
      if (k >= 1) {
        this.stand(this.at.x, f, this.at.z, this.yaw);
        return;
      }
    }
    this.place();
  }

  /** Down on the back or on the stomach, whichever is nearest. */
  lie(): void {
    const head = v.set(0, 1, 0).applyQuaternion(this.turn);
    head.y = 0;
    if (head.lengthSq() < 0.02) head.set(this.vel.x || 1, 0, this.vel.z);
    head.normalize();
    const face = w.set(0, 0, 1).applyQuaternion(this.turn).y >= -0.25 ? 1 : -1;
    // the figure's up points along the ground, and its nose at the sky (or into the floor)
    const y = head.clone();
    const z = new THREE.Vector3(0, face, 0);
    const x = new THREE.Vector3().crossVectors(y, z);
    this.lieTo.setFromRotationMatrix(m.makeBasis(x, y, z));
    this.vel.y = 0;
    this.set('lie');
  }

  private pose(dt: number): void {
    if (this.flail <= 0) return;
    const t = this.t;
    const k = this.flail;
    const S = Math.sin;
    const p: Pose =
      this.mode === 'air'
        ? { a0: [-1.6 + S(t * 23) * 1.1 * k, 0.6 + S(t * 17) * 0.4 * k], a1: [-1.6 + S(t * 21 + 2) * 1.1 * k, 0.6 - S(t * 19) * 0.4 * k], l0: [S(t * 18) * 0.7 * k, 0.25], l1: [S(t * 18 + 2.6) * 0.7 * k, 0.25], hx: -0.2, hz: S(t * 11) * 0.2 }
        : { a0: [-0.2, 1.35 + S(t * 7) * 0.05], a1: [-0.2, 1.35 - S(t * 7) * 0.05], l0: [t < 0.7 ? S(t * 30) * 0.3 * (1 - t) : 0, 0.3], l1: [t < 0.7 ? -S(t * 30) * 0.3 * (1 - t) : 0, 0.3], hz: S(t * 5) * 0.12 };
    this.fig.pose(p, 1 - Math.exp(-dt * 18));
  }
}
