import { ease as easings, type Ease } from './util.ts';

interface Tween {
  t: number;
  delay: number;
  duration: number;
  ease: Ease;
  fn: (v: number) => void;
  resolve: () => void;
  done: boolean;
}

/**
 * Tiny per-scene animation timeline. Everything is driven by update(dt), so
 * clearing it (when the host skips a scene) stops all pending animations.
 */
export class Timeline {
  private tweens: Tween[] = [];
  private alive = true;

  /** Animate v from 0→1 over `duration` seconds. Resolves when finished. */
  tween(duration: number, fn: (v: number) => void, ease: Ease = easings.outCubic, delay = 0): Promise<void> {
    return new Promise<void>((resolve) => {
      if (!this.alive) return;
      this.tweens.push({ t: 0, delay, duration: Math.max(0.0001, duration), ease, fn, resolve, done: false });
    });
  }

  /** Wait `seconds` (scene time). Never resolves if the timeline is cleared first. */
  wait(seconds: number): Promise<void> {
    return this.tween(seconds, () => {}, easings.linear);
  }

  update(dt: number): void {
    if (!this.tweens.length) return;
    const list = this.tweens;
    for (const tw of list) {
      if (tw.done) continue;
      let step = dt;
      if (tw.delay > 0) {
        tw.delay -= step;
        if (tw.delay > 0) continue;
        step = -tw.delay; // carry the overshoot
        tw.delay = 0;
      }
      tw.t += step;
      const p = Math.min(1, tw.t / tw.duration);
      tw.fn(tw.ease(p));
      if (p >= 1) {
        tw.done = true;
        tw.resolve();
      }
    }
    this.tweens = this.tweens.filter((t) => !t.done);
  }

  /** Stop everything. Pending promises are dropped (they never resolve). */
  kill(): void {
    this.alive = false;
    this.tweens = [];
  }

  get isAlive(): boolean {
    return this.alive;
  }
}
