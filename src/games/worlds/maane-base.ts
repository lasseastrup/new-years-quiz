import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, dome, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { Build, box, fade, glow, heroGroup, type Ctx, type Hero } from './kit.ts';
import { firTree, groundUnder, rod } from './maane-craft.ts';
import { board, lampWire, moonKit, pennants, sag, settle } from './maane-kit.ts';
import { clearGlass } from './zorp.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The moon base: a greenhouse of glass with the Christmas tree in the middle,
//  a blown-up house with an airlock (and a wreath on it), an observatory that
//  looks at the Earth all night, and tubes to run through between them.
//  It faces +z.
// ─────────────────────────────────────────────────────────────────────────────

const ORANGE = '#ff8430';
const TEAL = '#2fb8ad';
const WHITE = '#e6e1d6';
const GOLD = '#ffc65a';
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A round window (facing +z, then turned by `rot`) with a frame, a cross and warm light. */
function porthole(b: Build, ctx: Ctx, at: V3, rot: V3, r: number, frame = GOLD): void {
  const old = b.base.clone();
  b.base.multiply(new THREE.Matrix4().compose(v(...at), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot, 'YXZ')), v(1, 1, 1)));
  const { mats } = ctx;
  const big = r > 0.45;
  b.add(mats.get('gold'), ring(r, r * 0.16, big ? 28 : 16, big ? 10 : 6), frame);
  b.add(mats.get('glow'), new THREE.CircleGeometry(r, big ? 24 : 14), '#ffc578', [0, 0, -r * 0.02]);
  b.add(mats.get('matte'), new THREE.BoxGeometry(r * 2, r * 0.1, r * 0.1), '#6b4a34', [0, 0, r * 0.03]);
  b.add(mats.get('matte'), new THREE.BoxGeometry(r * 0.1, r * 2, r * 0.1), '#6b4a34', [0, 0, r * 0.03]);
  b.base.copy(old);
}

/** A green wreath with berries and a red bow (facing +z). */
export function wreath(b: Build, ctx: Ctx, at: V3, r: number): void {
  const { mats } = ctx;
  const leaf = mats.get('leaf');
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    b.add(leaf, new THREE.IcosahedronGeometry(r * 0.3, 1), i % 2 ? '#2d7a3c' : '#1d5c30', [at[0] + Math.cos(a) * r, at[1] + Math.sin(a) * r, at[2]], [i, i * 1.7, 0]);
    if (i % 2) b.add(mats.get('gloss'), ball(r * 0.1, 8, 6), '#ff3346', [at[0] + Math.cos(a + 0.12) * r * 1.02, at[1] + Math.sin(a + 0.12) * r * 1.02, at[2] + r * 0.26]);
  }
  for (const s of [-1, 1]) {
    b.add(mats.get('matte'), new THREE.TorusGeometry(r * 0.24, r * 0.09, 8, 16), '#e02f3c', [at[0] + s * r * 0.26, at[1] - r * 0.98, at[2] + r * 0.32], [0, 0, 0], [1, 0.7, 1]);
    b.add(mats.get('matte'), box(r * 0.17, r * 0.7, r * 0.06, 0.01, 1), '#e02f3c', [at[0] + s * r * 0.16, at[1] - r * 1.36, at[2] + r * 0.3], [0, 0, s * 0.3]);
  }
}

/** A plant with big soft leaves. */
function plant(b: Build, ctx: Ctx, at: V3, h: number, turn: number): void {
  const { mats } = ctx;
  const leaf = mats.get('leaf');
  b.add(mats.get('gloss'), turned([[h * 0.13, 0], [h * 0.17, h * 0.2], [h * 0.15, h * 0.2], [0, h * 0.18]], 16), ORANGE, at);
  b.add(leaf, taper([[at[0], at[1] + h * 0.15, at[2]], [at[0] + h * 0.04, at[1] + h * 0.4, at[2]], [at[0], at[1] + h * 0.62, at[2]]], [h * 0.045, h * 0.03], 7, 6), '#6a8a3a');
  for (let i = 0; i < 8; i++) {
    const g = new THREE.SphereGeometry(1, 8, 5);
    const p = g.attributes.position as THREE.BufferAttribute;
    const L = h * (0.36 + 0.06 * ((i * 7) % 3));
    for (let k = 0; k < p.count; k++) {
      const t = p.getX(k) * 0.5 + 0.5;
      p.setXYZ(k, t * L, p.getY(k) * h * 0.012 + Math.sin(t * 2.4) * L * 0.34 - t * t * L * 0.42, p.getZ(k) * h * 0.1 * Math.sin(Math.min(1, t * 1.25) * Math.PI * 0.85 + 0.2));
    }
    g.computeVertexNormals();
    b.add(leaf, g, fade('#2f8f45', '#9bd65a', at[1] + h * 0.45, at[1] + h * 0.9), [at[0], at[1] + h * 0.6, at[2]], [0, turn + i * 2.4, 0.15 + (i % 3) * 0.2]);
  }
}

/** A garland with a letter on every flag (between the words there's a star). */
function letters(b: Build, ctx: Ctx, a: THREE.Vector3, z: THREE.Vector3, drop: number, text: string, size: number): void {
  const { signs } = moonKit(ctx);
  const string = sag(a, z, drop, 16);
  b.add(ctx.mats.get('matte'), taper(string.map((p): V3 => [p.x, p.y, p.z]), [0.045, 0.045], 5, 18), '#e8e2d6');
  const n = text.length;
  // (nothing right at the ends: that's where the poles are)
  const line = sag(a, z, drop, n + 1);
  const dir = z.clone().sub(a).setY(0).normalize();
  const face = Math.atan2(-dir.z, dir.x);
  const cols = ['#d4152c', '#1f7f78', '#e8891c', '#5b3fb0'];
  for (let i = 0; i < n; i++) {
    const p = line[i + 1];
    const lean = Math.atan2(line[Math.min(n + 1, i + 2)].y - line[i].y, line[i + 2].distanceTo(line[i])) * 0.8;
    const draw = (c: CanvasRenderingContext2D, w: number, h: number) => {
      c.fillStyle = cols[i % cols.length];
      c.fillRect(-4, -4, w + 8, h + 8);
      c.fillStyle = '#fff6e2';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.font = `700 ${h * 0.82}px ${FONT_FUN}`;
      c.fillText(text[i] === ' ' ? '★' : text[i], w / 2, h * 0.55);
    };
    for (const s of [0, Math.PI]) b.add(signs.mat, signs.plate(size * 0.86, size, draw, 56, `letter${i}`), '#ffffff', [p.x + Math.sin(face + s) * 0.012, p.y - size * 0.54, p.z + Math.cos(face + s) * 0.012], [0, face + s, s ? -lean : lean]);
  }
}

/** Ribs of a dome made of triangles, down to a height. */
function geodesic(r: number, detail: number, low: number): [V3, V3][] {
  const g = new THREE.IcosahedronGeometry(r, detail);
  const p = g.attributes.position as THREE.BufferAttribute;
  const seen = new Set<string>();
  const out: [V3, V3][] = [];
  const name = (a: THREE.Vector3) => `${a.x.toFixed(2)},${a.y.toFixed(2)},${a.z.toFixed(2)}`;
  for (let i = 0; i < p.count; i += 3) {
    const t = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, i + k));
    for (let k = 0; k < 3; k++) {
      const a = t[k];
      const b = t[(k + 1) % 3];
      if (a.y < low && b.y < low) continue;
      const key = [name(a), name(b)].sort().join('|');
      if (seen.has(key)) continue;
      seen.add(key);
      const [lo, hi] = a.y < b.y ? [a, b] : [b, a];
      if (lo.y < low) lo.lerp(hi, (low - lo.y) / (hi.y - lo.y)).normalize().multiplyScalar(r);
      out.push([[lo.x, lo.y, lo.z], [hi.x, hi.y, hi.z]]);
    }
  }
  g.dispose();
  return out;
}

export function base(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const { fairy, signs } = moonKit(ctx);
  const { mats } = ctx;
  const plaster = mats.get('plaster', 2);
  const gloss = mats.get('gloss');
  const gold = mats.get('gold');
  const matte = mats.get('matte');
  const metal = mats.get('metal');
  const glowM = mats.get('glow');
  const b = new Build();
  const s = h.scale ?? 1;
  const world = (p: THREE.Vector3) => g.localToWorld(p);
  const lamp = (p: THREE.Vector3, color: string, size: number, power = 1.6) => fairy.add(world(p.clone()), color, size * s, power);
  // in hilly country: high enough that no hill comes up through the greenhouse's floor, low enough that the walls reach the ground
  let foot = -3.5;
  if (!ctx.stage && h.y === undefined) {
    const under = [[0, 0, 9], [-16, 6, 6.5], [14, 8, 5]].map(([x, z, r]) => {
      const p = world(v(x, 0, z));
      return groundUnder(ctx, p.x, p.z, r * s);
    });
    g.position.y = Math.max(g.position.y, under[0][1] - 1.1 * s, under[1][1] - 1.6 * s, under[2][1] - 1.6 * s);
    g.updateMatrixWorld(true);
    foot = Math.min(foot, (Math.min(...under.map((u) => u[0])) - g.position.y) / s - 0.6);
  }

  // ── the greenhouse ──
  const R = 8.8;
  const low = 1.9;
  b.add(plaster, turned([[9.5, foot], [9.5, 0.5], [9.3, 0.9], [9.25, 1.7], [9.05, 2.0], [8.5, 2.0], [8.4, 1.5], [0, 1.5]], 64), (x, y, z, c) => c.set(Math.hypot(x, z) < 8.45 ? '#b98a5c' : y > 0.4 && y < 0.95 ? ORANGE : WHITE));
  for (const [a, z] of geodesic(R, 3, low)) b.add(gloss, rod(a, z, 0.085, 4), WHITE);
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    if (i % 2) porthole(b, ctx, [Math.sin(a) * 9.28, 1.32, Math.cos(a) * 9.28], [0, a, 0], 0.27);
    else lamp(v(Math.sin(a) * 9.35, 2.25, Math.cos(a) * 9.35), i % 4 ? '#ffb84d' : '#ff6b7f', 0.32);
  }
  firTree(b, ctx, [0, 1.5, 0], 5.9, (p, color, size) => lamp(p, color, size * 1.15, 1.9), 18);
  for (let i = 0; i < 11; i++) {
    const a = (i / 11) * Math.PI * 2 + 0.2;
    const r = 5.4 + (i % 3) * 0.7;
    plant(b, ctx, [Math.sin(a) * r, 1.5, Math.cos(a) * r], 3.1 + ((i * 5) % 4) * 0.5, i);
  }
  // a table laid for the evening, and a sofa
  b.add(matte, cyl(1.35, 1.25, 0.9, 24), '#fff6ea', [2.6, 1.95, 3.7]);
  for (let i = 0; i < 5; i++) {
    const a = i * 1.26;
    b.add(gloss, cyl(0.2, 0.2, 0.05, 12), '#ff5c7a', [2.6 + Math.cos(a) * 0.8, 2.44, 3.7 + Math.sin(a) * 0.8]);
  }
  lamp(v(2.6, 2.85, 3.7), '#ffc46a', 0.45, 2);
  b.add(matte, box(3.0, 0.7, 1.3, 0.3, 3), '#e8566b', [-2.8, 2.0, 3.9], [0, 0.5, 0]);
  b.add(matte, box(3.0, 1.5, 0.5, 0.25, 3), '#e8566b', [-3.1, 2.4, 3.4], [0, 0.5, 0]);
  // strings of lamps from the top down to the wall
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2 + 0.3;
    for (let k = 1; k < 9; k++) {
      const e = 0.18 + (k / 9) * 1.18;
      lamp(v(Math.sin(a) * Math.sin(e) * R * 0.93, Math.cos(e) * R * 0.93, Math.cos(a) * Math.sin(e) * R * 0.93), '#ffcf7a', 0.17, 1.7);
    }
  }

  // ── the house: blown up like an air bed ──
  const bx = -16;
  const bz = 6;
  const N = 14;
  {
    const q = new THREE.SphereGeometry(6, N * 6, 20, 0, Math.PI * 2, 0, Math.PI * 0.56);
    const p = q.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const flat = Math.hypot(x, z) / 6;
      const puff = 1 + 0.055 * Math.pow(Math.abs(Math.sin((Math.atan2(z, x) * N) / 2)), 0.6) * flat;
      p.setXYZ(i, x * puff, y * (1 + 0.02 * flat), z * puff);
    }
    q.computeVertexNormals();
    b.add(plaster, q, WHITE, [bx, 0, bz]);
    for (let i = 0; i < N; i++) {
      const a = (i / N) * Math.PI * 2;
      b.add(matte, new THREE.TorusGeometry(6.03, 0.1, 6, 22, Math.PI * 0.46).rotateZ(Math.PI * 0.04), ORANGE, [bx, 0, bz], [0, a, 0]);
    }
    b.add(gloss, turned([[1.3, 5.75], [1.35, 6.2], [1.05, 6.35], [0, 6.4]], 28), ORANGE, [bx, 0, bz]);
    b.add(plaster, turned([[6.7, foot], [6.75, 0.35], [6.3, 0.75], [5.9, 0.75]], 56), ORANGE, [bx, 0, bz]);
    b.add(metal, cyl(0.28, 0.28, 1.3, 14), '#c4c8d2', [bx + 0.3, 7.0, bz]);
    b.add(metal, cone(0.6, 0.5, 16), '#c4c8d2', [bx + 0.3, 7.95, bz]);
  }
  for (const a of [-0.95, 0.95]) porthole(b, ctx, [bx + Math.sin(a) * 5.95, 2.75, bz + Math.cos(a) * 5.95], [-0.42, a, 0], 1.05);
  // the airlock: a short tunnel, a round door, a doormat, boots outside, and somebody's shovel
  const dz = bz + 8.3;
  b.add(plaster, new THREE.CylinderGeometry(2.0, 2.0, 4.2, 36).rotateX(Math.PI / 2), WHITE, [bx, 1.85, dz - 2.1]);
  for (const z of [0.05, -1.3]) b.add(gloss, ring(2.02, 0.2, 40, 12), ORANGE, [bx, 1.85, dz + z]);
  b.add(gloss, new THREE.CylinderGeometry(1.7, 1.7, 0.3, 32).rotateX(Math.PI / 2), TEAL, [bx, 1.85, dz + 0.05]);
  porthole(b, ctx, [bx, 2.35, dz + 0.24], [0, 0, 0], 0.62);
  wreath(b, ctx, [bx, 2.35, dz + 0.3], 0.92);
  b.add(plaster, box(4.6, 0.3 - foot, 3.0, 0.2, 2), '#c9ccd4', [bx, (0.6 + foot) / 2, dz + 1.5]);
  b.add(matte, box(2.0, 0.09, 1.1, 0.03, 1), '#a5713f', [bx, 0.34, dz + 1.2]);
  for (const x of [-0.28, 0.28]) {
    b.add(gloss, box(0.42, 0.34, 0.95, 0.15, 3), '#f4f5fa', [bx + 1.7 + x * 1.1, 0.52, dz + 0.9 + x * 0.3], [0, x * 0.5, 0]);
    b.add(gloss, cyl(0.24, 0.27, 0.6, 14), '#f4f5fa', [bx + 1.7 + x * 1.1, 0.92, dz + 0.6 + x * 0.2]);
    b.add(gloss, cyl(0.285, 0.285, 0.12, 14), ORANGE, [bx + 1.7 + x * 1.1, 1.2, dz + 0.6 + x * 0.2]);
  }
  for (const x of [-1, 1]) {
    b.add(matte, cyl(0.1, 0.08, 2.4, 8), '#3a3c48', [bx + x * 2.9, 1.2, dz + 1.6]);
    b.add(glowM, ball(0.36, 16, 12), (_x, _y, _z, c) => c.set('#ffcf86').multiplyScalar(1.7), [bx + x * 2.9, 2.65, dz + 1.6]);
    lamp(v(bx + x * 2.9, 2.65, dz + 1.6), '#ffb45a', 0.95, 0.9);
  }
  const name = signs.plate(3.6, 0.72, board('#1f7f78', '#fff6ea', [[0.62, 'HJEM, KÆRE HJEM']]), 60);
  b.add(signs.mat, name, '#ffffff', [bx, 4.25, dz + 0.02]);
  b.add(gloss, box(3.8, 0.9, 0.16, 0.08, 2), GOLD, [bx, 4.25, dz - 0.09]);

  // ── the observatory ──
  const cx = 14;
  const cz = 8;
  b.add(plaster, turned([[5.3, foot], [5.3, 2.2], [5.1, 2.5], [4.9, 2.5]], 56), (_x, y, _z, c) => c.set(y > 1.6 && y < 2.3 ? TEAL : WHITE), [cx, 0, cz]);
  b.add(gloss, dome(5, Math.PI / 2, 56, 22), TEAL, [cx, 2.4, cz]);
  // where it looks: up and to the right (the Earth is there)
  const aim: V3 = [-0.62, 0.62, 0];
  b.at([cx, 2.4, cz], [0, aim[1], 0]);
  b.add(matte, new THREE.SphereGeometry(5.04, 10, 22, Math.PI / 2 - 0.17, 0.34, 0.02, 1.25), '#20222c');
  for (const x of [-1, 1]) b.add(gloss, new THREE.TorusGeometry(5.08, 0.14, 6, 26, 1.28).rotateY(-Math.PI / 2).rotateX(-0.3 - Math.PI / 2 + 0.28), WHITE, [x * 0.9, 0, 0]);
  const tube0 = (y0: number, r0: number, len: number, color: string, mat = gloss) => b.add(mat, new THREE.CylinderGeometry(r0, r0 * 0.94, len, 28).rotateX(Math.PI / 2).translate(0, 0, y0 + len / 2).rotateX(aim[0]), color, [0, 1.2, 0.6]);
  tube0(2.6, 0.78, 3.2, '#f6f1e2');
  tube0(5.6, 0.92, 1.0, ORANGE);
  for (const y0 of [2.9, 4.6]) b.add(gold, new THREE.TorusGeometry(0.82, 0.09, 8, 28).translate(0, 0, y0).rotateX(aim[0]), GOLD, [0, 1.2, 0.6]);
  b.add(glowM, new THREE.CircleGeometry(0.8, 24).translate(0, 0, 6.62).rotateX(aim[0]), (_x, _y, _z, c) => c.set('#7fd8ff').multiplyScalar(0.8), [0, 1.2, 0.6]);
  b.at();
  for (const a of [-0.9, 0, 0.9]) porthole(b, ctx, [cx + Math.sin(a) * 5.32, 0.95, cz + Math.cos(a) * 5.32], [0, a, 0], 0.5);

  // ── tubes between them ──
  for (const [p, q, r] of [[v(-7.4, 1.3, 2.6), v(-11.6, 1.3, 4.4), 1.55], [v(7.6, 1.2, 4.2), v(10.4, 1.2, 5.9), 1.35]] as const) {
    const d = q.clone().sub(p);
    const len = d.length();
    const pts: [number, number][] = [];
    for (let i = 0; i <= 40; i++) pts.push([r * (1 + 0.06 * Math.sin((i / 40) * Math.PI * 14)), (i / 40) * len]);
    const t = turned(pts, 28);
    t.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), d.normalize()));
    b.add(plaster, t, WHITE, [p.x, p.y, p.z]);
    for (const k of [0.06, 0.94]) {
      const o = new THREE.TorusGeometry(r * 1.06, 0.16, 8, 32);
      o.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 0, 1), d));
      const c = p.clone().lerp(q, k);
      b.add(gloss, o, ORANGE, [c.x, c.y, c.z]);
    }
  }

  // ── flags and lamps from roof to roof ──
  const top = { a: v(0, 8.85, 0), b: v(bx, 6.6, bz), c: v(cx, 7.5, cz) };
  pennants(b, matte, top.a, top.b, 1.4, 15, 0.85, ctx.rng);
  const pole = [v(1.6, 11.3, 1.0), v(cx - 1.0, 10.4, cz + 0.2)];
  for (const p of pole) {
    b.add(matte, rod([p.x, 6.6, p.z], [p.x, p.y + 0.15, p.z], 0.09, 8), '#e8e2d6');
    b.add(gold, ball(0.24, 14, 10), GOLD, [p.x, p.y + 0.3, p.z]);
  }
  letters(b, ctx, pole[0], pole[1], 0.8, 'GODT NYTÅR', 1.3);
  lampWire(b, matte, fairy, g, top.b, v(bx - 9, 0.4, bz + 6), 0.7, 9, { size: 0.3 });
  lampWire(b, matte, fairy, g, v(bx, 6.4, bz), v(bx + 2.9, 2.6, dz + 1.6), 0.5, 7, { size: 0.3 });
  lampWire(b, matte, fairy, g, top.c, v(cx + 8.5, 0.4, cz + 4), 0.7, 9, { size: 0.3 });

  // the mast with the dish
  const m = v(-4.5, 0, -9.6);
  for (const [x, z] of [[-0.7, -0.4], [0.7, -0.4], [0, 0.8]]) b.add(metal, rod([m.x + x, foot, m.z + z], [m.x + x * 0.3, 11.2, m.z + z * 0.3], 0.12, 6), '#c4c8d2');
  for (let i = 0; i < 7; i++) b.add(metal, ring(0.7 - i * 0.065, 0.07, 3, 5), '#c4c8d2', [m.x, 0.6 + i * 1.6, m.z + 0.05], [Math.PI / 2, 0, Math.PI / 2]);
  settle(ctx, b, g);

  const turn = new THREE.Group();
  turn.position.set(m.x, 11.4, m.z);
  dish(ctx, turn, 2.7);
  g.add(turn);
  ctx.animate((_dt, t) => (turn.rotation.y = Math.sin(t * 0.16) * 1.1 + 0.3));

  // the glass, and the warm air behind it
  const pane = new THREE.Mesh(dome(R - 0.04, Math.acos(low / R), 56, 26), clearGlass({ color: '#b59468', body: 0.03, edge: 0.24 }));
  pane.renderOrder = 2;
  g.add(pane);
  const air = glow('#ff9d45', 19, 0.07);
  air.position.set(0, 4.2, 0);
  g.add(air);
  const l = new THREE.PointLight('#ffb15c', 45 * s * s, 19 * s, 1.5);
  l.position.copy(world(v(1.5, 6.2, 3.5)));
  ctx.light(l);
  const block = (x: number, z: number, r: number, height: number) => {
    const p = world(v(x, 0, z));
    ctx.solid(p.x, p.z, r * s, height * s);
  };
  block(0, 0, 9.6, 10);
  block(bx, bz, 7, 8);
  block(bx, dz - 0.8, 2.6, 4);
  block(cx, cz, 5.8, 8);
  block(-9.6, 3.6, 2, 3);
  block(9, 5, 1.8, 3);
  block(m.x, m.z, 1.2, 10);
  for (const [x, z] of [[-10, 9.5], [8.5, 10.5], [5, -10.5], [-14, -2.5], [19.5, 12]]) {
    const p = world(v(x, 0, z));
    ctx.spot(p.x, ctx.heightAt(p.x, p.z), p.z);
  }
}

/** A dish that listens to the Earth (its foot is the group's origin). */
export function dish(ctx: Ctx, parent: THREE.Object3D, r: number, tilt = 0.75): void {
  const { mats } = ctx;
  const b = new Build();
  b.add(mats.get('gloss'), ball(r * 0.17, 18, 12), ORANGE);
  b.at([0, r * 0.12, 0], [tilt, 0, 0]);
  const cup: [number, number][] = [];
  for (let i = 0; i <= 10; i++) cup.push([(i / 10) * r, (i / 10) ** 2 * r * 0.34]);
  b.add(mats.get('gloss'), turned([...cup, [r * 1.02, r * 0.38], ...cup.map(([x, y]): [number, number] => [x * 0.99, y + r * 0.035]).reverse()], 48), (x, y, z, c) => c.set('#f3efe6').multiplyScalar(0.94 + 0.06 * Math.cos(Math.hypot(x, y, z) * 9)));
  b.add(mats.get('gloss'), ring(r * 1.0, r * 0.035, 48, 8), ORANGE, [0, r * 0.36, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2;
    b.add(mats.get('matte'), rod([Math.cos(a) * r * 0.72, r * 0.2, Math.sin(a) * r * 0.72], [0, r * 0.82, 0], r * 0.018, 5), '#4a4d5a');
  }
  b.add(mats.get('gold'), cyl(r * 0.07, r * 0.1, r * 0.2, 16), GOLD, [0, r * 0.82, 0]);
  b.add(mats.get('glow'), ball(r * 0.05, 10, 8), (_x, _y, _z, c) => c.set('#ff4a3a').multiplyScalar(2), [0, r * 0.95, 0]);
  b.at();
  b.into(parent);
}

/** Solar panels on a stand, leaning towards the sun (they face +z). */
export function solar(b: Build, ctx: Ctx, at: V3, rot: number, w = 3.4, hgt = 2.2): void {
  const { mats } = ctx;
  b.at(at, [0, rot, 0]);
  const m = mats.get('gloss');
  b.add(mats.get('matte'), cyl(0.14, 0.1, 1.6, 10), '#8f939e', [0, 0.6, -0.1]);
  b.base.multiply(new THREE.Matrix4().compose(v(0, 1.75, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.72, 0, 0)), v(1, 1, 1)));
  b.add(m, box(w + 0.16, hgt + 0.16, 0.1, 0.04, 1), '#d5d8e0');
  const [nx, ny] = [6, 4];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) b.add(m, new THREE.BoxGeometry(w / nx - 0.05, hgt / ny - 0.05, 0.05), (i * 7 + j * 5) % 3 ? '#16307c' : '#1d3f9a', [((i + 0.5) / nx - 0.5) * w, ((j + 0.5) / ny - 0.5) * hgt, 0.055]);
  b.at();
}
