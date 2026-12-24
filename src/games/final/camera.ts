import * as THREE from 'three';
import { DECK } from './rink.ts';
import { RINK } from './sim.ts';
import type { Frame } from './tape.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE DIRECTOR of Kurt TV. In the match there's one camera, high up on the
//  long side, that always shows the ball and all four cars: it goes closer when
//  they're close together, leans in when somebody shoots, and lets the goal
//  into the picture when the ball is on its way there. Between the rounds it
//  rides wherever it's told to.
// ─────────────────────────────────────────────────────────────────────────────

export interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}
export const shot = (px = 0, py = 10, pz = 30, lx = 0, ly = 0, lz = 0, fov = 34): Shot => ({ pos: new THREE.Vector3(px, py, pz), look: new THREE.Vector3(lx, ly, lz), fov });

const { HL, HW } = RINK;
const PITCH = 0.51;
const FOV = 34;
/** How much of the picture the players may use: to the sides, up (the score is there) and down. */
const SIDE = 0.87;
const TOP = 0.56;
const BOTTOM = 0.8;
const NEAREST = 25;
const FARTHEST = 47;

const right = new THREE.Vector3();
const up = new THREE.Vector3();
const ahead = new THREE.Vector3();
const p = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);
const smooth = (k: number) => k * k * k * (k * (k * 6 - 15) + 10);

/** Goes where it's told without ever jerking (a critically damped spring). */
class Glide {
  v = 0;
  constructor(public x: number) {}
  to(target: number, time: number, dt: number): number {
    const w = 2 / Math.max(0.01, time);
    const e = w * dt;
    const k = 1 / (1 + e + 0.48 * e * e + 0.235 * e * e * e);
    const d = this.x - target;
    const q = (this.v + w * d) * dt;
    this.v = (this.v - w * q) * k;
    this.x = target + (d + q) * k;
    return this.x;
  }
  set(x: number): void {
    this.x = x;
    this.v = 0;
  }
}

export class Director {
  /** What the camera shows now. */
  readonly now = shot();
  private readonly from = shot();
  private readonly want = shot();
  private readonly play = shot();
  private ride: ((k: number, t: number, out: Shot) => void) | null = null;
  private rideT = 0;
  private rideS = 1;
  private blendT = 0;
  private blendS = 0;
  private readonly lx = new Glide(0);
  private readonly ly = new Glide(0);
  private readonly lz = new Glide(0);
  private readonly far = new Glide(38);
  private lean = 0;
  /** Leans in a little (0–1), and lets go by itself. */
  punch = 0;
  /** Something high up that has to be in the picture as well (in the world). */
  also: THREE.Vector3 | null = null;
  /** Seconds between two real pictures: how it's told to hold still in slow motion. */
  private t = 0;
  /** Keep the picture level with a leaning rink (it follows a part of it). */
  private roll = 0;
  private readonly kick = new THREE.Vector3();

  constructor(private readonly cam: THREE.PerspectiveCamera) {}

  /** The match camera takes over, `secs` for the way there (0 = cut). */
  match(secs = 0.9): void {
    this.begin(null, 1, secs);
  }
  /** Ride along something: `fn` gets 0–1 and the seconds. `blend` = how softly it begins. */
  go(fn: (k: number, t: number, out: Shot) => void, secs: number, blend = 0): void {
    this.begin(fn, secs, blend);
  }
  /** Stay there. */
  hold(s: Shot, blend = 0): void {
    this.begin((_k, _t, o) => void (o.pos.copy(s.pos), o.look.copy(s.look), (o.fov = s.fov)), 1, blend);
  }
  /** A smooth curve through a row of places. */
  fly(shots: Shot[], secs: number, blend = 0, how: (k: number) => number = smooth): void {
    const P = new THREE.CatmullRomCurve3(shots.map((s) => s.pos), false, 'centripetal');
    const L = new THREE.CatmullRomCurve3(shots.map((s) => s.look), false, 'centripetal');
    this.begin(
      (k, _t, o) => {
        const v = how(k);
        P.getPoint(v, o.pos);
        L.getPoint(v, o.look);
        const f = v * (shots.length - 1);
        const i = Math.min(shots.length - 2, Math.floor(f));
        o.fov = THREE.MathUtils.lerp(shots[i].fov, shots[i + 1].fov, f - i);
      },
      secs,
      blend,
    );
  }
  private begin(fn: typeof this.ride, secs: number, blend: number): void {
    this.from.pos.copy(this.now.pos);
    this.from.look.copy(this.now.look);
    this.from.fov = this.now.fov;
    this.ride = fn;
    this.rideT = 0;
    this.rideS = Math.max(0.01, secs);
    this.blendT = 0;
    this.blendS = blend;
  }
  get matching(): boolean {
    return !this.ride;
  }
  /** A ride has got where it was going. */
  get done(): boolean {
    return this.rideT >= this.rideS;
  }
  push(x: number, y: number, z: number): void {
    this.kick.x += x;
    this.kick.y += y;
    this.kick.z += z;
  }

  /** Where the match camera wants to be. */
  private frame(f: Frame, dt: number, snap: boolean): void {
    // the camera looks a little sideways from the end it's not at
    const yaw = -this.lx.x * 0.0085;
    ahead.set(Math.sin(yaw) * Math.cos(PITCH), -Math.sin(PITCH), -Math.cos(yaw) * Math.cos(PITCH));
    right.crossVectors(ahead, UP).normalize();
    up.crossVectors(right, ahead);
    const tv = Math.tan(THREE.MathUtils.degToRad(FOV / 2));
    const th = tv * (this.cam.aspect || 16 / 9);
    let [A, B, C, E] = [-1e9, -1e9, -1e9, -1e9];
    const add = (x: number, y: number, z: number, room = 0) => {
      // (one end of a leaning rink is higher up)
      p.set(x, y + x * f.tiltZ - z * f.tiltX, z);
      const [a, b, c] = [p.dot(right), p.dot(up), p.dot(ahead)];
      A = Math.max(A, a + room - SIDE * th * c);
      B = Math.max(B, -a + room - SIDE * th * c);
      C = Math.max(C, b - TOP * tv * c);
      E = Math.max(E, -b - BOTTOM * tv * c);
    };
    for (const c of f.cars) {
      add(c.x, DECK + 2.7 + Math.min(4, c.y), c.z, 1.5);
      add(c.x, DECK, c.z + 1.2, 1.5);
    }
    let danger = 0;
    for (const [i, b] of f.balls.entries()) {
      if (!b.on || (i > 0 && b.y > 3)) continue;
      const y = Math.min(b.y, 5);
      add(b.x, DECK + 2.6 + y, b.z, 1.7);
      add(b.x, DECK, b.z + 1.3, 1.7);
      if (i > 0) continue;
      // a moment ahead: where it will be
      const lead = 0.32;
      add(THREE.MathUtils.clamp(b.x + b.vx * lead, -HL - 2, HL + 2), DECK + 1.4, THREE.MathUtils.clamp(b.z + b.vz * lead, -HW, HW), 1.5);
      const end = Math.sign(b.vx) || 1;
      const near = (b.x * end + Math.abs(b.vx) * 0.55 - (HL - 5)) / 6;
      danger = THREE.MathUtils.clamp(near, 0, 1);
      if (danger > 0) {
        // … and the goal it's on its way to
        const gx = THREE.MathUtils.lerp(b.x, end * (HL + 2), danger);
        add(gx, DECK + 2.8, 0, 0.5);
        add(gx, DECK, 3, 0.5);
      }
    }
    if (A < -1e8) return;
    if (this.also) add(this.also.x, this.also.y + 1.6, this.also.z, 0.5);
    let D = Math.max((A + B) / (2 * SIDE * th), (C + E) / ((TOP + BOTTOM) * tv));
    D = THREE.MathUtils.clamp(D * 1.02, NEAREST, FARTHEST);
    const sx = (A - B) / 2;
    const sy = THREE.MathUtils.clamp((C - E + (BOTTOM - TOP) * tv * D) / 2, C - TOP * tv * D, BOTTOM * tv * D - E);
    // the point on the ice in the middle of the picture
    p.copy(right).multiplyScalar(sx).addScaledVector(up, sy);
    // (moved along the line of sight until it's on the ice: easier to keep steady)
    const down = (p.y - DECK) / -ahead.y;
    p.addScaledVector(ahead, down);
    D += down;
    if (snap) {
      this.lx.set(p.x);
      this.ly.set(0);
      this.lz.set(p.z);
      this.far.set(D);
    }
    const wide = D > this.far.x;
    this.lx.to(p.x, 0.42, dt);
    this.lz.to(p.z, 0.6, dt);
    this.far.to(D, wide ? 0.42 : 1.3, dt);
    const dist = this.far.x * (1 - 0.055 * smooth(Math.min(1, this.punch)));
    this.play.look.set(this.lx.x, DECK, this.lz.x);
    this.play.pos.copy(this.play.look).addScaledVector(ahead, -dist);
    this.play.fov = FOV;
  }

  update(dt: number, f: Frame, shake: number, real: number): void {
    this.t += real;
    this.punch = Math.max(0, this.punch - dt * 1.7);
    this.frame(f, dt, false);
    let to: Shot = this.play;
    if (this.ride) {
      this.rideT += dt;
      this.ride(Math.min(1, this.rideT / this.rideS), this.rideT, this.want);
      to = this.want;
    }
    this.blendT += dt;
    const k = this.blendS > 0 ? smooth(Math.min(1, this.blendT / this.blendS)) : 1;
    this.now.pos.lerpVectors(this.from.pos, to.pos, k);
    this.now.look.lerpVectors(this.from.look, to.look, k);
    this.now.fov = THREE.MathUtils.lerp(this.from.fov, to.fov, k);
    const { cam } = this;
    this.kick.multiplyScalar(Math.exp(-real * 8));
    cam.position.copy(this.now.pos).add(this.kick);
    const d = this.now.pos.distanceTo(this.now.look) * 0.03;
    const t = this.t * 38;
    if (shake > 0.002) {
      cam.position.x += (Math.sin(t) + Math.sin(t * 1.7 + 1)) * 0.5 * shake * d;
      cam.position.y += (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.1)) * 0.5 * shake * d;
    }
    p.copy(this.now.look).addScaledVector(this.kick, 0.3);
    cam.up.set(0, 1, 0);
    // it hangs a little with the rink when somebody lifts that
    this.roll += (this.lean - this.roll) * (1 - Math.exp(-real * 2.5));
    cam.lookAt(p);
    if (this.roll !== 0) cam.rotateZ(this.roll * (this.ride ? 1 - k : k));
    if (Math.abs(cam.fov - this.now.fov) > 0.01) {
      cam.fov = this.now.fov;
      cam.updateProjectionMatrix();
    }
  }
  /** The rink leans this much (radians). */
  set slant(a: number) {
    this.lean = -a * 0.35;
  }
  /** Forget where it was: the next picture of the match is a cut. */
  snap(f: Frame): void {
    this.frame(f, 0, true);
    this.frame(f, 0, true);
  }
}
