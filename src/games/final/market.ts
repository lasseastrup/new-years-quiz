import * as THREE from 'three';
import { FINALE_TEKST } from '../../content/spil/finale.ts';
import { itemById, type UpgradeId } from '../../content/shop.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { formatPoints } from '../../engine/util.ts';
import { ball, cyl, plate, ring, star, turned } from '../../figures/shapes.ts';
import { Stall } from '../../scenes/stall.ts';
import { LittleKede } from '../boss/friend.ts';
import { canvasTex, merge } from '../kit.ts';
import { box, Build, type Mats } from '../worlds/kit.ts';
import { BULBS, bulbs, type Lamp, shaft, string } from './bulbs.ts';
import { carMaterials, type CarLook, CarView } from './cars.ts';
import { Crowd, type Seat } from './crowd.ts';
import { byeKede, type GuardLook, type GuardView, KedeView, PenguinView, slim, SnowmanView } from './guards.ts';
import { ADULTS, KIDS } from './ice.ts';
import { Goal, goalMaterials } from './rink.ts';
import { ware, type Ware } from './wares.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE MARKET PLACE IN FRONT OF THE STADIUM. Kurt's stall in the middle (this
//  time with bolts in the ground), everything he sells on two shelves, and on
//  each side a team's garage: two cars on a turntable, and their goal behind
//  them. At the back the stadium itself, seen from the street: tall windows
//  with a crowd that can't wait, two gates, and those without a ticket sitting
//  in a row on the wall.
//
//  World units: the ground is y = 0, the viewers look from +z, the stall is
//  in the middle.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const T = FINALE_TEKST.shop;
const CREAM = '#fff0d2';
const GOLD = '#ffc53d';
const TONE = [KIDS, ADULTS] as const;
const FLAT: CarLook = { x: 0, y: 0, z: 0, vx: 0, vz: 0, yaw: 0, charge: 0, dash: 0, power: 0, stun: 0, frozen: 0, magnet: 0, airborne: false };

/** Where a team has its things (the kids to the left). */
export const GARAGE = { x: 8.5, r: 2.95, y: 0.5 } as const;
/** The stand behind it, with the team's goal on it. */
const STAGE = { z: -5.6, y: 2.05 } as const;
const SMALL = 0.62;
/** The little monster on the shelf (any bigger, and it stands in front of the bell). */
const TINY = 0.0235;
/** Kurt's place behind the counter. */
export const TILL = new THREE.Vector3(0, 0.6, -1.75);

// ───────────────────────────── the goods ─────────────────────────────

const ROWS = [
  { y: 2.36, z: 0.4 },
  { y: 0.74, z: 2.05 },
] as const;
/** Where the arrow over it hangs. */
const TOP: Record<UpgradeId, number> = { turbo: 3.95, big: 3.95, plough: 3.35, cannon: 3.6, freeze: 3.7, magnet: 3.65, snowman: 2.35, keeper: 2.2, kede: 2.35, biggoal: 1.95, hat: 1.95 };
/** What a thing looks like on the shelf, how it's turned, and how big. */
const SHOWN: Partial<Record<UpgradeId, { as: Ware; turn: [number, number, number]; size: number; up: number }>> = {
  turbo: { as: 'rocket', turn: [-PI / 2 + 0.12, 0, 0.16], size: 0.92, up: 0.5 },
  big: { as: 'pump', turn: [0, 0.4, 0], size: 1, up: 0 },
  plough: { as: 'plough', turn: [0.1, 0, 0], size: 0.5, up: 0.24 },
  cannon: { as: 'cannon', turn: [-0.2, 0.7, 0], size: 1.12, up: 0.36 },
  freeze: { as: 'freeze', turn: [-0.12, 0.8, 0], size: 1.12, up: 0.4 },
  magnet: { as: 'magnet', turn: [-0.9, 0, 0], size: 1.18, up: 0.36 },
  biggoal: { as: 'minigoal', turn: [0, 0, 0], size: 1.12, up: 0.36 },
  hat: { as: 'hat', turn: [0.12, 0, 0.08], size: 1.12, up: 0.08 },
};

export class Place {
  /** Stands on the shelf; what's in it gets lifted, turned and squeezed. */
  readonly root = new THREE.Group();
  readonly thing = new THREE.Group();
  /** Moves by itself (the ones who are for sale as goalkeepers). */
  live: ((dt: number, t: number, k: number) => void) | null = null;
  private lift = 0;
  private liftV = 0;
  private turn = 0;
  private pop = 1;
  private popV = 0;
  /** How many are looking at it. */
  eyes = 0;
  readonly badges: THREE.Mesh[] = [];

  constructor(
    readonly id: UpgradeId | 'bell',
    readonly row: 0 | 1,
    readonly x: number,
  ) {
    const r = ROWS[row];
    this.root.position.set(x, r.y, r.z);
    this.root.add(this.thing);
  }
  /** Taken from the shelf: the next one comes up from under the counter. */
  restock(): void {
    this.pop = 0;
    this.popV = 0;
  }
  nudge(k = 1): void {
    this.popV += 7 * k;
  }
  update(dt: number, t: number): void {
    const n = Math.max(1, Math.ceil(dt * 120));
    const h = dt / n;
    const want = this.eyes ? 1 : 0;
    for (let i = 0; i < n; i++) {
      this.liftV += ((want - this.lift) * 160 - this.liftV * 13) * h;
      this.lift += this.liftV * h;
      this.popV += ((1 - this.pop) * 210 - this.popV * 12) * h;
      this.pop += this.popV * h;
    }
    const k = this.lift;
    const s = Math.max(0.01, this.pop) * (1 + k * 0.2);
    this.thing.scale.setScalar(s);
    if (this.live) {
      this.thing.position.y = 0.05 * k;
      this.live(dt, t, k);
      return;
    }
    this.thing.position.y = k * (0.2 + Math.sin(t * 3.4) * 0.05);
    // whoever is looked at shows itself from all sides
    if (this.eyes) this.turn += dt * 1.7;
    else {
      const back = Math.round(this.turn / (PI * 2)) * PI * 2;
      this.turn += (back - this.turn) * (1 - Math.exp(-dt * 6));
    }
    this.thing.rotation.y = this.turn + Math.sin(t * 0.9 + this.x) * 0.16 * (1 - k);
  }
}

// ───────────────────────────── a team's garage ─────────────────────────────

export interface Bought {
  turbo: boolean;
  big: boolean;
  plough: boolean;
  hat: boolean;
  gear: ('cannon' | 'freeze' | 'magnet')[];
}

export class Garage {
  readonly root = new THREE.Group();
  /** Turns a little to and fro, with both cars on it. */
  readonly plate = new THREE.Group();
  readonly cars: [CarView, CarView];
  readonly looks: [CarLook, CarLook] = [{ ...FLAT }, { ...FLAT }];
  readonly goal: Goal;
  private readonly end = new THREE.Group();
  readonly guards = new Map<UpgradeId, { view: GuardView; look: GuardLook; k: number; want: number; from: THREE.Vector3 | null; flyT: number }>();
  /** How wide its goal is (the other team can do something about that). */
  half = 3.3;
  /** The cars are on their way: the shop decides where they are. */
  gone = false;
  private t = 0;

  constructor(
    readonly team: 0 | 1,
    mats: Mats,
    parts: ReturnType<typeof carMaterials>,
    goals: ReturnType<typeof goalMaterials>,
    world: THREE.Object3D,
  ) {
    const s = team ? 1 : -1;
    const tone = TONE[team];
    this.root.position.set(s * GARAGE.x, 0, 0);
    const gloss = mats.get('gloss');
    const wood = mats.get('wood', 1.6);

    // the turntable: striped edge, planks on top, a star in the team's colour
    const { r, y } = GARAGE;
    const b = new Build();
    b.add(gloss, turned([[0, 0], [r + 0.22, 0], [r + 0.24, 0.1], [r + 0.1, 0.16], [r, 0.18]], 56), '#2b2466');
    b.add(gloss, new THREE.CylinderGeometry(r - 0.02, r, y - 0.2, 72, 1, true).translate(0, y / 2 + 0.06, 0), (x, _y, z, c) => c.set(Math.floor((Math.atan2(z, x) / PI) * 14 + 40) % 2 ? tone : CREAM));
    b.add(gloss, ring(r - 0.04, 0.09, 72, 10), GOLD, [0, y - 0.03, 0], [PI / 2, 0, 0]);
    b.into(this.root);
    const p = new Build();
    p.add(wood, new THREE.CylinderGeometry(r - 0.1, r - 0.1, 0.1, 64), (x, _y, _z, c) => c.set(Math.floor((x + 20) * 2.1) % 2 ? '#8f6042' : '#7d5136'), [0, y - 0.05, 0]);
    p.add(gloss, plate((q) => star(q, 1.62, 0.5), 0.03, 0.012), tone, [0, y + 0.005, 0], [-PI / 2, 0, 0]);
    p.into(this.plate);
    this.root.add(this.plate);
    const rim: Lamp[] = [];
    for (let i = 0; i < 44; i++) {
      const a = (i / 44) * PI * 2;
      rim.push({ x: Math.cos(a) * (r + 0.17), y: 0.2, z: Math.sin(a) * (r + 0.17), n: i, color: i % 2 ? '#fff2cc' : tone });
    }
    this.root.add(bulbs(rim, 0.075));

    this.cars = [0, 1].map((slot) => new CarView(mats, slot * 2 + team, parts.rubber, parts.glass, parts.beam)) as [CarView, CarView];
    for (const c of this.cars) this.plate.add(c.root);

    // the stand with their goal: that's where goalkeepers go
    const st = new Build();
    st.add(wood, box(7.4, STAGE.y, 3.6, 0.1), (x, yy, _z, c) => c.set(Math.floor((x + 40) * 1.5) % 2 ? '#8a5a3c' : '#7b4e33').multiplyScalar(yy > STAGE.y - 0.1 ? 1.1 : 0.75), [0, STAGE.y / 2, STAGE.z]);
    st.add(gloss, box(7.6, 0.3, 0.16, 0.06), tone, [0, STAGE.y - 0.16, STAGE.z + 1.8]);
    // a red carpet for whoever gets the job
    st.add(mats.get('cloth', 0.42), box(3.9, 0.05, 1.7, 0.02), team ? '#24439c' : '#c4541a', [0, STAGE.y + 0.02, STAGE.z + 0.9]);
    st.into(this.root);
    this.goal = new Goal(mats, goals.net, tone, goals.beam);
    this.goal.root.rotation.y = team ? 0 : PI;
    this.end.add(this.goal.root);
    this.end.scale.setScalar(SMALL);
    this.end.position.set(0, STAGE.y, STAGE.z + 0.35);
    // (at the rink the goals stand at the ends; here they look at us)
    this.end.rotation.y = team ? PI / 2 : -PI / 2;
    this.root.add(this.end);

    // the goalkeepers are ready behind the curtain
    const at = (id: UpgradeId, view: GuardView, z: number) => {
      view.root.visible = false;
      this.guards.set(id, { view, look: { x: s * -1.15, z, vz: 0, down: 0, tired: 0, act: 0 }, k: 0, want: 0, from: null, flyT: 1 });
    };
    const snow = new SnowmanView(mats, team);
    const bird = new PenguinView(mats, team);
    this.end.add(snow.root, bird.root);
    at('snowman', snow, -2.1);
    at('keeper', bird, 0);
    this.kedeAt = (g: number, out: THREE.Vector3) => out.set(this.root.position.x + g * SMALL, STAGE.y, STAGE.z + 1.1);
    const kede = new KedeView(world, { toWorld: (_x, _y, z, out) => this.kedeAt(z * (team ? -1 : 1) * -1, out) }, team, 0, 0.05);
    kede.root.rotation.y = 0;
    at('kede', kede, 2.15);
  }
  private readonly kedeAt: (g: number, out: THREE.Vector3) => THREE.Vector3;

  /** The middle of what somebody buys something for. */
  target(what: 'cars' | 'goal', out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.root.position.x, what === 'cars' ? 2.2 : STAGE.y + 1.2, what === 'cars' ? 0.2 : STAGE.z + 0.8);
  }

  /** Everything the team has, on the cars. With more than one thing for B they get one each. */
  dress(b: Bought, now = false): void {
    this.cars.forEach((c, slot) => c.dress({ turbo: b.turbo, big: b.big, plough: b.plough, hat: b.hat, gear: b.gear.length ? b.gear[slot % b.gear.length] : 'horn' }, now));
  }
  /** Somebody gets the job (it comes flying from `from`, or it's just there), or loses it again. */
  hire(id: UpgradeId, on: boolean, from: THREE.Vector3 | null = null): void {
    const g = this.guards.get(id);
    if (!g) return;
    g.want = on ? 1 : 0;
    g.from = on && from ? from.clone() : null;
    g.flyT = g.from ? 0 : 1;
    if (on && !from) g.k = 1;
  }

  update(dt: number, eyes: THREE.Vector3): void {
    this.t += dt;
    const { t } = this;
    this.goal.update(dt, this.half, t);
    if (!this.gone) {
      this.plate.rotation.y = Math.sin(t * 0.42 + this.team * 1.4) * 0.5 - (this.team ? 0.12 : -0.12);
      this.looks.forEach((l, i) => {
        const wide = 0.16 + 1.18 * this.cars[i].grow;
        l.x = (i ? 1 : -1) * wide;
        l.y = GARAGE.y;
        l.z = 0.1;
        l.yaw = (i ? 1 : -1) * 0.2;
      });
    }
    this.cars.forEach((c, i) => {
      // (the drivers look at the counter, whichever way the plate has turned)
      c.eyes.copy(eyes).sub(this.root.position).applyAxisAngle(UP, -this.plate.rotation.y);
      c.update(dt, this.looks[i]);
    });
    for (const [id, g] of this.guards) {
      g.k += (g.want - g.k) * (1 - Math.exp(-dt * (g.want ? 9 : 14)));
      const on = g.k > 0.03;
      g.view.root.visible = on;
      if (!on) continue;
      const pop = g.want ? 1 + Math.sin(Math.min(1, g.k) * PI) * 0.16 : g.k;
      if (g.flyT < 1) g.flyT = Math.min(1, g.flyT + dt / 0.75);
      g.look.act = Math.max(0, g.look.act - dt * 1.4);
      g.view.update(dt, g.look, 0, 40);
      // … it jumps down from the shelf, and is bigger when it gets here
      const size = id === 'kede' ? 0.05 : id === 'keeper' ? 1.06 : 1;
      const r = g.view.root;
      r.scale.setScalar(size * pop * (g.from ? THREE.MathUtils.lerp(0.55, 1, g.flyT) : 1));
      if (g.from && g.flyT < 1) {
        const q = g.flyT;
        const to = r.position.clone();
        const a = id === 'kede' ? g.from.clone() : this.end.worldToLocal(g.from.clone());
        r.position.lerpVectors(a, to, q);
        r.position.y += Math.sin(q * PI) * (id === 'kede' ? 3 : 3 / SMALL);
      }
    }
  }

  cheer(id: UpgradeId): void {
    const g = this.guards.get(id);
    if (g) g.look.act = 1;
  }

  dispose(): void {
    for (const c of this.cars) c.dispose();
    for (const g of this.guards.values()) g.view.dispose?.();
  }
}
const UP = new THREE.Vector3(0, 1, 0);

// ───────────────────────────── screws ─────────────────────────────

/** Bolts that come flying from all sides and screw themselves in. */
class Bolts {
  readonly mesh: THREE.InstancedMesh;
  private readonly list: { a: THREE.Vector3; to: THREE.Vector3; t: number; secs: number; spin: number; done: boolean }[] = [];
  private next = 0;
  /** One has gone in. */
  onIn: (at: THREE.Vector3) => void = () => {};
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly q2 = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly d = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(mats: Mats, private readonly max = 40) {
    const b = new Build();
    // (head at the top, the point at the bottom: it goes in along −y)
    b.add(mats.get('gloss'), new THREE.CylinderGeometry(0.17, 0.17, 0.13, 6).translate(0, 0.2, 0), '#ffd23f');
    b.add(mats.get('gloss'), turned([[0, -0.3], [0.05, -0.22], [0.09, -0.15], [0.055, -0.1], [0.09, -0.04], [0.055, 0.01], [0.09, 0.07], [0.055, 0.13]], 12), '#e8edf8');
    const g = new THREE.Group();
    const part = b.into(g)[0];
    this.mesh = new THREE.InstancedMesh(part.geometry, part.material as THREE.Material, max);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noShadow = true;
    this.mesh.visible = false;
    for (let i = 0; i < max; i++) this.list.push({ a: new THREE.Vector3(), to: new THREE.Vector3(), t: 9, secs: 1, spin: 0, done: true });
  }

  /** `n` of them, into the thing at `at` (about `wide` across). */
  fly(at: THREE.Vector3, wide: number, n: number): void {
    for (let i = 0; i < n; i++) {
      const o = this.list[this.next++ % this.max];
      const a = (i / n) * PI * 2 + Math.random() * 0.5;
      const far = 2.1 + Math.random() * 1.2;
      o.to.set(at.x + Math.sin(a) * wide * (0.35 + Math.random() * 0.45), at.y + (Math.random() - 0.4) * 0.6, at.z + Math.cos(a) * wide * 0.5 + 0.3);
      o.a.set(at.x + Math.sin(a) * far, at.y + 1.2 + Math.random() * 1.8, at.z + Math.cos(a) * far * 0.6 + 1);
      o.t = -i * 0.05;
      o.secs = 0.62 + Math.random() * 0.2;
      o.spin = 26 + Math.random() * 14;
      o.done = false;
    }
    this.mesh.visible = true;
  }
  update(dt: number): void {
    if (!this.mesh.visible) return;
    let busy = false;
    this.list.forEach((o, i) => {
      if (!o.done) {
        o.t += dt;
        if (o.t >= o.secs) {
          o.done = true;
          this.onIn(o.to);
        } else busy = true;
      }
      if (o.done || o.t < 0) {
        this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
        return;
      }
      const k = o.t / o.secs;
      const e = k * k * (3 - 2 * k);
      // a spiral that gets narrower
      const w = (1 - e) * 1.1;
      this.p.lerpVectors(o.a, o.to, e);
      this.p.x += Math.sin(k * 9 + i) * w * 0.6;
      this.p.y += Math.sin(k * PI) * 0.5;
      this.p.z += Math.cos(k * 9 + i) * w * 0.4;
      this.d.copy(o.to).sub(o.a).normalize().negate();
      this.q.setFromUnitVectors(UP, this.d).multiply(this.q2.setFromAxisAngle(UP, o.t * o.spin));
      this.mesh.setMatrixAt(i, this.m.compose(this.p, this.q, this.s.setScalar(Math.min(1, k * 6) * 1.25)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!busy) this.mesh.visible = false;
  }
}

// ───────────────────────────── the place itself ─────────────────────────────

/** The stadium from the street: a part of a circle, bulging towards us. */
const WALL = { r: 34, z: -50, h: 8.2 } as const;
const onWall = (a: number, out = 0): [number, number] => [Math.sin(a) * (WALL.r + out), WALL.z + Math.cos(a) * (WALL.r + out)];
/** Where the two gates are (radians round the wall). */
const GATE = 0.46;

export class Market {
  readonly root = new THREE.Group();
  readonly stall = new Stall();
  readonly places: Place[] = [];
  readonly garages: [Garage, Garage];
  readonly bolts: Bolts;
  readonly crowd: Crowd;
  /** A lamp over each garage (at the end they stand in the gates instead: a new lamp would mean new shaders for everything). */
  readonly lamps: [THREE.PointLight, THREE.PointLight];
  /** The roller door in front of Kurt: 0 = shut, 1 = up. */
  door = 0;
  /** The gates to the stadium, 0–1. */
  gate = 0;
  /** The arrows that say who's looking at what. */
  readonly arrows: [THREE.Group, THREE.Group];
  private readonly rings: [THREE.Mesh, THREE.Mesh];
  private readonly shutter: { cloth: THREE.Mesh; bar: THREE.Object3D; roll: THREE.Object3D; map: THREE.Texture };
  private readonly leaves: THREE.Group[] = [];
  private readonly glare: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly beams: { mesh: THREE.Mesh; mat: THREE.ShaderMaterial };
  private readonly windows = { uTime: { value: 0 }, uMap: { value: null as THREE.Texture | null }, uJoy: { value: 0 } };
  private readonly little: LittleKede | null;
  private readonly textures: THREE.Texture[] = [];
  private readonly parts = carMaterials();
  private readonly ends = goalMaterials();
  private readonly at: [Place | null, Place | null] = [null, null];
  private readonly spot = [new THREE.Vector3(), new THREE.Vector3()];
  private t = 0;

  constructor(private readonly mats: Mats, world: THREE.Object3D, goods: UpgradeId[]) {
    this.root.add(this.stall.root);
    // (what usually stands on the counter has to make room for the real things)
    this.stall.root.children.slice(5, 9).forEach((o) => (o.visible = false));
    this.shelves(goods);
    const with_ = goods.includes('kede');
    this.little = with_ ? slim(new LittleKede(world, TINY), false) : null;
    if (this.little) {
      const { little } = this;
      const p = this.places.find((o) => o.id === 'kede')!;
      p.live = (dt, t, k) => {
        this.root.updateWorldMatrix(true, false);
        little.root.position.copy(p.root.position);
        little.root.position.y += p.thing.position.y;
        little.root.scale.setScalar(TINY * p.thing.scale.x);
        const d = little.kede;
        d.speed = 10;
        d.to.side = Math.sin(t * 2.2) * (0.06 + k * 0.16);
        d.to.crouch = 1 + Math.abs(Math.sin(t * (2.2 + k * 3))) * (1 + k * 3);
        d.to.tilt = Math.sin(t * 1.3) * 0.14;
        // "me! me! me!"
        if (k > 0.4) {
          d.hands[0].set(-9, 30 + Math.sin(t * 14) * 4, 6);
          d.hands[1].set(9, 30 - Math.sin(t * 14) * 4, 6);
        } else {
          d.hands[0].set(-9, 13, 9);
          d.hands[1].set(9, 13, 9);
        }
        little.update(dt, null);
      };
    }
    this.garages = [new Garage(0, mats, this.parts, this.ends, world), new Garage(1, mats, this.parts, this.ends, world)];
    this.root.add(this.garages[0].root, this.garages[1].root);
    this.bolts = new Bolts(mats);
    this.root.add(this.bolts.mesh);
    this.shutter = this.roller();
    this.facade();
    this.beams = this.gates();
    this.crowd = new Crowd(this.fence());
    this.crowd.base = 0.18;
    this.crowd.lit = 0.55;
    this.root.add(this.crowd.root);
    this.lamps = [-1, 1].map((s) => {
      const l = new THREE.PointLight('#ffdcae', 34, 16, 1.25);
      l.position.set(s * (GARAGE.x - 0.6), 6.4, 4.6);
      this.root.add(l);
      return l;
    }) as [THREE.PointLight, THREE.PointLight];
    this.arrows = [this.arrow(0), this.arrow(1)];
    this.rings = [this.halo(0), this.halo(1)];
    this.lights();
  }

  // ── what Kurt sells ──

  private shelves(goods: UpgradeId[]): void {
    const { mats } = this;
    const gloss = mats.get('gloss');
    const cloth = mats.get('cloth', 0.42);
    const upper = goods.filter((g) => ['turbo', 'big', 'plough', 'cannon', 'freeze', 'magnet'].includes(g));
    const lower = goods.filter((g) => !upper.includes(g));
    // the middle of the counter is Kurt's (and the bell's)
    upper.forEach((id, i) => this.place(id, 0, (i < 3 ? -4.17 : 1.45) + (i % 3) * 1.36));
    lower.forEach((id, i) => this.place(id, 1, (i - (lower.length - 1) / 2) * 1.75));
    const b = new Build();
    // a velvet step on the counter
    b.add(cloth, box(10.0, 0.5, 1.15, 0.07), (_x, y, _z, c) => c.set('#6a2bb8').multiplyScalar(y > 2.28 ? 1.15 : 0.7), [0, 2.1, 0.4]);
    b.add(gloss, box(10.1, 0.07, 0.08, 0.03), GOLD, [0, 2.33, 1.0]);
    // … and a long step in front of it
    b.add(cloth, box(10.1, 0.12, 1.5, 0.05), '#d4275c', [0, 0.69, 2.05]);
    b.add(gloss, box(9.9, 0.62, 1.36, 0.08), (x, _y, _z, c) => c.set(Math.floor((x + 40.45) / 0.9) % 2 ? '#1fa596' : '#128072'), [0, 0.33, 2.05]);
    b.add(gloss, box(10.2, 0.07, 0.08, 0.03), GOLD, [0, 0.68, 2.8]);
    // a small round stand under everything
    for (const p of this.places) if (p.id !== 'bell') b.add(gloss, turned([[0, -0.03], [0.6, -0.03], [0.62, 0.02], [0.56, 0.05], [0, 0.05]], 36), '#fff4dc', [p.x, ROWS[p.row].y - 0.01, ROWS[p.row].z]);
    b.into(this.root);

    // the bell in front of Kurt: whoever rings it has finished shopping
    const bell = this.place('bell', 0, 0);
    // (not so big that it covers his smile)
    const g = new Build().at([0, 0, 0], [0, 0, 0], 0.8);
    g.add(gloss, turned([[0, 0], [0.62, 0], [0.64, 0.07], [0.55, 0.13], [0, 0.13]], 36), '#2a1050');
    g.add(gloss, turned([[0.54, 0.16], [0.56, 0.2], [0.53, 0.25], [0.5, 0.36], [0.38, 0.55], [0.2, 0.66], [0, 0.69]], 40), (_x, y, _z, c) => c.set(y < 0.25 ? '#ffd65a' : '#e07a00').lerp(LIGHTER, THREE.MathUtils.clamp((y - 0.25) * 1.5, 0, 0.8)));
    g.add(gloss, cyl(0.05, 0.05, 0.16, 12), '#e8edf8', [0, 0.74, 0]);
    g.add(gloss, ball(0.13, 18, 14), '#e4323f', [0, 0.87, 0], [0, 0, 0], [1, 0.8, 1]);
    g.at();
    g.into(bell.thing);

    // the prices: one picture for all of them
    const n = this.places.length;
    const tex = canvasTex(256 * 4, 112 * Math.ceil(n / 4), (c, w, h) => {
      c.clearRect(0, 0, w, h);
      this.places.forEach((p, i) => {
        const [x, y] = [(i % 4) * 256, Math.floor(i / 4) * 112];
        c.fillStyle = '#1b0f3d';
        c.beginPath();
        c.roundRect(x + 3, y + 3, 250, 106, 34);
        c.fill();
        c.fillStyle = p.id === 'bell' ? '#7dffa0' : '#ffe14d';
        c.beginPath();
        c.roundRect(x + 11, y + 11, 234, 90, 27);
        c.fill();
        c.fillStyle = '#1b0f3d';
        c.font = `700 ${p.id === 'bell' ? 52 : 80}px ${FONT_FUN}`;
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText(p.id === 'bell' ? T.bell : formatPoints(itemById(p.id).price), x + 128, y + 61);
      });
    });
    this.textures.push(tex);
    const rows = Math.ceil(n / 4);
    const cards = this.places.map((p, i) => {
      const q = new THREE.PlaneGeometry(p.id === 'bell' ? 1.3 : 1.12, p.id === 'bell' ? 0.56 : 0.49);
      const uv = q.attributes.uv as THREE.BufferAttribute;
      for (let k = 0; k < 4; k++) uv.setXY(k, ((i % 4) + uv.getX(k)) / 4, 1 - (Math.floor(i / 4) + 1 - uv.getY(k)) / rows);
      q.rotateX(-0.1);
      return q.translate(p.x, p.row ? 0.33 : 2.07, p.row ? 2.86 : 1.06);
    });
    const tags = new THREE.Mesh(merge(...cards), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.5, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.28 }));
    tags.userData.noCast = true;
    tags.renderOrder = 1;
    this.root.add(tags);

    // sold! (a tick in the team's colour, on the price)
    for (const p of this.places) {
      if (p.id === 'bell') continue;
      for (const t of [0, 1] as const) {
        const k = new Build();
        k.add(gloss, cyl(0.2, 0.2, 0.06, 26), '#ffffff', [0, 0, 0], [PI / 2, 0, 0]);
        k.add(gloss, cyl(0.165, 0.165, 0.08, 26), TONE[t], [0, 0, 0.005], [PI / 2, 0, 0]);
        k.add(gloss, box(0.055, 0.12, 0.03, 0.01), '#ffffff', [-0.055, -0.02, 0.05], [0, 0, 0.75]);
        k.add(gloss, box(0.055, 0.21, 0.03, 0.01), '#ffffff', [0.035, 0.015, 0.05], [0, 0, -0.65]);
        const o = new THREE.Group();
        const m = k.into(o)[0];
        m.position.set(p.x + (t ? 0.52 : -0.52), p.row ? 0.58 : 2.3, p.row ? 2.92 : 1.12);
        m.visible = false;
        m.userData.noShadow = true;
        this.root.add(m);
        p.badges.push(m);
      }
    }
  }

  private place(id: UpgradeId | 'bell', row: 0 | 1, x: number): Place {
    const p = new Place(id, row, x);
    const { mats } = this;
    if (id !== 'bell') {
      const s = SHOWN[id];
      if (s) {
        const w = ware(s.as, mats);
        w.rotation.set(...s.turn);
        w.scale.setScalar(s.size);
        w.position.y = s.up + 0.05;
        p.thing.add(w);
      } else if (id === 'snowman' || id === 'keeper') {
        // two who hope for a job
        const v = id === 'snowman' ? new SnowmanView(mats, 0) : new PenguinView(mats, 1);
        const k = id === 'snowman' ? 0.44 : 0.52;
        const look: GuardLook = { x: 0, z: 0, vz: 0, down: 0, tired: 0, act: 0 };
        v.root.rotation.y = 0;
        p.thing.add(v.root);
        p.live = (dt, t, near) => {
          look.act = near > 0.4 ? 0.35 + 0.35 * Math.sin(t * 7) : 0;
          look.vz = near > 0.4 ? Math.sin(t * 5) * 2 : 0;
          v.update(dt, look, Math.sin(t * 0.7 + x) * 8, 20);
          v.root.scale.setScalar(k);
          v.root.position.set(0, 0.05, 0);
        };
      }
    }
    this.places.push(p);
    this.root.add(p.root);
    return p;
  }

  private arrow(t: 0 | 1): THREE.Group {
    const b = new Build();
    const m = this.mats.get('gloss');
    const head = new THREE.Shape();
    head.moveTo(0, 0).lineTo(0.46, 0.5).lineTo(0.2, 0.5).lineTo(0.2, 0.98).lineTo(-0.2, 0.98).lineTo(-0.2, 0.5).lineTo(-0.46, 0.5).lineTo(0, 0);
    const cut = (deep: number, fat: number) => new THREE.ExtrudeGeometry(head, { depth: deep, bevelEnabled: true, bevelThickness: fat * 0.8, bevelSize: fat, bevelSegments: 3, curveSegments: 4 });
    // (a white edge round it: it has to be seen in front of anything)
    b.add(m, cut(0.06, 0.13).translate(0, 0, -0.14), '#ffffff');
    b.add(m, cut(0.16, 0.05), new THREE.Color(TONE[t]).multiplyScalar(1.05).getStyle());
    const g = new THREE.Group();
    for (const o of b.into(g)) o.userData.noShadow = true;
    g.visible = false;
    this.root.add(g);
    return g;
  }
  private halo(t: 0 | 1): THREE.Mesh {
    const m = new THREE.Mesh(
      ring(t ? 0.83 : 0.69, 0.07, 44, 8).rotateX(PI / 2),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(TONE[t]).multiplyScalar(1.9) }),
    );
    m.userData.noShadow = true;
    m.visible = false;
    this.root.add(m);
    return m;
  }

  /** Team `t` looks at this (null = at nothing). */
  look(t: 0 | 1, p: Place | null): void {
    const old = this.at[t];
    if (old) old.eyes--;
    this.at[t] = p;
    if (p) {
      p.eyes++;
      if (!old) this.spot[t].set(p.x, 0, 0);
    }
  }

  // ── the roller door ──

  private roller(): Market['shutter'] {
    const map = canvasTex(1536, 580, (c, w, h) => {
      const n = 13;
      for (let i = 0; i < n; i++) {
        const y = (i * h) / n;
        const g = c.createLinearGradient(0, y, 0, y + h / n);
        const tone = i % 2 ? ['#7a3fe0', '#5a24b4', '#3f148c'] : ['#8a52ee', '#6a30c8', '#48189a'];
        g.addColorStop(0, tone[0]);
        g.addColorStop(0.7, tone[1]);
        g.addColorStop(1, tone[2]);
        c.fillStyle = g;
        c.fillRect(0, y, w, h / n + 1);
      }
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      const say = (text: string, y: number, size: number, ink: string) => {
        c.font = `700 ${size}px ${FONT_FUN}`;
        c.lineWidth = size * 0.17;
        c.strokeStyle = '#1b0f3d';
        c.strokeText(text, w / 2, y);
        c.fillStyle = ink;
        c.fillText(text, w / 2, y);
      };
      say(T.shut, h * 0.4, 250, '#ffe14d');
      say(T.shutNote, h * 0.78, 84, '#ffffff');
    });
    map.wrapT = THREE.RepeatWrapping;
    this.textures.push(map);
    const cloth = new THREE.Mesh(new THREE.PlaneGeometry(9.5, 1).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ map, roughness: 0.55, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.12 }));
    cloth.position.set(0, 5.5, 1.22);
    const b = new Build();
    b.add(this.mats.get('gloss'), box(9.6, 0.2, 0.2, 0.07), GOLD);
    const bar = new THREE.Group();
    b.into(bar);
    bar.position.set(0, 0, 1.24);
    const r = new Build();
    r.add(this.mats.get('gloss'), new THREE.CylinderGeometry(0.3, 0.3, 9.6, 20).rotateZ(PI / 2), (_x, y, z, c) => c.set(Math.floor((Math.atan2(y, z) / PI) * 4 + 20) % 2 ? '#8a52ee' : '#5a24b4'));
    const roll = new THREE.Group();
    r.into(roll);
    roll.position.set(0, 5.62, 1.05);
    this.root.add(cloth, bar, roll);
    return { cloth, bar, roll, map };
  }

  // ── the stadium from outside ──

  private facade(): void {
    const { mats } = this;
    const gloss = mats.get('gloss');
    const plaster = mats.get('matte');
    const b = new Build();
    const lamps: Lamp[] = [];
    const panes: THREE.BufferGeometry[] = [];
    const step = 0.128;
    const wide = WALL.r * step;
    const paint = (_x: number, y: number, _z: number, c: THREE.Color) => c.set('#2c2470').lerp(PURPLE, THREE.MathUtils.clamp(y / WALL.h, 0, 1));
    const arch = new THREE.Shape();
    const [aw, ah] = [1.12, 3.0];
    arch.moveTo(-aw, 0).lineTo(aw, 0).lineTo(aw, ah).absarc(0, ah, aw, 0, PI, false).lineTo(-aw, 0);
    for (let i = -8; i <= 8; i++) {
      const a = i * step;
      const [x, z] = onWall(a);
      const gate = Math.abs(Math.abs(a) - GATE) < step * 0.95;
      b.add(plaster, box(wide + 0.1, WALL.h, 0.8, 0.02), paint, [x, WALL.h / 2, z - 0.4], [0, a, 0]);
      b.add(gloss, box(wide + 0.1, 1.1, 0.3, 0.04), (px, _y, _z, c) => c.set(Math.floor((px + 40) * 1.4) % 2 ? '#7a1d4e' : '#671541'), [x, 0.55, z + 0.05], [0, a, 0]);
      // the ledge, striped like everything here
      const [lx, lz] = onWall(a, 0.25);
      const tower = Math.abs(i) < 2;
      if (!tower) b.add(gloss, box(wide + 0.16, 0.42, 1.5, 0.1), (px, _y, _z, c) => c.set(Math.floor((px + 40) * 1.1) % 2 ? '#e4323f' : CREAM), [lx, WALL.h, lz], [0, a, 0]);
      if (!tower) b.add(plaster, box(wide * 0.94, 0.2, 1.24, 0.09, 2), '#f3f7ff', [lx, WALL.h + 0.27, lz - 0.05], [0, a, 0]);
      for (let k = 0; k < 4 && !tower; k++) {
        const [bx, bz] = onWall(a + ((k - 1.5) / 4) * step, 1.02);
        lamps.push({ x: bx, y: WALL.h - 0.32, z: bz, n: (i + 8) * 4 + k });
      }
      // a column between the windows
      const [cx, cz] = onWall(a + step / 2, 0.16);
      if (i < 8) {
        b.add(gloss, turned([[0.44, 0], [0.46, 0.4], [0.32, 0.6], [0.28, WALL.h - 1.2], [0.42, WALL.h - 0.6], [0.44, WALL.h - 0.2]], 16), CREAM, [cx, 0, cz]);
      }
      if (gate || i === 0) continue;
      const g = new THREE.ShapeGeometry(arch, 10);
      const p = g.attributes.position as THREE.BufferAttribute;
      const uv = new Float32Array(p.count * 2);
      const id = new Float32Array(p.count).fill(i + 20);
      for (let k = 0; k < p.count; k++) uv.set([(p.getX(k) + aw) / (2 * aw), p.getY(k) / (ah + aw)], k * 2);
      g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
      g.setAttribute('aId', new THREE.BufferAttribute(id, 1));
      const [wx, wz] = onWall(a, 0.03);
      panes.push(g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(wx, 2.0, wz), new THREE.Quaternion().setFromAxisAngle(UP, a), new THREE.Vector3(1, 1, 1))));
      // its frame, and a sill with snow
      const [fx, fz] = onWall(a, 0.08);
      b.add(gloss, new THREE.TorusGeometry(aw + 0.06, 0.13, 8, 22, PI), GOLD, [fx, 2.0 + ah, fz], [0, a, 0]);
      for (const s of [-1, 1]) {
        const [px, pz] = [fx + Math.cos(a) * s * (aw + 0.06), fz - Math.sin(a) * s * (aw + 0.06)];
        b.add(gloss, cyl(0.13, 0.13, ah, 8), GOLD, [px, 2.0 + ah / 2, pz]);
      }
      const [sx, sz] = onWall(a, 0.24);
      b.add(gloss, box(2.9, 0.24, 0.6, 0.08), CREAM, [sx, 1.92, sz], [0, a, 0]);
      b.add(plaster, box(2.6, 0.18, 0.5, 0.08, 2), '#f3f7ff', [sx, 2.08, sz], [0, a, 0]);
    }
    // the tower in the middle, with the name on it
    const tz = -15.2;
    b.add(plaster, box(15.4, 16.4, 1.6, 0.1), (_x, y, _z, c) => c.set('#2c2470').lerp(PURPLE, THREE.MathUtils.clamp(y / 16, 0, 1)), [0, 8.2, tz - 0.8]);
    for (const s of [-1, 1]) {
      b.add(gloss, turned([[0.75, 0], [0.8, 0.6], [0.5, 1]], 20), '#7a1d4e', [s * 7.7, 0, tz]);
      b.add(gloss, pole(0.52, 0.5, 15.6), candy('#e4323f', 0.8, s * 7.7, tz), [s * 7.7, 8.8, tz]);
      b.add(gloss, ball(0.95, 24, 16), GOLD, [s * 7.7, 17.3, tz]);
    }
    b.add(gloss, box(15.6, 0.5, 2.2, 0.1), (px, _y, _z, c) => c.set(Math.floor((px + 40) * 1.1) % 2 ? '#e4323f' : CREAM), [0, 16.6, tz - 0.4]);
    b.add(plaster, box(15, 0.36, 1.9, 0.16, 2), '#f3f7ff', [0, 16.95, tz - 0.4]);
    b.add(gloss, box(13.4, 3.5, 0.4, 0.2), '#1d1450', [0, 13.6, tz + 0.12]);
    b.into(this.root).forEach((o) => (o.userData.noCast = true));
    const name = canvasTex(1600, 380, (c, w, h) => {
      const bg = c.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#ff4d6a');
      bg.addColorStop(1, '#b0103c');
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.strokeStyle = '#3a0620';
      const fit = (text: string, size: number) => {
        c.font = `700 ${size}px ${FONT_FUN}`;
        const k = Math.min(1, (w - 120) / c.measureText(text).width);
        c.font = `700 ${Math.floor(size * k)}px ${FONT_FUN}`;
      };
      fit(T.arena, 210);
      c.lineWidth = 34;
      c.strokeText(T.arena, w / 2, h * 0.4);
      c.fillStyle = '#ffe14d';
      c.fillText(T.arena, w / 2, h * 0.4);
      fit(T.arenaNote, 88);
      c.lineWidth = 18;
      c.strokeText(T.arenaNote, w / 2, h * 0.81);
      c.fillStyle = '#ffffff';
      c.fillText(T.arenaNote, w / 2, h * 0.81);
    });
    this.textures.push(name);
    const sign = new THREE.Mesh(new THREE.PlaneGeometry(12.6, 2.95), new THREE.MeshStandardMaterial({ map: name, emissive: '#ffffff', emissiveMap: name, emissiveIntensity: 0.7, roughness: 0.4 }));
    sign.position.set(0, 13.6, tz + 0.34);
    this.root.add(sign);
    const bill = poster();
    this.textures.push(bill);
    const paper = new THREE.Mesh(new THREE.PlaneGeometry(5.9, 5.9), new THREE.MeshStandardMaterial({ map: bill, emissive: '#ffffff', emissiveMap: bill, emissiveIntensity: 0.3, roughness: 0.8 }));
    paper.position.set(0, 8.8, tz + 0.06);
    this.root.add(paper);
    for (let i = 0; i < 30; i++) for (const s of [-1, 1]) lamps.push({ x: -6.5 + (i / 29) * 13, y: 13.6 + s * 1.63, z: tz + 0.4, n: 70 + i, size: 1 });
    for (let i = 1; i < 8; i++) for (const s of [-1, 1]) lamps.push({ x: s * 6.5, y: 13.6 - 1.63 + (i / 8) * 3.26, z: tz + 0.4, n: 100 + i });
    this.root.add(bulbs(lamps, 0.15));

    // the windows: warm light, and people who can't stand still
    const crowd = canvasTex(1024, 256, (c, w, h) => {
      c.fillStyle = '#000';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#fff';
      for (let i = 0; i < 16; i++) {
        const x = (i + 0.5) * (w / 16);
        const y = 118 + ((i * 37) % 5) * 8;
        const r = 20 + ((i * 13) % 3) * 3;
        c.beginPath();
        c.arc(x, y, r, 0, 7);
        c.fill();
        c.beginPath();
        c.ellipse(x, y + 72, r * 1.35, 62, 0, 0, 7);
        c.fill();
        c.beginPath();
        // hats, ears, and arms in the air
        if (i % 4 === 0) c.moveTo(x - r, y - 8), c.lineTo(x + 3, y - 66), c.lineTo(x + r, y - 8);
        else if (i % 4 === 1) c.rect(x - 17, y - 52, 34, 40), c.rect(x - 26, y - 20, 52, 8);
        else if (i % 4 === 2) c.ellipse(x - 10, y - 38, 6, 24, -0.15, 0, 7), c.ellipse(x + 10, y - 38, 6, 24, 0.15, 0, 7);
        else c.rect(x - 1.5, y - 44, 3, 30), c.arc(x, y - 46, 7, 0, 7);
        c.fill();
      }
    });
    crowd.wrapS = THREE.RepeatWrapping;
    this.textures.push(crowd);
    this.windows.uMap.value = crowd;
    const glass = new THREE.ShaderMaterial({
      name: 'Windows',
      uniforms: this.windows,
      vertexShader: 'attribute float aId; varying vec2 vUv; varying float vId; void main() { vUv = uv; vId = aId; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform sampler2D uMap; uniform float uTime; uniform float uJoy; varying vec2 vUv; varying float vId;
        float who(vec2 uv, float n, float up) {
          // everybody hops in their own time, and stays in their own column
          float col = floor(uv.x * n);
          float hop = abs(sin(uTime * (2.6 + 3.0 * uJoy) + col * 2.31 + vId * 1.7)) * (0.05 + 0.13 * uJoy);
          vec2 q = vec2((uv.x * n + mod(vId * 3.0, 16.0)) / 16.0, (uv.y - up - hop) * 2.1);
          return q.y < 0.0 || q.y > 1.0 ? step(q.y, 0.0) : texture2D(uMap, q).r;
        }
        void main() {
          vec3 warm = mix(vec3(1.0, 0.42, 0.10), vec3(1.0, 0.80, 0.42), smoothstep(0.1, 0.95, vUv.y)) * 0.95;
          warm *= 0.86 + 0.14 * sin(vId * 12.9);
          float back = who(vUv + vec2(0.13, 0.0), 4.0, 0.14);
          float front = who(vUv, 3.0, 0.0);
          vec3 c = mix(warm, vec3(0.58, 0.17, 0.06), back * 0.85);
          c = mix(c, vec3(0.20, 0.05, 0.07), front);
          // the bars
          float bar = max(step(abs(vUv.x - 0.5), 0.018), step(abs(vUv.y - 0.62), 0.011));
          gl_FragColor = vec4(mix(c, vec3(0.42, 0.24, 0.08), bar), 1.0);
        }`,
    });
    const win = new THREE.Mesh(merge(...panes), glass);
    win.userData.noShadow = true;
    this.root.add(win);

    // flags all along the edge
    const flags = new Build();
    for (let i = -8; i <= 8; i += 1) {
      const a = (i + 0.5) * step;
      if (Math.abs(a) < 0.24) continue;
      const [x, z] = onWall(a, -0.2);
      flags.add(gloss, cyl(0.05, 0.05, 3.4, 8), '#e8edf8', [x, WALL.h + 1.7, z]);
      flags.add(gloss, ball(0.12, 12, 8), GOLD, [x, WALL.h + 3.45, z]);
      flags.add(mats.get('cloth', 0.42), plate((s) => void s.moveTo(0, 0).quadraticCurveTo(0.7, 0.24, 1.6, -0.42).quadraticCurveTo(0.7, -0.34, 0, -0.98), 0.03), i % 2 ? (i < 0 ? KIDS : ADULTS) : '#ffe14d', [x, WALL.h + 3.2, z], [0, a * 0.5, 0]);
    }
    flags.into(this.root).forEach((o) => (o.userData.noCast = true));
  }

  /** Two gates, one for each team, and light that wants to get out. */
  private gates(): Market['beams'] {
    const { mats } = this;
    const gloss = mats.get('gloss');
    const [w, h] = [6.4, 5.4];
    const beam: THREE.BufferGeometry[] = [];
    const lamps: Lamp[] = [];
    for (const t of [0, 1] as const) {
      const a = t ? GATE : -GATE;
      const [x, z] = onWall(a, 0.1);
      const g = new THREE.Group();
      g.position.set(x, 0, z);
      g.rotation.y = a;
      this.root.add(g);
      const b = new Build();
      for (const s of [-1, 1]) {
        b.add(gloss, pole(0.62, 0.62, h + 0.5, 22), candy(TONE[t], 1.1, s * (w / 2 + 0.55), 0.6), [s * (w / 2 + 0.55), (h + 0.5) / 2, 0.6]);
        b.add(gloss, ball(0.62, 22, 16), GOLD, [s * (w / 2 + 0.45), h + 2.4, 0.5]);
      }
      b.add(gloss, box(w + 2.6, 1.7, 1.7, 0.18), TONE[t], [0, h + 1.05, 0.5]);
      b.add(mats.get('matte'), box(w + 2.2, 0.26, 1.5, 0.12, 2), '#f3f7ff', [0, h + 2.0, 0.5]);
      b.into(g).forEach((o) => (o.userData.noCast = true));
      const tex = canvasTex(900, 190, (c, W, H) => {
        c.fillStyle = '#1b0f3d';
        c.fillRect(0, 0, W, H);
        c.fillStyle = '#fff6d8';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        let size = 150;
        do c.font = `700 ${(size -= 6)}px ${FONT_FUN}`;
        while (c.measureText(T.gates[t]).width > W - 70 && size > 40);
        c.fillText(T.gates[t], W / 2, H * 0.54);
      });
      this.textures.push(tex);
      const sign = new THREE.Mesh(new THREE.PlaneGeometry(6.6, 1.3), new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.9, roughness: 0.5 }));
      sign.position.set(0, h + 1.05, 1.37);
      g.add(sign);
      for (let i = 0; i < 16; i++) for (const s of [-1, 1]) lamps.push(this.onGate(g, -3.5 + (i / 15) * 7, h + 1.05 + s * 0.76, 1.42, i));
      // what's inside: light
      const glare = new THREE.Mesh(new THREE.PlaneGeometry(w, h).translate(0, h / 2, 0), new THREE.MeshBasicMaterial({ color: '#000000' }));
      glare.position.z = 0.12;
      glare.userData.noShadow = true;
      g.add(glare);
      this.glare.push(glare);
      for (const s of [-1, 1]) {
        const leaf = new THREE.Group();
        leaf.position.set((s * w) / 2, 0, 0.75);
        const d = new Build();
        d.add(mats.get('wood', 1.6), box(w / 2 - 0.04, h - 0.06, 0.22, 0.05), (px, _y, _z, c) => c.set(Math.floor((px + 40) * 2.2) % 2 ? '#8a5638' : '#74452c'), [(-s * w) / 4, h / 2, 0]);
        for (const y of [0.9, h - 1.0]) d.add(gloss, box(w / 2 - 0.3, 0.36, 0.1, 0.04), TONE[t], [(-s * w) / 4, y, 0.14]);
        d.add(gloss, ring(0.24, 0.06, 20, 8), GOLD, [-s * (w / 2 - 0.42), 2.4, 0.2]);
        d.into(leaf).forEach((o) => (o.userData.noCast = true));
        g.add(leaf);
        this.leaves.push(leaf);
      }
      // a beam through the gate, along the snow
      const cn = new THREE.CylinderGeometry(6.2, 2.9, 17, 26, 1, true);
      const uv = cn.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
      g.updateMatrixWorld(true);
      beam.push(cn.rotateX(PI / 2).scale(1, 0.72, 1).translate(0, 2.7, 8.8).applyMatrix4(g.matrixWorld));
    }
    this.root.add(bulbs(lamps, 0.11));
    const mat = shaft('#ffd08a', 0);
    const mesh = new THREE.Mesh(merge(...beam), mat);
    mesh.userData.noShadow = true;
    mesh.visible = false;
    this.root.add(mesh);
    return { mesh, mat };
  }
  private onGate(g: THREE.Group, x: number, y: number, z: number, n: number): Lamp {
    g.updateMatrixWorld(true);
    const v = new THREE.Vector3(x, y, z).applyMatrix4(g.matrixWorld);
    return { x: v.x, y: v.y, z: v.z, n };
  }
  /** Where a car drives in (in the world). */
  gateAt(t: 0 | 1, inside: number, out: THREE.Vector3): THREE.Vector3 {
    const [x, z] = onWall(t ? GATE : -GATE, -inside);
    return out.set(x, 0, z);
  }

  /** Those who didn't get a ticket: they've found a place on the wall. */
  private fence(): Seat[] {
    const out: Seat[] = [];
    const n = quality.tier.density < 0.5 ? 26 : 46;
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 2 * 1.02;
      if (Math.abs(a) < 0.24 || Math.abs(Math.abs(a) - GATE) < 0.03) continue;
      const [x, z] = onWall(a + Math.sin(i * 7.3) * 0.006, 0.3);
      out.push({ x, y: WALL.h + 0.3, z, turn: a * 0.7, team: a < 0 ? 0 : 1 });
    }
    return out;
  }

  /** Fairy lights from the stall to a mast on each side, and floodlights behind it all. */
  private lights(): void {
    const { mats } = this;
    const gloss = mats.get('gloss');
    const b = new Build();
    const list: Lamp[] = [];
    const tones = ['#ffd27a', '#ff7a6a', '#ffd27a', '#8fd0ff', '#ffd27a', '#a8f08a'];
    for (const s of [-1, 1]) {
      const [x, z] = [s * 12.6, -3.4];
      b.add(gloss, turned([[0.36, 0], [0.38, 0.3], [0.18, 0.5]], 16), '#7a1d4e', [x, 0, z]);
      b.add(gloss, pole(0.16, 0.14, 8.4, 14), candy('#e4323f', 1.3, x, z), [x, 4.4, z]);
      b.add(gloss, ball(0.32, 18, 12), GOLD, [x, 8.8, z]);
      list.push(...string([[s * 3.3, 8.1, 0.4], [x, 8.4, z]], 0.55, 1.15, 0, tones));
      const [wx, wz] = onWall(s * 0.33, 1);
      list.push(...string([[s * 4.6, 7.0, -1.6], [wx, WALL.h - 0.4, wz]], 0.7, 1.4, 30, tones));
    }
    b.into(this.root);
    this.root.add(bulbs(list, 0.1));
    // the masts of the rink stick up behind the wall
    const m = new Build();
    const heads: Lamp[] = [];
    const cones: THREE.BufferGeometry[] = [];
    for (const [x, z, h] of [[-21, -40, 19], [21, -40, 19], [-34, -46, 21], [34, -46, 21]] as const) {
      m.add(gloss, cyl(0.42, 0.34, h, 12), '#c9d2ea', [x, h / 2, z]);
      m.add(gloss, box(5, 3.2, 0.7, 0.24), '#2c3570', [x, h, z], [0.35, -Math.sign(x) * 0.4, 0]);
      for (let i = 0; i < 12; i++) heads.push({ x: x + ((i % 4) - 1.5) * 1.1, y: h + 0.95 - Math.floor(i / 4) * 0.95, z: z + 0.75, n: i, color: '#ffffff' });
      const c = new THREE.CylinderGeometry(1.8, 7, 30, 20, 1, true).translate(0, -15, 0).rotateZ(-Math.sign(x) * 0.62).rotateX(0.12);
      cones.push(c.translate(x, h, z + 0.4));
    }
    m.into(this.root).forEach((o) => (o.userData.noShadow = true));
    this.root.add(bulbs(heads, 0.42));
    const air = new THREE.Mesh(merge(...cones), shaft('#a9c4ff', 0.32));
    air.userData.noShadow = true;
    this.root.add(air);
  }

  // ── every frame ──

  /** `joy` 0–1: how wild those inside are. */
  update(dt: number, beat: number, joy: number): void {
    this.t += dt;
    const { t } = this;
    BULBS.uTime.value += dt;
    this.stall.update(dt);
    this.windows.uTime.value += dt;
    this.windows.uJoy.value += (joy - this.windows.uJoy.value) * (1 - Math.exp(-dt * 3));
    for (const p of this.places) p.update(dt, t);
    const eyes = this.eyes.set(0, 1.5, 1.2);
    for (const g of this.garages) g.update(dt, eyes);
    this.bolts.update(dt);
    this.crowd.update(dt, beat, 0, 4);

    for (const i of [0, 1] as const) {
      const p = this.at[i];
      const both = p && p === this.at[1 - i];
      this.arrows[i].visible = this.rings[i].visible = !!p;
      if (!p) continue;
      const top = p.id === 'bell' ? 3.3 : TOP[p.id];
      const s = this.spot[i];
      const go = 1 - Math.exp(-dt * 16);
      s.x += (p.x + (both ? (i ? 0.36 : -0.36) : 0) - s.x) * go;
      s.y += (top - s.y) * go;
      s.z += (p.root.position.z + 0.15 - s.z) * go;
      this.arrows[i].position.copy(s);
      this.arrows[i].position.y += Math.abs(Math.sin(t * 4.2 + i)) * 0.16;
      this.arrows[i].rotation.y = Math.sin(t * 2.1 + i * 2) * 0.45;
      this.rings[i].position.set(p.x, p.root.position.y + 0.05, p.root.position.z);
    }

    const up = this.door;
    const { cloth, bar, roll, map } = this.shutter;
    const tall = 3.62;
    const left = Math.max(0.002, 1 - up);
    cloth.scale.y = tall * left;
    cloth.visible = up < 0.995;
    map.repeat.y = left;
    bar.position.y = 5.5 - tall * left;
    roll.rotation.x = -up * 14;

    const g = this.gate;
    this.leaves.forEach((l, i) => (l.rotation.y = (i % 2 ? 1 : -1) * g * 1.95));
    for (const m of this.glare) m.material.color.set('#ffe2ae').multiplyScalar(g * 2.1);
    this.beams.mesh.visible = g > 0.01;
    this.beams.mat.uniforms.uK.value = g * (0.8 + 0.06 * Math.sin(t * 7));
  }
  private readonly eyes = new THREE.Vector3();

  dispose(): void {
    this.crowd.dispose();
    if (this.little) byeKede(this.little);
    for (const g of this.garages) g.dispose();
    for (const x of this.textures) x.dispose();
  }
}
/** A pole with enough corners to paint a stripe round it … */
const pole = (r0: number, r1: number, h: number, seg = 20): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, h, seg, Math.ceil(h * 7), true);
/** … like a stick of rock (`k` stripes per unit). It has to know where the pole stands. */
const candy = (tone: string, k: number, cx = 0, cz = 0) => (x: number, y: number, z: number, c: THREE.Color) =>
  c.set((((y * k + Math.atan2(z - cz, x - cx) / PI) % 2) + 2) % 2 < 1 ? CREAM : tone);
/** Tonight's programme: the old year, as he looks on every wall in town. */
function poster(): THREE.Texture {
  return canvasTex(900, 900, (c, w, h) => {
    c.fillStyle = '#ffd24a';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#ffb52e';
    for (let i = 0; i < 16; i++) {
      c.beginPath();
      c.moveTo(w / 2, h * 0.52);
      c.arc(w / 2, h * 0.52, 900, (i / 8) * PI, ((i + 0.5) / 8) * PI);
      c.fill();
    }
    const [x, y, r] = [w / 2, h * 0.53, 176];
    const dot = (dx: number, dy: number, a: number, b: number, ink: string, turn = 0) => {
      c.fillStyle = ink;
      c.beginPath();
      c.ellipse(x + dx, y + dy, a, b, turn, 0, 7);
      c.fill();
    };
    // beard, face, cheeks, moustache, eyes that would rather sleep
    for (let i = -5; i <= 5; i++) dot(i * 34, 128 + (25 - i * i) * 2.6, 40, 62, i % 2 ? '#ffffff' : '#eaf0ff');
    dot(0, 0, r, r * 0.98, '#f7b98d');
    for (let i = -4; i <= 4; i++) dot(i * 32, 104 + (16 - i * i) * 2.4, 34, 44, i % 2 ? '#ffffff' : '#eaf0ff');
    for (const s of [-1, 1]) {
      dot(s * 104, 46, 40, 30, '#f0887a');
      dot(s * 62, -14, 40, 40, '#ffffff');
      dot(s * 58, -2, 21, 23, '#2f66d8');
      dot(s * 58, 0, 10, 11, '#10182c');
      c.fillStyle = '#eda478';
      c.fillRect(x + s * 62 - 44, y - 60, 88, 44);
      dot(s * 48, 72, 60, 24, '#ffffff', s * 0.25);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 17;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(x + s * 104, y - 74);
      c.lineTo(x + s * 32, y - 54);
      c.stroke();
    }
    dot(0, 34, 36, 32, '#ee6a55');
    // the nightcap
    c.save();
    c.beginPath();
    c.moveTo(x - 184, y - 92);
    c.quadraticCurveTo(x - 120, y - 330, x + 90, y - 316);
    c.quadraticCurveTo(x + 250, y - 300, x + 246, y - 130);
    c.quadraticCurveTo(x + 190, y - 224, x + 176, y - 92);
    c.closePath();
    c.clip();
    for (let i = 0; i < 9; i++) {
      c.fillStyle = i % 2 ? '#ffffff' : '#7a3fd0';
      c.fillRect(x - 200, y - 340 + i * 30, 480, 31);
    }
    c.restore();
    dot(246, -112, 36, 36, '#ffe9a8');
    c.fillStyle = '#ffffff';
    c.beginPath();
    c.roundRect(x - 200, y - 122, 400, 56, 28);
    c.fill();
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    const say = (text: string, ty: number, size: number, ink: string) => {
      c.font = `700 ${size}px ${FONT_FUN}`;
      c.lineWidth = size * 0.22;
      c.strokeStyle = '#7a1530';
      c.strokeText(text, w / 2, ty);
      c.fillStyle = ink;
      c.fillText(text, w / 2, ty);
    };
    say(T.poster[0], 78, 112, '#ffffff');
    say(T.poster[1], h - 74, 128, '#ffe14d');
    c.lineWidth = 26;
    c.strokeStyle = '#7a1530';
    c.strokeRect(13, 13, w - 26, h - 26);
  });
}
const LIGHTER = new THREE.Color('#ffe58a');
const PURPLE = new THREE.Color('#4a3aa8');
