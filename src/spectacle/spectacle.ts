import * as THREE from 'three';
import { compileScene } from '../engine/gfx/pipeline.ts';
import { keep } from '../engine/gfx/revive.ts';
import type { World3D } from '../engine/world.ts';
import { BOARD2_UPGRADES } from '../content/upgrades.ts';
import type { Effect, SpecCtx } from './types.ts';
import { discoBall, giantMoon } from './sky.ts';
import { butler } from './butler.ts';
import { dragon, flyingCod, giantKurt } from './creatures.ts';
import { tableBomb } from './bomb.ts';
import { kransekage, train } from './cake.ts';
import { champagne, chairs, glassTower, iceCubes } from './props.ts';
import { clockTower, numberBalloons, ufo } from './landmarks.ts';
import { giantRocket } from './rocket.ts';
import { ferrisWheel } from './wheel.ts';

/** Every KAOS upgrade, in the order of BOARD2_UPGRADES. */
function registry(): Effect[] {
  return [
    tableBomb(),
    kransekage(),
    train(),
    chairs(),
    numberBalloons(),
    ferrisWheel(),
    flyingCod(),
    glassTower(),
    champagne(),
    iceCubes(),
    giantMoon(),
    butler(),
    clockTower(),
    ufo(),
    dragon(),
    discoBall(),
    giantKurt(),
    giantRocket(),
  ];
}

interface Slot {
  e: Effect;
  obj: THREE.Object3D | null;
  built: boolean;
  amount: number;
  target: number;
  /** Updated last frame (so it gets one more update when it reaches 0). */
  live: boolean;
}

/** Fade-in and fade-out speed (per second). */
const RISE = 0.45;
const FALL = 0.6;

/**
 * The KAOS-PAKKE of round 2: one thing (or creature, or machine …) more in the 3D
 * world for every field played. They live in the world (not in a scene), are
 * built the first time they're needed and glide in and out smoothly.
 */
export class Spectacle {
  readonly root = new THREE.Group();
  /** Those of them that stand behind the houses. */
  readonly far = new THREE.Group();
  /** The beat of the music, 1 on the beat → 0 (the show connects it). */
  beatSource: () => number = () => 0;
  /** The 3D Kurt (the show connects it; the giant hologram copies it). */
  kurtSource: () => THREE.Object3D | null = () => null;

  private slots = new Map<string, Slot>();
  private ctx: SpecCtx;
  private envTarget: THREE.WebGLRenderTarget | null = null;
  private warmQueue: Slot[] = [];
  /**
   * How much is on, 0–1. The bloom gets pickier as it rises, so things that
   * must stay glowing (the board) turn their own light up a little with it.
   */
  crowd = 0;
  private bufSize = new THREE.Vector2();
  private bloomBase = { strength: 0, threshold: 0 };
  private bloomLive = false;

  constructor(private world: World3D) {
    this.root.name = 'kaos';
    this.root.add(this.far);
    world.scene.add(this.root);
    for (const e of registry()) this.slots.set(e.id, { e, obj: null, built: false, amount: 0, target: 0, live: false });
    if (import.meta.env.DEV) {
      const ids = BOARD2_UPGRADES.map((u) => u.id).join();
      const mine = [...this.slots.keys()].join();
      if (ids !== mine) console.warn('KAOS: effects and BOARD2_UPGRADES are out of step', { ids, mine });
    }
    this.ctx = {
      world,
      camera: world.camera,
      time: 0,
      beat: 0,
      glow: 1,
      pixelScale: 1,
      env: () => this.env(),
      kurt: () => this.kurtSource(),
      amount: (id) => this.amount(id),
    };
  }

  // ── control ──

  /** Exactly these effects on, the rest off. `instant` skips the fade. */
  setActive(ids: readonly string[], instant = false): void {
    const on = new Set(ids);
    for (const s of this.slots.values()) {
      s.target = on.has(s.e.id) ? 1 : 0;
      if (s.target && !s.built) this.build(s);
      if (instant) s.amount = s.target;
    }
  }

  /** Switch one effect on (it fades in). Returns it, for its camera `look`. */
  install(id: string): Effect | undefined {
    const s = this.slots.get(id);
    if (!s) return undefined;
    s.target = 1;
    if (!s.built) this.build(s);
    return s.e;
  }

  /** Everything that's switched on. */
  get active(): string[] {
    return [...this.slots.values()].filter((s) => s.target > 0).map((s) => s.e.id);
  }

  /** How far an effect has faded in (0–1). */
  amount(id: string): number {
    return this.slots.get(id)?.amount ?? 0;
  }

  look(id: string): Effect['look'] | undefined {
    return this.slots.get(id)?.e.look;
  }

  /** Ask an effect for its big moment (the giant rocket's 'launch'). */
  act(id: string, what: string): void {
    const s = this.slots.get(id);
    if (s?.built && s.amount > 0) s.e.act?.(what);
  }

  /** Is anything switched on (or still fading out)? */
  get busy(): boolean {
    for (const s of this.slots.values()) if (s.target > 0 || s.amount > 0) return true;
    return false;
  }

  /** Everything off at once (for scenes that don't want the KAOS). */
  clear(): void {
    if (!this.busy && !this.bloomLive) return;
    for (const s of this.slots.values()) {
      s.target = 0;
      s.amount = 0;
    }
    this.update(0);
  }

  /**
   * Build all the effects a little at a time (one per frame) and compile
   * their shaders, so the installs later don't stutter.
   */
  prewarm(): void {
    this.warmQueue = [...this.slots.values()].filter((s) => !s.built);
  }

  /** One more of them right now, for whoever has time before round 2 begins. False = that was all, and the shaders are on their way. */
  warm(): boolean {
    const s = [...this.slots.values()].find((q) => !q.built);
    if (s) {
      this.build(s);
      return true;
    }
    this.compileAll();
    return false;
  }

  // ── internals ──

  private build(s: Slot): void {
    s.built = true;
    try {
      const obj = s.e.build(this.ctx);
      if (obj) {
        obj.visible = false;
        (s.e.far ? this.far : this.root).add(obj);
        s.obj = obj;
      }
    } catch (err) {
      console.error(`KAOS: could not build ${s.e.id}`, err);
    }
  }

  /** An environment map of the night, for the shiny things (made once). */
  env(): THREE.Texture {
    this.envTarget ??= keep(this.world.renderer, () => {
      const pm = new THREE.PMREMGenerator(this.world.renderer);
      const hide = [this.world.content, this.root, this.world.snow].filter((o) => o.visible);
      for (const o of hide) o.visible = false;
      try {
        return pm.fromScene(this.world.scene, 0, 1, 3000, { position: new THREE.Vector3(0, 14, 0) });
      } finally {
        for (const o of hide) o.visible = true;
        pm.dispose();
      }
    });
    return this.envTarget.texture;
  }

  /** Compile every effect's shaders without drawing anything. */
  private compileAll(): void {
    const shown: THREE.Object3D[] = [];
    for (const s of this.slots.values()) {
      if (s.obj && !s.obj.visible) {
        s.obj.visible = true;
        shown.push(s.obj);
      }
    }
    // compileAsync starts all the compiles right away (in parallel where the GPU driver can)
    compileScene(this.world.renderer, this.world.scene, this.world.camera).catch(() => {});
    for (const o of shown) o.visible = false;
  }

  /** `back` = how far time has gone backwards. (Only what follows the clock goes back with it; the rest stands still.) */
  update(dt: number, back = 0): void {
    const c = this.ctx;
    c.time += dt - back;
    c.beat = this.beatSource();
    c.pixelScale = this.world.renderer.getDrawingBufferSize(this.bufSize).y / 1080;

    if (this.warmQueue.length) {
      this.build(this.warmQueue.shift()!);
      if (!this.warmQueue.length) this.compileAll();
    }

    for (const s of this.slots.values()) {
      if (s.amount !== s.target) {
        s.amount = s.target > s.amount ? Math.min(s.target, s.amount + dt * RISE) : Math.max(s.target, s.amount - dt * FALL);
      }
      if (s.obj) s.obj.visible = s.amount > 0.001;
      if (s.amount > 0 || s.live) {
        s.e.update(dt, s.amount, c);
        s.live = s.amount > 0;
      }
    }
    this.knobs();
  }

  /**
   * The more that's on, the less each big glow may shine (and the less bloom),
   * so the night stays a night and the board stays easy to read.
   */
  private knobs(): void {
    const w = this.world;
    let crowd = 0;
    for (const s of this.slots.values()) crowd += s.amount;
    crowd /= this.slots.size;
    this.crowd = crowd;
    this.ctx.glow = 1 - 0.4 * crowd;
    if (crowd > 0 || this.bloomLive) {
      const b = w.bloom;
      if (!this.bloomLive) this.bloomBase = { strength: b.strength, threshold: b.threshold };
      b.strength = this.bloomBase.strength * (1 - 0.2 * crowd);
      b.threshold = this.bloomBase.threshold + 0.3 * crowd;
      this.bloomLive = crowd > 0;
    }
  }
}
