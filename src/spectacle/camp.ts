import * as THREE from 'three';
import { Bag, ball, cone, cyl, type V3 } from '../figures/shapes.ts';
import { Rng } from '../games/kit.ts';
import { glowTexture, paints } from './common.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Little striped tents and lamp posts in the snow: what stands round the foot
//  of the big things on the other side of the houses, so that nothing out there
//  stands all alone in a white field.
// ─────────────────────────────────────────────────────────────────────────────

const TAU = Math.PI * 2;
const [S, C] = [Math.sin, Math.cos];
const STRIPES: [string, string][] = [['#d9263c', '#fff3dc'], ['#2f6fe0', '#fff3dc'], ['#f2a51f', '#fff3dc'], ['#7a3fd0', '#ffd9ec'], ['#1f9a6a', '#fff3dc']];

/** One tent: straight sides, a roof that swings up to a point, lamps along the edge, and light in the doorway. */
function tent(b: Bag, x: number, z: number, yaw: number, s: number, [one, two]: [string, string]): void {
  const N = 14;
  const at = (r: number, a: number, y: number): V3 => [x + S(a + yaw) * r * s, y * s, z + C(a + yaw) * r * s];
  const wedge = (r0: number, r1: number, y0: number, y1: number, i: number) => {
    const g = new THREE.CylinderGeometry(r1, r0, y1 - y0, 2, 1, true, (i / N) * TAU, TAU / N);
    b.add(g, i % 2 ? one : two, [x, ((y0 + y1) / 2) * s, z], [0, yaw - TAU / N / 2, 0], s);
  };
  for (let i = 0; i < N; i++) {
    // (the doorway is where the first of them would have been)
    if (i) wedge(2.5, 2.55, 0, 2.1, i);
    wedge(2.95, 1.7, 2.1, 2.95, i);
    wedge(1.7, 0.75, 2.95, 4.0, i);
    wedge(0.75, 0.06, 4.0, 5.5, i);
    // the edge hangs down in tongues
    b.add(new THREE.CircleGeometry(0.62, 8, Math.PI, Math.PI), i % 2 ? one : two, at(2.9, (i / N) * TAU, 2.12), [0, yaw + (i / N) * TAU, 0], s);
    b.add(ball(0.13, 6, 4), i % 2 ? '#ffd27a' : '#ff9a6a', at(3.0, ((i + 0.5) / N) * TAU, 2.2), [0, 0, 0], s, 'glow');
  }
  b.add(cyl(2.2, 2.2, 1.9, 10, true).scale(-1, 1, 1), '#ffb552', [x, 0.95 * s, z], [0, 0, 0], s * 0.8, 'glow');
  // a flag, and snow on the top
  b.add(cyl(0.05, 0.05, 1.5, 6), '#ffcf4a', [x, 6.1 * s, z], [0, 0, 0], s, 'metal');
  b.add(cone(0.3, 1.1, 3), one, [x + 0.55 * s, 6.55 * s, z], [0, 0, -Math.PI / 2], s);
}

/** A lamp post with three round lamps. */
function post(b: Bag, x: number, z: number, s: number): void {
  b.add(cyl(0.12, 0.08, 4.2, 8), '#1b2350', [x, 2.1 * s, z], [0, 0, 0], s, 'skin');
  b.add(cyl(0.34, 0.2, 0.5, 10), '#1b2350', [x, 0.25 * s, z], [0, 0, 0], s, 'skin');
  b.add(cyl(0.05, 0.05, 1.7, 6), '#1b2350', [x, 3.9 * s, z], [0, 0, Math.PI / 2], s, 'skin');
  for (const [dx, y] of [[-0.85, 4.15], [0, 4.6], [0.85, 4.15]]) b.add(ball(0.3, 10, 8), '#ffe2a8', [x + dx * s, y * s, z], [0, 0, 0], s, 'glow');
}

/**
 * `tents` tents in a ring between `r0` and `r1` from the middle, with the
 * doorways towards it, and lamp posts between them. `skip`: a direction
 * (radians, 0 = +z) that's kept free.
 */
export function camp(env: THREE.Texture, tents: number, r0: number, r1: number, seed: number, skip?: number): THREE.Group {
  const rng = new Rng(seed);
  const g = new THREE.Group();
  const b = new Bag();
  const warm = new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ff9a45', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
  const spots: [number, number, number][] = [];
  for (let i = 0; i < tents; i++) {
    const a = ((i + 0.5 + (rng.next() - 0.5) * 0.35) / tents) * TAU;
    if (skip !== undefined && C(a - skip) > 0.93) continue;
    const r = r0 + (r1 - r0) * (i % 2 ? 0.2 + 0.3 * rng.next() : 0.7 + 0.3 * rng.next());
    const s = 0.95 + rng.next() * 0.7;
    tent(b, S(a) * r, C(a) * r, a + Math.PI, s, STRIPES[(i + seed) % STRIPES.length]);
    spots.push([S(a) * (r - 2 * s), C(a) * (r - 2 * s), 13 * s]);
    const p = a + (0.5 / tents) * TAU;
    post(b, S(p) * r0, C(p) * r0, 1.05);
    spots.push([S(p) * r0, C(p) * r0, 9]);
  }
  for (const m of b.build(paints(env))) {
    m.userData.noShadow = true;
    g.add(m);
  }
  // the light they throw on the snow
  const pools = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2), warm, spots.length);
  const m = new THREE.Matrix4();
  spots.forEach(([x, z, w], i) => pools.setMatrixAt(i, m.makeScale(w, 1, w).setPosition(x, 0.07 + i * 0.002, z)));
  pools.userData.noShadow = true;
  pools.renderOrder = 1;
  g.add(pools);
  return g;
}
