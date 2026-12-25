import type { Btn, PadLike } from './input.ts';

/** The browser's "standard" order of the buttons, named as on an Xbox controller: bottom, right, left, top, … */
export const STANDARD: readonly Btn[] = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'SELECT', 'START', 'LS', 'RS', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME'];
/** The same places on a Nintendo controller: there A is on the right and B at the bottom. */
export const NINTENDO: readonly Btn[] = ['B', 'A', 'Y', 'X', ...STANDARD.slice(4)];
/** The right half of a pair of Joy-Cons on its own, held sideways. */
const JOYCON_R: readonly Btn[] = ['A', 'X', 'B', 'Y', ...STANDARD.slice(4)];

const none = -1;
/** What comes after the four round buttons on nearly everything: L1 R1 L2 R2, Select Start, the two sticks. */
const USUAL = [4, 5, 6, 7, 8, 9, 10, 11, none, none, none, none, 12];

/**
 * For each place in the standard order: the button's number on this controller.
 * A number for the one that's called A is enough to tell the common kinds apart.
 */
function orderOf(a: number, n: number, nintendo: boolean): readonly number[] {
  // PlayStation 3, and what imitates it
  if (a === 14) return [14, 13, 15, 12, 10, 11, 8, 9, 0, 3, 1, 2, 4, 6, 7, 5, 16];
  if (a === 0) {
    // made for telephones: there are gaps in the row
    if (n >= 15) return [0, 1, 3, 4, 6, 7, 8, 9, 10, 11, 13, 14, none, none, none, none, 12];
    // no buttons for the triggers
    if (n <= 11) return [0, 1, 2, 3, 4, 5, none, none, 6, 7, 8, 9, none, none, none, none, 10];
    return [0, 1, 2, 3, ...USUAL];
  }
  // the old ones with a USB cable: they count from the top and round with the clock
  if (a === 2 && !nintendo) return [2, 1, 3, 0, ...USUAL];
  if (a === 3) return [3, 2, 0, 1, ...USUAL];
  // left, bottom, right, top: PlayStation 4, Logitech, and most of what is made for a Switch
  return [1, 2, 0, 3, ...USUAL];
}

/** Can this be the button they mean by A? (Not the shoulder buttons, and not the one with the logo.) */
const canBeA = (i: number, n: number): boolean => i < 4 || (i === 14 && n >= 17);

/** The right stick is one of these pairs. (The last one only if there's nothing else: both triggers may share number 2.) */
const STICKS = [[2, 5], [3, 4], [2, 3]] as const;
const crossIsLast = (axes: readonly number[]): boolean => axes.length === 6 || axes.length === 8;

/**
 * A controller the browser doesn't know. Then we get the buttons in whatever
 * order the factory happened to wire them, the cross as one strange axis, and
 * the triggers as sticks that somebody seems to be pushing all the time. This
 * puts it all where the rest of the show expects it.
 *
 * Which button is A? They show us: the first one they press when they have been
 * asked for A (see Input.asking).
 */
export class OddPad implements PadLike {
  readonly index: number;
  readonly id: string;
  readonly connected = true;
  readonly axes = [0, 0, 0, 0];
  readonly buttons = STANDARD.map(() => ({ pressed: false, value: 0 }));
  vibrationActuator: GamepadHapticActuator | null = null;
  /** What the buttons are called, place by place. */
  names: readonly Btn[] = STANDARD;
  /** The number of the button they call A, or null until they have shown us. */
  a: number | null;
  /**
   * Somebody has touched it. Some keyboards and headsets say that they are controllers
   * too, with a stick that's pushed to one side for ever: they must not join a team.
   */
  alive = false;
  private first: { raw: boolean[]; axes: number[] } | null = null;

  private order: readonly number[] = [];
  private count = -1;
  private was: boolean[] | null = null;
  private readonly seen: { stick: boolean; moved: boolean; calm: number }[] = [];
  private at = 0;
  /** We know which one is A, and then they pressed this one instead. */
  private tried = -1;

  constructor(index: number, id: string, a: number | null) {
    this.index = index;
    this.id = id;
    this.a = a;
  }

  /**
   * Once a frame. `asked`: they have been asked to press A. Returns true if they
   * just showed us which one that is. If we know that already (from last time), a
   * child who tries another button first mustn't turn everything round for the
   * whole evening: then it takes the same one twice in a row.
   */
  read(gp: Pick<Gamepad, 'axes' | 'buttons' | 'vibrationActuator'>, asked: boolean, now = performance.now()): boolean {
    const raw = gp.buttons.map((b) => b.pressed || b.value > 0.5);
    let learnt = false;
    // (the first thing we see is the press that woke it up, and that can be any button)
    if (asked && this.was) {
      const i = raw.findIndex((on, k) => on && !this.was![k] && canBeA(k, raw.length));
      if (i >= 0) {
        learnt = i !== this.a && (this.a === null || i === this.tried);
        this.tried = learnt || i === this.a ? -1 : i;
        if (learnt) {
          this.a = i;
          this.count = -1;
        }
      }
    }
    this.was = raw;
    if (!this.alive) this.wake(raw, gp.axes);
    if (this.count !== raw.length) this.sort(raw.length);
    this.vibrationActuator = gp.vibrationActuator ?? null;

    const cross = this.cross(gp.axes);
    this.order.forEach((k, i) => {
      const b = this.buttons[i];
      b.pressed = raw[k] || (i >= 12 && i < 16 && cross[i - 12]);
      b.value = b.pressed ? 1 : 0;
    });
    this.axes[0] = gp.axes[0] ?? 0;
    this.axes[1] = gp.axes[1] ?? 0;
    const [x, y] = this.rightStick(gp.axes, now);
    this.axes[2] = gp.axes[x] ?? 0;
    this.axes[3] = gp.axes[y] ?? 0;
    return learnt;
  }

  /** Has somebody touched it? */
  private wake(raw: boolean[], axes: readonly number[]): void {
    const f = (this.first ??= { raw, axes: [...axes] });
    const moved = axes.filter((v, i) => Math.abs(v - (f.axes[i] ?? 0)) > 0.4);
    const pressed = raw.some((on, i) => on !== f.raw[i]);
    // (all noughts, and then several of them right at the end at once: that's just the first time we hear from it)
    if (!pressed && moved.length > 1 && moved.every((v) => Math.abs(v) >= 1) && f.axes.every((v) => !v)) this.first = { raw, axes: [...axes] };
    else this.alive = pressed || moved.length > 0;
  }

  /** Whatever we end up believing: the button they showed us is called A. */
  private sort(n: number): void {
    this.count = n;
    const id = this.id.toLowerCase();
    if (/joy-con|057e/.test(id)) {
      // half a pair of Joy-Cons (0 is at the bottom when it's held sideways), or a Pro Controller that has got its papers mixed up
      const a = this.a ?? (/\([lr]\)|200[67]/.test(id) ? 0 : 1);
      if (a < 2) {
        this.order = STANDARD.map((_, i) => i);
        this.names = a === 1 ? NINTENDO : /\(r\)|2007/.test(id) ? JOYCON_R : STANDARD;
        return;
      }
    }
    // the makers of controllers for the Switch: on theirs, A is on the right as well
    const nintendo = /switch|nintendo|20d6|0f0d|0e6f/.test(id) && (this.a === null || this.a === 2);
    this.order = orderOf(this.a ?? (nintendo || /0079/.test(id) ? 2 : 1), n, nintendo);
    this.names = nintendo ? NINTENDO : STANDARD;
  }

  /** The cross: up, down, left, right. */
  private cross(axes: readonly number[]): [boolean, boolean, boolean, boolean] {
    if (axes.length > 9) {
      // Windows and Mac: from -1 (up) and round with the clock to 1 (up and to the left), and something else entirely when nobody touches it
      const k = (axes[9] + 1) * 3.5;
      const d = Math.round(k);
      if (Math.abs(k - d) > 0.06 || d < 0 || d > 7) return [false, false, false, false];
      return [d === 7 || d < 2, d > 2 && d < 6, d > 4, d > 0 && d < 4];
    }
    // Linux: the last two, and nothing in between
    const [x, y] = crossIsLast(axes) ? axes.slice(-2) : [0, 0];
    return [y === -1, y === 1, x === -1, x === 1];
  }

  /** Which two numbers are the right stick? The ones that rest in the middle, and that have been moved. */
  private rightStick(axes: readonly number[], now: number): readonly [number, number] {
    const dt = Math.min(100, now - this.at);
    this.at = now;
    const end = axes.length > 9 ? 9 : axes.length - (crossIsLast(axes) ? 2 : 0);
    for (let i = 2; i < end; i++) {
      const v = axes[i];
      // (exactly nothing: we haven't heard from it yet, and it may be a trigger that sits at -1)
      if (!v && !this.seen[i]) continue;
      // a stick rests in the middle when nobody touches it, and a trigger never does
      const s = (this.seen[i] ??= { stick: false, moved: false, calm: 0 });
      s.calm = Math.abs(v) < 0.24 ? s.calm + dt : 0;
      s.stick ||= s.calm > 250;
      s.moved ||= Math.abs(v) > 0.35 && Math.abs(v) <= 1;
    }
    let best: readonly [number, number] = [none, none];
    let most = 0;
    for (const p of STICKS) {
      // (somebody who only pushes it sideways hasn't told us about the other half yet: that's fine)
      if (p.some((i) => i >= end || this.seen[i]?.stick === false) || (p === STICKS[2] && most)) continue;
      const k = p.reduce((n, i) => n + (this.seen[i] ? 10 + Number(this.seen[i].moved) : 0), 0);
      if (k > most) {
        most = k;
        best = p;
      }
    }
    return best;
  }
}
