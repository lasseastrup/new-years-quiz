import type { Hold, V3, Wind } from './stuff.ts';
import type * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  The joints of a figure. The whole body is one skin over these; each piece of
//  clothing is made in the space of the limb it's on (a sleeve with the shoulder
//  at 0, a trouser leg with the hip at 0) and says which joints it follows.
// ─────────────────────────────────────────────────────────────────────────────

/** Numbers in the skeleton. Two for right (−x) and left (+x). */
export const J = {
  body: 0,
  chest: 1,
  leg: [2, 5],
  knee: [3, 6],
  shin: [4, 7],
  arm: [8, 11],
  elbow: [9, 12],
  fore: [10, 13],
  /** Joints an outfit adds itself (a tail, wings). */
  own: 14,
} as const;

export const HIP: readonly V3[] = [[-0.17, 0.72, 0], [0.17, 0.72, 0]];
export const SHOULDER: readonly V3[] = [[-0.47, 1.36, 0], [0.47, 1.36, 0]];
/** How far down the arm the elbow is, how far down the leg the knee is, and where the chest breathes from. */
export const ELBOW = -0.25;
export const KNEE = -0.33;
export const CHEST = 1.1;

/** Halfway between two bones the skin follows a joint that has turned half as much: then it never gets thin in the bend. */
const bend = (up: number, mid: number, low: number, at: number, soft: number): Hold => (_x, y) => {
  const t = (y - at) / soft;
  if (t >= 1) return [up, 1, 0, 0];
  if (t <= -1) return [low, 1, 0, 0];
  return t > 0 ? [mid, 1 - t, up, t] : [mid, 1 + t, low, -t];
};
export const onArm = (i: number): Hold => bend(J.arm[i], J.elbow[i], J.fore[i], ELBOW, 0.1);
export const onLeg = (i: number): Hold => bend(J.leg[i], J.knee[i], J.shin[i], KNEE, 0.13);
export const onChest: Hold = (_x, y) => {
  const t = Math.min(1, Math.max(0, (y - 0.84) / 0.2));
  return t <= 0 ? [J.body, 1, 0, 0] : t >= 1 ? [J.chest, 1, 0, 0] : [J.chest, t, J.body, 1 - t];
};

/** A joint an outfit brings along: what it hangs on, where, and how it moves. */
export interface Limb {
  /** The joint it's fastened to: a number from J, or from `own` and up. */
  on: number;
  at: V3;
  rot?: V3;
  move?: (o: THREE.Object3D, w: Wind) => void;
}
