import * as THREE from 'three';
import { camp } from './camp.ts';
import { BOARD_CAM, Blower, CREAM, FONT, GOLD, PARTY, PINK, blob, boardSky, canvasTexture, faceBoard, lookAt, merge, paints, part, pop, ribbon, smooth, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { ease, rand } from '../engine/util.ts';
import { ball, Bag, cone, cyl, plate, ring, star, taper, type V3 } from '../figures/shapes.ts';
import { Toy } from '../games/big/race-toy.ts';
import { Rng } from '../games/kit.ts';
import { STROKES } from '../games/worlds/fest.ts';
import { box as roundBox } from '../games/worlds/kit.ts';
import { FairPaint } from '../scenes/tivoli/stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Round 2's big props further out: the year in gold balloons at the top of the
//  picture, a clock tower in a square of its own, and a UFO. (The big wheel and
//  the giant rocket are in wheel.ts and rocket.ts.)
// ─────────────────────────────────────────────────────────────────────────────

export const CLOCK_AT = new THREE.Vector3(-55, 0, -85);
export const UFO_AT = boardSky(27, 13, 46);

const TAU = Math.PI * 2;

// ───────────────────────────── 2027-balloner ─────────────────────────────

/** A tube of foil along a line, with the creases such a balloon has along its seam. */
function foil(points: V3[], r: number): THREE.BufferGeometry {
  const g = taper(points, [r * 0.82, r, r, r, r * 0.82], 18, 54);
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const seam = Math.max(0, 1 - Math.abs(z) / (r * 0.8)) ** 1.5;
    const k = -Math.abs(Math.sin(x * 9 + y * 7) * Math.cos(y * 8 - x * 5)) * r * 0.2 * seam;
    p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k, (z + n.getZ(i) * k) * 0.92);
  }
  g.computeVertexNormals();
  return g;
}

/** The year in foil balloons. They're blown up side by side, and then they hang themselves up on both sides of the meter. */
export function numberBalloons(): Effect {
  const g = new THREE.Group();
  /** Where each of them ends (seen from the board camera: between the scoreboards and the meter). */
  const HOMES = [[-12.6, 17.35], [-9.75, 17.45], [9.35, 17.45], [12.1, 17.35]].map(([x, y]) => new THREE.Vector3(x, y, -9));
  const all: THREE.Group[] = [];
  const show = new THREE.Vector3();
  /** Seconds since they were all blown up. */
  let since = 0;
  let before = 0;
  /** When they were last here (they don't need to be shown off again just because they've been away for a moment). */
  let seen = -999;
  return {
    id: 'airballoon',
    look: { pos: [0, 11.6, 21.5], target: [0, 11.2, 0] },
    build(c) {
      const of = paints(c.env());
      ['2', '0', '2', '7'].forEach((d, i) => {
        const b = new Bag();
        if (d === '0') {
          const loop = new THREE.TorusGeometry(1, 0.42, 18, 60).scale(0.78, 1.36, 1);
          b.add(loop, GOLD, [0, 0, 0], [0, 0, 0], 1, 'metal');
        } else for (const line of STROKES[d]) b.add(foil(line, 0.42), GOLD, [0, 0, 0], [0, 0, 0], 1, 'metal');
        // the little flap one blows in, and a curl of ribbon
        const x = d === '7' ? -0.22 : 0;
        b.add(cone(0.13, 0.3, 10), '#e0a52c', [x, -1.98, 0], [Math.PI, 0, 0], 1, 'metal');
        const curl = Array.from({ length: 12 }, (_, k) => new THREE.Vector3(x + Math.sin(k * 1.15 + i) * (0.05 + k * 0.022), -2.1 - k * 0.17, Math.cos(k * 1.15 + i) * (0.05 + k * 0.022)));
        b.add(ribbon(curl, 0.09, 0.6, 50), PARTY[(i * 2) % PARTY.length]);
        const root = new THREE.Group();
        root.add(...b.build(of));
        g.add(root);
        all.push(root);
      });
      return g;
    },
    update(dt, a, c) {
      const t = c.time;
      if (a <= 0) since = 0;
      else if (before <= 0 && (a >= 1 || t - seen < 240)) since = 99;
      else if (a >= 1) since += dt;
      before = a;
      if (a > 0) seen = t;
      all.forEach((b, i) => {
        const k = stage(a, 0.04 + i * 0.17, 0.3);
        const full = pop(k);
        const wob = Math.sin(t * 13 + i) * 0.1 * k * (1 - k) * 4;
        b.visible = k > 0;
        // flat as a pancake first
        const thick = 0.12 + 0.88 * full;
        b.scale.set(full * (1 + wob), full * (1 - wob), thick * Math.max(0.05, full));
        const go = smooth(stage(since, 0.35 + i * 0.12, 1.7));
        show.set((i - 1.5) * 3.35, 8.6 + 2.9 * smooth(k) + Math.sin(t * 1.4 + i * 1.7) * 0.14, 3.4);
        b.position.lerpVectors(show, HOMES[i], go);
        b.position.y += Math.sin(go * Math.PI) * 1.6;
        b.position.x += Math.sin(t * 0.55 + i * 2.1) * 0.1 * go;
        b.rotation.set(Math.sin(t * 0.8 + i) * 0.06, Math.sin(t * 0.63 + i * 1.9) * 0.24, Math.sin(t * 0.5 + i * 2.6) * 0.06);
      });
    },
  };
}

// ───────────────────────────── Nytårsuret ─────────────────────────────

/** How wide and how high the four walls of the tower are; where the clock is. */
const WALL = { w: 4.8, h: 21, y: 1.1 } as const;
const CLOCK_Y = 25.3;

/**
 * One wall of the tower (all four are the same): what it looks like by day, and
 * what shines at night – the windows, and the light the lamps in the square
 * throw up along the bricks.
 */
function towerWalls(): [THREE.CanvasTexture, THREE.CanvasTexture] {
  const [W, H] = [512, 2048];
  const [ux, uy] = [W / WALL.w, H / WALL.h];
  /** Metres from the middle, and metres up from the foot of the wall. */
  const X = (x: number) => W / 2 + x * ux;
  const Y = (y: number) => H - y * uy;
  const rng = new Rng(77);
  const bricks: [number, number, number, number, number][] = [];
  const high = 0.25;
  for (let r = 0; r * high < WALL.h; r++) for (let x = -WALL.w / 2 - (r % 2 ? 0.27 : 0); x < WALL.w / 2; x += 0.54) bricks.push([x, r * high, rng.range(6, 19), rng.range(48, 64), rng.range(33, 46)]);
  /** A window with a round top, `w` wide; `y` = its sill. */
  const arch = (g: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, grow = 0) => {
    const [r, l] = [w / 2 + grow, w / 2];
    g.beginPath();
    g.moveTo(X(x - r), Y(y - grow));
    g.lineTo(X(x - r), Y(y + h - l));
    g.ellipse(X(x), Y(y + h - l), r * ux, r * uy, 0, Math.PI, TAU);
    g.lineTo(X(x + r), Y(y - grow));
    g.closePath();
  };
  type Hole = [x: number, y: number, w: number, h: number, on: boolean];
  const holes: Hole[] = [[-1.05, 6.3, 1.0, 3.0, true], [1.05, 6.3, 1.0, 3.0, true], [-1.05, 10.6, 1.0, 3.0, false], [1.05, 10.6, 1.0, 3.0, true]];
  const loft: Hole[] = [-1.45, 0, 1.45].map((x) => [x, 15.9, 1.12, 4.0, true]);
  const draw = (lit: boolean) => canvasTexture(W, H, (g) => {
    g.fillStyle = '#54342e';
    g.fillRect(0, 0, W, H);
    for (const [x, y, hue, sat, light] of bricks) {
      g.fillStyle = `hsl(${hue}, ${sat}%, ${light}%)`;
      g.fillRect(X(x) + 1.5, Y(y + high) + 1.5, 0.54 * ux - 3, high * uy - 3);
    }
    if (lit) {
      // the light from below, and a little from the dial above
      g.globalCompositeOperation = 'multiply';
      const up = g.createLinearGradient(0, H, 0, 0);
      up.addColorStop(0, '#ffb978');
      up.addColorStop(0.22, '#b8764c');
      up.addColorStop(0.6, '#5a3a34');
      up.addColorStop(0.85, '#4a322e');
      up.addColorStop(1, '#8a6a48');
      g.fillStyle = up;
      g.fillRect(0, 0, W, H);
      g.globalCompositeOperation = 'source-over';
    }
    for (const [x, y, w, h, on] of [...holes, ...loft]) {
      const bell = h > 3.5;
      arch(g, x, y, w, h, 0.17);
      g.fillStyle = lit ? 'rgb(72,62,52)' : '#efe3ca';
      g.fill();
      g.save();
      arch(g, x, y, w, h);
      g.clip();
      g.fillStyle = '#12152c';
      g.fillRect(X(x - w), Y(y + h + 0.2), w * 2 * ux, (h + 0.4) * uy);
      if (lit && on) {
        const warm = g.createRadialGradient(X(x), Y(y + h * 0.55), 4, X(x), Y(y + h * 0.5), h * uy * 0.75);
        warm.addColorStop(0, '#fff0c0');
        warm.addColorStop(0.45, '#ffc263');
        warm.addColorStop(1, '#a5521c');
        g.fillStyle = warm;
        g.fillRect(X(x - w), Y(y + h + 0.2), w * 2 * ux, (h + 0.4) * uy);
      }
      const dark = lit ? 'rgba(46,20,16,.94)' : '#0a0c1c';
      g.fillStyle = dark;
      g.strokeStyle = dark;
      if (bell) {
        // a bell in each opening (seen against the light)
        const [cx, cy] = [X(x), Y(y + 2.35)];
        g.beginPath();
        g.moveTo(cx - 34, cy + 62);
        g.quadraticCurveTo(cx - 20, cy + 44, cx - 19, cy + 4);
        g.quadraticCurveTo(cx - 14, cy - 24, cx, cy - 24);
        g.quadraticCurveTo(cx + 14, cy - 24, cx + 19, cy + 4);
        g.quadraticCurveTo(cx + 20, cy + 44, cx + 34, cy + 62);
        g.closePath();
        g.fill();
        g.beginPath();
        g.arc(cx, cy + 68, 9, 0, TAU);
        g.fill();
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(cx, cy - 24);
        g.lineTo(cx, cy - 200);
        g.stroke();
      } else {
        g.lineWidth = 7;
        g.beginPath();
        g.moveTo(X(x), Y(y));
        g.lineTo(X(x), Y(y + h));
        for (const k of [0.9, 1.75]) {
          g.moveTo(X(x - w), Y(y + k));
          g.lineTo(X(x + w), Y(y + k));
        }
        g.stroke();
      }
      g.restore();
      // snow on the sill
      g.fillStyle = lit ? 'rgb(70,72,104)' : '#eef4ff';
      g.fillRect(X(x - w / 2 - 0.24), Y(y - 0.06), (w + 0.48) * ux, 0.17 * uy);
    }
  });
  return [draw(false), draw(true)];
}

function clockFace(): THREE.CanvasTexture {
  return canvasTexture(1024, 1024, (ctx) => {
    ctx.translate(512, 512);
    const disc = (r: number, css: string | CanvasGradient) => {
      ctx.fillStyle = css;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, TAU);
      ctx.fill();
    };
    // a blue ring with the minutes in gold, and enamel inside it
    disc(512, '#ffcf4a');
    disc(496, '#17215c');
    disc(410, '#ffcf4a');
    const enamel = ctx.createRadialGradient(0, 0, 40, 0, 0, 400);
    enamel.addColorStop(0, '#fffdf4');
    enamel.addColorStop(0.75, '#fff6de');
    enamel.addColorStop(1, '#f3dfb4');
    disc(400, enamel);
    for (let i = 0; i < 60; i++) {
      const an = (i / 60) * TAU;
      const [x, y] = [Math.sin(an) * 454, -Math.cos(an) * 454];
      ctx.fillStyle = '#ffd766';
      ctx.beginPath();
      if (i % 5) ctx.arc(x, y, 7, 0, TAU);
      else for (let k = 0; k < 10; k++) {
        // a star at every hour
        const q = an + (k / 10) * TAU;
        const r = k % 2 ? 11 : 27;
        ctx.lineTo(x + Math.sin(q) * r, y - Math.cos(q) * r);
      }
      ctx.fill();
    }
    ctx.fillStyle = '#17215c';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (let i = 1; i <= 12; i++) {
      const an = (i / 12) * TAU;
      ctx.font = `700 ${i % 3 ? 92 : 124}px ${FONT}`;
      ctx.fillText(String(i), Math.sin(an) * 318, -Math.cos(an) * 318 + 6);
    }
    // a sun in the middle: it's a cheerful clock
    ctx.fillStyle = '#ffc93c';
    ctx.beginPath();
    for (let k = 0; k < 32; k++) {
      const q = (k / 32) * TAU;
      const r = k % 2 ? 112 : 168;
      ctx.lineTo(Math.sin(q) * r, -Math.cos(q) * r);
    }
    ctx.fill();
    disc(104, '#ffe08a');
  });
}

/** A hand of the clock, pointing up: a slim blade with a ring near the end. */
function hand(long: number, wide: number): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.moveTo(-wide * 0.32, -long * 0.26);
  s.quadraticCurveTo(0, -long * 0.32, wide * 0.32, -long * 0.26);
  s.lineTo(wide * 0.36, 0);
  s.lineTo(wide * 0.3, long * 0.52);
  s.quadraticCurveTo(wide * 1.25, long * 0.66, wide * 0.3, long * 0.78);
  s.lineTo(0, long);
  s.lineTo(-wide * 0.3, long * 0.78);
  s.quadraticCurveTo(-wide * 1.25, long * 0.66, -wide * 0.3, long * 0.52);
  s.lineTo(-wide * 0.36, 0);
  s.closePath();
  const eye = new THREE.Path();
  eye.absellipse(0, long * 0.655, wide * 0.38, long * 0.062, 0, TAU, true);
  s.holes.push(eye);
  return new THREE.ExtrudeGeometry(s, { depth: 0.05, bevelEnabled: true, bevelThickness: 0.02, bevelSize: 0.02, bevelSegments: 1, curveSegments: 10 }).translate(0, 0, -0.025);
}

/** Everything on the tower that's stone, brass, lamps, wood or snow. */
function towerTrim(): THREE.BufferGeometry {
  const t = new Toy();
  const STONE = (_x: number, y: number, _z: number, c: THREE.Color) => void c.set('#efe2c8').multiplyScalar(0.9 + 0.1 * Math.sin(y * 5.3));
  const SNOW = '#dbe6ff';
  const GILT = '#ffcf5a';
  const slab = (w: number, y: number, h: number) => t.add('matte', new THREE.BoxGeometry(w, h, w), STONE, [0, y, 0]);
  const snowed = (w: number, y: number) => t.add('matte', roundBox(w, 0.16, w, 0.07, 1), SNOW, [0, y, 0]);
  // steps and foot
  slab(8.2, 0.2, 0.4);
  slab(7.2, 0.6, 0.4);
  slab(5.7, 1.25, 0.95);
  snowed(5.75, 1.77);
  // courses all the way round, and blocks up the corners
  for (const y of [6.3, 10.75, 15.75]) {
    slab(5.12, y, 0.3);
    snowed(5.1, y + 0.2);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) for (let i = 0; i < 27; i++) {
    const [a, b] = i % 2 ? [0.72, 0.48] : [0.48, 0.72];
    t.add('matte', new THREE.BoxGeometry(a, 0.68, b), STONE, [x * (2.47 - a / 2), 2.2 + i * 0.735, z * (2.47 - b / 2)]);
  }
  // a balcony right under the clock, on brackets
  for (let k = 0; k < 4; k++) {
    t.at([0, 0, 0], [0, (k * Math.PI) / 2, 0]);
    for (let i = 0; i < 7; i++) t.add('matte', new THREE.BoxGeometry(0.3, 0.75, 0.75), STONE, [-2.4 + i * 0.8, 21.75, 2.75]);
    for (let i = 0; i <= 14; i++) t.rod('gold', 0.045, 0.045, GILT, [-3.3 + i * 0.471, 22.5, 3.3], [-3.3 + i * 0.471, 23.25, 3.3], 5);
    t.rod('gold', 0.075, 0.075, GILT, [-3.35, 23.28, 3.3], [3.35, 23.28, 3.3], 6);
    t.add('gold', ball(0.2, 12, 9), GILT, [3.3, 23.45, 3.3]);
    // round the dial: a frame, a moulding, and a gilded star in each corner
    t.add('gold', ring(2.4, 0.17, 64, 10), GILT, [0, CLOCK_Y, 2.86]);
    t.add('matte', ring(2.62, 0.1, 56, 8), STONE, [0, CLOCK_Y, 2.83]);
    for (const x of [-1, 1]) for (const y of [-1, 1]) t.add('gold', plate((s) => star(s, 0.3, 0.43), 0.08, 0.02), GILT, [x * 2.3, CLOCK_Y + y * 2.3, 2.82]);
    // dentils under the brim, and a lantern on every corner
    for (let i = 0; i < 11; i++) t.add('matte', new THREE.BoxGeometry(0.28, 0.3, 0.3), STONE, [-2.75 + i * 0.55, 27.93, 2.95]);
    t.rod('metal', 0.04, 0.04, '#2a3150', [2.9, 27.7, 2.9], [3.75, 27.95, 3.75], 5);
    t.add('metal', cone(0.3, 0.26, 8), '#2a3150', [3.75, 27.85, 3.75]);
    t.add('lamp', ball(0.23, 12, 9), '#ffd890', [3.75, 27.55, 3.75]);
    // icicles
    for (let i = 0; i < 9; i++) t.add('gloss', cone(0.075, 0.45 + 0.35 * Math.abs(Math.sin(i * 2.7 + k)), 6), '#cfe6ff', [-3.0 + i * 0.75, 21.95 - 0.2, 3.22], [Math.PI, 0, 0]);
  }
  t.at();
  slab(6.9, 22.3, 0.4);
  slab(5.6, CLOCK_Y, 5.6);
  slab(6.4, 28.3, 0.45);
  snowed(6.3, 28.55);
  // the door: three steps up, a lamp on each side, and a wreath of gold
  for (let i = 0; i < 3; i++) t.add('matte', new THREE.BoxGeometry(3.4 - i * 0.3, 0.32, 1.4 - i * 0.36), STONE, [0, 0.95 + i * 0.3, 2.95]);
  const gate = (w: number, h: number) => (s: THREE.Shape) => {
    s.moveTo(-w / 2, 0);
    s.lineTo(w / 2, 0);
    s.lineTo(w / 2, h - w / 2);
    s.absarc(0, h - w / 2, w / 2, 0, Math.PI);
  };
  t.add('matte', plate(gate(2.7, 4.2), 0.34, 0.05), STONE, [0, 1.7, 2.45]);
  t.add('wood', plate(gate(2.05, 3.75), 0.16, 0.03), '#23604f', [0, 1.72, 2.62]);
  for (const x of [-0.5, 0.5]) for (const y of [2.5, 3.75]) t.add('gold', new THREE.BoxGeometry(0.62, 0.86, 0.04), '#d9a93c', [x, y, 2.75]).add('wood', new THREE.BoxGeometry(0.5, 0.74, 0.06), '#2f7763', [x, y, 2.75]);
  t.rod('metal', 0.03, 0.03, '#123', [0, 1.75, 2.78], [0, 5.3, 2.78], 4);
  for (const x of [-1, 1]) {
    t.rod('metal', 0.05, 0.05, '#2a3150', [x * 1.75, 4.2, 2.5], [x * 1.75, 4.45, 3.0], 5);
    t.add('metal', cone(0.24, 0.2, 8), '#2a3150', [x * 1.75, 4.5, 3.0]);
    t.add('lamp', ball(0.2, 12, 9), '#ffd890', [x * 1.75, 4.26, 3.0]);
  }
  // flags on strings, from the balcony and out over the tents
  for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) {
    const at = (k: number): V3 => [x * (3.3 + 8.4 * k), 23.2 - 15.5 * k - 2.6 * 4 * k * (1 - k) * 0.5, z * (3.3 + 5.4 * k)];
    const N = 15;
    for (let i = 0; i < N; i++) {
      t.rod('matte', 0.025, 0.025, '#f4ead8', at(i / N), at((i + 1) / N), 4);
      const [px, py, pz] = at((i + 0.5) / N);
      const flag = plate((s) => {
        s.moveTo(-0.34, 0);
        s.lineTo(0, -0.78);
        s.lineTo(0.34, 0);
      }, 0.03, 0);
      t.add('foam', flag, PARTY[(i + (x > 0 ? 2 : 0)) % PARTY.length], [px, py, pz], [0, Math.atan2(-z * 5.4, x * 8.4), 0]);
      if (i % 2) t.add('lamp', ball(0.11, 8, 6), '#ffd890', at(i / N));
    }
  }
  return t.done();
}

/** A bicycle, about 4.6 long: its front is +x, and it stands on y = 0. */
function bicycle(b: Bag): void {
  const tube = (from: V3, to: V3, r = 0.09, color = PINK) => b.add(taper([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], to], [r, r], 8, 4), color, [0, 0, 0], [0, 0, 0], 1, 'skin');
  const back: V3 = [-1.45, 1.05, 0];
  const front: V3 = [1.5, 1.05, 0];
  const crank: V3 = [-0.2, 1.0, 0];
  const seat: V3 = [-0.62, 2.35, 0];
  const head: V3 = [1.02, 2.45, 0];
  for (const w of [back, front]) {
    b.add(ring(1, 0.1, 40, 8), '#20222e', w);
    b.add(ring(0.9, 0.035, 36, 6), '#e6ebf8', w, [0, 0, 0], 1, 'metal');
    b.add(cyl(0.09, 0.09, 0.26, 10), '#e6ebf8', w, [Math.PI / 2, 0, 0], 1, 'metal');
    for (let i = 0; i < 6; i++) b.add(cyl(0.014, 0.014, 1.8, 4), '#cfd6ea', w, [0, 0, (i / 6) * Math.PI]);
  }
  tube(back, crank);
  tube(back, seat, 0.06);
  tube(crank, seat);
  tube(crank, head);
  tube([seat[0] + 0.1, seat[1] - 0.2, 0], [head[0], head[1] - 0.12, 0]);
  tube(front, head);
  tube(head, [0.92, 2.85, 0], 0.07, '#e6ebf8');
  b.add(taper([[0.62, 2.88, -0.55], [0.95, 2.95, -0.25], [0.95, 2.95, 0.25], [0.62, 2.88, 0.55]], [0.07, 0.06, 0.07], 8, 14), '#20222e');
  tube(seat, [-0.68, 2.62, 0], 0.06, '#e6ebf8');
  b.add(ball(0.3, 16, 10), '#6a3d1e', [-0.7, 2.7, 0], [0, 0, 0], [1.25, 0.42, 0.75]);
  b.add(ring(0.24, 0.05, 20, 6), '#e6ebf8', [crank[0], crank[1], 0.1], [0, 0, 0], 1, 'metal');
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.32, 0.07, 0.2), '#20222e', [crank[0] + s * 0.32, crank[1] - s * 0.22, s * 0.2]);
  // a basket with a parcel of chips in it, and a lamp
  b.add(cyl(0.26, 0.36, 0.5, 14, true), '#c98d4e', [1.62, 2.45, 0]);
  b.add(ball(0.17, 14, 10), '#fff0b8', [1.3, 1.95, 0.02], [0, 0, 0], 1, 'glow');
}

/** What the clock says instead of the real time: minutes after midnight or noon (null = the truth). */
export const clockLies: { minutes: number | null } = { minutes: null };

export function clockTower(): Effect {
  const g = new THREE.Group();
  g.position.copy(CLOCK_AT);
  faceBoard(g, CLOCK_AT);
  const tower = new THREE.Group();
  const hands: { hour: THREE.Object3D; minute: THREE.Object3D }[] = [];
  const bike = new THREE.Group();
  const stone = new FairPaint();
  let stalls: THREE.Group | null = null;
  return {
    id: 'clock',
    far: true,
    look: lookAt(new THREE.Vector3(CLOCK_AT.x + 1, 23.5, CLOCK_AT.z), [CLOCK_AT.x + 31, 24, CLOCK_AT.z + 61]),
    build(c) {
      const [day, night] = towerWalls();
      const brick = std('#ffffff', { map: day, emissive: '#ffffff', emissiveMap: night, emissiveIntensity: 0.95, roughness: 0.9 });
      const gold = std('#ffcf4a', { metalness: 0.85, roughness: 0.3, envMap: c.env(), emissive: '#5a3a00', emissiveIntensity: 0.5 });
      const dark = std('#1d2766', { roughness: 0.35, metalness: 0.45, envMap: c.env() });
      const trim = new THREE.Mesh(towerTrim(), stone.mat);
      stone.on.value = 1;
      // floodlights in the square, and two on the roofs across it that shine on the clock
      const lamp = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y).add(CLOCK_AT);
      stone.spot(0, lamp(-7, 1.5, 9), '#ffb878', 7).spot(1, lamp(7, 1.5, 9), '#ffa968', 6).spot(2, lamp(-11, 21, 13), '#ffe2b8', 19).spot(3, lamp(12, 27, 12), '#cfdcff', 15);
      tower.add(trim, new THREE.Mesh(part(new THREE.BoxGeometry(WALL.w, WALL.h, WALL.w), [0, WALL.y + WALL.h / 2, 0]), brick));
      // instead of a roof it has a party hat on – and some joker has been up there with a bicycle
      const b = new Bag();
      const [one, two] = [new THREE.Color(PINK), new THREE.Color(CREAM)];
      b.add(cone(4.0, 9, 40), (x, y, z, out) => out.copy(Math.floor((y + Math.atan2(z, x) * 1.05) / 1.65) % 2 ? one : two), [0, 33, 0], [0, 0, 0], 1, 'skin');
      b.add(ring(3.95, 0.34, 40, 10), GOLD, [0, 28.7, 0], [Math.PI / 2, 0, 0], 1, 'metal');
      for (let i = 0; i < 14; i++) b.add(ball(rand(0.4, 0.62), 10, 8), GOLD, [rand(-0.55, 0.55), 37.4 + rand(-0.5, 0.5), rand(-0.55, 0.55)]);
      tower.add(...b.build(paints(c.env())));
      const bk = new Bag();
      bicycle(bk);
      bike.add(...bk.build(paints(c.env())));
      bike.position.set(-0.55, 33.6, 1.25);
      bike.scale.setScalar(1.45);
      tower.add(bike);
      // a lit clock face on every side, showing the real time
      const face = clockFace();
      const faceMat = std('#ffffff', { map: face, emissive: '#fff4d6', emissiveMap: face, emissiveIntensity: 0.7, roughness: 0.5 });
      const hourGeo = hand(1.22, 0.34);
      const minuteGeo = hand(1.86, 0.24);
      for (let k = 0; k < 4; k++) {
        const side = new THREE.Group();
        side.rotation.y = (k * Math.PI) / 2;
        const disc = new THREE.Mesh(new THREE.CircleGeometry(2.3, 64), faceMat);
        disc.position.set(0, CLOCK_Y, 2.82);
        const hour = new THREE.Mesh(hourGeo, dark);
        hour.position.set(0, CLOCK_Y, 2.9);
        const minute = new THREE.Mesh(minuteGeo, dark);
        minute.position.set(0, CLOCK_Y, 2.99);
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.13, 0.18, 0.22, 16).rotateX(Math.PI / 2), gold);
        pin.position.set(0, CLOCK_Y, 2.97);
        side.add(disc, hour, minute, pin);
        hands.push({ hour, minute });
        tower.add(side);
      }
      stalls = camp(c.env(), 7, 9.5, 17, 6, 0);
      g.add(tower, stalls, blob(6, 0.4));
      return g;
    },
    update(_dt, a, c) {
      // it comes up out of the ground, and the hands spin round to the right time
      const e = smooth(stage(a, 0, 0.62));
      tower.position.set(e < 1 ? Math.sin(c.time * 9) * 0.07 : 0, -44 * (1 - e), 0);
      stalls?.scale.set(1, Math.max(0.001, pop(stage(a, 0.55, 0.35))), 1);
      // the bicycle arrives by air, and never quite stops rocking
      const land = stage(a, 0.6, 0.28);
      bike.visible = land > 0;
      bike.position.y = 33.6 + (1 - ease.outBounce(land)) * 14;
      bike.rotation.set(-0.1, 0.12, -0.13 + Math.sin(c.time * 1.1) * 0.05 + (1 - land) * 0.5);
      const now = new Date();
      const all = clockLies.minutes ?? now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
      const min = all % 60;
      const hr = (all / 60) % 12;
      const whirl = (1 - smooth(stage(a, 0.4, 0.6))) * 6 * Math.PI;
      for (const h of hands) {
        h.hour.rotation.z = -(hr / 12) * TAU - whirl * 0.25;
        h.minute.rotation.z = -(min / 60) * TAU - whirl;
      }
    },
  };
}

// ───────────────────────────── UFO ─────────────────────────────

export function ufo(): Effect {
  const g = new THREE.Group();
  const saucer = new THREE.Group();
  const cockpit = new THREE.Group();
  const alienArm = new THREE.Group();
  const blower = new Blower(1.7, 0.2, ['#3ddcff', CREAM]);
  let toot = 3;
  let lights: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  const NL = 14;
  const col = new THREE.Color();
  const palette = PARTY.map((p) => new THREE.Color(p));
  const far = new THREE.Vector3(320, 140, -620);
  const spot = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  /** It hops between a few spots in the sky, like UFOs do. */
  const SPOTS = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(-2, 0.7, -1.5), new THREE.Vector3(1.5, -0.4, 1), new THREE.Vector3(-0.8, 1.1, 1.5)];
  let hop = 6;
  let si = 0;
  let hopT = 1;
  return {
    id: 'ufo',
    look: lookAt(UFO_AT, [UFO_AT.x - 9, UFO_AT.y - 2, UFO_AT.z + 20]),
    build(c) {
      const metal = std('#c9d2e6', { metalness: 0.85, roughness: 0.22, envMap: c.env(), envMapIntensity: 1.3, emissive: '#1a2238', emissiveIntensity: 0.5 });
      const v2 = (r: number, y: number) => new THREE.Vector2(r, y);
      const disc = new THREE.Mesh(new THREE.LatheGeometry([v2(0, -0.55), v2(1.2, -0.5), v2(2.6, -0.25), v2(3.4, 0), v2(2.6, 0.32), v2(1.4, 0.5), v2(0, 0.55)], 48), metal);
      const under = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 1.3) }));
      under.rotation.x = Math.PI / 2;
      under.position.y = -0.55;
      lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), NL);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < NL; i++) {
        const an = (i / NL) * TAU;
        lights.setMatrixAt(i, m4.makeTranslation(Math.cos(an) * 3.2, 0.05, Math.sin(an) * 3.2));
      }
      saucer.add(disc, under, lights);
      // a little green pilot under a glass dome, waving
      const green = std('#7be36f', { roughness: 0.5, emissive: '#1d5a18', emissiveIntensity: 0.6 });
      const eye = std('#101018', { roughness: 0.15 });
      const orb = new THREE.SphereGeometry(1, 20, 14);
      cockpit.add(
        new THREE.Mesh(merge([part(orb, [0, 0.95, 0], [0.48, 0.55, 0.46]), part(orb, [0, 0.35, 0], [0.32, 0.4, 0.3])]), green),
        new THREE.Mesh(merge([part(orb, [-0.19, 1.02, 0.36], [0.14, 0.2, 0.08], [0, 0, 0.35]), part(orb, [0.19, 1.02, 0.36], [0.14, 0.2, 0.08], [0, 0, -0.35])]), eye),
        new THREE.Mesh(merge([
          part(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 5), [-0.2, 1.65, 0], 1, [0, 0, 0.3]),
          part(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 5), [0.2, 1.65, 0], 1, [0, 0, -0.3]),
          part(orb, [-0.28, 1.9, 0], 0.08),
          part(orb, [0.28, 1.9, 0], 0.08),
        ]), green),
      );
      alienArm.add(new THREE.Mesh(merge([part(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), [0, 0.25, 0]), part(orb, [0, 0.52, 0], 0.1)]), green));
      alienArm.position.set(0.3, 0.55, 0.1);
      cockpit.add(alienArm);
      // a party hat and safety goggles: it's New Year's Eve on Mars as well
      const dress = new Bag();
      const [one, two] = [new THREE.Color(PINK), new THREE.Color(GOLD)];
      dress.add(cone(0.24, 0.62, 20), (x, y, _z, out) => out.copy(Math.floor((y + x * 0.7) / 0.13) % 2 ? one : two), [0.02, 1.76, -0.04], [0, 0, -0.1], 1, 'skin');
      dress.add(ball(0.09, 10, 8), CREAM, [0.05, 2.09, -0.04]);
      for (const x of [-1, 1]) dress.add(ring(0.2, 0.045, 22, 8), '#ff9f1c', [x * 0.2, 1.03, 0.42], [0, x * 0.3, 0], 1, 'skin');
      dress.add(ring(0.47, 0.035, 30, 6), '#ff9f1c', [0, 1.05, 0], [Math.PI / 2, 0, 0], [1, 0.96, 1]);
      cockpit.add(...dress.build(paints(c.env())));
      blower.mesh.position.set(0, 0.72, 0.44);
      cockpit.add(blower.mesh);
      // paper garlands under the edge
      const paper = new Bag();
      for (let i = 0; i < 9; i++) {
        const [p, q] = [(i / 9) * TAU, ((i + 1) / 9) * TAU];
        const mid = (p + q) / 2;
        const down = new THREE.Vector3(Math.cos(mid) * 2.75, -1.0, Math.sin(mid) * 2.75);
        paper.add(ribbon([new THREE.Vector3(Math.cos(p) * 2.95, -0.2, Math.sin(p) * 2.95), down, new THREE.Vector3(Math.cos(q) * 2.95, -0.2, Math.sin(q) * 2.95)], 0.2, 0, 14), PARTY[i % PARTY.length]);
        const tail = Array.from({ length: 6 }, (_, k) => new THREE.Vector3(Math.cos(p) * 2.95 + Math.sin(k * 1.6) * 0.1, -0.25 - k * 0.3, Math.sin(p) * 2.95 + Math.cos(k * 1.6) * 0.1));
        paper.add(ribbon(tail, 0.13, 0.5, 18), PARTY[(i + 2) % PARTY.length]);
      }
      saucer.add(...paper.build(paints(c.env())));
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.35, 32, 16, 0, TAU, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: '#a8ecff', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.1, envMap: c.env(), emissive: '#1d6f8a', emissiveIntensity: 0.4, depthWrite: false }),
      );
      dome.position.y = 0.4;
      dome.renderOrder = 2;
      cockpit.add(dome);
      g.add(saucer, cockpit);
      return g;
    },
    update(dt, a, c) {
      const t = c.time;
      // hop to the next spot now and then
      hop -= dt;
      if (hop <= 0 && a >= 1) {
        hop = rand(7, 11);
        from.copy(SPOTS[si]);
        si = (si + 1) % SPOTS.length;
        to.copy(SPOTS[si]);
        hopT = 0;
      }
      hopT = Math.min(1, hopT + dt / 0.7);
      spot.lerpVectors(from, to, smooth(hopT));
      spot.add(UFO_AT);
      spot.x += Math.sin(t * 0.6) * 0.6;
      spot.y += Math.sin(t * 1.1) * 0.35;
      // it zooms in from far away, in a curve
      const e = smooth(stage(a, 0, 1));
      g.position.lerpVectors(far, spot, e);
      g.position.y += Math.sin(e * Math.PI) * 25;
      g.visible = a > 0.001;
      saucer.rotation.y += dt * (1.2 + (1 - e) * 6);
      const lean = (1 - e) * 0.5 + (hopT < 1 ? Math.sin(hopT * Math.PI) * 0.25 : 0);
      g.rotation.set(Math.cos(t * 0.7) * 0.06, 0, Math.sin(t * 0.9) * 0.08 - lean);
      // the pilot looks at the board camera and waves
      cockpit.rotation.y = Math.atan2(BOARD_CAM.x - g.position.x, BOARD_CAM.z - g.position.z);
      alienArm.rotation.z = -0.5 - Math.max(0, Math.sin(t * 0.8)) * (0.6 + 0.4 * Math.sin(t * 7));
      // toot!
      toot = toot <= 0 ? rand(4, 7) : toot - dt;
      blower.set(smooth(Math.max(0, 1 - Math.abs(toot - 0.8) / 0.8)));
      if (lights) {
        // one bright light strolling round the rim
        const lead = (t * 3) % NL;
        for (let i = 0; i < NL; i++) {
          const d = Math.abs(i - lead);
          const head = Math.max(0, 1 - Math.min(d, NL - d) / 2);
          lights.setColorAt(i, col.copy(palette[i % palette.length]).multiplyScalar(0.55 + 0.9 * head));
        }
        lights.instanceColor!.needsUpdate = true;
      }
    },
  };
}
