import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, type TeamId } from '../../config.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, dome, pill, ring, taper, type V3 } from '../../figures/shapes.ts';
import { Rng, canvasTex } from '../kit.ts';
import { Build, box, stripes, type Mats } from '../worlds/kit.ts';
import type { Beam, DigSpot } from './hunt-dirt.ts';
import { coinGeometry } from './hunt-dirt.ts';
import { HOME_R } from './hunt-field.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: the treasures themselves. An ordinary chest, one with teeth and
//  legs that would rather not be carried anywhere, one with somebody on a
//  spring inside, and the enormous golden one – and the pile of gold in each
//  camp that they end up on.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;

export type LootKind = 'chest' | 'legs' | 'jack' | 'gold';
/** 'up' = on its way out of the hole, 'box' = it shakes and is about to open, 'beam' = Zorp has it, 'sky' = it's falling from the sky. */
export type LootState = 'off' | 'buried' | 'up' | 'rest' | 'held' | 'air' | 'run' | 'box' | 'beam' | 'sky' | 'home';

const GOLD = '#ffcb4d';
const GEMS = ['#ff2f57', '#24c8ff', '#33d17a', '#b05cff', '#ff8a2a'];

/** Half its length, and how high it is (with the lid closed). */
export const CHEST_X = 1.28;
export const CHEST_H = 1.75;

interface ChestModel {
  root: THREE.Group;
  /** Everything that's squashed when it lands. */
  body: THREE.Group;
  lid: THREE.Group;
  limbs: THREE.Group[];
  jack: THREE.Group | null;
}

/** Coins in a heap: the top of an open chest, or the pile in a camp. */
function coinHeap(b: Build, gold: THREE.Material, gloss: THREE.Material, rng: Rng, at: V3, rx: number, ry: number, rz: number, n: number, gems: number): void {
  b.add(gold, dome(1, Math.PI / 2, 26, 8), (x, y, z, c) => c.set('#e8a92c').multiplyScalar(0.75 + 0.35 * Math.sin(x * 23 + z * 17) * Math.cos(z * 21 - y * 9)), at, [0, 0, 0], [rx, ry, rz]);
  for (let i = 0; i < n; i++) {
    const a = rng.range(0, 6.28);
    const r = Math.sqrt(rng.next()) * 0.97;
    const h = Math.sqrt(Math.max(0, 1 - r * r));
    const lean = (1 - h) * 1.1;
    b.add(gold, coinGeometry(0.2, 0.06, 10, 'lying'), rng.chance(0.2) ? '#ffe08a' : GOLD, [at[0] + Math.cos(a) * r * rx, at[1] + h * ry + 0.02, at[2] + Math.sin(a) * r * rz], [Math.sin(a) * lean + rng.range(-0.4, 0.4), rng.range(0, 3), -Math.cos(a) * lean + rng.range(-0.4, 0.4)], rng.range(0.85, 1.15));
  }
  for (let i = 0; i < gems; i++) {
    const a = (i / gems) * 6.28 + rng.range(0, 0.7);
    const r = rng.range(0.2, 0.85);
    const h = Math.sqrt(1 - r * r);
    b.add(gloss, new THREE.OctahedronGeometry(0.19, 0), GEMS[i % GEMS.length], [at[0] + Math.cos(a) * r * rx, at[1] + h * ry + 0.08, at[2] + Math.sin(a) * r * rz], [rng.range(0, 3), rng.range(0, 3), 0], [1, 1.15, 1]);
  }
}

/** The lower part. */
function chestBody(b: Build, mats: Mats, kind: LootKind): void {
  const rich = kind === 'gold';
  const wood = rich ? mats.get('gloss') : mats.get('varnish', 0.7);
  const gold = mats.get('gold');
  const boards = rich ? ['#a3142c', '#b81a35', '#a3142c'] : ['#9a5a2c', '#b06a35', '#a56030'];
  for (let i = 0; i < 3; i++) b.add(wood, box(2.44, 0.345, 1.5, 0.05, 2), boards[i], [0, 0.17 + i * 0.35, 0]);
  for (const s of [-1, 1]) {
    b.add(gold, box(0.24, 1.07, 1.62, 0.05, 2), GOLD, [s * 0.74, 0.53, 0]);
    for (const z of [-1, 1]) {
      b.add(gold, box(0.2, 1.08, 0.2, 0.06, 2), '#f0b63a', [s * 1.17, 0.54, z * 0.7]);
      for (const y of [0.18, 0.53, 0.88]) b.add(gold, ball(0.055, 8, 6), '#ffe39a', [s * 0.74, y, z * 0.82]);
    }
    // a ring to take hold of at each end
    b.add(gold, box(0.08, 0.4, 0.5, 0.04, 1), '#f0b63a', [s * 1.25, 0.62, 0]);
    b.add(gold, ring(0.24, 0.06, 20, 8), GOLD, [s * 1.33, 0.52, 0], [0, Math.PI / 2, 0], [1, 1, 1]);
  }
  b.add(gold, box(2.52, 0.12, 0.12, 0.04, 1), '#f0b63a', [0, 1.02, 0.74]);
  b.add(gold, box(2.52, 0.12, 0.12, 0.04, 1), '#f0b63a', [0, 1.02, -0.74]);
  for (const s of [-1, 1]) b.add(gold, box(0.12, 0.12, 1.5, 0.04, 1), '#f0b63a', [s * 1.2, 1.02, 0]);
  coinHeap(b, gold, mats.get('gloss'), new Rng(kind.length * 7), [0, 0.98, 0], 1.12, 0.42, 0.66, rich ? 34 : 24, rich ? 9 : 5);
  if (rich) for (const x of [-0.32, 0.32]) for (const z of [-1, 1]) b.add(mats.get('gloss'), new THREE.OctahedronGeometry(0.2, 1), z * x > 0 ? '#24c8ff' : '#33d17a', [x, 0.5, z * 0.76], [0, 0, 0.78], [1, 1, 0.55]);
}

/** The lid, seen from its hinge at the back. */
function chestLid(b: Build, mats: Mats, kind: LootKind): void {
  const rich = kind === 'gold';
  const wood = rich ? mats.get('gloss') : mats.get('varnish', 0.7);
  const gold = mats.get('gold');
  const Z = 0.76;
  const boards = rich ? ['#a3142c', '#c01d3a'] : ['#a8642f', '#96562a'];
  const R = 0.72;
  const F = 0.86;
  for (let i = 0; i < 6; i++) {
    const a = ((i + 0.5) / 6) * Math.PI;
    b.add(wood, box(2.44, 0.13, 0.42, 0.04, 2), boards[i % 2], [0, 0.03 + Math.sin(a) * R * F, Z + Math.cos(a) * R], [Math.PI / 2 - a + (F - 1) * 0.0, 0, 0]);
  }
  // the ends, and red cloth inside
  for (const s of [-1, 1]) b.add(wood, new THREE.CylinderGeometry(R, R, 0.1, 30, 1, false, 0, Math.PI), boards[0], [s * 1.15, 0.03, Z], [0, 0, Math.PI / 2], [F, 1, 1]);
  b.add(mats.get('cloth', 0.6), new THREE.CylinderGeometry(R * 0.94, R * 0.94, 2.3, 26, 1, false, 0, Math.PI), '#7c1026', [0, 0.02, Z], [0, 0, Math.PI / 2], [F * 0.95, 1, 1]);
  for (const x of [-0.74, 0.74, -1.18, 1.18]) b.add(gold, new THREE.TorusGeometry(R + 0.06, 0.055, 8, 26, Math.PI), Math.abs(x) > 1 ? '#f0b63a' : GOLD, [x, 0.02, Z], [0, Math.PI / 2, 0], [1, F, 2.2]);
  for (const z of [0, 1]) b.add(gold, box(2.5, 0.1, 0.1, 0.03, 1), '#f0b63a', [0, 0.05, z * 2 * Z]);
  // the lock
  b.add(gold, box(0.5, 0.52, 0.12, 0.08, 2), '#ffdc7a', [0, -0.08, 2 * Z + 0.06]);
  b.add(mats.get('gloss'), cyl(0.075, 0.075, 0.05, 14), '#2a1608', [0, -0.02, 2 * Z + 0.12], [Math.PI / 2, 0, 0]);
  b.add(mats.get('gloss'), box(0.06, 0.18, 0.05, 0.02, 1), '#2a1608', [0, -0.13, 2 * Z + 0.12]);
  if (rich) crown(b, mats, [0, R * F + 0.06, Z]);
}

function crown(b: Build, mats: Mats, at: V3): void {
  const gold = mats.get('gold');
  b.add(gold, cyl(0.5, 0.54, 0.24, 26, true), GOLD, [at[0], at[1] + 0.12, at[2]]);
  b.add(gold, ring(0.52, 0.06, 26, 8), '#ffe39a', [at[0], at[1] + 0.03, at[2]], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    b.add(gold, cone(0.15, 0.42, 8), GOLD, [at[0] + Math.sin(a) * 0.52, at[1] + 0.42, at[2] + Math.cos(a) * 0.52]);
    b.add(mats.get('gloss'), ball(0.085, 10, 8), GEMS[i % 2 ? 0 : 1], [at[0] + Math.sin(a) * 0.52, at[1] + 0.68, at[2] + Math.cos(a) * 0.52]);
  }
}

/** Teeth, eyes, a tongue – and arms and legs that it has kept hidden. */
function monster(body: Build, lid: Build, mats: Mats): THREE.Group[] {
  const gloss = mats.get('gloss');
  for (let i = 0; i < 8; i++) {
    const x = (i - 3.5) * 0.3;
    lid.add(gloss, cone(0.11, 0.3, 8), '#fffbe8', [x, -0.13, 1.44], [Math.PI, 0, 0]);
    if (i < 7) body.add(gloss, cone(0.1, 0.26, 8), '#fffbe8', [x + 0.15, 1.17, 0.7]);
  }
  body.add(gloss, taper([[0, 1.1, 0.2], [0.05, 1.24, 0.7], [0.12, 1.02, 1.02], [0.16, 0.7, 1.08]], [0.2, 0.26, 0.24, 0.14], 10, 14), '#ff5b7f', [0, 0, 0], [0, 0, 0], [1.25, 1, 1]);
  for (const s of [-1, 1]) {
    lid.add(gloss, ball(0.33, 20, 16), '#ffffff', [s * 0.42, 0.72, 1.22]);
    lid.add(gloss, ball(0.15, 14, 10), '#18121c', [s * 0.38, 0.74, 1.47], [0, 0, 0], [1, 1.1, 0.7]);
    lid.add(gloss, ball(0.05, 8, 6), '#ffffff', [s * 0.38 + 0.05, 0.82, 1.56]);
    lid.add(gloss, taper([[s * 0.16, 1.14, 1.2], [s * 0.42, 1.24, 1.24], [s * 0.7, 1.1, 1.14]], [0.06, 0.09, 0.05], 8, 10), '#5b2d10');
  }
  const limbs: THREE.Group[] = [];
  for (const s of [-1, 1]) {
    // a leg with a red gym shoe
    const l = new Build();
    l.add(gloss, pill(0.12, 0.5, 10), '#ffe0c2', [0, -0.34, 0]);
    l.add(gloss, cyl(0.17, 0.16, 0.26, 14), '#ffffff', [0, -0.6, 0]);
    l.add(gloss, ring(0.165, 0.03, 16, 6), '#e5142c', [0, -0.56, 0], [Math.PI / 2, 0, 0]);
    l.add(gloss, ball(0.27, 18, 12), '#e5142c', [0, -0.8, 0.13], [0, 0, 0], [0.8, 0.62, 1.32]);
    l.add(gloss, box(0.44, 0.12, 0.76, 0.06, 2), '#ffffff', [0, -0.93, 0.13]);
    const g = new THREE.Group();
    g.position.set(s * 0.6, 0.1, 0);
    l.into(g);
    limbs.push(g);
  }
  for (const s of [-1, 1]) {
    // an arm with a white glove
    const a = new Build();
    a.add(gloss, pill(0.075, 0.62, 8), '#ffe0c2', [0, -0.36, 0]);
    a.add(gloss, ball(0.2, 14, 10), '#ffffff', [0, -0.82, 0]);
    for (let k = 0; k < 3; k++) a.add(gloss, pill(0.055, 0.14, 8), '#ffffff', [(k - 1) * 0.12, -1.02, 0], [0, 0, (k - 1) * 0.35]);
    const g = new THREE.Group();
    g.position.set(s * 1.3, 0.8, 0);
    a.into(g);
    limbs.push(g);
  }
  return limbs;
}

/** A spring with a robot's head on it. (Any likeness to the host is pure coincidence.) */
function jackInTheBox(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const spring = new THREE.Group();
  const b = new Build();
  const pts: V3[] = [];
  for (let i = 0; i <= 72; i++) {
    const a = (i / 72) * Math.PI * 2 * 6;
    pts.push([Math.cos(a) * 0.42, (i / 72) * 2, Math.sin(a) * 0.42]);
  }
  b.add(mats.get('metal'), taper(pts, [0.07, 0.07], 7, 150), '#d7dce8');
  b.into(spring);
  spring.name = 'spring';
  const head = new THREE.Group();
  const h = new Build();
  const gloss = mats.get('gloss');
  const glow = mats.get('glow');
  h.add(gloss, box(1.7, 1.25, 1.15, 0.34, 5), '#f4f7ff', [0, 0.65, 0]);
  h.add(gloss, box(1.36, 0.88, 0.2, 0.2, 4), '#0b1530', [0, 0.66, 0.52]);
  for (const s of [-1, 1]) {
    h.add(glow, ball(0.13, 14, 10), (_x, _y, _z, c) => c.set('#5cf3ff').multiplyScalar(1.5), [s * 0.3, 0.8, 0.61], [0, 0, 0], [1, 1.5, 0.3]);
    h.add(gloss, cyl(0.2, 0.2, 0.2, 16), '#ff4d8d', [s * 0.92, 0.65, 0], [0, 0, Math.PI / 2]);
  }
  h.add(glow, new THREE.TorusGeometry(0.27, 0.06, 8, 18, Math.PI), (_x, _y, _z, c) => c.set('#5cf3ff').multiplyScalar(1.5), [0, 0.56, 0.62], [Math.PI, 0, 0], [1.2, 0.8, 0.3]);
  // the party hat, crooked
  h.add(gloss, cone(0.46, 1.05, 22), stripes(['#ff4d8d', '#ffd23f', '#3ddcff'], 0.2), [0.24, 1.72, 0], [0, 0, -0.2]);
  h.add(mats.get('cloth', 0.5), ball(0.16, 12, 9), '#ffffff', [0.36, 2.28, 0]);
  h.into(head);
  head.name = 'head';
  g.add(spring, head);
  g.position.set(0, 0.95, 0);
  g.visible = false;
  return g;
}

/** Too small or too well hidden to throw a shadow. */
const trifle = (m: THREE.Material | THREE.Material[]): boolean => ['gloss', 'cloth'].includes((m as THREE.Material).name);

function makeChest(mats: Mats, kind: LootKind): ChestModel {
  const root = new THREE.Group();
  const body = new THREE.Group();
  const lid = new THREE.Group();
  lid.position.set(0, 1.04, -0.76);
  const b = new Build();
  const l = new Build();
  chestBody(b, mats, kind);
  chestLid(l, mats, kind);
  let limbs: THREE.Group[] = [];
  if (kind === 'legs') limbs = monster(b, l, mats);
  // (gems, the lining and the keyhole throw no shadow that anybody would miss)
  for (const m of [...b.into(body), ...l.into(lid)]) m.userData.noCast = kind !== 'gold' && kind !== 'legs' && trifle(m.material);
  body.add(lid, ...limbs);
  const jack = kind === 'jack' ? jackInTheBox(mats) : null;
  if (jack) body.add(jack);
  for (const x of limbs) x.visible = false;
  root.add(body);
  return { root, body, lid, limbs, jack };
}

// ───────────────────────────── a treasure in the game ─────────────────────────────

const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const e0 = new THREE.Euler();
const v0 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** What a treasure needs to know about whoever carries it. */
export interface Bearer {
  team: TeamId;
}

export class Loot<F extends Bearer = Bearer> {
  state: LootState = 'off';
  /** Seconds in this state. */
  t = 0;
  /** The middle of its bottom, its speed, and which way its lock points. */
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  readonly turn = new THREE.Quaternion();
  readonly spin = new THREE.Vector3();
  readonly model: ChestModel;
  site: DigSpot | null = null;
  /** Who has their hands on it. */
  by: F[] = [];
  /** Who had it last, and who sent it through the air. */
  last: TeamId | null = null;
  from: F | null = null;
  to: F | null = null;
  /** Where a throw is meant to land. */
  readonly aim = new THREE.Vector3();
  /** The difference between where it is and where it belongs in their hands (it swings into place). */
  readonly slip = new THREE.Vector3();
  /** When each team last dug for it. */
  readonly dug: Record<TeamId, number> = { kids: -9, adults: -9 };
  /** How it stands on a slope. */
  readonly lean = new THREE.Vector3(0, 1, 0);
  /** Seconds since anybody touched it. */
  alone = 0;
  /** Seconds before it can be caught again. */
  hot = 0;
  /** Seconds since it was buried (or since anybody was near). */
  waits = 0;
  /** Seconds it has been fought over (or lain about) since it came out of the ground. */
  age = 0;
  /** How far the lid is open (0–1). */
  open = 0;
  openTo = 0;
  squash = 0;
  squashV = 0;
  /** Trembles (0–1). */
  shiver = 0;
  size = 1;
  worth = 1;
  /** Running: how tired it is, and where it's headed. */
  tired = 0;
  face = 0;
  beam!: Beam;

  constructor(
    readonly kind: LootKind,
    mats: Mats,
  ) {
    this.model = makeChest(mats, kind);
    this.size = kind === 'gold' ? 1.62 : 1;
    this.worth = kind === 'legs' || kind === 'gold' ? 2 : 1;
    this.model.root.visible = false;
  }

  /** Somebody can take it. */
  get free(): boolean {
    return this.state === 'rest' || this.state === 'air';
  }
  /** One can see it. */
  get out(): boolean {
    return this.state !== 'off' && this.state !== 'buried' && this.state !== 'home';
  }

  set(state: LootState): void {
    this.state = state;
    this.t = 0;
    if (state !== 'held') this.by.length = 0;
    this.alone = 0;
    this.model.root.visible = this.out;
  }

  /** Send it through the air. */
  toss(vel: THREE.Vector3, spin = 1): void {
    this.set('air');
    this.vel.copy(vel);
    this.spin.set((Math.random() - 0.5) * 8 * spin + vel.z * 0.35 * spin, (Math.random() - 0.5) * 5 * spin, (Math.random() - 0.5) * 8 * spin - vel.x * 0.35 * spin);
  }

  /** The springs, the lid and the limbs, and the figure where the physics says it is. */
  place(dt: number, time: number): void {
    const { root, body, lid, limbs, jack } = this.model;
    if (!root.visible) return;
    this.squashV += (-this.squash * 300 - this.squashV * 13) * Math.min(dt, 0.033);
    this.squash = clamp(this.squash + this.squashV * dt, -0.45, 0.6);
    const q = this.squash;
    body.scale.set(1 + q * 0.5, 1 - q, 1 + q * 0.5);
    this.open += (this.openTo - this.open) * (1 - Math.exp(-dt * 12));
    lid.rotation.x = -this.open * 1.75 - Math.max(0, -q) * 0.7;
    const s = this.shiver;
    // it turns about its middle, not about its bottom
    const h = (CHEST_H / 2) * this.size;
    root.position.copy(this.pos).sub(v0.set(0, h, 0).applyQuaternion(this.turn));
    root.position.y += h;
    root.quaternion.copy(this.turn);
    if (s > 0.01) {
      root.position.x += Math.sin(time * 61) * 0.07 * s;
      root.position.z += Math.cos(time * 53) * 0.07 * s;
      root.quaternion.multiply(q0.setFromEuler(e0.set(0, Math.sin(time * 47) * 0.08 * s, Math.sin(time * 57) * 0.09 * s)));
      lid.rotation.x -= Math.abs(Math.sin(time * 31)) * 0.16 * s;
    }
    root.scale.setScalar(this.size);
    if (this.kind === 'legs') {
      const awake = this.state === 'run' || this.state === 'held' || this.state === 'box' || this.t < 1;
      const run = this.state === 'run' ? 1 : 0;
      for (const [i, l] of limbs.entries()) {
        l.visible = true;
        const side = i % 2 ? 1 : -1;
        if (i < 2) l.rotation.x = run ? Math.sin(time * 26 + (i ? Math.PI : 0)) * 1.15 : Math.sin(time * 15 + i * 2) * (awake ? 0.7 : 0.05);
        // arms up in panic
        else l.rotation.set(run ? Math.sin(time * 22 + i) * 0.5 : Math.sin(time * 11 + i * 3) * 0.3, 0, side * (run ? 2.55 + Math.sin(time * 19 + i * 2) * 0.35 : awake ? 1.5 + Math.sin(time * 13 + i) * 0.5 : 0.35));
      }
    }
    if (jack?.visible) {
      const up = smoothstep(this.t, 0, 0.12) * (1 + 0.32 * Math.sin(Math.max(0, this.t - 0.1) * 21) * Math.exp(-this.t * 3.2));
      const sp = jack.getObjectByName('spring')!;
      const head = jack.getObjectByName('head')!;
      sp.scale.set(1, Math.max(0.03, up * 1.35), 1);
      const lean = Math.sin(time * 9) * 0.16 * Math.exp(-this.t * 0.9);
      head.position.set(Math.sin(lean) * 2.4 * up, up * 2.65, 0);
      head.rotation.set(0, Math.sin(time * 3) * 0.4, -lean * 1.6);
      sp.rotation.z = -lean * 0.5;
    }
  }

  /** Put it on its bottom again, bit by bit. */
  upright(dt: number, speed = 9): void {
    q1.setFromUnitVectors(UP, this.lean).multiply(q0.setFromAxisAngle(UP, this.yaw));
    this.turn.slerp(q1, 1 - Math.exp(-dt * speed));
  }
  roll(dt: number): void {
    const a = this.spin.length() * dt;
    if (a > 1e-6) this.turn.premultiply(q0.setFromAxisAngle(v0.copy(this.spin).normalize(), a)).normalize();
  }
}

// ───────────────────────────── the pile in the camp ─────────────────────────────

/** A little chest with its lid open, for the pile: two pieces that all of them share. */
function trophyParts(mats: Mats): [THREE.Material, THREE.BufferGeometry][] {
  const g = new THREE.Group();
  const b = new Build();
  chestBody(b, mats, 'chest');
  b.at([0, 1.04, -0.76], [-1.75, 0, 0]);
  chestLid(b, mats, 'chest');
  const by = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const m of b.into(g)) {
    const mat = m.material as THREE.Material;
    by.set(mat, [...(by.get(mat) ?? []), m.geometry]);
  }
  return [...by].map(([mat, list]) => [mat, list.length > 1 ? mergeGeometries(list) : list[0]]);
}

/** Where the chests stand around the pile: x, z, turned, height. */
const PLACES: [number, number, number, number][] = [
  [-1.7, -2.3, 0.45, 0], [1.7, -2.3, -0.45, 0], [0, -3.0, 0, 0], [-2.9, -0.9, 0.95, 0], [2.9, -0.9, -0.95, 0], [-0.95, -2.95, 0.12, 1.72], [0.95, -2.95, -0.12, 1.72], [0, -2.95, 0, 3.4],
];

/** Everything in a camp that changes while they play: gold, chests, the flag. */
export class Hoard {
  readonly root = new THREE.Group();
  /** How much gold there is, and what one sees of it. */
  count = 0;
  private grown = 0;
  private growV = 0;
  private readonly pile = new THREE.Group();
  private readonly chests: THREE.InstancedMesh[] = [];
  private readonly pops: number[] = PLACES.map(() => 0);
  private readonly flag: THREE.Mesh;
  private readonly rest: Float32Array;
  /** The flag waves harder when there's something to celebrate. */
  joy = 0;
  private t = Math.random() * 9;
  private readonly m = new THREE.Matrix4();

  constructor(
    mats: Mats,
    readonly team: TeamId,
    /** What never moves goes in with the rest of the camp. */
    still: Build,
  ) {
    const color = CONFIG.teams[team].color;
    // gold in the middle of the carpet's back half
    const b = new Build();
    const rng = new Rng(team === 'kids' ? 21 : 22);
    coinHeap(b, mats.get('gold'), mats.get('gloss'), rng, [0, 0, 0], 1.75, 1.15, 1.35, 95, 13);
    for (let i = 0; i < 16; i++) {
      const a = rng.range(0, 6.28);
      const r = rng.range(1.02, 1.5);
      b.add(mats.get('gold'), coinGeometry(0.2, 0.06, 10, 'lying'), GOLD, [Math.cos(a) * 1.75 * r, 0.05, Math.sin(a) * 1.35 * r], [rng.range(-0.15, 0.15), 0, rng.range(-0.15, 0.15)]);
    }
    for (const m of b.into(this.pile)) m.userData.noCast = trifle(m.material);
    this.pile.position.set(0, 0.1, -1.1);
    this.pile.visible = false;
    this.root.add(this.pile);
    for (const [mat, geo] of trophyParts(mats)) {
      const im = new THREE.InstancedMesh(geo, mat, PLACES.length);
      im.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 2, -2.2), 5.4);
      this.m.makeScale(0, 0, 0);
      for (let i = 0; i < PLACES.length; i++) im.setMatrixAt(i, this.m);
      im.count = 0;
      im.visible = false;
      im.userData.noCast = trifle(mat);
      this.chests.push(im);
      this.root.add(im);
    }
    // the flag: a pirate, but a friendly one
    const geo = new THREE.PlaneGeometry(3.6, 2.3, 16, 8).translate(1.8, 0, 0);
    this.rest = Float32Array.from(geo.attributes.position.array);
    this.flag = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: flagTexture(color), roughness: 0.85, side: THREE.DoubleSide }));
    this.flag.position.set(3.55, 7.1, -7.2);
    // (all shadows are drawn with one and the same material, and it would hold on to the flag's picture for ever)
    this.flag.onBeforeShadow = (_r, _s, _c, _l, _g, depth) => void ((depth as THREE.MeshDepthMaterial).map = null);
    this.root.add(this.flag);
    still.add(mats.get('wood', 0.8), cyl(0.13, 0.09, 8.6, 10), '#b98350', [3.5, 4.2, -7.2]);
    still.add(mats.get('gold'), ball(0.2, 14, 10), GOLD, [3.5, 8.6, -7.2]);
    // the name over the door
    const cfg = CONFIG.teams[team];
    still.at([0, 3.15, -3.0], [-0.16, 0, 0.035]);
    still.add(mats.get('wood', 0.8), box(3.5, 0.92, 0.14, 0.06, 2), '#8a5a30');
    still.at();
    const face = new THREE.Mesh(new THREE.PlaneGeometry(3.36, 0.8), new THREE.MeshStandardMaterial({ map: signTexture(cfg.name.toUpperCase(), color), roughness: 0.7 }));
    face.position.z = 0.08;
    face.userData.noShadow = true;
    const sign = new THREE.Group();
    sign.add(face);
    sign.position.set(0, 3.15, -3.0);
    sign.rotation.set(-0.16, 0, 0.035);
    this.root.add(sign);
  }

  /** Where the next chest goes (in the camp's own directions). */
  next(out: THREE.Vector3): THREE.Vector3 {
    const [x, z, , y] = PLACES[Math.min(this.count, PLACES.length - 1)];
    return out.set(x, y + 0.1, z);
  }

  add(n: number): void {
    for (let i = 0; i < n; i++) {
      if (this.count < PLACES.length) this.pops[this.count] = 0.001;
      this.count++;
    }
    for (const c of this.chests) {
      c.count = Math.min(this.count, PLACES.length);
      c.visible = c.count > 0;
    }
    this.growV += 3.5;
    this.joy = 1;
  }

  update(dt: number): void {
    this.t += dt * (1 + this.joy * 1.6);
    this.joy = Math.max(0, this.joy - dt * 0.35);
    // the pile grows with a bounce
    const want = this.count ? 0.42 + 0.62 * (1 - Math.exp(-this.count * 0.42)) : 0;
    this.growV += ((want - this.grown) * 120 - this.growV * 11) * Math.min(dt, 0.033);
    this.grown = Math.max(0, this.grown + this.growV * dt);
    this.pile.visible = this.grown > 0.02;
    this.pile.scale.set(lerp(this.grown, 0.8, 0.25), Math.max(0.01, this.grown), lerp(this.grown, 0.8, 0.25));
    let dirty = false;
    PLACES.forEach(([x, z, rot, y], i) => {
      if (this.pops[i] <= 0 || this.pops[i] >= 1) return;
      this.pops[i] = Math.min(1, this.pops[i] + dt * 1.8);
      const k = this.pops[i];
      const s = 0.96 * (k < 1 ? 1 + Math.sin(k * 14) * 0.35 * (1 - k) - Math.pow(1 - k, 6) : 1);
      this.m.makeRotationY(rot).setPosition(x, y + 0.1, z).scale(v0.set(s, s * (1 + Math.sin(k * 16) * 0.25 * (1 - k)), s));
      for (const c of this.chests) c.setMatrixAt(i, this.m);
      dirty = true;
    });
    if (dirty) for (const c of this.chests) c.instanceMatrix.needsUpdate = true;
    const p = this.flag.geometry.attributes.position as THREE.BufferAttribute;
    const t = this.t * 4.2;
    for (let i = 0; i < p.count; i++) {
      const [x, y] = [this.rest[i * 3], this.rest[i * 3 + 1]];
      const k = x / 3.6;
      p.setXYZ(i, x * (1 - 0.05 * k), y - k * k * 0.32 + Math.sin(t * 0.6 + x) * 0.05 * k, (Math.sin(t - x * 2.1 + y * 0.4) * 0.34 + Math.sin(t * 1.7 - x * 3.3) * 0.1) * k);
    }
    p.needsUpdate = true;
    this.flag.geometry.computeVertexNormals();
  }
}

export const CAMP_REACH = HOME_R + 0.3;

/** The team's colour, and a face with an eyepatch over two crossed spades. */
function flagTexture(color: string): THREE.CanvasTexture {
  return canvasTex(512, 326, (g, w, h) => {
    g.fillStyle = color;
    g.fillRect(0, 0, w, h);
    g.fillStyle = 'rgba(255,255,255,.92)';
    g.fillRect(0, 14, w, 12);
    g.fillRect(0, h - 26, w, 12);
    g.translate(w / 2, h / 2 + 4);
    for (const s of [-1, 1]) {
      g.save();
      g.rotate(s * 0.95);
      g.fillStyle = '#fff6e2';
      g.strokeStyle = 'rgba(40,20,20,.35)';
      g.lineWidth = 3;
      g.beginPath();
      g.roundRect(-9, -138, 18, 250, 8);
      g.fill();
      g.stroke();
      g.beginPath();
      g.moveTo(-31, 84);
      g.lineTo(31, 84);
      g.quadraticCurveTo(33, 130, 0, 152);
      g.quadraticCurveTo(-33, 130, -31, 84);
      g.fill();
      g.stroke();
      g.beginPath();
      g.roundRect(-26, -150, 52, 17, 8);
      g.fill();
      g.stroke();
      g.restore();
    }
    g.fillStyle = '#fff6e2';
    g.strokeStyle = 'rgba(40,20,20,.35)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(0, -6, 84, 0, 7);
    g.fill();
    g.stroke();
    g.strokeStyle = '#2a1a22';
    g.fillStyle = '#2a1a22';
    g.lineWidth = 9;
    g.beginPath();
    g.moveTo(-80, -44);
    g.lineTo(74, -18);
    g.stroke();
    g.beginPath();
    g.ellipse(-30, -16, 25, 22, 0.1, 0, 7);
    g.fill();
    g.beginPath();
    g.ellipse(32, -12, 10, 15, 0, 0, 7);
    g.fill();
    g.beginPath();
    g.arc(4, 12, 40, 0.25, Math.PI - 0.35);
    g.stroke();
    // a gap in the teeth
    g.fillStyle = '#ffffff';
    g.lineWidth = 3;
    g.beginPath();
    g.rect(-6, 50, 18, 17);
    g.fill();
    g.stroke();
  });
}

function signTexture(name: string, color: string): THREE.CanvasTexture {
  return canvasTex(672, 160, (g, w, h) => {
    g.fillStyle = '#fff0d2';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = color;
    g.lineWidth = 14;
    g.strokeRect(12, 12, w - 24, h - 24);
    g.fillStyle = color;
    g.strokeStyle = 'rgba(40,18,10,.9)';
    g.lineJoin = 'round';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    let px = 100;
    do {
      g.font = `700 ${px}px ${FONT_FUN}`;
      px -= 4;
    } while (g.measureText(name).width > w - 80 && px > 30);
    g.lineWidth = 12;
    g.strokeText(name, w / 2, h / 2 + 6);
    g.fillText(name, w / 2, h / 2 + 6);
  });
}
