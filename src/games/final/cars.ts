import * as THREE from 'three';
import type { Figure } from '../../figures/figure.ts';
import { ball, cyl, dome, plate, ring, turned } from '../../figures/shapes.ts';
import { box, Build, type Mats } from '../worlds/kit.ts';
import { LIGHT } from './bulbs.ts';
import { ADULTS, KIDS } from './ice.ts';
import type { Gear } from './sim.ts';
import { ware } from './wares.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE CARS. Bumper cars for ice: a fat blown-up rubber ring that gives when
//  it hits something, a small round tin car on top with lamps like eyes, and
//  the player in the middle of it, holding on to the wheel. What the team has
//  bought is screwed on: rockets, a plough, a cannon, a ray gun, a magnet.
//
//  A car's own space: the ice is y = 0, the nose points along +z.
// ─────────────────────────────────────────────────────────────────────────────

/** What a car looks like at a moment: the physics has these numbers, and so does a replay. */
export interface CarLook {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  charge: number;
  dash: number;
  power: number;
  stun: number;
  frozen: number;
  magnet: number;
  airborne: boolean;
}

export interface Trim {
  turbo: boolean;
  big: boolean;
  plough: boolean;
  hat: boolean;
  gear: Gear;
}
export const plainTrim = (): Trim => ({ turbo: false, big: false, plough: false, hat: false, gear: 'horn' });

const CREAM = '#fff3dc';
const GOLD = '#ffcb5e';
const INK = '#1d2340';
/** The top of the seat's back and the tail of the car, as the driver has it behind (see Figure.sit). */
const BACK: [number, number][] = [[-0.33, 1.2], [-0.38, 1.38], [-0.47, 1.48], [-0.61, 1.48], [-0.68, 1.38], [-0.72, 1.04], [-0.85, 0.9], [-0.95, 0.8]];

type Extra = 'rockets' | 'plough' | Gear;

export class CarView {
  /** Where it is on the deck. */
  readonly root = new THREE.Group();
  /** Leans, trembles and tumbles: everything is in here. */
  readonly body = new THREE.Group();
  /** Gets squeezed in one direction (it's turned that way, and what's inside is turned back). */
  private readonly squeeze = new THREE.Group();
  private readonly unturn = new THREE.Group();
  private readonly tube: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly extras: Record<Extra, THREE.Group>;
  private readonly goldHat: THREE.Group;
  private readonly cube: THREE.Mesh;
  private readonly beams: THREE.Mesh;
  private readonly wheel = new THREE.Group();
  readonly color: THREE.Color;
  fig: Figure | null = null;
  trim: Trim = plainTrim();
  private hatWas = true;
  private t = Math.random() * 10;
  private pvx = 0;
  private pvz = 0;
  private pyaw = 0;
  private pitch = 0;
  private roll = 0;
  private sq = 0;
  private sqV = 0;
  private sqA = 0;
  private size = 1;
  private sizeV = 0;
  /** The size it's on its way to (the pump makes it grow). */
  grow = 1;
  private steer = 0;
  private tumble = 0;
  private party: 'cheer' | 'sad' | null = null;
  private partyT = 0;
  private look = 0;
  /** A point (in the deck's space) the driver looks at. */
  readonly eyes = new THREE.Vector3();

  constructor(mats: Mats, readonly index: number, rubber: THREE.MeshPhysicalMaterial, glass: THREE.Material, light: THREE.Material) {
    const team = index % 2;
    const second = index > 1;
    const tone = team ? ADULTS : KIDS;
    this.color = new THREE.Color(tone);
    const deep = new THREE.Color(tone).lerp(new THREE.Color(team ? '#0b2a86' : '#d2461a'), 0.45);
    const main = second ? new THREE.Color(CREAM) : new THREE.Color(tone);
    const other = second ? new THREE.Color(tone) : new THREE.Color(CREAM);
    this.root.add(this.squeeze);
    this.squeeze.add(this.unturn);
    this.unturn.add(this.body);

    // ── the rubber ring: blown up, with white patches ──
    const tg = new THREE.TorusGeometry(0.8, 0.36, 16, 56).rotateX(Math.PI / 2);
    const tp = tg.attributes.position as THREE.BufferAttribute;
    const tc = new Float32Array(tp.count * 3);
    const white = new THREE.Color('#ffffff');
    for (let i = 0; i < tp.count; i++) {
      const a = Math.atan2(tp.getX(i), tp.getZ(i));
      const k = Math.floor(((a + Math.PI) / (Math.PI * 2)) * 12 + 0.5) % 2;
      // the seams between the patches are pulled in a little
      const s = Math.abs((((a + Math.PI) / (Math.PI * 2)) * 12 + 0.5) % 1 - 0.5) * 2;
      const pinch = 1 - 0.05 * Math.pow(s, 14);
      tp.setXYZ(i, tp.getX(i) * pinch, tp.getY(i) * 0.94 * (1 - 0.1 * Math.pow(s, 14)), tp.getZ(i) * pinch);
      const c = k ? white : this.color;
      tc.set([c.r, c.g, c.b], i * 3);
    }
    tg.computeVertexNormals();
    tg.setAttribute('color', new THREE.BufferAttribute(tc, 3));
    tg.deleteAttribute('uv');
    const rm = rubber.clone();
    this.tube = new THREE.Mesh(tg, rm);
    this.tube.position.y = 0.44;
    this.body.add(this.tube);

    // ── the tin car ──
    const gloss = mats.get('gloss');
    const gold = mats.get('gold');
    const glow = mats.get('glow');
    const b = new Build();
    const coat = (x: number, y: number, z: number, c: THREE.Color) => {
      const stripe = Math.abs(x) < 0.17 && Math.abs(x) > 0.045;
      c.copy(stripe ? other : main);
      if (second && z > 0.62 - Math.abs(Math.sin(x * 9)) * 0.22) c.copy(other);
      if (y < 0.5) c.copy(deep);
    };
    b.add(gloss, turned([[0, 0.3], [0.6, 0.3], [0.78, 0.42], [0.85, 0.6], [0.83, 0.78], [0.76, 0.9], [0.69, 0.91], [0.62, 0.8], [0.56, 0.55], [0, 0.5]], 44), coat, [0, 0, 0], [0, 0, 0], [0.96, 1, 1.06]);
    // bonnet and tail
    b.add(gloss, dome(1, Math.PI * 0.5, 30, 12), coat, [0, 0.7, 0.36], [0, 0, 0], [0.64, 0.36, 0.52]);
    b.add(gloss, dome(1, Math.PI * 0.5, 26, 10), coat, [0, 0.74, -0.52], [0, 0, 0], [0.6, 0.3, 0.34]);
    // the seat's back, in cushions
    for (const x of [-0.26, 0, 0.26]) b.add(gloss, box(0.27, 0.62, 0.2, 0.09), '#7b2338', [x, 1.02 - Math.abs(x) * 0.12, -0.56], [-0.16, 0, 0]);
    // bumper, lamps like eyes, and a grin
    b.add(gold, ring(0.34, 0.035, 26, 8), GOLD, [0, 0.62, 0.8], [0.1, 0, 0], [1, 0.42, 1]);
    for (const x of [-1, 1]) {
      b.add(gold, turned([[0.02, -0.16], [0.14, -0.08], [0.17, 0.04], [0.15, 0.05], [0, 0.02]], 24), GOLD, [x * 0.38, 0.95, 0.68], [Math.PI / 2 - 0.12, 0, 0]);
      b.add(glow, ball(0.125, 18, 12), (_x, _y, z, c) => c.set('#fff0c4').multiplyScalar(z > 0.7 ? 1.55 : 1.0), [x * 0.38, 0.95, 0.71], [0, 0, 0], [1, 1, 0.45]);
      b.add(glow, ball(0.07, 12, 8), (_x, _y, _z, c) => c.set('#ff3140').multiplyScalar(1.25), [x * 0.42, 0.78, -0.82], [0, 0, 0], [1, 1, 0.6]);
      // mudguards for the runners
      b.add(gold, box(0.06, 0.13, 1.5, 0.03), '#e6edfb', [x * 0.55, 0.065, 0]);
      b.add(gold, new THREE.TorusGeometry(0.14, 0.035, 8, 12, Math.PI * 0.55).rotateY(Math.PI / 2), '#e6edfb', [x * 0.55, 0.16, 0.74], [0.5, 0, 0]);
    }
    // the pole every bumper car has, with a pennant and a spark on top
    b.add(gold, cyl(0.028, 0.022, 1.55, 10), '#e6edfb', [0.46, 1.5, -0.66], [-0.08, 0, 0]);
    b.add(glow, ball(0.075, 14, 10), (_x, _y, _z, c) => c.set('#fff3b8').multiplyScalar(1.4), [0.46, 2.31, -0.72]);
    const flag = plate((s) => {
      s.moveTo(0, 0.2);
      s.quadraticCurveTo(0.3, 0.26, 0.62, 0.02);
      s.quadraticCurveTo(0.3, -0.06, 0, -0.2);
    }, 0.03, 0.01);
    b.add(gloss, flag, (x, _y, _z, c) => c.copy(Math.abs(x) % 0.3 < 0.15 && second ? white : this.color), [0.46, 2.02, -0.72], [0, Math.PI * 0.62, 0]);
    // dashboard
    b.add(gloss, box(0.86, 0.16, 0.16, 0.07), INK, [0, 0.98, 0.46], [0.3, 0, 0]);
    for (const p of b.into(this.body)) p.name = `car ${(p.material as THREE.Material).name}`;
    const wb = new Build();
    wb.add(gloss, ring(0.2, 0.038, 26, 10), INK, [0, 0, 0]);
    wb.add(gloss, ball(0.07, 14, 10), '#e4323f', [0, 0, 0.01], [0, 0, 0], [1, 1, 0.6]);
    for (let i = 0; i < 3; i++) wb.add(gloss, box(0.035, 0.18, 0.025, 0.01), '#c9d2ea', [Math.sin((i / 3) * 6.283) * 0.1, Math.cos((i / 3) * 6.283) * 0.1, 0], [0, 0, (-i / 3) * 6.283]);
    wb.into(this.wheel);
    this.wheel.position.set(0, 1.12, 0.38);
    this.wheel.rotation.x = -0.72;
    this.body.add(this.wheel);

    // ── what one can buy ──
    const hang = (g: THREE.Group, x: number, y: number, z: number, s: number, rx = 0, ry = 0, rz = 0) => {
      g.position.set(x, y, z);
      g.rotation.set(rx, ry, rz);
      g.scale.setScalar(s);
      return g;
    };
    const rockets = new THREE.Group();
    for (const x of [-1, 1]) rockets.add(hang(ware('rocket', mats), x * 0.8, 0.98, -0.42, 1.12, -0.06, 0, x * -0.5));
    this.extras = {
      rockets,
      plough: hang(ware('plough', mats), 0, 0.42, 1.2, 0.92),
      cannon: hang(ware('cannon', mats), 0, 1.2, 0.74, 1.02, -0.1),
      freeze: hang(ware('freeze', mats), 0, 1.26, 0.72, 1.06, -0.08),
      magnet: hang(ware('magnet', mats), 0, 0.66, 0.98, 1.15),
      horn: hang(ware('horn', mats), -0.6, 1.02, 0.44, 0.86, -0.12, -0.18),
    };
    for (const e of Object.values(this.extras)) this.body.add(e);
    this.goldHat = ware('hat', mats);

    // ── the block of ice it gets frozen into, and the headlights' beams ──
    this.cube = new THREE.Mesh(box(2.5, 2.5, 2.5, 0.42, 4), glass);
    this.cube.position.y = 1.28;
    this.cube.visible = false;
    this.cube.renderOrder = 3;
    this.cube.userData.noCast = true;
    this.root.add(this.cube);
    const cone = (x: number) => {
      const g = new THREE.CylinderGeometry(0.1, 1.5, 6.4, 22, 1, true).translate(0, -3.2, 0).rotateX(-Math.PI / 2 + 0.16);
      g.translate(x, 0.95, 0.72);
      return g;
    };
    const [l, r] = [cone(-0.38), cone(0.38)];
    const pos = new Float32Array([...(l.attributes.position.array as Float32Array), ...(r.attributes.position.array as Float32Array)]);
    const uv = new Float32Array([...(l.attributes.uv.array as Float32Array), ...(r.attributes.uv.array as Float32Array)]);
    const n = l.attributes.position.count;
    const idx = [...l.index!.array, ...[...r.index!.array].map((i) => i + n)];
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    bg.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    bg.setIndex(idx);
    this.beams = new THREE.Mesh(bg, light);
    this.beams.visible = false;
    this.beams.userData.noShadow = true;
    this.beams.renderOrder = 4;
    this.root.add(this.beams);
    this.dress(this.trim, true);
  }

  /** What the car wears. `now`: without growing. */
  dress(t: Trim, now = false): void {
    this.trim = t;
    this.extras.rockets.visible = t.turbo;
    this.extras.plough.visible = t.plough;
    for (const g of ['horn', 'cannon', 'freeze', 'magnet'] as const) this.extras[g].visible = t.gear === g;
    this.grow = t.big ? 1.32 : 1;
    if (now) {
      this.size = this.grow;
      this.sizeV = 0;
    }
    this.hatOn();
  }

  extra(e: Extra): THREE.Group {
    return this.extras[e];
  }

  private hatOn(): void {
    const { fig } = this;
    if (!fig) return;
    if (this.trim.hat) {
      if (this.goldHat.parent !== fig.head) {
        this.hatWas = fig.hat.visible;
        fig.head.add(this.goldHat);
      }
      fig.hat.visible = false;
      this.goldHat.position.set(0, 0.76, -0.02);
      this.goldHat.scale.setScalar(1.2);
      this.goldHat.rotation.set(-0.06, 0, 0.12);
    } else if (this.goldHat.parent) {
      this.goldHat.removeFromParent();
      fig.hat.visible = this.hatWas;
    }
  }

  /** Somebody gets in. */
  seat(fig: Figure): void {
    this.fig = fig;
    this.body.add(fig.root);
    fig.root.position.set(0, 0.12, -0.16);
    fig.root.rotation.set(0, 0, 0);
    fig.root.scale.setScalar(0.82);
    fig.shadow.visible = false;
    fig.ring.visible = false;
    fig.sit(BACK);
    for (const l of fig.legs) l.visible = false;
    fig.play(null);
    fig.mood('neutral');
    this.party = null;
    this.hatOn();
  }

  /** … and out again. The figure is left where it is; the caller finds it a new place. */
  leave(): Figure | null {
    const { fig } = this;
    if (!fig) return null;
    if (this.goldHat.parent) {
      this.goldHat.removeFromParent();
      fig.hat.visible = this.hatWas;
    }
    fig.sit(null);
    for (const l of fig.legs) l.visible = true;
    fig.root.removeFromParent();
    fig.root.scale.setScalar(1);
    fig.play(null);
    this.fig = null;
    return fig;
  }

  /** It hits something: `dx, dz` = the way the blow comes from, in the deck's space. */
  bump(dx: number, dz: number, k: number): void {
    if (k < this.sq * 0.6) return;
    this.sqA = Math.atan2(dx, dz) - this.root.rotation.y;
    this.sqV = Math.max(this.sqV, 9 * k);
  }

  /** The driver is happy or not. */
  mood(m: 'cheer' | 'sad' | null, secs = 3): void {
    this.party = m;
    this.partyT = secs;
    if (!this.fig) return;
    if (m === 'cheer') {
      this.fig.play('cheer');
      this.fig.mood('star', secs);
    } else if (m === 'sad') {
      this.fig.play(null);
      this.fig.mood('sad', secs);
    } else this.fig.play(null);
  }

  /** The place the fire comes out (in the car's own space). */
  nozzle(side: number, out: THREE.Vector3): THREE.Vector3 {
    return this.trim.turbo ? out.set(side * 0.8, 0.95, -0.98) : out.set(side * 0.3, 0.5, -1.0);
  }

  /** The front end of what B uses. */
  muzzle(out: THREE.Vector3): THREE.Vector3 {
    return this.trim.gear === 'cannon' ? out.set(0, 1.3, 1.35) : this.trim.gear === 'freeze' ? out.set(0, 1.3, 1.36) : this.trim.gear === 'magnet' ? out.set(0, 0.7, 1.5) : out.set(-0.6, 1.05, 0.8);
  }

  set lights(k: number) {
    this.beams.visible = k > 0.02;
  }

  update(dt: number, s: CarLook, steer = 0): void {
    this.t += dt;
    const { t } = this;
    this.root.position.set(s.x, s.y, s.z);
    this.root.rotation.y = s.yaw;
    const frozen = s.frozen > 0;
    this.cube.visible = frozen;
    const inv = dt > 1e-4 ? 1 / dt : 0;
    // how it's being pushed, seen from the car
    const [sy, cy] = [Math.sin(s.yaw), Math.cos(s.yaw)];
    const ax = THREE.MathUtils.clamp((s.vx - this.pvx) * inv, -90, 90);
    const az = THREE.MathUtils.clamp((s.vz - this.pvz) * inv, -90, 90);
    this.pvx = s.vx;
    this.pvz = s.vz;
    const along = ax * sy + az * cy;
    const across = ax * cy - az * sy;
    let dy = s.yaw - this.pyaw;
    if (dy > Math.PI) dy -= Math.PI * 2;
    if (dy < -Math.PI) dy += Math.PI * 2;
    this.pyaw = s.yaw;
    const slip = s.vx * cy - s.vz * sy;
    const load = Math.max(0, s.charge);
    if (dt > 0) {
      const k = 1 - Math.exp(-dt * 9);
      this.pitch += (THREE.MathUtils.clamp(-along * 0.0042, -0.15, 0.15) + (s.dash > 0 ? -0.1 * s.power : 0) + load * 0.07 - this.pitch) * k;
      this.roll += (THREE.MathUtils.clamp(-across * 0.0036 + slip * 0.011, -0.17, 0.17) - this.roll) * k;
      this.steer += (THREE.MathUtils.clamp(dy * inv * 0.16 + steer * 0.2, -1, 1) - this.steer) * (1 - Math.exp(-dt * 12));
      const n = Math.max(1, Math.ceil(dt * 120));
      const h = dt / n;
      for (let i = 0; i < n; i++) {
        this.sqV += (-this.sq * 420 - this.sqV * 13) * h;
        this.sq += this.sqV * h;
        this.sizeV += ((this.grow - this.size) * 150 - this.sizeV * 9) * h;
        this.size += this.sizeV * h;
      }
    }
    // the ring gives in the direction of the blow and bulges out to the sides
    const q = THREE.MathUtils.clamp(this.sq, -0.16, 0.3);
    this.squeeze.rotation.y = this.sqA;
    this.unturn.rotation.y = -this.sqA;
    const pump = 1 + load * 0.06;
    this.squeeze.scale.set((1 + q * 0.55) * this.size, (1 + q * 0.35) * this.size, (1 - q) * this.size);
    // loading: it wobbles more and more, like a kettle
    const shiver = load * load * 0.03;
    this.body.position.set(Math.sin(t * 24) * shiver, Math.sin(t * 29) * shiver * 0.6 - load * 0.05 + Math.sin(t * 9 + this.index) * 0.008, 0);
    this.tube.scale.set(pump, 1 - load * 0.12, pump);
    this.tube.material.emissive.copy(this.color).lerp(HOT, load).multiplyScalar(load * load * 1.1 + (s.dash > 0 ? s.power * 0.8 : 0) + (s.magnet > 0 ? 0.35 + 0.15 * Math.sin(t * 8) : 0));
    // thrown up by the parking spring: once round in the air
    if (s.airborne && s.y > 0.05) this.tumble = Math.min(Math.PI * 2, this.tumble + dt * 8.6);
    else this.tumble = this.tumble > Math.PI ? Math.min(Math.PI * 2, this.tumble + dt * 14) % (Math.PI * 2) : this.tumble * Math.exp(-dt * 14);
    this.body.rotation.set(this.pitch - this.tumble, 0, this.roll);
    if (this.tumble > 0.02) this.body.position.y += Math.sin(this.tumble / 2) * 1.1;
    this.wheel.rotation.z = -this.steer * 1.2;
    // the pole of the magnet hums
    if (this.extras.magnet.visible) this.extras.magnet.scale.setScalar(1.15 + (s.magnet > 0 ? Math.sin(t * 16) * 0.06 : 0));
    this.drive(dt, s, load, frozen, slip);
  }

  /** The one behind the wheel. */
  private drive(dt: number, s: CarLook, load: number, frozen: boolean, slip: number): void {
    const { fig, t } = this;
    if (!fig || dt <= 0) return;
    this.partyT -= dt;
    if (this.party && this.partyT <= 0) this.mood(null);
    if (frozen) {
      // caught in the middle of whatever it was
      fig.play(null);
      fig.mood('wow');
      return;
    }
    const k = 1 - Math.exp(-dt * 13);
    if (s.stun > 0 && !this.party) {
      fig.mood('dizzy');
      const w = t * 9;
      fig.pose({ a0: [-1.9 + Math.sin(w) * 0.5, 0.7], a1: [-1.9 - Math.sin(w) * 0.5, 0.7], rx: Math.cos(w * 0.7) * 0.2, rz: Math.sin(w * 0.7) * 0.28, hz: Math.sin(w) * 0.35, hx: Math.cos(w) * 0.2 }, k);
      return;
    }
    if (this.party === 'cheer') return;
    // where the ball is, as far as a neck can turn
    const want = Math.atan2(this.eyes.x - s.x, this.eyes.z - s.z) - s.yaw;
    const turn = THREE.MathUtils.clamp(Math.atan2(Math.sin(want), Math.cos(want)), -0.95, 0.95);
    this.look += (turn - this.look) * (1 - Math.exp(-dt * 7));
    const speed = Math.min(1.4, Math.hypot(s.vx, s.vz) / 12);
    const lean = THREE.MathUtils.clamp(-slip * 0.028, -0.3, 0.3);
    if (this.party === 'sad') fig.pose({ a0: [-0.9, 0.05], a1: [-0.9, 0.05], rx: 0.34, hx: 0.4, hz: Math.sin(t * 5) * 0.06 }, k);
    else if (s.dash > 0) {
      fig.mood(s.power > 0.5 ? 'scream' : 'happy');
      fig.pose({ a0: [-1.45, -0.05], a1: [-1.45, -0.05], rx: -0.26 * (0.4 + s.power), hx: -0.12, hy: this.look * 0.4 }, 1 - Math.exp(-dt * 24));
    } else if (load > 0.25) {
      fig.mood('effort');
      fig.pose({ a0: [-1.05, -0.1], a1: [-1.05, -0.1], rx: 0.2 + load * 0.16, rz: lean * 0.5, hx: -0.16 - load * 0.1, hy: this.look * 0.5, y: Math.sin(t * 24) * 0.012 * load }, k);
    } else {
      fig.mood(speed > 0.75 ? 'happy' : 'neutral');
      const w = this.steer * 0.42;
      fig.pose({ a0: [-1.22 - w, -0.08], a1: [-1.22 + w, -0.08], rx: 0.04 + speed * 0.07, ry: this.steer * -0.12, rz: lean, hx: -0.02, hy: this.look, hz: -lean * 0.6, y: Math.abs(Math.sin(t * 9)) * 0.012 * speed }, k);
    }
  }

  dispose(): void {
    this.tube.material.dispose();
  }
}

const HOT = new THREE.Color('#fff2c0');

/** The materials all four cars share. */
export function carMaterials(): { rubber: THREE.MeshPhysicalMaterial; glass: THREE.MeshPhysicalMaterial; beam: THREE.ShaderMaterial } {
  const rubber = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.36, clearcoat: 0.7, clearcoatRoughness: 0.18, emissive: '#000000' });
  const glass = new THREE.MeshPhysicalMaterial({ color: '#a9e8ff', roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.4, emissive: '#1a6f9c', emissiveIntensity: 0.4, depthWrite: false });
  const beam = new THREE.ShaderMaterial({
    name: 'Headlights',
    transparent: true,
    depthWrite: false,
    ...LIGHT,
    side: THREE.DoubleSide,
    vertexShader: 'varying float vK; void main() { vK = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: 'varying float vK; void main() { gl_FragColor = vec4(vec3(1.0, 0.86, 0.55) * vK * vK * 0.3, 1.0); }',
  });
  return { rubber, glass, beam };
}
