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
  /** How much light gets to each point: less in the folds. */
  private readonly light = new Float32Array(COUNT).fill(1);
  private readonly links: Links;
  /** The points in the hand of whoever pulls. */
  private readonly grip: { i: number; x: number; y: number; z: number }[] = [];
  private clock = -1;
  private left = 0;
  private done: (() => void) | null = null;

  constructor(
    private readonly blocks: readonly Block[],
    material: THREE.Material,
    seed: number,
  ) {
    this.lay(new Rng(seed));
    this.links = this.net();
    // the rest it does by itself
    this.was.set(this.p);
    for (let i = 0; i < 46; i++) this.step(0.86);
    this.hem();
    this.rest.set(this.p);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('light', new THREE.BufferAttribute(this.light, 1).setUsage(THREE.DynamicDrawUsage));
    // (the creases belong to the cloth: they follow it wherever it goes)
    g.setAttribute('cloth', new THREE.BufferAttribute(this.rest, 3));
    const idx: number[] = [];
    for (let c = 0; c < COLS; c++) {
      const d = (c + 1) % COLS;
      idx.push(COUNT - 1, c, d);
      for (let r = 0; r < ROWS - 1; r++) {
        const [a, b] = [r * COLS + c, r * COLS + d];
        idx.push(a, a + COLS, b, b, a + COLS, b + COLS);
      }
    }
    g.setIndex(idx);
    this.shade(g);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 6, -1), 12);
    this.mesh = new THREE.Mesh(g, material);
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
    return new Promise((r) => (this.done = r));
  }

  private finish(): void {
    this.clock = -1;
    this.done?.();
    this.done = null;
  }

  private redraw(): void {
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.light.needsUpdate = true;
    this.shade(g);
  }
  /** Which way every point faces, and how deep in a fold it is. */
  private shade(g: THREE.BufferGeometry): void {
    g.computeVertexNormals();
    const n = g.attributes.normal.array;
    const { p, light } = this;
    for (let r = 1; r < ROWS; r++) {
      const at = r * COLS;
      for (let c = 0; c < COLS; c++) {
        const i = (at + c) * 3;
        const a = (at + ((c + COLS - 2) % COLS)) * 3;
        const b = (at + ((c + 2) % COLS)) * 3;
        const deep = ((p[a] + p[b]) / 2 - p[i]) * n[i] + ((p[a + 1] + p[b + 1]) / 2 - p[i + 1]) * n[i + 1] + ((p[a + 2] + p[b + 2]) / 2 - p[i + 2]) * n[i + 2];
        light[at + c] = Math.min(1.12, Math.max(0.34, 1 - deep * 4.2));
      }
    }
  }

  update(dt: number): void {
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

/**
 * What it's sewn from: fine linen with long soft folds from the edge above and
 * down, some deep and some hardly there. The lamps hang over it, so there's more
 * light at the top.
 */
export function linen(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#d6ccbf', roughness: 0.96, metalness: 0, side: THREE.DoubleSide });
  surface(m, { grain: 'cloth', size: 0.34, bump: 0.5, tint: 0.12, rim: '#ffe2bd', rimK: 0.1, wrap: 0.02 });
  const { onBeforeCompile } = m;
  m.onBeforeCompile = (s, r) => {
    onBeforeCompile.call(m, s, r);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float light;\nattribute vec3 cloth;\nvarying float vLight; varying vec3 vCloth; varying float vWho;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLight = light; vCloth = cloth; vWho = modelMatrix[3].x * 0.83 + 20.0;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vLight; varying vec3 vCloth; varying float vWho; float hang = 0.5;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 q = vCloth;
          float s = vWho;
          // round the machine: the folds hang down along it, and not quite straight
          float a = atan(q.x, q.z + 1.2);
          float astray = (mNoise3(vec3(s, q.y * 0.23, 1.0)) - 0.5) * 0.22;
          float deep = mNoise3(vec3(a * 3.3 + s, q.y * 0.07, 4.0));
          float low = 1.0 - smoothstep(5.0, 11.6, q.y) * 0.8;
          hang = 0.5 + low * (sin((a + astray) * 16.0 + s) * 0.3 * deep + sin((a + astray * 1.7) * 29.0 + s * 2.3) * 0.17 * (1.0 - deep * 0.7) + sin((a - astray) * 47.0 + s * 4.1) * 0.05);
          // (it has been lying in a heap as well)
          hang += (mNoise3(q * vec3(1.3, 0.8, 1.3) + s) - 0.5) * 0.22;
          diffuseColor.rgb *= vLight * (0.62 + hang * 0.72) * (0.6 + 0.48 * smoothstep(0.0, 11.0, q.y));
        }`,
      )
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = sBump(-vViewPosition, normal, hang, 0.4);');
  };
  m.customProgramCacheKey = () => 'linen';
  return m;
}
