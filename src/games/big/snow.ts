import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ball, cyl, pill, ring, taper } from '../../figures/shapes.ts';
import { Build, box, type Mats } from '../worlds/kit.ts';
import { Grove, stuff } from '../worlds/skov-set.ts';
import { SNOW, lumpGeo, warmed, winter } from '../worlds/skov-snow.ts';
import { spruce } from '../worlds/skov-trees.ts';
import type { Solid } from './court.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What the snowball fight in the forest needs: snowballs, crumbs, the snowman
//  that whoever is hit turns into, forts of snow blocks, spruces with too much
//  snow on them, and one very, very big snowball.
// ─────────────────────────────────────────────────────────────────────────────

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const UP = V(0, 1, 0);

/** Snow with candle light on it, for things that move about (it needs to be told how much light it gets). */
const snowy = (g: THREE.BufferGeometry, k = 0.34) => warmed(g, k);

let ballGeo: THREE.BufferGeometry | null = null;
let bigGeo: THREE.BufferGeometry | null = null;

/** A snowball about 0.55 in radius (`big` = the kind that needs both hands). */
export function snowball(mats: Mats, big = false): THREE.Mesh {
  ballGeo ??= snowy(lumpGeo(4, 0.075).scale(0.55, 0.52, 0.55));
  bigGeo ??= snowy(lumpGeo(7, 0.07).scale(0.55, 0.53, 0.55));
  const m = new THREE.Mesh(big ? bigGeo : ballGeo, Grove.of(mats).snow);
  m.userData.shared = true;
  return m;
}

// ───────────────────────────── crumbs ─────────────────────────────

interface Crumb {
  p: THREE.Vector3;
  v: THREE.Vector3;
  r: THREE.Euler;
  spin: THREE.Vector3;
  size: number;
  t: number;
  lies: boolean;
}

/** Lumps of snow that fly, land, lie there for a moment and sink in. All of them are one draw call. */
export class Crumbs {
  readonly mesh: THREE.InstancedMesh;
  private list: Crumb[] = [];
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = V();

  constructor(
    mats: Mats,
    private readonly n: number,
    private readonly floor: (x: number, z: number) => number,
  ) {
    this.mesh = new THREE.InstancedMesh(snowy(lumpGeo(2, 0.17), 0.3), Grove.of(mats).snow, n);
    this.mesh.frustumCulled = false;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, this.m);
      this.list.push({ p: V(), v: V(), r: new THREE.Euler(), spin: V(), size: 0, t: 99, lies: true });
    }
  }

  /** Bang! `n` lumps thrown out from a point; `dir` = the way most of them go. */
  burst(at: THREE.Vector3, n: number, power: number, size: number, dir?: THREE.Vector3, up = 1): void {
    for (let k = 0; k < n; k++) {
      const c = this.list[this.next];
      this.next = (this.next + 1) % this.n;
      const a = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random());
      const v = power * (0.3 + Math.random() * 0.8);
      c.p.set(at.x + Math.cos(a) * r * size * 2.4, at.y + (Math.random() - 0.4) * size * 2.4, at.z + Math.sin(a) * r * size * 2.4);
      c.v.set(Math.cos(a) * v, (0.35 + Math.random()) * power * 0.75 * up, Math.sin(a) * v);
      if (dir) c.v.addScaledVector(dir, 0.35 * (0.4 + Math.random()));
      c.r.set(Math.random() * 6, Math.random() * 6, 0);
      c.spin.set(Math.random() * 16 - 8, Math.random() * 16 - 8, 0);
      c.size = size * (0.3 + Math.random() ** 2 * 1.3);
      c.t = 0;
      c.lies = false;
    }
  }

  update(dt: number): void {
    let any = false;
    for (let i = 0; i < this.n; i++) {
      const c = this.list[i];
      if (c.t > 9) continue;
      any = true;
      if (!c.lies) {
        c.v.y -= 22 * dt;
        c.p.addScaledVector(c.v, dt);
        c.r.x += c.spin.x * dt;
        c.r.y += c.spin.y * dt;
        const y = this.floor(c.p.x, c.p.z) + c.size * 0.35;
        if (c.p.y < y) {
          c.p.y = y;
          if (c.v.y < -5 && Math.random() < 0.5) {
            c.v.y *= -0.22;
            c.v.x *= 0.4;
            c.v.z *= 0.4;
          } else {
            c.lies = true;
            c.t = 0;
          }
        }
      }
      c.t += dt;
      const k = c.lies ? 1 - THREE.MathUtils.smoothstep(c.t, 0.6, 1.8) : 1;
      if (c.lies && c.t > 1.8) c.t = 99;
      this.mesh.setMatrixAt(i, this.m.compose(c.p, this.q.setFromEuler(c.r), this.s.setScalar(Math.max(0, c.size * k))));
    }
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ───────────────────────────── a snowman around somebody ─────────────────────────────

/** Two big balls of snow round a figure, with a carrot, coal and arms of twigs. Its own head sticks out at the top. */
export class SnowSuit {
  readonly root = new THREE.Group();
  /** How it's doing: 1 = just made, wobbly; shaking when somebody tries to get out. */
  private jolt = 0;
  private grow = 0;
  private carrot = new THREE.Group();
  private arms: THREE.Group[] = [];

  constructor(mats: Mats, color: string) {
    const snow = Grove.of(mats).snow;
    const balls = mergeGeometries([
      snowy(lumpGeo(6, 0.055).scale(0.86, 0.72, 0.84).translate(0, 0.62, 0)),
      snowy(lumpGeo(6, 0.05).rotateY(1.2).scale(0.63, 0.55, 0.62).translate(0, 1.24, 0)),
    ]);
    const body = new THREE.Mesh(balls, snow);
    this.root.add(body);
    const matte = stuff.matte(mats);
    const cloth = stuff.cloth(mats);
    const b = new Build();
    for (let i = 0; i < 3; i++) b.add(matte, ball(0.075, 10, 8), '#17131a', [Math.sin(i * 2) * 0.03, 1.32 - i * 0.29, 0.6 + [0, 0.1, 0.22][i]]);
    // a scarf in the team's colour
    const pale = new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.75);
    const c0 = new THREE.Color(color);
    b.add(cloth, ring(0.4, 0.115, 26, 9), (x, _y, z, o) => void o.copy(Math.sin(Math.atan2(z, x) * 9) > 0 ? c0 : pale), [0, 1.56, 0], [Math.PI / 2 + 0.05, 0.05, 0], [1, 1, 0.85]);
    b.add(cloth, taper([[0.26, 1.54, 0.34], [0.36, 1.22, 0.56], [0.4, 0.86, 0.74]], [0.1, 0.13, 0.11], 8, 8), (_x, y, _z, o) => void o.copy(Math.sin(y * 24) > 0 ? c0 : pale));
    b.into(this.root);
    // the carrot sits on the face
    const n = new Build();
    n.add(matte, taper([[0, 0, 0], [0.02, -0.01, 0.24], [0.05, -0.05, 0.5]], [0.095, 0.07, 0.012], 10, 9), (_x, _y, z, o) => void o.set('#f08a2a').multiplyScalar(0.86 + 0.14 * Math.sin(z * 70)));
    n.into(this.carrot);
    this.carrot.position.set(0, 1.83, 0.4);
    this.root.add(this.carrot);
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const t = new Build();
      t.add(stuff.wood(mats), taper([[0, 0, 0], [s * 0.36, 0.1, 0.06], [s * 0.68, 0.32, 0.1]], [0.055, 0.042, 0.03], 6, 8), '#8a6a4a');
      for (const d of [-0.12, 0.02, 0.16]) t.add(stuff.wood(mats), taper([[s * 0.66, 0.3, 0.1], [s * (0.82 - Math.abs(d) * 0.3), 0.42 + d * 0.7, 0.1 + d * 0.5]], [0.028, 0.012], 5, 4), '#8a6a4a');
      t.into(g);
      g.position.set(s * 0.55, 1.3, 0);
      this.root.add(g);
      this.arms.push(g);
    }
    this.root.visible = false;
  }

  on(): void {
    this.root.visible = true;
    this.grow = 0;
    this.jolt = 1;
  }
  off(): void {
    this.root.visible = false;
  }
  shake(k = 1): void {
    this.jolt = Math.max(this.jolt, k);
  }

  update(dt: number, t: number): void {
    if (!this.root.visible) return;
    this.jolt = Math.max(0, this.jolt - dt * 2.6);
    this.grow += (1 - this.grow) * damp(16, dt);
    // (whoever is stuck in there hammers a button: one calm wobble per press, not a tremble)
    const j = Math.sin(this.jolt * 10) * this.jolt;
    this.root.scale.set(this.grow * (1 + j * 0.06), this.grow * (1 - j * 0.09), this.grow * (1 + j * 0.06));
    this.root.rotation.z = j * 0.07;
    this.arms.forEach((a, i) => (a.rotation.z = (i ? 1 : -1) * (Math.sin(t * 3 + i * 2) * 0.12 + j * 0.35)));
    this.carrot.rotation.z = Math.sin(t * 2.2) * 0.06;
  }
}

// ───────────────────────────── forts ─────────────────────────────

interface Block {
  at: THREE.Vector3;
  rot: number;
  size: THREE.Vector3;
  /** 0 = gone, 1 = there. */
  k: number;
  goal: number;
}
interface Column {
  solid: Solid;
  blocks: Block[];
}

/** Walls of snow blocks, two high. A hit takes the top one off. All blocks are one draw call. */
export class Forts {
  readonly mesh: THREE.InstancedMesh;
  readonly columns: Column[] = [];
  private blocks: Block[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = V();

  constructor(mats: Mats, walls: { x: number; z: number; rot: number }[], floor: (x: number, z: number) => number, solids: Solid[]) {
    const W = 1.02;
    for (const w of walls) {
      const [c, s] = [Math.cos(w.rot), Math.sin(w.rot)];
      for (let i = 0; i < 4; i++) {
        const u = (i - 1.5) * W;
        const [x, z] = [w.x + c * u, w.z - s * u];
        const solid: Solid = { x, z, r: 0.2, hx: W / 2 - 0.12, hz: 0.28, rot: w.rot, h: 0 };
        const col: Column = { solid, blocks: [] };
        // the two in the middle are a little lower: something to look out through
        const n = i === 1 || i === 2 ? 2 : 3;
        for (let j = 0; j < n; j++) {
          const b: Block = { at: V(x, floor(x, z) + 0.36 + j * 0.76, z), rot: w.rot + Math.sin(i * 7 + j * 3 + w.x) * 0.07, size: V(W * 0.53, 0.42, 0.52 - j * 0.03), k: 1, goal: 1 };
          col.blocks.push(b);
          this.blocks.push(b);
        }
        solid.h = 0.76 * n + 0.1;
        solid.data = col;
        solids.push(solid);
        this.columns.push(col);
      }
    }
    // a block: a cube that has been patted round by two mittens
    const g = lumpGeo(5, 0.05);
    const p = g.attributes.position as THREE.BufferAttribute;
    const a = V();
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i);
      const e = Math.pow(Math.abs(a.x) ** 5 + Math.abs(a.y) ** 5 + Math.abs(a.z) ** 5, -1 / 5) * a.length();
      a.multiplyScalar(e * (1 + 0.03 * Math.sin(a.x * 9) * Math.cos(a.z * 8 + a.y * 5)));
      p.setXYZ(i, a.x, a.y, a.z);
    }
    g.deleteAttribute('normal');
    g.computeVertexNormals();
    smooth(g);
    this.mesh = new THREE.InstancedMesh(snowy(g, 0.3), Grove.of(mats).snow, this.blocks.length);
    this.mesh.frustumCulled = false;
    this.update(1);
  }

  /** The top block of a column goes. Returns where it was (null = nothing left). */
  knock(c: Column): THREE.Vector3 | null {
    const b = [...c.blocks].reverse().find((x) => x.goal > 0);
    if (!b) return null;
    b.goal = b.k = 0;
    const left = c.blocks.filter((x) => x.goal > 0).length;
    c.solid.h = 0.76 * left + 0.1;
    if (!left) c.solid.off = true;
    return b.at;
  }

  /** Snow again: every block that's gone grows up from below. */
  rebuild(): void {
    for (const c of this.columns) {
      for (const b of c.blocks) b.goal = 1;
      c.solid.h = 0.76 * c.blocks.length + 0.1;
      c.solid.off = false;
    }
  }
  get ruined(): boolean {
    return this.blocks.filter((b) => b.goal > 0).length < this.blocks.length * 0.45;
  }

  update(dt: number): void {
    this.blocks.forEach((b, i) => {
      b.k += (b.goal - b.k) * damp(b.goal ? 7 : 40, dt);
      const k = Math.max(0.0001, b.k);
      this.m.compose(this.s.copy(b.at).setY(b.at.y - (1 - k) * 0.6), this.q.setFromAxisAngle(UP, b.rot), b.size.clone().multiplyScalar(k));
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** Neighbouring points of a shape without an index get one normal together: round corners instead of facets. */
function smooth(g: THREE.BufferGeometry): void {
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  const sum = new Map<string, THREE.Vector3>();
  const key = (i: number) => `${Math.round(p.getX(i) * 500)},${Math.round(p.getY(i) * 500)},${Math.round(p.getZ(i) * 500)}`;
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const v = sum.get(k) ?? sum.set(k, V()).get(k)!;
    v.x += n.getX(i);
    v.y += n.getY(i);
    v.z += n.getZ(i);
  }
  for (const v of sum.values()) v.normalize();
  for (let i = 0; i < p.count; i++) {
    const v = sum.get(key(i))!;
    n.setXYZ(i, v.x, v.y, v.z);
  }
}

// ───────────────────────────── a spruce with too much on it ─────────────────────────────

export class LoadedTree {
  readonly root = new THREE.Group();
  readonly solid: Solid;
  /** Its height and how far its branches reach. */
  readonly h = 5.2;
  readonly r = 1.95;
  /** Is the snow still up there? */
  loaded = true;
  /** Seconds until it has snowed on it again. */
  bare = 0;
  private full: THREE.Mesh;
  private empty: THREE.Mesh;
  private jolt = 0;

  constructor(mats: Mats, seed: number, x: number, y: number, z: number, needles: THREE.Material) {
    const shape = { h: this.h, r: this.r, tiers: 6, paws: 8, droop: 0.62, seed, lod: 2 as const, bend: 0.05 };
    this.full = new THREE.Mesh(snowy(spruce({ ...shape, snow: 1.7 }), 0.4), needles);
    this.empty = new THREE.Mesh(snowy(spruce({ ...shape, snow: 0.12 }), 0.4), needles);
    this.empty.visible = false;
    this.root.add(this.full, this.empty);
    this.root.position.set(x, y, z);
    this.root.rotation.y = seed;
    this.solid = { x, z, r: 0.45, h: 1.1, data: this };
    void mats;
  }

  /** Is this point in among the branches? */
  holds(p: THREE.Vector3, size: number): boolean {
    const y = p.y - this.root.position.y;
    if (y < 0.7 || y > this.h) return false;
    return Math.hypot(p.x - this.root.position.x, p.z - this.root.position.z) < this.r * (1 - y / this.h) * 0.85 + size * 0.35;
  }

  /** Shaken. Returns true if the whole load comes down. */
  hit(): boolean {
    this.jolt = 1;
    if (!this.loaded) return false;
    this.loaded = false;
    this.bare = 13;
    this.full.visible = false;
    this.empty.visible = true;
    return true;
  }

  /** Returns true in the moment when it has snowed on it again. */
  update(dt: number, t: number): boolean {
    this.jolt = Math.max(0, this.jolt - dt * 1.3);
    this.root.rotation.z = Math.sin(this.jolt * 24) * 0.09 * this.jolt + Math.sin(t * 0.9 + this.root.position.x) * 0.006;
    this.root.rotation.x = Math.cos(this.jolt * 19) * 0.05 * this.jolt;
    if (this.loaded) return false;
    this.bare -= dt;
    if (this.bare > 0) return false;
    this.loaded = true;
    this.full.visible = true;
    this.empty.visible = false;
    this.jolt = 0.4;
    return true;
  }
}

/** The branches' own material: snow and needles, seen from both sides. */
export const branches = (): THREE.MeshStandardMaterial => winter({ lit: 'points', twoSided: true, sway: 0.0012 });

// ───────────────────────────── the very big one ─────────────────────────────

/** A snowball as high as a door, with half of the forest in it. Rolls along x. */
export class Avalanche {
  readonly root = new THREE.Group();
  /** What turns: people can be hung up in it. */
  readonly ball = new THREE.Group();
  readonly pos = V();
  r = 1.7;
  private legs: THREE.Group[] = [];
  private t = 0;

  constructor(mats: Mats) {
    const skin = new THREE.Mesh(snowy(lumpGeo(11, 0.055), 0.32), Grove.of(mats).snow);
    this.ball.add(skin);
    const matte = stuff.matte(mats);
    const cloth = stuff.cloth(mats);
    const wood = stuff.wood(mats);
    // what it has picked up on its way: twigs, a boot, and somebody's legs
    const b = new Build();
    const out = (a: number, e: number) => new THREE.Quaternion().setFromUnitVectors(UP, V(Math.cos(a) * Math.cos(e), Math.sin(e), Math.sin(a) * Math.cos(e)));
    const rot = (q: THREE.Quaternion): [number, number, number] => {
      const e = new THREE.Euler().setFromQuaternion(q);
      return [e.x, e.y, e.z];
    };
    const spots: [number, number][] = [[0.4, 0.2], [2.2, -0.5], [3.9, 0.7], [5.2, -0.1], [1.3, 1.1], [4.6, -0.9]];
    for (const [i, [a, e]] of spots.entries()) {
      const q = out(a, e);
      const p = V(0, 0.92, 0).applyQuaternion(q);
      b.add(wood, taper([[0, 0, 0], [0.03, 0.14, 0], [0.1 * (i % 2 ? 1 : -1), 0.34, 0.03]], [0.035, 0.028, 0.012], 6, 6), '#7a5a3e', [p.x, p.y, p.z], rot(q));
      b.add(wood, taper([[0.02, 0.12, 0], [-0.12 * (i % 2 ? 1 : -1), 0.27, 0.02]], [0.022, 0.008], 5, 4), '#7a5a3e', [p.x, p.y, p.z], rot(q));
    }
    {
      const q = out(2.9, 0.15);
      const p = V(0, 0.93, 0).applyQuaternion(q);
      b.add(matte, cyl(0.1, 0.12, 0.2, 14), '#c8322e', [p.x, p.y, p.z], rot(q));
      b.add(cloth, ring(0.115, 0.04, 16, 7).rotateX(Math.PI / 2), '#f4f0ea', [p.x * 1.1, p.y * 1.1, p.z * 1.1], rot(q));
    }
    b.into(this.ball);
    for (const s of [-1, 1]) {
      const g = new THREE.Group();
      const l = new Build();
      const [red, white] = [new THREE.Color('#d8323c'), new THREE.Color('#fff4e6')];
      l.add(cloth, pill(0.06, 0.26), (_x, y, _z, o) => void o.copy(Math.sin(y * 52) > 0 ? red : white), [0, 0.13, 0]);
      l.add(matte, box(0.12, 0.1, 0.22, 0.045), '#2b2230', [0, 0.32, 0.04]);
      l.into(g);
      const q = out(5.9 + s * 0.1, 0.35);
      g.position.copy(V(0, 0.95, 0).applyQuaternion(q));
      g.quaternion.copy(q);
      g.userData.rest = q.clone();
      this.ball.add(g);
      this.legs.push(g);
    }
    this.root.add(this.ball);
    this.root.visible = false;
  }

  /** Roll `dx` further. */
  roll(dx: number, dt: number, floor: number): void {
    this.t += dt;
    this.pos.x += dx;
    this.pos.y = floor + this.r * 0.9;
    this.root.position.copy(this.pos);
    this.ball.scale.setScalar(this.r);
    this.ball.quaternion.premultiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), -dx / this.r));
    this.legs.forEach((l, i) => l.quaternion.copy(l.userData.rest as THREE.Quaternion).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(Math.sin(this.t * 17 + i * Math.PI) * 0.55, 0, 0))));
  }
}

/** Gold with pink, turquoise and violet (red and green ones in the snow would be Christmas). */
const BULBS = ['#ffd27a', '#ff62b0', '#ffd27a', '#3fd0e0', '#ffd27a', '#9a86ff'];

/** The edge of the court: short sticks with a string of coloured lights between them, and their glow on the snow. */
export class FairyLights {
  readonly root = new THREE.Group();
  private bulbs: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private glow: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private hue: THREE.Color[] = [];
  private c = new THREE.Color();

  constructor(mats: Mats, hx: number, hz: number, floor: (x: number, z: number) => number) {
    const poles: THREE.Vector3[] = [];
    const run = (ax: number, az: number, bx: number, bz: number) => {
      const n = Math.max(2, Math.round(Math.hypot(bx - ax, bz - az) / 4.1));
      for (let i = 0; i < n; i++) {
        const [x, z] = [ax + ((bx - ax) * i) / n, az + ((bz - az) * i) / n];
        poles.push(V(x, floor(x, z), z));
      }
    };
    run(-hx, -hz, hx, -hz);
    run(hx, -hz, hx, hz);
    run(hx, hz, -hx, hz);
    run(-hx, hz, -hx, -hz);
    const H = 0.92;
    const b = new Build();
    const wood = stuff.wood(mats);
    const at: THREE.Vector3[] = [];
    poles.forEach((p, i) => {
      const lean = Math.sin(i * 5.3) * 0.07;
      b.add(wood, taper([[0, -0.3, 0], [lean * 0.4, 0.5, 0.01], [lean, H + 0.1, 0]], [0.085, 0.07, 0.055], 8, 5), '#8f7355', [p.x, p.y, p.z]);
      b.add(Grove.of(mats).snow, snowy(lumpGeo(3, 0.1).scale(0.13, 0.08, 0.13)), SNOW, [p.x + lean, p.y + H + 0.13, p.z]);
      b.add(Grove.of(mats).snow, snowy(lumpGeo(3, 0.12).scale(0.34, 0.15, 0.34)), SNOW, [p.x, p.y + 0.02, p.z]);
      const q = poles[(i + 1) % poles.length];
      const pts: THREE.Vector3[] = [];
      const N = 5;
      for (let k = 0; k <= N * 2; k++) {
        const t = k / (N * 2);
        const v = V().lerpVectors(p, q, t);
        v.y += H - Math.sin(t * Math.PI) * 0.36;
        pts.push(v);
        if (k % 2) at.push(v.clone().setY(v.y - 0.1));
      }
      b.add(stuff.matte(mats), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 14, 0.022, 5), '#1d2a22');
    });
    b.into(this.root);
    const n = at.length;
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 12, 9).scale(1, 1.3, 1), new THREE.MeshBasicMaterial(), n);
    this.glow = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        vertexShader: 'varying vec2 vQ; varying vec3 vC; void main() { vQ = uv * 2.0 - 1.0; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader: 'varying vec2 vQ; varying vec3 vC; void main() { float d = 1.0 - min(1.0, length(vQ)); gl_FragColor = vec4(vC * 0.085 * d * d, 1.0); }',
      }),
      n,
    );
    const m = new THREE.Matrix4();
    at.forEach((p, i) => {
      this.bulbs.setMatrixAt(i, m.makeTranslation(p));
      this.glow.setMatrixAt(i, m.makeScale(2.6, 1, 2.6).setPosition(p.x, floor(p.x, p.z) + 0.05, p.z));
      this.hue.push(new THREE.Color(BULBS[i % BULBS.length]));
      this.bulbs.setColorAt(i, this.c);
      this.glow.setColorAt(i, this.c);
    });
    for (const im of [this.bulbs, this.glow]) {
      im.computeBoundingSphere();
      im.userData.noShadow = true;
      this.root.add(im);
    }
    this.glow.renderOrder = 1;
    this.update(0);
  }

  /** They twinkle; `party` = they race round. */
  update(t: number, party = false): void {
    this.hue.forEach((h, i) => {
      const k = party ? 0.35 + 1.5 * Math.max(0, Math.sin(t * 9 - i * 0.55)) ** 3 : 0.75 + 0.3 * Math.sin(t * 1.7 + i * 2.4);
      this.bulbs.setColorAt(i, this.c.copy(h).multiplyScalar(k * 2.4));
      this.glow.setColorAt(i, this.c);
    });
    this.bulbs.instanceColor!.needsUpdate = this.glow.instanceColor!.needsUpdate = true;
  }
}

/** A stripe on the ground with arrows that run: this is where it comes. `uK` = how clearly. */
export function runway(w: number, h: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, h).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uWay: { value: 1 }, uSize: { value: new THREE.Vector2(w, h) } },
      vertexShader: 'varying vec2 vP; uniform vec2 uSize; void main() { vP = (uv - 0.5) * uSize; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uK; uniform float uTime; uniform float uWay; uniform vec2 uSize;
        void main() {
          if (uK <= 0.001) discard;
          float y = abs(vP.y) / (uSize.y * 0.5);
          float x = vP.x * uWay - uTime * 9.0 + y * uSize.y * 0.5;
          float f = abs(fract(x / 3.0) - 0.5) * 2.0;
          float arrow = smoothstep(0.42, 0.5, f) * (1.0 - smoothstep(0.74, 0.86, y));
          float edge = smoothstep(0.86, 0.9, y) * (1.0 - smoothstep(0.96, 1.0, y));
          float ends = (1.0 - smoothstep(uSize.x * 0.5 - 2.5, uSize.x * 0.5, abs(vP.x)));
          float a = max(arrow * 0.62, edge * 0.9) * ends * uK * (0.85 + 0.15 * sin(uTime * 10.0));
          gl_FragColor = vec4(vec3(2.3, 0.2, 0.14), a);
        }`,
    }),
  );
  m.renderOrder = 2;
  m.frustumCulled = false;
  m.userData.noShadow = true;
  return m;
}

export { SNOW };
