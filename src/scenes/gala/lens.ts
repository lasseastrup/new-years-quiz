import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { ease as E, type Ease, lerp } from '../../engine/util.ts';
import type { Shot } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Whoever films the prize-giving: hard cuts, slow drifts, long moves, and
//  somebody who can follow what flies through the air. Always a little alive,
//  because it's held by hand.
// ─────────────────────────────────────────────────────────────────────────────

const copy = (s: Shot): Shot => ({ pos: s.pos.clone(), look: s.look.clone(), fov: s.fov });

export class Lens {
  private readonly now: Shot = { pos: new THREE.Vector3(0, 8, 30), look: new THREE.Vector3(0, 5, 0), fov: 40 };
  private move: { from: Shot; to: Shot; t: number; secs: number; ease: Ease } | null = null;
  private chase: { fn: (s: Shot) => void; stiff: number; want: Shot } | null = null;
  private jolt = 0;
  private t = 0;
  /** How much the hands shake (world units, more or less). */
  sway = 0.05;

  /**
   * `whole`: it films for the whole screen. On one that isn't as wide as 16:9 the
   * sides would be cut off (and signs wouldn't fit what they belong to): then one
   * sees more above and below instead.
   */
  constructor(
    private readonly cam: THREE.PerspectiveCamera,
    private readonly whole = false,
  ) {}

  /** What it sees right now. */
  get shot(): Shot {
    return copy(this.now);
  }

  /** From one picture to the next. If there's a `to`, it drifts on towards that. */
  cut(s: Shot, to?: Shot, secs = 8, ease: Ease = E.linear): void {
    this.chase = null;
    this.now.pos.copy(s.pos);
    this.now.look.copy(s.look);
    this.now.fov = s.fov;
    this.move = to ? { from: copy(s), to: copy(to), t: 0, secs, ease } : null;
  }

  /** From wherever it is. */
  go(to: Shot, secs: number, ease: Ease = E.inOutCubic): void {
    this.chase = null;
    this.move = { from: copy(this.now), to: copy(to), t: 0, secs, ease };
  }

  /** `fn` says every frame what it would like to see, and it hurries after (`stiff`: how fast). */
  follow(fn: (s: Shot) => void, stiff = 6): void {
    this.move = null;
    this.chase = { fn, stiff, want: copy(this.now) };
  }

  shake(k: number): void {
    this.jolt = Math.min(1.6, Math.max(this.jolt, k * CONFIG.look.shake));
  }

  update(dt: number): void {
    this.t += dt;
    const { now, move, chase, cam, t } = this;
    if (move) {
      move.t += dt;
      const k = move.ease(Math.min(1, move.t / move.secs));
      now.pos.lerpVectors(move.from.pos, move.to.pos, k);
      now.look.lerpVectors(move.from.look, move.to.look, k);
      now.fov = lerp(move.from.fov, move.to.fov, k);
      if (move.t >= move.secs) this.move = null;
    } else if (chase) {
      chase.fn(chase.want);
      const k = 1 - Math.exp(-dt * chase.stiff);
      now.pos.lerp(chase.want.pos, k);
      now.look.lerp(chase.want.look, k);
      now.fov = lerp(now.fov, chase.want.fov, k);
    }
    this.jolt *= Math.exp(-dt * 6);
    const j = this.jolt * 0.55;
    const s = this.sway * (now.fov / 40);
    cam.position.copy(now.pos);
    // (a rumble, not a rattle: it swings, it doesn't jump from place to place)
    const q = t * 30;
    cam.position.x += Math.sin(t * 0.61) * s + Math.sin(t * 1.73) * s * 0.3 + (Math.sin(q) + Math.sin(q * 1.7 + 1)) * 0.3 * j;
    cam.position.y += Math.sin(t * 0.83 + 1.3) * s * 0.7 + (Math.sin(q * 1.3 + 2) + Math.sin(q * 2.1)) * 0.3 * j;
    cam.up.set(Math.sin(t * 0.47) * 0.004 + Math.sin(q * 0.8) * j * 0.02, 1, 0);
    cam.lookAt(now.look);
    const narrow = this.whole ? 16 / 9 / cam.aspect : 1;
    const fov = narrow > 1.001 ? THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(now.fov / 2)) * narrow)) : now.fov;
    if (Math.abs(cam.fov - fov) > 1e-3) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }
}
