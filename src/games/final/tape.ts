import type { Ball, Car, Guard, Sim, SimEvent } from './sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What the match looks like at a moment, as plain numbers – and the video tape
//  that remembers the last seconds of it. The pictures (pitch.ts) are always
//  drawn from a `Frame`: the live one, or an old one. That's all a replay is.
// ─────────────────────────────────────────────────────────────────────────────

const MAX_GUARDS = 6;
const MAX_SHELLS = 4;

export interface CarPose {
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
  load: number;
  steer: number;
  airborne: boolean;
}
export interface BallPose {
  on: boolean;
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  fire: number;
  asleep: number;
}
export interface GuardPose {
  x: number;
  z: number;
  vz: number;
  down: number;
  tired: number;
  act: number;
}

const CAR = ['x', 'y', 'z', 'vx', 'vz', 'charge', 'dash', 'power', 'stun', 'frozen', 'magnet', 'load', 'steer'] as const;
const BALL = ['x', 'y', 'z', 'vx', 'vz', 'r', 'fire', 'asleep'] as const;
const GUARD = ['x', 'z', 'vz', 'down', 'tired', 'act'] as const;
const mix = (a: number, b: number, k: number) => a + (b - a) * k;
const TURN = Math.PI * 2;

export class Frame {
  t = 0;
  readonly cars: CarPose[] = Array.from({ length: 4 }, () => ({ x: 0, y: 0, z: 0, vx: 0, vz: 0, yaw: 0, charge: -1, dash: 0, power: 0, stun: 0, frozen: 0, magnet: 0, load: 1, steer: 0, airborne: false }));
  readonly balls: BallPose[] = Array.from({ length: 4 }, () => ({ on: false, x: 0, y: 0, z: 0, vx: 0, vz: 0, r: 1.4, fire: 0, asleep: 0 }));
  readonly guards: GuardPose[] = Array.from({ length: MAX_GUARDS }, () => ({ x: 0, z: 0, vz: 0, down: 0, tired: 0, act: 0 }));
  readonly shells = Array.from({ length: MAX_SHELLS }, () => ({ on: false, x: 0, z: 0 }));
  readonly half: [number, number] = [3.3, 3.3];
  readonly park: [number, number] = [0, 0];
  /** How the rink lies (radians). */
  tiltX = 0;
  tiltZ = 0;

  read(sim: Sim, t: number, tiltX: number, tiltZ: number, parking: number): void {
    this.t = t;
    this.park[0] = this.park[1] = 0;
    sim.cars.forEach((c: Car, i) => {
      const o = this.cars[i];
      o.x = c.x;
      o.y = c.y;
      o.z = c.z;
      o.vx = c.vx;
      o.vz = c.vz;
      o.yaw = c.yaw;
      o.charge = c.charge;
      o.dash = c.dash;
      o.power = c.power;
      o.stun = c.stun;
      o.frozen = c.frozen;
      o.magnet = c.magnet;
      o.load = c.load;
      o.airborne = c.airborne;
      // (which way the wheel is turned: across the nose)
      o.steer = c.free ? c.input.x * c.hz - c.input.z * c.hx : 0;
      this.park[c.team] = Math.max(this.park[c.team], c.park / parking);
    });
    sim.balls.forEach((b: Ball, i) => {
      const o = this.balls[i];
      o.on = b.on;
      o.x = b.x;
      o.y = b.y;
      o.z = b.z;
      o.vx = b.vx;
      o.vz = b.vz;
      o.r = b.r;
      o.fire = b.fire;
      o.asleep = b.asleep;
    });
    sim.guards.forEach((g: Guard, i) => {
      if (i >= MAX_GUARDS) return;
      const o = this.guards[i];
      o.x = g.x;
      o.z = g.z;
      o.vz = g.vz;
      o.down = g.down;
      o.tired = g.tired;
      o.act = g.act;
    });
    for (let i = 0; i < MAX_SHELLS; i++) {
      const s = sim.shells[i];
      const o = this.shells[i];
      o.on = !!s;
      if (!s) continue;
      o.x = s.x;
      o.z = s.z;
    }
    this.half[0] = sim.goal[0];
    this.half[1] = sim.goal[1];
    this.tiltX = tiltX;
    this.tiltZ = tiltZ;
  }

  /** Somewhere between two moments. */
  blend(a: Frame, b: Frame, k: number): void {
    this.t = mix(a.t, b.t, k);
    for (let i = 0; i < 4; i++) {
      const [p, q, o] = [a.cars[i], b.cars[i], this.cars[i]];
      for (const f of CAR) o[f] = mix(p[f], q[f], k);
      let d = q.yaw - p.yaw;
      if (d > Math.PI) d -= TURN;
      if (d < -Math.PI) d += TURN;
      o.yaw = p.yaw + d * k;
      o.airborne = p.airborne;
      if (p.charge < 0) o.charge = -1;
      const [v, w, u] = [a.balls[i], b.balls[i], this.balls[i]];
      // (a ball that was put somewhere else in between doesn't fly there)
      const jump = Math.abs(v.x - w.x) + Math.abs(v.z - w.z) > 4 || !w.on;
      for (const f of BALL) u[f] = jump ? v[f] : mix(v[f], w[f], k);
      u.on = v.on;
      const [s, r, e] = [a.shells[i], b.shells[i], this.shells[i]];
      e.on = s.on;
      const far = Math.abs(s.x - r.x) > 3 || !r.on;
      e.x = far ? s.x : mix(s.x, r.x, k);
      e.z = far ? s.z : mix(s.z, r.z, k);
    }
    for (let i = 0; i < MAX_GUARDS; i++) for (const f of GUARD) this.guards[i][f] = mix(a.guards[i][f], b.guards[i][f], k);
    for (const i of [0, 1]) {
      this.half[i] = mix(a.half[i], b.half[i], k);
      this.park[i] = a.park[i];
    }
    this.tiltX = mix(a.tiltX, b.tiltX, k);
    this.tiltZ = mix(a.tiltZ, b.tiltZ, k);
  }
}

/** Something that happened, with numbers instead of the things themselves (−1 = nobody). */
export interface Blow {
  t: number;
  kind: SimEvent['kind'];
  x: number;
  z: number;
  power: number;
  nx: number;
  nz: number;
  car: number;
  other: number;
  ball: number;
  guard: number;
  team: number;
  hot: boolean;
}
export const blowOf = (e: SimEvent, sim: Sim, t: number): Blow => ({
  t,
  kind: e.kind,
  x: e.x,
  z: e.z,
  power: e.power,
  nx: e.nx ?? 0,
  nz: e.nz ?? 0,
  car: e.car?.index ?? -1,
  other: e.other?.index ?? -1,
  ball: e.ball?.n ?? -1,
  guard: e.guard ? sim.guards.indexOf(e.guard) : -1,
  team: e.team ?? -1,
  hot: e.hot ?? false,
});

/** The last seconds, over and over on the same tape. */
export class Tape {
  private readonly frames: Frame[];
  private next = 0;
  private count = 0;
  private blows: Blow[] = [];

  constructor(size = 420) {
    this.frames = Array.from({ length: size }, () => new Frame());
  }

  /** The frame to write the present into. */
  record(): Frame {
    const f = this.frames[this.next];
    this.next = (this.next + 1) % this.frames.length;
    this.count = Math.min(this.frames.length, this.count + 1);
    return f;
  }
  note(b: Blow): void {
    this.blows.push(b);
    if (this.blows.length > 260) this.blows.splice(0, 60);
  }
  clear(): void {
    this.count = 0;
    this.blows.length = 0;
  }

  /** The oldest and the newest moment there is. */
  get from(): number {
    return this.count ? this.at(0).t : 0;
  }
  get to(): number {
    return this.count ? this.at(this.count - 1).t : 0;
  }
  private at(i: number): Frame {
    const n = this.frames.length;
    return this.frames[(this.next - this.count + i + n * 2) % n];
  }

  /** What it looked like at `t`. */
  play(t: number, out: Frame): void {
    if (!this.count) return;
    let lo = 0;
    let hi = this.count - 1;
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (this.at(mid).t <= t) lo = mid;
      else hi = mid;
    }
    const [a, b] = [this.at(lo), this.at(hi)];
    const d = b.t - a.t;
    out.blend(a, b, d > 1e-5 ? Math.max(0, Math.min(1, (t - a.t) / d)) : 0);
  }
  /** What happened between two moments. */
  between(a: number, b: number): Blow[] {
    return this.blows.filter((e) => e.t > a && e.t <= b);
  }
}
