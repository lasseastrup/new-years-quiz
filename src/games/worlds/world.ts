import * as THREE from 'three';
import type { WorldId } from '../../content/boards.ts';
import { SunShadow, enableShadows, skyEnvironment } from '../../engine/gfx/light.ts';
import type { Pipeline } from '../../engine/gfx/pipeline.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { windTime } from '../../engine/gfx/surface.ts';
import { disposeObject } from '../../engine/textures.ts';
import { Rng, Scatter, type Placement } from '../kit.ts';
import { HAV } from './hav.ts';
import { Mats, type Ctx, type Hero, type Theme, type WorldDef } from './kit.ts';
import { MAANE } from './maane.ts';
import type { Resident } from './resident.ts';
import { Sky } from './sky.ts';
import { SLIK } from './slik.ts';
import { SKOV } from './skov.ts';
import { STUE } from './stue.ts';
import { Water } from './water.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The five worlds of round 2 – Stuen, Slikland, Skoven, Havet and Månen –
//  built from code: sky, ground, light, water, scenery and an inhabitant.
//  Some games drive through them, others play on a court in the middle.
// ─────────────────────────────────────────────────────────────────────────────

export const WORLDS: Record<WorldId, WorldDef> = { stue: STUE, slik: SLIK, skov: SKOV, hav: HAV, maane: MAANE };

export interface WorldOpts {
  renderer: THREE.WebGLRenderer;
  seed: number;
  /** Half-size of the playable/decorated area. */
  extent: number;
  /** May a prop of radius r stand at (x, z)? */
  free: (x: number, z: number, r: number) => boolean;
  /** Final ground height, given the world's own `base` height (the race flattens it under the track). */
  ground?: (x: number, z: number, base: number) => number;
  /** Special landmarks at fixed places (sofa, lighthouse, rocket …). */
  heroes?: Hero[];
  /** Turn the sky and the sun (degrees), so the light falls well on a court. */
  turn?: number;
  /** A court with a set around it, rather than a landscape to travel in. */
  stage?: boolean;
  /** Half the width that gets shadows. */
  shadows?: number;
}

export interface World {
  theme: Theme;
  root: THREE.Group;
  mats: Mats;
  heightAt(x: number, z: number): number;
  update(dt: number): void;
  /** Call before rendering with each camera (the sky follows the camera). */
  beforeRender(cam: THREE.Camera): void;
  /** Give a scene and its picture this world's light and colours. */
  shine(scene: THREE.Scene, pipe: Pipeline): void;
  /** Real shadows: move the focus when the action moves. */
  shadow: SunShadow;
  sunDir: THREE.Vector3;
  /** Solid round obstacles (x, z, r) – for walking around. */
  solids: { x: number; z: number; r: number; h: number }[];
  /** Interesting places next to scenery (hiding spots). */
  spots: THREE.Vector3[];
  /** Point lights etc. that the game may want to dim. */
  lights: THREE.Light[];
  water: Water | null;
  sky: Sky;
  resident: Resident | null;
  dispose(): void;
}

export function dirOf(az: number, el: number): THREE.Vector3 {
  const a = THREE.MathUtils.degToRad(az);
  const e = THREE.MathUtils.degToRad(el);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
}

/** Build a whole world. Nothing is added to a scene – add `root` yourself. */
export function makeWorld(id: WorldId, o: WorldOpts): World {
  const def = WORLDS[id];
  const theme = o.stage ? def.theme : { ...def.theme, ...def.land };
  const rng = new Rng(o.seed);
  const root = new THREE.Group();
  root.name = `world-${id}`;
  const animators: ((dt: number, t: number) => void)[] = [];
  const solids: World['solids'] = [];
  const spots: THREE.Vector3[] = [];
  const lights: THREE.Light[] = [];
  const mats = new Mats(id === 'skov' ? 1 : 0, id === 'stue' ? '#ffdcb0' : '#cfe0ff');
  let resident: Resident | null = null;

  const craters: Ctx['craters'] = [];
  if (id === 'maane') {
    for (let i = 0; i < 46; i++) {
      const c = { x: rng.range(-o.extent * 1.6, o.extent * 1.6), z: rng.range(-o.extent * 1.6, o.extent * 1.6), r: rng.range(6, 26) };
      // never under a landmark: push the crater out of its space
      for (const h of o.heroes ?? []) {
        const need = c.r * 1.3 + (h.r ?? 10) * 0.8;
        const [dx, dz] = [c.x - h.x, c.z - h.z];
        const d = Math.hypot(dx, dz);
        if (d >= need) continue;
        c.x = h.x + (d > 0.01 ? dx / d : 1) * need;
        c.z = h.z + (d > 0.01 ? dz / d : 0) * need;
      }
      craters.push(c);
    }
  }
  const heightAt = (x: number, z: number): number => {
    const b = def.height(x, z, craters);
    return o.ground ? o.ground(x, z, b) : b;
  };

  // ── light ──
  const sunDir = dirOf(theme.sun.az + (o.turn ?? 0), theme.sun.el);
  const sky = new Sky(theme.sky, sunDir);
  root.add(sky.root);
  root.add(new THREE.HemisphereLight(...theme.hemi));
  const key = new THREE.DirectionalLight(theme.sun.color, theme.sun.strength);
  root.add(key, key.target);
  const shadow = new SunShadow(key, sunDir, { range: o.shadows ?? 30, depth: 160, softness: theme.sun.softness ?? 2.4 });
  const env = skyEnvironment(o.renderer, {
    top: theme.sky.top,
    horizon: theme.sky.horizon,
    ground: theme.env.ground,
    sun: { dir: sunDir, color: theme.sun.color, strength: theme.sun.strength * 5, size: 0.16 },
    lamps: theme.env.lamps,
  });

  // ── ground: finer near the middle ──
  const half = o.extent + 260;
  const seg = o.stage ? 160 : 240;
  const gGeo = new THREE.PlaneGeometry(2, 2, seg, seg);
  gGeo.rotateX(-Math.PI / 2);
  const gp = gGeo.attributes.position as THREE.BufferAttribute;
  const bend = o.stage ? 2.1 : 1.35;
  const far = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), bend) * half;
  const colors = new Float32Array(gp.count * 3);
  const lo = new THREE.Color(theme.ground[0]);
  const hi = new THREE.Color(theme.ground[1]);
  const c = new THREE.Color();
  const wet = new THREE.Color('#9c7a4c');
  const under = new THREE.Color('#c9b583');
  for (let i = 0; i < gp.count; i++) {
    const x = far(gp.getX(i));
    const z = far(gp.getZ(i));
    let y = heightAt(x, z);
    // the far edge rises into hills (and hides the end of the world)
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (id !== 'stue' && id !== 'hav') y += Math.pow(THREE.MathUtils.smoothstep(edge, o.extent + 60, half), 2) * 70;
    gp.setXYZ(i, x, y, z);
    c.copy(lo).lerp(hi, THREE.MathUtils.clamp((y + 3) / 9 + Math.sin(x * 0.07) * Math.cos(z * 0.05) * 0.2, 0, 1));
    if (theme.water) {
      const wl = theme.water.level;
      c.lerp(wet, (1 - THREE.MathUtils.smoothstep(y, wl + 0.05, wl + 0.55)) * 0.7);
      c.lerp(under, (1 - THREE.MathUtils.smoothstep(y, wl - 1.2, wl - 0.1)) * 0.8);
    }
    colors.set([c.r, c.g, c.b], i * 3);
  }
  gGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  gGeo.computeVertexNormals();
  const ground = new THREE.Mesh(gGeo, def.ground(mats));
  ground.name = 'ground';
  ground.userData.noCast = true;
  root.add(ground);

  let water: Water | null = null;
  if (theme.water) {
    water = new Water(theme, sunDir, heightAt, o.extent + 90);
    root.add(water.mesh);
  }

  // ── scenery ──
  const scatter = new Scatter(rng, o.extent + 40, o.free);
  const heroes = o.heroes ?? [];
  for (const h of heroes) scatter.block(h.x, h.z, h.r ?? 10);
  const ctx: Ctx = {
    root,
    rng,
    scatter,
    extent: o.extent,
    density: quality.tier.density,
    heightAt,
    heroes,
    craters,
    theme,
    mats,
    stage: !!o.stage,
    place(n, r, opt = {}) {
      return scatter.take(n, r * (opt.scale?.[1] ?? 1), opt.gap ?? 1, opt.zone).map(({ x, z }) => {
        const s = rng.range(opt.scale?.[0] ?? 1, opt.scale?.[1] ?? 1);
        const y = typeof opt.y === 'function' ? opt.y(x, z) : (opt.y ?? heightAt(x, z)) + (opt.lift ?? 0);
        const pl: Placement = { x, y, z, rot: rng.range(0, Math.PI * 2), scale: s, tilt: opt.tilt ? rng.range(0, opt.tilt) : 0 };
        if (opt.solid !== false) solids.push({ x, z, r: r * s, h: (opt.height ?? 4) * s });
        if (opt.spot) spots.push(new THREE.Vector3(x, y, z));
        return pl;
      });
    },
    add: (obj) => root.add(obj),
    animate: (fn) => animators.push(fn),
    solid: (x, z, r, h = 6) => solids.push({ x, z, r, h }),
    spot: (x, y, z) => spots.push(new THREE.Vector3(x, y, z)),
    light(l) {
      lights.push(l);
      root.add(l);
    },
    resident(r) {
      resident = r;
      root.add(r.root);
    },
  };
  for (const h of heroes) def.heroes[h.kind]?.(ctx, h);
  def.build(ctx);
  enableShadows(root);

  let time = 0;
  return {
    theme,
    root,
    mats,
    heightAt,
    solids,
    spots,
    lights,
    water,
    sky,
    shadow,
    sunDir,
    resident,
    update(dt) {
      time += dt;
      windTime(time);
      sky.update(time);
      water?.update(time);
      for (const fn of animators) fn(dt, time);
      resident?.update(dt);
    },
    beforeRender: (cam) => sky.follow(cam),
    shine(scene, pipe) {
      scene.environment = env.texture;
      scene.environmentIntensity = theme.env.strength;
      scene.fog = new THREE.FogExp2(theme.fog[0], theme.fog[1]);
      pipe.exposure = theme.exposure;
      pipe.bloom.strict = 0.8;
      pipe.setBloom(theme.bloom);
      pipe.setGrade(theme.grade);
      pipe.ao.strength = theme.ao[0];
      pipe.ao.radius = theme.ao[1];
      pipe.rays.dir = theme.rays > 0 ? sunDir.clone() : null;
      pipe.rays.color.set(theme.sun.color);
      pipe.rays.strength = theme.rays;
      pipe.clearColor.set(theme.sky.below);
    },
    dispose() {
      shadow.dispose();
      env.dispose();
      water?.dispose();
      root.removeFromParent();
      disposeObject(root);
    },
  };
}
