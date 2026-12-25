import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, star, taper, turned } from '../../figures/shapes.ts';
import { Rng } from '../kit.ts';
import { crabBody } from '../worlds/hav-life.ts';
import { castleShape } from '../worlds/hav-marks.ts';
import { Bag, parasol } from '../worlds/hav-props.ts';
import { stuff } from '../worlds/hav-sea.ts';
import { Build, box, type Mats } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What stands (and runs, and flies) on the court at the beach: castles that
//  melt when they get wet, a bucket that makes new ones, parasols that throw
//  water balloons back, a crab called Klaus – and a gull with a bad conscience
//  and a very big balloon.
// ─────────────────────────────────────────────────────────────────────────────

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ───────────────────────────── a castle that can melt ─────────────────────────────

const HIGH = 3.4;

export class SandCastle {
  readonly root = new THREE.Group();
  /** How much of it is gone (0–1), and how much will be in a moment. */
  melt = 0;
  private goal = 0;
  private mesh: THREE.Mesh;
  private pos0: Float32Array;
  private col0: Float32Array;
  private flag: THREE.Group;
  private jolt = 0;
  private t = 0;

  constructor(mats: Mats, sun: THREE.Vector3, readonly size = 0.8) {
    const g = castleShape().clone();
    this.pos0 = (g.attributes.position.array as Float32Array).slice();
    this.col0 = (g.attributes.color.array as Float32Array).slice();
    this.mesh = new THREE.Mesh(g, mats.get('sand', 0.8, { bump: 0.2, tint: 0.5 }));
    this.root.add(this.mesh);
    // a paper flag on the tallest tower
    this.flag = new THREE.Group();
    const bag = Bag.spare(mats, sun, new Rng(3));
    bag.pole(bag.m.varnish, 0.035, '#f4e6cf', [0, 0, 0], [0, 1.25, 0], 7);
    const cloth = new THREE.PlaneGeometry(0.8, 0.52, 8, 4).translate(0.42, 0.98, 0);
    const p = cloth.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 6) * 0.05);
    cloth.computeVertexNormals();
    bag.b.add(bag.m.paper, cloth, (x, y, _z, o) => void o.set((x > 0.24 && x < 0.38) || Math.abs(y - 0.98) < 0.06 ? '#fff6ea' : '#d4182c'));
    bag.b.into(this.flag);
    this.root.add(this.flag);
    this.root.scale.setScalar(size);
    this.shape(0);
  }

  get gone(): boolean {
    return this.goal >= 1;
  }

  /** A splash: so much of it washes away. */
  wash(k: number): void {
    this.goal = Math.min(1, this.goal + k);
    this.jolt = 1;
  }
  /** As new. */
  reset(): void {
    this.goal = this.melt = 0;
    this.shape(0);
  }

  update(dt: number): void {
    this.t += dt;
    this.jolt = Math.max(0, this.jolt - dt * 2.4);
    this.root.rotation.z = Math.sin(this.jolt * 11) * 0.02 * this.jolt;
    this.flag.rotation.y = Math.sin(this.t * 1.7) * 0.25;
    if (Math.abs(this.goal - this.melt) < 0.002) return;
    this.melt += (this.goal - this.melt) * damp(4.5, dt);
    if (Math.abs(this.goal - this.melt) < 0.002) this.melt = this.goal;
    this.shape(this.melt);
  }

  /** Sag: the towers first, then the walls, until only a heap is left. */
  private shape(m: number): void {
    const g = this.mesh.geometry;
    const pos = g.attributes.position as THREE.BufferAttribute;
    const col = g.attributes.color as THREE.BufferAttribute;
    const [a, c, p0, c0] = [pos.array as Float32Array, col.array as Float32Array, this.pos0, this.col0];
    for (let i = 0; i < a.length; i += 3) {
      const [x, y, z] = [p0[i], p0[i + 1], p0[i + 2]];
      const n = 0.5 + 0.5 * Math.sin(x * 2.3 + z * 1.7) * Math.cos(z * 2.9 - x * 1.1);
      const up = Math.max(0, y) / HIGH;
      // the higher, the sooner – and some corners sooner than others
      const k = smooth(m * 1.75 - (1 - up) * 0.55 - n * 0.2, 0, 0.95);
      const low = 0.42 * Math.exp(-(x * x + z * z) * 0.16) * (0.7 + n * 0.6);
      const out = 1 + k * 0.34 * (0.4 + n * 0.8) * Math.min(1, up * 3);
      a[i] = x * out;
      a[i + 1] = y <= 0 ? y : mix(y, Math.min(y, low + y * 0.06), k);
      a[i + 2] = z * out;
      const wet = 1 - 0.42 * Math.min(1, m * 1.6 + k * 0.5);
      c[i] = c0[i] * wet;
      c[i + 1] = c0[i + 1] * wet * (1 - 0.04 * k);
      c[i + 2] = c0[i + 2] * wet * (1 - 0.07 * k);
    }
    pos.needsUpdate = col.needsUpdate = true;
    if (m > 0) g.computeVertexNormals();
    // the flag comes down with its tower
    this.flag.position.set(m * 0.7, mix(3.28, 0.35, smooth(m, 0.05, 0.55)), -0.1 + m * 0.9);
    this.flag.rotation.z = -m * 1.25;
  }
}

/** A toy bucket upside down: about 3 units high, its opening on the ground. */
export function bucket(mats: Mats, color = '#ff4b3e'): THREE.Group {
  const m = stuff(mats);
  const b = new Build();
  b.add(m.gloss, turned([[2.02, 0.05], [2.14, 0], [2.2, 0.08], [2.16, 0.2], [2.04, 0.24], [1.62, 3.02], [1.5, 3.14], [0, 3.16]], 44), color);
  b.add(m.gloss, turned([[2.0, 0.06], [1.56, 2.96], [0, 2.98]], 32).scale(1, 1, -1), '#8f1f1c');
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.2;
    b.add(m.gloss, plate((s) => star(s, 0.42, 0.46), 0.1, 0.03), '#ffc629', [Math.sin(a) * 1.86, 1.5, Math.cos(a) * 1.86], [-0.14, a, 0]);
  }
  b.add(m.varnish, taper([[-2.16, 0.3, 0], [-2.5, 0.2, 1.2], [-1.6, 0.12, 2.3], [0, 0.1, 2.75], [1.6, 0.12, 2.3], [2.5, 0.2, 1.2], [2.16, 0.3, 0]], [0.09, 0.09], 9, 40), '#fff3dc');
  const g = new THREE.Group();
  b.into(g);
  return g;
}

// ───────────────────────────── a parasol as a shield ─────────────────────────────

export class Shield {
  readonly root = new THREE.Group();
  /** The way it faces, along the ground. */
  readonly face = V();
  private tilt = new THREE.Group();
  private jolt = 0;

  constructor(mats: Mats, sun: THREE.Vector3, colors: [string, string], x: number, y: number, z: number, rot: number) {
    const bag = Bag.spare(mats, sun, new Rng(5));
    parasol(bag, colors, 2.55, 3.6);
    bag.b.into(this.tilt);
    // it lies on its edge: the top points at the opponents, the pole at those who hide
    this.tilt.children.forEach((c) => c.position.set(0, -3.2, 0));
    this.tilt.rotation.x = 1.2;
    this.tilt.position.y = 2.02;
    this.root.add(this.tilt);
    this.root.position.set(x, y, z);
    this.root.rotation.y = rot;
    this.face.set(Math.sin(rot), 0, Math.cos(rot));
  }

  hit(k = 1): void {
    this.jolt = k;
  }

  update(dt: number, t: number): void {
    this.jolt = Math.max(0, this.jolt - dt * 1.7);
    const j = Math.sin(this.jolt * 15) * this.jolt;
    this.tilt.scale.set(1 + j * 0.06, 1 - j * 0.26, 1 + j * 0.06);
    this.tilt.rotation.x = 1.2 + j * 0.06 + Math.sin(t * 1.3 + this.root.position.x) * 0.012;
    this.tilt.rotation.z = Math.sin(t * 0.9 + this.root.position.x) * 0.015;
  }
}

/** The edge of the court: a rope with floats, like between the lanes of a swimming pool. */
export function lane(mats: Mats, hx: number, hz: number, floor: (x: number, z: number) => number): THREE.Group {
  const m = stuff(mats);
  const g = new THREE.Group();
  const pts: THREE.Vector3[] = [];
  const side = (ax: number, az: number, bx: number, bz: number) => {
    const n = Math.round(Math.hypot(bx - ax, bz - az) / 0.92);
    for (let i = 0; i < n; i++) {
      const t = i / n;
      // it was thrown there by hand
      const [x, z] = [mix(ax, bx, t), mix(az, bz, t)];
      const w = Math.sin(t * 9 + ax) * 0.12 * Math.sin(t * Math.PI);
      const [px, pz] = [x + (bz - az === 0 ? 0 : w), z + (bz - az === 0 ? w : 0)];
      pts.push(V(px, floor(px, pz) + 0.13, pz));
    }
  };
  side(-hx, -hz, hx, -hz);
  side(hx, -hz, hx, hz);
  side(hx, hz, -hx, hz);
  side(-hx, hz, -hx, -hz);
  const line = new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.4);
  const b = new Build();
  b.add(m.cloth, new THREE.TubeGeometry(line, pts.length * 3, 0.05, 6, true), '#fff1d2');
  b.into(g);
  const float = turned([[0.05, -0.3], [0.17, -0.27], [0.21, -0.15], [0.21, 0.15], [0.17, 0.27], [0.05, 0.3]], 12);
  float.setAttribute('color', new THREE.BufferAttribute(new Float32Array(float.attributes.position.count * 3).fill(1), 3));
  float.deleteAttribute('uv');
  const im = new THREE.InstancedMesh(float, m.gloss, pts.length);
  const q = new THREE.Quaternion();
  const up = V(0, 1, 0);
  const one = V(1, 1, 1);
  const c = new THREE.Color();
  pts.forEach((p, i) => {
    const d = pts[(i + 1) % pts.length].clone().sub(pts[(i - 1 + pts.length) % pts.length]).normalize();
    im.setMatrixAt(i, new THREE.Matrix4().compose(p, q.setFromUnitVectors(up, d), one));
    im.setColorAt(i, c.set(i % 4 < 2 ? '#e8283c' : '#fff6ea'));
  });
  im.computeBoundingSphere();
  g.add(im);
  return g;
}

// ───────────────────────────── a water balloon ─────────────────────────────

let skin: THREE.BufferGeometry | null = null;

/** About 0.62 in radius, with its knot up. `spots` = the big one that belongs to nobody. */
export function balloon(mats: Mats, color: string, spots = false): THREE.Group {
  skin ??= turned([[0, -0.6], [0.2, -0.575], [0.4, -0.49], [0.55, -0.34], [0.62, -0.13], [0.61, 0.07], [0.52, 0.29], [0.36, 0.47], [0.18, 0.6], [0.075, 0.68], [0.05, 0.72], [0.0, 0.73]], 30);
  const [base, light, deep] = [new THREE.Color(color), new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.55), new THREE.Color(color).multiplyScalar(0.62)];
  const white = new THREE.Color('#fff8f0');
  const b = new Build();
  // the light gathers at the bottom, like in a glass of squash
  b.add(mats.get('jelly'), skin.clone(), (x, y, z, o) => {
    o.copy(base).lerp(light, smooth(-y, 0.12, 0.6) * 0.75).lerp(deep, smooth(y, 0.05, 0.6) * 0.6);
    if (!spots) return;
    const a = Math.atan2(z, x);
    const row = Math.round(y / 0.34);
    const u = ((a / (Math.PI * 2)) * 6 + (row & 1) * 0.5 + 12) % 1;
    if (Math.hypot((u - 0.5) * Math.PI * 2 * Math.hypot(x, z) / 6, y - row * 0.34) < 0.115) o.copy(white);
  });
  b.add(mats.get('jelly'), ring(0.075, 0.04, 14, 7), deep, [0, 0.735, 0], [Math.PI / 2, 0, 0]);
  b.add(mats.get('jelly'), turned([[0.03, 0.74], [0.075, 0.8], [0.12, 0.88], [0.1, 0.9]], 12), base);
  const g = new THREE.Group();
  b.into(g);
  return g;
}

/** Flippers for whoever finds them in a present (one for each foot, toes along +z). */
export function flipper(mats: Mats): THREE.Group {
  const b = new Build();
  const g = new THREE.Group();
  const m = mats.get('gloss');
  b.add(m, box(0.42, 0.09, 0.62, 0.04), (_x, _y, z, o) => void o.set('#1fd08a').multiplyScalar(z > 0.3 ? 1.1 : 0.85), [0, 0.02, 0.42]);
  for (const s of [-1, 0, 1]) b.add(m, box(0.045, 0.12, 0.62, 0.02), '#0c7f56', [s * 0.17, 0.035, 0.43]);
  b.add(m, ball(0.2, 14, 9), '#12a56c', [0, 0.06, 0.04], [0, 0, 0], [1, 0.6, 1.2]);
  b.into(g);
  g.visible = false;
  return g;
}

// ───────────────────────────── Klaus ─────────────────────────────

/** A crab with a party hat. He goes sideways, waves, and shakes hands with everybody. */
export class Klaus {
  readonly root: THREE.Group;
  readonly pos = V();
  /** 1 = he has just pinched somebody and is running for it. */
  scared = 0;
  private claws: THREE.Group[];
  private legs: THREE.Group[];
  private to = V();
  private wait = 1;
  private step = 0;
  private snap = 0;
  private t = 0;

  constructor(mats: Mats, readonly size = 1.75) {
    const { root, claws, legs } = crabBody(mats, '#f0442c');
    this.root = root;
    this.claws = claws;
    this.legs = legs;
    const b = new Build();
    const stripe = new THREE.Color('#ffd23f');
    b.add(mats.get('matte'), cone(0.13, 0.32, 18), (_x, y, _z, o) => void o.set('#3fb6e0').lerp(stripe, Math.sin(y * 44) > 0 ? 1 : 0), [0, 0.68, -0.06], [-0.12, 0, 0.1]);
    b.add(mats.get('matte'), ball(0.045, 9, 7), '#ffffff', [-0.016, 0.85, -0.08]);
    b.into(root);
    root.scale.setScalar(size);
  }

  place(x: number, z: number): void {
    this.pos.set(x, 0, z);
    this.to.copy(this.pos);
  }
  /** Snap! And away. */
  pinch(x: number, z: number): void {
    this.snap = 1;
    this.scared = 1;
    this.to.set(x, 0, z);
    this.wait = 0;
  }

  /** `next` = where he'd like to go now. */
  update(dt: number, floor: (x: number, z: number) => number, next: () => [number, number]): void {
    this.t += dt;
    this.snap = Math.max(0, this.snap - dt * 2.2);
    this.scared = Math.max(0, this.scared - dt * 0.55);
    const dx = this.to.x - this.pos.x;
    const dz = this.to.z - this.pos.z;
    const d = Math.hypot(dx, dz);
    const run = d > 0.15 && this.wait <= 0;
    if (run) {
      const v = Math.min(d / dt, (3.6 + this.scared * 6) * (0.8 + 0.2 * Math.sin(this.t * 3)));
      this.pos.x += (dx / d) * v * dt;
      this.pos.z += (dz / d) * v * dt;
      this.step += dt * (18 + v * 4);
      // there! A little rest, and a wave to everybody
      if (d - v * dt < 0.15) this.wait = this.scared > 0.3 ? 0.3 : 0.7 + Math.random() * 2.2;
      let face = Math.atan2(-dz, dx);
      if (Math.cos(face) < 0) face += Math.PI;
      this.root.rotation.y += Math.atan2(Math.sin(face - this.root.rotation.y), Math.cos(face - this.root.rotation.y)) * damp(12, dt);
    } else {
      this.wait -= dt;
      if (this.wait <= 0) {
        const [x, z] = next();
        this.to.set(x, 0, z);
        this.wait = 0;
      }
    }
    this.pos.y = floor(this.pos.x, this.pos.z);
    this.root.position.set(this.pos.x, this.pos.y + (run ? 0.05 + Math.abs(Math.sin(this.step)) * 0.08 : 0.02), this.pos.z);
    this.root.rotation.z = run ? Math.sin(this.step) * 0.06 : 0;
    this.claws.forEach((c, j) => {
      const wave = Math.max(0, Math.sin(this.t * 6 + j * 2.6));
      c.rotation.x = this.snap > 0 ? -1.2 - Math.sin(this.snap * 22) * 0.4 : run ? -0.9 + Math.sin(this.step * 0.5 + j) * 0.15 : -0.35 - wave * 0.6;
    });
    this.legs.forEach((l, j) => {
      const s = run ? Math.sin(this.step + j * Math.PI) : 0;
      l.position.set(s * 0.09, Math.max(0, Math.cos(this.step + j * Math.PI)) * (run ? 0.07 : 0), 0);
    });
  }
}

// ───────────────────────────── the gull ─────────────────────────────

/** A masked gull that carries something big. Looks towards +z; about 7 units from wing tip to wing tip. */
export class Robber {
  readonly root = new THREE.Group();
  /** Hang things here: right under its feet. */
  readonly feet = new THREE.Group();
  /** 1 = flapping for its life, 0 = gliding. */
  effort = 1;
  private wings: [THREE.Group, THREE.Group, number][] = [];
  private head = new THREE.Group();
  private beak = new THREE.Group();
  private t = 0;
  private laugh = 0;

  constructor(mats: Mats) {
    const { matte, gloss, cloth } = stuff(mats);
    const white = new THREE.Color('#fffaf2');
    const grey = new THREE.Color('#98a3bd');
    const tip = new THREE.Color('#2a2433');
    const b = new Build();
    b.add(matte, taper([[0, 0.05, -1.5], [0, 0, -0.9], [0, -0.05, 0], [0, 0.08, 0.8], [0, 0.35, 1.25]], [0.12, 0.42, 0.62, 0.52, 0.34], 20, 26), (_x, y, _z, o) => void o.copy(white).lerp(grey, smooth(y, 0.18, 0.42)));
    // the tail is a fan
    for (let i = -2; i <= 2; i++) b.add(matte, box(0.3, 0.05, 1.0, 0.02), i % 2 ? '#e9e6ee' : '#fffaf2', [i * 0.16, 0.06 + Math.abs(i) * 0.01, -1.85], [0.06, -i * 0.16, 0]);
    // its feet hold on tight
    for (const s of [-1, 1]) {
      b.add(gloss, cyl(0.05, 0.05, 0.5, 8), '#ff9a2a', [s * 0.2, -0.75, 0.05], [0, 0, s * 0.12]);
      for (const k of [-0.5, 0, 0.5]) b.add(gloss, taper([[s * 0.17, -0.98, 0.05], [s * 0.17 + k * 0.16, -1.03, 0.25], [s * 0.15 + k * 0.1, -1.16, 0.3]], [0.05, 0.045, 0.02], 6, 6), '#ff9a2a');
    }
    b.into(this.root);
    // the head: a black mask, white eyes, a beak that laughs
    const h = new Build();
    h.add(matte, ball(0.5, 26, 20), white, [0, 0.12, 0.1], [0, 0, 0], [0.92, 0.95, 1.05]);
    h.add(cloth, ring(0.43, 0.13, 28, 10), '#17131f', [0, 0.2, 0.12], [Math.PI / 2 + 0.05, 0, 0], [1.02, 1.12, 0.95]);
    for (const s of [-1, 1]) {
      h.add(gloss, ball(0.15, 16, 12), '#fffdf5', [s * 0.24, 0.24, 0.5], [0, s * 0.45, 0], [0.9, 1.05, 0.55]);
      h.add(gloss, ball(0.07, 12, 9), '#17131f', [s * 0.235, 0.22, 0.585]);
      h.add(cloth, taper([[s * 0.06, 0.32, 0.6], [s * 0.24, 0.41, 0.58], [s * 0.42, 0.42, 0.42]], [0.03, 0.055, 0.025], 7, 8), '#17131f');
      // the ends of the knot fly behind it
      h.add(cloth, taper([[s * 0.05, 0.2, -0.45], [s * 0.2, 0.26, -0.8], [s * 0.34, 0.16, -1.15]], [0.07, 0.08, 0.02], 7, 10), '#17131f', [0, 0, 0], [0, 0, 0], [1, 1, 1]);
    }
    h.add(gloss, taper([[0, 0.06, 0.5], [0, 0.08, 0.95], [0, -0.03, 1.22]], [0.17, 0.12, 0.03], 12, 12), (_x, _y, z, o) => void o.set(z > 0.98 ? '#e2402c' : '#ffb21f'));
    h.into(this.head);
    const j = new Build();
    j.add(gloss, taper([[0, 0, 0], [0, 0, 0.42], [0, 0.02, 0.58]], [0.12, 0.08, 0.02], 10, 8), '#ff9d14');
    j.into(this.beak);
    this.beak.position.set(0, -0.06, 0.5);
    this.head.add(this.beak);
    this.head.position.set(0, 0.42, 1.38);
    this.root.add(this.head);
    // wings in two pieces, so they can bend
    for (const s of [-1, 1]) {
      const inner = new THREE.Group();
      const outer = new THREE.Group();
      const paint = (x: number, _y: number, z: number, o: THREE.Color) => void o.copy(grey).lerp(white, smooth(-z, 0.18, 0.42)).lerp(white, smooth(0.25 - Math.abs(x), 0, 0.2) * 0.6);
      const a = new Build();
      a.add(matte, taper([[0, 0, 0], [s * 0.9, 0, 0.12], [s * 1.75, 0, 0]], [0.62, 0.6, 0.5], 16, 14), paint, [0, 0, 0], [0, 0, 0], [1, 0.2, 1]);
      a.into(inner);
      const c = new Build();
      c.add(matte, taper([[0, 0, 0], [s * 0.9, 0, -0.18], [s * 1.95, 0, -0.75]], [0.5, 0.36, 0.05], 14, 14), (x, _y, z, o) => void o.copy(grey).lerp(white, smooth(-z - Math.abs(x) * 0.35, 0.05, 0.28)).lerp(tip, smooth(Math.abs(x), 1.05, 1.25)), [0, 0, 0], [0, 0, 0], [1, 0.18, 1]);
      c.into(outer);
      inner.position.set(s * 0.42, 0.2, 0.25);
      outer.position.set(s * 1.72, 0, 0);
      inner.add(outer);
      this.root.add(inner);
      this.wings.push([inner, outer, s]);
    }
    this.feet.position.set(0, -1.12, 0.12);
    this.root.add(this.feet);
  }

  /** Ha ha ha ha! */
  cackle(): void {
    this.laugh = 1.6;
  }

  update(dt: number): void {
    this.t += dt * (7 + this.effort * 9);
    this.laugh = Math.max(0, this.laugh - dt);
    const big = 0.25 + this.effort * 0.42;
    for (const [a, b, s] of this.wings) {
      a.rotation.z = s * (Math.sin(this.t) * big + 0.12);
      b.rotation.z = s * (Math.sin(this.t - 1) * big * 1.25 - 0.08);
      a.rotation.y = s * Math.cos(this.t) * 0.08;
    }
    const ha = this.laugh > 0 ? Math.abs(Math.sin(this.laugh * 17)) : 0;
    this.beak.rotation.x = 0.12 + ha * 0.65;
    this.head.rotation.x = 0.35 - ha * 0.5;
  }
}
