import * as THREE from 'three';
import type { SunShadow } from '../../engine/gfx/light.ts';
import { quality, type QualityName } from '../../engine/gfx/quality.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The worlds put up each kind of thing in one go: 29 mushrooms, 445 tufts of
//  grass, the ground itself, wherever on the island they are. For one camera
//  that's the cheapest way. But here four cameras draw all of it, also what's
//  behind them, and that was two thirds of every picture. So each camera gets
//  lists of its own with what it can see (and what throws a shadow into its
//  picture). They're made again when it has moved a little.
//
//  The originals stay where they are, invisible, and the worlds go on moving
//  them about: whatever changes is copied again.
// ─────────────────────────────────────────────────────────────────────────────

/** How far away a thing is still drawn, in times its own size (at 180 it's five pixels wide on the TV). */
const REACH: Record<QualityName, number> = { lav: 60, mellem: 100, høj: 190, ultra: 400 };
/** Something that shines is seen from so much further away. */
const BRIGHT: Record<QualityName, number> = { lav: 1.4, mellem: 2, høj: 3, ultra: 3 };
/** The one who lives here can stretch and jump this far (metres). */
const STRETCH = 32;
/** A list lasts until the camera has moved this far (metres), or turned this much (radians). */
const MOVED = 2.5;
const TURNED = 0.06;
/** Four players and the small picture. */
const EYES = 5;
/** Things that never stand still are copied for every picture – if there aren't more of them than this. */
const FEW = 80;
/** One big surface is cut into cells with about this many triangles. */
const CELL = 700;

const { clamp } = THREE.MathUtils;
const view = new THREE.Matrix4();
const frustum = new THREE.Frustum();
const m0 = new THREE.Matrix4();
const v0 = new THREE.Vector3();
const b0 = new THREE.Box3();
const now = new Float64Array(8);
const HOOKS = THREE.Object3D.prototype;

/** Where a camera was when its lists were made. */
class Eye {
  readonly at = new THREE.Vector3(NaN, 0, 0);
  private readonly turn = new THREE.Quaternion();
  private readonly shade = new THREE.Vector3();
  private readonly q = new THREE.Quaternion();
  private readonly planes = new Float32Array(16);
  private fov = 0;
  private aspect = 0;
  reach = 0;
  /** How far away it still sees what stands along the road (metres). */
  far = 0;
  /** Counts up every time it looks again. */
  look = 0;

  /** Has it moved so far that its lists have to be made again? `high`: how much of the screen's height its picture fills. */
  update(cam: THREE.PerspectiveCamera, middle: THREE.Vector3, high: number, along: number): void {
    cam.getWorldQuaternion(this.q);
    v0.setFromMatrixPosition(cam.matrixWorld);
    // (a narrow or a big picture shows small things further away)
    const reach = Math.round((REACH[quality.tier.name] * high * 2 * 60) / clamp(cam.fov, 20, 75) / 12) * 12;
    const far = Math.round(along / 5) * 5;
    const same = reach === this.reach && far === this.far && Math.abs(cam.fov - this.fov) < 1.5 && Math.abs(cam.aspect - this.aspect) < 0.03;
    if (same && v0.distanceToSquared(this.at) < MOVED * MOVED && this.q.angleTo(this.turn) < TURNED && this.shade.distanceToSquared(middle) < 9) return;
    this.look++;
    this.fov = cam.fov;
    this.aspect = cam.aspect;
    this.reach = reach;
    this.far = far;
    this.at.copy(v0);
    this.turn.copy(this.q);
    this.shade.copy(middle);
    frustum.setFromProjectionMatrix(view.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
    // the first four are the edges of the picture
    for (let i = 0; i < 4; i++) {
      frustum.planes[i].normal.toArray(this.planes, i * 4);
      this.planes[i * 4 + 3] = frustum.planes[i].constant;
    }
  }

  /** A ball. (With room for what the camera may do until it looks again.) */
  sees(x: number, y: number, z: number, r: number, reach: number): boolean {
    const { planes: p, at } = this;
    const d = Math.hypot(x - at.x, y - at.y, z - at.z);
    if (d > r * (reach + 1)) return false;
    const room = -(r + MOVED + 0.7 + d * (TURNED + 0.022));
    for (let k = 0; k < 16; k += 4) if (p[k] * x + p[k + 1] * y + p[k + 2] * z + p[k + 3] < room) return false;
    return true;
  }

  /** A box: its middle and half its size, from place `i` on. `far` = no further away than this. */
  seesBox(b: Float32Array, i: number, far: number): boolean {
    const { planes: p, at } = this;
    const [x, y, z, a, h, c] = [b[i], b[i + 1], b[i + 2], b[i + 3], b[i + 4], b[i + 5]];
    const [d, r] = [Math.hypot(x - at.x, y - at.y, z - at.z), Math.hypot(a, h, c)];
    if (d - r > far) return false;
    const room = -(MOVED + 0.7 + (d + r) * (TURNED + 0.022));
    for (let k = 0; k < 16; k += 4) {
      const reach = Math.abs(p[k]) * a + Math.abs(p[k + 1]) * h + Math.abs(p[k + 2]) * c;
      if (p[k] * x + p[k + 1] * y + p[k + 2] * z + p[k + 3] + reach < room) return false;
    }
    return true;
  }
}

/** What the sun's shadow covers just now. */
class Shade {
  readonly middle = new THREE.Vector3();
  private readonly right: THREE.Vector3;
  private readonly up: THREE.Vector3;
  private readonly dir: THREE.Vector3;
  on = false;

  constructor(private readonly sun: SunShadow) {
    [this.right, this.up, this.dir] = (['right', 'up', 'dir'] as const).map((k) => sun[k as never] as THREE.Vector3);
  }
  /** Can something here throw a shadow into it? */
  holds(x: number, y: number, z: number, r: number): boolean {
    const { middle: m, right, up, dir } = this;
    const wide = this.sun.light.shadow.camera.right + 4 + r;
    const [a, b, c] = [x - m.x, y - m.y, z - m.z];
    return Math.abs(a * right.x + b * right.y + c * right.z) < wide && Math.abs(a * up.x + b * up.y + c * up.z) < wide && a * dir.x + b * dir.y + c * dir.z > -wide;
  }
}

/**
 * What one camera draws in place of the original, in three heaps: what's only
 * there for its shadow, what's in the picture and throws one too, and what's
 * just in the picture. So the sun can stop early, and the camera begins late.
 */
interface List {
  mesh: THREE.Mesh;
  look: number;
  stamp: number;
  /** Does it throw shadows at all? */
  casts: boolean;
  /** Has the graphics card been introduced to it? */
  met: boolean;
  /** Where each of the heaps ends. */
  dark: number;
  both: number;
  all: number;
}

/** Something that's spread over the whole island. */
abstract class Net {
  readonly lists: List[] = [];
  /** How many times the original has changed. */
  stamp = 0;
  /** It stands along the road, and nobody needs that from the other side of the lake: how many times as far as the eye's `far` (0 = that doesn't matter). */
  protected readonly times: number;
  /** Which heap each of its parts is in. */
  protected heap = new Uint8Array(0);
  private readonly state = new Float64Array(8);

  constructor(readonly mesh: THREE.Mesh) {
    this.times = { beside: 1, tall: 3 }[mesh.userData.long as string] ?? 0;
  }

  /** Where are its parts now? */
  protected abstract measure(): void;
  protected abstract copy(): THREE.Mesh;
  /** Puts what the camera needs into its list. */
  protected abstract fill(l: List, eye: Eye, shade: Shade | null): void;
  /** Only this piece of the list gets drawn from now on. */
  protected abstract cut(to: THREE.Mesh, from: number, end: number): void;

  /** Lays the parts out, heap by heap. `put` writes number `i` at place `at`, and says how much room it took. */
  protected deal(l: List, parts: number, put: (i: number, at: number) => number): void {
    let at = 0;
    const pile = (h: number) => {
      for (let i = 0; i < parts; i++) if (this.heap[i] === h) at += put(i, at);
      return at;
    };
    l.dark = pile(0);
    l.both = pile(1);
    l.all = pile(2);
    this.cut(l.mesh, l.dark, l.all);
  }

  /** A list for every camera. */
  open(root: THREE.Object3D): void {
    this.changed();
    this.state.set(now);
    this.measure();
    for (let i = 0; i < EYES; i++) {
      const m = this.copy();
      const like = this.mesh;
      m.name = like.name;
      // (in the small picture only one thing throws a shadow, see Thrift)
      const l: List = { mesh: m, look: -1, stamp: -1, casts: like.castShadow && i < EYES - 1, met: false, dark: 0, both: 0, all: 0 };
      m.onBeforeShadow = () => this.cut(m, 0, l.both);
      m.onAfterShadow = () => this.cut(m, l.dark, l.all);
      m.receiveShadow = like.receiveShadow;
      m.renderOrder = like.renderOrder;
      m.customDepthMaterial = like.customDepthMaterial;
      m.onBeforeRender = like.onBeforeRender;
      m.userData = like.userData;
      m.frustumCulled = m.visible = m.matrixAutoUpdate = m.matrixWorldAutoUpdate = false;
      root.add(m);
      this.lists.push(l);
    }
    // nobody sees the original any more (its `visible` still belongs to the world)
    this.mesh.layers.disableAll();
  }

  /** Has the world moved or changed something? */
  changed(): boolean {
    const m = this.mesh as THREE.InstancedMesh;
    const e = m.matrixWorld.elements;
    now[0] = m.isInstancedMesh ? m.instanceMatrix.version : 0;
    now[1] = m.instanceColor?.version ?? 0;
    now[2] = m.count ?? 1;
    now[3] = e[12];
    now[4] = e[13];
    now[5] = e[14];
    now[6] = e[0];
    now[7] = e[8];
    for (let i = 0; i < 8; i++) if (now[i] !== this.state[i]) return true;
    return false;
  }

  /** `there`: hasn't the world put it away? */
  show(slot: number, eye: Eye, shade: Shade, there: boolean): void {
    const l = this.lists[slot];
    // the very first time three gets to see it and its shadow, even if there's nothing in it: otherwise their shaders are made in the middle of the race
    const first = !l.met;
    l.met = true;
    l.mesh.material = this.mesh.material;
    if (!there) {
      if (!first) return;
      this.cut(l.mesh, 0, 0);
      l.mesh.visible = true;
      l.mesh.castShadow = l.casts;
      return;
    }
    if (this.changed()) {
      this.state.set(now);
      this.stamp++;
      this.measure();
    }
    if (l.look !== eye.look || l.stamp !== this.stamp) {
      l.mesh.matrixWorld.copy(this.mesh.matrixWorld);
      this.fill(l, eye, shade.on && l.casts ? shade : null);
      l.look = eye.look;
      l.stamp = this.stamp;
    }
    l.mesh.visible = l.all > 0 || first;
    l.mesh.castShadow = l.both > 0 || (first && l.casts);
  }
  hide(): void {
    for (const l of this.lists) l.mesh.visible = false;
  }

  /** The original again. */
  close(): void {
    this.mesh.layers.enable(0);
    for (const l of this.lists) {
      if (l.mesh.geometry !== this.mesh.geometry) l.mesh.geometry.dispose();
      (l.mesh as THREE.InstancedMesh).dispose?.();
      l.mesh.removeFromParent();
    }
    this.lists.length = 0;
  }
}

/** Many of the same thing, each with a ball round it. */
class Crowd extends Net {
  /** Middle and radius, in the world. */
  private readonly balls: Float32Array;
  /** What each thing has of its own apart from its place and its colour. */
  private readonly own: string[];
  private readonly bright: boolean;
  /** The biggest of them. */
  most = 0;

  constructor(private readonly crowd: THREE.InstancedMesh) {
    super(crowd);
    this.balls = new Float32Array(crowd.instanceMatrix.count * 4);
    this.heap = new Uint8Array(crowd.instanceMatrix.count);
    const { attributes } = crowd.geometry;
    this.own = Object.keys(attributes).filter((k) => (attributes[k] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute);
    this.bright = shines(crowd);
    this.measure();
  }

  protected measure(): void {
    const { crowd: mesh, balls } = this;
    const g = mesh.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const { center, radius } = g.boundingSphere!;
    for (let i = 0; i < mesh.count; i++) {
      mesh.getMatrixAt(i, m0);
      m0.premultiply(mesh.matrixWorld);
      v0.copy(center).applyMatrix4(m0).toArray(balls, i * 4);
      const r = radius * m0.getMaxScaleOnAxis();
      this.most = Math.max(this.most, r);
      balls[i * 4 + 3] = r;
    }
  }

  protected copy(): THREE.InstancedMesh {
    const { crowd: mesh, own } = this;
    let g = mesh.geometry;
    if (own.length) {
      g = new THREE.BufferGeometry();
      for (const [k, a] of Object.entries(mesh.geometry.attributes)) g.setAttribute(k, own.includes(k) ? a.clone() : a);
      g.setIndex(mesh.geometry.index);
      g.boundingSphere = mesh.geometry.boundingSphere;
    }
    const m = new THREE.InstancedMesh(g, mesh.material, mesh.instanceMatrix.count);
    if (mesh.instanceColor) m.instanceColor = mesh.instanceColor.clone() as THREE.InstancedBufferAttribute;
    return m;
  }

  protected fill(l: List, eye: Eye, shade: Shade | null): void {
    const { crowd: from, balls, own } = this;
    const to = l.mesh as THREE.InstancedMesh;
    const pairs: [from: THREE.BufferAttribute, to: THREE.BufferAttribute][] = [[from.instanceMatrix, to.instanceMatrix]];
    if (from.instanceColor && to.instanceColor) pairs.push([from.instanceColor, to.instanceColor]);
    for (const k of own) pairs.push([from.geometry.attributes[k] as THREE.BufferAttribute, to.geometry.attributes[k] as THREE.BufferAttribute]);
    const size = eye.reach * (this.bright ? BRIGHT[quality.tier.name] : 1);
    for (let i = 0; i < from.count; i++) {
      const [x, y, z, r] = [balls[i * 4], balls[i * 4 + 1], balls[i * 4 + 2], balls[i * 4 + 3]];
      const reach = this.times ? (eye.far * this.times) / r : size;
      this.heap[i] = heapOf(eye.sees(x, y, z, r, reach), !!shade?.holds(x, y, z, r));
    }
    this.deal(l, from.count, (i, at) => {
      for (const [a, b] of pairs) {
        const k = a.itemSize;
        for (let q = 0; q < k; q++) b.array[at * k + q] = a.array[i * k + q];
      }
      return 1;
    });
    if (l.all) for (const [, b] of pairs) renew(b, l.all * b.itemSize);
  }

  /** (The card always begins with the first of them.) */
  protected cut(to: THREE.Mesh, from: number, end: number): void {
    (to as THREE.InstancedMesh).count = end > from ? end : 0;
  }
}

/**
 * One big surface: the ground, the sea, and all that the worlds have melted
 * together. Its triangles lie sorted in cells, each with a box round it, and
 * every camera has its own list of triangles for the same corners.
 */
class Cloth extends Net {
  private readonly tris: Uint16Array | Uint32Array;
  /** The same, cell by cell. */
  private readonly cells: (Uint16Array | Uint32Array)[] = [];
  /** Middle and half the size: in its own space, and in the world. */
  private readonly boxes: Float32Array;
  private readonly world: Float32Array;

  constructor(mesh: THREE.Mesh, /** How far its corners can be moved up and down by a shader. */ private readonly waves = 0) {
    super(mesh);
    const g = mesh.geometry;
    const p = g.attributes.position;
    const index = g.index;
    const n = (index ? index.count : p.count) / 3;
    const corner = (i: number) => (index ? index.getX(i) : i);
    const side = clamp(Math.round(Math.sqrt(n / CELL)), 2, 12);
    const [x, z] = [new Float32Array(n), new Float32Array(n)];
    for (let i = 0; i < n; i++) {
      x[i] = p.getX(corner(i * 3)) + p.getX(corner(i * 3 + 1)) + p.getX(corner(i * 3 + 2));
      z[i] = p.getZ(corner(i * 3)) + p.getZ(corner(i * 3 + 1)) + p.getZ(corner(i * 3 + 2));
    }
    // first into strips, then each strip into cells: all of them get equally much
    const deal = (list: number[], by: Float32Array): number[][] => {
      const s = Float32Array.from(list, (i) => by[i]).sort();
      const cuts = Array.from({ length: side - 1 }, (_, i) => s[Math.floor((s.length * (i + 1)) / side)]);
      const out: number[][] = Array.from({ length: side }, () => []);
      for (const i of list) {
        let k = 0;
        while (k < cuts.length && by[i] >= cuts[k]) k++;
        out[k].push(i);
      }
      return out;
    };
    const heaps = deal(Array.from({ length: n }, (_, i) => i), x).flatMap((strip) => (strip.length ? deal(strip, z) : [])).filter((c) => c.length);
    this.tris = p.count > 65535 ? new Uint32Array(n * 3) : new Uint16Array(n * 3);
    this.boxes = new Float32Array(heaps.length * 6);
    this.world = new Float32Array(heaps.length * 6);
    let at = 0;
    heaps.forEach((cell, c) => {
      b0.makeEmpty();
      for (const i of cell)
        for (let q = 0; q < 3; q++) {
          const v = corner(i * 3 + q);
          this.tris[at++] = v;
          b0.expandByPoint(v0.fromBufferAttribute(p, v));
        }
      this.cells.push(this.tris.subarray(at - cell.length * 3, at));
      b0.getCenter(v0).toArray(this.boxes, c * 6);
      b0.getSize(v0).multiplyScalar(0.5).toArray(this.boxes, c * 6 + 3);
    });
    this.heap = new Uint8Array(heaps.length);
  }

  protected measure(): void {
    const { boxes: b, world: w, mesh } = this;
    for (let i = 0; i < b.length; i += 6) {
      b0.min.set(b[i] - b[i + 3], b[i + 1] - b[i + 4], b[i + 2] - b[i + 5]);
      b0.max.set(b[i] + b[i + 3], b[i + 1] + b[i + 4], b[i + 2] + b[i + 5]);
      b0.applyMatrix4(mesh.matrixWorld);
      b0.getCenter(v0).toArray(w, i);
      b0.getSize(v0).multiplyScalar(0.5).toArray(w, i + 3);
      w[i + 4] += this.waves;
    }
  }

  protected copy(): THREE.Mesh {
    const like = this.mesh.geometry;
    const g = new THREE.BufferGeometry();
    for (const [k, a] of Object.entries(like.attributes)) g.setAttribute(k, a);
    g.setIndex(new THREE.BufferAttribute(this.tris.slice(), 1));
    if (!like.boundingSphere) like.computeBoundingSphere();
    g.boundingSphere = like.boundingSphere;
    return new THREE.Mesh(g, this.mesh.material);
  }

  protected fill(l: List, eye: Eye, shade: Shade | null): void {
    const { cells, world: w } = this;
    const index = l.mesh.geometry.index!;
    const list = index.array as Uint32Array;
    const far = this.times ? eye.far * this.times : Infinity;
    for (let c = 0, i = 0; c < cells.length; c++, i += 6) this.heap[c] = heapOf(eye.seesBox(w, i, far), !!shade?.holds(w[i], w[i + 1], w[i + 2], Math.hypot(w[i + 3], w[i + 4], w[i + 5])));
    this.deal(l, cells.length, (c, at) => {
      list.set(cells[c], at);
      return cells[c].length;
    });
    if (l.all) renew(index, l.all);
  }

  protected cut(to: THREE.Mesh, from: number, end: number): void {
    // (three doesn't even begin with a range that ends before it starts)
    if (end > from) to.geometry.setDrawRange(from, end - from);
    else to.geometry.setDrawRange(1, -1);
  }
}

/** 0 = only its shadow is seen, 1 = it and its shadow, 2 = only the thing itself, 3 = nothing. */
const heapOf = (seen: boolean, dark: boolean): number => (dark ? (seen ? 1 : 0) : seen ? 2 : 3);

function renew(a: THREE.BufferAttribute, length: number): void {
  a.clearUpdateRanges();
  a.addUpdateRange(0, length);
  a.needsUpdate = true;
}

/** A small thing on its own: nobody draws it where it can't be seen. */
interface Lone {
  o: THREE.Mesh;
  bright: boolean;
  /** Or it's a whole swarm of tiny things that move about. */
  swarm?: THREE.InstancedMesh;
  /** three draws it always, because nobody knows where it goes next. But never further than this. */
  within?: number;
}

export class Sieve {
  private nets: Net[] = [];
  private readonly lone: Lone[] = [];
  private readonly eyes = Array.from({ length: EYES }, () => new Eye());
  private readonly root = new THREE.Group();
  private readonly shade: Shade;

  constructor(land: THREE.Object3D, sun: SunShadow, resident?: THREE.Object3D) {
    this.root.name = 'sieve';
    this.shade = new Shade(sun);
    land.updateMatrixWorld(true);
    const find = (o: THREE.Object3D) => {
      // (a forest that's an LOD sieves its trees itself)
      if ((o as THREE.LOD).isLOD) return;
      if (o === resident) return o.traverse((q) => (q as THREE.Mesh).isMesh && this.watch(q as THREE.Mesh));
      if ((o as THREE.Mesh).isMesh) this.take(o as THREE.Mesh);
      for (const c of o.children) find(c);
    };
    find(land);
    for (const n of this.nets) n.open(this.root);
    land.add(this.root);
  }

  /** The one who lives here: nobody copies them, but whoever has their back turned needn't draw them. (Thrift sees to the fur.) */
  private watch(o: THREE.Mesh): void {
    if (o.frustumCulled || Array.isArray(o.material) || (o.material.customProgramCacheKey?.() ?? '').startsWith('fur|')) return;
    const im = o as THREE.InstancedMesh;
    this.lone.push({ o, bright: false, swarm: im.isInstancedMesh && im.count > FEW ? im : undefined, within: STRETCH });
  }

  private take(o: THREE.Mesh): void {
    const g = o.geometry;
    const im = o as THREE.InstancedMesh;
    if (Array.isArray(o.material) || (o as THREE.SkinnedMesh).isSkinnedMesh || g.morphAttributes.position) return;
    // somebody who hides behind the trees and wants to know who's looking
    const peep = o.parent?.children[0]?.name === 'peepers';
    // it does something of its own while it's drawn (the forest's trees have simple doubles that only the moon sees)
    const busy = !peep && (o.onBeforeRender !== HOOKS.onBeforeRender || o.onBeforeShadow !== HOOKS.onBeforeShadow);
    const plain = !(o.material as THREE.ShaderMaterial).isShaderMaterial;
    // (the road and what stands beside it, all the way round)
    const long = !!o.userData.long;
    // (what's moved by its matrices is where they say; what a shader moves may be anywhere)
    const rocks = im.isInstancedMesh && plain && im.instanceMatrix.usage !== THREE.StaticDrawUsage;
    const still = o.frustumCulled || peep || rocks || o.userData.sieve === true;
    if (im.isInstancedMesh) {
      const { attributes: a } = g;
      const calm = Object.keys(a).every((k) => !(a[k] as THREE.InstancedBufferAttribute).isInstancedBufferAttribute || (a[k] as THREE.InstancedBufferAttribute).usage === THREE.StaticDrawUsage);
      if (busy || !still || !calm || (im.count < 2 && !long) || (o.material.customProgramCacheKey?.() ?? '').startsWith('fur|')) return;
      if (rocks && im.count > FEW) {
        this.lone.push({ o, bright: false, swarm: im });
        return;
      }
      const net = new Crowd(im);
      // all of them in one spot: nothing to win
      im.computeBoundingSphere();
      if (!peep && !rocks && !long && im.boundingSphere!.radius * im.matrixWorld.getMaxScaleOnAxis() < net.most * 2.2 && !o.userData.sieve) return;
      this.nets.push(net);
      return;
    }
    if (busy) return;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const r = g.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis();
    const tris = (g.index ? g.index.count : g.attributes.position.count) / 3;
    const sea = !!(o.material as THREE.ShaderMaterial).uniforms?.tFloor;
    if ((long || (r > 42 && tris > 4000)) && g.drawRange.count === Infinity && !g.groups.length && (sea || (still && plain && !o.material.transparent))) this.nets.push(new Cloth(o, sea ? 0.7 : 0.1));
    else if (r < 9 && still) this.lone.push({ o, bright: shines(o) });
  }

  /** Right before a camera draws. `slot` = which one it is; `middle` = where its shadows gather; `high` = how much of the screen's height it fills; `far` = how far it sees along the road. */
  before(slot: number, cam: THREE.PerspectiveCamera, middle: THREE.Vector3, high: number, far: number): void {
    const eye = this.eyes[slot];
    eye.update(cam, middle, high, far);
    this.shade.on = quality.tier.shadow > 0 && slot < EYES - 1;
    this.shade.middle.copy(middle);
    for (const net of this.nets) {
      net.hide();
      net.show(slot, eye, this.shade, shown(net.mesh));
    }
    // many things that never stand still: copying them for every camera costs more than it saves
    const restless = this.nets.filter((n) => n.stamp > 40 && (n.mesh as THREE.InstancedMesh).count > FEW);
    if (restless.length) {
      for (const n of restless) n.close();
      this.nets = this.nets.filter((n) => !restless.includes(n));
    }
    for (const l of this.lone) l.o.layers.mask = this.small(l, eye) || (l.within && this.behind(l, eye)) ? 0 : 1;
  }

  /** Is it too small to be seen from here? */
  private small({ o, bright, swarm }: Lone, eye: Eye): boolean {
    if (!o.geometry.boundingSphere) o.geometry.computeBoundingSphere();
    const { center, radius } = o.geometry.boundingSphere!;
    let [r, d] = [0, Infinity];
    if (swarm) {
      // (a dozen of them will do to know where it is)
      for (let i = 0; i < swarm.count; i += Math.ceil(swarm.count / 12)) {
        swarm.getMatrixAt(i, m0);
        m0.premultiply(swarm.matrixWorld);
        r = Math.max(r, radius * m0.getMaxScaleOnAxis());
        d = Math.min(d, v0.setFromMatrixPosition(m0).distanceTo(eye.at) - 6);
      }
    } else {
      r = radius * o.matrixWorld.getMaxScaleOnAxis();
      d = v0.copy(center).applyMatrix4(o.matrixWorld).distanceTo(eye.at);
    }
    return d > r * (eye.reach * (bright ? BRIGHT[quality.tier.name] : 1) + 1) + MOVED;
  }

  /** Is it certainly outside the picture, and its shadow too? */
  private behind({ o, within }: Lone, eye: Eye): boolean {
    const { x, y, z } = v0.setFromMatrixPosition(o.matrixWorld);
    return !eye.sees(x, y, z, within!, Infinity) && !(this.shade.on && o.castShadow && this.shade.holds(x, y, z, within!));
  }

  dispose(): void {
    for (const net of this.nets) net.close();
    for (const { o } of this.lone) o.layers.mask = 1;
    this.root.removeFromParent();
  }
}

/** Lamps, stars, flames: one sees them long after the thing itself has become too small. */
function shines(o: THREE.Mesh): boolean {
  const m = o.material as THREE.MeshStandardMaterial;
  return m.name === 'glow' || (m as unknown as THREE.ShaderMaterial).isShaderMaterial === true || (m as unknown as THREE.MeshBasicMaterial).isMeshBasicMaterial === true || ((m.emissive?.getHex() ?? 0) !== 0 && m.emissiveIntensity > 0.6);
}

/** Neither the thing itself nor anything it's part of has been put away. */
function shown(o: THREE.Object3D): boolean {
  for (let q: THREE.Object3D | null = o; q; q = q.parent) if (!q.visible) return false;
  return true;
}
