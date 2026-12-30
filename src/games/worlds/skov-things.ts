import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { ball, cone, cyl, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { Rng } from '../kit.ts';
import { flame, flameClock } from './fire.ts';
import { battery, bomb, curl, flag, inside, lean, made, mirrors, rockets, type Place } from './fest.ts';
import { box, fade, stripes, type Ctx, type Hero } from './kit.ts';
import { guestAt } from './skov-folk.ts';
import { lantern, sign } from './skov-house.ts';
import { Grove, stuff, type Part } from './skov-set.ts';
import { SNOW, fuse, lampFlicker, lumpGeo, pebble, white, type Piece } from './skov-snow.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Things in the snow: the campfire with bread on sticks, lanterns made of
//  snowballs and of paper, a kransekage on a stump, toadstools, a sledge full of
//  fireworks, a rocket that is about to be let off, tracks, and the pond that
//  mirrors the northern lights.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** What fest.ts builds, made of what everything else in the forest is made of. (Nothing shines much in this cold, and it's one material less to draw.) */
const party = (p: Part): Place => {
  const of = { matte: stuff.matte, gloss: stuff.matte, cloth: stuff.cloth, gold: stuff.metal, metal: stuff.metal, wood: stuff.wood, cake: stuff.matte, glow: stuff.glow };
  return made(p.mats, (f) => of[f](p.mats), (mat, geo, paint, pos, rot, scale) => void p.add(mat, geo, paint, pos, rot, scale));
};

// ───────────────────────────── the campfire ─────────────────────────────

/** How strongly the campfire lights what isn't snow. */
const FIRE = 9;

/** Glowing specks that whirl up from a fire. */
function sparks(n: number, rng: Rng, time: { value: number }): THREE.Mesh {
  const q = new THREE.PlaneGeometry(1, 1);
  const g = new THREE.InstancedBufferGeometry();
  g.index = q.index;
  g.setAttribute('position', q.attributes.position);
  const seed = new Float32Array(n * 4);
  for (let i = 0; i < seed.length; i++) seed[i] = rng.next();
  g.setAttribute('seed', new THREE.InstancedBufferAttribute(seed, 4));
  g.instanceCount = n;
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: time },
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uTime; varying vec2 vQ; varying vec3 vC;
        void main() {
          float life = 1.6 + seed.x * 2.4;
          float k = fract(uTime / life + seed.y);
          float turn = floor(uTime / life + seed.y) + seed.z * 9.0;
          float a = turn * 2.4 + k * (3.0 + seed.w * 4.0);
          float r = (0.25 + 0.9 * k) * (0.4 + fract(turn * 0.37) * 0.9);
          vec3 p = vec3(cos(a) * r + k * k * 1.6, 0.6 + k * (3.5 + 5.0 * seed.w), sin(a) * r);
          vec4 mv = modelViewMatrix * vec4(p, 1.0);
          float s = 0.05 + 0.05 * seed.x;
          float px = -mv.z / projectionMatrix[1][1] / 360.0;
          float w = max(s, px * 1.2);
          vC = mix(vec3(1.0, 0.75, 0.3), vec3(1.0, 0.25, 0.04), k) * 3.4 * (1.0 - k) * smoothstep(0.0, 0.06, k) * min(1.0, s * s / (w * w) * 2.0) * (0.6 + 0.4 * sin(uTime * 20.0 + seed.z * 60.0));
          vQ = position.xy * 2.0;
          mv.xy += position.xy * w * 2.0;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vQ; varying vec3 vC;
        void main() { gl_FragColor = vec4(vC * (1.0 - smoothstep(0.2, 1.0, length(vQ))), 1.0); }`,
    }),
  );
  m.frustumCulled = false;
  m.userData.noShadow = true;
  m.renderOrder = 5;
  return m;
}

/** Dough wound around the end of a stick, from a to b. `burnt` = somebody was telling a story. */
function breadStick(p: Part, a: V3, b: V3, burnt = false): void {
  const wood = stuff.wood(p.mats);
  p.add(wood, taper([a, [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2 + 0.06, (a[2] + b[2]) / 2], b], [0.055, 0.05, 0.035], 7, 6), '#9a7650');
  const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const L = d.length();
  d.divideScalar(L);
  const s = V(0, 1, 0).cross(d).normalize();
  const n = d.clone().cross(s);
  const pts: V3[] = [];
  for (let i = 0; i <= 30; i++) {
    const t = i / 30;
    const w = t * Math.PI * 2 * 4;
    const q = V(...b).addScaledVector(d, -0.08 - (1 - t) * 0.95).addScaledVector(s, Math.cos(w) * 0.085).addScaledVector(n, Math.sin(w) * 0.085);
    pts.push([q.x, q.y, q.z]);
  }
  p.add(stuff.matte(p.mats), taper(pts, [0.06, 0.1, 0.1, 0.1, 0.05], 7, 60), burnt ? '#2a1a16' : (x, y, z, out) => out.set('#eec583').lerp(BROWN, 0.5 + 0.5 * Math.sin(x * 9 + z * 7 + y * 5)));
}
const BROWN = new THREE.Color('#b8702e');

/** Fire in a ring of stones, benches of logs, a pot of cocoa, and bread on sticks. Open towards +z. */
export function campfire(ctx: Ctx, h: Hero): void {
  const { mats, rng } = ctx;
  const grove = Grove.of(mats);
  const p = grove.part(ctx, h);
  const s = p.scale;
  const matte = stuff.matte(mats);
  const cloth = stuff.cloth(mats);
  // the fire has melted its way down to the ground
  p.add(matte, turned([[2.75, -0.2], [2.2, 0.05], [1.6, 0.09], [0.01, 0.1]], 34), fade('#6b5547', '#33261f', -0.05, 0.09));
  for (let i = 0; i < 13; i++) {
    const a = (i / 13) * Math.PI * 2 + rng.range(-0.08, 0.08);
    p.add(matte, pebble(rng, 0.78), fade('#4a434c', rng.pick(['#8b8792', '#77737f', '#9a95a0']), 0, 0.4), [Math.sin(a) * 1.95, 0.2, Math.cos(a) * 1.95], [0, a, 0], rng.range(0.36, 0.52));
  }
  const char = ['#6a4a36', '#54382a', '#7a5a42'];
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    p.log([Math.sin(a) * 1.35, 0.1, Math.cos(a) * 1.35], [Math.sin(a + 0.4) * -0.12, 1.75, Math.cos(a + 0.4) * -0.12], 0.17, char[i % 3]);
  }
  p.log([-1.1, 0.22, 0.4], [1.0, 0.25, -0.5], 0.2, char[1]);
  p.log([-0.7, 0.24, -0.8], [0.8, 0.26, 0.8], 0.18, char[0]);
  const glow = stuff.glow(mats);
  for (let i = 0; i < 26; i++) {
    const a = rng.range(0, 6.28);
    const d = Math.sqrt(rng.next()) * 1.25;
    p.add(glow, ball(1, 7, 5), rng.pick(['#ff6a1c', '#ff9a3a', '#d93a10', '#ffbf5a']), [Math.sin(a) * d, 0.16 + (1.2 - d) * 0.14, Math.cos(a) * d], [0, 0, 0], rng.range(0.09, 0.2));
  }
  const time = { value: 0 };
  for (const [x, y, z, w, hh, pow] of [[0, 0.25, 0, 3.0, 3.9, 1.35], [0.45, 0.25, 0.4, 1.9, 2.6, 1.6], [-0.5, 0.25, 0.25, 1.7, 2.2, 1.6]]) {
    const f = flame(w * s, hh * s, { power: pow, hot: '#ffdf8a', cool: '#ff4a08' });
    f.position.copy(p.where(x, y, z));
    ctx.add(f);
  }
  const sp = sparks(34, rng, time);
  sp.position.copy(p.where(0, 0, 0));
  sp.scale.setScalar(s);
  ctx.add(sp);
  // around a court it has to reach Børge without burning out the snow beside it: high up, and it fades slowly
  const [fire, decay, up] = ctx.stage ? [FIRE * s, 0.85, 4.2] : [9 * s, 1.6, 3];
  const l = new THREE.PointLight('#ff9c4a', fire, 60 * s, decay);
  l.position.copy(p.where(0, up, 0.6));
  ctx.light(l);
  p.lamp([0, 2.4, 0], { power: ctx.stage ? 2.6 : 3.6 });
  grove.halos.push({ at: p.where(0, 1.6, 0), color: new THREE.Color('#ff8030'), size: 11 * s, power: 0.26, flicker: 1 });
  ctx.animate((_dt, t) => {
    flameClock(t);
    time.value = t;
    l.intensity = fire * (0.87 + 0.05 * Math.sin(t * 4.6) + 0.03 * Math.sin(t * 8.7 + 1) + 0.05 * Math.sin(t * 2.7)) * lampFlicker.value;
  });

  // three logs under a pot
  for (const a of [0.5, 2.6, 4.7]) p.log([Math.sin(a) * 2.6, -0.1, Math.cos(a) * 2.6], [-Math.sin(a) * 0.3, 5.0, -Math.cos(a) * 0.3], 0.1, '#a3815c');
  p.add(matte, cyl(0.025, 0.025, 1.5, 5), '#17131a', [0, 3.85, 0]);
  const copper = stuff.metal(mats);
  p.add(copper, turned([[0.01, 2.0], [0.5, 2.03], [0.74, 2.25], [0.78, 2.6], [0.68, 2.85], [0.72, 2.92], [0.66, 2.92], [0.6, 2.8], [0.01, 2.76]], 24), '#d98648');
  p.add(stuff.gloss(mats), cyl(0.6, 0.6, 0.04, 20), '#6a3a1e', [0, 2.8, 0]);
  for (let i = 0; i < 6; i++) p.add(matte, box(0.15, 0.12, 0.15, 0.04, 1), i % 2 ? '#ffc9dc' : '#fff8ec', [Math.sin(i * 1.9) * 0.36, 2.84, Math.cos(i * 1.9) * 0.36], [0, i, 0.1]);
  p.add(copper, ring(0.7, 0.03, 20, 6), '#d98648', [0, 2.95, 0], [0, 0.4, 0]);
  p.smoke([0, 3.0, 0], { rise: 4.5, size: 1.9, life: 4.2, n: 8, thick: 0.42, color: '#c9b9c4' });

  // benches, with snow on them where nobody sits
  const seats: [number, number][] = [[1.75, 4.6], [Math.PI, 4.75], [-1.75, 4.6]];
  const lift: number[] = [];
  for (const [i, [a, d]] of seats.entries()) {
    const [x, z] = [Math.sin(a) * d, Math.cos(a) * d];
    const [tx, tz] = [Math.cos(a), -Math.sin(a)];
    // they lie as the land does
    p.at();
    const ends = [-1, 1].map((e) => p.lie(ctx, x + tx * 2.1 * e, z + tz * 2.1 * e) - (ctx.stage ? 0 : 0.08));
    const at = (e: number) => ends[0] + ((e + 1) / 2) * (ends[1] - ends[0]);
    lift.push(at(0));
    p.log([x - tx * 2.35, 0.42 + at(-1.1), z - tz * 2.35], [x + tx * 2.35, 0.46 + at(1.1), z + tz * 2.35], 0.58, ['#a88a6c', '#8f7258', '#b39474'][i]);
    for (const e of [-1, 1]) p.snow([x + tx * 1.5 * e, 0.92 + at(e * 0.7), z + tz * 1.5 * e], 0.82, 0.32, 0.46, { rot: [0, a, 0], square: 2.8 });
    if (ctx.stage) p.heap(x + Math.sin(a) * 0.6, z + Math.cos(a) * 0.6, 2.4, 0.42);
    else for (const e of [-1.7, 0, 1.7]) p.heap(x + tx * e + Math.sin(a) * 0.5, z + tz * e + Math.cos(a) * 0.5, 1.7, 0.42);
  }
  p.at([0, lift[2], 0]);
  // a blanket, and two who are waiting for the bread
  p.add(cloth, box(1.5, 0.12, 1.05, 0.05), stripes(['#c2468a', '#f4ecd0', '#3a5fc0'], 0.22, 'z'), [Math.sin(-1.75) * 4.55, 1.03, Math.cos(-1.75) * 4.55], [0, -1.75, 0]);
  guestAt(p, [Math.sin(-1.75) * 4.35, 1.1, Math.cos(-1.75) * 4.35], -1.75 + Math.PI, 0.9, { sits: true, arms: 'hold', coat: '#c2468a', hat: ['#ffd23f', '#4a72e0'] });
  p.at([0, lift[0], 0]);
  guestAt(p, [Math.sin(1.75) * 4.45, 1.02, Math.cos(1.75) * 4.45], 1.75 + Math.PI, 1.0, { sits: true, arms: 'hold', coat: '#2a8f98', hat: ['#fff3dc', '#e8509a'], fur: '#8a4a28' });
  p.at();
  breadStick(p, [3.95, 1.55 + lift[0], -0.75], [1.35, 2.0, -0.2]);
  breadStick(p, [-3.85, 1.55 + lift[2], -0.7], [-1.3, 1.85, -0.15]);
  breadStick(p, [1.5, 0, 3.0], [0.5, 1.95, 1.15]);
  breadStick(p, [-1.2, 0, 3.15], [-0.35, 1.7, 1.2], true);
  p.smoke([-0.35, 1.8, 1.2], { rise: 2.2, size: 0.8, life: 2.6, n: 4, thick: 0.4, color: '#5a566a' });
  for (const [x, y, z] of [[-0.5, 1.05 + lift[1], -4.72], [0.25, 1.05 + lift[1], -4.72]]) {
    p.add(cloth, cyl(0.17, 0.19, 0.34, 14), x < 0 ? '#3f7fc0' : '#d8508f', [x, y + 0.15, z]);
    p.add(cloth, ring(0.1, 0.028, 12, 6), x < 0 ? '#3f7fc0' : '#d8508f', [x + 0.22, y + 0.15, z]);
  }
  ctx.solid(h.x, h.z, 2.4 * s, 3 * s);
  for (const [a, d] of seats) {
    const w = p.where(Math.sin(a) * d, 0, Math.cos(a) * d);
    ctx.solid(w.x, w.z, 1.1 * s, 1.2 * s);
  }
  const w = p.where(4.6, 0, -4.2);
  ctx.spot(w.x, ctx.heightAt(w.x, w.z), w.z);
}

// ───────────────────────────── small things ─────────────────────────────

/** A lantern as children build them: snowballs in a pyramid, with a candle inside. */
export function snowLantern(p: Part, x: number, y: number, z: number, size = 1, seed = 0, detail = 2): void {
  const tiers: [number, number, number][] = [[9, 0.86, 0.22], [7, 0.66, 0.62], [5, 0.44, 0.98], [3, 0.2, 1.3], [1, 0, 1.6]];
  for (const [i, [n, r, h]] of tiers.entries())
    for (let k = 0; k < n; k++) {
      const a = ((k + (i % 2) * 0.5) / n) * Math.PI * 2 + seed;
      p.add(p.grove.snow, lumpGeo(detail, 0.08), SNOW, [x + Math.sin(a) * r * size, y + h * size, z + Math.cos(a) * r * size], [k, i + seed, 0], 0.27 * size * (1 - i * 0.03));
    }
  p.add(stuff.glow(p.mats), ball(0.42, 12, 10), fade('#ffe08a', '#ff9a3c', y, y + size), [x, y + 0.5 * size, z], [0, 0, 0], [size, 1.25 * size, size]);
  p.lamp([x, y + 0.62 * size, z], { power: 0.95 * size, halo: 4.5 * size, glow: 0.4, flicker: 0.6, through: 1.5 * size });
}

/** Kransekage on a stump, for whoever comes by. (Somebody has: there's a bite missing.) Returns where one looks at it. */
export function kransekage(p: Part, x: number, y: number, z: number): THREE.Vector3 {
  const { mats } = p;
  p.log([x, y - 0.3, z], [x + 0.03, y + 1.05, z], 0.95, '#a88a6c');
  for (const a of [0.4, 1.9, 3.4, 5.1]) p.log([x + Math.sin(a) * 0.6, y + 0.35, z + Math.cos(a) * 0.6], [x + Math.sin(a) * 1.55, y - 0.2, z + Math.cos(a) * 1.55], 0.28, '#8f7258');
  p.snow([x - 0.25, y + 1.0, z - 0.35], 0.78, 0.3, 0.55, { lumps: 1.6 });
  const b: V3 = [x + 0.12, y + 1.08, z + 0.14];
  const paste = stuff.matte(mats);
  p.add(paste, turned([[0.01, 0], [0.34, 0], [0.36, 0.05], [0.14, 0.12], [0.13, 0.22], [0.74, 0.28], [0.77, 0.34], [0.72, 0.33], [0.01, 0.31]], 28), '#fbf6ea', b);
  const [pale, brown] = [new THREE.Color('#e8b468'), new THREE.Color('#b26a2c')];
  const t = 0.115;
  for (let i = 0; i < 9; i++) {
    const r = 0.56 - i * 0.052;
    const h = b[1] + 0.41 + i * t * 1.62;
    // the third ring has had a visitor
    const bite = i === 2 ? 0.85 : 0;
    p.add(paste, new THREE.TorusGeometry(r, t, 8, Math.round(12 + r * 16), Math.PI * 2 - bite), (_x, py, _z, out) => out.copy(pale).lerp(brown, THREE.MathUtils.clamp(0.45 - ((py - h) / t) * 0.45, 0, 1)), [b[0], h, b[2]], [-Math.PI / 2, 0, -1.2]);
    const n = Math.round((r / t) * 2.6);
    const line = [...Array(n * 2 + 1).keys()].map((k): V3 => {
      const a = (k / (n * 2)) * (Math.PI * 2 - bite) + 1.2;
      const q = r + t * (k % 2 ? 0.98 : 0.55);
      return [b[0] + Math.cos(a) * q, h + t * (k % 2 ? -0.1 : 0.84), b[2] - Math.sin(a) * q];
    });
    p.add(paste, taper(line, [0.02, 0.02], 4, n * 4), '#fff9ee');
  }
  const f = party(p);
  for (let i = 0; i < 7; i++) {
    const a = i * 2.4 + 0.3;
    const r = 0.6 - i * 0.055;
    flag(inside(f, [b[0] + Math.sin(a) * r, b[1] + 0.55 + i * 0.2, b[2] + Math.cos(a) * r], lean(a, 0.7, i * 1.7)), 0.62, 0.36);
  }
  flag(inside(f, [b[0], b[1] + 2.0, b[2]]), 0.8, 0.44);
  p.heap(x, z, 2.2, 0.35);
  return p.where(b[0], b[1] + 1.0, b[2]);
}

/** A toadstool with snow on its cap. */
export function toadstool(p: Part, x: number, y: number, z: number, size: number, lean = 0, snow = true): void {
  const old = p.b.base.clone();
  p.b.base.multiply(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(lean * 0.6, lean * 9, lean)), V(size, size, size)));
  const skin = stuff.gloss(p.mats);
  const matte = stuff.matte(p.mats);
  p.b.add(matte, turned([[0.01, -0.1], [0.24, -0.1], [0.2, 0.12], [0.15, 0.5], [0.16, 0.9], [0.01, 0.92]], 14), '#f3ead8');
  p.b.add(matte, turned([[0.16, 0.62], [0.3, 0.53], [0.27, 0.6], [0.16, 0.7]], 16), '#fff8ea');
  p.b.add(matte, turned([[0.1, 0.8], [0.62, 0.78], [0.64, 0.8]], 20), '#e8d9c0');
  p.b.add(skin, turned([[0.64, 0.79], [0.7, 0.86], [0.64, 1.08], [0.44, 1.3], [0.2, 1.4], [0.01, 1.42]], 24), '#d8232a');
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4;
    const t = 0.35 + (i / 11) * 0.95;
    const [r, h] = [0.68 * Math.sin(t), 0.86 + 0.55 * Math.cos(t)];
    p.b.add(matte, ball(0.075 + (i % 3) * 0.014, 8, 6), '#fff8ea', [Math.sin(a) * r, h, Math.cos(a) * r], [0, 0, 0], [1, 0.6, 1]);
  }
  p.b.base.copy(old);
  if (snow) p.snow([x + lean * -0.9 * size, y + 1.3 * size, z + lean * 0.5 * size], 0.46 * size, 0.24 * size, 0.42 * size, { rings: 5, seg: 14 });
}

/** A table for the birds, with a roof and a mirror ball of their own. Returns places where a bird can sit. */
export function birdTable(p: Part, x: number, y: number, z: number): { at: THREE.Vector3; rot: number }[] {
  const { mats } = p;
  const wood = stuff.wood(mats);
  p.log([x, y - 0.3, z], [x + 0.04, y + 2.65, z], 0.14, '#a88a6c');
  for (const s of [-1, 1]) p.log([x + 0.03, y + 1.75, z], [x + s * 0.8, y + 2.6, z], 0.07, '#a88a6c');
  p.at([x, y + 2.7, z], [0, -0.35, 0]);
  p.add(wood, box(2.2, 0.12, 1.5, 0.04, 2), '#c79a6e', [0, 0, 0]);
  for (const s of [-1, 1]) {
    p.add(wood, box(2.24, 0.2, 0.09, 0.03, 1), '#3f5fc0', [0, 0.08, s * 0.74]);
    p.add(wood, box(0.09, 0.2, 1.5, 0.03, 1), '#3f5fc0', [s * 1.08, 0.08, 0]);
    for (const e of [-1, 1]) p.add(wood, cyl(0.05, 0.05, 1.5, 7), '#e8d6b0', [s * 0.92, 0.78, e * 0.58]);
    p.add(wood, box(2.7, 0.1, 1.2, 0.03, 2), '#b8407c', [0, 1.72, s * 0.45], [s * 0.66, 0, 0]);
    // what's left of somebody's cake
    for (let i = 0; i < 7; i++) p.add(stuff.matte(mats), box(0.13, 0.08, 0.1, 0.03, 1), i % 2 ? '#e8b468' : '#fff3dc', [s * (0.25 + (i % 4) * 0.17), 0.1, Math.sin(i * 2.4) * 0.42], [0, i, 0.1]);
  }
  p.add(stuff.matte(mats), ball(0.33, 16, 12), '#1d2036', [0, 0.95, 0]);
  p.add(stuff.metal(mats), mirrors(0.345, 10), '#f0f3ff', [0, 0.95, 0]);
  p.add(wood, cyl(0.015, 0.015, 0.7, 4), '#e8d6b0', [0, 1.6, 0]);
  for (let i = 0; i < 6; i++) p.lamp([Math.sin(i * 1.3) * 0.3, 0.8 + (i % 3) * 0.16, 0.3], { power: 0, halo: 0.5, glow: 0.55, flicker: 0.8 });
  const f = party(p);
  for (const [i, c] of ['#ffd23f', '#f2e7d2', '#4a72e0'].entries()) curl(inside(f, [1.32, 1.4, 0.75 - i * 0.7]), 0.9, 0.09, 4, c);
  p.snow([0, 1.98, 0], 1.32, 0.44, 0.62, { square: 3, lumps: 1.5 });
  const seats = [{ at: p.where(0.55, 2.4, 0.05), rot: 0.5 }, { at: p.where(-0.75, 0.18, 0.72), rot: -0.7 }];
  p.at();
  p.heap(x, z, 1.8, 0.5);
  return seats;
}

/** A wooden sledge, about 3 long, with everything one needs for a proper evening. */
export function sledge(p: Part, at: V3, turn: number, size = 1): void {
  // (first it leans, then it's turned)
  const q = inside(inside(party(p), at, [0, turn, 0], size), [0, 0, 0], [-0.06, 0, 0.03]);
  for (const s of [-1, 1]) {
    const run: V3[] = [[s * 0.52, 0.1, -1.4], [s * 0.52, 0.06, 0.7], [s * 0.52, 0.22, 1.35], [s * 0.52, 0.62, 1.6], [s * 0.5, 0.78, 1.35]];
    q.add('wood', taper(run, [0.08, 0.08, 0.075, 0.065, 0.05], 8, 26), '#3f5fc0');
    q.add('metal', taper(run.slice(0, 4).map(([x, y, z]) => [x, y - 0.07, z] as V3), [0.045, 0.045, 0.04], 6, 20), '#b9c4d8');
    for (const z of [-1.0, 0, 0.9]) q.add('wood', box(0.1, 0.4, 0.14, 0.03, 1), '#c79a6e', [s * 0.5, 0.3, z]);
  }
  for (let i = 0; i < 5; i++) q.add('wood', box(0.22, 0.08, 2.7, 0.035, 2), i % 2 ? '#d9ae7c' : '#c79a6e', [-0.5 + i * 0.25, 0.54, -0.1]);
  q.add('wood', cyl(0.05, 0.05, 1.12, 8), '#3f5fc0', [0, 0.78, 1.36], [0, 0, Math.PI / 2]);
  q.add('cloth', taper([[-0.45, 0.78, 1.36], [-0.3, 0.35, 2.1], [0.1, 0.06, 2.6], [0.6, 0.05, 2.35], [0.45, 0.78, 1.36]], [0.03, 0.03], 5, 26), '#e8dcc0');
  battery(inside(q, [0.04, 0.58, -0.85], [0, 0.18, 0]), 1.05, 0.8, 0.8, 0);
  bomb(inside(q, [-0.24, 0.58, 0.02], [0, -0.3, 0]), 0.25, 0.56, 1);
  rockets(inside(q, [0.28, 0.58, 0.12]), 0.2, 4);
  const c = Math.cos(turn);
  const k = Math.sin(turn);
  p.snow([at[0] + 0.86 * k * size, at[1] + 0.56 * size, at[2] + 0.86 * c * size], 0.5 * size, 0.2 * size, 0.3 * size, { rot: [0, turn, 0], square: 2.8 });
}

/** A post with arrows. `n` = which signs (see skov-house). */
export function signpost(p: Part, x: number, y: number, z: number, n: number[], turn = 0): void {
  const high = 1.6 + n.length * 0.62;
  p.log([x, y - 0.4, z], [x + 0.08, y + high, z], 0.14, '#a88a6c');
  p.snow([x + 0.08, y + high - 0.03, z], 0.24, 0.26, 0.24, { rings: 4, seg: 10 });
  n.forEach((k, i) => {
    // each board is nailed to the front of the post, whichever way it's turned
    const a = turn + (i % 2 ? 0.16 : -0.12);
    const [dx, dz] = [i % 2 ? -0.35 : 0.35, 0.2];
    sign(p, k, 2.5, [x + 0.05 + dx * Math.cos(a) + dz * Math.sin(a), y + high - 0.42 - i * 0.64, z - dx * Math.sin(a) + dz * Math.cos(a)], [0, a, i % 2 ? 0.05 : -0.04]);
  });
  p.heap(x, z, 1.5, 0.45);
}

/** New Year's Eve: a rocket in a bottle, one who lights it, and one who keeps his distance. */
export function rocket(p: Part, x: number, y: number, z: number, turn: number): void {
  const old = p.b.base.clone();
  p.b.base.multiply(new THREE.Matrix4().compose(V(x, y, z), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), V(1, 1, 1)));
  const { mats } = p;
  const gloss = stuff.gloss(mats);
  const paper = stuff.matte(mats);
  p.b.add(gloss, turned([[0.01, -0.3], [0.3, -0.3], [0.32, 0.55], [0.26, 0.8], [0.12, 1.0], [0.1, 1.4], [0.14, 1.42], [0.14, 1.5], [0.08, 1.5]], 18), '#1f5a3a', [0, 0, 0], [0, 0, 0.06]);
  p.b.add(paper, turned([[0.322, 0.08], [0.33, 0.1], [0.33, 0.46], [0.322, 0.48]], 18), '#ffe9b8', [0, 0, 0], [0, 0, 0.06]);
  p.b.add(stuff.wood(mats), cyl(0.035, 0.03, 3.4, 6), '#c79a6e', [-0.09, 2.0, 0], [0, 0, 0.08]);
  const body = turned([[0.01, 0], [0.24, 0.02], [0.25, 0.1], [0.25, 1.25], [0.01, 1.27]], 18);
  p.b.add(paper, body, '#2f5fd0', [-0.02, 2.55, 0.14], [0, 0, 0.08]);
  for (const [i, c] of ['#ffd23f', '#e8327a', '#ffd23f'].entries()) p.b.add(paper, turned([[0.252, 0], [0.262, 0.01], [0.262, 0.15], [0.252, 0.16]], 18), c, [-0.03 - i * 0.03, 2.68 + i * 0.38, 0.14], [0, 0, 0.08]);
  p.b.add(paper, cone(0.33, 0.62, 18), '#e8327a', [-0.145, 4.1, 0.14], [0, 0, 0.08]);
  p.b.add(paper, taper([[-0.02, 2.56, 0.16], [0.12, 2.3, 0.3], [0.3, 2.05, 0.34]], [0.02, 0.016], 5, 8), '#f4ecd0');
  // the box they came in
  p.b.add(stuff.wood(mats), box(1.7, 0.6, 1.0, 0.05), '#a3815c', [-1.75, 0.22, -0.7], [0, 0.4, 0]);
  for (let i = 0; i < 4; i++) {
    const c = ['#3f5fc0', '#ffd23f', '#2a9aa4', '#e8327a'][i];
    p.b.add(paper, cyl(0.13, 0.13, 0.75, 12), c, [-2.2 + i * 0.3, 0.72 + (i % 2) * 0.12, -0.72 + (i % 2) * 0.16], [0.28 - i * 0.12, 0, 0.12 * (i - 1.5)]);
    p.b.add(paper, cone(0.18, 0.32, 12), i % 2 ? '#3f7fc0' : '#f4ecd0', [-2.2 + i * 0.3 - 0.06 * (i - 1.5), 1.2 + (i % 2) * 0.12, -0.58 + (i % 2) * 0.12], [0.28 - i * 0.12, 0, 0.12 * (i - 1.5)]);
  }
  p.b.base.copy(old);
  const c = Math.cos(turn);
  const k = Math.sin(turn);
  const at = (lx: number, lz: number): V3 => [x + lx * c + lz * k, y, z - lx * k + lz * c];
  guestAt(p, at(1.05, 0.45), turn - 1.95, 1.05, { arms: 'hold', coat: '#c2468a', hat: ['#ffd23f', '#3f5fc0'] });
  guestAt(p, at(-1.1, 1.2), turn + 0.35, 0.95, { arms: 'up', coat: '#2a8f98', hat: ['#fff3dc', '#e8509a'], fur: '#8a4a28' });
  p.add(stuff.glow(mats), ball(0.07, 8, 6), '#ffb84a', [at(0.52, 0.42)[0], y + 0.86, at(0.52, 0.42)[2]]);
  p.lamp([at(0.52, 0.42)[0], y + 0.9, at(0.52, 0.42)[2]], { power: 0.25, halo: 1.5, glow: 0.6, flicker: 1 });
  p.heap(x, z, 1.7, 0.35);
}

/** A lantern on a post beside a path. */
export function lampPost(p: Part, x: number, y: number, z: number, lean = 0, turn = 0): void {
  const [c, k] = [Math.cos(turn), Math.sin(turn)];
  p.log([x, y - 0.4, z], [x + lean, y + 3.6, z], 0.15, '#a88a6c');
  p.log([x + lean * 0.9, y + 3.2, z], [x + lean + 1.0 * c, y + 3.55, z - 1.0 * k], 0.09, '#a88a6c');
  p.snow([x + lean, y + 3.55, z], 0.27, 0.28, 0.27, { rings: 4, seg: 10 });
  p.snow([x + lean + 0.55 * c, y + 3.45, z - 0.55 * k], 0.5, 0.14, 0.12, { rings: 4, seg: 10, rot: [0, turn, 0.3] });
  lantern(p, [x + lean + 0.92 * c, y + 1.85, z - 0.92 * k], 0.95);
  p.heap(x, z, 1.5, 0.5);
}

/** A paper lantern that hangs from something. `k` = which colour. */
export function paperLantern(p: Part, at: V3, k: number, size = 0.26): void {
  const c = ['#ffc04a', '#ff74b4', '#6f9cff', '#ffe6b8', '#5fd0d4'][k % 5];
  const [x, y, z] = [at[0], at[1] - size * 1.5, at[2]];
  p.add(stuff.glow(p.mats), ball(size, 10, 8), c, [x, y, z], [0, 0, 0], [1, 0.9, 1]);
  for (const s of [-1, 1]) p.add(stuff.matte(p.mats), cyl(size * 0.42, size * 0.42, size * 0.16, 9), '#3a2c3c', [x, y + s * size * 0.88, z]);
  p.add(stuff.matte(p.mats), cyl(0.012, 0.012, size, 4), '#e8dcc0', [x, y + size * 1.3, z]);
}

/** A little candle lantern standing in the snow. */
export const candle = (p: Part, x: number, y: number, z: number, size = 0.8): void => lantern(p, [x, y - 0.05, z], size);

/** A fallen trunk with snow on its back and a few stumps of branches. */
export function fallen(p: Part, a: V3, b: V3, r: number, rng: Rng): void {
  p.log(a, b, r, '#8f7258');
  const d = V(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
  const L = d.length();
  const yaw = Math.atan2(-d.z, d.x);
  const pitch = Math.asin(d.y / L);
  const at = (t: number, up: number): V3 => [a[0] + d.x * t, a[1] + d.y * t + up, a[2] + d.z * t];
  for (let i = 0; i < 3; i++) {
    const t = 0.18 + i * 0.32;
    p.snow(at(t, r * 0.86), (L / 6) * rng.range(1.0, 1.3), r * 0.75, r * 0.82, { rot: [0, yaw, pitch], lumps: 1.5 });
  }
  for (let i = 0; i < 3; i++) {
    const q = at(0.25 + i * 0.24, 0);
    const s = i % 2 ? 1 : -1;
    p.log(q, [q[0] + d.x * 0.05, q[1] + r * 1.7, q[2] + s * r * 1.5], r * 0.2, '#8f7258');
  }
}

/** A field stone in a fur hat of snow; often a small one leans against it. */
export function snowStone(seed: number, near: boolean): THREE.BufferGeometry {
  const list: Piece[] = [];
  const [grey, moss, low] = [new THREE.Color('#98928f'), new THREE.Color('#8b8a5e'), new THREE.Color('#5a5452')];
  const lump = (x: number, z: number, r: number, k: number) => {
    const g = pebble(new Rng(seed * 97 + k), 0.78, near ? 5 : 2, 0.17);
    g.scale(r, r, r * 0.9).rotateY(k * 1.9 + seed).translate(x, r * 0.4, z);
    list.push({
      geo: g,
      paint: (p, n, c) => {
        c.copy(low).lerp(grey, THREE.MathUtils.smoothstep(p.y, 0, r * 0.7));
        c.lerp(moss, 0.55 * THREE.MathUtils.smoothstep(Math.sin(p.x * 4.1 + seed) * Math.sin(p.z * 3.7 + k) + n.y * 0.3, 0.35, 0.75));
      },
    });
    // the snow is the stone once more: thick where it faces up, and inside the stone everywhere else
    const cap = g.clone();
    const [p, n] = [cap.attributes.position, cap.attributes.normal] as THREE.BufferAttribute[];
    for (let i = 0; i < p.count; i++) {
      const [px, py, pz] = [p.getX(i) - x, p.getY(i) - r * 0.4, p.getZ(i) - z];
      const up = THREE.MathUtils.smoothstep(n.getY(i) + 0.13 * Math.sin((px / r) * 3.1 + seed) * Math.cos((pz / r) * 2.7 + k), 0.2, 0.62);
      const w = 0.93 + 0.13 * Math.min(1, up * 1.6);
      p.setXYZ(i, x + px * w, r * 0.4 + py * w + r * 0.24 * up * up, z + pz * w);
      const l = Math.hypot(n.getX(i), n.getY(i) + 0.35 * up, n.getZ(i));
      n.setXYZ(i, n.getX(i) / l, (n.getY(i) + 0.35 * up) / l, n.getZ(i) / l);
    }
    list.push({ geo: cap, paint: white });
  };
  lump(0, 0, 1, 0);
  if (seed % 2) lump(1.02, 0.42, 0.52, 1);
  return fuse(list);
}

/** A few of them together. */
export function stones(p: Part, x: number, y: number, z: number, r: number, rng: Rng): void {
  for (let i = 0; i < 3; i++) {
    const k = i ? rng.range(0.4, 0.62) : 1;
    const a = (i * 2.3 + rng.range(-0.4, 0.4)) % 6.28;
    const d = i ? r * rng.range(1.25, 1.6) : 0;
    p.shape(p.grove.snow, snowStone(4 + i * 2, true), [x + Math.sin(a) * d, y - r * k * 0.12, z + Math.cos(a) * d], [0, a, 0], r * k);
  }
  p.heap(x, z, r * 2.1, r * 0.4);
}

// ───────────────────────────── tracks ─────────────────────────────

export interface Dent {
  x: number;
  z: number;
  /** Which way it points, and half its length and width. */
  rot: number;
  l: number;
  w: number;
  /** How deep it looks (1 = a boot in soft snow). */
  deep?: number;
}

/** Prints in the snow. They're painted: darker on the side the moon can't reach, brighter on the other. One draw call. */
export function dents(ctx: Ctx, list: Dent[], top: (x: number, z: number) => number, moon: THREE.Vector3): void {
  if (!list.length) return;
  const g = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
  const m = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    fog: false,
    blending: THREE.CustomBlending,
    blendSrc: THREE.ZeroFactor,
    blendDst: THREE.SrcColorFactor,
    polygonOffset: true,
    polygonOffsetFactor: -3,
    polygonOffsetUnits: -6,
    uniforms: { uMoon: { value: new THREE.Vector2(moon.x, moon.z).normalize() } },
    vertexShader: /* glsl */ `
      attribute float deep; varying vec2 vQ; varying vec2 vDir; varying float vD; varying float vLong; uniform vec2 uMoon;
      void main() {
        vQ = position.xz; vD = deep;
        mat3 r = mat3(instanceMatrix); vLong = length(r[2]) / length(r[0]);
        // the moon's direction, turned into the print's own space
        vDir = normalize(vec2(dot(normalize(r[0]).xz, uMoon), dot(normalize(r[2]).xz, uMoon)));
        gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec2 vQ; varying vec2 vDir; varying float vD; varying float vLong;
      void main() {
        // long prints are boots: a sole and a heel; short ones are paws
        vec2 q = vQ; float r;
        if (vLong > 1.45) {
          vec2 a = (q - vec2(0.0, 0.3)) / vec2(0.92, 0.66); vec2 b = (q + vec2(0.0, 0.56)) / vec2(0.72, 0.42);
          float ra = length(a); float rb = length(b); r = min(ra, rb); q = ra < rb ? a : b;
        } else r = length(q);
        float hole = (1.0 - smoothstep(0.66, 0.86, r));
        float wall = smoothstep(0.35, 0.74, r) * (1.0 - smoothstep(0.8, 1.0, r));
        float side = dot(q / max(r, 1e-3), vDir);
        // towards the moon the wall lies in shade, the far wall catches the light
        vec3 c = mix(vec3(1.0), vec3(0.66, 0.74, 0.9), hole * vD);
        c *= mix(vec3(1.0), side > 0.0 ? vec3(0.5, 0.6, 0.82) : vec3(1.16, 1.15, 1.12), wall * abs(side) * vD);
        gl_FragColor = vec4(mix(vec3(1.0), c, (1.0 - smoothstep(0.9, 1.0, r))), 1.0);
      }`,
  });
  const im = new THREE.InstancedMesh(g, m, list.length);
  const deep = new Float32Array(list.length);
  const mat = new THREE.Matrix4();
  const e = 0.25;
  const [x, y, z] = [V(0, 0, 0), V(0, 0, 0), V(0, 0, 0)];
  list.forEach((d, i) => {
    deep[i] = d.deep ?? 1;
    const h = top(d.x, d.z);
    y.set(top(d.x - e, d.z) - top(d.x + e, d.z), 2 * e, top(d.x, d.z - e) - top(d.x, d.z + e)).normalize();
    z.set(Math.sin(d.rot), 0, Math.cos(d.rot)).addScaledVector(y, -y.dot(z.set(Math.sin(d.rot), 0, Math.cos(d.rot)))).normalize();
    x.crossVectors(y, z);
    mat.makeBasis(x.multiplyScalar(d.w), y.clone(), z.multiplyScalar(d.l)).setPosition(d.x, h + 0.03, d.z);
    im.setMatrixAt(i, mat);
  });
  g.setAttribute('deep', new THREE.InstancedBufferAttribute(deep, 1));
  im.userData.noShadow = true;
  im.renderOrder = 1;
  im.computeBoundingSphere();
  ctx.add(im);
}

/** The prints of somebody who walks along a line: `step` = length of a step, `gait` = how far apart the feet are. */
export function walk(pts: [number, number][], step: number, gait: number, foot: { l: number; w: number; deep?: number }): Dent[] {
  const c = new THREE.CatmullRomCurve3(pts.map(([x, z]) => V(x, 0, z)));
  const n = Math.floor(c.getLength() / step);
  const out: Dent[] = [];
  for (let i = 0; i <= n; i++) {
    const p = c.getPointAt(i / n);
    const d = c.getTangentAt(i / n);
    const s = (i % 2 ? 1 : -1) * gait;
    // nobody walks like a sewing machine
    const w = Math.sin(i * 12.9) * 0.5;
    out.push({ x: p.x + d.z * s * (1 + w * 0.4) + d.x * step * w * 0.22, z: p.z - d.x * s * (1 + w * 0.4) + d.z * step * w * 0.22, rot: Math.atan2(d.x, d.z) - s * 0.5 + w * 0.2, ...foot });
  }
  return out;
}

// ───────────────────────────── ice ─────────────────────────────

/** Black ice, swept clean in the middle: the northern lights, the stars and the moon are mirrored in it. The formula for the lights is the one in sky.ts. */
export class Ice {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(ctx: Ctx, at: { x: number; y: number; z: number; rx: number; rz: number; up?: THREE.Vector3 }[], moon: THREE.Vector3, aurora: { az: number; spread: number; colors: [string, string] }) {
    const g = new THREE.CircleGeometry(1, at.length > 1 ? 28 : 72).rotateX(-Math.PI / 2);
    const c = (s: string) => ({ value: new THREE.Color(s) });
    this.mesh = new THREE.InstancedMesh(
      g,
      new THREE.ShaderMaterial({
        fog: true,
        transparent: true,
        depthWrite: false,
        uniforms: {
          ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog),
          uTime: { value: 0 },
          uMoon: { value: moon.clone().normalize() },
          uTop: c(ctx.theme.sky.top),
          uMid: c(ctx.theme.sky.mid),
          uHor: c(ctx.theme.sky.horizon),
          uA: c(aurora.colors[0]),
          uB: c(aurora.colors[1]),
          uAz: { value: new THREE.Vector2(aurora.az, aurora.spread) },
        },
        vertexShader: /* glsl */ `
          #include <fog_pars_vertex>
          varying vec3 vW; varying vec2 vP; varying vec4 vI;
          void main() {
            vP = position.xz;
            // how big this one is, and a number of its own
            vI = vec4(length(instanceMatrix[0].xyz), length(instanceMatrix[2].xyz), instanceMatrix[3].x + 13.5, instanceMatrix[3].z + 37.0);
            vec4 w = modelMatrix * instanceMatrix * vec4(position, 1.0); vW = w.xyz;
            vec4 mvPosition = viewMatrix * w;
            gl_Position = projectionMatrix * mvPosition;
            #include <fog_vertex>
          }`,
        fragmentShader: /* glsl */ `
          #include <common>
          #include <fog_pars_fragment>
          varying vec3 vW; varying vec2 vP; varying vec4 vI; uniform float uTime; uniform vec3 uMoon; uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHor; uniform vec3 uA; uniform vec3 uB; uniform vec2 uAz;
          ${MAT_NOISE}
          vec3 lights(vec3 d) {
            float az = degrees(atan(d.x, -d.z)); float up = d.y / max(length(d.xz), 1e-3);
            vec3 sum = vec3(0.0);
            for (int i = 0; i < 3; i++) {
              float k = float(i); float seed = k * 5.3 + 1.0;
              float x = (az - uAz.x - k * 13.0) / (uAz.y * (1.0 - k * 0.15)) + 0.5;
              float w = sin(x * 9.0 + uTime * 0.13 + seed) * 70.0 + sin(x * 23.0 - uTime * 0.21 + seed * 2.0) * 26.0;
              float y = (up * (1100.0 + k * 90.0) * (1.0 + w / 900.0) - 190.0 - k * 70.0 - sin(x * 6.0 + uTime * 0.09 + seed) * 50.0) / (420.0 + k * 80.0);
              float ray = mNoise(vec2(x * 96.0 + uTime * 0.35, seed)) * 0.6 + mNoise(vec2(x * 300.0 - uTime * 0.5, seed + 9.0)) * 0.4;
              float slow = smoothstep(0.25, 0.8, mNoise(vec2(x * 5.0 + uTime * 0.05, uTime * 0.04 + seed)));
              float body = smoothstep(0.0, 0.07, y) * exp(-max(y, 0.0) * (2.2 + 3.4 * (1.0 - ray)));
              float ends = smoothstep(0.0, 0.14, x) * (1.0 - smoothstep(0.86, 1.0, x));
              sum += mix(uA, uB, smoothstep(0.1, 0.72, y + ray * 0.18)) * body * (0.3 + ray) * slow * ends;
            }
            return sum;
          }
          // a crack runs nearly straight across the ice: a white thread with a pale plane going down below it
          float split(vec2 q, vec2 n, float c, float w) {
            float d = dot(q, n) - c + (mNoise(q * 0.8 + c + vI.zw) - 0.5) * 1.1 + (mNoise(q * 3.0 + c) - 0.5) * 0.16;
            float part = smoothstep(0.3, 0.5, mNoise(vec2(dot(q, vec2(-n.y, n.x)) * 0.22, c)));
            return ((1.0 - smoothstep(0.0, w * 0.45, abs(d))) + 0.3 * (1.0 - smoothstep(0.0, 1.1, d)) * step(0.0, d)) * part;
          }
          void main() {
            float r = length(vP);
            float a = atan(vP.y, vP.x);
            float rim = 0.9 + 0.05 * sin(a * 3.0 + 1.0 + vI.z) + 0.035 * sin(a * 7.0 + vI.w) + 0.02 * sin(a * 13.0 + 2.0);
            if (r > rim) discard;
            vec3 v = normalize(vW - cameraPosition);
            float px = fwidth(vW.x) + fwidth(vW.z);
            float calm = 1.0 - smoothstep(0.1, 0.8, px);
            vec2 q = vP * vI.xy;
            vec3 n = normalize(vec3((mNoise(q * 0.9) - 0.5) * 0.035 + (mNoise(q * 4.0) - 0.5) * 0.03 * calm, 1.0, (mNoise(q * 0.9 + 7.0) - 0.5) * 0.035 + (mNoise(q * 4.0 + 3.0) - 0.5) * 0.03 * calm));
            vec3 d = reflect(v, n); d.y = max(d.y, 0.01);
            vec3 sky = mix(uHor, uMid, smoothstep(0.0, 0.24, d.y)); sky = mix(sky, uTop, smoothstep(0.16, 0.8, d.y));
            float fr = 0.25 + 0.75 * pow(1.0 - clamp(dot(-v, n), 0.0, 1.0), 3.0);
            vec3 col = vec3(0.012, 0.045, 0.085) + (sky * 0.55 + lights(d) * 1.15) * fr;
            col += vec3(0.85, 0.92, 1.0) * (pow(max(dot(d, uMoon), 0.0), 1300.0) * 1.3 + pow(max(dot(d, uMoon), 0.0), 60.0) * 0.12);
            // cracks, scratches from skates, and snow that has blown in from the bank
            float crack = split(q, vec2(0.86, 0.51), -0.1, 0.16) + split(q, vec2(-0.42, 0.91), 0.4, 0.12) + split(q, vec2(0.98, -0.17), -2.5, 0.1) + split(q, vec2(0.3, 0.95), -2.0, 0.12) + split(q, vec2(-0.77, 0.64), -2.9, 0.09) + split(q, vec2(0.62, -0.78), 3.1, 0.09);
            float ring = (1.0 - smoothstep(0.0, 0.02, abs(length(vP - vec2(0.28, 0.12)) - 0.3 - 0.03 * sin(a * 2.0)))) + (1.0 - smoothstep(0.0, 0.02, abs(length((vP - vec2(0.2, 0.2)) * vec2(1.0, 1.4)) - 0.36)));
            float big = smoothstep(5.0, 10.0, vI.x);
            float drift = smoothstep(rim - mix(0.13, 0.226, big), rim, r + (mNoise(q * mix(1.1, 0.55, big) + vI.zw) - 0.5) * 0.32) + smoothstep(0.68, 0.8, mNoise(q * vec2(0.25, 0.6) + 20.0 + vI.zw)) * 0.55;
            col += vec3(0.3, 0.42, 0.62) * (crack + ring * 0.3 * big) * (0.35 + 0.65 * calm) * 0.6 * clamp(1.0 - 1.6 * drift, 0.0, 1.0);
            // where snow lies on the ice you see the snow that is really there
            gl_FragColor = vec4(col, 1.0 - clamp(drift, 0.0, 1.0));
            #include <fog_fragment>
          }`,
      }),
      at.length,
    );
    const q = new THREE.Quaternion();
    at.forEach((p, i) => {
      q.setFromUnitVectors(V(0, 1, 0), p.up ?? V(0, 1, 0));
      this.mesh.setMatrixAt(i, new THREE.Matrix4().compose(V(p.x, p.y, p.z), q, V(p.rx, 1, p.rz)));
    });
    this.mesh.name = 'ice';
    this.mesh.computeBoundingSphere();
    ctx.add(this.mesh);
  }
  update(t: number): void {
    this.mesh.material.uniforms.uTime.value = t;
  }
}

/** Two on the ice: one skates (or tries to), one sits at a hole and waits for the New Year's cod. */
export function onTheIce(p: Part, rng: Rng): void {
  guestAt(p, [2.6, 0, 1.2], 0.7, 1.35, { arms: 'up', coat: '#c2468a', hat: ['#ffd23f', '#3f5fc0'] });
  p.log([-3.4, 0, 0.6], [-3.4, 0.75, 0.6], 0.5, '#a88a6c');
  guestAt(p, [-3.4, 0.75, 0.7], 0.5, 1.35, { arms: 'hold', sits: true, coat: '#3c58b8', fur: '#8a4a28' });
  p.add(stuff.wood(p.mats), taper([[-2.95, 1.55, 1.35], [-2.2, 2.6, 2.4], [-1.7, 2.75, 3.1]], [0.05, 0.04, 0.02], 6, 8), '#c79a6e');
  p.add(stuff.matte(p.mats), cyl(0.012, 0.012, 2.7, 4), '#e8ecf8', [-1.7, 1.4, 3.1]);
  p.add(stuff.matte(p.mats), cyl(0.55, 0.5, 0.05, 18), '#07131f', [-1.7, 0.03, 3.1]);
  for (let i = 0; i < 9; i++) p.add(p.grove.snow, lumpGeo(1, 0.2), SNOW, [-1.7 + Math.sin(i * 0.7) * 0.72, 0.06, 3.1 + Math.cos(i * 0.7) * 0.72], [i, i, 0], rng.range(0.12, 0.22));
  signpost(p, -5.2, 0, 2.6, [6], 0.35);
  candle(p, -2.6, 0.05, 0.9, 0.9);
}
