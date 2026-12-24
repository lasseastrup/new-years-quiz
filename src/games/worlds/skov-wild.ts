import * as THREE from 'three';
import { ball } from '../../figures/shapes.ts';
import type { Placement } from '../kit.ts';
import { Build, type Ctx } from './kit.ts';
import { Peepers, deer, snowman } from './skov-folk.ts';
import { robbed, type Level, type Shade } from './skov-forest.ts';
import { Grove, stuff, type Part } from './skov-set.ts';
import { CANDLE, Shape, cushion, fuse, hills, white, type Piece } from './skov-snow.ts';
import { Ice, dents, fallen, signpost, snowLantern, snowStone, toadstool, walk, type Dent } from './skov-things.ts';
import { bareTree, bush, speck, spruce, straws, type SpruceOpts } from './skov-trees.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Skoven as a landscape: for a race through it, or a treasure hunt on foot.
//  Dense in some places and open in others, so that you can see where you're
//  going, and always a warm light somewhere ahead. What people get close to is
//  finely made, what they only see from afar is simple.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Night {
  moon: THREE.Vector3;
  aurora: { az: number; spread: number; colors: [string, string] };
}

/** Which way is up on the hillside. */
function slope(ctx: Ctx, x: number, z: number, e = 1): THREE.Vector3 {
  return V(ctx.heightAt(x - e, z) - ctx.heightAt(x + e, z), 2 * e, ctx.heightAt(x, z - e) - ctx.heightAt(x, z + e)).normalize();
}

/** A lantern on its post, or standing in the snow, in one piece: iron, wood and snow are paint. `flame` = the glass with the light in it. */
function lanternGeo(post: boolean): { body: THREE.BufferGeometry; flame: THREE.BufferGeometry; at: THREE.Vector3 } {
  const s = new Shape();
  const [iron, wood] = [new THREE.Color('#2c2a38'), new THREE.Color('#8a6a4c')];
  const y0 = post ? 1.95 : 0;
  const x0 = post ? 0.95 : 0;
  const pole = (a: THREE.Vector3, b: THREE.Vector3, r: number, n: number, k: THREE.Color) => {
    const d = b.clone().sub(a).normalize();
    const u = Math.abs(d.y) > 0.9 ? V(1, 0, 0) : V(0, 1, 0);
    const v = d.clone().cross(u).normalize();
    u.crossVectors(v, d).normalize();
    s.patch(1, n, (t, w, p) => {
      const q = -w * Math.PI * 2;
      p.copy(a).lerp(b, t).addScaledVector(u, Math.cos(q) * r).addScaledVector(v, -Math.sin(q) * r);
    }, (_t, _w, c) => c.copy(k), true);
  };
  if (post) {
    pole(V(0, -0.5, 0), V(0.06, 3.7, 0), 0.15, 8, wood);
    pole(V(0.02, 3.25, 0), V(1.12, 3.62, 0), 0.09, 6, wood);
    pole(V(x0, y0 + 1.5, 0), V(x0, 3.6, 0), 0.02, 4, iron);
  }
  for (const x of [-1, 1]) for (const z of [-1, 1]) pole(V(x0 + x * 0.33, y0, z * 0.33), V(x0 + x * 0.33, y0 + 1.1, z * 0.33), 0.05, 5, iron);
  // floor and lid, and the snow on the lid
  const plate = (y: number, r: number, h: number, k: THREE.Color, top: number) =>
    s.patch(3, 8, (t, w, p) => {
      const q = -w * Math.PI * 2 + Math.PI / 4;
      const rr = r * [0.02, 1, 1, top][Math.round(t * 3)];
      const sq = 1 / Math.max(Math.abs(Math.cos(q)), Math.abs(Math.sin(q))) ** 0.8;
      p.set(x0 + Math.cos(q) * rr * sq, y + h * [0, 0, 0.45, 1][Math.round(t * 3)], Math.sin(q) * rr * sq);
    }, (_t, _w, c) => c.copy(k), true);
  plate(y0, 0.4, 0.12, iron, 0.9);
  plate(y0 + 1.08, 0.46, 0.4, iron, 0.2);
  const body: Piece[] = [{ geo: s.geometry() }, { geo: cushion(0.6, 0.42, 0.6, { rings: 5, seg: 14, square: 2.8 }).translate(x0, y0 + 1.17, 0), paint: white }];
  if (post) body.push({ geo: cushion(0.27, 0.28, 0.27, { rings: 4, seg: 10 }).translate(0.06, 3.66, 0), paint: white });
  const flame = new THREE.BoxGeometry(0.58, 0.96, 0.58).translate(x0, y0 + 0.6, 0);
  const fc = new Float32Array(flame.attributes.position.count * 3);
  const [low, high, k] = [new THREE.Color('#ffb24a'), new THREE.Color('#e06a1c'), new THREE.Color()];
  for (let i = 0; i < flame.attributes.position.count; i++) k.copy(low).lerp(high, (flame.attributes.position.getY(i) - y0) / 1.1).toArray(fc, i * 3);
  flame.setAttribute('color', new THREE.BufferAttribute(fc, 3));
  return { body: fuse(body), flame, at: V(x0, y0 + 0.62, 0) };
}

/** Stand a set of the same things in the landscape: one draw call per material. */
function many(ctx: Ctx, make: (p: Part) => void, at: Placement[], cast = false): void {
  if (!at.length) return;
  const grove = Grove.of(ctx.mats);
  const b = new Build();
  make(grove.loose(ctx, b));
  const g = b.many(at, ctx.rng);
  for (const m of g.children as THREE.InstancedMesh[]) {
    if (!cast) m.userData.noCast = true;
    // nobody has worked out the lanterns' light for these
    if (m.material === grove.snow) m.geometry.setAttribute('lit', new THREE.BufferAttribute(new Float32Array(m.geometry.attributes.position.count * 3), 3));
  }
  ctx.add(g);
}

/**
 * The woods on the hills round about, and along the skyline: where the land
 * ends the trees stand against the sky. `from` = how far out they begin.
 */
export function skyline(ctx: Ctx, from: number, n: number): void {
  const { rng } = ctx;
  // outside the set the ground rises (see world.ts), highest right at its edge
  const edge = ctx.extent + 260;
  const at: Placement[] = [];
  const add = (x: number, z: number, scale: number) => {
    const rise = THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), ctx.extent + 60, edge) ** 2 * 70;
    at.push({ x, z, y: ctx.heightAt(x, z) + rise - 0.6, rot: rng.range(0, 6.28), scale });
  };
  const place = (side: number, along: number, out: number, scale: number) => add(...((side % 2 ? [along, side > 1 ? out : -out] : [side ? out : -out, along]) as [number, number]), scale);
  for (let side = 0; side < 4; side++)
    for (let v = -edge; v < edge; v += rng.range(2.5, 7.5)) {
      // tall woods and low scrub in turn: the bare end of the land must not show
      const tall = hills(v * 0.045 + side * 9, 4) > 0.34;
      place(side, v, edge * (1 - (tall ? 0.1 : 0.02) * rng.next() ** 2) - 2, tall ? rng.range(0.8, 1.7) : rng.range(0.4, 0.8));
    }
  for (let i = 0; i < n; i++) {
    const [out, side] = [from + (edge - from) * rng.next() ** 1.3, rng.int(0, 3)];
    const v = rng.range(-out, out);
    if (hills(v * 0.028 + 3, out * 0.028 + side * 9) > 0.34) place(side, v, out, rng.range(0.9, 1.6));
  }
  Grove.of(ctx.mats).plant(ctx, speck(12, 3.1, 1), at, { h: 12, r: 3.1, dim: () => 0.7 });
}

export function buildWild(ctx: Ctx, kinds: Omit<SpruceOpts, 'lod'>[], night: Night): void {
  const { rng, mats, density } = ctx;
  const grove = Grove.of(mats);
  const E = ctx.extent;
  // how much forest there is to fill, compared to a race track's
  const area = ((E + 40) / 150) ** 2;
  const few = (n: number) => Math.max(1, Math.round(n * Math.min(1, area)));
  // the lanterns want to stand beside the track, so we have to know where it is
  const free = (ctx.scatter as unknown as { free(x: number, z: number, r: number): boolean }).free;
  const onFoot = E < 80;
  /** Will anybody come close to this place? */
  const close = (x: number, z: number) => Math.max(Math.abs(x), Math.abs(z)) < E + 2 && (onFoot || !free(x, z, 15));
  const lies = (p: Placement, r: number, h: number, hidden = false) => grove.heaps.push({ x: p.x, z: p.z, r: r * p.scale, h: h * p.scale, hidden });

  // ── lanterns: beside the track, on the outside and the inside in turn; on foot they stand about ──
  const lit: [number, number][] = [];
  const lampAt = (x: number, z: number, gap: number) => {
    if (lit.some(([a, b]) => Math.hypot(a - x, b - z) < gap) || ctx.heroes.some((h) => Math.hypot(h.x - x, h.z - z) < (h.r ?? 8) + 1)) return;
    lit.push([x, z]);
    ctx.scatter.block(x, z, 1.3);
  };
  const edge: [number, number][] = [];
  for (let x = -E; x <= E; x += 2.5) for (let z = -E; z <= E; z += 2.5) if (free(x, z, 0.9) && !free(x, z, 3.4)) edge.push([x, z]);
  const start = rng.int(0, Math.max(1, edge.length));
  for (let i = 0; i < edge.length; i++) lampAt(...edge[(start + i * 37) % edge.length], 21);
  for (let i = 0; i < 260 && lit.length < 44; i++) {
    const [x, z] = [rng.range(-E, E), rng.range(-E, E)];
    if (free(x, z, 2)) lampAt(x, z, onFoot ? 19 : 34);
  }
  const posts: Placement[] = [];
  const low: Placement[] = [];
  for (const [i, [x, z]] of lit.entries()) {
    // the arm with the lantern points to the track
    let turn = rng.range(0, 6.28);
    for (let a = 0; a < 6.28; a += 0.4) if (!free(x + Math.cos(a) * 3, z - Math.sin(a) * 3, 0)) turn = a;
    const p: Placement = { x, z, y: ctx.heightAt(x, z), rot: turn, scale: 1, tilt: rng.range(0, 0.06) };
    if (i % 3 === 2) low.push({ ...p, tilt: 0, y: p.y + 0.12 });
    else posts.push(p);
    lies(p, 2.5, 0.32);
    ctx.solid(x, z, i % 3 === 2 ? 0.6 : 0.35, i % 3 === 2 ? 1.6 : 4);
  }
  for (const [list, post] of [[posts, true], [low, false]] as [Placement[], boolean][]) {
    if (!list.length) continue;
    const g = lanternGeo(post);
    for (const p of list) {
      const at = g.at.clone().applyAxisAngle(V(0, 1, 0), p.rot).add(V(p.x, p.y, p.z));
      grove.lamps.push({ at, color: new THREE.Color(CANDLE), power: 0.95 });
      grove.halos.push({ at, color: new THREE.Color('#ff9a44'), size: 4.2, power: 0.45, flicker: 0.5 });
    }
    const im = new THREE.InstancedMesh(g.flame, stuff.glow(mats), list.length);
    list.forEach((p, i) => im.setMatrixAt(i, new THREE.Matrix4().compose(V(p.x, p.y, p.z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), p.rot), V(1, 1, 1))));
    im.computeBoundingSphere();
    ctx.add(im);
    grove.plant(ctx, g.body, list, { h: post ? 4 : 1.6, r: post ? 0.4 : 0.6, shade: 'lump', under: 0.6 });
  }

  // ── landmarks have a few things of their own around them ──
  const p = grove.part(ctx, { kind: 'set', x: 0, z: 0, y: 0 });
  const house = ctx.heroes.find((h) => h.kind === 'cottage');
  if (house) {
    const a = (house.rot ?? 0) + 0.62;
    const s = house.scale ?? 1;
    const [x, z] = [house.x + Math.sin(a) * 11.4 * s, house.z + Math.cos(a) * 11.4 * s];
    if (free(x, z, 1)) {
      snowman(ctx, V(x, ctx.heightAt(x, z) - 0.05, z), house.rot ?? 0, 1.15);
      ctx.solid(x, z, 1.2, 4);
      grove.heaps.push({ x, z, r: 2.6, h: 0.45 });
      grove.unders.push({ x, z, r: 1.5, k: 0.6 });
    }
  }

  // ── frozen puddles, where water would have gathered: in the hollows ──
  const hollow = (x: number, z: number, r: number) => {
    let sum = 0;
    for (let a = 0; a < 6.2; a += Math.PI / 4) sum += ctx.heightAt(x + Math.cos(a) * r, z + Math.sin(a) * r);
    return sum / 8 - ctx.heightAt(x, z);
  };
  const wet: { x: number; z: number; r: number }[] = [];
  const looked = [...Array(420)]
    .map(() => ({ x: rng.range(-E, E) * 0.96, z: rng.range(-E, E) * 0.96, r: rng.range(2.4, 4.2) }))
    .filter((q) => close(q.x, q.z) && free(q.x, q.z, q.r) && slope(ctx, q.x, q.z, 2).y > 0.988 && !ctx.heroes.some((h) => Math.hypot(h.x - q.x, h.z - q.z) < (h.r ?? 8) + q.r))
    .map((q) => ({ ...q, deep: hollow(q.x, q.z, 5) }))
    .sort((p, q) => q.deep - p.deep);
  for (const q of looked) {
    if (wet.length >= few(13)) break;
    if (wet.some((w) => Math.hypot(w.x - q.x, w.z - q.z) < 17) || lit.some(([x, z]) => Math.hypot(x - q.x, z - q.z) < q.r + 1)) continue;
    wet.push(q);
    ctx.scatter.block(q.x, q.z, q.r);
  }
  const ice = wet.length ? new Ice(ctx, wet.map((q) => ({ x: q.x, y: ctx.heightAt(q.x, q.z) + 0.05 + 0.5 * Math.max(0, hollow(q.x, q.z, q.r * 0.7)), z: q.z, rx: q.r * 1.1, rz: q.r * 0.8, up: slope(ctx, q.x, q.z, q.r * 0.7) })), night.moon, night.aurora) : null;
  // and somebody who comes there to drink
  for (const t of ctx.place(2, 3.2, { gap: 1, zone: (x, z) => close(x, z) && (onFoot || free(x, z, 7)), height: 4 })) deer(ctx, V(t.x, t.y - 0.05, t.z), t.rot, 0.72);

  // ── the forest: thick in some places, open in others ──
  const thick = (x: number, z: number) => hills(x * 0.045 + 7, z * 0.045) > 0.36;
  const share = [0.34, 0.28, 0.18, 0.2];
  const near = kinds.map((k, i) => {
    const at = ctx.place(few(150 * share[i]), k.r * 0.86, { gap: 0.5, scale: i === 3 ? [0.7, 1.25] : [0.72, 1.18], zone: (x, z) => close(x, z) && (thick(x, z) || rng.chance(0.25)), lift: -0.15, tilt: 0.05, spot: true, height: k.h });
    for (const t of at) lies(t, k.r * 0.95, 0.5, true);
    return at;
  });
  const back = kinds.map((k, i) => (i > 2 ? [] : ctx.place(few([170, 130, 60][i]), k.r * 0.8, { gap: 0.4, scale: [0.75, 1.35], zone: (x, z) => !close(x, z) && (thick(x, z) || rng.chance(0.12)), lift: -0.2, solid: onFoot })));
  // the woods go on behind the edge of the world
  const rim: Placement[][] = [[], [], [], []];
  for (let i = 0; i < 620; i++) {
    const [out, side] = [E + 40 + 62 * rng.next() ** 1.2, rng.int(0, 3)];
    const v = rng.range(-out, out);
    if (hills(v * 0.03 + 3, out * 0.03 + side * 9) < 0.3) continue;
    const [x, z] = side % 2 ? [v, side > 1 ? out : -out] : [side ? out : -out, v];
    rim[i % 3].push({ x, z, y: ctx.heightAt(x, z) + THREE.MathUtils.smoothstep(out, E + 60, E + 260) ** 2 * 70 - 0.5, rot: rng.range(0, 6.28), scale: rng.range(0.9, 1.7) });
  }
  skyline(ctx, E + 100, 700);
  // trees stand in each other's shade
  const crowd: Shade[] = [near, back, rim].flatMap((g) => g.flatMap((at, k) => at.map((t) => ({ x: t.x, z: t.z, h: kinds[k].h * t.scale, r: kinds[k].r * t.scale, as: 'spruce' as const }))));
  const gone = robbed(night.moon, crowd);
  kinds.forEach((k, i) => {
    const levels: Level[] = [
      { geo: spruce({ ...k, lod: 2 }), to: 26 },
      { geo: spruce({ ...k, lod: 1 }), to: 72 },
      { geo: spruce({ ...k, lod: 0 }), to: 170 },
      { geo: speck(k.h, k.r, i), to: Infinity },
    ];
    grove.plant(ctx, levels, [...near[i], ...back[i], ...rim[i]], { h: k.h, r: k.r, shade: 'spruce', under: 0.75, dim: (t) => 1 - 0.5 * gone(t.x, k.h * t.scale * 0.45, t.z) });
  });

  const bare = (kind: 'birch' | 'beech', n: number, h: number, seed: number) => {
    const at = ctx.place(few(n), 0.75, { gap: 2.2, scale: [0.8, 1.25], zone: close, lift: -0.1, tilt: 0.06, height: 9 });
    for (const t of at) lies(t, 2.4, 0.28);
    grove.plant(ctx, [{ geo: bareTree({ h, seed, lod: 2, kind }), to: 20 }, { geo: bareTree({ h, seed, lod: 1, kind }), to: Infinity }], at, { h, r: h * 0.34, shade: 'bare' });
    for (const t of at) grove.unders.push({ x: t.x, z: t.z, r: 0.9 * t.scale, k: 0.6 });
  };
  bare('birch', 20, 11, 1);
  bare('birch', 16, 9, 5);
  bare('beech', 12, 12, 2);

  // ── a few spruces that somebody has hung lights in ──
  const tips: THREE.Vector3[] = [];
  const party = { h: 9.5, r: 3.3, tiers: 8, paws: 9, droop: 0.7, snow: 0.8, seed: 9 };
  const dressed = ctx.place(few(6), 2.9, { gap: 1, scale: [0.75, 1], zone: close, spot: true, height: 9 });
  grove.plant(ctx, [{ geo: spruce({ ...party, lod: 2 }), to: 26 }, { geo: spruce({ ...party, lod: 1, tips }), to: 90 }, { geo: spruce({ ...party, lod: 0 }), to: Infinity }], dressed, { h: party.h, r: party.r, shade: 'spruce', under: 0.6 });
  for (const t of dressed) {
    lies(t, 3, 0.5);
    tips.forEach((q, i) => {
      if (i % 2) return;
      const at = q.clone().multiplyScalar(t.scale).applyAxisAngle(V(0, 1, 0), t.rot).add(V(t.x, t.y, t.z));
      p.add(stuff.glow(mats), ball(0.12, 6, 4), '#ffd08a', [at.x, at.y, at.z]);
      p.lamp([at.x, at.y, at.z], { power: 0, halo: 1.4, glow: 0.5, flicker: 0.2 });
    });
    // one light stands for all of them
    p.lamp([t.x, t.y + 2.6 * t.scale, t.z], { power: 1.1 });
  }

  // ── closer to the ground ──
  const bushes = ctx.place(few(100), 1.35, { gap: 0.6, scale: [0.55, 1.15], zone: close, lift: -0.12, spot: true, solid: false });
  for (const i of [0, 1]) grove.plant(ctx, [{ geo: bush(1 + i * 5, 2), to: 17 }, { geo: bush(1 + i * 5, 1), to: Infinity }], bushes.filter((_, j) => j % 2 === i), { h: 1.6, r: 1.6, shade: 'lump', under: 0.6 });
  const rocks = ctx.place(few(56), 1.15, { gap: 0.8, scale: [0.4, 1.5], zone: close, lift: -0.1, spot: true, height: 1.3 });
  for (const t of rocks) lies(t, 2.4, 0.26);
  for (const i of [0, 1]) grove.plant(ctx, [{ geo: snowStone(3 + i, true), to: 20 }, { geo: snowStone(3 + i, false), to: Infinity }], rocks.filter((_, j) => j % 2 === i), { h: 1.3, r: 1, shade: 'lump', under: 0.7 });
  const watch: { at: THREE.Vector3; rot: number; size: number }[] = [];
  for (const t of ctx.place(few(14), 2.6, { gap: 1, scale: [0.8, 1.2], zone: close, height: 1.2, spot: true })) {
    const d = V(Math.cos(t.rot), 0, -Math.sin(t.rot)).multiplyScalar(2.7 * t.scale);
    const r = 0.52 * t.scale;
    const end = (s: number): [number, number, number] => [t.x + d.x * s, ctx.heightAt(t.x + d.x * s, t.z + d.z * s) + r * 0.7, t.z + d.z * s];
    fallen(p, end(-1), end(1), r, rng);
    if (watch.length < 7) {
      const side = watch.length % 2 ? 1 : -1;
      const [x, z] = [t.x + d.x * 0.25 + (d.z / d.length()) * side * (r + 0.4), t.z + d.z * 0.25 - (d.x / d.length()) * side * (r + 0.4)];
      // (on his toes, or all you'd see is the cap)
      watch.push({ at: V(x, ctx.heightAt(x, z) + 0.55 * t.scale, z), rot: Math.atan2(-d.z * side, d.x * side), size: 1.05 });
    }
    for (const q of [-0.8, -0.27, 0.27, 0.8]) grove.unders.push({ x: t.x + d.x * q, z: t.z + d.z * q, r: 1.1 * t.scale, k: 0.6 });
  }
  for (const t of ctx.place(few(18), 0.8, { gap: 0.8, scale: [0.7, 1.2], zone: close, height: 1, spot: true })) {
    const r = 0.62 * t.scale;
    p.log([t.x, t.y - 0.4, t.z], [t.x + 0.05, t.y + r * 1.5, t.z], r, '#a88a6c');
    p.snow([t.x, t.y + r * 1.42, t.z], r * 0.96, r * 0.6, r * 0.96, { lumps: 1.6, seg: 12, rings: 4 });
    lies(t, 2.2, 0.26);
    grove.unders.push({ x: t.x, z: t.z, r: 0.8 * t.scale, k: 0.6 });
  }
  const caps = ctx.place(few(22), 0.75, { gap: 0.8, scale: [1.1, 2.1], zone: close, spot: true, tilt: 0.12, height: 1.6 });
  const small = ctx.place(few(46 * density), 0.35, { gap: 0.2, scale: [0.35, 0.75], zone: close, solid: false, tilt: 0.2 });
  // the little ones grow around the big ones
  small.forEach((t, i) => {
    const o = caps[i % Math.max(1, caps.length)];
    if (!o || i % 3 === 0) return;
    const a = rng.range(0, 6.28);
    t.x = o.x + Math.cos(a) * rng.range(0.7, 1.3) * o.scale;
    t.z = o.z + Math.sin(a) * rng.range(0.7, 1.3) * o.scale;
    t.y = ctx.heightAt(t.x, t.z);
  });
  for (const t of [...caps, ...small]) {
    grove.unders.push({ x: t.x, z: t.z, r: 0.55 * t.scale, k: 0.7 });
    lies(t, 1.2, 0.17);
  }
  many(ctx, (q) => toadstool(q, 0, 0, 0, 1, 0.06), [...caps, ...small], true);
  grove.plant(ctx, straws(3, 26), ctx.place(Math.round(few(150) * density), 0.4, { gap: 0, scale: [0.7, 1.5], zone: close, solid: false }), { h: 1, r: 0.3 });
  // drifts: just snow, but then there's something to look at in the open
  for (const t of ctx.place(few(90), 3, { gap: -1.4, scale: [0.7, 1.6], zone: close, solid: false })) grove.heaps.push({ x: t.x, z: t.z, r: 3 * t.scale, h: rng.range(0.25, 0.6) });
  for (const [i, t] of ctx.place(few(9), 1.1, { gap: 1, zone: close, height: 1.4, spot: true }).entries()) snowLantern(p, t.x, t.y, t.z, rng.range(0.7, 0.95), i, 1);

  // ── signs and tracks ──
  for (const [i, t] of ctx.place(few(5), 1.2, { gap: 1, zone: (x, z) => close(x, z) && (onFoot || !free(x, z, 5)), height: 4 }).entries()) {
    // readable from the track
    let turn = t.rot;
    for (let a = 0; a < 6.28; a += 0.3) if (!free(t.x + Math.sin(a) * 6, t.z + Math.cos(a) * 6, 0)) turn = a;
    signpost(p, t.x, t.y, t.z, [[0, 1, 2], [3, 0], [1, 5], [2, 3], [0, 3, 1]][i % 5], turn);
  }
  const prints: Dent[] = [];
  const paws = [{ step: 0.62, gait: 0.12, l: 0.13, w: 0.11 }, { step: 0.85, gait: 0.2, l: 0.3, w: 0.17 }, { step: 1.1, gait: 0.16, l: 0.2, w: 0.14 }];
  for (let i = 0; i < few(26); i++) {
    let [x, z] = [rng.range(-E, E) * 0.95, rng.range(-E, E) * 0.95];
    if (!close(x, z)) continue;
    let a = rng.range(0, 6.28);
    const line: [number, number][] = [[x, z]];
    for (let k = 0; k < 6; k++) {
      a += rng.range(-0.55, 0.55);
      x += Math.sin(a) * 5;
      z += Math.cos(a) * 5;
      line.push([x, z]);
    }
    const f = paws[i % 3];
    prints.push(...walk(line, f.step, f.gait, { l: f.l, w: f.w }).filter((d) => free(d.x, d.z, 0.4) && !ctx.heroes.some((h) => Math.hypot(h.x - d.x, h.z - d.z) < (h.r ?? 8) * 0.8)));
  }
  dents(ctx, prints, ctx.heightAt, night.moon);

  // ── somebody is watching: between the lowest branches, and over the fallen logs ──
  near.slice(0, 3).forEach((at, k) => {
    const every = Math.max(1, Math.floor((at.length * 3) / few(18)));
    at.forEach((t, i) => {
      if (i % every) return;
      const a = rng.range(0, 6.28);
      const r = kinds[k].r * 0.9 * t.scale;
      const [x, z] = [t.x + Math.sin(a) * r, t.z + Math.cos(a) * r];
      watch.push({ at: V(x, ctx.heightAt(x, z) + 0.05, z), rot: a, size: 1.05 });
    });
  });
  const peep = new Peepers(ctx, watch, 7);

  ctx.animate((dt, t) => {
    peep.update(dt);
    ice?.update(t);
  });
}
