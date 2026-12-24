import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { MAGI_TEKST as T, STØVSUGERE } from '../content/magi.ts';
import type { Motor } from '../engine/audio.ts';
import { quality } from '../engine/gfx/quality.ts';
import { BTN_COLORS, type PadEvent, type Slot } from '../engine/input.ts';
import type { Show } from '../engine/show.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { clamp, el, esc, lerp, rand } from '../engine/util.ts';
import type { ArcadeView } from '../games/arcade/view.ts';
import type { Particles } from '../games/race/fx.ts';
import { DEN_CAT, DEN_CHAIR, VAC_R } from '../games/worlds/stue-land-den.ts';
import { CUSHION } from '../games/worlds/stue-land-play.ts';
import { roomBoxes, roomPosts } from '../games/worlds/stue-land.ts';
import type { Den } from './den.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A TOY FOR THE BREAK: four robot vacuum cleaners and a floor full of confetti.
//  They drive about by themselves until somebody takes a controller; then it's
//  about who gets the most of it. It counts for nothing at all.
//
//  In the middle of it lies the cat, asleep on a cushion that slides like a
//  curling stone. She'd like to lie where the paw on the floor is, she doesn't
//  mind being pushed there – but she doesn't like to be run into.
//
//    stick = drive      A = turbo      B = hop
// ─────────────────────────────────────────────────────────────────────────────

/** Seconds without anybody at the controls before it drives by itself again. */
const HANDS = 14;
const SPEED = 35;
const TURBO = 68;
/** A robot on its own has all the time in the world. */
const STROLL = 7;
const CAT_R = 9.6;
/** What a turbo in the side costs. */
const SPILL = 6;
const GOLD_WORTH = 5;

/** The part of the floor one can see (corners, clockwise seen from above). */
const FLOOR: [number, number][] = [[-60, 4], [28, 82], [78, 78], [62, -6], [22, -44], [-46, -44]];
/** Where she likes to lie. */
const SPOTS: [number, number][] = [[56, 22], [-36, 14], [12, -14], [30, 58], [-8, 36]];

interface Round {
  x: number;
  z: number;
  r: number;
  chair?: boolean;
}

interface Vac {
  i: number;
  team: TeamId;
  slot: Slot;
  root: THREE.Object3D;
  eyes: THREE.Object3D;
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  /** Which way it looks. */
  a: number;
  lean: number;
  /** Seconds left in which it belongs to whoever holds the controller. */
  hands: number;
  /** Where it's going when nobody steers. */
  goal: { x: number; z: number; t: number };
  turbo: number;
  cool: number;
  dizzy: number;
  blink: number;
  tag: HTMLElement;
  tagT: number;
}

const enum Bit { lies, sucked, falls, gone }
interface Piece {
  state: Bit;
  x: number;
  y: number;
  z: number;
  fx: number;
  fy: number;
  fz: number;
  /** Seconds in the air, and how many there will be. */
  t: number;
  secs: number;
  up: number;
  rot: number;
  tip: number;
  size: number;
  gold: boolean;
  by: Vac | null;
}

const m4 = new THREE.Matrix4();
const v3 = new THREE.Vector3();
const q4 = new THREE.Quaternion();
const e3 = new THREE.Euler();
const s3 = new THREE.Vector3();
const COLORS = ['#ff4d6d', '#ffd23f', '#3ddc84', '#4aa8ff', '#c77dff', '#ff9f1c', '#fff4dc'];

export class Sweepers {
  readonly vacs: Vac[] = [];
  readonly counts: Record<TeamId, number> = { kids: 0, adults: 0 };
  /** Clean floors. */
  readonly stars: Record<TeamId, number> = { kids: 0, adults: 0 };
  /** Nobody has sucked anything up yet this time. */
  fresh = true;
  /** The floor is as good as clean. */
  onClean: (() => void) | null = null;
  /** Somebody has run into Kurt's chair. */
  onChair: (() => void) | null = null;
  onShake: ((k: number) => void) | null = null;
  private readonly pieces: Piece[] = [];
  private readonly mesh: THREE.InstancedMesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly rounds: Round[];
  private readonly cat = { x: DEN_CAT.x as number, z: DEN_CAT.z as number, vx: 0, vz: 0, a: DEN_CAT.rot as number, va: 0, still: 0, awake: 0, hits: 0, calm: 0, by: null as TeamId | null, slap: false };
  private readonly bed: THREE.Object3D;
  private readonly paw: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private spot = 0;
  private spotOn = 0;
  private spotRest = 6;
  private motor: Motor | null = null;
  private pops = 0;
  private done = false;
  private stopped = false;
  private t = 0;

  constructor(
    private readonly den: Den,
    private readonly show: Show,
    private readonly view: ArcadeView,
    private readonly layer: HTMLElement,
    private readonly dust: Particles,
    private readonly glow: Particles,
  ) {
    const { root } = den.world;
    const thing = (n: string) => root.getObjectByName(`den:${n}`)!;
    this.bed = thing('cushion');
    this.rounds = [
      ...roomPosts(root).map((p): Round => ({ x: p.x, z: p.z, r: p.r, chair: Math.hypot(p.x - DEN_CHAIR.x, p.z - DEN_CHAIR.z) < 1 })),
      ...roomBoxes(root).map((b): Round => ({ x: b.x, z: b.z, r: Math.max(b.hx, b.hz) })),
    ];
    const start: [number, number, number][] = [[-8, 0, 0.6], [30, 8, -0.7], [46, 36, -2.2], [10, 54, 2.6]];
    (['kids', 'adults'] as const).forEach((team, k) => {
      for (const slot of [0, 1] as const) {
        const i = k * 2 + slot;
        const [x, z, a] = start[i];
        const tag = el('div', 'pa-tag');
        tag.style.setProperty('--c', CONFIG.teams[team].color);
        layer.append(tag);
        const v: Vac = { i, team, slot, root: thing(`vac${i}`), eyes: thing(`eyes${i}`), x, z, y: 0, vx: 0, vz: 0, vy: 0, a, lean: 0, hands: 0, goal: { x, z, t: 0 }, turbo: 0, cool: 0, dizzy: 0, blink: rand(1, 4), tag, tagT: 0 };
        v.root.add(v.eyes);
        v.eyes.position.set(0, 3, 2.4);
        this.vacs.push(v);
      }
    });

    // the confetti: slightly curled bits of paper
    const n = Math.round(lerp(260, 460, clamp((quality.tier.density - 0.35) / 0.65)));
    const g = new THREE.PlaneGeometry(1.5, 1.05, 4, 1).rotateX(-Math.PI / 2);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, (p.getX(i) / 0.75) ** 2 * 0.26);
    g.computeVertexNormals();
    this.mesh = new THREE.InstancedMesh(g, new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.5 }), n);
    this.mesh.name = 'den:confetti';
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const gold = i < 7;
      this.pieces.push({ state: Bit.lies, x: 0, y: 0.1, z: 0, fx: 0, fy: 0, fz: 0, t: 0, secs: 1, up: 0, rot: rand(0, 6.28), tip: 0, size: gold ? 2 : rand(0.75, 1.25), gold, by: null });
      this.mesh.setColorAt(i, gold ? c.set('#ffcf3a').multiplyScalar(1.7) : c.set(COLORS[i % COLORS.length]));
      this.land(this.pieces[i]);
      this.place(i);
    }
    root.add(this.mesh);

    const tex = pawPicture();
    this.paw = new THREE.Mesh(new THREE.PlaneGeometry(25, 25).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4, fog: false }));
    this.paw.name = 'den:paw';
    this.paw.position.set(0, 0.16, 0);
    root.add(this.paw);
    this.put(0);
  }

  /** The nearest place that isn't in the middle of the furniture (for a camera). */
  clear(x: number, z: number, room: number): { x: number; z: number } {
    for (const o of this.rounds) {
      const [dx, dz] = [x - o.x, z - o.z];
      const d = Math.hypot(dx, dz) || 1e-3;
      const r = o.r + room;
      if (d < r) [x, z] = [o.x + (dx / d) * r, o.z + (dz / d) * r];
    }
    return { x, z };
  }
  /** Where the cat is right now. */
  get catAt(): { x: number; z: number; a: number } {
    return this.cat;
  }
  /** Somebody is playing. */
  get active(): boolean {
    return this.vacs.some((v) => v.hands > 0);
  }

  // ── confetti ──

  /** A place on the floor for it. */
  private land(p: Piece): void {
    for (let i = 0; i < 40; i++) {
      p.x = rand(-60, 78);
      p.z = rand(-44, 82);
      if (inside(p.x, p.z) < 2.5 || this.rounds.some((o) => Math.hypot(o.x - p.x, o.z - p.z) < o.r + 0.8) || (p.x > 67 && p.z < 43) || Math.hypot(this.cat.x - p.x, this.cat.z - p.z) < 10.4) continue;
      break;
    }
    p.y = 0.12 + Math.random() * 0.12;
    p.tip = rand(-0.16, 0.16);
  }
  private place(i: number): void {
    const p = this.pieces[i];
    const k = p.state === Bit.gone ? 0 : p.state === Bit.sucked ? p.size * (1 - p.t) : p.size;
    m4.compose(v3.set(p.x, p.y, p.z), q4.setFromEuler(e3.set(p.tip, p.rot, p.tip * 0.6)), s3.setScalar(Math.max(1e-4, k)));
    this.mesh.setMatrixAt(i, m4);
  }

  /** Everything that's gone comes down again, from one place (Kurt has sneezed). */
  scatter(from: THREE.Vector3, k = 1): void {
    this.pieces.forEach((p) => {
      if (p.state === Bit.gone) this.toss(p, from.x + rand(-2, 2), from.y + rand(-2, 3), from.z + rand(-2, 2), rand(18, 46) * k, rand(1.3, 3.1));
    });
    this.done = false;
    this.fresh = true;
    for (const t of TEAM_IDS) this.counts[t] = 0;
  }
  private toss(p: Piece, x: number, y: number, z: number, up: number, secs: number): void {
    [p.fx, p.fy, p.fz] = [x, y, z];
    this.land(p);
    p.state = Bit.falls;
    p.t = 0;
    p.secs = secs;
    p.up = up;
    p.by = null;
  }
  /** Knocked out of a vacuum cleaner that had just got hold of it. */
  private spill(v: Vac): void {
    let n = Math.min(SPILL, this.counts[v.team]);
    this.counts[v.team] -= n;
    for (const p of this.pieces) {
      if (!n) break;
      if (p.state !== Bit.gone || p.gold) continue;
      n--;
      this.toss(p, v.x, 3, v.z, rand(7, 13), rand(0.6, 1));
      const a = rand(0, 6.28);
      const r = rand(8, 18);
      const [x, z] = [v.x + Math.cos(a) * r, v.z + Math.sin(a) * r];
      if (inside(x, z) > 2) [p.x, p.z] = [x, z];
    }
  }

  private confetti(dt: number): void {
    let left = 0;
    let moved = false;
    this.pops = Math.max(0, this.pops - dt * 13);
    for (let i = 0; i < this.pieces.length; i++) {
      const p = this.pieces[i];
      if (p.state === Bit.gone) continue;
      left++;
      if (p.state === Bit.lies) {
        for (const v of this.vacs) {
          if (v.y > 1.5 || v.dizzy > 0 || this.stopped) continue;
          const [mx, mz] = [v.x + Math.sin(v.a) * 2.6, v.z + Math.cos(v.a) * 2.6];
          const reach = v.hands > 0 ? 6.4 + v.turbo * 3 : 2.6;
          if ((p.x - mx) ** 2 + (p.z - mz) ** 2 > reach * reach) continue;
          p.state = Bit.sucked;
          p.by = v;
          p.t = 0;
          [p.fx, p.fy, p.fz] = [p.x, p.y, p.z];
          break;
        }
        continue;
      }
      moved = true;
      if (p.state === Bit.sucked) {
        const v = p.by!;
        p.t = Math.min(1, p.t + dt / 0.17);
        p.x = lerp(p.fx, v.x + Math.sin(v.a) * 4.4, p.t);
        p.z = lerp(p.fz, v.z + Math.cos(v.a) * 4.4, p.t);
        p.y = p.fy + Math.sin(p.t * Math.PI) * 1.4;
        p.rot += dt * 16;
        if (p.t === 1) {
          p.state = Bit.gone;
          if (v.hands > 0) this.fresh = false;
          this.counts[v.team] += p.gold ? GOLD_WORTH : 1;
          if (p.gold && v.hands > 0) {
            this.pop(`+${GOLD_WORTH}`, v.x, 9, v.z, '#ffd23f');
            this.show.audio.play('coin', { pitch: 1.2, vol: 0.5 });
          } else if (v.hands > 0 && this.pops < 2) {
            this.pops++;
            this.show.audio.play('pop', { pitch: rand(1.7, 2.3), vol: 0.16 });
          }
        }
      } else {
        p.t += dt;
        const k = Math.min(1, p.t / p.secs);
        // up in an arc, then down like paper
        const [tx, tz, ty] = [p.x, p.z, p.y];
        const out = 1 - (1 - k) ** 2;
        const x = lerp(p.fx, tx, out) + Math.sin(p.t * 7 + i) * (1 - k) * 1.4;
        const z = lerp(p.fz, tz, out) + Math.cos(p.t * 6 + i * 2) * (1 - k) * 1.4;
        const y = lerp(p.fy, ty, k * k) + Math.sin(k ** 0.7 * Math.PI) * p.up;
        q4.setFromEuler(e3.set((1 - k) * p.t * 9 + p.tip, p.rot + p.t * 3, (1 - k) * p.t * 7));
        this.mesh.setMatrixAt(i, m4.compose(v3.set(x, y, z), q4, s3.setScalar(p.size)));
        if (k === 1) {
          p.state = Bit.lies;
          p.rot += p.t * 3;
          this.place(i);
        }
        continue;
      }
      this.place(i);
    }
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
    if (!this.done && left < this.pieces.length * 0.07) {
      this.done = true;
      this.onClean?.();
    }
  }

  // ── at the controls ──

  /** `awake`: this one belongs to somebody again. */
  private take(v: Vac): void {
    if (v.hands <= 0) {
      const { input, audio } = this.show;
      // (what they had picked up on their own doesn't count)
      if (this.fresh && !this.active) for (const t of TEAM_IDS) this.counts[t] = 0;
      const dot = (b: 'A' | 'B') => `<em class="btn-dot" style="--c:${BTN_COLORS[b]}">${esc(input.label(v.team, b, v.slot))}</em>`;
      v.tag.innerHTML = `<b>${esc(STØVSUGERE[v.team][v.slot])}</b><span>${dot('A')} ${esc(T.pauseTurbo)} ${dot('B')} ${esc(T.pauseHop)}</span>`;
      v.tagT = 7;
      audio.play('beep', { pitch: 0.9 + v.i * 0.18, vol: 0.4 });
      audio.play('beep', { pitch: 1.2 + v.i * 0.18, vol: 0.4, delay: 0.11 });
      if (v.y === 0) v.vy = 17;
    }
    v.hands = HANDS;
  }

  press(e: PadEvent): void {
    if (this.stopped || !e.team) return;
    const v = this.vacs.find((q) => q.team === e.team && q.slot === e.slot);
    if (!v || v.dizzy > 0) return;
    const { audio, input } = this.show;
    const asleep = v.hands <= 0;
    this.take(v);
    if (asleep) return;
    if (e.btn === 'A' && v.cool <= 0) {
      v.turbo = 0.55;
      v.cool = 1.15;
      audio.play('swoosh-up', { pitch: 1.35 + v.i * 0.06, vol: 0.3 });
      input.rumble(v.team, 0.2, 0.6, 160, v.slot);
      for (let i = 0; i < 3; i++) this.puff(v, 4);
    } else if (e.btn === 'B' && v.y === 0) {
      v.vy = 27;
      audio.play('boing', { pitch: 1.3 + v.i * 0.1, vol: 0.3 });
    }
  }
  /** Dust behind it. */
  private puff(v: Vac, k: number): void {
    this.dust.emit(v3.set(v.x - Math.sin(v.a) * 5, 1.2, v.z - Math.cos(v.a) * 5), { count: 2, jitter: 1.4, spread: 3, vel: new THREE.Vector3(-Math.sin(v.a) * k, 3, -Math.cos(v.a) * k), colors: ['#8a6a50', '#6f5646'], size: [3, 6], life: [0.5, 1], gravity: -1, drag: 2, grow: 1.6 });
  }

  // ── every frame ──

  update(dt: number): void {
    this.t += dt;
    if (dt > 0) {
      const cam = this.view.cam;
      cam.updateMatrixWorld();
      // up on the stick is away from the camera
      const f = v3.set(0, 0, -1).applyQuaternion(cam.quaternion).setY(0).normalize();
      const [fx, fz] = [f.x, f.z];
      let loud = 0;
      let boost = 0;
      for (const v of this.vacs) {
        this.drive(v, dt, fx, fz);
        if (v.hands > 0) {
          loud = Math.max(loud, 0.25 + (Math.hypot(v.vx, v.vz) / SPEED) * 0.75);
          boost = Math.max(boost, v.turbo);
        }
      }
      this.meet();
      this.slide(dt);
      this.confetti(dt);
      if (loud && !this.motor) this.motor = this.show.audio.motor(0);
      this.motor?.set(loud * 1.25, boost, loud ? 0.42 : 0);
    }
    this.put(dt);
  }

  private drive(v: Vac, dt: number, fx: number, fz: number): void {
    const s = this.show.input.stick(v.team, v.slot);
    const push = Math.min(1, Math.hypot(s.x, s.y));
    v.cool -= dt;
    v.turbo = Math.max(0, v.turbo - dt);
    v.dizzy = Math.max(0, v.dizzy - dt);
    if (push > 0.3 && !this.stopped) this.take(v);
    v.hands -= dt;
    let [wx, wz, top] = [0, 0, SPEED];
    if (v.dizzy > 0) top = 0;
    else if (v.hands > 0) {
      const len = Math.hypot(s.x, s.y);
      if (push > 0.16) {
        const [sx, sy] = [(s.x / len) * push, (-s.y / len) * push];
        // (right on the floor is at right angles to away)
        wx = fx * sy - fz * sx;
        wz = fz * sy + fx * sx;
      }
      if (v.turbo > 0) {
        top = TURBO;
        [wx, wz] = [Math.sin(v.a), Math.cos(v.a)];
        if (Math.random() < dt * 22) this.puff(v, 8);
      }
    } else {
      // it strolls from place to place, and stops now and then to look around
      const g = v.goal;
      g.t -= dt;
      const [dx, dz] = [g.x - v.x, g.z - v.z];
      const d = Math.hypot(dx, dz);
      if (g.t < 0 || d < 4) {
        const p = this.pieces[Math.floor(Math.random() * this.pieces.length)];
        if (p.state === Bit.lies) [g.x, g.z] = [p.x, p.z];
        else [g.x, g.z] = [rand(-40, 60), rand(-30, 70)];
        g.t = rand(5, 10);
        if (Math.random() < 0.4) v.goal.t += 2.2;
      }
      top = STROLL;
      if (d > 0.1 && g.t < 9.6) [wx, wz] = [dx / d, dz / d];
    }
    const grip = 1 - Math.exp(-dt * (v.y > 0 ? 1 : v.dizzy > 0 ? 1.7 : v.turbo > 0 ? 9 : 5.5));
    v.vx += (wx * top - v.vx) * grip;
    v.vz += (wz * top - v.vz) * grip;
    v.x += v.vx * dt;
    v.z += v.vz * dt;
    if (v.y > 0 || v.vy > 0) {
      v.vy -= 74 * dt;
      v.y = Math.max(0, v.y + v.vy * dt);
      if (v.y === 0) {
        if (v.vy < -20) this.show.audio.play('bump', { pitch: 1.5, vol: 0.2 });
        v.vy = 0;
      }
    }
    const fast = Math.hypot(v.vx, v.vz);
    const before = v.a;
    if (v.dizzy > 0) v.a += dt * 15 * v.dizzy;
    else if (fast > 1.5) v.a += short(Math.atan2(v.vx, v.vz) - v.a) * (1 - Math.exp(-dt * 9));
    v.lean += (clamp((short(v.a - before) / Math.max(dt, 1e-3)) * 0.035, -0.22, 0.22) - v.lean) * (1 - Math.exp(-dt * 10));
    this.bounce(v);
  }

  /** Off the edges and the furniture. */
  private bounce(v: Vac): void {
    const hit = (nx: number, nz: number, deep: number, chair = false) => {
      v.x += nx * deep;
      v.z += nz * deep;
      const into = -(v.vx * nx + v.vz * nz);
      if (into <= 0) return;
      v.vx += nx * into * 1.45;
      v.vz += nz * into * 1.45;
      v.goal.t = Math.min(v.goal.t, 0.3);
      if (v.hands > 0 && into > 14) {
        this.show.audio.play('bump', { vol: Math.min(0.5, into / 90), pitch: 1.2 });
        if (into > 40) {
          v.turbo = 0;
          this.show.input.rumble(v.team, 0.7, 0.3, 140, v.slot);
          this.onShake?.(0.3);
        }
        if (chair && into > 20) {
          this.den.jolt(Math.min(1, into / 50));
          this.onChair?.();
        }
      }
    };
    for (let i = 0; i < FLOOR.length; i++) {
      const [nx, nz, d] = edge(i, v.x, v.z);
      if (d < VAC_R) hit(nx, nz, VAC_R - d);
    }
    for (const o of this.rounds) {
      const [dx, dz] = [v.x - o.x, v.z - o.z];
      const d = Math.hypot(dx, dz) || 1e-3;
      if (d < o.r + VAC_R) hit(dx / d, dz / d, o.r + VAC_R - d, o.chair);
    }
    // the hearth is a step too high
    if (v.z < 41 + VAC_R && v.x > 68 - VAC_R) {
      if (68 - v.x > v.z - 41 || v.z < 41) hit(-1, 0, v.x - (68 - VAC_R));
      else hit(0, 1, 41 + VAC_R - v.z);
    }
  }

  /** Into each other, and into the cat. */
  private meet(): void {
    const { vacs, cat, show } = this;
    for (let i = 0; i < vacs.length; i++) {
      for (let j = i + 1; j < vacs.length; j++) {
        const [a, b] = [vacs[i], vacs[j]];
        const [dx, dz] = [b.x - a.x, b.z - a.z];
        const d = Math.hypot(dx, dz) || 1e-3;
        const deep = VAC_R * 2 + 0.5 - d;
        if (deep <= 0 || Math.abs(a.y - b.y) > 4) continue;
        const [nx, nz] = [dx / d, dz / d];
        a.x -= nx * deep * 0.5;
        a.z -= nz * deep * 0.5;
        b.x += nx * deep * 0.5;
        b.z += nz * deep * 0.5;
        const into = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
        if (into <= 0) continue;
        const [ramA, ramB] = [a.turbo > 0, b.turbo > 0];
        const k = 0.9 + (ramA !== ramB ? 0.5 : 0);
        for (const [v, dir, ram] of [[a, -1, ramB && !ramA], [b, 1, ramA && !ramB]] as const) {
          v.vx += nx * into * k * dir;
          v.vz += nz * into * k * dir;
          v.goal.t = 0;
          if (ram && into > 34) {
            // rammed in the side: out comes some of what it had in it
            v.dizzy = Math.max(v.dizzy, 0.5);
            if (a.team !== b.team) this.spill(v);
            show.input.rumble(v.team, 0.8, 0.6, 200, v.slot);
          }
        }
        if (into > 16 && (a.hands > 0 || b.hands > 0)) show.audio.play('boing', { pitch: 1.1 + Math.random() * 0.3, vol: Math.min(0.45, into / 100) });
      }
    }
    for (const v of vacs) {
      const [dx, dz] = [cat.x - v.x, cat.z - v.z];
      const d = Math.hypot(dx, dz) || 1e-3;
      const deep = CAT_R + VAC_R - 0.6 - d;
      if (deep <= 0 || v.y > 5) continue;
      const [nx, nz] = [dx / d, dz / d];
      v.x -= nx * deep;
      v.z -= nz * deep;
      const into = (v.vx - cat.vx) * nx + (v.vz - cat.vz) * nz;
      if (into <= 0) continue;
      const mine = v.hands > 0;
      v.vx -= nx * into * 0.75;
      v.vz -= nz * into * 0.75;
      v.goal.t = 0;
      if (!mine) continue;
      cat.vx += nx * into * 0.62;
      cat.vz += nz * into * 0.62;
      cat.va += (nx * v.vz - nz * v.vx) * 0.012 * rand(0.6, 1.2);
      cat.by = v.team;
      cat.still = 0;
      cat.calm = 0;
      if (into > 6) show.audio.play('thud', { pitch: 1.5, vol: Math.min(0.3, into / 120) });
      if (into > 44) {
        // that was rude
        cat.hits++;
        cat.awake = Math.max(cat.awake, cat.hits > 1 ? 1 : 0.55);
        show.audio.play('meow', { pitch: cat.hits > 1 ? 0.75 : 1.05, vol: 0.5 });
        if (cat.hits > 1) this.slap(v);
      } else if (into > 12) cat.awake = Math.max(cat.awake, 0.22);
    }
  }

  /** She has had enough of that one. */
  private slap(v: Vac): void {
    const { cat, den, show } = this;
    if (cat.slap) return;
    cat.slap = true;
    cat.hits = 0;
    show.audio.play('growl', { pitch: 1.5, vol: 0.4 });
    const at = new THREE.Vector3(v.x, 2, v.z);
    den.cat.watch(at);
    // (the paw reaches whoever is still nearby)
    void den.cat.strike(at, () => {
      show.audio.play('slap', { vol: 0.9 });
      this.onShake?.(0.5);
      for (const w of this.vacs) {
        const [dx, dz] = [w.x - cat.x, w.z - cat.z];
        const d = Math.hypot(dx, dz) || 1;
        if (Math.hypot(w.x - at.x, w.z - at.z) > 11) continue;
        w.vx = (dx / d) * 92;
        w.vz = (dz / d) * 92;
        w.vy = 24;
        w.dizzy = 1.7;
        w.turbo = 0;
        this.pop('💫', w.x, 9, w.z, '#ffffff');
        show.input.rumble(w.team, 1, 1, 420, w.slot);
      }
    }).then(() => {
      cat.slap = false;
      cat.calm = 0;
    });
  }

  /** The cushion glides on, slower and slower. */
  private slide(dt: number): void {
    const { cat, den, show } = this;
    cat.x += cat.vx * dt;
    cat.z += cat.vz * dt;
    cat.a += cat.va * dt;
    const slow = Math.exp(-dt * 1.35);
    cat.vx *= slow;
    cat.vz *= slow;
    cat.va *= Math.exp(-dt * 1.7);
    const off = (nx: number, nz: number, deep: number) => {
      cat.x += nx * deep;
      cat.z += nz * deep;
      const into = -(cat.vx * nx + cat.vz * nz);
      if (into <= 0) return;
      cat.vx += nx * into * 1.6;
      cat.vz += nz * into * 1.6;
      cat.va *= -0.6;
      if (into > 9) show.audio.play('thud', { pitch: 1.2, vol: Math.min(0.35, into / 80) });
    };
    for (let i = 0; i < FLOOR.length; i++) {
      const [nx, nz, d] = edge(i, cat.x, cat.z);
      if (d < CAT_R) off(nx, nz, CAT_R - d);
    }
    for (const o of this.rounds) {
      const [dx, dz] = [cat.x - o.x, cat.z - o.z];
      const d = Math.hypot(dx, dz) || 1e-3;
      if (d < o.r + CAT_R) off(dx / d, dz / d, o.r + CAT_R - d);
    }
    if (cat.z < 41 && cat.x > 68 - CAT_R) off(-1, 0, cat.x - (68 - CAT_R));

    const fast = Math.hypot(cat.vx, cat.vz);
    cat.calm += dt;
    if (cat.calm > 5) cat.hits = 0;
    if (cat.calm > 1.2 && !cat.slap) cat.awake = Math.max(0, cat.awake - dt * 0.5);
    den.cat.awake = cat.awake;

    // is this where she'd like to lie?
    this.spotRest = this.active ? this.spotRest - dt : Math.max(this.spotRest, 1.5);
    const [sx, sz] = SPOTS[this.spot];
    const want = this.spotRest <= 0 && this.active;
    this.spotOn = clamp(this.spotOn + (want ? dt * 1.6 : -dt * 2.4));
    if (!want) return;
    const near = Math.hypot(cat.x - sx, cat.z - sz) < 6.5;
    cat.still = near && fast < 5 ? cat.still + dt : 0;
    if (cat.still < 0.35 || !cat.by) return;
    const pts = 20;
    this.counts[cat.by] += pts;
    this.fresh = false;
    this.pop(`💛 +${pts} ${T.pauseCat}`, cat.x, 17, cat.z, CONFIG.teams[cat.by].color, true);
    show.audio.play('meow', { pitch: 1.35, vol: 0.5 });
    show.audio.play('sparkle', { vol: 0.6, delay: 0.15 });
    this.glow.emit(v3.set(cat.x, 8, cat.z), { count: 40, jitter: 6, spread: 9, vel: new THREE.Vector3(0, 13, 0), colors: ['#ff7aa8', '#ffd23f', '#ff9fc4'], size: [1.4, 3], life: [0.8, 1.8], gravity: 5, drag: 1.2 });
    cat.by = null;
    cat.still = 0;
    this.spot = (this.spot + 1 + Math.floor(Math.random() * (SPOTS.length - 2))) % SPOTS.length;
    this.spotRest = 7;
  }

  /** Everything to where it is now. */
  private put(dt: number): void {
    const { cat, den, t } = this;
    for (const v of this.vacs) {
      const fast = Math.hypot(v.vx, v.vz);
      const shiver = v.hands > 0 ? Math.sin(t * 60 + v.i) * 0.05 * Math.min(1, fast / 20) : 0;
      v.root.position.set(v.x, v.y + shiver, v.z);
      v.root.rotation.set(v.y > 0 ? clamp(-v.vy * 0.006, -0.2, 0.2) : 0, v.a, -v.lean, 'YXZ');
      const s = v.y > 0 ? 1 + clamp(v.vy * 0.003, -0.05, 0.08) : 1;
      v.root.scale.set(1 / Math.sqrt(s), s, 1 / Math.sqrt(s));
      v.blink -= dt;
      if (v.blink < -0.12) v.blink = rand(1.5, 5);
      const shut = v.blink < 0 && v.dizzy <= 0;
      v.eyes.scale.set(1, shut ? 0.14 : 1, 1);
      v.eyes.rotation.set(clamp(-fast * 0.004, -0.2, 0), v.dizzy > 0 ? Math.sin(t * 22) * 0.7 : v.hands > 0 ? 0 : Math.sin(t * 0.7 + v.i * 2) * 0.5, v.dizzy > 0 ? Math.sin(t * 17) * 0.3 : 0);
    }
    this.bed.position.set(cat.x, 0, cat.z);
    this.bed.rotation.y = cat.a;
    den.cat.root.position.set(cat.x, CUSHION, cat.z);
    den.cat.root.rotation.y = cat.a;
    const [sx, sz] = SPOTS[this.spot];
    this.paw.position.x = sx;
    this.paw.position.z = sz;
    this.paw.rotation.y = -0.6 + Math.sin(t * 0.8) * 0.06;
    this.paw.scale.setScalar(0.94 + 0.05 * Math.sin(t * 3.4));
    this.paw.material.opacity = this.spotOn * (0.72 + 0.22 * Math.sin(t * 3.4));
    this.paw.visible = this.spotOn > 0.01;
  }

  /** The name tags (after the camera has moved). */
  tags(dt: number): void {
    for (const v of this.vacs) {
      v.tagT -= dt;
      const on = v.tagT > 0 && v.hands > 0 && !this.stopped;
      v.tag.classList.toggle('on', on);
      if (!on) continue;
      const p = this.view.project(v3.set(v.x, v.y + 9.5, v.z));
      v.tag.style.translate = `${p.x.toFixed(1)}px ${p.y.toFixed(1)}px`;
    }
  }
  /** Something small that jumps up from the floor. */
  private pop(text: string, x: number, y: number, z: number, color: string, big = false): void {
    const p = this.view.project(v3.set(x, y, z));
    if (!p.visible) return;
    const d = el('div', `pa-pop${big ? ' big' : ''}`, `<b>${esc(text)}</b>`);
    const edge = big ? 350 : 90;
    d.style.cssText = `left:${clamp(p.x, edge, 1920 - edge)}px;top:${p.y}px;--c:${color}`;
    this.layer.append(d);
    window.setTimeout(() => d.remove(), big ? 2200 : 1100);
  }

  /** Enough now: everything stays where it is. */
  stop(): void {
    this.stopped = true;
    this.motor?.stop();
    this.motor = null;
    for (const v of this.vacs) v.hands = 0;
  }
  dispose(): void {
    this.stop();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
    this.paw.geometry.dispose();
    this.paw.material.map?.dispose();
    this.paw.material.dispose();
  }
}

const short = (a: number): number => ((((a + Math.PI) % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2)) - Math.PI;

/** The inward direction of one side of the floor, and how far inside of it a place is. */
function edge(i: number, x: number, z: number): [number, number, number] {
  const [ax, az] = FLOOR[i];
  const [bx, bz] = FLOOR[(i + 1) % FLOOR.length];
  const l = Math.hypot(bx - ax, bz - az);
  const [nx, nz] = [(bz - az) / l, -(bx - ax) / l];
  return [nx, nz, (x - ax) * nx + (z - az) * nz];
}
/** How far it is to the nearest edge (negative = outside). */
function inside(x: number, z: number): number {
  let d = Infinity;
  for (let i = 0; i < FLOOR.length; i++) d = Math.min(d, edge(i, x, z)[2]);
  return d;
}

/** "Here, please": a paw print in a ring of light. */
function pawPicture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d')!;
  g.translate(256, 256);
  g.strokeStyle = 'rgba(255, 214, 110, .95)';
  g.lineWidth = 12;
  g.setLineDash([46, 26]);
  g.lineCap = 'round';
  g.beginPath();
  g.arc(0, 0, 226, 0, 7);
  g.stroke();
  const halo = g.createRadialGradient(0, 0, 60, 0, 0, 240);
  halo.addColorStop(0, 'rgba(255, 190, 90, .34)');
  halo.addColorStop(1, 'rgba(255, 190, 90, 0)');
  g.fillStyle = halo;
  g.fillRect(-256, -256, 512, 512);
  g.fillStyle = 'rgba(255, 224, 150, .95)';
  const pad = (x: number, y: number, rx: number, ry: number, a: number) => {
    g.beginPath();
    g.ellipse(x, y, rx, ry, a, 0, 7);
    g.fill();
  };
  pad(0, 52, 74, 60, 0);
  pad(-94, -8, 28, 38, -0.45);
  pad(-38, -70, 30, 42, -0.14);
  pad(38, -70, 30, 42, 0.14);
  pad(94, -8, 28, 38, 0.45);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
