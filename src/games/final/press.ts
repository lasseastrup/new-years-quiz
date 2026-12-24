import * as THREE from 'three';
import type { Shoot } from '../arcade/paparazzi.ts';
import type { ArcadeView } from '../arcade/view.ts';
import { everyShadow } from './rehearse.ts';
import { RINK } from './things.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE EVENING'S SECRET PHOTOGRAPHER goes to the match as well (see
//  arcade/paparazzi.ts), and the ceremony shows what he got. Left to himself
//  he'd stay on the viewers' side, where he'd see the backs of half the
//  drivers. Here he stands on the ice in front of whoever it's about, and
//  nothing big is allowed to be between them.
// ─────────────────────────────────────────────────────────────────────────────

/** Something that can be in the way, and how big it is. */
export interface Bulk {
  root: THREE.Object3D;
  r: number;
}

/** Radians away from straight in front: a little from the side is best. */
const SIDES = [0.42, -0.42, 0.72, -0.72, 0.12, 1.02, -1.02, 1.3, -1.3];
/** What's nearer to him than this isn't in the picture (in sizes of whoever it's about, seen from there; as in paparazzi.ts). */
const NEAR = 2.2;
/** Half the width of a 4:3 picture taken with his usual lens, at a distance of 1. */
const WIDE = 0.41;

const dir = new THREE.Vector3();
const d = new THREE.Vector3();
const q = new THREE.Quaternion();

export class Press {
  /** What has to step aside for as long as the picture takes. */
  readonly away: THREE.Object3D[] = [];

  /** Finds a place on the ice in front of somebody. False = there's nothing to see from anywhere. */
  stand(who: THREE.Object3D, s: Shoot, things: readonly Bulk[]): boolean {
    who.getWorldQuaternion(q);
    dir.set(0, 0, 1).applyQuaternion(q);
    const face = Math.atan2(dir.x, dir.z);
    s.up = 0.2 + Math.random() * 0.14;
    let best = -Infinity;
    for (const turn of SIDES) {
      const k = 1 - Math.abs(Math.abs(turn) - 0.42) * 0.7 + Math.random() * 0.2 + this.look(face + turn, s, things, null);
      if (k > best) [best, s.az] = [k, face + turn];
    }
    this.away.length = 0;
    if (best < 0) return false;
    this.look(s.az, s, things, this.away);
    return true;
  }

  /** Several of them side by side in the middle of the ice, from close up with a wide lens: `half` = how far out the last ones are. */
  group(s: Shoot, half: number): void {
    const dist = 8 + half * 0.52;
    s.look.x = 0;
    s.look.y += half * 0.32;
    Object.assign(s, { az: 0.08, up: 0.13, fov: 2 * THREE.MathUtils.radToDeg(Math.atan(((half + 0.6) / dist) * 0.75)), blur: 0.45, dist, size: 2.6 });
  }

  /** How much there is in the way from there (0 = nothing), and what. */
  private look(az: number, s: Shoot, things: readonly Bulk[], out: THREE.Object3D[] | null): number {
    dir.set(Math.sin(az), 0, Math.cos(az));
    const near = NEAR * s.size;
    let k = 0;
    // the boards and the nets: he'd have to take the picture through them
    d.copy(s.look).addScaledVector(dir, near);
    if (Math.abs(d.z) > RINK.HW - 0.4 || Math.abs(d.x) > RINK.HL - 0.4) k -= 0.9;
    for (const x of [-RINK.HL, RINK.HL]) {
      for (const z of [-RINK.GOAL, RINK.GOAL]) {
        d.set(x, 0, z).sub(s.look).setY(0);
        const ahead = d.dot(dir);
        if (ahead > 0 && ahead < near + 0.3 && d.addScaledVector(dir, -ahead).length() < (s.dist - ahead) * WIDE) k -= 0.5;
      }
    }
    for (const o of things) {
      if (!o.root.visible) continue;
      o.root.getWorldPosition(d).sub(s.look).setY(0);
      const ahead = d.dot(dir);
      if (ahead < -o.r || ahead - o.r > near) continue;
      const side = d.addScaledVector(dir, -ahead).length();
      if (side - o.r > (s.dist - ahead) * WIDE) continue;
      const cut = ahead + o.r > near;
      const hides = ahead > 0 && side < o.r + 0.7 * s.size;
      // (right beside them it belongs in the picture)
      if (!cut && !hides) k += 0.15;
      else {
        k -= hides ? 0.7 : 0.3;
        out?.push(o.root);
      }
    }
    return k;
  }

  /**
   * One picture for the bin, taken before anybody looks: then all his equipment
   * is ready, and nothing stops for the first real one. `shown` = what isn't
   * there yet, but will be: once it has been in a picture, the graphics card
   * knows it, and it can turn up in the middle of the match without a jolt.
   */
  rehearse(view: ArcadeView, shown: THREE.Object3D[], done: () => void): void {
    const head = new THREE.Object3D();
    const cam = new THREE.PerspectiveCamera(60, 4 / 3, 0.3, 400);
    cam.position.set(0, 26, 26);
    cam.lookAt(0, 0, 0);
    cam.updateMatrixWorld(true);
    const kinds = everyShadow();
    kinds.root.visible = false;
    view.scene.add(kinds.root);
    const over = () => {
      kinds.dispose();
      done();
    };
    view.photo = { cam, index: 0, focus: 30, blur: 0.85, shown: [...shown, kinds.root], gone: [], face: { head, r: 0.5 }, done: over };
  }
}
