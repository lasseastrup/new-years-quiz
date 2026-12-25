import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import type { ViewFx } from '../../engine/gfx/pipeline.ts';
import type { Shot } from '../worlds/kit.ts';
import { DECK_Y, DECK_Z, PIN_Z, runX, runY, TOP_Z } from './lanes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Keglekampen's cameras: one per lane. With four players the pictures are tall
//  and narrow, like the lanes themselves, and look down on them; with two they
//  are wide enough to stand closer.
// ─────────────────────────────────────────────────────────────────────────────

/** At the top behind the ball, over the shoulder on the way down, or in front of the pins. */
export type Where = 'top' | 'run' | 'pins' | 'spare';

/** What a camera follows. */
export interface Followed {
  /** The middle of the lane, and which side of the alley it's on (−1 left, 1 right). */
  mid: number;
  side: number;
  /** The ball: from side to side, up and down (its underside), along the lane, and how fast. */
  u: number;
  y: number;
  z: number;
  v: number;
}

const { clamp, lerp } = THREE.MathUtils;
const P = new THREE.Vector3();
const L = new THREE.Vector3();

export class LaneCam {
  readonly pos = new THREE.Vector3();
  readonly look = new THREE.Vector3();
  fov = 58;
  /** 0–1: something has just hit something. It dies out by itself. */
  shake = 0;
  private goalFov = 58;
  private rush = 0;
  private time: number;

  constructor(
    readonly cam: THREE.PerspectiveCamera,
    private readonly fx: ViewFx,
    private readonly tall: boolean,
    seed: number,
  ) {
    this.time = seed * 9;
  }

  /** Where it wants to be (into P and L); returns how quickly it goes there. */
  private goal(where: Where, f: Followed, t: number): number {
    const { mid, side, tall } = { ...f, tall: this.tall };
    this.rush = 0;
    if (where === 'top') {
      // from the outside, so that the one who pushes doesn't hide what's coming. (In a narrow picture
      // it looks straight at the player's own pins, or they'd be the neighbour's that stand in the middle)
      const x = runX(TOP_Z, mid);
      const top = runY(TOP_Z);
      if (tall) {
        P.set(x + side * 1.15, top + 7.6, TOP_Z + 12.6);
        L.set(x + side * 0.79, top - 1.75, TOP_Z - 7.5);
        this.goalFov = 61;
      } else {
        P.set(x + side * 2.6, top + 6.6, TOP_Z + 12);
        L.set(x + side * 0.86, top - 1.6, TOP_Z - 8.1);
        this.goalFov = 56;
      }
      return 5;
    }
    if (where === 'run') {
      // over the shoulder: whoever is on top mustn't hide what's in the way. It looks where the run goes,
      // and it's higher where it's steep, or the ball hides the run in front of it
      const far = clamp((f.v - 9) / 16, 0, 1);
      const ahead = f.z - (tall ? 12 : 10);
      const steep = clamp((runY(f.z + 3) - runY(f.z - 5)) / 8, 0, 0.5);
      const floor = runY(Math.max(DECK_Z, ahead));
      const jump = (f.y - runY(f.z)) * 0.4;
      const x = runX(f.z, mid) + f.u;
      if (tall) {
        P.set(x + side * 2.4, f.y + 8.3 + steep * 8, f.z + 10.4 + far * 1.2);
        L.set(runX(ahead, mid) + f.u * 0.35, floor + 3.2 + jump, ahead);
        this.goalFov = 68 + far * 8;
      } else {
        P.set(x + side * 2.9, f.y + 6.5 + steep * 11, f.z + 8.2 + far * 1.4);
        L.set(runX(ahead, mid) + f.u * 0.35 - side * 0.2, floor + 0.6 + jump, ahead);
        this.goalFov = 58 + far * 14;
      }
      this.rush = clamp((f.v - 17) / 10, 0, 1) * (tall ? 0.09 : 0.11);
      return 9;
    }
    // in front of the pins, with the board over them and the one who lives here behind
    const spare = where === 'spare' ? 1 : 0;
    if (tall) {
      P.set(mid + side * 2.7, DECK_Y + 5.5 + spare * 1.1, PIN_Z + 16.6 + spare * 0.6);
      L.set(mid - side * 0.35, DECK_Y + 2.9 - spare * 0.4, PIN_Z - 0.6);
      this.goalFov = 59;
    } else {
      P.set(mid + side * 2.4, DECK_Y + 3.9 + spare * 0.7, PIN_Z + 12.6 + spare * 0.8);
      L.set(mid - side * 0.1, DECK_Y + 2.7 - spare * 0.3, PIN_Z - 0.8);
      this.goalFov = 54;
    }
    return where === 'pins' && t < 0.6 ? 7 : 4;
  }

  /** `t`: seconds since it went there. `shaking`: something shakes the whole place (turned down already). */
  update(dt: number, where: Where, f: Followed, t: number, shaking: number): void {
    const k = this.goal(where, f, t);
    this.time += dt;
    this.fx.zoom += (this.rush - this.fx.zoom) * (1 - Math.exp(-dt * 7));
    this.pos.lerp(P, 1 - Math.exp(-dt * k));
    this.look.lerp(L, 1 - Math.exp(-dt * k * 1.25));
    this.fov += (this.goalFov - this.fov) * (1 - Math.exp(-dt * 4));
    this.shake *= Math.exp(-dt * 6);
    this.place(Math.max(this.shake * CONFIG.look.shake, shaking * 0.7));
  }

  /**
   * The way in. At 0 all of them stand in the same place, and each shows its own slice of
   * one big picture (`slice`: how many pictures it lies from the middle), so nobody can
   * see that it has been cut up. At 1 each is behind its own player.
   */
  enter(from: Shot, slice: number, k: number, f: Followed): void {
    this.goal('top', f, 0);
    this.pos.lerpVectors(from.pos, P, k);
    this.look.lerpVectors(from.look, L, k);
    this.fov = lerp(from.fov, this.goalFov, k);
    // (set by hand: setViewOffset() would change the camera's aspect ratio as well)
    this.cam.view = k < 1 ? { enabled: true, fullWidth: 1, fullHeight: 1, offsetX: slice * (1 - k), offsetY: 0, width: 1, height: 1 } : null;
    this.place(0, true);
  }

  private place(shake: number, fresh = false): void {
    const { cam } = this;
    cam.position.copy(this.pos);
    if (shake > 0.01) {
      const t = this.time * 30;
      cam.position.x += Math.sin(t) * 0.16 * shake;
      cam.position.y += Math.sin(t * 1.31 + 2) * 0.16 * shake;
    }
    cam.lookAt(this.look);
    if (!fresh && Math.abs(cam.fov - this.fov) < 0.02) return;
    cam.fov = this.fov;
    cam.updateProjectionMatrix();
  }
}
