import * as THREE from 'three';
import { NABOER } from '../../content/nytaar.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { Rng } from '../../games/kit.ts';
import { thrift, trim, type TrollArms } from '../../games/final/guests.ts';
import { Birthe } from '../../games/worlds/birthe.ts';
import { Cat } from '../../games/worlds/cat.ts';
import type { Surf } from '../../games/worlds/hav-sea.ts';
import { boulder, Build, type Ctx, Mats } from '../../games/worlds/kit.ts';
import { cushion, Smokes } from '../../games/worlds/skov-snow.ts';
import { Troll } from '../../games/worlds/troll.ts';
import { Viggo } from '../../games/worlds/viggo.ts';
import { Zorp } from '../../games/worlds/zorp.ts';
import { at, ground, inwards, lamplit, POND, SPAN } from './lake.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE NEIGHBOURS. Everybody who lives in the games has come to say goodbye:
//  each of them sits behind the path, between two posts, as if in a frame.
//
//  Each is only there while the camera is near: together they'd have more hair
//  than any graphics card would like to comb.
// ─────────────────────────────────────────────────────────────────────────────

export type Who = keyof typeof NABOER;

export interface Neighbour {
  readonly who: Who;
  readonly a: number;
  readonly root: THREE.Object3D;
  /** Somebody waves at them: they wave back. */
  greet(): void;
  update(dt: number, look: THREE.Vector3): void;
}

/** In which span they are (see credits.ts for what hangs in the others). */
export const PLACES: Record<Who, number> = { borge: 7, misser: 12, zorp: 16, viggo: 21, birthe: 25 };
export const placeOf = (who: Who): number => PLACES[who] * SPAN;
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

/** How far round one has to be to see somebody (radians). */
const NEAR = 0.62;

export class Neighbours {
  readonly root = new THREE.Group();
  readonly list: Neighbour[] = [];
  private readonly mats = new Mats(0.25, '#cfe0ff');
  private readonly clocks: ((dt: number, t: number) => void)[] = [];
  private smokes: Smokes | null = null;
  private pond: THREE.Group | null = null;
  private t = 0;

  /** The steps of building them, so that something else may happen in between. */
  build(): (() => void)[] {
    return [() => this.add(this.borge()), () => this.add(this.misser()), () => this.add(this.zorp()), () => this.add(this.viggo()), () => this.add(this.birthe())];
  }

  private add(n: Neighbour): void {
    this.list.push(n);
    enableShadows(n.root);
    this.root.add(n.root);
  }

  /** Put somebody behind the path. */
  private seat(root: THREE.Object3D, who: Who, r: number, y = 0, scale = 1): number {
    const a = placeOf(who);
    at(a, r, 0, root.position);
    root.position.y = ground(root.position.x, root.position.z) + y;
    root.rotation.y = inwards(a);
    root.scale.setScalar(scale);
    return a;
  }

  private borge(): Neighbour {
    const it = new Troll(this.mats);
    trim(it.root);
    thrift(it.root, this.mats);
    (it as unknown as { puffs: { mesh: THREE.Object3D } }).puffs.mesh.removeFromParent();
    it.awake = 0.7;
    const a = this.seat(it.root, 'borge', 57.5, -0.2, 0.95);
    const { arms, torso } = it as unknown as TrollArms;
    let [hi, t] = [0, 0];
    return {
      who: 'borge', a, root: it.root,
      greet: () => void (hi = 5.5),
      update: (dt, look) => {
        t += dt;
        hi = Math.max(0, hi - dt);
        it.watch(look);
        it.update(dt);
        if (hi <= 0) return;
        // a hand as big as a door, and he can't do it any smaller
        arms[1].reach({ p: [6.4 + Math.sin(t * 7) * 1.9, 13.2, 3], f: [0.2 + Math.sin(t * 7) * 0.3, 1, 0], n: [0, 0, 1] }, dt, 8);
        arms[1].update(torso);
      },
    };
  }

  private misser(): Neighbour {
    const it = new Cat();
    trim(it.root);
    it.awake = 0.6;
    const a = this.seat(it.root, 'misser', 56.5, -0.3, 0.8);
    let hop = 0;
    const y = it.root.position.y;
    return {
      who: 'misser', a, root: it.root,
      greet: () => ((it.awake = 1), (hop = 1)),
      update: (dt, look) => {
        hop = Math.max(0, hop - dt * 0.8);
        it.root.position.y = y + Math.sin(hop * Math.PI) * 0.7;
        it.watch(look);
        it.update(dt);
      },
    };
  }

  private zorp(): Neighbour {
    const it = new Zorp(this.mats, { hover: 0, still: 3.4, floor: () => 0 });
    thrift(it.root, this.mats);
    const { disc, dust } = (it as unknown as { beam: { disc: THREE.Object3D; dust: THREE.Object3D } }).beam;
    // (a lamp of his own would mean new shaders for everybody whenever he comes and goes)
    for (const o of [disc, dust, it.light]) o.removeFromParent();
    it.awake = 1;
    const a = this.seat(it.root, 'zorp', 56, 3.6, 0.82);
    const home = it.root.position.clone();
    let [t, spin] = [0, 0];
    return {
      who: 'zorp', a, root: it.root,
      greet: () => void (spin = 1),
      update: (dt, look) => {
        t += dt;
        spin = Math.max(0, spin - dt * 0.5);
        const k = spin * spin * (3 - 2 * spin);
        it.root.position.set(home.x, home.y + Math.sin(t * 1.4) * 0.5 + Math.sin(k * Math.PI) * 1.6, home.z);
        it.root.rotation.set(Math.sin(t * 0.9) * 0.05, inwards(a) + k * Math.PI * 2, Math.sin(t * 1.1) * 0.07);
        it.watch(look);
        it.update(dt);
      },
    };
  }

  /** The little that Viggo and Birthe need of the worlds they come from. */
  private get ctx(): Ctx {
    return { root: new THREE.Group(), mats: this.mats, animate: (fn: (dt: number, t: number) => void) => void this.clocks.push(fn) } as unknown as Ctx;
  }

  private viggo(): Neighbour {
    const it = new Viggo(this.ctx);
    it.awake = 0.8;
    const a = this.seat(it.root, 'viggo', 56.5, -0.1, 0.93);
    const y = it.root.position.y;
    let hop = 0;
    return {
      who: 'viggo', a, root: it.root,
      greet: () => void (hop = 1),
      update: (dt, look) => {
        // (he jumps, and the rest of him comes along a little later)
        hop = Math.max(0, hop - dt * 0.55);
        it.root.position.y = y + Math.abs(Math.sin(hop * Math.PI * 3)) * hop * 2.2;
        it.watch(look);
        it.update(dt);
      },
    };
  }

  private birthe(): Neighbour {
    const { mats } = this;
    // a hot spring: dark water, stones with snow on them, and a lot of steam
    const g = (this.pond = new THREE.Group());
    const middle = at(POND.a, POND.r);
    const water = new THREE.Mesh(
      new THREE.CircleGeometry(POND.size + 1.4, 48).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#0c4a58', roughness: 0.08, emissive: '#06323f', emissiveIntensity: 1 }),
    );
    water.position.copy(middle).setY(POND.level);
    const b = new Build();
    const rng = new Rng(8);
    const stone = lamplit(mats.get('stone', 1.6) as THREE.MeshStandardMaterial, 1.2);
    const n = 17;
    for (let i = 0; i < n; i++) {
      const v = (i / n) * Math.PI * 2 + rng.range(-0.08, 0.08);
      const x = middle.x + Math.sin(v) * (POND.size + 0.5);
      const z = middle.z + Math.cos(v) * (POND.size + 0.5);
      // (the ones in front are small, so that one can look over them)
      const near = THREE.MathUtils.smoothstep(POND.r - Math.hypot(x, z), -2, 5);
      const s = rng.range(0.85, 1.6) * (1 - near * 0.5);
      b.add(stone, boulder(rng, 2, 0.8), rng.chance(0.5) ? '#5d6480' : '#6d7390', [x, POND.level + 0.1, z], [rng.range(-0.3, 0.3), rng.range(0, 6), 0], [s * 1.15, s * 0.8, s]);
      b.add(stone, cushion(s * 0.95, s * 0.5, s * 0.85, { seed: i, rings: 3, seg: 12 }), '#cdd8f2', [x, POND.level + 0.16 + s * 0.44, z]);
    }
    b.into(g);
    this.smokes = new Smokes(Array.from({ length: 9 }, (_, i) => {
      const v = (i / 9) * Math.PI * 2;
      return { at: V(middle.x + Math.sin(v) * 4.6, POND.level, middle.z + Math.cos(v) * 4.6), rise: 6 + (i % 3) * 2, size: 5.5, life: 5 + (i % 4), n: 4, thick: 0.3, color: '#9fb0e6' };
    }), rng);
    g.add(water, this.smokes.mesh);
    this.root.add(g);

    const sea = { level: POND.level, lift: 0, at: () => POND.level, ring: (x: number, z: number, r: number, power: number) => ({ x, z, r, power }) } as unknown as Surf;
    const it = new Birthe(mats, sea, ground, mats.get('cloth', 0.5), quality.tier.density >= 0.6);
    it.awake = 0.75;
    const a = this.seat(it.root, 'birthe', POND.r, 0, 0.84);
    it.root.position.y = POND.level;
    this.root.add(it.splashes);
    const inner = it as unknown as { waveT: number; glee: number };
    return {
      who: 'birthe', a, root: it.root,
      greet: () => ((inner.waveT = 0), (inner.glee = 1)),
      update: (dt, look) => {
        it.watch(look);
        it.update(dt);
      },
    };
  }

  /** `a` = where the camera looks, `look` = what they look at. */
  update(dt: number, a: number | null, look: THREE.Vector3): void {
    this.t += dt;
    for (const c of this.clocks) c(dt, this.t);
    for (const n of this.list) {
      n.root.visible = a !== null && Math.abs(wrap(a - n.a)) < NEAR;
      if (n.root.visible) n.update(dt, look);
    }
    if (this.pond) this.pond.visible = a !== null && Math.abs(wrap(a - POND.a)) < NEAR;
    this.smokes?.update(this.t);
  }
}

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
