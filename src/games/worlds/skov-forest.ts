import * as THREE from 'three';
import { PLAN_LIGHT, type PlanUniforms } from './skov-snow.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What makes a big forest possible.
//  The Forest draws every tree as finely as the camera that looks at it needs,
//  and leaves out what it can't see – anew for each of up to four cameras.
//  The Plan is the snow seen from straight above: a picture with the lanterns'
//  light, the long shadows the moon throws, and the dark under each tree.
// ─────────────────────────────────────────────────────────────────────────────

/** One way of drawing a tree, used up to this distance from the camera. */
export interface Level {
  geo: THREE.BufferGeometry;
  to: number;
}

/** All trees of one kind: where they stand, and one mesh for each way of drawing them. */
interface Stand {
  n: number;
  matrix: Float32Array;
  tint: Float32Array;
  lamp: Float32Array;
  /** A ball around each tree: middle and radius. */
  ball: Float32Array;
  to2: number[];
  meshes: THREE.InstancedMesh[];
  lamps: THREE.InstancedBufferAttribute[];
  count: number[];
}

const view = new THREE.Matrix4();
const frustum = new THREE.Frustum();

/** Three.js asks an LOD what it looks like from here once for every camera, just before it draws the children: exactly what's needed. */
export class Forest extends THREE.LOD {
  private stands: Stand[] = [];

  constructor(private material: THREE.Material) {
    super();
    this.name = 'forest';
  }

  /** `ball`: how high up its middle is and how big it is, for a tree of scale 1. */
  stand(levels: Level[], at: THREE.Matrix4[], tint: THREE.Color[], ball: { y: number; r: number }): { lamp: Float32Array } {
    const n = at.length;
    const s: Stand = { n, matrix: new Float32Array(n * 16), tint: new Float32Array(n * 3), lamp: new Float32Array(n * 4), ball: new Float32Array(n * 4), to2: levels.map((l) => l.to * l.to), meshes: [], lamps: [], count: levels.map(() => 0) };
    const p = new THREE.Vector3();
    at.forEach((m, i) => {
      m.toArray(s.matrix, i * 16);
      tint[i].toArray(s.tint, i * 3);
      const k = p.setFromMatrixScale(m).y;
      p.set(0, ball.y, 0).applyMatrix4(m).toArray(s.ball, i * 4);
      s.ball[i * 4 + 3] = ball.r * k;
    });
    for (const l of levels) {
      const m = new THREE.InstancedMesh(l.geo, this.material, n);
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      const lamp = new THREE.InstancedBufferAttribute(new Float32Array(n * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
      l.geo.setAttribute('lamp', lamp);
      m.frustumCulled = false;
      m.userData.noCast = true;
      s.meshes.push(m);
      s.lamps.push(lamp);
      this.add(m);
    }
    this.stands.push(s);
    return s;
  }

  override update(cam: THREE.Camera): void {
    frustum.setFromProjectionMatrix(view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    const sides = frustum.planes;
    const e = cam.matrixWorld.elements;
    const [cx, cy, cz] = [e[12], e[13], e[14]];
    for (const s of this.stands) {
      const { ball, count, meshes, lamps } = s;
      count.fill(0);
      trees: for (let i = 0; i < s.n; i++) {
        const [x, y, z, r] = [ball[i * 4], ball[i * 4 + 1], ball[i * 4 + 2], ball[i * 4 + 3]];
        // the first four planes are the edges of the picture
        for (let k = 0; k < 4; k++) if (sides[k].normal.x * x + sides[k].normal.y * y + sides[k].normal.z * z + sides[k].constant < -r) continue trees;
        const d2 = (x - cx) ** 2 + (y - cy) ** 2 + (z - cz) ** 2;
        let l = 0;
        while (l < meshes.length - 1 && d2 > s.to2[l]) l++;
        const j = count[l]++;
        const m = meshes[l].instanceMatrix.array;
        const c = meshes[l].instanceColor!.array;
        const w = lamps[l].array;
        for (let q = 0; q < 16; q++) m[j * 16 + q] = s.matrix[i * 16 + q];
        for (let q = 0; q < 3; q++) c[j * 3 + q] = s.tint[i * 3 + q];
        for (let q = 0; q < 4; q++) w[j * 4 + q] = s.lamp[i * 4 + q];
      }
      for (let l = 0; l < meshes.length; l++) {
        const m = meshes[l];
        m.count = count[l];
        m.visible = count[l] > 0;
        if (!m.visible) continue;
        for (const a of [m.instanceMatrix, m.instanceColor!, lamps[l]]) {
          a.clearUpdateRanges();
          a.addUpdateRange(0, count[l] * a.itemSize);
          a.needsUpdate = true;
        }
      }
    }
  }
}

/** Something that keeps the moonlight off the snow behind it. */
export interface Shade {
  x: number;
  z: number;
  h: number;
  r: number;
  /** 'spruce' = pointed with ragged edges, 'house' = thick all the way up, 'pole' = thin and soft. */
  as: 'spruce' | 'house' | 'pole';
  dark?: number;
}

/** How much of the moonlight the trees round about take from a point `y` above the ground (0–1). The ground is taken to be level from there to the neighbours. */
export function robbed(moon: THREE.Vector3, list: Shade[]): (x: number, y: number, z: number) => number {
  const flat = Math.hypot(moon.x, moon.z);
  const [dx, dz, rise] = [moon.x / flat, moon.z / flat, moon.y / flat];
  // sorted in big squares, so that nobody has to ask the whole forest
  const cell = 24;
  const box = new Map<string, Shade[]>();
  for (const s of list) {
    const key = `${Math.floor(s.x / cell)},${Math.floor(s.z / cell)}`;
    const b = box.get(key);
    if (b) b.push(s);
    else box.set(key, [s]);
  }
  return (x, y, z) => {
    let dark = 0;
    const [i, j] = [Math.floor(x / cell), Math.floor(z / cell)];
    for (let a = i - 1; a <= i + 1; a++)
      for (let b = j - 1; b <= j + 1; b++)
        for (const s of box.get(`${a},${b}`) ?? []) {
          const [px, pz] = [s.x - x, s.z - z];
          const along = px * dx + pz * dz;
          if (along < 0.8 || along > 22) continue;
          const up = (y + along * rise) / s.h;
          if (up >= 1) continue;
          const r = s.r * (1 - up) + 0.4;
          dark = Math.max(dark, 1 - THREE.MathUtils.smoothstep(Math.abs(px * dz - pz * dx), r * 0.5, r * 1.3));
        }
    return dark;
  };
}

const SIZE = 1024;

export class Plan {
  private light = new Float32Array(SIZE * SIZE);
  private dark = new Float32Array(SIZE * SIZE);
  private foot = new Float32Array(SIZE * SIZE);
  private px: number;

  /** Covers a square with this half width around the middle. */
  constructor(readonly half: number) {
    this.px = SIZE / (half * 2);
  }

  /** The dots within a rectangle: first and last column and row. */
  private area(x0: number, x1: number, z0: number, z1: number): [number, number, number, number] {
    const at = (v: number) => Math.min(SIZE, Math.max(0, Math.round((v + this.half) * this.px)));
    return [at(x0), at(x1), at(z0), at(z1)];
  }

  /** A lantern `up` above the snow. */
  lamp(x: number, z: number, up: number, power: number): void {
    const R = 24 * Math.min(1, Math.sqrt(power) + 0.2);
    const [i0, i1, j0, j1] = this.area(x - R, x + R, z - R, z + R);
    for (let j = j0; j < j1; j++) {
      const dz = (j + 0.5) / this.px - this.half - z;
      for (let i = i0; i < i1; i++) {
        const dx = (i + 0.5) / this.px - this.half - x;
        const f2 = dx * dx + dz * dz;
        if (f2 > R * R) continue;
        const r2 = f2 + up * up;
        this.light[j * SIZE + i] += ((power * (0.22 + (0.78 * up) / Math.sqrt(r2))) / (1 + r2 * 0.075)) * (1 - f2 / (R * R)) ** 2;
      }
    }
  }

  /** The long shadow of something. `moon` points to the moon. */
  shade(moon: THREE.Vector3, s: Shade): void {
    const flat = Math.hypot(moon.x, moon.z);
    const [dx, dz, rise] = [moon.x / flat, moon.z / flat, moon.y / flat];
    const len = s.h / rise + 1;
    const wide = s.r + 1;
    const [ex, ez] = [s.x - dx * len, s.z - dz * len];
    const [i0, i1, j0, j1] = this.area(Math.min(s.x, ex) - wide, Math.max(s.x, ex) + wide, Math.min(s.z, ez) - wide, Math.max(s.z, ez) + wide);
    const full = s.dark ?? 1;
    for (let j = j0; j < j1; j++) {
      const z = s.z - ((j + 0.5) / this.px - this.half);
      // where this row crosses the slanting strip
      let [a, b] = [-1e9, 1e9];
      const within = (k: number, lo: number, hi: number) => {
        if (Math.abs(k) < 1e-3) return;
        a = Math.max(a, Math.min(lo / k, hi / k));
        b = Math.min(b, Math.max(lo / k, hi / k));
      };
      within(dz, z * dx - wide, z * dx + wide);
      within(dx, -s.r - z * dz, len - z * dz);
      const from = Math.max(i0, Math.floor((s.x - b + this.half) * this.px));
      const to = Math.min(i1, Math.ceil((s.x - a + this.half) * this.px));
      for (let i = from; i < to; i++) {
        const x = s.x - ((i + 0.5) / this.px - this.half);
        const along = x * dx + z * dz;
        if (along < -s.r || along > len) continue;
        const side = Math.abs(x * dz - z * dx);
        if (side > wide) continue;
        const up = Math.max(0, along * rise) / s.h;
        if (up >= 1) continue;
        // the outline of what the light passes on its way: storeys of branches, or a wall
        const r = s.r * (s.as === 'spruce' ? (1 - up) ** 0.9 * (1.12 - 0.34 * ((up * 6) % 1)) : s.as === 'house' ? Math.sqrt(1 - up ** 3) : 1 - up * 0.6);
        const soft = 0.3 + Math.max(0, along) * 0.045;
        let k = full * (1 - THREE.MathUtils.smoothstep(side, r - soft, r + soft));
        if (along < 0) k *= 1 - (along / s.r) ** 2;
        const q = j * SIZE + i;
        if (k > this.dark[q]) this.dark[q] = k;
      }
    }
  }

  /** The dark right under something (`k` = how dark). */
  under(x: number, z: number, r: number, k: number): void {
    const R = r * 1.45;
    const [i0, i1, j0, j1] = this.area(x - R, x + R, z - R, z + R);
    for (let j = j0; j < j1; j++) {
      const dz = (j + 0.5) / this.px - this.half - z;
      for (let i = i0; i < i1; i++) {
        const dx = (i + 0.5) / this.px - this.half - x;
        const d = Math.sqrt(dx * dx + dz * dz) / R;
        if (d >= 1) continue;
        const q = j * SIZE + i;
        this.foot[q] = Math.max(this.foot[q], k * (1 - THREE.MathUtils.smoothstep(d, 0.3, 1)));
      }
    }
  }

  /** Paint it, and show it to the snow. */
  finish(u: PlanUniforms): THREE.DataTexture {
    const out = new Uint8Array(SIZE * SIZE * 4);
    for (let j = 0; j < SIZE; j++)
      for (let i = 0; i < SIZE; i++) {
        const q = j * SIZE + i;
        // it ends softly, since the forest goes on
        const edge = Math.min(1, Math.min(i, j, SIZE - 1 - i, SIZE - 1 - j) / (8 * this.px));
        // the square root keeps the faint outer light smooth
        out[q * 4] = Math.min(255, 255 * Math.sqrt((this.light[q] * edge) / PLAN_LIGHT));
        out[q * 4 + 1] = 255 * Math.min(1, this.dark[q]) * edge;
        out[q * 4 + 2] = 255 * Math.min(1, this.foot[q]) * edge;
        out[q * 4 + 3] = 255;
      }
    const t = new THREE.DataTexture(out, SIZE, SIZE, THREE.RGBAFormat);
    t.minFilter = THREE.LinearMipmapLinearFilter;
    t.magFilter = THREE.LinearFilter;
    t.generateMipmaps = true;
    t.anisotropy = 4;
    t.needsUpdate = true;
    u.uPlan.value = t;
    u.uBox.value.set(-this.half, -this.half, 1 / (this.half * 2), 1);
    return t;
  }
}
