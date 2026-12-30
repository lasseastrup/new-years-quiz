import * as THREE from 'three';
import { BOARD2, type BigKind, type BoardDef } from '../../content/boards.ts';
import type { Mirror } from '../../engine/gfx/mirror.ts';
import { quality } from '../../engine/gfx/quality.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers, type GameState } from '../../engine/state.ts';
import { disposeObject } from '../../engine/textures.ts';
import type { World3D } from '../../engine/world.ts';
import { Toy } from '../../games/big/race-toy.ts';
import { Crowd } from '../../games/final/crowd.ts';
import { rehearse } from '../../games/final/rehearse.ts';
import { flameClock } from '../../games/worlds/fire.ts';
import { Crew, type Floor } from '../hall/crew.ts';
import { Beyond } from './beyond.ts';
import { Cursor, FieldBox } from './boxes.ts';
import { Ride } from './rides.ts';
import { bank, Gate, ice, places, steps, strings, Town } from './square.ts';
import { Bulbs, FairPaint, type Bulb } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  NYTÅRSTIVOLI, all of it: the ice, the town round it, the audience, the five
//  attractions and the fifteen glass boxes. It's the board of round 2.
//
//  It takes a moment to build, so it's done once, a piece at a time while
//  everybody has dessert – and in between, when there's a game on, it isn't
//  pulled down but only hidden. (It lives in the world itself and not in the
//  scene's `content`, which is thrown out each time.)
// ─────────────────────────────────────────────────────────────────────────────

/** The attractions stand on an arc round the camera, so that one sees them all from the front. */
const FAR = 36.8;
const STEP = 0.1222;
/** The middle of the top row, and how far it is down to the next. */
const TOP = 8.64;
const ROW = 2.62;
/** Groups of bulbs: one for each attraction, and then these. */
const STRINGS = 5;
const TOWN = 6;

/** The ice in front of the board. (Nobody's hat may cover a box.) */
const FLOOR: Floor = { size: 1.2, front: 5.6, near: 8.7, places: [-7.1, 0, 7.1], pull: 0.74, won: 6.6, rest: 4.4, home: [4.8, 6.2], out: 18, skates: true };

export interface Spot {
  x: number;
  z: number;
  yaw: number;
}

export class Fair {
  readonly root = new THREE.Group();
  readonly rides: Ride[] = [];
  readonly boxes = new Map<string, FieldBox>();
  /** Where each box belongs. */
  readonly homes = new Map<string, THREE.Vector3>();
  readonly cursor = new Cursor();
  readonly tier = quality.tier.name;
  ice!: Mirror;
  town!: Town;
  /** All the streets behind the houses. */
  private beyond!: Beyond;
  crowd!: Crowd;
  gate!: Gate;
  /** The family, on skates. */
  crew!: Crew;
  private looks = '';
  /** Light that follows what's going on: the box they point at, and somebody who is being looked at. */
  readonly beam = new THREE.PointLight('#ffffff', 0, 11, 1.4);
  readonly warm = new THREE.PointLight('#ffdcb0', 0, 26, 1.3);
  private readonly dust = new Dust();
  private bulbs!: Bulbs;
  private readonly masts = new FairPaint();
  /** How bright the lamps on the strings are, and those in the town (0–1). */
  strings = 1;
  lights = 1;
  /** Where the audience is looking. */
  readonly look = new THREE.Vector2(0, 0);
  private t = 0;

  constructor(
    private readonly world: World3D,
    private readonly state: GameState,
    private readonly def: BoardDef,
  ) {
    this.root.name = 'fair';
    this.root.visible = false;
    world.scene.add(this.root);
    // high and to the side: from straight ahead its gloss would white out what's in the boxes
    const key = new THREE.PointLight('#ffffff', 17, 55, 1.2);
    key.position.set(-11, 19, 9);
    const fill = new THREE.PointLight('#a66bff', 13, 45, 1.2);
    fill.position.set(11, 3, 11);
    this.warm.position.set(0, 7.5, 14.5);
    this.warm.intensity = 7;
    this.root.add(key, fill, this.beam, this.warm, this.dust.points);
  }

  /** Column `c` (0 = at the left): where it is and which way it looks. */
  spot(c: number): Spot {
    const a = (c - (this.def.categories.length - 1) / 2) * STEP;
    return { x: Math.sin(a) * FAR, z: FAR - Math.cos(a) * FAR, yaw: -a };
  }

  /** Builds it, a bit at a time: carry on until it's done. */
  *build(): Generator<void, void, void> {
    const { root, def } = this;
    this.ice = ice();
    // (what's in the air isn't worth drawing twice)
    this.ice.unmirrored.push(this.world.snow);
    root.add(this.ice.mesh, bank(), steps());
    yield;
    this.town = new Town();
    root.add(this.town.root);
    yield;
    // (from down here one sees none of it, except the tops)
    this.beyond = new Beyond(this.town);
    root.add(this.beyond.root);
    this.ice.unmirrored.push(this.beyond.root, this.world.spectacle.far);
    yield;
    this.crowd = new Crowd(places());
    this.crowd.lit = 0.16;
    this.crowd.base = 0.05;
    root.add(this.crowd.root);
    this.ice.unmirrored.push(this.crowd.root);
    yield;
    for (const [c, cat] of def.categories.entries()) {
      const at = this.spot(c);
      const r = new Ride(cat.fields[0].game as BigKind, c, at);
      this.rides.push(r);
      root.add(r.root);
      yield;
      for (const [k, f] of cat.fields.entries()) {
        const b = new FieldBox(f.game as BigKind, f.world!, def.values[k], cat.color);
        const home = new THREE.Vector3(at.x, TOP - k * ROW, at.z);
        b.mesh.position.copy(home);
        b.mesh.rotation.y = at.yaw;
        this.boxes.set(`${c}-${k}`, b);
        this.homes.set(`${c}-${k}`, home);
        root.add(b.mesh);
        yield;
      }
    }
    this.gate = new Gate();
    this.gate.root.visible = false;
    root.add(this.gate.root);
    yield;
    const t = new Toy();
    const last = this.rides[this.rides.length - 1].point(2.0, 12.4, 0.8);
    const hung = strings(t, [last.x, last.y, last.z]);
    const masts = new THREE.Mesh(t.done(), this.masts.mat);
    masts.name = 'masts';
    this.masts.on.value = 1;
    root.add(masts);
    const own = this.rides.map((r) => r.bulbs.map((b): Bulb => {
      const p = r.point(b.x, b.y, b.z);
      return { ...b, x: p.x, y: p.y, z: p.z };
    }));
    this.bulbs = new Bulbs([...own, hung, this.town.bulbs]);
    this.bulbs.run[TOWN] = 0.1;
    this.bulbs.run[STRINGS] = 0.25;
    root.add(this.bulbs.mesh, this.cursor.root);
    this.world.shadows(root);
    // (they're inside a box that casts its own)
    for (const b of this.boxes.values()) b.mesh.traverse((o) => o !== b.mesh && (o.castShadow = false));
    yield;
    this.newCrew();
    while (this.crew.grow()) yield;
    this.crew.spray = (at, vx, vz) => this.dust.spray(at, vx, vz);
  }

  private newCrew(): void {
    this.crew?.dispose();
    this.looks = looksOf(this.state);
    this.crew = new Crew(this.state, (o) => this.world.shadows(o), FLOOR);
    this.root.add(this.crew.root);
  }
  /** Somebody has got a new hat since the last time. */
  dress(): void {
    if (looksOf(this.state) === this.looks) return;
    this.newCrew();
    while (this.crew.grow());
    this.crew.spray = (at, vx, vz) => this.dust.spray(at, vx, vz);
  }

  /** Is it standing there? Then the forest and the cabins aren't: this is the middle of the town. */
  set visible(on: boolean) {
    this.root.visible = on;
    this.world.forest.visible = !on;
    this.world.cabins.visible = !on;
  }

  update(dt: number, beat: number): void {
    this.t += dt;
    flameClock(this.t);
    for (const r of this.rides) {
      r.update(dt, beat);
      this.bulbs.power[r.index] = r.power;
    }
    this.bulbs.power[STRINGS] = this.strings;
    this.bulbs.power[TOWN] = 0.85 * this.lights;
    this.masts.on.value = this.strings;
    this.town.light = this.lights;
    this.beyond.light = this.lights;
    this.beyond.update(dt);
    this.bulbs.update(dt);
    if (this.gate.root.visible) this.gate.lamps.update(dt);
    this.crowd.update(dt, beat, this.look.x, this.look.y);
    this.dust.update(dt);
  }

  dispose(): void {
    this.visible = false;
    this.root.removeFromParent();
    this.crew?.dispose();
    this.dust.dispose();
    for (const r of this.rides) r.dispose();
    for (const b of this.boxes.values()) b.dispose();
    this.cursor.dispose();
    this.bulbs?.dispose();
    this.masts.dispose();
    this.town?.dispose();
    this.beyond?.dispose();
    this.crowd?.dispose();
    this.gate?.dispose();
    this.ice?.dispose();
    disposeObject(this.root);
  }
}

const looksOf = (state: GameState): string => JSON.stringify(allMembers().map((m) => state.look(m.team, m.index)));

/** What the skates throw up when somebody brakes. */
class Dust {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly n = 360;
  private next = 0;
  private readonly at = new Float32Array(this.n * 3);
  private readonly v = new Float32Array(this.n * 3);
  private readonly born = new Float32Array(this.n).fill(-99);
  private t = 0;

  constructor() {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3));
    g.setAttribute('vel', new THREE.BufferAttribute(this.v, 3));
    g.setAttribute('born', new THREE.BufferAttribute(this.born, 1));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uPx: { value: 1080 } },
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec3 vel; attribute float born; uniform float uTime; uniform float uPx; varying float vA;
        void main() {
          float a = uTime - born; float life = 0.75 + 0.5 * fract(born * 91.7 + position.x * 7.3);
          vec3 p = position + vel * (1.0 - exp(-a * 2.6)) / 2.6; p.y = max(0.04, p.y - 3.4 * a * a);
          vA = a < 0.0 || a > life ? 0.0 : (1.0 - a / life);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          gl_PointSize = vA > 0.0 ? (0.05 + 0.16 * a) * uPx / max(0.5, -mv.z) : 0.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(vec3(0.85, 0.94, 1.1), vA * 0.75 * (1.0 - smoothstep(0.1, 0.5, r))); }',
    }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 3;
  }

  spray(at: THREE.Vector3, vx: number, vz: number): void {
    for (let i = 0; i < 26; i++) {
      const k = this.next++ % this.n;
      const f = 0.3 + Math.random() * 0.75;
      this.at.set([at.x + (Math.random() - 0.5) * 0.5, 0.06, at.z + (Math.random() - 0.5) * 0.4], k * 3);
      this.v.set([vx * f + (Math.random() - 0.5) * 2.2, 1.2 + Math.random() * 3.4, vz * f + (Math.random() - 0.5) * 2.2], k * 3);
      this.born[k] = this.t + Math.random() * 0.12;
    }
    for (const a of Object.values(this.points.geometry.attributes)) a.needsUpdate = true;
  }

  update(dt: number): void {
    this.t += dt;
    const u = this.points.material.uniforms;
    u.uTime.value = this.t;
    u.uPx.value = window.innerHeight * Math.min(2, window.devicePixelRatio);
  }

  dispose(): void {
    this.points.geometry.dispose();
    this.points.material.dispose();
  }
}

// ───────────────────────────── there's only one of it ─────────────────────────────

let fair: Fair | null = null;
let making: Generator<void, void, void> | null = null;

/** One more piece of it. False = it's all there. */
export function buildFair(show: Show): boolean {
  // (the graphics may have been turned up or down in the meantime)
  if (fair && !making && fair.tier !== quality.tier.name) dropFair();
  if (!fair) {
    fair = new Fair(show.stage.world, show.state, BOARD2);
    making = fair.build();
  }
  if (!making) return false;
  if (making.next().done) making = null;
  return making !== null;
}

/**
 * The world as it is in round 2, for as long as `what` takes, and afterwards as it
 * was. (Which shaders a thing needs depends on every lamp that's on, also on the
 * two that Kurt has: without them, everything would have to be made once more
 * when he arrives.)
 */
function asInRound2<T>(show: Show, what: () => T): T {
  const { forest, cabins } = show.stage.world;
  const kurt = show.kurt3d.root;
  const others = [kurt, forest, cabins];
  const was = others.map((o) => o.visible);
  fair!.visible = kurt.visible = true;
  try {
    return what();
  } finally {
    fair!.visible = false;
    others.forEach((o, i) => (o.visible = was[i]));
  }
}

/**
 * It's all there, but nobody has seen it yet: let the graphics card meet it while
 * something else is on the screen. (`still`: is that still the case?)
 */
export async function rehearseFair(show: Show, still: () => boolean): Promise<void> {
  const { world, renderer } = show.stage;
  const mine = fair;
  if (!mine || making) return;
  await asInRound2(show, () => show.stage.prepare(world.scene, world.camera));
  // (somebody may have come for it in the meantime)
  if (fair !== mine || mine.root.visible || !still()) return;
  asInRound2(show, () => rehearse(renderer, world.scene, mine.root, world.camera));
}

/** The KAOS package's things as well, one at a time. (They mirror the fair, so it has to be there meanwhile.) False = all done. */
export function warmKaos(show: Show): boolean {
  if (!fair || making || fair.root.visible) return false;
  return asInRound2(show, () => show.stage.world.spectacle.warm());
}

/** Here it is. (What hasn't been built yet is built now.) */
export function takeFair(show: Show): Fair {
  while (buildFair(show));
  fair!.dress();
  fair!.visible = true;
  return fair!;
}

/** It isn't needed right now. */
export function hideFair(): void {
  if (fair) fair.visible = false;
}

/** The round is over: down with it. */
export function dropFair(): void {
  fair?.dispose();
  fair = making = null;
}
