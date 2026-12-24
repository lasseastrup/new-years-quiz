import { KEDE_TEKST as T } from '../../content/spil/kede.ts';
import { BTN_COLORS } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import type { Member } from '../../engine/state.ts';
import { el, esc } from '../../engine/util.ts';
import type { Runner } from './field.ts';
import type { Part } from './giant.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  When to press, in part 3: a ring closes around somebody's own face, right
//  where the part of Kurt is that they steer. It's shut on the beat of the
//  music – and that's when they have to press.
//
//  Everything here runs on the scene's own clock (not the fight's, which stops
//  for a moment at every blow), or the rings would slide away from the music.
// ─────────────────────────────────────────────────────────────────────────────

/** How long before its time a ring can be seen. */
export const SHOWN = 1.75;
/** Pressed this close to it (seconds). Televisions are slow, so a little late is better than a little early. */
const PERFECT = 0.16;
const GOOD = 0.32;
const OKAY = 0.52;
const LAG = 0.035;

export const ICONS: Record<Part, string> = { shield: '🛡️', fist: '🥊', rocket: '🚀', laser: '🌈' };
const NAMES: Record<Part, string> = { shield: T.shield, fist: T.fist, rocket: T.rocket, laser: T.laser };
/** Where the sign hangs, seen from the part of Kurt it belongs to (pixels). */
const NUDGE: Record<Part, [number, number]> = { shield: [130, 30], fist: [-40, 110], laser: [-90, -20], rocket: [140, 90] };
/** Two of them never get closer than this. */
const APART = 292;

interface Ring {
  part: Part;
  r: Runner;
  /** When it's shut (scene time). */
  due: number;
  box: HTMLElement | null;
  hoop: HTMLElement | null;
  done: boolean;
  /** Pressed much too early: not again until … */
  lock: number;
  /** When the computer presses. */
  bot: number;
  hot: boolean;
  /** Where it is on the screen. */
  x: number;
  y: number;
}

export interface RingEvents {
  /** It can be seen now, and closes in so many seconds. */
  shown(part: Part, r: Runner, secs: number): void;
  /** Pressed (3 = perfect, 2 = good, 1 = just) or not at all (0). */
  judged(part: Part, r: Runner, quality: number): void;
}

/** The face in the ring. (They're remembered: take them while loading.) */
export const ringPhoto = (show: Show, m: Member): HTMLCanvasElement => show.photos.photo(m, { crop: 'bust', size: 220, turn: 0.3, mood: 'effort' });

const gauss = () => (Math.random() + Math.random() + Math.random() - 1.5) / 1.5;

export class Rings {
  private list: Ring[] = [];
  private faces = new Map<Runner, HTMLCanvasElement>();
  private mashBox: HTMLElement | null = null;
  private mashOf = new Map<Runner, HTMLElement>();

  constructor(
    private show: Show,
    private layer: HTMLElement,
    crew: Runner[],
    private ev: RingEvents,
  ) {
    for (const r of crew) this.seat(r);
  }
  /** Somebody else has got this place. */
  seat(r: Runner): void {
    this.faces.set(r, ringPhoto(this.show, r.p.member));
  }

  private button(r: Runner): string {
    return `<em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(r.p.team, 'A', r.p.slot))}</em>`;
  }
  private face(r: Runner): HTMLCanvasElement {
    const from = this.faces.get(r)!;
    const c = document.createElement('canvas');
    c.width = from.width;
    c.height = from.height;
    c.getContext('2d')!.drawImage(from, 0, 0);
    return c;
  }

  /** Somebody has to press at `due`. */
  plan(part: Part, r: Runner, due: number): void {
    // the computer is good, but not a machine
    const late = Math.random() < 0.07 ? 0.7 : gauss() * 0.24 + LAG;
    this.list.push({ part, r, due, box: null, hoop: null, done: false, lock: 0, bot: due + late, hot: false, x: 0, y: 0 });
  }
  /** Rings that haven't been pressed (or missed) yet. */
  get left(): number {
    return this.list.filter((c) => !c.done).length;
  }

  press(r: Runner, now: number): void {
    const c = this.list.filter((x) => !x.done && x.box && x.r === r).sort((a, b) => a.due - b.due)[0];
    if (!c || now < c.lock) return;
    const off = now - c.due - LAG;
    if (off < -OKAY) {
      c.lock = now + 0.42;
      c.box!.classList.remove('early');
      void c.box!.offsetWidth;
      c.box!.classList.add('early');
      this.show.audio.play('error', { vol: 0.2, pitch: 1.3 });
      return;
    }
    const far = Math.abs(off);
    this.judge(c, far <= PERFECT ? 3 : far <= GOOD ? 2 : 1);
  }

  private judge(c: Ring, quality: number): void {
    c.done = true;
    const box = c.box!;
    const word = quality === 3 ? T.perfect : quality === 2 ? T.good : quality === 1 ? T.okay : c.part === 'shield' ? T.late : T.tooLate;
    box.classList.remove('hot', 'early');
    box.classList.add(quality ? 'hit' : 'miss', `q${quality}`);
    box.appendChild(el('div', 'kg-word', esc(word)));
    window.setTimeout(() => box.remove(), 900);
    this.ev.judged(c.part, c.r, quality);
  }

  /** Where they all are: at the part they belong to, but never on top of each other. */
  private spread(at: (p: Part) => { x: number; y: number }): void {
    const inside = (c: Ring) => {
      c.x = Math.min(1740, Math.max(180, c.x));
      c.y = Math.min(890, Math.max(380, c.y));
    };
    const here = this.list.filter((c) => c.box && !c.done);
    for (const c of here) {
      const p = at(c.part);
      c.x = p.x + NUDGE[c.part][0];
      c.y = p.y + NUDGE[c.part][1];
      inside(c);
    }
    for (let n = 0; n < 5; n++) {
      for (let i = 0; i < here.length; i++) {
        for (let j = i + 1; j < here.length; j++) {
          const [a, b] = [here[i], here[j]];
          const dx = b.x - a.x || 1;
          const dy = b.y - a.y;
          const d = Math.hypot(dx, dy);
          if (d >= APART) continue;
          const k = (APART - d) / 2 / d;
          a.x -= dx * k;
          a.y -= dy * k;
          b.x += dx * k;
          b.y += dy * k;
          inside(a);
          inside(b);
        }
      }
    }
  }

  /** `at` = where a part of Kurt is on the screen. */
  update(now: number, at: (p: Part) => { x: number; y: number }): void {
    for (const c of this.list) {
      const t = c.due - now;
      if (!c.box) {
        if (t > SHOWN) continue;
        const box = el('div', 'kg-ring', `<div class="kg-hoop"></div><div class="kg-disc"></div><div class="kg-role">${ICONS[c.part]} ${esc(NAMES[c.part])}</div><b>${esc(c.r.p.name)}</b><div class="kg-btn">${this.button(c.r)}</div>`);
        box.style.setProperty('--c', c.r.css);
        box.querySelector('.kg-disc')!.appendChild(this.face(c.r));
        this.layer.appendChild(box);
        c.box = box;
        c.hoop = box.querySelector('.kg-hoop');
        this.ev.shown(c.part, c.r, t);
      }
    }
    this.spread(at);
    for (const c of this.list) {
      if (c.done || !c.box) continue;
      const t = c.due - now;
      c.box.style.transform = `translate(${c.x.toFixed(0)}px, ${c.y.toFixed(0)}px)`;
      const k = Math.max(0, t / SHOWN);
      c.hoop!.style.transform = `scale(${(1 + k * 2.3).toFixed(3)})`;
      c.hoop!.style.opacity = String(Math.min(1, (1 - k) * 4));
      const hot = Math.abs(t + LAG) < PERFECT;
      if (hot !== c.hot) c.box.classList.toggle('hot', (c.hot = hot));
      if (c.r.p.bot && now >= c.bot) this.press(c.r, now);
      if (!c.done && now - c.due - LAG > OKAY) this.judge(c, 0);
    }
    this.list = this.list.filter((c) => !c.done);
  }

  // ═════════════════════════════ hammer! ═════════════════════════════

  /** Everybody's face and button in a row at the bottom: hammer it! */
  mash(on: boolean): void {
    if (!on) {
      const old = this.mashBox;
      this.mashBox = null;
      old?.classList.add('out');
      window.setTimeout(() => old?.remove(), 400);
      return;
    }
    this.mashBox?.remove();
    this.mashBox = el('div', 'kg-mash');
    const order = [...this.faces.keys()].sort((a, b) => a.p.index % 2 - b.p.index % 2);
    this.mashOf.clear();
    order.forEach((r, i) => {
      if (i === 2) this.mashBox!.appendChild(el('div', 'kg-mw', esc(T.mash)));
      const d = el('div', 'kg-m', `<div class="kg-disc"></div><div class="kg-btn">${this.button(r)}</div>`);
      d.style.setProperty('--c', r.css);
      d.querySelector('.kg-disc')!.appendChild(this.face(r));
      this.mashBox!.appendChild(d);
      this.mashOf.set(r, d);
    });
    this.layer.appendChild(this.mashBox);
  }
  /** Somebody hammers. */
  bump(r: Runner): void {
    const d = this.mashOf.get(r);
    if (d) d.classList.toggle('b');
  }

  clear(): void {
    for (const c of this.list) c.box?.remove();
    this.list = [];
    this.mash(false);
  }
}
