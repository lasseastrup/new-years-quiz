import * as THREE from 'three';
import { ball, cone, cyl, dome, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, fade, pillow, stripes, type Hero } from './kit.ts';
import { star3 } from './stue-land-bits.ts';
import { block, fit, lot, sheet, type Room, type Spot } from './stue-land-kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The rest of the toy box: a troll in a box, a tin robot, nutcrackers on
//  guard, the railway station, a music box in the moonlight, the chest it all
//  comes from – and the bear, who has seen this party many times before.
//  What moves returns a function to be called every frame.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const sm = THREE.MathUtils.smoothstep;
type Tick = (dt: number, t: number) => void;

// ───────────────────────────── a troll in a box ─────────────────────────────

export function trollbox(room: Room, h: Hero): Tick {
  const { m, ctx } = room;
  const s = room.zone('mid').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const S = 5.4;
  // four painted sides with a frame, a star on each, and the lid thrown back
  s.add(m.wood, block(S, 0.5, S, 0.14), '#8a5c30', [0, 0.25, 0]);
  for (let i = 0; i < 4; i++) {
    const g = s.at([0, 0, 0], [0, i * HALF, 0]);
    const c = i % 2 ? '#24688a' : '#b3262e';
    g.add(m.wood, block(S - 0.3, S - 0.5, 0.4, 0.1), fade(new THREE.Color(c).multiplyScalar(0.7).getStyle(), c, 0, S), [0, S / 2, S / 2 - 0.22]);
    for (const k of [-1, 1]) {
      g.add(m.varnish, block(0.55, S, 0.62, 0.12), '#d9a441', [k * (S / 2 - 0.26), S / 2, S / 2 - 0.2]);
      g.add(m.varnish, block(S, 0.5, 0.62, 0.12), '#d9a441', [0, S / 2 + k * (S / 2 - 0.25), S / 2 - 0.2]);
    }
    g.add(m.gold, plate((q) => star(q, 1.35), 0.14, 0.03), '#e8b84a', [0, S / 2, S / 2 + 0.05]);
  }
  s.add(m.cloth, block(S - 0.8, 0.2, S - 0.8, 0.05), '#1c1016', [0, S - 0.9, 0]);
  const lid = s.at([0, S, -S / 2], [-1.95, 0, 0]);
  lid.add(m.wood, block(S, 0.5, S, 0.14), '#b3262e', [0, 0.1, S / 2]);
  lid.add(m.varnish, block(S - 0.9, 0.12, S - 0.9, 0.04), '#e0cfa6', [0, -0.2, S / 2]);
  // the handle one turns, humming
  s.add(m.metal, cyl(0.16, 0.16, 1.4, 8), '#b9bcc4', [S / 2 + 0.5, 2.6, 0], [0, 0, HALF]);
  s.add(m.metal, block(0.22, 1.7, 0.34, 0.06), '#b9bcc4', [S / 2 + 1.1, 3.3, 0]);
  s.add(m.gloss, ball(0.36, 10, 8), '#c4232f', [S / 2 + 1.5, 4.1, 0]);
  s.solid(S / 2, S / 2, S);

  // the troll on his spring
  const SPRING = 3.4;
  const coil = room.thing((q) => {
    q.add(m.metal, taper([...Array(56).keys()].map((i): V3 => [Math.cos(i * 0.72) * 1.05, (i / 55) * SPRING, Math.sin(i * 0.72) * 1.05]), [0.15, 0.15], 6, 170), '#c9c2b0');
    q.add(m.cloth, cyl(1.5, 1.5, 0.3, 16), '#d9a441', [0, SPRING, 0]);
  });
  const head = room.thing((q) => {
    const skin = '#b98a5a';
    q.add(m.cloth, turned([[1.9, -0.6], [1.6, 0.4], [0.9, 1]], 18), stripes(['#7a3f96', '#e0b040'], 0.55, 'x'), [0, -0.3, 0]);
    q.add(m.soft, ball(1.75, 20, 16), skin, [0, 2, 0], [0, 0, 0], [1.06, 0.98, 0.98]);
    q.add(m.soft, ball(0.72, 12, 10), '#c4805a', [0, 1.75, 1.75], [0, 0, 0], [0.9, 0.9, 1.35]);
    for (const k of [-1, 1]) {
      q.add(m.soft, ball(0.72, 12, 9), skin, [k * 1.95, 2.1, 0], [0, 0, k * 0.3], [0.45, 1, 0.8]);
      q.add(m.gloss, ball(0.46, 14, 10), '#f6f0e2', [k * 0.64, 2.52, 1.35]);
      q.add(m.gloss, ball(0.22, 10, 8), '#14100c', [k * 0.6, 2.5, 1.74]);
      q.add(m.cloth, taper([[k * 0.25, 3.02, 1.62], [k * 0.7, 3.24, 1.56], [k * 1.15, 3.06, 1.32]], [0.1, 0.2, 0.08], 7, 8), '#3c6a2c');
    }
    // a grin with one tooth
    q.add(m.gloss, taper([[-1.05, 1.28, 1.32], [-0.5, 0.86, 1.62], [0.5, 0.86, 1.62], [1.05, 1.28, 1.32]], [0.06, 0.2, 0.2, 0.06], 8, 14), '#5a1a1c');
    q.add(m.gloss, block(0.3, 0.36, 0.16, 0.05), '#f0e8d0', [0.34, 0.98, 1.76]);
    // hair that stands up like after a shock
    for (let i = 0; i < 46; i++) {
      const a = i * 2.39996;
      const y = 0.42 + 0.58 * (1 - i / 46);
      const r = Math.sqrt(1 - y * y);
      const d = new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r - 0.22).normalize();
      const L = 2.7 + lot(i) * 1.5;
      const p = (k: number): V3 => [d.x * k * (1.05 + (k - 1.6) * 0.1) + Math.sin(i * 7) * 0.12 * k, 2 + d.y * k + k * k * 0.05, d.z * k];
      q.add(m.cloth, taper([p(1.45), p(L * 0.72), p(L)], [0.3, 0.2, 0.02], 5, 5), i % 3 ? '#4f9a3a' : '#7cc04a');
    }
    q.add(m.gloss, cone(0.9, 2.2, 16), stripes(['#c4232f', '#e8c25a'], 0.4, 'y'), [0.7, 5.6, 0.3], [0.1, 0, -0.28]);
    q.add(m.cloth, ball(0.3, 8, 6), '#efe6d2', [1.02, 6.7, 0.42]);
  });
  const pole = new THREE.Group();
  pole.position.copy(s.out(0, S - 0.9, 0));
  pole.rotation.y = h.rot ?? 0;
  pole.add(coil, head);
  ctx.add(pole);
  return (_dt, t) => {
    // he bobs quietly, and now and then somebody has pushed him down
    const big = Math.max(0, Math.sin(t * 0.42)) ** 14;
    const k = 1 + Math.sin(t * 3.1) * 0.07 + Math.sin(t * 7.5) * 0.24 * big;
    coil.scale.set(1, k, 1);
    head.position.y = SPRING * k;
    const lean = Math.sin(t * 1.9) * 0.09 + Math.sin(t * 6.4) * 0.12 * big;
    pole.rotation.z = lean;
    head.rotation.z = lean * 0.8;
    head.rotation.x = Math.sin(t * 1.3 + 1) * 0.08;
  };
}

// ───────────────────────────── the tin robot ─────────────────────────────

export function tinrobot(room: Room, h: Hero): Tick {
  const { m, ctx } = room;
  const s = room.zone('mid').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const A = '#2f7f86';
  const B = '#c9493a';
  for (const k of [-1, 1]) {
    s.add(m.foil, box(1.7, 0.9, 2.9, 0.34, 2), B, [k * 1.15, 0.46, 0.3]);
    s.add(m.metal, cyl(0.6, 0.6, 1.9, 14), '#a9adb5', [k * 1.15, 1.6, 0]);
    for (let i = 0; i < 3; i++) s.add(m.metal, ring(0.62, 0.1, 14, 6), '#7d828b', [k * 1.15, 1.1 + i * 0.5, 0], [HALF, 0, 0]);
    s.add(m.metal, ball(0.8, 14, 10), '#a9adb5', [k * 2.7, 6, 0]);
    s.add(m.metal, taper([[k * 2.9, 6, 0], [k * 3.5, 5, 0.3], [k * 3.4, 3.9, 1.3]], [0.42, 0.4, 0.36], 10, 10), '#a9adb5');
    // red pincers
    for (const q of [-1, 1]) s.add(m.foil, taper([[k * 3.4, 3.9, 1.3], [k * 3.4 + q * 0.62, 3.6, 1.9], [k * 3.4 + q * 0.2, 3.3, 2.6]], [0.24, 0.3, 0.12], 8, 8), B);
  }
  s.add(m.foil, box(4.6, 4.2, 3.2, 0.42, 3), fade('#1f5a60', A, 2.4, 6), [0, 4.6, 0]);
  s.add(m.foil, box(4.8, 0.5, 3.4, 0.2, 2), B, [0, 2.7, 0]);
  for (const x of [-1.9, 1.9]) for (const y of [3.3, 6.2]) s.add(m.metal, ball(0.17, 8, 6), '#d6d9de', [x, y, 1.62]);
  // the gauge on his chest: how much fun he's having
  s.add(m.metal, ring(1.16, 0.16, 26, 8), '#d6d9de', [0, 4.8, 1.66]);
  s.print(2.2, 2.2, (c, w, hh) => {
    c.fillStyle = '#efe6cf';
    c.fillRect(0, 0, w, hh);
    for (const [a0, a1, col] of [[Math.PI, 4.1, '#4a8a4a'], [4.1, 5.2, '#d9a02c'], [5.2, TAU, '#c4232f']] as const) {
      c.strokeStyle = col;
      c.lineWidth = w * 0.1;
      c.beginPath();
      c.arc(w / 2, hh * 0.6, w * 0.34, a0, a1);
      c.stroke();
    }
    c.fillStyle = '#2a1c14';
    fit(c, 'HYGGE', w / 2, hh * 0.8, w * 0.62, hh * 0.18);
    c.save();
    c.translate(w / 2, hh * 0.6);
    c.rotate(0.95);
    c.fillRect(-2, -w * 0.32, 4, w * 0.34);
    c.restore();
  }, { px: 44, key: 'gauge', pos: [0, 4.8, 1.68] });
  s.add(m.foil, box(3.1, 2.3, 2.5, 0.36, 3), fade('#23666c', '#3a939a', 6.8, 9), [0, 8.1, 0]);
  s.add(m.metal, cyl(0.8, 0.8, 0.5, 14), '#a9adb5', [0, 6.85, 0]);
  for (const k of [-1, 1]) {
    s.add(m.metal, ring(0.5, 0.11, 18, 7), '#d6d9de', [k * 0.72, 8.4, 1.28]);
    s.add(m.glow, cyl(0.46, 0.46, 0.1, 18), (_x, _y, _z, out) => out.setRGB(2.6, 1.7, 0.5), [k * 0.72, 8.4, 1.26], [HALF, 0, 0]);
    s.add(m.metal, cyl(0.34, 0.34, 0.6, 12), '#a9adb5', [k * 1.75, 8.1, 0], [0, 0, HALF]);
  }
  for (let i = 0; i < 6; i++) s.add(m.metal, block(0.2, 0.55, 0.12, 0.03), '#d6d9de', [-0.75 + i * 0.3, 7.42, 1.27]);
  s.add(m.metal, cyl(0.08, 0.08, 1.3, 6), '#d6d9de', [0, 9.8, 0]);
  s.add(m.glow, ball(0.26, 10, 8), (_x, _y, _z, out) => out.setRGB(4, 0.5, 0.35), [0, 10.6, 0]);
  room.glows.add(s.out(0, 10.6, 0), 5, '#ff5a3a', 0.6, 2);
  room.glows.add(s.out(0, 8.4, 1.6), 7, '#ffb84a', 0.32);
  s.solid(2.5, 1.8, 9.4);
  // the key in his back still turns
  const key = room.thing((q) => {
    q.add(m.gold, cyl(0.2, 0.2, 1.3, 10), '#d9a441', [0, 0, -0.6], [HALF, 0, 0]);
    for (const k of [-1, 1]) q.add(m.gold, ring(0.62, 0.2, 18, 8), '#d9a441', [k * 0.72, 0, -1.3], [0, 0, 0], [1, 1.2, 0.7]);
  });
  key.position.copy(s.out(0, 5, -1.6));
  key.rotation.set(0, h.rot ?? 0, 0);
  ctx.add(key);
  return (_dt, t) => {
    key.rotation.z = t * 1.1 + Math.sin(t * 8) * 0.05;
  };
}

// ───────────────────────────── the cat's cushion ─────────────────────────────

/** How high its top is in the middle. */
export const CUSHION = 1.3;
export function cushion(room: Room, h: Hero): void {
  catCushion(room.zone('mid').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]));
  room.post({ x: h.x, z: h.z, r: 9, h: 6.5 });
}
/** Velvet with a gold cord. Everybody knows whose it is. */
export function catCushion(s: Spot): void {
  const { m } = s.room;
  const C = '#1f5f66';
  s.add(m.velvet, sheet(64, 14, (u, v) => {
    const a = -u * TAU;
    // from the middle outwards, over the edge and in again underneath; it's square with very round corners
    const q = 1 / (Math.abs(Math.cos(a)) ** 3.4 + Math.abs(Math.sin(a)) ** 3.4) ** (1 / 3.4);
    const e = Math.max(0, v - 0.62) / 0.38;
    const r = (v < 0.62 ? (v / 0.62) * 8.3 : 8.3 + Math.sin(e * Math.PI) * 1.15) * (0.96 + 0.1 * (q - 1));
    const y = v < 0.62 ? CUSHION + 0.55 * sm(r, 5.5, 8.4) : 1.02 + 0.83 * Math.cos(e * Math.PI);
    // creases that run towards the buttons
    return [Math.sin(a) * r, y + Math.sin(a * 22) * 0.07 * sm(r, 6, 9), Math.cos(a) * r];
  }), (x, y, z, out) => out.set(C).multiplyScalar(0.62 + 0.55 * sm(y, 0.2, 1.9) + 0.08 * Math.sin(Math.atan2(x, z) * 22)));
  // a gold cord around the edge: two strands, twisted
  for (const [k, c] of [[0, '#d9a441'], [Math.PI, '#b9842c']] as const)
    s.add(m.velvet, taper([...Array(221).keys()].map((i): V3 => {
      const a = (i / 220) * TAU;
      const [q, r] = [a * 44 + k, 9.32];
      return [Math.sin(a) * (r + Math.cos(q) * 0.13), 1.05 + Math.sin(q) * 0.13, Math.cos(a) * (r + Math.cos(q) * 0.13)];
    }), [0.2, 0.2], 5, 220), c);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + i * HALF;
    const g = s.at([Math.sin(a) * 9.7, 0.9, Math.cos(a) * 9.7], [0, a, 0]);
    g.add(m.gold, ball(0.42, 10, 8), '#d9a441');
    for (let k = 0; k < 9; k++) g.add(m.cloth, taper([[0, 0, 0.2], [(k - 4) * 0.13, -0.45, 0.9], [(k - 4) * 0.24, -0.8, 1.7 + lot(k + i * 9) * 0.5]], [0.09, 0.07], 4, 5), k % 2 ? '#d9a441' : '#c08a2e');
  }
}

// ───────────────────────────── nutcrackers ─────────────────────────────

/** A nutcracker on guard; `h.rot` = where he looks. */
export function guard(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone(h.x < 0 ? 'gateW' : 'gateE').at([h.x, 0, h.z], [0, h.rot ?? 0, 0], 0.92);
  const coat = h.x < 0 ? '#b3202a' : '#24508a';
  const K = '#17171c';
  const skin = '#e2b388';
  s.add(m.gloss, box(6, 1.2, 5, 0.3, 2), '#1f6f5c', [0, 0.6, 0]);
  s.add(m.gold, block(6.1, 0.24, 5.1, 0.08), '#d9a441', [0, 1.02, 0]);
  for (const k of [-1, 1]) {
    s.add(m.gloss, cyl(0.85, 0.9, 4.2, 16), K, [k * 1.05, 3.2, 0]);
    s.add(m.gloss, box(1.7, 0.9, 2.6, 0.35, 2), K, [k * 1.05, 1.6, 0.4]);
    s.add(m.gold, ring(0.9, 0.1, 16, 6), '#d9a441', [k * 1.05, 4.9, 0], [HALF, 0, 0]);
    s.add(m.gloss, cyl(0.62, 0.62, 4.2, 14), coat, [k * 2.75, 8, 0], [0, 0, k * 0.1]);
    s.add(m.gold, cyl(0.7, 0.7, 0.5, 14), '#d9a441', [k * 2.93, 6.3, 0], [0, 0, k * 0.1]);
    s.add(m.soft, ball(0.72, 14, 10), skin, [k * 2.98, 5.6, 0]);
    s.add(m.gold, dome(1.05, 1.3, 18, 8), '#d9a441', [k * 2.5, 9.9, 0]);
    for (let i = 0; i < 8; i++) s.add(m.gold, cyl(0.08, 0.08, 0.7, 5), '#c9973f', [k * 2.5 + Math.cos(i * 0.785) * 0.98, 9.8, Math.sin(i * 0.785) * 0.98]);
  }
  s.add(m.gloss, cyl(1.8, 2.1, 5, 24), coat, [0, 7.7, 0]);
  s.add(m.gold, cyl(1.95, 1.95, 0.6, 24), '#d9a441', [0, 6.1, 0]);
  s.add(m.gloss, block(0.9, 0.8, 0.2, 0.05), '#e8c25a', [0, 6.1, 1.95]);
  for (const k of [-1, 1]) s.add(m.gloss, taper([[k * 1.7, 9.9, 1], [k * 0.4, 8.2, 1.95], [-k * 0.9, 6.5, 1.75]], [0.2, 0.2], 6, 10), '#e6dcc4', [0, 0, 0], [0, 0, 0], [1, 1, 1]);
  for (let i = 0; i < 3; i++) for (const k of [-1, 1]) s.add(m.gold, ball(0.2, 8, 6), '#e8b84a', [k * 0.75, 7 + i * 1.1, 1.97]);
  s.add(m.soft, box(3.5, 3.4, 3.2, 1, 3), skin, [0, 12, 0]);
  // the jaw: teeth, beard and moustache
  s.add(m.gloss, box(2.3, 0.8, 0.36, 0.1, 1), '#f0e9da', [0, 11.4, 1.56]);
  for (let i = -3; i <= 3; i++) s.add(m.gloss, block(0.05, 0.8, 0.4, 0.01), '#8a6a50', [i * 0.32, 11.4, 1.58]);
  s.add(m.gloss, block(2.3, 0.06, 0.4, 0.01), '#6a4a3a', [0, 11.42, 1.58]);
  for (let i = 0; i < 9; i++) s.add(m.cloth, taper([[-1.1 + i * 0.275, 10.95, 1.5], [-1.1 + i * 0.27, 10.1, 1.86], [-0.8 + i * 0.2, 9.1 + Math.abs(i - 4) * 0.16, 1.75]], [0.22, 0.2, 0.05], 6, 6), '#e9e4d8');
  s.add(m.cloth, taper([[-1.6, 11.9, 1.6], [-0.7, 11.9, 1.95], [0, 12.12, 1.95], [0.7, 11.9, 1.95], [1.6, 11.9, 1.6]], [0.06, 0.3, 0.24, 0.3, 0.06], 9, 16), '#e9e4d8');
  for (const k of [-1, 1]) {
    s.add(m.gloss, ball(0.42, 14, 10), '#f4efe4', [k * 0.75, 12.85, 1.38]);
    s.add(m.gloss, ball(0.24, 12, 8), K, [k * 0.72, 12.83, 1.68]);
    s.add(m.soft, ball(0.45, 12, 8), '#d87a6a', [k * 1.3, 12.1, 1.35], [0, 0, 0], [1, 0.8, 0.4]);
    s.add(m.gloss, taper([[k * 0.35, 13.35, 1.62], [k * 0.8, 13.6, 1.6], [k * 1.25, 13.4, 1.45]], [0.07, 0.13, 0.05], 6, 8), K);
  }
  s.add(m.soft, ball(0.4, 12, 8), '#d89a78', [0, 12.42, 1.8], [0, 0, 0], [0.9, 1.1, 1.1]);
  s.add(m.gloss, cyl(1.8, 2.1, 3.2, 24), K, [0, 15.2, 0]);
  s.add(m.gold, cyl(1.9, 1.9, 0.5, 24), '#d9a441', [0, 13.9, 0]);
  s.add(m.gloss, turned([[1.95, 0], [2.25, 0.1], [2.2, 0.22], [1.9, 0.24]], 24), K, [0, 13.65, 0.2]);
  star3(s.at([0, 15.4, 2.02]), 0.85, '#e8b84a');
  s.add(m.cloth, taper([[0, 16.6, 0.8], [0, 18, 0.9], [0.1, 19, 0.5], [0.2, 19.2, -0.3]], [0.4, 0.55, 0.45, 0.1], 9, 10), h.x < 0 ? '#e6dcc4' : '#c4232f');
  // a spear made of a knitting needle, or a lolly for the one off duty
  if (h.x < 0) {
    s.add(m.metal, cyl(0.16, 0.16, 17, 8), '#b9bcc4', [-3.5, 8.6, 0.6], [0.02, 0, 0.03]);
    s.add(m.gloss, ball(0.6, 12, 9), '#c4232f', [-3.75, 17.2, 0.8]);
  } else {
    s.add(m.matte, cyl(0.16, 0.16, 7, 8), '#e6dcc4', [3.3, 7.2, 0.7], [0.1, 0, -0.06]);
    s.add(m.gloss, cyl(1.5, 1.5, 0.7, 24), (x, y, _z, out) => out.set(Math.sin(Math.atan2(y - 11.6, x - 3.5) + Math.hypot(x - 3.5, y - 11.6) * 3.4) > 0 ? '#d9486a' : '#f0e4d4'), [3.5, 11.6, 1.1], [HALF, 0, 0]);
  }
  s.solid(3, 2.5, 16);
  // his packed lunch, where nobody sees it (and where somebody could have fallen in between books, pedestal and fence)
  const p = s.at([-0.24, 0, -3.24], [0, 0.04, 0]);
  p.add(m.paper, block(1.6, 1.62, 1.4, 0.1), '#b98d58', [0, 0.81, 0]);
  p.add(m.cloth, block(1.66, 1.66, 0.12, 0.03), '#e6dcc4', [0, 0.82, 0.1]);
  p.add(m.cloth, block(0.12, 1.66, 1.46, 0.03), '#e6dcc4', [-0.42, 0.82, 0]);
  p.print(0.96, 0.5, (c, w, hh) => {
    c.fillStyle = '#f2ead6';
    c.fillRect(0, 0, w, hh);
    c.fillStyle = '#5a2a1c';
    fit(c, h.x < 0 ? 'VAGTENS MADPAKKE' : 'TOM MADPAKKE', w / 2, hh / 2, w * 0.9, hh * 0.62);
  }, { px: 90, pos: [0.22, 1.66, -0.32], rot: [-HALF, 0, Math.PI] });
  p.solid(0.8, 0.7, 1.62);
  // (and the crack beside it, down to the books)
  p.solid(0.75, 0.6, 1.62, { x: 1.5, z: 0.16 });
}

// ───────────────────────────── the station ─────────────────────────────

/** A ludo piece on its way home for New Year's Eve. */
function traveller(s: Spot, color: string, hat: boolean): void {
  const { m } = s.room;
  s.add(m.gloss, turned([[0, 0], [0.62, 0], [0.64, 0.24], [0.3, 1.2], [0.26, 1.5], [0, 1.5]], 14), color);
  s.add(m.gloss, ball(0.46, 14, 10), color, [0, 1.84, 0]);
  for (const k of [-1, 1]) s.add(m.gloss, ball(0.07, 6, 5), '#15100c', [k * 0.16, 1.92, 0.42]);
  if (hat) {
    s.add(m.cloth, cyl(0.62, 0.62, 0.07, 14), '#2a2420', [0, 2.16, 0]);
    s.add(m.cloth, cyl(0.36, 0.4, 0.5, 12), '#2a2420', [0, 2.4, 0]);
  } else s.add(m.cloth, taper([[-0.4, 1.4, 0.2], [0, 1.32, 0.44], [0.42, 1.4, 0.2], [0.5, 1, 0.5]], [0.13, 0.14, 0.12], 6, 8), '#c4232f');
  s.add(m.varnish, block(0.8, 0.6, 0.34, 0.08), '#7a4a26', [0.95, 0.3, 0.2]);
  s.add(m.varnish, ring(0.16, 0.04, 8, 4), '#4a2a14', [0.95, 0.64, 0.2]);
}

/** Stuen Central: every train is late tonight. The track runs along its south side. */
export function station(room: Room, h: Hero): void {
  const { m, glows } = room;
  const s = room.zone('north-toys').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  s.add(m.wood, block(25, 0.5, 5, 0.14), '#9a8f7e', [0, 0.25, 5]);
  s.add(m.wood, block(25, 0.12, 0.6, 0.04), '#e0d3b0', [0, 0.54, 7.1]);
  s.solid(12.5, 2.5, 0.5, { z: 5 });
  const W = '#a8402e';
  s.add(m.wood, block(13, 6.4, 5.4, 0.16), fade('#7a2c20', W, 0, 6), [0, 3.4, 0]);
  s.solid(6.5, 2.7, 12);
  // brick lines, tall windows, a door, a steep slate roof and a clock tower
  for (let i = 0; i < 6; i++) s.add(m.wood, block(13.08, 0.06, 5.48, 0.02), '#d2b89a', [0, 1 + i * 1.02, 0]);
  for (const k of [-1, 1]) {
    s.add(m.wood, block(14.4, 0.44, 4, 0.12), '#33404e', [0, 7.9, k * 1.5], [k * 0.72, 0, 0]);
    s.add(m.wood, plate((q) => {
      q.moveTo(-2.7, 0);
      q.lineTo(2.7, 0);
      q.lineTo(0, 2.5);
    }, 0.3, 0.02), W, [k * 6.35, 6.6, 0], [0, HALF, 0]);
    s.add(m.wood, block(1.5, 2.4, 1.3, 0.1), '#7a2c20', [k * 4.6, 9.6, -0.6]);
  }
  s.add(m.wood, block(3.8, 11, 3.8, 0.16), W, [0, 5.5, 1.3]);
  s.add(m.wood, cone(3.2, 3.6, 4), '#33404e', [0, 12.8, 1.3], [0, Math.PI / 4, 0]);
  s.add(m.gold, ball(0.3, 8, 6), '#d9a441', [0, 14.7, 1.3]);
  s.add(m.gold, ring(1.3, 0.16, 24, 7), '#d9a441', [0, 9, 3.24]);
  s.print(2.5, 2.5, (c, w, hh) => {
    c.fillStyle = '#3a2a1c';
    c.fillRect(0, 0, w, hh);
    c.fillStyle = '#fbe7b0';
    c.beginPath();
    c.arc(w / 2, hh / 2, w * 0.48, 0, TAU);
    c.fill();
    c.strokeStyle = '#2a1a10';
    c.lineWidth = w * 0.05;
    c.lineCap = 'round';
    for (const [a, l] of [[5.7, 0.24], [4.95, 0.36]]) {
      c.beginPath();
      c.moveTo(w / 2, hh / 2);
      c.lineTo(w / 2 + Math.sin(a) * w * l, hh / 2 - Math.cos(a) * w * l);
      c.stroke();
    }
  }, { px: 36, key: 'stationclock', pos: [0, 9, 3.26] });
  glows.add(s.out(0, 9, 3.6), 8, '#ffd08a', 0.35);
  for (const x of [-4.6, -2.9, 2.9, 4.6]) {
    s.add(m.glow, block(1, 2.5, 0.1, 0.03), (_x, y, _z, out) => out.setRGB(2.2, 1.2, 0.45).multiplyScalar(1.2 - y * 0.12), [x, 3.6, 2.72]);
    s.add(m.wood, block(1.36, 0.3, 0.3, 0.05), '#e0d3b8', [x, 4.98, 2.76]);
    s.add(m.wood, block(0.12, 2.5, 0.16, 0.03), '#e0d3b8', [x, 3.6, 2.8]);
    glows.add(s.out(x, 3.6, 3.2), 5, '#ffb050', 0.24);
  }
  s.add(m.wood, block(1.9, 3.6, 0.2, 0.05), '#2f5a48', [0, 2.3, 3.24]);
  const sign = (x: number, y: number, z: number, w: number, hh: number, text: string, bg: string, ink: string, key: string) => {
    s.add(m.wood, block(w + 0.3, hh + 0.3, 0.16, 0.05), '#efe6cf', [x, y, z]);
    s.print(w, hh, (c, a, b) => {
      c.fillStyle = bg;
      c.fillRect(0, 0, a, b);
      c.fillStyle = ink;
      fit(c, text, a / 2, b * 0.53, a * 0.92, b * 0.84);
    }, { px: 34, key, pos: [x, y, z + 0.1] });
  };
  sign(0, 6.3, 3.4, 6.4, 1.2, 'STUEN H', '#24508a', '#ffffff', 'stuenh');
  // the board: news about the 22.51
  for (const x of [5.9, 11.1]) s.add(m.metal, cyl(0.13, 0.13, 5.4, 7), '#4a4a50', [x, 3.2, 4.4]);
  sign(8.5, 4.7, 4.45, 5.6, 2.8, 'NÆSTE TOG: 22.51\nForsinket pga.\nkat på sporet', '#15171c', '#ffc24a', 'avgang');
  glows.add(s.out(8.5, 4.7, 5), 9, '#ffb03a', 0.2);
  // a lamp post, a signal, and people with suitcases (well back from the edge: whoever runs past must be able to get out between them)
  for (const x of [-11, 4]) {
    s.add(m.metal, cyl(0.12, 0.16, 5, 8), '#2a4a40', [x, 3, 6.4]);
    s.add(m.glow, ball(0.46, 12, 9), (_x, _y, _z, out) => out.setRGB(3, 1.9, 0.85), [x, 5.7, 6.4]);
    glows.add(s.out(x, 5.7, 6.4), 11, '#ffb456', 0.5);
    s.post(0.25, 6, x, 6.4);
  }
  for (const [x, z, c, hat] of [[-8.4, 4.1, '#2f7a4a', true], [-6.4, 3.8, '#c49a2a', false], [-3, 4, '#2b5c96', true], [2.6, 4.2, '#b3262e', false]] as const) {
    traveller(s.at([x, 0.5, z], [0, (lot(x * 3) - 0.5) * 1.4, 0], 1.15), c, hat);
    s.post(0.75, 3.2, x, z);
  }
}

// ───────────────────────────── the music box ─────────────────────────────

export function musicbox(room: Room, h: Hero): Tick {
  const { m, ctx } = room;
  const s = room.zone('north-toys').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const V = fade('#3a1a2a', '#6a2f4a', 0, 4);
  s.add(m.varnish, block(9, 3.4, 6, 0.3), V, [0, 2, 0]);
  s.add(m.gold, block(9.3, 0.36, 6.3, 0.12), '#c9973f', [0, 0.5, 0]);
  s.add(m.gold, block(9.2, 0.26, 6.2, 0.1), '#c9973f', [0, 3.62, 0]);
  for (const x of [-4, 4]) for (const z of [-2.6, 2.6]) s.add(m.gold, ball(0.42, 10, 8), '#c9973f', [x, 0.3, z]);
  s.add(m.gold, plate((q) => star(q, 0.8), 0.14, 0.03), '#e0b04a', [0, 2, 3.05]);
  s.add(m.cloth, pillow(8, 0.7, 5, 0.6, 8), '#8a1f3a', [0, 3.7, 0]);
  // the lid with the mirror in it
  const lid = s.at([0, 3.7, -3], [-0.24, 0, 0]);
  lid.add(m.varnish, block(9, 6.2, 0.6, 0.24), V, [0, 3.1, -0.3]);
  lid.add(room.mirror, block(7.8, 5, 0.08, 0.02), '#c9d4e6', [0, 3.1, 0.06]);
  for (const k of [-1, 1]) {
    lid.add(m.gold, block(0.24, 5.3, 0.2, 0.06), '#d9a441', [k * 4, 3.1, 0.06]);
    lid.add(m.gold, block(8.2, 0.24, 0.2, 0.06), '#d9a441', [0, 3.1 + k * 2.6, 0.06]);
  }
  s.solid(4.6, 3.2, 3.8);
  room.glows.add(s.out(0, 6, 0), 17, '#8ab0ff', 0.22);
  const dancer = room.thing((q) => {
    const skin = '#eec2a0';
    q.add(m.gold, cyl(0.8, 0.8, 0.14, 18), '#d9a441', [0, 0.07, 0]);
    q.add(m.soft, taper([[0, 0.1, 0], [0.02, 0.9, 0], [0, 1.9, 0]], [0.09, 0.13, 0.2], 8, 8), skin);
    q.add(m.soft, taper([[0, 1.9, 0], [0.3, 1.75, 0.1], [0.04, 1.1, 0.16]], [0.19, 0.15, 0.08], 8, 8), skin);
    // the tutu: layers of tulle
    for (let i = 0; i < 3; i++) q.add(m.leaflet, sheet(48, 2, (u, v) => {
      const a = u * TAU;
      const r = 0.24 + v * (1.25 - i * 0.14);
      return [Math.cos(a) * r, 2.05 + i * 0.07 + Math.sin(a * 12 + i) * 0.09 * v - v * v * 0.14, Math.sin(a) * r];
    }), i % 2 ? '#f2d3de' : '#e9b6c8');
    q.add(m.cloth, turned([[0.26, 2], [0.24, 2.3], [0.3, 2.75], [0.24, 2.92], [0, 2.95]], 14), '#d9849f');
    q.add(m.soft, cyl(0.09, 0.09, 0.3, 8), skin, [0, 3.05, 0]);
    q.add(m.soft, ball(0.3, 14, 10), skin, [0, 3.42, 0]);
    q.add(m.gloss, ball(0.31, 14, 10), '#4a2a18', [0, 3.5, -0.05]);
    q.add(m.gloss, ball(0.15, 10, 8), '#4a2a18', [0, 3.84, -0.08]);
    q.add(m.gold, ring(0.24, 0.035, 18, 5), '#e8c25a', [0, 3.68, 0], [HALF, 0, 0]);
    for (const k of [-1, 1]) q.add(m.soft, taper([[k * 0.26, 2.84, 0], [k * 0.72, 3.2, 0.12], [k * 0.52, 3.9, 0.1], [k * 0.12, 4.3, 0.02]], [0.09, 0.08, 0.06, 0.05], 7, 12), skin);
  });
  dancer.position.copy(s.out(0, 3.95, 0.4));
  ctx.add(dancer);
  return (_dt, t) => {
    // she turns in even steps, like clockwork
    const k = t * 0.9;
    dancer.rotation.y = (Math.floor(k) + sm(k % 1, 0, 0.72)) * 0.9;
    dancer.position.y = 3.95 + Math.abs(Math.sin(k * Math.PI)) * 0.06;
  };
}

// ───────────────────────────── the toy chest and the bear ─────────────────────────────

export function toychest(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('north-toys').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const [W, H, D] = [32, 14, 15];
  const P = fade('#1f5260', '#2f7484', 0, 13);
  for (const z of [-D / 2, D / 2]) for (let i = 0; i < 3; i++) s.add(m.wood, block(W, H / 3 - 0.14, 1.1, 0.24), P, [0, 1 + (i + 0.5) * (H / 3), z]);
  for (const x of [-W / 2, W / 2]) for (let i = 0; i < 3; i++) s.add(m.wood, block(1.1, H / 3 - 0.14, D, 0.24), P, [x, 1 + (i + 0.5) * (H / 3), 0]);
  for (const x of [-W / 2, W / 2]) for (const z of [-D / 2, D / 2]) {
    s.add(m.wood, block(2.2, H + 1, 2.2, 0.4), '#24606e', [x, H / 2 + 0.5, z]);
    s.add(m.wood, ball(1.4, 12, 9), '#b3262e', [x, 0.9, z]);
  }
  const lid = s.at([0, H + 1, -D / 2], [-1.25, 0, 0]);
  lid.add(m.wood, block(W + 1.4, 1.2, D + 1, 0.4), P, [0, 0.4, D / 2]);
  for (const x of [-11, 11]) lid.add(m.wood, block(1.8, 0.5, D - 1, 0.16), '#24606e', [x, -0.4, D / 2]);
  s.print(18, 5, (c, w, hh) => {
    c.fillStyle = '#2f7484';
    c.fillRect(0, 0, w, hh);
    const cols = ['#e8b84a', '#e0604a', '#8ac06a', '#f0e2c0', '#e08ab0'];
    [...'LEGETØJ'].forEach((l, i) => {
      c.save();
      c.translate(w * (0.1 + i * 0.134), hh * (0.52 + (i % 2 ? 0.05 : -0.05)));
      c.rotate((lot(i + 3) - 0.5) * 0.34);
      c.fillStyle = cols[i % 5];
      fit(c, l, 0, 0, w * 0.13, hh * 0.9, 800);
      c.restore();
    });
  }, { px: 20, key: 'legetoj', pos: [0, 8, D / 2 + 0.6] });
  // it hasn't been possible to close it since 2019
  s.add(m.gloss, ball(6.4, 28, 20), (x, y, z, out) => out.set(Math.floor((Math.atan2(z - 0.5, x + 7.4) / TAU) * 6 + 20) % 2 ? '#d8d0c0' : '#c4232f').multiplyScalar(y > 21.6 ? 1.1 : 1), [-7.4, 16, 0.5], [0.4, 0, 0.3]);
  s.add(m.wood, block(2.2, 15, 0.8, 0.3), PLANK, [4, 18, 2], [0.2, 0.3, -0.42]);
  s.add(m.wood, block(6, 1, 1.1, 0.3), '#b3262e', [2.4, 14.4, 2.4], [0.2, 0.3, -0.42]);
  s.add(m.cloth, taper([[9, 12, 2], [10, 19, 3], [12.4, 21, 5.4], [14.6, 17.5, 8.6], [15, 13.6, 9.4]], [2.1, 1.9, 1.7, 1.5, 1.7], 12, 20), stripes(['#5a8a4a', '#c9c06a'], 1.3, 'y'));
  s.add(m.gloss, cyl(3.6, 3.6, 4, 26), '#c4232f', [13, 16, -3], [0.5, 0, -0.3]);
  for (const k of [-1, 1]) s.add(m.gold, cyl(3.7, 3.7, 0.5, 26), '#d9a441', [13 + k * 0.52, 16 + k * 1.68, -3 + k * 0.85], [0.5, 0, -0.3]);
  s.add(m.metal, plate((q) => {
    q.absarc(0, 0, 3, 0, TAU, false);
  }, 0.5, 0.1), '#b9bcc4', [0, 16.4, 5], [-0.4, 0.4, 0]);
  s.solid(W / 2 + 1, D / 2 + 1, 20);
}
const PLANK = '#c4935a';

/** The bear. One eye is a button by now. */
export function teddy(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('north-toys').at([h.x, 0, h.z], [0, h.rot ?? 0, 0], h.scale ?? 1);
  const F = '#9a6a3a';
  const L = '#c9a06a';
  s.add(m.knit, ball(5, 24, 18), F, [0, 5.2, 0], [0.1, 0, 0], [1, 1.1, 0.92]);
  s.add(m.knit, ball(3.4, 18, 14), L, [0, 5, 2.1], [0, 0, 0], [1, 1.15, 0.86]);
  s.add(m.knit, ball(4, 24, 18), F, [0, 12.9, 0.5], [0.12, 0, 0.1], [1.06, 0.96, 0.98]);
  s.add(m.knit, ball(1.75, 16, 12), L, [0.15, 12, 3.9], [0, 0, 0], [1.1, 0.86, 0.9]);
  s.add(m.gloss, ball(0.62, 12, 9), '#1a100c', [0.2, 12.7, 5.3], [0, 0, 0], [1.3, 0.85, 0.7]);
  s.add(m.gloss, taper([[-0.7, 11.4, 5.2], [0.15, 11.1, 5.45], [1, 11.5, 5.2]], [0.08, 0.1, 0.08], 6, 8), '#2a1810');
  s.add(m.gloss, ball(0.46, 12, 9), '#120c08', [-1.5, 13.9, 3.9]);
  s.add(m.gloss, cyl(0.72, 0.72, 0.24, 18), '#2b5c96', [1.75, 14, 3.9], [HALF - 0.1, 0.2, 0]);
  for (const k of [-1, 1]) {
    s.add(m.knit, ball(1.6, 14, 10), F, [k * 3.3, 16.1, 0.2], [0, 0, 0], [1, 1, 0.55]);
    s.add(m.knit, ball(1, 12, 8), L, [k * 3.3, 16.1, 0.8], [0, 0, 0], [1, 1, 0.4]);
    s.add(m.knit, taper([[k * 4, 8.4, 0.6], [k * 6, 5.8, 1.4], [k * 5.4, 3, 3]], [1.6, 1.7, 1.6], 12, 12), F);
    s.add(m.knit, taper([[k * 2.6, 2.3, 1], [k * 3.8, 2.1, 5], [k * 4.4, 2.2, 7.6]], [2.1, 2, 2], 14, 12), F);
    s.add(m.knit, ball(1.7, 14, 10), L, [k * 4.55, 2.4, 9.2], [0, 0, 0], [1, 1.1, 0.34]);
  }
  // dressed for the evening
  s.add(m.gloss, turned([[2.2, 0], [0.08, 5.6]], 24), stripes(['#7a3f96', '#e8c25a'], 0.9, 'y'), [-0.8, 16.2, 0.2], [0, 0, 0.16]);
  s.add(m.cloth, ball(0.7, 10, 8), '#efe6d2', [-1.7, 21.7, 0.2]);
  for (const k of [-1, 1]) s.add(m.cloth, cone(1.2, 2.2, 12), RIBBON, [k * 1.2, 9.4, 4.1], [0, 0, k * HALF], [1, 1, 0.5]);
  s.add(m.cloth, ball(0.5, 10, 8), RIBBON, [0, 9.4, 4.4]);
  s.post(5.6, 20);
}
const RIBBON = '#c4232f';
