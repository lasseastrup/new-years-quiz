import * as THREE from 'three';
import { shot, type Ctx, type Hero, type Stage, type Theme, type WorldDef } from './kit.ts';
import { base } from './maane-base.ts';
import { drivingRover, flag, lander, rocket, rover } from './maane-craft.ts';
import { craterShape, fineGround, landHeight, noise2, regolith, type Crater } from './maane-ground.ts';
import { finish } from './maane-kit.ts';
import { dressLand, yard } from './maane-land.ts';
import { bootPrints, cheeseMine, crystals, holiday, letterBox, partyTable, signpost, snowman, stones, washing, wheelTracks, type Spot } from './maane-props.ts';
import { moonSky, towards } from './maane-sky.ts';
import { Zorp } from './zorp.ts';

const { smoothstep } = THREE.MathUtils;

const theme: Theme = {
  id: 'maane',
  name: 'Månen',
  // (the sky with the stars and the Earth is in maane-sky.ts: this is only the black behind it)
  sky: { top: '#000002', mid: '#010207', horizon: '#02040b', below: '#02030a', disc: { color: '#ffffff', size: 1.5, glow: 0.3 } },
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

const CHEESE: Spot = { x: 15.4, z: -12.6, rot: -0.34, scale: 0.92 };

const STAGE_CRATERS: Crater[] = [
  // the big one Zorp has parked over
  { x: 0, z: -20.5, r: 10.4, deep: 0.4, rim: 0.06, fresh: 0.35 },
  { x: 38, z: -33, r: 9, fresh: 0.9 },
  { x: -21.5, z: 3.5, r: 3.2, fresh: 0.8 },
  { x: 21, z: 5, r: 2.6, fresh: 0.6 },
  // (these are only seen from the long lanes in front)
  { x: -26, z: 21, r: 5.5, fresh: 0.8 },
  { x: 28, z: 31, r: 7, fresh: 0.5 },
  { x: -31, z: 43, r: 8, fresh: 0.4 },
  { x: 23, z: 52, r: 4, fresh: 0.9 },
  { x: -12.4, z: -31, r: 3.4, fresh: 0.9 },
  { x: -12.6, z: -11.6, r: 1.3, fresh: 0.5 },
  // the hole the cheese lies in
  { x: CHEESE.x, z: CHEESE.z, r: 3.5, deep: 0.36, rim: 0.0, fresh: 0.2 },
];

/**
 * Flat under the court (and in front of it, where some games have their lanes),
 * and then it falls away on all sides, as it does on a very small moon: that's
 * how the camera gets to see the sky and the Earth from so high up.
 */
function stageHeight(x: number, z: number): number {
  const dx = Math.max(0, Math.abs(x) - 13.5);
  const dz = z < 0 ? Math.max(0, -z - 8) : Math.max(0, z - 62);
  const d = Math.hypot(dx, dz);
  if (d <= 0) return 0;
  let y = -0.0056 * d * d;
  y += smoothstep(d, 0, 9) * ((noise2(x * 0.09 + 3, z * 0.09) - 0.45) * 2.2 + (noise2(x * 0.3, z * 0.3 + 8) - 0.5) * 0.35);
  const near = smoothstep(d, 0, 4);
  for (const c of STAGE_CRATERS) y += craterShape(c, x, z) * near;
  return y;
}

function dressStage(ctx: Ctx): void {
  const ground = (ctx.root.getObjectByName('ground') as THREE.Mesh).material as THREE.Material;
  // left: they're about to have a party
  snowman(ctx, { x: -15.7, z: -3.4, rot: 0.6 });
  holiday(ctx, { x: -17.3, z: -10.2, rot: 0.8, scale: 0.92 });
  partyTable(ctx, { x: -13.3, z: -13.4 });
  washing(ctx, { x: -8.7, z: -10.7, rot: 0.1, scale: 0.92 }, 6);
  // right: they've found something, and somebody wants to go home
  cheeseMine(ctx, CHEESE, ground);
  signpost(ctx, { x: 16.9, z: -5.8, rot: -0.12, scale: 0.92 }, [
    { text: ['DANMARK', '384.400 km'], bg: '#d4152c', ink: '#ffffff', left: true, rot: 0.1, tip: 0.36 },
    { text: ['TOILET', '384.400 km'], bg: '#fff3d6', ink: '#22222a', left: true, rot: -0.05, tip: 0.03 },
    { text: ['OST', '3 m'], bg: '#ffc53a', ink: '#3a2a1a', left: true, rot: 0.4 },
  ]);
  letterBox(ctx, { x: 14.9, z: -1.7, rot: -0.5, scale: 0.88 });
  drivingRover(ctx, ROUND, 64, 0.9);

  // stones and crystals
  for (const [x, z, r] of [[-15.7, -3.4, 1.5], [-17.3, -10.2, 2.8], [-13.3, -13.4, 1.8], [-8.7, -10.7, 3.6], [CHEESE.x, CHEESE.z, 5], [16.9, -5.8, 2], [14.9, -1.7, 1.5]]) ctx.scatter.block(x, z, r);
  const near = (x: number, z: number) => Math.abs(x) < 34 && z < 12 && z > -44;
  stones(ctx, ctx.place(80, 0.3, { scale: [0.3, 1.1], zone: near, gap: 0.2, solid: false, tilt: 0.5, lift: -0.05 }), { kinds: 2, detail: 2 });
  stones(ctx, ctx.place(26, 0.8, { scale: [0.7, 2.1], zone: (x, z) => near(x, z) && z < -13, gap: 0.6, tilt: 0.4, lift: -0.15 }));
  // (along the lanes some games have in front)
  stones(ctx, ctx.place(26, 0.7, { scale: [0.5, 2.4], zone: (x, z) => Math.abs(x) < 34 && z > 14 && z < 60, gap: 1, tilt: 0.4, lift: -0.15 }), { detail: 3 });
  const at = (x: number, z: number, scale: number, rot = x) => ({ x, y: ctx.heightAt(x, z), z, rot, scale, tilt: 0 });
  crystals(ctx, [at(-22.6, -14.8, 1.1), at(9.4, -30.5, 1.7), at(29.5, -13.5, 1.3), at(-31, -16, 1.4), at(20.6, 1.6, 0.8), at(-21, 17, 1.2), at(24, 40, 1.7)], 'teal');
  crystals(ctx, [at(8.9, -11.4, 0.85), at(-19.4, -18.8, 0.9), at(24.6, -8.4, 1.0), at(-9.2, -31.5, 1.5), at(20, 21, 1.1), at(-22, 34, 1.5)], 'pink');

  bootPrints(ctx, [
    { path: [[-12.8, -11.4], [-13.9, -8.6], [-14.6, -6.2], [-14.2, -2.4], [-15.4, 1.5]] },
    { path: [[-18, -7.6], [-17, -4], [-15.2, -3]] },
    { path: [[14.8, 2.6], [15.9, -2.2], [15.6, -6.6], [14.4, -8.6]] },
    { path: [[-13.4, 9.6], [-8, 10.9], [-1, 10.1], [6, 11], [13, 9.4]], step: 1.9, hop: true },
  ]);
  wheelTracks(ctx, [[[-26, 9], [-15.5, 9.3], [-6, 8.7], [4, 9.6], [14, 8.4], [20, 3], [24, -3], [26, -9]]]);
}

/** Where the rover goes for its evening drive: behind Zorp, past the rocket and home again. */
const ROUND: [number, number][] = [[-16, -34], [-6, -36.5], [4, -35.5], [13, -33], [21, -31.5], [27, -33], [25, -37], [14, -38], [2, -40], [-10, -39]];

const stage: Stage = {
  turn: 168,
  heroes: [
    { kind: 'zorp', x: 0, z: -15.5 },
    { kind: 'base', x: -27, z: -30, r: 22, scale: 0.8, rot: 0.42 },
    { kind: 'rocket', x: 28.2, z: -27, r: 5, scale: 0.32, rot: -0.55 },
    { kind: 'lander', x: 21.4, z: -21, r: 4, scale: 0.48, rot: -0.55 },
    { kind: 'flag', x: 17.4, z: -23, r: 1.5, scale: 0.62, rot: -0.1 },
  ],
  // home, where it's midnight just now · the cheese and the mice · the pilot · the ones on holiday
  tour: [shot([2, 12.5, 14], [13.5, 4.6, -23.5], 16), shot([9.5, 5.2, -4.5], [16, 1, -13.5], 40), shot([3.8, 7.2, -4.2], [-0.5, 5.5, -15], 42), shot([-6.5, 6.5, -1], [-16, 2.2, -9.5], 44)],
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

/** The same saucer as a landmark: high over the land, with its light on. (There may be something in the light.) */
function ufo(ctx: Ctx, h: Hero): void {
  const k = 1.38 * (h.scale ?? 1);
  const y = h.y ?? ctx.heightAt(h.x, h.z);
  // he looks towards the middle of the land, where people are
  const rot = h.rot ?? Math.atan2(-h.x, -h.z);
  const [c, s] = [Math.cos(rot) * k, Math.sin(rot) * k];
  const z = new Zorp(ctx.mats, { hover: 26 / k, still: 6 / k, floor: (x, q) => (ctx.heightAt(h.x + x * c + q * s, h.z - x * s + q * c) - y) / k });
  z.root.position.set(h.x, y, h.z);
  z.root.rotation.y = rot;
  z.root.scale.setScalar(k);
  z.reach *= k;
  ctx.resident(z);
  ctx.light(z.light);
}

/** Out in the land a landmark turns its best side towards the middle, unless the game has turned it. */
const facing =
  (make: (ctx: Ctx, h: Hero) => void) =>
  (ctx: Ctx, h: Hero): void =>
    make(ctx, ctx.stage || h.rot !== undefined ? h : { ...h, rot: Math.atan2(-h.x, -h.z) });

export const MAANE: WorldDef = {
  theme,
  height: (x, z, craters) => landHeight(x, z, craters),
  ground: () => regolith(),
  build(ctx) {
    if (ctx.stage) fineGround(ctx, STAGE_CRATERS, { seg: 330, near: 0.28, half: 300 });
    else fineGround(ctx, ctx.craters, { seg: 340, near: 0.85, half: ctx.extent + 260 });
    const home = ctx.stage ? towards(17.0, -11.4) : towards(150, 16);
    moonSky(ctx, {
      earth: ctx.stage ? { dir: home, size: 5.6, sun: towards(275, 25), focus: 50 } : { dir: home, size: 7, sun: towards(60, 28) },
      milky: ctx.stage ? [towards(-36, -14), towards(12, 9)] : [towards(205, 6), towards(150, 34)],
      meteors: ctx.stage ? { az: [-34, 34], from: [2, 10], to: [-16, -13] } : { az: [-180, 180], from: [22, 40], to: [1, 3] },
    });
    if (ctx.stage) dressStage(ctx);
    else dressLand(ctx, home);
    finish(ctx);
  },
  heroes: {
    zorp,
    ufo,
    base: facing((ctx, h) => {
      base(ctx, h);
      if (!ctx.stage) yard(ctx, h);
    }),
    rocket: facing(rocket),
    lander: facing(lander),
    flag,
    rover,
  },
  stage,
};
