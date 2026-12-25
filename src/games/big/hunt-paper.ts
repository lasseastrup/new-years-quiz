import * as THREE from 'three';
import type { Mats } from '../worlds/kit.ts';
import { HEAP_BITS, HEAP_KINDS, PaperHeaps } from '../worlds/stue-land-paper.ts';
import type { Diggings, DigSpot } from './hunt-dirt.ts';
import type { HuntField } from './hunt-field.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT in the living room: nobody digs holes in a wooden floor. The
//  treasures lie in the heaps of party paper that are left over from all the
//  table bombs. There are many more heaps than treasures, and only the
//  detector knows which ones are worth tearing apart. A heap that has been
//  torn apart is flat for a while; then somebody lets off another one.
//
//  One can run right through them, and that is meant to be fun: they rustle,
//  they get trodden flat and puff up again, and scraps fly.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);

/** Seconds a heap stays flat after its treasure is gone. */
const FLAT = 9;
/** How big they are (the shape itself is five units wide). */
const SIZE = 1.12;

export interface PaperEvents {
  /** Somebody runs through one. */
  rustled(at: THREE.Vector3, bits: string[], speed: number): void;
  /** A new one lands. */
  dropped(at: THREE.Vector3): void;
}

/** One heap: how full it is, and how it wobbles. */
interface Heap {
  at: THREE.Vector3;
  spot: { x: number; z: number };
  rot: number;
  size: number;
  kind: number;
  full: number;
  want: number;
  /** Seconds until a new one lies here (0 = it's here). */
  wait: number;
  wob: number;
  wobV: number;
  /** Somebody stands in it. */
  feet: number;
  in: PaperSpot | null;
}

/** A heap with something in it. */
class PaperSpot implements DigSpot {
  readonly at = new THREE.Vector3();
  work = 0;
  busy = false;
  heap: Heap | null = null;
  readonly cross: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;

  constructor(geo: THREE.BufferGeometry, mat: THREE.MeshStandardMaterial) {
    this.cross = new THREE.Mesh(geo, mat);
    this.cross.userData.noShadow = true;
    this.cross.visible = false;
    this.cross.name = 'ribbon';
  }

  /** It stands on the floor, hidden in the paper, and wobbles up a little. */
  low(work: number): number {
    return 0.3 * (1 - smoothstep(work, 0.3, 1));
  }

  leave(after = FLAT): void {
    this.busy = false;
    this.cross.visible = false;
    const h = this.heap;
    if (!h) return;
    h.in = null;
    h.wait = after + Math.random() * 2;
    h.want = 0.1;
    this.heap = null;
    this.work = 0;
  }
}

export class PaperDigs implements Diggings {
  readonly root = new THREE.Group();
  readonly sites: PaperSpot[] = [];
  private readonly heaps: Heap[] = [];
  private readonly look: PaperHeaps;

  constructor(
    readonly field: HuntField,
    mats: Mats,
    places: readonly { x: number; z: number }[],
    private readonly ev: PaperEvents,
  ) {
    // from now on treasures can only be where a heap is
    field.spots.splice(0, field.spots.length, ...places);
    this.look = new PaperHeaps(mats, places.length);
    places.forEach((p, i) => {
      this.heaps.push({
        at: new THREE.Vector3(p.x, field.ground(p.x, p.z), p.z),
        spot: p,
        rot: i * 2.4,
        size: SIZE * (0.94 + ((i * 7) % 5) * 0.035),
        kind: i % HEAP_KINDS,
        full: 1,
        want: 1,
        wait: 0,
        wob: 0,
        wobV: 0,
        feet: 0,
        in: null,
      });
    });
    this.root.add(this.look.root);
    const geo = ribbon();
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.3, vertexColors: true, emissive: '#5a0610', emissiveIntensity: 0.8, transparent: true, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) {
      const s = new PaperSpot(geo, i ? mat.clone() : mat);
      this.sites.push(s);
      this.root.add(s.cross);
    }
    this.heaps.forEach((h, i) => this.lay(h, i));
  }

  take(x: number, z: number): DigSpot {
    const s = this.sites.find((q) => !q.busy) ?? this.sites[0];
    if (s.busy) s.leave();
    const far = (q: Heap) => Math.hypot(q.at.x - x, q.at.z - z) + (q.full < 0.9 ? 40 : 0);
    const h = this.heaps.filter((q) => !q.in).reduce((a, b) => (far(a) <= far(b) ? a : b));
    s.at.copy(h.at);
    s.work = 0;
    s.busy = true;
    s.heap = h;
    h.in = s;
    h.wait = 0;
    s.cross.position.copy(h.at);
    s.cross.rotation.y = h.rot;
    return s;
  }

  update(dt: number): void {
    this.heaps.forEach((h, i) => {
      if (h.in) h.want = 1 - 0.86 * smoothstep(h.in.work, 0, 0.95);
      else if (h.wait > 0) {
        h.wait -= dt;
        if (h.wait <= 0) {
          h.want = 1;
          h.wobV += 7;
          this.ev.dropped(h.at);
        }
      }
      // trodden flat as long as somebody stands in it
      h.feet = Math.max(0, h.feet - dt);
      const want = h.feet > 0 ? Math.min(h.want, 0.62) : h.want;
      this.offer(h);
      const still = Math.abs(h.full - want) < 1e-3 && Math.abs(h.wob) < 1e-3 && Math.abs(h.wobV) < 0.01;
      if (still) return;
      h.full += (want - h.full) * damp(want > h.full ? 6 : 15, dt);
      const t = Math.min(dt, 0.03);
      h.wobV += (-h.wob * 170 - h.wobV * 9) * t;
      h.wob += h.wobV * t;
      this.lay(h, i);
    });
  }

  /** Nothing new is hidden in a heap that's flat: seeing it puff up would give it away. */
  private offer(h: Heap): void {
    const { spots } = this.field;
    const k = spots.indexOf(h.spot);
    const free = !h.in && h.wait <= 0 && h.full > 0.9;
    if (free && k < 0) spots.push(h.spot);
    else if (!free && k >= 0 && spots.length > 6) spots.splice(k, 1);
  }

  private lay(h: Heap, i: number): void {
    const s = h.size * (1 - h.wob * 0.12);
    const k = clamp(h.full * (1 + h.wob * 0.3), 0.02, 1.15);
    this.look.set(i, h.at.x, h.at.y, h.at.z, h.rot + h.wob * 0.12, s, k, h.kind);
    if (h.in) h.in.cross.scale.set(s, s * lerp(0.25, 1, clamp(k, 0, 1.15)), s);
  }

  /** The colours of the paper in a heap. */
  bits(s: DigSpot): string[] {
    return HEAP_BITS[(s as PaperSpot).heap?.kind ?? 0];
  }

  /** Somebody's feet at a point: does anything rustle? */
  tread(p: THREE.Vector3, speed: number, dt: number): void {
    for (const h of this.heaps) {
      if (h.wait > 0 || p.y > h.at.y + 1.6 || Math.hypot(p.x - h.at.x, p.z - h.at.z) > 2.3) continue;
      if (h.feet <= 0) h.wobV -= 4;
      h.feet = 0.25;
      if (Math.random() < dt * speed * 0.8) this.ev.rustled(h.at, HEAP_BITS[h.kind], speed);
      return;
    }
  }

  /** A stroke: the heap jumps. */
  shake(s: DigSpot): void {
    const h = (s as PaperSpot).heap;
    if (h) h.wobV += 6;
  }

  show(near: (s: DigSpot) => number): void {
    for (const s of this.sites) {
      if (!s.busy) continue;
      const k = near(s) * (1 - smoothstep(s.work, 0.05, 0.4));
      s.cross.material.opacity = k;
      s.cross.visible = k > 0.01;
    }
  }

  depth(): number {
    return 0;
  }
}

/** Two wide red ribbons laid crosswise over a heap, with white seams and a big bow on top: X marks the spot. */
function ribbon(): THREE.BufferGeometry {
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const [red, deep, white] = ['#e01030', '#8c0a1c', '#fff1e2'].map((c) => new THREE.Color(c));
  /** A band along a curve: `at(t)` is its middle, `side(t)` which way it's wide. */
  const band = (n: number, at: (t: number) => THREE.Vector3, side: (t: number) => THREE.Vector3, wide: (t: number) => number, shade: (t: number) => number) => {
    const E = [-0.5, -0.4, -0.36, 0.36, 0.4, 0.5];
    const first = pos.length / 3;
    const c = new THREE.Color();
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const [p, s, w] = [at(t), side(t), wide(t)];
      E.forEach((e, j) => {
        pos.push(p.x + s.x * e * w, p.y + s.y * e * w, p.z + s.z * e * w);
        c.copy(j < 2 || j > 3 ? white : red).lerp(deep, shade(t) * (j < 2 || j > 3 ? 0.25 : 0.7));
        col.push(c.r, c.g, c.b);
      });
    }
    const W = E.length;
    for (let i = 0; i < n; i++)
      for (let j = 0; j < W - 1; j++) {
        const q = first + i * W + j;
        idx.push(q, q + 1, q + W, q + 1, q + W + 1, q + W);
      }
  };
  const top = (t: number) => 1.98 * Math.pow(Math.max(0, 1 - Math.pow(Math.abs(t) * 1.06, 2.3)), 0.8);
  for (const a of [Math.PI / 4, -Math.PI / 4]) {
    const [c, s] = [Math.cos(a), Math.sin(a)];
    band(
      26,
      // over the top of the heap, down its sides, and a little way out on the floor
      (t) => {
        const u = t * 2 - 1;
        return new THREE.Vector3(u * 2.75 * c, 0.1 + top(u) + 0.05 * Math.sin(t * 40 + a * 3) + (a > 0 ? 0.05 : 0), -u * 2.75 * s);
      },
      () => new THREE.Vector3(s, 0, c),
      (t) => 0.78 * (1 + 0.06 * Math.sin(t * 34)),
      (t) => 0.5 * smoothstep(Math.abs(t * 2 - 1), 0.55, 0.95),
    );
  }
  // the bow: two loops, two tails, and a knot
  const yaw = 0.5;
  const across = new THREE.Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  for (const k of [-1, 1]) {
    const out = new THREE.Vector3(Math.cos(yaw) * k, 0, -Math.sin(yaw) * k);
    band(
      18,
      (t) => {
        const a = t * Math.PI * 2;
        return out.clone().multiplyScalar(0.08 + 0.62 * (1 - Math.cos(a))).add(new THREE.Vector3(0, 2.14 + 0.22 * (1 - Math.cos(a)) + 0.36 * Math.sin(a), 0));
      },
      () => across,
      (t) => 0.3 + 0.46 * Math.sin(t * Math.PI),
      (t) => (t > 0.5 ? 0.15 : 0.8) * Math.sin(t * Math.PI),
    );
    band(
      10,
      (t) => out.clone().multiplyScalar(0.1 + t * 1.15).addScaledVector(across, (0.25 + t * 0.75) * k).add(new THREE.Vector3(0, 2.12 - t * t * 1.2 + 0.12 * Math.sin(t * 7), 0)),
      () => across.clone().multiplyScalar(0.7).addScaledVector(out, -0.5 * k),
      (t) => 0.3 + 0.24 * t,
      (t) => t * 0.4,
    );
  }
  const knot = new THREE.SphereGeometry(0.24, 14, 10).scale(1, 0.8, 1.1).translate(0, 2.2, 0);
  const k = knot.attributes.position;
  const n0 = pos.length / 3;
  for (let i = 0; i < k.count; i++) {
    pos.push(k.getX(i), k.getY(i), k.getZ(i));
    col.push(red.r, red.g, red.b);
  }
  for (let i = 0; i < knot.index!.count; i++) idx.push(knot.index!.getX(i) + n0);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A torn scrap of wrapping paper, curled up at the corners. */
export function scrap(): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(0.44, 0.34, 4, 3).rotateX(-Math.PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    // a torn edge, and folds
    p.setXYZ(i, x * (1 + 0.14 * Math.sin(z * 31 + 1)), 0.8 * x * x - 0.7 * z * z + 0.035 * Math.sin(x * 26 + z * 18), z * (1 + 0.2 * Math.sin(x * 23)));
  }
  const q = g.toNonIndexed();
  q.computeVertexNormals();
  return q;
}
