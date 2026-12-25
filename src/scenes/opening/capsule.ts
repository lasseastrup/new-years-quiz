import * as THREE from 'three';
import { clearGlass } from '../../engine/gfx/materials.ts';
import { clamp, ease, lerp } from '../../engine/util.ts';
import type { Actor } from './actor.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The balls that toys come in when one has put a coin in the machine – as big
//  as a door, and with one of the family inside. It drops from the ceiling,
//  bounces, rolls to its place and pops open.
// ─────────────────────────────────────────────────────────────────────────────

export const R = 1.62;
const HALF = Math.PI / 2;
/** How big somebody is while still in the ball. */
const SMALL = 0.92;
const DROP = 24;
const GRAVITY = 38;
const BOUNCE = 0.5;

/** When it hits the floor (from the start of the fall), and how fast. */
const HITS: { t: number; v: number }[] = [];
{
  let t = Math.sqrt((2 * (DROP - R)) / GRAVITY);
  let v = GRAVITY * t;
  while (v > 2.4) {
    HITS.push({ t, v });
    v *= BOUNCE;
    t += (2 * v) / GRAVITY;
  }
  HITS.push({ t, v });
}
/** From the ceiling until it lies still. */
export const FALL = HITS[HITS.length - 1].t + 0.25;

/** How high the middle of the ball is, so long after it was let go. */
function height(t: number): number {
  if (t <= HITS[0].t) return DROP - (GRAVITY * t * t) / 2;
  for (let i = HITS.length - 1; i >= 0; i--) {
    if (t < HITS[i].t) continue;
    if (i === HITS.length - 1) return R;
    const k = t - HITS[i].t;
    const up = HITS[i].v * BOUNCE;
    return R + up * k - (GRAVITY * k * k) / 2;
  }
  return R;
}

export class Capsule {
  readonly root = new THREE.Group();
  private readonly ball = new THREE.Group();
  private readonly top = new THREE.Group();
  private readonly low = new THREE.Group();
  private readonly mats: THREE.Material[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly from = new THREE.Vector3();
  private readonly axis = new THREE.Vector3(0, 0, 1);
  private roll = 0;
  private t = -1;
  private hit = 0;
  private rock = 0;
  private rockV = 0;
  private open_ = -1;
  /** It has bounced (how hard: 0–1), or it lies still. */
  onHit: ((k: number) => void) | null = null;
  onOpen: (() => void) | null = null;

  constructor(
    readonly who: Actor,
    readonly at: THREE.Vector3,
    color: string,
  ) {
    const plastic = new THREE.MeshPhysicalMaterial({ color, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.08, side: THREE.DoubleSide });
    const white = new THREE.MeshStandardMaterial({ color: '#fff8ee', roughness: 0.3, metalness: 0.1 });
    const glass = clearGlass(color, 0.75);
    this.mats.push(plastic, white, glass);
    const mesh = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Group, y = 0) => {
      this.geos.push(g);
      const o = new THREE.Mesh(g, m);
      o.position.y = y;
      to.add(o);
      return o;
    };
    mesh(new THREE.SphereGeometry(R, 40, 18, 0, Math.PI * 2, HALF, HALF), plastic, this.low);
    mesh(new THREE.CylinderGeometry(R * 1.035, R * 1.035, 0.17, 44, 1, true), white, this.low, -0.05);
    mesh(new THREE.TorusGeometry(R * 1.02, 0.055, 10, 48).rotateX(HALF), white, this.low, 0.045);
    const lid = mesh(new THREE.SphereGeometry(R * 0.985, 40, 18, 0, Math.PI * 2, 0, HALF), glass, this.top);
    lid.userData.noShadow = true;
    lid.renderOrder = 4;
    mesh(new THREE.SphereGeometry(0.17, 16, 10), white, this.top, R);
    this.ball.add(this.top, this.low);
    this.root.add(this.ball);
    this.t = -Infinity;
    this.from.set(at.x * 0.55, 0, at.z - 2.5);
    this.root.visible = false;
    // (it rolls the last bit: round an axis across its way)
    const d = at.clone().sub(this.from);
    this.axis.set(d.z, 0, -d.x).normalize();
    this.roll = d.length() / R;
    this.pack();
  }

  /** In with him or her, curled up a little. */
  private pack(): void {
    const { who } = this;
    who.root.position.set(0, -R * 0.78, 0);
    who.root.rotation.set(0, 0, 0);
    who.size = SMALL;
    who.fig.play('dizzy');
    this.ball.add(who.root);
  }

  /** Let go of it, in so many seconds. */
  release(delay: number): void {
    this.t = -delay;
  }

  get landed(): boolean {
    return this.t >= FALL;
  }
  get opened(): boolean {
    return this.open_ >= 0;
  }

  /** Somebody knocks on it. */
  knock(k = 1): void {
    this.rockV += 3.4 * k;
  }

  /** Pop! And out into the scene jumps whoever is in it. */
  open(scene: THREE.Object3D, size: number): void {
    if (this.opened) return;
    this.t = Math.max(this.t, FALL);
    this.place();
    this.open_ = 0;
    const { who } = this;
    who.root.removeFromParent();
    scene.add(who.root);
    who.root.position.copy(this.at);
    who.root.rotation.set(0, 0, 0);
    who.size = size;
    who.jolt(-9);
    who.toss(9.5);
    who.fig.play('cheer');
    who.fig.mood('happy', 3);
    this.onOpen?.();
  }

  private place(): void {
    const t = clamp(this.t, 0, FALL);
    this.root.visible = this.t >= 0 && this.open_ < 1;
    // it falls straight down, and wanders to its place while it bounces
    const k = ease.outCubic(clamp((t - HITS[0].t) / (FALL - HITS[0].t)));
    this.root.position.lerpVectors(this.from, this.at, k);
    this.root.position.y = this.at.y + height(t);
    const back = (1 - k) * (this.roll + Math.PI * 2);
    this.ball.quaternion.setFromAxisAngle(this.axis, -back);
    this.ball.rotateZ(this.rock);
  }

  /** False when there's nothing left of it. */
  update(dt: number): boolean {
    this.t += dt;
    if (this.t < 0) return true;
    while (this.hit < HITS.length && this.t >= HITS[this.hit].t) {
      const v = HITS[this.hit++].v;
      this.onHit?.(clamp(v / HITS[0].v));
      this.rockV += (this.hit % 2 ? 1 : -1) * v * 0.05;
    }
    const h = Math.min(dt, 1 / 30);
    this.rockV += (-this.rock * 90 - this.rockV * 5) * h;
    this.rock += this.rockV * h;
    this.place();
    if (this.open_ >= 0) {
      this.open_ += dt / 0.75;
      const k = clamp(this.open_);
      // the lid flies up and backwards; the bowl hops down behind
      this.top.position.set(0, ease.outCubic(k) * 6.5, -5 * k);
      this.top.rotation.x = -k * 5;
      this.low.position.set(0, -R * 0.4 * k, -2.4 * ease.outCubic(k));
      this.low.rotation.x = -1.1 * ease.outCubic(k);
      const s = Math.max(0.001, 1 - ease.inCubic(clamp((k - 0.3) / 0.7)));
      this.top.scale.setScalar(s);
      this.low.scale.setScalar(lerp(1, s, 0.999));
      if (this.open_ >= 1) return false;
    }
    return true;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
