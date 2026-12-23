import { shot, type Ctx, type Stage, type Theme, type WorldDef } from './kit.ts';
import { landHeight, stageDrift, stageGround } from './skov-land.ts';
import { Field, Grove } from './skov-set.ts';
import { Snowfall } from './skov-snow.ts';
import { bareTree, bush, spruce } from './skov-trees.ts';
import { Aurora } from './sky.ts';
import { Troll } from './troll.ts';

const theme: Theme = {
  id: 'skov',
  name: 'Skoven',
  sky: { top: '#050a24', mid: '#13245c', horizon: '#33508f', below: '#1c2f63', disc: { color: '#e8f0ff', size: 4, glow: 0.4, moon: true }, stars: 1 },
  sun: { az: 138, el: 34, color: '#a9c2ff', strength: 2.1, softness: 2.6 },
  hemi: ['#6f8cf0', '#27346b', 0.6],
  env: { strength: 0.4, ground: '#2a3c78' },
  fog: ['#22397c', 0.0052],
  exposure: 1.1,
  bloom: [0.5, 0.6, 1.05],
  grade: { contrast: 0.12, saturation: 1.12, vignette: 0.35 },
  ao: [0.8, 1.2],
  rays: 0,
  gravity: 26,
  ground: ['#cfdcf6', '#eef4ff'],
};

const stage: Stage = {
  heroes: [{ kind: 'troll', x: 0, z: -15.6, r: 9 }],
  tour: [shot([-40, 24, 40], [0, 6, -40], 50), shot([14, 8, 10], [0, 5, -18], 44)],
  ground: stageGround,
};

function build(ctx: Ctx): void {
  const grove = Grove.of(ctx.mats);
  const aurora = new Aurora(-6, 150, ['#35ffb0', '#8a5cff']);
  ctx.root.children[0].add(aurora.root);
  const fall = new Snowfall(ctx.rng, Math.round(1500 * ctx.density));
  ctx.add(fall.mesh);
  ctx.animate((_dt, t) => {
    aurora.update(t, 1);
    fall.update(t);
  });
  const near = [
    { x: -21, z: -12, s: 1.05, k: 0 },
    { x: 21, z: -13, s: 1, k: 1 },
    { x: -26, z: -6, s: 0.9, k: 1 },
    { x: 26, z: -7, s: 1.1, k: 2 },
    { x: -9, z: -25, s: 1.15, k: 1 },
    { x: 1, z: -27, s: 1.3, k: 0 },
    { x: 9, z: -25, s: 1.1, k: 2 },
  ];
  const kinds = [
    { h: 12.5, r: 3.1, tiers: 9, paws: 9, droop: 0.95, snow: 1, seed: 1, lod: 2 as const },
    { h: 10.5, r: 3.9, tiers: 7, paws: 10, droop: 0.7, snow: 1.15, seed: 2, lod: 2 as const },
    { h: 9, r: 2.7, tiers: 7, paws: 7, droop: 1.05, snow: 1.9, seed: 3, lod: 2 as const, bend: 0.5 },
  ];
  for (const [k, o] of kinds.entries()) {
    const g = spruce(o);
    const at = near.filter((n) => n.k === k);
    for (const n of at) grove.heaps.push({ x: n.x, z: n.z, r: o.r * n.s * 1.1, h: 0.7 });
    grove.plant(ctx, g, at.map((n, i) => ({ x: n.x, z: n.z, y: ctx.heightAt(n.x, n.z) + stageDrift(n.x, n.z), rot: i * 2 + k, scale: n.s })), { h: o.h, r: o.r, shade: true });
  }
  grove.plant(ctx, bareTree({ h: 11, seed: 1, lod: 2, kind: 'birch' }), [{ x: -17.5, z: -10, y: 0.3, rot: 1, scale: 1 }], { h: 10, r: 1.5 });
  grove.plant(ctx, bareTree({ h: 12, seed: 2, lod: 2, kind: 'beech' }), [{ x: 17.5, z: -11, y: 0.3, rot: 1, scale: 1 }], { h: 10, r: 1.5 });
  grove.plant(ctx, bush(1, 2), [{ x: -16.5, z: -4, y: 0.2, rot: 1, scale: 0.8 }, { x: 16.5, z: -2, y: 0.2, rot: 1, scale: 0.7 }], { h: 2, r: 1.7, shade: true });
  if (ctx.stage) {
    const f = new Field(ctx, grove, {
      x: [-48, 48],
      z: [-72, 27],
      step: (x, z) => [0.32 + Math.max(0, Math.abs(x) - 22) * 0.03, 0.32 + Math.max(0, -z - 22, z - 12) * 0.022],
      drift: stageDrift,
      shade: () => 0,
    });
    void f;
  }
  grove.finish(ctx);
}

export const SKOV: WorldDef = {
  theme,
  height: (x, z) => landHeight(x, z),
  ground: (mats) => Grove.of(mats).ground,
  build,
  heroes: {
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
