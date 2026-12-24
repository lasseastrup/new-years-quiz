import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import { Bag, ball, cyl, ring, type Kind } from '../../figures/shapes.ts';
import { FAR, HALF, NEAR, type Runner } from './field.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Buckets of paint that come down on parachutes: the next throws are enormous.
// ─────────────────────────────────────────────────────────────────────────────

const GORES = ['#ff3d5a', '#ff9f1c', '#ffe14d', '#2fd073', '#2f9bff', '#a45bff', '#ff5fb0', '#fff3df'];

interface Bucket {
  root: THREE.Group;
  chute: THREE.Object3D;
  t: number;
  /** 0 = away, 1 = on its way down, 2 = on the ground. */
  state: 0 | 1 | 2;
  left: number;
  sway: number;
}

export class Buckets {
  readonly root = new THREE.Group();
  readonly list: Bucket[] = [];

  constructor(count = 2) {
    const mats: Record<Kind, THREE.Material> = {
      cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }),
      skin: new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.75 }),
      glow: new THREE.MeshBasicMaterial({ vertexColors: true }),
    };
    for (let i = 0; i < count; i++) {
      const root = new THREE.Group();
      const b = new Bag();
      b.add(cyl(0.72, 0.95, 1.5, 34, true), (x, y, z, c) => {
        // drips down the side
        const a = Math.atan2(x, z);
        c.set(y > 1.15 - 0.5 * Math.abs(Math.sin(a * 3.5 + i)) ? GORES[Math.floor(((a / Math.PI + 1) / 2) * 8) % 8] : '#c9cedd');
      }, [0, 0.75, 0], [0, 0, 0], 1, 'metal');
      b.add(cyl(0.72, 0.72, 0.05, 34), '#aab0c4', [0, 0.02, 0], [0, 0, 0], 1, 'metal').add(ring(0.95, 0.06, 40), '#e4e8f4', [0, 1.5, 0], [Math.PI / 2, 0, 0], 1, 'metal');
      b.add(ball(0.9, 34, 14), (x, _y, z, c) => void c.set(GORES[Math.floor(((Math.atan2(x, z) / Math.PI + 1) / 2) * 8) % 8]), [0, 1.36, 0], [0, 0, 0], [1, 0.22, 1], 'skin');
      b.add(ring(0.9, 0.035, 34), '#e4e8f4', [0, 1.55, 0], [0, 0.4, 0], 1, 'metal');
      for (const m of b.build((k) => mats[k])) root.add(m);
      const chute = new THREE.Group();
      const c = new Bag();
      const dome = new THREE.SphereGeometry(2.5, 48, 10, 0, Math.PI * 2, 0, 1.25);
      c.add(dome, (x, _y, z, col) => void col.set(GORES[Math.floor(((Math.atan2(x, z) / Math.PI + 1) / 2) * 7.999)]), [0, 3.4, 0], [0, 0, 0], [1, 0.8, 1]);
      for (let k = 0; k < 8; k++) {
        const a = ((k + 0.5) / 8) * Math.PI * 2;
        const [x, z] = [Math.sin(a), Math.cos(a)];
        const rope = cyl(0.02, 0.02, 1, 5);
        const from = new THREE.Vector3(x * 0.9, 1.5, z * 0.9);
        const to = new THREE.Vector3(x * 2.36, 4.05, z * 2.36);
        rope.applyMatrix4(new THREE.Matrix4().compose(from.clone().lerp(to, 0.5), new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), to.clone().sub(from).normalize()), new THREE.Vector3(1, from.distanceTo(to), 1)));
        c.add(rope, '#ffffff');
      }
      for (const m of c.build((k) => mats[k])) chute.add(m);
      root.add(chute);
      root.scale.setScalar(1.25);
      root.visible = false;
      enableShadows(root);
      this.root.add(root);
      this.list.push({ root, chute, t: 0, state: 0, left: 0, sway: i * 2 });
    }
  }

  drop(x = (Math.random() * 2 - 1) * (HALF - 4), z = FAR + 4 + Math.random() * (NEAR - FAR - 8)): boolean {
    const b = this.list.find((q) => q.state === 0);
    if (!b) return false;
    b.state = 1;
    b.t = 0;
    b.left = 11;
    b.root.position.set(x, 30, z);
    b.root.visible = b.chute.visible = true;
    b.chute.scale.setScalar(1);
    return true;
  }
  /** One that can be fetched (for the computer's players). */
  get ready(): THREE.Vector3 | null {
    return this.list.find((b) => b.state > 0 && b.root.position.y < 5)?.root.position ?? null;
  }

  update(dt: number, crew: Runner[], got: (r: Runner, at: THREE.Vector3) => void): void {
    for (const b of this.list) {
      if (!b.state) continue;
      b.t += dt;
      const p = b.root.position;
      if (b.state === 1) {
        p.y -= 6.6 * dt;
        b.root.rotation.z = Math.sin(b.t * 1.9 + b.sway) * 0.16;
        b.root.rotation.x = Math.cos(b.t * 1.6 + b.sway) * 0.1;
        if (p.y <= 0) {
          p.y = 0;
          b.state = 2;
          b.root.rotation.set(0, 0, 0);
        }
      } else {
        // the parachute folds up, the bucket stands there and hops
        b.chute.scale.multiplyScalar(Math.exp(-dt * 6));
        b.chute.visible = b.chute.scale.x > 0.05;
        p.y = Math.abs(Math.sin(b.t * 4)) * 0.35;
        b.left -= dt;
        if (b.left <= 0) this.put(b);
      }
      if (p.y > 3.4) continue;
      const who = crew.find((r) => r.asleep <= 0 && Math.hypot(r.pos.x - p.x, r.pos.z - p.z) < 2.3);
      if (who) {
        got(who, p.clone().setY(1.6));
        this.put(b);
      }
    }
  }
  private put(b: Bucket): void {
    b.state = 0;
    b.root.visible = false;
  }
  clear(): void {
    for (const b of this.list) this.put(b);
  }
}
