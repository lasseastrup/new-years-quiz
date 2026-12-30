import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { remember } from '../../engine/gfx/revive.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import type { Paint, V3 } from '../../figures/shapes.ts';
import type { Placement } from '../kit.ts';
import { Build, type Ctx } from './kit.ts';
import { Heap, SHEET, STUFF, many, roomStuff, type Stuff } from './stue-land-stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The tools the big living room is built with. Everything that stands still
//  is melted together per zone (a zone = one piece of furniture with all that
//  belongs to it), all candle flames and glowing spots are one draw call,
//  and all printed things share a picture or two.
//
//  Whatever is solid is written down exactly, as boxes and round posts, while
//  it's being built: the room knows its own floor plan.
// ─────────────────────────────────────────────────────────────────────────────

/** A solid box on the floor, or a plate in the air (y0 > 0: there's a way underneath). `rot` like a hero's. */
export interface RoomBox {
  x: number;
  z: number;
  hx: number;
  hz: number;
  rot: number;
  y0: number;
  y1: number;
}
/** A solid round thing: a leg, a figure. */
export interface RoomPost {
  x: number;
  z: number;
  r: number;
  h: number;
}
/** Something to run under: `y` is its underside. */
export interface RoomRoof {
  x: number;
  z: number;
  hx: number;
  hz: number;
  rot: number;
  y: number;
}
/** A roof with its turn worked out. */
interface Shade extends RoomRoof {
  c: number;
  s: number;
}
/** A piece of the train, where it is right now. */
export interface RoomCar {
  x: number;
  z: number;
  rot: number;
  hx: number;
  hz: number;
  h: number;
}
export interface RoomInfo {
  boxes: RoomBox[];
  posts: RoomPost[];
  roofs: RoomRoof[];
  train: RoomCar[];
}

/** Meshes on this layer throw the standing shadows of the moon and the fire (players' figures aren't on it, so they leave no ghosts behind). */
export const STILL = 5;

const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

const matrix = (pos: V3, rot: V3, scale: V3 | number): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(...pos), tmpQ.setFromEuler(tmpE.set(...rot)), typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale));

/** One zone, or one thing that moves: solid things, and sheets that are seen from both sides. */
interface Pile {
  solid: Heap;
  sheets: Heap;
}

const ONE = new THREE.Matrix4();

/** A place to build at, with its own directions: things are added relative to it, and paint sees the place's own coordinates. */
export class Spot {
  constructor(
    readonly room: Room,
    readonly pile: Pile,
    readonly m: THREE.Matrix4 = new THREE.Matrix4(),
  ) {}

  /** A place inside this one. */
  at(pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): Spot {
    return new Spot(this.room, this.pile, this.m.clone().multiply(matrix(pos, rot, scale)));
  }

  add(mat: Stuff | THREE.Material, geo: THREE.BufferGeometry, paint: Paint, pos?: V3, rot?: V3, scale?: V3 | number): this {
    const local = pos ? matrix(pos, rot ?? [0, 0, 0], scale ?? 1) : ONE;
    if (mat instanceof THREE.Material) this.room.loose(mat, geo, paint, local, this.m);
    else (mat.sheet ? this.pile.sheets : this.pile.solid).add(mat.id, geo, paint, local, this.m);
    return this;
  }

  /** A picture from the shared sheet of prints, as a plate facing +z. */
  print(w: number, h: number, draw: Draw, o: { px?: number; key?: string; pos?: V3; rot?: V3; seg?: number; bend?: (x: number, y: number) => number; tint?: Paint } = {}): this {
    const { geo, mat } = this.room.prints.plate(w, h, draw, o.px, o.key, o.seg);
    if (o.bend) {
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) p.setZ(i, o.bend(p.getX(i), p.getY(i)));
      geo.computeVertexNormals();
    }
    return this.add(mat, geo, o.tint ?? '#ffffff', o.pos, o.rot);
  }

  /** Where a point of this place is in the room. */
  out(x: number, y: number, z: number): THREE.Vector3 {
    return new THREE.Vector3(x, y, z).applyMatrix4(this.m);
  }

  private get turn(): number {
    const e = this.m.elements;
    return Math.atan2(e[8], e[10]);
  }

  private get size(): number {
    const e = this.m.elements;
    return Math.hypot(e[8], e[9], e[10]);
  }

  /** Solid: a box with half sizes hx × hz, `top` high (from `bottom`, if there's a way underneath). */
  solid(hx: number, hz: number, top: number, o: { x?: number; z?: number; rot?: number; bottom?: number } = {}): this {
    const s = this.size;
    const p = this.out(o.x ?? 0, 0, o.z ?? 0);
    const y = this.m.elements[13];
    this.room.box({ x: p.x, z: p.z, hx: hx * s, hz: hz * s, rot: this.turn + (o.rot ?? 0), y0: o.bottom ? y + o.bottom * s : 0, y1: y + top * s });
    return this;
  }

  /** Solid and round. */
  post(r: number, h: number, x = 0, z = 0): this {
    const s = this.size;
    const p = this.out(x, 0, z);
    this.room.post({ x: p.x, z: p.z, r: r * s, h: this.m.elements[13] + h * s });
    return this;
  }

  /** There's a way through under this; what stands there is in its shade. */
  roof(hx: number, hz: number, y: number, x = 0, z = 0): this {
    const s = this.size;
    const p = this.out(x, 0, z);
    this.room.info.roofs.push({ x: p.x, z: p.z, hx: hx * s, hz: hz * s, rot: this.turn, y: this.m.elements[13] + y * s });
    return this;
  }
}

const CANDLE: V3 = [1, 0.62, 0.25];

export class Room {
  readonly info: RoomInfo = { boxes: [], posts: [], roofs: [], train: [] };
  /** What things are made of. `drape` and `leaflet`: cloth and paper that are seen from both sides. */
  readonly m = { ...STUFF, drape: SHEET.cloth, leaflet: SHEET.paper, wrap: SHEET.foil };
  /** All of it, really. */
  readonly solid = roomStuff(false);
  readonly sheets = roomStuff(true);
  readonly glows = new Glows();
  readonly prints = new Prints();
  /** Chrome and coloured glass: they mirror this very room. */
  readonly mirror = new THREE.MeshStandardMaterial({ metalness: 1, roughness: 0.07, vertexColors: true });
  /** Small lights in dark corners: a candle end, a fairy light. They're painted onto what's near them (`c`: their colour, if it's not a candle's). */
  readonly lamps: { p: THREE.Vector3; r: number; k: number; c?: V3 }[] = [];
  /** Big things around the field: they aren't in anybody's way, but the floor mirrors them. */
  readonly bulk: RoomBox[] = [];
  private zones = new Map<string, Pile & { still: boolean }>();
  /** What has a picture on it, or mirrors: one draw call each for the whole room. */
  private extra = new Build();

  constructor(readonly ctx: Ctx) {
    this.mirror.name = 'mirror';
  }

  /** Where one zone is built. `still`: too far off for shadows of its own. */
  zone(name: string, still = false): Spot {
    let z = this.zones.get(name);
    if (!z) this.zones.set(name, (z = { solid: new Heap(), sheets: new Heap(), still }));
    return new Spot(this, z);
  }

  /** Something that moves by itself: build it around the origin, then ask for its mesh(es). */
  thing(build: (s: Spot) => void): THREE.Group {
    const s = new Spot(this, { solid: new Heap(), sheets: new Heap() });
    build(s);
    const g = new THREE.Group();
    for (const [heap, mat] of [[s.pile.solid, this.solid], [s.pile.sheets, this.sheets]] as const) if (heap.nv) g.add(new THREE.Mesh(heap.geometry(), mat));
    return g;
  }

  /** The same small thing in many places. */
  many(build: (s: Spot) => void, places: Placement[], colors?: THREE.Color[]): THREE.InstancedMesh {
    const s = new Spot(this, { solid: new Heap(), sheets: new Heap() });
    build(s);
    const { solid, sheets } = s.pile;
    const [heap, mat] = solid.nv ? [solid, this.solid] : [sheets, this.sheets];
    return many(heap.geometry(), mat, places, colors);
  }

  loose(mat: THREE.Material, geo: THREE.BufferGeometry, paint: Paint, local: THREE.Matrix4, base: THREE.Matrix4): void {
    geo.applyMatrix4(local);
    let p = paint;
    if (typeof paint === 'function') {
      const inv = base.clone().invert();
      p = (x, y, z, out) => {
        tmpV.set(x, y, z).applyMatrix4(inv);
        paint(tmpV.x, tmpV.y, tmpV.z, out);
      };
    }
    this.extra.base.copy(base);
    this.extra.add(mat, geo, p);
  }

  box(b: RoomBox): void {
    this.info.boxes.push(b);
    // for those who only know round things: a row of posts that never sticks out of the box
    // (not for a ceiling, and not for a chess board: nobody can step up on a post)
    if (b.y0 > 0 || b.y1 < 0.62) return;
    const r = Math.min(b.hx, b.hz);
    const long = Math.max(b.hx, b.hz);
    const n = Math.max(1, Math.ceil(long / (r * 1.1)));
    const [c, s] = [Math.cos(b.rot), Math.sin(b.rot)];
    for (let i = 0; i < n; i++) {
      const d = n === 1 ? 0 : ((i / (n - 1)) * 2 - 1) * (long - r);
      const [lx, lz] = b.hx > b.hz ? [d, 0] : [0, d];
      this.ctx.solid(b.x + lx * c + lz * s, b.z - lx * s + lz * c, r, b.y1);
    }
  }

  post(p: RoomPost): void {
    this.info.posts.push(p);
    this.ctx.solid(p.x, p.z, p.r, p.h);
  }

  /** How much light gets to a point under one of these roofs (1 = all of it). */
  private shade(roofs: Shade[], x: number, y: number, z: number): number {
    let k = 1;
    // (when there are no real shadows, all of the shade has to be painted)
    const [low, tall] = quality.tier.shadow ? [0.56, 0.4] : [0.78, 0.6];
    for (const r of roofs) {
      if (y > r.y + 0.4) continue;
      const dx = x - r.x;
      const dz = z - r.z;
      const d = Math.max(Math.abs(dx * r.c - dz * r.s) - r.hx, Math.abs(dx * r.s + dz * r.c) - r.hz);
      // the light reaches about as far in as the roof is high
      const into = Math.min(1, 0.12 - d / (r.y * 1.1));
      if (into > 0) k *= 1 - into * (r.y < 12 ? low : tall);
    }
    return k;
  }

  /** Everything has been put in its place: melt it together. */
  finish(): void {
    for (const [name, z] of this.zones) {
      for (const [heap, mat] of [[z.solid, this.solid], [z.sheets, this.sheets]] as const) {
        if (!heap.nv) continue;
        this.dimHeap(heap);
        const mesh = new THREE.Mesh(heap.geometry(), mat);
        mesh.name = `${name}:${mat.name}`;
        if (z.still) mesh.userData.noCast = true;
        else mesh.layers.enable(STILL);
        this.ctx.add(mesh);
      }
    }
    const g = new THREE.Group();
    for (const mesh of this.extra.into(g)) {
      const mat = mesh.material as THREE.Material;
      mesh.name = `room:${mat.name}`;
      if (mat === this.mirror) mesh.layers.enable(STILL);
      else mesh.userData.noCast = true;
      if (mat.name === 'glow') mesh.userData.noShadow = true;
      else this.dim(mesh.geometry);
    }
    this.ctx.add(g);
    this.zones.clear();
    this.prints.done();
    this.ctx.add(this.glows.build());
    const { root } = this.ctx;
    root.traverse((o) => {
      const l = o as THREE.SpotLight;
      if (l.isSpotLight) this.bin.push(l, ...(l.map ? [l.map] : []));
    });
    root.addEventListener('removed', () => {
      for (const x of this.bin) x.dispose();
      this.bin.length = 0;
    });
  }

  /**
   * What the mirroring balls see: a look around in all directions from the
   * middle of the floor, taken once, as soon as somebody has drawn the room
   * (that's how we get to know the renderer). Call the function every frame.
   */
  look(): () => void {
    let by: { r: THREE.WebGLRenderer; scene: THREE.Scene } | null = null;
    let done = false;
    const { root } = this.ctx;
    root.traverse((o) => {
      if ((o as THREE.Mesh).isMesh && (o as THREE.Mesh).material === this.mirror) o.onBeforeRender = (r, scene) => void (by ??= { r, scene });
    });
    return () => {
      if (done || !by) return;
      done = true;
      const { r, scene } = by;
      const cube = new THREE.WebGLCubeRenderTarget(256, { type: THREE.HalfFloatType });
      const eye = new THREE.CubeCamera(0.5, 2600, cube);
      eye.position.set(2, 5, 16);
      // only the room: no figures, they'd stand in every ball for ever
      const stage = new THREE.Scene();
      stage.environment = scene.environment;
      stage.environmentIntensity = scene.environmentIntensity;
      stage.fog = scene.fog;
      stage.children.push(root);
      const [auto, clear] = [r.shadowMap.autoUpdate, r.autoClear];
      r.shadowMap.autoUpdate = false;
      r.autoClear = true;
      eye.update(r, stage);
      r.shadowMap.autoUpdate = auto;
      r.autoClear = clear;
      // (three would make this soft version by itself, but it never throws it out again)
      const soft = new THREE.PMREMGenerator(r);
      const seen = soft.fromCubemap(cube.texture);
      soft.dispose();
      cube.dispose();
      this.mirror.envMap = seen.texture;
      this.mirror.envMapIntensity = 1.25;
      this.mirror.needsUpdate = true;
      this.bin.push(seen);
      // (lost? Then have another look at the next picture)
      remember(r, seen, () => void (done = false));
    };
  }

  /** To be thrown out together with the room. */
  readonly bin: { dispose(): void }[] = [];

  /** What's left of a colour at a point under the furniture (null = all of it). */
  private left(roofs: Shade[], x: number, y: number, z: number): V3 | null {
    const k = this.shade(roofs, x, y, z);
    if (k >= 1) return null;
    // the last bit of light down there is cool, and a candle's is warm
    const out: V3 = [k * (0.2 + 0.8 * k), k * (0.4 + 0.6 * k), k];
    for (const l of this.lamps) {
      const d = ((x - l.p.x) ** 2 + (y - l.p.y) ** 2 + (z - l.p.z) ** 2) / (l.r * l.r);
      if (d > 4) continue;
      const w = Math.exp(-d * 2.2) * l.k;
      const c = l.c ?? CANDLE;
      for (let q = 0; q < 3; q++) out[q] += w * c[q];
    }
    return out;
  }

  /** The roofs that something reaches under. */
  private over(b: THREE.Box3): Shade[] {
    const near = (r: RoomRoof): boolean => {
      const R = Math.hypot(r.hx, r.hz) + 1;
      return b.min.y < r.y + 0.4 && b.min.x < r.x + R && b.max.x > r.x - R && b.min.z < r.z + R && b.max.z > r.z - R;
    };
    return this.info.roofs.filter(near).map((r) => ({ ...r, c: Math.cos(r.rot), s: Math.sin(r.rot) }));
  }

  private dim(g: THREE.BufferGeometry): void {
    const p = g.attributes.position as THREE.BufferAttribute;
    const c = g.attributes.color as THREE.BufferAttribute;
    g.computeBoundingBox();
    const roofs = this.over(g.boundingBox!);
    if (roofs.length) for (let i = 0; i < p.count; i++) {
      const k = this.left(roofs, p.getX(i), p.getY(i), p.getZ(i));
      if (k) c.setXYZ(i, c.getX(i) * k[0], c.getY(i) * k[1], c.getZ(i) * k[2]);
    }
  }

  private dimHeap(h: Heap): void {
    const { pos, col } = h;
    const roofs = this.over(new THREE.Box3().setFromArray(pos.subarray(0, h.nv * 3)));
    if (roofs.length) for (let i = 0; i < h.nv; i++) {
      const k = h.glows(i) ? null : this.left(roofs, pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      if (k) for (let q = 0; q < 3; q++) col[i * 4 + q] = Math.min(65535, col[i * 4 + q] * k[q]);
    }
  }
}

// ───────────────────────────── shapes ─────────────────────────────

/** A box whose edges are just one bevel, shaded as if they were round: 44 triangles instead of 600. */
export function block(w: number, h: number, d: number, r = 0.15): THREE.BufferGeometry {
  const [x, y, z] = [w / 2, h / 2, d / 2];
  const q = Math.min(r, x * 0.9, y * 0.9, z * 0.9);
  const pos: number[] = [];
  const nor: number[] = [];
  type P = [V3, V3];
  const put = (...ps: P[]) => {
    for (const [p, n] of ps) {
      pos.push(...p);
      nor.push(...n);
    }
  };
  /** A triangle that faces the way its corners do. */
  const tri = (a: P, b: P, c: P) => {
    const [ux, uy, uz] = [b[0][0] - a[0][0], b[0][1] - a[0][1], b[0][2] - a[0][2]];
    const [vx, vy, vz] = [c[0][0] - a[0][0], c[0][1] - a[0][1], c[0][2] - a[0][2]];
    const s = (uy * vz - uz * vy) * (a[1][0] + b[1][0] + c[1][0]) + (uz * vx - ux * vz) * (a[1][1] + b[1][1] + c[1][1]) + (ux * vy - uy * vx) * (a[1][2] + b[1][2] + c[1][2]);
    if (s > 0) put(a, b, c);
    else put(a, c, b);
  };
  const X = (i: number, j: number, k: number): P => [[i * x, j * (y - q), k * (z - q)], [i, 0, 0]];
  const Y = (i: number, j: number, k: number): P => [[i * (x - q), j * y, k * (z - q)], [0, j, 0]];
  const Z = (i: number, j: number, k: number): P => [[i * (x - q), j * (y - q), k * z], [0, 0, k]];
  const four = (a: P, b: P, c: P, e: P) => {
    tri(a, b, c);
    tri(a, c, e);
  };
  for (const i of [-1, 1]) {
    four(X(i, -1, -1), X(i, 1, -1), X(i, 1, 1), X(i, -1, 1));
    four(Y(-1, i, -1), Y(1, i, -1), Y(1, i, 1), Y(-1, i, 1));
    four(Z(-1, -1, i), Z(1, -1, i), Z(1, 1, i), Z(-1, 1, i));
    for (const j of [-1, 1]) {
      four(X(i, j, -1), X(i, j, 1), Y(i, j, 1), Y(i, j, -1));
      four(X(i, -1, j), X(i, 1, j), Z(i, 1, j), Z(i, -1, j));
      four(Y(-1, i, j), Y(1, i, j), Z(1, i, j), Z(-1, i, j));
      for (const k of [-1, 1]) tri(X(i, j, k), Y(i, j, k), Z(i, j, k));
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}

/**
 * Something stuffed: a ball that has been told to be a box. `p` is how well it
 * has listened (2 = it's still a ball, 8 = nearly a box).
 */
export function plump(w: number, h: number, d: number, p = 3.6, seg = 10): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(2, 2, 2, seg, seg, seg);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const nor = g.attributes.normal as THREE.BufferAttribute;
  const n = new THREE.Vector3();
  const slope = (c: number, half: number) => (Math.sign(c) * Math.abs(c) ** (p - 1)) / half;
  for (let i = 0; i < pos.count; i++) {
    // (tan: otherwise the points crowd in the middle of every side)
    const [x, y, z] = [pos.getX(i), pos.getY(i), pos.getZ(i)].map((c) => Math.tan((c * Math.PI) / 4));
    const k = (Math.abs(x) ** p + Math.abs(y) ** p + Math.abs(z) ** p) ** (-1 / p);
    pos.setXYZ(i, (x * k * w) / 2, (y * k * h) / 2, (z * k * d) / 2);
    n.set(slope(x * k, w), slope(y * k, h), slope(z * k, d)).normalize();
    nor.setXYZ(i, n.x, n.y, n.z);
  }
  return g;
}

/** A piece of cloth, paper, carpet …: a grid whose points go where `fn` says (u, v = 0–1). */
export function sheet(nu: number, nv: number, fn: (u: number, v: number) => V3): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setXYZ(i, ...fn(p.getX(i) + 0.5, p.getY(i) + 0.5));
  g.computeVertexNormals();
  return g;
}

/** A profile for the lathe with its corners rounded off. */
export const curvy = (pts: [number, number][], n = pts.length * 5): [number, number][] =>
  new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(n).map((p) => [Math.max(0, p.x), p.y]);

/** A soft, slightly wavy cloud of numbers, the same every time (−1 … 1). */
export const wave = (x: number, y: number, s = 0): number => Math.sin(x * 1.7 + s) * Math.cos(y * 1.3 - s * 0.7) * 0.6 + Math.sin(x * 3.1 - y * 2.3 + s * 1.9) * 0.4;

/** A random number that belongs to a whole number. */
export const lot = (n: number): number => {
  const v = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return v - Math.floor(v);
};

// ───────────────────────────── prints ─────────────────────────────

export type Draw = (c: CanvasRenderingContext2D, w: number, h: number) => void;

interface Page {
  canvas: HTMLCanvasElement;
  map: THREE.CanvasTexture;
  mat: THREE.MeshStandardMaterial;
  x: number;
  y: number;
  row: number;
}

/** Book covers, cards, drawings and signs: all of them on one or two big sheets. */
export class Prints {
  private pages: Page[] = [];
  private drawn = new Map<string, [Page, number, number, number, number]>();

  constructor(private size = 1024) {}

  private page(): Page {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = this.size;
    const map = new THREE.CanvasTexture(canvas);
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.62, side: THREE.DoubleSide });
    mat.name = 'print';
    const p: Page = { canvas, map, mat, x: 0, y: 0, row: 0 };
    this.pages.push(p);
    return p;
  }

  /** A plate of w × h units facing +z, `px` pixels per unit. The same `key` again = the same picture. */
  plate(w: number, h: number, draw: Draw, px = 40, key = '', seg = 1): { geo: THREE.BufferGeometry; mat: THREE.Material } {
    const S = this.size;
    let at = key ? this.drawn.get(key) : undefined;
    if (!at) {
      const W = Math.min(S - 4, Math.round(w * px));
      const H = Math.min(S - 4, Math.round(h * px));
      let page = this.pages.find((p) => (p.x + W + 4 <= S && p.y + Math.max(p.row, H + 4) <= S) || p.y + p.row + H + 4 <= S) ?? this.page();
      if (page.x + W + 4 > S || page.y + H + 4 > S) {
        page.x = 0;
        page.y += page.row;
        page.row = 0;
      }
      if (page.y + H + 4 > S) page = this.page();
      const [x, y] = [page.x + 2, page.y + 2];
      page.x += W + 4;
      page.row = Math.max(page.row, H + 4);
      const c = page.canvas.getContext('2d')!;
      c.save();
      c.beginPath();
      c.rect(x - 2, y - 2, W + 4, H + 4);
      c.clip();
      c.translate(x, y);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      draw(c, W, H);
      c.restore();
      at = [page, x, y, W, H];
      if (key) this.drawn.set(key, at);
    }
    const [page, x, y, W, H] = at;
    const geo = new THREE.PlaneGeometry(w, h, seg, seg);
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * W) / S, 1 - (y + (1 - uv.getY(i)) * H) / S);
    return { geo, mat: page.mat };
  }

  /** The last picture has been drawn. */
  done(): void {
    for (const p of this.pages) p.map.needsUpdate = true;
  }
}

export const font = (px: number, weight = 700): string => `${weight} ${px}px ${FONT_FUN}`;

/** Text in the middle of a box, as big as it can be. */
export function fit(c: CanvasRenderingContext2D, text: string, x: number, y: number, w: number, h: number, weight = 700): void {
  const lines = text.split('\n');
  let px = (h / lines.length) * 0.92;
  c.font = font(px, weight);
  const wide = Math.max(...lines.map((l) => c.measureText(l).width));
  if (wide > w) c.font = font((px *= w / wide), weight);
  lines.forEach((l, i) => c.fillText(l, x, y + (i - (lines.length - 1) / 2) * px * 1.06));
}

// ───────────────────────────── things that glow ─────────────────────────────

/**
 * Everything that is only light or air: the halos around lamps, candle flames, the
 * engine's puffs of steam. All of them are squares that turn towards the camera,
 * and all of them together are one draw call.
 */
export class Glows {
  private at: number[] = [];
  private col: number[] = [];
  private dim: number[] = [];
  private geo: THREE.InstancedBufferGeometry | null = null;
  readonly time = { value: 0 };

  private put(p: THREE.Vector3, w: number, h: number, kind: number, c: THREE.Color): number {
    this.at.push(p.x, p.y, p.z);
    this.dim.push(w, h, kind, lot(this.at.length));
    this.col.push(c.r, c.g, c.b);
    return this.at.length / 3 - 1;
  }

  /** A soft halo. `beat`: 0 = steady, 1 = flickers like a candle, 2 = blinks slowly like fairy lights. */
  add(p: THREE.Vector3, size: number, color: string, power = 1, beat = 0): number {
    return this.put(p, size, size, beat, new THREE.Color(color).multiplyScalar(power));
  }

  /** A candle's flame, `h` high. */
  flame(p: THREE.Vector3, h: number, power = 1): number {
    return this.put(p, h * 0.62, h, 3, new THREE.Color(power, power, power));
  }

  /** A puff of cotton wool steam, not blown yet (see `move`). It grows from `size` by `more`. */
  puff(size: number, more: number): number {
    return this.put(new THREE.Vector3(), size, more, 4, new THREE.Color(1, 0, 0));
  }

  /** Move one of them. `age` is for puffs: 0 = just blown, 1 = gone. */
  move(i: number, p: THREE.Vector3, age?: number): void {
    if (!this.geo) return;
    const a = this.geo.attributes.aAt as THREE.InstancedBufferAttribute;
    a.setXYZ(i, p.x, p.y, p.z);
    a.needsUpdate = true;
    if (age === undefined) return;
    const c = this.geo.attributes.aCol as THREE.InstancedBufferAttribute;
    c.setX(i, age);
    c.needsUpdate = true;
  }

  build(): THREE.Mesh {
    const q = new THREE.PlaneGeometry(1, 1);
    const g = (this.geo = new THREE.InstancedBufferGeometry());
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('aAt', new THREE.InstancedBufferAttribute(new Float32Array(this.at), 3));
    g.setAttribute('aDim', new THREE.InstancedBufferAttribute(new Float32Array(this.dim), 4));
    g.setAttribute('aCol', new THREE.InstancedBufferAttribute(new Float32Array(this.col), 3));
    g.instanceCount = this.at.length / 3;
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      // light is added (alpha 0), steam covers what's behind it
      blending: THREE.CustomBlending,
      blendSrc: THREE.OneFactor,
      blendDst: THREE.OneMinusSrcAlphaFactor,
      uniforms: { uTime: this.time },
      vertexShader: /* glsl */ `
        attribute vec3 aAt; attribute vec4 aDim; attribute vec3 aCol;
        uniform float uTime; varying vec2 vQ; varying vec3 vC; varying vec2 vS;
        void main() {
          vQ = position.xy * 2.0; vC = aCol; vS = aDim.wz;
          if (aDim.z > 2.5 && aDim.z < 3.5) {
            // a flame stands upright and only turns around
            vec3 to = cameraPosition - aAt; vec2 f = normalize(to.xz + 1e-4);
            float y = position.y + 0.5;
            float sway = sin(uTime * 3.1 + aDim.w * 50.0) * 0.05 + sin(uTime * 7.7 + aDim.w * 90.0) * 0.025;
            vec3 w = aAt + vec3(f.y, 0.0, -f.x) * (position.x * aDim.x + sway * y * y * aDim.y) + vec3(0.0, y * aDim.y, 0.0);
            gl_Position = projectionMatrix * viewMatrix * vec4(w, 1.0);
            return;
          }
          vec4 mv = viewMatrix * vec4(aAt, 1.0);
          if (aDim.z > 3.5) {
            float k = aCol.x;
            vC.x = step(k, 0.999) * smoothstep(0.0, 0.08, k) * (1.0 - k) * (1.0 - k);
            vS.x = aAt.x * 0.37 + aAt.z * 0.71;
            mv.xy += position.xy * (aDim.x + k * aDim.y);
          } else {
            vC *= aDim.z > 1.5 ? 0.62 + 0.38 * sin(uTime * 1.7 + aDim.w * 40.0) : 1.0 - 0.22 * aDim.z * (0.5 + 0.5 * sin(uTime * 9.0 + aDim.w * 30.0) * sin(uTime * 5.3 + aDim.w * 70.0));
            // a halo comes a little closer than its lamp, so the lamp doesn't cut it in half – and it's gone before it fills the picture
            float far = -mv.z;
            mv.xyz *= 1.0 - min(0.5, aDim.x * 0.3 / max(far, 0.1));
            vC *= smoothstep(0.35, 1.3, far / aDim.x);
            mv.xy += position.xy * aDim.xy;
          }
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uTime; varying vec2 vQ; varying vec3 vC; varying vec2 vS;
        ${MAT_NOISE}
        void main() {
          float r = length(vQ);
          if (vS.y > 3.5) {
            float a = (1.0 - smoothstep(0.25, 1.0, r + (mNoise(vQ * 2.2 + vS.x * 9.0) - 0.5) * 0.7)) * vC.x * 0.5; if (a < 0.004) discard;
            // lit from above, a little warm from below
            gl_FragColor = vec4(mix(vec3(0.42, 0.34, 0.31), vec3(0.72, 0.71, 0.76), vQ.y * 0.5 + 0.5) * a, a);
          } else if (vS.y > 2.5) {
            float y = vQ.y * 0.5 + 0.5;
            // a drop: round at the bottom, pointed at the top
            float w = 0.5 * sqrt(max(0.0, sin(min(1.0, y * 1.02) * 3.1416))) * mix(1.15, 0.32, y);
            float d = abs(vQ.x) / max(w, 0.001);
            float body = (1.0 - smoothstep(0.45, 1.0, d)) * (1.0 - smoothstep(0.86, 1.0, y));
            float core = (1.0 - smoothstep(0.1, 0.85, d)) * smoothstep(0.02, 0.35, y);
            vec3 c = mix(vec3(1.0, 0.32, 0.05), vec3(1.0, 0.86, 0.5), core);
            c = mix(c, vec3(0.16, 0.3, 1.0), (1.0 - smoothstep(0.0, 0.2, y)) * 0.8);
            gl_FragColor = vec4(c * vC * body * (0.7 + core * 2.6) * (0.9 + 0.1 * sin(uTime * 11.0 + vS.x * 60.0)), 0.0);
          } else {
            if (r > 1.0) discard;
            float k = max(0.0, 1.0 - r);
            gl_FragColor = vec4(vC * (k * k * 0.55 + pow(k, 7.0) * 1.6), 0.0);
          }
        }`,
    });
    const mesh = new THREE.Mesh(g, m);
    mesh.name = 'glows';
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    mesh.userData.noShadow = true;
    mesh.visible = g.instanceCount > 0;
    return mesh;
  }
}
