import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { canvasTex } from '../kit.ts';
import type { CatNap } from '../worlds/cat-nap.ts';
import type { Resident } from '../worlds/resident.ts';
import type { Mats } from '../worlds/kit.ts';
import { HEAP_BITS, ROOM, ROOM_HEAPS, roomBoxes, roomPosts, roomRoofs, roomTrain } from '../worlds/stue-land.ts';
import { Coins, Ring } from './hunt-dirt.ts';
import type { Guest, GuestEvents } from './hunt-events.ts';
import type { HuntField } from './hunt-field.ts';
import { BODY_R, type Folk } from './hunt-folk.ts';
import { PaperDigs, scrap, type PaperEvents } from './hunt-paper.ts';
import type { Chest, HuntSim } from './hunt-sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT in the living room: furniture to run under and around, a toy
//  train that doesn't stop for anybody, and Misser, who sleeps in the middle.
//  A ring of Z's on the rug shows how far she can hear. Whoever runs inside it
//  wakes her a little more; whoever walks on tiptoe (half stick) doesn't. When
//  she has had enough she slaps – and a treasure that lies about is a ball.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const damp = (k: number, dt: number): number => 1 - Math.exp(-k * dt);
const flat = (a: THREE.Vector3, b: THREE.Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

/** The big round rug: how thick it is, and how far it reaches. */
const RUG = { y: 0.42, r: ROOM.find((h) => h.kind === 'roomrug')?.scale ?? 27 };

/** Everything solid in the room, as it stands there. */
export function furnish(field: HuntField, root: THREE.Object3D): void {
  field.raise((x, z) => RUG.y * smoothstep(RUG.r - Math.hypot(x, z), 0, 0.5));
  for (const b of roomBoxes(root)) field.crate(b.x, b.z, b.hx, b.hz, b.rot, b.y0 > 0 ? b.y0 : -2, b.y1);
  // (the cat is a little higher than one would think: cameras must stay out of her fur)
  for (const p of roomPosts(root)) field.block({ x: p.x, z: p.z, r: p.r, y0: -2, y1: Math.hypot(p.x, p.z) < 1 ? 8.6 : p.h });
  for (const r of roomRoofs(root)) field.shade(r.x, r.z, r.hx, r.hz, r.rot, r.y);
}

/** What one digs in here, and the scraps that sail about. */
export function wrapping(field: HuntField, mats: Mats, floor: (x: number, z: number) => number, ev: PaperEvents): { digs: PaperDigs; clods: Coins } {
  const paper = new THREE.MeshStandardMaterial({ roughness: 0.5, vertexColors: true, side: THREE.DoubleSide });
  paper.name = 'scraps';
  return { digs: new PaperDigs(field, mats, ROOM_HEAPS, ev), clods: new Coins(mats, floor, 13, { n: 170, geo: scrap(), mat: paper, colors: HEAP_BITS.flat(), drag: 1.7 }) };
}

// ───────────────────────────── how far she can hear ─────────────────────────────

/** Radius of the ring of Z's. */
export const EAR = 14.6;

/** Z z z around the cat. The more she has heard, the more of them have turned into red exclamation marks. */
class Hush {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor() {
    const map = canvasTex(512, 256, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = '#ffffff';
      // the upper half sleeps, the lower half doesn't
      const put = (s: string, x: number, y: number, size: number, turn: number) => {
        c.save();
        c.translate(x, y);
        c.rotate(turn);
        c.font = `800 ${size}px ${FONT_FUN}`;
        c.fillText(s, 0, 0);
        c.restore();
      };
      put('Z', w * 0.2, h * 0.26, 118, -0.12);
      put('z', w * 0.52, h * 0.27, 104, 0.1);
      put('z', w * 0.8, h * 0.28, 82, -0.06);
      for (const x of [0.17, 0.5, 0.83]) put('!', w * x, h * 0.76, 122, 0);
    });
    map.wrapS = THREE.RepeatWrapping;
    const g = new THREE.RingGeometry(EAR - 1.5, EAR + 0.25, 144, 1).rotateX(-Math.PI / 2);
    // u runs around it (0.5 = in front of her nose), v from the inside outwards
    const p = g.attributes.position;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, i % 145 / 144, Math.hypot(p.getX(i), p.getZ(i)) > EAR - 0.6 ? 1 : 0);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: { uMap: { value: map }, uK: { value: 0 }, uTime: { value: 0 }, uShow: { value: 0 } },
        vertexShader: 'varying vec2 vUv; varying vec2 vP; void main() { vUv = uv; vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap; uniform float uK; uniform float uTime; uniform float uShow; varying vec2 vUv; varying vec2 vP;
          void main() {
            float a = atan(vP.x, vP.y + 1e-5) / 6.2832; // 0 in front of her nose, ±0.5 behind her
            float awake = step(abs(a) * 2.0, uK);
            float u = a * 18.0 + uTime * 0.05 * (1.0 - awake);
            float v = vUv.y;
            // (feet of the letters outwards: that's where people come from)
            vec2 q = vec2(fract(u), (1.0 - awake) * 0.5 + (1.0 - (v * 0.8 + 0.12)) * 0.5);
            float ink = textureGrad(uMap, q, dFdx(vec2(u, v * 0.4)), dFdy(vec2(u, v * 0.4))).a;
            float edge = smoothstep(0.9, 0.93, v) * (1.0 - smoothstep(0.985, 1.0, v));
            vec3 calm = mix(vec3(0.62, 0.78, 1.0), vec3(1.0, 0.86, 0.4), smoothstep(0.1, 0.55, uK));
            vec3 hot = mix(vec3(1.0, 0.62, 0.12), vec3(1.0, 0.12, 0.06), smoothstep(0.35, 0.85, uK));
            float beat = 0.8 + 0.2 * sin(uTime * (6.0 + 14.0 * uK));
            vec3 c = mix(calm * 0.85, hot * 1.9 * beat, awake);
            float o = max(ink, edge * 0.85) * mix(0.55, 1.0, awake);
            gl_FragColor = vec4(c, o * uShow);
            if (gl_FragColor.a < 0.01) discard;
          }`,
      }),
    );
    // (the engine frees the pictures that hang on a material, but doesn't see those in its uniforms)
    Object.assign(this.mesh.material, { ink: map });
    this.mesh.position.y = RUG.y + 0.05;
    this.mesh.renderOrder = 1;
    this.mesh.userData.noShadow = true;
    this.mesh.name = 'hush';
  }

  update(dt: number, k: number, show: number): void {
    const u = this.mesh.material.uniforms;
    u.uTime.value += dt;
    u.uK.value += (k - u.uK.value) * damp(9, dt);
    u.uShow.value += (show - u.uShow.value) * damp(3, dt);
    this.mesh.visible = u.uShow.value > 0.01;
  }
}

// ───────────────────────────── Misser ─────────────────────────────

/** What we need to get at inside her to let the paw follow somebody. */
interface CatInside extends Resident, Pick<CatNap, 'far' | 'blow'> {
  legs: { paw: { root: THREE.Object3D }; tube: { root: THREE.Object3D }; at: THREE.Vector3; from: THREE.Vector3; out: number }[];
}
/** The paw lands this long after it has begun to rise (see cat-nap.ts); until AIM it follows whom she's after. */
const C_HIT = 1.21;
const C_AIM = 0.6;
/** Faster than this is running, and it can be heard. Somebody under a chest is heard sooner. */
const TIPTOE = 6.4;
const HEAVY = 3.6;

export interface CatEvents extends GuestEvents {
  /** She has opened one eye. */
  stirred(at: THREE.Vector3): void;
}

export class Nap implements Guest {
  readonly ring: Ring;
  readonly at = new THREE.Vector3();
  readonly reach: number;
  readonly marks: THREE.Object3D[];
  k = 0;
  /** What she has heard so far (0–1), and how long it has been quiet. */
  noise = 0;
  private still = 9;
  private rest = 0;
  private hitting = false;
  private target: Folk | null = null;
  private told = 0;
  private readonly hush: Hush;
  private readonly cat: CatInside;
  private readonly mid: THREE.Vector3;

  constructor(
    r: Resident,
    private readonly field: HuntField,
    private readonly sim: HuntSim,
    private readonly ev: CatEvents,
    /** How loud this one's feet are (little ones, and people without a half stick, have it easier). */
    private readonly feet: (f: Folk) => number,
  ) {
    this.cat = r as unknown as CatInside;
    this.reach = r.reach;
    this.mid = new THREE.Vector3(r.root.position.x, 0, r.root.position.z);
    this.ring = new Ring(field, '#ff3a2a');
    this.hush = new Hush();
    this.hush.mesh.position.x = this.mid.x;
    this.hush.mesh.position.z = this.mid.z;
    this.hush.mesh.rotation.y = r.root.rotation.y;
    this.marks = [this.hush.mesh];
  }

  get busy(): boolean {
    return this.hitting;
  }
  /** She doesn't come when she's called. She's a cat. */
  visit(): boolean {
    return true;
  }

  /** A bang: this much of her sleep is gone. */
  startle(k: number): void {
    this.noise = Math.min(1, this.noise + k);
    this.still = 0;
  }

  /** Should one walk on tiptoe here (0–1)? */
  hushed(p: THREE.Vector3): number {
    return flat(p, this.mid) < EAR + 1.5 ? smoothstep(this.noise, 0.15, 0.5) : 0;
  }

  /** How much noise somebody makes: 0 on tiptoe, 1 running right past her nose. */
  private loud(f: Folk, d: number): number {
    if (f.mode === 'dive') return 1.2;
    if (f.mode !== 'run' || f.air) return 0;
    const quiet = f.hold === 'solo' ? HEAVY : TIPTOE;
    const v = smoothstep(f.speed, quiet, quiet + 2.4) + (f.digging > 0 ? 0.45 : 0);
    return Math.min(1, v) * (0.6 + 0.4 * smoothstep(EAR - d, 0, 4)) * this.feet(f);
  }

  update(dt: number, playing: boolean): void {
    this.ring.update(dt);
    this.told = Math.max(0, this.told - dt);
    this.rest = Math.max(0, this.rest - dt);
    let sum = 0;
    let most = 0.15;
    let who: Folk | null = null;
    for (const f of this.sim.folks) {
      const d = flat(f.pos, this.mid);
      const inside = playing && d < EAR;
      const n = inside ? this.loud(f, d) : 0;
      sum += n;
      if (n > most) {
        most = n;
        who = f;
      }
      // whoever is quiet in there walks like a burglar in a cartoon
      const sneaks = inside && n < 0.1 && f.mode === 'run' && f.speed > 0.5 && f.speed < TIPTOE + 1 && f.hold !== 'pair' && f.digging <= 0;
      f.sneak += ((sneaks ? 1 : 0) - f.sneak) * damp(9, dt);
      if (inside) f.wary = Math.atan2(this.mid.x - f.pos.x, this.mid.z - f.pos.z);
    }
    const was = this.noise;
    this.still = sum > 0.06 ? 0 : this.still + dt;
    this.noise = clamp(this.noise + sum * 0.42 * dt - (this.still > 0.6 ? 0.17 * dt : 0), 0, 1);
    if (!playing) this.noise = Math.max(0, was - dt * 0.4);
    else if (was < 0.5 && this.noise >= 0.5 && !this.hitting) this.ev.stirred(this.mid);
    if (who) this.cat.watch(who.pos);
    // one eye at a half, and up goes the head when it's enough
    this.cat.awake = this.hitting || this.noise >= 1 ? 1 : this.noise * 0.6;
    this.hush.update(dt, this.hitting ? 1 : this.noise, playing ? 1 : 0);
    if (!this.hitting) {
      this.k = this.ring.k = 0;
      if (playing && this.noise >= 1 && this.rest <= 0 && who) this.slap(who);
      return;
    }
    const s = this.cat.blow;
    if (!s || s.hit) {
      this.k = this.ring.k = 0;
      return;
    }
    if (s.t < C_AIM && this.target) {
      // she aims at where they're going to be – until the paw is up
      const f = this.target;
      const T = (C_HIT - s.t) * 0.7;
      v0.set(f.pos.x + f.vel.x * T, 0, f.pos.z + f.vel.z * T);
      this.within(v0);
      const k = damp(8, dt);
      this.at.x += (v0.x - this.at.x) * k;
      this.at.z += (v0.z - this.at.z) * k;
      this.within(this.at);
      this.cat.root.updateWorldMatrix(true, false);
      const p = this.cat.root.worldToLocal(v1.copy(this.at));
      s.a = Math.atan2(p.x, p.z);
      s.r = clamp(Math.hypot(p.x, p.z), 4, this.cat.far);
    }
    this.k = 0.05 + 0.95 * Math.pow(clamp(s.t / C_HIT, 0, 1), 1.3);
    this.ring.place(this.at.x, this.at.z, this.reach);
    this.ring.k = playing ? this.k : 0;
  }

  /** Nobody looks at the inside of her foreleg: a camera that's in the way of it doesn't see it. */
  before(cam: THREE.PerspectiveCamera): void {
    v0.copy(cam.position);
    this.cat.root.worldToLocal(v0);
    for (const g of this.cat.legs) {
      if (g.out <= 0.02) continue;
      v1.subVectors(g.at, g.from);
      const t = clamp(v1.dot(v0.clone().sub(g.from)) / Math.max(1e-3, v1.lengthSq()), 0, 1.15);
      const clear = v1.multiplyScalar(t).add(g.from).distanceTo(v0) > 4.6;
      g.paw.root.visible = g.tube.root.visible = clear;
    }
  }

  /** A point her paw can reach, and not in her own fur. */
  private within(p: THREE.Vector3): void {
    this.field.keepIn(p, 1.5);
    const [x, z] = [p.x - this.mid.x, p.z - this.mid.z];
    const d = Math.max(0.01, Math.hypot(x, z));
    const r = clamp(d, 11, this.cat.far);
    p.set(this.mid.x + (x / d) * r, 0, this.mid.z + (z / d) * r);
    p.y = this.field.floor(p.x, p.z);
  }

  private slap(f: Folk): void {
    this.hitting = true;
    this.target = f;
    this.at.copy(f.pos);
    this.within(this.at);
    if (this.told <= 0) this.ev.coming(this);
    this.told = 14;
    void this.cat.strike(this.at, () => this.land()).then(() => {
      this.hitting = false;
      this.rest = 0.5;
    });
  }

  private land(): void {
    this.k = this.ring.k = 0;
    // that did her good: half asleep again
    this.noise = 0.42;
    const hit: Folk[] = [];
    let got: Chest | null = null;
    const out = v0.subVectors(this.at, this.mid).setY(0).normalize().clone();
    for (const f of this.sim.folks) {
      if (flat(f.pos, this.at) > this.reach + 0.35 || f.pos.y > 4 || (f.mode !== 'run' && f.mode !== 'dive') || f.safe > 0.4) continue;
      if (f.loot) {
        got = f.loot;
        this.sim.spill(f.loot, out.x, out.z, 1.5);
      }
      f.knock(out.x, out.z, 1.2);
      hit.push(f);
    }
    // whatever lies about is a ball
    for (const l of this.sim.loots) {
      if ((l.state !== 'rest' && l.state !== 'air') || l === got || l.kind === 'gold' || flat(l.pos, this.at) > this.reach + 0.6) continue;
      l.toss(v1.set(out.x * 15, 9, out.z * 15), 1.4);
      l.hot = 0.4;
      l.from = l.to = null;
      got = l;
    }
    this.ev.struck(this, this.at, hit, got);
  }
}

// ───────────────────────────── the train ─────────────────────────────

/** The toy train goes round and round. From the side it's a wall that moves; from the front it's a surprise. */
export class Rails {
  private readonly cars: ReturnType<typeof roomTrain>;
  private toot = 0;

  constructor(
    root: THREE.Object3D,
    private readonly field: HuntField,
    private readonly sim: HuntSim,
    private readonly ev: { toot(at: THREE.Vector3): void; ran(f: Folk): void; kicked(l: Chest): void },
  ) {
    this.cars = roomTrain(root);
    for (const c of this.cars) {
      const b = { x: c.x, z: c.z, r: Math.hypot(c.hx, c.hz), y0: -2, y1: c.h, box: { hx: c.hx, hz: c.hz, c: 1, s: 0 } };
      this.field.movers.push(b);
    }
  }

  update(dt: number, playing: boolean): void {
    this.toot = Math.max(0, this.toot - dt);
    this.cars.forEach((c, i) => {
      const b = this.field.movers[i];
      b.x = c.x;
      b.z = c.z;
      b.box!.c = Math.cos(c.rot);
      b.box!.s = Math.sin(c.rot);
    });
    const e = this.cars[0];
    if (!playing || !e) return;
    const [dx, dz] = [Math.sin(e.rot), Math.cos(e.rot)];
    // in front of the engine: along the rails and across them
    const seen = (p: THREE.Vector3) => ({ on: (p.x - e.x) * dx + (p.z - e.z) * dz - e.hz, off: (p.x - e.x) * dz - (p.z - e.z) * dx });
    for (const f of this.sim.folks) {
      const { on, off } = seen(f.pos);
      if (on < -1.2 || Math.abs(off) > e.hx + BODY_R || f.pos.y > e.h) continue;
      if (on < 13 && on > 2 && this.toot <= 0) {
        this.toot = 5;
        this.ev.toot(v0.set(e.x, 4, e.z));
      }
      if (on > BODY_R + 0.25 || (f.mode !== 'run' && f.mode !== 'dive' && f.mode !== 'snow') || f.safe > 0.3) continue;
      const side = off >= 0 ? 1 : -1;
      const [x, z] = [dx * 0.55 + dz * side * 0.85, dz * 0.55 - dx * side * 0.85];
      if (f.loot) this.sim.spill(f.loot, x, z, 0.8);
      f.knock(x, z, 1);
      this.ev.ran(f);
    }
    for (const l of this.sim.loots) {
      if (l.state !== 'rest') continue;
      const hit = this.cars.some((c) => {
        const [x, z] = [l.pos.x - c.x, l.pos.z - c.z];
        const [n, m] = [Math.cos(c.rot), Math.sin(c.rot)];
        return Math.abs(x * n - z * m) < c.hx + 1 && Math.abs(x * m + z * n) < c.hz + 1;
      });
      if (!hit) continue;
      // back into the field with it
      const k = Math.sqrt(this.field.plan.heavy / 26);
      v1.set(-l.pos.x, 0, -l.pos.z).normalize();
      l.toss(v0.set((v1.x * 0.8 + dx * 0.4) * 8 * k, 9 * k, (v1.z * 0.8 + dz * 0.4) * 8 * k), 1);
      l.hot = 0.35;
      l.from = l.to = null;
      this.ev.kicked(l);
    }
  }
}

/** For the computer's players and the way they choose: how much longer a step feels here. */
export const toll = (x: number, z: number): number => lerp(1.7, 1, smoothstep(Math.hypot(x, z), EAR - 3, EAR + 0.5));
