import * as THREE from 'three';
import { blob } from '../big/drops.ts';
import type { Runner } from './field.ts';
import { VIVID } from './scales.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Paint on its way through the air: lumps that wobble, thrown at something
//  that moves. They always find it – what counts is throwing a lot, and not
//  getting hit meanwhile.
// ─────────────────────────────────────────────────────────────────────────────

export interface Thrown {
  from: THREE.Vector3;
  /** Where the target is right now. */
  aim: (out: THREE.Vector3) => void;
  pos: THREE.Vector3;
  old: THREE.Vector3;
  t: number;
  secs: number;
  arc: number;
  size: number;
  by: Runner;
  big: boolean;
  /** Thrown at its screen (else at its skin). */
  screen: boolean;
  on: boolean;
}

const m = new THREE.Matrix4();
const q = new THREE.Quaternion();
const s = new THREE.Vector3();
const d = new THREE.Vector3();
const to = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Balls {
  readonly mesh: THREE.InstancedMesh;
  readonly list: Thrown[] = [];

  constructor(
    private max: number,
    private onHit: (b: Thrown, at: THREE.Vector3, dir: THREE.Vector3) => void,
    private onFly: (b: Thrown) => void,
  ) {
    const mat = new THREE.MeshPhysicalMaterial({ roughness: 0.15, clearcoat: 1, clearcoatRoughness: 0.1 });
    mat.onBeforeCompile = (x) => {
      x.fragmentShader = x.fragmentShader
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.5;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a = ${VIVID}.0;`);
    };
    this.mesh = new THREE.InstancedMesh(blob(), mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    const c = new THREE.Color('#fff');
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
      this.mesh.setColorAt(i, c);
    }
  }

  throw(from: THREE.Vector3, aim: (out: THREE.Vector3) => void, by: Runner, big: boolean, screen = false): void {
    let i = this.list.findIndex((b) => !b.on);
    if (i < 0) {
      if (this.list.length >= this.max) return;
      i = this.list.push({ from: new THREE.Vector3(), aim, pos: new THREE.Vector3(), old: new THREE.Vector3(), t: 0, secs: 1, arc: 0, size: 1, by, big, screen, on: false }) - 1;
    }
    const b = this.list[i];
    b.from.copy(from);
    b.pos.copy(from);
    b.old.copy(from);
    b.aim = aim;
    aim(to);
    const far = to.distanceTo(from);
    b.t = 0;
    b.secs = 0.34 + far * 0.0085;
    b.arc = far * (0.1 + Math.random() * 0.1);
    b.by = by;
    b.big = big;
    b.screen = screen;
    b.size = big ? 1.5 : 0.52;
    b.on = true;
    this.mesh.setColorAt(i, by.color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    this.list.forEach((b, i) => {
      if (!b.on) return;
      b.t += dt / b.secs;
      b.aim(to);
      b.old.copy(b.pos);
      const k = Math.min(1, b.t);
      b.pos.lerpVectors(b.from, to, k);
      b.pos.y += Math.sin(k * Math.PI) * b.arc;
      d.subVectors(b.pos, b.old);
      const v = d.length();
      if (b.t >= 1) {
        b.on = false;
        this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
        this.onHit(b, to.clone(), d.divideScalar(v || 1));
        return;
      }
      this.onFly(b);
      const long = 1.35 + Math.sin(b.t * 30) * 0.16;
      if (v > 1e-4) q.setFromUnitVectors(UP, d.divideScalar(v));
      const w = b.size * (0.7 + 0.3 * Math.min(1, k * 6));
      this.mesh.setMatrixAt(i, m.compose(b.pos, q, s.set(w / Math.sqrt(long), w * long, w / Math.sqrt(long))));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.list.forEach((b, i) => {
      b.on = false;
      this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
