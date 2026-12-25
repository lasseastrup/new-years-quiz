import * as THREE from 'three';
import type { Placement } from '../kit.ts';
import { ball, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { bushes, dye, grass, own, Palms, type Palm } from './hav-green.ts';
import { balloon, crab, farIslands, gulls, ship, thief, walrusAfloat } from './hav-life.ts';
import { banner, heap, hutRow, lights, pineapples, pool, sandman, waterski } from './hav-fun.ts';
import { castle, discoPalm, lightPalm } from './hav-marks.ts';
import { type Bag, beachBall, board, boat, bottlePost, bucket, cooler, drink, FESTIVE, flipflops, footprints, parasol, partyChair, rock, rockets, scallop, signpost, spire, starfish, surfboards, torch, towel } from './hav-props.ts';
import { meadow } from './hav-sea.ts';
import type { Roadside } from './hav.ts';
import { Build } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Where everything stands: the bay around a court (every thing put there by
//  hand), and the whole island for a race (spread out by the dice).
// ─────────────────────────────────────────────────────────────────────────────

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const TAU = Math.PI * 2;

/** Small things in many places. */
function sprinkle(bag: Bag, mat: THREE.Material, geo: THREE.BufferGeometry, places: Placement[], tones: string[]): void {
  const { rng, ctx } = bag;
  if (!places.length) return;
  const im = new THREE.InstancedMesh(geo, mat, places.length);
  const [q, m, c] = [new THREE.Quaternion(), new THREE.Matrix4(), new THREE.Color()];
  places.forEach((p, i) => {
    q.setFromEuler(new THREE.Euler(rng.range(-0.12, 0.12), p.rot, rng.range(-0.12, 0.12)));
    im.setMatrixAt(i, m.compose(V(p.x, p.y, p.z), q, V(p.scale, p.scale, p.scale)));
    im.setColorAt(i, c.set(rng.pick(tones)));
  });
  im.computeBoundingSphere();
  // (flat on the sand: nobody misses their shadow in a race)
  if (!ctx.stage) quiet(im);
  ctx.add(im);
}

/** No shadow from these: the sea doesn't show any, and drawing them twice costs four karts' worth of pictures. */
function quiet<T extends THREE.Object3D>(o: T): T {
  o.traverse((m) => void (m.userData.noCast = true));
  return o;
}

const spot = (bag: Bag, x: number, z: number, scale: number, rot = bag.rng.range(0, TAU)): Placement => ({ x, z, y: bag.ctx.heightAt(x, z), rot, scale });

/** Shells and starfish: many near the water, a few further up. */
function treasures(bag: Bag, near: () => [number, number] | null, n: number): void {
  const { rng, m } = bag;
  const lots: Placement[][] = [[], [], []];
  for (let i = 0; i < n; i++) {
    const at = near();
    if (!at) continue;
    const k = i % 5 === 0 ? 1 : i % 3 === 0 ? 2 : 0;
    lots[k].push(spot(bag, at[0], at[1], [rng.range(0.24, 0.42), rng.range(0.28, 0.46), rng.range(0.34, 0.6)][k]));
  }
  const cone = spire();
  const g = cone.toNonIndexed();
  const p = g.attributes.position;
  const col = new Float32Array(p.count * 3);
  const [a, b] = [new THREE.Color('#fff0dc'), new THREE.Color('#d98a5a')];
  const c = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    c.copy(a).lerp(b, 0.5 + 0.5 * Math.sin(p.getX(i) * 26 + p.getZ(i) * 9));
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.computeVertexNormals();
  sprinkle(bag, m.gloss, scallop(), lots[0], ['#ffffff', '#ffdccb', '#ffc6c0', '#fff0c8', '#e6d4ff']);
  sprinkle(bag, m.gloss, starfish(), lots[1], ['#ff7a3c', '#ff5a4a', '#ffa63a', '#e8508a']);
  // (the pointed ones are too small to be seen from a kart)
  if (bag.ctx.stage) sprinkle(bag, m.gloss, g, lots[2], ['#ffffff', '#ffe0c0', '#f2cdb4']);
}

/** Seaweed and driftwood, left in a line by the last high water. */
function wrack(bag: Bag, line: [number, number][], n: number): void {
  const { b, m, rng, ctx } = bag;
  for (let i = 0; i < n; i++) {
    const k = rng.range(0, line.length - 1.001);
    const j = Math.floor(k);
    const x = THREE.MathUtils.lerp(line[j][0], line[j + 1][0], k - j) + rng.range(-0.3, 0.3);
    const z = THREE.MathUtils.lerp(line[j][1], line[j + 1][1], k - j) + rng.range(-0.35, 0.35);
    const pts: V3[] = [];
    let a = rng.range(0, TAU);
    let [px, pz] = [x, z];
    for (let s = 0; s < 5; s++) {
      pts.push([px, ctx.heightAt(px, pz) + 0.03 + rng.range(0, 0.04), pz]);
      px += Math.cos(a) * 0.17;
      pz += Math.sin(a) * 0.17;
      a += rng.range(-0.9, 0.9);
    }
    b.add(m.gloss, taper(pts, [0.02, 0.05, 0.045, 0.015], 5, 9), rng.pick(['#3a4a22', '#4d5a26', '#5e3a22', '#2f4a30']), [0, 0, 0], [0, 0, 0]);
  }
}

/** A rounded pebble here and there. */
function pebbles(bag: Bag, places: Placement[]): void {
  const g = new THREE.IcosahedronGeometry(1, 2);
  g.scale(1, 0.55, 0.8);
  const n = g.attributes.position.count;
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  sprinkle(bag, bag.m.gloss, g, places, ['#b9a7a4', '#8d7f86', '#d8c4b0', '#a5887c', '#e8dccb', '#7c7480']);
}

// ───────────────────────────── the bay ─────────────────────────────

export function dressBay(bag: Bag, coast: (x: number) => number): void {
  const { ctx, rng, sun, surf, palms, b } = bag;
  const { mats } = ctx;

  // ── left: palms, one of them with a mirror ball, the unsinkable boat and a castle
  const lefts: Palm[] = [
    { x: -23.6, y: 0, z: -13.2, high: 9.4, lean: [4.1, -1.2], size: 1.02 },
    { x: -27.5, y: 0, z: -15.6, high: 12.6, lean: [1.4, -2.4], size: 1.12 },
    { x: -30.5, y: 0, z: -11.4, high: 10.2, lean: [-2.6, -1.0], size: 1.05 },
  ];
  const rights: Palm[] = [
    { x: 30.2, y: 0, z: -17.5, high: 11.6, lean: [-2.2, -1.6], size: 1.08 },
    { x: 32.6, y: 0, z: -12.2, high: 9.2, lean: [2.6, 1.0], size: 1 },
    { x: 26.4, y: 0, z: -6.2, high: 8.2, lean: [2.8, -1.4], size: 0.95 },
  ];
  const rest: Palm[] = [
    { x: -31, y: 0, z: 4, high: 9, lean: [-2.4, 1.5] },
    { x: -26.5, y: 0, z: 17, high: 10.6, lean: [-1.6, -2.2] },
    { x: -38, y: 0, z: -4, high: 11.5, lean: [1.2, 2.6] },
    { x: 37, y: 0, z: 3, high: 10.8, lean: [2, 2.2] },
    { x: 33, y: 0, z: 20, high: 9.4, lean: [-1.6, 2.6] },
    { x: 43, y: 0, z: -8, high: 12, lean: [2.4, -1.4] },
    { x: -12, y: 0, z: 37, high: 10, lean: [2, 2] },
    { x: 9, y: 0, z: 41, high: 11.4, lean: [-2.6, 1] },
    { x: 24, y: 0, z: 35, high: 9, lean: [2.4, 0.6] },
  ];
  const stand = (p: Palm) => ({ ...p, y: ctx.heightAt(p.x, p.z) });
  const [l0, l1, l2] = lefts.map((p) => palms.add(b, stand(p)));
  const [r0, r1] = rights.map((p) => palms.add(b, stand(p)));
  for (const p of rest) palms.add(b, stand(p));
  // the leaning one is the disco
  lightPalm(bag, Palms.line(stand(lefts[0])), 0.34);
  discoPalm(bag, l0, [0.9, 0.5], 0.62);
  const hang = (a: THREE.Vector3, z: THREE.Vector3, sag: number, n: number) => bag.string([a.x, a.y - 0.25, a.z], [z.x, z.y - 0.25, z.z], sag, n, FESTIVE, 0.15);
  hang(l0, l1, 1.5, 11);
  hang(l1, l2, 1.8, 13);
  hang(r0, r1, 1.7, 13);

  bag.put(-20.6, -11.3, 0.52, 1, boat, undefined, [0.02, -0.13]);
  const [shell, fish] = [scallop(), starfish()];
  bag.put(-17.3, -5.6, 0.42, 0.86, () => castle(bag, shell, fish));
  // he lent his hat to nobody: the bucket next to the castle is another one
  bag.put(-15.7, -8.7, 0.42, 0.92, sandman);
  bag.put(-16.3, -2.7, 0.6, 0.9, () => bucket(bag));
  bag.put(-18.6, -0.9, 0, 1, () => beachBall(bag, 0.72));
  bag.put(-16.3, 1.6, -0.5, 1, () => towel(bag, ['#e8344e', '#fff3dc', '#ffc13b'], 1.7, 3.3, 'flag'));
  bag.put(-17.9, 2.4, 0.4, 1, () => flipflops(bag));

  // ── right: the bar, and somebody's day at the beach
  bag.put(17.5, -6.1, Math.PI - 0.32, 1, partyChair);
  bag.put(19.6, -7.7, 0.3, 1, () => parasol(bag, ['#e8344e', '#fff3dc'], 2.7, 4.3), undefined, [0.06, 0.12]);
  bag.put(16.0, -2.0, 0.32, 1, () => towel(bag, ['#1c9aa0', '#fff3dc', '#ff8a5a']));
  bag.put(18.9, -2.6, -0.5, 0.95, cooler);
  bag.put(15.2, -8.0, 0, 0.9, () => drink(bag, '#ffc629'));
  bag.put(15.9, 2.7, 0.5, 1, rockets);
  bag.put(25.4, -10.3, -0.5, 1, () => surfboards(bag, [['#ffc629', '#fff3dc', '#e8344e'], ['#1fa3b0', '#fff3dc', '#ff8a5a'], ['#ff6f91', '#fff3dc', '#6a3fb0']]));
  bag.put(16.9, -11.5, -0.2, 1, signpost);

  // ── torches along the water, and the ones who watch over it
  for (const [x, z] of [[-14.7, -10.2], [13.5, -10.9], [-22.6, -6.2], [23.4, -3.4]] as const) {
    bag.put(x, z, rng.range(0, 6), 1, () => torch(bag, 3.1));
    ctx.solid(x, z, 0.4, 4);
  }
  for (const [x, z, c] of [[-14.7, -10.2, '#ff8a3c'], [13.5, -10.9, '#ff8a3c']] as const) {
    const l = new THREE.PointLight(c, 26, 11, 2);
    l.position.set(x, ctx.heightAt(x, z) + 3.7, z);
    ctx.light(l);
    ctx.animate((_dt, t) => void (l.intensity = 26 * (0.87 + 0.06 * Math.sin(t * 4.7 + x) + 0.03 * Math.sin(t * 9.3 + x * 2))));
  }
  bag.put(11.3, -14.4, -1.15, 0.92, thief);
  bag.put(-12.2, -11.6, 0.22, 0.8, () => board(bag, 'hugs', 2.5, 1.65, 0.75));
  bag.put(20.6, 4.4, -0.5, 0.9, () => board(bag, 'gulls', 2.4, 1.6, 0.8));

  // ── stones where the land ends
  const level = ctx.theme.water!.level;
  const stones: [number, number, number, number, number][] = [
    [-15.4, -17.6, 1.5, 1.2, 1.3], [-17.4, -19.6, 2.3, 1.9, 2.0], [-13.9, -16.6, 0.75, 0.5, 0.7], [-19.6, -23.2, 1.6, 1.1, 1.8], [-24.4, -25.4, 2.6, 2.3, 2.2], [-31.5, -24.4, 2.2, 1.5, 2.4],
    [15.9, -20.4, 1.5, 1.1, 1.2], [18.5, -26.3, 2.4, 2.2, 2.1], [14.6, -18.4, 0.7, 0.5, 0.8], [21.2, -30.6, 2.0, 1.3, 1.7], [29.6, -32.6, 2.9, 2.6, 2.5], [36.4, -29.4, 1.9, 1.3, 2.2],
    [-9.4, -26.5, 1.1, 0.75, 0.9], [22.6, -11.2, 0.8, 0.6, 0.9], [-24.8, -9.4, 1.0, 0.7, 0.8],
  ];
  for (const [x, z, a, h, c] of stones) {
    rock(bag, x, z, [a, h, c], rng.range(0, 6), level, Math.max(level - 0.5, ctx.heightAt(x, z)));
    if (x < -8 || x > 8) if (z > -28 && ctx.heightAt(x, z) < level + 0.1) surf.ring(x, z, (a + c) * 0.46, 0.8);
  }

  // ── what the sea left: most of it along the water, some around the court
  treasures(bag, () => {
    if (rng.chance(0.3)) return rng.chance(0.4) ? [rng.range(-13, 13), rng.range(8.2, 13)] : [(rng.chance(0.5) ? 1 : -1) * rng.range(13.8, 22), rng.range(-7, 14)];
    const x = rng.range(-23, 23);
    const z = coast(x) + rng.range(1.1, 5.2) * (rng.chance(0.75) ? 1 : 3);
    return Math.abs(x) < 13.6 && z > -8.2 ? null : [x, z];
  }, 108);
  footprints(bag, [[-17, 13.2], [-9, 10.2], [0, 9.3], [8, 10.1], [14.6, 6.4], [16.6, 0.6], [17.1, -3.6]]);
  wrack(bag, [[-15.5, -12.2], [-12.5, -9.9], [-8, -9.3], [-3, -9.6], [3, -9.5], [8, -9.2], [12.5, -9.7], [15.5, -12]], 34);
  const loose: Placement[] = [];
  for (let i = 0; i < 90; i++) {
    const x = rng.range(-26, 26);
    const z = rng.chance(0.5) ? coast(x) + rng.range(0.6, 3.4) : rng.range(-8, 15);
    if (Math.abs(x) < 13.7 && z > -8 && z < 7.8) continue;
    loose.push(spot(bag, x, z, rng.range(0.05, 0.17)));
  }
  pebbles(bag, loose);
  bag.put(-5.6, -11.5, 0.9, 1.05, bottlePost);
  bag.put(9.6, -9.6, 2.2, 1, () => flipflops(bag, '#35b7d8'));

  // ── green
  const land = (min: number) => (x: number, z: number) => ctx.heightAt(x, z) > min;
  const tufts = [...ctx.place(Math.round(230 * ctx.density), 0.5, { zone: (x, z) => land(0.75)(x, z) && Math.hypot(x, z) < 60 && Math.hypot(x + 20.6, z + 11.3) > 3.4, scale: [0.8, 1.5], solid: false })];
  for (const [x, z] of [[-25.4, -11.7], [-26.4, -13.6], [-23.4, -14.6], [28.2, -15.6], [24.9, -5.2], [-19.9, -7.8], [22.4, -7.6], [-21.2, 1.2], [21.8, 0.6]] as const) for (let i = 0; i < 4; i++) tufts.push(spot(bag, x + rng.range(-0.8, 0.8), z + rng.range(-0.8, 0.8), rng.range(0.7, 1.2)));
  ctx.add(grass(mats, sun, tufts, rng, { tall: 1.25, blades: 30 }));
  const shrubs = [[-26.6, -10.8, 1.2], [-29.2, -13.8, 1.5], [-24.2, -16.2, 1.0], [28.8, -13.8, 1.3], [31.4, -15.4, 1.5], [27.6, -20.4, 1.25], [-27.8, 0.4, 1.4], [-24.6, 7.6, 1.2], [26.6, 6.2, 1.3], [29.8, -1.4, 1.5], [-33, -8, 1.6], [35, -4, 1.6], [-29, 13, 1.5], [30, 14, 1.5], [-20, 31, 1.6], [17, 33, 1.5], [0, 35, 1.7]].map(([x, z, s]) => spot(bag, x, z, s));
  ctx.add(bushes(mats, sun, shrubs, rng));

  // ── those who move
  crab(ctx, [[13.4, -9.4], [14.6, -5.0], [14.3, -1.2], [15.0, 3.4], [14.2, -3.0], [13.2, -10.6]], '#f0442c', 1.15);
  crab(ctx, [[-13.8, -9.0], [-14.3, -3.4], [-14.5, 2.6], [-14.2, -6.2]], '#ff7a2e', 0.95);
  walrusAfloat(ctx, surf, bag, 13.6, -25.2, -0.25, 1.35);
  gulls(ctx, sun, [
    { x: -14, y: 13, z: -40, r: 13, speed: 5.5 },
    { x: -8, y: 16, z: -46, r: 17, speed: 6 },
    { x: 24, y: 12.5, z: -34, r: 10, speed: -5 },
    { x: 4, y: 19, z: -62, r: 22, speed: 6.5 },
    { x: -34, y: 21, z: -52, r: 12, speed: -5.5 },
    { x: 22, y: 10.5, z: -28, r: 8, speed: 5 },
  ]);
  ship(ctx, bag, -62, -168, 0.42, 1.15);
  balloon(ctx, bag, 46, 36, -118, 1.05);
  banner(ctx, bag, 24, 20.5, -64, 34, 1.7, -1);
  balloon(ctx, bag, -128, 58, -210, 1);
  farIslands(bag, [[-210, -330, 80, 38], [150, -430, 110, 34], [290, -330, 60, 24], [10, -560, 70, 20], [-420, -300, 90, 30]]);
}

// ───────────────────────────── the island ─────────────────────────────

/** A dinghy with one striped sail. */
function dinghy(b: Build, bag: Bag, c0: string, c1: string): void {
  const { m } = bag;
  b.add(m.gloss, new THREE.SphereGeometry(1, 22, 14, 0, TAU, Math.PI / 2, Math.PI / 2), (_x, y, _z, o) => void o.copy(dye(y > -0.14 ? c0 : '#fff6ea')), [0, 0.62, 0], [0, 0, 0], [2.6, 0.95, 1.0]);
  b.add(m.varnish, ball(1, 22, 5), '#c08a4c', [0, 0.62, 0], [0, 0, 0], [2.6, 0.07, 1]);
  b.add(m.varnish, taper([[0.5, 0.5, 0], [0.5, 6.6, 0]], [0.07, 0.05], 7, 2), '#e8d2a8');
  const s = 12;
  const g = new THREE.BufferGeometry();
  const pos: number[] = [];
  const col: number[] = [];
  const [a, z] = [new THREE.Color(c0), new THREE.Color(c1)];
  const p = (u: number, v: number): V3 => [0.42 - u * (1 - v) * 2.9, 1.25 + v * 5.1, Math.sin(u * Math.PI) * 0.5 * (1 - v)];
  for (let j = 0; j < s; j++) {
    const c = j % 3 === 1 ? z : a;
    for (let i = 0; i < 4; i++) {
      const [q0, q1, q2, q3] = [p(i / 4, j / s), p((i + 1) / 4, j / s), p((i + 1) / 4, (j + 1) / s), p(i / 4, (j + 1) / s)];
      for (const q of [q0, q1, q2, q0, q2, q3]) {
        pos.push(...q);
        col.push(c.r, c.g, c.b);
      }
    }
  }
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.computeVertexNormals();
  own(b, m.paper, g);
}

/** Things that ride on the waves: one matrix each, every frame. */
function afloat(bag: Bag, group: THREE.Group, places: Placement[], heel: number): void {
  const { ctx, surf } = bag;
  const meshes = group.children as THREE.InstancedMesh[];
  for (const im of meshes) {
    im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    im.frustumCulled = false;
  }
  const [q, e, m] = [new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), new THREE.Matrix4()];
  ctx.animate((_dt, t) => {
    places.forEach((p, i) => {
      e.set(Math.sin(t * 0.9 + i * 1.7) * 0.05 + heel, p.rot + Math.sin(t * 0.2 + i) * 0.1, Math.sin(t * 1.1 + i * 2.3) * 0.05);
      m.compose(V(p.x, surf.at(p.x, p.z) - 0.05, p.z), q.setFromEuler(e), V(p.scale, p.scale, p.scale));
      for (const im of meshes) im.setMatrixAt(i, m);
    });
    for (const im of meshes) im.instanceMatrix.needsUpdate = true;
  });
}

export function dressIsland(bag: Bag, islets: [number, number, number, number][], shore: (x: number, z: number) => number, road: (x: number, z: number) => Roadside, roadAt: (s: number) => [number, number]): void {
  const { ctx, rng, sun, palms, m } = bag;
  const { mats, density } = ctx;
  const level = ctx.theme.water!.level;
  const h = ctx.heightAt;
  const dry = (x: number, z: number) => h(x, z) > 0.25;
  const beach = (x: number, z: number) => h(x, z) > level + 0.55 && h(x, z) < 1.5 && meadow(x, z) < 0.15;
  const ground = ctx.root.getObjectByName('ground') as THREE.Mesh<THREE.BufferGeometry, THREE.Material> | undefined;
  if (ground) (ground.material.userData.green as { value: number }).value = 1;

  // ── along the road, by hand: what the drivers pass, turned towards them as they come
  const [shell, fish] = [scallop(), starfish()];
  /** One thing between two points of the lap, on the side of the `sea` or of the land; `deep` = how far from the rail it may stand. */
  const beside = (r: number, s0: number, s1: number, sea: boolean, fn: (bag: Bag) => void, { scale = 1, high = 2, deep = sea ? 3 : 6, face = 24 } = {}): Placement | null => {
    const size = r * scale;
    const [at] = ctx.scatter.take(1, size, 0.5, (x, z) => {
      const q = road(x, z);
      return q.sea === sea && q.d > 14 + size && q.d < 14.6 + size + deep && q.s > s0 && q.s < s1 && h(x, z) > level + 0.6;
    }, 4000);
    if (!at) return null;
    const [tx, tz] = roadAt(Math.max(0, road(at.x, at.z).s - face));
    const rot = Math.atan2(tx - at.x, tz - at.z);
    bag.put(at.x, at.z, rot, scale, fn);
    ctx.solid(at.x, at.z, size, high * scale);
    ctx.spot(at.x, h(at.x, at.z), at.z);
    return { x: at.x, z: at.z, y: h(at.x, at.z), rot, scale };
  };
  const [SEA, LAND] = [true, false];
  // the big ones first, they need the room
  beside(3.5, 285, 345, LAND, () => {
    castle(bag, shell, fish);
    bag.in([2.55, 0, 2.7], [0, 0.18, 0.04], 1, () => board(bag, 'sale', 2.1, 0.56, 0.42));
  }, { scale: 2.5, high: 4, deep: 8 });
  beside(6, 74, 128, LAND, hutRow, { high: 3.4 });
  for (const [s0, s1] of [[130, 186], [236, 284], [350, 440]]) beside(3.4, s0, s1, LAND, () => pool(bag, 2.7));
  // the start: rockets in bottles, and the one who doesn't melt
  beside(1.3, 34, 52, SEA, rockets, { scale: 1.6, high: 4 });
  beside(1.4, 56, 76, SEA, sandman, { scale: 1.4, high: 3.4 });
  beside(1.8, 80, 98, SEA, partyChair, { scale: 1.25 });
  beside(1.9, 102, 126, SEA, () => surfboards(bag, [['#ffc629', '#fff3dc', '#e8344e'], ['#1fa3b0', '#fff3dc', '#ff8a5a'], ['#ff6f91', '#fff3dc', '#6a3fb0']]), { scale: 1.25, high: 4 });
  beside(2.4, 130, 158, SEA, boat, { scale: 1.1 });
  // a warning just before the pier, for good reasons
  beside(1.3, 160, 187, SEA, () => board(bag, 'hugs', 2.5, 1.65), { scale: 1.35, high: 3 });
  // home again
  beside(1.2, 238, 256, SEA, cooler, { scale: 1.35 });
  beside(2.4, 258, 284, SEA, boat, { scale: 1.1 });
  beside(1.3, 290, 312, SEA, () => board(bag, 'gulls', 2.4, 1.6), { scale: 1.35, high: 3 });
  beside(1.4, 318, 342, SEA, sandman, { scale: 1.4, high: 3.4 });
  beside(1.9, 348, 372, SEA, () => surfboards(bag, [['#6a3fb0', '#fff3dc', '#ffc629'], ['#e8344e', '#fff3dc', '#1fa3b0'], ['#2fae6a', '#fff3dc', '#ff8a5a']]), { scale: 1.25, high: 4 });
  beside(1.8, 378, 398, SEA, partyChair, { scale: 1.25 });
  beside(1.3, 402, 424, SEA, rockets, { scale: 1.6, high: 4 });
  beside(1.1, 430, 458, SEA, signpost, { scale: 1.4, high: 5 });
  // two palms with a mirror ball over the road's edge
  for (const [s0, s1] of [[18, 40], [356, 392]]) {
    const at = beside(1.5, s0, s1, LAND, () => {}, { high: 9, deep: 4 });
    if (!at) continue;
    const p: Palm = { x: at.x, y: at.y, z: at.z, high: 9.6, lean: [Math.sin(at.rot) * 1.6, Math.cos(at.rot) * 1.6], size: 1.08 };
    const top = palms.add(bag.b, p);
    lightPalm(bag, Palms.line(p), 0.36);
    discoPalm(bag, top, [Math.sin(at.rot) * 1.1, Math.cos(at.rot) * 1.1], 0.7);
  }
  for (const s0 of [4, 62, 130, 240, 300, 350, 400, 440]) beside(0.6, s0, s0 + 22, LAND, () => torch(bag, 3.2), { scale: 1.2, high: 4, deep: 2 });

  // ── palms, in groves; a trunk needs little room, so they come close to the road
  const lone: Placement[] = [];
  for (const [s0, s1] of [[28, 58], [58, 74], [128, 150], [160, 188], [237, 262], [262, 286], [345, 366], [384, 416], [424, 460]]) {
    const at = beside(1.2, s0, s1, LAND, () => {}, { high: 9, deep: 4.5 });
    if (at) lone.push({ ...at, scale: rng.range(0.9, 1.2) });
  }
  const grove = (x: number, z: number) => Math.sin(x * 0.045 + 1) * Math.cos(z * 0.052 - 0.4) > -0.3;
  const trees = ctx.place(38, 1.5, { gap: 1.9, zone: (x, z) => dry(x, z) && grove(x, z), scale: [0.8, 1.2], spot: true, height: 9 });
  trees.push(...lone);
  for (const [x, z, r] of islets) {
    for (let i = 0; i < 4; i++) {
      const a = rng.range(0, TAU);
      const d = rng.range(0, r * 0.32);
      trees.push(spot(bag, x + Math.cos(a) * d, z + Math.sin(a) * d, rng.range(0.9, 1.3)));
    }
  }
  ctx.add(palms.spread(trees, 3, 11));
  lights(bag, palms.crowns, 9);

  // ── green
  const lawn = ctx.place(Math.round(760 * density), 0.5, { gap: 0.4, zone: (x, z) => h(x, z) > 0.55 && meadow(x, z) > 0.12, scale: [0.7, 1.5], solid: false });
  ctx.add(quiet(grass(mats, sun, lawn, rng, { tall: 0.62, blades: 13, lush: true })));
  ctx.add(grass(mats, sun, ctx.place(Math.round(260 * density), 0.6, { zone: (x, z) => h(x, z) > 0.4 && meadow(x, z) < 0.3, scale: [0.9, 1.7], solid: false }), rng, { tall: 1.25, blades: 11 }));
  const near = trees.filter((_, i) => i % 2 === 0).map((p) => spot(bag, p.x + rng.range(-1.6, 1.6), p.z + rng.range(-1.6, 1.6), rng.range(0.7, 1.15)));
  const shrubs = bushes(mats, sun, [...near, ...ctx.place(Math.round(46 * density), 1.3, { zone: (x, z) => h(x, z) > 0.5 && meadow(x, z) > -0.35, scale: [0.9, 1.7], solid: false, spot: true })], rng);
  // (the leaves' shadow will do for the flowers too)
  if (shrubs.children[1]) quiet(shrubs.children[1]);
  ctx.add(shrubs);
  pineapples(ctx, sun, ctx.place(Math.round(30 * density), 0.8, { gap: 0.6, zone: (x, z) => h(x, z) > 0.5 && meadow(x, z) > -0.1, scale: [0.9, 1.5], solid: false }));

  // ── days at the beach
  const looks: [[string, string], string[]][] = [
    [['#e8344e', '#fff3dc'], ['#1c9aa0', '#fff3dc', '#ff8a5a']],
    [['#1c9aa0', '#fff3dc'], ['#e8344e', '#fff3dc', '#ffc13b']],
    [['#ffb52e', '#fff3dc'], ['#6a4fc0', '#fff3dc', '#ffc13b']],
  ];
  for (const [shade, cloth] of looks) {
    const one = new Build();
    const it = bag.within(one);
    one.at([0, 0, 0], [0.06, 0, 0.1]);
    parasol(it, shade);
    one.at([1.4, 0.02, 1.5], [0, 0.35, 0]);
    // (flat ground: it's put in many places)
    it.floor = () => 0;
    towel(it, cloth);
    one.at([-1.5, 0, 1.0]);
    beachBall(it, 0.55);
    const sets = one.many(ctx.place(5, 1.9, { zone: beach, scale: [1, 1.35], spot: true, height: 4 }), rng);
    // (a towel lies on its own shadow)
    for (const im of sets.children) im.userData.noCast = (im as THREE.Mesh).material === m.cloth;
    ctx.add(sets);
  }
  const stones = new Build();
  const plain = bag.within(stones);
  heap(plain, 1.5);
  ctx.add(stones.many(ctx.place(Math.round(34 * density), 1.7, { zone: (x, z) => h(x, z) > level - 0.9 && h(x, z) < level + 1.3, scale: [0.5, 1.7], lift: -0.35, height: 2 }), rng, ['#ffffff', '#e6dce6', '#d8d0c4']));
  treasures(bag, () => {
    for (let i = 0; i < 12; i++) {
      const [x, z] = [rng.range(-100, 100), rng.range(-80, 24)];
      if (h(x, z) > level + 0.25 && h(x, z) < 1.4 && road(x, z).d > 11.5) return [x, z];
    }
    return null;
  }, Math.round(40 * density));

  // ── flags along the shore
  for (const p of ctx.place(16, 0.3, { gap: 9, zone: beach, height: 4 })) bag.flag(p.x, p.y - 0.2, p.z, 4.4, 2.1, rng.range(-0.4, 0.4));

  // ── on the water
  const sea = (deep: number, from = 0) => (x: number, z: number) => h(x, z) < level - deep && shore(x, z) < -from;
  const pairs: [string, string][] = [['#e8344e', '#fff3dc'], ['#1fa3b0', '#fff3dc'], ['#ffb52e', '#fff3dc']];
  for (const [c0, c1] of pairs) {
    const one = new Build();
    dinghy(one, bag, c0, c1);
    const at = ctx.place(3, 5, { zone: sea(2.6, 14), scale: [1, 1.5], solid: false, y: level });
    const g = quiet(one.many(at, rng));
    ctx.add(g);
    afloat(bag, g, at, 0.14);
  }
  const buoy = new Build();
  buoy.add(m.gloss, turned([[0, -0.9], [0.7, -0.7], [1.0, -0.1], [0.92, 0.35], [0.42, 1.5], [0.3, 1.62], [0, 1.65]], 18), (_x, y, _z, o) => void o.copy(dye(y > 0.42 && y < 0.95 ? '#fff6ea' : '#e23a2e')));
  buoy.add(m.gold, ring(0.2, 0.05, 12, 6), '#e8edf2', [0, 1.8, 0]);
  buoy.add(m.glow, ball(0.13, 8, 6), '#ffd76a', [0, 2.08, 0]);
  const marks = ctx.place(14, 1.6, { zone: sea(1.4, 8), scale: [0.8, 1.2], solid: false, y: level });
  const bg = quiet(buoy.many(marks, rng));
  ctx.add(bg);
  afloat(bag, bg, marks, 0);
  // around the island, outside the pier and between the islets
  waterski(ctx, bag, [[-10, -118], [80, -112], [126, -72], [124, -20], [120, 30], [114, 84], [72, 108], [26, 106], [-14, 74], [-64, 50], [-112, 20], [-126, -40], [-100, -96]]);

  // ── in the air and far away
  gulls(ctx, sun, Array.from({ length: 9 }, (_, i) => ({ x: rng.range(-80, 90), y: rng.range(13, 24), z: rng.range(-90, 60), r: rng.range(9, 24), speed: (i % 2 ? 1 : -1) * rng.range(5, 7.5) })));
  banner(ctx, bag, 8, 25, -12, 66, 1.7);
  for (const p of ctx.place(2, 1, { zone: beach, solid: false })) crab(ctx, [[p.x, p.z], [p.x + 3.4, p.z + 0.8], [p.x + 1.2, p.z - 1.6]], '#f0442c', 1.8);
  ship(ctx, bag, -120, -250, 0.5, 1.3);
  balloon(ctx, bag, 40, 44, -170, 1.3);
  balloon(ctx, bag, -130, 60, 90, 1.2);
  farIslands(bag, [[-300, -380, 90, 40], [170, -470, 120, 36], [420, -160, 90, 32], [330, 260, 80, 28], [-60, 460, 110, 36], [-430, 90, 90, 32]]);
}
