import * as THREE from 'three';
import { ease } from '../../engine/util.ts';
import type { Player } from '../arcade/arcade.ts';
import { clampField, HALF, type Runner } from './field.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The four on foot in front of KEDEZILLA: they run, jump and throw. Whoever is
//  hit loses their colours and falls asleep, until a friend touches them (or
//  they've hammered themselves awake).
// ─────────────────────────────────────────────────────────────────────────────

/** How fast they run. */
export const TOP = 10.5;
const JUMP = 13.6;
const FALL = 34;
const SLEEP = 9;
/** Everybody's own colour of paint: the kids' first, the parents' first, the kids' second, the parents' second. */
export const PAINTS = ['#ff8a00', '#1f7bff', '#ff3d9a', '#17c964'];
/** How big the family is here. */
export const BIG = 1.75;

const v = new THREE.Vector3();
const { clamp, damp } = THREE.MathUtils;

export interface CrewEvents {
  /** Somebody throws, from here. */
  onThrow(r: Runner, from: THREE.Vector3, big: boolean): void;
  onAsleep(r: Runner): void;
  /** Awake again: by a friend, or all alone (null). */
  onAwake(r: Runner, by: Runner | null): void;
  onJump(r: Runner): void;
  onLand(r: Runner): void;
  /** Nobody is awake any more. */
  onAllAsleep(): void;
}

export class Crew {
  readonly list: Runner[];
  /** Nobody can be hit (a scene is playing). */
  peace = false;
  /** Which way they're turned when they stand still (null = towards the monster). */
  facing: number | null = null;
  private swing = new Map<Runner, number>();
  private step = new Map<Runner, number>();
  private held = new Map<Runner, number>();

  constructor(
    players: Player[],
    private ev: CrewEvents,
  ) {
    this.list = players.map((p) => {
      const css = PAINTS[p.index];
      const r: Runner = {
        p,
        css,
        color: new THREE.Color(css),
        pos: new THREE.Vector3([-9, 9, -3.6, 3.6][p.index], 0, 14 + (p.index > 1 ? 2.5 : 0)),
        vel: new THREE.Vector3(),
        asleep: 0,
        safe: 0,
        reload: 0,
        supers: 0,
        drowsy: 0,
        down: 0,
        spin: 0,
        land: 0,
        goal: null,
      };
      this.dress(r);
      return r;
    });
  }
  /** As big as they are here, with a ring in their colour of paint. */
  private dress(r: Runner): void {
    const { fig } = r.p;
    fig.root.scale.setScalar(BIG);
    fig.root.rotation.set(0, Math.PI, 0);
    fig.ring.visible = true;
    fig.ring.material.color.set(r.css);
  }
  /** Somebody else has got this place (`r.p` knows who): they come from over there, wide awake. */
  seat(r: Runner, from: THREE.Vector3): void {
    r.pos.copy(from);
    r.vel.set(0, 0, 0);
    r.asleep = r.safe = r.reload = r.supers = r.drowsy = r.down = r.spin = r.land = 0;
    this.swing.set(r, 0);
    const turn = r.p.fig.root.rotation.y;
    this.dress(r);
    r.p.fig.root.rotation.y = turn;
  }
  /** An arm goes up: a clap in somebody's hand. */
  five(r: Runner): void {
    this.swing.set(r, 0.001);
  }

  of(p: Player): Runner {
    return this.list[this.list.findIndex((r) => r.p === p)];
  }
  get awake(): Runner[] {
    return this.list.filter((r) => r.asleep <= 0);
  }

  /** Something hit them: they fly a little, and fall asleep. */
  strike = (r: Runner, from: THREE.Vector3, power = 1): void => {
    if (this.peace || r.asleep > 0 || r.safe > 0) return;
    r.asleep = SLEEP;
    r.drowsy = 0;
    r.down = power > 0 ? 0.7 : 0;
    if (power > 0) {
      v.subVectors(r.pos, from).setY(0);
      if (v.lengthSq() < 0.01) v.set(Math.random() - 0.5, 0, 1);
      v.normalize();
      r.vel.set(v.x * 7 * power, 9 * power, v.z * 7 * power);
      r.spin = 5 + power * 3;
    }
    r.p.fig.mood('dizzy', 1.2);
    this.ev.onAsleep(r);
    if (this.list.every((x) => x.asleep > 0)) this.ev.onAllAsleep();
  };

  wake(r: Runner, by: Runner | null): void {
    if (r.asleep <= 0) return;
    r.asleep = 0;
    r.safe = 1.8;
    r.down = 0;
    r.p.fig.play(null);
    r.p.fig.mood('star', 1.2);
    if (by) by.supers = Math.max(by.supers, Math.min(2, by.supers + 1));
    this.ev.onAwake(r, by);
  }
  wakeAll(): void {
    for (const r of this.list) this.wake(r, null);
  }

  /** A button went down. */
  press(r: Runner, btn: string): void {
    if (r.asleep > 0) {
      // hammering helps a little
      if (btn === 'A' || btn === 'B') r.asleep = Math.max(0.01, r.asleep - 0.42);
      return;
    }
    if (btn === 'A') this.throw(r, true);
    if (btn === 'B' && r.pos.y <= 0.01) {
      r.vel.y = JUMP;
      this.ev.onJump(r);
    }
  }

  private throw(r: Runner, tapped: boolean): void {
    if (r.reload > 0 || r.asleep > 0) return;
    // tapping fast beats holding the button down
    r.reload = tapped ? 0.17 : 0.36;
    this.swing.set(r, 0.001);
    const big = r.supers > 0;
    if (big) r.supers--;
    v.set(r.pos.x + 0.9, r.pos.y + 3.6, r.pos.z - 0.6);
    this.ev.onThrow(r, v, big);
  }

  /** `run` = they may move and throw. */
  update(dt: number, run: boolean): void {
    for (const r of this.list) {
      const p = r.p;
      r.reload -= dt;
      r.safe -= dt;
      r.down -= dt;
      const sleepy = r.asleep > 0;
      if (sleepy) {
        r.asleep -= dt;
        if (r.asleep <= 0) {
          r.asleep = 0.01;
          this.wake(r, null);
        }
      }
      const air = r.pos.y > 0.01;
      // ── feet ──
      const top = sleepy ? 2.8 : TOP * (1 - 0.45 * r.drowsy);
      const go = run && r.down <= 0;
      let [mx, mz] = go ? [p.move.x, p.move.y] : [0, 0];
      let l = Math.hypot(mx, mz);
      if (r.goal) {
        const [dx, dz] = [r.goal[0] - r.pos.x, r.goal[1] - r.pos.z];
        if (l > 0.35 || Math.hypot(dx, dz) < 0.4) r.goal = null;
        else {
          [mx, mz] = [dx * 0.6, dz * 0.6];
          l = Math.hypot(mx, mz);
        }
      }
      if (l > 1) {
        mx /= l;
        mz /= l;
      }
      const grip = air ? 3.2 : 13;
      if (r.down <= 0) {
        r.vel.x = damp(r.vel.x, mx * top, grip, dt);
        r.vel.z = damp(r.vel.z, mz * top, grip, dt);
      }
      r.vel.y -= FALL * dt;
      r.pos.addScaledVector(r.vel, dt);
      if (r.pos.y <= 0) {
        r.pos.y = 0;
        if (r.vel.y < -6) {
          r.land = 0.22;
          this.ev.onLand(r);
        }
        r.vel.y = Math.max(0, r.vel.y);
        r.spin = 0;
        if (r.down > 0) r.vel.multiplyScalar(Math.exp(-dt * 6));
      }
      clampField(r.pos);
      if (go && !sleepy && p.a) {
        const h = (this.held.get(r) ?? 0) + dt;
        this.held.set(r, h);
        if (h > 0.3) this.throw(r, false);
      } else this.held.set(r, 0);
      // ── a friend wakes you up ──
      if (!sleepy && run) for (const o of this.list) if (o !== r && o.asleep > 0 && o.down <= 0 && o.pos.distanceToSquared(r.pos) < 6.2) this.wake(o, r);
      this.show(r, dt);
    }
    // elbows: they don't stand inside each other
    for (const a of this.list) for (const b of this.list) {
      if (a.p.index >= b.p.index) continue;
      const [dx, dz] = [b.pos.x - a.pos.x, b.pos.z - a.pos.z];
      const d = Math.hypot(dx, dz);
      if (d > 1.5 || d < 0.001) continue;
      const k = ((1.5 - d) / d) * 0.5 * Math.min(1, dt * 9);
      a.pos.x -= dx * k;
      a.pos.z -= dz * k;
      b.pos.x += dx * k;
      b.pos.z += dz * k;
    }
  }

  /** The figure does what the runner does. */
  private show(r: Runner, dt: number): void {
    const f = r.p.fig;
    const root = f.root;
    const speed = Math.hypot(r.vel.x, r.vel.z);
    const air = r.pos.y > 0.05;
    const sleepy = r.asleep > 0;
    let swing = this.swing.get(r) ?? 0;
    if (swing > 0) {
      swing += dt / 0.24;
      if (swing > 1.5) swing = 0;
      this.swing.set(r, swing);
    }
    // they look where they run – and at the monster when they throw or stand still
    const at = speed > 1.2 && !swing ? Math.atan2(r.vel.x, r.vel.z) : (this.facing ?? Math.PI - r.pos.x * 0.012);
    const d = Math.atan2(Math.sin(at - root.rotation.y), Math.cos(at - root.rotation.y));
    if (r.down <= 0) root.rotation.y += d * (1 - Math.exp(-dt * (swing ? 24 : 13)));
    r.land = Math.max(0, r.land - dt);
    root.position.copy(r.pos);
    root.rotation.x = r.spin ? root.rotation.x + r.spin * dt : damp(root.rotation.x, 0, 14, dt);
    const squash = r.land > 0 ? Math.sin((r.land / 0.22) * Math.PI) * 0.18 : 0;
    root.scale.set(BIG * (1 + squash * 0.6), BIG * (1 - squash), BIG * (1 + squash * 0.6));
    const s = (this.step.get(r) ?? r.p.index) + dt * (2.5 + (speed / TOP) * 13);
    this.step.set(r, s);
    f.ring.visible = !sleepy;
    if (f.playing) return;
    if (r.down > 0) {
      f.pose({ a0: [-2.4, 0.7], a1: [-2.4, 0.7], l0: [-0.6, 0.2], l1: [0.5, 0.2] });
      return;
    }
    if (sleepy) {
      // on their feet, but only just
      const w = Math.sin(s * 0.5 + r.p.index);
      f.animate(s * 0.5, Math.min(1, speed / 3) * 0.6, false);
      f.body.rotation.x = 0.2;
      f.body.rotation.z = w * 0.13;
      f.head.rotation.x = 0.42 + w * 0.08;
      return;
    }
    f.animate(s, Math.min(1, speed / TOP), air);
    if (swing) {
      const k = Math.min(1, swing);
      const e = k < 0.3 ? k / 0.3 : 1 - ease.outCubic((k - 0.3) / 0.7);
      f.arms[1].rotation.x = -0.4 - e * 2.6;
      f.arms[1].rotation.z = 0.25;
      f.body.rotation.y = (0.5 - k) * 0.5;
    }
  }

  /** Everybody runs to a place (a scene). */
  goTo(r: Runner, x: number, z: number, dt: number, speed = TOP): boolean {
    const [dx, dz] = [x - r.pos.x, z - r.pos.z];
    const d = Math.hypot(dx, dz);
    const s = clamp(d * 4, 0, speed);
    r.vel.x = d > 0.05 ? (dx / d) * s : 0;
    r.vel.z = d > 0.05 ? (dz / d) * s : 0;
    r.pos.x += r.vel.x * dt;
    r.pos.z += r.vel.z * dt;
    this.show(r, dt);
    return d < 0.2;
  }
  static readonly HALF = HALF;
}
