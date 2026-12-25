import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { realShadows } from '../../engine/gfx/light.ts';
import { clamp, ease, lerp } from '../../engine/util.ts';
import { Figure } from '../../figures/figure.ts';
import type { Look } from '../../figures/looks.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  One of the family on the floor of the arcade: walks about, hops, wobbles
//  like jelly – and gets new clothes in a quick whirl, as often as one likes.
// ─────────────────────────────────────────────────────────────────────────────

const TURN = Math.PI * 2;
const GRAVITY = 26;

interface Walk {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  secs: number;
  high: number;
  done: () => void;
}

export class Actor {
  /** Where the feet are. */
  readonly root = new THREE.Group();
  /** Hops up and down inside the root … */
  private readonly body = new THREE.Group();
  /** … whirls round, and is squeezed. */
  private readonly whirl = new THREE.Group();
  fig!: Figure;
  size: number;
  /** Which way it looks when it stands still (0 = at us). */
  facing = 0;
  /** Doesn't move a finger. */
  still = false;
  /** Head over heels: how far round (radians). */
  flip = 0;
  private wanted: Look | null = null;
  /** Making a figure takes a moment, so only one may change in each frame. */
  static budget = 1;
  /** It has just got its new clothes on. */
  onSwap: (() => void) | null = null;
  private spin = 0;
  private spinV = 0;
  private hopY = 0;
  private hopV = 0;
  private puff = 1;
  private puffV = 0;
  private walk: Walk | null = null;
  private phase = 0;

  constructor(
    readonly team: TeamId,
    readonly index: number,
    readonly name: string,
    public look: Look,
    size: number,
    private readonly light: (o: THREE.Object3D) => void,
  ) {
    this.size = size;
    this.root.add(this.body);
    this.body.add(this.whirl);
    this.dress(look);
  }

  private dress(look: Look): void {
    const old = this.fig as Figure | undefined;
    this.look = look;
    const f = new Figure(this.team, look, this.name.slice(0, 1));
    f.beatFree = false;
    f.ring.visible = false;
    this.light(f.root);
    if (old) {
      f.beat = old.beat;
      f.play(old.playing);
      old.root.removeFromParent();
      old.shadow.removeFromParent();
      old.dispose();
    }
    this.fig = f;
    this.whirl.add(f.root);
    // (a dark spot under the feet, on computers that can't afford real shadows)
    f.shadow.visible = !realShadows();
    f.shadow.position.set(0, 0.03, 0);
    this.root.add(f.shadow);
  }

  /** New clothes. */
  wear(look: Look): void {
    this.wanted = look;
  }

  hop(v = 6): void {
    if (this.hopY <= 0.01) this.hopV = v;
  }
  get up(): boolean {
    return this.hopY > 0.05;
  }

  /** Thrown into the air, however high it is already. */
  toss(v: number): void {
    this.hopV = v;
    this.hopY = Math.max(this.hopY, 0.02);
  }

  /** The jelly shakes. */
  jolt(v: number): void {
    this.puffV += v;
  }

  /** So many times round. */
  twirl(times = 1): void {
    this.spin -= TURN * times;
  }

  /** On foot (or in one jump, when `high` is more than 0). */
  go(to: THREE.Vector3, secs: number, high = 0): Promise<void> {
    this.walk?.done();
    return new Promise((done) => {
      this.walk = { from: this.root.position.clone(), to: to.clone(), t: 0, secs: Math.max(0.01, secs), high, done };
    });
  }

  /** There at once. */
  put(x: number, y: number, z: number): void {
    this.walk?.done();
    this.walk = null;
    this.root.position.set(x, y, z);
  }

  update(dt: number, beat: number): void {
    if (this.wanted && Actor.budget > 0) {
      Actor.budget--;
      this.dress(this.wanted);
      this.wanted = null;
      // (one more time round for every change: it can get rather dizzy)
      this.spin -= TURN;
      this.puffV += 2.2;
      this.onSwap?.();
    }
    const h = Math.min(dt, 1 / 30);
    this.spinV += (-this.spin * 95 - this.spinV * 15) * h;
    this.spin += this.spinV * h;

    if (this.hopV !== 0 || this.hopY > 0) {
      this.hopV -= GRAVITY * h;
      this.hopY += this.hopV * h;
      if (this.hopY <= 0) {
        this.puffV -= clamp(-this.hopV * 0.28, 0, 3.4);
        this.hopY = 0;
        this.hopV = 0;
      }
    }
    this.puffV += ((1 - this.puff) * 260 - this.puffV * 13) * h;
    this.puff = clamp(this.puff + this.puffV * h, 0.5, 1.6);
    const s = this.size;
    const wide = 1 / Math.sqrt(this.puff);
    this.whirl.scale.set(s * wide, s * this.puff, s * wide);
    // (round the middle, not round the feet)
    const mid = 1.15 * s;
    this.body.rotation.x = this.flip;
    this.body.position.set(0, this.hopY + mid * (1 - Math.cos(this.flip)), -mid * Math.sin(this.flip));
    this.fig.shadow.scale.setScalar(s * lerp(1, 0.5, clamp(this.hopY / 5)));

    // ── on its way somewhere ──
    let turn = this.facing;
    const w = this.walk;
    if (w) {
      w.t = Math.min(1, w.t + dt / w.secs);
      const k = w.high ? w.t : ease.inOutSine(w.t);
      const x = this.root.position.x;
      const z = this.root.position.z;
      this.root.position.lerpVectors(w.from, w.to, k);
      this.root.position.y += Math.sin(k * Math.PI) * w.high;
      const [dx, dz] = [this.root.position.x - x, this.root.position.z - z];
      const fast = dt > 0 ? Math.hypot(dx, dz) / dt : 0;
      this.phase += (fast * dt * 2.6) / s;
      if (fast > 0.4) turn = Math.atan2(dx, dz);
      this.fig.play(null);
      this.fig.animate(this.phase, clamp(fast / 5), w.high > 0 && w.t > 0.04 && w.t < 0.94);
      if (w.t >= 1) {
        this.walk = null;
        if (w.high) this.puffV -= 2.4;
        this.fig.play('idle');
        w.done();
      }
    }
    let d = (turn - this.root.rotation.y) % TURN;
    if (d > Math.PI) d -= TURN;
    if (d < -Math.PI) d += TURN;
    this.root.rotation.y += d * (1 - Math.exp(-dt * 11));
    this.whirl.rotation.y = this.spin;
    this.fig.beat = beat;
    if (!this.still) this.fig.update(dt);
  }

  dispose(): void {
    this.walk = null;
    this.fig.dispose();
  }
}
