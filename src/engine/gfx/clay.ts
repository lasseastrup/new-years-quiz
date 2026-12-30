import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Modelling clay. Shapes are pressed together so they flow into each other –
//  a cat's head is a few balls and eggs, a snowy branch is a row of drops –
//  and the lump is then given one smooth skin (surface nets on a grid of
//  distances). Colours are kneaded in along with the shapes, or painted on.
//
//    const c = new Clay([-3, 0, -3], [3, 6, 3], 0.12);
//    c.ball(0, 2, 0, 2, '#ffffff');
//    c.limb([0, 2, 0], [0, 5, 0], 0.8, 0.4, '#ff8800', 0.6);
//    const geometry = c.skin();
//
//  The skin has positions, normals and colours, and – for fur – how long the
//  hair is at each point (`fur`, 0–1).
// ─────────────────────────────────────────────────────────────────────────────

export type P3 = readonly [number, number, number];

const col = new THREE.Color();
const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);

export class Clay {
  private readonly nx: number;
  private readonly ny: number;
  private readonly nz: number;
  /** Distance to the surface at every grid point (negative = inside). */
  private readonly d: Float32Array;
  /** Colour (linear) and hair length at every grid point. */
  private readonly c: Float32Array;

  constructor(
    private readonly min: P3,
    max: P3,
    /** The size of a grid cell: smaller = finer details (and slower, by the power of three). */
    private readonly cell: number,
  ) {
    this.nx = Math.max(3, Math.ceil((max[0] - min[0]) / cell) + 1);
    this.ny = Math.max(3, Math.ceil((max[1] - min[1]) / cell) + 1);
    this.nz = Math.max(3, Math.ceil((max[2] - min[2]) / cell) + 1);
    const n = this.nx * this.ny * this.nz;
    this.d = new Float32Array(n).fill(1e3);
    this.c = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) this.c[i * 4 + 3] = 1;
  }

  /** Run `fn` for every grid point in a box. */
  private each(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, fn: (i: number, x: number, y: number, z: number) => void): void {
    const { nx, ny, nz, cell, min } = this;
    const lo = (v: number, m: number, n: number) => Math.max(0, Math.min(n - 1, Math.floor((v - m) / cell)));
    const hi = (v: number, m: number, n: number) => Math.max(0, Math.min(n - 1, Math.ceil((v - m) / cell)));
    const ax = lo(x0, min[0], nx);
    const bx = hi(x1, min[0], nx);
    const ay = lo(y0, min[1], ny);
    const by = hi(y1, min[1], ny);
    const az = lo(z0, min[2], nz);
    const bz = hi(z1, min[2], nz);
    for (let k = az; k <= bz; k++) {
      const z = min[2] + k * cell;
      for (let j = ay; j <= by; j++) {
        const y = min[1] + j * cell;
        let i = ax + nx * (j + ny * k);
        for (let a = ax; a <= bx; a++, i++) fn(i, min[0] + a * cell, y, z);
      }
    }
  }

  /** Press one more shape (given as a distance) into the lump; `k` = how wide the soft seam is. */
  private press(x0: number, y0: number, z0: number, x1: number, y1: number, z1: number, color: string | null, k: number, fur: number, sdf: (x: number, y: number, z: number) => number): this {
    const m = k * 1.5 + this.cell * 3;
    if (color) col.set(color);
    const { d, c } = this;
    const [r, g, b] = [col.r, col.g, col.b];
    this.each(x0 - m, y0 - m, z0 - m, x1 + m, y1 + m, z1 + m, (i, x, y, z) => {
      const e = sdf(x, y, z);
      const o = d[i];
      // t = how much of this point belongs to the new shape
      const t = k > 0 ? clamp01(0.5 + (0.5 * (o - e)) / k) : e < o ? 1 : 0;
      d[i] = o + (e - o) * t - (k > 0 ? k * t * (1 - t) : 0);
      if (!color || t <= 0) return;
      // colours meet in a narrower seam than the shapes do
      const s = clamp01((t - 0.5) * 3 + 0.5);
      const q = i * 4;
      c[q] += (r - c[q]) * s;
      c[q + 1] += (g - c[q + 1]) * s;
      c[q + 2] += (b - c[q + 2]) * s;
      c[q + 3] += (fur - c[q + 3]) * s;
    });
    return this;
  }

  ball(x: number, y: number, z: number, r: number, color: string, k = 0, fur = 1): this {
    return this.press(x - r, y - r, z - r, x + r, y + r, z + r, color, k, fur, (a, b, c) => Math.hypot(a - x, b - y, c - z) - r);
  }

  /** An egg: three radii, and turned by Euler angles. */
  egg(at: P3, r: P3, color: string, k = 0, rot: P3 = [0, 0, 0], fur = 1): this {
    const R = Math.max(...r);
    const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).invert().elements;
    const small = Math.min(...r);
    return this.press(at[0] - R, at[1] - R, at[2] - R, at[0] + R, at[1] + R, at[2] + R, color, k, fur, (x, y, z) => {
      const px = x - at[0];
      const py = y - at[1];
      const pz = z - at[2];
      const a = (inv[0] * px + inv[4] * py + inv[8] * pz) / r[0];
      const b = (inv[1] * px + inv[5] * py + inv[9] * pz) / r[1];
      const c = (inv[2] * px + inv[6] * py + inv[10] * pz) / r[2];
      const k0 = Math.hypot(a, b, c);
      const k1 = Math.hypot(a / r[0], b / r[1], c / r[2]);
      return k1 < 1e-6 ? -small : (k0 * (k0 - 1)) / k1;
    });
  }

  /** An arm, a leg, a branch: from a to b, `ra` thick at a and `rb` at b. */
  limb(a: P3, b: P3, ra: number, rb: number, color: string, k = 0, fur = 1): this {
    const R = Math.max(ra, rb);
    const [dx, dy, dz] = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
    const L = dx * dx + dy * dy + dz * dz || 1e-9;
    return this.press(
      Math.min(a[0], b[0]) - R, Math.min(a[1], b[1]) - R, Math.min(a[2], b[2]) - R,
      Math.max(a[0], b[0]) + R, Math.max(a[1], b[1]) + R, Math.max(a[2], b[2]) + R,
      color, k, fur,
      (x, y, z) => {
        const t = clamp01(((x - a[0]) * dx + (y - a[1]) * dy + (z - a[2]) * dz) / L);
        return Math.hypot(x - a[0] - dx * t, y - a[1] - dy * t, z - a[2] - dz * t) - (ra + (rb - ra) * t);
      },
    );
  }

  /** A box with round corners (half sizes), turned by Euler angles. */
  box(at: P3, half: P3, round: number, color: string, k = 0, rot: P3 = [0, 0, 0], fur = 1): this {
    const R = Math.hypot(...half);
    const inv = new THREE.Matrix4().makeRotationFromEuler(new THREE.Euler(...rot)).invert().elements;
    const [hx, hy, hz] = [Math.max(0, half[0] - round), Math.max(0, half[1] - round), Math.max(0, half[2] - round)];
    return this.press(at[0] - R, at[1] - R, at[2] - R, at[0] + R, at[1] + R, at[2] + R, color, k, fur, (x, y, z) => {
      const px = x - at[0];
      const py = y - at[1];
      const pz = z - at[2];
      const a = Math.abs(inv[0] * px + inv[4] * py + inv[8] * pz) - hx;
      const b = Math.abs(inv[1] * px + inv[5] * py + inv[9] * pz) - hy;
      const c = Math.abs(inv[2] * px + inv[6] * py + inv[10] * pz) - hz;
      return Math.hypot(Math.max(a, 0), Math.max(b, 0), Math.max(c, 0)) + Math.min(Math.max(a, b, c), 0) - round;
    });
  }

  /** Any shape: a distance function and the box it's inside. */
  shape(from: P3, to: P3, color: string, k: number, sdf: (x: number, y: number, z: number) => number, fur = 1): this {
    return this.press(...from, ...to, color, k, fur, sdf);
  }

  /** Scoop something out: an egg-shaped hollow with soft edges, and the colour inside it. */
  scoop(at: P3, r: P3, color: string | null = null, k = 0.2): this {
    const R = Math.max(...r) + k * 1.5;
    if (color) col.set(color);
    const [cr, cg, cb] = [col.r, col.g, col.b];
    const { d, c } = this;
    const small = Math.min(...r);
    this.each(at[0] - R, at[1] - R, at[2] - R, at[0] + R, at[1] + R, at[2] + R, (i, x, y, z) => {
      const a = (x - at[0]) / r[0];
      const b = (y - at[1]) / r[1];
      const e = (z - at[2]) / r[2];
      const k0 = Math.hypot(a, b, e);
      const k1 = Math.hypot(a / r[0], b / r[1], e / r[2]);
      const s = -(k1 < 1e-6 ? -small : (k0 * (k0 - 1)) / k1);
      const o = d[i];
      const t = k > 0 ? clamp01(0.5 + (0.5 * (s - o)) / k) : s > o ? 1 : 0;
      d[i] = o + (s - o) * t + (k > 0 ? k * t * (1 - t) : 0);
      if (!color || t <= 0) return;
      const q = i * 4;
      c[q] += (cr - c[q]) * t;
      c[q + 1] += (cg - c[q + 1]) * t;
      c[q + 2] += (cb - c[q + 2]) * t;
    });
    return this;
  }

  /** Paint a spot without changing the shape. `soft` = how blurred its edge is; `fur` sets the hair length too. */
  dab(at: P3, r: P3, color: string, soft = 0.3, fur: number | null = null): this {
    col.set(color);
    const [cr, cg, cb] = [col.r, col.g, col.b];
    const { c } = this;
    const s = 1 + soft;
    this.each(at[0] - r[0] * s, at[1] - r[1] * s, at[2] - r[2] * s, at[0] + r[0] * s, at[1] + r[1] * s, at[2] + r[2] * s, (i, x, y, z) => {
      const q = Math.hypot((x - at[0]) / r[0], (y - at[1]) / r[1], (z - at[2]) / r[2]);
      const t = clamp01((s - q) / Math.max(1e-3, soft * 2));
      if (t <= 0) return;
      const j = i * 4;
      c[j] += (cr - c[j]) * t;
      c[j + 1] += (cg - c[j + 1]) * t;
      c[j + 2] += (cb - c[j + 2]) * t;
      if (fur !== null) c[j + 3] += (fur - c[j + 3]) * t;
    });
    return this;
  }

  /** Change the lump point by point: `fn` gets the distance and returns the new one (dents, noise, a flat bottom …). */
  warp(fn: (d: number, x: number, y: number, z: number) => number): this {
    const { d, min, cell, nx, ny, nz } = this;
    this.each(...min, min[0] + nx * cell, min[1] + ny * cell, min[2] + nz * cell, (i, x, y, z) => {
      if (Math.abs(d[i]) < cell * 6) d[i] = fn(d[i], x, y, z);
    });
    return this;
  }

  /** Recolour everything near the surface: `fn` changes the colour it's given. */
  tint(fn: (c: THREE.Color, x: number, y: number, z: number) => void): this {
    const { d, c, min, cell, nx, ny, nz } = this;
    this.each(...min, min[0] + nx * cell, min[1] + ny * cell, min[2] + nz * cell, (i, x, y, z) => {
      if (Math.abs(d[i]) > cell * 3) return;
      const q = i * 4;
      col.setRGB(c[q], c[q + 1], c[q + 2]);
      fn(col, x, y, z);
      c[q] = col.r;
      c[q + 1] = col.g;
      c[q + 2] = col.b;
    });
    return this;
  }

  /** How far it is from a point inside the lump to its surface, in a direction (to put things on it). */
  reach(from: P3, dir: P3, max = 10): number {
    const { d, nx, ny, nz, cell, min } = this;
    const at = (t: number): number => {
      const p = [0, 1, 2].map((k) => (from[k] + dir[k] * t - min[k]) / cell);
      const [i, j, k] = [Math.floor(p[0]), Math.floor(p[1]), Math.floor(p[2])];
      if (i < 0 || j < 0 || k < 0 || i > nx - 2 || j > ny - 2 || k > nz - 2) return 1;
      const [a, b, c] = [p[0] - i, p[1] - j, p[2] - k];
      const o = i + nx * (j + ny * k);
      const mix = (u: number, v: number, t: number) => u + (v - u) * t;
      const face = (q: number) => mix(mix(d[q], d[q + 1], a), mix(d[q + nx], d[q + nx + 1], a), b);
      return mix(face(o), face(o + nx * ny), c);
    };
    let was = at(0);
    for (let t = cell / 2; t < max; t += cell / 2) {
      const now = at(t);
      if (now >= 0) return t - (cell / 2) * (now / Math.max(1e-6, now - was));
      was = now;
    }
    return max;
  }

  /** The finished surface. */
  skin(): THREE.BufferGeometry {
    const { d, c, nx, ny, nz, cell, min } = this;
    const at = (i: number, j: number, k: number) => i + nx * (j + ny * k);
    const cells = new Int32Array(nx * ny * nz).fill(-1);
    const pos: number[] = [];
    const nor: number[] = [];
    const color: number[] = [];
    const fur: number[] = [];
    const v = new Float32Array(8);
    // one point in every cell the surface passes through, in the middle of where it crosses the cell's edges
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const o = at(i, j, k);
          let inside = 0;
          for (let q = 0; q < 8; q++) {
            v[q] = d[o + (q & 1) + (q & 2 ? nx : 0) + (q & 4 ? nx * ny : 0)];
            if (v[q] < 0) inside++;
          }
          if (inside === 0 || inside === 8) continue;
          let [px, py, pz, n] = [0, 0, 0, 0];
          for (const [a, b, axis] of EDGES) {
            const va = v[a];
            const vb = v[b];
            if (va < 0 === vb < 0) continue;
            const t = va / (va - vb);
            px += (a & 1) + (axis === 0 ? t : 0);
            py += ((a >> 1) & 1) + (axis === 1 ? t : 0);
            pz += ((a >> 2) & 1) + (axis === 2 ? t : 0);
            n++;
          }
          px /= n;
          py /= n;
          pz /= n;
          cells[o] = pos.length / 3;
          pos.push(min[0] + (i + px) * cell, min[1] + (j + py) * cell, min[2] + (k + pz) * cell);
          // the normal is the direction the distance grows in
          const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
          const gx = lerp(lerp(v[1] - v[0], v[3] - v[2], py), lerp(v[5] - v[4], v[7] - v[6], py), pz);
          const gy = lerp(lerp(v[2] - v[0], v[3] - v[1], px), lerp(v[6] - v[4], v[7] - v[5], px), pz);
          const gz = lerp(lerp(v[4] - v[0], v[5] - v[1], px), lerp(v[6] - v[2], v[7] - v[3], px), py);
          const L = Math.hypot(gx, gy, gz) || 1;
          nor.push(gx / L, gy / L, gz / L);
          // the nearest corner's colour is close enough
          const q = (o + (px > 0.5 ? 1 : 0) + (py > 0.5 ? nx : 0) + (pz > 0.5 ? nx * ny : 0)) * 4;
          color.push(c[q], c[q + 1], c[q + 2]);
          fur.push(c[q + 3]);
        }
    // a tile across every grid edge that the surface cuts
    const index: number[] = [];
    const quad = (a: number, b: number, e: number, f: number, out: boolean) => {
      if (a < 0 || b < 0 || e < 0 || f < 0) return;
      if (out) index.push(a, b, e, a, e, f);
      else index.push(a, e, b, a, f, e);
    };
    const [sy, sz] = [nx, nx * ny];
    for (let k = 0; k < nz - 1; k++)
      for (let j = 0; j < ny - 1; j++)
        for (let i = 0; i < nx - 1; i++) {
          const o = at(i, j, k);
          const s = d[o] < 0;
          if (j > 0 && k > 0 && s !== d[o + 1] < 0) quad(cells[o], cells[o - sy], cells[o - sy - sz], cells[o - sz], s);
          if (i > 0 && k > 0 && s !== d[o + sy] < 0) quad(cells[o], cells[o - sz], cells[o - 1 - sz], cells[o - 1], s);
          if (i > 0 && j > 0 && s !== d[o + sz] < 0) quad(cells[o], cells[o - 1], cells[o - 1 - sy], cells[o - sy], s);
        }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(pos), 3));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(nor), 3));
    g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(color), 3));
    g.setAttribute('fur', new THREE.BufferAttribute(new Float32Array(fur), 1));
    g.setIndex(pos.length / 3 > 65535 ? new THREE.BufferAttribute(new Uint32Array(index), 1) : new THREE.BufferAttribute(new Uint16Array(index), 1));
    smooth(g);
    return g;
  }
}

/** The twelve edges of a cell: from corner, to corner, along which axis. */
const EDGES: readonly [number, number, 0 | 1 | 2][] = [
  [0, 1, 0], [2, 3, 0], [4, 5, 0], [6, 7, 0],
  [0, 2, 1], [1, 3, 1], [4, 6, 1], [5, 7, 1],
  [0, 4, 2], [1, 5, 2], [2, 6, 2], [3, 7, 2],
];

/** Even out the colours and the normals between neighbours, so the grid doesn't show. */
function smooth(g: THREE.BufferGeometry): void {
  const idx = g.index!.array;
  const n = g.attributes.position.count;
  const count = new Float32Array(n);
  for (const name of ['color', 'normal'] as const) {
    const a = g.attributes[name].array as Float32Array;
    const sum = new Float32Array(n * 3);
    count.fill(0);
    for (let i = 0; i < idx.length; i += 3) {
      for (let e = 0; e < 3; e++) {
        const p = idx[i + e];
        const q = idx[i + ((e + 1) % 3)];
        for (let x = 0; x < 3; x++) {
          sum[p * 3 + x] += a[q * 3 + x];
          sum[q * 3 + x] += a[p * 3 + x];
        }
        count[p]++;
        count[q]++;
      }
    }
    for (let i = 0; i < n; i++) {
      const k = count[i] || 1;
      let L = 0;
      for (let x = 0; x < 3; x++) {
        a[i * 3 + x] = a[i * 3 + x] * 0.5 + (sum[i * 3 + x] / k) * 0.5;
        L += a[i * 3 + x] ** 2;
      }
      if (name === 'normal') for (let x = 0; x < 3; x++) a[i * 3 + x] /= Math.sqrt(L) || 1;
    }
  }
}
