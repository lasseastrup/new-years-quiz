import * as THREE from 'three';
import { ball, cone, cyl, dome, pill, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, Build, type Mats } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT'S WARES. Every upgrade is a real thing: it stands on a shelf in the
//  shop, and the same thing is screwed on to the cars. Each is built round its
//  own middle, about one unit big, with its front towards +z.
// ─────────────────────────────────────────────────────────────────────────────

export type Ware = 'rocket' | 'pump' | 'plough' | 'cannon' | 'freeze' | 'magnet' | 'minigoal' | 'hat' | 'horn';

const PI = Math.PI;
const GOLD = '#ffc552';
const lerpC = new THREE.Color();

/** Red on top, cream below: how old toys are painted. */
const band = (list: [number, string][], axis: 'x' | 'y' | 'z') => {
  const cols = list.map(([v, c]) => [v, new THREE.Color(c)] as const);
  return (x: number, y: number, z: number, out: THREE.Color) => {
    const v = axis === 'x' ? x : axis === 'y' ? y : z;
    let c = cols[0][1];
    for (const [at, k] of cols) if (v >= at) c = k;
    out.copy(c);
  };
};

const MAKE: Record<Ware, (b: Build, m: Mats) => void> = {
  // a firework rocket with a real nozzle: it lies along z and burns backwards
  rocket: (b, m) => {
    const g = m.get('gloss');
    b.add(g, turned([[0, -0.46], [0.2, -0.46], [0.25, -0.3], [0.26, 0.1], [0.22, 0.38], [0.12, 0.6], [0, 0.72]], 24), band([[-9, '#fff4dc'], [-0.34, '#e4323f'], [-0.2, '#fff4dc'], [0.18, '#e4323f'], [0.24, '#ffc93c'], [0.3, '#e4323f']], 'z'), [0, 0, 0], [PI / 2, 0, 0]);
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * PI * 2 + PI / 2;
      const fin = plate((s) => {
        s.moveTo(0, 0.24);
        s.quadraticCurveTo(0.22, 0.1, 0.27, -0.22);
        s.lineTo(0.1, -0.12);
        s.lineTo(0, -0.12);
      }, 0.05, 0.02);
      fin.translate(0.2, 0, 0);
      fin.rotateX(PI / 2);
      fin.rotateZ(a);
      b.add(g, fin, '#3d7bff', [0, 0, -0.24]);
    }
    b.add(m.get('gold'), turned([[0.13, 0], [0.2, -0.15], [0.17, -0.15], [0.1, 0]], 20), GOLD, [0, 0, -0.45], [PI / 2, 0, 0]);
    b.add(m.get('glow'), ball(0.11, 12, 8), (_x, _y, _z, c) => c.set('#ff9a3c').multiplyScalar(1.6), [0, 0, -0.5]);
    b.add(g, ball(0.09, 14, 10), '#9fe8ff', [0, 0.23, 0.2], [0, 0, 0], [1, 0.6, 1]);
  },
  // the pump the cars get blown up with
  pump: (b, m) => {
    const g = m.get('gloss');
    b.add(g, cyl(0.2, 0.2, 0.86, 22), band([[-9, '#ff7a2f'], [0.02, '#fff4dc'], [0.14, '#ff7a2f']], 'y'), [0, 0, 0]);
    b.add(g, box(0.72, 0.1, 0.34, 0.05), '#3a4a86', [0, -0.46, 0]);
    const gold = m.get('gold');
    b.add(gold, cyl(0.05, 0.05, 0.5, 12), GOLD, [0, 0.62, 0]);
    b.add(gold, cyl(0.23, 0.21, 0.08, 22), GOLD, [0, 0.43, 0]);
    b.add(g, pill(0.075, 0.56, 14), '#e4323f', [0, 0.88, 0], [0, 0, PI / 2]);
    b.add(g, taper([[0.18, -0.36, 0.05], [0.42, -0.34, 0.25], [0.5, -0.05, 0.32], [0.38, 0.2, 0.36], [0.52, 0.36, 0.4]], [0.05, 0.05, 0.05, 0.045, 0.03], 10, 26), '#22284a');
    b.add(gold, cone(0.07, 0.16, 14), GOLD, [0.55, 0.43, 0.42], [0.2, 0, -0.5]);
  },
  // a wide blade with yellow and black teeth; the car is behind it (−z)
  plough: (b, m) => {
    const g = m.get('gloss');
    const blade = new THREE.CylinderGeometry(0.62, 0.62, 2.5, 30, 1, true, -0.62, 1.24);
    blade.rotateZ(PI / 2);
    blade.scale(1, 0.86, 1);
    const black = new THREE.Color('#1c1f33');
    const yellow = new THREE.Color('#ffce2b');
    const haz = (x: number, y: number, _z: number, c: THREE.Color) => c.copy(Math.floor((x + y * 0.9 + 20) * 2.6) % 2 ? black : yellow);
    // (seen from both sides: an outer and an inner skin)
    const back = blade.clone();
    const idx = back.index!;
    for (let i = 0; i < idx.count; i += 3) {
      const t = idx.getX(i);
      idx.setX(i, idx.getX(i + 1));
      idx.setX(i + 1, t);
    }
    back.computeVertexNormals();
    b.add(g, blade.translate(0, 0, -0.62), (x, y, z, c) => haz(x, y, z, c), [0, 0, 0]);
    b.add(g, back.translate(0, 0, -0.67), '#5b678f', [0, 0, 0]);
    b.add(m.get('gold'), box(2.54, 0.09, 0.14, 0.04), '#dfe6f5', [0, -0.36, -0.12]);
    b.add(g, cyl(0.06, 0.06, 2.5, 12), '#e4323f', [0, 0.38, -0.16], [0, 0, PI / 2]);
    for (const x of [-0.5, 0.5]) b.add(g, box(0.14, 0.14, 0.5, 0.04), '#5b678f', [x, -0.02, -0.34]);
    // the two flags at the corners, so that one can see how wide one is
    for (const x of [-1.2, 1.2]) {
      b.add(g, cyl(0.025, 0.025, 0.5, 8), '#fff4dc', [x, 0.6, -0.16]);
      b.add(g, ball(0.07, 12, 8), '#ff7a2f', [x, 0.87, -0.16]);
    }
  },
  // short, fat and proud
  cannon: (b, m) => {
    const g = m.get('gloss');
    const gold = m.get('gold');
    b.add(g, turned([[0, -0.4], [0.17, -0.38], [0.25, -0.26], [0.26, 0.08], [0.21, 0.42], [0.26, 0.48], [0.26, 0.56], [0.19, 0.56], [0.17, 0.4], [0, 0.4]], 28), band([[-9, '#7a35c9'], [0.45, '#ffc93c']], 'z'), [0, 0.08, 0], [PI / 2, 0, 0]);
    for (const z of [-0.2, 0.06, 0.3]) b.add(gold, ring(0.255, 0.03, 26, 8), GOLD, [0, 0.08, z]);
    b.add(gold, ball(0.09, 14, 10), GOLD, [0, 0.08, -0.46]);
    // stars all over it
    for (let i = 0; i < 5; i++) {
      const a = -0.9 + (i % 3) * 0.9;
      const s = plate((q) => star(q, 0.08), 0.02, 0.008);
      s.translate(0, 0, 0.262);
      s.rotateX(-PI / 2);
      s.rotateZ(-a);
      b.add(gold, s, '#ffe9a8', [0, 0.08, -0.08 + (i % 2) * 0.27]);
    }
    for (const x of [-1, 1]) {
      b.add(g, cyl(0.2, 0.2, 0.09, 22), '#e4323f', [x * 0.3, -0.1, -0.02], [0, 0, PI / 2]);
      b.add(gold, ball(0.06, 12, 8), GOLD, [x * 0.36, -0.1, -0.02]);
    }
  },
  // a ray gun out of an old film: rings, a dish and a ball of ice
  freeze: (b, m) => {
    const g = m.get('gloss');
    b.add(g, turned([[0, -0.36], [0.15, -0.34], [0.23, -0.18], [0.21, 0.04], [0.12, 0.14], [0.08, 0.3], [0, 0.3]], 26), band([[-9, '#22a7d8'], [-0.22, '#f4fbff'], [-0.1, '#22a7d8']], 'z'), [0, 0.04, 0], [PI / 2, 0, 0]);
    for (const [z, r] of [[0.2, 0.17], [0.3, 0.14], [0.4, 0.11]] as const) b.add(g, ring(r, 0.03, 24, 8), '#f4fbff', [0, 0.04, z]);
    b.add(m.get('gold'), turned([[0.02, 0], [0.13, 0.05], [0.2, 0.15], [0.19, 0.15], [0.1, 0.06], [0.02, 0.03]], 24), '#dff3ff', [0, 0.04, 0.42], [PI / 2, 0, 0]);
    b.add(m.get('glow'), ball(0.085, 16, 12), (_x, _y, _z, c) => c.set('#7df3ff').multiplyScalar(1.5), [0, 0.04, 0.56]);
    b.add(g, plate((s) => { s.moveTo(0, 0); s.lineTo(0.3, 0.1); s.quadraticCurveTo(0.26, 0.3, 0.05, 0.34); s.lineTo(0, 0); }, 0.06, 0.02).rotateY(PI / 2), '#e4323f', [0, 0.2, 0]);
    b.add(g, box(0.16, 0.26, 0.16, 0.05), '#2b3a72', [0, -0.2, -0.08], [0.2, 0, 0]);
    // icicles underneath
    for (const [x, z, h] of [[-0.09, 0.0, 0.2], [0.07, 0.06, 0.16], [0.0, -0.22, 0.13]] as const) b.add(g, cone(0.035, h, 8), '#dff6ff', [x, -0.18 - h * 0.3, z], [PI, 0, 0]);
  },
  // the horseshoe everybody draws when they draw a magnet; it pulls towards +z
  magnet: (b, m) => {
    const g = m.get('gloss');
    const n = 26;
    const pts: V3[] = [];
    pts.push([-0.4, 0, 0.42]);
    for (let i = 0; i <= n; i++) {
      const a = PI + (i / n) * PI;
      pts.push([Math.cos(a) * 0.4, 0, Math.sin(a) * 0.4 + 0.06]);
    }
    pts.push([0.4, 0, 0.42]);
    b.add(g, taper(pts, [0.17, 0.17], 18, 50), band([[-9, '#e4202f'], [0.2, '#eef3ff']], 'z'));
    // the lines of force
    const glow = m.get('glow');
    for (let i = 0; i < 3; i++) {
      const bolt = plate((s) => { s.moveTo(0, 0.12); s.lineTo(0.07, 0.02); s.lineTo(0.02, 0.02); s.lineTo(0.06, -0.12); s.lineTo(-0.06, 0.0); s.lineTo(0, 0.0); }, 0.03, 0.006);
      bolt.rotateX(-PI / 2);
      b.add(glow, bolt, (_x, _y, _z, c) => c.set('#ffe14d').multiplyScalar(1.3), [(i - 1) * 0.4, 0, 0.7 + (i === 1 ? 0.1 : 0)]);
    }
  },
  // a goal that has eaten too much
  minigoal: (b, m) => {
    const g = m.get('gloss');
    const white = '#ffffff';
    for (const x of [-0.5, 0.5]) b.add(g, cyl(0.045, 0.045, 0.6, 12), white, [x, 0, 0.1]);
    b.add(g, cyl(0.045, 0.045, 1.08, 12), white, [0, 0.3, 0.1], [0, 0, PI / 2]);
    for (const x of [-0.5, 0.5]) b.add(g, ball(0.062, 12, 8), white, [x, 0.3, 0.1]);
    const c = m.get('cloth');
    for (let i = -4; i <= 4; i++) b.add(c, cyl(0.009, 0.009, 0.7, 5), '#dfe8ff', [i * 0.12, 0.02, -0.1], [0.52, 0, 0]);
    for (let j = 0; j < 5; j++) b.add(c, cyl(0.009, 0.009, 1, 5), '#dfe8ff', [0, 0.27 - j * 0.13, 0.05 - j * 0.08], [0, 0, PI / 2]);
    // two arrows: wider!
    for (const x of [-1, 1]) {
      const a = plate((s) => { s.moveTo(0.3, 0); s.lineTo(0.12, 0.15); s.lineTo(0.12, 0.06); s.lineTo(-0.1, 0.06); s.lineTo(-0.1, -0.06); s.lineTo(0.12, -0.06); s.lineTo(0.12, -0.15); }, 0.06, 0.02);
      if (x < 0) a.rotateZ(PI);
      b.add(g, a, '#ff7a2f', [x * 0.26, 0.02, 0.3]);
    }
  },
  // does nothing. Beautifully
  hat: (b, m) => {
    // (painted, not metal: real gold only mirrors the night, and then it's a brown hat)
    const gold = m.get('gloss');
    b.add(gold, turned([[0, -0.04], [0.5, -0.04], [0.54, 0.0], [0.5, 0.03], [0.29, 0.03], [0.28, 0.2], [0.31, 0.46], [0.27, 0.5], [0, 0.5]], 36), (_x, y, _z, c) => c.set('#ffae12').lerp(lerpC.set('#ffd04c'), Math.max(0, Math.min(1, y * 2.1))), [0, 0, 0]);
    b.add(m.get('gloss'), turned([[0.292, 0.04], [0.31, 0.06], [0.302, 0.16], [0.283, 0.17]], 36), '#c2182f');
    b.add(gold, plate((s) => star(s, 0.09), 0.03, 0.01), '#fff0b8', [0, 0.11, 0.3], [-0.05, 0, 0]);
  },
  // everybody has one of these: the brass horn with a rubber ball
  horn: (b, m) => {
    const gold = m.get('gold');
    b.add(gold, turned([[0.03, -0.3], [0.045, 0], [0.09, 0.2], [0.2, 0.32], [0.215, 0.33], [0.19, 0.31], [0.07, 0.18], [0.02, 0]], 26), GOLD, [0, 0, 0], [PI / 2, 0, 0]);
    b.add(gold, ring(0.09, 0.028, 22, 8), GOLD, [0, 0.02, -0.12], [0, PI / 2, 0]);
    b.add(m.get('gloss'), dome(0.13, PI, 20, 14), '#1d2036', [0, 0, -0.42], [0, 0, 0], [1, 1, 1.25]);
  },
};

/** One of the wares, ready to be put somewhere. */
export function ware(kind: Ware, mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  MAKE[kind](b, mats);
  b.into(g);
  g.name = kind;
  return g;
}

/** A mix of two colours (for things that are painted by hand). */
export const mix = (a: string, b: string, k: number): string => `#${lerpC.set(a).lerp(new THREE.Color(b), k).getHexString()}`;
