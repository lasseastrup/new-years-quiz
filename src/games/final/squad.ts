import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import type { GameState, Member } from '../../engine/state.ts';
import { allMembers, TEAM_IDS } from '../../engine/state.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { ease } from '../../engine/util.ts';
import { type Emote, Figure } from '../../figures/figure.ts';
import { initialOf } from '../../figures/portrait.ts';
import type { Player } from '../arcade/arcade.ts';
import type { CarView } from './cars.ts';
import { BENCH } from './stadium.ts';
import { fewShadows } from './thrift.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  EVERYBODY WHO PLAYS. The whole family is there all the time: four sit in the
//  cars, the others stand at their team's bench, cheer, and wait for their
//  turn. When it comes, they jump over the boards and into a car, and those who
//  were driving jump out.
// ─────────────────────────────────────────────────────────────────────────────

interface Leap {
  from: THREE.Vector3;
  /** Where it ends (asked every frame: cars may move). */
  to: (out: THREE.Vector3) => void;
  t: number;
  secs: number;
  high: number;
  turn: [number, number];
  done: () => void;
}

export interface Mate {
  readonly member: Member;
  readonly fig: Figure;
  readonly team: 0 | 1;
  /** Its place on the bench. */
  spot: THREE.Vector3;
  where: 'bench' | 'car' | 'air' | 'ice';
  leap: Leap | null;
  mood: number;
  /** What it does on the bench, and how much longer. */
  does: Emote | null;
  doT: number;
  phase: number;
}

const CHEERS: Emote[] = ['cheer', 'jump', 'arms', 'clap', 'cheer', 'star'];
const v = new THREE.Vector3();
const keyOf = (m: Member) => `${m.team}:${m.index}`;
/** Only the big pieces of a figure throw a shadow: the small ones cost just as much, and nobody misses them. */
function shade(r: THREE.Object3D): void {
  enableShadows(r);
  fewShadows(r, quality.tier.density < 1 ? 0.6 : 0.3);
}

export class Squad {
  readonly all: Mate[] = [];

  constructor(
    state: GameState,
    players: Player[],
    private readonly world: THREE.Object3D,
  ) {
    for (const [t, id] of TEAM_IDS.entries()) {
      const members = allMembers().filter((m) => m.team === id);
      members.forEach((m, i) => {
        // (the four who drive first have been made already)
        const fig = players.find((p) => p.team === id && p.member.index === m.index)?.fig ?? new Figure(id, state.look(id, m.index), initialOf(m));
        const x = (t ? 1 : -1) * BENCH.x + (i - (members.length - 1) / 2) * BENCH.gap;
        const mate: Mate = { member: m, fig, team: t as 0 | 1, spot: new THREE.Vector3(x, BENCH.y, BENCH.z + 0.45), where: 'bench', leap: null, mood: 0, does: null, doT: i * 0.7, phase: i * 1.7 + t };
        this.all.push(mate);
        this.stand(mate);
      });
    }
  }

  of(m: Member): Mate {
    return this.all.find((o) => keyOf(o.member) === keyOf(m))!;
  }

  /** At the bench, at once. */
  stand(m: Mate): void {
    m.where = 'bench';
    m.leap = null;
    const r = m.fig.root;
    if (r.parent !== this.world) this.world.add(r);
    r.position.copy(m.spot);
    r.rotation.set(0, 0, 0);
    r.scale.setScalar(1);
    m.fig.shadow.visible = false;
    m.fig.ring.visible = false;
    // (behind the boards nobody sees their shadow, and every one costs as much as a figure)
    enableShadows(r, { cast: false });
    m.fig.play('idle');
    m.fig.mood('happy');
  }

  /** From now on those at the benches throw no shadows (see `stand`). */
  settle(): void {
    for (const m of this.all) if (m.where === 'bench') enableShadows(m.fig.root, { cast: false });
  }

  /** Into the car, at once. */
  sit(m: Mate, car: CarView): void {
    m.where = 'car';
    m.leap = null;
    shade(m.fig.root);
    car.seat(m.fig);
  }

  /** Out of the car and over the boards, with a somersault. */
  jumpOut(car: CarView, m: Mate, delay = 0, done: () => void = () => {}): void {
    car.root.updateWorldMatrix(true, true);
    m.fig.root.getWorldPosition(v);
    const turn = car.root.rotation.y;
    const from = v.clone();
    car.leave();
    this.fly(m, from, (o) => o.copy(m.spot), 0.8, 3.4, [turn, 0], delay, () => {
      this.stand(m);
      m.fig.play('cheer');
      m.does = 'cheer';
      m.doT = 1.4;
      done();
    });
  }
  /** From the bench into the car. */
  jumpIn(m: Mate, car: CarView, delay = 0, done: () => void = () => {}): void {
    this.fly(
      m,
      m.spot.clone(),
      (o) => {
        car.root.getWorldPosition(o);
        o.y += 0.35;
      },
      0.72,
      3.0,
      [0, car.root.rotation.y],
      delay,
      () => {
        this.sit(m, car);
        car.bump(0, 1, 0.5);
        done();
      },
    );
  }
  private fly(m: Mate, from: THREE.Vector3, to: Leap['to'], secs: number, high: number, turn: [number, number], delay: number, done: () => void): void {
    m.where = 'air';
    this.world.add(m.fig.root);
    m.fig.root.position.copy(from);
    m.fig.root.scale.setScalar(m.fig.root.scale.x || 1);
    m.fig.play(null);
    m.leap = { from, to, t: -delay, secs, high, turn, done };
  }

  /** Out on the ice (for the big finish). */
  placeOnIce(m: Mate, x: number, y: number, z: number, does: Emote, turn = 0): void {
    if (m.where === 'car') return;
    m.where = 'ice';
    m.leap = null;
    const r = m.fig.root;
    if (r.parent !== this.world) this.world.add(r);
    r.position.set(x, y, z);
    r.rotation.set(0, turn, 0, 'XYZ');
    r.scale.setScalar(1);
    shade(r);
    m.fig.shadow.visible = false;
    m.fig.beatFree = true;
    m.fig.play(does);
    m.fig.mood('happy');
  }

  /** Something good or bad has happened to a side. */
  feel(team: 0 | 1, happy: boolean): void {
    for (const m of this.all) {
      if (m.team !== team || m.where !== 'bench') continue;
      m.does = happy ? CHEERS[Math.floor(Math.random() * CHEERS.length)] : 'sad';
      m.doT = 2 + Math.random();
      m.fig.beatFree = true;
      m.fig.play(m.does);
      m.fig.mood(happy ? 'star' : 'sad', m.doT);
    }
  }

  /** `eyes` = what those on the bench look at (in the world). The four in the cars are moved by their cars. */
  update(dt: number, eyes: THREE.Vector3, driving: ReadonlySet<Figure>): void {
    if (dt <= 0) return;
    for (const m of this.all) {
      const { fig } = m;
      if (m.leap) this.soar(m, m.leap, dt);
      else if (m.where === 'bench') {
        m.doT -= dt;
        if (m.doT <= 0) {
          // waiting for one's turn is hard
          const calm = m.does !== 'idle';
          m.does = calm ? 'idle' : (['clap', 'wave', 'jump', 'idle', 'arms'] as const)[Math.floor(Math.random() * 5)];
          m.doT = calm ? 2 + Math.random() * 3 : 1 + Math.random() * 1.4;
          fig.play(m.does);
          if (!calm) fig.mood('happy', m.doT);
        }
        const a = Math.atan2(eyes.x - m.spot.x, eyes.z - m.spot.z);
        fig.root.rotation.y += (THREE.MathUtils.clamp(a, -0.8, 0.8) - fig.root.rotation.y) * (1 - Math.exp(-dt * 5));
      }
      if (!driving.has(fig)) fig.update(dt);
    }
  }

  private soar(m: Mate, l: Leap, dt: number): void {
    const was = l.t;
    l.t += dt;
    if (l.t < 0) return;
    const { fig } = m;
    if (was < 0 || was === 0) fig.mood('scream', 1.2);
    const k = Math.min(1, l.t / l.secs);
    l.to(v);
    const r = fig.root;
    r.position.lerpVectors(l.from, v, k);
    r.position.y += Math.sin(k * Math.PI) * l.high;
    const spin = ease.inOutSine(k) * Math.PI * 2;
    r.rotation.set(-spin, THREE.MathUtils.lerp(l.turn[0], l.turn[1], k), 0, 'YXZ');
    // (it turns round its middle, not round its feet)
    r.position.y += (1 - Math.cos(spin)) * 0.95;
    r.position.z += Math.sin(spin) * 0.95;
    r.scale.setScalar(THREE.MathUtils.lerp(r.scale.x, 1, 0.1));
    fig.pose({ a0: [-2.6, 0.9], a1: [-2.6, 0.9], l0: [0.5, 0], l1: [-0.5, 0], hx: -0.2 }, 0.4);
    if (k < 1) return;
    m.leap = null;
    r.rotation.set(0, 0, 0, 'XYZ');
    l.done();
  }

  /** Everybody lands where they were going. */
  finish(): void {
    for (const m of this.all) {
      const l = m.leap;
      if (!l) continue;
      m.leap = null;
      m.fig.root.rotation.set(0, 0, 0, 'XYZ');
      l.done();
    }
  }

  team(id: TeamId): Mate[] {
    return this.all.filter((m) => m.member.team === id);
  }

  dispose(keep: ReadonlySet<Figure>): void {
    for (const m of this.all) {
      m.fig.root.removeFromParent();
      // (the four in the game's hands are thrown away by the game)
      if (!keep.has(m.fig)) m.fig.dispose();
    }
  }
}
