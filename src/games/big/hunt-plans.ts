import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import type { WorldId } from '../../content/boards.ts';
import { shot, type Hero, type Shot } from '../worlds/kit.ts';
import { craterShape, type Crater } from '../worlds/maane-ground.ts';
import { ROOM, ROOM_FIELD, ROOM_LAND } from '../worlds/stue-land-plan.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: the fields on paper, one for each world. Where the two camps
//  are, how the land lies (hollows, ditches with bridges, hilltops to look out
//  from), what stands around it, how heavy things are, and which colours it has.
//
//  Each field looks the same from both camps (turned half a circle), so nobody
//  can say that the others had the better side.
// ─────────────────────────────────────────────────────────────────────────────

const { lerp, smoothstep } = THREE.MathUtils;

/** A bridge: planks from one side of a ditch to the other. Under it one can walk through. */
export interface DeckPlan {
  x: number;
  z: number;
  /** The way across it (0 = along z). */
  rot: number;
  /** Half its length and half its width. */
  half: number;
  wide: number;
  /** How much it curves upwards in the middle. */
  arch: number;
}

/** Colours and small differences between the worlds. */
export interface FieldStyle {
  /** What one digs in: the loose heap, and the bottom of the hole. */
  dirt: [string, string];
  /** What lies on top of that. */
  crust: string;
  /** The bits that fly. */
  bits: string[];
  /** Dust under running feet. */
  dust: string;
  /** Poles along the edge, and the pennants between them. */
  pole: [string, string];
  pennants: string[];
  lamp: string;
  wood: string;
  /** How hard the ground is on the eyes: the footprints' colour and strength. */
  step: [string, number];
  /** On the little map: the ground, and what's tall. */
  map: [string, string];
  /** How strong the light over a camp's carpet is. */
  camp: number;
  /** Where it's dark the figures catch more light than the furniture: how much brighter, and how much more of a bright edge. */
  actors?: [number, number];
}

export interface FieldPlan {
  world: WorldId;
  /** Half the size of the land that is dressed, and of the field one plays on; `corner` = how round its corners are. */
  extent: number;
  hx: number;
  hz: number;
  corner: number;
  heroes: Hero[];
  /** The flight in, and the picture just before everybody gets their own. */
  tour: Shot[];
  home: Shot;
  turn?: number;
  camps: Record<TeamId, [x: number, z: number]>;
  decks: DeckPlan[];
  free(x: number, z: number, r: number): boolean;
  ground?(x: number, z: number, base: number): number;
  /** Where the podium stands. */
  party: [number, number];
  /** Where the golden treasure comes down, and from where one sees that well (the best place first). */
  gold: [number, number];
  goldCams: [number, number][];
  /** Gravity for people, and for the heavy chests. */
  gravity: number;
  heavy: number;
  /** How fast somebody leaves the ground when jumping. */
  jump: number;
  fence: boolean;
  style: FieldStyle;
}

/** 1 near a point, 0 from `r1` on. */
const near = (x: number, z: number, cx: number, cz: number, r0: number, r1: number): number => 1 - smoothstep(Math.hypot(x - cx, z - cz), r0, r1);

/** How far a point is outside a rectangle with round corners (inside: negative). */
export function edgeOf(x: number, z: number, hx: number, hz: number, c: number): number {
  const qx = Math.abs(x) - (hx - c);
  const qz = Math.abs(z) - (hz - c);
  return Math.hypot(Math.max(qx, 0), Math.max(qz, 0)) + Math.min(Math.max(qx, qz), 0) - c;
}

/** A ditch along x: `half` = half its length at full depth, then it runs out over `ramp`. */
function ditch(x: number, z: number, o: { x: number; z: number; half: number; ramp: number; w0: number; w1: number; deep: number }): number {
  const a = 1 - smoothstep(Math.abs(x - o.x), o.half, o.half + o.ramp);
  // its walls wander a little, or it would look dug by a machine
  const c = Math.abs(z - o.z + Math.sin(x * 0.42 + o.z) * 0.5);
  return -o.deep * a * (1 - smoothstep(c, o.w0, o.w1));
}

// ───────────────────────────── the Moon ─────────────────────────────

const CAMP = 34;
const MOON_HOLES: Crater[] = [
  { x: 19, z: -20.5, r: 6, deep: 0.36, rim: 0.12, fresh: 1 },
  { x: -19, z: 20.5, r: 6, deep: 0.36, rim: 0.12, fresh: 1 },
];

/** The lie of the land inside the field, on top of the world's own (much calmer) hills. */
function lie(x: number, z: number, o: { bowl: number; deep: number; hill: number }): number {
  let y = 0;
  // the bowl in the middle, with a low bank around it
  const d = Math.hypot(x, z);
  y -= o.bowl * (1 - smoothstep(d, 4.2, 9));
  y += 0.55 * smoothstep(d, 7.6, 9.6) * (1 - smoothstep(d, 10.2, 14));
  for (const s of [-1, 1]) {
    y += ditch(x, z, { x: 0, z: s * 17.5, half: 6.5, ramp: 8.5, w0: 1.9, w1: 4.3, deep: o.deep });
    // two hills to look out from, across from each other
    y += o.hill * near(x, z, s * 19, s * 20.5, 3.2, 10);
  }
  return y;
}

const moon: FieldPlan = {
  world: 'maane',
  extent: 54,
  hx: 42,
  hz: 32.5,
  corner: 17,
  heroes: [
    { kind: 'base', x: -8, z: -66, r: 25, scale: 0.86 },
    { kind: 'rocket', x: 41, z: -45, r: 11, scale: 0.82 },
    { kind: 'lander', x: -47, z: -36, r: 9, scale: 0.95 },
    { kind: 'flag', x: 0, z: 25.5, r: 2.4, scale: 0.7 },
    { kind: 'ufo', x: 13, z: -41, r: 0, scale: 0.7246 },
  ],
  tour: [shot([-46, 20, 52], [4, 6, -40], 46), shot([-20, 9, 18], [13, 16, -41], 50), shot([12, 6, 6], [-10, 3, -34], 48), shot([20, 9, 22], [-4, 1, -6], 46)],
  home: shot([0, 24, 44], [0, 0, -2], 46),
  camps: { kids: [-CAMP, 0], adults: [CAMP, 0] },
  decks: [
    { x: 0, z: -17.5, rot: 0, half: 5.6, wide: 3.3, arch: 0.85 },
    { x: 0, z: 17.5, rot: 0, half: 5.6, wide: 3.3, arch: 0.85 },
  ],
  free(x, z, r) {
    if (Math.hypot(Math.abs(x) - CAMP, z) < r + 9.5) return false;
    if (Math.hypot(x, z) < r + 10.5) return false;
    if (Math.abs(x) < 15.5 + r && Math.abs(Math.abs(z) - 17.5) < 5 + r) return false;
    // the straight way between the camps, and the way to the winners
    if (Math.abs(x) < CAMP && Math.abs(z) < 3.4 + r) return false;
    if (Math.abs(x) < 5 + r && z > 0 && z < 30 + r) return false;
    for (const s of [-1, 1]) {
      if (Math.hypot(x - s * 19, z - s * 20.5) < 4.4 + r) return false;
      if (Math.hypot(x + s * 19, z - s * 20.5) < 5.4 + r) return false;
    }
    // nothing leans on the fence
    return Math.abs(edgeOf(x, z, 42, 32.5, 17)) > 1.1 + r;
  },
  ground(x, z, base) {
    const e = edgeOf(x, z, 42, 32.5, 17);
    const out = smoothstep(e, -2, 20);
    let y = base * lerp(0.22, 1, out) + lie(x, z, { bowl: 1.5, deep: 3.7, hill: 3.8 });
    for (const c of MOON_HOLES) y += craterShape(c, x, z);
    // trodden flat around the camps
    for (const s of [-1, 1]) y = lerp(y, 0.5, near(x, z, s * CAMP, 0, 7.4, 13));
    return y;
  },
  party: [0, -5.5],
  gold: [0, 0],
  goldCams: [[-15.5, 7], [15.5, -7], [15.7, -1.5], [-15.5, -7]],
  gravity: 11,
  heavy: 15,
  jump: 10.2,
  fence: true,
  style: {
    dirt: ['#989490', '#4c4a50'],
    crust: '#878482',
    bits: ['#c9c4ba', '#a49e95', '#7d7a78', '#dcd6ca'],
    dust: '#bdb7ae',
    pole: ['#f4f5fa', '#ff8430'],
    pennants: ['#e02f3c', '#ffd21e', '#2fb8ad', '#ff8430', '#8b5cd6', '#f4f5fa'],
    lamp: '#ffc873',
    wood: '#c98d50',
    step: ['#2b2a30', 0.55],
    map: ['#9aa3bd', '#5b6080'],
    // (the sun stands right into one of the tents: any more, and the faces in front of it burn out)
    camp: 6,
  },
};

// ───────────────────────────── the forest ─────────────────────────────

/** Where big trees may stand inside the field: thickets to hide behind. */
const THICKETS: [x: number, z: number, r: number][] = [
  [-11, -25, 4.6],
  [27, -19, 5.5],
  [-27, 19, 5.5],
  [33, 17, 4.5],
  [-33, -17, 4.5],
];

const skov: FieldPlan = {
  world: 'skov',
  extent: 58,
  hx: 42,
  hz: 33,
  corner: 17,
  heroes: [
    { kind: 'troll', x: 2, z: -45, r: 10, rot: 0 },
    { kind: 'cottage', x: -34, z: -47, r: 13, rot: 0.62 },
    { kind: 'oak', x: 40, z: -44, r: 9, rot: -0.7 },
    { kind: 'campfire', x: 0, z: 25.5, r: 6.2, rot: 0.4 },
  ],
  tour: [shot([-60, 17, 34], [-30, 8, -44], 48), shot([-30, 9, 4], [2, 6, -45], 48), shot([8, 7, -12], [30, 9, -44], 50), shot([24, 12, 26], [-6, 1, -8], 46)],
  home: shot([0, 24, 45], [0, 0, -3], 46),
  camps: { kids: [-CAMP, 0], adults: [CAMP, 0] },
  decks: [
    { x: 13.5, z: -16, rot: Math.PI / 2, half: 5.6, wide: 3.3, arch: 0.85 },
    { x: -13.5, z: 16, rot: Math.PI / 2, half: 5.6, wide: 3.3, arch: 0.85 },
  ],
  free(x, z, r) {
    // (r tells what is asking: the bare trees ask with 0.94, and their long branches hang right where the cameras are)
    if (r > 0.93 && r < 0.95 && edgeOf(x, z, 42, 33, 17) < 13) return false;
    if (Math.hypot(Math.abs(x) - CAMP, z) < r + 9.5) return false;
    if (Math.hypot(x, z) < r + 11) return false;
    // the straight way between the camps, the way to the winners, and nothing in front of the first picture
    if (Math.abs(x) < CAMP && Math.abs(z) < 3.4 + r) return false;
    if (Math.abs(x) < 5 + r && z > 0 && z < 58 + r) return false;
    for (const s of [-1, 1]) {
      if (Math.abs(x - s * 13.5) < 5.4 + r && Math.abs(z + s * 16) < 15 + r) return false;
      if (Math.hypot(x - s * 21, z - s * 18.5) < 5 + r) return false;
    }
    const e = edgeOf(x, z, 42, 33, 17);
    if (e < 0 && r > 1.5) return THICKETS.some(([tx, tz, tr]) => Math.hypot(x - tx, z - tz) < tr);
    // nothing leans on the fence, and nothing big stands between Børge and the field
    if (z < -33 && Math.abs(x - 2) < 17 + r && z > -50) return false;
    return Math.abs(e) > 1.1 + r;
  },
  ground(x, z, base) {
    const e = edgeOf(x, z, 42, 33, 17);
    const out = smoothstep(e, -2, 20);
    let y = base * lerp(0.16, 1, out);
    // a low knoll in the middle
    y += 1.1 * near(x, z, 0, 0, 3.5, 11);
    for (const s of [-1, 1]) {
      // two gullies where the brook has run, and across from each other two hills to look out from
      y += ditch(z, x, { x: -s * 16, z: s * 13.5, half: 6.5, ramp: 7, w0: 1.9, w1: 4.4, deep: 3.4 });
      y += 3.9 * near(x, z, s * 21, s * 18.5, 3.2, 10);
    }
    // trodden flat around the camps, at the fire, and where Børge sits
    for (const s of [-1, 1]) y = lerp(y, 0.4, near(x, z, s * CAMP, 0, 7.4, 13));
    y = lerp(y, 0.3, near(x, z, 0, 25.5, 6.4, 10));
    y = lerp(y, 0.2, near(x, z, 2, -45, 9, 16));
    return y;
  },
  party: [0, -7],
  gold: [0, 0],
  goldCams: [[-15.5, 7], [15.5, -7], [15.7, -1.5], [-15.5, -7]],
  gravity: 26,
  heavy: 26,
  jump: 11.2,
  fence: true,
  style: {
    dirt: ['#a87858', '#553829'],
    crust: '#e4ecfb',
    bits: ['#f4f8ff', '#e2ecff', '#7b553b', '#5b3f2c'],
    dust: '#e6efff',
    pole: ['#7c5236', '#d8323a'],
    pennants: ['#e02f3c', '#ffd21e', '#2f9e6a', '#ff8430', '#6f9bff', '#f4f5fa'],
    lamp: '#ffb050',
    wood: '#a06a3c',
    step: ['#5a74b8', 0.42],
    map: ['#dbe6ff', '#2f6a52'],
    camp: 26,
  },
};

// ───────────────────────────── the living room ─────────────────────────────

/** The room brings everything with it: furniture, fence, train, and the cat in the middle (see worlds/stue-land-plan.ts). */
const stue: FieldPlan = {
  world: 'stue',
  extent: ROOM_LAND.extent,
  ...ROOM_FIELD,
  heroes: ROOM,
  tour: [shot([-17, 9, 9], [-46, 9, -6], 52), shot([-3, 13, 19], [6, 4, -40], 50), shot([18, 9, 12], [96, 15, -6], 48), shot([3, 6, 31], [0, 5, 0], 46)],
  home: shot([0, 44, 55], [0, 0, -3], 46),
  turn: ROOM_LAND.turn,
  // (the tents need a unit more to the fence than there is)
  camps: { kids: [-36, 0], adults: [36, 0] },
  decks: [],
  free: () => false,
  party: [0, 14],
  gold: [0, 17.5],
  goldCams: [[2.5, 16], [-2.5, 16], [6, 15], [-6, 15]],
  gravity: 26,
  heavy: 26,
  jump: 11.2,
  fence: false,
  style: {
    dirt: ['#d8c49a', '#7a5230'],
    crust: '#d8c49a',
    bits: ['#b3202a', '#e9dfca', '#1f5f4e', '#274a86', '#d9a441'],
    dust: '#a8907a',
    pole: ['#f4f5fa', '#d8323a'],
    pennants: ['#e02f3c', '#ffd21e', '#2f9e6a', '#ff8430', '#6f9bff', '#f4f5fa'],
    lamp: '#ffb050',
    wood: '#a06a3c',
    step: ['#000000', 0],
    map: ['#7c4a36', '#e0b27a'],
    camp: 8,
    actors: [1.25, 2],
  },
};

export const PLANS: Partial<Record<WorldId, FieldPlan>> = { maane: moon, skov, stue };

export const planOf = (w: WorldId): FieldPlan => PLANS[w] ?? moon;
