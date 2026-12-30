import * as THREE from 'three';
import { quality } from '../../engine/gfx/quality.ts';
import type { Figure } from '../../figures/figure.ts';
import { ball as orb } from '../../figures/shapes.ts';
import type { BoomOpts } from '../arcade/boom.ts';
import { Trail } from '../arcade/trail.ts';
import { tube } from '../kit.ts';
import type { Particles } from '../race/fx.ts';
import { box, Build, type Mats } from '../worlds/kit.ts';
import { ballMaterials, BallView } from './ball.ts';
import { LIGHT } from './bulbs.ts';
import { carMaterials, CarView, plainTrim, type Trim } from './cars.ts';
import { guardView, type GuardView } from './guards.ts';
import { ADULTS, KIDS } from './ice.ts';
import { Rink } from './rink.ts';
import { type Gear, type Guard, REACH, RINK } from './sim.ts';
import type { Blow, Frame } from './tape.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Everything on the ice, as pictures: the rink, the cars, the old years, the
//  ones in the goal, and all the snow, sparks and flames they make. It's given
//  a `Frame` and draws that – it doesn't know whether it's live or a replay.
// ─────────────────────────────────────────────────────────────────────────────

export interface Fx {
  glow: Particles;
  bits: Particles;
  smoke: Particles;
  boom(at: THREE.Vector3, o: BoomOpts & { quiet?: boolean }): void;
  flames(at: THREE.Vector3, o: BoomOpts): void;
}

const SNOW = ['#ffffff', '#e6efff', '#cbdcff'];
const FIRE = ['#ffd36a', '#ff9a2a', '#ff5a1a'];
const STEAM = ['#f4f7ff', '#dfe6f7'];
const WAVES = 14;
const tone = (team: number) => (team ? ADULTS : KIDS);

const v = new THREE.Vector3();
const w = new THREE.Vector3();
const u = new THREE.Vector3();
const m = new THREE.Matrix4();
const q = new THREE.Quaternion();

/** Rings that run out across the ice. */
class Waves {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly fx = new THREE.InstancedBufferAttribute(new Float32Array(WAVES * 2), 2);
  private readonly col = new THREE.InstancedBufferAttribute(new Float32Array(WAVES * 3), 3);
  private readonly list: { x: number; z: number; r: number; t: number; life: number; thin: number }[] = [];
  private readonly c = new THREE.Color();
  private next = 0;

  constructor() {
    const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2) as THREE.BufferGeometry;
    g.setAttribute('aFx', this.fx.setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aCol', this.col.setUsage(THREE.DynamicDrawUsage));
    this.mesh = new THREE.InstancedMesh(
      g,
      new THREE.ShaderMaterial({
        name: 'IceWaves',
        transparent: true,
        depthWrite: false,
        ...LIGHT,
        vertexShader: 'attribute vec2 aFx; attribute vec3 aCol; varying vec2 vP; varying vec2 vF; varying vec3 vC; varying vec2 vR; void main() { vP = position.xz; vF = aFx; vC = aCol; vec4 p = instanceMatrix * vec4(position, 1.0); vR = p.xz; gl_Position = projectionMatrix * modelViewMatrix * p; }',
        fragmentShader: /* glsl */ `
          varying vec2 vP; varying vec2 vF; varying vec3 vC; varying vec2 vR;
          void main() {
            // (they stop at the boards)
            vec2 k = abs(vR) - vec2(${(RINK.HL - RINK.R).toFixed(2)}, ${(RINK.HW - RINK.R).toFixed(2)});
            if (length(max(k, 0.0)) + min(max(k.x, k.y), 0.0) > ${(RINK.R - 0.05).toFixed(2)}) discard;
            float r = length(vP);
            float e = 1.0 - pow(max(0.0, 1.0 - vF.x), 3.0);
            float w = mix(0.17, 0.025, vF.x) * vF.y;
            float a = smoothstep(e - w, e - w * 0.2, r) * (1.0 - smoothstep(e - 0.004, e + 0.012, r));
            gl_FragColor = vec4(mix(vC, vec3(1.0), 0.2 * a) * a * (1.0 - vF.x) * 0.72, 1.0);
          }`,
      }),
      WAVES,
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 2;
    this.mesh.userData.noShadow = true;
    for (let i = 0; i < WAVES; i++) {
      this.list.push({ x: 0, z: 0, r: 0, t: 1, life: 1, thin: 1 });
      this.mesh.setMatrixAt(i, m.makeScale(0, 0, 0));
    }
  }
  ring(x: number, z: number, r: number, color: string, life = 0.55, thin = 1): void {
    const i = this.next;
    this.next = (i + 1) % WAVES;
    Object.assign(this.list[i], { x, z, r, t: 0, life, thin });
    this.c.set(color);
    this.col.setXYZ(i, this.c.r, this.c.g, this.c.b);
    this.col.needsUpdate = true;
  }
  update(dt: number): void {
    for (const [i, o] of this.list.entries()) {
      if (o.t >= 1) continue;
      o.t = Math.min(1, o.t + dt / o.life);
      const s = o.t >= 1 ? 0 : o.r;
      this.mesh.setMatrixAt(i, m.makeScale(s, 1, s).setPosition(o.x, 0.03, o.z));
      this.fx.setXY(i, o.t, o.thin);
      this.fx.needsUpdate = true;
      this.mesh.instanceMatrix.needsUpdate = true;
    }
  }
}

/** Under the ice in front of a goal there's a spring. A big one. */
class Spring {
  readonly root = new THREE.Group();
  private readonly coil = new THREE.Group();
  private readonly plate = new THREE.Group();
  private t = 9;

  constructor(mats: Mats) {
    const pts: THREE.Vector3[] = [];
    for (let i = 0; i <= 90; i++) {
      const a = (i / 90) * Math.PI * 2 * 5;
      pts.push(new THREE.Vector3(Math.cos(a) * 0.5, i / 90, Math.sin(a) * 0.5));
    }
    const b = new Build();
    b.add(mats.get('gloss'), tube(pts, 0.07, 150, 7), '#cfd8ee');
    b.into(this.coil);
    const p = new Build();
    p.add(mats.get('gloss'), box(1.5, 0.16, 1.5, 0.07), (x, _y, z, c) => c.set(Math.floor((x + z + 8) * 2.4) % 2 ? '#ffd23f' : '#1d2340'), [0, 0.06, 0]);
    p.into(this.plate);
    this.root.add(this.coil, this.plate);
    this.root.visible = false;
  }
  fire(x: number, z: number): void {
    this.root.position.set(x, 0, z);
    this.t = 0;
  }
  update(dt: number): void {
    this.t += dt;
    this.root.visible = this.t < 1.5;
    if (!this.root.visible) return;
    const { t } = this;
    const h = t < 0.09 ? (t / 0.09) * 2.7 : t < 1.05 ? 1.7 + Math.exp(-(t - 0.09) * 4.5) * Math.cos((t - 0.09) * 32) * 1.0 : 1.7 * Math.max(0, 1 - (t - 1.05) / 0.4);
    this.coil.scale.set(1, Math.max(0.03, h), 1);
    this.plate.position.y = h;
    this.plate.rotation.z = Math.sin(t * 19) * 0.16 * Math.exp(-t * 3);
  }
}

export class Pitch {
  readonly rink: Rink;
  readonly cars: CarView[];
  readonly balls: BallView[];
  readonly guards: GuardView[] = [];
  private readonly shells: THREE.InstancedMesh;
  private readonly waves = new Waves();
  private readonly spring: Spring;
  private readonly trail: Trail;
  private readonly mats: ReturnType<typeof carMaterials>;
  private readonly flame: THREE.ShaderMaterial;
  private readonly zTex: THREE.Texture;
  private readonly was = Array.from({ length: 4 }, () => ({ x: 0, z: 0, on: false }));
  private readonly ballWas = Array.from({ length: 4 }, () => ({ x: 0, z: 0, on: false }));
  private readonly spray = [0, 0, 0, 0];
  private readonly shellWas = [false, false, false, false];
  /** How close the ball is to going in (0–1): it holds its breath. */
  danger = 0;
  /** 0 = floodlights, 1 = only headlights and neon. */
  dark = 0;
  /** How fast time goes: particles that come "all the time" follow it. */
  private rate = 0;
  private t = 0;
  private readonly density = quality.tier.density;
  private readonly view = new THREE.Quaternion();
  private readonly inv = new THREE.Quaternion();

  constructor(
    world: THREE.Object3D,
    shared: Mats,
    private readonly fx: Fx,
    guards: Guard[],
  ) {
    this.rink = new Rink(shared);
    const { deck } = this.rink;
    world.add(deck);
    this.mats = carMaterials();
    this.cars = [0, 1, 2, 3].map((i) => new CarView(shared, i, this.mats.rubber, this.mats.glass, this.mats.beam));
    for (const c of this.cars) deck.add(c.root);
    const bm = ballMaterials();
    this.flame = bm.flame;
    this.zTex = bm.z;
    this.balls = [0, 1, 2, 3].map((n) => new BallView(shared, n, bm.flame, bm.z));
    for (const b of this.balls) deck.add(b.root);
    for (const g of guards) {
      const o = guardView(g, shared, world, this.rink);
      if (g.kind !== 'kede') deck.add(o.root);
      this.guards.push(o);
    }
    this.shells = new THREE.InstancedMesh(orb(0.52, 16, 12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.85, emissive: '#9fc0ff', emissiveIntensity: 0.25 }), 4);
    this.shells.frustumCulled = false;
    this.spring = new Spring(shared);
    this.trail = new Trail(26, '#bfe0ff');
    deck.add(this.shells, this.waves.mesh, this.spring.root);
    world.add(this.trail.mesh);
  }

  dress(i: number, t: Trim): void {
    this.cars[i].dress(t, true);
  }
  trimOf(kit: { turbo: boolean; big: boolean; plough: boolean; gear: Gear[] }, slot: number, hat: boolean): Trim {
    return { ...plainTrim(), turbo: kit.turbo, big: kit.big, plough: kit.plough, hat, gear: kit.gear.length ? kit.gear[slot % kit.gear.length] : 'horn' };
  }

  /** Everything on the ice that isn't to be seen yet: the older years, blocks of ice, the spring … */
  waiting(): THREE.Object3D[] {
    const out: THREE.Object3D[] = [];
    const people = new Set(this.cars.map((c) => c.fig?.root));
    const look = (o: THREE.Object3D) => {
      if (people.has(o as THREE.Group)) return;
      if (!o.visible) out.push(o);
      o.children.forEach(look);
    };
    look(this.rink.deck);
    return out;
  }

  /** A ring of light on the ice. */
  ring(x: number, z: number, r: number, color: string, life = 0.55): void {
    this.waves.ring(x, z, r, color, life);
  }
  /** Nothing slides across the ice when things are put somewhere else. */
  cut(): void {
    for (const o of [...this.was, ...this.ballWas]) o.on = false;
    this.trail.cut();
  }

  /** Draw this moment. `cam` = who's looking. */
  show(dt: number, f: Frame, cam: THREE.Camera): void {
    this.t += dt;
    this.rate = dt * 60 * Math.max(0.5, this.density);
    const { rink } = this;
    rink.wantX = f.tiltX;
    rink.wantZ = f.tiltZ;
    rink.update(dt, f.half, f.park);
    this.inv.copy(rink.deck.quaternion).invert();
    this.view.copy(cam.quaternion).premultiply(this.inv);
    f.cars.forEach((c, i) => {
      const view = this.cars[i];
      const near = f.balls[0];
      view.eyes.set(near.x, 0, near.z);
      view.update(dt, c, c.steer);
      view.lights = this.dark;
      this.drive(dt, i, f);
    });
    f.balls.forEach((b, i) => {
      const view = this.balls[i];
      if (view.free) return;
      if (b.on && !view.root.visible) view.place(b.x, b.z);
      view.root.visible = b.on;
      const was = this.ballWas[i];
      if (!b.on) {
        was.on = false;
        if (!i) this.trail.cut();
        return;
      }
      view.glow = this.dark;
      view.update(dt, b, i ? 0 : this.danger, this.view, b.r);
      // it leaves a groove in the snow
      if (was.on && b.y < 0.05 && dt > 0) {
        const d = Math.hypot(b.x - was.x, b.z - was.z);
        if (d > 0.02 && d < 3) rink.ice.tracks.add(was.x, was.z, b.x, b.z, 0.5, 0.1, 0);
      }
      Object.assign(was, { x: b.x, z: b.z, on: true });
      if (!i) this.tail(dt, b);
    });
    f.guards.forEach((g, i) => this.guards[i]?.update(dt, g, f.balls[0].x, f.balls[0].z));
    f.shells.forEach((s, i) => {
      const k = s.on ? 1 : 0;
      this.shells.setMatrixAt(i, m.compose(v.set(s.x, 1.3, s.z), q.identity(), w.set(k, k, k)));
      if (s.on && this.shellWas[i]) this.fx.smoke.emit(rink.toWorld(s.x, 1.3, s.z, v), { count: this.some(2), jitter: 0.2, spread: 0.6, colors: SNOW, size: [0.3, 0.7], life: [0.25, 0.5], grow: 0.4 });
      this.shellWas[i] = s.on;
    });
    this.shells.instanceMatrix.needsUpdate = true;
    this.waves.update(dt);
    this.spring.update(dt);
    this.light(f);
  }

  /** `n` things per frame at 60 frames a second, whatever the frames are like. */
  private some(n: number): number {
    const x = n * this.rate;
    return Math.floor(x) + (Math.random() < x % 1 ? 1 : 0);
  }

  // ═════════════════════════════ all the time ═════════════════════════════

  private drive(dt: number, i: number, f: Frame): void {
    const c = f.cars[i];
    const view = this.cars[i];
    const was = this.was[i];
    const { fx, rink } = this;
    if (dt <= 0) return;
    const speed = Math.hypot(c.vx, c.vz);
    const [sy, cy] = [Math.sin(c.yaw), Math.cos(c.yaw)];
    const slip = Math.abs(c.vx * cy - c.vz * sy);
    if (was.on && c.y < 0.06) {
      const d = Math.hypot(c.x - was.x, c.z - was.z);
      if (d > 0.01 && d < 3) {
        const k = Math.min(1, slip / 7);
        for (const s of [-1, 1]) {
          const [ox, oz] = [cy * 0.55 * s, -sy * 0.55 * s];
          rink.ice.tracks.add(was.x + ox, was.z + oz, c.x + ox, c.z + oz, 0.1 + k * 0.2, 0.55 + k * 0.4, k * 0.35);
        }
      }
    }
    Object.assign(was, { x: c.x, z: c.z, on: true });
    // snow from the runners when it slides sideways
    this.spray[i] += (Math.min(1, Math.max(0, slip - 2.2) / 7) - this.spray[i]) * Math.min(1, dt * 12);
    const spray = c.y < 0.1 ? this.spray[i] : 0;
    if (spray > 0.06) {
      const n = this.some(spray * 2.6);
      if (n) {
        const side = c.vx * cy - c.vz * sy > 0 ? 1 : -1;
        rink.toWorld(c.x + cy * side * 1.0, 0.12, c.z - sy * side * 1.0, v);
        fx.smoke.emit(v, { count: n, jitter: 0.4, vel: w.set(c.vx * 0.55, 2.2 + spray * 2.4, c.vz * 0.55), spread: 1.5, colors: SNOW, size: [0.22, 0.6], life: [0.25, 0.6], gravity: 9, drag: 1.4, grow: 1.5 });
        fx.glow.emit(v, { count: Math.random() < 0.5 ? 1 : 0, jitter: 0.5, vel: w.set(c.vx * 0.7, 3.5, c.vz * 0.7), spread: 2, colors: ['#dcecff'], size: [0.05, 0.12], life: [0.3, 0.7], gravity: 11 });
      }
    }
    // the engine: flames when it bumps, more of them with rockets
    const jets = view.trim.turbo;
    const burn = c.dash > 0 ? 0.35 + c.power : c.charge > 0.2 ? c.charge * 0.35 : jets && speed > 5 ? 0.3 : 0;
    if (burn > 0.05) {
      for (const s of [-1, 1]) {
        const n = this.some(burn * (jets ? 2.2 : 1.3));
        if (!n) continue;
        view.nozzle(s, u).applyAxisAngle(UP, c.yaw);
        rink.toWorld(c.x + u.x * view.grow, c.y + u.y * view.grow, c.z + u.z * view.grow, v);
        fx.glow.emit(v, { count: n, jitter: 0.12, vel: w.set(c.vx * 0.3 - sy * 7, 0.4, c.vz * 0.3 - cy * 7), spread: 1.1, colors: FIRE, size: [0.3, 0.7 + burn * 0.5], life: [0.12, 0.3], drag: 2, grow: 0.25 });
      }
    }
    // a kettle about to boil over
    if (c.charge > 0.55 && Math.random() < 0.4 * this.rate) {
      rink.toWorld(c.x, 0.5, c.z, v);
      fx.glow.emit(v, { count: 1, jitter: 1.2, vel: w.set(0, 2.5, 0), spread: 1.2, colors: [tone(i % 2), '#ffffff'], size: [0.12, 0.3], life: [0.25, 0.55] });
    }
    // the magnet hums
    if (c.magnet > 0 && Math.random() < 0.7 * this.rate) {
      view.muzzle(u).applyAxisAngle(UP, c.yaw);
      rink.toWorld(c.x + u.x + sy * REACH.magnet * 0.35 * Math.random(), 1 + Math.random(), c.z + u.z + cy * REACH.magnet * 0.35 * Math.random(), v);
      fx.glow.emit(v, { count: 2, jitter: 0.9, vel: w.set(-sy * 6, 0, -cy * 6), spread: 1, colors: ['#ff5a7a', '#7adfff'], size: [0.1, 0.28], life: [0.15, 0.35] });
    }
  }

  private tail(dt: number, b: Frame['balls'][number]): void {
    const { fx, rink } = this;
    const speed = Math.hypot(b.vx, b.vz);
    const hot = b.fire > 0;
    this.trail.strength += (Math.min(1, Math.max(0, speed - 9) / 14) * (hot ? 0.9 : 0.5) - this.trail.strength) * Math.min(1, dt * 9);
    this.trail.color(hot ? '#ff8a2a' : '#a9d4ff');
    rink.toWorld(b.x, b.y + 0.5, b.z, v);
    this.trail.add(v, hot ? 1.35 : 1.05);
    if (hot) {
      rink.toWorld(b.x, b.y + b.r, b.z, v);
      fx.glow.emit(v, { count: this.some(4), jitter: 1.0, vel: w.set(-b.vx * 0.12, 2.6, -b.vz * 0.12), spread: 1.6, colors: FIRE, size: [0.25, 0.8], life: [0.2, 0.55], drag: 1, grow: 0.3 });
      if (Math.random() < 0.4 * this.rate) fx.smoke.emit(v, { count: 1, jitter: 0.7, vel: w.set(0, 2.5, 0), spread: 0.8, colors: ['#5a5068', '#3c3448'], size: [0.5, 1.1], life: [0.4, 0.8], grow: 1.8 });
      rink.ice.tracks.add(b.x, b.z, b.x + b.vx * dt, b.z + b.vz * dt, 0.7, 0.8, 0);
    } else if (speed > 15 && Math.random() < 0.5 * this.rate) {
      rink.toWorld(b.x, 0.2, b.z, v);
      fx.smoke.emit(v, { count: 1, jitter: 0.6, vel: w.set(b.vx * 0.2, 1.6, b.vz * 0.2), spread: 1, colors: SNOW, size: [0.3, 0.7], life: [0.3, 0.6], gravity: 5, grow: 1.6 });
    }
  }

  /** Small lights on the ice: under the cars, and round a ball on fire. */
  private light(f: Frame): void {
    const { ice } = this.rink;
    const d = this.dark;
    f.cars.forEach((c, i) => {
      const load = Math.max(0, c.charge);
      const k = 0.16 + load * 0.5 + (c.dash > 0 ? c.power * 0.7 : 0) + d * 0.4;
      ice.pool(i, c.x, c.z, 2.0 + load * 0.8 + d * 1.6, tone(i % 2), k * Math.max(0.2, 1 - c.y * 0.3));
    });
    const b = f.balls[0];
    if (b.on) ice.pool(4, b.x, b.z, b.fire > 0 ? 5.5 : 2.6 + d * 2.4, b.fire > 0 ? '#ff7a1a' : '#cfe4ff', b.fire > 0 ? 1.1 : d * 0.5);
    else ice.pool(4, 0, 0, 1, '#000000', 0);
    // the headlights throw a long light in front of them
    for (const i of [0, 1]) {
      const c = f.cars[i + (Math.floor(this.t * 0.001) % 2) * 2];
      ice.pool(5 + i, c.x + Math.sin(c.yaw) * 5.2, c.z + Math.cos(c.yaw) * 5.2, 3.4, '#ffd487', d * 0.55);
    }
  }

  // ═════════════════════════════ when something happens ═════════════════════════════

  /** The blow is felt by the car, the ball, the boards; and there's snow and sparks. */
  blow(e: Blow): void {
    const { fx, rink, waves } = this;
    const at = (y: number) => rink.toWorld(e.x, y, e.z, v);
    const car = this.cars[e.car];
    const other = this.cars[e.other];
    const ball = this.balls[e.ball];
    const dn = this.density;
    const n = (k: number) => Math.max(1, Math.round(k * dn));
    const color = tone(e.car % 2);
    const snow = (k: number, high = 1, y = 0.2) => fx.smoke.emit(at(y), { count: n(16 * k), jitter: 0.5, vel: w.set(e.nx * 3, 3.4 * high, e.nz * 3), spread: 4.2 * Math.sqrt(k), colors: SNOW, size: [0.16, 0.6], life: [0.3, 0.75], gravity: 8, drag: 1.5, grow: 1.6 });
    const stars = (k: number, colors: string[], y = 1.1) => fx.glow.emit(at(y), { count: n(26 * k), jitter: 0.3, vel: w.set(e.nx * 4, 3, e.nz * 4), spread: 8.5 * Math.sqrt(k), colors, size: [0.14, 0.44], life: [0.2, 0.6], gravity: 10, drag: 1.8 });
    switch (e.kind) {
      case 'full':
        waves.ring(e.x, e.z, 3.1, color, 0.45, 1.3);
        break;
      case 'dash':
        if (e.power > 0.3) {
          snow(0.5 + e.power * 0.7, 0.8);
          waves.ring(e.x, e.z, 2.6 + e.power * 2.4, color, 0.5);
          if (e.power > 0.8) fx.flames(rink.toWorld(e.x - e.nx * 1.4, 0.7, e.z - e.nz * 1.4, v), { color: '#ff8a2a', size: 0.55, bits: 0.4 * dn, life: 0.4, noRing: true });
        } else snow(0.22, 0.6);
        break;
      case 'touch':
        ball?.bump(0.1 + e.power * 0.35);
        car?.bump(e.nx, e.nz, 0.1 + e.power * 0.35);
        if (e.power > 0.25) snow(0.25, 0.7);
        break;
      case 'shot':
        ball?.bump(0.35 + e.power * 0.5);
        car?.bump(e.nx, e.nz, 0.3 + e.power * 0.4);
        stars(0.3 + e.power * 0.7, [color, '#ffffff', '#ffe14d']);
        waves.ring(e.x, e.z, 2.4 + e.power * 3.6, '#ffffff', 0.5);
        if (e.power > 0.6) snow(e.power, 1);
        break;
      case 'bump': {
        car?.bump(e.nx, e.nz, 0.2 + e.power * 0.55);
        other?.bump(-e.nx, -e.nz, 0.25 + e.power * 0.6);
        stars(0.25 + e.power * 0.8, [KIDS, ADULTS, '#ffffff', '#ffe14d']);
        if (e.power > 0.45) {
          waves.ring(e.x, e.z, 2.6 + e.power * 2.6, '#fff3c0', 0.45);
          // screws, and somebody's hubcap
          fx.bits.emit(at(1.1), { count: n(12 * e.power), jitter: 0.3, vel: w.set(0, 7, 0), spread: 6, colors: ['#cfd8ee', '#ffcb5e', '#8e99b8'], size: [0.12, 0.3], life: [0.7, 1.3], gravity: 17 });
        }
        break;
      }
      case 'mate':
        other?.bump(-e.nx, -e.nz, 0.5);
        stars(1, [color, '#ffffff'], 0.8);
        waves.ring(e.x, e.z, 4.2, color, 0.55, 1.4);
        snow(0.8, 0.8);
        break;
      case 'wall':
        car?.bump(-e.nx, -e.nz, 0.15 + e.power * 0.6);
        snow(0.3 + e.power * 0.7, 1.3, 1);
        if (e.power > 0.5) fx.bits.emit(at(1), { count: n(8 * e.power), vel: w.set(e.nx * 4, 5, e.nz * 4), spread: 3, colors: ['#ffffff', '#e4323f'], size: [0.1, 0.22], life: [0.5, 1], gravity: 16 });
        break;
      case 'ballwall':
        ball?.bump(e.power * 0.8);
        if (e.power > 0.2) snow(0.3 + e.power, 1.4, 0.9);
        break;
      case 'balldrop':
        ball?.bump(0.3 + e.power * 0.6);
        snow(0.5 + e.power * 1.2, 0.7);
        waves.ring(e.x, e.z, 3 + e.power * 4, '#d8e8ff', 0.6);
        break;
      case 'post':
        ball?.bump(0.4 + e.power * 0.5);
        rink.goalOf(e.x < 0 ? -1 : 1).ring(0.4 + e.power);
        stars(0.8, ['#ffffff', '#ffe14d', '#bfe0ff'], 1.4);
        break;
      case 'save':
        waves.ring(e.x, e.z, 5, '#ffffff', 0.6);
        if (this.guards[e.guard]) stars(0.8, ['#ffffff', '#ffe14d']);
        break;
      case 'fire':
        ball?.bump(0.8);
        fx.flames(at(1.4), { color: '#ff7a1a', size: 1.5, bits: 1.2 * dn, life: 0.6 });
        waves.ring(e.x, e.z, 7, '#ff8a2a', 0.7);
        break;
      case 'doused':
        ball?.bump(0.7);
        car?.bump(0, 0, 0.7);
        fx.smoke.emit(at(1.6), { count: n(26), jitter: 0.9, vel: w.set(0, 4.2, 0), spread: 2.4, colors: STEAM, size: [0.7, 1.6], life: [0.7, 1.5], drag: 1.1, grow: 2 });
        break;
      case 'horn':
        for (const k of [0, 1, 2]) waves.ring(e.x, e.z, REACH.horn * (0.55 + k * 0.32) + 1.2, k % 2 ? '#ffffff' : '#ffe14d', 0.4 + k * 0.13, 0.9);
        this.shout(e.car, 1.35);
        break;
      case 'cannon': {
        this.shout(e.car, 1.4);
        rink.toWorld(e.x + e.nx * 2, 1.4, e.z + e.nz * 2, v);
        fx.flames(v, { color: '#ffb52e', size: 0.7, bits: 0.6 * dn, life: 0.35, noRing: true });
        fx.smoke.emit(v, { count: n(14), jitter: 0.3, vel: w.set(e.nx * 7, 1, e.nz * 7), spread: 2.2, colors: SNOW, size: [0.5, 1.2], life: [0.4, 0.9], drag: 2.4, grow: 2 });
        car?.bump(-e.nx, -e.nz, 0.5);
        break;
      }
      case 'blast':
        fx.smoke.emit(at(1.3), { count: n(14 + 22 * e.power), jitter: 0.5, vel: w.set(e.nx * 4, 3, e.nz * 4), spread: 6 * Math.sqrt(0.3 + e.power), colors: SNOW, size: [0.4, 1.1], life: [0.35, 0.9], gravity: 7, drag: 1.7, grow: 1.6 });
        stars(e.power * 0.6, ['#ffffff', '#bfe0ff'], 1.3);
        if (e.power > 0.5) waves.ring(e.x, e.z, 4.4, '#ffffff', 0.5);
        ball?.bump(0.8);
        other?.bump(-e.nx, -e.nz, 0.8);
        break;
      case 'freeze': {
        this.shout(e.car, 1.35);
        const to = this.cars[e.other]?.root.position;
        const len = to ? Math.hypot(to.x - e.x, to.z - e.z) : REACH.freeze * 0.8;
        const [dx, dz] = to ? [(to.x - e.x) / (len || 1), (to.z - e.z) / (len || 1)] : [e.nx, e.nz];
        for (let i = 0; i < 26; i++) {
          const k = i / 25;
          rink.toWorld(e.x + dx * (1.4 + k * (len - 1.4)), 1.35, e.z + dz * (1.4 + k * (len - 1.4)), v);
          fx.glow.emit(v, { count: n(3), jitter: 0.12 + k * 0.35, vel: w.set(dx * 3, 0.4, dz * 3), spread: 0.9, colors: ['#bff2ff', '#6fd6ff', '#ffffff'], size: [0.25, 0.7], life: [0.2, 0.55], grow: 0.4 });
        }
        break;
      }
      case 'frozen':
        fx.smoke.emit(at(1.2), { count: n(20), jitter: 1.0, spread: 2.6, vel: w.set(0, 1, 0), colors: ['#d5f6ff', '#ffffff'], size: [0.5, 1.2], life: [0.5, 1.1], drag: 1.2, grow: 1.8 });
        waves.ring(e.x, e.z, 3.6, '#8fe6ff', 0.6, 1.4);
        break;
      case 'thaw':
        fx.bits.emit(at(1.3), { count: n(26), jitter: 0.8, vel: w.set(0, 5, 0), spread: 5.5, colors: ['#c9f4ff', '#8fdcff', '#ffffff'], size: [0.16, 0.42], life: [0.6, 1.1], gravity: 16 });
        break;
      case 'magnet':
        waves.ring(e.x, e.z, 4, '#ff5a7a', 0.5, 1.4);
        break;
      case 'parking':
        this.spring.fire(e.x, e.z);
        snow(1.2, 1.3);
        waves.ring(e.x, e.z, 4.6, '#ffd23f', 0.6, 1.3);
        break;
      case 'land':
        car?.bump(0, 1, 0.15 + e.power * 0.35);
        if (e.power > 0.3) snow(e.power, 0.6);
        break;
      case 'burst':
        if (ball) ball.feeling = 'angry';
        ball?.bump(0.9);
        waves.ring(e.x, e.z, 6.5, '#ff5a6a', 0.6, 1.4);
        fx.smoke.emit(at(2.4), { count: n(18), jitter: 0.8, vel: w.set(0, 6, 0), spread: 1.6, colors: STEAM, size: [0.5, 1.2], life: [0.6, 1.1], drag: 1.4, grow: 2 });
        break;
      case 'crumble': {
        const deep = this.guards[e.guard];
        fx.smoke.emit(at(1.4), { count: n(34), jitter: 0.9, vel: w.set(0, 4, 0), spread: 5, colors: SNOW, size: [0.5, 1.4], life: [0.5, 1.2], gravity: 8, drag: 1.2, grow: 1.6 });
        if (deep) waves.ring(e.x, e.z, 5, '#ffffff', 0.6);
        break;
      }
      case 'rebuilt':
        fx.smoke.emit(at(1.2), { count: n(14), jitter: 0.8, spread: 2, vel: w.set(0, 1.5, 0), colors: SNOW, size: [0.4, 1], life: [0.4, 0.8], grow: 1.7 });
        break;
      case 'asleep':
        waves.ring(e.x, e.z, 5, '#a98bff', 0.8, 1.6);
        break;
      default:
        break;
    }
  }

  /** What's screwed on the bonnet jumps when it's used. */
  private readonly jumps = new Map<THREE.Object3D, number>();
  private shout(i: number, k: number): void {
    const o = this.cars[i];
    if (!o) return;
    const g = o.extra(o.trim.gear);
    const s = this.jumps.get(g) ?? g.scale.x;
    this.jumps.set(g, s);
    g.scale.setScalar(s * k);
  }
  /** (Called once per drawn frame: things that jumped fall into place.) */
  settle(dt: number): void {
    for (const [g, s] of this.jumps) g.scale.setScalar(g.scale.x + (s - g.scale.x) * Math.min(1, dt * 11));
  }

  /** The figures in the cars. */
  get crew(): Figure[] {
    return this.cars.flatMap((c) => (c.fig ? [c.fig] : []));
  }

  dispose(): void {
    for (const c of this.cars) c.dispose();
    for (const b of this.balls) b.dispose();
    for (const g of this.guards) g.dispose?.();
    this.rink.dispose();
    this.trail.dispose();
    this.zTex.dispose();
    this.flame.dispose();
    for (const o of Object.values(this.mats)) o.dispose();
    this.shells.geometry.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
