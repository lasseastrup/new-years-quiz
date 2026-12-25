import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, type TeamId } from '../../config.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { disposeObject } from '../../engine/textures.ts';
import type { Pose } from '../../figures/figure.ts';
import { ball, cone, cyl, pill, plate, ring, star, taper, turned } from '../../figures/shapes.ts';
import type { Player } from '../arcade/arcade.ts';
import { Bubble } from '../bubble.ts';
import { Build, box, type Mats } from '../worlds/kit.ts';
import type { Loot } from './hunt-chests.ts';
import type { HuntField } from './hunt-field.ts';
import { Stunt } from './stunt.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: the four who hunt. How they run, skid, jump, dig, stagger under
//  a chest, dive, tumble, float in Zorp's light and hop about as a snowman –
//  and what they have in their hands: a detector that points and glows, and a
//  spade. The rules are in hunt.ts; here is only how a body moves and looks.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
/** The difference between two directions, the short way round. */
export const turnTo = (from: number, to: number): number => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** How big the figures are, and how wide. */
export const SIZE = 1.45;
export const BODY_R = 0.8;
/** How tall they are, more or less (hats bend). */
const TALL = 3.2;

/** Seconds the flying dive lasts, and how long one lies there afterwards. */
export const DIVE = 0.42;
export const DIVE_LIE = 0.4;
export const DIVE_SPEED = 19;

export type FolkMode = 'run' | 'dive' | 'knock' | 'snow' | 'lifted';
export type Hold = 'none' | 'solo' | 'pair' | 'drag';

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const P = Math.PI;
const S = Math.sin;
const WHITE = new THREE.Color('#ffffff');

/** Lets a figure stand out where it's dark. (Only numbers change, so it needs no shaders of its own.) */
export function limelight(root: THREE.Object3D, bright: number, edge: number): void {
  const seen = new Set<THREE.Material>();
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
    if (!m?.isMeshStandardMaterial || seen.has(m)) return;
    seen.add(m);
    m.color.multiplyScalar(bright);
    const old = m.onBeforeCompile;
    m.onBeforeCompile = (s, r) => {
      old.call(m, s, r);
      const rim = s.uniforms.uRim as { value: THREE.Color } | undefined;
      if (rim) s.uniforms.uRim = { value: rim.value.clone().multiplyScalar(edge) };
    };
  });
}

/** What a body reports to the game: sounds, dust, footprints. */
export interface FolkEvents {
  step(f: Folk, x: number, z: number): void;
  land(f: Folk, speed: number): void;
  skid(f: Folk): void;
  thud(f: Folk, speed: number): void;
}

export class Folk {
  readonly pos = new THREE.Vector3();
  readonly vel = new THREE.Vector3();
  face = 0;
  mode: FolkMode = 'run';
  /** Seconds in this mode. */
  t = 0;
  /** Where the stick wants to go in the world (length 0–1). */
  readonly want = new THREE.Vector3();
  /** Top speed, and how quickly it's reached. */
  top = 10;
  grip = 9;
  air = false;

  /** What they carry, how, and at which end (−1 = left of it, 1 = right). */
  loot: Loot<Folk> | null = null;
  hold: Hold = 'none';
  end = 1;

  /** Has just got hold of a chest: a moment's peace to get away with it. */
  grace = 0;
  /** Nobody can knock them over yet · their hands need a moment · the dive, the jump and the side-step need a moment. */
  safe = 0;
  handsOff = 0;
  diveCool = 0;
  hopCool = 0;
  /** A side-step under way: seconds left. */
  hop = 0;
  readonly hopDir = new THREE.Vector3();
  /** Seconds since the last stroke of the spade (9 = not digging). */
  stroke = 9;
  digging = 0;
  /** The dive has already hit somebody. */
  spent = false;
  /** How warm it is (0–1), and where the treasure is (an angle in the world), for the detector. */
  heat = 0;
  lead = 0;
  /** Cheers for a moment when nothing else happens. */
  joy = 0;
  /** A last bit of shaking after something. */
  dizzy = 0;
  /** On tiptoe (0–1), and where the one who mustn't hear it is (an angle in the world). */
  sneak = 0;
  wary = 0;

  readonly stunt: Stunt;
  /** Pulled towards a treasure they have almost found: how long, and where to. */
  pull = 0;
  readonly pullTo = new THREE.Vector3();
  /** Seconds since they threw something (9 = long ago). */
  threw = 9;

  private phase: number;
  private lastFoot = 0;
  private going = 0;
  private lean = 0;
  private roll = 0;
  private skidT = 0;
  squash = 0;
  squashV = 0;
  private sway = 0;
  private toolK = 0;
  private spadeK = 0;
  private sweep = Math.random() * 9;
  private readonly tool = new THREE.Group();
  private readonly spade = new THREE.Group();
  private readonly tongue: THREE.Mesh;
  private readonly snow = new THREE.Group();
  private readonly stars = new THREE.Group();
  /** Around it while nobody can touch it. */
  private readonly bubble = new Bubble(1.36);
  /** The bulb and the coil: glass with a light in it. */
  readonly lamp: THREE.MeshPhysicalMaterial;
  private readonly antenna = new THREE.Group();

  constructor(
    readonly p: Player,
    mats: Mats,
    private readonly field: HuntField,
    /** The floor under a point, holes included. */
    private readonly floor: (x: number, z: number, y: number) => number,
    private readonly ev: FolkEvents,
  ) {
    this.phase = p.index * 1.7;
    this.stunt = new Stunt(p.fig, SIZE, (x, z) => this.floor(x, z, this.stunt.at.y));
    this.stunt.gravity = 24;
    this.stunt.onLand = (speed) => {
      this.ev.thud(this, speed);
      return false;
    };
    const color = CONFIG.teams[p.team].color;
    this.lamp = new THREE.MeshPhysicalMaterial({ color: '#c9d6ff', roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.05, emissive: '#3f6bff' });
    this.buildTool(mats, color);
    this.buildSpade(mats, color);
    const { fig } = p;
    this.tongue = new THREE.Mesh(pill(0.055, 0.1, 10), new THREE.MeshStandardMaterial({ color: '#ff5a7a', roughness: 0.4 }));
    this.tongue.position.set(0.1, 0.42 - 0.2, 0.415);
    this.tongue.rotation.set(-0.35, 0, 0.25);
    this.tongue.visible = false;
    fig.head.add(this.tongue);
    this.buildSnow(mats);
    this.buildStars();
    fig.body.add(this.tool, this.spade);
    this.bubble.mesh.position.y = 1.12;
    fig.root.add(this.snow, this.bubble.mesh);
    for (const o of [this.tool, this.spade, this.snow]) enableShadows(o);
  }

  // ───────────────────────────── what they hold ─────────────────────────────

  /** A treasure hunter's detector: a coil on a stick, a box with a dial, and a lamp on a springy wire. The hand is at 0, 0, 0. */
  private buildTool(mats: Mats, color: string): void {
    const b = new Build();
    const gloss = mats.get('gloss');
    b.add(gloss, taper([[0, 0.42, -0.5], [0, 0, 0], [0, -0.62, 1.0]], [0.035, 0.035], 7, 12), '#e6e9f2');
    b.add(gloss, turned([[0, 0], [0.13, 0], [0.13, 0.3], [0, 0.3]], 12), '#2a2d3a', [0, 0.42, -0.5], [-0.7, 0, 0], [1, 1, 0.7]);
    b.add(gloss, cyl(0.055, 0.055, 0.24, 10), '#2a2d3a', [0, 0.02, 0.0], [0.99, 0, 0]);
    b.add(gloss, box(0.26, 0.22, 0.34, 0.06, 2), color, [0, 0.16, 0.12], [0.35, 0, 0]);
    b.add(gloss, cyl(0.09, 0.09, 0.03, 16), '#fff6e2', [0, 0.27, 0.06], [0.35, 0, 0]);
    // the coil, close to the ground
    b.add(gloss, ring(0.34, 0.075, 28, 10), color, [0, -0.66, 1.12], [P / 2 - 0.06, 0, 0]);
    b.add(gloss, box(0.62, 0.05, 0.08, 0.02, 1), '#2a2d3a', [0, -0.66, 1.12]);
    b.into(this.tool);
    const glow = new THREE.Mesh(ring(0.34, 0.034, 28, 6), this.lamp);
    glow.position.set(0, -0.6, 1.12);
    glow.rotation.x = P / 2 - 0.06;
    glow.userData.noCast = true;
    this.tool.add(glow);
    // a bulb on a wire
    const parts = [ball(0.13, 16, 12).translate(0, 0.5, 0), cyl(0.018, 0.012, 0.42, 6).translate(0, 0.21, 0)].map((g) => {
      for (const k of Object.keys(g.attributes)) if (k !== 'position' && k !== 'normal') g.deleteAttribute(k);
      return g.index ? g.toNonIndexed() : g;
    });
    const bulb = new THREE.Mesh(mergeGeometries(parts), this.lamp);
    bulb.userData.noCast = true;
    this.antenna.add(bulb);
    this.antenna.position.set(0, 0.27, 0.12);
    this.tool.add(this.antenna);
  }

  private buildSpade(mats: Mats, color: string): void {
    const b = new Build();
    b.add(mats.get('wood', 0.5), cyl(0.045, 0.045, 1.25, 8), '#c08a4e', [0, 0.1, 0]);
    b.add(mats.get('wood', 0.5), cyl(0.05, 0.05, 0.34, 8), color, [0, 0.76, 0], [0, 0, P / 2]);
    const blade = plate((s) => {
      s.moveTo(-0.23, 0.26);
      s.lineTo(0.23, 0.26);
      s.lineTo(0.22, -0.1);
      s.quadraticCurveTo(0.14, -0.3, 0, -0.38);
      s.quadraticCurveTo(-0.14, -0.3, -0.22, -0.1);
      s.closePath();
    }, 0.035, 0.012);
    b.add(mats.get('metal'), blade, '#dfe4ee', [0, -0.72, 0]);
    b.add(mats.get('wood', 0.5), cyl(0.07, 0.05, 0.22, 10), color, [0, -0.45, 0]);
    b.into(this.spade);
    this.spade.visible = false;
  }

  /** Two snowballs with a face on top. (It's their own face.) */
  private buildSnow(mats: Mats): void {
    const b = new Build();
    const snow = mats.get('sugar', 0.8);
    b.add(snow, ball(0.86, 26, 18), '#f3f7ff', [0, 0.62, 0], [0, 0, 0], [1, 0.9, 1]);
    b.add(snow, ball(0.62, 24, 16), '#f3f7ff', [0, 1.42, 0], [0, 0, 0], [1, 0.86, 1]);
    const gloss = mats.get('gloss');
    for (const y of [1.25, 1.45, 0.75]) b.add(gloss, ball(0.055, 10, 8), '#1c1a22', [0, y, y > 1 ? 0.59 : 0.85]);
    b.add(gloss, cone(0.07, 0.5, 10), '#ff8a2a', [0, 1.86, 0.62], [P / 2, 0, 0]);
    for (const s of [-1, 1]) b.add(mats.get('wood', 0.5), taper([[s * 0.5, 1.45, 0], [s * 0.95, 1.65, 0.05], [s * 1.35, 1.95, 0]], [0.045, 0.02], 6, 8), '#6b4a30');
    b.into(this.snow);
    this.snow.visible = false;
  }

  private buildStars(): void {
    const mat = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb300', emissiveIntensity: 0.9, roughness: 0.4 });
    const geo = plate((s) => star(s, 0.2, 0.5), 0.07, 0.02);
    for (let i = 0; i < 4; i++) {
      const m = new THREE.Mesh(geo, mat);
      m.userData.noShadow = true;
      this.stars.add(m);
    }
    this.stars.visible = false;
  }
  /** Goes into the scene, not on the figure (that one turns over). */
  get headache(): THREE.Object3D {
    return this.stars;
  }

  // ───────────────────────────── states ─────────────────────────────

  get team(): TeamId {
    return this.p.team;
  }
  /** Can run, dig, take hold of things. */
  get able(): boolean {
    return this.mode === 'run' && this.hop <= 0;
  }
  get speed(): number {
    return Math.hypot(this.vel.x, this.vel.z);
  }

  private set(mode: FolkMode): void {
    this.mode = mode;
    this.t = 0;
  }

  stand(x: number, z: number, yaw: number): void {
    this.set('run');
    this.pos.set(x, this.floor(x, z, 1e6), z);
    this.vel.set(0, 0, 0);
    this.want.set(0, 0, 0);
    this.face = yaw;
    this.stunt.stand(x, this.pos.y, z, yaw);
  }

  /** Into the air, arms first. */
  dive(yaw: number): void {
    this.set('dive');
    this.face = yaw;
    this.spent = false;
    this.diveCool = 1.15;
    this.vel.set(S(yaw) * DIVE_SPEED, 0, Math.cos(yaw) * DIVE_SPEED);
    this.pos.y += 0.05;
    this.squashV -= 5;
  }

  jump(v: number): void {
    this.vel.y = v;
    this.air = true;
    this.pos.y += 0.05;
    this.hopCool = 0.28;
    this.squashV -= 7;
  }

  /** A quick step to the side, out of the way of somebody who comes flying. */
  sidestep(x: number, z: number): void {
    this.hopDir.set(x, 0, z).normalize();
    this.hop = 0.3;
    this.hopCool = 1.3;
    this.squashV -= 6;
  }

  /** Knocked over: head over heels in this direction. */
  knock(dx: number, dz: number, power = 1): void {
    this.set('knock');
    this.loot = null;
    this.hold = 'none';
    this.hop = 0;
    this.stroke = 9;
    this.digging = 0;
    this.p.fig.play(null);
    this.p.fig.mood('scream', 0.6);
    v0.set(dx * 9 * power, 6.4 * Math.sqrt(power), dz * 9 * power);
    // it turns about the axis across the way it flies
    v1.set(dz, 0, -dx).multiplyScalar(9 + Math.random() * 3);
    v1.y = (Math.random() - 0.5) * 5;
    this.stunt.launch(v0, v1);
  }

  freeze(): void {
    this.set('snow');
    this.loot = null;
    this.hold = 'none';
    this.vel.set(0, 0, 0);
    this.p.fig.play(null);
    this.p.fig.mood('wow', 1.2);
    this.squashV += 7;
  }
  thaw(): void {
    this.set('run');
    this.safe = 1.3;
    this.squashV -= 6;
    this.p.fig.mood('happy', 1);
  }

  lift(): void {
    this.set('lifted');
    this.p.fig.play(null);
    this.p.fig.mood('scream', 0);
    this.vel.set(0, 0, 0);
  }
  drop(vx: number, vz: number): void {
    this.set('run');
    this.air = true;
    this.vel.set(vx, 1, vz);
    this.p.fig.mood('dizzy', 1.2);
    this.safe = 1.5;
  }

  hit(): void {
    this.stroke = 0;
    this.digging = 0.5;
  }

  // ───────────────────────────── every frame ─────────────────────────────

  /** Clocks that always run. */
  cool(dt: number): void {
    this.t += dt;
    this.stroke += dt;
    this.threw += dt;
    this.pull = Math.max(0, this.pull - dt);
    this.digging = Math.max(0, this.digging - dt);
    this.safe = Math.max(0, this.safe - dt);
    this.grace = Math.max(0, this.grace - dt);
    this.handsOff = Math.max(0, this.handsOff - dt);
    this.diveCool = Math.max(0, this.diveCool - dt);
    this.hopCool = Math.max(0, this.hopCool - dt);
    this.joy = Math.max(0, this.joy - dt);
    this.dizzy = Math.max(0, this.dizzy - dt);
  }

  /** One step of moving by themselves. */
  move(dt: number, gravity: number): void {
    if (this.mode === 'knock') {
      const st = this.stunt;
      const under = this.field.over(st.at.x, st.at.z, st.at.y + 0.6) - 1.4;
      st.update(dt);
      if (st.on) {
        if (st.at.y > under) {
          // the head meets the underside of the table
          st.at.y = under;
          st.vel.y = Math.min(0, st.vel.y);
        }
        this.field.keepIn(st.at, 1);
        this.field.pushOut(st.at, BODY_R, st.vel, 0.5);
        if (st.mode === 'lie' && this.t > 0.66) st.rise(this.face);
        // never longer than this, wherever they have landed
        if (this.t > 1.9) st.stand(st.at.x, this.floor(st.at.x, st.at.z, st.at.y), st.at.z, this.face);
      }
      const r = this.p.fig.root.position;
      this.pos.set(st.on ? st.at.x : r.x, st.on ? Math.max(this.floor(st.at.x, st.at.z, st.at.y), st.at.y - 1.5) : r.y, st.on ? st.at.z : r.z);
      this.vel.set(st.on ? st.vel.x : 0, 0, st.on ? st.vel.z : 0);
      if (!st.on) {
        this.set('run');
        this.safe = 1.3;
        this.handsOff = 0.15;
        this.dizzy = 0.7;
        this.vel.set(0, 0, 0);
      }
      return;
    }
    if (this.mode === 'lifted') return;
    const { pos, vel } = this;
    if (this.mode === 'dive') {
      const k = this.t < DIVE ? 1 : Math.exp(-(this.t - DIVE) * 9);
      const v = (this.spent ? 5 : DIVE_SPEED) * k;
      vel.x = S(this.face) * v;
      vel.z = Math.cos(this.face) * v;
      if (this.t > DIVE + DIVE_LIE) {
        this.set('run');
        vel.multiplyScalar(0.3);
        this.squashV -= 5;
      }
    } else if (this.mode === 'snow') {
      // a snowman can hop
      const w = this.want.length();
      if (!this.air && w > 0.4 && this.t > 0.15) {
        vel.set((this.want.x / w) * 4.2, 3.4 + gravity * 0.05, (this.want.z / w) * 4.2);
        this.air = true;
        this.squashV -= 6;
        this.face += turnTo(this.face, Math.atan2(this.want.x, this.want.z)) * 0.7;
      } else if (!this.air) vel.multiplyScalar(Math.exp(-dt * 12));
    } else if (this.hop > 0) {
      this.hop -= dt;
      vel.x = this.hopDir.x * 17;
      vel.z = this.hopDir.z * 17;
      if (this.hop <= 0) vel.multiplyScalar(0.55);
    } else {
      // uphill is slower
      const sp = this.speed;
      let top = this.top;
      if (sp > 0.5) {
        const d = 0.7;
        const up = (this.floor(pos.x + (vel.x / sp) * d, pos.z + (vel.z / sp) * d, pos.y + 0.6) - this.floor(pos.x, pos.z, pos.y)) / d;
        top /= 1 + clamp(up, 0, 2) * 0.55;
      }
      const k = damp(this.air ? this.grip * 0.32 : this.grip, dt);
      const tx = this.want.x * top;
      const tz = this.want.z * top;
      if (!this.air && sp > this.top * 0.62 && tx * vel.x + tz * vel.z < -0.35 * sp * this.top && this.skidT <= 0) {
        this.skidT = 0.26;
        this.ev.skid(this);
      }
      vel.x += (tx - vel.x) * k;
      vel.z += (tz - vel.z) * k;
    }
    this.skidT = Math.max(0, this.skidT - dt);
    pos.x += vel.x * dt;
    pos.z += vel.z * dt;
    this.settle(dt, gravity);
  }

  /** Out of the scenery, inside the fence, down on the ground. */
  settle(dt: number, gravity: number): void {
    const { pos, vel } = this;
    if (this.air) {
      const under = this.field.over(pos.x, pos.z, pos.y + 1.2) - TALL;
      if (pos.y > under) {
        pos.y = under;
        vel.y = Math.min(0, vel.y);
      }
    }
    this.field.pushOut(pos, BODY_R, vel, TALL);
    if (this.field.keepIn(pos, BODY_R + 0.25)) {
      // the fence gives a little
      const e = this.field.edge(pos.x * 1.01, pos.z * 1.01);
      if (e > -3 && this.mode === 'dive') vel.multiplyScalar(0.2);
    }
    const f = this.floor(pos.x, pos.z, pos.y + 0.65);
    const run = Math.hypot(vel.x, vel.z);
    if (!this.air && f < pos.y - (run * dt * 1.5 + 0.06)) {
      // over the edge
      this.air = true;
      vel.y = Math.min(0, vel.y);
    }
    if (this.air) {
      vel.y -= gravity * (this.hold !== 'none' ? 1.7 : 1) * (vel.y < 0 ? 1.15 : 1) * dt;
      pos.y += vel.y * dt;
      if (pos.y <= f) {
        const v = -vel.y;
        pos.y = f;
        this.air = false;
        vel.y = 0;
        if (v > 3) {
          this.squashV += Math.min(9, v * 0.8);
          this.ev.land(this, v);
        }
      }
    } else {
      // small steps up are taken smoothly
      pos.y += (f - pos.y) * (f > pos.y ? damp(28, dt) : 1);
      vel.y = 0;
    }
  }

  // ───────────────────────────── how it looks ─────────────────────────────

  /** Pose the figure and its tools. `still` = nobody plays yet (or any more). */
  show(dt: number, time: number, still = false): void {
    const { fig } = this.p;
    const { root, body } = fig;
    this.squashV += (-this.squash * 330 - this.squashV * 14) * Math.min(dt, 0.033);
    this.squash = clamp(this.squash + this.squashV * dt, -0.32, 0.5);
    const q = this.squash;
    body.scale.set(1 + q * 0.45, 1 - q * 0.9, 1 + q * 0.45);

    const digs = this.digging > 0 && this.mode === 'run';
    this.spadeK += ((digs ? 1 : 0) - this.spadeK) * damp(22, dt);
    const inHand = this.mode === 'run' && this.hold === 'none' && !digs && this.joy <= 0 && !still;
    this.toolK += ((inHand ? 1 : 0) - this.toolK) * damp(16, dt);
    this.tongue.visible = digs || this.hold === 'solo' || this.hold === 'drag';
    this.spade.visible = this.spadeK > 0.05;
    this.snow.visible = this.mode === 'snow';
    this.tool.visible = this.mode !== 'snow';
    // under a chest there's no room for a high hat
    const flat = this.hold === 'solo' ? 0.4 : 1;
    fig.hat.scale.y += (flat - fig.hat.scale.y) * damp(18, dt);

    if (this.mode === 'knock') {
      // (the stunt moves the figure)
    } else if (this.mode === 'lifted') {
      root.position.copy(this.pos);
      root.rotation.set(0, this.face, 0);
      fig.pose({ a0: [-2.2 + S(time * 13) * 0.8, 0.9], a1: [-2.2 + S(time * 12 + 2) * 0.8, 0.9], l0: [S(time * 11) * 0.8, 0.35], l1: [S(time * 11 + 2.5) * 0.8, 0.35], rx: 0.5 + S(time * 2.3) * 0.4, rz: S(time * 1.9) * 0.5, hx: -0.3 }, damp(14, dt));
    } else {
      root.position.copy(this.pos);
      root.rotation.set(0, this.face, 0);
      if (this.mode === 'dive') this.poseDive(time);
      else if (this.mode === 'snow') fig.pose({ y: 0.32, rz: S(time * 9) * 0.05, rx: this.air ? -0.12 : 0.04, a0: [0, 0], a1: [0, 0] }, damp(16, dt));
      else if (digs) this.poseDig(dt);
      else if (!fig.playing) this.poseRun(dt, time, still);
    }
    // (inside the snowballs one only sees the head)
    for (const l of [...fig.legs, ...fig.arms]) l.visible = this.mode !== 'snow';
    this.showTools(dt, time);
    this.showStars(time);
    // nobody can touch it yet
    this.bubble.show(still || this.mode !== 'run' ? 0 : Math.min(1, this.safe / 0.45), time);
  }

  private poseDive(time: number): void {
    const { fig } = this.p;
    const k = clamp(this.t / 0.09, 0, 1);
    const up = smoothstep(this.t, DIVE + DIVE_LIE - 0.16, DIVE + DIVE_LIE);
    const fly = this.t < DIVE ? S((this.t / DIVE) * P) : 0;
    const w = k * (1 - up);
    fig.pose({ rx: 1.5 * w, y: 0.36 * w + fly * 0.32, a0: [-3.0 * w, 0.22], a1: [-3.0 * w, 0.22], l0: [0.25 * w + S(time * 30) * 0.25 * w, 0.12], l1: [0.25 * w - S(time * 30) * 0.25 * w, 0.12], hx: -0.75 * w }, 0.75);
    fig.body.position.z = -0.75 * w;
  }

  private poseDig(dt: number): void {
    const { fig } = this.p;
    // the spade goes in at once and comes up with earth on it
    const s = this.stroke;
    const down = s < 0.07 ? 1 : 1 - smoothstep(s, 0.07, 0.2);
    const heave = smoothstep(s, 0.07, 0.15) * (1 - smoothstep(s, 0.2, 0.34));
    fig.pose({ rx: 0.28 + down * 0.42 - heave * 0.2, ry: heave * 0.45, y: -0.1 * down, a0: [-1.05 + down * 0.5 - heave * 0.5, 0.05], a1: [-1.25 + down * 0.5 - heave * 0.5, 0.02], l0: [-0.42, 0.22], l1: [0.36, 0.22], hx: 0.22 - heave * 0.3, hz: 0.1 }, damp(42, dt));
    fig.body.position.z = 0;
    this.lean = this.roll = 0;
  }

  private poseRun(dt: number, time: number, still: boolean): void {
    const { fig } = this.p;
    // (evened out: whoever runs into a wall has a speed in every other picture only)
    this.going += (this.speed - this.going) * damp(18, dt);
    const v = this.going;
    const k = Math.min(1.15, v / 9.5);
    // legs: long steps when running, short and quick ones under a chest
    const heavy = this.hold === 'solo' || this.hold === 'drag';
    const stride = heavy ? 1.5 : 2.55;
    this.phase += dt * (v > 0.4 ? (v / stride) * P + 1.5 : 0);
    const foot = Math.floor(this.phase / P);
    if (foot !== this.lastFoot && v > 1.2 && !this.air) {
      const s = foot % 2 ? 1 : -1;
      this.ev.step(this, this.pos.x + Math.cos(this.face) * 0.24 * s, this.pos.z - S(this.face) * 0.24 * s);
    }
    this.lastFoot = foot;

    // turn to where it's going; lean into the curve and into the start
    const go = this.hold === 'pair' ? null : this.hold === 'drag' && this.loot ? Math.atan2(this.loot.pos.x - this.pos.x, this.loot.pos.z - this.pos.z) : v > 0.6 ? Math.atan2(this.vel.x, this.vel.z) : this.want.lengthSq() > 0.04 ? Math.atan2(this.want.x, this.want.z) : null;
    let turned = 0;
    if (go !== null && this.skidT <= 0) {
      const d = turnTo(this.face, go);
      turned = d * damp(15, dt);
      this.face += turned;
    }
    const accel = clamp((this.want.length() * this.top - v) / Math.max(4, this.top), -1, 1);
    this.lean += ((this.skidT > 0 ? -0.5 : 0.17 * k + accel * 0.2) - this.lean) * damp(12, dt);
    this.roll += (clamp(-turned / Math.max(dt, 1e-3) * 0.05, -0.32, 0.32) - this.roll) * damp(10, dt);

    const ph = this.phase;
    const s = S(ph);
    const pose: Pose = {
      l0: [s * 1.02 * k, 0.05],
      l1: [-s * 1.02 * k, 0.05],
      a0: [-s * 1.05 * k, 0.24],
      a1: [s * 1.05 * k, 0.24],
      y: Math.abs(Math.cos(ph)) * 0.13 * k,
      rx: this.lean,
      ry: -s * 0.12 * k,
      rz: this.roll + s * 0.035 * k,
      hx: -this.lean * 0.6,
      hy: s * 0.06 * k,
    };
    if (v < 0.4) {
      // breathing, and looking about
      const b = S(time * 2.4 + this.p.index);
      pose.y = 0.012 * b;
      pose.a0 = [0.04 * b, 0.15 + 0.02 * b];
      pose.a1 = [0.04 * b, 0.15 + 0.02 * b];
      pose.hy = S(time * 0.9 + this.p.index * 2) * 0.35;
    }
    if (this.sneak > 0.02 && this.hold === 'none') {
      // like a burglar in a cartoon: knees high, back bent, a finger on the lips, one eye on the sleeper
      const n = this.sneak;
      const up0 = Math.max(0, s);
      const up1 = Math.max(0, -s);
      pose.l0 = [lerp(pose.l0![0], -1.25 * up0 + 0.18 * up1, n), 0.08];
      pose.l1 = [lerp(pose.l1![0], -1.25 * up1 + 0.18 * up0, n), 0.08];
      pose.a1 = [lerp(pose.a1![0], -2.05, n), lerp(pose.a1![1], -0.42, n)];
      pose.rx = lerp(pose.rx ?? 0, 0.3, n);
      pose.y = lerp(pose.y ?? 0, 0.05 + 0.1 * Math.abs(s), n);
      pose.hx = lerp(pose.hx ?? 0, -0.2, n);
      pose.hy = lerp(pose.hy ?? 0, clamp(turnTo(this.face, this.wary), -0.9, 0.9), n);
    }
    if (this.dizzy > 0) {
      pose.rz = (pose.rz ?? 0) + S(time * 9) * 0.22 * this.dizzy;
      pose.hz = S(time * 7) * 0.3 * this.dizzy;
    }
    if (this.skidT > 0) {
      pose.l0 = [-0.75, 0.12];
      pose.l1 = [-0.35, 0.2];
      pose.a0 = [-0.6, 0.9];
      pose.a1 = [-0.6, 0.9];
    }
    if (this.hop > 0) {
      const side = this.hopDir.x * Math.cos(this.face) - this.hopDir.z * S(this.face);
      pose.rz = -side * 0.5;
      pose.l0 = [0, 0.5];
      pose.l1 = [0, 0.5];
    }
    if (this.air) {
      const up = clamp(this.vel.y / 8, -1, 1);
      pose.l0 = [-0.75 + up * 0.25, 0.12];
      pose.l1 = [0.45 - up * 0.2, 0.12];
      pose.a0 = [-2.3 + up * 0.6, 0.5 - up * 0.2];
      pose.a1 = [-2.3 + up * 0.6, 0.5 - up * 0.2];
      pose.rx = 0.12;
      pose.y = 0;
    }
    if (this.toolK > 0.4 && !this.air) pose.a0 = [-0.72 + s * 0.05 * k, 0.32];
    if (this.toolK > 0.4 && this.air) pose.a0 = [-1.1, 0.5];
    if (this.hold === 'solo') {
      // stagger: the chest wants one way, the legs another
      this.sway = S(ph * 0.5) * 0.13 + S(time * 2.1) * 0.06;
      pose.a0 = [-2.86, 0.12];
      pose.a1 = [-2.86, 0.12];
      pose.l0 = [s * 0.75 * clamp(k * 1.9, 0, 1), 0.16];
      pose.l1 = [-s * 0.75 * clamp(k * 1.9, 0, 1), 0.16];
      pose.y = -0.05 + Math.abs(Math.cos(ph)) * 0.08;
      pose.rx = 0.04 + S(time * 3.1) * 0.05;
      pose.rz = this.sway;
      pose.hx = 0.18;
      pose.hz = -this.sway * 0.8;
    } else if (this.hold === 'pair') {
      // the hand towards the chest holds its ring, the other one helps running
      const inner = this.end > 0 ? 0 : 1;
      const near: [number, number] = [-0.12, 0.52];
      const far: [number, number] = [(inner ? -s : s) * 1.2 * k - 0.25, 0.42];
      pose.a0 = inner === 0 ? near : far;
      pose.a1 = inner === 1 ? near : far;
      pose.rz = (this.end > 0 ? -1 : 1) * -0.1 + s * 0.03;
      pose.rx = 0.2 * k;
    } else if (this.hold === 'drag') {
      pose.a0 = [-1.35, 0.1];
      pose.a1 = [-1.35, 0.1];
      pose.rx = -0.42 + S(time * 14) * 0.05;
      pose.l0 = [-0.5 + s * 0.3, 0.14];
      pose.l1 = [-0.1 - s * 0.3, 0.14];
      pose.hx = 0.25;
    }
    if (this.threw < 0.34) {
      // both arms follow what they have thrown
      const u = 1 - this.threw / 0.34;
      pose.a0 = [-1.5 - u * 0.9, 0.12];
      pose.a1 = [-1.5 - u * 0.9, 0.12];
      pose.rx = 0.34 * u;
    }
    if (still && v < 0.4) {
      pose.a0 = [0.05, 0.16];
      pose.a1 = [0.05, 0.16];
    }
    fig.pose(pose, damp(this.air || this.hop > 0 || this.skidT > 0 ? 20 : 26, dt));
    fig.body.position.z += (0 - fig.body.position.z) * damp(18, dt);
  }

  /** The detector is in the hand and searches – or on the back when both hands are busy. */
  private showTools(dt: number, time: number): void {
    const k = this.toolK;
    const t = this.tool;
    // in the hand: it swings from side to side and leans towards the treasure, more the warmer it is
    this.sweep += dt * (3.2 + this.heat * 5);
    const lean = clamp(turnTo(this.face, this.lead), -1.15, 1.15) * smoothstep(this.heat, 0.05, 0.6);
    const swing = S(this.sweep) * lerp(0.5, 0.16, this.heat);
    v0.set(-0.66, 0.86, 0.26);
    v1.set(0.12, 1.12, -0.36);
    t.position.lerpVectors(v1, v0, k);
    // (on the back it points down to the left)
    t.rotation.set(lerp(1.5, 0.02 + S(time * 21) * 0.05 * this.heat, k), lerp(0.4, lean * 0.95 + swing, k), lerp(-0.55, 0, k));
    t.scale.setScalar(lerp(0.78, 1.12, k));
    // the lamp trembles on its wire when it's close
    const tremble = smoothstep(this.heat, 0.6, 0.9) * S(time * 23) * 0.12;
    this.antenna.rotation.set(0.25 * Math.cos(lean) * k + tremble, 0, -lean * 0.75 * k + S(time * 5) * 0.1 + tremble);
    if (this.spade.visible) {
      const s = this.stroke;
      const down = s < 0.07 ? 1 : 1 - smoothstep(s, 0.07, 0.2);
      const heave = smoothstep(s, 0.07, 0.15) * (1 - smoothstep(s, 0.2, 0.34));
      this.spade.position.set(0.06 + heave * 0.35, 0.72 - down * 0.32 + heave * 0.35, 0.62 + heave * 0.05);
      this.spade.rotation.set(-0.35 + down * 0.15 - heave * 1.1, heave * 0.9, 0.1);
      this.spade.scale.setScalar(Math.max(0.01, this.spadeK));
    }
  }

  private showStars(time: number): void {
    const on = this.mode === 'knock' && this.t > 0.3;
    this.stars.visible = on;
    if (!on) return;
    // around the head, wherever that is just now
    this.p.fig.head.getWorldPosition(v0);
    this.stars.position.set(v0.x, v0.y + 0.9, v0.z);
    this.stars.children.forEach((s, i) => {
      const a = time * 5.5 + (i / this.stars.children.length) * P * 2;
      s.position.set(Math.cos(a) * 0.95, S(a * 2) * 0.12, S(a) * 0.95);
      s.rotation.y = time * 6 + i;
    });
  }

  /** The colour of the lamp: blue, yellow, red – and it blinks with the beeps. */
  light(color: THREE.Color, k: number): void {
    this.lamp.color.copy(color).lerp(WHITE, 0.55).multiplyScalar(0.55);
    this.lamp.emissive.copy(color).multiplyScalar(k);
  }

  /** Back to an ordinary figure (for the podium). */
  calm(): void {
    const { fig } = this.p;
    this.stunt.stand(this.pos.x, this.pos.y, this.pos.z, this.face);
    this.set('run');
    fig.body.scale.setScalar(1);
    this.bubble.show(0, 0);
    fig.body.position.set(0, 0, 0);
    fig.hat.scale.setScalar(1);
    for (const l of [...fig.legs, ...fig.arms]) l.visible = true;
    this.tool.visible = this.spade.visible = this.tongue.visible = this.snow.visible = this.stars.visible = false;
    this.loot = null;
    this.hold = 'none';
  }

  /** Hand in the detector, the spade and the snowman's nose. (A figure only throws away what it came with.) */
  strip(): void {
    for (const o of [this.tool, this.spade, this.snow, this.tongue]) {
      o.removeFromParent();
      disposeObject(o);
    }
  }
}
