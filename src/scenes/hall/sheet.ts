import * as THREE from 'three';
import { surface } from '../../engine/gfx/surface.ts';
import { ease } from '../../engine/util.ts';
import { Rng } from '../../games/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A WHITE SHEET over something tall that nobody must see yet. It's a net of
//  points that try to keep their distance from each other, and it lies on the
//  boxes it's told about: so it hangs in folds, and one can just about guess
//  what's under it. Whoever pulls it takes hold of the top, and up it goes, into
//  the dark under the ceiling.
//
//  That net is coarse, so that it's quick to work out. What one sees is a much
//  finer one that the graphics card draws through its points, and that's where
//  the folds are (`Linen`, at the bottom).
//
//  Its own space is the machine's: the floor is y = 0 and the front is +z.
// ─────────────────────────────────────────────────────────────────────────────

/** Something the cloth can't get through: half its width, and from where to where in z and y. */
export interface Block {
  x: number;
  z0: number;
  z1: number;
  y0: number;
  y1: number;
}

/** So many points round it, over the top, and from there to the floor. */
const COLS = 96;
const TOP = 6;
const DOWN = 27;
const ROWS = TOP + DOWN;
const COUNT = ROWS * COLS + 1;
/** So many sheets can be cut from the same linen. */
const SHEETS = 6;
/** The cloth is worked out this many times a second, however many pictures there are. */
const STEP = 1 / 90;
/** Above this there's nothing but darkness. */
const GONE = 17;

/** Two points, how far apart they want to be (< 0: at least so far), and how much of the way the first one goes. */
interface Links {
  a: Int32Array;
  b: Int32Array;
  len: Float32Array;
  share: Float32Array;
}

/** So far from what's under it, at least. */
const HAIR = 0.06;

export class Sheet {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private readonly p = new Float32Array(COUNT * 3);
  private readonly was = new Float32Array(COUNT * 3);
  /** As it hangs when nobody has touched it. */
  private readonly rest = new Float32Array(COUNT * 3);
  private readonly links: Links;
  /** So long is the way round it. */
  private round = 1;
  /** The points in the hand of whoever pulls. */
  private readonly grip: { i: number; x: number; y: number; z: number }[] = [];
  private clock = -1;
  private left = 0;
  private done: (() => void) | null = null;
  /** Something is moving about under there: from where to where, and for how long. */
  private lump: { x: number; y: number; dx: number; dy: number; t: number; secs: number } | null = null;
  private nextLump: number;

  constructor(
    private readonly blocks: readonly Block[],
    private readonly linen: Linen,
    /** Which of the linen's sheets this is. */
    private readonly who: number,
    seed: number,
  ) {
    const rng = new Rng(seed);
    this.lay(rng);
    this.nextLump = rng.range(5, 34);
    this.links = this.net();
    // the rest it does by itself
    this.was.set(this.p);
    for (let i = 0; i < 46; i++) this.step(0.86);
    this.hem();
    this.rest.set(this.p);
    this.redraw();
    const g = this.fine();
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, -1), 12);
    this.mesh = new THREE.Mesh(g, linen.material);
    this.mesh.customDepthMaterial = linen.depth;
    this.mesh.name = 'sheet';
    const mid = this.p.slice((COUNT - 1) * 3);
    for (let i = 0; i < COUNT; i++) {
      const [x, y, z] = [this.rest[i * 3] - mid[0], this.rest[i * 3 + 1] - mid[1], this.rest[i * 3 + 2] - mid[2]];
      if (y > -0.6 && Math.hypot(x, z) < 0.75) this.grip.push({ i, x: x * 0.4, y, z: z * 0.4 });
    }
  }

  /** The cloth as somebody has thrown it over the thing: round the corners, wider and wider, and in folds. */
  private lay(rng: Rng): void {
    const hx = Math.max(...this.blocks.map((b) => b.x)) + HAIR;
    const back = Math.min(...this.blocks.map((b) => b.z0)) - HAIR;
    const top = Math.max(...this.blocks.map((b) => b.y1)) + HAIR;
    /** How far out it's pushed in front, so far above the floor. */
    const front = (y: number) => {
      let z = 0;
      for (const b of this.blocks) {
        // (below a thing that sticks out it hangs straight down, above it it leans)
        const lean = Math.max(0, y - b.y1) * 0.3;
        z = Math.max(z, b.z1 + HAIR - lean);
      }
      return z;
    };
    // all the way round, with the same distance from one point to the next
    const N = 720;
    const round: [number, number, number][] = [[0, 0, 0]];
    const at = (k: number): [number, number] => {
      const a = (k / N) * Math.PI * 2;
      const [s, c] = [Math.sin(a), Math.cos(a)];
      const r = (Math.abs(s) ** 13 + Math.abs(c) ** 13) ** (-1 / 13);
      return [s * r, c * r];
    };
    const [lx, lz] = [hx, (front(0) - back) / 2];
    for (let k = 1; k <= N; k++) {
      const [x0, z0] = at(k - 1);
      const [x1, z1] = at(k);
      round.push([round[k - 1][0] + Math.hypot((x1 - x0) * lx, (z1 - z0) * lz), 0, 0]);
    }
    const all = round[N][0];
    this.round = all;
    const waves = [19, 27, 11, 37].map((n, i) => ({ n, at: rng.range(0, 7), turn: rng.range(-1.1, 1.1), k: [0.5, 0.3, 0.32, 0.12][i] }));
    let k = 0;
    for (let c = 0; c < COLS; c++) {
      const s = c / COLS;
      while (round[k + 1][0] < s * all) k++;
      const f = k + (s * all - round[k][0]) / (round[k + 1][0] - round[k][0] || 1);
      const [ux, uz] = at(f);
      const [vx, vz] = at(f + 0.5);
      const l = Math.hypot((vx - ux) * lx, (vz - uz) * lz) || 1;
      // (the way out from the thing)
      const [ox, oz] = [((vz - uz) * lz) / l, (-(vx - ux) * lx) / l];
      const [nx, nz] = ox * ux + oz * uz < 0 ? [-ox, -oz] : [ox, oz];
      const corner = Math.min(1, Math.max(0, Math.min(Math.abs(ux), Math.abs(uz)) - 0.55) / 0.4);
      for (let r = 0; r < ROWS; r++) {
        const i = (r * COLS + c) * 3;
        if (r < TOP) {
          const q = (r + 0.6) / TOP;
          const z1 = front(top);
          this.p.set([ux * lx * q, top + (1 - q) * 0.12, (back + z1) / 2 + uz * ((z1 - back) / 2) * q], i);
          continue;
        }
        const d = (r - TOP + 0.35) / (DOWN - 2.3);
        const y = top * (1 - d);
        const z1 = front(Math.max(0, y));
        const fold = waves.reduce((sum, w) => sum + Math.sin(s * w.n * Math.PI * 2 + w.at + w.turn * d) * w.k, 0);
        const out = 0.05 + d * 0.42 + (fold * 0.5 + 0.5) * (0.05 + d ** 0.7 * (0.34 + corner * 0.5));
        // (there's no room for much of it between two machines)
        const lying = Math.max(0, -y) * (1 - 0.7 * Math.abs(ox));
        this.p.set([ux * lx + nx * (out + lying), Math.max(0.03, y), (back + z1) / 2 + uz * ((z1 - back) / 2) + nz * (out + lying)], i);
      }
    }
    const z1 = front(top);
    this.p.set([0, top + 0.14, (back + z1) / 2], (COUNT - 1) * 3);
  }

  /** Along the floor it lies in soft curves: cloth has no corners. */
  private hem(): void {
    const { p } = this;
    const row = new Float32Array(COLS * 3);
    for (let n = 0; n < 5; n++) {
      for (let r = ROWS - 4; r < ROWS; r++) {
        const k = r === ROWS - 1 ? 0.5 : r === ROWS - 2 ? 0.4 : 0.22;
        const at = r * COLS * 3;
        for (let c = 0; c < COLS; c++) {
          const [a, b, q] = [((c + COLS - 1) % COLS) * 3 + at, ((c + 1) % COLS) * 3 + at, c * 3];
          for (let i = 0; i < 3; i++) row[q + i] = p[at + q + i] * (1 - k) + ((p[a + i] + p[b + i]) / 2) * k;
        }
        p.set(row, at);
      }
    }
    // (two or three folds of it on top of each other)
    for (let r = ROWS - 3; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
      const i = (r * COLS + c) * 3 + 1;
      if (p[i] < 0.12) p[i] = 0.05 + 0.05 * (0.5 + 0.5 * Math.sin(c * 0.9 + r * 1.3)) + 0.03 * (ROWS - 1 - r);
    }
  }

  private net(): Links {
    const a: number[] = [];
    const b: number[] = [];
    const len: number[] = [];
    const share: number[] = [];
    const p = this.p;
    const add = (i: number, j: number, k: number, s = 0.5) => {
      a.push(i);
      b.push(j);
      len.push(Math.hypot(p[j * 3] - p[i * 3], p[j * 3 + 1] - p[i * 3 + 1], p[j * 3 + 2] - p[i * 3 + 2]) * k);
      share.push(s);
    };
    const id = (r: number, c: number) => r * COLS + ((c + COLS) % COLS);
    for (let c = 0; c < COLS; c++) add(COUNT - 1, id(0, c), 1, 0.2);
    // (from the top and down: then a pull gets all the way through it at once, and what's below follows what's above)
    for (let r = 0; r < ROWS; r++) {
      for (let c = 0; c < COLS; c++) {
        add(id(r, c), id(r, c + 1), 1);
        if (r === ROWS - 1) continue;
        add(id(r, c), id(r + 1, c), 1, 0.3);
        if ((r + c) % 2) add(id(r, c), id(r + 1, c + 1), 1, 0.35);
        else add(id(r, c + 1), id(r + 1, c), 1, 0.35);
      }
      // (it doesn't like to be folded sharply)
      if (r > TOP) for (let c = r % 2; c < COLS; c += 2) add(id(r, c), id(r, c + 2), -0.8);
    }
    return { a: Int32Array.from(a), b: Int32Array.from(b), len: Float32Array.from(len), share: Float32Array.from(share) };
  }

  private step(calm = 1): void {
    const { p, was, blocks } = this;
    const { a, b, len, share } = this.links;
    const drag = 0.32 ** STEP * calm;
    const fall = 19 * STEP * STEP;
    for (let j = 0; j < p.length; j += 3) {
      const [x, y, z] = [p[j], p[j + 1], p[j + 2]];
      const lies = y < 0.07 ? 0.8 : 1;
      p[j] = x + (x - was[j]) * drag * lies;
      p[j + 1] = y + (y - was[j + 1]) * drag - fall;
      p[j + 2] = z + (z - was[j + 2]) * drag * lies;
      was[j] = x;
      was[j + 1] = y;
      was[j + 2] = z;
    }
    this.hold();
    for (let n = 0; n < 4; n++) {
      for (let k = 0; k < a.length; k++) {
        const [i, j] = [a[k] * 3, b[k] * 3];
        const [dx, dy, dz] = [p[j] - p[i], p[j + 1] - p[i + 1], p[j + 2] - p[i + 2]];
        const d2 = dx * dx + dy * dy + dz * dz;
        const l = len[k];
        if (l < 0 && d2 > l * l) continue;
        const d = Math.sqrt(d2) + 1e-6;
        const q = l < 0 ? ((d + l) / d) * 0.2 : (d - l) / d;
        const s = share[k];
        p[i] += dx * q * s;
        p[i + 1] += dy * q * s;
        p[i + 2] += dz * q * s;
        p[j] -= dx * q * (1 - s);
        p[j + 1] -= dy * q * (1 - s);
        p[j + 2] -= dz * q * (1 - s);
      }
      for (let j = 0; j < p.length; j += 3) {
        if (p[j + 1] < 0.03) p[j + 1] = 0.03 + (j % 7) * 0.003;
        for (const o of blocks) {
          const x = p[j];
          const y = p[j + 1];
          const z = p[j + 2];
          if (y > o.y1 + HAIR || y < o.y0 || z > o.z1 + HAIR || z < o.z0 - HAIR || Math.abs(x) > o.x + HAIR) continue;
          // out the nearest way: over it, or to one of the sides
          const ways = [o.y1 + HAIR - y, o.x + HAIR - Math.abs(x), o.z1 + HAIR - z, z - o.z0 + HAIR];
          const near = Math.min(...ways);
          if (near === ways[0]) p[j + 1] = o.y1 + HAIR;
          else if (near === ways[1]) p[j] = Math.sign(x || 1) * (o.x + HAIR);
          else if (near === ways[2]) p[j + 2] = o.z1 + HAIR;
          else p[j + 2] = o.z0 - HAIR;
        }
      }
      this.hold();
    }
  }

  /** The hand: first it takes up the slack, and then it goes straight up. */
  private hold(): void {
    if (this.clock < 0) return;
    const t = this.clock;
    const up = ease.inOutSine(Math.min(1, t / 0.4)) * 0.75 + Math.max(0, t - 0.34) ** 2 * 23;
    const j = (COUNT - 1) * 3;
    for (const g of this.grip) {
      const i = g.i * 3;
      this.p[i] = this.rest[j] + g.x + Math.sin(t * 5) * 0.25 * Math.min(1, t);
      this.p[i + 1] = this.rest[j + 1] + g.y + up;
      this.p[i + 2] = this.rest[j + 2] + g.z - Math.min(1.5, t * t * 1.2);
    }
  }

  /** The highest point: whatever lies on top of it goes with it. */
  crown(out: THREE.Vector3): THREE.Vector3 {
    return out.fromArray(this.p, (COUNT - 1) * 3);
  }

  /** It hangs there as if nobody had ever touched it (or isn't there at all). */
  set on(on: boolean) {
    this.finish();
    this.lump = null;
    this.linen.data[this.first + 11] = 0;
    this.mesh.visible = on;
    this.p.set(this.rest);
    this.was.set(this.rest);
    this.redraw();
  }
  get on(): boolean {
    return this.mesh.visible && this.clock < 0;
  }

  /** Away with it. */
  pull(): Promise<void> {
    if (!this.on) return Promise.resolve();
    this.clock = 0;
    this.left = 0;
    this.lump = null;
    this.linen.data[this.first + 11] = 0;
    return new Promise((r) => (this.done = r));
  }

  private finish(): void {
    this.clock = -1;
    this.done?.();
    this.done = null;
  }

  /** Where its points begin among all the linen's. */
  private get first(): number {
    return this.who * (ROWS + 1) * COLS * 4;
  }

  /**
   * Whatever it is under there, it can't lie still: now and then it pokes the
   * cloth and wanders a bit (and everybody thinks that they're the only one who
   * saw it).
   */
  private stir(dt: number): void {
    const { data, net } = this.linen;
    const l = this.lump;
    if (!l) {
      if ((this.nextLump -= dt) > 0) return;
      const [a, up] = [Math.random() * Math.PI * 2, 2.6 + Math.random() * 6.4];
      const x = (Math.random() - 0.5) * 1.9;
      this.lump = { x, y: up, dx: Math.cos(a) * 0.9 - x * 0.5, dy: Math.sin(a) * 1.3, t: 0, secs: 1.5 + Math.random() * 1.3 };
      this.nextLump = 16 + Math.random() * 40;
      return;
    }
    l.t += dt;
    const k = Math.min(1, l.t / l.secs);
    // (out with a jerk, along in small steps, and in again)
    const out = Math.min(1, l.t / 0.16) * (1 - ease.inOutSine(Math.max(0, (k - 0.72) / 0.28)));
    const on = k + Math.sin(k * 26) * 0.03;
    // (there's room for it in the first row, where nobody uses the fourth number)
    data[this.first + 3] = l.x + l.dx * on;
    data[this.first + 7] = l.y + l.dy * on;
    data[this.first + 11] = out * (0.44 + 0.07 * Math.sin(l.t * 19));
    net.needsUpdate = true;
    if (k >= 1) this.lump = null;
  }

  /** The graphics card gets to know where the points are now. */
  private redraw(): void {
    const { p } = this;
    const { data, net } = this.linen;
    let to = this.first;
    // (the middle of the top is a whole row of its own, with everybody in the same place)
    for (let c = 0; c < COLS; c++, to += 4) for (let i = 0; i < 3; i++) data[to + i] = p[(COUNT - 1) * 3 + i];
    for (let j = 0; j < (COUNT - 1) * 3; j += 3, to += 4) {
      data[to] = p[j];
      data[to + 1] = p[j + 1];
      data[to + 2] = p[j + 2];
    }
    net.needsUpdate = true;
  }

  /** The net one sees: fine where somebody looks, and no finer than the other one at the back. */
  private fine(): THREE.BufferGeometry {
    const { rest } = this;
    const mid = rest[(COUNT - 1) * 3 + 2];
    const cols: number[] = [];
    // (from the middle of the back and all the way round to it: that's where it's sewn together)
    for (let c = -COLS / 2; c < COLS / 2; c++) {
      const n = rest[(15 * COLS + ((c + COLS) % COLS)) * 3 + 2] < mid - 1 ? 1 : 5;
      for (let k = 0; k < n; k++) cols.push(c + k / n);
    }
    cols.push(COLS / 2);
    const rows: number[] = [];
    for (let r = 0; r < ROWS; r++) {
      const n = r < TOP - 1 ? 1 : r < TOP + 3 ? 4 : 2;
      for (let k = 0; k < n; k++) rows.push(r + k / n);
    }
    rows.push(ROWS);
    const knot = new Float32Array(cols.length * rows.length * 3);
    const laid = new Float32Array(cols.length * rows.length * 2);
    const pos = new Float32Array(cols.length * rows.length * 3);
    const row = (r: number, c: number, i: number) => (r <= 0 ? rest[(COUNT - 1) * 3 + i] : rest[((Math.min(r, ROWS) - 1) * COLS + ((c + 2 * COLS) % COLS)) * 3 + i]);
    const w = (t: number) => [(1 - t) ** 3 / 6, ((3 * t - 6) * t * t + 4) / 6, (((3 - 3 * t) * t + 3) * t + 1) / 6, t ** 3 / 6];
    let q = 0;
    for (const r of rows) {
      const [r0, wr] = [Math.floor(r), w(r % 1)];
      for (const c of cols) {
        const c0 = Math.floor(c);
        const wc = w(c - c0);
        knot.set([c, r, this.who], q * 3);
        laid.set([(c / COLS) * this.round, Math.max(0, r - TOP - 1) * 0.47], q * 2);
        for (let i = 0; i < 3; i++) for (let a = 0; a < 4; a++) for (let b = 0; b < 4; b++) pos[q * 3 + i] += row(r0 + a - 1, c0 + b - 1, i) * wr[a] * wc[b];
        q++;
      }
    }
    const idx: number[] = [];
    const n = cols.length;
    for (let r = 0; r + 1 < rows.length; r++)
      for (let c = 0; c + 1 < n; c++) {
        const [a, b] = [r * n + c, r * n + c + 1];
        if (r > 0) idx.push(a, a + n, b);
        idx.push(b, a + n, b + n);
      }
    const g = new THREE.BufferGeometry();
    // (where it lies at rest, without the folds: the weave belongs to the cloth, and follows it wherever it goes)
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('knot', new THREE.BufferAttribute(knot, 3));
    g.setAttribute('laid', new THREE.BufferAttribute(laid, 2));
    g.setIndex(idx);
    g.computeVertexNormals();
    return g;
  }

  update(dt: number): void {
    if (this.on) this.stir(dt);
    if (this.clock < 0) return;
    this.left = Math.min(this.left + dt, 0.12);
    while (this.left >= STEP) {
      this.left -= STEP;
      this.clock += STEP;
      this.step();
    }
    let low = Infinity;
    for (let j = 1; j < this.p.length; j += 9) low = Math.min(low, this.p[j]);
    this.redraw();
    if (low < GONE && this.clock < 4) return;
    this.mesh.visible = false;
    this.finish();
  }
}

/** Where a point of the fine net is, and which way the cloth faces there. */
const HANG = /* glsl */ `
  uniform highp sampler2D uNet;
  attribute vec3 knot; attribute vec2 laid;
  varying vec4 vHang;
  vec4 near4(float t) { float u = 1.0 - t; return vec4(u * u * u, (3.0 * t - 6.0) * t * t + 4.0, ((3.0 - 3.0 * t) * t + 3.0) * t + 1.0, t * t * t) / 6.0; }
  vec4 slope4(float t) { float u = 1.0 - t; return vec4(-u * u, (3.0 * t - 4.0) * t, (2.0 - 3.0 * t) * t + 1.0, t * t) * 0.5; }
  vec4 bend4(float t) { return vec4(1.0 - t, 3.0 * t - 2.0, 1.0 - 3.0 * t, t); }
  // a fold: round on top, and narrow at the bottom
  float ridge(float x, float soft) { float c = cos(x * 0.5); return sqrt(c * c + soft); }
  // all of them together (u = 0–1 all the way round, d = 0–1 from the edge to the floor): every one wanders a bit, and some run together on the way up
  float folds(float u, float d, float s) {
    float a = u * 6.2831853;
    float w = sin(a * 3.0 + s) + 0.7 * sin(a * 5.0 - s * 1.7) + 0.4 * sin(a * 11.0 + s * 2.9 + d * 1.9);
    float big = ridge(a * 19.0 + w * 1.5 + d * 0.9 * sin(a * 4.0 + s * 2.3), 0.03);
    float mid = ridge(a * 33.0 - w * 2.1 - d * 1.4 * sin(a * 7.0 + s * 0.7), 0.04);
    float thin = ridge(a * 57.0 + w * 2.6 + d * 1.2 * sin(a * 9.0 - s), 0.06);
    float k = 0.5 + 0.5 * sin(a * 6.0 + s * 3.1 + d * 0.8);
    float n = 0.5 + 0.5 * sin(a * 8.0 - s * 1.3 - d * 2.2);
    return mix(mid, big, smoothstep(0.05, 0.7, k + d * 0.3)) * (0.66 + 0.34 * n) + thin * 0.16 * (1.0 - d * 0.7);
  }
  void hangs(out vec3 at, out vec3 way) {
    float c0 = floor(knot.x); float r0 = floor(knot.y);
    vec4 wc = near4(knot.x - c0); vec4 wr = near4(knot.y - r0);
    vec4 sc = slope4(knot.x - c0); vec4 sr = slope4(knot.y - r0); vec4 bc = bend4(knot.x - c0);
    vec3 b = vec3(0.0); vec3 pc = vec3(0.0); vec3 pr = vec3(0.0); vec3 cc = vec3(0.0);
    for (int j = 0; j < 4; j++) {
      int y = int(knot.z) * ${ROWS + 1} + int(clamp(r0 + float(j) - 1.0, 0.0, ${ROWS}.0));
      vec3 p = vec3(0.0); vec3 q = vec3(0.0); vec3 e = vec3(0.0);
      for (int i = 0; i < 4; i++) {
        vec3 k = texelFetch(uNet, ivec2(int(mod(c0 + float(i) + ${COLS * 2 - 1}.0, ${COLS}.0)), y), 0).xyz;
        p += k * wc[i]; q += k * sc[i]; e += k * bc[i];
      }
      b += p * wr[j]; pc += q * wr[j]; pr += p * sr[j]; cc += e * wr[j];
    }
    vec3 n = cross(pr, pc);
    float l = dot(n, n);
    n = l > 1e-9 ? n * inversesqrt(l) : vec3(0.0, 1.0, 0.0);
    float u = knot.x / ${COLS}.0; float d = clamp((knot.y - ${TOP + 1}.0) / ${DOWN - 1}.0, 0.0, 1.0);
    float s = knot.z * 2.7 + 0.6;
    // tight over the edge, wider and wider on the way down, and not much of it where it lies on the floor
    float deep = smoothstep(0.0, 0.16, d) * (0.11 + 0.23 * d) * (1.0 - 0.6 * smoothstep(0.86, 0.97, d)) * (0.55 + 0.45 * abs(n.z));
    float f = folds(u, d, s);
    float fu = (folds(u + 0.0008, d, s) - f) / (0.0008 * ${COLS}.0);
    float fd = (folds(u, d + 0.01, s) - f) / (0.01 * ${DOWN - 1}.0);
    // somebody is poking it from inside (only in front)
    int own = int(knot.z) * ${ROWS + 1};
    vec2 z = vec2(texelFetch(uNet, ivec2(0, own), 0).w, texelFetch(uNet, ivec2(1, own), 0).w) - b.xy;
    float poke = texelFetch(uNet, ivec2(2, own), 0).w * step(0.0, n.z) * exp(-dot(z, z) * 4.0);
    // (straight ahead, whatever way the fold turns, and where it's stretched there's not much left of the folds)
    deep *= 1.0 - 0.75 * min(1.0, poke * 2.4);
    way = cross(pr + n * fd * deep + vec3(0.0, 0.0, poke * 8.0 * dot(z, pr.xy)), pc + n * fu * deep + vec3(0.0, 0.0, poke * 8.0 * dot(z, pc.xy)));
    l = dot(way, way);
    way = l > 1e-9 ? way * inversesqrt(l) : n;
    at = b + n * f * deep + vec3(0.0, 0.0, poke);
    // (how far out of its fold it is, how far round and down along the cloth, and how much the coarse net bends)
    vHang = vec4(mix(1.0, f, smoothstep(0.0, 0.2, d)), laid, dot(cc, n));
  }
`;

/**
 * What the sheets are cut from: fine linen that has been folded in a cupboard
 * since last year. It also knows where all their points are: that's a picture
 * with places in it instead of colours, and the graphics card draws a smooth
 * cloth through them, with deep folds from the edge above to the floor.
 */
export class Linen {
  readonly data = new Float32Array(COLS * (ROWS + 1) * SHEETS * 4);
  readonly net = new THREE.DataTexture(this.data, COLS, (ROWS + 1) * SHEETS, THREE.RGBAFormat, THREE.FloatType);
  readonly material = new THREE.MeshStandardMaterial({ color: '#ddd4c6', roughness: 0.96, metalness: 0, side: THREE.DoubleSide });
  /** … for its shadow. */
  readonly depth = new THREE.MeshDepthMaterial({ side: THREE.DoubleSide });

  constructor() {
    const { material: m, depth } = this;
    const uNet = { value: this.net };
    surface(m, { grain: 'cloth', size: 0.34, bump: 0.5, tint: 0.1, rim: '#ffe2bd', rimK: 0.1, wrap: 0.02 });
    const { onBeforeCompile } = m;
    m.onBeforeCompile = (s, r) => {
      onBeforeCompile.call(m, s, r);
      s.uniforms.uNet = uNet;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${HANG}`)
        .replace('#include <beginnormal_vertex>', 'vec3 hangsAt; vec3 objectNormal; hangs(hangsAt, objectNormal);')
        .replace('#include <begin_vertex>', 'vec3 transformed = hangsAt;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec4 vHang; float lies = 0.0;')
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            // deep in a fold there's less light
            float light = mix(0.46, 1.08, smoothstep(0.08, 0.9, vHang.x)) * clamp(1.0 - vHang.w * 1.6, 0.55, 1.1);
            // it has been folded in squares: a crease this way, and the next one the other way
            vec2 q = vHang.yz / 1.62 + vec2(0.31, 0.12);
            vec2 g = (fract(q) - 0.5) * 1.62;
            vec2 turn = mod(floor(q), 2.0) * 2.0 - 1.0;
            vec2 c = exp(-g * g * 1500.0);
            vec3 w = vec3(vHang.yz, 0.0);
            lies = dot(c, turn) * 0.011 + (mNoise3(w * vec3(2.1, 1.3, 1.0)) - 0.5) * 0.07 + (mNoise3(w * 5.3 + 7.0) - 0.5) * 0.016;
            diffuseColor.rgb *= light * (1.0 - 0.1 * max(c.x, c.y)) * (0.6 + 0.46 * smoothstep(0.0, 11.0, vSP.y));
          }`,
        )
        .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = sBump(-vViewPosition, normal, lies, 1.0);');
    };
    m.customProgramCacheKey = () => 'linen';
    depth.onBeforeCompile = (s) => {
      s.uniforms.uNet = uNet;
      s.vertexShader = s.vertexShader.replace('#include <common>', `#include <common>\n${HANG}`).replace('#include <begin_vertex>', 'vec3 transformed; vec3 hangsWay; hangs(transformed, hangsWay);');
    };
    depth.customProgramCacheKey = () => 'linen-shadow';
  }

  dispose(): void {
    this.net.dispose();
    this.material.dispose();
    this.depth.dispose();
  }
}
