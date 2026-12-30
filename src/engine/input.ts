import { CONFIG, type TeamId } from '../config.ts';
import { NINTENDO, OddPad, STANDARD } from './oddpad.ts';
import { TEAM_IDS } from './state.ts';
import { Typist } from './typist.ts';

export type Btn =
  | 'A' | 'B' | 'X' | 'Y' | 'LB' | 'RB' | 'LT' | 'RT'
  | 'SELECT' | 'START' | 'LS' | 'RS' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'HOME';

export type PadKind = 'xbox' | 'playstation' | 'nintendo' | 'generic' | 'phone' | 'keyboard';

/** First or second player on a team. */
export type Slot = 0 | 1;
export const SLOTS: readonly Slot[] = [0, 1];

export interface PadEvent {
  /** Team the button belongs to (null = unbound controller). */
  team: TeamId | null;
  /** Which of the team's players pressed it (always 0 while each team plays with one). */
  slot: Slot;
  /** What the button is called: Kurt says "press A", and then it had better be the one with an A on it. */
  btn: Btn;
  /** Where it sits, named after an Xbox controller (A = at the bottom). Only a Nintendo controller is any different. */
  spot?: Btn;
  /** Gamepad index (100+ = a phone), or -1 for keyboard emulation. */
  pad: number;
}

/** What the show needs from a controller: real gamepads have it, phones imitate it. */
export interface PadLike {
  readonly index: number;
  readonly id: string;
  /** 'standard', or '' when the browser has no idea what this is. */
  readonly mapping?: string;
  readonly connected: boolean;
  readonly axes: readonly number[];
  readonly buttons: readonly { readonly pressed: boolean; readonly value: number }[];
  readonly vibrationActuator?: GamepadHapticActuator | null;
  /** Phones only. */
  buzz?(ms: number): void;
}

/**
 * Keyboard stand-ins for the controllers (handy for testing). Not on E, R, F, T,
 * G, H, B, M, P, S: those are the host's keys.
 */
const KEYBOARD: Record<string, [TeamId, Slot, Btn]> = {
  Digit1: ['kids', 0, 'A'], Digit2: ['kids', 0, 'B'], Digit3: ['kids', 0, 'X'], Digit4: ['kids', 0, 'Y'],
  KeyQ: ['kids', 0, 'LB'],
  KeyW: ['kids', 0, 'UP'], KeyA: ['kids', 0, 'LEFT'], KeyS: ['kids', 0, 'DOWN'], KeyD: ['kids', 0, 'RIGHT'],
  Digit5: ['kids', 1, 'A'], Digit6: ['kids', 1, 'B'],
  KeyZ: ['kids', 1, 'LEFT'], KeyX: ['kids', 1, 'RIGHT'], KeyC: ['kids', 1, 'DOWN'], KeyV: ['kids', 1, 'UP'],
  Digit7: ['adults', 0, 'A'], Digit8: ['adults', 0, 'B'], Digit9: ['adults', 0, 'X'], Digit0: ['adults', 0, 'Y'],
  KeyU: ['adults', 0, 'LB'], KeyO: ['adults', 0, 'RB'],
  KeyI: ['adults', 0, 'UP'], KeyJ: ['adults', 0, 'LEFT'], KeyK: ['adults', 0, 'DOWN'], KeyL: ['adults', 0, 'RIGHT'],
  Numpad0: ['adults', 1, 'A'], NumpadDecimal: ['adults', 1, 'B'],
  Numpad8: ['adults', 1, 'UP'], Numpad4: ['adults', 1, 'LEFT'], Numpad5: ['adults', 1, 'DOWN'], Numpad6: ['adults', 1, 'RIGHT'],
};
const KEY_LABEL: Record<TeamId, [Partial<Record<Btn, string>>, Partial<Record<Btn, string>>]> = {
  kids: [{ A: '1', B: '2', X: '3', Y: '4', LB: 'Q' }, { A: '5', B: '6' }],
  adults: [{ A: '7', B: '8', X: '9', Y: '0', LB: 'U' }, { A: 'Num 0', B: 'Num ,' }],
};

const LABELS: Record<Exclude<PadKind, 'keyboard'>, Partial<Record<Btn, string>>> = {
  xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB' },
  generic: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB' },
  phone: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'L', RB: 'R' },
  playstation: { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1' },
  nintendo: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'L', RB: 'R' },
};

/** The buttons' colours all through the show. */
export const BTN_COLORS: Partial<Record<Btn, string>> = {
  A: '#2fd15a',
  B: '#ff4b4b',
  X: '#2f9bff',
  Y: '#ffc928',
};

function kindFromId(id: string): PadKind {
  const s = id.toLowerCase();
  if (s.startsWith('telefon')) return 'phone';
  if (/054c|playstation|dualshock|dualsense/.test(s)) return 'playstation';
  // (on a Mac it says "Xbox Wireless Controller")
  if (/045e|x-?box|xinput/.test(s)) return 'xbox';
  if (/057e|nintendo|switch|pro controller|joy-con/.test(s)) return 'nintendo';
  // that's all a PlayStation 4 controller has to say for itself
  if (/wireless controller/.test(s)) return 'playstation';
  return 'generic';
}

const DEADZONE = 0.24;
const SAVE_KEY = 'nytaarsquiz-pads2';
/** Which button is A on the controllers the browser doesn't know, by model. */
const LEARNT_KEY = 'nytaarsquiz-pads-a';

/**
 * Two players sharing one controller, each holding their own half: the left
 * player steers with the left stick (or the d-pad) and acts with LB/LT, the
 * right player steers with the right stick and acts with A, RB or RT.
 */
const LEFT_HALF: Partial<Record<Btn, Btn>> = { LB: 'A', LT: 'A', LS: 'B', SELECT: 'B', UP: 'UP', DOWN: 'DOWN', LEFT: 'LEFT', RIGHT: 'RIGHT' };
const RIGHT_HALF: Partial<Record<Btn, Btn>> = { A: 'A', RB: 'A', RT: 'A', B: 'B', RS: 'B', X: 'X', Y: 'Y', START: 'B' };

const none = { x: 0, y: 0 };
type Vec = { x: number; y: number };

/** What has happened to a controller in the middle of something. */
export type PadNews = 'lost' | 'back' | 'share';
/** Ms a player has to wake up a controller that dropped out, before the two on the team have to share the other one. */
const PATIENCE = 15000;

export class Input {
  /** Which gamepads each team uses, at most two. */
  binding: Record<TeamId, number[]> = { kids: [], adults: [] };
  /**
   * How many play on each team right now (the games set it). With one player,
   * all the team's controllers steer that player. With two, each has their own –
   * or half of one, if the team only has one.
   */
  get perTeam(): 1 | 2 {
    return this._perTeam;
  }
  set perTeam(n: 1 | 2) {
    // (something new begins, and those who have a controller now share what there is)
    if (n !== this._perTeam) this.gone.clear();
    this._perTeam = n;
  }
  private _perTeam: 1 | 2 = 1;
  /**
   * Controllers that dropped out while two were playing on the team, and when.
   * For a while their player keeps the place: otherwise the partner's stick
   * would suddenly steer the other figure, in the middle of a game.
   */
  private readonly gone = new Map<number, number>();
  /** A controller has dropped out or come back, or the two on a team have to share from now on. */
  onNews: ((team: TeamId, slot: Slot, news: PadNews) => void) | null = null;
  /** When true, unbound controllers go to the team with the fewest. */
  autoBind = true;
  /**
   * Controllers have come or gone since everybody last said "that's me". Those that
   * have been asleep during dinner get new numbers when they wake up, in any
   * order, so they may be on the wrong team now (see VersusCard.move).
   */
  shaken = false;

  private prevButtons = new Map<number, boolean[]>();
  private listeners = new Set<(e: PadEvent) => void>();
  private kbHeld = new Set<string>();
  private typedAt = -Infinity;
  /** Somebody plays on the keyboard (then D is a way to go, not the host saving the poster). */
  get typing(): boolean {
    return performance.now() - this.typedAt < 20000;
  }
  private pads = new Map<number, PadLike>();
  /** Phones used as controllers (see remote.ts), by index 100 and up. */
  readonly phones = new Map<number, PadLike>();
  /** Controllers the browser doesn't know, translated. */
  private readonly odd = new Map<number, OddPad>();
  /**
   * Everybody has been asked to press A, so a controller the browser doesn't
   * know can show us which button that is. Says for which ones the next press
   * is the answer.
   */
  asking: ((pad: number) => boolean) | null = null;
  /** Looks out for programs that press the host's keys when somebody uses a controller. (Before all others who listen to the keyboard.) */
  readonly typist = new Typist();

  constructor() {
    window.addEventListener('keydown', (e) => {
      const m = KEYBOARD[e.code];
      if (!m || e.ctrlKey || e.metaKey || e.altKey || document.body.dataset.panel || document.body.dataset.boot) return;
      // the second players' keys are only taken while there are second players
      if (m[1] === 1 && this.perTeam === 1) return;
      if (e.repeat) {
        e.preventDefault();
        return;
      }
      this.kbHeld.add(e.code);
      if (e.code !== 'KeyD') this.typedAt = performance.now();
      this.emit({ team: m[0], slot: m[1], btn: m[2], pad: -1 });
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.kbHeld.delete(e.code));
    window.addEventListener('blur', () => this.kbHeld.clear());
    window.addEventListener('gamepadconnected', (e) => {
      console.info(`🎮 Controller ${e.gamepad.index} tilsluttet: ${e.gamepad.id}`);
      // (one the browser doesn't know: only if it's a controller for sure)
      if (e.gamepad.mapping !== '' || this.odd.get(e.gamepad.index)?.alive) this.shaken = true;
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      // it keeps its place on the team: a controller that fell asleep comes back with the same number
      console.info(`🎮 Controller ${e.gamepad.index} afbrudt`);
      this.prevButtons.delete(e.gamepad.index);
    });
    this.restoreBinding();
  }

  /** Subscribe to button presses. Returns an unsubscribe function. */
  on(fn: (e: PadEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** Send a button press to the show (the phones and the test robots use it too). */
  emit(e: PadEvent): void {
    for (const fn of [...this.listeners]) fn(e);
  }

  // ── who has which controller ──

  teamOfPad(pad: number): TeamId | null {
    for (const t of TEAM_IDS) if (this.binding[t].includes(pad)) return t;
    return null;
  }

  /** Give a controller to a team (null = to nobody). A team that already has two gives up its first. */
  bind(pad: number, team: TeamId | null): void {
    for (const t of TEAM_IDS) this.binding[t] = this.binding[t].filter((p) => p !== pad);
    if (team) {
      const lost = this.binding[team].findIndex((p) => this.gone.has(p));
      const list = this.binding[team].filter((p, i) => this.pads.has(p) || i === lost);
      if (lost >= 0) {
        // (somebody has fetched another one: it takes the place of the one that dropped out)
        const old = this.binding[team][lost];
        list[list.indexOf(old)] = pad;
        this.gone.delete(old);
      } else {
        if (list.length >= 2) list.shift();
        list.push(pad);
      }
      this.binding[team] = list;
      if (lost >= 0) this.onNews?.(team, list.indexOf(pad) === 1 ? 1 : 0, 'back');
    }
    try {
      localStorage.setItem(SAVE_KEY, JSON.stringify(this.binding));
    } catch {
      /* ignore */
    }
  }

  /** The same, but a team that loses its only controller gets one back: then the two have swapped. */
  move(pad: number, to: TeamId): void {
    const from = this.teamOfPad(pad);
    const back = this.padsOf(to)[0]?.index;
    this.bind(pad, to);
    if (from && from !== to && !this.hasPad(from) && back !== undefined) this.bind(back, from);
  }

  /** Which side a stick or the d-pad on this very controller is pushed to (-1 = left, 1 = right). */
  pushed(pad: number): -1 | 0 | 1 {
    const gp = this.pads.get(pad);
    if (!gp) return 0;
    const x = [gp.axes[0] ?? 0, gp.axes[2] ?? 0, this.dpad(gp).x].reduce((a, b) => (Math.abs(b) > Math.abs(a) ? b : a));
    return x < -0.6 ? -1 : x > 0.6 ? 1 : 0;
  }

  /** Let a team's two players swap controllers. */
  swap(team: TeamId): void {
    this.binding[team].reverse();
  }

  private restoreBinding(): void {
    try {
      const raw = localStorage.getItem(SAVE_KEY);
      if (!raw) return;
      const b = JSON.parse(raw) as Record<TeamId, number[]>;
      for (const t of TEAM_IDS) if (Array.isArray(b[t])) this.binding[t] = b[t].filter((n) => typeof n === 'number').slice(0, 2);
    } catch {
      /* ignore */
    }
  }

  /** All connected controllers, bound or not. */
  connected(): PadLike[] {
    return [...this.pads.values()];
  }
  connectedCount(): number {
    return this.pads.size;
  }

  /** The team's connected controllers. */
  padsOf(team: TeamId): PadLike[] {
    return this.binding[team].map((i) => this.pads.get(i)).filter((p): p is PadLike => !!p);
  }
  hasPad(team: TeamId): boolean {
    return this.padsOf(team).length > 0;
  }
  /** Whose is whose: the team's connected controllers, and the one that dropped out a moment ago. */
  private places(team: TeamId): number[] {
    return this.binding[team].filter((i) => this.pads.has(i) || this.gone.has(i));
  }
  /** Two players, one controller: they hold half each. */
  shared(team: TeamId): boolean {
    return this.perTeam === 2 && this.places(team).length === 1 && this.hasPad(team);
  }

  // ── reading ──

  /** Call once per frame. Detects button presses on all controllers. */
  poll(): void {
    const before = new Set(this.pads.keys());
    this.pads.clear();
    for (const gp of navigator.getGamepads ? navigator.getGamepads() : []) {
      if (!gp?.connected) continue;
      const pad = gp.mapping === '' ? this.translate(gp) : gp;
      if (pad) this.pads.set(gp.index, pad);
    }
    for (const [i, p] of this.phones) if (p.connected) this.pads.set(i, p);
    this.typist.trying = !!this.asking;
    this.typist.watch(this.pads.values());
    if (this.perTeam === 2) this.watch(before);
    for (const gp of this.pads.values()) {
      const prev = this.prevButtons.get(gp.index) ?? [];
      const now: boolean[] = [];
      for (let i = 0; i < gp.buttons.length; i++) now[i] = gp.buttons[i].pressed || gp.buttons[i].value > 0.5;
      this.prevButtons.set(gp.index, now);
      const names = this.namesOf(gp);
      for (let i = 0; i < now.length && i < STANDARD.length; i++) if (now[i] && !prev[i]) this.press(gp, names[i], false, STANDARD[i]);
      // The sticks also work as d-pads for menus (edge-triggered).
      for (const k of [0, 1]) {
        const ax = gp.axes[k * 2] ?? 0;
        const ay = gp.axes[k * 2 + 1] ?? 0;
        const dirs: [Btn, boolean][] = [
          ['LEFT', ax < -0.6 && Math.abs(ax) >= Math.abs(ay)],
          ['RIGHT', ax > 0.6 && Math.abs(ax) >= Math.abs(ay)],
          ['UP', ay < -0.6 && Math.abs(ay) > Math.abs(ax)],
          ['DOWN', ay > 0.6 && Math.abs(ay) > Math.abs(ax)],
        ];
        dirs.forEach(([btn, on], j) => {
          const idx = 100 + k * 10 + j;
          if (on && !prev[idx]) this.press(gp, btn, k === 1);
          now[idx] = on;
        });
      }
    }
  }

  /** Null: nobody has touched it yet, and perhaps it's no controller at all. */
  private translate(gp: Gamepad): OddPad | null {
    let o = this.odd.get(gp.index);
    if (!o || o.id !== gp.id) {
      o = new OddPad(gp.index, gp.id, this.learnt()[gp.id] ?? null);
      this.odd.set(gp.index, o);
    }
    const was = o.alive;
    if (o.read(gp, this.asking?.(gp.index) ?? false))
      try {
        localStorage.setItem(LEARNT_KEY, JSON.stringify({ ...this.learnt(), [gp.id]: o.a }));
      } catch {
        /* ignore */
      }
    if (o.alive && !was) this.shaken = true;
    // (one that has been on a team before is real enough, also when the page has just been reloaded)
    return o.alive || this.teamOfPad(gp.index) ? o : null;
  }
  private learnt(): Record<string, number> {
    try {
      return (JSON.parse(localStorage.getItem(LEARNT_KEY) ?? '{}') as Record<string, number> | null) ?? {};
    } catch {
      return {};
    }
  }
  /** Do we know which button is A on this controller? */
  knows(pad: number): boolean {
    return this.odd.get(pad)?.a !== null;
  }
  /** Something isn't right: next time they are asked, they may show us once more which button is A. */
  forget(): void {
    for (const o of this.odd.values()) o.a = null;
  }

  /** Nobody is in the middle of anything: those who have a controller now share what there is, at once. */
  settle(): void {
    this.gone.clear();
  }

  /** Two on each team, and a battery runs flat. */
  private watch(before: ReadonlySet<number>): void {
    const now = performance.now();
    for (const t of TEAM_IDS)
      for (const i of [...this.binding[t]]) {
        if (before.has(i) && !this.pads.has(i)) {
          this.gone.set(i, now);
          this.onNews?.(t, this.places(t).indexOf(i) === 1 ? 1 : 0, 'lost');
        } else if (!before.has(i) && this.pads.has(i)) {
          this.gone.delete(i);
          this.onNews?.(t, this.places(t).indexOf(i) === 1 ? 1 : 0, 'back');
        } else if (now - (this.gone.get(i) ?? now) > PATIENCE && this.hasPad(t)) {
          const slot = this.places(t).indexOf(i) === 1 ? 1 : 0;
          this.gone.delete(i);
          this.onNews?.(t, slot, 'share');
        }
      }
  }

  private press(gp: PadLike, btn: Btn, rightStick: boolean, spot = btn): void {
    let team = this.teamOfPad(gp.index);
    if (team === null && this.autoBind) {
      const kids = this.padsOf('kids').length;
      const adults = this.padsOf('adults').length;
      if (Math.min(kids, adults) < 2) {
        team = kids <= adults ? 'kids' : 'adults';
        this.bind(gp.index, team);
      }
    }
    if (team === null) {
      if (!rightStick) this.emit({ team, slot: 0, btn, spot, pad: gp.index });
      return;
    }
    if (this.shared(team)) {
      if (rightStick) this.emit({ team, slot: 1, btn, pad: gp.index });
      else if (LEFT_HALF[btn]) this.emit({ team, slot: 0, btn: LEFT_HALF[btn], pad: gp.index });
      else if (RIGHT_HALF[btn]) this.emit({ team, slot: 1, btn: RIGHT_HALF[btn], spot: RIGHT_HALF[spot], pad: gp.index });
      return;
    }
    // the right stick is no d-pad when you have the controller to yourself
    if (rightStick) return;
    const slot: Slot = this.perTeam === 2 && this.places(team).indexOf(gp.index) === 1 ? 1 : 0;
    this.emit({ team, slot, btn, spot, pad: gp.index });
  }

  /** The controllers that steer a player, and which half of them. */
  private source(team: TeamId, slot: Slot): { pads: PadLike[]; half: 'all' | 'left' | 'right' } {
    const pads = this.padsOf(team);
    if (this.perTeam === 1) return { pads: slot === 0 ? pads : [], half: 'all' };
    if (this.shared(team)) return { pads, half: slot === 0 ? 'left' : 'right' };
    const own = this.pads.get(this.places(team)[slot]);
    return { pads: own ? [own] : [], half: 'all' };
  }

  private axis(gp: PadLike, k: 0 | 1): Vec {
    const x = gp.axes[k * 2] ?? 0;
    const y = gp.axes[k * 2 + 1] ?? 0;
    const m = Math.hypot(x, y);
    if (m < DEADZONE) return none;
    // from the edge of the dead zone and up, so small movements are possible
    const s = Math.min(1, (m - DEADZONE) / (0.95 - DEADZONE)) / m;
    return { x: x * s, y: y * s };
  }

  private dpad(gp: PadLike): Vec {
    const b = gp.buttons;
    return { x: (b[15]?.pressed ? 1 : 0) - (b[14]?.pressed ? 1 : 0), y: (b[13]?.pressed ? 1 : 0) - (b[12]?.pressed ? 1 : 0) };
  }

  /** Analog direction for a player, combining stick, d-pad and keyboard. */
  stick(team: TeamId, slot: Slot = 0): Vec {
    let best: Vec = none;
    let size = 0;
    const take = (v: Vec) => {
      const m = Math.hypot(v.x, v.y);
      if (m > size) {
        best = v;
        size = m;
      }
    };
    const { pads, half } = this.source(team, slot);
    for (const gp of pads) {
      take(this.axis(gp, half === 'right' ? 1 : 0));
      if (half !== 'right') take(this.dpad(gp));
    }
    take(this.arrows(team, slot));
    return best;
  }
  private arrows(team: TeamId, slot: Slot): Vec {
    return {
      x: (this.key(team, slot, 'RIGHT') ? 1 : 0) - (this.key(team, slot, 'LEFT') ? 1 : 0),
      y: (this.key(team, slot, 'DOWN') ? 1 : 0) - (this.key(team, slot, 'UP') ? 1 : 0),
    };
  }

  /**
   * Each controller of a team that plays with one, by itself (−1 = the keyboard):
   * for when it matters who is steering.
   */
  sticks(team: TeamId): { pad: number; stick: Vec }[] {
    const size = (v: Vec) => Math.hypot(v.x, v.y);
    const pads = this.padsOf(team).map((gp) => {
      const [a, d] = [this.axis(gp, 0), this.dpad(gp)];
      return { pad: gp.index, stick: size(d) > size(a) ? d : a };
    });
    return [...pads, { pad: -1, stick: this.arrows(team, 0) }];
  }

  /** The right stick (whole controllers only), e.g. for turning in Skattejagt. */
  stick2(team: TeamId, slot: Slot = 0): Vec {
    const { pads, half } = this.source(team, slot);
    if (half !== 'all') return none;
    for (const gp of pads) {
      const v = this.axis(gp, 1);
      if (v.x || v.y) return v;
    }
    return none;
  }

  private key(team: TeamId, slot: Slot, btn: Btn): boolean {
    for (const code of this.kbHeld) {
      const m = KEYBOARD[code];
      if (m && m[0] === team && m[1] === slot && m[2] === btn) return true;
    }
    return false;
  }

  /** Is a button currently held down? (`bySpot`: the one that sits there, whatever it's called.) */
  held(team: TeamId, btn: Btn, slot: Slot = 0, bySpot = false): boolean {
    if (this.key(team, slot, btn)) return true;
    const { pads, half } = this.source(team, slot);
    const map = half === 'left' ? LEFT_HALF : half === 'right' ? RIGHT_HALF : null;
    for (const gp of pads) {
      const names = bySpot ? STANDARD : this.namesOf(gp);
      for (let i = 0; i < names.length; i++) {
        const b = map ? map[names[i]] : names[i];
        if (b === btn && gp.buttons[i]?.pressed) return true;
      }
    }
    return false;
  }

  kind(team: TeamId, slot: Slot = 0): PadKind {
    const gp = this.source(team, slot).pads[0];
    return gp ? this.kindOf(gp) : 'keyboard';
  }
  kindOf(gp: PadLike): PadKind {
    if (CONFIG.controllerLabels !== 'auto' && gp.index < 100) return CONFIG.controllerLabels;
    return kindFromId(gp.id);
  }
  /** What its buttons are called, place by place. */
  private namesOf(gp: PadLike): readonly Btn[] {
    if (gp instanceof OddPad) return gp.names;
    return this.kindOf(gp) === 'nintendo' ? NINTENDO : STANDARD;
  }

  /**
   * A text on the screen that says A or B. When everybody has a PlayStation
   * controller, those buttons have other names. (Kurt still says A. He has
   * explained what he means, in "Mød holdene".)
   */
  words(text: string): string {
    const all = [...this.pads.values()];
    if (!all.length || !all.every((gp) => this.kindOf(gp) === 'playstation')) return text;
    return text.replace(/\b[AB]\b/g, (b) => LABELS.playstation[b as Btn]!);
  }

  /** Is there a PlayStation controller, with crosses and circles instead of letters? */
  get crosses(): boolean {
    return [...this.pads.values()].some((gp) => this.kindOf(gp) === 'playstation');
  }

  /** What to print on screen for a button, e.g. "A", "✕" or the keyboard key. (`bySpot`: for the one that sits there.) */
  label(team: TeamId, btn: Btn, slot: Slot = 0, bySpot = false): string {
    const k = this.kind(team, slot);
    if (k === 'keyboard') return KEY_LABEL[team][slot][btn] ?? btn;
    if (bySpot) btn = this.namesOf(this.source(team, slot).pads[0])[STANDARD.indexOf(btn)];
    // the left player of a shared controller acts with the shoulder button, and by pressing the stick itself
    if (this.shared(team) && slot === 0 && btn === 'A') return LABELS[k].LB ?? 'LB';
    if (this.shared(team) && slot === 0 && btn === 'B') return 'pind-klik';
    return LABELS[k][btn] ?? btn;
  }

  /** Shake a player's controller (or all the team's, without a slot). */
  rumble(team: TeamId, strong = 0.7, weak = 0.7, ms = 220, slot?: Slot): void {
    const pads = slot === undefined ? this.padsOf(team) : this.source(team, slot).pads;
    for (const gp of pads) {
      gp.buzz?.(ms);
      const act = gp.vibrationActuator;
      if (!act || typeof act.playEffect !== 'function') continue;
      act
        .playEffect('dual-rumble', { duration: ms, strongMagnitude: Math.min(1, strong), weakMagnitude: Math.min(1, weak), startDelay: 0 })
        .catch(() => {});
    }
  }
}
