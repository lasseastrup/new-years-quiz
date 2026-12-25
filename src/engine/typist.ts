import type { PadLike } from './input.ts';

/** The host's keys. (Those one can play on are letters and numbers, and they are left alone.) */
const HOST_KEY = /^(Arrow|Page|Enter|Space|Escape|Backspace|Tab)/;
/** In the same order as `lean` and `full` below. */
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
/** Ms between a button and the key that comes with it. Either can be first: we only look at the controllers once a frame. */
const NEAR = 70;
/** What the left stick is called among the buttons. */
const STICK = -1;
/** So many keys in a row that came with a button, and we tell the host. */
const SURE = 4;
/** … and again after this long, if it's still going on (ms). */
const AGAIN = 10 * 60_000;

interface PadLog {
  down: boolean[];
  /** When the stick last leaned up, down, left and right, just a little. */
  lean: number[];
  /** Since when it has been pushed all the way (0 = it isn't, -1 = we have looked at this push). */
  full: number[];
  /** Does a key come with this button, or with the stick? (Nothing here = it hasn't been used yet.) */
  types: Map<number, boolean>;
  /** How many times in a row it has done that. */
  row: number;
}

interface Press {
  pad: PadLog;
  button: number;
  /** It happened somewhere between these two times. */
  from: number;
  at: number;
  judged: boolean;
}

/**
 * Steam turns controllers into a keyboard whenever none of its own games is
 * running: the stick becomes the arrow keys, and A becomes Enter. But → and
 * Enter are the host's "next"! Somebody runs to the right, the game is skipped,
 * and nobody understands why.
 *
 * Such a key comes in the same instant as the button, and it does so every
 * single time. Nobody at a keyboard can do that by accident, so that's how we
 * know. From then on the host's keys wait a moment, until we have seen whether a
 * button was pressed as well. On a computer without such a program no key ever
 * has to wait, except while everybody tries their controllers: then we haven't
 * seen what they do yet, and one key that comes with a button is enough.
 */
export class Typist {
  /** Everybody is trying their controllers right now. */
  trying = false;
  /** There is such a program: tell the host. */
  onFound: (() => void) | null = null;

  private readonly pads = new Map<number, PadLog>();
  private presses: Press[] = [];
  /** Keys that went down a moment ago. (`repeat`: it was down already, because somebody held it, or because two controllers press the same.) */
  private keys: { code: string; at: number; repeat: boolean }[] = [];
  private readonly held = new Set<string>();
  private looked = 0;
  private told = -Infinity;

  constructor() {
    // (before anybody else hears about it)
    window.addEventListener('keydown', (e) => this.key(e), true);
    window.addEventListener('keyup', (e) => this.held.delete(e.code), true);
    window.addEventListener('blur', () => this.held.clear());
  }

  /** Once a frame: what are the controllers doing? */
  watch(pads: Iterable<PadLike>): void {
    const now = performance.now();
    for (const gp of pads) {
      // a phone
      if (gp.index >= 100) continue;
      let p = this.pads.get(gp.index);
      if (!p) this.pads.set(gp.index, (p = { down: [], lean: ARROWS.map(() => -Infinity), full: [0, 0, 0, 0], types: new Map(), row: 0 }));
      const pad = p;
      gp.buttons.forEach((b, i) => {
        const on = b.pressed || b.value > 0.5;
        if (on && !pad.down[i]) this.presses.push({ pad, button: i, from: this.looked, at: now, judged: false });
        pad.down[i] = on;
      });
      const x = gp.axes[0] ?? 0;
      const y = gp.axes[1] ?? 0;
      [-y, y, -x, x].forEach((v, d) => {
        if (v > 0.15) pad.lean[d] = now;
        if (v < 0.5) pad.full[d] = 0;
        else if (v > 0.85 && !pad.full[d]) pad.full[d] = now;
        else if (pad.full[d] > 0 && now - pad.full[d] > 90) {
          pad.full[d] = -1;
          this.learn(pad, STICK, this.held.has(ARROWS[d]), this.keys.filter((k) => k.code === ARROWS[d] && now - k.at < 400), now);
        }
      });
    }
    for (const b of this.presses) {
      if (b.judged || now - b.at < NEAR * 2) continue;
      b.judged = true;
      this.learn(b.pad, b.button, false, this.keys.filter((k) => together(b, k.at)), now);
    }
    this.presses = this.presses.filter((b) => now - b.at < 1000);
    this.keys = this.keys.filter((k) => now - k.at < 1000);
    this.looked = now;
  }

  private learn(pad: PadLog, what: number, down: boolean, keys: { repeat: boolean }[], now: number): void {
    const typed = down || keys.some((k) => !k.repeat);
    // (then somebody else was holding the same key, and we can't tell)
    if (!typed && keys.length) return;
    if (typed) pad.row++;
    else if (pad.types.get(what)) pad.row = 0;
    pad.types.set(what, typed);
    const all = [...this.pads.values()].reduce((n, p) => n + p.row, 0);
    if (!typed || all < SURE || now - this.told < AGAIN) return;
    this.told = now;
    this.onFound?.();
  }

  private key(e: KeyboardEvent): void {
    // (keys from the phone aren't trusted, and neither are those that have waited)
    if (!e.isTrusted || !this.pads.size || !HOST_KEY.test(e.code)) return;
    const at = performance.now();
    this.held.add(e.code);
    this.keys.push({ code: e.code, at, repeat: e.repeat });
    if (!this.trying && ![...this.pads.values()].some((p) => p.row > 1)) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    const again = new KeyboardEvent('keydown', e);
    const decide = (tries: number) => {
      // (a very long frame: we haven't looked at the controllers since)
      if (this.looked <= at && tries) window.setTimeout(() => decide(tries - 1), NEAR);
      else if (!this.fromPad(e.code, at)) window.dispatchEvent(again);
    };
    window.setTimeout(() => decide(3), NEAR);
  }

  /** Was it a controller that pressed this key? (Not one that we have seen used without anything being typed.) */
  private fromPad(code: string, at: number): boolean {
    const d = ARROWS.indexOf(code);
    if (d >= 0 && [...this.pads.values()].some((p) => p.types.get(STICK) !== false && p.lean[d] > at - NEAR)) return true;
    return this.presses.some((b) => b.pad.types.get(b.button) !== false && together(b, at));
  }
}

const together = (b: Press, key: number): boolean => key > b.from - NEAR && key < b.at + NEAR;
