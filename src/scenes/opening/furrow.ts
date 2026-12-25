import * as THREE from 'three';
import { snowMaterial } from '../../engine/gfx/materials.ts';
import { lerp, rand } from '../../engine/util.ts';
import { ball } from '../../figures/shapes.ts';
import { canvasTex } from '../../games/kit.ts';

/** A furrow in the snow along z, with what was in it on both sides. */
export class Furrow {
  readonly root = new THREE.Group();
  private readonly dent: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly lumps: THREE.InstancedMesh;
  private readonly at: { p: THREE.Vector3; s: THREE.Vector3; r: number; k: number }[] = [];
  /** How far it has got (z). */
  to: number;

  constructor(
    private readonly from: number,
    end: number,
    color: string,
  ) {
    this.to = from;
    const tex = canvasTex(64, 256, (g, w, h) => {
      const across = g.createLinearGradient(0, 0, w, 0);
      across.addColorStop(0, 'rgba(20,28,92,0)');
      across.addColorStop(0.3, 'rgba(20,28,92,0.62)');
      across.addColorStop(0.5, 'rgba(14,20,74,0.75)');
      across.addColorStop(0.7, 'rgba(20,28,92,0.62)');
      across.addColorStop(1, 'rgba(20,28,92,0)');
      g.fillStyle = across;
      g.fillRect(0, 0, w, h);
      // a soft end where he touched down
      g.globalCompositeOperation = 'destination-in';
      const along = g.createLinearGradient(0, 0, 0, h);
      along.addColorStop(0, 'rgba(0,0,0,0)');
      along.addColorStop(0.2, 'rgba(0,0,0,1)');
      g.fillStyle = along;
      g.fillRect(0, 0, w, h);
    });
    this.dent = new THREE.Mesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2).translate(0, 0, 0.5), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }));
    this.dent.position.set(0, 0.03, from);
    this.dent.renderOrder = 1;
    const n = 110;
    this.lumps = new THREE.InstancedMesh(ball(0.5, 12, 8), snowMaterial({ color, drift: 1.6 }), n);
    this.lumps.castShadow = this.lumps.receiveShadow = true;
    this.lumps.frustumCulled = false;
    for (let i = 0; i < n; i++) {
      const last = i >= n - 16;
      const z = last ? end + rand(0.2, 1.1) : lerp(from + 1, end, (i / (n - 16)) ** 0.9);
      const x = last ? rand(-1.5, 1.5) : (i % 2 ? 1 : -1) * rand(1.15, 1.9);
      const s = rand(0.45, 1.05) * (last ? 1.2 : 1);
      this.at.push({ p: new THREE.Vector3(x, last ? 0.05 : -0.05, z), s: new THREE.Vector3(s * 1.25, s * 0.8, s), r: rand(0, 6), k: 0 });
    }
    this.root.add(this.dent, this.lumps);
    this.update(0);
  }

  update(dt: number): void {
    const len = Math.max(0.01, this.to - this.from);
    this.dent.scale.set(3.1, 1, len);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const s = new THREE.Vector3();
    this.at.forEach((l, i) => {
      if (l.p.z < this.to + 1) l.k = Math.min(1, l.k + dt * 5);
      s.copy(l.s).multiplyScalar(Math.max(0.0001, l.k * (2.2 - 1.2 * l.k)));
      m.compose(l.p, q.setFromAxisAngle(up, l.r), s);
      this.lumps.setMatrixAt(i, m);
    });
    this.lumps.instanceMatrix.needsUpdate = true;
  }
}
