import { CONFIG, type TeamId } from '../config.ts';
import { DYBDE_TEKST } from '../content/dybde.ts';
import type { Show } from '../engine/show.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { FONT_FUN } from '../engine/textures.ts';
import { clamp, ease, lerp } from '../engine/util.ts';
import type { Figure } from '../figures/figure.ts';
import { cutOut } from '../figures/portrait.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The last flat picture of the evening: "2D", with Kurt in the middle, and the
//  family as stickers with a pump for each team. The more air he gets, the
//  larger the circle he is. Everything is drawn on one 1920 × 1080 canvas, which
//  hangs on the rubber sheet in gfx/skin.ts.
// ─────────────────────────────────────────────────────────────────────────────

const W = 1920;
const H = 1080;
const TAU = Math.PI * 2;
/** Kurt's drawing (see ui/kurt.ts): its own pixels → the picture's. */
const S = 2.35;
/** He stands above his own speech bubble until the pumps are there. */
const HIGH = 812;
const FLOOR = 905;
const smooth = (a: number, b: number, v: number) => {
  const t = clamp((v - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const mix = (a: string, b: string, k: number) => {
  const n = (h: string, i: number) => parseInt(h.slice(1 + i * 2, 3 + i * 2), 16);
  return `rgb(${[0, 1, 2].map((i) => Math.round(lerp(n(a, i), n(b, i), k))).join(',')})`;
};

/** How a sticker stands: with the handle up, pushing it down, resting. */
const POSES: ((f: Figure) => number)[] = [
  (f) => {
    f.pose({ a0: [0.05, 0.22], a1: [-0.05, 0.22] });
    return 0.35;
  },
  (f) => {
    f.pose({ a0: [-2.7, 0.28], a1: [-2.7, 0.28], y: 0.06, hx: -0.12 });
    f.mood('effort', 60);
    return 0.45;
  },
  (f) => {
    f.pose({ a0: [-0.75, 0.05], a1: [-0.75, 0.05], rx: 0.4, y: -0.03, l0: [-0.5, 0.12], l1: [0.1, 0.12], hx: 0.05 });
    f.mood('effort', 60);
    return 0.6;
  },
  (f) => {
    f.pose({ a0: [-2.85, 0.5], a1: [-2.85, 0.5], y: 0.16, l0: [0.2, 0.16], l1: [-0.2, 0.16], hx: -0.15 });
    f.mood('happy', 60);
    return 0.2;
  },
];
const FRAME = 300;

interface Crew {
  team: TeamId;
  color: string;
  side: -1 | 1;
  /** The stickers, and how long ago each began to push. */
  strips: HTMLCanvasElement[];
  since: number[];
  push: number;
  /** Lumps of air on their way through the hose, 0–1. */
  lumps: number[];
}

export class Pancake {
  readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  /** How much air Kurt has got, 0–1 (and a little more). */
  air = 0;
  /** What's drawn: it follows `air` like rubber. */
  private size = 0;
  private speed = 0;
  /** He turns round like a sheet of paper (radians). */
  flip = 0;
  /** 0 = there's no depth, 1 = there is. */
  depth = 0;
  /** 0 = the pumps are below the picture, 1 = they're there. */
  rise = 0;
  /** "2D" has arrived, 0–1. */
  title = 0;
  mouth = 0;
  speaking = false;
  /** His eyes: how wide open, and where they look. */
  wow = 0;
  readonly gaze = { x: 0, y: 0 };
  /** Draws the cracks in the glass, on top of everything. */
  cracks: ((g: CanvasRenderingContext2D) => void) | null = null;
  readonly crews: Crew[];
  /** A lump of air has got there. */
  onAir: ((team: TeamId) => void) | null = null;
  private t = 0;
  private blink = 2;

  constructor(
    private readonly show: Show,
    /** Pixels per pixel of the picture. */
    private readonly res: number,
  ) {
    this.canvas.width = Math.round(W * res);
    this.canvas.height = Math.round(H * res);
    this.g = this.canvas.getContext('2d')!;
    this.crews = TEAM_IDS.map((team) => ({ team, color: CONFIG.teams[team].color, side: team === 'kids' ? -1 : 1, strips: [], since: [], push: 0, lumps: [] }));
  }

  /** Photograph one more member of the family. False when everybody is there. */
  shootNext(): boolean {
    for (const c of this.crews) {
      const i = c.strips.length;
      if (i >= CONFIG.teams[c.team].members.length) continue;
      c.strips.push(cutOut(this.show.photos.film({ team: c.team, index: i }, FRAME, POSES), 5));
      c.since.push(9);
      return true;
    }
    return false;
  }

  /** Somebody in this team pushes the handle down. */
  stroke(team: TeamId): void {
    const c = this.crews.find((x) => x.team === team)!;
    c.push = 1;
    c.since = c.since.map((_, i) => -i * 0.03);
    c.lumps.push(0);
  }

  /** Where the middle of him is on the picture, and how wide he is. */
  middle(): { x: number; y: number; r: number } {
    const b = this.body();
    return { x: W / 2, y: b.cy, r: b.w / 2 };
  }
  /** The middle of his face. */
  face(): { x: number; y: number } {
    return { x: W / 2, y: this.body().face };
  }
  /** The palm of his hand. */
  hand(side: -1 | 1): { x: number; y: number } {
    const b = this.body();
    const a = clamp(this.size);
    return { x: W / 2 + side * (b.w * 0.47 + (30 + 20 * a) * S), y: b.cy + lerp(-6, -34, a) * S + Math.sin(this.t * 3 + side) * 6 };
  }

  private body() {
    const a = this.size;
    const w = lerp(80, 236, a) * S;
    const h = lerp(54, 206, a) * S;
    const foot = lerp(HIGH, FLOOR, ease.outBounce(clamp(this.rise))) + smooth(0.2, 1, a) * 34;
    const cy = foot - h / 2;
    const hw = lerp(160, 184, a) * S;
    const hh = lerp(124, 136, a) * S;
    const top = foot - h - hh + (4 + 24 * a) * S;
    return { w, h, foot, cy, hw, hh, top, face: top + hh * 0.5 };
  }

  update(dt: number): void {
    this.t += dt;
    this.blink -= dt;
    if (this.blink < 0) this.blink = 2 + Math.random() * 3;
    this.speed += (this.air - this.size) * 190 * dt - this.speed * 9 * dt;
    this.size = Math.max(0, this.size + this.speed * dt);
    for (const c of this.crews) {
      c.push = Math.max(0, c.push - dt * 5.5);
      c.since = c.since.map((s) => s + dt);
      for (let i = 0; i < c.lumps.length; i++) c.lumps[i] += dt * 2.6;
      while (c.lumps.length && c.lumps[0] >= 1) {
        c.lumps.shift();
        this.onAir?.(c.team);
      }
    }
  }

  draw(): void {
    const g = this.g;
    g.setTransform(this.res, 0, 0, this.res, 0, 0);
    g.clearRect(0, 0, W, H);
    this.header();
    this.letter('2', -1);
    this.letter('D', 1);
    for (const c of this.crews) this.hose(c);
    this.kurt();
    for (const c of this.crews) this.crew(c);
    if (this.cracks) {
      g.setTransform(this.res, 0, 0, this.res, 0, 0);
      this.cracks(g);
    }
  }

  private header(): void {
    const g = this.g;
    const k = ease.outBack(clamp(this.title * 1.6 - 0.6));
    if (k <= 0) return;
    g.save();
    g.translate(W / 2, 128 + 30 * clamp(this.rise));
    g.scale(k, k);
    g.font = `600 46px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    DYBDE_TEKST.maal.forEach((t, i) => {
      const x = (i - 1) * 300;
      const last = i === 2;
      const ok = !last || this.depth > 0.5;
      g.save();
      g.translate(x, 0);
      const pop = last ? 1 + Math.sin(clamp(this.depth) * Math.PI) * 0.7 : 1;
      g.fillStyle = '#ffffff';
      g.fillText(t, -26, 0);
      g.translate(g.measureText(t).width / 2 + 8, 0);
      g.scale(pop, pop);
      g.fillStyle = ok ? '#35e07a' : '#ff4b5c';
      g.beginPath();
      g.arc(0, 0, 25, 0, TAU);
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 7;
      g.lineCap = g.lineJoin = 'round';
      g.beginPath();
      if (ok) {
        g.moveTo(-11, 1);
        g.lineTo(-3, 10);
        g.lineTo(12, -9);
      } else {
        g.moveTo(-9, -9);
        g.lineTo(9, 9);
        g.moveTo(9, -9);
        g.lineTo(-9, 9);
      }
      g.stroke();
      g.restore();
    });
    g.restore();
  }

  /** "2" and "D" stand on either side of him, and get out of the way. */
  private letter(ch: string, side: -1 | 1): void {
    const g = this.g;
    const k = clamp(this.title * 1.5 - (side > 0 ? 0.25 : 0));
    if (k <= 0) return;
    const a = smooth(0.12, 1, this.size);
    g.save();
    g.translate(W / 2 + side * lerp(470, 735, a), 560 - (1 - ease.outBounce(k)) * 900);
    g.rotate(side * a * 0.12 + Math.sin(this.t * 1.3 + side) * 0.012);
    g.scale(1 - 0.42 * a, 1 + 0.12 * a);
    g.font = `700 430px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    for (const [dy, col] of [[66, 'rgba(0,0,0,0.3)'], [44, '#6a3df5'], [22, '#ff4d8d'], [0, '#ffffff']] as const) {
      g.fillStyle = col;
      g.fillText(ch, 0, dy);
    }
    g.restore();
  }

  // ── Kurt ──

  private kurt(): void {
    const g = this.g;
    const a = this.size;
    const k = clamp(a);
    const b = this.body();
    const bob = Math.sin(this.t * 2.6) * 5 * (1 - k) + Math.sin(this.t * 34) * 2.4 * smooth(0.72, 1, k);
    const turn = Math.cos(this.flip);
    const X = W / 2;
    // he keeps his feet on the ground
    g.save();
    g.fillStyle = 'rgba(12,4,40,0.32)';
    g.beginPath();
    g.ellipse(X, b.foot + 14, (b.w * 0.42 + 40) * Math.max(0.05, Math.abs(turn)), 15, 0, 0, TAU);
    g.fill();
    g.translate(X, bob);
    g.scale(Math.abs(turn) < 0.018 ? 0.018 : turn, 1);
    if (turn < 0) {
      this.back(b);
      g.restore();
      return;
    }

    // arms: they end up sticking straight out
    for (const s of [-1, 1] as const) {
      const h = this.hand(s);
      const wave = s > 0 && k < 0.15 ? Math.sin(this.t * 5) * 22 : 0;
      g.strokeStyle = '#9aa6c0';
      g.lineWidth = 14 * S * (1 + 0.25 * k);
      g.lineCap = 'round';
      g.beginPath();
      g.moveTo(s * b.w * 0.42, b.cy - b.h * 0.08);
      g.lineTo(h.x - X, h.y - wave);
      g.stroke();
      this.disc(h.x - X, h.y - wave, lerp(10, 17, k) * S);
    }

    // body
    const skin = (y0: number, y1: number) => {
      const c = g.createLinearGradient(0, y0, 0, y1);
      c.addColorStop(0, '#ffffff');
      c.addColorStop(1, '#cfd8ea');
      return c;
    };
    g.lineWidth = 3 * S;
    g.strokeStyle = '#aab4cc';
    const top = b.foot - b.h;
    g.fillStyle = skin(top, b.foot);
    g.beginPath();
    g.roundRect(-b.w / 2, top, b.w, b.h, Math.min(b.w, b.h) * lerp(0.4, 0.5, k));
    g.fill();
    g.stroke();
    g.font = `700 ${lerp(22, 60, k) * S}px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = '#ff4d8d';
    g.fillText('AI', 0, b.cy + b.h * lerp(0.06, -0.1, k) + 2);
    // the valves
    if (this.rise > 0) {
      for (const s of [-1, 1] as const) {
        const v = this.valve(s);
        g.fillStyle = '#ffc94a';
        g.beginPath();
        g.roundRect(v.x - X - 15, v.y - 17, 30, 34, 9);
        g.fill();
      }
    }
    g.translate(0, b.top);
    this.head(b.hw, b.hh, k, skin(0, b.hh));
    g.restore();
  }

  private head(w: number, h: number, k: number, skin: CanvasGradient): void {
    const g = this.g;
    const wob = Math.sin(this.t * (this.speaking ? 9 : 1.4)) * 0.018;
    g.rotate(wob);
    // antenna
    g.strokeStyle = '#9aa6c0';
    g.lineCap = 'round';
    g.lineWidth = 5 * S;
    g.beginPath();
    g.moveTo(-w * 0.36, 12 * S);
    g.lineTo(-w * 0.46, -26 * S);
    g.stroke();
    g.save();
    g.shadowColor = '#ff9f1c';
    g.shadowBlur = 24;
    g.fillStyle = '#ff9f1c';
    g.beginPath();
    g.arc(-w * 0.475, -30 * S, 9 * S, 0, TAU);
    g.fill();
    g.restore();
    // hat
    g.save();
    g.translate(0, 4 * S);
    g.scale(S, S);
    const hat = g.createLinearGradient(-28, 0, 28, 0);
    hat.addColorStop(0, '#ff3b6b');
    hat.addColorStop(1, '#ff7a3b');
    g.fillStyle = hat;
    g.beginPath();
    g.moveTo(0, -64);
    g.lineTo(-28, 0);
    g.lineTo(28, 0);
    g.fill();
    g.fillStyle = '#ffd23f';
    for (const [y0, y1] of [[-50, -36], [-26, -14]]) {
      g.beginPath();
      g.moveTo((-28 * (y0 + 64)) / 64, y0);
      g.lineTo((28 * (y0 + 64)) / 64, y0);
      g.lineTo((28 * (y1 + 64)) / 64, y1);
      g.lineTo((-28 * (y1 + 64)) / 64, y1);
      g.fill();
    }
    g.beginPath();
    g.arc(0, -62, 9, 0, TAU);
    g.fill();
    g.restore();
    // ears and shell
    g.fillStyle = '#9aa6c0';
    for (const s of [-1, 1]) {
      g.beginPath();
      g.roundRect(s * (w / 2 + 4 * S) - 9 * S, h * 0.32, 18 * S, 46 * S, 8 * S);
      g.fill();
    }
    g.fillStyle = skin;
    g.strokeStyle = '#aab4cc';
    g.lineWidth = 3 * S;
    g.beginPath();
    g.roundRect(-w / 2, 0, w, h, lerp(38, 58, k) * S);
    g.fill();
    g.stroke();
    // the screen with his face
    const sw = w * 0.775;
    const sh = h * 0.71;
    g.fillStyle = '#0b1530';
    g.beginPath();
    g.roundRect(-sw / 2, h * 0.145, sw, sh, lerp(26, 42, k) * S);
    g.fill();
    g.save();
    g.shadowColor = '#3df5ff';
    g.shadowBlur = 20;
    g.fillStyle = g.strokeStyle = '#3df5ff';
    const ey = h * 0.42 + this.gaze.y * 9;
    const open = this.blink < 0.12 ? 0.1 : 1 + this.wow * 0.35;
    const puff = smooth(0.35, 0.85, k);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.ellipse(s * w * 0.15 + this.gaze.x * 14, ey, 12 * S * (1 + this.wow * 0.18), 15 * S * open, 0, 0, TAU);
      g.fill();
    }
    const my = h * 0.68;
    const m = this.speaking ? Math.max(this.mouth, 0.12 + 0.12 * Math.abs(Math.sin(this.t * 13))) : 0;
    g.lineWidth = 6 * S;
    g.beginPath();
    if (m > 0.05) {
      g.ellipse(0, my, lerp(13, 9, puff) * S, (2 + m * 13) * S, 0, 0, TAU);
      g.fill();
    } else if (this.wow > 0.5) {
      g.ellipse(0, my, 7 * S, 9 * S, 0, 0, TAU);
      g.fill();
    } else if (puff > 0.3) {
      // holding his breath
      g.moveTo(-9 * S, my + 2 * S);
      g.quadraticCurveTo(0, my - 5 * S, 9 * S, my + 2 * S);
      g.stroke();
    } else {
      g.moveTo(-22 * S, my - 3 * S);
      g.quadraticCurveTo(0, my + 13 * S, 22 * S, my - 3 * S);
      g.stroke();
    }
    g.restore();
    if (puff > 0) {
      g.globalAlpha = puff * 0.85;
      g.fillStyle = '#ff6fae';
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(s * w * 0.26, h * 0.645, lerp(4, 13, puff) * S, 0, TAU);
        g.fill();
      }
      g.globalAlpha = 1;
    }
  }

  private disc(x: number, y: number, r: number): void {
    const g = this.g;
    g.fillStyle = '#ffffff';
    g.strokeStyle = '#aab4cc';
    g.lineWidth = 3 * S;
    g.beginPath();
    g.arc(x, y, r, 0, TAU);
    g.fill();
    g.stroke();
  }

  /** There's nothing on the back of him. */
  private back(b: ReturnType<Pancake['body']>): void {
    const g = this.g;
    g.fillStyle = '#dfe3ee';
    g.strokeStyle = '#aab4cc';
    g.lineWidth = 3 * S;
    g.beginPath();
    g.moveTo(0, b.top - 60 * S);
    g.lineTo(-28 * S, b.top + 6 * S);
    g.lineTo(28 * S, b.top + 6 * S);
    g.closePath();
    g.fill();
    g.stroke();
    g.beginPath();
    g.roundRect(-b.w / 2, b.foot - b.h, b.w, b.h, Math.min(b.w, b.h) * 0.4);
    g.fill();
    g.stroke();
    g.beginPath();
    g.roundRect(-b.hw / 2, b.top, b.hw, b.hh, 38 * S);
    g.fill();
    g.stroke();
    g.save();
    g.scale(-1, 1);
    g.rotate(-0.06);
    g.fillStyle = '#8b93a8';
    g.font = `600 52px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(DYBDE_TEKST.bagside, -20, b.face);
    g.restore();
  }

  // ── the pumps and the family ──

  private valve(side: number): { x: number; y: number } {
    const b = this.body();
    return { x: W / 2 + side * b.w * 0.44, y: b.cy + b.h * 0.24 };
  }

  private hose(c: Crew): void {
    if (this.rise <= 0) return;
    const g = this.g;
    const down = (1 - ease.outBack(this.rise)) * 480;
    const v = this.valve(c.side);
    const p = [[W / 2 + c.side * 420, 985 + down], [W / 2 + c.side * 330, 1052 + down], [v.x + c.side * 120, v.y + 70 + down], [v.x, v.y + down * 1.6]];
    const path = () => {
      g.beginPath();
      g.moveTo(p[0][0], p[0][1]);
      g.bezierCurveTo(p[1][0], p[1][1], p[2][0], p[2][1], p[3][0], p[3][1]);
    };
    g.lineCap = 'round';
    path();
    g.strokeStyle = mix(c.color, '#100428', 0.62);
    g.lineWidth = 27;
    g.stroke();
    path();
    g.strokeStyle = mix(c.color, '#100428', 0.25);
    g.lineWidth = 17;
    g.stroke();
    for (const t of c.lumps) {
      const u = 1 - t;
      const at = (i: 0 | 1) => u * u * u * p[0][i] + 3 * u * u * t * p[1][i] + 3 * u * t * t * p[2][i] + t * t * t * p[3][i];
      g.fillStyle = mix(c.color, '#ffffff', 0.25);
      g.strokeStyle = mix(c.color, '#100428', 0.62);
      g.lineWidth = 6;
      g.beginPath();
      g.arc(at(0), at(1), 25, 0, TAU);
      g.fill();
      g.stroke();
    }
  }

  private crew(c: Crew): void {
    if (this.rise <= 0) return;
    const g = this.g;
    const n = c.strips.length;
    const down = (1 - ease.outBack(this.rise)) * 480;
    c.strips.forEach((s, i) => {
      const x = W / 2 + c.side * (618 + i * (n > 3 ? 89 : 112));
      const t = c.since[i];
      const f = t < 0 || t > 0.42 ? (this.air >= 1 ? 3 : 0) : t < 0.17 ? 2 : 1;
      const size = 250;
      const late = clamp(this.rise * 1.5 - 0.14 * i);
      g.save();
      g.translate(x, 1040 + (1 - ease.outBack(late)) * 460 - (f === 1 ? 14 : 0));
      if (c.side > 0) g.scale(-1, 1);
      g.rotate(Math.sin(this.t * 2 + i * 1.7) * 0.02);
      g.drawImage(s, f * FRAME, 0, FRAME, FRAME, -size / 2, -size * 0.945, size, size);
      g.restore();
    });
    this.pump(c, W / 2 + c.side * 470, 1010 + down);
  }

  private pump(c: Crew, x: number, y: number): void {
    const g = this.g;
    const push = Math.sin(c.push * Math.PI);
    const dark = mix(c.color, '#14062e', 0.45);
    const shake = this.air > 0.8 ? Math.sin(this.t * 60) * 3 * this.air : 0;
    g.save();
    g.translate(x + shake, y);
    g.lineJoin = 'round';
    // rod and handle
    const hy = -345 + push * 105;
    g.strokeStyle = '#c3cbe0';
    g.lineCap = 'round';
    g.lineWidth = 15;
    g.beginPath();
    g.moveTo(0, -190);
    g.lineTo(0, hy);
    g.stroke();
    g.lineWidth = 22;
    g.strokeStyle = '#2b2540';
    g.beginPath();
    g.moveTo(-74, hy);
    g.lineTo(74, hy);
    g.stroke();
    g.strokeStyle = '#c3cbe0';
    g.beginPath();
    g.moveTo(-20, hy);
    g.lineTo(20, hy);
    g.stroke();
    // cylinder and foot
    g.strokeStyle = '#ffffff';
    g.lineWidth = 10;
    const part = (draw: () => void, fill: string) => {
      g.beginPath();
      draw();
      g.stroke();
      g.fillStyle = fill;
      g.fill();
    };
    part(() => g.roundRect(-92, -34, 184, 40, 18), dark);
    part(() => g.roundRect(-37, -212, 74, 186, 14), c.color);
    g.fillStyle = 'rgba(255,255,255,0.35)';
    g.fillRect(-26, -200, 12, 160);
    g.fillStyle = '#ffc94a';
    for (const yy of [-208, -52]) g.fillRect(-41, yy, 82, 14);
    // the gauge
    g.translate(0, -126);
    g.fillStyle = '#ffc94a';
    g.beginPath();
    g.arc(0, 0, 55, 0, TAU);
    g.fill();
    g.fillStyle = '#fffdf6';
    g.beginPath();
    g.arc(0, 0, 46, 0, TAU);
    g.fill();
    const A = Math.PI * 0.75;
    const L = Math.PI * 1.5;
    g.lineCap = 'butt';
    g.lineWidth = 11;
    for (const [from, to, col] of [[0, 0.4, '#4aa8ff'], [0.4, 0.75, '#39d16a'], [0.75, 1, '#ff4b5c']] as const) {
      g.strokeStyle = col;
      g.beginPath();
      g.arc(0, 0, 34, A + L * from, A + L * to);
      g.stroke();
    }
    g.rotate(A + L * Math.min(1.04, this.size) + Math.PI / 2 + (this.size > 0.75 ? Math.sin(this.t * 55) * 0.06 : 0));
    g.fillStyle = '#e0203a';
    g.beginPath();
    g.moveTo(-5, 8);
    g.lineTo(0, -35);
    g.lineTo(5, 8);
    g.fill();
    g.restore();
  }
}
