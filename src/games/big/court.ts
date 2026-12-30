import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import type { Show } from '../../engine/show.ts';
import type { GameCell } from '../common.ts';
import type { Player } from '../arcade/arcade.ts';
import { Trail } from '../arcade/trail.ts';
import { pick } from '../../engine/util.ts';
import { ball, cyl, plate, ring, star } from '../../figures/shapes.ts';
import { Build, box, type Mats } from '../worlds/kit.ts';
import { Bubble } from '../bubble.ts';
import { BigGame } from './big.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Games where the four figures run around on the same court: how they run,
//  roll, are knocked over, trip and are flattened by a giant paw – and how
//  they get up again. A game says what happens in tick() and calls
//  `moveRunners(dt)`.
// ─────────────────────────────────────────────────────────────────────────────

export interface Runner {
  p: Player;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  /** Height over the ground, and its speed. */
  y: number;
  vy: number;
  /** Which way it looks (0 = towards the viewer). */
  face: number;
  /** Seconds left on the floor (fallen forwards or backwards). */
  down: number;
  forwards: boolean;
  /** Seconds left as a pancake. */
  flat: number;
  /** Seconds nobody can hit it. */
  safe: number;
  /** Something has picked it up: the game moves the figure (and lets go with `drop`). */
  carried: boolean;
  /** How far into a roll (0–1, −1 = none), and seconds until the next. */
  roll: number;
  rollDir: THREE.Vector3;
  rollCool: number;
  /** The buttons that went down, and up, in this frame. */
  aDown: boolean;
  aUp: boolean;
  bDown: boolean;
  wasA: boolean;
  wasB: boolean;
  /** Squashed (+) or stretched (−): springs back by itself. */
  squash: number;
  squashV: number;
  /** How fast it can run right now (1 = normal). */
  pace: number;
  /** It aims at somebody: that decides which way it looks, and not where it runs. */
  aims: boolean;
  stars: THREE.Group;
  /** Around it while nobody can hit it. */
  bubble: Bubble;
  /** Where a bot is going, and for how long. */
  goal: THREE.Vector3;
  goalT: number;
}

/** Something that can't be walked through: round, or a turned box. */
export interface Solid {
  x: number;
  z: number;
  r: number;
  /** Half sizes: then it's a box with corners rounded by `r`. */
  hx?: number;
  hz?: number;
  rot?: number;
  /** Shots fly over it above this height. */
  h: number;
  off?: boolean;
  data?: unknown;
}

/** A present that has fallen from the sky. */
export interface Gift {
  root: THREE.Object3D;
  kind: string;
  y: number;
  vy: number;
  t: number;
  taken: boolean;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const ROLL = 0.42;

let starGeo: THREE.BufferGeometry | null = null;

export abstract class CourtGame extends BigGame {
  /** Half the court. */
  protected hx = 12;
  protected hz = 6.5;
  protected runners: Runner[] = [];
  protected solids: Solid[] = [];
  /** Units per second at full speed. */
  protected readonly topSpeed: number = 7.6;
  /** How quickly they turn and stop (low = ice). */
  protected grip = 13;
  /** The radius of a figure. */
  protected readonly girth: number = 0.8;

  constructor(show: Show, cell: GameCell) {
    super(show, cell);
  }

  /** The height of the floor. */
  protected groundAt(_x: number, _z: number): number {
    return 0;
  }

  protected floorAt(x: number, z: number): number {
    return this.groundAt(x, z);
  }

  protected of(p: Player): Runner {
    return this.runners[this.players.indexOf(p)];
  }

  /** Put the figures at their starting places. */
  protected line(places: [number, number][]): void {
    starGeo ??= plate((s) => star(s, 0.2, 0.5), 0.07, 0.02).center();
    const gold = new THREE.MeshStandardMaterial({ color: '#ffc93a', emissive: '#ff9d00', emissiveIntensity: 0.9, roughness: 0.35 });
    this.cast();
    // (when the last trail or present disappears, its shader does too, and the picture would halt when the next one comes)
    this.inStock(new Trail(2).mesh, presentBox(this.land.mats, ['#ffffff', '#ffffff']));
    for (const p of this.players) {
      const [x, z] = places[p.index];
      const stars = new THREE.Group();
      for (let i = 0; i < 4; i++) stars.add(new THREE.Mesh(starGeo, gold));
      stars.visible = false;
      this.view.scene.add(stars);
      const bubble = new Bubble(1.36);
      bubble.mesh.position.y = 1.12;
      p.fig.root.add(bubble.mesh);
      const r: Runner = {
        p,
        pos: new THREE.Vector3(x, this.groundAt(x, z), z),
        vel: new THREE.Vector3(),
        y: 0,
        vy: 0,
        face: x < 0 ? 1.2 : -1.2,
        down: 0,
        forwards: false,
        flat: 0,
        safe: 0,
        carried: false,
        roll: -1,
        rollDir: new THREE.Vector3(),
        rollCool: 0,
        aDown: false,
        aUp: false,
        bDown: false,
        wasA: false,
        wasB: false,
        squash: 0,
        squashV: 0,
        pace: 1,
        aims: false,
        stars,
        bubble,
        goal: new THREE.Vector3(x, 0, z),
        goalT: 0,
      };
      this.runners.push(r);
      p.fig.root.position.copy(r.pos);
      p.fig.root.rotation.y = r.face;
      p.fig.animate(0, 0, false);
    }
  }

  // ═════════════════════════════ what can happen to a runner ═════════════════════════════

  /** Can it run, throw …? */
  protected able(r: Runner): boolean {
    return r.down <= 0 && r.flat <= 0 && !r.carried;
  }
  protected rolling(r: Runner): boolean {
    return r.roll >= 0;
  }

  /** Start a roll in the direction of the stick (or straight ahead). */
  protected tumble(r: Runner): boolean {
    if (!this.able(r) || r.roll >= 0 || r.rollCool > 0) return false;
    const m = r.p.move;
    if (Math.hypot(m.x, m.y) > 0.25) r.rollDir.set(m.x, 0, m.y).normalize();
    else r.rollDir.set(Math.sin(r.face), 0, Math.cos(r.face));
    r.roll = 0;
    r.rollCool = 1;
    r.face = Math.atan2(r.rollDir.x, r.rollDir.z);
    this.sound('whoosh', { vol: 0.35, pitch: 1.5 + Math.random() * 0.3 });
    this.puff(r.pos, 5);
    return true;
  }

  /** Knocked off its feet: flies backwards in the direction (x, z) and lies there. */
  protected knock(r: Runner, x: number, z: number, power = 9, secs = 1.1): void {
    const d = Math.hypot(x, z) || 1;
    r.vel.set((x / d) * power, 0, (z / d) * power);
    r.vy = Math.max(r.vy, 6.5);
    r.y = Math.max(r.y, 0.01);
    r.down = secs;
    r.forwards = false;
    r.roll = -1;
    r.safe = secs + 1.3;
    r.face = Math.atan2(-x, -z);
    r.squashV += 5;
    r.p.fig.play(null);
    r.p.fig.mood('dizzy', secs + 0.2);
  }

  /** Tripped: flat on its face, sliding on. */
  protected trip(r: Runner, secs = 0.95): void {
    r.down = secs;
    r.forwards = true;
    r.roll = -1;
    r.vy = 4;
    r.y = Math.max(r.y, 0.01);
    r.vel.multiplyScalar(1.15);
    if (r.vel.length() > 0.5) r.face = Math.atan2(r.vel.x, r.vel.z);
    r.p.fig.play(null);
    r.p.fig.mood('wow', secs);
  }

  /** Flat as a pancake. */
  protected flatten(r: Runner, secs = 1.5): void {
    r.flat = secs;
    r.down = 0;
    r.roll = -1;
    r.vel.set(0, 0, 0);
    r.y = r.vy = 0;
    r.safe = secs + 1.4;
    r.p.fig.play(null);
    r.p.fig.mood('dizzy', secs + 0.4);
  }

  /** Picked up by something: from now on the game moves the figure. */
  protected pickUp(r: Runner): void {
    r.carried = true;
    r.down = r.flat = 0;
    r.roll = -1;
    r.vel.set(0, 0, 0);
    r.y = r.vy = 0;
    r.p.fig.play(null);
  }
  /** Let go again: it's at (x, z), `y` above the ground. */
  protected drop(r: Runner, x: number, z: number, y = 0, vy = 0): void {
    r.carried = false;
    r.pos.set(x, this.groundAt(x, z), z);
    r.y = Math.max(0.01, y);
    r.vy = vy;
    r.p.fig.root.rotation.set(0, r.face, 0);
    r.p.fig.body.scale.setScalar(1);
  }

  protected onStruck(p: Player, at: THREE.Vector3): void {
    const r = this.of(p);
    if (r.flat > 0 || r.carried) return;
    this.flatten(r);
    this.show.input.rumble(p.team, 1, 1, 400, p.slot);
    this.popAt(v0.copy(at).setY(at.y + 2.5), 'SPLAT!', 'bad');
    this.show.state.count(p.member, 'flat');
  }

  /** A little dust at the feet. */
  protected puff(at: THREE.Vector3, n = 3, color = '#fff3e2'): void {
    this.smoke.emit(v0.set(at.x, at.y + 0.25, at.z), { count: n, colors: [color], size: [0.5, 1], life: [0.3, 0.55], spread: 1.6, vel: v1.set(0, 0.8, 0), drag: 3, grow: 1.9 });
  }

  // ═════════════════════════════ moving ═════════════════════════════

  /** Push a point out of everything solid. Returns what it touched. */
  protected pushOut(pos: THREE.Vector3, radius: number): Solid | null {
    let hit: Solid | null = null;
    for (const s of this.solids) {
      if (s.off) continue;
      const n = nearest(s, pos.x, pos.z);
      const dx = pos.x - n.x;
      const dz = pos.z - n.z;
      const d = Math.hypot(dx, dz);
      const need = radius + s.r;
      if (n.inside) {
        // right in the middle of a box: out through the nearest side
        pos.x = n.x + n.nx * need;
        pos.z = n.z + n.nz * need;
        hit = s;
      } else if (d < need && d > 1e-5) {
        pos.x = n.x + (dx / d) * need;
        pos.z = n.z + (dz / d) * need;
        hit = s;
      }
    }
    return hit;
  }

  /** Is a point (at a height) inside something solid? */
  protected solidAt(x: number, y: number, z: number, radius: number): Solid | null {
    for (const s of this.solids) {
      if (s.off || y > s.h) continue;
      const n = nearest(s, x, z);
      if (n.inside || Math.hypot(x - n.x, z - n.z) < radius + s.r) return s;
    }
    return null;
  }

  /** Keep a runner on the court. */
  protected confine(r: Runner): void {
    const g = this.girth;
    r.pos.x = THREE.MathUtils.clamp(r.pos.x, -this.hx + g, this.hx - g);
    r.pos.z = THREE.MathUtils.clamp(r.pos.z, -this.hz + g * 0.8, this.hz - g * 0.6);
  }

  /** How fast this runner may run right now. */
  protected speedOf(_r: Runner): number {
    return this.topSpeed;
  }

  protected moveRunners(dt: number): void {
    for (const r of this.runners) this.moveRunner(r, dt);
    // the camera leans a little towards the action
    v1.set(0, 0, 0);
    for (const r of this.runners) v1.addScaledVector(r.pos, 1 / this.runners.length);
    v1.set(v1.x * 0.16, 0, v1.z * 0.1);
    this.drift.lerp(v1, damp(1.6, dt));
    // nobody can stand on the same spot
    for (let i = 0; i < this.runners.length; i++) {
      for (let j = i + 1; j < this.runners.length; j++) {
        const a = this.runners[i];
        const b = this.runners[j];
        if (a.flat > 0 || b.flat > 0 || a.carried || b.carried) continue;
        const dx = b.pos.x - a.pos.x;
        const dz = b.pos.z - a.pos.z;
        const d = Math.hypot(dx, dz) || 0.01;
        const need = this.girth * 1.9;
        if (d >= need) continue;
        const k = (need - d) / 2 / d;
        a.pos.x -= dx * k;
        a.pos.z -= dz * k;
        b.pos.x += dx * k;
        b.pos.z += dz * k;
        this.onBump(a, b);
      }
    }
    for (const r of this.runners) {
      if (r.carried) {
        r.stars.visible = false;
        this.tagAt(r.p, v0.set(r.pos.x, r.pos.y + 3 * this.size, r.pos.z));
        continue;
      }
      this.confine(r);
      r.pos.y = this.groundAt(r.pos.x, r.pos.z);
      this.animateRunner(r, dt);
    }
  }
  /** Two of them ran into each other. */
  protected onBump(_a: Runner, _b: Runner): void {}

  private moveRunner(r: Runner, dt: number): void {
    const { p } = r;
    r.aDown = p.a && !r.wasA;
    r.aUp = !p.a && r.wasA;
    r.bDown = p.b && !r.wasB;
    r.wasA = p.a;
    r.wasB = p.b;
    r.down = Math.max(0, r.down - dt);
    r.flat = Math.max(0, r.flat - dt);
    r.safe = Math.max(0, r.safe - dt);
    r.rollCool = Math.max(0, r.rollCool - dt);
    if (r.carried) return;
    const top = this.speedOf(r) * r.pace;
    if (r.roll >= 0) {
      r.roll += dt / ROLL;
      const k = r.roll < 0.75 ? 2.05 : 1.2;
      r.vel.copy(r.rollDir).multiplyScalar(this.topSpeed * k);
      if (r.roll >= 1) {
        r.roll = -1;
        r.squashV += 3;
      }
    } else if (this.able(r)) {
      v0.set(p.move.x, 0, p.move.y);
      if (v0.length() > 1) v0.normalize();
      v0.multiplyScalar(top);
      const k = damp(r.y > 0 ? 2 : this.grip, dt);
      r.vel.x += (v0.x - r.vel.x) * k;
      r.vel.z += (v0.z - r.vel.z) * k;
    } else {
      const k = damp(r.y > 0 ? 0.6 : 5, dt);
      r.vel.x -= r.vel.x * k;
      r.vel.z -= r.vel.z * k;
    }
    r.pos.x += r.vel.x * dt;
    r.pos.z += r.vel.z * dt;
    if (r.y > 0 || r.vy > 0) {
      r.vy -= this.land.theme.gravity * dt;
      r.y += r.vy * dt;
      if (r.y <= 0) {
        r.y = 0;
        if (r.vy < -4) {
          r.squashV += Math.min(9, -r.vy * 0.8);
          this.puff(r.pos, 4);
        }
        r.vy = 0;
      }
    }
    if (r.flat <= 0) this.pushOut(r.pos, this.girth * 0.85);
  }

  /** Arms and the like, on top of the running (called after the running is posed). */
  protected limbs(_r: Runner, _dt: number): void {}

  private animateRunner(r: Runner, dt: number): void {
    const { fig } = r.p;
    const root = fig.root;
    const v = Math.hypot(r.vel.x, r.vel.z);
    root.position.set(r.pos.x, r.pos.y + r.y, r.pos.z);
    fig.body.position.z = 0;
    if (r.down > 0) {
      // lying down, and in the last moment up again
      const up = THREE.MathUtils.smoothstep(r.down, 0, 0.3);
      const s = r.forwards ? 1 : -1;
      const kick = r.y > 0 ? Math.sin(this.time * 26) * 0.5 : 0;
      fig.pose({ rx: s * 1.42 * up, y: 0.34 * up, a0: [s * -2.2 * up + kick, 0.9 * up], a1: [s * -2.2 * up - kick, 0.9 * up], l0: [kick, 0.3], l1: [-kick, 0.3], hx: -s * 0.4 * up }, damp(20, dt));
      fig.body.position.z = -s * 0.9 * up;
      root.rotation.y = r.face;
    } else if (r.roll >= 0) {
      const a = r.roll * Math.PI * 2;
      const c = 0.95;
      fig.pose({ a0: [-1.5, 0.1], a1: [-1.5, 0.1], l0: [-1.5, 0], l1: [-1.5, 0], hx: 0.7 }, 0.6);
      fig.body.rotation.x = a;
      fig.body.position.y = c - c * Math.cos(a) - 0.25 * Math.sin(Math.min(1, r.roll) * Math.PI);
      fig.body.position.z = -c * Math.sin(a);
      root.rotation.y = r.face;
    } else {
      root.rotation.y = r.face;
      this.walk(r.p, r.vel.x, r.vel.z, dt, this.topSpeed);
      if (r.aims) root.rotation.y = r.face;
      else if (v > 0.35) r.face = root.rotation.y;
      this.limbs(r, dt);
    }
    // squashed by a paw or by landing; it springs back like rubber
    const goal = r.flat > 0 ? 1 : 0;
    r.squashV += ((goal - r.squash) * 330 - r.squashV * (goal ? 26 : 13)) * dt;
    r.squash = THREE.MathUtils.clamp(r.squash + r.squashV * dt, -0.4, 1);
    const q = r.squash;
    fig.body.scale.set(1 + q * 0.42, Math.max(0.09, 1 - q * 0.91), 1 + q * 0.42);
    // stars around a head that hurts
    const dizzy = r.down > 0.25 || r.flat > 0;
    r.stars.visible = dizzy;
    if (dizzy) {
      const h = (r.flat > 0 ? 0.9 : 1.7) * this.size * 0.75;
      const out = r.down > 0 ? 1.1 : 0;
      r.stars.position.set(r.pos.x + Math.sin(r.face) * out * (r.forwards ? 1 : -1), r.pos.y + r.y + h, r.pos.z + Math.cos(r.face) * out * (r.forwards ? 1 : -1));
      r.stars.children.forEach((s, i) => {
        const a = this.time * 5 + (i / r.stars.children.length) * Math.PI * 2;
        s.position.set(Math.cos(a) * 0.95, Math.sin(a * 2) * 0.12, Math.sin(a) * 0.95);
        s.rotation.y = this.time * 6 + i;
      });
    }
    // back on its feet, and nobody can hit it yet
    r.bubble.show(r.down > 0 || r.flat > 0 ? 0 : Math.min(1, r.safe / 0.45), this.time);
    this.tagAt(r.p, v0.set(r.pos.x, r.pos.y + r.y + (r.flat > 0 ? 1.6 : r.down > 0 ? 2 : 2.95 * this.size), r.pos.z));
  }

  protected onWon(): void {
    for (const r of this.runners) {
      r.stars.visible = false;
      r.bubble.show(0, 0);
      r.p.fig.body.scale.setScalar(1);
      r.p.fig.body.position.set(0, 0, 0);
      r.down = r.flat = r.y = r.vy = 0;
      r.carried = false;
    }
  }

  // ═════════════════════════════ presents from above ═════════════════════════════

  /** What the presents can hold, and the colours of the box and its ribbon. */
  protected readonly giftKinds: Record<string, [string, string]> = {};
  protected gifts: Gift[] = [];
  /** Seconds until the next one, and the time between them. */
  protected giftT = 6;
  protected giftEvery: [number, number] = [8.5, 11.5];
  /** Somebody got one. Returns what the screen says. */
  protected onGift(_kind: string, _r: Runner): string {
    return '';
  }
  /** May a present land here? */
  protected giftFree(x: number, z: number): boolean {
    return !this.solidAt(x, 0, z, 1.2);
  }

  protected moveGifts(dt: number): void {
    this.giftT -= dt;
    if (this.giftT <= 0) {
      this.giftT = THREE.MathUtils.lerp(...this.giftEvery, Math.random());
      this.dropGift();
    }
    for (const g of this.gifts) {
      g.t += dt;
      const p = g.root.position;
      const floor = this.groundAt(p.x, p.z);
      g.vy = Math.max(g.vy - 20 * dt, -7);
      g.y += g.vy * dt;
      if (g.y <= 0) {
        g.y = 0;
        if (g.vy < -2.5) {
          this.sound('bump', { vol: 0.5, pitch: 1.2 });
          this.puff(p, 5);
        }
        g.vy = g.vy < -2.5 ? -g.vy * 0.45 : 0;
      }
      p.y = floor + g.y + (g.y <= 0 ? Math.abs(Math.sin(g.t * 3.4)) * 0.28 : 0);
      g.root.rotation.y += dt * 1.6;
      const left = 13 - g.t;
      g.root.scale.setScalar(left < 0.4 ? Math.max(0.01, left / 0.4) : 1);
      g.root.visible = left > 3 || Math.sin(g.t * 11) > -0.4;
      if (g.y < 1.5)
        for (const r of this.runners) {
          if (g.taken || !this.able(r) || Math.hypot(r.pos.x - p.x, r.pos.z - p.z) > 1.65) continue;
          g.taken = true;
          this.openGift(g, r);
        }
      if (g.taken || left <= 0) g.root.removeFromParent();
    }
    this.gifts = this.gifts.filter((g) => !g.taken && g.t < 13);
  }

  private dropGift(): void {
    const kinds = Object.keys(this.giftKinds);
    if (!kinds.length) return;
    const kind = pick(kinds);
    const { mats } = this.land;
    const root = presentBox(mats, this.giftKinds[kind]);
    let x = 0;
    let z = 0;
    for (let i = 0; i < 20; i++) {
      x = (Math.random() * 2 - 1) * (this.hx - 3);
      z = (Math.random() * 2 - 1) * (this.hz - 1.6);
      if (this.giftFree(x, z)) break;
    }
    root.position.set(x, 14, z);
    this.plant(root);
    this.gifts.push({ root, kind, y: 13, vy: 0, t: 0, taken: false });
    this.sound('swoosh-up', { vol: 0.3, pitch: 0.7 });
  }

  private openGift(g: Gift, r: Runner): void {
    this.popAt(v0.set(r.pos.x, r.pos.y + 4, r.pos.z), this.onGift(g.kind, r), 'info');
    this.sound('coin');
    this.sound('tada', { vol: 0.35, pitch: 1.3 });
    this.bits.emit(v0.set(r.pos.x, r.pos.y + 1.4, r.pos.z), { count: 40, colors: ['#ff4d6d', '#ffd23f', '#3ddcff', '#7dff6a', '#ffffff'], size: [0.14, 0.26], life: [0.7, 1.3], spread: 6, vel: v1.set(0, 6, 0), gravity: 14, drag: 1.2 });
    this.show.input.rumble(r.p.team, 0.4, 0.8, 160, r.p.slot);
    this.show.state.count(r.p.member, 'treasure');
    r.squashV -= 6;
  }

  // ═════════════════════════════ help for the computer's players ═════════════════════════════

  /** Fill in the stick so it runs towards (x, z), around what's in the way. Returns the distance. */
  protected headFor(r: Runner, x: number, z: number, k = 1): number {
    const dx = x - r.pos.x;
    const dz = z - r.pos.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.3) {
      r.p.move.x = r.p.move.y = 0;
      return d;
    }
    let ax = dx / d;
    let az = dz / d;
    for (const s of this.solids) {
      if (s.off) continue;
      const n = nearest(s, r.pos.x, r.pos.z);
      const ox = r.pos.x - n.x;
      const oz = r.pos.z - n.z;
      const e = Math.hypot(ox, oz) - s.r;
      if (e > 2.2 || (ox * ax + oz * az) > 0.4) continue;
      // slide along it, to the side that is closest to where it wants to go
      const f = (2.2 - Math.max(0, e)) / 2.2;
      const side = Math.sign(ax * -oz + az * ox) || 1;
      const l = Math.hypot(ox, oz) || 1;
      ax += (ox / l) * f * 0.7 + (-oz / l) * side * f * 1.2;
      az += (oz / l) * f * 0.7 + (ox / l) * side * f * 1.2;
    }
    const l = Math.hypot(ax, az) || 1;
    r.p.move.x = (ax / l) * k;
    r.p.move.y = (az / l) * k;
    return d;
  }

  /** Shadows for something added after the world was built. */
  protected plant<T extends THREE.Object3D>(o: T, parent: THREE.Object3D = this.view.scene): T {
    enableShadows(o);
    parent.add(o);
    return o;
  }
}

/** A wrapped present with a bow, standing in a pillar of light. */
function presentBox(mats: Mats, C: [string, string]): THREE.Group {
  const root = new THREE.Group();
  const b = new Build();
  b.add(mats.get('gloss'), box(1.5, 1.2, 1.5, 0.12), C[0], [0, 0.75, 0]);
  b.add(mats.get('gloss'), box(1.62, 0.3, 1.62, 0.1), C[0], [0, 1.4, 0]);
  for (const r of [0, Math.PI / 2]) b.add(mats.get('gloss'), box(0.34, 1.52, 1.66, 0.04), C[1], [0, 0.82, 0], [0, r, 0]);
  for (const s of [-1, 1]) b.add(mats.get('gloss'), ring(0.32, 0.1, 22, 10), C[1], [s * 0.32, 1.82, 0], [0.3, 0, s * 0.6]);
  b.add(mats.get('gloss'), ball(0.16, 12, 10), C[1], [0, 1.65, 0]);
  b.into(root);
  const halo = new THREE.Mesh(
    cyl(1.15, 1.15, 2.6, 28, true),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: new THREE.Color(C[1]) } },
      vertexShader: 'varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform vec3 uCol; varying float vY; void main() { gl_FragColor = vec4(uCol * 0.55, pow(max(0.0, 1.0 - vY), 2.0) * 0.6); }',
    }),
  );
  halo.position.y = 1.2;
  halo.userData.noShadow = true;
  root.add(halo);
  return root;
}

/** The closest point of a solid's core (a point, or a box) to (x, z). */
function nearest(s: Solid, x: number, z: number): { x: number; z: number; inside: boolean; nx: number; nz: number } {
  if (s.hx === undefined || s.hz === undefined) return { x: s.x, z: s.z, inside: false, nx: 0, nz: 1 };
  const c = Math.cos(s.rot ?? 0);
  const k = Math.sin(s.rot ?? 0);
  const dx = x - s.x;
  const dz = z - s.z;
  const lx = dx * c - dz * k;
  const lz = dx * k + dz * c;
  let qx = THREE.MathUtils.clamp(lx, -s.hx, s.hx);
  let qz = THREE.MathUtils.clamp(lz, -s.hz, s.hz);
  const inside = qx === lx && qz === lz;
  let nx = 0;
  let nz = 0;
  if (inside) {
    if (s.hx - Math.abs(lx) < s.hz - Math.abs(lz)) {
      nx = Math.sign(lx) || 1;
      qx = nx * s.hx;
    } else {
      nz = Math.sign(lz) || 1;
      qz = nz * s.hz;
    }
  }
  return { x: s.x + qx * c + qz * k, z: s.z - qx * k + qz * c, inside, nx: nx * c + nz * k, nz: -nx * k + nz * c };
}
