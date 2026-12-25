import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { ball, cone, taper, type V3 } from '../../figures/shapes.ts';
import { Eye } from '../../games/worlds/creature.ts';
import { Build } from '../../games/worlds/kit.ts';
import { body, fin, paint, Shape, Swim, type Slice } from './fishes.ts';
import { SIDE, type Tank } from './tank.ts';
import { THIN } from './things.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE COD. It's New Year's Eve, and all over the country people sit down to eat
//  boiled cod. This one has been asked to entertain them meanwhile. It has put on
//  the hat. It has not put on a smile.
//
//  It swims slowly to and fro, stops to look at the dinner table, hides behind
//  one single plant, falls asleep when nobody plays, and is offended when
//  somebody bumps into it – but if a piece of cake comes by, it's gone.
//  Its thoughts come from src/content/pause.ts.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** From the nose to where the tail begins: the upper half of the head is a roof, the jaw hangs under it. */
const SLICES: Slice[] = [
  [4.02, 0.12, -0.05, 0.14], [3.86, 0.38, -0.13, 0.38], [3.5, 0.66, -0.23, 0.57], [2.98, 0.93, -0.36, 0.74], [2.5, 1.07, -0.52, 0.83], [2.12, 1.15, -0.86, 0.87],
  [1.45, 1.28, -1.14, 0.9], [0.65, 1.2, -1.1, 0.82], [-0.15, 0.98, -0.92, 0.64], [-0.96, 0.7, -0.66, 0.44], [-1.76, 0.45, -0.43, 0.26], [-2.36, 0.33, -0.31, 0.15], [-2.7, 0.3, -0.28, 0.1],
];
const JAW: Slice[] = [[1.36, 0, -0.05, 0.12], [1.24, 0, -0.17, 0.33], [0.98, 0, -0.27, 0.5], [0.6, 0, -0.38, 0.64], [0.2, 0, -0.5, 0.76], [-0.12, 0, -0.56, 0.8]];
/** The corner of the mouth, and how much the mouth turns down. */
const HINGE = new THREE.Vector2(2.5, -0.5);
const SLOPE = 0.27;

const BACK = '#7d7a45';
const PALE = '#f3ecd6';
const FIN = '#8c8450';

/** The marks on its skin: spots on the back, the light line along the side, and the edge of the gill. */
const SKIN = /* glsl */ `
  float line = 0.16 + 0.4 * smoothstep(-0.7, 1.3, b.x) - 0.1 * smoothstep(1.5, 2.6, b.x);
  float over = b.y - line;
  float spot = mNoise3(b * vec3(2.3, 2.7, 2.7) + 4.0) * 0.65 + mNoise3(b * 6.1 + 9.0) * 0.35;
  float on = smoothstep(-0.32, 0.3, over);
  diffuseColor.rgb *= mix(1.0, 0.52, smoothstep(0.5, 0.62, spot) * on);
  diffuseColor.rgb *= 0.9 + 0.2 * mNoise3(b * 15.0);
  float lw = exp(-over * over * 900.0) * smoothstep(-2.7, -2.2, b.x) * (1.0 - smoothstep(1.9, 2.25, b.x));
  diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.93, 0.9, 0.74), lw * 0.75);
  float g = b.x - (1.5 + 0.5 * (1.0 - b.y * b.y * 0.8));
  diffuseColor.rgb *= 1.0 - 0.5 * exp(-g * g * 420.0) * smoothstep(1.05, 0.7, abs(b.y));
  diffuseColor.rgb *= 1.0 + 0.22 * exp(-(g + 0.09) * (g + 0.09) * 160.0) * smoothstep(1.05, 0.7, abs(b.y));
`;

export type CodMood = 'swim' | 'stare' | 'hide' | 'sulk' | 'eat' | 'sleep' | 'wave';
/** Something it could eat. */
export interface Bite {
  x: number;
  y: number;
  z: number;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class Cod {
  readonly root = new THREE.Group();
  /** The nose, the middle and the thickest place, in the tank (for whoever bumps into it). */
  readonly mouth = new THREE.Vector3();
  readonly pos = this.root.position;
  mood: CodMood = 'swim';
  /** How long it has been in this mood. */
  since = 0;
  /** What it thinks: called when a thought may be shown. */
  onThink: (kind: 'stare' | 'hide' | 'sulk' | 'ate', secs: number) => void = () => {};
  onSound: (name: 'gulp' | 'huff' | 'snore' | 'blow') => void = () => {};
  /** It has had enough: whoever is near is blown away. */
  onBlow: () => void = () => {};

  private readonly swim = new Swim(1.7, -4.0, 3.2);
  private readonly tilt = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly jaw = new THREE.Group();
  private readonly eyes: Eye[] = [];
  private readonly brows: THREE.Mesh[] = [];
  private readonly hands: THREE.Mesh[] = [];
  private readonly hat = new THREE.Group();
  private yaw = 0.2;
  private pitch = 0;
  private roll = 0;
  private rollV = 0;
  private speed = 0.6;
  private readonly to = new THREE.Vector3(4, 7.8, -0.6);
  private readonly shove = new THREE.Vector3();
  private open = 0;
  private hatA = 0;
  private hatV = 0;
  private turnNow = 0;
  private angry = 0;
  private wait = 24;
  private breath = 0;
  private innocent = 0;
  private side = 1;
  /** Which half of the tank it keeps to (−1 or 1), when it has been asked to. */
  private half = 0;
  private bite: Bite | null = null;
  /** How far the hands have come in their strokes (quicker the faster it swims). */
  private paddle = 0;
  private huffT = 0;
  /** Where it looks (set from outside: the nearest little fish), or null: at the dinner table. */
  look: THREE.Vector3 | null = null;

  constructor(private readonly tank: Tank) {
    const { mats } = tank;
    const shape = new Shape(SLICES);
    const wet = { roughness: 0.36, clearcoat: 0.8, clearcoatRoughness: 0.18, vertexColors: true };
    const skin = this.swim.dress(mats.dress(new THREE.MeshPhysicalMaterial(wet), { rimK: 0.42, wrap: 0.05 }), SKIN, 'cod');
    skin.name = 'cod';
    const [back, pale, mid] = [new THREE.Color(BACK), new THREE.Color(PALE), new THREE.Color('#b3a468')];
    const tone = (x: number, y: number, _z: number, out: THREE.Color): void => {
      const [, top, low] = shape.near(x);
      const h = y > 0 ? y / Math.max(0.1, top) : -y / Math.min(-0.1, low);
      out.copy(pale).lerp(mid, smoothstep(h, -0.5, 0.1)).lerp(back, smoothstep(h, 0.05, 0.75));
      // (a little pink around the mouth, as if it had just been insulted)
      out.lerp(new THREE.Color('#d98f7c'), 0.35 * smoothstep(x, 3.2, 3.95) * (1 - Math.abs(h)));
    };
    const trunk = new THREE.Mesh(paint(body(shape, 72, 44), tone), skin);
    this.tilt.add(this.swim.shade(trunk));

    // fins: three on the back, two below, and the tail
    const hump = (a: number, b: number) => (u: number) => a * Math.sin(Math.min(1, u * b + 0.16) * PI * 0.86) ** 0.75 + 0.06;
    const top = (x: number) => shape.near(x)[1] - 0.06;
    const low = (x: number) => shape.near(x)[2] + 0.06;
    const f = { color: FIN, edge: '#c9bb7c', jag: 0.12 };
    const up: [[number, number], [number, number]] = [[-0.32, 1], [-1.1, 0.75]];
    const down: [[number, number], [number, number]] = [[-0.4, -1], [-1.1, -0.7]];
    const fins = mergeGeometries([
      fin({ ...f, from: [1.75, top(1.75)], to: [0.62, top(0.62)], tall: hump(1.02, 0.8), lean: up, rays: 12 }),
      fin({ ...f, from: [0.42, top(0.42)], to: [-0.86, top(-0.86)], tall: hump(0.8, 0.8), lean: up, rays: 13 }),
      fin({ ...f, from: [-1.02, top(-1.02)], to: [-2.1, top(-2.1)], tall: hump(0.56, 0.82), lean: up, rays: 11 }),
      fin({ ...f, from: [0.0, low(0)], to: [-1.05, low(-1.05)], tall: hump(0.66, 0.8), lean: down, rays: 11 }),
      fin({ ...f, from: [-1.18, low(-1.18)], to: [-2.12, low(-2.12)], tall: hump(0.5, 0.82), lean: down, rays: 10 }),
      fin({ ...f, from: [-2.52, 0.32], to: [-2.52, -0.3], tall: (u) => 1.42 + 0.3 * Math.abs(u * 2 - 1) ** 1.6, lean: [[-0.78, 0.72], [-0.78, -0.72]], rays: 15, jag: 0.06, loose: 0.8 }),
    ]);
    const web = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, emissive: '#4a4426', emissiveIntensity: 0.55 });
    this.tilt.add(this.swim.shade(new THREE.Mesh(fins, this.swim.dress(mats.dress(web, { rimK: 0.3 }), '', 'fins'))));

    // what sits on the head goes with it
    this.tilt.add(this.head);
    const matte = mats.get('gloss', 1, { wrap: 0.08 });
    const lipC = '#c98a72';
    const b = new Build();
    /** Along the skin from the corner of the mouth, round the front, and back on the other side. */
    const lip = (s: Shape, x0: number, x1: number, a: number, out: number): V3[] => {
      const half = Array.from({ length: 7 }, (_, i) => s.skin(lerp(x0, x1, (i / 6) ** 0.7), a, out).toArray() as V3);
      return [...half, ...half.map(([x, y, z]): V3 => [x, y, -z]).reverse()];
    };
    const fat = [0.04, 0.085, 0.115, 0.135, 0.145, 0.135, 0.115, 0.085, 0.04];
    b.add(matte, taper(lip(shape, 2.55, 3.97, -0.34, 0.97), fat, 10, 60), lipC);
    for (const s of [-1, 1]) {
      b.add(matte, ball(0.05, 12, 10), '#2c2a1c', [3.66, 0.34, s * 0.26], [0, 0, 0], [1, 0.8, 0.7]);
      // the warts of experience
      b.add(matte, ball(0.045, 10, 8), '#8f8a58', [3.1, 0.62, s * 0.6]);
      b.add(matte, ball(0.035, 10, 8), '#8f8a58', [2.94, 0.36, s * 0.75]);
    }
    for (const m of b.into(this.head)) m.castShadow = m.receiveShadow = true;

    for (const s of [1, -1]) {
      const eye = new Eye({ radius: 0.41, iris: '#c9962e', rim: '#4a2f10', lid: '#8a8450', size: 0.72, white: '#fbf4dc' });
      eye.root.position.set(2.82, 0.58, s * 0.63);
      eye.root.rotation.set(-0.12, s > 0 ? 0.42 : PI - 0.42, 0, 'YXZ');
      eye.root.traverse((o) => void (o.castShadow = o.receiveShadow = true));
      eye.open = 0.56;
      eye.pupil = 0.35;
      this.eyes.push(eye);
      this.head.add(eye.root);
      // a brow, for being offended with
      const brow = new Build();
      brow.add(matte, taper([[-0.44, -0.02, 0.02], [-0.16, 0.13, 0.1], [0.18, 0.12, 0.12], [0.5, -0.05, 0.04]], [0.05, 0.12, 0.13, 0.06], 10, 22), '#6f6b3a');
      const m = brow.into(this.head)[0];
      m.position.set(2.86, 0.97, s * 0.74);
      m.castShadow = true;
      this.brows.push(m);
    }

    // the jaw, with a lip of its own and the thread all cod have on their chin
    this.jaw.position.set(HINGE.x, HINGE.y, 0);
    const chin = new Shape(JAW);
    const j = new Build();
    const [inside, belly] = [new THREE.Color('#7d1f33'), new THREE.Color('#eadfbe')];
    j.add(matte, body(chin, 26, 32), (x, y, _z, out) => out.copy(y > -0.012 ? inside : belly).lerp(new THREE.Color('#c9b98a'), y > -0.012 ? 0 : 0.5 * smoothstep(y, -0.3, 0)).multiplyScalar(1 + 0.02 * x));
    j.add(matte, taper(lip(chin, -0.02, 1.33, -0.1, 1), fat.map((r) => r * 0.95), 10, 60), '#b97a64');
    j.add(matte, taper([[1.02, -0.2, 0], [1.1, -0.42, 0], [1.02, -0.66, 0], [1.12, -0.86, 0]], [0.055, 0.045, 0.03, 0.016], 8, 18), '#d8c890');
    for (const m of j.into(this.jaw)) m.castShadow = m.receiveShadow = true;
    this.head.add(this.jaw);

    // two hands to swim with. And to wave.
    const palm = mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.5, emissive: '#4a4426', emissiveIntensity: 0.55 }), { rimK: 0.3 });
    for (const s of [1, -1]) {
      const g = fin({ from: [0, 0.2], to: [0, -0.2], tall: (u) => 1.0 + 0.32 * Math.sin(u * PI), lean: [[-1, 0.42], [-1, -0.5]], color: '#a2985e', edge: '#d9cc92', rays: 9, jag: 0.1 });
      g.deleteAttribute('loose');
      const hand = new THREE.Mesh(g, palm);
      hand.position.set(1.3, -0.28, s * 0.84);
      hand.castShadow = hand.receiveShadow = true;
      this.hands.push(hand);
      this.tilt.add(hand);
    }

    // somebody has said that it was a party
    const h = new Build();
    const paper = mats.get('gloss', 1, { wrap: 0.1 });
    const [pink, gold] = [new THREE.Color('#ff3f7f'), new THREE.Color('#ffd54a')];
    h.add(paper, cone(0.5, 1.3, 40).translate(0, 0.62, 0), (x, y, z, out) => out.copy(((Math.atan2(z, x) / (PI * 2) + y * 0.62 + 4) * 5) % 1 < 0.5 ? pink : gold));
    h.add(mats.get('matte'), ball(0.19, 18, 14), '#ffffff', [0, 1.33, 0]);
    for (const m of h.into(this.hat)) m.castShadow = m.receiveShadow = true;
    this.hat.position.set(2.18, 1.06, 0);
    this.head.add(this.hat);
    // (and that's the elastic)
    const loop: V3[] = [];
    for (let i = 0; i <= 22; i++) loop.push(shape.skin(2.2, PI * 0.42 - (i / 22) * PI * 1.84, 1.025).toArray() as V3);
    const e = new Build();
    e.add(mats.get('matte'), taper(loop, [0.022, 0.022], 6, 70), '#fff6e6');
    e.into(this.head);

    this.root.add(this.tilt);
    this.pos.set(-3, 7.9, -1);
    tank.root.add(this.root);
  }

  // ───────────────────────────── what happens to it ─────────────────────────────

  private go(m: CodMood): void {
    this.mood = m;
    this.since = 0;
    this.huffT = 0;
  }

  /** Where on its body is somebody? 0 = nowhere near, 1 = in the middle of it. `out` = the way away from it. */
  touch(x: number, y: number, r: number, out: THREE.Vector3): number {
    // along its axis, from the root of the tail to the head. (How far back it is doesn't
    // matter: seen from the table the two of them are at the same place.)
    const c = Math.cos(this.yaw);
    const [ax, ay] = [Math.sign(c || 1) * Math.max(0.25, Math.abs(c)), Math.sin(this.pitch)];
    const [dx, dy] = [x - this.pos.x, y - this.pos.y];
    const k = clamp((dx * ax + dy * ay) / (ax * ax + ay * ay), -2.6, 3.4);
    const [ox, oy] = [dx - k * ax, dy - k * ay];
    const thick = 1.12 * (1 - 0.55 * smoothstep(-k, 0.2, 2.6)) * (1 - 0.3 * smoothstep(k, 2, 3.4));
    const d = Math.hypot(ox, oy);
    if (d > thick + r) return 0;
    out.set(d < 0.01 ? 0 : ox / d, d < 0.01 ? 1 : oy / d, 0);
    return 1 - Math.max(0, d - thick * 0.6) / (thick * 0.4 + r);
  }

  /** Somebody has swum into it. `hard` = 0–1. */
  push(dx: number, dy: number, hard: number): void {
    this.shove.x += dx * hard * 2.6;
    this.shove.y += dy * hard * 1.6;
    this.rollV += (dy > 0 ? 1 : -1) * hard * 1.6;
    if (hard < 0.5) return;
    this.angry += 1;
    this.bite = null;
    if (this.mood === 'wave') return;
    if (this.angry >= 4 && this.mood !== 'sulk') this.angry = 4;
    this.go('sulk');
    this.onSound('huff');
    this.huffT = 0.25;
    if (Math.random() < 0.5) this.onThink('sulk', 3.2);
  }

  /** Cake! (Only if it isn't busy.) Or, with null: somebody else has got it. */
  smell(b: Bite | null): void {
    if (!b) {
      this.bite = null;
      return;
    }
    if (this.mood !== 'swim' && this.mood !== 'stare') return;
    if (this.half * b.x < 0) return;
    this.bite = b;
    this.go('eat');
  }
  get wants(): Bite | null {
    return this.bite;
  }

  /** Somebody needs one half of the tank for a while (−1 or 1): it keeps to the other. (0 = it may be where it likes.) */
  give(half: number): void {
    if (this.half === -half) return;
    this.half = -half;
    if (half && this.mood === 'swim') this.somewhere();
  }

  /** The end of the break: it turns to the table and waves. */
  bye(): void {
    this.bite = null;
    this.go('wave');
  }
  /** Nobody has played for a long time. */
  nap(): void {
    if (this.mood === 'swim') this.go('sleep');
  }
  wake(): void {
    if (this.mood === 'sleep') this.go('swim');
  }

  // ───────────────────────────── every frame ─────────────────────────────

  update(dt: number): void {
    this.since += dt;
    this.angry = Math.max(0, this.angry - dt * 0.09);
    const { pos, to } = this;
    let want = 0.62;
    let face: number | null = null;
    let mouth = 0;
    let [lids, brow] = [0.55, 0];
    const t = this.since;
    switch (this.mood) {
      case 'swim': {
        if (pos.distanceTo(to) < 1.3 || Math.abs(pos.x - to.x) < 0.8 || this.half * to.x < 0) this.somewhere();
        this.wait -= dt;
        if (this.wait <= 0) {
          this.wait = 34 + Math.random() * 46;
          this.side = pos.x > 0 ? -1 : 1;
          this.go(Math.random() < 0.3 ? 'hide' : 'stare');
        }
        break;
      }
      case 'stare': {
        // a look at the table, for quite a while
        to.set(this.half ? this.half * 5 : clamp(pos.x, -3.4, 3.4), 7.7, -0.6);
        want = Math.abs(pos.x - to.x) > 0.3 ? 0.55 : 0.1;
        if (Math.abs(pos.x - to.x) < 0.8) face = this.side > 0 ? -0.86 : -PI + 0.86;
        lids = 0.44;
        brow = 0.12;
        if (t > 3.4 && t - dt <= 3.4) this.onThink('stare', 6);
        if (t > 13) this.go('swim');
        break;
      }
      case 'hide': {
        // behind the only plant in the middle of nowhere. Nobody will ever find it there.
        to.set(THIN.x - 0.4, 6.2, THIN.z - 1.9);
        const near = Math.hypot(pos.x - to.x, pos.y - to.y) < 1.3;
        want = near ? 0.05 : 0.8;
        if (near) {
          face = -PI + 0.24;
          if (this.huffT === 0) this.huffT = this.since;
          if (t - this.huffT > 2.2 && t - dt - this.huffT <= 2.2) this.onThink('hide', 5.5);
          lids = 0.8;
          if (t - this.huffT > 13) this.go('swim');
        } else if (t > 40) this.go('swim');
        break;
      }
      case 'sulk': {
        lids = 0.3;
        brow = 0.34;
        want = 0.95;
        if (t < dt * 1.5) to.set(pos.x > 0 ? -7 : 7, 8.1, -3.4);
        if (this.huffT > 0) {
          this.huffT -= dt;
          mouth = 0.4;
          if (this.huffT <= 0) this.sigh();
        }
        if (t > 5.5) this.go('swim');
        break;
      }
      case 'eat': {
        const b = this.bite;
        // (what has come down among the letters may lie there)
        if (!b || t > 15 || b.y < 5.6) {
          this.bite = null;
          this.go('swim');
          break;
        }
        to.set(b.x, b.y, b.z);
        // its mouth is a long way ahead of the rest of it: so first it turns, and then it goes
        const [dx, dz] = [b.x - pos.x, b.z - pos.z];
        const straight = Math.cos(Math.atan2(-dz, dx) - this.yaw);
        want = Math.hypot(dx, dz) < 3.5 ? -0.85 : 0.1 + 2 * Math.max(0, straight) ** 3;
        lids = 0.95;
        const d = this.mouth.distanceTo(v0.set(b.x, b.y, b.z));
        mouth = smoothstep(-d, -2.6, -1);
        // (and the last bit is a lunge)
        const near = d < 2.8 && straight > 0.75 ? 2.4 : 0;
        v0.sub(this.mouth);
        pos.x += v0.x * near * dt;
        pos.z += v0.z * near * dt;
        pos.y += (v0.y * near + clamp(v0.y, -1, 1) * 0.7) * dt;
        break;
      }
      case 'sleep': {
        to.set(pos.x, 6.6 + 0.25 * Math.sin(t * 0.5), pos.z);
        want = 0.04;
        lids = 0;
        brow = -0.1;
        const b = (t * 0.24) % 1;
        mouth = 0.22 * Math.sin(b * PI) ** 2;
        if (b < this.breath) {
          this.onSound('snore');
          this.tank.bubbles.blow(this.mouth.x, this.mouth.y + 0.1, this.mouth.z + 0.2, 0.26, 0, 0.3, 0);
          this.tank.bubbles.blow(this.mouth.x + 0.3, this.mouth.y - 0.1, this.mouth.z + 0.2, 0.13, 0.1, 0.3, 0);
        }
        this.breath = b;
        break;
      }
      case 'wave': {
        const s = this.half || (pos.x > 0 ? 1 : -1);
        to.set(s * 4.5, 7.6, 0);
        want = Math.abs(pos.x - to.x) > 0.5 ? 1.6 : 0.08;
        if (Math.abs(pos.x - to.x) < 2.2) face = s > 0 ? -PI + 0.8 : -0.8;
        lids = 0.8;
        brow = -0.12;
        mouth = 0.16;
        break;
      }
    }
    this.innocent = Math.max(0, this.innocent - dt);
    if (this.innocent > 0) {
      lids = 1;
      brow = -0.16;
      mouth = 0.1 + 0.1 * Math.max(0, Math.sin(this.innocent * 9));
    }

    // it turns like a bus
    v0.copy(to).sub(pos);
    const flat = Math.hypot(v0.x, v0.z);
    const aim = face ?? (flat > 0.4 ? Math.atan2(-v0.z, v0.x) : this.yaw);
    let d = ((aim - this.yaw + PI * 3) % (PI * 2)) - PI;
    // (rather round by the front, where one can see it)
    if (Math.abs(d) > 2.6 && Math.sin(this.yaw + d / 2) > 0) d -= Math.sign(d) * PI * 2;
    const quick = this.mood === 'eat' ? 1.15 : this.mood === 'sulk' ? 0.8 : 0.42;
    const turn = clamp(d * 0.9, -quick, quick);
    this.turnNow += (turn - this.turnNow) * (1 - Math.exp(-dt * 1.6));
    this.yaw = (this.yaw + this.turnNow * dt + PI * 3) % (PI * 2) - PI;
    this.speed += (want - this.speed) * (1 - Math.exp(-dt * (this.mood === 'eat' ? 2.4 : 1.1)));
    const climb = clamp(v0.y / Math.max(1.6, flat), -0.42, 0.42) * (this.mood === 'sleep' ? 0.3 : 1);
    this.pitch += (climb - this.pitch) * (1 - Math.exp(-dt * 1.2));
    this.shove.multiplyScalar(Math.exp(-dt * 1.5));
    const v = this.speed;
    pos.x += (Math.cos(this.yaw) * v * Math.cos(this.pitch) + this.shove.x) * dt;
    pos.z += (-Math.sin(this.yaw) * v * Math.cos(this.pitch)) * dt;
    pos.y += (Math.sin(this.pitch) * v + this.shove.y + clamp(v0.y, -1, 1) * 0.12) * dt;
    pos.x = clamp(pos.x, -SIDE + 1.4, SIDE - 1.4);
    // (never so far down that it swims in front of what one is supposed to read)
    pos.y = clamp(pos.y, 6.1, 8.7);
    pos.z = clamp(pos.z, -5.6, 1.4);
    this.rollV += (-this.roll * 9 - this.rollV * 1.7) * dt;
    this.roll += this.rollV * dt;

    // and the body follows
    const beat = 0.24 + this.speed * 0.42 + Math.abs(this.turnNow) * 0.3;
    this.swim.update(dt, beat, 0.2 + Math.min(0.62, this.speed * 0.42) + Math.abs(this.turnNow) * 0.12, -this.turnNow * 1.15);
    this.root.rotation.y = this.yaw + 0.05 * Math.sin(this.swim.phase + 0.6) * Math.min(1, this.speed);
    this.tilt.rotation.set(this.roll + this.turnNow * 0.16, 0, this.pitch + 0.02 * Math.sin(this.tank.t * 0.7));
    this.tilt.position.y = 0.08 * Math.sin(this.tank.t * 0.83);
    this.swim.follow(v0.set(0, 0, 0), this.head);
    // (the head is ahead of the neck, where the spine is almost straight)
    this.head.position.x = 0;

    // the mouth: always a little open and shut, since it breathes
    const air = 0.055 + 0.045 * Math.sin(this.tank.t * 1.5);
    this.open += (Math.max(mouth, this.mood === 'sleep' ? 0 : air) - this.open) * (1 - Math.exp(-dt * (this.mood === 'eat' ? 14 : 7)));
    this.jaw.rotation.z = SLOPE - this.open * 0.95;
    this.mouth.set(3.95, -0.35, 0).applyMatrix4(this.tilt.matrixWorld);

    // the hands paddle; at the end one of them says goodbye
    this.paddle += dt * (1.2 + this.speed);
    this.hands.forEach((h, i) => {
      const s = i ? -1 : 1;
      const p = this.paddle + i * 1.3;
      let out = 0.62 + 0.26 * Math.sin(p);
      let lift = 0.25 * Math.sin(p + 1.1) - 0.2;
      if (this.mood === 'wave' && this.front === i && t > 0.5) {
        out = 1.15;
        lift = -1.15 + 0.5 * Math.sin(t * 6.4);
      }
      h.rotation.set(0, s * out, lift, 'YXZ');
    });

    this.gaze(dt, lids, brow);
    // the hat has a will of its own
    const sway = -this.turnNow * 0.5 - this.speed * 0.05;
    this.hatV += ((sway - this.hatA) * 40 - this.hatV * 4) * dt;
    this.hatA += this.hatV * dt;
    this.hat.rotation.set(this.hatA, 0, 0.2 + 0.05 * Math.sin(this.tank.t * 1.1));
  }

  /** Which eye and which hand are towards the viewer (0 = its left, 1 = its right). */
  get front(): 0 | 1 {
    // (its left side is +z when it swims to the right)
    return Math.cos(this.yaw) >= 0 ? 0 : 1;
  }

  private gaze(dt: number, lids: number, brow: number): void {
    const cam = this.tank.view.cam.position;
    this.eyes.forEach((e, i) => {
      const s = i ? -1 : 1;
      e.open = lids;
      e.pupil = this.mood === 'eat' || this.innocent > 0 ? 0.75 : this.mood === 'sulk' ? 0.2 : 0.38;
      // the one we can see looks at us, or at whoever swims nearest
      const at = this.mood !== 'stare' && this.mood !== 'wave' && this.look ? this.look : cam;
      v1.copy(at);
      e.root.worldToLocal(v1);
      const [ax, ay] = [Math.atan2(v1.x, Math.max(0.2, v1.z)), Math.atan2(v1.y, Math.hypot(v1.x, v1.z))];
      const watch = v1.z > -2 && (this.mood !== 'sleep');
      e.aim.set(watch ? clamp(ax, -0.62, 0.62) : 0.1, watch ? clamp(ay, -0.4, 0.4) : 0);
      if (this.innocent > 0) e.aim.set(0.45 * Math.sin(this.tank.t * 1.7), 0.42);
      e.update(dt);
      const b = this.brows[i];
      const k = 1 - Math.exp(-dt * 8);
      // tilted down towards the nose: offended
      b.rotation.z += (-0.16 - brow - b.rotation.z) * k;
      b.rotation.y = -s * 0.32;
      b.position.y += (0.99 - brow * 0.24 + (lids - 0.55) * 0.12 - b.position.y) * k;
    });
  }

  private somewhere(): void {
    const s = this.half || (Math.cos(this.yaw) > 0 ? -1 : 1);
    this.to.set(s * (4.4 + Math.random() * 3.4), 7.1 + Math.random() * 1.2, -2.7 + Math.random() * 3.0);
  }

  private sigh(): void {
    const { mouth: m, tank } = this;
    const away = Math.cos(this.yaw) > 0 ? 1 : -1;
    for (let i = 0; i < 7; i++) tank.bubbles.blow(m.x + away * 0.1, m.y, m.z + 0.1, 0.07 + Math.random() * 0.16, away * (0.8 + Math.random()), 0.2 + Math.random() * 0.4, Math.random() * 0.4);
    if (this.angry < 4) return;
    // that was once too often
    this.angry = 0;
    this.onSound('blow');
    this.onBlow();
    for (let i = 0; i < 26; i++) tank.bubbles.blow(m.x, m.y + (Math.random() - 0.5) * 0.5, m.z + 0.1, 0.06 + Math.random() * 0.2, away * (3 + Math.random() * 7), (Math.random() - 0.5) * 2.4, Math.random() - 0.3);
  }

  /** It has got it. It wasn't here at all. */
  gulp(): void {
    this.bite = null;
    this.innocent = 3.4;
    this.onSound('gulp');
    this.go('swim');
    if (Math.random() < 0.35) this.onThink('ate', 3.6);
  }

  /** Above its head (for a thought). */
  crown(out: THREE.Vector3): THREE.Vector3 {
    return out.set(2.6, 2.4, 0).applyAxisAngle(UP, this.yaw).add(this.pos);
  }

  dispose(): void {
    this.swim.dispose();
  }
}
