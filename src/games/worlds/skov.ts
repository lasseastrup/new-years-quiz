import * as THREE from 'three';
import type { Placement } from '../kit.ts';
import { shot, type Ctx, type Stage, type Theme, type WorldDef } from './kit.ts';
import { ball } from '../../figures/shapes.ts';
import { Peepers, deer, finches, fox, snowman } from './skov-folk.ts';
import { cottage, firewood } from './skov-house.ts';
import { CAMP, HOUSE, POND, TREE, landHeight, stageDrift, stageGround } from './skov-land.ts';
import { oak } from './skov-oak.ts';
import { Field, Grove, moonShade, stuff, type Caster } from './skov-set.ts';
import { Snowfall, hills } from './skov-snow.ts';
import { Ice, campfire, candle, dents, fallen, lampPost, neg, onTheIce, porridge, rocket, signpost, sledge, snowLantern, stones, toadstool, walk } from './skov-things.ts';
import { bareTree, bush, spruce, type SpruceOpts } from './skov-trees.ts';
import { buildWild, skyline } from './skov-wild.ts';
import { Aurora } from './sky.ts';
import { Troll } from './troll.ts';

const theme: Theme = {
  id: 'skov',
  name: 'Skoven',
  sky: { top: '#050a24', mid: '#13245c', horizon: '#33508f', below: '#1c2f63', disc: { color: '#e8f0ff', size: 4, glow: 0.4, moon: true }, stars: 1 },
  sun: { az: 138, el: 34, color: '#a9c2ff', strength: 2.1, softness: 2.6 },
  hemi: ['#6f8cf0', '#27346b', 0.6],
  env: { strength: 0.4, ground: '#2a3c78' },
  fog: ['#2a4794', 0.0072],
  exposure: 1.1,
  bloom: [0.5, 0.6, 1.05],
  grade: { contrast: 0.12, saturation: 1.12, vignette: 0.35 },
  ao: [0.8, 1.2],
  rays: 0,
  gravity: 26,
  ground: ['#cfdcf6', '#eef4ff'],
};

const MOON = new THREE.Vector3().setFromSphericalCoords(1, THREE.MathUtils.degToRad(90 - theme.sun.el), THREE.MathUtils.degToRad(180 - theme.sun.az));
const LIGHTS = { az: -6, spread: 150, colors: ['#35ffb0', '#8a5cff'] as [string, string] };

const stage: Stage = {
  heroes: [
    { kind: 'troll', x: 0, z: -15.6, r: 9 },
    { kind: 'campfire', x: CAMP.x, z: CAMP.z, r: 6, rot: 0.5, scale: 0.92 },
    { kind: 'cottage', x: HOUSE.x, z: HOUSE.z, r: 9, rot: -0.42, scale: 0.62 },
    { kind: 'oak', x: TREE.x, z: TREE.z, r: 7, rot: 0.55, scale: 0.8 },
  ],
  tour: [shot([-33, 7.5, 13], [-4, 9.5, -30], 52), shot([-15, 6, 2], [0, 6, -16], 46), shot([5, 7.5, 2], [21, 0, -31], 40), shot([4, 9, 14], [0, 4, -12], 42)],
  ground: stageGround,
};

// ───────────────────────────── trees ─────────────────────────────

/** Four kinds of spruce: slim, broad, one that bows under the snow, and a young one. */
const SPRUCES: Omit<SpruceOpts, 'lod'>[] = [
  { h: 12.5, r: 3.1, tiers: 9, paws: 9, droop: 0.95, snow: 1, seed: 1 },
  { h: 10.5, r: 3.9, tiers: 7, paws: 10, droop: 0.7, snow: 1.15, seed: 2 },
  { h: 9, r: 2.7, tiers: 7, paws: 7, droop: 1.05, snow: 1.9, seed: 3, bend: 0.5 },
  { h: 5, r: 1.9, tiers: 5, paws: 7, droop: 0.8, snow: 1.3, seed: 4 },
];

interface Tree {
  x: number;
  z: number;
  /** Which kind, and how big. */
  k: number;
  s: number;
}

function plantSpruces(ctx: Ctx, trees: Tree[], lod: 0 | 1 | 2, o: { shade?: 'spruce'; dim?: number } = {}): Caster[] {
  const grove = Grove.of(ctx.mats);
  SPRUCES.forEach((kind, k) => {
    const at = trees.filter((t) => t.k === k);
    if (!at.length) return;
    if (lod === 2) for (const t of at) grove.heaps.push({ x: t.x, z: t.z, r: kind.r * t.s * 1.1, h: 0.7 * t.s });
    const places: Placement[] = at.map((t) => ({ x: t.x, z: t.z, y: Grove.top(ctx, t.x, t.z) - 0.1, rot: ctx.rng.range(0, 6.28), scale: t.s }));
    grove.plant(ctx, spruce({ ...kind, lod }), places, { h: kind.h, r: kind.r, shade: o.shade, dim: () => o.dim ?? 1 });
  });
  return trees.map((t) => ({ x: t.x, z: t.z, h: SPRUCES[t.k].h * t.s, r: SPRUCES[t.k].r * t.s * 0.85 }));
}

// ───────────────────────────── around a court ─────────────────────────────

function buildStage(ctx: Ctx): void {
  const { rng, mats } = ctx;
  const grove = Grove.of(mats);
  const top = (x: number, z: number) => Grove.top(ctx, x, z);
  // everything small is built in world coordinates
  const p = grove.part(ctx, { kind: 'set', x: 0, z: 0, y: 0 });

  // the big ones close by frame the picture; a dark wall stands behind Børge so that he is the bright one
  const shades = plantSpruces(ctx, [
    { x: -26.5, z: -9.5, k: 1, s: 1.05 },
    { x: 26.5, z: -13.5, k: 0, s: 1.05 },
    { x: 29.5, z: -5.5, k: 1, s: 0.95 },
    { x: -30, z: -16, k: 0, s: 1.1 },
    { x: -9.2, z: -27, k: 0, s: 1.05 },
    { x: 11.2, z: -27.5, k: 2, s: 1.05 },
    { x: 21.8, z: -7.6, k: 3, s: 0.9 },
    { x: -23.2, z: -3.2, k: 3, s: 0.8 },
    { x: -38, z: -7, k: 0, s: 1.2 },
  ], 2, { shade: 'spruce' });
  shades.push({ x: HOUSE.x, z: HOUSE.z, h: 8.4, r: 4.6, thick: true }, { x: TREE.x, z: TREE.z, h: 13, r: 2.6, thick: true }, { x: 0, z: -16, h: 11, r: 5.2, thick: true });
  shades.push(...plantSpruces(ctx, [
    { x: -4, z: -29.5, k: 0, s: 1.25 },
    { x: 2, z: -31, k: 1, s: 1.5 },
    { x: 7, z: -30, k: 0, s: 1.25 },
    { x: 31.5, z: -20, k: 0, s: 1.25 },
    { x: 35, z: -29, k: 1, s: 1.4 },
    { x: 31, z: -40, k: 0, s: 1.2 },
    { x: 24, z: -43, k: 2, s: 1.3 },
    { x: 14, z: -44, k: 1, s: 1.2 },
    { x: 5, z: -45, k: 0, s: 1.15 },
    { x: -39, z: -20, k: 1, s: 1.3 },
    { x: -40, z: -34, k: 0, s: 1.2 },
    { x: -32, z: -43, k: 2, s: 1.3 },
    { x: -25, z: -49, k: 1, s: 1.15 },
    { x: -14, z: -51, k: 0, s: 1.1 },
    { x: -4, z: -50, k: 2, s: 1.2 },
    { x: 38, z: -12, k: 2, s: 1.3 },
  ], 1, { dim: 0.8 }));
  // the slopes all around the valley, darker the further away they are
  const far: Tree[] = [];
  for (let z = 6; z > -124; z -= 5.2)
    for (let x = -116; x < 116; x += 5.6) {
      const [tx, tz] = [x + rng.range(-2.4, 2.4), z + rng.range(-2.2, 2.2)];
      const wide = Math.abs(tx);
      if (hills(tx * 0.06 + 3, tz * 0.06) < 0.34 || wide > 62 - tz * 0.45) continue;
      if (tz > -54 && wide < 46 + Math.max(0, tz + 20) * 0.4) continue;
      far.push({ x: tx, z: tz, k: rng.int(0, 2), s: rng.range(0.7, 1.4) });
    }
  plantSpruces(ctx, far, 0, { dim: 0.62 });
  skyline(ctx, 118, 500);
  grove.plant(ctx, bareTree({ h: 11, seed: 1, lod: 2, kind: 'birch' }), [{ x: 24.4, z: -18.5, y: top(24.4, -18.5), rot: 1, scale: 1 }, { x: -17.4, z: -22.4, y: top(-17.4, -22.4), rot: 4, scale: 0.95 }], { h: 10, r: 1.5 });
  const bushes = [[-17.2, -1.2, 0.72], [17.4, 0.4, 0.75], [20.5, -14.5, 0.9], [-25.5, -14.5, 0.8], [11.2, -13.8, 0.6]];
  grove.plant(ctx, bush(1, 2), bushes.map(([x, z, s], i) => ({ x, z, y: top(x, z) - 0.1, rot: i * 2.1, scale: s })), { h: 1.6, r: 1.6, shade: 'lump' });

  // a lantern at the corner, and small ones up the path to the cottage
  lampPost(p, 20.0, top(20.0, -8.4), -8.4, -0.1, Math.PI - 0.4);
  const glow = new THREE.PointLight('#ffa858', 7, 30, 1);
  glow.position.set(18.4, 4.6, -8.2);
  ctx.light(glow);
  for (const [x, z] of [[13.2, -11.2], [14.4, -15], [13.6, -18.6], [15.6, -22.4]]) candle(p, x, top(x, z), z, 0.72);

  // left: the snowman, a snow lantern, tracks of whoever carried the wood
  snowman(ctx, new THREE.Vector3(-16.3, top(-16.3, -4.6), -4.6), 0.85, 1.15);
  snowLantern(p, -15.0, top(-15, -1.7), -1.7, 0.8, 1);
  toadstool(p, -11.6, top(-11.6, -10.1), -10.1, 1.15, 0.12);
  toadstool(p, -12.6, top(-12.6, -9.7), -9.7, 0.7, -0.2);
  toadstool(p, -10.9, top(-10.9, -9.3), -9.3, 0.5, 0.25);
  stones(p, -18.8, top(-18.8, -6.8), -6.8, 0.8, rng);
  firewood(p, rng, [-22.6, top(-22.6, -7.2), -7.2], 3.4, 4, 0.5);

  // right: the porridge and somebody who shouldn't be there, birds in the sheaf, a sledge, and the rocket
  const bowl = porridge(p, 17.0, top(17, -6.3), -6.3);
  fox(ctx, new THREE.Vector3(14.9, top(14.9, -7.9), -7.9), 1.0, bowl, 1.0);
  const perch = neg(p, 18.0, top(18, -11.6), -11.6, rng);
  perch.push({ at: new THREE.Vector3(10.6, top(10.6, -9.3) + 0.05, -9.3), rot: 0.4 }, { at: new THREE.Vector3(11.8, top(11.8, -9.7) + 0.05, -9.7), rot: -0.5 });
  finches(ctx, perch, 1.05);
  sledge(p, [16.4, top(16.4, -2.6) + 0.05, -2.6], 2.4, 0.95);
  rocket(p, 16.6, top(16.6, 2.6), 2.6, -0.6);
  signpost(p, -15.6, top(-15.6, 2.2), 2.2, [0, 1, 2], 0.35);
  fallen(p, [8.4, 0.35, -11.6], [11.4, 0.5, -13.4], 0.55, rng);

  // the valley
  const pond = new Ice(ctx, [POND], MOON, LIGHTS);
  onTheIce(grove.part(ctx, { kind: 'ice', x: POND.x, z: POND.z, y: POND.y + 0.03 }), rng);
  deer(ctx, new THREE.Vector3(-19, top(-19, -47), -47), 0.9, 1.05);

  // a tree with lights on beside the cottage
  const tips: THREE.Vector3[] = [];
  const xmas = { x: 28.8, z: -25.5, s: 0.9 };
  grove.plant(ctx, spruce({ h: 9.5, r: 3.3, tiers: 8, paws: 9, droop: 0.7, snow: 0.8, seed: 9, lod: 1, tips }), [{ x: xmas.x, z: xmas.z, y: top(xmas.x, xmas.z), rot: 0, scale: xmas.s }], { h: 9.5, r: 3.3 });
  tips.forEach((t, i) => {
    if (i % 2) return;
    const at: [number, number, number] = [xmas.x + t.x * xmas.s, top(xmas.x, xmas.z) + t.y * xmas.s, xmas.z + t.z * xmas.s];
    p.add(stuff.glow(mats), ball(0.13, 7, 5), '#ffd08a', at);
    p.lamp(at, { power: i % 12 ? 0 : 0.3, halo: 1.5, glow: 0.5, flicker: 0.2 });
  });

  const peep = new Peepers(ctx, [
    { at: new THREE.Vector3(-23.9, top(-23.9, -9.4), -9.4), rot: 0.8, size: 1.25 },
    { at: new THREE.Vector3(23.2, top(23.2, -12.2), -12.2), rot: -0.7, size: 1.25 },
    { at: new THREE.Vector3(9.9, top(9.9, -13.9), -13.9), rot: -0.2, size: 1.35 },
    { at: new THREE.Vector3(-20.4, top(-20.4, -7.4), -7.4), rot: 0.7, size: 1.05 },
  ], 0);

  const field = new Field(ctx, grove, {
    x: [-48, 48],
    z: [-72, 27],
    step: (x, z) => [0.32 + Math.max(0, Math.abs(x) - 22) * 0.03, 0.32 + Math.max(0, -z - 22, z - 12) * 0.022],
    drift: stageDrift,
    shade: moonShade(ctx, shades),
  });
  const boot = { l: 0.3, w: 0.17 };
  dents(ctx, [
    ...walk([[11.8, -9.4], [13.2, -13], [14.4, -17], [14.2, -21], [17, -25.6]], 0.85, 0.22, boot),
    ...walk([[-13, 8.4], [-5, 7.6], [4, 8.3], [13, 7.7]], 0.95, 0.24, boot),
    ...walk([[-15, -6.5], [-16.2, -8.6], [-15.6, -11.5]], 0.8, 0.2, boot),
    ...walk([[-15.2, 0.5], [-17.4, 3.4], [-21, 5]], 0.7, 0.16, { l: 0.22, w: 0.13 }),
    ...walk([[21, 2], [20.6, -1.5], [19.7, -4.2]], 0.55, 0.11, { l: 0.13, w: 0.11 }),
  ], (x, z) => field.at(x, z), MOON);

  ctx.animate((dt, t) => {
    pond.update(t);
    peep.update(dt);
  });
}

function build(ctx: Ctx): void {
  const grove = Grove.of(ctx.mats);
  const aurora = new Aurora(LIGHTS.az, LIGHTS.spread, LIGHTS.colors);
  ctx.root.children[0].add(aurora.root);
  const fall = new Snowfall(ctx.rng, Math.round(1500 * ctx.density));
  ctx.add(fall.mesh);
  ctx.animate((_dt, t) => {
    aurora.update(t, 1);
    fall.update(t);
  });
  if (ctx.stage) buildStage(ctx);
  else buildWild(ctx, SPRUCES, { moon: MOON, aurora: LIGHTS });
  grove.finish(ctx);
}

export const SKOV: WorldDef = {
  theme,
  height: (x, z) => landHeight(x, z),
  ground: (mats) => Grove.of(mats).ground,
  build,
  heroes: {
    cottage,
    oak,
    campfire,
    troll(ctx, h) {
      const t = new Troll(ctx.mats);
      const k = h.scale ?? 1;
      t.root.position.set(h.x, h.y ?? ctx.heightAt(h.x, h.z), h.z);
      t.root.rotation.y = h.rot ?? 0;
      t.root.scale.setScalar(k);
      t.reach *= k;
      ctx.resident(t);
      ctx.solid(h.x, h.z, 6.5 * k, 11 * k);
    },
  },
  stage,
};
