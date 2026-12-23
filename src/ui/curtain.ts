import { clamp, ease, el } from '../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The curtain between a game and the board: slanting bars in the field's
//  colour shoot in from the side until they cover everything. Behind them the
//  scene is changed, and the board begins as one big field in the same colour –
//  so the picture never jumps.
// ─────────────────────────────────────────────────────────────────────────────

/** How a field looks when it fills the screen. */
export interface FieldLook {
  color: string;
  /** Grey as a slide (round 1 before the board has got its colours). */
  plain: boolean;
}

const BARS = 7;
const CLOSE = 0.5;
const OPEN = 0.22;
/** Wide enough for screens that aren't 16:9, and for the bars' slant. */
const LEFT = -560;
const WIDTH = 3040;

export class Curtain {
  private readonly root = el('div', 'curtain hidden');
  private readonly bars: HTMLElement[] = [];
  private mode: 'off' | 'closing' | 'closed' | 'opening' = 'off';
  private t = 0;
  private plain = false;
  private done: (() => void) | null = null;

  constructor(parent: HTMLElement) {
    for (let i = 0; i < BARS; i++) {
      const b = el('i');
      b.style.left = `${LEFT + (WIDTH / BARS) * i}px`;
      b.style.width = `${WIDTH / BARS + 4}px`;
      this.bars.push(b);
      this.root.appendChild(b);
    }
    parent.appendChild(this.root);
  }

  /** Something is on its way: the host's extra presses are ignored. */
  get busy(): boolean {
    return this.mode === 'closing' || this.mode === 'closed';
  }

  /** Resolves when nothing can be seen behind it. */
  close(look: FieldLook): Promise<void> {
    this.done?.();
    this.plain = look.plain;
    this.root.className = `curtain${look.plain ? ' plain' : ''}`;
    this.root.style.setProperty('--cat', look.color);
    this.root.style.opacity = look.plain ? '0' : '1';
    this.mode = 'closing';
    this.t = 0;
    this.draw();
    return new Promise((r) => (this.done = r));
  }

  /** What's behind it is ready, and begins in the same colour. */
  open(): void {
    if (this.mode === 'off') return;
    this.mode = 'opening';
    this.t = 0;
  }

  update(dt: number): void {
    if (this.mode === 'off' || this.mode === 'closed') return;
    this.t += dt;
    if (this.mode === 'closing') {
      this.draw();
      if (this.t < CLOSE) return;
      this.mode = 'closed';
      const done = this.done;
      this.done = null;
      done?.();
    } else {
      const k = this.t / OPEN;
      this.root.style.opacity = String(clamp(1 - k, 0, 1));
      if (k < 1) return;
      this.mode = 'off';
      this.root.classList.add('hidden');
    }
  }

  private draw(): void {
    const k = clamp(this.t / CLOSE, 0, 1);
    if (this.plain) {
      this.root.style.opacity = String(k);
      for (const b of this.bars) b.style.transform = 'none';
      return;
    }
    this.bars.forEach((b, i) => {
      // each bar a little after the one before it, from alternating sides
      const v = ease.outCubic(clamp((k - (i / BARS) * 0.42) / 0.58, 0, 1));
      b.style.transform = `skewX(-11deg) translateY(${((i % 2 ? 1 : -1) * (1 - v) * 118).toFixed(2)}%)`;
    });
  }
}
