import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import { calculator } from '../../scenes/surprises/mother.ts';
import { CatNap } from './cat-nap.ts';
import { fade, type Hero } from './kit.ts';
import { block, fit, lot, sheet, type Room, type Spot } from './stue-land-kit.ts';
import { WALL } from './stue-land-plan.ts';
import { CUSHION, catCushion } from './stue-land-play.ts';
import { slipper, sweetBowl, wool } from './stue-land-small.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT'S CORNER: the same living room, furnished for the pause (src/magi/den.ts).
//  Seen from the south-west:
//
//      window   window          tree                gold frame
//                    lamp   ARMCHAIR (Kurt)   FIREPLACE   cuckoo clock
//         SIGN                  slippers
//                        rug, with the cat on her cushion
//
//  What moves is built here, too, and gets a name (`den:…`): the nightcap, the
//  blanket, the cuckoo clock's hands and bird, four robot vacuum cleaners, and
//  Misser's cushion, which slides beautifully on a polished floor.
// ─────────────────────────────────────────────────────────────────────────────

export const DEN_CHAIR = { x: 44, z: -24, rot: -0.76 } as const;
export const DEN_CAT = { x: 16, z: 27, rot: -0.85 } as const;
export const DEN_RUG = { x: 4, z: 20, r: 27 } as const;
/** Where the cuckoo clock hangs on the chimney (its dial's middle), and which way it looks. */
export const DEN_CLOCK = { x: WALL.e - 12.1, y: 67.5, z: 28.9, turn: -Math.PI / 2 } as const;
/** The large gold frame over the fire: its picture is 40 × 26. */
export const DEN_FRAME = { x: WALL.e - 13.1, y: 69, z: 0, w: 40, h: 26, turn: -Math.PI / 2 } as const;

/** The blackboard that says when the show goes on: its slate is w × h, and it leans back a little. */
export const DEN_SIGN = { x: -22, z: -15, rot: -0.36, w: 25, h: 32, y: 4.4, out: 5.6, lean: 0.19 } as const;

/** For `makeWorld('stue', …)`. */
export const DEN: Hero[] = [
  { kind: 'room', x: 0, z: 0, r: 0, power: 0.34, shut: true },
  { kind: 'roomrug', x: DEN_RUG.x, z: DEN_RUG.z, r: 0, scale: DEN_RUG.r },
  { kind: 'roomfire', x: WALL.e, z: 0, rot: -Math.PI / 2, r: 30 },
  { kind: 'roomtree', x: 62, z: -66, rot: -2.356, r: 27 },
  { kind: 'roomarmchair', x: DEN_CHAIR.x, z: DEN_CHAIR.z, rot: DEN_CHAIR.rot, r: 24 },
  { kind: 'roomlamp', x: 14, z: -52, r: 8, power: 0.62 },
  { kind: 'roomden', x: 0, z: 0, r: 0 },
];

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;

/** Colours by a sheet's own directions (0–1) instead of by place. */
function woven(g: THREE.BufferGeometry, fn: (u: number, v: number, out: THREE.Color) => void): Paint {
  const uv = g.attributes.uv;
  let i = 0;
  return (_x, _y, _z, out) => {
    fn(uv.getX(i), uv.getY(i), out);
    i++;
  };
}

export function den(room: Room): void {
  const thing = (name: string, build: (s: Spot) => void): THREE.Group => {
    const g = room.thing(build);
    g.name = `den:${name}`;
    room.ctx.add(g);
    return g;
  };
  const chair = room.zone('chair', true).at([DEN_CHAIR.x, 0, DEN_CHAIR.z], [0, DEN_CHAIR.rot, 0]);
  const floor = room.zone('bits');
  // he has no feet, but it's nice to have slippers
  slipper(floor.at([DEN_CHAIR.x, 0, DEN_CHAIR.z], [0, DEN_CHAIR.rot, 0]).at([-5, 0, 25.5], [0, 0.14, 0]));
  slipper(floor.at([DEN_CHAIR.x, 0, DEN_CHAIR.z], [0, DEN_CHAIR.rot, 0]).at([1.8, 0, 26.6], [0, -0.3, 0]));
  wool(floor.at([53, 0, 0.5]), 2.7, '#2f7a86');
  sweetBowl(floor.at([-33, 0, -5], [0, 2, 0], 1.25));
  // his charger
  chair.at([0, 0, 0]).add(room.m.gloss, taper([[-17.6, 21, -4], [-21.2, 20, -5], [-22.4, 8, -6], [-23, 0.6, -8], [-20, 0.4, -20], [-6, 0.4, -31], [8, 0.4, -33]], [0.42, 0.42], 8, 60), '#ff9f1c');
  room.info.posts.push({ x: DEN_CHAIR.x, z: DEN_CHAIR.z, r: 21, h: 40 });

  board(room.zone('sign', true).at([DEN_SIGN.x, 0, DEN_SIGN.z], [0, DEN_SIGN.rot, 0]));
  room.info.posts.push({ x: DEN_SIGN.x, z: DEN_SIGN.z, r: 11, h: 36 });

  const wall = room.zone('east', true).at([WALL.e, 0, 0], [0, -HALF, 0]);
  relatives(wall);
  cuckooClock(room, wall.at([DEN_CLOCK.z, DEN_CLOCK.y, 12]), thing);
  thing('blanket', blanket).position.set(DEN_CHAIR.x, 0, DEN_CHAIR.z);
  thing('cap', nightcap);
  // the cat, and what she sleeps on (whoever moves one of them moves the other)
  const bed = thing('cushion', catCushion);
  const cat = new CatNap(CUSHION);
  bed.position.set(DEN_CAT.x, 0, DEN_CAT.z);
  cat.root.position.set(DEN_CAT.x, CUSHION, DEN_CAT.z);
  bed.rotation.y = cat.root.rotation.y = DEN_CAT.rot;
  room.ctx.resident(cat);
  for (let i = 0; i < 4; i++) {
    thing(`vac${i}`, (s) => vacuum(s, i < 2 ? 0 : 1, (i % 2) as 0 | 1));
    thing(`eyes${i}`, eyes);
  }
}

/** A blackboard on legs, as in front of a café. What's written on it comes from src/magi/den.ts. */
function board(s: Spot): void {
  const { m } = s.room;
  const { w, h, y, out, lean } = DEN_SIGN;
  const top = y + h * Math.cos(lean) + 2;
  for (const front of [true, false]) {
    const q = s.at([0, y, front ? out : out - 2 * (h + 2) * Math.sin(lean) - 1.2], [front ? -lean : lean, 0, 0]);
    const grain = fade('#6a3f1c', '#8a5a2c', 0, h);
    for (const k of [-1, 1]) q.add(m.varnish, block(1.9, h + 6, 1.5, 0.3), grain, [(k * (w + 1.9)) / 2, h / 2 - 1.2, 0]);
    q.add(m.varnish, block(w + 3.8, 1.9, 1.5, 0.3), '#8a5a2c', [0, h + 0.95, 0]);
    q.add(m.varnish, block(w, 1.6, 1.4, 0.3), '#6a3f1c', [0, -0.8, 0]);
    q.add(m.matte, block(w + 0.4, h + 0.4, 0.5, 0.1), '#1b2422', [0, h / 2, -0.32]);
    if (!front) continue;
    // chalk and a sponge on the ledge
    q.add(m.varnish, block(w + 3.4, 0.5, 2.6, 0.2), '#7a4d24', [0, -0.6, 1.2]);
    for (const [x, c, a] of [[-8, '#fdfaf0', 0.2], [-5.4, '#ff9f1c', -0.3], [-3.2, '#6aa8ff', 0.1]] as const) q.add(m.matte, cyl(0.34, 0.34, 2.2, 9), c, [x, 0, 1.3], [0, a, HALF]);
    q.add(m.cake, block(4.2, 1.5, 1.9, 0.3), '#e8c25a', [7.4, 0.4, 1.2], [0, 0.12, 0]);
    // a twig of spruce and a bow in the corner
    for (let i = 0; i < 26; i++) {
      const a = 2.1 + lot(i) * 2.2;
      const l = 2.4 + lot(i + 50) * 3.4;
      q.add(m.cloth, taper([[0, 0, 0], [Math.cos(a) * l * 0.5, Math.sin(a) * l * 0.5, 0.5], [Math.cos(a) * l, Math.sin(a) * l - 0.5, 0.3]], [0.2, 0.34, 0.05], 5, 6), i % 3 ? '#2f6b3a' : '#3f8a4c', [w / 2 - 0.4 + lot(i + 9) * 1.4, h + 0.6, 1]);
    }
    for (const k of [-1, 1]) {
      q.add(m.velvet, ball(1.5, 14, 10), '#c4242e', [w / 2 + k * 1.5, h + 0.9, 1.7], [0, 0, k * 0.4], [1.2, 0.85, 0.5]);
      q.add(m.velvet, taper([[w / 2, h + 0.7, 1.9], [w / 2 + k * 0.9, h - 1.6, 2.1], [w / 2 + k * 1.7, h - 3.9, 1.8]], [0.5, 0.62, 0.7], 7, 9), '#a81c26');
    }
    q.add(m.velvet, ball(0.75, 12, 9), '#8f1620', [w / 2, h + 0.85, 2.1]);
  }
  for (const k of [-1, 1]) s.add(m.metal, taper([[(k * (w + 1.9)) / 2, top * 0.42, out - 5.6], [(k * (w + 1.9)) / 2, top * 0.38, out - 9.6], [(k * (w + 1.9)) / 2, top * 0.42, out - 13.2]], [0.16, 0.16], 5, 9), '#b98a3a');
}

// ───────────────────────────── on Kurt ─────────────────────────────

/** Crocheted out of little squares, as grandmothers do it. In the chair's own directions, from his chest and over the edge of the seat. */
function blanket(s: Spot): void {
  const [NU, NV] = [84, 96];
  // the way it goes, seen from the side: height and forwards
  const path = new THREE.CatmullRomCurve3(([[28.6, 4.4], [26.4, 6.6], [23.6, 8.4], [22.6, 12], [22.2, 15.4], [19.8, 17.9], [14.4, 18.8], [8.6, 19.2]] as const).map(([y, z]) => new THREE.Vector3(0, y, z)));
  const p = new THREE.Vector3();
  const g = sheet(NU, NV, (u, v): V3 => {
    path.getPointAt(1 - v, p);
    const down = 1 - v;
    const wide = 15.5 + 9 * THREE.MathUtils.smoothstep(down, 0, 0.4);
    const x = (u - 0.5) * wide;
    // it falls off his tummy on both sides, and hangs in folds
    const side = Math.abs(u - 0.5) * 2;
    const drop = down < 0.42 ? side ** 2.6 * 4.6 * (1 - down * 1.1) : side ** 3 * 0.8;
    const fold = Math.sin(u * 23 + down * 2) * 0.5 * THREE.MathUtils.smoothstep(down, 0.5, 1) + Math.sin(u * 9 - down * 5) * 0.22;
    return [x, p.y - drop + (down < 0.55 ? fold * 0.5 : 0) + Math.sin(u * 40) * 0.12 * (down > 0.96 ? 1 : 0), p.z + fold];
  });
  const cols = ['#d8433b', '#e8a62a', '#3a8f86', '#e9dcc0', '#5a6fb5', '#c8638f', '#5f9a45'].map((c) => new THREE.Color(c));
  const seam = new THREE.Color('#efe3cb');
  const [CU, CV] = [6, 8];
  s.at([0, 0, 0], [0, DEN_CHAIR.rot, 0]).add(s.room.m.drape, g, woven(g, (u, v, out) => {
    const [i, j] = [Math.min(CU - 1, Math.floor(u * CU)), Math.min(CV - 1, Math.floor(v * CV))];
    const [a, b] = [Math.abs(u * CU - i - 0.5) * 2, Math.abs(v * CV - j - 0.5) * 2];
    const r = Math.max(a, b);
    const k = i * 3 + j * 5;
    out.copy(r > 0.86 ? seam : r > 0.52 ? cols[k % 7] : r > 0.24 ? cols[(k + 2 + (j % 2)) % 7] : cols[(k + 4) % 7]).multiplyScalar(0.86 + 0.14 * lot(i * 13 + j * 7));
  }));
}

/** A nightcap, as large as Kurt's head is in the chair. Its brim's middle is the origin; it falls over to his right-hand side (+x). */
function nightcap(s: Spot): void {
  const { m } = s.room;
  const [a, b] = [new THREE.Color('#2f5fb8'), new THREE.Color('#e9e2d0')];
  s.add(m.knit, taper([[0, -0.4, 0], [0.2, 2.9, -0.3], [1.9, 5.9, -0.6], [5, 6.5, -0.3], [7.6, 4.2, 0.4], [8.5, 0.4, 1], [8.6, -2.2, 1.2]], [4.5, 4.35, 3.5, 2.6, 1.8, 1.1, 0.6], 26, 60), (x, y, _z, out) => {
    // stripes all the way round the bend
    const t = Math.atan2(y - 0.6, 4.4 - x);
    out.copy(Math.sin(t * 9.5 + 0.4) > 0 ? a : b);
  });
  s.add(m.velvet, ring(4.6, 1.05, 40, 12), '#f3ecdc', [0, 0.1, 0], [HALF, 0, 0]);
  s.add(m.velvet, ball(1.75, 18, 13), '#f3ecdc', [8.6, -3.4, 1.2]);
}

// ───────────────────────────── on the chimney ─────────────────────────────

/** Small frames on the mantelpiece: where he comes from. */
function relatives(wall: Spot): void {
  const { m } = wall.room;
  const people: [number, string, string, string, (g: CanvasRenderingContext2D, w: number, h: number) => void][] = [
    [-21, '#8a5a2c', 'OLDEFAR', '#d9c79c', abacus],
    [-13.6, '#c9973f', 'MOR', '#e6c9b0', mother],
    [-6.2, '#b9bcc6', 'MIG', '#f0cfa0', (g, w, h) => calculator(g, w * 0.5, h * 0.5, w / 470, 'baby')],
  ];
  people.forEach(([x, wood, name, back, draw], i) => {
    const s = wall.at([x, 48.6, 16.6 + (i % 2) * 0.9], [-0.13, (1 - i) * 0.12, 0]);
    const [w, h] = [4.9, 6.1];
    for (const k of [-1, 1]) {
      s.add(m.gold, block(w + 1.5, 0.75, 0.8, 0.25), wood, [0, 0.4 + (k + 1) * 0.5 * (h + 0.75), 0]);
      s.add(m.gold, block(0.75, h, 0.8, 0.25), wood, [(k * (w + 0.75)) / 2, 0.78 + h / 2, 0]);
    }
    s.add(m.wood, block(1.8, 5, 0.4, 0.1), '#4a2f1c', [0, 2.5, -1.4], [-0.36, 0, 0]);
    s.print(w, h, (g, W, H) => {
      const bg = g.createRadialGradient(W / 2, H * 0.42, W * 0.1, W / 2, H * 0.45, H * 0.72);
      bg.addColorStop(0, back);
      bg.addColorStop(1, '#6a4a2c');
      g.fillStyle = bg;
      g.fillRect(0, 0, W, H);
      draw(g, W, H * 0.86);
      g.fillStyle = 'rgba(40, 24, 12, 0.8)';
      g.fillRect(0, H * 0.86, W, H * 0.14);
      g.fillStyle = '#f6e6c4';
      fit(g, name, W / 2, H * 0.932, W * 0.8, H * 0.11);
    }, { px: 46, pos: [0, 0.78 + h / 2, 0.12] });
  });
}

/** Great-grandfather was a counting frame. A strict one, with a moustache. */
function abacus(g: CanvasRenderingContext2D, w: number, h: number): void {
  const [x0, y0, x1, y1] = [w * 0.2, h * 0.16, w * 0.8, h * 0.9];
  g.fillStyle = '#6b3f1c';
  g.fillRect(x0 - 12, y0 - 12, x1 - x0 + 24, y1 - y0 + 24);
  g.fillStyle = '#e8d8b4';
  g.fillRect(x0, y0, x1 - x0, y1 - y0);
  const cols = ['#b3202a', '#2a5f9e', '#d99a26', '#3c8a50', '#7a3f96'];
  for (let j = 0; j < 5; j++) {
    const y = y0 + ((j + 0.62) / 5.2) * (y1 - y0);
    g.fillStyle = '#8d8472';
    g.fillRect(x0, y - 1.5, x1 - x0, 3);
    for (let i = 0; i < 6; i++) {
      g.fillStyle = cols[j];
      g.beginPath();
      g.ellipse(x0 + 9 + i * 14 + (i > 3 ? (x1 - x0) * 0.36 : 0), y, 6.4, 9.5, 0, 0, TAU);
      g.fill();
    }
  }
  // the face
  const [cx, cy] = [w / 2, h * 0.5];
  for (const k of [-1, 1]) {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(cx + k * 22, cy - 14, 15, 0, TAU);
    g.fill();
    g.fillStyle = '#17110c';
    g.beginPath();
    g.arc(cx + k * 20, cy - 12, 6, 0, TAU);
    g.fill();
    // a fine white moustache
    g.fillStyle = '#fdf8ec';
    g.beginPath();
    g.moveTo(cx, cy + 10);
    g.bezierCurveTo(cx + k * 26, cy - 2, cx + k * 52, cy + 10, cx + k * 62, cy + 2);
    g.bezierCurveTo(cx + k * 56, cy + 34, cx + k * 22, cy + 34, cx, cy + 16);
    g.fill();
    g.strokeStyle = '#4a2f1c';
    g.lineWidth = 6;
    g.beginPath();
    g.moveTo(cx + k * 8, cy - 28);
    g.lineTo(cx + k * 38, cy - 36);
    g.stroke();
  }
}

/** A beige terminal with curlers and pearls: those who have had her on the phone know her. */
function mother(g: CanvasRenderingContext2D, w: number, h: number): void {
  const cx = w / 2;
  g.fillStyle = '#b8486e';
  g.beginPath();
  g.ellipse(cx, h * 1.02, w * 0.4, h * 0.24, 0, 0, TAU);
  g.fill();
  for (let i = -2; i <= 2; i++) {
    g.fillStyle = '#e07aa0';
    g.beginPath();
    g.roundRect(cx + i * w * 0.145 - w * 0.062, h * 0.13 + Math.abs(i) * 7, w * 0.124, h * 0.14, 10);
    g.fill();
    g.strokeStyle = '#a8446e';
    g.lineWidth = 3;
    g.stroke();
  }
  g.fillStyle = '#d9c9a2';
  g.beginPath();
  g.roundRect(cx - w * 0.33, h * 0.22, w * 0.66, h * 0.58, 22);
  g.fill();
  g.fillStyle = '#16281c';
  g.beginPath();
  g.roundRect(cx - w * 0.25, h * 0.29, w * 0.5, h * 0.38, 14);
  g.fill();
  g.strokeStyle = g.fillStyle = '#7dff8e';
  g.lineWidth = 6;
  g.lineCap = 'round';
  for (const k of [-1, 1]) {
    g.beginPath();
    g.arc(cx + k * w * 0.11, h * 0.47, w * 0.05, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
    // reading glasses
    g.strokeStyle = '#c83a4a';
    g.beginPath();
    g.ellipse(cx + k * w * 0.115, h * 0.46, w * 0.092, h * 0.075, 0, 0, TAU);
    g.stroke();
    g.strokeStyle = '#7dff8e';
  }
  g.beginPath();
  g.arc(cx, h * 0.53, w * 0.09, 0.3, Math.PI - 0.3);
  g.stroke();
  g.fillStyle = '#fbf5e6';
  for (let i = 0; i < 9; i++) {
    const a = Math.PI * (0.14 + (i / 8) * 0.72);
    g.beginPath();
    g.arc(cx + Math.cos(a) * w * 0.25, h * 0.76 + Math.sin(a) * h * 0.13, 7.5, 0, TAU);
    g.fill();
  }
}

/** A cuckoo clock from the Black Forest. It shows what time it really is. `s`: the wall behind its dial. */
function cuckooClock(room: Room, s: Spot, thing: (name: string, build: (s: Spot) => void) => THREE.Group): void {
  const { m } = room;
  const W = fade('#4a2912', '#7d4a24', -6, 6);
  s.add(m.wood, block(9.4, 10, 5, 0.4), W, [0, 0, 2.5]);
  s.add(m.wood, plate((q) => {
    q.moveTo(-4.9, 0);
    q.lineTo(4.9, 0);
    q.lineTo(0, 5);
  }, 1, 0.12), '#7d4a24', [0, 4.9, 4.3]);
  for (const k of [-1, 1]) for (let i = 0; i < 3; i++) s.add(m.wood, block(8.3, 0.75, 2.4, 0.2), ['#5c3216', '#6b3c1c', '#54300f'][i], [k * 3.1, 8.0, 1 + i * 2.3], [0, 0, -k * 0.795]);
  // carved leaves all round
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU + 0.2;
    const [x, y] = [Math.cos(a) * 5.4, Math.sin(a) * 5.4 - 0.2];
    if (y > 4) continue;
    s.add(m.wood, ball(1.25, 9, 6), i % 2 ? '#4f7a3c' : '#3d6632', [x, y, 4.7], [0, 0, a - HALF], [0.62, 1.35, 0.34]);
  }
  for (const k of [-1, 1]) s.add(m.gloss, ball(0.62, 10, 7), '#c4242e', [k * 4.6, -4.9, 5.1]);
  // the little door the bird comes out of
  s.add(m.matte, plate((q) => {
    q.moveTo(-1.45, 0);
    q.lineTo(1.45, 0);
    q.lineTo(1.45, 1.5);
    q.absarc(0, 1.5, 1.45, 0, Math.PI, false);
  }, 0.1, 0.02), '#120a05', [0, 5.1, 4.92]);
  s.add(m.gold, ring(3.35, 0.3, 36, 8), '#d9a441', [0, 0, 5.1]);
  s.print(6.5, 6.5, (c, w) => {
    c.fillStyle = '#f3e8cc';
    c.beginPath();
    c.arc(w / 2, w / 2, w / 2, 0, TAU);
    c.fill();
    c.translate(w / 2, w / 2);
    c.fillStyle = '#3a2010';
    for (let i = 0; i < 12; i++) {
      c.save();
      c.rotate((i / 12) * TAU);
      fit(c, String(i || 12), 0, -w * 0.38, w * 0.2, w * 0.17);
      c.restore();
    }
  }, { px: 40, pos: [0, 0, 5.14] });
  // pine cones on chains
  for (const [x, y] of [[-2.3, -14.6], [2.3, -11.4]] as const) {
    s.add(m.metal, cyl(0.13, 0.13, -y - 5, 6), '#a8854a', [x, (y - 5) / 2, 3]);
    s.add(m.wood, turned([[0, -2.5], [0.8, -2], [1.2, -0.6], [0.9, 0.8], [0.2, 1.6], [0, 1.6]], 12), fade('#4a2912', '#7d5a34', -2, 1), [x, y - 1.2, 3]);
  }
  const at = (g: THREE.Group, x: number, y: number, z: number) => {
    g.position.copy(s.out(x, y, z));
    g.rotation.set(0, DEN_CLOCK.turn, 0, 'YXZ');
  };
  const hand = (l: number, w: number) => (h: Spot) => void h.add(m.matte, plate((q) => {
    q.moveTo(-w, -0.5);
    q.lineTo(-w * 0.6, l);
    q.lineTo(0, l + 0.35);
    q.lineTo(w * 0.6, l);
    q.lineTo(w, -0.5);
  }, 0.08, 0.02), '#2a160a');
  at(thing('hour', hand(1.5, 0.24)), 0, 0, 5.25);
  at(thing('minute', hand(2.45, 0.17)), 0, 0, 5.36);
  at(thing('door', (d) => {
    d.add(m.wood, block(2.9, 3, 0.2, 0.05), '#b3262e', [1.45, 1.55, 0]);
    d.add(m.gold, ball(0.22, 8, 6), '#e0b040', [2.4, 1.5, 0.18]);
  }), -1.45, 5.1, 5.05);
  at(thing('bird', (b) => {
    b.add(m.wood, cyl(0.2, 0.2, 5, 7), '#c89a5a', [0, 0.7, -2.6], [HALF, 0, 0]);
    b.add(m.gloss, ball(1.05, 18, 13), '#ffc928', [0, 0.95, 0], [0, 0, 0], [0.92, 0.95, 1.15]);
    b.add(m.gloss, ball(0.82, 16, 12), '#ffd64a', [0, 2, 0.5]);
    b.add(m.gloss, cone(0.32, 0.95, 10), '#ff7a1c', [0, 1.95, 1.5], [HALF, 0, 0]);
    for (const k of [-1, 1]) {
      b.add(m.gloss, ball(0.17, 9, 7), '#141010', [k * 0.36, 2.25, 1.12]);
      b.add(m.gloss, ball(0.7, 12, 8), '#f0a81c', [k * 0.92, 1, -0.15], [0.3, 0, k * 0.2], [0.3, 0.8, 1.2]);
    }
    b.add(m.gloss, turned([[0.5, 0], [0.02, 1.4]], 14), (_x, y, _z, out) => out.set(Math.sin(y * 7) > 0 ? '#d8433b' : '#fff1d6'), [0, 2.65, 0.4], [0.1, 0, 0]);
  }), 0, 5.5, 1.6);
  at(thing('pendulum', (q) => {
    q.add(m.wood, cyl(0.16, 0.16, 6.5, 6), '#6b3c1c', [0, -3.2, 0]);
    q.add(m.wood, ball(1.3, 12, 8), '#4f7a3c', [0, -6.9, 0], [0, 0, 0], [0.8, 1.2, 0.3]);
  }), 0, -4.6, 2.4);
}

// ───────────────────────────── robot vacuum cleaners ─────────────────────────────

/** How wide they are: a radius. */
export const VAC_R = 5.2;
/** How high the top is (whoever rides on it sits there). */
export const VAC_TOP = 3;
const TEAM = [['#ff9f1c', '#d8780a', '#ffb347'], ['#3d8bff', '#1f5fc4', '#6aa8ff']] as const;

/** Looks along +z. `team` 0 = the kids', `k` = which of the two. */
function vacuum(s: Spot, team: 0 | 1, k: 0 | 1): void {
  const { m } = s.room;
  const [C, D, L] = TEAM[team];
  const cream = new THREE.Color('#f4efe4');
  const [c, d] = [new THREE.Color(C), new THREE.Color(D)];
  s.add(m.gloss, turned([[0, 0.5], [4.4, 0.5], [5, 0.95], [5.2, 1.5], [5.2, 2.1], [4.95, 2.65], [4.4, 2.95], [0, 3]], 48), (x, y, z, out) => {
    const r = Math.hypot(x, z);
    out.copy(y < 1.2 ? d : r > 4.3 ? c : cream);
  });
  // the bumper in front, and a slit for all the good things
  const arc = (r: number, y: number, a: number): V3[] => [...Array(15).keys()].map((i) => {
    const q = ((i / 14) * 2 - 1) * a;
    return [Math.sin(q) * r, y, Math.cos(q) * r];
  });
  s.add(m.matte, taper(arc(5.25, 1.7, 1.05), [0.35, 0.62, 0.62, 0.35], 9, 40), '#2b2f3a');
  s.add(m.glow, ring(3.85, 0.13, 44, 6), (_x, _y, _z, out) => out.set(L).multiplyScalar(2.6), [0, 3.02, 0], [HALF, 0, 0]);
  // its lookout, at the back
  s.add(m.gloss, turned([[0, 0], [1.85, 0], [1.9, 0.4], [1.75, 1.3], [0, 1.35]], 26), '#23262f', [0, 2.95, -1.7]);
  s.add(m.gloss, turned([[0, 0.3], [1.8, 0.2], [1.8, 0], [1.75, -0.02]], 26), C, [0, 4.25, -1.7]);
  for (const x of [-1.15, 1.15]) s.add(m.gloss, cyl(0.4, 0.4, 0.12, 14), x < 0 ? '#5fd06a' : '#ff5a4a', [x * 2.3, 3.05, 0.2]);
  if (team === 0 && k === 0) {
    // a cap with a propeller
    s.add(m.cloth, ball(1.75, 18, 12), (x, _y, z, out) => out.set(Math.sin(Math.atan2(z, x) * 3) > 0 ? '#d8433b' : '#ffd23f'), [0, 4.35, -1.7], [0, 0, 0], [1, 0.72, 1]);
    s.add(m.gloss, cyl(0.12, 0.12, 0.8, 7), '#2b2f3a', [0, 5.9, -1.7]);
    for (const a of [0.4, 0.4 + Math.PI]) s.add(m.gloss, ball(0.95, 12, 7), '#4ac26a', [Math.cos(a) * 1.1, 6.25, -1.7 - Math.sin(a) * 1.1], [0.25, a, 0], [1.15, 0.12, 0.42]);
  } else if (team === 0) {
    // a bow
    for (const q of [-1, 1]) s.add(m.cloth, ball(1.05, 14, 10), '#ff5a96', [q * 1.15, 5, -1.7], [0, 0, q * 0.35], [1.15, 0.85, 0.5]);
    s.add(m.cloth, ball(0.5, 12, 8), '#d83a78', [0, 4.95, -1.6]);
  } else if (k === 0) {
    // a top hat
    s.add(m.velvet, turned([[2.5, 0], [2.6, 0.16], [1.55, 0.3], [1.45, 2.5], [1.6, 2.6], [0, 2.65]], 26), (_x, y, _z, out) => out.set(y > 0.3 && y < 0.95 ? '#b3202a' : '#1c1a22'), [0, 4.4, -1.7], [-0.08, 0, 0.1]);
  } else {
    // a head scarf with dots
    s.add(m.cloth, ball(1.9, 20, 14), (x, y, z, out) => out.set(Math.sin(x * 5) * Math.sin(z * 5 + 1) * Math.sin(y * 5) > 0.22 ? '#fff6e4' : '#c4243a'), [0, 4.4, -1.7], [0, 0, 0], [1, 0.72, 1]);
    for (const q of [-1, 1]) s.add(m.cloth, ball(0.62, 10, 7), '#c4243a', [q * 0.7, 4.6, -3.5], [0, q * 0.5, 0], [1.2, 0.5, 0.5]);
  }
  // the parents' have a moustache
  if (team === 1) for (const q of [-1, 1]) s.add(m.cloth, taper([[q * 0.1, 2.35, 5.45], [q * 1.1, 2.5, 5.6], [q * 2.1, 2.15, 5.3], [q * 2.7, 2.75, 5]], [0.36, 0.52, 0.32, 0.06], 9, 16), k ? '#a8762e' : '#3a2416');
}

/** Big eyes on short stalks. They have a group of their own because they blink. */
function eyes(s: Spot): void {
  const { m } = s.room;
  for (const k of [-1, 1]) {
    s.add(m.gloss, cyl(0.5, 0.42, 1.3, 12), '#8d93a3', [k * 1.45, 0.5, 0]);
    s.add(m.gloss, ball(1.32, 24, 18), '#fbfaf6', [k * 1.45, 1.9, 0]);
    s.add(m.gloss, ball(0.7, 18, 14), '#15131a', [k * 1.32, 2.1, 0.86], [0, 0, 0], [0.92, 1.1, 0.72]);
    s.add(m.glow, ball(0.2, 8, 6), '#ffffff', [k * 1.32 + 0.3, 2.48, 1.32]);
  }
}
