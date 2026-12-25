import * as THREE from 'three';
import { clearGlass } from '../engine/gfx/materials.ts';
import type { ExtraId, HairId, HatId } from './looks.ts';
import { Bag, ball, cone, cyl, dome, pill, plate, ring, star, taper, turned, type Paint } from './shapes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Hair, hats and glasses. Everything is placed around the middle of the head
//  (radius R), nose towards +z. Moving parts (propeller, ufo, candle) get a
//  group of their own and a little animation.
// ─────────────────────────────────────────────────────────────────────────────

export const R = 0.43;

export interface Moving {
  obj: THREE.Object3D;
  update(t: number, dt: number): void;
}
export type MatFor = (kind: 'cloth' | 'skin' | 'metal' | 'glow') => THREE.Material;

const mix = (a: string, b: string): ((k: number, out: THREE.Color) => void) => {
  const A = new THREE.Color(a);
  const B = new THREE.Color(b);
  return (k, out) => void out.copy(A).lerp(B, THREE.MathUtils.clamp(k, 0, 1));
};

/** Hats that hide the top of the head: the hair must not stick through. */
const COVERS = new Set<HatId>(['raket', 'kransekage', 'krone', 'viking', 'trold', 'pirat', 'propel', 'astro', 'kok', 'hojhat', 'cowboy', 'bae', 'kage', 'fest', 'and']);

export function addHair(bag: Bag, hair: HairId, color: string, hat: HatId): void {
  if (hair === 'skaldet') return;
  const covered = COVERS.has(hat);
  const shade = mix(new THREE.Color(color).multiplyScalar(0.62).getStyle(), color);
  const c: Paint = (x, y, z, out) => {
    shade(0.45 + y * 0.9 + Math.sin(x * 34 + z * 13) * 0.14, out);
  };
  const cap = (r = 1.07, angle = 1.42, tilt = -0.42) => bag.add(dome(R * r, angle, 30, 14), c, [0, 0.005, -0.012], [tilt, 0, 0]);
  const fringe = (n = 5, len = 0.1) => {
    for (let i = 0; i < n; i++) {
      const a = (i / (n - 1) - 0.5) * 1.5;
      bag.add(ball(0.105, 12, 8), c, [Math.sin(a) * R * 0.94, 0.225 - Math.abs(a) * 0.05, Math.cos(a) * R * 0.86], [0.5, a, 0], [1, len * 7, 0.7]);
    }
  };
  switch (hair) {
    case 'kort':
      cap();
      fringe(6, 0.09);
      if (!covered) for (const [x, z, h] of [[-0.1, 0.02, 0.12], [0.06, -0.02, 0.14], [0.02, 0.12, 0.12]]) bag.add(ball(0.15, 12, 8), c, [x, R * 0.98, z], [0, 0, 0], [1.1, h * 5, 1.1]);
      break;
    case 'pigget': {
      cap(1.06);
      const rows = covered ? [[1.35, 9]] : [[0.25, 3], [0.7, 7], [1.15, 9]];
      for (const [th, n] of rows) {
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2 + th * 2;
          if (Math.cos(a) > 0.55 && th > 1) continue; // not in the eyes
          const d = new THREE.Vector3(Math.sin(a) * Math.sin(th), Math.cos(th), Math.cos(a) * Math.sin(th));
          const q = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d));
          bag.add(cone(0.1, 0.3, 9), c, [d.x * R * 1.18, d.y * R * 1.18, d.z * R * 1.18 - 0.02], [q.x, q.y, q.z]);
        }
      }
      break;
    }
    case 'krollet':
    case 'afro': {
      const big = hair === 'afro';
      cap(1.05, 1.5, -0.5);
      const n = big ? 60 : 46;
      for (let i = 0; i < n; i++) {
        const k = (i + 0.5) / n;
        const th = Math.acos(1 - k * 1.55);
        const a = i * 2.39996;
        const x = Math.sin(a) * Math.sin(th);
        const y = Math.cos(th);
        const z = Math.cos(a) * Math.sin(th);
        if (z > 0.3 && y < 0.62) continue; // the face stays free
        if (covered && y > 0.42) continue;
        const r = big ? 0.17 : 0.105;
        const o = big ? 1.22 : 1.06;
        bag.add(ball(r + Math.sin(i * 7) * 0.018, 9, 7), c, [x * R * o, y * R * o + 0.01, z * R * o - 0.02]);
      }
      break;
    }
    case 'page':
      cap(1.09, 1.36, -0.3);
      for (let i = 0; i < 15; i++) {
        const a = 0.95 + (i / 14) * (Math.PI * 2 - 1.9);
        bag.add(pill(0.075, 0.3, 8), c, [Math.sin(a) * R * 1.02, -0.07, Math.cos(a) * R * 1.02], [Math.cos(a) * -0.12, 0, Math.sin(a) * 0.12]);
      }
      fringe(7, 0.13);
      break;
    case 'langt':
      cap(1.09, 1.4, -0.35);
      for (let i = 0; i < 13; i++) {
        const a = 1.2 + (i / 12) * (Math.PI * 2 - 2.4);
        const s = Math.sin(a);
        const z = Math.cos(a);
        bag.add(taper([[s * R * 0.98, 0.1, z * R * 0.98], [s * R * 1.12, -0.25, z * R * 1.1 - 0.02], [s * R * 0.98, -0.62, z * R * 1.05 - 0.05], [s * R * 1.02, -0.82, z * R * 1.0 - 0.03]], [0.09, 0.1, 0.085, 0.012], 8, 10), c);
      }
      fringe(5, 0.1);
      break;
    case 'rottehaler':
      cap(1.07, 1.42, -0.38);
      fringe(6, 0.09);
      for (const s of [-1, 1]) {
        bag.add(ring(0.065, 0.034, 14, 8), '#ff5fa8', [s * R * 1.06, 0.1, -0.08], [0, Math.PI / 2, s * 0.6]);
        bag.add(taper([[s * R * 1.02, 0.1, -0.08], [s * (R + 0.2), 0.12, -0.1], [s * (R + 0.27), -0.12, -0.08], [s * (R + 0.2), -0.38, -0.04]], [0.05, 0.12, 0.115, 0.012], 10, 14), c);
      }
      break;
    case 'hestehale':
      cap(1.07, 1.45, -0.45);
      fringe(6, 0.08);
      bag.add(ring(0.08, 0.036, 14, 8), '#ffd02e', [0, 0.2, -R * 1.05], [0.4, 0, 0]);
      bag.add(taper([[0, 0.2, -R * 0.98], [0, 0.32, -R - 0.18], [0, 0.02, -R - 0.32], [0, -0.42, -R - 0.2]], [0.06, 0.13, 0.13, 0.012], 12, 18), c);
      break;
    case 'knold':
      cap(1.07, 1.45, -0.4);
      fringe(6, 0.07);
      if (!covered) {
        bag.add(ball(0.17, 16, 12), c, [0, R + 0.12, -0.08]);
        bag.add(ring(0.1, 0.03, 16, 8), '#ff5fa8', [0, R + 0.01, -0.07], [Math.PI / 2 - 0.2, 0, 0]);
      } else bag.add(ball(0.15, 14, 10), c, [0, 0.02, -R - 0.1]);
      break;
    case 'fletninger':
      cap(1.07, 1.45, -0.4);
      fringe(6, 0.08);
      for (const s of [-1, 1]) {
        for (let i = 0; i < 6; i++) bag.add(ball(0.082 - i * 0.006, 10, 8), c, [s * (R * 0.92 + Math.sin(i * 0.7) * 0.05), -0.1 - i * 0.105, 0.03 + i * 0.022], [0, 0, s * 0.4], [1.12, 0.92, 1]);
        bag.add(ring(0.05, 0.026, 12, 6), '#37c8ff', [s * (R * 0.92 + 0.0), -0.71, 0.15], [Math.PI / 2, 0, 0]);
        bag.add(cone(0.055, 0.13, 8), c, [s * R * 0.92, -0.79, 0.16], [Math.PI, 0, 0]);
      }
      break;
    case 'hanekam':
      bag.add(dome(R * 1.02, 1.3, 26, 10), (_x, _y, _z, o) => void o.set(color).multiplyScalar(0.45), [0, 0, -0.012], [-0.4, 0, 0]);
      if (!covered) {
        for (let i = 0; i < 9; i++) {
          const a = -0.75 + (i / 8) * 2.6;
          const h = 0.24 + Math.sin((i / 8) * Math.PI) * 0.2;
          bag.add(cone(0.085, h, 8), (_x, y, _z, o) => shade((y - R) * 2.6, o), [0, Math.cos(a) * (R + h * 0.36), -Math.sin(a) * (R + h * 0.36)], [-a, 0, 0], [0.62, 1, 1.25]);
        }
      }
      break;
  }
}

/** Builds a hat into `bag`; returns its moving parts. */
export function addHat(bag: Bag, hat: HatId, team: string, mat: MatFor): Moving[] {
  const moving: Moving[] = [];
  const own = (build: (b: Bag) => void, update: (o: THREE.Object3D, t: number, dt: number) => void): THREE.Group => {
    const g = new THREE.Group();
    const b = new Bag();
    build(b);
    g.add(...b.build(mat));
    moving.push({ obj: g, update: (t, dt) => update(g, t, dt) });
    return g;
  };
  switch (hat) {
    case 'none':
      break;
    case 'raket': {
      // a New Year's rocket that hasn't been let off yet, tied on with a red band
      bag.add(cyl(0.375, 0.365, 0.1, 34), '#2a2350', [0, 0.27, -0.02]);
      for (let i = 0; i < 5; i++) bag.add(cyl(0.2, 0.2, 0.112, 30), i % 2 ? '#fff3d6' : '#e0233a', [0, 0.36 + i * 0.11, -0.02]);
      for (const y of [0.33, 0.84]) bag.add(cyl(0.212, 0.212, 0.05, 30), '#ffcf3a', [0, y, -0.02], [0, 0, 0], 1, 'metal');
      bag.add(cone(0.235, 0.36, 30), '#ffcf3a', [0, 1.04, -0.02], [0, 0, 0], 1, 'metal');
      bag.add(ball(0.05, 12, 8), '#ffffff', [0, 1.24, -0.02]);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
        bag.add(cone(0.14, 0.3, 4), '#2f7bff', [Math.sin(a) * 0.235, 0.42, Math.cos(a) * 0.235 - 0.02], [0, a, 0], [0.22, 1, 1]);
      }
      // the stick goes down behind the ear, and the fuse is burning (it's a very long fuse)
      bag.add(cyl(0.018, 0.018, 1.0, 8), '#c9995c', [-0.24, 0.36, -0.3], [0.06, 0, -0.1]);
      bag.add(taper([[0.16, 0.34, 0.12], [0.3, 0.3, 0.18], [0.4, 0.4, 0.16], [0.44, 0.56, 0.12]], [0.016, 0.016, 0.014, 0.012], 7, 14), '#e9e2ff');
      const spark = own((b) => {
        b.add(ball(0.045, 10, 8), '#ffd873', [0, 0, 0], [0, 0, 0], 1, 'glow');
        for (let i = 0; i < 7; i++) {
          const a = (i / 7) * Math.PI * 2;
          b.add(cone(0.016, 0.13, 5), '#ffb347', [Math.sin(a) * 0.07, Math.cos(a) * 0.07, 0], [0, 0, -a], 1, 'glow');
        }
      }, (o, t) => {
        o.rotation.z = t * 3;
        o.scale.setScalar(0.85 + 0.15 * Math.sin(t * 9));
      });
      spark.position.set(0.44, 0.58, 0.12);
      break;
    }
    case 'kransekage': {
      // rings of cake, each a little smaller than the one below, icing in zigzags, and flags in the side
      const dough = mix('#d9964a', '#f3c983');
      const rings = 8;
      for (let i = 0; i < rings; i++) {
        const r = 0.37 - i * 0.04;
        const y = 0.27 + i * 0.105;
        bag.add(ring(r, 0.062, 34, 12), (_x, py, _z, o) => dough((py - y) * 7 + 0.5, o), [0, y, -0.02], [Math.PI / 2, 0, 0]);
        const n = Math.max(6, 22 - i * 2);
        for (let k = 0; k < n; k++) {
          const a = (k / n) * Math.PI * 2 + i;
          const up = k % 2 ? 0.036 : -0.028;
          bag.add(ball(0.026, 8, 6), '#fffaf0', [Math.sin(a) * (r + 0.052), y + up, Math.cos(a) * (r + 0.052) - 0.02], [0, a, k % 2 ? 0.7 : -0.7], [2.1, 0.62, 0.62]);
        }
      }
      const flag = (x: number, y: number, z: number, lean: number, turn: number) => {
        const [c, s] = [Math.cos(turn), Math.sin(turn)];
        bag.add(cyl(0.011, 0.011, 0.34, 6), '#f3e3c0', [x, y + 0.12, z], [0, 0, lean]);
        const at = (u: number, v: number): [number, number, number] => [x - Math.sin(lean) * 0.27 + (0.015 + u) * c, y + 0.23 + v, z - (0.015 + u) * s];
        bag.add(new THREE.BoxGeometry(0.2, 0.14, 0.012), '#d2122e', at(0.1, 0), [0, turn, 0]);
        bag.add(new THREE.BoxGeometry(0.2, 0.026, 0.018), '#ffffff', at(0.1, 0), [0, turn, 0]);
        bag.add(new THREE.BoxGeometry(0.026, 0.14, 0.018), '#ffffff', at(0.075, 0), [0, turn, 0]);
      };
      flag(0, 1.0, -0.02, 0, 0);
      flag(0.33, 0.52, 0.02, -0.75, -0.2);
      flag(-0.33, 0.52, 0.02, 0.75, 0.2);
      break;
    }
    case 'fest': {
      const cols = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0'].map((c) => new THREE.Color(c));
      bag.add(new THREE.ConeGeometry(0.3, 0.72, 40, 26), (x, y, z, o) => {
        const a = Math.atan2(z, x) / (Math.PI * 2);
        o.copy(cols[(Math.floor((a + 1) * 4 + y * 5) % 4 + 4) % 4]);
      }, [0.04, 0.68, -0.02], [-0.06, 0, -0.1]);
      for (let i = 0; i < 9; i++) bag.add(cone(0.035, 0.13, 5), i % 2 ? '#ffffff' : '#ffd23f', [0.075 + Math.sin(i * 0.7) * 0.05, 1.07, -0.04 + Math.cos(i * 0.7) * 0.05], [Math.cos(i * 0.7) * 0.9, 0, -Math.sin(i * 0.7) * 0.9]);
      break;
    }
    case 'krone': {
      const gold = '#ffcf3a';
      bag.add(cyl(0.325, 0.36, 0.17, 36, true), gold, [0, 0.36, -0.01], [0, 0, 0], 1, 'metal');
      bag.add(cyl(0.3, 0.335, 0.17, 36, true), '#b98a1a', [0, 0.36, -0.01], [0, 0, 0], [-1, 1, 1], 'metal');
      bag.add(ring(0.326, 0.03, 36, 8), gold, [0, 0.28, -0.01], [Math.PI / 2, 0, 0], 1, 'metal');
      const gem = ['#ff3b5c', '#37c8ff', '#58dd6a'];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        const [s, c] = [Math.sin(a), Math.cos(a)];
        bag.add(cone(0.085, 0.24, 4), gold, [s * 0.355, 0.53, c * 0.355 - 0.01], [0, a + Math.PI / 4, 0], [1, 1, 1], 'metal');
        bag.add(ball(0.036, 10, 8), gold, [s * 0.355, 0.66, c * 0.355 - 0.01], [0, 0, 0], 1, 'metal');
        bag.add(new THREE.OctahedronGeometry(0.045), gem[i % 3], [s * 0.352, 0.36, c * 0.352 - 0.01], [0, a, 0], [0.9, 1.2, 0.6], 'glow');
      }
      break;
    }
    case 'viking': {
      bag.add(dome(R * 1.13, 1.32, 32, 14), '#9aa4b8', [0, 0.02, -0.01], [-0.16, 0, 0], 1, 'metal');
      bag.add(ring(R * 1.1, 0.05, 34, 8), '#c98a2e', [0, 0.12, -0.005], [Math.PI / 2 - 0.16, 0, 0], 1, 'metal');
      bag.add(new THREE.BoxGeometry(0.09, 0.44, 0.03), '#c98a2e', [0, 0.36, 0.355], [-0.62, 0, 0], 1, 'metal');
      const horn = mix('#7a5a3a', '#fff3d8');
      for (const s of [-1, 1]) {
        bag.add(taper([[s * 0.4, 0.24, 0], [s * 0.62, 0.3, 0], [s * 0.74, 0.5, 0.02], [s * 0.66, 0.78, 0.05]], [0.12, 0.105, 0.07, 0.012], 12, 18), (_x, y, _z, o) => horn((y - 0.2) * 3.2, o));
        bag.add(ring(0.12, 0.03, 16, 8), '#c98a2e', [s * 0.44, 0.245, 0], [0, Math.PI / 2, 0], 1, 'metal');
      }
      break;
    }
    case 'trold': {
      const cloth = mix('#2a1766', '#6a3df5');
      bag.add(taper([[0, 0.2, -0.02], [0, 0.55, -0.03], [0.05, 0.88, -0.1], [0.2, 1.06, -0.22], [0.34, 1.0, -0.3]], [0.4, 0.27, 0.15, 0.07, 0.02], 22, 28), (_x, y, _z, o) => cloth(y - 0.1, o));
      bag.add(turned([[0.36, 0.0], [0.55, -0.03], [0.68, 0.02], [0.69, 0.045], [0.55, 0.0], [0.36, 0.05]], 36), '#3b2190', [0, 0.2, -0.02], [-0.08, 0, 0]);
      bag.add(ring(0.385, 0.035, 32, 8), '#ffd23f', [0, 0.25, -0.02], [Math.PI / 2 - 0.08, 0, 0], 1, 'metal');
      for (const [x, y, z, r] of [[0.1, 0.42, 0.3, 0.075], [-0.2, 0.55, 0.17, 0.055], [0.02, 0.68, 0.17, 0.045], [-0.26, 0.34, 0.2, 0.05]]) bag.add(plate((s) => star(s, r), 0.02, 0.006), '#ffe27a', [x, y, z], [-0.35, x * 2.4, 0.2], 1, 'glow');
      break;
    }
    case 'pirat': {
      bag.add(dome(R * 1.08, 1.25, 28, 10), '#1c1b26', [0, 0.06, -0.01], [-0.1, 0, 0]);
      bag.add(plate((s) => {
        s.moveTo(-0.66, 0);
        s.quadraticCurveTo(-0.5, 0.3, -0.22, 0.38);
        s.quadraticCurveTo(0, 0.56, 0.22, 0.38);
        s.quadraticCurveTo(0.5, 0.3, 0.66, 0);
        s.quadraticCurveTo(0, 0.18, -0.66, 0);
      }, 0.07, 0.02), '#24232f', [0, 0.2, 0.34], [-0.14, 0, 0]);
      bag.add(plate((s) => {
        s.moveTo(-0.6, 0);
        s.quadraticCurveTo(-0.3, 0.4, 0, 0.42);
        s.quadraticCurveTo(0.3, 0.4, 0.6, 0);
        s.quadraticCurveTo(0, 0.12, -0.6, 0);
      }, 0.07, 0.02), '#1c1b26', [0, 0.2, -0.36], [0.14, 0, 0]);
      bag.add(taper([[-0.64, 0.2, 0.36], [-0.3, 0.33, 0.41], [0, 0.37, 0.43], [0.3, 0.33, 0.41], [0.64, 0.2, 0.36]], [0.022, 0.022, 0.022], 6, 20), '#ffd23f', [0, 0, 0.01], [0, 0, 0], 1, 'metal');
      bag.add(ball(0.095, 16, 12), '#ffffff', [0, 0.475, 0.405], [0, 0, 0], [1, 0.95, 0.5]);
      bag.add(new THREE.BoxGeometry(0.09, 0.06, 0.05), '#ffffff', [0, 0.39, 0.42]);
      for (const s of [-1, 1]) {
        bag.add(ball(0.026, 8, 6), '#1c1b26', [s * 0.035, 0.475, 0.447]);
        bag.add(pill(0.02, 0.26, 6), '#ffffff', [0, 0.41, 0.4], [0, 0, s * 1.05]);
      }
      break;
    }
    case 'propel': {
      const cols = ['#ff4b5c', '#ffd02e', '#3d7bff', '#4ce0a0'].map((c) => new THREE.Color(c));
      bag.add(dome(R * 1.1, 1.36, 48, 10), (x, _y, z, o) => void o.copy(cols[Math.floor(((Math.atan2(z, x) / (Math.PI * 2)) + 1) * 8) % 4]), [0, 0.03, -0.01], [-0.12, 0, 0]);
      bag.add(cyl(0.3, 0.3, 0.035, 26), '#ff4b5c', [0, 0.16, 0.42], [0.2, 0, 0], [1.02, 1, 0.8]);
      bag.add(cyl(0.02, 0.02, 0.16, 8), '#dfe5f2', [0, R + 0.13, -0.04], [0, 0, 0], 1, 'metal');
      const p = own((b) => {
        for (const s of [-1, 1]) b.add(ball(0.17, 14, 8), s > 0 ? '#ffd02e' : '#ff4b5c', [s * 0.18, 0, 0], [s * 0.35, 0, 0], [1, 0.1, 0.36]);
        b.add(ball(0.045, 10, 8), '#ffffff');
      }, (o, _t, dt) => void (o.rotation.y += dt * 13));
      p.position.set(0, R + 0.22, -0.04);
      break;
    }
    case 'astro': {
      bag.add(ring(0.4, 0.085, 34, 12), '#e8edf7', [0, -0.35, 0], [Math.PI / 2, 0, 0]);
      bag.add(ring(0.41, 0.035, 34, 8), team, [0, -0.3, 0], [Math.PI / 2, 0, 0], 1, 'metal');
      for (const s of [-1, 1]) bag.add(cyl(0.12, 0.12, 0.09, 18), '#dfe5f2', [s * 0.57, 0, 0], [0, 0, Math.PI / 2]);
      bag.add(cyl(0.012, 0.012, 0.26, 6), '#dfe5f2', [0.6, 0.22, 0], [0, 0, -0.12], 1, 'metal');
      bag.add(ball(0.04, 10, 8), '#ff4b5c', [0.616, 0.36, 0], [0, 0, 0], 1, 'glow');
      const glass = new THREE.Mesh(new THREE.SphereGeometry(0.565, 40, 26), clearGlass());
      glass.renderOrder = 3;
      glass.userData.noShadow = true;
      moving.push({ obj: glass, update: () => {} });
      break;
    }
    case 'kok':
      bag.add(cyl(0.36, 0.37, 0.26, 30), '#ffffff', [0, 0.36, -0.02], [-0.05, 0, 0]);
      for (let i = 0; i < 9; i++) {
        const a = (i / 8) * Math.PI * 2;
        const m = i === 8 ? 0 : 0.24;
        bag.add(ball(0.215, 16, 12), (_x, y, _z, o) => void o.setScalar(0.88 + (y - 0.5) * 0.25), [Math.sin(a) * m, 0.63 + (i === 8 ? 0.1 : 0), Math.cos(a) * m - 0.03]);
      }
      break;
    case 'enhjorning': {
      bag.add(cone(0.085, 0.52, 20), (x, y, z, o) => {
        const k = (Math.atan2(z - 0.25, x) / (Math.PI * 2) + y * 7) % 1;
        o.set((k + 1) % 1 > 0.5 ? '#ffe38a' : '#ffb930');
      }, [0, 0.6, 0.24], [0.42, 0, 0], 1, 'metal');
      const mane = ['#ff7fb2', '#a66bff', '#3ddcff', '#7bf0b8'];
      for (let i = 0; i < 8; i++) {
        const a = 0.0 + i * 0.36;
        bag.add(ball(0.125, 12, 9), mane[i % 4], [Math.sin(i * 2.2) * 0.05, Math.cos(a) * (R + 0.06), -Math.sin(a) * (R + 0.06)], [0, 0, 0], [0.8, 1, 1.1]);
      }
      for (const s of [-1, 1]) bag.add(cone(0.085, 0.22, 10), '#ffffff', [s * 0.24, 0.42, 0.02], [0, 0, -s * 0.35], [1, 1, 0.6]);
      break;
    }
    case 'kat':
      for (const s of [-1, 1]) {
        bag.add(cone(0.15, 0.27, 4), '#2b2f45', [s * 0.25, 0.45, -0.02], [0, Math.PI / 4, -s * 0.38], [1, 1, 0.65]);
        bag.add(cone(0.095, 0.19, 4), '#ff8fb8', [s * 0.252, 0.44, 0.045], [0.05, Math.PI / 4, -s * 0.38], [1, 1, 0.5]);
      }
      bag.add(new THREE.TorusGeometry(R * 1.07, 0.028, 8, 30, Math.PI), '#2b2f45', [0, 0, -0.01]);
      break;
    case 'kanin':
      bag.add(new THREE.TorusGeometry(R * 1.07, 0.028, 8, 30, Math.PI), '#ffffff', [0, 0, -0.01]);
      for (const s of [-1, 1]) {
        const ear = own((b) => {
          b.add(pill(0.095, 0.42, 14), '#ffffff', [0, 0.28, 0], [0, 0, 0], [1, 1, 0.55]);
          b.add(pill(0.055, 0.32, 12), '#ff9cc0', [0, 0.28, 0.035], [0, 0, 0], [1, 1, 0.5]);
        }, (o, t) => {
          o.rotation.z = -s * (0.2 + Math.sin(t * 2.1 + s) * 0.07);
          o.rotation.x = -0.1 + Math.sin(t * 3.3 + s * 2) * 0.05;
        });
        ear.position.set(s * 0.16, R * 0.92, -0.02);
      }
      break;
    case 'hojhat':
      bag.add(turned([[0.0, 0.62], [0.3, 0.62], [0.315, 0.6], [0.285, 0.05], [0.3, 0.0], [0.5, 0.0], [0.52, 0.02], [0.52, -0.02], [0.5, -0.035], [0.27, -0.03]], 36), '#191824', [0.02, 0.33, -0.02], [-0.06, 0, -0.08]);
      bag.add(cyl(0.292, 0.294, 0.11, 34), team, [0.028, 0.41, -0.025], [-0.06, 0, -0.08]);
      break;
    case 'cowboy': {
      const brown = mix('#6b3f1d', '#a96a35');
      const g = turned([[0.0, 0.32], [0.16, 0.36], [0.24, 0.31], [0.3, 0.04], [0.35, 0.0], [0.66, 0.02], [0.68, 0.0], [0.64, -0.03], [0.3, -0.04]], 40);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const x = p.getX(i);
        const z = p.getZ(i);
        const r = Math.hypot(x, z);
        // the brim curls up at the sides, the crown has its dent
        if (r > 0.34) p.setY(i, p.getY(i) + Math.pow(Math.abs(x) / 0.66, 3) * 0.24 - Math.pow(Math.abs(z) / 0.66, 2) * 0.05);
        else if (p.getY(i) > 0.28) p.setY(i, p.getY(i) - Math.exp(-(x * x) * 90) * 0.12);
      }
      g.computeVertexNormals();
      bag.add(g, (_x, y, _z, o) => brown((y - 0.25) * 2.2, o), [0, 0.3, -0.02], [-0.08, 0, 0]);
      bag.add(ring(0.31, 0.03, 32, 8), '#2b1a10', [0, 0.36, -0.02], [Math.PI / 2 - 0.08, 0, 0]);
      bag.add(plate((s) => star(s, 0.08), 0.02, 0.008), '#ffd23f', [0, 0.38, 0.3], [-0.2, 0, 0], 1, 'metal');
      break;
    }
    case 'horebof':
      bag.add(new THREE.TorusGeometry(R * 1.13, 0.04, 10, 36, Math.PI), '#2b2f45', [0, 0.02, 0]);
      for (const s of [-1, 1]) {
        bag.add(cyl(0.15, 0.15, 0.11, 24), '#2b2f45', [s * (R + 0.05), -0.01, 0], [0, 0, Math.PI / 2]);
        bag.add(ring(0.115, 0.022, 24, 8), team, [s * (R + 0.115), -0.01, 0], [0, Math.PI / 2, 0], 1, 'glow');
      }
      break;
    case 'bae': {
      const br = mix('#5a3315', '#8f5a2a');
      const lumps: [number, number, number][] = [[0.36, 0.13, 0.34], [0.27, 0.115, 0.53], [0.17, 0.095, 0.69]];
      for (const [r, tube, y] of lumps) {
        bag.add(ring(r * 0.62, tube * 1.35, 30, 14), (_x, yy, _z, o) => br((yy - 0.25) * 1.8, o), [0, y, -0.01], [Math.PI / 2, 0, 0]);
        bag.add(ball(r * 0.7, 18, 12), (_x, yy, _z, o) => br((yy - 0.25) * 1.8, o), [0, y, -0.01], [0, 0, 0], [1, 0.42, 1]);
      }
      bag.add(taper([[0, 0.7, 0], [0.02, 0.86, 0], [0.1, 0.94, 0.02]], [0.12, 0.07, 0.01], 12, 12), '#8f5a2a');
      for (const s of [-1, 1]) {
        bag.add(ball(0.062, 14, 10), '#ffffff', [s * 0.09, 0.56, 0.27], [0, 0, 0], [1, 1.2, 0.6]);
        bag.add(ball(0.03, 10, 8), '#1d1420', [s * 0.085, 0.56, 0.31]);
      }
      bag.add(new THREE.TorusGeometry(0.075, 0.018, 8, 16, Math.PI), '#1d1420', [0, 0.45, 0.335], [0, 0, Math.PI]);
      break;
    }
    case 'kage': {
      bag.add(cyl(0.36, 0.36, 0.13, 34), '#f0c98a', [0, 0.38, -0.02]);
      bag.add(cyl(0.365, 0.365, 0.05, 34), '#ff5b77', [0, 0.46, -0.02]);
      bag.add(cyl(0.36, 0.36, 0.12, 34), '#f0c98a', [0, 0.54, -0.02]);
      bag.add(cyl(0.375, 0.37, 0.07, 34), '#fff7fb', [0, 0.63, -0.02]);
      for (let i = 0; i < 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        bag.add(ball(0.05, 10, 8), '#fff7fb', [Math.sin(a) * 0.345, 0.59 - (i % 3) * 0.03, Math.cos(a) * 0.345 - 0.02], [0, 0, 0], [1, 1.6, 0.8]);
        if (i % 2) bag.add(ball(0.045, 10, 8), '#e01f3d', [Math.sin(a) * 0.27, 0.69, Math.cos(a) * 0.27 - 0.02]);
      }
      for (const [x, z, c] of [[0, 0.06, '#3ddcff'], [-0.12, -0.09, '#ffd23f'], [0.12, -0.09, '#7bf0b8']] as const) {
        bag.add(cyl(0.022, 0.022, 0.18, 10), c, [x, 0.74, z - 0.02]);
        const f = own((b) => {
          b.add(ball(0.035, 10, 8), '#ffb347', [0, 0.02, 0], [0, 0, 0], [0.8, 1.7, 0.8], 'glow');
          b.add(ball(0.018, 8, 6), '#fff6cf', [0, 0.008, 0], [0, 0, 0], [0.8, 1.6, 0.8], 'glow');
        }, (o, t) => o.scale.set(1, 0.85 + 0.3 * Math.sin(t * 17 + x * 40) * Math.sin(t * 9.3), 1));
        f.position.set(x, 0.86, z - 0.02);
      }
      break;
    }
    case 'blomster': {
      const cols = ['#ff7fb2', '#ffd23f', '#ffffff', '#a66bff', '#ff8a5c'];
      for (let i = 0; i < 11; i++) {
        const a = (i / 11) * Math.PI * 2;
        const x = Math.sin(a) * 0.4;
        const z = Math.cos(a) * 0.4;
        const y = 0.24 - z * 0.12;
        for (let k = 0; k < 5; k++) {
          const b = (k / 5) * Math.PI * 2;
          bag.add(ball(0.05, 8, 6), cols[i % 5], [x * 1.06 + Math.cos(a) * Math.cos(b) * 0.06, y + Math.sin(b) * 0.06, z * 1.06 - Math.sin(a) * Math.cos(b) * 0.06]);
        }
        bag.add(ball(0.036, 8, 6), '#ffb930', [x * 1.17, y, z * 1.17]);
        bag.add(ball(0.05, 8, 6), '#3f9d4e', [x, y - 0.05, z], [0, a, 0], [1.6, 0.5, 0.7]);
      }
      break;
    }
    case 'ufo': {
      const u = own((b) => {
        b.add(ball(0.32, 32, 14), '#b9c4da', [0, 0, 0], [0, 0, 0], [1, 0.26, 1], 'metal');
        b.add(dome(0.17, 1.6, 22, 10), '#8ff5ff', [0, 0.05, 0], [0, 0, 0], 1, 'glow');
        const l = ['#ff4b5c', '#ffd02e', '#4ce0a0', '#3ddcff'];
        for (let i = 0; i < 8; i++) b.add(ball(0.032, 8, 6), l[i % 4], [Math.sin((i / 8) * 6.283) * 0.27, -0.035, Math.cos((i / 8) * 6.283) * 0.27], [0, 0, 0], 1, 'glow');
      }, (o, t) => {
        o.position.y = R + 0.36 + Math.sin(t * 2.4) * 0.045;
        o.rotation.y = t * 1.8;
        o.rotation.z = Math.sin(t * 1.7) * 0.1;
      });
      u.position.set(0, R + 0.36, 0);
      break;
    }
    case 'and': {
      const y = '#ffd21f';
      bag.add(ball(0.23, 22, 16), y, [0, R + 0.14, -0.04], [0, 0, 0], [0.92, 0.72, 1.2]);
      bag.add(ball(0.155, 20, 14), y, [0, R + 0.36, 0.13]);
      bag.add(cone(0.1, 0.2, 10), y, [0, R + 0.23, -0.31], [-1.1, 0, 0], [1, 1, 0.6]);
      bag.add(ball(0.075, 14, 8), '#ff7a1a', [0, R + 0.33, 0.285], [0, 0, 0], [1.1, 0.4, 1]);
      for (const s of [-1, 1]) {
        bag.add(ball(0.13, 14, 10), '#f5bd0c', [s * 0.19, R + 0.15, -0.06], [0.3, 0, 0], [0.35, 0.7, 1.15]);
        bag.add(ball(0.027, 8, 6), '#15121c', [s * 0.08, R + 0.41, 0.245]);
      }
      break;
    }
  }
  return moving;
}

export function addExtra(bag: Bag, extra: ExtraId, hairColor: string): void {
  const Z = R * 0.93;
  switch (extra) {
    case 'briller':
    case 'solbriller': {
      const dark = extra === 'solbriller';
      for (const s of [-1, 1]) {
        bag.add(ring(0.112, 0.02, 26, 8), dark ? '#15121c' : '#e0364f', [s * 0.15, 0.045, Z], [0, s * 0.3, 0]);
        if (dark) bag.add(cyl(0.11, 0.11, 0.02, 26), '#14121f', [s * 0.15, 0.045, Z - 0.004], [Math.PI / 2, 0, -s * 0.3], 1, 'metal');
        bag.add(pill(0.014, 0.34, 6), dark ? '#15121c' : '#e0364f', [s * 0.335, 0.065, Z - 0.22], [Math.PI / 2, 0, s * 0.32]);
      }
      bag.add(pill(0.016, 0.05, 6), dark ? '#15121c' : '#e0364f', [0, 0.06, Z + 0.035], [0, 0, Math.PI / 2]);
      break;
    }
    case 'stjernebriller':
      for (const s of [-1, 1]) {
        bag.add(plate((q) => star(q, 0.16, 0.55), 0.025, 0.01), '#ffd23f', [s * 0.16, 0.05, Z + 0.01], [0, s * 0.3, 0], 1, 'metal');
        bag.add(plate((q) => star(q, 0.115, 0.55), 0.03, 0.004), '#ff3b8a', [s * 0.16, 0.05, Z + 0.018], [0, s * 0.3, 0], 1, 'metal');
      }
      bag.add(pill(0.016, 0.06, 6), '#ffd23f', [0, 0.06, Z + 0.035], [0, 0, Math.PI / 2], 1, 'metal');
      break;
    case 'klap':
      bag.add(cyl(0.105, 0.105, 0.03, 22), '#15121c', [0.155, 0.045, Z - 0.005], [Math.PI / 2, 0, -0.32]);
      bag.add(ring(R * 1.012, 0.014, 40, 6), '#15121c', [0, 0.07, 0], [Math.PI / 2 - 0.1, 0.24, 0]);
      break;
    case 'moustache':
      for (const s of [-1, 1]) bag.add(taper([[s * 0.01, -0.085, Z + 0.035], [s * 0.1, -0.1, Z + 0.025], [s * 0.19, -0.075, Z - 0.03], [s * 0.225, -0.02, Z - 0.05]], [0.045, 0.045, 0.028, 0.006], 9, 12), hairColor);
      break;
    case 'skaeg':
      for (let i = 0; i < 17; i++) {
        const a = -1.35 + (i / 16) * 2.7;
        for (const [dy, k] of [[-0.17, 1.0], [-0.28, 0.86]]) bag.add(ball(0.095, 10, 8), hairColor, [Math.sin(a) * R * k, dy - Math.cos(a) * 0.05, Math.cos(a) * R * k * 0.98]);
      }
      for (const s of [-1, 1]) bag.add(taper([[0, -0.08, Z + 0.03], [s * 0.1, -0.1, Z + 0.02], [s * 0.18, -0.14, Z - 0.04]], [0.04, 0.045, 0.03], 8, 8), hairColor);
      break;
    case 'klovn':
      bag.add(ball(0.09, 18, 14), '#ff2440', [0, -0.035, R + 0.03]);
      break;
    default:
      break;
  }
}
