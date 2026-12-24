import type * as THREE from 'three';
import { STEP_UP, type HuntField } from './hunt-field.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: how the computer's players find their way between the
//  furniture. The field is laid out in squares once; whoever can't see where
//  they're going asks for the shortest way round, and gets the first corner.
// ─────────────────────────────────────────────────────────────────────────────

const CELL = 1.3;
/** Room for the shoulders, and for two with a chest between them. */
const BODY = 0.95;
const TWO = 2.7;
/** How much longer two of them think a step is where they'd have to squeeze through. */
const SQUEEZE = 4;

export class Paths {
  private readonly w: number;
  private readonly h: number;
  private readonly open: Uint8Array;
  /** Squares where two with a chest don't fit side by side. */
  private readonly slim: Uint8Array;
  /** How much a step costs here (1 = like everywhere). */
  private readonly toll: Float32Array;
  /** For the search: what a square has cost so far, where one came from, and in which search that was. */
  private readonly cost: Float32Array;
  private readonly from: Int32Array;
  private readonly seen: Uint32Array;
  private readonly done: Uint32Array;
  private turn = 0;
  private readonly heap: number[] = [];
  private readonly rank: Float32Array;

  constructor(
    private readonly field: HuntField,
    toll?: (x: number, z: number) => number,
  ) {
    const { hx, hz } = field.plan;
    this.w = Math.ceil((hx * 2) / CELL) + 1;
    this.h = Math.ceil((hz * 2) / CELL) + 1;
    const n = this.w * this.h;
    this.open = new Uint8Array(n);
    this.slim = new Uint8Array(n);
    this.toll = new Float32Array(n);
    this.cost = new Float32Array(n);
    this.rank = new Float32Array(n);
    this.from = new Int32Array(n);
    this.seen = new Uint32Array(n);
    this.done = new Uint32Array(n);
    for (let j = 0, q = 0; j < this.h; j++)
      for (let i = 0; i < this.w; i++, q++) {
        const [x, z] = [this.x(i), this.z(j)];
        this.open[q] = field.edge(x, z) < -BODY && !this.blocked(x, z, BODY) ? 1 : 0;
        this.slim[q] = field.edge(x, z) > -TWO || this.blocked(x, z, TWO) ? 1 : 0;
        this.toll[q] = toll?.(x, z) ?? 1;
      }
  }

  private x(i: number): number {
    return i * CELL - this.field.plan.hx;
  }
  private z(j: number): number {
    return j * CELL - this.field.plan.hz;
  }

  private blocked(x: number, z: number, r: number): boolean {
    // (a step doesn't block, and neither does a table one can walk under)
    const g = this.field.ground(x, z);
    return this.field.solidAt(x, g + STEP_UP + r * 0.5 + 0.05, z, r) || this.field.solidAt(x, g + 2.2, z, Math.min(r, 0.76));
  }

  /** Can one (or two side by side) walk straight from here to there? */
  private straight(x0: number, z0: number, x1: number, z1: number, two: boolean): boolean {
    const d = Math.hypot(x1 - x0, z1 - z0);
    const n = Math.ceil(d / (CELL * 0.6));
    for (let k = 1; k <= n; k++) {
      const q = this.cell(x0 + ((x1 - x0) * k) / n, z0 + ((z1 - z0) * k) / n);
      if (q < 0 || !this.open[q] || (two && this.slim[q])) return false;
    }
    return true;
  }

  private cell(x: number, z: number): number {
    const i = Math.round((x + this.field.plan.hx) / CELL);
    const j = Math.round((z + this.field.plan.hz) / CELL);
    return i < 0 || j < 0 || i >= this.w || j >= this.h ? -1 : j * this.w + i;
  }

  /** The nearest square one can stand on. */
  private near(x: number, z: number): number {
    const c = this.cell(x, z);
    if (c >= 0 && this.open[c]) return c;
    const i0 = Math.round((x + this.field.plan.hx) / CELL);
    const j0 = Math.round((z + this.field.plan.hz) / CELL);
    for (let r = 1; r < 9; r++) {
      let best = -1;
      let least = 1e9;
      for (let j = Math.max(0, j0 - r); j <= Math.min(this.h - 1, j0 + r); j++)
        for (let i = Math.max(0, i0 - r); i <= Math.min(this.w - 1, i0 + r); i++) {
          const q = j * this.w + i;
          if (!this.open[q]) continue;
          const d = Math.hypot(this.x(i) - x, this.z(j) - z);
          if (d < least) {
            least = d;
            best = q;
          }
        }
      if (best >= 0) return best;
    }
    return -1;
  }

  private push(q: number): void {
    const { heap, rank } = this;
    let i = heap.push(q) - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (rank[heap[p]] <= rank[heap[i]]) break;
      [heap[p], heap[i]] = [heap[i], heap[p]];
      i = p;
    }
  }
  private pop(): number {
    const { heap, rank } = this;
    const top = heap[0];
    const last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ; ) {
        let c = i * 2 + 1;
        if (c >= heap.length) break;
        if (c + 1 < heap.length && rank[heap[c + 1]] < rank[heap[c]]) c++;
        if (rank[heap[i]] <= rank[heap[c]]) break;
        [heap[c], heap[i]] = [heap[i], heap[c]];
        i = c;
      }
    }
    return top;
  }

  /** The first corner on the way to `goal` (the goal itself when nothing is in between). `two` = side by side with a chest. */
  next(at: THREE.Vector3, goal: THREE.Vector3, out: THREE.Vector3, two = false): THREE.Vector3 {
    out.copy(goal);
    if (this.straight(at.x, at.z, goal.x, goal.z, two)) return out;
    const a = this.near(at.x, at.z);
    const b = this.near(goal.x, goal.z);
    if (a < 0 || b < 0 || a === b) return out;
    const { w, h, cost, from, seen, done, rank, heap } = this;
    this.turn++;
    heap.length = 0;
    const [bi, bj] = [b % w, Math.floor(b / w)];
    const guess = (i: number, j: number) => {
      const [dx, dz] = [Math.abs(i - bi), Math.abs(j - bj)];
      return Math.max(dx, dz) + Math.min(dx, dz) * 0.414;
    };
    cost[a] = 0;
    rank[a] = guess(a % w, Math.floor(a / w));
    from[a] = -1;
    seen[a] = this.turn;
    this.push(a);
    let found = false;
    while (heap.length) {
      const q = this.pop();
      if (q === b) {
        found = true;
        break;
      }
      if (done[q] === this.turn) continue;
      done[q] = this.turn;
      const [i, j] = [q % w, Math.floor(q / w)];
      for (let dj = -1; dj <= 1; dj++)
        for (let di = -1; di <= 1; di++) {
          if (!di && !dj) continue;
          const [ni, nj] = [i + di, j + dj];
          if (ni < 0 || nj < 0 || ni >= w || nj >= h) continue;
          const r = nj * w + ni;
          if (!this.open[r] || done[r] === this.turn) continue;
          // (not diagonally past a corner)
          if (di && dj && (!this.open[j * w + ni] || !this.open[nj * w + i])) continue;
          const c = cost[q] + (di && dj ? 1.414 : 1) * this.toll[r] * (two && this.slim[r] ? SQUEEZE : 1);
          if (seen[r] === this.turn && c >= cost[r]) continue;
          seen[r] = this.turn;
          cost[r] = c;
          from[r] = q;
          rank[r] = c + guess(ni, nj);
          this.push(r);
        }
    }
    if (!found) return out;
    // back along the way, until one can see it from here
    for (let q = b; q >= 0; q = from[q]) {
      const [x, z] = [this.x(q % w), this.z(Math.floor(q / w))];
      if (q === a || from[q] === a || this.straight(at.x, at.z, x, z, two)) return out.set(x, goal.y, z);
    }
    return out;
  }
}

/**
 * Two with a chest have run into things on both sides. Which way round? The
 * angle from where they want to go, to the side they tried last time if there's
 * room on both.
 */
export function wayRound(field: HuntField, at: THREE.Vector3, dx: number, dz: number, half: number, last: number): number {
  const want = Math.atan2(dx, dz);
  const side = last < 0 ? -1 : 1;
  for (const a of [0.55, 1, 1.5, 2, 2.6])
    for (const s of [side, -side]) {
      const [x, z] = [Math.sin(want + a * s), Math.cos(want + a * s)];
      let free = true;
      for (const far of [0.9, 1.8, 2.7])
        for (const end of [-half, 0, half]) {
          const [px, pz] = [at.x + x * far + z * end, at.z + z * far - x * end];
          if (free && (field.edge(px, pz) > -BODY || field.solidAt(px, field.ground(px, pz) + STEP_UP + 0.5, pz, 0.75))) free = false;
        }
      if (free) return a * s;
    }
  return 1.6 * -side;
}
