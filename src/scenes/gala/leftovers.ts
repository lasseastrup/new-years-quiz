import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import { ease as E, lerp } from '../../engine/util.ts';
import { ball, cyl, pill, taper, type V3 } from '../../figures/shapes.ts';
import { stripeTex } from '../../games/kit.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';
import type { Star } from './cast.ts';
import type { Hall } from './hall.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT'S LEFT OF THE EVENING. Eight seconds before the family picture is taken
//  everybody looks wonderful. Then things begin to come down: a fish, a heap of
//  snow, a bucket with paint in it … That's the picture they get.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
export type Mess = 'fish' | 'snow' | 'banana' | 'bucket' | 'ring' | 'slipper' | 'squid' | 'duck';
/** Who gets what, in the order it comes down. (The duck is for Kurt.) */
export const MESS: Mess[] = ['fish', 'snow', 'squid', 'ring', 'bucket', 'banana', 'slipper'];

const MAKE: Record<Mess, (b: Build, m: Mats) => void> = {
  fish(b, m) {
    const g = m.get('gloss');
    b.add(g, pill(0.24, 0.62), '#5aa9e6', [0, 0.18, 0], [0, 0, PI / 2], [1, 1, 0.66]);
    b.add(g, ball(0.17, 12, 8), '#bfe3ff', [0.12, 0.08, 0], [0, 0, 0], [2.3, 0.7, 0.8]);
    b.add(g, ball(0.24, 10, 6), '#3d8bff', [-0.72, 0.24, 0], [0, 0, 0.4], [0.7, 1.3, 0.2]);
    b.add(g, ball(0.17, 10, 6), '#3d8bff', [-0.02, 0.45, 0], [0, 0, 0.5], [1.4, 0.7, 0.2]);
    for (const s of [-1, 1]) {
      b.add(g, ball(0.085, 12, 8), '#ffffff', [0.38, 0.27, s * 0.13]);
      b.add(g, ball(0.045, 8, 6), '#20243a', [0.42, 0.28, s * 0.19]);
    }
    b.add(g, ball(0.06, 8, 6), '#ff8a9a', [0.55, 0.14, 0], [0, 0, 0], [0.6, 1, 1.5]);
  },
  snow(b, m) {
    const s = m.get('matte');
    const white = (_x: number, y: number, _z: number, c: THREE.Color) => void c.set('#dfe9ff').multiplyScalar(0.78 + y * 0.35);
    b.add(s, ball(0.52, 22, 14), white, [0, 0.1, 0], [0, 0, 0], [1, 0.62, 1]);
    b.add(s, ball(0.34, 18, 12), white, [0.08, 0.36, 0.02], [0, 0, 0], [1, 0.75, 1]);
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * PI * 2 + 0.3;
      b.add(s, ball(0.16 + (i % 3) * 0.03, 12, 8), white, [Math.sin(a) * 0.45, -0.05 - (i % 2) * 0.09, Math.cos(a) * 0.45], [0, 0, 0], [1, 1.35, 1]);
    }
  },
  banana(b, m) {
    const g = m.get('gloss');
    const skin = (_x: number, y: number, _z: number, c: THREE.Color) => void c.set(y > 0.3 ? '#6b4a12' : '#ffd42e');
    b.add(g, cyl(0.07, 0.05, 0.3, 10), skin, [0, 0.24, 0], [0.2, 0, 0.12]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * PI * 2 + 0.5;
      const at = (r: number, y: number) => new THREE.Vector3(Math.sin(a) * r, y, Math.cos(a) * r);
      const strip = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0.02, 0.16), at(0.28, 0.13), at(0.5, -0.06), at(0.55, -0.34), at(0.62, -0.5)]), 14, 0.11, 8);
      b.add(g, strip, '#ffd42e');
      const inside = new THREE.TubeGeometry(new THREE.CatmullRomCurve3([at(0.1, 0.1), at(0.27, 0.07), at(0.45, -0.1), at(0.49, -0.34)]), 12, 0.085, 7);
      b.add(m.get('matte'), inside, '#fff3c4');
    }
  },
  bucket(b, m) {
    const g = m.get('gloss');
    // (upside down, naturally)
    b.at([0.05, 0.12, 0], [0.12, 0, -0.32]);
    b.add(g, cyl(0.44, 0.33, 0.62, 32), '#c9d2ea', [0, 0.28, 0]);
    b.add(g, new THREE.TorusGeometry(0.44, 0.035, 8, 40).rotateX(PI / 2), '#eef2ff', [0, -0.02, 0]);
    b.add(g, new THREE.TorusGeometry(0.42, 0.022, 6, 30, PI), '#8c98b8', [0, 0.05, 0], [0.9, 0, 0]);
    b.at();
    const pink = '#ff3d8f';
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * PI * 2;
      const long = 0.16 + ((i * 7) % 5) * 0.07;
      b.add(g, pill(0.085, long), pink, [Math.sin(a) * 0.42, 0.02 - long * 0.5, Math.cos(a) * 0.42]);
    }
    b.add(g, ball(0.44, 20, 10), pink, [0, 0.02, 0], [0, 0, 0], [1.02, 0.28, 1.02]);
  },
  ring() {
    // (its stripes need a picture: see Leftover)
  },
  squid(b, m) {
    // it has found a new home, and it's staying
    const g = m.get('gloss');
    const [body, dark, pale] = ['#a34be0', '#7a2fb8', '#e9b8ff'];
    b.add(g, ball(0.56, 28, 20), body, [0, 0.34, -0.06], [-0.16, 0, 0], [1, 1.08, 1]);
    b.add(g, ball(0.52, 24, 12), dark, [0, 0.02, 0], [0, 0, 0], [1.05, 0.34, 1.05]);
    for (const [x, y, r] of [[-0.26, 0.78, 0.07], [0.12, 0.88, 0.09], [0.34, 0.68, 0.06]] as const) b.add(g, ball(r, 10, 8), pale, [x, y, 0.16], [0, 0, 0], [1, 1, 0.5]);
    for (const s of [-1, 1]) {
      b.add(g, ball(0.17, 18, 12), '#ffffff', [s * 0.2, 0.4, 0.42]);
      b.add(g, ball(0.085, 12, 8), '#20243a', [s * 0.17, 0.39, 0.56]);
    }
    b.add(g, new THREE.TorusGeometry(0.09, 0.035, 8, 18), dark, [0, 0.17, 0.5], [0.2, 0, 0]);
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * PI * 2 + PI / 8;
      // (short ones in front: there has to be room for a face)
      const long = Math.cos(a) > 0.8 ? 0.02 : Math.cos(a) > 0.3 ? 0.5 : 0.7 + (i % 3) * 0.1;
      const at = (r: number, y: number, t = 0) => new THREE.Vector3(Math.sin(a + t) * r, y, Math.cos(a + t) * r);
      const curl = Math.sin(a) > 0 ? 0.35 : -0.35;
      b.add(g, taper([at(0.4, 0.02).toArray(), at(0.62, -0.1).toArray(), at(0.7, -0.1 - long * 0.6, curl * 0.5).toArray(), at(0.84, -0.12 - long, curl * 1.2).toArray(), at(0.98, 0.04 - long, curl * 1.7).toArray()] as V3[], [0.15, 0.13, 0.1, 0.07, 0.035], 9, 16), (_x, y, _z, c) => void c.set(body).lerp(new THREE.Color(pale), Math.max(0, Math.min(1, -y * 0.9))));
    }
  },
  slipper(b, m) {
    const c = m.get('cloth', 0.6);
    b.at([0, 0.1, 0], [0, 0.7, 0.12], 1.25);
    b.add(m.get('matte'), box(0.42, 0.1, 0.98, 0.04), '#5b3a22');
    b.add(c, ball(0.27, 18, 12), '#e0457b', [0, 0.12, 0.2], [0, 0, 0], [0.86, 0.76, 1.15]);
    b.add(m.get('matte'), ball(0.13, 12, 8), '#ffffff', [0, 0.33, 0.28]);
    b.at();
  },
  duck(b, m) {
    const g = m.get('gloss');
    b.at([0, 0.2, 0], [0, 0.4, 0], 1.25);
    b.add(g, ball(0.32, 20, 14), '#ffd43b', [0, 0, 0], [0, 0, 0], [0.9, 0.75, 1.15]);
    b.add(g, ball(0.21, 18, 12), '#ffd43b', [0, 0.34, 0.2]);
    b.add(g, ball(0.1, 10, 8), '#ff8a1f', [0, 0.31, 0.42], [0, 0, 0], [1, 0.45, 1]);
    for (const s of [-1, 1]) b.add(g, ball(0.035, 8, 6), '#20243a', [s * 0.09, 0.4, 0.37]);
    b.add(g, ball(0.12, 10, 8), '#ffc21a', [0, 0.1, -0.36], [0.7, 0, 0], [0.7, 0.5, 1.2]);
    b.at();
  },
};
const SOUND = { fish: 'splat', snow: 'splat', banana: 'squish', bucket: 'clack', ring: 'boing', slipper: 'slap', squid: 'plop', duck: 'quack' } as const;
/** How far down over the hat it goes. (The swimming ring goes round their middle.) */
const DEEP: Record<Mess, number> = { fish: 0.05, snow: 0.18, banana: 0.12, bucket: 0.2, ring: 0, slipper: 0.02, squid: 0.24, duck: 0.06 };

const inv = new THREE.Matrix4();
const m4 = new THREE.Matrix4();
/** The highest point of a head, hat and all, seen from its neck. */
export function topOf(head: THREE.Object3D): number {
  head.updateWorldMatrix(true, true);
  inv.copy(head.matrixWorld).invert();
  let y = 0;
  head.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.computeBoundingBox();
    y = Math.max(y, m.geometry.boundingBox!.clone().applyMatrix4(m4.multiplyMatrices(inv, m.matrixWorld)).max.y);
  });
  return y;
}

export class Leftover {
  readonly root = new THREE.Group();

  constructor(readonly kind: Mess, mats: Mats, private readonly hall: Hall, private readonly size = 1) {
    const b = new Build();
    MAKE[kind](b, mats);
    b.into(this.root);
    if (kind === 'ring') {
      const map = stripeTex(['#ff3b4e', '#ffffff'], 6, 'v');
      this.root.add(new THREE.Mesh(new THREE.TorusGeometry(0.74, 0.23, 18, 48).rotateX(PI / 2), new THREE.MeshStandardMaterial({ map, roughness: 0.35 })));
    }
    this.root.visible = false;
    enableShadows(this.root);
    hall.root.add(this.root);
  }

  /** Down on somebody's head (`top` = how high that is, see topOf) – and there it stays. */
  async drop(on: THREE.Object3D, top: number, star: Star | null): Promise<void> {
    const { hall, root, kind } = this;
    const { script } = hall;
    const low = kind === 'ring';
    const holder = low && star ? star.fig.body : on;
    const y = low ? 0.98 : top - DEEP[kind];
    const goal = new THREE.Vector3();
    root.visible = true;
    root.scale.setScalar(this.size);
    hall.root.add(root);
    await script.glide(0.42, (k) => {
      holder.updateWorldMatrix(true, false);
      holder.localToWorld(goal.set(0, y, 0));
      root.position.set(goal.x, lerp(goal.y + 9, goal.y, k), goal.z);
      root.rotation.set((1 - k) * 5, (1 - k) * 3, (1 - k) * 4);
    }, E.inQuad);
    this.on(on, top, star);
    hall.sound(SOUND[kind]);
    if (kind === 'bucket') hall.sound('splat', { delay: 0.06, pitch: 0.8 });
    if (kind === 'snow') hall.puff(goal.x, goal.y, goal.z + 0.3, { n: 7, size: 0.8, colors: ['#c8d6f4', '#a9bce8'] });
    if (kind === 'bucket') hall.bits.emit(goal, { count: 40, jitter: 0.3, spread: 4, vel: new THREE.Vector3(0, 3, 1), colors: ['#ff3d8f', '#ff7ab4'], size: [0.1, 0.26], life: [0.5, 1.1], gravity: -13, drag: 0.4 });
    hall.thump(0.14, 90);
    if (!star) return;
    star.fig.mood(kind === 'ring' ? 'wow' : 'dizzy', 1.1);
    const r = star.fig.root;
    await script.glide(0.5, (k) => {
      const s = 0.74 + 0.26 * E.outElastic(k);
      r.scale.set(1 + (1 - s) * 0.5, s, 1 + (1 - s) * 0.5);
    }, E.linear);
    r.scale.setScalar(1);
  }

  /** On it goes, at once. */
  on(head: THREE.Object3D, top: number, star: Star | null): void {
    const { root, kind } = this;
    const low = kind === 'ring';
    const holder = low && star ? star.fig.body : head;
    holder.add(root);
    root.visible = true;
    root.scale.setScalar(this.size);
    root.position.set(0, low ? 0.98 : top - DEEP[kind], 0);
    root.rotation.set(low ? 0.12 : 0, kind === 'fish' ? 0.35 : 0, low ? 0.1 : 0);
  }
}
