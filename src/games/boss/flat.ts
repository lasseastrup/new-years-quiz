import { KEDE_TEKST as T } from '../../content/spil/kede.ts';
import type { SfxName } from '../../engine/audio.ts';
import type { Btn } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { ease } from '../../engine/util.ts';
import type { Runner } from './field.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Part 2 of the fight: inside the slide show from 2023. Everything is flat and
//  grey, and the family are paper stickers. Every letter somebody jumps on (or
//  bumps their head against) comes alive. A giant mouse pointer goes round and
//  undoes it. In the end somebody has to catch the button that closes the show.
//
//  All of it is one 1920 × 1080 canvas on top of the (switched off) 3D picture.
// ─────────────────────────────────────────────────────────────────────────────

const W = 1920;
const H = 1080;
const FLOOR = 992;
const GREY = '#212121';
const ARIAL = 'Arial, "Liberation Sans", Helvetica, sans-serif';
/** How the family moves here (pixels and seconds). */
const RUN = 590;
const JUMP = 1260;
const FALL = 2550;
const TALL = 150;
/** Capital letters are this much of the font size, in Arial. */
const CAP = 0.716;
const TAU = Math.PI * 2;
/** Notes that always sound good together: each letter is one step up. */
const TUNE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

const clamp = (v: number, a: number, b: number) => Math.min(b, Math.max(a, v));
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const damp = (a: number, b: number, l: number, dt: number) => b + (a - b) * Math.exp(-l * dt);
const shade = (hex: string, to: string, k: number) => {
  const p = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(lerp(p(hex, i), p(to, i), k))).join(',')})`;
};
const sheet = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};

export interface FlatLine {
  text: string;
  size: number;
  /** Where the top of its capitals is. */
  top: number;
  /** It glides from side to side: how far, and how fast. */
  sway?: [number, number];
}
export interface FlatSlide {
  lines: FlatLine[];
  /** Seconds between two visits from the mouse pointer (0 = it stays away). */
  mouse: number;
  /** The whole slide leans (radians). */
  tilt?: number;
  /** The pointer takes a grown-up. */
  grab?: boolean;
}
export type Transition = 'zoom' | 'spin' | 'blocks' | 'cube';

export interface FlatEvents {
  /** A letter came alive (null = Kurt helped). */
  onFree(r: Runner | null): void;
  onClear(): void;
  /** Somebody jumped on the pointer. */
  onStun(r: Runner): void;
  onCopy(r: Runner): void;
  onGrab(r: Runner): void;
  onLand(r: Runner, hard: number): void;
  onCaught(r: Runner): void;
  sound(name: SfxName, o?: { vol?: number; pitch?: number; delay?: number }): void;
}

interface Line extends FlatLine {
  glyphs: Glyph[];
  dx: number;
  vx: number;
  phase: number;
}
interface Glyph {
  ch: string;
  line: Line;
  /** From the line's middle. */
  x: number;
  w: number;
  free: boolean;
  /** How far it's come alive, and what it looks like then. */
  k: number;
  css: string;
  lit: HTMLCanvasElement | null;
  /** It hops. */
  hop: number;
  vh: number;
  beat: number;
  blink: number;
  n: number;
}
interface Body {
  r: Runner;
  film: HTMLCanvasElement;
  x: number;
  y: number;
  vx: number;
  vy: number;
  face: number;
  on: Glyph | 'floor' | 'box' | null;
  coyote: number;
  want: number;
  /** Falling through what it stands on. */
  sink: number;
  step: number;
  spin: number;
  squash: number;
  /** A copy of somebody, that does the opposite. */
  copy: boolean;
  age: number;
  held: boolean;
}
interface Bit {
  x: number;
  y: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  size: number;
  css: string;
  t: number;
  life: number;
  kind: 'paper' | 'ring' | 'star';
}
interface Blob2 {
  x: number;
  y: number;
  r: number;
  to: number;
  css: string;
  t: number;
}
interface Mouse {
  x: number;
  y: number;
  from: [number, number];
  to: [number, number];
  t: number;
  secs: number;
  mode: 'off' | 'wait' | 'go' | 'aim' | 'fetch' | 'drag' | 'busy';
  glyph: Glyph | null;
  body: Body | null;
  vy: number;
  a: number;
  menu: { r: Body; t: number; row: number } | null;
}
/** The button that doesn't want to be pressed. */
interface Knap {
  x: number;
  y: number;
  vx: number;
  vy: number;
  t: number;
  loose: boolean;
  caught: boolean;
  step: number;
  squash: number;
  face: number;
  rest: number;
  /** Seconds until it can throw itself aside again. */
  dodge: number;
}
interface Shard {
  p: [number, number][];
  x: number;
  y: number;
  dx: number;
  dy: number;
  vx: number;
  vy: number;
  a: number;
  va: number;
  s: number;
  ring: number;
}

// ── the family's stickers ──
const FRAME = 264;
/** How big a frame is on the slide, and where the feet are in it. */
const SHOWN = 224;
const FEET = 0.945;
const F = { jump: 8, fall: 9, cheer: 10, stand: 12, help: 13 };

/** Everybody as a sticker with a white edge, in fourteen poses. Takes a moment: do it while loading. */
export function stickers(show: Show, crew: Runner[]): HTMLCanvasElement[] {
  return crew.map((r) => {
    const run = Array.from({ length: 8 }, (_, i) => (f: import('../../figures/figure.ts').Figure) => {
      f.animate((i / 8) * TAU, 1.15, false);
      return 1.12;
    });
    const strip = show.photos.film({ team: r.p.team, index: r.p.member.index }, FRAME, [
      ...run,
      (f) => {
        f.pose({ a0: [-2.7, 0.35], a1: [-2.2, 0.35], l0: [-0.9, 0.1], l1: [0.35, 0.1] });
        return 0.95;
      },
      (f) => {
        f.pose({ a0: [-2.5, 0.9], a1: [-2.5, 0.9], l0: [-0.35, 0.25], l1: [0.45, 0.25] });
        return 0.8;
      },
      (f) => {
        f.pose({ a0: [-2.75, 0.5], a1: [-2.75, 0.5], l0: [0, 0.18], l1: [0, 0.18], rz: 0.1 });
        f.mood('happy', 60);
        return 0.15;
      },
      (f) => {
        f.pose({ a0: [-2.2, 0.8], a1: [-2.9, 0.3], l0: [-0.5, 0.2], l1: [0, 0.1], rz: -0.1 });
        return -0.15;
      },
      (f) => {
        f.pose({ a0: [0.1, 0.25], a1: [-0.1, 0.25] });
        return 0.55;
      },
      (f) => {
        f.pose({ a0: [-2.9, 0.7], a1: [-2.6, 1], l0: [-0.7, 0.3], l1: [0.6, 0.3], rz: 0.12 });
        f.mood('scream', 60);
        return 0.1;
      },
    ]);
    // cut out along a white line
    const [white, w] = sheet(strip.width, strip.height);
    w.drawImage(strip, 0, 0);
    w.globalCompositeOperation = 'source-in';
    w.fillStyle = '#fff';
    w.fillRect(0, 0, strip.width, strip.height);
    const [out, g] = sheet(strip.width, strip.height);
    for (let i = 0; i < 16; i++) g.drawImage(white, Math.cos((i / 16) * TAU) * 6, Math.sin((i / 16) * TAU) * 6);
    g.drawImage(strip, 0, 0);
    return out;
  });
}

// ── letters that have come alive ──
const litCache = new Map<string, HTMLCanvasElement>();
/** One fat, glossy letter with a thick edge. The middle of the letter is the middle of the picture. */
function litLetter(ch: string, size: number, css: string): HTMLCanvasElement {
  const key = `${ch}|${size}|${css}`;
  let c = litCache.get(key);
  if (c) return c;
  const px = size * 1.2;
  let g: CanvasRenderingContext2D;
  [c, g] = sheet(Math.ceil(px * 1.5), Math.ceil(px * 1.5));
  g.font = `700 ${px}px Fredoka, sans-serif`;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.lineJoin = 'round';
  const m = g.measureText(ch);
  const x = c.width / 2;
  const y = c.height / 2 + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
  const deep = Math.round(size * 0.09);
  g.strokeStyle = shade(css, '#140a2e', 0.78);
  g.lineWidth = size * 0.13;
  for (let i = deep; i >= 0; i -= 1) g.strokeText(ch, x, y + i);
  g.fillStyle = shade(css, '#140a2e', 0.45);
  for (let i = deep; i > 0; i -= 1) g.fillText(ch, x, y + i);
  const top = y - m.actualBoundingBoxAscent;
  const f = g.createLinearGradient(0, top, 0, y);
  f.addColorStop(0, shade(css, '#ffffff', 0.62));
  f.addColorStop(0.42, shade(css, '#ffffff', 0.12));
  f.addColorStop(1, shade(css, '#200030', 0.12));
  g.fillStyle = f;
  g.fillText(ch, x, y);
  // the shine
  g.save();
  g.globalCompositeOperation = 'source-atop';
  g.fillStyle = 'rgba(255,255,255,.28)';
  g.beginPath();
  g.ellipse(x - size * 0.1, top + size * 0.1, size * 0.5, size * 0.17, -0.12, 0, TAU);
  g.fill();
  g.restore();
  litCache.set(key, c);
  return c;
}

// ── everybody's own wallpaper ──
function wallpaper(css: string, n: number): HTMLCanvasElement {
  const [c, g] = sheet(96, 96);
  g.fillStyle = shade(css, '#2a0f5c', 0.52);
  g.fillRect(0, 0, 96, 96);
  g.fillStyle = shade(css, '#2a0f5c', 0.3);
  g.strokeStyle = g.fillStyle;
  if (n === 0) for (const [x, y] of [[24, 24], [72, 72]]) g.beginPath(), g.arc(x, y, 13, 0, TAU), g.fill();
  if (n === 1) {
    g.lineWidth = 17;
    for (let i = -1; i < 3; i++) g.beginPath(), g.moveTo(i * 48 - 20, 116), g.lineTo(i * 48 + 116, -20), g.stroke();
  }
  if (n === 2) for (const [x, y] of [[24, 24], [72, 72]]) star(g, x, y, 19, 0.2), g.fill();
  if (n === 3) {
    g.lineWidth = 11;
    for (const y of [12, 60]) g.beginPath(), g.moveTo(-8, y + 24), g.lineTo(24, y), g.lineTo(48, y + 24), g.lineTo(72, y), g.lineTo(104, y + 24), g.stroke();
  }
  return c;
}
function star(g: CanvasRenderingContext2D, x: number, y: number, r: number, a: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const q = a + (i / 10) * TAU - Math.PI / 2;
    const d = i % 2 ? r * 0.46 : r;
    g.lineTo(x + Math.cos(q) * d, y + Math.sin(q) * d);
  }
  g.closePath();
}

const ARROW = new Path2D('M0 0 L0 134 L32 105 L58 166 L84 154 L58 96 L102 96 Z');

export class FlatShow {
  readonly canvas = document.createElement('canvas');
  private g = this.canvas.getContext('2d')!;
  private wall: HTMLCanvasElement;
  private wg: CanvasRenderingContext2D;
  private crt: HTMLCanvasElement;
  private papers: (CanvasPattern | null)[];
  private lines: Line[] = [];
  private glyphs: Glyph[] = [];
  private boxes: { x: number; y: number; w: number; label: string }[] = [];
  private bodies: Body[] = [];
  private bits: Bit[] = [];
  private blobs: Blob2[] = [];
  private slide: FlatSlide | null = null;
  private number = 0;
  private t = 0;
  private beat = 0;
  private freed = 0;
  private cheer = 0;
  private lean = 0;
  private quakeT = 0;
  /** The way one slide becomes the next. */
  private swap: { kind: Transition; t: number; secs: number; old: HTMLCanvasElement | null } | null = null;
  private other: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;
  private mouse: Mouse = { x: 1700, y: 1200, from: [0, 0], to: [0, 0], t: 0, secs: 1, mode: 'off', glyph: null, body: null, vy: 0, a: 0, menu: null };
  private grabbed = false;
  /** The window that asks, and its runaway button. */
  private ask: { y: number; vy: number; w: number; h: number } | null = null;
  readonly knap: Knap = { x: 0, y: 0, vx: 0, vy: 0, t: 0, loose: false, caught: false, step: 0, squash: 0, face: 1, rest: 0, dodge: 0 };
  /** The black slide at the very end, and how broken it is (0–1). */
  private ending = false;
  private crack = 0;
  private shards: Shard[] = [];
  private broken = -1;
  private snap: HTMLCanvasElement | null = null;
  /** The tips on the notes under the slide. */
  goal = '';
  /** Which letter each computer player is after. */
  private aims = new Map<Runner, { g: Glyph | null; t: number }>();

  constructor(
    parent: HTMLElement,
    private crew: Runner[],
    private films: HTMLCanvasElement[],
    private ev: FlatEvents,
  ) {
    this.canvas.width = W;
    this.canvas.height = H;
    this.canvas.className = 'kf';
    parent.prepend(this.canvas);
    [this.wall, this.wg] = sheet(W, H);
    this.papers = crew.map((r, i) => this.wg.createPattern(wallpaper(r.css, i), 'repeat'));
    // the screen we're inside: lines, and dark corners
    let g: CanvasRenderingContext2D;
    [this.crt, g] = sheet(W / 2, H / 2);
    g.fillStyle = 'rgba(0,0,0,.17)';
    for (let y = 0; y < H / 2; y += 3) g.fillRect(0, y, W / 2, 1);
    const f = g.createRadialGradient(W / 4, H / 4, H / 4, W / 4, H / 4, W / 3.4);
    f.addColorStop(0, 'rgba(0,0,0,0)');
    f.addColorStop(1, 'rgba(0,0,0,.6)');
    g.fillStyle = f;
    g.fillRect(0, 0, W / 2, H / 2);
  }

  dispose(): void {
    this.canvas.remove();
    litCache.clear();
  }

  /** Letters that are still grey. */
  get left(): number {
    let n = 0;
    for (const g of this.glyphs) if (!g.free) n++;
    return n;
  }
  get total(): number {
    return this.glyphs.length;
  }
  get busy(): boolean {
    return this.swap !== null;
  }
  /** How colourful the slide is (0–1). */
  get colour(): number {
    return this.glyphs.length ? 1 - this.left / this.glyphs.length : 0;
  }

  // ═════════════════════════════ slides ═════════════════════════════

  /** The next slide. The first time, the family tumbles in as well. */
  show(slide: FlatSlide, how: Transition): void {
    const first = !this.bodies.length;
    if (!first) this.keep();
    this.slide = slide;
    this.number++;
    this.freed = 0;
    this.cheer = 0;
    this.blobs = [];
    this.wg.fillStyle = GREY;
    this.wg.fillRect(0, 0, W, H);
    this.lines = [];
    this.glyphs = [];
    const g = this.g;
    for (const [n, l] of slide.lines.entries()) {
      const line: Line = { ...l, glyphs: [], dx: 0, vx: 0, phase: n * 1.9 };
      g.font = `400 ${l.size}px ${ARIAL}`;
      const wide = g.measureText(l.text).width;
      [...l.text].forEach((ch, i) => {
        if (ch === ' ') return;
        const x = g.measureText(l.text.slice(0, i)).width;
        const w = g.measureText(l.text.slice(0, i + 1)).width - x;
        const gl: Glyph = { ch, line, x: x - wide / 2, w, free: false, k: 0, css: '', lit: null, hop: 0, vh: 0, beat: Math.random(), blink: rand(1, 5), n: this.glyphs.length };
        line.glyphs.push(gl);
        this.glyphs.push(gl);
      });
      this.lines.push(line);
    }
    // the copies are only good for one slide
    for (const b of this.bodies) if (b.copy) this.puff(b.x, b.y - 80, b.r.css, 14);
    this.bodies = this.bodies.filter((b) => !b.copy);
    if (first) {
      this.bodies = this.crew.map((r, i) => ({ r, film: this.films[i], x: W / 2, y: H / 2, vx: 0, vy: 0, face: i % 2 ? -1 : 1, on: null, coyote: 0, want: 0, sink: 0, step: i * 1.7, spin: 0, squash: 0, copy: false, age: 0, held: false }));
    }
    for (const b of this.bodies) {
      b.held = false;
      b.on = null;
      b.vx = b.vy = 0;
      this.home.set(b, [b.x, b.y]);
    }
    const m = this.mouse;
    m.mode = slide.mouse ? 'wait' : 'off';
    m.t = 0;
    m.secs = 2.6;
    m.menu = null;
    this.grabbed = !slide.grab;
    this.swap = { kind: how, t: 0, secs: how === 'spin' || how === 'zoom' ? 1.05 : 0.95, old: this.other?.[0] ?? null };
    this.ev.sound('whoosh', { vol: 0.8, pitch: how === 'cube' ? 0.6 : 0.9 });
    this.ev.sound('click', { vol: 1 });
  }
  private home = new Map<Body, [number, number]>();
  /** Keep a picture of the slide that's on. */
  private keep(): void {
    this.other ??= sheet(W, H);
    this.paint(this.other[1], 0, 0, false);
  }

  /** Kurt helps: one more letter wakes up. */
  help(): void {
    const grey = this.glyphs.filter((g) => !g.free);
    if (grey.length) this.free(grey[Math.floor(Math.random() * grey.length)], null);
  }

  /** New numbers in a line: 2023 is over. */
  rewrite(line: number, text: string): void {
    const l = this.lines[line];
    [...text].forEach((ch, i) => {
      const g = l?.glyphs[i];
      if (!g || g.ch === ch) return;
      g.ch = ch;
      g.lit = litLetter(ch, l.size, g.css);
      g.k = 0;
      this.puff(this.gx(g), l.top + 50, g.css, 26);
      this.ev.sound('sparkle', { vol: 0.8 });
      this.ev.sound('pop', { vol: 0.8 });
    });
  }

  /** Everything dances. */
  party(secs: number): void {
    this.cheer = secs;
    this.mouse.mode = 'off';
    this.mouse.menu = null;
    this.glyphs.forEach((g, i) => window.setTimeout(() => (g.vh = -620), i * 28));
    for (const g of this.glyphs) this.blobs.push({ x: this.gx(g), y: g.line.top + 50, r: 0, to: 420, css: g.css, t: -Math.random() * 0.5 });
  }

  /** The window that asks whether you'd like to leave. */
  question(): void {
    for (const g of this.glyphs) {
      const x = this.gx(g);
      for (let i = 0; i < 5; i++) this.bit(x + rand(-30, 30), g.line.top + rand(0, 90), g.css || '#ffffff', 'paper', 1.4);
    }
    this.lines = [];
    this.glyphs = [];
    this.mouse.mode = 'off';
    this.ask = { y: -560, vy: 0, w: 860, h: 330 };
    Object.assign(this.knap, { x: W / 2 - 150, y: 0, vx: 0, vy: 0, t: 0, loose: false, caught: false, rest: 0 });
    this.boxes = [
      { x: 90, y: 745, w: 300, label: 'Klik for at tilføje tekst' },
      { x: W - 390, y: 745, w: 300, label: 'Klik for at tilføje tekst' },
    ];
    for (const b of this.bodies) if (b.on !== 'floor') b.on = null;
  }

  /** It's been long enough: the button sits down where it is. */
  giveUp(): void {
    const k = this.knap;
    if (k.caught) return;
    k.loose = true;
    k.t = 99;
  }

  /** Black, and a small white line at the top. */
  finish(): void {
    this.ending = true;
    this.crack = 0;
    this.ask = null;
    this.boxes = [];
    this.bits = [];
    for (const b of this.bodies) b.on = b.y >= FLOOR - 1 ? 'floor' : null;
    this.makeShards();
  }
  get cracked(): number {
    return this.crack;
  }
  /** Kurt can't wait any longer. */
  crackMore(k: number): void {
    this.crack = Math.min(1, this.crack + k);
  }

  /** The screen goes to pieces: behind it is the world. */
  burst(): void {
    this.snap = sheet(W, H)[0];
    const g = this.snap.getContext('2d')!;
    this.paint(g);
    this.cracks(g);
    this.broken = 0;
    for (const s of this.shards) {
      const a = Math.atan2(s.y - 620, s.x - W / 2);
      const p = 500 + Math.random() * 1000;
      s.vx = Math.cos(a) * p;
      s.vy = Math.sin(a) * p - 300;
      s.va = rand(-5, 5);
    }
  }
  get gone(): boolean {
    return this.broken > 1.5;
  }

  // ═════════════════════════════ letters ═════════════════════════════

  private gx(g: Glyph): number {
    return W / 2 + g.line.dx + g.x + g.w / 2;
  }

  private free(g: Glyph, by: Body | null): void {
    if (g.free || this.ending) return;
    g.free = true;
    g.k = 0;
    g.vh = -420;
    const css = by ? by.r.css : this.crew[g.n % this.crew.length].css;
    g.css = css;
    g.lit = litLetter(g.ch, g.line.size, css);
    this.freed++;
    const x = this.gx(g);
    const y = g.line.top + g.line.size * CAP * 0.5;
    this.blobs.push({ x: x + rand(-20, 20), y: y + rand(-20, 20), r: 0, to: 70 + g.line.size * rand(0.7, 1.1), css, t: 0 });
    this.puff(x, y, css, g.line.size > 100 ? 11 : 6);
    this.bits.push({ x, y, vx: 0, vy: 0, a: 0, va: 0, size: g.line.size * 1.5, css: '#ffffff', t: 0, life: 0.35, kind: 'ring' });
    this.ev.sound('coin', { vol: 0.4, pitch: 0.72 * Math.pow(2, TUNE[(this.freed - 1) % TUNE.length] / 12) });
    if (g.line.size > 100) this.ev.sound('pop', { vol: 0.45, pitch: 0.9 + Math.random() * 0.4 });
    this.ev.onFree(by?.r ?? null);
    if (!this.left) this.ev.onClear();
  }

  private puff(x: number, y: number, css: string, n: number): void {
    for (let i = 0; i < n; i++) this.bit(x, y, Math.random() < 0.7 ? css : '#ffffff', Math.random() < 0.3 ? 'star' : 'paper');
  }
  private bit(x: number, y: number, css: string, kind: Bit['kind'], k = 1): void {
    const a = Math.random() * TAU;
    const p = rand(160, 620) * k;
    this.bits.push({ x, y, vx: Math.cos(a) * p, vy: Math.sin(a) * p - 320 * k, a: Math.random() * 6, va: rand(-12, 12), size: rand(9, 21), css, t: 0, life: rand(0.5, 1.1), kind });
  }

  // ═════════════════════════════ playing ═════════════════════════════

  press(r: Runner, btn: Btn): void {
    if (btn !== 'A' && btn !== 'B') return;
    for (const b of this.bodies) if (b.r === r) b.want = 0.13;
  }

  /** The computer plays for somebody. */
  think(r: Runner, dt: number): void {
    const p = r.p;
    const b = this.bodies.find((x) => x.r === r && !x.copy);
    p.move.x = p.move.y = 0;
    p.a = false;
    if (!b || this.swap || b.held) return;
    const lazy = Math.random() < dt * 7;
    if (this.ending) {
      // everybody on their own spot, or they end up in a tower
      p.move.x = clamp((W / 2 + (r.p.index - 1.5) * 330 - b.x) / 70, -1, 1);
      if (b.on && lazy) this.press(r, 'A');
      return;
    }
    if (this.ask) {
      const k = this.knap;
      const dx = k.x - b.x;
      if (k.loose) p.move.x = clamp(dx / 60, -1, 1);
      if (k.loose && Math.abs(dx) < 190 && b.on && lazy) this.press(r, 'A');
      p.a = b.vy < 0;
      return;
    }
    let m = this.aims.get(r);
    if (!m) this.aims.set(r, (m = { g: null, t: 0 }));
    m.t -= dt;
    if (!m.g || m.g.free || m.t <= 0 || !this.glyphs.includes(m.g)) {
      m.t = 1.5;
      let best = 1e9;
      m.g = null;
      for (const g of this.glyphs) {
        if (g.free || [...this.aims].some(([o, a]) => o !== r && a.g === g)) continue;
        const d = Math.abs(this.gx(g) - b.x) + Math.abs(g.line.top - b.y) * 1.3 + Math.random() * 120;
        if (d < best) [best, m.g] = [d, g];
      }
    }
    if (!m.g) return;
    const dx = this.gx(m.g) + m.g.line.vx * 0.15 - b.x;
    const dy = m.g.line.top - b.y;
    p.move.x = Math.abs(dx) > 14 ? clamp(dx / 70, -1, 1) : 0;
    p.a = dy < -60 || Math.abs(dx) > 220;
    if (dy < 30 && b.on && lazy && Math.abs(dx) < 260) this.press(r, 'A');
    if (dy > 40 && b.on && b.on !== 'floor' && Math.abs(dx) < 160) p.move.y = 1;
  }

  /** `beat` runs with the music. */
  update(dt: number, beat: number): void {
    this.t += dt;
    this.beat = beat;
    this.quakeT -= dt;
    if (this.broken >= 0) {
      this.broken += dt;
      for (const s of this.shards) {
        s.vy += 2600 * dt;
        s.dx += s.vx * dt;
        s.dy += s.vy * dt;
        s.a += s.va * dt;
        s.s = Math.max(0.2, s.s - dt * 0.3);
      }
      return;
    }
    this.lean = damp(this.lean, this.slide?.tilt && !this.ending && !this.ask ? Math.sin(this.t * 0.75) * this.slide.tilt : 0, 2.5, dt);
    for (const b of this.blobs) this.grow(b, dt);
    this.blobs = this.blobs.filter((b) => b.r < b.to);
    for (const b of this.bits) {
      b.t += dt;
      b.vy += b.kind === 'ring' ? 0 : 1500 * dt;
      b.x += b.vx * dt;
      b.y += b.vy * dt;
      b.a += b.va * dt;
    }
    this.bits = this.bits.filter((b) => b.t < b.life);
    for (const l of this.lines) {
      const to = l.sway && !this.swap ? Math.sin(this.t * l.sway[1] + l.phase) * l.sway[0] : l.dx;
      l.vx = dt > 0 ? (to - l.dx) / dt : 0;
      if (Math.abs(l.vx) > 420) l.vx = Math.sign(l.vx) * 420;
      l.dx += l.vx * dt;
    }
    for (const g of this.glyphs) {
      g.k = g.free ? Math.min(1, g.k + dt / 0.45) : Math.max(0, g.k - dt / 0.2);
      g.vh += 3300 * dt;
      g.hop += g.vh * dt;
      if (g.hop > 0) {
        g.hop = 0;
        g.vh = 0;
      }
      g.blink -= dt;
      if (g.blink < -0.12) g.blink = rand(1.5, 6);
    }
    if (this.cheer > 0) {
      this.cheer -= dt;
      if (Math.random() < dt * 60) this.bits.push({ x: rand(0, W), y: -20, vx: rand(-60, 60), vy: rand(200, 500), a: 0, va: rand(-9, 9), size: rand(12, 24), css: this.crew[Math.floor(Math.random() * this.crew.length)].css, t: 0, life: 2.4, kind: 'paper' });
    }
    if (this.swap) {
      const s = this.swap;
      s.t += dt / s.secs;
      this.bodies.forEach((b, i) => {
        const k = clamp(s.t, 0, 1);
        const h = this.home.get(b)!;
        const e = ease.inOutSine(k);
        b.x = lerp(h[0], W / 2 + (i - (this.bodies.length - 1) / 2) * 330, e);
        b.y = lerp(h[1], 400, e) - Math.sin(k * Math.PI) * 60;
        b.spin = (b.face > 0 ? 1 : -1) * e * TAU;
      });
      if (s.t >= 1) {
        this.swap = null;
        for (const b of this.bodies) b.spin = 0;
      }
      return;
    }
    if (this.ask) this.question2(dt);
    for (const b of this.bodies) this.move(b, dt);
    this.point(dt);
  }

  private move(b: Body, dt: number): void {
    const p = b.r.p;
    b.age += dt;
    b.want -= dt;
    b.coyote -= dt;
    b.sink -= dt;
    b.squash = Math.max(0, b.squash - dt * 5);
    if (b.held) return;
    let mx = b.copy ? -p.move.x : p.move.x;
    if (Math.abs(mx) < 0.18) mx = 0;
    b.vx = damp(b.vx, mx * RUN, b.on ? 13 : 6.5, dt);
    if (mx) b.face = Math.sign(mx);
    b.step += dt * (3 + Math.abs(b.vx) / 38);
    if (b.on && p.move.y > 0.7 && b.on !== 'floor') {
      b.on = null;
      b.sink = 0.2;
    }
    if (b.want > 0 && (b.on || b.coyote > 0) && b.sink <= 0) {
      b.vy = -JUMP;
      b.on = null;
      b.want = b.coyote = 0;
      b.squash = 0.6;
      this.ev.sound('boing', { vol: 0.16, pitch: 1.5 + b.r.p.index * 0.12 });
    }
    // a short press is a small jump
    if (b.vy < -500 && !p.a && !p.b) b.vy += 4200 * dt;
    const y0 = b.y;
    if (b.on) {
      if (typeof b.on === 'object') b.x += b.on.line.vx * dt;
    } else {
      b.vy = Math.min(1500, b.vy + FALL * dt);
      b.y += b.vy * dt;
      if (Math.abs(b.spin) > 0) b.spin *= Math.exp(-dt * 6);
    }
    b.x = clamp(b.x + b.vx * dt, 46, W - 46);

    // ── what's under the feet? ──
    const under = (x: number, w: number) => b.x + 24 > x - w / 2 && b.x - 24 < x + w / 2;
    if (b.on) {
      const old = b.on;
      if (old === 'floor') return;
      let hit: Glyph | 'box' | null = null;
      if (typeof old === 'object') {
        let near = 1e9;
        for (const g of old.line.glyphs) {
          const d = Math.abs(this.gx(g) - b.x);
          if (under(this.gx(g), g.w) && d < near) [near, hit] = [d, g];
        }
      } else for (const q of this.boxes) if (Math.abs(q.y - b.y) < 2 && under(q.x + q.w / 2, q.w)) hit = 'box';
      if (hit) b.on = hit;
      else {
        b.on = null;
        b.coyote = 0.09;
        b.vy = 0;
      }
      return;
    }
    if (b.vy < 0) {
      // a bump with the head
      for (const g of this.glyphs) {
        const low = g.line.top + g.line.size * CAP;
        if (!g.free && y0 - TALL >= low - 6 && b.y - TALL < low && under(this.gx(g), g.w)) {
          this.free(g, b);
          g.vh = -700;
        }
      }
      return;
    }
    const lands = (top: number) => b.sink <= 0 && y0 <= top + 4 && b.y >= top;
    // on somebody's head
    for (const o of this.bodies) {
      const top = o.y - TALL + 14;
      if (o === b || o.held || Math.abs(o.x - b.x) > 50 || y0 > top + 6 || b.y < top || b.vy < 300) continue;
      b.vy = -JUMP * 1.08;
      b.y = top;
      o.squash = 1;
      this.ev.sound('boing', { vol: 0.35, pitch: 1.1 });
      return;
    }
    let best: Glyph | null = null;
    for (const g of this.glyphs) if (lands(g.line.top) && under(this.gx(g), g.w) && (!best || Math.abs(this.gx(g) - b.x) < Math.abs(this.gx(best) - b.x))) best = g;
    if (best) {
      this.land(b, best.line.top, best);
      // (small letters: everything under both feet)
      for (const g of best.line.glyphs) if (g === best || (best.line.size < 100 && Math.abs(this.gx(g) - b.x) < 66)) this.free(g, b);
      best.vh = Math.min(best.vh, -160);
      return;
    }
    for (const q of this.boxes) if (lands(q.y) && under(q.x + q.w / 2, q.w)) return this.land(b, q.y, 'box');
    if (this.ask && this.ask.vy === 0 && lands(this.ask.y) && under(W / 2, this.ask.w)) return this.land(b, this.ask.y, 'box');
    if (b.y >= FLOOR) this.land(b, FLOOR, 'floor');
  }
  private land(b: Body, y: number, on: Body['on']): void {
    const hard = b.vy;
    b.y = y;
    b.vy = 0;
    b.on = on;
    b.squash = clamp(hard / 1300, 0.2, 1);
    b.spin = 0;
    if (hard > 500) this.ev.onLand(b.r, hard);
    if (this.ending && hard > 500 && this.broken < 0) {
      this.crack = Math.min(1, this.crack + 0.085);
      this.quakeT = 0.18;
      this.ev.sound('crackle', { vol: 0.9, pitch: 0.8 });
      this.ev.sound('thud', { vol: 0.8, pitch: 1.3 });
      for (let i = 0; i < 6; i++) this.bit(b.x, b.y, '#ffffff', 'paper', 0.6);
    }
  }

  // ═════════════════════════════ the mouse pointer ═════════════════════════════

  private point(dt: number): void {
    const m = this.mouse;
    if (m.mode === 'off' || this.ending) return;
    m.t += dt;
    const k = clamp(m.t / m.secs, 0, 1);
    const e = ease.inOutCubic(k);
    if (m.mode !== 'busy') m.a = damp(m.a, 0, 9, dt);
    if (m.menu) {
      const q = m.menu;
      q.t += dt;
      const row = Math.min(2, Math.floor((q.t - 0.5) / 0.32));
      if (row !== q.row) {
        q.row = row;
        this.ev.sound('click', { vol: 0.5, pitch: 1.3 });
      }
      if (q.t > 1.7) {
        m.menu = null;
        this.copy(q.r);
      }
    }
    if (m.mode === 'wait') {
      m.x += Math.sin(this.t * 1.7) * 26 * dt;
      m.y += Math.cos(this.t * 2.3) * 26 * dt;
      if (k < 1) return;
      m.t = 0;
      m.from = [m.x, m.y];
      if (!this.grabbed && this.t > 1) {
        const grown = this.bodies.filter((b) => b.r.p.team === 'adults' && !b.copy);
        if (grown.length) {
          this.grabbed = true;
          m.body = grown[Math.floor(Math.random() * grown.length)];
          m.mode = 'fetch';
          m.secs = 0.7;
          return;
        }
      }
      const some = this.glyphs.filter((g) => g.free && g.k >= 1 && !this.bodies.some((b) => b.on === g));
      if (!some.length) {
        m.secs = 0.6;
        return;
      }
      m.glyph = some[Math.floor(Math.random() * some.length)];
      m.mode = 'go';
      m.secs = 0.85;
    } else if (m.mode === 'go') {
      const g = m.glyph!;
      m.to = [this.gx(g) + 6, g.line.top + g.line.size * 0.4];
      m.x = lerp(m.from[0], m.to[0], e);
      m.y = lerp(m.from[1], m.to[1], e) - Math.sin(k * Math.PI) * 60;
      if (k >= 1) {
        m.mode = 'aim';
        m.t = 0;
        m.secs = 0.42;
      }
    } else if (m.mode === 'aim') {
      const g = m.glyph!;
      m.x = this.gx(g) + 6;
      if (k >= 1) {
        if (g.free) {
          g.free = false;
          g.vh = 0;
          this.ev.sound('click', { vol: 1.1, pitch: 0.8 });
          this.ev.sound('svup', { vol: 0.35, pitch: 0.6 });
          this.bits.push({ x: this.gx(g), y: g.line.top + 50, vx: 0, vy: 0, a: 0, va: 0, size: 150, css: '#9a9a9a', t: 0, life: 0.4, kind: 'ring' });
          this.blobs.push({ x: this.gx(g), y: g.line.top + g.line.size * 0.36, r: 0, to: g.line.size * 0.9, css: '', t: 0 });
          this.undone++;
        }
        m.mode = 'wait';
        m.t = 0;
        m.secs = this.slide!.mouse;
      }
    } else if (m.mode === 'fetch') {
      const b = m.body!;
      m.x = lerp(m.from[0], b.x + 10, e);
      m.y = lerp(m.from[1], b.y - 90, e);
      if (k >= 1) {
        m.mode = 'drag';
        m.t = 0;
        m.secs = 2.3;
        m.from = [m.x, m.y];
        b.held = true;
        b.on = null;
        this.ev.sound('click', { vol: 1 });
        this.ev.sound('meow', { vol: 0.25, pitch: 0.6 });
        this.ev.onGrab(b.r);
      }
    } else if (m.mode === 'drag') {
      const b = m.body!;
      const u = ease.inOutSine(clamp(k * 1.6, 0, 1));
      m.x = lerp(m.from[0], W / 2, u) + Math.sin(k * 22) * 240 * Math.sin(k * Math.PI);
      m.y = lerp(m.from[1], 340, u) + Math.cos(k * 17) * 60 * Math.sin(k * Math.PI);
      b.x = m.x - 10;
      b.y = m.y + 92;
      b.step += dt * 20;
      if (k >= 1) {
        b.held = false;
        b.vx = 0;
        b.vy = -300;
        m.body = null;
        m.mode = 'wait';
        m.t = 0;
        m.secs = this.slide!.mouse;
      }
    } else if (m.mode === 'busy') {
      m.vy += 2200 * dt;
      m.y = Math.min(FLOOR - 40, m.y + m.vy * dt);
      if (m.y >= FLOOR - 40) m.vy = 0;
      m.a = damp(m.a, 2.2, 7, dt);
      if (k >= 1) {
        m.mode = 'wait';
        m.t = 0;
        m.secs = 1.4;
      }
      return;
    }
    // somebody jumps on it
    for (const b of this.bodies) {
      if (b.held || b.vy < 200 || Math.abs(b.x - m.x - 30) > 74 || b.y < m.y - 14 || b.y - b.vy * dt * 1.5 > m.y + 70) continue;
      if (m.body) m.body.held = false;
      m.body = null;
      m.mode = 'busy';
      m.t = 0;
      m.secs = 5.2;
      m.vy = -200;
      b.vy = -JUMP * 0.95;
      b.y = m.y - 16;
      this.puff(m.x + 20, m.y, '#ffffff', 12);
      this.ev.sound('slap', { vol: 0.9 });
      this.ev.sound('boing', { vol: 0.6, pitch: 0.8 });
      this.ev.onStun(b.r);
      if (!b.copy && !this.bodies.some((x) => x.copy && x.r === b.r)) m.menu = { r: b, t: 0, row: -1 };
      return;
    }
  }
  /** How many letters it has painted grey again. */
  undone = 0;

  /** Cut, copy … paste. */
  private copy(b: Body): void {
    const c: Body = { ...b, x: clamp(b.x + (b.x > W / 2 ? -190 : 190), 60, W - 60), y: b.y - 40, vx: 0, vy: -700, on: null, copy: true, age: 0, held: false, want: 0 };
    this.bodies.push(c);
    this.puff(c.x, c.y - 80, b.r.css, 24);
    this.bits.push({ x: c.x, y: c.y - 80, vx: 0, vy: 0, a: 0, va: 0, size: 300, css: b.r.css, t: 0, life: 0.5, kind: 'ring' });
    this.ev.sound('click', { vol: 1 });
    this.ev.sound('join', { vol: 0.9, pitch: 1.2 });
    this.ev.onCopy(b.r);
  }

  // ═════════════════════════════ the button that runs away ═════════════════════════════

  private question2(dt: number): void {
    const a = this.ask!;
    const k = this.knap;
    const rest = 330;
    if (a.y < rest || a.vy !== 0) {
      a.vy += 3400 * dt;
      a.y += a.vy * dt;
      if (a.y >= rest) {
        a.y = rest;
        const bang = a.vy > 500;
        a.vy = bang ? -a.vy * 0.24 : 0;
        if (bang) {
          this.quakeT = 0.25;
          this.ev.sound('thud', { vol: 1.2, pitch: 0.7 });
          this.ev.sound('error', { vol: 0.8 });
        }
      }
    }
    k.t += dt;
    k.squash = Math.max(0, k.squash - dt * 4);
    const seat = [W / 2 - 150, a.y + 292] as const;
    if (!k.loose) {
      [k.x, k.y] = seat;
      const near = this.bodies.some((b) => Math.hypot(b.x - k.x, b.y - k.y) < 230);
      if (a.vy === 0 && a.y === rest && k.t > (near ? 1.6 : 2.6)) {
        k.loose = true;
        k.t = 0;
        k.vy = -900;
        k.vx = 260;
        this.ev.sound('squeak', { vol: 0.8, pitch: 1.4 });
      }
      return;
    }
    if (k.caught) return;
    // ── it runs from whoever is nearest; when it gets tired it's easy ──
    const tired = clamp((k.t - 8) / 9, 0, 1);
    let near: Body | null = null;
    for (const b of this.bodies) if (!near || Math.abs(b.x - k.x) < Math.abs(near.x - k.x)) near = b;
    const ground = k.y >= FLOOR;
    if (near) {
      const d = near.x - k.x;
      let dir = d > 0 ? -1 : 1;
      const wall = dir < 0 ? k.x - 130 : W - 130 - k.x;
      if (wall < 130 && Math.abs(d) < 420) dir = -dir;
      const scared = Math.abs(d) < 520;
      const top = lerp(500, 90, tired) * (scared ? 1 : 0.35);
      k.vx = damp(k.vx, dir * top, ground ? 7 : 2, dt);
      k.face = Math.sign(k.vx) || 1;
      k.rest -= dt;
      // over their heads
      if (ground && Math.abs(d) < 210 && Math.sign(d) === dir && k.rest <= 0 && tired < 0.95) {
        k.vy = -lerp(1150, 700, tired);
        k.vx = dir * lerp(560, 200, tired);
        k.rest = lerp(0.9, 2.4, tired);
        this.ev.sound('squeak', { vol: 0.5, pitch: 1.5 + Math.random() * 0.4 });
      }
    }
    // somebody is on the way down on top of it: out from under them (not every time, and less and less)
    k.dodge -= dt;
    const above = this.bodies.find((b) => b.vy > 40 && Math.abs(b.x - k.x) < 170 && b.y < k.y - 80 && b.y > k.y - 430);
    if (above && ground && k.dodge <= 0) {
      k.dodge = 0.55;
      if (Math.random() > 0.12 + tired) {
        const out = k.x < 420 ? 1 : k.x > W - 420 ? -1 : k.x > above.x ? 1 : -1;
        k.vx = out * 2100;
        k.squash = 0.6;
        k.face = out;
        k.rest = Math.max(k.rest, 0.25);
        this.ev.sound('squeak', { vol: 0.6, pitch: 1.9 });
        for (let i = 0; i < 5; i++) this.bit(k.x, FLOOR - 6, '#bdbdbd', 'paper', 0.45);
      }
    }
    k.vy += FALL * dt;
    k.x = clamp(k.x + k.vx * dt, 110, W - 110);
    k.y += k.vy * dt;
    if (k.y >= FLOOR) {
      k.y = FLOOR;
      k.vy = 0;
    }
    k.step += Math.abs(k.vx) * dt * 0.05;
    // ── caught? ──
    for (const b of this.bodies) {
      const top = k.y - 88;
      const over = Math.abs(b.x - k.x) < 122;
      const onTop = over && b.vy > 100 && b.y >= top && b.y - b.vy * dt <= top + 26;
      if (onTop || (tired >= 0.95 && over && Math.abs(b.y - k.y) < 90)) {
        k.caught = true;
        k.squash = 1;
        b.y = top + 20;
        b.vy = 0;
        b.on = 'box';
        this.boxes.push({ x: k.x - 110, y: top + 20, w: 220, label: '' });
        for (let i = 0; i < 40; i++) this.bit(k.x, top, this.crew[i % this.crew.length].css, i % 3 ? 'paper' : 'star', 1.3);
        this.ev.sound('click', { vol: 1.4, pitch: 0.7 });
        this.ev.sound('squeak', { vol: 0.8, pitch: 0.8 });
        this.ev.onCaught(b.r);
        return;
      }
    }
  }

  // ═════════════════════════════ pieces ═════════════════════════════

  private makeShards(): void {
    const [cx, cy] = [W / 2, 620];
    const SPOKES = 13;
    const rings = [0, 150, 340, 600, 920, 1500];
    const at = rings.map((r, i) => Array.from({ length: SPOKES }, (_, j) => {
      const a = (j / SPOKES) * TAU + (i % 2 ? TAU / SPOKES / 2 : 0) + rand(-0.12, 0.12);
      const d = i ? r * rand(0.86, 1.14) : 0;
      return [cx + Math.cos(a) * d, cy + Math.sin(a) * d] as [number, number];
    }));
    this.shards = [];
    for (let i = 0; i < rings.length - 1; i++) for (let j = 0; j < SPOKES; j++) {
      const n = (j + 1) % SPOKES;
      const p: [number, number][] = i ? [at[i][j], at[i][n], at[i + 1][n], at[i + 1][j]] : [at[0][0], at[1][j], at[1][n]];
      const x = p.reduce((s, q) => s + q[0], 0) / p.length;
      const y = p.reduce((s, q) => s + q[1], 0) / p.length;
      this.shards.push({ p, x, y, dx: 0, dy: 0, vx: 0, vy: 0, a: 0, va: 0, s: 1, ring: i });
    }
  }
  private cracks(g: CanvasRenderingContext2D): void {
    const reach = this.crack * 5.4;
    g.lineJoin = 'round';
    for (const s of this.shards) {
      const k = clamp(reach - s.ring, 0, 1);
      if (k <= 0) continue;
      const p = s.p;
      const [a, b] = p.length === 3 ? [p[0], p[1]] : [p[0], p[3]];
      g.beginPath();
      g.moveTo(a[0], a[1]);
      g.lineTo(lerp(a[0], b[0], k), lerp(a[1], b[1], k));
      if (k > 0.75 && p.length === 4) {
        g.moveTo(p[3][0], p[3][1]);
        g.lineTo(p[2][0], p[2][1]);
      }
      // colour shines in through the cracks
      g.strokeStyle = this.crew[(s.ring + this.shards.indexOf(s)) % this.crew.length].css;
      g.globalAlpha = 0.75;
      g.lineWidth = 13;
      g.stroke();
      g.globalAlpha = 1;
      g.strokeStyle = '#fff';
      g.lineWidth = 4.5;
      g.stroke();
    }
  }

  // ═════════════════════════════ drawing ═════════════════════════════

  private grow(b: Blob2, dt: number): void {
    b.t += dt;
    if (b.t < 0) return;
    b.r = Math.min(b.to, b.to * ease.outCubic(clamp(b.t / 0.5, 0, 1)) + 1);
    const g = this.wg;
    g.beginPath();
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * TAU;
      const r = b.r * (1 + 0.09 * Math.sin(a * 3 + b.x) + 0.06 * Math.sin(a * 7 + b.y));
      g.lineTo(b.x + Math.cos(a) * r, b.y + Math.sin(a) * r);
    }
    g.fillStyle = b.css ? (this.papers[this.crew.findIndex((r) => r.css === b.css)] ?? b.css) : GREY;
    g.fill();
  }

  draw(): void {
    const g = this.g;
    g.setTransform(1, 0, 0, 1, 0, 0);
    if (this.broken >= 0) {
      g.clearRect(0, 0, W, H);
      if (!this.snap) return;
      const fade = clamp(2.4 - this.broken * 1.7, 0, 1);
      for (const s of this.shards) {
        g.save();
        g.globalAlpha = fade;
        g.translate(s.x + s.dx, s.y + s.dy);
        g.rotate(s.a);
        g.scale(s.s, s.s * Math.cos(s.a * 0.7));
        g.translate(-s.x, -s.y);
        g.beginPath();
        for (const q of s.p) g.lineTo(q[0], q[1]);
        g.closePath();
        g.clip();
        g.drawImage(this.snap, 0, 0);
        g.restore();
      }
      return;
    }
    const s = this.swap;
    if (!s) {
      const q = this.quakeT > 0 ? this.quakeT * 60 : 0;
      this.paint(g, rand(-q, q), rand(-q, q));
      if (this.ending) this.cracks(g);
      return;
    }
    // ── from one slide to the next, the way it was done in 1997 ──
    this.fresh ??= sheet(W, H);
    this.paint(this.fresh[1], 0, 0, false);
    const now = this.fresh[0];
    const k = clamp(s.t, 0, 1);
    if (s.kind === 'cube') {
      const e = ease.inOutCubic(k);
      const a = (e * Math.PI) / 2;
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      this.side(g, s.old ?? now, 0, W * (1 - e), Math.cos(a), 1);
      this.side(g, now, W * (1 - e), W, 1, Math.sin(a));
    } else {
      g.drawImage(s.old ?? now, 0, 0);
      if (s.kind === 'blocks') {
        for (let y = 0; y < 9; y++) for (let x = 0; x < 16; x++) {
          const d = ((x * 7 + y * 13) % 11) / 11;
          const q = clamp((k * 1.7 - d * 0.7) / 0.6, 0, 1);
          if (q <= 0) continue;
          const [w, h] = [120 * ease.outCubic(q), 120];
          g.drawImage(now, x * 120, y * 120, w, h, x * 120, y * 120, w, h);
        }
      } else {
        const e = ease.outCubic(k);
        if (s.kind === 'zoom') {
          g.fillStyle = '#000';
          g.fillRect(0, 0, W, H);
        }
        g.save();
        g.translate(W / 2, H / 2);
        g.rotate((1 - e) * -TAU * 2);
        g.scale(Math.max(0.01, e), Math.max(0.01, e));
        g.drawImage(now, -W / 2, -H / 2);
        g.restore();
      }
    }
    for (const b of this.bodies) this.sticker(g, b, s.kind === 'zoom' ? lerp(0.05, 1, ease.outBack(k)) : 1);
  }
  private fresh: [HTMLCanvasElement, CanvasRenderingContext2D] | null = null;

  /** One side of a turning cube, in strips: `a` and `b` = how tall its left and right edges are. */
  private side(g: CanvasRenderingContext2D, img: HTMLCanvasElement, x0: number, x1: number, a: number, b: number): void {
    const n = 40;
    for (let i = 0; i < n; i++) {
      const h = lerp(lerp(0.72, 1, a), lerp(0.72, 1, b), i / n) * H;
      const w = (x1 - x0) / n;
      g.drawImage(img, (i / n) * W, 0, W / n, H, x0 + i * w, (H - h) / 2, w + 1, h);
    }
  }

  /** The whole slide. */
  private paint(g: CanvasRenderingContext2D, ox = 0, oy = 0, people = true): void {
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalAlpha = 1;
    if (this.ending) {
      g.fillStyle = '#000';
      g.fillRect(0, 0, W, H);
      g.fillStyle = '#fff';
      g.font = `400 34px ${ARIAL}`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillText(T.theEnd, W / 2 + ox, 345 + oy);
      this.notes(g, '#0c0c0c');
      for (const b of this.bodies) this.sticker(g, b);
      this.drawBits(g);
      return;
    }
    if (this.lean || ox || oy) {
      g.fillStyle = '#0b0b0b';
      g.fillRect(0, 0, W, H);
      const s = 1 + Math.abs(this.lean) * 0.55;
      g.translate(W / 2 + ox, H / 2 + oy);
      g.rotate(this.lean);
      g.scale(s, s);
      g.translate(-W / 2, -H / 2);
    }
    g.drawImage(this.wall, 0, 0);
    // what a slide always has at the bottom
    g.fillStyle = '#8d8d8d';
    g.font = `400 25px ${ARIAL}`;
    g.textAlign = 'left';
    g.textBaseline = 'alphabetic';
    g.fillText('31-12-2023', 66, 968);
    g.textAlign = 'right';
    g.fillText(String(this.number), W - 66, 968);
    this.notes(g, '#3b3b3b');
    for (const q of this.boxes) {
      if (!q.label) continue;
      g.setLineDash([12, 9]);
      g.lineWidth = 3;
      g.strokeStyle = '#a5a5a5';
      g.strokeRect(q.x, q.y, q.w, 74);
      g.setLineDash([]);
      g.fillStyle = '#a5a5a5';
      g.font = `400 26px ${ARIAL}`;
      g.textAlign = 'center';
      g.fillText(q.label, q.x + q.w / 2, q.y + 46);
    }
    for (const l of this.lines) {
      g.font = `400 ${l.size}px ${ARIAL}`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      g.fillStyle = '#fff';
      for (const c of l.glyphs) if (c.k < 0.5) g.fillText(c.ch, this.gx(c), l.top + l.size * CAP + c.hop);
      for (const c of l.glyphs) if (c.k >= 0.5 || c.free) this.letter(g, c);
    }
    if (this.ask) this.drawAsk(g);
    if (people) for (const b of this.bodies) this.sticker(g, b);
    this.drawMouse(g);
    this.drawBits(g);
    g.setTransform(1, 0, 0, 1, 0, 0);
    // we're inside an old screen – less and less
    const old = this.ask ? 0.25 : 1 - this.colour * 0.85;
    g.globalAlpha = old;
    g.drawImage(this.crt, 0, 0, W, H);
    g.globalAlpha = 1;
  }

  private notes(g: CanvasRenderingContext2D, css: string): void {
    g.fillStyle = css;
    g.fillRect(-200, FLOOR, W + 400, H - FLOOR + 200);
    g.fillStyle = '#8d8d8d';
    g.fillRect(-200, FLOOR, W + 400, 3);
    g.textBaseline = 'alphabetic';
    g.font = `400 25px ${ARIAL}`;
    g.textAlign = 'left';
    g.fillText(T.notes, 66, 1047);
    if (this.goal) {
      g.font = '700 50px Fredoka, sans-serif';
      g.textAlign = 'center';
      g.lineWidth = 14;
      g.lineJoin = 'round';
      g.strokeStyle = '#1b0f3d';
      g.strokeText(this.goal, W / 2, 1055);
      g.fillStyle = '#ffe14d';
      g.fillText(this.goal, W / 2, 1055);
    }
    if (this.glyphs.length && !this.ending) {
      const text = `${this.total - this.left} / ${this.total}`;
      g.font = '700 46px Fredoka, sans-serif';
      g.textAlign = 'right';
      g.fillStyle = '#fff';
      g.fillText(text, W - 66, 1053);
    }
  }

  private letter(g: CanvasRenderingContext2D, c: Glyph): void {
    if (!c.lit) return;
    const l = c.line;
    const [x, cap] = [this.gx(c), l.size * CAP];
    const k = c.free ? ease.outElastic(c.k) : c.k;
    // it dances to the music
    const b = this.beat * Math.PI + c.n * 0.7;
    const up = c.free ? Math.abs(Math.sin(b)) * l.size * 0.055 : 0;
    const s = Math.max(0.05, 0.4 + 0.6 * k);
    g.save();
    g.translate(x, l.top + cap + c.hop - up);
    g.rotate(Math.sin(b) * 0.055);
    g.scale(s * (1 + 0.05 * Math.sin(b * 2)), s * (1 - 0.06 * Math.sin(b * 2)));
    g.drawImage(c.lit, -c.lit.width / 2, -cap / 2 - c.lit.height / 2);
    if (l.size > 60) this.eyes(g, c, x, -cap * 0.62, l.size * (l.size > 100 ? 0.085 : 0.095));
    g.restore();
  }
  /** Two eyes that look at whoever is closest. */
  private eyes(g: CanvasRenderingContext2D, c: Glyph, x: number, y: number, r: number): void {
    let [dx, dy, best] = [0, 1, 1e9];
    for (const b of this.bodies) {
      const d = Math.hypot(b.x - x, b.y - 80 - c.line.top);
      if (d < best && d > 1) [dx, dy, best] = [(b.x - x) / d, (b.y - 80 - c.line.top) / d, d];
    }
    const shut = c.blink < 0;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * r * 1.08, y, r, shut ? r * 0.15 : r * 1.12, 0, 0, TAU);
      g.fillStyle = '#fff';
      g.fill();
      g.lineWidth = r * 0.26;
      g.strokeStyle = '#1b0f3d';
      g.stroke();
      if (shut) continue;
      g.beginPath();
      g.arc(s * r * 1.08 + dx * r * 0.4, y + dy * r * 0.42, r * 0.5, 0, TAU);
      g.fillStyle = '#1b0f3d';
      g.fill();
    }
  }

  private sticker(g: CanvasRenderingContext2D, b: Body, size = 1): void {
    let f = F.stand;
    if (b.held) f = F.help;
    else if (this.cheer > 0 && b.on) f = F.cheer + (Math.floor(this.beat * 2 + b.r.p.index) % 2);
    else if (this.swap || !b.on) f = b.vy < 120 ? F.jump : F.fall;
    else if (Math.abs(b.vx) > 70) f = Math.floor(b.step) % 8;
    const hop = b.on && typeof b.on === 'object' ? b.on.hop : 0;
    const q = Math.sin(b.squash * Math.PI * 0.5) * 0.17;
    const stretch = b.on ? 0 : clamp(Math.abs(b.vy) / 1500, 0, 1) * 0.1;
    g.save();
    g.translate(b.x, b.y + hop);
    if (b.spin || b.held) {
      g.translate(0, -TALL * 0.55);
      g.rotate(b.held ? Math.sin(b.step) * 0.28 : b.spin);
      g.translate(0, TALL * 0.55);
    }
    g.scale(b.face * size * (1 + q - stretch), size * (1 - q + stretch));
    g.drawImage(b.film, f * FRAME, 0, FRAME, FRAME, -SHOWN / 2, -SHOWN * FEET, SHOWN, SHOWN);
    g.restore();
    if (size < 0.95) return;
    if (b.held || (b.copy && b.age < 1.2)) {
      g.setLineDash([11, 8]);
      g.lineDashOffset = -this.t * 60;
      g.lineWidth = 3;
      g.strokeStyle = '#fff';
      g.strokeRect(b.x - 66, b.y - TALL - 26, 132, TALL + 34);
      g.setLineDash([]);
    }
    g.font = `700 27px Fredoka, sans-serif`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    g.lineWidth = 8;
    g.strokeStyle = '#1b0f3d';
    const name = b.copy ? `${b.r.p.name} (kopi)` : b.r.p.name;
    g.strokeText(name, b.x, b.y + hop - TALL - 26);
    g.fillStyle = shade(b.r.css, '#ffffff', 0.45);
    g.fillText(name, b.x, b.y + hop - TALL - 26);
  }

  private drawMouse(g: CanvasRenderingContext2D): void {
    const m = this.mouse;
    if (m.mode === 'off') return;
    if (m.mode === 'aim' && m.glyph) {
      const c = m.glyph;
      g.setLineDash([12, 8]);
      g.lineDashOffset = -this.t * 70;
      g.lineWidth = 4;
      g.strokeStyle = '#fff';
      g.strokeRect(this.gx(c) - c.w / 2 - 8, c.line.top - 14, c.w + 16, c.line.size * CAP + 28);
      g.setLineDash([]);
    }
    g.save();
    g.translate(m.x, m.y);
    g.rotate(m.a);
    const press = m.mode === 'aim' && m.t > m.secs - 0.12 ? 0.86 : 1;
    g.scale(press, press);
    g.lineJoin = 'round';
    g.lineWidth = 9;
    g.strokeStyle = '#000';
    g.stroke(ARROW);
    g.fillStyle = '#fff';
    g.fill(ARROW);
    g.restore();
    if (m.mode === 'busy') {
      g.save();
      g.translate(m.x - 40, m.y - 130);
      g.rotate(Math.floor(this.t * 1.6) * Math.PI + ease.inOutCubic((this.t * 1.6) % 1) * Math.PI);
      g.font = '74px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('⏳', 0, 0);
      g.restore();
    } else if (m.mode === 'aim') {
      // what it's about to do
      g.fillStyle = '#f2f2f2';
      g.strokeStyle = '#6d6d6d';
      g.lineWidth = 2;
      g.fillRect(m.x + 70, m.y + 130, 150, 46);
      g.strokeRect(m.x + 70, m.y + 130, 150, 46);
      g.fillStyle = '#1c1c1c';
      g.font = `400 29px ${ARIAL}`;
      g.textAlign = 'left';
      g.textBaseline = 'middle';
      g.fillText(T.undo, m.x + 88, m.y + 154);
    }
    if (m.menu) {
      const x = clamp(m.x + 110, 40, W - 330);
      const y = clamp(m.y - 250, 210, 700);
      g.fillStyle = '#ececec';
      g.strokeStyle = '#6d6d6d';
      g.lineWidth = 2;
      g.shadowColor = 'rgba(0,0,0,.5)';
      g.shadowBlur = 20;
      g.fillRect(x, y, 280, 198);
      g.shadowBlur = 0;
      g.strokeRect(x, y, 280, 198);
      T.menu.forEach((s, i) => {
        if (i === m.menu!.row) {
          g.fillStyle = '#2f6fde';
          g.fillRect(x + 4, y + 8 + i * 61, 272, 60);
        }
        g.fillStyle = i === m.menu!.row ? '#fff' : '#1c1c1c';
        g.font = `400 36px ${ARIAL}`;
        g.textAlign = 'left';
        g.textBaseline = 'middle';
        g.fillText(s, x + 28, y + 40 + i * 61);
      });
    }
  }

  private drawAsk(g: CanvasRenderingContext2D): void {
    const a = this.ask!;
    const k = this.knap;
    const x = W / 2 - a.w / 2;
    g.save();
    g.shadowColor = 'rgba(0,0,0,.5)';
    g.shadowBlur = 46;
    g.shadowOffsetY = 16;
    g.fillStyle = '#ececec';
    g.fillRect(x, a.y, a.w, a.h);
    g.restore();
    g.fillStyle = '#3c4043';
    g.fillRect(x, a.y, a.w, 58);
    g.fillStyle = '#fff';
    g.font = `400 30px ${ARIAL}`;
    g.textAlign = 'left';
    g.textBaseline = 'middle';
    g.fillText(T.closeBar, x + 22, a.y + 31);
    g.fillText('✕', x + a.w - 46, a.y + 31);
    g.fillStyle = '#1c1c1c';
    g.font = `400 50px ${ARIAL}`;
    g.textAlign = 'center';
    g.fillText(T.closeAsk, W / 2, a.y + 134);
    this.button(g, W / 2 + 150, a.y + 292, T.no, 0, false);
    if (k.loose) {
      // where it used to be
      g.setLineDash([10, 8]);
      g.lineWidth = 3;
      g.strokeStyle = '#9a9a9a';
      g.strokeRect(W / 2 - 150 - 110, a.y + 204, 220, 88);
      g.setLineDash([]);
    }
    if (k.loose) {
      // little legs
      const run = k.step;
      g.lineWidth = 11;
      g.lineCap = 'round';
      g.strokeStyle = '#1c1c1c';
      for (const s of [-1, 1]) {
        const q = k.y < FLOOR ? 0.6 * s : Math.sin(run * 1.7 + (s > 0 ? Math.PI : 0)) * (k.caught ? 0 : 0.85);
        const hip = [k.x + s * 48, k.y - 34];
        g.beginPath();
        g.moveTo(hip[0], hip[1]);
        g.lineTo(hip[0] + Math.sin(q) * 30, hip[1] + Math.cos(q) * 30);
        g.lineTo(hip[0] + Math.sin(q) * 30 + k.face * 13, hip[1] + Math.cos(q) * 30);
        g.stroke();
      }
      g.lineCap = 'butt';
    }
    this.button(g, k.x, k.y - (k.loose ? 28 : 0), T.yes, k.squash, k.loose);
  }
  private button(g: CanvasRenderingContext2D, x: number, y: number, text: string, squash: number, alive: boolean): void {
    const [w, h] = [220 * (1 + squash * 0.14), 88 * (1 - squash * 0.4)];
    g.fillStyle = alive && this.knap.caught ? '#ffe14d' : '#fff';
    g.strokeStyle = alive ? '#2f6fde' : '#7b7b7b';
    g.lineWidth = alive ? 7 : 3;
    g.fillRect(x - w / 2, y - h, w, h);
    g.strokeRect(x - w / 2, y - h, w, h);
    g.fillStyle = '#1c1c1c';
    g.font = `400 44px ${ARIAL}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    const side = alive ? -this.knap.face * 42 : 0;
    g.fillText(text, x + side, y - h / 2 + 2);
    if (!alive) return;
    const k = this.knap;
    const tired = clamp((k.t - 8) / 9, 0, 1);
    for (const s of [-1, 1]) {
      const ex = x + k.face * 48 + s * 19;
      g.beginPath();
      g.arc(ex, y - h * 0.58, 15, 0, TAU);
      g.fillStyle = '#fff';
      g.fill();
      g.lineWidth = 4;
      g.strokeStyle = '#1c1c1c';
      g.stroke();
      g.beginPath();
      g.arc(ex - k.face * 6, y - h * 0.56, 6.5, 0, TAU);
      g.fillStyle = '#1c1c1c';
      g.fill();
      if (tired > 0.4) {
        // heavy eyelids
        g.fillStyle = '#d4d4d4';
        g.fillRect(ex - 16, y - h * 0.58 - 16, 32, 15 * tired);
      }
    }
    if (tired > 0.25 && !k.caught) for (let i = 0; i < 3; i++) {
      const q = (this.t * 1.6 + i / 3) % 1;
      g.beginPath();
      g.arc(x - k.face * (90 + q * 46), y - h - 6 - Math.sin(q * Math.PI) * 34, 6 * (1 - q) + 2, 0, TAU);
      g.fillStyle = '#7fd0ff';
      g.fill();
    }
  }

  private drawBits(g: CanvasRenderingContext2D): void {
    for (const b of this.bits) {
      const k = b.t / b.life;
      g.globalAlpha = b.kind === 'ring' ? 1 - k : Math.min(1, (1 - k) * 3);
      if (b.kind === 'ring') {
        g.beginPath();
        g.arc(b.x, b.y, b.size * ease.outCubic(k), 0, TAU);
        g.lineWidth = 16 * (1 - k) + 1;
        g.strokeStyle = b.css;
        g.stroke();
        continue;
      }
      g.fillStyle = b.css;
      if (b.kind === 'star') {
        star(g, b.x, b.y, b.size, b.a);
        g.fill();
        continue;
      }
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.a);
      g.fillRect(-b.size / 2, -b.size * 0.3 * Math.abs(Math.cos(b.a * 1.7)) - 1, b.size, b.size * 0.6 * Math.abs(Math.cos(b.a * 1.7)) + 2);
      g.restore();
    }
    g.globalAlpha = 1;
  }

  /** Where somebody is on the screen (for texts). */
  where(r: Runner): { x: number; y: number } {
    const b = this.bodies.find((q) => q.r === r && !q.copy);
    return b ? { x: b.x, y: b.y - TALL } : { x: W / 2, y: H / 2 };
  }
}
