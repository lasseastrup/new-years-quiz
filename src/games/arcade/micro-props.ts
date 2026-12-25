import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { canvasTex, lathe } from '../kit.ts';
import type { Ctx } from './micro-games.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Bigger things for the tiny games: a table with a cloth, a birthday cake, a
//  kransekage (the almond ring tower every Dane eats at midnight), and Kurt in
//  a size that fits under a cup.
// ─────────────────────────────────────────────────────────────────────────────

const P = Math.PI;
const mesh = (geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0): THREE.Mesh => {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  return m;
};

/** A round top with cloth that falls in folds. */
function drape(r: number, drop: number, folds: number): THREE.BufferGeometry {
  const U = 120;
  const rows = 13;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i <= U; i++) {
      const a = (i / U) * P * 2;
      let rr: number;
      let y: number;
      if (j < 3) {
        rr = r * [0, 0.6, 0.97][j];
        y = 0;
      } else {
        const v = (j - 3) / (rows - 4);
        const fold = Math.sin(a * folds) * 0.5 + Math.sin(a * folds * 0.5 + 1) * 0.35;
        rr = r * (1 + 0.02 * Math.min(1, v * 6)) + v * (0.1 + 0.13 * fold);
        y = -0.03 - v * drop * (1 + 0.05 * Math.sin(a * folds + 0.6));
      }
      pos.push(Math.cos(a) * rr, y, Math.sin(a) * rr);
    }
  }
  const W = U + 1;
  for (let j = 0; j < rows - 1; j++) for (let i = 0; i < U; i++) idx.push(j * W + i, j * W + i + 1, (j + 1) * W + i, j * W + i + 1, (j + 1) * W + i + 1, (j + 1) * W + i);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export function tableCloth(c: Ctx, r: number, high: number, trim: string): THREE.Group {
  const g = new THREE.Group();
  const cloth = c.skin('dug', () => new THREE.MeshStandardMaterial({ color: '#fbf6ff', roughness: 0.85, side: THREE.DoubleSide }));
  g.add(mesh(drape(r, high * 0.72, 11), cloth, 0, high, 0));
  const run = c.skin('loeber' + trim, () => new THREE.MeshStandardMaterial({ color: trim, roughness: 0.8, side: THREE.DoubleSide }));
  const runner = mesh(drape(r * 0.72, 0.02, 8), run, 0, high + 0.015, 0);
  g.add(runner, mesh(lathe([[0.55, 0], [0.5, 0.08], [0.16, 0.2], [0.14, high * 0.9]], 24), c.mat('#7a4a24', 0.6)));
  return g;
}

/** Glaze that runs down the side in long and short drops. */
function drips(r: number, h: number, n: number): THREE.BufferGeometry {
  const g = new THREE.CylinderGeometry(r, r, h, 144, 9, true);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const v = 0.5 - p.getY(i) / h;
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const len = THREE.MathUtils.clamp(0.5 + 0.3 * Math.sin(a * n) + 0.22 * Math.sin(a * n * 2 + 1.3) + 0.12 * Math.sin(a * 3), 0.16, 1);
    // thicker at the bottom of every drop
    const k = 1 + 0.045 * Math.sin(Math.min(1, v * 1.15) * P * 0.9) * (0.6 + len * 0.6);
    p.setXYZ(i, p.getX(i) * k, h / 2 - v * h * len, p.getZ(i) * k);
  }
  g.computeVertexNormals();
  return g;
}

const SPRINKLES = ['#ff4fa0', '#ffe14d', '#3fd0ff', '#ffffff', '#5cff9d', '#ff7a1f'];

export function partyCake(c: Ctx): THREE.Group {
  const g = new THREE.Group();
  const cream = c.mat('#fff3e0', 0.6);
  const sponge = c.mat('#e9b566', 0.85);
  const glaze = c.skin('glasur', () => new THREE.MeshPhysicalMaterial({ color: '#ff5fa8', roughness: 0.22, clearcoat: 0.9, clearcoatRoughness: 0.15 }));
  const R = 1.18;
  g.add(
    mesh(new THREE.CylinderGeometry(1.42, 1.3, 0.09, 56), c.mat('#ffffff', 0.2), 0, 0.045, 0),
    mesh(new THREE.CylinderGeometry(R, R, 0.36, 64), sponge, 0, 0.27, 0),
    mesh(new THREE.CylinderGeometry(R + 0.03, R + 0.03, 0.11, 64), cream, 0, 0.49, 0),
    mesh(new THREE.CylinderGeometry(R, R, 0.36, 64), sponge, 0, 0.72, 0),
    mesh(drips(R + 0.02, 0.62, 12), glaze, 0, 0.62, 0),
    mesh(lathe([[0, 0.05], [R - 0.12, 0.05], [R - 0.03, 0.03], [R + 0.02, -0.03]], 64), glaze, 0, 0.93, 0),
  );
  // blobs of cream round the edge
  const blobs = new THREE.InstancedMesh(lathe([[0.13, 0], [0.14, 0.05], [0.09, 0.12], [0.1, 0.15], [0.04, 0.22], [0, 0.25]], 16), cream, 14);
  const m = new THREE.Matrix4();
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * P * 2;
    blobs.setMatrixAt(i, m.makeTranslation(Math.cos(a) * (R - 0.14), 0.96, Math.sin(a) * (R - 0.14)));
  }
  const bits = new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.018, 0.06, 3, 6), c.skin('krymmel', () => new THREE.MeshStandardMaterial({ roughness: 0.4 })), 90);
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const col = new THREE.Color();
  for (let i = 0; i < 90; i++) {
    const a = i * 2.399;
    const r = Math.sqrt(i / 90) * (R - 0.3);
    m.compose(new THREE.Vector3(Math.cos(a) * r, 0.99, Math.sin(a) * r), q.setFromEuler(e.set(P / 2, 0, i * 1.7)), new THREE.Vector3(1, 1, 1));
    bits.setMatrixAt(i, m);
    bits.setColorAt(i, col.set(SPRINKLES[i % SPRINKLES.length]));
  }
  g.add(blobs, bits);
  return g;
}

/** How far one ring of the kransekage lies above the next. */
export const RING_UP = 0.17 * 1.62;

/** Almond rings, smaller and smaller, with icing in zigzag. `userData.rings` from the bottom up. */
export function kransekage(c: Ctx, n: number): THREE.Group {
  const g = new THREE.Group();
  const dough = c.skin('mandel', () => new THREE.MeshStandardMaterial({ map: canvasTex(128, 64, (q, w, h) => {
    q.fillStyle = '#d99a50';
    q.fillRect(0, 0, w, h);
    for (let i = 0; i < 260; i++) {
      q.fillStyle = `rgba(${Math.random() < 0.5 ? '120,66,20' : '255,220,150'},${Math.random() * 0.3})`;
      q.fillRect(Math.random() * w, Math.random() * h, 1 + Math.random() * 5, 1 + Math.random() * 3);
    }
  }, { repeat: [6, 1] }), roughness: 0.75 }));
  const icing = c.mat('#ffffff', 0.35);
  g.add(mesh(new THREE.CylinderGeometry(1.32, 1.2, 0.09, 56), c.mat(...(['#ffc23d', 0.24, 0.9] as [string, number, number])), 0, 0.045, 0));
  const rings: THREE.Object3D[] = [];
  for (let i = 0; i < n; i++) {
    const r = 0.95 - (i / n) * 0.78;
    const tube = 0.17;
    const o = new THREE.Group();
    const ring = mesh(new THREE.TorusGeometry(r, tube, 14, 44).rotateX(P / 2), dough);
    const pts: THREE.Vector3[] = [];
    const waves = Math.max(6, Math.round(r * 13));
    for (let k = 0; k < waves * 6; k++) {
      const a = (k / (waves * 6)) * P * 2;
      const u = Math.sin(a * waves) * 0.85 + 0.35;
      pts.push(new THREE.Vector3(Math.cos(a) * (r + Math.sin(u) * tube * 1.03), Math.cos(u) * tube * 1.03, Math.sin(a) * (r + Math.sin(u) * tube * 1.03)));
    }
    o.add(ring, mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), waves * 14, 0.028, 6, true), icing));
    o.position.y = 0.09 + tube + i * RING_UP;
    g.add(o);
    rings.push(o);
  }
  // a little flag on the top ring, as it should be
  const flag = new THREE.Group();
  flag.add(mesh(new THREE.CylinderGeometry(0.018, 0.018, 0.75, 8), c.mat('#fff4d8', 0.5), 0, 0.45, 0));
  const cloth = mesh(new THREE.PlaneGeometry(0.5, 0.34), c.skin('dannebrog', () => new THREE.MeshStandardMaterial({ map: canvasTex(148, 112, (q, w, h) => {
    q.fillStyle = '#c8102e';
    q.fillRect(0, 0, w, h);
    q.fillStyle = '#ffffff';
    q.fillRect(48, 0, 16, h);
    q.fillRect(0, 48, w, 16);
  }), side: THREE.DoubleSide, roughness: 0.8 })), 0.26, 0.64, 0);
  flag.add(cloth);
  rings[n - 1].add(flag);
  g.userData.rings = rings;
  return g;
}

/** Kurt's head on a small body, about 0.95 tall. */
export function tinyKurt(c: Ctx): THREE.Group {
  const g = new THREE.Group();
  const shell = c.mat('#eef3ff', 0.25);
  const dark = c.mat('#10172e', 0.15);
  const eye = c.skin('kurtoeje', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.9, 2.6, 2.9) }));
  g.add(
    mesh(new RoundedBoxGeometry(0.44, 0.34, 0.34, 4, 0.12), shell, 0, 0.18, 0),
    mesh(new RoundedBoxGeometry(0.72, 0.56, 0.5, 5, 0.17), shell, 0, 0.6, 0),
    mesh(new RoundedBoxGeometry(0.58, 0.4, 0.08, 4, 0.04), dark, 0, 0.6, 0.23),
    mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.16, 8), dark, 0, 0.94, 0),
    mesh(new THREE.SphereGeometry(0.055, 14, 10), eye, 0, 1.04, 0),
  );
  for (const s of [-1, 1]) {
    g.add(mesh(new THREE.CapsuleGeometry(0.045, 0.06, 5, 12), eye, s * 0.13, 0.64, 0.26));
    g.add(mesh(new RoundedBoxGeometry(0.1, 0.22, 0.2, 3, 0.04), dark, s * 0.38, 0.6, 0));
  }
  const smile = mesh(new THREE.TorusGeometry(0.08, 0.02, 8, 18, P * 0.8), eye, 0, 0.55, 0.27);
  smile.rotation.z = P + P * 0.1;
  g.add(smile);
  return g;
}

/** Yellow and black, all the way round. */
export function hazardTex(): THREE.Texture {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#ffce1f';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#17121f';
    for (let x = -h; x < w + h; x += 64) {
      g.beginPath();
      g.moveTo(x, h);
      g.lineTo(x + 32, h);
      g.lineTo(x + 32 + h, 0);
      g.lineTo(x + h, 0);
      g.fill();
    }
  }, { repeat: [5, 1] });
}
