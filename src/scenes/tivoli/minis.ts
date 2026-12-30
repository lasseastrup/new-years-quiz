import * as THREE from 'three';
import type { BigKind, WorldId } from '../../content/boards.ts';
import { lettering } from '../../engine/gfx/letters.ts';
import { ball, cone, cyl, pill, plate, ring, star, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import { Toy } from '../../games/big/race-toy.ts';
import { Rng } from '../../games/kit.ts';
import { box, pillow } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE TINY WORLDS in the glass boxes of round 2's board: the living room, the
//  forest, the moon, the land of sweets and the beach, each about three units
//  wide. In front stand the points, as big solid figures, and on top of them the
//  thing the game is about gets up to something.
//
//  A whole world is one thing to draw. It has its own lamp up in the front, in
//  the shader, so it can be put out and turned up without a real light.
//
//  Its own space: the middle of the box is 0, the glass is at z = +1.
// ─────────────────────────────────────────────────────────────────────────────

/** The room inside: half the width, half the height, and where the back wall is. */
export const ROOM = { x: 1.62, y: 1.06, back: -0.98, front: 0.98 } as const;
const FLOOR = -ROOM.y;
/** Where the figures stand, and how high they are: the game's thing stands on top. */
const DIGITS = { y: FLOOR + 0.09, z: 0.6, h: 1.0, depth: 0.34 } as const;
export const TOP = DIGITS.y + DIGITS.h;

const TAU = Math.PI * 2;
const [S, C] = [Math.sin, Math.cos];
const mix = THREE.MathUtils.lerp;
const c0 = new THREE.Color();
const c1 = new THREE.Color();

export interface Lit {
  mat: THREE.MeshStandardMaterial;
  /** 0 = the lamp is out, 1 = on. */
  lit: { value: number };
  /** 1 = all the colour has been drunk out of it. */
  grey: { value: number };
}

/** What a tiny world is made of: every point knows for itself how rough, how metallic and how bright it is (see race-toy.ts). */
export function litMaterial(): Lit {
  const lit = { value: 1 };
  const grey = { value: 0 };
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6 });
  mat.name = 'mini';
  mat.onBeforeCompile = (s) => {
    s.uniforms.uLit = lit;
    s.uniforms.uGrey = grey;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 toy; varying vec4 vToy; varying vec3 vObj; varying vec3 vObjN;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvToy = toy; vObj = position; vObjN = normal;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec4 vToy; varying vec3 vObj; varying vec3 vObjN; uniform float uLit; uniform float uGrey;')
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vToy.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vToy.y;')
      .replace(
        '#include <opaque_fragment>',
        `{
          // the lamp hangs in front at the top: what faces it is bright, and it's darker towards the back
          vec3 l = vec3(0.35, 1.5, 2.3) - vObj; float d = length(l);
          float lam = clamp(dot(normalize(vObjN), l / d) * 0.8 + 0.2, 0.0, 1.0);
          float f = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0);
          vec3 own = diffuseColor.rgb * (0.16 + 1.0 * lam * mix(1.0, 3.4 / (d * d * 0.55 + 1.2), 0.75));
          own += vec3(1.0, 0.94, 0.85) * f * 0.22 * (0.3 + 0.7 * diffuseColor.rgb);
          outgoingLight = outgoingLight * 0.55 + own * uLit * (1.0 - min(1.0, vToy.w)) + diffuseColor.rgb * vToy.w * uLit;
          outgoingLight = mix(outgoingLight, vec3(dot(outgoingLight, vec3(0.3, 0.59, 0.11))) * 0.8, uGrey);
        }
        #include <opaque_fragment>`,
      );
  };
  mat.customProgramCacheKey = () => 'mini';
  return { mat, lit, grey };
}

// ───────────────────────────── painting ─────────────────────────────

const flat = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  g.computeVertexNormals();
  return g;
};
/** The wall behind everything. It goes round the corners and forward along the sides, and there's a ceiling: `paint` sees x, y, z. */
function backdrop(t: Toy, paint: Paint, glows = true): void {
  const kind = glows ? 'glow' : 'matte';
  const g = new THREE.PlaneGeometry(1, ROOM.y * 2, 64, 28);
  const p = g.attributes.position;
  const [r, deep] = [0.5, 1.15];
  const [side, bend, back] = [deep, (r * Math.PI) / 2, (ROOM.x - r) * 2];
  const long = 2 * side + 2 * bend + back;
  for (let i = 0; i < p.count; i++) {
    // so far along it, from the front at the left to the front at the right
    let u = (p.getX(i) + 0.5) * long;
    const right = u > long / 2;
    if (right) u = long - u;
    let [x, z] = [-ROOM.x, ROOM.back + r + deep - u];
    if (u > side + bend) [x, z] = [-ROOM.x + r + (u - side - bend), ROOM.back];
    else if (u > side) {
      const a = (u - side) / r;
      [x, z] = [-ROOM.x + r - C(a) * r, ROOM.back + r - S(a) * r];
    }
    p.setXYZ(i, right ? -x : x, p.getY(i), z);
  }
  t.add(kind, flat(g), paint);
  t.add(kind, new THREE.PlaneGeometry(ROOM.x * 2, 1.7, 12, 1).rotateX(Math.PI / 2), paint, [0, ROOM.y - 0.005, ROOM.back + 0.85]);
}
/** From one colour at the bottom to another at the top, by way of a third. */
const sky = (lo: string, mid: string, hi: string, at = 0.1, k = 1): Paint => {
  const [a, b, d] = [lo, mid, hi].map((c) => new THREE.Color(c));
  return (_x, y, _z, out) => {
    if (y < at) out.copy(a).lerp(b, THREE.MathUtils.smoothstep(y, -0.5, at));
    else out.copy(b).lerp(d, THREE.MathUtils.smoothstep(y, at, ROOM.y));
    out.multiplyScalar(k);
  };
};
/** The ground: a sheet from wall to wall, as high as `high` says. */
function ground(t: Toy, kind: 'matte' | 'gloss' | 'wood' | 'paint', high: (x: number, z: number) => number, paint: Paint, z0: number = ROOM.back + 0.02, z1: number = ROOM.front, n = 40): void {
  const g = new THREE.PlaneGeometry(ROOM.x * 2, z1 - z0, n, Math.max(4, Math.round((n * (z1 - z0)) / 3.2)));
  g.rotateX(-Math.PI / 2);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) + (z0 + z1) / 2;
    // (it goes down to the floor in front, or one could see in under it)
    p.setXYZ(i, p.getX(i), FLOOR + 0.004 + high(p.getX(i), z) * THREE.MathUtils.smoothstep(ROOM.front - z, 0, 0.34), z);
  }
  t.add(kind, flat(g), paint);
}
const noise = (x: number, y: number): number => 0.5 + 0.25 * S(x * 5.1 + S(y * 3.3) * 1.7) + 0.25 * S(y * 6.3 + S(x * 4.1 + 2) * 1.9);
/** Points of light, on the wall at the back. */
function stars(t: Toy, rng: Rng, n: number, y0: number, colors: string[], z = ROOM.back + 0.08): void {
  for (let i = 0; i < n; i++) t.add('lamp', new THREE.OctahedronGeometry(rng.range(0.009, 0.02), 0), rng.pick(colors), [rng.range(-1.4, 1.4), rng.range(y0, 1.0), z]);
}
/** A rocket has gone off, far away. */
function burst(t: Toy, at: V3, r: number, color: string, n = 14): void {
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU;
    for (const [q, s] of [[1, 0.024], [0.74, 0.017], [0.48, 0.011]] as const) t.add('lamp', ball(s, 6, 4), color, [at[0] + C(a) * r * q, at[1] + S(a) * r * q - (1 - q) * 0.0, at[2]]);
  }
}

// ───────────────────────────── the worlds ─────────────────────────────

function stue(t: Toy): void {
  const [w1, w2, rail] = ['#1f6f78', '#24808a', '#f3ead9'].map((c) => new THREE.Color(c));
  backdrop(t, (x, y, _z, o) => o.copy(y < -0.36 ? rail : Math.floor((x + 9) / 0.17) % 2 ? w1 : w2).multiplyScalar(1 - 0.3 * Math.abs(x / ROOM.x) ** 4), false);
  t.add('gloss', box(3.2, 0.06, 0.05, 0.02, 1), '#fffaf0', [0, -0.34, -0.94]);
  ground(t, 'wood', () => 0, (x, _y, z, o) => o.set(Math.floor((z + 9) / 0.16) % 2 ? '#a5693a' : '#b87845').multiplyScalar(0.9 + 0.12 * S(x * 9 + Math.floor((z + 9) / 0.16) * 2)));
  t.add('velvet', cyl(1.18, 1.18, 0.03, 40), (x, _y, z, o) => o.set(Math.hypot(x, z / 0.62) > 1.02 ? '#ffe2a6' : Math.hypot(x, z / 0.62) > 0.9 ? '#e8434f' : '#7d1f45'), [0, FLOOR + 0.02, 0], [0, 0, 0], [1, 1, 0.62]);
  // it's New Year's Eve outside the window
  const wx = -0.42;
  t.add('glow', new THREE.PlaneGeometry(1.0, 0.72, 1, 6), sky('#3a3a9a', '#1f2470', '#141652', 0.4), [wx, 0.54, -0.93]);
  burst(t, [wx - 0.2, 0.66, -0.91], 0.17, '#ffd23f');
  burst(t, [wx + 0.25, 0.52, -0.91], 0.13, '#ff6fb5', 12);
  burst(t, [wx + 0.02, 0.38, -0.91], 0.07, '#5cf3ff', 9);
  for (const s of [-1, 1]) t.add('gloss', box(0.07, 0.84, 0.08, 0.02, 1), '#fffaf0', [wx + s * 0.52, 0.54, -0.89]);
  for (const y of [0.16, 0.92]) t.add('gloss', box(1.16, 0.07, 0.1, 0.02, 1), '#fffaf0', [wx, y, -0.88]);
  t.add('gloss', box(0.04, 0.72, 0.05, 0.01, 1), '#fffaf0', [wx, 0.54, -0.89]);
  for (const s of [-1, 1]) {
    // curtains, in folds
    for (let i = 0; i < 4; i++) t.add('velvet', taper([[wx + s * (0.56 + i * 0.075), 0.98, -0.84], [wx + s * (0.58 + i * 0.07), 0.5, -0.82], [wx + s * (0.64 + i * 0.05), 0.08, -0.84]], [0.05, 0.05, 0.055], 8, 8), i % 2 ? '#e2a21c' : '#f2b632');
  }
  t.add('gold', cyl(0.022, 0.022, 1.9, 10), '#ffcf4a', [wx, 0.99, -0.82], [0, 0, Math.PI / 2]);
  // the sofa, and somebody who sleeps on the back of it
  for (const [w, h, d, y, z] of [[2.1, 0.62, 0.3, -0.36, -0.62], [2.1, 0.34, 0.62, -0.78, -0.42]] as const) t.add('velvet', box(w, h, d, 0.13, 4), '#d2453a', [-0.1, y, z]);
  for (const s of [-1, 1]) t.add('velvet', box(0.3, 0.56, 0.7, 0.13, 4), '#e2574a', [-0.1 + s * 1.12, -0.68, -0.42]);
  t.add('velvet', ball(0.2, 18, 12), '#8d93a8', [-0.62, 0.04, -0.6], [0, 0, 0], [1.7, 0.72, 0.8]);
  t.add('velvet', ball(0.135, 16, 12), '#9aa0b5', [-0.98, 0.1, -0.55], [0, 0, 0], [1.05, 0.92, 0.95]);
  for (const s of [-1, 1]) t.add('velvet', cone(0.05, 0.1, 8), '#8d93a8', [-0.98 + s * 0.075, 0.23, -0.55], [0, 0, -s * 0.2]);
  t.add('velvet', taper([[-0.32, 0.0, -0.55], [-0.1, -0.03, -0.42], [-0.04, -0.22, -0.4]], [0.05, 0.045, 0.03], 8, 12), '#7d8399');
  // a lamp at each end
  t.add('gold', cyl(0.022, 0.03, 1.3, 10), '#e8b84a', [1.24, -0.4, -0.55]);
  t.add('gold', cyl(0.2, 0.18, 0.05, 20), '#e8b84a', [1.24, FLOOR + 0.03, -0.55]);
  t.add('glow', cyl(0.3, 0.17, 0.36, 24, true), (_x, y, _z, o) => o.set('#ffcf7a').multiplyScalar(1.35 - 0.5 * Math.abs(y - 0.36)), [1.24, 0.36, -0.55]);
  t.add('lamp', ball(0.09, 12, 8), '#fff1c4', [1.24, 0.32, -0.55]);
  // flags on a string, right across the room
  for (let i = 0; i < 9; i++) {
    const x = -1.4 + i * 0.35;
    const y = 0.93 - 0.2 * (1 - (x / 1.45) ** 2);
    t.add('foam', new THREE.ConeGeometry(0.095, 0.2, 3, 1).scale(1, 1, 0.15), ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#ff9f1c'][i % 5], [x, y - 0.09, -0.3], [Math.PI, 0, (x / 1.45) * 0.25]);
  }
  t.add('matte', taper([[-1.6, 0.98, -0.3], [-0.8, 0.79, -0.3], [0, 0.74, -0.3], [0.8, 0.79, -0.3], [1.6, 0.98, -0.3]], [0.01, 0.01], 5, 30), '#ffffff');
}

/** A spruce with snow on its branches. */
function tree(t: Toy, at: V3, h: number, tone: string, snow = '#eef5ff'): void {
  const n = 4;
  const pts: [number, number][] = [[0.0, 0.1 * h]];
  for (let i = 0; i < n; i++) {
    const y = 0.1 + (i / n) * 0.86;
    const r = 0.3 * (1 - i / (n + 0.35));
    pts.push([r * 0.9, y * h], [r, (y + 0.02) * h], [r * 0.42, (y + 0.86 / n) * h]);
  }
  pts.push([0.0, h]);
  const [a, b] = [new THREE.Color(tone), new THREE.Color(snow)];
  t.add('matte', turned(pts.map(([x, y]) => [x * h * 0.95, y]), 11), (_x, y, _z, o) => {
    const f = (((y - at[1]) / h - 0.1) / 0.86) * n;
    o.copy(a).lerp(b, THREE.MathUtils.smoothstep(f - Math.floor(f), 0.75, 0.05) * 0.95);
  }, at);
  t.add('wood', cyl(0.035 * h, 0.05 * h, 0.14 * h, 7), '#5a3a28', [at[0], at[1] + 0.05 * h, at[2]]);
}

function skov(t: Toy, rng: Rng): void {
  backdrop(t, sky('#4a5fb8', '#27357f', '#0c1444', 0.25, 1));
  stars(t, rng, 26, 0.1, ['#ffffff', '#cfe0ff', '#ffe9b8']);
  t.add('glow', ball(0.25, 26, 18), (x, y, _z, o) => o.set('#fff4d2').multiplyScalar(1.15 - 0.3 * noise(x * 3, y * 3)), [0.86, 0.62, -0.86], [0, 0, 0], [1, 1, 0.3]);
  // hills far away, and the snow in front
  ground(t, 'matte', (x, z) => (z < -0.6 ? 0.98 + 0.14 * S(x * 2.1 + 1) : 0), '#5a72b8', ROOM.back + 0.04, -0.62, 24);
  ground(t, 'matte', (x, z) => 0.12 + 0.34 * THREE.MathUtils.smoothstep(-z, -0.35, 0.8) + 0.07 * S(x * 2.6 + z * 3), (x, _y, z, o) => o.set('#9fb6f2').lerp(c0.set('#5f7ccf'), 0.75 * noise(x, z)));
  for (const [x, z, h, tone] of [[-1.42, -0.62, 1.5, '#1d5a52'], [-0.98, -0.78, 1.2, '#1a4d50'], [-0.5, -0.84, 1.42, '#184a52'], [0.02, -0.8, 1.05, '#1d5a52'], [0.46, -0.72, 1.3, '#1a4d50'], [1.4, -0.6, 1.62, '#1d6054'], [1.02, -0.32, 0.92, '#226a58']] as const) tree(t, [x, FLOOR + 0.3, z], h, tone);
  // a red cabin, where somebody is at home
  t.add('wood', box(0.62, 0.42, 0.44, 0.02, 1), '#c43c34', [-0.92, -0.34, -0.26], [0, 0.3, 0]);
  for (const s of [-1, 1]) t.add('matte', box(0.8, 0.1, 0.42, 0.045, 2), '#f4f8ff', [-0.92 + s * 0.16 * S(0.3), 0.0, -0.26 + s * 0.16 * C(0.3)], [s * 0.72, 0.3, 0]);
  for (const x of [-0.14, 0.14]) t.add('lamp', box(0.13, 0.14, 0.03, 0.01, 1), '#ffc45a', [-0.92 + 0.22 * S(0.3) + x * C(0.3), -0.33, -0.26 + 0.22 * C(0.3) - x * S(0.3)], [0, 0.3, 0]);
  t.add('matte', box(0.1, 0.24, 0.1, 0.01, 1), '#8a4a3a', [-1.1, 0.12, -0.3], [0, 0.3, 0]);
  // lanterns in the snow
  for (const [x, z] of [[-0.42, 0.02], [1.28, 0.1], [0.42, -0.2]] as const) {
    t.add('lamp', ball(0.045, 10, 8), '#ffb347', [x, FLOOR + 0.52, z]);
    t.add('foam', ring(0.085, 0.035, 14, 6), '#ffe6c2', [x, FLOOR + 0.44, z], [Math.PI / 2, 0, 0]);
  }
}

function maane(t: Toy, rng: Rng): void {
  backdrop(t, sky('#4a3a8c', '#1c1650', '#070520', 0.05, 1));
  stars(t, rng, 44, -0.3, ['#ffffff', '#ffffff', '#bfe4ff', '#ffd9b0']);
  // the Earth, where one can see that it's time for fireworks
  t.add('glow', ball(0.36, 36, 26), (x, y, _z, o) => {
    const land = noise(x * 2.3 + 1, y * 2.6);
    o.set(land > 0.62 ? '#58b368' : '#2f7fe0').lerp(c0.set('#ffffff'), noise(x * 4 + 3, y * 7) > 0.74 ? 0.8 : 0).multiplyScalar(0.75);
  }, [-0.82, 0.52, -0.82], [0, 0, 0.3], [1, 1, 0.45]);
  t.add('foam', new THREE.RingGeometry(0.365, 0.4, 48), '#9fd4ff', [-0.82, 0.52, -0.8]);
  const pits: [number, number, number][] = [[-1.15, -0.1, 0.24], [-0.35, -0.45, 0.2], [0.5, -0.2, 0.17], [1.3, 0.3, 0.16], [0.05, 0.2, 0.12]];
  ground(t, 'matte', (x, z) => {
    let h = 0.16 + 0.3 * THREE.MathUtils.smoothstep(-z, -0.4, 0.85) + 0.05 * S(x * 3.1 + z * 2);
    for (const [px, pz, r] of pits) {
      const d = Math.hypot(x - px, z - pz) / r;
      h += d < 1 ? -0.09 * (1 - d * d) + 0.05 * d ** 6 : 0.05 * Math.exp(-((d - 1) ** 2) * 18);
    }
    return h;
  }, (x, _y, z, o) => {
    o.set('#9c98c6').lerp(c0.set('#625e96'), 0.75 * noise(x * 1.4, z * 1.6));
    for (const [px, pz, r] of pits) if (Math.hypot(x - px, z - pz) < r * 0.85) o.multiplyScalar(0.72);
  }, undefined, undefined, 64);
  // a rocket, ready to go home
  t.at([1.0, FLOOR + 0.42, -0.34], [0, 0, -0.06], 1.08);
  t.add('gloss', turned([[0.13, 0.1], [0.19, 0.3], [0.2, 0.62], [0.16, 0.9], [0.09, 1.08], [0.0, 1.18]], 22), (_x, y, _z, o) => o.set(y > 0.88 ? '#ff4b5c' : y > 0.24 && y < 0.32 ? '#ff4b5c' : '#ffffff'));
  t.add('metal', turned([[0.0, 0.02], [0.13, 0.0], [0.1, 0.12]], 16), '#8b909c');
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * TAU + 0.5;
    t.add('gloss', plate((q) => { q.moveTo(0, 0.34); q.lineTo(0.2, 0.02); q.lineTo(0.2, -0.1); q.lineTo(0, 0.1); }, 0.035, 0.01), '#ff4b5c', [S(a) * 0.15, 0.1, C(a) * 0.15], [0, a - Math.PI / 2, 0]);
  }
  t.add('gold', ring(0.085, 0.022, 20, 8), '#ffcf4a', [0, 0.66, 0.19]);
  t.add('lamp', ball(0.075, 14, 10), '#7fe6ff', [0, 0.66, 0.175], [0, 0, 0], [1, 1, 0.35]);
  t.at();
  // somebody lives here
  t.add('glow', new THREE.SphereGeometry(0.34, 24, 12, 0, TAU, 0, Math.PI / 2), (_x, y, _z, o) => o.set('#ffcf7a').lerp(c0.set('#5a7ae0'), THREE.MathUtils.clamp((y + 0.4) * 2.2, 0, 1)).multiplyScalar(0.8), [0.24, FLOOR + 0.46, -0.6]);
  t.add('metal', ring(0.345, 0.035, 30, 6), '#aab2c8', [0.24, FLOOR + 0.47, -0.6], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) t.add('metal', new THREE.TorusGeometry(0.345, 0.012, 5, 20, Math.PI), '#dfe6f5', [0.24, FLOOR + 0.46, -0.6], [0, (i / 4) * Math.PI, 0]);
}

function lollipop(t: Toy, at: V3, r: number, h: number, a: string, b: string, lean = 0): void {
  t.at(at, [0, 0, lean]);
  t.add('gloss', cyl(0.022, 0.022, h, 8), '#ffffff', [0, h / 2, 0]);
  const [p, q] = [new THREE.Color(a), new THREE.Color(b)];
  t.add('gloss', cyl(r, r, 0.09, 40).rotateX(Math.PI / 2), (x, y, _z, o) => {
    const dx = x;
    const dy = y - (h + r * 0.9);
    o.copy(S(Math.atan2(dy, dx) * 2 + (Math.hypot(dx, dy) / r) * 7) > 0 ? p : q);
  }, [0, h + r * 0.9, 0]);
  t.add('gloss', ring(r, 0.045, 36, 8), a, [0, h + r * 0.9, 0]);
  t.at();
}
/** The front of a lollipop: a flat disc has too few points of its own for a spiral, so it's laid on as rings. */
function spiral(t: Toy, at: V3, r: number, a: string, b: string): void {
  const g = new THREE.RingGeometry(0.0, r, 48, 10);
  const [p, q] = [new THREE.Color(a), new THREE.Color(b)];
  t.add('gloss', g, (x, y, _z, o) => o.copy(S(Math.atan2(y - at[1], x - at[0]) * 2 + (Math.hypot(x - at[0], y - at[1]) / r) * 7) > 0 ? p : q), at);
}

function slik(t: Toy, rng: Rng): void {
  backdrop(t, sky('#ff7fb4', '#ff8fc0', '#a45be0', 0.15, 0.8));
  // clouds of candyfloss
  for (const [x, y, s, c] of [[-1.05, 0.68, 1, '#ffd9ec'], [0.3, 0.8, 0.8, '#ffffff'], [1.2, 0.5, 0.9, '#ffd0e6']] as const) for (const [dx, dy, r] of [[-0.24, -0.02, 0.15], [0, 0.05, 0.2], [0.24, -0.01, 0.16], [0.08, -0.07, 0.16]] as const) t.add('glow', ball(r * s, 16, 12), c, [x + dx * s, y + dy * s, -0.84], [0, 0, 0], [1, 0.85, 0.4]);
  ground(t, 'paint', (x, z) => 0.2 + 0.36 * THREE.MathUtils.smoothstep(-z, -0.3, 0.85) + 0.09 * S(x * 2.4 - z * 2), (x, _y, z, o) => o.set('#3fc79d').lerp(c0.set('#1f9474'), 0.8 * noise(x, z)));
  for (let i = 0; i < 70; i++) {
    const [x, z] = [rng.range(-1.5, 1.5), rng.range(-0.75, 0.3)];
    const y = FLOOR + 0.2 + 0.36 * THREE.MathUtils.smoothstep(-z, -0.3, 0.85) + 0.09 * S(x * 2.4 - z * 2);
    t.add('gloss', pill(0.014, 0.05, 6), rng.pick(['#ffffff', '#ff4d8d', '#ffd23f', '#a45be0', '#ff8a2a']), [x, y + 0.012, z], [Math.PI / 2, rng.range(0, 3), 0]);
  }
  lollipop(t, [-1.18, FLOOR + 0.3, -0.34], 0.34, 0.98, '#ff3d7a', '#ffffff', 0.08);
  spiral(t, [-1.29, FLOOR + 1.59, -0.285], 0.33, '#ff3d7a', '#ffffff');
  lollipop(t, [-0.52, FLOOR + 0.42, -0.66], 0.22, 0.86, '#ffc21f', '#ff8a2a', -0.06);
  spiral(t, [-0.468, FLOOR + 1.478, -0.61], 0.21, '#ffc21f', '#ff6a1f');
  // a soft ice in its cone
  t.at([1.16, FLOOR + 0.2, -0.32], [0, 0, -0.08], 1.12);
  t.add('bread', turned([[0.0, 0.0], [0.05, 0.02], [0.2, 0.62], [0.23, 0.64], [0.23, 0.72], [0.0, 0.72]], 20), (x, y, z, o) => o.set(Math.abs(S(Math.atan2(z, x) * 5 + y * 16)) < 0.25 || Math.abs(S(Math.atan2(z, x) * 5 - y * 16)) < 0.25 ? '#b8742e' : '#e2a14f'));
  t.add('gloss', turned([[0.0, 0.7], [0.23, 0.72], [0.27, 0.8], [0.23, 0.88], [0.24, 0.93], [0.2, 1.02], [0.17, 1.05], [0.15, 1.13], [0.1, 1.17], [0.08, 1.24], [0.0, 1.34]], 24), '#fff4e2');
  t.add('gloss', ball(0.07, 12, 9), '#e5142c', [0.0, 1.35, 0.03]);
  t.add('bread', cyl(0.035, 0.035, 0.5, 10), '#c98a3e', [0.15, 1.16, -0.05], [0, 0, -0.5]);
  t.at();
  // two wine gums on a day out
  for (const [x, z, c, s] of [[0.42, -0.4, '#ff3b4e', 1], [0.02, -0.58, '#2fc46e', 0.86]] as const) {
    const y = FLOOR + 0.42;
    t.add('foam', ball(0.17 * s, 16, 12), c, [x, y + 0.17 * s, z], [0, 0, 0], [0.92, 1.1, 0.85]);
    t.add('foam', ball(0.135 * s, 16, 12), c, [x, y + 0.43 * s, z]);
    for (const q of [-1, 1]) {
      t.add('foam', ball(0.05 * s, 10, 8), c, [x + q * 0.1 * s, y + 0.55 * s, z]);
      t.add('foam', ball(0.06 * s, 10, 8), c, [x + q * 0.17 * s, y + 0.24 * s, z + 0.06]);
      t.add('foam', ball(0.075 * s, 10, 8), c, [x + q * 0.1 * s, y + 0.03 * s, z + 0.08]);
      t.add('gloss', ball(0.018 * s, 6, 5), '#3a1020', [x + q * 0.05 * s, y + 0.46 * s, z + 0.125 * s]);
    }
  }
}

function hav(t: Toy, rng: Rng): void {
  backdrop(t, sky('#ffd58c', '#6fd3e8', '#1f7fdc', 0.35, 0.85));
  // the sun has its sunglasses on
  t.add('glow', ball(0.27, 28, 20), '#ffd23f', [0.62, 0.55, -0.86], [0, 0, 0], [1, 1, 0.35]);
  for (let i = 0; i < 12; i++) t.add('glow', cone(0.05, 0.15, 6), '#ffb01c', [0.62 + C((i / 12) * TAU) * 0.38, 0.55 + S((i / 12) * TAU) * 0.38, -0.88], [0, 0, (i / 12) * TAU - Math.PI / 2], [1, 1, 0.4]);
  for (const s of [-1, 1]) t.add('gloss', ball(0.085, 16, 10), '#1b1626', [0.62 + s * 0.095, 0.59, -0.76], [0, 0, 0], [1.05, 0.85, 0.3]);
  t.add('gloss', box(0.3, 0.025, 0.02, 0.008, 1), '#1b1626', [0.62, 0.63, -0.755]);
  t.add('gloss', new THREE.TorusGeometry(0.1, 0.018, 6, 14, Math.PI), '#b5541a', [0.62, 0.48, -0.765], [0, 0, Math.PI]);
  // the sea, with a ship on it
  ground(t, 'gloss', (x, z) => 0.92 + 0.028 * S(x * 7 + z * 9) + 0.02 * S(x * 13 - z * 5), (x, y, _z, o) => o.set('#1f8fd6').lerp(c0.set('#c8f6ff'), THREE.MathUtils.smoothstep(y - (FLOOR + 0.92), 0.012, 0.045)).lerp(c1.set('#1561b0'), 0.35 * noise(x, y * 9)), ROOM.back + 0.03, -0.42, 54);
  t.at([-0.24, FLOOR + 0.95, -0.72], [0, 0, 0.05], 0.8);
  t.add('gloss', plate((q) => { q.moveTo(-0.26, 0.1); q.quadraticCurveTo(0, 0.05, 0.3, 0.13); q.quadraticCurveTo(0.2, -0.1, 0.08, -0.1); q.lineTo(-0.16, -0.1); q.closePath(); }, 0.14, 0.02), '#e5413a');
  t.add('wood', cyl(0.014, 0.014, 0.62, 6), '#8a5a30', [0, 0.36, 0]);
  t.add('foam', plate((q) => { q.moveTo(0.03, 0.62); q.quadraticCurveTo(0.3, 0.4, 0.28, 0.16); q.lineTo(0.03, 0.14); }, 0.02, 0.005), '#ffffff');
  t.add('foam', plate((q) => { q.moveTo(-0.03, 0.56); q.quadraticCurveTo(-0.2, 0.36, -0.22, 0.17); q.lineTo(-0.03, 0.15); }, 0.02, 0.005), '#ffd23f');
  t.at();
  ground(t, 'matte', (x, z) => 0.2 + 0.72 * THREE.MathUtils.smoothstep(-z, -0.5, 0.45) + 0.05 * S(x * 2.9 + 1) - 0.0 * z, (x, _y, z, o) => o.set('#f0b45e').lerp(c0.set('#cf8436'), 0.75 * noise(x * 1.5, z * 2)), -0.45, ROOM.front, 36);
  // a palm tree
  const top: V3 = [-0.98, 0.52, -0.18];
  t.add('wood', taper([[-1.32, FLOOR + 0.3, -0.05], [-1.3, -0.25, -0.12], [-1.16, 0.16, -0.16], top], [0.1, 0.07, 0.055, 0.05], 10, 22), (_x, y, _z, o) => o.set(Math.floor((y + 3) / 0.075) % 2 ? '#a8713c' : '#8a5a2c'));
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU + 0.2;
    const [dx, dz] = [C(a), S(a) * 0.75];
    const g = taper([[0, 0, 0], [dx * 0.25, 0.15, dz * 0.25], [dx * 0.48, 0.05, dz * 0.48], [dx * 0.62, -0.2, dz * 0.6]], [0.035, 0.085, 0.07, 0.008], 6, 14);
    t.add('paint', g, i % 2 ? '#2f9e4a' : '#45ba57', top, [0, 0, 0], [1, 1, 1]);
  }
  for (const [x, z] of [[0.05, 0.05], [-0.06, 0.04], [0.0, -0.06]] as const) t.add('gloss', ball(0.055, 10, 8), '#6b3f1f', [top[0] + x, top[1] - 0.05, top[2] + z]);
  // a parasol, a ball and a starfish
  t.add('gloss', cyl(0.018, 0.018, 1.15, 8), '#ffffff', [1.2, -0.28, 0.0], [0, 0, -0.14]);
  t.add('paint', turned([[0.52, 0.0], [0.42, 0.13], [0.24, 0.22], [0.0, 0.27]], 32), (x, _y, z, o) => o.set(Math.floor(((Math.atan2(z - 0, x - 1.28) + Math.PI) / TAU) * 10) % 2 ? '#ffffff' : '#ff4b3e'), [1.28, 0.16, 0.0], [0, 0, -0.14]);
  t.add('gloss', ball(0.13, 20, 14), (x, _y, z, o) => o.set(['#ffffff', '#35a7ff', '#ffffff', '#ffc629'][Math.floor(((Math.atan2(z - 0.02, x + 0.42) + Math.PI) / TAU) * 8) % 4]), [-0.42, FLOOR + 1.0, 0.02]);
  t.add('matte', plate((q) => star(q, 0.12, 0.5), 0.04, 0.02), '#ff8a5c', [0.5, FLOOR + 0.98, -0.02], [-1.0, 0.2, 0]);
  void rng;
}

const WORLDS: Record<WorldId, (t: Toy, rng: Rng) => void> = { stue, skov, maane, slik, hav };

// ───────────────────────────── what the game is about ─────────────────────────────

/** Stands on y = 0, about 0.8 wide. */
const THING: Record<BigKind, (t: Toy, world: WorldId) => void> = {
  hunt(t) {
    for (let i = 0; i < 2; i++) t.add('wood', box(0.72, 0.15, 0.44, 0.03, 2), i ? '#b06a35' : '#9a5a2c', [0, 0.08 + i * 0.15, 0]);
    for (const s of [-1, 1]) {
      t.add('gold', box(0.07, 0.33, 0.47, 0.02, 1), '#ffcb4d', [s * 0.22, 0.16, 0]);
      t.add('gold', box(0.06, 0.33, 0.06, 0.02, 1), '#f0b63a', [s * 0.35, 0.16, 0.2]);
    }
    t.add('gold', new THREE.SphereGeometry(1, 22, 8, 0, TAU, 0, Math.PI / 2), (x, _y, z, o) => o.set('#ffc93f').multiplyScalar(0.8 + 0.3 * S(x * 60) * C(z * 50)), [0, 0.29, 0], [0, 0, 0], [0.33, 0.17, 0.19]);
    t.add('lamp', new THREE.SphereGeometry(1, 16, 6, 0, TAU, 0, Math.PI / 2), '#ffd86a', [0, 0.27, -0.05], [0, 0, 0], [0.31, 0.15, 0.17]);
    for (const [x, z, c] of [[-0.14, 0.1, '#ff2f57'], [0.12, 0.12, '#24c8ff'], [0.02, 0.05, '#33d17a']] as const) t.add('gloss', new THREE.OctahedronGeometry(0.06, 0), c, [x, 0.45, z], [0.4, x * 5, 0.3]);
    // the lid stands open
    t.at([0, 0.31, -0.2], [-1.15, 0, 0]);
    for (let i = 0; i < 5; i++) {
      const a = ((i + 0.5) / 5) * Math.PI;
      t.add('wood', box(0.72, 0.05, 0.15, 0.015, 1), i % 2 ? '#96562a' : '#a8642f', [0, 0.02 + S(a) * 0.19, 0.21 + C(a) * 0.21], [Math.PI / 2 - a, 0, 0]);
    }
    for (const s of [-1, 1]) t.add('gold', new THREE.TorusGeometry(0.225, 0.022, 6, 18, Math.PI), '#ffcb4d', [s * 0.22, 0.02, 0.21], [0, Math.PI / 2, 0], [1, 0.9, 1.6]);
    t.at();
  },
  race(t) {
    // faces +x
    t.add('gloss', pill(0.15, 0.62, 18), '#ff3b4e', [0, 0.2, 0], [0, 0, Math.PI / 2], [0.86, 1, 1.15]);
    t.add('gloss', pill(0.152, 0.62, 18), '#ffffff', [0, 0.203, 0], [0, 0, Math.PI / 2], [0.865, 1.005, 0.32]);
    for (const x of [-0.27, 0.3]) for (const z of [-0.23, 0.23]) {
      t.add('rubber', cyl(0.13, 0.13, 0.11, 20).rotateX(Math.PI / 2), '#1c1a21', [x, 0.13, z]);
      t.add('gold', cyl(0.06, 0.06, 0.12, 12).rotateX(Math.PI / 2), '#ffcf4a', [x, 0.13, z]);
    }
    t.add('gloss', box(0.1, 0.035, 0.52, 0.015, 1), '#ffffff', [-0.45, 0.46, 0]);
    for (const z of [-0.16, 0.16]) t.add('metal', box(0.05, 0.16, 0.025, 0.01, 1), '#8b909c', [-0.43, 0.37, z]);
    t.add('gloss', box(0.14, 0.03, 0.5, 0.012, 1), '#ffd23f', [0.52, 0.1, 0]);
    t.add('gloss', ball(0.115, 18, 14), '#ffd23f', [-0.04, 0.42, 0]);
    t.add('gloss', ball(0.09, 14, 10), '#1b1626', [0.035, 0.425, 0], [0, 0, 0], [0.62, 0.55, 1.05]);
    t.add('glow', cone(0.06, 0.2, 10), '#ffb01c', [-0.6, 0.2, 0], [0, 0, Math.PI / 2]);
  },
  throw(t, world) {
    if (world === 'stue') {
      t.add('velvet', pillow(0.78, 0.36, 0.6), (x, _y, z, o) => o.set(Math.floor((x + z + 9) / 0.13) % 2 ? '#ff6fb5' : '#ffd9ec'), [0, 0.3, 0], [Math.PI / 2 - 0.25, 0, 0]);
      for (const x of [-1, 1]) for (const y of [-1, 1]) t.add('gold', ball(0.045, 8, 6), '#ffcf4a', [x * 0.38, 0.3 + y * 0.28, y * 0.07]);
    } else if (world === 'hav') {
      t.add('gloss', turned([[0.0, 0.0], [0.2, 0.05], [0.28, 0.22], [0.24, 0.4], [0.1, 0.55], [0.03, 0.6], [0.06, 0.66], [0.0, 0.66]], 26), '#2fb4ff', [0, 0, 0]);
      t.add('foam', ball(0.05, 10, 8), '#ffffff', [-0.11, 0.38, 0.17], [0, 0, 0.5], [0.7, 1.4, 0.5]);
      for (const [x, y, s] of [[-0.42, 0.42, 0.05], [0.4, 0.3, 0.06], [0.34, 0.58, 0.035]] as const) t.add('gloss', ball(s, 10, 8), '#8fdcff', [x, y, 0.05], [0, 0, 0], [0.8, 1.3, 0.8]);
    } else {
      t.add('matte', new THREE.IcosahedronGeometry(0.27, 3), (x, y, z, o) => o.set('#ffffff').lerp(c0.set('#b9cdf5'), 0.7 * noise(x * 4 + z * 3, y * 5)), [0, 0.28, 0]);
      for (const [x, y, s] of [[-0.42, 0.5, 0.055], [-0.5, 0.26, 0.04], [0.38, 0.52, 0.045], [-0.36, 0.1, 0.035]] as const) t.add('matte', ball(s, 8, 6), '#eef5ff', [x, y, 0]);
    }
  },
  paint(t) {
    t.add('chrome', cyl(0.24, 0.27, 0.42, 26), '#dfe5f0', [0, 0.21, 0]);
    t.add('gloss', cyl(0.249, 0.262, 0.24, 26), (x, _y, _z, o) => o.set(x < 0 ? '#ff9f1c' : '#3d8bff'), [0, 0.2, 0]);
    t.add('chrome', ring(0.27, 0.022, 26, 6), '#f2f5fb', [0, 0.42, 0], [Math.PI / 2, 0, 0]);
    t.add('gloss', cyl(0.25, 0.25, 0.03, 26), (x, _y, _z, o) => o.set(x < 0 ? '#ff9f1c' : '#3d8bff'), [0, 0.42, 0]);
    for (const [a, l, c] of [[0.6, 0.24, '#ff9f1c'], [1.1, 0.14, '#ff9f1c'], [-0.5, 0.3, '#3d8bff'], [-1.0, 0.18, '#3d8bff'], [0.1, 0.12, '#3d8bff']] as const) {
      const x = -S(a) * 0.272;
      const z = C(a) * 0.272;
      t.add('gloss', pill(0.035, l, 8), c, [x, 0.41 - l / 2, z]);
      t.add('gloss', ball(0.045, 10, 8), c, [x, 0.41 - l, z]);
    }
    t.add('wood', cyl(0.03, 0.022, 0.5, 8), '#f2c078', [0.16, 0.68, -0.02], [0, 0, -0.42]);
    t.add('metal', box(0.13, 0.09, 0.05, 0.01, 1), '#c9d2e6', [0.28, 0.93, -0.02], [0, 0, -0.42]);
    t.add('gloss', box(0.13, 0.16, 0.06, 0.025, 2), '#ff4d8d', [0.33, 1.04, -0.02], [0, 0, -0.42]);
  },
  duel(t) {
    const bolt = (k: number) => (q: THREE.Shape) => {
      const p = [[0.08, 0.5], [-0.24, -0.06], [-0.03, -0.06], [-0.12, -0.5], [0.25, 0.1], [0.04, 0.1], [0.2, 0.5]] as const;
      p.forEach(([x, y], i) => (i ? q.lineTo(x * k, y * k) : q.moveTo(x * k, y * k)));
      q.closePath();
    };
    t.add('glow', plate(bolt(1), 0.12, 0.03), (_x, y, z, o) => o.set(z > 0.05 ? '#ffe14d' : '#ff9f1c').multiplyScalar(0.92 + 0.2 * y), [0, 0.52, 0]);
    for (const [x, y, s] of [[-0.42, 0.75, 0.1], [0.42, 0.3, 0.12], [0.36, 0.86, 0.07]] as const) t.add('lamp', new THREE.OctahedronGeometry(s * 0.6, 0), '#fff6c0', [x, y, 0], [0, 0, 0], [0.5, 1.3, 0.5]);
  },
};

/** What it gets up to. `t` = its own time, `k` = how much is going on (1 = somebody is pointing at it). */
const ANTICS: Record<BigKind, (o: THREE.Object3D, t: number, k: number) => void> = {
  hunt(o, t, k) {
    // a hop now and then, because it's so full
    const u = (t * 0.5) % 1;
    const up = u < 0.28 ? S((u / 0.28) * Math.PI) : 0;
    o.position.set(0.1 * S(t * 0.4), TOP + 0.02 + up * (0.06 + 0.1 * k), DIGITS.z - 0.02);
    o.rotation.set(0.12, 0.35 * S(t * 0.6), 0.05 * S(t * 7) * up);
  },
  race(o, t, k) {
    // back and forth on the figures, and round at the ends
    const u = (t * (0.13 + 0.05 * k)) % 1;
    const there = u < 0.5;
    const q = there ? u * 2 : u * 2 - 1;
    const e = q * q * (3 - 2 * q);
    const x = mix(-0.92, 0.92, there ? e : 1 - e);
    const turn = THREE.MathUtils.smoothstep(q, 0.86, 1);
    o.position.set(x, TOP + 0.01 + Math.abs(S(t * 11)) * 0.02, DIGITS.z);
    o.rotation.set(0, there ? turn * Math.PI : Math.PI + turn * Math.PI, S(t * 11) * 0.02);
  },
  throw(o, t, k) {
    const T = 2.2;
    const n = Math.floor(t / T);
    const u = (t / T) % 1;
    const q = THREE.MathUtils.clamp(u / 0.62, 0, 1);
    const x = mix(-0.98, 0.98, n % 2 ? 1 - q : q);
    o.position.set(x, TOP + 0.02 + 4 * q * (1 - q) * (0.24 + 0.1 * k), DIGITS.z);
    o.rotation.set(0, 0, (n % 2 ? 1 : -1) * q * TAU);
    const land = q >= 1 ? Math.exp(-(u - 0.62) * 22) : 0;
    o.scale.set(1 + land * 0.25, 1 - land * 0.3, 1 + land * 0.25);
  },
  paint(o, t, k) {
    o.position.set(0.0 + 0.2 * S(t * 0.5), TOP + 0.02, DIGITS.z);
    o.rotation.set(0, 0.5 * S(t * 0.5), S(t * 1.7) * (0.05 + 0.07 * k));
  },
  duel(o, t, k) {
    o.position.set(0, TOP + 0.08 + 0.05 * S(t * 1.8), DIGITS.z - 0.05);
    o.rotation.set(0, S(t * (0.9 + 0.6 * k)) * 0.7, 0.06 * S(t * 1.3));
  },
};

// ───────────────────────────── a whole box ─────────────────────────────

const known = new Map<string, THREE.BufferGeometry>();
/** (The two halves of what's in a box are the same all evening.) */
function once(key: string, make: () => THREE.BufferGeometry): THREE.BufferGeometry {
  let g = known.get(key);
  if (!g) known.set(key, (g = make()));
  return g;
}

export class Mini {
  readonly root = new THREE.Group();
  readonly glow: Lit = litMaterial();
  private readonly thing: THREE.Mesh;
  private readonly kind: BigKind;
  private t: number;

  constructor(game: BigKind, world: WorldId, value: number, color: string) {
    this.kind = game;
    this.t = (value * 7 + world.length * 3.1) % 10;
    const set = once(`${world}|${value}|${color}`, () => {
      const t = new Toy();
      WORLDS[world](t, new Rng(world.length * 31 + 5));
      const text = String(value);
      const g = lettering(text, { height: text.length > 3 ? DIGITS.h * 0.94 : DIGITS.h, depth: DIGITS.depth, bevel: 0.05, lean: true, gap: text.length > 3 ? -0.03 : 0.02 });
      g.computeBoundingBox();
      const front = g.boundingBox!.max.z - 0.012;
      const [side, dark] = [new THREE.Color(color), new THREE.Color(color).multiplyScalar(0.42)];
      t.add('gloss', g, (_x, _y, z, o) => (z - DIGITS.z > front ? o.set('#ece9ee') : o.copy(z - DIGITS.z > front - 0.06 ? side : dark)), [0, DIGITS.y, DIGITS.z]);
      // (a dark edge all the way round, whatever is behind them)
      t.add('matte', lettering(text, { height: text.length > 3 ? DIGITS.h * 0.94 : DIGITS.h, depth: 0.1, bevel: 0.02, lean: true, gap: text.length > 3 ? -0.03 : 0.02, grow: 0.075 }), new THREE.Color(color).multiplyScalar(0.13).lerp(c0.set('#160b35'), 0.6), [0, DIGITS.y, DIGITS.z + 0.02]);
      return t.done();
    });
    const thing = once(`${game}|${world}`, () => {
      const t = new Toy();
      t.at([0, 0, 0], [0, 0, 0], 0.98);
      THING[game](t, world);
      return t.done();
    });
    const { mat } = this.glow;
    this.thing = new THREE.Mesh(thing, mat);
    this.root.add(new THREE.Mesh(set, mat), this.thing);
    this.update(0, 0);
  }

  update(dt: number, k: number): void {
    this.t += dt * (0.6 + 0.6 * k);
    ANTICS[this.kind](this.thing, this.t, k);
  }

  dispose(): void {
    this.glow.mat.dispose();
  }
}
