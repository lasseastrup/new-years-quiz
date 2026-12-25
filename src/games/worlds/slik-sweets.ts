import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { ball, cyl, pill, plate, ring, star, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import type { Rng } from '../kit.ts';
import { box, type Ctx } from './kit.ts';
import { C, Outline, Stuff, type Heap, copies, drips, glazeCap, join, layer, rosette, rounded, sheet, split, twist } from './slik-stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The sweets. Every one is made in its own small space (standing on y = 0)
//  and goes into a Heap, wherever that points at the moment: one of them on
//  the stage, or a hundred of them along the race track.
//
//  Most of them are Danish: flødeboller (marshmallow domes in chocolate),
//  skumfiduser, lakridskonfekt, saltpastiller, romkugler, pebernødder,
//  vaniljekranse … the shelf at the kiosk on a Friday.
// ─────────────────────────────────────────────────────────────────────────────

const { lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;

/** The colours of hundreds and thousands. */
export const KRYMMEL = [C.white, C.lemon, C.sky, C.berry, '#6fcf9f'];

let bitten: [THREE.BufferGeometry, THREE.BufferGeometry] | null = null;
/** Made once per evening: coarse and fine. */
const candyfloss: [THREE.BufferGeometry | null, THREE.BufferGeometry | null] = [null, null];

/** The outline of a flødebolle: how wide it is at a height. */
const domeR = (y: number) => {
  const t = THREE.MathUtils.clamp((y - 0.2) / 3.3, 0, 1);
  return 1.66 * Math.pow(Math.max(0, 1 - Math.pow(t, 2.5)), 0.56) * (0.93 + 0.07 * Math.sin(Math.min(1, t * 4) * Math.PI * 0.5));
};

export class Sweets {
  readonly stuff: Stuff;
  readonly gloss: THREE.Material;
  readonly rng: Rng;

  constructor(
    readonly ctx: Ctx,
    public b: Heap,
    /** How finely things are made: 1 = to stand next to the court, less = to drive past. */
    readonly q = 1,
  ) {
    this.stuff = Stuff.of(ctx);
    this.gloss = ctx.mats.get('gloss');
    this.rng = ctx.rng;
  }

  private seg(n: number): number {
    return Math.max(5, Math.round(n * this.q));
  }

  /** The next thing stands here. */
  at(x: number, y: number, z: number, rot = 0, s: V3 | number = 1, tip: [number, number] = [0, 0]): this {
    // turned first, then tipped: `tip` is measured from the front, whatever way the thing faces
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromEuler(new THREE.Euler(tip[0], 0, tip[1])).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), rot)));
    this.b.at([x, y, z], [e.x, e.y, e.z], s);
    return this;
  }

  /** Like Heap.add, but a paint function sees the sweet's own space. */
  add(mat: THREE.Material, g: THREE.BufferGeometry, paint: Paint, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    if (typeof paint === 'function') {
      const inv = this.b.base.clone().invert();
      const v = new THREE.Vector3();
      const fn = paint;
      paint = (x, y, z, out) => {
        v.set(x, y, z).applyMatrix4(inv);
        fn(v.x, v.y, v.z, out);
      };
    }
    this.b.add(mat, g, paint, pos, rot, scale);
    return this;
  }

  /** Lots of small things on a surface: `where` gives a point and which way is out (or nothing). */
  strew(mat: THREE.Material, small: THREE.BufferGeometry, n: number, colors: readonly string[], where: (i: number) => [V3, V3] | null, size: [number, number] = [0.8, 1.2]): this {
    const { rng } = this;
    const lists = colors.map((): THREE.Matrix4[] => []);
    const [t, u, m] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
    for (let i = 0; i < n; i++) {
      const w = where(i);
      if (!w) continue;
      u.set(...w[1]).normalize();
      t.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).cross(u).normalize();
      m.crossVectors(t, u);
      const s = rng.range(...size);
      lists[Math.floor(rng.next() * lists.length)].push(new THREE.Matrix4().makeBasis(t, u, m).scale(new THREE.Vector3(s, s, s)).setPosition(...w[0]));
    }
    lists.forEach((l, i) => l.length && this.b.add(mat, copies(small, l), colors[i]));
    return this;
  }
  /** One sprinkle, lying down. */
  krymmel(r = 0.06, len = 0.2): THREE.BufferGeometry {
    return new THREE.CapsuleGeometry(r, len, this.q > 0.7 ? 2 : 1, this.q > 0.7 ? 6 : 4).rotateZ(Math.PI / 2);
  }

  // ───────────────────────────── chocolate and foam ─────────────────────────────

  /** A flødebolle: foam in a chocolate shell on a wafer. 3.5 high, 1.7 wide each way. */
  flodebolle(color: string = C.choc, top: 'kokos' | 'krymmel' | 'stribe' | 'glat' = 'glat', topColors: readonly string[] = KRYMMEL): this {
    const { stuff, rng } = this;
    const w = rng.range(0, 9);
    this.add(stuff.bake, turned([[0, 0], [1.6, 0], [1.72, 0.06], [1.72, 0.17], [1.6, 0.24], [0, 0.24]], this.seg(40)), '#e0a761');
    const shell = sheet(
      this.seg(48),
      this.seg(26),
      (u, v, out) => {
        const a = u * TAU;
        const y = 3.5 - 3.32 * Math.pow(v, 1.0) * (0.55 + 0.45 * v);
        const r = domeR(y) * (1 + 0.012 * Math.sin(a * 3 + w) + 0.01 * Math.sin(a * 5 + y * 2 + w)) + (y < 0.36 ? 0.06 : 0);
        out.set(Math.cos(a) * r + (3.5 - y < 0.6 ? 0.05 : 0), y, Math.sin(a) * r);
      },
      { wrap: true },
    );
    this.add(stuff.choc, shell, color);
    const on = (y0: number): [V3, V3] => {
      const y = lerp(y0, 3.49, Math.pow(rng.next(), 0.75));
      const a = rng.range(0, TAU);
      const r = domeR(y);
      const slope = (domeR(y - 0.05) - domeR(y + 0.05)) / 0.1;
      return [[Math.cos(a) * r, y, Math.sin(a) * r], [Math.cos(a), slope, Math.sin(a)]];
    };
    if (top === 'kokos') this.strew(stuff.powder, new THREE.BoxGeometry(0.3, 0.05, 0.09), Math.round(210 * this.q), [C.white, '#fff8ee'], () => on(1.5), [0.6, 1.25]);
    if (top === 'krymmel') this.strew(this.gloss, this.krymmel(0.055, 0.19), Math.round(120 * this.q), topColors, () => on(1.9));
    if (top === 'stribe') {
      const pts: V3[] = [];
      for (let i = 0; i <= 13; i++) {
        const x = -1.3 + (i / 13) * 2.6;
        for (const s of i % 2 ? [-1, 1] : [1, -1]) {
          const z = s * 0.95 * Math.sqrt(Math.max(0, 1 - (x / 1.45) ** 2));
          const r = Math.hypot(x, z);
          let y = 3.5;
          while (y > 0.5 && domeR(y) < r) y -= 0.05;
          pts.push([x, y + 0.02, z]);
        }
      }
      this.add(stuff.glaze, taper(pts, [0.06, 0.075, 0.07, 0.075, 0.06], 6, this.seg(120)), topColors[0]);
    }
    return this;
  }

  /** Somebody couldn't wait: the same with a bite taken out of it (front, right). */
  bitten(): this {
    const { stuff } = this;
    if (!bitten) {
      const c = new Clay([-1.9, 0.1, -1.9], [1.9, 3.75, 1.9], 0.09);
      const outer = (x: number, y: number, z: number) => Math.max(0.22 - y, (Math.hypot(x, z) - domeR(Math.min(3.49, y))) * 0.8 + Math.max(0, y - 3.49));
      c.shape([-1.7, 0.2, -1.7], [1.7, 3.55, 1.7], C.choc, 0, outer);
      const foam = '#fff4e4';
      // one big bite, and the teeth along its edge
      c.scoop([1.25, 3.0, 1.15], [1.25, 1.2, 1.2], foam, 0.05);
      for (let i = 0; i < 6; i++) {
        const a = -0.55 + i * 0.52;
        c.scoop([0.62 + Math.cos(a) * 0.62 - 0.1, 2.35 + Math.sin(a) * 0.1 + i * 0.13, 0.62 + Math.sin(a) * 0.72], [0.36, 0.42, 0.36], foam, 0.06);
      }
      c.warp((d, x, y, z) => d + (outer(x, y, z) < -0.12 ? 0.02 * Math.sin(x * 11 + y * 5) * Math.sin(z * 9 - y * 7) : 0));
      const dark = new THREE.Color(C.choc);
      const white = new THREE.Color(foam);
      c.tint((k, x, y, z) => k.copy(outer(x, y, z) > -0.15 ? dark : white));
      bitten = split(c.skin(), (r) => r > 0.4);
    }
    const [foam, shell] = bitten;
    this.add(stuff.bake, turned([[0, 0], [1.6, 0], [1.72, 0.06], [1.72, 0.17], [1.6, 0.24], [0, 0.24]], 40), '#e0a761');
    this.add(stuff.choc, shell, C.choc);
    this.add(stuff.cream, foam, '#fff4e4');
    return this;
  }

  /** A romkugle: rolled in chocolate sprinkles. Radius 1. */
  romkugle(colors: readonly string[] = ['#2c140a', '#4a2412', '#6b3a1e']): this {
    const { rng } = this;
    this.add(this.stuff.choc, ball(0.97, this.seg(26), this.seg(18)), '#3a1b0d', [0, 0.95, 0]);
    // from far away fewer and bigger ones look the same
    const small = this.q > 0.7 ? this.krymmel(0.05, 0.22) : this.krymmel(0.08, 0.32);
    return this.strew(this.stuff.choc, small, Math.round((this.q > 0.7 ? 420 : 160) * this.q), colors, () => {
      const v = new THREE.Vector3(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
      return v.y < -0.9 ? null : [[v.x * 0.99, 0.95 + v.y * 0.99, v.z * 0.99], [v.x, v.y, v.z]];
    });
  }

  // ───────────────────────────── from the baker ─────────────────────────────

  /** A macaron: two shells with ruffled feet and cream between. 2 high, 1.4 wide each way. */
  macaron(color: string, fill: string = C.cream): this {
    const { stuff } = this;
    const n = this.seg(40);
    this.add(stuff.cream, turned([[0, 0.74], [1.16, 0.74], [1.24, 0.86], [1.26, 1.0], [1.24, 1.14], [1.16, 1.26], [0, 1.26]], n), fill);
    for (const s of [1, -1]) {
      const g = turned([[1.2, 0.3], [1.33, 0.38], [1.36, 0.5], [1.3, 0.66], [1.12, 0.82], [0.8, 0.94], [0.4, 0.99], [0, 1.0]], n);
      this.add(stuff.powder, g, color, [0, 1, 0], [s < 0 ? Math.PI : 0, 0, 0]);
      const w = this.rng.range(0, 9);
      const foot = sheet(
        this.seg(84),
        this.q > 0.5 ? 5 : 3,
        (u, v, out) => {
          const a = u * TAU;
          const bump = 0.04 * Math.sin(a * 31 + w) + 0.035 * Math.sin(a * 19 + w * 2);
          const r = 1.27 + Math.sin(v * Math.PI) * (0.1 + bump);
          out.set(Math.cos(a) * r, 0.42 - v * 0.24 + bump * 0.6, Math.sin(a) * r);
        },
        { wrap: true },
      );
      this.add(stuff.crumb, foot, color, [0, 1, 0], [s < 0 ? Math.PI : 0, 0, 0]);
    }
    return this;
  }

  /** A doughnut lying down: 2.3 wide each way, 1.6 high. */
  doughnut(glaze: string, sprinkles: readonly string[] | null = KRYMMEL): this {
    const { stuff, rng } = this;
    const [R, r] = [1.5, 0.78];
    const brown = new THREE.Color(C.bake);
    const pale = new THREE.Color('#f3cf92');
    this.add(stuff.bake, ring(R, r, this.seg(48), this.seg(20)).rotateX(Math.PI / 2), (_x, y, _z, out) => out.copy(brown).lerp(pale, Math.exp(-(((y - r) / 0.17) ** 2))), [0, r, 0]);
    const w = [rng.range(0, 9), rng.range(0, 9), rng.range(0, 9)];
    const edge = (a: number) => 1.42 + 0.24 * Math.sin(a * 5 + w[0]) + 0.2 * Math.sin(a * 8 + w[1]) + 0.12 * Math.sin(a * 13 + w[2]);
    const n = this.seg(22);
    this.add(
      stuff.glaze,
      sheet(
        this.seg(80),
        n,
        (u, v, out) => {
          const a = u * TAU;
          const k = v * 2 - 1;
          const f = k * (k > 0 ? edge(a) : 1.25 + 0.12 * Math.sin(a * 6 + w[1]));
          const t = r + 0.13 * rounded(1 - Math.abs(k), 0.22) - 0.03;
          const q = R + Math.sin(f) * t;
          out.set(Math.cos(a) * q, r + Math.cos(f) * t, Math.sin(a) * q);
        },
        { wrap: true, flip: false },
      ),
      glaze,
    );
    if (sprinkles)
      this.strew(this.gloss, this.krymmel(0.05, 0.19), Math.round(130 * this.q), sprinkles, () => {
        const a = rng.range(0, TAU);
        const f = rng.range(-1, 1) * 1.0;
        const [s, c] = [Math.sin(f), Math.cos(f)];
        return [[Math.cos(a) * (R + s * (r + 0.11)), r + c * (r + 0.11), Math.sin(a) * (R + s * (r + 0.11))], [Math.cos(a) * s, c, Math.sin(a) * s]];
      });
    return this;
  }

  /** A biscuit with lumps of chocolate in it. Radius 1, `h` high. */
  cookie(h = 0.24, chips = 11, color: string = C.bake): this {
    const { stuff, rng } = this;
    const w = rng.range(0, 9);
    const top = (x: number, z: number) => h * (1 - 0.35 * Math.pow(Math.hypot(x, z), 4)) + 0.035 * Math.sin(x * 5 + w) * Math.cos(z * 4.4 - w);
    this.add(
      stuff.bake,
      sheet(
        this.seg(48),
        this.seg(12),
        (u, v, out) => {
          const a = u * TAU;
          const rim = 1 + 0.03 * Math.sin(a * 3 + w) + 0.02 * Math.sin(a * 7 + w * 2);
          const r = v < 0.72 ? (v / 0.72) * 0.93 : 0.93 + 0.07 * Math.sin(((v - 0.72) / 0.28) * Math.PI);
          const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
          const y = v < 0.72 ? top(x, z) : lerp(top(x, z), 0, (v - 0.72) / 0.28);
          out.set(x * rim, y, z * rim);
        },
        { wrap: true },
      ),
      color,
    );
    for (let i = 0; i < chips; i++) {
      const a = i * 2.4 + w;
      const r = 0.86 * Math.sqrt((i + 0.6) / chips);
      const [x, z] = [Math.cos(a) * r, Math.sin(a) * r];
      const s = rng.range(0.085, 0.15);
      this.add(stuff.choc, ball(1, this.seg(9), this.seg(6)), i % 4 === 3 ? '#5e3017' : '#3a1a0c', [x, top(x, z) + s * 0.15, z], [rng.range(-0.4, 0.4), a, rng.range(-0.4, 0.4)], [s * 1.25, s * 0.75, s]);
    }
    return this;
  }

  /** A vaniljekrans: a ring of piped butter dough. Lies down, 1.55 wide each way. */
  vaniljekrans(color = '#edc27c'): this {
    const n = 14;
    const pts: V3[] = [...Array(n).keys()].map((i) => [Math.cos((i / n) * TAU) * 1.12, 0.4, Math.sin((i / n) * TAU) * 1.12]);
    const [g] = twist(pts, 0.42, { colors: 1, turns: 4, lobes: 6, dent: 0.3, rings: this.seg(110), sides: this.seg(36), closed: true });
    return this.add(this.stuff.bake, g, color);
  }

  /** A pebernød: a spiced biscuit no bigger than a nut. */
  pebernod(): this {
    return this.add(this.stuff.bake, turned([[0, 0], [0.78, 0], [0.96, 0.14], [1, 0.34], [0.86, 0.64], [0.5, 0.86], [0, 0.93]], this.seg(16)), this.rng.pick(['#b8743a', '#a9652a', '#c4854a']));
  }

  // ───────────────────────────── liquorice, marshmallow, boiled sweets ─────────────────────────────

  /** A liquorice wheel standing on its edge, facing +z. Radius `r`. */
  lakridssnegl(r = 1.6): this {
    const turns = 4.4;
    const rope = 0.17 * (r / 1.6);
    const pts = (off: number): V3[] => {
      const out: V3[] = [];
      for (let i = 0; i <= 70; i++) {
        const t = i / 70;
        const a = t * turns * TAU;
        const q = 0.12 * r + t * (r - rope - 0.12 * r) + off;
        out.push([Math.cos(a) * q, r + Math.sin(a) * q, 0]);
      }
      // the end hangs loose
      out.push([Math.cos(turns * TAU) * r + rope * 2.5, r + rope * 3.5, 0.06]);
      return out;
    };
    for (const z of [-rope * 0.9, rope * 0.9]) {
      const [g] = twist(pts(0), rope, { colors: 1, turns: 0, rings: this.seg(230), sides: this.seg(10) });
      this.add(this.gloss, g, C.licorice, [0, 0, z]);
    }
    return this;
  }

  /** Lakridskonfekt: slabs of liquorice and sugar paste. About 1.3 each way. */
  konfekt(colors: readonly string[], w = 1.3, d = 1.3): this {
    const h = 0.32;
    colors.forEach((c, i) => {
      const dark = c === C.licorice;
      this.add(dark ? this.gloss : this.stuff.powder, box(w * (dark ? 0.985 : 1), h * 0.985, d * (dark ? 0.985 : 1), dark ? 0.05 : 0.09, this.q > 0.7 ? 3 : 1), c, [0, h * (i + 0.5), 0]);
    });
    return this;
  }

  /** The round kind of lakridskonfekt: rolled in tiny sugar balls, with liquorice in the middle. Stands on its edge, facing +z. */
  konfektRund(color: string): this {
    this.add(this.stuff.powder, turned([[0.42, -0.36], [0.8, -0.36], [0.94, -0.26], [0.96, 0], [0.94, 0.26], [0.8, 0.36], [0.42, 0.36]], this.seg(30)).rotateX(Math.PI / 2), color, [0, 0.96, 0]);
    this.add(this.gloss, cyl(0.45, 0.45, 0.76, this.seg(20)).rotateX(Math.PI / 2), C.licorice, [0, 0.96, 0]);
    const { rng } = this;
    return this.strew(this.stuff.powder, new THREE.IcosahedronGeometry(0.075, this.q > 0.7 ? 1 : 0), Math.round(230 * this.q), [color], () => {
      const a = rng.range(0, TAU);
      if (rng.chance(0.55)) return [[Math.cos(a) * 0.95, 0.96 + Math.sin(a) * 0.95, rng.range(-0.3, 0.3)], [Math.cos(a), Math.sin(a), 0]];
      const r = rng.range(0.5, 0.9);
      const s = rng.chance(0.7) ? 1 : -1;
      return [[Math.cos(a) * r, 0.96 + Math.sin(a) * r, s * 0.35], [0, 0, s]];
    });
  }

  /** A saltpastille: a small dusty rhombus of salt liquorice, lying down. */
  saltpastille(): this {
    const g = plate(
      (s) => {
        s.moveTo(-1, 0);
        s.lineTo(0, -0.62);
        s.lineTo(1, 0);
        s.lineTo(0, 0.62);
      },
      0.24,
      0.09,
    ).rotateX(-Math.PI / 2);
    return this.add(this.stuff.powder, g, '#2b2730', [0, 0.21, 0]);
  }

  /** A skumfidus: soft and round at the edges. Stands up, radius 1, `h` high. */
  skumfidus(color: string, h = 1.7): this {
    const e = 0.26;
    const pts: [number, number][] = [[0, 0]];
    for (let i = 0; i <= 5; i++) pts.push([1 - e + Math.sin((i / 5) * Math.PI * 0.5) * e, e - Math.cos((i / 5) * Math.PI * 0.5) * e]);
    pts.push([1.035, h * 0.5]);
    for (let i = 5; i >= 0; i--) pts.push([1 - e + Math.sin((i / 5) * Math.PI * 0.5) * e, h - e + Math.cos((i / 5) * Math.PI * 0.5) * e]);
    pts.push([0, h - 0.03]);
    return this.add(this.stuff.powder, turned(pts, this.seg(34)), color);
  }

  /** A braided rope of skumfidus in four colours, along these points. */
  skumreb(points: V3[], r = 0.5, turns = 3, colors: readonly string[] = [C.pink, C.white, '#ffe27a', '#9ad6f2']): this {
    const parts = twist(points, r, { colors: colors.length, turns, lobes: colors.length, dent: 0.24, rings: this.seg(90), sides: this.seg(40) });
    parts.forEach((g, i) => this.add(this.stuff.powder, g, colors[i]));
    return this;
  }

  /** A walking stick of candy in party colours: `h` high, the hook bends towards +x. */
  stok(h = 5, r = 0.34, colors: readonly string[] = [C.white, '#f0559a', C.white, C.lemon], share = [0.32, 0.42, 0.14, 0.12]): this {
    const k = r * 3.1;
    const pts: V3[] = [[0, -0.2, 0], [0, (h - k) * 0.5, 0], [0, h - k - 0.05, 0]];
    for (let i = 0; i <= 8; i++) {
      const a = Math.PI - (i / 8) * Math.PI * 1.12;
      pts.push([k + Math.cos(a) * k, h - k + Math.sin(a) * k, 0]);
    }
    const parts = twist(pts, (t) => r * (t > 0.985 ? 0.8 : 1), { colors: colors.length, turns: h * 0.62, share, rings: this.seg(100), sides: this.seg(26) });
    parts.forEach((g, i) => this.add(this.gloss, g, colors[i]));
    const end = pts[pts.length - 1];
    return this.add(this.gloss, ball(r * 0.86, this.seg(14), this.seg(10)), C.white, end);
  }

  /** The stick of a lollipop with a bow round its neck (the swirl itself is made with `swirlDisc`). */
  pind(h: number, bow: string | null = null, r = 0.13): this {
    this.add(this.stuff.powder, cyl(r, r, h, this.seg(12)).translate(0, h / 2, 0), C.white);
    if (!bow) return this;
    const y = h - 1.95;
    for (const s of [-1, 1]) {
      const loop = sheet(10, 4, (u, v, out) => {
        const a = u * TAU;
        out.set(s * (0.08 + (1 - Math.cos(a)) * 0.34), y + Math.sin(a) * 0.3 * (u < 0.5 ? 1 : 0.75), (v - 0.5) * 0.3 * (0.4 + (1 - Math.cos(a)) * 0.4) + 0.12);
      });
      this.add(this.stuff.paper, loop, bow);
      const tail = sheet(4, 6, (u, v, out) => {
        out.set(s * (0.06 + v * 0.42 + u * 0.2), y - v * 0.95, 0.16 + Math.sin(v * 4) * 0.06);
      });
      this.add(this.stuff.paper, tail, bow);
    }
    return this.add(this.stuff.paper, ball(0.16, 10, 8), bow, [0, y, 0.16]);
  }

  /** The disc of a swirl lollipop, `h` above the ground (only for `many()`: its pattern is measured from the origin). */
  swirlDisc(h: number, r: number, arms = 3, color = '#ffffff'): this {
    const g = turned([[0, -0.3], [r * 0.78, -0.3], [r * 0.93, -0.22], [r, -0.08], [r, 0.08], [r * 0.93, 0.22], [r * 0.78, 0.3], [0, 0.3]], this.seg(52)).rotateX(Math.PI / 2);
    return this.add(this.stuff.swirl(h, r, arms), g, color, [0, h, 0]);
  }

  /** A gumdrop of jelly with sugar on. Radius 1, 1.25 high (only for `many()`: the light is measured from the origin). */
  gumdrop(milk = 1): this {
    const m = this.stuff.jelly(`drop${milk}`, { blobs: [[[0, 0.3, 0], [1.06, 1.0, 1.06]]], deep: 0.62, milk, sugar: 0.85, grain: 13, rough: 0.35 });
    return this.add(m, turned([[0, 0], [0.86, 0], [0.98, 0.08], [1.0, 0.22], [0.93, 0.55], [0.8, 0.86], [0.6, 1.1], [0.32, 1.23], [0, 1.27]], this.seg(34)), '#ffffff');
  }

  /** A wine gum, lying down (only for `many()`). About 1 each way. */
  vingummi(kind: 'oval' | 'rombe' | 'ring'): this {
    const m = this.stuff.jelly(`gum-${kind}`, { blobs: [[[0, 0.3, 0], [kind === 'oval' ? 0.9 : 1.02, 0.42, 0.72]]], deep: 0.5, milk: 1.1, rough: 0.3 });
    if (kind === 'ring') return this.add(m, ring(0.66, 0.3, this.seg(30), this.seg(14)).rotateX(Math.PI / 2), '#ffffff', [0, 0.28, 0]);
    const g = plate(
      (s) => {
        if (kind === 'oval') s.absellipse(0, 0, 0.72, 0.46, 0, TAU, false, 0);
        else {
          s.moveTo(-0.85, 0);
          s.lineTo(0, -0.55);
          s.lineTo(0.85, 0);
          s.lineTo(0, 0.55);
        }
      },
      0.24,
      0.14,
    ).rotateX(-Math.PI / 2);
    this.add(m, g, '#ffffff', [0, 0.26, 0]);
    // a pattern is pressed into the top, as on real ones
    if (kind === 'oval') return this.add(m, ring(0.34, 0.05, this.seg(24), 6).rotateX(Math.PI / 2), '#ffffff', [0, 0.52, 0], [0, 0, 0], [1.4, 1, 0.8]);
    return this.add(m, plate((s) => star(s, 0.26, 0.5), 0.1, 0.03).rotateX(-Math.PI / 2), '#ffffff', [0, 0.53, 0]);
  }

  /** A raspberry: a heap of tiny balls (only for `many()`). Radius 0.5. */
  hindbaer(): this {
    const m = this.stuff.jelly('baer', { blobs: [[[0, 0.5, 0], [0.5, 0.56, 0.5]]], deep: 0.4, milk: 1.2, rough: 0.35 });
    const at: THREE.Matrix4[] = [];
    for (let j = 0; j < 5; j++) {
      const y = 0.16 + j * 0.185;
      const r = 0.42 * Math.sqrt(Math.max(0.04, 1 - ((y - 0.42) / 0.62) ** 2));
      const n = [8, 9, 8, 6, 1][j];
      for (let i = 0; i < n; i++) {
        const a = ((i + (j % 2) * 0.5) / n) * TAU;
        at.push(new THREE.Matrix4().makeScale(0.155, 0.155, 0.155).setPosition(Math.cos(a) * (n === 1 ? 0 : r), y, Math.sin(a) * (n === 1 ? 0 : r)));
      }
    }
    return this.add(m, copies(new THREE.IcosahedronGeometry(1, this.q > 0.7 ? 2 : this.q > 0.5 ? 1 : 0), at), '#ffffff');
  }

  /** A swirl of whipped cream. Radius 1, 1.35 high. */
  top(color: string = C.cream, h = 1.35): this {
    // seven ridges want at least three points each, or it turns into a cone
    return this.add(this.stuff.cream, rosette(h, 7, 0.3, Math.max(21, this.seg(56)), this.seg(13)), color);
  }

  /** A cupcake in its paper. 1.5 wide each way, 3.6 high. */
  muffin(cream: string, paper: string): this {
    const { stuff } = this;
    const n = this.seg(120);
    this.add(
      stuff.paper,
      sheet(n, 3, (u, v, out) => {
        const a = u * TAU;
        const r = lerp(1.38, 1.0, v) * (1 + 0.035 * Math.cos(a * 30));
        out.set(Math.cos(a) * r, lerp(1.4, 0, v) + (v === 0 ? 0.05 * Math.cos(a * 30) : 0), Math.sin(a) * r);
      }, { wrap: true }),
      paper,
    );
    this.add(stuff.crumb, turned([[1.3, 1.25], [1.42, 1.45], [1.36, 1.66], [0, 1.9]], this.seg(30)), '#a86a35');
    this.add(stuff.cream, rosette(1.75, 7, 0.8, this.seg(56), this.seg(20)), cream, [0, 1.5, 0], [0, 0, 0], [1.28, 1, 1.28]);
    return this;
  }

  /** Cotton candy on a paper cone: a tree. 5.6 high, 2 wide each way. */
  candyfloss(): this {
    const fine = this.q > 0.55 ? 1 : 0;
    if (!candyfloss[fine]) {
      const c = new Clay([-2.5, 1.2, -2.5], [2.5, 6.4, 2.5], fine ? 0.2 : 0.4);
      c.egg([0, 3.75, 0], [1.6, 1.7, 1.6], '#ffffff', 0);
      // puffs all over it, smaller towards the top
      for (let i = 0; i < 22; i++) {
        const y = 1 - (i / 21) * 1.75;
        const a = i * 2.4;
        const r = Math.sqrt(Math.max(0, 1 - y * y));
        c.ball(Math.cos(a) * r * 1.5, 3.7 + y * 1.55, Math.sin(a) * r * 1.5, 0.62 + 0.16 * Math.sin(i * 1.7), i % 3 ? '#ffffff' : '#f3e4ea', 0.35);
      }
      candyfloss[fine] = c.skin();
    }
    this.add(this.stuff.fluff, candyfloss[fine]!, '#ffffff');
    return this.add(this.stuff.paper, cyl(0.1, 0.62, 2.7, this.seg(18), true), C.white, [0, 1.35, 0]);
  }

  // ───────────────────────────── bigger ─────────────────────────────

  /** A slab of layer cake with this outline: sponge, cream and jam, and glaze that has run over the edge. `h` high. */
  slab(line: Outline, h: number, glaze: string, o: { sponge?: string; long?: [number, number]; jam?: string; every?: number; edge?: number; plain?: boolean; lift?: (x: number, z: number) => number } = {}): this {
    const { stuff, rng } = this;
    const run = drips(rng, line.len, { every: o.every ?? 2.2, least: h * 0.12, long: o.long ?? [h * 0.12, h * 0.62], width: [0.3, 0.55] });
    for (const g of glazeCap(line, h + 0.16, 0.2, run, { edge: o.edge ?? Math.min(0.55, h * 0.16), step: this.q > 0.7 ? 0.17 : 0.3, lift: o.lift })) this.add(stuff.glaze, g, glaze);
    const sponge = o.sponge ?? '#efc98d';
    const jam = o.jam ?? C.berry;
    const n = o.plain ? 1 : Math.max(2, Math.round(h / 1.6));
    const fill = Math.min(0.42, h * 0.11);
    const each = (h - fill * (n - 1)) / n;
    for (let i = 0; i < n; i++) {
      const y = i * (each + fill);
      const w = rng.range(0, 9);
      this.add(stuff.crumb, layer(line, y, y + each, { bulge: 0.09, rough: (s, t) => 0.05 * Math.sin(s * 1.9 + w) * Math.sin(t * 3 + w) }), i % 2 ? new THREE.Color(sponge).multiplyScalar(0.92).getHex() : sponge);
      if (i === n - 1) break;
      this.add(stuff.cream, layer(line, y + each - 0.02, y + each + fill * 0.62, { bulge: 0.24, rough: (s) => 0.07 * Math.sin(s * 2.3 + w) + 0.05 * Math.sin(s * 5.1), rows: 6 }), '#fff0dc');
      this.add(stuff.glaze, layer(line, y + each + fill * 0.55, y + each + fill + 0.03, { bulge: 0.2, rough: (s) => 0.08 * Math.sin(s * 1.7 - w) + 0.05 * Math.sin(s * 4.3 + w), rows: 5 }), jam);
    }
    return this;
  }

  /** A small stick with stripes (posts, candles). */
  stang(h: number, r: number, colors: readonly string[], turns: number, share?: number[]): this {
    const parts = twist([[0, 0, 0], [0, h * 0.5, 0], [0, h, 0]], r, { colors: colors.length, share, turns, rings: this.seg(Math.max(10, turns * 12)), sides: this.seg(20) });
    parts.forEach((g, i) => this.add(this.gloss, g, colors[i]));
    return this.add(this.gloss, ball(r, this.seg(14), 6), colors[0], [0, h, 0], [0, 0, 0], [1, 0.4, 1]);
  }

  /** Sugar pearls in a ring (r) on the ground. */
  perler(r: number, n: number, size: number, color: string, y = 0): this {
    const at = [...Array(n).keys()].map((i) => new THREE.Matrix4().makeScale(size, size, size).setPosition(Math.cos((i / n) * TAU) * r, y + size * 0.8, Math.sin((i / n) * TAU) * r));
    return this.add(this.stuff.cream, copies(new THREE.IcosahedronGeometry(1, this.q > 0.7 ? 2 : 1), at), color);
  }

  /** A bone-shaped or round boiled sweet in twisted paper, lying along x. 3 long. */
  bolsje(color: string): this {
    const { stuff } = this;
    this.add(this.gloss, pill(0.6, 0.35, this.seg(20)).rotateZ(Math.PI / 2), (x, _y, _z, out) => out.set(Math.abs((((x / 0.36) % 1) + 1) % 1) < 0.5 ? color : C.white), [0, 0.6, 0]);
    const fans: THREE.BufferGeometry[] = [];
    for (const s of [-1, 1])
      fans.push(
        sheet(this.seg(54), 4, (u, v, out) => {
          const a = u * TAU;
          const r = (0.12 + 0.55 * v) * (1 + 0.2 * v * Math.cos(a * 9));
          out.set(s * (0.72 + 0.75 * v), 0.6 + Math.sin(a) * r, Math.cos(a) * r * 0.6);
        }, { wrap: true }),
      );
    return this.add(stuff.paper, join(fans), color);
  }
}
