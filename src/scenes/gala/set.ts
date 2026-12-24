import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { KAARING_TEKST as T } from '../../content/kaaring.ts';
import { lettering } from '../../engine/gfx/letters.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ease as E } from '../../engine/util.ts';
import { ball, cyl, plate, ring, star, turned } from '../../figures/shapes.ts';
import { bulbs, type Lamp, string } from '../../games/final/bulbs.ts';
import { canvasTex } from '../../games/kit.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT STANDS ON THE STAGE at the prize-giving: a round podium with a lift in
//  the middle, a golden fan that opens behind it, a red carpet, Kurt's desk,
//  and the prizes – all of which look suspiciously like Kurt himself.
//
//  World units, like the stadium: the viewers look from +z.
// ─────────────────────────────────────────────────────────────────────────────

/** The top of the wooden floor (see Stadium's `floor`). */
export const FLOOR = 1.15;
/** The podium: its middle, how high its top is, how big, and the hole for the lift. */
export const PODIUM = { x: 0, z: -3, top: FLOOR + 0.9, r: 4.5, hole: 1.45 } as const;
/** Where somebody stands who gets a prize. */
export const SPOT = new THREE.Vector3(PODIUM.x, PODIUM.top, PODIUM.z);
export const DESK = new THREE.Vector3(-7.6, FLOOR, 1.7);

/** Velvet: a very fine weave, and a soft light along the edges. */
export const velvet = (mats: Mats): THREE.Material => mats.get('cloth', 0.3, { bump: 0.35, tint: 0.2, rimK: 0.5, rim: '#ff9ab0' });

const PI = Math.PI;
const GOLD = '#ffc04a';
const RED = '#b0122c';
const DEEP = '#6d0c1e';
const WHITE = '#fff6e6';
const NAVY = '#1f2659';

/** A round plate with soft edges, standing on y = 0, with a hole in it if one wants. */
export function disc(r: number, h: number, hole = 0, bevel = 0.05, seg = 44): THREE.BufferGeometry {
  const s = new THREE.Shape();
  s.absarc(0, 0, r - bevel, 0, PI * 2, false);
  if (hole) {
    const p = new THREE.Path();
    p.absarc(0, 0, hole + bevel, 0, PI * 2, true);
    s.holes.push(p);
  }
  const raw = new THREE.ExtrudeGeometry(s, { depth: h - bevel * 2, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: seg });
  const g = toCreasedNormals(raw, 0.5);
  if (g !== raw) raw.dispose();
  return g.rotateX(-PI / 2).translate(0, bevel, 0);
}

// ───────────────────────────── Kurt in gold ─────────────────────────────

/** Kurt as a statuette, 1 unit tall without its foot. Everything in gold but the foot and the face. */
function kurtInGold(b: Build, mats: Mats, s: number, y: number, gold = GOLD): void {
  const g = mats.get('gold');
  const dark = mats.get('gloss');
  const at = (x: number, h: number, z: number): [number, number, number] => [x * s, y + h * s, z * s];
  // the body, the neck, and a head that is a television
  b.add(g, box(0.4 * s, 0.33 * s, 0.3 * s, 0.1 * s, 4), gold, at(0, 0.25, 0));
  b.add(g, cyl(0.07 * s, 0.06 * s, 0.1 * s, 16), gold, at(0, 0.45, 0));
  b.add(g, box(0.62 * s, 0.46 * s, 0.4 * s, 0.13 * s, 5), gold, at(0, 0.71, 0));
  b.add(dark, box(0.5 * s, 0.34 * s, 0.06 * s, 0.03 * s), '#3a1f08', at(0, 0.71, 0.185));
  // eyes and a very satisfied smile
  for (const x of [-1, 1]) b.add(g, new THREE.TorusGeometry(0.052 * s, 0.018 * s, 8, 16, PI), gold, at(x * 0.115, 0.725, 0.222));
  b.add(g, new THREE.TorusGeometry(0.1 * s, 0.018 * s, 8, 20, PI * 0.72), gold, at(0, 0.7, 0.222), [0, 0, PI + PI * 0.14]);
  // the party hat (he's never without it) and the antenna
  b.add(g, new THREE.ConeGeometry(0.12 * s, 0.26 * s, 22), gold, at(0.12, 1.05, 0), [0, 0, -0.2]);
  b.add(g, ball(0.036 * s, 12, 8), gold, at(0.146, 1.19, 0));
  b.add(g, cyl(0.012 * s, 0.012 * s, 0.17 * s, 8), gold, at(-0.2, 1.0, 0), [0, 0, 0.3]);
  b.add(g, ball(0.036 * s, 12, 8), gold, at(-0.226, 1.09, 0));
  // both arms up: he has won, as he always knew he would
  for (const x of [-1, 1]) {
    b.add(g, new THREE.CapsuleGeometry(0.05 * s, 0.26 * s, 6, 12), gold, at(x * 0.32, 0.45, 0), [0, 0, x * -0.62]);
    b.add(g, ball(0.078 * s, 14, 10), gold, at(x * 0.42, 0.62, 0));
  }
}

/** The prize everybody gets: `height` with its foot. */
export function statuette(mats: Mats, height = 1.25): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const s = height / 1.5;
  const wood = mats.get('gloss');
  b.add(wood, disc(0.36 * s, 0.2 * s, 0, 0.025 * s, 14), '#2a1420');
  b.add(mats.get('gold'), disc(0.3 * s, 0.09 * s, 0, 0.02 * s, 14), GOLD, [0, 0.2 * s, 0]);
  kurtInGold(b, mats, s, 0.21 * s);
  b.into(g);
  g.name = 'statuette';
  return g;
}

/** The big one: Kurt again, but in a cup, and with handles as big as ears. */
export function cup(mats: Mats, height = 5): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const s = height / 5;
  const gold = mats.get('gold');
  const dark = mats.get('gloss');
  // (on a plinth: one has to be able to see it over the heads of those who've won it)
  const UP = 1.05 * s;
  b.add(dark, disc(1.3 * s, UP, 0, 0.08 * s, 40), '#7a1226');
  for (const y of [0.12, 0.93]) b.add(gold, ring(1.31 * s, 0.045 * s, 64, 8), GOLD, [0, y * s, 0], [PI / 2, 0, 0]);
  b.at([0, UP, 0]);
  b.add(dark, disc(1.15 * s, 0.5 * s, 0, 0.06 * s, 24), '#2a1420');
  b.add(dark, disc(0.95 * s, 0.35 * s, 0, 0.05 * s, 24), '#3a1c2c', [0, 0.5 * s, 0]);
  const bowl = turned([[0.0, 0.0], [0.62, 0.02], [0.66, 0.1], [0.5, 0.2], [0.2, 0.36], [0.17, 0.62], [0.3, 0.72], [0.18, 0.82], [0.2, 0.95], [0.62, 1.14], [0.98, 1.5], [1.14, 2.0], [1.2, 2.2], [1.24, 2.25], [1.18, 2.28], [1.08, 2.1], [0.9, 1.6], [0.5, 1.28], [0, 1.2]], 56);
  b.add(gold, bowl, GOLD, [0, 0.85 * s, 0], [0, 0, 0], s);
  for (const x of [-1, 1]) {
    b.add(gold, new THREE.TorusGeometry(0.55 * s, 0.11 * s, 12, 30, PI * 1.25), GOLD, [x * 1.25 * s, 2.35 * s, 0], [0, 0, x > 0 ? -PI * 0.6 : PI * 0.35]);
    b.add(gold, ball(0.17 * s, 14, 10), GOLD, [x * 0.92 * s, 1.92 * s, 0]);
  }
  // a star on the front, and he himself on top, up to the waist in glory
  b.add(gold, plate((q) => star(q, 0.36 * s, 0.46), 0.1 * s, 0.03 * s), '#fff0c0', [0, 2.3 * s, 1.12 * s], [-0.2, 0, 0]);
  kurtInGold(b, mats, 2.15 * s, 2.45 * s);
  b.into(g);
  const sign = canvasTex(512, 128, (q, w, h) => {
    const metal = q.createLinearGradient(0, 0, 0, h);
    metal.addColorStop(0, '#ffe9a8');
    metal.addColorStop(1, '#d8962a');
    q.fillStyle = metal;
    q.fillRect(0, 0, w, h);
    q.fillStyle = '#4a1c00';
    q.textAlign = 'center';
    q.textBaseline = 'middle';
    q.font = `700 62px ${FONT_FUN}`;
    q.fillText(T.cup, w / 2, h / 2 + 4);
  });
  const plaque = new THREE.Mesh(new THREE.CylinderGeometry(1.33 * s, 1.33 * s, 0.5 * s, 24, 1, true, -0.72, 1.44), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.4, metalness: 0.3 }));
  plaque.position.y = 0.53 * s;
  g.add(plaque);
  g.name = 'cup';
  return g;
}

/** A cloth over something round that nobody must see yet. */
export function cloth(mats: Mats, r: number, h: number): THREE.Mesh {
  const g = new THREE.CylinderGeometry(1, 1, 1, 96, 22, true);
  const cap = new THREE.SphereGeometry(1, 96, 10, 0, PI * 2, 0, PI / 2);
  const p = g.attributes.position as THREE.BufferAttribute;
  // folds: nearly none at the top, deep at the bottom
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getX(i), p.getZ(i));
    const k = 0.5 - p.getY(i);
    const fold = (Math.sin(a * 11) * 0.5 + Math.sin(a * 17 + 1) * 0.3) * k * 0.13;
    const q = r * (0.52 + 0.48 * Math.pow(k, 0.6) + fold);
    p.setXYZ(i, Math.sin(a) * q, (1 - k) * h * 0.86, Math.cos(a) * q);
  }
  g.computeVertexNormals();
  cap.scale(r * 0.52, h * 0.14, r * 0.52).translate(0, h * 0.86, 0);
  const b = new Build();
  const m = velvet(mats);
  const paint = (x: number, y: number, z: number, c: THREE.Color) => void c.set(RED).multiplyScalar(y < 0.22 ? 1.6 : 0.85 + 0.25 * Math.sin(Math.atan2(x, z) * 11));
  b.add(m, g, paint).add(m, cap, paint);
  const out = new THREE.Group();
  const [mesh] = b.into(out);
  mesh.removeFromParent();
  mesh.name = 'cloth';
  return mesh;
}

// ───────────────────────────── the podium and its lift ─────────────────────────────

export class Podium {
  readonly root = new THREE.Group();
  /** What stands on this goes up and down with it. */
  readonly lift = new THREE.Group();
  private readonly doors: THREE.Mesh[] = [];
  /** How open the trapdoor is (0–1), and how high the lift is (0 = level with the top, negative = below). */
  open = 0;
  height = 0;

  constructor(mats: Mats) {
    const b = new Build();
    const gloss = mats.get('gloss');
    const gold = mats.get('gold');
    const soft = velvet(mats);
    const lamps: Lamp[] = [];
    const { r, hole } = PODIUM;
    [[r + 2, 0], [r + 1, 0.3], [r, 0.6]].forEach(([q, y], i) => {
      b.add(gloss, disc(q, 0.28, i === 2 ? hole : 0, 0.05), i % 2 ? '#f0d9b8' : WHITE, [0, y, 0]);
      b.add(gold, ring(q - 0.02, 0.055, 110, 8), GOLD, [0, y + 0.27, 0], [PI / 2, 0, 0]);
      const n = Math.round(q * 6);
      for (let k = 0; k < n; k++) {
        const a = ((k + 0.5) / n) * PI * 2;
        // (none where the carpet comes up)
        if (Math.cos(a) > 0 && Math.abs(Math.sin(a) * q) < 1.75) continue;
        lamps.push({ x: Math.sin(a) * (q + 0.02), y: y + 0.13, z: Math.cos(a) * (q + 0.02), n: k + i * 7 });
      }
    });
    b.add(soft, disc(r - 0.32, 0.05, hole + 0.02, 0.02), (x, _y, z, c) => c.set(Math.abs(Math.hypot(x, z) - r + 0.62) < 0.07 ? '#ffcf6a' : RED), [0, 0.87, 0]);
    // the way down is black: nobody has ever paid the electricity bill down there
    b.add(mats.get('glow'), new THREE.CircleGeometry(hole + 0.1, 40).rotateX(-PI / 2), '#020105', [0, 0.59, 0]);
    b.add(gloss, cyl(hole + 0.02, hole + 0.02, 0.32, 44, true).scale(-1, 1, 1), '#1a0d1c', [0, 0.74, 0]);
    b.into(this.root);
    this.root.add(bulbs(lamps, 0.075));

    // the trapdoor: two halves that slide away under the velvet
    for (const s of [-1, 1]) {
      const half = new THREE.Shape();
      half.absarc(0, 0, hole + 0.12, s < 0 ? PI / 2 : -PI / 2, s < 0 ? (PI * 3) / 2 : PI / 2, false);
      const d = new Build();
      d.add(gold, new THREE.ExtrudeGeometry(half, { depth: 0.04, bevelEnabled: false, curveSegments: 20 }).rotateX(-PI / 2), GOLD);
      const [m] = d.into(this.root);
      m.position.y = 0.835;
      this.doors.push(m);
    }
    const l = new Build();
    l.add(soft, disc(hole - 0.06, 0.12, 0, 0.03, 30), DEEP, [0, -0.12, 0]);
    l.add(gold, ring(hole - 0.09, 0.05, 60, 8), GOLD, [0, 0, 0], [PI / 2, 0, 0]);
    l.add(gold, plate((q) => star(q, hole * 0.7, 0.46), 0.03, 0.01).rotateX(-PI / 2), GOLD, [0, 0.02, 0], [0, PI, 0]);
    l.add(gold, cyl(0.42, 0.42, 5, 22), '#cfd6e6', [0, -2.6, 0]);
    l.into(this.lift);
    this.root.add(this.lift);
    this.root.position.set(PODIUM.x, FLOOR, PODIUM.z);
    this.update();
  }

  update(): void {
    this.doors.forEach((d, i) => (d.position.x = (i ? 1 : -1) * this.open * (PODIUM.hole + 0.2)));
    this.lift.position.y = PODIUM.top - FLOOR + this.height + (this.open > 0.01 || this.height < 0 ? 0 : 0.002);
    this.lift.visible = this.height > -4.4;
  }
}

// ───────────────────────────── the golden fan ─────────────────────────────

const BLADES = 17;
const LONG = 9.6;

export class Fan {
  readonly root = new THREE.Group();
  private readonly blades: THREE.InstancedMesh[] = [];
  private readonly face = new THREE.Group();
  /** 0 = folded together, 1 = like a peacock. */
  open = 0;
  private was = -1;

  constructor(mats: Mats) {
    const b = new Build();
    const gold = mats.get('gold');
    const gloss = mats.get('gloss');
    // one blade, from the hub up
    const leaf = (w: number, l0: number, l1: number) => (s: THREE.Shape) => {
      s.moveTo(-w * 0.16, l0);
      s.lineTo(-w * 0.5, l1 * 0.78);
      s.quadraticCurveTo(-w * 0.5, l1 * 0.96, 0, l1);
      s.quadraticCurveTo(w * 0.5, l1 * 0.96, w * 0.5, l1 * 0.78);
      s.lineTo(w * 0.16, l0);
      s.closePath();
    };
    b.add(gold, plate(leaf(1.72, 1.0, LONG), 0.08, 0.05), (_x, y, _z, c) => c.set(GOLD).multiplyScalar(0.72 + 0.4 * (y / LONG)));
    b.add(gloss, plate(leaf(1.2, 1.6, LONG - 0.55), 0.06, 0.03), (_x, y, _z, c) => c.set(DEEP).lerp(new THREE.Color(RED), Math.max(0, y / LONG)), [0, 0, 0.06]);
    b.add(gold, plate((q) => star(q, 0.34, 0.42, 4), 0.06, 0.03), GOLD, [0, LONG * 0.74, 0.13]);
    b.add(gold, plate(leaf(0.16, 2.0, LONG * 0.64), 0.05, 0.02), GOLD, [0, 0, 0.12]);
    b.add(mats.get('glow'), ball(0.17, 14, 10), (_x, _y, _z, c) => c.set('#ffdf9c').multiplyScalar(1.7), [0, LONG + 0.1, 0.02]);
    const parts = new THREE.Group();
    for (const m of b.into(parts)) {
      const im = new THREE.InstancedMesh(m.geometry, m.material as THREE.Material, BLADES);
      im.frustumCulled = false;
      this.blades.push(im);
      this.root.add(im);
    }
    // where they meet: a sun with a face, and one knows the face
    const f = new Build();
    for (let i = 0; i < 24; i++) f.add(gold, box(0.2, 0.62, 0.14, 0.06), GOLD, [Math.sin((i / 24) * PI * 2) * 2.0, Math.cos((i / 24) * PI * 2) * 2.0, 0.3], [0, 0, -(i / 24) * PI * 2]);
    f.add(gold, disc(1.86, 0.5, 0, 0.12, 32).rotateX(PI / 2), GOLD, [0, 0, 0.62]);
    f.add(gloss, disc(1.6, 0.1, 0, 0.04, 32).rotateX(PI / 2), NAVY, [0, 0, 0.72]);
    f.into(this.face);
    const lights = new Build();
    for (const x of [-1, 1]) lights.add(mats.get('glow'), new THREE.TorusGeometry(0.29, 0.085, 10, 22, PI), '#57e3ff', [x * 0.62, 0.16, 0.8]);
    lights.add(mats.get('glow'), new THREE.TorusGeometry(0.62, 0.085, 10, 30, PI * 0.7), '#57e3ff', [0, -0.02, 0.8], [0, 0, PI * 1.15]);
    lights.into(this.face);
    this.root.add(this.face);
    this.root.position.set(0, FLOOR + 0.9, -8.2);
    this.update();
  }

  update(): void {
    if (this.open === this.was) return;
    this.was = this.open;
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const s = new THREE.Vector3();
    const axis = new THREE.Vector3(0, 0, 1);
    for (let i = 0; i < BLADES; i++) {
      const u = i - (BLADES - 1) / 2;
      const a = -u * 0.205 * this.open;
      const long = i % 2 ? 1 : 0.86;
      // (they lie behind one another, the middle one in front)
      m.compose(p.set(0, 0, -Math.abs(u) * 0.13 - (i % 2 ? 0.07 : 0)), q.setFromAxisAngle(axis, a), s.set(1, long * (0.24 + 0.76 * E.outCubic(Math.min(1, this.open * 1.6 + 0.0001))), 1));
      for (const b of this.blades) b.setMatrixAt(i, m);
    }
    for (const b of this.blades) b.instanceMatrix.needsUpdate = true;
    this.face.scale.setScalar(0.7 + 0.3 * this.open);
  }
}

// ───────────────────────────── the rest ─────────────────────────────

/** Red velvet from the front of the stage right up to the podium. */
export function carpet(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const m = velvet(mats);
  const w = 3.1;
  const paint = (x: number, _y: number, _z: number, c: THREE.Color) => void c.set(Math.abs(Math.abs(x) - w / 2 + 0.24) < 0.08 ? '#ffcf6a' : RED);
  const strip = (from: number, to: number, y: number) => b.add(m, new THREE.BoxGeometry(w, 0.05, to - from, 40, 1, 1), paint, [0, y, (from + to) / 2]);
  const { r, z } = PODIUM;
  strip(z + r + 2, 12.35, FLOOR + 0.025);
  // up the steps
  [[r + 1, r + 2, 0.28], [r, r + 1, 0.58]].forEach(([a, c, y]) => strip(z + a, z + c + 0.02, FLOOR + y + 0.02));
  for (const [q, y, h] of [[r + 2, 0, 0.3], [r + 1, 0.3, 0.3], [r, 0.6, 0.3]] as const) b.add(m, new THREE.BoxGeometry(w, h, 0.05, 40, 1, 1), paint, [0, FLOOR + y + h / 2, z + q + 0.02]);
  b.into(g);
  // golden posts with a red rope along both sides
  const p = new Build();
  const gold = mats.get('gold');
  const at = [5.4, 8.6, 11.8];
  for (const s of [-1, 1]) {
    for (const q of at) {
      p.add(gold, disc(0.3, 0.1, 0, 0.03, 14), GOLD, [s * 2.35, FLOOR, q]);
      p.add(gold, cyl(0.06, 0.05, 1.3, 12), GOLD, [s * 2.35, FLOOR + 0.7, q]);
      p.add(gold, ball(0.13, 16, 12), GOLD, [s * 2.35, FLOOR + 1.42, q]);
    }
    for (let i = 0; i < at.length - 1; i++) {
      const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(s * 2.35, FLOOR + 1.25, at[i]), new THREE.Vector3(s * 2.4, FLOOR + 0.45, (at[i] + at[i + 1]) / 2), new THREE.Vector3(s * 2.35, FLOOR + 1.25, at[i + 1]));
      p.add(m, new THREE.TubeGeometry(c, 16, 0.075, 10), RED);
    }
  }
  p.into(g);
  return g;
}

/** Where Kurt stands: a desk that says who it belongs to. */
export function desk(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const gloss = mats.get('gloss');
  const gold = mats.get('gold');
  b.add(gloss, disc(1.5, 0.22, 0, 0.05, 30), WHITE);
  b.add(gold, ring(1.48, 0.05, 60, 8), GOLD, [0, 0.21, 0], [PI / 2, 0, 0]);
  // (a trapezium: narrow at the bottom, like everything expensive)
  const front = plate((s) => {
    s.moveTo(-0.72, 0);
    s.lineTo(0.72, 0);
    s.lineTo(1.12, 1.62);
    s.lineTo(-1.12, 1.62);
    s.closePath();
  }, 0.5, 0.05);
  b.add(gloss, front, DEEP, [0, 0.24, 0.62]);
  b.add(gold, plate((s) => {
    s.moveTo(-0.62, 0.1);
    s.lineTo(0.62, 0.1);
    s.lineTo(0.96, 1.5);
    s.lineTo(-0.96, 1.5);
    s.closePath();
  }, 0.04, 0.02), GOLD, [0, 0.24, 0.92]);
  b.add(gloss, plate((s) => {
    s.moveTo(-0.55, 0.17);
    s.lineTo(0.55, 0.17);
    s.lineTo(0.87, 1.43);
    s.lineTo(-0.87, 1.43);
    s.closePath();
  }, 0.04, 0.02), RED, [0, 0.24, 0.95]);
  b.add(gold, lettering('K', { height: 0.86, depth: 0.12, bevel: 0.05 }), '#ffe0a0', [0, 0.62, 1.04]);
  b.add(gold, box(2.5, 0.14, 0.95, 0.06), GOLD, [0, 1.92, 0.58], [0.16, 0, 0]);
  // two microphones, although he only has one mouth
  for (const x of [-1, 1]) {
    b.add(gloss, cyl(0.022, 0.022, 0.5, 8), '#c9d2ea', [x * 0.78, 2.17, 0.74], [-0.3, 0, x * 0.5]);
    b.add(gloss, ball(0.09, 14, 10), '#20243a', [x * 0.66, 2.4, 0.67]);
  }
  b.into(g);
  g.position.copy(DESK);
  g.rotation.y = 0.42;
  return g;
}

/** The name of it all, in letters as tall as a parent, with bulbs along the bottom. */
export function title(mats: Mats, text = T.name): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('gold'), lettering(text, { height: 2.5, depth: 0.32, bevel: 0.06, gap: 0.05 }), (_x, y, _z, c) => c.set('#ffab38').lerp(new THREE.Color('#ffefb4'), Math.min(1, y / 2.5)));
  b.into(g);
  const wide = new THREE.Box3().setFromObject(g).max.x;
  const l = new Build();
  l.add(mats.get('gloss'), box(wide * 2 + 1.2, 0.3, 1.1, 0.12), DEEP, [0, -0.2, 0]);
  l.into(g);
  g.add(bulbs(string([[-wide - 0.4, -0.2, 0.6], [wide + 0.4, -0.2, 0.6]], 0.5), 0.1));
  return g;
}

/** A bow tie in gold, for somebody who has dressed up. */
export function bowTie(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const gold = mats.get('gold');
  for (const s of [-1, 1]) b.add(gold, new THREE.ConeGeometry(0.2, 0.42, 4, 1).rotateZ(PI / 2).rotateX(PI / 4), GOLD, [s * 0.2, 0, 0], [0, s > 0 ? 0 : PI, 0], [1, 1, 0.55]);
  b.add(gold, ball(0.09, 12, 10), GOLD);
  b.into(g);
  return g;
}
