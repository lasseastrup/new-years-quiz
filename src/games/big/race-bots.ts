import * as THREE from 'three';
import { BOTTLE_HALF, GIFT_LATS, JOB, LINK, TOP, type Kart } from './race-rules.ts';
import type { Race } from './race-sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The computer's drivers. They see what a player sees, look a second or two
//  ahead, and make mistakes: each has its own temper, and it changes its mind
//  now and then. They drive for the tests, and for a chair that is empty.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp } = THREE.MathUtils;

export class RaceBot {
  /** How well it drives (0.4 = somebody who has never tried it, 1 = somebody who always wins), and where on the road it likes to be. */
  private readonly skill: number;
  private line = 0;
  private mood = 0;
  private wait = 0;
  private aHold = 0;
  private useIn = 1;
  private drifting = 0;
  private hopIn = 0;
  private wantsBottle = false;
  private seen = 0;
  private slip = 0;
  private slipBy = 0;
  private readonly rnd: () => number;

  constructor(
    rnd: () => number = Math.random,
    skill = 0.72 + rnd() * 0.24,
  ) {
    this.rnd = rnd;
    this.skill = skill;
  }

  think(race: Race, k: Kart, dt: number): void {
    const { stick } = k;
    if (this.aHold > 0) {
      this.aHold -= dt;
      k.a = this.aHold > 0;
    }
    if (k.job) return this.work(race, k, dt);
    if (!k.racing || k.fly) {
      stick.x = stick.y = 0;
      k.b = false;
      return;
    }
    if (race.rides(k)) {
      const g = race.giants[k.team];
      // the passenger steers along, a little late
      if (g) stick.x += (g.lead.stick.x - stick.x) * Math.min(1, dt * 4);
      stick.y = 0;
      k.b = false;
      return;
    }
    const T = race.track;
    this.mood -= dt;
    if (this.mood <= 0) {
      this.mood = 1.2 + this.rnd() * 2.5;
      this.line = (this.rnd() - 0.5) * 6.4;
      this.wantsBottle = this.rnd() < 0.75;
    }

    // ── where on the road? ──
    const s = T.wrap(k.dist);
    const v = Math.max(6, k.v);
    const near = T.bendAt(s + v * 0.35);
    const far = T.bendAt(s + v * 1.1);
    let lat = this.line * (1 - Math.min(0.85, Math.abs(far) * 14)) + clamp(far * 95, -4.4, 4.4);
    const mate = race.mate(k);
    if (!k.item && k.unwrap <= 0) lat = this.toGift(race, k, lat);
    for (const [at, l] of T.def.pads) {
      const d = T.gap(T.at(at), s);
      if (d > 2 && d < 32) lat = l + clamp(lat - l, -1.5, 1.5);
    }
    // whoever is close to the partner comes a little closer still
    const gap = mate && mate.racing && !mate.fly ? mate.dist - k.dist : 999;
    if (mate && Math.abs(gap) < 16 && race.links[k.team].rest < 1) lat += (clamp(mate.lat, -4.5, 4.5) - lat) * 0.45;
    // through the other team's string of lights nobody drives on purpose; around traps and puddles they try to
    for (const q of [...race.traps, ...race.puddles.filter((p) => p.what === 'vand')]) {
      const d = T.gap(q.dist, k.dist);
      if (d > 1 && d < 7 + v * 0.8 * this.skill && Math.abs(q.lat - k.lat) < 2.6) lat = q.lat + (k.lat >= q.lat ? 3.4 : -3.4);
    }
    for (const b of race.balls) if (b.dist < k.dist && k.dist - b.dist < 16 && Math.abs(b.lat - k.lat) < 4) lat = b.lat > 0 ? -5.4 : 5.4;
    const c = T.def.cannon;
    if (race.bottle.open) {
      const d = T.gap(T.at(c.at), s);
      if (d > 0 && d < 46 && this.wantsBottle) lat = c.lat;
      // into it, or well past it, but not along the glass
      else if (d > -12 && d < 34 && lat < c.lat - BOTTLE_HALF) lat = Math.min(lat, c.lat - 5.4);
    }
    lat = clamp(lat, -5.9, 5.9);

    // ── the wheel ──
    const ahead = 5 + v * 0.42;
    const want = Math.atan2(lat - k.lat, ahead);
    const turnMax = 2.25 * clamp(v / 7, 0.2, 1) * (1 - 0.3 * clamp((v - 15) / 18, 0, 1));
    const wobble = Math.sin(race.time * 1.7 + k.index * 2.1) * (1 - this.skill) * 0.8;
    // now and then somebody looks away, laughs, or turns too far
    this.slip -= dt;
    if (this.slip <= 0 && this.rnd() < dt * 0.55 * (1 - this.skill)) {
      this.slip = 0.35 + this.rnd() * 0.5;
      this.slipBy = this.rnd() < 0.5 ? -0.8 : 0.8;
    }
    const x = clamp((want - k.rel) * 3 + (near * v) / turnMax + wobble + (this.slip > 0 ? this.slipBy : 0), -1, 1);
    stick.x += (x - stick.x) * Math.min(1, dt * (2.5 + this.skill * 11));

    // ── sideways through the bends ──
    this.hopIn -= dt;
    if (!k.b) {
      if (Math.abs(far) > 0.024 && Math.sign(far) === Math.sign(near) && Math.abs(near) > 0.014 && k.v > 13 && this.hopIn <= 0 && k.air <= 0) {
        if (this.rnd() < this.skill ** 2 * 0.95) {
          k.b = true;
          this.drifting = 0;
        } else this.hopIn = 1.6;
      }
    } else {
      this.drifting += dt;
      // the stick makes the bend tighter or wider
      if (k.drift) stick.x = clamp((want - k.rel) * 2.6 + (near * v) / turnMax - k.drift * 0.62, -1, 1);
      const done = Math.abs(T.bendAt(s + v * 0.3)) < 0.013 || (k.drift !== 0 && Math.sign(near) !== k.drift && Math.abs(near) > 0.01);
      if ((done && this.drifting > 0.25) || Math.abs(k.lat) > 6.9 || this.drifting > 3.4) {
        k.b = false;
        this.hopIn = 0.5;
      }
    }
    // over the ramp: a trick
    if (k.leap && !k.trick && k.air > 0.12 && !k.b && this.rnd() < dt * 5 * this.skill) {
      k.b = true;
      this.drifting = 0.3;
    }
    // something comes from behind: hop!
    for (const q of race.corks) {
      const d = k.dist - q.dist;
      if (q.target === k && d > 0 && d < 9 && k.air <= 0 && this.hopIn <= 0) {
        this.hopIn = 1.2;
        if (this.rnd() < 0.22 + this.skill * 0.12) {
          k.b = true;
          this.drifting = 0.3;
        }
      }
    }

    // ── waiting for the partner ──
    stick.y = 0;
    this.wait -= dt;
    const L = race.links[k.team];
    const lead = race.reach(race.rear(k.team)) - race.reach(race.rear(k.team === 'kids' ? 'adults' : 'kids'));
    if (mate && gap < -LINK.near + 1 && gap > -42 && L.rest < 1.6 && !L.on && lead < 60 && k.dist < race.goal - 260) stick.y = Math.sin(race.time * 2.2 + k.index) > -0.35 ? 0.9 : 0;

    this.useIt(race, k, dt);
  }

  private toGift(race: Race, k: Kart, lat: number): number {
    const T = race.track;
    const s = T.wrap(k.dist);
    T.def.gifts.forEach((at, row) => {
      const d = T.gap(T.at(at), s);
      if (d < 1 || d > 34) return;
      let best = 99;
      let to = lat;
      GIFT_LATS.forEach((l, i) => {
        if (race.gifts[row][i] > race.time + d / Math.max(8, k.v)) return;
        const far = Math.abs(l - k.lat);
        if (far < best) {
          best = far;
          to = l;
        }
      });
      lat = to;
    });
    return lat;
  }

  /** When to press A. */
  private useIt(race: Race, k: Kart, dt: number): void {
    if (race.isGiant(k)) {
      // stamp when somebody is near, but not every time
      if (this.aHold <= 0 && race.giants[k.team]!.stomp <= 0 && this.rnd() < dt * 1.8 && race.foes(k).some((f) => f.racing && !f.untouchable && Math.abs(race.track.gap(f.dist, k.dist)) < 8.5)) {
        this.aHold = 0.12;
        k.a = true;
      }
      return;
    }
    if (!k.item || k.unwrap > 0 || this.aHold > 0) {
      this.useIn = 0.5 + this.rnd() * 1.6;
      this.seen = 0;
      return;
    }
    this.useIn -= dt;
    this.seen += dt;
    if (this.useIn > 0) return;
    const T = race.track;
    const s = T.wrap(k.dist);
    const straight = Math.abs(T.bendAt(s + 10)) < 0.02 && Math.abs(k.rel) < 0.3;
    const foes = race.foes(k).filter((f) => f.racing);
    const behind = Math.min(99, ...foes.map((f) => k.dist - f.dist).filter((d) => d > 0));
    const prey = race.prey(k);
    const go = {
      raket: straight && k.boost < 0.2,
      stjerne: k.place > 1 || behind < 20,
      prop: !!prey && prey.dist - k.dist < 110,
      bonbon: behind < 26 || this.seen > 7,
      floede: true,
      skjold: race.corks.some((c) => c.target?.team === k.team) || this.seen > 4,
      bombe: !!prey,
    }[k.item];
    if (!go && this.seen < 9) return;
    this.aHold = 0.12;
    k.a = true;
    this.useIn = k.ammo > 1 ? 0.9 + this.rnd() * 1.2 : 1;
  }

  /** In goal: aim, shoot, help. */
  private work(race: Race, k: Kart, dt: number): void {
    const j = k.job!;
    k.b = false;
    const t = j.target;
    if (!t) {
      k.stick.x = k.stick.y = 0;
      return;
    }
    this.mood -= dt;
    if (this.mood <= 0) {
      this.mood = 0.7 + this.rnd() * 0.8;
      this.line = (this.rnd() - 0.5) * 3.4 * (1.5 - this.skill);
    }
    const lat = t.lat + this.line;
    const far = Math.min(24, Math.max(4, t.v || TOP) * JOB.fall + this.line);
    k.stick.x = clamp((lat - j.lat) * 0.5, -1, 1);
    k.stick.y = clamp((j.ahead - far) * 0.4, -1, 1);
    if (this.aHold > 0) return;
    this.useIn -= dt;
    if (j.load <= 0 && this.useIn <= 0 && Math.abs(lat - j.lat) < 1.8 && Math.abs(j.ahead - far) < 3) {
      this.aHold = 0.1;
      k.a = true;
      this.useIn = 0.15 + this.rnd() * 0.9;
    } else if (j.turbo <= 0 && this.rnd() < dt * 1.5) k.b = true;
  }
}
