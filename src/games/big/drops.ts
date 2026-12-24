import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Thick, shiny drops that fly in an arc and burst where they land: paint from
//  a brush, water from a balloon, chocolate. Fast ones are drawn out long.
// ─────────────────────────────────────────────────────────────────────────────

interface Drop {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  size: number;
  on: boolean;
  tag: number;
}

export class Drops {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
  private list: Drop[] = [];
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private d = new THREE.Vector3();
  private col = new THREE.Color();
  gravity = 24;

  constructor(
    private max: number,
    mat: THREE.Material,
    private floor: (x: number, z: number) => number,
    /** A drop has landed. `tag` is what it was thrown with. */
    private landed: (x: number, z: number, size: number, tag: number) => void = () => {},
  ) {
    this.mesh = new THREE.InstancedMesh(blob(), mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.col.set('#ffffff'));
      this.list.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), size: 0, on: false, tag: 0 });
    }
  }

  throw(at: THREE.Vector3, vel: THREE.Vector3, size: number, color: THREE.ColorRepresentation, tag = 0): void {
    const i = this.next;
    this.next = (this.next + 1) % this.max;
    const d = this.list[i];
    d.pos.copy(at);
    d.vel.copy(vel);
    d.size = size;
    d.on = true;
    d.tag = tag;
    this.mesh.setColorAt(i, this.col.set(color));
    this.mesh.instanceColor!.needsUpdate = true;
  }

  /** A crown of drops, thrown out from a point. */
  crown(at: THREE.Vector3, n: number, power: number, size: number, color: THREE.ColorRepresentation, tag = 0, up = 1): void {
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const v = power * (0.35 + Math.random() * 0.75);
      this.d.set(Math.cos(a) * v * 0.62, (0.5 + Math.random() * 0.8) * power * up, Math.sin(a) * v * 0.62);
      this.throw(at, this.d, size * (0.45 + Math.random() * 0.8), color, tag);
    }
  }

  update(dt: number): void {
    for (let i = 0; i < this.max; i++) {
      const d = this.list[i];
      if (!d.on) continue;
      d.vel.y -= this.gravity * dt;
      d.pos.addScaledVector(d.vel, dt);
      if (d.vel.y < 0 && d.pos.y < this.floor(d.pos.x, d.pos.z)) {
        d.on = false;
        this.m.makeScale(0, 0, 0);
        this.mesh.setMatrixAt(i, this.m);
        this.landed(d.pos.x, d.pos.z, d.size, d.tag);
        continue;
      }
      const v = d.vel.length();
      const long = 1 + Math.min(1.3, v * 0.06);
      this.q.setFromUnitVectors(UP, this.d.copy(d.vel).divideScalar(v || 1));
      this.s.set(d.size / Math.sqrt(long), d.size * long, d.size / Math.sqrt(long));
      this.mesh.setMatrixAt(i, this.m.compose(d.pos, this.q, this.s));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const UP = new THREE.Vector3(0, 1, 0);

/** Not quite round: a lump of something thick. */
export function blob(): THREE.BufferGeometry {
  const g = new THREE.IcosahedronGeometry(1, 3);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const r = 1 + 0.17 * Math.sin(3.1 * x + 1) * Math.cos(2.7 * z + 0.4) + 0.12 * Math.sin(4.7 * z + 2.2 * x) + 0.1 * Math.sin(5 * x * z + 3 * y);
    p.setXYZ(i, x * r, y * (1 + (r - 1) * 0.5), z * r);
  }
  return g;
}
