import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import type { Figure, Pose } from '../../figures/figure.ts';
import { behind, buildModel, monsterFrame, wheelGeometry, type Make, type Model, type Mover } from './race-karts.ts';
import { TOP, type Blow, type Kart } from './race-rules.ts';
import type { Race } from './race-sim.ts';
import { Stand, freeze, rough, toyMaterial } from './race-toy.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A vehicle on the road, as one sees it: the body on its springs, the wheels
//  that grip and slide, the lamp that sways, and the one who drives – who leans
//  into the bends, looks back at whoever is close, holds on to the hat, and
//  panics. The logic (race-sim.ts) only knows a point that moves.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const m0 = new THREE.Matrix4();
const m1 = new THREE.Matrix4();
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const e0 = new THREE.Euler();

/** Something on a spring. */
class Spring {
  x = 0;
  v = 0;
  constructor(
    private readonly k: number,
    private readonly c: number,
  ) {}
  step(to: number, dt: number): number {
    // (small steps: a slow computer must not make it explode)
    let left = Math.min(dt, 0.1);
    while (left > 1e-5) {
      const h = Math.min(left, 0.012);
      this.v += ((to - this.x) * this.k - this.v * this.c) * h;
      this.x += this.v * h;
      left -= h;
    }
    return this.x;
  }
}

/** The size of the vehicles in the world, and of the figure in its seat. */
export const SIZE = 0.94;
const FIG = 0.92;
const HIPS = 0.72;

/** What sits on the giant's frame: how high the lower vehicle stands. */
const DECK = 1.75;

export class Cart {
  readonly root = new THREE.Group();
  /** Follows the road's slope. */
  readonly lean = new THREE.Group();
  /** On springs. */
  readonly body = new THREE.Group();
  /** What one can only see up close. */
  private readonly full = new THREE.Group();
  readonly model: Model;
  readonly stand: Stand;
  /** The same eyes and mouth as the driver's, on the rough copy. */
  private readonly faces: THREE.Mesh[];
  private readonly helm: THREE.Mesh;
  private readonly movers: { obj: THREE.Mesh; m: Mover; x: Spring; z: Spring }[] = [];
  private readonly fire: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  // ── springs ──
  private readonly up = new Spring(210, 15);
  private readonly roll = new Spring(120, 11);
  private readonly nose = new Spring(130, 12);
  private readonly squash = new Spring(260, 13);
  /** How much the nose points further into the bend than the way it goes. */
  private skew = 0;
  private spinFrom = 0;
  private turns = 0;
  private flip = 0;
  private flipFor = 0;
  private trickT = 0;
  private was = { v: 0, yaw: 0, vy: 0, flat: 0 };
  private slope = { f: 0, r: 0 };
  private rollBy = 0;
  private fast = 0;

  // ── the driver ──
  private cheer = 0;
  private back = 0;
  private backSide = 1;
  private backCool = 1 + Math.random() * 2;
  private hat = 0;
  private panic = 0;
  private wave = 0;
  private t = Math.random() * 9;
  /** The hum of the engine, felt in the body: how far it has come. */
  private hum = 0;
  /** It stands on top of something (the giant): height above the road, and how much it sways. */
  private mount = 0;
  mountTo = 0;
  /** 0–1: the wheels are folded away. */
  tucked = 0;
  /** Hanging in the air over the race (after the finish). */
  aloft = false;
  /** Before the start: which way the camera is (turn of the head). */
  gaze: number | null = null;
  readonly wheelTurn = [0, 0];
  steerAngle = 0;
  private helmAngle = 0;

  constructor(
    readonly kart: Kart,
    readonly fig: Figure,
    readonly make: Make,
  ) {
    const team = kart.team;
    const m = (this.model = buildModel(make, team));
    this.root.add(this.lean);
    this.lean.add(this.body);
    this.root.scale.setScalar(SIZE);
    const mat = toyMaterial();
    const shell = new THREE.Mesh(m.body, mat);
    this.helm = new THREE.Mesh(m.helm.geo, mat);
    this.helm.position.set(...m.helm.at);
    this.helm.rotation.order = 'XYZ';
    this.helm.rotation.x = -m.helm.tilt;
    this.full.add(shell, this.helm);
    for (const v of m.movers) {
      const obj = new THREE.Mesh(v.geo, mat);
      obj.position.set(...v.at);
      this.full.add(obj);
      this.movers.push({ obj, m: v, x: new Spring(v.stiff, v.calm), z: new Spring(v.stiff, v.calm) });
    }
    const f = fig.root;
    f.removeFromParent();
    f.scale.setScalar(FIG);
    f.rotation.set(0, 0, 0);
    f.position.set(m.seat[0], m.seat[1] - HIPS * FIG, m.seat[2]);
    fig.shadow.visible = false;
    fig.beatFree = false;
    fig.sit(behind(m, FIG));
    if (!m.legs) for (const l of fig.legs) l.visible = false;
    fig.play(null);
    fig.pose({ a0: [-1.2, 0.2], a1: [-1.2, 0.2], l0: [-1.42, 0.12], l1: [-1.42, 0.12] }, 1);
    this.full.add(f);
    this.body.add(this.full);
    // (it's the update that hides the skin of legs that aren't there)
    fig.update(0);
    // the copy for a distance: everything in one piece
    const at = (o: THREE.Object3D) => {
      o.updateMatrix();
      return o.matrix.clone();
    };
    this.stand = new Stand(rough([{ geo: m.body }, { geo: m.helm.geo, at: at(this.helm) }, ...this.movers.map((q) => ({ geo: q.m.geo, at: at(q.obj) })), { geo: freeze(f, this.body) }], 0.15));
    this.body.add(this.stand);
    // … but for the face, which has its own shader to move it: it's there twice, and lives in both places
    this.faces = [fig.face.eyes, fig.face.mouth].map((o) => {
      const twin = new THREE.Mesh(o.geometry, o.material);
      twin.matrixAutoUpdate = false;
      twin.matrix.copy(this.body.matrixWorld).invert().multiply(o.matrixWorld);
      twin.renderOrder = o.renderOrder;
      twin.receiveShadow = true;
      twin.visible = false;
      this.stand.add(twin);
      return twin;
    });
    this.full.traverse((o) => {
      const x = o as THREE.Mesh;
      if (!x.isMesh) return;
      x.castShadow = false;
      x.userData.noCast = true;
      x.receiveShadow = !x.userData.noShadow;
    });
    this.fire = flames(m.exhaust);
    this.body.add(this.fire);
  }

  /** Puts the figure back as it was (the podium wants it whole). From now on nobody sits in it. */
  release(): void {
    this.fig.sit(null);
    for (const l of this.fig.legs) l.visible = true;
    this.fig.body.scale.set(1, 1, 1);
    this.root.visible = false;
    this.empty = true;
    // the rough copy still has its driver; so now the vehicle itself throws the shadow
    this.stand.visible = false;
    this.full.visible = true;
    for (const o of this.full.children) if (o !== this.fig.root) o.castShadow = true;
  }
  private empty = false;

  /** Near a camera one sees all of it, far away only the rough copy (`face` = close enough to see who it is). */
  detail(near: boolean, face = false): void {
    if (this.empty) return;
    this.full.visible = near;
    this.stand.far = !near;
    for (const m of this.faces) m.visible = !near && face;
  }

  // ───────────────────────────── what happens to it ─────────────────────────────

  landed(v: number): void {
    this.up.v -= Math.min(5, v * 0.34);
    this.squash.v -= Math.min(5, v * 0.42);
  }
  hopped(): void {
    this.up.v += 1.6;
    this.squash.v += 3.2;
  }
  bumped(side: number, v: number): void {
    this.roll.v += side * Math.min(5, 1.2 + v * 0.45);
    this.squash.v -= Math.min(3, v * 0.3);
  }
  kicked(k = 1): void {
    this.nose.v -= 2.6 * k;
    this.squash.v += 2.2 * k;
  }
  tricked(): void {
    this.trickT = 0.52;
    this.cheer = 1;
  }
  hit(how: Blow): void {
    const k = this.kart;
    this.spinFrom = Math.max(0.3, k.spin);
    this.turns = how === 'skud' ? 1 : how === 'kaede' ? 3 : 2;
    if (how === 'bombe' || how === 'viggo' || how === 'tramp') this.flip = this.flipFor = 0.78;
    this.cheer = this.hat = this.back = 0;
    this.fig.mood(how === 'flad' || how === 'arm' ? 'wow' : 'dizzy', 1.6);
    this.squash.v -= 5;
  }
  /** Hooray, for so many seconds. */
  glad(secs: number): void {
    if (this.panic > 0) return;
    this.cheer = Math.max(this.cheer, secs);
    this.fig.mood('happy', secs + 0.4);
  }
  scared(secs: number): void {
    if (this.panic <= 0) this.fig.mood('scream', secs);
    this.panic = Math.max(this.panic, secs);
    this.cheer = 0;
  }

  // ───────────────────────────── per frame ─────────────────────────────

  update(dt: number, race: Race, ready: boolean): void {
    const k = this.kart;
    const T = race.track;
    this.t += dt;
    const h = Math.max(dt, 1e-3);
    const { root, body, lean } = this;

    // ── the road under it ──
    const s = T.wrap(k.dist);
    let f = 0;
    let r = 0;
    if (!k.fly && !this.aloft) {
      const [c, q] = [Math.cos(k.rel), Math.sin(k.rel)];
      const [da, db] = [(T.height(s + 1.3, k.lat) - T.height(s - 1.3, k.lat)) / 2.6, (T.height(s, k.lat + 1) - T.height(s, k.lat - 1)) / 2];
      f = da * c + db * q;
      r = -da * q + db * c;
      if (k.air > 0) f = lerp(f, clamp(k.vy / Math.max(8, k.v), -0.7, 0.7), 0.75);
    } else if (k.fly) f = clamp(k.vy / Math.max(9, 22), -1, 1);
    const g = damp(k.air > 0 ? 6 : 16, dt);
    this.slope.f += (clamp(f, -1, 1) - this.slope.f) * g;
    this.slope.r += (clamp(r, -0.5, 0.5) - this.slope.r) * g;
    lean.rotation.x = -Math.atan(this.slope.f);
    lean.rotation.z = -Math.atan(this.slope.r);

    // ── which way it points ──
    const into = k.drift * k.steer;
    const want = k.drift ? -k.drift * (0.4 + 0.2 * Math.max(-0.4, into)) : k.free && !this.aloft ? -k.steer * 0.07 : 0;
    this.skew += (want - this.skew) * damp(k.drift ? 9 : 7, dt);
    let turn = 0;
    if (k.spin > 0) {
      const p = 1 - k.spin / this.spinFrom;
      turn = this.turns * TAU * (1 - (1 - p) ** 2.2) * (k.index % 2 ? 1 : -1);
    }
    if (this.trickT > 0) {
      this.trickT = Math.max(0, this.trickT - dt);
      turn += TAU * smoothstep(1 - this.trickT / 0.52, 0, 1);
    }
    root.position.copy(k.pos);
    root.rotation.y = k.yaw + this.skew + turn;

    // ── the springs ──
    const acc = clamp((k.v - this.was.v) / h, -60, 60);
    this.was.v = k.v;
    const speed = clamp(k.v / TOP, 0, 1.6);
    const busy = ready ? 1 : 0.4;
    this.hum += dt * (31 + speed * 9);
    const rattle = Math.sin(this.hum) * (k.air > 0 || this.aloft ? 0 : 0.007 + 0.008 * (1 - Math.min(1, speed)) * busy) + (k.offRoad ? Math.sin(this.t * 31) * 0.03 * speed : 0);
    this.up.step(0, dt);
    this.roll.step(k.free ? -(k.steer * 0.1 * speed + k.drift * 0.13) : 0, dt);
    this.nose.step(clamp(-acc * 0.0045, -0.14, 0.12) - (k.boost > 0 ? 0.05 : 0), dt);
    this.squash.step(k.air > 0 ? clamp(k.vy * 0.012, -0.06, 0.12) : 0, dt);
    this.mount += (this.mountTo - this.mount) * damp(9, dt);
    body.position.y = this.up.x + rattle + this.mount;
    body.rotation.set(this.nose.x, 0, this.roll.x + (this.mount > 1 ? Math.sin(this.t * 5.3 + k.index) * 0.035 : 0));

    // head over heels
    if (this.flip > 0) {
      this.flip = Math.max(0, this.flip - dt);
      const p = 1 - this.flip / this.flipFor;
      const a = TAU * (1 - (1 - p) ** 1.6);
      body.rotation.x -= a;
      body.position.y += 1.1 * (1 - Math.cos(a)) * 0.5;
    }
    // caught in the snowball
    if (k.rolled > 0) {
      this.rollBy += dt * 9.5;
      body.rotation.x += this.rollBy;
      body.position.y += 1.15;
      body.position.y -= Math.cos(this.rollBy) * 0.9;
      body.position.z = -Math.sin(this.rollBy) * 0.9;
    } else {
      this.rollBy = 0;
      body.position.z = 0;
    }

    // ── squeezed ──
    const q = clamp(this.squash.x, -0.45, 0.4);
    let [sx, sy, sz] = [1 - q * 0.5, 1 + q, 1 - q * 0.42];
    if (k.flat > 0) {
      // like a pancake, and back with a pop
      const p = k.flat < 0.22 ? smoothstep(k.flat, 0, 0.22) : 1;
      sy = lerp(sy, 0.13 + 0.03 * Math.sin(this.t * 30), p);
      sx = lerp(sx, 1.32, p);
      sz = lerp(sz, 1.24, p);
    } else if (this.was.flat > 0) {
      this.squash.v = 7;
      this.up.v = 2.5;
    }
    this.was.flat = k.flat;
    body.scale.set(sx, sy, sz);

    // ── wheels ──
    for (let i = 0; i < 2; i++) {
      const rad = this.model.axles[i][2] * SIZE;
      const slide = i === 1 && (k.drift !== 0 || k.boost > 0) ? 1.35 : 1;
      this.wheelTurn[i] = (this.wheelTurn[i] + ((k.v * slide) / rad) * dt) % TAU;
    }
    const st = k.drift ? k.drift * 0.5 - k.steer * 0.25 : -k.steer * 0.42;
    this.steerAngle += (st - this.steerAngle) * damp(14, dt);
    this.helm.rotation.set(-this.model.helm.tilt, 0, 0);
    this.helmAngle += (clamp(k.drift ? -k.drift * 0.9 + k.steer * 0.7 : k.steer * 1.15, -1.5, 1.5) - this.helmAngle) * damp(16, dt);
    this.helm.rotateZ(this.helmAngle);

    // ── whatever hangs loose: jolts that it feels in its own directions ──
    let dyaw = k.yaw - this.was.yaw;
    dyaw = Math.atan2(Math.sin(dyaw), Math.cos(dyaw)) / h;
    this.was.yaw = k.yaw;
    const side = clamp(dyaw * k.v, -45, 45);
    const jolt = clamp((k.vy - this.was.vy) / h, -80, 80);
    this.was.vy = k.vy;
    for (const o of this.movers) {
      const gust = Math.sin(this.t * 7.1 + o.m.stiff) * 0.03 * speed;
      o.x.step(clamp(-acc * 0.012 - 0.1 * speed - jolt * 0.004, -0.8, 0.8) * o.m.give + gust, dt);
      o.z.step(clamp(-side * 0.012 + (k.spin > 0 ? 0.5 : 0), -0.8, 0.8) * o.m.give + gust * 0.6, dt);
      o.obj.rotation.set(clamp(o.x.x, -0.75, 0.75), 0, clamp(o.z.x, -0.75, 0.75));
    }

    // ── fire from the pipes ──
    const heat = Math.max(k.boost > 0 ? Math.min(1, k.boost * 3) : ready && k.v < 1 ? 0.12 : 0, k.racing ? k.spurt * 0.6 : 0);
    this.fast += (heat - this.fast) * damp(14, dt);
    this.fire.visible = this.fast > 0.03;
    this.fire.material.uniforms.uK.value = this.fast;
    this.fire.material.uniforms.uTime.value = this.t + k.index;

    if (!this.empty) this.drive(dt, race, ready);
  }

  /** The one at the wheel. */
  private drive(dt: number, race: Race, ready: boolean): void {
    const k = this.kart;
    const { fig } = this;
    this.cheer = Math.max(0, this.cheer - dt);
    this.panic = Math.max(0, this.panic - dt);
    this.back = Math.max(0, this.back - dt);
    this.backCool -= dt;
    this.hat = lerp(this.hat, k.boost > 0.12 || k.spurt > 0.5 || k.star > 0 || (k.air > 0 && k.leap) || k.fly ? 1 : 0, damp(7, dt));
    // who is that behind me?
    if (this.backCool <= 0 && k.free && k.racing && ready) {
      this.backCool = 1.1 + Math.random() * 1.6;
      for (const o of race.karts) {
        if (o === k || !o.racing || o.fly) continue;
        const d = k.dist - o.dist;
        if (d < 1.5 || d > (race.isGiant(o) ? 26 : 9)) continue;
        this.back = 0.75;
        this.backSide = o.lat > k.lat ? 1 : -1;
        this.fig.mood(race.isGiant(o) && o.team !== k.team ? 'scream' : o.team === k.team ? 'happy' : 'wow', 1);
        this.backCool = 2.6 + Math.random() * 2;
        break;
      }
    }
    const st = k.free ? k.steer : 0;
    const p: Pose = {
      a0: [-1.22 + st * 0.3 + (k.drift ? k.drift * 0.2 : 0), 0.1],
      a1: [-1.22 - st * 0.3 - (k.drift ? k.drift * 0.2 : 0), 0.1],
      l0: [-1.42, 0.12],
      l1: [-1.42, 0.12],
      rx: 0.05 - 0.2 * this.hat,
      rz: st * 0.16 + k.drift * 0.17,
      hy: -st * 0.42 - k.drift * 0.36,
      hz: st * 0.08,
      hx: 0.02 - 0.05 * this.hat,
    };
    if (!ready) {
      // waiting for the lights: they rev, and look at each other
      p.hy = this.gaze ?? Math.sin(this.t * 0.9 + k.index * 1.7) * 0.75;
      p.rx = 0.04 + Math.sin(this.t * 6) * 0.02;
    }
    if (this.back > 0) {
      const b = Math.sin(clamp((0.75 - this.back) / 0.75, 0, 1) * Math.PI) ** 0.5;
      p.ry = -this.backSide * 0.5 * b;
      p.hy = -this.backSide * 1.15 * b;
      p[this.backSide > 0 ? 'a0' : 'a1'] = [-0.4, 0.5];
    }
    if (this.hat > 0.25 && this.cheer <= 0) p.a1 = [lerp(-1.2, -2.86, this.hat), lerp(0.1, -0.22, this.hat)];
    if (this.cheer > 0) {
      this.wave += dt * 15;
      p.a0 = [-2.75 + Math.sin(this.wave) * 0.3, 0.42];
      if (k.air > 0 || k.fly || this.aloft) p.a1 = [-2.75 - Math.sin(this.wave) * 0.3, 0.42];
      p.y = Math.abs(Math.sin(this.wave * 0.5)) * 0.07;
      p.hx = -0.16;
    }
    if (this.panic > 0 || k.tangled > 0) {
      this.wave += dt * 24;
      p.a0 = [-2.4 + Math.sin(this.wave) * 0.5, 0.35];
      p.a1 = [-2.4 - Math.sin(this.wave) * 0.5, 0.35];
      p.hy = Math.sin(this.wave * 0.4) * 0.8;
    }
    if (k.spin > 0 || k.rolled > 0 || k.flat > 0) {
      this.wave += dt * 17;
      p.a0 = [-2.5 + Math.sin(this.wave) * 0.6, 0.7];
      p.a1 = [-2.5 + Math.cos(this.wave) * 0.6, 0.7];
      p.hz = Math.sin(this.wave * 0.7) * 0.4;
      p.hx = Math.cos(this.wave * 0.7) * 0.3;
      p.rz = Math.sin(this.wave * 0.5) * 0.25;
    }
    if (k.boost > 0.2 && k.free && this.cheer <= 0 && !fig.playing) fig.mood(k.boost > 1 ? 'wow' : 'happy', 0.5);
    fig.pose(p, damp(this.cheer > 0 || k.spin > 0 ? 18 : 11, dt));
  }

  /** Where the wheels are in the world. */
  wheel(axle: 0 | 1, side: 1 | -1, out: THREE.Matrix4): THREE.Matrix4 {
    const [z, x, r] = this.model.axles[axle];
    const k = this.kart;
    const bob = k.air > 0 || this.aloft || k.fly ? -0.09 : 0;
    const flat = k.flat > 0.1 ? 1 : 0;
    // squashed, they lie down on their sides
    q0.setFromEuler(e0.set(0, axle === 0 ? this.steerAngle : 0, flat ? side * 1.25 : 0, 'YZX'));
    q1.setFromAxisAngle(v1.set(1, 0, 0), this.wheelTurn[axle]);
    q0.multiply(q1);
    const s = r * (1 - this.tucked);
    m0.compose(v0.set(side * x * (1 + flat * 0.18), r * (flat ? 0.4 : 1) + bob, z), q0, v1.set(s, s, s));
    return out.multiplyMatrices(this.lean.matrixWorld, m0);
  }

  /** Where a wheel touches the road, for sparks and tracks. */
  tyre(side: 1 | -1, out: THREE.Vector3): THREE.Vector3 {
    const [z, x] = this.model.axles[1];
    return out.set(side * x, 0.08, z).applyMatrix4(this.lean.matrixWorld);
  }
  /** The end of a pipe. */
  pipe(i: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(...this.model.exhaust[i]).applyMatrix4(this.body.matrixWorld);
  }
  /** Where the string of lights is tied. */
  hook(back: boolean, out: THREE.Vector3): THREE.Vector3 {
    return out.set(...(back ? this.model.tail : this.model.nose)).applyMatrix4(this.body.matrixWorld);
  }
  /** Over the driver's head. */
  top(out: THREE.Vector3): THREE.Vector3 {
    const [x, y, z] = this.model.seat;
    return out.set(x, y + 1.9, z).applyMatrix4(this.body.matrixWorld);
  }

  dispose(): void {
    this.stand.geometry.dispose();
    this.fire.material.dispose();
  }
}

/** Tongues of fire at the ends of the pipes, all in one piece. They point backwards. */
function flames(pipes: readonly (readonly [number, number, number])[]): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const pos: number[] = [];
  const at: number[] = [];
  const idx: number[] = [];
  for (const [i, p] of pipes.entries())
    for (const turn of [0, 1, 2]) {
      // three crossed leaves look like a round flame from every side
      const a = (turn / 3) * Math.PI;
      const from = pos.length / 3;
      for (const [u, v] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
        pos.push(Math.cos(a) * u * 0.3, Math.sin(a) * u * 0.3, -v);
        at.push(...p, u, v, i);
      }
      idx.push(from, from + 1, from + 2, from + 2, from + 1, from + 3);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const b = new THREE.InterleavedBuffer(new Float32Array(at), 6);
  g.setAttribute('pipe', new THREE.InterleavedBufferAttribute(b, 3, 0));
  g.setAttribute('leaf', new THREE.InterleavedBufferAttribute(b, 3, 3));
  g.setIndex(idx);
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1, -2), 4);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uK: { value: 0 }, uTime: { value: 0 }, uTip: { value: new THREE.Color('#ff5a1a') }, uCore: { value: new THREE.Color('#ffe9a0') } },
      vertexShader: /* glsl */ `
        attribute vec3 pipe, leaf; uniform float uK, uTime; varying vec2 vL;
        void main() {
          vL = leaf.xy;
          float wag = sin(uTime * 41.0 + leaf.z * 2.0) * 0.12 + sin(uTime * 23.0 + leaf.z) * 0.1;
          float len = (0.35 + 1.5 * uK) * (1.0 + wag);
          vec3 p = pipe + vec3(position.xy * (0.55 + 0.6 * uK), position.z * len);
          p.xy += leaf.y * leaf.y * vec2(sin(uTime * 17.0 + leaf.z), cos(uTime * 13.0)) * 0.1;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        uniform float uK; uniform vec3 uTip, uCore; varying vec2 vL;
        void main() {
          float w = mix(1.0, 0.12, pow(max(vL.y, 0.0), 0.8)); float x = abs(vL.x) / w;
          float a = (1.0 - smoothstep(0.2, 1.0, x)) * (1.0 - smoothstep(0.55, 1.0, vL.y)) * smoothstep(0.0, 0.05, vL.y + 0.02);
          vec3 c = mix(uTip, uCore, (1.0 - smoothstep(0.0, 0.8, x + vL.y * 0.75)));
          gl_FragColor = vec4(c * 1.9, a * min(1.0, uK * 1.6));
        }`,
    }),
  );
  m.userData.noShadow = true;
  m.renderOrder = 5;
  return m;
}

/** Colour of the flames: orange for most turbos, and the drift's own colour. */
export function fireColor(c: Cart, tip: THREE.ColorRepresentation, core: THREE.ColorRepresentation = '#ffe9a0'): void {
  const u = (c.body.children.find((o) => o.renderOrder === 5) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms;
  (u.uTip.value as THREE.Color).set(tip);
  (u.uCore.value as THREE.Color).set(core);
}

// ───────────────────────────── all the wheels ─────────────────────────────

/** A soft dark spot. */
function spot(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const x = c.getContext('2d')!;
  const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
  for (const [at, a] of [[0, 1], [0.45, 0.85], [0.75, 0.32], [1, 0]]) g.addColorStop(at, `rgba(255,255,255,${a})`);
  x.fillStyle = g;
  x.fillRect(0, 0, 64, 64);
  return new THREE.CanvasTexture(c);
}

const HUGE = { r: 1.5, x: 1.95, z: 1.75 };

/** All the wheels in one draw call: four on each vehicle and four under the giant. */
export class Wheels {
  readonly mesh: THREE.InstancedMesh;
  /** Soft dark spots under the vehicles: they stand on the road, and one can see how high they jump. */
  readonly spots: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** Which vehicle each wheel belongs to (10 + number): they fade and shine together. */
  private readonly whose: THREE.InstancedBufferAttribute;

  constructor(readonly carts: readonly Cart[]) {
    const g = wheelGeometry();
    this.whose = new THREE.InstancedBufferAttribute(new Float32Array(carts.length * 4 + 4).map((_, i) => Math.floor(i / 4) + 10), 1);
    g.setAttribute('whose', this.whose);
    this.mesh = new THREE.InstancedMesh(g, toyMaterial(), carts.length * 4 + 4);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    carts.forEach((c, i) => {
      const col = new THREE.Color(CONFIG.teams[c.kart.team].color);
      for (let j = 0; j < 4; j++) this.mesh.setColorAt(i * 4 + j, col);
    });
    for (let j = 0; j < 4; j++) {
      this.mesh.setColorAt(carts.length * 4 + j, new THREE.Color('#ffffff'));
      this.mesh.setMatrixAt(carts.length * 4 + j, m0.makeScale(0, 0, 0));
    }
    this.spots = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: spot(), color: '#000000', transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), carts.length);
    this.spots.frustumCulled = false;
    this.spots.userData.noShadow = true;
    this.spots.renderOrder = 1;
  }

  update(race: Race, giant: Monster | null): void {
    let i = 0;
    this.carts.forEach((c, n) => {
      for (const axle of [0, 1] as const) for (const side of [1, -1] as const) this.mesh.setMatrixAt(i++, c.root.visible ? c.wheel(axle, side, m1) : m1.makeScale(0, 0, 0));
      const k = c.kart;
      const up = clamp((k.pos.y - k.floor) / 7, 0, 1);
      const size = c.aloft || race.rides(k) || !c.root.visible ? 0 : 1 - up * 0.7;
      const big = race.isGiant(k) ? 1.7 : 1;
      q0.setFromEuler(e0.set(c.lean.rotation.x, 0, c.lean.rotation.z)).premultiply(q1.setFromAxisAngle(v1.set(0, 1, 0), c.root.rotation.y));
      this.spots.setMatrixAt(n, m0.compose(v0.set(k.pos.x, k.floor + 0.05, k.pos.z), q0, v1.set(3.4 * size * big, 1, 4.6 * size * big)));
    });
    const lead = giant?.lead ? this.carts.indexOf(giant.lead) + 10 : 0;
    if (lead && this.whose.getX(i) !== lead) {
      for (let j = 0; j < 4; j++) this.whose.setX(i + j, lead);
      this.whose.needsUpdate = true;
    }
    for (let j = 0; j < 4; j++) this.mesh.setMatrixAt(i++, giant ? giant.wheel(j, m1) : m1.makeScale(0, 0, 0));
    this.mesh.instanceMatrix.needsUpdate = true;
    this.spots.instanceMatrix.needsUpdate = true;
  }
}

// ───────────────────────────── the headlamps ─────────────────────────────

/** What the headlamps throw on the road when it's dark: two soft cones that follow its bends and hills. */
export class Beams {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** 0 = daylight, 1 = night. */
  k = 0;
  private readonly at: THREE.BufferAttribute;
  private readonly on: THREE.BufferAttribute;
  private readonly lit: number[] = [];

  constructor(n: number) {
    const N = Beams.STEPS;
    const uv: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      const from = i * (N + 1) * 2;
      for (let j = 0; j <= N; j++) {
        uv.push(-1, j / N, 1, j / N);
        if (j < N) idx.push(from + j * 2, from + j * 2 + 1, from + j * 2 + 2, from + j * 2 + 2, from + j * 2 + 1, from + j * 2 + 3);
      }
      this.lit.push(0);
    }
    const g = new THREE.BufferGeometry();
    const count = n * (N + 1) * 2;
    this.at = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.on = new THREE.BufferAttribute(new Float32Array(count), 1).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('position', this.at);
    g.setAttribute('cone', new THREE.Float32BufferAttribute(uv, 2));
    g.setAttribute('lit', this.on);
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -5,
        polygonOffsetUnits: -5,
        // light makes what's there brighter; it doesn't lie on top of it like fog
        blending: THREE.CustomBlending,
        blendSrc: THREE.DstColorFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
        vertexShader: /* glsl */ `
          attribute vec2 cone; attribute float lit; varying vec2 vC; varying float vK;
          void main() { vC = cone; vK = lit; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vC; varying float vK;
          void main() {
            // Along the strip's edge antialiasing reads the numbers a little outside it, and pow() of something negative isn't
            // defined: many graphics cards answer with a black point, and that was a black line across the road in front of everybody.
            float v = clamp(vC.y, 0.0, 1.0); float c = 0.3 + 0.12 * v; float w = 0.2 + 0.24 * v;
            vec2 x = vec2(vC.x - c, vC.x + c) / w; vec2 lamp = exp(-x * x);
            float a = (lamp.x + lamp.y) * pow(1.0 - v, 1.5) * smoothstep(0.0, 0.05, v) * (1.0 - smoothstep(0.7, 1.0, abs(vC.x)));
            gl_FragColor = vec4(vec3(1.0, 0.82, 0.52) * a * vK, 1.0);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.userData.noShadow = true;
    this.mesh.renderOrder = 1;
  }
  private static readonly STEPS = 8;

  update(dt: number, race: Race, carts: readonly Cart[]): void {
    this.mesh.visible = this.k > 0.01;
    if (!this.mesh.visible) return;
    const T = race.track;
    const N = Beams.STEPS;
    let i = 0;
    carts.forEach((c, n) => {
      const k = c.kart;
      const want = k.fly || c.aloft || !c.root.visible || race.rides(k) || k.flat > 0 ? 0 : 1;
      this.lit[n] += (want - this.lit[n]) * damp(8, dt);
      const big = race.isGiant(k) ? 1.5 : 1;
      const rel = k.rel - (c.root.rotation.y - k.yaw);
      const [q, s] = [Math.cos(rel), Math.sin(rel)];
      for (let j = 0; j <= N; j++) {
        const F = 1.7 + (j / N) ** 1.3 * 15 * big;
        for (const side of [-1, 1]) {
          const R = side * (1.15 + (j / N) * 3.4) * big;
          const [at, lat] = [T.wrap(k.dist + F * q - R * s), k.lat + F * s + R * q];
          T.point(at, lat, 0, v0);
          this.at.setXYZ(i, v0.x, T.height(at, clamp(lat, -T.wall, T.wall)) + 0.06, v0.z);
          this.on.setX(i, this.lit[n] * this.k);
          i++;
        }
      }
    });
    this.at.needsUpdate = true;
    this.on.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// ───────────────────────────── the giant ─────────────────────────────

/** Two vehicles on one frame with four huge wheels. */
export class Monster {
  readonly root = new THREE.Group();
  private readonly lean = new THREE.Group();
  private readonly frame: THREE.Mesh;
  private readonly bounce = new Spring(120, 8);
  private grow = new Spring(150, 11);
  private turn = 0;
  private steer = 0;
  on = false;
  lead: Cart | null = null;
  rider: Cart | null = null;

  constructor(readonly team: TeamId) {
    this.frame = new THREE.Mesh(monsterFrame(team), toyMaterial());
    this.frame.castShadow = this.frame.receiveShadow = true;
    this.lean.add(this.frame);
    this.root.add(this.lean);
    this.root.visible = false;
  }

  start(lead: Cart, rider: Cart): void {
    this.on = true;
    this.lead = lead;
    this.rider = rider;
    this.root.visible = true;
    this.grow.x = 0.2;
    this.grow.v = 6;
    lead.mountTo = DECK;
    rider.mountTo = DECK + lead.model.high * 0.98;
    lead.tucked = rider.tucked = 1;
  }

  stop(): void {
    this.on = false;
    this.root.visible = false;
    for (const c of [this.lead, this.rider]) {
      if (!c) continue;
      c.mountTo = 0;
      c.tucked = 0;
    }
    this.lead = this.rider = null;
  }

  bump(v: number): void {
    this.bounce.v -= v;
  }

  update(dt: number): void {
    const c = this.lead;
    if (!this.on || !c) return;
    const k = c.kart;
    this.root.position.copy(c.root.position);
    this.root.rotation.y = c.root.rotation.y;
    this.lean.rotation.copy(c.lean.rotation);
    this.grow.step(1, dt);
    this.bounce.step(0, dt);
    this.root.scale.setScalar(Math.max(0.05, this.grow.x));
    this.frame.position.y = this.bounce.x * 0.2;
    this.turn = (this.turn + (k.v / HUGE.r) * dt) % TAU;
    this.steer += (-k.steer * 0.4 - this.steer) * damp(10, dt);
    this.root.updateMatrixWorld(true);
  }

  wheel(i: number, out: THREE.Matrix4): THREE.Matrix4 {
    if (!this.on) return out.makeScale(0, 0, 0);
    const [front, side] = [i < 2, i % 2 ? 1 : -1];
    q0.setFromEuler(e0.set(0, front ? this.steer : -this.steer * 0.4, 0, 'YZX'));
    q0.multiply(q1.setFromAxisAngle(v1.set(1, 0, 0), this.turn));
    m0.compose(v0.set(side * HUGE.x, HUGE.r, front ? HUGE.z : -HUGE.z), q0, v1.set(HUGE.r * 1.25, HUGE.r, HUGE.r));
    return out.multiplyMatrices(this.lean.matrixWorld, m0);
  }
}
