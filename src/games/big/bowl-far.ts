import * as THREE from 'three';
import { quality } from '../../engine/gfx/quality.ts';
import { Crowd, Edges } from './bowl-crowd.ts';
import type { Job } from './bowl-worker.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  With four players the whole place is drawn four times for every picture, and
//  always from far away: there's a lane between it and each camera. A cherry
//  that's five pixels high doesn't need 300 triangles. So everything heavy gets
//  two simpler shapes – for the cameras down by the pins and for those at the top –
//  that are never more than a pixel off, and whoever is furry gets fewer layers of fur.
//  They're made while everybody reads the rules; until then all of it is drawn. And
//  nobody waits for them: where the helper can't start, things just keep their real shape.
// ─────────────────────────────────────────────────────────────────────────────

/** Where the cameras are: by the pins, and at the top (from – to, along the lanes). To the sides they don't get further out than this. */
const ZONES = [[24, 52], [52, 80]] as const;
const SIDE = 19;
/** … and this much of the fur is left when it's seen from there. */
const FUR = [0.5, 0.3];
/** Things with fewer triangles than this aren't worth the trouble. */
const WORTH = 3000;
/** How high a picture is at a distance of 1 (the cameras' angle is about 61 degrees). */
const VIEW = 1.18;

interface Thing {
  mesh: THREE.Mesh;
  /** The real one, and the simpler ones: they share its corners, and only have a shorter list of triangles. */
  shapes: THREE.BufferGeometry[];
  /** There are many of it. */
  crowd: Crowd | null;
}

interface Fur {
  mesh: THREE.InstancedMesh;
  mat: THREE.Material;
  full: number;
}

const { clamp } = THREE.MathUtils;
const box = new THREE.Box3();
const at = new THREE.Vector3();
const m4 = new THREE.Matrix4();

export class FarShapes {
  private readonly things: Thing[] = [];
  private readonly furs: Fur[] = [];
  private readonly queue: { mesh: THREE.Mesh; errors: number[]; weight: number }[] = [];
  private readonly edges = new Edges();
  private worker: Worker | null = null;

  constructor(
    root: THREE.Object3D,
    private readonly renderer: THREE.WebGLRenderer,
  ) {
    root.updateMatrixWorld(true);
    // (lines on the screen: the picture is never drawn with more pixels than this. And rather a little too good)
    const pixel = (0.8 * VIEW) / Math.sqrt((quality.tier.maxPixels * 9) / 16);
    root.traverse((o) => {
      const mesh = o as THREE.InstancedMesh;
      const mat = mesh.material as THREE.Material;
      if (!mesh.isMesh || Array.isArray(mat) || (o as unknown as THREE.SkinnedMesh).isSkinnedMesh) return;
      if ((mat.customProgramCacheKey?.() ?? '').startsWith('fur|')) {
        this.furs.push({ mesh, mat, full: mesh.count });
        return;
      }
      const g = mesh.geometry;
      const { position, normal } = g.attributes;
      if (!position || !normal || g.groups.length > 1 || g.morphAttributes.position || g.drawRange.count !== Infinity) return;
      const weight = ((g.index ?? position).count / 3) * (mesh.isInstancedMesh ? mesh.instanceMatrix.count : 1);
      if (weight < WORTH) return;
      const { size, near } = this.measure(mesh);
      this.queue.push({ mesh, errors: near.map((d) => (d * pixel) / size), weight });
    });
    if (!this.queue.length) return;
    this.queue.sort((a, b) => b.weight - a.weight);
    try {
      this.worker = new Worker(new URL('./bowl-worker.ts', import.meta.url), { type: 'module' });
    } catch {
      this.giveUp();
      return;
    }
    this.worker.onerror = this.worker.onmessageerror = () => this.giveUp();
    this.worker.onmessage = (e: MessageEvent<Uint32Array[] | null>) => (e.data ? this.got(e.data) : this.giveUp());
    this.send();
  }

  /** No helper (some browsers won't let us have one): whatever is left keeps its real shape. */
  private giveUp(): void {
    this.rest();
    for (const { mesh } of this.queue.splice(0)) this.keep(mesh, [mesh.geometry, mesh.geometry]);
  }

  private keep(mesh: THREE.Mesh, simpler: THREE.BufferGeometry[]): void {
    const shapes = [mesh.geometry, ...simpler];
    this.things.push({ mesh, shapes, crowd: Crowd.fits(mesh) ? new Crowd(mesh, shapes) : null });
  }

  /** How much bigger than its shape a thing is, and how close the cameras in each zone get to it. */
  private measure(mesh: THREE.InstancedMesh): { size: number; near: number[] } {
    const g = mesh.geometry;
    if (!g.boundingBox) g.computeBoundingBox();
    let size = mesh.matrixWorld.getMaxScaleOnAxis();
    const near = ZONES.map(() => Infinity);
    const look = (m: THREE.Matrix4) => {
      box.copy(g.boundingBox!).applyMatrix4(m);
      ZONES.forEach(([a, b], i) => (near[i] = Math.min(near[i], Math.hypot(Math.max(0, box.min.x - SIDE, -SIDE - box.max.x), Math.max(0, a - box.max.z, box.min.z - b)))));
    };
    if (mesh.isInstancedMesh) {
      // (the biggest of them decides)
      let most = 0;
      for (let i = 0; i < mesh.instanceMatrix.count; i++) {
        mesh.getMatrixAt(i, m4);
        most = Math.max(most, m4.getMaxScaleOnAxis());
        look(m4.premultiply(mesh.matrixWorld));
      }
      size *= most || 1;
    } else look(mesh.matrixWorld);
    return { size, near: near.map((d) => clamp(d, 20, 400)) };
  }

  /** The next one goes to the helper. */
  private send(): void {
    const next = this.queue[0];
    if (!next) return this.rest();
    const { index, attributes } = next.mesh.geometry;
    const { position: p, normal: n, color: c } = attributes;
    const position = new Float32Array(p.count * 3);
    const looks = new Float32Array(p.count * 6);
    for (let i = 0; i < p.count; i++) {
      at.fromBufferAttribute(p, i).toArray(position, i * 3);
      at.fromBufferAttribute(n, i).toArray(looks, i * 6);
      if (c) at.fromBufferAttribute(c, i).toArray(looks, i * 6 + 3);
    }
    const job: Job = { index: index && Uint32Array.from(index.array), position, looks, errors: next.errors };
    this.worker?.postMessage(job, [position.buffer, looks.buffer]);
  }

  private got(lists: Uint32Array[]): void {
    const { mesh } = this.queue.shift()!;
    const real = mesh.geometry;
    const shapes = lists.map((list) => {
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(real.attributes)) g.setAttribute(name, a);
      g.setIndex(new THREE.BufferAttribute(real.attributes.position.count > 65535 ? list : Uint16Array.from(list), 1));
      g.boundingSphere = real.boundingSphere;
      g.boundingBox = real.boundingBox;
      return g;
    });
    this.keep(mesh, shapes);
    this.send();
  }

  private rest(): void {
    this.worker?.terminate();
    this.worker = null;
  }

  /** Everything as it was, before anybody in this world moves. */
  home(): void {
    for (const { mesh, shapes, crowd } of this.things) {
      crowd?.home();
      mesh.geometry = shapes[0];
    }
  }

  /**
   * Right before a camera draws. `whole`: everything, please (a camera that goes closer, or
   * somebody who takes a photo). `first`: of all the cameras, and the shadows are drawn along with its picture.
   */
  before(cam: THREE.Camera, whole: boolean, first: boolean): void {
    const zone = cam.position.z < ZONES[0][1] ? 0 : 1;
    if (!whole) this.edges.aim(cam);
    for (const { mesh, shapes, crowd } of this.things) {
      const shape = whole ? 0 : zone + 1;
      crowd?.home();
      mesh.geometry = shapes[shape];
      if (!crowd || whole) continue;
      if (first) crowd.look();
      // (those outside the picture may have shadows that reach into it)
      if (!first || !mesh.castShadow) crowd.thin(cam, this.edges, shape);
    }
    for (const f of this.furs) {
      // (three.js never leaves hair out by itself: it's longer than it knows)
      const n = whole ? f.full : this.sees(f.mesh) ? Math.ceil(f.full * FUR[zone]) : 0;
      f.mesh.count = n;
      if (!n) continue;
      const u = (this.renderer.properties.get(f.mat) as { uniforms?: Record<string, THREE.IUniform> }).uniforms;
      if (u?.uShells) u.uShells.value = n;
    }
  }

  /** Is any of it in the picture, with its hair on? */
  private sees(mesh: THREE.Mesh): boolean {
    const g = mesh.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const { center, radius } = g.boundingSphere!;
    at.copy(center).applyMatrix4(mesh.matrixWorld);
    return this.edges.inside(at.x, at.y, at.z) > -1.4 * radius * mesh.matrixWorld.getMaxScaleOnAxis() - 1;
  }

  /** Everything as it was (before the world is thrown away). */
  dispose(): void {
    this.rest();
    this.home();
    for (const { shapes, crowd } of this.things) {
      crowd?.dispose();
      for (const g of shapes) if (g !== shapes[0]) g.dispose();
    }
    for (const f of this.furs) f.mesh.count = f.full;
  }
}
