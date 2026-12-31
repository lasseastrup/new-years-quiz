import * as THREE from 'three';
import { letters } from '../engine/gfx/letters.ts';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { bow, swing } from './hair.ts';
import type { Look, OutfitId } from './looks.ts';
import { J, onArm, onChest, onLeg, type Limb } from './rig.ts';
import { ball, block, bodySkin, chance, hand, onBody, onChestAt, pill, plate, post, ring, seat, sheet, shoe, soft, sole, spike, star, tube, turned, type Fit, type Grip, type ShoeId } from './sculpt.ts';
import { Model, type Made, type Paint, type Part, type Stuff, type V3, type Wind } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The clothes. An outfit dresses the body (in the figure's own space), the legs
//  (hip at 0), the arms (shoulder at 0) and says what the hands look like.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const S = Math.sin;
const C = Math.cos;
const lerp = THREE.MathUtils.lerp;
const G = 0.72; // from the hip to the ground

export interface Tailor {
  m: Model;
  parts: Part[];
  limbs: Limb[];
  look: Look;
  grown: boolean;
  /** The chosen colour, a dark and a light one that go with it, the team's colour and the skin's. */
  main: string;
  dark: string;
  light: string;
  team: string;
  skin: string;
}
export interface Dressed {
  fit: Fit;
  /** What's on the hands (skin, if nothing's said). */
  glove?: { paint: Paint; made: Stuff | Made };
  cape?: { color: string; lining: string };
  /** The scarf is made of something finer than wool. */
  scarf?: Stuff;
  /** How far out the pin with the letter sits, when there's something under it. */
  pin?: number;
}

const mixed = (a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, k: number): string => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;
const times = (a: THREE.ColorRepresentation, k: number): string => `#${new THREE.Color(a).multiplyScalar(k).getHexString()}`;

/** The upper body. */
function torso(t: Tailor, fit: Fit, paint: Paint, made: Stuff | Made): void {
  t.m.on(onChest).add(bodySkin(fit, t.grown), paint, made);
}

/** Both sleeves, to the wrist. */
function sleeves(t: Tailor, paint: Paint, made: Stuff | Made, o: { r?: number; wrist?: number; folds?: number; cuff?: { paint: Paint; made: Stuff | Made; wide?: number; high?: number } | null } = {}): void {
  const r = o.r ?? 0.12;
  const w = o.wrist ?? 0.088;
  const f = o.folds ?? 1;
  for (const i of [0, 1]) {
    t.m.on(onArm(i)).add(
      tube([[0, -0.005, 0], [0, -0.16, 0], [0, -0.3, 0], [0, -0.432, 0]], (k, a) => lerp(r, w, soft(0.05, 1, k)) + f * (0.0055 * S(k * 46 + C(a) * 1.6) * Math.exp(-(((k - 0.57) / 0.16) ** 2)) + 0.0045 * S(k * 52 + S(a) * 2) * soft(0.74, 0.92, k)), { sides: 22, rings: 30, end: 0.4 }),
      paint, made,
    );
    const c = o.cuff;
    if (c) {
      const q = (c.wide ?? 0) + w;
      const h = c.high ?? 0.062;
      t.m.add(turned([[q - 0.012, -h / 2], [q + 0.009, -h / 2 + 0.006], [q + 0.014, 0], [q + 0.01, h / 2 - 0.006], [q - 0.01, h / 2]], { seg: 26, rows: 3 }), c.paint, c.made, [0, -0.425, 0]);
    }
  }
}

interface LegCut {
  r?: number;
  end?: number;
  low?: number;
  folds?: number;
}
/** How thick a trouser leg is, k = how far down (0–1) and a = how far round. */
const legWide = (o: LegCut) => (k: number, a: number): number =>
  lerp(o.r ?? 0.148, o.end ?? 0.118, soft(0.05, 0.95, k)) + (o.folds ?? 1) * (0.005 * S(k * 38 + C(a) * 1.4) * Math.exp(-(((k - 0.56) / 0.14) ** 2)) + 0.006 * S(k * 44 + S(a) * 1.7) * soft(0.74, 0.95, k));
/** A stripe down the outside of a trouser leg, lying on the cloth. `turn` = how far from the very side. */
const legStripe = (o: LegCut, i: number, wide: number, turn = 0): THREE.BufferGeometry =>
  sheet((u, v) => {
    const a = (i ? 1 : -1) * PI * 0.5 + turn + (u - 0.5) * wide;
    const low = o.low ?? -0.585;
    const y = -0.03 - v * (-low - 0.05);
    const r = legWide(o)((0.02 - y) / (0.02 - low), -a) + 0.0015;
    return [S(a) * r, y, C(a) * r];
  }, 0.006, 6, 30);

/** Both trouser legs and the seat. */
function trousers(t: Tailor, paint: Paint, made: Stuff | Made, o: LegCut & { turnUp?: { paint: Paint; made: Stuff | Made } | null; wide?: number } = {}): void {
  const e = o.end ?? 0.118;
  const low = o.low ?? -0.585;
  t.m.on(J.body).add(seat(o.wide ?? 1), paint, made);
  for (const i of [0, 1]) {
    t.m.on(onLeg(i)).add(
      tube([[0, 0.02, 0], [0, -0.2, 0.004], [0, -0.4, 0], [0, low, 0]], legWide(o), { sides: 24, rings: 30, end: 0.3 }),
      paint, made,
    );
    if (o.turnUp) t.m.add(turned([[e - 0.004, -0.05], [e + 0.012, -0.052], [e + 0.022, -0.04], [e + 0.021, 0.03], [e + 0.01, 0.042], [e - 0.006, 0.04]], { seg: 28, rows: 3 }), o.turnUp.paint, o.turnUp.made, [0, low + 0.045, 0]);
  }
}

// ('boot' has a wide shaft and is worn outside the trousers; under a trouser leg it would stick out through the cloth)
interface ShoeOpts {
  /** Top, toe, sole, and what it's made of. */
  main: string;
  toe?: string;
  sole?: string;
  made?: Stuff | Made;
  laces?: string | null;
  thick?: number;
  scale?: number;
}
function shoes(t: Tailor, kind: ShoeId, o: ShoeOpts): void {
  const z = o.scale ?? 1.16;
  const toe = new THREE.Color(o.toe ?? o.main);
  const paint: Paint = (_x, y, z0, c) => void c.set(o.main).lerp(toe, soft(0.157 * z, 0.173 * z, z0) * soft(0.123 * z, 0.107 * z, y + G));
  const thick = o.thick ?? 0.036;
  for (const i of [0, 1]) {
    // (toes a little outwards)
    const out: V3 = [0, (i ? 1 : -1) * 0.13, 0];
    t.m.on(J.shin[i]).add(shoe(kind), paint, o.made ?? 'leather', [0, -G + 0.008, 0], out, z);
    if (kind === 'paw') continue;
    const long = kind === 'smart' ? 1.08 : kind === 'moon' ? 1.1 : 1;
    const grow = kind === 'moon' ? 0.034 : kind === 'smart' ? 0.002 : 0.014;
    t.m.add(sole(grow, thick, long), o.sole ?? '#f7f7fb', 'rubber', [0, -G, 0], out, z);
    if (kind === 'sneaker' && o.toe) t.m.add(sole(grow + 0.0035, 0.009, long), o.main, 'rubber', [0, -G + thick * 0.42, 0], out, z);
    if (o.laces) {
      const q = new THREE.Euler(...out);
      const v = new THREE.Vector3();
      const at = (x: number, y: number, zz: number): V3 => v.set(x, y - G, zz).applyEuler(q).toArray() as V3;
      for (let k = 0; k < 4; k++) {
        const [y, zz] = [0.148 + k * 0.016, 0.13 - k * 0.032];
        t.m.add(tube([at(-0.045, y - 0.012, zz), at(0, y + 0.012, zz + 0.006), at(0.045, y - 0.012, zz)], () => 0.0085, { sides: 7, rings: 8 }), o.laces, 'cotton');
      }
      for (const s of [-1, 1]) t.m.add(tube([at(0, 0.198, 0.05), at(s * 0.045, 0.232, 0.062), at(s * 0.062, 0.2, 0.078), at(0, 0.196, 0.056)], () => 0.0068, { sides: 6, rings: 12 }), o.laces, 'cotton');
    }
  }
}

/** The team's scarf, twice round the neck and with an end that swings. */
function scarf(t: Tailor, made: Stuff): void {
  const { m, team } = t;
  const wool: Made = { of: made, fine: 1.05 };
  const round = (r: number, y: number, thick: number, tip: number, off: number): THREE.BufferGeometry =>
    tube(Array.from({ length: 14 }, (_, i): V3 => {
      const a = (i / 14) * PI * 2;
      return [S(a) * r * 1.06, y + tip * C(a) + 0.008 * S(a * 3 + off), C(a) * r + 0.012];
    }), (_k, a) => thick * (1 + 0.07 * S(a * 3 + off)), { sides: 14, rings: 60, closed: true, up: [0, 1, 0] });
  m.on(J.chest).add(round(0.216, 1.455, 0.071, -0.014, 0), team, wool);
  m.add(round(0.232, 1.385, 0.066, -0.03, 2), times(team, 0.9), wool);
  // the knot, and the end of it with stripes and a fringe
  m.add(ball(0.078, 20, 14), team, wool, [0.196, 1.37, 0.212], [0.2, 0.7, 0.3], [1.05, 0.86, 0.8]);
  const own = J.own + t.limbs.length;
  t.limbs.push({ on: J.chest, at: [0.212, 1.35, 0.236], rot: [-0.14, 0.42, 0.1], move: swing(1.15, 7) });
  const white = new THREE.Color('#ffffff');
  const base = new THREE.Color(team);
  const striped: Paint = (_x, y, _z, c) => void c.copy((y < -0.24 && y > -0.268) || (y < -0.296 && y > -0.324) ? white : base);
  const [w, long] = [0.074, 0.36];
  m.on(own).add(tube([[0, 0.02, 0], [0.004, -0.1, 0.014], [0, -0.24, 0.024], [-0.006, -long, 0.02]], (k) => w * (0.72 + 0.28 * soft(0, 0.4, k)), { sides: 18, rings: 26, flat: 0.32, end: 0.12 }), striped, wool);
  for (let i = 0; i < 9; i++) {
    const x = lerp(-w * 0.86, w * 0.86, i / 8);
    m.add(tube([[x - 0.006, -long + 0.006, 0.02], [x - 0.007, -long - 0.03, 0.022 + 0.004 * S(i * 4)], [x - 0.006 + 0.006 * S(i * 2), -long - 0.062, 0.02]], [0.0085, 0.0095, 0.0065], { sides: 6, rings: 6 }), i % 2 ? team : '#ffffff', 'rib');
  }
}

/** A round enamel pin with the first letter of the name. */
function pin(t: Tailor, fit: Fit, initial: string, out = 0): void {
  const turn = -0.58;
  const y = 1.165;
  const [x, , z] = onBody(fit, t.grown, turn, y, 0.004 + out);
  const rot: V3 = [-0.12, turn * 0.92, 0];
  const e = new THREE.Euler(...rot, 'YXZ');
  const q = new THREE.Quaternion().setFromEuler(e);
  const r: V3 = new THREE.Euler().setFromQuaternion(q).toArray().slice(0, 3) as V3;
  const at = (dx: number, dy: number, dz: number): V3 => new THREE.Vector3(dx, dy, dz).applyQuaternion(q).add(new THREE.Vector3(x, y, z)).toArray() as V3;
  const flat = (g: THREE.BufferGeometry) => g.rotateX(PI / 2);
  t.m.on(J.chest).add(flat(post(0.112, 0.03, 0.01, 40)), '#ffe9a8', 'gold', at(0, 0, 0.006), r);
  t.m.add(flat(post(0.095, 0.034, 0.006, 40)), t.team, { of: 'patent', rough: 0.24 }, at(0, 0, 0.008), r);
  const [l] = letters(initial.slice(0, 1).toUpperCase(), { height: 0.112, depth: 0.16, bevel: 0.03 });
  if (l) {
    const g = mergeVertices(l.geo, 1e-4);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    g.translate(-(b.min.x + b.max.x) / 2, -(b.min.y + b.max.y) / 2, -(b.min.z + b.max.z) / 2);
    t.m.add(g, '#ffffff', { of: 'patent', rough: 0.3 }, at(0, 0, 0.028), r);
  }
}

/** Something flat on the clothes, following how they curve: a pocket, a patch, a print. (u, v from −1 to 1.) */
const patch = (t: Tailor, fit: Fit, turn: number, y: number, w: number, h: number, thick: number, out: number, edge: (u: number, v: number) => [number, number] = (u, v) => [u, v]): THREE.BufferGeometry =>
  sheet((a, b) => {
    const [u, v] = edge(a * 2 - 1, b * 2 - 1);
    const yy = y + v * h;
    const near = onBody(fit, t.grown, turn, yy, 0);
    const r = Math.hypot(near[0], near[2]);
    return onBody(fit, t.grown, turn + (u * w) / r, yy, out);
  }, thick, 14, 12);

const STARS = (r: number, depth: number): THREE.BufferGeometry => plate((s) => star(s, r, 0.5), depth, 0.006);

type Cut = (t: Tailor) => Dressed;

function jeans(t: Tailor, blue = '#4a6fb4'): void {
  trousers(t, blue, 'denim', { r: 0.152, end: 0.124, low: -0.56, turnUp: { paint: mixed(blue, '#dfe8f7', 0.55), made: 'denim' } });
  const thread = '#e8a04a';
  for (const s of [-1, 1]) {
    // pockets and seams in orange thread
    t.m.on(J.body).add(tube([[s * 0.12, 0.8, 0.262], [s * 0.19, 0.745, 0.247], [s * 0.285, 0.735, 0.16]], () => 0.005, { sides: 5, rings: 14 }), thread, { of: 'rib', fine: 0.3 });
  }
}

/** A shirt front with buttons, narrow at the bottom (seen between two lapels). `half` = half its width at a height. */
function shirtFront(t: Tailor, fit: Fit, color: string, low: number, high: number, half: (y: number) => number, buttons: string | null): void {
  t.m.on(J.chest).add(sheet((u, v) => {
    const y = lerp(low, high, v);
    const [, , z] = onBody(fit, t.grown, 0, y);
    return onBody(fit, t.grown, ((u * 2 - 1) * half(y)) / z, y, 0.004 + 0.005 * Math.abs(S(u * PI * 7)) * (1 - 0.6 * v));
  }, 0.008, 30, 12), color, 'cotton');
  if (buttons) for (let k = 0; k < 3; k++) {
    const y = lerp(low + 0.07, high - 0.12, k / 2);
    const [, , z] = onBody(fit, t.grown, 0, y, 0.017);
    t.m.add(post(0.0165, 0.013, 0.004, 18).rotateX(PI / 2), buttons, 'patent', [0, y, z], [-0.06, 0, 0]);
  }
}

/** The lapels of a jacket, along the edges of the shirt front. */
function lapels(t: Tailor, fit: Fit, color: string, made: Stuff | Made, low: number, high: number, half: (y: number) => number): void {
  for (const s of [-1, 1]) {
    t.m.on(J.chest).add(sheet((u, v) => {
      const y = lerp(low, high, v);
      // broad over the chest, with a notch near the collar, and in under the scarf (not out over the shoulder)
      const wide = 0.016 + 0.105 * Math.pow(S(Math.min(1, v * 1.12) * PI * 0.62), 1.6) - (v > 0.74 && v < 0.82 ? 0.03 * (1 - Math.abs(v - 0.78) / 0.04) : 0);
      const k = s > 0 ? u : 1 - u;
      return onChestAt(fit, t.grown, s * (Math.min(0.13, half(y) - 0.012) + k * wide), y, 0.016 + 0.012 * S(k * PI));
    }, 0.012, 9, 28), color, made);
  }
}

/** A bow tie. */
function bowTie(t: Tailor, color: string, made: Stuff | Made, y = 1.262): void {
  const [, , z] = onBody('shirt', t.grown, 0, y, 0.034);
  const of = typeof made === 'string' ? made : made.of;
  t.m.on(J.chest);
  bow(t.m, color, of, [0, y, z], [-0.32, 0, 0], 0.118, 0);
}

/** A strap over a shoulder (0 = the right one), from the belt in front to the belt behind. */
function strap(t: Tailor, i: number, fit: Fit, color: string, made: Stuff | Made, o: { x?: number; low?: number; wide?: number; back?: number; out?: number } = {}): void {
  const s = i ? 1 : -1;
  const x = o.x ?? 0.17;
  const w = o.wide ?? 0.034;
  const out = o.out ?? 0.012;
  const low = o.low ?? 0.86;
  const pts: V3[] = [];
  const front = [low, 0.98, 1.1, 1.2, 1.28];
  for (const y of front) pts.push(onBody(fit, t.grown, s * Math.asin(Math.min(0.95, x / 0.32)), y, out));
  pts.push([s * (x + 0.015), 1.365 + out, 0.02]);
  for (const y of [1.26, 1.14, 1.0, o.back ?? 0.86]) pts.push(onBody(fit, t.grown, s * (PI - Math.asin(Math.min(0.95, (x - 0.03) / 0.32))), y, out));
  t.m.on(onChest).add(tube(pts, () => w, { sides: 10, rings: 46, flat: 0.2, up: [0, 0.2, 1] }), color, made);
}

/** A ring round the body that follows its shape, at a height. */
function belt(t: Tailor, fit: Fit, color: string, made: Stuff | Made, y: number, thick: number, out = 0.012, flat = 2.2): void {
  const pts: V3[] = [];
  for (let i = 0; i < 28; i++) pts.push(onBody(fit, t.grown, (i / 28) * PI * 2, y, out));
  t.m.on(onChest).add(tube(pts, () => thick, { sides: 10, rings: 72, closed: true, flat, up: [0, 1, 0] }), color, made);
}

const WARDROBE: Record<OutfitId, Cut> = {
  /** A thick knitted jumper, jeans with turn-ups and trainers. */
  striber: (t) => {
    const knit: Made = { of: 'knit', print: 'stripes', ink: '#fdf6ea', size: 0.165 };
    torso(t, 'puffy', t.main, knit);
    sleeves(t, t.main, knit, { r: 0.131, wrist: 0.096, cuff: { paint: t.main, made: 'rib', wide: 0.004, high: 0.075 } });
    // the ribbed edge
    t.m.on(J.body).add(turned([[0.318, -0.045], [0.345, -0.04], [0.356, 0], [0.352, 0.038], [0.33, 0.05]], { seg: 60, squash: 0.89 }), t.main, 'rib', [0, 0.715, 0.012]);
    jeans(t);
    shoes(t, 'sneaker', { main: t.main, toe: '#fbfbff', laces: '#ffffff', made: 'cotton' });
    return { fit: 'puffy' };
  },

  /** A superhero's suit: muscles, belt, boots, gloves and a cape. */
  helt: (t) => {
    const suit: Made = { of: 'satin', rough: 0.42 };
    torso(t, 'tight', t.main, suit);
    sleeves(t, t.main, suit, { r: 0.122, wrist: 0.086, folds: 0.35 });
    trousers(t, t.main, suit, { r: 0.138, end: 0.098, folds: 0.3, wide: 0.97 });
    const gold = '#ffc93c';
    // trunks on the outside, as it should be
    t.m.on(J.body).add(seat(1.05), (x, y, z, c) => void c.set(y > 0.62 + 1.5 * Math.max(0, Math.abs(x) - 0.12) ? t.dark : t.main), suit);
    t.m.add(turned([[0.31, -0.036], [0.331, -0.03], [0.336, 0], [0.331, 0.03], [0.31, 0.036]], { seg: 56, squash: 0.89 }), gold, { of: 'leather', rough: 0.4 }, [0, 0.825, 0.012]);
    for (const a of [-2.4, -1.75, -1.05, 1.05, 1.75, 2.4]) t.m.add(block(0.07, 0.062, 0.035, 0.012), times(gold, 0.82), 'leather', [S(a) * 0.342, 0.825, C(a) * 0.305 + 0.012], [0, a, 0]);
    t.m.add(post(0.062, 0.03, 0.008, 36).rotateX(PI / 2), '#ffe08a', 'gold', [0, 0.825, 0.322]);
    t.m.add(STARS(0.044, 0.02), t.main, 'patent', [0, 0.825, 0.34]);
    // a flash of lightning on the chest (the pin sits next to it)
    const [ex, , ez] = onBody('tight', t.grown, 0.13, 1.09, 0.012);
    t.m.on(J.chest).add(plate((s) => {
      const p: [number, number][] = [[0.03, 0.13], [-0.075, -0.012], [-0.012, -0.012], [-0.04, -0.13], [0.078, 0.03], [0.014, 0.03], [0.058, 0.13]];
      p.forEach(([a, b], i) => (i ? s.lineTo(a, b) : s.moveTo(a, b)));
    }, 0.026, 0.007), gold, { of: 'patent', rough: 0.26 }, [ex, 1.08, ez], [-0.04, 0.16, 0]);
    // gloves and boots with points
    for (const i of [0, 1]) {
      t.m.on(J.fore[i]).add(turned([[0.086, -0.44], [0.1, -0.42], [0.108, -0.36], [0.122, -0.3], [0.13, -0.285], [0.118, -0.284]], { seg: 28, fn: (a, y) => 1 + 0.05 * soft(-0.34, -0.29, y) * (1 + C(a * 2)) }), gold, { of: 'leather', rough: 0.42 });
      t.m.on(J.shin[i]).add(turned([[0.1, -0.62], [0.106, -0.5], [0.12, -0.38], [0.134, -0.33], [0.124, -0.328], [0.112, -0.35]], { seg: 30, fn: (a, y) => 1 + 0.03 * soft(-0.4, -0.33, y) * (1 + C(a)) }), gold, { of: 'leather', rough: 0.42 });
    }
    shoes(t, 'boot', { main: gold, sole: times(gold, 0.45), made: { of: 'leather', rough: 0.42 }, thick: 0.03 });
    return { fit: 'tight', glove: { paint: gold, made: { of: 'leather', rough: 0.45 } }, cape: { color: t.team, lining: times(t.main, 0.8) } };
  },
  /** The jacket for the last night of the year: sequins, silk lapels and a golden bow tie. */
  glimmer: (t) => {
    const sequins: Made = { of: 'sequin' };
    torso(t, 'shirt', t.main, sequins);
    sleeves(t, t.main, sequins, { folds: 0.6, cuff: { paint: '#ffffff', made: 'cotton', high: 0.05, wide: -0.002 } });
    const black = '#17151f';
    const cut: LegCut = { r: 0.142, end: 0.108 };
    trousers(t, black, { of: 'satin', rough: 0.45 }, cut);
    for (const i of [0, 1]) {
      // a stripe of sequins down the side of each leg, and gold cufflinks
      t.m.on(onLeg(i)).add(legStripe(cut, i, 0.5), t.main, sequins);
      t.m.on(J.fore[i]).add(ball(0.014, 12, 10), '#ffd76a', 'gold', [(i ? 1 : -1) * 0.106, -0.425, 0.0]);
    }
    const half = (y: number) => 0.02 + Math.max(0, y - 0.8) * 0.3;
    shirtFront(t, 'shirt', '#ffffff', 0.8, 1.36, half, '#17151f');
    lapels(t, 'shirt', black, { of: 'satin', rough: 0.24 }, 0.79, 1.375, half);
    bowTie(t, '#ffd23f', 'gold');
    t.m.on(J.chest).add(post(0.02, 0.018, 0.005, 20).rotateX(PI / 2), black, 'patent', [0.03, 0.8, onBody('shirt', t.grown, 0.1, 0.8, 0.012)[2]]);
    // a handkerchief in the breast pocket, on the side without the pin
    for (const [a, h] of [[0.5, 0.05], [0.58, 0.06], [0.66, 0.045]]) t.m.add(spike(0.026, h, 4), '#ffffff', 'satin', onBody('shirt', t.grown, a, 1.2 + h * 0.3, 0.012), [0, a, 0], [1, 1, 0.4]);
    shoes(t, 'smart', { main: '#ffcf4a', sole: '#17151f', made: { of: 'gold', rough: 0.26 }, thick: 0.026 });
    return { fit: 'shirt', scarf: 'satin', pin: 0.024 };
  },

  /** A dinner jacket with silk lapels, a waistcoat, and a flower in the buttonhole. */
  smoking: (t) => {
    const black = '#1a1a26';
    const cloth: Made = { of: 'cotton', fine: 1.3 };
    torso(t, 'shirt', black, cloth);
    sleeves(t, black, cloth, { folds: 0.8, cuff: { paint: '#ffffff', made: 'cotton', high: 0.05, wide: -0.002 } });
    const cut: LegCut = { r: 0.142, end: 0.108 };
    trousers(t, black, cloth, cut);
    const half = (y: number) => 0.024 + Math.max(0, y - 0.82) * 0.34;
    shirtFront(t, 'shirt', '#ffffff', 0.8, 1.36, half, '#1a1a26');
    lapels(t, 'shirt', '#0f0f18', { of: 'satin', rough: 0.2 }, 0.81, 1.375, half);
    bowTie(t, t.main, 'satin');
    // the sash round the waist, in the chosen colour
    t.m.on(onChest).add(patch(t, 'shirt', 0, 0.812, 0.14, 0.045, 0.012, 0.012), t.main, { of: 'satin', rough: 0.3 });
    for (const y of [0.79, 0.812, 0.834]) t.m.add(tube([onBody('shirt', t.grown, -0.42, y, 0.018), onBody('shirt', t.grown, 0, y, 0.022), onBody('shirt', t.grown, 0.42, y, 0.018)], () => 0.006, { sides: 6, rings: 16 }), times(t.main, 0.85), 'satin');
    // a rose, and a silk handkerchief
    const at = onBody('shirt', t.grown, 0.52, 1.225, 0.026);
    for (let k = 0; k < 9; k++) {
      const a = k * 2.4;
      const r = 0.004 + k * 0.0032;
      t.m.on(J.chest).add(ball(0.017, 12, 8), k % 2 ? t.main : t.light, 'velvet', [at[0] + C(a) * r, at[1] + S(a) * r, at[2] + 0.012 - k * 0.0012], [0, 0.5, a], [1, 0.55, 0.8]);
    }
    t.m.add(ball(0.026, 12, 8), '#2f9e4f', 'cotton', [at[0] + 0.02, at[1] - 0.024, at[2] - 0.004], [0, 0.5, 0.7], [1, 0.5, 0.25]);
    for (const i of [0, 1]) {
      t.m.on(J.fore[i]).add(ball(0.0135, 12, 10), t.main, 'gem', [(i ? 1 : -1) * 0.104, -0.425, 0]);
      t.m.on(onLeg(i)).add(legStripe(cut, i, 0.24), '#0c0c14', { of: 'satin', rough: 0.2 });
    }
    shoes(t, 'smart', { main: '#14141c', sole: '#0b0b10', made: 'patent', thick: 0.026, laces: '#2a2a36' });
    return { fit: 'shirt', scarf: 'satin', pin: 0.024 };
  },

  /** A dotted dress with puffed sleeves, a wide skirt with lace under it, and a big bow at the back. */
  kjole: (t) => {
    const dots: Made = { of: 'satin', rough: 0.55, print: 'dots', ink: '#ffffff', size: 0.105 };
    torso(t, 'tight', t.main, dots);
    t.m.on(J.body);
    // the skirt: folds that get deeper towards the hem
    const fold = (depth: number, n: number, off = 0) => (a: number, y: number) => 1 + depth * soft(0.84, 0.46, y) * S(a * n + off);
    t.m.add(turned([[0.588, 0.455], [0.602, 0.462], [0.592, 0.485], [0.525, 0.6], [0.425, 0.74], [0.335, 0.85], [0.28, 0.885]], { seg: 132, rows: 6, squash: 0.95, fn: fold(0.052, 14) }), t.main, dots, [0, 0, 0.01]);
    // … and inside it, tulle and lace
    t.m.add(turned([[0.36, 0.74], [0.5, 0.56], [0.575, 0.458]], { seg: 110, rows: 4, squash: 0.95, fn: fold(0.05, 14) }), t.light, 'cotton', [0, 0, 0.01]);
    for (const [r, y, d] of [[0.578, 0.43, 0.075], [0.545, 0.415, 0.09]]) t.m.add(turned([[r - 0.016, y - 0.012], [r - 0.004, y - 0.018], [r + 0.008, y - 0.012], [r - 0.012, y + 0.03], [r - 0.09, y + 0.075]], { seg: 150, rows: 4, squash: 0.95, fn: (a, h) => 1 + d * 0.5 * S(a * 24 + r * 90) * soft(y + 0.07, y - 0.01, h) }), '#fffafd', { of: 'cotton', fine: 0.7 }, [0, 0, 0.01]);
    belt(t, 'tight', t.light, 'satin', 0.875, 0.021, 0.016, 2.3);
    bow(t.m.on(J.body), t.light, 'satin', [0, 0.87, onBody('tight', t.grown, PI, 0.87, 0.05)[2]], [0.1, PI, 0], 0.27, 1.15);
    // puffed sleeves, bare arms and a lace glove at the wrist
    for (const i of [0, 1]) {
      t.m.on(J.arm[i]).add(turned([[0.108, -0.235], [0.128, -0.215], [0.168, -0.15], [0.182, -0.07], [0.158, 0.02], [0.09, 0.075], [0, 0.085]], { seg: 60, fn: (a, y) => 1 + 0.045 * S(a * 11) * soft(0.09, 0.0, y) }), t.main, dots);
      t.m.add(turned([[0.1, -0.258], [0.12, -0.262], [0.124, -0.238], [0.108, -0.222]], { seg: 48, fn: (a) => 1 + 0.03 * S(a * 16) }), '#fffafd', 'cotton');
      t.m.on(onArm(i)).add(tube([[0, -0.1, 0], [0, -0.25, 0], [0, -0.36, 0], [0, -0.46, 0]], [0.088, 0.083, 0.076, 0.064], { sides: 20, rings: 18 }), t.skin, 'skin');
      t.m.on(J.fore[i]).add(ring(0.07, 0.014, 30, 10), t.light, 'bone', [0, -0.425, 0], [PI / 2, 0, 0]);
      for (let k = 0; k < 10; k++) t.m.add(ball(0.0135, 10, 8), '#fffaf0', 'bone', [S(k * 0.628) * 0.075, -0.425, C(k * 0.628) * 0.075]);
      // white tights
      t.m.on(onLeg(i)).add(tube([[0, 0.0, 0], [0, -0.3, 0], [0, -0.45, -0.004], [0, -0.62, 0]], [0.118, 0.098, 0.092, 0.07], { sides: 20, rings: 22 }), '#fff6fa', { of: 'knit', fine: 2.2 });
      const o: V3 = [0, (i ? 1 : -1) * 0.13, 0];
      t.m.on(J.shin[i]).add(tube([[-0.082, -G + 0.12, 0.02], [0, -G + 0.176, 0.055], [0.082, -G + 0.12, 0.02]], () => 0.016, { sides: 8, rings: 16, flat: 0.5, up: [0, 1, 0.5] }), t.main, 'patent', [0, 0, 0], o);
      t.m.add(ball(0.02, 14, 10), '#fffaf0', 'bone', [(i ? 1 : -1) * 0.082, -G + 0.13, 0.03]);
    }
    t.m.on(J.body).add(seat(0.82), '#fff6fa', 'cotton');
    // the collar, and three pearl buttons
    for (const s of [-1, 1]) t.m.on(J.chest).add(sheet((u, v) => {
      const a = s * (0.06 + (s > 0 ? u : 1 - u) * 0.95);
      const y = 1.33 - v * (0.1 - 0.05 * (s > 0 ? u : 1 - u)) + 0.02 * (s > 0 ? u : 1 - u);
      return onBody('tight', t.grown, a, y, 0.014 + 0.012 * v);
    }, 0.012, 14, 8), '#fffafd', 'cotton');
    for (const y of [1.17, 1.09, 1.01]) t.m.add(ball(0.0185, 14, 10), '#fffaf0', 'bone', onBody('tight', t.grown, 0.06, y, 0.012));
    shoes(t, 'smart', { main: t.main, sole: times(t.main, 0.4), made: 'patent', thick: 0.026 });
    return { fit: 'tight', scarf: 'satin' };
  },

  /** A space suit with bellows at the joints, a box of buttons on the chest, and a pack with air on the back. */
  rumdragt: (t) => {
    const white = '#eef1f8';
    const cloth: Made = { of: 'cotton', rough: 0.7, fine: 0.8 };
    torso(t, 'puffy', white, cloth);
    sleeves(t, white, cloth, { r: 0.138, wrist: 0.108, folds: 0.6 });
    trousers(t, white, cloth, { r: 0.158, end: 0.132, folds: 0.6, wide: 1.05 });
    const grey = '#8f9ab6';
    for (const i of [0, 1]) {
      // rubber bellows at elbows and knees
      for (let k = 0; k < 4; k++) {
        t.m.on(onArm(i)).add(ring(0.112, 0.017, 34, 9), k % 2 ? '#c6cede' : grey, 'rubber', [0, -0.205 - k * 0.029, 0], [PI / 2, 0, 0]);
        t.m.on(onLeg(i)).add(ring(0.134, 0.019, 36, 9), k % 2 ? '#c6cede' : grey, 'rubber', [0, -0.278 - k * 0.032, 0], [PI / 2, 0, 0]);
      }
      t.m.on(J.arm[i]).add(ring(0.132, 0.017, 36, 9), t.main, 'patent', [0, -0.1, 0], [PI / 2, 0, 0]);
      t.m.on(J.fore[i]).add(turned([[0.104, -0.455], [0.121, -0.45], [0.124, -0.435], [0.118, -0.43], [0.124, -0.425], [0.121, -0.405], [0.104, -0.4]], { seg: 34, rows: 2 }), '#d6dcea', 'steel');
      t.m.on(J.shin[i]).add(ring(0.138, 0.018, 36, 9), t.main, 'patent', [0, -0.47, 0], [PI / 2, 0, 0]);
    }
    // the flag on the shoulder
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      const flag = (w: number, h: number, dz: number, dy: number, color: string, out: number) => t.m.on(J.arm[i]).add(sheet((u, v) => {
        const a = s * (PI / 2) + (s > 0 ? -1 : 1) * ((u - 0.5) * w + dz) * 7.4 * (s > 0 ? 1 : 1);
        return [S(a) * (0.137 + out), -0.175 + (v - 0.5) * h + dy, C(a) * (0.137 + out)];
      }, 0.005, 10, 4), color, 'cotton');
      flag(0.12, 0.075, 0, 0, '#d8142f', 0.002);
      flag(0.12, 0.014, 0, 0, '#ffffff', 0.006);
      flag(0.014, 0.075, 0.022, 0, '#ffffff', 0.006);
    }
    belt(t, 'puffy', t.main, 'rubber', 0.82, 0.02, 0.008, 2);
    // the box on the chest
    const z = onBody('puffy', t.grown, 0.2, 1.0, 0)[2];
    t.m.on(J.chest).add(block(0.27, 0.17, 0.09, 0.025), '#d9dfec', 'plastic', [0.06, 0.985, z + 0.025], [-0.05, 0.08, 0]);
    t.m.add(block(0.115, 0.072, 0.02, 0.008), '#12324a', 'patent', [0.0, 1.01, z + 0.071], [-0.05, 0.08, 0]);
    for (let k = 0; k < 6; k++) t.m.add(block(0.01, 0.014 + 0.036 * Math.abs(S(k * 1.9)), 0.006, 0.002), '#4dffc3', 'glow', [-0.04 + k * 0.016, 0.995 + 0.018 * Math.abs(S(k * 1.9)), z + 0.083], [-0.05, 0.08, 0]);
    for (const [x, y, c] of [[0.085, 1.028, '#ff4b5c'], [0.125, 1.028, '#ffd02e'], [0.085, 0.988, '#4ce0a0'], [0.125, 0.988, '#4aa8ff']] as const) t.m.add(post(0.0135, 0.02, 0.004, 16).rotateX(PI / 2), c, 'glow', [x, y, z + 0.069]);
    t.m.add(post(0.026, 0.024, 0.006, 24).rotateX(PI / 2), '#2f3850', 'rubber', [-0.015, 0.94, z + 0.069]);
    t.m.add(block(0.006, 0.026, 0.008, 0.002), '#ffffff', 'plastic', [-0.012, 0.944, z + 0.084], [0, 0, -0.5]);
    // hoses from the box round to the pack
    for (const s of [-1, 1]) {
      const p: V3[] = [[0.06 + s * 0.12, 0.96, z + 0.035], [s * 0.3 + 0.03, 0.9, 0.24], onBody('puffy', t.grown, s * 1.55, 0.95, 0.045), onBody('puffy', t.grown, s * 2.4, 1.02, 0.06)];
      t.m.on(onChest).add(tube(p, (k) => 0.021 + 0.004 * S(k * 90), { sides: 10, rings: 70 }), s > 0 ? t.main : grey, 'rubber');
    }
    t.m.on(J.chest).add(block(0.5, 0.56, 0.23, 0.07, 5), '#e3e8f2', 'plastic', [0, 1.1, -0.42]);
    t.m.add(block(0.36, 0.17, 0.03, 0.02), t.main, 'plastic', [0, 1.19, -0.54]);
    for (const s of [-1, 1]) {
      t.m.add(pill(0.066, 0.32, 20), '#cfd7e6', 'steel', [s * 0.19, 1.09, -0.56]);
      t.m.add(post(0.036, 0.05, 0.008, 20), t.main, 'patent', [s * 0.19, 1.34, -0.55]);
      strap(t, s > 0 ? 1 : 0, 'puffy', '#b9c3d8', 'rubber', { x: 0.2, low: 0.95, wide: 0.03, back: 1.1 });
    }
    t.m.on(J.chest).add(ring(0.05, 0.014, 26, 10), '#ffd02e', 'patent', [0, 1.02, -0.55]);
    t.m.add(turned([[0.265, -0.03], [0.31, -0.026], [0.318, 0], [0.31, 0.026], [0.265, 0.03]], { seg: 56 }), '#d6dcea', 'steel', [0, 1.37, 0.0]);
    shoes(t, 'moon', { main: white, sole: '#4a556f', made: cloth, thick: 0.05 });
    return { fit: 'puffy', glove: { paint: t.main, made: { of: 'rubber', rough: 0.6 } } };
  },

  /** A soft dinosaur: belly plates, spikes down the back, claws, and a tail that wags. */
  dino: (t) => {
    const skin: Made = { of: 'scales', fine: 0.8 };
    torso(t, 'long', t.main, skin);
    sleeves(t, t.main, skin, { r: 0.13, wrist: 0.108, folds: 0.7 });
    trousers(t, t.main, skin, { r: 0.162, end: 0.14, folds: 0.7, wide: 1.06, low: -0.6 });
    // the belly, plate by plate
    for (let k = 0; k < 7; k++) {
      const y = 0.72 + k * 0.083;
      const w = 0.215 * Math.sqrt(Math.max(0.1, 1 - ((y - 0.93) / 0.42) ** 2));
      t.m.on(onChest).add(patch(t, 'long', 0, y, w, 0.05, 0.026, 0.008, (u, v) => [u * (1 - 0.16 * v * v), v - 0.22 * (1 - u * u) + 0.12]), k % 2 ? mixed(t.light, '#fff2c0', 0.45) : mixed(t.light, '#fff2c0', 0.7), { of: 'rubber', rough: 0.6 });
    }
    // spots on the shoulders and the sides
    const rnd = chance(5);
    for (let k = 0; k < 13; k++) {
      const a = (rnd() < 0.5 ? -1 : 1) * lerp(1.0, 2.5, rnd());
      const y = lerp(0.76, 1.26, rnd());
      const r = 0.022 + rnd() * 0.026;
      t.m.add(ball(r, 16, 10), t.dark, 'felt', onBody('long', t.grown, a, y, 0.0), [0, a, 0], [1, 1, 0.28]);
    }
    // spikes, from the neck down to the tail
    const horn = (x: number, y: number, z: number, h: number, lean: number) => t.m.add(turned([[0.0, 0, 1], [h * 0.42, 0.0], [h * 0.4, h * 0.2], [h * 0.22, h * 0.62], [0.012, h * 0.98], [0, h]], { seg: 20, squash: 1.35 }), (_x, _y, _z, c) => void c.set('#ffcf3a'), { of: 'bone', rough: 0.5 }, [x, y, z], [lean, 0, 0], [0.42, 1, 1]);
    for (let k = 0; k < 6; k++) {
      const y = 1.35 - k * 0.112;
      const p = onBody('long', t.grown, PI, Math.max(0.72, y), -0.02);
      t.m.on(onChest);
      horn(0, y, p[2], 0.17 - k * 0.006, -1.15 - k * 0.07);
    }
    // the tail: three joints, each a little later than the one before
    const first = J.own + t.limbs.length;
    // (`up`: how much each of them bends when one sits on it, so that it stands up behind the back)
    const wag = (gain: number, late: number, sweep: number, up: number) => (o: THREE.Object3D, w: Wind) => {
      const u = o.userData as { x?: number; a?: number };
      u.a ??= o.rotation.x;
      const to = S(w.t * (2.1 + Math.min(5, w.speed)) - late) * sweep * (1 + Math.min(1.2, w.speed * 0.25)) - w.z * gain;
      u.x = (u.x ?? 0) + (to - (u.x ?? 0)) * (1 - Math.exp(-w.dt * 9));
      o.rotation.set(u.a - w.x * gain * 0.5 * (w.sits ? 0.3 : 1) + (w.sits ? up : 0), w.sits ? u.x * 0.6 : u.x, 0);
    };
    t.limbs.push({ on: J.body, at: [0, 0.8, -0.2], rot: [0, 0, 0], move: wag(1.2, 0, 0.12, 1.95) });
    t.limbs.push({ on: first, at: [0, -0.24, -0.34], move: wag(1.5, 0.7, 0.2, -0.7) });
    t.limbs.push({ on: first + 1, at: [0, -0.08, -0.3], move: wag(1.7, 1.4, 0.3, -0.9) });
    const along = [0, 0.34, 0.68, 1];
    const path = (k: number): V3 => {
      const p = new THREE.CatmullRomCurve3([[0, 0.02, 0.06], [0, -0.1, -0.16], [0, -0.24, -0.34], [0, -0.32, -0.64], [0, -0.24, -0.92], [0, -0.1, -1.08]].map((q) => new THREE.Vector3(...(q as V3)))).getPoint(k);
      return [p.x, p.y, p.z];
    };
    const list = Array.from({ length: 13 }, (_, i) => path(i / 12));
    const off: V3[] = [[0, 0, 0], [0, 0.24, 0.34], [0, 0.32, 0.64]];
    for (let part = 0; part < 3; part++) {
      // (three pieces that share their ends; the balls between them hide the joint)
      const [a, b] = [along[part], along[part + 1]];
      const pts = list.filter((_, i) => i / 12 >= a - 0.09 && i / 12 <= b + 0.09).map((p): V3 => [p[0], p[1] + off[part][1], p[2] + off[part][2]]);
      const r = (k: number) => 0.25 * Math.pow(1 - lerp(a, b, k) * 0.94, 0.9) + 0.012;
      t.m.on(first + part).add(tube(pts, r, { sides: 22, rings: 18, up: [0, 1, 0] }), t.main, skin);
      for (const k of [0.2, 0.55, 0.85]) {
        const q = lerp(a, b, k);
        const p = path(q);
        const s = 0.15 * (1 - q * 0.55);
        horn(0, p[1] + off[part][1] + r(k) * 0.82, p[2] + off[part][2] - 0.02, s, -0.55 + q * 0.5);
      }
    }
    // claws on the feet
    shoes(t, 'paw', { main: t.main, made: skin });
    for (const i of [0, 1]) for (const [x, z] of [[-0.087, 0.262], [0, 0.297], [0.087, 0.262]]) t.m.on(J.shin[i]).add(turned([[0, 0, 1], [0.026, 0.0], [0.02, 0.03], [0, 0.062]], { seg: 14 }), '#fff6de', 'bone', [x + (i ? 1 : -1) * 0.035, -G + 0.045, z - 0.01], [1.35, 0, 0]);
    return { fit: 'long', glove: { paint: t.main, made: { of: 'felt', fine: 1 } } };
  },

  /** Butterfly: a shimmering top, a skirt of petals, and big wings that beat. */
  vinger: (t) => {
    const [a, b] = [new THREE.Color(t.main), new THREE.Color(t.light)];
    const shimmer: Made = { of: 'glitter', fine: 0.9 };
    torso(t, 'tight', (_x, y, _z, c) => void c.copy(a).lerp(b, soft(0.7, 1.4, y)), shimmer);
    sleeves(t, t.light, { of: 'satin', rough: 0.5 }, { r: 0.118, wrist: 0.082, folds: 0.5, cuff: { paint: t.main, made: 'satin', high: 0.04 } });
    trousers(t, t.dark, { of: 'satin', rough: 0.5 }, { r: 0.13, end: 0.09, folds: 0.4, low: -0.6, wide: 0.94 });
    // petals round the waist, two rows
    for (const [n, long, y, out, off] of [[9, 0.27, 0.83, 0.3, 0], [9, 0.2, 0.85, 0.36, 0.5]] as const) {
      for (let k = 0; k < n; k++) {
        const ang = ((k + off) / n) * PI * 2;
        const root = onBody('tight', t.grown, ang, y, 0.0);
        t.m.on(J.body).add(sheet((u, v) => {
          const w = 0.115 * Math.pow(S(Math.min(1, 0.22 + v * 0.8) * PI), 0.7);
          const x = (u * 2 - 1) * w;
          const o = 0.02 + v * long * Math.sin(out * 2.6) - 0.05 * v * v;
          const d = -v * long * 0.9 + 0.03 * S(v * PI);
          return [root[0] + S(ang) * o + C(ang) * x, root[1] + d, root[2] + C(ang) * o - S(ang) * x + (x * x * -1.2) * C(ang)];
        }, 0.01, 8, 12), off ? t.main : t.light, { of: 'satin', rough: 0.45 });
      }
    }
    belt(t, 'tight', '#ffd76a', 'gold', 0.855, 0.013, 0.02, 1.4);
    for (const k of [-0.36, 0, 0.36]) t.m.add(new THREE.OctahedronGeometry(0.026, 1), k ? t.main : '#fff2b8', 'gem', onBody('tight', t.grown, k, 0.855, 0.035));
    // the wings: thick at the root, thin at the edge, with veins and spots that shine
    for (const s of [-1, 1]) {
      const own = J.own + t.limbs.length;
      const flap = (o: THREE.Object3D, w: Wind) => {
        const u = o.userData as { f?: number };
        u.f = (u.f ?? 0) + w.dt * (4.5 + Math.min(11, w.speed * 1.4));
        o.rotation.y = s * (0.46 + S(u.f) * 0.4);
        o.rotation.z = s * S(u.f + 0.8) * 0.05;
      };
      const at: V3 = [s * 0.07, 1.17, onBody('tight', t.grown, PI, 1.17, 0.0)[2] - 0.015];
      t.limbs.push({ on: J.chest, at, rot: [0, s * 0.5, 0], move: flap });
      // (the lower ones are folded away when one sits: there's no room for them in a seat)
      t.limbs.push({ on: J.chest, at, rot: [0, s * 0.5, 0], move: (o, w) => {
        flap(o, w);
        o.scale.setScalar(w.sits ? 1e-4 : 1);
      } });
      const wing = (outline: V3[], z: number) => {
        const curve = new THREE.CatmullRomCurve3(outline.map((p) => new THREE.Vector3(...p)), true, 'centripetal');
        const N = 34;
        const M = 9;
        const inner = new THREE.Color('#ffffff').lerp(b, 0.45);
        const dark = new THREE.Color(t.main).multiplyScalar(0.16);
        const pt = (u: number, r: number): V3 => {
          const p = curve.getPoint(u);
          return [s * p.x * r, p.y * r, z - 0.05 * r * r + 0.022 * S(r * PI)];
        };
        // (from the root out to the edge: a fan)
        const g = sheet((u, v) => pt(s > 0 ? u : 1 - u, 0.02 + v * 0.98), 0.012, N * 2, M);
        t.m.add(g, (x, y, _z, c) => {
          const [px, py] = [x * s, y];
          const ang = Math.atan2(py, px);
          // how far out towards the edge, in this direction
          let far = 1e9;
          for (let i = 0; i < 48; i++) {
            const p = curve.getPoint(i / 48);
            const d = Math.abs(Math.atan2(p.y, p.x) - ang);
            if (d < 0.12) far = Math.min(far, Math.hypot(px, py) / Math.max(0.05, Math.hypot(p.x, p.y)));
          }
          const q = far > 5 ? 0.5 : far;
          c.copy(inner).lerp(a, soft(0.12, 0.62, q)).lerp(dark, soft(0.8, 0.88, q));
        }, { of: 'glitter', fine: 1.2, metal: 0.1 });
        for (let i = 0; i < 6; i++) {
          const u = lerp(0.12, 0.88, i / 5);
          const q: V3[] = [0.1, 0.4, 0.7, 0.94].map((r) => {
            const p = pt(u, r);
            return [p[0], p[1], p[2] + 0.008];
          });
          for (const f of [0, -0.016]) t.m.add(tube(q.map((p): V3 => [p[0], p[1], p[2] + f]), (k) => 0.0075 * (1 - 0.6 * k), { sides: 5, rings: 10 }), '#1c1226', 'satin');
        }
      };
      t.m.on(own);
      wing([[0, 0, 0], [0.12, 0.42, 0], [0.42, 0.74, 0], [0.74, 0.72, 0], [0.86, 0.46, 0], [0.7, 0.2, 0], [0.4, 0.03, 0]], 0);
      t.m.on(own + 1);
      wing([[0, 0, 0], [0.32, 0.0, 0], [0.62, -0.12, 0], [0.66, -0.4, 0], [0.5, -0.6, 0], [0.34, -0.52, 0], [0.16, -0.26, 0]], -0.014);
      for (const [x, y, r] of [[0.72, 0.5, 0.04], [0.6, 0.62, 0.028], [0.78, 0.37, 0.022], [0.54, -0.42, 0.036], [0.6, -0.27, 0.022], [0.44, 0.66, 0.018]]) t.m.on(own + (y < 0 ? 1 : 0)).add(ball(r, 18, 10), '#fff8dc', 'glow', [s * x, y, -0.03 - 0.035 * (x * x + y * y)], [0, 0, 0], [1, 1, 0.5]);
    }
    shoes(t, 'smart', { main: t.light, sole: t.dark, made: shimmer, thick: 0.024 });
    for (const i of [0, 1]) bow(t.m.on(J.shin[i]), t.main, 'satin', [0, -G + 0.13, 0.13], [-0.6, 0, 0], 0.075, 0);
    return { fit: 'tight', scarf: 'satin' };
  },

  /** A flyer: leather jacket with a woolly collar, a harness, and two tanks with fire under them. */
  jetpack: (t) => {
    const hide = mixed(t.main, '#5a3a22', 0.18);
    torso(t, 'puffy', hide, 'leather');
    sleeves(t, hide, 'leather', { r: 0.131, wrist: 0.094, folds: 1.2, cuff: { paint: times(hide, 0.55), made: 'rib', wide: 0.004, high: 0.07 } });
    trousers(t, '#3b3f56', 'cotton', { r: 0.15, end: 0.118 });
    t.m.on(J.body).add(turned([[0.318, -0.045], [0.345, -0.04], [0.356, 0], [0.352, 0.038], [0.33, 0.05]], { seg: 60, squash: 0.89 }), times(hide, 0.55), 'rib', [0, 0.715, 0.012]);
    // wool on the collar, turned down over the shoulders
    t.m.on(J.chest).add(tube(Array.from({ length: 15 }, (_, i): V3 => {
      const a = lerp(0.3, PI * 2 - 0.3, i / 14);
      return [S(a) * 0.3, 1.355 - 0.035 * Math.max(0, C(a)), C(a) * 0.262 + 0.01];
    }), (k, a) => (0.062 + 0.012 * S(k * PI)) * (1 + 0.08 * S(k * 150 + a * 3) * S(a * 5 + k * 40)), { sides: 20, rings: 110, up: [0, 1, 0] }), '#fff3dc', { of: 'felt', fine: 1 });
    // the zip, and pockets
    const zip: V3[] = [0.74, 0.86, 1.0, 1.15, 1.3].map((y) => onBody('puffy', t.grown, 0.0, y, 0.008));
    t.m.on(onChest).add(tube(zip, () => 0.013, { sides: 8, rings: 60, flat: 0.5 }), '#d9dfec', { of: 'rib', metal: 0.9, rough: 0.35, fine: 0.7 });
    t.m.add(block(0.022, 0.06, 0.012, 0.005), '#ffd76a', 'gold', onBody('puffy', t.grown, 0.0, 1.16, 0.026));
    for (const s of [-1, 1]) {
      t.m.add(patch(t, 'puffy', s * 0.62, 0.87, 0.075, 0.012, 0.014, 0.012), times(hide, 0.6), 'leather');
      // wool on the collar
      strap(t, s > 0 ? 1 : 0, 'puffy', '#2b2f45', { of: 'denim', fine: 1.3 }, { x: 0.215, low: 0.84, wide: 0.036, back: 0.95 });
      const p = onBody('puffy', t.grown, s * 0.72, 1.07, 0.028);
      t.m.on(J.chest).add(block(0.085, 0.055, 0.02, 0.012), '#d9dfec', 'steel', p, [0, s * 0.66, 0]);
    }
    belt(t, 'puffy', '#2b2f45', { of: 'denim', fine: 1.3 }, 0.83, 0.02, 0.012, 2);
    t.m.on(J.chest).add(block(0.1, 0.07, 0.03, 0.012), '#ffd76a', 'gold', onBody('puffy', t.grown, 0, 0.83, 0.03));
    // the tanks
    for (const s of [-1, 1]) {
      const at: V3 = [s * 0.165, 1.08, -0.465];
      t.m.add(turned([[0, -0.3, 1], [0.1, -0.3], [0.138, -0.26], [0.146, -0.2], [0.146, 0.14], [0.13, 0.22], [0.07, 0.31], [0.02, 0.35], [0, 0.355]], { seg: 40, rows: 4 }), (_x, y, _z, c) => void c.set(y > 1.23 ? '#ff4b4b' : y > 1.2 ? '#ffffff' : '#dfe5f0'), { of: 'steel', rough: 0.24 }, at);
      for (const y of [-0.17, 0.08]) t.m.add(ring(0.148, 0.011, 40, 8), '#7b86a0', 'steel', [at[0], at[1] + y, at[2]], [PI / 2, 0, 0]);
      // the nozzle, black inside
      t.m.add(turned([[0.112, -0.44], [0.12, -0.435], [0.092, -0.36], [0.075, -0.32], [0.09, -0.29]], { seg: 32 }), '#4a5068', 'steel', at);
      t.m.add(turned([[0.06, -0.33], [0.108, -0.438]], { seg: 28 }), '#16131c', 'matt', at);
      // fins
      t.m.add(plate((q) => {
        q.moveTo(0, 0.1);
        q.quadraticCurveTo(0.1, 0.02, 0.13, -0.17);
        q.lineTo(0, -0.11);
        q.closePath();
      }, 0.02, 0.006, 8), '#ff4b4b', 'patent', [s * 0.3, 1.0, -0.47], [0, s < 0 ? PI : 0, 0]);
      const f = new Model();
      f.add(turned([[0, -0.4], [0.03, -0.3], [0.066, -0.16], [0.078, -0.06], [0.05, 0]], { seg: 20 }), '#ff7a18', 'glow');
      f.add(turned([[0, -0.27], [0.02, -0.2], [0.042, -0.1], [0.048, -0.03], [0.02, 0.0]], { seg: 16 }), '#ffe9a0', 'glow', [0, 0, -0.034]);
      t.parts.push({ model: f, at: [at[0], 0.655, at[2]], move: (o, w) => o.scale.set(1, 0.42 + 0.2 * S(w.t * 31 + s) * S(w.t * 17) + Math.min(1.15, w.speed * 0.13), 1) });
    }
    t.m.add(block(0.2, 0.34, 0.12, 0.03), '#5b647e', 'plastic', [0, 1.08, -0.41]);
    t.m.add(post(0.052, 0.03, 0.008, 28).rotateX(PI / 2), '#ffffff', 'plastic', [0, 1.17, -0.478]);
    t.m.add(block(0.006, 0.04, 0.008, 0.002), '#ff2a3c', 'plastic', [0.008, 1.182, -0.497], [0, 0, -0.6]);
    t.m.add(tube([[-0.06, 1.38, -0.42], [0, 1.44, -0.43], [0.06, 1.38, -0.42]], () => 0.017, { sides: 9, rings: 14 }), '#2b2f45', 'rubber');
    shoes(t, 'sneaker', { main: '#6a4326', sole: '#2a1c14', laces: '#e8d2ae', thick: 0.044 });
    return { fit: 'puffy', pin: 0.024, glove: { paint: times(hide, 0.5), made: 'leather' } };
  },

  /** Dungarees with brass buttons, orange stitching, a tool in the pocket – and a checked shirt. */
  overall: (t) => {
    const plaid: Made = { of: 'cotton', print: 'tartan', ink: '#fff3d6', size: 0.17 };
    torso(t, 'shirt', t.main, plaid);
    // sleeves rolled up to the elbow
    for (const i of [0, 1]) {
      t.m.on(onArm(i)).add(tube([[0, -0.005, 0], [0, -0.1, 0], [0, -0.21, 0]], [0.126, 0.122, 0.12], { sides: 24, rings: 14, end: 0 }), t.main, plaid);
      t.m.on(J.arm[i]).add(turned([[0.108, -0.235], [0.134, -0.232], [0.14, -0.2], [0.136, -0.17], [0.118, -0.162]], { seg: 34, rows: 4 }), t.main, plaid);
      t.m.on(onArm(i)).add(tube([[0, -0.12, 0], [0, -0.25, 0], [0, -0.36, 0], [0, -0.46, 0]], [0.09, 0.086, 0.078, 0.066], { sides: 20, rings: 18 }), t.skin, 'skin');
    }
    const blue = '#3f63a8';
    const pale = mixed(blue, '#dfe8f7', 0.45);
    const thread = '#f0a23c';
    trousers(t, blue, 'denim', { r: 0.156, end: 0.13, low: -0.56, wide: 1.06, turnUp: { paint: pale, made: 'denim' } });
    // the lower part lies outside the shirt
    t.m.on(onChest).add(sheet((u, v) => onBody('shirt', t.grown, (u - 0.5) * PI * 2, lerp(0.7, 0.925, v), 0.014), 0.012, 60, 8), blue, 'denim');
    const bib = (u: number, v: number): [number, number] => [u * (1 - 0.14 * (v * 0.5 + 0.5)), v];
    t.m.add(patch(t, 'shirt', 0, 1.02, 0.19, 0.125, 0.014, 0.018, bib), blue, 'denim');
    t.m.add(patch(t, 'shirt', 0, 1.0, 0.1, 0.07, 0.012, 0.03), pale, 'denim');
    const seam = (pts: V3[]) => t.m.add(tube(pts, () => 0.0052, { sides: 5, rings: pts.length * 9 }), thread, { of: 'rib', fine: 0.3 });
    const on = (x: number, y: number, out: number): V3 => {
      const [, , z] = onBody('shirt', t.grown, 0, y);
      return onBody('shirt', t.grown, x / z, y, out);
    };
    seam([on(-0.158, 1.13, 0.027), on(0, 1.13, 0.027), on(0.158, 1.13, 0.027)]);
    seam([on(-0.158, 1.13, 0.027), on(-0.165, 1.03, 0.027), on(-0.176, 0.92, 0.027)]);
    seam([on(0.158, 1.13, 0.027), on(0.165, 1.03, 0.027), on(0.176, 0.92, 0.027)]);
    seam([on(-0.092, 1.055, 0.039), on(0.092, 1.055, 0.039)]);
    seam([on(-0.09, 1.05, 0.039), on(-0.086, 0.95, 0.039), on(0, 0.936, 0.039), on(0.086, 0.95, 0.039), on(0.09, 1.05, 0.039)]);
    for (let k = 0; k < 2; k++) {
      const s = k ? 1 : -1;
      strap(t, k, 'shirt', blue, 'denim', { x: 0.15, low: 1.12, wide: 0.036, back: 0.9, out: 0.022 });
      const p = on(s * 0.142, 1.115, 0.04);
      t.m.on(J.chest).add(ring(0.032, 0.009, 24, 8), '#ffcf5a', 'gold', p, [0, s * 0.4, 0]);
      t.m.add(post(0.021, 0.018, 0.005, 20).rotateX(PI / 2), '#ffcf5a', 'gold', p, [0, s * 0.4, 0]);
      for (const y of [0.76, 0.84]) t.m.on(J.body).add(post(0.018, 0.014, 0.004, 18).rotateX(PI / 2), '#ffcf5a', 'gold', onBody('shirt', t.grown, s * 1.36, y, 0.026), [0, s * 1.36, 0]);
      seam([onBody('shirt', t.grown, s * 0.42, 0.91, 0.028), onBody('shirt', t.grown, s * 0.62, 0.82, 0.028), onBody('shirt', t.grown, s * 1.05, 0.795, 0.028)]);
      // patches on the knees
      t.m.on(J.knee[k]).add(sheet((u, v) => {
        const a = (u - 0.5) * 1.35;
        return [S(a) * 0.149, -0.33 + (v - 0.5) * 0.15, C(a) * 0.149];
      }, 0.012, 10, 8), k ? t.main : pale, k ? plaid : 'denim');
      for (let q = 0; q < 6; q++) t.m.add(block(0.005, 0.022, 0.006, 0.002), thread, 'cotton', [S(-0.55 + q * 0.22) * 0.157, -0.33 + 0.075, C(-0.55 + q * 0.22) * 0.157]);
    }
    // a spanner and a pencil in the pocket
    t.m.on(J.chest).add(block(0.026, 0.13, 0.012, 0.005), '#dfe5f0', 'steel', on(0.035, 1.09, 0.045), [-0.1, 0, -0.12]);
    t.m.add(ring(0.027, 0.0105, 22, 8, PI * 1.55), '#dfe5f0', 'steel', on(0.045, 1.168, 0.046), [-0.1, 0, 0.9]);
    t.m.add(post(0.0085, 0.1, 0.002, 6), '#ffb52e', 'plastic', on(-0.045, 1.085, 0.045), [-0.1, 0, 0.1]);
    t.m.add(spike(0.0085, 0.024, 8), '#f3d9ae', 'wood', on(-0.05, 1.147, 0.045), [-0.1, 0, 0.1]);
    shoes(t, 'sneaker', { main: '#b8763a', sole: '#3a2417', laces: '#fff0cf', thick: 0.046 });
    return { fit: 'shirt', pin: 0.03 };
  },

  /** A knight: hammered plates over chain mail, and a coat of arms. */
  ridder: (t) => {
    const steel = '#cfd7e6';
    const plates: Made = { of: 'hammered', rough: 0.27 };
    torso(t, 'tight', steel, plates);
    sleeves(t, '#b4bdd0', 'mail', { r: 0.12, wrist: 0.09, folds: 0.3 });
    trousers(t, '#b4bdd0', 'mail', { r: 0.142, end: 0.108, folds: 0.3 });
    // a ridge down the breastplate, and gold along the edges
    t.m.on(onChest).add(tube([0.86, 0.98, 1.1, 1.22, 1.3].map((y) => onBody('tight', t.grown, 0.0, y, 0.0)), () => 0.017, { sides: 10, rings: 26, flat: 0.8 }), steel, plates);
    belt(t, 'tight', '#7a4a2a', 'leather', 0.845, 0.02, 0.014, 2);
    t.m.on(J.body).add(ring(0.04, 0.012, 28, 10), '#ffcf5a', 'gold', onBody('tight', t.grown, 0, 0.845, 0.035), [0, 0, 0], [1.15, 1, 1]);
    // a short skirt of plates
    for (const [row, y, r] of [[0, 0.785, 0.335], [1, 0.715, 0.362]] as const) {
      for (let k = 0; k < 12; k++) {
        const a = ((k + row * 0.5) / 12) * PI * 2;
        t.m.add(block(0.17, 0.095, 0.02, 0.01), row ? steel : '#e3e9f4', plates, [S(a) * r, y, C(a) * r * 0.9 + 0.01], [0.16 * C(a), a, 0]);
        t.m.add(ball(0.0105, 10, 8), '#ffcf5a', 'gold', [S(a) * (r + 0.014), y + 0.026, C(a) * (r + 0.014) * 0.9 + 0.01]);
      }
    }
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      // shoulders: three plates on top of each other
      for (let k = 0; k < 3; k++) {
        t.m.on(J.arm[i]).add(turned([[0.166 - k * 0.012, -0.03], [0.178 - k * 0.012, -0.022], [0.174 - k * 0.012, 0.03], [0.138 - k * 0.012, 0.088], [0.07, 0.122], [0, 0.13]], { seg: 40 }), k === 0 ? '#eef2fa' : steel, plates, [s * 0.012, 0.022 - k * 0.064, 0], [0, 0, s * -0.16]);
        t.m.add(ring(0.171 - k * 0.012, 0.0075, 40, 7), '#ffcf5a', 'gold', [s * 0.012, -0.004 - k * 0.064, 0], [PI / 2, s * 0.16, 0]);
      }
      // elbow and knee cops
      t.m.on(J.elbow[i]).add(ball(0.118, 26, 16), '#e3e9f4', plates, [0, -0.25, -0.012], [0, 0, 0], [1.02, 0.72, 1.05]);
      t.m.add(ring(0.112, 0.012, 34, 8), '#ffcf5a', 'gold', [0, -0.25, -0.01], [PI / 2, 0, 0]);
      t.m.on(J.fore[i]).add(turned([[0.092, -0.45], [0.106, -0.445], [0.104, -0.4], [0.112, -0.34], [0.12, -0.3], [0.11, -0.298]], { seg: 34 }), steel, plates);
      t.m.add(turned([[0.1, -0.47], [0.13, -0.465], [0.128, -0.43], [0.106, -0.42]], { seg: 34 }), '#e3e9f4', plates);
      t.m.on(J.knee[i]).add(ball(0.142, 28, 18), '#e3e9f4', plates, [0, -0.33, 0.01], [0, 0, 0], [1, 0.72, 1.08]);
      t.m.add(turned([[0, 0, 1], [0.036, 0], [0.03, 0.02], [0, 0.034]], { seg: 20 }), '#ffcf5a', 'gold', [0, -0.33, 0.155], [PI / 2, 0, 0]);
      t.m.on(J.leg[i]).add(turned([[0.142, -0.26], [0.15, -0.255], [0.154, -0.16], [0.158, -0.08], [0.146, -0.076]], { seg: 34 }), steel, plates);
      t.m.on(J.shin[i]).add(turned([[0.112, -0.6], [0.124, -0.595], [0.126, -0.5], [0.132, -0.41], [0.12, -0.405]], { seg: 34 }), steel, plates);
      t.m.add(ring(0.124, 0.008, 36, 7), '#ffcf5a', 'gold', [0, -0.595, 0], [PI / 2, 0, 0]);
    }
    // the shield on the chest, with a lion's paw … no: a star
    const p = onBody('tight', t.grown, 0.42, 1.09, 0.02);
    const shield = (w: number, h: number, d: number) => plate((q) => {
      q.moveTo(-w, h);
      q.quadraticCurveTo(0, h * 1.18, w, h);
      q.lineTo(w, 0);
      q.quadraticCurveTo(w * 0.9, -h * 0.85, 0, -h * 1.35);
      q.quadraticCurveTo(-w * 0.9, -h * 0.85, -w, 0);
      q.closePath();
    }, d, 0.007, 10);
    t.m.on(J.chest).add(shield(0.092, 0.09, 0.028), '#ffcf5a', 'gold', p, [-0.08, 0.42, 0]);
    t.m.add(shield(0.077, 0.075, 0.03), t.main, { of: 'patent', rough: 0.25 }, [p[0] + 0.003, p[1], p[2] + 0.005], [-0.08, 0.42, 0]);
    t.m.add(STARS(0.04, 0.02), '#ffffff', 'patent', [p[0] + 0.01, p[1] - 0.004, p[2] + 0.024], [-0.08, 0.42, 0]);
    shoes(t, 'smart', { main: steel, sole: '#6a748c', made: plates, thick: 0.026, scale: 1.2 });
    for (const i of [0, 1]) for (let k = 0; k < 3; k++) t.m.on(J.shin[i]).add(tube([[-0.092 + k * 0.004, -G + 0.045, 0.1 + k * 0.045], [0, -G + 0.128 - k * 0.012, 0.115 + k * 0.045], [0.092 - k * 0.004, -G + 0.045, 0.1 + k * 0.045]], () => 0.008, { sides: 6, rings: 14 }), '#eef2fa', 'steel', [0, 0, 0], [0, (i ? 1 : -1) * 0.13, 0]);
    return { fit: 'tight', glove: { paint: steel, made: { of: 'hammered', rough: 0.3 } } };
  },

  /** A thick hooded sweater with a pocket in front, joggers with a stripe, and high trainers. */
  hoodie: (t) => {
    const fleece: Made = { of: 'felt', rough: 0.95 };
    torso(t, 'puffy', t.main, fleece);
    sleeves(t, t.main, fleece, { r: 0.138, wrist: 0.1, folds: 1.3, cuff: { paint: t.dark, made: 'rib', wide: 0.002, high: 0.085 } });
    t.m.on(J.body).add(turned([[0.318, -0.05], [0.345, -0.045], [0.354, 0], [0.352, 0.04], [0.33, 0.052]], { seg: 60, squash: 0.89 }), t.dark, 'rib', [0, 0.712, 0.012]);
    // the hood, lying on the back with its lining showing
    t.m.on(J.chest).add(tube(Array.from({ length: 13 }, (_, i): V3 => {
      const a = lerp(-2.62, 2.62, i / 12) + PI;
      return [S(a) * 0.29, 1.37 + 0.055 * C(a - PI) - 0.03, C(a) * 0.265 - 0.02];
    }), (k) => 0.06 + 0.055 * S(k * PI), { sides: 20, rings: 48, up: [0, 1, 0] }), t.main, fleece);
    t.m.add(sheet((u, v) => {
      const a = PI + (u - 0.5) * 2.5;
      const r = 0.2 + v * 0.2 * C((u - 0.5) * 2.3);
      return [S(a) * r, 1.41 - 0.02 * v - 0.24 * v * v * C((u - 0.5) * 2.2), C(a) * r - 0.03 - 0.05 * v];
    }, 0.05, 22, 12), t.main, fleece);
    // the pocket, with a slant on each side
    t.m.on(onChest).add(patch(t, 'puffy', 0, 0.845, 0.21, 0.085, 0.024, 0.012, (u, v) => [u * (1 - 0.32 * Math.max(0, v * 0.9 + 0.1)), v]), times(t.main, 0.86), fleece);
    for (const s of [-1, 1]) {
      // cords with metal ends
      const a = s * 0.27;
      t.m.on(J.chest).add(tube([onBody('puffy', t.grown, a * 1.1, 1.31, 0.02), onBody('puffy', t.grown, a, 1.22, 0.034), onBody('puffy', t.grown, a * 0.92, 1.11 - (s > 0 ? 0.03 : 0), 0.03)], () => 0.0125, { sides: 8, rings: 22 }), '#ffffff', { of: 'rib', fine: 1.4 });
      const e = onBody('puffy', t.grown, a * 0.92, 1.085 - (s > 0 ? 0.03 : 0), 0.03);
      t.m.add(post(0.0145, 0.045, 0.004, 14), '#d9dfec', 'steel', e, [-0.08, 0, 0]);
      const eye = onBody('puffy', t.grown, a * 1.1, 1.3, 0.018);
      t.m.add(ring(0.02, 0.007, 20, 7), '#d9dfec', 'steel', eye, [-0.4, a, 0]);
    }
    // a big star on the chest, sewn on
    const p = onBody('puffy', t.grown, 0.02, 1.03, 0.014);
    t.m.add(STARS(0.078, 0.022), t.light, 'velvet', p, [-0.05, 0.02, 0.12]);
    const cut: LegCut = { r: 0.156, end: 0.12, folds: 1.3, low: -0.55 };
    trousers(t, '#3a3f58', fleece, cut);
    for (const i of [0, 1]) {
      t.m.on(J.shin[i]).add(turned([[0.098, -0.6], [0.118, -0.6], [0.124, -0.57], [0.12, -0.535], [0.104, -0.53]], { seg: 30 }), '#2a2e44', 'rib');
      for (const k of [-0.16, 0.16]) t.m.on(onLeg(i)).add(legStripe(cut, i, 0.14, k), t.main, 'cotton');
    }
    shoes(t, 'sneaker', { main: t.main, toe: '#fbfbff', laces: '#ffffff', made: 'cotton', thick: 0.046 });
    return { fit: 'puffy' };
  },
};

export interface Suit {
  model: Model;
  parts: Part[];
  limbs: Limb[];
  dressed: Dressed;
}

/** Everything one has on, from the neck down. */
export function dress(o: { look: Look; grown: boolean; main: string; team: string; skin: string; initial: string }): Suit {
  const t: Tailor = {
    m: new Model(), parts: [], limbs: [], look: o.look, grown: o.grown, main: o.main, team: o.team, skin: o.skin,
    dark: times(o.main, 0.5),
    light: mixed(o.main, '#ffffff', 0.55),
  };
  const dressed = WARDROBE[o.look.outfit](t);
  scarf(t, dressed.scarf ?? 'knit');
  if (o.initial) pin(t, dressed.fit, o.initial, dressed.pin);
  // the light doesn't get in under the arms, under the scarf or between the legs
  return { model: t.m, parts: t.parts, limbs: t.limbs, dressed };
}

/** One hand (0 = the right one), in the space of the arm. */
export function handModel(i: number, grip: Grip, skin: string, d: Dressed): Model {
  const m = new Model();
  const g = d.glove;
  const pale = new THREE.Color(skin);
  const pink = pale.clone().multiply(new THREE.Color(1, 0.86, 0.82));
  const paint: Paint = g ? g.paint : (_x, y, _z, c) => void c.copy(pale).lerp(pink, soft(-0.56, -0.68, y) * 0.7);
  m.add(hand(grip), paint, g ? g.made : 'skin', [0, -0.462, 0], [0, i ? -0.25 : 0.25, 0], [(i ? -1 : 1) * 1.06, 1.06, 1.06]);
  return m;
}
