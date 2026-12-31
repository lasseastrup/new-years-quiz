import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { ball, cone, cyl, pill, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, pillow } from '../worlds/kit.ts';
import { flag, sheet } from '../worlds/slik-stuff.ts';
import { Rng } from '../kit.ts';
import { Toy } from './race-toy.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The four vehicles, made of what one finds in a house on New Year's Eve: the
//  bathtub (somebody was still in it), grandma's armchair with the floor lamp,
//  the clog that hung over the door, and a hot dog with everything on it.
//
//  Every one is about 3.4 long and 2.2 wide, faces +z and stands on y = 0. The
//  things that wobble – duck, lamp, flags – are pieces of their own.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;
const [S, K] = [Math.sin, Math.cos];

export type Make = 'badekar' | 'laenestol' | 'traesko' | 'hotdog';
export const MAKES: readonly Make[] = ['badekar', 'laenestol', 'traesko', 'hotdog'];

export interface Mover {
  geo: THREE.BufferGeometry;
  at: V3;
  /** How stiffly it stands, how fast it calms down, how much it takes of the vehicle's jolts. */
  stiff: number;
  calm: number;
  give: number;
}

export interface Model {
  body: THREE.BufferGeometry;
  movers: Mover[];
  /** Where the driver sits (hips), and whether one can see the legs. */
  seat: V3;
  legs: boolean;
  /** The top of whatever is behind the driver, from the seat and out: [z, y]. A cape has to go over it. */
  back: [number, number][];
  /** What one steers with, where it sits, and how much it leans towards the driver. */
  helm: { geo: THREE.BufferGeometry; at: V3; tilt: number };
  exhaust: V3[];
  /** Front axle, back axle: z, half the track, radius. */
  axles: [[number, number, number], [number, number, number]];
  /** Where the string of lights is tied: behind, and in front. */
  tail: V3;
  nose: V3;
  /** How high up another vehicle would stand on it. */
  high: number;
}

interface Tones {
  main: THREE.Color;
  dark: THREE.Color;
  light: THREE.Color;
}
const tones = (team: TeamId): Tones => {
  const main = new THREE.Color(CONFIG.teams[team].color);
  return { main, dark: main.clone().multiplyScalar(0.42), light: main.clone().lerp(new THREE.Color('#ffffff'), 0.62) };
};
/** A plain box: a rounded one costs nine times as much, and nobody can tell on something this small. */
const brick = (w: number, h: number, d: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d);
const WHITE = '#fbf7f0';
const CREAM = '#fff0d6';

/** Axles, a frame and a bumper: all four stand on the same kind of trolley. */
function trolley(t: Toy, axles: Model['axles'], o: { bumper?: number; long?: number } = {}): void {
  for (const [z, x, r] of axles) {
    t.rod('metal', 0.07, 0.07, '#8b909c', [-x, r, z], [x, r, z], 8);
    for (const s of [-1, 1]) t.rod('metal', 0.05, 0.05, '#5d626e', [s * x * 0.62, r, z], [s * x * 0.55, r + 0.32, z * 0.86], 7);
  }
  for (const s of [-1, 1]) t.rod('metal', 0.06, 0.06, '#5d626e', [s * 0.46, axles[1][2], axles[1][0]], [s * 0.46, axles[0][2], axles[0][0]], 7);
  if (o.bumper) {
    const z = o.bumper;
    t.add('chrome', taper([[-0.92, 0.5, z - 0.32], [-0.6, 0.47, z - 0.04], [0, 0.46, z], [0.6, 0.47, z - 0.04], [0.92, 0.5, z - 0.32]], [0.075, 0.095, 0.075], 8, 16), '#e8ecf4');
    for (const s of [-1, 1]) t.rod('metal', 0.045, 0.045, '#5d626e', [s * 0.4, 0.47, z - 0.05], [s * 0.4, 0.5, z - 0.5], 6);
  }
}

/** The team's badge: a white disc with a star (children) or a heart (parents). Faces +z. */
function badge(t: Toy, team: TeamId, tone: Tones, pos: V3, rot: V3, size = 0.3): void {
  t.add('gloss', cyl(size, size * 0.94, 0.07, 22).rotateX(Math.PI / 2), WHITE, pos, rot);
  const e = new THREE.Euler(...rot);
  const out = new THREE.Vector3(0, 0, 0.045).applyEuler(e);
  const shape = (q: THREE.Shape) => {
    if (team === 'kids') return star(q, size * 0.72, 0.5);
    const k = size * 0.052;
    q.moveTo(0, -11 * k);
    q.bezierCurveTo(-16 * k, 0, -11 * k, 12 * k, 0, 5 * k);
    q.bezierCurveTo(11 * k, 12 * k, 16 * k, 0, 0, -11 * k);
  };
  t.add('gloss', plate(shape, 0.03, 0.012), tone.main, [pos[0] + out.x, pos[1] + out.y, pos[2] + out.z], rot);
}

/** A tube that follows a closed line. */
function loop(at: (u: number, out: THREE.Vector3) => void, r: number, nu = 48, nv = 8): THREE.BufferGeometry {
  const [p, a, b, d, n, m] = [0, 0, 0, 0, 0, 0].map(() => new THREE.Vector3());
  const up = new THREE.Vector3(0, 1, 0);
  return sheet(nu, nv, (u, v, o) => {
    at(u, p);
    at((u + 0.004) % 1, a);
    at((u + 0.996) % 1, b);
    d.subVectors(a, b).normalize();
    n.crossVectors(up, d).normalize();
    m.crossVectors(d, n);
    o.copy(p).addScaledVector(n, K(v * TAU) * r).addScaledVector(m, S(v * TAU) * r);
  }, { wrap: true, flip: true });
}

/** A steering wheel lying in its own plane (x, y). */
function wheelOf(kind: 'chrome' | 'gold' | 'wood' | 'bread', color: string, hub: THREE.ColorRepresentation, r = 0.29): THREE.BufferGeometry {
  const t = new Toy();
  t.add(kind, ring(r, 0.045, 26, 8), color);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 2;
    t.rod(kind, 0.026, 0.026, color, [0, 0, 0], [K(a) * r, S(a) * r, 0], 6);
  }
  t.add('gloss', ball(0.08, 12, 9), hub, [0, 0, 0.02], [0, 0, 0], [1, 1, 0.6]);
  return t.done();
}

// ───────────────────────────── the bathtub ─────────────────────────────

function badekar(team: TeamId): Model {
  const c = tones(team);
  const t = new Toy();
  const rng = new Rng(7);
  const axles: Model['axles'] = [[1.02, 1.0, 0.43], [-0.98, 1.04, 0.5]];
  trolley(t, axles, { bumper: 1.86 });
  const [W, L] = [0.94, 1.52];
  const pw = (v: number, e: number) => Math.sign(v) * Math.pow(Math.abs(v), e);
  /** The outline from above, and how high the rim stands there: a slipper bath, high where one leans back. */
  const plan = (u: number): [number, number] => {
    const a = u * TAU;
    return [pw(K(a), 0.82) * W, pw(S(a), 0.82) * L];
  };
  const rim = (z: number) => 1.24 + 0.4 * smoothstep(-z, 0.2, 1.5) + 0.06 * smoothstep(z, 0.8, 1.5);
  const wall = (k: number, low: number) => (u: number, v: number, o: THREE.Vector3) => {
    const [x, z] = plan(u);
    const th = v * Math.PI * 0.5;
    const f = Math.pow(Math.max(0, K(th)), 0.42) * k;
    o.set(x * f, lerp(rim(z), low, Math.pow(S(th), 1.15)), z * f);
  };
  // enamel outside, with a white belt and a row of dots
  const deep = c.main.clone().multiplyScalar(0.78);
  t.add('gloss', sheet(56, 14, wall(1, 0.36), { wrap: true }), (_x, y, _z, o) => void (y > 0.86 && y < 0.96 ? o.set(WHITE) : o.copy(deep).lerp(c.main, smoothstep(y, 0.35, 1.1))));
  t.add('gloss', sheet(40, 5, (u, v, o) => wall(0.93, 0.5)(u, v * 0.55, o), { wrap: true, flip: true }), WHITE);
  t.add('gloss', loop((u, o) => {
    const [x, z] = plan(u);
    o.set(x, rim(z) + 0.01, z);
  }, 0.085, 60, 9), WHITE);
  // claws of gold that hold the axles
  for (const [z, x] of [[1.02, 0.72], [-0.98, 0.78]])
    for (const s of [-1, 1]) {
      t.add('gold', taper([[s * (x - 0.16), 0.86, z * 0.86], [s * (x + 0.05), 0.72, z * 0.95], [s * (x + 0.02), 0.5, z]], [0.17, 0.13, 0.1], 10, 9), '#ffc63d');
      for (const q of [-1, 0, 1]) t.add('gold', ball(0.07, 8, 6), '#ffc63d', [s * (x + 0.06), 0.42, z + q * 0.1], [0, 0, 0], [1, 1.1, 1.2]);
    }
  // ── foam, piled up round the one who sits there ──
  const foam = (x: number, y: number, z: number, r: number) => {
    const g = ball(r, 12, 9);
    t.add('foam', g, (_x, q, _z, o) => void o.set('#cfe4f4').lerp(new THREE.Color('#ffffff'), smoothstep(q, y - r * 0.5, y + r * 0.6)), [x, y, z], [0, rng.next() * 6, 0], [1, 0.82, 1]);
  };
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const q = Math.sqrt((i + 0.5) / 26) * 0.9;
    const [x, z] = [K(a) * q * W * 0.92, S(a) * q * L * 0.92];
    if (Math.hypot(x, z + 0.35) < 0.3) continue;
    foam(x, rim(z) - 0.1 + rng.range(-0.05, 0.1), z, rng.range(0.2, 0.33));
  }
  // it has run over the side here and there
  for (const [x, z, r] of [[0.95, 0.5, 0.2], [1.0, 0.28, 0.15], [0.98, 0.62, 0.13], [-0.96, -0.3, 0.19], [-1.0, -0.1, 0.14], [0.35, -1.52, 0.2], [0.12, -1.56, 0.15], [0.5, -1.5, 0.13]]) foam(x, rim(z) - 0.02 - (0.2 - r) * 0.8, z, r);
  t.rod('chrome', 0.045, 0.04, '#eef2f8', [0, 1.15, 0.62], [0, 1.5, 0.16], 8);
  // ── the tap in front: a column, a spout, and hot and cold ──
  t.rod('chrome', 0.1, 0.075, '#eef2f8', [0, 1.2, 1.46], [0, 1.78, 1.46], 12);
  t.add('chrome', taper([[0, 1.74, 1.46], [0, 1.94, 1.36], [0, 1.9, 1.14], [0, 1.74, 1.08]], [0.07, 0.065, 0.075], 10, 14), '#eef2f8');
  t.rod('chrome', 0.05, 0.05, '#eef2f8', [-0.36, 1.58, 1.46], [0.36, 1.58, 1.46], 9);
  for (const [s, k] of [[-1, '#3f8dff'], [1, '#ff4b45']] as const) {
    for (let i = 0; i < 2; i++) t.add('chrome', pill(0.032, 0.2, 7), '#eef2f8', [s * 0.42, 1.58, 1.46], [i * (Math.PI / 2), 0, 0]);
    t.add('gloss', ball(0.062, 10, 8), k, [s * 0.46, 1.58, 1.46], [0, 0, 0], [0.7, 1, 1]);
  }
  // ── two shower pipes for exhausts ──
  const exhaust: V3[] = [];
  for (const s of [-1, 1]) {
    t.add('chrome', taper([[s * 0.5, 0.6, -1.32], [s * 0.62, 0.75, -1.66], [s * 0.64, 1.3, -1.74], [s * 0.64, 1.72, -1.72], [s * 0.64, 1.9, -1.86], [s * 0.64, 1.86, -2.0]], [0.075, 0.07, 0.06], 9, 22), '#eef2f8');
    t.add('chrome', turned([[0, 0], [0.09, 0], [0.13, 0.09], [0.25, 0.17], [0.26, 0.23], [0, 0.23]], 18), '#eef2f8', [s * 0.64, 1.9, -1.93], [Math.PI * 0.5 + 0.62 + Math.PI, 0, 0]);
    t.add('matte', cyl(0.2, 0.2, 0.02, 14), '#3c4454', [s * 0.64, 1.71, -2.07], [0.62 + Math.PI * 0.5, 0, 0]);
    exhaust.push([s * 0.64, 1.7, -2.08]);
  }
  badge(t, team, c, [0, 0.98, -1.49], [0, Math.PI, 0], 0.32);
  // ── a towel over the side, and a brush for the back ──
  const [tw, tc] = [new THREE.Color(WHITE), c.light];
  for (const flip of [false, true])
    t.add('velvet', sheet(8, 12, (u, v, o) => {
      const z = lerp(-0.75, -0.02, u);
      const y = 1.42 - Math.max(0, v - 0.18) * 1.05;
      o.set(v < 0.18 ? 0.84 + v * 0.95 : 1.04 + 0.025 * S(u * 9 + v * 4), v < 0.18 ? 1.4 + S(v * 17) * 0.02 : y, z);
    }, { flip }), (_x, y, _z, o) => void o.copy(Math.floor(y * 13) % 3 === 0 ? c.main : Math.floor(y * 13) % 3 === 1 ? tw : tc));
  t.rod('wood', 0.035, 0.03, '#c98d4e', [-1.04, 0.98, 0.95], [-1.04, 1.08, -0.05], 7);
  t.add('wood', box(0.1, 0.17, 0.42, 0.045, 2), '#c98d4e', [-1.04, 0.96, 1.08], [0.1, 0, 0]);
  t.add('matte', box(0.09, 0.14, 0.38, 0.02, 1), CREAM, [-1.12, 0.96, 1.08], [0.1, 0, 0]);
  const body = t.done();
  // ── the duck, who is the real captain ──
  t.add('gloss', ball(0.24, 18, 13), '#ffd21f', [0, 0.16, -0.02], [0, 0, 0], [0.92, 0.78, 1.12]);
  t.add('gloss', taper([[0, 0.2, -0.16], [0, 0.28, -0.3], [0, 0.4, -0.33]], [0.13, 0.07, 0.01], 9, 6), '#ffd21f');
  t.add('gloss', ball(0.17, 16, 12), '#ffd21f', [0, 0.47, 0.1]);
  t.add('gloss', pill(0.055, 0.08, 9), '#ff7a1a', [0, 0.44, 0.27], [0, 0, Math.PI / 2], [0.8, 1, 1.1]);
  for (const s of [-1, 1]) {
    t.add('gloss', ball(0.04, 9, 7), '#17131a', [s * 0.085, 0.52, 0.235]);
    t.add('gloss', ball(0.13, 11, 8), '#f7be12', [s * 0.2, 0.2, -0.05], [0.2, 0, 0], [0.4, 0.72, 1.2]);
    t.add('chrome', ring(0.062, 0.018, 14, 6), '#eef2f8', [s * 0.075, 0.6, 0.2], [-0.5, 0, 0]);
  }
  t.add('velvet', ring(0.165, 0.028, 18, 6), c.dark, [0, 0.55, 0.09], [Math.PI / 2 - 0.25, 0, 0]);
  const duck = t.done();
  return {
    body,
    movers: [{ geo: duck, at: [0.46, 1.36, 0.94], stiff: 90, calm: 5, give: 1.6 }],
    seat: [0, 1.0, -0.38],
    legs: false,
    back: [[-0.56, 1.49], [-0.75, 1.57], [-1.12, 1.66], [-1.27, 1.67], [-1.41, 1.78], [-1.65, 1.78], [-1.78, 1.68]],
    helm: { geo: wheelOf('chrome', '#eef2f8', '#ff4b45', 0.27), at: [0, 1.52, 0.14], tilt: 0.95 },
    exhaust,
    axles,
    tail: [0, 1.25, -1.62],
    nose: [0, 1.1, 1.72],
    high: 1.75,
  };
}

// ───────────────────────────── the armchair ─────────────────────────────

function laenestol(team: TeamId): Model {
  const c = tones(team);
  const t = new Toy();
  const axles: Model['axles'] = [[1.34, 0.86, 0.36], [-0.86, 1.08, 0.52]];
  trolley(t, axles);
  const cloth = (_x: number, y: number, _z: number, o: THREE.Color) => void o.copy(c.dark).lerp(c.main, 0.45 + 0.55 * smoothstep(y, 0.4, 1.6));
  // ── the chair ──
  t.add('velvet', box(1.86, 0.52, 1.85, 0.12, 2), cloth, [0, 0.76, -0.12]);
  t.add('velvet', pillow(1.3, 0.42, 1.55, 0.85, 10), cloth, [0, 1.12, 0.08]);
  for (const s of [-1, 1]) {
    t.add('velvet', box(0.36, 0.55, 1.75, 0.12, 2), cloth, [s * 0.86, 1.06, -0.1]);
    t.add('velvet', cyl(0.25, 0.25, 1.86, 18).rotateX(Math.PI / 2), cloth, [s * 0.9, 1.38, -0.08]);
    for (const z of [0.86]) {
      t.add('velvet', ball(0.25, 16, 10), cloth, [s * 0.9, 1.38, z], [0, 0, 0], [1, 1, 0.24]);
      t.add('gold', ball(0.06, 9, 7), '#ffc63d', [s * 0.9, 1.38, z + 0.06]);
      for (let i = 0; i < 12; i++) t.add('gold', ball(0.024, 6, 5), '#ffc63d', [s * 0.9 + K((i / 12) * TAU) * 0.2, 1.38 + S((i / 12) * TAU) * 0.2, z + 0.035]);
    }
  }
  // the back leans, and its buttons pull the velvet in
  const lean = -0.17;
  const back = (z0: number, sign: number) => (u: number, v: number, o: THREE.Vector3) => {
    const [x, y] = [(u - 0.5) * 2, v];
    const w = 0.84 - 0.1 * Math.pow(Math.max(0, y - 0.55) / 0.45, 3);
    const edge = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(x), 5)), 0.5) * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(y * 2 - 1), 7)), 0.5);
    // the tufts sit in a diamond pattern
    const [p, q] = [x * 2.5, y * 3.2 + 0.4];
    const tuft = Math.abs(S((p + q) * Math.PI * 0.5) * S((p - q) * Math.PI * 0.5));
    const deep = z0 + sign * edge * (0.13 + 0.12 * Math.pow(tuft, 0.5));
    const py = 1.12 + y * 1.14;
    o.set(x * w, py * K(lean) - deep * S(lean) - 0.18, deep * K(lean) + (py - 1.12) * S(lean) - 0.95);
  };
  t.add('velvet', sheet(30, 24, back(0, 1), { flip: false }), cloth);
  t.add('velvet', sheet(30, 24, back(-0.12, -1), { flip: true }), cloth);
  for (const [z0, sign] of [[0, 1], [-0.12, -1]])
    for (let j = 0; j < 4; j++)
      for (let i = 0; i < 4 - (j % 2); i++) {
        const x = (i - (3 - (j % 2)) / 2) * 0.4;
        const y = 0.19 + j * 0.2;
        const p = new THREE.Vector3();
        back(z0, sign)(x / 1.68 + 0.5, y, p);
        t.add('gold', ball(0.036, 8, 6), '#ffc63d', [p.x, p.y, p.z + sign * 0.015]);
      }
  // a fringe of gold all the way round
  const skirt = (u: number, o: THREE.Vector3) => {
    const a = u * TAU;
    o.set(Math.sign(K(a)) * Math.pow(Math.abs(K(a)), 0.35) * 0.97, 0, Math.sign(S(a)) * Math.pow(Math.abs(S(a)), 0.35) * 0.97 - 0.12);
  };
  t.add('gold', sheet(150, 2, (u, v, o) => {
    skirt(u, o);
    const k = 1 + (Math.round(u * 150) % 2 ? 0.02 : 0) * v;
    o.set(o.x * k, 0.6 - v * 0.22 - (Math.round(u * 150) % 2 ? 0.02 * v : 0), (o.z + 0.12) * k - 0.12);
  }, { wrap: true, flip: true }), (x, _y, z, o) => void o.set(Math.floor(Math.atan2(z, x) * 24) % 2 ? '#ffcf55' : '#d99a24'));
  t.rod('wood', 0.05, 0.045, '#6b3f24', [0, 1.1, 0.85], [0, 1.88, 0.35], 8);
  // ── grandma's crochet over the top ──
  const lace = new THREE.Color(WHITE);
  for (const sign of [1, -1])
    t.add('knit', sheet(26, 8, (u, v, o) => {
      const p = new THREE.Vector3();
      const y = 0.975 - v * 0.42 * (1 - 0.35 * Math.abs(u - 0.5) * 2) * (0.92 + 0.08 * Math.abs(S(u * 26)));
      back(sign > 0 ? 0 : -0.12, sign)(0.18 + u * 0.64, y, p);
      o.copy(p);
      o.z += sign * 0.045;
    }, { flip: sign < 0 }), (x, y, _z, o) => void o.copy(lace).multiplyScalar(0.86 + 0.14 * Math.abs(S(x * 21) * S(y * 21))));
  badge(t, team, c, [0, 1.12, -1.29], [-0.17, Math.PI, 0], 0.27);
  // ── the footstool goes first ──
  for (const s of [-1, 1]) t.rod('gold', 0.06, 0.06, '#e8b23c', [s * 0.4, 0.62, 0.7], [s * 0.4, 0.6, 1.4], 8);
  t.add('velvet', pillow(1.36, 0.56, 0.84, 0.9, 10), cloth, [0, 0.96, 1.38]);
  t.add('wood', box(1.24, 0.16, 0.74, 0.05, 1), '#6b3f24', [0, 0.68, 1.38]);
  t.add('gold', ball(0.05, 9, 7), '#ffc63d', [0, 1.2, 1.38]);
  // two brass lamps on the footstool
  for (const s of [-1, 1]) {
    t.add('gold', turned([[0, -0.16], [0.1, -0.14], [0.17, 0], [0.17, 0.04], [0, 0.04]], 14).rotateX(Math.PI / 2), '#ffc63d', [s * 0.5, 0.82, 1.86]);
    t.add('glow', ball(0.14, 12, 8), '#ffe7a8', [s * 0.5, 0.82, 1.89], [0, 0, 0], [1, 1, 0.35]);
  }
  // ── a gramophone's horns for exhausts ──
  const exhaust: V3[] = [];
  for (const [s, k] of [[1, 1], [-1, 0.74]]) {
    t.add('gold', taper([[s * 0.5, 0.62, -0.95], [s * 0.6, 0.66, -1.3], [s * 0.62, 0.76, -1.5]], [0.07, 0.08, 0.1], 9, 9), '#e8b23c');
    t.add('gold', turned([[0.09, 0], [0.12, 0.16], [0.2, 0.32], [0.38, 0.44], [0.4, 0.45], [0.34, 0.42], [0.16, 0.3], [0.05, 0.1]], 22), (_x, _y, z, o) => void o.set(z < -1.86 ? '#ffd978' : '#e8b23c'), [s * 0.62, 0.74, -1.46], [-Math.PI / 2 + 0.16, 0, 0], k);
    exhaust.push([s * 0.62, 0.82, -1.95]);
  }
  // ── the paper in the pocket, and the knitting ──
  t.add('matte', cyl(0.085, 0.085, 0.62, 10), (_x, y, _z, o) => void o.set(Math.floor(y * 40) % 3 ? '#efeae0' : '#b9b4aa'), [1.12, 1.2, 0.3], [0.25, 0, 0]);
  t.add('velvet', box(0.08, 0.3, 0.6, 0.03, 1), c.dark, [1.1, 0.98, 0.3]);
  t.add('knit', ball(0.17, 14, 10), '#ff5f7d', [-0.93, 1.72, 0.36]);
  for (const a of [-0.5, 0.35]) t.rod('metal', 0.013, 0.013, '#e8ecf4', [-0.93, 1.72, 0.36], [-0.93 + S(a) * 0.42, 1.72 + K(a) * 0.36, 0.3], 5);
  const body = t.done();
  // ── the floor lamp, which came along ──
  t.rod('gold', 0.04, 0.03, '#e8b23c', [0, 0, 0], [0, 1.68, 0], 9);
  t.add('gold', turned([[0, 0], [0.13, 0], [0.12, 0.05], [0.05, 0.1], [0, 0.1]], 14), '#e8b23c');
  const shade = turned([[0.44, 0], [0.4, 0.12], [0.31, 0.34], [0.23, 0.5], [0.21, 0.5], [0.29, 0.34], [0.38, 0.12], [0.42, 0]], 26);
  t.add('glow', shade, (_x, y, _z, o) => void o.set('#ffb45a').lerp(new THREE.Color('#ffe9b8'), smoothstep(y, 1.5, 1.8)).multiplyScalar(0.62), [0, 1.42, 0]);
  t.add('velvet', ring(0.435, 0.022, 26, 6), c.main, [0, 1.42, 0], [Math.PI / 2, 0, 0]);
  t.add('velvet', ring(0.225, 0.02, 20, 6), c.main, [0, 1.92, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 18; i++) t.add('gold', ball(0.026, 6, 5), '#ffcf55', [K((i / 18) * TAU) * 0.43, 1.35 - (i % 2) * 0.03, S((i / 18) * TAU) * 0.43]);
  t.add('lamp', ball(0.11, 12, 9), '#ffdf9a', [0, 1.6, 0]);
  const lamp = t.done();
  return {
    body,
    movers: [{ geo: lamp, at: [-0.92, 1.18, -1.12], stiff: 42, calm: 2.2, give: 1.1 }],
    seat: [0, 1.36, -0.2],
    legs: true,
    back: [[-0.38, 1.32], [-0.7, 1.26], [-0.77, 1.9], [-0.89, 2.0], [-1.07, 2.05], [-1.17, 2.05], [-1.44, 1.99], [-1.51, 1.92]],
    helm: { geo: wheelOf('wood', '#8a4f2a', '#ffc63d', 0.29), at: [0, 1.9, 0.33], tilt: 0.75 },
    exhaust,
    axles,
    tail: [0, 1.3, -1.35],
    nose: [0, 0.95, 1.9],
    high: 1.85,
  };
}

// ───────────────────────────── the clog ─────────────────────────────

function traesko(team: TeamId): Model {
  const c = tones(team);
  const t = new Toy();
  const axles: Model['axles'] = [[1.06, 1.04, 0.44], [-0.96, 1.02, 0.5]];
  trolley(t, axles);
  // half as wide, the sole, and the top – from the heel to the tip of the toe
  const run = (z: number, keys: [number, number][]) => {
    for (let i = 1; i < keys.length; i++)
      if (z <= keys[i][0]) {
        const [a, b] = [keys[i - 1], keys[i]];
        const k = clamp((z - a[0]) / (b[0] - a[0]), 0, 1);
        return lerp(a[1], b[1], k * k * (3 - 2 * k));
      }
    return keys[keys.length - 1][1];
  };
  const wide = (z: number) => run(z, [[-1.66, 0.36], [-1.42, 0.68], [-0.9, 0.8], [-0.2, 0.79], [0.7, 0.98], [1.3, 0.84], [1.72, 0.44], [1.98, 0.08]]);
  const sole = (z: number) => run(z, [[-1.66, 0.52], [-1.3, 0.42], [-0.2, 0.5], [0.8, 0.4], [1.3, 0.46], [1.72, 0.86], [1.98, 1.24]]);
  const top = (z: number) => run(z, [[-1.66, 1.18], [-1.4, 1.4], [-0.8, 1.34], [-0.1, 1.32], [0.32, 1.72], [0.75, 1.62], [1.3, 1.26], [1.72, 1.18], [1.98, 1.38]]);
  const skin = (u: number, v: number, o: THREE.Vector3, puff = 0) => {
    const z = lerp(-1.66, 1.98, v);
    const a = u * TAU;
    const [w, y0, y1] = [wide(z) + puff, sole(z) - puff, top(z) + puff];
    const [mid, high] = [lerp(y0, y1, 0.42), y1 - y0];
    const s = S(a);
    o.set(Math.sign(K(a)) * Math.pow(Math.abs(K(a)), 0.78) * w, s > 0 ? mid + Math.pow(s, 0.8) * high * 0.58 : mid - Math.pow(-s, 0.55) * high * 0.42, z);
  };
  const [bare, darkWood] = [new THREE.Color('#e8bd84'), new THREE.Color('#b9854e')];
  t.add('wood', sheet(40, 50, (u, v, o) => skin(u, v, o), { wrap: true }), (x, y, z, o) => {
    const k = (y - sole(z)) / (top(z) - sole(z));
    // painted above, bare wood round the sole
    if (k < 0.24) o.copy(darkWood).lerp(bare, smoothstep(k, 0, 0.2));
    else if (k < 0.3) o.set(WHITE);
    else o.copy(c.main).multiplyScalar(0.82 + 0.26 * smoothstep(k, 0.3, 1) + 0.05 * S(x * 9));
  });
  // lids at both ends
  t.add('wood', ball(1, 16, 10), c.main, [0, 0.86, -1.65], [0, 0, 0], [0.37, 0.33, 0.07]);
  // a heel under it
  t.add('wood', box(1.15, 0.3, 0.72, 0.09, 1), darkWood, [0, 0.36, -1.02]);
  t.add('wood', box(1.5, 0.26, 0.8, 0.1, 1), darkWood, [0, 0.36, 0.72]);
  // ── the lining: a sock grandma knitted ──
  const hole = (u: number, o: THREE.Vector3) => {
    const a = u * TAU;
    const z = -0.62 + S(a) * 0.8;
    o.set(K(a) * 0.6, 0, z);
    o.y = top(clamp(z, -1.35, 0.12)) + 0.05 + 0.1 * smoothstep(z, -0.1, 0.2);
  };
  const [red, wool] = [new THREE.Color('#d7263d'), new THREE.Color('#fff3df')];
  t.add('knit', loop(hole, 0.17, 54, 12), (x, y, z, o) => {
    const a = Math.atan2(z + 0.62, x * 1.3);
    o.copy(Math.abs(((a * 3.2) % 1) - 0.5) * 0.24 + y * 0.6 > 0.93 ? red : wool);
  });
  t.add('knit', loop((u, o) => {
    hole(u, o);
    o.set(o.x * 1.12, o.y - 0.16, (o.z + 0.62) * 1.1 - 0.62);
  }, 0.12, 54, 8), wool);
  t.add('knit', ball(1, 22, 8), '#c9a98a', [0, 1.32, -0.62], [0, 0, 0], [0.56, 0.1, 0.76]);
  // ── flowers, as they paint them ──
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  const n = new THREE.Vector3();
  const flower = (u: number, v: number, size: number, tone: string, heart = '#ffd23e') => {
    skin(u, v, p, 0.012);
    skin(u + 0.01, v, q);
    skin(u, v + 0.01, n);
    q.sub(p);
    n.sub(p).cross(q).normalize();
    if (n.x * p.x < 0 || (Math.abs(p.x) < 0.1 && n.y < 0)) n.negate();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n));
    t.at([p.x, p.y, p.z], [e.x, e.y, e.z], size);
    for (let i = 0; i < 6; i++) t.add('paint', ball(0.5, 8, 5), tone, [K((i / 6) * TAU) * 0.62, S((i / 6) * TAU) * 0.62, 0], [0, 0, (i / 6) * TAU], [0.9, 0.66, 0.1]);
    t.add('paint', ball(0.32, 9, 6), heart, [0, 0, 0.04], [0, 0, 0], [1, 1, 0.3]);
    for (const s of [-1, 1]) t.add('paint', ball(0.5, 7, 5), '#3c9a5f', [s * 1.45, -0.5, -0.02], [0, 0, s * 0.5], [1.05, 0.4, 0.08]);
    t.at();
  };
  flower(0.25, 0.8, 0.26, WHITE);
  for (const s of [0, 1]) {
    const u = (k: number) => (s ? 0.5 - k : k);
    flower(u(0.09), 0.72, 0.2, WHITE);
    flower(u(0.06), 0.5, 0.17, '#ffd7e2', '#e84b5f');
    flower(u(0.08), 0.26, 0.19, WHITE);
  }
  t.rod('gold', 0.045, 0.04, '#ffc63d', [0, 1.4, 0.3], [0, 1.66, -0.08], 8);
  // ── a strap with studs over the foot ──
  for (const flip of [false, true])
    t.add('velvet', sheet(26, 3, (u, v, o) => skin(0.03 + u * 0.44, 0.565 + v * 0.075, o, flip ? 0.01 : 0.045), { flip }), '#6b3a20');
  for (let i = 0; i < 9; i++) {
    skin(0.05 + i * 0.05, 0.602, p, 0.05);
    t.add('gold', ball(0.042, 8, 6), '#ffc63d', [p.x, p.y, p.z]);
  }
  // ── lamps on the toe ──
  for (const s of [-1, 1]) {
    t.add('chrome', turned([[0, -0.2], [0.12, -0.16], [0.2, 0], [0.2, 0.05], [0.16, 0.05]], 16).rotateX(Math.PI / 2), '#eef2f8', [s * 0.5, 1.4, 1.42]);
    t.add('glow', ball(0.17, 14, 9), '#fff1c4', [s * 0.5, 1.4, 1.44], [0, 0, 0], [1, 1, 0.42]);
  }
  badge(t, team, c, [0, 0.98, -1.71], [0, Math.PI, 0], 0.27);
  // ── recorders for exhausts (they whistle) ──
  const exhaust: V3[] = [];
  for (const s of [-1, 1]) {
    const [a, b]: [V3, V3] = [[s * 0.86, 0.72, -0.2], [s * 0.98, 0.84, -2.0]];
    t.rod('wood', 0.1, 0.115, '#f0dcb4', a, b, 12);
    const at = (k: number): V3 => [lerp(a[0], b[0], k), lerp(a[1], b[1], k), lerp(a[2], b[2], k)];
    for (const k of [0.02, 0.3, 0.86, 0.99]) t.add('wood', ring(0.12, 0.035, 14, 6), '#8a5230', at(k), [-0.066, s * 0.066, 0]);
    for (let i = 0; i < 5; i++) t.add('matte', ball(0.032, 7, 5), '#3a2417', [at(0.4 + i * 0.1)[0] + s * 0.03, at(0.4 + i * 0.1)[1] + 0.1, at(0.4 + i * 0.1)[2]]);
    exhaust.push([s * 0.98, 0.84, -2.05]);
  }
  const body = t.done();
  // ── the flag at the stern ──
  const [redCloth, white, pole] = flag(0.86, 1.35, 0.14);
  // it blows backwards
  t.add('velvet', redCloth, '#d4182c', [0, 0, 0], [0, Math.PI / 2, 0]);
  t.add('velvet', white, '#fff6ea', [0, 0, 0], [0, Math.PI / 2, 0]);
  t.add('velvet', redCloth.clone().scale(1, 1, 1), '#d4182c', [0.012, 0, 0], [0, Math.PI / 2, 0]);
  t.add('wood', pole, '#f4e6cf');
  t.add('gold', ball(0.055, 10, 8), '#ffc63d', [0, 1.44, 0]);
  const ensign = t.done();
  return {
    body,
    movers: [{ geo: ensign, at: [0.36, 1.3, -1.5], stiff: 60, calm: 3, give: 0.9 }],
    seat: [0, 1.12, -0.62],
    legs: false,
    back: [[-0.8, 1.45], [-0.99, 1.56], [-1.22, 1.62], [-1.49, 1.61], [-1.6, 1.56], [-1.65, 1.29], [-1.8, 1.23]],
    helm: { geo: wheelOf('gold', '#ffc63d', c.main, 0.28), at: [0, 1.68, -0.1], tilt: 0.85 },
    exhaust,
    axles,
    tail: [0, 1.2, -1.75],
    nose: [0, 1.25, 1.95],
    high: 1.8,
  };
}

// ───────────────────────────── the hot dog ─────────────────────────────

function hotdog(team: TeamId): Model {
  const c = tones(team);
  const t = new Toy();
  const rng = new Rng(23);
  const axles: Model['axles'] = [[1.08, 1.04, 0.43], [-1.0, 1.06, 0.5]];
  trolley(t, axles);
  // ── the paper tray: checked in the team's colour ──
  const white = new THREE.Color(WHITE);
  const tray = (k: number) => (u: number, v: number, o: THREE.Vector3) => {
    // a boat: flat in the middle, sides and ends folded up
    const [x, z] = [(u - 0.5) * 2, (v - 0.5) * 2];
    const [ax, az] = [Math.abs(x), Math.abs(z)];
    const up = Math.max(smoothstep(ax, 0.62, 1) * 0.5, smoothstep(az, 0.76, 1) * 0.42);
    o.set(x * (0.92 + 0.12 * smoothstep(ax, 0.62, 1)), 0.5 + up + k, z * (1.66 + 0.1 * smoothstep(az, 0.76, 1)));
  };
  const check = (x: number, _y: number, z: number, o: THREE.Color) => {
    const [a, b] = [Math.floor(x * 5.2 + 50) % 2, Math.floor(z * 5.2 + 50) % 2];
    o.copy(a && b ? c.main : a || b ? c.light : white);
  };
  t.add('paint', sheet(24, 40, tray(0), { flip: true }), check);
  t.add('paint', sheet(24, 40, tray(-0.03), { flip: false }), check);
  // ── the bun ──
  const [crust, crumb] = [new THREE.Color('#c97f33'), new THREE.Color('#ffe2a8')];
  for (const s of [-1, 1]) {
    const g = new THREE.CapsuleGeometry(0.58, 1.75, 10, 22).rotateX(Math.PI / 2);
    t.add('bread', g, (x, y, _z, o) => {
      // pale where it was cut and at the bottom, golden brown on top
      const cut = 1 - smoothstep(s * x, 0.1, 0.3);
      o.copy(crust).multiplyScalar(0.82 + 0.4 * smoothstep(y, 0.5, 1.4));
      o.lerp(crumb, Math.max(cut, (1 - smoothstep(y, 0.5, 0.74)) * 0.8));
    }, [s * 0.52, 0.98, -0.05], [0, 0, s * 0.42], [0.82, 1, 1]);
  }
  // ── the sausage, far too long, as it should be ──
  const line: V3[] = [[0, 1.42, -1.98], [0, 1.26, -1.5], [0, 1.2, -0.6], [0, 1.2, 0.5], [0, 1.27, 1.45], [0, 1.5, 2.02]];
  const red = new THREE.Color('#c8321e');
  t.add('gloss', taper(line, [0.2, 0.36, 0.4, 0.41, 0.41, 0.38, 0.2], 18, 40), (_x, y, z, o) => void o.copy(red).multiplyScalar(0.72 + 0.4 * smoothstep(y, 0.9, 1.6) + 0.05 * S(z * 13)));
  for (const [z, y] of [[-2.0, 1.45], [2.05, 1.53]]) {
    t.add('gloss', ball(0.2, 12, 9), red, [0, y - 0.02, z]);
    t.add('gloss', ball(0.075, 8, 6), '#8f1f12', [0, y + 0.06, z + Math.sign(z) * 0.2]);
  }
  // ── ketchup, mustard and remoulade, one zigzag each ──
  const zig = (z0: number, z1: number, waves: number, wide: number, lift: number, off: number): V3[] => {
    const out: V3[] = [];
    const m = waves * 6;
    for (let i = 0; i <= m; i++) {
      const k = i / m;
      const z = lerp(z0, z1, k);
      const a = S(k * waves * TAU + off) * wide;
      const y = z > 0.5 ? 1.2 + Math.pow((z - 0.5) / 1.5, 2) * 0.27 : z < -0.6 ? 1.2 + Math.pow((-0.6 - z) / 1.4, 2) * 0.22 : 1.2;
      out.push([S(a) * (0.41 + lift), y + K(a) * (0.41 + lift), z]);
    }
    return out;
  };
  t.add('gloss', taper(zig(0.42, 1.72, 5, 0.75, 0.03, 0), [0.055, 0.075, 0.075, 0.05], 7, 90), '#ffc21a');
  t.add('gloss', taper(zig(0.36, 1.66, 4, 0.95, 0.02, 1.7), [0.05, 0.07, 0.07, 0.045], 7, 80), '#d9161c');
  t.add('gloss', taper(zig(-1.75, -1.0, 3, 0.8, 0.03, 0.6), [0.05, 0.07, 0.05], 7, 50), '#ffc21a');
  // ── roasted onions and slices of cucumber ──
  for (let i = 0; i < 46; i++) {
    const front = i % 4 !== 0;
    const z = front ? rng.range(0.4, 1.55) : rng.range(-1.6, -1.05);
    const a = rng.range(-1.05, 1.05);
    const r = 0.46 + rng.range(0, 0.05);
    t.add('bread', brick(0.13, 0.045, 0.06), rng.pick(['#d98e35', '#b9691f', '#eaae52']), [S(a) * r, 1.22 + K(a) * r + (z > 1 ? 0.06 : 0), z], [rng.range(-0.6, 0.6), rng.range(0, 3), -a + rng.range(-0.5, 0.5)]);
  }
  for (const s of [-1, 1])
    for (let i = 0; i < 7; i++) {
      const z = -1.05 + i * 0.36;
      if (Math.abs(z + 0.42) < 0.34) continue;
      t.add('gloss', cyl(0.24, 0.24, 0.05, 16), (x, y, q, o) => void o.set(Math.hypot(q - z, Math.hypot(x - s * 0.42, y - 1.42)) > 0.19 ? '#3f8f3a' : '#cfe59a'), [s * 0.42, 1.42, z], [0.35 * (i % 2 ? 1 : -1), 0, s * -1.05]);
    }
  // ── a frill of paper round the one who sits in it ──
  t.add('matte', sheet(64, 3, (u, v, o) => {
    const a = u * TAU;
    const r = 0.44 + v * 0.26 + 0.03 * v * S(a * 16);
    o.set(K(a) * r, 1.42 + v * 0.2 + 0.03 * v * K(a * 16), S(a) * r * 1.05 - 0.42);
  }, { wrap: true, flip: true }), (_x, y, _z, o) => void o.copy(y > 1.56 ? c.main : white));
  t.add('matte', sheet(64, 3, (u, v, o) => {
    const a = u * TAU;
    const r = 0.44 + v * 0.25 + 0.03 * v * S(a * 16);
    o.set(K(a) * r, 1.405 + v * 0.2 + 0.03 * v * K(a * 16), S(a) * r * 1.05 - 0.42);
  }, { wrap: true }), white);
  t.rod('wood', 0.045, 0.04, '#c98d4e', [0, 1.45, 0.42], [0, 1.72, 0.12], 8);
  // ── the bottles are rockets ──
  const exhaust: V3[] = [];
  for (const [s, k, cap] of [[1, '#d9161c', '#8f0d12'], [-1, '#ffc21a', '#c9860a']] as const) {
    t.add('gloss', turned([[0, 0], [0.22, 0], [0.25, 0.05], [0.25, 0.78], [0.2, 0.9], [0.1, 0.95], [0.1, 0.99]], 18), (_x, _y, z, o) => void (z < -1.24 && z > -1.62 ? o.set(WHITE) : o.set(k)), [s * 0.82, 0.98, -0.98], [-Math.PI / 2 + 0.05, 0, 0]);
    t.add('gloss', turned([[0.1, 0], [0.14, 0.02], [0.14, 0.12], [0.08, 0.2], [0.035, 0.42], [0, 0.42]], 14), cap, [s * 0.82, 1.03, -1.95], [-Math.PI / 2 + 0.05, 0, 0]);
    t.add('metal', ring(0.265, 0.03, 20, 6), '#8b909c', [s * 0.82, 0.99, -1.2]);
    exhaust.push([s * 0.82, 1.05, -2.36]);
  }
  badge(t, team, c, [0, 0.86, -1.72], [0, Math.PI, 0], 0.28);
  // lamps
  for (const s of [-1, 1]) t.add('glow', ball(0.13, 12, 8), '#fff1c4', [s * 0.62, 0.92, 1.5], [0, 0, 0], [1, 1, 0.5]);
  const body = t.done();
  // ── a stick with a paper flag, as in all party food ──
  t.rod('wood', 0.028, 0.022, '#e8c48c', [0, -0.2, 0], [0, 1.12, 0], 7);
  for (const flip of [false, true]) t.add('matte', sheet(10, 4, (u, v, o) => void o.set(0.03 * S(u * 6), 0.66 + (v - 0.5) * 0.42 * (u > 0.72 ? 1 - Math.abs(v - 0.5) * 0 : 1) + 0.02 * S(u * 5), -u * 0.72 + (u > 0.99 ? 0.16 * (1 - Math.abs(v - 0.5) * 2) : 0)), { flip }), (_x, y, z, o) => void o.copy(Math.abs(y - 0.66) < 0.05 || (z < -0.2 && z > -0.3) ? white : c.main));
  t.add('gloss', ball(0.1, 12, 9), '#6f9a35', [0, 0.95, 0]);
  t.add('gloss', ball(0.04, 8, 6), '#e0301e', [0, 1.05, 0]);
  const pick = t.done();
  return {
    body,
    movers: [{ geo: pick, at: [-0.5, 1.45, -1.05], stiff: 55, calm: 2.6, give: 1.2 }],
    seat: [0, 1.18, -0.42],
    legs: false,
    back: [[-0.6, 1.59], [-0.86, 1.61], [-1.11, 1.72], [-1.34, 1.77], [-1.71, 1.81], [-1.8, 1.76], [-1.87, 1.62], [-2.21, 1.6], [-2.33, 1.53]],
    helm: { geo: wheelOf('bread', '#d9983f', '#ffc21a', 0.28), at: [0, 1.74, 0.1], tilt: 0.85 },
    exhaust,
    axles,
    tail: [0, 1.25, -1.95],
    nose: [0, 1.2, 1.95],
    high: 1.7,
  };
}

const BUILD: Record<Make, (team: TeamId) => Model> = { badekar, laenestol, traesko, hotdog };
export const buildModel = (make: Make, team: TeamId): Model => BUILD[make](team);

/** What's behind the driver, in the measures of a figure that is `k` big and has its hips in the seat (for Figure.sit). */
export const behind = (m: Model, k: number): [number, number][] => m.back.map(([z, y]) => [(z - m.seat[2]) / k, (y - m.seat[1]) / k + 0.72]);

/** One wheel: radius 1, half a unit wide, rolling round x. Its rim takes the instance's colour. */
export function wheelGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  // a fat tyre with blocks
  t.add('rubber', turned([[0.62, -0.36], [0.86, -0.4], [0.97, -0.3], [1, -0.12], [1, 0.12], [0.97, 0.3], [0.86, 0.4], [0.62, 0.36]], 22).rotateZ(Math.PI / 2), '#26232b');
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * TAU;
    for (const s of [-1, 1]) t.add('rubber', brick(0.3, 0.07, 0.2), '#1c1a21', [s * 0.2, K(a + s * 0.12) * 1.01, S(a + s * 0.12) * 1.01], [a + s * 0.12, s * 0.35, 0]);
  }
  t.add('matte', ring(0.8, 0.035, 20, 5), '#f4ede2', [0.385, 0, 0], [0, Math.PI / 2, 0]);
  t.add('matte', ring(0.8, 0.035, 20, 5), '#f4ede2', [-0.385, 0, 0], [0, Math.PI / 2, 0]);
  // the hub: a dark dish with five fat spokes
  for (const s of [-1, 1]) {
    t.add('gloss', turned([[0.64, 0.36], [0.66, 0.3], [0.6, 0.2], [0.26, 0.12], [0.2, 0.2], [0, 0.2]], 16).rotateZ(-Math.PI / 2), '#6f6b78', [0, 0, 0], [0, s < 0 ? Math.PI : 0, 0]);
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * TAU;
      t.add('gloss', brick(0.1, 0.17, 0.44), '#ffffff', [s * 0.25, K(a) * 0.38, S(a) * 0.38], [a - Math.PI / 2, 0, 0]);
    }
    t.add('gold', ball(0.13, 8, 5), '#ffffff', [s * 0.27, 0, 0], [0, 0, 0], [0.6, 1, 1]);
  }
  return t.done();
}

/** What holds up the giant: a frame like a monster truck's, with springs, exhaust stacks and the team's colour. */
export function monsterFrame(team: TeamId): THREE.BufferGeometry {
  const c = tones(team);
  const t = new Toy();
  t.add('gloss', box(2.0, 0.42, 4.4, 0.18, 2), c.main, [0, 1.85, 0]);
  t.add('metal', box(2.3, 0.2, 4.0, 0.08, 1), '#3b404c', [0, 1.56, 0]);
  for (const z of [-1.75, 1.75]) {
    t.rod('metal', 0.16, 0.16, '#8b909c', [-2.0, 1.25, z], [2.0, 1.25, z], 10);
    t.add('metal', ball(0.34, 14, 10), '#5d626e', [0, 1.25, z], [0, 0, 0], [1.2, 1, 1]);
    for (const s of [-1, 1]) {
      // a spring: rings on a rod
      t.rod('chrome', 0.07, 0.07, '#eef2f8', [s * 1.15, 1.2, z], [s * 0.85, 2.0, z * 0.9], 8);
      for (let i = 0; i < 5; i++) t.add('gloss', ring(0.17, 0.045, 14, 6), i % 2 ? WHITE : c.main, [s * (1.12 - i * 0.055), 1.32 + i * 0.13, z * (1 - i * 0.018)], [Math.PI / 2, 0, 0]);
    }
  }
  for (const s of [-1, 1]) {
    t.add('chrome', taper([[s * 1.0, 1.7, -1.4], [s * 1.35, 1.8, -1.8], [s * 1.4, 2.6, -2.0], [s * 1.4, 3.7, -2.1], [s * 1.4, 4.0, -2.4]], [0.17, 0.15, 0.15, 0.2], 12, 20), '#eef2f8');
    t.add('gold', plate((q) => star(q, 0.36, 0.5), 0.08, 0.03), '#ffc63d', [s * 1.03, 1.85, 0.2], [0, (s * Math.PI) / 2, 0]);
  }
  t.add('chrome', taper([[-1.4, 1.5, 2.3], [-0.8, 1.42, 2.66], [0, 1.4, 2.74], [0.8, 1.42, 2.66], [1.4, 1.5, 2.3]], [0.14, 0.18, 0.14], 10, 18), '#eef2f8');
  for (let i = 0; i < 5; i++) t.add('gloss', cone(0.13, 0.36, 10), i % 2 ? c.main : WHITE, [(i - 2) * 0.5, 1.42, 2.88 - Math.abs(i - 2) * 0.05], [Math.PI / 2, 0, 0]);
  badge(t, team, c, [0, 1.85, -2.24], [0, Math.PI, 0], 0.42);
  return t.done();
}
