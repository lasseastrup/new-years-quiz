import * as THREE from 'three';
import type { Resident } from '../worlds/resident.ts';
import { Ring } from './hunt-dirt.ts';
import type { HuntField } from './hunt-field.ts';
import type { Folk } from './hunt-folk.ts';
import type { Chest, HuntSim } from './hunt-sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: the ones who live there. Zorp flies over and beams a treasure –
//  or its carriers – up into the air, and they can steer where he drops them.
//  Børge throws giant snowballs at whoever carries. Everything they do is
//  announced on the ground, so somebody who looks where they run can get away.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, smoothstep } = THREE.MathUtils;
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
const flat = (a: THREE.Vector3, b: THREE.Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

/** What a guest tells the game. */
export interface GuestEvents {
  coming(g: Guest): void;
  /** It lands: these people, this chest (or nobody at all). */
  struck(g: Guest, at: THREE.Vector3, hit: Folk[], l: Chest | null): void;
  /** Zorp lets go again. */
  dropped(hit: Folk[], l: Chest | null): void;
}

export interface Guest {
  /** The mark on the ground: where, how wide, and how soon (0 = nothing is coming, 1 = now). */
  readonly ring: Ring;
  readonly at: THREE.Vector3;
  readonly reach: number;
  readonly k: number;
  readonly busy: boolean;
  /** Other marks that belong to it (for the scene). */
  readonly marks?: THREE.Object3D[];
  /** Should one walk on tiptoe here (0–1)? */
  hushed?(p: THREE.Vector3): number;
  /** A bang: this much of its sleep is gone (0–1). */
  startle?(k: number): void;
  /** Come now. Returns false when there's nobody worth coming for. */
  visit(): boolean;
  update(dt: number, playing: boolean): void;
  /** Right before a camera's picture is drawn: nothing of the guest may fill it. */
  before?(cam: THREE.PerspectiveCamera, first: boolean): void;
  /** The middle of the thing that flies about up there. */
  ship?(): THREE.Vector3;
}

/** Whoever carries something is the most interesting; then a chest that lies about. */
function prey(sim: HuntSim): { f: Folk | null; l: Chest | null } | null {
  let best: { f: Folk | null; l: Chest | null } | null = null;
  let top = 0;
  for (const l of sim.loots) {
    if (!l.out || l.state === 'home' || l.state === 'sky' || l.state === 'box' || l.kind === 'jack') continue;
    let v = l.state === 'held' ? 3 : l.state === 'rest' ? 1.2 : 0.5;
    const f = l.by[0] ?? null;
    if (f) {
      // most of all somebody from the team that leads, on their way home
      v += clamp((sim.score[f.team] - sim.score[f.team === 'kids' ? 'adults' : 'kids']) * 0.6, -1, 1.4);
      if (flat(l.pos, sim.camps[f.team]) < 12) v -= 2.4;
    }
    v += Math.random() * 0.6;
    if (v > top) {
      top = v;
      best = { f, l };
    }
  }
  return best;
}

// ───────────────────────────── Zorp ─────────────────────────────

/** What we need to get at inside his saucer to make him hold on for longer. */
interface ZorpInside extends Omit<Resident, 'reach'> {
  reach: number;
  blow: { t: number } | null;
  beam: { disc: THREE.Mesh; u: { uPower: { value: number } } };
  ship: THREE.Group;
}
/** His beam lands this long after he has begun (see zorp.ts), and lets go again at 1.78. */
const Z_HIT = 1.1;
const Z_KEEP = 1.5;
/** Seconds he follows somebody before he strikes, and seconds he carries them around. */
const Z_AIM = 1.5;
const Z_RIDE = 2.1;

export class Saucer implements Guest {
  readonly ring: Ring;
  readonly at = new THREE.Vector3();
  readonly reach = 3.3;
  k = 0;
  private readonly z: ZorpInside;
  private phase: 'roam' | 'aim' | 'dive' | 'ride' | 'away' = 'roam';
  private t = 0;
  private roam = Math.random() * 6;
  private target: { f: Folk | null; l: Chest | null } | null = null;
  private riders: Folk[] = [];
  private cargo: Chest | null = null;
  private readonly spot = new THREE.Vector3();
  private readonly drift = new THREE.Vector3();

  constructor(
    r: Resident,
    private readonly field: HuntField,
    private readonly sim: HuntSim,
    private readonly ev: GuestEvents,
  ) {
    this.z = r as unknown as ZorpInside;
    this.z.reach = this.reach;
    this.ring = new Ring(field, '#3dff9a');
    this.z.beam.disc.scale.setScalar(this.reach * 2.4);
    this.spot.set(r.root.position.x, 0, r.root.position.z);
  }

  get busy(): boolean {
    return this.phase !== 'roam';
  }

  visit(): boolean {
    if (this.busy) return false;
    const p = prey(this.sim);
    if (!p) return false;
    this.target = p;
    this.phase = 'aim';
    this.t = 0;
    this.at.copy((p.f ?? p.l!).pos);
    this.ev.coming(this);
    return true;
  }

  /** Where the one he's after is, and is going to be. */
  private aim(out: THREE.Vector3, ahead: number): THREE.Vector3 {
    const { f, l } = this.target!;
    // (if they have lost it meanwhile, he follows the chest)
    const who = l && (l.state === 'rest' || l.state === 'air' || l.state === 'run') ? l : l?.by[0] ?? f ?? l!;
    out.copy(who.pos).addScaledVector(v1.copy(who.vel).setY(0), ahead);
    this.field.keepIn(out, 1.5);
    out.y = this.field.floor(out.x, out.z);
    return out;
  }

  update(dt: number, playing: boolean): void {
    const root = this.z.root;
    this.t += dt;
    this.ring.update(dt);
    let high = -11;
    let speed = 1.1;
    if (this.phase !== 'roam' && !playing) {
      this.letGo();
      this.phase = 'roam';
      this.k = 0;
    }
    if (this.phase === 'roam') {
      // round and round over the field, a searchlight looking for gold
      this.roam += dt * 0.16;
      this.spot.set(Math.cos(this.roam) * this.field.plan.hx * 0.62, 0, Math.sin(this.roam) * this.field.plan.hz * 0.66);
      if (!playing) this.spot.set(this.home.x, 0, this.home.z);
      if (!playing) high = 0;
      this.z.awake = playing ? 0.55 : 0.3;
    } else if (this.phase === 'aim') {
      // the ring runs after them, a little slower than they can run
      this.aim(v0, 0.35);
      const d = flat(this.at, v0);
      const step = Math.min(d, (4 + d * 2.4) * dt);
      if (d > 1e-3) {
        this.at.x += ((v0.x - this.at.x) / d) * step;
        this.at.z += ((v0.z - this.at.z) / d) * step;
      }
      this.at.y = this.field.floor(this.at.x, this.at.z);
      this.k = 0.04 + 0.4 * clamp(this.t / Z_AIM, 0, 1);
      this.ring.place(this.at.x, this.at.z, this.reach);
      // (never right above it: he comes in at a slant)
      v1.set(this.at.x, 0, this.at.z).normalize().multiplyScalar(-5);
      this.spot.set(this.at.x + (v1.x || 5), 0, this.at.z + v1.z);
      high = 0;
      speed = 3.2;
      this.z.awake = 1;
      this.z.watch(this.at);
      if (this.t > Z_AIM) {
        this.phase = 'dive';
        this.t = 0;
        void this.z.strike(this.at, () => this.phase === 'dive' && this.grab());
      }
    } else if (this.phase === 'dive') {
      this.k = 0.44 + 0.56 * clamp(this.t / Z_HIT, 0, 1);
      high = root.position.y;
      this.lay();
      if (this.t > Z_HIT + 0.6) this.phase = 'away';
    } else if (this.phase === 'ride') {
      this.k = 0;
      this.ride(dt);
      high = root.position.y;
      this.lay();
    } else {
      this.k = 0;
      if (this.t > 1.6) {
        this.phase = 'roam';
        this.roam = Math.atan2(root.position.z, root.position.x);
      }
    }
    this.ring.k = this.k;
    if (this.phase === 'roam' || this.phase === 'aim') {
      const k = damp(speed, dt);
      root.position.x += (this.spot.x - root.position.x) * k;
      root.position.z += (this.spot.z - root.position.z) * k;
    }
    root.position.y += (high - root.position.y) * damp(2.6, dt);
  }
  private readonly home = new THREE.Vector3(13, 0, -30);

  private readonly hull = new THREE.Vector3();
  ship(): THREE.Vector3 {
    const { root, ship } = this.z;
    return this.hull.copy(ship.position).multiplyScalar(root.scale.x).add(root.position);
  }

  /** How bright the light is this frame (his own update has just set it). */
  private bright = 0;
  before(cam: THREE.PerspectiveCamera, first: boolean): void {
    const { root, ship, beam } = this.z;
    if (first) this.bright = beam.u.uPower.value;
    // a camera inside the hull sees nothing but tin, and one inside the light nothing but green
    v0.copy(ship.position).multiplyScalar(root.scale.x);
    const y = root.position.y + v0.y;
    const away = Math.hypot(cam.position.x - root.position.x - v0.x, cam.position.z - root.position.z - v0.z);
    ship.visible = away > 8.2 || cam.position.y < y - 4.5 || cam.position.y > y + 6;
    beam.u.uPower.value = this.bright * (this.busy ? 1 : 0.25 + 0.55 * smoothstep(away, 9, 26));
  }

  /** Everybody in the ring goes up. */
  private grab(): void {
    this.riders = [];
    this.cargo = null;
    for (const l of this.sim.loots) {
      if ((l.state === 'rest' || l.state === 'air' || l.state === 'held' || l.state === 'run') && l.kind !== 'gold' && l.kind !== 'jack' && flat(l.pos, this.at) < this.reach + 0.6 && l.pos.y < this.at.y + 7) {
        this.sim.release(l);
        l.set('beam');
        l.last = null;
        this.cargo = l;
        break;
      }
    }
    for (const f of this.sim.folks) {
      if (flat(f.pos, this.at) > this.reach + 0.3 || f.pos.y > this.at.y + 5 || f.mode === 'lifted' || f.mode === 'knock') continue;
      if (f.loot) this.sim.release(f.loot);
      f.lift();
      this.riders.push(f);
    }
    // chests that lost their bearers without being in the light themselves
    for (const l of this.sim.loots) if (l.state === 'held' && l.by.length === 0) this.sim.spill(l, 0, 0, 0.3);
    this.ev.struck(this, this.at, this.riders, this.cargo);
    if (this.riders.length || this.cargo) {
      this.phase = 'ride';
      this.t = 0;
      this.drift.set(-this.at.x, 0, -this.at.z).normalize().multiplyScalar(3);
    } else this.phase = 'away';
  }

  /** Up in the light, round and round. Whoever is in it steers with the stick. */
  private ride(dt: number): void {
    const root = this.z.root;
    if (this.z.blow) this.z.blow.t = Math.min(this.z.blow.t, Z_KEEP);
    v0.set(0, 0, 0);
    let n = 0;
    for (const f of this.riders) {
      if (f.want.length() < 0.2) continue;
      v0.add(f.want);
      n++;
    }
    if (n) v0.multiplyScalar(11 / n);
    else v0.copy(this.drift);
    this.drift.lerp(v0, damp(4, dt));
    const [x0, z0] = [this.at.x, this.at.z];
    this.at.addScaledVector(this.drift, dt);
    this.field.keepIn(this.at, 3);
    this.at.y = this.field.floor(this.at.x, this.at.z);
    root.position.x += this.at.x - x0;
    root.position.z += this.at.z - z0;
    root.position.y += (this.at.y - root.position.y) * damp(5, dt);
    const up = smoothstep(this.t, 0, 0.5) * 3.1;
    const all = this.riders.length + (this.cargo ? 1 : 0);
    this.riders.forEach((f, i) => {
      const a = this.t * 2.6 + (i / all) * Math.PI * 2;
      const r = all > 1 ? 1.5 : 0.3;
      const k = damp(7, dt);
      f.pos.x += (this.at.x + Math.cos(a) * r - f.pos.x) * k;
      f.pos.z += (this.at.z + Math.sin(a) * r - f.pos.z) * k;
      f.pos.y += (this.at.y + up + Math.sin(this.t * 5 + i * 2) * 0.4 - f.pos.y) * k;
      f.vel.copy(this.drift);
      f.face += dt * 3.4;
    });
    const l = this.cargo;
    if (l) {
      const a = this.t * 2.6 + ((all - 1) / all) * Math.PI * 2;
      const r = all > 1 ? 1.5 : 0;
      const k = damp(7, dt);
      l.pos.x += (this.at.x + Math.cos(a) * r - l.pos.x) * k;
      l.pos.z += (this.at.z + Math.sin(a) * r - l.pos.z) * k;
      l.pos.y += (this.at.y + up * 0.8 + Math.sin(this.t * 4 + 4) * 0.4 - l.pos.y) * k;
      l.spin.set(0.9, 2.6, 0.5);
      l.roll(dt);
    }
    if (this.t > Z_RIDE) {
      this.letGo();
      this.phase = 'away';
      this.t = 0;
    }
  }

  private letGo(): void {
    if (!this.riders.length && !this.cargo) return;
    this.riders.forEach((f, i) => f.drop(this.drift.x * 0.4 + (i ? 2 : -2), this.drift.z * 0.4));
    const l = this.cargo;
    if (l && l.state === 'beam') {
      l.toss(v0.set(this.drift.x * 0.35, 1.5, this.drift.z * 0.35), 0.4);
      l.hot = 0.5;
      l.from = l.to = null;
    }
    this.ev.dropped(this.riders, this.cargo);
    this.riders = [];
    this.cargo = null;
  }

  /** The pool of light lies on the ground, wherever he has flown to. */
  private lay(): void {
    const disc = this.z.beam.disc;
    const p = disc.geometry.attributes.position as THREE.BufferAttribute;
    disc.getWorldPosition(v0);
    const s = disc.scale.x * this.z.root.scale.x;
    const [c, n] = [Math.cos(this.z.root.rotation.y), Math.sin(this.z.root.rotation.y)];
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i) * s, p.getZ(i) * s];
      p.setY(i, (this.field.floor(v0.x + x * c + z * n, v0.z - x * n + z * c) + 0.08 - v0.y) / s);
    }
    p.needsUpdate = true;
  }
}

// ───────────────────────────── Børge ─────────────────────────────

interface TrollInside extends Resident {
  blow: { to: THREE.Vector3; t: number } | null;
}
/** The ball leaves his hands and lands this long after he has begun (see troll.ts). */
const B_GO = 1.26;
const B_HIT = 2.0;

export class Snowballs implements Guest {
  readonly ring: Ring;
  readonly at = new THREE.Vector3();
  readonly reach: number;
  k = 0;
  private readonly b: TrollInside;
  /** Snowballs left of this visit. */
  private left = 0;
  private pause = 0;
  private target: Folk | null = null;
  private throwing = false;

  constructor(
    r: Resident,
    private readonly field: HuntField,
    private readonly sim: HuntSim,
    private readonly ev: GuestEvents,
  ) {
    this.b = r as unknown as TrollInside;
    this.reach = r.reach;
    this.ring = new Ring(field, '#ff3a2a');
  }

  get busy(): boolean {
    return this.left > 0 || this.throwing;
  }

  visit(): boolean {
    if (this.busy) return false;
    this.left = 3;
    this.pause = 0;
    this.ev.coming(this);
    return true;
  }

  /** Whoever carries; otherwise somebody from the team that leads. */
  private pick(): Folk {
    const p = prey(this.sim);
    if (p?.f) return p.f;
    const { kids, adults } = this.sim.score;
    const list = this.sim.folks.filter((f) => f.mode === 'run' && (kids === adults || (f.team === 'kids') === kids > adults));
    return list[Math.floor(Math.random() * list.length)] ?? this.sim.folks[0];
  }

  update(dt: number, playing: boolean): void {
    this.ring.update(dt);
    this.b.awake = this.busy ? 1 : playing ? 0.55 : 0.3;
    if (!playing) this.left = 0;
    if (!this.throwing) {
      this.k = 0;
      this.ring.k = 0;
      if (this.left > 0 && (this.pause -= dt) <= 0) {
        this.left--;
        this.throwing = true;
        this.target = this.pick();
        this.at.copy(this.target.pos);
        void this.b.strike(this.at, () => this.land()).then(() => {
          this.throwing = false;
          this.pause = 0.5;
        });
      }
      return;
    }
    const s = this.b.blow;
    if (!s) return;
    if (s.t < B_GO && this.target) {
      // he aims at where they're going to be – until he lets go
      const f = this.target;
      const T = (B_HIT - s.t) * 0.8;
      v0.set(f.pos.x + f.vel.x * T, 0, f.pos.z + f.vel.z * T);
      this.field.keepIn(v0, 1.5);
      this.at.x += (v0.x - this.at.x) * damp(7, dt);
      this.at.z += (v0.z - this.at.z) * damp(7, dt);
      this.at.y = this.field.floor(this.at.x, this.at.z);
      this.b.root.updateWorldMatrix(true, false);
      s.to.copy(this.b.root.worldToLocal(v0.copy(this.at)));
      this.b.watch(this.at);
    }
    this.k = s.t < B_HIT ? 0.05 + 0.95 * Math.pow(clamp(s.t / B_HIT, 0, 1), 1.4) : 0;
    this.ring.place(this.at.x, this.at.z, this.reach);
    this.ring.k = this.k;
  }

  private land(): void {
    this.k = 0;
    this.ring.k = 0;
    const hit: Folk[] = [];
    let got: Chest | null = null;
    for (const f of this.sim.folks) {
      if (flat(f.pos, this.at) > this.reach + 0.35 || f.pos.y > this.at.y + 4 || (f.mode !== 'run' && f.mode !== 'dive')) continue;
      if (f.loot) {
        got = f.loot;
        this.sim.spill(f.loot, (f.pos.x - this.at.x) * 0.3, (f.pos.z - this.at.z) * 0.3, 0.9);
      }
      f.freeze();
      hit.push(f);
    }
    this.ev.struck(this, this.at, hit, got);
  }
}

/** For the computer's players: which way out of the ring, if one is standing in it? */
export function wayOut(g: Guest | null, p: THREE.Vector3, out: THREE.Vector3): boolean {
  if (!g || g.k <= 0) return false;
  const d = flat(p, g.at);
  if (d > g.reach + 1.4) return false;
  out.set(p.x - g.at.x, 0, p.z - g.at.z);
  if (d < 0.3) out.set(1, 0, 0);
  out.normalize();
  return true;
}
