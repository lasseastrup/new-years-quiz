import * as THREE from 'three';
import type { Player } from '../arcade/arcade.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The snow in front of KEDEZILLA: where everybody runs, and what the attacks
//  need to know about the ones who do.
// ─────────────────────────────────────────────────────────────────────────────

/** Red = here it hurts. The same red for every attack. */
export const DANGER = '#ff2036';
export const NEAR = 21;
export const FAR = 1;
export const HALF = 18.5;
/** The middle of the field. */
export const MID = 11;

/** One of the four, on foot. */
export interface Runner {
  p: Player;
  /** Whose paint: everybody has their own colour. */
  css: string;
  color: THREE.Color;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** Seconds left asleep (0 = awake): grey, slow, yawning. */
  asleep: number;
  /** Nothing can happen to them for this long. */
  safe: number;
  reload: number;
  /** Super balloons in the pocket. */
  supers: number;
  /** How drowsy the projector has made them (0–1). */
  drowsy: number;
  /** Knocked over: seconds left. */
  down: number;
  spin: number;
  land: number;
  /** They run here by themselves, until somebody takes the stick. */
  goal: [x: number, z: number] | null;
}

export type Struck = (r: Runner, from: THREE.Vector3, power?: number) => void;

/** What all the attacks have in common. They're built once, and hide when they're over. */
export interface Attack {
  readonly root: THREE.Object3D;
  readonly on: boolean;
  update(dt: number, runners: Runner[], struck: Struck): void;
  /** How bad an idea it is to stand here a moment from now (0–1): the computer's players look at this. */
  danger(x: number, z: number): number;
  /** The computer's players jump now. */
  jump?(r: Runner): boolean;
  /** Put everything away at once. */
  clear(): void;
}

export const clampField = (p: THREE.Vector3, r = 0.8): void => {
  p.x = THREE.MathUtils.clamp(p.x, -HALF + r, HALF - r);
  p.z = THREE.MathUtils.clamp(p.z, FAR + r, NEAR - r);
};
