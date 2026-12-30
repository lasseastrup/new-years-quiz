import * as THREE from 'three';
import { camp } from './camp.ts';
import { CREAM, PARTY, PINK, blob, faceBoard, lookAt, pop, smooth, stage } from './common.ts';
import type { Effect } from './types.ts';
import { ball, cone, cyl, plate, ring, star, turned, type V3 } from '../figures/shapes.ts';
import { Toy } from '../games/big/race-toy.ts';
import { FairPaint } from '../scenes/tivoli/stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE BIG WHEEL in the square to the right: sixteen gondolas with somebody in
//  every one of them, and lamps that go off like a rocket from the hub and out.
// ─────────────────────────────────────────────────────────────────────────────

export const WHEEL_AT = new THREE.Vector3(74, 0, -112);

const TAU = Math.PI * 2;
const [S, C] = [Math.sin, Math.cos];
const R = 16;
const HUB = 19;
const N = 16;
/** Half the distance between its two sides. */
const HALF = 1.25;
const GILT = '#ffcf5a';

/** What turns: two rims, spokes, the lattice between them, and a star on the hub. */
function wheelFrame(): THREE.BufferGeometry {
  const t = new Toy();
  const on = (a: number, r: number, z: number): V3 => [C(a) * r, S(a) * r, z];
  for (const z of [-HALF, HALF]) {
    t.add('gold', ring(R, 0.2, 128, 8), GILT, [0, 0, z]);
    t.add('paint', ring(R - 1.15, 0.14, 112, 7), '#ff9f43', [0, 0, z]);
    t.add('paint', ring(R * 0.55, 0.13, 72, 7), PINK, [0, 0, z]);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * TAU;
      // (dark, or one couldn't see the lamps on them)
      t.rod('paint', 0.16, 0.1, '#4538b0', on(a, 1.2, z), on(a, R, z), 7);
      // zigzag along the rim
      for (let k = 0; k < 4; k++) {
        const [b, d] = [a + (k / 4 / N) * TAU, a + ((k + 1) / 4 / N) * TAU];
        t.rod('paint', 0.055, 0.055, '#e8a34c', on(b, k % 2 ? R : R - 1.15, z), on(d, k % 2 ? R - 1.15 : R, z), 5);
      }
      // two thin wires that hold every spoke
      for (const s of [-1, 1]) t.rod('metal', 0.025, 0.025, '#8f9ac8', on(a + (s * TAU) / N / 2, R * 0.55, z), on(a, R - 1.15, z), 4);
    }
  }
  for (let i = 0; i < N; i++) {
    const a = (i / N) * TAU;
    t.rod('gold', 0.13, 0.13, GILT, on(a, R, -HALF - 0.2), on(a, R, HALF + 0.2), 8);
    for (const s of [-1, 1]) t.rod('paint', 0.05, 0.05, '#e8a34c', on(a, R - 1.15, s * HALF), on(a + TAU / N / 2, R - 1.15, -s * HALF), 5);
  }
  // the hub
  t.add('paint', cyl(1.5, 1.5, 3.3, 40), '#3a55dd', [0, 0, 0], [Math.PI / 2, 0, 0]);
  t.add('gold', cyl(0.5, 0.5, 7.2, 24), GILT, [0, 0, 0], [Math.PI / 2, 0, 0]);
  for (const z of [-1, 1]) {
    // (outside the legs that carry it)
    t.add('paint', cyl(2.5, 2.5, 0.24, 48), '#d92f74', [0, 0, z * 3.62], [Math.PI / 2, 0, 0]);
    t.add('gold', ring(2.5, 0.14, 56, 8), GILT, [0, 0, z * 3.7]);
    t.add('gold', plate((s) => star(s, 2.1, 0.46), 0.3, 0.1), GILT, [0, 0, z * 3.88]);
    for (let i = 0; i < 20; i++) t.add('lamp', ball(0.13, 8, 6), '#fff0c0', on((i / 20) * TAU, 2.24, z * 3.82));
  }
  return t.done();
}

/** What stands still: the legs, and the platform one gets on from. */
function wheelStand(): THREE.BufferGeometry {
  const t = new Toy();
  const BLUE = '#3f5cf0';
  for (const z of [-2.9, 2.9]) for (const s of [-1, 1]) {
    const foot: V3 = [s * 9, 0.4, z * 1.35];
    const top: V3 = [s * 0.4, HUB, z];
    const at = (k: number, off: number): V3 => [foot[0] + (top[0] - foot[0]) * k + off * (1 - k * 0.55), foot[1] + (top[1] - foot[1]) * k, foot[2] + (top[2] - foot[2]) * k];
    // two beams with a lattice between them, and lamps up along the outside
    for (const o of [-0.75, 0.75]) t.rod('paint', 0.25, 0.2, BLUE, at(0, o), at(1, o), 8);
    for (let i = 0; i < 11; i++) t.rod('paint', 0.09, 0.09, '#7f95ff', at(i / 11, i % 2 ? 0.75 : -0.75), at((i + 1) / 11, i % 2 ? -0.75 : 0.75), 5);
    for (let i = 1; i < 22; i++) {
      const p = at(i / 22, s * 0.98);
      t.add('lamp', ball(0.15, 8, 6), '#ffdf9c', [p[0], p[1], p[2] + Math.sign(z) * 0.2]);
    }
    t.add('matte', new THREE.BoxGeometry(2.6, 0.9, 2.2), '#a2a8bf', [foot[0], 0.35, foot[2]]);
  }
  for (const z of [-3.05, 3.05]) t.add('gold', cyl(0.95, 0.95, 0.5, 28), GILT, [0, HUB, z], [Math.PI / 2, 0, 0]);
  // the platform: a skirt in stripes, planks, a rail with lamps, and steps
  const [w, d, h] = [6.4, 4.2, 1.35];
  for (let i = 0; i < 16; i++) for (const s of [-1, 1]) t.add('paint', new THREE.BoxGeometry((w * 2) / 16, h, 0.12), i % 2 ? CREAM : PINK, [-w + ((i + 0.5) * w * 2) / 16, h / 2, s * d]);
  for (let i = 0; i < 10; i++) for (const s of [-1, 1]) t.add('paint', new THREE.BoxGeometry(0.12, h, (d * 2) / 10), i % 2 ? CREAM : PINK, [s * w, h / 2, -d + ((i + 0.5) * d * 2) / 10]);
  for (let i = 0; i < 14; i++) t.add('wood', new THREE.BoxGeometry(w * 2 + 0.3, 0.16, (d * 2) / 14 - 0.05), '#c48a52', [0, h + 0.06, -d + ((i + 0.5) * d * 2) / 14]);
  for (const s of [-1, 1]) for (let i = 0; i <= 12; i++) {
    const x = -w + (i * w * 2) / 12;
    if (s > 0 && Math.abs(x) < 1.4) continue;
    t.rod('gold', 0.06, 0.06, GILT, [x, h, s * d], [x, h + 1.1, s * d], 6);
    if (i % 2 === 0) t.add('lamp', ball(0.17, 9, 7), PARTY[(i / 2) % PARTY.length], [x, h + 1.28, s * d]);
  }
  for (const [x0, x1, z] of [[-w, -1.5, d], [1.5, w, d], [-w, w, -d]]) t.rod('gold', 0.08, 0.08, GILT, [x0, h + 1.1, z], [x1, h + 1.1, z], 6);
  for (let i = 0; i < 4; i++) t.add('wood', new THREE.BoxGeometry(2.8, (h * (4 - i)) / 4.4, 0.5), '#b57a45', [0, (h * (4 - i)) / 8.8, d + 0.3 + i * 0.5]);
  // the one with the tickets sits in a little house of their own
  t.at([9.4, 0, 6.6], [0, -0.35, 0]);
  t.add('paint', new THREE.BoxGeometry(2.6, 1.3, 2.2), '#ff5f7f', [0, 0.65, 0]);
  for (const x of [-1.15, 1.15]) for (const z of [-0.95, 0.95]) t.add('paint', new THREE.BoxGeometry(0.2, 1.5, 0.2), CREAM, [x, 2.0, z]);
  t.add('lamp', new THREE.BoxGeometry(2.0, 1.2, 0.05), (_x, y, _z, c) => void c.set('#ffc66e').multiplyScalar(0.35 + 0.15 * (y - 1.4)), [0, 1.95, -0.8]);
  t.add('gloss', ball(0.42, 18, 14), '#1e2238', [0, 1.75, 0.1]);
  for (const x of [-1, 1]) t.add('matte', ball(0.2, 12, 9), '#f6f2ea', [x * 0.13, 1.74, 0.36], [0, 0, 0], [1, 1.25, 0.7]).add('gloss', ball(0.055, 8, 6), '#120f1c', [x * 0.13, 1.84, 0.5]);
  t.add('gloss', cone(0.1, 0.24, 12), '#ffa42e', [0, 1.7, 0.6], [Math.PI / 2, 0, 0]);
  t.add('paint', cone(0.24, 0.5, 16), '#3ddcff', [0, 2.35, 0.1]);
  for (let i = 0; i < 8; i++) t.add('paint', new THREE.CylinderGeometry(0.06, 2.35, 1.1, 1, 1, false, (i / 8) * TAU, TAU / 8), i % 2 ? CREAM : '#ff5f7f', [0, 3.25, 0]);
  t.add('gold', ball(0.22, 12, 9), GILT, [0, 3.95, 0]);
  return t.done();
}

/** One gondola, hanging from (0,0,0), with two passengers. */
function gondola(tone: string, who: number): THREE.BufferGeometry {
  const t = new Toy();
  const SEGMENTS = 12;
  // the tub, in panels
  for (let i = 0; i < SEGMENTS; i++) {
    const [from, wide] = [(i / SEGMENTS) * TAU, TAU / SEGMENTS];
    const side = new THREE.LatheGeometry([[0.05, -3.25], [0.7, -3.2], [1.12, -2.95], [1.3, -2.55], [1.32, -2.1]].map(([x, y]) => new THREE.Vector2(x, y)), 3, from, wide);
    t.add('gloss', side, i % 2 ? tone : CREAM);
    // … and the roof of cloth, with a scalloped edge
    t.add('paint', new THREE.CylinderGeometry(0.04, 1.62, 0.75, 3, 1, true, from, wide), i % 2 ? CREAM : tone, [0, -0.55, 0]);
    t.add('paint', new THREE.CylinderGeometry(1.62, 1.62, 0.22, 3, 1, true, from, wide), i % 2 ? CREAM : tone, [0, -1.03, 0]);
    t.add('paint', ball(0.2, 8, 6), i % 2 ? CREAM : tone, [S(from + wide / 2) * 1.58, -1.14, C(from + wide / 2) * 1.58], [0, from + wide / 2, 0], [1.7, 0.9, 0.35]);
  }
  t.add('velvet', turned([[1.26, -2.15], [1.2, -2.5], [0.9, -2.75], [0.01, -2.75]].reverse() as [number, number][], 24), '#7d2338');
  t.add('gold', ring(1.32, 0.075, 40, 7), GILT, [0, -2.1, 0], [Math.PI / 2, 0, 0]);
  t.add('gold', ring(1.12, 0.05, 36, 6), GILT, [0, -2.95, 0], [Math.PI / 2, 0, 0]);
  t.add('gold', ball(0.16, 10, 8), GILT, [0, -3.32, 0]);
  for (let i = 0; i < 4; i++) {
    const a = ((i + 0.5) / 4) * TAU;
    t.rod('gold', 0.05, 0.05, GILT, [S(a) * 1.28, -2.1, C(a) * 1.28], [S(a) * 1.35, -0.92, C(a) * 1.35], 6);
  }
  t.rod('metal', 0.09, 0.09, '#e6ebf8', [0, -0.2, 0], [0, 0, 0], 8);
  t.add('gold', ring(0.2, 0.07, 18, 6), GILT);
  t.add('lamp', ball(0.2, 10, 8), '#ffe2a8', [0, -1.05, 0]);
  // who's in it: two of a snowman, a penguin, a mouse and a hare
  [-1, 1].forEach((s, k) => {
    const x = s * 0.52;
    const kind = (who + k * 3 + 1) % 4;
    const [fur, face] = [['#f4f8ff', '#ff8a2e'], ['#1e2238', '#ffa42e'], ['#c9b8cf', '#ff6fa6'], ['#e2c39a', '#ff8fae']][kind];
    t.add(kind ? 'velvet' : 'matte', ball(0.36, 16, 12), fur, [x, -2.38, 0.1], [0, 0, 0], [1, 1.1, 0.95]);
    t.add(kind ? 'velvet' : 'matte', ball(0.31, 18, 13), fur, [x, -1.84, 0.16]);
    if (kind === 1) t.add('matte', ball(0.22, 12, 9), '#f6f2ea', [x, -1.86, 0.29], [0, 0, 0], [1.1, 1.05, 0.8]);
    t.add('gloss', cone(0.07, kind ? 0.12 : 0.3, 9), face, [x, -1.87, 0.52], [Math.PI / 2, 0, 0]);
    for (const e of [-1, 1]) {
      t.add('gloss', ball(0.045, 8, 6), '#140f1c', [x + e * 0.11, -1.76, 0.44]);
      if (kind === 2) t.add('velvet', cyl(0.17, 0.17, 0.06, 16), fur, [x + e * 0.25, -1.58, 0.14], [Math.PI / 2, 0, 0]);
      if (kind === 3) t.add('velvet', ball(0.1, 10, 8), fur, [x + e * 0.12, -1.42, 0.1], [0, 0, -e * 0.2], [0.8, 2.6, 0.6]);
      // arms up!
      if (e === s) t.rod(kind ? 'velvet' : 'wood', 0.08, 0.06, kind ? fur : '#6a4630', [x + e * 0.28, -2.2, 0.15], [x + e * 0.72, -1.6, 0.3], 7);
    }
    if (kind < 2) t.add('paint', cone(0.19, 0.4, 14), PARTY[(who + k * 2) % PARTY.length], [x, -1.4, 0.14], [0.1, 0, -s * 0.18]);
    t.add('knit', ring(0.27, 0.085, 18, 7), PARTY[(who + k + 3) % PARTY.length], [x, -2.08, 0.13], [Math.PI / 2 - 0.15, 0, 0]);
  });
  return t.done();
}

export function ferrisWheel(): Effect {
  const g = new THREE.Group();
  g.position.copy(WHEEL_AT);
  faceBoard(g, WHEEL_AT);
  const frame = new THREE.Group();
  const wheel = new THREE.Group();
  wheel.position.y = HUB;
  const cabins: THREE.Mesh[] = [];
  const paint = new FairPaint();
  let bulbs: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  /** Lamps on every spoke, from the hub outwards, and round the edge. */
  const PER = 7;
  const EDGE = 48;
  const lamps: { r: number; spoke: number }[] = [];
  for (let i = 0; i < N; i++) for (let k = 0; k < PER; k++) lamps.push({ r: (k + 1.6) / (PER + 1.2), spoke: i });
  for (let i = 0; i < EDGE; i++) lamps.push({ r: 1, spoke: (i / EDGE) * N });
  const NB = lamps.length;
  const col = new THREE.Color();
  const warm = new THREE.Color(1.25, 1.0, 0.65);
  const palette = PARTY.map((p) => new THREE.Color(p).multiplyScalar(2.2));
  /** Seconds between two bursts of light. */
  const EVERY = 4.6;
  let spin = 0;
  let tents: THREE.Group | null = null;
  return {
    id: 'wheel',
    far: true,
    look: lookAt(new THREE.Vector3(WHEEL_AT.x - 4, HUB, WHEEL_AT.z), [WHEEL_AT.x - 27, 17, WHEEL_AT.z + 44]),
    build(c) {
      paint.on.value = 1;
      const lamp = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), g.rotation.y).add(WHEEL_AT);
      paint.spot(0, lamp(-13, 3, 12), '#ffd3a0', 8).spot(1, lamp(12, 3, 11), '#ffb98a', 7).spot(2, lamp(-16, 24, 15), '#e6ecff', 14).spot(3, lamp(15, 30, 15), '#ffe8c4', 14);
      wheel.add(new THREE.Mesh(wheelFrame(), paint.mat));
      bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.3, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), NB);
      const m4 = new THREE.Matrix4();
      lamps.forEach((l, i) => {
        const an = (l.spoke / N) * TAU;
        bulbs!.setMatrixAt(i, m4.makeTranslation(C(an) * R * l.r, S(an) * R * l.r, HALF + 0.3));
        bulbs!.setColorAt(i, col.setRGB(0, 0, 0));
      });
      wheel.add(bulbs);
      frame.add(new THREE.Mesh(wheelStand(), paint.mat), wheel);
      // the gondolas hang from the wheel and stay upright
      const kinds = PARTY.map((p, i) => gondola(p, i));
      for (let i = 0; i < N; i++) {
        const cab = new THREE.Mesh(kinds[i % kinds.length], paint.mat);
        cabins.push(cab);
        frame.add(cab);
      }
      tents = camp(c.env(), 10, 13, 25, 3, 0.25);
      g.add(frame, tents, blob(12, 0.45));
      return g;
    },
    update(dt, a, c) {
      const e = pop(stage(a, 0, 0.7));
      frame.scale.setScalar(Math.max(0.001, e));
      tents?.scale.set(1, Math.max(0.001, pop(stage(a, 0.35, 0.4))), 1);
      spin += dt * 0.07 * smooth(stage(a, 0.4, 0.6));
      wheel.rotation.z = spin;
      cabins.forEach((cab, i) => {
        const an = spin + (i / N) * TAU;
        cab.position.set(C(an) * R, HUB + S(an) * R, 0);
        cab.rotation.z = S(c.time * 1.1 + i) * 0.06;
      });
      if (bulbs) {
        const on = stage(a, 0.4, 0.3);
        // like a rocket: it starts in the middle, opens up slowly in one colour, and goes out softly from the inside
        const u = c.time / EVERY;
        const shot = Math.floor(u);
        const front = (u - shot) * 2.1;
        const [one, two] = [palette[shot % palette.length], palette[(shot + 2) % palette.length]];
        lamps.forEach((l, i) => {
          const d = front - l.r;
          const k = d < 0 ? 0 : THREE.MathUtils.smoothstep(d, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(d, 0.3, 0.95));
          col.copy(warm).multiplyScalar(l.r === 1 ? 0.65 : 0.3).lerp(Math.floor(l.spoke) % 2 ? one : two, k);
          bulbs!.setColorAt(i, col.multiplyScalar(0.16 + 0.84 * on));
        });
        bulbs.instanceColor!.needsUpdate = true;
      }
    },
  };
}
