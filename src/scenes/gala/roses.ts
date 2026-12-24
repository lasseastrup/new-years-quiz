import * as THREE from 'three';
import { rand } from '../../engine/util.ts';
import { ball, cyl, pill } from '../../figures/shapes.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';
import { FLOOR, PODIUM } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT THE AUDIENCE THROWS. Roses, mostly – but whoever has a controller in
//  their hands can throw whatever's lying on the sofa: ducks, slippers, a fish.
//  It lands on the stage and stays there for a while.
// ─────────────────────────────────────────────────────────────────────────────

const EACH = 14;
const PI = Math.PI;

interface Thing {
  kind: number;
  n: number;
  at: THREE.Vector3;
  v: THREE.Vector3;
  turn: THREE.Euler;
  spin: THREE.Vector3;
  size: number;
  t: number;
  still: boolean;
}

/** What it is, and how it lies on the floor. */
const KINDS: ((b: Build, mats: Mats) => void)[] = [
  // a rose
  (b, m) => {
    const [cloth, gloss] = [m.get('matte'), m.get('gloss')];
    b.add(cloth, cyl(0.03, 0.03, 0.95, 7), '#2f9e44', [0, -0.42, 0]);
    for (const [y, a] of [[-0.35, 0.5], [-0.6, -0.7]] as const) b.add(cloth, ball(0.12, 10, 6), '#37b24d', [Math.sin(a) * 0.14, y, 0.02], [0, 0, a], [0.5, 1, 0.22]);
    b.add(cloth, ball(0.15, 14, 10), '#c4163a', [0, 0.1, 0], [0, 0, 0], [1, 1.1, 1]);
    for (let i = 0; i < 5; i++) b.add(gloss, ball(0.13, 10, 8), i % 2 ? '#e8234f' : '#ff3d68', [Math.sin((i / 5) * PI * 2) * 0.1, 0.1 + (i % 2) * 0.05, Math.cos((i / 5) * PI * 2) * 0.1], [0.5, (i / 5) * PI * 2, 0], [1, 1, 0.5]);
  },
  // a duck for the bath
  (b, m) => {
    const g = m.get('gloss');
    b.add(g, ball(0.32, 18, 12), '#ffd43b', [0, 0, 0], [0, 0, 0], [0.9, 0.75, 1.15]);
    b.add(g, ball(0.21, 16, 12), '#ffd43b', [0, 0.34, 0.2]);
    b.add(g, ball(0.1, 10, 8), '#ff8a1f', [0, 0.31, 0.42], [0, 0, 0], [1, 0.45, 1]);
    for (const s of [-1, 1]) b.add(g, ball(0.035, 8, 6), '#20243a', [s * 0.09, 0.4, 0.37]);
    b.add(g, ball(0.12, 10, 8), '#ffc21a', [0, 0.1, -0.36], [0.7, 0, 0], [0.7, 0.5, 1.2]);
  },
  // a slipper
  (b, m) => {
    const c = m.get('cloth', 0.6);
    b.add(m.get('matte'), box(0.38, 0.09, 0.9, 0.04), '#5b3a22', [0, 0, 0]);
    b.add(c, ball(0.24, 16, 10), '#e0457b', [0, 0.1, 0.2], [0, 0, 0], [0.86, 0.72, 1.12]);
    b.add(m.get('matte'), ball(0.11, 10, 8), '#ffffff', [0, 0.28, 0.28]);
  },
  // somebody always brings a fish
  (b, m) => {
    const g = m.get('gloss');
    b.add(g, pill(0.17, 0.42), '#5aa9e6', [0, 0, 0], [PI / 2, 0, 0], [0.62, 1, 1]);
    b.add(g, ball(0.16, 10, 6), '#3d8bff', [0, 0, -0.52], [0, 0, 0], [0.22, 1.25, 0.7]);
    for (const s of [-1, 1]) {
      b.add(g, ball(0.05, 8, 6), '#ffffff', [s * 0.09, 0.05, 0.3]);
      b.add(g, ball(0.027, 8, 6), '#20243a', [s * 0.125, 0.05, 0.315]);
    }
  },
];
const LIE = [0.12, 0.24, 0.06, 0.1];

export class Roses {
  readonly root = new THREE.Group();
  private readonly meshes: THREE.InstancedMesh[][] = [];
  private readonly things: Thing[] = [];
  private readonly next = [0, 0, 0, 0];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();

  constructor(mats: Mats) {
    KINDS.forEach((make, kind) => {
      const b = new Build();
      make(b, mats);
      const parts = new THREE.Group();
      this.meshes.push(
        b.into(parts).map((p) => {
          const im = new THREE.InstancedMesh(p.geometry, p.material as THREE.Material, EACH);
          im.frustumCulled = false;
          im.castShadow = quality.tier.density > 0.6;
          this.root.add(im);
          return im;
        }),
      );
      for (let n = 0; n < EACH; n++) {
        this.things.push({ kind, n, at: new THREE.Vector3(0, -9, 0), v: new THREE.Vector3(), turn: new THREE.Euler(), spin: new THREE.Vector3(), size: 0, t: 99, still: true });
        this.put(this.things[this.things.length - 1]);
      }
    });
  }

  /** From the sofa, over the camera's shoulder. `side`: −1 = the kids sit on the left. */
  toss(side: number): void {
    const kind = Math.random() < 0.5 ? 0 : 1 + Math.floor(Math.random() * 3);
    const n = this.next[kind]++ % EACH;
    const o = this.things[kind * EACH + n];
    o.at.set(side * rand(4, 10), 1.2, 17);
    const to = new THREE.Vector3(rand(-5.4, 5.4), 0, PODIUM.z + rand(-0.6, 5.6));
    // (not right on the head of whoever's getting a prize. Mostly.)
    if (Math.abs(to.x) < 1.2 && Math.random() < 0.75) to.x += Math.sign(to.x || 1) * 1.8;
    const T = rand(0.95, 1.25);
    o.v.set((to.x - o.at.x) / T, 0, (to.z - o.at.z) / T);
    o.v.y = (this.ground(to.x, to.z) + LIE[kind] - o.at.y + 0.5 * 17 * T * T) / T;
    o.spin.set(rand(-9, 9), rand(-9, 9), rand(-9, 9));
    o.size = kind === 0 ? 1.15 : 1;
    o.t = 0;
    o.still = false;
  }

  /** The podium's steps. */
  private ground(x: number, z: number): number {
    const d = Math.hypot(x - PODIUM.x, z - PODIUM.z);
    return d < PODIUM.r ? PODIUM.top : d < PODIUM.r + 1 ? FLOOR + 0.58 : d < PODIUM.r + 2 ? FLOOR + 0.28 : Math.abs(x) < 20 && Math.abs(z) < 12.5 ? FLOOR : 0;
  }

  /** The stage is swept. */
  clear(): void {
    for (const o of this.things) if (o.size) o.t = Math.max(o.t, 40);
  }

  private put(o: Thing): void {
    // (they shrink away when nobody looks at them any more)
    const k = o.size * Math.min(1, Math.max(0, (41 - o.t) * 2));
    this.m.compose(o.at, this.q.setFromEuler(o.turn), this.s.setScalar(k));
    for (const im of this.meshes[o.kind]) {
      im.setMatrixAt(o.n, this.m);
      im.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt: number): void {
    for (const o of this.things) {
      if (o.t > 41.5) continue;
      o.t += dt;
      if (!o.still) {
        o.v.y -= 17 * dt;
        o.at.addScaledVector(o.v, dt);
        o.turn.x += o.spin.x * dt;
        o.turn.y += o.spin.y * dt;
        o.turn.z += o.spin.z * dt;
        const y = this.ground(o.at.x, o.at.z) + LIE[o.kind];
        if (o.at.y < y && o.v.y < 0) {
          o.at.y = y;
          if (o.v.y > -3) {
            o.still = true;
            // a rose and a fish lie down, a duck and a slipper get up
            if (o.kind === 0) o.turn.set(PI / 2, 0, o.turn.y);
            else if (o.kind === 3) o.turn.set(0, o.turn.y, PI / 2);
            else o.turn.set(0, o.turn.y, 0);
          } else {
            o.v.multiplyScalar(0.45);
            o.v.y *= -0.8;
            o.spin.multiplyScalar(0.5);
          }
        }
      } else if (o.t < 39) continue;
      this.put(o);
    }
  }
}
