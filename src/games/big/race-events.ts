import * as THREE from 'three';
import { quality, type QualityName } from '../../engine/gfx/quality.ts';
import { FarFireworks } from '../worlds/fire.ts';
import { Aurora } from '../worlds/sky.ts';
import { dirOf, type World } from '../worlds/world.ts';
import type { ArcadeView } from '../arcade/view.ts';
import type { Cart } from './race-drive.ts';
import type { Site } from './race-road.ts';
import { Sieve } from './race-sieve.ts';
import { toySeen } from './race-toy.ts';
import type { RaceWorld } from './race-track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The big changes, and the small savings. On the last lap evening falls over
//  Slikland, night over the beach, and the northern lights over the forest –
//  with fireworks everywhere. And because the world has to be drawn four times
//  for every picture, each camera leaves out what its player can't see anyway.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;

interface Evening {
  sky: { top: string; mid: string; horizon: string; below: string; side: string };
  cloud: { light: string; dark: string };
  /** The sun: colour, strength, how high it stands, and how big its disc and its glow are. */
  sun: { color: string; strength: number; el: number; disc: string; glow: number };
  hemi: [string, string, number];
  env: number;
  fog: [string, number];
  exposure: number;
  bloom: [number, number, number];
  milky: number;
  water?: { deep: string; shallow: string; sun: string };
  /** The lamps over the podium: the light from above, from below and from the front, so that gold is gold under green northern lights, too. */
  party?: [above: string, below: string, front: string];
}

const EVENING: Record<RaceWorld, Evening> = {
  slik: {
    sky: { top: '#2b1f86', mid: '#b04fae', horizon: '#ffb070', below: '#a86a9c', side: '#ffcf7a' },
    cloud: { light: '#ffc59a', dark: '#9a4fa0' },
    sun: { color: '#ff9552', strength: 3.1, el: 17, disc: '#ffb65c', glow: 0.95 },
    hemi: ['#a78cf0', '#c06a8e', 0.62],
    env: 0.36,
    fog: ['#c77aa6', 0.0032],
    exposure: 0.98,
    bloom: [0.5, 0.5, 1.05],
    milky: 0.4,
  },
  hav: {
    sky: { top: '#050a30', mid: '#22277c', horizon: '#c2507e', below: '#1f2a60', side: '#ff7a5a' },
    cloud: { light: '#e07a9c', dark: '#2c2a6a' },
    sun: { color: '#ff7a5c', strength: 2.0, el: 8, disc: '#ff5a3a', glow: 0.7 },
    hemi: ['#6f86f0', '#5a4a86', 0.95],
    env: 0.34,
    fog: ['#54427e', 0.0034],
    exposure: 1.16,
    bloom: [0.62, 0.55, 0.98],
    milky: 0.9,
    water: { deep: '#0a1a4a', shallow: '#2a5a86', sun: '#ff6a4a' },
  },
  skov: {
    sky: { top: '#04102c', mid: '#0f3a5c', horizon: '#2f8f86', below: '#1a4a5c', side: '#58c8a0' },
    cloud: { light: '#8affd0', dark: '#123a4c' },
    sun: { color: '#d9fff2', strength: 2.3, el: 34, disc: '#e8fff6', glow: 0.5 },
    hemi: ['#8ff0dc', '#6a58b4', 0.92],
    env: 0.42,
    fog: ['#1f5a70', 0.0066],
    exposure: 1.16,
    bloom: [0.62, 0.6, 0.98],
    milky: 1,
    party: ['#ffe3cf', '#b08aa8', '#ffe2bd'],
  },
};

type Tone = { value: THREE.Color };
const c0 = new THREE.Color();

/** The light of the last lap. `k` goes from 0 (as it was) to 1. */
export class Nightfall {
  private k = -1;
  private readonly from: { u: Tone; a: THREE.Color; b: THREE.Color }[] = [];
  private readonly num: ((k: number) => void)[] = [];
  readonly fireworks: FarFireworks;
  private readonly aurora: Aurora | null = null;
  private t = 0;
  private readonly lamps: [light: THREE.Color, to: THREE.Color][] = [];

  constructor(
    land: World,
    view: ArcadeView,
    world: RaceWorld,
    extent: number,
  ) {
    const e = EVENING[world];
    const u = (land.sky.root.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>).material.uniforms;
    const tone = (x: Tone | undefined, to: string) => x && this.from.push({ u: x, a: x.value.clone(), b: new THREE.Color(to) });
    tone(u.uTop as Tone, e.sky.top);
    tone(u.uMid as Tone, e.sky.mid);
    tone(u.uHorizon as Tone, e.sky.horizon);
    tone(u.uBelow as Tone, e.sky.below);
    tone(u.uSide as Tone, e.sky.side);
    tone(u.uCLight as Tone, e.cloud.light);
    tone(u.uCDark as Tone, e.cloud.dark);
    const disc = u.uDisc.value as THREE.Vector4;
    const [d0, d1] = [disc.clone(), new THREE.Color(e.sun.disc)];
    const [g0, m0] = [u.uGlow.value as number, u.uMilky.value as number];
    this.num.push((k) => {
      disc.set(lerp(d0.x, d1.r, k), lerp(d0.y, d1.g, k), lerp(d0.z, d1.b, k), d0.w * (1 + 0.3 * k));
      u.uGlow.value = lerp(g0, e.sun.glow, k);
      u.uMilky.value = lerp(m0, Math.max(m0, e.milky), k);
    });
    const sun = land.shadow.light;
    tone({ get value() { return sun.color; } } as Tone, e.sun.color);
    const s0 = sun.intensity;
    const hemi = land.root.children.find((o) => (o as THREE.HemisphereLight).isHemisphereLight) as THREE.HemisphereLight | undefined;
    if (hemi) {
      tone({ get value() { return hemi.color; } } as Tone, e.hemi[0]);
      tone({ get value() { return hemi.groundColor; } } as Tone, e.hemi[1]);
    }
    const h0 = hemi?.intensity ?? 0;
    if (hemi && e.party) this.lamps.push([hemi.color, new THREE.Color(e.party[0])], [hemi.groundColor, new THREE.Color(e.party[1])], [sun.color, new THREE.Color(e.party[2])]);
    const scene = view.scene;
    const fog = scene.fog as THREE.FogExp2;
    tone({ get value() { return fog.color; } } as Tone, e.fog[0]);
    const f0 = fog.density;
    const [e0, x0] = [scene.environmentIntensity, view.exposure];
    const b0 = land.theme.bloom;
    this.num.push((k) => {
      sun.intensity = lerp(s0, e.sun.strength, k);
      if (hemi) hemi.intensity = lerp(h0, e.hemi[2], k);
      fog.density = lerp(f0, e.fog[1], k);
      scene.environmentIntensity = lerp(e0, e.env, k);
      view.exposure = lerp(x0, e.exposure, k);
      view.pipe.setBloom([lerp(b0[0], e.bloom[0], k), lerp(b0[1], e.bloom[1], k), lerp(b0[2], e.bloom[2], k)]);
    });
    // the sun goes down: longer shadows, and the disc nearer to the horizon
    const { az, el } = land.theme.sun;
    const dir = land.shadow['dir'] as THREE.Vector3;
    const [right, up] = [land.shadow['right'] as THREE.Vector3, land.shadow['up'] as THREE.Vector3];
    this.num.push((k) => {
      dir.copy(dirOf(az, lerp(el, e.sun.el, k)));
      right.crossVectors(new THREE.Vector3(0, 1, 0), dir).normalize();
      up.crossVectors(dir, right).normalize();
      land.sunDir.copy(dir);
      (u.uSunDir.value as THREE.Vector3).copy(dir);
      if (view.pipe.rays.dir) view.pipe.rays.dir.copy(dir);
    });
    const w = (land.water?.mesh.material as THREE.ShaderMaterial | undefined)?.uniforms;
    if (w) {
      tone(w.uTop as Tone, e.sky.top);
      tone(w.uHorizon as Tone, e.sky.horizon);
      tone(w.uSide as Tone, e.sky.side);
      tone(w.uFogCol as Tone, e.fog[0]);
      if (e.water) {
        tone(w.uDeep as Tone, e.water.deep);
        tone(w.uShallow as Tone, e.water.shallow);
        tone(w.uSunCol as Tone, e.water.sun);
      }
      if (w.uSunDir) this.num.push(() => (w.uSunDir.value as THREE.Vector3).copy(dir));
    }
    // ── fireworks all round, over the middle of the track ──
    this.fireworks = new FarFireworks(new THREE.Vector3(0, 74, 0), new THREE.Vector3(extent * 1.05, 16, extent * 1.05), 26, 12);
    this.fireworks.rate = 2.6;
    this.fireworks.points.visible = false;
    view.scene.add(this.fireworks.points);
    if (world === 'skov') {
      this.aurora = new Aurora(170, 210, ['#5cff9c', '#ff4fd0']);
      this.aurora.root.visible = false;
      land.sky.hang(this.aurora.root);
    }
  }

  /** 0 = as it was, 1 = the last lap. */
  set(k: number): void {
    if (k === this.k) return;
    this.k = k;
    for (const q of this.from) q.u.value.copy(c0.copy(q.a).lerp(q.b, k));
    for (const f of this.num) f(k);
    this.fireworks.points.visible = k > 0.4;
    if (this.aurora) this.aurora.root.visible = k > 0.02;
  }

  /** The lamps over the podium are lit (0 … 1). */
  party(k: number): void {
    if (!this.lamps.length) return;
    const now = this.k;
    this.k = -1;
    this.set(now);
    for (const [light, to] of this.lamps) light.lerp(to, k * 0.8);
  }

  /** So that everything has been drawn once before it's needed. */
  warm(on: boolean): void {
    this.fireworks.points.visible = on;
    if (this.aurora) this.aurora.root.visible = on;
  }

  update(dt: number): void {
    this.t += dt;
    if (this.k > 0.4) this.fireworks.update(dt);
    this.aurora?.update(this.t, Math.max(0.02, this.k) * 1.5);
  }

  dispose(): void {
    this.fireworks.points.geometry.dispose();
    this.fireworks.points.material.dispose();
  }
}

// ───────────────────────────── what each camera leaves out ─────────────────────────────

/** `far`: how far away (metres) one sees what stands along the road; `near`: how close another vehicle must be to be drawn with all its parts; `fur`: how many of the layers. */
const LEVEL: Record<QualityName, { far: number; near: number; fur: number }> = {
  lav: { far: 95, near: 6, fur: 0.4 },
  mellem: { far: 140, near: 9, fur: 0.65 },
  høj: { far: 210, near: 15, fur: 1 },
  ultra: { far: 400, near: 18, fur: 1 },
};

/** A shadow map, and the place it was drawn round. */
interface Sheet {
  map: THREE.WebGLRenderTarget | null;
  matrix: THREE.Matrix4;
  at: THREE.Vector3;
  /** Drawn for this very picture. */
  fresh: boolean;
  size: number;
}
/** Two cameras whose middles are no further apart than this can use the same shadow map. */
const TOGETHER = 27;

const frustum = new THREE.Frustum();
const pv = new THREE.Matrix4();
const ball = new THREE.Sphere();
const at = new THREE.Vector3();
const from = new THREE.Vector3();

/**
 * A camera draws the fur of somebody 100 metres away with twenty-four layers,
 * and a rope of marshmallows on the other side of the lake. This makes it stop.
 */
export class Thrift {
  private readonly furs: { mesh: THREE.InstancedMesh; mat: THREE.Material; full: number; at: THREE.Vector3; r: number }[] = [];
  /** Gates, tunnel and bottle, and what has been put away for the small picture just now. */
  private readonly loose: THREE.Object3D[] = [];
  private readonly away: THREE.Object3D[] = [];
  /** Everything that throws a shadow, apart from the one who lives here (and what the sieve looks after). */
  private readonly casters: THREE.Object3D[] = [];
  private casting = true;
  /** Those whose shadow gets drawn once on the title card, wherever they are: otherwise its shader is made in the middle of the race. */
  private early: THREE.Object3D[] | null = null;
  private readonly sheets: Sheet[] = [];
  private sheet: Sheet | null = null;
  /** Where the shadows of each camera gather in this frame. */
  private readonly middles: THREE.Vector3[] = [];
  /** How many shadow maps have been saved so far. */
  shared = 0;
  /** For each camera: how much of each vehicle one sees. Whoever gets between a camera and the one it follows fades away. */
  private readonly seen: number[][] = [];
  /** The snowballs, and how much of them each camera sees: one comes from behind, right over the camera, and then it's as wide as the picture. */
  balls: readonly { at: THREE.Vector3; r: number }[] = [];
  private readonly white: number[] = [];
  private dt = 0;
  private readonly sieve: Sieve;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly land: World,
    site: Site,
  ) {
    land.root.updateMatrixWorld(true);
    this.sieve = new Sieve(land.root, land.shadow, land.resident?.root);
    land.root.traverse((o) => {
      const m = o as THREE.InstancedMesh;
      if (!m.isInstancedMesh || Array.isArray(m.material)) return;
      const key = (m.material as THREE.Material).customProgramCacheKey?.() ?? '';
      if (!key.startsWith('fur|')) return;
      const at = new THREE.Vector3();
      let r = 6;
      m.geometry.computeBoundingSphere();
      if (m.geometry.boundingSphere) {
        at.copy(m.geometry.boundingSphere.center);
        r = m.geometry.boundingSphere.radius * m.getWorldScale(new THREE.Vector3()).x * 1.5 + 3;
      }
      this.furs.push({ mesh: m, mat: m.material, full: m.count, at: m.localToWorld(at), r });
    });
    for (const o of site.root.children) if (!site.parts.includes(o as THREE.Group) && o.position.lengthSq() > 1) this.loose.push(o);
    const casts = (o: THREE.Object3D) => {
      if (o === land.resident?.root || o.name === 'sieve') return;
      // (things, not the sun: a light that stops throwing shadows makes the graphics card build every single material anew)
      if (o.castShadow && !(o as THREE.Light).isLight) this.casters.push(o);
      o.children.forEach(casts);
    };
    casts(land.root);
  }

  /**
   * A new frame begins, and this is what each camera looks at. Those who drive
   * close together get one shadow map between them, drawn round their middle.
   */
  frame(spots: readonly THREE.Vector3[], dt: number): void {
    this.dt = dt;
    for (const s of this.sheets) s.fresh = false;
    const left = spots.map((_, i) => i);
    this.middles.length = 0;
    while (left.length) {
      const group = [left.shift()!];
      for (const j of [...left])
        if (group.every((i) => spots[i].distanceTo(spots[j]) < TOGETHER)) {
          group.push(j);
          left.splice(left.indexOf(j), 1);
        }
      // the middle between the two who are furthest apart
      let [a, b, far] = [group[0], group[0], -1];
      for (const i of group)
        for (const j of group) {
          const d = spots[i].distanceToSquared(spots[j]);
          if (d > far) [a, b, far] = [i, j, d];
        }
      const mid = new THREE.Vector3().lerpVectors(spots[a], spots[b], 0.5);
      for (const i of group) this.middles[i] = mid;
    }
  }

  /**
   * Right before a camera draws. `i` = which of the spots is its own (−1: an extra picture that looks at `focus`).
   * `busy`: the small picture is open; `small`: this is the small picture; `slot`: which of the cameras; `high`: how much of the screen's height it fills.
   */
  before(cam: THREE.PerspectiveCamera, focus: THREE.Vector3, i: number, carts: readonly Cart[], own: number, busy: boolean, small: boolean, slot: number, high: number): void {
    // the small picture is about one thing: only that throws a shadow, and what's far away isn't there
    this.tidy();
    if (!this.early) {
      this.early = this.casters.filter((o) => o.frustumCulled);
      for (const o of this.early) o.frustumCulled = false;
    }
    if (this.casting === small) {
      this.casting = !small;
      for (const o of this.casters) o.castShadow = this.casting;
    }
    if (small)
      for (const o of this.loose)
        if (o.visible && Math.hypot(o.position.x - cam.position.x, o.position.z - cam.position.z) > 48) {
          o.visible = false;
          this.away.push(o);
        }
    pv.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse);
    frustum.setFromProjectionMatrix(pv);
    // a wide picture sees less detail far away; a narrow one (the finish) more
    const zoom = 60 / Math.max(20, cam.fov);
    const level = LEVEL[quality.tier.name];
    for (const f of this.furs) {
      const d = cam.position.distanceTo(f.at) / zoom;
      ball.set(f.at, f.r);
      const n = !frustum.intersectsSphere(ball) ? 0 : Math.ceil(f.full * level.fur * (d < 34 ? 1 : d < 62 ? 0.5 : 0.3));
      f.mesh.count = n;
      const u = (this.renderer.properties.get(f.mat) as { uniforms?: Record<string, THREE.IUniform> }).uniforms;
      if (u?.uShells && n) u.uShells.value = n;
    }
    const near = busy ? Math.min(10, level.near) : level.near;
    const mine = own >= 0 ? -at.copy(carts[own].root.position).applyMatrix4(cam.matrixWorldInverse).z : 0;
    const seen = own >= 0 ? (this.seen[own] ??= carts.map(() => 1)) : null;
    carts.forEach((c, n) => {
      const d = cam.position.distanceTo(c.root.position) / zoom;
      let k = 1;
      if (seen && n !== own) {
        at.copy(c.root.position).applyMatrix4(cam.matrixWorldInverse);
        // (a giant fills far more, but one should still see it coming)
        const big = c.mountTo > 0;
        const away = big ? -at.z < 5.2 || (-at.z < mine - 0.4 && Math.abs(at.x) < 4.4) : -at.z < 3.4 || (-at.z < mine - 1.3 && Math.abs(at.x) < 2.5);
        k = seen[n] += clamp((away ? (big && -at.z > 2.8 ? 0.16 : 0) : 1) - seen[n], -this.dt * 7, this.dt * 5);
      }
      toySeen(n, c.root.position, k);
      // (the copy in one piece can fade; the one with the driver in it can't)
      c.detail(n === own || (d < near && k > 0.99), d < 45 && k > 0.99);
    });
    let clear = 1;
    if (own >= 0) {
      const to = at.copy(carts[own].root.position).sub(cam.position);
      to.y += 0.9;
      for (const b of this.balls) {
        const d = from.subVectors(b.at, cam.position).length();
        clear = Math.min(clear, smoothstep(d - b.r, 0.4, 3));
        // between the camera and its vehicle? (the angle from the vehicle to the ball's edge, less than 0 = hidden)
        if (d < to.length() + 1) clear = Math.min(clear, 0.13 + 0.87 * smoothstep(to.angleTo(from) - Math.asin(Math.min(1, b.r / d)), -0.05, 0.12));
      }
      this.white[own] = clear = (this.white[own] ??= 1) + clamp(clear - this.white[own], -this.dt * 6, this.dt * 4);
    }
    toySeen(4, focus, clear);
    this.shade(this.middles[i] ?? focus, this.middles[i] ? 0.1 : 14);
    this.sieve.before(small ? 4 : slot, cam, this.middles[i] ?? focus, high, (small ? 45 : level.far - (busy ? 24 : 0)) * zoom);
  }

  /** Somebody the photographer has asked to step aside takes the vehicle along. (Only for the picture that's about to be drawn.) */
  without(carts: readonly Cart[]): void {
    for (const c of carts) {
      if (!c.root.visible) continue;
      c.root.visible = false;
      this.away.push(c.root);
      toySeen(c.kart.index, c.root.position, 0);
    }
  }

  /** Back with everything. (Also before the game takes a step: a bottle that nobody sees doesn't fall.) */
  tidy(): void {
    for (const o of this.away) o.visible = true;
    this.away.length = 0;
    if (!this.early?.length) return;
    for (const o of this.early) o.frustumCulled = true;
    this.early = [];
  }

  /** The right shadow map for this camera: one that has just been drawn, if it lies well, or a new one. */
  private shade(middle: THREE.Vector3, slack: number): void {
    const sh = this.land.shadow.light.shadow;
    // what the last camera drew belongs to its sheet
    if (this.sheet) {
      this.sheet.map = sh.map as THREE.WebGLRenderTarget | null;
      this.sheet.matrix.copy(sh.matrix);
    }
    const size = quality.tier.shadow;
    if (size <= 0) {
      this.sheet = null;
      return;
    }
    let s = this.sheets.find((x) => x.fresh && x.at.distanceTo(middle) < slack);
    if (s) {
      this.renderer.shadowMap.needsUpdate = false;
      this.shared++;
    } else {
      s = this.sheets.find((x) => !x.fresh);
      if (!s) this.sheets.push((s = { map: null, matrix: new THREE.Matrix4(), at: new THREE.Vector3(), fresh: true, size }));
      if (s.size !== size) {
        if (s.map !== sh.map) s.map?.dispose();
        s.map = null;
        s.size = size;
      }
      s.fresh = true;
      s.at.copy(middle);
      this.land.shadow.focus(middle);
      this.renderer.shadowMap.needsUpdate = true;
    }
    sh.map = s.map;
    sh.matrix.copy(s.matrix);
    this.sheet = s;
  }

  /** (The world itself throws away the one that hangs in the light.) */
  dispose(): void {
    const now = this.land.shadow.light.shadow.map;
    for (const s of this.sheets) if (s.map && s.map !== now) s.map.dispose();
    this.sheets.length = 0;
    this.sheet = null;
    this.sieve.dispose();
  }
}

/** How far evening has come, `t` seconds after the last lap began. */
export const dusk = (t: number): number => smoothstep(clamp(t / 4.5, 0, 1), 0, 1);
