import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box } from '../worlds/kit.ts';
import { FESTIVE } from '../worlds/hav-props.ts';
import { Sweets } from '../worlds/slik-sweets.ts';
import { C, Heap, rosette, sheet, twist } from '../worlds/slik-stuff.ts';
import { GIFT_LATS, PAD_HALF } from './race-rules.ts';
import { PLAIN, bank, partOf, pieces, timber, type Pieces, type Site } from './race-road.ts';
import type { Track } from './race-track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What stands along the road: ropes of marshmallow between candy canes,
//  striped windbreaks, the railing of a pier, snow sticks and fences of logs,
//  arrows where it bends – and what lies on it: the pads that throw you
//  forward, the ramps, and the boxes of fireworks.
//
//  All of it is bent along with the road and baked into one piece per stretch
//  and material, so that a camera draws no more of it than it sees.
// ─────────────────────────────────────────────────────────────────────────────

const { lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;
const heapFor = (_: Site): Heap => new Heap();

interface Laid {
  geo: THREE.BufferGeometry;
  s: number;
  lat: number;
  up: number;
  way: 1 | -1;
  long: number;
  tint: THREE.Color | null;
}

/** Lays things along the road and bends them with it. In their own space +z is ahead, +y up, +x to the left. */
export class Lay {
  private readonly list = new Map<THREE.Group, Map<THREE.Material, Laid[]>>();

  constructor(private readonly site: Site) {}

  /** `way` −1 = turned round (for the other side of the road), `long` = stretched along it. */
  put(what: Pieces, s: number, lat: number, o: { up?: number; way?: 1 | -1; long?: number; tint?: THREE.ColorRepresentation } = {}): void {
    const part = partOf(this.site, s);
    let mats = this.list.get(part);
    if (!mats) this.list.set(part, (mats = new Map()));
    for (const [mat, geo] of what) {
      const one: Laid = { geo, s, lat, up: o.up ?? 0, way: o.way ?? 1, long: o.long ?? 1, tint: o.tint === undefined ? null : new THREE.Color(o.tint) };
      const l = mats.get(mat);
      if (l) l.push(one);
      else mats.set(mat, [one]);
    }
  }

  finish(quiet: readonly THREE.Material[] = []): void {
    const { track } = this.site;
    const p = new THREE.Vector3();
    for (const [part, mats] of this.list)
      for (const [mat, items] of mats) {
        let n = 0;
        for (const it of items) n += it.geo.attributes.position.count;
        const [pos, nor, col] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3)];
        let at = 0;
        for (const it of items) {
          const P = it.geo.attributes.position.array;
          const N = it.geo.attributes.normal.array;
          const K = it.geo.attributes.color.array;
          const [r, g, b] = it.tint ? [it.tint.r, it.tint.g, it.tint.b] : [1, 1, 1];
          for (let i = 0; i < P.length; i += 3, at += 3) {
            const s = it.s + P[i + 2] * it.way * it.long;
            track.point(s, it.lat - P[i] * it.way, P[i + 1] + it.up, p);
            pos[at] = p.x;
            pos[at + 1] = p.y;
            pos[at + 2] = p.z;
            const yaw = track.yawAt(s);
            const [sn, cs] = [Math.sin(yaw), Math.cos(yaw)];
            const nx = N[i] * it.way;
            const nz = N[i + 2] * it.way;
            nor[at] = nx * cs + nz * sn;
            nor[at + 1] = N[i + 1];
            nor[at + 2] = nz * cs - nx * sn;
            col[at] = K[i] * r;
            col[at + 1] = K[i + 1] * g;
            col[at + 2] = K[i + 2] * b;
          }
        }
        const geo = new THREE.BufferGeometry();
        geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
        geo.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
        geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
        const m = new THREE.Mesh(geo, mat);
        if (quiet.includes(mat)) m.userData.noShadow = true;
        part.add(m);
      }
    this.list.clear();
  }
}

/** Every `every` metres (fitted to the length) of the road where `on` says yes: calls `fn` with the place and the true distance. */
function each(track: Track, every: number, on: (s: number) => boolean, fn: (s: number, long: number, i: number) => void): void {
  const n = Math.round(track.len / every);
  const long = track.len / n;
  for (let i = 0; i < n; i++) if (on(i * long) && on((i + 1) * long)) fn(i * long, long, i);
}

// ───────────────────────────── the barriers ─────────────────────────────

function slikBarrier(site: Site, lay: Lay): void {
  const { track, rng } = site;
  const h = heapFor(site);
  const sw = new Sweets(site.ctx, h, 0.3);
  const { powder, cream } = sw.stuff;
  const { gloss } = sw;
  const make = (fn: () => void): Pieces => {
    h.at();
    fn();
    return pieces(h);
  };
  const post = make(() => {
    const parts = twist([[0, -0.4, 0], [0, 0.5, 0], [0, 1.3, 0]], 0.17, { colors: 2, turns: 1.6, rings: 8, sides: 10 });
    parts.forEach((g, i) => h.add(gloss, g, i ? '#f0559a' : C.white));
  });
  const knob = make(() => h.add(gloss, ball(0.29, 10, 7), '#ffffff', [0, 1.42, 0], [0, 0, 0], [1, 0.88, 1]));
  const rope = make(() => {
    const parts = twist([[0, 1.08, 0], [0, 0.8, 0.25], [0, 0.72, 0.5], [0, 0.8, 0.75], [0, 1.08, 1]].map(([x, y, z]) => [x, y, z * 4.4] as V3), 0.21, { colors: 3, turns: 2.6, lobes: 3, dent: 0.2, rings: 15, sides: 12 });
    parts.forEach((g, i) => h.add(powder, g, [C.pink, C.white, '#ffe08a'][i]));
  });
  const top = make(() => h.add(cream, rosette(0.95, 7, 0.3, 21, 6), C.cream, [0, 0, 0], [0, 0, 0], [0.62, 0.62, 0.62]));
  const fidus = make(() => h.add(powder, turned([[0, 0], [0.34, 0], [0.46, 0.1], [0.48, 0.38], [0.4, 0.62], [0, 0.66]], 12), '#ffffff'));
  const drop = make(() => h.add(gloss, turned([[0, 0], [0.42, 0], [0.46, 0.14], [0.36, 0.42], [0.18, 0.58], [0, 0.6]], 11), '#ffffff'));
  const knobs = [C.mint, C.lemon, C.sky, '#ff7aa8'];
  for (const side of [-1, 1] as const)
    each(track, 4.4, () => true, (s, long, i) => {
      const lat = side * track.wall;
      lay.put(post, s, lat, { way: side });
      lay.put(knob, s, lat, { way: side, tint: knobs[i % 4] });
      lay.put(rope, s, lat, { long: long / 4.4 });
      // something sweet at the foot, never the same twice in a row
      const k = (i * 7 + (side > 0 ? 3 : 0)) % 5;
      const at = side * (track.wall + 0.45);
      if (k === 0 || k === 3) lay.put(top, s + long * 0.5, at, { up: bank(site, s, side, 3.4) });
      else if (k === 1) {
        lay.put(fidus, s + long * 0.42, at, { up: 0.05, tint: rng.pick(['#fff1e6', C.pink, '#bfe3f7']) });
        lay.put(fidus, s + long * 0.62, at + side * 0.3, { up: 0.05, tint: rng.pick(['#fff1e6', C.pink, '#ffe9a8']) });
      } else if (k === 2) lay.put(drop, s + long * 0.5, at, { up: 0.05, tint: rng.pick(['#7be0a8', '#ff5f7d', '#ffc23a', '#6db7ff']) });
    });
}

function havBarrier(site: Site, lay: Lay): void {
  const { track, mats } = site;
  const h = heapFor(site);
  const [cloth, varnish, matte, knit, glow] = [mats.get('cloth'), mats.get('varnish'), mats.get('matte', 1, PLAIN), mats.get('knit', 1.6), mats.get('glow')];
  const make = (fn: () => void): Pieces => {
    h.at();
    fn();
    return pieces(h);
  };
  // ── windbreaks: striped cloth between poles, filled by the wind ──
  const W = 2.5;
  const pole = make(() => {
    h.add(varnish, cyl(0.055, 0.05, 2, 6), '#e6cfa2', [0, 0.7, 0]);
    h.add(varnish, ball(0.085, 7, 5), '#fff1d8', [0, 1.72, 0]);
  });
  const panels = ([['#e8323c', '#fff4e2'], ['#2f7fd1', '#fff4e2'], ['#ffb321', '#fff4e2'], ['#23a98a', '#fff4e2'], ['#ff7a3c', '#ffe9c4']] as const).map((pair) =>
    make(() => {
      const c = pair.map((q) => new THREE.Color(q));
      const at = (u: number, v: number, o: THREE.Vector3) => {
        const belly = Math.sin(u * Math.PI) * (0.35 + 0.65 * Math.sin(v * Math.PI * 0.85));
        o.set(-0.2 * belly, 0.14 + v * (1.32 - 0.07 * Math.sin(u * Math.PI)), u * W);
      };
      for (const flip of [false, true])
        h.add(cloth, sheet(10, 4, at, { flip }), (_x, _y, z, o) => void o.copy(c[Math.floor((z / W) * 5 + 1e-3) % 2 ? 1 : 0]));
    }),
  );
  // ── the pier: posts, two ropes, a lantern or a lifebuoy now and then ──
  const P = 3.2;
  const post = make(() => {
    h.add(varnish, cyl(0.17, 0.14, 1.9, 8), '#8a5f3c', [0, 0.55, 0]);
    h.add(varnish, turned([[0, 0], [0.19, 0], [0.19, 0.08], [0.1, 0.16], [0, 0.18]], 8), '#5e3d27', [0, 1.5, 0]);
    for (const y of [0.74, 1.24]) h.add(knit, ring(0.17, 0.05, 9, 5), '#f2dfb8', [0, y, 0], [Math.PI / 2, 0, 0]);
  });
  const rope = make(() => {
    for (const [y, sag] of [[1.24, 0.24], [0.74, 0.18]]) h.add(knit, taper([[0, y, 0], [0, y - sag * 0.8, P * 0.25], [0, y - sag, P * 0.5], [0, y - sag * 0.8, P * 0.75], [0, y, P]], [0.055, 0.055], 5, 8), '#f2dfb8');
  });
  const lamp = make(() => {
    h.add(matte, turned([[0, 0], [0.2, 0], [0.2, 0.05], [0.15, 0.06]], 8), '#3b2c30', [0, 1.62, 0]);
    h.add(glow, turned([[0, 0], [0.15, 0], [0.17, 0.2], [0.13, 0.36], [0, 0.36]], 8), '#ffcf7a', [0, 1.68, 0]);
    h.add(matte, turned([[0, 0], [0.2, 0], [0.02, 0.2]], 8), '#3b2c30', [0, 2.04, 0]);
  });
  const buoy = make(() => {
    const [r, w] = [new THREE.Color('#e8323c'), new THREE.Color('#fff6e8')];
    h.add(mats.get('gloss'), ring(0.44, 0.13, 20, 7), (_x, y, z, o) => void o.copy(Math.floor((Math.atan2(y - 0.86, z) / TAU + 1.0625) * 8) % 2 ? r : w), [0.2, 0.86, 0], [0, Math.PI / 2, 0]);
  });
  // ── under it ──
  const pile = make(() => h.add(varnish, cyl(0.3, 0.26, 1, 8).translate(0, -0.5, 0), (_x, y, _z, o) => void o.set('#6e4c33').multiplyScalar(y < -0.55 ? 0.5 : 1)));
  const beam = make(() => {
    h.add(varnish, box(20.6, 0.34, 0.36, 0.05, 1), '#7a5638', [0, -0.42, 0]);
  });
  const edge = make(() => h.add(varnish, box(0.22, 0.5, 1, 0.04, 1).translate(0, 0, 0.5), '#7f5a3a', [0, -0.26, 0]));
  const onLand = (s: number) => track.solidAt(s) > 0.5;
  for (const side of [-1, 1] as const) {
    each(track, W, onLand, (s, long, i) => {
      const lat = side * track.wall;
      // a piece in one pattern, then a gap where one can get down to the beach
      const run = Math.floor((i + (side > 0 ? 5 : 0)) / 7);
      if ((i + (side > 0 ? 5 : 0)) % 7 === 6) {
        lay.put(pole, s, lat, { way: side });
        return;
      }
      lay.put(pole, s, lat, { way: side });
      lay.put(panels[(run * 3 + (side > 0 ? 2 : 0)) % panels.length], side > 0 ? s + long : s, lat, { way: side > 0 ? -1 : 1, long: long / W });
    });
    each(track, P, (s) => !onLand(s), (s, long, i) => {
      const lat = side * (track.wall - 0.05);
      lay.put(post, s, lat, { way: side });
      lay.put(rope, s, lat, { long: long / P });
      lay.put(edge, s, side * (track.wall + 0.14), { long });
      if (i % 4 === (side > 0 ? 1 : 3)) lay.put(lamp, s, lat, { way: side });
      if (i % 8 === (side > 0 ? 6 : 2)) lay.put(buoy, s, lat, { way: side });
    });
  }
  const under = make(() => h.add(varnish, sheet(6, 1, (u, v, o) => void o.set((u - 0.5) * 20.2, -0.16, v)), '#4a3324'));
  each(track, P, (s) => !onLand(s), (s, long) => lay.put(under, s, 0, { long }));
  each(track, 6.4, (s) => !onLand(s), (s) => {
    lay.put(beam, s, 0);
    for (const lat of [-8.8, 0, 8.8]) {
      const p = track.point(s, lat);
      const down = p.y + 2.6;
      const g = pile[0][1].clone().scale(1, down, 1);
      lay.put([[pile[0][0], g]], s, lat, { up: -0.3 });
    }
  });
}

function skovBarrier(site: Site, lay: Lay): void {
  const { track, mats } = site;
  const h = heapFor(site);
  const [wood, matte, glow, bark] = [timber(site), mats.get('matte', 1, PLAIN), mats.get('glow'), mats.get('bark')];
  const make = (fn: () => void): Pieces => {
    h.at();
    fn();
    return pieces(h);
  };
  const onLand = (s: number) => track.solidAt(s) > 0.5;
  // ── sticks that show the plough where the road is ──
  const stick = make(() => {
    for (let i = 0; i < 5; i++) h.add(matte, cyl(0.075 - i * 0.006, 0.072 - i * 0.006, 0.44, 6), i % 2 ? '#e9e4de' : '#c4202f', [0, 0.0 + i * 0.44, 0]);
    h.add(glow, cyl(0.082, 0.082, 0.13, 6), '#ffb14a', [0, 1.5, 0]);
  });
  // ── a fence of logs on the outside of the bends ──
  const L = 3.4;
  const fence = make(() => {
    const c = (k: number) => new THREE.Color('#6f4a31').multiplyScalar(k);
    for (const [y, k] of [[0.55, 0.9], [1.12, 1.1]]) h.add(bark, cyl(0.15, 0.13, L + 0.4, 7).rotateX(Math.PI / 2), c(k), [0, y, L / 2]);
    for (const s of [-1, 1]) h.add(wood, cyl(0.1, 0.09, 1.9, 6), c(0.75), [s * 0.16, 0.62, 0], [0, 0, s * 0.32]);
  });
  // ── the bridge ──
  const B = 2.9;
  const post = make(() => {
    h.add(bark, cyl(0.2, 0.18, 1.7, 8), '#7a5136', [0, 0.45, 0]);
    h.add(matte, ball(0.25, 9, 6), '#e6eefc', [0, 1.34, 0], [0, 0, 0], [1, 0.55, 1]);
  });
  const rail = make(() => {
    h.add(bark, cyl(0.13, 0.12, B, 7).rotateX(Math.PI / 2), '#8a5f40', [0, 1.14, B / 2]);
    h.add(matte, cyl(0.12, 0.12, B - 0.4, 6).rotateX(Math.PI / 2), '#e6eefc', [0, 1.24, B / 2], [0, 0, 0], [1, 0.6, 1]);
    const a = Math.atan2(0.9, B);
    for (const s of [-1, 1]) h.add(bark, cyl(0.075, 0.07, Math.hypot(0.9, B), 5).rotateX(Math.PI / 2), '#6b4630', [0, 0.6, B / 2], [s * a, 0, 0]);
  });
  const lamp = make(() => {
    h.add(matte, box(0.4, 0.06, 0.4, 0.02, 1), '#2a211f', [0, 1.5, 0]);
    h.add(glow, box(0.27, 0.36, 0.27, 0.03, 1), '#ffb653', [0, 1.71, 0]);
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) h.add(matte, box(0.05, 0.4, 0.05, 0.01, 1), '#2a211f', [x * 0.16, 1.71, z * 0.16]);
    h.add(matte, turned([[0.28, 0], [0.24, 0.05], [0.02, 0.24], [0, 0.24]], 8), '#e6eefc', [0, 1.9, 0]);
  });
  const edge = make(() => h.add(bark, cyl(0.26, 0.26, 1, 8).rotateX(Math.PI / 2).translate(0, 0, 0.5), '#6f4a31', [0, -0.2, 0]));
  const beam = make(() => h.add(bark, cyl(0.24, 0.24, 20.8, 8).rotateZ(Math.PI / 2), '#5e3f2b', [0, -0.62, 0]));
  for (const side of [-1, 1] as const) {
    each(track, 6.8, onLand, (s) => lay.put(stick, s + (side > 0 ? 3.4 : 0), side * (track.wall + 0.55), { up: bank(site, s, side, 3.5) - 0.25, way: side }));
    each(track, L, onLand, (s, long) => {
      const outer = -track.bendAt(s + long / 2) * side;
      if (outer < 0.02) return;
      lay.put(fence, s, side * (track.wall + 2.1), { up: bank(site, s, side, 5.1) - 0.12, long: long / L });
    });
    each(track, B, (s) => !onLand(s), (s, long, i) => {
      const lat = side * (track.wall - 0.02);
      lay.put(post, s, lat, { way: side });
      lay.put(rail, s, lat, { long: long / B });
      lay.put(edge, s, side * (track.wall + 0.12), { long });
      if (i % 3 === 1) lay.put(lamp, s, lat, { way: side });
    });
  }
  const under = make(() => h.add(wood, sheet(6, 1, (u, v, o) => void o.set((u - 0.5) * 20.2, -0.3, v)), '#4f3625'));
  each(track, B, (s) => !onLand(s), (s, long) => lay.put(under, s, 0, { long }));
  // the legs stand on the snow, but never on the road that runs below
  const below = (x: number, z: number) => {
    for (let i = 0; i < track.n; i++) if (track.solid[i] && Math.hypot(track.x[i] - x, track.z[i] - z) < track.wall + 1.2) return true;
    return false;
  };
  const leg = make(() => h.add(bark, cyl(0.36, 0.28, 1, 9).translate(0, -0.5, 0), '#5e3f2b'));
  each(track, 5.8, (s) => !onLand(s), (s) => {
    lay.put(beam, s, 0);
    const feet = [-8.4, 8.4].map((lat) => [lat, track.point(s, lat).clone()] as const);
    if (feet.some(([, p]) => below(p.x, p.z))) return;
    for (const [lat, p] of feet) {
      const down = Math.max(0.6, p.y - site.land.heightAt(p.x, p.z) + 0.8);
      lay.put([[leg[0][0], leg[0][1].clone().scale(1, down, 1)]], s, lat, { up: -0.6 });
    }
  });
}

// ───────────────────────────── arrows where it bends ─────────────────────────────

function arrows(site: Site, lay: Lay): void {
  const { track, world, mats } = site;
  const h = heapFor(site);
  const sweets = world === 'slik' ? new Sweets(site.ctx, h, 0.4) : null;
  const boards = [-1, 1].map((to) => {
    // (seen by the driver; −x is to the right)
    h.at();
    const chevron = (x: number, y: number, k: number) =>
      plate(
        (s) => {
          const [a, b, t] = [0.34 * k, 0.52 * k, 0.3 * k];
          s.moveTo(-a, b);
          s.lineTo(-a + t, b);
          s.lineTo(a, 0);
          s.lineTo(-a + t, -b);
          s.lineTo(-a, -b);
          s.lineTo(a - t, 0);
        },
        0.05,
        0.02,
      )
        .scale(-to, 1, 1)
        .translate(x, y, -0.13);
    const flip = (g: THREE.BufferGeometry) => {
      // a mirrored plate is inside out
      if (to < 0) return g;
      const f = g.index ? g.toNonIndexed() : g;
      for (const name of ['position', 'normal'] as const) {
        const a = f.attributes[name].array as Float32Array;
        for (let i = 0; i < a.length; i += 9) for (let c = 0; c < 3; c++) [a[i + c], a[i + 6 + c]] = [a[i + 6 + c], a[i + c]];
      }
      return f;
    };
    if (world === 'slik') {
      const { bake, glaze } = sweets!.stuff;
      const wave = plate((s) => {
        const [w, d, n] = [1.55, 0.78, 26];
        for (let i = 0; i <= n * 2; i++) {
          const a = (i / (n * 2)) * TAU;
          const q = 1 + (i % 2 ? 0.045 : 0);
          const p: [number, number] = [Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.36) * w * q, Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.36) * d * q];
          if (i) s.lineTo(...p);
          else s.moveTo(...p);
        }
      }, 0.16, 0.05);
      h.add(bake, wave, '#e2ab62', [0, 1.75, 0]);
      for (const x of [-0.92, 0, 0.92]) h.add(glaze, flip(chevron(x, 1.75, 1.05)), x ? C.berry : '#f0567f');
      for (const s of [-1, 1]) twist([[s * 0.95, -0.5, 0.12], [s * 0.95, 0.5, 0.12], [s * 0.95, 1.5, 0.12]], 0.1, { colors: 2, turns: 2, rings: 6, sides: 8 }).forEach((g, i) => h.add(mats.get('gloss'), g, i ? '#f0559a' : C.white));
    } else if (world === 'hav') {
      for (let i = 0; i < 3; i++) h.add(mats.get('varnish'), box(3.1, 0.47, 0.12, 0.04, 1), ['#fff3dc', '#f7e6c8', '#fff3dc'][i], [0.02 * i, 1.25 + i * 0.5, 0], [0, 0, (i - 1) * 0.012]);
      for (const x of [-0.95, 0, 0.95]) h.add(mats.get('matte', 1, PLAIN), flip(chevron(x, 1.75, 1.15)), x ? '#e0303c' : '#ff5a3c');
      for (const s of [-1, 1]) h.add(mats.get('varnish'), cyl(0.09, 0.08, 2.9, 7), '#a87a4a', [s * 1.05, 0.7, 0.12]);
    } else {
      for (let i = 0; i < 3; i++) h.add(timber(site), box(3.0, 0.46, 0.14, 0.05, 1), ['#8a5a38', '#7d5133', '#8f6040'][i], [0.03 * i, 1.4 + i * 0.49, 0], [0, 0, (i - 1) * 0.02]);
      for (const x of [-0.95, 0, 0.95]) h.add(mats.get('glow'), flip(chevron(x, 1.89, 1.1)), x ? '#ff9a2e' : '#ffbe4a');
      for (const s of [-1, 1]) h.add(mats.get('bark'), cyl(0.12, 0.1, 3.1, 7), '#6b4630', [s * 1.02, 0.85, 0.16]);
      h.add(mats.get('matte', 1, PLAIN), box(3.2, 0.2, 0.42, 0.09, 2), '#e6eefc', [0, 2.68, 0.04]);
    }
    return pieces(h);
  });
  each(track, 8.6, () => true, (s, long) => {
    const b = track.bendAt(s + long / 2);
    if (Math.abs(b) < 0.021 || !track.solidAt(s) || !track.solidAt(s + long)) return;
    const side = -Math.sign(b);
    lay.put(boards[b > 0 ? 1 : 0], s + long / 2, side * (track.wall + 1.5), { up: world === 'skov' ? bank(site, s, side, 4.4) - 0.2 : 0 });
  });
}

// ───────────────────────────── on the road ─────────────────────────────

/** A piece of surface that follows the road: `uv.x` runs across it, `uv.y` ahead. */
export function patch(track: Track, s0: number, s1: number, lat0: number, lat1: number, up: number, nu = 4, nv = 8, ramps = true): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const p = new THREE.Vector3();
  for (let j = 0; j <= nv; j++)
    for (let i = 0; i <= nu; i++) {
      const [s, lat] = [lerp(s0, s1, j / nv), lerp(lat0, lat1, i / nu)];
      track.point(s, lat, up, p);
      if (ramps) p.y = track.height(s, lat) + up;
      pos.push(p.x, p.y, p.z);
      uv.push(i / nu, j / nv);
      if (i < nu && j < nv) {
        const a = j * (nu + 1) + i;
        idx.push(a, a + 1, a + nu + 1, a + 1, a + nu + 2, a + nu + 1);
      }
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** Several patches as one, each with a number of its own (`which`). */
export function gather(list: readonly THREE.BufferGeometry[]): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const which: number[] = [];
  const idx: number[] = [];
  list.forEach((g, k) => {
    const from = pos.length / 3;
    pos.push(...(g.attributes.position.array as Float32Array));
    uv.push(...(g.attributes.uv.array as Float32Array));
    for (let i = 0; i < g.attributes.position.count; i++) which.push(k);
    for (const i of g.index!.array) idx.push(from + i);
    g.dispose();
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('which', new THREE.Float32BufferAttribute(which, 1));
  g.setIndex(idx);
  return g;
}

const PAD: Record<Site['world'], [string, string, string]> = {
  // the plate, the arrows, the light round the edge
  slik: ['#5a0f3a', '#ffd23e', '#ff5fa2'],
  hav: ['#0d3a4e', '#ffe14a', '#29d6e8'],
  skov: ['#2a0d3f', '#ffb23a', '#ff5f3c'],
};

/** Pads with arrows that run ahead, and how much each has just been used. */
export class Pads {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly hot: number[];

  constructor(site: Site) {
    const { track, world } = site;
    const { pads, ramps } = track.def;
    const list = pads.map(([share, lat]) => patch(track, track.at(share) - 0.4, track.at(share) + 5, lat - PAD_HALF, lat + PAD_HALF, 0.045, 4, 7, false));
    // the ramps carry the same arrows, so that everybody knows what they do
    for (const r of ramps) for (const lat of [-4.2, 0, 4.2]) list.push(patch(track, track.at(r.at) + 0.9, track.at(r.at) + r.long - 0.7, lat - 1.5, lat + 1.5, 0.17, 2, 10));
    this.hot = Array(8).fill(0);
    const [plate, arrow, edge] = PAD[world].map((c) => new THREE.Color(c));
    this.mesh = new THREE.Mesh(
      gather(list),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: { uTime: { value: 0 }, uHot: { value: this.hot }, uPlate: { value: plate }, uArrow: { value: arrow }, uEdge: { value: edge }, uPads: { value: pads.length } },
        vertexShader: /* glsl */ `
          attribute float which; varying vec2 vP; varying float vHot; varying float vRamp; uniform float uHot[8]; uniform float uPads;
          void main() { vP = uv; int i = int(which + 0.5); vHot = i < 8 ? uHot[i] : 0.0; vRamp = step(uPads - 0.5, which); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP; varying float vHot; varying float vRamp; uniform vec3 uPlate, uArrow, uEdge; uniform float uTime;
          void main() {
            vec2 size = mix(vec2(4.8, 5.4), vec2(3.0, 7.4), vRamp); vec2 p = (vP - 0.5) * size;
            float r = 0.55; vec2 q = abs(p) - size * 0.5 + r + 0.05; float d = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) - r;
            float w = fwidth(d) + 1e-4; float inside = (1.0 - smoothstep(-w, w, d));
            float rim = (1.0 - smoothstep(-w, w, abs(d + 0.16) - 0.09));
            // three fat arrows one after the other, each lighting up in turn
            float y = p.y / 1.55 + abs(p.x) * 0.42 + 10.0; float id = floor(y); float f = fract(y);
            float fw = fwidth(y) + 1e-4; float arrow = smoothstep(0.2 - fw, 0.2 + fw, f) * (1.0 - smoothstep(0.72 - fw, 0.72 + fw, f)) * (1.0 - smoothstep(size.x * 0.40 - w, size.x * 0.40 + w, abs(p.x))) * (1.0 - smoothstep(-0.42, -0.32, d));
            float run = pow(max(0.5 + 0.5 * cos((id - uTime * 7.0) * 2.094), 0.0), 3.0);
            vec3 c = uPlate * (0.75 + 0.5 * vP.y);
            c = mix(c, uArrow * (0.75 + 1.5 * run + vHot * 2.0), arrow);
            c = mix(c, uEdge * (1.3 + 0.5 * sin(uTime * 5.0) + vHot * 2.0), rim);
            float a = mix(inside * 0.94, max(arrow * (0.55 + 0.45 * run), 0.0), vRamp);
            gl_FragColor = vec4(c, a);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.mesh.renderOrder = 1;
    this.mesh.frustumCulled = false;
    this.mesh.userData.noShadow = true;
    site.root.add(this.mesh);
  }

  /** Somebody drives over number `i`. */
  hit(i: number): void {
    if (i < 8) this.hot[i] = 1;
  }

  update(dt: number): void {
    this.mesh.material.uniforms.uTime.value += dt;
    for (let i = 0; i < 8; i++) this.hot[i] = Math.max(0, this.hot[i] - dt * 2.4);
  }
}

/** Ramps, as wide as the road: wafers, planks, or planks with snow at the sides. */
function buildRamps(site: Site, lay: Lay): void {
  const { track, world, mats } = site;
  const h = heapFor(site);
  const sweets = world === 'slik' ? new Sweets(site.ctx, h, 0.5) : null;
  const [mat, beamMat] = world === 'slik' ? [sweets!.stuff.bake, mats.get('gloss')] : world === 'hav' ? [mats.get('varnish'), mats.get('varnish')] : [mats.get('wood', 1, { snow: 0 }), mats.get('bark')];
  const tones = world === 'slik' ? ['#f2a2b8', '#f7dfae'] : world === 'hav' ? ['#c99a62', '#b98a55', '#d6a870'] : ['#a06a42', '#8f5d3a', '#ab7549'];
  for (const r of track.def.ramps) {
    const [s0, half] = [track.at(r.at), r.half];
    const top = (d: number) => {
      const t = d / r.long;
      return r.high * (0.35 * t + 0.65 * t * t);
    };
    const n = 15;
    for (let i = 0; i < n; i++) {
      h.at();
      const w = r.long / n;
      const d = (i + 0.5) * w;
      const tip = Math.atan2(top(d + w / 2) - top(d - w / 2), w);
      const wave = world === 'slik' ? 0 : (site.rng.next() - 0.5) * 0.3;
      h.add(mat, box(half * 2 + wave, 0.2, Math.hypot(w, top(d + w / 2) - top(d - w / 2)) - (world === 'slik' ? 0.01 : 0.05), world === 'slik' ? 0.07 : 0.035, 1), tones[i % tones.length], [0, top(d) + 0.04, 0], [-tip, 0, 0]);
      lay.put(pieces(h), s0 + d, r.lat);
    }
    // the face at the end, with stripes: seen from the other side it must look like something too
    h.at();
    const [a, b] = world === 'slik' ? [C.berry, C.white] : ['#d92f36', '#fff1df'];
    for (let i = 0; i < 14; i++) h.add(beamMat, box(half / 7, r.high + 0.1, 0.14, 0.03, 1), i % 2 ? a : b, [-half + (i + 0.5) * (half / 7), r.high / 2 - 0.08, 0]);
    lay.put(pieces(h), s0 + r.long - 0.08, r.lat);
    // and its sides
    for (const side of [-1, 1]) {
      h.at();
      for (const flip of [false, true])
        h.add(
          beamMat,
          sheet(12, 1, (u, v, o) => void o.set(0, lerp(-0.25, top(u * r.long) + 0.02, v), u * r.long), { flip }),
          (_x, _y, z, o) => void o.set(Math.floor(z / 1.5) % 2 ? a : b),
          [side * (half - 0.02), 0, 0],
        );
      lay.put(pieces(h), s0, r.lat);
    }
  }
}

/** What they are painted in: the evening's colours. */
const PAINTS = ['#f0368a', '#ffb81f', '#3350e0', '#19b8ae', '#8a4ddb', '#ff7a2a'];

/** The boxes of fireworks that stand across the road in rows, each with something useful in it. */
export class Gifts {
  private readonly box: THREE.InstancedMesh;
  private readonly trim: THREE.InstancedMesh;
  private readonly light: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly at: { p: THREE.Vector3; yaw: number; size: number }[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private readonly v = new THREE.Vector3();
  private readonly z = new THREE.Vector3();
  private t = 0;

  constructor(site: Site) {
    const { track, mats } = site;
    const b = new Heap();
    const gloss = mats.get('gloss');
    b.add(gloss, box(1.32, 1.0, 1.32, 0.09, 2), '#ffffff', [0, 0.5, 0]);
    b.add(gloss, box(1.46, 0.22, 1.46, 0.07, 2), '#ffffff', [0, 0.98, 0]);
    const body = pieces(b)[0][1];
    // a star on all four sides, and sparks around it
    const wall = (geo: THREE.BufferGeometry, x: number, y: number, a: number) => b.add(gloss, geo, '#fff3da', [x * Math.cos(a) + 0.664 * Math.sin(a), y, 0.664 * Math.cos(a) - x * Math.sin(a)], [0, a, 0]);
    for (let i = 0; i < 4; i++) wall(plate((q) => star(q, 0.36, 0.5), 0.03, 0.008), 0, 0.45, (i * Math.PI) / 2);
    for (let i = 0; i < 4; i++) {
      for (const [x, y, r] of [[-0.46, 0.2, 0.06], [-0.5, 0.68, 0.045], [0.5, 0.24, 0.045], [0.45, 0.72, 0.06]]) wall(new THREE.CircleGeometry(r, 12).translate(0, 0, 0.004), x, y, (i * Math.PI) / 2);
    }
    // three rockets stick up out of it
    b.add(gloss, box(1.2, 0.04, 1.2, 0.01, 1), '#2a1d3c', [0, 1.09, 0]);
    const rockets = [['#f6f1ff', '#ff3355', -0.32, 0.16, 0.12], ['#2f7bff', '#ffd23f', 0.32, 0.24, -0.14], ['#ffd23f', '#ff3355', 0.02, -0.34, 0.02]] as const;
    for (const [paper, nose, x, z, lean] of rockets) {
      b.at([x, 1.08, z], [z * 0.25, 0, lean]);
      b.add(gloss, cyl(0.17, 0.17, 0.56, 12), paper, [0, 0.26, 0]);
      b.add(gloss, cyl(0.178, 0.178, 0.09, 12), nose, [0, 0.16, 0]);
      b.add(gloss, cone(0.25, 0.4, 12), nose, [0, 0.73, 0]);
    }
    b.at();
    const trim = pieces(b)[0][1];
    const n = track.def.gifts.length * GIFT_LATS.length;
    this.box = new THREE.InstancedMesh(body, gloss, n);
    this.trim = new THREE.InstancedMesh(trim, gloss, n);
    this.light = new THREE.InstancedMesh(
      new THREE.PlaneGeometry(3.6, 3.6).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uTime: { value: 0 } },
        vertexShader: 'varying vec2 vP; varying vec3 vC; void main() { vP = uv * 2.0 - 1.0; vC = instanceColor; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vP; varying vec3 vC; uniform float uTime;
          void main() {
            float r = length(vP); float a = atan(vP.y, vP.x);
            float ray = 0.6 + 0.4 * sin(a * 8.0 + uTime * 2.0) * sin(a * 5.0 - uTime * 1.3);
            float k = pow(max(0.0, 1.0 - r), 1.6) * ray;
            gl_FragColor = vec4(vC * k * 0.85, 1.0);
          }`,
      }),
      n,
    );
    const col = new THREE.Color();
    let i = 0;
    track.def.gifts.forEach((share, row) =>
      GIFT_LATS.forEach((lat, j) => {
        const s = track.at(share);
        this.at.push({ p: track.point(s, lat, 0.05), yaw: track.yawAt(s), size: 1 });
        col.set(PAINTS[(row * 2 + j) % PAINTS.length]);
        this.box.setColorAt(i, col);
        this.light.setColorAt(i, col);
        i++;
      }),
    );
    for (const m of [this.box, this.trim, this.light]) {
      m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      m.frustumCulled = false;
      m.userData.sieve = true;
      site.root.add(m);
    }
    this.light.userData.noShadow = true;
    this.light.renderOrder = 2;
    this.update(0, () => true);
  }

  /** `there(row, i)`: is it there at the moment? */
  update(dt: number, there: (row: number, i: number) => boolean): void {
    this.t += dt;
    this.light.material.uniforms.uTime.value = this.t;
    const per = GIFT_LATS.length;
    this.at.forEach((g, i) => {
      const on = there(Math.floor(i / per), i % per);
      // it's gone at once, and comes back with a hop
      g.size = on ? Math.min(1, g.size + dt * 2.6) : 0;
      const k = g.size;
      const pop = k <= 0 ? 0.0001 : k >= 1 ? 1 : 1 - Math.pow(1 - k, 3) * Math.cos(k * 9);
      const beat = Math.sin(this.t * 2.6 + i * 0.9);
      this.e.set(Math.sin(this.t * 1.7 + i) * 0.1, g.yaw + this.t * 1.1 + i, Math.cos(this.t * 1.9 + i) * 0.1);
      this.m.compose(this.v.copy(g.p).setY(g.p.y + 0.42 + beat * 0.13), this.q.setFromEuler(this.e), this.z.set(pop * (1 - beat * 0.03), pop * (1 + beat * 0.05), pop * (1 - beat * 0.03)));
      this.box.setMatrixAt(i, this.m);
      this.trim.setMatrixAt(i, this.m);
      this.m.compose(this.v.copy(g.p).setY(g.p.y + 0.06), this.q.identity(), this.z.setScalar(pop));
      this.light.setMatrixAt(i, this.m);
    });
    for (const m of [this.box, this.trim, this.light]) m.instanceMatrix.needsUpdate = true;
  }
}

// ───────────────────────────── bunting ─────────────────────────────

/** Strings of little flags across the road. They flutter. */
function bunting(site: Site): void {
  const { track, world } = site;
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const hang: number[] = [];
  const colors = (world === 'slik' ? [C.berry, C.lemon, C.sky, C.mint, '#fff6ec', '#f7689a'] : world === 'hav' ? FESTIVE : ['#ffc43a', '#e8509a', '#f1f4fb', '#4a72ee', '#8a5ae0']).map((c) => new THREE.Color(c));
  const dark = new THREE.Color('#3a2c34');
  const push = (p: THREE.Vector3, n: THREE.Vector3, c: THREE.Color, h: number, seed: number) => {
    pos.push(p.x, p.y, p.z);
    nor.push(n.x, n.y, n.z);
    col.push(c.r, c.g, c.b);
    hang.push(h, seed);
  };
  const string = (a: THREE.Vector3, b: THREE.Vector3, sag: number, seed: number) => {
    const len = a.distanceTo(b);
    const n = Math.round(len / 0.95);
    const at = (t: number) => a.clone().lerp(b, t).setY(lerp(a.y, b.y, t) - sag * 4 * t * (1 - t));
    const side = b.clone().sub(a).setY(0).normalize();
    const face = new THREE.Vector3(side.z, 0, -side.x);
    for (let i = 0; i < n; i++) {
      const [p, q] = [at(i / n), at((i + 1) / n)];
      // the string itself
      const w = new THREE.Vector3(0, 0.035, 0);
      const quad = [p.clone().sub(w), q.clone().sub(w), q.clone().add(w), p.clone().sub(w), q.clone().add(w), p.clone().add(w)];
      for (const v of quad) push(v, face, dark, 0, seed);
      const c = colors[(i + seed) % colors.length];
      const [l, r] = [p.clone().lerp(q, 0.12), p.clone().lerp(q, 0.88)];
      const tip = l.clone().lerp(r, 0.5).add(new THREE.Vector3(0, -0.86, 0));
      const [ml, mr] = [l.clone().lerp(tip, 0.5), r.clone().lerp(tip, 0.5)];
      const s = seed + i * 0.37;
      for (const [v, h] of [[l, 0], [mr, 0.5], [r, 0], [l, 0], [ml, 0.5], [mr, 0.5], [ml, 0.5], [tip, 1], [mr, 0.5]] as const) push(v, face, c, h, s);
    }
  };
  // three over the straight after the gate (before it they would hide the traffic light), and one here and there on the way round
  // (high enough for a camera that follows somebody over a ramp or off a lump of jelly)
  const high = world === 'slik' ? 7.2 : 7.4;
  const spots = [13, 25, 37, ...[0.18, 0.34, 0.52, 0.66, 0.78, 0.9].map((f) => f * track.len)];
  const h = heapFor(site);
  const lay = new Lay(site);
  const mast = (() => {
    h.at();
    if (world === 'slik') twist([[0, -0.6, 0], [0, 3, 0], [0, high + 0.5, 0]], 0.16, { colors: 2, turns: 4, rings: 14, sides: 8 }).forEach((g, i) => h.add(site.mats.get('gloss'), g, i ? C.mint : C.white));
    else h.add(site.mats.get(world === 'hav' ? 'varnish' : 'bark'), cyl(0.13, 0.09, high + 1.2, 7), world === 'hav' ? '#e2cfa8' : '#6f4a31', [0, high / 2 - 0.1, 0]);
    h.add(site.mats.get('gloss'), ball(0.2, 9, 7), world === 'slik' ? C.lemon : '#ffc23a', [0, high + 0.55, 0]);
    return pieces(h);
  })();
  const { arches, tunnel } = track.def;
  spots.forEach((s, k) => {
    if (!track.solidAt(s) && world === 'skov') return;
    // nothing in front of the big things
    if ([...arches, tunnel.at].some((f) => Math.abs(track.gap(track.at(f) + 6, s)) < 34)) return;
    const out = track.wall + 0.7;
    const [a, b] = [-out, out].map((lat) => track.point(s, lat, high).clone());
    string(a, b, 1.05, k * 3);
    for (const lat of [-out, out]) lay.put(mast, s, lat);
  });
  lay.finish();
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('hang', new THREE.Float32BufferAttribute(hang, 2));
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  m.name = 'bunting';
  const now = { value: 0 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uNow = now;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec2 hang; uniform float uNow;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\n{ float w = sin(uNow * 5.0 + hang.y * 2.6) * 0.6 + sin(uNow * 8.3 + hang.y * 4.1) * 0.3; transformed += normal * w * hang.x * 0.42; transformed.y += abs(w) * hang.x * 0.16; }');
    // light shines through the cloth from behind
    s.fragmentShader = s.fragmentShader.replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.16;\n#include <opaque_fragment>');
  };
  m.customProgramCacheKey = () => 'race-bunting';
  site.live.push((_dt, t) => (now.value = t));
  const mesh = new THREE.Mesh(g, m);
  mesh.name = 'bunting';
  mesh.userData.noCast = true;
  site.root.add(mesh);
}

export interface Side {
  pads: Pads;
  gifts: Gifts;
}

/** Everything along the road and on it (the gates are in race-gates.ts). */
export function buildSide(site: Site): Side {
  const lay = new Lay(site);
  if (site.world === 'slik') slikBarrier(site, lay);
  else if (site.world === 'hav') havBarrier(site, lay);
  else skovBarrier(site, lay);
  arrows(site, lay);
  buildRamps(site, lay);
  lay.finish([site.mats.get('glow')]);
  bunting(site);
  return { pads: new Pads(site), gifts: new Gifts(site) };
}
