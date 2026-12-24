import * as THREE from 'three';
import { cyl } from '../../figures/shapes.ts';
import { canvasTex } from '../../games/kit.ts';
import { Build, type Mats } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KRANSEKAGE: rings of almond, smaller and smaller, with icing in zigzag and
//  flags all over. No Danish New Year without one. (It's the second prize, and
//  it's what one eats at midnight.)
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;

/** `height` = with the flag on top. It stands on a golden dish. */
export function kransekage(mats: Mats, height = 3, rings = 13): THREE.Group {
  const g = new THREE.Group();
  const tube = 0.17;
  const tall = 0.12 + tube * 2 + (rings - 1) * tube * 1.62 + 0.75;
  const s = height / tall;
  const b = new Build();
  const dough = mats.get('matte');
  const icing = mats.get('gloss');
  b.add(mats.get('gold'), cyl(1.36 * s, 1.24 * s, 0.1 * s, 60), '#ffc04a', [0, 0.05 * s, 0]);
  for (let i = 0; i < rings; i++) {
    const r = (0.98 - (i / rings) * 0.8) * s;
    const t = tube * s;
    const y = (0.1 + tube + i * tube * 1.62) * s;
    // (baked: darker on the outside and underneath)
    b.add(
      dough,
      new THREE.TorusGeometry(r, t, 14, 46).rotateX(PI / 2),
      (x, py, z, c) => {
        const out = (Math.hypot(x, z) - r) / t;
        const n = Math.sin(x * 23 + i) * Math.sin(z * 19 + py * 31) * 0.05;
        c.set('#e2a55a').multiplyScalar(0.9 - out * 0.16 + ((py - y) / t) * 0.1 + n);
      },
      [0, y, 0],
    );
    const pts: THREE.Vector3[] = [];
    const waves = Math.max(6, Math.round((r / s) * 13));
    for (let k = 0; k < waves * 6; k++) {
      const a = (k / (waves * 6)) * PI * 2;
      const u = Math.sin(a * waves) * 0.85 + 0.35;
      const q = r + Math.sin(u) * t * 1.05;
      pts.push(new THREE.Vector3(Math.cos(a) * q, y + Math.cos(u) * t * 1.05, Math.sin(a) * q));
    }
    b.add(icing, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), waves * 11, 0.03 * s, 6, true), '#ffffff');
  }
  // the flags
  const cloth = new THREE.MeshStandardMaterial({
    map: canvasTex(148, 112, (q, w, h) => {
      q.fillStyle = '#c8102e';
      q.fillRect(0, 0, w, h);
      q.fillStyle = '#ffffff';
      q.fillRect(48, 0, 16, h);
      q.fillRect(0, 48, w, 16);
    }),
    side: THREE.DoubleSide,
    roughness: 0.8,
  });
  const flag = (x: number, y: number, z: number, k: number, turn: number, lean: number) => {
    b.add(mats.get('matte'), cyl(0.018 * s * k, 0.018 * s * k, 0.8 * s * k, 8), '#fff4d8', [x + Math.sin(turn) * lean * 0.4 * s * k, y + 0.4 * s * k, z + Math.cos(turn) * lean * 0.4 * s * k], [Math.cos(turn) * lean, 0, -Math.sin(turn) * lean]);
    const f = new THREE.Mesh(new THREE.PlaneGeometry(0.5 * s * k, 0.34 * s * k), cloth);
    f.position.set(x + Math.sin(turn) * lean * 0.66 * s * k + 0.25 * s * k, y + 0.63 * s * k, z + Math.cos(turn) * lean * 0.66 * s * k);
    g.add(f);
  };
  flag(0, (0.1 + tube * 2 + (rings - 1) * tube * 1.62) * s - 0.08 * s, 0, 1, 0, 0);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * PI * 2 + 0.5;
    const n = 1 + (i % 3) * 3;
    const r = (0.98 - (n / rings) * 0.8 + tube * 0.5) * s;
    flag(Math.sin(a) * r, (0.1 + tube + n * tube * 1.62) * s, Math.cos(a) * r, 0.62, a, 0.55);
  }
  b.into(g);
  g.name = 'kransekage';
  g.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  return g;
}
