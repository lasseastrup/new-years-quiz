import * as THREE from 'three';
import { camp } from './camp.ts';
import { CREAM, PARTY, PINK, Puffs, blob, canvasTexture, faceBoard, glowSprite, lookAt, pop, smooth, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { letters } from '../engine/gfx/letters.ts';
import { rand } from '../engine/util.ts';
import { ball, cone, cyl, plate, ring, taper, turned, type V3 } from '../figures/shapes.ts';
import { Toy } from '../games/big/race-toy.ts';
import { Rng } from '../games/kit.ts';
import { FairPaint } from '../scenes/tivoli/stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE GIANT ROCKET: the last thing the KAOS package puts up. A New Year's
//  rocket like the ones from the shop, stick and fuse and all, only as tall as
//  a church and with somebody at the portholes. At the very end of the round
//  it takes off.
// ─────────────────────────────────────────────────────────────────────────────

export const ROCKET_AT = new THREE.Vector3(0, 0, -64);
/** Seconds from ignition to the bang. */
export const ROCKET_FLIGHT = 4.4;
/** Seconds it rumbles on the pad before it lifts. */
const LIFT = 1.3;
const HIGH = 30;
/** Where the nose begins. */
const NOSE = 21.2;

const TAU = Math.PI * 2;
const [S, C] = [Math.sin, Math.cos];

/** How wide it is at a height. */
const girth = (y: number): number => (y < 6 ? 3.1 - 1.15 * ((6 - y) / 5.2) ** 2.2 : y < 17 ? 3.1 : 3.1 * Math.pow(Math.max(0, 1 - ((y - 17) / 13) ** 2), 0.85));

/** The paper it's wrapped in: what it looks like, and the same thing with floodlights on it. (Up in the picture is up on the rocket, metre for metre.) */
function wrapping(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const [W, H] = [1024, 2048];
  const Y = (m: number) => H * (1 - m / HIGH);
  const draw = (lit: boolean) => canvasTexture(W, H, (g) => {
    const rng = new Rng(2027);
    const paper = g.createLinearGradient(0, Y(NOSE), 0, H);
    paper.addColorStop(0, '#4a62ee');
    paper.addColorStop(0.5, '#2c3fb4');
    paper.addColorStop(1, '#1a2270');
    g.fillStyle = paper;
    g.fillRect(0, 0, W, H);
    // a shimmer in the paper
    for (let i = 0; i < 26; i++) {
      g.fillStyle = i % 2 ? 'rgba(255,255,255,.045)' : 'rgba(8,8,50,.07)';
      g.fillRect((i / 26) * W, 0, W / 26, H);
    }
    // stars, and lines between some of them – but it's quiet behind the year
    const star = (x: number, y: number, r: number, n: number, inner: number) => {
      g.beginPath();
      for (let k = 0; k < n * 2; k++) g.lineTo(x + S((k / n) * Math.PI) * r * (k % 2 ? inner : 1), y - C((k / n) * Math.PI) * r * (k % 2 ? inner : 1));
      g.fill();
    };
    let last: [number, number] | null = null;
    for (let i = 0; i < 150; i++) {
      const [x, y] = [rng.next() * W, Y(rng.range(6.6, 19.4))];
      if (Math.abs(x - W / 2) < 118) continue;
      if (last && Math.hypot(x - last[0], y - last[1]) < 170) {
        g.strokeStyle = 'rgba(255,214,110,.4)';
        g.lineWidth = 2.5;
        g.beginPath();
        g.moveTo(...last);
        g.lineTo(x, y);
        g.stroke();
      }
      last = i % 3 ? [x, y] : null;
      g.fillStyle = i % 4 ? '#ffd766' : '#fff3c8';
      if (i % 4 === 1) star(x, y, rng.range(15, 30), 5, 0.45);
      else if (i % 4 === 2) star(x, y, rng.range(14, 26), 4, 0.26);
      else star(x, y, rng.range(4, 8), 6, 0.7);
    }
    // the nose in stripes, like a party hat (they fit where the picture meets itself)
    g.save();
    g.beginPath();
    g.rect(0, 0, W, Y(NOSE));
    g.clip();
    for (let i = -6; i < 12; i++) {
      g.fillStyle = i % 2 ? PINK : CREAM;
      g.beginPath();
      g.moveTo(0, i * 128);
      g.lineTo(W, i * 128 - 256);
      g.lineTo(W, i * 128 - 128);
      g.lineTo(0, i * 128 + 128);
      g.fill();
    }
    g.restore();
    // the skirt, with zigzag
    g.fillStyle = PINK;
    g.fillRect(0, Y(5.4), W, H);
    g.fillStyle = CREAM;
    g.beginPath();
    g.moveTo(0, Y(5.4));
    for (let k = 0; k <= 32; k++) g.lineTo((k / 32) * W, Y(k % 2 ? 4.1 : 5.4));
    g.lineTo(W, Y(5.8));
    g.lineTo(0, Y(5.8));
    g.fill();
    if (lit) {
      g.globalCompositeOperation = 'multiply';
      const up = g.createLinearGradient(0, H, 0, 0);
      up.addColorStop(0, '#ffe2c4');
      up.addColorStop(0.3, '#b0a4a8');
      up.addColorStop(0.62, '#74749a');
      up.addColorStop(0.8, '#9a94b0');
      up.addColorStop(1, '#ffffff');
      g.fillStyle = up;
      g.fillRect(0, 0, W, H);
    }
  });
  return [draw(false), draw(true)];
}

/** A head in a porthole: 0 = the captain (a mouse in a leather helmet), 1 and 2 = penguins in party hats. It looks towards +z. */
function crew(t: Toy, who: number, at: V3, turn: number, tilt: number, s: number): void {
  t.at(at, [tilt, turn, 0], s);
  // the porthole: a gilded frame with bolts in, and a light on inside
  t.add('gold', ring(1, 0.17, 40, 10), '#ffcf5a', [0, 0, 0.02]);
  for (let i = 0; i < 12; i++) t.add('gold', ball(0.075, 8, 6), '#ffe08a', [S((i / 12) * TAU), C((i / 12) * TAU), 0.18]);
  t.add('lamp', new THREE.CircleGeometry(0.94, 32), (x, y, _z, c) => void c.set('#ffb95e').multiplyScalar(0.42 - 0.18 * Math.hypot(x, y)), [0, 0, 0.03]);
  if (who === 0) {
    const fur = '#cdbfd0';
    t.add('velvet', ball(0.56, 22, 16), fur, [0, -0.14, 0.2], [0, 0, 0], [1, 0.95, 0.9]);
    t.add('velvet', ball(0.27, 16, 12), '#efe4ee', [0, -0.3, 0.66], [0, 0, 0], [1, 0.8, 1]);
    t.add('gloss', ball(0.09, 12, 9), '#ff6fa6', [0, -0.22, 0.95]);
    for (const x of [-1, 1]) {
      t.add('velvet', cyl(0.36, 0.36, 0.09, 22), fur, [x * 0.56, 0.42, 0.24], [Math.PI / 2, 0, 0]);
      t.add('velvet', cyl(0.26, 0.26, 0.1, 20), '#ff9dbd', [x * 0.56, 0.42, 0.27], [Math.PI / 2, 0, 0]);
      // goggles, pushed up on the forehead
      t.add('gold', ring(0.17, 0.05, 20, 7), '#ffcf5a', [x * 0.2, 0.24, 0.68], [-0.5, 0, 0]);
      t.add('chrome', ball(0.16, 14, 10), '#9fe4ff', [x * 0.2, 0.24, 0.65], [-0.5, 0, 0], [1, 1, 0.4]);
      t.add('gloss', ball(0.085, 12, 9), '#1b1424', [x * 0.19, -0.05, 0.72]);
      t.add('lamp', ball(0.025, 6, 5), '#ffffff', [x * 0.19 + 0.03, -0.01, 0.8]);
    }
    t.add('velvet', new THREE.SphereGeometry(0.6, 22, 10, 0, TAU, 0, 1.35), '#8a4f2c', [0, -0.08, 0.14], [-0.28, 0, 0]);
    t.add('gloss', taper([[-0.62, -0.42, 0.34], [0, -0.68, 0.62], [0.62, -0.42, 0.34]], [0.13, 0.16, 0.13], 10, 14), '#ff4d6d');
    return;
  }
  t.add('gloss', ball(0.6, 22, 16), '#1e2238', [0, -0.18, 0.16], [0, 0, 0], [1, 1, 0.92]);
  for (const x of [-1, 1]) {
    t.add('matte', ball(0.3, 16, 12), '#f6f2ea', [x * 0.2, -0.2, 0.5], [0, 0, 0], [1, 1.25, 0.8]);
    t.add('gloss', ball(0.085, 12, 9), '#120f1c', [x * 0.19, -0.05, 0.74]);
    t.add('lamp', ball(0.025, 6, 5), '#ffffff', [x * 0.19 + 0.03, -0.01, 0.82]);
  }
  t.add('gloss', cone(0.15, 0.36, 14), '#ffa42e', [0, -0.24, 0.86], [Math.PI / 2, 0, 0], [1.25, 1, 0.75]);
  const hat = who === 1 ? '#3ddcff' : '#ffd23f';
  t.add('paint', cone(0.32, 0.62, 20), hat, [0.06, 0.62, 0.22], [0.1, 0, -0.16]);
  t.add('tinsel', ball(0.1, 10, 8), '#ffffff', [0.11, 0.95, 0.25]);
  t.add('tinsel', ring(0.31, 0.05, 20, 6), '#ffffff', [0.02, 0.35, 0.2], [Math.PI / 2 + 0.1, 0.16, 0]);
}

/** Everything on the rocket itself that isn't paper. */
function fittings(): THREE.BufferGeometry {
  const t = new Toy();
  const GILT = '#ffcf5a';
  // the year, in raised gold from the top and down
  ['2', '0', '2', '7'].forEach((d, i) => {
    const [l] = letters(d, { height: 2.3, depth: 0.5, bevel: 0.07, grow: -0.05, lean: true });
    t.add('gold', l.geo.clone().scale(1.3, 1, 1), GILT, [0, 15.9 - i * 2.72, 3.02]);
    // (dark behind it: gold on blue is hard to read from far away)
    const [b] = letters(d, { height: 2.3, depth: 0.2, bevel: 0.05, grow: 0.13, lean: true });
    t.add('gloss', b.geo.clone().scale(1.3, 1, 1), '#141a55', [0, 15.9 - i * 2.72, 2.9]);
  });
  // rings: under the nose, over the skirt, round the foot
  for (const [y, r] of [[NOSE, 0.17], [NOSE - 0.55, 0.08], [5.95, 0.15], [5.5, 0.07], [1.3, 0.16]]) t.add('gold', ring(girth(y) + 0.03, r, 72, 9), GILT, [0, y, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 28; i++) t.add('lamp', ball(0.13, 9, 7), PARTY[i % PARTY.length], [S((i / 28) * TAU) * (girth(20.3) + 0.05), 20.3, C((i / 28) * TAU) * (girth(20.3) + 0.05)]);
  // a ball and a spike on the nose, with a bunch of paper strips
  t.add('gold', ball(0.42, 18, 14), GILT, [0, HIGH + 0.1, 0]);
  t.rod('gold', 0.12, 0.03, GILT, [0, HIGH + 0.4, 0], [0, HIGH + 2.1, 0], 8);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    t.add('foam', taper([[0, 0, 0], [S(a) * 0.7, 0.5, C(a) * 0.7], [S(a) * 1.35, -0.25, C(a) * 1.35], [S(a) * 1.7, -1.3, C(a) * 1.7]], [0.09, 0.11, 0.1, 0.03], 6, 10), PARTY[i % PARTY.length], [0, HIGH + 0.55, 0]);
  }
  // the crew: the captain in the nose, two in the side
  const nose = 23.5;
  const lean = Math.atan((girth(nose - 0.1) - girth(nose + 0.1)) / 0.2);
  crew(t, 0, [0, nose, girth(nose) + 0.02], 0, -lean, 1.05);
  for (const [who, a, y] of [[1, -0.86, 16.2], [2, 0.86, 12.4]] as const) crew(t, who, [S(a) * 3.13, y, C(a) * 3.13], a, 0, 0.86);
  t.at();
  for (const [a, y] of [[-0.9, 9.4], [0.9, 17.6], [2.2, 16.5], [-2.2, 12], [2.4, 9.6]]) {
    t.add('gold', ring(0.62, 0.13, 30, 8), GILT, [S(a) * 3.12, y, C(a) * 3.12], [0, a, 0]);
    t.add('lamp', new THREE.CircleGeometry(0.6, 26), (_x, y2, _z, c) => void c.set('#7fe4ff').multiplyScalar(0.42 + 0.2 * (y2 - y)), [S(a) * 3.14, y, C(a) * 3.14], [0, a, 0]);
  }
  // four fins, gilded along the edge and with lamps on it
  const edge: V3[] = [[0, 8.4, 0], [1.35, 6.6, 0], [2.75, 3.9, 0], [3.55, 1.0, 0], [3.35, -1.35, 0]];
  const curve = new THREE.CatmullRomCurve3(edge.map((p) => new THREE.Vector3(...p)));
  const line = curve.getPoints(18);
  const fin = () => plate((s) => {
    s.moveTo(-0.5, 8.4);
    for (const p of line) s.lineTo(p.x, p.y);
    s.quadraticCurveTo(2.2, 0.5, -0.5, 1.2);
    s.closePath();
  }, 0.34, 0.09);
  for (let k = 0; k < 4; k++) {
    const a = Math.PI / 4 + (k * Math.PI) / 2;
    t.at([S(a) * 2.7, 0, C(a) * 2.7], [0, a - Math.PI / 2, 0]);
    t.add('gloss', fin(), (_x, y, _z, c) => void c.set(y > 5.2 ? '#ff7aa9' : PINK));
    t.add('gold', taper(edge, [0.14, 0.17, 0.17, 0.17, 0.2], 9, 26), GILT);
    t.add('gold', ball(0.32, 14, 10), GILT, [3.35, -1.42, 0]);
    for (let i = 1; i < 9; i++) {
      const p = curve.getPoint(i / 9.5);
      t.add('lamp', ball(0.13, 9, 7), '#fff0c0', [p.x + 0.17, p.y + 0.1, 0]);
    }
    for (const z of [-0.26, 0.26]) t.add('paint', cyl(0.5, 0.5, 0.05, 24), CREAM, [1.35, 3.0, z], [Math.PI / 2, 0, 0]);
  }
  t.at();
  // what the fire comes out of
  t.add('chrome', turned([[2.35, -0.75], [2.1, -0.1], [1.7, 0.5], [1.55, 0.95]], 36), '#c9d2e6');
  t.add('matte', turned([[1.5, 0.95], [1.66, 0.5], [2.04, -0.1], [2.28, -0.74]], 36), '#2a1c1c');
  for (const [y, r] of [[-0.74, 2.33], [-0.1, 2.12], [0.45, 1.75]]) t.add('gold', ring(r, 0.09, 44, 7), GILT, [0, y, 0], [Math.PI / 2, 0, 0]);
  // the stick every proper New Year's rocket has, tied on with ribbon
  t.add('wood', cyl(0.34, 0.34, 26, 14), '#e2b979', [3.62, 9.4, -0.5]);
  for (const y of [7.1, 19.0]) {
    const r = girth(y);
    t.add('paint', ring(r + 0.18, 0.2, 60, 8), '#ff4d6d', [0.2, y, -0.03], [Math.PI / 2, 0, 0], [(r + 0.62) / (r + 0.2), 1, 1.7]);
    for (const [x, q] of [[-0.55, 0.5], [0.55, -0.5]]) t.add('paint', ring(0.42, 0.13, 22, 8), '#ff4d6d', [4.35 + x * 0.1, y + 0.1, 0.25 + x], [0.2, Math.PI / 2, q], [1.3, 0.8, 1.6]);
    t.add('paint', ball(0.26, 12, 9), '#ff6f8b', [4.4, y + 0.05, 0.25]);
  }
  return t.done();
}

/** The fuse: out from under it, across the pad, and down over the edge. */
function fuse(): THREE.BufferGeometry {
  const t = new Toy();
  t.add('knit', taper([[0.4, 1.4, 1.2], [1.6, 1.35, 3.0], [0.6, 1.36, 4.4], [2.2, 1.36, 5.3], [3.4, 1.3, 5.7], [4.3, 0.4, 6.2], [5.6, 0.16, 7.2], [5.2, 0.16, 8.4]], [0.2, 0.2, 0.2, 0.2, 0.2, 0.2, 0.19, 0.17], 9, 90), (x, y, z, c) => void c.set(S((x + z - y) * 9) > 0 ? '#ff5f7a' : '#fff3dc'));
  for (let i = 0; i < 6; i++) t.rod('knit', 0.05, 0.02, '#f0d9a4', [5.2, 0.18, 8.4], [5.2 + S(i) * 0.3, 0.18 + 0.2 * Math.abs(C(i)), 8.85 + 0.12 * C(i * 2)], 5);
  return t.done();
}

/** What it stands on: concrete with a warning round it, floodlights, a hole for the fire. */
function launchPad(): THREE.BufferGeometry {
  const t = new Toy();
  const stone = (_x: number, y: number, _z: number, c: THREE.Color) => void c.set('#a2a8bf').multiplyScalar(0.72 + 0.2 * y);
  t.add('matte', cyl(6.8, 6.2, 1.2, 64), stone, [0, 0.6, 0]);
  t.add('matte', cyl(7.9, 7.6, 0.45, 64), stone, [0, 0.22, 0]);
  t.add('matte', new THREE.TorusGeometry(7.3, 0.22, 7, 64), '#dbe6ff', [0, 0.46, 0], [Math.PI / 2, 0, 0], [1, 1, 0.6]);
  const N = 40;
  for (let i = 0; i < N; i++) t.add('paint', new THREE.RingGeometry(5.1, 6.0, 4, 1, (i / N) * TAU, TAU / N).rotateX(-Math.PI / 2), i % 2 ? '#ffd23f' : '#1d1a2a', [0, 1.215, 0]);
  t.add('metal', cyl(3.5, 3.5, 0.08, 48), '#232838', [0, 1.22, 0]);
  for (let i = -3; i <= 3; i++) t.add('metal', new THREE.BoxGeometry(2 * Math.sqrt(3.4 ** 2 - (i * 0.95) ** 2), 0.12, 0.16), '#59627c', [0, 1.28, i * 0.95]);
  t.add('metal', ring(3.5, 0.14, 48, 7), '#7d86a2', [0, 1.26, 0], [Math.PI / 2, 0, 0]);
  // steps up to it
  for (let i = 0; i < 3; i++) t.add('matte', new THREE.BoxGeometry(2.6, 0.4 * (3 - i), 0.55), stone, [-2.6, 0.2 * (3 - i), 6.1 + i * 0.5], [0, -0.38, 0]);
  // the floodlights, all looking up at it
  for (const a of [-0.75, 0.62, 1.5, -1.65, 2.6, -2.6]) {
    t.at([S(a) * 6.9, 0.45, C(a) * 6.9], [0, a + Math.PI, 0]);
    t.add('metal', new THREE.BoxGeometry(0.9, 0.12, 0.5), '#3a425c', [0, 0.06, 0]);
    for (const x of [-0.44, 0.44]) t.add('metal', new THREE.BoxGeometry(0.08, 0.85, 0.16), '#3a425c', [x, 0.45, 0]);
    t.add('metal', cyl(0.4, 0.5, 0.6, 20), '#59627c', [0, 0.85, 0.02], [0.7, 0, 0]);
    t.add('lamp', cyl(0.42, 0.42, 0.04, 20), '#fff2d0', [0, 1.09, 0.22], [0.7, 0, 0]);
  }
  return t.done();
}

/** The tower next to it: lattice, landings, a ladder, two arms with hoses, and a cabin at the top. (0,0,0) = its foot; the rocket is at +x.) */
function launchTower(): THREE.BufferGeometry {
  const t = new Toy();
  const paint = (y: number) => (y > 23.4 ? '#ff5f5f' : Math.floor(y / 3) % 2 ? '#ffb347' : '#ffc862');
  const Q = 1.35;
  for (let y = 0; y < 27; y += 3) {
    for (const [x, z] of [[-Q, -Q], [Q, -Q], [Q, Q], [-Q, Q]]) t.add('paint', new THREE.BoxGeometry(0.32, 3, 0.32), paint(y), [x, y + 1.5, z]);
    // crosses on three sides, and a landing with a rail
    for (const [x0, z0, x1, z1] of [[-Q, Q, Q, Q], [-Q, -Q, Q, -Q], [-Q, -Q, -Q, Q]]) {
      t.rod('paint', 0.08, 0.08, paint(y), [x0, y, z0], [x1, y + 3, z1], 6);
      t.rod('paint', 0.08, 0.08, paint(y), [x1, y, z1], [x0, y + 3, z0], 6);
    }
    t.add('metal', new THREE.BoxGeometry(3.4, 0.14, 3.4), '#4a5270', [0, y + 3, 0]);
    t.add('matte', new THREE.BoxGeometry(3.3, 0.07, 3.3), '#cfdcfa', [0, y + 3.1, 0]);
    for (const [x0, z0, x1, z1] of [[-1.6, 1.6, 1.6, 1.6], [-1.6, -1.6, -1.6, 1.6]]) t.rod('metal', 0.04, 0.04, '#ffe08a', [x0, y + 3.85, z0], [x1, y + 3.85, z1], 5);
    for (const [x, z] of [[-1.62, 1.62], [1.62, 1.62]]) t.add('lamp', ball(0.17, 9, 7), '#ffd890', [x, y + 3.95, z]);
  }
  for (const x of [-0.35, 0.35]) t.add('metal', new THREE.BoxGeometry(0.08, 26.5, 0.08), '#e6ebf8', [x, 13.4, Q + 0.24]);
  for (let y = 0.6; y < 26; y += 0.62) t.add('metal', new THREE.BoxGeometry(0.7, 0.06, 0.06), '#e6ebf8', [0, y, Q + 0.24]);
  // the arms that hold it, and the hoses that fill it with lemonade
  for (const [y, long, tone] of [[21.6, 4.1, '#ff7aa9'], [11.4, 3.5, '#5fd8ff']] as const) {
    for (const z of [-0.45, 0.45]) t.add('paint', new THREE.BoxGeometry(long, 0.26, 0.2), '#ffc862', [Q + long / 2, y, z]);
    for (let i = 0; i < 5; i++) t.add('paint', new THREE.BoxGeometry(0.14, 0.18, 0.9), '#ff9f43', [Q + 0.5 + (i * (long - 0.7)) / 4, y, 0]);
    t.add('rubber', cyl(0.5, 0.5, 0.3, 20), '#2a2f45', [Q + long, y, 0], [0, 0, Math.PI / 2]);
    t.add('rubber', taper([[Q, y - 1.8, 0.7], [Q + long * 0.35, y - 2.7, 0.9], [Q + long * 0.75, y - 1.6, 0.8], [Q + long + 0.1, y - 0.5, 0.35]], [0.17, 0.17, 0.17, 0.17], 9, 24), tone);
  }
  // somebody has to press the button
  t.add('paint', new THREE.BoxGeometry(2.9, 2.1, 2.9), '#ff5f5f', [0, 28.2, 0]);
  for (const a of [0, Math.PI / 2]) t.add('lamp', new THREE.BoxGeometry(2.2, 1.0, 0.05), (_x, y, _z, c) => void c.set('#ffd58a').multiplyScalar(0.45 + 0.2 * (y - 28)), [S(a) * 1.46, 28.4, C(a) * 1.46], [0, a, 0]);
  t.add('matte', new THREE.BoxGeometry(3.3, 0.24, 3.3), '#dbe6ff', [0, 29.36, 0]);
  t.rod('metal', 0.06, 0.04, '#e6ebf8', [-0.9, 29.4, -0.9], [-0.9, 32.2, -0.9], 6);
  return t.done();
}

export function giantRocket(): Effect {
  const g = new THREE.Group();
  g.position.copy(ROCKET_AT);
  faceBoard(g, ROCKET_AT);
  const pad = new THREE.Group();
  const gantry = new THREE.Group();
  const rocket = new THREE.Group();
  const flame = new THREE.Group();
  const cord = new THREE.Group();
  const paint = new FairPaint();
  const smoke = new Puffs(48, '#d6dcf2', 0.7);
  let stands: THREE.Group | null = null;
  const beacon = glowSprite('#ff3b3b', 2.4, 0.8);
  const tmp = new THREE.Vector3();
  const vel = new THREE.Vector3();
  /** -1: waiting on the pad; then seconds since ignition. */
  let flight = -1;
  let gone = false;
  let vent = 0;
  return {
    id: 'rocket',
    far: true,
    // (from inside the square: further back, the year in gold balloons hangs in front of its digits)
    look: lookAt(new THREE.Vector3(ROCKET_AT.x - 1, 14.2, ROCKET_AT.z), [15, 15.5, -20]),
    build(c) {
      paint.on.value = 1;
      // four floodlights: two from the pad, two from the roofs
      const lamp = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y).add(ROCKET_AT);
      paint.spot(0, lamp(-9, 1.5, 11), '#ffd9b0', 11).spot(1, lamp(9, 2, 10), '#ffc890', 10).spot(2, lamp(-11, 19, 13), '#dfe6ff', 20).spot(3, lamp(11, 26, 13), '#ffe6c0', 20);
      pad.add(new THREE.Mesh(launchPad(), paint.mat));
      cord.add(new THREE.Mesh(fuse(), paint.mat));
      pad.add(cord);
      // midnight blue paper with gold stars, and a striped nose
      const shape = [new THREE.Vector2(0.01, 0.82)];
      const ROWS = 56;
      for (let i = 0; i <= ROWS; i++) {
        const y = 0.8 + (HIGH - 0.8) * (1 - (1 - i / ROWS) ** 1.25);
        shape.push(new THREE.Vector2(Math.max(0.01, girth(y)), y));
      }
      const body = new THREE.LatheGeometry(shape, 72, Math.PI, TAU);
      // (a lathe counts points, not metres: then the pattern would be long at the bottom and short at the top)
      const [p, uv] = [body.attributes.position, body.attributes.uv];
      for (let i = 0; i < p.count; i++) uv.setY(i, p.getY(i) / HIGH);
      const [day, night] = wrapping();
      rocket.add(new THREE.Mesh(body, std('#ffffff', { map: day, roughness: 0.32, metalness: 0.12, envMap: c.env(), envMapIntensity: 0.75, emissive: '#ffffff', emissiveMap: night, emissiveIntensity: 0.6 })));
      rocket.add(new THREE.Mesh(fittings(), paint.mat));
      // the flame, hidden until it goes
      const fire = (r: number, h: number, color: THREE.Color) => {
        // wide at the nozzle, the tip pointing down
        const geo = new THREE.ConeGeometry(r, h, 16, 1, true).rotateX(Math.PI).translate(0, -h / 2, 0);
        return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      };
      flame.add(fire(2.0, 9, new THREE.Color(1.6, 0.55, 0.12)), fire(1.1, 6, new THREE.Color(2.2, 1.8, 0.9)), glowSprite('#ffb347', 22, 0.9));
      flame.position.y = -0.6;
      flame.visible = false;
      rocket.add(flame);
      rocket.position.y = 1.2;
      gantry.add(new THREE.Mesh(launchTower(), paint.mat));
      beacon.position.set(-0.9, 32.3, -0.9);
      gantry.add(beacon);
      gantry.position.set(-7.6, 1.2, 0);
      pad.add(gantry);
      // (everybody wants to see it go, from a sensible distance)
      stands = camp(c.env(), 9, 13, 23, 12, 0.1);
      g.add(pad, rocket, smoke.group, blob(9, 0.45), stands);
      return g;
    },
    act(what) {
      if (what === 'launch' && flight < 0 && !gone) flight = 0;
    },
    update(dt, a, c) {
      const t = c.time;
      const e = smooth(stage(a, 0, 0.8));
      pad.scale.setScalar(Math.max(0.001, pop(stage(a, 0, 0.35))));
      gantry.scale.y = Math.max(0.001, pop(stage(a, 0.15, 0.5)));
      stands?.scale.setScalar(Math.max(0.001, pop(stage(a, 0.3, 0.5))));
      beacon.material.opacity = 0.8 * (Math.sin(t * 4) > 0.6 ? 1 : 0.15) * stage(a, 0.6, 0.4);
      cord.visible = flight < LIFT && a > 0.8;
      smoke.update(dt);
      if (a <= 0) {
        // switched off: if it ever comes back, it's back on its pad
        smoke.clear();
        flight = -1;
        gone = false;
        return;
      }
      if (flight < 0) {
        // it rises up out of the launch pad, and lets off a little steam now and then
        rocket.visible = !gone;
        rocket.position.set(0, 1.2 - (1 - e) * (HIGH + 3.5), 0);
        vent -= dt;
        if (vent <= 0 && e >= 1) {
          vent = rand(0.9, 1.6);
          const s = Math.random() < 0.5 ? -1 : 1;
          smoke.emit(tmp.set(s * 3.4, 1.6, 1.5), vel.set(s * 1.6, 0.9, 0.4), 1.4, 2.2, 0.7);
        }
        return;
      }
      // LIFT-OFF: it rumbles on the pad in a cloud of smoke, then climbs faster and faster
      flight += dt;
      flame.visible = !gone;
      const fl = Math.min(1, flight / 0.6);
      flame.scale.set(fl * (1 + Math.sin(t * 50) * 0.08), fl * (1 + Math.sin(t * 37) * 0.15), fl * (1 + Math.sin(t * 50) * 0.08));
      const up = flight < LIFT ? 0 : 7 * (flight - LIFT) ** 2;
      rocket.position.set(flight < LIFT + 0.8 ? Math.sin(t * 60) * 0.08 : 0, 1.2 + up, 0);
      vent -= dt;
      if (vent <= 0 && flight < 3.2 && !gone) {
        vent = 0.05;
        const an = rand(0, TAU);
        smoke.emit(tmp.set(Math.cos(an) * 2.5, rocket.position.y + 0.5, Math.sin(an) * 2.5), vel.set(Math.cos(an) * rand(6, 11), rand(0, 1.5), Math.sin(an) * rand(6, 11)), rand(3, 5), rand(2.5, 3.5), 0.5);
      }
      if (!gone && flight >= ROCKET_FLIGHT) {
        // BOOM: one giant burst and a crown of smaller ones
        gone = true;
        rocket.visible = false;
        flame.visible = false;
        const top = rocket.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, HIGH * 0.5, 0));
        const fw = c.world.fireworks;
        // (big, but not so big that it fills the launch camera's view: it's about 150 away)
        fw.burst(top, { size: 3, shape: 'peony', colors: ['#ffd23f', '#ff4d8d', '#3ddcff'], flash: 0.3 });
        for (let i = 0; i < 6; i++) {
          const an = (i / 6) * TAU;
          fw.burst(top.clone().add(new THREE.Vector3(Math.cos(an) * 34, Math.sin(an) * 22, 0)), { size: 1.3, colors: [PARTY[i % PARTY.length], PARTY[(i + 2) % PARTY.length]], flash: 0 });
        }
      }
    },
  };
}
