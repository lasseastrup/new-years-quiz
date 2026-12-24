import * as THREE from 'three';
import { KAST, KAST_TEKST } from '../../content/spil/kast.ts';
import { otherTeam } from '../../engine/state.ts';
import { ease, pick } from '../../engine/util.ts';
import type { Player } from '../arcade/arcade.ts';
import { Spray } from '../worlds/hav-sea.ts';
import { Klaus, Robber, SandCastle, Shield, balloon, bucket, flipper, lane } from './beach.ts';
import { strikeMark } from './big.ts';
import type { Runner, Solid } from './court.ts';
import { ThrowGame, type Shot } from './throw.ts';
import { Footprints, Tracks } from './tracks.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KASTEKAMPEN PÅ STRANDEN – water balloons. They splash: whoever stands close
//  to where one bursts gets wet too, also around the corner of a sandcastle.
//  The castles melt, the parasols throw the balloons back, Klaus the crab
//  shakes hands with everybody, and a gull drops something big on somebody.
// ─────────────────────────────────────────────────────────────────────────────

interface Fort {
  castle: SandCastle;
  bucket: THREE.Group;
  solid: Solid;
  /** Seconds until the bucket makes a new one (−1 = it stands). */
  dry: number;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const G = 17;
/** How far a balloon splashes, and a giant. */
const SPLASH = 1.95;
const SPLOSH = 3.7;
/** The gull's: seconds it follows somebody, and how far its balloon splashes. */
const HUNT = 4.4;
const BOMB = 3.7;

export class BalloonGame extends ThrowGame {
  private tracks!: Tracks;
  private feet!: Footprints;
  private spray!: Spray;
  private forts: Fort[] = [];
  private shields: { s: Shield; solid: Solid }[] = [];
  private klaus!: Klaus;
  private pinches = 0;
  private pinchCool = 0;
  /** Seconds somebody goes on dripping. */
  private wet = new Map<Runner, number>();
  private fins = new Map<Runner, THREE.Object3D[]>();
  private gull!: Robber;
  private load!: THREE.Object3D;
  private raid = { on: false, t: 0, target: null as Runner | null, at: new THREE.Vector3(), drop: -1, vy: 0, mark: null as unknown as ReturnType<typeof strikeMark>, visits: 0, side: 1 };
  private mirrored = new Set<Shot>();

  // ═════════════════════════════ the court ═════════════════════════════

  protected layCourt(): void {
    const w = this.land;
    const { mats, sunDir } = w;
    this.court = (x, z) => w.heightAt(x, z);
    // the beach itself remembers what happens on it
    this.tracks = new Tracks(this.show.stage.renderer, { w: this.hx * 2 + 5, h: this.hz * 2 + 5, look: 'sand', depth: 0.16, heal: 17 });
    const sand = w.root.getObjectByName('ground') as THREE.Mesh | undefined;
    if (sand) this.tracks.attach(sand.material as THREE.Material);
    this.feet = new Footprints(this.tracks, { stride: 1.05, foot: 0.2, deep: 0.6 });
    this.spray = new Spray(1100, (x, z) => w.heightAt(x, z));
    this.view.scene.add(this.spray.mesh);
    this.plant(lane(mats, this.hx + 0.35, this.hz + 0.35, this.court));

    // two castles in front…
    for (const [x, z, rot] of [[-5.6, 2.7, 0.22], [5.6, 2.7, -0.22]] as const) {
      const castle = new SandCastle(mats, sunDir, 0.82);
      castle.root.position.set(x, this.court(x, z) - 0.06, z);
      castle.root.rotation.y = rot;
      this.plant(castle.root);
      const b = bucket(mats);
      b.position.set(x, 30, z);
      b.visible = false;
      this.plant(b);
      const solid: Solid = { x, z, r: 0.35, hx: 1.05, hz: 0.75, rot, h: 2.5 };
      this.solids.push(solid);
      this.forts.push({ castle, bucket: b, solid, dry: -1 });
    }
    // …and two parasols at the back
    for (const [x, z, rot, colors] of [
      [-6.7, -2.9, 0.75, ['#ff4f6d', '#fff4e2']],
      [6.7, -2.9, -0.75, ['#1ea7b8', '#fff4e2']],
    ] as [number, number, number, [string, string]][]) {
      const s = new Shield(mats, sunDir, colors, x, this.court(x, z), z, rot);
      this.plant(s.root);
      const solid: Solid = { x: x - Math.sin(rot) * 0.2, z: z - Math.cos(rot) * 0.2, r: 0.45, hx: 1.75, hz: 0.1, rot, h: 3.9 };
      this.solids.push(solid);
      this.shields.push({ s, solid });
    }
    this.klaus = new Klaus(mats);
    this.klaus.place(0.5, 4.6);
    this.plant(this.klaus.root);

    // the gull waits behind the palms with its loot
    this.gull = new Robber(mats);
    this.load = balloon(mats, '#ff5fb0', true);
    this.load.scale.setScalar(2.35);
    this.load.position.y = -1.62;
    this.gull.feet.add(this.load);
    this.gull.root.scale.setScalar(1.12);
    this.gull.root.visible = false;
    this.plant(this.gull.root);
    this.raid.mark = strikeMark(BOMB);
    this.view.scene.add(this.raid.mark);
  }

  protected ammo(r: Runner, size: number): THREE.Object3D {
    const g = balloon(this.land.mats, r.p.color);
    g.scale.setScalar(size);
    return g;
  }

  protected holdIt(o: THREE.Object3D, s: number): void {
    o.position.set(0, -0.62 - s * 0.55, -0.02);
    // full of water: it hangs and swings
    o.rotation.set(Math.PI + Math.sin(this.time * 7) * 0.12, 0, Math.cos(this.time * 6) * 0.1);
  }

  // ═════════════════════════════ balloons ═════════════════════════════

  protected flying(s: Shot, dt: number): void {
    if (s.t <= dt * 1.5) s.spin.multiplyScalar(0.3);
    // it wobbles like a jelly in a hurry
    const w = Math.sin(s.t * 27) * 0.15 * Math.max(0.35, 1 - s.t);
    s.mesh.scale.set(s.size * (1 + w), s.size * (1 - w * 1.2), s.size * (1 + w));
    s.trickle -= dt;
    if (s.trickle > 0) return;
    s.trickle = s.mega ? 0.02 : 0.05;
    this.spray.drop(s.pos.x + (Math.random() - 0.5) * 0.5 * s.size, s.pos.y - 0.4 * s.size, s.pos.z + (Math.random() - 0.5) * 0.5 * s.size, s.vel.x * 0.4, s.vel.y * 0.3, s.vel.z * 0.4, 0.05 + Math.random() * 0.06);
  }

  protected burst(s: Shot, first: Runner | null): void {
    const big = s.mega;
    const y = this.floorY(s.pos);
    const v = Math.hypot(s.vel.x, s.vel.z) || 1;
    this.splash(s.pos, big ? 1 : 0.45 + s.size * 0.1, s.by.p.color, s.vel.x / v, s.vel.z / v, y);
    if (big) {
      this.shake(0.8);
      this.sound('boom', { vol: 0.35, pitch: 1.1 });
    }
    for (const f of this.forts) if (!f.castle.gone && Math.hypot(f.solid.x - s.pos.x, f.solid.z - s.pos.z) < (big ? 3.2 : 1.3)) this.wash(f, big ? 0.5 : 0.12);
    this.blast(s, big ? SPLOSH : SPLASH, first);
    this.mirrored.delete(s);
    this.removeShot(s);
  }

  /** Water everywhere: `k` = how much (1 = a giant one). (dx, dz) = the way it was going. */
  private splash(at: THREE.Vector3, k: number, color: string, dx = 0, dz = 0, floor = this.floorY(at)): void {
    const high = Math.min(1, Math.max(0, at.y - floor) / 3);
    // a low, wide crown, and a finer one that goes high
    this.spray.crown(at, Math.round(30 + k * 60), 4.5 + k * 6, 3 + k * 5, 0.075 + k * 0.075, 0.3 + k * 0.5);
    this.spray.crown(at, Math.round(22 + k * 50), 2 + k * 3, 6 + k * 9, 0.05 + k * 0.045, 0.2 + k * 0.4);
    // most of it goes on in the way it was thrown
    for (let i = 0; i < 14 + k * 26; i++) {
      const a = Math.random() * Math.PI * 2;
      const p = (2 + Math.random() * 6) * (0.6 + k * 0.7);
      this.spray.drop(at.x, at.y, at.z, dx * p * 1.1 + Math.cos(a) * p * 0.45, 1 + Math.random() * (4 + k * 5), dz * p * 1.1 + Math.sin(a) * p * 0.45, 0.04 + Math.random() ** 2 * 0.15 * (0.7 + k));
    }
    this.smoke.floor = floor;
    this.smoke.emit(at, { count: Math.round(2 + k * 4), colors: ['#e6f7fc'], size: [0.5 + k * 0.5, 0.9 + k * 1.1], life: [0.16, 0.3], spread: 4 + k * 5, drag: 4, grow: 2 });
    // what's left of the balloon
    this.bits.emit(at, { count: Math.round(10 + k * 22), colors: [color, color, '#ffffff'], size: [0.1, 0.24], life: [0.6, 1.2], spread: 6 + k * 4, vel: v1.set(dx * 3, 4 + k * 4, dz * 3), gravity: 15, drag: 1.3 });
    if (Math.abs(at.x) < this.hx + 2.4 && Math.abs(at.z) < this.hz + 2.4) this.tracks.splash(at.x + dx * high * 1.2, at.z + dz * high * 1.2, 0.85 + k * 1.9, dx, dz);
    this.sound('splash', { vol: 0.55 + k * 0.5, pitch: 1.35 - k * 0.55 + Math.random() * 0.15 });
    if (k < 0.8) this.sound('pop', { vol: 0.4, pitch: 1.2 + Math.random() * 0.3 });
  }

  protected strikeDown(o: Runner, x: number, z: number, size: number): void {
    super.strikeDown(o, x, z, size);
    this.wet.set(o, 4.5);
    if (Math.random() < 0.3) this.comment(pick([KAST.wet1, KAST.wet2, KAST.wet3]));
  }

  protected hitCover(s: Shot, solid: Solid): void {
    const f = this.forts.find((x) => x.solid === solid);
    if (f) {
      this.wash(f, s.mega ? 1 : 0.3 + s.size * 0.08);
      this.burst(s, null);
      return;
    }
    const p = this.shields.find((x) => x.solid === solid);
    if (!p || s.mega || this.mirrored.has(s)) {
      p?.s.hit(1.2);
      this.burst(s, null);
      return;
    }
    // BOING: back to where it came from – and now it's the others' balloon
    p.s.hit(1);
    const from = s.by;
    const owner = this.runners.filter((r) => r.p.team !== from.p.team).sort((a, b) => a.pos.distanceTo(s.pos) - b.pos.distanceTo(s.pos))[0] ?? from;
    this.mirrored.add(s);
    const n = p.s.face;
    const out = s.vel.x * n.x + s.vel.z * n.z < 0 ? 1 : -1;
    s.pos.x += n.x * out * 0.9;
    s.pos.z += n.z * out * 0.9;
    const d = Math.max(1, Math.hypot(from.pos.x - s.pos.x, from.pos.z - s.pos.z));
    const T = d / 15;
    s.vel.set((from.pos.x + from.vel.x * T * 0.5 - s.pos.x) / T, (from.pos.y + 1.4 - s.pos.y) / T + 0.5 * G * T, (from.pos.z + from.vel.z * T * 0.5 - s.pos.z) / T);
    // (through its own parasol it wouldn't get far)
    if (s.vel.x * n.x * out + s.vel.z * n.z * out < 0) {
      this.burst(s, null);
      return;
    }
    s.by = owner;
    s.t = 0;
    s.trail.cut();
    s.trail.color(owner.p.color);
    this.sound('boing', { vol: 0.9 });
    this.popAt(v0.copy(s.pos).setY(s.pos.y + 1), KAST_TEKST.back, 'info');
  }

  // ═════════════════════════════ castles ═════════════════════════════

  private wash(f: Fort, k: number): void {
    if (f.dry >= 0) return;
    const { castle, solid } = f;
    castle.wash(k);
    solid.h = 2.5 - castle.melt * 1.2;
    v0.set(solid.x, this.court(solid.x, solid.z) + 1, solid.z);
    this.bits.emit(v0, { count: 26, colors: ['#c9925a', '#9a6a3c', '#e6bd84'], size: [0.12, 0.3], life: [0.5, 1], spread: 5, vel: v1.set(0, 5, 0), gravity: 18, drag: 1 });
    this.sound('splat', { vol: 0.5, pitch: 0.7 + Math.random() * 0.2 });
    if (!castle.gone) return;
    solid.off = true;
    f.dry = 9 + Math.random() * 4;
    this.shake(0.25);
    this.dust(v0.setY(this.court(solid.x, solid.z)), 1.6, '#ffd2b2', 16);
    this.sound('thud', { vol: 0.6, pitch: 0.6 });
    this.comment(KAST.castle);
  }

  /** A bucket out of nowhere: pat, pat, pat – and there's a new castle. */
  private async rebuild(f: Fort): Promise<void> {
    const { bucket: b, castle, solid } = f;
    const y = this.court(solid.x, solid.z);
    const here = () => this.alive && this.phase === 'play';
    b.visible = true;
    b.rotation.set(0, Math.random() * 6, 0);
    b.scale.setScalar(1);
    await this.tl.tween(0.45, (v) => b.position.set(solid.x, y + (1 - v) * 16, solid.z), ease.linear);
    if (!here()) return void (b.visible = false);
    this.sound('thud', { vol: 0.9, pitch: 0.8 });
    this.shake(0.3);
    this.dust(v0.set(solid.x, y, solid.z), 2.4, '#ffd2b2', 18);
    solid.off = false;
    solid.h = 3;
    castle.reset();
    for (let i = 0; i < 3 && here(); i++) {
      this.sound('stamp', { vol: 0.45, pitch: 1 + i * 0.12 });
      await this.tl.tween(0.19, (v) => b.scale.set(1 + Math.sin(v * Math.PI) * 0.05, 1 - Math.sin(v * Math.PI) * 0.1, 1 + Math.sin(v * Math.PI) * 0.05), ease.linear);
    }
    if (here()) this.sound('swoosh-up', { vol: 0.4, pitch: 1.2 });
    await this.tl.tween(0.55, (v) => {
      b.position.y = y + v * v * 17;
      b.rotation.x = v * v * 0.9;
    }, ease.linear);
    b.visible = false;
    solid.h = 2.5;
    f.dry = -1;
  }

  // ═════════════════════════════ Klaus ═════════════════════════════

  private crab(dt: number): void {
    const k = this.klaus;
    this.pinchCool = Math.max(0, this.pinchCool - dt);
    k.update(dt, this.court, () => [(Math.random() * 2 - 1) * (this.hx - 2.5), (Math.random() * 2 - 1) * (this.hz - 1.4)]);
    if (this.phase !== 'play' || this.pinchCool > 0 || k.scared > 0.2) return;
    for (const r of this.runners) {
      if (!this.able(r) || this.rolling(r) || r.safe > 0 || r.y > 0.5) continue;
      if (Math.hypot(r.pos.x - k.pos.x, r.pos.z - k.pos.z) > 1.35) continue;
      this.pinchCool = 4;
      k.pinch(-Math.sign(r.pos.x || 1) * (this.hx - 3), (Math.random() - 0.5) * this.hz);
      // straight up in the air
      r.vy = 10.5;
      r.y = 0.02;
      r.squashV -= 7;
      r.vel.multiplyScalar(0.3);
      r.p.fig.mood('scream', 1.1);
      this.arms.get(r)!.charge = -1;
      this.popAt(v0.set(r.pos.x, r.pos.y + 4, r.pos.z), KAST_TEKST.pinch, 'bad');
      this.sound('slap', { vol: 0.6, pitch: 1.7 });
      this.sound('squeak', { vol: 0.9, pitch: 1.5, delay: 0.06 });
      this.show.input.rumble(r.p.team, 0.9, 0.3, 220, r.p.slot);
      this.show.state.count(r.p.member, 'falls');
      if (this.pinches++ === 0) this.comment(KAST.crab1, true);
      else if (Math.random() < 0.5) this.comment(KAST.crab2);
      break;
    }
  }

  // ═════════════════════════════ the gull ═════════════════════════════

  protected makeTrouble(): void {
    const r = this.raid;
    if (r.on) return;
    const lead = this.score.kids > this.score.adults ? 'kids' : this.score.adults > this.score.kids ? 'adults' : pick(['kids', 'adults'] as const);
    r.target = pick(this.runners.filter((x) => x.p.team === lead));
    r.on = true;
    r.t = 0;
    r.drop = -1;
    r.vy = 0;
    r.side = r.target.pos.x > 0 ? -1 : 1;
    r.at.copy(r.target.pos);
    this.load.visible = true;
    this.gull.feet.add(this.load);
    this.load.position.set(0, -1.62, 0);
    this.load.rotation.set(0, 0, 0);
    this.gull.root.visible = true;
    this.gull.effort = 1;
    this.message(KAST_TEKST.gull, 'warn', 1.8);
    this.comment(r.visits++ ? KAST.gull2 : KAST.gull, true);
    this.cry();
  }

  /** Ha ha ha ha! */
  private cry(): void {
    this.gull.cackle();
    for (let i = 0; i < 4; i++) this.sound('quack', { vol: 0.55 - i * 0.08, pitch: 1.75 - i * 0.12, delay: i * 0.2 });
  }

  private raider(dt: number): void {
    const r = this.raid;
    const u = r.mark.material.uniforms;
    if (!r.on) return;
    u.uTime.value += dt;
    r.t += dt;
    const { root } = this.gull;
    const T = r.target!;
    if (r.drop < 0) {
      // the ring limps along after somebody: run, or run over to the others
      const dx = T.pos.x - r.at.x;
      const dz = T.pos.z - r.at.z;
      const d = Math.hypot(dx, dz);
      const v = Math.min(d / Math.max(dt, 0.001), r.t < 1.2 ? 20 : 6.6);
      if (d > 0.01) {
        r.at.x += (dx / d) * v * dt;
        r.at.z += (dz / d) * v * dt;
      }
      r.at.y = this.court(r.at.x, r.at.z);
      u.uK.value = THREE.MathUtils.clamp((r.t - 0.9) / (HUNT - 0.9), 0, 0.94);
    }
    r.mark.position.set(r.at.x, r.at.y + 0.07, r.at.z);
    // in from the side, hanging over them, and off again
    const come = THREE.MathUtils.smoothstep(r.t, 0, 1.5);
    const go = r.drop < 0 ? 0 : THREE.MathUtils.clamp((r.t - r.drop) / 2.1, 0, 1);
    const bob = Math.sin(r.t * 5.2) * 0.35;
    root.position.set(
      r.at.x + (1 - come) * 26 * r.side - go * go * 34 * r.side,
      7.9 + (1 - come) * 7 + go * 11 + bob - (r.drop < 0 ? r.t * 0.12 : -1.2 * Math.min(1, go * 8)),
      r.at.z - 0.6 - (1 - come) * 10 - go * go * 12,
    );
    const face = r.drop < 0 ? (come < 0.96 ? -r.side * 1.25 : THREE.MathUtils.clamp((T.pos.x - r.at.x) * 0.25, -0.9, 0.9)) : -r.side * 1.35;
    root.rotation.y += Math.atan2(Math.sin(face - root.rotation.y), Math.cos(face - root.rotation.y)) * (1 - Math.exp(-dt * 5));
    root.rotation.x = r.drop < 0 ? 0.1 + Math.sin(r.t * 5.2) * 0.08 : -0.25;
    this.gull.update(dt);
    // the balloon swings under it, heavier and heavier
    if (r.drop < 0) {
      const w = Math.sin(r.t * 16) * 0.05;
      this.load.scale.set(2.35 * (1 + w), 2.35 * (1 - w), 2.35 * (1 + w));
      this.load.rotation.z = Math.sin(r.t * 3.1) * 0.16;
      if (Math.random() < dt * 9) {
        this.load.getWorldPosition(v0);
        this.spray.drop(v0.x, v0.y - 1.4, v0.z, 0, 0, 0, 0.1);
      }
      if (r.t < HUNT) return;
      r.drop = r.t;
      this.load.getWorldPosition(v0);
      this.view.scene.add(this.load);
      this.load.position.copy(v0);
      this.gull.effort = 0.5;
      this.sound('whistle', { vol: 0.8, pitch: 0.9 });
      this.cry();
    } else if (this.load.visible) {
      r.vy -= 19 * dt;
      this.load.position.y += r.vy * dt;
      this.load.position.x += (r.at.x - this.load.position.x) * Math.min(1, dt * 9);
      this.load.position.z += (r.at.z - this.load.position.z) * Math.min(1, dt * 9);
      this.load.rotation.x += dt * 1.5;
      const w = Math.sin(r.t * 30) * 0.12;
      this.load.scale.set(2.35 * (1 - w * 0.6), 2.35 * (1 + w), 2.35 * (1 - w * 0.6));
      u.uK.value = 1;
      if (this.load.position.y < r.at.y + 1) this.bomb();
    }
    if (go >= 1) {
      r.on = false;
      root.visible = false;
    }
  }

  private bomb(): void {
    const r = this.raid;
    this.load.visible = false;
    r.mark.material.uniforms.uK.value = 0;
    const at = new THREE.Vector3(r.at.x, r.at.y + 0.8, r.at.z);
    this.splash(at, 1.5, '#ff5fb0');
    this.spray.crown(at, 70, 4, 15, 0.26, 0.9);
    this.tracks.crater(at.x, at.z, 1.7, 0.7);
    this.tracks.splash(at.x, at.z, 3.4);
    this.shake(1.1);
    this.sound('boom', { vol: 0.6, pitch: 0.8 });
    this.sound('splash', { vol: 1.2, pitch: 0.55 });
    for (const f of this.forts) if (Math.hypot(f.solid.x - at.x, f.solid.z - at.z) < BOMB + 1) this.wash(f, 1);
    if (this.phase !== 'play') return;
    let n = 0;
    this.atOnce(() => {
      for (const o of this.runners) {
        if (o.flat > 0 || Math.hypot(o.pos.x - at.x, o.pos.z - at.z) > BOMB) continue;
        n++;
        this.strikeDown(o, o.pos.x - at.x || 0.1, o.pos.z - at.z, 1.8);
        o.vy = 9;
        const to = otherTeam(o.p.team);
        this.addPoints(to, 1);
        this.popAt(v1.set(o.pos.x, o.pos.y + 3.6, o.pos.z), pick(KAST_TEKST.splash), '', o.p.color);
        this.show.state.count(o.p.member, 'taken');
        this.show.input.rumble(o.p.team, 1, 1, 420, o.p.slot);
      }
    });
    if (n) {
      this.slowmo(0.35, 0.5);
      this.comment(KAST.gull3, true);
    }
  }

  /** The computer's players know what to do about gulls, too: run over to the others – or away from it. */
  protected errand(r: Runner): THREE.Vector3 | null {
    const { on, t, drop, target, at } = this.raid;
    if (!on || drop >= 0 && !this.load.visible) return null;
    if (r === target && drop < 0) return this.runners.find((o) => o.p.team !== r.p.team)!.pos;
    if (t < 2.4 || r === target || Math.hypot(r.pos.x - at.x, r.pos.z - at.z) > BOMB + 1) return null;
    return v1.set(r.pos.x + (r.pos.x - at.x) * 2, 0, r.pos.z + (r.pos.z - at.z) * 2);
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  protected extra(dt: number): void {
    this.crab(dt);
    this.raider(dt);
    for (const f of this.forts) {
      if (f.dry < 0) continue;
      const was = f.dry;
      f.dry = Math.max(0, f.dry - dt);
      if (was > 0 && f.dry === 0) void this.rebuild(f);
    }
    for (const r of this.runners) {
      const v = Math.hypot(r.vel.x, r.vel.z);
      const slide = r.down > 0 && r.y <= 0.05 ? 0.55 : this.rolling(r) ? 0.42 : 0;
      const on = r.y <= 0.05 && !r.carried && r.flat <= 0 && v > 0.5;
      if (this.feet.step(r, r.pos.x, r.pos.z, r.vel.x, r.vel.z, on, slide) && v > 6 && Math.random() < 0.5) this.puff(r.pos, 1, '#ffe2c0');
      // somebody is wet
      const w = this.wet.get(r) ?? 0;
      if (w > 0) {
        this.wet.set(r, w - dt);
        if (Math.random() < dt * 34 * Math.min(1, w / 2)) this.spray.drop(r.pos.x + (Math.random() - 0.5) * 1.3, r.pos.y + r.y + 0.6 + Math.random() * 2.2, r.pos.z + (Math.random() - 0.5) * 1.1, r.vel.x * 0.5, 0.5, r.vel.z * 0.5, 0.05 + Math.random() * 0.07);
      }
      const fast = this.arms.get(r)!.shoes > 0;
      for (const f of this.fins.get(r) ?? []) f.visible = fast;
    }
  }

  protected idle(dt: number): void {
    super.idle(dt);
    if (!this.tracks) return;
    this.tracks.update(dt);
    this.spray.update(dt);
    for (const f of this.forts) f.castle.update(dt);
    for (const s of this.shields) s.s.update(dt, this.time);
    if (this.phase !== 'play') this.crab(dt);
    if (this.phase === 'won') this.raider(dt);
  }

  protected onGift(kind: string, r: Runner): string {
    if (kind === 'shoes' && !this.fins.has(r)) {
      // real flippers, of course
      this.fins.set(
        r,
        r.p.fig.legs.map((l) => {
          const f = flipper(this.land.mats);
          f.position.set(0, -0.74, 0);
          l.add(f);
          return f;
        }),
      );
    }
    return super.onGift(kind, r);
  }

  protected onStruck(p: Player, at: THREE.Vector3): void {
    super.onStruck(p, at);
    this.comment(KAST.arm);
  }

  protected onStrike(at: THREE.Vector3, reach: number): void {
    this.spray.crown(v0.copy(at).setY(at.y + 0.3), 40, 7, 6, 0.14, reach * 0.6);
    this.tracks.crater(at.x, at.z, reach * 0.7, 0.8);
    this.tracks.splash(at.x, at.z, reach * 0.8);
    for (const f of this.forts) if (Math.hypot(f.solid.x - at.x, f.solid.z - at.z) < reach + 1.2) this.wash(f, 1);
    for (const s of this.shields) if (Math.hypot(s.solid.x - at.x, s.solid.z - at.z) < reach + 2) s.s.hit(1.4);
  }

  protected onWon(): void {
    super.onWon();
    this.raid.mark.material.uniforms.uK.value = 0;
    for (const f of this.forts) f.castle.root.visible = f.bucket.visible = false;
    this.klaus.root.visible = false;
    for (const list of this.fins.values()) for (const f of list) f.visible = false;
  }

  exit(): void {
    super.exit();
    this.tracks?.dispose();
  }
}
