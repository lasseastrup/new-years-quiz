import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, turned, type V3 } from '../../figures/shapes.ts';
import { fade, pillow, stripes, type Hero } from './kit.ts';
import { chessman } from './stue-land-big.ts';
import { battery, standing } from './fest.ts';
import { flag, kransekage, signpost } from './stue-land-bits.ts';
import { block, fit, lot, sheet, type Room, type Spot } from './stue-land-kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Toys as big as houses, because to whoever runs around down here that's what
//  they are: a castle of building blocks, a doll's house, two gates made of
//  books with a ruler for a bridge, and a game of chess without its king.
//  One can run through all of them, and up on most.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
const sm = THREE.MathUtils.smoothstep;

const RED = '#b3262e';
const BLUE = '#2b5c96';
const YELLOW = '#d99a26';
const GREEN = '#39804f';
const PINE = '#c4935a';
const CREAM = '#ded2b8';

// ───────────────────────────── the castle ─────────────────────────────

/** One wooden building block: never put down quite straight, and its paint is thinner towards the bottom. */
function brick(s: Spot, p: V3, w: number, h: number, d: number, color: string): void {
  const n = p[0] * 7.3 + p[1] * 3.1 + p[2] * 5.7;
  const c = new THREE.Color(color);
  s.add(color === PINE ? s.room.m.wood : s.room.m.paint, block(w - 0.04, h - 0.03, d - 0.04, 0.16), (_x, y, _z, out) => out.copy(c).multiplyScalar(0.86 + 0.14 * sm(y, p[1], p[1] + h)), [p[0] + (lot(n) - 0.5) * 0.1, p[1] + h / 2, p[2] + (lot(n + 1) - 0.5) * 0.1], [0, (lot(n + 2) - 0.5) * 0.035, 0]);
}

/** A letter cube: the kind every family has a box of. */
function letter(s: Spot, p: V3, size: number, text: string, color: string, turn = 0): void {
  const g = s.at([p[0], p[1] + size / 2, p[2]], [0, turn, 0]);
  g.add(s.room.m.wood, block(size, size, size, 0.2), '#d2ab74');
  for (let i = 0; i < 4; i++) {
    const a = i * HALF;
    g.print(size * 0.82, size * 0.82, (c, w, h) => {
      c.fillStyle = '#dcb981';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = color;
      c.lineWidth = w * 0.075;
      c.strokeRect(w * 0.06, h * 0.06, w * 0.88, h * 0.88);
      c.fillStyle = color;
      fit(c, text, w / 2, h * 0.54, w * 0.72, h * 0.86, 800);
    }, { px: 26, key: `abc${text}${color}`, pos: [Math.sin(a) * (size / 2 + 0.012), 0, Math.cos(a) * (size / 2 + 0.012)], rot: [0, a, 0] });
  }
}

/** A window with somebody at home. */
function lit(s: Spot, p: V3, w: number, h: number, turn = 0): void {
  const { m, glows } = s.room;
  const g = s.at(p, [0, turn, 0]);
  g.add(m.matte, plate((q) => {
    q.moveTo(-w / 2 - 0.18, -0.18);
    q.lineTo(w / 2 + 0.18, -0.18);
    q.lineTo(w / 2 + 0.18, h - w / 2);
    q.absarc(0, h - w / 2, w / 2 + 0.18, 0, Math.PI, false);
  }, 0.14, 0.02), '#3a2417', [0, 0, 0]);
  g.add(m.glow, plate((q) => {
    q.moveTo(-w / 2, 0);
    q.lineTo(w / 2, 0);
    q.lineTo(w / 2, h - w / 2);
    q.absarc(0, h - w / 2, w / 2, 0, Math.PI, false);
  }, 0.05, 0), (_x, y, _z, out) => out.setRGB(2.1, 1.05, 0.34).multiplyScalar(0.55 + 0.6 * (1 - y / h)), [0, 0, 0.09]);
  glows.add(g.out(0, h * 0.5, 0.5), w * 5, '#ff9a3c', 0.3);
}

export function castle(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('castle').at([h.x, 0, h.z], [0, h.rot ?? 0, 0], h.scale ?? 1);
  const spire = (x: number, y: number, z: number, r: number, hh: number, c: string) => {
    s.add(m.varnish, cone(r, hh, 4), fade(new THREE.Color(c).multiplyScalar(0.8).getStyle(), c, y, y + hh), [x, y + hh / 2, z], [0, Math.PI / 4 + 0.05, 0], [1, 1, 1]);
    flag(s.at([x, y + hh - 0.3, z], [0, 0.5, 0]), 3, 2.2);
  };
  const battlements = (x0: number, x1: number, z: number, y: number, along: 'x' | 'z', c: string) => {
    const n = Math.round(Math.abs(x1 - x0) / 1.9);
    for (let i = 0; i <= n; i++) {
      const t = x0 + ((x1 - x0) * i) / n;
      const p: V3 = along === 'x' ? [t, y, z] : [z, y, t];
      s.add(m.paint, block(0.9, 0.7, 0.9, 0.12), c, [p[0], p[1] + 0.35, p[2]], [0, (lot(t * 3 + z) - 0.5) * 0.2, 0]);
    }
  };

  // two towers by the gate, five blocks high, no two of a colour next to each other
  for (const k of [-1, 1]) {
    const cols = k < 0 ? [BLUE, YELLOW, RED, CREAM] : [RED, GREEN, YELLOW, BLUE];
    cols.forEach((c, i) => brick(s, [k * 8.5, i * 2.75, 6], 5.1 - i * 0.12, 2.75, 5.1 - i * 0.12, c));
    s.add(m.wood, block(5.6, 0.7, 5.6, 0.16), PINE, [k * 8.5, 11.35, 6]);
    spire(k * 8.5, 11.7, 6, 3.7, 4.6, k < 0 ? RED : BLUE);
    lit(s, [k * 8.5, 6.4, 8.52], 1.3, 2.4);
    lit(s, [k * 8.5 - k * 2.48, 7, 6], 1.1, 2, -k * HALF);
    s.solid(2.55, 2.55, 16, { x: k * 8.5, z: 6 });
    // the gate's own pillars
    s.add(m.paint, cyl(1.18, 1.18, 6.4, 18), stripes([k < 0 ? YELLOW : GREEN, CREAM], 1.6, 'y'), [k * 4.7, 3.2, 6]);
    s.solid(1.2, 1.2, 9, { x: k * 4.7, z: 6 });
  }
  // the arch: one big curved block, and the year that's on its way
  s.add(m.paint, plate((q) => {
    q.moveTo(-5.9, 0);
    q.lineTo(-3.4, 0);
    q.absarc(0, 0, 3.4, Math.PI, 0, true);
    q.lineTo(5.9, 0);
    q.lineTo(5.9, 4.2);
    q.lineTo(-5.9, 4.2);
  }, 2.5, 0.12), RED, [0, 6.4, 6]);
  s.solid(5.9, 1.3, 13, { z: 6, bottom: 6.4 });
  [['2', BLUE], ['0', RED], ['2', GREEN], ['7', '#c97a1c']].forEach(([t, c], i) => letter(s, [-3.9 + i * 2.6, 10.72, 6 + (i % 2) * 0.2], 2.4, t, c, (lot(i + 60) - 0.5) * 0.24));
  // a lolly stick for a drawbridge, and birthday candles instead of torches, right in the nooks beside the gate
  s.add(m.wood, plate((q) => {
    q.absarc(-2.1, 0, 1.15, HALF, -HALF, false);
    q.absarc(2.1, 0, 1.15, -HALF, HALF, false);
  }, 0.2, 0.05), '#d8b27a', [0, 0.14, 9.3], [-HALF, 0, HALF]);
  for (const k of [-1, 1]) {
    const c = s.at([k * 5.1, 0, 8.1]);
    s.solid(0.45, 0.45, 3.6, { x: k * 5.5, z: 7.65 });
    c.add(m.gloss, turned([[0, 0], [0.8, 0], [0.7, 0.35], [0.42, 0.5]], 12), CREAM);
    c.add(m.wax, cyl(0.3, 0.28, 3.4, 10), stripes([k < 0 ? '#4a8ac0' : '#c85a72', '#f0e2cc'], 0.4, 'y'), [0, 1.9, 0]);
    room.glows.flame(c.out(0, 3.6, 0), 1.5, 2.5);
    room.glows.add(c.out(0, 4.2, 0), 12, '#ff9b45', 0.55, 1);
    c.post(0.55, 3.6);
  }
  signpost(s.at([7.6, 0, 10.4], [0, 0.25, 0.03]), 'BORGEN\nfyrværkeri\nfrabedes', { w: 4.2, h: 2.7, y: 3, key: 'borgen' });
  s.post(0.3, 4, 7.6, 10.4);

  // side walls with a way out between them and the towers
  for (const k of [-1, 1]) {
    for (let i = 0; i < 2; i++) {
      const row = [GREEN, CREAM, k < 0 ? RED : BLUE];
      brick(s, [k * 9.7, 0, -1.0 - 1.55 - i * 3.06], 2.4, 2.4, 3.05, row[i]);
      brick(s, [k * 9.7, 2.4, -1.0 - 1.55 - i * 3.06], 2.4, 2.4, 3.05, row[(i + 1) % 3]);
    }
    battlements(-1.6, -6.6, k * 10.45, 4.8, 'z', k < 0 ? YELLOW : PINE);
    s.solid(1.2, 3.06, 4.8, { x: k * 9.7, z: -4.06 });
  }
  // the back wall and the keep; there's a gap on the right to slip out by
  for (const [x, w, c] of [[-9.1, 3.6, YELLOW], [-5.5, 3.6, BLUE], [9.15, 3.5, GREEN]] as const) {
    brick(s, [x, 0, -8.34], w, 2.4, 2.4, c);
    brick(s, [x, 2.4, -8.34], w, 2.4, 2.4, x < -8 ? RED : CREAM);
  }
  battlements(-10.4, -4.4, -9.09, 4.8, 'x', PINE);
  s.solid(3.6, 1.2, 4.8, { x: -7.3, z: -8.34 });
  s.solid(1.75, 1.2, 4.8, { x: 9.15, z: -8.34 });
  const keep = [YELLOW, RED, BLUE, CREAM, GREEN];
  keep.forEach((c, i) => brick(s, [0, i * 3, -7.6], 7.2 - i * 0.16, 3, 7.2 - i * 0.16, c));
  s.add(m.wood, block(7.8, 0.8, 7.8, 0.16), PINE, [0, 15.4, -7.6]);
  for (const x of [-3.2, 0, 3.2]) for (const z of [-3.2, 0, 3.2]) if (x || z) s.add(m.paint, block(1.3, 1.3, 1.3, 0.14), RED, [x, 16.4, -7.6 + z], [0, lot(x + z * 3) * 0.2, 0]);
  s.add(m.paint, cyl(1.9, 1.9, 4, 20), stripes([CREAM, BLUE], 1, 'y'), [0, 17.8, -7.6]);
  spire(0, 19.8, -7.6, 2.9, 4.4, RED);
  s.solid(3.6, 3.6, 24, { z: -7.6 });
  lit(s, [0, 9.4, -4.12], 1.7, 3);
  lit(s, [-2, 4, -4], 1.1, 2);
  lit(s, [2, 4, -4], 1.1, 2);
  for (const k of [-1, 1]) lit(s, [k * 3.52, 10, -7.6], 1.3, 2.4, k * HALF);
  s.add(m.varnish, plate((q) => {
    q.moveTo(-1.3, 0);
    q.lineTo(1.3, 0);
    q.lineTo(1.3, 2);
    q.absarc(0, 2, 1.3, 0, Math.PI, false);
  }, 0.3, 0.05), '#4a2c18', [0, 0, -3.95]);
  s.add(m.gold, ball(0.16, 8, 6), '#d9a441', [0.8, 1.5, -3.7]);

  // two blocks as stairs up to the rampart, and one that nobody has put away
  brick(s, [-7.05, 0, -2.5], 2.6, 1.6, 2.7, PINE);
  brick(s, [-7.05, 0, -5.3], 2.6, 3.2, 2.7, YELLOW);
  s.solid(1.3, 1.35, 1.6, { x: -7.05, z: -2.5 });
  s.solid(1.3, 1.35, 3.2, { x: -7.05, z: -5.3 });
  letter(s, [6.2, 0, 0.4], 2.4, 'Å', RED, 0.4);
  s.solid(1.2, 1.2, 2.4, { x: 6.2, z: 0.4, rot: 0.4 });
}

// ───────────────────────────── the doll's house ─────────────────────────────

const WALLS = '#d3a03e';
const BEAM = '#5a3420';

/** Little furniture for the doll's house: each piece about as high as whoever runs past it. */
function kitchen(s: Spot): void {
  const { m, glows } = s.room;
  // a stove with a tiny pan of brown potatoes
  const o = s.at([-2.6, 0, -3.9]);
  o.add(m.gloss, block(3.4, 2.7, 1.8, 0.16), '#d9d2c4', [0, 1.35, 0]);
  o.add(m.glow, block(2, 1, 0.06, 0.02), (_x, _y, _z, out) => out.setRGB(2.4, 0.75, 0.12), [0, 1.2, 0.9]);
  for (let i = 0; i < 4; i++) o.add(m.gold, cyl(0.12, 0.12, 0.12, 8), '#c9973f', [-1.1 + i * 0.74, 2.4, 0.95], [HALF, 0, 0]);
  o.add(m.metal, turned([[0, 0], [0.7, 0], [0.75, 0.42], [0.66, 0.42], [0.6, 0.1], [0, 0.1]], 16), '#3a3a40', [-0.8, 2.72, 0]);
  for (let i = 0; i < 7; i++) o.add(m.gloss, ball(0.19, 7, 5), '#a8622a', [-0.8 + Math.cos(i * 0.9) * (i ? 0.38 : 0), 2.95, Math.sin(i * 0.9) * (i ? 0.38 : 0)]);
  o.add(m.metal, block(3, 1.5, 1.4, 0.2), '#b9bcc4', [0, 7, -0.1]);
  o.solid(1.7, 1, 2.8);
  glows.add(o.out(0, 1.3, 1.2), 7, '#ff7a2a', 0.5, 1);
  // a table laid for two
  const t = s.at([-7.6, 0, 1.6]);
  t.add(m.varnish, cyl(1.5, 1.5, 0.2, 20), '#8a5a30', [0, 2.1, 0]);
  t.add(m.varnish, turned([[1, 0], [0.9, 0.2], [0.25, 0.5], [0.25, 2]], 12), '#8a5a30');
  t.add(m.cloth, cyl(1.56, 1.52, 0.1, 20), '#b8323a', [0, 2.24, 0]);
  for (const k of [-1, 1]) t.add(m.gloss, cyl(0.42, 0.5, 0.08, 14), '#e2dccc', [k * 0.8, 2.33, 0]);
  t.add(m.wax, cyl(0.1, 0.1, 0.8, 7), '#c85a72', [0, 2.7, 0]);
  s.room.glows.flame(t.out(0, 3.05, 0), 0.7, 2.2);
  t.post(1.5, 2.3);
}

function parlour(s: Spot): void {
  const { m, glows } = s.room;
  const c = s.at([5.4, 0, -3.8]);
  c.add(m.cloth, block(5, 1, 2, 0.35), '#6a4a8a', [0, 0.9, 0]);
  c.add(m.cloth, block(5, 2.2, 0.8, 0.35), '#6a4a8a', [0, 1.9, -0.7]);
  for (const k of [-1, 1]) c.add(m.cloth, block(0.8, 1.7, 2, 0.35), '#7a589c', [k * 2.4, 1.1, 0]);
  c.solid(2.8, 1.1, 2.4);
  // even the dolls have a cake that nearly reaches the ceiling
  const t = s.at([1.44, 0, -3.66]);
  t.add(m.gloss, turned([[0, 0], [0.62, 0], [0.24, 0.24], [0.2, 0.42], [1.32, 0.56], [1.3, 0.62], [0, 0.6]], 20), '#e6dfcf');
  const top = kransekage(t.at([0, 0.6, 0], [0, 0, 0], 0.45), 7, 2.6);
  flag(t.at([0, 0.6 + top * 0.45 - 0.2, 0]), 1.5, 1);
  for (let i = 0; i < 9; i++) flag(t.at([Math.sin(i * 2.4) * (1.1 - i * 0.09), 1 + i * 0.4, Math.cos(i * 2.4) * (1.1 - i * 0.09)], [Math.cos(i * 2.4) * 0.6, i, -Math.sin(i * 2.4) * 0.6]), 0.9, 0.6);
  glows.add(t.out(0, 2.6, 0.5), 9, '#ffb04a', 0.35, 2);
  t.post(1.15, 5);
  // (nobody falls into the corner behind it)
  t.solid(0.6, 0.55, 5, { x: -0.55, z: -0.6 });
  battery(standing(s.at([4.2, 0, -1.9], [0, 0.4, 0])), 1, 0.7, 0.9, 1);
  s.add(m.cloth, cyl(2.6, 2.6, 0.06, 28), (x, _y, z, out) => out.set(Math.sin(Math.hypot(x - 6, z - 1) * 5) > 0 ? '#4a5fae' : '#e0cfa6'), [6, 0.05, 1]);
}

export function dollhouse(room: Room, h: Hero): void {
  const { m, ctx } = room;
  const s = room.zone('dollhouse').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const [W, D, T] = [12, 5.5, 0.7];
  const up = 9.4;
  const eaves = 17.2;
  const paint = (c: string, k = 0.82) => fade(new THREE.Color(c).multiplyScalar(k).getStyle(), c, 0, 14);
  /** A wall as a row of plates between holes; `p` = its middle, along x or z. */
  const slab = (x: number, y: number, z: number, w: number, hh: number, d: number, c: string) => s.add(m.paint, block(w, hh, d, 0.08), paint(c), [x, y + hh / 2, z]);

  s.add(m.wood, block(W * 2 + 0.8, 0.4, D * 2 + 0.8, 0.12), '#8a5c34', [0, 0.2, 0]);
  s.solid(W + 0.4, D + 0.4, 0.4);
  const f = s.at([0, 0.4, 0]);
  // floors: a chessboard in the kitchen, boards in the parlour
  f.add(m.gloss, new THREE.PlaneGeometry(11.2, 10.2, 8, 7).rotateX(-HALF).toNonIndexed(), '#c9bda4', [-5.8, 0.02, 0]);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 7; j++) if ((i + j) % 2) f.add(m.gloss, new THREE.PlaneGeometry(1.38, 1.44).rotateX(-HALF), '#7a2a2a', [-10.7 + i * 1.4, 0.03, -4.4 + j * 1.46]);
  for (let i = 0; i < 8; i++) f.add(m.varnish, new THREE.PlaneGeometry(11.1, 1.22).rotateX(-HALF), ['#a8743e', '#9a6836', '#b07c46'][i % 3], [5.8, 0.02, -4.5 + i * 1.28]);

  // the back wall with the kitchen door, the gables, the wall between the rooms
  slab(-11.1, 0, -D + T / 2, 1.8, eaves, T, WALLS);
  slab(2.7, 0, -D + T / 2, 18.6, eaves, T, WALLS);
  slab(-8.4, 7, -D + T / 2, 3.6, eaves - 7, T, WALLS);
  s.solid(0.9, T / 2, 25, { x: -11.1, z: -D + T / 2 });
  s.solid(9.3, T / 2, 25, { x: 2.7, z: -D + T / 2 });
  slab(-W + T / 2, 0, 0, T, eaves, D * 2, WALLS);
  s.solid(T / 2, D, 25, { x: -W + T / 2 });
  slab(W - T / 2, 0, -3.85, T, eaves, 3.3, WALLS);
  slab(W - T / 2, 0, 3.45, T, eaves, 4.1, WALLS);
  slab(W - T / 2, 7, -0.4, T, eaves - 7, 3.6, WALLS);
  s.solid(T / 2, 1.65, 25, { x: W - T / 2, z: -3.85 });
  s.solid(T / 2, 2.05, 25, { x: W - T / 2, z: 3.45 });
  slab(0, 0, -2.6, 0.5, eaves, 5.4, '#d9c9a4');
  s.solid(0.25, 2.7, 9, { z: -2.6 });
  // wallpaper inside: stripes in the kitchen, dots in the parlour (and the other way round upstairs)
  const paper = (x: number, y: number, c1: string, c2: string, n: number) => {
    f.add(m.paper, new THREE.PlaneGeometry(11.2, 7.9, 33, 1).toNonIndexed(), (px, _y, _z, out) => out.set(Math.floor((px + 40) * n) % 2 ? c1 : c2), [x, y + 4, -D + T + 0.02]);
  };
  paper(-5.8, 0, '#8fae9e', '#a3bfae', 1.5);
  paper(5.8, 0, '#c98f7c', '#d6a08c', 1.5);
  paper(-5.8, up - 0.4, '#7f9cc0', '#93aecd', 1.5);
  paper(5.8, up - 0.4, '#b7a6c9', '#c7b8d6', 1.5);

  // upstairs, and the roof
  s.add(m.wood, block(W * 2, 0.7, D * 2, 0.1), '#c9a268', [0, up - 0.3, 0]);
  s.solid(W, D, 25, { bottom: 8.8 });
  s.roof(W, D, 8.8);
  for (const k of [-1, 1]) {
    s.add(m.paint, block(W * 2 + 2, 0.5, 10.4, 0.12), RED, [0, 21, k * 3.5], [k * 0.86, 0, 0]);
    // rows of tiles, each a little askew
    for (let j = 0; j < 7; j++) for (let i = 0; i < 17; i++) {
      const d = 9 - j * 1.36;
      s.add(m.paint, new THREE.BoxGeometry(1.46, 0.24, 1.6), ['#b0332e', '#a22a28', '#bf4236', '#96242a'][Math.floor(lot(i * 7 + j * 13 + k) * 4)], [-12.2 + i * 1.525 + (j % 2) * 0.1, 25.3 - d * 0.76 + 0.05, k * d * 0.66], [k * 0.86 + 0.06 * k, 0, (lot(i + j * 31) - 0.5) * 0.05]);
    }
    s.add(m.paint, plate((q) => {
      q.moveTo(-5.4, 0);
      q.lineTo(5.4, 0);
      q.lineTo(0, 7.2);
    }, 0.6, 0.02), WALLS, [k * (W - 0.4), eaves, 0], [0, HALF, 0]);
  }
  s.add(m.paint, cyl(0.42, 0.42, W * 2 + 2.2, 10), '#8a2026', [0, 25.2, 0], [0, 0, HALF]);
  s.add(m.paint, block(2.6, 5, 2.4, 0.12), '#8f4a36', [6, 25, -1.6]);
  s.add(m.paint, block(3, 0.6, 2.8, 0.12), '#c9b89a', [6, 27.6, -1.6]);
  // timber: painted beams outside
  const beam = (x: number, y: number, w: number, hh: number, rot = 0) => s.add(m.paint, block(w, hh, 0.34, 0.08), BEAM, [x, y, -D - 0.1], [0, 0, rot]);
  for (const x of [-11.7, -6.2, -1, 5, 11.7]) beam(x, eaves / 2, 0.7, eaves);
  for (const y of [0.7, 8.9, 16.8]) beam(2.7, y, 18, 0.7);
  for (const [x, r] of [[2, 0.62], [8.3, -0.62]] as const) beam(x, 12.9, 0.6, 8.6, r);
  for (const k of [-1, 1]) for (const z of [-5.1, -2.4, 5.1]) s.add(m.paint, block(0.34, eaves, 0.7, 0.08), BEAM, [k * (W + 0.08), eaves / 2, z === -2.4 && k < 0 ? 0 : z]);
  for (const k of [-1, 1]) s.add(m.paint, block(0.34, 0.7, D * 2, 0.08), BEAM, [k * (W + 0.08), 8.9, 0]);
  // white frames around the open front and the doors
  const W2 = '#e0d8c6';
  for (const x of [-W + 0.35, 0, W - 0.35]) s.add(m.paint, block(0.8, eaves, 0.5, 0.1), W2, [x, eaves / 2, D + 0.1]);
  for (const y of [up - 0.3, eaves]) s.add(m.paint, block(W * 2, 0.9, 0.5, 0.1), W2, [0, y, D + 0.1]);
  for (const x of [-10.2, -6.6]) s.add(m.paint, block(0.4, 7.2, 1, 0.08), W2, [x, 3.6, -D + 0.35]);
  s.add(m.paint, block(4, 0.4, 1, 0.08), W2, [-8.4, 7.1, -D + 0.35]);
  for (const z of [-2.2, 1.4]) s.add(m.paint, block(1, 7.2, 0.4, 0.08), W2, [W - 0.35, 3.6, z]);
  s.add(m.paint, block(1, 0.4, 4, 0.08), W2, [W - 0.35, 7.1, -0.4]);
  // the kitchen door stands open
  s.add(m.paint, block(3.4, 6.6, 0.24, 0.06), GREEN, [-11, 3.7, -D - 1.55], [0, -1.15, 0]);
  for (const [x, y] of [[3.6, 3.2], [9, 3.2], [3.6, 11.6], [9, 11.6], [-4, 11.6]] as const) {
    const w = s.at([x, y, -D - 0.02], [0, Math.PI, 0]);
    w.add(m.glow, new THREE.PlaneGeometry(2.6, 3.2), (_x, py, _z, out) => out.setRGB(1.9, 0.98, 0.34).multiplyScalar(0.8 - py * 0.08), [0, 1.6, 0.05]);
    for (const k of [-1, 0, 1]) w.add(m.paint, block(k ? 0.36 : 0.2, 3.6, 0.3, 0.05), W2, [k * 1.4, 1.6, 0.12]);
    for (const k of [-0.1, 2.1, 3.3]) w.add(m.paint, block(3.1, k === 2.1 ? 0.2 : 0.36, 0.3, 0.05), W2, [0, k, 0.12]);
    room.glows.add(w.out(0, 1.6, 0.6), 10, '#ffa24a', 0.3);
  }

  kitchen(f);
  parlour(f);
  // upstairs: a bed with a snoring doll, and a bath with a duck
  const u = s.at([0, up + 0.05, 0]);
  u.add(m.paint, block(4.4, 1, 6.4, 0.2), CREAM, [-8, 0.9, -1.2]);
  u.add(m.paint, block(4.4, 3.4, 0.4, 0.15), CREAM, [-8, 1.7, -4.4]);
  u.add(m.cloth, pillow(4.2, 1.4, 4.6, 0.5, 8), (x, _y, z, out) => out.set((Math.floor(x * 1.2 + 40) + Math.floor(z * 1.2 + 40)) % 2 ? '#b8434a' : '#e6dcc4'), [-8, 1.9, 0]);
  u.add(m.cloth, pillow(3, 1, 1.6, 0.8, 7), '#efe8d8', [-8, 1.8, -3.4]);
  u.add(m.soft, ball(0.8, 14, 10), '#e8b48c', [-8, 2.4, -3], [0, 0, 0], [1, 0.9, 1]);
  u.add(m.cloth, cone(0.72, 1.8, 12), '#2b5c96', [-8, 3, -3.9], [-1.1, 0, 0.2]);
  u.add(m.cloth, ball(0.24, 8, 6), '#efe6d2', [-8.2, 3.3, -4.7]);
  const tub = u.at([5.4, 0, -1.6]);
  tub.add(m.gloss, turned([[0, 0.5], [1.4, 0.6], [2, 1.4], [2.1, 2.5], [2.35, 2.6], [2.3, 2.75], [1.9, 2.6], [1.8, 2]], 24), '#e6e2da', [0, 0, 0], [0, 0, 0], [1.5, 1, 1]);
  tub.add(m.glow, cyl(1.9, 1.9, 0.05, 24), '#2f6a8a', [0, 2.3, 0], [0, 0, 0], [1.5, 1, 1]);
  for (let i = 0; i < 9; i++) tub.add(m.gloss, ball(0.5 + lot(i) * 0.4, 9, 6), '#eef2f6', [-1.6 + lot(i + 9) * 3.6, 2.4, lot(i + 20) * 2 - 1]);
  tub.add(m.gloss, ball(0.55, 12, 8), '#e8b32c', [1.4, 2.75, 0.5], [0, 0, 0], [1.2, 0.8, 0.9]);
  tub.add(m.gloss, ball(0.36, 10, 8), '#e8b32c', [1.8, 3.3, 0.5]);
  tub.add(m.gloss, cone(0.14, 0.3, 8), '#d8602a', [2.2, 3.28, 0.5], [0, 0, -HALF]);
  // warm lamps in all the rooms (one real light, or whoever runs in would vanish in the dark)
  for (const [x, y, k] of [[-5.8, 7.2, 1], [5.8, 7.2, 1], [-5.8, up + 5.6, 0.7], [5.8, up + 5.6, 0.7]] as const) {
    s.add(m.gold, cyl(0.05, 0.05, 1.4, 5), '#c9973f', [x, y + 1, 0]);
    s.add(m.glow, turned([[1.1, 0], [0.4, 0.9]], 16), (_x, _y, _z, out) => out.setRGB(2.4, 1.3, 0.5), [x, y, 0]);
    room.glows.add(s.out(x, y, 0.4), 13, '#ffa648', 0.42 * k);
  }
  room.lamps.push({ p: s.out(-5.8, 5, 0), r: 7.5, k: 0.72 }, { p: s.out(5.8, 5, 0), r: 7.5, k: 0.72 });
  const lamp = new THREE.PointLight('#ffb060', 34, 17, 1.5);
  lamp.position.copy(s.out(0, 6.4, 1.6));
  ctx.light(lamp);
  // the family's name on the gate post
  signpost(s.at([13.8, 0, 7.2], [0, -0.4, -0.04]), 'FAM. DUKKE\nVI ER VÅGNE', { w: 4.4, h: 2.2, y: 2.9, key: 'dukke' });
  s.post(0.3, 4, 13.8, 7.2);
}

// ───────────────────────────── the gates of books ─────────────────────────────

const VOLUMES: { t: string; c: string; ink: string }[] = [
  { t: 'STORE DANSKE LEKSIKON  A–KAGE', c: '#7d2028', ink: '#e6c88a' },
  { t: 'LEG MED ORD', c: '#24506a', ink: '#ecdcae' },
  { t: 'MATEMATIK FOR KATTE', c: '#2f624c', ink: '#efdcae' },
  { t: 'KAGE–ÅL', c: '#7d2028', ink: '#e6c88a' },
  { t: 'FYRVÆRKERI: 8½ FINGRE', c: '#5a3a70', ink: '#f0d9a0' },
  { t: '365 GÅDER (366 I SKUDÅR)', c: '#a8641e', ink: '#fff0cf' },
  { t: 'ONKLENS SAMLEDE TALER', c: '#33384e', ink: '#d9b46a' },
  { t: 'SÅDAN VINDER MAN EN QUIZ', c: '#8a2a4a', ink: '#f3dfb8' },
];

/** A thick old book, lying: `top` of it is h over its foot. Its back is towards +z. */
function volume(s: Spot, k: number, w: number, d: number, h: number): void {
  const { m } = s.room;
  const v = VOLUMES[k % VOLUMES.length];
  const c = new THREE.Color(v.c);
  for (const y of [0.1, h - 0.1]) s.add(m.linen, block(w, 0.2, d, 0.08), c, [0, y, 0]);
  s.add(m.linen, cyl(h * 0.5, h * 0.5, w, 14), c, [0, h / 2, d / 2 - 0.06], [0, 0, HALF], [1, 1, 0.5]);
  s.add(m.paper, block(w - 0.5, h - 0.36, d - 0.6, 0.04), '#d9cba8', [0, h / 2, -0.12]);
  for (let i = 1; i < 6; i++) s.add(m.paper, block(w - 0.46, 0.03, d - 0.56, 0.01), '#a8987a', [0, 0.18 + ((h - 0.36) * i) / 6, -0.12]);
  for (const x of [-0.42, 0.42]) s.add(m.gold, cyl(h * 0.52, h * 0.52, 0.12, 14), '#c9973f', [x * w, h / 2, d / 2 - 0.06], [0, 0, HALF], [1, 1, 0.52]);
  s.print(w * 0.76, h * 0.66, (q, W, H) => {
    q.fillStyle = v.c;
    q.fillRect(0, 0, W, H);
    q.fillStyle = v.ink;
    fit(q, v.t, W / 2, H * 0.52, W * 0.97, H * 0.72);
  }, { px: 40, key: `spine${k % VOLUMES.length}`, pos: [0, h / 2, d / 2 + h * 0.22], seg: 4, bend: (_x, y) => -(y * y) * 0.32 / h });
}

export function bookgate(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone(h.x < 0 ? 'gateW' : 'gateE').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const first = h.x < 0 ? 0 : 4;
  const [w, d, t] = [8.4, 6.8, 1.5];
  for (const k of [-1, 1])
    for (let i = 0; i < 4; i++) {
      // stairs outwards, one book per step
      const x = k * (8.9 + (3 - i) * 1.72);
      const turn = (lot(i * 3 + k + first) - 0.5) * 0.07;
      volume(s.at([x, i * t, (lot(i + k * 5 + first) - 0.5) * 0.4], [0, turn, 0]), first + i + (k > 0 ? 4 : 0), w, d, t - 0.02);
      s.solid(w / 2, d / 2, (i + 1) * t, { x, rot: turn, bottom: i * t });
    }
  // a school ruler for a bridge
  const L = 23;
  s.add(m.wood, block(L, 0.36, 2.7, 0.08), '#d9ac62', [0, 6.18, 0]);
  s.add(m.metal, block(L, 0.1, 0.12, 0.02), '#a8abb2', [0, 6.38, 1.26]);
  s.print(L - 0.4, 2.5, (c, W, H) => {
    c.fillStyle = '#ddb46c';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#3a2414';
    c.font = `700 ${H * 0.3}px sans-serif`;
    const cm = W / 23;
    for (let i = 0; i <= 23; i++) {
      c.fillRect(i * cm, H - H * (i % 5 ? 0.3 : 0.42), 2, H * 0.42);
      for (let j = 1; j < 4; j++) c.fillRect((i + j / 4) * cm, H - H * 0.17, 1.2, H * 0.17);
      if (i % 5 === 0 && i > 0 && i < 23) c.fillText(String(i), i * cm, H * 0.42);
    }
    fit(c, 'SKOLENS EJENDOM', W * 0.33, H * 0.2, W * 0.3, H * 0.24, 600);
  }, { px: 26, key: 'ruler', pos: [0, 6.375, 0], rot: [-HALF, 0, 0] });
  s.solid(L / 2 - 2.6, 1.35, 6.36, { bottom: 6 });
  s.roof(4.8, 1.35, 6);
  // a pair of glasses has been left on top, and a bookmark hangs out
  const g = s.at([(h.x < 0 ? 1 : -1) * 10.4, 6, 1.2], [0, 0.5, 0]);
  for (const k of [-1, 1]) {
    g.add(m.gold, ring(0.95, 0.09, 22, 6), '#b98a3a', [k * 1.15, 0.95, 0], [-0.12, 0, 0]);
    g.add(m.gold, cyl(0.06, 0.06, 2.6, 5), '#b98a3a', [k * 2.1, 0.8, -1.3], [HALF - 0.2, 0, 0]);
  }
  g.add(m.gold, cyl(0.07, 0.07, 0.5, 5), '#b98a3a', [0, 1.05, 0], [0, 0, HALF]);
  s.add(m.drape, sheet(2, 10, (u, v) => [(u - 0.5) * 0.7, -v * 2.6, 3.62 + Math.sin(v * 5) * 0.12]), '#b8323a', [-10.6, 4.5, 0]);
}

// ───────────────────────────── chess ─────────────────────────────

/** The white king is lost. Everybody's looking for him; the black one can hardly hide how pleased he is. */
export function chess(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('chess').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const Q = 2.05;
  s.add(m.varnish, block(Q * 8 + 1.8, 0.46, Q * 8 + 1.8, 0.16), '#4a2a16', [0, 0.23, 0]);
  for (let i = 0; i < 8; i++) for (let j = 0; j < 8; j++) s.add(m.varnish, block(Q - 0.03, 0.06, Q - 0.03, 0.02), (i + j) % 2 ? '#d9bd8a' : '#5a3018', [(i - 3.5) * Q, 0.48, (j - 3.5) * Q]);
  s.solid(Q * 4 + 0.9, Q * 4 + 0.9, 0.5);
  const top = s.at([0, 0.5, 0]);
  type Man = Parameters<typeof chessman>[1];
  const men: [Man, boolean, number, number, number][] = [
    ['queen', true, -1.2, 5.6, 0.4], ['bishop', true, -6.6, 2.4, 0.3], ['knight', true, 4.6, 5.8, -1.9], ['pawn', true, 7.2, 1.6, 0], ['pawn', true, -5.8, -3.4, 0], ['rook', true, 6.4, -6.2, 0],
    ['king', false, 0.4, -1.4, 0], ['queen', false, 3.2, -2.6, 0], ['pawn', false, -2.4, -5.8, 0], ['bishop', false, -7, -7, 0],
  ];
  for (const [k, white, x, z, r] of men) {
    chessman(top.at([x, 0, z], [0, r, 0]), k, white);
    top.post(1, { pawn: 3, rook: 3.4, knight: 3.8, bishop: 4.4, queen: 5, king: 5.6 }[k], x, z);
  }
  // one has fainted
  chessman(top.at([-2.6, 0.96, 1.6], [0, 0.6, HALF - 0.08]), 'pawn', true);
  top.solid(1.5, 0.9, 1.5, { x: -3.9, z: 2.5, rot: 0.6 });
  signpost(s.at([-9.8, 0, 7.4], [0, 0.5, 0.04]), 'HVOR ER KONGEN?\nSidst set ved\nsofaen', { w: 5.6, h: 3, y: 3.2, key: 'konge' });
  s.post(0.3, 4, -9.8, 7.4);
}

