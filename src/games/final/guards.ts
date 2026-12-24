import * as THREE from 'three';
import { ball, cone, cyl, dome, ring, taper } from '../../figures/shapes.ts';
import { LittleKede } from '../boss/friend.ts';
import { box, Build, type Mats } from '../worlds/kit.ts';
import { ADULTS, KIDS } from './ice.ts';
import type { Rink } from './rink.ts';
import type { Guard, Team } from './sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE ONES IN THE GOAL. A snowman who doesn't move much, a penguin who saves
//  everything and then takes a bow, and the little monster from the boss fight,
//  who tells the ball about a very boring year until it falls asleep.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const COAL = '#1c1f2c';
const CARROT = '#ff8a2a';

/** What a guard looks like at a moment (the physics and the replay both have these). */
export interface GuardLook {
  x: number;
  z: number;
  vz: number;
  down: number;
  tired: number;
  act: number;
}

export interface GuardView {
  readonly root: THREE.Object3D;
  update(dt: number, g: GuardLook, ballX: number, ballZ: number): void;
  dispose?(): void;
}

const spring = (v: number, to: number, k: number, dt: number) => v + (to - v) * (1 - Math.exp(-k * dt));
const tone = (t: Team) => (t ? ADULTS : KIDS);

/** Three balls, a carrot, and a great deal of patience. */
export class SnowmanView implements GuardView {
  readonly root = new THREE.Group();
  private whole = new THREE.Group();
  private head = new THREE.Group();
  private arms: THREE.Group[] = [];
  private heap = new THREE.Group();
  private t = 0;
  private up = 1;
  private hop = 0;

  constructor(mats: Mats, team: Team) {
    const snow = mats.get('matte');
    const matte = mats.get('matte');
    const knit = mats.get('cloth', 0.42);
    const c = tone(team);
    const cool = (_x: number, y: number, _z: number, o: THREE.Color) => o.set('#ffffff').lerp(BLUE, 0.32 * (1 - Math.min(1, y / 2.4)));
    const b = new Build();
    b.add(snow, ball(0.92, 30, 22), cool, [0, 0.72, 0], [0, 0, 0], [1, 0.88, 1]);
    b.add(snow, ball(0.68, 28, 20), cool, [0, 1.72, 0.02], [0, 0, 0], [1, 0.92, 1]);
    for (let i = 0; i < 3; i++) b.add(matte, ball(0.085, 10, 8), COAL, [0, 1.42 + i * 0.27, 0.66 - Math.abs(i - 1) * 0.05]);
    // a scarf in the team's colour
    b.add(knit, ring(0.47, 0.13, 26, 10), c, [0, 2.17, 0.02], [PI / 2 + 0.06, 0, 0], [1, 1, 0.9]);
    b.add(knit, box(0.24, 0.72, 0.1, 0.05), c, [0.3, 1.85, 0.56], [-0.22, 0.4, 0.16]);
    b.into(this.whole);
    const h = new Build();
    h.add(snow, ball(0.52, 28, 20), '#ffffff', [0, 0.38, 0]);
    h.add(matte, cone(0.1, 0.62, 14), (_x, y, _z, o) => o.set(CARROT).multiplyScalar(0.82 + 0.3 * ((y * 9) % 1 > 0.5 ? 1 : 0.8)), [0.02, 0.36, 0.46], [PI / 2, 0, 0.12]);
    for (const x of [-1, 1]) {
      h.add(matte, ball(0.075, 10, 8), COAL, [x * 0.19, 0.52, 0.46]);
      h.add(matte, box(0.2, 0.05, 0.05, 0.02), COAL, [x * 0.2, 0.68, 0.43], [0, 0, x * -0.28]);
    }
    for (let i = -2; i <= 2; i++) h.add(matte, ball(0.045, 8, 6), COAL, [i * 0.1, 0.16 + i * i * 0.018, 0.47 - i * i * 0.012]);
    // the bucket was the only hat left
    h.add(mats.get('gloss'), cyl(0.36, 0.44, 0.52, 24), c, [0.05, 1.0, -0.06], [-0.08, 0, -0.16]);
    h.add(mats.get('gloss'), ring(0.4, 0.045, 24, 8), '#ffffff', [0.02, 0.78, -0.03], [PI / 2 - 0.08, 0.16, 0]);
    h.into(this.head);
    this.head.position.y = 2.18;
    this.whole.add(this.head);
    for (const x of [-1, 1]) {
      const g = new THREE.Group();
      const a = new Build();
      a.add(mats.get('wood', 1.6), taper([[0, 0, 0], [x * 0.5, 0.12, 0.05], [x * 0.98, 0.42, 0.05]], [0.06, 0.05, 0.035], 7, 8), '#6b4730');
      a.add(mats.get('wood', 1.6), taper([[x * 0.7, 0.22, 0.05], [x * 1.02, 0.18, 0.12]], [0.035, 0.02], 6, 4), '#6b4730');
      a.add(knit, ball(0.2, 14, 10), c, [x * 1.02, 0.5, 0.05], [0, 0, 0], [0.9, 1.15, 0.7]);
      a.into(g);
      g.position.set(x * 0.6, 1.85, 0.05);
      this.arms.push(g);
      this.whole.add(g);
    }
    // what's left of him after a super bump
    const r = new Build();
    r.add(snow, ball(1.0, 24, 14), cool, [0, 0.05, 0], [0, 0, 0], [1.25, 0.5, 1.1]);
    r.add(snow, ball(0.5, 18, 12), cool, [0.72, 0.16, 0.35], [0, 0, 0], [1, 0.7, 1]);
    r.add(matte, cone(0.1, 0.62, 12), CARROT, [-0.3, 0.6, 0.3], [-0.5, 0, 0.5]);
    r.add(mats.get('gloss'), cyl(0.36, 0.44, 0.52, 22), c, [0.3, 0.62, -0.1], [0.3, 0, 2.6]);
    r.into(this.heap);
    this.heap.visible = false;
    this.root.add(this.whole, this.heap);
    this.root.rotation.y = team ? -PI / 2 : PI / 2;
  }

  update(dt: number, g: GuardLook, bx: number, bz: number): void {
    this.t += dt;
    const down = g.down > 0;
    this.up = spring(this.up, down ? 0 : 1, down ? 26 : 5, dt);
    this.hop = Math.max(this.hop - dt * 2.4, g.act);
    this.root.position.set(g.x, 0, g.z);
    this.whole.visible = this.up > 0.06;
    this.heap.visible = this.up < 0.6;
    this.heap.scale.setScalar(Math.max(0.01, 1 - this.up));
    const pop = Math.sin(this.up * PI) * 0.12;
    this.whole.scale.set(1.02 + pop, Math.max(0.02, this.up) * (1.02 + Math.sin(this.t * 2) * 0.012), 1.02 + pop);
    this.whole.position.y = Math.abs(Math.sin(this.hop * PI)) * 0.35;
    // he does see everything
    const side = this.root.rotation.y;
    const a = Math.atan2(bx - g.x, bz - g.z) - side;
    this.head.rotation.y = spring(this.head.rotation.y, THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1, 1), 5, dt);
    this.head.rotation.z = Math.sin(this.t * 1.3) * 0.05;
    this.arms.forEach((m, i) => (m.rotation.z = (i ? 1 : -1) * (Math.sin(this.t * 1.7 + i) * 0.08 + this.hop * 0.9)));
  }
}
const BLUE = new THREE.Color('#9db8ff');

/** The best goalkeeper on the ice, and he knows it. */
export class PenguinView implements GuardView {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private head = new THREE.Group();
  private wings: THREE.Group[] = [];
  private feet: THREE.Group[] = [];
  private t = 0;
  private bow = 0;
  private leap = 0;
  private lean = 0;
  private down = 0;

  constructor(mats: Mats, team: Team) {
    const gloss = mats.get('gloss');
    const matte = mats.get('matte');
    const knit = mats.get('cloth', 0.42);
    const c = tone(team);
    const coat = (_x: number, y: number, z: number, o: THREE.Color) => {
      // a white shirt front, and a black coat
      const front = z - 0.32 - Math.abs(_x) * 0.55 + (y < 1.0 ? 0.12 : 0);
      o.set(front > 0 ? '#fbfaf5' : '#20263c');
    };
    const b = new Build();
    b.add(gloss, ball(0.72, 34, 26), coat, [0, 0.92, 0], [0, 0, 0], [0.98, 1.15, 0.92]);
    b.add(gloss, cone(0.24, 0.42, 14), '#20263c', [0, 0.36, -0.62], [-2.1, 0, 0]);
    // the shirt: number one, of course
    b.add(knit, ring(0.55, 0.12, 30, 10), c, [0, 1.52, 0.02], [PI / 2, 0, 0], [1, 1, 0.8]);
    b.add(knit, box(0.2, 0.62, 0.1, 0.05), c, [-0.26, 1.22, 0.62], [-0.05, -0.3, -0.12]);
    b.into(this.body);
    const h = new Build();
    h.add(gloss, ball(0.52, 30, 22), (x, y, z, o) => {
      // white cheeks
      const cheek = Math.hypot(Math.abs(x) - 0.2, y - 0.3) < 0.24 && z > 0.05;
      o.set(cheek ? '#fbfaf5' : '#20263c');
    }, [0, 0.34, 0]);
    h.add(matte, cone(0.17, 0.42, 18), '#ffb02e', [0, 0.24, 0.6], [PI / 2 + 0.06, 0, 0], [1.25, 1, 0.75]);
    for (const x of [-1, 1]) {
      h.add(gloss, ball(0.105, 14, 10), '#ffffff', [x * 0.19, 0.42, 0.43], [0, 0, 0], [1, 1.15, 0.6]);
      h.add(gloss, ball(0.06, 12, 8), '#10121c', [x * 0.175, 0.42, 0.5]);
      h.add(matte, box(0.22, 0.06, 0.06, 0.02), '#10121c', [x * 0.2, 0.58, 0.44], [0, 0, x * -0.3]);
    }
    // a knitted hat with a bobble
    h.add(knit, dome(0.5, PI * 0.46, 28, 12), (_x, y, _z, o) => o.set(Math.floor(y * 9) % 2 ? '#ffffff' : c), [0, 0.46, -0.03], [-0.16, 0, 0], [1.04, 1.06, 1.04]);
    h.add(knit, ring(0.5, 0.075, 28, 8), '#ffffff', [0, 0.5, 0], [PI / 2 - 0.16, 0, 0]);
    h.add(knit, ball(0.15, 14, 10), '#ffffff', [0, 1.02, -0.12]);
    h.into(this.head);
    this.head.position.set(0, 1.62, 0.04);
    this.body.add(this.head);
    for (const x of [-1, 1]) {
      const g = new THREE.Group();
      const a = new Build();
      a.add(gloss, ball(0.24, 18, 12), '#20263c', [x * 0.12, -0.36, 0], [0, 0, x * 0.16], [0.5, 1.75, 0.95]);
      // goalkeeper's gloves, two sizes too big
      a.add(mats.get('gloss'), ball(0.27, 18, 12), c, [x * 0.22, -0.78, 0.04], [0, 0, 0], [0.75, 1.05, 1]);
      a.add(mats.get('gloss'), ball(0.12, 12, 8), c, [x * 0.12, -0.68, 0.26]);
      a.add(mats.get('gloss'), ring(0.17, 0.05, 18, 8), '#ffffff', [x * 0.17, -0.57, 0.02], [PI / 2, 0, 0]);
      a.into(g);
      g.position.set(x * 0.62, 1.32, 0.05);
      this.wings.push(g);
      this.body.add(g);
      const f = new THREE.Group();
      const s = new Build();
      s.add(matte, ball(0.26, 16, 10), '#ffb02e', [0, 0.08, 0.16], [0, 0, 0], [0.9, 0.38, 1.3]);
      s.add(mats.get('gloss'), box(0.34, 0.5, 0.16, 0.07), (_x, y, _z, o) => o.set(Math.abs(y - 0.42) < 0.07 ? '#ffffff' : c), [0, 0.42, 0.3], [-0.12, 0, 0]);
      s.into(f);
      f.position.set(x * 0.32, 0, 0.12);
      this.feet.push(f);
      this.root.add(f);
    }
    this.root.add(this.body);
    this.root.rotation.y = team ? -PI / 2 : PI / 2;
    this.root.scale.setScalar(1.06);
  }

  update(dt: number, g: GuardLook, bx: number, bz: number): void {
    this.t += dt;
    const { t } = this;
    const bows = g.tired > 0.35 && g.down <= 0;
    this.bow = spring(this.bow, bows ? 0.55 + 0.45 * Math.sin((3 - g.tired) * 4.4 - 1.2) : 0, 9, dt);
    this.leap = Math.max(this.leap - dt * 2, g.act);
    this.down = spring(this.down, g.down > 0 ? 1 : 0, 10, dt);
    const way = this.root.rotation.y > 0 ? 1 : -1;
    this.lean = spring(this.lean, THREE.MathUtils.clamp(g.vz * 0.11 * way, -0.55, 0.55), 10, dt);
    this.root.position.set(g.x, 0, g.z);
    const walk = Math.min(1, Math.abs(g.vz) / 2.4);
    const step = t * 13;
    this.feet.forEach((f, i) => {
      f.position.y = Math.max(0, Math.sin(step + i * PI)) * 0.16 * walk + this.leap * 0.3;
      f.rotation.x = -Math.max(0, Math.sin(step + i * PI)) * 0.4 * walk;
    });
    this.body.position.y = Math.abs(Math.sin(step)) * 0.07 * walk + Math.sin(t * 2.6) * 0.012 + this.leap * 0.55 - this.down * 0.35;
    this.body.rotation.set(this.bow * 0.95 - this.down * 1.35, 0, this.lean + Math.sin(step) * 0.09 * walk);
    const a = Math.atan2(bx - g.x, bz - g.z) - this.root.rotation.y;
    this.head.rotation.y = spring(this.head.rotation.y, bows ? 0 : THREE.MathUtils.clamp(Math.atan2(Math.sin(a), Math.cos(a)), -1.1, 1.1), 9, dt);
    this.head.rotation.x = this.bow * 0.3;
    // ready: arms out. A save: arms up. A bow: one behind the back, one on the heart.
    this.wings.forEach((w, i) => {
      const x = i ? 1 : -1;
      const ready = 0.75 + Math.sin(t * 7 + i) * 0.08;
      w.rotation.set(bows ? (i ? 0.9 : -0.9) : 0, 0, x * (THREE.MathUtils.lerp(ready, 0.25, bows ? 1 : 0) + this.leap * 1.9 + this.down * 1.2));
    });
  }
}

/** KEDEZILLA, after the cure. Its slides live in the world, so it stands beside the deck and is told where to be. */
/**
 * The little monster was made to be nine metres tall: it consists of seventy
 * pieces, all with shadows. At this size nobody sees its knobs, its ventilation
 * holes or its claws – and its slides cover the rest.
 */
export function slim(k: LittleKede, claws = true): LittleKede {
  const size = k.root.scale.x;
  const at = new THREE.Vector3();
  k.root.updateMatrixWorld(true);
  k.root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (!m.isMesh) return;
    m.geometry.computeBoundingSphere();
    m.getWorldScale(at);
    const r = (m.geometry.boundingSphere!.radius * Math.max(at.x, at.y, at.z)) / size;
    m.castShadow = r > 7;
    const vent = m.geometry.type === 'BoxGeometry' && r < 3.5;
    const claw = m.geometry.type === 'BufferGeometry' && r > 1.6 && r < 2.3;
    // (the thin ends of its arms and its tail are all slide)
    const bone = m.geometry.type === 'CapsuleGeometry' && r < 4.3;
    // (when it's bigger one can read the stickers on it)
    const keep = m.geometry.type === 'IcosahedronGeometry' || (size > 0.1 && m.geometry.type === 'PlaneGeometry');
    if (vent || bone || (claw ? !claws : r < 1.75 && !keep)) m.visible = false;
  });
  return k;
}

/** … and when it leaves, it takes its stickers and its hat along. */
export function byeKede(k: LittleKede): void {
  k.root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    m?.map?.dispose();
    m?.emissiveMap?.dispose();
  });
  k.dispose();
}

export class KedeView implements GuardView {
  private readonly little: LittleKede;
  private t = 0;
  private talk = 0;
  private readonly at = new THREE.Vector3();

  constructor(world: THREE.Object3D, private readonly rink: Pick<Rink, 'toWorld'>, readonly team: Team, private readonly lift = 0, size = 0.08) {
    this.little = slim(new LittleKede(world, size));
    this.little.root.rotation.y = team ? -PI / 2 : PI / 2;
  }
  get root(): THREE.Object3D {
    return this.little.root;
  }
  update(dt: number, g: GuardLook): void {
    this.t += dt;
    this.talk = Math.max(0, this.talk - dt * 0.6, g.act);
    const k = this.little.kede;
    this.rink.toWorld(g.x, this.lift, g.z, this.at);
    this.little.root.position.copy(this.at);
    const nap = g.tired > 0 && this.talk < 0.2;
    const s = Math.sin(this.t * (nap ? 1.6 : 4));
    k.speed = 9;
    k.to.crouch = nap ? 5 + s : 1 + Math.abs(s) * 0.8;
    k.to.side = this.talk > 0 ? Math.sin(this.t * 9) * 0.16 : THREE.MathUtils.clamp(g.vz * 0.05, -0.2, 0.2);
    k.to.tilt = nap ? 0.35 : 0;
    // while it talks it shows a graph with its hands
    if (this.talk > 0) {
      k.hands[0].set(-10, 22 + Math.sin(this.t * 11) * 6, 10);
      k.hands[1].set(10, 22 - Math.sin(this.t * 11) * 6, 10);
    } else if (nap) {
      k.hands[0].set(-5, 8, 8);
      k.hands[1].set(5, 8, 8);
    } else {
      k.hands[0].set(-13, 15 + s * 2, 7);
      k.hands[1].set(13, 15 - s * 2, 7);
    }
    this.little.update(dt, null);
  }
  dispose(): void {
    byeKede(this.little);
  }
}

export function guardView(g: Guard, mats: Mats, world: THREE.Object3D, rink: Rink): GuardView {
  return g.kind === 'snowman' ? new SnowmanView(mats, g.team) : g.kind === 'keeper' ? new PenguinView(mats, g.team) : new KedeView(world, rink, g.team);
}
