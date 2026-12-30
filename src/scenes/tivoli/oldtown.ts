import * as THREE from 'three';
import type { World3D } from '../../engine/world.ts';
import type { V3 } from '../../figures/shapes.ts';
import { Toy } from '../../games/big/race-toy.ts';
import { Crowd, type Seat } from '../../games/final/crowd.ts';
import { Beyond } from './beyond.ts';
import { dropFair } from './fair.ts';
import { GAY, mast, Town } from './square.ts';
import { along, Bulbs, FairPaint, type Bulb } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE OLD TOWN round the square, when there's no fair on it. It's the picture
//  on the dull slide, and the first thing one sees in 3D. Later on this is
//  where KEDEZILLA comes (a monster needs houses to be big beside), and where
//  Kurt puts up his shop and his stadium.
//
//  When the monster takes the colours, the party behind the windows stops, the
//  lamps on the strings go out, and everybody on the pavement hangs their
//  heads. When it has been beaten, all of it comes back at once.
// ─────────────────────────────────────────────────────────────────────────────

const { damp, smoothstep } = THREE.MathUtils;
const [S, C] = [Math.sin, Math.cos];
/** How much bigger everything is than round the fair. (All the numbers below are from before that.) */
const SIZE = 1.25;
const MID = 5;
/** From this angle there are houses on both sides of the street the monster stands in … */
const MAIN = 0.36;
/** … and on each side there's one more: when it turns round, its tail has to be somewhere. */
const SIDE: readonly [number, number] = [0.72, 1.02];
/** Behind the players there's more room, because that's where the camera is. */
const out = (a: number): number => 22 * smoothstep(a, 1.35, 2.7);
/** Where the masts stand. (Not where one looks at the two giants from the side.) */
const MASTS = [0.42, 0.64, 1.08, 1.56, 1.94, 2.32, 2.7] as const;
const HIGH = 11.4;
/** Where people stand. */
const PAVEMENT: readonly (readonly [number, number])[] = [[0.4, 0.69], [1.05, 1.18], [1.5, 2.36]];

const at = (a: number, r: number): [number, number] => [S(a) * r, MID - C(a) * r];

function people(): Seat[] {
  const list: Seat[] = [];
  for (const side of [-1, 1] as const) for (let row = 0; row < 3; row++) {
    const r0 = 42.3 + row * 1.25;
    for (const [from, to] of PAVEMENT) for (let a = from + (row % 2) * 0.015; a < to; a += 1.36 / r0) {
      const [x, z] = at(side * a, r0 + out(a));
      list.push({ x, y: 0, z, turn: Math.atan2(-x, 2 - z), team: side < 0 ? 0 : 1 });
    }
  }
  return list;
}

export class OldTown {
  readonly root = new THREE.Group();
  private readonly town = new Town({ from: MAIN, to: 3.06, out, streets: [SIDE], whole: true });
  private readonly beyond: Beyond;
  private readonly crowd: Crowd | null;
  private readonly paint = new FairPaint();
  private readonly bulbs: Bulbs;
  /** 1 = there's a party in every window, 0 = the monster has eaten all the fun. */
  private fun = 1;
  /** They have won. */
  private glad = false;

  /** As long as it's there, the woods and the cabins aren't. `folk`: with people on the pavement. */
  constructor(private readonly world: World3D, folk = true) {
    // (if the host has jumped out of the middle of round 2, the fair is still here, out of sight)
    dropFair();
    this.shown = true;
    this.crowd = folk ? new Crowd(people()) : null;
    this.root.name = 'old town';
    const near = new THREE.Group();
    near.scale.setScalar(SIZE);
    const t = new Toy();
    const strings: Bulb[] = [];
    const posts: THREE.Vector3[] = [];
    for (const s of [-1, 1]) {
      let last: V3 | null = null;
      for (const a of MASTS) {
        const [x, z] = at(s * a, 41 + out(a));
        mast(t, [x, HIGH, z], -s * a);
        posts.push(new THREE.Vector3(x, HIGH - 1.5, z).multiplyScalar(SIZE));
        const top: V3 = [x, HIGH, z];
        if (last) strings.push(...along([last, top], 0.62, { sag: Math.hypot(x - last[0], z - last[2]) * 0.12, colors: GAY, size: 0.13, from: strings.length }));
        last = top;
      }
    }
    const masts = new THREE.Mesh(t.done(), this.paint.mat);
    masts.name = 'masts';
    this.bulbs = new Bulbs([this.town.bulbs, strings]);
    this.beyond = new Beyond(this.town, { first: 92, posts, paths });
    near.add(this.town.root, masts, this.bulbs.mesh);
    if (this.crowd) near.add(this.crowd.root);
    this.root.add(near, this.beyond.root);
    // (none of it is inside the picture the moon's shadows are made from)
    this.root.traverse((o) => (o.userData.noShadow = true));
    this.shine();
  }

  /** The town, or the woods and the cabins. */
  set shown(on: boolean) {
    this.root.visible = on;
    this.world.forest.visible = this.world.cabins.visible = !on;
  }

  /** The end: everybody comes out and jumps. */
  celebrate(): void {
    this.glad = true;
    this.crowd?.startWave();
  }
  /** Good news … */
  cheer(): void {
    this.crowd?.cheer('all', 1);
  }
  /** … and then it wasn't quite true. */
  groan(): void {
    for (const t of [0, 1] as const) this.crowd?.sad(t, 1);
  }

  /** `n` places along the gutters: snow falls off here when something heavy treads. */
  gutters(n: number, near: THREE.Vector3, to: number): THREE.Vector3[] {
    const { bulbs } = this.town;
    const list: THREE.Vector3[] = [];
    for (let tries = 0; tries < n * 12 && list.length < n; tries++) {
      const b = bulbs[Math.floor(Math.random() * bulbs.length)];
      const p = new THREE.Vector3(b.x, b.y + 0.4, b.z).multiplyScalar(SIZE);
      if (Math.hypot(p.x - near.x, p.z - near.z) < to) list.push(p);
    }
    return list;
  }

  private shine(): void {
    const k = this.fun;
    this.town.light = 0.34 + 0.66 * k;
    this.beyond.light = 0.3 + 0.7 * k;
    this.paint.on.value = 0.2 + 0.8 * k;
    this.bulbs.power[0] = 0.9 * k;
    this.bulbs.power[1] = k;
    this.bulbs.run[0] = 0.1;
    this.bulbs.run[1] = this.glad ? 0.75 : 0.25;
    if (this.crowd) this.crowd.lit = 0.1 + 0.08 * k;
  }

  /** `on`: the colours are here. `look`: what everybody's looking at. */
  update(dt: number, beat = 0, on = true, look?: THREE.Vector3): void {
    this.fun = damp(this.fun, on ? 1 : 0, on ? 2.2 : 1.1, dt);
    this.shine();
    if (this.crowd) {
      this.crowd.base = on ? (this.glad ? 0.8 : 0.1) : 0;
      if (!on) for (const t of [0, 1] as const) this.crowd.sad(t, 1);
      this.crowd.update(dt, on ? beat : 0, (look?.x ?? 0) / SIZE, (look?.z ?? 0) / SIZE);
    }
    this.bulbs.update(dt);
    this.beyond.update(dt);
  }

  dispose(): void {
    this.shown = false;
    this.root.removeFromParent();
    this.town.dispose();
    this.beyond.dispose();
    this.crowd?.dispose();
    this.paint.dispose();
    this.bulbs.dispose();
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}

/** The snow on the square, seen from above: trodden along the houses and out into the streets. (Metres; it's drawn small, so it's soft.) */
function paths(g: CanvasRenderingContext2D): void {
  const walk = (wide: number, css: string, line: () => void) => {
    g.strokeStyle = css;
    for (const k of [1, 0.8, 0.6, 0.4]) {
      g.lineWidth = wide * k;
      g.beginPath();
      line();
      g.stroke();
    }
  };
  const round = () => {
    for (const s of [-1, 1]) for (let a = 0; a <= 3; a += 0.05) {
      const [x, z] = at(s * a, 42.5 + out(a));
      if (a) g.lineTo(x * SIZE, z * SIZE);
      else g.moveTo(x * SIZE, z * SIZE);
    }
  };
  walk(12, 'rgba(58,47,74,.16)', round);
  for (const a of [0, 0.87, -0.87]) walk(15, 'rgba(58,47,74,.15)', () => {
    const [p, q] = [at(a, 30), at(a, 72)];
    g.moveTo(p[0] * SIZE, p[1] * SIZE);
    g.lineTo(q[0] * SIZE, q[1] * SIZE);
  });
}
