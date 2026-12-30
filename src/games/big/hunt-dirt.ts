import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { quality } from '../../engine/gfx/quality.ts';
import { cyl } from '../../figures/shapes.ts';
import { Rng, canvasTex } from '../kit.ts';
import { Build, boulder, type Mats } from '../worlds/kit.ts';
import { noise2 } from '../worlds/maane-ground.ts';
import type { HuntField } from './hunt-field.ts';
import type { FieldStyle } from './hunt-plans.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: everything that lies on the ground or comes out of it. Real
//  holes (the ground is cut open, and one can stand in them), the red cross,
//  footprints, the rings that warn of trouble, pillars of light, and gold
//  coins that bounce about.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** Radius and depth of a hole that is finished. */
export const HOLE_R = 1.85;
export const HOLE_D = 1.35;
/** How many can be open at once. */
const HOLES = 6;

/** How deep a hole is at `d` units from its middle. */
const pitAt = (d: number, r: number, deep: number): number => (d >= r || r <= 0 ? 0 : deep * (1 - Math.pow(d / r, 2.6)));

// ───────────────────────────── holes in the ground ─────────────────────────────

/** Teach the ground's material to leave out what is inside a hole: x, z and radius of each. */
export function cutHoles(mat: THREE.Material, holes: THREE.Vector3[]): void {
  if (mat.userData.holes) return;
  mat.userData.holes = true;
  const before = mat.onBeforeCompile.bind(mat);
  const key = mat.customProgramCacheKey.bind(mat);
  mat.onBeforeCompile = (s, r) => {
    before(s, r);
    s.uniforms.uHoles = { value: holes };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vHole;').replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      {
        vec4 hw = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          hw = instanceMatrix * hw;
        #endif
        vHole = (modelMatrix * hw).xz;
      }`,
    );
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec2 vHole; uniform vec3 uHoles[${HOLES}];`).replace(
      '#include <clipping_planes_fragment>',
      `for (int i = 0; i < ${HOLES}; i++) {
        vec2 hd = vHole - uHoles[i].xy;
        float hr = uHoles[i].z;
        if (hr > 0.02 && dot(hd, hd) < hr * hr) {
          float ha = atan(hd.y, hd.x);
          if (length(hd) < hr * (0.97 + 0.02 * sin(ha * 5.0 + uHoles[i].x) + 0.01 * sin(ha * 11.0))) discard;
        }
      }
      #include <clipping_planes_fragment>`,
    );
  };
  mat.customProgramCacheKey = () => `${key()}|holes`;
  mat.needsUpdate = true;
}

/** A place where a treasure lies hidden: a hole in the making, or a heap of paper. */
export interface DigSpot {
  readonly at: THREE.Vector3;
  /** How far down they are (0–1). */
  work: number;
  busy: boolean;
  /** How far below the ground the chest is when they're `work` down. */
  low(work: number): number;
  /** Nobody needs it any more. */
  leave(after?: number): void;
}

/** All of them: what the rules, and the pictures, need to know. */
export interface Diggings {
  readonly root: THREE.Object3D;
  /** Hide something here. */
  take(x: number, z: number): DigSpot;
  update(dt: number): void;
  /** The crosses are only there for those who are close enough to see them. */
  show(near: (s: DigSpot) => number): void;
  /** How much lower the ground is here. */
  depth(x: number, z: number): number;
  /** Paper only: what flies when one digs here, a jolt at every stroke, and feet that walk through it. */
  bits?(s: DigSpot): string[];
  shake?(s: DigSpot): void;
  tread?(p: THREE.Vector3, speed: number, dt: number): void;
}

/** How far to the side it looks to see which way the ground leans. */
const LEAN = 0.3;

/** A shape that lies on the ground, hills and all: the ground bends it wherever it's put. */
class Lying {
  readonly mesh: THREE.Mesh;
  private grown = -1;

  constructor(
    /** (May have `feet`: x and z of where each point gets its ground from, when that isn't right under it. A stone doesn't bend.) */
    private readonly shape: THREE.BufferGeometry,
    mat: THREE.Material,
  ) {
    const g = new THREE.BufferGeometry();
    for (const k of ['position', 'normal']) g.setAttribute(k, shape.attributes[k].clone());
    g.setAttribute('color', shape.attributes.color);
    if (shape.index) g.setIndex(shape.index);
    g.boundingSphere = new THREE.Sphere(new THREE.Vector3(), 5.5);
    this.mesh = new THREE.Mesh(g, mat);
  }

  /** It has grown this much to the sides and upwards. `ground` = the height of the ground, seen from its middle. */
  lay(wide: number, high: number, ground: (x: number, z: number) => number, moved = false): void {
    if (!moved && Math.abs(wide + high - this.grown) < 0.002) return;
    this.grown = wide + high;
    const from = this.shape.attributes;
    const p0 = from.position.array;
    const n0 = from.normal.array;
    const feet = from.feet?.array;
    const { position, normal } = this.mesh.geometry.attributes as Record<string, THREE.BufferAttribute>;
    const p = position.array;
    const n = normal.array;
    let lx = 1e9;
    let lz = 1e9;
    let y = 0;
    let sx = 0;
    let sz = 0;
    for (let i = 0, a = 0; i < position.count; i++, a += 3) {
      const x = (feet ? feet[i * 2] : p0[a]) * wide;
      const z = (feet ? feet[i * 2 + 1] : p0[a + 2]) * wide;
      if (x !== lx || z !== lz) {
        lx = x;
        lz = z;
        y = ground(x, z);
        sx = (ground(x + LEAN, z) - y) / LEAN;
        sz = (ground(x, z + LEAN) - y) / LEAN;
      }
      p[a] = p0[a] * wide;
      p[a + 1] = p0[a + 1] * high + y;
      p[a + 2] = p0[a + 2] * wide;
      const up = n0[a + 1] / high;
      const nx = n0[a] / wide - up * sx;
      const nz = n0[a + 2] / wide - up * sz;
      const l = Math.sqrt(nx * nx + up * up + nz * nz) || 1;
      n[a] = nx / l;
      n[a + 1] = up / l;
      n[a + 2] = nz / l;
    }
    position.needsUpdate = normal.needsUpdate = true;
  }
}

/** A place where somebody digs: the hole, the heap around it, and the red cross on top before that. */
export class Site implements DigSpot {
  readonly root = new THREE.Group();
  readonly at = new THREE.Vector3();
  /** How far down they are (0–1), and what one sees of it (follows a little late, with a bounce). */
  work = 0;
  private shown = 0;
  /** Seconds until it closes again (−1 = it stays). */
  closing = -1;
  busy = false;
  readonly cross: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly pit: Lying;
  private readonly heap: Lying;
  private readonly under = (x: number, z: number): number => this.field.ground(this.at.x + x, this.at.z + z) - this.at.y;

  constructor(
    private readonly field: HuntField,
    private readonly hole: THREE.Vector3,
    parts: { pit: Lying; heap: Lying; cross: THREE.MeshStandardMaterial },
  ) {
    this.pit = parts.pit;
    this.heap = parts.heap;
    const g = new THREE.PlaneGeometry(4.6, 4.6, 12, 12).rotateX(-Math.PI / 2);
    this.cross = new THREE.Mesh(g, parts.cross);
    this.cross.renderOrder = 1;
    this.cross.userData.noShadow = true;
    this.root.add(this.pit.mesh, this.heap.mesh);
    this.root.visible = this.cross.visible = false;
  }

  low(work: number): number {
    return lerp(2.6, 0.95, smoothstep(work, 0.15, 1));
  }

  /** A new treasure lies here. */
  open(x: number, z: number): void {
    this.at.set(x, this.field.ground(x, z), z);
    this.work = this.shown = 0;
    this.closing = -1;
    this.busy = true;
    this.root.position.copy(this.at);
    this.cross.position.set(x, 0, z);
    this.cross.rotation.y = 0.4 + (x * 1.7 + z) * 0.31;
    const p = this.cross.geometry.attributes.position as THREE.BufferAttribute;
    const [c, s] = [Math.cos(this.cross.rotation.y), Math.sin(this.cross.rotation.y)];
    for (let i = 0; i < p.count; i++) {
      const [lx, lz] = [p.getX(i), p.getZ(i)];
      p.setY(i, this.field.ground(x + lx * c + lz * s, z - lx * s + lz * c) + 0.07);
    }
    p.needsUpdate = true;
    this.cross.geometry.computeVertexNormals();
    this.cross.geometry.computeBoundingSphere();
    this.cross.visible = true;
    this.show(true);
  }

  /** Nobody needs it any more: it falls in after a while. */
  leave(after = 5): void {
    this.busy = false;
    this.closing = after;
    this.cross.visible = false;
  }

  update(dt: number): void {
    if (this.closing >= 0) {
      this.closing -= dt;
      if (this.closing < 0) {
        this.closing = 0;
        this.work = Math.max(0, this.work - dt * 0.9);
        if (this.work <= 0 && this.shown < 0.02) {
          this.closing = -1;
          this.shown = 0;
        }
      }
    }
    if (Math.abs(this.shown - this.work) < 1e-4 && this.work === 0) {
      this.root.visible = false;
      this.hole.z = 0;
      return;
    }
    this.shown += (this.work - this.shown) * (1 - Math.exp(-dt * 14));
    this.show();
  }

  private show(moved = false): void {
    const k = this.shown;
    this.root.visible = k > 0.01;
    const r = HOLE_R * smoothstep(k, -0.25, 0.75);
    this.hole.set(this.at.x, this.at.z, k > 0.01 ? r : 0);
    this.pit.lay(r / HOLE_R + 0.02, Math.max(0.02, k), this.under, moved);
    this.heap.lay(0.45 + 0.55 * smoothstep(k, 0, 0.8), Math.max(0.02, k) * 1.05, this.under, moved);
    // the paint goes with the ground it was on
    this.cross.material.userData.k = 1 - smoothstep(k, 0.05, 0.4);
  }

  /** How much lower the ground is here because of the hole. */
  depth(x: number, z: number): number {
    if (this.shown <= 0.01) return 0;
    return pitAt(Math.hypot(x - this.at.x, z - this.at.z), this.hole.z, HOLE_D * this.shown);
  }
}

const UP = new THREE.Vector3(0, 1, 0);
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

/** All the holes of the field. */
export class Digs implements Diggings {
  readonly root = new THREE.Group();
  readonly sites: Site[] = [];
  private readonly holes: THREE.Vector3[] = [];

  constructor(
    readonly field: HuntField,
    mats: Mats,
    ground: THREE.Material[],
  ) {
    const { style } = field.plan;
    const soil = mats.get('plaster', 0.8, { bump: 0.42, tint: 0.8 });
    const paint = crossMaterial();
    const pit = pitGeometry(style);
    const heap = heapGeometry(style);
    for (let i = 0; i < HOLES; i++) this.holes.push(new THREE.Vector3());
    for (const m of ground) cutHoles(m, this.holes);
    for (let i = 0; i < HOLES; i++) {
      const s = new Site(field, this.holes[i], { pit: new Lying(pit, soil), heap: new Lying(heap, soil), cross: i ? paint.clone() : paint });
      s.cross.material.userData = { k: 1 };
      this.sites.push(s);
      this.root.add(s.root, s.cross);
    }
  }

  /** A free one (the oldest open hole falls in at once if it must). */
  take(x: number, z: number): Site {
    const s = this.sites.find((q) => !q.busy && q.closing < 0 && q.work === 0) ?? this.sites.find((q) => !q.busy) ?? this.sites[0];
    s.open(x, z);
    return s;
  }

  update(dt: number): void {
    for (const s of this.sites) s.update(dt);
  }

  show(near: (s: DigSpot) => number): void {
    for (const s of this.sites) {
      if (!s.busy) continue;
      const k = near(s) * (s.cross.material.userData.k as number);
      s.cross.material.opacity = k;
      s.cross.visible = k > 0.01;
    }
  }

  depth(x: number, z: number): number {
    let d = 0;
    for (const s of this.sites) d = Math.max(d, s.depth(x, z));
    return d;
  }
}

function pitGeometry(style: FieldStyle): THREE.BufferGeometry {
  // (the edge goes down under the ground around it)
  const pts: THREE.Vector2[] = [new THREE.Vector2(HOLE_R * 1.1, -0.2)];
  for (let i = 0; i <= 11; i++) {
    const r = HOLE_R * (1 - i / 11);
    pts.push(new THREE.Vector2(Math.max(0.0001, r), -pitAt(r, HOLE_R, HOLE_D) - (i ? 0.03 : 0)));
  }
  const g = new THREE.LatheGeometry(pts, 34);
  const p = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(p.count * 3);
  const [a, b] = style.dirt.map((c) => new THREE.Color(c));
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const n = noise2(x * 2.6 + 9, z * 2.6 + 4);
    if (y < 0) p.setXYZ(i, x * (1 + (n - 0.5) * 0.08), y + (n - 0.5) * 0.12, z * (1 + (n - 0.5) * 0.08));
    c.copy(a).lerp(b, smoothstep(-y, 0.0, 0.7 + n * 0.5));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.deleteAttribute('uv');
  g.computeVertexNormals();
  return g;
}

/** What has been thrown out: a lumpy ring with clods in it. */
function heapGeometry(style: FieldStyle): THREE.BufferGeometry {
  const rng = new Rng(5);
  const prof: [number, number][] = [[1.48, -0.8], [1.62, -0.3], [1.78, 0.12], [2.05, 0.4], [2.4, 0.46], [2.8, 0.26], [3.2, 0], [3.5, -0.45]];
  const g = new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)).reverse(), 46);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const n = noise2(x * 1.5 + 20, z * 1.5 + 11);
    const m = noise2(x * 3.7 + 2, z * 3.7 + 31);
    const k = smoothstep(y, -0.1, 0.3);
    p.setXYZ(i, x * (1 + (n - 0.5) * 0.1), y + k * ((n - 0.42) * 0.62 + (m - 0.5) * 0.24), z * (1 + (n - 0.5) * 0.1));
  }
  g.computeVertexNormals();
  const [a, b, top] = [...style.dirt, style.crust].map((c) => new THREE.Color(c));
  const b1 = new Build();
  const only = new THREE.MeshBasicMaterial();
  // (what lay on top was dug away first, so now it lies outermost)
  const mix = (x: number, y: number, z: number, c: THREE.Color) => {
    c.copy(a).lerp(b, clamp(0.12 + noise2(x * 2.1 + 5, z * 2.1) * 0.55 - y * 0.15, 0, 1));
    c.lerp(top, smoothstep(Math.hypot(x, z) + (noise2(x * 1.7 + 40, z * 1.7 + 3) - 0.5) * 1.5, 2.45, 2.85));
  };
  b1.add(only, g, mix);
  const ring = g.index!.count;
  const clods: [number, number][] = [];
  for (let i = 0; i < 26; i++) {
    const t = rng.range(0, 6.28);
    const r = rng.range(1.9, 3.5);
    const s = rng.range(0.1, 0.3) * (r > 3 ? 0.7 : 1);
    b1.add(only, boulder(rng, 1, 0.75), mix, [Math.cos(t) * r, (r < 2.7 ? 0.42 : 0.1) * rng.range(0.7, 1.2), Math.sin(t) * r], [t, r, s], s);
    clods.push([Math.cos(t) * r, Math.sin(t) * r]);
  }
  const all = b1.into(new THREE.Group())[0].geometry;
  only.dispose();
  const at = all.attributes.position;
  const each = (at.count - ring) / clods.length;
  const feet = new Float32Array(at.count * 2);
  for (let i = 0; i < at.count; i++) feet.set(i < ring ? [at.getX(i), at.getZ(i)] : clods[Math.floor((i - ring) / each)], i * 2);
  all.setAttribute('feet', new THREE.BufferAttribute(feet, 2));
  // (every point once: they're moved one by one while somebody digs)
  all.deleteAttribute('normal');
  const once = mergeVertices(all);
  all.dispose();
  once.computeVertexNormals();
  return once;
}

/** A cross painted with a broad brush. */
function crossMaterial(): THREE.MeshStandardMaterial {
  const map = canvasTex(256, 256, (g, w) => {
    g.clearRect(0, 0, w, w);
    const rng = new Rng(3);
    const stroke = (a: number, col: string, wide: number, len: number) => {
      g.save();
      g.translate(w / 2, w / 2);
      g.rotate(a);
      g.strokeStyle = col;
      g.lineCap = 'round';
      // many thin hairs next to each other: some start late, some end early
      for (let i = 0; i < 42; i++) {
        const y = ((i + 0.5) / 42 - 0.5) * wide;
        const e = Math.sqrt(Math.max(0, 1 - Math.pow((y / wide) * 2, 4)));
        g.lineWidth = wide / 24;
        g.globalAlpha = 0.75 + rng.next() * 0.25;
        g.beginPath();
        const [x0, x1] = [-len * (0.88 + 0.12 * e) + rng.range(-6, 10), len * (0.88 + 0.12 * e) + rng.range(-14, 6)];
        g.moveTo(x0, y + rng.range(-1, 1));
        g.quadraticCurveTo(0, y + 5, x1, y + rng.range(-1, 1));
        g.stroke();
      }
      g.restore();
    };
    for (const a of [Math.PI / 4, -Math.PI / 4]) stroke(a, '#ffffff', 60, 100);
    for (const a of [Math.PI / 4, -Math.PI / 4]) stroke(a, '#e5142c', 46, 96);
  });
  const m = new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 0.6, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.32, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });
  m.name = 'cross';
  return m;
}

// ───────────────────────────── footprints ─────────────────────────────

/** Where they have been: a row of shoe prints that the newest ones slowly replace. */
export class Steps {
  readonly mesh: THREE.InstancedMesh;
  private next = 0;
  private readonly n: number;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly q1 = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();

  constructor(private readonly field: HuntField) {
    this.n = Math.round(300 * Math.min(1, quality.tier.density));
    const [color, strength] = field.plan.style.step;
    const map = canvasTex(64, 128, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      g.filter = 'blur(2px)';
      g.beginPath();
      g.ellipse(w / 2, h * 0.34, w * 0.3, h * 0.25, 0, 0, 7);
      g.ellipse(w / 2, h * 0.78, w * 0.23, h * 0.14, 0, 0, 7);
      g.fill();
      // the pattern under the sole
      g.filter = 'none';
      g.globalCompositeOperation = 'destination-out';
      g.fillStyle = 'rgba(0,0,0,.55)';
      for (let y = 14; y < h; y += 12) g.fillRect(8, y, w - 16, 4);
    });
    const mat = new THREE.MeshBasicMaterial({ map, color, transparent: true, opacity: strength, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(0.46, 0.86).rotateX(-Math.PI / 2), mat, this.n);
    this.mesh.userData.noShadow = true;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
    this.mesh.visible = strength > 0;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < this.n; i++) this.mesh.setMatrixAt(i, this.m);
  }

  add(x: number, z: number, yaw: number, size = 1): void {
    // not on planks and carpets
    const y = this.field.ground(x, z);
    if (this.field.floor(x, z) > y + 0.05) return;
    this.q.setFromUnitVectors(UP, this.field.normal(x, z, v0, 0.4)).multiply(this.q1.setFromAxisAngle(UP, yaw + Math.PI));
    this.mesh.setMatrixAt(this.next, this.m.compose(v1.set(x, y + 0.035, z), this.q, this.s.setScalar(size)));
    this.next = (this.next + 1) % this.n;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ───────────────────────────── warnings on the ground ─────────────────────────────

/** Something is about to come down here: a shadow that grows, and a dashed ring that closes in. It lies on the ground, hills and all. */
export class Ring {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly rest: Float32Array;

  constructor(
    private readonly field: HuntField,
    color = '#ff2a22',
  ) {
    const g = new THREE.PlaneGeometry(1, 1, 26, 26).rotateX(-Math.PI / 2);
    this.rest = Float32Array.from(g.attributes.position.array);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uCol: { value: new THREE.Color(color) }, uDark: { value: 0.6 } },
        vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vP; uniform float uK; uniform float uTime; uniform vec3 uCol; uniform float uDark;
          void main() {
            if (uK <= 0.001) discard;
            float r = length(vP) * 1.7;
            float dark = (1.0 - smoothstep(0.45, 1.05, r)) * uDark * uK;
            float R = mix(1.62, 1.0, smoothstep(0.0, 1.0, uK));
            float ring = (1.0 - smoothstep(0.035, 0.085, abs(r - R)));
            float dash = step(0.35, fract(atan(vP.y, vP.x + 1e-5) / 6.2832 * 14.0 + uTime * 0.7));
            float edge = (1.0 - smoothstep(0.03, 0.075, abs(r - 1.0)));
            float a = max(ring * dash, edge) * (0.84 + 0.16 * sin(uTime * 10.0)) * smoothstep(0.0, 0.12, uK);
            vec3 c = mix(vec3(0.0), uCol * 2.2, clamp(a * 1.4, 0.0, 1.0));
            gl_FragColor = vec4(c, max(dark, a));
          }`,
      }),
    );
    this.mesh.userData.noShadow = true;
    this.mesh.renderOrder = 2;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
  }

  /** Lay it around a point. `reach` = the radius of the ring. */
  place(x: number, z: number, reach: number): void {
    const p = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const w = reach * 3.4;
    for (let i = 0; i < p.count; i++) {
      const px = x + this.rest[i * 3] * w;
      const pz = z + this.rest[i * 3 + 2] * w;
      p.setXYZ(i, px, this.field.floor(px, pz) + 0.09, pz);
    }
    p.needsUpdate = true;
  }

  /** 0 = gone, 1 = now. */
  set k(v: number) {
    this.mesh.material.uniforms.uK.value = v;
    this.mesh.visible = v > 0.001;
  }
  get k(): number {
    return this.mesh.material.uniforms.uK.value as number;
  }

  update(dt: number): void {
    this.mesh.material.uniforms.uTime.value += dt;
  }
}

// ───────────────────────────── pillars of light ─────────────────────────────

/** A pillar of light that stands over a treasure, visible from the whole field. */
export class Beam {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** How strong it should be; what one sees follows. Each picture may have less (see `dim`). */
  want = 0;
  private now = 0;

  constructor(color: string) {
    this.mesh = new THREE.Mesh(
      cyl(0.95, 1.25, 46, 30, true).translate(0, 23, 0),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uCol: { value: new THREE.Color(color) }, uA: { value: 0 }, uTime: { value: 0 } },
        vertexShader: `varying vec2 vU; varying float vF;
          void main() {
            vU = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0);
            vec3 n = normalize(normalMatrix * normal); vF = abs(dot(n, normalize(-mv.xyz)));
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: `uniform vec3 uCol; uniform float uA; uniform float uTime; varying vec2 vU; varying float vF;
          void main() {
            float up = pow(max(1.0 - vU.y, 0.0), 1.6);
            float swirl = 0.72 + 0.28 * sin(vU.x * 18.85 + vU.y * 34.0 - uTime * 5.0);
            float a = uA * up * smoothstep(0.0, 0.9, vF) * swirl;
            gl_FragColor = vec4(uCol * 1.15, a);
          }`,
      }),
    );
    this.mesh.userData.noShadow = true;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;
  }

  set color(c: THREE.ColorRepresentation) {
    (this.mesh.material.uniforms.uCol.value as THREE.Color).set(c);
  }

  update(dt: number): void {
    this.now += (this.want - this.now) * (1 - Math.exp(-dt * 6));
    if (this.want === 0 && this.now < 0.005) this.now = 0;
    this.mesh.visible = this.now > 0;
    this.mesh.material.uniforms.uTime.value += dt;
    this.mesh.material.uniforms.uA.value = this.now;
  }
  /** Weaker in the picture of somebody who stands right under it. */
  dim(k: number): void {
    this.mesh.material.uniforms.uA.value = this.now * k;
  }
}

// ───────────────────────────── gold ─────────────────────────────

interface Coin {
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  rot: THREE.Euler;
  spin: number;
  life: number;
  size: number;
}

export function coinGeometry(r = 0.21, h = 0.065, seg = 14, as: 'fine' | 'lying' | 'flying' = 'fine'): THREE.BufferGeometry {
  // a rim that catches the light. (One that lies in a heap has no underside, one that flies past has no rim.)
  const top: [number, number][] = [[r, -h * 0.3], [r, h * 0.3], [r * 0.96, h / 2], [r * 0.82, h / 2], [r * 0.76, h * 0.32], [0.0001, h * 0.32]];
  const pts = {
    lying: top,
    fine: [...top.slice(2).reverse().map(([x, y]) => [x, -y]), ...top] as [number, number][],
    flying: [[0.0001, -h / 2], [r * 0.92, -h / 2], [r, -h * 0.2], [r, h * 0.2], [r * 0.92, h / 2], [0.0001, h / 2]] as [number, number][],
  }[as];
  return new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), seg);
}

/** What flies: gold (the default), or clods of whatever they dig in, or paper. */
export interface CoinOpts {
  n: number;
  geo: THREE.BufferGeometry;
  mat: THREE.Material;
  colors: string[];
  /** How much the air holds it back (paper sails, gold doesn't). */
  drag: number;
}

/** Loose coins: they fly, fall, bounce, roll a little and are gone. */
export class Coins {
  readonly mesh: THREE.InstancedMesh;
  private readonly list: Coin[] = [];
  private next = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();
  private live = 0;
  private readonly drag: number;
  private readonly tone = new THREE.Color();

  constructor(
    mats: Mats,
    private readonly floor: (x: number, z: number) => number,
    private readonly gravity: number,
    o: Partial<CoinOpts> = {},
  ) {
    this.drag = o.drag ?? 0;
    const n = Math.round((o.n ?? 200) * clamp(quality.tier.density, 0.4, 1));
    // (some of them fly right past the lens, so they have to be round)
    const geo = o.geo ?? coinGeometry(0.23, 0.07, 20, 'fine');
    for (const k of Object.keys(geo.attributes)) if (k !== 'position' && k !== 'normal') geo.deleteAttribute(k);
    const col = new Float32Array(geo.attributes.position.count * 3);
    const c = new THREE.Color(o.colors ? '#ffffff' : '#ffcf45');
    for (let i = 0; i < col.length; i += 3) col.set([c.r, c.g, c.b], i);
    geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
    this.mesh = new THREE.InstancedMesh(geo, o.mat ?? mats.get('gold'), n);
    this.mesh.frustumCulled = false;
    if (o.colors) for (let i = 0; i < n; i++) this.mesh.setColorAt(i, c.set(o.colors[i % o.colors.length]));
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, this.m);
      this.list.push({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), rot: new THREE.Euler(), spin: 0, life: 0, size: 1 });
    }
    this.mesh.count = 0;
    this.mesh.visible = false;
  }

  /** Throw some into the air: `up` = how fast, `wide` = how far to the sides, `colors` = this time in these colours. */
  burst(at: THREE.Vector3, n: number, up = 8, wide = 5, dir?: THREE.Vector3, life = 1.9, colors?: string[]): void {
    if (colors && this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
    n = Math.round(n * clamp(quality.tier.density, 0.4, 1));
    for (let i = 0; i < n; i++) {
      // the first free one, so that only the beginning of the list has to be drawn
      let k = this.list.findIndex((q) => q.life <= 0);
      if (k < 0) {
        k = this.next;
        this.next = (this.next + 1) % this.list.length;
      } else this.live++;
      const c = this.list[k];
      const a = Math.random() * Math.PI * 2;
      const w = Math.sqrt(Math.random()) * wide;
      c.pos.set(at.x + Math.cos(a) * 0.4, at.y + Math.random() * 0.4, at.z + Math.sin(a) * 0.4);
      c.vel.set(Math.cos(a) * w, up * (0.55 + Math.random() * 0.6), Math.sin(a) * w);
      if (dir) c.vel.add(dir);
      c.rot.set(Math.random() * 6, Math.random() * 6, 0);
      c.spin = 6 + Math.random() * 14;
      c.life = life * (0.7 + Math.random() * 0.5);
      c.size = 0.85 + Math.random() * 0.5;
      if (colors) this.mesh.setColorAt(k, this.tone.set(colors[Math.floor(Math.random() * colors.length)]));
    }
  }

  update(dt: number): void {
    if (this.live <= 0) return;
    this.live = 0;
    let last = -1;
    for (let i = 0; i < this.list.length; i++) {
      const c = this.list[i];
      if (c.life <= 0) continue;
      last = i;
      c.life -= dt;
      c.vel.y -= this.gravity * dt;
      if (this.drag > 0) {
        // it sails from side to side on its way down
        c.vel.multiplyScalar(Math.exp(-this.drag * dt));
        c.vel.x += Math.sin(c.rot.x * 0.5 + i) * 9 * dt;
        c.vel.z += Math.cos(c.rot.x * 0.4 + i * 2) * 9 * dt;
      }
      c.pos.addScaledVector(c.vel, dt);
      const f = this.floor(c.pos.x, c.pos.z) + 0.05;
      if (c.pos.y < f) {
        c.pos.y = f;
        if (c.vel.y < -1.6) {
          c.vel.y *= -0.42;
          c.vel.x *= 0.6;
          c.vel.z *= 0.6;
        } else {
          c.vel.set(c.vel.x * 0.9, 0, c.vel.z * 0.9);
          c.spin *= 0.8;
          c.rot.x *= 0.7;
        }
      }
      c.rot.x += c.spin * dt;
      const k = c.size * clamp(c.life * 5, 0, 1);
      if (c.life > 0) this.live++;
      this.mesh.setMatrixAt(i, this.m.compose(c.pos, this.q.setFromEuler(c.rot), this.s.setScalar(Math.max(0.0001, k))));
    }
    this.mesh.count = last + 1;
    this.mesh.visible = last >= 0;
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
