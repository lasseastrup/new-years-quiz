import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { fade, stripes } from './kit.ts';
import { block, fit, font, lot, sheet, type Draw, type Room, type Spot } from './stue-land-kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  All the small things a New Year's Eve leaves behind on tables and floors:
//  cake, bottles, corks, crackers, sweets, cards, coins, books, crayons …
//  Each is built with its foot in the origin of its place; the ones that are
//  big enough to bump into say so themselves.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
export const RED = '#c4232f';
export const PAPERS: [string, string, string][] = [
  ['#b9202c', '#e8c48a', '#d9a441'],
  ['#1f5f4e', '#e9e2d0', '#c4232f'],
  ['#274a86', '#d9b24a', '#e9e2d0'],
  ['#d9cfb8', '#b9202c', '#b9202c'],
  ['#5a3a86', '#d99ac0', '#d9b24a'],
  ['#c8762a', '#eaddc0', '#1f5f4e'],
];

// ───────────────────────────── food and drink ─────────────────────────────

/** Kransekage: rings of marzipan with icing in zigzag and a flag on top. `old` = it has been under the sofa since last year. */
export function kransekage(s: Spot, rings: number, r0: number, old = false): number {
  const { m } = s.room;
  const step = (r0 - 1) / Math.max(1, rings);
  const t = 0.8;
  for (let i = 0; i < rings; i++) {
    const r = r0 - i * step;
    const y = t + i * t * 1.55;
    s.add(m.cake, ring(r, t, Math.max(14, Math.round(r * 5)), 8), old ? '#8a7a52' : '#cf9348', [(lot(i) - 0.5) * 0.14, y, (lot(i + 9) - 0.5) * 0.14], [HALF, 0, 0]);
    const n = Math.max(6, Math.round(r * 3.4));
    const pts: V3[] = [];
    for (let k = 0; k <= n * 2; k++) {
      const a = (k / (n * 2)) * TAU;
      const q = r + t * (k % 2 ? 0.95 : 0.55);
      pts.push([Math.cos(a) * q, y + (k % 2 ? -0.1 : 0.62), Math.sin(a) * q]);
    }
    s.add(m.gloss, taper(pts, [0.13, 0.13], 5, n * 4), old ? '#b9b79a' : '#f6efe0');
    // (a year is a long time for a cake)
    if (old) for (let k = 0; k < 7; k++) s.add(m.cloth, ball(0.3 + lot(k + i * 7) * 0.45, 7, 5), k % 3 ? '#5f7a5a' : '#8fa08a', [Math.cos(k * 2.1 + i) * r, y + 0.5, Math.sin(k * 2.1 + i) * r], [0, 0, 0], [1, 0.5, 1]);
  }
  return t + rings * t * 1.55;
}

/** A little paper flag on a stick. */
export function flag(s: Spot, h = 4, w = 2.6): void {
  const { m } = s.room;
  s.add(m.wood, cyl(0.08, 0.08, h, 6), '#d9c49a', [0, h / 2, 0]);
  s.add(m.gold, ball(0.17, 7, 5), '#d9a441', [0, h, 0]);
  const hh = w * 0.76;
  s.print(w, hh, flagArt, { px: 20, key: 'flag', pos: [w / 2, h - hh / 2 - 0.15, 0], seg: 6, bend: (x) => Math.sin(x * 2.4) * 0.14 });
}
export const flagArt: Draw = (c, w, h) => {
  c.fillStyle = '#c8102e';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#fbf6ec';
  c.fillRect(w * 0.31, 0, w * 0.13, h);
  c.fillRect(0, h * 0.42, w, h * 0.16);
};

/** Champagne: standing, or lying where it rolled to (`lying` = along +x). */
export function bottle(s: Spot, o: { lying?: boolean; corked?: boolean } = {}): void {
  const { m } = s.room;
  const g = o.lying ? s.at([-5, 1.62, 0], [0, 0, -HALF]) : s;
  g.add(m.gloss, turned([[0, 0.5], [1.2, 0.1], [1.6, 0.1], [1.62, 0.5], [1.62, 5.6], [1.35, 6.9], [0.72, 8.2], [0.62, 9.4], [0.78, 9.5], [0.78, 9.9], [0.5, 9.9], [0.45, 9]], 22), fade('#0f2a18', '#24522f', 0, 9));
  g.add(m.gold, turned([[1.12, 7.35], [0.76, 8.25], [0.67, 9.3], [0.66, 9.3]], 18), '#c9973f');
  if (o.corked) g.add(m.gold, turned([[0.66, 9.3], [0.85, 9.6], [0.95, 10.5], [0.6, 10.9], [0, 11]], 14), '#c9973f');
  g.print(3.8, 2.7, (c, w, h) => {
    c.fillStyle = '#e9dcb8';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#a87a2a';
    c.lineWidth = 3;
    c.strokeRect(5, 5, w - 10, h - 10);
    c.fillStyle = '#4a2a14';
    fit(c, 'KRAKILSKE', w / 2, h * 0.36, w * 0.8, h * 0.26);
    c.fillStyle = '#a02028';
    fit(c, 'Extra Bøvs', w / 2, h * 0.66, w * 0.72, h * 0.24, 600);
  }, { px: 30, key: 'champagne', pos: [0, 3.1, 0], seg: 8, bend: (x) => Math.sqrt(Math.max(0, 1.65 ** 2 - (x * 0.85) ** 2)) });
}

/** A champagne cork with its wire cage beside it. */
export function cork(s: Spot): void {
  const { m } = s.room;
  // pale, with dark specks, cut straight where it was in the bottle and swollen like a mushroom where it wasn't
  const speck = (x: number, y: number, z: number, out: THREE.Color): void => {
    const q = Math.sin(x * 11.3 + y * 7.1) * Math.sin(z * 12.7 - y * 5.3);
    out.set('#dcb98a').multiplyScalar(q > 0.7 ? 0.55 : 0.92 + 0.12 * q);
  };
  s.add(m.matte, cyl(0.62, 0.6, 0.08, 18), '#e2c398', [0, 0.04, 0]);
  s.add(m.matte, turned([[0.62, 0.04], [0.6, 0.45], [0.52, 0.95], [0.53, 1.15], [0.62, 1.28], [0.88, 1.52], [0.96, 1.9], [0.9, 2.2]], 20), speck);
  s.add(m.foil, turned([[0.95, 2.06], [0.9, 2.26], [0.66, 2.46], [0, 2.54]], 18), '#d9a441');
  s.add(m.foil, plate((q) => star(q, 0.4, 0.46), 0.04, 0.01), '#a3202c', [0, 2.55, 0], [-HALF, 0, 0]);
  for (let i = 0; i < 4; i++) s.add(m.metal, taper([0, 1, 2, 3].map((k): V3 => {
    const a = i * HALF + 0.3;
    const [r, y] = [[0.98, 2.02], [0.98, 1.7], [0.7, 1.32], [0.57, 1.06]][k];
    return [Math.cos(a) * r, y, Math.sin(a) * r];
  }), [0.035, 0.035], 4, 6), '#b9bcc4');
  s.add(m.metal, ring(0.57, 0.04, 20, 4), '#b9bcc4', [0, 1.06, 0], [HALF, 0, 0]);
}

export function glass(s: Spot, fill = 0.6): void {
  const { m } = s.room;
  s.add(m.gloss, turned([[0, 0], [1.4, 0], [1.4, 0.12], [0.2, 0.34], [0.13, 2.8]], 16), '#b9c4cf');
  // (real glass would be another layer to draw: silver with golden wine in it does as well from down here)
  s.add(m.gloss, turned([[0.13, 2.8], [0.6, 3.3], [0.78, 5], [0.7, 7]], 16), fade('#d9a83c', '#dfe6ec', 2.8 + fill * 3.6, 3 + fill * 3.7));
}

/** Pepper nuts, small round biscuits as hard as stones. */
export function pepperNuts(s: Spot, n: number, r: number, solid = false): void {
  const { m } = s.room;
  for (let i = 0; i < n; i++) {
    const [a, q] = [i * 2.4, Math.sqrt((i + 0.4) / n) * r];
    const k = 0.62 + lot(i + n) * 0.22;
    const [x, z] = [Math.cos(a) * q, Math.sin(a) * q];
    s.add(m.cake, ball(k, 12, 8), (_x, y, _z, out) => out.set('#8d5426').lerp(new THREE.Color('#c98c48'), Math.min(1, Math.max(0, y / 1.1))), [x, k * 0.72, z], [0, a, 0], [1, 0.8, 1]);
    if (solid) s.post(k * 0.9, k * 1.4, x, z);
  }
}

/** The almond present: a marzipan pig with a ribbon. Somebody has already tasted it. */
export function marzipanPig(s: Spot): void {
  const { m } = s.room;
  const P = '#e2a494';
  s.add(m.soft, ball(1.5, 20, 14), P, [0, 1.75, 0], [0, 0, 0], [1.5, 1, 1.02]);
  s.add(m.soft, ball(1.05, 16, 12), P, [2.1, 2.15, 0], [0, 0, 0], [1, 0.95, 0.95]);
  s.add(m.soft, cyl(0.46, 0.5, 0.6, 14), '#d58a7c', [3.2, 2, 0], [0, 0, -HALF]);
  for (const k of [-1, 1]) {
    s.add(m.matte, ball(0.1, 6, 5), '#4a1f1a', [3.52, 2.02, k * 0.16]);
    s.add(m.gloss, ball(0.15, 8, 6), '#15100c', [2.86, 2.62, k * 0.46]);
    s.add(m.soft, cone(0.42, 0.85, 10), P, [2.05, 3.2, k * 0.6], [k * 0.4, 0, -0.25], [1, 1, 0.45]);
    for (const x of [-1.2, 1.1]) s.add(m.soft, cyl(0.42, 0.5, 1, 10), P, [x, 0.5, k * 0.75]);
  }
  s.add(m.soft, taper([[-2.1, 1.9, 0], [-2.6, 2.3, 0.2], [-2.5, 2.7, -0.1], [-2.9, 2.6, 0]], [0.18, 0.1], 6, 10), P);
  s.add(m.gloss, ring(1.36, 0.2, 24, 6), RED, [0.85, 1.85, 0], [0, HALF, 0]);
  for (const k of [-1, 1]) s.add(m.gloss, ball(0.5, 10, 8), RED, [0.85, 3.45, k * 0.48], [k * 0.5, 0, 0], [0.5, 0.6, 1]);
}

export function clementine(s: Spot, peel = false): void {
  const { m } = s.room;
  s.add(peel ? m.soft : m.peel, ball(1.15, 18, 12), peel ? '#e6a65a' : '#d9701c', [0, 1.02, 0], [0, 0, 0], [1, 0.88, 1]);
  if (!peel) {
    s.add(m.matte, cyl(0.14, 0.1, 0.24, 6), '#4a5a2a', [0, 2.05, 0]);
    s.add(m.matte, ball(0.6, 8, 5), '#2f5a2c', [0.5, 2.05, 0.1], [0, 0, 0.2], [1, 0.08, 0.5]);
    return;
  }
  for (let k = 0; k < 9; k++) s.add(m.matte, ring(1.14, 0.03, 14, 4), '#efd3a0', [0, 1.02, 0], [0, (k / 9) * Math.PI, 0], [1, 0.88, 1]);
  // its peel, taken off in one piece
  s.add(m.leaflet, sheet(30, 3, (u, v) => {
    const a = u * 9.2;
    const r = 2 + u * 1.5;
    return [Math.cos(a) * r + 0.4, 0.12 + (1 - u) * 0.5 + (v - 0.5) * 0.7 * Math.sin(a * 0.7), Math.sin(a) * r + (v - 0.5) * 0.9];
  }), '#cf661a');
}

/** Wrapped sweets: `long` toffees with twisted ends, or round boiled ones. */
export function sweet(s: Spot, color: string, long = false): void {
  const { m } = s.room;
  s.add(m.gloss, ball(0.62, 11, 7), stripes([color, '#f2e8d6'], 0.24, 'x'), [0, 0.6, 0], [0, 0, 0], long ? [1.7, 0.85, 0.85] : [1.1, 0.92, 1]);
  const e = long ? 1.05 : 0.66;
  // the paper is twisted at both ends and opens like a little fan
  for (const k of [-1, 1]) s.add(m.leaflet, sheet(8, 1, (u, v): V3 => [k * (e - 0.1 + v * 0.6), (u - 0.5) * (0.16 + v * 0.8), (Math.round(u * 8) % 2 ? 0.1 : -0.1) * v]), (x, _y, _z, out) => out.set(Math.abs(x) > e + 0.4 ? '#f2e8d6' : color), [0, 0.6, 0], [k * 0.5 + 0.5, 0, 0]);
}

// ───────────────────────────── party things ─────────────────────────────

const HATS: [string, string][] = [['#b9202c', '#e8c25a'], ['#274a86', '#e9e2d0'], ['#1f6f5c', '#e8c25a'], ['#7a3f96', '#efb0cf']];
export function partyHat(s: Spot, k: number, r = 2.5, h = 6.4): void {
  const { m } = s.room;
  const [a, b] = HATS[k % 4];
  const c1 = new THREE.Color(a);
  const c2 = new THREE.Color(b);
  s.add(m.gloss, turned([[r, 0], [r * 0.985, 0.05], [0.06, h]], 28), (x, y, z, out) => {
    const q = k % 2 ? Math.sin(Math.atan2(z, x) * 6 + y * 1.4) : Math.sin(y * 3.2);
    out.copy(q > 0.1 ? c2 : c1);
  });
  s.add(m.cloth, ball(0.75, 12, 9), b, [0, h, 0]);
  for (let i = 0; i < 18; i++) s.add(m.cloth, ball(0.24, 6, 4), b, [Math.cos((i / 18) * TAU) * r, 0.2, Math.sin((i / 18) * TAU) * r]);
}

/** A cracker, pulled or not. */
export function cracker(s: Spot, color: string, pulled = false): void {
  const { m } = s.room;
  const part = (x: number, len: number, frayed: boolean) => {
    s.add(m.gloss, cyl(0.85, 0.85, len, 16, frayed), stripes([color, '#d9b24a', color, color], 0.5, 'x'), [x, 0.86, 0], [0, 0, HALF]);
  };
  if (!pulled) part(0, 3, false);
  else {
    part(-1.8, 2, true);
    part(2.4, 1.4, true);
    for (let i = 0; i < 9; i++) s.add(m.matte, block(0.7 + lot(i) * 0.7, 0.05, 0.14, 0.01), PAPERS[i % 6][1], [lot(i + 5) * 2.4 - 0.9, 0.1, lot(i + 40) * 3 - 1.5], [0, lot(i + 70) * 6, 0]);
  }
  for (const k of [-1, 1]) {
    const x = k * (pulled ? 3.4 : 1.8);
    s.add(m.gloss, turned([[0.3, 0], [0.62, 0.5], [0.95, 1.4], [0.85, 1.4], [0.3, 0.4]], 14), color, [x, 0.86, 0], [0, 0, -k * HALF]);
    s.add(m.gold, ring(0.34, 0.09, 12, 5), '#d9a441', [x, 0.86, 0], [0, HALF, 0]);
  }
}

/** A long paper streamer that somebody has blown across the floor: it follows the points and curls on its way. */
export function streamer(s: Spot, pts: V3[], color: string, turns = 7, r = 0.5, w = 0.55): void {
  const curve = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
  const n = Math.round(turns * 15);
  const p = new THREE.Vector3();
  const t = new THREE.Vector3();
  s.add(s.room.m.leaflet, sheet(n, 1, (u, v) => {
    curve.getPointAt(u, p);
    curve.getTangentAt(u, t);
    const a = u * turns * TAU;
    // a spring lying on its side
    const [sx, sz] = [-t.z, t.x];
    const side = Math.cos(a) * r;
    return [p.x + sx * side + t.x * (v - 0.5) * w, Math.max(0.06, p.y + r + Math.sin(a) * r), p.z + sz * side + t.z * (v - 0.5) * w];
  }), color);
}

/** Confetti, spread by a function that says where. */
export function confetti(room: Room, n: number, at: (i: number) => [number, number, number]): THREE.InstancedMesh {
  const cols = ['#d9304a', '#e0ae2f', '#2f8fb0', '#4fa05a', '#8a5ab8', '#e8e0d0', '#d9782a'].map((c) => new THREE.Color(c));
  const im = room.many(
    (s) => s.add(room.m.leaflet, new THREE.CircleGeometry(0.2, 7).rotateX(-HALF), '#ffffff'),
    [...Array(n).keys()].map((i) => {
      const [x, y, z] = at(i);
      return { x, y: y + 0.05 + lot(i * 11) * 0.04, z, rot: lot(i * 5) * 6, tilt: (lot(i * 3) - 0.5) * 0.6, scale: 0.7 + lot(i * 13) * 0.7 };
    }),
    [...Array(n).keys()].map((i) => cols[Math.floor(lot(i * 17) * cols.length)]),
  );
  im.userData.noCast = true;
  return im;
}

// ───────────────────────────── paper, pencils, books ─────────────────────────────

const SUITS = ['♥', '♠', '♦', '♣'];
/** A playing card, lying (the back or the face up) or for building with. */
export function card(s: Spot, value: string, suit: number, o: { back?: boolean; w?: number; lift?: number } = {}): void {
  const w = o.w ?? 4.4;
  const h = w * 1.42;
  const y = o.lift ?? 0.08;
  if (o.back) {
    s.print(w, h, cardBack, { px: 24, key: 'cardback', pos: [0, y, 0], rot: [-HALF, 0, 0], seg: 4, bend: (x, z) => (x * x + z * z) * 0.008 });
    return;
  }
  s.print(w, h, (c, W, H) => {
    c.fillStyle = '#f1ead9';
    c.fillRect(0, 0, W, H);
    c.strokeStyle = '#a89c84';
    c.lineWidth = 2;
    c.strokeRect(1, 1, W - 2, H - 2);
    c.fillStyle = suit % 2 ? '#1c1a20' : '#c0202c';
    c.font = font(W * 0.24);
    c.fillText(value, W * 0.17, H * 0.12);
    c.font = font(W * 0.2);
    c.fillText(SUITS[suit], W * 0.17, H * 0.25);
    c.save();
    c.translate(W, H);
    c.rotate(Math.PI);
    c.font = font(W * 0.24);
    c.fillText(value, W * 0.17, H * 0.12);
    c.font = font(W * 0.2);
    c.fillText(SUITS[suit], W * 0.17, H * 0.25);
    c.restore();
    c.font = font(W * 0.62);
    c.fillText(SUITS[suit], W / 2, H * 0.52);
  }, { px: 24, key: `card${value}${suit}`, pos: [0, y, 0], rot: [-HALF, 0, 0], seg: 4, bend: (x, z) => (x * x + z * z) * 0.008 });
}
export const cardBack: Draw = (c, w, h) => {
  c.fillStyle = '#efe6d2';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#a3202c';
  c.fillRect(w * 0.07, h * 0.05, w * 0.86, h * 0.9);
  c.strokeStyle = '#e6c8a0';
  c.lineWidth = 1.6;
  c.save();
  c.beginPath();
  c.rect(w * 0.1, h * 0.07, w * 0.8, h * 0.86);
  c.clip();
  for (let i = -12; i < 24; i++)
    for (const k of [-1, 1]) {
      c.beginPath();
      c.moveTo(i * w * 0.12, 0);
      c.lineTo(i * w * 0.12 + k * h, h);
      c.stroke();
    }
  c.restore();
};

export function crayon(s: Spot, color: string, len = 6.4, r = 0.55): void {
  const { m } = s.room;
  const g = s.at([0, r, 0], [0, 0, HALF]);
  g.add(m.wax, turned([[0, -len / 2], [r * 0.96, -len / 2], [r * 0.96, len / 2 - 1.5], [r * 0.55, len / 2 - 1.3], [r * 0.2, len / 2], [0, len / 2 + 0.05]], 12), color);
  g.add(m.matte, turned([[r, -len / 2 + 0.5], [r, len / 2 - 1.9]], 12), new THREE.Color(color).multiplyScalar(0.75));
  for (const y of [-len / 2 + 0.75, len / 2 - 2.2]) g.add(m.matte, cyl(r * 1.02, r * 1.02, 0.18, 12), '#1a1614', [0, y, 0]);
}

/** A child's drawing of the family's robot. */
export function kurtDrawing(s: Spot, w = 15, h = 11): void {
  s.print(w, h, (c, W, H) => {
    c.fillStyle = '#eee7d6';
    c.fillRect(0, 0, W, H);
    c.lineJoin = c.lineCap = 'round';
    // wax crayon: every line is drawn three times, never quite the same
    const pen = (col: string, lw: number, path: () => void) => {
      for (let k = 0; k < 3; k++) {
        c.save();
        c.translate((lot(k + lw) - 0.5) * 3, (lot(k * 3 + lw) - 0.5) * 3);
        c.strokeStyle = col;
        c.globalAlpha = 0.62;
        c.lineWidth = lw;
        c.beginPath();
        path();
        c.stroke();
        c.restore();
      }
    };
    const scrawl = (col: string, x: number, y: number, ww: number, hh: number, step = 8) =>
      pen(col, step * 0.8, () => {
        for (let q = 0; q <= ww; q += step) c.lineTo(x + q, q / step % 2 ? y : y + hh);
      });
    scrawl('#8ec9e8', 10, 14, W - 20, 34, 13);
    scrawl('#5aa84c', 10, H - 40, W - 20, 28, 12);
    // the sun, of course
    pen('#e8b52c', 7, () => c.arc(W * 0.1, H * 0.16, 26, 0, TAU));
    for (let i = 0; i < 9; i++) pen('#e8b52c', 5, () => { c.moveTo(W * 0.1 + Math.cos(i * 0.7) * 36, H * 0.16 + Math.sin(i * 0.7) * 36); c.lineTo(W * 0.1 + Math.cos(i * 0.7) * 56, H * 0.16 + Math.sin(i * 0.7) * 56); });
    // Kurt: a round head with a dark screen, a crooked aerial and his party hat
    const x = W * 0.46;
    const y = H * 0.46;
    scrawl('#3a4a8c', x - 62, y - 34, 124, 62, 7);
    pen('#4a4a55', 6, () => c.roundRect(x - 84, y - 58, 168, 112, 46));
    pen('#4ac8d8', 9, () => c.arc(x - 30, y - 8, 10, 0, TAU));
    pen('#4ac8d8', 9, () => c.arc(x + 30, y - 8, 10, 0, TAU));
    pen('#4ac8d8', 6, () => c.arc(x, y + 8, 26, 0.35, Math.PI - 0.35));
    pen('#8a8a95', 6, () => { c.moveTo(x + 46, y - 60); c.lineTo(x + 58, y - 92); c.lineTo(x + 74, y - 104); });
    pen('#e2702a', 9, () => c.arc(x + 78, y - 108, 8, 0, TAU));
    pen('#d8402c', 8, () => { c.moveTo(x - 62, y - 52); c.lineTo(x - 26, y - 128); c.lineTo(x + 14, y - 58); });
    pen('#e8b52c', 7, () => { c.moveTo(x - 50, y - 76); c.lineTo(x + 2, y - 82); });
    pen('#4a4a55', 6, () => c.roundRect(x - 50, y + 58, 100, 74, 22));
    pen('#e85a9a', 6, () => { c.moveTo(x - 14, y + 108); c.lineTo(x - 6, y + 80); c.lineTo(x + 2, y + 108); c.moveTo(x + 16, y + 80); c.lineTo(x + 16, y + 108); });
    pen('#4a4a55', 6, () => { c.moveTo(x - 52, y + 78); c.lineTo(x - 104, y + 52); c.moveTo(x + 52, y + 78); c.lineTo(x + 106, y + 44); });
    pen('#4a4a55', 6, () => { c.moveTo(x - 24, y + 134); c.lineTo(x - 26, y + 158); c.moveTo(x + 24, y + 134); c.lineTo(x + 28, y + 158); });
    c.fillStyle = '#c8302c';
    c.save();
    c.translate(W * 0.83, H * 0.3);
    c.rotate(0.08);
    fit(c, 'KURT', 0, 0, W * 0.27, H * 0.2);
    c.fillStyle = '#3a6ab0';
    fit(c, 'er vores\nven', 4, H * 0.22, W * 0.25, H * 0.21, 600);
    c.restore();
    pen('#d8402c', 7, () => { const [hx, hy] = [W * 0.84, H * 0.72]; c.moveTo(hx, hy + 24); c.bezierCurveTo(hx - 44, hy - 8, hx - 22, hy - 36, hx, hy - 12); c.bezierCurveTo(hx + 22, hy - 36, hx + 44, hy - 8, hx, hy + 24); });
  }, { px: 44, key: 'kurt', pos: [0, 0.07, 0], rot: [-HALF, 0, 0], seg: 10, bend: (x, y) => 0.05 * Math.sin(x * 0.6) + Math.max(0, x + y - w * 0.62) ** 2 * 0.06 });
}

const COVERS: { title: string; by: string; c: string; ink: string; sign: string }[] = [
  { title: '1000 LEGE\nMED ELASTIK', by: 'bind 1 af 9', c: '#a3262e', ink: '#efdcae', sign: '○' },
  { title: 'REGLERNE\n(LANG UDGAVE)', by: 'af Far', c: '#24485e', ink: '#e8d9b0', sign: '§' },
  { title: 'KUNSTEN\nAT TABE', by: 'af Onkel Bent', c: '#2f5f4a', ink: '#efdcae', sign: '☂' },
  { title: 'MISSER\nEN BIOGRAFI', by: 'autoriseret', c: '#b06a24', ink: '#fff0d0', sign: '☾' },
  { title: 'STORE SPØRGSMÅL\nSMÅ SVAR', by: 'quizbog', c: '#5a3a72', ink: '#f0d9a0', sign: '?' },
  { title: 'KRANSEKAGE\nFOR VIDEREKOMNE', by: '18 ringe', c: '#8a6420', ink: '#fff2d2', sign: '◎' },
  { title: 'HVOR ER\nFJERNBETJENINGEN?', by: 'krimi', c: '#2a2a38', ink: '#e0b050', sign: '!' },
  { title: 'NISSER\nI NORDEN', by: 'felthåndbog', c: '#7a2c30', ink: '#e9e2d0', sign: '▲' },
];
/** A book lying down: `k` picks the title. Its middle is in the origin, its back towards −x. */
export function book(s: Spot, k: number, w = 7, d = 9.6, h = 1.3): void {
  const { m } = s.room;
  const b = COVERS[k % COVERS.length];
  const c = new THREE.Color(b.c);
  for (const y of [0.09, h - 0.09]) s.add(m.linen, block(w, 0.2, d, 0.08), c, [0, y, 0]);
  s.add(m.linen, cyl(h * 0.5, h * 0.5, d, 12), c, [-w / 2 + 0.05, h / 2, 0], [HALF, 0, 0], [0.55, 1, 1]);
  // the pages: thin lines along the edges
  s.add(m.matte, block(w - 0.5, h - 0.36, d - 0.6, 0.04), (_x, y, _z, out) => out.set(Math.sin(y * 40) > 0.3 ? '#cbbd9c' : '#e6dabd'), [0.08, h / 2, 0]);
  s.print(w * 0.86, d * 0.9, (q, W, H) => {
    q.fillStyle = b.c;
    q.fillRect(0, 0, W, H);
    q.strokeStyle = b.ink;
    q.lineWidth = 2.5;
    q.strokeRect(6, 6, W - 12, H - 12);
    q.fillStyle = b.ink;
    fit(q, b.title, W / 2, H * 0.27, W * 0.8, H * 0.26);
    q.font = font(H * 0.3);
    q.fillText(b.sign, W / 2, H * 0.6);
    fit(q, b.by, W / 2, H * 0.87, W * 0.7, H * 0.085, 500);
  }, { px: 21, key: `book${k % COVERS.length}`, pos: [0.15, h + 0.012, 0], rot: [-HALF, 0, 0] });
}

export function coin(s: Spot, k = 0, lying = true): void {
  const { m } = s.room;
  const r = [0.95, 1.05, 1.2][k % 3];
  const col = ['#c9a06a', '#b9bcc4', '#d9a441'][k % 3];
  const g = s.at([0, lying ? 0.1 : r, 0], lying ? [0, 0, 0] : [HALF, 0, 0]);
  // the small ones have a hole in the middle and a heart on each side of it
  g.add(m.gold, turned([[0.22, -0.09], [r * 0.93, -0.09], [r, -0.05], [r, 0.05], [r * 0.93, 0.09], [r * 0.86, 0.05], [0.4, 0.05], [0.34, 0.09], [0.22, 0.09], [0.22, -0.09]], 26), col);
  for (let i = 0; i < 3; i++) g.add(m.gold, ball(0.16, 7, 5), col, [Math.cos(i * 2.1) * r * 0.62, 0.06, Math.sin(i * 2.1) * r * 0.62], [0, 0, 0], [1, 0.4, 1]);
}

export function puzzle(s: Spot, color: string): void {
  s.add(s.room.m.matte, plate((q) => {
    const e = 1.1;
    q.moveTo(-e, -e);
    q.lineTo(-0.35, -e);
    q.bezierCurveTo(-0.7, -e - 0.9, 0.7, -e - 0.9, 0.35, -e);
    q.lineTo(e, -e);
    q.lineTo(e, -0.35);
    q.bezierCurveTo(e - 0.85, -0.7, e - 0.85, 0.7, e, 0.35);
    q.lineTo(e, e);
    q.lineTo(0.35, e);
    q.bezierCurveTo(0.7, e + 0.9, -0.7, e + 0.9, -0.35, e);
    q.lineTo(-e, e);
    q.lineTo(-e, 0.35);
    q.bezierCurveTo(-e + 0.85, 0.7, -e + 0.85, -0.7, -e, -0.35);
  }, 0.22, 0.04), color, [0, 0.16, 0], [-HALF, 0, 0]);
}

export function star3(s: Spot, r: number, color = '#d9a441'): void {
  s.add(s.room.m.gold, plate((q) => star(q, r, 0.46), r * 0.24, r * 0.06), color);
}

/** A ball with the room in it: chrome, or coloured glass. */
export function bauble(s: Spot, r: number, color: string, cap = true, seg = 26): void {
  const { m } = s.room;
  s.add(s.room.mirror, ball(r, seg, Math.round(seg * 0.7)), color, [0, r, 0]);
  if (!cap) return;
  const g = s.at([0, r, 0], [0.9, 0.4, 0.3]);
  g.add(m.gold, cyl(r * 0.2, r * 0.2, r * 0.22, 12), '#d9a441', [0, r * 1.05, 0]);
  g.add(m.gold, ring(r * 0.13, r * 0.03, 12, 5), '#d9a441', [0, r * 1.28, 0]);
}

// ───────────────────────────── presents ─────────────────────────────

/** A present: paper with a pattern, ribbon and bow. */
export function gift(s: Spot, w: number, h: number, d: number, k: number): void {
  const { m } = s.room;
  const [paper, ink, ribbon] = PAPERS[k % PAPERS.length];
  const u = Math.min(w, h, d);
  s.add(m.gloss, block(w, h, d, u * 0.04), fade(new THREE.Color(paper).multiplyScalar(0.72).getStyle(), paper, 0, h * 0.7), [0, h / 2, 0]);
  const e = 0.05;
  if (k % 3 === 0) for (let i = 1; i < 7; i++) s.add(m.matte, block(w + e, h * 0.045, d + e, 0.01), ink, [0, (i / 7) * h, 0]);
  else if (k % 3 === 1) {
    for (let i = 0; i < 34; i++) {
      const [f, a, b] = [i % 5, lot(i + k * 9) - 0.5, lot(i * 3 + k) - 0.5];
      const p: V3 = f === 4 ? [a * w * 0.9, h, b * d * 0.9] : f % 2 ? [a * w * 0.9, (b + 0.5) * h * 0.9 + h * 0.05, (f - 2) * d * 0.5] : [(f - 1) * w * 0.5, (b + 0.5) * h * 0.9 + h * 0.05, a * d * 0.9];
      s.add(m.matte, cyl(u * 0.055, u * 0.055, 0.08, 8), ink, p, f === 4 ? [0, 0, 0] : f % 2 ? [HALF, 0, 0] : [0, 0, HALF]);
    }
  } else for (let i = 1; i < 7; i++) s.add(m.matte, block(w * 0.045, h + e, d + e, 0.01), ink, [(i / 7 - 0.5) * w, h / 2, 0]);
  s.add(m.gloss, block(w * 0.12, h + 0.2, d + 0.2, 0.04), ribbon, [0, h / 2, 0]);
  s.add(m.gloss, block(w + 0.2, h + 0.2, d * 0.12, 0.04), ribbon, [0, h / 2, 0]);
  const top = s.at([0, h + 0.1, 0], [0, 0.5, 0]);
  for (const q of [-1, 1]) {
    top.add(m.gloss, ring(u * 0.17, u * 0.045, 16, 6), ribbon, [q * u * 0.18, u * 0.12, 0], [0, 0, q * 0.5], [1, 0.72, 2.6]);
    top.add(m.gloss, block(u * 0.4, u * 0.03, u * 0.12, 0.01), ribbon, [q * u * 0.26, u * 0.03, u * 0.12], [0, -q * 0.6, -q * 0.06]);
  }
  top.add(m.gloss, ball(u * 0.075, 10, 8), ribbon, [0, u * 0.1, 0]);
}

/** A wooden or cardboard sign on a stick, for those who can read. */
export function signpost(s: Spot, text: string, o: { w?: number; h?: number; y?: number; ink?: string; paper?: string; px?: number; key?: string } = {}): void {
  const { m } = s.room;
  const [w, h, y] = [o.w ?? 5, o.h ?? 2.6, o.y ?? 3.4];
  s.add(m.wood, cyl(0.16, 0.14, y + h * 0.4, 7), '#a87844', [0, (y + h * 0.4) / 2, -0.1]);
  s.add(m.wood, block(w + 0.24, h + 0.24, 0.16, 0.06), '#8a5c30', [0, y, 0]);
  s.print(w, h, (c, W, H) => {
    c.fillStyle = o.paper ?? '#e9dcbc';
    c.fillRect(0, 0, W, H);
    c.fillStyle = o.ink ?? '#3a2418';
    fit(c, text, W / 2, H / 2, W * 0.88, H * 0.84);
  }, { px: o.px ?? 36, key: o.key, pos: [0, y, 0.1] });
}

