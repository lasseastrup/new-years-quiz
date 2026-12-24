import * as THREE from 'three';
import { ease } from '../../engine/util.ts';
import { type Arm, ArmSkin, Curler, type Line, newLine, POINTS, type Pose, Reacher, RINGS, TIP } from './birthe-arms.ts';
import { armband, AROUND, cocktailUmbrella, coconut, DEG, partyHat, SeaEye, shapes, skin, sparkler, type SkinMove } from './birthe-body.ts';
import { Spray, type Ring, type Surf } from './hav-sea.ts';
import type { Mats } from './kit.ts';
import type { Resident } from './resident.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  BIRTHE – the octopus in the sea. She's as big as a house, has eight arms
//  and no idea of her own strength. She hangs over the edge of the beach like
//  somebody in a swimming pool, follows the game with her big eyes, and now
//  and then she wants to join in: an arm comes up out of the water, bends
//  over the court … and SMACKS down.
//
//  Her own space: the origin is on the surface of the water under the middle
//  of her head, she looks towards +z. The head is about 8 units wide and 9
//  high.
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;

const nn = new THREE.Vector3();
const bb = new THREE.Vector3();
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const m4 = new THREE.Matrix4();

/** A blow: the arm comes up, reaches over, hangs – and lands. */
const RISE = 0.5;
const REACH = 0.36;
const HANG = 0.16;
const FALL = 0.13;
const HOLD = 0.46;
const BACK = 0.95;

interface Blow {
  arm: Reacher;
  /** In her own space. */
  to: THREE.Vector3;
  t: number;
  hit: boolean;
  onHit: () => void;
  done: () => void;
  up: Line;
  over: Line;
  drawn: Line;
  down: Line;
  from: Line;
}

export class Birthe implements Resident {
  readonly root = new THREE.Group();
  readonly name = 'Birthe';
  reach = 2.6;
  /** 0 = dozing with her chin in the water, 1 = wide awake. */
  awake = 0.4;
  private awakeNow = 0.4;
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly hat: THREE.Group;
  private readonly eyes: SeaEye[] = [];
  private readonly smile: THREE.Mesh;
  private readonly move: SkinMove = { uPuff: { value: 0 }, uLag: { value: new THREE.Vector2() } };
  private readonly front: Reacher[];
  private readonly free: Curler[];
  private readonly arms: Arm[];
  private readonly skin: ArmSkin;
  private readonly rings: Ring[] = [];
  private readonly spray: Spray;
  private readonly held: { umbrella: THREE.Group; drink: THREE.Group; spark: ReturnType<typeof sparkler>; bands: { g: THREE.Group; arm: Curler; d: number }[] };
  private t = Math.random() * 20;
  /** Her breath and her drumming fingertips have their own time: they speed up with her mood. */
  private lungs = 0;
  private drum = Math.random() * 5;
  /** 0–1: somebody has won, and she dances. */
  private party = 0;
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private readonly target = new THREE.Vector3(0, 6, 40);
  /** Where she looks when nothing's going on (in her own space). */
  private readonly drift = new THREE.Vector3(0, 7, 58);
  private seen = 99;
  private glance = 1;
  private blinkT = 2;
  private blink = 0;
  private winkT = 7;
  private wink = 0;
  private waveT = 4;
  private waving = 0;
  private surprise = 0;
  private glee = 0;
  private lagV = new THREE.Vector2();
  private was = new THREE.Vector3();
  private blow: Blow | null = null;
  private placed = false;

  constructor(
    mats: Mats,
    private readonly surf: Surf,
    private readonly ground: (x: number, z: number) => number,
    paper: THREE.Material,
    fine = true,
  ) {
    const s = shapes();
    const face = skin(this.move);
    // (smoother than her head: on a thin arm the grain would fray the edge of the light)
    const still = skin({ uPuff: { value: 0 }, uLag: { value: new THREE.Vector2() } }, 0.01);
    this.root.add(this.body);
    this.body.add(this.head);
    this.head.add(new THREE.Mesh(s.head, face));
    this.root.add(new THREE.Mesh(s.skirt, still));
    for (const x of [-1, 1]) {
      const e = new SeaEye(1.3, x, still);
      e.root.position.set(x * 2.14, 4.28, 2.72);
      e.root.rotation.y = x * 0.2;
      this.eyes.push(e);
      this.head.add(e.root);
    }
    this.smile = new THREE.Mesh(s.mouth, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }));
    this.smile.userData.noCast = true;
    this.head.add(this.smile);
    this.hat = partyHat(mats);
    this.head.add(this.hat);

    this.front = [1, -1].map((x) => new Reacher(x));
    const pose = (lean: number, curl: number, start: number, sway: number, len: number, wind = 0, grip = 0): Pose => ({ lean, curl, start, sway, len, wind, grip });
    this.free = [
      new Curler(AROUND[2] * DEG, pose(-0.2, 1.5, 0.34, 0.1, 15.5, -8.4, 0.23), 0.4),
      new Curler(AROUND[3] * DEG, pose(-0.3, 1.2, 0.36, 0.14, 15, 8.4, 0.23), 2.1),
      new Curler(AROUND[4] * DEG, pose(-0.2, 5.6, 0.46, 0.14, 18), 3.3),
      new Curler(AROUND[5] * DEG, pose(-0.12, 1.55, 0.36, 0.1, 18.5, 5.7, 0.33), 4.9),
      new Curler(AROUND[6] * DEG, pose(-0.1, 5.4, 0.45, 0.25, 17), 1.2),
      new Curler(AROUND[7] * DEG, pose(-0.06, 5.0, 0.4, 0.25, 16.5), 5.7),
    ];
    this.arms = [...this.front, ...this.free];
    this.skin = new ArmSkin(this.arms, still, fine);
    this.root.add(this.skin.mesh, this.skin.cups);

    const umbrella = cocktailUmbrella(mats, paper);
    const drink = coconut(mats);
    const spark = sparkler(mats);
    const bands = [
      { g: armband(mats), arm: this.free[1], d: 8.2 },
      { g: armband(mats), arm: this.free[2], d: 9.6 },
    ];
    this.held = { umbrella, drink, spark, bands };
    this.root.add(umbrella, drink, spark.root, ...bands.map((b) => b.g));
    this.spray = new Spray(170, (x, z) => Math.max(surf.level, ground(x, z)) - 0.05);
    this.rings.push(surf.ring(0, 0, 4.1, 0));
    for (let i = 0; i < 8; i++) this.rings.push(surf.ring(0, 0, 1, 0));
  }

  /** The drops fly in the world, not in her space. */
  get splashes(): THREE.Object3D {
    return this.spray.mesh;
  }

  watch(at: THREE.Vector3): void {
    this.target.copy(at);
    this.seen = 0;
  }

  /** 0–1 while the arm is in the air before the blow. */
  get threat(): number {
    const b = this.blow;
    return b && !b.hit ? clamp(b.t / 1.05) : 0;
  }

  strike(at: THREE.Vector3, hit: () => void): Promise<void> {
    if (this.blow) return Promise.resolve();
    if (!this.placed) this.settle();
    this.root.updateWorldMatrix(true, false);
    const to = this.root.worldToLocal(at.clone());
    const arm = this.front[to.x < 0 ? 1 : 0];
    return new Promise((done) => {
      const b: Blow = { arm, to, t: 0, hit: false, onHit: hit, done, up: newLine(), over: newLine(), drawn: newLine(), down: newLine(), from: newLine() };
      this.lineUp(b);
      this.blow = b;
    });
  }

  // ═════════════════════════════ the arms in front ═════════════════════════════

  /** The ground at a point of her own space, in her own height. */
  private floorAt(x: number, z: number): number {
    v2.set(x, 0, z).applyMatrix4(this.root.matrixWorld);
    const s = this.root.scale.y || 1;
    return (Math.max(this.surf.level - 0.6, this.ground(v2.x, v2.z)) - this.root.position.y) / s;
  }

  /** Where the two front arms lie when they've nothing to do: over the edge of the beach. */
  private settle(): void {
    this.root.updateWorldMatrix(true, false);
    for (const a of this.front) {
      const { s, rest } = a;
      const lie = (x: number, z: number, up: number) => Math.max(0, this.floorAt(x, z)) + up;
      rest[0].set(s * 3.0, -2.1, 1.4);
      rest[1].set(s * 5.4, -1.5, 2.7);
      rest[2].set(s * 7.5, 0.5, 3.8);
      rest[3].set(s * 8.7, Math.max(1.5, lie(s * 8.7, 5.2, 1.0)), 5.2);
      rest[4].set(s * 8.5, lie(s * 8.5, 7.0, 0.72), 7.0);
      rest[5].set(s * 7.2, lie(s * 7.2, 8.2, 0.5), 8.2);
      rest[6].set(s * 5.5, lie(s * 5.5, 8.3, 0.4), 8.3);
      a.at.forEach((p, i) => p.copy(rest[i]));
    }
    this.placed = true;
  }

  /** Work out the poses of one blow. */
  private lineUp(b: Blow): void {
    const { arm, to } = b;
    const { s } = arm;
    const root = v0.set(s * 3.0, -2.1, 1.4);
    // it leaves the water between her side and the target
    const wx = clamp(mix(s * 6.4, to.x, 0.3), -9.5, 9.5);
    const wz = 3.9;
    const [dx, dz] = [to.x - wx, to.z - wz];
    const D = Math.hypot(dx, dz) || 1;
    const [ex, ez] = [dx / D, dz / D];
    const at = (p: THREE.Vector3, q: number, y: number) => p.set(wx + dx * q, y, wz + dz * q);
    b.from.forEach((p, i) => p.copy(arm.at[i]));

    // up like a snake: back, then forward again with the tip nodding
    b.up[0].copy(root);
    b.up[1].set(mix(s * 5.6, wx, 0.4), -0.9, 3.0);
    b.up[2].set(mix(s * 6.6, wx, 0.6) + s * 0.7, 2.7, 3.3);
    b.up[3].set(mix(s * 6.6, wx, 0.6) + s * 0.2, 5.8, 1.9);
    b.up[4].set(mix(s * 6.2, wx, 0.6) - s * 0.7, 8.7, 2.7);
    b.up[5].set(mix(s * 6.0, wx, 0.6) - s * 0.3 + ex * 1.5, 9.3, 5.4);
    b.up[6].set(mix(s * 6.0, wx, 0.6) + ex * 2.6, 7.2, 7.0);

    // over the court, the tip hanging down above the target
    const top = 7.4 + clamp(D - 8, 0, 14) * 0.13;
    b.over[0].copy(root);
    b.over[1].set(wx, -0.7, wz - 0.6);
    at(b.over[2], 0.02, 3.4);
    at(b.over[3], 0.18, top - 0.5);
    at(b.over[4], 0.56, top + 1.5);
    at(b.over[5], 0.95, top + 0.3);
    at(b.over[6], 1.04, top - 2.5 + to.y * 0.4);

    // drawn back like a whip
    b.over.forEach((p, i) => b.drawn[i].copy(p));
    b.drawn[4].y += 1.1;
    b.drawn[5].addScaledVector(v1.set(ex, 0, ez), -1.6).y += 2.2;
    b.drawn[6].addScaledVector(v1.set(ex, 0, ez), -0.6).y += 2.7;

    // flat along the ground, the tip rolled up around the target
    const floor = to.y;
    const hump = clamp((D - 5.5) / 8, 0.22, 1);
    b.down[0].copy(root);
    b.down[1].set(wx, -0.55, wz - 0.4);
    at(b.down[2], 0.2, 1.1 + 1.7 * hump + floor * 0.3);
    at(b.down[3], 0.46, 0.9 + 2.3 * hump + floor * 0.5);
    b.down[4].set(to.x - ex * 3.1, floor + 0.78, to.z - ez * 3.1);
    b.down[5].set(to.x + ex * 0.5 + ez * s * 0.1, floor + 0.6, to.z + ez * 0.5 - ex * s * 0.1);
    b.down[6].set(to.x + ex * 1.5 - ez * s * 1.5, floor + 0.46, to.z + ez * 1.5 + ex * s * 1.5);
  }

  /** From one pose to another; the root goes first and the tip comes last. */
  private blend(out: Line, a: Line, b: Line, k: number, late: number): void {
    for (let i = 0; i < POINTS; i++) out[i].lerpVectors(a[i], b[i], clamp(k * (1 + late) - (late * i) / (POINTS - 1)));
  }

  private moveBlow(dt: number): void {
    const b = this.blow;
    if (!b) return;
    const was = b.t;
    b.t += dt;
    const { t, arm } = b;
    const { at } = arm;
    const T1 = RISE;
    const T2 = T1 + REACH;
    const T3 = T2 + HANG;
    const T4 = T3 + FALL;
    if (was === 0) this.splashAt(arm, 26, 3.4, 8.5);
    if (t < T1) {
      this.blend(at, b.from, b.up, ease.outCubic(t / T1), 0.7);
    } else if (t < T2) {
      this.blend(at, b.up, b.over, ease.inOutSine((t - T1) / REACH), 0.35);
    } else if (t < T3) {
      const k = (t - T2) / HANG;
      this.blend(at, b.over, b.drawn, ease.outQuad(k), 0);
      at[6].x += Math.sin(t * 60) * 0.16 * k;
      at[5].x += Math.sin(t * 60 + 1) * 0.08 * k;
    } else if (t < T4) {
      const k = (t - T3) / FALL;
      this.blend(at, b.drawn, b.down, k * k, 0.45);
    } else {
      if (!b.hit) {
        b.hit = true;
        arm.flat = 1;
        arm.bulge = 0.5;
        arm.bulgeAt = 0;
        this.surprise = 1;
        this.glee = 1;
        v1.copy(b.to).applyMatrix4(this.root.matrixWorld);
        this.spray.crown(v1, 40, 6.5, 7.5, 0.13, 1.6);
        this.spray.crown(v1, 22, 3.6, 9.5, 0.1, 1.0);
        b.onHit();
      }
      const k = t - T4;
      arm.bulgeAt = k * 17;
      arm.bulge = 0.5 * Math.exp(-k * 3.4);
      if (k < HOLD) {
        b.down.forEach((p, i) => at[i].copy(p));
        // it bounces once, and the shake runs back towards her
        at[4].y += Math.abs(Math.sin(k * 15)) * 0.45 * Math.exp(-k * 8);
        at[3].y += Math.sin(k * 24) * 0.7 * Math.exp(-k * 6.5);
        at[2].y += Math.sin(k * 24 - 1.2) * 0.6 * Math.exp(-k * 6);
        arm.flat = 0.45 + 0.55 * Math.exp(-k * 9);
      } else {
        // home again: the tip is dragged back over the sand and into the water
        const q = clamp((k - HOLD) / BACK);
        const drag = ease.inOutSine(clamp(q / 0.72));
        const home = smooth(q, 0.42, 1);
        for (let i = 0; i < POINTS; i++) {
          const p = b.down[i];
          const near = b.down[1];
          const pull = drag * clamp((i - 1) / 3) * 0.86;
          at[i].lerpVectors(p, near, pull);
          if (i > 1) at[i].y = Math.max(p.y * (1 - pull * 0.6), this.floorAt(at[i].x, at[i].z) + 0.45);
          at[i].lerp(arm.rest[i], home);
        }
        arm.flat = 0.45 * (1 - q);
        if (q >= 1) {
          arm.flat = arm.bulge = 0;
          this.blow = null;
          b.done();
        }
      }
    }
    // it's just been under water: it drips
    if (t < T3 && Math.random() < dt * 60) {
      const i = Math.floor(Math.random() * (RINGS - 14)) + 12;
      v1.fromArray(arm.line, i * 3);
      v1.y -= arm.radius(arm.from[i]) * 0.9;
      v1.applyMatrix4(this.root.matrixWorld);
      if (v1.y > this.surf.level + 0.5) this.spray.drop(v1.x, v1.y, v1.z, (Math.random() - 0.5) * 0.6, -0.5, (Math.random() - 0.5) * 0.6, 0.06 + Math.random() * 0.07);
    }
  }

  /** Water flies where an arm breaks the surface. */
  private splashAt(arm: Arm, n: number, out: number, up: number): void {
    const p = this.through(arm);
    if (!p) return;
    v1.set(p.x, 0.1, p.z).applyMatrix4(this.root.matrixWorld);
    this.spray.crown(v1, n, out, up, 0.13, 1);
  }

  /** Where an arm goes through the surface, and how thick it is there. */
  private through(arm: Arm): { x: number; z: number; r: number } | null {
    const { line } = arm;
    for (let i = 1; i <= RINGS - TIP; i++) {
      const [a, b] = [line[i * 3 - 2], line[i * 3 + 1]];
      if (a < 0 && b >= 0) {
        const k = -a / (b - a);
        return { x: mix(line[i * 3 - 3], line[i * 3], k), z: mix(line[i * 3 - 1], line[i * 3 + 2], k), r: arm.radius(arm.from[i]) };
      }
    }
    return null;
  }

  // ═════════════════════════════ all the time ═════════════════════════════

  update(dt: number): void {
    if (!this.placed) this.settle();
    this.t += dt;
    const { t } = this;
    this.awakeNow += ((this.blow ? 1 : this.awake) - this.awakeNow) * (1 - Math.exp(-dt * 2.6));
    const w = this.awakeNow;
    this.root.updateWorldMatrix(true, false);
    this.surprise *= Math.exp(-dt * 1.9);
    this.glee *= Math.exp(-dt * 0.9);
    this.lungs += dt * (1.1 + w * 0.8);
    this.drum += dt * (0.8 + w * 0.5);
    // (the games set `awake` to 0.8 when somebody has won)
    this.party = this.blow ? 0 : smooth(w, 0.64, 0.78) * (1 - smooth(w, 0.86, 0.96));
    const { party } = this;
    const dance = t * 4.7;

    // ── the front arms ──
    for (const a of this.front) {
      const mine = this.blow?.arm === a;
      if (!mine) {
        // the tip drums on the sand when she's bored
        const beat = (this.drum + (a.s > 0 ? 0 : 1.7)) % 5.2;
        const drum = beat < 1.6 ? Math.abs(Math.sin(beat * Math.PI * 2.5)) * (0.35 + w * 0.5) : 0;
        const tap = mix(drum, Math.max(0, Math.sin(dance + a.s * 1.57)) * 1.7, party);
        const sway = Math.sin(t * 0.9 + a.s) * 0.16;
        a.at.forEach((p, i) => {
          p.copy(a.rest[i]);
          p.x += sway * (i / 6) * (i > 4 ? 1.6 : 1);
          if (i > 1 && i < 5) p.y += Math.sin(t * 1.1 + a.s * 1.3 - i) * 0.1;
        });
        a.at[6].y += tap;
        a.at[5].y += tap * 0.4;
      }
      a.out.set(a.s * 0.1, 0, 1).normalize();
      if (mine) a.out.lerp(v1.set(this.blow!.to.x - a.at[1].x, 0, this.blow!.to.z - a.at[1].z).normalize(), smooth(this.blow!.t, 0.1, 0.6) * (1 - smooth(this.blow!.t, 2, 2.5))).normalize();
    }
    this.moveBlow(dt);
    for (const a of this.front) a.update();

    // ── the others ──
    this.waveT -= dt * (0.6 + w);
    if (this.waveT < 0) {
      this.waveT = 9 + Math.random() * 7;
      this.waving = 2.6;
    }
    this.waving = Math.max(0, this.waving - dt);
    const hi = smooth(Math.min(this.waving, 2.6 - this.waving), 0, 0.45);
    const waver = this.free[1];
    waver.want.lean = mix(waver.home.lean, -0.1, hi);
    waver.want.curl = mix(waver.home.curl, 0.7, hi);
    const wag = Math.sin(t * 7.5) * 0.5 * hi;
    const joy = Math.max(this.glee, this.blow ? 0.6 : 0, party);
    this.free.forEach((a, i) => {
      if (i !== 1) a.want.curl = a.home.curl * (1 - joy * 0.25);
      a.want.len = a.home.len * (0.9 + w * 0.08 + joy * 0.07);
      // when she dances, they all sway the same way at the same time
      a.swing = (i === 1 ? wag : 0) - Math.cos(a.az) * Math.sin(dance / 2) * 0.55 * party;
      a.update(dt, w + joy * 0.8);
    });
    this.skin.update();

    // ── what she holds ──
    const { umbrella, drink, spark, bands } = this.held;
    umbrella.position.copy(this.free[0].hand);
    umbrella.rotation.set(Math.sin(t * 0.7) * 0.07 + 0.2, t * 0.25, -0.2 + Math.sin(t * 0.55) * 0.06);
    drink.position.copy(this.free[3].hand);
    drink.rotation.set(Math.sin(t * 0.9 + 1) * 0.07 + 0.12, 0.6, Math.sin(t * 0.8) * 0.08);
    spark.root.position.copy(this.free[1].hand);
    spark.root.position.y -= 0.7;
    spark.root.rotation.set(0.2, 0, 0.3 + Math.sin(t * 1.3) * 0.16 + waver.swing * 0.9);
    spark.star.material.uniforms.uTime.value = t;
    for (const b of bands) {
      // around the arm, `d` units from its tip
      const i = Math.round(b.arm.ringAt(b.d));
      b.g.position.fromArray(b.arm.line, i * 3);
      v0.fromArray(b.arm.dir, i * 3);
      nn.fromArray(b.arm.inn, i * 3);
      bb.crossVectors(nn, v0);
      b.g.quaternion.setFromRotationMatrix(m4.makeBasis(bb, v0, nn.negate()));
      b.g.scale.setScalar(b.arm.radius(b.arm.from[i]) * 1.02);
    }

    this.think(dt, w);

    // ── the water around her ──
    const r = this.rings;
    const s = this.root.scale.x;
    v1.set(this.body.position.x, 0, this.body.position.z + 0.3).applyMatrix4(this.root.matrixWorld);
    const wet = this.ground(v1.x, v1.z) < this.surf.level - 0.3 ? 1 : 0;
    Object.assign(r[0], { x: v1.x, z: v1.z, r: 3.75 * s, power: wet });
    this.arms.forEach((a, i) => {
      const p = this.through(a);
      if (!p) return void (r[i + 1].power = 0);
      v1.set(p.x, 0, p.z).applyMatrix4(this.root.matrixWorld);
      Object.assign(r[i + 1], { x: v1.x, z: v1.z, r: p.r * s * 1.05, power: wet });
    });
    this.spray.update(dt);
  }

  /** Head, eyes and mouth. */
  private think(dt: number, w: number): void {
    const { t, head, body } = this;
    this.seen += dt;
    this.glance -= dt;
    if (this.glance < 0) {
      // nobody has asked her to look at anything: mostly she looks at you
      this.glance = 1.6 + Math.random() * 2.6;
      const q = Math.random();
      if (q < 0.55) this.drift.set((Math.random() - 0.5) * 8, 8 + Math.random() * 4, 58);
      else this.drift.set((Math.random() - 0.5) * 60, 4 + Math.random() * 14, 28 + Math.random() * 10);
    }
    const b = this.blow;
    const look = b ? v1.copy(b.to) : this.seen < 3 ? v1.copy(this.target).applyMatrix4(m4.copy(this.root.matrixWorld).invert()) : v1.copy(this.drift);
    look.y -= 4.3 + body.position.y;
    look.z -= 2;
    const yaw = clamp(Math.atan2(look.x, Math.max(2, look.z)), -1, 1);
    const pitch = clamp(Math.atan2(-look.y, Math.hypot(look.x, look.z)), -0.45, 0.7);
    const k = 1 - Math.exp(-dt * (2 + 4 * w));
    const wind = b && !b.hit ? smooth(b.t, 0, 0.5) : 0;
    this.yaw += (yaw * (0.4 + 0.3 * w) - this.yaw) * k;
    this.pitch += (pitch * 0.55 + (1 - w) * 0.05 - wind * 0.06 - this.pitch) * k;
    const { party } = this;
    const dance = t * 4.7;
    const tilt = Math.sin(t * 0.5) * 0.045 + this.yaw * 0.08 + (b ? -b.arm.s * wind * 0.12 : 0) + Math.sin(dance / 2) * 0.13 * party;
    this.roll += (tilt - this.roll) * k;
    head.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    // she rises and sinks with the sea, ducks before a blow and hops when it lands
    const sea = this.surf.at(this.root.position.x, this.root.position.z) - this.surf.level;
    const low = (1 - w) * 1.5;
    const hop = this.surprise * Math.sin(clamp(1 - this.surprise) * Math.PI) * 1.5;
    body.position.set(Math.sin(t * 0.43) * 0.25 + (b ? -b.arm.s * wind * 0.7 : 0), sea * 0.9 - low - wind * 0.45 + hop + Math.abs(Math.sin(dance / 2)) * 0.7 * party, Math.sin(t * 0.37) * 0.15 + wind * 0.5);

    // breath, and the top of the head following after
    const breath = Math.sin(this.lungs);
    this.move.uPuff.value = 0.09 + breath * 0.1 - wind * 0.12 + this.surprise * 0.18;
    v0.set(body.position.x + this.yaw * 3.2, body.position.y, body.position.z + this.pitch * -3);
    const lag = this.move.uLag.value;
    if (dt > 0 && this.was.lengthSq() > 0) {
      this.lagV.x += (-lag.x * 70 - this.lagV.x * 6.5) * dt - (v0.x - this.was.x) * 7;
      this.lagV.y += (-lag.y * 70 - this.lagV.y * 6.5) * dt - (v0.z - this.was.z) * 7;
      lag.x = clamp(lag.x + this.lagV.x * dt, -1.3, 1.3);
      lag.y = clamp(lag.y + this.lagV.y * dt, -1.3, 1.3);
    }
    this.was.copy(v0);
    const p = this.move.uPuff.value;
    this.hat.position.set(1.62 + lag.x * 0.92 + p * 0.4, 9.18 + p * 0.85, -0.35 + lag.y * 0.92);
    this.hat.rotation.set(-0.02 + lag.y * 0.1, 0, -0.42 - lag.x * 0.12);
    this.hat.scale.setScalar(1.28);

    // eyes
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.blink = 1;
      this.blinkT = 2 + Math.random() * 4;
    }
    this.blink = Math.max(0, this.blink - dt * 6);
    this.winkT -= dt * (b ? 0 : 1);
    if (this.winkT < 0) {
      this.winkT = 11 + Math.random() * 12;
      this.wink = 0.62;
    }
    this.wink = Math.max(0, this.wink - dt);
    const shut = Math.sin(Math.min(1, this.blink) * Math.PI);
    this.eyes.forEach((e, i) => {
      e.open = 0.6 + 0.34 * w + this.surprise * 0.25;
      e.pupil = clamp(0.12 + 0.4 * w + wind * 0.4 + this.surprise * 0.5);
      e.brow = wind * 0.8 - this.surprise * 0.9 + 0.12;
      e.aim.set(clamp(yaw - this.yaw, -0.5, 0.5), clamp(this.pitch - pitch, -0.42, 0.42));
      e.update(dt, Math.max(shut, i === 0 ? smooth(this.wink, 0, 0.12) : 0));
    });
    const inf = this.smile.morphTargetInfluences!;
    const oh = clamp(this.surprise * 1.4 - 0.15);
    inf[1] += (oh - inf[1]) * (1 - Math.exp(-dt * 16));
    const laugh = clamp(this.glee * 1.2 - this.surprise * 1.6 + (this.wink > 0 ? 0.45 : 0) + wind * 0.35 + smooth(this.waving, 0, 0.4) * 0.5 + party * 0.8);
    inf[0] += (clamp(laugh, 0, 1 - inf[1]) - inf[0]) * (1 - Math.exp(-dt * 9));
  }
}
