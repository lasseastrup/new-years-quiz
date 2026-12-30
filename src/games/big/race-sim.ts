import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { fair } from '../../engine/fair.ts';
import { type Ball, type Blow, type Bomb, BOMB_FALL, BOTTLE_HALF, CHANCE, type Cork, DRIFT_AT, DRIFT_BOOST, type Giant, GIANT_SECS, GIFT_LATS, GRAVITY, HELP, type Item, ITEMS, JOB, type JobShot, Kart, LINK, type Link, otherSide, PAD_HALF, type Puddle, type Push, type RaceOpts, SIDES, SPURT, TOP, type Trap, TURN } from './race-rules.ts';
import type { RaceWorld, Track } from './race-track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Racerløbet without a picture: the driving, the string of lights, the things
//  from the boxes, the giant, the job after the finish, and who wins. It
//  knows nothing about models, sounds or cameras: it tells what happens
//  (`tell`), and race.ts shows it. So a thousand races can be driven in a
//  minute, to see whether they're close.
//
//  A kart is somewhere *on the road*: how far it has come (`dist`), how far to
//  the right of the middle it is (`lat`), and how much it points away from the
//  way the road runs (`rel`). It can't get lost where the road crosses itself,
//  and it can't leave the world.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const tmp = new THREE.Vector3();

export class Race {
  readonly track: Track;
  readonly world: RaceWorld;
  readonly karts: Kart[] = [];
  readonly laps: number;
  readonly len: number;
  readonly goal: number;
  time = 0;
  /** When each box is back. */
  readonly gifts: number[][];
  readonly corks: Cork[] = [];
  readonly traps: Trap[] = [];
  readonly bombs: Bomb[] = [];
  readonly puddles: Puddle[] = [];
  readonly balls: Ball[] = [];
  readonly shots: JobShot[] = [];
  readonly links: Record<TeamId, Link> = { kids: { on: false, k: 0, near: 0, rest: 1 }, adults: { on: false, k: 0, near: 0, rest: 1 } };
  readonly giants: Record<TeamId, Giant | null> = { kids: null, adults: null };
  private readonly giantAt: Record<TeamId, number> = { kids: -99, adults: -99 };
  /** The stick's last place: whoever wiggles it shakes the cream off. */
  private readonly wag = new Map<Kart, number>();
  giantCount = 0;
  /** The bottle on the last lap. */
  readonly bottle = { open: false, load: 0 };
  /** 0-based lap of whoever is in front. */
  lapNow = -1;
  /** When the world last changed. */
  private worldAt = -99;
  winner: TeamId | null = null;
  private readonly o: RaceOpts;
  private readonly random: () => number;
  private strikesLeft: number[] = [];
  private striking = 0;
  private id = 1;
  private order: Kart[] = [];

  constructor(track: Track, o: RaceOpts) {
    this.track = track;
    this.o = o;
    this.world = o.world;
    this.laps = o.laps;
    this.len = track.len;
    this.goal = o.laps * track.len;
    this.random = o.random ?? Math.random;
    this.gifts = track.def.gifts.map(() => GIFT_LATS.map(() => 0));
    for (let i = 0; i < o.perTeam * 2; i++) {
      const k = new Kart(i);
      // two rows, and the partners not next to each other: kids left, parents right – then the other way round
      const row = i < 2 ? 0 : 1;
      k.dist = -7.5 - row * 6.5;
      k.lat = (i % 2 ? 1 : -1) * (row ? -2.6 : 2.6);
      this.karts.push(k);
      this.stand(k);
    }
    this.sort();
  }

  // ───────────────────────────── who is where ─────────────────────────────

  mate(k: Kart): Kart | null {
    return this.karts.find((x) => x !== k && x.team === k.team) ?? null;
  }
  foes(k: Kart): Kart[] {
    return this.karts.filter((x) => x.team !== k.team);
  }
  team(t: TeamId): Kart[] {
    return this.karts.filter((k) => k.team === t);
  }
  /** The one that counts: a team is only as far as its last kart. */
  rear(t: TeamId): Kart {
    return this.team(t).reduce((a, b) => (this.reach(b) < this.reach(a) ? b : a));
  }
  /** How far it has come (whoever is in goal has come all the way, the first one a little further). */
  reach(k: Kart): number {
    return k.finished > 0 ? this.goal + 100 - k.finished * 0.01 : k.dist;
  }
  /** The team whose last kart is furthest. */
  get ahead(): TeamId {
    return this.reach(this.rear('kids')) >= this.reach(this.rear('adults')) ? 'kids' : 'adults';
  }
  /** From the first to the last. */
  get standing(): readonly Kart[] {
    return this.order;
  }
  private sort(): void {
    this.order = [...this.karts].sort((a, b) => this.reach(b) - this.reach(a));
    this.order.forEach((k, i) => (k.place = i + 1));
  }

  /** Put it where its numbers say. */
  private stand(k: Kart): void {
    const s = this.track.wrap(k.dist);
    k.floor = this.track.height(s, k.lat);
    if (k.air <= 0) k.y = k.floor;
    this.track.point(s, k.lat, 0, k.pos);
    k.pos.y = k.y;
    k.yaw = this.track.yawAt(s) - k.rel;
  }

  /** It's over: they roll on across the line, all by themselves. */
  coast(dt: number): void {
    for (const k of this.karts) {
      if (k.job || k.fly || this.rides(k)) continue;
      k.dist += k.v * Math.cos(k.rel) * dt;
      k.lat = clamp(k.lat + k.v * Math.sin(k.rel) * dt, -this.track.half, this.track.half);
      k.rel *= Math.exp(-dt * 4);
      k.v *= Math.exp(-dt * 0.5);
      k.spin = Math.max(0, k.spin - dt);
      k.flat = Math.max(0, k.flat - dt);
      if (k.y > k.floor) k.y = Math.max(k.floor, k.y - 9 * dt);
      else k.air = 0;
      this.stand(k);
    }
  }

  /** Time stands still when it's over, so whatever flew or lay about has to go – or a cork hangs in the air beside the winners. */
  sweep(): void {
    for (const all of [this.corks, this.traps, this.bombs, this.shots, this.balls, this.puddles]) all.length = 0;
  }

  /** Stands still at a place on the road (beside the winners). */
  park(k: Kart, dist: number, lat: number, rel: number): void {
    Object.assign(k, { dist, lat, rel, v: 0, side: 0, steer: 0, drift: 0, air: 0, vy: 0, boost: 0, spin: 0, flat: 0, rolled: 0, star: 0, shield: 0, tangled: 0, cream: 0, fly: null, job: null, lap: this.laps });
    this.stand(k);
  }

  // ───────────────────────────── one step ─────────────────────────────

  step(dt: number): void {
    if (this.winner || dt <= 0) return;
    this.time += dt;
    for (const k of this.karts) {
      const p = k.pressed();
      this.clocks(k, dt);
      if (k.job) this.work(k, dt, p);
      else if (k.fly) this.soar(k, dt);
      else if (k.racing && !this.rides(k)) this.drive(k, dt, p);
    }
    for (const t of SIDES) this.giant(t, dt);
    this.crowd();
    for (const t of SIDES) this.link(t, dt);
    this.things(dt);
    this.story(dt);
    this.sort();
  }

  /** Is it part of a giant that somebody else drives? */
  rides(k: Kart): boolean {
    const g = this.giants[k.team];
    return !!g && g.phase === 'ride' && g.rider === k;
  }
  /** Is it the giant? */
  isGiant(k: Kart): boolean {
    const g = this.giants[k.team];
    return !!g && g.phase === 'ride' && g.lead === k;
  }

  private clocks(k: Kart, dt: number): void {
    k.aid = Math.max(0, k.aid - dt * HELP.forget);
    k.tame += dt;
    for (const f of ['boost', 'spin', 'flat', 'rolled', 'safe', 'star', 'shield', 'tangled', 'slip', 'bumpT', 'wallT', 'jellyT'] as const) if (k[f] > 0) k[f] = Math.max(0, k[f] - dt);
    if (k.cream > 0) {
      k.cream = Math.max(0, k.cream - dt * 0.24 - Math.abs(k.stick.x - (this.wag.get(k) ?? 0)) * 0.05);
      this.wag.set(k, k.stick.x);
    }
    if (k.unwrap > 0 && (k.unwrap -= dt) <= 0) {
      k.unwrap = 0;
      this.give(k, k.next ?? this.draw(k));
    }
    if (k.mail > 0 && (k.mail -= dt) <= 0) {
      k.mail = 0;
      if (k.next && !k.item) this.give(k, k.next);
    }
  }

  private give(k: Kart, item: Item): void {
    k.next = null;
    if (!k.racing) return;
    k.item = item;
    k.ammo = item === 'raket' ? 3 : 1;
    this.o.tell({ t: 'item', k, item });
  }

  // ───────────────────────────── driving ─────────────────────────────

  /** How fast it wants to go: a little faster for whoever is behind. */
  private topSpeed(k: Kart): number {
    let v = TOP * fair.of('raceSpeed', k.team);
    const mine = this.rear(k.team);
    const theirs = this.rear(otherSide(k.team));
    // what counts is the last kart against the others' last kart
    const gap = (k === mine ? Math.min(this.goal, theirs.dist) : this.order[0].dist) - k.dist;
    // (and somebody very far behind gets still more: a minute alone at the back is no fun)
    v *= 1 + fair.of('raceCatchUp', k.team) * (clamp(gap / 45, 0, 1) + HELP.far * clamp((gap - 28) / 60, 0, 1));
    // whoever leads has the wind against them
    v *= 1 - 0.08 * clamp((-gap - 4) / 40, 0, 1);
    // whoever never drifts misses a lot of turbos, and may not even know: a little of it comes by itself
    v *= 1 + HELP.tame * smoothstep(k.tame, 8, 20);
    // the partner in front makes a bit of shelter
    const m = this.mate(k);
    if (m && k === mine) v *= 1 + 0.06 * clamp(((m.racing ? m.dist : this.goal) - k.dist - 12) / 45, 0, 1);
    v *= 1 + SPURT.more * k.spurt;
    return v;
  }

  /**
   * On the home stretch the front one of each team sprints away. The race is
   * decided between the last ones anyway, and the first one has a job waiting
   * on the other side of the line – which should last long enough to be fun.
   */
  private sprint(k: Kart): void {
    const front = !!this.mate(k) && k !== this.rear(k.team) && !this.giants[k.team];
    k.spurt = front ? smoothstep(k.dist, this.goal - SPURT.from, this.goal - SPURT.full) : 0;
    if (k.spurt > 0.2 && !k.spurted) {
      k.spurted = true;
      this.o.tell({ t: 'spurt', k });
    }
  }

  push(k: Kart, why: Push, secs: number, power = 1.42): void {
    k.boost = Math.max(k.boost, secs);
    k.kick = Math.max(k.boost > secs ? k.kick : 1, power);
    this.o.tell({ t: 'boost', k, why, secs });
  }

  /** How firmly the helping hand holds: everybody a little, the kids' setting, and whoever keeps hitting the barrier a little more. */
  private help(k: Kart): number {
    return 1 - (1 - HELP.hand) * (1 - fair.of('raceAssist', k.team)) * (1 - k.aid);
  }

  /** Where the helping hand would turn the wheel. */
  private guide(k: Kart, bend: number, turnMax: number): number {
    const ahead = 8 + k.v * 0.4;
    const s = k.dist + ahead * 0.55;
    const next = this.track.bendAt(s);
    const lat = clamp(k.lat, -3.4, 3.4) + clamp(next * 60, -1.6, 1.6);
    const want = Math.atan2(clamp(lat, -4.6, 4.6) - k.lat, ahead);
    return clamp((want - k.rel) * 2.4 + ((bend + next) * 0.5 * k.v) / Math.max(0.4, turnMax), -1, 1);
  }

  private drive(k: Kart, dt: number, p: { a: boolean; b: boolean }): void {
    const T = this.track;
    const g = this.giants[k.team];
    const big = this.isGiant(k);
    const s = T.wrap(k.dist);
    const bend = T.bendAt(s);
    const free = k.free;
    let x = clamp(k.stick.x, -1, 1);
    let y = k.stick.y;
    let { a, b } = p;
    if (big && g) {
      // two at one wheel: they have to agree
      const o = g.rider.stick;
      x = clamp((x + o.x) * (Math.abs(x) > 0.15 && Math.abs(o.x) > 0.15 ? 0.6 : 0.85), -1, 1);
      y = Math.max(y, o.y) > 0.5 && Math.min(y, o.y) > 0.5 ? 1 : 0;
      a = a || (g.rider.a && g.stomp <= 0);
    }

    // ── the wheel ──
    const turnMax = TURN * clamp(k.v / 7, 0, 1) * (1 - 0.3 * clamp((k.v - 15) / 18, 0, 1));
    const help = this.help(k);
    const auto = this.guide(k, bend, turnMax);
    x = lerp(x, auto, help * (1 - 0.65 * Math.abs(x)));
    // nobody drives backwards for long
    if (Math.abs(k.rel) > 1.35) x = -Math.sign(k.rel);
    k.steer += ((free ? x : 0) - k.steer) * (1 - Math.exp(-dt * 12));

    // ── buttons ──
    if (free) {
      if (a) this.use(k);
      if (b && !big) {
        if (k.air <= 0) {
          k.vy = 5.6;
          k.air = 1e-3;
          k.leap = false;
          this.o.tell({ t: 'hop', k });
        } else if (k.leap && !k.trick) {
          k.trick = true;
          this.o.tell({ t: 'trick', k });
        }
      }
    }

    // ── sideways ──
    if (k.drift && (!k.b || !free || k.v < 7 || big)) this.endDrift(k, free && k.v >= 7);
    if (!k.drift && k.b && free && !big && k.air <= 0 && k.v > 9) {
      const on = T.bendAt(s + 7);
      const dir = Math.abs(k.steer) > 0.22 ? Math.sign(k.steer) : Math.abs(on) > 0.016 ? Math.sign(on) : 0;
      if (dir) {
        k.drift = dir;
        k.charge = 0;
        k.tier = 0;
        this.o.tell({ t: 'drift', k });
      }
    }
    let turn = k.steer * turnMax;
    if (k.drift) {
      const into = k.drift * k.steer;
      turn = k.drift * (0.6 + 0.52 * into) * turnMax;
      // helping hands follow the bend
      turn = lerp(turn, clamp(auto * turnMax, -turnMax * 1.1, turnMax * 1.1), HELP.drift + help * 0.5);
      if (k.air <= 0) k.charge += dt * (0.85 + 0.3 * Math.max(0, into) + (Math.abs(bend) > 0.02 ? 0.25 : 0));
      const tier = k.charge > DRIFT_AT[2] ? 3 : k.charge > DRIFT_AT[1] ? 2 : k.charge > DRIFT_AT[0] ? 1 : 0;
      if (tier > k.tier) this.o.tell({ t: 'tier', k, n: tier });
      k.tier = tier;
    }
    if (k.air > 0) turn *= k.leap ? 0.45 : 0.8;
    if (!free) turn = 0;

    // ── how fast ──
    k.waiting = free && y > 0.55 && k.boost <= 0;
    k.offRoad = Math.abs(k.lat) > T.half + 0.3 && k.air <= 0;
    this.sprint(k);
    let top = this.topSpeed(k);
    if (k.boost > 0) top *= k.kick;
    if (k.star > 0) top *= 1.18;
    // (it's fast as long as there's somebody to hunt)
    if (big) top *= lerp(1.05, 1.17, this.hunting(k));
    if (k.offRoad && k.boost <= 0 && k.star <= 0 && !big) top *= lerp(0.66, HELP.verge, k.aid / HELP.most);
    if (k.waiting) top *= 0.5;
    if (k.spin > 0) top *= 0.28;
    if (k.flat > 0) top *= 0.2;
    if (k.rolled > 0) top *= 0.62;
    if (k.tangled > 0 && k.spin <= 0) top *= 0.93;
    if (k.v < top) k.v = Math.min(top, k.v + dt * (k.boost > 0 ? 46 : 19) * (1.12 - 0.72 * (k.v / top)));
    else k.v += (top - k.v) * (1 - Math.exp(-dt * (free ? 2.4 : 3.2)));

    // ── the way it slides ──
    let slide = -bend * k.v * k.v * 0.05;
    let grip = 7;
    if (k.drift) {
      slide = -k.drift * 2.5;
      grip = 4;
    }
    if (k.slip > 0) {
      slide *= 2.6;
      grip = 1.6;
    }
    if (k.air > 0) grip = 1;
    k.side += (slide - k.side) * (1 - Math.exp(-dt * grip));

    // ── there it goes ──
    const [c, q] = [Math.cos(k.rel), Math.sin(k.rel)];
    const along = k.v * c - k.side * q;
    const across = k.v * q + k.side * c;
    const ds = (along * dt) / Math.max(0.35, 1 - k.lat * bend);
    k.dist += ds;
    k.lat += across * dt;
    k.rel += turn * dt - bend * ds;
    k.rel = Math.atan2(Math.sin(k.rel), Math.cos(k.rel));
    this.walls(k, across, big);
    this.fall(k, dt);
    this.touch(k);
    this.laps_(k);

    // ── somebody who doesn't get anywhere ──
    k.still = free && !k.waiting && k.v < 4 ? k.still + dt : 0;
    if (k.still > 2.2) {
      k.still = 0;
      k.rel = 0;
      k.lat *= 0.5;
      this.push(k, 'slik', 0.8);
      this.o.tell({ t: 'unstick', k });
    }
    this.stand(k);
  }

  private endDrift(k: Kart, paid: boolean): void {
    if (paid && k.tier > 0) {
      this.push(k, 'drift', DRIFT_BOOST[k.tier - 1], 1.36 + k.tier * 0.04);
      k.tame = 0;
    }
    k.drift = 0;
    k.charge = 0;
    k.tier = 0;
  }

  private walls(k: Kart, across: number, big: boolean): void {
    const lim = this.track.wall - (big ? 1.7 : 1.15);
    if (Math.abs(k.lat) <= lim) return;
    const side = Math.sign(k.lat);
    const out = across * side;
    k.lat = side * lim;
    if (out <= 0.4) return;
    if (out > 2.4 && k.wallT <= 0) {
      k.wallT = 0.4;
      k.aid = Math.min(HELP.most, k.aid + HELP.bump);
      this.o.tell({ t: 'wall', k, v: out, side });
    }
    k.v *= 1 - clamp((out / Math.max(6, k.v)) * 0.6, 0, 0.3);
    // it glances off and points along the wall again
    k.rel = lerp(k.rel, -side * 0.1, 0.55);
    k.side = -side * Math.min(4.5, 1 + out * 0.4);
    if (k.drift && out > 6) this.endDrift(k, false);
  }

  private fall(k: Kart, dt: number): void {
    const g = this.track.height(this.track.wrap(k.dist), k.lat);
    k.floor = g;
    if (k.air > 0) {
      k.air += dt;
      k.vy -= GRAVITY * dt;
      k.y += k.vy * dt;
      if (k.y > g) return;
      const v = -k.vy;
      k.y = g;
      k.vy = 0;
      k.air = 0;
      this.o.tell({ t: 'land', k, v });
      if (this.isGiant(k) && this.giants[k.team]!.stomp > 0) {
        // the whole road jumps
        this.o.tell({ t: 'stomp', team: k.team, k });
        this.blast(k.dist, k.lat, 8.5, 'tramp', k);
      }
      if (k.leap && k.free) this.push(k, k.trick ? 'ramp' : 'fald', k.trick ? 0.95 : 0.4, k.trick ? 1.45 : 1.3);
      k.leap = k.trick = false;
      return;
    }
    const rise = (g - k.y) / dt;
    if (rise < k.vy - GRAVITY * dt - 2 && k.v > 7) {
      // the road falls away under it
      k.air = 1e-3;
      if (k.vy > 3) {
        k.vy = Math.min(9, k.vy * 1.12 + 0.6);
        k.leap = true;
        k.trick = false;
        this.o.tell({ t: 'jump', k });
      }
      k.y += k.vy * dt;
      return;
    }
    k.y = g;
    k.vy = clamp(lerp(k.vy, rise, 0.5), -9, 9);
  }

  /** Pads, boxes, puddles, the bottle. */
  private touch(k: Kart): void {
    const T = this.track;
    const s = T.wrap(k.dist);
    const low = k.y - k.floor < 1.6;
    if (low) {
      for (const [at, lat] of T.def.pads) if (Math.abs(T.gap(s, T.at(at))) < 2.6 && Math.abs(k.lat - lat) < PAD_HALF && k.boost < 0.6) this.push(k, 'pad', 0.85, 1.38);
      T.def.gifts.forEach((at, row) => {
        if (Math.abs(T.gap(s, T.at(at))) > 1.9) return;
        GIFT_LATS.forEach((lat, i) => {
          if (this.gifts[row][i] > this.time || Math.abs(k.lat - lat) > 1.55) return;
          this.gifts[row][i] = this.time + 2.6;
          this.o.tell({ t: 'gift', k, row, i });
          this.unpack(k);
        });
      });
    }
    if (k.air <= 0 && k.jellyT <= 0)
      for (const d of this.puddles) {
        const [ds, dl] = [k.dist - d.dist, k.lat - d.lat];
        if (Math.abs(T.gap(k.dist, d.dist)) > d.r || Math.abs(dl) > d.r || Math.hypot(T.gap(ds, 0), dl) > d.r || this.isGiant(k)) continue;
        if (d.what === 'gele') {
          k.jellyT = 0.75;
          k.vy = 9;
          k.air = 1e-3;
          k.leap = true;
          k.trick = false;
          k.side += (dl > 0 ? 1 : -1) * 1.4;
          this.o.tell({ t: 'jelly', k });
        } else {
          k.jellyT = 1.2;
          k.slip = 1.1;
          this.o.tell({ t: 'wet', k });
        }
      }
    const c = T.def.cannon;
    if (!this.bottle.open || k.fly) return;
    const d = T.gap(s, T.at(c.at));
    // (the giant is too big for it, and is led round it in good time)
    const giant = this.isGiant(k);
    // (between it and the barrier there's no way through: whoever tries gets the ride)
    if (d > -1.2 && d < 1.4 && k.lat > c.lat - BOTTLE_HALF && k.y - k.floor < 2.6 && !giant) this.shootOff(k);
    else if (d > (giant ? -12 : 0) && d < 15) {
      // beside it: along the glass
      const by = T.pastGlass(s, k.lat, giant ? 1.9 : 1.05, giant ? 12 : 0) - k.lat;
      if (by > -0.01) return;
      k.lat += Math.max(by, -0.4);
      k.side = Math.min(k.side, -2.5);
      if (k.wallT > 0 || d < 0) return;
      k.wallT = 0.4;
      this.o.tell({ t: 'wall', k, v: 3, side: 1 });
    }
  }

  private laps_(k: Kart): void {
    const lap = Math.floor(k.dist / this.len);
    if (lap <= k.lap) return;
    k.lap = lap;
    if (lap >= this.laps) this.finish(k);
    else if (lap > 0) this.o.tell({ t: 'lap', k, lap });
  }

  // ───────────────────────────── each other ─────────────────────────────

  /** Karts that touch. */
  private crowd(): void {
    const ks = this.karts;
    for (let i = 0; i < ks.length; i++)
      for (let j = i + 1; j < ks.length; j++) {
        const [a, b] = [ks[i], ks[j]];
        if (!a.racing || !b.racing || a.fly || b.fly || this.rides(a) || this.rides(b)) continue;
        const dl = a.lat - b.lat;
        const ds = this.track.gap(a.dist, b.dist) * (1 - 0.5 * (a.lat + b.lat) * this.track.bendAt(a.dist));
        if (Math.abs(ds) > 5 || Math.abs(dl) > 4.5 || Math.abs(a.y - b.y) > 1.8) continue;
        const [ga, gb] = [this.isGiant(a), this.isGiant(b)];
        const [L, W] = ga || gb ? [4.4, 3.4] : [3.2, 2.35];
        const q = Math.hypot(ds / L, dl / W);
        if (q >= 1) continue;
        if (a.team !== b.team) {
          if (ga !== gb) {
            this.blow(ga ? b : a, 'flad', ga ? a : b);
            continue;
          }
          if (a.star > 0 !== b.star > 0) {
            this.blow(a.star > 0 ? b : a, 'stjerne', a.star > 0 ? a : b);
            continue;
          }
        }
        const soft = a.team === b.team ? 0.45 : 1;
        const deep = 1 - q;
        const sl = dl === 0 ? (i % 2 ? 1 : -1) : Math.sign(dl);
        // mostly sideways: nobody should be stopped by the one in front
        a.lat += sl * deep * W * 0.5;
        b.lat -= sl * deep * W * 0.5;
        const front = ds > 0 ? a : b;
        const back = ds > 0 ? b : a;
        const v = Math.abs(a.v * Math.sin(a.rel) + a.side - b.v * Math.sin(b.rel) - b.side) + Math.max(0, back.v - front.v) * 0.7;
        if (Math.abs(ds) > 1.7) {
          front.dist += deep * L * 0.25;
          back.dist -= deep * L * 0.25;
          const dv = clamp(back.v - front.v, 0, 8);
          front.v += dv * 0.55;
          back.v -= dv * 0.35;
        }
        a.side += sl * (1 + v * 0.35) * soft;
        b.side -= sl * (1 + v * 0.35) * soft;
        const lim = this.track.wall - 1.15;
        a.lat = clamp(a.lat, -lim, lim);
        b.lat = clamp(b.lat, -lim, lim);
        if (a.bumpT <= 0 && b.bumpT <= 0 && v > 1.2) {
          a.bumpT = b.bumpT = 0.35;
          this.o.tell({ t: 'bump', a, b, v });
        }
      }
  }

  /** Something hits somebody. Returns false when it bounced off. */
  blow(k: Kart, how: Blow, by: Kart | null): boolean {
    if (k.untouchable || this.isGiant(k) || this.rides(k) || this.winner) return false;
    if (k.shield > 0 && how !== 'flad') {
      k.shield = 0;
      k.safe = 0.9;
      this.o.tell({ t: 'block', k });
      return false;
    }
    k.shield = 0;
    k.hits++;
    this.endDrift(k, false);
    k.boost = 0;
    let out = 1;
    if (how === 'flad' || how === 'arm') {
      k.flat = out = 1.1;
      k.spin = 0;
    } else if (how === 'sne') {
      k.rolled = out = 1.2;
    } else if (how === 'skud') {
      k.spin = out = 0.55;
      k.v *= 0.72;
    } else {
      k.spin = out = 1;
      if (how === 'bombe' || how === 'viggo' || how === 'tramp') {
        k.vy = how === 'tramp' ? 5.5 : 8.5;
        k.air = Math.max(k.air, 1e-3);
      }
      if (how === 'kaede') k.tangled = 3.2;
    }
    k.leap = k.trick = false;
    k.safe = out + (how === 'skud' ? 2.4 : 2.2);
    this.o.tell({ t: 'hit', k, how, by });
    return true;
  }

  // ───────────────────────────── the string of lights ─────────────────────────────

  private linkable(k: Kart | undefined): k is Kart {
    return !!k && k.racing && k.free && k.dist > -4;
  }

  private link(team: TeamId, dt: number): void {
    const L = this.links[team];
    L.rest = Math.max(0, L.rest - dt);
    const [a, b] = this.team(team);
    if (!this.linkable(a) || !this.linkable(b) || this.giants[team]) {
      if (L.on) this.unlink(team, null);
      L.near = 0;
      return;
    }
    const ds = a.dist - b.dist;
    const d = Math.hypot(ds, a.lat - b.lat);
    if (!L.on) {
      L.near = d < LINK.near && L.rest <= 0 ? L.near + dt : 0;
      if (L.near > 0.25) {
        L.on = true;
        L.k = 0;
        this.o.tell({ t: 'link', team });
      }
      return;
    }
    if (d > LINK.far) return this.unlink(team, null);
    const [front, back] = ds > 0 ? [a, b] : [b, a];
    // it's elastic: it holds the front one back a little, and pulls the other one along
    if (d > 6) {
      const pull = (d - 6) * dt;
      back.v += pull * 1.5;
      front.v -= pull * 0.8;
    }
    // somebody drives into it
    for (const f of this.foes(a)) {
      if (!f.racing || f.fly || this.rides(f) || d < 3) continue;
      const [ex, ey] = [front.dist - back.dist, front.lat - back.lat];
      const t = ((f.dist - back.dist) * ex + (f.lat - back.lat) * ey) / Math.max(1e-3, ex * ex + ey * ey);
      if (t < 0.12 || t > 0.88) continue;
      const off = Math.hypot(back.dist + ex * t - f.dist, back.lat + ey * t - f.lat);
      if (off > 1.05 || f.y - f.floor > 1.5) continue;
      const fell = this.blow(f, 'kaede', back);
      if (!fell && f.safe > 0 && !this.isGiant(f)) continue;
      this.unlink(team, f);
      if (fell) for (const k of [a, b]) this.push(k, 'kaede', 0.75, 1.35);
      return;
    }
    L.k += dt / LINK.secs;
    if (L.k < 1) return;
    L.on = false;
    L.k = L.near = 0;
    L.rest = LINK.rest;
    this.push(back, 'kaede', 1.6, 1.62);
    back.safe = Math.max(back.safe, 0.6);
    this.push(front, 'kaede', 0.95, 1.36);
    this.o.tell({ t: 'sling', team, rear: back, front });
  }

  private unlink(team: TeamId, who: Kart | null): void {
    const L = this.links[team];
    L.on = false;
    L.k = L.near = 0;
    L.rest = who ? 3 : 1.4;
    this.o.tell({ t: 'snap', team, who });
  }

  // ───────────────────────────── boxes ─────────────────────────────

  /** 0 = has everything going for it, 1 = needs all the help there is. */
  need(k: Kart): number {
    const behind = clamp((this.order[0].dist - k.dist) / 75, 0, 1);
    // the last kart of the team that's behind needs it most
    const counts = k === this.rear(k.team) ? clamp((this.rear(otherSide(k.team)).dist - k.dist) / 50, -0.3, 1) : 0;
    return clamp(((k.place - 1) / 3) * 0.45 + behind * 0.4 + counts * 0.35 + (fair.of('raceCatchUp', k.team) - 0.06) * 0.8, 0, 1);
  }

  private draw(k: Kart): Item {
    const n = this.need(k);
    let sum = 0;
    const w = ITEMS.map((i) => {
      let v = lerp(CHANCE[i][0], CHANCE[i][1], n);
      // nobody in front to hunt
      if (i === 'prop' && !this.prey(k)) v = 0;
      if (i === 'bombe' && k.place === 1) v = 0;
      return (sum += v);
    });
    const r = this.random() * sum;
    return ITEMS[w.findIndex((v) => r < v)] ?? 'raket';
  }

  private unpack(k: Kart): void {
    if (!k.item && k.unwrap <= 0 && k.mail <= 0) {
      k.unwrap = 0.75;
      return;
    }
    // the hands are full: the next one goes to the partner
    const m = this.mate(k);
    if (m && m.racing && !m.item && m.unwrap <= 0 && m.mail <= 0) {
      m.next = this.draw(m);
      m.mail = 1.15;
      this.o.tell({ t: 'pass', from: k, to: m, item: m.next });
      return;
    }
    this.push(k, 'slik', 0.4, 1.28);
    this.o.tell({ t: 'sweet', k });
  }

  /** The next opponent in front. */
  prey(k: Kart, from = k.dist): Kart | null {
    let best: Kart | null = null;
    for (const f of this.foes(k)) if (f.racing && f.dist > from + 1 && f.dist < from + 170 && (!best || f.dist < best.dist)) best = f;
    return best;
  }

  /** A: whatever it has. */
  use(k: Kart): void {
    const g = this.giants[k.team];
    if (g?.phase === 'ride') {
      if (g.stomp > 0 || g.lead.air > 0) return;
      g.stomp = 1.1;
      g.lead.vy = 7.5;
      g.lead.air = 1e-3;
      this.o.tell({ t: 'hop', k: g.lead });
      return;
    }
    const { item } = k;
    if (!item || k.unwrap > 0) return;
    k.ammo--;
    if (k.ammo <= 0) k.item = null;
    const T = this.track;
    let at: Cork | Trap | Bomb | undefined;
    if (item === 'raket') this.push(k, 'raket', 0.95, 1.55);
    else if (item === 'stjerne') k.star = 6;
    else if (item === 'skjold') for (const m of this.team(k.team)) m.shield = m.racing ? 11 : 0;
    else if (item === 'prop') {
      at = { id: this.id++, dist: k.dist + 2.6, lat: k.lat, v: Math.max(38, k.v + 14), by: k, target: this.prey(k), life: 7 };
      this.corks.push(at);
    } else if (item === 'bonbon') {
      at = { id: this.id++, dist: k.dist - 3.2, lat: k.lat, by: k, t: 0 };
      this.traps.push(at);
      if (this.traps.length > 9) this.o.tell({ t: 'gone', what: 'trap', id: this.traps.shift()!.id, hit: false });
    } else if (item === 'bombe') {
      const f = this.prey(k) ?? k;
      const lead = f === k ? 34 : f.v * BOMB_FALL;
      const dist = f.dist + lead;
      at = { id: this.id++, from: k.pos.clone().setY(k.pos.y + 1.8), dist, lat: clamp(f.lat + (this.random() - 0.5) * 2.4, -T.half, T.half), t: 0, by: k };
      this.bombs.push(at);
    }
    this.o.tell({ t: 'use', k, item, at });
    if (item !== 'floede') return;
    for (const f of this.foes(k)) {
      if (!f.racing || f.star > 0) continue;
      if (f.shield > 0) {
        f.shield = 0;
        this.o.tell({ t: 'block', k: f });
        continue;
      }
      f.cream = 1;
      this.o.tell({ t: 'cream', from: k, to: f });
    }
  }

  /** Everything that flies, lies and rolls. */
  private things(dt: number): void {
    const T = this.track;
    for (let i = this.corks.length - 1; i >= 0; i--) {
      const c = this.corks[i];
      c.life -= dt;
      const t = c.target;
      if (!t || !t.racing || t.star > 0 || t.fly || t.dist < c.dist - 3) c.target = this.prey(c.by, c.dist);
      c.dist += c.v * dt;
      const aim = c.target ? c.target.lat : 0;
      c.lat += clamp(aim - c.lat, -11 * dt, 11 * dt);
      let gone = c.life <= 0;
      let hit = false;
      const trap = this.traps.findIndex((q) => Math.abs(q.dist - c.dist) < 1.4 && Math.abs(q.lat - c.lat) < 1.3);
      if (trap >= 0) {
        this.o.tell({ t: 'gone', what: 'trap', id: this.traps[trap].id, hit: true });
        this.traps.splice(trap, 1);
        gone = hit = true;
      }
      if (!gone)
        for (const f of this.foes(c.by)) {
          if (!f.racing || Math.abs(f.dist - c.dist) > 1.9 || Math.abs(f.lat - c.lat) > 1.6) continue;
          if (f.air > 0 && f.y - f.floor > 0.25 && !f.untouchable) {
            // over it!
            this.o.tell({ t: 'dodge', k: f });
            c.life = Math.min(c.life, 0.35);
            c.target = null;
            c.v += 6;
            continue;
          }
          this.blow(f, 'prop', c.by);
          gone = hit = true;
          break;
        }
      if (!gone) continue;
      this.corks.splice(i, 1);
      this.o.tell({ t: 'gone', what: 'cork', id: c.id, hit });
    }
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const q = this.traps[i];
      q.t += dt;
      for (const f of this.foes(q.by)) {
        if (!f.racing || f.fly || this.rides(f) || f.y - f.floor > 1 || Math.abs(T.gap(f.dist, q.dist)) > 1.7 || Math.abs(f.lat - q.lat) > 1.55) continue;
        this.blow(f, 'bonbon', q.by);
        this.traps.splice(i, 1);
        this.o.tell({ t: 'gone', what: 'trap', id: q.id, hit: true });
        break;
      }
    }
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.t += dt;
      if (b.t < BOMB_FALL) continue;
      this.bombs.splice(i, 1);
      this.o.tell({ t: 'bang', bomb: b });
      this.blast(b.dist, b.lat, 4.3, 'bombe', b.by);
    }
    for (let i = this.puddles.length - 1; i >= 0; i--) if ((this.puddles[i].life -= dt) <= 0) this.puddles.splice(i, 1);
    this.roll(dt);
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const q = this.shots[i];
      q.t += dt;
      if (q.t < JOB.fall) continue;
      this.shots.splice(i, 1);
      this.o.tell({ t: 'splash', shot: q, hit: this.blast(q.dist, q.lat, JOB.reach, 'skud', q.by) });
    }
    if (this.bottle.load > 0) this.bottle.load -= dt;
  }

  /** Everybody (else) within `r` metres. */
  private blast(dist: number, lat: number, r: number, how: Blow, by: Kart | null): boolean {
    let hit = false;
    for (const f of this.karts) {
      if (!f.racing || f.fly || (by && f.team === by.team)) continue;
      if (Math.hypot(this.track.gap(f.dist, dist), f.lat - lat) < r + 0.8 && f.y - f.floor < 3.4) hit = this.blow(f, how, by) || hit;
    }
    return hit;
  }

  // ───────────────────────────── the giant ─────────────────────────────

  private giant(team: TeamId, dt: number): void {
    const g = this.giants[team];
    if (!g) return;
    g.t += dt;
    g.stomp = Math.max(0, g.stomp - dt);
    const { lead, rider } = g;
    if (g.phase === 'call') {
      if (!rider.fly) {
        g.phase = 'ride';
        g.t = 0;
        lead.spin = lead.flat = 0;
        this.o.tell({ t: 'giant', team, phase: 'ride' });
      }
      return;
    }
    rider.dist = lead.dist - 0.02;
    rider.lat = lead.lat;
    rider.rel = lead.rel;
    rider.v = lead.v;
    rider.y = lead.y;
    rider.floor = lead.floor;
    rider.air = lead.air;
    rider.pos.copy(lead.pos);
    rider.yaw = lead.yaw;
    rider.lap = lead.lap;
    // nothing on the road survives it
    for (let i = this.traps.length - 1; i >= 0; i--) {
      const q = this.traps[i];
      if (Math.abs(q.dist - lead.dist) > 3 || Math.abs(q.lat - lead.lat) > 2.6) continue;
      this.traps.splice(i, 1);
      this.o.tell({ t: 'gone', what: 'trap', id: q.id, hit: true });
    }
    if (g.t > GIANT_SECS || lead.dist > this.goal - 26) this.popGiant(team);
  }

  /** Has the giant still got somebody to hunt? 1 = yes, 0 = everybody is well behind it. */
  private hunting(k: Kart): number {
    const first = Math.max(...this.foes(k).map((f) => (f.racing ? f.dist : 0)));
    return clamp((first - k.dist + 6) / 12, 0, 1);
  }

  private popGiant(team: TeamId): void {
    const g = this.giants[team];
    if (!g) return;
    this.giants[team] = null;
    this.giantAt[team] = this.time;
    const s = Math.sign(g.lead.lat) || 1;
    [g.lead, g.rider].forEach((k, i) => {
      k.lat = clamp(k.lat + (i ? -s : s) * 1.7, -this.track.half, this.track.half);
      k.safe = 1.6;
      k.vy = 6.5;
      k.air = 1e-3;
      k.leap = false;
      k.side = (i ? -s : s) * 3;
      this.push(k, 'pop', lerp(1, 1.5, this.hunting(k)), 1.45);
    });
    this.o.tell({ t: 'giant', team, phase: 'pop' });
  }

  /** The rear one takes off, and lands on top of the front one. */
  callGiant(team: TeamId): boolean {
    const [a, b] = this.team(team);
    if (!a || !b || this.giants[team] || !a.racing || !b.racing || !a.free || !b.free) return false;
    const [lead, rider] = a.dist > b.dist ? [a, b] : [b, a];
    if (lead.dist - rider.dist > 105 || lead.dist > this.goal - 110) return false;
    this.giants[team] = { phase: 'call', t: 0, lead, rider, stomp: 0 };
    this.giantCount++;
    this.giantAt[team] = this.time;
    this.endDrift(rider, false);
    this.endDrift(lead, false);
    rider.fly = { why: 'melt', t: 0, secs: 1.15, hold: 0, from: rider.pos.clone(), to: lead.pos.clone(), high: 9, via: null, d0: rider.dist, d1: lead.dist, lat1: lead.lat };
    this.o.tell({ t: 'giant', team, phase: 'call' });
    return true;
  }

  // ───────────────────────────── through the air ─────────────────────────────

  private shootOff(k: Kart): void {
    const T = this.track;
    const c = T.def.cannon;
    const s = T.at(c.at);
    const base = k.dist - T.gap(k.dist, s);
    const d1 = base + T.wrap(T.at(c.to) - s);
    this.endDrift(k, false);
    // somebody in there already? Then it goes off twice, and they come down side by side
    const hold = this.bottle.load > 0 ? this.bottle.load + 0.4 : 0.6;
    this.bottle.load = hold + 0.1;
    const other = this.karts.find((x) => x.fly?.why === 'kanon');
    const { mouth, aim } = T.cannon();
    const lat1 = other ? -Math.sign(other.fly!.lat1) * (1.4 + this.random()) : (this.random() - 0.5) * 5;
    const goal = T.at(c.to);
    const to = T.point(goal, lat1, 0);
    const far = mouth.distanceTo(to);
    const yaw = T.yawAt(goal);
    // out the way the bottle points, and down along the road
    const out = mouth.clone().addScaledVector(aim, far * 0.38).setY(mouth.y + far * 0.38 * aim.y + c.high * 0.55);
    const down = to.clone().add(tmp.set(-Math.sin(yaw) * far * 0.33, c.high * 0.95, -Math.cos(yaw) * far * 0.33));
    k.fly = { why: 'kanon', t: 0, secs: c.secs, hold, from: mouth, to, high: 0, via: [out, down], d0: base + 9.5, d1, lat1 };
    k.dist = base + 4;
    k.lat = c.lat;
    k.v = 0;
    this.o.tell({ t: 'loaded', k });
  }

  /** Along an arc from one place to another. */
  private soar(k: Kart, dt: number): void {
    const f = k.fly!;
    if (f.hold > 0) {
      f.hold -= dt;
      this.stand(k);
      if (f.hold <= 0) this.push(k, 'kanon', 0.5);
      return;
    }
    f.t += dt;
    const u = clamp(f.t / f.secs, 0, 1);
    const e = f.why === 'kanon' ? 1 - (1 - u) ** 1.35 : smoothstep(u, 0, 1);
    if (f.why === 'melt') {
      const lead = this.giants[k.team]?.lead;
      if (lead) {
        f.to.copy(lead.pos);
        f.d1 = lead.dist;
        f.lat1 = lead.lat;
      }
    }
    tmp.copy(k.pos);
    if (f.via) {
      const q = 1 - e;
      k.pos.set(0, 0, 0).addScaledVector(f.from, q * q * q).addScaledVector(f.via[0], 3 * q * q * e).addScaledVector(f.via[1], 3 * q * e * e).addScaledVector(f.to, e * e * e);
    } else k.pos.lerpVectors(f.from, f.to, e);
    k.pos.y += Math.sin(Math.PI * u) * f.high;
    k.dist = lerp(f.d0, f.d1, e);
    k.lat = lerp(k.lat, f.lat1, e);
    k.y = k.pos.y;
    k.floor = this.track.height(this.track.wrap(k.dist), k.lat);
    const [dx, dz] = [k.pos.x - tmp.x, k.pos.z - tmp.z];
    if (Math.hypot(dx, dz) > 1e-3) k.yaw = Math.atan2(dx, dz);
    k.vy = (k.pos.y - tmp.y) / dt;
    if (u < 1) return;
    k.fly = null;
    k.dist = f.d1;
    k.lat = f.lat1;
    k.rel = 0;
    k.side = 0;
    k.air = 0;
    k.vy = 0;
    k.v = TOP * 1.2;
    k.safe = Math.max(k.safe, 1);
    this.laps_(k);
    this.stand(k);
    this.o.tell({ t: 'land', k, v: 12 });
    if (f.why === 'kanon') this.push(k, 'fald', 0.9);
  }

  // ───────────────────────────── the world joins in ─────────────────────────────

  private story(dt: number): void {
    const first = this.order[0];
    const lead = Math.max(...this.karts.map((k) => (k.finished ? this.laps : k.lap)));
    if (lead > this.lapNow && lead < this.laps) {
      this.lapNow = lead;
      this.worldAt = this.time;
      this.o.tell({ t: 'world', lap: lead });
      const last = lead === this.laps - 1;
      if (last && this.laps > 1) this.bottle.open = true;
      const { strikes } = this.track.def;
      // the laps in the middle are theirs; on the last one they may come back for one more
      this.strikesLeft = lead < 1 ? [] : last ? [strikes[strikes.length - 1]] : [...strikes];
      if (this.laps === 1) {
        this.strikesLeft = [...strikes];
        this.bottle.open = true;
      }
    }
    // ── whoever lives here ──
    if (this.striking > 0) this.striking -= dt;
    else if (this.strikesLeft.length) {
      const f = this.karts.filter((k) => k.racing && !k.fly).sort((a, b) => b.dist - a.dist)[0];
      if (f) {
        const at = this.track.at(this.strikesLeft[0]);
        const d = this.track.gap(at, this.track.wrap(f.dist));
        // the snowball lands behind it, everything else a little in front of it
        const need = f.v * this.o.strikeSecs + (this.world === 'skov' ? -19 : 5);
        if (d > -4 && d < need + 2) {
          this.strikesLeft.shift();
          this.striking = 1.2;
          // where it will be – but it can still get around it
          this.o.tell({ t: 'strike', dist: f.dist + d, lat: clamp(f.lat * 0.75, -4.2, 4.2), secs: this.o.strikeSecs });
        } else if (d <= -4 && d > -30) this.strikesLeft.shift();
      }
    }
    // ── the giant: for the team whose last kart is behind ──
    const p = first.dist / this.goal;
    if (this.karts.length > 2 && !this.giants.kids && !this.giants.adults && !this.winner) {
      const team = otherSide(this.ahead);
      const gap = this.reach(this.rear(this.ahead)) - this.reach(this.rear(team));
      const rested = this.time - this.giantAt[team] > 16;
      // one surprise at a time: not while the new lap is being announced, nor right before
      const calm = this.time - this.worldAt > 5.5 && (first.lap === this.laps - 1 || this.track.len - this.track.wrap(first.dist) > 80);
      const once = this.giantCount === 0 && ((p > 0.34 && gap > 9) || p > 0.52);
      // the second one is for a team that's behind with both of them: it's meant to bring them back, not to carry them home
      const front = Math.max(...this.team(team).map((k) => k.dist));
      const twice = this.giantCount === 1 && p > 0.62 && p < 0.87 && gap > 11 && rested && front < this.rear(this.ahead).dist + 4;
      // it's too big for the bottle: whoever is about to reach that would only miss the short cut
      const bottle = (this.laps - 1) * this.track.len + this.track.at(this.track.def.cannon.at) - front;
      if (calm && (once || twice) && (bottle < -8 || bottle > 240)) this.callGiant(team);
    }
  }

  /** Whoever lives here has hit the road (`dist`, `lat`, within `r` metres). */
  struck(dist: number, lat: number, r: number): void {
    if (this.world === 'skov') {
      const f = this.karts.filter((k) => k.racing && !k.fly && k.dist > dist - 4).sort((a, b) => a.dist - b.dist)[0];
      const ball: Ball = { id: this.id++, dist, lat, v: clamp((f?.v ?? TOP) + 3.2, TOP, TOP * 1.35), r: 2.1, life: 7.5 };
      this.balls.push(ball);
      this.o.tell({ t: 'ball', ball });
      return;
    }
    for (const k of this.karts) {
      if (!k.racing || k.fly) continue;
      if (Math.hypot(this.track.gap(k.dist, dist), k.lat - lat) < r) this.blow(k, this.world === 'slik' ? 'viggo' : 'arm', null);
    }
    if (this.world === 'slik')
      for (const [ds, dl, rr] of [[0, 0, 2.9], [7.5, -lat * 0.4 - 3.4, 2.1], [9.5, -lat * 0.4 + 3.6, 2.3]] as const) this.puddles.push({ id: this.id++, dist: this.track.wrap(dist + ds), lat: clamp(lat + dl, -5.6, 5.6), r: rr, life: 34, what: 'gele' });
    else this.puddles.push({ id: this.id++, dist: this.track.wrap(dist), lat, r: 3.4, life: 16, what: 'vand' });
  }

  /** The snowball rolls after whoever is in front. */
  private roll(dt: number): void {
    for (let i = this.balls.length - 1; i >= 0; i--) {
      const b = this.balls[i];
      b.life -= dt;
      const f = this.karts.filter((k) => k.racing && !k.fly && k.dist > b.dist - 1).sort((p, q) => p.dist - q.dist)[0];
      const bend = this.track.bendAt(b.dist);
      b.r = Math.min(3.2, b.r + dt * 0.3);
      b.dist += (b.v * dt) / Math.max(0.5, 1 - b.lat * bend);
      const aim = f && f.dist < b.dist + 60 ? f.lat : 0;
      b.lat += clamp(aim - b.lat, -1.9 * dt, 1.9 * dt);
      let burst = b.life <= 0;
      for (const k of this.karts) {
        if (!k.racing || k.fly || this.rides(k) || k.y - k.floor > b.r * 1.6) continue;
        if (Math.abs(k.dist - b.dist) > b.r + 0.9 || Math.abs(k.lat - b.lat) > b.r + 0.5) continue;
        if (this.isGiant(k)) burst = true;
        else this.blow(k, 'sne', null);
      }
      if (!burst) continue;
      this.balls.splice(i, 1);
      this.o.tell({ t: 'burst', ball: b });
    }
  }

  // ───────────────────────────── in goal ─────────────────────────────

  private finish(k: Kart): void {
    if (k.finished) return;
    k.finished = this.time;
    this.endDrift(k, false);
    k.item = null;
    k.boost = k.star = k.shield = k.cream = k.spin = k.flat = 0;
    const place = this.karts.filter((x) => x.finished).length;
    k.place = place;
    this.o.tell({ t: 'finish', k, place });
    const m = this.mate(k);
    if (!m || m.finished) {
      const other = this.rear(otherSide(k.team));
      this.end(k.team, this.goal - other.dist, false);
      return;
    }
    k.job = { target: null, ahead: 8, lat: 0, load: 0.8, turbo: 1.5, pos: k.pos.clone(), yaw: k.yaw };
    this.o.tell({ t: 'job', k });
  }

  /** The clock has run out: whose last kart is furthest? */
  timeUp(): void {
    if (this.winner) return;
    const t = this.ahead;
    this.end(t, Math.abs(this.reach(this.rear('kids')) - this.reach(this.rear('adults'))), true);
  }

  private end(team: TeamId, gap: number, late: boolean): void {
    this.winner = team;
    this.o.tell({ t: 'win', team, gap, late });
  }

  /** Whoever is in goal hangs in the air over the opponents' last kart. */
  private work(k: Kart, dt: number, p: { a: boolean; b: boolean }): void {
    const j = k.job!;
    const T = this.track;
    const foes = this.foes(k).filter((f) => f.racing);
    const t = foes.sort((a, b) => a.dist - b.dist)[0] ?? null;
    j.target = t;
    j.load = Math.max(0, j.load - dt);
    j.turbo = Math.max(0, j.turbo - dt);
    const help = this.help(k);
    const x = clamp(k.stick.x, -1, 1);
    const y = clamp(k.stick.y, -1, 1);
    j.lat = clamp(j.lat + x * 13 * dt, -T.half - 1, T.half + 1);
    j.ahead = clamp(j.ahead - y * 15 * dt, -3, 24);
    if (t) {
      // a little help: the ring likes to be where they'll be
      const best = t.v * JOB.fall;
      const k2 = (0.35 + help * 1.6) * dt * (1 - 0.5 * Math.hypot(x, y));
      j.lat += (t.lat - j.lat) * k2;
      j.ahead += (best - j.ahead) * k2;
      const s = T.wrap(t.dist - 9.5);
      T.point(s, clamp(t.lat * 0.4, -3, 3), 8.2, tmp);
      j.pos.lerp(tmp, 1 - Math.exp(-dt * 3.4));
      const yaw = T.yawAt(T.wrap(t.dist + 4));
      j.yaw += Math.atan2(Math.sin(yaw - j.yaw), Math.cos(yaw - j.yaw)) * (1 - Math.exp(-dt * 4));
    }
    k.pos.copy(j.pos);
    k.yaw = j.yaw;
    if (p.a && t && j.load <= 0) {
      j.load = JOB.load;
      const shot: JobShot = { id: this.id++, from: j.pos.clone(), dist: t.dist + j.ahead, lat: j.lat, t: 0, by: k };
      this.shots.push(shot);
      this.o.tell({ t: 'shoot', k, shot });
    }
    const m = this.mate(k);
    if (p.b && j.turbo <= 0 && m && m.racing && m.free) {
      j.turbo = JOB.turbo;
      this.push(m, 'makker', 1.25, 1.42);
    }
  }
}
