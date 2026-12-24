import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { ball, cone, cyl, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { Rng } from '../kit.ts';
import { box, type Ctx, type Hero } from './kit.ts';
import { glassPane, icicles, lantern, windowMat } from './skov-house.ts';
import { Grove, stuff, type Part } from './skov-set.ts';
import { SNOW, Shape, pebble } from './skov-snow.ts';
import { limb, wander } from './skov-trees.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The old oak. It has been hollow for three hundred years, and by now it has a
//  face: two round windows for eyes, a broken branch for a nose and a front
//  door for a mouth. Somebody is at home. Once in a while it blinks.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sm = THREE.MathUtils.smoothstep;

const EYES: V3[] = [[-1.22, 6.75, 2.42], [1.3, 6.9, 2.36]];

let trunk: THREE.BufferGeometry | null = null;

function trunkClay(): THREE.BufferGeometry {
  if (trunk) return trunk;
  const c = new Clay([-7.8, -1.2, -7.4], [7.8, 17.4, 7.6], 0.31);
  const B = '#7b6e68';
  c.limb([0, -1, 0], [0.1, 5, -0.1], 3.05, 2.45, B);
  c.limb([0.1, 5, -0.1], [-0.3, 11.5, -0.4], 2.5, 2.0, B, 0.9);
  // the roots grip the ground; between two of them there's room for a chest
  for (const [a, len, r] of [[-0.62, 5.6, 1.05], [0.06, 4.7, 0.75], [1.02, 5.9, 1.0], [1.9, 5.2, 0.95], [2.75, 5.6, 1.05], [3.7, 5.3, 0.95], [4.65, 5.7, 1.05]]) {
    const [k, q] = [Math.sin(a), Math.cos(a)];
    c.limb([k * 1.7, 2.6, q * 1.7], [k * 3.5, 0.55, q * 3.5], r * 1.25, r, B, 1.1);
    c.limb([k * 3.5, 0.55, q * 3.5], [k * len + q * 0.5, -0.5, q * len - k * 0.5], r, r * 0.45, B, 0.5);
  }
  // the boughs
  for (const [a, up, r] of [[0.5, 16.2, 1.0], [2.4, 15.2, 1.05], [4.3, 15.8, 0.95], [5.6, 14.2, 0.85]]) c.limb([-0.3, 10.8, -0.4], [Math.sin(a) * 4.6, up, Math.cos(a) * 4.2], 1.5, r * 0.62, B, 1.0);
  // the face: hollows for the eyes, heavy brows, a stump of a nose, cheeks
  for (const [i, [x, y, z]] of EYES.entries()) {
    c.scoop([x, y, z + 0.45], [0.92, 0.95, 0.9], '#2c1c14', 0.25);
    c.limb([x - 0.95, y + 0.95 + (i ? 0.15 : 0.45), z - 0.15], [x + 0.95, y + 0.95 + (i ? 0.45 : 0.1), z - 0.15], 0.42, 0.42, B, 0.4);
    c.egg([x * 1.35, y - 1.5, z - 0.35], [0.95, 0.65, 0.6], B, 0.6);
  }
  c.limb([0.05, 5.2, 2.1], [0.2, 5.0, 3.75], 0.72, 0.46, B, 0.45);
  c.dab([0.21, 5.0, 3.95], [0.5, 0.5, 0.35], '#c9a06a', 0.1);
  // the doorway, and lips of bark around it
  c.shape([-1.9, -1, 1.4], [1.9, 4.2, 3.9], B, 0.35, (x, y, z) => {
    const d = Math.hypot(x, Math.max(0, y - 2.1)) - 1.45;
    return Math.hypot(d, z - 2.75) - 0.42;
  });
  c.warp((d, x, y, z) => {
    const inDoor = Math.max(Math.hypot(x, Math.max(0, y - 2.1)) - 1.3, 2.55 - z, -y + 0.1);
    d = Math.max(d, -inDoor);
    // furrows that run up along the trunk
    const a = Math.atan2(x, z);
    const r = Math.sin(a * 9 + Math.sin(y * 0.7) * 1.3) * 0.6 + Math.sin(a * 5 - y * 0.5) * 0.4;
    return d + r * 0.2 * (Math.hypot(x, y - 6.8, z - 2.6) < 2.3 ? 0.35 : 1);
  });
  c.tint((k, x, y, z) => {
    const a = Math.atan2(x, z);
    const f = Math.sin(a * 9 + Math.sin(y * 0.7) * 1.3);
    k.multiplyScalar(0.8 - f * 0.34);
    // moss on the weather side
    k.lerp(new THREE.Color('#5d7046'), 0.45 * sm(Math.sin(a - 2.4), 0.3, 1) * sm(Math.sin(y * 1.7 + a * 3), -0.2, 0.7) * sm(8 - y, 0, 6));
  });
  trunk = c.skin();
  // snow lies on whatever faces up
  const n = trunk.attributes.normal as THREE.BufferAttribute;
  const k = trunk.attributes.color as THREE.BufferAttribute;
  const col = new THREE.Color();
  const white = new THREE.Color(SNOW);
  for (let i = 0; i < n.count; i++) {
    const t = sm(n.getY(i), 0.42, 0.8);
    if (t <= 0) continue;
    col.fromBufferAttribute(k, i).lerp(white, t);
    k.setXYZ(i, col.r, col.g, col.b);
  }
  return trunk;
}

/** The boughs go on as branches, with snow along their backs and last year's leaves that never fell off. */
function crown(rng: Rng, fine: boolean): THREE.BufferGeometry {
  const s = new Shape();
  const bark = new THREE.Color('#4d3c31');
  const paint = (_u: number, _a: number, k: THREE.Color) => k.copy(bark);
  const thin = (n: number, a: number, b: number) => [...Array(n + 1)].map((_, i) => a + (b - a) * Math.pow(i / n, 0.8));
  const leaf = [new THREE.Color('#7a4420'), new THREE.Color('#9a5a26'), new THREE.Color('#5e3418')];
  const grow = (from: THREE.Vector3, dir: THREE.Vector3, len: number, r: number, level: number) => {
    const n = level === 0 ? 8 : level === 1 ? 5 : 3;
    const pts = wander(rng, from, dir, len, n, { bend: level === 0 ? 0.3 : 0.38, pull: level === 0 ? 0.1 : level === 1 ? 0.25 : -0.1 });
    limb(s, pts, thin(n, r, r * (level === 0 ? 0.32 : 0.28)), fine ? [9, 6, 4][level] : [6, 4, 3][level], 0.08 + r * 0.55, paint);
    if (level === 2) {
      if (rng.chance(0.4)) {
        const tip = pts[n];
        for (let i = 0; i < 4; i++) {
          const a = rng.range(0, 6.28);
          const p = tip.clone().add(V(Math.cos(a) * 0.12, -0.05, Math.sin(a) * 0.12));
          const q = p.clone().add(V(Math.cos(a) * 0.3, -0.42, Math.sin(a) * 0.3));
          const w = V(-Math.sin(a) * 0.13, 0, Math.cos(a) * 0.13);
          const mid = p.clone().lerp(q, 0.5);
          const c = rng.pick(leaf);
          s.tuft(mid.clone().add(w), mid.clone().sub(w), p, V(0.2, 0.9, 0.3), c, c);
          s.tuft(mid.clone().sub(w), mid.clone().add(w), q, V(0.2, 0.9, 0.3), c, c);
        }
      }
      return;
    }
    const m = level === 0 ? (fine ? 7 : 5) : fine ? 5 : 3;
    for (let i = 0; i < m; i++) {
      const t = 0.22 + (i / m) * 0.78;
      const f = t * n;
      const k = Math.min(n - 1, Math.floor(f));
      const at = pts[k].clone().lerp(pts[k + 1], f - k);
      const along = pts[k + 1].clone().sub(pts[k]).normalize();
      const side = V(rng.range(-1, 1), rng.range(-0.1, 0.8), rng.range(-1, 1)).addScaledVector(along, 0.55).normalize();
      grow(at, side, len * rng.range(0.42, 0.66) * (1.15 - t * 0.5), r * (1 - t * 0.62) * 0.55, level + 1);
    }
  };
  for (const [a, up, r, len] of [[0.5, 16.2, 0.62, 9.5], [2.4, 15.2, 0.66, 9], [4.3, 15.8, 0.6, 9.5], [5.6, 14.2, 0.55, 8]]) grow(V(Math.sin(a) * 4.45, up - 0.25, Math.cos(a) * 4.05), V(Math.sin(a) * 0.9, 0.62, Math.cos(a) * 0.9), len, r, 0);
  grow(V(-0.3, 11.5, -0.4), V(-0.1, 1, -0.15), 12, 1.1, 0);
  grow(V(-2.0, 9.6, 0.3), V(-1, 0.32, 0.35), 5.5, 0.42, 1);
  grow(V(1.6, 10.2, 0.4), V(1, 0.4, 0.5), 6, 0.46, 1);
  return s.geometry();
}

export function oak(ctx: Ctx, h: Hero): void {
  const { mats } = ctx;
  const rng = new Rng(31);
  const grove = Grove.of(mats);
  const p = grove.part(ctx, h);
  const wood = stuff.wood(mats);
  const matte = stuff.matte(mats);
  p.shape(grove.snow, trunkClay().clone());
  p.shape(grove.snow, crown(rng, true));

  // snow in the fork, on the roots, on the nose and over the eyes
  p.snow([-0.3, 12.4, -0.3], 2.1, 1.3, 1.9, { lumps: 1.6, seg: 24 });
  for (const [a, d, y, r] of [[-0.62, 3.6, 1.15, 0.85], [1.02, 3.7, 1.15, 0.85], [1.9, 3.5, 1.1, 0.9], [2.75, 3.6, 1.2, 0.9], [3.7, 3.5, 1.1, 0.9], [4.65, 3.6, 1.2, 0.9]]) p.snow([Math.sin(a) * d, y, Math.cos(a) * d], r, 0.55, r * 1.25, { rot: [0.42 * Math.cos(a), a, -0.1] });
  p.snow([0.18, 5.36, 3.2], 0.5, 0.34, 0.72, { rot: [0.12, 0, 0] });
  p.snow([-1.22, 8.0, 2.55], 0.95, 0.42, 0.45, { rot: [0.3, 0, -0.16] });
  p.snow([1.3, 8.1, 2.5], 0.95, 0.42, 0.45, { rot: [0.3, 0, 0.15] });

  // eyes with a light behind them
  for (const [i, [x, y, z]] of EYES.entries()) {
    const yaw = x * 0.22;
    p.add(windowMat(mats), glassPane(1.5, 1.5, 3, true), '#ffffff', [x, y, z - 0.02], [0, yaw, 0]);
    p.add(wood, ring(0.78, 0.13, 26, 8), '#c79a6e', [x, y, z + 0.05], [0, yaw, 0]);
    p.add(wood, box(0.09, 1.5, 0.09, 0.03, 1), '#c79a6e', [x, y, z + 0.05], [0, yaw, i ? 0.12 : -0.1]);
    p.add(wood, box(1.5, 0.09, 0.09, 0.03, 1), '#c79a6e', [x, y, z + 0.05], [0, yaw, i ? 0.12 : -0.1]);
    p.lamp([x * 1.2, y - 0.2, z + 2.4], { power: 0.85, halo: 4.2, glow: 0.24, flicker: 0.12 });
  }

  // the door
  const arch = (w: number, top: number, d: number) => plate((s) => {
    s.moveTo(-w, 0);
    s.lineTo(-w, top);
    s.absarc(0, top, w, Math.PI, 0, true);
    s.lineTo(w, 0);
    s.lineTo(-w, 0);
  }, d, 0.03);
  p.add(wood, arch(1.24, 2.1, 0.2), (x, _y, _z, out) => out.set(Math.abs((((x + 10) * 2.6) % 1) - 0.5) > 0.43 ? '#2a4a3a' : '#3f7a5c'), [0, 0.1, 2.72]);
  p.add(windowMat(mats), glassPane(0.7, 0.7, 0, true), '#ffffff', [0, 2.3, 2.88]);
  p.add(wood, ring(0.37, 0.07, 20, 7), '#c79a6e', [0, 2.3, 2.88]);
  p.add(stuff.metal(mats), ball(0.11, 10, 8), '#e8b64a', [0.85, 1.4, 2.92]);
  for (const y of [0.75, 2.05]) p.add(stuff.metal(mats), box(1.0, 0.13, 0.07, 0.03, 1), '#4a4658', [-0.62, y, 2.88]);
  for (const [i, z] of [3.3, 4.0].entries()) p.add(stuff.stone(mats), pebble(rng, 0.4), i ? '#7d8296' : '#8d8f9c', [0.05, 0.12 - i * 0.05, z + 0.1], [0, i, 0], [1.25 - i * 0.2, 0.7, 0.55]);
  icicles(p, rng, [-1.2, 3.5, 3.2], [1.2, 3.5, 3.2], 8, 0.55);

  // a pipe that sticks out: they have a stove in there
  p.add(stuff.metal(mats), taper([[-1.9, 8.8, -0.3], [-2.9, 9.1, -0.2], [-3.05, 10.6, -0.2]], [0.27, 0.27, 0.27], 10, 12), '#5a5668');
  p.add(stuff.metal(mats), cone(0.52, 0.4, 14), '#5a5668', [-3.05, 11.15, -0.2]);
  p.smoke([-3.05, 11.2, -0.2], { rise: 8, size: 2.8, life: 9, n: 10, thick: 0.4 });

  // the post box, and lanterns in the branches
  p.log([-3.3, -0.2, 5.6], [-3.35, 2.1, 5.65], 0.13, '#c79a6e');
  p.add(wood, box(1.0, 0.8, 0.7, 0.14), '#c8322e', [-3.35, 2.4, 5.65], [0, 0.35, 0.05]);
  p.add(matte, box(0.62, 0.42, 0.03, 0.01, 1), '#fff6e4', [-3.12, 2.62, 5.98], [0.3, 0.35, 0.3]);
  p.snow([-3.35, 2.78, 5.65], 0.55, 0.34, 0.42, { rot: [0, 0.35, 0.05] });
  const hang: V3[] = [[-4.6, 8.3, 2.6], [4.3, 9.2, 3.0], [3.4, 11.6, -2.6]];
  for (const [i, at] of hang.entries()) {
    p.add(matte, cyl(0.025, 0.025, 2.4, 5), '#2c1c14', [at[0], at[1] + 2.6, at[2]]);
    lantern(p, at, 0.8 - i * 0.08);
  }

  // the owl lives upstairs
  owl(p, [0.35, 10.1, 1.75]);

  const lids = blink(ctx, p);
  ctx.add(lids);

  const s = p.scale;
  ctx.solid(h.x, h.z, 3.6 * s, 26 * s);
  for (const [x, z] of [[2.3, 5], [-4.4, -3.4], [5.4, -1.6]]) {
    const w = p.where(x, 0, z);
    ctx.spot(w.x, ctx.heightAt(w.x, w.z), w.z);
  }
}

/** A round owl in a hole. */
function owl(p: Part, [x, y, z]: V3): void {
  const down = stuff.cloth(p.mats);
  const shiny = stuff.gloss(p.mats);
  p.add(stuff.matte(p.mats), ball(1, 18, 12), '#1c110c', [x, y + 0.1, z - 0.15], [0, 0, 0], [0.95, 1.1, 0.35]);
  p.add(down, turned([[0.01, -0.75], [0.42, -0.7], [0.62, -0.3], [0.6, 0.15], [0.52, 0.45], [0.3, 0.68], [0.01, 0.74]], 18), (px, py, pz, out) => out.set(pz > z + 0.42 && py < y ? (Math.sin(py * 22) * Math.sin(px * 22) > 0.1 ? '#a88a6c' : '#efe2cc') : '#8d6c50'), [x, y, z + 0.1]);
  for (const s of [-1, 1]) {
    p.add(stuff.matte(p.mats), ball(0.24, 14, 10), '#f7ecd6', [x + s * 0.21, y + 0.3, z + 0.5], [0, 0, 0], [1, 1, 0.5]);
    p.add(shiny, ball(0.135, 12, 9), '#1b1210', [x + s * 0.2, y + 0.3, z + 0.61], [0, 0, 0], [1, 1, 0.55]);
    p.add(down, cone(0.13, 0.34, 7), '#6f5340', [x + s * 0.32, y + 0.72, z + 0.2], [0, 0, -s * 0.35]);
  }
  p.add(shiny, cone(0.075, 0.2, 7), '#e8a33a', [x, y + 0.16, z + 0.68], [Math.PI - 0.5, 0, 0]);
}

/** Two eyelids of bark that come down now and then. */
function blink(ctx: Ctx, p: Part): THREE.InstancedMesh {
  const g = new THREE.SphereGeometry(0.86, 18, 9, 0, Math.PI * 2, 0, Math.PI / 2);
  g.rotateX(Math.PI / 2);
  g.scale(1, 1, 0.4);
  const n = g.attributes.position.count;
  const c = new THREE.Color('#6a5444');
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_, i) => [c.r, c.g, c.b][i % 3]), 3));
  const im = new THREE.InstancedMesh(g, stuff.wood(ctx.mats), 2);
  im.frustumCulled = false;
  im.userData.noCast = true;
  const m = new THREE.Matrix4();
  const set = (k: number) => {
    for (const [i, [x, y, z]] of EYES.entries()) {
      m.compose(V(x, y + 0.86 * (1 - k), z - 0.12), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, x * 0.22, 0)), V(1, Math.max(0.001, k), k > 0.02 ? 1 : 0.001));
      im.setMatrixAt(i, m.premultiply(p.world));
    }
    im.instanceMatrix.needsUpdate = true;
  };
  set(0);
  im.visible = false;
  let next = 3;
  ctx.animate((_dt, t) => {
    if (t < next) return;
    const a = t - next;
    // slowly down, a moment's sleep, and up again
    const k = a < 0.5 ? sm(a, 0, 0.5) : a < 0.9 ? 1 : 1 - sm(a, 0.9, 1.3);
    im.visible = a < 1.3;
    if (im.visible) set(k);
    else next = t + 5 + Math.random() * 7;
  });
  return im;
}
