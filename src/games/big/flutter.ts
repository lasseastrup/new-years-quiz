import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Light things that whirl through the air and settle: feathers from a burst
//  pillow, petals, leaves. Each one glides from side to side on its way down,
//  lies on the ground for a while and then disappears.
// ─────────────────────────────────────────────────────────────────────────────

interface Flake {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  turn: THREE.Euler;
  spin: number;
  phase: number;
  size: number;
  life: number;
  down: boolean;
}

/** A small curved feather with a shaft. */
export function feather(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 4, 8);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) * 2;
    const v = p.getY(i) + 0.5;
    const w = 0.2 * Math.pow(Math.sin(Math.PI * Math.min(1, v * 0.86 + 0.1)), 0.7) * (v > 0.96 ? 0.4 : 1);
    p.setXYZ(i, u * w, Math.pow(v - 0.4, 2) * 0.35 + Math.abs(u) * 0.05, v - 0.5);
  }
  g.computeVertexNormals();
  return g;
}

export class Flutter {
  readonly mesh: THREE.InstancedMesh;
  private list: Flake[] = [];
  private next = 0;
  private t = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private col = new THREE.Color();

  constructor(
    private max: number,
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    private groundAt: (x: number, z: number) => number,
    private rest = 6,
  ) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.col.set('#ffffff'));
      this.list.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), turn: new THREE.Euler(), spin: 0, phase: 0, size: 0, life: 0, down: false });
    }
  }

  burst(at: THREE.Vector3, n: number, power = 6, size = 0.75, colors: string[] = ['#ffffff'], dir?: THREE.Vector3): void {
    for (let k = 0; k < n; k++) {
      const i = this.next;
      this.next = (this.next + 1) % this.max;
      const f = this.list[i];
      const a = Math.random() * Math.PI * 2;
      const e = Math.random() * 1.2 - 0.15;
      const v = power * (0.35 + Math.random() * 0.9);
      f.pos.copy(at);
      f.vel.set(Math.cos(a) * Math.cos(e) * v, Math.sin(e) * v + power * 0.35, Math.sin(a) * Math.cos(e) * v);
      if (dir) f.vel.addScaledVector(dir, 0.35);
      f.turn.set(Math.random() * 6, Math.random() * 6, Math.random() * 6);
      f.spin = (Math.random() - 0.5) * 9;
      f.phase = Math.random() * 7;
      f.size = size * (0.6 + Math.random() * 0.7);
      f.life = this.rest * (0.7 + Math.random() * 0.6) + 2;
      f.down = false;
      this.mesh.setColorAt(i, this.col.set(colors[Math.floor(Math.random() * colors.length)]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number): void {
    this.t += dt;
    for (let i = 0; i < this.max; i++) {
      const f = this.list[i];
      if (f.life <= 0) continue;
      f.life -= dt;
      if (!f.down) {
        const drag = Math.exp(-dt * 2.6);
        f.vel.x *= drag;
        f.vel.z *= drag;
        // it falls slowly, gliding from side to side
        f.vel.y += (-1.5 - f.vel.y) * (1 - Math.exp(-dt * 2.2));
        const w = Math.sin(this.t * 2.6 + f.phase);
        f.pos.x += (f.vel.x + w * 1.3) * dt;
        f.pos.y += (f.vel.y - Math.abs(w) * 0.5 + 0.25) * dt;
        f.pos.z += (f.vel.z + Math.cos(this.t * 2.1 + f.phase * 1.7) * 0.8) * dt;
        f.turn.y += f.spin * dt * 0.4;
        f.turn.z = w * 0.7;
        f.turn.x += (Math.cos(this.t * 2.6 + f.phase) * 0.4 - f.turn.x) * dt * 2;
        const g = this.groundAt(f.pos.x, f.pos.z) + 0.05;
        if (f.pos.y <= g) {
          f.pos.y = g;
          f.down = true;
          f.turn.x = 0;
          f.turn.z = (Math.random() - 0.5) * 0.3;
        }
      }
      const k = Math.min(1, f.life * 1.6) * f.size;
      this.m.compose(f.pos, this.q.setFromEuler(f.turn), this.s.setScalar(Math.max(0, k)));
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Somebody vacuums: what is near (x, z) slides over there and is gone. Returns how many it got. */
  suck(x: number, z: number, r: number, dt: number): number {
    let n = 0;
    for (const f of this.list) {
      if (f.life <= 0.01) continue;
      const dx = x - f.pos.x;
      const dz = z - f.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > r || f.pos.y > this.groundAt(x, z) + 2.6) continue;
      if (d < 0.45) {
        f.life = 0.001;
        n++;
        continue;
      }
      const v = (2 + 12 * (1 - d / r)) * dt;
      f.pos.x += (dx / d) * v;
      f.pos.z += (dz / d) * v;
      f.turn.y += dt * 9;
    }
    return n;
  }

  /** Somebody runs past: what lies there is whirled up again. */
  stir(x: number, z: number, r: number, vx: number, vz: number): void {
    for (const f of this.list) {
      if (f.life <= 0 || !f.down) continue;
      const d = Math.hypot(f.pos.x - x, f.pos.z - z);
      if (d > r) continue;
      f.down = false;
      f.pos.y += 0.05;
      f.vel.set(vx * 0.4 + (Math.random() - 0.5) * 2, 1.6 + Math.random() * 2, vz * 0.4 + (Math.random() - 0.5) * 2);
    }
  }
}
