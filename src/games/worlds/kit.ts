import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { WorldId } from '../../content/boards.ts';
import type { Grade } from '../../engine/gfx/pipeline.ts';
import { surface, type Grain, type SurfaceOpts } from '../../engine/gfx/surface.ts';
import { turnTriangles, type Paint, type V3 } from '../../figures/shapes.ts';
import { glowTexture } from '../../spectacle/common.ts';
import type { Placement, Rng, Scatter } from '../kit.ts';
import type { SkyLook } from './sky.ts';
import type { Resident } from './resident.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What the five worlds are described with, and the tools they're built with.
//  A world has a theme (light and colours), a ground, scenery that is spread
//  out (`build`), and landmarks that a game can put where it likes (`heroes`).
//
//  Everything is painted with colours at the corners and merged per material:
//  a sofa or an instanced forest is a handful of draw calls.
// ─────────────────────────────────────────────────────────────────────────────

export interface Theme {
  id: WorldId;
  /** "Slikland" */
  name: string;
  sky: SkyLook;
  /** The light that throws the shadows. `az`: 0 = straight behind the scene, 90 = from the right, 180 = from behind the viewer. */
  sun: { az: number; el: number; color: string; strength: number; softness?: number };
  /** Soft light from above and from the ground. */
  hemi: [string, string, number];
  /** How much the sky is reflected in things, and extra lamps seen only in the reflections. */
  env: { strength: number; ground: string; lamps?: { dir: [number, number, number]; color: string; strength: number; size: number }[] };
  fog: [string, number];
  exposure: number;
  /** strength, radius, threshold */
  bloom: [number, number, number];
  grade: Partial<Grade>;
  ao: [strength: number, radius: number];
  /** Light shafts from the sun (0 = none). */
  rays: number;
  gravity: number;
  /** Rolling ground colours: low, high. */
  ground: [string, string];
  water?: { level: number; deep: string; shallow: string; foam?: string };
}

/** A landmark at a fixed place (chosen by the game, e.g. next to the track). */
export interface Hero {
  kind: string;
  x: number;
  z: number;
  rot?: number;
  scale?: number;
  /** Space it needs (keeps other scenery away). */
  r?: number;
  /** Height to stand on (default: the ground). */
  y?: number;
  /** How strongly it shines, if it does (1 = as usual). */
  power?: number;
  /** A door that's closed. */
  shut?: boolean;
}

export interface PlaceOpts {
  gap?: number;
  scale?: [number, number];
  zone?: (x: number, z: number) => boolean;
  y?: number | ((x: number, z: number) => number);
  lift?: number;
  tilt?: number;
  /** Counts as an obstacle for walking (default true). */
  solid?: boolean;
  /** Something could hide next to it. */
  spot?: boolean;
  height?: number;
}

export interface Ctx {
  root: THREE.Group;
  rng: Rng;
  scatter: Scatter;
  extent: number;
  /** 1 = everything, less on slow computers. */
  density: number;
  heightAt(x: number, z: number): number;
  heroes: Hero[];
  craters: { x: number; z: number; r: number }[];
  theme: Theme;
  mats: Mats;
  /** A small, finely built set around a court (true), or a whole landscape (false). */
  stage: boolean;
  place(n: number, r: number, o?: PlaceOpts): Placement[];
  add(obj: THREE.Object3D): void;
  animate(fn: (dt: number, t: number) => void): void;
  solid(x: number, z: number, r: number, h?: number): void;
  spot(x: number, y: number, z: number): void;
  light(l: THREE.Light): void;
  /** The one who lives here (at most one). */
  resident(r: Resident): void;
}

/** A place for the camera. */
export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}
export const shot = (p: [number, number, number], l: [number, number, number], fov: number): Shot => ({ pos: new THREE.Vector3(...p), look: new THREE.Vector3(...l), fov });

/** How a world is dressed around a court in the middle, seen from the front. */
export interface Stage {
  heroes: Hero[];
  /** The flight in: from the world's best view towards the court. */
  tour: Shot[];
  /** Turns the sun and the sky (degrees). */
  turn?: number;
  /** The land around the court (flat under it). */
  ground?: (x: number, z: number, base: number) => number;
}

export interface WorldDef {
  theme: Theme;
  /** What is different about the light when the world is a landscape. */
  land?: Partial<Theme>;
  /** The rolling landscape before the game flattens it. */
  height(x: number, z: number, craters: Ctx['craters']): number;
  ground(mats: Mats): THREE.Material;
  build(ctx: Ctx): void;
  heroes: Record<string, (ctx: Ctx, h: Hero) => void>;
  /** The set around a court of about 25 × 14 units. */
  stage: Stage;
}

// ───────────────────────────── materials ─────────────────────────────

type Stuff = 'matte' | 'gloss' | 'cloth' | 'knit' | 'wood' | 'varnish' | 'metal' | 'gold' | 'stone' | 'bark' | 'leaf' | 'sand' | 'plaster' | 'sugar' | 'jelly' | 'glow' | 'glass' | 'wax';

const STUFF: Record<Stuff, { grain?: Grain; rough: number; metal?: number; o?: SurfaceOpts; physical?: THREE.MeshPhysicalMaterialParameters; plain?: THREE.MeshStandardMaterialParameters }> = {
  matte: { rough: 0.85, o: { rimK: 0.12, wrap: 0.03 } },
  gloss: { rough: 0.28, o: { rimK: 0.1, wrap: 0.02 }, physical: { clearcoat: 1, clearcoatRoughness: 0.08 } },
  cloth: { grain: 'cloth', rough: 0.95, o: { rimK: 0.3, wrap: 0.04, tint: 0.35 } },
  knit: { grain: 'knit', rough: 0.95, o: { rimK: 0.3, wrap: 0.05, tint: 0.7, bump: 2 } },
  wood: { grain: 'wood', rough: 0.62, o: { tint: 0.42, bump: 0.12, shine: 0.3, rimK: 0.12 } },
  varnish: { grain: 'wood', rough: 0.36, o: { tint: 0.6, bump: 0.04, shine: 0.25 }, physical: { clearcoat: 0.8, clearcoatRoughness: 0.14 } },
  metal: { grain: 'metal', rough: 0.32, metal: 0.95, o: { tint: 0.2, bump: 0.15, shine: 0.4 } },
  gold: { rough: 0.24, metal: 1, o: {} },
  stone: { grain: 'stone', rough: 0.9, o: { tint: 0.65, bump: 0.55 } },
  bark: { grain: 'bark', rough: 0.95, o: { tint: 0.9, bump: 1.2 } },
  leaf: { grain: 'leaf', rough: 0.78, o: { tint: 0.5, bump: 0.8, rimK: 0.2, wrap: 0.05 } },
  sand: { grain: 'sand', rough: 0.95, o: { tint: 0.5, bump: 1 } },
  plaster: { grain: 'plaster', rough: 0.88, o: { tint: 0.18, bump: 0.14 } },
  sugar: { grain: 'sugar', rough: 0.55, o: { tint: 0.5, bump: 2.4, wrap: 0.05 } },
  jelly: { rough: 0.14, o: { rimK: 0.5, wrap: 0.22 }, physical: { clearcoat: 1, clearcoatRoughness: 0.05 } },
  glow: { rough: 1, plain: {} },
  glass: { rough: 0.04, plain: { transparent: true, opacity: 0.28, side: THREE.DoubleSide, depthWrite: false } },
  wax: { rough: 0.45, o: { rimK: 0.3, wrap: 0.2 } },
};

/** One world's materials: each is made the first time it's used, and shared. */
export class Mats {
  private made = new Map<string, THREE.Material>();
  constructor(
    /** Snow lies on everything that faces up. */
    private snow = 0,
    private rim = '#cfe0ff',
  ) {}

  /** Painted with vertex colours. `size` = the pattern's size (1 = suits a figure-sized thing). */
  get(stuff: Stuff, size = 1, o: SurfaceOpts = {}): THREE.Material {
    const key = `${stuff}|${size}|${JSON.stringify(o)}`;
    const old = this.made.get(key);
    if (old) return old;
    const s = STUFF[stuff];
    let m: THREE.Material;
    if (stuff === 'glow') m = new THREE.MeshBasicMaterial({ vertexColors: true, toneMapped: false, fog: true });
    else {
      const p = { vertexColors: true, roughness: s.rough, metalness: s.metal ?? 0, ...s.plain };
      const std = s.physical ? new THREE.MeshPhysicalMaterial({ ...p, ...s.physical }) : new THREE.MeshStandardMaterial(p);
      m = stuff === 'glass' ? std : surface(std, { grain: s.grain, size, snow: this.snow, rim: this.rim, ...s.o, ...o });
    }
    m.name = stuff;
    this.made.set(key, m);
    return m;
  }

  /** For your own material with this world's snow and rim. */
  dress<T extends THREE.MeshStandardMaterial>(m: T, o: SurfaceOpts = {}): T {
    return surface(m, { snow: this.snow, rim: this.rim, ...o });
  }
}

// ───────────────────────────── building ─────────────────────────────

const tmpC = new THREE.Color();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

/** Collects painted pieces and merges them: one mesh per material. */
export class Build {
  private parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
  /** Put before every piece that is added (to build a thing out of smaller things). */
  readonly base = new THREE.Matrix4();

  add(mat: THREE.Material, geo: THREE.BufferGeometry, paint: Paint, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    tmpM.compose(new THREE.Vector3(...pos), tmpQ.setFromEuler(tmpE.set(...rot)), new THREE.Vector3(...s));
    g.applyMatrix4(tmpM.premultiply(this.base));
    if (tmpM.determinant() < 0) turnTriangles(g);
    const keepUv = !!(mat as THREE.MeshStandardMaterial).map;
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal' && !(keepUv && name === 'uv')) g.deleteAttribute(name);
    const p = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    if (typeof paint === 'function') {
      for (let i = 0; i < p.count; i++) {
        paint(p.getX(i), p.getY(i), p.getZ(i), tmpC);
        col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
      }
    } else {
      tmpC.set(paint);
      for (let i = 0; i < p.count; i++) col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const list = this.parts.get(mat);
    if (list) list.push(g);
    else this.parts.set(mat, [g]);
    return this;
  }

  /** Everything after this is built relative to a place (call with nothing to go back). */
  at(pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    this.base.compose(new THREE.Vector3(...pos), tmpQ.setFromEuler(tmpE.set(...rot)), new THREE.Vector3(...s));
    return this;
  }

  private merged(): [THREE.Material, THREE.BufferGeometry][] {
    const out: [THREE.Material, THREE.BufferGeometry][] = [];
    for (const [mat, list] of this.parts) {
      const g = list.length === 1 ? list[0] : mergeGeometries(list);
      if (list.length > 1) for (const x of list) x.dispose();
      out.push([mat, g]);
    }
    this.parts.clear();
    return out;
  }

  /** One thing. */
  into(parent: THREE.Object3D): THREE.Mesh[] {
    return this.merged().map(([mat, g]) => {
      const m = new THREE.Mesh(g, mat);
      parent.add(m);
      return m;
    });
  }

  /** The same thing in many places. `colors`: each gets one of these as an extra tint. */
  many(places: Placement[], rng: Rng, colors?: string[]): THREE.Group {
    const g = new THREE.Group();
    if (!places.length) {
      for (const [, geo] of this.merged()) geo.dispose();
      return g;
    }
    const axis = new THREE.Vector3();
    const qt = new THREE.Quaternion();
    const mats = places.map((pl) => {
      const q = new THREE.Quaternion().setFromAxisAngle(UP, pl.rot);
      if (pl.tilt) q.premultiply(qt.setFromAxisAngle(axis.set(rng.range(-1, 1), 0, rng.range(-1, 1)).normalize(), pl.tilt));
      return new THREE.Matrix4().compose(new THREE.Vector3(pl.x, pl.y, pl.z), q, new THREE.Vector3(pl.scale * (pl.sx ?? 1), pl.scale * (pl.sy ?? 1), pl.scale * (pl.sz ?? 1)));
    });
    const cols = colors ? places.map(() => new THREE.Color(rng.pick(colors))) : null;
    for (const [mat, geo] of this.merged()) {
      const im = new THREE.InstancedMesh(geo, mat, places.length);
      mats.forEach((m, i) => im.setMatrixAt(i, m));
      cols?.forEach((c, i) => im.setColorAt(i, c));
      im.computeBoundingSphere();
      g.add(im);
    }
    return g;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** A box with rounded edges. */
export const box = (w: number, h: number, d: number, r = 0.2, seg = 3): THREE.BufferGeometry => new RoundedBoxGeometry(w, h, d, seg, Math.min(r, w / 2 - 1e-3, h / 2 - 1e-3, d / 2 - 1e-3));

/** A soft cushion: a rounded box that bulges in the middle. */
export function pillow(w: number, h: number, d: number, puff = 1, seg = 14): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, 1, 1, seg, 4, seg);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) * 2;
    const y = p.getY(i) * 2;
    const z = p.getZ(i) * 2;
    // thin along the seam, thick in the middle; the corners pull out a little
    const e = Math.min(1 - Math.abs(x) ** 2.6, 1 - Math.abs(z) ** 2.6);
    const t = Math.max(0.06, Math.pow(Math.max(0, e), 0.5)) * puff + (1 - puff);
    const pinch = 1 - 0.06 * (1 - Math.abs(x) * Math.abs(z));
    p.setXYZ(i, (x * w * pinch) / 2, (y * h * t) / 2, (z * d * pinch) / 2);
  }
  g.computeVertexNormals();
  return g;
}

/** Paint that goes from one colour (low) to another (high). */
export function fade(lo: string, hi: string, y0: number, y1: number): Paint {
  const a = new THREE.Color(lo);
  const b = new THREE.Color(hi);
  return (_x, y, _z, out) => out.copy(a).lerp(b, THREE.MathUtils.smoothstep(y, y0, y1));
}

/** Stripes along an axis. */
export function stripes(colors: string[], width: number, axis: 'x' | 'y' | 'z' = 'y', offset = 0): Paint {
  const cols = colors.map((c) => new THREE.Color(c));
  return (x, y, z, out) => {
    const v = (axis === 'x' ? x : axis === 'y' ? y : z) + offset;
    out.copy(cols[((Math.floor(v / width) % cols.length) + cols.length) % cols.length]);
  };
}

/** A noisy round stone. */
export function boulder(rng: Rng, detail = 3, flat = 0.75, rough = 1): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const s = rng.range(0, 100);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 2.7 + s) * Math.cos(v.y * 2.1 + s * 1.7) * 0.16 + Math.sin(v.z * 4.1 + s * 0.6) * Math.cos(v.x * 3.7 - s) * 0.09 + Math.sin(v.y * 7.3 + v.z * 6.1 + s) * 0.03;
    v.multiplyScalar(1 + n * rough);
    v.y *= flat;
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.computeVertexNormals();
  return g;
}

export function glow(color: string, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false }));
  s.scale.setScalar(size);
  return s;
}

/** A group standing on a hero's spot. */
export function heroGroup(ctx: Ctx, h: Hero): THREE.Group {
  const g = new THREE.Group();
  g.position.set(h.x, h.y ?? ctx.heightAt(h.x, h.z), h.z);
  g.rotation.y = h.rot ?? 0;
  g.scale.setScalar(h.scale ?? 1);
  ctx.add(g);
  g.updateMatrixWorld(true);
  return g;
}

/** Block a rectangle (half sizes, turned like the hero) for walking, with round posts. */
export function solidBox(ctx: Ctx, h: Hero, hx: number, hz: number, height: number): void {
  const s = h.scale ?? 1;
  const r = Math.min(hx, hz) * s;
  const long = Math.max(hx, hz) * s;
  const n = Math.max(1, Math.ceil(long / (r * 1.1)));
  const c = Math.cos(h.rot ?? 0);
  const k = Math.sin(h.rot ?? 0);
  for (let i = 0; i < n; i++) {
    const t = n === 1 ? 0 : (i / (n - 1)) * 2 - 1;
    const d = t * (long - r);
    const [lx, lz] = hx > hz ? [d, 0] : [0, d];
    ctx.solid(h.x + lx * c + lz * k, h.z - lx * k + lz * c, r, height * s);
  }
}
