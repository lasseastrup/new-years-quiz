import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import type { Placement, Rng } from '../kit.ts';
import { box, dye, flock, Loom, own, soften, windy } from './hav-green.ts';
import { FEST, goggles, inside, partyHat } from './fest.ts';
import { SHORTS, WALRUS, walrusHead } from './hav-life.ts';
import { FESTIVE, party, puddle, rock, shoe, SIGNS, type Bag } from './hav-props.ts';
import { boulder, Build, type Ctx } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The jokes of the island: a snowman made of sand, a gull who has borrowed an
//  aeroplane (with a banner), a walrus on water-skis behind a boat that the
//  New Year's cod steers, pools between the stones, and pineapples in rows.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (c: string) => dye(c).clone();
const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const TAU = Math.PI * 2;

// ───────────────────────────── on land ─────────────────────────────

/** A snowman, as you build them at 26 degrees. About 2.9 high, looks towards +z. */
export function sandman(bag: Bag): void {
  const { b, m, rng } = bag;
  const lump = (r: number, y: number, flat = 1) => {
    const g = new THREE.IcosahedronGeometry(r, 5);
    const p = g.attributes.position as THREE.BufferAttribute;
    const s = rng.range(0, 20);
    for (let i = 0; i < p.count; i++) {
      const [x, h, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      // patted into shape by small hands
      const k = 1 + 0.03 * Math.sin(x * 5.1 + s) * Math.sin(h * 4.3 + s * 2) * Math.sin(z * 4.7);
      p.setXYZ(i, x * k, Math.max(h * k * flat, -y + 0.02), z * k);
    }
    g.deleteAttribute('uv');
    b.add(m.sand, soften(g, 0), bag.own((_x, h, _z, o) => void o.copy(dye('#cf9c66')).lerp(dye('#f6dcae'), smooth(h, y - r, y + r * 0.5))), [0, y, 0]);
  };
  lump(0.92, 0.66, 0.9);
  lump(0.66, 1.62, 0.95);
  lump(0.47, 2.38);
  // sand that has slid off
  b.add(m.sand, turned([[0, 0.14], [0.8, 0.12], [1.1, 0.05], [1.35, -0.02], [1.6, -0.14]].reverse() as [number, number][], 30), '#eec48c');
  // the face: a carrot, sunglasses and a smile of small stones
  b.add(m.matte, cone(0.09, 0.52, 10), bag.own((_x, _y, z, o) => void o.copy(dye('#ff7d1f')).lerp(dye('#d9560f'), 0.5 + 0.5 * Math.sin(z * 60))), [0, 2.36, 0.68], [Math.PI / 2 + 0.08, 0, 0]);
  for (const s of [-1, 1]) {
    b.add(m.gloss, cyl(0.155, 0.155, 0.05, 20), '#17131f', [s * 0.18, 2.5, 0.42], [Math.PI / 2 - 0.12, 0, -s * 0.3]);
    b.add(m.gloss, taper([[s * 0.32, 2.53, 0.38], [s * 0.45, 2.52, 0.16], [s * 0.47, 2.48, -0.04]], [0.024, 0.02], 6, 8), '#e8344e');
  }
  b.add(m.gloss, taper([[-0.06, 2.53, 0.46], [0, 2.56, 0.47], [0.06, 2.53, 0.46]], [0.024, 0.024], 6, 6), '#e8344e');
  for (let i = 0; i < 6; i++) {
    const a = (i / 5 - 0.5) * 1.5;
    b.add(m.gloss, ball(0.042, 8, 6), '#4a3a44', [Math.sin(a) * 0.27, 2.31 - Math.cos(a) * 0.1, 0.455 - Math.abs(a) * 0.09]);
  }
  // shells for buttons
  for (const [y, z] of [[1.86, 0.62], [1.6, 0.67], [1.33, 0.7]] as const) b.add(m.gloss, ball(0.08, 10, 7), '#ffd9c4', [0, y, z], [0.2, 0, 0], [1, 1, 0.45]);
  // arms of driftwood: one points at the sea, the other holds an ice cream
  const wood = '#a78a70';
  b.add(m.wood, taper([[-0.55, 1.72, 0.05], [-1.0, 1.92, 0.12], [-1.42, 2.28, 0.16]], [0.055, 0.045, 0.03], 7, 9), wood);
  b.add(m.wood, taper([[-1.18, 2.06, 0.14], [-1.42, 2.02, 0.2]], [0.03, 0.02], 6, 3), wood);
  b.add(m.wood, taper([[0.55, 1.7, 0.1], [0.95, 1.55, 0.34], [1.18, 1.76, 0.56]], [0.055, 0.045, 0.035], 7, 9), wood);
  b.add(m.cloth, turned([[0, -0.36], [0.17, 0.02], [0, 0.02]], 14), '#d99a4e', [1.2, 2.02, 0.58]);
  b.add(m.gloss, ball(0.185, 14, 10), '#ff9fbe', [1.2, 2.14, 0.58]);
  b.add(m.gloss, ball(0.15, 14, 10), '#fff3dc', [1.21, 2.36, 0.58]);
  b.add(m.gloss, ball(0.05, 9, 7), '#e0243c', [1.22, 2.53, 0.6]);
  // his hat is a bucket
  bag.in([0.03, 2.72, -0.02], [-0.1, 0, 0.14], 1, () => {
    b.add(m.gloss, turned([[0.5, 0], [0.5, 0.06], [0.45, 0.08], [0.36, 0.56], [0.33, 0.6], [0, 0.6]], 26), '#2a93d5');
    b.add(m.gloss, taper([[-0.49, 0.05, 0], [-0.42, -0.1, -0.3], [0, -0.18, -0.52], [0.42, -0.1, -0.3], [0.49, 0.05, 0]], [0.022, 0.022], 6, 18), '#fff6ea');
    b.add(m.gloss, plate((s) => {
      for (let i = 0; i <= 10; i++) {
        const [a, r] = [(i / 10) * TAU, i % 2 ? 0.06 : 0.14];
        if (i) s.lineTo(Math.sin(a) * r, Math.cos(a) * r);
        else s.moveTo(0, r);
      }
    }, 0.03, 0.006), '#ffc629', [0, 0.32, 0.41], [-0.2, 0, 0]);
  });
  // a scarf all the same, and the sign
  const scarf = bag.own((x, _y, z, o) => void o.copy(dye(Math.sin(Math.atan2(z, x) * 11) > 0 ? '#3f63d8' : '#ffd76a')));
  b.add(m.cloth, ring(0.43, 0.115, 30, 9), scarf, [0, 1.99, 0], [Math.PI / 2, 0, 0], [1, 1, 0.85]);
  b.add(m.cloth, taper([[-0.3, 2.0, 0.36], [-0.38, 1.7, 0.6], [-0.36, 1.36, 0.7]], [0.12, 0.15, 0.13], 8, 9), bag.own((_x, y, _z, o) => void o.copy(dye(Math.sin(y * 24) > 0 ? '#3f63d8' : '#ffd76a'))), [0, 0, 0], [0, 0, 0], [1, 1, 1]);
  bag.in([0.06, 0.74, 1.0], [-0.05, 0.06, 0.06], 1, () => {
    b.add(m.wood, box(1.2, 0.36, 0.06, 0.02), '#fff0d0', [0, 0, 0]);
    bag.face('dry', 1.14, 0.31, [0, 0, 0.033]);
    for (const s of [-1, 1]) b.add(m.cloth, taper([[s * 0.5, 0.16, 0], [s * 0.42, 0.5, -0.16], [s * 0.34, 0.86, -0.42]], [0.016, 0.016], 5, 6), '#dcc08c');
  });
}

/** A pool among the stones, with somebody's duck in it. `r` = how wide the water is. */
export function pool(bag: Bag, r = 2.6): void {
  const { b, m, rng, ctx } = bag;
  const [deep, light] = [C('#07586e'), C('#46cfc0')];
  // a little higher than the sand around it: the stones hold the water
  const y = 0.3;
  b.add(m.gloss, puddle(r * 1.08), bag.own((x, _y, z, o) => void o.copy(deep).lerp(light, smooth(Math.hypot(x, z) + Math.sin(x * 3) * 0.12, r * 0.25, r * 0.98))), [0, y, 0]);
  b.add(m.sand, ring(r * 1.07, 0.44, 44, 9), bag.own((x, h, z, o) => void o.copy(dye('#a87a4c')).lerp(dye('#f0cd98'), smooth(Math.hypot(x, z) + h, r * 1.05, r * 1.3))), [0, 0.03, 0], [Math.PI / 2, 0, 0], [1, 1, 0.8]);
  const n = Math.round(r * 4.4);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + rng.range(-0.08, 0.08);
    const s = rng.range(0.42, 0.78);
    const d = r + s * 0.55;
    const tone = C(rng.pick(['#9a8a96', '#85788a', '#a89a94'])).multiplyScalar(rng.range(0.85, 1.05));
    b.add(m.stone, soften(boulder(rng, ctx.stage ? 3 : 2, 1, 0.7)), bag.own((_x, h, _z, o) => void o.copy(tone).multiplyScalar(mix(0.6, 1.1, smooth(h, 0, 0.7)))), [Math.cos(a) * d, 0.12, Math.sin(a) * d], [rng.range(-0.2, 0.2), a, 0], [s, s * rng.range(0.7, 1.05), s * 1.15]);
  }
  bag.in([r * 0.2, y, r * 0.1], [0, rng.range(0, TAU), 0], r * 0.3, () => bathDuck(bag));
  for (const [x, z, c] of [[-0.4, 0.35, '#ff6a4a'], [0.35, -0.5, '#ffb02a']] as const) b.add(m.gloss, ball(0.2, 10, 5), c, [x * r, y + 0.01, z * r], [0, 1, 0], [1, 0.15, 1]);
}

/** A rubber duck of the usual size (1 long). */
function bathDuck(bag: Bag): void {
  const { b, m } = bag;
  const y = '#ffc91f';
  b.add(m.gloss, ball(0.5, 20, 14), y, [0, 0.22, 0], [0, 0, 0], [1.1, 0.72, 0.8]);
  b.add(m.gloss, cone(0.2, 0.4, 10), y, [-0.52, 0.42, 0], [0, 0, 0.9]);
  b.add(m.gloss, ball(0.31, 18, 13), y, [0.3, 0.75, 0]);
  b.add(m.gloss, ball(0.13, 12, 8), '#ff7a1c', [0.61, 0.7, 0], [0, 0, 0], [1.1, 0.45, 1]);
  for (const s of [-1, 1]) b.add(m.gloss, ball(0.045, 8, 6), '#1a1420', [0.52, 0.85, s * 0.15]);
}

// ───────────────────────────── bathing huts ─────────────────────────────

/** A bathing hut like the ones on every Danish beach: 2.3 wide, 3.4 high, the door towards +z. */
function bathhut(bag: Bag, color: string, busy: boolean): void {
  const { b, m, rng } = bag;
  const [W, D, H, UP, FLOOR] = [2.3, 2.3, 1.95, 1.05, 0.4];
  const white = '#fff4e4';
  const tone = (c: string) => C(c).multiplyScalar(rng.range(0.9, 1.06));
  for (const x of [-0.95, 0.95]) for (const z of [-0.95, 0.95]) b.add(m.wood, cyl(0.09, 0.1, 1, 7), '#8a6a4c', [x, 0, z]);
  b.add(m.wood, box(W + 0.14, 0.12, D + 0.6, 0.04), '#c9a06c', [0, FLOOR - 0.06, 0.2]);
  b.add(m.wood, box(1.1, 0.13, 0.42, 0.04), '#c9a06c', [0, FLOOR * 0.45, D / 2 + 0.72]);
  // boards that stand up; in front and at the back they follow the roof
  const n = 7;
  const w = W / n;
  const roof = (x: number) => H + UP * (1 - Math.abs(x) / (W / 2));
  for (let i = 0; i < n; i++) {
    const x = (i - (n - 1) / 2) * w;
    const [l, r] = [-w / 2 + 0.008, w / 2 - 0.008];
    const g = plate((s) => {
      s.moveTo(l, 0);
      s.lineTo(r, 0);
      s.lineTo(r, roof(x + r));
      if (i === (n - 1) / 2) s.lineTo(0, roof(0));
      s.lineTo(l, roof(x + l));
    }, 0.08, 0.02);
    for (const z of [-1, 1]) b.add(m.wood, z > 0 ? g : g.clone(), tone(i % 2 ? white : color), [x, FLOOR, z * (D / 2 - 0.05)]);
  }
  for (let i = 0; i < 6; i++) for (const s of [-1, 1]) b.add(m.wood, box(0.08, H, D / 6 - 0.016, 0.025), tone(i % 2 ? white : color), [s * (W / 2 - 0.04), FLOOR + H / 2, (i - 2.5) * (D / 6)]);
  // the roof, with white boards along the gable
  const a = Math.atan2(UP, W / 2);
  const long = Math.hypot(UP, W / 2) + 0.3;
  for (const s of [-1, 1]) {
    const at = (up: number, z: number): V3 => [s * (Math.cos(a) * long * 0.5 + Math.sin(a) * up), FLOOR + H + UP - Math.sin(a) * long * 0.5 + Math.cos(a) * up, z];
    b.add(m.wood, box(long, 0.1, D + 0.56, 0.04), bag.own((x, _y, _z, o) => void o.copy(C(color).multiplyScalar(0.62)).lerp(C(color), smooth(Math.abs(x), 1.4, 0) * 0.5)), at(0.06, 0.06), [0, 0, -s * a]);
    b.add(m.wood, box(long + 0.03, 0.17, 0.06, 0.025), white, at(-0.03, D / 2 + 0.33), [0, 0, -s * a]);
  }
  // the door has a heart in it, and there's a lifebelt over it
  const front = D / 2;
  b.add(m.wood, box(0.86, 1.56, 0.07, 0.025), white, [0, FLOOR + 0.8, front + 0.02]);
  for (const x of [-0.24, 0, 0.24]) b.add(m.wood, box(0.225, 1.44, 0.05, 0.02), tone(color), [x, FLOOR + 0.8, front + 0.055]);
  b.add(m.matte, plate((s) => {
    s.moveTo(0, -0.13);
    s.bezierCurveTo(-0.24, 0.06, -0.12, 0.2, 0, 0.08);
    s.bezierCurveTo(0.12, 0.2, 0.24, 0.06, 0, -0.13);
  }, 0.02, 0.004), '#fff4e4', [0, FLOOR + 1.22, front + 0.09]);
  b.add(m.gold, ball(0.045, 9, 7), '#ffc23a', [0.29, FLOOR + 0.78, front + 0.12]);
  b.add(m.gloss, ring(0.24, 0.075, 28, 9), bag.own((x, y, _z, o) => void o.copy(dye(Math.sin(Math.atan2(y - FLOOR - 2.05, x) * 4) > 0 ? '#e23a2e' : '#fff4e4'))), [0, FLOOR + 2.05, front + 0.06]);
  if (busy) {
    // whoever left a jacket on the chair further down the beach
    bag.in([0.02, FLOOR + 0.98, front + 0.11], [0, 0, 0.08], 1, () => {
      b.add(m.wood, box(0.78, 0.2, 0.03, 0.012), '#d8243a');
      bag.face('busy', 0.74, 0.153, [0, 0, 0.018]);
    });
    const porch = bag.within(b);
    porch.floor = () => 0;
    porch.in([0.52, FLOOR, front + 0.34], [0, 0, 0], 0.66, () => {
      shoe(porch, 0, 0, 0.3);
      shoe(porch, 0.5, 0.1, -0.2);
    });
  }
}

/** Four huts next to each other, with small flags along the roofs; about 11.5 wide. */
export function hutRow(bag: Bag): void {
  const { b, m } = bag;
  const colors = ['#1f8fb4', '#e8505b', '#f5b32e', '#2f9d74'];
  colors.forEach((c, i) => {
    const x = (i - 1.5) * 3.05;
    const z = [0, 0.25, -0.1, 0.2][i];
    bag.in([x, bag.floor(x, z), z], [0, [0.05, -0.04, 0.03, -0.06][i], 0], 1, () => bathhut(bag, c, i === 1));
    if (!i) return;
    for (let k = 0; k < 7; k++) {
      const u = (k + 0.5) / 7;
      const fx = x - 3.05 + u * 3.05;
      b.add(m.cloth, plate((s) => {
        s.moveTo(-0.13, 0);
        s.lineTo(0.13, 0);
        s.lineTo(0, -0.28);
      }, 0.012, 0.002), k % 2 ? '#fff4e4' : '#d8243a', [fx, 3.36 - Math.sin(u * Math.PI) * 0.5, 1.62], [0, 0, (u - 0.5) * 0.5]);
    }
  });
}

/** One pineapple plant: stiff leaves in a rosette, and the fruit on its stalk. */
function pineapple(rng: Rng): THREE.BufferGeometry {
  const loom = new Loom();
  const blades = (n: number, y0: number, long: number, up: [number, number], wide: number, lo: string, hi: string) => {
    for (let i = 0; i < n; i++) {
      const a = i * 2.39996 + rng.range(-0.15, 0.15);
      const lift = mix(up[0], up[1], i / (n - 1));
      const [c, s] = [Math.cos(a), Math.sin(a)];
      const L = long * rng.range(0.85, 1.1);
      const mid = [0, 0.35, 0.7, 1].map((q) => V(c * L * q * Math.cos(lift - q * q * 0.5), y0 + L * q * Math.sin(lift - q * q * 0.5), s * L * q * Math.cos(lift - q * q * 0.5)));
      loom.ribbon(mid, [wide, wide * 0.85, wide * 0.5, 0], V(-s, 0, c), [C(lo), C(lo).lerp(C(hi), 0.4), C(hi), C(hi)], 0.35);
    }
  };
  blades(16, 0.02, 1.25, [0.3, 1.2], 0.075, '#2f6b3c', '#8fb85a');
  blades(9, 1.28, 0.62, [0.6, 1.45], 0.05, '#2c7a3e', '#9ccc5a');
  const g = new Build();
  const any = new THREE.MeshBasicMaterial();
  g.add(any, ball(0.34, 16, 12), (x, y, z, o) => {
    const a = Math.atan2(z, x);
    const k = Math.abs(Math.sin(a * 4 + y * 11)) * Math.abs(Math.sin(a * 4 - y * 11));
    o.copy(dye('#8a4a16')).lerp(dye('#ffb92a'), smooth(k, 0.05, 0.4));
  }, [0, 0.95, 0], [0, 0, 0], [1, 1.35, 1]);
  own(g, any, loom.done());
  const [mesh] = g.into(new THREE.Group());
  any.dispose();
  return mesh.geometry;
}

/** Pineapples in many places. */
export function pineapples(ctx: Ctx, sun: THREE.Vector3, places: Placement[]): void {
  if (!places.length) return;
  const { rng } = ctx;
  const q = new THREE.Quaternion();
  const at = places.map((p) => new THREE.Matrix4().compose(V(p.x, p.y - 0.05, p.z), q.setFromAxisAngle(V(0, 1, 0), p.rot), V(p.scale, p.scale, p.scale)));
  ctx.add(flock(pineapple(rng), windy(ctx.mats, sun, 'bush', '#ffb45a', 0.6, 0.5, 0.1), at, (c) => void c.setScalar(rng.range(0.88, 1.1))));
}

/** A heap of stones where two or three stand together. */
export function heap(bag: Bag, size: number): void {
  for (const [x, z, s, n] of [[0, 0, 1, 3], [1.25, 0.35, 0.62, 2], [-0.55, 1.05, 0.45, 2]] as const) rock(bag, x * size, z * size, [s * size, s * size * 0.8, s * size * 0.9], bag.rng.range(0, 6), null, 0, undefined, n);
}

// ───────────────────────────── in the air ─────────────────────────────

/** A seaplane, about 6 long, the nose towards +x. The propeller is a thing of its own. */
function seaplane(bag: Bag): { body: THREE.Group; prop: THREE.Object3D } {
  const { m } = bag;
  const body = new THREE.Group();
  const b = new Build();
  const [red, cream] = ['#d8243a', '#fff3dc'];
  b.add(m.gloss, taper([[-2.75, 0.42, 0], [-1.4, 0.16, 0], [0.3, 0, 0], [1.6, 0, 0], [2.1, 0, 0]], [0.13, 0.42, 0.74, 0.68, 0.5], 22, 26), (x, y, _z, o) => void o.copy(dye(y < -0.16 ? cream : x > -1.5 && x < -1.2 ? cream : red)));
  b.add(m.gloss, ring(0.5, 0.1, 26, 10), '#ffc23a', [2.1, 0, 0], [0, Math.PI / 2, 0]);
  // two wings above each other, like in the old days
  const wing = (y: number, x: number, half: number) => {
    const loom = new Loom();
    // (points crowd together at the tips, where it's round)
    const span = (v: number) => Math.sin((v - 0.5) * Math.PI);
    loom.sheet(14, 44, (u, v, o) => {
      const k = Math.pow(Math.max(0, 1 - Math.pow(Math.abs(span(v)), 7)), 0.45);
      o.set(Math.cos(u * TAU) * 0.8 * k, Math.sin(u * TAU) * 0.1 * Math.sqrt(k), span(v) * half);
    }, (_u, v, o) => {
      const d = Math.abs(span(v));
      o.copy(dye(d > 0.8 ? red : d > 0.7 ? '#ffc629' : cream));
    });
    bag.within(b).in([x, y, 0], [0, 0, 0.05], 1, () => own(b, m.gloss, loom.done()));
  };
  wing(1.32, 0.75, 3.7);
  wing(-0.3, 0.5, 3.2);
  for (const z of [-2.3, -0.7, 0.7, 2.3]) for (const x of [0.25, 0.95]) b.add(m.gloss, taper([[x, -0.3, z], [x + 0.2, 1.32, z]], [0.045, 0.045], 6, 2), '#c08a4c');
  // the tail carries the flag
  b.add(m.gloss, ball(1, 18, 10), cream, [-2.6, 0.5, 0], [0, 0, 0], [0.42, 0.06, 1.25]);
  b.add(m.gloss, plate((s) => {
    s.moveTo(-0.4, 0);
    s.lineTo(0.42, 0);
    s.quadraticCurveTo(0.3, 0.85, -0.22, 1.02);
    s.quadraticCurveTo(-0.5, 1.05, -0.5, 0.7);
    s.closePath();
  }, 0.07, 0.02), red, [-2.6, 0.45, 0]);
  b.add(m.gloss, box(0.15, 0.94, 0.12, 0.01), cream, [-2.62, 0.95, 0]);
  b.add(m.gloss, box(0.8, 0.15, 0.12, 0.01), cream, [-2.68, 0.9, 0]);
  for (const s of [-1, 1]) {
    b.add(m.gloss, ball(1, 20, 12), (_x, y, _z, o) => void o.copy(dye(y > -1.28 ? red : cream)), [0.55, -1.3, s * 0.95], [0, 0, 0.04], [1.85, 0.24, 0.27]);
    for (const x of [-0.2, 1.1]) b.add(m.gloss, taper([[x, -1.2, s * 0.95], [x, -0.4, s * 0.55]], [0.05, 0.05], 6, 2), '#c08a4c');
  }
  // the pilot
  b.add(m.matte, ball(0.3, 16, 12), '#fff8f0', [-0.15, 0.98, 0], [0, 0, 0], [1.05, 1, 0.95]);
  b.add(m.matte, taper([[-0.35, 0.5, 0], [-0.25, 0.8, 0]], [0.3, 0.22], 12, 4), '#fff8f0');
  b.add(m.gloss, cone(0.1, 0.4, 9), '#ffb02a', [0.28, 0.94, 0], [0, 0, -Math.PI / 2]);
  for (const s of [-1, 1]) b.add(m.gloss, cyl(0.12, 0.12, 0.08, 14), '#3a2a26', [0.06, 1.05, s * 0.17], [Math.PI / 2, s * 0.6, 0]);
  b.add(m.matte, ring(0.24, 0.08, 18, 8), '#ffc629', [-0.26, 0.76, 0], [Math.PI / 2, 0.2, 0]);
  b.add(m.matte, taper([[-0.45, 0.78, 0.05], [-0.95, 0.98, 0.1], [-1.35, 0.9, 0.02]], [0.09, 0.12, 0.07], 7, 9), '#ffc629');
  for (const mesh of b.into(body)) mesh.userData.noShadow = true;
  const p = new Build();
  for (const s of [-1, 1]) p.add(m.gloss, ball(1, 12, 8), (_x, y, _z, o) => void o.copy(dye(Math.abs(y) > 0.95 ? '#ffc629' : '#7a4526')), [0, s * 0.62, 0], [0, s * 0.35, 0], [0.05, 0.62, 0.13]);
  p.add(m.gloss, cone(0.2, 0.45, 14), '#ffc23a', [0.14, 0, 0], [0, 0, -Math.PI / 2]);
  const prop = new THREE.Group();
  for (const mesh of p.into(prop)) mesh.userData.noShadow = true;
  prop.position.set(2.3, 0, 0);
  body.add(prop);
  return { body, prop };
}

/** The gull's aeroplane goes round and round, and says what everybody means. */
export function banner(ctx: Ctx, bag: Bag, x: number, y: number, z: number, r: number, scale = 1, way = 1): void {
  const { body, prop } = seaplane(bag);
  body.scale.setScalar(scale);
  body.name = 'plane';
  ctx.add(body);
  // the cloth, readable from both sides, and the line it hangs on
  const N = 26;
  const [L, H] = [14 * scale, 2.75 * scale];
  const [sx, sy, sw, sh] = SIGNS.banner;
  const g = new THREE.BufferGeometry();
  const count = (N + 1) * 2 * 2;
  const pos = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const nor = new THREE.BufferAttribute(new Float32Array(count * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const uv = new Float32Array(count * 2);
  const idx: number[] = [];
  for (let f = 0; f < 2; f++) {
    for (let i = 0; i <= N; i++) {
      for (let j = 0; j < 2; j++) {
        // the text begins at the plane on one side and ends there on the other
        const u = (f === 0) === way > 0 ? 1 - i / N : i / N;
        uv.set([(sx + u * sw) / 1024, 1 - (sy + (1 - j) * sh) / 1024], (f * (N + 1) * 2 + i * 2 + j) * 2);
      }
      if (i === N) continue;
      const a = f * (N + 1) * 2 + i * 2;
      idx.push(...((f === 0) === way > 0 ? [a, a + 1, a + 2, a + 2, a + 1, a + 3] : [a, a + 2, a + 1, a + 2, a + 3, a + 1]));
    }
  }
  g.setAttribute('position', pos);
  g.setAttribute('normal', nor);
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  // (the evening light shines through it)
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(count * 3).fill(1.45), 3));
  g.setIndex(idx);
  const cloth = new THREE.Mesh(g, bag.m.sign);
  cloth.frustumCulled = false;
  cloth.userData.noShadow = true;
  ctx.add(cloth);
  const ropeG = new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3).setUsage(THREE.DynamicDrawUsage));
  const rope = new THREE.Line(ropeG, new THREE.LineBasicMaterial({ color: '#4a3440' }));
  rope.frustumCulled = false;
  ctx.add(rope);

  /** A point of the way it flies, `back` units behind the nose. */
  const path = (a: number, back: number, o: THREE.Vector3) => {
    const q = a - (way * back) / r;
    return o.set(x + Math.cos(q) * r, y + Math.sin(q * 2) * r * 0.05, z + Math.sin(q) * r * 0.72);
  };
  const [p, q, e] = [V(), V(), new THREE.Euler(0, 0, 0, 'YXZ')];
  ctx.animate((_dt, t) => {
    const a = way * ((t * 7.5 * Math.sqrt(scale)) / r + 2.2);
    path(a, 0, p);
    path(a, -1.5, q).sub(p);
    body.position.copy(p);
    body.position.y += Math.sin(t * 1.4) * 0.25;
    body.rotation.copy(e.set(way * 0.2 + Math.sin(t * 0.9) * 0.05, Math.atan2(-q.z, q.x), Math.atan2(q.y, Math.hypot(q.x, q.z)) + Math.sin(t * 1.1) * 0.03));
    prop.rotation.x = t * 31;
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      const back = 7.5 * scale + u * L;
      path(a, back, p);
      path(a, back - 0.5, q).sub(p).normalize();
      const [nx, nz] = [-q.z, q.x];
      const s = u * L * 0.75 - t * 7;
      const w = Math.sin(s) * 0.34 * scale * (0.35 + u);
      const lean = Math.cos(s) * 0.3;
      for (let j = 0; j < 2; j++) {
        const h = (j - 0.5) * H - u * 0.5 * scale + Math.sin(s * 0.6 + 1) * 0.12 * scale;
        for (let f = 0; f < 2; f++) {
          const k = f * (N + 1) * 2 + i * 2 + j;
          const out = f ? -0.012 : 0.012;
          const side = w * (j ? 0.8 : 1.15);
          pos.setXYZ(k, p.x + nx * (side + out), p.y + h, p.z + nz * (side + out));
          const d = f ? -1 : 1;
          nor.setXYZ(k, (nx - q.x * lean) * d, 0.12, (nz - q.z * lean) * d);
        }
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
    const rp = ropeG.attributes.position as THREE.BufferAttribute;
    rp.setXYZ(0, pos.getX(1), pos.getY(1), pos.getZ(1));
    path(a, 2.8 * scale, p);
    rp.setXYZ(1, p.x, body.position.y + 0.4 * scale, p.z);
    rp.setXYZ(2, pos.getX(0), pos.getY(0), pos.getZ(0));
    rp.needsUpdate = true;
  });
}

// ───────────────────────────── on the water ─────────────────────────────

/** The New Year's cod steers (it would rather be here than on the table), the walrus stands on the skis: once around the island along `way` (points in the sea). */
export function waterski(ctx: Ctx, bag: Bag, way: [number, number][], speed = 13, scale = 1.5): void {
  const { m, surf } = bag;
  const tow = 9.5;

  // ── the boat, the bow towards +x
  const boat = new THREE.Group();
  const b = new Build();
  b.add(m.gloss, new THREE.SphereGeometry(1, 28, 16, 0, TAU, Math.PI / 2, Math.PI / 2), (_x, y, _z, o) => void o.copy(dye(y > 0.42 ? '#fff6ea' : y > 0.3 ? '#ffc629' : '#2f55c8')), [0, 0.72, 0], [0, 0, 0.05], [2.5, 0.95, 1.05]);
  b.add(m.gloss, ball(1, 26, 6), '#a4602c', [0, 0.72, 0], [0, 0, 0.05], [2.46, 0.09, 1.02]);
  b.add(m.gloss, ball(1, 18, 10), '#e0508f', [-0.55, 0.86, 0], [0, 0, 0], [0.55, 0.34, 0.85]);
  b.add(m.gloss, box(0.06, 0.5, 1.5, 0.03), '#bfe9f4', [0.75, 1.12, 0], [0, 0, 0.45]);
  b.add(m.matte, box(0.5, 0.8, 0.5, 0.12), '#2c2a38', [-2.35, 1.0, 0]);
  // the cod sits upright: brown with spots at the back, pale in front, and a beard on its chin
  const line = new THREE.CatmullRomCurve3([V(-0.5, 0.72, 0), V(-0.42, 1.15, 0), V(-0.24, 1.6, 0), V(0.1, 1.94, 0), V(0.5, 2.02, 0), V(0.88, 1.9, 0)]);
  const spine = [...Array(25).keys()].map((i) => [line.getPoint(i / 24), line.getTangent(i / 24)] as const);
  const [back, spot, gold, belly] = [C('#8f8436'), C('#5d5524'), C('#d9b955'), C('#fff6e2')];
  b.add(m.gloss, taper(line.points.map((q): V3 => [q.x, q.y, q.z]), [0.2, 0.34, 0.42, 0.45, 0.38, 0.19], 18, 26), (x, y, z, o) => {
    let [near, front] = [1e9, 0];
    for (const [q, t] of spine) {
      const d = (x - q.x) ** 2 + (y - q.y) ** 2;
      if (d < near) [near, front] = [d, (x - q.x) * t.y - (y - q.y) * t.x];
    }
    o.copy(back).lerp(gold, smooth(front, -0.2, 0.05));
    if (Math.sin(x * 9 + z * 7) * Math.sin(y * 11 - z * 5) > 0.45 && front < 0.05) o.lerp(spot, 0.75);
    o.lerp(belly, smooth(front, 0.05, 0.2));
  });
  b.add(m.gloss, ring(0.13, 0.05, 16, 6), '#c98a5a', [0.98, 1.86, 0], [0, Math.PI / 2 + 0.1, 0.1], [1.25, 0.9, 1]);
  b.add(m.matte, ball(0.11, 9, 7), '#4a2030', [0.96, 1.86, 0], [0, 0, 0], [0.5, 0.9, 1.2]);
  b.add(m.gloss, taper([[0.74, 1.66, 0], [0.8, 1.5, 0.02], [0.72, 1.38, 0]], [0.035, 0.015], 5, 6), '#c98a5a');
  for (const e of [-1, 1]) {
    b.add(m.gloss, ball(0.15, 14, 10), '#ffffff', [0.62, 2.12, e * 0.26], [0, 0, 0], [0.9, 1, 0.7]);
    b.add(m.gloss, ball(0.085, 10, 8), '#14121c', [0.7, 2.13, e * 0.33], [0, 0, 0], [0.8, 1, 0.6]);
    // two fins on the wheel
    b.add(m.gloss, taper([[0.0, 1.52, e * 0.32], [0.34, 1.36, e * 0.4], [0.66, 1.34, e * 0.2]], [0.13, 0.09, 0.05], 8, 8), '#a89a44', [0, 0, 0], [0, 0, 0], [1, 1, 1]);
  }
  b.add(m.gloss, ring(0.26, 0.04, 18, 6), '#3a2c34', [0.68, 1.34, 0], [0, Math.PI / 2, 0.5]);
  // a fin along its back, and the tail over the edge of the seat
  for (const [x, y, turn, long] of [[-0.62, 1.42, 1.25, 0.55], [-0.3, 2.02, 0.7, 0.5]] as const) b.add(m.gloss, plate((q) => {
    q.moveTo(0, 0);
    q.quadraticCurveTo(long * 0.15, long * 0.72, long * 0.5, long * 0.62);
    q.quadraticCurveTo(long * 0.85, long * 0.4, long, 0);
  }, 0.05, 0.01), '#a89a44', [x, y, 0], [0, 0, turn], [1, 1, 1]);
  // goggles, a hat, and a scarf that flies behind it
  bag.within(b).in([0.6, 2.16, 0], [0, Math.PI / 2, 0], 1, () => {
    const p = party(bag.within(b));
    goggles(inside(p, [0, -0.02, 0.24]), 0.82, '#ff8a1f');
    partyHat(inside(p, [0, 0.2, -0.22], [-0.28, 0, 0]), 0.27, 0.62, 0);
  });
  b.add(m.matte, ring(0.41, 0.1, 26, 9), FEST.pink, [-0.24, 1.58, 0], [Math.PI / 2, -0.58, 0]);
  for (const e of [-1, 1]) b.add(m.matte, taper([[-0.58, 1.8, e * 0.04], [-1.0, 1.98 + e * 0.05, e * 0.14], [-1.42, 1.9 - e * 0.06, e * 0.06], [-1.85 + e * 0.12, 2.02, e * 0.2]], [0.1, 0.13, 0.11, 0.02], 8, 14), e > 0 ? FEST.pink : '#ffd76a');
  for (const mesh of b.into(boat)) mesh.userData.noShadow = true;

  // ── the walrus leans back in the line and looks towards +x
  const skier = new THREE.Group();
  const s = new Build();
  const it = bag.within(s);
  const [SKIN, WHITE] = [WALRUS, '#fff6ec'];
  for (const z of [-0.34, 0.34]) {
    s.add(m.gloss, taper([[-1.1, 0.06, z], [0.6, 0.06, z], [1.25, 0.12, z], [1.7, 0.42, z]], [0.13, 0.15, 0.14, 0.06], 8, 16), (x, _y, _z, o) => void o.copy(dye(Math.sin(x * 9) > 0.2 ? '#ffc629' : '#e0508f')), [0, 0, 0], [0, 0, 0], [1, 0.5, 1]);
    s.add(m.skin, taper([[0.1, 0.12, z], [0.28, 0.62, z * 1.05], [-0.1, 1.05, z * 0.9]], [0.15, 0.17, 0.24], 11, 12), SKIN);
    s.add(m.skin, taper([[-0.5, 1.95, z * 1.7], [0.0, 1.72, z * 1.8], [0.72, 1.74, z * 0.7]], [0.2, 0.15, 0.12], 10, 12), SKIN);
    s.add(m.skin, ball(0.15, 10, 8), SKIN, [0.76, 1.74, z * 0.7]);
  }
  s.add(m.skin, ball(1, 24, 16), SHORTS, [-0.16, 1.15, 0], [0, 0, 0.25], [0.56, 0.42, 0.6]);
  s.add(m.skin, ball(1, 26, 18), (x, _y, _z, o) => void o.copy(dye(SKIN)).lerp(dye('#dca88e'), smooth(x, 0, 0.25) * 0.8), [-0.3, 1.62, 0], [0, 0, 0.25], [0.64, 0.64, 0.66]);
  s.add(m.gloss, ring(0.57, 0.05, 28, 7), '#ffc629', [-0.2, 1.32, 0], [Math.PI / 2, 0.22, 0]);
  it.in([-0.62, 2.62, 0], [0, Math.PI / 2, 0], 1, () => walrusHead(it, false));
  // the handle and the line to the boat
  s.add(m.gloss, cyl(0.05, 0.05, 0.9, 8), '#7a4526', [0.8, 1.74, 0], [Math.PI / 2, 0, 0]);
  s.add(m.gloss, taper([[0.8, 1.74, 0], [tow * 0.5, 1.2, 0], [tow - 2.2, 1.15, 0]], [0.03, 0.03], 5, 12), WHITE);
  for (const mesh of s.into(skier)) mesh.userData.noShadow = true;
  boat.name = 'cod';
  skier.name = 'walrus';
  for (const g of [boat, skier]) {
    g.scale.setScalar(scale);
    ctx.add(g);
  }

  // ── the wake: two arms of foam that widen and fade
  const N = 26;
  const wakeG = new THREE.BufferGeometry();
  const pos = new THREE.BufferAttribute(new Float32Array((N + 1) * 4 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  const col = new Float32Array((N + 1) * 4 * 4);
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const u = i / N;
    for (let j = 0; j < 4; j++) col.set([1, 0.95, 0.88, (j === 1 || j === 2 ? 0.75 : 0) * Math.pow(1 - u, 1.4) * smooth(u, 0, 0.04)], (i * 4 + j) * 4);
    if (i < N) for (const j of [0, 1, 2]) idx.push(i * 4 + j, i * 4 + j + 1, i * 4 + j + 4, i * 4 + j + 1, i * 4 + j + 5, i * 4 + j + 4);
  }
  wakeG.setAttribute('position', pos);
  wakeG.setAttribute('color', new THREE.BufferAttribute(col, 4));
  wakeG.setIndex(idx);
  const wake = new THREE.Mesh(wakeG, new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide }));
  wake.frustumCulled = false;
  wake.userData.noShadow = true;
  wake.renderOrder = 3;
  ctx.add(wake);

  const curve = new THREE.CatmullRomCurve3(way.map(([x, z]) => V(x, 0, z)), true, 'centripetal');
  const len = curve.getLength();
  const at = (d: number, o: THREE.Vector3) => curve.getPointAt((((d / len) % 1) + 1) % 1, o);
  const [p, q, w] = [V(), V(), V()];
  ctx.animate((_dt, t) => {
    const d = t * speed;
    const hop = Math.sin(t * 3.1) * 0.1 + Math.sin(t * 4.7) * 0.06;
    at(d, p);
    at(d + 1.5, q);
    boat.position.set(p.x, surf.at(p.x, p.z) - 0.1 + hop * 0.6, p.z);
    boat.rotation.set(Math.sin(t * 2.3) * 0.05, Math.atan2(-(q.z - p.z), q.x - p.x), 0.1 + hop * 0.35, 'YXZ');
    // it swings from side to side behind the boat
    at(d - tow * scale, w);
    const swing = Math.sin(t * 0.7) * 2.6 * scale;
    const [dx, dz] = [p.x - w.x, p.z - w.z];
    const l = Math.hypot(dx, dz) || 1;
    w.x += (-dz / l) * swing;
    w.z += (dx / l) * swing;
    skier.position.set(w.x, surf.at(w.x, w.z) + 0.04 + Math.abs(hop) * 0.7, w.z);
    skier.rotation.set(-Math.cos(t * 0.7) * 0.2, Math.atan2(-(p.z - w.z), p.x - w.x), 0.06 + hop * 0.3, 'YXZ');
    for (let i = 0; i <= N; i++) {
      const u = i / N;
      at(d - 1.5 * scale - u * 34, p);
      at(d - 1.5 * scale - u * 34 + 0.6, q).sub(p).normalize();
      const y = surf.at(p.x, p.z) + 0.1;
      for (let j = 0; j < 4; j++) {
        const side = (j - 1.5) * (0.55 + u * 2.9) * scale * 0.75 + Math.sin(i * 1.9 + j * 2.1) * 0.12;
        pos.setXYZ(i * 4 + j, p.x - q.z * side, y, p.z + q.x * side);
      }
    }
    pos.needsUpdate = true;
  });
}

/** Small lamps in the colours of the evening between the crowns of palms that stand close enough. */
export function lights(bag: Bag, crowns: THREE.Vector3[], most: number): void {
  const used = new Map<THREE.Vector3, number>();
  let n = 0;
  for (const a of crowns) {
    for (const z of crowns) {
      if (n >= most || a === z || (used.get(a) ?? 0) > 1 || (used.get(z) ?? 0) > 0) continue;
      const d = a.distanceTo(z);
      if (d < 6 || d > 14 || Math.abs(a.y - z.y) > 4) continue;
      used.set(a, (used.get(a) ?? 0) + 1);
      used.set(z, (used.get(z) ?? 0) + 1);
      const from: V3 = [a.x, a.y - 0.3, a.z];
      bag.string(from, [z.x, z.y - 0.3, z.z], 1.2 + d * 0.06, Math.round(d), FESTIVE, 0.17);
      n++;
    }
  }
}
