import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { ball, cyl, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, dye, Loom, own } from './hav-green.ts';
import { curl, FEST, goggles, inside, partyHat, year } from './fest.ts';
import { drink, FESTIVE, mirrorBall, party, puddle, rock, streamers, topStar, type Bag } from './hav-props.ts';
import { Build, glow, type Hero } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The big things on the island, the ones you find your way by: Birthe's bar
//  with a roof of straw, a lighthouse that has dressed up for the evening, a
//  bathing duck the size of a house – and the finest sandcastle on the beach.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (c: string) => dye(c).clone();
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const TAU = Math.PI * 2;

// ───────────────────────────── straw ─────────────────────────────

/** A round roof of straw: `prof` = [radius, height] from the eaves to the tip; `sz` squeezes it in z. */
function thatch(bag: Bag, prof: [number, number][], sz: number, rows: number, per: number): void {
  const { b, m, rng } = bag;
  const line = new THREE.CatmullRomCurve3(prof.map(([r, y]) => V(r, y, 0)));
  const at = (q: number, a: number, off: number, o: THREE.Vector3) => {
    line.getPoint(clamp(q), o);
    const t = line.getTangent(clamp(q));
    // straight out from the slope
    const r = o.x + t.y * off;
    const y = o.y - t.x * off;
    return o.set(Math.cos(a) * r, y, Math.sin(a) * r * sz);
  };
  // the dark straw underneath, seen from above and from below
  const core: [number, number][] = [];
  for (let i = 0; i <= 12; i++) {
    const p = line.getPoint(i / 12);
    core.push([Math.max(0.01, p.x - 0.12), p.y - 0.06]);
  }
  b.add(m.matte, turned(core, 36), '#6d4f26', [0, 0, 0], [0, 0, 0], [1, 1, sz]);
  b.add(m.matte, turned([...core].reverse().map(([r, y]): [number, number] => [r, y - 0.1]), 36), '#a47a3e', [0, 0, 0], [0, 0, 0], [1, 1, sz]);

  const loom = new Loom();
  const root = C('#7d5a2a');
  const tones = ['#c9984a', '#dcb164', '#b98540', '#e6c27a'].map(C);
  const tip = C('#f6dc9c');
  for (let j = 0; j < rows; j++) {
    const q0 = j / rows - 0.03;
    const q1 = q0 + 1.75 / rows;
    const r = line.getPoint(clamp((q0 + q1) / 2)).x;
    const n = Math.max(8, Math.round(per * Math.pow(r / prof[0][0], 0.8)));
    for (let i = 0; i < n; i++) {
      const a = ((i + (j % 2) * 0.5 + rng.range(-0.25, 0.25)) / n) * TAU;
      const w = ((TAU * r) / n) * rng.range(0.55, 0.95);
      const low = q0 - rng.range(0, 0.75) / rows;
      const pts: THREE.Vector3[] = [];
      for (const k of [0, 0.4, 0.78, 1]) {
        const q = mix(q1, low, k);
        const p = at(q, a + rng.range(-0.01, 0.01) * k, 0.03 + 0.13 * k * k + rng.range(0, 0.05), V());
        // the lowest row hangs over the edge
        if (q < 0) p.y += q * 4.2;
        pts.push(p);
      }
      const tone = tones[rng.int(0, 3)].clone().multiplyScalar(rng.range(0.72, 1.12));
      loom.ribbon(pts, [w * 0.42, w * 0.6, w * 0.5, w * 0.1], V(-Math.sin(a), 0, Math.cos(a)), [root, tone, tone, tone.clone().lerp(tip, 0.55)], 0.45);
    }
  }
  // loose ends along the eaves
  for (let i = 0; i < per * 1.7; i++) {
    const a = rng.range(0, TAU);
    const p = at(0.02, a, 0.02, V());
    const q = p.clone().add(V(Math.cos(a) * rng.range(0.02, 0.2), -rng.range(0.35, 0.8), Math.sin(a) * rng.range(0.02, 0.2)));
    loom.ribbon([p, p.clone().lerp(q, 0.55), q], [0.05, 0.04, 0], V(-Math.sin(a), 0, Math.cos(a)), [tones[i % 4], tones[(i + 1) % 4], tip], 0.4);
  }
  own(b, m.paper, loom.done());
}

// ───────────────────────────── on the counter ─────────────────────────────

/** Rings of marzipan with icing, the smallest on top: no Danish New Year without it. */
export function ringCake(bag: Bag, rings = 9): void {
  const { b, m } = bag;
  b.add(m.gloss, turned([[0, 0], [0.34, 0], [0.3, 0.05], [0.09, 0.1], [0.08, 0.24], [0.62, 0.3], [0.66, 0.35], [0, 0.35]], 26), '#fdf4e6');
  for (let i = 0; i < rings; i++) {
    const r = mix(0.5, 0.1, i / (rings - 1));
    const y = 0.42 + i * 0.128;
    b.add(m.matte, ring(r, 0.078, 26, 9), i % 2 ? '#e0a45a' : '#d2934a', [0, y, 0], [Math.PI / 2, 0, 0]);
    const zig: V3[] = [];
    const n = Math.max(8, Math.round(r * 44));
    for (let k = 0; k <= n; k++) {
      const a = (k / n) * TAU;
      const s = k % 2 ? 1 : -1;
      zig.push([Math.cos(a) * (r + 0.066), y + s * 0.045, Math.sin(a) * (r + 0.066)]);
    }
    b.add(m.matte, taper(zig, [0.016, 0.016], 4, n * 2), '#fffaf2');
  }
  topStar(bag, 0.13, 0.42 + rings * 0.128 + 0.1);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * TAU + 0.5;
    const k = 0.2 + i * 0.13;
    const r = mix(0.56, 0.16, k);
    bag.flag(Math.cos(a) * r, 0.42 + k * rings * 0.128, Math.sin(a) * r, 0.34, 0.2, a);
  }
}

/** The guest nobody had invited: a pineapple that has remembered its goggles. */
export function pineappleGuest(bag: Bag, s = 1): void {
  const { b, m, rng } = bag;
  bag.in([0, 0, 0], [0, 0, 0], s, () => {
    b.add(m.gloss, turned([[0, 0], [0.34, 0], [0.42, 0.3], [0.38, 0.32], [0, 0.26]], 18), '#2f55c8');
    b.add(
      m.varnish,
      new THREE.SphereGeometry(1, 30, 26),
      bag.own((x, y, z, o) => {
        const a = Math.atan2(z, x) / TAU;
        const k = (y - 0.2) * 3.4;
        const g = Math.max(Math.abs(Math.sin((a * 9 + k) * Math.PI)), Math.abs(Math.sin((a * 9 - k) * Math.PI)));
        o.copy(dye('#7c4a14')).lerp(dye('#f0a628'), smooth(g, 0.35, 1)).lerp(dye('#8fae3a'), smooth(y, 1.0, 1.35) * 0.5);
      }),
      [0, 0.85, 0],
      [0, 0, 0],
      [0.44, 0.62, 0.44],
    );
    const loom = new Loom();
    for (let i = 0; i < 22; i++) {
      const a = i * 2.4;
      const k = i / 21;
      const out = mix(0.62, 0.12, k);
      const h = mix(0.35, 1.05, k);
      const [c, sn] = [Math.cos(a), Math.sin(a)];
      const mid = [0, 0.4, 0.75, 1].map((t) => V(c * (0.08 + out * t * t), 1.36 + h * t - 0.25 * (1 - k) * t * t, sn * (0.08 + out * t * t)));
      loom.ribbon(mid, [0.075, 0.07, 0.04, 0], V(-sn, 0, c), [C('#2c6b3c'), C('#4f9a48'), C('#8cc05a')], 0.5);
    }
    own(b, m.paper, loom.done());
    // ready for the evening: goggles, a smile, and a hat on top of its hair
    const p = party(bag);
    goggles(inside(p, [0, 1.0, 0.42]), 0.6, FEST.pink);
    b.add(m.gloss, taper([[-0.16, 0.74, 0.43], [0, 0.66, 0.46], [0.16, 0.74, 0.43]], [0.03, 0.03], 6, 10), '#5a2a14');
    partyHat(inside(p, [0.1, 1.95, 0.06], [0.1, 0, -0.2]), 0.24, 0.56, 0);
    for (let i = 0; i < 12; i++) {
      const y = 0.42 + i * 0.075;
      const a = i * 1.15;
      const r = 0.44 * Math.sqrt(Math.max(0.1, 1 - ((y - 0.85) / 0.62) ** 2)) + 0.03;
      bag.lamp(Math.cos(a) * r, y, Math.sin(a) * r, rng.pick(['#ffd76a', '#ffe9b0']), 0.03);
    }
  });
}

// ───────────────────────────── the bar ─────────────────────────────

/** Birthe's bar, about 9.4 high, the counter towards +z. */
export function bar(bag: Bag): THREE.Object3D[] {
  const { b, m, rng, ctx } = bag;
  const extra: THREE.Object3D[] = [];
  // a deck of planks
  for (let i = 0; i < 9; i++) b.add(m.wood, box(9.6, 0.2, 0.84, 0.04), rng.pick(['#b98858', '#a97848', '#c79762', '#9d7044']), [rng.range(-0.08, 0.08), 0.26, -3.5 + i * 0.88]);
  for (const x of [-4.4, 0, 4.4]) b.add(m.wood, box(0.3, 0.9, 7.6, 0.05), '#7a5636', [x, -0.25, 0]);
  b.add(m.wood, box(3.2, 0.16, 0.8, 0.04), '#b98858', [0, 0.1, 4.55]);
  // posts, lashed with rope
  for (const x of [-4, 4]) {
    for (const z of [-3, 3]) {
      bag.bamboo(0.19, [x, 0.2, z], [x, 6.2, z], 0.2 + x * 0.05 + z * 0.1, 10);
      for (const y of [2.62, 5.62]) for (let k = 0; k < 4; k++) b.add(m.cloth, ring(0.215, 0.04, 14, 6), k % 2 ? '#d9bb84' : '#c7a266', [x, y + k * 0.075, z], [Math.PI / 2 + 0.06, 0.05, 0]);
    }
  }
  for (const z of [-3, 3]) bag.bamboo(0.14, [-4.9, 5.75, z], [4.9, 5.8, z], 0.7);
  for (const x of [-4, 4]) bag.bamboo(0.13, [x, 5.95, -4], [x, 5.95, 4.2], 0.1);
  // the back wall and two low side walls
  const wall = (from: V3, to: V3, n: number, h: number) => {
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const [x, z] = [mix(from[0], to[0], t), mix(from[2], to[2], t)];
      b.add(m.varnish, cyl(0.11, 0.105, h * rng.range(0.97, 1.03), 7), rng.pick(['#c79a48', '#d8b05c', '#b7883a', '#dfbb6c']), [x, 0.36 + h / 2, z]);
    }
    for (const y of [0.9, h - 0.2]) bag.bamboo(0.075, [from[0], y, from[2] + 0.14], [to[0], y, to[2] + (from[0] === to[0] ? 0 : 0.14)], 0.5, 7);
  };
  wall([-3.8, 0, -3], [3.8, 0, -3], 36, 4.4);
  wall([-4, 0, -2.7], [-4, 0, 2.6], 24, 2.1);
  wall([4, 0, -2.7], [4, 0, 2.6], 24, 2.1);
  // the counter
  for (let i = 0; i < 34; i++) {
    const x = -3.72 + (i * 7.44) / 33;
    b.add(m.varnish, cyl(0.115, 0.115, 2.0, 8), i % 4 === 0 ? '#1c8a90' : i % 4 === 2 ? '#e2bd6c' : '#cfa450', [x, 1.36, 3.0]);
  }
  bag.bamboo(0.09, [-3.95, 0.75, 3.2], [3.95, 0.75, 3.2], 0.9, 8);
  b.add(m.varnish, box(8.7, 0.2, 1.35, 0.09), '#a4602c', [0, 2.46, 3.2]);
  b.add(m.varnish, box(8.76, 0.07, 1.4, 0.03), '#7c431c', [0, 2.36, 3.2]);
  // stools
  for (const x of [-2.9, -1.0, 1.0, 2.9]) {
    bag.in([x + rng.range(-0.15, 0.15), 0.02, 4.95 + rng.range(-0.15, 0.2)], [0, rng.range(0, 2), 0], 1, () => {
      const y0 = Math.abs(x) < 1.4 ? 0.16 : bag.floor(0, 0);
      for (let k = 0; k < 4; k++) {
        const a = (k / 4) * TAU + 0.4;
        bag.pole(m.varnish, 0.05, '#c08a4c', [Math.cos(a) * 0.46, y0, Math.sin(a) * 0.46], [Math.cos(a) * 0.27, 1.55, Math.sin(a) * 0.27], 7);
      }
      b.add(m.varnish, ring(0.4, 0.035, 18, 6), '#c08a4c', [0, 0.62, 0], [Math.PI / 2, 0, 0]);
      b.add(m.varnish, cyl(0.46, 0.46, 0.1, 20), '#a4602c', [0, 1.6, 0]);
      b.add(m.cloth, ball(0.44, 18, 10), rng.pick(['#e0384c', '#1c9aa0', '#ffb52e']), [0, 1.68, 0], [0, 0, 0], [1, 0.28, 1]);
    });
  }
  // shelves with everything one can pour
  const glass = ['#2f8a56', '#c2372a', '#e2a21e', '#2b6fc4', '#8a3ab0', '#f2e3c4', '#1d6b43', '#e0567c'];
  for (const [y, n] of [[2.75, 13], [3.75, 11]] as const) {
    b.add(m.wood, box(6.6, 0.1, 0.62, 0.03), '#96663a', [0, y, -2.6]);
    for (let i = 0; i < n; i++) {
      const s = rng.range(0.78, 1.12);
      const c = rng.pick(glass);
      const fat = rng.range(0.85, 1.25);
      const px = -3.05 + (i * 6.1) / (n - 1);
      b.add(m.gloss, turned([[0, 0], [0.13 * fat, 0], [0.145 * fat, 0.38], [0.06, 0.56], [0.055, 0.74], [0.075, 0.75], [0.07, 0.83], [0, 0.84]], 11), bag.own((_x, yy, _z, o) => void o.copy(dye(yy > y + 0.05 + 0.7 * s ? '#ffd24a' : yy > y + 0.17 * s && yy < y + 0.34 * s ? '#fff3dc' : c))), [px, y + 0.05, -2.6 + rng.range(-0.08, 0.08)], [0, 0, 0], s);
    }
  }
  // the counter is laid for a party
  bag.in([-2.7, 2.56, 3.15], [0, 0, 0], 1.08, () => ringCake(bag));
  bag.in([2.75, 2.56, 3.05], [0, 0.4, 0], 0.92, () => pineappleGuest(bag));
  for (const [x, z, c] of [[-1.35, 3.45, '#ff5f8a'], [-0.7, 3.3, '#ffc629'], [1.5, 3.5, '#35b7d8']] as const) bag.in([x, 2.55, z], [0, x, 0], 0.95, () => drink(bag, c));
  b.add(m.varnish, turned([[0, 0], [0.24, 0], [0.46, 0.22], [0.44, 0.25], [0.2, 0.06], [0, 0.06]], 22), '#8a4f24', [0.45, 2.56, 3.2]);
  for (let i = 0; i < 9; i++) b.add(m.matte, ball(0.13, 12, 9), i % 3 ? '#ff8a1f' : '#ff9d33', [0.45 + Math.cos(i * 2.4) * 0.2 * (i < 6 ? 1 : 0.4), 2.72 + (i < 6 ? 0 : 0.18), 3.2 + Math.sin(i * 2.4) * 0.2 * (i < 6 ? 1 : 0.4)]);
  // the menu leans against the side, a life buoy hangs above it
  bag.in([5.35, bag.floor(5.35, 3.2) + 0.02, 3.4], [-0.2, 0.35, 0], 1, () => {
    b.add(m.varnish, box(1.95, 2.6, 0.12, 0.05), '#9a5f30', [0, 1.3, 0]);
    bag.face('menu', 1.72, 2.31, [0, 1.3, 0.066]);
    bag.pole(m.wood, 0.05, '#8a5a34', [0, 1.9, -0.1], [0, 0.0, -1.1], 6);
  });
  b.add(m.gloss, ring(0.62, 0.19, 32, 12), bag.own((_x, y, z, o) => void o.copy(dye(Math.abs(Math.sin(Math.atan2(y - 3.9, z - 0.5) * 2)) > 0.72 ? '#fff4e2' : '#e23a3e'))), [-4.2, 3.9, 0.5], [0, Math.PI / 2, 0]);

  // the roof, and the year on it
  thatch(bag, [[6.9, 5.35], [4.9, 6.75], [2.9, 7.9], [1.25, 9.1], [0.3, 10.1]], 0.88, 11, 112);
  b.add(m.cloth, ring(0.62, 0.1, 18, 8), '#c0392f', [0, 9.55, 0], [Math.PI / 2, 0, 0], [1, 0.88, 1]);
  for (const x of [-1.1, 1.1]) bag.pole(m.varnish, 0.06, '#c08a4c', [x * 0.35, 9.5, 0], [x, 10.35, 0], 7);
  bag.pole(m.varnish, 0.07, '#c08a4c', [-1.75, 10.32, 0], [1.75, 10.32, 0], 7);
  bag.in([0, 10.36, 0], [0, 0, 0], 1, () => year(party(bag), 1.35, '#ffc23a'));
  // the sign stands on the front of the roof
  bag.in([0, 6.78, 5.35], [-0.2, 0, 0.012], 1, () => {
    b.add(m.wood, box(6.7, 1.82, 0.16, 0.05), '#7c4a26');
    bag.face('bar', 6.5, 1.625, [0, 0, 0.086]);
    for (const x of [-2.6, 2.6]) bag.pole(m.wood, 0.08, '#7c4a26', [x, -1.35, -0.12], [x, 0.7, -0.12], 7);
    for (let i = 0; i < 17; i++) bag.lamp(-3.3 + i * 0.4125, 1.04, 0.05, i % 2 ? '#ffd76a' : '#ff8a5a', 0.085);
  });
  // lamps along the eaves, paper flags under them
  for (let i = 0; i < 9; i++) {
    const [a0, a1] = [(i / 9) * TAU, ((i + 1) / 9) * TAU];
    bag.string([Math.cos(a0) * 6.6, 5.2, Math.sin(a0) * 5.8], [Math.cos(a1) * 6.6, 5.2, Math.sin(a1) * 5.8], 0.42, 5, FESTIVE, 0.12);
  }
  const line: V3[] = [];
  for (let i = 0; i <= 12; i++) line.push([-3.9 + i * 0.65, 5.35 - Math.sin((i / 12) * Math.PI) * 0.55, 3.35]);
  b.add(m.matte, taper(line, [0.02, 0.02], 4, 14), '#fff3dc');
  const paper = new Loom();
  const [red, white] = [C('#d4182c'), C('#fff6ea')];
  for (let i = 1; i < 12; i++) {
    const [x, y] = [line[i][0], line[i][1]];
    paper.sheet(9, 7, (u, v, o) => void o.set(x + (u - 0.5) * 0.52, y - (1 - v) * 0.42, 3.36 + Math.sin(u * 3 + i) * 0.04 * (1 - v)), (u, v, o) => void o.copy((u > 0.33 && u < 0.45) || (v > 0.42 && v < 0.58) ? white : red), true);
  }
  own(b, m.paper, paper.done());
  // a lantern over the counter
  bag.pole(m.gold, 0.02, '#4a3a30', [0, 5.8, 1.6], [0, 4.75, 1.6], 5);
  b.add(m.gold, turned([[0, 0], [0.24, 0], [0.26, 0.06], [0.1, 0.1]], 12), '#4a3a30', [0, 4.1, 1.6]);
  b.add(m.gold, turned([[0.26, 0], [0.24, 0.05], [0.06, 0.24], [0, 0.26]], 12), '#4a3a30', [0, 4.5, 1.6]);
  b.add(m.glow, ball(0.16, 10, 8), '#ffd48a', [0, 4.32, 1.6], [0, 0, 0], [1, 1.3, 1]);
  const at = V(0, 4.3, 1.6).applyMatrix4(b.base);
  const s = b.base.getMaxScaleOnAxis();
  const g = glow('#ffb65a', 4.5 * s, 0.55);
  g.position.copy(at);
  extra.push(g);
  if (ctx.stage) {
    const l = new THREE.PointLight('#ffb066', 46 * s * s, 13 * s, 2);
    l.position.copy(at);
    ctx.light(l);
  }
  return extra;
}

export function hut(bag: Bag, h: Hero): void {
  const { ctx } = bag;
  const s = h.scale ?? 1;
  bag.put(h.x, h.z, h.rot ?? 0, s, () => bar(bag).forEach((o) => ctx.add(o)), h.y);
  ctx.solid(h.x, h.z, 6 * s, 9 * s);
  const [c, k] = [Math.cos(h.rot ?? 0), Math.sin(h.rot ?? 0)];
  ctx.spot(h.x + k * 6 * s, ctx.heightAt(h.x + k * 6 * s, h.z + c * 6 * s), h.z + c * 6 * s);
}

// ───────────────────────────── the lighthouse ─────────────────────────────

const BEAM = {
  vertexShader: /* glsl */ `
    varying vec3 vN; varying vec3 vW; varying float vX;
    void main() {
      vec4 w = modelMatrix * vec4(position, 1.0);
      vW = w.xyz; vX = uv.y;
      vN = normalize(mat3(modelMatrix) * normal);
      gl_Position = projectionMatrix * viewMatrix * w;
    }`,
  fragmentShader: /* glsl */ `
    varying vec3 vN; varying vec3 vW; varying float vX; uniform vec3 uColor; uniform float uPower;
    void main() {
      // thick in the middle, nothing at the edge: a cone of lit air
      float body = pow(abs(dot(normalize(vN), normalize(cameraPosition - vW))), 1.8);
      float far = pow(max(1.0 - vX, 0.0), 1.7);
      gl_FragColor = vec4(uColor * body * far * uPower, 1.0);
    }`,
};

/** A striped lighthouse, 41 high, on its rock. */
export function lighthouse(bag: Bag, h: Hero): void {
  const { ctx, m, b, rng } = bag;
  const s = h.scale ?? 1;
  const y0 = h.y ?? Math.max(ctx.theme.water!.level - 0.3, ctx.heightAt(h.x, h.z));
  const sea = ctx.theme.water!.level;
  // its rock, in the world's own space (so that the waterline is right)
  rock(bag, h.x, h.z, [7.9 * s, 3.4 * s, 7.7 * s], 0.4, sea, y0 - 0.4 * s, '#a0929a');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + rng.range(-0.2, 0.2);
    const r = rng.range(6.2, 8) * s;
    const k = rng.range(1.4, 2.9) * s;
    rock(bag, h.x + Math.cos(a) * r, h.z + Math.sin(a) * r, [k * 1.1, k * 0.85, k], rng.range(0, 6), sea, y0 - 0.5 * s, i % 3 ? '#948894' : '#a99a98');
  }
  bag.put(h.x, h.z, h.rot ?? 0, s, () => {
    const R = (y: number) => 3.15 + 1.75 * Math.pow(1 - (y - 2) / 31.4, 1.9);
    // seven bands of paint
    const N = 7;
    for (let i = 0; i < N; i++) {
      const [a, z] = [2 + (i * 31.4) / N, 2 + ((i + 1) * 31.4) / N];
      const pts: [number, number][] = [];
      for (let k = 0; k <= 4; k++) pts.push([R(mix(a, z, k / 4)), mix(a, z, k / 4)]);
      const [lo, hi] = i % 2 ? ['#efe2d0', '#fffaf0'] : ['#c0202f', '#e23a42'];
      b.add(m.matte, turned(pts, 40), bag.fade(lo, hi, a, z));
      if (i) b.add(m.matte, ring(R(a) + 0.02, 0.09, 40, 7), '#fff6ea', [0, a, 0], [Math.PI / 2, 0, 0]);
    }
    b.add(m.stone, turned([[5.5, 1.2], [5.4, 2.5], [5.1, 2.75], [4.7, 2.8]], 36), '#a89aa0');
    // a door with a star on it, and windows with somebody at home
    const door = (y: number, w: number, hh: number, lit: boolean, turn: number) => {
      bag.in([0, 0, 0], [0, turn, 0], 1, () => {
        const r = R(y + hh / 2);
        bag.in([0, y, r - 0.2], [-0.05, 0, 0], 1, () => {
          const shape = (k: number) => plate((p) => {
            p.moveTo(-w * k, 0);
            p.lineTo(w * k, 0);
            p.lineTo(w * k, hh * 0.62);
            p.absarc(0, hh * 0.62, w * k, 0, Math.PI, false);
          }, 0.3, 0.04);
          b.add(m.matte, shape(1.28), '#fff4e2', [0, -0.12, 0.1]);
          b.add(lit ? m.glow : m.wood, shape(1), lit ? '#ffbe5c' : '#1a7f88', [0, 0, 0.16]);
          if (lit) for (const [bw, bh, bx, by] of [[0.09, hh * 1.1, 0, hh * 0.5], [w * 2, 0.09, 0, hh * 0.5]] as const) b.add(m.matte, box(bw, bh, 0.1, 0.02), '#fff4e2', [bx, by, 0.36]);
          else {
            const p = party(bag);
            for (let i = 0; i < 3; i++) curl(inside(p, [(i - 1) * 0.24, hh * 0.6, 0.44]), 1.1 + (i % 2) * 0.16, 0.09, 4, [FEST.pink, '#ffc23a', '#35a7ff'][i]);
            b.add(m.gold, plate((q) => star(q, 0.62, 0.46), 0.12, 0.04), '#ffc23a', [0, hh * 0.64, 0.44]);
            b.add(m.gold, ball(0.11, 10, 8), '#ffc23a', [w * 0.62, hh * 0.36, 0.42]);
          }
        });
      });
    };
    door(2.75, 0.95, 3.1, false, 0);
    door(10, 0.55, 1.7, true, 0.55);
    door(17, 0.5, 1.6, true, -0.35);
    door(24, 0.46, 1.5, true, 0.35);
    for (let i = 0; i < 4; i++) b.add(m.stone, box(3.4 - i * 0.5, 0.42, 0.75, 0.06), '#b3a5a8', [0, 2.5 - i * 0.42, 5.2 + i * 0.6]);
    // the gallery
    b.add(m.matte, turned([[3.1, 32.3], [3.6, 33], [4.55, 33.35], [4.6, 33.65], [2.4, 33.7]], 40), '#f4e6d2');
    for (let i = 0; i < 18; i++) {
      const a = (i / 18) * TAU;
      b.add(m.gold, cyl(0.055, 0.055, 1.3, 6), '#7d2230', [Math.cos(a) * 4.35, 34.3, Math.sin(a) * 4.35]);
    }
    for (const y of [34.35, 34.95]) b.add(m.gold, ring(4.35, 0.07, 44, 7), '#9c2a3a', [0, y, 0], [Math.PI / 2, 0, 0]);
    // the lamp room
    b.add(m.matte, cyl(2.45, 2.45, 0.6, 28), '#c22b39', [0, 33.95, 0]);
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * TAU;
      b.add(m.gold, cyl(0.075, 0.075, 3, 6), '#7d2230', [Math.cos(a) * 2.3, 35.7, Math.sin(a) * 2.3]);
    }
    b.add(m.glow, turned([[0, 0], [0.7, 0.1], [1.05, 0.9], [1.05, 1.5], [0.7, 2.3], [0, 2.4]], 18), bag.own((_x, y, _z, o) => void o.copy(dye(Math.floor(y * 4) % 2 ? '#fff0b8' : '#ffca62'))), [0, 34.5, 0]);
    b.add(m.matte, turned([[2.75, 37.1], [2.8, 37.3], [2.5, 37.5], [2.35, 38.1], [1.6, 39.1], [0, 39.7]], 30), '#b3202f');
    // tonight it wears a hat
    bag.in([0, 37.3, 0], [0.05, -0.5, -0.08], 1, () => partyHat(party(bag), 2.75, 5.9, 0));
    // and a string of lamps, all the way round and up
    const pts: V3[] = [];
    const turns = 5;
    for (let i = 0; i <= 110; i++) {
      const t = i / 110;
      const y = 5.5 + t * 26.4;
      const a = t * turns * TAU + 0.6;
      const r = R(y) + 0.1;
      pts.push([Math.cos(a) * r, y + Math.sin(i * 1.3) * 0.06, Math.sin(a) * r]);
      if (i % 2) bag.lamp(pts[i][0] * 1.03, pts[i][1] - 0.14, pts[i][2] * 1.03, FESTIVE[((i - 1) / 2) % 6], 0.21);
    }
    b.add(m.matte, taper(pts, [0.035, 0.035], 4, 220), '#3a2c34');
  }, y0);
  // the light that turns
  const top = V(h.x, y0 + 35.8 * s, h.z);
  const cones = new THREE.CylinderGeometry(4.6 * s, 0.75 * s, 92 * s, 26, 1, true).translate(0, 46 * s, 0).rotateZ(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({ ...BEAM, transparent: true, depthWrite: false, side: THREE.DoubleSide, blending: THREE.AdditiveBlending, uniforms: { uColor: { value: C('#ffe2a0') }, uPower: { value: ctx.stage ? 0.42 : 0.36 } } });
  const beam = new THREE.Group();
  for (const k of [0, Math.PI]) {
    const c = new THREE.Mesh(cones, mat);
    c.rotation.y = k;
    c.userData.noShadow = true;
    c.renderOrder = 4;
    beam.add(c);
  }
  beam.position.copy(top);
  beam.rotation.z = 0.02;
  ctx.add(beam);
  const g = glow('#ffe3a4', 11 * s, 0.75);
  g.position.copy(top);
  ctx.add(g);
  ctx.animate((_dt, t) => {
    beam.rotation.y = t * 0.62 + 0.8;
  });
  ctx.solid(h.x, h.z, 8 * s, 40 * s);
  bag.surf.ring(h.x, h.z, 8.3 * s, 0.9);
}

// ───────────────────────────── the duck ─────────────────────────────

let duckSkin: THREE.BufferGeometry | null = null;
function duckShape(): THREE.BufferGeometry {
  if (duckSkin) return duckSkin;
  const Y = '#ffc814';
  const k = new Clay([-7.4, -2.6, -5.4], [7.6, 10.2, 5.4], 0.27);
  k.egg([-0.2, 2.1, 0], [6.1, 3.9, 4.9], Y);
  k.egg([1.6, 3.2, 0], [3.7, 3.3, 3.9], Y, 1.6);
  // the tail points up
  k.limb([-4.6, 3.4, 0], [-6.5, 5.2, 0], 1.6, 0.45, Y, 1.4);
  k.ball(3.5, 6.75, 0, 3.05, Y, 1.3);
  // wings
  for (const s of [-1, 1]) {
    k.egg([-0.9, 2.9, s * 4.3], [3.0, 1.75, 0.95], Y, 0.35, [0, s * 0.12, 0.28]);
    k.limb([-3.0, 3.1, s * 4.35], [-4.5, 4.1, s * 3.9], 0.7, 0.28, Y, 0.5);
  }
  // the beak, slightly open: he's telling us something
  k.egg([6.35, 6.55, 0], [1.55, 0.55, 1.5], '#ff7a1c', 0.28, [0, 0, 0.16]);
  k.egg([6.0, 5.82, 0], [1.2, 0.42, 1.15], '#f0601a', 0.2, [0, 0, -0.16]);
  k.tint((c, x, y) => {
    if (c.b > 0.05 && c.g < 0.35) return;
    if (x > 5.2 && y > 5.2 && y < 7.4 && c.g < 0.3) return;
    // warm where it curves in under itself, light on top
    c.lerp(dye('#f08a10'), smooth(2.6 - y, 0, 3.4) * 0.55).lerp(dye('#ffe04a'), smooth(y, 7.6, 9.8) * 0.4);
  });
  for (const s of [-1, 1]) k.dab([5.35, 6.0, s * 2.0], [0.85, 0.7, 0.8], '#ff8a4a', 0.8);
  duckSkin = k.skin();
  return duckSkin;
}

/** A bathing duck as big as a house, looking towards its own +x. */
export function duck(bag: Bag, h: Hero): void {
  const { ctx, surf } = bag;
  const s = h.scale ?? 1;
  const g = new THREE.Group();
  const skin = new THREE.Mesh(duckShape(), bag.m.gloss);
  g.add(skin);
  // eyes and evening dress, in a build of their own because they bob along
  const parts = new Build();
  for (const z of [-1, 1]) {
    parts.add(bag.m.gloss, ball(0.62, 20, 16), '#fffaf0', [5.05, 7.65, z * 1.95], [0, 0, 0], [0.75, 1.1, 0.75]);
    parts.add(bag.m.gloss, ball(0.42, 18, 14), '#1d1420', [5.4, 7.68, z * 2.08], [0, 0, 0], [0.7, 1.15, 0.75]);
    parts.add(bag.m.glow, ball(0.13, 9, 7), '#ffffff', [5.72, 7.98, z * 2.14]);
    // an eyebrow each
    parts.add(bag.m.gloss, taper([[4.75, 8.72, z * 1.55], [5.05, 8.88, z * 1.95], [4.95, 8.66, z * 2.4]], [0.07, 0.12, 0.05], 7, 8), '#8a4a10');
  }
  // the top hat
  const hat: [number, number][] = [[0, 0], [2.0, 0.02], [2.12, 0.12], [2.0, 0.24], [1.28, 0.3], [1.2, 0.6], [1.22, 2.0], [1.32, 2.5], [1.26, 2.62], [0, 2.66]];
  parts.at([3.05, 9.45, 0.35], [0.16, 0, 0.14]);
  parts.add(bag.m.cloth, turned(hat, 32), '#2a2338');
  parts.add(bag.m.gloss, cyl(1.27, 1.26, 0.5, 32, true), '#e0243c', [0, 0.62, 0]);
  parts.at();
  // the bow tie
  for (const z of [-1, 1]) parts.add(bag.m.gloss, taper([[5.75, 4.1, 0], [5.8, 4.16, z * 0.8], [5.5, 4.2, z * 1.75]], [0.18, 0.62, 0.9], 14, 10), '#e0243c');
  parts.add(bag.m.gloss, ball(0.42, 14, 10), '#b3152c', [6.0, 4.12, 0]);
  parts.into(g);
  g.scale.setScalar(s);
  g.position.set(h.x, surf.level, h.z);
  // (the sea shows no shadows)
  if (!ctx.stage) g.traverse((o) => void (o.userData.noCast = true));
  ctx.add(g);
  ctx.solid(h.x, h.z, 6 * s, 9 * s);
  const r = surf.ring(h.x, h.z, 5.2 * s, 0.85);
  const rot = h.rot ?? 0;
  const [c, k] = [Math.cos(rot) * 4 * s, -Math.sin(rot) * 4 * s];
  ctx.animate((_dt, t) => {
    // it rides on the waves: the middle, the bow and the side
    const mid = surf.at(h.x, h.z);
    const bow = surf.at(h.x + c, h.z + k) - surf.at(h.x - c, h.z - k);
    g.position.y = mid - 0.25 * s + Math.sin(t * 0.9) * 0.16 * s;
    g.rotation.set(Math.sin(t * 0.7) * 0.045, rot + Math.sin(t * 0.23) * 0.16, (bow / (8 * s)) * 0.6 + Math.sin(t * 0.9 + 0.7) * 0.05);
    r.r = (5.2 + Math.sin(t * 0.9) * 0.15) * s;
  });
}

// ───────────────────────────── the sandcastle ─────────────────────────────

let castleSkin: THREE.BufferGeometry | null = null;
/** The castle itself, without its moat: 4.5 units wide and 3.4 high. Everybody shares this one, so clone it. */
export function castleShape(): THREE.BufferGeometry {
  if (castleSkin) return castleSkin;
  const S = '#c9925a';
  const k = new Clay([-2.3, -0.4, -2.2], [2.3, 3.5, 2.2], 0.078);
  k.egg([0, -0.6, 0], [2.25, 0.95, 2.1], S);
  const tower = (cx: number, cz: number, r0: number, r1: number, y0: number, y1: number, n: number) =>
    k.shape([cx - r0 - 0.1, y0, cz - r0 - 0.1], [cx + r0 + 0.1, y1 + 0.1, cz + r0 + 0.1], S, 0.03, (x, y, z) => {
      const [dx, dz] = [x - cx, z - cz];
      const r = Math.hypot(dx, dz);
      const t = clamp((y - y0) / (y1 - y0));
      const top = y1 - 0.2 - y;
      // a battlement: hollow in the middle, with gaps all round
      const a = ((Math.atan2(dz, dx) / TAU + 1) * n) % 1;
      const gap = ((Math.abs(a - 0.5) - 0.23) * TAU * r) / n;
      return Math.max(r - mix(r0, r1, t), y - y1, -Math.max(r - r1 * 0.62, top), -Math.max(gap, top));
    });
  for (const [x, z] of [[-1.25, 0.95], [1.25, 0.95], [-1.2, -1.0], [1.2, -1.0]] as const) tower(x, z, 0.47, 0.4, 0, 1.25, 5);
  const wall = (x: number, z: number, hx: number, hz: number) => k.box([x, 0.45, z], [hx, 0.46, hz], 0.05, S, 0.05);
  wall(0, 0.98, 1.0, 0.16);
  wall(0, -1.0, 1.0, 0.16);
  wall(-1.22, 0, 0.16, 0.8);
  wall(1.22, 0, 0.16, 0.8);
  for (let i = 0; i < 5; i++) for (const z of [0.98, -1.0]) k.box([-0.72 + i * 0.36, 0.98, z], [0.09, 0.11, 0.14], 0.03, S, 0.02);
  tower(0, -0.1, 0.78, 0.66, 0.2, 1.75, 7);
  tower(0, -0.1, 0.5, 0.42, 1.4, 2.4, 5);
  // wet sand dripped from a hand
  let [x, z, y] = [0, -0.1, 2.3];
  for (let i = 0; i < 13; i++) {
    const r = mix(0.27, 0.07, i / 12);
    k.ball(x, y, z, r, S, 0.05);
    x += Math.sin(i * 2.7) * 0.035;
    z += Math.cos(i * 3.9) * 0.035;
    y += r * 0.72;
  }
  // gate and windows
  k.scoop([0, 0.28, 1.12], [0.27, 0.5, 0.34], '#5d3a22', 0.03);
  for (const [wx, wy, wz] of [[0, 1.2, 0.62], [-0.45, 1.25, 0.42], [0.45, 1.25, 0.42], [0, 2.0, 0.36], [-1.25, 0.8, 1.42], [1.25, 0.8, 1.42]] as const) k.scoop([wx, wy, wz], [0.085, 0.15, 0.13], '#5d3a22', 0.02);
  k.tint((c, px, py, pz) => {
    const n = Math.sin(px * 9 + pz * 4) * Math.cos(pz * 8 - py * 5);
    c.lerp(dye('#e6bd84'), clamp(smooth(py, 0.3, 2.6) * 0.7 + n * 0.12)).lerp(dye('#8f6238'), smooth(0.45 - py, 0, 0.6) * 0.6);
  });
  castleSkin = k.skin();
  return castleSkin;
}

/** A castle with a moat, a drawbridge made of an ice cream stick, and the flag flying. */
export function castle(bag: Bag, shell: THREE.BufferGeometry, fish: THREE.BufferGeometry): void {
  const { b, m, rng } = bag;
  own(b, m.sand, castleShape().clone());
  // the moat and the bank around it
  b.add(m.sand, ring(2.95, 0.3, 48, 10), bag.fade('#b98650', '#dfb277', 0, 0.3), [0, 0.0, 0], [Math.PI / 2, 0, 0], [1, 0.95, 0.75]);
  b.add(m.gloss, puddle(2.9), bag.own((x, _y, z, o) => void o.copy(dye('#0b6a86')).lerp(dye('#37b9b8'), smooth(Math.hypot(x, z), 2.2, 2.85))), [0, 0.095, 0], [0, 0, 0], [1, 1, 0.95]);
  b.add(m.wood, box(0.34, 0.05, 1.55, 0.025), '#ecd0a0', [0, 0.27, 2.2], [0.1, 0.05, 0]);
  bag.flag(0.04, 3.3, -0.1, 1.5, 0.86, 0.35);
  // decorations
  for (const [x, y, z, s] of [[-0.55, 0.62, 1.18, 0.3], [0.55, 0.62, 1.18, 0.3], [0, 0.86, 1.2, 0.34]] as const) own(b, m.gloss, shell.clone(), [x, y, z], [Math.PI / 2 - 0.1, 0, 0], s);
  own(b, m.matte, tinted(fish.clone(), '#ff7a4a'), [0, 1.62, 0.6], [Math.PI / 2 - 0.12, 0, 0.2], 0.24);
  for (let i = 0; i < 13; i++) {
    const a = rng.range(0, TAU);
    own(b, m.gloss, shell.clone(), [Math.cos(a) * 2.98, 0.24, Math.sin(a) * 2.85], [0, rng.range(0, 6), 0], rng.range(0.16, 0.26));
  }
  // paper boats don't sink either
  bag.in([1.9, 0.13, 1.65], [0, 0.7, 0], 1, () => {
    const l = new Loom();
    const w = C('#fffaf0');
    const g = C('#e8dccb');
    l.sheet(4, 2, (u, v, o) => void o.set((u - 0.5) * (0.5 + v * 0.25), v * 0.2, 0.11 * v * (1 - Math.abs(u - 0.5) * 2) + 0.01), (_u, v, o) => void o.copy(g).lerp(w, v));
    l.sheet(4, 2, (u, v, o) => void o.set((u - 0.5) * (0.5 + v * 0.25), v * 0.2, -0.11 * v * (1 - Math.abs(u - 0.5) * 2) - 0.01), (_u, v, o) => void o.copy(g).lerp(w, v), false, true);
    l.sheet(2, 2, (u, v, o) => void o.set((u - 0.5) * 0.34 * (1 - v), 0.12 + v * 0.3, 0), (_u, _v, o) => void o.copy(w));
    own(b, m.paper, l.done());
  });
}

/** The same shape in another colour. */
export function tinted(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const c = g.attributes.color as THREE.BufferAttribute;
  const k = C(color);
  const a = new Float32Array(c.count * 3);
  for (let i = 0; i < c.count; i++) a.set([c.getX(i) * k.r, c.getY(i) * k.g, c.getZ(i) * k.b], i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** Lamps wound round the trunk of a palm, all the way up. */
export function lightPalm(bag: Bag, line: THREE.Curve<THREE.Vector3>, r: number): void {
  const { b, m } = bag;
  const n = 74;
  const f = line.computeFrenetFrames(n, false);
  const pts: V3[] = [];
  const p = V();
  for (let i = 4; i < n - 2; i++) {
    const t = i / n;
    line.getPointAt(t, p);
    const a = t * TAU * 6.5;
    const k = mix(r * 1.35, r * 0.95, t) + 0.05;
    p.addScaledVector(f.normals[i], Math.cos(a) * k).addScaledVector(f.binormals[i], Math.sin(a) * k);
    pts.push([p.x, p.y, p.z]);
    if (i % 2) bag.lamp(p.x, p.y - 0.05, p.z, FESTIVE[((i - 1) / 2) % 6], 0.085);
  }
  b.add(m.matte, taper(pts, [0.02, 0.02], 4, 150), '#3a2c34');
}

/** The best place for a mirror ball: in the shade of a palm. `at` = its crown, `side` = where the ball hangs free of the trunk. */
export function discoPalm(bag: Bag, at: THREE.Vector3, side: [number, number], r: number): void {
  mirrorBall(bag, [at.x + side[0], at.y - 0.1, at.z + side[1]], r, 1.1);
  streamers(bag, [at.x, at.y - 0.35, at.z], 1.7, 7, 2.2);
}
