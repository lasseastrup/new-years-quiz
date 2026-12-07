import type * as THREE from 'three';
import type { World3D } from '../engine/world.ts';

export interface SpecCtx {
  world: World3D;
  camera: THREE.PerspectiveCamera;
  /** Seconds since the spectacle started. */
  time: number;
  /** 1 on every beat of the music, decaying to 0 before the next. */
  beat: number;
  /** An environment map of the night (for shiny things). */
  env: () => THREE.Texture;
  /** The 3D Kurt model (the giant hologram is a copy of it). */
  kurt: () => THREE.Object3D | null;
  /**
   * 1 with few effects on, down to about 0.6 when everything is on: the big
   * glowing effects multiply their brightness by it, so the screen never turns white.
   */
  glow: number;
  /**
   * Drawing-buffer height / 1080. Point sprites are sized in pixels, so they
   * multiply by this to look the same on a projector, a laptop and a 4K screen.
   */
  pixelScale: number;
  /** How far another effect has faded in (0–1). */
  amount: (id: string) => number;
}

export interface Effect {
  readonly id: string;
  /** Where the camera goes to show the upgrade off: [position], [look-at target]. */
  readonly look: { pos: THREE.Vector3Tuple; target: THREE.Vector3Tuple };
  /** Build the objects (once, the first time the effect is switched on). */
  build(ctx: SpecCtx): THREE.Object3D | null;
  /** Every frame once built; `a` glides 0 → 1 when on and back to 0 when off. */
  update(dt: number, a: number, ctx: SpecCtx): void;
}

/** Common camera moves for showing upgrades off (the board camera is at [0, 7.4, 21.5]). */
export const LOOK = {
  sky: { pos: [0, 5, 30], target: [0, 120, -400] },
  high: { pos: [0, 4, 28], target: [0, 260, -700] },
  left: { pos: [6, 6, 30], target: [-300, 170, -700] },
  right: { pos: [-6, 6, 30], target: [300, 170, -700] },
  wide: { pos: [0, 15, 52], target: [0, 24, -80] },
  ground: { pos: [0, 24, 50], target: [0, 0, -50] },
  board: { pos: [0, 8.2, 17.5], target: [0, 7.4, 0] },
} as const satisfies Record<string, Effect['look']>;
