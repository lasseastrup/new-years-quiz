import * as THREE from 'three';
import type { Hero } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The floor plan of the big living room, seen from above (north = −z):
//
//        sofa          windows, moon, snow             piano
//      ┌──────────────┬───────────────────────────────────┐
//      │ ▓▓▓sofa▓▓▓▓  │ station   toy chest      teddy     │
//      │ ▓▓(run ▓▓▓▓  ├╌╌╌╌╌╌╌╌╌╌╌railway╌╌╌╌╌╌╌╌┐          │
//      │ ▓▓under)▓▓▓  │  chess      block castle ┊          │
//  tree│      books     \                     /  ┊ E camp  │ fire-
//      │ W camp ┊      THE  CAT  on the rug      ┊         │ place
//      │        ┊     /                      \     books   │
//      │        ┊ doll's house    (podium)     ▓▓▓▓▓▓▓▓▓   │
//      │        └╌╌╌╌╌╌╌╌╌╌╌railway╌╌╌╌╌╌╌╌╌ ▓▓dining▓▓   │
//      │ armchair, lamp    the door          ▓▓table▓▓▓   │
//      └──────────────────────────┴ ─ ─ ─┴────── tv ──────┘
//
//  Turn the plan half way round and it's nearly the same: sofa ↔ table,
//  castle ↔ doll's house. Both camps have as much to hide behind.
// ─────────────────────────────────────────────────────────────────────────────

/** Where they may run: ±hx, ±hz around the middle, with round corners. The fence stands right on this edge. */
export const ROOM_FIELD = { hx: 46, hz: 42, corner: 7 };

/** Two open spots at opposite ends, as far from the cat. */
export const ROOM_CAMPS = [
  { x: -37, z: 0, r: 7 },
  { x: 37, z: 0, r: 7 },
];

/** For `makeLand`. The light is composed for this very room, so it isn't turned. */
export const ROOM_LAND = { extent: 62, turn: 0, shadows: 46 };

/** The walls (inner sides) and the ceiling. */
export const WALL = { w: -104, e: 98, n: -96, s: 94, top: 88 };

/** The three windows: their middles along the north wall, half their width, sill and top. */
export const WINDOWS = { x: [-6, 30, 66], hw: 14, y0: 21, y1: 79 };

/** The moon stands in the north-east … */
export const MOON = { az: 20, el: 32 };
/** From the floor towards the moon. */
export const moonDir = (): THREE.Vector3 => {
  const [a, e] = [THREE.MathUtils.degToRad(MOON.az), THREE.MathUtils.degToRad(MOON.el)];
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
};

/** … and the railway runs around the field: a rectangle with round corners. */
export const TRACK = { hx: 50.5, hz: 36.5, r: 16, speed: 7 };

/**
 * Where the heaps of wrapping paper lie (radius 2.5): nine pairs, each with its twin on the other side of the cat, at
 * least 13 from both camps, off the rails, and with room to run around them. Every one is a `spot` of the world, too.
 */
export const ROOM_HEAPS: { x: number; z: number }[] = [
  [14, 5.5], [8.5, -10], [23.5, -11], [28.5, 14.5], [9.5, 23.5], [42, -14.5], [40.5, -30], [41, 29.5, -40, -30.5], [16.5, -31.5, -17.5, 31.5],
].flatMap(([x, z, u = -x, v = -z]) => [{ x, z }, { x: u, z: v }]);

const HALF = Math.PI / 2;

/** All the landmarks. */
export const ROOM: Hero[] = [
  { kind: 'room', x: 0, z: 0, r: 0 },
  { kind: 'catnap', x: 0, z: 0, r: 9 },
  { kind: 'roomrug', x: 0, z: 0, r: 0, scale: 27 },
  // what stands along the walls
  { kind: 'roomtree', x: -76, z: 4, r: 27 },
  { kind: 'roomfire', x: WALL.e, z: 0, rot: -HALF, r: 30 },
  { kind: 'roomtv', x: 50, z: WALL.s, rot: Math.PI, r: 34 },
  { kind: 'roomshelf', x: -70, z: WALL.s, rot: Math.PI, r: 24 },
  { kind: 'roomclock', x: -32, z: WALL.s, rot: Math.PI, r: 8 },
  { kind: 'roompiano', x: WALL.e, z: -62, rot: -HALF, r: 24 },
  { kind: 'roomarmchair', x: -67, z: 53, rot: 2.3, r: 24 },
  { kind: 'roomlamp', x: -88, z: 34, r: 8 },
  { kind: 'roomchest', x: 40, z: -60, rot: -0.12, r: 20 },
  // the two to run under
  { kind: 'roomsofa', x: -52, z: -43, r: 40 },
  { kind: 'roomtable', x: 45, z: 41, r: 34 },
  // toys as houses and streets
  { kind: 'castle', x: 27, z: -20.8, rot: -0.35, scale: 0.94, r: 13 },
  { kind: 'dollhouse', x: -26.4, z: 20.6, rot: Math.PI - 0.2, r: 14 },
  { kind: 'bookgate', x: -28.5, z: -15.5, rot: 0.06, r: 12 },
  { kind: 'bookgate', x: 28.5, z: 15.5, rot: Math.PI + 0.06, r: 12 },
  { kind: 'chess', x: 3.2, z: -24.2, rot: 0.16, r: 11 },
  { kind: 'trollbox', x: -12.5, z: 27.5, rot: 2.6, r: 4 },
  { kind: 'tinrobot', x: 12.5, z: 27.5, rot: -2.6, r: 4 },
  { kind: 'guard', x: -42.8, z: -8.4, rot: 0.75, r: 3.4 },
  { kind: 'guard', x: 42.8, z: 8.4, rot: Math.PI + 0.75, r: 3.4 },
  { kind: 'station', x: 5, z: -46, r: 8 },
  { kind: 'musicbox', x: 19, z: -45.5, rot: -0.2, r: 5 },
  { kind: 'roombear', x: 61, z: -47, rot: -0.7, scale: 0.95, r: 8 },
  { kind: 'roomtrain', x: 0, z: 0, r: 0 },
  { kind: 'roommouse', x: 0, z: 0, r: 0 },
  { kind: 'roomedge', x: 0, z: 0, r: 0 },
  { kind: 'roombits', x: 0, z: 0, r: 0 },
];

/** From under the sofa, along the railway, to the hole behind the piano. */
export const MOUSE_WAY: [number, number, number][] = [[-22, 0, -47], [-13, 0, -40.4], [-9, 0, -39.4], [6, 0, -38.8], [21, 0, -39.4], [33, 0, -41], [50, 0, -52], [70, 0, -78]];
