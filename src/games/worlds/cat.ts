import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { Fur, type FurOpts } from '../../engine/gfx/fur.ts';
import { ease } from '../../engine/util.ts';
import { Eye, FurTube } from './creature.ts';
import type { Resident } from './resident.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  MISSER – the cat in the living room. To the family, who are as big as toys
//  here, she's a giant. She lies behind the court with her eyes half shut,
//  follows what moves with her head and pupils, and now and then she just has
//  to … SLAP it.
//
//  Her own space: origin on the floor between the front legs, she looks
//  towards +z. The head is about 7 units wide.
// ─────────────────────────────────────────────────────────────────────────────

export const ORANGE = '#e98a34';
export const DARK = '#b4561a';
export const LIGHT = '#f7b96a';
export const WHITE = '#fff6ea';
const PINK = '#f2a0a0';

export const FUR: FurOpts = { length: 0.85, density: 9, droop: new THREE.Vector3(0, -0.45, -0.1), rim: '#ffd9a8', rimK: 0.4, clumps: 0.55 };

const stripe = (c: THREE.Color, k: number, col: THREE.Color) => c.lerp(col, k);
const dark = new THREE.Color(DARK);
const smooth = THREE.MathUtils.smoothstep;

/** Her head, looking towards +z (`cell` = how fine: she's asleep in another world, and coarser there). */
export function catHead(cell: number): THREE.BufferGeometry {
  const h = new Clay([-5, -4, -4.2], [5, 6.2, 4.8], cell);
  h.egg([0, 0.6, -0.2], [3.35, 2.85, 2.9], ORANGE, 0);
  for (const s of [-1, 1]) {
    h.egg([s * 1.75, -0.75, 0.7], [1.75, 1.5, 1.6], LIGHT, 0.8);
    // ears: a flat egg on the edge, hollow in front
    h.egg([s * 2.15, 3.25, -0.45], [1.32, 2.0, 0.62], ORANGE, 0.55, [-0.12, s * 0.2, -s * 0.34], 0.55);
    h.scoop([s * 2.12, 3.15, 0.25], [0.78, 1.32, 0.55], PINK, 0.2);
    h.egg([s * 0.72, -1.15, 2.35], [0.98, 0.78, 0.8], WHITE, 0.42, [0, 0, 0], 0.4);
    // hollows for the eyes
    h.scoop([s * 1.42, 0.62, 2.55], [0.98, 0.95, 0.72], null, 0.25);
  }
  h.egg([0, -1.75, 1.75], [1.0, 0.68, 0.95], WHITE, 0.5, [0, 0, 0], 0.5);
  h.egg([0, -0.25, 2.45], [0.85, 1.0, 0.7], LIGHT, 0.6, [0, 0, 0], 0.25);
  h.egg([0, -0.52, 3.12], [0.42, 0.28, 0.26], PINK, 0.12, [0, 0, 0], 0);
  h.tint((c, x, y, z) => {
    // the M every tabby has on its forehead, stripes on the cheeks and at the back
    const up = smooth(y, 1.3, 2.4) * smooth(z, -3, 1.5);
    stripe(c, up * smooth(Math.sin(x * 4.3 + (y > 2 ? 0 : 1)), 0.35, 0.8) * 0.75, dark);
    stripe(c, smooth(Math.abs(x), 2.1, 2.7) * smooth(Math.sin(y * 4.2 - z * 0.8), 0.45, 0.85) * (y < 1.4 ? 0.6 : 0), dark);
    stripe(c, smooth(-z, 0.3, 1.6) * smooth(Math.sin(y * 3.4), 0.3, 0.8) * 0.6, dark);
  });
  for (const s of [-1, 1]) {
    h.dab([s * 1.42, 0.62, 2.5], [1.12, 1.08, 0.9], '#5a2c12', 0.12, 0.05);
    h.dab([s * 0.72, -1.15, 2.6], [1.0, 0.8, 1.0], WHITE, 0.3, 0.3);
  }
  h.dab([0, -0.5, 3.2], [0.45, 0.32, 0.4], PINK, 0.15, 0);
  // the mouth
  h.scoop([0, -1.05, 3.05], [0.07, 0.42, 0.4], '#6b2c20', 0.06);
  return h.skin();
}

/** A front paw, toes towards +z. */
export function catPaw(cell: number): THREE.BufferGeometry {
  const p = new Clay([-2.6, -1.9, -2.6], [2.6, 1.9, 3.2], cell);
  p.egg([0, 0.1, 0], [1.75, 1.25, 2.0], WHITE, 0);
  p.ball(0, 0.35, -1.5, 1.35, WHITE, 0.6);
  for (const [x, z] of [[-1.15, 1.35], [-0.42, 1.85], [0.42, 1.85], [1.15, 1.35]]) p.ball(x, -0.08, z, 0.68, WHITE, 0.22, 0.7);
  // the soft pink pads underneath
  p.dab([0, -1.2, 0.1], [0.95, 0.5, 0.8], PINK, 0.12, 0);
  for (const [x, z] of [[-1.15, 1.4], [-0.42, 1.95], [0.42, 1.95], [1.15, 1.4]]) p.dab([x, -0.72, z], [0.36, 0.35, 0.4], PINK, 0.15, 0);
  return p.skin();
}

let made: { head: THREE.BufferGeometry; body: THREE.BufferGeometry; paw: THREE.BufferGeometry } | null = null;

/** The clay is only shaped once per evening. */
function shapes(): NonNullable<typeof made> {
  if (made) return made;
  const b = new Clay([-9, -0.4, -24], [9, 11, 6], 0.3);
  b.egg([0, 4.3, -4.5], [4.5, 4.5, 5.2], ORANGE, 0);
  b.egg([0, 4.5, -11.5], [5.6, 5.0, 7.8], ORANGE, 2.2);
  for (const s of [-1, 1]) {
    b.egg([s * 4.4, 3.5, -16.5], [3.2, 3.6, 4.6], ORANGE, 1.6);
    b.egg([s * 5.7, 1.0, -13.4], [1.35, 1.05, 3.0], WHITE, 0.8, [0, 0, 0], 0.6);
    b.egg([s * 2.6, 3.0, -2.4], [2.2, 2.6, 2.8], ORANGE, 1.4);
  }
  b.egg([0, 4.2, -1.4], [2.7, 3.4, 2.4], WHITE, 1.4);
  b.egg([0, 6.9, -3.0], [2.7, 2.6, 2.6], ORANGE, 1.6);
  b.dab([0, 3.6, 0.3], [2.6, 3.8, 2.8], WHITE, 0.35);
  b.dab([0, 0, -10], [6, 1.6, 12], LIGHT, 0.5);
  b.tint((c, x, y, z) => {
    const w = Math.sin(z * 1.35 + Math.abs(x) * 0.28 + Math.sin(x * 0.8) * 0.4);
    stripe(c, smooth(w, 0.42, 0.8) * smooth(y, 2.2, 5) * smooth(-z, 2.5, 5) * 0.72, dark);
    stripe(c, smooth(1.0 - Math.abs(x), 0.2, 0.7) * smooth(y, 6, 8) * smooth(-z, 4, 6) * 0.55, dark);
  });
  b.warp((d, _x, y) => Math.max(d, -y));

  made = { head: catHead(0.15), body: b.skin(), paw: catPaw(0.13) };
  return made;
}

/** How far from the middle of her head a leg has to stay: half a head and half a leg, with the fur on both. */
const CLEAR = 5.6;
const away = new THREE.Vector3();

/** One front leg: from the shoulder over the elbow to the paw, which can be put anywhere. */
class Leg {
  readonly tube: FurTube;
  readonly paw: Fur;
  /** Where the paw is, and how it's turned (x = tilted up). */
  readonly at = new THREE.Vector3();
  tilt = 0;
  turn = 0;
  squash = 0;

  constructor(
    parent: THREE.Object3D,
    private shoulder: THREE.Vector3,
    readonly rest: THREE.Vector3,
  ) {
    this.tube = new FurTube(
      5,
      (t) => 1.75 - 0.55 * Math.min(1, t * 1.4) + 0.1 * t,
      (t, a) => (t > 0.72 ? WHITE : Math.sin(t * 26) > 0.35 && Math.sin(a) > -0.4 ? DARK : ORANGE),
      { ...FUR, length: 0.6 },
      (t) => (t > 0.93 ? 0.5 : 1),
      26,
      12,
    );
    this.paw = new Fur(shapes().paw, { ...FUR, length: 0.42, droop: new THREE.Vector3(0, -0.2, -0.2) });
    this.at.copy(rest);
    parent.add(this.tube.root, this.paw.root);
  }

  /** `head` = where her head is: the leg goes round it, on its own side. */
  update(head: THREE.Vector3): void {
    const { points } = this.tube;
    const a = this.shoulder;
    const b = this.at;
    const len = a.distanceTo(b);
    // the elbow hangs down when the leg is bent, and disappears when it reaches out
    const bend = Math.max(0, 1 - len / 11);
    points[0].copy(a);
    points[4].copy(b).add(new THREE.Vector3(0, 0.25, -1.1));
    points[1].lerpVectors(a, points[4], 0.25);
    points[2].lerpVectors(a, points[4], 0.55);
    points[3].lerpVectors(a, points[4], 0.8);
    points[2].y -= bend * 1.4 - Math.max(0, b.y - 3) * 0.12;
    points[1].y -= bend * 0.4;
    points[3].y = Math.max(points[3].y, 1.1);
    points[2].y = Math.max(points[2].y, 1.15);
    for (const i of [1, 2, 3]) {
      const p = points[i];
      const d = away.subVectors(p, head);
      const near = 1 - d.length() / CLEAR;
      if (near <= 0) continue;
      // (out to the side rather than up over the ears or in under the chin)
      d.x = Math.sign(a.x) * Math.max(Math.abs(d.x), 0.4) + Math.sign(a.x) * near * 9;
      p.copy(head).addScaledVector(d.normalize(), CLEAR);
      p.y = Math.max(p.y, 1.15);
    }
    this.tube.update();
    this.paw.root.position.copy(b);
    this.paw.root.rotation.set(-this.tilt, this.turn, 0, 'YXZ');
    this.paw.root.scale.set(1 + this.squash * 0.25, 1 - this.squash * 0.4, 1 + this.squash * 0.2);
  }
}

export class Cat implements Resident {
  readonly root = new THREE.Group();
  readonly name = 'Misser';
  reach = 3.1;
  private head = new THREE.Group();
  private body: Fur;
  private headFur: Fur;
  private eyes: Eye[] = [];
  private tail: FurTube;
  private legs: Leg[];
  private whiskers = new THREE.Group();
  private t = Math.random() * 10;
  /** Something to look at (in the world). */
  private readonly target = new THREE.Vector3(0, 0, 20);
  watching = true;
  /** 0 = dozing, 1 = wide awake and hunting. */
  awake = 0.25;
  private awakeNow = 0.25;
  /** How far she has come in her breathing. (Not "time × speed": every time the speed changed, she would tremble.) */
  private lungs = 0;
  /** Her head is bent down this much more: we're looking at her back, and want to see the back of her head (src/magi/laser.ts). */
  bow = 0;
  private yaw = 0;
  private pitch = 0;
  /** −1–1: the head makes room for the paw that's in the air. */
  private aside = 0;
  private blow: { leg: Leg; to: THREE.Vector3; t: number; hit: boolean; hold: number; onHit: () => void; done: () => void } | null = null;

  constructor() {
    const s = shapes();
    this.body = new Fur(s.body, FUR);
    this.root.add(this.body.root);
    this.headFur = new Fur(s.head, { ...FUR, length: 0.7 });
    this.head.add(this.headFur.root);
    this.head.position.set(0, 8.3, 0.6);
    this.root.add(this.head);
    for (const x of [-1, 1]) {
      const e = new Eye({ radius: 1.02, iris: '#9fd24a', rim: '#33691e', slit: 1, lid: '#d97c2c', size: 0.94, white: '#cfe08a' });
      e.root.position.set(x * 1.42, 0.62, 1.98);
      e.root.rotation.y = x * 0.2;
      this.eyes.push(e);
      this.head.add(e.root);
    }
    const wm = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 });
    for (const x of [-1, 1]) {
      for (let i = 0; i < 4; i++) {
        const c = new THREE.QuadraticBezierCurve3(
          new THREE.Vector3(x * 1.2, -1.0 - i * 0.16, 2.75),
          new THREE.Vector3(x * 3.2, -0.55 - i * 0.4, 3.1),
          new THREE.Vector3(x * 5.4, -0.8 - i * 0.85, 2.2),
        );
        const m = new THREE.Mesh(new THREE.TubeGeometry(c, 12, 0.028, 5), wm);
        this.whiskers.add(m);
      }
    }
    this.head.add(this.whiskers);
    this.tail = new FurTube(
      7,
      (t) => 1.05 - 0.25 * t,
      (t) => (t > 0.86 ? WHITE : Math.sin(t * 34) > 0.3 ? DARK : ORANGE),
      { ...FUR, length: 0.95 },
      (t) => (t > 0.97 ? 0.8 : 1),
      34,
      12,
    );
    this.root.add(this.tail.root);
    this.legs = [-1, 1].map((x) => new Leg(this.root, new THREE.Vector3(x * 2.8, 3.4, -1.5), new THREE.Vector3(x * 2.7, 1.15, 6.4)));
  }

  watch(at: THREE.Vector3): void {
    this.target.copy(at);
  }
  /** Where her front paws rest: this far apart, and this far in front of her. */
  spread(x: number, z: number): void {
    this.legs.forEach((l, i) => {
      l.rest.set(i ? x : -x, 1.15, z);
      l.at.copy(l.rest);
    });
  }

  /** A paw comes down at `at`. `onHit` when it lands; resolves when it's back. */
  strike(at: THREE.Vector3, onHit: () => void, hold = 0.45): Promise<void> {
    if (this.blow) return Promise.resolve();
    this.root.updateWorldMatrix(true, false);
    const to = this.root.worldToLocal(at.clone());
    const leg = this.legs[to.x < 0 ? 0 : 1];
    return new Promise((done) => {
      this.blow = { leg, to, t: 0, hit: false, hold, onHit, done };
    });
  }
  /** 0–1 while the paw is in the air before the blow (for the shadow on the floor). */
  get threat(): number {
    const s = this.blow;
    return s && !s.hit ? clamp(s.t / 1.05) : 0;
  }

  private moveStrike(dt: number): void {
    const s = this.blow;
    if (!s) return;
    s.t += dt;
    const { leg, to } = s;
    const up = 0.75;
    const wait = 0.3;
    const down = 0.13;
    const over = tmpA.set(to.x, 10.5, Math.max(leg.rest.z, to.z - 1.5));
    if (s.t < up) {
      const k = ease.inOutSine(s.t / up);
      leg.at.lerpVectors(leg.rest, over, k);
      leg.at.y += Math.sin(k * Math.PI) * 1.5;
      leg.tilt = 0.9 * k;
    } else if (s.t < up + wait) {
      // a little wiggle: here it comes …
      const k = (s.t - up) / wait;
      leg.at.copy(over);
      leg.at.y += Math.sin(k * 12.5) * 0.24 + k * 0.9;
      leg.at.z -= k * 0.8;
      leg.tilt = 0.9 + k * 0.25;
    } else if (s.t < up + wait + down) {
      const k = ((s.t - up - wait) / down) ** 2;
      leg.at.lerpVectors(over, to, k);
      leg.at.y = THREE.MathUtils.lerp(11.4, 1.05, k);
      leg.tilt = 1.15 * (1 - k);
    } else {
      if (!s.hit) {
        s.hit = true;
        leg.squash = 1;
        s.onHit();
      }
      const k = s.t - up - wait - down;
      leg.squash *= Math.exp(-dt * 7);
      if (k < s.hold) {
        leg.at.set(to.x, 1.05, to.z);
        leg.tilt = 0;
      } else {
        const b = Math.min(1, (k - s.hold) / 0.8);
        leg.at.lerpVectors(to, leg.rest, ease.inOutSine(b));
        leg.at.y = 1.1 + Math.sin(b * Math.PI) * 1.6;
        leg.tilt = Math.sin(b * Math.PI) * 0.4;
        if (b >= 1) {
          leg.at.copy(leg.rest);
          leg.tilt = leg.squash = 0;
          this.blow = null;
          s.done();
        }
      }
    }
  }

  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    this.awakeNow += ((this.blow ? 1 : this.awake) - this.awakeNow) * (1 - Math.exp(-dt * 3));
    const w = this.awakeNow;
    // breathing
    this.lungs += dt * (1.5 + w);
    const breath = Math.sin(this.lungs) * 0.5 + 0.5;
    this.body.root.scale.set(1 + breath * 0.018, 1 + breath * 0.03, 1);
    // looking
    const look = this.blow ? tmpA.copy(this.blow.to) : this.root.worldToLocal(tmpA.copy(this.target));
    look.sub(this.head.position);
    const yaw = this.watching ? THREE.MathUtils.clamp(Math.atan2(look.x, Math.max(2, look.z)), -0.95, 0.95) : Math.sin(t * 0.4) * 0.2;
    const pitch = this.watching ? THREE.MathUtils.clamp(Math.atan2(-look.y, Math.hypot(look.x, look.z)), -0.3, 0.75) : 0.25;
    const k = 1 - Math.exp(-dt * (2 + 5 * w));
    this.yaw += (yaw * (0.35 + 0.6 * w) - this.yaw) * k;
    this.pitch += (pitch * (0.5 + 0.5 * w) + (1 - w) * 0.22 - this.pitch) * k;
    const room = this.blow && !this.blow.hit ? -Math.sign(this.blow.leg.rest.x) : 0;
    this.aside += (room - this.aside) * (1 - Math.exp(-dt * 6));
    const a = this.aside;
    this.head.rotation.set(this.pitch + this.bow, this.yaw, this.yaw * 0.12 + Math.sin(t * 0.7) * 0.03 - a * 0.2, 'YXZ');
    this.head.position.set(this.yaw * 0.6 + a * 1.5, 8.3 - (1 - w) * 1.1 + breath * 0.12 - this.bow * 1.8, 0.6 + w * 0.8 + this.bow * 1.6 - Math.abs(a) * 1.1);
    for (const e of this.eyes) {
      e.open = 0.28 + 0.72 * w;
      e.pupil = 0.25 + 0.75 * w;
      e.aim.set(THREE.MathUtils.clamp(yaw - this.yaw, -0.5, 0.5), THREE.MathUtils.clamp(this.pitch - pitch, -0.4, 0.4));
      e.update(dt);
    }
    // the tail lies along the body; its tip never rests
    const p = this.tail.points;
    const flick = 0.35 + w * 1.1;
    p[0].set(0, 2.8, -20);
    p[1].set(3.5, 1.3, -23);
    p[2].set(8.2, 1.0, -21);
    p[3].set(10.6, 0.95, -15.5);
    p[4].set(11.0 + Math.sin(t * 1.7) * 0.4 * flick, 0.95, -10);
    p[5].set(10.2 + Math.sin(t * 2.3 - 0.6) * 1.4 * flick, 1.1 + Math.max(0, Math.sin(t * 2.3)) * flick, -5.4);
    p[6].set(8.8 + Math.sin(t * 2.3 - 1.2) * 2.6 * flick, 1.5 + Math.max(0, Math.sin(t * 2.3 - 0.5)) * 2.0 * flick, -2.2);
    this.tail.update();
    this.moveStrike(dt);
    for (const l of this.legs) l.update(this.head.position);
  }
}

const tmpA = new THREE.Vector3();
const clamp = (v: number) => Math.min(1, Math.max(0, v));
