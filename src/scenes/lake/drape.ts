import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  A CLOTH that hangs over something nobody must see yet, and that can be pulled
//  away: a net of points that try to keep their distance from each other. It
//  does the rest by itself.
// ─────────────────────────────────────────────────────────────────────────────

const NX = 30;
const NY = 28;
/** The cloth is calculated this many times a second, however many pictures there are. */
const STEP = 1 / 90;

export class Drape {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly p: Float32Array;
  private readonly was: Float32Array;
  /** 1 = moves freely, 0 = held fast. */
  private readonly free = new Float32Array((NX + 1) * (NY + 1)).fill(1);
  private readonly links: [number, number, number][] = [];
  private grip: { i: number; off: THREE.Vector3 }[] = [];
  private rest = 0;
  private t = 0;
  /** It lies still: nothing more to work out. */
  private calm = 0;
  asleep = false;

  constructor(
    /** How wide and high it is, and how wide what it hangs over is. */
    readonly w: number,
    readonly h: number,
    private readonly over: number,
    map: THREE.Texture,
    /** The floor, seen from the cloth's own upper edge. */
    private readonly floor: number,
  ) {
    const n = (NX + 1) * (NY + 1);
    this.p = new Float32Array(n * 3);
    this.was = new Float32Array(n * 3);
    const uv = new Float32Array(n * 2);
    const idx: number[] = [];
    const id = (x: number, y: number) => y * (NX + 1) + x;
    for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) {
      const i = id(x, y);
      const k = y / NY;
      // it's wider than what's under it, so it has to lie in folds
      const u = x / NX - 0.5;
      this.p.set([u * over, -k * h, 0.05 + (0.3 + Math.sin(u * 44) * 0.42 + Math.sin(u * 27 + 1) * 0.22) * Math.min(1, k * 3)], i * 3);
      uv.set([x / NX, 1 - k], i * 2);
      if (!y) this.free[i] = 0;
      if (x < NX && y < NY) idx.push(i, id(x, y + 1), id(x + 1, y), id(x + 1, y), id(x, y + 1), id(x + 1, y + 1));
    }
    this.was.set(this.p);
    const [dx, dy] = [w / NX, h / NY];
    for (let y = 0; y <= NY; y++) for (let x = 0; x <= NX; x++) {
      if (x < NX) this.links.push([id(x, y), id(x + 1, y), dx]);
      if (y < NY) this.links.push([id(x, y), id(x, y + 1), dy]);
      if (x < NX && y < NY) this.links.push([id(x, y), id(x + 1, y + 1), Math.hypot(dx, dy)], [id(x + 1, y), id(x, y + 1), Math.hypot(dx, dy)]);
      // (and it doesn't like to be folded sharply)
      if (x < NX - 1) this.links.push([id(x, y), id(x + 2, y), -dx * 2]);
      if (y < NY - 1) this.links.push([id(x, y), id(x, y + 2), -dy * 2]);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.p, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map, roughness: 0.86, metalness: 0, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.1 }));
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.name = 'drape';
    for (let i = 0; i < 90; i++) this.step();
    g.computeVertexNormals();
  }

  /** Somebody takes hold of it near the upper edge, `x` = −1 (left) … 1 (right), and lets go of the rest. Follow with `pull`. */
  grab(x: number): void {
    const cx = Math.round(((x + 1) / 2) * NX);
    this.grip = [];
    this.free.fill(1);
    for (let yy = 0; yy <= 2; yy++) for (let xx = cx - 2; xx <= cx + 2; xx++) {
      if (xx < 0 || xx > NX) continue;
      const i = yy * (NX + 1) + xx;
      this.free[i] = 0;
      this.grip.push({ i, off: new THREE.Vector3((xx - cx) * 0.1, -yy * 0.18, Math.sin(xx * 2.4) * 0.1) });
    }
    this.asleep = false;
    this.calm = 0;
  }
  /** The hand is here now (in the cloth's own space). */
  pull(at: THREE.Vector3): void {
    for (const { i, off } of this.grip) this.p.set([at.x + off.x, at.y + off.y, at.z + off.z], i * 3);
  }
  /** Somebody has still got hold of it, or it hangs where it hung. */
  get held(): boolean {
    return this.free.includes(0);
  }
  letGo(): void {
    this.free.fill(1);
    this.grip = [];
  }

  private step(): void {
    const { p, was, free, links } = this;
    this.t += STEP;
    const wind = Math.sin(this.t * 1.3) * 0.5 + Math.sin(this.t * 2.9 + 1) * 0.3;
    const drag = Math.pow(0.12, STEP);
    let moved = 0;
    for (let i = 0, j = 0; i < free.length; i++, j += 3) {
      if (!free[i]) {
        was[j] = p[j];
        was[j + 1] = p[j + 1];
        was[j + 2] = p[j + 2];
        continue;
      }
      const [x, y, z] = [p[j], p[j + 1], p[j + 2]];
      // (what lies on the floor is rubbed to a stop)
      const lies = y < this.floor + 0.06;
      const k = lies ? drag * 0.86 : drag;
      const [vx, vy, vz] = [(x - was[j]) * k, (y - was[j + 1]) * k, (z - was[j + 2]) * k];
      moved = Math.max(moved, Math.abs(vx) + Math.abs(vy) + Math.abs(vz));
      was[j] = x;
      was[j + 1] = y;
      was[j + 2] = z;
      p[j] = x + vx + Math.sin(y * 0.9 + this.t * 2) * 0.35 * STEP * STEP;
      p[j + 1] = y + vy - 17 * STEP * STEP;
      p[j + 2] = z + vz + (lies ? 0 : wind * 0.9 * STEP * STEP);
    }
    for (let n = 0; n < 7; n++) {
      for (const [a, b, len] of links) {
        const [i, j] = [a * 3, b * 3];
        const [dx, dy, dz] = [p[j] - p[i], p[j + 1] - p[i + 1], p[j + 2] - p[i + 2]];
        const d = Math.sqrt(dx * dx + dy * dy + dz * dz) + 1e-6;
        const want = Math.abs(len);
        // (a link over two points only says how near they may come)
        if (len < 0 && d > want * 0.72) continue;
        const k = ((d - (len < 0 ? want * 0.72 : want)) / d) * (len < 0 ? 0.08 : 0.5);
        const [fa, fb] = [free[a], free[b]];
        if (!fa && !fb) continue;
        const [ka, kb] = [fa && fb ? k : fa ? k * 2 : 0, fa && fb ? k : fb ? k * 2 : 0];
        p[i] += dx * ka;
        p[i + 1] += dy * ka;
        p[i + 2] += dz * ka;
        p[j] -= dx * kb;
        p[j + 1] -= dy * kb;
        p[j + 2] -= dz * kb;
      }
      // it can't get through what it hangs in front of, nor through the floor
      for (let i = 0; i < p.length; i += 3) {
        if (Math.abs(p[i]) < this.over / 2 && p[i + 2] < 0.05 && p[i + 2] > -0.8 && p[i + 1] < 0) p[i + 2] = 0.05;
        if (p[i + 1] < this.floor + 0.05) p[i + 1] = this.floor + 0.05 + (i % 7) * 0.006;
      }
    }
    if (moved < 0.0012 && !this.grip.length) this.calm++;
    else this.calm = 0;
  }

  update(dt: number): void {
    if (this.asleep || !this.mesh.visible) return;
    this.rest = Math.min(this.rest + dt, 0.08);
    while (this.rest >= STEP) {
      this.rest -= STEP;
      this.step();
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.computeVertexNormals();
    // (hanging it's never quite still; on the floor it is)
    if (this.calm > 160 && this.p[1] < this.floor + 1) this.asleep = true;
  }
}
