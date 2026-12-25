import type { PadLike } from './input.ts';

/** The host's keys. (Those one can play on are letters and numbers, and they are left alone.) */
const HOST_KEY = /^(Arrow|Page|Enter|Space|Escape|Backspace|Tab)/;
/** In the same order as `lean` and `full` below. */
const ARROWS = ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'];
/** Ms between a button and the key that comes with it, at most. Either can be first: we only look at the controllers once a frame. */
const NEAR = 45;
/** So long a key waits (ms). Then we have seen what the controllers did. */
const WAIT = 70;
/** What the left stick is called among the buttons. */
const STICK = -1;
/** So many keys in a row that came with a button, and we're sure. If it's the same key every time, it takes more of them. */
const SURE = 4;
const SAME = 10;
/** … and again after this long, if it's still going on (ms). */
const AGAIN = 10 * 60_000;

interface PadLog {
  down: boolean[];
  /** When the stick last leaned up, down, left and right, just a little. */
  lean: number[];
  /** Since when it has been pushed all the way (0 = it isn't, -1 = we have looked at this push). */
  full: number[];
  /** Does a key come with this button, or with the stick? Above 0 = yes. (Nothing here = it hasn't been used yet.) */
  types: Map<number, number>;
  /** The keys that have come with something on this controller, one after another. */
  row: string[];
}

interface Key {
  code: string;
  at: number;
  repeat: boolean;
  /** It has counted for one of the controllers. */
  used: boolean;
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
 * single time. But a host who hurries on (→ → → →) while four people hammer away
 * hits somebody's button every time as well. So we look closer:
 *
 *  - The stick and the cross become the arrow they point at, and a button becomes
 *    something that is no arrow.
 *  - Different buttons become different keys. A host in a hurry uses the same one.
 *    (Unless it's a program that only knows A: then it takes longer to be sure.)
 *  - A button that has been silent many times doesn't type just because a key
 *    came with it once.
 *
 * If something types, the host's keys wait a moment, until we have seen whether a
 * button was pressed as well. On a computer without such a program they hardly
 * ever have to, except while everybody tries their controllers: then we haven't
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
  private keys: Key[] = [];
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
      if (!p) this.pads.set(gp.index, (p = { down: [], lean: ARROWS.map(() => -Infinity), full: [0, 0, 0, 0], types: new Map(), row: [] }));
      const pad = p;
      gp.buttons.forEach((b, i) => {
        const on = b.pressed || b.value > 0.5;
        if (on && !pad.down[i]) this.presses.push({ pad, button: i, from: this.looked, at: now, judged: false });
        pad.down[i] = on;
      });
      const x = gp.axes[0] ?? 0;
      const y = gp.axes[1] ?? 0;
      [-y, y, -x, x].forEach((v, d) => {
        // (a worn stick that leans a little all the time hasn't been pushed)
        if (v > 0.24) pad.lean[d] = now;
        if (v < 0.5) pad.full[d] = 0;
        else if (v > 0.85 && !pad.full[d]) pad.full[d] = now;
        else if (pad.full[d] > 0 && now - pad.full[d] > 90) {
          pad.full[d] = -1;
          this.learn(pad, STICK, this.keys.filter((k) => k.code === ARROWS[d] && now - k.at < 400), this.held.has(ARROWS[d]));
        }
      });
    }
    for (const b of this.presses) {
      if (b.judged || now - b.at < WAIT * 2) continue;
      b.judged = true;
      this.learn(b.pad, b.button, this.keys.filter((k) => together(b, k)));
    }
    this.presses = this.presses.filter((b) => now - b.at < 1000);
    this.keys = this.keys.filter((k) => now - k.at < 1000);
    this.looked = now;
  }

  /** Did a key come with it? (`held`: it's down right now, but somebody else pressed it.) */
  private learn(pad: PadLog, what: number, keys: Key[], held = false): void {
    const own = keys.filter((k) => !k.repeat);
    const typed = held || own.length > 0;
    // (then somebody else was holding the same key, and we can't tell)
    if (!typed && keys.length) return;
    const was = pad.types.get(what) ?? 0;
    // (such a program does it every time: a single press without a key, and it's no typist)
    pad.types.set(what, typed ? Math.min(3, was + 1) : was > 0 ? -1 : Math.max(-2, was - 1));
    if (!typed) {
      if (was > 0) pad.row = [];
      return;
    }
    // (one key counts only once: the host's is close to everybody's button when they all hammer away)
    const key = own.find((k) => !k.used);
    if (!key) return;
    key.used = true;
    if (was >= 0) pad.row.push(key.code);
    const now = performance.now();
    if (!this.sure || now - this.told < AGAIN) return;
    this.told = now;
    this.onFound?.();
  }

  /** There is such a program, no doubt about it. */
  private get sure(): boolean {
    const all = [...this.pads.values()].flatMap((p) => p.row);
    return all.length >= (new Set(all).size > 1 ? SURE : SAME);
  }

  /** It looks as if something types: more than once, on any of the controllers. */
  private get likely(): boolean {
    let n = 0;
    for (const p of this.pads.values()) for (const k of p.types.values()) n += Math.max(0, k);
    return n > 1;
  }

  private key(e: KeyboardEvent): void {
    // (keys from the phone aren't trusted, and neither are those that have waited)
    if (!e.isTrusted || !this.pads.size || !HOST_KEY.test(e.code)) return;
    const key: Key = { code: e.code, at: performance.now(), repeat: e.repeat, used: false };
    this.held.add(e.code);
    this.keys.push(key);
    if (!this.trying && !this.likely) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    if (e.repeat) return;
    const again = new KeyboardEvent('keydown', e);
    const decide = (tries: number) => {
      // (a very long frame: we haven't looked at the controllers since)
      if (this.looked <= key.at && tries) window.setTimeout(() => decide(tries - 1), WAIT);
      else if (!this.fromPad(key)) window.dispatchEvent(again);
    };
    window.setTimeout(() => decide(3), WAIT);
  }

  /** Was it a controller that pressed this key? (Not one that we have seen used without anything being typed.) */
  private fromPad(key: Key): boolean {
    const can = (p: PadLog, what: number) => (p.types.get(what) ?? 1) > 0;
    const d = ARROWS.indexOf(key.code);
    if (d >= 0 && [...this.pads.values()].some((p) => can(p, STICK) && p.lean[d] > key.at - WAIT)) return true;
    return this.presses.some((b) => can(b.pad, b.button) && together(b, key));
  }
}

/** Can this key have come with this button? (The cross is 12 to 15, in the same order as the arrows.) */
const together = (b: Press, key: Key): boolean =>
  (b.button > 11 && b.button < 16 ? key.code === ARROWS[b.button - 12] : !ARROWS.includes(key.code)) && key.at > b.from - NEAR && key.at < b.at + NEAR;
