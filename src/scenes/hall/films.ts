import { CONFIG } from '../../config.ts';
import type { ArcadeKind } from '../../content/boards.ts';
import { FONT_FUN, FONT_PIXEL } from '../../engine/textures.ts';
import { clamp, ease as E, lerp } from '../../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT THE BIG MACHINES SHOW while nobody plays on them: a little film of each
//  game, drawn over and over again, and the picture on the sign above it. The
//  family's own heads play the leading parts, when somebody has lent them.
//
//  A film is nothing but a moment: give it a time, and it draws what there is to
//  see right then. So it doesn't matter how often that happens.
// ─────────────────────────────────────────────────────────────────────────────

type G = CanvasRenderingContext2D;
/** Two of the kids and two of the parents (head and shoulders, square). */
export type Cast = Record<'kids' | 'adults', HTMLCanvasElement[]>;

/** The screen's own picture. */
export const FILM = { w: 512, h: 336 } as const;

const INK = '#1a0b33';
const KIDS = CONFIG.teams.kids.color;
const ADULTS = CONFIG.teams.adults.color;
const TAU = Math.PI * 2;
const S = Math.sin;
const saw = (t: number): number => t - Math.floor(t);
const tri = (t: number): number => 1 - Math.abs(saw(t) * 2 - 1);
/** 0 → 1 while t goes from a to b. */
const part = (t: number, a: number, b: number): number => clamp((t - a) / (b - a));

function at(g: G, x: number, y: number, s: number, turn: number, draw: () => void): void {
  g.save();
  g.translate(x, y);
  g.rotate(turn);
  g.scale(s, s);
  draw();
  g.restore();
}
function round(g: G, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
/** Filled, and with a dark line round it. */
function ink(g: G, fill: string | CanvasGradient, line = 5, color = INK): void {
  g.fillStyle = fill;
  g.fill();
  if (!line) return;
  g.lineWidth = line;
  g.strokeStyle = color;
  g.lineJoin = 'round';
  g.stroke();
}
function dot(g: G, x: number, y: number, r: number, fill: string, line = 0): void {
  g.beginPath();
  g.arc(x, y, r, 0, TAU);
  ink(g, fill, line);
}
function shine(g: G, from: string, to: string, x0: number, y0: number, x1: number, y1: number): CanvasGradient {
  const l = g.createLinearGradient(x0, y0, x1, y1);
  l.addColorStop(0, from);
  l.addColorStop(1, to);
  return l;
}
/** Big letters with a dark edge. */
export function word(g: G, text: string, x: number, y: number, size: number, fill: string | CanvasGradient, o: { edge?: string; line?: number; font?: string; align?: CanvasTextAlign; wide?: number } = {}): void {
  g.font = `700 ${size}px ${o.font ?? FONT_FUN}`;
  g.textAlign = o.align ?? 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  const w = g.measureText(text).width;
  const k = o.wide && w > o.wide ? o.wide / w : 1;
  at(g, x, y, k, 0, () => {
    g.lineWidth = o.line ?? size * 0.2;
    g.strokeStyle = o.edge ?? INK;
    if (g.lineWidth > 0) g.strokeText(text, 0, 0);
    g.fillStyle = fill;
    g.fillText(text, 0, 0);
  });
}

// ───────────────────────────── the actors ─────────────────────────────

/** Somebody's head, or a plain one in the team's colour if nobody has lent us theirs. (About 100 wide, the middle is the origin.) */
function head(g: G, pic: HTMLCanvasElement | undefined, team: string, size = 100): void {
  if (pic) {
    g.drawImage(pic, -size * 0.78, -size * 0.92, size * 1.56, size * 1.56);
    return;
  }
  const r = size * 0.42;
  dot(g, 0, 0, r, '#ffd9b8', size * 0.05);
  g.save();
  g.beginPath();
  g.arc(0, 0, r, 0, TAU);
  g.clip();
  g.fillStyle = team;
  g.fillRect(-r, -r * 1.1, r * 2, r * 0.72);
  g.restore();
  for (const x of [-1, 1]) dot(g, x * r * 0.38, r * 0.02, r * 0.13, INK);
  g.beginPath();
  g.arc(0, r * 0.18, r * 0.36, 0.25, Math.PI - 0.25);
  g.lineWidth = r * 0.12;
  g.strokeStyle = INK;
  g.lineCap = 'round';
  g.stroke();
}

function eyes(g: G, gap: number, r: number, lookX = 0, lookY = 0, shut = 0): void {
  for (const s of [-1, 1]) {
    g.save();
    g.translate(s * gap, 0);
    g.scale(1, Math.max(0.08, 1 - shut));
    dot(g, 0, 0, r, '#ffffff', r * 0.24);
    dot(g, lookX * r * 0.45, lookY * r * 0.45, r * 0.5, INK);
    dot(g, lookX * r * 0.45 - r * 0.18, lookY * r * 0.45 - r * 0.2, r * 0.17, '#ffffff');
    g.restore();
  }
}
function smile(g: G, x: number, y: number, w: number, open: number, fill = '#7a1030'): void {
  g.beginPath();
  g.moveTo(x - w, y);
  g.quadraticCurveTo(x, y + w * (0.9 + open), x + w, y);
  if (open > 0.05) {
    g.quadraticCurveTo(x, y + w * 0.35, x - w, y);
    ink(g, fill, w * 0.16);
  } else {
    g.lineWidth = w * 0.2;
    g.strokeStyle = INK;
    g.lineCap = 'round';
    g.stroke();
  }
}

/** A banger with a face (90 wide, 130 high, the middle is the origin). `lit` = how much of the fuse has burnt. */
export function banger(g: G, t: number, lit = 0, scared = 0): void {
  const body = shine(g, '#ff5a4d', '#c4162f', -45, 0, 45, 0);
  // the fuse, and the spark that eats it
  const k = 1 - lit;
  g.beginPath();
  g.moveTo(0, -58);
  g.bezierCurveTo(2, -58 - 22 * k, 26 * k, -62 - 26 * k, 30 * k, -58 - 48 * k);
  g.lineWidth = 9;
  g.strokeStyle = INK;
  g.lineCap = 'round';
  g.stroke();
  g.lineWidth = 4;
  g.strokeStyle = '#f7e2b0';
  g.stroke();
  const [sx, sy] = [30 * k, -60 - 50 * k];
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU + t * 1.3;
    const l = 15 + 7 * S(t * 5 + i * 2.1);
    g.beginPath();
    g.moveTo(sx, sy);
    g.lineTo(sx + Math.cos(a) * l, sy + S(a) * l);
    g.lineWidth = 5;
    g.strokeStyle = i % 2 ? '#ffd23f' : '#ff9f1c';
    g.stroke();
  }
  dot(g, sx, sy, 7, '#fff6d0');
  round(g, -45, -58, 90, 118, 16);
  ink(g, body, 7);
  for (const y of [-52, 36]) {
    round(g, -45, y, 90, 18, 6);
    ink(g, shine(g, '#ffe48a', '#eda11c', 0, y, 0, y + 18), 5);
  }
  g.fillStyle = 'rgba(255,255,255,.28)';
  round(g, -34, -28, 11, 58, 6);
  g.fill();
  at(g, 0, -8, 1, 0, () => eyes(g, 18, 14 + scared * 3, S(t * 0.9) * 0.7, scared ? -0.4 : 0.1));
  smile(g, 0, scared ? 22 : 15, scared ? 8 : 13, scared ? 0.9 : 0.3);
}

/** A worm's head seen from above, looking right (the middle of it is the origin, about 60 wide). */
function wormHead(g: G, colors: [string, string], t: number, pic?: HTMLCanvasElement, team = KIDS): void {
  // the tongue comes out now and then
  const out = Math.max(0, S(t * 2.2)) ** 6 * 26;
  if (out > 1) {
    g.beginPath();
    g.moveTo(28, 0);
    g.lineTo(34 + out, 0);
    g.moveTo(34 + out, 0);
    g.lineTo(42 + out, -7);
    g.moveTo(34 + out, 0);
    g.lineTo(42 + out, 7);
    g.lineWidth = 5;
    g.strokeStyle = '#ff3d6e';
    g.lineCap = 'round';
    g.stroke();
  }
  dot(g, 0, 0, 33, colors[0], 6);
  if (pic) {
    g.drawImage(pic, -52, -62, 104, 104);
    return;
  }
  for (const s of [-1, 1]) {
    dot(g, 10, s * 15, 11, '#ffffff', 3);
    dot(g, 14, s * 15, 5.5, INK);
  }
  dot(g, -14, 0, 8, team);
}

/** A mirror ball in sunglasses (100 wide). */
export function mirrorBall(g: G, t: number): void {
  const R = 50;
  g.save();
  g.beginPath();
  g.arc(0, 0, R, 0, TAU);
  g.fillStyle = shine(g, '#e9dcff', '#5a3aa8', -R, -R, R, R);
  g.fill();
  g.clip();
  const cols = ['#ffffff', '#ff8ad4', '#8fe9ff', '#b9a2ff', '#6b4bc4', '#ffe08a'];
  for (let j = -4; j <= 4; j++) {
    const y = (j / 4.6) * R;
    const w = Math.sqrt(Math.max(0, R * R - y * y));
    for (let i = -5; i <= 5; i++) {
      const a = ((i + saw(t * 0.25)) / 5.5) * (Math.PI / 2);
      const b = ((i + 1 + saw(t * 0.25)) / 5.5) * (Math.PI / 2);
      const h = Math.abs(S((i + Math.floor(t * 0.25)) * 12.9 + j * 78.2) * 43758.5) % 1;
      g.fillStyle = cols[Math.floor(h * cols.length)];
      g.globalAlpha = 0.35 + 0.4 * h;
      g.fillRect(S(a) * w + 1, y - R / 9.6, (S(b) - S(a)) * w - 2, R / 4.9);
    }
  }
  g.restore();
  g.beginPath();
  g.arc(0, 0, R, 0, TAU);
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.stroke();
}
function shades(g: G): void {
  for (const s of [-1, 1]) {
    round(g, s * 21 - 18, -17, 36, 26, 11);
    ink(g, shine(g, '#3a2a66', '#0d0620', 0, -17, 0, 9), 4);
    g.beginPath();
    g.moveTo(s * 21 - 9, -11);
    g.lineTo(s * 21 - 1, -11);
    g.lineTo(s * 21 - 9, 0);
    g.closePath();
    g.fillStyle = 'rgba(255,255,255,.55)';
    g.fill();
  }
  g.beginPath();
  g.moveTo(-5, -9);
  g.lineTo(5, -9);
  g.lineWidth = 6;
  g.strokeStyle = INK;
  g.stroke();
}

/** Somebody who has lost it completely (100 wide). */
export function goof(g: G, t: number): void {
  dot(g, 0, 0, 48, '#ffd23f', 6);
  g.save();
  g.beginPath();
  g.arc(0, 0, 46, 0, TAU);
  g.clip();
  g.fillStyle = 'rgba(255,255,255,.35)';
  g.beginPath();
  g.ellipse(-16, -30, 26, 12, -0.5, 0, TAU);
  g.fill();
  g.restore();
  // the mouth, and a tongue that doesn't quite fit in it
  g.beginPath();
  g.moveTo(-27, 9);
  g.quadraticCurveTo(0, 20, 27, 4);
  g.quadraticCurveTo(22, 38, 0, 38);
  g.quadraticCurveTo(-22, 38, -27, 9);
  ink(g, '#7a1030', 5);
  at(g, 9, 28, 1, 0.25 + S(t * 3) * 0.12, () => {
    round(g, -10, -8, 20, 32, 10);
    ink(g, '#ff6f91', 4);
  });
  for (const [x, y, r, p] of [[-18, -13, 17, 0], [19, -17, 11, 2]] as const) {
    dot(g, x, y, r, '#ffffff', 5);
    dot(g, x + S(t * 2 + p) * r * 0.42, y + Math.cos(t * 2 + p) * r * 0.42, r * 0.42, INK);
  }
}

/** The tower cake of the last night of the year (about 100 high, it stands on the origin). */
function towerCake(g: G, flag = true): void {
  for (let i = 0; i < 6; i++) {
    const w = 40 - i * 6;
    const y = -8 - i * 14;
    round(g, -w, y - 9, w * 2, 18, 9);
    ink(g, shine(g, '#eda75c', '#b8692a', 0, y - 9, 0, y + 9), 4);
    g.beginPath();
    for (let x = -w + 6; x <= w - 6; x += 7) g.lineTo(x, y + (Math.round((x + w) / 7) % 2 ? 4 : -4));
    g.lineWidth = 3;
    g.strokeStyle = '#fff8ea';
    g.lineJoin = 'round';
    g.stroke();
  }
  dot(g, 0, -92, 8, '#d98a42', 4);
  if (!flag) return;
  g.fillStyle = '#d8202f';
  g.fillRect(2, -124, 30, 20);
  g.fillStyle = '#ffffff';
  g.fillRect(2, -116.5, 30, 5);
  g.fillRect(11, -124, 5, 20);
  g.beginPath();
  g.moveTo(1, -96);
  g.lineTo(1, -126);
  g.lineWidth = 3;
  g.strokeStyle = INK;
  g.stroke();
}

function sweet(g: G, i: number, r: number): void {
  const cols = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff', '#ff7a2f'];
  const c = cols[i % cols.length];
  if (i % 3 === 0) {
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(s * r * 0.7, 0);
      g.lineTo(s * r * 1.7, -r * 0.7);
      g.lineTo(s * r * 1.7, r * 0.7);
      g.closePath();
      ink(g, c, 3);
    }
    dot(g, 0, 0, r, c, 3);
  } else if (i % 3 === 1) {
    dot(g, 0, 0, r * 1.05, c, 3);
    dot(g, 0, 0, r * 0.4, '#fff3d6', 3);
  } else {
    round(g, -r, -r * 0.7, r * 2, r * 1.4, r * 0.5);
    ink(g, c, 3);
  }
  g.fillStyle = 'rgba(255,255,255,.6)';
  g.beginPath();
  g.arc(-r * 0.35, -r * 0.35, r * 0.22, 0, TAU);
  g.fill();
}

// ───────────────────────────── the films ─────────────────────────────

const BLACK = '#0b0620';

/** The strip at the top that every old game had. */
function score(g: G, a: number, b: number): void {
  const num = (n: number) => String(n).padStart(4, '0');
  word(g, num(a), 24, 25, 24, '#ffc56a', { font: FONT_PIXEL, align: 'left', line: 5 });
  word(g, num(b), FILM.w - 24, 25, 24, '#8db9ff', { font: FONT_PIXEL, align: 'right', line: 5 });
}

function pong(g: G, t: number, cast?: Cast): void {
  const { w, h } = FILM;
  const [x0, x1, y0, y1] = [22, w - 22, 44, h - 20];
  g.fillStyle = '#120a34';
  g.fillRect(0, 0, w, h);
  g.fillStyle = shine(g, '#ff9f1c88', '#ff9f1c12', x0, 0, w / 2, 0);
  g.fillRect(x0, y0, w / 2 - x0, y1 - y0);
  g.fillStyle = shine(g, '#3d8bff12', '#3d8bff99', w / 2, 0, x1, 0);
  g.fillRect(w / 2, y0, x1 - w / 2, y1 - y0);
  g.strokeStyle = 'rgba(255,255,255,.75)';
  g.lineWidth = 6;
  g.setLineDash([20, 16]);
  g.beginPath();
  g.moveTo(w / 2, y0);
  g.lineTo(w / 2, y1);
  g.stroke();
  g.setLineDash([]);
  g.beginPath();
  g.arc(w / 2, (y0 + y1) / 2, 50, 0, TAU);
  g.stroke();
  for (const [x, c] of [[x0, KIDS], [x1, ADULTS]] as const) {
    g.fillStyle = c;
    g.fillRect(x - 5, y0, 10, y1 - y0);
  }
  // to and fro: 1.7 seconds one way, and up and down at its own pace
  const bx = (q: number) => lerp(x0 + 104, x1 - 104, tri(q / 3.4));
  const by = (q: number) => lerp(y0 + 24, y1 - 24, tri(q / 2.47 + 0.2));
  const near = (side: number, i: number) => {
    // each follows the ball as well as one can, and the two of them share the goal line
    const lazy = by(t - 0.12) * 0.62 + ((y0 + y1) / 2) * 0.38;
    return clamp(lazy + (i ? 62 : -50) + S(t * 1.3 + side * 2 + i) * 8, y0 + 40, y1 - 40);
  };
  for (const [side, team] of [[0, 'kids'], [1, 'adults']] as const) {
    for (const i of [0, 1]) {
      const x = side ? x1 - (i ? 104 : 56) : x0 + (i ? 104 : 56);
      const y = near(side, i);
      at(g, x + (side ? 34 : -34), y, 0.78, 0, () => head(g, cast?.[team][i], side ? ADULTS : KIDS));
      round(g, x - 10, y - 43, 20, 86, 9);
      ink(g, side ? '#a9caff' : '#ffdca0', 6);
    }
  }
  for (let i = 9; i >= 0; i--) {
    g.globalAlpha = (1 - i / 10) * 0.5;
    dot(g, bx(t - i * 0.05), by(t - i * 0.05), 18 - i * 1.4, i < 4 ? '#fff3b8' : '#ffb02e');
  }
  g.globalAlpha = 1;
  dot(g, bx(t), by(t), 19, '#ffffff', 6);
  score(g, 300 + Math.floor(t / 6.8) * 100, 200 + Math.floor((t + 3) / 6.8) * 100);
}

function worms(g: G, t: number, cast?: Cast): void {
  const { w, h } = FILM;
  // a layer cake from above: cream round the edge, and icing in the middle
  g.fillStyle = '#3b1a52';
  g.fillRect(0, 0, w, h);
  round(g, 10, 40, w - 20, h - 50, 44);
  ink(g, '#fff0dc', 0);
  round(g, 32, 60, w - 64, h - 90, 32);
  ink(g, shine(g, '#ff9cc6', '#f468a2', 0, 60, 0, h), 0);
  for (let i = 0; i < 34; i++) {
    const p = i / 34;
    const [px, py] = p < 0.36 ? [lerp(38, w - 38, p / 0.36), 50] : p < 0.5 ? [w - 21, lerp(70, h - 36, (p - 0.36) / 0.14)] : p < 0.86 ? [lerp(w - 38, 38, (p - 0.5) / 0.36), h - 20] : [21, lerp(h - 36, 70, (p - 0.86) / 0.14)];
    dot(g, px, py, 13, i % 4 ? '#ffffff' : '#ff4d6d', 3);
  }
  const sweets = [[104, 112], [404, 108], [256, 104], [150, 254], [346, 250], [430, 190], [80, 190]];
  sweets.forEach(([x, y], i) => at(g, x, y, 1 + S(t * 2 + i) * 0.07, S(t + i * 2) * 0.3, () => sweet(g, i, 15)));
  const worm = (p: number, colors: [string, string], team: 'kids' | 'adults', long: number) => {
    const way = (q: number): [number, number] => {
      const a = q * 0.6 + p;
      return [w / 2 + S(a) * 150 + S(a * 3 + p) * 18, h / 2 + 14 + S(a * 2 + p * 0.5) * 66];
    };
    for (let i = long; i > 0; i--) {
      const [x, y] = way(t - i * 0.23);
      dot(g, x, y, 27 - (i / long) * 11, colors[Math.floor(i / 2) % 2], 5);
    }
    const [x, y] = way(t);
    const [x2, y2] = way(t + 0.05);
    const pic = cast?.[team][0];
    at(g, x, y, 1.12, pic ? 0 : Math.atan2(y2 - y, x2 - x), () => wormHead(g, colors, t, pic, team === 'kids' ? KIDS : ADULTS));
  };
  worm(0, [KIDS, '#ffe08a'], 'kids', 13);
  worm(2.9, [ADULTS, '#ffffff'], 'adults', 11);
  score(g, 420 + Math.floor(t * 0.7) * 10, 380 + Math.floor(t * 0.6) * 10);
}

function bombs(g: G, t: number, cast?: Cast): void {
  const { w } = FILM;
  const q = 74;
  const [ox, oy] = [w / 2 - 3.5 * q, 38];
  for (let r = 0; r < 5; r++) for (let c = -1; c < 8; c++) {
    g.fillStyle = (r + c) % 2 ? '#8fa8ea' : '#7a94dd';
    g.fillRect(ox + c * q, oy + r * q, q, q);
  }
  // every five seconds one of them goes off
  const u = saw(t / 5) * 5;
  const [bc, br] = Math.floor(t / 5) % 2 ? [5, 2] : [1, 1];
  const [bx, by] = [ox + (bc + 0.5) * q, oy + (br + 0.5) * q];
  const boom = E.outCubic(part(u, 2.6, 2.95)) * (1 - part(u, 3.5, 4.2));
  if (boom > 0) {
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
      const l = q * 2.2 * E.outCubic(part(u, 2.6, 2.95));
      g.globalAlpha = Math.min(1, boom * 1.3);
      const [a, b] = [dx ? l / 2 + 12 : 31, dy ? l / 2 + 12 : 31];
      round(g, bx + (dx * l) / 2 - a, by + (dy * l) / 2 - b, a * 2, b * 2, 28);
      ink(g, '#ff8a1c', 0);
      round(g, bx + (dx * l) / 2 - a + 11, by + (dy * l) / 2 - b + 11, a * 2 - 22, b * 2 - 22, 18);
      ink(g, '#ffdf7a', 0);
    }
    dot(g, bx, by, 46 * boom, '#fff2c8');
    g.globalAlpha = 1;
  }
  const cakes = [[0, 0], [3, 0], [6, 1], [3, 2], [0, 3], [4, 3], [6, 3]];
  cakes.forEach(([c, r]) => at(g, ox + (c + 0.5) * q, oy + (r + 0.96) * q, 0.68, 0, () => towerCake(g, (c + r) % 2 === 0)));
  if (u < 2.6) {
    const k = part(u, 0.3, 2.6);
    const land = E.outBounce(part(u, 0, 0.4));
    at(g, bx, by + 8 - (1 - land) * 46, 0.66 + S(u * 5) * 0.02 * k, 0, () => banger(g, t, k * 0.9, k > 0.7 ? 1 : 0));
  }
  for (let i = 0; i < 12 && u > 2.6; i++) {
    const k = part(u, 2.6, 4);
    const a = i * 2.4;
    g.globalAlpha = 1 - k;
    dot(g, bx + Math.cos(a) * k * 170, by + S(a) * k * 120 - S(k * 3.1) * 50, 9, ['#ff4d8d', '#ffd23f', '#3ddcff', '#ffffff'][i % 4]);
  }
  g.globalAlpha = 1;
  // one runs away from it, and the other one can't quite help looking
  const run = E.inOutSine(tri(t / 5 + 0.1));
  const steps = Math.abs(S(t * 9)) * 7;
  at(g, ox + lerp(1.5, 2.7, run) * q, oy + 2.5 * q - steps, 0.8, S(t * 9) * 0.05, () => head(g, cast?.kids[0], KIDS));
  at(g, ox + lerp(5.4, 4.2, run) * q, oy + 1.5 * q - steps, 0.8, -S(t * 9) * 0.05, () => head(g, cast?.adults[0], ADULTS));
  g.fillStyle = BLACK;
  g.fillRect(0, 0, w, 38);
  score(g, 150, 250);
}

/** Three rounds of three seconds each: what to do, somebody who does it, and how it went. */
function micro(g: G, t: number, cast?: Cast): void {
  const { w, h } = FILM;
  const n = Math.floor(t / 3.2) % 3;
  const u = saw(t / 3.2) * 3.2;
  const back = [['#ff4d8d', '#ff7fb0'], ['#22b8d8', '#58d9f2'], ['#ff9f1c', '#ffc05e']][n];
  g.fillStyle = back[0];
  g.fillRect(0, 0, w, h);
  g.fillStyle = back[1];
  for (let i = 0; i < 12; i += 2) {
    const a = (i / 12) * TAU + t * 0.12;
    g.beginPath();
    g.moveTo(w / 2, h * 0.62);
    g.lineTo(w / 2 + Math.cos(a) * 500, h * 0.62 + S(a) * 500);
    g.lineTo(w / 2 + Math.cos(a + TAU / 12) * 500, h * 0.62 + S(a + TAU / 12) * 500);
    g.fill();
  }
  round(g, -20, h - 54, w + 40, 80, 0);
  ink(g, '#3a1d7a', 6);
  const who = [[0.18, 'kids', 0], [0.39, 'kids', 1], [0.61, 'adults', 0], [0.82, 'adults', 1]] as const;
  const go = part(u, 0.7, 2.5);
  who.forEach(([k, team, i], p) => {
    const x = w / 2 + (k - 0.5) * 590 * 0.98;
    const c = team === 'kids' ? KIDS : ADULTS;
    g.beginPath();
    g.ellipse(x, h - 34, 44, 13, 0, 0, TAU);
    ink(g, c, 5);
    let y = h - 84;
    let flat = 1;
    if (n === 1) {
      // hop! over the rope
      const jump = tri(clamp((u - 0.9 - p * 0.05) / 0.85, 0, 1) * 0.999);
      y -= S((jump * Math.PI) / 2) * 74;
    } else if (n === 2) flat = 1 - S(go * Math.PI) * 0.45;
    g.save();
    g.translate(x, y + (1 - flat) * 40);
    g.scale(1, flat);
    head(g, cast?.[team][i], c);
    g.restore();
    if (n === 0) {
      const fall = lerp(-30, h - 128, E.inQuad(part(u, 0.8 + p * 0.08, 1.9 + p * 0.08)));
      at(g, x, fall, 1, S(t * 3 + p) * 0.2, () => {
        round(g, -21, -6, 42, 26, 6);
        ink(g, '#c9824a', 4);
        g.beginPath();
        g.arc(0, -6, 21, Math.PI, 0);
        ink(g, '#fff3f8', 4);
        dot(g, 0, -28, 7, '#e8203c', 3);
      });
    }
  });
  if (n === 1) {
    const rope = lerp(-40, w + 40, part(u, 0.75, 2.2));
    round(g, rope - 7, h - 74, 14, 42, 6);
    ink(g, '#ffffff', 5);
  } else if (n === 2) {
    const y = lerp(-60, h - 176, E.outCubic(part(u, 0.6, 1.3))) - E.inCubic(part(u, 2.1, 2.7)) * 300;
    round(g, 20, y, w - 40, 30, 12);
    ink(g, '#5a3ab8', 6);
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.moveTo(34 + i * 50, y + 30);
      g.lineTo(58 + i * 50, y + 56);
      g.lineTo(82 + i * 50, y + 30);
      ink(g, '#e8ecff', 4);
    }
  }
  const big = E.outBack(part(u, 0, 0.35)) * (1 - E.inCubic(part(u, 2.95, 3.2)));
  at(g, w / 2, 60, Math.max(0.01, big), -0.03, () => word(g, ['GRIB!', 'HOP!', 'DUK!'][n], 0, 0, 88, '#fff2a8', { line: 20 }));
  // the time runs out
  round(g, 60, 112, w - 120, 13, 6.5);
  ink(g, 'rgba(26,11,51,.65)', 0);
  round(g, 63, 115, Math.max(6, (w - 126) * (1 - u / 3.2)), 7, 3.5);
  ink(g, '#ffffff', 0);
}

function arrow(g: G, dir: number, r: number, fill: string, line = 4): void {
  g.save();
  g.rotate((dir * Math.PI) / 2);
  g.beginPath();
  g.moveTo(0, -r);
  g.lineTo(r * 0.92, r * 0.02);
  g.lineTo(r * 0.36, r * 0.02);
  g.lineTo(r * 0.36, r * 0.86);
  g.lineTo(-r * 0.36, r * 0.86);
  g.lineTo(-r * 0.36, r * 0.02);
  g.lineTo(-r * 0.92, r * 0.02);
  g.closePath();
  ink(g, fill, line);
  g.restore();
}

const STEPS = ['#ff5a7a', '#3ddcff', '#4ce0a0', '#ffd23f'];
function dance(g: G, t: number, cast?: Cast): void {
  const { w, h } = FILM;
  g.fillStyle = '#1b0a44';
  g.fillRect(0, 0, w, h);
  // the columns of light behind them follow the music (in no hurry)
  for (let i = 0; i < 13; i++) {
    const k = 0.42 + 0.3 * S(t * 1.6 + i * 0.7) + 0.2 * S(t * 2.3 + i * 1.9);
    const n = Math.max(1, Math.round(k * 6));
    for (let j = 0; j < n; j++) {
      g.globalAlpha = 0.6;
      g.fillStyle = `hsl(${262 + i * 9}, 85%, ${44 + j * 4}%)`;
      g.fillRect(i * 40 + 1, h - 40 - j * 40, 35, 35);
    }
  }
  g.globalAlpha = 1;
  for (const [side, team] of [[0, 'kids'], [1, 'adults']] as const) {
    const x0 = side ? w - 138 : 10;
    const c = side ? ADULTS : KIDS;
    g.fillStyle = 'rgba(8,3,26,.8)';
    round(g, x0, 42, 128, h - 52, 16);
    g.fill();
    g.lineWidth = 6;
    g.strokeStyle = c;
    g.stroke();
    g.save();
    g.clip();
    // the arrows come up from below, and must be hit where the pale ones are
    const beat = 0.68;
    const col = (d: number) => x0 + 26 + d * 38;
    for (let d = 0; d < 3; d++) at(g, col(d), 74, 1, 0, () => arrow(g, [3, 0, 1][d], 20, 'rgba(255,255,255,.3)', 3));
    for (let i = 0; i < 7; i++) {
      const id = Math.floor(t / beat) + i;
      const y = 74 + (i - saw(t / beat)) * 58;
      const d = Math.abs(Math.floor(S(id * 7.3 + side * 3.1) * 4e3)) % 3;
      const hit = y < 76 ? 1 - (76 - y) / 58 : 1;
      g.globalAlpha = hit;
      at(g, col(d), y, 1 + (1 - hit) * 0.4, 0, () => arrow(g, [3, 0, 1][d], 20, STEPS[d]));
    }
    g.globalAlpha = 1;
    g.restore();
    // and in the middle they dance
    const x = side ? w / 2 + 54 : w / 2 - 54;
    const b = S(t * 4.6 + side);
    const y = h - 148 - Math.abs(b) * 14;
    g.lineCap = 'round';
    g.lineWidth = 19;
    for (const s of [-1, 1]) {
      g.strokeStyle = c;
      g.beginPath();
      g.moveTo(x + s * 8, y + 56);
      g.quadraticCurveTo(x + s * 44, y + 50 - b * s * 34, x + s * (38 + 8 * b), y + 14 - b * s * 44);
      g.stroke();
      g.strokeStyle = '#2a1a5e';
      g.beginPath();
      g.moveTo(x + s * 12, y + 92);
      g.lineTo(x + s * (18 + b * 6), h - 26);
      g.stroke();
    }
    round(g, x - 25, y + 34, 50, 72, 20);
    ink(g, c, 6);
    at(g, x, y, 0.98, b * 0.12, () => head(g, cast?.[team][side ? 0 : 1], c));
  }
  at(g, w / 2, 50, 0.72, 0, () => mirrorBall(g, t));
}

export const FILMS: Record<ArcadeKind, (g: G, t: number, cast?: Cast) => void> = { pong, worm: worms, bomb: bombs, micro, dance };

/** The last picture of the round, on every screen. */
export function thanks(g: G, t: number, color: string, i: number): void {
  const { w, h } = FILM;
  g.fillStyle = shine(g, '#1a0b3d', '#0a0420', 0, 0, 0, h);
  g.fillRect(0, 0, w, h);
  for (let k = 0; k < 26; k++) {
    const x = (Math.abs(S(k * 12.9 + i) * 43758.5) % 1) * w;
    const y = ((Math.abs(S(k * 78.2 + i) * 43758.5) % 1) * h + t * (16 + (k % 5) * 5)) % (h + 20);
    at(g, x, y - 10, 1, t * 0.8 + k, () => {
      g.fillStyle = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff'][k % 5];
      g.fillRect(-6, -3.5, 12, 7);
    });
  }
  const up = (k: number) => S(t * 1.2 - k * 0.5) * 5;
  word(g, 'TAK FOR', w / 2, h * 0.36 + up(0), 82, '#ffffff', { line: 18 });
  word(g, 'SPILLET!', w / 2, h * 0.64 + up(1), 92, color, { line: 20, wide: w - 50 });
}

// ───────────────────────────── the signs ─────────────────────────────

/** The sign on top of a machine: the picture first, and the name in front of it. */
export const SIGN = { w: 1024, h: 312 } as const;

const PICTURES: Record<ArcadeKind, (g: G) => void> = {
  pong(g) {
    // the ball has just been hit, very hard
    for (let i = 8; i >= 0; i--) {
      g.globalAlpha = 0.16 + (8 - i) * 0.09;
      dot(g, 512 - 40 + i * -34, 150 - i * 9 - i * i * 0.9, 34 - i * 3, i ? '#ffd23f' : '#ffffff', i ? 0 : 9);
    }
    g.globalAlpha = 1;
    for (const [x, c, r] of [[96, KIDS, 0.16], [928, ADULTS, -0.2]] as const) {
      at(g, x, 150, 1, r, () => {
        round(g, -33, -122, 66, 244, 28);
        ink(g, shine(g, '#ffffff', c, -33, -120, 33, 90), 11);
      });
    }
  },
  worm(g) {
    const body = (x0: number, y0: number, dir: number, colors: [string, string]) => {
      for (let i = 13; i > 0; i--) dot(g, x0 - dir * i * 31, y0 + S(i * 0.82) * 56, 44 - i * 1.6, colors[i % 2], 8);
    };
    body(452, 96, 1, [KIDS, '#ffe08a']);
    body(572, 214, -1, [ADULTS, '#ffffff']);
    at(g, 452, 92, 1.7, 0.1, () => wormHead(g, [KIDS, '#ffe08a'], 0.7));
    at(g, 572, 218, 1.7, Math.PI + 0.1, () => wormHead(g, [ADULTS, '#ffffff'], 0.7, undefined, ADULTS));
  },
  bomb(g) {
    for (const [x, s] of [[318, 1.5], [716, 1.7]] as const) at(g, x, 330, s, 0, () => towerCake(g));
    at(g, 110, 176, 1.62, -0.2, () => banger(g, 1.2));
    at(g, 914, 178, 1.62, 0.22, () => banger(g, 2.9, 0.15, 1));
  },
  micro(g) {
    at(g, 108, 152, 2.35, -0.16, () => goof(g, 0.6));
    at(g, 916, 152, 2.35, 0.2, () => goof(g, 2.4));
    for (let i = 0; i < 9; i++) at(g, 250 + i * 66, i % 2 ? 44 : 270, 1, i, () => word(g, '?!'[i % 2], 0, 0, 74, ['#ffd23f', '#ff4d8d', '#ffffff'][i % 3], { line: 14 }));
  },
  dance(g) {
    at(g, 104, 160, 2.35, 0, () => {
      mirrorBall(g, 0.4);
      at(g, 0, -4, 1, 0.06, () => shades(g));
    });
    [0, 1, 2, 3].forEach((d) => at(g, 806 + (d % 2) * 112, 92 + Math.floor(d / 2) * 122, 1, 0, () => arrow(g, [3, 0, 2, 1][d], 52, STEPS[d], 10)));
  },
};
/** Where the name stands on it, and how wide it may be. */
const NAME: Record<ArcadeKind, { x: number; wide: number }> = {
  pong: { x: 512, wide: 700 },
  worm: { x: 512, wide: 760 },
  bomb: { x: 512, wide: 620 },
  micro: { x: 512, wide: 640 },
  dance: { x: 480, wide: 566 },
};

export function sign(g: G, kind: ArcadeKind, name: string, color: string): void {
  const { w, h } = SIGN;
  g.fillStyle = color;
  g.fillRect(0, 0, w, h);
  g.save();
  g.translate(w / 2, h * 0.55);
  g.globalAlpha = 0.24;
  for (let i = 0; i < 22; i += 2) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.cos((i / 22) * TAU) * 700, S((i / 22) * TAU) * 700);
    g.lineTo(Math.cos(((i + 1) / 22) * TAU) * 700, S(((i + 1) / 22) * TAU) * 700);
    g.fillStyle = '#ffffff';
    g.fill();
  }
  g.restore();
  g.fillStyle = shine(g, 'rgba(26,11,51,0)', 'rgba(26,11,51,.5)', 0, 60, 0, h);
  g.fillRect(0, 0, w, h);
  PICTURES[kind](g);
  const n = NAME[kind];
  const gold = shine(g, '#ffffff', '#ffe27a', 0, h / 2 - 60, 0, h / 2 + 70);
  word(g, name, n.x, h / 2 + 8, 168, gold, { line: 46, wide: n.wide });
}
