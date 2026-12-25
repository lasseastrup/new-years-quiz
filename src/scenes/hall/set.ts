import * as THREE from 'three';
import { BOARD1 } from '../../content/boards.ts';
import { enableShadows, skyEnvironment, SunShadow } from '../../engine/gfx/light.ts';
import { disposeObject } from '../../engine/textures.ts';
import type { ArcadeView } from '../../games/arcade/view.ts';
import { ARC, Decor, type Glow } from './decor.ts';
import { CAB, Machine, Parts } from './machine.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURTS SPILLEHAL: the set that the opening and round 1 share. Five giant
//  machines in a slight arc, one for each of the round's games, and a hall
//  around them that's dressed for the last night of the year.
//
//  Everything stands on y = 0. The fronts of the machines are at about z = −6
//  and look towards +z; the floor in front of them (|x| < 14, −3 < z < 9) is
//  empty: that's where people are.
// ─────────────────────────────────────────────────────────────────────────────

export type { Machine } from './machine.ts';

/** From one machine to the next. */
const GAP = 5.35;
/** The key light when the hall is dark, and when it's lit. */
const DUSK = new THREE.Color('#ffc890');
const DAY = new THREE.Color('#fff2e2');

export class GameHall {
  readonly root = new THREE.Group();
  /** One for each category, from left to right. */
  readonly machines: readonly Machine[];
  readonly decor: Decor;
  readonly sun = new THREE.DirectionalLight('#ffffff');
  private readonly sky = new THREE.HemisphereLight('#cfd6ff', '#5a3a78');
  readonly shadow: SunShadow;
  private readonly parts = new Parts();
  private readonly env: { dispose(): void };
  private readonly glows: Glow[];
  /** Two lamps of the machines' own colour: they follow whatever is important. */
  private readonly near = [0, 1].map(() => new THREE.PointLight('#ffffff', 0, 22, 1.6));
  /** … and what they should be like. */
  private readonly nearTo = [-6, 6].map((x) => ({ at: new THREE.Vector3(x, 5, 0), color: new THREE.Color('#ffffff'), power: 0 }));
  /** How far on the lights are, and how far on they should be. */
  private level = 0;
  private want = 0;
  private turn = 0;

  constructor(
    private readonly view: ArcadeView,
    renderer: THREE.WebGLRenderer,
    o: { covered?: boolean } = {},
  ) {
    const { scene, pipe } = view;
    scene.add(this.root);
    pipe.clearColor.set('#070412');
    pipe.bloom.strict = 1;
    pipe.setBloom([0.5, 0.5, 1.16]);
    pipe.setGrade({ saturation: 1.06, vignette: 0.3 });
    scene.fog = new THREE.Fog('#0d0622', 34, 92);
    const env = skyEnvironment(renderer, {
      top: '#241a58',
      horizon: '#41235f',
      ground: '#120a24',
      lamps: [
        { dir: [0.1, 1, 0.35], color: '#fff0dc', strength: 8, size: 0.4 },
        { dir: [-1, 0.45, 0.25], color: '#ff3d9a', strength: 6, size: 0.4 },
        { dir: [1, 0.45, 0.25], color: '#2bd4ff', strength: 6, size: 0.4 },
        { dir: [-0.45, 0.6, 1], color: '#ffd9a8', strength: 5, size: 0.34 },
        { dir: [0.6, 0.3, 1], color: '#8a5cff', strength: 4, size: 0.4 },
      ],
    });
    this.env = env;
    scene.environment = env.texture;

    this.root.add(this.sun, this.sun.target, this.sky, ...this.near);
    this.shadow = new SunShadow(this.sun, new THREE.Vector3(-0.42, 1, 0.8), { range: 19, softness: 3, strength: 0.82, depth: 60 });
    this.shadow.focus(new THREE.Vector3(0, 3, 0));

    const mid = (BOARD1.categories.length - 1) / 2;
    this.machines = BOARD1.categories.map((cat, i) => {
      const m = new Machine(this.parts, i, cat, BOARD1.values);
      const a = ((i - mid) * GAP) / ARC.r;
      m.root.position.set(Math.sin(a) * ARC.r, 0, ARC.z - Math.cos(a) * ARC.r);
      m.root.rotation.y = -a;
      this.root.add(m.root);
      return m;
    });
    this.glows = this.machines.map((m) => {
      const p = m.point(0, 0, CAB.nose + 1.1);
      return { x: p.x, z: p.z, color: m.color.clone(), power: 0 };
    });
    this.decor = new Decor(this.parts.mats, this.glows);
    this.root.add(this.decor.root);
    // (what nobody can see from where the machines are needn't throw shadows on them)
    enableShadows(this.decor.root, { cast: false });
    for (const m of this.machines) enableShadows(m.root);

    this.covered = o.covered ?? false;
    this.want = this.level = this.covered ? 0 : 1;
    this.update(0);
  }

  /** 0 = nearly dark, 1 = everything is on. It glides there by itself. */
  get lights(): number {
    return this.want;
  }
  set lights(k: number) {
    this.want = k;
  }
  /** … at once. */
  set lit(k: number) {
    this.want = this.level = k;
  }

  /** All the sheets on, or all of them off (and then the machines are on, too). */
  get covered(): boolean {
    return this.machines.some((m) => m.covered);
  }
  set covered(on: boolean) {
    for (const m of this.machines) {
      m.covered = on;
      m.on = !on;
      if (!on) m.power = 1;
    }
    // somebody was here before midnight and couldn't wait
    if (on && !this.hat) this.machines[3]?.crown((this.hat = this.decor.partyHat()));
  }
  private hat: THREE.Object3D | null = null;

  /** Off with the sheet on machine `i`, and on with its lights. */
  unveil(i: number): Promise<void> {
    return this.machines[i]?.unveil() ?? Promise.resolve();
  }

  /** Things that are to throw shadows and catch them. */
  shadows(o: THREE.Object3D): void {
    enableShadows(o);
  }

  /** One of the two small lamps (0 or 1): where it hangs, its colour, and how strong it is. (`softly`: it isn't there at once.) */
  lamp(i: 0 | 1, at: THREE.Vector3, color: THREE.ColorRepresentation, power: number, softly = false): void {
    const to = this.nearTo[i];
    to.at.copy(at);
    to.color.set(color);
    to.power = power;
    if (softly) return;
    this.near[i].color.copy(to.color);
    this.near[i].intensity = power;
  }

  update(dt: number): void {
    const go = Math.sign(this.want - this.level) * Math.min(Math.abs(this.want - this.level), dt / 1.7);
    this.level += go;
    const k = this.level;
    this.sun.color.copy(DUSK).lerp(DAY, k);
    this.sun.intensity = 0.85 + 1.25 * k;
    this.sky.intensity = 0.2 + 0.4 * k;
    this.view.scene.environmentIntensity = 0.2 + 0.38 * k;
    const soon = 1 - Math.exp(-dt * 4);
    this.near.forEach((l, i) => {
      const to = this.nearTo[i];
      l.position.lerp(to.at, soon);
      l.color.lerp(to.color, soon);
      l.intensity += (to.power - l.intensity) * soon;
    });
    for (const m of this.machines) m.update(dt);
    // one new picture on one screen at a time: ten a second for each is plenty
    if (dt > 0) {
      const n = this.machines.length;
      for (let i = 0; i < n; i++) {
        const m = this.machines[(this.turn + i) % n];
        if (m.age < 0.095) continue;
        m.paint();
        this.turn = (this.turn + i + 1) % n;
        break;
      }
    }
    this.glows.forEach((g, i) => (g.power = this.machines[i].shine));
    this.decor.update(dt, k);
  }

  dispose(): void {
    this.shadow.dispose();
    this.env.dispose();
    this.decor.dispose();
    for (const m of this.machines) m.dispose();
    this.root.removeFromParent();
    disposeObject(this.root);
    this.parts.linen.dispose();
  }
}
