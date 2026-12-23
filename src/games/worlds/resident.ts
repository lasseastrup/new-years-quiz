import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Every world has somebody who lives there: the cat in the living room, the
//  octopus in the sea … They watch the game, and when they've had enough they
//  join in. The games only know this much about them:
// ─────────────────────────────────────────────────────────────────────────────

export interface Resident {
  readonly root: THREE.Object3D;
  /** What the players call it ("Katten"). */
  readonly name: string;
  /** Look at this point (in the world). */
  watch(at: THREE.Vector3): void;
  /** 0 = half asleep, 1 = wide awake and up to something. */
  awake: number;
  /** Strike a point on the court. `hit` is called when it lands, `threat` counts up before. Resolves when it's over. */
  strike(at: THREE.Vector3, hit: () => void): Promise<void>;
  /** 0–1 while a strike is on its way. */
  readonly threat: number;
  /** How wide a strike is. */
  readonly reach: number;
  update(dt: number): void;
}
