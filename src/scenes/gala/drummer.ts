import * as THREE from 'three';
import { cyl, ring } from '../../figures/shapes.ts';
import { byeKede, slim } from '../../games/final/guards.ts';
import { LittleKede } from '../../games/boss/friend.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';
import { DESK, FLOOR } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE DRUMMER. The one who wanted to join in more than anybody else has been
//  given the most important job of the evening. (Without a drum roll it's only
//  somebody who gets a thing.)
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** Next to Kurt's desk, in front of the kids' tower. */
export const DRUM = new THREE.Vector3(DESK.x - 3.4, FLOOR, 2.2);
/** How big it is (of the monster). */
const SIZE = 0.058;

/** A big parade drum: red, with golden rims and a white zigzag of cord. It stands on three legs, or hangs on somebody. */
export function paradeDrum(mats: Mats, legs: boolean, into = new THREE.Group()): THREE.Group {
  const b = new Build();
  const gloss = mats.get('gloss');
  const gold = mats.get('gold');
  const R = 0.82;
  const H = 0.86;
  b.at([0, 1.0, 0], [0.32, 0, 0]);
  b.add(gloss, cyl(R, R, H, 44, true), '#c4232f');
  for (const s of [-1, 1]) {
    b.add(gold, ring(R + 0.03, 0.065, 48, 10), '#ffc04a', [0, (s * H) / 2, 0], [PI / 2, 0, 0]);
    b.add(mats.get('matte'), cyl(R - 0.01, R - 0.01, 0.03, 44), '#fff4e0', [0, (s * H) / 2, 0]);
  }
  const n = 9;
  for (let i = 0; i < n * 2; i++) {
    const a = (i / (n * 2)) * PI * 2;
    const c = ((i + 1) / (n * 2)) * PI * 2;
    const up = i % 2 ? 1 : -1;
    const p = new THREE.Vector3(Math.sin(a) * (R + 0.03), (up * H) / 2 - up * 0.06, Math.cos(a) * (R + 0.03));
    const q = new THREE.Vector3(Math.sin(c) * (R + 0.03), (-up * H) / 2 + up * 0.06, Math.cos(c) * (R + 0.03));
    b.add(mats.get('cloth', 0.4), new THREE.TubeGeometry(new THREE.LineCurve3(p, q), 1, 0.03, 6), '#fff4e0');
  }
  b.at([0, 0, 0]);
  if (legs) for (const a of [0.5, 2.6, 4.7]) b.add(gold, cyl(0.045, 0.045, 0.95, 10), '#ffc04a', [Math.sin(a) * 0.52, 0.42, Math.cos(a) * 0.52], [Math.cos(a) * 0.22, 0, -Math.sin(a) * 0.22]);
  b.add(gloss, box(0.02, 0.02, 0.02, 0.005), '#c4232f', [0, 0.02, 0]);
  b.into(into);
  return into;
}

export class Drummer {
  readonly drum = new THREE.Group();
  readonly little: LittleKede | null;
  private side = 0;
  private hot = 0;
  private jump = 0;

  /** `there` = the family has met it (without the boss there's only a drum that plays by itself). */
  constructor(parent: THREE.Object3D, mats: Mats, there: boolean) {
    paradeDrum(mats, true, this.drum);
    this.drum.position.copy(DRUM).add(new THREE.Vector3(0.45, 0, 1.05));
    this.drum.rotation.y = 0.42;
    parent.add(this.drum);
    this.little = there ? slim(new LittleKede(parent, SIZE)) : null;
    if (this.little) {
      this.little.root.position.copy(DRUM);
      this.little.root.rotation.y = 0.42;
      this.little.dancing = true;
      this.little.mood('happy');
    }
  }

  /** One stroke, left and right in turns. */
  hit(k = 1): void {
    this.side = 1 - this.side;
    this.hot = 0.5;
    this.jump = Math.min(1, this.jump + 0.4 * k);
    const l = this.little;
    if (!l) return;
    l.dancing = false;
    l.kede.speed = 26;
    l.kede.hands[this.side].set(this.side ? 5.5 : -5.5, 17.5, 17);
    l.kede.hands[1 - this.side].set(this.side ? -8 : 8, 27 + k * 5, 14);
    l.kede.to.tilt = (this.side ? 1 : -1) * 0.07;
    l.kede.to.crouch = 1.5;
  }
  /** Somebody got something. It's happy for them. */
  cheer(): void {
    this.little?.cheer();
    this.hot = 0.9;
    if (this.little) this.little.dancing = false;
  }

  update(dt: number, beat: number | null): void {
    this.jump *= Math.exp(-dt * 14);
    this.drum.scale.set(1 + this.jump * 0.03, 1 - this.jump * 0.05, 1 + this.jump * 0.03);
    const l = this.little;
    if (!l) return;
    if (this.hot > 0 && (this.hot -= dt) <= 0) {
      l.dancing = true;
      l.kede.speed = 14;
    }
    l.update(dt, beat);
  }

  dispose(): void {
    if (this.little) byeKede(this.little);
  }
}
