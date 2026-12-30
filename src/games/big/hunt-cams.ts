import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import type { HuntField } from './hunt-field.ts';
import { turnTo } from './hunt-folk.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: a camera that runs along behind somebody. The stick steers
//  relative to the picture, and the camera finds its own way: it swings round
//  behind whoever runs to the side, turns all the way when the stick is pulled
//  back, looks ahead, and comes closer rather than end up inside a rock.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp } = THREE.MathUtils;
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
const DEG = Math.PI / 180;

/** How much higher it tries to stand when something is in the way. */
const RISE = [0, 2.4, 5];
/** How far round it looks for a free view when nothing else helps. */
const ASIDE = [0.4, 0.75, 1.1];
/** It goes back to the normal place when that has been possible for this long (or the picture would bob up and down). */
const CALM = 0.45;
/** Across the lower edge of the picture: this is where the ground can come too close. */
const EDGE = [-1, -0.5, 0, 0.5, 1];

const head = new THREE.Vector3();
const want = new THREE.Vector3();
const p = new THREE.Vector3();

export interface Shoot {
  /** Whom it follows (their feet), and how fast they run. */
  at: THREE.Vector3;
  vel: THREE.Vector3;
  /** From there to each of them, when it films two (0, 0, 0 = there's only one). */
  span: THREE.Vector3;
  /** How far behind, how far up, how far it looks ahead, and how wide. */
  dist: number;
  high: number;
  ahead: number;
  fov: number;
  /** Follow the turning of the one it films (0–1); 0 while they tumble. */
  steer: number;
  /** Swing round until the picture looks this way (null = no wish). */
  turn: number | null;
  /** What comes closer to the lens than this isn't drawn: twigs, pennants, lumps of snow. */
  clear: number;
}

export class Chaser {
  /** Which way it follows (0 = along +z): this is what the stick steers by. */
  yaw = 0;
  /** How far it has swung aside from there, because something big is right behind their back. */
  private orbit = 0;
  private aim = 0;
  readonly pos = new THREE.Vector3();
  readonly look = new THREE.Vector3();
  private readonly mid = new THREE.Vector3();
  private dist = 10;
  private high = 4.4;
  private fov = 54;
  private near = 1;
  private lift = 0;
  private over = 0;
  /** For how long it could have stood lower, and straight behind them, again. */
  private lower = 0;
  private straight = 0;
  /** How long ago it made up its mind about the side. */
  private held = 9;
  /** There's something above them (a bridge, a table): no further up than that. */
  private under = false;
  /** 1 = free above them, 0 = under something. */
  private open = 1;
  private readonly span = new THREE.Vector3();
  /** How they run, evened out: the look mustn't jerk when somebody runs into something. */
  private readonly run = new THREE.Vector3();
  /** Shakes for a moment, and gets a wider or narrower look for a moment. */
  shake = 0;
  kick = 0;
  private time = Math.random() * 50;
  /** The stick is pulled back: they run this way in the world until it's let go or moved. */
  private turnTo_: number | null = null;
  private turnStick = 0;

  constructor(
    readonly cam: THREE.PerspectiveCamera,
    private readonly field: HuntField,
  ) {}

  /** Which way the picture looks. */
  get facing(): number {
    return this.yaw + this.orbit;
  }

  /** Which way does the stick point in the world? (x to the right, y downwards) → out.x, out.z, length ≤ 1. */
  steer(x: number, y: number, out: THREE.Vector3): THREE.Vector3 {
    const l = Math.min(1, Math.hypot(x, y));
    if (l < 0.16) {
      this.turnTo_ = null;
      return out.set(0, 0, 0);
    }
    const a = Math.atan2(x, -y);
    const k = l < 0.3 ? 0.35 : l;
    if (this.turnTo_ !== null && Math.abs(turnTo(this.turnStick, a)) > 38 * DEG) this.turnTo_ = null;
    if (this.turnTo_ === null && Math.abs(a) > 138 * DEG) {
      this.turnTo_ = this.yaw - a;
      this.turnStick = a;
    }
    const h = this.turnTo_ ?? this.yaw - a;
    return out.set(Math.sin(h) * k, 0, Math.cos(h) * k);
  }

  /** The other way round, for the computer's players: which stick runs in this direction? */
  stickFor(dx: number, dz: number, out: { x: number; y: number }): void {
    const l = Math.min(1, Math.hypot(dx, dz));
    if (l < 1e-3) {
      out.x = out.y = 0;
      return;
    }
    const a = this.yaw - Math.atan2(dx, dz);
    out.x = Math.sin(a) * l;
    out.y = -Math.cos(a) * l;
  }

  /** Stand behind somebody at once. */
  snap(o: Shoot, yaw: number): void {
    this.yaw = yaw;
    this.mid.copy(o.at);
    this.dist = o.dist;
    this.high = o.high;
    this.fov = o.fov;
    this.near = 1;
    this.lift = this.over = 0;
    this.lower = this.straight = 0;
    this.held = 9;
    this.orbit = this.aim = 0;
    this.turnTo_ = null;
    this.update(0, o, 0, 0);
  }

  /** Take over from another camera (the pictures split again). */
  from(c: Chaser): void {
    this.yaw = c.yaw;
    this.pos.copy(c.pos);
    this.look.copy(c.look);
    this.mid.copy(c.mid);
    this.run.copy(c.run);
    this.dist = c.dist;
    this.high = c.high;
    this.fov = c.fov;
    this.near = c.near;
    this.lift = c.lift;
    this.over = c.over;
    this.open = c.open;
    this.lower = this.straight = 0;
    this.held = c.held;
    this.orbit = c.orbit;
    this.aim = c.aim;
    this.turnTo_ = null;
  }

  /** How much of the way back to the camera is free, when it stands `h` higher. */
  private view(h: number): number {
    const two = this.span.lengthSq() > 0.1;
    for (let i = 3; i <= 12; i++) {
      const t = i / 12;
      p.lerpVectors(head, want, t);
      const y = p.y + h * t;
      if (this.field.blind(p.x, y, p.z, i > 7)) return Math.max(0.36, t - 0.14);
      // (both of them should be seen)
      if (!two || i > 9) continue;
      const [x, z] = [this.span.x * (1 - t), this.span.z * (1 - t)];
      if (this.field.blind(p.x + x, y, p.z + z, false) || this.field.blind(p.x - x, y, p.z - z, false)) return Math.max(0.5, t - 0.14);
    }
    return 1;
  }

  /**
   * `want` = the place this much further round. What does the land there ask for? The ground in the way:
   * higher up. A bridge they walk under: further down (`under`).
   */
  private place(turn: number): number {
    const a = this.yaw + turn;
    want.set(this.mid.x - Math.sin(a) * this.dist, this.mid.y + this.high, this.mid.z - Math.cos(a) * this.dist);
    let up = 0;
    let down = 0;
    for (let i = 3; i <= 12; i++) {
      const t = i / 12;
      p.lerpVectors(head, want, t);
      const g = this.field.ground(p.x, p.z) + (i === 12 ? 1.35 : 0.75);
      if (p.y < g) up = Math.max(up, (g - p.y) / t);
      const roof = this.field.roof(p.x, p.z, this.mid.y) - 0.45;
      if (p.y > roof) down = Math.max(down, (p.y - roof) / t);
    }
    this.under = down > 0;
    return up - down;
  }

  /**
   * How free the view would be from this much further round (0–1). (Worked out for that very place, and
   * never from where the camera happens to be: else its two choices, round it or over it, could take turns
   * spoiling each other.)
   */
  private from_(turn: number): number {
    const up = this.place(turn);
    let best = 0;
    for (const h of RISE) if ((this.under && h > 0) || (best = Math.max(best, this.view(up + h))) === 1) break;
    return best;
  }

  /** With their back against something big one films them from the side: the smallest swing that gives a free view. */
  private aside(dt: number): number {
    const now = this.from_(0);
    const good = now > (this.aim === 0 ? 0.66 : 0.84);
    this.straight = good && this.aim !== 0 ? this.straight + dt : 0;
    // (it has just made up its mind: to and fro would shake the picture)
    this.held += dt;
    if (dt > 0 && this.held < CALM) return this.aim;
    if (good && (this.aim === 0 || this.straight > CALM)) return 0;
    if (this.aim !== 0 && this.from_(this.aim) > 0.7) return this.aim;
    if (good) return 0;
    let best = now + 0.14;
    let turn = 0;
    const side = this.orbit < 0 ? -1 : 1;
    for (const a of ASIDE) for (const s of [side, -side]) {
      const f = this.from_(a * s);
      if (f > best + 0.1) {
        best = f;
        turn = a * s;
      }
    }
    return turn;
  }

  update(dt: number, o: Shoot, x: number, y: number): void {
    this.time += dt;
    // ── turn ──
    if (o.steer > 0 && dt > 0) {
      const l = Math.min(1, Math.hypot(x, y));
      if (this.turnTo_ !== null) {
        const d = turnTo(this.yaw, this.turnTo_);
        this.yaw += clamp(d * damp(6.5, dt), -4.6 * dt, 4.6 * dt);
      } else if (l > 0.2) {
        const a = Math.atan2(x, -y);
        const k = Math.abs(a);
        const rate = k < 0.12 ? 0 : k < 1.6 ? 1.75 * Math.pow((k - 0.12) / 1.48, 1.15) : lerp(1.75, 2.6, clamp((k - 1.6) / 0.8, 0, 1));
        this.yaw -= Math.sign(a) * rate * l * o.steer * dt;
      }
    }
    if (o.turn !== null && dt > 0) this.yaw += clamp(turnTo(this.yaw, o.turn) * damp(3.4, dt), -2.8 * dt, 2.8 * dt);
    // ── follow ──
    const kx = dt > 0 ? damp(15, dt) : 1;
    this.mid.x += (o.at.x - this.mid.x) * kx;
    this.mid.z += (o.at.z - this.mid.z) * kx;
    this.mid.y += (o.at.y - this.mid.y) * (dt > 0 ? damp(o.at.y < this.mid.y ? 9 : 6.5, dt) : 1);
    const ks = dt > 0 ? damp(4.5, dt) : 1;
    this.dist += (o.dist - this.dist) * ks;
    this.high += (o.high - this.high) * ks;
    this.fov += (o.fov - this.fov) * (dt > 0 ? damp(6, dt) : 1);
    this.kick *= Math.exp(-dt * 7);

    this.span.copy(o.span);
    head.set(this.mid.x, this.mid.y + 2.5, this.mid.z);
    const aim = this.aside(dt);
    if (aim !== this.aim) this.held = 0;
    this.aim = aim;
    this.orbit += (this.aim - this.orbit) * (dt > 0 ? damp(this.aim === 0 ? 1.8 : 4, dt) : 1);
    const dx = Math.sin(this.facing);
    const dz = Math.cos(this.facing);

    // ── what's in the way? The land first; then a rock or a fire: over it. A tree: in front of it ──
    const up = this.place(this.orbit);
    const { under } = this;
    let free = 0;
    let rise = 0;
    for (const h of RISE) {
      if (under && h > 0) break;
      const f = this.view(up + h);
      if (f > free + 0.1) {
        free = f;
        rise = h;
      }
      if (free === 1) break;
    }
    // up at once, and down again when it has been possible for a while
    this.lower = rise < this.over && !under ? this.lower + dt : 0;
    if (this.lower > 0 && this.lower < CALM) free = this.view(up + (rise = this.over));
    this.over = rise;
    const lift = up + rise;
    this.near += (free - this.near) * (dt > 0 ? damp(free < this.near ? 16 : 2.4, dt) : 1);
    this.lift += (lift - this.lift) * (dt > 0 ? damp(lift > this.lift || under ? 11 : 3, dt) : 1);
    want.y += this.lift;
    this.pos.lerpVectors(head, want, this.near);
    // right behind somebody's neck one only sees their neck
    this.open += (Number(!under) - this.open) * (dt > 0 ? damp(7, dt) : 1);
    this.pos.y += (1 - this.near) * 1.9 * this.open;
    const g = this.field.ground(this.pos.x, this.pos.z) + 0.9;
    if (this.pos.y < g) this.pos.y = g;

    // ── look ahead ──
    const a = o.ahead * lerp(0.6, 1, this.near);
    this.run.lerp(o.vel, dt > 0 ? damp(8, dt) : 1);
    this.look.set(this.mid.x + dx * a + this.run.x * 0.07, this.mid.y + 1.75 - this.lift * 0.1, this.mid.z + dz * a + this.run.z * 0.07);

    this.shake *= Math.exp(-dt * 6);
    const s = this.shake * 0.36 * CONFIG.look.shake;
    const t = this.time * 30;
    this.cam.position.set(this.pos.x + (Math.sin(t) + Math.sin(t * 1.7 + 1)) * 0.5 * s, this.pos.y + (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.1)) * 0.5 * s, this.pos.z + (Math.sin(t * 1.1 + 4) + Math.sin(t * 1.9)) * 0.4 * s);
    this.cam.lookAt(this.look);
    this.cam.fov = this.fov + this.kick;
    this.sharpen(o.clear);
  }

  /**
   * The camera has been moved or turned. What's closer to the lens than `clear` isn't drawn, but that mustn't go
   * for the ground: on a slope one would look straight through it, and see stars below the moon.
   */
  sharpen(clear: number): void {
    const { cam, field } = this;
    cam.updateMatrixWorld(true);
    const m = cam.matrixWorld.elements;
    const { x, y, z } = cam.position;
    const h = Math.tan((cam.fov * DEG) / 2);
    let near = clear;
    for (const k of EDGE) {
      const w = k * h * cam.aspect;
      const [dx, dy, dz] = [m[0] * w - m[4] * h - m[8], m[1] * w - m[5] * h - m[9], m[2] * w - m[6] * h - m[10]];
      for (let t = 0.3; t <= near; t += 0.2) {
        if (y + dy * t > field.ground(x + dx * t, z + dz * t) + 0.12) continue;
        near = Math.max(0.15, t - 0.25);
        break;
      }
    }
    cam.near = near;
    cam.updateProjectionMatrix();
  }
}
