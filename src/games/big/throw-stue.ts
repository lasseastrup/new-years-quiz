import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { KAST, KAST_TEKST } from '../../content/spil/kast.ts';
import type { Motor } from '../../engine/audio.ts';
import { surface } from '../../engine/gfx/surface.ts';
import { otherTeam } from '../../engine/state.ts';
import { ease, pick } from '../../engine/util.ts';
import { ball } from '../../figures/shapes.ts';
import type { Player } from '../arcade/arcade.ts';
import { Build, pillow } from '../worlds/kit.ts';
import { tigerRug } from '../worlds/stue.ts';
import type { Runner, Solid } from './court.ts';
import { cushion, letterBlock, quilt } from './courts.ts';
import { Finn } from './finn.ts';
import { Flutter, feather } from './flutter.ts';
import { ThrowGame, type Shot } from './throw.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KASTEKAMPEN I STUEN – a pillow fight on a patchwork quilt. The pillows burst
//  in clouds of feathers, everybody falls over the tiger, and now and then
//  Kurt's cousin Finn comes to vacuum. He takes everything. Also people.
// ─────────────────────────────────────────────────────────────────────────────

interface Tower {
  solid: Solid;
  blocks: THREE.Object3D[];
  size: number;
  x: number;
  z: number;
  letters: string[];
  color: string;
}
interface Loose {
  o: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
  r: number;
}
/** Somebody inside Finn: how long, and how big they were. */
interface Meal {
  r: Runner;
  t: number;
  from: THREE.Vector3;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const FEATHERS = ['#ffffff', '#fff4e0', '#f4ecff'];
/** Seconds Finn works, and seconds in his belly. */
const SHIFT = 12;
const INSIDE = 1.25;

export class PillowGame extends ThrowGame {
  private towers: Tower[] = [];
  private loose: Loose[] = [];
  private flutter!: Flutter;
  private tiger!: { root: THREE.Object3D; head: THREE.Group; x: number; z: number; r: number; jolt: number; cool: number; trips: number };
  private cushions: { o: THREE.Object3D; jolt: number; solid: Solid }[] = [];
  private finn!: Finn;
  private vac = { on: false, t: 0, side: 1, leaving: false, turn: 0, mad: 0, foe: null as Runner | null, solid: { x: 0, z: 0, r: 1.75, h: 2.9, off: true } as Solid, visits: 0, eaten: 0, bump: 0, aim: 0 };
  private meals: Meal[] = [];
  private motor: Motor | null = null;

  // ═════════════════════════════ the court ═════════════════════════════

  protected layCourt(): void {
    const { mats } = this.land;
    const q = quilt(13, 7, 1.9);
    this.court = q.height;
    this.plant(q.root);
    this.flutter = new Flutter(520, feather(), surface(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide }), { rim: '#ffe8c8', rimK: 0.4, wrap: 0.2 }), (x, z) => (Math.abs(x) < this.hx && Math.abs(z) < this.hz ? this.court(x, z) : 0.06));
    this.view.scene.add(this.flutter.mesh);
    // the tiger: somebody always trips over it
    const t = tigerRug();
    const [tx, tz, s] = [0.4, 1.2, 0.72];
    t.root.position.set(tx, this.court(tx, tz) - 0.05, tz);
    t.root.rotation.y = 0.32;
    t.root.scale.setScalar(s);
    this.plant(t.root);
    this.tiger = { root: t.root, head: t.head, x: tx, z: tz, r: 1.55 * s, jolt: 0, cool: 0, trips: 0 };
    // two big cushions at the back, two towers of blocks in front
    const pillows: [number, number, number, string, string][] = [
      [-6.6, -2.6, 0.5, '#e0a63e', '#fff2d8'],
      [6.6, -2.6, -0.5, '#3f7f86', '#e9f4ee'],
    ];
    for (const [x, z, rot, c, p] of pillows) {
      const o = cushion(mats, 4.4, 3.5, 1.15, c, p);
      o.position.set(x, this.court(x, z) - 0.12, z);
      o.rotation.set(-0.1, rot, 0, 'YXZ');
      this.plant(o);
      const solid: Solid = { x, z, r: 0.45, hx: 1.75, hz: 0.12, rot, h: 3.5 };
      this.solids.push(solid);
      this.cushions.push({ o, jolt: 0, solid });
    }
    const letters: [number, number, string, string][] = [
      [-5.6, 2.9, String(CONFIG.year + 1).slice(0, 2), '#d8433b'],
      [5.6, 2.9, String(CONFIG.year + 1).slice(2), '#2f74c0'],
    ];
    for (const [x, z, text, color] of letters) {
      const tower: Tower = { solid: { x, z, r: 0.25, hx: 0.675, hz: 0.675, h: 0, off: true }, blocks: [], size: 1.55, x, z, letters: [...text].reverse(), color };
      this.solids.push(tower.solid);
      this.towers.push(tower);
      this.stack(tower, false);
    }
    // Finn waits in his cupboard until somebody makes a mess
    this.finn = new Finn(mats);
    this.finn.root.visible = false;
    this.finn.root.scale.setScalar(1.12);
    this.plant(this.finn.root);
    this.solids.push(this.vac.solid);
  }

  /** Build a tower again (`fall`: the blocks drop into place one by one). */
  private stack(t: Tower, fall: boolean): void {
    const y = this.court(t.x, t.z) - 0.06;
    const have = t.blocks.length;
    for (let i = have; i < t.letters.length; i++) {
      const b = letterBlock(this.land.mats, t.size, t.color, t.letters[i]);
      const to = y + t.size * (i + 0.5);
      b.position.set(t.x + (i % 2 ? 0.08 : -0.05), to, t.z);
      b.rotation.y = (i % 2 ? 0.12 : -0.08) + (t.x < 0 ? 0.12 : -0.12);
      this.plant(b);
      t.blocks.push(b);
      if (!fall) continue;
      b.position.y = 16;
      void this.tl.tween(
        0.5,
        (k) => (b.position.y = to + (16 - to) * (1 - k * k)),
        ease.linear,
        (i - have) * 0.22,
      ).then(() => {
        if (!this.alive || this.phase !== 'play') return;
        this.sound('pin', { vol: 0.5, pitch: 0.7 });
        this.puff(v0.set(t.x, to - t.size * 0.5, t.z), 4);
        this.shake(0.12);
      });
    }
    t.solid.h = t.size * t.letters.length + 0.3;
    t.solid.off = false;
  }

  protected ammo(r: Runner, size: number): THREE.Object3D {
    const { mats } = this.land;
    const g = new THREE.Group();
    const b = new Build();
    const c = r.p.color;
    // a ticking of stripes in the team's colour
    b.add(mats.get('cloth', 0.45, { tint: 0.15 }), pillow(1.9, 0.95, 1.35, 0.8, 22), (x, _y, _z, out) => out.set(Math.abs(((x + 4) % 0.42) - 0.21) < 0.095 ? c : '#f3e9da'));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(mats.get('cloth', 0.5), ball(0.11, 10, 8), '#ffd76a', [x * 0.93, 0, z * 0.66]);
    b.into(g);
    g.scale.setScalar(size);
    return g;
  }

  protected holdIt(o: THREE.Object3D, s: number): void {
    o.position.set(0, -0.62 - s * 0.42, -0.05);
    o.rotation.set(1.3, 0, 0.2);
  }

  // ═════════════════════════════ pillows ═════════════════════════════

  protected flying(s: Shot, dt: number): void {
    s.trickle -= dt;
    if (s.trickle > 0) return;
    s.trickle = s.mega ? 0.04 : 0.11;
    this.flutter.burst(s.pos, 1, 1.5, 0.5);
  }

  /** It lands on the floor and stays there for a while. */
  protected onFloor(s: Shot): void {
    if (s.mega) {
      this.burst(s, null);
      return;
    }
    s.live = false;
    s.pos.y = this.floorY(s.pos) + 0.3 * s.size;
    s.mesh.position.copy(s.pos);
    s.mesh.rotation.set((Math.random() - 0.5) * 0.3, s.mesh.rotation.y, (Math.random() - 0.5) * 0.3);
    this.flutter.burst(s.pos, 4, 2.5, 0.6);
    this.sound('stamp', { vol: 0.25, pitch: 0.8 + Math.random() * 0.3 });
    this.puff(s.pos, 3);
    // not too many of them
    const lying = this.shots.filter((x) => !x.live && x.rest < 8);
    if (lying.length > 9) lying[0].rest = 8;
  }

  /** The pillow bursts: feathers everywhere. A giant one also takes those who stand close. */
  protected burst(s: Shot, first: Runner | null): void {
    this.flutter.burst(s.pos, s.mega ? 90 : 34, s.mega ? 11 : 7, 0.8, FEATHERS, s.vel);
    this.smoke.emit(s.pos, { count: s.mega ? 14 : 6, colors: ['#ffffff', '#fff1dd'], size: [0.8, 1.5 * s.size], life: [0.3, 0.6], spread: 3 + s.size * 2, drag: 4, grow: 1.8 });
    if (s.mega) {
      this.shake(0.8);
      this.sound('boom', { vol: 0.4, pitch: 1.2 });
      this.blast(s, 3.4, first);
    }
    this.removeShot(s);
  }

  protected hitCover(s: Shot, solid: Solid): void {
    if (solid === this.vac.solid) {
      this.annoy(s);
      return;
    }
    const t = this.towers.find((x) => x.solid === solid);
    const c = this.cushions.find((x) => x.solid === solid);
    if (c) {
      // straight back where it came from, tired
      c.jolt = 1;
      s.vel.multiplyScalar(-0.28);
      s.vel.y = 3;
      s.pos.addScaledVector(s.vel, 0.06);
      this.sound('stamp', { vol: 0.5, pitch: 0.7 });
      if (s.mega) this.burst(s, null);
      else if (Math.hypot(s.vel.x, s.vel.z) < 3) this.onFloor(s);
      return;
    }
    if (t) {
      const top = t.blocks.pop();
      if (top) {
        this.toss(t, top, s.vel.x * 0.35, 6 + Math.random() * 3, s.vel.z * 0.35);
        solid.h -= t.size;
        if (!t.blocks.length) solid.off = true;
      }
      this.sound('pin', { vol: 0.7, pitch: 0.8 });
    }
    this.flutter.burst(s.pos, 8, 4, 0.6);
    this.shake(0.15);
    if (s.mega) this.burst(s, null);
    else {
      s.vel.multiplyScalar(-0.2);
      s.vel.y = 2;
      this.onFloor(s);
    }
  }

  // ═════════════════════════════ what stands on the court ═════════════════════════════

  private toss(t: Tower, o: THREE.Object3D, x: number, y: number, z: number): void {
    this.loose.push({ o, vel: new THREE.Vector3(x, y, z), spin: new THREE.Vector3(Math.random() * 10 - 5, Math.random() * 7 - 3.5, Math.random() * 10 - 5), t: 0, r: t.size / 2 });
  }

  /** A whole tower goes flying. */
  private topple(t: Tower, x: number, z: number, power = 3): void {
    if (t.solid.off) return;
    for (const b of t.blocks.splice(0)) this.toss(t, b, (t.x - x) * power + Math.random() * 6 - 3, 8 + Math.random() * 4, (t.z - z) * power + Math.random() * 6 - 3);
    t.solid.off = true;
    this.sound('shatter', { vol: 0.3, pitch: 0.6 });
    this.sound('pin', { vol: 0.7, pitch: 0.7 });
  }

  private moveLoose(dt: number): void {
    for (const c of this.cushions) {
      c.jolt = Math.max(0, c.jolt - dt * 2.2);
      c.o.rotation.x = -0.1 + Math.sin(c.jolt * 18) * 0.12 * c.jolt;
    }
    for (const l of this.loose) {
      l.t += dt;
      l.vel.y -= 26 * dt;
      l.o.position.addScaledVector(l.vel, dt);
      l.o.rotation.x += l.spin.x * dt;
      l.o.rotation.y += l.spin.y * dt;
      l.o.rotation.z += l.spin.z * dt;
      const g = this.floorY(l.o.position) + l.r;
      if (l.o.position.y < g) {
        l.o.position.y = g;
        if (l.vel.y < -3) this.sound('pin', { vol: 0.3, pitch: 0.7 + Math.random() * 0.4 });
        l.vel.y = Math.abs(l.vel.y) > 3 ? -l.vel.y * 0.4 : 0;
        l.vel.x *= 0.7;
        l.vel.z *= 0.7;
        l.spin.multiplyScalar(0.55);
        if (l.vel.lengthSq() < 0.5) {
          // it comes to rest on a side
          for (const k of ['x', 'z'] as const) {
            const to = Math.round(l.o.rotation[k] / (Math.PI / 2)) * (Math.PI / 2);
            l.o.rotation[k] += (to - l.o.rotation[k]) * Math.min(1, dt * 12);
          }
          l.spin.set(0, 0, 0);
        }
      }
      if (l.t > 4) l.o.scale.setScalar(Math.max(0.001, 1 - (l.t - 4) * 2));
      if (l.t > 4.5) l.o.removeFromParent();
    }
    this.loose = this.loose.filter((l) => l.t <= 4.5);
  }

  private tigerTrips(dt: number): void {
    const t = this.tiger;
    t.jolt = Math.max(0, t.jolt - dt * 2);
    t.cool = Math.max(0, t.cool - dt);
    t.head.rotation.x = Math.sin(t.jolt * 16) * 0.25 * t.jolt;
    t.head.rotation.y = Math.sin(t.jolt * 13) * 0.2 * t.jolt;
    for (const r of this.runners) {
      if (!this.able(r) || this.rolling(r) || r.y > 0.4) continue;
      const v = Math.hypot(r.vel.x, r.vel.z);
      if (Math.hypot(r.pos.x - t.x, r.pos.z - t.z) > t.r + 0.35 || v < 3.2 || r.safe > 0) continue;
      this.trip(r);
      r.safe = Math.max(r.safe, 0.35);
      t.jolt = 1;
      t.trips++;
      this.sound('bump', { vol: 0.8, pitch: 0.7 });
      this.sound('squeak', { vol: 0.5, pitch: 0.8 });
      this.popAt(v0.set(r.pos.x, r.pos.y + 3.2, r.pos.z), KAST_TEKST.trip, 'bad');
      this.show.state.count(r.p.member, 'falls');
      this.show.input.rumble(r.p.team, 0.6, 0.4, 180, r.p.slot);
      if (t.cool <= 0) {
        t.cool = 14;
        this.comment(t.trips === 1 ? KAST.tiger1 : pick([KAST.tiger2, KAST.tiger3]), t.trips === 1);
      }
    }
  }

  // ═════════════════════════════ Finn ═════════════════════════════

  protected makeTrouble(): void {
    const v = this.vac;
    if (v.on) return;
    // from the side where the most people are, of course
    v.side = this.runners.reduce((s, r) => s + r.pos.x, 0) > 0 ? 1 : -1;
    v.on = true;
    v.t = 0;
    v.leaving = false;
    v.turn = 0;
    v.mad = 0;
    v.foe = null;
    const f = this.finn;
    f.pos.set(v.side * (this.hx + 6), 0, 0.4);
    f.heading = f.want = -v.side * (Math.PI / 2);
    f.speed = 6;
    f.root.visible = true;
    f.feel('glad', 1);
    v.solid.off = false;
    this.motor ??= this.show.audio.motor(0);
    this.message(KAST_TEKST.vac, 'warn', 1.8);
    this.comment(v.visits++ ? KAST.vac2 : KAST.vac1, true);
    this.sound('boot', { vol: 0.5, pitch: 1.3 });
  }

  private annoy(s: Shot): void {
    const v = this.vac;
    if (s.mega) {
      this.finn.whirl(1.6);
      this.flutter.burst(v0.copy(this.finn.pos).setY(this.finn.pos.y + 2), 50, 9, 0.7, FEATHERS);
      this.burst(s, null);
    } else {
      this.finn.gulp(-0.7);
      this.finn.feel('sur', 4);
      v.mad = 4;
      v.foe = s.by;
      v.turn = 0;
      s.vel.multiplyScalar(-0.25);
      s.vel.y = 4;
      this.onFloor(s);
    }
    this.sound('error', { vol: 0.5, pitch: 1.4 });
    this.sound('stamp', { vol: 0.6, pitch: 0.6 });
    this.popAt(v0.copy(this.finn.pos).setY(this.finn.pos.y + 4.2), '💢', 'bad');
  }

  private vacuum(dt: number): void {
    const v = this.vac;
    const f = this.finn;
    this.digest(dt);
    if (!v.on) return;
    v.t += dt;
    v.turn -= dt;
    v.mad = Math.max(0, v.mad - dt);
    v.bump = Math.max(0, v.bump - dt);
    if (!v.leaving && v.t > SHIFT) {
      v.leaving = true;
      v.side = f.pos.x > 0 ? 1 : -1;
      f.feel('maet', 5);
    }
    if (v.leaving) f.want = Math.atan2(v.side * 30 - f.pos.x, 0.5 - f.pos.z);
    else if (!f.dizzy && v.turn <= 0 && v.t > 1.2) {
      // off after somebody – most of all somebody who threw something at him
      const prey = v.mad > 0 && v.foe && this.able(v.foe) ? v.foe : pick(this.runners.filter((r) => this.able(r)));
      v.turn = v.mad > 0 ? 0.15 : 0.7 + Math.random() * 1.1;
      if (prey && (v.mad > 0 || Math.random() < 0.7)) {
        f.want = Math.atan2(prey.pos.x + prey.vel.x * 0.3 - f.pos.x, prey.pos.z + prey.vel.z * 0.3 - f.pos.z);
        f.gaze = prey.pos;
      } else {
        f.want = Math.atan2((Math.random() * 2 - 1) * (this.hx - 4) - f.pos.x, (Math.random() * 2 - 1) * (this.hz - 3) - f.pos.z);
        f.gaze = null;
      }
    }
    f.update(dt, v.leaving ? 8 : v.mad > 0 ? 6.9 : 5.3, (x, z) => this.floorY(v1.set(x, 0, z)));
    // what's in his way: the edge, the big cushions and the tiger
    if (!v.leaving && v.t > 1) {
      const [mx, mz] = [this.hx - f.r + 0.2, this.hz - f.r + 0.5];
      let hit = Math.abs(f.pos.x) > mx || Math.abs(f.pos.z) > mz;
      const fresh = v.bump <= 0;
      if (hit) {
        f.pos.x = THREE.MathUtils.clamp(f.pos.x, -mx, mx);
        f.pos.z = THREE.MathUtils.clamp(f.pos.z, -mz, mz);
      }
      const t = this.tiger;
      const d = Math.hypot(f.pos.x - t.x, f.pos.z - t.z);
      if (d < 1.2 + f.r) {
        f.pos.x = t.x + ((f.pos.x - t.x) / d) * (1.2 + f.r);
        f.pos.z = t.z + ((f.pos.z - t.z) / d) * (1.2 + f.r);
        if (fresh) t.jolt = 1;
        hit = true;
      }
      for (const c of this.cushions) {
        const o = Math.hypot(f.pos.x - c.solid.x, f.pos.z - c.solid.z);
        if (o > 1.5 + f.r) continue;
        f.pos.x = c.solid.x + ((f.pos.x - c.solid.x) / o) * (1.5 + f.r);
        f.pos.z = c.solid.z + ((f.pos.z - c.solid.z) / o) * (1.5 + f.r);
        if (fresh) c.jolt = 1;
        hit = true;
      }
      if (hit && !f.dizzy) {
        if (fresh) {
          v.bump = 0.5;
          // (chosen once per bump: a new roll of the dice in every picture would make him twitch)
          v.aim = (Math.random() - 0.5) * 6;
          this.sound('bump', { vol: 0.6, pitch: 0.8 });
          f.gulp(0.25);
          f.speed = -2.4;
        }
        f.want = Math.atan2(f.pos.x > 0 ? -f.pos.x - 4 : 4 - f.pos.x, -f.pos.z * 1.5 + v.aim);
        v.turn = 0.7;
      }
    }
    // the towers of blocks are not in his way. They were
    for (const t of this.towers) if (Math.hypot(f.pos.x - t.x, f.pos.z - t.z) < f.r + 0.8) this.topple(t, f.pos.x, f.pos.z, 2.2);
    v.solid.x = f.pos.x;
    v.solid.z = f.pos.z;

    // he takes everything that lies on the floor…
    f.mouth(v0);
    const got = this.flutter.suck(v0.x, v0.z, 3.1, dt);
    if (got) f.gulp(0.04 * got);
    for (const s of this.shots) {
      if (s.live || s.rest > 8) continue;
      const dx = v0.x - s.pos.x;
      const dz = v0.z - s.pos.z;
      const d = Math.hypot(dx, dz);
      if (d > 3.2) continue;
      s.pos.x += (dx / d) * dt * (3 + (3.2 - d) * 5);
      s.pos.z += (dz / d) * dt * (3 + (3.2 - d) * 5);
      s.mesh.position.set(s.pos.x, s.pos.y, s.pos.z);
      s.mesh.rotation.y += dt * 8;
      s.mesh.scale.multiplyScalar(0.4 + 0.6 * Math.min(1, d / 1.6));
      if (d > 0.7) continue;
      this.removeShot(s);
      f.gulp(0.6);
      f.feel('sug', 0.5);
      this.sound('pop', { vol: 0.5, pitch: 0.6 });
    }
    // …dust is pulled along in front of him…
    if (Math.random() < dt * 40) {
      const a = f.heading + (Math.random() - 0.5) * 1.5;
      const d = 1.4 + Math.random() * 1.5;
      this.smoke.emit(v1.set(v0.x + Math.sin(a) * d, f.pos.y + 0.35, v0.z + Math.cos(a) * d), { count: 1, colors: ['#fff6e8'], size: [0.3, 0.55], life: [0.22, 0.3], vel: new THREE.Vector3(-Math.sin(a) * d * 3.6, 0, -Math.cos(a) * d * 3.6), grow: 0.6 });
    }
    // …and everybody who stands on it
    if (this.phase === 'play' && !f.dizzy)
      for (const r of this.runners) {
        if (r.carried || this.rolling(r) || r.safe > 0 || r.flat > 0 || r.y > 1.2) continue;
        const dx = r.pos.x - f.pos.x;
        const dz = r.pos.z - f.pos.z;
        const d = Math.hypot(dx, dz);
        if (d > f.r + 1 || (dx * Math.sin(f.heading) + dz * Math.cos(f.heading)) / d < 0.5) continue;
        this.swallow(r);
      }
    this.motor?.set(0.75 + Math.abs(f.speed) * 0.08 + (v.mad > 0 ? 0.35 : 0), v.mad > 0 ? 0.4 : 0, 0.75 * Math.min(1, v.t));
    if (v.leaving && Math.abs(f.pos.x) > this.hx + 8 && !this.meals.length) this.goHome();
  }

  private goHome(): void {
    const v = this.vac;
    v.on = false;
    v.solid.off = true;
    this.finn.root.visible = false;
    this.motor?.set(0, 0, 0);
    // he tidies up after himself: the blocks are put back
    if (this.phase === 'play') for (const t of this.towers) if (t.blocks.length < t.letters.length) this.stack(t, true);
  }

  private swallow(r: Runner): void {
    const f = this.finn;
    this.pickUp(r);
    this.meals.push({ r, t: 0, from: r.p.fig.root.position.clone() });
    f.feel('sug', 0.5);
    this.vac.eaten++;
    this.vac.mad = 0;
    r.p.fig.mood('scream', 1);
    this.sound('svup', { vol: 1.1, pitch: 0.7 });
    this.sound('slap', { vol: 0.5, pitch: 0.7, delay: 0.2 });
    this.popAt(v0.set(r.pos.x, r.pos.y + 3.6, r.pos.z), KAST_TEKST.suck, 'bad');
    this.show.input.rumble(r.p.team, 1, 1, 500, r.p.slot);
    this.show.state.count(r.p.member, 'taken');
    this.shake(0.3);
    const o = otherTeam(r.p.team);
    this.addPoints(o, 1);
    if (this.vac.eaten === 1) this.comment(KAST.vac3, true);
  }

  /** In he goes, round and round, and out through the lid. */
  private digest(dt: number): void {
    const f = this.finn;
    for (const m of this.meals) {
      const { r } = m;
      const { fig } = r.p;
      const was = m.t;
      m.t += dt;
      const k = Math.min(1, m.t / 0.26);
      f.mouth(v0);
      if (k < 1) {
        // thin as a noodle, feet first
        fig.root.position.lerpVectors(m.from, v0, k * k);
        fig.root.rotation.set(-1.3 * k, f.heading, 0);
        fig.root.scale.set(this.size * (1 - 0.72 * k), this.size * (1 + 0.5 * k), this.size * (1 - 0.72 * k));
      } else if (was < 0.26) {
        fig.root.visible = false;
        f.gulp(1.5);
        f.feel('maet', INSIDE);
      }
      r.pos.set(f.pos.x, f.pos.y, f.pos.z);
      if (k >= 1 && Math.floor(m.t * 5) !== Math.floor(was * 5)) f.gulp(0.45);
      if (m.t < INSIDE) continue;
      this.spitOut(r);
    }
    this.meals = this.meals.filter((m) => m.r.carried);
  }

  private spitOut(r: Runner): void {
    const f = this.finn;
    const { fig } = r.p;
    const a = f.heading + Math.PI + (Math.random() - 0.5) * 1.6;
    fig.root.visible = true;
    fig.root.scale.setScalar(this.size);
    r.face = f.heading;
    const x = THREE.MathUtils.clamp(f.pos.x, -this.hx + 1, this.hx - 1);
    this.drop(r, x, f.pos.z, 2.2, 15);
    r.vel.set(Math.sin(a) * 5 - Math.sign(f.pos.x) * (Math.abs(f.pos.x) > this.hx - 3 ? 5 : 0), 0, Math.cos(a) * 5);
    r.down = 1.75;
    r.safe = 3;
    fig.mood('dizzy', 2.2);
    f.flip();
    f.gulp(-1.2);
    v0.copy(f.pos).setY(f.pos.y + 2);
    this.flutter.burst(v0, 26, 9, 0.7, FEATHERS);
    this.smoke.emit(v0, { count: 14, colors: ['#d9d2c6', '#fff6e8'], size: [0.8, 1.8], life: [0.4, 0.9], spread: 4, vel: v1.set(0, 6, 0), drag: 3, grow: 2 });
    this.sound('pop', { vol: 1, pitch: 0.5 });
    this.sound('launch', { vol: 0.35, pitch: 1.6 });
    // dusty all the way through
    const off = this.onFrame(() => {
      if (r.down <= 0 || !this.alive) return off();
      if (Math.random() < 0.5) this.smoke.emit(v0.set(r.pos.x, r.pos.y + r.y + 1, r.pos.z), { count: 1, colors: ['#d9d2c6'], size: [0.4, 0.8], life: [0.4, 0.8], spread: 0.8, drag: 2, grow: 1.8 });
    });
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  protected extra(dt: number): void {
    this.moveLoose(dt);
    this.tigerTrips(dt);
    this.vacuum(dt);
  }

  protected idle(dt: number): void {
    super.idle(dt);
    this.flutter?.update(dt);
    if (this.phase === 'won') {
      this.moveLoose(dt);
      if (this.vac.on) this.vacuum(dt);
    }
  }

  protected limbs(r: Runner, dt: number): void {
    super.limbs(r, dt);
    // whirl up what lies on the floor
    if (Math.random() < dt * 14) this.flutter.stir(r.pos.x, r.pos.z, 1.2, r.vel.x, r.vel.z);
  }

  protected giftFree(x: number, z: number): boolean {
    return super.giftFree(x, z) && Math.hypot(x - this.tiger.x, z - this.tiger.z) > 2.6;
  }

  protected onStruck(p: Player, at: THREE.Vector3): void {
    super.onStruck(p, at);
    this.comment(pick([KAST.paw1, KAST.paw2]));
  }

  protected onStrike(at: THREE.Vector3, reach: number): void {
    this.flutter.stir(at.x, at.z, reach * 1.8, 0, 0);
    // what stood there is swept away – and Finn has a flat hat now
    for (const t of this.towers) if (Math.hypot(t.x - at.x, t.z - at.z) < reach + 0.6) this.topple(t, at.x, at.z);
    if (this.vac.on && Math.hypot(this.finn.pos.x - at.x, this.finn.pos.z - at.z) < reach + 1.4) {
      this.finn.squash();
      this.finn.whirl(1.2);
      this.sound('squeak', { vol: 0.9, pitch: 0.6 });
    }
  }

  protected onWon(): void {
    for (const m of this.meals) {
      m.r.p.fig.root.visible = true;
      m.r.p.fig.root.scale.setScalar(this.size);
      this.drop(m.r, m.r.pos.x, m.r.pos.z);
    }
    this.meals = [];
    this.vac.leaving = true;
    this.vac.side = this.finn.pos.x > 0 ? 1 : -1;
    super.onWon();
    for (const c of this.cushions) c.o.visible = false;
    this.tiger.root.visible = false;
    for (const t of this.towers) for (const b of t.blocks) b.visible = false;
    this.flutter.burst(new THREE.Vector3(0, 9, 0), 160, 14, 0.9);
  }

  exit(): void {
    this.motor?.stop();
    super.exit();
  }
}
