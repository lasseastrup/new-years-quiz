import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { ball, cone, cyl, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, stripes, type Build, type Mats } from '../worlds/kit.ts';
import type { World } from '../worlds/world.ts';
import { edgeOf, type DeckPlan, type FieldPlan } from './hunt-plans.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: the field as the game knows it: how high the ground is, what's
//  in the way, where a treasure can be buried – and what the two teams have
//  built on it: bridges, a fence with pennants, and a camp for each.
//  (Where everything is stands in hunt-plans.ts.)
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp } = THREE.MathUtils;

// ───────────────────────────── the field in the game ─────────────────────────────

export interface Block {
  x: number;
  z: number;
  r: number;
  /** From and to which height it is in the way. (y0 well above the ground: there's a way underneath.) */
  y0: number;
  y1: number;
  /** A box and not a post: half its sides, and which way it's turned (then `r` = as far as its corners). */
  box?: { hx: number; hz: number; c: number; s: number };
  /** How far from it a camera must stay, when that's more than people must: the boards of a signpost. */
  lens?: number;
}

/** What one climbs without jumping: a book, a door-step. */
export const STEP_UP = 0.62;
/** Higher than this nobody can jump: a chest that lands up there slides off again. */
const HIGH = 2.7;

/** A camera keeps this far away from everything. */
const LENS = 0.55;
/** Side of a square in the map of heights, and how far it goes. */
const STEP = 0.5;
const REACH = 64;
const N = (REACH * 2) / STEP + 1;
/** Side of a square in the map of what's in the way. */
const CELL = 5;

const v0 = new THREE.Vector3();
/** Filled in by `away`: how far a point is outside something (inside: negative), and which way out is. */
const way = { d: 0, x: 0, z: 0 };
function away(b: Block, x: number, z: number): typeof way {
  const dx = x - b.x;
  const dz = z - b.z;
  if (!b.box) {
    const d = Math.hypot(dx, dz);
    way.d = d - b.r;
    way.x = d > 1e-4 ? dx / d : 1;
    way.z = d > 1e-4 ? dz / d : 0;
    return way;
  }
  const { hx, hz, c, s } = b.box;
  const lx = dx * c - dz * s;
  const lz = dx * s + dz * c;
  const qx = Math.abs(lx) - hx;
  const qz = Math.abs(lz) - hz;
  let nx = 0;
  let nz = 0;
  if (qx > 0 && qz > 0) {
    way.d = Math.hypot(qx, qz);
    nx = (Math.sign(lx) * qx) / way.d;
    nz = (Math.sign(lz) * qz) / way.d;
  } else if (qx > qz) {
    way.d = qx;
    nx = lx < 0 ? -1 : 1;
  } else {
    way.d = qz;
    nz = lz < 0 ? -1 : 1;
  }
  way.x = nx * c + nz * s;
  way.z = -nx * s + nz * c;
  return way;
}

export class HuntField {
  readonly blocks: Block[] = [];
  readonly decks: (DeckPlan & { y0: number; y1: number; c: number; s: number })[];
  private readonly heights = new Float32Array(N * N);
  private readonly cells = new Map<number, Block[]>();
  /** Are there any boxes at all? (Only indoors.) */
  private boxes = false;
  /** Where a treasure can be: level ground with room around it. */
  readonly spots: { x: number; z: number }[] = [];
  /** Solid things that move (the train). */
  readonly movers: Block[] = [];
  /** What one can walk under besides the boxes: a table cloth, the bottom of a sofa. */
  readonly shades: Block[] = [];

  constructor(
    readonly plan: FieldPlan,
    private readonly land: World,
  ) {
    for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) this.heights[q] = land.heightAt(i * STEP - REACH, j * STEP - REACH);
    // (indoors there is an exact list of the furniture, see hunt-room.ts)
    if (plan.world !== 'stue') for (const s of land.solids) {
      const y = this.ground(s.x, s.z);
      // (a signpost, in every world: the boards reach further than the post)
      const sign = s.h === 4 && s.r > 0.5;
      this.block({ x: s.x, z: s.z, r: s.r, y0: y - 2, y1: y + s.h + (sign ? 1 : 0), lens: sign ? 2.5 : undefined });
    }
    this.decks = plan.decks.map((d) => {
      const [c, s] = [Math.cos(d.rot), Math.sin(d.rot)];
      return { ...d, c, s, y0: this.ground(d.x - s * d.half, d.z - c * d.half), y1: this.ground(d.x + s * d.half, d.z + c * d.half) };
    });
  }

  /** Something flat that lies on the ground, and that one walks on (a rug): `f` = how high it is there. */
  raise(f: (x: number, z: number) => number): void {
    for (let j = 0, q = 0; j < N; j++) for (let i = 0; i < N; i++, q++) this.heights[q] = Math.max(this.heights[q], f(i * STEP - REACH, j * STEP - REACH));
  }

  /** A solid box (a book, a table top): `rot` like a hero's. */
  crate(x: number, z: number, hx: number, hz: number, rot: number, y0: number, y1: number): void {
    this.block({ x, z, r: Math.hypot(hx, hz), y0, y1, box: { hx, hz, c: Math.cos(rot), s: Math.sin(rot) } });
  }

  /** Something to walk under, `y` high. Nobody bumps into it, but cameras stay below it. */
  shade(x: number, z: number, hx: number, hz: number, rot: number, y: number): void {
    this.shades.push({ x, z, r: Math.hypot(hx, hz), y0: y, y1: y, box: { hx, hz, c: Math.cos(rot), s: Math.sin(rot) } });
  }

  /** Something in the way (a tent, a pole …). */
  block(b: Block): void {
    this.blocks.push(b);
    if (b.box) this.boxes = true;
    const R = Math.max(b.r, b.lens ?? 0) + 1.5;
    for (let i = Math.floor((b.x - R) / CELL); i <= Math.floor((b.x + R) / CELL); i++)
      for (let j = Math.floor((b.z - R) / CELL); j <= Math.floor((b.z + R) / CELL); j++) {
        const k = i * 1000 + j;
        const list = this.cells.get(k);
        if (list) list.push(b);
        else this.cells.set(k, [b]);
      }
  }

  /** Everything near a point. */
  private at(x: number, z: number): readonly Block[] {
    return this.cells.get(Math.floor(x / CELL) * 1000 + Math.floor(z / CELL)) ?? NONE;
  }

  // ── heights ──

  /** The land itself. */
  ground(x: number, z: number): number {
    const u = (x + REACH) / STEP;
    const w = (z + REACH) / STEP;
    const i = Math.floor(u);
    const j = Math.floor(w);
    if (i < 0 || j < 0 || i >= N - 1 || j >= N - 1) return this.land.heightAt(x, z);
    const a = u - i;
    const b = w - j;
    const q = j * N + i;
    const H = this.heights;
    return (H[q] * (1 - a) + H[q + 1] * a) * (1 - b) + (H[q + N] * (1 - a) + H[q + N + 1] * a) * b;
  }

  /** What somebody at the height `y` stands on or would land on: the land, a bridge that isn't above their head, a book. (No `y`: seen from above, but not from above the furniture.) */
  floor(x: number, z: number, y = 1e6): number {
    const g = this.ground(x, z);
    let f = g;
    for (const d of this.decks) {
      const top = this.deckAt(d, x, z);
      if (top !== null && y > top - 1.2 && top > f) f = top;
    }
    if (this.boxes) {
      const from = y === 1e6 ? g + HIGH : y;
      for (const b of this.at(x, z)) if (b.box && b.y1 > f && from > b.y1 - STEP_UP && away(b, x, z).d < 0.12) f = b.y1;
    }
    return f;
  }

  private deckAt(d: HuntField['decks'][number], x: number, z: number): number | null {
    const dx = x - d.x;
    const dz = z - d.z;
    const along = dx * d.s + dz * d.c;
    const across = dx * d.c - dz * d.s;
    if (Math.abs(along) > d.half + 0.35 || Math.abs(across) > d.wide + 0.3) return null;
    return deckY(d, along);
  }

  /** The underside of what somebody whose feet are at `y` can walk under here (a bridge): a camera that follows them stays below it. */
  roof(x: number, z: number, y: number): number {
    let r = Infinity;
    for (const d of this.decks) {
      const top = this.deckAt(d, x, z);
      if (top !== null && top - y > 2.3) r = Math.min(r, top - 0.55);
    }
    if (this.boxes) for (const b of this.at(x, z)) if (b.box && b.y0 - y > 2.3 && b.y0 < r && away(b, x, z).d < 0.6) r = b.y0;
    for (const b of this.shades) if (b.y0 - y > 2.3 && b.y0 < r && away(b, x, z).d < 0.6) r = b.y0;
    return r;
  }

  /** The underside of what's right above this height, for heads and chests on their way up. */
  over(x: number, z: number, y: number): number {
    let r = Infinity;
    for (const d of this.decks) {
      const top = this.deckAt(d, x, z);
      if (top !== null && top - 0.55 > y) r = Math.min(r, top - 0.55);
    }
    if (this.boxes) for (const b of this.at(x, z)) if (b.box && b.y0 > y && b.y0 < r && away(b, x, z).d < 0.1) r = b.y0;
    return r;
  }

  /** Which way the ground faces. */
  normal(x: number, z: number, out = new THREE.Vector3(), w = 0.8): THREE.Vector3 {
    return out.set(this.ground(x - w, z) - this.ground(x + w, z), 2 * w, this.ground(x, z - w) - this.ground(x, z + w)).normalize();
  }

  // ── the edge and what stands in the way ──

  /** How far outside the field (inside: negative). */
  edge(x: number, z: number): number {
    const { hx, hz, corner } = this.plan;
    return edgeOf(x, z, hx, hz, corner);
  }

  /** Nobody and nothing leaves the field. Returns true if it had to be moved. */
  keepIn(p: THREE.Vector3, r: number): boolean {
    if (!(Math.abs(p.x) < 400 && Math.abs(p.z) < 400)) {
      p.set(0, 5, 0);
      return true;
    }
    let moved = false;
    for (let i = 0; i < 3; i++) {
      const d = this.edge(p.x, p.z) + r;
      if (d <= 0) break;
      const e = 0.05;
      v0.set(this.edge(p.x + e, p.z) - this.edge(p.x - e, p.z), 0, this.edge(p.x, p.z + e) - this.edge(p.x, p.z - e));
      if (v0.lengthSq() < 1e-9) v0.set(p.x, 0, p.z);
      v0.normalize();
      p.x -= v0.x * d;
      p.z -= v0.z * d;
      moved = true;
    }
    return moved;
  }

  /** Slide out of what's in the way. `vel` loses the part that runs into it. Returns what was hit. */
  pushOut(p: THREE.Vector3, r: number, vel?: THREE.Vector3, tall = 3.2): Block | null {
    let hit: Block | null = null;
    const list = this.at(p.x, p.z);
    for (let i = 0; i < list.length + this.movers.length; i++) {
      const b = list[i] ?? this.movers[i - list.length];
      if (p.y > b.y1 - (b.box ? STEP_UP : 0.3) || p.y + tall < b.y0) continue;
      // (a table that's high enough to walk under is a ceiling and not a wall, see `over`)
      if (b.y0 > p.y + 0.8 && b.y0 - this.ground(p.x, p.z) >= tall) continue;
      const w = away(b, p.x, p.z);
      if (w.d >= r) continue;
      const nx = w.x;
      const nz = w.z;
      p.x += nx * (r - w.d);
      p.z += nz * (r - w.d);
      if (vel) {
        const k = vel.x * nx + vel.z * nz;
        if (k < 0) {
          vel.x -= nx * k;
          vel.z -= nz * k;
        }
      }
      hit = b;
    }
    return hit;
  }

  /** The top of something solid right under this point that nothing can stay on: a rock, or a shelf nobody can reach. */
  lid(x: number, y: number, z: number): Block | null {
    let best: Block | null = null;
    for (const b of this.at(x, z)) {
      if (y < b.y1 - 0.6 || (best && b.y1 < best.y1) || away(b, x, z).d > 0) continue;
      if (b.box && b.y1 - this.ground(x, z) < HIGH) continue;
      best = b;
    }
    return best;
  }

  /** Is this point inside something solid (or closer to it than r)? */
  solidAt(x: number, y: number, z: number, r: number): boolean {
    for (const b of this.at(x, z)) if (y < b.y1 + r * 0.5 && y > b.y0 - r && away(b, x, z).d < r) return true;
    return false;
  }

  /** Would a camera see nothing but planks and stone from here? (Thin poles don't matter to it. Signposts do, but only where it stands itself: `here`.) */
  blind(x: number, y: number, z: number, here: boolean): boolean {
    for (const b of this.at(x, z)) {
      const r = !b.lens ? b.r : here ? b.lens : 0;
      if (r >= LENS && y < b.y1 + LENS * 0.5 && y > b.y0 - LENS && away(b, x, z).d < r - b.r + LENS) return true;
    }
    for (const d of this.decks) {
      const [dx, dz] = [x - d.x, z - d.z];
      const along = dx * d.s + dz * d.c;
      if (Math.abs(along) > d.half + 0.8 || Math.abs(dx * d.c - dz * d.s) > d.wide + 1) continue;
      const top = deckY(d, along);
      if (y < top + 0.8 && y > top - 0.95) return true;
    }
    return false;
  }

  /** Is there a table cloth (or the like) between these two heights? */
  sheet(x: number, z: number, y0: number, y1: number): boolean {
    for (const b of this.shades) if ((y0 - b.y0) * (y1 - b.y0) <= 0 && away(b, x, z).d < 0.3) return true;
    return false;
  }

  /** The nearest thing in the way within `reach` of the line ahead (for whoever has to steer around it). */
  ahead(x: number, z: number, y: number, dx: number, dz: number, reach: number, r: number): Block | null {
    let best: Block | null = null;
    let far = reach;
    for (let t = 1; t <= reach; t += 1.6) {
      for (const b of this.at(x + dx * t, z + dz * t)) {
        if (y > b.y1 - (b.box ? STEP_UP : 0.3) || y + 3 < b.y0 || b === best) continue;
        if (b.box) {
          if (t < far && away(b, x + dx * t, z + dz * t).d < r) {
            far = t;
            best = b;
          }
          continue;
        }
        const ox = b.x - x;
        const oz = b.z - z;
        const along = ox * dx + oz * dz;
        if (along < 0 || along - b.r > far) continue;
        if (Math.abs(ox * dz - oz * dx) < b.r + r) {
          far = along - b.r;
          best = b;
        }
      }
    }
    return best;
  }

  // ── places for treasures ──

  /** Look for them once, when everything stands where it should. */
  survey(): void {
    this.spots.length = 0;
    const { hx, hz, camps } = this.plan;
    for (let x = -hx + 4; x <= hx - 4; x += 1.7)
      for (let z = -hz + 4; z <= hz - 4; z += 1.7) {
        if (this.edge(x, z) > -3.6) continue;
        if (Object.values(camps).some(([cx, cz]) => Math.hypot(x - cx, z - cz) < 13)) continue;
        if (this.solidAt(x, this.ground(x, z) + 1, z, 2.5)) continue;
        // (whoever digs next to a signpost only sees the signpost)
        if (this.blocks.some((b) => b.lens && Math.hypot(x - b.x, z - b.z) < 7)) continue;
        // not on or right under a bridge
        if (this.decks.some((d) => Math.abs((x - d.x) * d.s + (z - d.z) * d.c) < d.half + 2.6 && Math.abs((x - d.x) * d.c - (z - d.z) * d.s) < d.wide + 2.6)) continue;
        const y = this.ground(x, z);
        let steep = 0;
        for (let i = 0; i < 8; i++) steep = Math.max(steep, Math.abs(this.ground(x + Math.cos(i * 0.785) * 1.9, z + Math.sin(i * 0.785) * 1.9) - y));
        if (steep > 0.85) continue;
        this.spots.push({ x, z });
      }
  }
}

const NONE: readonly Block[] = [];

/** The top of a bridge, `along` units from its middle. */
function deckY(d: { y0: number; y1: number; half: number; arch: number }, along: number): number {
  const t = clamp(along / d.half, -1, 1);
  return lerp(d.y0, d.y1, (t + 1) / 2) + d.arch * (1 - t * t) + 0.16;
}

// ───────────────────────────── the ground close by ─────────────────────────────

/**
 * Most worlds draw their ground in squares of two units: fine for hills, but a
 * ditch would look folded out of paper, and feet would sink in. Inside the
 * field every square is cut into `cut` × `cut` (its edge follows the big
 * squares, so there's no gap).
 */
export function refine(ground: THREE.Mesh, land: World, hx: number, hz: number, cut = 3): void {
  const old = ground.geometry;
  const p = old.attributes.position as THREE.BufferAttribute;
  const n = Math.round(Math.sqrt(p.count));
  if (n * n !== p.count || !old.index) return;
  const xs = Array.from({ length: n }, (_, i) => p.getX(i));
  const zs = Array.from({ length: n }, (_, j) => p.getZ(j * n));
  const from = (a: number[], v: number) => Math.max(0, a.findIndex((q) => q > -v) - 1);
  const to = (a: number[], v: number) => a.findIndex((q) => q >= v);
  const [i0, i1, j0, j1] = [from(xs, hx), to(xs, hx), from(zs, hz), to(zs, hz)];
  if (i1 <= i0 || j1 <= j0) return;
  // the big squares in there go
  const keep: number[] = [];
  const ix = old.index;
  for (let q = 0; q < ix.count; q += 6) {
    const k = q / 6;
    const [i, j] = [k % (n - 1), Math.floor(k / (n - 1))];
    if (i >= i0 && i < i1 && j >= j0 && j < j1) continue;
    for (let e = 0; e < 6; e++) keep.push(ix.getX(q + e));
  }
  old.setIndex(keep);
  // and small ones come instead
  const [w, h] = [(i1 - i0) * cut, (j1 - j0) * cut];
  const pos = new Float32Array((w + 1) * (h + 1) * 3);
  const nor = new Float32Array(pos.length);
  const col = new Float32Array(pos.length);
  const at = (a: number[], first: number, k: number) => {
    const c = Math.min(Math.floor(k / cut), a.length - 2 - first);
    const t = k / cut - c;
    return { v: lerp(a[first + c], a[first + c + 1], t), c: first + c, t };
  };
  const [lo, hi] = land.theme.ground.map((c) => new THREE.Color(c));
  const c = new THREE.Color();
  const up = new THREE.Vector3();
  for (let j = 0, q = 0; j <= h; j++) {
    const Z = at(zs, j0, j);
    for (let i = 0; i <= w; i++, q++) {
      const X = at(xs, i0, i);
      const rim = i === 0 || i === w || j === 0 || j === h;
      const y = rim
        ? lerp(lerp(p.getY(Z.c * n + X.c), p.getY(Z.c * n + X.c + 1), X.t), lerp(p.getY((Z.c + 1) * n + X.c), p.getY((Z.c + 1) * n + X.c + 1), X.t), Z.t)
        : land.heightAt(X.v, Z.v);
      pos.set([X.v, y, Z.v], q * 3);
      const e = 0.5;
      up.set(land.heightAt(X.v - e, Z.v) - land.heightAt(X.v + e, Z.v), 2 * e, land.heightAt(X.v, Z.v - e) - land.heightAt(X.v, Z.v + e)).normalize();
      nor.set([up.x, up.y, up.z], q * 3);
      // (the same paint as in world.ts)
      c.copy(lo).lerp(hi, clamp((y + 3) / 9 + Math.sin(X.v * 0.07) * Math.cos(Z.v * 0.05) * 0.2, 0, 1));
      col.set([c.r, c.g, c.b], q * 3);
    }
  }
  const idx: number[] = [];
  for (let j = 0; j < h; j++)
    for (let i = 0; i < w; i++) {
      const a = j * (w + 1) + i;
      idx.push(a, a + w + 1, a + 1, a + 1, a + w + 1, a + w + 2);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(g, ground.material);
  m.name = 'ground';
  m.receiveShadow = ground.receiveShadow;
  m.userData.noCast = true;
  ground.parent?.add(m);
}

// ───────────────────────────── bridges and the fence ─────────────────────────────

/** Build the bridges into one heap of geometry: two curved beams, planks with gaps, and a lamp at each corner. */
export function buildDecks(b: Build, mats: Mats, field: HuntField, lamps: THREE.Vector3[]): void {
  const { style } = field.plan;
  const wood = mats.get('wood', 0.8);
  const gloss = mats.get('gloss');
  const glow = mats.get('glow');
  const planks = [style.wood, tint(style.wood, 0.88), tint(style.wood, 1.1), tint(style.wood, 0.95)];
  field.decks.forEach((d, n) => {
    const at = (across: number, y: number, along: number): V3 => [d.x + across * d.c + along * d.s, y, d.z - across * d.s + along * d.c];
    const count = Math.round((d.half * 2) / 0.72);
    for (let i = 0; i < count; i++) {
      const a = ((i + 0.5) / count) * 2 - 1;
      const along = a * d.half;
      const y = deckY(d, along);
      const slope = Math.atan2(deckY(d, along + 0.2) - deckY(d, along - 0.2), 0.4);
      const wob = Math.sin(i * 12.9 + n * 7) * 0.5;
      b.base.makeRotationY(d.rot).setPosition(...at(wob * 0.12, y - 0.1, along));
      b.add(wood, box(d.wide * 2 + 0.3, 0.2, 0.62, 0.06, 2), planks[(i * 7 + n) % 4], [0, 0, 0], [-slope, wob * 0.05, wob * 0.02]);
      for (const s of [-1, 1]) b.add(mats.get('gold'), cyl(0.05, 0.05, 0.04, 8), '#c9a35a', [s * (d.wide - 0.25), 0.115, 0], [-slope, 0, 0]);
      b.base.identity();
    }
    for (const s of [-1, 1]) {
      const pts: V3[] = [];
      for (let i = 0; i <= 8; i++) {
        const along = ((i / 8) * 2 - 1) * (d.half + 0.3);
        pts.push(at(s * (d.wide - 0.35), deckY(d, along) - 0.42, along));
      }
      b.add(wood, taper(pts, [0.24, 0.24], 7, 20), tint(style.wood, 0.7));
      for (const e of [-1, 1]) {
        const along = e * (d.half + 0.15);
        const p = at(s * (d.wide + 0.25), deckY(d, along), along);
        b.add(gloss, turned([[0.3, -1.4], [0.26, 0], [0.2, 0.2], [0.15, 1.5], [0.24, 1.6], [0, 1.72]], 14), stripes(style.pole, 0.42), p);
        const q: V3 = [p[0], p[1] + 1.95, p[2]];
        b.add(glow, ball(0.27, 14, 10), (_x, _y, _z, c) => c.set(style.lamp).multiplyScalar(1.5), q);
        b.add(gloss, turned([[0.3, 0], [0.2, 0.14], [0.06, 0.22], [0, 0.3]], 14), style.pole[1], [p[0], p[1] + 2.12, p[2]]);
        lamps.push(new THREE.Vector3(...q));
        field.block({ x: p[0], z: p[2], r: 0.3, y0: p[1] - 0.5, y1: p[1] + 2.4 });
      }
    }
  });
}

/** Poles along the edge with pennants on a cord between them. */
export function buildFence(b: Build, mats: Mats, field: HuntField, lamps: THREE.Vector3[]): void {
  const { hx, hz, corner, style } = field.plan;
  if (!field.plan.fence) return;
  const gloss = mats.get('gloss');
  const cloth = mats.get('cloth', 0.6);
  const glow = mats.get('glow');
  // walk once around the field in even steps
  const at = (k: number): [number, number] => {
    const [w, h, q] = [2 * (hx - corner), 2 * (hz - corner), (Math.PI / 2) * corner];
    const L = 2 * w + 2 * h + 4 * q;
    let s = (((k % 1) + 1) % 1) * L;
    const legs: [number, (t: number) => [number, number]][] = [
      [w, (t) => [-w / 2 + t, -hz]],
      [q, (t) => [w / 2 + Math.sin(t / corner) * corner, -h / 2 - Math.cos(t / corner) * corner]],
      [h, (t) => [hx, -h / 2 + t]],
      [q, (t) => [w / 2 + Math.cos(t / corner) * corner, h / 2 + Math.sin(t / corner) * corner]],
      [w, (t) => [w / 2 - t, hz]],
      [q, (t) => [-w / 2 - Math.sin(t / corner) * corner, h / 2 + Math.cos(t / corner) * corner]],
      [h, (t) => [-hx, h / 2 - t]],
      [q, (t) => [-w / 2 - Math.cos(t / corner) * corner, -h / 2 - Math.sin(t / corner) * corner]],
    ];
    for (const [l, f] of legs) {
      if (s <= l) return f(s);
      s -= l;
    }
    return legs[0][1](0);
  };
  const n = 34;
  const tops: THREE.Vector3[] = [];
  for (let i = 0; i < n; i++) {
    const [x, z] = at(i / n);
    const y = field.ground(x, z);
    const h = 2.5;
    b.add(gloss, turned([[0.2, -0.6], [0.17, 0.05], [0.11, 0.2], [0.09, h], [0, h + 0.02]], 10), stripes(style.pole, 0.5), [x, y, z]);
    b.add(glow, ball(0.2, 12, 9), (_x, _y, _z, c) => c.set(style.lamp).multiplyScalar(1.35), [x, y + h + 0.16, z]);
    tops.push(new THREE.Vector3(x, y + h - 0.12, z));
    if (i % 2 === 0) lamps.push(new THREE.Vector3(x, y + h + 0.16, z));
  }
  const p = new THREE.Vector3();
  const q = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    const [a, c] = [tops[i], tops[(i + 1) % n]];
    const L = a.distanceTo(c);
    const sag = (t: number, out: THREE.Vector3) => out.lerpVectors(a, c, t).setY(lerp(a.y, c.y, t) - Math.sin(t * Math.PI) * 0.55);
    const pts: V3[] = [];
    for (let k = 0; k <= 6; k++) pts.push(sag(k / 6, p).toArray());
    b.add(gloss, taper(pts, [0.028, 0.028], 4, 8), '#f2efe6');
    const m = Math.round(L / 0.82);
    const yaw = Math.atan2(-(c.z - a.z), c.x - a.x);
    for (let k = 1; k < m; k++) {
      sag(k / m, q);
      b.add(cloth, pennant(), style.pennants[(i * 3 + k) % style.pennants.length], [q.x, q.y - 0.02, q.z], [Math.sin(i * 5 + k * 3) * 0.25, yaw, Math.sin(i + k * 7) * 0.08]);
    }
  }
}

/** A little three-cornered flag, seen from both sides. */
function pennant(): THREE.BufferGeometry {
  const g = new THREE.BufferGeometry();
  const w = 0.28;
  const h = 0.62;
  const p = [-w, 0, 0.012, 0, -h, 0.012, w, 0, 0.012, w, 0, -0.012, 0, -h, -0.012, -w, 0, -0.012];
  g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 0, 0, 1, 0, 0, -1, 0, 0, -1, 0, 0, -1], 3));
  return g;
}

export function tint(hex: string, k: number): string {
  return `#${new THREE.Color(hex).multiplyScalar(k).getHexString()}`;
}

// ───────────────────────────── the camps ─────────────────────────────

/** Radius of the carpet: a treasure that comes down on it is home. */
export const HOME_R = 4.3;

/**
 * One camp (z points at the middle of the field): a striped tent with light
 * inside, a round carpet, chests of odds and ends, a lantern line. The flag,
 * the name and the pile of gold move, so they aren't in here.
 */
export function buildCamp(b: Build, mats: Mats, team: TeamId, lamps: THREE.Vector3[], put: (x: number, z: number, r: number, h: number) => void, world: (p: V3) => THREE.Vector3): void {
  const color = CONFIG.teams[team].color;
  const cream = '#fff3dc';
  const dark = tint(color, 0.62);
  const cloth = mats.get('cloth', 1.2);
  const wood = mats.get('wood', 0.8);
  const gloss = mats.get('gloss');
  const gold = mats.get('gold');
  const glow = mats.get('glow');

  // ── the carpet: rings of colour, a star, tassels ──
  const [team3, cream3, dark3, gold3] = [color, '#f6e7c8', dark, '#ffcf5a'].map((c) => new THREE.Color(c));
  const rug = new THREE.CylinderGeometry(HOME_R, HOME_R + 0.05, 0.12, 72, 1);
  const top = new THREE.RingGeometry(0.001, HOME_R - 0.02, 96, 40).rotateX(-Math.PI / 2);
  b.add(cloth, rug, dark, [0, 0.04, 0]);
  b.add(cloth, top, (x, _y, z, c) => {
    const r = Math.hypot(x, z);
    const a = Math.atan2(x, z);
    // a star with eight points in the middle
    const s = Math.cos(((((a / (Math.PI / 4)) % 1) + 1.5) % 1) * (Math.PI / 4) - Math.PI / 8);
    if (r > 3.98) c.copy(dark3);
    else if (r > 3.72) c.copy(gold3);
    else if (r > 3.05) c.copy(Math.floor((a / (Math.PI * 2) + 1) * 24) % 2 ? cream3 : team3);
    else if (r > 2.86) c.copy(gold3);
    else if (r * s < 1.05 || r < 1.05) c.copy(r < 0.55 ? dark3 : cream3);
    else c.copy(team3);
  }, [0, 0.106, 0]);
  for (let i = 0; i < 56; i++) {
    const a = (i / 56) * Math.PI * 2;
    b.add(cloth, box(0.09, 0.05, 0.42, 0.02, 1), i % 2 ? cream : '#ffcf5a', [Math.sin(a) * (HOME_R + 0.2), 0.045, Math.cos(a) * (HOME_R + 0.2)], [0, a, 0]);
  }

  // ── the tent, behind the carpet: six panels hanging between six poles ──
  const TZ = -6.5;
  const R = 3.3;
  const H = 5.3;
  const P = 10;
  const skin = (a: number, t: number, out = 0): V3 => {
    // straight walls, then a roof that swings up to the point
    const u = (a / (Math.PI * 2)) * P + 0.5;
    const hang = Math.sin((u - Math.floor(u)) * Math.PI);
    let r: number;
    let y: number;
    if (t > 0.5) {
      const k = (t - 0.5) * 2;
      r = R * (1 + 0.05 * k - 0.05 * hang);
      y = 2.35 * (1 - k);
    } else {
      const k = t * 2;
      r = R * (0.03 + 0.97 * Math.pow(k, 1.45)) * (1 - 0.05 * hang * k);
      y = lerp(H, 2.35, k) - 0.16 * hang * k;
    }
    return [Math.sin(a) * (r + out), y + out * 0.4, TZ + Math.cos(a) * (r + out)];
  };
  const patch = (a0: number, a1: number, t0: number, t1: number, nu: number, nv: number, out: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(1, 1, nu, nv);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...skin(a0 + (a1 - a0) * (p.getX(i) + 0.5), t0 + (t1 - t0) * (0.5 - p.getY(i)), out));
    g.computeVertexNormals();
    return g;
  };
  const w = (Math.PI * 2) / P;
  for (let i = 0; i < P; i++) {
    const [a0, a1] = [(i - 0.5) * w, (i + 0.5) * w];
    const col = i % 2 ? cream : color;
    b.add(cloth, patch(a0, a1, 0, 0.5, 6, 9, 0), col);
    if (i !== 0) b.add(cloth, patch(a0, a1, 0.5, 1, 6, 4, 0), col);
    // the scalloped edge under the roof
    for (let k = 0; k < 3; k++) {
      const a = a0 + ((k + 0.5) / 3) * w;
      const p = skin(a, 0.5, 0.07);
      b.add(cloth, new THREE.CircleGeometry(0.36, 14, Math.PI, Math.PI).applyMatrix4(new THREE.Matrix4().makeRotationY(a)), i % 2 ? color : cream, [p[0], p[1] + 0.05, p[2]]);
      b.add(cloth, new THREE.CircleGeometry(0.36, 14, Math.PI, Math.PI).applyMatrix4(new THREE.Matrix4().makeRotationY(a + Math.PI)), i % 2 ? color : cream, [p[0], p[1] + 0.05, p[2]]);
    }
    const s = skin(a1, 1);
    b.add(wood, cyl(0.09, 0.08, 2.5, 8), '#b07a44', [s[0], 1.2, s[2]]);
  }
  // inside it's warm: a glowing back wall, a lamp, a crate that is waiting for gold
  b.add(glow, new THREE.CylinderGeometry(R * 0.94, R * 0.94, 2.4, 30, 1, true, Math.PI * 0.62, Math.PI * 0.76).scale(-1, 1, 1), (x, y, _z, c) => c.set('#ff9a3c').multiplyScalar(0.34 + 0.5 * Math.exp(-(x * x * 0.4 + (y - 1.5) ** 2))), [0, 1.2, TZ]);
  b.add(glow, ball(0.3, 16, 12), (_x, _y, _z, c) => c.set('#ffd9a0').multiplyScalar(1.7), [0, 2.35, TZ - 0.4]);
  lamps.push(world([0, 2.3, TZ - 0.2]));
  // the door is pulled aside
  for (const s of [-1, 1]) {
    b.add(cloth, taper([[s * 0.34, 2.5, TZ + R * 0.99], [s * 0.62, 1.8, TZ + R * 1.02], [s * 0.9, 1.15, TZ + R * 1.02], [s * 1.0, 0.5, TZ + R], [s * 0.95, 0.02, TZ + R]], [0.34, 0.26, 0.15, 0.24, 0.3], 10, 16), stripes([color, cream], 0.3, 'x'));
    b.add(gold, ring(0.17, 0.045, 16, 8), '#ffcf5a', [s * 0.9, 1.15, TZ + R * 1.02], [Math.PI / 2, 0, 0]);
  }
  b.add(gold, ball(0.24, 16, 12), '#ffcf5a', [0, H + 0.12, TZ]);
  b.add(gold, cone(0.1, 0.5, 12), '#ffcf5a', [0, H + 0.5, TZ]);
  put(0, TZ, R + 0.1, H);

  // ── things around it ──
  // two torches where the carpet begins
  for (const s of [-1, 1]) {
    const [x, z] = [s * 4.35, 1.9];
    b.add(gloss, turned([[0.34, -0.5], [0.3, 0.06], [0.13, 0.22], [0.1, 2.5], [0.3, 2.72], [0.34, 2.95], [0.26, 2.95], [0, 2.8]], 16), stripes([color, cream], 0.45), [x, 0, z]);
    b.add(glow, turned([[0.0, 0], [0.24, 0.12], [0.27, 0.34], [0.13, 0.72], [0, 0.98]], 14), (_x, y, _z, c) => c.set(y < 3.25 ? '#ffd36b' : '#ff8a2a').multiplyScalar(1.8), [x, 2.84, z]);
    lamps.push(world([x, 3.25, z]));
    put(x, z, 0.34, 3);
  }
  // sacks and a barrel that nobody has filled yet
  const sack = (x: number, z: number, k: number, col: string) => {
    b.add(cloth, turned([[0, 0], [0.62, 0.02], [0.74, 0.35], [0.62, 0.8], [0.3, 1.08], [0.2, 1.16], [0.36, 1.36], [0.28, 1.38], [0.12, 1.2], [0, 1.18]], 18), col, [x, 0, z], [0, x, 0.05], k);
    b.add(gold, ring(0.21, 0.05, 14, 6), '#ffcf5a', [x, 1.16 * k, z], [Math.PI / 2, 0, 0], k);
  };
  sack(-4.1, -4.4, 1.05, '#c9a878');
  sack(-4.9, -3.5, 0.8, '#d8bb8c');
  put(-4.4, -4, 1, 1.4);
  b.add(wood, turned([[0.5, 0], [0.62, 0.3], [0.66, 0.65], [0.62, 1.0], [0.5, 1.3], [0.44, 1.3], [0.44, 1.2], [0, 1.2]], 20), '#a8703c', [4.4, 0, -4.2]);
  for (const y of [0.2, 1.08]) b.add(gold, ring(0.58, 0.045, 24, 6), '#d9b05a', [4.4, y, -4.2], [Math.PI / 2, 0, 0]);
  put(4.4, -4.2, 0.7, 1.3);
}
