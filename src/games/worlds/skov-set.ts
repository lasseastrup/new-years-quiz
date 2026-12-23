import * as THREE from 'three';
import type { Paint, V3 } from '../../figures/shapes.ts';
import type { Placement } from '../kit.ts';
import { Build, type Ctx, type Hero, type Mats } from './kit.ts';
import { Halos, Shape, SNOW, SNOW_SHADE, Smokes, cushion, hills, lampFlicker, winter, type Halo, type Smoke } from './skov-snow.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  How Skoven is put together. Everything that stands still around a court is
//  collected here and merged into one mesh per material (a hundred things, ten
//  draw calls); all lanterns are written down here, and when the last thing is
//  in place their light is worked out and painted on the snow and the trees.
// ─────────────────────────────────────────────────────────────────────────────

export interface Lamp {
  at: THREE.Vector3;
  color: THREE.Color;
  /** How much it lights the snow around it (1 = a lantern). */
  power: number;
}

/** A heap in the snow: around a trunk, against a wall. */
interface Heap {
  x: number;
  z: number;
  r: number;
  h: number;
}

interface Planted {
  mesh: THREE.InstancedMesh;
  places: Placement[];
  /** How high up on the tree the light is measured. */
  mid: number;
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpM = new THREE.Matrix4();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** One forest: its materials, and the lists of what is in it. */
export class Grove {
  private static all = new WeakMap<Mats, Grove>();
  static of(mats: Mats): Grove {
    let g = this.all.get(mats);
    if (!g) this.all.set(mats, (g = new Grove()));
    return g;
  }

  readonly ground = winter({ lit: 'points', ground: true });
  readonly snow = winter({ lit: 'points' });
  readonly tree = winter({ lit: 'lamp', sway: 0.0009, twoSided: true });
  readonly lamps: Lamp[] = [];
  readonly halos: Halo[] = [];
  readonly smokes: Smoke[] = [];
  readonly heaps: Heap[] = [];
  private builds: Build[] = [];
  private planted: Planted[] = [];
  private logs: { m: THREE.Matrix4; tint: THREE.Color }[] = [];
  private ghosts: THREE.Matrix4[] = [];

  /** Start building where a hero stands. */
  part(ctx: Ctx, h: Hero): Part {
    // around a court everything shares one Build; in a landscape every landmark is its own, so it can be left out when nobody looks
    let b = this.builds[0];
    if (!b || !ctx.stage) this.builds.push((b = new Build()));
    const s = h.scale ?? 1;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(h.x, h.y ?? ctx.heightAt(h.x, h.z), h.z), new THREE.Quaternion().setFromAxisAngle(UP, h.rot ?? 0), new THREE.Vector3(s, s, s));
    const p = new Part(this, b, m, s, ctx.mats);
    return p.at();
  }

  /** A log: one shape for all of them, stretched from place to place. */
  log(a: THREE.Vector3, b: THREE.Vector3, r: number, tint: THREE.ColorRepresentation): void {
    const d = tmpA.subVectors(b, a);
    const len = d.length();
    tmpQ.setFromUnitVectors(UP, d.divideScalar(len || 1));
    this.logs.push({ m: new THREE.Matrix4().compose(a, tmpQ, tmpB.set(r, len, r)), tint: new THREE.Color(tint) });
  }

  /** Plant the same tree in many places. `h`, `r` = its size (for the shadow); `shade` = does it throw one? */
  plant(ctx: Ctx, geo: THREE.BufferGeometry, places: Placement[], o: { h: number; r: number; shade?: boolean; mat?: THREE.Material; tints?: boolean }): void {
    if (!places.length) return geo.dispose();
    const im = new THREE.InstancedMesh(geo, o.mat ?? this.tree, places.length);
    places.forEach((p, i) => {
      tmpQ.setFromAxisAngle(UP, p.rot);
      if (p.tilt) tmpQ.premultiply(new THREE.Quaternion().setFromAxisAngle(tmpA.set(Math.cos(p.rot * 7), 0, Math.sin(p.rot * 7)), p.tilt));
      im.setMatrixAt(i, tmpM.compose(tmpA.set(p.x, p.y, p.z), tmpQ, tmpB.set(p.scale * (p.sx ?? 1), p.scale * (p.sy ?? 1), p.scale * (p.sz ?? 1))));
      if (o.tints !== false) im.setColorAt(i, tmpC.setScalar(ctx.rng.range(0.86, 1)));
      if (o.shade) this.ghosts.push(new THREE.Matrix4().compose(tmpA.set(p.x, p.y, p.z), tmpQ, tmpB.set(p.scale * o.r, p.scale * o.h, p.scale * o.r)));
    });
    im.computeBoundingSphere();
    im.userData.noCast = true;
    this.planted.push({ mesh: im, places, mid: o.h * 0.3 });
    ctx.add(im);
  }

  /** What the lanterns give at a point that faces `n`. */
  lightAt(p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color): THREE.Color {
    out.setRGB(0, 0, 0);
    for (const l of this.lamps) {
      const dx = l.at.x - p.x;
      const dy = l.at.y - p.y;
      const dz = l.at.z - p.z;
      const r2 = dx * dx + dy * dy + dz * dz;
      if (r2 > 900 * l.power) continue;
      const r = Math.sqrt(r2) || 1;
      const face = 0.22 + 0.78 * Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / r);
      const k = (l.power * face) / (1 + r2 * 0.075) - 0.004;
      if (k <= 0) continue;
      out.r += l.color.r * k;
      out.g += l.color.g * k;
      out.b += l.color.b * k;
    }
    return out;
  }

  /** Paint the lanterns' light on something that stands still (its points are in world coordinates). */
  paintLight(g: THREE.BufferGeometry): void {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const lit = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      this.lightAt(tmpA.fromBufferAttribute(p, i), tmpB.fromBufferAttribute(n, i), tmpC);
      lit.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
    }
    g.setAttribute('lit', new THREE.BufferAttribute(lit, 3));
  }

  /** The last thing in place: merge, light up. */
  finish(ctx: Ctx): void {
    for (const b of this.builds) {
      const g = new THREE.Group();
      for (const m of b.into(g)) if (m.material === this.snow) this.paintLight(m.geometry);
      ctx.add(g);
    }
    if (this.logs.length) {
      const im = new THREE.InstancedMesh(logGeo(), ctx.mats.get('bark', 1.1), this.logs.length);
      this.logs.forEach((l, i) => {
        im.setMatrixAt(i, l.m);
        im.setColorAt(i, l.tint);
      });
      im.computeBoundingSphere();
      ctx.add(im);
    }
    for (const t of this.planted) {
      const lamp = new Float32Array(t.places.length * 4);
      t.places.forEach((p, i) => {
        let best = 0.012;
        for (const l of this.lamps) {
          const d2 = (l.at.x - p.x) ** 2 + (l.at.y - p.y - t.mid * p.scale) ** 2 + (l.at.z - p.z) ** 2;
          const k = l.power / (1 + d2 * 0.075);
          if (k < best) continue;
          best = k;
          lamp.set([l.at.x, l.at.y, l.at.z, l.power], i * 4);
        }
      });
      t.mesh.geometry.setAttribute('lamp', new THREE.InstancedBufferAttribute(lamp, 4));
    }
    if (this.ghosts.length) {
      // the trees themselves are far too fine to be drawn a second time from the moon: simple cones throw their shadows
      const im = new THREE.InstancedMesh(ghostTree(), onlyShadow(), this.ghosts.length);
      this.ghosts.forEach((m, i) => im.setMatrixAt(i, m));
      im.computeBoundingSphere();
      ctx.add(im);
    }
    const halos = this.halos.length ? new Halos(this.halos) : null;
    const smokes = this.smokes.length ? new Smokes(this.smokes, ctx.rng) : null;
    if (halos) ctx.add(halos.mesh);
    if (smokes) ctx.add(smokes.mesh);
    ctx.animate((_dt, t) => {
      halos?.update(t);
      smokes?.update(t);
      lampFlicker.value = 0.93 + 0.05 * Math.sin(t * 7.1) * Math.sin(t * 2.3) + 0.04 * Math.sin(t * 13.7);
    });
  }
}

/** Builds one thing where its hero stands. The paint of a piece is given in the coordinates it's built in. */
export class Part {
  private inv = new THREE.Matrix4();
  constructor(
    readonly grove: Grove,
    readonly b: Build,
    /** Where the hero stands. */
    readonly world: THREE.Matrix4,
    readonly scale: number,
    readonly mats: Mats,
  ) {}

  /** Everything after this is placed relative to `pos` in the hero's own space (call with nothing to go back). */
  at(pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    this.b.at(pos, rot, scale);
    this.b.base.premultiply(this.world);
    this.inv.copy(this.b.base).invert();
    return this;
  }

  add(mat: THREE.Material, geo: THREE.BufferGeometry, paint: Paint, pos?: V3, rot?: V3, scale?: V3 | number): this {
    let how = paint;
    if (typeof paint === 'function') {
      const inv = this.inv.clone();
      const v = new THREE.Vector3();
      how = (x, y, z, out) => {
        v.set(x, y, z).applyMatrix4(inv);
        paint(v.x, v.y, v.z, out);
      };
    }
    this.b.add(mat, geo, how, pos, rot, scale);
    return this;
  }

  /** A point in the world. */
  where(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.b.base);
  }

  log(a: V3, b: V3, r: number, tint: THREE.ColorRepresentation = '#ffffff'): this {
    this.grove.log(this.where(...a), this.where(...b), r * this.scale, tint);
    return this;
  }

  /** A cushion of snow. */
  snow(pos: V3, rx: number, h: number, rz = rx, o: { seed?: number; rings?: number; seg?: number; lumps?: number; square?: number; rot?: V3 } = {}): this {
    return this.add(this.grove.snow, cushion(rx, h, rz, { seed: pos[0] * 1.7 + pos[2], ...o }), SNOW, pos, o.rot);
  }

  /** A light: it shines on the snow and the trees around it (`power`), and has a halo (`halo` = its size). */
  lamp(at: V3, o: { color?: string; power?: number; halo?: number; glow?: number; flicker?: number } = {}): this {
    const p = this.where(...at);
    const color = new THREE.Color(o.color ?? '#ffa04a');
    if (o.power !== 0) this.grove.lamps.push({ at: p, color, power: (o.power ?? 1) * Math.max(0.5, this.scale) });
    if (o.halo) this.grove.halos.push({ at: p, color, size: o.halo * this.scale, power: o.glow ?? 0.7, flicker: o.flicker ?? 0.5 });
    return this;
  }

  smoke(at: V3, o: Omit<Smoke, 'at'>): this {
    this.grove.smokes.push({ ...o, at: this.where(...at), rise: o.rise * this.scale, size: o.size * this.scale });
    return this;
  }

  /** Pile the snow up around this point. */
  heap(x: number, z: number, r: number, h: number): this {
    const p = this.where(x, 0, z);
    this.grove.heaps.push({ x: p.x, z: p.z, r: r * this.scale, h: h * this.scale });
    return this;
  }
}

/** A sawn log, one unit long and one unit in radius, standing on its end. */
function logGeo(): THREE.BufferGeometry {
  const s = new Shape();
  const bark = new THREE.Color('#6b4a33');
  const wood = new THREE.Color('#d8a768');
  const ring = new THREE.Color('#a87440');
  const at: [number, number][] = [[0, 0], [0.45, 0], [0.88, 0], [1, 0.008], [1.02, 0.03], [0.98, 0.5], [1.02, 0.97], [1, 0.992], [0.88, 1], [0.45, 1], [0, 1]];
  s.patch(
    at.length - 1,
    13,
    (u, v, p) => {
      const [r, y] = at[Math.round(u * (at.length - 1))];
      const a = v * Math.PI * 2;
      const w = r * (1 + 0.04 * Math.sin(a * 3 + 1) + 0.03 * Math.sin(a * 5));
      p.set(Math.cos(a) * w, y, Math.sin(a) * w);
    },
    (u, _v, c) => {
      const i = Math.round(u * (at.length - 1));
      const r = at[i][0];
      c.copy(i >= 3 && i <= at.length - 4 ? bark : r < 0.2 ? ring : r < 0.6 ? wood : ring);
    },
    true,
  );
  const g = s.geometry();
  // the patch runs upwards along the outside, so its front already looks out
  return g;
}

/** The shape a spruce shows the moon: five ragged cones, one unit high and one unit wide. */
function ghostTree(): THREE.BufferGeometry {
  const s = new Shape();
  const c0 = new THREE.Color('#ffffff');
  for (let i = 0; i < 5; i++) {
    const t = i / 5;
    const r = 0.86 * Math.pow(1 - t, 0.9);
    s.patch(1, 9, (u, v, p) => {
      const a = v * Math.PI * 2;
      const w = r * (1 - u) * (1 + 0.16 * Math.sin(a * 4 + i * 2));
      p.set(Math.cos(a) * w, 0.05 + t * 0.86 + u * 0.32 * (1 - t * 0.4), -Math.sin(a) * w);
    }, (_u, _v, c) => c.copy(c0), true);
  }
  return s.geometry();
}

/** Seen by the moon only: in the picture its triangles are folded away to nothing. */
function onlyShadow(): THREE.Material {
  const m = new THREE.MeshLambertMaterial({ side: THREE.DoubleSide });
  m.onBeforeCompile = (s) => {
    s.vertexShader = s.vertexShader.replace('#include <fog_vertex>', '#include <fog_vertex>\ngl_Position = vec4(2.0, 2.0, 2.0, 1.0);');
  };
  m.customProgramCacheKey = () => 'only-shadow';
  return m;
}

// ───────────────────────────── the drifts around a court ─────────────────────────────

/** Lines across a stretch: close together where `fine` says so. */
function lines(from: number, to: number, step: (v: number) => number): number[] {
  const out = [from];
  while (out[out.length - 1] < to) out.push(Math.min(to, out[out.length - 1] + step(out[out.length - 1])));
  return out;
}

export interface FieldOpts {
  x: [number, number];
  z: [number, number];
  step(x: number, z: number): [number, number];
  /** What the wind and the shovels have left on top of the land (≥ 0). */
  drift(x: number, z: number): number;
  /** Darker (0–1): the shade of the forest where the real shadows don't reach. */
  shade(x: number, z: number): number;
}

/** A finely modelled blanket of snow that lies on the land: drifts, heaps, paths, and the lanterns' light. */
export class Field {
  readonly mesh: THREE.Mesh;
  private xs: number[];
  private zs: number[];
  private y: Float32Array;

  constructor(ctx: Ctx, grove: Grove, o: FieldOpts) {
    const xs = (this.xs = lines(...o.x, (x) => o.step(x, 0)[0]));
    const zs = (this.zs = lines(...o.z, (z) => o.step(0, z)[1]));
    const [nx, nz] = [xs.length, zs.length];
    const y = (this.y = new Float32Array(nx * nz));
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) y[j * nx + i] = o.drift(xs[i], zs[j]);
    // the heaps melt into the drifts: the higher one wins, softly
    for (const h of grove.heaps) {
      for (let j = 0; j < nz; j++) {
        const dz = (zs[j] - h.z) / h.r;
        if (Math.abs(dz) >= 1) continue;
        for (let i = 0; i < nx; i++) {
          const d2 = ((xs[i] - h.x) / h.r) ** 2 + dz * dz;
          if (d2 >= 1) continue;
          const top = h.h * (1 - d2) ** 2 * (0.86 + 0.28 * hills(xs[i] * 0.9, zs[j] * 0.9));
          const q = j * nx + i;
          y[q] = Math.max(y[q], top) + Math.min(y[q], top) * 0.4;
        }
      }
    }
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) y[j * nx + i] += ctx.heightAt(xs[i], zs[j]);
    const pos = new Float32Array(nx * nz * 3);
    const col = new Float32Array(nx * nz * 3);
    const lo = new THREE.Color(SNOW_SHADE);
    const hi = new THREE.Color(SNOW);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const q = j * nx + i;
        pos.set([xs[i], y[q], zs[j]], q * 3);
        tmpC.copy(hi).lerp(lo, hills(xs[i] * 0.08 + 3, zs[j] * 0.08) * 0.8).multiplyScalar(1 - o.shade(xs[i], zs[j]));
        col.set([tmpC.r, tmpC.g, tmpC.b], q * 3);
      }
    const idx = new Uint32Array((nx - 1) * (nz - 1) * 6);
    let k = 0;
    for (let j = 0; j < nz - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        const a = j * nx + i;
        idx.set([a, a + nx, a + 1, a + 1, a + nx, a + nx + 1], k);
        k += 6;
      }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(new THREE.BufferAttribute(idx, 1));
    g.computeVertexNormals();
    grove.paintLight(g);
    this.mesh = new THREE.Mesh(g, grove.ground);
    this.mesh.name = 'drifts';
    this.mesh.userData.noCast = true;
    ctx.add(this.mesh);

    // the coarse land below must not poke through
    const land = ctx.root.getObjectByName('ground') as THREE.Mesh | undefined;
    if (land) {
      const p = land.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const [x, z] = [p.getX(i), p.getZ(i)];
        const inside = Math.min(x - o.x[0], o.x[1] - x, z - o.z[0], o.z[1] - z);
        if (inside > 0) p.setY(i, p.getY(i) - Math.min(3, inside * 0.6));
      }
      p.needsUpdate = true;
    }
  }

  /** The top of the snow. */
  at(x: number, z: number): number {
    const { xs, zs, y } = this;
    const find = (a: number[], v: number) => {
      let lo = 0;
      let hi = a.length - 2;
      while (lo < hi) {
        const m = (lo + hi + 1) >> 1;
        if (a[m] <= v) lo = m;
        else hi = m - 1;
      }
      return lo;
    };
    const i = find(xs, x);
    const j = find(zs, z);
    const u = THREE.MathUtils.clamp((x - xs[i]) / (xs[i + 1] - xs[i]), 0, 1);
    const v = THREE.MathUtils.clamp((z - zs[j]) / (zs[j + 1] - zs[j]), 0, 1);
    const q = j * xs.length + i;
    return (y[q] * (1 - u) + y[q + 1] * u) * (1 - v) + (y[q + xs.length] * (1 - u) + y[q + xs.length + 1] * u) * v;
  }
}
