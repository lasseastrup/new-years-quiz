import * as THREE from 'three';
import { KAST, KAST_TEKST } from '../../content/spil/kast.ts';
import type { TeamId } from '../../config.ts';
import { TEAM_IDS, otherTeam } from '../../engine/state.ts';
import { pick } from '../../engine/util.ts';
import type { Player } from '../arcade/arcade.ts';
import { Grove } from '../worlds/skov-set.ts';
import { Puffs } from '../worlds/skov-snow.ts';
import type { Runner, Solid } from './court.ts';
import { Avalanche, Crumbs, FairyLights, Forts, LoadedTree, SnowSuit, branches, runway, snowball } from './snow.ts';
import { ThrowGame, type Shot } from './throw.ts';
import { Footprints, Tracks } from './tracks.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KASTEKAMPEN I SKOVEN – snowballs. Whoever is hit becomes a snowman: it can
//  only hop and shake itself, until the partner touches it. Both snowmen at the
//  same time costs three points. The spruces have far too much snow on them,
//  the forts lose a block per hit, and down the hill comes something very big.
// ─────────────────────────────────────────────────────────────────────────────

interface Frost {
  suit: SnowSuit;
  /** Seconds left as a snowman (0 = free), and how long it has been one. */
  left: number;
  t: number;
  /** Seconds until it can hop again. */
  hop: number;
  /** Seconds until the next cloud of breath. */
  breath: number;
  hinted: boolean;
}

interface Rider {
  r: Runner;
  /** How far round the ball it hangs. */
  a: number;
  /** How it sits in the ball (in the ball's own space). */
  at: THREE.Vector3;
  turn: THREE.Quaternion;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const q0 = new THREE.Quaternion();
const m0 = new THREE.Matrix4();
/** Seconds as a snowman if nobody helps, and when there's nobody who could. */
const THAW = 6;
const ALONE = 2.4;
/** Each push of a button shakes off this much. */
const SHAKE = 0.36;
/** The big one: seconds of warning, seconds in the air before it lands, how fast it rolls. */
const WARN = 1.7;
const FALL = 0.95;
const ROLL = 8.6;

export class SnowballGame extends ThrowGame {
  protected readonly both = { points: 3, line: KAST.wipe, text: KAST_TEKST.wipe };
  private tracks!: Tracks;
  private feet!: Footprints;
  private crumbs!: Crumbs;
  private puffs!: Puffs;
  private lights!: FairyLights;
  private forts!: Forts;
  private fortT = 0;
  private trees: LoadedTree[] = [];
  private frost = new Map<Runner, Frost>();
  /** Seconds both of a team have been snowmen. */
  private lost: Record<TeamId, number> = { kids: 0, adults: 0 };
  private big!: Avalanche;
  private lane!: ReturnType<typeof runway>;
  private rush = { on: false, t: 0, way: 1, z: 0, prey: null as Runner | null, riders: [] as Rider[], n: 0, thud: 0 };
  /** What the computer's players have seen coming. */
  private alert = new Map<Runner, boolean>();

  // ═════════════════════════════ the court ═════════════════════════════

  protected layCourt(): void {
    const { mats } = this.land;
    const grove = Grove.of(mats);
    this.court = () => 0.02;
    // a snowman that bursts is one white cloud at first
    this.paparazzi.later.saves = 0.5;
    this.tracks = new Tracks(this.show.stage.renderer, { w: this.hx * 2 + 5, h: this.hz * 2 + 5, look: 'snow', depth: 0.34, heal: 34 });
    this.tracks.attach(grove.ground);
    this.feet = new Footprints(this.tracks, { stride: 1.05, foot: 0.21, deep: 0.6 });
    this.crumbs = new Crumbs(mats, 340, () => 0);
    this.plant(this.crumbs.mesh);
    this.puffs = new Puffs(150, '#b9ccf6');
    this.puffs.floor = 0;
    this.view.scene.add(this.puffs.mesh);
    this.lights = new FairyLights(mats, this.hx + 0.45, this.hz + 0.45, () => 0);
    this.plant(this.lights.root);

    // two walls of snow blocks in front, two spruces at the back
    this.forts = new Forts(mats, [{ x: -5.5, z: 2.5, rot: 0.3 }, { x: 5.5, z: 2.5, rot: -0.3 }], () => 0, this.solids);
    this.plant(this.forts.mesh);
    const needles = branches();
    for (const [x, z, seed] of [[-6.8, -2.7, 4], [6.8, -2.7, 9]]) {
      const t = new LoadedTree(mats, seed, x, 0, z, needles);
      this.plant(t.root);
      this.solids.push(t.solid);
      this.trees.push(t);
    }
    this.big = new Avalanche(mats);
    this.plant(this.big.root);
    this.lane = runway(this.hx * 2 + 3, 4.7);
    this.lane.position.y = 0.09;
    this.view.scene.add(this.lane);
  }

  protected build(): void {
    super.build();
    for (const r of this.runners) {
      const suit = new SnowSuit(this.land.mats, r.p.color);
      this.plant(suit.root, r.p.fig.body);
      this.frost.set(r, { suit, left: 0, t: 0, hop: 0, breath: Math.random() * 2, hinted: false });
    }
  }

  protected ammo(_r: Runner, size: number): THREE.Object3D {
    const m = snowball(this.land.mats, size > 1.6);
    m.scale.setScalar(size);
    return m;
  }
  protected holdIt(o: THREE.Object3D, s: number): void {
    o.position.set(0, -0.58 - s * 0.32, -0.02);
  }

  // ═════════════════════════════ snowmen ═════════════════════════════

  private partner(r: Runner): Runner | undefined {
    return this.runners.find((o) => o !== r && o.p.team === r.p.team);
  }
  private icy(r: Runner): boolean {
    return (this.frost.get(r)?.left ?? 0) > 0;
  }
  protected able(r: Runner): boolean {
    return super.able(r) && !this.icy(r);
  }
  protected out(r: Runner): boolean {
    return super.out(r) || this.icy(r);
  }
  protected immune(r: Runner): boolean {
    return super.immune(r) || this.icy(r);
  }

  protected strikeDown(o: Runner, x: number, z: number, size: number): void {
    this.freeze(o, x, z, 5 + size * 2.5);
    if (Math.random() < 0.5) this.comment(pick([KAST.frozen1, KAST.frozen2]));
  }

  /** Whoop: a snowman. It slides on in the direction (x, z). */
  private freeze(r: Runner, x: number, z: number, power = 6): void {
    const f = this.frost.get(r)!;
    if (f.left > 0) {
      f.suit.shake();
      return;
    }
    const d = Math.hypot(x, z) || 1;
    r.vel.set((x / d) * power, 0, (z / d) * power);
    r.vy = Math.max(r.vy, 4.5);
    r.y = Math.max(r.y, 0.01);
    r.roll = -1;
    r.down = 0;
    r.safe = 0;
    r.squashV += 6;
    f.left = this.partner(r) ? THAW : ALONE;
    f.t = 0;
    f.hop = 0.5;
    f.suit.on();
    const { fig } = r.p;
    for (const l of [...fig.arms, ...fig.legs]) l.visible = false;
    fig.play(null);
    fig.mood('wow', 1.2);
    v0.set(r.pos.x, r.y + 1.4, r.pos.z);
    this.crumbs.burst(v0, 16, 5.5, 0.22);
    this.puffs.cloud(v0, 9, 0.75);
    this.sound('squish', { vol: 0.9, pitch: 0.7 });
    if (!f.hinted) {
      f.hinted = true;
      this.popAt(v0.set(r.pos.x, 5.2, r.pos.z), KAST_TEKST.shake, 'info');
    }
  }

  /** Free again – by a friend, or because it shook hard enough. */
  private thaw(r: Runner, by: Runner | null = null): void {
    const f = this.frost.get(r)!;
    if (f.left <= 0) return;
    this.bare(r);
    r.safe = 2;
    r.vy = 6;
    r.y = Math.max(0.01, r.y);
    r.squashV -= 9;
    v0.set(r.pos.x, r.y + 1.7, r.pos.z);
    this.crumbs.burst(v0, 30, 8, 0.27);
    this.puffs.cloud(v0, 12, 0.95);
    this.sound('crunch', { vol: 0.8, pitch: 1.1 });
    this.sound('pop', { vol: 0.7, pitch: 0.8 });
    this.show.input.rumble(r.p.team, 0.5, 0.9, 180, r.p.slot);
    r.p.fig.mood('happy', 1.4);
    if (!by) return;
    this.popAt(v0.set(r.pos.x, 5, r.pos.z), KAST_TEKST.free, 'good');
    this.sound('perfect', { vol: 0.6, pitch: 1.2 });
    this.glow.emit(v0.setY(2), { count: 18, colors: ['#ffffff', '#ffe27a', r.p.color], size: [0.2, 0.5], life: [0.3, 0.7], spread: 6, drag: 3 });
    by.p.fig.mood('happy', 1);
    this.show.state.count(by.p.member, 'saves');
    if (Math.random() < 0.4) this.comment(KAST.thaw);
  }
  private bare(r: Runner): void {
    const f = this.frost.get(r)!;
    f.left = 0;
    f.suit.off();
    for (const l of [...r.p.fig.arms, ...r.p.fig.legs]) l.visible = true;
  }

  private snowmen(dt: number): void {
    for (const r of this.runners) {
      const f = this.frost.get(r)!;
      if (f.left <= 0) continue;
      // the partner gets a moment to come and help
      const pal = this.partner(r);
      if (f.t < 0.06 && f.t + dt >= 0.06 && pal && !this.immune(pal)) pal.safe = 0.9;
      f.t += dt;
      f.left -= dt;
      f.hop -= dt;
      if (r.carried) {
        f.left = Math.max(f.left, 1);
        continue;
      }
      // hop, hop
      const m = r.p.move;
      const k = Math.hypot(m.x, m.y);
      if (r.y <= 0 && f.hop <= 0 && k > 0.3) {
        r.vel.set((m.x / k) * 3.6, 0, (m.y / k) * 3.6);
        r.face = Math.atan2(m.x, m.y);
        r.vy = 4.9;
        r.y = 0.01;
        f.hop = 0.52;
        r.squashV -= 3;
        this.tracks.crater(r.pos.x, r.pos.z, 0.6, 0.55);
        this.sound('bump', { vol: 0.3, pitch: 1.5 });
      }
      // shake!
      if (r.aDown || r.bDown) {
        f.left -= SHAKE;
        f.suit.shake();
        r.p.fig.mood('effort', 0.5);
        this.crumbs.burst(v0.set(r.pos.x, r.y + 1.6, r.pos.z), 5, 4.5, 0.14);
        this.sound('crunch', { vol: 0.35, pitch: 1.5 + Math.random() * 0.4 });
        this.show.input.rumble(r.p.team, 0.2, 0.5, 60, r.p.slot);
      }
      if (pal && f.t > 0.35 && this.able(pal) && Math.hypot(pal.pos.x - r.pos.x, pal.pos.z - r.pos.z) < 2.15) this.thaw(r, pal);
      else if (f.left <= 0) {
        f.left = 0.001;
        this.thaw(r);
      }
    }
    // nobody left to help: they all get out by themselves after a moment
    for (const t of TEAM_IDS) {
      const mine = this.runners.filter((r) => r.p.team === t);
      if (mine.length < 2 || !mine.every((r) => this.icy(r) && !r.carried)) {
        this.lost[t] = 0;
        continue;
      }
      this.lost[t] += dt;
      if (this.lost[t] > 1.2) for (const r of mine) this.thaw(r);
    }
  }

  // ═════════════════════════════ snowballs ═════════════════════════════

  protected flying(s: Shot, dt: number): void {
    s.trickle -= dt;
    if (s.trickle > 0) return;
    s.trickle = s.mega ? 0.035 : 0.06;
    this.puffs.emit({ at: s.pos, vel: v1.copy(s.vel).multiplyScalar(0.12), size: 0.22 * s.size, grow: 2.4, life: 0.5, alpha: 0.4, fall: 1 });
    if (s.mega) this.crumbs.burst(s.pos, 1, 1.5, 0.13);
  }

  protected burst(s: Shot, first: Runner | null): void {
    const { mega, pos } = s;
    const low = pos.y < 1.2;
    v1.set(s.vel.x, Math.max(0, s.vel.y), s.vel.z);
    this.crumbs.burst(pos, mega ? 38 : 11, mega ? 9 : 5, mega ? 0.36 : 0.2, v1);
    this.puffs.cloud(pos, mega ? 17 : 7, mega ? 1.15 : 0.55 + s.size * 0.12);
    if (low) this.tracks.crater(pos.x, pos.z, mega ? 1.7 : 0.45 + s.size * 0.18, mega ? 1 : 0.75);
    this.sound('crunch', { vol: mega ? 0.9 : 0.45, pitch: mega ? 0.6 : 1 + Math.random() * 0.25 });
    if (mega) {
      this.sound('boom', { vol: 0.35, pitch: 1.2 });
      this.shake(0.7);
      this.blast(s, 2.9, first);
      for (const c of this.forts.columns) if (Math.hypot(c.solid.x - pos.x, c.solid.z - pos.z) < 1.9) this.chip(c.solid);
    }
    this.removeShot(s);
  }

  /** A snowman of the others' stops what's thrown at it. */
  protected wallAt(s: Shot): Solid | null {
    for (const o of this.runners)
      if (o.p.team !== s.by.p.team && this.icy(o) && !o.carried && s.pos.y < o.y + 3.2 && Math.hypot(o.pos.x - s.pos.x, o.pos.z - s.pos.z) < 1 + s.size * 0.4) return { x: o.pos.x, z: o.pos.z, r: 1, h: 3, data: o };
    for (const t of this.trees) if (t.holds(s.pos, s.size)) return t.solid;
    return super.wallAt(s);
  }

  protected hitCover(s: Shot, wall: Solid): void {
    const { data } = wall;
    const by = s.by;
    const big = s.mega;
    this.burst(s, null);
    if (data instanceof LoadedTree) {
      this.sound('thud', { vol: 0.5, pitch: 0.8 });
      if (data.hit()) this.unload(data, by);
    } else if (this.forts.columns.some((c) => c.solid === wall)) {
      if (!big) this.chip(wall);
    } else {
      const o = data as Runner;
      this.frost.get(o)?.suit.shake();
      o.vel.x += s.vel.x * 0.12;
      o.vel.z += s.vel.z * 0.12;
    }
  }

  private chip(solid: Solid): void {
    const c = this.forts.columns.find((q) => q.solid === solid);
    const at = c && this.forts.knock(c);
    if (!at) return;
    this.crumbs.burst(at, 13, 5.5, 0.3);
    this.puffs.cloud(at, 6, 0.6);
    this.sound('thud', { vol: 0.5, pitch: 0.75 + Math.random() * 0.2 });
    if (this.forts.ruined && this.fortT <= 0) this.fortT = 7;
  }

  /** The whole load comes down – on whoever stands there. */
  private unload(t: LoadedTree, by: Runner | null): void {
    const { x, z } = t.root.position;
    for (let i = 0; i < 6; i++) {
      const a = (i / 6) * Math.PI * 2;
      v0.set(x + Math.cos(a) * 1.1, 1.4 + (i % 3) * 1.1, z + Math.sin(a) * 1.1);
      this.crumbs.burst(v0, 9, 2.6, 0.34, undefined, 0.2);
      this.puffs.cloud(v0, 4, 0.8, { up: 0.4 });
    }
    this.puffs.cloud(v0.set(x, 0.3, z), 16, 1.2, { up: 0.5, life: 1.2 });
    this.tracks.crater(x, z, 2.4, 0.7);
    this.sound('squish', { vol: 1, pitch: 0.45 });
    this.sound('boom', { vol: 0.3, pitch: 0.7 });
    this.shake(0.45);
    if (this.phase !== 'play') return;
    let n = 0;
    for (const o of this.runners) {
      if (this.immune(o) || Math.hypot(o.pos.x - x, o.pos.z - z) > 2.7) continue;
      n++;
      this.freeze(o, o.pos.x - x || 0.1, o.pos.z - z, 3);
      this.popAt(v0.set(o.pos.x, 4.2, o.pos.z), KAST_TEKST.frozen, '', o.p.color);
      this.show.input.rumble(o.p.team, 1, 0.6, 320, o.p.slot);
      this.show.state.count(o.p.member, 'taken');
      if (!by || by.p.team === o.p.team) continue;
      this.addPoints(by.p.team, 1);
      this.show.state.count(by.p.member, 'hits');
      this.popAt(v0.set(by.pos.x, 4.2, by.pos.z), '+1', 'good');
    }
    if (n) this.comment(KAST.tree, true);
  }

  // ═════════════════════════════ the big one ═════════════════════════════

  protected makeTrouble(): void {
    const g = this.rush;
    if (g.on) return;
    const { kids, adults } = this.score;
    const lead = kids > adults ? 'kids' : adults > kids ? 'adults' : pick(['kids', 'adults'] as const);
    g.on = true;
    g.t = 0;
    g.thud = 0;
    g.prey = pick(this.runners.filter((r) => r.p.team === lead));
    // from the side that's furthest away
    g.way = g.prey.pos.x > 0 ? 1 : -1;
    g.z = THREE.MathUtils.clamp(g.prey.pos.z, -this.hz + 2.3, this.hz - 2.3);
    g.riders = [];
    this.lane.material.uniforms.uWay.value = g.way;
    for (const r of this.runners) this.alert.set(r, Math.random() < 0.62);
    this.message(KAST_TEKST.roll, 'warn', 1.8);
    this.comment(KAST.roll, true);
    this.sound('growl', { vol: 0.7, pitch: 0.5 });
  }

  private avalanche(dt: number): void {
    const g = this.rush;
    const u = this.lane.material.uniforms;
    if (!g.on) return;
    const { big } = this;
    g.t += dt;
    u.uTime.value += dt;
    // the hill rumbles
    g.thud -= dt;
    if (g.t < WARN + FALL && g.thud <= 0) {
      g.thud = 0.42 - g.t * 0.08;
      this.shake(0.12 + g.t * 0.07);
      this.sound('thud', { vol: 0.25 + g.t * 0.2, pitch: 0.42 });
      for (const r of this.runners) this.show.input.rumble(r.p.team, 0.15 + g.t * 0.1, 0, 110, r.p.slot);
    }
    if (g.t < WARN && g.prey) {
      const to = THREE.MathUtils.clamp(g.prey.pos.z, -this.hz + 2.3, this.hz - 2.3);
      g.z += (to - g.z) * (1 - Math.exp(-dt * 2.4));
    }
    const rolling = g.t > WARN + FALL;
    u.uK.value = THREE.MathUtils.clamp(rolling ? 1 - (g.t - WARN - FALL) * 0.9 : g.t * 3, 0, 1);
    this.lane.position.z = g.z;
    const from = -g.way * (this.hx - 0.6);
    if (!rolling) {
      const k = (g.t - WARN + 0.25) / (FALL + 0.25);
      big.root.visible = k > 0;
      if (k <= 0) return;
      // down the hill in one great leap, over everything that stands there
      big.r = 1.75;
      big.pos.set(from - g.way * 17 * (1 - k), 0, g.z);
      big.roll(0, dt, 0);
      big.root.position.y = big.pos.y = 1.58 + 11 * (1 - k * k) * (1 - k * 0.25);
      big.ball.rotateZ(-g.way * dt * 5);
      if (g.t + dt > WARN + FALL) {
        this.shake(1);
        this.sound('boom', { vol: 0.8, pitch: 0.7 });
        this.sound('crunch', { vol: 1, pitch: 0.45 });
        this.puffs.cloud(v0.set(from, 0.3, g.z), 20, 1.5);
        this.crumbs.burst(v0.set(from, 0.6, g.z), 30, 9, 0.36);
        this.tracks.crater(from, g.z, 2.2, 1);
      }
      return;
    }
    // it gets bigger and bigger, and leans a little towards people
    const s = (g.t - WARN - FALL) * ROLL;
    const x0 = big.pos.x;
    const z0 = big.pos.z;
    const near = this.runners.filter((r) => !r.carried && !this.immune(r) && (r.pos.x - x0) * g.way > 0).sort((a, b) => Math.abs(a.pos.z - z0) - Math.abs(b.pos.z - z0))[0];
    if (near) g.z += THREE.MathUtils.clamp(near.pos.z - g.z, -1, 1) * dt * 1.5;
    g.z = THREE.MathUtils.clamp(g.z, -this.hz + 1.9, this.hz - 1.9);
    big.r = 1.75 + Math.min(1, s / 20) * 1.05;
    big.pos.z = g.z;
    big.roll(g.way * ROLL * dt, dt, 0);
    this.tracks.press(x0, z0, big.pos.x, big.pos.z, big.r * 0.62, 1);
    if (Math.random() < dt * 34) {
      const side = Math.random() < 0.5 ? -1 : 1;
      this.puffs.emit({ at: v0.set(big.pos.x + g.way * big.r * 0.5, 0.35, big.pos.z + side * big.r * 0.7), vel: v1.set(g.way * 3, 2 + Math.random() * 2, side * 4), size: 0.55, grow: 2.6, life: 0.8, alpha: 0.7, fall: 1.5 });
      this.crumbs.burst(v0, 2, 5, 0.2, v1.set(g.way * 8, 5, side * 5));
    }
    if (Math.random() < dt * 8) this.sound('crunch', { vol: 0.35, pitch: 0.5 + Math.random() * 0.2 });
    this.shake(dt * 1.5);
    // through forts and trees
    for (const c of this.forts.columns) {
      if (c.solid.off || Math.hypot(c.solid.x - big.pos.x, c.solid.z - big.pos.z) > big.r * 0.85) continue;
      for (let i = 0; i < 3; i++) this.chip(c.solid);
    }
    for (const t of this.trees) if (t.loaded && Math.hypot(t.root.position.x - big.pos.x, t.root.position.z - big.pos.z) < big.r + 1.3 && t.hit()) this.unload(t, null);
    // … and along with it goes everybody who didn't run
    for (const r of this.runners) {
      if (r.carried) continue;
      const dx = r.pos.x - big.pos.x;
      const dz = r.pos.z - big.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > big.r * 0.86 + 0.45) continue;
      if (r.safe > 0 || r.flat > 0) {
        // (this one is untouchable just now: pushed aside)
        r.pos.z += Math.sign(dz || 1) * dt * 14;
        continue;
      }
      this.board(r);
    }
    this.ride(dt);
    if (Math.abs(big.pos.x - from) > this.hx * 2 - 3.2) this.crash();
  }

  /** Rolled up. */
  private board(r: Runner): void {
    const g = this.rush;
    const { big } = this;
    this.bare(r);
    this.pickUp(r);
    // on the side that can be seen, and not on top of the others
    const i = g.riders.length;
    let a: number;
    if (i) a = g.riders[0].a + [Math.PI, Math.PI / 2, -Math.PI / 2][(i - 1) % 3];
    else {
      v0.set(g.way, 0, 0).applyQuaternion(q0.copy(big.ball.quaternion).invert());
      a = Math.atan2(v0.y, v0.x);
    }
    const out = new THREE.Vector3(Math.cos(a), Math.sin(a), 0.72).normalize();
    const up = new THREE.Vector3(-Math.sin(a), Math.cos(a), 0);
    const turn = new THREE.Quaternion().setFromRotationMatrix(m0.makeBasis(new THREE.Vector3().crossVectors(up, out), up, out));
    g.riders.push({ r, a, at: out, turn });
    r.p.fig.mood('scream', 3);
    this.popAt(v0.set(r.pos.x, 5, r.pos.z), 'AAAH!', '', r.p.color);
    this.sound('squish', { vol: 1, pitch: 0.6 });
    this.sound('squeak', { vol: 0.8, pitch: 0.7 + Math.random() * 0.5 });
    this.crumbs.burst(v0.set(r.pos.x, 1.5, r.pos.z), 14, 6, 0.24);
    this.show.input.rumble(r.p.team, 1, 1, 500, r.p.slot);
    this.hitStop(0.05);
  }

  private ride(dt: number): void {
    const { big } = this;
    const t = this.time;
    this.rush.riders.forEach(({ r, at, turn }, i) => {
      const { fig } = r.p;
      const S = this.size;
      q0.copy(big.ball.quaternion).multiply(turn);
      v0.copy(at).applyQuaternion(big.ball.quaternion).multiplyScalar(big.r * 0.92 + 0.1);
      v1.set(0, -1.05 * S, 0).applyQuaternion(q0);
      fig.root.position.copy(big.pos).add(v0).add(v1);
      fig.root.quaternion.copy(q0);
      const w = (k: number) => Math.sin(t * 19 + k + i);
      fig.pose({ a0: [-0.4 + w(0) * 0.5, 1.9 + w(1) * 0.4], a1: [-0.4 + w(2) * 0.5, 1.9 + w(3) * 0.4], l0: [w(4) * 0.5, 0.5], l1: [w(5) * 0.5, 0.5] }, 1 - Math.exp(-dt * 30));
      r.pos.set(big.pos.x + (i - (this.rush.riders.length - 1) / 2) * 1.8, big.r * 2 - 3.6 * 1.2 + 0.6, big.pos.z);
    });
  }

  /** Into the snowdrift: everybody falls out – as snowmen. */
  private crash(): void {
    const g = this.rush;
    const { big } = this;
    const { x, z } = big.pos;
    big.root.visible = false;
    g.on = false;
    this.lane.material.uniforms.uK.value = 0;
    for (let i = 0; i < 4; i++) {
      v0.set(x + (Math.random() - 0.5) * 2, 0.8 + i * 1.1, z + (Math.random() - 0.5) * 2.4);
      this.crumbs.burst(v0, 26, 11, 0.42, v1.set(g.way * 4, 3, 0));
      this.puffs.cloud(v0, 11, 1.7, { life: 1.3 });
    }
    this.tracks.crater(x, z, 2.6, 1);
    this.shake(1.3);
    this.sound('boom', { vol: 0.9, pitch: 0.75 });
    this.sound('crunch', { vol: 1, pitch: 0.4 });
    const taken = g.riders;
    g.riders = [];
    this.atOnce(() => taken.forEach(({ r }, i) => {
      const a = (i / Math.max(1, taken.length)) * Math.PI * 2 + 0.6;
      const [px, pz] = [THREE.MathUtils.clamp(x - g.way * (1.2 + Math.cos(a) * 1.6), -this.hx + 1, this.hx - 1), THREE.MathUtils.clamp(z + Math.sin(a) * 2, -this.hz + 1, this.hz - 1)];
      this.drop(r, px, pz, 2.6, 6);
      if (this.phase !== 'play') return;
      this.freeze(r, -g.way * 1, Math.sin(a), 7);
      const to = otherTeam(r.p.team);
      this.addPoints(to, 1);
      this.popAt(v0.set(px, 5, pz), KAST_TEKST.frozen, '', r.p.color);
      this.show.state.count(r.p.member, 'taken');
      this.show.input.rumble(r.p.team, 1, 1, 420, r.p.slot);
    }));
    if (taken.length) {
      this.slowmo(0.35, 0.6);
      this.comment(KAST.rolled, true);
    }
    // the storm has brought new snow for the forts
    this.fortT = 3.5;
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  protected extra(dt: number): void {
    this.snowmen(dt);
    this.avalanche(dt);
    if (this.fortT > 0) {
      this.fortT -= dt;
      if (this.fortT <= 0) {
        this.forts.rebuild();
        for (const x of [-5.5, 5.5]) this.puffs.cloud(v0.set(x, 0.4, 2.5), 12, 1, { up: 0.7 });
        this.sound('swoosh-up', { vol: 0.4, pitch: 0.6 });
      }
    }
    for (const r of this.runners) {
      const v = Math.hypot(r.vel.x, r.vel.z);
      const icy = this.icy(r);
      const heavy = r.down > 0 && r.y <= 0.05 ? 0.6 : this.rolling(r) ? 0.46 : icy ? 0.55 : 0;
      const on = r.y <= 0.05 && !r.carried && r.flat <= 0 && v > 0.6;
      if (this.feet.step(r, r.pos.x, r.pos.z, r.vel.x, r.vel.z, on, heavy) && v > 5.5) {
        // a little powder from every quick step
        this.puffs.emit({ at: v0.set(r.pos.x, 0.2, r.pos.z), vel: v1.set(-r.vel.x * 0.2, 1.1, -r.vel.z * 0.2), size: 0.26, grow: 2.6, life: 0.5, alpha: 0.5, fall: 1 });
      }
      if (heavy > 0 && on && v > 5 && Math.random() < dt * 40) this.puffs.emit({ at: v0.set(r.pos.x, 0.25, r.pos.z), vel: v1.set(r.vel.x * 0.3, 2.4, r.vel.z * 0.3), size: 0.42, grow: 2.6, life: 0.6, alpha: 0.6, fall: 1 });
    }
  }

  protected idle(dt: number): void {
    super.idle(dt);
    if (!this.tracks) return;
    this.tracks.update(dt);
    this.crumbs.update(dt);
    this.puffs.update(dt);
    this.forts.update(dt);
    this.lights.update(this.time, this.phase === 'won' || this.giants);
    for (const t of this.trees)
      if (t.update(dt, this.time)) {
        this.puffs.cloud(v0.set(t.root.position.x, 3, t.root.position.z), 8, 0.7, { up: 0.4 });
        this.sound('swoosh-up', { vol: 0.25, pitch: 0.7 });
      }
    for (const r of this.runners) {
      const f = this.frost.get(r)!;
      f.suit.update(dt, this.time);
      // it's cold out here: everybody's breath can be seen
      f.breath -= dt * (1 + Math.hypot(r.vel.x, r.vel.z) * 0.12);
      if (f.breath > 0 || r.carried || r.down > 0 || r.flat > 0) continue;
      f.breath = 1.7 + Math.random() * 0.8;
      r.p.fig.head.getWorldPosition(v0);
      const a = r.p.fig.root.rotation.y;
      this.puffs.emit({ at: v0.set(v0.x + Math.sin(a) * 0.75, v0.y + 0.42, v0.z + Math.cos(a) * 0.75), vel: v1.set(Math.sin(a) * 1.3 + r.vel.x * 0.4, 0.5, Math.cos(a) * 1.3 + r.vel.z * 0.4), size: 0.17, grow: 3.2, life: 1.1, alpha: 0.42, fall: -0.3 });
    }
  }

  protected limbs(r: Runner, dt: number): void {
    super.limbs(r, dt);
    if (this.icy(r)) this.arms.get(r)!.held.visible = false;
  }

  /** Børge has hit somebody with one of his. */
  protected onStruck(p: Player, _at: THREE.Vector3): void {
    const r = this.of(p);
    if (this.immune(r)) return;
    this.freeze(r, (Math.random() - 0.5) * 2, 1, 4);
    this.popAt(v0.set(r.pos.x, 4.4, r.pos.z), KAST_TEKST.frozen, '', p.color);
    this.show.input.rumble(p.team, 1, 1, 400, p.slot);
    this.show.state.count(p.member, 'flat');
  }

  protected onStrike(at: THREE.Vector3, reach: number): void {
    this.crumbs.burst(v0.copy(at).setY(0.6), 46, 10, 0.42);
    this.puffs.cloud(v0, 18, 1.5);
    this.tracks.crater(at.x, at.z, reach * 0.8, 1);
    for (const c of this.forts.columns) if (Math.hypot(c.solid.x - at.x, c.solid.z - at.z) < reach) for (let i = 0; i < 3; i++) this.chip(c.solid);
    for (const t of this.trees) if (Math.hypot(t.root.position.x - at.x, t.root.position.z - at.z) < reach + 2 && t.hit()) this.unload(t, null);
  }

  protected onWon(): void {
    const g = this.rush;
    for (const { r } of g.riders) this.drop(r, r.pos.x, r.pos.z);
    g.riders = [];
    g.on = false;
    this.big.root.visible = false;
    this.lane.material.uniforms.uK.value = 0;
    super.onWon();
    for (const r of this.runners) this.bare(r);
    this.forts.mesh.visible = false;
  }

  exit(): void {
    super.exit();
    this.tracks?.dispose();
  }

  // ═════════════════════════════ the computer plays ═════════════════════════════

  protected errand(r: Runner): THREE.Vector3 | null {
    const g = this.rush;
    if (g.on && this.alert.get(r) && Math.abs(r.pos.z - g.z) < 3.6) return v1.set(r.pos.x, 0, g.z + (g.z > 0 ? -1 : 1) * 5.5);
    const mate = this.partner(r);
    return mate && this.icy(mate) && !mate.carried && this.frost.get(mate)!.t > 0.5 ? mate.pos : null;
  }

  protected think(p: Player, dt: number): void {
    const r = this.of(p);
    if (!this.icy(r)) {
      super.think(p, dt);
      return;
    }
    // shake, and hop towards the partner
    p.b = false;
    p.a = Math.sin(this.time * 15 + p.index * 2) > 0.4;
    const to = (this.partner(r) ?? r).pos;
    const d = Math.hypot(to.x - r.pos.x, to.z - r.pos.z);
    p.move.x = d > 1 ? (to.x - r.pos.x) / d : 0;
    p.move.y = d > 1 ? (to.z - r.pos.z) / d : 0;
  }
}
