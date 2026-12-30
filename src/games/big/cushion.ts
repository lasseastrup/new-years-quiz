import * as THREE from 'three';
import { ball, taper, type V3 } from '../../figures/shapes.ts';
import { Build, type Mats } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE CUSHION ONE THROWS (and that flies through the air in Kurt's film): two
//  pieces of striped cloth sewn together and stuffed until the sides are pulled
//  in, with a cord along the seam and a tassel in each corner.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
/** Across, how thick it is, and the other way. */
const SIZE: V3 = [1.9, 0.98, 1.36];
const CREAM = '#f3e9da';
const GOLD = ['#ffd76a', '#dda53a'];
/** An odd number, so that it's the same from both ends. */
const STRIPES = 9;

const near = (q: number): number => THREE.MathUtils.smoothstep(Math.abs(q), 0.45, 0.92);

/**
 * A point of the cloth. a and b go from seam to seam (−90° to 90°, which puts the points close together where it
 * curves the most), and `s` is the upper (1) or the lower (−1) piece.
 */
function at(out: THREE.Vector3, a: number, b: number, s: number): THREE.Vector3 {
  const [w, h, d] = SIZE;
  const [u, v] = [Math.sin(a), Math.sin(b)];
  const [cu, cv] = [Math.max(0, Math.cos(a)), Math.max(0, Math.cos(b))];
  // the cloth gathers along the seams
  const folds = Math.sin(v * 17 + s * 1.3) * near(u) + Math.sin(u * 23 - s * 0.7) * near(v);
  return out.set(
    (u * w * (1 - 0.075 * cv * cv * Math.abs(u) ** 3)) / 2,
    (s * h * (cu * cv) ** 0.8 * (1 + 0.075 * folds)) / 2,
    (v * d * (1 - 0.1 * cu * cu * Math.abs(v) ** 3)) / 2,
  );
}

/** The strip of the two pieces that lies between a0 and a1. */
function strip(a0: number, a1: number, nv = 18): THREE.BufferGeometry {
  const nu = Math.max(2, Math.ceil((a1 - a0) / 0.15));
  const pos: number[] = [];
  const nor: number[] = [];
  const idx: number[] = [];
  const [p, q, du, dv] = [0, 0, 0, 0].map(() => new THREE.Vector3());
  const e = 0.03;
  const lim = (k: number) => THREE.MathUtils.clamp(k, -HALF, HALF);
  for (const s of [1, -1]) {
    const from = pos.length / 3;
    for (let i = 0; i <= nu; i++) {
      for (let j = 0; j <= nv; j++) {
        const a = a0 + ((a1 - a0) * i) / nu;
        const b = -HALF + (Math.PI * j) / nv;
        // (worked out, not taken from the triangles: the stripes are separate pieces, and nobody should see that)
        du.copy(at(p, lim(a + e), b, s)).sub(at(q, lim(a - e), b, s));
        dv.copy(at(p, a, lim(b + e), s)).sub(at(q, a, lim(b - e), s));
        du.cross(dv).normalize();
        if (du.y * s < 0) du.negate();
        at(p, a, b, s);
        pos.push(p.x, p.y, p.z);
        nor.push(du.x, du.y, du.z);
      }
    }
    for (let i = 0; i < nu; i++) {
      for (let j = 0; j < nv; j++) {
        const k = from + i * (nv + 1) + j;
        const [x, y, z, w] = [k, k + 1, k + nv + 1, k + nv + 2];
        if (s > 0) idx.push(x, y, z, y, w, z);
        else idx.push(x, z, y, y, z, w);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setIndex(idx);
  return g;
}

function sew(mats: Mats, color: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const cloth = mats.get('cloth', 0.3, { tint: 0.15 });
  for (let i = 0; i < STRIPES; i++) {
    const edge = (k: number) => Math.asin((k / STRIPES) * 2 - 1);
    b.add(cloth, strip(edge(i), edge(i + 1)), i % 2 ? CREAM : color);
  }
  // the cord, one piece for each side
  const p = new THREE.Vector3();
  for (const side of [-1, 1]) {
    for (const long of [true, false]) {
      const line = Array.from({ length: 9 }, (_, i): V3 => {
        const k = -HALF + (Math.PI * i) / 8;
        at(p, long ? k : side * HALF, long ? side * HALF : k, 1);
        return [p.x, 0, p.z];
      });
      b.add(cloth, taper(line, [0.034, 0.034], 6, 14), GOLD[0]);
    }
  }
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      b.at([(x * SIZE[0]) / 2, 0, (z * SIZE[2]) / 2], [0, Math.atan2(x, z * 0.8), 0]);
      b.add(cloth, ball(0.072, 11, 8), GOLD[0], [0, 0, 0.02]);
      b.add(cloth, taper([[0, 0, 0.07], [0, 0, 0.12]], [0.05, 0.05], 8, 1), GOLD[1]);
      for (let i = 0; i < 7; i++) {
        // one in the middle, and the others around it
        const [c, s, r] = i ? [Math.cos((i * Math.PI) / 3), Math.sin((i * Math.PI) / 3), 1] : [0, 0, 0];
        const long = 0.33 + 0.035 * Math.sin(i * 2.4 + x + z * 2);
        b.add(cloth, taper([[c * 0.024 * r, s * 0.024 * r, 0.1], [c * 0.05 * r, s * 0.05 * r, 0.2], [c * 0.066 * r, s * 0.066 * r, long]], [0.032, 0.029, 0.018], 5, 3), GOLD[i % 2]);
      }
    }
  }
  b.at();
  b.into(g);
  // everybody throws the same one
  g.traverse((o) => (o.userData.shared = true));
  return g;
}

const made = new WeakMap<Mats, Map<string, THREE.Group>>();

/** Stripes in the team's colour. Lies flat (its thin side is y). They share their geometry, so throwing one costs nothing. */
export function cushionOf(mats: Mats, color: string, size = 1): THREE.Group {
  let mine = made.get(mats);
  if (!mine) made.set(mats, (mine = new Map()));
  let one = mine.get(color);
  if (!one) mine.set(color, (one = sew(mats, color)));
  const g = one.clone();
  g.scale.setScalar(size);
  return g;
}
