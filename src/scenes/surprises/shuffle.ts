import { CONFIG, type TeamId } from '../../config.ts';
import { KURVE, KURVE_TEKST as T } from '../../content/spil/kurve.ts';
import { BTN_COLORS, type PadEvent } from '../../engine/input.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { clamp, ease, el, esc, lerp, pick, rand, randInt, shuffle } from '../../engine/util.ts';
import type { HallHome, Spot } from './homes.ts';
import { Surprise } from './surprise.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Gemmelegen": the fields turn round and are playing cards. Kurt hides some
//  points under one of them and shuffles – first so that everybody can follow,
//  then so that nobody can. Each team says where it is.
// ─────────────────────────────────────────────────────────────────────────────

const PRIZE = 300;
/** Seconds to point at a card. */
const PICK = 16;
/** So far above and below the middle when they're all in the air: the plates themselves are only three high. */
const TALL = 270;
/** A beat of the music it's shuffled to (92 a minute). */
const B = 60 / 92;

interface Card {
  el: HTMLElement;
  inner: HTMLElement;
  shade: HTMLElement;
  front: HTMLElement;
  slot: number;
  x: number;
  y: number;
  s: number;
  /** How far it's lifted from the table, 0–1. */
  z: number;
  tilt: number;
  /** 0 = its face, 1 = its back. */
  flip: number;
  /** When it last moved, to know which way it leans. */
  px: number;
}

type Path = (c: Card, a: Spot, b: Spot, k: number) => { x: number; y: number; z: number };

export class Shuffle extends Surprise<HallHome> {
  private cards: Card[] = [];
  private slots: Spot[] = [];
  private cols = 5;
  private rows = 4;
  private mid = { x: 960, y: 640, rx: 780, ry: 110 };
  private table!: HTMLElement;
  private prize!: Card;
  private at: Record<TeamId, number> = { kids: 0, adults: 0 };
  private picked: Record<TeamId, boolean> = { kids: false, adults: false };
  private cursors = {} as Record<TeamId, HTMLElement>;
  private picking = false;
  private stickT: Record<TeamId, number> = { kids: 0, adults: 0 };
  private banner!: HTMLElement;
  private bots = new URLSearchParams(location.search).has('bots');

  protected async script(): Promise<void> {
    const a = this.show.audio;
    this.setUp();
    a.setMusic('lounge', 0.6);
    a.setIntensity(0.4, 0.3);
    const talk = this.say(KURVE.cup1, { stay: false });
    talk.catch(() => {});
    await this.wait(0.6);
    // off the machines with them, all at once
    this.table.classList.add('on');
    this.home.fields(false);
    this.sound('clack', { pitch: 0.8 });
    await this.tl.tween(0.5, (k) => {
      for (const c of this.cards) c.z = Math.sin(k * Math.PI) * 0.8;
    }, ease.outQuad);
    // one card shows what it's all about; the others turn round
    const p = this.prize;
    void this.tl.tween(0.5, (k) => {
      p.z = k;
      p.s = 1 + 0.3 * k;
    }, ease.outBack);
    await this.turn(p, 0.5);
    p.front.innerHTML = `<div class="cg-gold"><i></i><b>+${PRIZE}</b></div>`;
    this.sound('sparkle');
    await this.turn(p, 0, 0.3);
    await this.wave((c) => (c === p ? null : this.turn(c, 1)), 0.045);
    this.banner.textContent = T.cupTitle;
    this.banner.classList.add('on');
    await this.wait(1.5);
    await this.turn(p, 1);
    await this.tl.tween(0.25, (k) => {
      p.z = 1 - k;
      p.s = 1.3 - 0.3 * k;
    });
    // (his bubble is in front of the bottom row)
    await talk;
    await this.wait(0.35);
    await this.shuffle();
    await this.choose();
    await this.reveal();
    await this.wave((c) => {
      const s = this.slots[c.slot];
      c.front.innerHTML = '';
      c.front.appendChild(this.home.face(s));
      return this.turn(c, 0);
    }, 0.03);
  }

  // ───────────────────────────── the cards ─────────────────────────────

  private setUp(): void {
    const all = this.home.rects().filter((r) => r.row > 0).sort((p, q) => p.row - q.row || p.col - q.col);
    this.slots = all;
    this.cols = Math.max(...all.map((r) => r.col)) + 1;
    this.rows = Math.round(all.length / this.cols);
    const x0 = Math.min(...all.map((r) => r.x + r.w / 2));
    const x1 = Math.max(...all.map((r) => r.x + r.w / 2));
    const y0 = Math.min(...all.map((r) => r.y + r.h / 2));
    const y1 = Math.max(...all.map((r) => r.y + r.h / 2));
    this.mid = { x: (x0 + x1) / 2, y: (y0 + y1) / 2, rx: (x1 - x0) / 2, ry: (y1 - y0) / 2 };
    const table = (this.table = this.html('cg'));
    const back = cardBack();
    this.cards = all.map((s, i) => {
      const d = el('div', 'cg-card', `<div class="cg-shade"></div><div class="cg-in"><div class="cg-front"></div><div class="cg-back"></div></div>`);
      d.style.width = `${s.w}px`;
      d.style.height = `${s.h}px`;
      d.querySelector<HTMLElement>('.cg-back')!.style.backgroundImage = `url(${back})`;
      const front = d.querySelector<HTMLElement>('.cg-front')!;
      front.appendChild(this.home.face(s));
      table.appendChild(d);
      const c: Card = {
        el: d, front, inner: d.querySelector('.cg-in')!, shade: d.querySelector('.cg-shade')!,
        slot: i, x: s.x + s.w / 2, y: s.y + s.h / 2, s: 1, z: 0, tilt: 0, flip: 0, px: s.x + s.w / 2,
      };
      return c;
    });
    // somewhere in the middle, so everybody can see it (not at the bottom, where Kurt is talking)
    const inner = this.cards.filter((_, i) => all[i].col > 0 && all[i].col < this.cols - 1 && all[i].row < this.rows);
    this.prize = pick(inner);
    this.banner = this.html('cg-title');
    for (const t of TEAM_IDS) {
      const c = CONFIG.teams[t];
      const d = this.html(`cg-cur ${t}`, `<span>${c.emoji}</span>`);
      d.style.setProperty('--team', c.color);
      this.cursors[t] = d;
    }
    this.place();
  }

  /** Turn a card: 1 = back up, 0 = face up. */
  private async turn(c: Card, to: 0 | 0.5 | 1, secs = 0.36): Promise<void> {
    const from = c.flip;
    const z = c.z;
    this.sound('paper', { pitch: rand(0.9, 1.3), vol: 0.5 });
    await this.tl.tween(secs, (k) => {
      c.flip = lerp(from, to, k);
      c.z = Math.max(z, Math.sin(k * Math.PI) * 0.7);
    }, ease.inOutSine);
    c.z = z;
  }

  /** Do something with all of them, one after the other from the top left. */
  private async wave(fn: (c: Card) => Promise<void> | null, gap: number): Promise<void> {
    const all: Promise<void>[] = [];
    for (const c of [...this.cards].sort((p, q) => this.order(p) - this.order(q))) {
      const p = fn(c);
      if (p) all.push(p);
      await this.wait(gap);
    }
    await Promise.all(all);
  }
  private order(c: Card): number {
    const s = this.slots[c.slot];
    return s.col + s.row;
  }

  // ───────────────────────────── shuffling ─────────────────────────────

  private async shuffle(): Promise<void> {
    const a = this.show.audio;
    const near = (slot: number) => {
      const s = this.slots[slot];
      return shuffle(this.slots.map((q, i) => ({ q, i })).filter(({ q }) => Math.abs(q.col - s.col) + Math.abs(q.row - s.row) === 1).map(({ i }) => i));
    };
    const p = this.prize;
    // slowly: this is easy!
    await this.swap([[p.slot, near(p.slot)[0]]], B * 1.5);
    await this.swap([[p.slot, near(p.slot)[0]]], B * 1.2);
    await this.swap(this.pairs(2, true), B * 1.2);
    a.setIntensity(0.65, 1);
    await this.row(randInt(1, this.rows), B);
    await this.row(this.slots[p.slot].row, B * 0.9);
    await this.column(this.slots[p.slot].col, B * 0.9);
    a.setIntensity(0.85, 1);
    this.banner.classList.add('fast');
    await this.swap(this.pairs(4, true), B * 0.9);
    await this.half();
    await this.ringRound(3);
    a.setIntensity(1, 0.6);
    await this.carousel();
    // and now it's going too fast
    for (let i = 0; i < 5; i++) await this.swap(this.pairs(5, i % 2 === 0), B * (0.62 - i * 0.05));
    await this.swap([[p.slot, near(p.slot)[0]]], B * 0.55);
    this.sound('kick', { vol: 1.2 });
    await this.wait(0.3);
  }

  /** Some random pairs that don't overlap – with the prize among them, or without. */
  private pairs(n: number, withPrize: boolean): [number, number][] {
    const free = shuffle(this.cards.map((c) => c.slot).filter((s) => s !== this.prize.slot));
    const out: [number, number][] = [];
    if (withPrize) out.push([this.prize.slot, free.pop()!]);
    while (out.length < n && free.length > 1) out.push([free.pop()!, free.pop()!]);
    return out;
  }

  /** Carry out a move: `to` tells which slot each card ends up in. */
  private async move(to: Map<Card, number>, secs: number, path: Path, e = ease.inOutSine): Promise<void> {
    const list = [...to].map(([c, slot]) => ({ c, a: this.slots[c.slot], b: this.slots[slot], slot }));
    await this.tl.tween(secs, (k) => {
      for (const { c, a, b } of list) {
        const q = path(c, a, b, k);
        c.x = q.x;
        c.y = q.y;
        c.z = q.z;
      }
    }, e);
    for (const { c, b, slot } of list) {
      c.slot = slot;
      c.x = b.x + b.w / 2;
      c.y = b.y + b.h / 2;
      c.z = 0;
    }
  }

  private async swap(pairs: [number, number][], secs: number): Promise<void> {
    const to = new Map<Card, number>();
    const over = new Set<Card>();
    for (const [a, b] of pairs) {
      const ca = this.cards.find((c) => c.slot === a)!;
      const cb = this.cards.find((c) => c.slot === b)!;
      to.set(ca, b);
      to.set(cb, a);
      over.add(ca);
    }
    this.sound('whoosh', { pitch: clamp(0.8 / secs, 0.8, 1.7), vol: 0.8 });
    // two cards go round each other
    await this.move(to, secs, (c, a, b, k) => {
      const dx = b.x - a.x;
      const dy = b.y - a.y;
      const d = Math.hypot(dx, dy) || 1;
      const out = Math.sin(k * Math.PI) * Math.min(120, d * 0.34);
      return {
        x: a.x + a.w / 2 + dx * k - (dy / d) * out,
        y: a.y + a.h / 2 + dy * k + (dx / d) * out,
        z: Math.sin(k * Math.PI) * (over.has(c) ? 1 : 0.35),
      };
    });
  }

  /** A whole line moves one along, and the last one flies back to the beginning. */
  private async line(slots: number[], secs: number): Promise<void> {
    const to = new Map<Card, number>();
    slots.forEach((s, i) => to.set(this.cards.find((c) => c.slot === s)!, slots[(i + 1) % slots.length]));
    const last = this.cards.find((c) => c.slot === slots[slots.length - 1])!;
    this.sound('whoosh', { pitch: 1.3, vol: 0.8 });
    await this.move(to, secs, (c, a, b, k) => ({
      x: a.x + a.w / 2 + (b.x - a.x) * k,
      y: a.y + a.h / 2 + (b.y - a.y) * k - (c === last ? Math.sin(k * Math.PI) * 90 : 0),
      z: c === last ? Math.sin(k * Math.PI) * 1.25 : 0.05,
    }));
  }
  private row(r: number, secs: number): Promise<void> {
    const line = this.slots.map((s, i) => ({ s, i })).filter(({ s }) => s.row === r).map(({ i }) => i);
    return this.line(Math.random() < 0.5 ? line : line.reverse(), secs);
  }
  private column(c: number, secs: number): Promise<void> {
    const line = this.slots.map((s, i) => ({ s, i })).filter(({ s }) => s.col === c).map(({ i }) => i);
    return this.line(Math.random() < 0.5 ? line : line.reverse(), secs);
  }

  /** Everything turns half a turn round the middle. */
  private async half(): Promise<void> {
    const m = this.mid;
    const dir = pick([-1, 1]);
    const to = new Map(this.cards.map((c) => [c, this.slots.length - 1 - c.slot] as const));
    this.sound('swoosh-up', { pitch: 0.8 });
    await this.move(to, B * 2, (_c, a, _b, k) => {
      const u = (a.x + a.w / 2 - m.x) / m.rx;
      const v = (a.y + a.h / 2 - m.y) / m.ry;
      const w = Math.PI * k * dir;
      // (on the way five of them are above each other, so it has to be a good deal taller)
      const mid = Math.sin(k * Math.PI);
      const ry = lerp(m.ry, Math.max(m.ry, TALL), mid);
      return { x: m.x + (u * Math.cos(w) - v * Math.sin(w)) * m.rx * (1 - mid * 0.3), y: m.y + (u * Math.sin(w) + v * Math.cos(w)) * ry, z: mid * 0.4 };
    }, ease.inOutCubic);
  }

  /** The outer ones run round, `n` places. */
  private async ringRound(n: number): Promise<void> {
    const at = (c: number, r: number) => (r - 1) * this.cols + c;
    const ring: number[] = [];
    for (let c = 0; c < this.cols; c++) ring.push(at(c, 1));
    for (let r = 2; r <= this.rows; r++) ring.push(at(this.cols - 1, r));
    for (let c = this.cols - 2; c >= 0; c--) ring.push(at(c, this.rows));
    for (let r = this.rows - 1; r > 1; r--) ring.push(at(0, r));
    if (Math.random() < 0.5) ring.reverse();
    for (let i = 0; i < n; i++) {
      const to = new Map<Card, number>();
      ring.forEach((s, k) => to.set(this.cards.find((c) => c.slot === s)!, ring[(k + 1) % ring.length]));
      this.sound('tick', { pitch: 0.8 + i * 0.15, vol: 1.2 });
      await this.move(to, B * 0.5, (_c, a, b, k) => ({ x: a.x + a.w / 2 + (b.x - a.x) * k, y: a.y + a.h / 2 + (b.y - a.y) * k, z: 0.1 }), n === 1 ? ease.inOutSine : ease.linear);
    }
  }

  /** All of them out in one big ring, once and a bit round, and home to new places. */
  private async carousel(): Promise<void> {
    const m = this.mid;
    const angle = (s: Spot) => Math.atan2((s.y + s.h / 2 - m.y) / m.ry, (s.x + s.w / 2 - m.x) / m.rx + 0.001);
    const list = [...this.cards].sort((p, q) => angle(this.slots[p.slot]) - angle(this.slots[q.slot]));
    const n = list.length;
    const skip = 5;
    const index = new Map(list.map((c, i) => [c, i] as const));
    const to = new Map(list.map((c, i) => [c, list[(i + skip) % n].slot] as const));
    this.sound('roll', { pitch: 1.2, vol: 0.8 });
    this.sound('swoosh-up', { pitch: 1.1 });
    // the ring starts where the cards are, and ends `skip` places further on after a whole turn
    await this.move(to, B * 5, (c, a, b, k) => {
      const turnK = ease.inOutSine(clamp((k - 0.12) / 0.76));
      const w = -Math.PI + ((index.get(c)! + turnK * (n + skip)) / n) * Math.PI * 2;
      const ring = { x: m.x + Math.cos(w) * m.rx, y: m.y + Math.sin(w) * Math.max(m.ry, TALL) };
      const out = ease.inOutSine(clamp(k / 0.16));
      const home = ease.inOutSine(clamp((k - 0.84) / 0.16));
      const x = lerp(lerp(a.x + a.w / 2, ring.x, out), b.x + b.w / 2, home);
      const y = lerp(lerp(a.y + a.h / 2, ring.y, out), b.y + b.h / 2, home);
      c.s = 1 - 0.3 * Math.min(out, 1 - home);
      return { x, y, z: 0.25 * Math.min(out, 1 - home) };
    }, ease.linear);
    for (const c of this.cards) c.s = 1;
  }

  // ───────────────────────────── "where is it?" ─────────────────────────────

  private async choose(): Promise<void> {
    this.banner.classList.remove('on', 'fast');
    await this.wait(0.2);
    this.banner.textContent = T.cupPick;
    this.banner.classList.add('on');
    this.at = { kids: this.cols * (this.rows > 2 ? 1 : 0), adults: this.cols * (this.rows > 2 ? 2 : 1) - 1 };
    this.picking = true;
    const label = (t: TeamId) => `<em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t, 'A', 0))}</em>`;
    const rule = this.html('cg-rule', `${CONFIG.teams.kids.emoji}${label('kids')}<b></b>${label('adults')}${CONFIG.teams.adults.emoji}`);
    const clock = rule.querySelector('b')!;
    for (const t of TEAM_IDS) this.cursors[t].classList.add('on');
    void this.say(KURVE.cupGo, { bubble: false }).catch(() => {});
    if (this.bots) {
      for (const t of TEAM_IDS) {
        void this.wait(rand(2, 5)).then(() => {
          this.at[t] = Math.random() < 0.5 ? this.prize.slot : randInt(0, this.slots.length - 1);
          this.lock(t);
        });
      }
    }
    const end = this.time + PICK;
    let last = 99;
    while (!(this.picked.kids && this.picked.adults) && this.time < end) {
      const n = Math.ceil(end - this.time);
      if (n !== last) {
        last = n;
        clock.textContent = String(n);
        if (n <= 5) this.sound('tick', { pitch: 1.2 });
      }
      await this.wait(0.05);
    }
    for (const t of TEAM_IDS) this.lock(t);
    this.picking = false;
    rule.remove();
    this.show.kurt.skip();
    this.banner.classList.remove('on');
    await this.wait(0.7);
  }

  private lock(t: TeamId): void {
    if (this.picked[t]) return;
    this.picked[t] = true;
    this.cursors[t].classList.add('set');
    this.sound('stamp');
    this.show.input.rumble(t, 0.5, 0.5, 120);
  }

  press(e: PadEvent): void {
    const t = e.team;
    if (!t || !this.picking || this.picked[t]) return;
    if (e.btn === 'A') {
      this.lock(t);
      return;
    }
    // (stick flicks come as arrows, too)
    const s = this.slots[this.at[t]];
    const d = { LEFT: [-1, 0], RIGHT: [1, 0], UP: [0, -1], DOWN: [0, 1] }[e.btn as 'LEFT'];
    if (!d) return;
    const c = (s.col + d[0] + this.cols) % this.cols;
    const r = ((s.row - 1 + d[1] + this.rows) % this.rows) + 1;
    this.at[t] = this.slots.findIndex((q) => q.col === c && q.row === r);
    this.stickT[t] = 0.32;
    this.sound('tick', { pitch: t === 'kids' ? 1.3 : 0.9 });
  }

  private async reveal(): Promise<void> {
    const right: TeamId[] = [];
    const wrong = shuffle([...T.cupWrong]);
    const open = new Set<Card>();
    this.sound('drumroll');
    // the ones that are wrong first: it's more exciting that way
    const order = [...TEAM_IDS].sort((p, q) => Number(this.at[p] === this.prize.slot) - Number(this.at[q] === this.prize.slot));
    for (const t of order) {
      const c = this.cards.find((q) => q.slot === this.at[t])!;
      await this.wait(0.75);
      if (!open.has(c)) {
        open.add(c);
        if (c !== this.prize) {
          const [icon, name] = wrong.pop()!;
          c.front.innerHTML = `<div class="cg-wrong"><i>${icon}</i><b>${esc(name)}</b></div>`;
        }
        void this.tl.tween(0.42, (k) => {
          c.z = 0.8 * k;
          c.s = 1 + 0.3 * k;
        }, ease.outQuad);
        await this.turn(c, 0, 0.42);
        c.z = 0.8;
      }
      if (c === this.prize) {
        right.push(t);
        const beside = this.at.kids === this.at.adults ? (t === 'kids' ? -120 : 120) : 0;
        this.award(t, PRIZE, clamp(c.x, 330, 1590) + beside, clamp(c.y - 130, 200, 900));
      } else {
        this.sound('wrong', { vol: 0.7 });
        this.cursors[t].classList.add('no');
      }
    }
    await this.wait(0.9);
    if (!right.length) {
      // there it was!
      const p = this.prize;
      void this.tl.tween(0.3, (k) => {
        p.z = k;
        p.s = 1 + 0.3 * k;
      }, ease.outBack);
      await this.turn(p, 0);
      this.sound('sparkle');
      void this.tl.tween(1.6, (k) => (p.tilt = Math.sin(k * 30) * 12 * (1 - k)), ease.linear);
    }
    await this.say(right.length === 2 ? KURVE.cupBoth : right.length ? KURVE.cupOne : KURVE.cupNone);
    for (const t of TEAM_IDS) this.cursors[t].classList.remove('on');
    this.show.kurt.hide();
    const up = this.cards.filter((c) => c.z > 0).map((c) => ({ c, z: c.z, s: c.s }));
    await this.tl.tween(0.25, (k) => {
      for (const u of up) {
        u.c.z = u.z * (1 - k);
        u.c.s = lerp(u.s, 1, k);
      }
    }, ease.inOutSine);
  }

  // ───────────────────────────── every frame ─────────────────────────────

  protected update(dt: number): void {
    // the stick goes on moving the cursor when it's held
    for (const t of TEAM_IDS) {
      if (!this.picking || this.picked[t]) continue;
      this.stickT[t] -= dt;
      const s = this.show.input.stick(t);
      if (this.stickT[t] > 0 || Math.hypot(s.x, s.y) < 0.6) continue;
      this.press({ team: t, slot: 0, pad: -1, btn: Math.abs(s.x) > Math.abs(s.y) ? (s.x > 0 ? 'RIGHT' : 'LEFT') : s.y > 0 ? 'DOWN' : 'UP' });
      this.stickT[t] = 0.17;
    }
    for (const c of this.cards) {
      // it leans into the way it's going
      const lean = clamp((c.x - c.px) / Math.max(dt, 0.004) / 2600, -1, 1) * 15;
      c.tilt += (lean - c.tilt) * (1 - Math.exp(-dt * 14));
      c.px = c.x;
    }
    this.place();
  }

  /** The middle of a card in the picture, and how much bigger than its place it is. (One that has grown stays inside the picture, with the frames round it.) */
  private seat(c: Card): { x: number; y: number; k: number } {
    const k = c.s * (1 + c.z * 0.16);
    const room = (this.slots[c.slot].w * k) / 2 + Math.min(80, (c.s - 1) * 260);
    return { x: c.s > 1 ? clamp(c.x, room, 1920 - room) : c.x, y: c.y - c.z * 26, k };
  }

  private place(): void {
    for (const c of this.cards) {
      const own = parseFloat(c.el.style.width);
      const { x, y, k } = this.seat(c);
      c.el.style.zIndex = String(10 + Math.round(c.z * 40));
      c.el.style.transform = `translate(${x - own / 2}px, ${y - parseFloat(c.el.style.height) / 2}px) rotate(${c.tilt}deg) scale(${k * (this.slots[c.slot].w / own)})`;
      c.inner.style.transform = `perspective(1400px) rotateY(${c.flip * 180}deg)`;
      c.shade.style.transform = `translate(${c.z * 14}px, ${10 + c.z * 46}px) scale(${1 - c.z * 0.05})`;
      c.shade.style.opacity = String(0.62 - c.z * 0.25);
    }
    for (const t of TEAM_IDS) {
      const s = this.slots[this.at[t]];
      const both = this.at.kids === this.at.adults;
      const m = t === 'adults' && both ? 26 : 12;
      const d = this.cursors[t];
      // (it goes with the card when that's turned over)
      const c = this.picked[t] ? this.cards.find((q) => q.slot === this.at[t]) : undefined;
      const { x, y, k } = c ? this.seat(c) : { x: s.x + s.w / 2, y: s.y + s.h / 2, k: 1 };
      const w = s.w * k + m * 2;
      const h = s.h * k + m * 2;
      d.style.transform = `translate(${x - w / 2}px, ${y - h / 2}px)`;
      d.style.width = `${w}px`;
      d.style.height = `${h}px`;
    }
  }

  protected tidy(): void {
    this.home.fields(true);
    this.home.hide(false);
  }
}

let backUrl = '';
/** The back of Kurt's cards. (Three times as wide as it's high, like the plates.) */
function cardBack(): string {
  if (backUrl) return backUrl;
  const W = 900;
  const H = 300;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const bg = g.createLinearGradient(0, 0, W, H);
  bg.addColorStop(0, '#5a2bd0');
  bg.addColorStop(0.5, '#3a158f');
  bg.addColorStop(1, '#7a1f9a');
  g.fillStyle = bg;
  g.fillRect(0, 0, W, H);
  // harlequin
  g.fillStyle = 'rgba(255,255,255,.075)';
  for (let y = -1; y < 8; y++) {
    for (let x = -1; x < 20; x++) {
      if ((x + y) % 2) continue;
      g.beginPath();
      g.moveTo(x * 50 + 50, y * 44);
      g.lineTo(x * 50 + 100, y * 44 + 44);
      g.lineTo(x * 50 + 50, y * 44 + 88);
      g.lineTo(x * 50, y * 44 + 44);
      g.fill();
    }
  }
  g.strokeStyle = '#ffd23f';
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(17, 17, W - 34, H - 34, 58);
  g.stroke();
  // Kurt in the middle
  const [x, y] = [W / 2, H / 2 + 26];
  const glow = g.createRadialGradient(x, y - 20, 10, x, y - 20, 190);
  glow.addColorStop(0, 'rgba(255,120,220,.6)');
  glow.addColorStop(1, 'rgba(255,120,220,0)');
  g.fillStyle = glow;
  g.fillRect(x - 200, 22, 400, H - 44);
  g.fillStyle = '#ff9f1c';
  g.beginPath();
  g.moveTo(x, y - 146);
  g.lineTo(x + 38, y - 72);
  g.lineTo(x - 38, y - 72);
  g.fill();
  g.fillStyle = '#eef3ff';
  g.beginPath();
  g.roundRect(x - 96, y - 78, 192, 156, 48);
  g.fill();
  g.fillStyle = '#16112e';
  g.beginPath();
  g.roundRect(x - 74, y - 55, 148, 110, 30);
  g.fill();
  g.fillStyle = '#3df5ff';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.ellipse(x + s * 31, y - 14, 11, 16, 0, 0, 7);
    g.fill();
  }
  g.lineWidth = 7;
  g.lineCap = 'round';
  g.strokeStyle = '#3df5ff';
  g.beginPath();
  g.arc(x, y + 10, 21, 0.35, Math.PI - 0.35);
  g.stroke();
  g.fillStyle = '#ffd23f';
  g.font = '700 178px Fredoka, sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  for (const s of [-1, 1]) {
    g.save();
    g.translate(W / 2 + s * 270, H / 2 + 8);
    g.rotate(s * 0.12);
    g.fillText('?', 0, 0);
    g.restore();
  }
  backUrl = c.toDataURL();
  return backUrl;
}
