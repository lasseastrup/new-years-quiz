import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { allMembers, type GameState, type Member, memberKey } from '../../engine/state.ts';
import { type Emote, Figure } from '../../figures/figure.ts';
import { initialOf } from '../../figures/portrait.ts';
import type { Player } from '../arcade/arcade.ts';
import { fewShadows } from '../final/thrift.ts';
import { BIG, TOP } from './crew.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE WHOLE FAMILY is out in the snow in front of Kedezilla. Four of them
//  fight. Those whose turn it isn't stand at the side and cheer (nothing can
//  happen to them there), and run in when it's their turn.
//
//  Whoever fights is moved by the fight itself (crew.ts); this moves the rest.
// ─────────────────────────────────────────────────────────────────────────────

export interface Mate {
  readonly member: Member;
  readonly fig: Figure;
  readonly pos: THREE.Vector3;
  /** In the fight right now. */
  plays: boolean;
  /** Where they stand when it isn't their turn (x, z). */
  spot: [number, number];
  vy: number;
  step: number;
  /** What they do while they wait, and for how much longer. */
  does: Emote;
  doT: number;
  /** An arm goes up to clap somebody's hand: seconds left. */
  five: number;
  light: number;
}

const FALL = 34;
const CHEERS: Emote[] = ['clap', 'jump', 'arms', 'cheer', 'wave', 'cheer'];
const { clamp, damp } = THREE.MathUtils;

export class Family {
  /** Everybody, also those who fight. */
  readonly all: Mate[];
  /** The yawn pulls at them as well, but they've got hold of something. */
  wind = 0;
  /** They stop cheering and do this instead (null = as they like). */
  same: Emote | null = null;
  /** How bright they are (1 = as everybody else): the four who fight stand in a light of their own, these don't. */
  light = 1.7;

  constructor(state: GameState, players: Player[]) {
    this.all = allMembers().map((member, i) => {
      // (the four who begin have been made already)
      const p = players.find((x) => x.team === member.team && x.member.index === member.index);
      const fig = p?.fig ?? new Figure(member.team, state.look(member.team, member.index), initialOf(member));
      enableShadows(fig.root);
      // (from here nobody misses the shadow of a button)
      fewShadows(fig.root, quality.tier.density < 1 ? 0.6 : 0.2);
      fig.root.visible = false;
      return { member, fig, pos: new THREE.Vector3(), plays: !!p, spot: [0, 0], vy: 0, step: i * 1.3, does: 'idle', doT: i * 0.6, five: 0, light: 1 };
    });
    this.aside();
    for (const m of this.waiting) m.pos.set(m.spot[0], 0, m.spot[1]);
  }

  of(m: Member): Mate {
    return this.all.find((x) => memberKey(x.member.team, x.member.index) === memberKey(m.team, m.index))!;
  }
  /** Those whose turn it isn't. */
  get waiting(): Mate[] {
    return this.all.filter((m) => !m.plays);
  }

  /** Everybody who waits goes to one of these places: the kids' and the parents' (counted from the middle and out). */
  gather(kids: [number, number][], adults: [number, number][]): void {
    const n = { kids: 0, adults: 0 };
    for (const m of this.waiting) {
      const list = m.member.team === 'kids' ? kids : adults;
      const i = n[m.member.team]++;
      const [x, z] = list[Math.min(i, list.length - 1)];
      // (a bigger family than ours stands in more rows)
      const more = Math.max(0, i - list.length + 1);
      m.spot = [x + Math.sign(x) * more * 3, z - more * 1.2];
    }
  }
  /** At the side of the field, out of everybody's way. */
  aside(): void {
    this.gather([[-21.5, -2], [-25.6, 0.4], [-29, -1.6]], [[20.8, -5], [25, -7], [29, -5]]);
  }

  /** They come running from out here. */
  enter(far: number): void {
    for (const m of this.waiting) {
      m.pos.set(Math.sign(m.spot[0] || 1) * (far + Math.abs(m.spot[0]) * 0.3), 0, m.spot[1]);
      m.fig.root.rotation.y = m.member.team === 'kids' ? Math.PI / 2 : -Math.PI / 2;
      m.fig.root.position.copy(m.pos);
      m.fig.root.visible = true;
    }
  }
  private shine(m: Mate, k: number): void {
    if (m.light === k) return;
    m.light = k;
    m.fig.dim(k);
  }

  /** One takes the other's place: `out` starts from where they fought. */
  swap(out: Mate, next: Mate, from: THREE.Vector3): void {
    out.plays = false;
    out.spot = next.spot;
    out.pos.copy(from);
    out.vy = 0;
    out.five = 0;
    out.fig.ring.visible = false;
    out.fig.play(null);
    out.fig.mood('happy', 2);
    next.plays = true;
    this.shine(next, 1);
    next.fig.play(null);
    next.fig.root.visible = true;
  }

  /** At their places, at once. */
  settle(): void {
    for (const m of this.waiting) {
      m.pos.set(m.spot[0], 0, m.spot[1]);
      m.vy = 0;
      m.fig.root.visible = true;
    }
  }

  jump(m: Mate): void {
    if (m.pos.y <= 0) m.vy = 11.5;
  }

  /** `eyes` = what they look at when they've got there. */
  update(dt: number, eyes: THREE.Vector3): void {
    if (dt <= 0) return;
    for (const m of this.all) {
      if (m.plays || !m.fig.root.visible) continue;
      const { fig, pos } = m;
      const root = fig.root;
      this.shine(m, this.light);
      const dx = m.spot[0] - pos.x;
      const dz = m.spot[1] - pos.z;
      const d = Math.hypot(dx, dz);
      const blown = this.wind > 0.5;
      const speed = d > 0.15 && !blown ? Math.min(TOP, 1.5 + d * 4) : 0;
      if (speed) {
        const s = Math.min(d, speed * dt);
        pos.x += (dx / d) * s;
        pos.z += (dz / d) * s;
      }
      m.vy -= FALL * dt;
      pos.y = Math.max(0, pos.y + m.vy * dt);
      if (pos.y <= 0) m.vy = Math.max(0, m.vy);
      const air = pos.y > 0.05;
      const at = blown ? 0 : speed > 1.4 ? Math.atan2(dx, dz) : Math.atan2(eyes.x - pos.x, eyes.z - pos.z);
      const turn = Math.atan2(Math.sin(at - root.rotation.y), Math.cos(at - root.rotation.y));
      root.rotation.set(0, root.rotation.y + turn * (1 - Math.exp(-dt * 10)), 0);
      root.scale.setScalar(BIG);
      root.position.copy(pos);
      if (blown) {
        // running for all they're worth, and not getting anywhere
        if (fig.playing) fig.play(null);
        m.step += dt * (9 + this.wind * 0.5);
        root.position.z -= clamp(this.wind * 0.06, 0, 1.2) + Math.sin(m.step * 0.7) * 0.14;
        fig.animate(m.step, 1, false);
        fig.body.rotation.x = clamp(this.wind * 0.04, 0, 0.55);
      } else if (speed || air) {
        if (fig.playing) fig.play(null);
        m.step += dt * (2.5 + (speed / TOP) * 13);
        fig.animate(m.step, speed / TOP, air);
        m.doT = 0;
      } else this.cheer(m, dt);
      if (m.five > 0) {
        m.five -= dt;
        fig.arms[m.member.team === 'kids' ? 1 : 0].rotation.x = -2.75;
      }
      fig.update(dt);
    }
  }

  private cheer(m: Mate, dt: number): void {
    const { fig } = m;
    fig.beatFree = true;
    fig.head.rotation.x = damp(fig.head.rotation.x, -0.12, 8, dt);
    if (this.same) {
      if (fig.playing !== this.same) fig.play(this.same);
      return;
    }
    m.doT -= dt;
    if (m.doT > 0) return;
    // (waiting for one's turn is hard)
    const calm = m.does !== 'idle';
    m.does = calm ? 'idle' : CHEERS[Math.floor(Math.random() * CHEERS.length)];
    m.doT = calm ? 1.2 + Math.random() * 2.4 : 1.4 + Math.random() * 1.8;
    fig.play(m.does);
    if (!calm) fig.mood('happy', m.doT);
  }

  dispose(keep: ReadonlySet<Figure>): void {
    for (const m of this.all) {
      m.fig.root.removeFromParent();
      // (the four in the game's hands are thrown away by the game)
      if (!keep.has(m.fig)) m.fig.dispose();
    }
  }
}
