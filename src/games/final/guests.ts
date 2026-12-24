import * as THREE from 'three';
import { quality } from '../../engine/gfx/quality.ts';
import { ease } from '../../engine/util.ts';
import { LittleKede } from '../boss/friend.ts';
import { Cat } from '../worlds/cat.ts';
import type { Mats } from '../worlds/kit.ts';
import { Troll } from '../worlds/troll.ts';
import { Zorp } from '../worlds/zorp.ts';
import { slim } from './guards.ts';
import { DECK, type Rink } from './rink.ts';
import { RINK } from './sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE GUESTS OF HONOUR. Børge the troll sits behind the kids' goal and Misser
//  the cat behind the parents': too big for the stand, and far too interested.
//  In the third round they lift the rink to see better. Zorp brings the ball,
//  every time, with his saucer.
//  (They come from the worlds the family has visited this evening.)
// ─────────────────────────────────────────────────────────────────────────────

const v = new THREE.Vector3();
const w = new THREE.Vector3();
/** Where the hands take hold: just outside the ends of the rink's floor. */
const EDGE = RINK.HL + RINK.DEPTH + 1.0;
const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** The troll's arms are his own business – unless he has to lift something. */
export interface TrollArms {
  arms: { reach(g: { p: number[]; f: number[]; n: number[] }, dt: number, speed: number): void; update(torso: THREE.Object3D): void }[];
  torso: THREE.Object3D;
}
interface CatLegs {
  legs: { at: THREE.Vector3; rest: THREE.Vector3; tilt: number }[];
}

/**
 *  They were made for a world of their own, with materials only they have. Here
 *  the stadium's will do for everything but fur, eyes and glass – and what they
 *  only need when they throw things stays at home.
 */
export function thrift(root: THREE.Object3D, mats: Mats): void {
  const gloss = mats.get('gloss');
  const matte = mats.get('matte');
  const gone: THREE.Object3D[] = [];
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.MeshPhysicalMaterial | undefined;
    if (!m || Array.isArray(m)) return;
    const mesh = o as THREE.Mesh;
    if (m.name === 'snow') {
      if ((o as THREE.InstancedMesh).isInstancedMesh || !o.visible) gone.push(o);
      else mesh.material = matte;
    } else if (m.name === 'wax') mesh.material = gloss;
    else if (m.isMeshPhysicalMaterial && m.vertexColors && !m.map && !m.name) mesh.material = gloss;
  });
  for (const o of gone) o.removeFromParent();
}
/** They sit thirty metres away: with fewer layers of fur it's still just as long, and nobody can tell. */
export function trim(root: THREE.Object3D): void {
  const k = { lav: 0.36, mellem: 0.5 }[quality.tier.name as string] ?? 0.88;
  root.traverse((o) => {
    const m = o as THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
    if (!m.isInstancedMesh || !m.material.customProgramCacheKey().startsWith('fur|')) return;
    m.count = Math.max(5, Math.round(m.count * k));
    const { material: f, count } = m;
    const was = f.onBeforeCompile;
    f.onBeforeCompile = (s, gl) => {
      was.call(f, s, gl);
      s.uniforms.uShells.value = count;
    };
  });
}

export class Guests {
  readonly borge: Troll;
  readonly misser: Cat;
  readonly zorp: Zorp;
  readonly little: LittleKede | null;
  /** How firmly they hold the rink (0–1): Børge on the left, Misser on the right. */
  readonly grip: [number, number] = [0, 0];
  private readonly held = [0, 0];
  private readonly joy = [0, 0];
  private hop = [0, 0];
  private t = 0;
  /** Where the saucer is on its way to. */
  private readonly to = new THREE.Vector3(0, 34, -14);
  private readonly at = new THREE.Vector3(0, 34, -14);
  private readonly go = new THREE.Vector3();
  private quick = 2;

  constructor(world: THREE.Object3D, mats: Mats, private readonly rink: Rink, withLittle: boolean) {
    this.borge = new Troll(mats);
    this.borge.root.position.set(-30.4, 0, -1.6);
    this.borge.root.rotation.y = Math.PI / 2 + 0.06;
    this.misser = new Cat();
    this.misser.root.position.set(30.2, 0, -1.6);
    this.misser.root.rotation.y = -Math.PI / 2 - 0.06;
    this.zorp = new Zorp(mats, { hover: 0, still: 3.4, floor: () => 0 });
    this.zorp.root.scale.setScalar(0.44);
    this.zorp.root.position.copy(this.at);
    trim(this.borge.root);
    trim(this.misser.root);
    thrift(this.borge.root, mats);
    thrift(this.zorp.root, mats);
    // (his breath, and the dust and the pool of light under a saucer that never lands)
    const extra = this.borge as unknown as { puffs: { mesh: THREE.Object3D } };
    const beam = (this.zorp as unknown as { beam: { disc: THREE.Object3D; dust: THREE.Object3D } }).beam;
    for (const o of [extra.puffs.mesh, beam.disc, beam.dust]) o.removeFromParent();
    this.borge.awake = 1;
    this.misser.awake = 1;
    this.zorp.awake = 1;
    world.add(this.borge.root, this.misser.root, this.zorp.root);
    this.little = withLittle ? slim(new LittleKede(world, 0.19)) : null;
    if (this.little) {
      this.little.root.position.set(4.35, 1.3, -14.1);
      this.little.root.rotation.y = -0.16;
      this.little.dancing = true;
    }
  }

  /** Something nice happened to their side (−1 = left). */
  cheer(side: number, k = 1): void {
    this.joy[side < 0 ? 0 : 1] = Math.max(this.joy[side < 0 ? 0 : 1], k);
    this.little?.cheer();
  }

  /** The saucer flies there (in the world). `secs` = roughly how long it takes. */
  fly(x: number, y: number, z: number, secs = 1): void {
    this.to.set(x, y, z);
    this.quick = 2.6 / Math.max(0.1, secs);
  }
  get saucer(): THREE.Vector3 {
    return this.at;
  }
  away(): void {
    this.fly(6, 40, -30, 1.6);
  }

  update(dt: number, beat: number | null, look: THREE.Vector3): void {
    if (dt <= 0) return;
    this.t += dt;
    const { t } = this;
    this.borge.watch(look);
    this.misser.watch(look);
    this.zorp.watch(look);
    for (const i of [0, 1]) {
      this.held[i] += (this.grip[i] - this.held[i]) * (1 - Math.exp(-dt * 5));
      this.joy[i] = Math.max(0, this.joy[i] - dt * 0.36);
      this.hop[i] = Math.abs(Math.sin(t * 5.6 + i)) * ease.outQuad(clamp01(this.joy[i] * 1.6));
    }
    // ── Børge: hands under the edge, or up in the air ──
    this.borge.root.position.y = this.hop[0] * 0.9;
    this.borge.update(dt);
    const arms = this.borge as unknown as TrollArms;
    const [hold, joy] = [this.held[0], clamp01(this.joy[0] * 2)];
    if (hold > 0.02 || joy > 0.02) {
      for (const [i, a] of arms.arms.entries()) {
        const s = i ? 1 : -1;
        if (hold > joy) {
          this.rink.toWorld(-EDGE, -0.62, -s * 4.9, v);
          this.borge.root.worldToLocal(v);
          a.reach({ p: [v.x, v.y - (1 - hold) * 2, v.z - (1 - hold) * 2.5], f: [0, 0.12, 1], n: [0, 1, 0.1] }, dt, 9 + 50 * hold * hold);
        } else a.reach({ p: [s * (5.2 + Math.sin(t * 9 + i) * 0.8), 14.2, 2.4], f: [s * 0.25, 1, 0], n: [0, 0, 1] }, dt, 10);
        a.update(arms.torso);
      }
    }
    // ── Misser: the paws on the edge ──
    this.misser.root.position.y = this.hop[1] * 0.75;
    const legs = this.misser as unknown as CatLegs;
    const paw = this.held[1];
    for (const [i, l] of legs.legs.entries()) {
      if (paw > 0.02) {
        this.rink.toWorld(EDGE, -0.1, i ? -3.4 : 3.4, v);
        this.misser.root.worldToLocal(v);
        // (it doesn't lift from below: it pulls, with its claws in the edge)
        w.copy(l.rest).lerp(v.setY(v.y + 0.9), paw);
        l.at.lerp(w, 1 - Math.exp(-dt * (8 + 40 * paw * paw)));
        l.tilt = -0.1 * paw;
      } else l.at.lerp(l.rest, 1 - Math.exp(-dt * 6));
    }
    this.misser.update(dt);
    // ── Zorp ──
    const k = this.quick;
    const n = Math.max(1, Math.ceil(dt * 90));
    for (let i = 0; i < n; i++) {
      const h = dt / n;
      w.copy(this.to).sub(this.at).multiplyScalar(k * k * 2.2);
      this.go.addScaledVector(w, h).multiplyScalar(Math.exp(-k * 2.9 * h));
      this.at.addScaledVector(this.go, h);
    }
    this.zorp.root.position.set(this.at.x, this.at.y + Math.sin(t * 2.1) * 0.22, this.at.z);
    this.zorp.root.rotation.set(THREE.MathUtils.clamp(this.go.z * 0.016, -0.4, 0.4), 0, THREE.MathUtils.clamp(-this.go.x * 0.016, -0.4, 0.4));
    this.zorp.root.visible = this.at.y < 38;
    if (this.zorp.root.visible) this.zorp.update(dt);
    this.little?.update(dt, beat);
  }

  /** The height of the ice under the saucer's light. */
  static readonly ICE = DECK;

  dispose(): void {
    this.little?.dispose();
  }
}
