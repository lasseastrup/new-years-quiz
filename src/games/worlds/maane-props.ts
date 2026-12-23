import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { Clay } from '../../engine/gfx/clay.ts';
import { ball, cone, cyl, plate, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import { canvasTex, type Placement, type Rng } from '../kit.ts';
import { Build, box, fade, stripes, type Ctx } from './kit.ts';
import { rod } from './maane-craft.ts';
import { regolith } from './maane-ground.ts';
import { board, crystal, moonKit, sag } from './maane-kit.ts';
import { clearGlass } from './zorp.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Small things people have brought to the Moon, and what they found there:
//  a snowman of moon dust, a deck chair under a parasol (against meteors), the
//  New Year cake, a letter box, the washing … and the place where the crust
//  has come off and one can see what the Moon is made of.
//  Each builder puts its thing at a place, turned by `rot` (0 = faces +z).
// ─────────────────────────────────────────────────────────────────────────────

const RED = '#e02f3c';
const ORANGE = '#ff8430';
const TEAL = '#2fb8ad';
const GOLD = '#ffc65a';
const DUST = '#b9b5b0';
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Spot {
  x: number;
  z: number;
  rot?: number;
  scale?: number;
}

/** A group on the ground, with a Build and the tools for things in it. */
function stand(ctx: Ctx, at: Spot): { g: THREE.Group; b: Build; lamp: (p: V3, color: string, size: number, power?: number, blink?: number) => void } {
  const g = new THREE.Group();
  g.position.set(at.x, ctx.heightAt(at.x, at.z), at.z);
  g.rotation.y = at.rot ?? 0;
  g.scale.setScalar(at.scale ?? 1);
  ctx.add(g);
  g.updateMatrixWorld(true);
  const { fairy } = moonKit(ctx);
  return { g, b: new Build(), lamp: (p, color, size, power = 1.6, blink = 1) => fairy.add(g.localToWorld(v(...p)), color, size * g.scale.x, power, blink) };
}

// ───────────────────────────── GODT NYTÅR ─────────────────────────────

const FONT: Record<string, string[]> = {
  G: ['01110', '10001', '10000', '10111', '10001', '10001', '01110'],
  O: ['01110', '10001', '10001', '10001', '10001', '10001', '01110'],
  D: ['11110', '10001', '10001', '10001', '10001', '10001', '11110'],
  T: ['11111', '00100', '00100', '00100', '00100', '00100', '00100'],
  N: ['10001', '11001', '10101', '10101', '10011', '10001', '10001'],
  Y: ['10001', '10001', '01010', '00100', '00100', '00100', '00100'],
  Å: ['00100', '01010', '00100', '01110', '10001', '10001', '11111', '10001', '10001'],
  R: ['11110', '10001', '10001', '11110', '10100', '10010', '10001'],
};

/** Big letters made of lamps on a frame, like the ones on the roof of an old cinema. */
export function lampSign(ctx: Ctx, at: Spot, text: string, pitch = 0.27, colors = ['#ffcf6a']): void {
  const { g, b } = stand(ctx, at);
  const { fairy } = moonKit(ctx);
  const m = ctx.mats.get('matte');
  const step = pitch * 5.35;
  const w = text.length * step;
  let word = 0;
  [...text].forEach((ch, i) => {
    const rows = FONT[ch];
    if (!rows) {
      word++;
      return;
    }
    const x0 = i * step - w / 2 + pitch * 0.5;
    // each letter stands on its own two legs, wherever the ground is
    const mid = g.localToWorld(v(x0 + pitch * 2, 0, 0));
    const y0 = ctx.heightAt(mid.x, mid.z) - g.position.y + 0.62;
    rows.forEach((row, r) => {
      [...row].forEach((on, c) => {
        if (on !== '1') return;
        const p = v(x0 + c * pitch, y0 + (rows.length - 1 - r) * pitch, 0);
        b.add(m, new THREE.BoxGeometry(pitch * 0.94, pitch * 0.94, 0.07), '#c22f3e', [p.x, p.y, -0.08]);
        fairy.add(g.localToWorld(p.clone().setZ(0.03)), colors[word % colors.length], pitch * 0.8 * g.scale.x, 1.9);
      });
    });
    for (const c of [0.6, 3.4]) b.add(m, rod([x0 + c * pitch, y0 - 1.4, -0.16], [x0 + c * pitch, y0 + 6 * pitch, -0.16], 0.045, 5), '#41444f');
    for (const c of [0.6, 3.4]) b.add(m, rod([x0 + c * pitch, y0 + 4 * pitch, -0.16], [x0 + c * pitch, y0 - 1.2, -1.2], 0.035, 5), '#41444f');
    for (const y of [0.9, 4.6]) b.add(m, rod([x0 - pitch * 0.5, y0 + y * pitch, -0.14], [x0 + pitch * 4.5, y0 + y * pitch, -0.14], 0.035, 5), '#41444f');
  });
  b.into(g);
}

// ───────────────────────────── the snowman ─────────────────────────────

/** A snowman of moon dust. He's careful: he wears safety goggles on New Year's Eve. */
export function snowman(ctx: Ctx, at: Spot): void {
  const { g, b, lamp } = stand(ctx, at);
  const { mats } = ctx;
  const dust = mats.get('sand', 1, { bump: 1.6 });
  const gloss = mats.get('gloss');
  const matte = mats.get('matte');
  const knit = mats.get('knit', 0.8);
  const lump = (r: number, y: number, k: number) => {
    const s = new THREE.SphereGeometry(r, 36, 26);
    const p = s.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [x, q, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const n = 1 + 0.022 * Math.sin(x * 5 + k) * Math.cos(z * 4.4 + k) + 0.012 * Math.sin(q * 11 + x * 7 + k);
      p.setXYZ(i, x * n, q * n * 0.93, z * n);
    }
    s.computeVertexNormals();
    b.add(dust, s, DUST, [0, y, 0], [0, k, 0]);
  };
  lump(0.98, 0.78, 0);
  lump(0.72, 1.98, 1);
  lump(0.55, 2.86, 2);
  // pebbles for buttons and a smile, a carrot, goggles
  const pebble = (x: number, y: number, z: number, r: number) => b.add(matte, new THREE.IcosahedronGeometry(r, 1), '#26252c', [x, y, z], [x * 9, y * 7, 0], [1, 1, 0.7]);
  for (const [y, z] of [[1.62, 0.7], [1.98, 0.75], [2.3, 0.62]]) pebble(0, y, z - 0.03, 0.08);
  for (let i = 0; i < 6; i++) {
    const a = (i / 5 - 0.5) * 1.5;
    pebble(Math.sin(a) * 0.3, 2.68 - Math.cos(a) * 0.12, 0.47 - Math.abs(a) * 0.05, 0.045);
  }
  b.add(gloss, cone(0.09, 0.58, 12), '#ff7a1f', [0.02, 2.84, 0.78], [Math.PI / 2 + 0.08, 0, 0.05]);
  for (const s of [-1, 1]) pebble(s * 0.19, 3.0, 0.5, 0.07);
  b.add(gloss, new THREE.TorusGeometry(0.57, 0.055, 8, 36), '#1f6fff', [0, 2.99, 0], [Math.PI / 2, 0, 0], [1, 0.97, 1]);
  for (const s of [-1, 1]) b.add(gloss, new THREE.TorusGeometry(0.19, 0.045, 10, 24), '#1f6fff', [s * 0.21, 3.0, 0.54], [-0.08, s * 0.36, 0], [1.1, 0.95, 1]);
  // scarf
  b.add(knit, new THREE.TorusGeometry(0.5, 0.15, 12, 32), (x, _y, z, c) => c.set(Math.sin(Math.atan2(z, x) * 9) > 0 ? RED : '#fff6ea'), [0, 2.44, 0], [Math.PI / 2 + 0.06, 0, 0], [1, 1, 0.85]);
  b.add(knit, box(0.3, 1.05, 0.12, 0.05, 3), stripes([RED, '#fff6ea'], 0.18), [0.32, 1.92, 0.7], [-0.16, 0.2, 0.12]);
  // his hat, and arms of old antennas; one of them holds a sparkler
  const hat = v(-0.08, 3.32, -0.02);
  b.at([hat.x, hat.y, hat.z], [0, 0, 0.16]);
  b.add(gloss, turned([[0.66, 0], [0.66, 0.05], [0.42, 0.07], [0.4, 0.66], [0, 0.68]], 28), '#1e1c28');
  b.add(gloss, turned([[0.43, 0.08], [0.43, 0.22]], 28), ORANGE);
  b.at();
  const metal = mats.get('metal', 1);
  const arm = (s: number, up: V3) => {
    b.add(metal, rod([s * 0.6, 2.05, 0], up, 0.04, 6), '#c9ccd6');
    for (const [dx, dy] of [[0.18, 0.12], [0.02, 0.24], [0.24, -0.04]]) b.add(metal, rod(up, [up[0] + s * dx, up[1] + dy, up[2] + 0.04], 0.028, 5), '#c9ccd6');
  };
  arm(-1, [-1.38, 2.5, 0.3]);
  arm(1, [1.4, 2.72, 0.3]);
  b.add(matte, rod([1.42, 2.6, 0.32], [1.68, 3.62, 0.5], 0.018, 5), '#8d8f98');
  b.into(g);
  lamp([1.7, 3.68, 0.52], '#ffd9a0', 0.34, 3, 0);
  sparkler(ctx, g.localToWorld(v(1.7, 3.68, 0.52)), 0.75 * g.scale.x);
  ctx.solid(at.x, at.z, 1.1 * g.scale.x, 3.4 * g.scale.x);
}

/** A sparkler: a small ball of flying sparks. */
export function sparkler(ctx: Ctx, at: THREE.Vector3, r: number): void {
  const n = 70;
  const seed = new Float32Array(n * 4);
  const d = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    d.randomDirection();
    seed.set([d.x, d.y, d.z, Math.random()], i * 4);
  }
  // each spark is a short line: its two ends are the same spark at two moments
  const g = new THREE.BufferGeometry();
  const end = new Float32Array(n * 6);
  const both = new Float32Array(n * 8);
  for (let i = 0; i < n; i++) {
    end[i * 6 + 3] = 1;
    both.set(seed.subarray(i * 4, i * 4 + 4), i * 8);
    both.set(seed.subarray(i * 4, i * 4 + 4), i * 8 + 4);
  }
  g.setAttribute('position', new THREE.BufferAttribute(end, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(both, 4));
  const u = { uTime: { value: 0 } };
  const m = new THREE.LineSegments(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: u,
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uTime; varying vec3 vC;
        void main() {
          float k = uTime * (1.7 + seed.w) + seed.w * 31.0; float n = floor(k); k -= n;
          vec3 d = normalize(seed.xyz + 0.6 * sin(vec3(n * 1.7, n * 2.3, n * 3.1) + seed.w * 50.0));
          float r = 1.0 - pow(1.0 - k, 2.4); float r2 = max(0.0, r - 0.17 * (1.0 - k));
          vec3 p = d * mix(r2, r, position.x) * ${r.toFixed(2)} * (0.5 + seed.w); p.y -= k * k * 0.16;
          vC = mix(vec3(1.0, 0.85, 0.55), vec3(1.0, 0.5, 0.18), k) * (1.0 - k) * 3.2 * position.x;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: 'varying vec3 vC; void main() { gl_FragColor = vec4(vC, 1.0); }',
    }),
  );
  m.position.copy(at);
  m.frustumCulled = false;
  ctx.add(m);
  ctx.animate((_dt, t) => (u.uTime.value = t));
}

// ───────────────────────────── holiday ─────────────────────────────

/** A strip of cloth along a line (seen from both sides), in stripes. */
function sling(b: Build, mat: THREE.Material, line: V3[], width: number, colors: string[], n: number): void {
  const curve = new THREE.CatmullRomCurve3(line.map((p) => v(...p)));
  const rings = 18;
  for (let i = 0; i < n; i++) {
    const [x0, x1] = [(i / n - 0.5) * width, ((i + 1) / n - 0.5) * width];
    for (const side of [1, -1]) {
      const g = new THREE.PlaneGeometry(1, 1, 1, rings);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < p.count; k++) {
        const t = 0.5 - p.getY(k);
        const q = curve.getPoint(Math.min(1, Math.max(0, t)));
        p.setXYZ(k, p.getX(k) < 0 ? x0 : x1, q.y + side * 0.015, q.z + side * 0.01);
      }
      if (side < 0) g.index!.array.reverse();
      g.computeVertexNormals();
      b.add(mat, g, colors[i % colors.length]);
    }
  }
}

let suit: THREE.BufferGeometry | null = null;
/** Somebody on holiday, lying down (made to fit the deck chair). */
function sunbather(): THREE.BufferGeometry {
  if (suit) return suit;
  const W = '#f6f4ee';
  const c = new Clay([-1.3, 0.2, -1.5], [1.3, 2.9, 2.0], 0.062);
  c.egg([0, 1.15, -0.35], [0.5, 0.42, 0.62], W, 0, [-0.75, 0, 0]);
  c.egg([0, 0.86, 0.12], [0.46, 0.36, 0.4], W, 0.2);
  for (const s of [-1, 1]) {
    c.limb([s * 0.22, 0.85, 0.2], [s * 0.27, 1.12, 0.92], 0.24, 0.2, W, 0.14);
    c.limb([s * 0.27, 1.12, 0.92], [s * 0.26, 0.82, 1.5], 0.2, 0.18, W, 0.08);
    c.egg([s * 0.28, 0.88, 1.68], [0.19, 0.27, 0.17], ORANGE, 0.08);
  }
  // one arm behind the helmet, the other one holds the drink
  c.limb([-0.45, 1.45, -0.55], [-1.0, 1.75, -0.75], 0.19, 0.16, W, 0.12);
  c.limb([-1.0, 1.75, -0.75], [-0.5, 2.0, -1.05], 0.16, 0.14, W, 0.06);
  c.limb([0.45, 1.4, -0.5], [0.82, 1.05, -0.05], 0.19, 0.16, W, 0.12);
  c.limb([0.82, 1.05, -0.05], [0.72, 1.42, 0.38], 0.16, 0.14, W, 0.06);
  c.ball(0.72, 1.5, 0.44, 0.17, ORANGE, 0.05);
  c.tint((k, x, y, z) => {
    const band = (a: number, b: number) => a < b;
    if (band(Math.abs(z - 1.3), 0.05) || (Math.abs(x) > 0.72 && Math.abs(x) < 0.8 && z < 0 && y > 1)) k.set(ORANGE);
  });
  return (suit = c.skin());
}

/** The deck chair under a parasol. The parasol has already saved somebody once. */
export function holiday(ctx: Ctx, at: Spot): void {
  const { g, b, lamp } = stand(ctx, at);
  const { mats } = ctx;
  const wood = mats.get('wood', 0.7);
  const cloth = mats.get('cloth');
  const gloss = mats.get('gloss');
  const matte = mats.get('matte');
  const gold = mats.get('gold');
  const W = '#c98d4e';
  for (const s of [-1, 1]) {
    b.add(wood, rod([s * 0.8, 0.02, 0.75], [s * 0.8, 2.15, -1.35], 0.065), W);
    b.add(wood, rod([s * 0.7, 0.02, -1.0], [s * 0.7, 0.86, 1.62], 0.065), W);
    b.add(wood, rod([s * 0.78, 0.5, 0.25], [s * 0.78, 1.02, -0.2], 0.05), W);
  }
  for (const [y, z] of [[2.12, -1.32], [0.84, 1.58], [0.16, 0.62], [0.1, -0.86]]) b.add(wood, rod([-0.84, y, z], [0.84, y, z], 0.06), W);
  sling(b, cloth, [[0, 2.14, -1.36], [0, 1.1, -0.72], [0, 0.55, -0.02], [0, 0.6, 0.8], [0, 0.86, 1.6]], 1.36, [TEAL, '#f7fff9'], 9);
  // who's in it
  b.add(mats.get('cloth'), sunbather().clone(), (_x, _y, _z, c) => c.set('#f6f4ee'));
  b.add(gloss, new THREE.TorusGeometry(0.34, 0.07, 10, 28), ORANGE, [0, 1.62, -0.86], [0.85, 0, 0]);
  b.add(gloss, ball(0.47, 28, 20), '#f6f4ee', [0, 1.97, -1.05]);
  b.add(gold, ball(0.42, 28, 20), '#ffb84a', [0, 2.02, -0.94], [0, 0, 0], [0.96, 0.8, 0.94]);
  b.add(gloss, turned([[0.05, 0], [0.13, 0.3], [0.12, 0.3], [0.04, 0.04]], 16), '#ff5f8a', [0.72, 1.6, 0.44]);
  b.add(matte, rod([0.72, 1.7, 0.44], [0.84, 2.12, 0.4], 0.015, 5), '#ffd23f');
  // the parasol: ten pieces of cloth, scorched where the last ones landed
  b.at([1.15, 0, -0.75], [0.07, 0, -0.12]);
  b.add(wood, cyl(0.075, 0.065, 4.5, 12), W, [0, 2.1, 0]);
  const N = 10;
  for (let i = 0; i < N; i++) {
    const a0 = (i / N) * Math.PI * 2;
    for (const side of [1, -1]) {
      const p = new THREE.PlaneGeometry(1, 1, 8, 9);
      const q = p.attributes.position as THREE.BufferAttribute;
      for (let k = 0; k < q.count; k++) {
        const u = q.getX(k) + 0.5;
        const t = 0.5 - q.getY(k);
        const a = a0 + (u * Math.PI * 2) / N;
        // each piece hangs a little between its ribs, and the edge is cut in scallops
        const hang = Math.sin(u * Math.PI) * t * 0.13;
        const r = 2.55 * Math.sin(t * 1.12) / Math.sin(1.12) * (1 - hang * 0.32);
        const y = 4.55 - 1.15 * (1 - Math.cos(t * 1.25)) - hang - (t > 0.99 ? 0.2 * (0.6 + 0.4 * Math.sin(u * Math.PI)) : 0);
        q.setXYZ(k, Math.sin(a) * r, y + side * 0.012, Math.cos(a) * r);
      }
      if (side < 0) p.index!.array.reverse();
      p.computeVertexNormals();
      b.add(cloth, p, (x, y, z, c) => {
        c.set(i % 2 ? '#fff4e2' : ORANGE);
        for (const [bx, bz, br] of [[0.5, 1.3, 0.34], [-1.2, 0.5, 0.24], [1.6, -0.2, 0.2]]) c.lerp(new THREE.Color('#2a1c18'), 1 - THREE.MathUtils.smoothstep(Math.hypot(x - at0.x - bx, z - at0.z - bz), br * 0.5, br * 1.5));
        void y;
      });
    }
    b.add(matte, rod([0, 3.7, 0], [Math.sin(a0) * 1.5, 4.0, Math.cos(a0) * 1.5], 0.02, 4), '#8d8f98');
  }
  // … and the one that got stuck
  b.add(mats.get('stone', 1), rock(3, 0.9), fade('#2b2024', '#574a4a', 4.4, 5.2), [-0.35, 4.72, 0.35], [0.4, 0.8, 0.2], 0.52);
  b.at();
  const hot = g.localToWorld(v(0.75 + 0.02, 4.6, -0.05));
  moonKit(ctx).fairy.add(hot, '#ff6a1f', 1.5 * g.scale.x, 1.5, 3);
  lamp([0.95, 4.42, 0.1], '#ff8a3a', 0.2, 2.4, 1);
  // sun cream (one needs a lot of it here), a beach ball, a small table with a lamp
  const cream = moonKit(ctx).signs.plate(0.42, 0.5, board('#ff8430', '#ffffff', [[0.24, 'SOL'], [0.2, 'FAKTOR'], [0.3, '5000']]), 150);
  b.add(gloss, box(0.46, 0.78, 0.26, 0.1, 3), ORANGE, [-1.45, 0.4, 0.95], [0, 0.5, 0]);
  b.add(gloss, cyl(0.14, 0.12, 0.2, 14), '#fff6ea', [-1.45, 0.87, 0.95]);
  b.add(moonKit(ctx).signs.mat, cream, '#ffffff', [-1.45 + Math.sin(0.5) * 0.14, 0.42, 0.95 + Math.cos(0.5) * 0.14], [0, 0.5, 0]);
  const beach = new THREE.SphereGeometry(0.46, 30, 18);
  b.add(gloss, beach, (x, _y, z, c) => c.set([RED, '#fffaf0', '#2f8fe0', '#fffaf0', '#ffd23f', '#fffaf0'][(((Math.floor((Math.atan2(z - 1.5, x + 0.55) / Math.PI) * 3) % 6) + 6) % 6)]), [-0.55, 0.45, 2.55 - 1.05], [0, 0, 0]);
  b.into(g);
  ctx.solid(at.x, at.z, 1.7 * g.scale.x, 2.2);
}
const at0 = { x: 1.15 - 0.55, z: -0.75 + 0.3 };

/** The New Year table: kransekage (a tower of almond rings), champagne and glasses. */
export function partyTable(ctx: Ctx, at: Spot): void {
  const { g, b, lamp } = stand(ctx, at);
  const { mats } = ctx;
  const cloth = mats.get('cloth');
  const gloss = mats.get('gloss');
  const matte = mats.get('matte');
  const wax = mats.get('wax');
  const gold = mats.get('gold');
  // a round table with a cloth that falls in folds
  const c0 = new THREE.CylinderGeometry(1.25, 1.42, 1.5, 72, 6, true);
  const p = c0.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const t = 0.5 - p.getY(i) / 1.5;
    const w = 1 + t * 0.13 * Math.sin(a * 11);
    p.setX(i, p.getX(i) * w);
    p.setZ(i, p.getZ(i) * w);
  }
  c0.computeVertexNormals();
  b.add(cloth, c0, fade('#e9dfd2', '#fffaf0', 0, 1), [0, 0.78, 0]);
  b.add(cloth, turned([[0, 1.55], [1.2, 1.55], [1.25, 1.52]], 64), '#fffaf0');
  b.add(cloth, new THREE.CylinderGeometry(1.445, 1.455, 0.1, 72, 1, true), RED, [0, 0.16, 0]);
  // the cake
  b.add(gold, turned([[0.62, 1.58], [0.66, 1.62], [0, 1.6]], 32), GOLD, [-0.3, 0, 0]);
  for (let i = 0; i < 9; i++) {
    const r = 0.5 - i * 0.048;
    const y = 1.7 + i * 0.155;
    b.add(wax, new THREE.TorusGeometry(r, 0.088, 10, 32), i % 2 ? '#dba45c' : '#e4b26c', [-0.3, y, 0], [Math.PI / 2, 0, 0]);
    // icing that swings up and down round every ring
    const z: V3[] = [];
    for (let k = 0; k <= 30; k++) {
      const a = (k / 30) * Math.PI * 2;
      z.push([-0.3 + Math.cos(a) * (r + 0.078), y + 0.055 * Math.sin(a * 9), Math.sin(a) * (r + 0.078)]);
    }
    b.add(gloss, taper(z, [0.017, 0.017], 4, 90), '#ffffff');
  }
  b.add(wax, ball(0.11, 12, 9), '#e4b26c', [-0.3, 3.08, 0]);
  for (let i = 0; i < 7; i++) {
    const a = i * 0.9 + 0.35;
    const y = 1.86 + i * 0.17;
    const r = 0.58 - i * 0.055;
    const q: V3 = [-0.3 + Math.sin(a) * r, y, Math.cos(a) * r];
    b.add(matte, rod(q, [q[0] + Math.sin(a) * 0.12, y + 0.34, q[2] + Math.cos(a) * 0.12], 0.012, 4), '#f0e6d0');
    b.at([q[0] + Math.sin(a) * 0.11, y + 0.3, q[2] + Math.cos(a) * 0.11], [0, a - 0.5, 0]);
    b.add(matte, box(0.3, 0.2, 0.012, 0.003, 1), '#d4152c', [0.16, 0, 0]);
    b.add(matte, box(0.045, 0.202, 0.018, 0.003, 1), '#ffffff', [0.12, 0, 0]);
    b.add(matte, box(0.302, 0.045, 0.018, 0.003, 1), '#ffffff', [0.16, 0, 0]);
    b.at();
  }
  // champagne on ice, two glasses, a candle
  b.add(mats.get('metal', 0.6), turned([[0.26, 1.56], [0.33, 2.0], [0.36, 2.02], [0.3, 1.98], [0, 1.9]], 28), '#dfe3ec', [0.62, 0, -0.25]);
  b.at([0.62, 1.8, -0.25], [0.1, 0, -0.3]);
  b.add(gloss, turned([[0.16, 0], [0.17, 0.5], [0.13, 0.72], [0.065, 0.88], [0.06, 1.1]], 20), '#1f5a34');
  b.add(gold, turned([[0.075, 0.86], [0.072, 1.12], [0.09, 1.16], [0, 1.2]], 18), GOLD);
  b.at();
  for (const [x, z] of [[0.45, 0.62], [0.86, 0.42]]) {
    b.add(gloss, turned([[0.12, 1.56], [0.1, 1.575], [0.015, 1.6], [0.015, 1.84], [0.09, 1.95], [0.1, 2.16], [0.09, 2.16], [0.08, 1.96], [0, 1.9]], 16), '#ffe9a8', [x, 0, z]);
    lamp([x, 2.06, z], '#ffe08a', 0.12, 0.9, 1);
  }
  b.add(gold, turned([[0.13, 1.56], [0.05, 1.62], [0.06, 1.86]], 16), GOLD, [0.0, 0, 0.88]);
  b.add(wax, cyl(0.05, 0.045, 0.42, 12), RED, [0, 2.06, 0.88]);
  lamp([0, 2.36, 0.88], '#ffb040', 0.17, 2.6, 1);
  b.into(g);
  ctx.solid(at.x, at.z, 1.4 * g.scale.x, 2);
}

// ───────────────────────────── post, signs and washing ─────────────────────────────

export function letterBox(ctx: Ctx, at: Spot): void {
  const { g, b } = stand(ctx, at);
  const { signs } = moonKit(ctx);
  const { mats } = ctx;
  const gloss = mats.get('gloss');
  const matte = mats.get('matte');
  b.add(mats.get('wood', 0.7), box(0.24, 2.4, 0.24, 0.05, 2), '#a8713d', [0, 0.85, 0]);
  b.add(mats.get('wood', 0.7), rod([0, 1.1, 0], [0, 1.8, 0.55], 0.07), '#a8713d');
  const tunnel = (w: number, h: number, d: number, bevel: number) =>
    plate((s) => { s.moveTo(-w, -h); s.lineTo(w, -h); s.lineTo(w, h * 0.2); s.absarc(0, h * 0.2, w, 0, Math.PI, false); s.lineTo(-w, -h); }, d, bevel);
  b.add(gloss, tunnel(0.46, 0.42, 1.5, 0.05), TEAL, [0, 2.42, 0.12]);
  b.add(matte, tunnel(0.39, 0.36, 0.05, 0.01), '#17302f', [0, 2.42, 0.92]);
  // the lid hangs open: it's full
  b.add(gloss, tunnel(0.44, 0.4, 0.05, 0.03), TEAL, [0, 1.84, 1.24], [1.25, 0, 0]);
  for (const [x, y, r, c, d] of [[-0.12, 2.32, 0.2, '#fffaf0', 0.5], [0.1, 2.4, -0.15, '#ffe2c0', 0.62], [0.02, 2.55, 0.05, '#d9ecff', 0.45], [0.05, 2.2, 0.4, '#fffaf0', 0.7]] as const) b.add(matte, box(0.62, 0.05, 0.6, 0.01, 1), c, [x, y, 0.78 + d * 0.4], [0.12, r, r * 0.5]);
  b.add(matte, box(0.1, 0.09, 0.02, 0.005, 1), RED, [0.24, 2.43, 1.32]);
  b.add(gloss, box(0.07, 0.8, 0.07, 0.02, 1), RED, [0.56, 2.75, -0.1]);
  b.add(gloss, box(0.07, 0.3, 0.46, 0.03, 2), RED, [0.56, 3.05, 0.08]);
  for (const s of [-1, 1]) {
    b.add(signs.mat, signs.plate(1.2, 0.42, board('#ffd21e', '#1b1b22', [[0.36, 'REKLAMER'], [0.36, 'NEJ TAK']]), 130), '#ffffff', [s * 0.515, 2.24, 0.12], [0, (s * Math.PI) / 2, 0]);
  }
  // a parcel that was too big
  b.add(matte, box(0.95, 0.62, 0.72, 0.04, 2), '#c79a62', [0.95, 0.32, 0.55], [0, 0.4, 0]);
  b.add(matte, box(0.97, 0.63, 0.13, 0.02, 1), RED, [0.95, 0.325, 0.55], [0, 0.4, 0]);
  b.into(g);
  ctx.solid(at.x, at.z, 0.7 * g.scale.x, 3);
}

/** Which way to what one misses most. `arrows`: text, colour, direction (radians, 0 = towards +x), up or down. */
export function signpost(ctx: Ctx, at: Spot, arrows: { text: string; bg: string; ink: string; rot: number; tip?: number }[]): void {
  const { g, b, lamp } = stand(ctx, at);
  const { signs } = moonKit(ctx);
  const { mats } = ctx;
  const wood = mats.get('wood', 0.7);
  const top = 1.55 + arrows.length * 0.74;
  b.add(wood, cyl(0.15, 0.12, top + 1, 12), '#a8713d', [0, top / 2 - 0.3, 0]);
  b.add(mats.get('gold'), ball(0.2, 16, 12), GOLD, [0, top + 0.28, 0]);
  lamp([0, top + 0.32, 0], '#ffcf7a', 0.4, 0.9, 1);
  arrows.forEach((a, i) => {
    const y = top - 0.2 - i * 0.74;
    const L = 3.05;
    const H = 0.62;
    // the arrow sits off to one side of the post, and points there
    b.at([0, y, 0], [0, a.rot, a.tip ?? 0]);
    b.add(wood, plate((s) => { s.moveTo(-0.55, -H / 2); s.lineTo(L - 0.55, -H / 2); s.lineTo(L - 0.1, 0); s.lineTo(L - 0.55, H / 2); s.lineTo(-0.55, H / 2); s.lineTo(-0.38, 0); s.closePath(); }, 0.1, 0.03), a.bg, [0, 0, 0.2]);
    const face = board(a.bg, a.ink, [[0.72, a.text]]);
    b.add(signs.mat, signs.plate(L - 0.62, H * 0.86, face, 125), '#ffffff', [L / 2 - 0.75 + 0.02, 0, 0.292]);
    b.at();
  });
  // stones round the foot
  for (let i = 0; i < 6; i++) b.add(mats.get('stone', 2), rock(i % 3, 0.8), fade('#6d6b70', '#aaa6a2', 0, 0.35), [Math.cos(i * 1.05) * 0.42, 0.08, Math.sin(i * 1.05) * 0.42], [0, i, 0], 0.24);
  b.into(g);
  ctx.solid(at.x, at.z, 0.6 * g.scale.x, 4);
}

let hung: THREE.BufferGeometry | null = null;
/** A space suit without anybody in it, hanging by the shoulders (origin = where the pegs are). */
function emptySuit(): THREE.BufferGeometry {
  if (hung) return hung;
  const W = '#f6f4ee';
  const c = new Clay([-1.0, -2.75, -0.5], [1.0, 0.15, 0.55], 0.062);
  c.egg([0, -0.75, 0], [0.5, 0.66, 0.26], W, 0);
  for (const s of [-1, 1]) {
    c.limb([s * 0.4, -0.3, 0], [s * 0.68, -1.0, 0.04], 0.19, 0.17, W, 0.12);
    c.limb([s * 0.68, -1.0, 0.04], [s * 0.66, -1.45, 0.1], 0.17, 0.14, W, 0.05);
    c.ball(s * 0.66, -1.6, 0.12, 0.16, ORANGE, 0.05);
    c.limb([s * 0.22, -1.2, 0], [s * 0.26, -1.85, 0.03], 0.24, 0.21, W, 0.12);
    c.limb([s * 0.26, -1.85, 0.03], [s * 0.25, -2.3, 0], 0.21, 0.19, W, 0.05);
    c.egg([s * 0.26, -2.46, 0.08], [0.19, 0.16, 0.27], ORANGE, 0.07);
  }
  c.scoop([0, -0.06, 0], [0.24, 0.2, 0.16], '#6a6f80', 0.05);
  c.box([0, -0.72, 0.24], [0.26, 0.17, 0.08], 0.04, '#c9ced8', 0.02);
  c.tint((k, x, y) => {
    if (Math.abs(y + 0.36) < 0.05 && Math.abs(x) < 0.42) k.set(RED);
    if (Math.abs(y + 1.72) < 0.05) k.set(TEAL);
    if (Math.abs(x) > 0.5 && Math.abs(y + 0.88) < 0.05) k.set(TEAL);
  });
  return (hung = c.skin());
}

/** The washing: a space suit, long johns, a Christmas jumper and socks that don't match. */
export function washing(ctx: Ctx, at: Spot, len = 7.2): void {
  const { g, b } = stand(ctx, at);
  const { mats } = ctx;
  const metal = mats.get('metal', 1);
  const knit = mats.get('knit', 0.8);
  const cloth = mats.get('cloth');
  const wood = mats.get('wood', 0.5);
  const H = 3.3;
  const ends = [-1, 1].map((s) => {
    const w = g.localToWorld(v((s * len) / 2, 0, 0));
    const y = ctx.heightAt(w.x, w.z) - g.position.y;
    b.add(metal, rod([(s * len) / 2, y - 0.6, 0], [(s * len) / 2, H, 0], 0.085, 10), '#c9ccd6');
    b.add(metal, rod([(s * len) / 2, H - 0.05, -0.55], [(s * len) / 2, H - 0.05, 0.55], 0.06, 8), '#c9ccd6');
    return v((s * len) / 2, H, 0.4);
  });
  const line = (z: number) => sag(ends[0].clone().setZ(z), ends[1].clone().setZ(z), 0.22, 24);
  for (const z of [0.4, -0.4]) b.add(mats.get('matte'), taper(line(z).map((p): V3 => [p.x, p.y, p.z]), [0.018, 0.018], 4, 20), '#f2efe6');
  const yAt = (x: number) => H - 0.22 * (1 - ((2 * x) / len) ** 2);
  const peg = (x: number) => b.add(wood, box(0.07, 0.24, 0.1, 0.02, 1), '#e0a860', [x, yAt(x) - 0.03, 0.4]);
  const swing: { m: THREE.Object3D; k: number }[] = [];
  const hang = (x: number, fill: (q: Build) => void, pegs: number[], k: number) => {
    const q = new Build();
    fill(q);
    const o = new THREE.Group();
    o.position.set(x, yAt(x), 0.4);
    q.into(o);
    g.add(o);
    for (const p of pegs) peg(x + p);
    swing.push({ m: o, k });
  };
  hang(-len * 0.31, (q) => void q.add(cloth, emptySuit().clone(), suitPaint(emptySuit())), [-0.36, 0.36], 0);
  // long johns with a flap at the back
  hang(-len * 0.075, (q) => {
    const legs = plate((s) => { s.moveTo(-0.44, 0); s.lineTo(0.44, 0); s.lineTo(0.46, -0.6); s.lineTo(0.5, -1.75); s.lineTo(0.17, -1.78); s.lineTo(0.03, -0.8); s.lineTo(-0.03, -0.8); s.lineTo(-0.17, -1.78); s.lineTo(-0.5, -1.75); s.lineTo(-0.46, -0.6); s.closePath(); }, 0.08, 0.06);
    q.add(cloth, cut(legs, 0.11), stripes(['#ffffff', '#f06a78'], 0.13));
    q.add(cloth, box(0.42, 0.34, 0.06, 0.03, 2), '#ffffff', [0, -0.46, 0.13]);
    for (const x of [-0.15, 0.15]) q.add(mats.get('gloss'), ball(0.035, 8, 6), '#2b2d38', [x, -0.34, 0.17]);
  }, [-0.34, 0.34], 1);
  // the jumper everybody's aunt has knitted
  hang(len * 0.165, (q) => {
    const j = plate((s) => { s.moveTo(-0.2, -0.02); s.quadraticCurveTo(0, -0.16, 0.2, -0.02); s.lineTo(0.52, -0.06); s.lineTo(1.05, -0.95); s.lineTo(0.78, -1.1); s.lineTo(0.5, -0.66); s.lineTo(0.52, -1.42); s.lineTo(-0.52, -1.42); s.lineTo(-0.5, -0.66); s.lineTo(-0.78, -1.1); s.lineTo(-1.05, -0.95); s.lineTo(-0.52, -0.06); s.closePath(); }, 0.1, 0.07);
    q.add(knit, cut(j, 0.09), (_x, y, _z, c) => c.set(y < -1.3 || (y < -0.4 && y > -0.52) || (y < -0.82 && y > -0.94) ? '#fff6ea' : '#1f8a5a'));
    for (let i = -2; i <= 2; i++) q.add(cloth, cone(0.09, 0.2, 5), RED, [i * 0.19, -0.67, 0.12], [0, 0, 0], [1, 1, 0.3]);
  }, [-0.42, 0.42], 2);
  for (const [i, x] of [0.345, 0.43].entries()) {
    hang(len * x, (q) => {
      const s1 = plate((s) => { s.moveTo(-0.13, 0); s.lineTo(0.13, 0); s.lineTo(0.13, -0.52); s.quadraticCurveTo(0.15, -0.62, 0.34, -0.68); s.quadraticCurveTo(0.42, -0.86, 0.22, -0.88); s.lineTo(-0.02, -0.84); s.quadraticCurveTo(-0.15, -0.8, -0.13, -0.52); s.closePath(); }, 0.07, 0.05);
      q.add(knit, cut(s1, 0.07), i ? stripes(['#ffc93c', '#3a56c9'], 0.11) : (_x, y, _z, c) => c.set(y > -0.14 ? '#fff6ea' : y < -0.7 ? '#fff6ea' : RED));
    }, [0], 3 + i);
  }
  b.into(g);
  // a very small wind of its own (nobody can explain it)
  ctx.animate((_dt, t) => {
    for (const s of swing) s.m.rotation.set(Math.sin(t * 0.9 + s.k * 1.7) * 0.07, Math.sin(t * 0.6 + s.k) * 0.09, Math.sin(t * 0.75 + s.k * 2.3) * 0.025);
  });
  for (const s of [-1, 1]) {
    const w = g.localToWorld(v((s * len) / 2, 0, 0));
    ctx.solid(w.x, w.z, 0.3, 3);
  }
}
/** Clay already has its colours: this hands them on to Build, point by point. */
function suitPaint(geo: THREE.BufferGeometry): Paint {
  const c0 = geo.attributes.color;
  const idx = geo.index!;
  let i = 0;
  return (_x, _y, _z, c) => {
    const k = idx.getX(i++);
    c.setRGB(c0.getX(k), c0.getY(k), c0.getZ(k));
  };
}
/** Cut a flat shape into bands, so stripes painted on its corners get sharp edges. */
function cut(g: THREE.BufferGeometry, step: number): THREE.BufferGeometry {
  let tris: number[][] = [];
  const src = g.index ? g.toNonIndexed() : g;
  const p = src.attributes.position;
  const n = src.attributes.normal;
  for (let i = 0; i < p.count; i += 3) tris.push([0, 1, 2].flatMap((k) => [p.getX(i + k), p.getY(i + k), p.getZ(i + k), n.getX(i + k), n.getY(i + k), n.getZ(i + k)]));
  // halve the longest side until every piece is small
  for (let round = 0; round < 12; round++) {
    const next: number[][] = [];
    let more = false;
    for (const t of tris) {
      const at = (k: number) => t.slice(k * 6, k * 6 + 6);
      const P = [at(0), at(1), at(2)];
      const L = [0, 1, 2].map((k) => Math.hypot(P[k][0] - P[(k + 1) % 3][0], P[k][1] - P[(k + 1) % 3][1], P[k][2] - P[(k + 1) % 3][2]));
      const m = L.indexOf(Math.max(...L));
      if (L[m] <= step) {
        next.push(t);
        continue;
      }
      more = true;
      const [a, b, c] = [P[m], P[(m + 1) % 3], P[(m + 2) % 3]];
      const h = a.map((x, k) => (x + b[k]) / 2);
      next.push([...a, ...h, ...c], [...h, ...b, ...c]);
    }
    tris = next;
    if (!more) break;
  }
  const out = new THREE.BufferGeometry();
  const all = tris.flat();
  const pos: number[] = [];
  const nor: number[] = [];
  for (let i = 0; i < all.length; i += 6) {
    pos.push(all[i], all[i + 1], all[i + 2]);
    nor.push(all[i + 3], all[i + 4], all[i + 5]);
  }
  out.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return out;
}

// ───────────────────────────── what the Moon is made of ─────────────────────────────

let cheese: { crust: THREE.BufferGeometry; inside: THREE.BufferGeometry } | null = null;
/** A hill whose front has come off: grey crust outside, cheese inside. About 4.4 units in radius. */
function cheeseHill(): NonNullable<typeof cheese> {
  if (cheese) return cheese;
  const c = new Clay([-5, -1.1, -4.6], [5, 2.6, 4.4], 0.125);
  const hill = { at: [0, -1.5, -0.7], r: [4.7, 3.7, 3.9] };
  const over = (x: number, y: number, z: number) => {
    const [a, b, e] = [(x - hill.at[0]) / hill.r[0], (y - hill.at[1]) / hill.r[1], (z - hill.at[2]) / hill.r[2]];
    return (Math.hypot(a, b, e) - 1) * 3.4;
  };
  c.egg(hill.at as V3, hill.r as V3, '#a5a19d', 0);
  c.warp((d, x, y, z) => d + 0.09 * Math.sin(x * 1.9 + z) * Math.cos(z * 2.3 - y) + 0.05 * Math.sin(x * 4.1 - z * 3.3));
  // the bite
  c.scoop([0.1, 1.35, 1.75], [3.35, 2.25, 2.95], '#ffc53a', 0.12);
  const holes: [number, number, number, number][] = [[-1.55, 0.35, -0.85, 0.62], [0.5, 0.75, -1.35, 0.78], [2.05, 0.4, -0.45, 0.5], [-0.55, -0.35, 0.15, 0.42], [1.25, -0.4, 0.55, 0.55], [-2.35, 0.25, 0.45, 0.42], [-0.6, 1.35, -1.35, 0.3], [1.7, 1.25, -1.15, 0.34], [-1.3, -0.6, 1.35, 0.5], [0.35, -0.85, 1.75, 0.36], [2.45, -0.05, 1.0, 0.33], [-2.2, 1.1, -0.35, 0.26], [-0.1, 0.1, -0.75, 0.2], [0.95, 0.15, -0.55, 0.17], [2.75, 0.75, 0.35, 0.24], [-2.75, -0.05, 1.5, 0.28]];
  for (const [x, y, z, r] of holes) c.scoop([x, y, z], [r, r, r], '#f09a1c', 0.05);
  c.tint((k, x, y, z) => {
    // a rind: where the bite is close to the outside
    const deep = -over(x, y, z);
    if (deep < 0.34 && deep > 0.02) k.lerp(rind.set(deep < 0.2 ? '#7d766f' : '#c98a34'), 0.9);
  });
  const g = c.skin();
  // the grey outside is ground, the rest is cheese
  const p = g.attributes.position;
  const col = g.attributes.color;
  const parts: [number[], number[]] = [[], []];
  const idx = g.index!;
  for (let i = 0; i < idx.count; i += 3) {
    let warm = 0;
    for (let k = 0; k < 3; k++) warm += col.getX(idx.getX(i + k)) - col.getZ(idx.getX(i + k));
    const list = parts[warm / 3 > 0.1 ? 1 : 0];
    for (let k = 0; k < 3; k++) list.push(idx.getX(i + k));
  }
  const pick = (index: number[]) => {
    const q = new THREE.BufferGeometry();
    q.setAttribute('position', p.clone());
    q.setAttribute('normal', g.attributes.normal.clone());
    q.setAttribute('color', col.clone());
    q.setIndex(index);
    return mergeVertices(q);
  };
  return (cheese = { crust: pick(parts[0]), inside: pick(parts[1]) });
}
const rind = new THREE.Color();

/** The Moon IS made of cheese. There's a fence around it, a slicer in it, and somebody has already moved in. */
export function cheeseMine(ctx: Ctx, at: Spot, ground: THREE.Material): void {
  const { g, b, lamp } = stand(ctx, at);
  const { signs } = moonKit(ctx);
  const { mats } = ctx;
  const { crust, inside } = cheeseHill();
  const shell = new THREE.Mesh(crust, ground);
  const soft = mats.get('wax');
  const body = new THREE.Mesh(inside, soft);
  g.add(shell, body);
  const gloss = mats.get('gloss');
  const matte = mats.get('matte');
  const wood = mats.get('wood', 0.7);
  const stone = mats.get('stone', 2);
  // pieces of crust that fell off, and crumbs
  for (const [x, z, s, r] of [[-3.3, 2.5, 0.62, 1], [-2.3, 3.35, 0.42, 2], [3.4, 2.2, 0.55, 3], [2.5, 3.2, 0.36, 4], [0.9, 3.75, 0.3, 5]]) b.add(stone, rock(r % 3, 0.8), fade('#6d6b70', '#aaa6a2', 0, 0.6), [x, s * 0.3, z], [r, r * 2, 0.3], [s, s * 0.42, s * 0.8]);
  for (const [x, z, s] of [[-1.5, 3.0, 0.24], [0.2, 3.3, 0.17], [1.6, 2.9, 0.2], [-0.5, 3.8, 0.12], [2.0, 3.7, 0.13]]) b.add(soft, rock(1, 0.9), '#ffc53a', [x, s * 0.5, z], [x, z, 0], s);
  // the fence
  const R = 4.55;
  const posts: THREE.Vector3[] = [];
  for (let i = 0; i <= 7; i++) {
    const a = -1.45 + (i / 7) * 2.9;
    const w = g.localToWorld(v(Math.sin(a) * R, 0, Math.cos(a) * R));
    const y = ctx.heightAt(w.x, w.z) - g.position.y;
    const q = v(Math.sin(a) * R, y, Math.cos(a) * R);
    posts.push(q);
    b.add(wood, box(0.16, 1.15, 0.16, 0.04, 2), '#c98d4e', [q.x, y + 0.4, q.z], [0, a, (i % 2 ? 1 : -1) * 0.05]);
    b.add(gloss, ball(0.12, 12, 8), RED, [q.x, y + 1.02, q.z]);
  }
  for (let i = 0; i < 7; i++) {
    if (i === 3) continue; // (the way in)
    const line = sag(posts[i].clone().add(v(0, 0.82, 0)), posts[i + 1].clone().add(v(0, 0.82, 0)), 0.16, 8);
    b.add(mats.get('cloth'), taper(line.map((p): V3 => [p.x, p.y, p.z]), [0.045, 0.045], 6, 12), stripes([RED, '#fff6ea'], 0.24, 'x'));
  }
  // the notice
  const s0 = posts[2];
  b.at([s0.x - 0.1, s0.y, s0.z + 0.15], [0, -0.35, 0]);
  b.add(wood, box(0.14, 2.3, 0.12, 0.03, 1), '#c98d4e', [0, 0.95, -0.1]);
  b.add(wood, box(2.3, 1.3, 0.12, 0.06, 2), '#fff3d6', [0, 1.95, 0]);
  b.add(signs.mat, signs.plate(2.12, 1.12, board('#fff3d6', '#3a2a1a', [[0.34, 'ÆGTE OST'], [0.17, 'Spis kun lidt ad gangen.'], [0.17, 'Vi bor her.']]), 120), '#ffffff', [0, 1.95, 0.068]);
  b.at();
  // the slicer, and the slice it's in the middle of
  b.at([1.75, 1.45, -0.75], [0.35, 0.3, -0.75]);
  b.add(gloss, turned([[0.05, 0], [0.13, 0.2], [0.11, 0.75], [0.14, 1.0], [0, 1.08]], 16), RED, [0, 0.55, 0]);
  const metal = mats.get('metal', 1);
  b.add(metal, taper([[0, 0.62, 0], [0, 0.1, 0], [-0.42, -0.02, 0], [-0.44, -0.6, 0]], [0.045, 0.04], 8, 16), '#dfe3ec');
  b.add(metal, taper([[0, 0.62, 0], [0, 0.1, 0], [0.42, -0.02, 0], [0.44, -0.6, 0]], [0.045, 0.04], 8, 16), '#dfe3ec');
  b.at();
  const curl = new THREE.PlaneGeometry(0.85, 1, 4, 24);
  const cp = curl.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < cp.count; i++) {
    const t = 0.5 - cp.getY(i);
    const a = t * 5.2;
    const r = 0.36 - t * 0.17;
    cp.setXYZ(i, cp.getX(i), Math.cos(a) * r, Math.sin(a) * r);
  }
  curl.computeVertexNormals();
  const back = curl.clone();
  back.index!.array.reverse();
  back.computeVertexNormals();
  for (const q of [curl, back]) b.add(soft, q, '#ffd760', [1.35, 1.62, -0.3], [0.2, 0.3, 0.1]);

  // the residents
  const helmets = new Build();
  const clear = clearGlass({ color: '#dff4ff', body: 0.04, edge: 0.5 });
  const mouse = (p: V3, rot: number, s: number, fur: string, hat: boolean, food: boolean) => {
    b.at(p, [0, rot, 0], s);
    b.add(matte, ball(0.34, 18, 14), fur, [0, 0.3, -0.12], [0, 0, 0], [0.9, 0.95, 1.1]);
    b.add(matte, ball(0.25, 18, 14), fur, [0, 0.72, 0.1], [0, 0, 0], [1, 0.92, 1.08]);
    b.add(matte, cone(0.12, 0.2, 12), fur, [0, 0.67, 0.38], [Math.PI / 2, 0, 0]);
    b.add(gloss, ball(0.05, 8, 6), '#ff7f9a', [0, 0.68, 0.48]);
    for (const e of [-1, 1]) {
      b.add(matte, cyl(0.17, 0.17, 0.045, 16), fur, [e * 0.23, 0.95, 0.02], [Math.PI / 2, 0, e * 0.2]);
      b.add(matte, cyl(0.115, 0.115, 0.05, 14), '#ffb3c0', [e * 0.23, 0.95, 0.03], [Math.PI / 2, 0, e * 0.2]);
      b.add(gloss, ball(0.045, 8, 6), '#17151c', [e * 0.11, 0.78, 0.31]);
      b.add(matte, ball(0.08, 8, 6), '#ffb3c0', [e * 0.16, 0.06, 0.18], [0, 0, 0], [1, 0.6, 1.5]);
      b.add(matte, rod([e * 0.2, 0.42, 0.1], [e * 0.13, 0.42, 0.33], 0.05, 6), fur);
    }
    b.add(matte, taper([[0, 0.15, -0.4], [0.1, 0.1, -0.7], [0.35, 0.16, -0.9], [0.5, 0.4, -0.85]], [0.045, 0.02], 6, 12), '#ffb3c0');
    if (food) b.add(soft, rock(0, 0.9), '#ffc53a', [0, 0.44, 0.42], [0.4, 0.2, 0], 0.15);
    if (hat) b.add(gloss, cone(0.13, 0.32, 14), stripes([TEAL, '#fff6ea'], 0.09), [0, 1.42, 0.05]);
    b.at();
    helmets.at(p, [0, rot, 0], s);
    helmets.add(clear, ball(0.46, 24, 18), '#ffffff', [0, 0.8, 0.12]);
    helmets.at();
  };
  mouse([-1.42, -0.18, -0.35], 0.5, 0.95, '#cfcbd2', false, true);
  mouse([1.05, -0.42, 1.15], -0.5, 0.9, '#a98e78', true, false);
  mouse([-2.5, 0.0, 3.15], 2.2, 0.85, '#8f8c96', false, false);
  for (const m of helmets.into(g)) {
    (m.material as THREE.Material).vertexColors = false;
    m.renderOrder = 2;
  }
  // light in the biggest hole: somebody is at home
  lamp([0.5, 0.82, -1.75], '#ffb14a', 1.1, 0.55, 3);
  b.into(g);
  ctx.solid(at.x, at.z, 4 * g.scale.x, 2);
}

// ───────────────────────────── stones and crystals ─────────────────────────────

const rocks: THREE.BufferGeometry[] = [];
/** A stone with flat sides and worn edges (three kinds; `k` picks one). Radius about 1. */
export function rock(k: number, rough = 1): THREE.BufferGeometry {
  if (!rocks[k]) {
    const g = mergeVertices(new THREE.IcosahedronGeometry(1, 4).deleteAttribute('normal').deleteAttribute('uv'));
    // cut by planes in fixed "random" directions
    let s = 17 + k * 101;
    const next = () => ((s = (s * 16807) % 2147483647) / 2147483647);
    const cuts = [...Array(13).keys()].map(() => ({ n: v(next() * 2 - 1, next() * 1.6 - 0.8, next() * 2 - 1).normalize(), d: 0.62 + next() * 0.3 }));
    const p = g.attributes.position as THREE.BufferAttribute;
    const q = new THREE.Vector3();
    for (let i = 0; i < p.count; i++) {
      q.fromBufferAttribute(p, i).normalize();
      let r = 1.12;
      for (const c of cuts) {
        const a = q.dot(c.n);
        if (a > 0.05) r = Math.min(r, c.d / a);
      }
      r *= 1 + 0.02 * Math.sin(q.x * 13 + k) * Math.sin(q.z * 11) * rough;
      p.setXYZ(i, q.x * r, q.y * r, q.z * r);
    }
    g.computeVertexNormals();
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(p.count * 2), 2));
    rocks[k] = g;
  }
  return rocks[k].clone();
}

/** Stones with dust on top, in many places. */
export function stones(ctx: Ctx, places: Placement[], kinds = 3): void {
  const m = ctx.mats.get('stone', 2.2, { bump: 0.7, tint: 0.5 });
  for (let k = 0; k < kinds; k++) {
    const mine = places.filter((_, i) => i % kinds === k);
    if (!mine.length) continue;
    const b = new Build();
    b.add(m, rock(k), fade('#5c5a60', '#b3afa9', -0.5, 0.75), [0, 0.28, 0], [0, 0, 0], [1, 0.78, 1]);
    ctx.add(b.many(mine, ctx.rng, ['#ffffff', '#e4e0dc', '#c9c7cc', '#f3ece2']));
  }
}

/** Crystals that grow out of the ground, in one of two colours. One shape per call, in many places. */
export function crystals(ctx: Ctx, places: Placement[], color: 'teal' | 'pink', n = 8): void {
  if (!places.length) return;
  const { crystal: mat, fairy } = moonKit(ctx);
  const { rng } = ctx;
  const [lo, hi, light] = color === 'teal' ? ['#0c6f7c', '#58ffe6', '#2fe6d2'] : ['#7a1470', '#ff7ad9', '#ff4fc0'];
  const b = new Build();
  for (let i = 0; i < n; i++) {
    const a = i * 2.4 + rng.range(-0.3, 0.3);
    const out = i === 0 ? 0 : 0.28 + 0.62 * Math.sqrt(i / n);
    const h = (i === 0 ? 2.6 : rng.range(0.9, 2.1) * (1.15 - out * 0.45));
    const r = 0.15 + h * 0.085;
    b.add(mat, crystal(r, h), fade(lo, hi, 0, h * 0.9), [Math.cos(a) * out, -0.15, Math.sin(a) * out], [Math.sin(a) * out * 0.62, i, -Math.cos(a) * out * 0.62]);
  }
  ctx.add(b.many(places, rng));
  for (const p of places) fairy.add(v(p.x, p.y + 0.7 * p.scale, p.z), light, 1.9 * p.scale, 0.42, 3);
}

/** Boxes people haven't unpacked yet. */
export function crates(ctx: Ctx, places: Placement[], label: string, color: string): void {
  const { signs } = moonKit(ctx);
  const { mats } = ctx;
  const b = new Build();
  const gloss = mats.get('gloss');
  b.add(gloss, box(1.7, 1.25, 1.25, 0.12, 3), color, [0, 0.62, 0]);
  for (const x of [-0.62, 0.62]) b.add(mats.get('matte'), box(0.2, 1.3, 1.3, 0.05, 1), '#3a3c48', [x, 0.63, 0]);
  const face = board('#fff6ea', '#22222a', [[0.62, label]]);
  for (const s of [1, -1]) b.add(signs.mat, signs.plate(0.94, 0.42, face, 90), '#ffffff', [0, 0.7, s * 0.632], [0, s > 0 ? 0 : Math.PI, 0]);
  ctx.add(b.many(places, ctx.rng));
}

// ───────────────────────────── tracks ─────────────────────────────

/** Lay a small plate on the ground: where, which way, and leaning like the ground does. */
function lay(ctx: Ctx, x: number, z: number, turn: number, out: THREE.Matrix4, sx: number, sz: number, lift = 0.02): void {
  const e = 0.3;
  const n = v(ctx.heightAt(x - e, z) - ctx.heightAt(x + e, z), 2 * e, ctx.heightAt(x, z - e) - ctx.heightAt(x, z + e)).normalize();
  const q = new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), n).multiply(new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), turn));
  out.compose(v(x, ctx.heightAt(x, z), z).addScaledVector(n, lift), q, v(sx, 1, sz));
}

const onGround = (map: THREE.Texture) => new THREE.MeshStandardMaterial({ map, transparent: true, depthWrite: false, roughness: 1, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 });

/** Boot prints along lines: somebody has walked (or hopped) there. */
export function bootPrints(ctx: Ctx, walks: { path: [number, number][]; step?: number; hop?: boolean }[]): void {
  const map = canvasTex(64, 128, (c, w, h) => {
    const sole = (grow: number) => {
      c.beginPath();
      c.ellipse(w * 0.5, h * 0.3, w * 0.33 + grow, h * 0.24 + grow, 0, Math.PI, 0);
      c.lineTo(w * 0.72 + grow, h * 0.62);
      c.ellipse(w * 0.5, h * 0.8, w * 0.24 + grow, h * 0.15 + grow, 0, 0, Math.PI);
      c.closePath();
    };
    c.filter = 'blur(1.5px)';
    c.fillStyle = 'rgba(222,218,212,.55)';
    sole(3.5);
    c.fill();
    c.fillStyle = 'rgba(38,38,46,.85)';
    sole(0);
    c.fill();
    c.save();
    sole(-2);
    c.clip();
    c.fillStyle = 'rgba(205,200,194,.85)';
    for (let y = 8; y < h - 8; y += 9) c.fillRect(0, y, w, 4);
    c.restore();
  });
  const list: THREE.Matrix4[] = [];
  for (const { path, step = 0.95, hop } of walks) {
    const line = new THREE.CatmullRomCurve3(path.map(([x, z]) => v(x, 0, z)));
    const n = Math.floor(line.getLength() / step);
    for (let i = 0; i <= n; i++) {
      const p = line.getPointAt(i / n);
      const d = line.getTangentAt(i / n);
      const turn = Math.atan2(d.x, d.z) + Math.PI;
      // hopping leaves pairs, walking left and right
      for (const s of hop ? [-1, 1] : [i % 2 ? 1 : -1]) {
        const m = new THREE.Matrix4();
        lay(ctx, p.x + d.z * s * 0.2, p.z - d.x * s * 0.2, turn + s * -0.12, m, 0.36, 0.74);
        list.push(m);
      }
    }
  }
  const im = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), onGround(map), list.length);
  list.forEach((m, i) => im.setMatrixAt(i, m));
  im.userData.noCast = true;
  im.computeBoundingSphere();
  ctx.add(im);
}

/** The marks of the rover's wheels along lines. */
export function wheelTracks(ctx: Ctx, paths: [number, number][][], gauge = 1.45, width = 0.62): void {
  const map = canvasTex(
    64,
    64,
    (c, w, h) => {
      const g = c.createLinearGradient(0, 0, w, 0);
      g.addColorStop(0, 'rgba(210,205,200,0)');
      g.addColorStop(0.1, 'rgba(210,205,200,.5)');
      g.addColorStop(0.2, 'rgba(52,52,60,.62)');
      g.addColorStop(0.8, 'rgba(52,52,60,.62)');
      g.addColorStop(0.9, 'rgba(210,205,200,.5)');
      g.addColorStop(1, 'rgba(210,205,200,0)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      // treads: arrows that point the way it went
      c.strokeStyle = 'rgba(190,186,180,.75)';
      c.lineWidth = 6;
      for (const y of [-16, 16, 48, 80]) {
        c.beginPath();
        c.moveTo(w * 0.22, y + 12);
        c.lineTo(w * 0.5, y - 4);
        c.lineTo(w * 0.78, y + 12);
        c.stroke();
      }
    },
    { repeat: [1, 1] },
  );
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const path of paths) {
    const line = new THREE.CatmullRomCurve3(path.map(([x, z]) => v(x, 0, z)));
    const len = line.getLength();
    const n = Math.ceil(len / 0.45);
    for (const s of [-1, 1]) {
      const first = pos.length / 3;
      for (let i = 0; i <= n; i++) {
        const p = line.getPointAt(i / n);
        const d = line.getTangentAt(i / n);
        for (const e of [-1, 1]) {
          const o = s * gauge + (e * width) / 2;
          const [x, z] = [p.x + d.z * o, p.z - d.x * o];
          pos.push(x, ctx.heightAt(x, z) + 0.025, z);
          uv.push(e * 0.5 + 0.5, ((i / n) * len) / 0.62);
        }
        if (i < n) {
          const q = first + i * 2;
          idx.push(q, q + 2, q + 1, q + 1, q + 2, q + 3);
        }
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  // whichever way round the strip came out, its light side is up
  const nor = g.attributes.normal as THREE.BufferAttribute;
  if (nor.getY(0) < 0) {
    g.index!.array.reverse();
    g.computeVertexNormals();
  }
  const m = new THREE.Mesh(g, onGround(map));
  m.userData.noCast = true;
  ctx.add(m);
}

export { regolith };
export type { Rng };
