import * as THREE from 'three';
import type { Paint, V3 } from '../../figures/shapes.ts';
import type { Placement } from '../kit.ts';
import { Build, type Ctx, type Hero, type Mats } from './kit.ts';
import { Forest, Plan, type Level, type Shade } from './skov-forest.ts';
import { stageDrift } from './skov-land.ts';
import { CANDLE, Halos, Shape, SNOW, SNOW_SHADE, Smokes, blankPlan, cushion, hills, lampFlicker, winter, type Halo, type Smoke } from './skov-snow.ts';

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
  /** Within this distance the light shines through things (a candle inside a pile of snowballs). */
  through?: number;
}

/** A heap in the snow: around a trunk, against a wall. */
interface Heap {
  x: number;
  z: number;
  r: number;
  h: number;
  /** Mostly covered by what stands on it. */
  hidden?: boolean;
}

/** How a plant is planted. */
export interface PlantOpts {
  /** Its size. */
  h: number;
  r: number;
  /** The shape of its shadow. */
  shade?: 'spruce' | 'lump' | 'bare';
  /** How much of the light reaches it. */
  dim?: (p: Placement) => number;
  /** How dark it is right under it (landscape only). */
  under?: number;
}

interface Planted {
  /** Which lamp shines on which plant: filled in at the end. */
  lamp: Float32Array;
  at: THREE.Vector3[];
}

const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpC = new THREE.Color();
const UP = new THREE.Vector3(0, 1, 0);

/** All small things share these few materials: every other one would cost draw calls. */
export const stuff = {
  wood: (m: Mats) => m.get('wood', 1, { snow: 0.7 }),
  stone: (m: Mats) => m.get('stone', 1),
  metal: (m: Mats) => m.get('metal', 0.8, { snow: 0.2 }),
  cloth: (m: Mats) => m.get('cloth', 0.3, { snow: 0.2, rimK: 0.35 }),
  matte: (m: Mats) => m.get('matte', 1, { snow: 0 }),
  gloss: (m: Mats) => m.get('gloss', 1, { snow: 0 }),
  glow: (m: Mats) => m.get('glow'),
};

/** One forest: its materials, and the lists of what is in it. */
export class Grove {
  private static all = new WeakMap<Mats, Grove>();
  static of(mats: Mats): Grove {
    let g = this.all.get(mats);
    if (!g) this.all.set(mats, (g = new Grove()));
    return g;
  }

  private plan = blankPlan();
  readonly ground = winter({ lit: 'points', ground: this.plan });
  readonly snow = winter({ lit: 'points' });
  readonly tree = winter({ lit: 'lamp', sway: 0.0009, twoSided: true, far: 0.55 });
  readonly timber = winter({ lit: 'lamp', settles: true });
  readonly lamps: Lamp[] = [];
  readonly halos: Halo[] = [];
  readonly smokes: Smoke[] = [];
  readonly heaps: Heap[] = [];
  /** In a landscape: what throws a long shadow, and what has a dark spot under it. */
  readonly shades: Shade[] = [];
  readonly unders: { x: number; z: number; r: number; k: number }[] = [];
  private forest: Forest | null = null;
  /** Snow that belongs to something that moves: it gets the lanterns' light where it stands. */
  readonly late: THREE.Mesh[] = [];
  private builds: Build[] = [];
  private planted: Planted[] = [];
  private logs: { m: THREE.Matrix4; tint: THREE.Color }[] = [];
  private reach = new Map<number, Lamp[]>();
  private reachOf = 0;
  private ghosts = { spruce: [] as THREE.Matrix4[], lump: [] as THREE.Matrix4[], bare: [] as THREE.Matrix4[] };

  /** The top of the snow, so that things stand on it and not in it. */
  static top = (ctx: Ctx, x: number, z: number): number => ctx.heightAt(x, z) + (ctx.stage ? stageDrift(x, z) : 0);

  /** Start building where a hero stands. */
  part(ctx: Ctx, h: Hero): Part {
    // around a court everything shares one Build; in a landscape every landmark is its own, so it can be left out when nobody looks
    let b = this.builds[0];
    if (!b || !ctx.stage) this.builds.push((b = new Build()));
    const s = h.scale ?? 1;
    const m = new THREE.Matrix4().compose(new THREE.Vector3(h.x, h.y ?? Grove.top(ctx, h.x, h.z), h.z), new THREE.Quaternion().setFromAxisAngle(UP, h.rot ?? 0), new THREE.Vector3(s, s, s));
    const p = new Part(this, b, m, s, ctx.mats);
    return p.at();
  }

  /** For something that is built once and stood in many places: its own Build, around the origin. */
  loose(ctx: Ctx, b: Build): Part {
    return new Part(this, b, new THREE.Matrix4(), 1, ctx.mats).at();
  }

  /** A log: one shape for all of them, stretched from place to place. */
  log(a: THREE.Vector3, b: THREE.Vector3, r: number, tint: THREE.ColorRepresentation): void {
    const d = tmpA.subVectors(b, a);
    const len = d.length();
    tmpQ.setFromUnitVectors(UP, d.divideScalar(len || 1));
    this.logs.push({ m: new THREE.Matrix4().compose(a, tmpQ, tmpB.set(r, len, r)), tint: new THREE.Color(tint) });
  }

  /**
   * Plant the same tree in many places. In a landscape it can be drawn in several
   * ways, the finest first: what's close to a camera gets the best one.
   */
  plant(ctx: Ctx, geo: THREE.BufferGeometry | Level[], places: Placement[], o: PlantOpts): void {
    const levels = Array.isArray(geo) ? geo : [{ geo, to: Infinity }];
    if (!places.length) return levels.forEach((l) => l.geo.dispose());
    const matrix = places.map((p) => {
      tmpQ.setFromAxisAngle(UP, p.rot);
      if (p.tilt) tmpQ.premultiply(new THREE.Quaternion().setFromAxisAngle(tmpA.set(Math.cos(p.rot * 7), 0, Math.sin(p.rot * 7)), p.tilt));
      // (the shadow map never gets as far as the woods outside)
      if (o.shade && Math.max(Math.abs(p.x), Math.abs(p.z)) < ctx.extent + 14) this.ghosts[o.shade].push(new THREE.Matrix4().compose(tmpA.set(p.x, p.y, p.z), tmpQ, tmpB.set(p.scale * o.r, p.scale * o.h, p.scale * o.r)));
      if (!ctx.stage) {
        if (o.shade) this.shades.push({ x: p.x, z: p.z, h: p.scale * o.h, r: p.scale * (o.shade === 'bare' ? 0.35 : o.r * 0.9), as: o.shade === 'lump' ? 'house' : o.shade === 'bare' ? 'pole' : 'spruce' });
        if (o.under) this.unders.push({ x: p.x, z: p.z, r: p.scale * o.r, k: o.under });
      }
      return new THREE.Matrix4().compose(tmpA.set(p.x, p.y, p.z), tmpQ, tmpB.set(p.scale * (p.sx ?? 1), p.scale * (p.sy ?? 1), p.scale * (p.sz ?? 1)));
    });
    const tint = places.map((p) => new THREE.Color().setScalar(ctx.rng.range(0.86, 1) * (o.dim?.(p) ?? 1)));
    const at = places.map((p) => new THREE.Vector3(p.x, p.y + o.h * 0.3 * p.scale, p.z));
    if (!ctx.stage) {
      if (!this.forest) ctx.add((this.forest = new Forest(this.tree)));
      this.planted.push({ lamp: this.forest.stand(levels, matrix, tint, { y: o.h * 0.5, r: Math.hypot(o.h * 0.5, o.r) * 1.08 }).lamp, at });
      return;
    }
    const im = new THREE.InstancedMesh(levels[0].geo, this.tree, places.length);
    matrix.forEach((m, i) => im.setMatrixAt(i, m));
    tint.forEach((c, i) => im.setColorAt(i, c));
    im.computeBoundingSphere();
    im.userData.noCast = true;
    ctx.add(im);
    const lamp = new Float32Array(places.length * 4);
    im.geometry.setAttribute('lamp', new THREE.InstancedBufferAttribute(lamp, 4));
    this.planted.push({ lamp, at });
  }

  /** The lanterns whose light reaches this square of the land: every single point asks, and most lanterns are far away. */
  private around(x: number, z: number): Lamp[] {
    if (this.reachOf !== this.lamps.length) this.reach.clear();
    this.reachOf = this.lamps.length;
    const [i, j] = [Math.floor(x / 8), Math.floor(z / 8)];
    let list = this.reach.get(i * 4096 + j);
    if (!list) this.reach.set(i * 4096 + j, (list = this.lamps.filter((l) => Math.hypot(l.at.x - i * 8 - 4, l.at.z - j * 8 - 4) < 30 * Math.sqrt(l.power) + 5.7)));
    return list;
  }

  /** What the lanterns give at a point that faces `n`. */
  lightAt(p: THREE.Vector3, n: THREE.Vector3, out: THREE.Color): THREE.Color {
    // (setRGB would convert the colour first, for every single point)
    out.r = out.g = out.b = 0;
    for (const l of this.around(p.x, p.z)) {
      const dx = l.at.x - p.x;
      const dy = l.at.y - p.y;
      const dz = l.at.z - p.z;
      const r2 = dx * dx + dy * dy + dz * dz;
      if (r2 > 900 * l.power) continue;
      const r = Math.sqrt(r2) || 1;
      const face = l.through && r < l.through ? 0.9 : 0.22 + 0.78 * Math.max(0, (dx * n.x + dy * n.y + dz * n.z) / r);
      const k = (l.power * face) / (1 + r2 * 0.075) - 0.004;
      if (k <= 0) continue;
      out.r += l.color.r * k;
      out.g += l.color.g * k;
      out.b += l.color.b * k;
    }
    return out;
  }

  /** Paint the lanterns' light on something that stands still (`world` = where it stands, unless its points already are in world coordinates). */
  paintLight(g: THREE.BufferGeometry, world?: THREE.Matrix4): void {
    const p = g.attributes.position as THREE.BufferAttribute;
    const n = g.attributes.normal as THREE.BufferAttribute;
    const lit = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      tmpA.fromBufferAttribute(p, i);
      tmpB.fromBufferAttribute(n, i);
      if (world) {
        tmpA.applyMatrix4(world);
        tmpB.transformDirection(world);
      }
      this.lightAt(tmpA, tmpB, tmpC);
      lit.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
    }
    g.setAttribute('lit', new THREE.BufferAttribute(lit, 3));
  }

  /** For things that are drawn many times: each one gets to know the lamp that gives it most light. */
  private nearestLamp<T extends Float32Array>(at: THREE.Vector3[], lamp: T): T {
    at.forEach((p, i) => {
      let best = 0.012;
      for (const l of this.lamps) {
        const k = l.power / (1 + l.at.distanceToSquared(p) * 0.075);
        if (k < best) continue;
        best = k;
        lamp.set([l.at.x, l.at.y, l.at.z, l.power], i * 4);
      }
    });
    return lamp;
  }

  /** In a landscape the heaps are soft hats that lie on the land (around a court the Field sees to them). */
  private pileUp(ctx: Ctx): void {
    if (!this.heaps.length) return;
    // rings and spokes: the small ones, and those a tree stands on, need fewer
    const fine = this.heaps.map((h) => (h.hidden || h.r < 1.7 ? [4, 10] : [6, 16]) as [number, number]);
    const first: number[] = [];
    let n = 0;
    for (const [R, S] of fine) {
      first.push(n);
      n += R * S + 1;
    }
    const pos = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const idx: number[] = [];
    this.heaps.forEach((h, k) => {
      const [R, S] = fine[k];
      const v0 = first[k];
      pos.set([h.x, ctx.heightAt(h.x, h.z) + h.h, h.z], v0 * 3);
      for (let i = 1; i <= R; i++) {
        const d = i / R;
        for (let j = 0; j < S; j++) {
          const a = (j / S) * Math.PI * 2;
          const w = h.r * d * (1 + 0.16 * Math.sin(a * 2 + k) + 0.1 * Math.sin(a * 3 + k * 2.3));
          const [x, z] = [h.x + Math.cos(a) * w, h.z - Math.sin(a) * w];
          const lump = 1 + 0.3 * Math.sin(x * 1.3 + k) * Math.sin(z * 1.1) * d;
          pos.set([x, ctx.heightAt(x, z) + h.h * lump * (1 - d * d) ** 2 - 0.03 * d ** 6, z], (v0 + 1 + (i - 1) * S + j) * 3);
          const [p, q] = [v0 + 1 + (i - 1) * S + j, v0 + 1 + (i - 1) * S + ((j + 1) % S)];
          if (i === 1) idx.push(v0, p, q);
          else idx.push(p - S, p, q, p - S, q, q - S);
        }
      }
    });
    // the same paint as the land they lie on (see world.ts), and the same slope at the rim: or their outlines would show
    const [lo, hi] = ctx.theme.ground.map((q) => new THREE.Color(q));
    for (let i = 0; i < col.length; i += 3) {
      const [x, y, z] = [pos[i], pos[i + 1], pos[i + 2]];
      tmpC.copy(lo).lerp(hi, THREE.MathUtils.clamp((y + 3) / 9 + Math.sin(x * 0.07) * Math.cos(z * 0.05) * 0.2, 0, 1)).toArray(col, i);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const nor = g.attributes.normal as THREE.BufferAttribute;
    this.heaps.forEach((h, k) => {
      const [R, S] = fine[k];
      const e = h.r * 0.5;
      const land = tmpA.set(ctx.heightAt(h.x - e, h.z) - ctx.heightAt(h.x + e, h.z), 2 * e, ctx.heightAt(h.x, h.z - e) - ctx.heightAt(h.x, h.z + e)).normalize();
      for (let i = 2; i <= R; i++)
        for (let j = 0; j < S; j++) {
          const q = first[k] + 1 + (i - 1) * S + j;
          tmpB.fromBufferAttribute(nor, q).lerp(land, THREE.MathUtils.smoothstep(i / R, 0.3, 0.84)).normalize();
          nor.setXYZ(q, tmpB.x, tmpB.y, tmpB.z);
        }
    });
    const m = new THREE.Mesh(g, this.ground);
    m.name = 'heaps';
    m.userData.noCast = true;
    ctx.add(m);
  }

  /** The last thing in place: merge, light up. */
  finish(ctx: Ctx): void {
    for (const b of this.builds) {
      const g = new THREE.Group();
      for (const m of b.into(g)) {
        if (m.material === this.snow) this.paintLight(m.geometry);
        // nobody misses the shadow of a door handle, or of something printed
        if ((ctx.stage ? ['gloss', 'metal', 'glow', 'print'] : ['gloss', 'metal', 'glow', 'print', 'matte', 'stone']).includes((m.material as THREE.Material).name)) m.userData.noCast = true;
      }
      ctx.add(g);
    }
    for (const m of this.late) {
      m.updateWorldMatrix(true, false);
      this.paintLight(m.geometry, m.matrixWorld);
    }
    if (!ctx.stage) {
      this.pileUp(ctx);
      const plan = new Plan(ctx.extent + 45);
      const moon = moonDir(ctx);
      for (const l of this.lamps) if (l.power > 0.05) plan.lamp(l.at.x, l.at.z, Math.max(0.35, l.at.y - ctx.heightAt(l.at.x, l.at.z)), l.power);
      if (moon) for (const s of this.shades) plan.shade(moon, s);
      for (const u of this.unders) plan.under(u.x, u.z, u.r, u.k);
      // the material owns the picture, so that it's thrown away together with it
      Object.assign(this.ground, { plan: plan.finish(this.plan) });
    }
    if (this.logs.length) {
      const g = logGeo();
      const im = new THREE.InstancedMesh(g, this.timber, this.logs.length);
      const mid = this.logs.map((l, i) => {
        im.setMatrixAt(i, l.m);
        im.setColorAt(i, l.tint);
        return new THREE.Vector3(0, 0.5, 0).applyMatrix4(l.m);
      });
      im.computeBoundingSphere();
      g.setAttribute('lamp', new THREE.InstancedBufferAttribute(this.nearestLamp(mid, new Float32Array(mid.length * 4)), 4));
      ctx.add(im);
    }
    for (const t of this.planted) this.nearestLamp(t.at, t.lamp);
    for (const shape of ['spruce', 'lump', 'bare'] as const) {
      const at = this.ghosts[shape];
      const n = at.length;
      if (!n) continue;
      // the trees themselves are far too fine to be drawn a second time from the moon: simple shapes throw their shadows
      const im = new THREE.InstancedMesh(shape === 'spruce' ? ghostTree() : shape === 'bare' ? ghostBare() : new THREE.IcosahedronGeometry(1, 1).scale(1, 0.55, 1).translate(0, 0.45, 0), new THREE.MeshLambertMaterial({ side: THREE.DoubleSide }), n);
      at.forEach((m, i) => im.setMatrixAt(i, m));
      im.computeBoundingSphere();
      // only the moon sees them: when a camera's picture is drawn there are none
      im.onBeforeShadow = () => void (im.count = n);
      im.onBeforeRender = () => void (im.count = 0);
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

  /** Something that already has its colours (made with Shape). */
  shape(mat: THREE.Material, geo: THREE.BufferGeometry, pos?: V3, rot?: V3, scale?: V3 | number): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    const c = (g.attributes.color as THREE.BufferAttribute).clone();
    let i = 0;
    // Build asks for the colour of one point after the other
    this.b.add(mat, g, (_x, _y, _z, out) => out.fromBufferAttribute(c, i++), pos, rot, scale);
    return this;
  }

  /** How much higher the land is at this point than where the thing stands (0 around a court: there it's flat). */
  lie(ctx: Ctx, x: number, z: number): number {
    if (ctx.stage) return 0;
    const p = this.where(x, 0, z);
    return (ctx.heightAt(p.x, p.z) - p.y) / this.scale;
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
  lamp(at: V3, o: { power?: number; halo?: number; glow?: number; flicker?: number; through?: number } = {}): this {
    const p = this.where(...at);
    if (o.power !== 0) this.grove.lamps.push({ at: p, color: new THREE.Color(CANDLE), power: (o.power ?? 1) * Math.max(0.5, this.scale), through: o.through });
    if (o.halo) this.grove.halos.push({ at: p, color: new THREE.Color('#ff9a44'), size: o.halo * this.scale, power: o.glow ?? 0.5, flicker: o.flicker ?? 0.5 });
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
  const bark = new THREE.Color('#c39a74');
  const wood = new THREE.Color('#ecc58c');
  const ring = new THREE.Color('#c08a50');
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

/** And a tree without leaves: a pole with a few strokes. */
function ghostBare(): THREE.BufferGeometry {
  const s = new Shape();
  const c0 = new THREE.Color('#ffffff');
  const stroke = (a: THREE.Vector3, b: THREE.Vector3, w: number) =>
    s.patch(1, 3, (u, v, p) => {
      const q = v * Math.PI * 2;
      p.copy(a).lerp(b, u).add(tmpA.set(Math.cos(q) * w * (1 - u * 0.8), 0, Math.sin(q) * w * (1 - u * 0.8)));
    }, (_u, _v, c) => c.copy(c0), true);
  stroke(new THREE.Vector3(0, -0.02, 0), new THREE.Vector3(0.05, 1, 0), 0.12);
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const t = 0.3 + i * 0.055;
    const out = 1.25 - t;
    stroke(new THREE.Vector3(0.05 * t, t, 0), new THREE.Vector3(Math.cos(a) * out, t + 0.2, Math.sin(a) * out), 0.05);
  }
  return s.geometry();
}

// ───────────────────────────── the drifts around a court ─────────────────────────────

/** Lines across a stretch: close together where `fine` says so. */
function lines(from: number, to: number, step: (v: number) => number): number[] {
  const out = [from];
  while (out[out.length - 1] < to) out.push(Math.min(to, out[out.length - 1] + step(out[out.length - 1])));
  return out;
}

/** Something big that keeps the moonlight off the snow behind it. */
export interface Caster {
  x: number;
  z: number;
  h: number;
  r: number;
  /** Pointed like a spruce, or thick all the way up like a house. */
  thick?: boolean;
}

const theMoon = (ctx: Ctx) => ctx.root.children.find((o) => (o as THREE.DirectionalLight).isDirectionalLight) as THREE.DirectionalLight | undefined;

/** Which way the moon is. */
function moonDir(ctx: Ctx): THREE.Vector3 | null {
  const m = theMoon(ctx);
  return m ? m.position.clone().sub(m.target.position).normalize() : null;
}

/**
 * The shadow map only covers the middle of the set. Further out the shadows are
 * painted on the snow, so that a cottage in the background doesn't float.
 * Returns how dark it is at a point (0–1); 0 where the real shadows are.
 */
export function moonShade(ctx: Ctx, list: Caster[]): (x: number, y: number, z: number) => number {
  const moon = theMoon(ctx);
  const d = moonDir(ctx);
  if (!moon || !d) return () => 0;
  const range = moon.shadow.camera.right;
  const flat = Math.hypot(d.x, d.z);
  const [dx, dz, rise] = [d.x / flat, d.z / flat, d.y / flat];
  const from = list.map((c) => ({ ...c, y: ctx.heightAt(c.x, c.z) }));
  return (x, y, z) => {
    // how far from the middle of the shadow map, measured the way the light sees it
    const out = Math.max(Math.abs(x * dz - z * dx), Math.abs((x * dx + z * dz) * d.y - y * flat)) - range;
    if (out < -0.4) return 0;
    let dark = 0;
    for (const c of from) {
      const s = (c.x - x) * dx + (c.z - z) * dz;
      if (s < -c.r || s > 60) continue;
      const q = Math.abs((c.x - x) * dz - (c.z - z) * dx);
      if (q > c.r + 1) continue;
      const up = (y - c.y + Math.max(0, s) * rise) / c.h;
      if (up >= 1) continue;
      const r = c.r * (c.thick ? Math.sqrt(1 - Math.max(0, up) ** 3) : 1 - Math.max(0, up));
      const soft = 0.35 + s * 0.05;
      dark = Math.max(dark, 1 - THREE.MathUtils.smoothstep(q, r - soft, r + soft * 0.6));
    }
    return dark * THREE.MathUtils.smoothstep(out, -0.4, 0.2);
  };
}

export interface FieldOpts {
  x: [number, number];
  z: [number, number];
  step(x: number, z: number): [number, number];
  /** What the wind and the shovels have left on top of the land (≥ 0). */
  drift(x: number, z: number): number;
  /** How dark it is (0–1) where the real shadows don't reach. */
  shade(x: number, y: number, z: number): number;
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
    const dark = new Float32Array(nx * nz);
    const lo = new THREE.Color(SNOW_SHADE);
    const hi = new THREE.Color(SNOW);
    for (let j = 0; j < nz; j++)
      for (let i = 0; i < nx; i++) {
        const q = j * nx + i;
        pos.set([xs[i], y[q], zs[j]], q * 3);
        dark[q] = 0.62 * o.shade(xs[i], y[q], zs[j]);
        tmpC.copy(hi).lerp(lo, hills(xs[i] * 0.08 + 3, zs[j] * 0.08) * 0.8).multiplyScalar(1 - dark[q]);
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
    // the moon is gone from there, but the lanterns are not
    const lit = g.attributes.lit as THREE.BufferAttribute;
    for (let q = 0; q < dark.length; q++) if (dark[q] > 0) lit.setXYZ(q, lit.getX(q) / (1 - dark[q]), lit.getY(q) / (1 - dark[q]), lit.getZ(q) / (1 - dark[q]));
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
