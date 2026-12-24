// ─────────────────────────────────────────────────────────────────────────────
//  BUMPERBOLD, the rules and the physics – and nothing else: no pictures, no
//  sounds, no three.js. That way a whole match can be played in a second when
//  the feel of the cars is tuned, and a replay is just the same numbers again.
//
//  The ice is flat: x along it (− = the kids' end, on the left), z across it
//  (+ = towards the viewers). One unit is about a metre in a toy world: a car
//  is 2.3 wide, the ball 2.8. Everything that happens is put into `events`;
//  the scene reads them and makes noise, sparks and television out of them.
// ─────────────────────────────────────────────────────────────────────────────
import { Ball, bareKit, Car, FEEL, FROZEN, Guard, type Help, type Kit, REACH, RELOAD, RINK, type Shell, type Side, type SimEvent, type Team } from './things.ts';

export * from './things.ts';

/** How long the goalkeeper bows to the audience after a save, and how long the little monster naps after a story. */
const BOW = 3;
const NAP = 8;

// ───────────────────────────── the match on the ice ─────────────────────────────

const clamp = (v: number, a: number, b: number) => (v < a ? a : v > b ? b : v);
const wrap = (a: number) => {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
};
/** Never divides by nothing: two things in exactly the same place part along x. */
const unit = (x: number, z: number): [number, number, number] => {
  const l = Math.hypot(x, z);
  return l > 1e-5 ? [x / l, z / l, l] : [1, 0, 0];
};

export class Sim {
  readonly cars: Car[] = [new Car(0, 0), new Car(1, 0), new Car(0, 1), new Car(1, 1)];
  readonly balls: Ball[] = [0, 1, 2, 3].map((n) => new Ball(n));
  readonly guards: Guard[] = [];
  readonly shells: Shell[] = [];
  events: SimEvent[] = [];
  /** Half the width of the goal at each team's end. */
  readonly goal: [number, number] = [RINK.GOAL, RINK.GOAL];
  private readonly goalBase: [number, number] = [RINK.GOAL, RINK.GOAL];
  readonly kits: [Kit, Kit] = [bareKit(), bareKit()];
  /** The rink tilts: how fast things slide (units per second²). */
  slopeX = 0;
  slopeZ = 0;
  time = 0;
  /** Extra help for whoever is behind (0 = none, 1 = three goals down, 2 = five or more), per team. */
  readonly behind: [number, number] = [0, 0];
  /** When each team may set a ball on fire again. */
  private readonly relight: [number, number] = [0, 0];
  private help: Help;
  private readonly rnd: () => number;

  constructor(help: Help, rnd: () => number = Math.random) {
    this.help = help;
    this.rnd = rnd;
  }

  /** What the two teams have bought. */
  equip(kits: [Kit, Kit]): void {
    this.guards.length = 0;
    for (const t of [0, 1] as Team[]) {
      const k = (this.kits[t] = kits[t]);
      for (const c of this.cars.filter((o) => o.team === t)) {
        c.r = 1.15 * (k.big ? 1.32 : 1);
        c.mass = k.big ? 2.1 : 1;
        c.top = FEEL.TOP * this.help.speed[t] * (k.turbo ? 1.18 : 1) * (k.big ? 0.95 : 1);
        c.loadTime = FEEL.LOAD * (k.turbo ? 0.65 : 1);
        c.plough = k.plough;
        c.gear = k.gear.length ? k.gear[c.slot % k.gear.length] : 'horn';
        c.load = 1;
      }
      if (k.snowman) this.guards.push(new Guard('snowman', t));
      if (k.keeper) this.guards.push(new Guard('keeper', t));
      if (k.kede) this.guards.push(new Guard('kede', t));
      // (a big goal is bought for the OTHERS)
      this.goalBase[t] = RINK.GOAL * this.help.goal[t] * (kits[1 - t].biggoal ? 1.38 : 1);
    }
    this.widen(1);
  }

  /** The goals grow when nobody can hit them (and that of a team far in front is a little bit wider, but nobody says so). */
  widen(k: number): void {
    for (const t of [0, 1]) this.goal[t] = Math.min(RINK.HW - RINK.R, this.goalBase[t] * k * (1 + 0.12 * this.behind[1 - t]));
  }

  get main(): Ball {
    return this.balls[0];
  }

  /** Everybody to their places. */
  lineUp(): void {
    for (const c of this.cars) c.put(c.end * 8.2, (c.slot ? 1 : -1) * 4.4, c.end < 0 ? Math.PI / 2 : -Math.PI / 2);
    this.shells.length = 0;
    for (const g of this.guards) {
      g.z = g.vz = 0;
      g.down = 0;
    }
  }

  /** The ball falls from the sky on to the middle. */
  serve(n = 0, x = 0, z = 0, y = 14): Ball {
    const b = this.balls[n];
    b.put(x, z, y);
    b.vy = -6;
    return b;
  }

  // ── buttons ──

  /** Let go of A: off it goes. */
  launch(c: Car, k: number): void {
    const tap = k <= 0;
    const speed = tap ? FEEL.NUDGE : FEEL.NUDGE + 3.5 + (FEEL.SUPER - FEEL.NUDGE - 3.5) * k;
    const { hx, hz } = c;
    const ahead = Math.max(0, c.vx * hx + c.vz * hz);
    const side = c.vx * hz - c.vz * hx;
    // (a tap is a little push. Hammering on the button is no faster way to drive: it stops helping a bit above top speed)
    const v = Math.max(speed, tap ? Math.min(ahead * 0.72 + speed * 0.62, Math.max(ahead, c.top * 1.25)) : ahead * 0.35 + speed * 0.92);
    // the drift is mostly forgotten: it goes where the nose points
    c.vx = hx * v + hz * side * 0.25;
    c.vz = hz * v - hx * side * 0.25;
    c.dash = tap ? 0.24 : 0.3 + 0.2 * k;
    c.power = tap ? 0.12 : 0.3 + 0.7 * k;
    c.cool = tap ? 0.32 : 0.75;
    c.charge = -1;
    this.events.push({ kind: 'dash', x: c.x, z: c.z, power: c.power, car: c, nx: hx, nz: hz });
    if (c.carries) this.kick(c, c.carries, tap ? 0.45 : k, true);
  }

  /** B. */
  special(c: Car): void {
    if (c.load < 1) {
      this.events.push({ kind: 'denied', x: c.x, z: c.z, power: c.load, car: c });
      return;
    }
    c.load = 0;
    const { hx, hz } = c;
    if (c.gear === 'horn') {
      this.events.push({ kind: 'horn', x: c.x, z: c.z, power: 0.6, car: c, nx: hx, nz: hz });
      for (const b of this.balls) {
        if (!b.on || b.y > 2) continue;
        const [nx, nz, d] = unit(b.x - c.x, b.z - c.z);
        if (d > REACH.horn + b.r) continue;
        // it jumps away from the noise, a little more the way the car looks
        const [ux, uz] = unit(nx + hx * 0.5, nz + hz * 0.5);
        const k = 9 - d * 0.55;
        this.unhold(b);
        this.wake(b);
        b.vx = b.vx * 0.4 + ux * k;
        b.vz = b.vz * 0.4 + uz * k;
        b.vy = 6.5;
        this.touched(b, c, 0.3);
      }
      for (const o of this.cars) {
        if (o.team === c.team || o.y > 0.4) continue;
        const [nx, nz, d] = unit(o.x - c.x, o.z - c.z);
        if (d > 4.4) continue;
        o.vx += (nx * 4) / o.mass;
        o.vz += (nz * 4) / o.mass;
        o.vy = 4.6;
        o.y = Math.max(o.y, 0.01);
        o.drop();
      }
    } else if (c.gear === 'cannon') {
      // it helps the gunner a little: what's nearly in front of the barrel gets hit
      let [ax, az] = [hx, hz];
      let best = 0.86;
      for (const o of [...this.balls.filter((b) => b.on), ...this.cars.filter((o) => o.team !== c.team)]) {
        const [nx, nz, d] = unit(o.x - c.x, o.z - c.z);
        const dot = nx * hx + nz * hz - (o instanceof Car ? 0.06 : 0);
        if (d < 17 && dot > best) {
          best = dot;
          [ax, az] = [nx, nz];
        }
      }
      this.shells.push({ x: c.x + ax * (c.r + 0.7), z: c.z + az * (c.r + 0.7), vx: ax * 36, vz: az * 36, t: 0.9, car: c });
      c.vx -= (hx * 8) / c.mass;
      c.vz -= (hz * 8) / c.mass;
      this.events.push({ kind: 'cannon', x: c.x, z: c.z, power: 1, car: c, nx: ax, nz: az });
    } else if (c.gear === 'freeze') {
      let hit: Car | null = null;
      let best = 1e9;
      for (const o of this.cars) {
        if (o.team === c.team || o.frozen > 0) continue;
        const [nx, nz, d] = unit(o.x - c.x, o.z - c.z);
        const dot = nx * hx + nz * hz;
        if (d > REACH.freeze || dot < (d < 4 ? 0.3 : 0.78)) continue;
        const score = d * (1.6 - dot);
        if (score < best) {
          best = score;
          hit = o;
        }
      }
      this.events.push({ kind: 'freeze', x: c.x, z: c.z, power: hit ? 1 : 0.4, car: c, other: hit ?? undefined, nx: hx, nz: hz });
      if (hit) {
        hit.frozen = FROZEN;
        hit.charge = -1;
        hit.spin = (this.rnd() - 0.5) * 5;
        hit.drop();
        this.events.push({ kind: 'frozen', x: hit.x, z: hit.z, power: 1, car: hit, other: c });
      } else {
        // nobody there: at least the engine gets something out of it
        c.load = 0.55;
      }
    } else {
      c.magnet = 2.4;
      this.events.push({ kind: 'magnet', x: c.x, z: c.z, power: 1, car: c });
    }
  }

  // ── time ──

  step(dt: number): void {
    if (!(dt > 0)) return;
    this.time += dt;
    for (const c of this.cars) c.buttons(dt, this.events, this);
    const n = Math.max(1, Math.ceil(dt * 200));
    const h = dt / n;
    for (let i = 0; i < n; i++) this.sub(h);
    this.rules(dt);
  }

  private sub(h: number): void {
    for (const c of this.cars) this.drive(c, h);
    for (const b of this.balls) if (b.on) this.roll(b, h);
    for (let i = 0; i < 4; i++) for (let j = i + 1; j < 4; j++) this.crash(this.cars[i], this.cars[j]);
    for (const b of this.balls) {
      if (!b.on || b.y > 1.5) continue;
      for (const c of this.cars) if (b.on && c.y < 1.5) this.hit(c, b);
      for (const g of this.guards) if (b.on) this.guard(g, b);
      for (const o of this.balls) if (o !== b && o.n > b.n && o.on && b.on && o.y < 1.5) this.knock(b, o);
    }
    for (const g of this.guards) for (const c of this.cars) this.push(g, c);
    this.fly(h);
    for (const c of this.cars) this.fence(c);
    for (const b of this.balls) if (b.on) this.boards(b);
  }

  // ── cars ──

  private drive(c: Car, h: number): void {
    const { input } = c;
    c.cool = Math.max(0, c.cool - h);
    c.dash = Math.max(0, c.dash - h);
    if (c.dash === 0) c.power = 0;
    c.stun = Math.max(0, c.stun - h);
    c.load = Math.min(1, c.load + h / RELOAD[c.gear]);
    if (c.frozen > 0) {
      c.frozen -= h;
      if (c.frozen <= 0) this.events.push({ kind: 'thaw', x: c.x, z: c.z, power: 0.5, car: c });
    }
    if (c.magnet > 0) {
      c.magnet -= h;
      if (c.magnet <= 0) c.drop();
    }
    // up in the air: nothing to drive on
    if (c.y > 0 || c.vy > 0) {
      c.vy -= 30 * h;
      c.y += c.vy * h;
      if (c.y <= 0) {
        c.y = 0;
        this.events.push({ kind: 'land', x: c.x, z: c.z, power: Math.min(1, -c.vy / 14), car: c });
        c.vy = c.vy < -9 ? -c.vy * 0.25 : 0;
        c.airborne = c.vy > 0 && c.airborne;
      }
    }
    let m = Math.hypot(input.x, input.z);
    const ux = m > 1e-4 ? input.x / m : 0;
    const uz = m > 1e-4 ? input.z / m : 0;
    // (a worn stick never quite rests in the middle)
    m = clamp((m - 0.16) / 0.72, 0, 1);
    if (!c.free) m = 0;
    if (c.stun > 0 || c.frozen > 0 || c.y > 0.35) {
      c.yaw = wrap(c.yaw + c.spin * h);
      c.spin *= Math.exp(-1.1 * h);
    } else if (m > 0) {
      c.spin = 0;
      const d = wrap(Math.atan2(ux, uz) - c.yaw);
      c.yaw = wrap(c.yaw + clamp(d, -1, 1) * Math.min(Math.abs(d), FEEL.TURN * h * (c.dash > 0 ? 0.25 : 1)) * (Math.abs(d) < 1 ? 1 / Math.max(Math.abs(d), 1e-4) : 1));
    }
    if (m > 0) {
      const slow = (c.charge > FEEL.TAP / c.loadTime ? 0.7 : 1) * (c.carries ? 0.86 : 1);
      const top = c.top * m * slow * (1 + 0.05 * this.behind[c.team]);
      let dx = ux * top - c.vx;
      let dz = uz * top - c.vz;
      const along = c.vx * ux + c.vz * uz;
      // faster than it can drive (after a bump): it's allowed to keep that for a while, but steers
      if (along > top) {
        const over = along - top;
        dx += ux * over * 0.82;
        dz += uz * over * 0.82;
      }
      const l = Math.hypot(dx, dz);
      if (l > 1e-5) {
        const give = Math.min(l * FEEL.GRIP * h, FEEL.PUSH * h, l) * (c.dash > 0 ? 0.3 : 1);
        c.vx += (dx / l) * give;
        c.vz += (dz / l) * give;
      }
    } else {
      const k = Math.exp(-(c.frozen > 0 ? 0.22 : c.y > 0.1 ? 0.1 : c.stun > 0 ? 1.3 : FEEL.GLIDE) * h);
      c.vx *= k;
      c.vz *= k;
    }
    if (c.y <= 0.1) {
      c.vx += this.slopeX * h * 0.5;
      c.vz += this.slopeZ * h * 0.5;
    }
    const s = c.speed;
    if (s > 27) {
      c.vx *= 27 / s;
      c.vz *= 27 / s;
    }
    c.x += c.vx * h;
    c.z += c.vz * h;
  }

  /** The boards round the rink: a rectangle with round corners. */
  private edge(x: number, z: number, r: number): [number, number, number] | null {
    const { HL, HW, R } = RINK;
    const qx = Math.abs(x) - (HL - R);
    const qz = Math.abs(z) - (HW - R);
    const sx = x < 0 ? -1 : 1;
    const sz = z < 0 ? -1 : 1;
    if (qx > 0 && qz > 0) {
      const l = Math.hypot(qx, qz);
      const d = l - R + r;
      return d > 0 ? [(sx * qx) / l, (sz * qz) / l, d] : null;
    }
    if (qx > qz) return qx - R + r > 0 ? [sx, 0, qx - R + r] : null;
    return qz - R + r > 0 ? [0, sz, qz - R + r] : null;
  }

  private fence(c: Car): void {
    const e = this.edge(c.x, c.z, c.r);
    if (!e) return;
    const [nx, nz, d] = e;
    c.x -= nx * d;
    c.z -= nz * d;
    const v = c.vx * nx + c.vz * nz;
    if (v <= 0) return;
    const bounce = 1 + (c.dash > 0 || v > 9 ? 0.5 : 0.25);
    c.vx -= nx * v * bounce;
    c.vz -= nz * v * bounce;
    if (v > 3) this.events.push({ kind: 'wall', x: c.x + nx * c.r, z: c.z + nz * c.r, power: Math.min(1, v / 20), car: c, nx: -nx, nz: -nz });
    if (c.dash > 0) c.dash = Math.min(c.dash, 0.05);
  }

  private crash(a: Car, b: Car): void {
    if (Math.abs(a.y - b.y) > 1.3) return;
    const min = a.r + b.r;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (dx * dx + dz * dz >= min * min) return;
    const [nx, nz, d] = unit(dx, dz);
    const total = a.mass + b.mass;
    const gap = min - d;
    a.x -= nx * gap * (b.mass / total);
    a.z -= nz * gap * (b.mass / total);
    b.x += nx * gap * (a.mass / total);
    b.z += nz * gap * (a.mass / total);
    const va = a.vx * nx + a.vz * nz;
    const vb = b.vx * nx + b.vz * nz;
    const rel = va - vb;
    if (rel <= 0) return;
    const mates = a.team === b.team;
    const j = ((1 + (mates ? 0.55 : 0.85)) * rel) / (1 / a.mass + 1 / b.mass);
    a.vx -= (nx * j) / a.mass;
    a.vz -= (nz * j) / a.mass;
    b.vx += (nx * j) / b.mass;
    b.vz += (nz * j) / b.mass;
    // who ran into whom?
    const from = a.dash > 0 && b.dash > 0 ? null : a.dash > 0 ? a : b.dash > 0 ? b : null;
    const power = Math.min(1, rel / 22);
    if (from) {
      const to = from === a ? b : a;
      const s = from === a ? 1 : -1;
      if (mates) {
        // a friendly push from behind: the partner flies off at full speed
        const [ux, uz] = unit(nx * s + to.hx * 0.8, nz * s + to.hz * 0.8);
        const v = 13 + 9 * from.power;
        if (to.free) {
          to.vx = ux * v;
          to.vz = uz * v;
          to.dash = 0.38;
          to.power = Math.max(0.35, from.power * 0.85);
          this.events.push({ kind: 'mate', x: to.x, z: to.z, power: from.power, car: from, other: to, nx: ux, nz: uz });
        }
        if (to.frozen > 0) to.frozen = 0.001;
      } else {
        const k = (3 + 8.5 * from.power) / Math.sqrt(to.mass);
        to.vx += nx * s * k;
        to.vz += nz * s * k;
        if (from.power > 0.4 && to.stun <= 0) {
          to.stun = (0.35 + 0.55 * from.power) / (to.mass > 1.5 ? 1.6 : 1);
          to.spin = (this.rnd() < 0.5 ? -1 : 1) * (5 + 9 * from.power);
          to.charge = -1;
        }
        if (to.frozen > 0) to.frozen = 0.001;
        to.drop();
      }
      from.dash = Math.min(from.dash, 0.06);
      from.vx *= 0.7;
      from.vz *= 0.7;
    }
    if (rel > 2.5) this.events.push({ kind: 'bump', x: a.x + nx * a.r, z: a.z + nz * a.r, power: from ? Math.max(power, from.power) : power * 0.7, car: from ?? a, other: from === b ? a : b, nx, nz });
  }

  // ── the ball ──

  private roll(b: Ball, h: number): void {
    b.alone += h;
    b.fire = Math.max(0, b.fire - h);
    if (b.y > 0 || b.vy > 0) {
      b.vy -= 32 * h;
      b.y += b.vy * h;
      if (b.y <= 0) {
        b.y = 0;
        if (b.vy < -3) this.events.push({ kind: 'balldrop', x: b.x, z: b.z, power: Math.min(1, -b.vy / 26), ball: b });
        b.vy = b.vy < -4 ? -b.vy * 0.42 : 0;
      }
    }
    if (b.asleep > 0) {
      b.asleep -= h;
      const k = Math.exp(-2.6 * h);
      b.vx *= k;
      b.vz *= k;
      if (b.asleep <= 0) this.events.push({ kind: 'awake', x: b.x, z: b.z, power: 0.5, ball: b });
    }
    if (b.hop(h) && b.asleep <= 0) {
      b.vy = 9.5;
      const [ux, uz] = unit(b.vx, b.vz);
      const turn = (this.rnd() - 0.5) * 2.2;
      const v = Math.max(3.5, b.speed);
      b.vx = (ux * Math.cos(turn) - uz * Math.sin(turn)) * v;
      b.vz = (ux * Math.sin(turn) + uz * Math.cos(turn)) * v;
    }
    const held = b.holder;
    if (held) {
      // the magnet: it sits in front of the car like a dog on a lead
      const tx = held.x + held.hx * (held.r + b.r * 0.96);
      const tz = held.z + held.hz * (held.r + b.r * 0.96);
      const k = 1 - Math.exp(-16 * h);
      b.vx += (held.vx + (tx - b.x) * 12 - b.vx) * k;
      b.vz += (held.vz + (tz - b.z) * 12 - b.vz) * k;
    } else if (b.y < 0.4) {
      const k = Math.exp(-(b.fire > 0 ? 0.08 : 0.34 / b.life) * h);
      b.vx *= k;
      b.vz *= k;
      const s = b.speed;
      const slow = s > 0.01 ? Math.max(0, s - 0.55 * h) / s : 0;
      b.vx *= slow;
      b.vz *= slow;
      if (b.asleep <= 0) {
        b.vx += this.slopeX * h;
        b.vz += this.slopeZ * h;
      }
      // magnets that are on, but still empty
      for (const c of this.cars) {
        if (c.magnet <= 0 || c.carries || !c.free) continue;
        const [nx, nz, d] = unit(c.x + c.hx * (c.r + b.r) - b.x, c.z + c.hz * (c.r + b.r) - b.z);
        if (d > REACH.magnet) continue;
        if (d < 0.9 && b.fire <= 0) {
          c.carries = b;
          b.holder = c;
          this.wake(b);
          this.touched(b, c, 0.2);
        } else {
          const pull = (30 * h * (1 - d / (REACH.magnet * 1.3))) / b.mass;
          b.vx += nx * pull;
          b.vz += nz * pull;
          b.vx *= Math.exp(-1.6 * h);
          b.vz *= Math.exp(-1.6 * h);
        }
      }
    }
    const max = FEEL.BALL_MAX * (b.life < 1 ? 0.8 : 1);
    const s = b.speed;
    if (s > max) {
      b.vx *= max / s;
      b.vz *= max / s;
    }
    b.x += b.vx * h;
    b.z += b.vz * h;
  }

  /** Is it on its way into this end's goal, and how many seconds until it's there? (Infinity = no.) */
  threat(b: Ball, end: Side, room = 0.2): number {
    const v = b.vx * end;
    if (!b.on || v < 3 || b.asleep > 0) return Infinity;
    const t = (RINK.HL - b.x * end) / v;
    if (t < 0) return Infinity;
    const g = this.goal[end < 0 ? 0 : 1];
    return Math.abs(b.z + b.vz * t) < g + room ? t : Infinity;
  }

  private unhold(b: Ball): void {
    if (b.holder) {
      b.holder.magnet = Math.min(b.holder.magnet, 0.01);
      b.holder.carries = null;
      this.events.push({ kind: 'dropped', x: b.x, z: b.z, power: 0.3, car: b.holder, ball: b });
    }
    b.holder = null;
  }

  private wake(b: Ball): void {
    if (b.asleep > 0) {
      b.asleep = 0;
      this.events.push({ kind: 'awake', x: b.x, z: b.z, power: 1, ball: b });
    }
  }

  /** Somebody has touched it: remember who. */
  private touched(b: Ball, c: Car, power: number): void {
    const was = b.last[0];
    if (was && was.car === c) {
      was.t = this.time;
      was.power = Math.max(power, was.power * 0.5);
    } else b.last.unshift({ car: c, t: this.time, power });
    if (b.last.length > 4) b.last.length = 4;
    b.by[c.team] = c;
    b.alone = 0;
  }

  /** Two partners, one real hit right after the other: the ball catches fire. (Ask before `touched`.) */
  private lights(b: Ball, c: Car): boolean {
    const was = b.last[0];
    if (b.fire > 0 || !was || was.car === c || was.car.team !== c.team) return false;
    if (was.power < 0.25 || this.time - was.t > FEEL.COMBO || this.time < this.relight[c.team]) return false;
    b.fire = 3;
    b.fireTeam = c.team;
    this.relight[c.team] = this.time + FEEL.RELIGHT;
    return true;
  }

  /** The direction towards the others' goal from the ball: the nearest part of the opening. */
  private goalward(b: Ball, c: Car, nx: number, nz: number): [number, number] {
    const gx = -c.end * (RINK.HL + 1);
    const g = this.goal[1 - c.team] - 1.1;
    // where the shot would pass the line by itself, moved inside the posts
    const t = nx * -c.end > 0.15 ? (gx - b.x) / nx : 0;
    const z = t > 0 ? clamp(b.z + nz * t, -g, g) : 0;
    const [ux, uz] = unit(gx - b.x, z - b.z);
    return [ux, uz];
  }

  /** A real shot: the ball leaves with a speed the car has decided. */
  private kick(c: Car, b: Ball, k: number, held: boolean): void {
    if (b.holder) {
      b.holder.carries = null;
      b.holder.magnet = Math.min(b.holder.magnet, 0.01);
      b.holder = null;
    }
    this.wake(b);
    const [cx, cz] = unit(b.x - c.x, b.z - c.z);
    // mostly where the bumper hits it, partly where the nose points …
    let [nx, nz] = unit(cx * (held ? 0.2 : 0.62) + c.hx * (held ? 0.8 : 0.38), cz * (held ? 0.2 : 0.62) + c.hz * (held ? 0.8 : 0.38));
    // … and a little where the player surely meant
    const [gx, gz] = this.goalward(b, c, nx, nz);
    const dot = nx * gx + nz * gz;
    const aim = clamp(this.help.aim[c.team] + 0.2 * this.behind[c.team], 0, 0.85) * clamp((dot - 0.25) / 0.5, 0, 1);
    [nx, nz] = unit(nx + (gx - nx) * aim, nz + (gz - nz) * aim);
    const lit = this.lights(b, c);
    this.touched(b, c, 0.35 + k * 0.65);
    const speed = lit ? FEEL.BALL_FIRE : Math.max(b.speed * 0.5, FEEL.BALL_NUDGE + (FEEL.BALL_SUPER - FEEL.BALL_NUDGE) * k);
    b.vx = nx * speed * b.life;
    b.vz = nz * speed * b.life;
    if (lit) this.events.push({ kind: 'fire', x: b.x, z: b.z, power: 1, car: c, other: b.last[1]?.car, ball: b, nx, nz });
    this.events.push({ kind: 'shot', x: b.x - nx * b.r, z: b.z - nz * b.r, power: lit ? 1 : 0.35 + 0.65 * k, car: c, ball: b, nx, nz });
  }

  private hit(c: Car, b: Ball): void {
    if (b.holder === c) return;
    let min = c.r + b.r;
    const dx = b.x - c.x;
    const dz = b.z - c.z;
    const dd = dx * dx + dz * dz;
    const front = c.plough ? dx * c.hx + dz * c.hz : 0;
    if (c.plough) {
      // a plough is a wide, flat nose: whatever is in front of it gets pushed straight ahead
      const across = Math.abs(dx * c.hz - dz * c.hx);
      if (front > 0 && front < c.r + 0.35 + b.r && across < c.r + 1.15) min = Math.max(min, Math.sqrt(dd) + 0.02);
    }
    if (dd >= min * min) {
      // close in front of the nose: it's a little easier to keep than on a real rink
      if (b.holder || b.fire > 0 || !c.free || dd > (min + 0.5) * (min + 0.5) || c.dash > 0) return;
      const ahead = dx * c.hx + dz * c.hz;
      if (ahead < Math.sqrt(dd) * 0.6 || c.vx * c.hx + c.vz * c.hz < 3) return;
      const off = dx * c.hz - dz * c.hx;
      const k = (c.team === 0 ? 0.05 : 0.03) * clamp(off, -1, 1);
      b.vx -= c.hz * k * 4;
      b.vz += c.hx * k * 4;
      return;
    }
    let [nx, nz] = unit(dx, dz);
    const d = Math.sqrt(dd);
    if (c.plough && front > 0) [nx, nz] = unit(nx * 0.35 + c.hx * 0.65, nz * 0.35 + c.hz * 0.65);
    const gap = min - d;
    if (gap > 0.03 || !c.plough) {
      b.x += nx * gap * 0.85;
      b.z += nz * gap * 0.85;
      c.x -= nx * gap * 0.15;
      c.z -= nz * gap * 0.15;
    }
    const enemyFire = b.fire > 0 && b.fireTeam !== c.team;
    const rel = c.vx * nx + c.vz * nz - (b.vx * nx + b.vz * nz);
    if (b.holder && b.holder !== c && b.holder.team !== c.team && (c.dash > 0 || rel > 6)) this.unhold(b);
    // (in the very last moment, or just well played: the audience knows the difference)
    const left = this.threat(b, c.end);
    const saved = left < 1.2 && b.speed > 9;
    const heroic = left < 0.6 && b.speed > 13 ? 1 : 0.4;
    if (rel <= 0) return;
    if (enemyFire) {
      // it can be stopped – but whoever does it goes for a ride
      const v = b.speed;
      c.vx = (c.vx * 0.3 + b.vx * 0.62) / Math.sqrt(c.mass);
      c.vz = (c.vz * 0.3 + b.vz * 0.62) / Math.sqrt(c.mass);
      c.stun = Math.max(c.stun, 0.55);
      c.spin = 11;
      c.charge = -1;
      const j = 1.35 * rel;
      b.vx += nx * j;
      b.vz += nz * j;
      const s = Math.max(1, b.speed);
      b.vx *= Math.min(1, (v * 0.55) / s);
      b.vz *= Math.min(1, (v * 0.55) / s);
      b.fire = 0;
      this.touched(b, c, 0.2);
      this.events.push({ kind: 'doused', x: b.x, z: b.z, power: saved ? 1 : 0.5, car: c, ball: b });
      if (saved) this.events.push({ kind: 'save', x: b.x, z: b.z, power: 1, car: c, ball: b });
      return;
    }
    const dashing = c.dash > 0 && c.vx * nx + c.vz * nz > 5;
    if (dashing && !b.holder) {
      const k = c.power > 0.2 ? (c.power - 0.3) / 0.7 : 0;
      this.kick(c, b, clamp(k, 0, 1), false);
      c.vx *= 0.62;
      c.vz *= 0.62;
      c.dash = Math.min(c.dash, 0.04);
    } else {
      this.wakeIf(b, rel);
      const j = (1.62 * rel) / (1 / c.mass + 1 / b.mass);
      b.vx += (nx * j) / b.mass;
      b.vz += (nz * j) / b.mass;
      c.vx -= ((nx * j) / c.mass) * 0.42;
      c.vz -= ((nz * j) / c.mass) * 0.42;
      const power = Math.min(1, rel / 24);
      if (rel > 1.2) this.touched(b, c, power);
      else {
        // leaning on it: still a touch
        b.alone = 0;
        b.by[c.team] = c;
      }
      if (rel > 2) this.events.push({ kind: 'touch', x: b.x - nx * b.r, z: b.z - nz * b.r, power, car: c, ball: b, nx, nz });
    }
    if (saved && this.threat(b, c.end) === Infinity) this.events.push({ kind: 'save', x: b.x, z: b.z, power: heroic, car: c, ball: b });
  }

  private wakeIf(b: Ball, rel: number): void {
    if (rel > 3) this.wake(b);
  }

  /** Two old years bump into each other. */
  private knock(a: Ball, b: Ball): void {
    const min = a.r + b.r;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    if (dx * dx + dz * dz >= min * min) return;
    const [nx, nz, d] = unit(dx, dz);
    const gap = (min - d) / 2;
    a.x -= nx * gap;
    a.z -= nz * gap;
    b.x += nx * gap;
    b.z += nz * gap;
    const rel = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
    if (rel <= 0) return;
    const j = (1.85 * rel) / (1 / a.mass + 1 / b.mass);
    a.vx -= (nx * j) / a.mass;
    a.vz -= (nz * j) / a.mass;
    b.vx += (nx * j) / b.mass;
    b.vz += (nz * j) / b.mass;
    if (rel > 2) this.events.push({ kind: 'ballwall', x: a.x + nx * a.r, z: a.z + nz * a.r, power: Math.min(1, rel / 26), ball: a, nx, nz });
  }

  private boards(b: Ball): void {
    const { HL, DEPTH, POST } = RINK;
    const end: Side = b.x < 0 ? -1 : 1;
    const g = this.goal[end < 0 ? 0 : 1];
    // the posts
    for (const s of [-1, 1]) {
      const dx = b.x - end * HL;
      const dz = b.z - s * (g + POST);
      const min = b.r * 0.86 + POST;
      if (dx * dx + dz * dz < min * min && b.y < 2.4) {
        const [nx, nz, d] = unit(dx, dz);
        b.x += nx * (min - d);
        b.z += nz * (min - d);
        const v = b.vx * nx + b.vz * nz;
        if (v < 0) {
          b.vx -= nx * v * 1.8;
          b.vz -= nz * v * 1.8;
          if (-v > 4) this.events.push({ kind: 'post', x: end * HL, z: s * g, power: Math.min(1, -v / 26), ball: b, nx, nz });
        }
      }
    }
    const mouth = Math.abs(b.z) < g;
    if (mouth && b.x * end > HL - b.r) {
      // on its way in: only the net stops it now
      const side = Math.max(0.05, g - b.r * 0.8);
      if (b.x * end > HL && Math.abs(b.z) > side) {
        b.z = clamp(b.z, -side, side);
        b.vz *= -0.4;
      }
      if (b.x * end > HL + b.r * 0.5) this.scored(b, end);
      const back = HL + DEPTH - b.r;
      if (b.x * end > back) {
        b.x = end * back;
        b.vx *= -0.2;
      }
      return;
    }
    const e = this.edge(b.x, b.z, b.r);
    if (!e) return;
    const [nx, nz, d] = e;
    b.x -= nx * d;
    b.z -= nz * d;
    const v = b.vx * nx + b.vz * nz;
    if (v <= 0) return;
    this.unholdIf(b, v);
    b.vx -= nx * v * 1.8;
    b.vz -= nz * v * 1.8;
    if (v > 1.5) this.events.push({ kind: 'ballwall', x: b.x + nx * b.r, z: b.z + nz * b.r, power: Math.min(1, v / 26), ball: b, nx: -nx, nz: -nz });
  }

  private unholdIf(b: Ball, v: number): void {
    if (b.holder && v > 14) this.unhold(b);
  }

  private scored(b: Ball, end: Side): void {
    const team: Team = end < 0 ? 1 : 0;
    const last = b.last[0]?.car ?? null;
    const by = b.by[team];
    // an own goal is one the others haven't touched for a while
    const own = !by || (!!last && last.team !== team && !b.last.some((l) => l.car.team === team && this.time - l.t < 2.5));
    const helper = b.last.find((l) => l.car.team === team && l.car !== by && this.time - l.t < 5)?.car ?? null;
    this.unhold(b);
    this.events.push({ kind: 'goal', x: b.x, z: b.z, power: Math.min(1, b.speed / 30), ball: b, team, own, car: (own ? last : by) ?? undefined, assist: own ? null : helper, hot: b.fire > 0 });
    b.on = false;
  }

  // ── the ones in the goal ──

  private guard(g: Guard, b: Ball): void {
    if (g.down > 0 || (g.tired > 0 && g.kind !== 'snowman')) return;
    const [nx, nz, d] = unit(b.x - g.x, b.z - g.z);
    const min = g.r + b.r;
    if (d >= min) return;
    const v = b.vx * nx + b.vz * nz;
    if (b.fire > 0 && b.fireTeam !== g.team) {
      // straight through
      g.down = g.kind === 'snowman' ? 9 : 2.6;
      this.events.push({ kind: 'crumble', x: g.x, z: g.z, power: 1, guard: g, ball: b });
      return;
    }
    b.x += nx * (min - d);
    b.z += nz * (min - d);
    if (v >= 0) return;
    const saved = this.threat(b, g.end, 0.6) < 1.5;
    if (g.kind === 'snowman' && -v > 21) {
      // he does stop it, but it costs him his head
      g.down = 8;
      b.vx = b.vx * 0.35 - g.end * 5;
      b.vz *= 0.5;
      this.events.push({ kind: 'crumble', x: g.x, z: g.z, power: 0.8, guard: g, ball: b });
    } else {
      b.vx -= nx * v * 1.85;
      b.vz -= nz * v * 1.85;
      if (g.kind === 'keeper' && saved) {
        b.vx -= g.end * 4;
        g.tired = BOW;
      }
    }
    this.unhold(b);
    g.act = 1;
    if (saved && -v > 4) this.events.push({ kind: 'save', x: b.x, z: b.z, power: Math.min(1, -v / 26), guard: g, ball: b });
  }

  /** Cars can't drive through them either – but a super bump turns a snowman into snow. */
  private push(g: Guard, c: Car): void {
    if (g.down > 0 || c.y > 1.2 || (g.tired > 0 && g.kind !== 'snowman')) return;
    const [nx, nz, d] = unit(c.x - g.x, c.z - g.z);
    const min = g.r + c.r;
    if (d >= min) return;
    if (g.kind === 'snowman' && c.team !== g.team && c.dash > 0 && c.power > 0.55) {
      g.down = 9;
      c.vx *= 0.5;
      c.vz *= 0.5;
      this.events.push({ kind: 'crumble', x: g.x, z: g.z, power: 0.8, guard: g, car: c });
      return;
    }
    c.x += nx * (min - d);
    c.z += nz * (min - d);
    const v = c.vx * nx + c.vz * nz;
    if (v < 0) {
      c.vx -= nx * v * 1.5;
      c.vz -= nz * v * 1.5;
    }
  }

  private rules(dt: number): void {
    const { HL, CREASE } = RINK;
    for (const g of this.guards) {
      g.act = Math.max(0, g.act - dt * 2.2);
      g.tired = Math.max(0, g.tired - dt);
      if (g.down > 0) {
        g.down -= dt;
        if (g.down <= 0) this.events.push({ kind: 'rebuilt', x: g.x, z: g.z, power: 0.5, guard: g });
        continue;
      }
      // the ball that worries it most
      let near: Ball | null = null;
      let best = 1e9;
      for (const b of this.balls) {
        if (!b.on || b.asleep > 0) continue;
        const d = Math.hypot(b.x - g.x, b.z - g.z) - (b.vx * g.end > 0 ? 6 : 0);
        if (d < best) {
          best = d;
          near = b;
        }
      }
      const room = this.goal[g.team] - g.r * 0.6;
      if (g.kind === 'snowman') {
        // he isn't fast. He's a snowman.
        const to = Math.sin(this.time * 0.6 + g.end) * room * 0.3;
        g.vz = clamp((to - g.z) * 2, -1, 1);
      } else if (g.tired > 0) {
        // over to the post, out of the way
        const to = (g.z < 0 ? -1 : 1) * (this.goal[g.team] + 0.9);
        g.vz += (clamp((to - g.z) * 4, -3, 3) - g.vz) * (1 - Math.exp(-dt * 6));
      } else if (near) {
        const v = near.vx * g.end;
        const t = v > 2 ? clamp((g.x * g.end - near.x * g.end) / v, 0, 0.9) : 0;
        const to = clamp(near.z + near.vz * t, -room, room);
        const top = g.kind === 'keeper' ? 3.6 : 2.4;
        const want = clamp((to - g.z) * 6, -top, top);
        g.vz += (want - g.vz) * (1 - Math.exp(-dt * 7));
      } else g.vz *= Math.exp(-dt * 4);
      g.z += g.vz * dt;
      if (g.tired <= 0) g.z = clamp(g.z, -room - 1.5, room + 1.5);
      if (g.kind === 'kede' && near && g.tired <= 0 && near.y < 1.5) {
        const d = Math.hypot(near.x - g.x, near.z - g.z);
        // "Now I'm going to tell you about 2023 …"
        if (d < 5.4 && near.vx * g.end > 2 && near.fire <= 0 && !near.holder) {
          // (and rolls over to the other side, away from all this)
          near.asleep = 1.7;
          near.vx = -g.end * 9;
          near.vz = clamp(near.z, -1, 1) * 3;
          g.tired = NAP;
          g.act = 1;
          this.events.push({ kind: 'asleep', x: near.x, z: near.z, power: 1, guard: g, ball: near });
          if (this.threat(near, g.end, 0.4) < 1.5) this.events.push({ kind: 'save', x: near.x, z: near.z, power: 0.6, guard: g, ball: near });
        }
      }
    }
    // no parking in front of one's own goal
    for (const c of this.cars) {
      const home = Math.hypot(c.x - c.end * HL, c.z) < CREASE + 0.3 && c.y < 0.4;
      const was = c.park;
      if (home && c.frozen <= 0) {
        const busy = this.balls.some((b) => b.on && Math.hypot(b.x - c.end * HL, b.z) < CREASE + 3);
        c.park += dt * (busy ? 0.6 : 1);
      } else c.park = Math.max(0, c.park - dt * 2.5);
      if (was < FEEL.PARKING * 0.45 && c.park >= FEEL.PARKING * 0.45) this.events.push({ kind: 'parkwarn', x: c.x, z: c.z, power: 0.4, car: c });
      if (c.park >= FEEL.PARKING) {
        c.park = 0;
        c.vx = (-c.end * 13) / Math.sqrt(c.mass);
        c.vz = clamp(c.z * 1.2, -4, 4);
        c.vy = 12.5;
        c.y = 0.05;
        c.spin = (c.z < 0 ? -1 : 1) * 9;
        c.stun = 0.9;
        c.airborne = true;
        this.events.push({ kind: 'parking', x: c.x, z: c.z, power: 1, car: c });
      }
    }
    for (const b of this.balls) if (b.on) this.unstick(b, dt);
  }

  /** It must never be stuck, and never be boring. */
  private unstick(b: Ball, dt: number): void {
    if (b.y > 0.5 || b.asleep > 0) return;
    const { HL, HW } = RINK;
    // (it can't have left – but if a number ever goes wrong, a new one falls from the sky)
    if (!Number.isFinite(b.x + b.z + b.vx + b.vz) || Math.abs(b.x) > HL + 5 || Math.abs(b.z) > HW + 1) {
      this.serve(b.n);
      return;
    }
    const pressed = this.cars.filter((c) => Math.hypot(c.x - b.x, c.z - b.z) < c.r + b.r + 0.3).length;
    if (pressed && b.speed < 3 && !b.holder) b.squeezed += dt * (pressed > 1 ? 1.4 : 0.8);
    else b.squeezed = Math.max(0, b.squeezed - dt * 1.5);
    if (b.squeezed > 1.7) {
      // enough is enough: it pushes everybody away and rolls out to the middle
      b.squeezed = 0;
      for (const c of this.cars) {
        const [nx, nz, d] = unit(c.x - b.x, c.z - b.z);
        if (d > 5) continue;
        c.vx += (nx * 9) / c.mass;
        c.vz += (nz * 9) / c.mass;
        c.vy = 4.5;
        c.y = Math.max(c.y, 0.01);
      }
      const a = (this.rnd() - 0.5) * 1.6;
      const [ux, uz] = unit(-b.x + 0.01, -b.z);
      b.vx = (ux * Math.cos(a) - uz * Math.sin(a)) * 9;
      b.vz = (ux * Math.sin(a) + uz * Math.cos(a)) * 9;
      b.vy = 7;
      b.alone = 0;
      this.events.push({ kind: 'burst', x: b.x, z: b.z, power: 1, ball: b });
    }
    if (b.alone > 6.5 && b.speed < 5) {
      // nobody comes? Then it rolls over to somebody
      const c = this.cars.reduce((m, o) => (Math.hypot(o.x - b.x, o.z - b.z) < Math.hypot(m.x - b.x, m.z - b.z) ? o : m));
      const [ux, uz] = unit(c.x * 0.6 - b.x, c.z * 0.6 - b.z);
      b.vx = ux * 7;
      b.vz = uz * 7;
      b.vy = 5;
      b.alone = 1.5;
      this.events.push({ kind: 'bored', x: b.x, z: b.z, power: 0.5, ball: b });
    }
  }

  // ── snowballs ──

  private fly(h: number): void {
    for (let i = this.shells.length - 1; i >= 0; i--) {
      const s = this.shells[i];
      s.t -= h;
      s.x += s.vx * h;
      s.z += s.vz * h;
      let gone = s.t <= 0 || !!this.edge(s.x, s.z, 0.4);
      const [ux, uz] = unit(s.vx, s.vz);
      for (const b of this.balls) {
        if (gone || !b.on || b.y > 2) continue;
        if (Math.hypot(b.x - s.x, b.z - s.z) > b.r + 0.55) continue;
        gone = true;
        const save = this.threat(b, s.car.end) < 1.2;
        this.unhold(b);
        this.wake(b);
        const [cx, cz] = unit(b.x - s.x, b.z - s.z);
        let [nx, nz] = unit(ux * 0.75 + cx * 0.25, uz * 0.75 + cz * 0.25);
        const [gx, gz] = this.goalward(b, s.car, nx, nz);
        const aim = this.help.aim[s.car.team] * clamp((nx * gx + nz * gz - 0.4) / 0.4, 0, 1);
        [nx, nz] = unit(nx + (gx - nx) * aim, nz + (gz - nz) * aim);
        const lit = this.lights(b, s.car);
        this.touched(b, s.car, 0.9);
        const v = lit ? FEEL.BALL_FIRE : FEEL.BALL_CANNON;
        b.vx = nx * v * b.life;
        b.vz = nz * v * b.life;
        if (lit) this.events.push({ kind: 'fire', x: b.x, z: b.z, power: 1, car: s.car, other: b.last[1]?.car, ball: b, nx, nz });
        this.events.push({ kind: 'blast', x: s.x, z: s.z, power: 1, car: s.car, ball: b, nx, nz });
        if (save) this.events.push({ kind: 'save', x: b.x, z: b.z, power: 1, car: s.car, ball: b });
      }
      for (const g of this.guards) {
        if (gone || g.team === s.car.team || g.down > 0 || Math.hypot(g.x - s.x, g.z - s.z) > g.r + 0.5) continue;
        gone = true;
        if (g.kind === 'snowman') g.down = 9;
        else g.tired = Math.max(g.tired, 2);
        this.events.push({ kind: 'blast', x: s.x, z: s.z, power: 0.8, car: s.car, guard: g, nx: -ux, nz: -uz });
        if (g.kind === 'snowman') this.events.push({ kind: 'crumble', x: g.x, z: g.z, power: 0.8, guard: g, car: s.car });
      }
      for (const c of this.cars) {
        if (gone || c === s.car || c.y > 1.2) continue;
        if (Math.hypot(c.x - s.x, c.z - s.z) > c.r + 0.45) continue;
        gone = true;
        const mate = c.team === s.car.team;
        c.vx += (ux * (mate ? 10 : 13)) / c.mass;
        c.vz += (uz * (mate ? 10 : 13)) / c.mass;
        if (!mate) {
          c.stun = Math.max(c.stun, 0.75);
          c.spin = (this.rnd() < 0.5 ? -1 : 1) * 12;
          c.charge = -1;
          c.drop();
        }
        this.events.push({ kind: 'blast', x: s.x, z: s.z, power: 0.8, car: s.car, other: c, nx: ux, nz: uz });
      }
      if (gone) {
        if (s.t <= 0 || !!this.edge(s.x, s.z, 0.4)) this.events.push({ kind: 'blast', x: s.x, z: s.z, power: 0.3, car: s.car, nx: -ux, nz: -uz });
        this.shells.splice(i, 1);
      }
    }
  }

  /** Børge and Birthe shake the rink: everything hops. */
  shake(up: number): void {
    for (const c of this.cars) {
      if (c.y > 0.2) continue;
      c.vy = up * (0.8 + this.rnd() * 0.4);
      c.y = 0.01;
      c.vx += (this.rnd() - 0.5) * 5;
      c.vz += (this.rnd() - 0.5) * 5;
    }
    for (const b of this.balls) {
      if (!b.on) continue;
      b.vy = up * 1.2;
      b.vx += (this.rnd() - 0.5) * 10;
      b.vz += (this.rnd() - 0.5) * 10;
    }
  }
}
