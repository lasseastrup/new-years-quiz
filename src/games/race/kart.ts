import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { glowTexture } from '../../spectacle/common.ts';
import { canvasTex, lathe, stripeTex } from '../kit.ts';
import type { Proj, Track } from './track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A go-kart: the model (with a little driver in a party hat or a top hat)
//  and simple arcade physics on top of the track.
// ─────────────────────────────────────────────────────────────────────────────

export type ItemKind = 'turbo' | 'triple' | 'confetti' | 'cork' | 'star';

export interface KartInput {
  /** −1 (left) … 1 (right). */
  steer: number;
  brake: boolean;
}

export interface KartEvents {
  /** Speed into a wall (0 = no hit). */
  wall: number;
  /** Landing impact after a jump (0 = none). */
  land: number;
  /** A mini-turbo from a drift was released. */
  driftBoost: boolean;
  takeoff: boolean;
}

export const angleDiff = (a: number, b: number): number => {
  let d = (a - b) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
};

const clamp = (v: number, a: number, b: number) => Math.max(a, Math.min(b, v));

function std(color: string, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.5, ...o });
}

export class Kart {
  readonly team: TeamId;
  readonly root = new THREE.Group();
  readonly shadow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private tilt = new THREE.Group();
  private body = new THREE.Group();
  private wheels: THREE.Mesh[] = [];
  private pivots: THREE.Group[] = [];
  private flames: THREE.Sprite[] = [];
  private paint: THREE.MeshStandardMaterial;
  private paintColor: THREE.Color;
  /** World positions of the exhausts and rear wheels (for particles). */
  readonly exhaust = [new THREE.Vector3(), new THREE.Vector3()];
  readonly rearWheels = [new THREE.Vector3(), new THREE.Vector3()];

  // ── state ──
  x = 0;
  z = 0;
  y = 0;
  vy = 0;
  yaw = 0;
  speed = 0;
  /** Sideways sliding speed (+ = to the kart's right). */
  slip = 0;
  air = false;
  airTime = 0;
  steer = 0;
  /** Track position. */
  i = -1;
  s = 0;
  lat = 0;
  /** Distance driven along the track since the start (laps × length + s). */
  prog = 0;
  offroad = false;
  finished = false;
  finishTime = 0;
  boost = 0;
  boostPower = 1;
  spin = 0;
  private spinAngle = 0;
  star = 0;
  drifting = false;
  driftDir = 0;
  driftCharge = 0;
  item: ItemKind | null = null;
  charges = 0;
  /** Item roulette spinning (seconds left). */
  rolling = 0;
  wrongWay = 0;
  /** Extra top speed for whoever is behind (set by the race). */
  catchUp = 0;
  /** 0 … 1: how much the steering helps (kids). */
  assist = 0;
  private bounce = 0;
  private lastS = 0;
  private prevRoad = 0;
  private proj: Proj = { i: 0, s: 0, lat: 0, y: 0, yb: 0, tx: 0, tz: 1 };
  private ev: KartEvents = { wall: 0, land: 0, driftBoost: false, takeoff: false };
  readonly vmax: number;

  constructor(
    team: TeamId,
    private track: Track,
    private gravity: number,
  ) {
    this.team = team;
    this.vmax = 24 * CONFIG.fairness.raceSpeed[team];
    this.paintColor = new THREE.Color(CONFIG.teams[team].color);
    this.paint = std(CONFIG.teams[team].color, { roughness: 0.28, metalness: 0.35 });
    this.root.add(this.tilt);
    this.tilt.add(this.body);
    this.buildModel();
    this.shadow = new THREE.Mesh(
      new THREE.CircleGeometry(1.5, 24),
      new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.38, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -6, polygonOffsetUnits: -6 }),
    );
    this.shadow.rotation.x = -Math.PI / 2;
    this.shadow.scale.set(0.75, 1.15, 1);
    this.shadow.renderOrder = 1;
  }

  private buildModel(): void {
    const b = this.body;
    const dark = std('#23232b', { roughness: 0.6, metalness: 0.3 });
    const chrome = std('#d9dde6', { roughness: 0.18, metalness: 0.95 });
    const rubber = std('#18181c', { roughness: 0.92 });
    const white = std('#f6f6f6', { roughness: 0.35 });

    // chassis (top-view outline, extruded)
    const sh = new THREE.Shape();
    const outline: [number, number][] = [
      [-0.72, -1.25], [0.72, -1.25], [0.82, -0.2], [0.6, 0.95], [0.32, 1.4], [-0.32, 1.4], [-0.6, 0.95], [-0.82, -0.2],
    ];
    outline.forEach(([x, z], k) => (k === 0 ? sh.moveTo(x, -z) : sh.lineTo(x, -z)));
    sh.closePath();
    const chassis = new THREE.ExtrudeGeometry(sh, { depth: 0.26, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 3 });
    chassis.rotateX(-Math.PI / 2);
    chassis.translate(0, 0.24, 0);
    b.add(new THREE.Mesh(chassis, this.paint));

    // nose with a white stripe
    const nose = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 0.7, 6, 12), white);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.62, 0.75);
    nose.scale.set(1.3, 1, 0.9);
    b.add(nose);
    const bumper = new THREE.Mesh(new THREE.CapsuleGeometry(0.16, 1.2, 4, 10), rubber);
    bumper.rotation.z = Math.PI / 2;
    bumper.position.set(0, 0.36, 1.52);
    b.add(bumper);
    // side pods
    for (const s of [-1, 1]) {
      const pod = new THREE.Mesh(new THREE.CapsuleGeometry(0.2, 1.0, 4, 10), this.paint);
      pod.rotation.x = Math.PI / 2;
      pod.position.set(s * 0.78, 0.48, -0.15);
      b.add(pod);
    }
    // seat, engine, exhausts, spoiler
    const seat = new THREE.Mesh(new THREE.BoxGeometry(0.7, 0.7, 0.14), dark);
    seat.position.set(0, 0.85, -0.62);
    seat.rotation.x = -0.25;
    b.add(seat);
    const engine = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.42, 0.5), dark);
    engine.position.set(0, 0.62, -1.05);
    b.add(engine);
    for (const s of [-1, 1]) {
      const pipe = new THREE.Mesh(new THREE.CylinderGeometry(0.09, 0.11, 0.55, 12), chrome);
      pipe.rotation.x = Math.PI / 2;
      pipe.position.set(s * 0.26, 0.66, -1.38);
      b.add(pipe);
      const f = new THREE.Sprite(
        new THREE.SpriteMaterial({ map: glowTexture(), color: '#ff9a2e', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }),
      );
      f.position.set(s * 0.26, 0.66, -1.75);
      f.scale.setScalar(0.001);
      b.add(f);
      this.flames.push(f);
    }
    for (const s of [-1, 1]) {
      const strut = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.5, 0.12), dark);
      strut.position.set(s * 0.55, 1.0, -1.25);
      b.add(strut);
    }
    const wing = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.45), this.paint);
    wing.position.set(0, 1.27, -1.3);
    b.add(wing);

    // wheels
    const tire = (r: number, w: number) => new THREE.CylinderGeometry(r, r, w, 20).rotateZ(Math.PI / 2);
    const hubMat = std('#e8e8ee', { metalness: 0.8, roughness: 0.25 });
    const spokes = canvasTex(64, 64, (c, w, h) => {
      c.fillStyle = '#18181c';
      c.fillRect(0, 0, w, h);
      c.fillStyle = '#cfd3dc';
      c.beginPath();
      c.arc(w / 2, h / 2, w * 0.36, 0, Math.PI * 2);
      c.fill();
      c.fillStyle = '#18181c';
      for (let k = 0; k < 5; k++) {
        c.save();
        c.translate(w / 2, h / 2);
        c.rotate((k / 5) * Math.PI * 2);
        c.beginPath();
        c.arc(w * 0.2, 0, w * 0.08, 0, Math.PI * 2);
        c.fill();
        c.restore();
      }
    });
    const capMat = std('#ffffff', { map: spokes, metalness: 0.6, roughness: 0.3 });
    const wheelDefs: [number, number, number, number, number, boolean][] = [
      [-0.86, 0.3, 0.92, 0.3, 0.28, true],
      [0.86, 0.3, 0.92, 0.3, 0.28, true],
      [-0.9, 0.37, -0.88, 0.37, 0.42, false],
      [0.9, 0.37, -0.88, 0.37, 0.42, false],
    ];
    for (const [x, y, z, r, w, front] of wheelDefs) {
      const pivot = new THREE.Group();
      pivot.position.set(x, y, z);
      const wheel = new THREE.Mesh(tire(r, w), [rubber, capMat, capMat]);
      const hub = new THREE.Mesh(tire(r * 0.45, w + 0.02), hubMat);
      wheel.add(hub);
      pivot.add(wheel);
      b.add(pivot);
      this.wheels.push(wheel);
      if (front) this.pivots.push(pivot);
    }

    // steering wheel
    const sw = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 20), dark);
    sw.position.set(0, 1.0, 0.3);
    sw.rotation.x = -0.9;
    b.add(sw);

    // the driver
    const suit = this.paint;
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.27, 0.32, 6, 12), suit);
    torso.position.set(0, 1.08, -0.32);
    torso.rotation.x = 0.15;
    b.add(torso);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.42, 4, 8), suit);
      arm.position.set(s * 0.24, 1.1, -0.02);
      arm.rotation.set(1.2, 0, -s * 0.35);
      b.add(arm);
      const glove = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), white);
      glove.position.set(s * 0.15, 1.02, 0.24);
      b.add(glove);
    }
    const head = new THREE.Group();
    head.position.set(0, 1.62, -0.28);
    b.add(head);
    const helmetTex = stripeTex(['#ffffff', CONFIG.teams[this.team].color, '#ffffff'], 1, 'v');
    const helmet = new THREE.Mesh(new THREE.SphereGeometry(0.33, 24, 18), std('#ffffff', { map: helmetTex, roughness: 0.25, metalness: 0.2 }));
    helmet.rotation.y = Math.PI / 2 + Math.PI / 3;
    head.add(helmet);
    const visor = new THREE.Mesh(
      new THREE.SphereGeometry(0.338, 20, 12, Math.PI / 2 - 0.75, 1.5, 1.2, 0.62),
      std('#1a2238', { roughness: 0.08, metalness: 0.7, emissive: '#2b3d7a', emissiveIntensity: 0.25 }),
    );
    head.add(visor);
    if (this.team === 'kids') {
      // a party hat
      const hat = new THREE.Mesh(new THREE.ConeGeometry(0.2, 0.55, 20), std('#ffffff', { map: stripeTex(['#ff4d8d', '#ffd23f', '#3ddcff'], 3, 'd'), roughness: 0.5 }));
      hat.position.set(0.05, 0.52, -0.02);
      hat.rotation.z = -0.25;
      head.add(hat);
      const pom = new THREE.Mesh(new THREE.SphereGeometry(0.08, 10, 8), std('#ffd23f'));
      pom.position.set(0.12, 0.79, -0.02);
      head.add(pom);
    } else {
      // a New Year's top hat
      const felt = std('#15151a', { roughness: 0.55 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.04, 28), felt);
      brim.position.y = 0.3;
      head.add(brim);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.26, 0.45, 24), felt);
      crown.position.y = 0.54;
      head.add(crown);
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.265, 0.265, 0.08, 24), std('#d4af37', { metalness: 0.8, roughness: 0.3 }));
      band.position.y = 0.37;
      head.add(band);
      head.rotation.z = 0.06;
    }

    // a little pennant
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 1.3, 6), chrome);
    pole.position.set(-0.62, 1.45, -1.3);
    b.add(pole);
    const pen = new THREE.Shape();
    pen.moveTo(0, 0);
    pen.lineTo(-0.55, 0.16);
    pen.lineTo(0, 0.32);
    const pennant = new THREE.Mesh(new THREE.ShapeGeometry(pen), std(CONFIG.teams[this.team].color, { side: THREE.DoubleSide, emissive: CONFIG.teams[this.team].color, emissiveIntensity: 0.4 }));
    pennant.position.set(-0.62, 1.78, -1.3);
    pennant.rotation.y = Math.PI / 2;
    b.add(pennant);

    // base plate under everything (so the kart reads well from above)
    const plate = new THREE.Mesh(lathe([[0, 0], [0.9, 0], [0.9, 0.05]], 20), dark);
    plate.scale.set(1, 1, 1.5);
    plate.position.y = 0.18;
    b.add(plate);
  }

  /** Put the kart on the grid: `s` metres along the lap (negative = behind the line), `lat` to the side. */
  place(s: number, lat: number): void {
    const p = this.track.pointAt(s, lat);
    const d = this.track.dirAt(s);
    this.x = p.x;
    this.z = p.z;
    this.y = p.y;
    this.prevRoad = p.y;
    this.yaw = Math.atan2(d.x, d.z);
    this.speed = 0;
    this.slip = 0;
    this.vy = 0;
    this.i = this.track.locate(this.x, this.z, -1);
    this.track.project(this.i, this.x, this.z, this.proj);
    this.s = this.proj.s;
    this.lastS = this.s;
    this.prog = this.track.diff(this.s, 0);
    this.syncModel(0);
  }

  get forward(): THREE.Vector3 {
    return new THREE.Vector3(Math.sin(this.yaw), 0, Math.cos(this.yaw));
  }

  /** Steering that follows the track (used for the kids' steering help and for test bots). */
  autoSteer(lat = 0): number {
    const look = 9 + Math.abs(this.speed) * 0.42;
    const p = this.track.pointAt(this.s + look, lat);
    const want = Math.atan2(p.x - this.x, p.z - this.z);
    return clamp(-angleDiff(want, this.yaw) * 2.4, -1, 1);
  }

  hit(): boolean {
    if (this.star > 0 || this.spin > 0) return false;
    this.spin = 1.1;
    this.boost = 0;
    this.drifting = false;
    this.driftCharge = 0;
    return true;
  }

  update(dt: number, input: KartInput, racing: boolean): KartEvents {
    const ev = this.ev;
    ev.wall = 0;
    ev.land = 0;
    ev.driftBoost = false;
    ev.takeoff = false;
    const tr = this.track;

    // ── steering ──
    let steerIn = racing && this.spin <= 0 ? input.steer : 0;
    if (this.assist > 0 && racing && this.spin <= 0) {
      const auto = this.autoSteer();
      steerIn = clamp(steerIn + this.assist * (auto - steerIn) * (1 - 0.6 * Math.abs(steerIn)), -1, 1);
    }
    this.steer += (steerIn - this.steer) * Math.min(1, dt * 12);

    // ── drifting (brake + steer at speed) ──
    const braking = racing && input.brake && this.spin <= 0;
    if (!this.drifting && braking && Math.abs(input.steer) > 0.3 && this.speed > 12 && !this.air) {
      this.drifting = true;
      this.driftDir = Math.sign(input.steer);
      this.driftCharge = 0;
    }
    if (this.drifting && (!braking || this.speed < 8 || this.spin > 0)) {
      if (this.driftCharge > 0.7 && this.spin <= 0) {
        this.boost = Math.max(this.boost, this.driftCharge > 1.5 ? 1.0 : 0.55);
        this.boostPower = 1;
        ev.driftBoost = true;
      }
      this.drifting = false;
      this.driftCharge = 0;
    }
    if (this.drifting && !this.air) this.driftCharge += dt;

    // ── speed ──
    this.boost = Math.max(0, this.boost - dt);
    this.star = Math.max(0, this.star - dt);
    let top = this.vmax * (1 + this.catchUp);
    let acc = 13;
    if (this.boost > 0) {
      top *= 1 + 0.45 * this.boostPower;
      acc = 42;
    }
    if (this.star > 0) {
      top *= 1.22;
      acc *= 1.4;
    }
    if (this.offroad && this.boost <= 0 && this.star <= 0) top *= 0.55;
    if (this.drifting) top *= 0.96;
    if (!racing) top = 0;
    if (this.spin > 0) {
      this.spin = Math.max(0, this.spin - dt);
      this.spinAngle += dt * 13;
      this.speed *= Math.exp(-dt * 2.6);
    } else if (braking && !this.drifting) {
      if (this.speed > 1.5) this.speed = Math.max(0, this.speed - 32 * dt);
      else this.speed = Math.max(-7, this.speed - 9 * dt);
    } else if (this.speed < top) {
      this.speed = Math.min(top, this.speed + acc * dt * (this.air ? 0.3 : 1));
    } else {
      this.speed += (top - this.speed) * Math.min(1, dt * (this.offroad ? 3 : 1.6));
    }
    if (this.spin <= 0) this.spinAngle *= Math.exp(-dt * 10);

    // ── turning ──
    const v = this.speed;
    const av = Math.abs(v);
    let turn = 2.3 * clamp(av / 7, 0, 1) * (1 - 0.32 * clamp((av - 15) / 20, 0, 1)) * Math.sign(v || 1);
    let st = this.steer;
    if (this.drifting) {
      st = this.driftDir * (0.6 + 0.6 * clamp(this.steer * this.driftDir, -1, 1));
      turn *= 1.35;
    }
    if (this.air) turn *= 0.35;
    this.yaw -= st * turn * dt;

    // sliding sideways: outwards while drifting, settling otherwise
    if (this.drifting) this.slip += (-this.driftDir * av * 0.16 - this.slip) * Math.min(1, dt * 5);
    else this.slip *= Math.exp(-dt * 6);

    // ── move ──
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    const rx = -fz;
    const rz = fx;
    this.x += (fx * this.speed + rx * this.slip) * dt;
    this.z += (fz * this.speed + rz * this.slip) * dt;

    // ── track position + walls ──
    this.i = tr.locate(this.x, this.z, this.i);
    const p = tr.project(this.i, this.x, this.z, this.proj);
    const limit = tr.wall - 0.9;
    if (Math.abs(p.lat) > limit) {
      const sg = Math.sign(p.lat);
      const over = Math.abs(p.lat) - limit;
      // the track's right vector is (−tz, tx)
      this.x -= -p.tz * over * sg;
      this.z -= p.tx * over * sg;
      const nx = p.tz * sg;
      const nz = -p.tx * sg;
      let vx = fx * this.speed + rx * this.slip;
      let vz = fz * this.speed + rz * this.slip;
      const vn = vx * nx + vz * nz;
      if (vn < 0) {
        const impact = -vn;
        vx -= nx * vn * 1.3;
        vz -= nz * vn * 1.3;
        const keep = 1 - Math.min(0.45, (impact / Math.max(4, av)) * 0.55);
        vx *= keep;
        vz *= keep;
        this.speed = vx * fx + vz * fz;
        this.slip = vx * rx + vz * rz;
        // swing round to slide along the wall
        let along = Math.atan2(p.tx, p.tz);
        if (Math.cos(angleDiff(along, this.yaw)) < 0) along += Math.PI;
        this.yaw += angleDiff(along, this.yaw) * Math.min(0.6, impact * 0.05);
        ev.wall = impact;
      }
      p.lat = sg * limit;
    }
    this.lat = p.lat;
    this.offroad = tr.def.id !== 'stue' && Math.abs(p.lat) > tr.halfW + 1.3;

    // ── progress along the track ──
    const ds = tr.diff(p.s, this.lastS);
    this.prog += ds;
    this.lastS = p.s;
    this.s = p.s;
    // driving the wrong way?
    const along = fx * p.tx + fz * p.tz;
    if (racing && along < -0.35 && av > 3) this.wrongWay += dt;
    else this.wrongWay = Math.max(0, this.wrongWay - dt * 3);

    // ── height: roll along the road, fly off ramps ──
    const road = p.y;
    const vRoad = dt > 0 ? (road - this.prevRoad) / dt : 0;
    this.prevRoad = road;
    this.vy -= this.gravity * dt;
    this.y += this.vy * dt;
    const wasAir = this.air;
    if (this.y <= road) {
      if (wasAir) {
        const impact = Math.max(0, vRoad - this.vy);
        ev.land = impact;
        this.bounce = Math.min(1, impact / 10);
      }
      this.y = road;
      this.vy = clamp(vRoad, -30, 30);
      this.air = false;
      this.airTime = 0;
    } else if (this.y - road > 0.3) {
      if (!this.air) ev.takeoff = true;
      this.air = true;
      this.airTime += dt;
    }

    this.syncModel(dt);
    return ev;
  }

  /** Move the 3D model to the physics state (+ wheels, tilt, flames). */
  syncModel(dt: number): void {
    const tr = this.track;
    this.root.position.set(this.x, this.y, this.z);
    this.root.rotation.y = this.yaw;
    // pitch with the road (or the flight), roll into the corner
    const i = Math.max(0, this.i);
    const n = tr.n;
    const a = (i - 2 + n) % n;
    const b = (i + 2) % n;
    const slope = (tr.py[b] - tr.py[a]) / (4 * tr.step);
    const along = Math.sin(this.yaw) * tr.dx[i] + Math.cos(this.yaw) * tr.dz[i];
    const pitch = this.air ? -Math.atan2(this.vy, Math.max(6, Math.abs(this.speed))) * 0.6 : -Math.atan(slope * along);
    const k = 1 - Math.exp(-dt * 10);
    this.tilt.rotation.x += (pitch - this.tilt.rotation.x) * k;
    const lean = (this.drifting ? this.driftDir * 0.12 : 0) + this.steer * clamp(this.speed / this.vmax, -1, 1) * 0.07;
    this.tilt.rotation.z += (lean - this.tilt.rotation.z) * k;
    // landing squash, spin-out twirl
    this.bounce = Math.max(0, this.bounce - dt * 3);
    const sq = Math.sin(this.bounce * Math.PI) * 0.12;
    this.body.scale.set(1 + sq, 1 - sq, 1 + sq);
    this.body.rotation.y = this.spinAngle + (this.drifting ? this.driftDir * -0.32 : 0);
    // wheels
    for (const w of this.wheels) w.rotation.x += (this.speed / 0.34) * dt;
    for (const p of this.pivots) p.rotation.y = -this.steer * 0.45;
    // exhaust flames
    const f = this.boost > 0 ? 1 : 0;
    this.flames.forEach((s, k) => {
      const flick = 0.75 + Math.random() * 0.5;
      s.scale.setScalar(f ? (1.1 + 0.4 * this.boostPower) * flick : 0.001);
      (s.material as THREE.SpriteMaterial).color.set(this.driftCharge > 1.5 || this.boostPower < 1 ? '#ff7a1a' : '#5ad7ff');
      s.position.z = -1.75 - (k % 2) * 0.05;
    });
    // star power: the paint shimmers through the rainbow
    if (this.star > 0) {
      const h = (performance.now() / 600) % 1;
      this.paint.color.setHSL(h, 0.9, 0.55);
      this.paint.emissive.setHSL(h, 0.9, 0.35);
    } else {
      this.paint.color.copy(this.paintColor);
      this.paint.emissive.set('#000000');
    }
    // shadow on the road
    const ground = this.proj.yb;
    const h = Math.max(0, this.y - ground);
    this.shadow.position.set(this.x, ground + 0.06, this.z);
    this.shadow.rotation.z = -this.yaw;
    const sh = Math.max(0.25, 1 - h * 0.12);
    this.shadow.scale.set(0.75 * sh, 1.15 * sh, 1);
    this.shadow.material.opacity = 0.38 * sh;
    // particle anchors
    this.root.updateMatrixWorld();
    this.exhaust[0].set(-0.26, 0.66, -1.75).applyMatrix4(this.body.matrixWorld);
    this.exhaust[1].set(0.26, 0.66, -1.75).applyMatrix4(this.body.matrixWorld);
    this.rearWheels[0].set(-0.9, 0.1, -0.9).applyMatrix4(this.root.matrixWorld);
    this.rearWheels[1].set(0.9, 0.1, -0.9).applyMatrix4(this.root.matrixWorld);
  }
}
