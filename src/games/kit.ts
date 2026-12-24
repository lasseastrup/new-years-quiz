import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Small building blocks for the procedural game worlds: a seeded random
//  generator (so a world looks the same every time), canvas textures,
//  geometry helpers and instanced "props".
// ─────────────────────────────────────────────────────────────────────────────

/** Seeded random numbers (mulberry32). */
export class Rng {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    let t = (this.s += 0x6d2b79f5);
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  range(a: number, b: number): number {
    return a + (b - a) * this.next();
  }
  int(a: number, b: number): number {
    return Math.floor(this.range(a, b + 1));
  }
  pick<T>(arr: readonly T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
  chance(p: number): boolean {
    return this.next() < p;
  }
}

// ───────────────────────────── textures ─────────────────────────────

/** '#rrggbb' → [r, g, b] (0–255, sRGB as written). */
export function hexRgb(hex: string): [number, number, number] {
  const n = parseInt(hex.slice(1, 7), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

export function canvasTex(
  w: number,
  h: number,
  draw: (ctx: CanvasRenderingContext2D, w: number, h: number) => void,
  o: { repeat?: [number, number]; srgb?: boolean; nearest?: boolean } = {},
): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!, w, h);
  const t = new THREE.CanvasTexture(c);
  if (o.srgb !== false) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  if (o.repeat) {
    t.wrapS = t.wrapT = THREE.RepeatWrapping;
    t.repeat.set(o.repeat[0], o.repeat[1]);
  }
  if (o.nearest) t.magFilter = THREE.NearestFilter;
  return t;
}

/**
 * Stripes. 'h' = bands along v (rings on a cylinder or lathe), 'v' = bands
 * along u (stripes running up a lathe), 'd' = seamless diagonal bands (a
 * candy cane on a tube; use texture.repeat to set how many turns).
 */
export function stripeTex(colors: string[], count: number, dir: 'h' | 'v' | 'd' = 'h'): THREE.CanvasTexture {
  const n = count * colors.length;
  return canvasTex(128, 128, (ctx, w, h) => {
    if (dir === 'd') {
      const img = ctx.createImageData(w, h);
      const cols = colors.map(hexRgb);
      const band = w / n;
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const c = cols[Math.floor(((x + y) % w) / band) % cols.length];
          const i = (y * w + x) * 4;
          img.data[i] = c[0];
          img.data[i + 1] = c[1];
          img.data[i + 2] = c[2];
          img.data[i + 3] = 255;
        }
      ctx.putImageData(img, 0, 0);
      return;
    }
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = colors[i % colors.length];
      if (dir === 'h') ctx.fillRect(0, (i / n) * h, w, h / n + 1);
      else ctx.fillRect((i / n) * w, 0, w / n + 1, h);
    }
  });
}

/** Speckled noise on a base colour (sand, dirt, regolith, grass …). */
export function speckleTex(base: string, specks: [string, number][], size = 256, repeat = 1, blobs = 0): THREE.CanvasTexture {
  return canvasTex(
    size,
    size,
    (ctx, w, h) => {
      ctx.fillStyle = base;
      ctx.fillRect(0, 0, w, h);
      // soft large blotches first
      for (let i = 0; i < blobs; i++) {
        const [col] = specks[i % specks.length];
        const x = Math.random() * w;
        const y = Math.random() * h;
        const r = (0.08 + Math.random() * 0.18) * w;
        const g = ctx.createRadialGradient(x, y, 0, x, y, r);
        g.addColorStop(0, col);
        g.addColorStop(1, 'rgba(0,0,0,0)');
        ctx.globalAlpha = 0.18;
        ctx.fillStyle = g;
        for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
          ctx.save();
          ctx.translate(dx, dy);
          ctx.fillRect(x - r, y - r, r * 2, r * 2);
          ctx.restore();
        }
      }
      ctx.globalAlpha = 1;
      for (const [col, n] of specks) {
        ctx.fillStyle = col;
        for (let i = 0; i < n; i++) {
          const s = 1 + Math.random() * 2.2;
          ctx.globalAlpha = 0.25 + Math.random() * 0.6;
          ctx.fillRect(Math.random() * w, Math.random() * h, s, s);
        }
      }
      ctx.globalAlpha = 1;
    },
    { repeat: [repeat, repeat] },
  );
}

// ───────────────────────────── geometry ─────────────────────────────

/** Lathe from [radius, height] pairs (bottom to top). */
export function lathe(profile: [number, number][], segments = 24): THREE.LatheGeometry {
  return new THREE.LatheGeometry(
    profile.map(([r, y]) => new THREE.Vector2(Math.max(0.0001, r), y)),
    segments,
  );
}

export function at<T extends THREE.BufferGeometry>(g: T, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0, s = 1): T {
  if (s !== 1) g.scale(s, s, s);
  if (rx) g.rotateX(rx);
  if (ry) g.rotateY(ry);
  if (rz) g.rotateZ(rz);
  g.translate(x, y, z);
  return g;
}

/** Merge several geometries into one (they must all be indexed or all not). */
export function merge(...geos: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const anyNonIndexed = geos.some((g) => !g.index);
  const list = anyNonIndexed ? geos.map((g) => (g.index ? g.toNonIndexed() : g)) : geos;
  for (const g of list) {
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
  }
  return mergeGeometries(list, false)!;
}

/** A tube along a list of points. */
export function tube(points: THREE.Vector3[], radius: number, segs = 48, radial = 10, closed = false): THREE.TubeGeometry {
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, closed), segs, radius, radial, closed);
}

// ───────────────────────────── props ─────────────────────────────

export interface Part {
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  /** Give each instance its own colour from this list (the material colour should then be white). */
  colors?: string[];
  /** Cheap: this part never casts into the blob-shadow pass etc. */
  noRaycast?: boolean;
}

export interface Placement {
  x: number;
  y: number;
  z: number;
  rot: number;
  scale: number;
  /** Extra tilt (radians) around a random horizontal axis. */
  tilt?: number;
  sx?: number;
  sy?: number;
  sz?: number;
}

/** Instance a multi-part prop at many places. Each part becomes one InstancedMesh (= one draw call). */
export function instance(parts: Part[], places: Placement[], rng: Rng): THREE.Group {
  const g = new THREE.Group();
  if (!places.length) return g;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const qt = new THREE.Quaternion();
  const axis = new THREE.Vector3();
  const s = new THREE.Vector3();
  const p = new THREE.Vector3();
  const mats: THREE.Matrix4[] = places.map((pl) => {
    q.setFromAxisAngle(UP, pl.rot);
    if (pl.tilt) {
      axis.set(rng.range(-1, 1), 0, rng.range(-1, 1)).normalize();
      qt.setFromAxisAngle(axis, pl.tilt);
      q.premultiply(qt);
    }
    s.set(pl.scale * (pl.sx ?? 1), pl.scale * (pl.sy ?? 1), pl.scale * (pl.sz ?? 1));
    p.set(pl.x, pl.y, pl.z);
    return m.clone().compose(p, q, s);
  });
  const col = new THREE.Color();
  for (const part of parts) {
    const im = new THREE.InstancedMesh(part.geo, part.mat, places.length);
    mats.forEach((mm, i) => im.setMatrixAt(i, mm));
    if (part.colors) places.forEach((_, i) => im.setColorAt(i, col.set(rng.pick(part.colors!))));
    im.computeBoundingSphere();
    g.add(im);
  }
  return g;
}

export const UP = new THREE.Vector3(0, 1, 0);

/**
 * Scatter positions with a minimum spacing, rejecting spots where `free`
 * says no. Deterministic for a given Rng.
 */
export class Scatter {
  private taken: { x: number; z: number; r: number }[] = [];
  constructor(
    private rng: Rng,
    private extent: number,
    readonly free: (x: number, z: number, r: number) => boolean,
  ) {}

  /** Mark an area as used (heroes, start area …). */
  block(x: number, z: number, r: number): void {
    this.taken.push({ x, z, r });
  }

  private ok(x: number, z: number, r: number, gap: number): boolean {
    if (!this.free(x, z, r)) return false;
    for (const t of this.taken) {
      const d = Math.hypot(t.x - x, t.z - z);
      if (d < t.r + r + gap) return false;
    }
    return true;
  }

  /**
   * Up to `n` spots for things of radius r. `zone` limits where (default:
   * anywhere inside the extent); `gap` is extra space between things.
   */
  take(n: number, r: number, gap = 1, zone?: (x: number, z: number) => boolean, tries = 30): { x: number; z: number }[] {
    const out: { x: number; z: number }[] = [];
    const E = this.extent;
    for (let i = 0; i < n; i++) {
      for (let k = 0; k < tries; k++) {
        const x = this.rng.range(-E, E);
        const z = this.rng.range(-E, E);
        if (zone && !zone(x, z)) continue;
        if (!this.ok(x, z, r, gap)) continue;
        this.taken.push({ x, z, r });
        out.push({ x, z });
        break;
      }
    }
    return out;
  }
}
