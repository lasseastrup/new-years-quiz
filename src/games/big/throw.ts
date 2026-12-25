import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { KAST, KAST_TEKST } from '../../content/spil/kast.ts';
import { fair } from '../../engine/fair.ts';
import { pick } from '../../engine/util.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import { Trail } from '../arcade/trail.ts';
import { CourtGame, type Runner, type Solid } from './court.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KASTEKAMPEN – two against two. A throws (hold it for a harder throw, the aim
//  finds the nearest opponent by itself), B rolls away. A roll that begins
//  right before the hit CATCHES the thing, and then it comes back twice as big.
//
//  This is what the three places have in common. Each has its own court, its
//  own ammunition, and its own trouble:
//  throw-stue.ts  a pillow fight, a tiger to trip over, and a vacuum cleaner
//  throw-hav.ts   water balloons that splash, castles that melt, a gull
//  throw-skov.ts  snowballs: whoever is hit becomes a snowman
// ─────────────────────────────────────────────────────────────────────────────

export type ThrowPlace = 'stue' | 'hav' | 'skov';

/** Something in the air – or lying on the floor afterwards. */
export interface Shot {
  mesh: THREE.Object3D;
  trail: Trail;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  by: Runner;
  size: number;
  mega: boolean;
  /** Seconds in the air, and seconds it has been lying on the floor. */
  t: number;
  rest: number;
  live: boolean;
  /** For the place's own use: seconds until the next feather or drop. */
  trickle: number;
}

/** A runner's throwing arm. */
export interface Arm {
  /** Seconds until the next thing is in the hand. */
  reload: number;
  /** How long A has been held (−1 = not). */
  charge: number;
  /** The arm swings: 1 → 0. */
  swing: number;
  /** Next throw is a giant (caught, or found in a present). */
  mega: boolean;
  triple: number;
  shoes: number;
  held: THREE.Object3D;
  /** The arm's own angles. (The walking swings the arm in every frame: gliding from there, the pillow would shake whenever two frames aren't equally long.) */
  ax: number;
  az: number;
  turn: number;
  aim: Runner | null;
  /** For the computer: when it lets go, and when it may dodge again. */
  botHold: number;
  botRoll: number;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const G = 17;
const GONE = 1e6;

const SUB: Record<ThrowPlace, string> = { stue: 'Pudekamp i stuen', hav: 'Vandballoner på stranden', skov: 'Sneboldkamp i skoven' };
const ICON: Record<ThrowPlace, string> = { stue: '🪶', hav: '🎈', skov: '☃️' };
/** How far ahead the aim thinks (1 = it always hits somebody who runs straight on). */
const LEAD = 0.45;
/** So many seconds before the end, everything that's thrown is a giant. */
const GIANT_TIME = 10;

export abstract class ThrowGame extends CourtGame {
  protected readonly kind = 'throw';
  protected arms = new Map<Runner, Arm>();
  protected shots: Shot[] = [];
  private hits = 0;
  /** The height of the floor (set it in `layCourt`). */
  protected court: (x: number, z: number) => number = () => 0;
  // One thing at a time: whoever lives here, the place's own trouble, a kurvebold – and at the end everything at once.
  protected visits: number[] = [0.16, 0.48, 0.9];
  /** When this place makes trouble (at these shares of the playing time). */
  protected trouble: number[] = [0.3, 0.63];
  /** The last seconds have begun. */
  protected giants = false;
  /** What it gives, on top, to have both opponents down at the same time – and what Kurt says. */
  protected readonly both: { points: number; line: string; text: string } = { points: 1, line: KAST.both, text: KAST_TEKST.both };

  /** Which of the three it is. */
  protected get place(): ThrowPlace {
    return this.worldId === 'hav' || this.worldId === 'skov' ? this.worldId : 'stue';
  }

  // ═════════════════════════════ what each place does its own way ═════════════════════════════

  /** The court, what they hide behind, and everything else. */
  protected abstract layCourt(): void;
  /** What is thrown here, in the team's colour. */
  protected abstract ammo(r: Runner, size: number): THREE.Object3D;
  /** It bursts: on somebody (`first`), on the floor or on something in the way. Show it, `blast` those close by, and call `removeShot`. */
  protected abstract burst(s: Shot, first: Runner | null): void;
  /** Something stands in the way. */
  protected abstract hitCover(s: Shot, wall: Solid): void;
  /** Here comes trouble. */
  protected abstract makeTrouble(): void;
  /** Every frame it is in the air. */
  protected flying(_s: Shot, _dt: number): void {}
  /** It has reached the floor. */
  protected onFloor(s: Shot): void {
    this.burst(s, null);
  }
  /** What does it bump into on its way? */
  protected wallAt(s: Shot): Solid | null {
    return this.solidAt(s.pos.x, s.pos.y, s.pos.z, 0.35 * s.size);
  }
  /** The place's own things, every frame of the game. */
  protected extra(_dt: number): void {}
  /** Where the thing sits in the hand (`s` = its size just now). */
  protected holdIt(o: THREE.Object3D, s: number): void {
    o.position.set(0, -0.6 - s * 0.3, -0.03);
  }
  /** Somebody goes down. (x, z) = the way it was going. */
  protected strikeDown(o: Runner, x: number, z: number, size: number): void {
    const secs = 0.92 + size * 0.12;
    this.knock(o, x, z, 8 + size * 3, secs);
    o.safe = secs + 1.6;
  }
  /** Is it out of the fight right now? */
  protected out(r: Runner): boolean {
    return r.down > 0.12 || r.flat > 0 || r.carried;
  }
  /** Nothing can hit it at the moment. */
  protected immune(r: Runner): boolean {
    return r.safe > 0 || r.flat > 0 || r.carried;
  }
  /** Where a bot would rather go than fight. */
  protected errand(_r: Runner): THREE.Vector3 | null {
    return null;
  }

  // ═════════════════════════════ setup ═════════════════════════════

  protected describe(): ArcadeSpec {
    const p = this.place;
    return {
      title: 'Kastekampen',
      icon: ICON[p],
      sub: SUB[p],
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: 'Løb rundt' },
        { icon: 'A', text: 'Kast! Hold nede for et hårdt kast' },
        { icon: 'B', text: 'Rul væk – eller grib kastet' },
      ],
      rules: [KAST.rule1, KAST.rule2, KAST[p]],
      variant: KAST[p],
      seconds: CONFIG.games.throwSeconds,
    };
  }

  protected groundAt(x: number, z: number): number {
    return this.court(x, z);
  }

  protected build(): void {
    this.hx = 12.35;
    this.hz = 6.65;
    this.makeStage({ hx: this.hx, hz: this.hz });
    this.layCourt();
    const sx = this.hx - 3;
    this.line([[-sx, -0.6], [sx, -0.6], [-sx + 1.6, 3.6], [sx - 1.6, 3.6]]);
    for (const r of this.runners) {
      const held = this.ammo(r, 1);
      r.p.fig.arms[1].add(held);
      held.traverse((m) => {
        if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true;
      });
      this.arms.set(r, { reload: 0, charge: -1, swing: 0, mega: false, triple: 0, shoes: 0, held, ax: -0.35, az: 0.25, turn: 0, aim: null, botHold: -1, botRoll: 0 });
    }
    this.frame({ hx: this.hx + 0.3, hz: this.hz + 0.3, pitch: 23.5, fov: 41, y: 0.4, top: 0.13 });
  }

  protected readonly giftKinds = { mega: ['#dc3d94', '#ffd76a'], triple: ['#7a4fc0', '#ffe27a'], shoes: ['#3468c0', '#ffd0dc'] } as Record<string, [string, string]>;

  protected begin(): void {}

  // ═════════════════════════════ playing ═════════════════════════════

  protected speedOf(r: Runner): number {
    const a = this.arms.get(r)!;
    return this.topSpeed * (a.charge >= 0 ? 0.62 : 1) * (a.shoes > 0 ? 1.4 : 1);
  }

  protected tick(dt: number): void {
    this.moveRunners(dt);
    for (const r of this.runners) this.fight(r, dt);
    this.moveShots(dt);
    this.moveGifts(dt);
    this.extra(dt);
    const T = this.spec.seconds;
    if (this.trouble.length && this.played > this.trouble[0] * T) {
      this.trouble.shift();
      this.makeTrouble();
    }
    if (!this.giants && this.left < GIANT_TIME) {
      this.giants = true;
      this.message(KAST_TEKST.giants[this.place], 'good', 2.2, KAST_TEKST.giantsUnder);
      this.comment(KAST.giants, true);
      this.sound('fanfare', { vol: 0.7 });
      this.shake(0.4);
    }
  }

  protected idle(dt: number): void {
    super.idle(dt);
    if (this.phase === 'won') this.moveShots(dt);
  }

  private fight(r: Runner, dt: number): void {
    const a = this.arms.get(r)!;
    a.reload = Math.max(0, a.reload - dt);
    a.swing = Math.max(0, a.swing - dt / 0.3);
    a.shoes = Math.max(0, a.shoes - dt);
    if (r.bDown) {
      a.charge = -1;
      this.tumble(r);
    }
    if (!this.able(r) || this.rolling(r)) {
      a.charge = -1;
      // (from here the arm goes on when it's back on its feet)
      const arm = r.p.fig.arms[1].rotation;
      a.ax = arm.x;
      a.az = arm.z;
      a.turn = 0;
      r.aims = false;
      return;
    }
    if (this.giants && a.reload <= 0) a.mega = true;
    a.aim = this.target(r, r.aims ? a.aim : null);
    if (r.p.a && a.reload <= 0) a.charge = Math.min(1, Math.max(0, a.charge) + dt / 0.8);
    else if (a.charge >= 0) this.throwIt(r, a);
    // look at the one it's going to hit
    r.aims = (a.charge >= 0 || a.swing > 0.2) && a.aim !== null;
    if (r.aims && a.aim) {
      const to = Math.atan2(a.aim.pos.x - r.pos.x, a.aim.pos.z - r.pos.z);
      const d = Math.atan2(Math.sin(to - r.face), Math.cos(to - r.face));
      r.face += d * (1 - Math.exp(-dt * 22));
      r.p.fig.root.rotation.y = r.face;
    }
  }

  /**
   * The nearest opponent, and rather the one it runs towards than the one behind its back. (Not the one it
   * looks at: it turns to whoever it aims at.) `now` is the one it's aiming at already: it doesn't
   * hesitate between two.
   */
  protected target(r: Runner, now: Runner | null = null): Runner | null {
    const { x, y } = r.p.move;
    const way = Math.hypot(x, y) > 0.3 ? Math.atan2(x, y) : r.face;
    let best: Runner | null = null;
    let low = 1e9;
    for (const o of this.runners) {
      if (o.p.team === r.p.team || o.carried || (this.out(o) && (o.flat > 0 || o.down > 0.5 || o.down <= 0))) continue;
      const dx = o.pos.x - r.pos.x;
      const dz = o.pos.z - r.pos.z;
      const d = Math.hypot(dx, dz);
      const to = Math.atan2(dx, dz) - way;
      const turn = Math.abs(Math.atan2(Math.sin(to), Math.cos(to)));
      const s = d * (1 + turn * 0.5) * (o === now ? 0.75 : 1) + (o.safe > 0.3 ? 5 : 0);
      if (s < low) {
        low = s;
        best = o;
      }
    }
    return best;
  }

  private throwIt(r: Runner, a: Arm): void {
    const k = Math.max(0, a.charge);
    a.charge = -1;
    a.swing = 1;
    const mega = a.mega;
    a.mega = false;
    a.reload = fair.of('throwReload', r.p.team) * (mega ? 1.5 : 1);
    const n = a.triple > 0 ? 3 : 1;
    if (a.triple > 0) a.triple--;
    const from = v0.set(r.pos.x + Math.sin(r.face) * 0.9, r.pos.y + 2.5, r.pos.z + Math.cos(r.face) * 0.9);
    const speed = (mega ? 15 : 16.5) + k * 9;
    const size = mega ? 2.1 : 0.85 + k * 0.4;
    for (let i = 0; i < n; i++) {
      const to = v1.set(r.pos.x + Math.sin(r.face) * 9, r.pos.y + 1.4, r.pos.z + Math.cos(r.face) * 9);
      if (a.aim) {
        const d = Math.hypot(a.aim.pos.x - from.x, a.aim.pos.z - from.z);
        const T = d / speed;
        // it only half reckons with where they'll be: whoever keeps running is hard to hit
        to.set(a.aim.pos.x + a.aim.vel.x * T * LEAD, a.aim.pos.y + 1.5, a.aim.pos.z + a.aim.vel.z * T * LEAD);
      }
      const fan = (i - (n - 1) / 2) * 0.24;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const d = Math.max(1, Math.hypot(dx, dz));
      const T = d / speed;
      const c = Math.cos(fan);
      const s = Math.sin(fan);
      const mesh = this.ammo(r, size);
      this.plant(mesh);
      mesh.position.copy(from);
      const trail = new Trail(16, r.p.color);
      this.view.scene.add(trail.mesh);
      this.shots.push({
        mesh,
        trail,
        pos: from.clone(),
        vel: new THREE.Vector3(((dx * c + dz * s) / d) * speed, (to.y - from.y) / T + 0.5 * G * T, ((-dx * s + dz * c) / d) * speed),
        spin: new THREE.Vector3(8 + Math.random() * 5, Math.random() * 6 - 3, Math.random() * 6 - 3),
        by: r,
        size,
        mega,
        t: 0,
        rest: 0,
        live: true,
        trickle: 0,
      });
    }
    r.squashV -= 4;
    this.sound('whoosh', { vol: 0.35 + k * 0.3, pitch: (mega ? 0.7 : 1.15) - k * 0.2 + Math.random() * 0.1 });
    this.show.input.rumble(r.p.team, 0.15, 0.3 + k * 0.4, 70, r.p.slot);
  }

  protected moveShots(dt: number): void {
    for (const s of this.shots) {
      if (!s.live) {
        s.rest += dt;
        const k = Math.min(1, (9 - s.rest) * 1.5);
        if (k <= 0) {
          this.removeShot(s);
          continue;
        }
        s.mesh.scale.setScalar(s.size * Math.max(0.001, k));
        s.trail.strength = Math.max(0, 1 - s.rest * 4);
        continue;
      }
      s.t += dt;
      s.vel.y -= G * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      s.trail.add(s.pos, 0.42 * s.size);
      this.flying(s, dt);
      if (this.phase !== 'play') {
        if (s.pos.y < this.floorY(s.pos) + 0.3) this.onFloor(s);
        continue;
      }
      // a tower or a cushion in the way
      const wall = this.wallAt(s);
      if (wall) {
        this.hitCover(s, wall);
        continue;
      }
      if (this.meet(s)) continue;
      const far = Math.abs(s.pos.x) > this.hx + 7 || Math.abs(s.pos.z) > this.hz + 6;
      if (s.pos.y < this.floorY(s.pos) + 0.3 * s.size || far) this.onFloor(s);
    }
    this.shots = this.shots.filter((s) => s.rest < GONE);
  }

  /** Does it hit somebody (or do they catch it)? */
  private meet(s: Shot): boolean {
    for (const o of this.runners) {
      if (o.p.team === s.by.p.team || o.carried) continue;
      const reach = (0.62 * fair.of('throwHitbox', o.p.team) + 0.5 * s.size) * (o.down > 0 ? 0.6 : 1);
      const d = Math.hypot(o.pos.x - s.pos.x, o.pos.z - s.pos.z);
      const top = o.pos.y + o.y + (o.flat > 0 ? 0.3 : o.down > 0 ? 1 : this.rolling(o) ? 2.2 : 3.3);
      if (d > reach || s.pos.y - 0.4 * s.size > top) continue;
      if (this.rolling(o)) {
        // just in time: caught! A little too early: it flies over
        if (o.roll > 0.62) continue;
        this.catchIt(o, s);
        return true;
      }
      if (this.immune(o)) continue;
      this.hit(o, s);
      return true;
    }
    return false;
  }

  protected floorY(p: THREE.Vector3): number {
    return Math.abs(p.x) < this.hx && Math.abs(p.z) < this.hz ? this.groundAt(p.x, p.z) : 0.05;
  }

  protected removeShot(s: Shot): void {
    if (s.rest >= GONE) return;
    s.rest = GONE;
    s.live = false;
    s.mesh.removeFromParent();
    s.mesh.traverse((o) => {
      if (!o.userData.shared) (o as THREE.Mesh).geometry?.dispose();
    });
    s.trail.mesh.removeFromParent();
    s.trail.dispose();
  }

  private hit(o: Runner, s: Shot): void {
    const { state } = this.show;
    const by = s.by.p;
    this.hits++;
    const pts = s.mega ? 2 : 1;
    this.strikeDown(o, s.vel.x, s.vel.z, s.size);
    this.popAt(v0.set(o.pos.x, o.pos.y + 3.4, o.pos.z), pick(this.place === 'hav' ? KAST_TEKST.splash : KAST_TEKST.bang), '', o.p.color);
    this.popAt(v0.set(s.by.pos.x, s.by.pos.y + 4.2, s.by.pos.z), `+${pts}`, 'good');
    this.sound('thud', { vol: 1, pitch: 0.95 + Math.random() * 0.2 });
    this.sound('pop', { vol: 0.8, pitch: 0.7 });
    this.hitStop(0.07);
    this.shake(0.3 + s.size * 0.12);
    this.push(s.vel.x * 0.012, 0, s.vel.z * 0.012);
    this.show.input.rumble(o.p.team, 0.9, 0.7, 260, o.p.slot);
    this.show.input.rumble(by.team, 0.2, 0.5, 90, by.slot);
    by.fig.mood('happy', 1);
    state.count(by.member, 'hits');
    state.count(o.p.member, 'taken');
    this.burst(s, o);
    const all = this.rivals(by.team);
    if (all.length > 1 && all.every((q) => this.out(this.of(q)))) {
      const { points, line, text } = this.both;
      this.message(`${text} +${points}`, 'good', 1.4);
      this.comment(line, points > 1);
      this.slowmo(0.35, 0.6);
      this.addPoints(by.team, pts + points);
      this.onBoth(by.team);
    } else {
      this.addPoints(by.team, pts);
      if (this.hits === 1) this.comment(KAST.first);
      else if (Math.random() < 0.4) this.comment(pick([KAST.hit1, KAST.hit2, KAST.hit3, KAST.hit4]));
    }
  }
  /** Both opponents of `team` are down at the same time. */
  protected onBoth(_team: Player['team']): void {}

  /** Everybody on the other side who stands close to where it burst. */
  protected blast(s: Shot, radius: number, first: Runner | null): void {
    if (this.phase !== 'play') return;
    for (const o of this.runners) {
      if (o === first || o.p.team === s.by.p.team || this.immune(o) || this.rolling(o)) continue;
      const dx = o.pos.x - s.pos.x;
      const dz = o.pos.z - s.pos.z;
      if (Math.hypot(dx, dz) > radius) continue;
      this.strikeDown(o, dx, dz, s.size * 0.6);
      this.addPoints(s.by.p.team, 1);
      this.show.state.count(s.by.p.member, 'hits');
      this.show.state.count(o.p.member, 'taken');
      this.show.input.rumble(o.p.team, 0.6, 0.6, 200, o.p.slot);
      this.popAt(v0.set(o.pos.x, o.pos.y + 3.4, o.pos.z), '+1', 'good');
    }
  }

  private catchIt(o: Runner, s: Shot): void {
    const a = this.arms.get(o)!;
    a.mega = true;
    a.reload = 0;
    o.safe = Math.max(o.safe, 0.5);
    this.removeShot(s);
    this.popAt(v0.set(o.pos.x, o.pos.y + 3.6, o.pos.z), KAST_TEKST.catch, 'good');
    this.sound('perfect', { vol: 0.8 });
    this.glow.emit(v0.set(o.pos.x, o.pos.y + 1.6, o.pos.z), { count: 26, colors: ['#ffffff', o.p.color, '#ffe27a'], size: [0.25, 0.6], life: [0.3, 0.7], spread: 7, drag: 3 });
    this.slowmo(0.3, 0.35);
    this.show.input.rumble(o.p.team, 0.5, 1, 220, o.p.slot);
    this.show.state.count(o.p.member, 'catches');
    this.comment(pick([KAST.catch1, KAST.catch2]));
    o.p.fig.mood('happy', 1.5);
  }

  // ═════════════════════════════ presents from above ═════════════════════════════

  protected onGift(kind: string, r: Runner): string {
    const a = this.arms.get(r)!;
    const T = KAST_TEKST;
    a.reload = 0;
    if (kind === 'mega') {
      a.mega = true;
      return T.mega[this.place];
    }
    if (kind === 'triple') {
      a.triple = 3;
      return T.triple;
    }
    a.shoes = 9;
    return T.shoes[this.place];
  }

  // ═════════════════════════════ how it looks ═════════════════════════════

  protected limbs(r: Runner, dt: number): void {
    const a = this.arms.get(r)!;
    const f = r.p.fig;
    const arm = f.arms[1];
    const k = 1 - Math.exp(-dt * 26);
    let x = -0.35;
    let z = 0.25;
    let turn = 0;
    if (a.charge >= 0) {
      // winding up, over the shoulder
      x = -3.35 - a.charge * 0.35;
      z = 0.35;
      turn = -0.55 * (0.5 + a.charge * 0.5);
    } else if (a.swing > 0) {
      const t = 1 - a.swing;
      x = -3.3 + t * 2.9;
      z = 0.2;
      turn = -0.5 + t * 1.1;
    } else if (a.reload <= 0) {
      // ready: carried on the shoulder
      x = -2.75;
      z = 0.42;
    }
    a.ax += (x - a.ax) * k;
    a.az += (z - a.az) * k;
    a.turn += (turn - a.turn) * k;
    arm.rotation.x = a.ax;
    arm.rotation.z = a.az;
    f.body.rotation.y += a.turn;
    if (a.charge > 0) f.body.rotation.x -= a.charge * 0.18;
    const show = a.reload <= 0 && a.swing < 0.5;
    const size = (a.mega ? 1.5 : 0.6 + Math.max(0, a.charge) * 0.4) * (a.mega ? 1 + Math.sin(this.time * 12) * 0.05 : 1);
    const s = a.held.scale.x + ((show ? size : 0.001) - a.held.scale.x) * (1 - Math.exp(-dt * 18));
    a.held.scale.setScalar(s);
    a.held.visible = s > 0.02;
    this.holdIt(a.held, s);
    if (a.shoes > 0 && Math.hypot(r.vel.x, r.vel.z) > 4 && Math.random() < dt * 30) this.glow.emit(v0.set(r.pos.x, r.pos.y + 0.3, r.pos.z), { count: 1, colors: ['#9fe0ff', '#ffffff'], size: [0.3, 0.6], life: [0.25, 0.45], spread: 0.6, drag: 2 });
    if (a.mega && Math.random() < dt * 24) {
      a.held.getWorldPosition(v1);
      this.glow.emit(v1, { count: 1, colors: ['#ffe27a', r.p.color], size: [0.25, 0.5], life: [0.3, 0.6], spread: 1.5, drag: 1 });
    }
  }

  protected onWon(): void {
    super.onWon();
    for (const [, a] of this.arms) a.held.visible = false;
    for (const g of this.gifts) g.root.removeFromParent();
    this.gifts = [];
    for (const s of this.shots) if (!s.live) this.removeShot(s);
    this.shots = this.shots.filter((s) => s.live);
  }

  // ═════════════════════════════ the computer plays ═════════════════════════════

  protected think(p: Player, dt: number): void {
    const r = this.of(p);
    const a = this.arms.get(r)!;
    p.a = false;
    p.b = false;
    p.move.x = p.move.y = 0;
    a.botRoll = Math.max(0, a.botRoll - dt);
    if (!this.able(r)) return;
    // something is coming: roll
    for (const s of this.shots) {
      if (!s.live || s.by.p.team === p.team || a.botRoll > 0) continue;
      const dx = r.pos.x - s.pos.x;
      const dz = r.pos.z - s.pos.z;
      const v = Math.hypot(s.vel.x, s.vel.z);
      const ahead = (dx * s.vel.x + dz * s.vel.z) / v;
      const off = Math.abs(dx * s.vel.z - dz * s.vel.x) / v;
      if (ahead < 0 || ahead / v > 0.24 || off > 1.4) continue;
      a.botRoll = 1.2;
      if (Math.random() < 0.33) {
        p.move.x = -s.vel.z / v;
        p.move.y = s.vel.x / v;
        p.b = true;
        return;
      }
    }
    const foe = a.aim ?? this.target(r);
    r.goalT -= dt;
    const errand = this.errand(r);
    const gift = this.gifts.find((g) => g.y < 4 && Math.hypot(g.root.position.x - r.pos.x, g.root.position.z - r.pos.z) < 9);
    if (errand) r.goal.copy(errand);
    else if (gift) r.goal.copy(gift.root.position);
    else if (r.goalT <= 0 || Math.hypot(r.goal.x - r.pos.x, r.goal.z - r.pos.z) < 0.6) {
      r.goalT = 0.8 + Math.random() * 1.4;
      const side = foe ? Math.atan2(r.pos.x - foe.pos.x, r.pos.z - foe.pos.z) + (Math.random() - 0.5) * 1.9 : Math.random() * 6;
      const d = 6 + Math.random() * 4;
      const c = foe ? foe.pos : r.pos;
      r.goal.set(THREE.MathUtils.clamp(c.x + Math.sin(side) * d, -this.hx + 1.2, this.hx - 1.2), 0, THREE.MathUtils.clamp(c.z + Math.cos(side) * d, -this.hz + 1, this.hz - 1));
    }
    this.headFor(r, r.goal.x, r.goal.z);
    if (!foe || errand) return;
    if (a.reload <= 0) {
      if (a.botHold < 0) a.botHold = 0.35 + Math.random() * 1.8;
      a.botHold -= dt;
      if (a.botHold > 0) p.a = true;
      else a.botHold = -1;
    }
  }
}
