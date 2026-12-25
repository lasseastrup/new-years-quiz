import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { letters, rims } from '../../engine/gfx/letters.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, pill, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { BULBS, bulbs, type Lamp } from '../../games/final/bulbs.ts';
import { canvasTex } from '../../games/kit.ts';
import { boulder, box, Build, fade } from '../../games/worlds/kit.ts';
import { sand, type Tank } from './tank.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT STANDS ON THE BOTTOM. Other aquariums have a castle and a sunken ship.
//  Tonight there's a tower with a clock that's right, a castle made of
//  kransekage, and a bottle somebody has dropped. And in the middle, in letters
//  one can read from the dinner table: PAUSE, and over it, on a string: DESSERT.
//
//  The tower stands on four legs, so that a fish can swim through under it.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const TAU = PI * 2;
/** How far from the glass the little fish swim. */
export const PLANE = 1.2;
/** The tower: where it is, how wide it is to each side, and from where to where it's solid. */
export const TOWER = { x: -8.9, half: 1.3, gate: 2.35, top: 6.6 };
/** The mouth of the bottle, and which way it points. */
export const MOUTH = new THREE.Vector3(8.85, 4.75, 0.1);
export const BOTTLE_UP = new THREE.Vector3(-0.36, 0.93, 0).normalize();

type Paint = (x: number, y: number, z: number, out: THREE.Color) => void;
const shaded = (color: string, k: (x: number, y: number, z: number) => number): Paint => {
  const c = new THREE.Color(color);
  return (x, y, z, out) => out.copy(c).multiplyScalar(k(x, y, z));
};

/** Plants, flags and hoses: whatever is long and thin leans slowly to and fro with the water. */
export function drifting<T extends THREE.Material>(tank: Tank, m: T, amp: number, from = 0): T {
  const before = m.onBeforeCompile;
  const named = m.customProgramCacheKey;
  const uT = { value: 0 };
  tank.onMove((_dt, t) => (uT.value = t));
  m.onBeforeCompile = (s, r) => {
    before?.call(m, s, r);
    s.uniforms.uDrift = uT;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uDrift;').replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      {
        mat4 dm = modelMatrix;
        #ifdef USE_INSTANCING
          dm = modelMatrix * instanceMatrix;
        #endif
        vec3 w = (dm * vec4(position, 1.0)).xyz;
        float h = ${from > 0 ? `max(0.0, ${from.toFixed(2)} - position.y)` : 'max(0.0, w.y)'};
        float a = uDrift * 0.75 + (dm[3].x + dm[3].z * 1.7) * 0.6 ${from > 0 ? '+ w.x * 0.5' : ''};
        float k = ${amp.toFixed(3)} * h * (0.35 + h * 0.1);
        vec3 d = vec3((sin(a + h * 0.55) + 0.6 * sin(a * 0.47 + h * 0.31 + 2.0)) * k, 0.0, cos(a * 0.83 + h * 0.5) * k * 0.7);
        transformed += (inverse(mat3(dm)) * d);
      }`,
    );
  };
  const own = named.call(m);
  m.customProgramCacheKey = () => `drift|${amp}|${from}|${own}`;
  return m;
}

const shadows = (list: THREE.Object3D[], cast = true): void => {
  for (const o of list) o.castShadow = o.receiveShadow = true;
  if (!cast) for (const o of list) o.castShadow = false;
};

// ───────────────────────────── PAUSE ─────────────────────────────

const BIG = { height: 2.55, depth: 0.3, bevel: 0.07, gap: 0.1 };
/** Where the middle of the word is, and how far back it stands. */
const LETTERS = { x: 0.2, z: -3.1 };

/** Each of them stands in the sand a little in its own way. */
export function bigWord(tank: Tank, word: string): void {
  const g = new THREE.Group();
  g.position.set(LETTERS.x, 0, LETTERS.z);
  const b = new Build();
  const m = tank.mats.get('gloss', 1, { rimK: 0.25, wrap: 0.16 });
  const [face, side] = [new THREE.Color('#ee2f55'), new THREE.Color('#fff1d4')];
  const lamps: Lamp[] = [];
  let n = 0;
  const all = letters(word, BIG);
  all.forEach((l, i) => {
    l.geo.computeBoundingBox();
    const front = l.geo.boundingBox!.max.z;
    const tilt = [0.035, -0.02, 0.03, -0.04, 0.03][i % 5];
    const sunk = -0.02 - [0.05, 0, 0.1, 0.03, 0.08][i % 5];
    const y = sand(LETTERS.x + l.x, LETTERS.z) + sunk;
    b.add(m, l.geo, (_x, _y, z, out) => out.copy(z > front - 0.05 ? face : side), [l.x, y, 0], [0, 0, tilt]);
    // lamps along its edge
    const [c, s] = [Math.cos(tilt), Math.sin(tilt)];
    for (const [x, h] of rims(l.char, 0.36, { height: BIG.height, gap: 0 })) lamps.push({ x: l.x + x * c - h * s, y: y + x * s + h * c, z: front + 0.02, n: n++ });
  });
  shadows(b.into(g));
  const string = bulbs(lamps, 0.075, '#ffbe5c');
  g.add(string);
  tank.onMove((_dt, t) => (BULBS.uTime.value = t * 0.42));
  // what lives on them
  const life = new Build();
  const soft = tank.mats.get('matte');
  life.add(soft, starfish(), '#ff9440', [all[2].x + 0.62, 1.15, 0.52], [PI / 2, 0.3, 0], 0.34);
  life.add(soft, starfish(), '#c77dff', [all[4].x - 0.55, 2.62, 0.5], [PI / 2, 1, 0], 0.24);
  shadows(life.into(g));
  tank.root.add(g);
  const glow = new THREE.PointLight('#ffb765', 1, 9, 1.7);
  glow.position.set(LETTERS.x, 1.9, LETTERS.z + 2.4);
  tank.lights.push({ o: glow, day: 16, night: 34 });
  tank.root.add(glow);
}

/** Five fat arms, 1 unit from the middle to a tip, lying flat. */
export function starfish(): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const [n, m] = [50, 6];
  for (let j = 0; j <= m; j++) {
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const arm = (0.5 + 0.5 * Math.cos(a * 5)) ** 1.5;
      const v = j / m;
      const r = v * (0.4 + 0.6 * arm);
      pos.push(Math.sin(a) * r, (1 - v ** 2.4) * (0.2 + 0.06 * arm), Math.cos(a) * r);
      if (j < m) {
        const [p, q] = [j * n + i, j * n + ((i + 1) % n)];
        idx.push(p, p + n, q, q, p + n, q + n);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ───────────────────────────── DESSERT ─────────────────────────────

const FLAGS = ['#ff4d74', '#ffb52e', '#2fc98d', '#8f6bff', '#ff7a3c', '#1fb3dd', '#ff5fae'];

/** A word on a string: one flag for each letter. */
export function garland(tank: Tank, word: string): void {
  const chars = [...word];
  const cell = 256;
  const tex = canvasTex(cell * chars.length, 320, (c) => {
    chars.forEach((char, i) => {
      const x = i * cell;
      c.fillStyle = FLAGS[i % FLAGS.length];
      c.beginPath();
      c.moveTo(x + 6, 4);
      c.lineTo(x + cell - 6, 4);
      c.lineTo(x + cell - 6, 316);
      c.lineTo(x + cell / 2, 262);
      c.lineTo(x + 6, 316);
      c.closePath();
      c.fill();
      c.fillStyle = 'rgba(255,255,255,.28)';
      c.fillRect(x + 6, 4, cell - 12, 16);
      c.fillStyle = '#fffaf0';
      c.font = `700 214px ${FONT_FUN}`;
      c.textAlign = 'center';
      c.textBaseline = 'alphabetic';
      c.shadowColor = 'rgba(40,0,40,.35)';
      c.shadowBlur = 10;
      c.shadowOffsetY = 5;
      c.fillText(char, x + cell / 2, 218);
      c.shadowColor = 'transparent';
    });
  });
  tex.generateMipmaps = true;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  // from the tower over the word to the cake, hanging a little in the middle
  const line = new THREE.CatmullRomCurve3([
    new THREE.Vector3(-7.55, 5.85, 0.4), new THREE.Vector3(-5.4, 5.45, -1.6), new THREE.Vector3(-2.6, 5.22, -2.5), new THREE.Vector3(0.35, 5.12, -2.7),
    new THREE.Vector3(3.3, 5.24, -2.8), new THREE.Vector3(6.1, 5.6, -3.2), new THREE.Vector3(9.02, 6.5, -4.3),
  ]);
  const rope = new Build();
  rope.add(tank.mats.get('cloth'), new THREE.TubeGeometry(line, 80, 0.035, 6), '#fff1d6');
  rope.into(tank.root);
  const parts: THREE.BufferGeometry[] = [];
  const [w, h] = [1.32, 1.65];
  const at = new THREE.Vector3();
  chars.forEach((_, i) => {
    const x = LETTERS.x + (i - (chars.length - 1) / 2) * 1.52;
    // (the place on the string right above x)
    let [a, z] = [0, 1];
    for (let k = 0; k < 20; k++) {
      const mid = (a + z) / 2;
      if (line.getPoint(mid, at).x < x) a = mid;
      else z = mid;
    }
    const g = new THREE.PlaneGeometry(w, h, 5, 7).translate(0, -h / 2, 0);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let k = 0; k < uv.count; k++) uv.setX(k, (i + uv.getX(k)) / chars.length);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let k = 0; k < p.count; k++) p.setZ(k, Math.sin((p.getX(k) / w) * 5 + i) * 0.05);
    const dir = line.getTangent((a + z) / 2);
    g.rotateZ(Math.atan2(dir.y, dir.x)).translate(at.x, at.y, at.z);
    g.computeVertexNormals();
    parts.push(g);
  });
  const m = new THREE.MeshStandardMaterial({ map: tex, alphaTest: 0.5, side: THREE.DoubleSide, roughness: 0.85, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.16 });
  const flags = new THREE.Mesh(mergeGeometries(parts), drifting(tank, m, 0.055, 5.3));
  for (const p of parts) p.dispose();
  flags.castShadow = flags.receiveShadow = true;
  flags.customDepthMaterial = new THREE.MeshDepthMaterial({ alphaMap: tex, alphaTest: 0.01 });
  tank.onEnd(() => flags.customDepthMaterial!.dispose());
  tank.root.add(flags);
}

// ───────────────────────────── the tower ─────────────────────────────

export interface Tower {
  /** Somebody has swum through: the bell rings. */
  ring(): void;
}

export function tower(tank: Tank, sign: string): Tower {
  const { mats, rng } = tank;
  const g = new THREE.Group();
  g.position.set(TOWER.x, 0, PLANE);
  g.rotation.y = 0.06;
  const b = new Build();
  const stone = mats.get('plaster', 1.8, { rimK: 0.16 });
  const brick = mats.get('stone', 1.2, { bump: 0.55, rimK: 0.14 });
  const reds = ['#d8694a', '#c9563a', '#e07a55', '#b94b34', '#cf6044'];
  const light = ['#f4e6c8', '#ead8b4', '#fbf0d8'];
  const [hx, hz] = [1.22, 0.95];

  // four legs of light stone, a little overgrown at the bottom
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) {
      for (let i = 0; i < 5; i++) {
        const w = i % 2 ? 0.44 : 0.52;
        const c = new THREE.Color(rng.pick(light)).lerp(new THREE.Color('#5f9a62'), i === 0 ? 0.55 : i === 1 ? 0.2 : 0);
        b.add(stone, box(w, 0.36, w, 0.07, 2), c.getStyle(), [sx * (hx - 0.24), 0.2 + i * 0.37, sz * (hz - 0.24)], [0, rng.range(-0.05, 0.05), 0]);
      }
    }
  }
  // arches between them
  for (const [r, along, off] of [[hx - 0.47, 'x', hz - 0.24], [hz - 0.47, 'z', hx - 0.24]] as const) {
    for (const side of [-1, 1]) {
      for (let i = 0; i < 9; i++) {
        const a = (i + 0.5) / 9 * PI;
        const at: V3 = along === 'x' ? [Math.cos(a) * (r + 0.14), 1.95 + Math.sin(a) * 0.5, side * off] : [side * off, 1.95 + Math.sin(a) * 0.5, Math.cos(a) * (r + 0.14)];
        const turn = Math.atan2(Math.sin(a) * (r + 0.14), Math.cos(a) * 0.5) - PI / 2;
        b.add(stone, box(0.3, 0.32, 0.46, 0.05, 2), rng.pick(light), at, along === 'x' ? [0, 0, turn] : [0, PI / 2, turn]);
      }
    }
  }
  b.add(stone, box(hx * 2 + 0.28, 0.2, hz * 2 + 0.28, 0.07), '#f6ead0', [0, 2.62, 0]);

  // the wall: every brick by hand
  const [rows, rowH] = [4, 0.34];
  for (let r = 0; r < rows; r++) {
    const y = 2.9 + r * rowH;
    for (const [half, depth, turned_] of [[hx, hz, false], [hz, hx, true]] as const) {
      const widths = r % 2 ? [0.5, 1, 1, 0.5] : [1, 1, 1];
      const unit = (half * 2) / 3;
      let x = -half;
      for (const w of widths) {
        const wide = w * unit;
        for (const s of [-1, 1]) {
          const at: V3 = turned_ ? [s * (depth - 0.1), y, x + wide / 2] : [x + wide / 2, y, s * (depth - 0.1)];
          b.add(brick, box(turned_ ? 0.3 : wide - 0.035, rowH - 0.035, turned_ ? wide - 0.035 : 0.3, 0.06, 2), rng.pick(reds), at, [0, rng.range(-0.02, 0.02), 0]);
        }
        x += wide;
      }
    }
  }
  b.add(stone, box(hx * 2 - 0.2, rows * rowH, hz * 2 - 0.2, 0.02), '#8a4a3a', [0, 2.72 + (rows * rowH) / 2, 0]);
  const top = 2.76 + rows * rowH;

  // the storey with the clock
  b.add(stone, box(hx * 2 + 0.3, 0.18, hz * 2 + 0.3, 0.07), '#f6ead0', [0, top, 0]);
  b.add(stone, box(hx * 2 + 0.04, 1.72, hz * 2 + 0.04, 0.1), fade('#e9d6b0', '#fbf1da', top, top + 1.8), [0, top + 0.93, 0]);
  b.add(stone, box(hx * 2 + 0.36, 0.2, hz * 2 + 0.36, 0.08), '#f6ead0', [0, top + 1.86, 0]);
  const face = new THREE.Vector3(0, top + 0.93, hz + 0.03);
  const gold = mats.get('gold');
  b.add(gold, ring(0.79, 0.075, 44, 10), '#ffca55', face.toArray() as V3);

  // the bell, under its own little roof
  const loft = top + 1.96;
  for (const sx of [-1, 1]) for (const sz of [-1, 1]) b.add(stone, cyl(0.1, 0.09, 0.78, 12), '#fbf1da', [sx * 0.72, loft + 0.39, sz * 0.62]);
  const copper = mats.get('plaster', 2.6, { tint: 0.7, bump: 0.1, rimK: 0.3 });
  const green: Paint = (_x, y, _z, out) => out.set('#4fb897').multiplyScalar(0.78 + 0.3 * smooth(y, loft + 0.8, loft + 2.6));
  b.add(stone, box(2.0, 0.14, 1.8, 0.05), '#f6ead0', [0, loft + 0.83, 0]);
  b.add(copper, new THREE.ConeGeometry(1.36, 1.0, 4, 5).rotateY(PI / 4), green, [0, loft + 1.38, 0], [0, 0, 0], [1, 1, 0.9]);
  b.add(copper, new THREE.ConeGeometry(0.42, 1.15, 8, 4), green, [0, loft + 2.05, 0]);
  b.add(gold, ball(0.13, 18, 14), '#ffca55', [0, loft + 2.68, 0]);
  // the seams, as on a real copper roof
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) b.add(copper, taper([[sx * 0.95, loft + 0.9, sz * 0.855], [sx * 0.47, loft + 1.4, sz * 0.43], [0, loft + 1.88, 0]], [0.055, 0.045, 0.03], 8, 10), '#7fdcb9');
    for (const [k, z] of [[0.32, 0.87], [0.66, 0.87]]) b.add(copper, taper([[sx * k, loft + 0.9, z], [sx * k * 0.55, loft + 1.34, z * 0.53], [sx * k * 0.2, loft + 1.68, z * 0.2]], [0.026, 0.024, 0.018], 6, 8), '#6fcba9');
  }
  shadows(b.into(g));

  // the sign over the gate
  const name = canvasTex(640, 128, (c, w, h) => {
    c.fillStyle = '#7a4a26';
    c.beginPath();
    c.roundRect(4, 4, w - 8, h - 8, 26);
    c.fill();
    c.strokeStyle = '#ffd98a';
    c.lineWidth = 8;
    c.beginPath();
    c.roundRect(14, 14, w - 28, h - 28, 18);
    c.stroke();
    c.fillStyle = '#fff3d6';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 74px ${FONT_FUN}`;
    const long = c.measureText(sign).width;
    if (long > w - 70) c.font = `700 ${Math.floor((74 * (w - 70)) / long)}px ${FONT_FUN}`;
    c.fillText(sign, w / 2, h / 2 + 5);
  });
  const board = new THREE.Mesh(new THREE.PlaneGeometry(2.1, 0.42), new THREE.MeshStandardMaterial({ map: name, transparent: true, roughness: 0.7, emissive: '#ffffff', emissiveMap: name, emissiveIntensity: 0.22 }));
  board.position.set(0, 2.66, hz + 0.26);
  board.rotation.z = -0.03;
  g.add(board);

  // the clock: it's right, whatever else happens tonight
  const dial = canvasTex(512, 512, (c) => {
    c.fillStyle = '#fffaf0';
    c.beginPath();
    c.arc(256, 256, 256, 0, 7);
    c.fill();
    c.fillStyle = '#23305c';
    for (let i = 0; i < 60; i++) {
      c.save();
      c.translate(256, 256);
      c.rotate((i / 60) * TAU);
      const big = i % 5 === 0;
      c.fillRect(big ? -7 : -2.5, -240, big ? 14 : 5, big ? 40 : 20);
      c.restore();
    }
    c.font = `700 74px ${FONT_FUN}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    for (const [n, x, y] of [[12, 256, 92], [3, 424, 260], [6, 256, 428], [9, 90, 260]] as const) c.fillText(String(n), x, y);
  });
  const front = new THREE.Mesh(new THREE.CircleGeometry(0.78, 44), new THREE.MeshStandardMaterial({ map: dial, roughness: 0.5, emissive: '#fff0cc', emissiveMap: dial, emissiveIntensity: 0.55 }));
  front.position.copy(face);
  const ink = new THREE.MeshStandardMaterial({ color: '#23305c', roughness: 0.4 });
  const hand = (l: number, w: number, z: number) => {
    const o = new THREE.Mesh(box(w, l, 0.03, 0.012, 2).translate(0, l / 2 - 0.09, 0), ink);
    o.position.set(0, 0, z);
    front.add(o);
    return o;
  };
  const [hours, minutes] = [hand(0.5, 0.1, 0.03), hand(0.72, 0.068, 0.05)];
  front.add(new THREE.Mesh(ball(0.06, 14, 10), ink));
  g.add(front);

  const bell = new THREE.Group();
  bell.position.set(0, loft + 0.76, 0);
  const bb = new Build();
  bb.add(gold, turned([[0.02, 0], [0.13, -0.03], [0.17, -0.16], [0.22, -0.34], [0.34, -0.48], [0.3, -0.5], [0, -0.46]], 26), '#ffc94a');
  bb.add(gold, ball(0.075, 12, 10), '#c8862a', [0, -0.52, 0]);
  shadows(bb.into(bell));
  g.add(bell);
  let swing = 0;
  let clock = -1;
  tank.onMove((dt, t) => {
    swing = Math.max(0, swing - dt * 0.42);
    bell.rotation.z = Math.sin(t * 6.2) * 0.62 * swing * swing + Math.sin(t * 0.7) * 0.025;
    // (once a second is quite enough)
    const s = Math.floor(t);
    if (s === clock) return;
    clock = s;
    const now = new Date();
    const m = now.getMinutes() + now.getSeconds() / 60;
    minutes.rotation.z = -(m / 60) * TAU;
    hours.rotation.z = -(((now.getHours() % 12) + m / 60) / 12) * TAU;
  });
  tank.root.add(g);
  return { ring: () => void (swing = 1) };
}

// ───────────────────────────── the cake ─────────────────────────────

/** A castle of kransekage: rings of marzipan with icing, waffle cones on the towers, and somebody is at home. */
export function castle(tank: Tank): void {
  const { mats } = tank;
  const g = new THREE.Group();
  g.position.set(9.1, sand(9.1, -4.4) - 0.12, -4.4);
  g.rotation.y = -0.24;
  const b = new Build();
  const dough = mats.get('plaster', 1.7, { bump: 0.42, tint: 0.6 });
  const icing = mats.get('gloss', 1, { wrap: 0.12 });
  const waffle = mats.get('sugar', 1.6, { bump: 0.9, tint: 0.3 });
  const cake = (cx: number, cz: number, R: number, r: number, n: number, tube: number, y0 = 0) => {
    for (let i = 0; i < n; i++) {
      const k = i / (n - 1);
      const q = R + (r - R) * k ** 0.92;
      const y = y0 + tube + i * tube * 1.62;
      const c = i % 2 ? '#e8b062' : '#d99d4c';
      b.add(dough, ring(q, tube, Math.round(20 + q * 14), 12), shaded(c, (_x, yy) => 0.84 + 0.26 * smooth(yy, y - tube, y + tube)), [cx, y, cz], [PI / 2, 0, 0]);
      // white zigzags, as at the baker's
      const turns = Math.max(9, Math.round(q * 13));
      const zig: V3[] = [];
      for (let j = 0; j <= turns * 2; j++) {
        const a = (j / (turns * 2)) * TAU + i;
        const up = j % 2 ? 0.62 : -0.5;
        zig.push([cx + Math.cos(a) * (q + tube * Math.cos(up)), y + Math.sin(up) * tube, cz + Math.sin(a) * (q + tube * Math.cos(up))]);
      }
      b.add(icing, taper(zig, [tube * 0.17, tube * 0.17], 5, turns * 6), '#fffdf6');
    }
    return y0 + tube + (n - 1) * tube * 1.62 + tube;
  };
  const top = cake(0, 0, 2.0, 0.24, 12, 0.29);
  const left = cake(-2.5, 0.5, 0.62, 0.52, 5, 0.22);
  const right = cake(2.3, 0.7, 0.56, 0.48, 4, 0.22);
  for (const [x, z, y, r, h] of [[-2.5, 0.5, left, 0.82, 1.5], [2.3, 0.7, right, 0.76, 1.35]]) {
    b.add(waffle, new THREE.ConeGeometry(r, h, 22, 8), shaded('#e0a050', (px, py, pz) => (Math.sin((Math.atan2(pz - z, px - x) * 3 + py * 4) * 2) * Math.sin((Math.atan2(pz - z, px - x) * 3 - py * 4) * 2) > 0 ? 1.05 : 0.82)), [x, y + h / 2 - 0.05, z]);
    b.add(icing, ring(r * 0.92, 0.09, 26, 8), '#ff8fb8', [x, y, z], [PI / 2, 0, 0]);
  }
  // the gate and two windows, with light in them
  const warm = mats.get('glow');
  const door = (x: number, y: number, z: number, w: number, h: number, turn: number) => {
    const arch = (s: THREE.Shape, k: number) => {
      s.moveTo(-w * k, 0);
      s.lineTo(w * k, 0);
      s.lineTo(w * k, h * 0.55);
      s.absarc(0, h * 0.55, w * k, 0, PI, false);
      s.closePath();
    };
    b.add(icing, plate((s) => arch(s, 1.24), 0.3, 0.05), '#6b3a1f', [x, y, z], [0, turn, 0]);
    b.add(warm, plate((s) => arch(s, 0.92), 0.05, 0), (_x, yy, _z, out) => void out.set('#ffb14a').multiplyScalar(0.7 + 0.8 * (1 - smooth(yy, y, y + h))), [x + Math.sin(turn) * 0.19, y + 0.02, z + Math.cos(turn) * 0.19], [0, turn, 0]);
  };
  door(0, 0.02, 2.16, 0.55, 1.5, 0);
  door(-0.8, 2.05, 1.42, 0.24, 0.62, -0.5);
  door(0.72, 2.7, 1.22, 0.22, 0.56, 0.5);
  // the highest tower has a waffle for a roof as well
  b.add(waffle, new THREE.ConeGeometry(0.66, 1.25, 22, 8), shaded('#e0a050', (px, py, pz) => (Math.sin((Math.atan2(pz, px) * 3 + py * 4) * 2) * Math.sin((Math.atan2(pz, px) * 3 - py * 4) * 2) > 0 ? 1.05 : 0.82)), [0, top + 0.5, 0]);
  b.add(icing, ring(0.6, 0.085, 26, 8), '#ff8fb8', [0, top - 0.09, 0], [PI / 2, 0, 0]);
  shadows(b.into(g));

  // the little paper flags that belong on such a cake
  const flags = new Build();
  const cloth = drifting(tank, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.8 }), 0.004);
  const wood = mats.get('matte');
  const [red, white] = [new THREE.Color('#e0263c'), new THREE.Color('#ffffff')];
  for (const [a, y, s] of [[0.55, 1.5, 1], [-0.75, 2.6, 0.95], [0.4, 3.9, 0.9], [-1.5, 1.1, 1], [1.5, 1.6, 1], [-0.35, 4.8, 0.8]]) {
    const r = 2.0 + (0.24 - 2.0) * ((y - 0.29) / 5.2) ** 0.92 + 0.2;
    const [x, z] = [Math.sin(a) * r, Math.cos(a) * r];
    flags.add(wood, cyl(0.018, 0.018, 1.0 * s, 6), '#f3dcae', [x + Math.sin(a) * 0.2, y + 0.42 * s, z + Math.cos(a) * 0.2], [0.35 * Math.cos(a), 0, -0.35 * Math.sin(a)]);
    const w = 0.62 * s;
    const h = 0.42 * s;
    const [fx, fy, fz] = [x + Math.sin(a) * 0.36 + w / 2, y + 0.7 * s, z + Math.cos(a) * 0.36];
    flags.add(cloth, new THREE.PlaneGeometry(w, h, 21, 14), (px, py, _pz, out) => {
      const [u, v] = [(px - fx) / w + 0.5, (py - fy) / h + 0.5];
      out.copy(Math.abs(u - 0.36) < 0.07 || Math.abs(v - 0.5) < 0.1 ? white : red);
    }, [fx, fy, fz]);
  }
  // … and a pennant at the very top, as on any castle
  flags.add(wood, cyl(0.026, 0.02, 1.15, 8), '#f3dcae', [0, top + 1.5, 0]);
  const tip: number[] = [];
  for (let i = 0; i < 8; i++) {
    const [u0, u1] = [i / 8, (i + 1) / 8];
    const at = (u: number, v: number) => tip.push(0.03 + u * 1.05, top + 1.76 + v * 0.29 * (1 - u), 0);
    at(u0, -1), at(u1, -1), at(u1, 1), at(u0, -1), at(u1, 1), at(u0, 1);
  }
  const pennant = new THREE.BufferGeometry();
  pennant.setAttribute('position', new THREE.Float32BufferAttribute(tip, 3));
  pennant.computeVertexNormals();
  flags.add(cloth, pennant, '#ff3f7f');
  shadows(flags.into(g));
  tank.root.add(g);
  const lamp = new THREE.PointLight('#ff9d4d', 1, 7, 1.8);
  lamp.position.set(8.65, 1.7, -0.9);
  tank.lights.push({ o: lamp, day: 10, night: 24 });
  tank.root.add(lamp);
}
const smooth = (x: number, a: number, b: number): number => THREE.MathUtils.smoothstep(x, a, b);

// ───────────────────────────── the bottle ─────────────────────────────

export interface Bottle {
  /** The cork, for as long as it's in. */
  cork: THREE.Object3D;
  /** A push: it rocks a little. */
  knock(k: number): void;
}

/** Somebody's champagne, stuck in the sand. The cork is still in. */
export function bottle(tank: Tank, label: [string, string]): Bottle {
  const { mats } = tank;
  const g = new THREE.Group();
  const s = 3.35;
  const foot = MOUTH.clone().addScaledVector(BOTTLE_UP, -1.5 * s);
  g.position.copy(foot);
  g.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), BOTTLE_UP);
  const inner = new THREE.Group();
  inner.scale.setScalar(s);
  g.add(inner);
  const b = new Build();
  const glass = mats.get('gloss', 1, { rimK: 0.5, wrap: 0.1 });
  b.add(glass, turned([[0, 0], [0.2, 0.02], [0.24, 0.1], [0.242, 0.62], [0.205, 0.82], [0.108, 1.02], [0.088, 1.24], [0.088, 1.3]], 44), (_x, y, _z, out) => out.set('#17603a').multiplyScalar(0.75 + 0.55 * smooth(y, 0.1, 1.2)));
  const gold = mats.get('gold');
  b.add(gold, turned([[0.116, 0.98], [0.108, 1.08], [0.098, 1.3], [0.108, 1.34], [0.1, 1.42]], 34), '#ffcf5a');
  shadows(b.into(inner));
  // the label goes halfway round
  const paper = canvasTex(768, 384, (c, w, h) => {
    c.fillStyle = '#fff6df';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#c9973a';
    c.lineWidth = 10;
    c.strokeRect(18, 18, w - 36, h - 36);
    c.lineWidth = 3;
    c.strokeRect(34, 34, w - 68, h - 68);
    c.textAlign = 'center';
    c.fillStyle = '#b0243c';
    c.font = `700 92px ${FONT_FUN}`;
    c.fillText(label[0], w / 2, 158, w - 110);
    c.fillStyle = '#23305c';
    c.font = `700 118px ${FONT_FUN}`;
    c.fillText(label[1], w / 2, 296, w - 110);
  });
  const wrap = new THREE.Mesh(new THREE.CylinderGeometry(0.2445, 0.2455, 0.36, 34, 1, true, -1.35, 2.7), new THREE.MeshStandardMaterial({ map: paper, roughness: 0.75 }));
  wrap.position.y = 0.4;
  wrap.rotation.y = 0.12;
  wrap.receiveShadow = true;
  inner.add(wrap);
  const cork = new THREE.Group();
  const c = new Build();
  c.add(mats.get('sand', 1.4, { bump: 0.7 }), turned([[0, 1.36], [0.075, 1.36], [0.078, 1.47], [0.12, 1.5], [0.125, 1.58], [0.09, 1.63], [0, 1.64]], 26), '#d9a566');
  shadows(c.into(cork));
  inner.add(cork);
  tank.root.add(g);
  // the sand has already begun to cover it
  let rock = 0;
  let v = 0;
  tank.onMove((dt) => {
    const h = Math.min(dt, 0.033);
    v += (-rock * 60 - v * 3.4) * h;
    rock += v * h;
    inner.rotation.z = rock;
  });
  return { cork, knock: (k) => void (v += k) };
}

// ───────────────────────────── what grows and lies about ─────────────────────────────

/** One plant: long blades with wavy edges, 1 unit high. */
function kelp(tank: Tank, blades: number): THREE.BufferGeometry {
  const { rng } = tank;
  const parts: THREE.BufferGeometry[] = [];
  for (let k = 0; k < blades; k++) {
    const n = 22;
    const tall = k === 0 ? 1 : rng.range(0.55, 0.96);
    const a = rng.range(0, TAU);
    const out = k === 0 ? 0 : rng.range(0.03, 0.1);
    const wide = rng.range(0.026, 0.04);
    const pos: number[] = [];
    const col: number[] = [];
    const idx: number[] = [];
    const c = new THREE.Color();
    const [lo, hi] = [new THREE.Color('#1c5a34'), new THREE.Color(rng.pick(['#7fbf3f', '#a0c94a', '#5fae52']))];
    for (let i = 0; i <= n; i++) {
      const t = i / n;
      const turn = a + t * 2.2 + Math.sin(t * 9 + k) * 0.25;
      const w = wide * Math.sin(Math.min(1, t * 6 + 0.25) * PI * 0.5) * (1 - t ** 5) * (1 + 0.24 * Math.sin(t * 60 + k * 2));
      const x = Math.cos(a) * out * (0.4 + t * 1.8) + Math.sin(t * 7 + k * 1.3) * 0.012;
      const z = Math.sin(a) * out * (0.4 + t * 1.8) + Math.cos(t * 6 + k) * 0.012;
      for (const s of [-1, 0, 1]) {
        pos.push(x + Math.cos(turn) * w * s, t * tall, z + Math.sin(turn) * w * s + (s ? 0 : 0.004));
        c.copy(lo).lerp(hi, t ** 0.8).multiplyScalar(s ? 1 : 0.78);
        col.push(c.r, c.g, c.b);
      }
      if (i < n) for (const q of [0, 1]) idx.push(i * 3 + q, i * 3 + q + 1, i * 3 + q + 3, i * 3 + q + 1, i * 3 + q + 4, i * 3 + q + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    parts.push(g);
  }
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  return g;
}

/** A tree of coral, about 1 high. */
function coral(b: Build, m: THREE.Material, tank: Tank, at: V3, size: number, color: string): void {
  const { rng } = tank;
  const c = new THREE.Color(color);
  const grow = (p: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, deep: number) => {
    const q = p.clone().addScaledVector(dir, len);
    const mid = p.clone().lerp(q, 0.5).add(new THREE.Vector3(rng.range(-0.05, 0.05), 0, rng.range(-0.05, 0.05)));
    b.add(m, taper([p.toArray() as V3, mid.toArray() as V3, q.toArray() as V3], [r, r * 0.86, deep ? r * 0.74 : r * 0.62], 8, 6), (_x, y, _z, out) => out.copy(c).multiplyScalar(0.62 + 0.62 * smooth(y, at[1], at[1] + size)));
    if (!deep) {
      b.add(m, ball(r * 0.8, 8, 6), (_x, _y, _z, out) => out.copy(c).lerp(new THREE.Color('#ffffff'), 0.55), q.toArray() as V3);
      return;
    }
    const n = rng.int(2, 3);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU + rng.range(-0.6, 0.6);
      const d = dir.clone().add(new THREE.Vector3(Math.cos(a), rng.range(-0.1, 0.3), Math.sin(a) * 0.6).multiplyScalar(0.72)).normalize();
      grow(q, d, len * rng.range(0.66, 0.86), r * 0.74, deep - 1);
    }
  };
  grow(new THREE.Vector3(...at), new THREE.Vector3(rng.range(-0.1, 0.1), 1, 0.05).normalize(), size * 0.36, size * 0.075, 3);
}

/** Rocks, corals, shells and plants: everything that isn't about New Year. */
export function garden(tank: Tank): void {
  const { mats, rng, root } = tank;
  const b = new Build();
  const rock = mats.get('stone', 1.6, { bump: 0.9 });
  const soft = mats.get('wax', 1, { rimK: 0.4 });
  const mossy = (tone: string): Paint => {
    const [a, m] = [new THREE.Color(tone), new THREE.Color('#5c9a6a')];
    return (_x, y, _z, out) => out.copy(a).lerp(m, 0.6 * smooth(y, 0.4, 1.7));
  };
  const rocks: [x: number, z: number, w: number, h: number, d: number][] = [
    [-12.2, -3.2, 2.0, 1.7, 1.5], [-10.4, -5.2, 1.5, 1.05, 1.3], [-14.2, -1.6, 1.7, 2.4, 1.5], [-6.2, -5.6, 1.2, 0.7, 1.0],
    [12.6, -3.4, 1.9, 1.5, 1.5], [14.4, -1.2, 1.6, 2.2, 1.4], [5.9, -6.4, 1.3, 0.8, 1.1], [11.3, -1.0, 0.8, 0.5, 0.7], [-3.6, -7.6, 1.7, 0.9, 1.2], [1.6, -8.6, 2.2, 1.0, 1.4],
  ];
  for (const [x, z, w, h, d] of rocks) b.add(rock, boulder(rng, 4, 1, 1), mossy(rng.pick(['#8c93a8', '#7f879c', '#9a94a0'])), [x, sand(x, z) + h * 0.25, z], [0, rng.range(0, 6), 0], [w, h, d]);
  coral(b, soft, tank, [-11.6, sand(-11.6, -2.0) + 0.7, -1.7], 2.3, '#ff6a8a');
  coral(b, soft, tank, [-10.0, sand(-10, -4.4) + 0.6, -4.3], 1.7, '#ffa24a');
  coral(b, soft, tank, [12.0, sand(12, -2.2) + 0.7, -2.0], 2.2, '#c98bff');
  coral(b, soft, tank, [-5.7, sand(-5.7, -5) + 0.3, -5.0], 1.35, '#ff7fb2');
  coral(b, soft, tank, [6.1, sand(6.1, -5.8) + 0.4, -5.7], 1.5, '#ffb04a');
  // sponges: fat tubes
  for (const [x, z, k, color] of [[-13.0, -0.9, 1, '#ffb93e'], [11.0, -5.0, 1.1, '#ff8a5c'], [2.6, -7.9, 0.8, '#b78cff']] as const) {
    for (let i = 0; i < 5; i++) {
      const [dx, dz, h] = [rng.range(-0.5, 0.5) * k, rng.range(-0.4, 0.4) * k, rng.range(0.7, 1.7) * k];
      const r = 0.2 * k;
      b.add(soft, turned([[r * 0.8, 0], [r * 1.0, h * 0.5], [r * 1.25, h * 0.94], [r * 1.12, h], [r * 0.82, h * 0.96], [r * 0.7, h * 0.6]], 18), shaded(color, (_x, y) => 0.6 + 0.5 * smooth(y, 0, 1.6)), [x + dx, sand(x, z), z + dz], [rng.range(-0.15, 0.15), 0, rng.range(-0.18, 0.18)]);
    }
  }
  // shells and starfish on the sand
  const shell = mats.get('gloss', 1, { wrap: 0.1 });
  for (let i = 0; i < 11; i++) {
    const [x, z] = [rng.range(-6.6, 7), rng.range(-2.3, 0.2)];
    if (i % 3 === 0) b.add(soft, starfish(), rng.pick(['#ff8f3f', '#ff6f8f', '#ffc24a']), [x, sand(x, z) + 0.02, z], [0, rng.range(0, 6), 0], rng.range(0.22, 0.36));
    else b.add(shell, turned([[0, 0], [0.5, 0.05], [0.44, 0.2], [0.2, 0.36], [0, 0.4]], 18), shaded(rng.pick(['#ffe3d0', '#ffd0c0', '#f6e9ff']), (px, _y, pz) => 0.82 + 0.2 * Math.cos(Math.atan2(pz - z, px - x) * 14)), [x, sand(x, z) - 0.02, z], [rng.range(-0.3, 0.3), 0, rng.range(-0.3, 0.3)], rng.range(0.24, 0.42));
  }
  shadows(b.into(root));

  // the forest: thick at the sides, thin at the back, and one single plant the cod is fond of
  const m = drifting(tank, new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.6, emissive: '#2c6b2a', emissiveIntensity: 0.16 }), 0.06);
  const places: [x: number, z: number, h: number][] = [[THIN.x, THIN.z, 8.6]];
  for (let i = 0; i < 10; i++) places.push([rng.range(-16.5, -10.8), rng.range(-7, 0.6), rng.range(5, 11)]);
  for (let i = 0; i < 10; i++) places.push([rng.range(11, 16.5), rng.range(-7, 0.6), rng.range(5, 11)]);
  for (let i = 0; i < 12; i++) places.push([rng.range(-13, 13), rng.range(-14, -8.5), rng.range(3, 8)]);
  for (let i = 0; i < 6; i++) places.push([rng.pick([-1, 1]) * rng.range(5.6, 7.4), rng.range(-7.4, -5), rng.range(2, 4)]);
  const im = new THREE.InstancedMesh(kelp(tank, 6), m, places.length);
  const o = new THREE.Object3D();
  places.forEach(([x, z, h], i) => {
    o.position.set(x, sand(x, z) - 0.1, z);
    o.rotation.y = rng.range(0, TAU);
    o.scale.set(Math.max(3.4, h * 0.72), h, Math.max(3.4, h * 0.72));
    o.updateMatrix();
    im.setMatrixAt(i, o.matrix);
  });
  im.frustumCulled = false;
  im.castShadow = true;
  im.customDepthMaterial = drifting(tank, new THREE.MeshDepthMaterial({ side: THREE.DoubleSide }), 0.06);
  tank.onEnd(() => im.customDepthMaterial!.dispose());
  root.add(im);

  // anemones, with their arms out
  const arms: THREE.Matrix4[] = [];
  const tones: THREE.Color[] = [];
  const base = new Build();
  for (const [x, z, r, color] of [[-4.5, -1.9, 0.34, '#ff86b4'], [5.75, -1.75, 0.38, '#8ff0c8'], [9.9, -1.9, 0.4, '#ffa0d0'], [-10.4, -1.9, 0.42, '#a9c4ff']] as const) {
    const y = sand(x, z);
    base.add(soft, turned([[r * 0.95, -0.1], [r * 0.8, 0.22], [r * 0.98, 0.4], [r * 0.7, 0.46], [0, 0.42]], 20), shaded(color, () => 0.55), [x, y, z]);
    for (let i = 0; i < 30; i++) {
      const k = Math.sqrt((i + 0.5) / 30);
      const a = i * 2.39996;
      o.position.set(x + Math.cos(a) * r * k * 0.86, y + 0.4, z + Math.sin(a) * r * k * 0.86);
      o.rotation.set(Math.sin(a) * k * 0.85, 0, -Math.cos(a) * k * 0.85);
      o.scale.setScalar(rng.range(0.8, 1.15) * (r / 0.38));
      o.updateMatrix();
      arms.push(o.matrix.clone());
      tones.push(new THREE.Color(color).multiplyScalar(rng.range(0.85, 1.15)));
    }
  }
  shadows(base.into(root));
  const arm = pill(0.045, 0.5, 8).translate(0, 0.27, 0);
  const am = new THREE.InstancedMesh(arm, drifting(tank, new THREE.MeshStandardMaterial({ roughness: 0.5, emissive: '#ffffff', emissiveIntensity: 0.04 }), 0.16), arms.length);
  arms.forEach((q, i) => {
    am.setMatrixAt(i, q);
    am.setColorAt(i, tones[i]);
  });
  am.frustumCulled = false;
  am.receiveShadow = true;
  root.add(am);
}

/** The thin plant that somebody thinks is a good place to hide. */
export const THIN = { x: 6.3, z: -0.4 };

/** An upside down ice cream cone, a cork, a cherry … whatever sinks. Used by the crumbs. */
export function sweets(tank: Tank): THREE.Group[] {
  const { mats } = tank;
  const [dough, icing, matte] = [mats.get('sand', 2, { bump: 0.5 }), mats.get('gloss', 1, { wrap: 0.14 }), mats.get('matte', 1, { wrap: 0.1 })];
  const make = (fn: (b: Build) => void): THREE.Group => {
    const g = new THREE.Group();
    const b = new Build();
    fn(b);
    shadows(b.into(g));
    return g;
  };
  return [
    // a piece of kransekage
    make((b) => {
      b.add(dough, box(0.62, 0.24, 0.3, 0.1), '#e0a352');
      const zig: V3[] = [];
      for (let i = 0; i <= 10; i++) zig.push([-0.26 + i * 0.052, 0.13, i % 2 ? 0.09 : -0.09]);
      b.add(icing, taper(zig, [0.028, 0.028], 5, 40), '#fffdf6');
      b.add(icing, box(0.16, 0.26, 0.32, 0.05), '#5a2f18', [0.27, -0.005, 0]);
    }),
    // a slice of layer cake
    make((b) => {
      const wedge = (h: number) => plate((s) => { s.moveTo(-0.34, 0); s.lineTo(0.3, -0.24); s.absarc(0.3, 0, 0.24, -PI / 2, PI / 2, false); s.closePath(); }, h, 0.02);
      for (const [y, h, c] of [[-0.16, 0.12, '#f3cf8a'], [-0.06, 0.07, '#ff7f9c'], [0.05, 0.12, '#f3cf8a'], [0.17, 0.09, '#fffaf0']] as const) b.add(matte, wedge(h), c, [0, y, 0], [PI / 2, 0, 0]);
      b.add(icing, ball(0.09, 16, 12), '#e0203a', [0.16, 0.3, 0]);
    }),
    // a strawberry
    make((b) => {
      b.add(icing, turned([[0, -0.3], [0.1, -0.24], [0.22, -0.02], [0.24, 0.12], [0.15, 0.24], [0, 0.26]], 20), shaded('#f0223f', (x, y, z) => (Math.sin(Math.atan2(z, x) * 7 + Math.floor(y * 12) * 1.6) * Math.sin(y * 38) > 0.72 ? 1.9 : 1)));
      for (let i = 0; i < 6; i++) b.add(matte, cone(0.05, 0.2, 5), '#48b04a', [Math.cos(i * 1.047) * 0.1, 0.27, Math.sin(i * 1.047) * 0.1], [Math.sin(i * 1.047) * 1.2, 0, -Math.cos(i * 1.047) * 1.2]);
    }),
    // a macaron
    make((b) => {
      for (const s of [-1, 1]) b.add(matte, turned([[0, 0.17], [0.16, 0.16], [0.27, 0.08], [0.28, 0.02], [0, 0.02]], 26), '#8fe0b8', [0, s * 0.03, 0], [s < 0 ? PI : 0, 0, 0]);
      b.add(icing, cyl(0.25, 0.25, 0.09, 26), '#fff4e0');
    }),
  ];
}
