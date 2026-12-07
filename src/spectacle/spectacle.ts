import * as THREE from 'three';
import type { World3D } from '../engine/world.ts';
import { BOARD2_UPGRADES } from '../content/upgrades.ts';
import { LOOK, type Effect, type SpecCtx } from './types.ts';
import { aurora, blackHole, galaxy, giantMoon, meteors, planets, shootingStars, skyDial, warp } from './sky.ts';
import { balloons, confettiSnow, crystalSparkles, discoBall, lasers, neonFloor, portals } from './party.ts';
import { dragon, giantKurt, spaceWhales } from './creatures.ts';

/** An upgrade that only turns knobs (handled below, or by the board itself). */
const knob = (id: string, look: Effect['look']): Effect => ({ id, look, build: () => null, update() {} });

/** Every KAOS upgrade, in the order of BOARD2_UPGRADES. */
function registry(): Effect[] {
  return [
    aurora(),
    shootingStars(),
    knob('fireworks', LOOK.sky), // the world launches more rockets
    lasers(),
    giantMoon(),
    discoBall(),
    knob('rainbow', LOOK.board), // the board colours its cubes
    confettiSnow(),
    knob('city', { pos: [0, 10, 40], target: [0, 40, -500] }), // the skyline dances (below)
    planets(),
    skyDial('nebula', 'uNebula', LOOK.high),
    balloons(),
    neonFloor(),
    spaceWhales(),
    portals(),
    giantKurt(),
    meteors(),
    galaxy(),
    dragon(),
    crystalSparkles(),
    knob('float', LOOK.wide), // snow, buildings, balloons and cubes lose their weight
    blackHole(),
    warp(),
    skyDial('rainbowsky', 'uRainbow', LOOK.high),
    knob('max', LOOK.wide), // more bloom, more rockets, faster everything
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
 * The KAOS-PAKKE of round 2: 25 effects that pile up in the 3D world, one per
 * picked field. They live in the world (not in a scene), are built the first
 * time they're needed and glide in and out smoothly.
 */
export class Spectacle {
  readonly root = new THREE.Group();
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
  private cityLive = false;
  private cityParts: { p: THREE.Vector3; q: THREE.Quaternion; s: THREE.Vector3 }[] = [];
  private readonly tmp = {
    m: new THREE.Matrix4(),
    p: new THREE.Vector3(),
    q: new THREE.Quaternion(),
    s: new THREE.Vector3(),
    e: new THREE.Euler(),
    tq: new THREE.Quaternion(),
    c: new THREE.Color(),
  };

  constructor(private world: World3D) {
    this.root.name = 'kaos';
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

  /** How far an effect has faded in (0–1). */
  amount(id: string): number {
    return this.slots.get(id)?.amount ?? 0;
  }

  look(id: string): Effect['look'] | undefined {
    return this.slots.get(id)?.e.look;
  }

  /** Is anything switched on (or still fading out)? */
  get busy(): boolean {
    for (const s of this.slots.values()) if (s.target > 0 || s.amount > 0) return true;
    return false;
  }

  /** Everything off at once (for scenes that don't want the KAOS). */
  clear(): void {
    if (!this.busy && !this.bloomLive && !this.cityLive) return;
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

  // ── internals ──

  private build(s: Slot): void {
    s.built = true;
    try {
      const obj = s.e.build(this.ctx);
      if (obj) {
        obj.visible = false;
        this.root.add(obj);
        s.obj = obj;
      }
    } catch (err) {
      console.error(`KAOS: could not build ${s.e.id}`, err);
    }
  }

  /** An environment map of the night, for the shiny things (made once). */
  env(): THREE.Texture {
    if (!this.envTarget) {
      const pm = new THREE.PMREMGenerator(this.world.renderer);
      const hide = [this.world.content, this.root, this.world.snow].filter((o) => o.visible);
      for (const o of hide) o.visible = false;
      try {
        this.envTarget = pm.fromScene(this.world.scene, 0, 1, 3000, { position: new THREE.Vector3(0, 14, 0) });
      } finally {
        for (const o of hide) o.visible = true;
        pm.dispose();
      }
    }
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
    this.world.renderer.compileAsync(this.world.scene, this.world.camera).catch(() => {});
    for (const o of shown) o.visible = false;
  }

  update(dt: number): void {
    const c = this.ctx;
    c.time += dt;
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

  /** The upgrades that change the world itself instead of adding things to it. */
  private knobs(): void {
    const w = this.world;
    const max = this.amount('max');
    w.extraFireworks = this.amount('fireworks') * 1.1 + max * 2;
    w.snowGravity = 1 - 2 * this.amount('float');
    // the more that's on, the less each big glow may shine (and the less bloom), or it all turns white
    let crowd = 0;
    for (const s of this.slots.values()) crowd += s.amount;
    crowd /= this.slots.size;
    this.crowd = crowd;
    this.ctx.glow = 1 - 0.4 * crowd;
    if (crowd > 0 || this.bloomLive) {
      const b = w.bloom;
      if (!this.bloomLive) this.bloomBase = { strength: b.strength, threshold: b.threshold };
      // only the really hot things may glow when it's crowded, or the bloom
      // smears all the layers into a milky haze. ALT PÅ MAX: it pumps with the beat
      b.strength = this.bloomBase.strength * (1 - 0.25 * crowd) + 0.22 * max * this.ctx.beat;
      b.threshold = this.bloomBase.threshold + 0.5 * crowd;
      this.bloomLive = crowd > 0;
    }
    this.cityDance(this.amount('city'), this.amount('float'));
  }

  /** The skyline bounces to the beat in disco colours, and floats away without gravity. */
  private cityDance(dance: number, float: number): void {
    const on = dance > 0 || float > 0;
    if (!on && !this.cityLive) return;
    this.cityLive = on;
    const { mesh, base } = this.world.city;
    const { m, p, q, s, e, tq, c } = this.tmp;
    if (!this.cityParts.length) {
      this.cityParts = base.map((b) => {
        const part = { p: new THREE.Vector3(), q: new THREE.Quaternion(), s: new THREE.Vector3() };
        b.decompose(part.p, part.q, part.s);
        return part;
      });
      // tint the lit windows with the per-building colour
      mesh.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(base.length * 3).fill(1), 3);
      mesh.material.onBeforeCompile = (sh) => {
        sh.fragmentShader = sh.fragmentShader.replace(
          '#include <emissivemap_fragment>',
          '#include <emissivemap_fragment>\n#ifdef USE_COLOR\n  totalEmissiveRadiance *= vColor.rgb;\n#endif',
        );
      };
      mesh.material.needsUpdate = true;
    }
    const t = this.ctx.time;
    const beat = this.ctx.beat;
    const white = new THREE.Color(1, 1, 1);
    this.cityParts.forEach((part, i) => {
      const ph = i * 1.7;
      p.copy(part.p);
      q.copy(part.q);
      s.copy(part.s);
      // a bouncing wave across the skyline
      const wave = 0.5 + 0.5 * Math.sin(p.x * 0.012 - t * 3);
      s.y *= 1 + dance * (beat * 0.32 * (0.4 + wave) + 0.07 * Math.sin(t * 2.2 + ph));
      // weightless: up, up and away, tumbling slowly
      p.y += float * (22 + 34 * (0.5 + 0.5 * Math.sin(t * 0.4 + ph)));
      e.set(Math.sin(t * 0.5 + ph) * 0.16 * float, 0, Math.cos(t * 0.37 + ph) * 0.16 * float);
      q.multiply(tq.setFromEuler(e));
      m.compose(p, q, s);
      mesh.setMatrixAt(i, m);
      c.setHSL((i * 0.137 + t * 0.12) % 1, 1, 0.6, THREE.SRGBColorSpace).multiplyScalar(1.4).lerp(white, 1 - dance);
      c.multiplyScalar(1 + dance * beat * 1.1);
      mesh.setColorAt(i, c);
    });
    mesh.instanceMatrix.needsUpdate = true;
    if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
    mesh.computeBoundingSphere();
  }
}
