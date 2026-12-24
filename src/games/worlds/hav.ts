import * as THREE from 'three';
import { Birthe } from './birthe.ts';
import { flameClock } from './fire.ts';
import { duck, hut, lighthouse } from './hav-marks.ts';
import { Bag, NOW } from './hav-props.ts';
import { Surf, wetSand } from './hav-sea.ts';
import { dressBay, dressIsland } from './hav-stage.ts';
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
    top: '#0f4cc0',
    mid: '#7b84d0',
    horizon: '#ff8f45',
    below: '#5a3f62',
    sunside: '#c2410f',
    disc: { color: '#ffab4a', size: 2.7, glow: 0.8 },
    clouds: { amount: 0.46, light: '#ffb27a', dark: '#625098', scale: 0.9, speed: 0.005 },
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
/** The same as a list of points close to each other: the water and the sand ask some 100,000 times. */
const EVERY = 0.25;
const COASTLINE = (() => {
  const [x0, x9] = [COAST[0][0], COAST[COAST.length - 1][0]];
  const out = new Float32Array(Math.round((x9 - x0) / EVERY) + 2);
  let i = 1;
  for (let k = 0; k < out.length; k++) {
    const x = Math.min(x9, x0 + k * EVERY);
    while (x > COAST[i][0]) i++;
    const [[ax, az], [bx, bz]] = [COAST[i - 1], COAST[i]];
    out[k] = az + (bz - az) * smooth(x, ax, bx);
  }
  return out;
})();
function coast(x: number): number {
  const k = clamp((x - COAST[0][0]) / EVERY, 0, COASTLINE.length - 2);
  const i = Math.floor(k);
  return COASTLINE[i] + (COASTLINE[i + 1] - COASTLINE[i]) * (k - i);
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
  y = Math.max(y, -5 + 4.4 * smooth(11 - Math.hypot(x + 38, z + 56), 0, 8));
  return y;
}

/** The island of the kart race (the track is laid out along this outline). */
const ISLAND: [number, number][] = [
  [-48, -68], [22, -68], [62, -60], [88, -32], [90, 8], [44, 12], [16, -8], [-20, 6], [-58, 2], [-88, -22], [-94, -54], [-74, -72],
];
/** Its sides, one after the other; `s` = how far along the outline each begins. */
const LEGS = ISLAND.map(([x, z], i) => {
  const [bx, bz] = ISLAND[(i + 1) % ISLAND.length];
  const [ex, ez] = [bx - x, bz - z];
  return { x, z, ex, ez, z9: bz, long: Math.hypot(ex, ez), k: 1 / (ex * ex + ez * ez), s: 0 };
});
LEGS.reduce((s, l) => (l.s = s) + l.long, 0);

/** How far inside the island a point is (below 0 = in the sea). */
function onIsland(x: number, z: number): number {
  let best = 1e18;
  let inside = false;
  for (const l of LEGS) {
    const px = x - l.x;
    const pz = z - l.z;
    if (l.z > z !== l.z9 > z && px * l.ez * l.ez < l.ex * pz * l.ez) inside = !inside;
    const t = Math.min(1, Math.max(0, (px * l.ex + pz * l.ez) * l.k));
    const dx = px - l.ex * t;
    const dz = pz - l.ez * t;
    const d = dx * dx + dz * dz;
    if (d < best) best = d;
  }
  return inside ? Math.sqrt(best) : -Math.sqrt(best);
}

/** The road of the race runs along the outline: how far along a place lies (`s`), how far from the middle of the road (`d`), and on which side. */
export interface Roadside {
  s: number;
  d: number;
  sea: boolean;
}
/** The side where the road leaves the island for the pier. */
const PIER = 4;
function roadside(x: number, z: number): Roadside {
  const out: Roadside = { s: 0, d: 1e9, sea: onIsland(x, z) < 0 };
  LEGS.forEach((l, i) => {
    if (i === PIER) return;
    const t = clamp(((x - l.x) * l.ex + (z - l.z) * l.ez) * l.k, 0, 1);
    const d = Math.hypot(x - l.x - l.ex * t, z - l.z - l.ez * t);
    if (d >= out.d) return;
    out.d = d;
    out.s = l.s + t * l.long;
  });
  return out;
}
/** The point `s` along the road. */
function roadAt(s: number): [number, number] {
  let l = LEGS[0];
  for (const q of LEGS) if (q.s <= s) l = q;
  const t = Math.min(1, (s - l.s) / l.long);
  return [l.x + l.ex * t, l.z + l.ez * t];
}

/** Small islands far out, with a few palms each: [x, z, radius, height]. */
const ISLETS: [number, number, number, number][] = [
  [-128, 62, 26, 3.4], [-34, 118, 30, 4.2], [142, 74, 24, 3.6], [168, -78, 30, 5], [38, -152, 34, 4.6], [-150, -112, 30, 4],
];

function land(x: number, z: number): number {
  const d = onIsland(x, z) + 7 + Math.sin(x * 0.11) * 2.2 + Math.cos(z * 0.13) * 2.2;
  let y = shoreline(d);
  y += dunes(x, z) * 3.4 * smooth(d, 5, 22);
  for (const i of ISLETS) {
    const [r, h] = [i[2], i[3]];
    const k = 1 - Math.sqrt((x - i[0]) ** 2 + (z - i[1]) ** 2) / r;
    // (from the bottom of the sea, so there's no edge around them)
    if (k > -0.7) y = Math.max(y, LEVEL - 5.4 + (h + 5.4) * smooth(k + Math.sin(x * 0.4) * 0.05, -0.62, 0.75));
  }
  return y;
}

// ───────────────────────────── who and what is where ─────────────────────────────

/** One bag per world: everything in one sea shares its waves, rings, lamps and materials. */
const bags = new WeakMap<THREE.Object3D, Bag>();
function bagOf(ctx: Ctx): Bag {
  let bag = bags.get(ctx.root);
  if (!bag) {
    const surf = new Surf(ctx);
    bag = new Bag(ctx, SUN, surf);
    bags.set(ctx.root, bag);
    ctx.animate((_dt, t) => {
      NOW.value = t;
      flameClock(t);
      surf.update(t);
    });
  }
  return bag;
}

function birthe(ctx: Ctx, h: Hero): Birthe {
  const { surf, m } = bagOf(ctx);
  const b = new Birthe(ctx.mats, surf, ctx.heightAt, m.paper, ctx.stage);
  const s = h.scale ?? 1;
  // in the sea she floats; if a game wants her on land, she sits on the sand
  b.root.position.set(h.x, h.y ?? Math.max(LEVEL, ctx.heightAt(h.x, h.z)), h.z);
  b.root.rotation.y = h.rot ?? 0;
  b.root.scale.setScalar(s);
  b.reach *= s;
  // the sea shows no shadows; behind a court the arms throw theirs on the sand (and on her)
  if (!ctx.stage) b.root.traverse((o) => void (o.userData.noCast = true));
  ctx.resident(b);
  ctx.add(b.splashes);
  ctx.solid(h.x, h.z, 7 * s, 9 * s);
  return b;
}

const stage: Stage = {
  heroes: [
    { kind: 'birthe', x: 0, z: -18.2 },
    { kind: 'hut', x: 21.2, z: -19.2, rot: -0.42, scale: 0.86, r: 7 },
    { kind: 'lighthouse', x: -38, z: -56, scale: 0.62, rot: 0.5, r: 6 },
    { kind: 'duck', x: -20.5, z: -36, scale: 0.6, rot: -0.55, r: 6 },
  ],
  tour: [
    // over the beach towards the sun, past the castle, eye to eye with Birthe, and by the bar
    shot([25, 5.4, 17], [-10, 5.4, -40], 52),
    shot([-10.5, 5.2, 8.5], [-20.5, 2.2, -11], 46),
    shot([-5.6, 6.3, -5.4], [0.7, 4.3, -18], 54),
    shot([9, 5.6, -6], [21.5, 3.1, -20], 44),
  ],
  ground: bay,
};

export const HAV: WorldDef = {
  theme,
  height: land,
  ground: (mats) => wetSand(mats, LEVEL),
  build(ctx) {
    const bag = bagOf(ctx);
    if (ctx.stage) dressBay(bag, coast);
    else {
      // in a race she sits where the pier bends, and watches who comes round
      if (!ctx.heroes.some((h) => h.kind === 'birthe')) {
        ctx.scatter.block(28, 67, 16);
        birthe(ctx, { kind: 'birthe', x: 28, z: 67, rot: 1.62, scale: 1.2 }).awake = 0.75;
      }
      dressIsland(bag, ISLETS, onIsland, roadside, roadAt);
    }
    bag.finish();
  },
  heroes: {
    birthe: (ctx, h) => void birthe(ctx, h),
    lighthouse: (ctx, h) => lighthouse(bagOf(ctx), h),
    duck: (ctx, h) => duck(bagOf(ctx), h),
    hut: (ctx, h) => hut(bagOf(ctx), h),
  },
  stage,
};
