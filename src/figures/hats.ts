import * as THREE from 'three';
import { bow, swing, type Cover } from './hair.ts';
import type { ExtraId, HatId } from './looks.ts';
import { Clay } from '../engine/gfx/clay.ts';
import { ball, block, chance, dome, line, lock, onHead, pill, plate, post, ring, scalp, sheet, smoothed, soft, spike, star, tube, turned } from './sculpt.ts';
import { Model, type Made, type Part, type Stuff, type V3, type Wind } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What one can have on one's head. Everything is placed from the middle of the
//  head: the forehead is 0.41 in front of it, the top 0.455 above it. What moves
//  by itself is a part of its own.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const S = Math.sin;
const C = Math.cos;
const lerp = THREE.MathUtils.lerp;

export interface HatCtx {
  team: string;
  main: string;
  hair: string;
  grown: boolean;
}

/** What each hat does to the hair under it (null = nothing). */
export const COVER: Record<HatId, Cover | null> = {
  none: null, fest: { r: 0.235, y: 0.415 }, raket: { r: 0.262, y: 0.42 }, kransekage: { r: 0.32, y: 0.42 }, krone: 0.25, viking: 0.17, trold: 0.2, pirat: 0.15, propel: 0.16, astro: null, kok: 0.2,
  enhjorning: null, kat: null, kanin: null, hojhat: 0.2, cowboy: 0.19, horebof: null, bae: { r: 0.34, y: 0.34 }, kage: { r: 0.35, y: 0.395 }, blomster: null, ufo: null, and: { r: 0.32, y: 0.38 },
};

type Hatter = (m: Model, parts: Part[], c: HatCtx) => void;
const times = (a: THREE.ColorRepresentation, k: number): string => `#${new THREE.Color(a).multiplyScalar(k).getHexString()}`;
const mixed = (a: THREE.ColorRepresentation, b: THREE.ColorRepresentation, k: number): string => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;
const V = (p: V3): THREE.Vector3 => new THREE.Vector3(...p);
const GOLD = '#ffc93a';

/** Turn something that stands up so that it points this way (`spin` = round itself). */
function aim(to: V3, spin = 0): V3 {
  const up = new THREE.Vector3(0, 1, 0);
  const q = new THREE.Quaternion().setFromUnitVectors(up, V(to).normalize()).multiply(new THREE.Quaternion().setFromAxisAngle(up, spin));
  const e = new THREE.Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z];
}
/** Straight out from the head at a place on it. */
const away = (p: V3): V3 => V(p).normalize().toArray() as V3;

/** A strip along a path, so wide here and there, and hollow in front: ears, petals, leaves, feathers, ribbons. */
function leaf(path: V3[], width: (t: number) => number, o: { cup?: number; thick?: number; side?: V3; nu?: number; nv?: number } = {}): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(path.map(V), false, 'centripetal');
  const side = V(o.side ?? [1, 0, 0]).normalize();
  const [t, x, n] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  return sheet((u, v) => {
    const p = curve.getPoint(v);
    curve.getTangent(v, t);
    x.copy(side).addScaledVector(t, -side.dot(t)).normalize();
    n.crossVectors(x, t);
    const w = width(v);
    const k = u * 2 - 1;
    return p.addScaledVector(x, k * w).addScaledVector(n, (o.cup ?? 0) * w * k * k).toArray() as V3;
  }, o.thick ?? 0.012, o.nu ?? 8, o.nv ?? 12);
}

/** A flat thing with any outline (its distance from the middle, by the angle from the top), bulging in the middle. */
const disc = (outline: (a: number) => [number, number], bulge: number, thick: number, seg = 44): THREE.BufferGeometry =>
  sheet((u, v) => {
    const [x, y] = outline(u * PI * 2);
    const r = 0.02 + v * 0.98;
    return [x * r, y * r, bulge * (1 - r * r)];
  }, thick, seg, 7);
/** … and a frame round it. */
const frame = (outline: (a: number) => [number, number], thick: number, seg = 60, n = 40): THREE.BufferGeometry =>
  tube(Array.from({ length: n }, (_, i): V3 => {
    const [x, y] = outline((i / n) * PI * 2);
    return [x, y, 0];
  }), () => thick, { closed: true, sides: 10, rings: seg, up: [0, 0, 1] });

/** Wrap something flat round the head: x becomes the way round. */
function wrapped(g: THREE.BufferGeometry, r: number): THREE.BufferGeometry {
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const [a, d] = [p.getX(i) / r, r + p.getZ(i)];
    p.setXYZ(i, S(a) * d, p.getY(i), C(a) * d);
  }
  return smoothed(g);
}

/** Lots of thin shiny strips, all pointing outwards. */
function tinsel(m: Model, spots: [V3, V3][], long: number, colors: string[], seed = 3): void {
  const rnd = chance(seed);
  spots.forEach(([at, n], i) => {
    const d = new THREE.Vector3(n[0] + (rnd() - 0.5) * 1.1, n[1] + (rnd() - 0.5) * 1.1, n[2] + (rnd() - 0.5) * 1.1).normalize();
    const l = long * (0.65 + rnd() * 0.7);
    m.add(spike(0.0088, l, 4), colors[i % colors.length], { of: 'gold', rough: 0.22 }, [at[0] + d.x * l * 0.45, at[1] + d.y * l * 0.45, at[2] + d.z * l * 0.45], aim([d.x, d.y, d.z], rnd() * 3));
  });
}
/** Points spread evenly on a ball. */
const spread = (at: V3, r: number, n: number): [V3, V3][] =>
  Array.from({ length: n }, (_, i): [V3, V3] => {
    const y = 1 - (2 * (i + 0.5)) / n;
    const q = Math.sqrt(1 - y * y);
    const d: V3 = [S(i * 2.39996) * q, y, C(i * 2.39996) * q];
    return [[at[0] + d[0] * r, at[1] + d[1] * r, at[2] + d[2] * r], d];
  });

/** A band over the head from ear to ear. */
function band(m: Model, color: THREE.ColorRepresentation, made: Stuff | Made, o: { out?: number; thick?: number; flat?: number; lean?: number; ends?: number } = {}): void {
  const p: V3[] = [];
  const e = o.ends ?? 1.5;
  for (let i = 0; i <= 18; i++) {
    const a = lerp(-e, e, i / 18);
    const z = o.lean ?? 0.12;
    const d = new THREE.Vector3(S(a), C(a), z).normalize();
    p.push(scalp(Math.atan2(d.x, d.z), Math.asin(d.y), o.out ?? 0.085));
  }
  m.add(tube(p, () => o.thick ?? 0.026, { sides: 12, rings: 48, flat: o.flat ?? 0.5, up: [1, 0, 0] }), color, made);
}

/** Flowers stand up from the middle of their stalk; r = how big they are. */
function daisy(r: number, petals: string, middle: string, n = 11): Model {
  const m = new Model();
  for (let i = 0; i < n; i++) {
    const a = (i / n) * PI * 2;
    m.add(ball(1, 9, 6), i % 2 ? petals : times(petals, 0.93), 'cotton', [S(a) * r * 0.62, r * (0.1 + 0.05 * (i % 2)), C(a) * r * 0.62], [0.24 * C(a), a, -0.24 * S(a)], [r * 0.2, r * 0.07, r * 0.44]);
  }
  m.add(ball(r * 0.3, 14, 9), middle, { of: 'cake', rough: 0.9 }, [0, r * 0.16, 0], [0, 0, 0], [1, 0.6, 1]);
  return m;
}
function rose(r: number, color: string): Model {
  const m = new Model();
  const c = new THREE.Color(color);
  for (let k = 0; k < 5; k++) {
    const q = r * (1 - k * 0.185);
    const top = r * (0.5 + k * 0.085);
    m.add(turned([[q * 0.2, 0], [q * 0.72, top * 0.22], [q, top * 0.72], [q * 0.99, top], [q * 0.9, top * 0.98], [q * 0.78, top * 0.6]], { seg: 26, rows: 2, fn: (a, y) => 1 + (0.1 * S(a * (k > 2 ? 2 : 3) + k * 1.9) + 0.03 * S(a * 7 + k)) * soft(0.1, 0.8, y / top) }), `#${c.clone().multiplyScalar(1 - k * 0.09).getHexString()}`, 'velvet');
  }
  m.add(ball(r * 0.24, 10, 8), times(color, 0.6), 'velvet', [0, r * 0.7, 0]);
  return m;
}
function tulip(r: number, color: string): Model {
  const m = new Model();
  for (let k = 0; k < 2; k++) m.add(turned([[0, 0], [r * 0.5, r * 0.06], [r * 0.72, r * 0.5], [r * 0.62, r * 1.05], [r * (0.66 - k * 0.1), r * 1.3], [r * 0.5, r * 1.1], [r * 0.5, r * 0.5]], { seg: 30, rows: 2, fn: (a, y) => 1 + 0.16 * C(a * 3 + k * PI) * soft(r * 0.3, r * 1.2, y) }), k ? times(color, 0.82) : color, 'satin');
  return m;
}
/** The Danish flag on a stick. */
function flag(size: number): Model {
  const m = new Model();
  m.add(post(size * 0.045, size * 1.9, 0.001, 8), '#f3dcae', 'wood', [0, size * 0.95, 0]);
  const cloth = (x0: number, x1: number, y0: number, y1: number, color: string, thick: number) => m.add(sheet((u, v) => {
    const x = lerp(x0, x1, u) * size;
    return [x, size * (1.12 + lerp(y0, y1, v) * 0.72), 0.09 * x * S(x * 9 / size + 0.6)];
  }, thick, 10, 4), color, 'paper');
  cloth(0.03, 1.0, 0, 1, '#d8122c', 0.006);
  cloth(0.03, 1.0, 0.42, 0.58, '#ffffff', 0.01);
  cloth(0.33, 0.46, 0, 1, '#ffffff', 0.01);
  return m;
}

const HATS: Record<Exclude<HatId, 'none'>, Hatter> = {
  /** A cap sewn from eight pieces, with a propeller that spins. */
  propel: (m, parts, c) => {
    const side = line([[0, 0.462], [0.06, 0.466], [0.14, 0.452], [0.245, 0.405], [0.325, 0.32], [0.375, 0.2], [0.392, 0.08], [0.394, 0]]);
    for (let i = 0; i < 8; i++) {
      // each piece bulges a little between the seams (but not down at the band: it would show through)
      m.add(sheet((u, v) => {
        const a = ((i + u) / 8) * PI * 2;
        const y = 0.394 * S(v * PI * 0.5);
        const r = (v > 0.999 ? 0.002 : side(y)) * (1 + 0.022 * S(u * PI) * soft(0.1, 0.45, v));
        return [S(a) * r, y, C(a) * r * 0.97];
      }, 0.012, 9, 14), ['#ff4757', '#ffd32a', '#2ed573', '#1e90ff'][i % 4], 'cotton', [0, 0.15, -0.02], [-0.13, 0, 0]);
      const a = (i / 8) * PI * 2;
      const p = ([[0.464, 0.0], [0.466, 0.06], [0.455, 0.14], [0.408, 0.245], [0.322, 0.327], [0.2, 0.378], [0.06, 0.396]] as const).map(([r, y]): V3 => [S(a) * r, y, C(a) * r * 0.97]);
      m.add(tube(p, () => 0.0065, { sides: 6, rings: 22 }), '#fff7e6', { of: 'rib', fine: 0.4 }, [0, 0.15, -0.02], [-0.13, 0, 0]);
    }
    // the band and the peak
    m.add(turned([[0.452, -0.035], [0.473, -0.03], [0.478, 0], [0.472, 0.03], [0.452, 0.034]], { seg: 64, squash: 0.97 }), c.team, 'cotton', [0, 0.16, -0.02], [-0.13, 0, 0]);
    m.add(sheet((u, v) => {
      const a = (u - 0.5) * 2.05;
      const r = 0.45 + v * 0.235 * Math.pow(C(a * 0.76), 0.7);
      return [S(a) * r, 0.018 - 0.035 * v * v - 0.055 * (1 - C(a)) * (0.5 + v), C(a) * r * 0.97];
    }, 0.022, 30, 10), c.team, 'cotton', [0, 0.16, -0.02], [-0.2, 0, 0]);
    m.add(post(0.045, 0.03, 0.012, 28), '#fff7e6', 'plastic', [0, 0.545, -0.072], [-0.13, 0, 0]);
    m.add(post(0.014, 0.1, 0.004, 14), '#e8edf5', 'steel', [0, 0.595, -0.078], [-0.13, 0, 0]);
    const p = new Model();
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * PI * 2;
      const col = ['#ff4757', '#ffd32a', '#1e90ff'][i];
      p.add(sheet((u, v) => {
        const r = 0.02 + u * 0.27;
        const w = (0.022 + 0.05 * Math.sqrt(S(Math.min(1, u * 0.86 + 0.12) * PI))) * (v * 2 - 1);
        const tilt = 0.5;
        const [x, z, y] = [r, w * C(tilt), w * S(tilt)];
        return [x * C(a) + z * S(a), y, z * C(a) - x * S(a)];
      }, 0.014, 16, 6), col, 'plastic');
    }
    p.add(ball(0.034, 20, 14), '#ffd32a', 'gold', [0, 0.01, 0], [0, 0, 0], [1, 0.8, 1]);
    parts.push({ model: p, at: [0, 0.65, -0.085], rot: [-0.13, 0, 0], move: (o, w) => (o.rotation.y += w.dt * (4 + Math.min(26, w.speed * 4.5))) });
  },

  /** A royal crown: gold, jewels, red velvet and white fur. */
  krone: (m, _p, c) => {
    const y = 0.285;
    const r = 0.345;
    const at = (a: number, rr: number, h: number): V3 => [S(a) * rr, y + h, C(a) * rr - 0.02];
    // fur with black spots
    const rnd = chance(4);
    m.add(turned([[r - 0.045, -0.04], [r + 0.02, -0.052], [r + 0.052, -0.015], [r + 0.042, 0.035], [r - 0.02, 0.045]], { seg: 72, fn: (a, h) => 1 + 0.014 * S(a * 19 + h * 60) + 0.01 * S(a * 41) }), '#fffdf8', { of: 'felt', fine: 1 }, [0, y - 0.02, -0.02]);
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * PI * 2 + rnd() * 0.1;
      m.add(ball(0.013, 10, 8), '#1b1720', 'felt', at(a, r + 0.047, -0.03 + 0.02 * S(i * 2.4)), [0, a, 0], [0.75, 1.7, 0.5]);
    }
    // the ring
    m.add(turned([[r - 0.014, 0.03], [r + 0.012, 0.032], [r + 0.018, 0.045], [r + 0.008, 0.055], [r + 0.008, 0.125], [r + 0.018, 0.135], [r + 0.012, 0.148], [r - 0.014, 0.15]], { seg: 72, rows: 2 }), '#ffc93a', 'gold', [0, y, -0.02]);
    const gems = ['#ff1f4b', '#22c8ff', '#27e08a', '#c55bff'];
    const n = 8;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      const g = gems[i % 4];
      m.add(new THREE.OctahedronGeometry(0.036, 1), g, 'gem', at(a, r + 0.014, 0.09), [0, a, 0], [1, 1.12, 0.55]);
      m.add(ring(0.038, 0.007, 24, 8), '#ffe08a', 'gold', at(a, r + 0.012, 0.09), [0, a, 0], [1, 1.12, 1]);
      const b = a + PI / n;
      m.add(ball(0.014, 12, 10), '#fff8ee', 'bone', at(b, r + 0.014, 0.09));
      // points: a tall one over each jewel, a low one between
      const tall = i % 2 === 0;
      m.add(plate((s) => {
        const [w, h] = [tall ? 0.082 : 0.062, tall ? 0.205 : 0.12];
        s.moveTo(-w, 0);
        s.quadraticCurveTo(-w * 0.52, h * 0.42, -w * 0.22, h * 0.62);
        s.quadraticCurveTo(-w * 0.9, h * 0.72, -w * 0.42, h * 0.86);
        s.quadraticCurveTo(-w * 0.12, h * 0.86, 0, h);
        s.quadraticCurveTo(w * 0.12, h * 0.86, w * 0.42, h * 0.86);
        s.quadraticCurveTo(w * 0.9, h * 0.72, w * 0.22, h * 0.62);
        s.quadraticCurveTo(w * 0.52, h * 0.42, w, 0);
        s.closePath();
      }, 0.026, 0.008, 6), '#ffc93a', 'gold', at(a, r + 0.012, 0.14), [0.1, a, 0]);
      m.add(ball(tall ? 0.026 : 0.02, 16, 12), tall ? '#fff8ee' : '#ffe08a', tall ? 'bone' : 'gold', at(a, r + (tall ? 0.034 : 0.026), tall ? 0.365 : 0.275));
    }
    // velvet inside, and two bows of gold over it
    m.add(turned([[0.335, 0.1], [0.342, 0.17], [0.31, 0.25], [0.2, 0.305], [0.08, 0.3], [0, 0.29]], { seg: 64, fn: (a, h) => 1 + 0.045 * S(a * 8) * soft(0.12, 0.24, h) }), '#c4122f', 'velvet', [0, y, -0.02]);
    for (const a of [0, PI / 2]) {
      const p: V3[] = [];
      for (let i = 0; i <= 12; i++) {
        const q = (i / 12) * PI;
        const rr = C(q) * (0.345 + 0.025 * S(q * 2) ** 2);
        p.push([S(a) * rr, y + 0.13 + 0.225 * Math.pow(S(q), 0.72) - 0.02 * Math.exp(-((q - PI / 2) ** 2) * 30), C(a) * rr - 0.02]);
      }
      m.add(tube(p, () => 0.021, { sides: 10, rings: 40, flat: 0.55, up: [C(a), 0, -S(a)] }), '#ffc93a', 'gold');
      for (let i = 2; i < 11; i++) m.add(ball(0.0125, 10, 8), '#fff8ee', 'bone', [p[i][0] * 1.0, p[i][1] + 0.021, (p[i][2] + 0.02) * 1.0 - 0.02]);
    }
    m.add(ball(0.05, 24, 18), '#2f7bff', 'gem', [0, y + 0.385, -0.02]);
    m.add(ring(0.051, 0.008, 30, 8), '#ffe08a', 'gold', [0, y + 0.385, -0.02], [PI / 2, 0, 0]);
    m.add(STAR(0.05), '#ffe08a', 'gold', [0, y + 0.47, -0.02]);
    void c;
  },
  /** The hat for the last night of the year: a shiny cone with tinsel, a pompom and curly ribbons. */
  fest: (m, parts, c) => {
    const g = new Model();
    g.add(turned([[0.205, -0.004], [0.232, 0], [0.17, 0.14], [0.105, 0.29], [0.048, 0.42], [0.012, 0.505]], { seg: 60, rows: 4 }), c.main, { of: 'patent', rough: 0.32, print: 'spiral', ink: '#ffffff', size: 0.24 });
    const metal = ['#ffd84a', '#ffffff', c.team];
    tinsel(g, Array.from({ length: 74 }, (_, i): [V3, V3] => {
      const a = i * 0.0849;
      return [[S(a) * 0.226, 0.006, C(a) * 0.226], [S(a), 0.15, C(a)]];
    }), 0.075, metal, 5);
    g.add(ball(0.03, 12, 8), GOLD, 'gold', [0, 0.51, 0]);
    tinsel(g, spread([0, 0.51, 0], 0.022, 60), 0.1, metal, 9);
    for (const [a, y, r] of [[0.5, 0.17, 0.036], [-0.75, 0.29, 0.028], [2.3, 0.2, 0.036], [3.9, 0.3, 0.028], [-0.25, 0.06, 0.028]]) {
      const q = 0.232 - y * 0.44;
      g.add(STAR(r), GOLD, 'gold', [S(a) * q, y, C(a) * q], [-0.42 * C(a), a, 0]);
    }
    const lean: V3 = [-0.05, 0, -0.13];
    m.take(g, [0.035, 0.43, -0.01], lean);
    // a thin elastic under the chin
    m.add(tube([[0.24, 0.42, 0.02], [0.43, 0.2, 0.03], [0.462, -0.05, 0.06], [0.36, -0.3, 0.1], [0, -0.445, 0.11], [-0.36, -0.3, 0.1], [-0.462, -0.05, 0.06], [-0.41, 0.2, 0.03], [-0.18, 0.42, 0.02]], () => 0.005, { sides: 5, rings: 50 }), '#ffffff', 'cotton');
    // curly ribbons from the top
    const tip = V([0, 0.5, 0]).applyEuler(new THREE.Euler(...lean)).add(new THREE.Vector3(0.035, 0.43, -0.01));
    const r = new Model();
    [c.team, '#ffffff', GOLD, c.main].forEach((color, i) => {
      const a0 = i * 1.62 + 0.5;
      r.add(leaf(Array.from({ length: 22 }, (_, k): V3 => {
        const t = k / 21;
        const out = 0.05 + 0.17 * Math.pow(t, 0.7);
        const w = 0.028 * soft(0.05, 0.3, t);
        return [S(a0) * out + S(t * 20 + i) * w, 0.05 * S(t * 3) - t * 0.34, C(a0) * out + C(t * 20 + i) * w];
      }), (t) => 0.0125 * (1 - 0.5 * t), { thick: 0.004, side: [0, 1, 0.3], nu: 2, nv: 44 }), color, color === GOLD ? 'gold' : 'satin');
    });
    parts.push({ model: r, at: [tip.x, tip.y, tip.z], move: swing(1.3, 6) });
  },

  /** A whole battery of fireworks, with a fuse that's lit. */
  raket: (m, parts, c) => {
    const rocket = (r: number, h: number, color: string, nose: string, print: Made['print']): Model => {
      const g = new Model();
      g.add(turned([[0, 0, 1], [r * 0.94, 0], [r, r * 0.08], [r, h]], { seg: 30, straight: true }), color, { of: 'paper', rough: 0.45, coat: 0.5, print, ink: '#ffffff', size: r * 1.25 });
      g.add(turned([[r * 0.9, h - r * 0.06], [r * 1.2, h - r * 0.02], [r * 1.22, h + r * 0.1], [r * 0.92, h + r * 0.75], [r * 0.45, h + r * 1.6], [r * 0.1, h + r * 2.15], [0, h + r * 2.2]], { seg: 30, rows: 3 }), nose, 'patent');
      for (const y of [r * 0.3, h - r * 0.35]) g.add(turned([[r * 0.98, -r * 0.12], [r * 1.06, -r * 0.1], [r * 1.06, r * 0.1], [r * 0.98, r * 0.12]], { seg: 30, straight: true }), GOLD, 'gold', [0, y, 0]);
      g.add(block(r * 0.24, h * 1.5, r * 0.2, 0.005), '#e8c48a', 'wood', [0, h * 0.2, -r * 1.08]);
      return g;
    };
    // the rack they stand in
    m.add(turned([[0.2, -0.03], [0.255, -0.03], [0.262, 0], [0.255, 0.03], [0.16, 0.034], [0, 0.034]], { seg: 52 }), '#3a3f58', { of: 'plastic', rough: 0.4 }, [0, 0.45, -0.01]);
    m.add(ring(0.262, 0.013, 52, 9), c.team, 'patent', [0, 0.45, -0.01], [PI / 2, 0, 0]);
    m.take(rocket(0.088, 0.36, '#ff3b57', '#ffd32a', 'stars'), [0, 0.48, -0.02], [-0.03, 0.4, 0]);
    const small: [number, string, string, Made['print']][] = [[0.5, '#2f7bff', '#ff3b57', 'spiral'], [1.75, '#21c37b', '#ffffff', 'dots'], [3.0, '#ff9f1c', '#2f7bff', 'zigzag'], [4.25, '#a04bff', '#ffd32a', 'stripes'], [5.5, '#12b9d6', '#ff5fa8', 'spiral']];
    small.forEach(([a, col, nose, print], i) => {
      const q = 0.158;
      m.take(rocket(0.05, 0.21 + 0.035 * (i % 3), col, nose, print), [S(a) * q, 0.475, C(a) * q - 0.01], [0.3 * C(a), 0, -0.3 * S(a)]);
    });
    // tied together with a ribbon
    m.add(ring(0.226, 0.02, 52, 10), c.team, 'satin', [0, 0.58, -0.012], [PI / 2, 0, 0], [1, 1, 1.5]);
    bow(m, c.team, 'satin', [0.02, 0.59, 0.24], [-0.2, 0.05, 0.08], 0.11, 0.9);
    // the fuse
    const f: V3[] = [[-0.1, 0.5, 0.2], [-0.2, 0.47, 0.25], [-0.3, 0.52, 0.2], [-0.35, 0.6, 0.12], [-0.42, 0.62, 0.1]];
    m.add(tube(f, () => 0.0105, { sides: 7, rings: 34 }), '#5b4a3a', { of: 'rib', fine: 2 });
    const spark = new Model();
    spark.add(ball(0.024, 12, 8), '#fff2b0', 'glow');
    spread([0, 0, 0], 0.01, 16).forEach(([p, d], i) => spark.add(spike(0.006, i % 2 ? 0.14 : 0.09, 4), i % 3 ? '#ffc23a' : '#fff6cf', 'glow', [p[0] + d[0] * 0.04, p[1] + d[1] * 0.04, p[2] + d[2] * 0.04], aim(d)));
    parts.push({ model: spark, at: [-0.425, 0.622, 0.1], move: (o, w) => {
      o.rotation.set(w.t * 1.3, w.t * 1.9, 0);
      o.scale.setScalar(0.85 + 0.13 * S(w.t * 7) + 0.08 * S(w.t * 11.3));
    } });
  },

  /** The cake one eats at midnight: rings of marzipan with icing, crackers and flags. */
  kransekage: (m, parts, c) => {
    m.add(turned([[0.2, -0.014], [0.31, -0.02], [0.322, -0.008], [0.3, 0.004], [0.16, 0.01], [0, 0.01]], { seg: 96, fn: (a) => 1 + 0.045 * Math.abs(S(a * 12)) }), '#ffffff', 'paper', [0, 0.435, -0.01]);
    let y = 0.448;
    const N = 9;
    for (let i = 0; i < N; i++) {
      const k = i / (N - 1);
      const R = lerp(0.228, 0.03, Math.pow(k, 0.92));
      const t = lerp(0.038, 0.031, k);
      y += t;
      const pts = Array.from({ length: 16 }, (_, j): V3 => {
        const a = (j / 16) * PI * 2;
        return [S(a) * R, y + 0.002 * S(j * 5 + i), C(a) * R - 0.01];
      });
      m.add(tube(pts, (q, a) => t * (1 + 0.035 * S(q * 70 + i) * S(a * 3)), { closed: true, sides: 12, rings: 44, up: [0, 1, 0] }), (_x, yy, _z, o) => void o.set('#d8964a').lerp(new THREE.Color('#a8622a'), soft(y + t * 0.1, y + t, yy) * 0.65), 'cake');
      // icing, up and down all the way round
      const n = Math.max(8, Math.round(R * 74));
      if (i < N - 1) m.add(tube(Array.from({ length: n * 2 }, (_, j): V3 => {
        const a = (j / (n * 2)) * PI * 2;
        const u = j % 2;
        const q = R + t * (u ? 0.98 : 0.42);
        return [S(a) * q, y + t * (u ? -0.1 : 0.93), C(a) * q - 0.01];
      }), () => 0.0068, { closed: true, sides: 6, rings: n * 7 }), '#fffdf6', 'icing');
      y += t * 0.74;
    }
    const cone = (h: number) => {
      const k = Math.min(1, Math.max(0, (h - 0.47) / (y - 0.47)));
      return lerp(0.262, 0.05, Math.pow(k, 0.92));
    };
    for (const [a, h, sz] of [[0.55, 0.5, 0.125], [-0.8, 0.57, 0.115], [2.4, 0.53, 0.12], [3.9, 0.6, 0.11], [-0.05, 0.67, 0.1]]) {
      const q = cone(h) - 0.012;
      m.take(flag(sz), [S(a) * q, h, C(a) * q - 0.01], [0.55 * C(a), 0, -0.55 * S(a) - 0.05]);
    }
    // crackers in shiny paper
    for (const [a, h, col] of [[-0.35, 0.51, c.main], [1.5, 0.6, '#2f7bff'], [0.35, 0.6, '#ffd32a'], [-1.7, 0.52, '#ff5fa8'], [3.1, 0.68, c.main]] as const) {
      const q = cone(h) + 0.012;
      const g = new Model();
      g.add(turned([[0.026, -0.08], [0.029, -0.075], [0.011, -0.045], [0.022, -0.035], [0.022, 0.035], [0.011, 0.045], [0.029, 0.075], [0.026, 0.08]], { seg: 14, straight: true, fn: (b, yy) => 1 + (Math.abs(yy) > 0.05 ? 0.16 * S(b * 7) : 0) }), col, { of: 'gold', rough: 0.25, metal: 0.7 });
      m.take(g, [S(a) * q, h, C(a) * q - 0.01], [0, a, PI / 2 + 0.3]);
    }
    const top = flag(0.17);
    parts.push({ model: top, at: [0, y - 0.03, -0.01], move: swing(0.5, 12) });
  },

  /** Hammered iron, brass bands, rivets – and real horns. */
  viking: (m, _p, c) => {
    const y = 0.17;
    const prof: V3[] = [[0.458, 0, 0], [0.463, 0.05, 0], [0.452, 0.13, 0], [0.405, 0.235, 0], [0.315, 0.32, 0], [0.19, 0.372, 0], [0.07, 0.392, 0], [0, 0.394, 0]];
    m.add(turned(prof.map(([r, h]): [number, number] => [r, h]), { seg: 72, rows: 4, squash: 0.97 }), '#aeb8cc', 'hammered', [0, y, -0.02], [-0.06, 0, 0]);
    const g = new Model();
    g.add(turned([[0.45, -0.045], [0.476, -0.042], [0.486, -0.01], [0.482, 0.045], [0.462, 0.05]], { seg: 72, squash: 0.97 }), '#d9a441', { of: 'hammered', rough: 0.24 });
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * PI * 2;
      g.add(ball(0.0165, 12, 8), '#fff0c0', 'gold', [S(a) * 0.482, 0.004, C(a) * 0.482 * 0.97]);
    }
    for (const a of [0, PI / 2]) {
      const arc: V3[] = [];
      for (let i = 0; i <= 14; i++) {
        const q = lerp(-1.5, 1.5, i / 14);
        const [r, h] = [Math.abs(S(q)) * 0.472, 0.025 + Math.pow(C(q), 0.92) * 0.372];
        arc.push([S(a) * r * Math.sign(q), h, C(a) * r * Math.sign(q) * 0.97]);
      }
      g.add(tube(arc, () => 0.041, { sides: 12, rings: 42, flat: 0.32, up: [C(a), 0, -S(a)], twist: PI / 2 * 0 }), '#d9a441', { of: 'hammered', rough: 0.24 });
      for (let i = 1; i < 14; i += 2) g.add(ball(0.0125, 10, 8), '#fff0c0', 'gold', [arc[i][0] * 1.03, arc[i][1] + 0.013, arc[i][2] * 1.03]);
    }
    g.add(ball(0.052, 20, 14), '#ffd36a', 'gold', [0, 0.405, 0], [0, 0, 0], [1, 0.7, 1]);
    // a point down over the nose, with a stone in the team's colour
    g.add(plate((q) => {
      q.moveTo(-0.075, 0.06);
      q.lineTo(0.075, 0.06);
      q.quadraticCurveTo(0.05, -0.05, 0, -0.105);
      q.quadraticCurveTo(-0.05, -0.05, -0.075, 0.06);
    }, 0.03, 0.01, 10), '#d9a441', { of: 'hammered', rough: 0.24 }, [0, 0.0, 0.482], [0.06, 0, 0]);
    g.add(new THREE.OctahedronGeometry(0.032, 1), c.team, 'gem', [0, 0.012, 0.498], [0, 0, 0], [1, 1.2, 0.6]);
    m.take(g, [0, y, -0.02], [-0.06, 0, 0]);
    for (const s of [-1, 1]) {
      const p: V3[] = [[s * 0.4, 0.31, -0.02], [s * 0.56, 0.34, -0.02], [s * 0.71, 0.46, 0.0], [s * 0.76, 0.64, 0.04], [s * 0.71, 0.82, 0.09]];
      m.add(tube(p, (t) => (0.098 * (1 - t * 0.9) + 0.004) * (1 + 0.035 * S(t * 95) * (1 - t)), { sides: 20, rings: 56 }), (x, h, _z, o) => void o.set('#fff3d8').lerp(new THREE.Color('#6b4a34'), soft(0.56, 0.84, h) * 0.85).multiplyScalar(1 - 0.18 * soft(0.55, 0.42, Math.abs(x))), 'bone');
      for (const [q, r] of [[0.455, 0.108], [0.505, 0.102]]) m.add(ring(r, 0.0145, 34, 9), '#d9a441', 'gold', [s * q, 0.318 + (q - 0.455) * 0.3, -0.02], [0, PI / 2, 0], [1, 1, 1]);
    }
  },

  /** A wizard's hat with a crooked top, stars and moons, and a star that hangs from the tip. */
  trold: (m, parts, c) => {
    const cloth = times(c.main, 0.62);
    m.add(sheet((u, v) => {
      const a = u * PI * 2 + PI;
      const r = 0.42 + v * 0.36 * (1 + 0.07 * S(a * 2 + 0.6));
      return [S(a) * r, 0.205 + 0.05 * v * S(a * 3 + 0.9) + 0.05 * v * v - 0.05 * v * Math.max(0, C(a)), C(a) * r * 0.97 - 0.01];
    }, 0.026, 84, 8), cloth, 'velvet');
    const edge = Array.from({ length: 40 }, (_, i): V3 => {
      const a = (i / 40) * PI * 2 + PI;
      const r = 0.78 + 0.025 * S(a * 2 + 0.6);
      return [S(a) * r, 0.255 + 0.05 * S(a * 3 + 0.9) - 0.05 * Math.max(0, C(a)), C(a) * r * 0.97 - 0.01];
    });
    m.add(tube(edge, () => 0.0145, { closed: true, sides: 8, rings: 120 }), GOLD, { of: 'rib', metal: 0.7, rough: 0.35, fine: 0.8 });
    const p: V3[] = [[0, 0.17, -0.01], [0, 0.4, -0.02], [0.035, 0.63, -0.04], [0.01, 0.84, -0.09], [-0.11, 0.98, -0.12], [-0.25, 0.985, -0.1]];
    const rad = (t: number) => lerp(0.452, 0.026, Math.pow(t, 0.72));
    m.add(tube(p, (t, a) => rad(t) * (1 + (0.05 * S(t * 34 + C(a) * 1.8) + 0.03 * S(t * 61 + S(a) * 3)) * soft(0.12, 0.5, t)), { sides: 46, rings: 62, start: 0 }), cloth, 'velvet');
    const curve = new THREE.CatmullRomCurve3(p.map(V), false, 'centripetal');
    const stick = (t: number, a: number, g: THREE.BufferGeometry, color: string, spin = 0) => {
      const [o, d] = [curve.getPointAt(t), curve.getTangentAt(t)];
      const n = new THREE.Vector3(S(a), 0, C(a));
      n.addScaledVector(d, -n.dot(d)).normalize();
      const slope = 0.34;
      const face = n.clone().addScaledVector(d, slope).normalize();
      const x = new THREE.Vector3().crossVectors(d, face).normalize();
      const b = new THREE.Matrix4().makeBasis(x, new THREE.Vector3().crossVectors(face, x), face).multiply(new THREE.Matrix4().makeRotationZ(spin));
      const e = new THREE.Euler().setFromRotationMatrix(b);
      m.add(g, color, 'gold', o.addScaledVector(n, rad(t) * 1.03).toArray() as V3, [e.x, e.y, e.z]);
    };
    const moon = (r: number) => plate((q) => {
      q.absarc(0, 0, r, 0.6, PI * 2 - 0.6, false);
      q.absarc(r * 0.46, 0, r * 0.68, PI * 2 - 0.86, 0.86, true);
    }, r * 0.42, r * 0.1, 16);
    for (const [t, a, r] of [[0.26, 0.62, 0.062], [0.42, -0.25, 0.05], [0.34, 2.5, 0.06], [0.3, -2.3, 0.058], [0.56, 0.7, 0.038], [0.24, -1.45, 0.045], [0.5, -2.9, 0.042], [0.62, -0.7, 0.03], [0.44, 1.6, 0.042]]) stick(t, a, STAR(r), '#ffe07a', a * 3);
    for (const [t, a, r] of [[0.27, -0.62, 0.075], [0.28, 1.65, 0.062], [0.46, 3.6, 0.055]]) stick(t, a, moon(r), '#fff0b8', 0.4);
    // the belt round it
    m.add(turned([[0.438, -0.05], [0.462, -0.046], [0.462, 0.034], [0.436, 0.04]], { seg: 64, squash: 0.97 }), c.team, 'leather', [0, 0.27, -0.012]);
    const b = 0.062;
    m.add(frame((a) => [Math.sign(S(a)) * Math.pow(Math.abs(S(a)), 0.3) * b, Math.sign(C(a)) * Math.pow(Math.abs(C(a)), 0.3) * b * 0.95], 0.0145, 48), GOLD, 'gold', [0, 0.262, 0.447], [-0.12, 0, 0]);
    m.add(block(0.012, 0.09, 0.02, 0.005), GOLD, 'gold', [0.012, 0.262, 0.452], [-0.12, 0, 0]);
    const s = new Model();
    s.add(tube([[0, 0, 0], [0.002, -0.05, 0], [0, -0.1, 0]], () => 0.0065, { sides: 6, rings: 10 }), GOLD, { of: 'rib', metal: 1, rough: 0.3 });
    s.add(STAR(0.062), '#ffe07a', { of: 'gold', rough: 0.16 }, [0, -0.155, 0]);
    parts.push({ model: s, at: [-0.262, 0.98, -0.1], move: swing(2.4, 6) });
  },

  /** A three-cornered hat with gold braid, a skull, a big feather and a scarf under it. */
  pirat: (m, parts, c) => {
    const black = '#23202f';
    // the scarf
    m.add(turned([[0.446, -0.08], [0.462, -0.07], [0.466, 0.0], [0.45, 0.07]], { seg: 72, squash: 0.97, fn: (a, h) => 1 + 0.01 * S(a * 9 + h * 40) }), c.team, { of: 'cotton', print: 'dots', ink: '#ffffff', size: 0.075 }, [0, 0.17, -0.02], [-0.1, 0, 0]);
    const t = new Model();
    for (const [a, l] of [[-0.25, 0.3], [0.28, 0.24]]) t.add(leaf([[0, 0, 0], [S(a) * 0.06, -0.08, -0.03], [S(a) * 0.16, -l * 0.7, -0.03], [S(a) * 0.2, -l, -0.045]], (q) => 0.028 + 0.036 * q, { thick: 0.012, cup: 0.35, nv: 14 }), c.team, { of: 'cotton', print: 'dots', ink: '#ffffff', size: 0.075 });
    t.add(ball(0.045, 16, 10), c.team, 'cotton', [0, 0.005, 0.0], [0, 0, 0], [1, 0.85, 0.8]);
    parts.push({ model: t, at: [-0.34, 0.13, -0.335], rot: [0, 0.75, 0], move: swing(1.4, 7) });
    // the crown, and a brim that's folded up on three sides
    m.add(turned([[0.45, 0], [0.446, 0.09], [0.41, 0.2], [0.31, 0.275], [0.16, 0.31], [0, 0.316]], { seg: 60, squash: 0.97 }), black, 'felt', [0, 0.2, -0.02]);
    const brim = (a: number, v: number): V3 => {
      const k = 0.5 + 0.5 * C(a * 3);
      const up = Math.pow(k, 0.7);
      const r = 0.445 + v * lerp(0.34, 0.12, up) + 0.035 * S(v * PI) * up;
      return [S(a) * r, 0.205 + lerp(0.05, 0.33, up) * Math.pow(v, 1.25) - 0.03 * S(v * PI) * (1 - up), C(a) * r * 0.96 - 0.02];
    };
    m.add(sheet((u, v) => brim(u * PI * 2 + PI, v), 0.024, 108, 9), black, 'felt');
    m.add(tube(Array.from({ length: 60 }, (_, i): V3 => brim((i / 60) * PI * 2 + PI, 1)), () => 0.0165, { closed: true, sides: 8, rings: 170 }), GOLD, { of: 'rib', metal: 0.75, rough: 0.35, fine: 0.7 });
    // skull and bones
    const g = new Model();
    for (const s of [-1, 1]) {
      g.add(pill(0.0165, 0.2, 12), '#fff6e2', 'bone', [0, -0.018, -0.012], [0, 0, s * 1.05]);
      for (const e of [-1, 1]) for (const q of [-1, 1]) g.add(ball(0.023, 12, 8), '#fff6e2', 'bone', [e * S(1.05) * 0.115 * s + q * 0.012, -0.018 + e * C(1.05) * 0.115 * -1 * -1 * (s > 0 ? -1 : 1) * (s > 0 ? -1 : -1) + q * 0.018, -0.012]);
    }
    g.add(ball(0.074, 26, 18), '#fff6e2', 'bone', [0, 0.02, 0], [0, 0, 0], [1, 0.95, 0.62]);
    g.add(block(0.08, 0.05, 0.05, 0.018), '#fff6e2', 'bone', [0, -0.046, 0.004]);
    for (const s of [-1, 1]) g.add(ball(0.0225, 14, 10), '#15121c', 'matt', [s * 0.03, 0.012, 0.036], [0, 0, 0], [1, 1.1, 0.6]);
    g.add(spike(0.011, 0.02, 3), '#15121c', 'matt', [0, -0.017, 0.044]);
    for (const x of [-0.02, 0, 0.02]) g.add(block(0.005, 0.03, 0.006, 0.002), '#15121c', 'matt', [x, -0.052, 0.029]);
    m.take(g, [0, 0.4, 0.548], [-0.1, 0, 0], 1.12);
    // the feather
    const f = new Model();
    const path: V3[] = [[0, 0, 0], [0.07, 0.17, -0.03], [0.17, 0.33, -0.13], [0.24, 0.4, -0.32], [0.23, 0.35, -0.5]];
    const wide = (q: number) => 0.088 * Math.pow(S(Math.min(1, 0.05 + q * 0.95) * PI), 0.55) * (1 - 0.16 * Math.abs(S(q * 38)));
    f.add(leaf(path, wide, { thick: 0.014, cup: -0.35, side: [0.75, 0, 0.7], nu: 10, nv: 60 }), (_x, h, z, o) => void o.set('#ffffff').lerp(new THREE.Color(c.main), soft(0.1, -0.45, z) * 0.9 + (h < 0.05 ? 0 : 0)), 'felt');
    f.add(tube(path, (q) => 0.0095 * (1 - q * 0.75), { sides: 6, rings: 30 }), '#fff8ea', 'bone');
    parts.push({ model: f, at: [0.4, 0.34, 0.06], move: swing(0.7, 9) });
  },

  /** A helmet for the moon: a glass ball, a gold visor, lamps and an antenna. */
  astro: (m, parts, c) => {
    const [r, y] = [0.615, 0.035];
    const g = new Model();
    g.add(dome(r, 2.27, 56, 26), '#dff1ff', 'gem');
    parts.push({ model: g, at: [0, y, 0], as: 'glass' });
    m.add(turned([[0.44, -0.05], [0.5, -0.05], [0.522, -0.03], [0.522, -0.006], [0.506, 0.0], [0.52, 0.008], [0.516, 0.036], [0.47, 0.046]], { seg: 72, rows: 2 }), '#d6dcea', 'steel', [0, y - 0.395, 0]);
    for (const a of [0.8, -0.8, 2.35, -2.35]) m.add(block(0.08, 0.075, 0.045, 0.012), c.main, 'patent', [S(a) * 0.52, y - 0.4, C(a) * 0.52], [0, a, 0]);
    // the visor, pushed up
    m.add(sheet((u, v) => {
      const [t, l] = [(u - 0.5) * 2.5, lerp(0.66, 1.2, v)];
      const q = r + 0.026;
      return [S(t) * C(l) * q, S(l) * q + y, C(t) * C(l) * q];
    }, 0.014, 40, 14), '#ffb52e', { of: 'gold', rough: 0.07 });
    for (const s of [-1, 1]) {
      const side = (h: number, rr: number, color: string, made: Stuff | Made, out: number) => m.add(post(rr, h, 0.012, 34), color, made, [s * (r + out), y + 0.03, 0], [0, 0, PI / 2]);
      side(0.07, 0.135, '#eef1f8', 'plastic', -0.012);
      side(0.05, 0.1, c.main, 'patent', 0.026);
      side(0.03, 0.058, '#eef1f8', 'plastic', 0.052);
      m.add(ring(0.118, 0.01, 40, 8), '#aab4c8', 'steel', [s * (r + 0.024), y + 0.03, 0], [0, PI / 2, 0]);
      // lamps
      m.add(turned([[0, -0.07], [0.045, -0.06], [0.06, 0], [0.062, 0.03], [0.05, 0.032]], { seg: 24 }), '#e3e8f2', 'plastic', [s * 0.33, y + 0.53, 0.2], [1.42, 0, s * 0.1]);
      m.add(ball(0.05, 18, 10), '#fff4c8', 'glow', [s * 0.33, y + 0.527, 0.226], [0, 0, 0], [1, 1, 0.4]);
    }
    m.add(tube([[r + 0.06, y + 0.06, -0.02], [r + 0.1, y + 0.3, -0.05], [r + 0.08, y + 0.52, -0.08]], () => 0.0095, { sides: 7, rings: 20 }), '#d6dcea', 'steel');
    const b = new Model();
    b.add(ball(0.034, 18, 12), '#ff3b4e', 'glow');
    parts.push({ model: b, at: [r + 0.08, y + 0.54, -0.08], move: (o, w) => o.scale.setScalar(0.86 + 0.2 * S(w.t * 3.2)) });
  },

  /** A chef's hat, big and puffy, with a whisk and a wooden spoon in the band. */
  kok: (m, _p, c) => {
    m.add(turned([[0.44, -0.075], [0.462, -0.07], [0.466, 0.0], [0.462, 0.09], [0.44, 0.095]], { seg: 72, squash: 0.97 }), '#ffffff', { of: 'cotton', fine: 0.8 }, [0, 0.24, -0.02], [-0.06, 0, 0]);
    m.add(turned([[0.45, -0.022], [0.47, -0.02], [0.47, 0.02], [0.45, 0.022]], { seg: 72, squash: 0.97 }), c.team, 'satin', [0, 0.2, -0.018], [-0.06, 0, 0]);
    // the top: pleats at the band, that puff out and fall a little to one side
    const top = turned([[0.43, 0.3], [0.455, 0.35], [0.565, 0.44], [0.62, 0.55], [0.59, 0.665], [0.48, 0.745], [0.3, 0.77], [0.1, 0.755], [0, 0.75]], { seg: 120, rows: 5, squash: 0.96, fn: (a, h) => 1 + 0.045 * S(a * 17) * soft(0.72, 0.36, h) + 0.055 * S(a * 5 + 0.8) * soft(0.36, 0.55, h) + 0.022 * S(a * 11 + h * 12) * soft(0.4, 0.6, h) });
    const p = top.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const [x, h, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const k = soft(0.38, 0.75, h);
      p.setXYZ(i, x + 0.08 * k, h - 0.07 * k * x * 1.6 + 0.03 * k * S(z * 7 + x * 5), z - 0.03 * k);
    }
    top.computeVertexNormals();
    m.add(smoothed(top, 1.4), (_x, h, _z, o) => void o.set('#ffffff').multiplyScalar(0.86 + 0.14 * soft(0.32, 0.5, h)), { of: 'cotton', rough: 0.92, fine: 0.8 }, [0, 0, -0.02]);
    // the tools: over the ear, where they don't hang down in front of an eye (and just outside the puff)
    const aside = ([x, h, z]: V3): V3 => [x * C(0.22) - z * S(0.22), h + 0.045, z * C(0.22) + x * S(0.22)];
    const stick = (...at: V3[]) => at.map(aside);
    m.add(tube(stick([-0.36, 0.13, 0.33], [-0.437, 0.33, 0.404], [-0.474, 0.5, 0.452]), () => 0.0165, { sides: 9, rings: 12 }), '#d9a05c', 'wood');
    m.add(ball(0.075, 20, 14), '#d9a05c', 'wood', aside([-0.486, 0.575, 0.464]), [0.2, -0.97, 0.15], [0.78, 1.15, 0.3]);
    m.add(tube(stick([-0.24, 0.13, 0.42], [-0.274, 0.27, 0.47], [-0.3, 0.4, 0.512]), () => 0.017, { sides: 9, rings: 10 }), times(c.main, 0.9), 'patent');
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI;
      const loop: V3[] = [];
      for (let k = 0; k <= 10; k++) {
        const q = (k / 10) * PI * 2;
        const w = S(q / 2) ** 1.2 * S(q) * 0.066;
        loop.push(aside([-0.3 - 0.018 * (1 - C(q)) * 0.6 + C(a) * w, 0.4 + 0.088 * (1 - C(q)), 0.512 + 0.012 * (1 - C(q)) + S(a) * w]));
      }
      m.add(tube(loop, () => 0.0042, { sides: 5, rings: 30 }), '#e6ebf5', 'steel');
    }
  },

  /** A unicorn: a twisted horn, a rainbow mane, soft ears that move, and roses. */
  enhjorning: (m, parts, c) => {
    band(m, '#fff4fa', 'satin', { thick: 0.024, lean: 0.36 });
    const root = scalp(0, 0.94, 0.05);
    const dir: V3 = [0, 0.86, 0.5];
    const end = V(root).addScaledVector(V(dir).normalize(), 0.5);
    m.add(tube([root, V(root).lerp(end, 0.5).toArray() as V3, end.toArray() as V3], (t, a) => (0.074 * (1 - t) + 0.006) * (1 + 0.13 * C(a - t * 34)), { sides: 24, rings: 84, up: [1, 0, 0] }), (_x, y, _z, o) => void o.set('#ffe9a8').lerp(new THREE.Color('#ff9ad0'), soft(root[1], end.y, y) * 0.8), { of: 'patent', metal: 0.45, rough: 0.2 });
    for (const [a, col, r] of [[0, '#ff5fa8', 0.075], [2.1, '#a86bff', 0.062], [-2.1, '#4fc3ff', 0.062], [1.05, '#ffd84a', 0.045], [-1.05, '#7ae6a0', 0.045]] as const) {
      const p = scalp(S(a) * 0.36, 0.9 + C(a) * (a === 0 ? -0.24 : 0.16), 0.08);
      m.take(rose(r, col), p, aim(away(p), a));
    }
    // the mane
    const rain = ['#ff4b6e', '#ff9a3a', '#ffe04a', '#4fe08a', '#3fb8ff', '#8a6bff', '#ff6bd0'];
    const rnd = chance(6);
    for (let i = 0; i < 26; i++) {
      const k = i / 25;
      const l = lerp(1.22, 3.5, k); // over the top and down the back
      const s = i % 2 ? 1 : -1;
      const at2 = (dl: number, x: number, out: number): V3 => {
        const q = l + dl;
        const p = scalp(q > PI / 2 ? PI : 0, q > PI / 2 ? PI - q : q, out);
        return [p[0] + x, p[1], p[2]];
      };
      const w = 0.09 + rnd() * 0.05;
      m.add(lock([at2(0, s * 0.01, 0.03), at2(0.1, s * 0.04, 0.17), at2(0.3, s * (w + 0.03), 0.18), at2(0.55, s * (w + 0.09), 0.1 + rnd() * 0.04)], 0.056, 0.03, { rings: 12, strands: 6 }), rain[i % 7], 'hair');
    }
    for (const s of [-1, 1]) {
      const e = new Model();
      e.add(leaf([[0, -0.03, 0], [s * 0.012, 0.08, 0.012], [s * 0.028, 0.2, 0.0]], (t) => 0.066 * Math.pow(1 - t, 0.62) * (0.7 + 0.5 * soft(0, 0.3, t)) + 0.004, { cup: 0.7, thick: 0.026, nv: 14 }), '#ffffff', 'felt');
      e.add(leaf([[0, -0.01, 0.014], [s * 0.011, 0.08, 0.026], [s * 0.022, 0.165, 0.016]], (t) => 0.043 * Math.pow(1 - t, 0.62) * (0.7 + 0.5 * soft(0, 0.3, t)) + 0.002, { cup: 0.6, thick: 0.01, nv: 12 }), '#ffb3d1', 'velvet');
      const p = scalp(s * 1.05, 1.0, 0.07);
      parts.push({ model: e, at: p, rot: [0.05, s * 0.3, -s * 0.42], move: twitch(s, 0.05, s * 0.3, -s * 0.42) });
    }
    void c;
  },

  /** Cat's ears that listen. */
  kat: (m, parts, c) => {
    const fur = '#3a3444';
    band(m, fur, 'velvet', { thick: 0.025, lean: 0.2 });
    for (const s of [-1, 1]) {
      const e = new Model();
      const wide = (t: number) => 0.135 * Math.pow(1 - t, 0.75) + 0.005;
      e.add(leaf([[0, -0.03, 0], [s * 0.01, 0.1, 0.01], [s * 0.035, 0.25, -0.005]], wide, { cup: 0.62, thick: 0.034, nu: 12, nv: 16 }), fur, 'felt');
      e.add(leaf([[0, -0.02, 0.022], [s * 0.01, 0.09, 0.032], [s * 0.03, 0.2, 0.018]], (t) => wide(t) * 0.68, { cup: 0.55, thick: 0.01, nu: 10, nv: 12 }), '#ff9ec4', 'velvet');
      for (let i = 0; i < 5; i++) e.add(lock([[(i - 2) * 0.026, -0.02, 0.05], [(i - 2) * 0.032 + s * 0.01, 0.05, 0.075], [(i - 2) * 0.03 + s * 0.02, 0.12 - 0.012 * Math.abs(i - 2), 0.055]], 0.018, 0.01, { rings: 7, sides: 6 }), '#fff2f7', 'hair');
      const p = scalp(s * 0.95, 0.96, 0.07);
      parts.push({ model: e, at: p, rot: [0.08, s * 0.32, -s * 0.36], move: twitch(s, 0.08, s * 0.32, -s * 0.36) });
    }
    const p = scalp(-1.0, 0.66, 0.1);
    bow(m, c.team, 'satin', p, [-0.5, -0.8, 0.5], 0.12, 0.7);
    m.add(ball(0.034, 18, 12), GOLD, 'gold', [p[0] * 1.09, p[1] * 1.02, p[2] * 1.1]);
  },

  /** Long ears: one that stands up, one that doesn't bother. */
  kanin: (m, parts, c) => {
    band(m, c.team, 'satin', { thick: 0.024, lean: 0.14 });
    const wide = (t: number) => 0.088 * Math.pow(S(Math.min(1, 0.16 + t * 0.82) * PI), 0.62) + 0.006;
    const ear = (path: V3[], s: number): Model => {
      const e = new Model();
      e.add(leaf(path, wide, { cup: 0.5, thick: 0.036, nu: 12, nv: 26 }), (_x, _y, _z, o) => void o.set('#fffaf3'), 'felt');
      e.add(leaf(path.map(([x, y, z]): V3 => [x * 0.99, y * 0.965, z + 0.022]), (t) => wide(t) * 0.62 * (t > 0.93 ? 0.5 : 1), { cup: 0.45, thick: 0.01, nu: 8, nv: 22 }), '#ffb0cb', 'velvet');
      void s;
      return e;
    };
    parts.push({ model: ear([[0, -0.03, 0], [-0.015, 0.2, 0.01], [-0.05, 0.42, -0.02], [-0.09, 0.62, -0.08]], -1), at: scalp(-0.95, 1.12, 0.07), rot: [0, -0.15, 0.12], move: sway(0.6, 5, [0, -0.15, 0.12]) });
    parts.push({ model: ear([[0, -0.03, 0], [0.02, 0.16, 0.0], [0.06, 0.315, 0.02], [0.12, 0.33, 0.13], [0.165, 0.2, 0.2], [0.175, 0.07, 0.21]], 1), at: scalp(0.95, 1.12, 0.07), rot: [0, 0.2, -0.12], move: sway(1.0, 6, [0, 0.2, -0.12]) });
    const p = scalp(0.9, 0.95, 0.1);
    m.take(daisy(0.085, '#ffffff', '#ffc93a'), p, aim(away(p)));
    const q = scalp(1.3, 0.72, 0.09);
    m.take(daisy(0.06, '#ffd3e4', '#ffc93a', 9), q, aim(away(q)));
  },

  /** A top hat in black silk, with a clock that says five to twelve. */
  hojhat: (m, _p, c) => {
    const black = '#1d1a28';
    const silk: Made = { of: 'satin', rough: 0.3 };
    const lean: V3 = [-0.05, 0, -0.05];
    const g = new Model();
    g.add(turned([[0.428, 0], [0.418, 0.1], [0.41, 0.28], [0.425, 0.45], [0.446, 0.545], [0.442, 0.565], [0.42, 0.572], [0.2, 0.572], [0, 0.572]], { seg: 72, rows: 4, squash: 0.96 }), black, silk);
    const brim = (a: number, v: number): V3 => {
      const curl = S(a) ** 2;
      const r = 0.4 + v * lerp(0.23, 0.215, curl) - 0.03 * curl * v * v;
      return [S(a) * r, 0.012 + 0.125 * curl * Math.pow(v, 2.2) - 0.045 * (1 - curl) * v * v, C(a) * r * 0.97];
    };
    g.add(sheet((u, v) => brim(u * PI * 2 + PI, v), 0.024, 90, 9), black, silk);
    g.add(tube(Array.from({ length: 44 }, (_, i): V3 => brim((i / 44) * PI * 2, 1)), () => 0.0165, { closed: true, sides: 9, rings: 110 }), '#2e2a3e', 'satin');
    g.add(turned([[0.416, 0.012], [0.434, 0.016], [0.428, 0.07], [0.422, 0.128], [0.404, 0.132]], { seg: 72, rows: 2, squash: 0.96 }), c.team, silk);
    // the clock
    const z = 0.418;
    g.add(post(0.108, 0.035, 0.012, 48).rotateX(PI / 2), GOLD, 'gold', [0, 0.155, z]);
    g.add(post(0.09, 0.04, 0.004, 48).rotateX(PI / 2), '#fffdf3', 'patent', [0, 0.155, z + 0.002]);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * PI * 2;
      g.add(block(i % 3 ? 0.005 : 0.009, i % 3 ? 0.012 : 0.02, 0.006, 0.001), '#1d1a28', 'matt', [S(a) * 0.074, 0.155 + C(a) * 0.074, z + 0.023], [0, 0, -a]);
    }
    for (const [a, l, w] of [[-0.04, 0.042, 0.011], [-PI / 6, 0.064, 0.0075]]) g.add(block(w, l, 0.007, 0.002), '#1d1a28', 'matt', [S(a) * l * 0.42, 0.155 + C(a) * l * 0.42, z + 0.027], [0, 0, -a]);
    g.add(ball(0.0095, 10, 8), GOLD, 'gold', [0, 0.155, z + 0.03]);
    // a rose and two feathers at the side
    const p: V3 = [-0.37, 0.09, 0.24];
    for (const [a, l] of [[0.0, 0.3], [0.5, 0.24]]) g.add(leaf([[p[0], p[1] + 0.02, p[2]], [p[0] - 0.05 - a * 0.05, p[1] + l * 0.5, p[2] - 0.05 - a * 0.1], [p[0] - 0.09 - a * 0.1, p[1] + l, p[2] - 0.13 - a * 0.16]], (t) => 0.036 * Math.pow(S((0.08 + t * 0.9) * PI), 0.6) * (1 - 0.15 * Math.abs(S(t * 30))), { side: [0.6, 0, 0.8], thick: 0.008, nu: 6, nv: 34 }), a ? '#ffffff' : c.main, 'felt');
    g.take(rose(0.062, '#e3122f'), p, aim([-0.84, 0.1, 0.54]));
    m.take(g, [0, 0.2, -0.015], lean);
  },

  /** Pinched felt, a curled brim, a braided band – and a sheriff's star. */
  cowboy: (m, _p, c) => {
    const hide = '#b0743a';
    const g = new Model();
    g.add(sheet((u, v) => {
      const a = u * PI * 2 + PI;
      // up the side, round the edge, and in over the top, where it's pinched
      const up = Math.min(1, v / 0.66);
      const inn = Math.max(0, (v - 0.6) / 0.4);
      const r = (0.45 - 0.075 * up - 0.02 * S(up * PI)) * (1 - Math.pow(inn, 1.25));
      const [x, z] = [S(a) * r, C(a) * r * (1 - 0.1 * up)];
      const dent = 0.13 * Math.exp(-((x / 0.1) ** 2)) * soft(0.62, 0.86, v) + 0.045 * Math.exp(-(((Math.abs(x) - 0.2) / 0.1) ** 2)) * soft(0.2, 0.3, z) * soft(0.45, 0.8, v);
      return [x * (1 - 0.14 * soft(0.05, 0.4, z) * up), 0.36 * Math.pow(up, 0.9) + 0.055 * S(inn * PI * 0.5) - dent - 0.02 * z * up, z];
    }, 0.022, 78, 26), hide, 'felt');
    const brim = (a: number, v: number): V3 => {
      const curl = S(a) ** 2;
      const r = 0.42 + v * lerp(0.31, 0.27, curl) - 0.05 * curl * v ** 3;
      return [S(a) * r, 0.01 + 0.2 * Math.pow(curl, 1.5) * Math.pow(v, 2.1) - 0.055 * (1 - curl) * Math.pow(v, 1.6), C(a) * r];
    };
    g.add(sheet((u, v) => brim(u * PI * 2 + PI, v), 0.024, 96, 11), hide, 'felt');
    g.add(tube(Array.from({ length: 48 }, (_, i): V3 => brim((i / 48) * PI * 2, 1)), () => 0.0145, { closed: true, sides: 8, rings: 130 }), '#7a4a22', 'leather');
    // two cords twisted round each other
    for (const s of [0, PI]) g.add(tube(Array.from({ length: 90 }, (_, i): V3 => {
      const a = (i / 90) * PI * 2;
      const [q, h] = [0.44 + 0.0125 * C(a * 30 + s), 0.052 + 0.0125 * S(a * 30 + s)];
      return [S(a) * q, h, C(a) * q * 0.99];
    }), () => 0.013, { closed: true, sides: 6, rings: 190 }), s ? c.team : '#5b3318', 'leather');
    // the star
    const st = new Model();
    st.add(plate((q) => star(q, 0.085, 0.5), 0.026, 0.008), GOLD, 'gold');
    for (let i = 0; i < 5; i++) st.add(ball(0.0145, 12, 8), GOLD, 'gold', [S(i * 1.2566) * 0.085, C(i * 1.2566) * 0.085, 0]);
    st.add(post(0.034, 0.03, 0.005, 26).rotateX(PI / 2), times(GOLD, 0.8), 'gold', [0, 0, 0.004]);
    st.add(STAR(0.022), '#fff2b8', 'gold', [0, 0, 0.022]);
    g.take(st, [0, 0.13, 0.437], [-0.14, 0, 0]);
    m.take(g, [0, 0.2, -0.015], [-0.07, 0, 0.03]);
  },

  /** Big headphones with rings of light, and notes that dance over them. */
  horebof: (m, parts, c) => {
    band(m, '#2a2a3c', 'leather', { out: 0.13, thick: 0.045, flat: 0.42, lean: 0, ends: 1.42 });
    band(m, c.main, 'patent', { out: 0.158, thick: 0.03, flat: 0.5, lean: 0, ends: 1.5 });
    const lights = new Model();
    for (const s of [-1, 1]) {
      const x = s * 0.575;
      const turn: V3 = [0, 0, PI / 2];
      m.add(ring(0.118, 0.052, 40, 14), '#26263a', 'leather', [s * 0.525, 0.0, -0.01], [0, PI / 2, 0], [1, 1.12, 1]);
      m.add(post(0.152, 0.085, 0.03, 44), c.main, 'patent', [x + s * 0.012, 0.0, -0.01], turn, [1.1, 1, 1]);
      m.add(post(0.102, 0.03, 0.008, 40), '#23233a', 'plastic', [x + s * 0.058, 0.0, -0.01], turn, [1.1, 1, 1]);
      m.add(STAR(0.052), '#ffffff', 'patent', [x + s * 0.078, 0.0, -0.01], [0, s * PI / 2, 0]);
      m.add(block(0.045, 0.16, 0.07, 0.018), '#d6dcea', 'steel', [s * 0.592, 0.2, -0.008], [0, 0, s * 0.14]);
      lights.add(ring(0.116, 0.0135, 44, 9), '#7af2ff', 'glow', [x + s * 0.062, 0.0, -0.01], [0, PI / 2, 0], [1, 1.1, 1]);
    }
    parts.push({ model: lights, at: [0, 0, 0], move: (o, w) => {
      const k = 1 + 0.055 * Math.max(0, S(w.t * 6.6));
      o.scale.set(1, k, k);
    } });
    const note = (two: boolean, color: string): Model => {
      const g = new Model();
      for (const x of two ? [-0.05, 0.05] : [0]) {
        g.add(ball(0.034, 16, 12), color, 'patent', [x, 0, 0], [0, 0, 0.35], [1.15, 0.82, 0.7]);
        g.add(post(0.0085, 0.16, 0.002, 10), color, 'patent', [x + 0.031, 0.082, 0]);
      }
      if (two) g.add(block(0.116, 0.03, 0.017, 0.006), color, 'patent', [0.031, 0.157, 0], [0, 0, 0.1]);
      else g.add(leaf([[0.031, 0.16, 0], [0.07, 0.12, 0], [0.078, 0.07, 0]], (t) => 0.018 * (1 - t * 0.8), { thick: 0.015, side: [0.4, 1, 0], nu: 4, nv: 10 }), color, 'patent');
      return g;
    };
    const dance = (x: number, off: number) => (o: THREE.Object3D, w: Wind) => {
      const k = (w.t * 0.26 + off) % 1;
      o.position.set(x + 0.06 * S(w.t * 2.2 + off * 6), 0.66 + k * 0.4, 0.03);
      o.rotation.set(0, S(w.t * 1.4 + off * 5) * 0.5, 0.2 * S(w.t * 3.3 + off * 4));
      o.scale.setScalar(Math.max(0.001, soft(0, 0.18, k) * soft(1, 0.74, k)) * 1.15);
    };
    parts.push({ model: note(true, c.team), at: [-0.2, 0.7, 0.03], move: dance(-0.24, 0) });
    parts.push({ model: note(false, c.main), at: [0.2, 0.7, 0.03], move: dance(0.22, 0.5) });
  },

  /** Yes. With eyes that roll, and flies. */
  bae: (m, parts, _c) => {
    const n = 64;
    const pts: V3[] = [];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const a = t * PI * 2 * 3.15 + 0.6;
      const R = 0.235 * Math.pow(1 - t, 0.85);
      pts.push([S(a) * R + 0.03 * t * t, 0.37 + 0.43 * Math.pow(t, 0.94), C(a) * R - 0.01 + 0.03 * t * t]);
    }
    m.add(tube(pts, (t) => 0.118 * Math.pow(1 - t, 0.72) + 0.012, { sides: 22, rings: 130, up: [0, 1, 0] }), (_x, y, _z, o) => void o.set('#6d3f1c').lerp(new THREE.Color('#a5682f'), soft(0.3, 0.85, y)), { of: 'patent', rough: 0.3, coat: 0.8 });
    m.add(ball(0.2, 24, 14), '#6d3f1c', { of: 'patent', rough: 0.3 }, [0, 0.42, -0.01], [0, 0, 0], [1, 0.62, 1]);
    for (const s of [-1, 1]) {
      const at: V3 = [s * 0.092, 0.545, 0.232];
      m.add(ball(0.07, 24, 18), '#ffffff', { of: 'patent', rough: 0.12 }, at);
      const p = new Model();
      p.add(ball(0.031, 18, 12), '#15121c', { of: 'patent', rough: 0.1 }, [0, 0, 0.049], [0, 0, 0], [1, 1, 0.75]);
      p.add(ball(0.0095, 8, 6), '#ffffff', 'glow', [-0.011, 0.014, 0.069]);
      parts.push({ model: p, at, move: (o, w) => {
        // they roll about when one moves
        const u = o.userData as { x?: number; y?: number };
        u.x = (u.x ?? 0) + (THREE.MathUtils.clamp(-w.z * 2.4 + 0.3 * S(w.t * 1.3 + s), -0.7, 0.7) - (u.x ?? 0)) * (1 - Math.exp(-w.dt * 9));
        u.y = (u.y ?? 0) + (THREE.MathUtils.clamp(-w.x * 2.4 + 0.16 * S(w.t * 1.9), -0.5, 0.5) - (u.y ?? 0)) * (1 - Math.exp(-w.dt * 9));
        o.rotation.set(u.y, u.x, 0);
      } });
    }
    m.add(tube([[-0.085, 0.455, 0.3], [-0.045, 0.425, 0.335], [0, 0.415, 0.345], [0.045, 0.425, 0.335], [0.085, 0.455, 0.3]], (t) => 0.007 + 0.015 * S(t * PI), { sides: 9, rings: 20, flat: 0.5, up: [0, 0, 1] }), '#fff6ec', { of: 'patent', rough: 0.2 });
    for (const [k, off, h] of [[1, 0, 0.72], [-1, 2.4, 0.56]]) {
      const f = new Model();
      f.add(ball(0.02, 12, 8), '#1f2a2c', { of: 'patent', rough: 0.25, metal: 0.4 }, [0, 0, 0], [0, 0, 0], [0.85, 0.85, 1.4]);
      for (const s of [-1, 1]) {
        f.add(ball(0.0095, 8, 6), '#e3122f', 'patent', [s * 0.011, 0.006, 0.024]);
        f.add(ball(0.024, 10, 6), '#e9f3ff', { of: 'satin', rough: 0.2 }, [s * 0.024, 0.014, -0.01], [0, s * 0.6, s * 0.35], [1.1, 0.12, 0.5]);
      }
      parts.push({ model: f, at: [0.4, h, 0], move: (o, w) => {
        const a = w.t * 1.9 * k + off;
        const q = 0.36 + 0.05 * S(w.t * 3.1 + off);
        o.position.set(S(a) * q, h + 0.06 * S(w.t * 4.3 + off) + 0.03 * S(w.t * 9 + off), C(a) * q);
        o.rotation.set(0.2 * S(w.t * 5), a + (k * PI) / 2, 0);
      } });
    }
  },

  /** A layer cake with cream, strawberries, sprinkles and candles. */
  kage: (m, parts, c) => {
    m.add(turned([[0.28, -0.018], [0.335, -0.012], [0.35, 0.004], [0.33, 0.01], [0.2, 0.01], [0, 0.01]], { seg: 84, fn: (a) => 1 + 0.012 * S(a * 28) }), '#f3f6ff', { of: 'steel', rough: 0.15 }, [0, 0.41, -0.01]);
    const layer = (r: number, y: number, h: number, sponge: string, cream: string) => {
      m.add(turned([[r - 0.01, 0], [r, 0.008], [r, h * 0.42], [r - 0.012, h * 0.45]], { seg: 60, rows: 2 }), sponge, 'cake', [0, y, -0.01]);
      m.add(turned([[r - 0.01, 0], [r + 0.012, 0.005], [r + 0.012, 0.018], [r - 0.01, 0.024]], { seg: 60, rows: 2, fn: (a) => 1 + 0.01 * S(a * 21) }), '#ff6b8f', { of: 'patent', rough: 0.25 }, [0, y + h * 0.42, -0.01]);
      m.add(turned([[r - 0.012, h * 0.55], [r, h * 0.56], [r, h * 0.95]], { seg: 60, rows: 2 }), sponge, 'cake', [0, y, -0.01]);
      // the icing runs down over the edge
      m.add(turned([[r - 0.004, h * 0.8], [r + 0.02, h * 0.82], [r + 0.026, h * 0.94], [r + 0.012, h * 1.06], [r - 0.05, h * 1.1], [0, h * 1.11]], { seg: 90, rows: 3, fn: (a) => 1 + 0.01 * S(a * 9) }), cream, 'icing', [0, y, -0.01]);
      const n = Math.round(r * 74);
      const rnd = chance(Math.round(r * 100));
      for (let i = 0; i < n; i++) {
        const a = (i / n) * PI * 2 + rnd() * 0.12;
        const l = h * (0.12 + 0.42 * rnd());
        m.add(pill(0.0195, l, 9), cream, 'icing', [S(a) * (r + 0.009), y + h * 0.88 - l * 0.5, C(a) * (r + 0.009) - 0.01]);
      }
      const dots = ['#ff3b57', '#ffd32a', '#2f9bff', '#21c37b', '#ff7ad0'];
      for (let i = 0; i < 26; i++) {
        const [a, q] = [rnd() * PI * 2, r * Math.sqrt(0.25 + 0.7 * rnd())];
        m.add(pill(0.0058, 0.02, 6), dots[i % 5], 'patent', [S(a) * q, y + h * 1.11 + 0.004, C(a) * q - 0.01], [PI / 2, 0, rnd() * 6]);
      }
    };
    layer(0.268, 0.42, 0.15, '#f0c27a', '#ffffff');
    layer(0.185, 0.585, 0.125, '#8a4a26', mixed(c.main, '#ffffff', 0.55));
    const berry = new Model();
    berry.add(turned([[0, -0.045], [0.018, -0.035], [0.036, -0.004], [0.034, 0.018], [0.014, 0.03], [0, 0.03]], { seg: 20, rows: 3 }), '#e3122f', { of: 'patent', rough: 0.25 });
    for (let i = 0; i < 16; i++) {
      const y = -0.03 + (i / 15) * 0.045;
      const r = 0.0365 * Math.sqrt(Math.max(0.05, 1 - ((y - 0.004) / 0.05) ** 2));
      berry.add(ball(0.0036, 6, 5), '#ffe08a', 'matt', [S(i * 2.4) * r, y, C(i * 2.4) * r]);
    }
    for (let i = 0; i < 6; i++) berry.add(leaf([[0, 0.03, 0], [S(i * 1.047) * 0.02, 0.037, C(i * 1.047) * 0.02], [S(i * 1.047) * 0.036, 0.028, C(i * 1.047) * 0.036]], (t) => 0.011 * (1 - t) + 0.001, { side: [C(i * 1.047), 0, -S(i * 1.047)], thick: 0.005, nu: 4, nv: 5 }), '#2f9e4f', 'cotton');
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * PI * 2 + 0.17;
      const [r, y] = [0.228, 0.587];
      m.add(turned([[0.034, 0], [0.037, 0.008], [0.027, 0.022], [0.012, 0.036], [0, 0.042]], { seg: 24, rows: 3, fn: (q, h) => 1 + 0.17 * C(q * 6 + h * 40) }), '#ffffff', 'icing', [S(a) * r, y - 0.002, C(a) * r - 0.01]);
      if (i % 3 !== 1) m.take(berry, [S(a) * r, y + 0.058, C(a) * r - 0.01], [0.5 * C(a), 0, -0.5 * S(a)]);
    }
    // candles
    const flames = new Model();
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2;
      const [x, z] = i === 0 ? [0, -0.01] : [S(a) * 0.118, C(a) * 0.118 - 0.01];
      m.add(post(0.0145, 0.13, 0.003, 14), ['#2f9bff', '#ffd32a', '#ff5fa8', '#21c37b', '#ff9f1c', '#a04bff'][i], { of: 'icing', print: 'spiral', ink: '#ffffff', size: 0.045 }, [x, 0.782, z]);
      m.add(post(0.0025, 0.022, 0.0005, 6), '#2a211c', 'matt', [x, 0.855, z]);
      flames.add(turned([[0, 0], [0.0125, 0.012], [0.0165, 0.026], [0.009, 0.05], [0, 0.072]], { seg: 12, rows: 3 }), '#ff9a1f', 'glow', [x, 0, z]);
      flames.add(turned([[0, 0.004], [0.0075, 0.012], [0.009, 0.022], [0.0045, 0.036], [0, 0.046]], { seg: 10, rows: 2 }), '#fff3c0', 'glow', [x, 0, z + 0.009]);
    }
    parts.push({ model: flames, at: [0, 0.852, 0], move: (o, w) => {
      o.scale.set(1, 1 + 0.09 * S(w.t * 6.1) + 0.06 * S(w.t * 9.7), 1);
      o.rotation.set(-w.x * 0.05, 0, -w.z * 0.05);
    } });
  },

  /** Midsummer in the middle of winter: roses, daisies and tulips, and a butterfly that has lost its way. */
  blomster: (m, parts, c) => {
    const rnd = chance(17);
    const place = (a: number, lift: number, out: number): [V3, V3] => {
      const p = scalp(a, lift, out);
      return [p, away(p)];
    };
    const lift = (a: number) => 0.56 + 0.16 * (1 - C(a)) * 0.5;
    for (let i = 0; i < 34; i++) {
      const a = (i / 34) * PI * 2 + rnd() * 0.1;
      const [p, n] = place(a, lift(a) + (rnd() - 0.5) * 0.2, 0.085);
      const up = rnd() < 0.5 ? 1 : -1;
      const tan: V3 = [C(a), 0, -S(a)];
      const l = 0.12 + rnd() * 0.05;
      m.add(leaf([p, [p[0] + tan[0] * l * 0.4 * up + n[0] * 0.03, p[1] + up * 0.035 + 0.02, p[2] + tan[2] * l * 0.4 * up + n[2] * 0.03], [p[0] + tan[0] * l * up + n[0] * 0.02, p[1] + up * 0.075, p[2] + tan[2] * l * up + n[2] * 0.02]], (t) => 0.034 * S((0.06 + t * 0.92) * PI) + 0.002, { side: [0, 1, 0], cup: 0.5, thick: 0.007, nu: 6, nv: 9 }), ['#2f9e4f', '#4db85e', '#238a4a'][i % 3], 'satin');
    }
    const many: [() => Model, number][] = [
      [() => rose(0.088, '#ff4b7d'), 0], [() => daisy(0.092, '#ffffff', GOLD), 0.52], [() => tulip(0.066, '#ffd32a'), 0.96], [() => rose(0.076, '#a86bff'), 1.42], [() => daisy(0.08, '#8fd3ff', '#ffe27a'), 1.95],
      [() => rose(0.084, '#ff9a3a'), 2.5], [() => daisy(0.09, '#ffffff', GOLD), 3.1], [() => rose(0.08, '#ff4b7d'), 3.65], [() => tulip(0.064, '#ff6b9f'), 4.15], [() => daisy(0.084, '#ffd3e4', '#ffb52e'), 4.62], [() => rose(0.078, c.main), 5.2], [() => daisy(0.092, '#fff3a8', '#ff8a2a'), 5.76],
    ];
    for (const [make, a] of many) {
      const [p, n] = place(a, lift(a), 0.095);
      m.take(make(), p, aim([n[0], n[1] + 0.25, n[2]], rnd() * 6));
    }
    for (let i = 0; i < 20; i++) {
      const a = rnd() * PI * 2;
      const [p] = place(a, lift(a) + (rnd() - 0.5) * 0.26, 0.115);
      m.add(ball(0.016, 10, 8), i % 2 ? '#e3122f' : '#ffffff', 'patent', p);
    }
    // ribbons down the back
    for (const s of [-1, 1]) {
      const r = new Model();
      r.add(leaf([[0, 0, 0], [s * 0.05, -0.12, -0.05], [s * 0.03, -0.28, -0.04], [s * 0.09, -0.44, -0.06]], (t) => 0.022 + 0.008 * t, { thick: 0.006, cup: 0.3, nu: 4, nv: 18 }), s > 0 ? c.team : '#ffffff', 'satin');
      const p = scalp(PI - s * 0.16, 0.6, 0.11);
      parts.push({ model: r, at: p, move: swing(1.1, 5) });
    }
    // the butterfly: two wings that open and close
    for (const s of [-1, 1]) {
      const b = new Model();
      b.add(disc((a) => [s * (0.045 + 0.045 * S(a)) + 0, 0.05 + 0.05 * C(a)], 0.002, 0.004, 18), '#4fc3ff', 'glitter');
      b.add(disc((a) => [s * (0.034 + 0.034 * S(a)), -0.022 + 0.034 * C(a)], 0.002, 0.004, 16), '#2f7bff', 'glitter');
      if (s > 0) b.add(pill(0.006, 0.055, 8), '#1c1226', 'velvet', [0, 0.015, 0]);
      const at = scalp(-0.62, 0.86, 0.2);
      parts.push({ model: b, at, move: (o, w) => {
        o.position.set(at[0] + 0.03 * S(w.t * 0.9), at[1] + 0.05 + 0.03 * S(w.t * 1.7), at[2] + 0.02 * S(w.t * 1.1));
        o.rotation.set(-0.5, s * (0.5 + 0.5 * S(w.t * 8)), 0.15 * S(w.t * 0.7));
      } });
    }
  },

  /** Visitors: a saucer that hovers over the head and shines a light down on it. */
  ufo: (_m, parts, c) => {
    const y = 0.86;
    const hover = (o: THREE.Object3D, w: Wind, spin = 0) => {
      o.position.set(0.05 * S(w.t * 0.9) - w.z * 0.1, y + 0.035 * S(w.t * 1.7), 0.03 * C(w.t * 1.1) + w.x * 0.1);
      o.rotation.set(0.07 * S(w.t * 1.2) - w.x * 0.4, spin, 0.08 * C(w.t * 0.8) - w.z * 0.4, 'ZXY');
    };
    const s = new Model();
    s.add(turned([[0, -0.075], [0.09, -0.074], [0.13, -0.058], [0.24, -0.03], [0.345, 0.0], [0.36, 0.014], [0.345, 0.028], [0.22, 0.062], [0.165, 0.082], [0.14, 0.084]], { seg: 72, rows: 3 }), '#c4cee2', { of: 'steel', rough: 0.2 });
    s.add(ring(0.352, 0.0145, 72, 9), c.main, 'patent', [0, 0.014, 0], [PI / 2, 0, 0]);
    s.add(ring(0.158, 0.0165, 48, 10), GOLD, 'gold', [0, 0.084, 0], [PI / 2, 0, 0]);
    s.add(ring(0.098, 0.014, 40, 9), '#8ff7ff', 'glow', [0, -0.071, 0], [PI / 2, 0, 0]);
    // the pilot
    s.add(turned([[0.03, 0.05], [0.055, 0.075], [0.045, 0.12], [0.02, 0.14]], { seg: 20, rows: 3 }), '#3fbf62', 'satin', [0, 0.01, 0]);
    s.add(ball(0.066, 24, 18), '#62e07e', { of: 'satin', rough: 0.4 }, [0, 0.176, 0.004], [0, 0, 0], [1.08, 0.92, 0.95]);
    for (const q of [-1, 1]) {
      s.add(ball(0.0245, 16, 12), '#14101f', { of: 'patent', rough: 0.08 }, [q * 0.031, 0.176, 0.052], [0, 0, q * 0.35], [0.85, 1.25, 0.6]);
      s.add(ball(0.006, 8, 6), '#ffffff', 'glow', [q * 0.031 - 0.008, 0.188, 0.066]);
      s.add(tube([[q * 0.025, 0.228, 0], [q * 0.04, 0.262, 0.004], [q * 0.06, 0.275, 0.01]], () => 0.0052, { sides: 6, rings: 10 }), '#62e07e', 'satin');
      s.add(ball(0.0125, 10, 8), '#ffe04a', 'glow', [q * 0.062, 0.278, 0.011]);
    }
    s.add(tube([[-0.018, 0.143, 0.062], [0, 0.137, 0.067], [0.018, 0.143, 0.062]], () => 0.0042, { sides: 5, rings: 8 }), '#1c5a30', 'matt');
    parts.push({ model: s, at: [0, y, 0], move: (o, w) => hover(o, w) });
    const l = new Model();
    const cols = ['#ff5b6e', '#ffd84a', '#5bf0a0', '#5bb8ff', '#ff7ae0'];
    for (let i = 0; i < 15; i++) {
      const a = (i / 15) * PI * 2;
      l.add(ball(0.0215, 14, 10), cols[i % 5], 'glow', [S(a) * 0.272, 0.049, C(a) * 0.272], [0, 0, 0], [1, 0.8, 1]);
    }
    parts.push({ model: l, at: [0, y, 0], move: (o, w) => hover(o, w, w.t * 0.9) });
    const g = new Model();
    g.add(dome(0.15, PI * 0.5, 32, 12), '#dff1ff', 'gem', [0, 0.084, 0], [0, 0, 0], [1, 1.42, 1]);
    parts.push({ model: g, at: [0, y, 0], as: 'glass', move: (o, w) => hover(o, w) });
    const b = new Model();
    const [hot, cold] = [new THREE.Color('#8ff7ff'), new THREE.Color('#000000')];
    b.add(turned([[0.3, -0.4], [0.2, -0.24], [0.1, -0.075]], { seg: 40, rows: 6 }), (_x, h, _z, o) => void o.copy(cold).lerp(hot, Math.pow(soft(-0.4, -0.08, h), 1.4)), 'matt');
    parts.push({ model: b, at: [0, y, 0], as: 'beam', move: (o, w) => hover(o, w) });
  },

  /** A rubber duck in a bath of foam – dressed for New Year. */
  and: (m, parts, c) => {
    const rnd = chance(23);
    // foam
    const k = new Clay([-0.5, 0.2, -0.5], [0.5, 0.72, 0.5], 0.026);
    k.egg([0, 0.4, -0.01], [0.26, 0.1, 0.26], '#ffffff');
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * PI * 2 + rnd() * 0.2;
      const r = 0.2 + rnd() * 0.1;
      const s = 0.055 + rnd() * 0.045;
      k.egg([S(a) * r, 0.4 + rnd() * 0.06 - (r - 0.2) * 0.5, C(a) * r - 0.01], [s, s, s], '#ffffff', 0.018);
    }
    m.add(k.skin(), (_x, y, _z, o) => void o.set('#ffffff').lerp(new THREE.Color('#cfe6ff'), soft(0.46, 0.34, y) * 0.8), { of: 'icing', rough: 0.45 });
    const b = new Model();
    for (let i = 0; i < 9; i++) {
      const a = i * 2.4;
      const r = 0.2 + 0.13 * rnd();
      b.add(ball(0.028 + rnd() * 0.035, 16, 12), '#e8f6ff', 'gem', [S(a) * r, 0.02 + rnd() * 0.12, C(a) * r]);
    }
    parts.push({ model: b, at: [0, 0.45, -0.01], as: 'glass', move: (o, w) => o.position.set(0, 0.45 + 0.012 * S(w.t * 1.3), -0.01) });
    // the duck
    const d = new Model();
    const q = new Clay([-0.24, -0.12, -0.3], [0.24, 0.46, 0.28], 0.0165);
    const yellow = '#ffd21f';
    q.egg([0, 0.05, -0.03], [0.165, 0.125, 0.2], yellow);
    q.limb([0, 0.09, -0.15], [0, 0.17, -0.245], 0.075, 0.02, yellow, 0.05);
    q.egg([0, 0.245, 0.07], [0.118, 0.112, 0.114], yellow, 0.06);
    for (const s of [-1, 1]) q.egg([s * 0.155, 0.07, -0.05], [0.035, 0.07, 0.115], yellow, 0.02);
    d.add(q.skin(), yellow, { of: 'patent', rough: 0.28, coat: 0.9 });
    d.add(ball(0.055, 22, 14), '#ff7a1a', { of: 'patent', rough: 0.3 }, [0, 0.235, 0.178], [0.12, 0, 0], [1.1, 0.36, 1.0]);
    d.add(ball(0.044, 20, 12), '#f0600a', { of: 'patent', rough: 0.3 }, [0, 0.216, 0.17], [0.3, 0, 0], [1.0, 0.3, 0.9]);
    for (const s of [-1, 1]) {
      d.add(ball(0.025, 18, 12), '#15121c', { of: 'patent', rough: 0.08 }, [s * 0.056, 0.275, 0.158], [0, s * 0.35, 0], [0.9, 1.15, 0.6]);
      d.add(ball(0.0072, 8, 6), '#ffffff', 'glow', [s * 0.056 - 0.007, 0.287, 0.174]);
    }
    const hat = new Model();
    hat.add(turned([[0.058, 0], [0.066, 0.002], [0.04, 0.07], [0.006, 0.145]], { seg: 26, rows: 3 }), c.main, { of: 'patent', print: 'dots', ink: '#ffffff', size: 0.05 });
    tinsel(hat, spread([0, 0.147, 0], 0.006, 26), 0.035, [GOLD, '#ffffff'], 4);
    d.take(hat, [0.02, 0.335, 0.055], [-0.05, 0, -0.2]);
    bow(d, c.team, 'satin', [0, 0.142, 0.158], [-0.35, 0, 0], 0.062, 0.5);
    parts.push({ model: d, at: [0, 0.5, -0.01], move: (o, w) => {
      o.position.y = 0.5 + 0.014 * S(w.t * 2.1);
      o.rotation.set(0.05 * S(w.t * 1.6) - w.x * 0.3, 0.16 * S(w.t * 0.7), 0.06 * S(w.t * 2.1 + 1) - w.z * 0.3);
    } });
  },
};
function STAR(r: number): THREE.BufferGeometry {
  return plate((s) => star(s, r, 0.5), r * 0.55, r * 0.14);
}

/** An ear that now and then turns towards a sound. */
function twitch(s: number, x: number, y: number, z: number): (o: THREE.Object3D, w: Wind) => void {
  return (o, w) => {
    const k = (w.t * 0.37 + (s > 0 ? 0.45 : 0)) % 1;
    const q = k < 0.09 ? S((k / 0.09) * PI) * S((k / 0.09) * PI * 3) : 0;
    o.rotation.set(x - w.x * 0.5, y + s * 0.3 * q, z - s * 0.22 * q - w.z * 0.5);
  };
}
/** Something long and soft that stands up, and comes along a little late. */
function sway(gain: number, late: number, rest: V3): (o: THREE.Object3D, w: Wind) => void {
  const go = swing(gain, late);
  const h = new THREE.Object3D();
  return (o, w) => {
    go(h, w);
    o.rotation.set(rest[0] - h.rotation.x * 0.8 + 0.03 * S(w.t * 1.6), rest[1], rest[2] - h.rotation.z * 0.8 + 0.025 * S(w.t * 1.1 + rest[1] * 9));
  };
}

/** What sits on the head. */
export function hat(id: HatId, c: HatCtx): { model: Model; parts: Part[] } {
  const model = new Model();
  const parts: Part[] = [];
  if (id !== 'none') HATS[id](model, parts, c);
  return { model, parts };
}

/** Glasses, beards and the like. Made together with the head. */
export function extra(m: Model, parts: Part[], id: ExtraId, c: HatCtx): void {
  EXTRAS[id]?.(m, parts, c);
  if (id === 'briller') {
    const glass = new Model();
    for (const s of [-1, 1]) {
      const at: V3 = [s * 0.168, 0.024, 0.478];
      const rot: V3 = [0, s * 0.2, 0];
      m.add(ring(0.146, 0.0145, 48, 12), '#2a2233', { of: 'patent', rough: 0.25 }, at, rot, [1.02, 0.96, 1]);
      glass.add(ball(0.143, 28, 16), '#dff1ff', 'gem', [at[0], at[1], at[2] - 0.004], rot, [1.0, 0.94, 0.09]);
      m.add(tube([[s * 0.302, 0.045, 0.448], [s * 0.41, 0.052, 0.31], [s * 0.462, 0.05, 0.05], [s * 0.468, 0.02, -0.06]], () => 0.0125, { sides: 8, rings: 18, flat: 0.8 }), '#2a2233', { of: 'patent', rough: 0.25 });
      m.add(ball(0.012, 10, 8), '#ffd98a', 'gold', [s * 0.304, 0.045, 0.46]);
    }
    m.add(tube([[-0.034, 0.03, 0.508], [0, 0.05, 0.522], [0.034, 0.03, 0.508]], () => 0.0125, { sides: 8, rings: 10 }), '#2a2233', { of: 'patent', rough: 0.25 });
    parts.push({ model: glass, at: [0, 0, 0], as: 'glass' });
  }
  if (id === 'moustache') {
    const rnd = chance(7);
    const tone = new THREE.Color(c.hair);
    for (const s of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const y = -0.112 - i * 0.009;
        const p: V3[] = [];
        for (let k = 0; k <= 5; k++) {
          const t = k / 5;
          const a = s * (0.02 + t * (0.5 - i * 0.03));
          const q = onHead(c.grown, a, Math.asin(Math.max(-0.99, (y - 0.03 * S(t * PI) + 0.055 * t * t * t - 0.004 * i) / 0.42)), 0.022 + 0.012 * S(t * PI));
          p.push(q);
        }
        m.add(tube(p, (t) => 0.0265 * (0.7 + 0.5 * S(Math.min(1, t * 1.9) * PI * 0.5)) * (1 - 0.88 * Math.pow(t, 2.2)), { sides: 9, rings: 16, strands: 6, flat: 0.8 }), tone.clone().multiplyScalar(0.8 + rnd() * 0.4), 'hair');
      }
    }
  }
}
/** … more of them, in a table. */
const EXTRAS: Partial<Record<ExtraId, (m: Model, parts: Part[], c: HatCtx) => void>> = {
  /** Mirrored sunglasses. */
  solbriller: (m, _p, _c) => {
    const lens = (s: number) => (a: number): [number, number] => {
      const [x, y] = [S(a), C(a)];
      const flat = Math.pow(Math.abs(x) ** 3 + Math.abs(y) ** 3, -1 / 3);
      return [s * x * flat * 0.152 * (1 + 0.05 * y), y * flat * (y > 0 ? 0.105 : 0.125) + 0.0];
    };
    for (const s of [-1, 1]) {
      const at: V3 = [s * 0.168, 0.03, 0.486];
      const rot: V3 = [0, s * 0.2, 0];
      m.add(disc(lens(s), 0.03, 0.012), (_x, y, _z, o) => void o.set('#ff8a2a').lerp(new THREE.Color('#6a3cff'), soft(-0.08, 0.04, y)).lerp(new THREE.Color('#12b9d6'), soft(0.05, 0.14, y)), { of: 'patent', metal: 0.9, rough: 0.1 }, at, rot);
      m.add(frame(lens(s), 0.0165, 70), '#1d1a28', { of: 'patent', rough: 0.2 }, at, rot);
      m.add(tube([[s * 0.31, 0.075, 0.455], [s * 0.42, 0.075, 0.31], [s * 0.465, 0.06, 0.05], [s * 0.468, 0.02, -0.06]], () => 0.0165, { sides: 8, rings: 18, flat: 0.6 }), '#1d1a28', { of: 'patent', rough: 0.2 });
      m.add(ball(0.0125, 10, 8), GOLD, 'gold', [s * 0.322, 0.078, 0.462]);
    }
    m.add(tube([[-0.03, 0.055, 0.512], [0, 0.066, 0.522], [0.03, 0.055, 0.512]], () => 0.0165, { sides: 8, rings: 10 }), '#1d1a28', { of: 'patent', rough: 0.2 });
  },

  /** Party glasses: two golden stars. */
  stjernebriller: (m, parts, _c) => {
    const st = (a: number): [number, number] => {
      const k = Math.abs(((((a * 5) / (PI * 2)) % 1) + 1) % 1 - 0.5) * 2; // 1 at a point, 0 between two
      const r = lerp(0.128, 0.218, Math.pow(k, 1.35));
      return [S(a) * r, C(a) * r];
    };
    const g = new Model();
    for (const s of [-1, 1]) {
      const at: V3 = [s * 0.186, 0.028, 0.492];
      const rot: V3 = [0, s * 0.24, s * -0.1];
      m.add(frame(st, 0.0185, 120, 60), GOLD, 'gold', at, rot);
      g.add(disc(st, 0.01, 0.006, 60), '#ff9ad0', 'gem', [at[0], at[1], at[2] - 0.004], rot);
      m.add(tube([[s * 0.35, 0.09, 0.44], [s * 0.43, 0.08, 0.31], [s * 0.468, 0.06, 0.05], [s * 0.47, 0.02, -0.06]], () => 0.0135, { sides: 8, rings: 18, flat: 0.7 }), GOLD, 'gold');
    }
    m.add(tube([[-0.045, 0.03, 0.516], [0, 0.046, 0.526], [0.045, 0.03, 0.516]], () => 0.0145, { sides: 8, rings: 10 }), GOLD, 'gold');
    parts.push({ model: g, at: [0, 0, 0], as: 'glass' });
  },

  /** An eye patch with a skull on it. */
  klap: (m, _p, _c) => {
    const at: V3 = [0.168, 0.03, 0.452];
    const rot: V3 = [0, 0.2, 0];
    const shape = (a: number): [number, number] => {
      const y = C(a);
      return [S(a) * 0.168 * (1 - 0.14 * Math.max(0, -y)), y > 0 ? 0.135 * Math.pow(y, 0.75) : y * 0.165];
    };
    m.add(disc(shape, 0.062, 0.02), '#1d1a28', 'leather', at, rot);
    m.add(frame(shape, 0.0105, 70), '#3a3448', 'leather', at, rot);
    const round: V3[] = [];
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * PI * 2;
      // up over the forehead on one side, down under the ear on the other
      const l = 0.36 - 0.34 * S(a - 0.34);
      round.push(Math.cos(a) > 0 ? onHead(true, a, l * 0.86 + 0.06, 0.012) : scalp(a, l, 0.05));
    }
    m.add(tube(round, () => 0.0125, { closed: true, sides: 8, rings: 90, flat: 0.5 }), '#1d1a28', 'leather');
    const g = new Model();
    g.add(ball(0.036, 18, 12), '#fff6e2', 'bone', [0, 0.008, 0], [0, 0, 0], [1, 0.95, 0.5]);
    g.add(block(0.038, 0.026, 0.02, 0.008), '#fff6e2', 'bone', [0, -0.024, 0.002]);
    for (const s of [-1, 1]) g.add(ball(0.0105, 10, 8), '#1d1a28', 'matt', [s * 0.0145, 0.005, 0.0145]);
    m.take(g, [0.178, 0.035, 0.522], [0, 0.2, 0]);
  },

  /** A big bushy beard. */
  skaeg: (m, _p, c) => {
    const rnd = chance(19);
    const base = new THREE.Color(c.hair);
    const tone = () => base.clone().multiplyScalar(0.78 + rnd() * 0.42);
    for (const [lift, n, from, to, long] of [[-0.3, 5, 0.86, 1.62, 0.13], [-0.52, 7, 0.52, 1.6, 0.17], [-0.74, 8, 0.0, 1.5, 0.2], [-0.98, 7, 0.0, 1.35, 0.2], [-1.2, 5, 0.0, 1.0, 0.18]] as const) {
      for (const s of [-1, 1]) {
        for (let i = 0; i < n; i++) {
          const a = s * (lerp(from, to, i / (n - 1)) + (rnd() - 0.5) * 0.08);
          if (from === 0 && i === 0 && s < 0) continue;
          const p = onHead(c.grown, a, lift, 0.004);
          const q = onHead(c.grown, a * 0.94, lift - 0.16, 0.055);
          const l = long * (0.85 + rnd() * 0.3);
          m.add(lock([p, q, [q[0] * 0.95 + (rnd() - 0.5) * 0.02, q[1] - l * 0.6, q[2] * 0.985 + 0.018], [q[0] * 0.82 + (rnd() - 0.5) * 0.04, q[1] - l, q[2] * 0.94 + 0.012]], 0.052, 0.03, { rings: 10, sides: 8, strands: 6 }), tone(), 'hair');
        }
      }
    }
    extra(m, _p, 'moustache', c);
  },

  /** Red, round and shiny. */
  klovn: (m, _p, _c) => {
    m.add(ball(0.088, 34, 24), '#f0142f', { of: 'patent', rough: 0.16 }, [0, -0.052, 0.498]);
    for (const s of [-1, 1]) {
      const p = onHead(true, s * 0.72, -0.22, 0.004);
      m.add(ball(0.058, 24, 10), '#ff5b6e', { of: 'satin', rough: 0.6 }, p, [0.2, s * 0.72, 0], [1, 1, 0.12]);
    }
  },

  /** A hero's mask – or one for a masked ball: sequins, gold and feathers. */
  maske: (m, _p, c) => {
    const half: [number, number][] = [[0, 0.115], [0.1, 0.17], [0.24, 0.205], [0.36, 0.25], [0.47, 0.32], [0.445, 0.16], [0.41, 0.02], [0.31, -0.115], [0.17, -0.135], [0.07, -0.075], [0, -0.012]];
    const all = [...half, ...half.slice(1, -1).reverse().map(([x, y]): [number, number] => [-x, y])];
    const curve = new THREE.CatmullRomCurve3(all.map(([x, y]) => new THREE.Vector3(x, y, 0)), true, 'centripetal');
    const edge = curve.getPoints(90);
    const g = plate((s) => {
      s.setFromPoints(edge.slice(0, -1).map((p) => new THREE.Vector2(p.x, p.y)));
      for (const k of [-1, 1]) {
        const h = new THREE.Path();
        h.absellipse(k * 0.166, 0.03, 0.156, 0.148, 0, PI * 2, true, 0);
        s.holes.push(h);
      }
    }, 0.022, 0.006, 26);
    const R = 0.472;
    m.add(wrapped(g, R), c.main, { of: 'sequin', fine: 1.5 });
    const onto = (x: number, y: number, z = 0): V3 => [S(x / R) * (R + z), y, C(x / R) * (R + z)];
    m.add(tube(edge.slice(0, -1).filter((_, i) => i % 2 === 0).map((p) => onto(p.x, p.y)), () => 0.0125, { closed: true, sides: 8, rings: 130 }), GOLD, 'gold');
    for (const k of [-1, 1]) m.add(tube(Array.from({ length: 24 }, (_, i): V3 => onto(k * 0.166 + S((i / 24) * PI * 2) * 0.158, 0.03 + C((i / 24) * PI * 2) * 0.15, 0.004)), () => 0.0095, { closed: true, sides: 7, rings: 60 }), GOLD, 'gold');
    m.add(new THREE.OctahedronGeometry(0.036, 1), c.team, 'gem', onto(0, 0.125, 0.02), [0, 0, 0], [0.85, 1.25, 0.6]);
    [[-0.3, 0.27, '#ffffff'], [-0.12, 0.33, c.team], [0.08, 0.3, c.main]].forEach(([a, l, col]) => {
      const p = onto(-0.43, 0.27, 0.01);
      const [q, h] = [a as number, l as number];
      m.add(leaf([p, [p[0] - 0.05 + q * 0.12, p[1] + h * 0.5, p[2] - 0.03], [p[0] - 0.13 + q * 0.4, p[1] + h, p[2] - 0.1]], (t) => 0.04 * Math.pow(S((0.05 + t * 0.92) * PI), 0.6) * (1 - 0.14 * Math.abs(S(t * 32))), { side: [0.8, 0, 0.5], thick: 0.008, nu: 6, nv: 34 }), col as string, 'felt');
    });
  },
};
