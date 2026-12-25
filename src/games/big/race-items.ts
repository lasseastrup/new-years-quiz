import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { Rng } from '../kit.ts';
import { sheet } from '../worlds/slik-stuff.ts';
import type { Item } from './race-rules.ts';
import { Toy, toyMaterial } from './race-toy.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What was in the boxes: seven things from a New Year's Eve, and the little
//  pictures of them on the screen – photographs of the very same models.
// ─────────────────────────────────────────────────────────────────────────────

const { lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;
const [S, K] = [Math.sin, Math.cos];
const brick = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);

/** Eyes that look at you: whoever hunts somebody needs a face. */
function eyes(t: Toy, z: number, y: number, gap: number, r: number, angry = true, up = 0): void {
  for (const s of [-1, 1]) {
    t.add('gloss', ball(r, 14, 10), '#fffdf6', [s * gap, y, z], [0, 0, 0], [0.92, 1.1, 0.55]);
    t.add('gloss', ball(r * 0.5, 10, 8), '#17121c', [s * gap * 0.82, y + up * r * 0.3, z + r * 0.42], [0, 0, 0], [0.9, 1.1, 0.5]);
    t.add('gloss', ball(r * 0.15, 6, 5), '#ffffff', [s * gap * 0.82 + r * 0.16, y + r * 0.3, z + r * 0.66]);
    if (angry) t.add('matte', brick(r * 1.5, r * 0.34, r * 0.34), '#4a2a14', [s * gap, y + r * 0.95, z + r * 0.32], [0, 0, s * 0.45]);
  }
}

/** The champagne cork that hunts. Flies towards +z. */
export function corkGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  const rng = new Rng(3);
  const body: [number, number][] = [[0, -0.62], [0.33, -0.62], [0.37, -0.5], [0.33, 0], [0.36, 0.12], [0.5, 0.26], [0.53, 0.46], [0.42, 0.66], [0.22, 0.76], [0, 0.78]];
  t.add('bread', turned(body, 26).rotateX(Math.PI / 2), (_x, _y, z, o) => void o.set('#dcae72').multiplyScalar(z < 0.08 ? 0.86 : 1.04));
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, TAU);
    const z = rng.range(-0.5, 0.05);
    t.add('matte', ball(0.035, 5, 4), '#9a6a38', [K(a) * 0.34, S(a) * 0.34, z], [0, 0, a], [0.4, 1, rng.range(0.8, 2.4)]);
  }
  // its wire
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * TAU + Math.PI / 4;
    t.add('gold', taper([[K(a) * 0.4, S(a) * 0.4, 0.7], [K(a) * 0.5, S(a) * 0.5, 0.58], [K(a) * 0.55, S(a) * 0.55, 0.36], [K(a) * 0.4, S(a) * 0.4, 0.14]], [0.025, 0.025], 5, 9), '#ffd978');
  }
  t.add('gold', ring(0.39, 0.03, 22, 5), '#ffd978', [0, 0, 0.13]);
  eyes(t, 0.7, 0.1, 0.17, 0.17, true, 0);
  t.add('matte', taper([[-0.12, -0.22, 0.74], [0, -0.16, 0.8], [0.12, -0.22, 0.74]], [0.025, 0.03, 0.025], 5, 8), '#4a2a14');
  // fins like a rocket's
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + Math.PI / 2;
    t.add('gloss', plate((q) => {
      q.moveTo(0, 0);
      q.lineTo(0.36, -0.3);
      q.lineTo(0.36, -0.52);
      q.lineTo(0, -0.42);
      q.closePath();
    }, 0.05, 0.015).rotateY(-Math.PI / 2).rotateX(Math.PI / 2), i ? '#ffffff' : '#e8283c', [K(a) * 0.3, S(a) * 0.3, -0.12], [0, 0, a]);
  }
  return t.done();
}

/** The cracker: a big paper sweet that goes off under whoever drives over it. Lies along x, on y = 0. */
export function crackerGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  const [pink, blue, gold] = [new THREE.Color('#f0368a'), new THREE.Color('#2546b8'), new THREE.Color('#ffd35c')];
  const r = (x: number) => {
    const a = Math.abs(x);
    return a < 0.56 ? 0.42 : a < 0.74 ? lerp(0.42, 0.13, smoothstep(a, 0.56, 0.74)) : lerp(0.13, 0.4, smoothstep(a, 0.74, 1.15));
  };
  t.add('paint', sheet(40, 44, (u, v, o) => {
    const x = lerp(-1.15, 1.15, v);
    const a = u * TAU;
    const fold = Math.abs(x) > 0.6 ? 1 + 0.16 * S(a * 10) * smoothstep(Math.abs(x), 0.6, 0.8) : 1;
    o.set(x, 0.42 + K(a) * r(x) * fold, S(a) * r(x) * fold);
  }, { wrap: true, flip: true }), (x, y, z, o) => {
    const a = Math.abs(x);
    const w = Math.atan2(z, y - 0.42) / TAU;
    if (a > 1.02) o.copy(gold);
    else if (a > 0.62) o.copy(blue);
    else o.copy((((x * 2.6 + w * 2) % 1) + 1) % 1 < 0.5 ? pink : new THREE.Color('#fff4e2'));
  });
  for (const s of [-1, 1]) t.add('gold', ring(0.17, 0.05, 18, 7), '#ffc53d', [s * 0.74, 0.42, 0], [0, Math.PI / 2, 0]);
  t.add('gloss', plate((q) => star(q, 0.3, 0.5), 0.05, 0.02), '#ffc53d', [0, 0.45, 0.42]);
  t.add('gloss', plate((q) => star(q, 0.3, 0.5), 0.05, 0.02), '#ffc53d', [0, 0.45, -0.42], [0, Math.PI, 0]);
  // the fuse
  t.add('matte', taper([[0.2, 0.82, 0], [0.26, 1.0, 0.05], [0.4, 1.06, 0], [0.5, 1.2, -0.04]], [0.03, 0.025], 5, 10), '#3a2c26');
  t.add('lamp', ball(0.09, 9, 7), '#ffb02e', [0.51, 1.23, -0.04]);
  return t.done();
}

/** A New Year's rocket. Points along +z. */
export function rocketGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  const [blue, white] = [new THREE.Color('#2757d6'), new THREE.Color('#fff6ea')];
  t.add('paint', cyl(0.27, 0.27, 1.05, 22).rotateX(Math.PI / 2), (x, y, z, o) => {
    const a = Math.atan2(y, x) / TAU;
    o.copy((((z * 1.5 + a * 2) % 1) + 1) % 1 < 0.5 ? blue : white);
  }, [0, 0, 0.1]);
  t.add('gloss', turned([[0.33, 0], [0.31, 0.08], [0.2, 0.36], [0.06, 0.62], [0, 0.66]], 22).rotateX(Math.PI / 2), '#e8283c', [0, 0, 0.6]);
  t.add('gold', ball(0.075, 10, 8), '#ffc53d', [0, 0, 1.28]);
  for (const z of [-0.4, 0.6]) t.add('gold', ring(0.285, 0.035, 22, 6), '#ffc53d', [0, 0, z]);
  t.rod('wood', 0.045, 0.04, '#e3bd85', [0, -0.31, 0.45], [0, -0.31, -1.35], 7);
  t.add('metal', cyl(0.16, 0.2, 0.16, 16).rotateX(Math.PI / 2), '#767c88', [0, 0, -0.5]);
  for (const s of [-1, 1]) {
    t.add('gloss', ball(0.105, 12, 9), '#fffdf6', [s * 0.13, 0.24, 0.3], [-0.9, 0, 0], [0.9, 1.1, 0.6]);
    t.add('gloss', ball(0.052, 8, 6), '#17121c', [s * 0.12, 0.29, 0.34], [-0.9, 0, 0], [1, 1.1, 0.6]);
  }
  return t.done();
}

/** The shooting star: fat, happy and bright. */
export function starGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  // a cushion with five corners
  const at = (u: number, v: number, o: THREE.Vector3) => {
    const a = u * TAU;
    const c = Math.pow(0.5 + 0.5 * K(a * 5), 0.85);
    const R = lerp(0.47, 1, c);
    const p = v * Math.PI;
    o.set(S(a) * S(p) * R, K(a) * S(p) * R, K(p) * 0.36 * (1 - 0.25 * c * S(p)));
  };
  t.add('gloss', sheet(80, 16, at, { wrap: true }), (x, y, _z, o) => void o.set('#ffb300').lerp(new THREE.Color('#ffe45c'), smoothstep(1 - Math.hypot(x, y), 0.1, 0.8)));
  for (const s of [-1, 1]) {
    t.add('gloss', ball(0.105, 12, 9), '#1c1420', [s * 0.18, 0.1, 0.31], [0, 0, 0], [0.85, 1.35, 0.4]);
    t.add('gloss', ball(0.035, 7, 5), '#ffffff', [s * 0.18 + 0.03, 0.17, 0.35]);
    t.add('gloss', ball(0.09, 10, 7), '#ff8a5c', [s * 0.33, -0.07, 0.27], [0, 0, 0], [1, 0.7, 0.3]);
  }
  t.add('gloss', taper([[-0.12, -0.08, 0.33], [0, -0.15, 0.345], [0.12, -0.08, 0.33]], [0.03, 0.035, 0.03], 6, 10), '#7a1f10');
  return t.done();
}

/** Whipped cream in a can. */
export function creamGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  const [pink, white] = [new THREE.Color('#ff5f97'), new THREE.Color('#fffaf2')];
  t.add('gloss', turned([[0, -0.95], [0.42, -0.95], [0.45, -0.9], [0.45, 0.32], [0.4, 0.44], [0.2, 0.52], [0, 0.52]], 28), (x, y, z, o) => {
    const a = Math.atan2(x, z);
    const w = -0.12 + 0.13 * S(a * 3) + 0.05 * S(a * 5 + 1);
    o.copy(y > w ? white : y > w - 0.07 ? new THREE.Color('#c9184f') : pink);
  });
  for (const y of [-0.92, 0.36]) t.add('metal', ring(0.44, 0.035, 26, 6), '#d8dde6', [0, y, 0], [Math.PI / 2, 0, 0]);
  t.add('gloss', turned([[0.12, 0], [0.12, 0.16], [0.09, 0.2], [0, 0.2]], 14), '#ff5f97', [0, 0.5, 0]);
  // a rosette on top, and a cherry
  t.add('foam', sheet(48, 26, (u, v, o) => {
    const a = u * TAU;
    const k = 1 - v;
    const r = (0.36 * Math.pow(k, 0.72) + 0.012) * (1 + 0.17 * K(a * 7 + v * 7));
    o.set(K(a) * r, 0.66 + v * 0.62, S(a) * r);
  }, { wrap: true, flip: true }), '#fffaf0');
  t.add('foam', ball(0.37, 18, 8), '#fffaf0', [0, 0.68, 0], [0, 0, 0], [1, 0.3, 1]);
  t.add('gloss', ball(0.13, 12, 9), '#d3123f', [0.06, 1.2, 0.05]);
  t.add('matte', taper([[0.06, 1.3, 0.05], [0.1, 1.45, 0.06], [0.2, 1.52, 0.04]], [0.018, 0.014], 5, 7), '#4a7a2a');
  // a strawberry on the label
  t.add('gloss', ball(0.15, 12, 9), '#e02040', [0, -0.45, 0.42], [0, 0, 0], [0.95, 1.15, 0.35]);
  t.add('matte', cone(0.12, 0.1, 6), '#3a9a4a', [0, -0.28, 0.45], [Math.PI, 0, 0], [1.1, 1, 0.5]);
  return t.done();
}

/** Tinsel, in a ring (lies in the x–y plane): what keeps everything away. `core` = how fat the string in the middle is, `wide` = each strand. */
export function tinselGeometry(r = 0.72, fat = 0.24, n = 420, top = true, core = fat * 0.32, wide = 0.034): THREE.BufferGeometry {
  const t = new Toy();
  const rng = new Rng(9);
  t.add('tinsel', ring(r, core, 40, 6), '#8a4fd0');
  const tones = ['#ffd35c', '#ffc02e', '#fff0b8', '#ff4fa3', '#5b7dff'];
  // one flat strand, thrown out in all directions
  const strand = new THREE.PlaneGeometry(wide, 1).translate(0, 0.5, 0);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    const b = rng.range(0, TAU);
    const len = fat * rng.range(0.7, 1.15);
    const dir = new THREE.Vector3(K(a) * K(b), S(a) * K(b), S(b));
    // (not quite straight out: it bristles)
    if (!top) dir.add(new THREE.Vector3(-S(a), K(a), 0).multiplyScalar(rng.range(-0.8, 0.8))).normalize();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir));
    const c = tones[Math.floor(a * 1.9) % 2 ? (i % 3) : i % 7 === 0 ? 3 : 4];
    for (const turn of [0, Math.PI]) t.add('tinsel', strand, c, [K(a) * r, S(a) * r, 0], [e.x, e.y, e.z], [turn ? -1 : 1, len, 1]);
  }
  // on the road it has stars in it
  if (!top)
    for (let i = 0; i < 12; i++) {
      const a = ((i + 0.5) / 12) * TAU;
      t.add('gloss', plate((q) => star(q, fat * 0.62, 0.5), fat * 0.16, 0.012), ['#ffc53d', '#fff6e2', '#ff5fb0'][i % 3], [K(a) * (r + fat * 0.42), S(a) * (r + fat * 0.42), fat * 0.42], [0, 0, a + i]);
    }
  // (a big gold star with two ribbons, so nobody takes it for something that hangs on a door in December)
  if (top) {
    t.add('gloss', plate((q) => star(q, 0.36, 0.48), 0.1, 0.03), '#ffc53d', [0, r * 1.02, fat * 0.8], [0, 0, 0.12]);
    for (const s of [-1, 1]) t.add('velvet', taper([[s * 0.06, 0, 0], [s * 0.24, -0.2, 0.05], [s * 0.1, -0.4, 0], [s * 0.3, -0.62, 0.04]], [0.05, 0.075, 0.07, 0.012], 6, 14), s > 0 ? '#ff3d8b' : '#35a7ff', [0, r * 0.98 - 0.12, fat * 0.72], [0, 0, 0], [1, 1, 0.4]);
  }
  return t.done();
}

/** The table bomb: a drum of paper with a fuse, and a party inside. */
export function drumGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  const tones = ['#7b2ff2', '#ff3d8b', '#ffc21a', '#19c2b0'].map((c) => new THREE.Color(c));
  t.add('paint', turned([[0, -0.7], [0.56, -0.7], [0.6, -0.64], [0.6, 0.5], [0.56, 0.56], [0, 0.6]], 32), '#4a1fb8');
  for (let j = 0; j < 4; j++)
    for (let i = 0; i < 9; i++) {
      const a = ((i + (j % 2) * 0.5) / 9) * TAU;
      t.add('paint', ball(0.115, 9, 6), tones[1 + ((i + j) % 3)], [K(a) * 0.6, -0.48 + j * 0.28, S(a) * 0.6], [0, -a, 0], [0.16, 1, 1]);
    }
  for (const y of [-0.66, 0.54]) t.add('gold', ring(0.6, 0.045, 32, 6), '#ffc53d', [0, y, 0], [Math.PI / 2, 0, 0]);
  // a frill round the lid, streamers, and a nose on a string
  t.add('matte', sheet(64, 2, (u, v, o) => {
    const a = u * TAU;
    const r = 0.44 + v * 0.3 + 0.03 * S(a * 18) * v;
    o.set(K(a) * r, 0.58 + v * 0.16 + 0.03 * K(a * 18) * v, S(a) * r);
  }, { wrap: true, flip: true }), '#ff3d8b');
  t.add('matte', sheet(64, 2, (u, v, o) => {
    const a = u * TAU;
    const r = 0.44 + v * 0.29 + 0.03 * S(a * 18) * v;
    o.set(K(a) * r, 0.565 + v * 0.16 + 0.03 * K(a * 18) * v, S(a) * r);
  }, { wrap: true }), '#d11f6a');
  for (const [i, c] of (['#ffc21a', '#19c2b0', '#fff6e6'] as const).entries()) {
    const line: V3[] = [];
    for (let k = 0; k <= 26; k++) {
      const a = k * 0.75 + i * 2;
      line.push([K(a) * 0.13 + K(i * 2.1) * (0.5 + k * 0.01), 0.62 - Math.max(0, k - 5) * 0.03 + (k < 5 ? k * 0.03 : 0.12), S(a) * 0.13 + S(i * 2.1) * (0.5 + k * 0.01)]);
    }
    t.add('matte', taper(line, [0.03, 0.03], 4, 60), c);
  }
  t.add('matte', taper([[0, 0.6, 0], [0.05, 0.85, 0.02], [0.18, 0.98, 0], [0.22, 1.16, -0.03]], [0.045, 0.035], 6, 12), '#3a2c26');
  t.add('lamp', ball(0.12, 10, 8), '#ffb02e', [0.23, 1.2, -0.03]);
  t.add('lamp', ball(0.06, 8, 6), '#fff2c0', [0.25, 1.28, 0.02]);
  return t.done();
}

/** The box that flies to the partner: it has grown wings. */
export function parcelGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  t.add('gloss', brick(0.8, 0.6, 0.8), '#3350e0', [0, -0.03, 0]);
  t.add('gloss', brick(0.88, 0.14, 0.88), '#3350e0', [0, 0.27, 0]);
  for (let i = 0; i < 4; i++) t.add('gloss', plate((q) => star(q, 0.23, 0.5), 0.03, 0.008), '#fff3da', [0.4 * S((i * TAU) / 4), -0.04, 0.4 * K((i * TAU) / 4)], [0, (i * TAU) / 4, 0]);
  for (const [x, z, paper] of [[-0.18, 0.12, '#f6f1ff'], [0.19, 0.12, '#ffd23f'], [0, -0.2, '#f6f1ff']] as const) {
    t.add('gloss', cyl(0.1, 0.1, 0.34, 12), paper, [x, 0.48, z]);
    t.add('gloss', cone(0.155, 0.25, 12), '#ff3355', [x, 0.77, z]);
  }
  for (const s of [-1, 1]) {
    for (let i = 0; i < 3; i++) t.add('matte', ball(0.3, 10, 7), '#ffffff', [s * (0.62 + i * 0.12), 0.2 - i * 0.12, -0.05], [0, 0, s * (0.55 + i * 0.35)], [1.25 - i * 0.2, 0.34, 0.2]);
  }
  return t.done();
}

/** The giant snowball, with everything it has picked up on its way. Radius 1. */
export function snowballGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  const rng = new Rng(17);
  const g = new THREE.IcosahedronGeometry(1, 14);
  const p = g.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const k = 1 + 0.035 * S(v.x * 5 + 1) * S(v.y * 4.3) * S(v.z * 4.7 + 2) + 0.025 * S(v.x * 11) * S(v.y * 12 + 2) * S(v.z * 10);
    p.setXYZ(i, v.x * k, v.y * k, v.z * k);
  }
  g.computeVertexNormals();
  // (an icosahedron's faces don't share points: smooth normals come from the direction itself)
  const n = g.attributes.normal;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  t.add('matte', g, (x, y, z, o) => void o.set('#eaf2ff').multiplyScalar(0.93 + 0.07 * S(x * 7) * S(y * 6 + 1) * S(z * 8)));
  const put = (fn: (q: Toy) => void, scale = 1) => {
    v.set(rng.range(-1, 1), rng.range(-1, 1), rng.range(-1, 1)).normalize();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), v));
    t.at([v.x * 0.97, v.y * 0.97, v.z * 0.97], [e.x, e.y, e.z], scale);
    fn(t);
    t.at();
  };
  for (let i = 0; i < 9; i++) put((q) => q.add('matte', ball(0.2, 8, 6), '#f6faff', [0, 0, 0], [0, 0, 0], [1.2, 0.5, 1]));
  for (let i = 0; i < 5; i++)
    put((q) => {
      q.rod('wood', 0.03, 0.02, '#5a3a22', [0, 0, 0], [0.08, 0.36, 0], 6);
      q.rod('wood', 0.02, 0.012, '#5a3a22', [0.04, 0.2, 0], [0.2, 0.34, 0.05], 5);
    });
  for (let i = 0; i < 4; i++) put((q) => q.add('matte', cone(0.12, 0.24, 7), '#1f6b3c', [0, 0.06, 0]));
  // a carrot, a mitten, a ski, a hat that belonged to somebody
  put((q) => q.add('paint', cone(0.09, 0.42, 10), '#ff7a1a', [0, 0.16, 0]), 1.2);
  put((q) => {
    q.add('knit', ball(0.12, 10, 8), '#d7263d', [0, 0.12, 0], [0, 0, 0], [0.9, 1.3, 0.5]);
    q.add('knit', ball(0.05, 8, 6), '#d7263d', [0.12, 0.08, 0], [0, 0, -0.6], [0.8, 1.6, 0.8]);
    q.add('knit', ring(0.09, 0.035, 12, 6), '#ffffff', [0, 0, 0], [Math.PI / 2, 0, 0]);
  }, 1.4);
  put((q) => q.add('gloss', brick(0.09, 0.8, 0.03), '#2f7fe0', [0, 0.22, 0], [0, 0, 0.3]), 1.1);
  put((q) => {
    q.add('velvet', turned([[0.26, 0], [0.24, 0.02], [0.14, 0.02], [0.14, 0.26], [0, 0.27]], 16), '#1c1a24');
    q.add('velvet', ring(0.145, 0.025, 16, 5), '#e0203c', [0, 0.06, 0], [Math.PI / 2, 0, 0]);
  }, 1.1);
  const done = t.done();
  // (it can fade by itself, see race-toy.ts)
  done.setAttribute('whose', new THREE.BufferAttribute(new Float32Array(done.attributes.position.count).fill(14), 1));
  return done;
}

/** A small snowball or cork that is shot from the air: team-neutral, with streamers behind it. */
export function pelletGeometry(snow: boolean): THREE.BufferGeometry {
  const t = new Toy();
  if (snow) t.add('matte', ball(0.42, 14, 10), '#f2f7ff');
  else t.add('bread', turned([[0, -0.36], [0.24, -0.36], [0.26, 0.02], [0.38, 0.12], [0.38, 0.34], [0, 0.42]], 16).rotateX(Math.PI / 2), '#dcae72');
  for (const [i, c] of (['#ff4fc3', '#ffc21a', '#2f9bff'] as const).entries()) {
    const line: V3[] = [];
    for (let k = 0; k <= 12; k++) line.push([S(k * 1.1 + i * 2) * 0.1 + K(i * 2.1) * 0.12, K(k * 1.1 + i) * 0.1 + S(i * 2.1) * 0.12, -0.3 - k * 0.12]);
    t.add('matte', taper(line, [0.04, 0.03], 4, 24), c);
  }
  return t.done();
}

/** Two party balloons, tied to whoever is in goal: they carry the vehicle. */
export function balloonsGeometry(color: string): THREE.BufferGeometry {
  const t = new Toy();
  const list: [V3, number, string][] = [
    [[0, 5.6, 0], 1.05, color], [[-1.3, 5.0, 0.3], 0.86, '#ffffff'], [[1.25, 5.1, -0.2], 0.9, '#ffd23e'], [[0.35, 4.9, 1.1], 0.8, '#ff4fa3'], [[-0.45, 4.9, -1.1], 0.84, '#35d0ba'], [[0.9, 6.5, 0.6], 0.7, '#ffffff'], [[-0.9, 6.4, -0.4], 0.74, color],
  ];
  for (const [p, r, c] of list) {
    t.add('gloss', turned([[0, -1.18], [0.09, -1.15], [0.05, -1.07], [0.34, -0.86], [0.75, -0.4], [0.94, 0.12], [0.88, 0.52], [0.55, 0.86], [0, 1]], 20), c, p, [0, 0, 0], r);
    t.rod('matte', 0.014, 0.014, '#f4efe6', [p[0], p[1] - r * 1.15, p[2]], [Math.sign(p[0] || 0.4) * 0.5, 1.6, p[2] > 0 ? 0.6 : -0.6], 4);
  }
  return t.done();
}

const MODELS: Record<Item, () => THREE.BufferGeometry> = {
  prop: corkGeometry,
  bonbon: crackerGeometry,
  raket: rocketGeometry,
  stjerne: starGeometry,
  floede: creamGeometry,
  skjold: tinselGeometry,
  bombe: drumGeometry,
};
/** How each of them is held up to the camera: turn (x, y, z), size, and how far up. */
const POSES: Record<Item, [V3, number, number]> = {
  prop: [[0.05, -0.5, 0.2], 1.4, 0],
  bonbon: [[0.42, 0.42, 0.42], 1.0, -0.42],
  raket: [[-0.72, 0.95, 0], 1.06, -0.02],
  stjerne: [[0.05, -0.25, 0.12], 1.05, 0],
  floede: [[0.12, 0.3, -0.24], 0.88, -0.12],
  skjold: [[0.1, -0.35, 0], 1.08, 0],
  bombe: [[0.36, 0.5, -0.12], 0.98, -0.2],
};

/** Photographs of all the things, for the screen. `env` = what the metal mirrors. */
export function photograph(renderer: THREE.WebGLRenderer, env: THREE.Texture | null, size = 224): Record<Item, HTMLCanvasElement> {
  const scene = new THREE.Scene();
  scene.environment = env;
  scene.environmentIntensity = 0.55;
  const key = new THREE.DirectionalLight('#fff2dc', 2.9);
  key.position.set(-2, 3.4, 4);
  const back = new THREE.DirectionalLight('#9cc8ff', 1.6);
  back.position.set(3, 1.5, -3);
  scene.add(key, back, new THREE.HemisphereLight('#ffffff', '#c98f6a', 1.1));
  const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 40);
  cam.position.set(0, 0, 7.6);
  const rt = new THREE.WebGLRenderTarget(size, size, { type: THREE.HalfFloatType, samples: 4 });
  const px = new Uint16Array(size * size * 4);
  const out = {} as Record<Item, HTMLCanvasElement>;
  const was = { rt: renderer.getRenderTarget(), color: renderer.getClearColor(new THREE.Color()), alpha: renderer.getClearAlpha(), shadow: renderer.shadowMap.enabled };
  const mesh = new THREE.Mesh(new THREE.BufferGeometry(), toyMaterial());
  scene.add(mesh);
  // light → what a screen shows: a soft shoulder, so nothing burns out
  const curve = (v: number) => {
    const x = Math.max(0, v) * 0.92;
    const y = (x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14);
    return Math.round(255 * Math.min(1, Math.pow(Math.min(1, y), 1 / 2.2)));
  };
  renderer.setClearColor(0, 0);
  renderer.shadowMap.enabled = false;
  for (const item of Object.keys(MODELS) as Item[]) {
    const [r, k, up] = POSES[item];
    mesh.geometry = MODELS[item]();
    mesh.geometry.computeBoundingSphere();
    mesh.rotation.set(...r);
    mesh.scale.setScalar(k);
    mesh.position.set(0, up, 0);
    renderer.setRenderTarget(rt);
    renderer.clear();
    renderer.render(scene, cam);
    renderer.readRenderTargetPixels(rt, 0, 0, size, size, px);
    mesh.geometry.dispose();
    const c = document.createElement('canvas');
    c.width = c.height = size;
    const x = c.getContext('2d')!;
    const img = x.createImageData(size, size);
    for (let j = 0; j < size; j++)
      for (let i = 0; i < size; i++) {
        const [a, b] = [((size - 1 - j) * size + i) * 4, (j * size + i) * 4];
        const al = THREE.DataUtils.fromHalfFloat(px[a + 3]);
        for (let q = 0; q < 3; q++) img.data[b + q] = curve(THREE.DataUtils.fromHalfFloat(px[a + q]) / Math.max(al, 1e-3));
        img.data[b + 3] = Math.round(255 * Math.min(1, al));
      }
    x.putImageData(img, 0, 0);
    out[item] = c;
  }
  renderer.setRenderTarget(was.rt);
  renderer.setClearColor(was.color, was.alpha);
  renderer.shadowMap.enabled = was.shadow;
  rt.dispose();
  return out;
}
