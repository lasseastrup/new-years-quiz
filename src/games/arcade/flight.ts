import * as THREE from 'three';
import type { Figure } from '../../figures/figure.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Figures that are blown sky-high. Most tumble up and away; now and then one
//  flies straight at the camera, hits the inside of the screen and slides down.
// ─────────────────────────────────────────────────────────────────────────────

interface Flight {
  fig: Figure;
  t: number;
  from: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  scale: number;
  /** Against the screen: where (−1 … 1 in both directions). */
  glass: THREE.Vector2 | null;
  hit: boolean;
  done: () => void;
}

const v = new THREE.Vector3();
const q = new THREE.Quaternion();
const OUT = 0.5;
const STICK = 0.75;

export class Flights {
  private list: Flight[] = [];
  /** Called when somebody hits the screen (−1 … 1 from the middle). */
  onGlass: ((x: number, y: number) => void) | null = null;

  constructor(private cam: THREE.PerspectiveCamera) {}

  /** Off you go. `glass` = where on the screen to land, or null for up and away. */
  add(fig: Figure, glass: THREE.Vector2 | null, done: () => void): void {
    this.drop(fig);
    fig.play(glass ? 'star' : 'arms');
    fig.mood('wow');
    const a = Math.random() * 7;
    this.list.push({
      fig,
      t: 0,
      from: fig.root.position.clone(),
      vel: new THREE.Vector3(Math.cos(a) * 2.6, 15 + Math.random() * 3, Math.sin(a) * 2.2),
      spin: new THREE.Vector3((Math.random() - 0.5) * 16, (Math.random() - 0.5) * 14, (Math.random() - 0.5) * 16),
      scale: fig.root.scale.x,
      glass,
      hit: false,
      done,
    });
  }

  /** Take a figure back before it has landed. */
  drop(fig: Figure): void {
    this.list = this.list.filter((f) => f.fig !== fig);
  }

  update(dt: number): void {
    for (const f of [...this.list]) {
      f.t += dt;
      const r = f.fig.root;
      if (!f.glass) {
        r.position.set(f.from.x + f.vel.x * f.t, f.from.y + f.vel.y * f.t - 13 * f.t * f.t, f.from.z + f.vel.z * f.t);
        r.rotation.set(f.spin.x * f.t, f.spin.y * f.t, f.spin.z * f.t);
        if (f.t > 1.15) this.end(f);
        continue;
      }
      // in front of the lens: how far away, and how big the picture is there
      const D = 9.5;
      const h = Math.tan((this.cam.fov * Math.PI) / 360) * D;
      const stuck = Math.max(0, f.t - OUT);
      const slide = stuck < STICK ? stuck * stuck * 0.35 : STICK * STICK * 0.35 + Math.pow(stuck - STICK, 2) * 9;
      v.set(f.glass.x * h * this.cam.aspect, (f.glass.y - slide) * h - f.scale * 1.15, -D);
      v.applyMatrix4(this.cam.matrixWorld);
      const k = Math.min(1, f.t / OUT);
      r.position.lerpVectors(f.from, v, k * k * (3 - 2 * k));
      r.position.y += Math.sin(k * Math.PI) * 2;
      q.setFromEuler(new THREE.Euler(f.spin.x * (1 - k) * 0.5, f.spin.y * (1 - k) * 0.5, f.spin.z * (1 - k) * 0.5 + f.glass.x * 0.35));
      r.quaternion.copy(this.cam.quaternion).multiply(q);
      if (k >= 1 && !f.hit) {
        f.hit = true;
        f.fig.mood('dizzy');
        this.onGlass?.(f.glass.x, f.glass.y);
      }
      // flat as a pancake, then a little less
      const flat = f.hit ? 0.28 + 0.2 * Math.min(1, stuck * 2) : 1;
      const wide = f.hit ? 1.12 + 0.2 * Math.exp(-stuck * 9) * Math.cos(stuck * 40) : 1;
      r.scale.set(f.scale * wide, f.scale * wide, f.scale * flat);
      if (f.t > OUT + STICK + 0.6) this.end(f);
    }
  }

  private end(f: Flight): void {
    this.list = this.list.filter((x) => x !== f);
    f.fig.root.scale.setScalar(f.scale);
    f.fig.root.rotation.set(0, 0, 0);
    f.fig.play(null);
    f.done();
  }

  /** Everybody down (the game is over). */
  clear(): void {
    for (const f of this.list) {
      f.fig.root.scale.setScalar(f.scale);
      f.fig.root.rotation.set(0, 0, 0);
    }
    this.list = [];
  }
}
