import * as THREE from 'three';
import { Birthe } from './birthe.ts';
import { Surf, thin, wetSand } from './hav-sea.ts';
import { shot, type Ctx, type Hero, type Stage, type Theme, type WorldDef } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  HAVET – a small island where it's 26 degrees on New Year's Eve. The sun is
//  about to go down behind the court, there's a path of gold on the water, and
//  in the bay sits Birthe, the octopus, and watches the game.
// ─────────────────────────────────────────────────────────────────────────────

const LEVEL = -0.9;

const theme: Theme = {
  id: 'hav',
  name: 'Havet',
  sky: {
    top: '#23479c',
    mid: '#a9558f',
    horizon: '#ff8f45',
    below: '#5a3f62',
    sunside: '#c2410f',
    disc: { color: '#ffb85c', size: 3.4, glow: 0.8 },
    clouds: { amount: 0.46, light: '#ffb072', dark: '#7a4488', scale: 0.9, speed: 0.005 },
  },
  sun: { az: -23, el: 19, color: '#ff9a50', strength: 3.9, softness: 2.6 },
  hemi: ['#9ea4ea', '#a8654c', 0.72],
  env: {
    strength: 0.42,
    ground: '#6d4a44',
    lamps: [
      { dir: [0.25, 0.62, 1], color: '#ffe4dc', strength: 3.4, size: 0.62 },
      { dir: [-1, 0.45, 0.35], color: '#9db4ff', strength: 2.2, size: 0.5 },
      { dir: [1, 0.35, 0.1], color: '#ffb3c4', strength: 1.8, size: 0.45 },
    ],
  },
  fog: ['#d8805f', 0.0019],
  exposure: 0.96,
  bloom: [0.42, 0.5, 1.15],
  grade: { contrast: 0.13, saturation: 1.12, vignette: 0.32, shadows: [0.0, -0.002, 0.008] },
  ao: [0.7, 1.2],
  rays: 0.28,
  gravity: 26,
  ground: ['#e3b67c', '#f6d6a2'],
  water: { level: LEVEL, deep: '#0b4a78', shallow: '#1fb5b0', foam: '#ffeede' },
};

/** The way to the sun. */
const SUN = (() => {
  const a = THREE.MathUtils.degToRad(theme.sun.az);
  const e = THREE.MathUtils.degToRad(theme.sun.el);
  return new THREE.Vector3(Math.sin(a) * Math.cos(e), Math.sin(e), -Math.cos(a) * Math.cos(e));
})();

const smooth = THREE.MathUtils.smoothstep;
const clamp = THREE.MathUtils.clamp;

// ───────────────────────────── the shape of the land ─────────────────────────────

/** From the water's edge (d = 0) up the beach and down under the sea; `d` = how far inland. */
function shoreline(d: number): number {
  if (d <= 0) return LEVEL - 4.9 * (1 - Math.exp(d * 0.105)) + d * 0.008;
  // rises slowly where the waves run, then a soft step up to the dry sand
  const t = Math.min(1, d / 4.9);
  const a = 0.9;
  return LEVEL + a * (t * t * (3 - 2 * t)) * 0.72 + a * 0.28 * Math.min(1, d / 4.9);
}

/** Soft hills of sand. */
const dunes = (x: number, z: number) => 0.5 + 0.28 * Math.sin(x * 0.13 + Math.sin(z * 0.09) * 1.7) + 0.22 * Math.cos(z * 0.17 - x * 0.06 + 1.3);

/** The bay around the court: where the water begins (z), from left to right. */
const COAST: [number, number][] = [
  [-90, 60], [-66, 34], [-54, 6], [-46, -9], [-36, -19], [-27, -22.5], [-21, -20.5], [-17, -15.8], [-13.4, -13.1], [-8, -12.5], [0, -12.8], [7, -12.4], [12, -13], [15, -16.5], [18, -23], [23, -28.5], [31, -30], [40, -24], [50, -12], [60, 8], [70, 34], [94, 60],
];
function coast(x: number): number {
  if (x <= COAST[0][0]) return COAST[0][1];
  for (let i = 1; i < COAST.length; i++) {
    const [x1, z1] = COAST[i];
    if (x > x1) continue;
    const [x0, z0] = COAST[i - 1];
    const t = (x - x0) / (x1 - x0);
    return z0 + (z1 - z0) * t * t * (3 - 2 * t);
  }
  return COAST[COAST.length - 1][1];
}

/** How far a point of the set lies from the sea (below 0 = out in it). */
function inland(x: number, z: number): number {
  const e = 0.6;
  const slope = (coast(x + e) - coast(x - e)) / (2 * e);
  const wob = Math.sin(x * 0.71 + 0.5) * 0.22 + Math.sin(x * 0.29) * 0.28;
  const d = (z - coast(x) + wob) / Math.hypot(1, slope);
  return Math.min(d, 74 - z + Math.sin(x * 0.05) * 8);
}

/** The set around a court: a bay, with a tongue of land on either side. */
function bay(x: number, z: number): number {
  const d = inland(x, z);
  let y = shoreline(d);
  // flat under the court and in front of it; softly rolling at the sides
  const away = Math.max(smooth(Math.abs(x), 14.5, 27), smooth(z, 27, 40));
  y += dunes(x, z) * (0.35 + 2.1 * away) * away * smooth(d, 1.5, 9);
  y += (Math.sin(x * 0.9 + z * 0.4) * Math.cos(z * 0.75 - x * 0.3)) * 0.07 * smooth(Math.abs(x), 14, 17) * smooth(d, 0.5, 4);
  // the rock with the lighthouse
  y = Math.max(y, -5 + 5.2 * smooth(12 - Math.hypot(x + 43, z + 47), 0, 9));
  return y;
}

/** The island of the kart race (the track is laid out along this outline). */
const ISLAND: [number, number][] = [
  [-48, -68], [22, -68], [62, -60], [88, -32], [90, 8], [44, 12], [16, -8], [-20, 6], [-58, 2], [-88, -22], [-94, -54], [-74, -72],
];
/** How far inside the island a point is (below 0 = in the sea). */
function onIsland(x: number, z: number): number {
  let d = 1e9;
  let inside = false;
  for (let i = 0, j = ISLAND.length - 1; i < ISLAND.length; j = i++) {
    const [ax, az] = ISLAND[j];
    const [bx, bz] = ISLAND[i];
    if (az > z !== bz > z && x < ((bx - ax) * (z - az)) / (bz - az) + ax) inside = !inside;
    const [ex, ez] = [bx - ax, bz - az];
    const t = clamp(((x - ax) * ex + (z - az) * ez) / (ex * ex + ez * ez), 0, 1);
    d = Math.min(d, Math.hypot(x - ax - ex * t, z - az - ez * t));
  }
  return inside ? d : -d;
}

/** Small islands far out, with a few palms each: [x, z, radius, height]. */
const ISLETS: [number, number, number, number][] = [
  [-128, 62, 26, 3.4], [-34, 118, 30, 4.2], [142, 74, 24, 3.6], [168, -78, 30, 5], [38, -152, 34, 4.6], [-150, -112, 30, 4],
];

function land(x: number, z: number): number {
  const d = onIsland(x, z) + 7 + Math.sin(x * 0.11) * 2.2 + Math.cos(z * 0.13) * 2.2;
  let y = shoreline(d);
  y += dunes(x, z) * 3.4 * smooth(d, 5, 22);
  for (const [ix, iz, r, h] of ISLETS) {
    const k = 1 - Math.hypot(x - ix, z - iz) / r;
    if (k > -0.4) y = Math.max(y, LEVEL - 3.6 + (h + 3.6) * smooth(k + Math.sin(x * 0.4) * 0.05, -0.2, 0.75));
  }
  return y;
}

// ───────────────────────────── who and what is where ─────────────────────────────

/** Everything in one sea shares the same waves and rings. */
const surfs = new WeakMap<THREE.Object3D, Surf>();
export function surfOf(ctx: Ctx): Surf {
  let s = surfs.get(ctx.root);
  if (!s) {
    s = new Surf(ctx);
    surfs.set(ctx.root, s);
    const surf = s;
    ctx.animate((_dt, t) => surf.update(t));
  }
  return s;
}

function birthe(ctx: Ctx, h: Hero): void {
  const surf = surfOf(ctx);
  const b = new Birthe(ctx.mats, surf, ctx.heightAt, thin(ctx.mats, SUN, theme.sun.color, 0.8));
  const s = h.scale ?? 1;
  // in the sea she floats; if a game wants her on land, she sits on the sand
  b.root.position.set(h.x, h.y ?? Math.max(LEVEL, ctx.heightAt(h.x, h.z)), h.z);
  b.root.rotation.y = h.rot ?? 0;
  b.root.scale.setScalar(s);
  b.reach *= s;
  ctx.resident(b);
  ctx.add(b.splashes);
  ctx.solid(h.x, h.z, 7 * s, 9 * s);
}

const stage: Stage = {
  heroes: [
    { kind: 'birthe', x: 0, z: -18.2 },
  ],
  tour: [
    shot([24, 6, 18], [-12, 5, -40], 52),
    shot([14, 8, 10], [0, 5, -18], 44),
  ],
  ground: bay,
};

export const HAV: WorldDef = {
  theme,
  height: land,
  ground: (mats) => wetSand(mats, LEVEL),
  build(ctx) {
    surfOf(ctx);
  },
  heroes: { birthe },
  stage,
};
