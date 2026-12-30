import * as THREE from 'three';
import { mergeGeometries, mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { FONT_FUN } from '../textures.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Solid letters in the show's own typeface. A browser won't tell what a letter
//  looks like, but it will gladly draw one: so each is drawn big, its edge is
//  followed all the way round (marching squares, halfway between ink and paper),
//  and what comes out is given some depth and a bevel. Then it's a thing like
//  any other, in gold if that's what one wants.
//
//  The typeface has to be loaded first (the show sees to that at the start).
// ─────────────────────────────────────────────────────────────────────────────

/** How tall a letter is drawn, in pixels. */
const EM = 200;
const PAD = 14;

interface Outline {
  /** Units: the em is 1, and the baseline is y = 0. */
  shapes: THREE.Shape[];
  /** How far to the next letter. */
  step: number;
}
const known = new Map<string, Outline>();

type P = [number, number];

/** Points that make no difference go away. */
function simplify(pts: P[], tol: number): P[] {
  if (pts.length < 4) return pts;
  const keep = new Uint8Array(pts.length);
  // (a loop has no ends: begin with the two points that are furthest apart from each other, more or less)
  let far = 0;
  let best = -1;
  pts.forEach(([x, y], i) => {
    const d = (x - pts[0][0]) ** 2 + (y - pts[0][1]) ** 2;
    if (d > best) [best, far] = [d, i];
  });
  keep[0] = keep[far] = 1;
  const work: [number, number][] = [[0, far], [far, pts.length]];
  while (work.length) {
    const [a, b] = work.pop()!;
    const [ax, ay] = pts[a];
    const [bx, by] = pts[b % pts.length];
    const len = Math.hypot(bx - ax, by - ay) || 1e-6;
    let most = tol;
    let at = -1;
    for (let i = a + 1; i < b; i++) {
      const d = Math.abs((pts[i][0] - ax) * (by - ay) - (pts[i][1] - ay) * (bx - ax)) / len;
      if (d > most) [most, at] = [d, i];
    }
    if (at < 0) continue;
    keep[at] = 1;
    work.push([a, at], [at, b]);
  }
  return pts.filter((_, i) => keep[i]);
}

const area = (p: P[]): number => p.reduce((s, [x, y], i) => s + x * p[(i + 1) % p.length][1] - p[(i + 1) % p.length][0] * y, 0) / 2;
function inside([x, y]: P, loop: P[]): boolean {
  let on = false;
  for (let i = 0, j = loop.length - 1; i < loop.length; j = i++) {
    const [xi, yi] = loop[i];
    const [xj, yj] = loop[j];
    if (yi > y !== yj > y && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) on = !on;
  }
  return on;
}

/** The edges of what is drawn: loops with the ink on the same side all the way round. */
function trace(ink: (x: number, y: number) => number, w: number, h: number): P[][] {
  const next = new Map<number, number>();
  const at = new Map<number, P>();
  const mid = (a: number, b: number) => (0.5 - a) / (b - a || 1e-6);
  for (let y = 0; y < h - 1; y++) {
    for (let x = 0; x < w - 1; x++) {
      const c = [ink(x, y), ink(x + 1, y), ink(x + 1, y + 1), ink(x, y + 1)];
      const on = c.map((v) => v >= 0.5);
      if (on.every((v) => v === on[0])) continue;
      // the four sides of the cell: which one it is in the whole picture, and where the edge crosses it
      const sides: [number, P][] = [
        [2 * (y * w + x), [x + mid(c[0], c[1]), y]],
        [2 * (y * w + x + 1) + 1, [x + 1, y + mid(c[1], c[2])]],
        [2 * ((y + 1) * w + x), [x + mid(c[3], c[2]), y + 1]],
        [2 * (y * w + x) + 1, [x, y + mid(c[0], c[3])]],
      ];
      // walking round the cell's corners: the edge comes in where paper turns into ink, and leaves where ink turns into paper
      for (let i = 0; i < 4; i++) {
        if (on[i] || !on[(i + 1) % 4]) continue;
        let j = (i + 1) % 4;
        while (on[(j + 1) % 4]) j = (j + 1) % 4;
        const [a, pa] = sides[i];
        const [b, pb] = sides[j];
        next.set(a, b);
        at.set(a, pa);
        at.set(b, pb);
      }
    }
  }
  const loops: P[][] = [];
  const done = new Set<number>();
  for (const start of next.keys()) {
    if (done.has(start)) continue;
    const loop: P[] = [];
    let k: number | undefined = start;
    while (k !== undefined && !done.has(k)) {
      done.add(k);
      loop.push(at.get(k)!);
      k = next.get(k);
    }
    if (loop.length > 8) loops.push(loop);
  }
  return loops;
}

function outline(letter: string, font: string): Outline {
  const key = `${letter}|${font}`;
  const old = known.get(key);
  if (old) return old;
  const c = document.createElement('canvas');
  let g = c.getContext('2d', { willReadFrequently: true })!;
  const f = `700 ${EM}px ${font}`;
  g.font = f;
  const step = g.measureText(letter).width;
  const w = (c.width = Math.ceil(step + PAD * 4));
  const h = (c.height = Math.ceil(EM * 1.5));
  g = c.getContext('2d', { willReadFrequently: true })!;
  g.font = f;
  g.textBaseline = 'alphabetic';
  const base = EM * 1.12;
  g.fillText(letter, PAD * 2, base);
  const px = g.getImageData(0, 0, w, h).data;
  const loops = trace((x, y) => px[(y * w + x) * 4 + 3] / 255, w, h)
    .map((l) => simplify(l, 0.32).map(([x, y]): P => [(x - PAD * 2) / EM, (base - y) / EM]))
    .filter((l) => l.length > 2 && Math.abs(area(l)) > 2e-4);
  // the ink's own edges turn one way round, the holes in it the other
  const sign = loops.length ? Math.sign(area(loops.reduce((a, b) => (Math.abs(area(b)) > Math.abs(area(a)) ? b : a)))) : 1;
  const path = (l: P[]) => l.map(([x, y]) => new THREE.Vector2(x, y));
  const solid = loops.filter((l) => Math.sign(area(l)) === sign);
  const shapes = solid.map((l) => new THREE.Shape(path(l)));
  for (const l of loops) {
    if (Math.sign(area(l)) === sign) continue;
    const i = solid.findIndex((o) => inside(l[0], o));
    if (i >= 0) shapes[i].holes.push(new THREE.Path(path(l)));
  }
  const out = { shapes, step: step / EM };
  known.set(key, out);
  return out;
}

export interface LetterOpts {
  /** How tall a capital is (world units). */
  height?: number;
  /** From front to back, and how rounded the edges are; both as a part of the height. */
  depth?: number;
  bevel?: number;
  /** Extra room between the letters, as a part of the height. */
  gap?: number;
  /** Fatter all the way round, as a part of the height (a dark edge behind another word, for instance). */
  grow?: number;
  /** For when there are many of them or they're small: the same letters with a sixth of the points. */
  lean?: boolean;
  font?: string;
}
export interface Letter {
  geo: THREE.BufferGeometry;
  /** The middle of it (the baseline is y = 0, and the whole word is centred on x = 0). */
  x: number;
  w: number;
  char: string;
}

/** Every letter by itself, with its own middle at x = 0: for those who want to throw them about. */
export function letters(text: string, o: LetterOpts = {}): Letter[] {
  const { height = 1, depth = 0.3, bevel = 0.045, gap = 0, grow = 0, lean = false, font = FONT_FUN } = o;
  // (a capital is 0.7 of the em in most typefaces)
  const s = height / 0.7;
  const out: Letter[] = [];
  let x = 0;
  for (const char of text) {
    const { shapes, step } = outline(char, font);
    // (a typeface with hairlines can't get any thinner)
    const less = (font === FONT_FUN ? -bevel * 0.12 : 0) + grow * 0.7;
    if (shapes.length) {
      const raw = new THREE.ExtrudeGeometry(shapes, { depth: depth * 0.7, bevelEnabled: bevel > 0, bevelSize: bevel * 0.5, bevelThickness: bevel * 0.7, bevelOffset: less, bevelSegments: lean ? 2 : 3, curveSegments: 1 });
      raw.deleteAttribute('uv');
      raw.deleteAttribute('normal');
      // (round where the letter is round, sharp where it's sharp)
      const joined = mergeVertices(raw, 1e-4);
      let geo = toCreasedNormals(joined, 0.62);
      flatten(geo);
      if (lean) {
        const loose = geo;
        geo = mergeVertices(loose, 1e-4);
        loose.dispose();
      }
      raw.dispose();
      joined.dispose();
      geo.translate(-step / 2, 0, (-depth * 0.7) / 2).scale(s, s, s);
      out.push({ geo, x: (x + step / 2) * s, w: step * s, char });
    }
    x += step + gap * 0.7;
  }
  const mid = ((x - gap * 0.7) * s) / 2;
  for (const l of out) l.x -= mid;
  return out;
}

/** The front and the back are quite flat, right out to the edge (otherwise every long thin triangle in them can be seen). */
function flatten(g: THREE.BufferGeometry): void {
  const [p, n] = [g.attributes.position, g.attributes.normal];
  const [a, b, c] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i);
    b.fromBufferAttribute(p, i + 1).sub(a);
    c.fromBufferAttribute(p, i + 2).sub(a);
    const z = b.cross(c).normalize().z;
    if (Math.abs(z) > 0.999) for (let k = 0; k < 3; k++) n.setXYZ(i + k, 0, 0, Math.sign(z));
  }
}

/** Points along the edges of a word (the same size and place as `letters`), `every` so far from each other: for lamps, for instance. */
export function rims(text: string, every: number, o: LetterOpts = {}): [number, number][] {
  const { height = 1, gap = 0, font = FONT_FUN } = o;
  const s = height / 0.7;
  const all = [...text].map((char) => outline(char, font));
  const wide = all.reduce((w, l) => w + l.step + gap * 0.7, -gap * 0.7);
  const out: [number, number][] = [];
  let x = -wide / 2;
  for (const { shapes, step } of all) {
    for (const path of shapes.flatMap((q) => [q, ...q.holes])) {
      const n = Math.max(3, Math.round((path.getLength() * s) / every));
      for (const p of path.getSpacedPoints(n).slice(0, n)) out.push([(p.x + x) * s, p.y * s]);
    }
    x += step + gap * 0.7;
  }
  return out;
}

/** The whole word as one piece. */
export function lettering(text: string, o: LetterOpts = {}): THREE.BufferGeometry {
  const all = letters(text, o);
  const g = mergeGeometries(all.map((l) => l.geo.translate(l.x, 0, 0)));
  for (const l of all) l.geo.dispose();
  return g;
}
