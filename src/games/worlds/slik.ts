import * as THREE from 'three';
import type { Placement } from '../kit.ts';
import { shot, type Ctx, type Hero, type PlaceOpts, type Stage, type Theme, type WorldDef } from './kit.ts';
import { Signs, flames, iskugle, kagemand, kransekage, lagkage, regnbue, sky, slikpose, slikskovl, tandborste, vaffelbjerg, vaffelis } from './slik-cakes.ts';
import { SEA, cakeTop, hills, icing, layStage, paintShades, sea, stageGround, stageRiver, topEdge, type Shade } from './slik-land.ts';
import { C, Heap, Stuff } from './slik-stuff.ts';
import { KRYMMEL, Sweets } from './slik-sweets.ts';
import { Viggo, bamse } from './viggo.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SLIKLAND – everything can be eaten, and the dentist advises against it. The
//  court lies on top of a layer cake; behind it sits Viggo, the wine-gum bear,
//  a river of chocolate winds past the birthday cake, and between the
//  mountains (ice-cream cones that somebody has dropped) stands a rainbow of
//  sour candy. Bright noon, warm sun from the right, cool light in the shade.
// ─────────────────────────────────────────────────────────────────────────────

const theme: Theme = {
  id: 'slik',
  name: 'Slikland',
  sky: { top: '#2f8fe0', mid: '#7fcaf4', horizon: '#ffe0ea', below: '#cfe6df', disc: { color: '#fff6e0', size: 3, glow: 0.4 }, clouds: { amount: 0.42, light: '#ffffff', dark: '#e6bfd6', scale: 0.9 } },
  sun: { az: 134, el: 44, color: '#ffe6c2', strength: 2.75 },
  hemi: ['#bfe0ff', '#8fcdb4', 0.4],
  env: { strength: 0.42, ground: '#a9dcc6', lamps: [{ dir: [-0.7, 0.5, -0.6], color: '#cfe6ff', strength: 3, size: 0.3 }] },
  fog: ['#e2d3ee', 0.0024],
  exposure: 0.9,
  bloom: [0.22, 0.4, 1.2],
  grade: { contrast: 0.1, saturation: 1.08, vignette: 0.22 },
  ao: [0.75, 1.3],
  rays: 0,
  gravity: 26,
  ground: ['#7fcfae', '#a5e0c6'],
};

// ───────────────────────────── the yard ─────────────────────────────

/**
 * How something grows: its colours, how fine it's made (1 = close by), whether it throws a shadow – and `hid`,
 * the materials that lie on or inside the rest (icing, fillings, bows): nobody would see their own shadow,
 * and drawing it costs as much as the sweet itself.
 */
interface Grow {
  colors?: string[];
  q?: number;
  cast?: boolean;
  hid?: string[];
}

/**
 * Where everything that stands still is collected: two heaps, near the court
 * (with real shadows) and far away (without). Each heap becomes one mesh per
 * material at the end, however many sweets there are.
 */
class Yard {
  readonly near: Sweets;
  readonly far: Sweets;
  readonly signs: Signs;
  readonly shades: Shade[] = [];
  readonly stuff: Stuff;
  private berries: Placement[] = [];
  private fire: { at: THREE.Vector3; h: number }[] = [];

  constructor(readonly ctx: Ctx) {
    this.near = new Sweets(ctx, new Heap(), ctx.stage ? 1 : 0.6);
    this.far = new Sweets(ctx, new Heap(), ctx.stage ? 0.62 : 0.45);
    this.signs = new Signs(this.near);
    this.stuff = Stuff.of(ctx);
  }

  /** Stand on a hero's spot. Far from where people are there's no real shadow, so one is painted. */
  on(h: Hero, height = 0, r = h.r ?? 5, far = this.ctx.stage && Math.hypot(h.x, h.z) > 34): Sweets {
    const { ctx } = this;
    const s = h.scale ?? 1;
    if (far && height) this.shades.push({ x: h.x, z: h.z, r, h: height * s });
    return (far ? this.far : this.near).at(h.x, h.y ?? ctx.heightAt(h.x, h.z), h.z, h.rot ?? 0, s);
  }

  /** Flames and raspberries of something that has just been built (in its own space). */
  burn(s: Sweets, at: [number, number, number][], h: number): void {
    const k = s.b.base.getMaxScaleOnAxis();
    for (const p of at) this.fire.push({ at: new THREE.Vector3(...p).applyMatrix4(s.b.base), h: h * k });
  }
  pick(s: Sweets, list: Placement[]): void {
    const k = s.b.base.getMaxScaleOnAxis();
    const v = new THREE.Vector3();
    for (const p of list) {
      v.set(p.x, p.y, p.z).applyMatrix4(s.b.base);
      this.berries.push({ ...p, x: v.x, y: v.y, z: v.z, scale: p.scale * k });
    }
  }

  /** The same thing in many places. */
  grow(places: Placement[], make: (s: Sweets) => void, o: Grow = {}): THREE.Group {
    const { ctx } = this;
    const s = new Sweets(ctx, new Heap(), o.q ?? 1);
    make(s);
    const g = s.b.many(places, ctx.rng, o.colors);
    g.traverse((m) => {
      const name = ((m as THREE.Mesh).material as THREE.Material | undefined)?.name ?? '';
      if (o.cast === false || o.hid?.includes(name)) m.userData.noCast = true;
    });
    ctx.add(g);
    return g;
  }

  finish(): void {
    const { ctx } = this;
    if (this.berries.length) this.grow(this.berries, (s) => s.hindbaer(), { colors: ['#e0143a', '#c80f3c', '#ea2a3e'], q: ctx.stage ? 0.6 : 0.4, cast: false });
    this.near.b.into(ctx.root);
    for (const m of this.far.b.into(ctx.root)) m.userData.noCast = true;
    if (this.fire.length) ctx.add(flames(this.fire.map((f) => f.at.toArray() as [number, number, number]), this.fire[0].h, this.stuff.time));
  }
}
const yards = new WeakMap<Ctx, Yard>();
function yard(ctx: Ctx): Yard {
  let y = yards.get(ctx);
  if (!y) yards.set(ctx, (y = new Yard(ctx)));
  return y;
}

// ───────────────────────────── heroes ─────────────────────────────

const heroes: WorldDef['heroes'] = {
  /** Vingummi-Viggo on his biscuit. */
  viggo(ctx, h) {
    const y = yard(ctx);
    const k = h.scale ?? 1;
    const ground = h.y ?? ctx.heightAt(h.x, h.z);
    y.near.at(h.x, ground - 0.06, h.z + 0.9 * k, 0.4, [6.1 * k, 2.4 * k, 6.1 * k]).cookie(0.24, 26, '#d9a158');
    const v = new Viggo(ctx);
    v.root.position.set(h.x, ground + 0.5 * k, h.z);
    v.root.rotation.y = h.rot ?? 0;
    v.root.scale.setScalar(k);
    v.reach *= k;
    ctx.resident(v);
    ctx.solid(h.x, h.z, 6 * k, 10 * k);
  },

  /** The birthday cake: r 11.5, 13.2 high + candles. */
  cake(ctx, h) {
    const y = yard(ctx);
    const near = ctx.stage && Math.hypot(h.x, h.z) < 30;
    const s = y.on(h, 13, 10.5 * (h.scale ?? 1), !near);
    const { fire, digits, berries } = lagkage(s, near);
    y.burn(s, [...fire, ...digits], 0.75);
    y.pick(s, berries);
    ctx.solid(h.x, h.z, 10 * (h.scale ?? 1), 14);
  },

  /** A rainbow over a road along x: 22 high, 45 wide (along z), clear for 14 units on each side of the middle. */
  rainbow(ctx, h) {
    const y = yard(ctx);
    const s = y.on(h);
    regnbue(s);
    const base = s.b.base.clone();
    const k = h.scale ?? 1;
    for (const d of [-1, 1])
      for (const [x, z, sc, r] of [[0.4, 19.6, 0.8, 0.2], [-2.6, 21.6, 0.62, 1.4], [2.8, 22.4, 0.55, -0.9]]) {
        const p = new THREE.Vector3(x * d, -0.5, z * d).applyMatrix4(base);
        // the land falls away beside the road
        if (h.y === undefined) p.y = Math.min(p.y, ctx.heightAt(p.x, p.z) - 0.4 * k);
        s.at(p.x, p.y, p.z, (h.rot ?? 0) + r * d + Math.PI / 2, sc * k);
        sky(s, ['#ffffff', '#ffd9e4', '#d9f0ff'][Math.floor(sc * 10) % 3]);
        ctx.solid(p.x, p.z, 3.4 * k, 5);
      }
  },

  /** A row of flødeboller. The one next to Viggo has a bite taken out of it. */
  floedeboller(ctx, h) {
    const y = yard(ctx);
    const row: [number, number, number, () => void][] = [
      [0, 0, 1.02, () => y.near.bitten()],
      [-3.9, 0.4, 1.0, () => y.near.flodebolle(C.choc, 'kokos')],
      [-7.7, -0.1, 1.04, () => y.near.flodebolle('#ee8fab', 'krymmel')],
      [-11.5, 0.6, 1.0, () => y.near.flodebolle('#7a4222', 'stribe', ['#fff4e6'])],
      [-15.2, 0.2, 1.02, () => y.near.flodebolle('#fbe6cf', 'krymmel', ['#4a2412', '#6b3a1e'])],
    ];
    for (const [x, z, s, make] of row) {
      y.near.at(h.x + x, ctx.heightAt(h.x + x, h.z + z) - 0.05, h.z + z, ctx.rng.range(-0.4, 0.4) + 0.2, s, [ctx.rng.range(-0.03, 0.03), ctx.rng.range(-0.03, 0.03)]);
      make();
    }
  },

  /** Almond rings, icing, flags, a cracker: r 4.4, 10.4 high. */
  kransekage(ctx, h) {
    kransekage(yard(ctx).on(h, 10, 3.6));
    ctx.solid(h.x, h.z, 4.2 * (h.scale ?? 1), 10);
  },

  /** The birthday cake-man: he leans back against a marshmallow, his feet towards +z. r 5, 9 high. */
  kagemand(ctx, h) {
    const y = yard(ctx);
    const k = h.scale ?? 1;
    const ground = h.y ?? ctx.heightAt(h.x, h.z);
    const s = y.on({ ...h, z: h.z - 7 * k }, 4, 4.4 * k);
    s.at(h.x, ground, h.z, h.rot ?? 0, k, [-0.8, 0]);
    kagemand(s);
    const a = h.rot ?? 0;
    s.at(h.x - Math.sin(a) * 8.6 * k, ctx.heightAt(h.x, h.z - 8 * k) + 2.7 * k, h.z - Math.cos(a) * 8.6 * k, a + 0.1, 3 * k, [0.12, 1.5]).skumfidus('#f7a3bd', 2.6);
  },

  /** A bag of pick-and-mix that has fallen over: 3.4 × 5.6, 2.6 high. */
  slikpose(ctx, h) {
    const s = yard(ctx).on(h);
    const base = s.b.base.clone();
    slikpose(s);
    const inside = (x: number, y: number, z: number, rot: number, k: number) => {
      const p = new THREE.Vector3(x, y, z).applyMatrix4(base);
      return s.at(p.x, p.y, p.z, rot, k * (h.scale ?? 1));
    };
    inside(-0.8, 0.08, 1.9, 0.4, 0.8).konfekt([C.licorice, '#ee8fab', C.licorice]);
    inside(0.7, 0.08, 1.5, 1.2, 0.8).konfekt([C.lemon, C.licorice, C.lemon]);
    inside(-0.1, 0.08, 0.6, 0.2, 0.9).romkugle([C.white, C.lemon, C.sky, C.berry]);
    inside(-0.2, 0.05, 2.7, -0.5, 0.75).bolsje(C.sky);
    inside(-0.9, 1.0, 1.2, 0.9, 0.7).bolsje('#3fae7c');
  },

  /** The dentist's toothbrush: r 1, 11 high. */
  tandborste(ctx, h) {
    const s = yard(ctx).on(h, 11, 1);
    s.at(h.x, h.y ?? ctx.heightAt(h.x, h.z), h.z, h.rot ?? 0, h.scale ?? 1, [0.06, -0.12]);
    tandborste(s);
    ctx.solid(h.x, h.z, 1.2, 11);
  },
};

// ───────────────────────────── the set around the court ─────────────────────────────

const JELLY = ['#e8213f', '#ffb30f', '#35b35c', '#2f8fe8', '#ff6f3c'];

function buildStage(ctx: Ctx): void {
  const y = yard(ctx);
  const { near, far, signs } = y;
  const { rng } = ctx;
  const G = (x: number, z: number) => ctx.heightAt(x, z);
  const P = (x: number, z: number, scale: number, rot = rng.range(0, 6), lift = 0): Placement => ({ x, y: G(x, z) + lift, z, scale, rot });
  /** Put something from the near heap down here. */
  const put = (x: number, z: number, rot = 0, s: number | [number, number, number] = 1, lift = 0, tip: [number, number] = [0, 0]) => near.at(x, G(x, z) + lift, z, rot, s, tip);

  cakeTop(ctx, (mat, g, color) => near.at(0, 0, 0).add(mat, g, color));

  // ── the edge of the cake: whipped cream, with a gap where Viggo looks over ──
  const cream: Placement[] = [];
  for (let i = 0; i < topEdge.n; i += 6) {
    const [x, z] = [topEdge.x[i] - topEdge.nx[i] * 0.95, topEdge.z[i] - topEdge.nz[i] * 0.95];
    if (z > 3 || (Math.abs(x) < 7.4 && z < 0)) continue;
    cream.push({ x, y: 0, z, scale: 0.66 + 0.06 * Math.sin(i), rot: i });
  }
  y.grow(cream, (s) => s.top('#fff3e4'), { q: 0.75 });

  // ── left: soft things ──
  put(-18.9, -7.3, 0.2, 1.1).skumfidus('#fbe6d8', 1.6);
  put(-16.5, -7.9, 1.2, 1.1).skumfidus('#f48fae', 1.6);
  put(-17.8, -7.7, 0.7, 1.08, 1.7).skumfidus('#fbe8d3', 1.55);
  put(-20.6, -3.4, 0.5, 1, 0, [-0.12, 0]).lakridssnegl(1.7);
  put(-16.9, -4.6, 0.5, 0.86).romkugle();
  put(-18.6, -4.2, 1.9, 0.8).romkugle([C.white, C.lemon, C.sky, C.berry]);
  put(-17.5, -3.0, 0.6, 0.72).romkugle();
  put(-14.9, -6.2, 0.4, 0.82).konfekt([C.licorice, '#ee8fab', C.licorice]);
  put(-14.6, -8.7, -0.3, 0.9, 0, [0, 0.0]).konfektRund('#4fb0ea');
  near.at(0, 0, 0).skumreb([[-21.4, 0.42, 1.2], [-19.6, 0.42, 0.0], [-18.0, 0.42, 0.9], [-16.6, 0.42, 0.1], [-15.2, 0.42, 1.0]], 0.42, 5);
  for (const [x, z, s] of [[-15.0, -3.6, 0.36], [-14.7, -1.9, 0.3], [-15.6, -1.0, 0.34], [-14.9, 2.2, 0.33], [-15.5, 3.4, 0.3], [-13.7, -7.2, 0.3], [-11.2, -8.5, 0.3], [-10.4, -8.8, 0.27]]) put(x, z, rng.range(0, 6), s).pebernod();

  // ── right: the bag, and all that came out of it ──
  put(13.5, -9.0, 0.5, 0.95).vaniljekrans();
  put(14.6, -9.6, 0.2, 0.95, 0.75, [1.05, 0.15]).vaniljekrans('#e6b46a');
  put(16.6, -2.6, -0.5, 0.85).konfekt([C.lemon, C.licorice, C.lemon]);
  put(15.2, -3.9, 0.7, 0.8).konfekt([C.licorice, C.white, C.licorice, C.white]);
  put(15.0, -0.7, 1.1, 0.72).konfektRund('#f27d9e');
  put(17.6, -0.6, 0.9, 0.8, 0, [0, 0]).bolsje(C.berry);
  put(14.9, 1.4, -0.6, 0.66).bolsje('#3fae7c');
  put(14.7, -5.6, 0.3, 0.62).bolsje(C.lemon);
  for (const [x, z] of [[14.6, -2.3], [15.9, 0.5], [16.3, -4.9], [14.4, 3.0], [18.8, -1.8], [14.3, -8.3]]) put(x, z, rng.range(0, 6), 0.52, 0, [rng.range(-0.1, 0.1), 0]).saltpastille();
  for (const [kind, list] of [
    ['oval', [P(16.0, -1.6, 0.85), P(14.2, 0.4, 0.8), P(17.2, -3.5, 0.9), P(18.2, -3.2, 0.9, 1, 0.3)]],
    ['rombe', [P(15.4, -2.9, 0.85), P(16.9, 1.1, 0.8), P(18.0, -4.4, 0.9, 2, 0.35)]],
    ['ring', [P(14.2, -4.6, 0.8), P(16.7, -1.0, 0.85), P(15.6, 2.4, 0.8), P(18.9, -3.7, 0.9)]],
  ] as const)
    y.grow([...list], (s) => s.vingummi(kind), { colors: JELLY });
  put(20.2, 0.4, -2.2, 0.9);
  slikskovl(near);

  put(19.3, -10.7, -0.32);
  signs.skilt(4.5, 2.2, 3.5, [['FREDAGSSLIK', 0.5, '#b3123a'], ['– også om torsdagen!', 0.3, '#43200f']], 0.05);
  put(5.9, -11.1, -0.16);
  signs.skilt(3.7, 1.9, 1.15, [['MANDLEN?', 0.44, '#43200f'], ['Den har jeg ikke set. – V.', 0.27, '#b3123a']], -0.04);

  // ── behind the court, right of Viggo ──
  const mac = (x: number, z: number, s: number, colors: [string, string][]) => colors.forEach(([c, f], i) => put(x + rng.range(-0.14, 0.14), z + rng.range(-0.14, 0.14), i, s, i * 1.98 * s, [rng.range(-0.03, 0.03), rng.range(-0.03, 0.03)]).macaron(c, f));
  mac(9.4, -14.2, 1.05, [['#f08fb0', C.cream], ['#9fdcc0', '#5a2c14'], ['#ffd96a', C.cream]]);
  mac(12.7, -12.9, 0.95, [['#8ecdf0', C.cream]]);
  put(12.9, -12.7, 0.9, 0.92, 2.95, [1.02, 0.1]).doughnut('#ef86a8');
  put(12.4, -17.9, 0.4, 1.25).doughnut('#4a2210', [C.white, C.pink, '#ffe27a']);
  put(12.7, -17.6, 1.4, 1.2, 1.95, [0.05, 0.03]).doughnut('#fff1e4', KRYMMEL);

  // ── along the river: jelly, canes and lollipops ──
  y.grow([P(-6.8, -18.8, 1.9), P(5.9, -20.6, 2.2), P(-9.6, -20.4, 1.3), P(8.6, -23.4, 1.6), P(-25.4, -17.6, 1.9), P(23.9, -20.6, 1.8), P(-22.6, -26.0, 1.5), P(3.0, -29.4, 1.8), P(10.4, -31.6, 2.3), P(27.2, -41.0, 2.6), P(27.0, -58.0, 3.0), P(-24.2, -41.0, 1.8), P(-3.0, -45.0, 2.4)], (s) => s.gumdrop(), { colors: JELLY });
  y.grow([P(15.3, -22.2, 1.0, 2.9), P(24.2, -17.6, 1.15, 0.4), P(-30.4, -21.4, 1.25, 3.0), P(31.0, -30.0, 1.5, 0.2), P(-20.8, -40.6, 1.1, 0.3), P(7.0, -47.0, 1.3, 2.8)], (s) => s.stok(5.4, 0.36), { q: 0.8 });
  const pops: [number, number, number][] = [[-25.0, -12.4, 1.0], [27.0, -13.8, 1.05], [33.5, -36.0, 1.5], [-23.5, -54.0, 1.5], [-9.0, -56.0, 1.4], [30.5, -52.0, 1.6], [38.0, -46.0, 1.7], [-43.0, -38.0, 1.4], [-46.0, -56.0, 1.8], [4.0, -57.0, 1.4], [30.0, -72.0, 1.7], [25.0, -30.0, 1.2]];
  ['#dc1446', '#2a9be0', '#ff8f1a'].forEach((c, k) =>
    y.grow(
      pops.filter((_, i) => i % 3 === k).map(([x, z, s]) => P(x, z, s, rng.range(-0.35, 0.35))),
      (s) => s.pind(5.4, c).swirlDisc(6.6, 1.75, 2 + k, c),
      { q: 0.8 },
    ),
  );

  // ── biscuits across the chocolate ──
  [-0.72, 0.0, 0.72].forEach((side, i) => {
    const p = stageRiver.at(0.345 - i * 0.004 + (i % 2) * 0.005, side);
    near.at(p.x, p.y + 0.02, p.z, i, [1.5, 1.8, 1.5], [0.03, -0.02]).cookie();
  });

  // ── far away ──
  const bake = (list: Placement[], r: number, h: number) => {
    for (const p of list) if (Math.hypot(p.x, p.z) > 30) y.shades.push({ x: p.x, z: p.z, r: r * p.scale, h: h * p.scale });
    return list;
  };
  y.grow(
    bake([P(-16, -60, 1.3), P(-22, -66, 1.7), P(-9, -64, 1.2), P(44, -52, 1.6), P(40, -66, 1.8), P(48, -40, 1.4), P(24, -80, 1.7), P(-34, -70, 1.9), P(-14, -90, 1.8), P(16, -96, 2.0), P(-52, -66, 2.0), P(-4, -112, 2.2), P(38, -92, 2.2)], 1.8, 5),
    (s) => s.candyfloss(),
    { colors: ['#f7a0bf', '#9fd8f7', '#f7a0bf', '#bfe3fa'], cast: false },
  );
  const hills = bake([P(-62, -84, 19), P(-30, -108, 15), P(58, -88, 18), P(74, -56, 15), P(-78, -48, 17), P(40, -128, 20), P(-8, -140, 17), P(86, -110, 24), P(-84, -120, 26), P(-46, -150, 24)], 1, 0.9);
  for (const p of hills) p.y -= p.scale * 0.12;
  y.grow(hills, iskugle, { colors: ['#ee8cab', '#f7cf7e', '#7fd0aa', '#6d3c22', '#ee8cab'], cast: false });
  const bergs: Placement[] = [];
  for (let i = 0; i < 15; i++) {
    const a = -1.9 + (i / 14) * 3.8 + rng.range(-0.07, 0.07);
    const d = i % 2 ? rng.range(178, 205) : rng.range(236, 290);
    const [x, z] = [Math.sin(a) * d, -Math.cos(a) * d];
    bergs.push({ x, y: G(x, z) - 5, z, scale: i % 2 ? rng.range(14, 20) : rng.range(19, 27), rot: rng.range(0, 6), sy: rng.range(0.9, 1.2) });
  }
  y.grow(bergs, vaffelbjerg, { cast: false });
  y.grow(bergs, vaffelis, { colors: ['#f7a3bd', '#fff1dc', '#9fe0c2', '#6d3c22'], cast: false });
  const clouds: Placement[] = [];
  for (let i = 0; i < 9; i++) {
    const a = -1.7 + (i / 8) * 3.4 + rng.range(-0.1, 0.1);
    const d = rng.range(150, 240);
    clouds.push({ x: Math.sin(a) * d, y: rng.range(48, 92), z: -Math.cos(a) * d, scale: rng.range(3, 5.6), rot: rng.range(-0.5, 0.5) - a });
  }
  y.grow(clouds, (s) => sky(s), { colors: ['#ffffff', '#ffcfdd', '#ffe6ee'], cast: false });

  // ── real sprinkles around the court ──
  const lying: Placement[] = [];
  const heaps = [[-16.4, -1.8, 2.2], [-14.6, 3.6, 1.4], [-9.0, -8.4, 1.6], [-13.6, -8.4, 1.5], [15.6, -2.4, 2.4], [14.8, 3.4, 1.5], [9.6, -8.4, 1.6], [1.0, -8.6, 1.5], [17.4, 0.6, 1.8]];
  while (lying.length < 330) {
    const [hx, hz, r] = rng.pick(heaps);
    const a = rng.range(0, 6.28);
    const q = r * rng.range(0.1, 1.35) ** 1.3;
    const [x, z] = [hx + Math.cos(a) * q, hz + Math.sin(a) * q];
    if (Math.max(Math.abs(x) - 12.6, Math.abs(z) - 6.9) < 0.25 || topEdge.distance(x, z) > -1.6) continue;
    lying.push({ x, y: 0.02, z, scale: rng.range(0.62, 0.92), rot: rng.range(0, 6) });
  }
  y.grow(lying, (s) => s.add(s.gloss, s.krymmel(0.1, 0.34), '#ffffff', [0, 0.1, 0]), { colors: KRYMMEL });
  const pearls = lying.splice(0, 40).map((p) => ({ ...p, x: p.x + rng.range(-1.5, 1.5), scale: rng.range(0.13, 0.24) })).filter((p) => Math.abs(p.x) > 12.8 || Math.abs(p.z) > 7);
  y.grow(pearls, (s) => s.add(ctx.mats.get('metal'), new THREE.IcosahedronGeometry(1, 3), '#ffffff', [0, 1, 0]), { colors: ['#f2f4fa', '#f7d98a', '#f2f4fa'] });

  layStage(ctx, y.shades, (mat, g, color) => far.at(0, 0, 0).add(mat, g, color));
  y.finish();
}

// ───────────────────────────── the landscape ─────────────────────────────

function buildLand(ctx: Ctx): void {
  const y = yard(ctx);
  const { density } = ctx;
  const G = (x: number, z: number) => ctx.heightAt(x, z);
  const dry = (x: number, z: number) => G(x, z) > SEA + 1.2;
  // where the lollipops grow, and where the cotton candy
  const wood = (x: number, z: number) => Math.sin(x * 0.045 + 1.7) * Math.cos(z * 0.052 + 0.6) + 0.35 * Math.sin(x * 0.11 - z * 0.09);
  const sow = (n: number, r: number, opt: PlaceOpts, make: (s: Sweets) => void, o: Grow = {}) =>
    y.grow(ctx.place(n, r, { zone: dry, ...opt }), make, { q: 0.4, ...o });

  ctx.add(sea(ctx));
  for (const [x, z, , r] of [...SIGNS.map((q) => [q[0], q[1], 0, 3]), ...BEARS, ...MEN]) ctx.scatter.block(x, z, r);

  // ── big things first ──
  sow(2, 4.6, { scale: [1.0, 1.4], height: 10, lift: -0.2 }, (s) => kransekage(s, 14), { hid: ['glaze'] });
  sow(7, 1.7, { scale: [1.7, 2.8], height: 3.4, lift: -0.1 }, (s) => s.muffin('#fbe3ea', '#4fb0ea'), { hid: ['crumb'] });
  sow(7, 1.7, { scale: [1.6, 3.0], height: 3.4, lift: -0.1 }, (s) => s.muffin('#6b3a1e', '#d3123f'), { hid: ['crumb'] });
  const stack = (a: [string, string], b: [string, string], c: [string, string]) => (s: Sweets) => {
    const base = s.b.base.clone();
    [a, b, c].forEach(([shell, fill], i) => {
      s.b.base.copy(base).multiply(new THREE.Matrix4().makeRotationY(i * 1.3).setPosition(0.12 * Math.sin(i * 2.1), i * 1.98, 0.1 * Math.cos(i * 1.7)));
      s.macaron(shell, fill);
    });
    s.b.base.copy(base);
  };
  sow(8, 1.6, { scale: [1.1, 2.0], height: 6 }, stack(['#ee8fab', C.cream], ['#9fdcc0', '#5a2c14'], ['#ffd96a', C.cream]), { hid: ['cream', 'crumb'] });
  sow(8, 1.6, { scale: [1.0, 1.9], height: 6 }, stack(['#8ecdf0', C.cream], ['#ffd96a', '#c4123c'], ['#ee8fab', '#5a2c14']), { hid: ['cream', 'crumb'] });
  sow(8, 2.4, { scale: [1.1, 2.1], height: 1.6, tilt: 0.25 }, (s) => s.doughnut('#ef86a8'), { hid: ['glaze'] });
  sow(7, 2.4, { scale: [1.1, 1.9], height: 1.6, tilt: 0.25 }, (s) => s.doughnut('#4a2210', [C.white, C.pink, '#ffe27a']), { hid: ['glaze'] });
  sow(8, 1.9, { scale: [1.0, 1.8], height: 3.5 }, (s) => s.flodebolle(C.choc, 'kokos'), { hid: ['bake'] });
  sow(8, 1.9, { scale: [1.0, 1.8], height: 3.5 }, (s) => s.flodebolle('#ee8fab', 'krymmel'), { hid: ['bake'] });
  sow(7, 1.9, { scale: [1.0, 1.8], height: 3.5 }, (s) => s.flodebolle('#7a4222', 'stribe', ['#fff4e6']), { hid: ['bake'] });

  // ── woods ──
  ['#dc1446', '#2a9be0', '#ff8f1a'].forEach((c, k) =>
    sow(13, 1.6, { scale: [1.0, 2.3], height: 8, spot: true, zone: (x, z) => dry(x, z) && wood(x, z) > 0.12 }, (s) => s.pind(5.4, c).swirlDisc(6.6, 1.75, 2 + k, c), { hid: ['paper'] }),
  );
  sow(44, 1.7, { scale: [0.9, 2.1], height: 5.5, zone: (x, z) => dry(x, z) && wood(x, z) < -0.05 }, (s) => s.candyfloss(), { colors: ['#f7a0bf', '#9fd8f7', '#f7a0bf', '#bfe3fa'] });
  sow(26, 1.1, { scale: [0.9, 1.8], height: 5, spot: true }, (s) => s.stok(5.4, 0.36));

  // ── on the ground ──
  sow(54, 1.1, { scale: [0.9, 3.0], height: 1.2, spot: true, lift: -0.08 }, (s) => s.gumdrop(), { colors: JELLY });
  sow(Math.round(30 * density), 1.1, { scale: [0.8, 1.7], height: 1.7, tilt: 0.12 }, (s) => s.skumfidus('#ffffff', 1.6), { colors: ['#fbe8d8', '#f58fb0', '#fbe8d8', '#a9dcf5'] });
  sow(9, 1.8, { scale: [0.9, 1.6], height: 3 }, (s) => s.lakridssnegl(1.6));
  sow(Math.round(14 * density), 1.1, { scale: [1.0, 1.9], height: 1.3 }, (s) => s.konfekt([C.licorice, '#ee8fab', C.licorice, C.lemon]));
  sow(Math.round(10 * density), 1.1, { scale: [0.9, 1.7], height: 2, lift: 0 }, (s) => s.romkugle());
  sow(Math.round(520 * density), 0.3, { scale: [1.2, 2.4], solid: false, gap: 0.2 }, (s) => s.add(s.gloss, s.krymmel(0.1, 0.34), '#ffffff', [0, 0.08, 0]), { colors: KRYMMEL, cast: false });

  signsAlong(y);
  spectators(y);

  horizon(y);
  paintShades(ctx, y.shades);
  y.finish();
}

/** Signs by the road: x, z, which way they face, what they say. */
const SIGNS: readonly [number, number, number, string, string][] = [
  [18, 68.5, -2.2, 'TANDLÆGEN', 'fraråder denne vej'],
  [84, 26, -0.5, 'BADNING FORBUDT', '(det er chokolade)'],
  [64, -45, 1.1, 'SLIK ER IKKE MAD', '– Mor'],
  [-8, -34, 0.4, 'REGNBUEN', 'smages på eget ansvar'],
  [-119, -20, 2.4, 'UDSIGT', '100 % sukker'],
  [-74, 58, 2.0, 'FREDAGSSLIK', '– også om torsdagen!'],
];
/** Viggo's family has come to look: x, z, which way they face, size (× 2.4 = room). */
const BEARS: readonly [number, number, number, number][] = [
  [-26, 69, -2.9, 0.62], [-20.5, 70.5, -2.8, 0.42], [-16.5, 68.6, -2.9, 0.34], [-10, 70, -2.7, 0.56], [2, 70.5, -2.6, 0.44], [6.5, 69, -2.6, 0.32],
  [40, 72, -2.5, 0.5], [44.6, 73, -2.6, 0.34], [83, 8, 1.4, 0.55], [83.6, 13, 1.6, 0.36],
  [22, -20, 1.0, 0.46], [18.6, -17.6, 0.8, 0.34], [-62, -75, 0.3, 0.6], [-56.6, -76, 0.1, 0.4], [-84, -14, -1.9, 0.5], [-83.5, -9.6, -1.7, 0.34],
];
/** Cake-men who wave their flags: x, z, which way they face, room. */
const MEN: readonly [number, number, number, number][] = [
  [-46, 69, 3.0, 4], [30, -32, 1.0, 4], [119, 20, -1.2, 4], [-26, -70, 0.6, 4], [-92, 52, 2.4, 4],
];

function signsAlong(y: Yard): void {
  for (const [x, z, rot, a, b] of SIGNS) {
    y.near.at(x, y.ctx.heightAt(x, z), z, rot, 1.5);
    y.signs.skilt(5.2, 2.5, 2.2, [[a, 0.42, '#b3123a'], [b, 0.3, '#43200f']], 0.04);
    for (const d of [-1, 1]) y.ctx.solid(x + Math.cos(rot) * 2.4 * d, z - Math.sin(rot) * 2.4 * d, 0.5, 6);
  }
  // somebody has to think of the teeth
  y.near.at(24, y.ctx.heightAt(24, 70), 70, -2.4, 0.9, [0.06, -0.12]);
  tandborste(y.near);
  y.ctx.solid(24, 70, 1.2, 10);
}

/** The audience: gummy bears that hop with excitement, and cake-men with flags. */
function spectators(y: Yard): void {
  const { ctx } = y;
  const stand = ([x, z, rot, k]: readonly [number, number, number, number]): Placement => ({ x, y: ctx.heightAt(x, z), z, rot, scale: k });
  const bears = BEARS.map(stand);
  for (const b of bears) ctx.solid(b.x, b.z, 3.6 * b.scale, 10 * b.scale);
  for (const [x, z] of MEN) ctx.solid(x, z, 1.8, 9);
  const crowd = y.grow(bears, bamse, { colors: JELLY, q: 0.5, hid: ['gloss'] });
  y.grow(MEN.map((m) => ({ ...stand(m), scale: 0.72 })), kagemand, { q: 0.4, hid: ['glaze', 'gloss', 'powder'] });
  // everybody in a family has a colour of their own
  const color = new THREE.Color();
  for (const o of crowd.children) bears.forEach((_, i) => (o as THREE.InstancedMesh).setColorAt(i, color.set(JELLY[(i * 2 + 1) % JELLY.length])));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const up = new THREE.Vector3(0, 1, 0);
  const at = new THREE.Vector3();
  const size = new THREE.Vector3();
  ctx.animate((_dt, t) => {
    bears.forEach((b, i) => {
      // small ones hop fast, and nobody hops all the time
      const beat = t * (3.4 / Math.sqrt(b.scale / 0.4)) + i * 1.7;
      const on = THREE.MathUtils.smoothstep(Math.sin(t * 0.5 + i * 2.3), -0.4, 0.1);
      const hop = Math.abs(Math.sin(beat)) * on;
      const tall = 1 + 0.16 * (hop - 0.4) * on + 0.02 * Math.sin(t * 2 + i);
      m.compose(at.set(b.x, b.y + hop * 2.2 * b.scale, b.z), q.setFromAxisAngle(up, b.rot + 0.1 * Math.sin(t * 0.9 + i)), size.set(b.scale / Math.sqrt(tall), b.scale * tall, b.scale / Math.sqrt(tall)));
      for (const o of crowd.children) (o as THREE.InstancedMesh).setMatrixAt(i, m);
    });
    for (const o of crowd.children) (o as THREE.InstancedMesh).instanceMatrix.needsUpdate = true;
  });
}

/** What stands at the edge of the world: mountains, hills and clouds. */
function horizon(y: Yard): void {
  const { ctx } = y;
  const { rng } = ctx;
  /** The world's own ground rises towards its edge, and heightAt doesn't know about that. */
  const ground = (x: number, z: number) => ctx.heightAt(x, z) + THREE.MathUtils.smoothstep(Math.max(Math.abs(x), Math.abs(z)), ctx.extent + 60, ctx.extent + 260) ** 2 * 70;
  const ring = (n: number, from: number, to: number, scale: [number, number], sink: number): Placement[] =>
    [...Array(n).keys()].map((i) => {
      const a = ((i + rng.range(-0.3, 0.3)) / n) * Math.PI * 2;
      const d = ctx.extent + rng.range(from, to);
      const k = rng.range(...scale);
      const [x, z] = [Math.sin(a) * d, Math.cos(a) * d];
      // on a slope it's the lowest side that counts: nothing may hang in the air
      let low = ground(x, z);
      for (let j = 0; j < 8; j++) low = Math.min(low, ground(x + Math.sin(j * 0.785) * k, z + Math.cos(j * 0.785) * k));
      return { x, z, y: low - sink * k, scale: k, rot: rng.range(0, 6), sy: rng.range(0.9, 1.2) };
    });
  y.grow(ring(15, 62, 100, [13, 24], 0.08), iskugle, { colors: ['#ee8cab', '#f7cf7e', '#7fd0aa', '#6d3c22', '#ee8cab'], q: 0.4, cast: false });
  const bergs = ring(22, 130, 215, [24, 50], 0.03);
  y.grow(bergs, vaffelbjerg, { q: 0.6, cast: false });
  y.grow(bergs, vaffelis, { colors: ['#f7a3bd', '#fff1dc', '#9fe0c2', '#6d3c22'], q: 0.4, cast: false });
  const clouds = ring(12, 40, 160, [4, 8], 0).map((p) => ({ ...p, y: rng.range(60, 120), sy: 1 }));
  y.grow(clouds, (s) => sky(s), { colors: ['#ffffff', '#ffcfdd', '#ffe6ee'], q: 0.6, cast: false });
}

const stage: Stage = {
  heroes: [
    { kind: 'viggo', x: 0, z: -14.9, r: 7, scale: 0.95 },
    { kind: 'floedeboller', x: -7.9, z: -13.4 },
    { kind: 'kransekage', x: 18.4, z: -16.8, scale: 0.92, rot: 0.3 },
    { kind: 'slikpose', x: 18.5, z: -7.2, rot: -0.72, scale: 0.92 },
    { kind: 'cake', x: -35, z: -43.5, r: 15, scale: 0.62, rot: 0.45 },
    { kind: 'rainbow', x: 18.4, z: -51, y: -4.5, r: 4, scale: 0.4, rot: Math.PI / 2 },
    { kind: 'kagemand', x: -14.0, z: -38.4, y: -2.9, scale: 0.7, rot: 0.12 },
    { kind: 'tandborste', x: 28.6, z: -25, rot: -0.5, scale: 0.92 },
  ],
  tour: [shot([-47, 16, 12], [0, -3, -46], 54), shot([-20.5, 4.6, -21], [-12, -2.2, -40], 50), shot([-10.5, 6.4, -4.5], [-2.5, 3.2, -19], 48), shot([6, 6.2, -2.4], [0, 4.4, -15], 44), shot([3, 10, 14], [0, 1.5, -8], 42)],
  ground: (x, z) => stageGround(x, z),
};

export const SLIK: WorldDef = {
  theme,
  height: hills,
  ground: (mats) => icing(mats),
  build: (ctx: Ctx) => (ctx.stage ? buildStage(ctx) : buildLand(ctx)),
  heroes,
  stage,
};
