import * as THREE from 'three';
import { ball, cyl, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import type { Placement } from '../kit.ts';
import { fade, stripes } from './kit.ts';
import { PINK, card, cardBack, clementine, confetti, cork, cracker, crayon, kurtDrawing, marble, mirrorBall, partyHat, puzzle, signpost, streamer, sweet } from './stue-land-bits.ts';
import { block, fit, font, lot, sheet, type Room, type Spot } from './stue-land-kit.ts';
import { ROOM_FIELD, TRACK } from './stue-land-plan.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The edge of the field, and all the small things on the floor. Where no
//  furniture closes the field, a white picket fence from the toy farm does;
//  the railway leaves through two boot boxes, and under the dining table
//  there's a row of dominoes that nobody dares to touch.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const { hx: FX, hz: FZ, corner: FC } = ROOM_FIELD;

// ───────────────────────────── the fence ─────────────────────────────

const OUT = 0.7;
const PIECE = 6;

/** Fence pieces along a line, as straight as a child puts them down. */
function along(out: Placement[], pts: [number, number][]): void {
  // (first the whole way, then as many pieces as fit on it)
  const legs = pts.slice(1).map((p, i) => Math.hypot(p[0] - pts[i][0], p[1] - pts[i][1]));
  const total = legs.reduce((a, b) => a + b, 0);
  const n = Math.max(1, Math.round(total / PIECE));
  const at = (d: number): [number, number] => {
    let i = 0;
    while (i < legs.length - 1 && d > legs[i]) d -= legs[i++];
    const t = d / legs[i];
    return [pts[i][0] + (pts[i + 1][0] - pts[i][0]) * t, pts[i][1] + (pts[i + 1][1] - pts[i][1]) * t];
  };
  for (let i = 0; i < n; i++) {
    const [a, b] = [at((i / n) * total), at(((i + 1) / n) * total)];
    const k = out.length;
    const long = Math.hypot(b[0] - a[0], b[1] - a[1]);
    out.push({
      x: (a[0] + b[0]) / 2 + (lot(k) - 0.5) * 0.3,
      y: 0,
      z: (a[1] + b[1]) / 2 + (lot(k + 50) - 0.5) * 0.3,
      rot: Math.atan2(-(b[1] - a[1]), b[0] - a[0]) + (lot(k + 100) - 0.5) * 0.07 + (k % 2 ? Math.PI : 0),
      scale: 1,
      sx: long / PIECE,
      tilt: (lot(k + 150) - 0.5) * 0.05,
    });
  }
}

/** A quarter of a circle, as points. */
const bend = (cx: number, cz: number, r: number, a0: number, a1: number, n = 8): [number, number][] => [...Array(n + 1).keys()].map((i) => {
  const a = a0 + ((a1 - a0) * i) / n;
  return [cx + Math.cos(a) * r, cz + Math.sin(a) * r];
});

/** One picket: a board with a pointed top. */
function picket(w: number, h: number, d: number): THREE.BufferGeometry {
  const s = new THREE.Shape([[-w / 2, 0], [w / 2, 0], [w / 2, h], [0, h + 0.42], [-w / 2, h]].map(([x, y]) => new THREE.Vector2(x, y)));
  return new THREE.ExtrudeGeometry(s, { depth: d, bevelEnabled: false }).translate(0, 0, -d / 2);
}

function fences(room: Room): void {
  const { m } = room;
  const places: Placement[] = [];
  const [X, Z, R] = [FX + OUT, FZ + OUT, FC + OUT];
  const [cx, cz] = [FX - FC, FZ - FC];
  const t = TRACK;
  const [tx, tz, tr] = [t.hx - t.r, t.hz - t.r, t.r + 2.5];
  for (const k of [-1, 1]) {
    // the open corners (north-east and south-west): round, then along the railway into the tunnel
    const a = k > 0 ? 0 : Math.PI;
    along(places, [...bend(k * cx, -k * cz, R, a - HALF, a - 0.12), ...bend(k * tx, -k * tz, tr, a - 0.76, a - 0.55, 2)]);
    // behind the camps, from the tunnel to the books
    along(places, [[k * X, -k * 19.4], [k * X, k * 10.6]]);
  }
  // north: from under the sofa to the station, and from there to the corner
  along(places, [[-19.6, -Z], [-7.9, -Z]]);
  along(places, [[17.8, -Z], [cx, -Z]]);
  // between the books and the sofa; between the books and the chair
  along(places, [[-X, -18.4], [-X, -27.6]]);
  along(places, [[X, 18.6], [X, 28.6]]);
  // under the table there's a corner too; the dominoes go on from there
  along(places, bend(cx, cz, R, 0.12, HALF - 0.05));
  // south
  along(places, [[13.4, Z], [-cx, Z]]);
  const mesh = room.many((s) => {
    const W = '#e4dccb';
    for (const y of [0.85, 1.85]) s.add(m.paint, block(PIECE - 0.1, 0.3, 0.16, 0.05), W, [0, y, -0.14]);
    for (let i = 0; i < 6; i++) {
      const x = -PIECE / 2 + 0.5 + i;
      const h = 2.5 + lot(i + 7) * 0.22;
      s.add(m.paint, picket(0.6, h, 0.17), fade('#b9a98f', W, 0, 1.1), [x, 0.03, 0.03], [0, 0, (lot(i + 20) - 0.5) * 0.05]);
    }
    s.add(m.paint, block(0.42, 3, 0.42, 0.08), W, [-PIECE / 2, 1.5, -0.1]);
    s.add(m.varnish, ball(0.34, 9, 6), '#b3262e', [-PIECE / 2, 3.2, -0.1]);
  }, places);
  mesh.name = 'fence';
  room.ctx.add(mesh);
}

// ───────────────────────────── the tunnels ─────────────────────────────

/** A boot box with a hole at each end. Whoever made it has drawn the windows and the flowers as well. */
function tunnel(s: Spot, k: number): void {
  const { m } = s.room;
  const [W, H, L, w, h] = [6.6, 7.6, 9.4, 4.4, 6.3];
  const card1 = k ? '#b08a58' : '#a8783f';
  const lid = k ? '#a3262e' : '#2f6076';
  for (const q of [-1, 1]) {
    s.add(m.paper, block(0.16, H, L, 0.04), fade(new THREE.Color(card1).multiplyScalar(0.72).getStyle(), card1, 0, 3), [q * W * 0.5, H / 2, 0]);
    // the hole was cut out with kitchen scissors
    const shape = new THREE.Shape();
    shape.moveTo(-W / 2, 0);
    shape.lineTo(-W / 2, H);
    shape.lineTo(W / 2, H);
    shape.lineTo(W / 2, 0);
    shape.lineTo(w / 2, 0);
    for (let i = 0; i <= 12; i++) {
      const a = (i / 12) * Math.PI;
      shape.lineTo(Math.cos(a) * w * 0.5 + (lot(i + k * 20) - 0.5) * 0.14, h - w / 2 + Math.sin(a) * w * 0.5 + (lot(i + 60) - 0.5) * 0.14);
    }
    shape.lineTo(-w / 2, 0);
    s.add(m.paper, new THREE.ExtrudeGeometry(shape, { depth: 0.16, bevelEnabled: false }), fade(new THREE.Color(card1).multiplyScalar(0.72).getStyle(), card1, 0, 3), [0, 0, q * L * 0.5 - 0.08]);
  }
  s.add(m.paper, block(W + 0.5, 0.18, L + 0.5, 0.05), lid, [0, H + 0.08, 0]);
  for (const q of [-1, 1]) {
    s.add(m.paper, block(0.14, 1.5, L + 0.5, 0.04), lid, [q * (W / 2 + 0.2), H - 0.6, 0]);
    s.add(m.paper, block(W + 0.5, 1.5, 0.14, 0.04), lid, [0, H - 0.6, q * (L / 2 + 0.2)]);
    s.print(4.6, 1.2, (c, a, b) => {
      c.fillStyle = lid;
      c.fillRect(0, 0, a, b);
      c.fillStyle = '#f1e6cc';
      [...'TUNNEL'].forEach((l, i) => {
        c.save();
        c.translate(a * (0.1 + i * 0.16), b * (0.52 + (lot(i + 9) - 0.5) * 0.16));
        c.rotate((lot(i + 4) - 0.5) * 0.3);
        fit(c, l, 0, 0, a * 0.15, b * 0.95, 800);
        c.restore();
      });
    }, { px: 40, key: `tunnel${k}`, pos: [0, H - 0.6, q * (L / 2 + 0.29)], rot: [0, q > 0 ? 0 : Math.PI, 0] });
  }
  // what's drawn on its long sides, in felt-tip pen
  s.print(L * 0.92, 4.9, (c, a, b) => {
    c.fillStyle = card1;
    c.fillRect(0, 0, a, b);
    c.lineCap = c.lineJoin = 'round';
    const pen = (col: string, lw: number, path: () => void) => {
      c.strokeStyle = col;
      c.lineWidth = lw;
      c.beginPath();
      path();
      c.stroke();
    };
    for (let i = 0; i < 3; i++) {
      const x = a * (0.17 + i * 0.3);
      pen('#22304e', 4, () => c.roundRect(x - 24, b * 0.2, 48, 46, 3));
      pen('#22304e', 3, () => { c.moveTo(x, b * 0.2); c.lineTo(x, b * 0.2 + 46); c.moveTo(x - 24, b * 0.2 + 22); c.lineTo(x + 24, b * 0.2 + 24); });
    }
    for (let i = 0; i < 8; i++) {
      const x = a * (0.06 + i * 0.125);
      const y = b * (0.68 + lot(i + 30) * 0.08);
      pen('#2f7a3a', 4, () => { c.moveTo(x, b * 0.97); c.quadraticCurveTo(x + 5, y + 22, x, y); });
      for (let q = 0; q < 6; q++) pen(['#c8302c', '#e0a52a', '#a03a8a', '#2a62b0'][i % 4], 6, () => c.arc(x + Math.cos(q) * 7, y + Math.sin(q) * 7, 3, 0, TAU));
    }
    c.fillStyle = '#4a2f1a';
    c.font = font(17, 600);
    c.fillText('Støvler · str. 43 · et par og en halv', a * 0.5, b * 0.09);
  }, { px: 44, key: `boots${k}`, pos: [-W / 2 - 0.1, 3.3, 0], rot: [0, -HALF, 0] });
  // (inside it's dark, and at the other end there's light)
  s.add(m.matte, block(W - 0.5, 0.06, L - 0.4, 0.02), '#1a1210', [0, H - 0.1, 0]);
  s.solid(0.4, L / 2, H, { x: -W / 2 });
  s.solid(0.4, L / 2, H, { x: W / 2 });
  s.solid(W / 2 + 0.2, L / 2 + 0.2, H + 0.2, { bottom: h });
}

/** A crossing sign like the big ones by the real railway. */
function crossing(s: Spot): void {
  const { m } = s.room;
  s.add(m.gloss, cyl(0.15, 0.15, 5.4, 8), stripes(['#b3202a', '#e9e2d0'], 0.8, 'y'), [0, 2.7, 0]);
  for (const k of [-1, 1]) s.add(m.gloss, block(3.6, 0.55, 0.12, 0.04), stripes(['#b3202a', '#e9e2d0', '#e9e2d0'], 0.6, 'x'), [0, 4.7, 0.16 + k * 0.05], [0, 0, k * 0.5]);
  s.print(3.2, 1.1, (c, w, h) => {
    c.fillStyle = '#e9e2d0';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1c1a20';
    fit(c, 'Pas på toget\n(det passer ikke på dig)', w / 2, h / 2, w * 0.92, h * 0.86);
  }, { px: 46, key: 'cross', pos: [0, 3.1, 0.2] });
}

/** Three books that nobody has asked for: the railway's way out under the table. */
function bookPortal(s: Spot): void {
  const { m } = s.room;
  const one = (g: Spot, c: string, w: number, h: number, d: number, title: string) => {
    for (const q of [-1, 1]) g.add(m.linen, block(0.2, h, d, 0.08), c, [q * (w / 2 - 0.1), h / 2, 0]);
    g.add(m.linen, block(w, h, 0.24, 0.1), c, [0, h / 2, -d / 2]);
    g.add(m.matte, block(w - 0.36, h - 0.5, d - 0.5, 0.03), (_x, _y, z, out) => out.set(Math.sin(z * 34) > 0.2 ? '#cdbf9e' : '#e6dabd'), [0, h / 2, 0.1]);
    g.print(h * 0.86, w * 0.74, (q, W, H) => {
      q.fillStyle = c;
      q.fillRect(0, 0, W, H);
      q.fillStyle = '#efdcae';
      fit(q, title, W / 2, H * 0.52, W * 0.94, H * 0.8);
    }, { px: 30, key: title, pos: [0, h / 2, -d / 2 - 0.13], rot: [0, Math.PI, HALF] });
  };
  one(s.at([-3.3, 0, 0], [0, 0.05, 0]), '#2f5f4a', 1.7, 7.6, 6.2, 'FISK, JEG HAR KENDT');
  one(s.at([3.3, 0, 0.2], [0, -0.06, 0]), '#8a3a2a', 1.9, 7.6, 6.6, 'FARS BEDSTE VITTIGHEDER');
  one(s.at([-4.7, 8.5, 0.1], [0, 0.03, 0]).at([0, 0, 0], [0, 0, -HALF]), '#24485e', 1.8, 9.4, 6.4, 'STILHED – en sjælden gæst');
  for (const k of [-1, 1]) s.solid(1, 3.2, 9.4, { x: k * 3.3 });
  s.solid(4.7, 3.2, 9.4, { bottom: 7.6 });
}

/** Red and white tape: from here on nobody has cleaned since 2019. */
function tape(s: Spot, pts: [number, number][]): void {
  const { m } = s.room;
  const Y = 2.3;
  pts.forEach(([x, z], i) => {
    s.add(m.matte, cyl(0.13, 0.13, 3, 7), '#d8c49a', [x, 1.5, z], [0, 0, (lot(i) - 0.5) * 0.16]);
    s.add(m.soft, ball(0.5, 9, 6), '#8a6a5a', [x, 0.2, z], [0, 0, 0], [1, 0.5, 1]);
    if (!i || i === 2) return;
    const [px, pz] = pts[i - 1];
    const L = Math.hypot(x - px, z - pz);
    s.add(m.leaflet, sheet(Math.round(L * 2.4), 1, (u, v): V3 => [px + (x - px) * u, Y + (v - 0.5) * 0.62 - Math.sin(u * Math.PI) * L * 0.055, pz + (z - pz) * u + Math.sin(u * 9) * 0.05]), stripes(['#c4232f', '#ece4d4'], 0.9, 'z'));
  });
  signpost(s.at([-47.2, 0, -40.4], [0, HALF, 0.05]), 'AFSPÆRRET\n(støvsugning,\nplanlagt 2019)', { w: 4.6, h: 2.6, y: 2.4, key: 'afsp', ink: '#7a2a22' });
}

// ───────────────────────────── dominoes ─────────────────────────────

const PIPS: [number, number][][] = [[], [[0, 0]], [[-1, -1], [1, 1]], [[-1, -1], [0, 0], [1, 1]], [[-1, -1], [1, -1], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [0, 0], [-1, 1], [1, 1]], [[-1, -1], [1, -1], [-1, 0], [1, 0], [-1, 1], [1, 1]]];
function domino(s: Spot, a: number, b: number): void {
  const { m } = s.room;
  s.add(m.gloss, block(1.5, 2.9, 0.5, 0.12), '#e3dac2', [0, 1.45, 0]);
  s.print(1.34, 2.74, (c, w, h) => {
    c.fillStyle = '#e6ddc6';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#1d1a1e';
    c.fillRect(w * 0.12, h * 0.49, w * 0.76, h * 0.02);
    [a, b].forEach((v, i) => PIPS[v].forEach(([x, y]) => {
      c.beginPath();
      c.arc(w * (0.5 + x * 0.26), h * (0.25 + i * 0.5 + y * 0.13), w * 0.085, 0, TAU);
      c.fill();
    }));
  }, { px: 42, key: `domino${a}${b}`, pos: [0, 1.45, -0.262], rot: [0, Math.PI, 0] });
}

function dominoRow(s: Spot): void {
  const { room } = s;
  const { m } = room;
  const n = 19;
  const FACES = [[6, 6], [2, 5], [4, 1], [3, 3], [0, 6], [5, 4]];
  for (let i = 0; i < n; i++) {
    const x = 15.6 + i * 1.28;
    const z = FZ + 0.9 + Math.sin(i * 0.42) * 0.5;
    // the first ones are leaning on each other: it's a matter of seconds
    const lean = i < 3 ? 0.5 - i * 0.17 : 0;
    const [a, b] = FACES[i % FACES.length];
    domino(s.at([x, 0, z], [0, -0.55 + Math.cos(i * 0.42) * 0.2, 0]).at([0, 0, 0], [0, 0, -lean]), a, b);
  }
  // somebody has put a tealight in a jam jar behind them: it's the only light down here, and what a row of shadows!
  const jar = s.at([29.4, 0, FZ + 4.6]);
  jar.add(m.gloss, turned([[1.5, 0], [1.75, 0.3], [1.8, 2.6], [1.5, 3.1], [1.5, 3.5]], 20), fade('#c98a3a', '#7d8f94', 0.6, 2.6));
  jar.add(m.metal, ring(1.52, 0.12, 22, 6), '#b9bcc4', [0, 3.3, 0], [HALF, 0, 0]);
  jar.add(m.metal, taper([[-1.6, 3.3, 0], [-1.2, 5, 0], [0, 5.7, 0], [1.2, 5, 0], [1.6, 3.3, 0]], [0.07, 0.07], 5, 14), '#b9bcc4');
  jar.add(m.glow, ball(0.9, 12, 9), (_x, _y, _z, out) => out.setRGB(3.4, 1.7, 0.5), [0, 1.3, 0], [0, 0, 0], [1.6, 1, 1.6]);
  room.glows.flame(jar.out(0, 2.2, 0), 2.6, 2.6);
  room.glows.add(jar.out(0, 2.4, 0), 24, '#ff9a42', 0.62, 1);
  room.lamps.push({ p: jar.out(0, 2.2, -2.4), r: 12, k: 1.1 }, { p: jar.out(3, 2, -14), r: 13, k: 0.42 });
  signpost(s.at([14.6, 0, FZ + 3.4], [0, Math.PI - 0.3, 0.04]), 'IKKE NYSE!', { w: 4.2, h: 1.5, y: 2.9, key: 'nys' });
}

export function edge(room: Room): void {
  fences(room);
  const s = room.zone('bits').at();
  const a = 1.31;
  for (const k of [-1, 1]) {
    // on the bend, just outside the field
    const [x, z] = [k * (TRACK.hx - TRACK.r + Math.sin(a) * TRACK.r), -k * (TRACK.hz - TRACK.r + Math.cos(a) * TRACK.r)];
    tunnel(s.at([x, 0, z], [0, HALF - a + (k < 0 ? Math.PI : 0), 0]), k > 0 ? 0 : 1);
  }
  crossing(s.at([-46.2, 0, 34.9], [0, 1.1, 0.03]));
  crossing(s.at([46.2, 0, -34.9], [0, 1.1 + Math.PI, -0.03]));
  bookPortal(s.at([TRACK.hx - TRACK.r + Math.sin(a) * TRACK.r, 0, TRACK.hz - TRACK.r + Math.cos(a) * TRACK.r], [0, a - HALF, 0]));
  tape(room.zone('dust', true).at(), [[-47, -28.4], [-46.8, -30.2], [-46.6, -37.6], [-46.9, -43.4]]);
  dominoRow(room.zone('bits').at());
}

// ───────────────────────────── cover ─────────────────────────────

const BRICKS = ['#b8302f', '#2a5f9e', '#d99a26', '#3c8a50', '#d8d0c0', '#c86a2a'];

/** Building bricks with knobs: `cells` = how many knobs long. One mesh for all of them. */
function brickWalls(room: Room, walls: { x: number; z: number; rot: number; rows: [number, number][][] }[]): void {
  const { m } = room;
  // the grid: 1.1 units per knob, every brick two knobs deep and 1.3 high
  const [U, H] = [1.1, 1.3];
  const s = room.zone('bits');
  let n = 0;
  for (const w of walls) {
    const g = s.at([w.x, 0, w.z], [0, w.rot, 0]);
    w.rows.forEach((row, y) => {
      for (const [from, len] of row) {
        const c = BRICKS[(n * 5 + y * 2 + ((n / 3) | 0)) % BRICKS.length];
        n++;
        const x = (from + len / 2) * U;
        g.add(m.gloss, block(len * U - 0.05, H - 0.03, 2 * U - 0.05, 0.07), c, [x, y * H + H / 2, 0]);
        // (knobs only where no other brick sits on them)
        for (let i = 0; i < len; i++) {
          const over = w.rows[y + 1]?.some(([f, l]) => from + i >= f && from + i < f + l);
          if (!over) for (const z of [-0.5, 0.5]) g.add(m.gloss, turned([[0.33, 0], [0.33, 0.22], [0.28, 0.27], [0, 0.27]], 10), c, [(from + i + 0.5) * U, (y + 1) * H - 0.02, z * U]);
        }
      }
    });
    // solid: as high as each stretch of it is
    const cells = Math.max(...w.rows.flat().map(([f, l]) => f + l));
    let from = 0;
    const top = (i: number) => w.rows.reduce((h, row, y) => (row.some(([f, l]) => i >= f && i < f + l) ? y + 1 : h), 0);
    for (let i = 1; i <= cells; i++) {
      if (i < cells && top(i) === top(from)) continue;
      if (top(from)) g.solid(((i - from) * U) / 2, U, top(from) * H, { x: ((i + from) / 2) * U });
      from = i;
    }
  }
}

/** Father's slipper. The other one is under the armchair, where he's looking for this one. */
export function slipper(s: Spot): void {
  const { m } = s.room;
  const F = '#5d6470';
  const foot = (u: number) => 1.42 + Math.sin(u * Math.PI) * 0.34 + (u > 0.5 ? 0.3 * Math.sin((u - 0.5) * 2 * Math.PI) : 0);
  const outline = (r: number): [number, number][] => [...Array(33).keys()].map((i) => {
    const a = (i / 32) * TAU;
    const z = Math.sin(a) * 4.7;
    return [Math.cos(a) ** 1 * (foot((z + 4.7) / 9.4) + 0.32) * r, z * r];
  });
  const sole = new THREE.Shape(outline(1).map(([x, z]) => new THREE.Vector2(x, z)));
  s.add(m.matte, new THREE.ExtrudeGeometry(sole, { depth: 0.46, bevelEnabled: true, bevelThickness: 0.06, bevelSize: 0.05, bevelSegments: 1 }), '#3a2c22', [0, 0.52, 0], [HALF, 0, 0]);
  // the toe: a dome over the front half; behind it only a low rim
  s.add(m.knit, sheet(26, 26, (u, v): V3 => {
    const a = (u - 0.5) * Math.PI;
    const z = -0.4 + v * 5;
    const k = Math.sqrt(Math.max(0, 1 - (v * v * v)));
    const w = (foot((z + 4.7) / 9.4) + 0.28) * (0.25 + 0.75 * k) * (v > 0.98 ? 0.6 : 1);
    return [Math.sin(a) * w, 0.5 + Math.cos(a) * (2.35 - v * 0.9) * (0.2 + 0.8 * k), z];
  }), (x, _y, z, out) => out.set((Math.sin(x * 3.6) > 0.72 || Math.sin(z * 3.6) > 0.72) ? '#a3353a' : F));
  s.add(m.knit, taper([[-1.7, 0.9, -0.2], [-1.75, 1.15, -2.4], [-1.1, 1.55, -4.2], [0, 1.75, -4.6], [1.1, 1.55, -4.2], [1.75, 1.15, -2.4], [1.7, 0.9, -0.2]], [0.36, 0.42, 0.36], 10, 30), F);
  s.add(m.cloth, taper([[-1.9, 1, -0.4], [-1.2, 2.3, -0.36], [0, 2.86, -0.34], [1.2, 2.3, -0.36], [1.9, 1, -0.4]], [0.26, 0.3, 0.26], 9, 22), '#d8cdb4');
  s.add(m.cloth, sheet(10, 10, (u, v): V3 => [(u - 0.5) * 2.9 * Math.sqrt(1 - (2 * v - 1) ** 4 * 0.4), 0.62, -4.4 + v * 5.2]), '#b9ab8e');
  s.solid(1.95, 2.6, 2.7, { z: 2.1 });
  s.solid(1.95, 2.1, 1.5, { z: -2.6 });
}

/** A bowl of sweets, and those that didn't stay in it. */
export function sweetBowl(s: Spot): void {
  const { m } = s.room;
  s.add(m.gloss, turned([[0, 0], [1.9, 0], [2, 0.3], [2.9, 1.3], [3.5, 2.7], [3.62, 2.82], [3.42, 2.84], [2.7, 1.6], [0, 1.4]], 32), (x, y, z, out) => out.set(y > 2.5 ? '#c9973f' : Math.sin(Math.atan2(z, x) * 9) * Math.sin(y * 3.6) > 0.35 ? '#e6dcc6' : '#24587a'));
  const cols = ['#b3202a', '#2f7a4a', '#c98a1c', '#6a3f8a', '#2b6a9a', '#c85a8a'];
  for (let i = 0; i < 30; i++) {
    const a = i * 2.39996;
    const r = Math.sqrt((i % 20) / 20) * 2.6;
    sweet(s.at([Math.cos(a) * r, 1.75 + (1 - r / 3) * 1.1 + (i > 19 ? 0.6 : 0), Math.sin(a) * r], [lot(i) * 0.8 - 0.4, a * 3, lot(i + 9) * 0.8 - 0.4]), cols[i % 6], i % 3 === 0);
  }
  s.post(3.5, 3, 0, 0);
  for (const [x, z, k] of [[4.8, 1, 0], [5.2, -2.2, 1], [3.4, 4.2, 2], [-1.6, 5, 3], [7.4, 1.8, 4], [-5, -1.6, 5]] as const) sweet(s.at([x, 0, z], [0, k * 1.3, 0]), cols[k], k % 2 === 0);
}

/** A ball of wool; the thread leads back to somebody's knitting. */
export function wool(s: Spot, r: number, color: string): void {
  const { m } = s.room;
  const c = new THREE.Color(color);
  // (where the bundles leave a gap one sees the layer below, in the shade)
  s.add(m.velvet, ball(r * 0.965, 26, 18), (_x, _y, z, out) => out.copy(c).multiplyScalar(0.68 + 0.12 * Math.sin((z / r) * 46)), [0, r, 0], [0.5, 0.3, 0]);
  // wound round and round, each turn a little to the side
  for (let i = 0; i < 40; i++) {
    // (bundles of eight threads side by side, as it was wound)
    const k = Math.floor(i / 8);
    const g = s.at([0, r, 0], [k * 1.23 + 0.4, k * 2.1, k * 0.9]);
    const off = ((i % 8) - 3.5) * r * 0.125;
    g.add(m.velvet, ring(Math.sqrt(r * r - off * off) * (0.965 + k * 0.012), r * 0.066, 26, 4), c.clone().multiplyScalar(0.86 + lot(i + 40) * 0.24), [0, 0, off]);
  }
  s.post(r * 0.95, r * 1.9);
}

/** What the cat got for its birthday, from itself. */
function toyMouse(s: Spot): void {
  const { m } = s.room;
  s.add(m.velvet, ball(1.35, 20, 14), fade('#6a5f66', '#9a8c94', 0, 2.4), [0, 1.22, -0.3], [0, 0, 0], [1, 0.92, 1.95]);
  s.add(m.gloss, ball(0.24, 9, 7), '#c4232f', [0, 1.1, 2.4]);
  for (const k of [-1, 1]) {
    s.add(m.velvet, ball(0.72, 12, 9), '#c98a92', [k * 0.72, 2.3, 0.9], [0, k * 0.5, k * 0.2], [1, 1, 0.22]);
    // one eye is a button, the other one is somewhere in the cat
    if (k < 0) s.add(m.gloss, cyl(0.24, 0.24, 0.1, 12), '#17151a', [k * 0.62, 1.62, 1.72], [0.9, -0.5, 0]);
    else for (const q of [-1, 1]) s.add(m.matte, block(0.42, 0.07, 0.05, 0.02), '#2a2226', [k * 0.62, 1.66, 1.76], [0.5, 0.5, q * 0.8]);
    for (let i = 0; i < 3; i++) s.add(m.matte, taper([[k * 0.2, 1.05, 2.2], [k * 1.4, 1.1 + (i - 1) * 0.36, 2.5]], [0.035, 0.015], 4, 3), '#d8d0c4');
  }
  s.add(m.velvet, taper([[0, 0.9, -2.8], [0.6, 0.3, -4], [-0.4, 0.2, -5.4], [0.8, 0.2, -6.8]], [0.2, 0.17, 0.12], 7, 18), '#c98a92');
  s.solid(1.25, 2.4, 2.3, { z: -0.2 });
}

/** A tower of cards: no wind, please. */
function cardHouse(s: Spot, floors: number): void {
  const [W, H, lean] = [4.4, 6.2, 0.36];
  const [up, out] = [Math.cos(lean) * H, Math.sin(lean) * H];
  // (turned so that they're seen from the side of their backs)
  const lean2 = (x: number, y: number, a: number, z: number) => s.at([x, y, z], [0, 0, a]).print(W, H, cardBack, { px: 24, key: 'cardback', pos: [0, 0, 0], rot: [0, HALF, 0] });
  const flat = (x: number, y: number) => s.print(W, H, cardBack, { px: 24, key: 'cardback', pos: [x, y, 0], rot: [-HALF, 0, 0] });
  for (let f = 0; f < floors; f++) {
    const n = floors - f;
    const y = f * (up + 0.12);
    for (let i = 0; i < n; i++) {
      const x = (i - (n - 1) / 2) * out * 2.05;
      // two cards that lean on each other
      for (const k of [-1, 1]) lean2(x + k * out * 0.5, y + up / 2, k * lean, lot(i + f * 5) * 0.3);
      if (i) flat(x - out * 1.02, y + up + 0.04);
    }
  }
}

// ───────────────────────────── the rest ─────────────────────────────

/** What moves of all this. */
export function smallThings(room: Room): (dt: number, t: number) => void {
  const { m } = room;
  const s = room.zone('bits').at();

  // the masterpiece of the year, and what it was made with
  kurtDrawing(s.at([0, 0, 27.6], [0, 0.07, 0]), 13, 9.6);
  for (const [x, z, a, c] of [[-8.4, 25, 0.5, '#d8402c'], [-7.7, 30.6, -0.7, '#2f7fc4'], [8.6, 23.6, -0.35, '#e0a52a'], [8.2, 29.8, 1.2, '#3f9a4c'], [5.6, 34.2, 0.2, '#8a4aa8']] as const) {
    const g = s.at([x, 0, z], [0, a, 0]);
    crayon(g, c, 5.2, 0.32);
    g.solid(2.5, 0.3, 0.6);
  }

  // cards from a game somebody was losing
  const deal: [number, number, number, string, number, boolean][] = [[-14.6, 34.6, 0.4, 'K', 0, false], [-18.4, 38.6, 1.3, '7', 1, true], [-24.6, 36.4, -0.5, 'D', 2, false], [-30, 39.4, 2.3, 'B', 3, false], [-36.4, 35.4, 0.9, '2', 0, true], [11.6, 38.4, -0.4, 'A', 1, false]];
  deal.forEach(([x, z, a, v, suit, back], i) => card(s.at([x, i * 0.004, z], [0, a, 0]), v, suit, { back }));

  // mirror balls that have been out of the ceiling since the cat was up there, and marbles
  for (const [x, z, r, c] of [[-20.6, 4.6, 1.5, '#d8dce8'], [20.6, -4.6, 1.5, '#e0b458'], [-17.4, -40.4, 1.4, '#d987b4'], [42.8, 21.2, 1.4, '#7f9be0']] as const) {
    mirrorBall(s.at([x, 0, z], [0, x, 0]), r, c);
    s.post(r * 0.9, r * 1.9, x, z);
  }
  for (const [x, z, r, c] of [[-22.9, 3.4, 0.62, '#4a9ac0'], [-21.4, 2, 0.5, '#c98a2a'], [22.9, -3.4, 0.62, '#b8405a'], [21.4, -2, 0.5, '#5aa06a'], [18.6, -5.6, 0.46, '#d8dce4']] as const) {
    marble(s.at([x, 0, z]), r, c);
    s.post(r * 0.9, r * 2, x, z);
  }

  // things to hide behind
  const cover = room.zone('bits').at();
  partyHat(cover.at([31.4, 0, -40.3], [0, 0.3, 0], 0.84), 0);
  cover.post(1.9, 4.2, 31.4, -40.3);
  const tipped = cover.at([-24.4, 1.96, 40.4], [0, 0.14, 0], 0.84).at([0, 0, 0], [0, 0, -HALF - 0.36]);
  partyHat(tipped, 2);
  cover.solid(2.4, 1.6, 3.4, { x: -22.4, z: 40.2, rot: 0.14 });
  slipper(cover.at([-22.4, 0, -28.8], [0, 1.72, 0]));
  sweetBowl(cover.at([-41.4, 0, -23.8], [0, 2.4, 0]));
  wool(cover.at([14.2, 0, -11.8]), 2.5, '#b23f86');
  toyMouse(cover.at([-15.2, 0, 10.8], [0, -2.2, 0]));
  const T = '#c25296';
  s.add(m.cloth, taper([[14.2, 0.2, -9.3], [18.4, 0.16, -5], [12.4, 0.16, 3], [16.4, 0.16, 11], [8.6, 0.16, 21], [10.4, 0.16, 36], [-6, 0.16, 40.6], [-14, 0.16, 47], [-34, 0.16, 52], [-52, 0.16, 50]], [0.13, 0.13], 5, 160), T);

  brickWalls(room, [
    // south-west: stairs for whoever can jump
    { x: -36.4, z: 32.4, rot: 0.1, rows: [[[0, 3], [3, 4]], [[0, 4], [4, 1]], [[0, 3]]] },
    // and in the south-east, a wall that was going to be a tower
    { x: 36, z: 35.2 + 5.4, rot: 0.1, rows: [[[0, 4], [4, 2]], [[0, 2], [2, 2]], [[1, 2]]] },
  ]);

  // crackers, corks, streamers – and a clementine for the climbers
  const party = room.zone('bits').at();
  cracker(party.at([-9.6, 0, 38.4], [0, 0.4, 0]), PINK, true);
  cracker(party.at([24.4, 0, 21.4], [0, -0.7, 0]), '#2b4a9c');
  cork(party.at([-23.8, 0, -38.6]));
  cork(party.at([33.6, 0.86, 3.4 + 19], [HALF, 0, 0.6]));
  cork(party.at([-30.4, 0.9, 7], [HALF, 0, 2.1]));
  puzzle(party.at([-25.6, 0, 6.8], [0, 0.6, 0]), '#c46a2a');
  puzzle(party.at([-23, 0, 5.4], [0, 1.9, 0]), '#3f7fa8');
  clementine(party.at([-40.6, 0, 38.6]), true);
  party.post(1, 1.9, -40.6, 38.6);
  for (const [pts, c] of [
    [[[-31, 0, 4], [-26, 0, 0], [-29, 0, -5], [-22, 0, -9]], '#c98a2a'],
    [[[31, 0, -4], [27, 0, 1], [30, 0, 6], [24, 0, 9]], '#3a78a8'],
    [[[-6, 0, 40], [2, 0, 38.5], [8, 0, 40.4], [12, 0, 35]], '#a3202c'],
    [[[10, 0, -39.4], [20, 0, -40.6], [28, 0, -38.8], [36, 0, -40.4]], '#d9b24a'],
    [[[-34, 0, 40.6], [-28, 0, 33.4], [-20, 0, 40]], '#2f7a5a'],
  ] as [V3[], string][]) streamer(party, pts, c, 9, 0.42, 0.42);

  room.ctx.add(confetti(room, 620, (i) => {
    // most of it where the crackers went off
    const [cx, cz, r] = [[0, 0, 44], [-9, 37, 12], [24, 22, 9], [-37, 0, 12], [37, 0, 12]][i % 7 > 4 ? 0 : i % 5];
    const [a, q] = [lot(i) * TAU, Math.sqrt(lot(i + 5000)) * r];
    return [cx + Math.cos(a) * q, 0.02, cz + Math.sin(a) * q * 0.9];
  }));

  // beyond the fence: a card house, more hats, and balloons
  const far = room.zone('chair', true).at();
  cardHouse(far.at([-12, 0, 54], [0, 0.5, 0]), 3);
  partyHat(far.at([-28, 0, 49], [0, 1, 0]), 3, 3.2, 8.4);

  // a spinning top that never seems to stop
  const top = room.thing((g) => {
    g.add(m.gloss, turned([[0, 0], [0.16, 0.5], [1.5, 1.7], [1.62, 2], [1.4, 2.3], [0.4, 2.7], [0, 2.7]], 26), (x, y, z, out) => out.set(y > 2.2 ? '#d99a26' : Math.sin(Math.atan2(z, x) * 5 + y * 1.5) > 0 ? '#b3262e' : '#2b6a9a'));
    g.add(m.varnish, cyl(0.16, 0.2, 1.3, 9), '#c4935a', [0, 3.2, 0]);
    g.add(m.varnish, ball(0.3, 10, 8), '#b3262e', [0, 3.9, 0]);
  });
  top.position.set(23.6, 0, -40.6);
  top.scale.setScalar(0.72);
  s.post(1.1, 2.6, 23.6, -40.6);
  room.ctx.add(top);
  return (_dt, t) => {
    top.rotation.set(Math.sin(t * 2.1) * 0.09, t * 15, 0, 'YXZ');
    top.rotation.set(Math.cos(t * 2.1) * 0.09, 0, Math.sin(t * 2.1) * 0.09);
    top.rotateY(t * 15);
  };
}
