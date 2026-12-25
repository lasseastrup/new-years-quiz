import { ease as E, type Ease } from './util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A script that can be hurried along. Scene.run() is fine for a few lines, but
//  something that lasts for minutes has to let the host jump over a part without
//  jumping over the whole scene: everything here that is waited for gives up at
//  once when that happens, and `tidy` puts things where the part would have left
//  them.
//
//  Real seconds, and only as long as somebody calls update().
// ─────────────────────────────────────────────────────────────────────────────

/** The scene is gone. */
const STOP = Symbol('stop');
/** The host wants to get on. */
const SKIP = Symbol('skip');

interface Wait {
  t: number;
  done?: () => boolean;
  ok: () => void;
  no: (why: symbol) => void;
}
interface Glide {
  t: number;
  secs: number;
  fn: (k: number) => void;
  ease: Ease;
  ok: () => void;
  no: (why: symbol) => void;
}

/** A promise that may be left alone: one that nobody waits for mustn't complain in the console. */
export const calm = <T>(p: Promise<T>): Promise<T> => {
  p.catch(() => {});
  return p;
};

export class Script {
  private waits: Wait[] = [];
  private glides: Glide[] = [];
  private loops = new Set<(dt: number) => void>();
  private skipping = false;
  private over = false;
  private depth = 0;

  /** `broke`: the script as a whole has broken down (an error outside its parts). Nothing more will come of it. */
  constructor(private readonly broke?: () => void) {}

  /** Time passes – or something becomes true, if that comes first. */
  pause(secs: number, done?: () => boolean): Promise<void> {
    if (this.over || this.skipping) return calm(Promise.reject(this.over ? STOP : SKIP));
    return calm(new Promise((ok, no) => this.waits.push({ t: secs, done, ok, no })));
  }

  /** `fn` is told how far it has come (0–1), every frame. */
  glide(secs: number, fn: (k: number) => void, ease: Ease = E.outCubic, delay = 0): Promise<void> {
    if (this.over || this.skipping) return calm(Promise.reject(this.over ? STOP : SKIP));
    return calm(new Promise((ok, no) => this.glides.push({ t: -delay, secs: Math.max(1e-4, secs), fn, ease, ok, no })));
  }

  /** Every frame, until it's stopped (call what you get) or the part is over. */
  each(fn: (dt: number) => void): () => void {
    this.loops.add(fn);
    return () => void this.loops.delete(fn);
  }

  /** Something that goes on beside the script. */
  aside(fn: () => Promise<void>): void {
    void fn().catch((e) => {
      if (e !== STOP && e !== SKIP) console.error(e);
    });
  }

  /**
   * A part the host can jump over. `tidy` comes after it in any case: whatever
   * the part would have done must be so then. Says whether it was skipped.
   * An error in a part ends that part only: the evening has to go on.
   */
  async part(fn: () => Promise<void>, tidy?: () => void): Promise<boolean> {
    if (this.over) throw STOP;
    this.depth++;
    let skipped = false;
    try {
      await fn();
    } catch (e) {
      if (e === STOP) throw e;
      if (e !== SKIP) console.error('Et afsnit gik i stykker', e);
      skipped = true;
    } finally {
      this.depth--;
      if (!this.over) {
        this.skipping = false;
        this.waits = [];
        this.glides = [];
        this.loops.clear();
        tidy?.();
      }
    }
    return skipped;
  }

  /** The whole thing. Never complains when the scene goes away in the middle of it. */
  run(fn: () => Promise<void>): Promise<void> {
    return fn().catch((e) => {
      if (e === STOP || e === SKIP) return;
      console.error(e);
      if (!this.over) this.broke?.();
    });
  }

  /** On with it! False if there's nothing to jump over. */
  skip(): boolean {
    if (!this.depth || this.over) return false;
    this.skipping = true;
    this.breakOff(SKIP);
    return true;
  }

  /** The scene is over. */
  stop(): void {
    this.over = true;
    this.loops.clear();
    this.breakOff(STOP);
  }

  private breakOff(why: symbol): void {
    const all = [...this.waits, ...this.glides];
    this.waits = [];
    this.glides = [];
    for (const w of all) w.no(why);
  }

  update(dt: number): void {
    if (this.over || dt <= 0) return;
    for (const fn of [...this.loops]) if (this.loops.has(fn)) fn(dt);
    for (const g of [...this.glides]) {
      const was = g.t;
      g.t += dt;
      if (g.t < 0) continue;
      const k = Math.min(1, g.t / g.secs);
      if (was < g.secs) g.fn(g.ease(k));
      if (k < 1) continue;
      const i = this.glides.indexOf(g);
      // (something it did may have ended the whole part)
      if (i >= 0) this.glides.splice(i, 1);
      g.ok();
    }
    const due = this.waits.filter((w) => (w.t -= dt) <= 0 || w.done?.());
    if (!due.length) return;
    this.waits = this.waits.filter((w) => !due.includes(w));
    for (const w of due) w.ok();
  }
}
