import * as THREE from 'three';
import type { BigKind } from '../../content/boards.ts';
import { letters, lettering } from '../../engine/gfx/letters.ts';
import { ball, cone, cyl, pill, plate, ring, star, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import { buildModel, wheelGeometry } from '../../games/big/race-karts.ts';
import { Toy } from '../../games/big/race-toy.ts';
import { onlyLight } from '../../games/final/bulbs.ts';
import { Rng } from '../../games/kit.ts';
import { flame } from '../../games/worlds/fire.ts';
import { box, pillow } from '../../games/worlds/kit.ts';
import { puddle } from '../trailer/props.ts';
import { along, Arcs, FairPaint, type Bulb } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE FIVE ATTRACTIONS, one for each of the round's games: a front four units
//  wide with a pole on either side, a sign with the name, and on top of it
//  something that keeps doing what the game is about. The three glass boxes
//  hang in front.
//
//  Their own space: the ice is y = 0, the boxes are around z = 0, and the front
//  is +z. All that stands still in one of them is one thing to draw.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const TAU = PI * 2;
const [S, C] = [Math.sin, Math.cos];
const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Where the sign ends and whatever stands on it begins. */
export const DECK = 11.86;
const POST = { x: 2.03, z: 0.78, r: 0.16, y: 9.9 } as const;
const SIGN = { y: 10.92, z: 0.72, w: 4.2, h: 1.84 } as const;

const brick = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);
const fract = (x: number): number => x - Math.floor(x);

/** `dt`, its own time, how much somebody points at it (0–1), how far on it is (0–1), and what happens right now to celebrate (1 → 0). */
type Act = (dt: number, t: number, hot: number, on: number, party: number) => void;

class Kit {
  readonly root = new THREE.Group();
  readonly paint = new FairPaint();
  readonly bulbs: Bulb[] = [];
  readonly still = new Toy();
  readonly rng: Rng;
  constructor(seed: number) {
    this.rng = new Rng(seed);
  }
  /** Something that moves by itself. */
  mover(build: (t: Toy) => void, parent: THREE.Object3D = this.root): THREE.Mesh {
    const t = new Toy();
    build(t);
    const m = new THREE.Mesh(t.done(), this.paint.mat);
    parent.add(m);
    return m;
  }
  /** Many of the same. */
  crowd(build: (t: Toy) => void, n: number): THREE.InstancedMesh {
    const t = new Toy();
    build(t);
    const m = new THREE.InstancedMesh(t.done(), this.paint.mat, n);
    m.frustumCulled = false;
    this.root.add(m);
    return m;
  }
  /** Bulbs up both poles, and round the sign. */
  lights(edge: V3[], colors?: string[], posts = true): void {
    if (posts) for (const s of [-1, 1]) this.bulbs.push(...along([[s * POST.x, 2.75, POST.z + POST.r + 0.05], [s * POST.x, 9.75, POST.z + POST.r + 0.05]], 0.39, { colors, end: true }));
    this.bulbs.push(...along([...edge, edge[0]], 0.29, { colors }));
  }
}

const m4 = new THREE.Matrix4();
const q4 = new THREE.Quaternion();
const e4 = new THREE.Euler();
const p4 = new THREE.Vector3();
const s4 = new THREE.Vector3();
function place(m: THREE.InstancedMesh, i: number, p: V3, r: V3, s: number): void {
  m.setMatrixAt(i, m4.compose(p4.set(...p), q4.setFromEuler(e4.set(...r)), s4.setScalar(Math.max(1e-4, s))));
}

/** The name, in two lines of solid letters with a dark edge behind them. */
function words(t: Toy, lines: readonly [string, string], o: { h: readonly [number, number]; front: string | string[]; side: string; edge: string; wide?: number; y?: number; lean?: number; gap?: number }): void {
  const { h, front, side, edge, wide = 3.72, y = SIGN.y, lean = 0, gap = 0.13 } = o;
  const [sc, ec] = [new THREE.Color(side), new THREE.Color(edge)];
  let n = 0;
  const all = lines.map((text, k) => {
    const opts = { height: h[k], depth: 0.3, bevel: 0.055, gap: 0.03, lean: true };
    const list = letters(text, opts);
    const first = list[0];
    const last = list[list.length - 1];
    const w = last.x + last.w / 2 - (first.x - first.w / 2);
    return { text, opts, list, s: Math.min(1, wide / w), h: h[k] };
  });
  const high = all[0].h * all[0].s + all[1].h * all[1].s + gap;
  let top = y + high / 2;
  for (const { text, opts, list, s, h: hh } of all) {
    const base = top - hh * s;
    top = base - gap;
    for (const l of list) {
      const color = new THREE.Color(typeof front === 'string' ? front : front[n++ % front.length]).multiplyScalar(0.8);
      l.geo.computeBoundingBox();
      const z1 = (l.geo.boundingBox!.max.z - 0.02) * s;
      const pos: V3 = [l.x * s, base, SIGN.z + 0.27];
      t.add('glow', l.geo, (_x, _y, z, c) => c.copy(z - pos[2] > z1 ? color : sc), pos, [0, 0, lean], s);
    }
    t.add('matte', lettering(text, { ...opts, depth: 0.1, bevel: 0.02, grow: 0.085 }), ec, [0, base, SIGN.z + 0.19], [0, 0, lean], s);
  }
}

/** A rounded board, `r` = how round its corners are. */
const board = (w: number, h: number, r: number, d: number): THREE.BufferGeometry =>
  plate((q) => {
    const [x, y] = [w / 2, h / 2];
    q.moveTo(-x + r, -y);
    q.lineTo(x - r, -y);
    q.quadraticCurveTo(x, -y, x, -y + r);
    q.lineTo(x, y - r);
    q.quadraticCurveTo(x, y, x - r, y);
    q.lineTo(-x + r, y);
    q.quadraticCurveTo(-x, y, -x, y - r);
    q.lineTo(-x, -y + r);
    q.quadraticCurveTo(-x, -y, -x + r, -y);
  }, d, 0.05);
const edgeOf = (w: number, h: number, z = SIGN.z + 0.2, y: number = SIGN.y, cut = 0.16): V3[] => {
  const [a, b] = [w / 2, h / 2];
  return [[-a + cut, y - b, z], [a - cut, y - b, z], [a, y - b + cut, z], [a, y + b - cut, z], [a - cut, y + b, z], [-a + cut, y + b, z], [-a, y + b - cut, z], [-a, y - b + cut, z]];
};
/** A pole with something winding round it: it needs enough points for that. */
const pole = (r: number, h: number, sides = 14, rings = 60): THREE.BufferGeometry => new THREE.CylinderGeometry(r, r, h, sides, rings);
/** … and the paint for it. */
const spiral = (x0: number, a: string, b: string, turns = 0.85, wide = 0.5): Paint => {
  const [p, q] = [new THREE.Color(a), new THREE.Color(b)];
  return (x, y, z, c) => c.copy(fract(y * turns + Math.atan2(z - POST.z, x - x0) / TAU) < wide ? p : q);
};
/** Upright stripes for the wall behind the boxes. */
function stripes(t: Toy, a: string, b: string, n = 9): void {
  const w = 4.4 / n;
  const [p, q] = [a, b].map((c) => new THREE.Color(c).multiplyScalar(0.5));
  for (let i = 0; i < n; i++) t.add('matte', brick(w, 9.9, 0.2), i % 2 ? q : p, [-2.2 + (i + 0.5) * w, 4.95, -1.34]);
}

// ───────────────────────────── the treasure hunt ─────────────────────────────

function hunt(r: Kit): Act {
  const { still: t, rng } = r;
  for (let i = 0; i < 9; i++) t.add('wood', brick(0.47, 9.7 + 0.24 * S(i * 2.4), 0.18), ['#7a4a26', '#8d5a30', '#6d4122'][i % 3], [-1.96 + i * 0.49, 4.9, -1.34 + 0.03 * (i % 2)]);
  // two masts with rope round them
  for (const s of [-1, 1]) {
    t.add('wood', cyl(0.18, 0.14, POST.y + 0.3, 14), '#a06a38', [s * POST.x, (POST.y + 0.3) / 2, POST.z]);
    for (const y of [2.42, 5.1, 7.7]) for (let i = 0; i < 3; i++) t.add('knit', ring(0.18, 0.042, 14, 6), '#efd7a4', [s * POST.x, y + i * 0.078, POST.z], [PI / 2, 0, 0]);
    t.add('gold', ball(0.2, 16, 12), '#ffcf4a', [s * POST.x, POST.y + 0.34, POST.z]);
    // a lantern at the foot of each
    t.add('gold', cyl(0.12, 0.12, 0.05, 10), '#d69a2a', [s * POST.x, 2.2, POST.z + 0.36]);
    t.add('lamp', ball(0.11, 12, 9), '#ffb84a', [s * POST.x, 2.05, POST.z + 0.36], [0, 0, 0], [1, 1.25, 1]);
    t.add('gold', cyl(0.12, 0.12, 0.05, 10), '#d69a2a', [s * POST.x, 1.88, POST.z + 0.36]);
  }
  // the sign: three planks somebody has found on the beach
  for (let i = 0; i < 3; i++) t.add('wood', plate((q) => {
    const w = 2.12 - 0.07 * ((i * 7) % 3);
    q.moveTo(-w, -0.3);
    q.lineTo(-w + 0.12, 0.02);
    q.lineTo(-w - 0.02, 0.31);
    q.lineTo(w - 0.05, 0.31);
    q.lineTo(w + 0.05, 0.1);
    q.lineTo(w - 0.1, -0.08);
    q.lineTo(w, -0.3);
  }, 0.2, 0.03), ['#b87a42', '#a56a36', '#96602f'][i], [0, SIGN.y + 0.62 - i * 0.62, SIGN.z + 0.02 * (i % 2)], [0, 0, [0.012, -0.014, 0.01][i]]);
  for (const [x, y] of [[-1.86, 0.6], [1.86, 0.62], [-1.84, 0], [1.84, 0.02], [-1.86, -0.6], [1.86, -0.62]]) t.add('metal', ball(0.05, 8, 6), '#d8dbe4', [x, SIGN.y + y, SIGN.z + 0.13]);
  words(t, ['SKATTE', 'JAGT'], { h: [0.74, 0.74], front: '#ffcc33', side: '#a35c05', edge: '#2e1404' });
  r.lights(edgeOf(4.12, 1.86), ['#ffd98a', '#ffb347']);
  // at the foot: barrels, a crate, and gold that has run over
  t.add('matte', new THREE.SphereGeometry(1, 26, 8, 0, TAU, 0, PI / 2), '#e2b566', [0, 0, 0.1], [0, 0, 0], [2.2, 0.34, 1.3]);
  const barrel = (x: number, z: number, y: number, rot: V3 = [0, 0, 0]) => {
    t.at([x, y, z], rot);
    t.add('wood', turned([[0.0, 0.0], [0.36, 0.0], [0.46, 0.35], [0.47, 0.5], [0.46, 0.65], [0.36, 1.0], [0.32, 1.0], [0.32, 0.93], [0.0, 0.93]], 18), (px, _py, pz, c) => c.set(Math.floor(((Math.atan2(pz, px) + PI) / TAU) * 14) % 2 ? '#a5683a' : '#8f5830'));
    for (const y1 of [0.13, 0.34, 0.68, 0.88]) t.add('metal', ring(0.36 + 0.105 * S(y1 * PI), 0.03, 22, 6), '#6e7486', [0, y1, 0], [PI / 2, 0, 0]);
    t.at();
  };
  barrel(-1.38, 0.35, 0.22);
  barrel(-0.62, 0.0, 0.25);
  barrel(-0.98, 0.15, 1.2, [0, 0.4, 0]);
  t.add('gold', new THREE.SphereGeometry(1, 30, 12, 0, TAU, 0, PI / 2), (x, y, z, c) => c.set('#ffc93f').multiplyScalar(0.72 + 0.4 * Math.abs(S(x * 19) * C(z * 17 + y * 13))), [0.95, 0.2, 0.25], [0, 0, 0], [1.05, 1.15, 0.8]);
  for (let i = 0; i < 74; i++) {
    const [a, q] = [rng.range(0, TAU), Math.sqrt(rng.next())];
    const y = 0.2 + 1.15 * Math.sqrt(Math.max(0, 1 - q * q));
    t.add('gold', cyl(0.13, 0.13, 0.04, 10), rng.pick(['#ffd34f', '#ffbf2e', '#ffe07a', '#f2a81c']), [0.95 + C(a) * q * 1.05, y + 0.01, 0.25 + S(a) * q * 0.8], [rng.range(-0.8, 0.8) + S(a) * q, 0, rng.range(-0.8, 0.8) - C(a) * q]);
  }
  for (const [x, y, z, c, k] of [[0.7, 1.26, 0.6, '#ff2f57', 0.17], [1.3, 1.08, 0.72, '#24c8ff', 0.15], [1.0, 1.42, 0.3, '#33d17a', 0.14]] as const) t.add('gloss', new THREE.OctahedronGeometry(k, 0), c, [x, y, z], [0.4, x * 3, 0.3]);

  // on top: the chest that can't keep its mouth shut
  const D = DECK + 0.02;
  t.add('gold', new THREE.SphereGeometry(1, 26, 8, 0, TAU, 0, PI / 2), (x, _y, z, c) => c.set('#ffc93f').multiplyScalar(0.72 + 0.4 * Math.abs(S(x * 21) * C(z * 19))), [0, D - 0.08, 0.3], [0, 0, 0], [1.95, 0.32, 0.8]);
  const chest = new THREE.Group();
  chest.position.set(0, D + 0.12, 0.2);
  r.root.add(chest);
  r.mover((b) => {
    for (let i = 0; i < 4; i++) {
      for (const s of [-1, 1]) b.add('wood', brick(2.12, 0.255, 0.11), i % 2 ? '#a9622e' : '#b96f37', [0, 0.14 + i * 0.262, s * 0.58]);
      for (const s of [-1, 1]) b.add('wood', brick(0.11, 0.255, 1.16), i % 2 ? '#a9622e' : '#b96f37', [s * 1.03, 0.14 + i * 0.262, 0]);
    }
    for (const x of [-1.02, -0.5, 0.5, 1.02]) b.add('gold', box(0.17, 1.1, 0.06, 0.02, 1), '#ffc93f', [x, 0.54, 0.65]);
    for (const y of [0.05, 1.03]) {
      b.add('gold', box(2.22, 0.11, 0.07, 0.02, 1), '#ffd56a', [0, y, 0.65]);
      for (const s of [-1, 1]) b.add('gold', box(0.07, 0.11, 1.26, 0.02, 1), '#ffd56a', [s * 1.09, y, 0]);
    }
    b.add('gold', plate((q) => star(q, 0.24, 0.55, 8), 0.08, 0.03), '#ffe08a', [0, 0.78, 0.7]);
    b.add('matte', cyl(0.05, 0.05, 0.06, 12).rotateX(PI / 2), '#2a1408', [0, 0.8, 0.76]);
    b.add('lamp', new THREE.SphereGeometry(1, 20, 6, 0, TAU, 0, PI / 2), '#ffcf5a', [0, 0.82, 0], [0, 0, 0], [0.98, 0.3, 0.52]);
    for (let i = 0; i < 16; i++) b.add('gold', cyl(0.14, 0.14, 0.04, 12), i % 2 ? '#ffd34f' : '#ffe07a', [-0.85 + (i % 8) * 0.24, 1.02 + 0.14 * S((i / 15) * PI) + (i > 7 ? 0.03 : 0), i > 7 ? 0.22 : -0.14], [0.5 * S(i * 3), 0, 0.6 * C(i * 5)]);
    for (const [x, c] of [[-0.55, '#ff2f57'], [0.1, '#24c8ff'], [0.62, '#33d17a']] as const) b.add('gloss', new THREE.OctahedronGeometry(0.17, 0), c, [x, 1.22, 0.18], [0.4, x * 5, 0.3]);
  }, chest);
  const lid = r.mover((b) => {
    for (let i = 0; i < 7; i++) {
      const a = ((i + 0.5) / 7) * PI;
      b.add('wood', brick(2.12, 0.1, 0.3), i % 2 ? '#a9622e' : '#b96f37', [0, S(a) * 0.5, 0.62 + C(a) * 0.62], [PI / 2 - a * 0.94, 0, 0]);
    }
    for (const x of [-1.02, -0.5, 0.5, 1.02]) b.add('gold', new THREE.TorusGeometry(0.6, 0.05, 6, 22, PI), '#ffc93f', [x, 0.0, 0.62], [0, PI / 2, 0], [1.06, 0.92, 1.7]);
    b.add('matte', brick(2.0, 0.06, 1.1), '#7a1f36', [0, 0.05, 0.62]);
    b.add('gold', box(0.3, 0.32, 0.09, 0.03, 1), '#ffe08a', [0, 0.02, 1.28]);
  }, chest);
  lid.position.set(0, 1.1, -0.62);
  // two arms that belong to something underneath
  const arm = (s: number, h: number) => r.mover((b) => {
    const way: V3[] = [[0, -0.3, 0], [s * 0.34, 0.5 * h, 0.06], [s * 0.1, 1.15 * h, 0.12], [-s * 0.34, 1.62 * h, 0.16], [-s * 0.2, 1.98 * h, 0.18], [s * 0.12, 1.86 * h, 0.2]];
    b.add('gloss', taper(way, [0.24, 0.22, 0.17, 0.12, 0.08, 0.03], 12, 40), (_x, y, _z, c) => c.set('#8a4bff').lerp(new THREE.Color('#ff6fd8'), smoothstep(y, 0.6 * h, 2.0 * h)));
    const curve = new THREE.CatmullRomCurve3(way.map((p) => new THREE.Vector3(...p)));
    for (let i = 0; i < 9; i++) {
      const u = 0.2 + i * 0.085;
      const p = curve.getPointAt(u);
      const rr = lerp(0.2, 0.05, u);
      b.add('gloss', ball(0.075 * (1.1 - u * 0.7), 10, 7), '#ffd1f2', [p.x - s * rr * 0.35, p.y, p.z + rr * 0.95], [0, 0, 0], [1, 1, 0.6]);
    }
  });
  const arms = [arm(-1, 1), arm(1, 0.78)];
  arms[0].position.set(-1.62, DECK, 0.1);
  arms[1].position.set(1.68, DECK, 0.3);
  const coins = r.crowd((b) => {
    b.add('gold', cyl(0.13, 0.13, 0.04, 16).rotateX(PI / 2), '#ffd34f');
    b.add('gold', ring(0.115, 0.022, 16, 5), '#ffe9a0', [0, 0, 0.012]);
  }, 14);
  let open = 0.5;
  return (dt, time, hot, on, party) => {
    const want = (0.5 + 0.16 * S(time * 0.9) + 0.34 * hot + 0.3 * party) * on;
    open += (want - open) * (1 - Math.exp(-dt * 5));
    lid.rotation.x = -open * 1.62;
    chest.rotation.z = 0.02 * S(time * 6.2) * (hot + party);
    chest.position.y = D + 0.12 + 0.1 * Math.abs(S(time * 5.2)) * Math.max(hot * 0.5, party);
    arms.forEach((a, i) => a.rotation.set(0.1 * S(time * 1.1 + i), 0.35 * S(time * 0.7 + i * 2), (0.12 + 0.1 * party) * S(time * 1.45 + i * 1.9)));
    for (let i = 0; i < 14; i++) {
      const [u, k] = [fract(time * 0.36 + i * 0.317), i * 2.399];
      const a = u * 2.2;
      place(coins, i, [S(k) * (0.35 + u * 1.7), D + 1.15 + 2.3 * a * (0.72 - a * 0.42) * (0.7 + 0.3 * C(k * 3)), 0.35 + C(k) * 0.3 + u * 0.75], [time * 3 + k, time * 4.3 + k, 0], clamp(Math.min(u * 8, (1 - u) * 7), 0, 1) * on * (i < 7 || hot + party > 0.3 ? 1 : 0));
    }
    coins.instanceMatrix.needsUpdate = true;
  };
}

// ───────────────────────────── the race ─────────────────────────────

/** Black and white squares on a flat strip, `n` along and `rows` down. */
function chequers(t: Toy, x: number, y: number, z: number, w: number, h: number, n: number, rows: number, d = 0.05, colors: [string, string] = ['#17141f', '#ffffff']): void {
  for (let i = 0; i < n; i++) for (let j = 0; j < rows; j++) t.add('paint', brick(w / n, h / rows, d), colors[(i + j) % 2], [x - w / 2 + ((i + 0.5) * w) / n, y - h / 2 + ((j + 0.5) * h) / rows, z]);
}

function race(r: Kit): Act {
  const { still: t } = r;
  stripes(t, '#e8303e', '#fff4ec');
  chequers(t, 0, 9.6, -1.2, 4.4, 0.7, 12, 2);
  for (const s of [-1, 1]) {
    t.add('gloss', pole(POST.r, POST.y), spiral(s * POST.x, '#ff2f42', '#ffffff'), [s * POST.x, POST.y / 2, POST.z]);
    t.add('chrome', cyl(0.24, 0.2, 0.16, 18), '#f1f3f8', [s * POST.x, POST.y + 0.05, POST.z]);
    t.add('gloss', ball(0.2, 18, 13), '#ffd23f', [s * POST.x, POST.y + 0.27, POST.z]);
  }
  t.add('gloss', board(SIGN.w, SIGN.h, 0.42, 0.24), '#d91f33', [0, SIGN.y, SIGN.z]);
  chequers(t, 0, SIGN.y + SIGN.h / 2 - 0.13, SIGN.z + 0.16, 3.5, 0.2, 16, 1);
  chequers(t, 0, SIGN.y - SIGN.h / 2 + 0.13, SIGN.z + 0.16, 3.5, 0.2, 16, 1);
  words(t, ['RACER', 'LØBET'], { h: [0.66, 0.66], front: '#ffffff', side: '#7d0d1f', edge: '#2a0210', lean: 0, gap: 0.1, wide: 3.3 });
  r.lights(edgeOf(SIGN.w - 0.04, SIGN.h - 0.02, SIGN.z + 0.2, SIGN.y, 0.3), ['#ffffff', '#ff6a5a']);
  // at the foot: a wall of tyres
  const tyre = (x: number, y: number, z: number, c: string) => {
    t.add('rubber', ring(0.3, 0.155, 18, 8), c, [x, y, z], [PI / 2, 0, 0]);
  };
  for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) tyre(-1.76 + i * 0.88, 0.17 + j * 0.3, 0.1 + 0.05 * S(i * 3 + j), (i + (j > 2 ? 1 : 0)) % 2 ? '#ffffff' : j % 2 ? '#e8303e' : '#2a2731');
  for (let i = 0; i < 8; i++) t.add('paint', brick(0.55, 0.16, 0.42), i % 2 ? '#ffffff' : '#e8303e', [-1.93 + i * 0.55, 0.08, 1.05], [0.25, 0, 0]);
  // three lamps that count down on both sides of the wall
  for (const s of [-1, 1]) {
    t.add('gloss', box(0.34, 1.0, 0.3, 0.08, 2), '#1d1a26', [s * POST.x, 2.0, POST.z + 0.3]);
    for (const [i, c] of ['#ff3b3b', '#ffc42e', '#3bff7a'].entries()) t.add('lamp', ball(0.105, 12, 9), c, [s * POST.x, 2.3 - i * 0.3, POST.z + 0.44], [0, 0, 0], [1, 1, 0.5]);
  }
  // on top: a ramp, and somebody's supper on its way over it
  const D = DECK;
  t.add('gloss', plate((q) => {
    q.moveTo(-1.95, 0);
    q.lineTo(1.95, 0);
    q.lineTo(1.95, 0.92);
    q.quadraticCurveTo(0.4, 0.1, -1.95, 0.05);
  }, 1.5, 0.03), '#ffffff', [0, D, 0.05]);
  chequers(t, 0.95, D + 0.17, 0.84, 1.9, 0.32, 6, 2, 0.04, ['#e8303e', '#fff4ec']);
  const kart = new THREE.Group();
  r.root.add(kart);
  const model = buildModel('hotdog', 'kids');
  const body = new THREE.Group();
  body.add(new THREE.Mesh(model.body, r.paint.mat));
  const helm = new THREE.Mesh(model.helm.geo, r.paint.mat);
  helm.position.set(...model.helm.at);
  helm.rotation.x = -model.helm.tilt;
  body.add(helm);
  const movers = model.movers.map((v) => {
    const o = new THREE.Mesh(v.geo, r.paint.mat);
    o.position.set(...v.at);
    body.add(o);
    return o;
  });
  const wheels = new THREE.InstancedMesh(wheelGeometry(), r.paint.mat, 4);
  wheels.frustumCulled = false;
  for (let i = 0; i < 4; i++) wheels.setColorAt(i, new THREE.Color('#ffd23f'));
  const fire = model.exhaust.map((at) => {
    const f = flame(0.9, 1.7, { hot: '#ffe9a0', cool: '#ff5a1a', power: 1.9, calm: 0.5 });
    f.position.set(at[0], at[1] - 0.35, at[2] - 0.25);
    onlyLight(f);
    f.userData.noShadow = true;
    body.add(f);
    return f;
  });
  kart.add(body, wheels);
  const flags = [-1, 1].map((s) => {
    const f = r.mover((b) => {
      b.rod('gold', 0.04, 0.035, '#ffd56a', [0, -0.2, 0], [0, 2.35, 0], 8);
      b.add('gold', ball(0.08, 10, 8), '#ffd56a', [0, 2.4, 0]);
      for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) {
        const x = 0.13 + i * 0.21;
        b.add('foam', brick(0.212, 0.22, 0.03), (i + j) % 2 ? '#17141f' : '#ffffff', [s * x, 2.18 - j * 0.22 - 0.03 * i, 0.13 * S(i * 1.15 + 0.4)], [0, -s * 0.5 * C(i * 1.15 + 0.4), 0]);
      }
    });
    f.position.set(s * 1.72, D - 0.1, -0.75);
    return f;
  });
  let roll = 0;
  return (dt, time, hot, on, party) => {
    roll += dt * on * (5 + 9 * Math.max(hot, party));
    const jump = Math.abs(S(time * 2.1)) * (0.06 + 0.2 * hot + 0.4 * party) * on;
    kart.position.set(0.08 + 0.12 * S(time * 0.8), D + 0.42 + jump, 0.1);
    kart.rotation.set(0, PI / 2 - 0.42 + 0.1 * S(time * 0.6), 0);
    body.rotation.set(-0.3 - 0.06 * S(time * 2.1), 0, 0.03 * S(time * 5));
    wheels.rotation.copy(body.rotation);
    kart.scale.setScalar(0.86);
    let i = 0;
    for (const [z, half, rad] of model.axles) for (const s of [1, -1]) place(wheels, i++, [s * half, rad, z], [roll, 0, 0], rad);
    wheels.instanceMatrix.needsUpdate = true;
    movers.forEach((o, j) => (o.rotation.z = 0.1 * S(time * 6 + j)));
    for (const f of fire) {
      f.scale.setScalar(Math.max(0.01, on * (0.55 + 0.35 * hot + 0.4 * party)));
      f.visible = on > 0.05;
    }
    flags.forEach((f, j) => f.rotation.set(0.05 * S(time * 1.3 + j), 0.3 * S(time * 1.7 + j * 2), (j ? -1 : 1) * (0.2 + 0.09 * S(time * 2.2 + j))));
  };
}

// ───────────────────────────── the throwing ─────────────────────────────

function throws(r: Kit): Act {
  const { still: t } = r;
  stripes(t, '#20a7dc', '#f4fdff');
  for (const s of [-1, 1]) {
    t.add('gloss', pole(POST.r, POST.y), spiral(s * POST.x, '#1fb4f0', '#ffffff', 0.7), [s * POST.x, POST.y / 2, POST.z]);
    for (const y of [2.5, POST.y - 0.1]) t.add('gold', turned([[0.0, -0.1], [0.2, -0.08], [0.25, 0], [0.2, 0.08], [0, 0.1]], 18), '#ffd15a', [s * POST.x, y, POST.z]);
    t.add('gold', ball(0.21, 18, 13), '#ffd15a', [s * POST.x, POST.y + 0.2, POST.z]);
  }
  // the roof: a circus tent with a scalloped edge
  const tent: [number, number][] = [[2.32, 0], [1.72, 0.52], [1.02, 1.05], [0.46, 1.6], [0.12, 2.16], [0.0, 2.2]];
  t.add('paint', turned(tent, 48), (x, _y, z, c) => c.set(Math.floor(((Math.atan2(z + 0.35, x) + PI) / TAU) * 24) % 2 ? '#ffffff' : '#19a4e0'), [0, DECK - 0.15, -0.35]);
  for (let i = 0; i < 24; i++) {
    const a = ((i + 0.5) / 24) * TAU - PI;
    t.add('paint', cyl(0.3, 0.3, 0.05, 16).rotateX(PI / 2), i % 2 ? '#ffffff' : '#19a4e0', [C(a) * 2.31, DECK - 0.16, -0.35 + S(a) * 2.31], [0, PI / 2 - a, 0], [1, 0.8, 1]);
  }
  t.add('gloss', board(SIGN.w, SIGN.h, 0.8, 0.24), '#0f6fb8', [0, SIGN.y, SIGN.z]);
  t.add('gloss', board(SIGN.w - 0.34, SIGN.h - 0.32, 0.66, 0.1), '#0a4a8c', [0, SIGN.y, SIGN.z + 0.12]);
  words(t, ['KASTE', 'KAMPEN'], { h: [0.7, 0.7], front: '#ffffff', side: '#0a5fa8', edge: '#03173f', wide: 3.35, gap: 0.09 });
  r.lights(edgeOf(SIGN.w - 0.16, SIGN.h - 0.14, SIGN.z + 0.2, SIGN.y, 0.5), ['#ffffff', '#7fe6ff']);
  // at the foot: a counter with tins to knock over
  t.add('gloss', box(4.0, 0.14, 0.9, 0.05, 1), '#ffffff', [0, 1.2, 0.35]);
  for (let i = 0; i < 12; i++) t.add('paint', brick(0.325, 1.15, 0.08), i % 2 ? '#ffffff' : '#19a4e0', [-1.79 + i * 0.325, 0.58, 0.78]);
  for (let i = 0; i < 12; i++) t.add('paint', cyl(0.163, 0.163, 0.06, 12).rotateX(PI / 2), i % 2 ? '#ffffff' : '#19a4e0', [-1.79 + i * 0.325, 1.08, 0.84]);
  const tin = (x: number, y: number, c: string) => {
    t.add('chrome', cyl(0.15, 0.15, 0.32, 16), '#e6ebf5', [x, y, 0.35]);
    t.add('gloss', cyl(0.154, 0.154, 0.21, 16), c, [x, y, 0.35]);
  };
  for (const [x0, c0] of [[-1.1, 0], [1.1, 1]] as const) for (let row = 0; row < 3; row++) for (let i = 0; i < 3 - row; i++) tin(x0 + (i - (2 - row) / 2) * 0.33, 1.43 + row * 0.33, ['#ff4d6d', '#ffd23f', '#4ce0a0'][(row + i + c0) % 3]);
  for (const [x, y] of [[-0.2, 1.38], [0.02, 1.38], [0.22, 1.38], [-0.09, 1.55], [0.12, 1.55]]) t.add('matte', ball(0.12, 12, 9), '#ffffff', [x, y, 0.45]);
  // on top: the target, and a flag
  const flag = r.mover((b) => {
    b.rod('gold', 0.035, 0.03, '#ffd56a', [0, 0, 0], [0, 0.95, 0], 8);
    b.add('foam', plate((q) => { q.moveTo(0, 0.42); q.quadraticCurveTo(0.35, 0.52, 0.8, 0.22); q.quadraticCurveTo(0.35, 0.16, 0, 0.0); }, 0.04, 0.01), '#ff4d6d', [0.03, 0.5, 0]);
  });
  flag.position.set(0, DECK + 1.92, -0.35);
  const target = new THREE.Group();
  target.position.set(0, DECK + 0.1, 0.92);
  r.root.add(target);
  r.mover((b) => {
    b.rod('wood', 0.09, 0.09, '#c98a4a', [0, -0.35, -0.06], [0, 1.1, -0.06], 10);
    for (const [i, [q, c]] of ([[0.86, '#ffffff'], [0.68, '#ff3b4e'], [0.5, '#ffffff'], [0.32, '#ff3b4e'], [0.14, '#ffe14d']] as const).entries()) b.add(i === 4 ? 'glow' : 'gloss', cyl(q, q, 0.1, 40).rotateX(PI / 2), c, [0, 1.02, 0.02 + i * 0.022]);
    b.add('gold', ring(0.87, 0.055, 44, 8), '#ffd15a', [0, 1.02, 0.03]);
  }, target);
  const shots = [
    r.mover((b) => b.add('velvet', pillow(0.62, 0.3, 0.48, 1, 10), (x, _y, z, c) => c.set(Math.floor((x + z + 9) / 0.11) % 2 ? '#ff6fb5' : '#ffd9ec'))),
    r.mover((b) => b.add('matte', new THREE.IcosahedronGeometry(0.24, 2), '#ffffff')),
    r.mover((b) => b.add('gloss', turned([[0.0, -0.26], [0.17, -0.2], [0.24, -0.04], [0.2, 0.12], [0.06, 0.27], [0.08, 0.33], [0.0, 0.33]], 18), '#31b6ff')),
  ];
  let hit = 0;
  let last = -1;
  return (dt, time, hot, on, party) => {
    const T = hot + party > 0.3 ? 2.1 : 3.9;
    const n = Math.floor(time / T);
    const u = (time / T - n) * T;
    const fly = 0.62;
    if (u >= fly && last !== n && on > 0.5) {
      last = n;
      hit = 1;
    }
    hit = Math.max(0, hit - dt * 0.75);
    const swing = hit * hit;
    target.rotation.x = -0.95 * swing * Math.abs(C((1 - hit) * 8.5)) + 0.03 * S(time * 1.6);
    target.rotation.z = 0.04 * S(time * 1.2);
    const side = n % 2 ? 1 : -1;
    shots.forEach((o, i) => {
      const mine = i === n % 3 && on > 0.5;
      const q = u / fly;
      const down = u - fly;
      o.visible = mine && down < 0.75;
      if (!o.visible) return;
      if (q < 1) o.position.set(lerp(side * 3.4, 0, q), lerp(DECK - 2.4, DECK + 1.1, q) + 1.5 * q * (1 - q) * 4 * 0.6, lerp(5.6, 1.25, q));
      else o.position.set(side * 0.9 * down, DECK + 1.1 + 0.6 * down - 6 * down * down, 1.25 + 1.6 * down);
      o.rotation.set(time * 5, time * 3, 0);
      o.scale.setScalar(q < 1 ? 1 : clamp(1 - (down - 0.45) / 0.3, 0.01, 1));
    });
    flag.rotation.y = 0.5 * S(time * 1.5);
  };
}

// ───────────────────────────── the painting ─────────────────────────────

const TONES = ['#ff4d6d', '#ff9f1c', '#ffd23f', '#3ddc84', '#3d8bff', '#a66bff'];

function painting(r: Kit): Act {
  const { still: t, rng } = r;
  t.add('matte', brick(4.4, 9.9, 0.2), '#8f86a8', [0, 4.95, -1.34]);
  for (let i = 0; i < 16; i++) t.add('gloss', puddle(i * 1.9), TONES[(i * 5) % 6], [rng.range(-1.8, 1.8), 0.7 + (i / 16) * 9, -1.24], [PI / 2, 0, 0], [rng.range(0.35, 0.8), 0.05, rng.range(0.35, 0.8)]);
  // two pencils, sharpened
  for (const s of [-1, 1]) {
    const c = s < 0 ? '#ff4d8d' : '#35b8ff';
    const [a, b] = [new THREE.Color(c), new THREE.Color(c).multiplyScalar(0.72)];
    t.add('gloss', new THREE.CylinderGeometry(0.19, 0.19, 8.5, 6, 1).toNonIndexed(), (x, _y, z, o) => o.copy(Math.floor(((Math.atan2(z - POST.z, x - s * POST.x) + PI) / TAU) * 6 + 0.01) % 2 ? a : b), [s * POST.x, 4.85, POST.z]);
    t.add('gold', cyl(0.205, 0.205, 0.34, 18), '#ffd15a', [s * POST.x, 0.55, POST.z]);
    t.add('matte', cyl(0.19, 0.19, 0.4, 18), '#ff9fb8', [s * POST.x, 0.2, POST.z]);
    t.add('wood', cyl(0.19, 0.07, 0.62, 12), '#f0c896', [s * POST.x, 9.41, POST.z]);
    t.add('gloss', cone(0.075, 0.26, 12), c, [s * POST.x, 9.85, POST.z]);
  }
  // the sign: somebody has used all there was
  t.add('gloss', puddle(3.3, 64), '#7a3fe0', [0, SIGN.y - 0.02, SIGN.z - 0.12], [PI / 2, 0, 0], [2.02, 0.1, 0.96]);
  t.add('gloss', board(SIGN.w - 0.1, SIGN.h - 0.1, 0.3, 0.22), '#ffffff', [0, SIGN.y, SIGN.z], [0, 0, -0.012]);
  const drip = (x: number, len: number, c: string, w = 0.1) => {
    t.add('gloss', pill(w, len, 10), c, [x, SIGN.y + SIGN.h / 2 - 0.02 - len / 2, SIGN.z + 0.12], [0, 0, 0], [1, 1, 0.75]);
    t.add('gloss', ball(w * 1.25, 12, 9), c, [x, SIGN.y + SIGN.h / 2 - 0.02 - len, SIGN.z + 0.13], [0, 0, 0], [1, 1.15, 0.8]);
  };
  for (let i = 0; i < 21; i++) drip(-1.98 + i * 0.198, 0.1 + 0.42 * Math.abs(S(i * 2.7)) * (i < 3 || i > 17 ? 2.1 : 0.55), TONES[i % 6]);
  words(t, ['FARVE', 'KAMPEN'], { h: [0.7, 0.7], front: ['#ff3d66', '#ff8a10', '#e9ac00', '#17b765', '#2478ff', '#8f4bff'], side: '#3b2a63', edge: '#1f1140', wide: 3.4, gap: 0.08, y: SIGN.y - 0.1 });
  r.lights(edgeOf(SIGN.w - 0.02, SIGN.h - 0.02, SIGN.z + 0.2, SIGN.y, 0.2), TONES);
  // at the foot: tins, and what has run out of them
  const tin = (x: number, z: number, y: number, k: number, c: string, rot: V3 = [0, 0, 0]) => {
    t.at([x, y, z], rot, k);
    t.add('chrome', cyl(0.42, 0.42, 0.82, 26), '#e3e8f2', [0, 0.41, 0]);
    t.add('gloss', cyl(0.428, 0.428, 0.46, 26), c, [0, 0.42, 0]);
    t.add('chrome', ring(0.42, 0.035, 26, 6), '#f4f6fb', [0, 0.82, 0], [PI / 2, 0, 0]);
    t.add('gloss', cyl(0.4, 0.4, 0.03, 26), c, [0, 0.8, 0]);
    for (const [a, l] of [[0.3, 0.3], [0.9, 0.44], [1.5, 0.22], [2.2, 0.36]]) t.add('gloss', pill(0.055, l, 8), c, [C(a) * 0.43, 0.8 - l / 2, S(a) * 0.43]);
    t.at();
  };
  tin(-1.5, 0.2, 0.02, 1.15, '#ff4d6d');
  tin(-0.55, 0.0, 0.02, 1.05, '#ffd23f');
  tin(-1.04, 0.1, 0.98, 0.95, '#3ddc84');
  tin(0.5, 0.05, 0.02, 1.1, '#a66bff');
  tin(1.46, 0.15, 0.02, 1.2, '#3d8bff');
  tin(0.98, 0.1, 0.96, 0.95, '#ff9f1c');
  for (const [x, z, k, c] of [[-1.2, 1.1, 0.7, '#ff4d6d'], [0.1, 1.25, 0.62, '#ffd23f'], [1.35, 1.15, 0.72, '#3d8bff']] as const) t.add('gloss', puddle(x * 5), c, [x, 0.02, z], [0, 0, 0], [k, 0.08, k * 0.7]);
  // on top: a rainbow that's being painted all evening
  const [R, D] = [1.42, DECK + 0.02];
  const bow = 6;
  TONES.forEach((c, i) => t.add('gloss', new THREE.TorusGeometry(R + 0.44 - i * 0.165, 0.092, 8, 44, PI), c, [0, D, 0.05]));
  for (const s of [-1, 1]) {
    const c = s < 0 ? '#ff9f1c' : '#3d8bff';
    t.at([s * 1.45, D + 0.02, 0.62], [0, 0, 0], 0.72);
    t.add('chrome', cyl(0.42, 0.42, 0.82, 26), '#e3e8f2', [0, 0.41, 0]);
    t.add('gloss', cyl(0.43, 0.43, 0.5, 26), c, [0, 0.42, 0]);
    t.add('chrome', ring(0.42, 0.035, 26, 6), '#f4f6fb', [0, 0.82, 0], [PI / 2, 0, 0]);
    t.add('gloss', cyl(0.4, 0.4, 0.03, 26), c, [0, 0.8, 0]);
    for (const [a, l] of [[0.6, 0.34], [1.2, 0.5], [1.9, 0.28]]) t.add('gloss', pill(0.06, l, 8), c, [C(a) * 0.43, 0.8 - l / 2, S(a) * 0.43]);
    t.at();
  }
  const brush = r.mover((b) => {
    b.rod('gloss', 0.1, 0.075, '#ff4d8d', [0, 0.62, 0], [0, 2.1, 0], 14);
    b.add('gold', ball(0.1, 12, 9), '#ffd15a', [0, 2.12, 0]);
    b.add('chrome', box(0.62, 0.36, 0.2, 0.05, 2), '#eef1f8', [0, 0.5, 0]);
    for (let i = 0; i < bow; i++) b.add('gloss', pill(0.062, 0.36, 8), TONES[i], [-0.265 + i * 0.106, 0.14, 0], [0, 0, 0], [1, 1, 1.3]);
  });
  let w = 0;
  return (dt, time, hot, on, party) => {
    w += dt * on * (0.55 + 0.9 * hot + 1.4 * party);
    const a = PI / 2 + 1.12 * S(w);
    const back = -C(w) * 0.3;
    brush.position.set(C(a) * (R - 0.02), D + S(a) * (R - 0.02), 0.34);
    brush.rotation.set(0.42, 0, a - PI / 2 - PI / 2 + back * 0.6);
    void dt;
  };
}

// ───────────────────────────── the duel ─────────────────────────────

const BOLT: readonly [number, number][] = [[0.18, 1.12], [-0.56, -0.12], [-0.06, -0.12], [-0.3, -1.12], [0.6, 0.24], [0.1, 0.24], [0.5, 1.12]];

function duel(r: Kit): Act {
  const { still: t } = r;
  for (let i = 0; i < 4; i++) for (let j = 0; j < 5; j++) {
    const [x, y] = [-1.65 + i * 1.1, 1.0 + j * 1.98];
    t.add('metal', box(1.06, 1.94, 0.16, 0.05, 1), (i + j) % 2 ? '#2f3a4c' : '#28323f', [x, y, -1.34]);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) t.add('metal', ball(0.045, 6, 5), '#8d99ad', [x + a * 0.42, y + b * 0.84, -1.25]);
  }
  // the poles: insulators, one on top of the other
  const discs: [number, number][] = [[0.0001, 0.3]];
  for (let i = 0; i < 26; i++) {
    const y = 0.34 + i * 0.365;
    discs.push([0.1, y], [0.21, y + 0.07], [0.215, y + 0.13], [0.11, y + 0.25]);
  }
  discs.push([0.0001, 9.86]);
  for (const s of [-1, 1]) {
    t.add('gloss', turned(discs, 16), (_x, y, _z, c) => c.set(fract((y - 0.34) / 0.365) < 0.5 ? '#dff6ee' : '#4a5b66'), [s * POST.x, 0, POST.z]);
    t.add('metal', cyl(0.27, 0.22, 0.34, 18), '#5b6778', [s * POST.x, 0.17, POST.z]);
    t.add('chrome', ball(0.27, 22, 16), '#eef4fa', [s * POST.x, POST.y + 0.12, POST.z]);
  }
  // the sign: a plate with a warning round it
  const cut = (w: number, h: number, k: number) => (q: THREE.Shape) => {
    const [x, y] = [w / 2, h / 2];
    q.moveTo(-x + k, -y);
    for (const [a, b] of [[x - k, -y], [x, -y + k], [x, y - k], [x - k, y], [-x + k, y], [-x, y - k], [-x, -y + k]]) q.lineTo(a, b);
    q.closePath();
  };
  t.add('metal', plate(cut(SIGN.w, SIGN.h, 0.34), 0.22, 0.05), '#2b3542', [0, SIGN.y, SIGN.z]);
  for (const s of [-1, 1]) for (let i = 0; i < 15; i++) t.add('paint', plate((q) => { q.moveTo(-0.13, -0.08); q.lineTo(0.03, -0.08); q.lineTo(0.13, 0.08); q.lineTo(-0.03, 0.08); }, 0.03, 0.004), i % 2 ? '#ffd23f' : '#14161c', [-1.62 + i * 0.232, SIGN.y + s * (SIGN.h / 2 - 0.12), SIGN.z + 0.17]);
  words(t, ['LYN', 'DUELLEN'], { h: [0.72, 0.68], front: ['#fff04d', '#fff04d', '#fff04d', '#9dffcf'], side: '#0c6b46', edge: '#021a16', wide: 3.55, gap: 0.09 });
  r.lights(edgeOf(SIGN.w - 0.04, SIGN.h - 0.02, SIGN.z + 0.2, SIGN.y, 0.32), ['#d6ffe9', '#5cffb6']);
  // at the foot: the thing that makes it all
  t.add('metal', cyl(0.72, 0.72, 2.3, 30).rotateZ(PI / 2), '#3b8f74', [0, 0.92, 0.05]);
  for (let i = 0; i < 9; i++) t.add('metal', ring(0.75, 0.05, 30, 6), i % 2 ? '#2d6f5b' : '#4fb394', [-0.92 + i * 0.23, 0.92, 0.05], [0, PI / 2, 0]);
  for (const s of [-1, 1]) {
    t.add('metal', cyl(0.5, 0.42, 0.3, 24).rotateZ((-s * PI) / 2), '#5b6778', [s * 1.3, 0.92, 0.05]);
    t.add('metal', box(0.5, 0.3, 1.2, 0.05, 1), '#28323f', [s * 0.8, 0.15, 0.05]);
    t.add('gold', cyl(0.24, 0.24, 0.12, 22).rotateX(PI / 2), '#ffd15a', [s * 0.62, 1.5, 0.66], [-0.5, 0, 0]);
    t.add('glow', cyl(0.19, 0.19, 0.06, 20).rotateX(PI / 2), '#a8e8cf', [s * 0.62, 1.52, 0.72], [-0.5, 0, 0]);
    t.add('matte', brick(0.03, 0.17, 0.02), '#e5142c', [s * 0.62 + 0.04, 1.58, 0.755], [-0.5, 0, -0.6 * s]);
    t.add('rubber', taper([[s * 1.45, 0.92, 0.1], [s * 1.75, 0.6, 0.5], [s * 1.7, 0.1, 0.8], [s * 1.2, 0.07, 1.15]], [0.07, 0.07], 8, 20), '#16181f');
  }
  for (let i = 0; i < 16; i++) t.add('paint', brick(0.27, 0.14, 0.05), i % 2 ? '#ffd23f' : '#14161c', [-2.03 + i * 0.27, 0.07, 1.0]);
  // on top: two coils that glare at each other, and the bolt between them
  const D = DECK;
  for (const s of [-1, 1]) {
    t.add('metal', turned([[0.0, 0.0], [0.52, 0.0], [0.5, 0.16], [0.3, 0.26], [0.0, 0.26]], 24), '#46525f', [s * 1.5, D, 0.1]);
    t.add('metal', cyl(0.23, 0.2, 1.1, 20), '#d9783a', [s * 1.5, D + 0.8, 0.1]);
    for (let i = 0; i < 15; i++) t.add('metal', ring(0.235 - i * 0.002, 0.034, 18, 5), i % 2 ? '#ffa05c' : '#c4612a', [s * 1.5, D + 0.32 + i * 0.066, 0.1], [PI / 2, 0, 0]);
    t.add('chrome', ring(0.36, 0.15, 30, 12), '#f2f6fb', [s * 1.5, D + 1.46, 0.1], [PI / 2, 0, 0]);
    t.add('chrome', ball(0.24, 18, 12), '#f2f6fb', [s * 1.5, D + 1.5, 0.1], [0, 0, 0], [1, 0.7, 1]);
  }
  t.add('metal', cyl(0.62, 0.42, 0.24, 24), '#46525f', [0, D + 0.1, 0.1]);
  const bolt = r.mover((b) => {
    const shape = (k: number) => (q: THREE.Shape) => {
      BOLT.forEach(([x, y], i) => (i ? q.lineTo(x * k, y * k) : q.moveTo(x * k, y * k)));
      q.closePath();
    };
    b.add('glow', plate(shape(1), 0.26, 0.05), (_x, y, z, c) => (z > 0.15 ? c.set('#ffe84d').lerp(new THREE.Color('#ffb01c'), smoothstep(-y, -0.4, 1.2)) : c.set('#c06a08')));
    b.add('gold', plate(shape(1.16), 0.14, 0.05), '#ffcf4a', [-0.01, 0, -0.03]);
  });
  const tops: [V3, V3] = [[-1.5, D + 1.62, 0.1], [1.5, D + 1.62, 0.1]];
  const arcs = new Arcs([[tops[0], [-0.42, D + 1.9, 0.2]], [tops[1], [0.42, D + 1.9, 0.2]], [tops[0], [-0.45, D + 0.95, 0.2]], [tops[1], [0.5, D + 1.1, 0.2]]], '#6dffc4', 0.075, 0.17);
  r.root.add(arcs.mesh);
  return (dt, time, hot, on, party) => {
    bolt.position.set(0, D + 1.36 + 0.07 * S(time * 1.7), 0.15);
    bolt.rotation.set(0, 0.55 * S(time * (0.8 + 0.4 * hot)) + party * 6 * (1 - party), 0.05 * S(time * 1.1));
    bolt.scale.setScalar(1 + 0.12 * party + 0.05 * hot);
    arcs.update(dt, on * (0.55 + 0.45 * hot + 0.4 * party));
  };
}

const RIDES: Record<BigKind, (r: Kit) => Act> = { hunt, race, throw: throws, paint: painting, duel };
/** What the stage lights are like: from the sign downwards, and from the ice upwards. */
const LIGHTS: Record<BigKind, [string, string]> = {
  hunt: ['#fff0c9', '#ffab3d'],
  race: ['#fff3e8', '#ff8a7a'],
  throw: ['#f2fbff', '#7fd9ff'],
  paint: ['#fff8ff', '#d7b0ff'],
  duel: ['#eafff6', '#5cffb0'],
};

export class Ride {
  readonly root: THREE.Group;
  readonly bulbs: Bulb[];
  /** Switched on. It glides there. */
  on = false;
  /** 0–1: somebody is pointing at it. */
  hot = 0;
  /** How far on it is. */
  power = 0;
  private party = 0;
  private t: number;
  private readonly kit: Kit;
  private readonly act: Act;

  constructor(
    readonly kind: BigKind,
    readonly index: number,
    at: { x: number; z: number; yaw: number },
  ) {
    const k = (this.kit = new Kit(index * 71 + 13));
    this.t = index * 3.3;
    this.root = k.root;
    this.root.name = `ride ${kind}`;
    this.root.position.set(at.x, 0, at.z);
    this.root.rotation.y = at.yaw;
    this.act = RIDES[kind](k);
    const still = new THREE.Mesh(k.still.done(), k.paint.mat);
    still.name = 'still';
    this.root.add(still);
    this.root.updateMatrixWorld(true);
    this.bulbs = k.bulbs;
    const [down, up] = LIGHTS[kind];
    const w = (x: number, y: number, z: number) => this.root.localToWorld(new THREE.Vector3(x, y, z));
    k.paint.spot(0, w(0, 9.3, 4.2), down, 1.05).spot(1, w(-1.7, 0.7, 3.4), up, 0.9).spot(2, w(1.7, 0.7, 3.4), up, 0.9).spot(3, w(0.6, 13.6, 4.6), down, 1.75);
    this.update(0, 0);
  }

  /** Something good has happened here. */
  cheer(k = 1): void {
    this.party = Math.max(this.party, k);
  }

  update(dt: number, beat = 0): void {
    this.t += dt;
    this.power = clamp(this.power + (this.on ? dt / 0.9 : -dt / 0.5), 0, 1);
    this.party = Math.max(0, this.party - dt * 0.42);
    const on = smoothstep(this.power, 0, 1);
    // (not brighter than that: it's the bulbs and the numbers that shine, and round them it's night)
    this.kit.paint.on.value = on * (0.38 + 0.22 * this.hot + 0.26 * this.party + 0.04 * beat);
    this.act(dt, this.t, this.hot, on, this.party);
  }

  /** A place in it, in the world. */
  point(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateWorldMatrix(true, false);
    return this.root.localToWorld(out.set(x, y, z));
  }

  dispose(): void {
    this.kit.paint.dispose();
    this.root.removeFromParent();
  }
}
