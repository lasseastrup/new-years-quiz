import * as THREE from 'three';
import type { Show } from '../engine/show.ts';
import { clamp, ease, el, rand } from '../engine/util.ts';
import { Bag, ring, taper, type V3 } from '../figures/shapes.ts';
import { box } from '../games/worlds/kit.ts';
import { EDGE, Glass, HIGH } from './glass.ts';
import { Goo } from './goo.ts';
import { Throws } from './throw.ts';
import { Confetti, Frost, MirrorBall, Rockets, Storm } from './weather.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  EVERYTHING IN FRONT OF THE TV that's three-dimensional: the glass, and what
//  can be thrown at it, freeze on it, snow in front of it or be wiped off it.
//  It's made when the phone connects, so the first snowball is ready to fly.
// ─────────────────────────────────────────────────────────────────────────────

/** Whatever lives in the glass: told about the time, and asked whether it's there. */
export interface Tenant {
  readonly busy: boolean;
  update(dt: number, beat: number): void;
}

export class Front {
  readonly glass: Glass;
  /** Between the TV and what's in front of it: turns the show's lights down. */
  readonly shade = el('div', 'magi-shade');
  readonly goo = new Goo();
  readonly throws: Throws;
  readonly confetti: Confetti;
  readonly storm: Storm;
  readonly frost: Frost;
  readonly ball: MirrorBall;
  readonly rockets: Rockets;
  readonly wiper: Wiper;
  /** Those who move in later (Kurt, the cat …). */
  readonly tenants = new Set<Tenant>();
  private drift = 0;

  /** `under`: the layer it lies on top of. */
  constructor(
    show: Show,
    under: HTMLElement,
    shake: (amount: number) => void,
  ) {
    const { audio } = show;
    this.glass = new Glass(show.stage);
    under.after(this.shade, this.glass.canvas);
    this.glass.scene.add(this.goo.mesh);
    this.throws = new Throws(this.glass, this.goo, { play: (n, o) => audio.play(n, o), shake });
    this.confetti = new Confetti(this.glass);
    this.storm = new Storm(this.glass);
    this.frost = new Frost(this.glass);
    this.ball = new MirrorBall(this.glass);
    this.rockets = new Rockets(this.glass);
    this.rockets.onSound = (name, vol, delay) => audio.play(name, { vol: vol * 0.7, delay, pitch: rand(0.95, 1.25) });
    this.wiper = new Wiper(this.glass);
  }

  /** Get every shader ready, a little at a time. */
  async warm(): Promise<void> {
    await this.throws.prepare();
    await this.glass.prepare(this.glass.scene);
  }

  update(dt: number, beat: number): void {
    const { goo, throws, storm } = this;
    const all: Tenant[] = [goo, throws, this.confetti, storm, this.frost, this.ball, this.rockets, this.wiper, ...this.tenants];
    if (!all.some((t) => t.busy)) {
      this.glass.use(this, false);
      return;
    }
    this.glass.use(this, true);
    if (storm.level > 0.35) {
      // a drift grows along the lower edge
      this.drift -= dt * storm.level;
      if (this.drift < 0) {
        this.drift = 0.07;
        goo.heap(rand(-EDGE.x - 0.5, EDGE.x + 0.5));
      }
    }
    for (const t of all) t.update(dt, beat);
  }

  draw(): void {
    if (!this.glass.inUse) return;
    this.goo.render(this.glass.renderer);
    this.glass.draw();
  }

  /** Is there anything to wipe off? */
  get dirty(): boolean {
    return this.goo.busy || this.throws.busy || this.frost.busy;
  }

  clear(): void {
    this.goo.clear();
    this.throws.clear();
    this.confetti.clear();
    this.storm.want = this.frost.want = this.ball.want = 0;
  }
}

/** Somebody with a very large squeegee. */
export class Wiper implements Tenant {
  private readonly root = new THREE.Group();
  private t = -1;
  private readonly secs = 1.15;
  private squeaks = 0;
  /** Told how far it has come (units from the middle of the picture), and when it's done. */
  onSweep: (x: number, done: boolean) => void = () => {};
  onSqueak: (n: number) => void = () => {};

  constructor(glass: Glass) {
    const bag = new Bag();
    // the rubber, its rail (long enough for a screen of any shape), and the handle that comes from somebody in the sofa
    bag.add(box(0.12, HIGH + 4.9, 0.46, 0.05), '#15171c', [0, 0, 0.26]);
    bag.add(box(0.34, HIGH + 5, 0.26, 0.1), '#dfe5ee', [0, 0, 0.56], [0, 0, 0], 1, 'metal');
    bag.add(box(1.05, 1.9, 0.5, 0.2), '#ffc928', [0.12, -1.2, 0.82]);
    // (it leaves the picture at the bottom, towards whoever is holding it)
    const stick: V3[] = [[0.12, -1.3, 0.7], [0.75, -2.9, 1.75], [1.9, -5.9, 3.5], [3.3, -9.6, 5.9]];
    bag.add(taper(stick, [0.3, 0.23, 0.22, 0.22], 18, 24), '#e8474c');
    bag.add(taper([[1.35, -4.5, 2.65], [1.9, -5.9, 3.5], [3.4, -9.8, 6]], [0.27, 0.35, 0.33], 18, 14), '#2b2f3a');
    bag.add(ring(0.33, 0.09, 24, 10), '#ffc928', [0.42, -2.1, 1.35], [1.0, 0.4, 0]);
    const mats = {
      cloth: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
      metal: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.22, metalness: 0.9, envMapIntensity: 2.4 }),
    };
    for (const m of bag.build((k) => (k === 'metal' ? mats.metal : mats.cloth))) {
      m.castShadow = true;
      this.root.add(m);
    }
    this.root.visible = false;
    glass.scene.add(this.root);
  }

  get busy(): boolean {
    return this.t >= 0;
  }
  start(): void {
    if (this.busy) return;
    this.t = 0;
    this.squeaks = 0;
  }

  update(dt: number): void {
    if (this.t < 0) return;
    this.t += dt;
    const k = clamp(this.t / this.secs);
    const x = -EDGE.x - 2 + (2 * EDGE.x + 5.5) * ease.inOutSine(k);
    this.root.visible = true;
    this.root.position.set(x, Math.sin(k * 9) * 0.12, 0);
    this.root.rotation.z = -0.05 + Math.sin(k * 7) * 0.025;
    if (this.squeaks < 2 && k > [0.16, 0.56][this.squeaks]) this.onSqueak(this.squeaks++);
    this.onSweep(x, k >= 1);
    if (k >= 1) {
      this.t = -1;
      this.root.visible = false;
    }
  }
}
