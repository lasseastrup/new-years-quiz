import * as THREE from 'three';
import { shot, type Ctx, type Hero, type Stage, type Theme, type WorldDef } from './kit.ts';
import { base } from './maane-base.ts';
import { flag, lander, rocket, rover } from './maane-craft.ts';
import { craterShape, fineGround, landHeight, noise2, regolith, type Crater } from './maane-ground.ts';
import { moonKit } from './maane-kit.ts';
import { bootPrints, cheeseMine, crystals, holiday, lampSign, letterBox, partyTable, signpost, snowman, stones, washing, wheelTracks, type Spot } from './maane-props.ts';
import { moonSky, towards } from './maane-sky.ts';
import { Zorp } from './zorp.ts';

const theme: Theme = {
  id: 'maane',
  name: 'Månen',
  // (the sky with the stars and the Earth is in maane-sky.ts: this is only the black behind it)
  sky: { top: '#000002', mid: '#010207', horizon: '#02040b', below: '#02030a', disc: { color: '#ffffff', size: 1.5, glow: 0.9 } },
  sun: { az: 60, el: 28, color: '#fff4e2', strength: 3.9, softness: 1.2 },
  hemi: ['#7f9cdc', '#23242e', 0.5],
  env: {
    strength: 0.5,
    ground: '#2a2c36',
    lamps: [
      { dir: [0.3, 0.1, -1], color: '#6fa8ff', strength: 3.2, size: 0.4 },
      { dir: [-0.9, 0.2, -0.5], color: '#ffb060', strength: 3.5, size: 0.35 },
      { dir: [0.9, 0.5, 0.5], color: '#c8d6ff', strength: 2.2, size: 0.4 },
      { dir: [-0.2, 0.45, 1], color: '#fff0d8', strength: 2.6, size: 0.45 },
    ],
  },
  fog: ['#05060e', 0.0004],
  exposure: 1,
  bloom: [0.5, 0.5, 1.1],
  grade: { contrast: 0.12, saturation: 1.08, vignette: 0.35 },
  ao: [0.8, 1.2],
  rays: 0,
  gravity: 7,
  ground: ['#514f55', '#a9a49d'],
};

// ───────────────────────────── the small round moon ─────────────────────────────

const CHEESE: Spot = { x: 18.3, z: -10.4, rot: -0.38, scale: 0.86 };

const STAGE_CRATERS: Crater[] = [
  // the big one Zorp has parked over
  { x: 0, z: -20.5, r: 10.4, deep: 0.4, rim: 0.06, fresh: 0.35 },
  { x: 38, z: -33, r: 9, fresh: 0.9 },
  { x: -21.5, z: 3.5, r: 3.2, fresh: 0.8 },
  { x: 21, z: 5, r: 2.6, fresh: 0.6 },
  { x: -12.4, z: -31, r: 3.4, fresh: 0.9 },
  { x: -12.6, z: -11.6, r: 1.3, fresh: 0.5 },
  // the hole the cheese lies in
  { x: CHEESE.x, z: CHEESE.z, r: 3.5, deep: 0.36, rim: 0.0, fresh: 0.2 },
];

/** Flat under the court, and then it falls away on all sides, as it does on a very small moon: that's how the camera gets to see the sky and the Earth from so high up. */
function stageHeight(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - 13.5);
  const dz = z < 0 ? Math.max(0, -z - 8) : Math.max(0, z - 26);
  const d = Math.hypot(dx, dz);
  if (d <= 0) return 0;
  let y = -0.0056 * d * d;
  const soft = THREE.MathUtils.smoothstep(d, 0, 9);
  y += soft * ((noise2(x * 0.09 + 3, z * 0.09) - 0.45) * 2.2 + (noise2(x * 0.3, z * 0.3 + 8) - 0.5) * 0.35);
  for (const c of STAGE_CRATERS) y += craterShape(c, x, z);
  return y;
}

function dressStage(ctx: Ctx): void {
  const ground = (ctx.root.getObjectByName('ground') as THREE.Mesh).material as THREE.Material;
  // left: they're about to have a party
  lampSign(ctx, { x: -14.6, z: -17.6, rot: 0.2 }, 'GODT NYTÅR', 0.25);
  holiday(ctx, { x: -18.9, z: -9.8, rot: 0.75 });
  partyTable(ctx, { x: -15.5, z: -11.4 });
  snowman(ctx, { x: -16.0, z: -5.2, rot: 0.55 });
  letterBox(ctx, { x: -16.6, z: -1.2, rot: 0.8, scale: 0.9 });
  // right: they've found something
  cheeseMine(ctx, CHEESE, ground);
  signpost(ctx, { x: 15.6, z: -4.6, rot: -0.12, scale: 0.92 }, [
    { text: 'DANMARK 384.400 km', bg: '#d4152c', ink: '#ffffff', rot: 0.25, tip: 0.3 },
    { text: 'TOILET 384.400 km', bg: '#fff3d6', ink: '#22222a', rot: 0.1, tip: 0.02 },
    { text: 'OST 3 m', bg: '#ffc53a', ink: '#3a2a1a', rot: 0.75 },
  ]);
  washing(ctx, { x: 12.6, z: -15.6, rot: -0.22, scale: 0.92 });

  // stones and crystals
  for (const [x, z, r] of [[-14.6, -17.6, 7], [-18.9, -9.8, 3], [-15.5, -11.4, 1.8], [-16, -5.2, 1.5], [-16.6, -1.2, 1.5], [CHEESE.x, CHEESE.z, 5], [15.6, -4.6, 1.2], [12.6, -15.6, 4]]) ctx.scatter.block(x, z, r);
  const near = (x: number, z: number) => Math.abs(x) < 34 && z < 12 && z > -44;
  stones(ctx, ctx.place(46, 0.32, { scale: [0.4, 1.5], zone: near, gap: 0.2, solid: false, tilt: 0.5, lift: -0.05 }));
  stones(ctx, ctx.place(26, 0.8, { scale: [0.7, 2.1], zone: (x, z) => near(x, z) && z < -13, gap: 0.6, tilt: 0.4, lift: -0.15 }));
  const at = (x: number, z: number, scale: number, rot = x) => ({ x, y: ctx.heightAt(x, z), z, rot, scale, tilt: 0 });
  crystals(ctx, [at(-11.3, -12.9, 0.85), at(-23.6, -4.6, 1.0), at(9.6, -30.5, 1.7), at(29.5, -13.5, 1.3), at(-31, -16, 1.4)], 'teal');
  crystals(ctx, [at(11.7, -10.4, 0.72), at(-21.4, -20.8, 1.2), at(23.8, -7.4, 0.9), at(-9.2, -31.5, 1.5)], 'pink');

  bootPrints(ctx, [
    { path: [[-15.4, -13.6], [-14.9, -9.2], [-15.0, -7.2], [-14.6, -2.4], [-15.4, 1.5]] },
    { path: [[-18, -7.6], [-17, -4], [-15.2, -3]] },
    { path: [[14.6, -2.6], [14.4, -6.8], [14.7, -10.6], [16.4, -15.8]] },
    { path: [[-13.4, 9.6], [-8, 10.9], [-1, 10.1], [6, 11], [13, 9.4]], step: 1.9, hop: true },
  ]);
  wheelTracks(ctx, [[[-26, 9], [-15.5, 9.3], [-6, 8.7], [4, 9.6], [14, 8.4], [20, 3], [24, -3], [26, -9]]]);
}

const stage: Stage = {
  turn: 168,
  heroes: [
    { kind: 'zorp', x: 0, z: -15.5 },
    { kind: 'base', x: -27, z: -30, r: 22, scale: 0.8, rot: 0.42 },
    { kind: 'rocket', x: 27.5, z: -25, r: 5, scale: 0.33, rot: -0.5 },
    { kind: 'lander', x: 19.6, z: -21.4, r: 4, scale: 0.5, rot: -0.55 },
    { kind: 'flag', x: 14.6, z: -23.5, r: 1.5, scale: 0.62, rot: -0.1 },
    { kind: 'rover', x: -22.6, z: -15.2, r: 3, scale: 0.9, rot: -0.55 },
  ],
  tour: [shot([-40, 14, 34], [4, 0, -30], 50), shot([34, 7, 8], [-8, 1, -30], 46), shot([10, 6, 4], [0, 4, -18], 44)],
  ground: (x, z) => stageHeight(x, z),
};

function zorp(ctx: Ctx, h: Hero): void {
  const z = new Zorp(ctx.mats);
  z.root.position.set(h.x, h.y ?? 0, h.z);
  z.root.rotation.y = h.rot ?? 0;
  z.root.scale.setScalar(h.scale ?? 1);
  z.reach *= h.scale ?? 1;
  ctx.resident(z);
  ctx.light(z.light);
}

export const MAANE: WorldDef = {
  theme,
  height: (x, z, craters) => landHeight(x, z, craters),
  ground: () => regolith(),
  build(ctx) {
    if (ctx.stage) fineGround(ctx, STAGE_CRATERS, { seg: 380, near: 0.26, half: 300 });
    else fineGround(ctx, ctx.craters, { seg: 340, near: 0.85, half: ctx.extent + 260 });
    moonSky(ctx, {
      earth: ctx.stage ? { dir: towards(17.5, -10.6), size: 6.3, sun: towards(275, 25) } : { dir: towards(150, 16), size: 7, sun: towards(60, 28) },
      milky: [towards(-36, -14), towards(12, 9)],
      meteors: ctx.stage ? { az: [-34, 34], from: [2, 10], to: [-16, -13] } : { az: [-180, 180], from: [22, 40], to: [1, 3] },
    });
    if (ctx.stage) dressStage(ctx);
    moonKit(ctx).fairy.build(ctx);
  },
  heroes: { zorp, base, rocket, lander, flag, rover },
  stage,
};
