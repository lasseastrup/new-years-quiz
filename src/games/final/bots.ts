// ─────────────────────────────────────────────────────────────────────────────
//  The drivers who aren't people. They play like a family does: one goes for
//  the ball, the other keeps a bit behind and to the side; they need a moment
//  to think, aim a little wrong, and sometimes hold the button too long.
//  (Used when somebody hasn't got a controller, and to play test matches.)
// ─────────────────────────────────────────────────────────────────────────────
import { FEEL, RINK, type Ball, type Car, type Input, type Sim } from './sim.ts';

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);

export class Bot {
  private readonly car: Car;
  private readonly sim: Sim;
  private readonly rnd: () => number;
  /** 0 = a beginner, 1 = plays every weekend. */
  skill: number;
  private wait = 0;
  private aimOff = 0;
  private wantX = 0;
  private wantZ = 0;
  private hold = false;
  private lead = false;
  private release = 0;
  private tapIn = 0;
  private wanderT = 0;

  constructor(car: Car, sim: Sim, skill = 0.6, rnd: () => number = Math.random) {
    this.car = car;
    this.sim = sim;
    this.skill = skill;
    this.rnd = rnd;
  }

  /** Which of the balls it goes for. */
  private pick(): Ball | null {
    const { car, sim } = this;
    let best: Ball | null = null;
    let score = 1e9;
    for (const b of sim.balls) {
      if (!b.on || b.y > 8) continue;
      let s = Math.hypot(b.x - car.x, b.z - car.z);
      // one that rolls towards our own goal is more important
      if (sim.threat(b, car.end, 1) < 2.5) s -= 9;
      // the partners share: the second looks at another ball, if there is one
      if (car.slot === 1 && b.n === 0 && sim.balls.some((o) => o.on && o.n > 0)) s += 4;
      if (s < score) {
        score = s;
        best = b;
      }
    }
    return best;
  }

  think(dt: number, out: Input): void {
    const { car, sim } = this;
    this.release -= dt;
    this.tapIn -= dt;
    this.wait -= dt;
    this.wanderT -= dt;
    if (this.wanderT <= 0) {
      this.wanderT = 1 + this.rnd() * 1.5;
      this.aimOff = (this.rnd() - 0.5) * (1.5 - this.skill) * 0.5;
    }
    const b = this.pick();
    const mate = sim.cars.find((c) => c.team === car.team && c !== car)!;
    let a = false;
    let special = false;
    if (!b) {
      this.wantX = clamp(-car.x + car.end * 6, -6, 6);
      this.wantZ = clamp((car.slot ? 4 : -4) - car.z, -6, 6);
    } else {
      const enemy = -car.end;
      const dist = Math.hypot(b.x - car.x, b.z - car.z);
      // where the ball will be when we get there
      const eta = clamp((dist - car.r - b.r) / 13, 0, 0.75);
      const px = clamp(b.x + b.vx * eta, -RINK.HL + 1.2, RINK.HL - 1.2);
      const pz = clamp(b.z + b.vz * eta, -RINK.HW + 1.2, RINK.HW - 1.2);
      const g = sim.goal[car.team === 0 ? 1 : 0];
      const gx = enemy * RINK.HL;
      const gz = clamp(pz * 0.3, -g * 0.5, g * 0.5);
      let ax = gx - px;
      let az = gz - pz;
      const al = Math.hypot(ax, az) || 1;
      ax /= al;
      az /= al;
      // turn the aim a little: nobody is perfect
      const [ca, sa] = [Math.cos(this.aimOff), Math.sin(this.aimOff)];
      [ax, az] = [ax * ca - az * sa, ax * sa + az * ca];
      const dx = px - car.x;
      const dz = pz - car.z;
      const dl = Math.hypot(dx, dz) || 1;
      const behind = (dx * ax + dz * az) / dl;
      const mine = this.time(car, px, pz, ax);
      const his = this.time(mate, px, pz, ax);
      this.lead = mine < his + (this.lead ? 0.35 : -0.05) || mate.stun > 0 || mate.frozen > 0;
      // the partner has just hit it: a second hit now sets it on fire
      const hot = b.last[0]?.car === mate && sim.time - b.last[0].t < FEEL.COMBO && b.fire <= 0 && dist < 7;
      const inHand = car.carries === b;
      if (this.wait <= 0) {
        this.wait = 0.1 + (1.2 - this.skill) * 0.2 * this.rnd();
        if (inHand) {
          this.wantX = ax;
          this.wantZ = az;
        } else if (this.lead || hot || dist < 4.2) {
          if (behind > 0.55) {
            // it's in front of us, and the goal is behind it: straight at it
            const off = 1 - behind;
            this.wantX = dx / dl - ax * off * 0.9;
            this.wantZ = dz / dl - az * off * 0.9;
          } else {
            // go round it, on the side we're already on
            const side = Math.sign((car.z - pz) * ax - (car.x - px) * az) || 1;
            const room = car.r + b.r + 1.2;
            const tx = px - ax * room * 1.1 - az * side * room * (behind < -0.2 ? 1.25 : 0.7);
            const tz = pz - az * room * 1.1 + ax * side * room * (behind < -0.2 ? 1.25 : 0.7);
            this.wantX = clamp(tx, -RINK.HL + 1.3, RINK.HL - 1.3) - car.x;
            this.wantZ = clamp(tz, -RINK.HW + 1.3, RINK.HW - 1.3) - car.z;
          }
        } else {
          // the second player: behind the ball when we attack, in its way when they do
          const attack = b.x * enemy > -2 && b.vx * enemy > -6;
          const lane = pz > 0 ? -1 : 1;
          const tx = attack ? px - enemy * 5.5 : px * 0.45 + car.end * RINK.HL * 0.5;
          const tz = attack ? clamp(pz + lane * 4.4, -8, 8) : pz * 0.55;
          this.wantX = tx - car.x;
          this.wantZ = tz - car.z;
          const l = Math.hypot(this.wantX, this.wantZ);
          if (l < 1.2) this.wantX = this.wantZ = 0;
        }
        // never park at home
        if (car.park > 0.7) {
          this.wantX = -car.end * 4;
          this.wantZ = (b.z - car.z) * 0.4;
        }
        // … and don't fight with the wall
        if (Math.abs(car.z) > RINK.HW - 1.6 && this.wantZ * car.z > 0) this.wantZ *= 0.3;
      }
      // ── the button ──
      const nose = (dx * car.hx + dz * car.hz) / dl;
      const good = behind > 0.62 && nose > 0.86;
      const gap = dist - car.r - b.r;
      if (inHand) {
        const straight = car.hx * ax + car.hz * az;
        const near = Math.abs(gx - car.x) < 13;
        if (this.tapIn <= 0 && straight > 0.93 && near) {
          a = !this.hold;
          this.tapIn = 0.06;
        }
      } else if (car.charge >= 0) {
        // loading: hold on until we're close enough, or it's gone
        const closing = Math.max(4, car.speed);
        a = true;
        if (good && gap < closing * 0.16 + 1.3 + (1 - this.skill) * 0.7 * this.rnd()) a = false;
        if (gap > 12 || behind < 0.2) a = car.charge < 0.5;
        if (gap < 0.9) a = false;
      } else if (car.cool <= 0 && this.tapIn <= 0) {
        if (good && gap > 2.2 && gap < 9 && this.rnd() < dt * (2.5 + this.skill * 4)) a = true;
        else if (good && gap < 1.8 && gap > 0 && this.rnd() < dt * (4 + this.skill * 7)) a = !this.hold;
        else if (this.foe(4.2) && this.rnd() < dt * (0.5 + this.skill)) a = !this.hold;
        if (a && gap < 1.8) this.tapIn = 0.6;
      }
      // ── and the other one ──
      if (car.load >= 1 && !inHand) {
        const toGoal = ((b.x - car.x) * ax + (b.z - car.z) * az) / (dist || 1);
        const danger = sim.threat(b, car.end) < 1.4;
        const chance = this.rnd() < dt * (2 + this.skill * 3);
        if (car.gear === 'horn') special = chance && dist < 5.5 && (danger || toGoal > 0.6);
        else if (car.gear === 'cannon') special = chance && nose > 0.93 && dist < 13 && dist > 4 && (toGoal > 0.8 || danger);
        else if (car.gear === 'freeze') special = chance && this.foe(9, 0.85);
        else special = chance && dist < 6 && nose > 0.3 && toGoal > 0;
      }
    }
    this.hold = a;
    const l = Math.hypot(this.wantX, this.wantZ);
    const full = l > 0.8 ? 1 : l;
    const k = 1 - Math.exp(-dt * 16);
    out.x += ((l > 0 ? (this.wantX / l) * full : 0) - out.x) * k;
    out.z += ((l > 0 ? (this.wantZ / l) * full : 0) - out.z) * k;
    out.a = a;
    out.b = special;
  }

  /** About how many seconds a car needs to get behind the ball. */
  private time(c: Car, x: number, z: number, ax: number): number {
    const d = Math.hypot(x - c.x, z - c.z);
    const wrong = (x - c.x) * ax < 0 ? 0.55 : 0;
    return d / 11 + wrong;
  }

  /** Is one of the others close (and in front of us)? */
  private foe(reach: number, dot = 0.8): boolean {
    const { car, sim } = this;
    return sim.cars.some((o) => {
      if (o.team === car.team || o.frozen > 0 || o.y > 0.4) return false;
      const [dx, dz] = [o.x - car.x, o.z - car.z];
      const d = Math.hypot(dx, dz) || 1;
      return d < reach && (dx * car.hx + dz * car.hz) / d > dot;
    });
  }
}
