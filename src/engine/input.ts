import { CONFIG, type TeamId } from '../config.ts';
import { TEAM_IDS } from './state.ts';

export type Btn =
  | 'A' | 'B' | 'X' | 'Y' | 'LB' | 'RB' | 'LT' | 'RT'
  | 'SELECT' | 'START' | 'LS' | 'RS' | 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'HOME';

/** W3C "standard" gamepad mapping order. A/B/X/Y are *positions* (bottom/right/left/top). */
const STANDARD: Btn[] = ['A', 'B', 'X', 'Y', 'LB', 'RB', 'LT', 'RT', 'SELECT', 'START', 'LS', 'RS', 'UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME'];

export type PadKind = 'xbox' | 'playstation' | 'nintendo' | 'generic' | 'keyboard';

export interface PadEvent {
  /** Team the button belongs to (null = unbound controller). */
  team: TeamId | null;
  btn: Btn;
  /** Gamepad index, or -1 for keyboard emulation. */
  pad: number;
}

/**
 * Keyboard stand-ins for the two controllers (handy for testing). No E: that is
 * the host's "end the round" key, and as RB it would buzz in for Børnene.
 */
const KEYBOARD: Record<string, [TeamId, Btn]> = {
  Digit1: ['kids', 'A'], Digit2: ['kids', 'B'], Digit3: ['kids', 'X'], Digit4: ['kids', 'Y'],
  KeyQ: ['kids', 'LB'],
  KeyW: ['kids', 'UP'], KeyA: ['kids', 'LEFT'], KeyS: ['kids', 'DOWN'], KeyD: ['kids', 'RIGHT'],
  Digit7: ['adults', 'A'], Digit8: ['adults', 'B'], Digit9: ['adults', 'X'], Digit0: ['adults', 'Y'],
  KeyU: ['adults', 'LB'], KeyO: ['adults', 'RB'],
  KeyI: ['adults', 'UP'], KeyJ: ['adults', 'LEFT'], KeyK: ['adults', 'DOWN'], KeyL: ['adults', 'RIGHT'],
};
const KEY_LABEL: Record<TeamId, Partial<Record<Btn, string>>> = {
  kids: { A: '1', B: '2', X: '3', Y: '4', LB: 'Q' },
  adults: { A: '7', B: '8', X: '9', Y: '0', LB: 'U' },
};

const LABELS: Record<Exclude<PadKind, 'keyboard'>, Partial<Record<Btn, string>>> = {
  xbox: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB' },
  generic: { A: 'A', B: 'B', X: 'X', Y: 'Y', LB: 'LB', RB: 'RB' },
  playstation: { A: '✕', B: '○', X: '□', Y: '△', LB: 'L1', RB: 'R1' },
  // Nintendo layout: bottom = B, right = A, left = Y, top = X
  nintendo: { A: 'B', B: 'A', X: 'Y', Y: 'X', LB: 'L', RB: 'R' },
};

/** Quiz colours by button *position* (bottom/right/left/top). */
export const BTN_COLORS: Partial<Record<Btn, string>> = {
  A: '#2fd15a',
  B: '#ff4b4b',
  X: '#2f9bff',
  Y: '#ffc928',
};

function kindFromId(id: string): PadKind {
  const s = id.toLowerCase();
  if (/054c|playstation|dualshock|dualsense|wireless controller/.test(s)) return 'playstation';
  if (/057e|nintendo|switch|pro controller|joy-con/.test(s)) return 'nintendo';
  if (/045e|xbox|xinput/.test(s)) return 'xbox';
  return 'generic';
}

const DEADZONE = 0.28;

export class Input {
  /** Which gamepad index each team uses (null = keyboard only). */
  binding: Record<TeamId, number | null> = { kids: null, adults: null };
  /** When true, unbound controllers are given to the first team without one. */
  autoBind = true;

  private prevButtons = new Map<number, boolean[]>();
  private listeners = new Set<(e: PadEvent) => void>();
  private kbHeld = new Set<string>();
  private pads: (Gamepad | null)[] = [];

  constructor() {
    window.addEventListener('keydown', (e) => {
      const m = KEYBOARD[e.code];
      if (!m || e.ctrlKey || e.metaKey || e.altKey || document.body.dataset.panel || document.body.dataset.boot) return;
      if (e.repeat) {
        e.preventDefault();
        return;
      }
      this.kbHeld.add(e.code);
      this.emit({ team: m[0], btn: m[1], pad: -1 });
      e.preventDefault();
    });
    window.addEventListener('keyup', (e) => this.kbHeld.delete(e.code));
    window.addEventListener('blur', () => this.kbHeld.clear());
    window.addEventListener('gamepadconnected', (e) => {
      console.info(`🎮 Controller ${e.gamepad.index} tilsluttet: ${e.gamepad.id}`);
    });
    window.addEventListener('gamepaddisconnected', (e) => {
      console.info(`🎮 Controller ${e.gamepad.index} afbrudt`);
      for (const t of TEAM_IDS) if (this.binding[t] === e.gamepad.index) this.binding[t] = null;
      this.prevButtons.delete(e.gamepad.index);
    });
    this.restoreBinding();
  }

  /** Subscribe to button presses. Returns an unsubscribe function. */
  on(fn: (e: PadEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  private emit(e: PadEvent) {
    for (const fn of [...this.listeners]) fn(e);
  }

  teamOfPad(pad: number): TeamId | null {
    for (const t of TEAM_IDS) if (this.binding[t] === pad) return t;
    return null;
  }

  bind(pad: number, team: TeamId): void {
    for (const t of TEAM_IDS) if (this.binding[t] === pad) this.binding[t] = null;
    this.binding[team] = pad;
    try {
      localStorage.setItem('nytaarsquiz-pads', JSON.stringify(this.binding));
    } catch {
      /* ignore */
    }
  }

  private restoreBinding() {
    try {
      const raw = localStorage.getItem('nytaarsquiz-pads');
      if (raw) this.binding = { ...this.binding, ...(JSON.parse(raw) as Record<TeamId, number | null>) };
    } catch {
      /* ignore */
    }
  }

  /** Call once per frame. Detects button presses on all controllers. */
  poll(): void {
    this.pads = navigator.getGamepads ? Array.from(navigator.getGamepads()) : [];
    for (const gp of this.pads) {
      if (!gp || !gp.connected) continue;
      const prev = this.prevButtons.get(gp.index) ?? [];
      const now = gp.buttons.map((b) => b.pressed || b.value > 0.5);
      for (let i = 0; i < now.length && i < STANDARD.length; i++) {
        if (now[i] && !prev[i]) {
          let team = this.teamOfPad(gp.index);
          if (team === null && this.autoBind) {
            const free = TEAM_IDS.find((t) => this.binding[t] === null || !this.pads[this.binding[t]!]);
            if (free) {
              this.bind(gp.index, free);
              team = free;
            }
          }
          this.emit({ team, btn: STANDARD[i], pad: gp.index });
        }
      }
      // Treat the left stick as a d-pad for menu navigation (edge-triggered).
      const ax = gp.axes[0] ?? 0;
      const ay = gp.axes[1] ?? 0;
      const dirs: [Btn, boolean][] = [
        ['LEFT', ax < -0.6], ['RIGHT', ax > 0.6], ['UP', ay < -0.6], ['DOWN', ay > 0.6],
      ];
      dirs.forEach(([btn, on], k) => {
        const idx = 100 + k;
        if (on && !prev[idx]) this.emit({ team: this.teamOfPad(gp.index), btn, pad: gp.index });
        now[idx] = on;
      });
      this.prevButtons.set(gp.index, now);
    }
  }

  private padOf(team: TeamId): Gamepad | null {
    const i = this.binding[team];
    if (i === null) return null;
    const gp = this.pads[i];
    return gp && gp.connected ? gp : null;
  }

  hasPad(team: TeamId): boolean {
    return this.padOf(team) !== null;
  }

  connectedCount(): number {
    return this.pads.filter((p) => p && p.connected).length;
  }

  /** Analog direction for a team, combining stick, d-pad and keyboard. */
  stick(team: TeamId): { x: number; y: number } {
    let x = 0;
    let y = 0;
    const gp = this.padOf(team);
    if (gp) {
      const ax = gp.axes[0] ?? 0;
      const ay = gp.axes[1] ?? 0;
      if (Math.hypot(ax, ay) > DEADZONE) {
        x = ax;
        y = ay;
      }
      if (gp.buttons[14]?.pressed) x = -1;
      if (gp.buttons[15]?.pressed) x = 1;
      if (gp.buttons[12]?.pressed) y = -1;
      if (gp.buttons[13]?.pressed) y = 1;
    }
    if (this.held(team, 'LEFT', true)) x = -1;
    if (this.held(team, 'RIGHT', true)) x = 1;
    if (this.held(team, 'UP', true)) y = -1;
    if (this.held(team, 'DOWN', true)) y = 1;
    return { x, y };
  }

  /** The right stick (gamepads only), e.g. for turning in Skattejagt. */
  stick2(team: TeamId): { x: number; y: number } {
    const gp = this.padOf(team);
    if (!gp) return { x: 0, y: 0 };
    const x = gp.axes[2] ?? 0;
    const y = gp.axes[3] ?? 0;
    return Math.hypot(x, y) > DEADZONE ? { x, y } : { x: 0, y: 0 };
  }

  /** Is a button currently held down? */
  held(team: TeamId, btn: Btn, keyboardOnly = false): boolean {
    for (const [code, [t, b]] of Object.entries(KEYBOARD)) {
      if (t === team && b === btn && this.kbHeld.has(code)) return true;
    }
    if (keyboardOnly) return false;
    const gp = this.padOf(team);
    const i = STANDARD.indexOf(btn);
    return !!gp && i >= 0 && !!gp.buttons[i]?.pressed;
  }

  kind(team: TeamId): PadKind {
    if (CONFIG.controllerLabels !== 'auto') return CONFIG.controllerLabels;
    const gp = this.padOf(team);
    return gp ? kindFromId(gp.id) : 'keyboard';
  }

  /** What to print on screen for a button, e.g. "A", "✕" or the keyboard key. */
  label(team: TeamId, btn: Btn): string {
    const k = this.kind(team);
    if (k === 'keyboard') return KEY_LABEL[team][btn] ?? btn;
    return LABELS[k][btn] ?? btn;
  }

  rumble(team: TeamId, strong = 0.7, weak = 0.7, ms = 220): void {
    const gp = this.padOf(team);
    const act = gp?.vibrationActuator;
    if (!act || typeof act.playEffect !== 'function') return;
    act
      .playEffect('dual-rumble', { duration: ms, strongMagnitude: strong, weakMagnitude: weak, startDelay: 0 })
      .catch(() => {});
  }
}
