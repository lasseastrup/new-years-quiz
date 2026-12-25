import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { FARVEL_TEKST as T } from '../../content/farvel.ts';
import type { BurstShape } from '../../engine/fireworks.ts';
import { type Btn, BTN_COLORS, type Slot } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { clamp, el, esc, pick, rand } from '../../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  EVERYBODY'S OWN ROCKETS, for as long as they like: the stick aims, A is a
//  rocket (and a big one if it's held), B is another kind. Every one of them
//  bursts on the beat, so that no matter what the children do, it sounds as if
//  they had rehearsed.
//
//  Nobody has a cross in the sky before they've touched something: then there
//  are never any that belong to nobody.
// ─────────────────────────────────────────────────────────────────────────────

interface Kind {
  icon: string;
  shape: BurstShape;
  colors: string[][];
}
const KINDS: Kind[] = [
  { icon: '🎆', shape: 'peony', colors: [['#ff3b3b', '#ffd23f'], ['#3ddcff', '#ffffff'], ['#ff4dd2', '#a66bff'], ['#4ce0a0', '#ffd23f']] },
  { icon: '❤️', shape: 'heart', colors: [['#ff2f5e'], ['#ff5fa8', '#ff2f5e'], ['#ff2f5e', '#ffd23f']] },
  { icon: '⭐', shape: 'star', colors: [['#ffd23f'], ['#ffd23f', '#ff9f1c'], ['#7df9ff', '#ffffff']] },
  { icon: '🌴', shape: 'palm', colors: [['#ffb347', '#fff2a8'], ['#4ce0a0', '#ffd23f']] },
  { icon: '😀', shape: 'smiley', colors: [['#ffd23f'], ['#7dff8a'], ['#ff8ad0']] },
  { icon: '❄️', shape: 'snowflake', colors: [['#7df9ff'], ['#a6c8ff']] },
  { icon: '🐝', shape: 'bees', colors: [['#ffd23f', '#ffffff'], ['#7dff8a', '#ffd23f']] },
  { icon: '🇩🇰', shape: 'flag', colors: [['#ff3b3b', '#ffffff']] },
  { icon: '🪐', shape: 'saturn', colors: [['#a66bff', '#ffd23f'], ['#ff9f1c', '#7df9ff']] },
  { icon: '🌀', shape: 'spiral', colors: [['#ff4dd2', '#3ddcff', '#ffd23f'], ['#4ce0a0', '#ffffff', '#3ddcff']] },
  { icon: '💥', shape: 'crackle', colors: [['#ffd98a', '#ffffff'], ['#ff7a3b', '#ffd23f']] },
];

/** What is held this long becomes one of the really big ones. */
const FULL = 1.15;
/** So long between two from the same hand, and between two faces from the same. */
const GAP = 0.24;
const FACE_GAP = 4.5;
/** Presses this close to each other count as one. */
const SAME = 0.55;
/** How far away they burst. */
export const FAR = 235;

const BOUNDS = { x0: 70, x1: 1850, y0: 90, y1: 640 };

interface Shooter {
  key: string;
  team: TeamId;
  slot: Slot;
  x: number;
  y: number;
  /** Seconds since they last touched anything. */
  idle: number;
  /** … the stick. */
  still: number;
  kind: number;
  /** How long A has been held (null = it isn't). */
  hold: number | null;
  rung: number;
  last: number;
  face: number;
  t: number;
  el: HTMLElement;
  icon: HTMLElement;
}

export interface Shot {
  team: TeamId;
  slot: Slot;
  /** 0–1: how long it was held. */
  power: number;
  at: THREE.Vector3;
  /** Everybody at the same time. */
  all: boolean;
  /** It was somebody's face. */
  face: boolean;
}

export class Shooters {
  readonly root: HTMLElement;
  /** So long until the first beat that's at least so far away. */
  beat: (atLeast: number) => number = (s) => s;
  onShot: ((s: Shot) => void) | null = null;
  /** Somebody may shoot. */
  on = false;
  /** Whose faces there are to send up (as dots: they must have been drawn once). */
  private readonly faces: Record<TeamId, HTMLCanvasElement[]> = { kids: [], adults: [] };
  private readonly turn: Record<TeamId, number> = { kids: 0, adults: 0 };
  private readonly all = new Map<string, Shooter>();
  private t = 0;
  private lastAll = -99;

  constructor(
    private readonly show: Show,
    parent: HTMLElement,
    /** A point on the screen as a place in the sky. */
    private readonly sky: (x: number, y: number, far: number, out: THREE.Vector3) => THREE.Vector3,
  ) {
    this.root = el('div', 'fv-aims');
    parent.appendChild(this.root);
  }

  face(team: TeamId, pic: HTMLCanvasElement): void {
    this.faces[team].push(pic);
  }

  /** How many there are who've done something lately. */
  get awake(): number {
    let n = 0;
    for (const s of this.all.values()) if (s.idle < 14) n++;
    return n;
  }

  private who(team: TeamId, slot: Slot): Shooter {
    const key = `${team}${slot}`;
    let s = this.all.get(key);
    if (s) return s;
    const node = el('div', 'fv-aim', '<svg viewBox="0 0 120 120"><circle class="a" cx="60" cy="60" r="50"/><circle class="c" cx="60" cy="60" r="50" pathLength="100"/></svg><i></i>');
    node.style.setProperty('--c', CONFIG.teams[team].color);
    this.root.appendChild(node);
    const side = team === 'kids' ? -1 : 1;
    // (they begin with different kinds, or everybody would send up the same)
    const n = this.all.size;
    s = { key, team, slot, x: 960 + side * (300 + slot * 290), y: 300 + slot * 110, idle: 0, still: 0, kind: n % 4, hold: null, rung: 0, last: -9, face: -9, t: rand(0, 9), el: node, icon: node.querySelector('i')! };
    s.icon.textContent = KINDS[s.kind].icon;
    this.all.set(key, s);
    return s;
  }

  press(team: TeamId, slot: Slot, btn: Btn): void {
    if (!this.on) return;
    if (btn === 'UP' || btn === 'DOWN' || btn === 'LEFT' || btn === 'RIGHT') return void (this.who(team, slot).idle = 0);
    const s = this.who(team, slot);
    s.idle = 0;
    if (btn === 'B') {
      s.kind = (s.kind + 1) % KINDS.length;
      s.icon.textContent = KINDS[s.kind].icon;
      s.el.classList.remove('new');
      void s.el.offsetWidth;
      s.el.classList.add('new');
      this.show.audio.play('click', { vol: 0.4, pitch: 0.9 + s.kind * 0.05 });
    } else if (s.hold === null) {
      s.hold = 0;
      s.rung = 0;
    }
  }

  /** Whoever is holding one lets go of it. */
  letGo(): void {
    for (const s of this.all.values()) s.hold = null;
  }

  update(dt: number): void {
    this.t += dt;
    const { input, audio } = this.show;
    if (this.on) for (const team of TEAM_IDS) for (const slot of [0, 1] as const) {
      const m = input.stick(team, slot);
      if (!m.x && !m.y) continue;
      const s = this.who(team, slot);
      s.idle = s.still = 0;
      const k = (s.hold === null ? 1050 : 760) * dt;
      s.x = clamp(s.x + m.x * k, BOUNDS.x0, BOUNDS.x1);
      s.y = clamp(s.y + m.y * k, BOUNDS.y0, BOUNDS.y1);
    }
    for (const s of this.all.values()) {
      s.idle += dt;
      s.still += dt;
      s.t += dt;
      // (somebody who only presses should get to see a bit of the whole sky)
      if (s.still > 2 && this.on) {
        const cx = 960 + (s.team === 'kids' ? -1 : 1) * (300 + s.slot * 250);
        s.x += (cx + Math.sin(s.t * 0.9 + s.slot * 2) * 260 - s.x) * dt * 0.8;
        s.y += (290 + Math.sin(s.t * 1.27 + 1 + s.slot) * 150 - s.y) * dt * 0.8;
      }
      if (s.hold !== null) {
        s.hold += dt;
        const k = Math.min(1, s.hold / FULL);
        // the higher the louder
        const step = Math.floor(k * 6);
        if (step > s.rung) {
          s.rung = step;
          if (step === 6) {
            audio.play('sparkle', { vol: 0.45, pitch: 1.1 });
            input.rumble(s.team, 0.5, 0.8, 120, s.slot);
          } else audio.play('tick', { vol: 0.35, pitch: 0.8 + step * 0.18 });
        }
        if (!this.on) s.hold = null;
        else if (!input.held(s.team, 'A', s.slot) && !this.anything(s)) this.fire(s, k);
      }
      s.el.style.transform = `translate(${s.x.toFixed(1)}px, ${s.y.toFixed(1)}px)`;
      s.el.style.setProperty('--k', s.hold === null ? '0' : Math.min(1, s.hold / FULL).toFixed(3));
      s.el.classList.toggle('full', s.hold !== null && s.hold >= FULL);
      s.el.classList.toggle('away', !this.on || s.idle > 14);
    }
  }

  /** Some hold X or Y instead: that's fine too. */
  private anything(s: Shooter): boolean {
    const { input } = this.show;
    return input.held(s.team, 'X', s.slot) || input.held(s.team, 'Y', s.slot);
  }

  private fire(s: Shooter, k: number): void {
    s.hold = null;
    if (this.t - s.last < GAP) return;
    s.last = this.t;
    s.el.classList.remove('bang');
    void s.el.offsetWidth;
    s.el.classList.add('bang');
    const { show } = this;
    const { fireworks: fw } = show.stage.world;
    const kind = KINDS[s.kind];
    const jx = s.still > 2 ? 0 : rand(-26, 26);
    const at = this.sky(s.x + jx, s.y + rand(-18, 18), FAR + rand(-20, 25), new THREE.Vector3());
    const from = new THREE.Vector3(at.x * 0.5 + rand(-9, 9), 0, -76 - rand(0, 16));
    const flight = this.beat(0.62 + k * 0.45);

    // everybody at once?
    const mates = [...this.all.values()].filter((o) => o.idle < 8);
    if (mates.length > 1 && this.t - this.lastAll > 5 && mates.every((o) => this.t - o.last < SAME)) {
      this.lastAll = this.t;
      const mid = this.sky(960, 330, FAR + 25, new THREE.Vector3());
      for (const [i, o] of mates.entries()) {
        const p = this.sky(o.x, o.y, FAR, new THREE.Vector3());
        fw.comet(new THREE.Vector3(p.x * 0.8, 0, -80), mid, { flight, thick: 2.4, color: CONFIG.teams[o.team].color, loud: i ? 0.2 : 1 });
        show.input.rumble(o.team, 1, 0.8, 340, o.slot);
      }
      fw.launch({ from, to: mid, flight, size: 5.4, shape: 'chrys', colors: ['#ffd98a', '#ff4dd2', '#3ddcff', '#ffffff'], tail: 0, loud: 0.5 });
      fw.later(flight + 0.07, () => fw.burst(mid, { size: 3.4, shape: 'ring', colors: ['#ffffff'], loud: 0.1, flash: 0.4 }));
      this.onShot?.({ team: s.team, slot: s.slot, power: 1, at: mid, all: true, face: false });
      return;
    }

    const faces = this.faces[s.team];
    if (k >= 1 && faces.length && this.t - s.face > FACE_GAP) {
      // somebody from the team, bigger than ever
      s.face = this.t;
      const pic = faces[this.turn[s.team]++ % faces.length];
      fw.launch({ from, to: at, flight, picture: pic, height: 92, hold: 1.7, tail: 2.2 });
      show.input.rumble(s.team, 0.8, 0.8, 260, s.slot);
      this.onShot?.({ team: s.team, slot: s.slot, power: 1, at, all: false, face: true });
      return;
    }
    fw.launch({ from, to: at, flight, shape: kind.shape, colors: pick(kind.colors), size: 1.45 + k * 2.1, tail: 1 + k, loud: 0.62 + 0.35 * k, flash: 0.35 + k * 0.5 });
    show.input.rumble(s.team, 0.25 + 0.5 * k, 0.4, 70 + 130 * k, s.slot);
    this.onShot?.({ team: s.team, slot: s.slot, power: k, at, all: false, face: false });
  }

  /** The words that explain the buttons (one row for each team that is there). */
  help(): string {
    const { input } = this.show;
    // (two who share a controller or a keyboard have a button each)
    const key = (team: TeamId, btn: 'A' | 'B') =>
      [...new Set(([0, 1] as const).map((slot) => input.label(team, btn, slot)))].map((name) => `<em class="btn-dot" style="--c:${BTN_COLORS[btn]}">${esc(name)}</em>`).join('');
    return TEAM_IDS.map((t) => `<div style="--t:${CONFIG.teams[t].color}">${key(t, 'A')}${esc(T.fire)}<small>${esc(T.bigger)}</small>${key(t, 'B')}${esc(T.kind)}</div>`).join('');
  }
}
