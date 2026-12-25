import { MeshoptSimplifier } from 'three/addons/libs/meshopt_simplifier.module.js';

// ─────────────────────────────────────────────────────────────────────────────
//  The helper behind FarShapes (see bowl-far.ts): it makes simpler versions of
//  shapes. It has a thread of its own, so the picture never stands still for it.
// ─────────────────────────────────────────────────────────────────────────────

/** A shape that somebody wants simpler versions of. */
export interface Job {
  /** Its triangles (null = every three corners are one). */
  index: Uint32Array | null;
  position: Float32Array;
  /** Six numbers for each corner: which way it looks, and its colour. */
  looks: Float32Array;
  /** How far off each version may be, in the shape's own units (the finest first). */
  errors: number[];
}

/** Things smaller than this many times the error are treated more gently: a strewn sweet that's three pixels long has to stay one. */
const SMALL = 12;
/** How much worse than a corner in the wrong place it is when something looks the wrong way, or has the wrong colour. */
const TURN = 5;
const PAINT = 12;

/** The answer is one list of triangles for each error – or null, if it can't be done here. */
self.onmessage = async ({ data }: MessageEvent<Job>) => {
  const answer = (lists: Uint32Array[] | null) => (self as unknown as Worker).postMessage(lists, lists?.map((l) => l.buffer) ?? []);
  try {
    await MeshoptSimplifier.ready;
    answer(simplify(data));
  } catch {
    answer(null);
  }
};

function simplify({ index: real, position, looks, errors }: Job): Uint32Array[] {
  const size = MeshoptSimplifier.getScale(position, 3);
  const simpler = (list: Uint32Array, e: number, turn: number) => {
    if (!list.length) return list;
    // (the library counts a wrong colour less the smaller the triangle is, compared with the whole shape: this makes up for it)
    const k = Math.sqrt(e / (3 * size));
    const [t, p] = [turn * k, PAINT * k];
    return MeshoptSimplifier.simplifyWithAttributes(list, position, 3, looks, 6, [t, t, t, p, p, p], null, 0, e, ['ErrorAbsolute', 'Permissive'])[0];
  };
  let index = weld(position, looks, real);
  return errors.map((e) => {
    const [big, small] = sort(position, index, SMALL * e);
    index = join(simpler(big, e, TURN), simpler(small, e / 2, 0));
    return index.slice();
  });
}

/** The worlds are built of loose triangles. Corners that are the same in every way become one, so it can be seen what hangs together. */
function weld(position: Float32Array, looks: Float32Array, index: Uint32Array | null): Uint32Array {
  const n = position.length / 3;
  const [p, l] = [new Int32Array(position.buffer), new Int32Array(looks.buffer)];
  let size = 1;
  while (size < n * 2) size *= 2;
  const table = new Int32Array(size).fill(-1);
  const to = new Uint32Array(n);
  for (let i = 0; i < n; i++) {
    let h = 0;
    for (let k = i * 3; k < i * 3 + 3; k++) h = Math.imul(h ^ p[k], 0x9e3779b1) ^ (h >>> 15);
    for (let k = i * 6; k < i * 6 + 6; k++) h = Math.imul(h ^ l[k], 0x85ebca6b) ^ (h >>> 13);
    h = (h ^ (h >>> 16)) & (size - 1);
    while (table[h] >= 0 && !same(p, l, table[h], i)) h = (h + 1) & (size - 1);
    if (table[h] < 0) table[h] = i;
    to[i] = table[h];
  }
  return index ? index.map((i) => to[i]) : to;
}
function same(p: Int32Array, l: Int32Array, a: number, b: number): boolean {
  for (let k = 0; k < 3; k++) if (p[a * 3 + k] !== p[b * 3 + k]) return false;
  for (let k = 0; k < 6; k++) if (l[a * 6 + k] !== l[b * 6 + k]) return false;
  return true;
}

/** The triangles of everything that's big, and those of the small things (none of its sides is longer than `limit`). */
function sort(position: Float32Array, index: Uint32Array, limit: number): [Uint32Array, Uint32Array] {
  const up = MeshoptSimplifier.generatePositionRemap(position, 3);
  const root = (i: number) => {
    while (up[i] !== i) i = up[i] = up[up[i]];
    return i;
  };
  for (let t = 0; t < index.length; t += 3) {
    const a = root(index[t]);
    up[root(index[t + 1])] = a;
    up[root(index[t + 2])] = a;
  }
  const n = position.length / 3;
  const lo = new Float32Array(n * 3).fill(Infinity);
  const hi = new Float32Array(n * 3).fill(-Infinity);
  for (const i of index) {
    const r = root(i);
    for (let k = 0; k < 3; k++) {
      const v = position[i * 3 + k];
      if (v < lo[r * 3 + k]) lo[r * 3 + k] = v;
      if (v > hi[r * 3 + k]) hi[r * 3 + k] = v;
    }
  }
  const [big, small]: [number[], number[]] = [[], []];
  for (let t = 0; t < index.length; t += 3) {
    const r = root(index[t]) * 3;
    const side = Math.max(hi[r] - lo[r], hi[r + 1] - lo[r + 1], hi[r + 2] - lo[r + 2]);
    (side < limit ? small : big).push(index[t], index[t + 1], index[t + 2]);
  }
  return [Uint32Array.from(big), Uint32Array.from(small)];
}

function join(a: Uint32Array, b: Uint32Array): Uint32Array {
  const out = new Uint32Array(a.length + b.length);
  out.set(a);
  out.set(b, a.length);
  return out;
}
