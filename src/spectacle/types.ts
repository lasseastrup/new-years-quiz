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
  /** It stands behind the houses, so nobody can see it in the ice. */
  readonly far?: boolean;
  /** Where the camera goes to show the upgrade off: [position], [look-at target]. */
  readonly look: { pos: THREE.Vector3Tuple; target: THREE.Vector3Tuple };
  /** Build the objects (once, the first time the effect is switched on). */
  build(ctx: SpecCtx): THREE.Object3D | null;
  /** Every frame once built; `a` glides 0 → 1 when on and back to 0 when off. */
  update(dt: number, a: number, ctx: SpecCtx): void;
  /** Something big the scene can ask for (the giant rocket's 'launch'). */
  act?(what: string): void;
}
