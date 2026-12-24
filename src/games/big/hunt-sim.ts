import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { fair } from '../../engine/fair.ts';
import type { Btn } from '../../engine/input.ts';
import { TEAM_IDS, otherTeam } from '../../engine/state.ts';
import { CHEST_H, type Hoard, type Loot, type LootKind } from './hunt-chests.ts';
import type { Diggings } from './hunt-dirt.ts';
import { HOME_R, type HuntField } from './hunt-field.ts';
import { BODY_R, DIVE, turnTo, type Folk } from './hunt-folk.ts';
import { wayRound } from './hunt-path.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: the rules, and everything that follows from them. Who digs, who
//  has hold of what, what happens when somebody comes flying, where a thrown
//  chest lands. It knows nothing about pictures and sounds: it tells the game
//  what has happened (SimEvents), and hunt.ts makes a show of it.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp } = THREE.MathUtils;
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
const flat = (a: THREE.Vector3, b: THREE.Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);

export type Chest = Loot<Folk>;

/** Speeds: with nothing, alone under a chest, two with a chest, two with the golden one, alone with the golden one. */
export const RUN = 10.6;
const SOLO = 5.5;
const PAIR = 10.1;
const GOLD = 7.4;
const DRAG = 2.1;
/** Strokes of the spade for a whole hole. */
const STROKES = 13;
/** How close one must be to dig, and to be led the last few steps. */
export const DIG_R = 2.9;
const LEAD_R = 5.4;
/** How far from the chest each of the two walks. */
export const SPAN = 2.2;
/** How high it's carried: over the head, and between two. */
const OVER = 3.3;
const BETWEEN = 1.15;
/** How close a dive must come. */
const HIT = 1.95;
/** Whoever has just picked up a chest can't lose it again this long. */
const GRACE = 1.25;
/** The longest throw to a partner, and the one that two make together. */
const FAR = 27;
const HEAVE = 21;

export type Took = 'dig' | 'pick' | 'catch' | 'cut' | 'grab';

/** What the simulation tells the game. */
export interface SimEvents {
  stroke(f: Folk, l: Chest, first: boolean): void;
  unearthed(l: Chest, f: Folk, both: boolean): void;
  /** 'cut' = caught the other team's throw, 'grab' = caught one that ran away. */
  taken(f: Folk, l: Chest, how: Took): void;
  paired(f: Folk, mate: Folk, l: Chest): void;
  thrown(f: Folk, l: Chest, to: Folk | null, home: boolean): void;
  dived(f: Folk): void;
  tackled(f: Folk, victim: Folk, l: Chest | null): void;
  dodged(f: Folk, by: Folk): void;
  /** A dive that bounces off somebody who has only just got their chest. */
  shrugged(f: Folk, by: Folk): void;
  aside(f: Folk): void;
  jumped(f: Folk): void;
  /** A chest hits the ground. */
  bounced(l: Chest, speed: number): void;
  home(l: Chest, team: TeamId, by: Folk[], thrown: boolean): void;
  /** It has landed on the pile. */
  piled(l: Chest, team: TeamId): void;
  buried(l: Chest, again: boolean): void;
  /** A chest under the way ran off / got tired. */
  ran(l: Chest): void;
  tired(l: Chest): void;
  /** Bøh! */
  boo(l: Chest, hit: Folk[]): void;
  /** The golden one has come down. */
  landed(l: Chest, hit: Folk[]): void;
  vanished(l: Chest): void;
}

/** Two partners with a chest between them move as one. */
export class Duo {
  l: Chest | null = null;
  /** The one at the end −1 and the one at +1 (see Folk.end). */
  a!: Folk;
  b!: Folk;
  readonly at = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  yaw = 0;
  half = SPAN;
  /** Seconds together, and seconds until they let go of a throw (0 = they aren't throwing). */
  t = 0;
  wind = 0;
  step = 0;
  /** Seconds they've got nowhere (a leg of the table between them), and how far round they go instead, for how long. */
  jam = 0;
  slip = 0;
  slipT = 0;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);
const AHEAD = new THREE.Vector3(0, 0, 1);

export class HuntSim {
  readonly duos: Record<TeamId, Duo> = { kids: new Duo(), adults: new Duo() };
  readonly camps: Record<TeamId, THREE.Vector3>;
  time = 0;
  /** Treasures that should be in play at once, and seconds until the next one is buried. */
  want = 2;
  private next = 0;
  /** What has been in the ground, and what is still to come. */
  private legs = 0;
  private jacks = 0;
  /** Where the last ones were. */
  private readonly past: { x: number; z: number }[] = [];
  /** Seconds since anybody found anything. */
  quiet = 0;
  /** Points right now (the game keeps the score; the one behind gets better chances). */
  readonly score: Record<TeamId, number>;
  readonly hoards: Record<TeamId, { hoard: Hoard; world: (p: THREE.Vector3) => THREE.Vector3 }>;

  constructor(
    readonly field: HuntField,
    readonly digs: Diggings,
    readonly folks: Folk[],
    readonly loots: Chest[],
    o: { hoards: HuntSim['hoards']; score: Record<TeamId, number> },
    private readonly ev: SimEvents,
  ) {
    this.hoards = o.hoards;
    this.score = o.score;
    const camp = (t: TeamId): THREE.Vector3 => {
      const [x, z] = field.plan.camps[t];
      return new THREE.Vector3(x, field.ground(x, z), z);
    };
    this.camps = { kids: camp('kids'), adults: camp('adults') };
  }

  // ───────────────────────────── who and what ─────────────────────────────

  mate(f: Folk): Folk | null {
    return this.folks.find((g) => g.team === f.team && g !== f) ?? null;
  }
  /** Everybody plays two against two? (Then the golden one needs two.) */
  get couples(): boolean {
    return this.folks.length > 2;
  }
  /** The floor under somebody's feet: holes and bridges too. */
  floorAt(x: number, z: number, y = 1e6): number {
    const f = this.field.floor(x, z, y);
    return f - (f - this.field.ground(x, z) < 0.05 ? this.digs.depth(x, z) : 0);
  }
  speedOf(t: TeamId): number {
    return fair.of('huntSpeed', t);
  }
  /** The longer they fight over one, the lighter it gets: every tug-of-war has an end. */
  private light(l: Chest): number {
    return 1 + clamp((l.age - (l.kind === 'gold' ? 7 : 14)) / 40, 0, l.kind === 'gold' ? 0.5 : 0.25);
  }
  /** How many treasures a team is behind (0–3): they dig a little faster, their chests are a little lighter, and lie a little closer. */
  private behind(t: TeamId): number {
    return clamp(this.score[otherTeam(t)] - this.score[t], 0, 3);
  }
  /** The buried treasure that's nearest. */
  nearest(p: THREE.Vector3, reach = 1e6): Chest | null {
    let best: Chest | null = null;
    for (const l of this.loots) {
      if (l.state !== 'buried') continue;
      const d = flat(p, l.pos);
      if (d < reach) {
        reach = d;
        best = l;
      }
    }
    return best;
  }
  /** How many are in play. */
  get live(): number {
    let n = 0;
    for (const l of this.loots) if (l.state !== 'off' && l.state !== 'home' && l.kind !== 'gold') n++;
    return n;
  }

  // ───────────────────────────── the buttons ─────────────────────────────

  act(f: Folk, btn: Btn): void {
    if (f.mode === 'snow' && (btn === 'A' || btn === 'B')) {
      // hammering breaks the ice
      f.t += 0.13;
      f.squashV -= 4;
      return;
    }
    if (!f.able) return;
    if (btn === 'A') {
      if (f.hold === 'solo' || f.hold === 'drag') this.aside(f);
      else if (f.hold === 'pair') {
        if (this.duos[f.team].wind > 0) return;
        this.letGo(f);
        this.dive(f);
      } else {
        const l = this.nearest(f.pos, LEAD_R);
        if (l && flat(f.pos, l.pos) < DIG_R) this.dig(f, l);
        else if (l && !this.folks.some((r) => r.team !== f.team && flat(r.pos, f.pos) < 5)) {
          f.pull = 0.7;
          f.pullTo.copy(l.pos);
        } else if (f.diveCool <= 0) this.dive(f);
      }
    } else if (btn === 'B') {
      if (f.hold === 'solo') this.pass(f);
      else if (f.hold === 'pair') {
        const d = this.duos[f.team];
        if (d.wind <= 0) d.wind = 0.5;
      } else if (f.hold === 'none' && !f.air && f.hopCool <= 0) {
        f.jump(this.field.plan.jump);
        this.ev.jumped(f);
      }
    }
  }

  private dig(f: Folk, l: Chest): void {
    if (f.stroke < 0.13 || !l.site) return;
    f.hit();
    f.pull = 0;
    const first = l.site.work === 0;
    l.site.work = Math.min(1, l.site.work + (1 + 0.14 * this.behind(f.team)) / STROKES);
    l.dug[f.team] = this.time;
    l.squashV += 3;
    l.shiver = 0.6;
    l.waits = 0;
    if (first) this.quiet = 0;
    this.ev.stroke(f, l, first);
    if (l.site.work >= 1) this.unearth(l, f);
  }

  private unearth(l: Chest, f: Folk): void {
    const both = this.time - l.dug[otherTeam(f.team)] < 1.3;
    l.site?.leave(7);
    l.site = null;
    l.lean.copy(UP);
    l.yaw = f.face + Math.PI;
    l.turn.setFromAxisAngle(UP, l.yaw);
    l.squashV -= 9;
    l.last = f.team;
    this.ev.unearthed(l, f, both);
    if (l.kind === 'legs') {
      l.set('run');
      l.tired = 0;
      l.hot = 0.75;
      l.face = f.face;
      l.vel.set(Math.sin(f.face) * 5, 6.5, Math.cos(f.face) * 5);
      this.ev.ran(l);
    } else if (both) {
      // two teams have dug: it shoots up in the air, and may the quickest have it
      const k = Math.sqrt(this.field.plan.heavy / 26);
      const a = Math.random() * Math.PI * 2;
      l.toss(v0.set(Math.cos(a) * 3.4 * k, 15.5 * k, Math.sin(a) * 3.4 * k), 0.7);
      l.hot = 0.75;
      l.from = l.to = null;
    } else this.give(l, f, 'dig');
  }

  /** A flying dive – at the nearest rival, if there's one about where the nose points. */
  private dive(f: Folk): void {
    if (f.air && f.pos.y > this.floorAt(f.pos.x, f.pos.z, f.pos.y) + 2.2) return;
    let yaw = f.want.length() > 0.3 ? Math.atan2(f.want.x, f.want.z) : f.face;
    const cone = fair.has('huntCompass', f.team) ? 1.0 : 0.68;
    let best = 9;
    let to = yaw;
    for (const r of this.folks) {
      if (r.team === f.team || r.mode !== 'run') continue;
      const d = flat(r.pos, f.pos);
      if (d > 9.5) continue;
      const t = (d / 19) * 0.85;
      const a = Math.atan2(r.pos.x + r.vel.x * t - f.pos.x, r.pos.z + r.vel.z * t - f.pos.z);
      const off = Math.abs(turnTo(yaw, a));
      if (off > cone) continue;
      const cost = off + d * 0.05 - (r.loot ? 0.8 : 0) + (r.safe > 0.3 ? 1 : 0);
      if (cost < best) {
        best = cost;
        to = a;
      }
    }
    for (const l of this.loots) {
      if (l.state !== 'run') continue;
      const d = flat(l.pos, f.pos);
      const a = Math.atan2(l.pos.x + l.vel.x * 0.25 - f.pos.x, l.pos.z + l.vel.z * 0.25 - f.pos.z);
      if (d < 9 && Math.abs(turnTo(yaw, a)) < cone && best > 0.4) to = a;
    }
    yaw = to;
    f.dive(yaw);
    this.ev.dived(f);
  }

  /** One quick step to the side: whoever comes flying misses. */
  private aside(f: Folk): void {
    if (f.hopCool > 0 || f.hold === 'drag' || f.air) return;
    let side = f.want.x * Math.cos(f.face) - f.want.z * Math.sin(f.face);
    let near = 12;
    for (const r of this.folks) {
      if (r.team === f.team) continue;
      const d = flat(r.pos, f.pos);
      if (d > near) continue;
      near = d;
      // away from whoever is closest
      const s = (r.pos.x - f.pos.x) * Math.cos(f.face) - (r.pos.z - f.pos.z) * Math.sin(f.face);
      side = Math.abs(s) > 0.4 ? -s : side || 1;
    }
    const s = side >= 0 ? 1 : -1;
    f.sidestep(Math.cos(f.face) * s, -Math.sin(f.face) * s);
    this.ev.aside(f);
  }

  // ───────────────────────────── in and out of their hands ─────────────────────────────

  /** Where a chest belongs that one person carries. */
  private overhead(f: Folk, l: Chest, out: THREE.Vector3): THREE.Vector3 {
    if (f.hold === 'drag') {
      const a = f.face;
      out.set(f.pos.x + Math.sin(a) * 2.5, 0, f.pos.z + Math.cos(a) * 2.5);
      out.y = this.floorAt(out.x, out.z, f.pos.y + 1);
      return out;
    }
    return out.set(f.pos.x - Math.sin(f.face) * 0.1, f.pos.y + OVER * (l.size > 1 ? 1.02 : 1), f.pos.z - Math.cos(f.face) * 0.1);
  }

  give(l: Chest, f: Folk, how: Took): void {
    l.set('held');
    l.by.push(f);
    l.last = f.team;
    l.openTo = 0;
    l.to = l.from = null;
    f.loot = l;
    f.hold = l.kind === 'gold' && this.couples ? 'drag' : 'solo';
    // (not after a throw: or they could pass it to and fro for ever)
    f.grace = how === 'catch' ? 0 : GRACE * (1 - 0.22 * this.behind(otherTeam(f.team)));
    f.pull = 0;
    if (f.hold === 'drag') f.face = Math.atan2(l.pos.x - f.pos.x, l.pos.z - f.pos.z);
    l.slip.copy(l.pos).sub(this.overhead(f, l, v0));
    f.squashV += 5;
    this.ev.taken(f, l, how);
  }

  /** The partner takes hold of the other end. */
  private pair(l: Chest, g: Folk): void {
    const f = l.by[0];
    const d = this.duos[f.team];
    v0.subVectors(g.pos, f.pos).setY(0);
    const far = Math.max(0.6, v0.length());
    if (v0.lengthSq() < 0.04) v0.set(Math.cos(f.face), 0, -Math.sin(f.face));
    v0.normalize();
    // the chest lies along the line between them, and they go on the way the first one was going
    let yaw = Math.atan2(v0.x, v0.z) - Math.PI / 2;
    if (Math.abs(turnTo(yaw, f.hold === 'drag' ? f.face + Math.PI : f.face)) > Math.PI / 2) yaw += Math.PI;
    const s = v0.x * Math.cos(yaw) - v0.z * Math.sin(yaw) > 0 ? 1 : -1;
    g.end = s;
    f.end = -s;
    d.a = s > 0 ? f : g;
    d.b = s > 0 ? g : f;
    d.l = l;
    d.yaw = yaw;
    d.half = far / 2;
    d.at.addVectors(f.pos, g.pos).multiplyScalar(0.5);
    d.vel.copy(f.vel).lerp(g.vel, 0.4).setY(0);
    d.t = d.wind = 0;
    l.by.push(g);
    g.loot = l;
    f.hold = g.hold = 'pair';
    g.pull = f.pull = 0;
    f.hop = g.hop = 0;
    l.slip.copy(l.pos).sub(this.between(d, v1));
    g.squashV += 5;
    this.ev.paired(g, f, l);
  }

  private between(d: Duo, out: THREE.Vector3): THREE.Vector3 {
    out.addVectors(d.a.pos, d.b.pos).multiplyScalar(0.5);
    out.y += (d.l?.size ?? 1) > 1 ? BETWEEN - 0.3 : BETWEEN;
    return out;
  }

  /** One of the two lets go: the other one stands there with it alone. */
  letGo(f: Folk): void {
    const l = f.loot;
    const d = this.duos[f.team];
    if (!l || d.l !== l) return;
    const g = l.by[0] === f ? l.by[1] : l.by[0];
    d.l = null;
    f.loot = null;
    f.hold = 'none';
    f.handsOff = Math.max(f.handsOff, 0.5);
    l.by.length = 0;
    l.by.push(g);
    g.hold = l.kind === 'gold' && this.couples ? 'drag' : 'solo';
    if (g.hold === 'drag') g.face = Math.atan2(l.pos.x - g.pos.x, l.pos.z - g.pos.z);
    l.slip.copy(l.pos).sub(this.overhead(g, l, v0));
  }

  /** Nobody has it any more. */
  release(l: Chest): Folk[] {
    const by = [...l.by];
    for (const f of by) {
      f.loot = null;
      f.hold = 'none';
      const d = this.duos[f.team];
      if (d.l === l) d.l = null;
    }
    l.by.length = 0;
    return by;
  }

  /** It's knocked out of their hands. */
  spill(l: Chest, dx: number, dz: number, power = 1): void {
    this.release(l);
    const k = Math.sqrt(this.field.plan.heavy / 26);
    const a = (Math.random() - 0.5) * 1.5;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    if (l.kind === 'legs') {
      // that was its chance
      l.set('run');
      l.hot = 0.6;
      l.tired = Math.min(l.tired, 9);
      l.face = Math.atan2(dx, dz) + a;
      l.vel.set(dx * 6, 5 * k, dz * 6);
      this.ev.ran(l);
      return;
    }
    const v = (l.kind === 'gold' ? 4.4 : 7.4) * k * power;
    l.toss(v0.set((dx * c - dz * s) * v, (l.kind === 'gold' ? 6 : 9.5) * k, (dx * s + dz * c) * v), l.kind === 'gold' ? 0.3 : 1);
    l.hot = 0.42;
    l.from = l.to = null;
    l.openTo = 0.6;
  }

  /** Throw it to the partner. It aims by itself: where the partner is going to be. */
  private pass(f: Folk): void {
    const l = f.loot;
    if (!l || l.t < 0.12) return;
    const m = this.mate(f);
    const home = this.camps[f.team];
    const near = flat(f.pos, home);
    // close to the camp, with the nose towards it: straight in
    const goal = near < 17 && Math.abs(turnTo(f.face, Math.atan2(home.x - f.pos.x, home.z - f.pos.z))) < 0.75 && (!m || flat(m.pos, home) > near - 3);
    this.release(l);
    f.threw = 0;
    f.handsOff = 0.55;
    f.squashV -= 6;
    if (goal) this.lob(l, v1.copy(home).setY(home.y + 0.4), FAR);
    else if (m) {
      // two guesses are enough
      let T = this.airtime(flat(f.pos, m.pos));
      for (let i = 0; i < 2; i++) {
        v1.copy(m.pos).addScaledVector(v2.set(m.vel.x, 0, m.vel.z), m.mode === 'run' ? T : 0);
        T = this.airtime(flat(f.pos, v1));
      }
      v1.y = this.floorAt(v1.x, v1.z, m.pos.y + 2) + 2.6;
      this.lob(l, v1, FAR);
    } else this.lob(l, v1.set(f.pos.x + Math.sin(f.face) * 13, f.pos.y, f.pos.z + Math.cos(f.face) * 13), FAR);
    l.from = f;
    l.to = goal ? null : m;
    l.last = f.team;
    this.ev.thrown(f, l, l.to, goal);
  }

  private airtime(d: number): number {
    const k = Math.sqrt(this.field.plan.heavy / 26);
    return clamp(d / 17, 0.5, 1.3) / k;
  }

  /** A high arc to a point, turning once head over heels on the way. */
  private lob(l: Chest, to: THREE.Vector3, most: number): void {
    v0.subVectors(to, l.pos);
    const y = v0.y;
    v0.y = 0;
    const d = v0.length();
    if (d > most) v0.multiplyScalar(most / d);
    l.aim.copy(l.pos).add(v0).setY(to.y);
    const T = this.airtime(Math.min(d, most));
    const g = this.field.plan.heavy;
    v0.divideScalar(T);
    v0.y = clamp(y, -9, 9) / T + (g * T) / 2;
    l.toss(v0, 0);
    const w = (Math.PI * 2) / T;
    const v = Math.max(0.01, Math.hypot(l.vel.x, l.vel.z));
    l.spin.set((l.vel.z / v) * w, 0, (-l.vel.x / v) * w);
    l.hot = 0.14;
  }

  /** Both of them: one, two – and away with it. */
  private heave(d: Duo): void {
    const l = d.l!;
    const { a, b } = d;
    const home = this.camps[a.team];
    const goal = flat(d.at, home) < FAR + 1 && Math.abs(turnTo(d.yaw, Math.atan2(home.x - d.at.x, home.z - d.at.z))) < 0.7;
    this.release(l);
    for (const f of [a, b]) {
      f.threw = 0;
      f.handsOff = 0.4;
      f.squashV -= 6;
    }
    if (goal) this.lob(l, v1.copy(home).setY(home.y + 0.4), FAR + 2);
    else {
      v1.set(d.at.x + Math.sin(d.yaw) * HEAVE, 0, d.at.z + Math.cos(d.yaw) * HEAVE);
      this.field.keepIn(v1, 3);
      v1.y = this.floorAt(v1.x, v1.z);
      this.lob(l, v1, HEAVE);
    }
    l.from = a;
    l.to = null;
    l.last = a.team;
    this.ev.thrown(a, l, null, goal);
  }

  /** Somebody comes flying – and hits. */
  tackle(f: Folk, r: Folk): void {
    const l = r.loot;
    const other = l && l.by.length === 2 ? (l.by[0] === r ? l.by[1] : l.by[0]) : null;
    f.spent = true;
    f.t = Math.max(f.t, DIVE - 0.06);
    const v = Math.max(0.01, f.speed);
    const [dx, dz] = [f.vel.x / v, f.vel.z / v];
    if (l) this.spill(l, dx, dz);
    r.knock(dx, dz, l ? 1 : 0.85);
    r.handsOff = 0.9;
    if (other) {
      // the partner is pulled off balance
      other.handsOff = 0.5;
      other.dizzy = 0.5;
      other.squashV += 6;
      other.vel.addScaledVector(v0.set(dx, 0, dz), 4);
    }
    this.ev.tackled(f, r, l);
  }

  // ───────────────────────────── every step ─────────────────────────────

  step(dt: number): void {
    this.time += dt;
    this.quiet += dt;
    const g = this.field.plan.gravity;
    for (const f of this.folks) {
      f.cool(dt);
      this.sense(f);
      this.drive(f);
      if (f.hold !== 'pair') f.move(dt, g);
      if (f.mode === 'dive' && !f.spent && f.t < DIVE + 0.1) this.reach(f);
      if (f.mode === 'snow' && f.t > 1.15 && !f.air) f.thaw();
    }
    for (const t of TEAM_IDS) if (this.duos[t].l) this.together(this.duos[t], dt);
    this.apart();
    for (const l of this.loots) this.live_(l, dt);
    this.hands();
    this.camping();
    this.bury(dt);
  }

  /** How warm it is, and which way. */
  private sense(f: Folk): void {
    const l = this.nearest(f.pos);
    if (!l) {
      f.heat = 0;
      return;
    }
    const d = flat(f.pos, l.pos);
    f.heat = Math.pow(clamp(1 - (d - 2.4) / 34, 0, 1), 1.25);
    f.lead = Math.atan2(l.pos.x - f.pos.x, l.pos.z - f.pos.z);
  }

  /** Top speed, the last steps to the cross, and digging as long as the button is held. */
  private drive(f: Folk): void {
    const k = this.speedOf(f.team);
    f.grip = 9;
    if (f.hold === 'solo') f.top = (f.loot?.kind === 'gold' ? SOLO * 0.8 : SOLO) * k * (1 + 0.05 * this.behind(f.team)) * (f.loot ? this.light(f.loot) : 1);
    else if (f.hold === 'drag') f.top = DRAG * k;
    else f.top = RUN * k;
    if (f.mode !== 'run') return;
    if (f.pull > 0) {
      v0.subVectors(f.pullTo, f.pos).setY(0);
      const d = v0.length();
      if (d < 1.9) f.pull = 0;
      else f.want.copy(v0).multiplyScalar(1 / d);
    }
    if (f.hold === 'none') {
      const l = this.nearest(f.pos, DIG_R);
      if (l && f.p.a && f.stroke > 0.33 && f.stroke < 1.2) this.dig(f, l);
      if (l && f.digging > 0) {
        // both feet at the edge of the hole, nose towards the middle
        v0.subVectors(f.pos, l.pos).setY(0);
        const d = Math.max(0.05, v0.length());
        f.want.copy(v0).multiplyScalar(clamp((1.55 - d) * 0.35, -0.3, 0.3) / d);
        // two with spades stand on either side of it, not in each other
        for (const g of this.folks) {
          if (g === f || g.digging <= 0 || flat(g.pos, l.pos) > DIG_R + 0.5) continue;
          const a = turnTo(Math.atan2(g.pos.x - l.pos.x, g.pos.z - l.pos.z), Math.atan2(v0.x, v0.z)) || 0.01;
          const push = clamp((2.0 - Math.abs(a)) * 1.6, 0, 1) * Math.sign(a) * 1.7;
          f.want.x += (v0.z / d) * push;
          f.want.z -= (v0.x / d) * push;
        }
        f.face += turnTo(f.face, Math.atan2(-v0.x, -v0.z)) * 0.3;
        f.vel.multiplyScalar(0.86);
      }
    }
  }

  /** Whom does a dive hit? */
  private reach(f: Folk): void {
    for (const r of this.folks) {
      if (r.team === f.team || Math.abs(r.pos.y - f.pos.y) > 2.5) continue;
      let d = flat(r.pos, f.pos);
      // the chest between two of them counts too: the nearest one goes down
      const l = r.loot;
      if (l && l.by.length === 2 && flat(l.pos, f.pos) < 1.7 && d < flat((l.by[0] === r ? l.by[1] : l.by[0]).pos, f.pos)) d = Math.min(d, HIT - 0.01);
      if (r.hop > 0 && d < 3) {
        f.spent = true;
        this.ev.dodged(r, f);
        return;
      }
      if (d < HIT && l && l.by.some((q) => q.grace > 0)) {
        // thrown back, and nobody has lost anything
        f.spent = true;
        f.vel.multiplyScalar(-0.35);
        r.squashV += 5;
        this.ev.shrugged(r, f);
        return;
      }
      if (d < HIT && r.safe <= 0 && (r.mode === 'run' || r.mode === 'dive')) {
        this.tackle(f, r);
        return;
      }
    }
    for (const l of this.loots) {
      if (l.state === 'run' && l.hot <= 0 && flat(l.pos, f.pos) < 2.4) {
        f.spent = true;
        // it's caught with both arms, and they get up with it
        f.t = DIVE + 0.2;
        this.give(l, f, 'grab');
        return;
      }
    }
  }

  /** Two with one chest. They steer it together: whoever pushes alone gets three quarters of the speed. */
  private together(d: Duo, dt: number): void {
    const l = d.l!;
    const { a, b } = d;
    if (a.mode !== 'run' || b.mode !== 'run') {
      this.letGo(a.mode !== 'run' ? a : b);
      return;
    }
    d.t += dt;
    const [la, lb] = [a.want.length(), b.want.length()];
    v0.addVectors(a.want, b.want).multiplyScalar(la > 0.2 && lb > 0.2 ? 0.5 : 0.78);
    if (d.jam > 0.2) {
      d.jam = 0;
      d.slip = wayRound(this.field, d.at, v0.x, v0.z, d.half, d.slip);
      d.slipT = 0.5;
    }
    if ((d.slipT -= dt) > 0) v0.applyAxisAngle(UP, d.slip);
    const top = (l.kind === 'gold' ? GOLD : PAIR) * this.speedOf(a.team) * (1 + 0.035 * this.behind(a.team)) * this.light(l);
    if (d.wind > 0) {
      d.wind -= dt;
      v0.multiplyScalar(0.35);
      if (d.wind <= 0) {
        this.heave(d);
        return;
      }
    }
    const k = damp(6.5, dt);
    d.vel.x += (v0.x * top - d.vel.x) * k;
    d.vel.z += (v0.z * top - d.vel.z) * k;
    const v = Math.hypot(d.vel.x, d.vel.z);
    if (v > 0.8) {
      const to = Math.atan2(d.vel.x, d.vel.z);
      if (Math.abs(turnTo(d.yaw, to)) > 2.0) {
        // straight back: they turn on the spot instead of swinging the chest all the way round
        d.yaw += Math.PI;
        [d.a, d.b] = [d.b, d.a];
        d.a.end = -1;
        d.b.end = 1;
      }
      const t = turnTo(d.yaw, to);
      d.yaw += clamp(t * damp(8, dt), -4.4 * dt, 4.4 * dt);
    }
    d.half += (SPAN * (l.kind === 'gold' ? 1.32 : 1) - d.half) * damp(9, dt);
    v1.copy(d.at);
    d.at.x += d.vel.x * dt;
    d.at.z += d.vel.z * dt;
    const [cx, cz] = [Math.cos(d.yaw), -Math.sin(d.yaw)];
    let [mx, mz, turn] = [0, 0, 0];
    for (const f of [d.a, d.b]) {
      const [x, z] = [d.at.x + cx * f.end * d.half, d.at.z + cz * f.end * d.half];
      f.pos.x = x;
      f.pos.z = z;
      f.vel.x = d.vel.x;
      f.vel.z = d.vel.z;
      f.face += turnTo(f.face, d.yaw) * damp(13, dt);
      f.settle(dt, this.field.plan.gravity);
      const [ex, ez] = [f.pos.x - x, f.pos.z - z];
      mx += ex;
      mz += ez;
      // whoever bumps into something is held back, and the whole thing turns
      turn += ((ez * cx - ex * cz) * f.end) / Math.max(0.5, d.half);
    }
    d.at.x += mx;
    d.at.z += mz;
    d.yaw -= clamp(turn * 0.6, -0.2, 0.2);
    d.vel.x = (d.a.vel.x + d.b.vel.x) / 2;
    d.vel.z = (d.a.vel.z + d.b.vel.z) / 2;
    const wish = Math.hypot(v0.x, v0.z);
    d.jam = d.slipT <= 0 && wish > 0.3 && flat(d.at, v1) < wish * top * dt * 0.35 ? d.jam + dt : 0;
    d.step += dt * (3 + v * 1.25);
  }

  /** Nobody stands inside anybody else. */
  private apart(): void {
    const F = this.folks;
    for (let i = 0; i < F.length; i++) {
      for (let j = i + 1; j < F.length; j++) {
        const [a, b] = [F[i], F[j]];
        if ((a.mode !== 'run' && a.mode !== 'snow') || (b.mode !== 'run' && b.mode !== 'snow') || (a.loot && a.loot === b.loot) || Math.abs(a.pos.y - b.pos.y) > 2.4) continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz);
        const need = BODY_R * 1.85;
        if (d >= need) continue;
        const [nx, nz] = d > 1e-3 ? [dx / d, dz / d] : [1, 0];
        const push = need - d;
        // two with a chest are heavier
        const ka = a.hold === 'pair' ? 0 : b.hold === 'pair' ? 1 : 0.5;
        const kb = b.hold === 'pair' ? 0 : a.hold === 'pair' ? 1 : 0.5;
        a.pos.x -= nx * push * ka;
        a.pos.z -= nz * push * ka;
        b.pos.x += nx * push * kb;
        b.pos.z += nz * push * kb;
      }
    }
  }

  // ───────────────────────────── the treasures ─────────────────────────────

  /** What a treasure does by itself. */
  private live_(l: Chest, dt: number): void {
    if (l.state === 'off') return;
    l.t += dt;
    l.age = l.out && l.state !== 'sky' ? l.age + dt : 0;
    l.hot = Math.max(0, l.hot - dt);
    l.shiver = Math.max(0, l.shiver - dt * 3);
    switch (l.state) {
      case 'buried': {
        l.waits += dt;
        const w = l.site?.work ?? 0;
        l.model.root.visible = w > 0.22;
        l.pos.y = l.site!.at.y - l.site!.low(w);
        break;
      }
      case 'held':
        this.carried(l, dt);
        break;
      case 'air':
        this.fly(l, dt);
        break;
      case 'rest':
        l.alone += dt;
        l.openTo = 0;
        l.pos.y += (this.floorAt(l.pos.x, l.pos.z, l.pos.y + 0.7) - l.pos.y) * damp(18, dt);
        l.upright(dt);
        if (l.alone > (l.kind === 'gold' ? 60 : 26)) this.sink(l);
        break;
      case 'run':
        this.flee(l, dt);
        break;
      case 'box':
        // the one on the spring has had its laugh
        l.upright(dt);
        if (l.t > 3) {
          this.ev.vanished(l);
          l.set('off');
        }
        break;
      case 'sky':
        this.fall(l, dt);
        break;
      case 'home': {
        // onto the pile: up, over, and its lid flies open
        const k = clamp(l.t / 0.62, 0, 1);
        l.model.root.visible = true;
        l.pos.lerpVectors(l.slip, l.aim, k);
        l.pos.y += Math.sin(k * Math.PI) * 3.4;
        l.roll(dt);
        l.upright(dt, 6 + k * 12);
        l.openTo = 1;
        if (k >= 1) {
          const team = l.last!;
          this.hoards[team].hoard.add(l.worth);
          this.ev.piled(l, team);
          l.set('off');
        }
        break;
      }
    }
  }

  private carried(l: Chest, dt: number): void {
    l.slip.multiplyScalar(Math.exp(-dt * 11));
    const f = l.by[0];
    if (!f) {
      l.set('rest');
      return;
    }
    // the one on the spring can't wait any longer
    if (l.kind === 'jack') {
      if (l.t > 1.2) l.shiver = Math.min(1, (l.t - 1.2) * 1.6);
      if (l.t > 2.1) {
        this.boo(l);
        return;
      }
    }
    const d = this.duos[f.team];
    if (d.l === l) {
      // it bounces between them
      const v = Math.hypot(d.vel.x, d.vel.z);
      const hop = Math.abs(Math.sin(d.step)) * 0.34 * clamp(v / 9, 0, 1.1);
      this.between(d, l.pos);
      l.pos.y += hop;
      if (d.wind > 0) {
        // back … and forth
        const w = Math.sin((1 - d.wind / 0.5) * Math.PI * 2) * -1.1;
        l.pos.x += Math.sin(d.yaw) * w;
        l.pos.z += Math.cos(d.yaw) * w;
        l.pos.y += Math.abs(w) * 0.4;
      }
      l.pos.add(l.slip);
      l.yaw = d.yaw + Math.PI;
      const tilt = Math.atan2(d.b.pos.y - d.a.pos.y, d.half * 2);
      q1.setFromAxisAngle(UP, l.yaw).multiply(q0.setFromAxisAngle(AHEAD, -tilt + Math.sin(d.step) * 0.07 * clamp(v / 9, 0, 1)));
      l.turn.slerp(q1, damp(16, dt));
      l.openTo = clamp(hop - 0.2, 0, 0.12);
      return;
    }
    this.overhead(f, l, l.pos);
    if (f.hold === 'drag') {
      l.pos.add(l.slip);
      l.yaw = f.face + Math.PI;
      l.upright(dt, 14);
      return;
    }
    l.pos.y += Math.abs(Math.sin(this.time * 8)) * 0.1 * clamp(f.speed / 4, 0, 1);
    l.pos.add(l.slip);
    l.yaw = f.face + Math.PI;
    // it leans the way they stagger
    q1.setFromAxisAngle(UP, l.yaw).multiply(q0.setFromAxisAngle(AHEAD, Math.sin(this.time * 4.1 + f.p.index) * 0.13));
    l.turn.slerp(q1, damp(14, dt));
    if (l.kind === 'legs') l.shiver = 0.5;
  }

  private fly(l: Chest, dt: number): void {
    const g = this.field.plan.heavy;
    const under = this.field.over(l.pos.x, l.pos.z, l.pos.y + 0.8) - CHEST_H * l.size;
    l.vel.y -= g * dt;
    l.pos.addScaledVector(l.vel, dt);
    if (l.pos.y > under) {
      // against the underside of a table or a bridge
      l.pos.y = under;
      l.vel.y = Math.min(0, l.vel.y) - 1;
    }
    l.roll(dt);
    this.field.keepIn(l.pos, 1.6) && this.bounceIn(l);
    const h = (CHEST_H / 2) * l.size;
    // how far down it reaches depends on how it's turned
    const e = v0.set(0, 0, 0);
    e.x = Math.abs(v1.set(1, 0, 0).applyQuaternion(l.turn).y) * 1.28 * l.size;
    e.y = Math.abs(v1.set(0, 1, 0).applyQuaternion(l.turn).y) * h;
    e.z = Math.abs(v1.set(0, 0, 1).applyQuaternion(l.turn).y) * 0.78 * l.size;
    const low = e.x + e.y + e.z;
    // on top of a rock it slides off, against its side it stops
    const lid = l.vel.y < 0 ? this.field.lid(l.pos.x, l.pos.y, l.pos.z) : null;
    if (lid) {
      if (l.pos.y + h - low < lid.y1) {
        const d = Math.max(0.05, Math.hypot(l.pos.x - lid.x, l.pos.z - lid.z));
        l.pos.y = lid.y1 + low - h;
        this.ev.bounced(l, -l.vel.y);
        l.vel.set(((l.pos.x - lid.x) / d) * 5, Math.max(2.4, -l.vel.y * 0.35), ((l.pos.z - lid.z) / d) * 5);
      }
      return;
    }
    this.field.pushOut(l.pos, 1.1 * l.size, l.vel, CHEST_H);
    const f = this.floorAt(l.pos.x, l.pos.z, l.pos.y + 1);
    if (l.pos.y + h - low <= f && l.vel.y < 0) {
      const v = -l.vel.y;
      l.pos.y = f + low - h;
      l.squashV += Math.min(9, v * 0.7);
      this.ev.bounced(l, v);
      if (v > 4.2) {
        l.vel.set(l.vel.x * 0.62, v * 0.36, l.vel.z * 0.62);
        l.spin.set(l.vel.z * 0.5 + (Math.random() - 0.5) * 3, (Math.random() - 0.5) * 3, -l.vel.x * 0.5 + (Math.random() - 0.5) * 3);
      } else {
        // it falls onto its bottom
        l.yaw = Math.atan2(v1.set(0, 0, 1).applyQuaternion(l.turn).x, v1.z);
        this.field.normal(l.pos.x, l.pos.z, l.lean, 1.2);
        l.set('rest');
        l.vel.set(0, 0, 0);
      }
    }
    if (l.t > 6) l.set('rest');
  }

  private bounceIn(l: Chest): void {
    v0.set(-l.pos.x, 0, -l.pos.z).normalize();
    const k = l.vel.x * v0.x + l.vel.z * v0.z;
    if (k < 0) {
      l.vel.x -= v0.x * k * 1.5;
      l.vel.z -= v0.z * k * 1.5;
    }
  }

  /** The one with legs: away from everybody, never into a corner. */
  private flee(l: Chest, dt: number): void {
    l.tired += dt;
    const run = l.tired < 15 ? 8.8 : l.tired < 17 ? 0 : 4.4;
    if (l.tired - dt < 15 && l.tired >= 15) this.ev.tired(l);
    v1.set(0, 0, 0);
    for (const f of this.folks) {
      const d = Math.max(1, flat(f.pos, l.pos));
      if (d < 16) v1.addScaledVector(v0.set(l.pos.x - f.pos.x, 0, l.pos.z - f.pos.z), 14 / (d * d));
    }
    // away from the fence and from the camps
    const e = this.field.edge(l.pos.x, l.pos.z);
    if (e > -9) v1.addScaledVector(v0.set(-l.pos.x, 0, -l.pos.z).normalize(), (e + 9) * 0.34);
    for (const t of TEAM_IDS) {
      const d = flat(this.camps[t], l.pos);
      if (d < 14) v1.addScaledVector(v0.subVectors(l.pos, this.camps[t]).setY(0).normalize(), (14 - d) * 0.3);
    }
    v1.addScaledVector(v0.set(Math.sin(l.face + Math.sin(this.time * 2.3) * 0.9), 0, Math.cos(l.face + Math.sin(this.time * 2.3) * 0.9)), 0.8);
    const b = this.field.ahead(l.pos.x, l.pos.z, l.pos.y, Math.sin(l.face), Math.cos(l.face), 5, 1.3);
    if (b) {
      const s = (b.x - l.pos.x) * Math.cos(l.face) - (b.z - l.pos.z) * Math.sin(l.face) > 0 ? -1 : 1;
      v1.addScaledVector(v0.set(Math.cos(l.face) * s, 0, -Math.sin(l.face) * s), 2.4);
    }
    l.face += clamp(turnTo(l.face, Math.atan2(v1.x, v1.z)), -7 * dt, 7 * dt);
    const k = damp(8, dt);
    l.vel.x += (Math.sin(l.face) * run - l.vel.x) * k;
    l.vel.z += (Math.cos(l.face) * run - l.vel.z) * k;
    l.vel.y -= this.field.plan.heavy * dt;
    l.pos.addScaledVector(l.vel, dt);
    this.field.keepIn(l.pos, 1.8);
    this.field.pushOut(l.pos, 1.1, l.vel);
    // it stands on its legs: the chest hangs half a unit up, and hops
    const f = this.floorAt(l.pos.x, l.pos.z, l.pos.y + 1) + 0.85 + Math.abs(Math.sin(this.time * 13)) * 0.22 * (run / 9);
    if (l.pos.y < f) {
      l.pos.y = f;
      l.vel.y = Math.max(0, l.vel.y);
    }
    l.yaw = l.face;
    l.lean.copy(UP);
    l.upright(dt, 16);
    l.openTo = 0.3 + Math.abs(Math.sin(this.time * 9)) * 0.45;
    if (l.tired > 34) this.sink(l);
  }

  /** Bøh! Everybody near it is blown over – and the real chest shoots out of it. */
  private boo(l: Chest): void {
    const at = v2.copy(l.pos);
    this.release(l);
    l.set('box');
    l.pos.y = this.floorAt(at.x, at.z, at.y);
    l.turn.setFromAxisAngle(UP, l.yaw);
    l.openTo = 1;
    l.open = 0.6;
    l.squashV -= 10;
    if (l.model.jack) l.model.jack.visible = true;
    const hit = this.blast(l.pos, 8);
    const real = this.loots.find((x) => x.kind === 'chest' && x.state === 'off');
    if (real) {
      real.pos.copy(l.pos).setY(l.pos.y + 2.4);
      real.turn.copy(l.turn);
      real.yaw = l.yaw;
      real.open = real.openTo = 0;
      real.last = null;
      real.from = real.to = null;
      // somewhere in the middle of the field, 9 to 12 away
      const a = Math.atan2(-l.pos.x, -l.pos.z) + (Math.random() - 0.5) * 2.6;
      const far = 9 + Math.random() * 3;
      const T = 1.75 / Math.sqrt(this.field.plan.heavy / 26);
      v0.set(Math.sin(a) * far, 0, Math.cos(a) * far).divideScalar(T);
      v0.y = (this.field.plan.heavy * T) / 2 - 1.5;
      real.toss(v0, 1);
      real.hot = 1;
    }
    this.ev.boo(l, hit);
  }

  /** Everybody within `r` is knocked over, away from the middle. */
  blast(at: THREE.Vector3, r: number, spare?: Folk): Folk[] {
    const hit: Folk[] = [];
    for (const f of this.folks) {
      const d = flat(f.pos, at);
      if (f === spare || d > r || f.pos.y > at.y + 5 || f.mode === 'knock' || f.mode === 'lifted') continue;
      if (f.loot) this.spill(f.loot, (f.pos.x - at.x) / Math.max(0.3, d), (f.pos.z - at.z) / Math.max(0.3, d));
      f.knock((f.pos.x - at.x) / Math.max(0.3, d), (f.pos.z - at.z) / Math.max(0.3, d), 1.15 - (d / r) * 0.3);
      hit.push(f);
    }
    return hit;
  }

  /** The golden one, on its way down from the sky: away from the camera that films it (which stands at `cam`, seen from the middle). */
  dropGold(cam: [number, number] = [-15, 7]): Chest | null {
    const l = this.loots.find((x) => x.kind === 'gold');
    if (!l || l.state !== 'off') return null;
    const [x, z] = this.field.plan.gold;
    l.set('sky');
    l.aim.set(x, this.field.floor(x, z), z);
    const [cx, cz] = cam;
    const k = 38 / Math.hypot(cx, cz);
    l.slip.set(x - cx * k, l.aim.y + 50, z - cz * k);
    l.pos.copy(l.slip);
    l.yaw = 0;
    l.lean.copy(UP);
    l.last = null;
    l.open = l.openTo = 0;
    return l;
  }
  static readonly FALL = 2.3;
  /** It falls on its own clock while everything else stands almost still. */
  sky(dt: number): void {
    for (const l of this.loots) if (l.state === 'sky') this.live_(l, dt);
  }

  private fall(l: Chest, dt: number): void {
    const k = clamp(l.t / HuntSim.FALL, 0, 1);
    l.pos.lerpVectors(l.slip, l.aim, Math.pow(k, 1.5));
    l.spin.set(5, 7, 2);
    l.roll(dt);
    if (k < 1) return;
    l.pos.copy(l.aim);
    l.turn.identity();
    l.squashV += 12;
    l.set('rest');
    this.ev.landed(l, this.blast(l.pos, 5.5));
  }

  // ───────────────────────────── picking up, coming home ─────────────────────────────

  private hands(): void {
    for (const l of this.loots) {
      if (l.state === 'held' && l.by.length === 1 && l.kind !== 'jack') {
        const f = l.by[0];
        const m = this.mate(f);
        if (m && m.mode === 'run' && m.hop <= 0 && m.hold === 'none' && m.handsOff <= 0 && !m.air && f.hop <= 0 && !f.air && l.t > 0.15 && flat(m.pos, f.pos) < (l.kind === 'gold' ? 4.4 : 2.9) && Math.abs(m.pos.y - f.pos.y) < 2) this.pair(l, m);
        continue;
      }
      if ((!l.free && l.state !== 'run') || l.hot > 0) continue;
      let best: Folk | null = null;
      let near = 1e6;
      for (const f of this.folks) {
        if (!f.able || f.hold !== 'none' || f.handsOff > 0) continue;
        const d = flat(f.pos, l.pos);
        const y = l.pos.y - f.pos.y;
        const mine = l.state === 'air' && l.to === f;
        const reach = mine ? 2.6 : l.state === 'run' ? 1.7 : l.kind === 'gold' ? 3 : 2;
        if (d > reach || y > (mine ? 5 : 3.9) || y < -2.2) continue;
        // (their own throw must be well on its way before they can catch it again)
        if (l.state === 'air' && l.from === f && l.t < 0.8) continue;
        const cost = d - (mine ? 1 : 0);
        if (cost < near) {
          near = cost;
          best = f;
        }
      }
      if (!best) continue;
      const how: Took = l.state === 'run' ? 'grab' : l.state === 'air' && l.from ? (l.from.team === best.team ? 'catch' : 'cut') : 'pick';
      this.give(l, best, how);
    }
  }

  /** Is anything on a carpet? */
  private camping(): void {
    for (const l of this.loots) {
      if (l.state === 'held') {
        const t = l.by[0].team;
        // (two with a chest are home when the first of them is on the carpet)
        if (flat(l.pos, this.camps[t]) < HOME_R + (l.by.length > 1 ? 1.6 : 0.6) && l.kind !== 'jack') this.bank(l, t);
      } else if (l.state === 'rest' || (l.state === 'air' && l.t > 0.2)) {
        for (const t of TEAM_IDS) if (flat(l.pos, this.camps[t]) < HOME_R && l.pos.y < this.camps[t].y + 1.4) this.bank(l, t);
      }
    }
  }

  private bank(l: Chest, team: TeamId): void {
    const thrown = l.state === 'air' && l.from !== null && l.from.team === team;
    const by = l.by.length ? this.release(l) : l.from && l.from.team === team ? [l.from] : [];
    const { hoard, world } = this.hoards[team];
    l.set('home');
    l.model.root.visible = true;
    l.last = team;
    l.slip.copy(l.pos);
    world(hoard.next(l.aim));
    l.yaw = Math.atan2(-this.camps[team].x, -this.camps[team].z);
    l.lean.copy(UP);
    for (const f of by) f.joy = 1.1;
    this.next = Math.max(this.next, 1.3);
    this.quiet = 0;
    this.ev.home(l, team, by, thrown);
  }

  // ───────────────────────────── into the ground ─────────────────────────────

  private bury(dt: number): void {
    this.next -= dt;
    if (this.next > 0 || this.live >= this.want) return;
    this.next = 0.6;
    this.hide(this.kind());
  }

  /** What comes next: most are ordinary, and now and then one isn't. */
  private kind(): LootKind {
    if (this.legs === 0 && this.time > 24) return 'legs';
    if (this.jacks === 0 && this.time > 50) return 'jack';
    if (this.legs === 1 && this.time > 88) return 'legs';
    return 'chest';
  }

  /** Bury one more, somewhere good. */
  hide(kind: LootKind, at?: { x: number; z: number }): Chest | null {
    const l = this.loots.find((x) => x.kind === kind && x.state === 'off') ?? this.loots.find((x) => x.kind === 'chest' && x.state === 'off');
    if (!l) return null;
    if (l.kind === 'legs') this.legs++;
    if (l.kind === 'jack') this.jacks++;
    this.lay(l, at ?? this.spot(), false);
    return l;
  }

  private lay(l: Chest, at: { x: number; z: number }, again: boolean): void {
    this.past.push(at);
    if (this.past.length > 4) this.past.shift();
    l.set('buried');
    l.site = this.digs.take(at.x, at.z);
    l.pos.copy(l.site.at);
    l.vel.set(0, 0, 0);
    l.yaw = Math.random() * 6;
    this.field.normal(at.x, at.z, l.lean, 1.2);
    l.turn.setFromUnitVectors(UP, l.lean).multiply(q0.setFromAxisAngle(UP, l.yaw));
    l.open = l.openTo = 0;
    l.waits = 0;
    l.last = null;
    l.dug.kids = l.dug.adults = -9;
    if (l.model.jack) l.model.jack.visible = false;
    this.ev.buried(l, again);
  }

  /** Nobody wants it: the ground takes it back, and it turns up somewhere else. */
  private sink(l: Chest): void {
    this.ev.vanished(l);
    if (l.kind === 'gold') {
      // (this one stays: it only moves back to the middle)
      l.alone = 0;
      l.pos.set(this.field.plan.gold[0], l.pos.y, this.field.plan.gold[1]);
      return;
    }
    this.lay(l, this.spot(), true);
  }

  /**
   * A good place: not next to anybody, not where one has just been, about as
   * far from both camps – but a little closer to the ones who are behind.
   */
  spot(): { x: number; z: number } {
    const { kids, adults } = this.score;
    const other = this.loots.find((l) => l.state === 'buried');
    const lean = (x: number, z: number) => Math.hypot(x - this.camps.kids.x, z - this.camps.kids.z) - Math.hypot(x - this.camps.adults.x, z - this.camps.adults.z);
    const behind = clamp((kids - adults) * 9, -24, 24);
    const want = behind - (other && kids === adults ? lean(other.pos.x, other.pos.z) : 0);
    let best = this.field.spots[0] ?? { x: 0, z: 0 };
    let top = -1e9;
    for (const s of this.field.spots) {
      let near = 1e6;
      for (const f of this.folks) near = Math.min(near, Math.hypot(f.pos.x - s.x, f.pos.z - s.z));
      let gap = 1e6;
      for (const l of this.loots) if (l.out || l.state === 'buried') gap = Math.min(gap, Math.hypot(l.pos.x - s.x, l.pos.z - s.z));
      for (const p of this.past) gap = Math.min(gap, Math.hypot(p.x - s.x, p.z - s.z) * 1.4);
      const off = (lean(s.x, s.z) - want) / 7;
      const v = Math.random() * 1.5 - off * off + Math.min(0, near - 13) * 0.5 + Math.min(0, gap - 16) * 0.3;
      if (v > top) {
        top = v;
        best = s;
      }
    }
    return best;
  }

  /** The first two lie opposite each other, so both teams have one just as close. */
  open(): void {
    let best = this.field.spots[0];
    let top = -1e9;
    for (const s of this.field.spots) {
      const d = Math.hypot(s.x, s.z);
      const twin = this.field.spots.some((q) => Math.hypot(q.x + s.x, q.z + s.z) < 1.5);
      const v = Math.random() * 2 - Math.abs(d - 17) * 0.5 - Math.abs(Math.abs(s.x) - 8) * 0.35 - (twin ? 0 : 50);
      if (v > top) {
        top = v;
        best = s;
      }
    }
    const twin = this.field.spots.reduce((a, q) => (Math.hypot(q.x + best.x, q.z + best.z) < Math.hypot(a.x + best.x, a.z + best.z) ? q : a));
    this.hide('chest', best);
    this.hide('chest', twin);
    this.next = 1;
  }

  /** The unearthly helper: which ones deserve a pillar of light just now? */
  static hinted(l: Chest, every: number): boolean {
    return l.state === 'buried' && l.waits > every;
  }
}
