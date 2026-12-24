import * as THREE from 'three';
import type { TeamId } from '../config.ts';
import type { GameState } from '../engine/state.ts';
import { allMembers } from '../engine/state.ts';
import { clamp, ease, lerp, pick } from '../engine/util.ts';
import type { Mood } from '../figures/face.ts';
import type { Emote, Figure, Pose } from '../figures/figure.ts';
import { figureOf } from '../figures/portrait.ts';
import { marble } from './museum.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  LIVING STATUES. A whole team on a plinth, trying out what one can build of
//  people: a superhero who's carried, a goddess with eight arms, a tower that
//  oughtn't to be possible. When somebody shouts "freeze", they turn to marble
//  from the feet up – and they come alive again if they win.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;

interface Place {
  x: number;
  y: number;
  z: number;
  /** Turned round itself, tipped forwards, tipped sideways (about the feet). */
  ry: number;
  rx: number;
  rz: number;
  pose: Pose;
  mood: Mood;
}
const at = (p: Partial<Place>): Place => ({ x: 0, y: 0, z: 0, ry: 0, rx: 0, rz: 0, pose: {}, mood: 'happy', ...p });
/** Side by side: number i of n, `gap` apart. */
const row = (i: number, n: number, gap: number) => (i - (n - 1) / 2) * gap;

/** What one can be (number i of n people). */
const BUILDS: ((i: number, n: number) => Place)[] = [
  // a superhero, and those who have to carry
  (i, n) => {
    if (n === 1) return at({ pose: { a0: [-3.05, 0.1], a1: [0.3, 0.9], l1: [0.9, 0.05], rx: 0.2, hx: -0.3 } });
    if (i === 0) return at({ x: 1.15, y: 2.28, rz: PI / 2, pose: { a0: [-3.0, 0.12], a1: [-3.0, 0.12], l0: [0.22, 0.02], l1: [-0.18, 0.02], hz: -0.5 }, mood: 'star' });
    if (i < 3) return at({ x: n === 2 ? 0 : (i === 1 ? -1 : 1) * 0.68, z: 0.05, ry: n === 2 ? 0 : (i === 1 ? 1 : -1) * 0.18, pose: { a0: [-3.05, 0.12], a1: [-3.05, 0.12], l0: [0, 0.22], l1: [0, 0.22], hx: -0.22 }, mood: 'effort' });
    // … and one who's lying about, being beautiful
    return at({ x: 1.16, y: 0.36, z: 1.25, rz: PI / 2, pose: { a0: [-2.5, 0.35], a1: [-0.2, 0.5], l1: [0, 0.75], hz: -0.55 }, mood: 'smug' });
  },
  // the goddess with all the arms: straight behind each other
  (i, n) => {
    const k = n > 1 ? i / (n - 1) : 0.5;
    const out = lerp(0.55, 2.62, k);
    return at({ x: (i % 2 ? 1 : -1) * (i ? 0.16 : 0), y: i * 0.13, z: 0.85 - i * 0.56, pose: { a0: [0, out], a1: [0, out], ...(i ? {} : { l1: [-0.35, 0.75] as [number, number] }), hz: (i % 2 ? -1 : 1) * (i ? 0.3 : 0) }, mood: i ? 'happy' : 'blink' });
  },
  // a peacock's tail
  (i, n) => {
    const a = n > 1 ? lerp(-0.86, 0.86, i / (n - 1)) : 0.3;
    return at({ x: Math.sin(a) * 0.3, y: 0.02, z: 0.1 * Math.cos(i * PI), rz: -a, pose: { a0: [-3.1, 0.3], a1: [-3.1, 0.3], l0: [0, 0.1], l1: [0, 0.1] }, mood: i % 2 ? 'wow' : 'happy' });
  },
  // flamingos
  (i, n) =>
    at({ x: row(i, n, 1.12), z: i % 2 ? 0.35 : -0.3, ry: (i % 2 ? 1 : -1) * 0.75, pose: { a0: [-2.75, 0.12], a1: [1.0, 0.65], l1: [1.35, 0.06], rx: 0.2, hx: -0.12 }, mood: i % 2 ? 'smug' : 'stern' }),
  // the tower
  (i, n) => {
    if (n === 1) return at({ pose: { a0: [0, 1.75], a1: [0, 1.75], l1: [0.1, 0.7], rz: 0.2 }, mood: 'wow' });
    if (i === 0) return at({ y: 1.6, pose: { a0: [0, 1.85], a1: [0, 1.85], l0: [0, n > 2 ? 0.28 : 0.1], l1: n > 3 ? [0, 0.28] : [0.1, 0.8], rz: n > 3 ? 0 : -0.16 }, mood: 'scream' });
    if (i < 3) return at({ x: n === 2 ? 0 : (i === 1 ? -1 : 1) * 0.5, pose: { a0: [-2.95, 0.12], a1: [-2.95, 0.12], l0: [0, 0.18], l1: [0, 0.18] }, mood: 'effort' });
    return at({ z: 1.35, y: -0.32, pose: { a0: [-0.5, 1.75], a1: [-0.5, 1.75], l0: [-1.35, 0.35], l1: [-1.35, 0.35] }, mood: 'star' });
  },
  // all of them at an angle that can't be done
  (i, n) => at({ x: row(i, n, 1.0) - 0.55, z: i % 2 ? 0.3 : -0.2, rz: -0.5, pose: { a0: [-0.2, 0.25], a1: [-2.7, 0.55], hz: 0.35 }, mood: i % 2 ? 'smug' : 'happy' }),
];
/** The ones that are good to freeze in, for each team. */
const BEST: Record<TeamId, number> = { kids: 4, adults: 0 };

interface Someone {
  fig: Figure;
  from: Place;
  to: Place;
  /** On the way from one to the other (0–1), and how late this one is. */
  k: number;
  late: number;
  own: Map<THREE.Mesh, THREE.Material | THREE.Material[]>;
}

export class Statues {
  /** Stands on the plinth. */
  readonly root = new THREE.Group();
  /** They're made of stone and don't move at all. */
  stone = false;
  /** 0 = nothing, 1 = marble right up to the hats. */
  hard = 0;
  /** Somebody is tickling this one: they tremble. */
  tickled = -1;
  readonly people: Someone[] = [];
  private readonly level = { value: -1 };
  private readonly body = marble(this.level);
  private readonly faces: THREE.Material[] = [];
  private now = -1;
  private last = 0;
  private dance: { list: Emote[]; gap: number } | null = null;

  constructor(readonly team: TeamId) {}

  /** (One at a time: it takes a moment.) */
  async build(state: GameState, breathe: () => Promise<void>): Promise<void> {
    for (const m of allMembers().filter((x) => x.team === this.team)) {
      const fig = figureOf(state, m);
      fig.shadow.visible = false;
      fig.beatFree = false;
      this.root.add(fig.root);
      const p = at({});
      this.people.push({ fig, from: p, to: p, k: 1, late: 0, own: new Map() });
      await breathe();
    }
    this.next(true);
  }

  private get n(): number {
    return this.people.length;
  }

  /** Everybody jumps into something else. */
  next(now = false, which = -1): void {
    let i = which;
    while (i < 0 || (which < 0 && i === this.now)) i = Math.floor(Math.random() * BUILDS.length);
    this.now = i;
    // (it isn't always the same one who has to carry)
    const first = Math.floor(Math.random() * Math.max(1, this.n));
    this.people.forEach((p, j) => {
      p.from = now ? BUILDS[i]((j + first) % this.n, this.n) : p.to;
      p.to = BUILDS[i]((j + first) % this.n, this.n);
      p.k = now ? 1 : 0;
      p.late = now ? 0 : j * 0.07;
      p.fig.mood(p.to.mood);
    });
  }

  /** "FREEZE!" They get into their best one and turn to stone. */
  freeze(): void {
    if (this.stone) return;
    this.next(true, BEST[this.team]);
    this.put(1);
    this.stone = true;
    for (const p of this.people) {
      p.fig.update(0.05);
      p.fig.pose(p.to.pose, 1);
      p.fig.root.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh || m === p.fig.shadow || m === p.fig.ring) return;
        p.own.set(m, m.material);
        const old = m.material as THREE.MeshStandardMaterial;
        if (old.transparent && old.map) {
          const f = marble(this.level, true);
          f.map = old.map;
          this.faces.push(f);
          m.material = f;
        } else if (old.map) {
          // (a letter on the stomach: that's carved in, too)
          const f = marble(this.level);
          f.vertexColors = false;
          f.map = old.map;
          f.polygonOffset = true;
          f.polygonOffsetFactor = -3;
          this.faces.push(f);
          m.material = f;
        } else m.material = this.body;
      });
    }
  }

  /** The stone falls off them, and they're so happy. */
  wake(): void {
    if (!this.stone) return;
    this.stone = false;
    for (const p of this.people) {
      for (const [m, own] of p.own) m.material = own;
      p.own.clear();
    }
  }

  /** In a row, dancing. */
  party(gap = 1.3): void {
    const list = (['cheer', 'jump', 'star', 'disco', 'arms', 'floss', 'clap', 'laugh'] as Emote[]).sort(() => Math.random() - 0.5);
    this.dance = { list, gap };
    this.people.forEach((p, i) => {
      p.from = p.to = at({ x: row(i, this.n, gap), z: i % 2 ? 0.45 : 0, ry: row(i, this.n, -0.12) });
      p.k = 1;
      p.fig.mood(pick(['happy', 'star', 'wow'] as Mood[]), 60);
      p.fig.play(list[i % list.length]);
    });
  }

  /** Where the middle of number i's stomach is, in the world. */
  belly(i: number, out: THREE.Vector3): THREE.Vector3 {
    const f = this.people[i % this.n].fig.root;
    f.updateWorldMatrix(true, false);
    return out.set(0, 1.15, 0.45).applyMatrix4(f.matrixWorld);
  }

  private put(dt: number): void {
    for (const p of this.people) {
      if (p.late > 0) {
        p.late -= dt;
        continue;
      }
      p.k = Math.min(1, p.k + dt / 0.42);
      const { from: a, to: b, fig } = p;
      const k = ease.inOutCubic(p.k);
      const r = fig.root;
      r.position.set(lerp(a.x, b.x, k), lerp(a.y, b.y, k) + Math.sin(p.k * PI) * (p.k < 1 ? 0.75 : 0), lerp(a.z, b.z, k));
      r.rotation.set(lerp(a.rx, b.rx, k), lerp(a.ry, b.ry, k), lerp(a.rz, b.rz, k), 'YXZ');
    }
  }

  /** `beat`: they change on the first beat of every bar (4), or never (0). */
  update(dt: number, beat: number, change = 0): void {
    const top = 5.6;
    this.level.value = this.root.position.y - 0.4 + this.hard * top;
    if (this.stone) {
      this.people.forEach((p, i) => {
        // (stone doesn't tremble. Unless somebody comes with a feather duster)
        const t = this.tickled === i ? 1 : 0;
        p.fig.root.rotation.z = p.to.rz + t * Math.sin(beat * 34) * 0.022;
        if (t) p.fig.update(0);
      });
      return;
    }
    if (change > 0 && Math.floor(beat / change) !== Math.floor(this.last / change)) this.next();
    this.last = beat;
    this.put(dt);
    for (const p of this.people) {
      const { fig } = p;
      fig.beat = beat;
      fig.update(dt);
      if (this.dance) continue;
      // a little unsteady, all of it
      const w = p.to.pose;
      const wob = Math.sin(beat * 5 + p.to.x * 3) * 0.035;
      const hop = p.k < 1 ? Math.sin(p.k * PI) : 0;
      fig.pose({ ...w, rz: (w.rz ?? 0) + wob, a0: [(w.a0?.[0] ?? 0) + wob, (w.a0?.[1] ?? 0.13) + hop * 0.5], a1: [(w.a1?.[0] ?? 0) - wob, (w.a1?.[1] ?? 0.13) + hop * 0.5] }, clamp(dt * 16));
    }
  }

  dispose(): void {
    this.wake();
    this.body.dispose();
    for (const f of this.faces) f.dispose();
  }
}
