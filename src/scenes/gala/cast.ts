import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import type { Btn } from '../../engine/input.ts';
import type { Script } from '../../engine/script.ts';
import { memberKey } from '../../engine/state.ts';
import type { GameState } from '../../engine/state.ts';
import { ease as E } from '../../engine/util.ts';
import { type Emote, Figure, type Pose } from '../../figures/figure.ts';
import { initialOf } from '../../figures/portrait.ts';
import type { Mats } from '../../games/worlds/kit.ts';
import type { Given } from './awards.ts';
import { statuette } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  EVERYBODY WHO GETS A PRIZE – which is everybody. They wait where nobody can
//  see them, make an entrance, get a golden Kurt, and stand with their team for
//  the rest of the evening.
// ─────────────────────────────────────────────────────────────────────────────

const v = new THREE.Vector3();
const w = new THREE.Vector3();
/** How one holds a prize: up in the air next to one's face, so that both get into the picture. */
export const HOLD: Pose = { a0: [-0.3, 1.9], a1: [-0.22, 2.42], hx: -0.08, hy: 0.14, hz: 0.05, rz: 0.05, y: 0.02 };

export class Star {
  readonly fig: Figure;
  readonly key: string;
  readonly prize: THREE.Group;
  /** Number on the team, and how many there are. */
  readonly seat: number;
  of = 1;
  /** Somebody else moves it: no feet on the ground, no emotes. */
  busy = false;
  /** Whoever has a controller can make this one jump by pressing this. */
  btn: { slot: 0 | 1; btn: Btn } | null = null;
  private hopT = 1;
  private hopHigh = 0;
  private holding = false;
  private t = 0;
  /** What they do when nothing else happens. */
  calm: Emote | null = 'idle';
  private does: { e: Emote; t: number } | null = null;

  constructor(
    state: GameState,
    mats: Mats,
    readonly given: Given,
    readonly world: THREE.Object3D,
  ) {
    const { member } = given;
    this.fig = new Figure(member.team, state.look(member.team, member.index), initialOf(member));
    this.key = memberKey(member.team, member.index);
    this.seat = member.index;
    this.fig.shadow.visible = false;
    this.prize = statuette(mats, 1.15);
    this.prize.visible = false;
    enableShadows(this.fig.root);
    enableShadows(this.prize);
    world.add(this.fig.root);
    this.fig.root.add(this.prize);
    this.hide();
  }

  get team(): 'kids' | 'adults' {
    return this.given.member.team;
  }
  get name(): string {
    return this.given.member.name;
  }

  hide(): void {
    this.fig.root.visible = false;
  }

  /** Stand there, turned that way, on something (or in the world). At once. */
  stand(on: THREE.Object3D, x: number, y: number, z: number, turn = 0): void {
    const r = this.fig.root;
    if (r.parent !== on) on.add(r);
    r.position.set(x, y, z);
    r.rotation.set(0, turn, 0, 'XYZ');
    r.scale.setScalar(1);
    r.visible = true;
    this.fig.body.visible = true;
    this.busy = false;
  }

  /** The prize in their hand (or put away). */
  hold(on: boolean): void {
    this.holding = on;
    this.prize.visible = on;
    if (this.prize.parent !== this.fig.root) this.fig.root.add(this.prize);
    this.grip(this.prize.position);
    this.prize.rotation.set(0, 0, 0);
    this.prize.scale.setScalar(1);
    this.fig.play(on ? null : this.calm);
  }
  /** Where a prize stands when it's in that hand, seen from the figure. */
  grip(out: THREE.Vector3): THREE.Vector3 {
    const arm = this.fig.arms[1];
    arm.updateWorldMatrix(true, false);
    this.fig.root.worldToLocal(arm.localToWorld(out.set(0, -0.62, 0.02)));
    out.y -= 0.12;
    return out;
  }

  /** For a while (then back to whatever they were doing). */
  act(e: Emote, secs = 1.6): void {
    this.does = { e, t: secs };
    this.fig.beatFree = true;
    this.fig.play(e);
  }

  /** A jump on the spot. */
  hop(high = 1.1): void {
    if (this.hopT < 0.75) return;
    this.hopT = 0;
    this.hopHigh = high;
    this.fig.mood('happy', 0.8);
  }

  /** With a somersault, from wherever they are to a place on something else. */
  async leap(script: Script, on: THREE.Object3D, to: THREE.Vector3, o: { secs?: number; high?: number; turns?: number; turn?: number } = {}): Promise<void> {
    const { secs = 0.85, high = 3.2, turns = 1, turn = 0 } = o;
    const r = this.fig.root;
    r.getWorldPosition(v);
    const from = v.clone();
    const yaw = r.rotation.y;
    this.world.add(r);
    r.position.copy(from);
    this.busy = true;
    this.fig.play(null);
    this.fig.mood('scream', secs + 0.2);
    const [q, end] = [new THREE.Vector3(), new THREE.Vector3()];
    await script.glide(
      secs,
      (k) => {
        on.updateWorldMatrix(true, false);
        on.localToWorld(end.copy(to));
        q.lerpVectors(from, end, k);
        q.y += Math.sin(k * Math.PI) * high;
        const spin = E.inOutSine(k) * Math.PI * 2 * turns;
        // (round the middle, not round the feet)
        q.y += (1 - Math.cos(spin)) * 1.0;
        r.position.set(q.x, q.y, q.z + Math.sin(spin) * 1.0);
        r.rotation.set(-spin, THREE.MathUtils.lerp(yaw, turn, k), 0, 'YXZ');
        this.fig.pose(this.holding ? HOLD : { a0: [-2.6, 0.9], a1: [-2.6, 0.9], l0: [0.5, 0], l1: [-0.5, 0], hx: -0.2 }, 0.4);
      },
      E.linear,
    );
    this.stand(on, to.x, to.y, to.z, turn);
    this.fig.play(this.holding ? null : this.calm);
  }

  update(dt: number): void {
    const { fig } = this;
    if (!fig.root.visible) return;
    if (this.does && (this.does.t -= dt) <= 0) {
      this.does = null;
      if (!this.busy) fig.play(this.holding ? null : this.calm);
    }
    if (this.hopT < 0.75) {
      const was = this.hopT;
      this.hopT = Math.min(0.75, this.hopT + dt);
      const k = this.hopT / 0.75;
      if (!this.busy) fig.root.position.y += (Math.sin(k * Math.PI) - Math.sin((was / 0.75) * Math.PI)) * this.hopHigh;
    }
    this.t += dt;
    if (this.holding && !this.busy && !this.does) {
      // up with it, and once more
      const k = Math.sin(this.t * 5.2);
      fig.pose({ ...HOLD, a0: [-0.3, 1.9 + k * 0.5], a1: [-0.22, 2.42 + k * 0.1], y: 0.02 + Math.max(0, k) * 0.07 }, 1 - Math.exp(-dt * 14));
    }
    fig.update(dt);
    if (this.holding) {
      this.grip(this.prize.position);
      this.prize.rotation.set(0, Math.sin(this.t * 1.3) * 0.35, -0.05);
    }
  }

  /** Where the face is, in the world. */
  face(out = w): THREE.Vector3 {
    this.fig.root.getWorldPosition(out);
    out.y += 1.85;
    return out;
  }

  dispose(): void {
    this.fig.root.removeFromParent();
    this.fig.dispose();
  }
}
