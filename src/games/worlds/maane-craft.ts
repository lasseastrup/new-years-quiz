import * as THREE from 'three';
import { ball, cone, cyl, dome, plate, ring, star, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import { battery, building, goggles, inside, year, type Place } from './fest.ts';
import { Build, box, fade, heroGroup, stripes, type Ctx, type Hero } from './kit.ts';
import { Fairy, board, lampWire, moonKit, partyHat, settle } from './maane-kit.ts';
import { clearGlass } from './zorp.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What people have flown and driven here in: the rocket (really the biggest
//  New Year rocket ever built), the lander (now a taxi), the rover with a
//  kransekage on the back, and the flag with a wire in it.
// ─────────────────────────────────────────────────────────────────────────────

const RED = '#e02f3c';
const CREAM = '#f2e6cd';
const GOLD = '#ffc65a';
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** A straight rod from a to b. */
export function rod(a: V3, b: V3, r: number, sides = 8): THREE.BufferGeometry {
  const p = v(...a);
  const d = v(...b).sub(p);
  const g = new THREE.CylinderGeometry(r, r, d.length(), sides, 1);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(v(0, 1, 0), d.clone().normalize()));
  g.translate(p.x + d.x / 2, p.y + d.y / 2, p.z + d.z / 2);
  return g;
}

/** The lowest and highest ground under something round. */
export function groundUnder(ctx: Ctx, x: number, z: number, r: number): [number, number] {
  let [lo, hi] = [Infinity, -Infinity];
  for (let i = 0; i < 25; i++) {
    const a = i * 2.4;
    const d = r * Math.sqrt(i / 24);
    const y = ctx.heightAt(x + Math.cos(a) * d, z + Math.sin(a) * d);
    lo = Math.min(lo, y);
    hi = Math.max(hi, y);
  }
  return [lo, hi];
}

/** What fest.ts builds; what's printed lies on the moon's own sheet of signs. */
const party = (ctx: Ctx, b: Build): Place => {
  const { signs } = moonKit(ctx);
  return { ...building(ctx, b), plate: (w, h, draw, key, _seg, fine = 1) => ({ geo: signs.plate(w, h, draw, 60 * fine, `fest ${key}`), mat: signs.mat }) };
};

/** A kransekage with lamps on every ring (h = its height). `date`: with the year on top. `plain`: only two materials, for one that's far away. */
export function tallCake(b: Build, ctx: Ctx, at: V3, h: number, lamps: (p: THREE.Vector3, color: string, size: number) => void, o: { seg?: number; plain?: boolean; date?: boolean } = {}): void {
  const { seg = 20, plain = false, date = false } = o;
  const crust = ctx.mats.get(plain ? 'matte' : 'wax');
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  const [x, y, z] = at;
  b.add(gloss, turned([[0, 0], [h * 0.17, 0], [h * 0.16, h * 0.012], [h * 0.05, h * 0.03], [h * 0.055, h * 0.07], [h * 0.34, h * 0.085], [h * 0.35, h * 0.1], [0, h * 0.1]], 26), '#fbf6ea', at);
  const n = 10;
  const t = h * 0.049;
  const [pale, brown] = [new THREE.Color('#ecbc74'), new THREE.Color('#b8702e')];
  for (let i = 0; i < n; i++) {
    const r = h * (0.27 - (0.225 * i) / (n - 1));
    const up = y + h * 0.1 + t * (0.95 + i * 1.66);
    b.add(crust, new THREE.TorusGeometry(r, t, 6, Math.round(seg * (0.55 + 0.45 * (1 - i / n)))).rotateX(Math.PI / 2), i % 2 ? pale : pale.clone().lerp(brown, 0.45), [x, up, z]);
    if (!plain) {
      const m = Math.max(5, Math.round((r / t) * 2.4));
      const line = [...Array(m * 2 + 1).keys()].map((k): V3 => {
        const a = (k / (m * 2)) * Math.PI * 2 + i;
        return [x + Math.cos(a) * (r + t * (k % 2 ? 0.97 : 0.62)), up + t * (k % 2 ? -0.12 : 0.76), z + Math.sin(a) * (r + t * (k % 2 ? 0.97 : 0.62))];
      });
      b.add(gloss, taper(line, [t * 0.15, t * 0.15], 3, m * 2), '#ffffff');
    }
    const m = Math.max(3, 7 - Math.floor(i * 0.5));
    for (let k = 0; k < m; k++) {
      const a = (k / m) * Math.PI * 2 + i * 1.3;
      lamps(v(x + Math.cos(a) * (r + t), up, z + Math.sin(a) * (r + t)), ['#ffd08a', '#ff8ac0', '#9fc4ff'][(i + k) % 3], h * 0.045);
    }
    // a Danish flag in every other ring
    if (i % 2 || plain) continue;
    const a = i * 1.35 + 0.5;
    const q: V3 = [x + Math.sin(a) * (r + t * 0.7), up, z + Math.cos(a) * (r + t * 0.7)];
    b.add(matte, rod(q, [q[0] + Math.sin(a) * h * 0.05, up + h * 0.13, q[2] + Math.cos(a) * h * 0.05], h * 0.005, 4), '#f0e6d0');
    const old = b.base.clone();
    b.base.multiply(new THREE.Matrix4().compose(v(q[0] + Math.sin(a) * h * 0.05, up + h * 0.1, q[2] + Math.cos(a) * h * 0.05), new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), a - 0.6), v(h, h, h)));
    b.add(matte, new THREE.BoxGeometry(0.1, 0.07, 0.004), '#d4152c', [0.05, 0, 0]);
    b.add(matte, new THREE.BoxGeometry(0.015, 0.071, 0.006), '#ffffff', [0.036, 0, 0]);
    b.add(matte, new THREE.BoxGeometry(0.101, 0.014, 0.006), '#ffffff', [0.05, 0, 0]);
    b.base.copy(old);
  }
  const top = y + h * 0.1 + t * (0.95 + n * 1.66);
  if (date) year(inside(party(ctx, b), [x, top - t * 0.6, z]), h * 0.15, '#ffc65a');
  else b.add(gloss, ball(h * 0.035, 10, 8), RED, [x, top - t * 0.3, z]);
}

// ───────────────────────────── the rocket ─────────────────────────────

/** The rocket's side: its radius at a height. */
const SIDE: [number, number][] = [[2.7, 5.2], [3.7, 8], [4.7, 12.6], [5.05, 17], [4.75, 21.6], [3.85, 26], [2.5, 30], [1.25, 32.8], [0.5, 34.3]];
const sideCurve = new THREE.SplineCurve(SIDE.map(([x, y]) => new THREE.Vector2(x, y)));
const sideAt = (y: number): number => {
  let [a, b] = [0, 1];
  for (let i = 0; i < 18; i++) {
    const m = (a + b) / 2;
    if (sideCurve.getPoint(m).y < y) a = m;
    else b = m;
  }
  return sideCurve.getPoint(a).x;
};

export function rocket(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const { signs, fairy } = moonKit(ctx);
  const { mats } = ctx;
  const gloss = mats.get('gloss');
  const gold = mats.get('gold');
  const matte = mats.get('matte');
  const glowM = mats.get('glow');
  const b = new Build();
  const world = (p: THREE.Vector3) => g.localToWorld(p);
  // in hilly country the pad lies on the highest point under it, on a heap of rubble
  let foot = -1.5;
  if (!ctx.stage && h.y === undefined) {
    const k = g.scale.x;
    const [lo, hi] = groundUnder(ctx, h.x, h.z, 9 * k);
    g.position.y = hi - 0.35 * k;
    g.updateMatrixWorld(true);
    foot = Math.min(foot, (lo - g.position.y) / k - 1);
  }

  // ── the pad ──
  b.add(mats.get('plaster', 2), turned([[8.9 - foot * 0.35 - 0.5, foot], [8.9, 0.2], [8.9, 0.9], [8.6, 1.2], [0, 1.2]], 40), '#8f939e');
  b.add(matte, new THREE.CylinderGeometry(8.96, 8.96, 0.62, 48, 1, true), (x, _y, z, c) => c.set(Math.sin(Math.atan2(z, x) * 14) > 0 ? '#ffc928' : '#24242c'), [0, 0.62, 0]);
  b.add(matte, ring(5.6, 0.12, 48, 6), '#ffc928', [0, 1.2, 0], [Math.PI / 2, 0, 0], [1, 1, 0.4]);
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * Math.PI * 2;
    b.add(matte, cyl(0.34, 0.28, 0.4, 10), '#3a3c46', [Math.cos(a) * 7.7, 1.35, Math.sin(a) * 7.7]);
    fairy.add(world(v(Math.cos(a) * 7.7, 1.75, Math.sin(a) * 7.7)), i % 2 ? '#ffb347' : '#ff5a4a', 0.55 * g.scale.x, 1.8);
  }

  // ── the body ──
  const paint: Paint = (_x, y, _z, c) => c.set(y < 9.4 ? RED : y < 23.6 ? CREAM : RED);
  const pts = sideCurve.getPoints(60).map((p): [number, number] => [p.x, p.y]);
  // (cut where the colours change, so the edges are sharp)
  for (const y of [9.4, 23.6]) {
    const i = pts.findIndex((p) => p[1] > y);
    pts.splice(i, 0, [sideAt(y - 0.01), y - 0.01], [sideAt(y + 0.01), y + 0.01]);
  }
  b.add(gloss, turned(pts, 56), paint);
  b.add(gloss, turned([[0, 5.0], [2.7, 5.2]], 40), RED);
  for (const [y, t] of [[9.4, 0.26], [23.6, 0.24], [12.6, 0.1]] as const) b.add(gold, ring(sideAt(y), t, 48, 8), GOLD, [0, y, 0], [Math.PI / 2, 0, 0]);
  b.add(gold, ball(0.85, 20, 14), GOLD, [0, 34.9, 0]);
  b.add(gold, cyl(0.12, 0.08, 1.8, 8), GOLD, [0, 36.3, 0]);
  fairy.add(world(v(0, 37.4, 0)), '#ff4040', 0.7 * g.scale.x, 3, 2);
  // the nozzle
  b.add(gloss, turned([[2.3, 5.3], [1.5, 4.6], [1.9, 3.4], [2.5, 2.5], [2.3, 2.5], [1.6, 3.6], [0.4, 4.4]], 32), '#7d818c');
  // red stars round the middle
  for (let i = 0; i < 9; i++) {
    const a = ((i + 0.5) / 9) * Math.PI * 2;
    const y = 11;
    const r = sideAt(y) + 0.02;
    b.add(gloss, plate((s) => star(s, 0.85, 0.48), 0.16, 0.05), i % 2 ? '#ffc93c' : RED, [Math.sin(a) * r, y, Math.cos(a) * r], [-0.2, a, 0]);
  }

  // ── fins ──
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    const fin = plate(
      (s) => {
        s.moveTo(2.4, 5.6);
        s.lineTo(4.2, 13.2);
        s.bezierCurveTo(6.4, 11.2, 8.0, 8.0, 7.9, 3.2);
        s.bezierCurveTo(7.9, 1.6, 6.4, 1.5, 6.1, 2.9);
        s.bezierCurveTo(5.7, 4.6, 4.6, 5.4, 2.4, 5.6);
      },
      0.62,
      0.22,
    );
    b.add(gloss, fin, fade('#b91d2c', RED, 3, 9), [0, 0, 0], [0, a, 0]);
    b.add(gold, ball(0.98, 18, 12), GOLD, [Math.cos(a) * 7.05, 1.85, -Math.sin(a) * 7.05], [0, 0, 0], [1, 0.72, 1]);
  }

  // ── windows: a big one with somebody in it, small ones round the back ──
  const wy = 18.2;
  const wz = sideAt(wy);
  const warm: Paint = (x, y, _z, c) => c.set('#ffd894').lerp(new THREE.Color('#ff9a3c'), Math.min(1, Math.hypot(x, y - wy - 0.4) / 2.2)).multiplyScalar(1.25);
  b.add(gold, turned([[2.0, -0.9], [2.0, 0.5], [2.15, 0.72], [2.45, 0.72], [2.62, 0.45], [2.66, -0.9]], 40), GOLD, [0, wy, wz], [Math.PI / 2, 0, 0]);
  b.add(glowM, new THREE.CircleGeometry(2.05, 32), warm, [0, wy, wz + 0.03]);
  // the mouse who's going to fly it: goggles on, hat on, ready
  const fur = '#b9aec9';
  b.add(mats.get('matte'), ball(0.95, 18, 12), fur, [0, wy - 0.62, wz + 0.25], [0, 0, 0], [1, 0.95, 0.6]);
  b.add(mats.get('matte'), ball(0.42, 14, 9), '#f3eaf4', [0, wy - 0.92, wz + 0.68], [0, 0, 0], [1.15, 0.8, 0.6]);
  b.add(gloss, ball(0.15, 12, 9), '#ff6f96', [0, wy - 0.74, wz + 0.95]);
  b.add(gloss, box(0.24, 0.22, 0.06, 0.02, 1), '#ffffff', [0, wy - 1.24, wz + 0.8]);
  for (const s of [-1, 1]) {
    b.add(mats.get('matte'), ball(0.52, 16, 8), fur, [s * 0.88, wy + 0.18, wz + 0.1], [0, 0, 0], [1, 1, 0.3]);
    b.add(mats.get('matte'), ball(0.35, 12, 6), '#ff9fb8', [s * 0.88, wy + 0.18, wz + 0.22], [0, 0, 0], [1, 1, 0.2]);
    b.add(gloss, ball(0.12, 10, 8), '#1c1a24', [s * 0.38, wy - 0.4, wz + 0.74]);
    b.add(gloss, cone(0.24, 0.5, 12), '#ff5c9a', [s * 0.26, wy - 1.6, wz + 0.52], [0, 0, (s * Math.PI) / 2], [1, 1, 0.6]);
  }
  goggles(inside(party(ctx, b), [0, wy - 0.4, wz + 0.74]), 1.6, '#ff8a2a');
  partyHat(b, gloss, [0.05, wy + 0.16, wz + 0.2], 0.46, 1.2, ['#ff5c9a', '#ffd23f'], [-0.05, 0, -0.1]);
  for (const [a, y, r] of [[2.2, 18.2, 1.5], [-2.2, 18.2, 1.5], [0, 26.6, 0.75], [Math.PI, 26.6, 0.75]] as const) {
    const q = sideAt(y);
    const tilt = y > 20 ? -0.34 : 0;
    const at: V3 = [Math.sin(a) * q, y, Math.cos(a) * q];
    b.add(gold, ring(r, r * 0.17, 32, 10), GOLD, at, [tilt, a, 0]);
    b.add(glowM, new THREE.SphereGeometry(r, 24, 6, 0, Math.PI * 2, 0, 0.5).rotateX(Math.PI / 2).translate(0, 0, -r * 0.86), (_x, _y, _z, c) => c.set('#ffcf86').multiplyScalar(1.3), at, [tilt, a, 0]);
  }

  // ── a door, and the way up to it ──
  const da = 0.86;
  const dr = sideAt(12.8);
  b.at([0, 0, 0], [0, da, 0]);
  b.add(gloss, box(2.5, 4.4, 0.7, 0.34, 4), '#ff8a2a', [0, 13.6, dr - 0.02], [0.02, 0, 0]);
  b.add(gloss, box(1.9, 3.7, 0.5, 0.3, 4), CREAM, [0, 13.6, dr + 0.18], [0.02, 0, 0]);
  b.add(gold, ring(0.42, 0.09, 20, 8), GOLD, [0, 14.6, dr + 0.46]);
  b.add(glowM, new THREE.CircleGeometry(0.4, 18), (_x, _y, _z, c) => c.set('#ffcf86').multiplyScalar(1.3), [0, 14.6, dr + 0.45]);
  b.add(gold, ball(0.16, 10, 8), GOLD, [0.66, 13.2, dr + 0.5]);
  for (const s of [-1, 1]) b.add(gold, rod([s * 0.85, 1.2, dr + 2.9], [s * 0.85, 12.2, dr + 0.55], 0.13), GOLD);
  for (let i = 0; i < 9; i++) {
    const t = (i + 0.6) / 9.4;
    b.add(gold, rod([-0.85, 1.2 + 11 * t, dr + 2.9 - 2.35 * t], [0.85, 1.2 + 11 * t, dr + 2.9 - 2.35 * t], 0.1, 6), GOLD);
  }
  b.at();

  // ── the fuse, and what it says about it ──
  const gy = (x: number, z: number) => {
    const p = world(v(x, 0, z));
    return (ctx.heightAt(p.x, p.z) - g.position.y) / g.scale.x + 0.22;
  };
  b.add(mats.get('matte'), taper([[0, 3.4, 0.4], [0.3, 1.9, 1.6], [0.5, 1.5, 4.2], [-0.9, 1.5, 6.6], [-0.2, 1.42, 8.4], [0.5, gy(0.5, 9.4) * 0.6 + 0.5, 9.4], [1.6, gy(1.6, 10.2), 10.2], [3.2, gy(3.2, 10.4), 10.4]], [0.22, 0.2, 0.2, 0.2], 8, 60), stripes(['#f0e2c0', '#b59a68'], 0.36, 'x'));
  b.add(mats.get('matte'), cone(0.3, 0.7, 10), '#4a3a30', [3.4, gy(3.4, 10.45) + 0.08, 10.45], [0, 0, -1.4]);
  const text = signs.plate(6.6, 3.1, board('#ffd21e', '#1b1b22', [[0.2, 'MÅ KUN TÆNDES'], [0.3, 'AF EN VOKSEN'], [0.13, 'HOLD GOD AFSTAND']], { edge: '#1b1b22' }), 42);
  b.add(signs.mat, text, '#ffffff', [-4.6, 3.5, 8.05], [-0.12, -0.2, 0]);
  b.add(matte, box(6.8, 3.3, 0.16, 0.06, 1), '#2a2a32', [-4.58, 3.49, 7.94], [-0.12, -0.2, 0]);
  for (const x of [-6.6, -2.6]) b.add(matte, rod([x, 0.9, 7.8 + (x + 4.6) * 0.2], [x, 3.2, 7.75 + (x + 4.6) * 0.2], 0.13), '#2a2a32');

  tower(b, ctx, g);
  settle(ctx, b, g);

  const glass = new THREE.Mesh(dome(2.1, 1.15, 32, 10).rotateX(Math.PI / 2).translate(0, 0, -0.85), clearGlass({ color: '#ffe9c8', body: 0.04, edge: 0.4 }));
  glass.position.set(0, wy, wz + 0.6);
  glass.renderOrder = 2;
  g.add(glass);
  const s = h.scale ?? 1;
  ctx.solid(h.x, h.z, 10 * s, 38 * s);
}

/** The tower next to it: ladders, landings, a bridge over to the nose, and a red light on top. */
function tower(b: Build, ctx: Ctx, g: THREE.Group): void {
  const m = ctx.mats.get('matte');
  const { fairy } = moonKit(ctx);
  const [cx, cz] = [8.4, -8.6];
  const w = 1.7;
  const H = 32;
  const col = '#f0692e';
  const bar = (a: V3, c: V3, r = 0.12, color = col) => b.add(m, rod([cx + a[0], a[1], cz + a[2]], [cx + c[0], c[1], cz + c[2]], r, 5), color);
  // (the ground may be lower or higher over here)
  const at = g.localToWorld(v(cx, 0, cz));
  const y0 = Math.min(0.2, (ctx.heightAt(at.x, at.z) - g.position.y) / g.scale.x + 0.2);
  b.add(ctx.mats.get('plaster', 2), box(5, 2.6, 5, 0.3, 2), '#8f939e', [cx, y0 - 0.5, cz]);
  const corners: [number, number][] = [[-w, -w], [w, -w], [w, w], [-w, w]];
  for (const [x, z] of corners) bar([x, y0, z], [x, H, z], 0.22);
  const n = 8;
  for (let i = 0; i <= n; i++) {
    const y = 1 + ((H - 1) * i) / n;
    for (let k = 0; k < 4; k++) {
      const [p, q] = [corners[k], corners[(k + 1) % 4]];
      bar([p[0], y, p[1]], [q[0], y, q[1]]);
      if (i < n) bar([p[0], y, p[1]], [q[0], y + (H - 1) / n, q[1]], 0.08, '#ffd9a0');
    }
    if (i % 2 === 0) b.add(m, box(3.7, 0.16, 3.7, 0.05, 1), '#4a4d5a', [cx, y, cz]);
  }
  // the bridge
  const turn = Math.PI * 0.75;
  const old = b.base.clone();
  b.at([cx, 23.4, cz], [0, -turn, 0]);
  b.add(m, box(6.4, 0.24, 1.9, 0.06, 1), '#4a4d5a', [4.6, 0, 0]);
  for (const z of [-0.85, 0.85]) {
    b.add(m, rod([1.6, 1.4, z], [7.7, 1.4, z], 0.1, 5), '#ffd21e');
    for (const x of [1.8, 4.6, 7.4]) b.add(m, rod([x, 0, z], [x, 1.4, z], 0.07, 5), '#ffd21e');
  }
  b.base.copy(old);
  b.add(m, cyl(0.5, 0.3, 1.2, 10), '#4a4d5a', [cx, H + 0.6, cz]);
  const w0 = (p: THREE.Vector3) => g.localToWorld(p);
  fairy.add(w0(v(cx, H + 1.6, cz)), '#ff3a30', 0.95 * g.scale.x, 3.4, 2);
  lampWire(b, m, fairy, g, v(cx - w, H, cz + w), v(0, 34.4, 0.4), 2.4, 9, { size: 0.55, thick: 0.07 });
  lampWire(b, m, fairy, g, v(cx + w, H, cz + w), v(13, y0 + 0.6, 6.5), 2.2, 16, { size: 0.55, thick: 0.07 });
}

// ───────────────────────────── the lander ─────────────────────────────

export function lander(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const { signs, fairy, foil } = moonKit(ctx);
  const { mats } = ctx;
  const gloss = mats.get('gloss');
  const gold = mats.get('gold');
  const matte = mats.get('matte');
  const metal = mats.get('metal');
  const glowM = mats.get('glow');
  const b = new Build();
  const world = (p: THREE.Vector3) => g.localToWorld(p);

  // ── the lower half: eight sides wrapped in foil ──
  b.add(foil, turned([[0, 3.0], [3.6, 3.0], [4.3, 3.5], [4.3, 5.6], [3.7, 6.1], [0, 6.1]], 8).toNonIndexed(), (_x, y, _z, c) => c.set(y > 5.7 ? '#ffd27a' : y < 3.2 ? '#c97a1e' : '#ffae2e'), [0, 0, 0], [0, Math.PI / 8, 0]);
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    b.at([0, 0, 0], [0, a, 0]);
    b.add(foil, box(2.5, 1.7, 0.22, 0.1, 2), i % 2 ? '#d9862a' : '#ffc34f', [0, 4.6, 4.02]);
    // legs: each is as long as it needs to be
    const p = world(v(Math.sin(a) * 6.55, 0, Math.cos(a) * 6.55));
    const y = THREE.MathUtils.clamp((ctx.heightAt(p.x, p.z) - g.position.y) / g.scale.x, -2.2, 1.6) - 0.06;
    b.add(foil, rod([0, 5.7, 4.1], [0, y + 0.7, 6.5], 0.26, 10), '#ffb83a');
    b.add(gold, rod([0, 3.4 + y * 0.45, 5.1], [0, 1.2 + y * 0.9, 6.2], 0.36, 12), '#ffe0a0');
    for (const x of [-1, 1]) b.add(foil, rod([x * 1.7, 3.5, 3.8], [0, 1.6 + y * 0.8, 6.0], 0.13, 8), '#ffb83a');
    b.add(foil, turned([[0, 0.42], [0.5, 0.4], [1.05, 0.12], [1.15, 0.2], [0.7, 0.62], [0, 0.72]], 24), '#ffc34f', [0, y, 6.55]);
    b.at();
  }
  b.add(gloss, turned([[0.6, 3.2], [0.9, 2.6], [1.55, 1.5], [1.42, 1.5], [0.7, 2.6]], 28), '#6d7079');
  // the ladder on the front leg, and a landing at the top of it
  for (const x of [-0.5, 0.5]) b.add(gold, rod([x, 5.7, 4.6], [x, 1.1, 6.7], 0.08, 6), '#ffe9c0');
  for (let i = 0; i < 7; i++) b.add(gold, rod([-0.5, 1.5 + i * 0.62, 6.5 - i * 0.285], [0.5, 1.5 + i * 0.62, 6.5 - i * 0.285], 0.07, 6), '#ffe9c0');
  b.add(matte, box(2.2, 0.16, 1.7, 0.05, 1), '#c9ccd6', [0, 6.1, 4.3]);

  // ── the upper half: a cabin with a funny face ──
  const skin = '#e9ebf2';
  b.add(metal, box(4.9, 3.6, 4.2, 0.75, 4), skin, [0, 8.0, -0.2]);
  b.add(metal, new THREE.CylinderGeometry(1.95, 2.15, 2.4, 20).rotateX(Math.PI / 2), '#f4f5fa', [0, 8.0, 2.2]);
  b.add(matte, cyl(1.7, 1.7, 0.1, 24), '#2b2d38', [0, 8.0, 3.38], [Math.PI / 2, 0, 0]);
  // two sad triangular windows
  for (const s of [-1, 1]) {
    const tri = (r: number) => plate((q) => { q.moveTo(-0.62 * r, 0.42 * r); q.lineTo(0.62 * r, 0.42 * r); q.lineTo(s * 0.35 * r, -0.62 * r); q.closePath(); }, 0.12, 0.05);
    b.add(gold, tri(1.25), GOLD, [s * 0.82, 8.55, 3.44]);
    b.add(glowM, tri(0.92), (_x, y, _z, c) => c.set('#ffc97a').multiplyScalar(1.1 + (y - 8.3) * 0.4), [s * 0.82, 8.55, 3.5]);
  }
  b.add(gloss, box(1.3, 1.3, 0.24, 0.16, 3), '#ff8a2a', [0, 7.1, 3.46]);
  b.add(gold, ring(0.24, 0.06, 16, 6), GOLD, [0, 7.1, 3.62]);
  // tanks, patches of foil, small nozzles that point everywhere
  for (const s of [-1, 1]) {
    b.add(foil, ball(1.35, 22, 16), s < 0 ? '#ffb02e' : '#ff8d3a', [s * 3.0, 7.3, -0.4], [0, 0, 0], [0.92, 1.1, 1]);
    b.add(matte, box(0.5, 0.5, 0.5, 0.1, 1), '#5a5d69', [s * 2.6, 9.0, 1.7]);
    for (const [dx, dy, rz, rx] of [[0.42, 0, -Math.PI / 2, 0], [0, 0.42, 0, 0], [0, -0.42, Math.PI, 0], [0, 0, 0, Math.PI / 2]] as const) b.add(metal, cyl(0.1, 0.2, 0.34, 10), '#9a9daa', [s * (2.6 + dx), 9.0 + dy, 1.7 + (rx ? 0.42 : 0)], [rx, 0, rz * s]);
  }
  b.add(foil, box(3.4, 1.2, 1.6, 0.3, 2), '#ffb02e', [0, 9.2, -2.2]);
  b.add(matte, box(5.0, 0.3, 4.3, 0.12, 1), '#3a3c48', [0, 6.35, -0.2]);
  b.add(metal, turned([[1.1, 9.7], [1.1, 10.2], [0.8, 10.35], [0, 10.35]], 24), '#c9ccd6', [-1.2, 0, -0.6]);
  // a dish for calling home
  b.add(gold, rod([1.8, 9.6, -0.9], [2.1, 11.3, -0.9], 0.09, 6), GOLD);
  b.add(gloss, turned([[0, 0], [0.75, 0.09], [1.35, 0.36], [1.38, 0.42], [1.3, 0.42], [0.7, 0.17], [0, 0.09]], 32), '#f4f1ea', [2.1, 11.4, -0.9], [0.5, 0, -0.55]);
  b.add(gold, rod([2.1, 11.4, -0.9], [2.6, 12.2, -0.42], 0.06, 6), GOLD);
  b.add(gloss, ball(0.13, 10, 8), '#ff8a2a', [2.6, 12.2, -0.42]);

  // ── it's a taxi now ──
  const taxi = board('#ffd21e', '#15151b', [[0.72, 'TAXA']], { edge: '#15151b' });
  b.add(gloss, box(3.7, 1.5, 0.7, 0.2, 3), '#15151b', [0, 10.75, 1.2]);
  const sign = signs.plate(3.4, 1.2, taxi, 60);
  const lit = signs.plate(3.4, 1.2, taxi, 60);
  b.add(signs.mat, sign, (_x, _y, _z, c) => c.setScalar(1.6), [0, 10.75, 1.57]);
  b.add(signs.mat, lit, (_x, _y, _z, c) => c.setScalar(1.6), [0, 10.75, 0.83], [0, Math.PI, 0]);
  fairy.add(world(v(0, 11.75, 1.2)), '#ffc53a', 0.4 * g.scale.x, 2.2, 0);
  // one lamp over each leg
  for (let i = 0; i < 4; i++) {
    const a = (i * Math.PI) / 2;
    fairy.add(world(v(Math.sin(a) * 4.5, 6.15, Math.cos(a) * 4.5)), i % 2 ? '#ff5a4a' : '#7fe0ff', 0.4 * g.scale.x, 1.5);
  }
  // somebody has hung their goggles on the leg, so they're easy to find
  b.add(mats.get('matte'), taper([[1.78, 2.5, 4.86], [1.9, 3.0, 4.66], [2.35, 3.42, 4.52], [2.8, 3.0, 4.66], [2.92, 2.5, 4.86]], [0.055, 0.055], 5, 16), '#2b2d38');
  goggles(inside(party(ctx, b), [2.35, 2.5, 4.92], [0.08, 0.1, 0.05]), 1.25, '#ff8a2a');
  settle(ctx, b, g);
  const s = h.scale ?? 1;
  ctx.solid(h.x, h.z, 6 * s, 12 * s);
  ctx.spot(h.x + 5 * s, ctx.heightAt(h.x + 5 * s, h.z), h.z);
}

// ───────────────────────────── the flag ─────────────────────────────

/** The Danish flag. There's no wind here, so it hangs on a stiff wire. */
export function flag(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const b = new Build();
  const { mats } = ctx;
  b.add(mats.get('gloss'), cyl(0.14, 0.1, 9.4, 14), '#f4f4f0', [0, 4.7, 0]);
  b.add(mats.get('gold'), ball(0.28, 16, 12), GOLD, [0, 9.5, 0]);
  b.add(mats.get('gloss'), rod([0, 9.05, 0], [5.1, 9.12, 0], 0.055, 6), '#d8dae2');
  // folds that never got ironed out
  const W = 4.9;
  const H = 3.7;
  const fold = (x: number, y: number) => {
    const t = x / W;
    const low = 1 - y / H;
    return Math.sin(t * 13 + low * 0.9) * 0.13 * (0.35 + low * 0.9) + Math.sin(t * 5.2 + 1 + low * 2.2) * 0.2 * low + Math.sin(t * 29) * 0.025;
  };
  const xs = [0, 12, 16, 37].map((k) => (k / 37) * W);
  const ys = [0, 12, 16, 28].map((k) => (k / 28) * H);
  for (let i = 0; i < 3; i++)
    for (let j = 0; j < 3; j++) {
      const white = i === 1 || j === 1;
      for (const side of [1, -1]) {
        const p = new THREE.PlaneGeometry(xs[i + 1] - xs[i], ys[j + 1] - ys[j], Math.max(3, Math.round((xs[i + 1] - xs[i]) * 9)), Math.max(2, Math.round((ys[j + 1] - ys[j]) * 4)));
        p.translate((xs[i] + xs[i + 1]) / 2, (ys[j] + ys[j + 1]) / 2, 0);
        const a = p.attributes.position as THREE.BufferAttribute;
        for (let k = 0; k < a.count; k++) a.setXYZ(k, a.getX(k) + 0.14, a.getY(k) + 9.05 - H, fold(a.getX(k), a.getY(k)) + side * 0.015);
        if (side < 0) p.index!.array.reverse();
        // (the same slope on both sides of a seam: worked out from the folds, not from the pieces)
        const n = p.attributes.normal as THREE.BufferAttribute;
        for (let k = 0; k < a.count; k++) {
          const [x, y] = [a.getX(k) - 0.14, a.getY(k) - 9.05 + H];
          tmp.set(-(fold(x + 0.01, y) - fold(x - 0.01, y)) / 0.02, -(fold(x, y + 0.01) - fold(x, y - 0.01)) / 0.02, 1).normalize().multiplyScalar(side);
          n.setXYZ(k, tmp.x, tmp.y, tmp.z);
        }
        b.add(mats.get('matte'), p, white ? '#ffffff' : '#d4152c');
      }
    }
  // a small heap of stones holds it
  const stone = moonKit(ctx).rock;
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    b.add(stone, new THREE.IcosahedronGeometry(0.36 + (i % 3) * 0.09, 1), i % 2 ? '#8b8a90' : '#a19f9f', [Math.cos(a) * 0.62, 0.12, Math.sin(a) * 0.62], [i, i * 2, 0], [1, 0.75, 1]);
  }
  settle(ctx, b, g);
  const s = h.scale ?? 1;
  ctx.solid(h.x, h.z, 1 * s, 9 * s);
}
const tmp = new THREE.Vector3();

// ───────────────────────────── the rover ─────────────────────────────

export function rover(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  settle(ctx, roverParts(ctx, g, moonKit(ctx).fairy), g);
  const s = h.scale ?? 1;
  ctx.solid(h.x, h.z, 2.9 * s, 4 * s);
}

/** The same car, on a round trip: it follows the ground along a closed path, `lap` seconds a time. */
export function drivingRover(ctx: Ctx, path: [number, number][], lap: number, scale: number): void {
  const g = new THREE.Group();
  g.scale.setScalar(scale);
  g.updateMatrixWorld(true);
  const lights = new Fairy();
  roverParts(ctx, g, lights, true).into(g);
  lights.build(ctx, g);
  g.traverse((o) => (o.userData.noCast = true));
  ctx.add(g);
  const line = new THREE.CatmullRomCurve3(path.map(([x, z]) => v(x, 0, z)), true);
  line.arcLengthDivisions = 400;
  const [p, a, b, up, side] = [v(0, 0, 0), v(0, 0, 0), v(0, 0, 0), v(0, 0, 0), v(0, 0, 0)];
  const m = new THREE.Matrix4();
  const at = (u: number, out: THREE.Vector3) => {
    line.getPointAt(((u % 1) + 1) % 1, out);
    out.y = ctx.heightAt(out.x, out.z);
    return out;
  };
  const step = (1.9 * scale) / line.getLength();
  ctx.animate((_dt, t) => {
    const u = t / lap;
    // it stands on its front and back wheels
    at(u + step, a);
    at(u - step, b);
    p.addVectors(a, b).multiplyScalar(0.5);
    a.sub(b).normalize();
    side.crossVectors(a, up.set(0, 1, 0)).normalize();
    up.crossVectors(side, a);
    g.quaternion.setFromRotationMatrix(m.makeBasis(a, up, side));
    g.position.copy(p);
    g.position.y += Math.abs(Math.sin(t * 5)) * 0.03;
  });
}

/** An open car with a kransekage on the back. It looks towards +x and is 6 units long. `plain`: only two materials, for one that's far away. */
function roverParts(ctx: Ctx, g: THREE.Object3D, fairy: Fairy, plain = false): Build {
  const { signs } = moonKit(ctx);
  const { mats } = ctx;
  const gloss = mats.get('gloss');
  const matte = mats.get('matte');
  const foil = plain ? gloss : moonKit(ctx).foil;
  const gold = plain ? gloss : mats.get('gold');
  const glowM = mats.get('glow');
  const b = new Build();
  const world = (p: THREE.Vector3) => g.localToWorld(p);
  b.add(foil, box(5.2, 0.42, 2.0, 0.14, 2), '#ffb83a', [0, 1.22, 0]);
  b.add(gloss, box(1.5, 0.75, 2.1, 0.22, 3), '#ff7a2a', [2.15, 1.55, 0]);
  b.add(gloss, box(1.9, 0.5, 2.2, 0.18, 3), '#ff7a2a', [-1.9, 1.5, 0]);
  // wheels: a net of wire with treads on
  for (const x of [-1.95, 1.95])
    for (const z of [-1.45, 1.45]) {
      b.add(gloss, new THREE.TorusGeometry(0.68, 0.29, 9, 24), '#777b87', [x, 0.96, z], [0, 0, 0], [1, 1, 1.15]);
      b.add(gloss, cyl(0.36, 0.36, 0.62, 18), '#fff3dc', [x, 0.96, z], [Math.PI / 2, 0, 0]);
      b.add(gloss, ball(0.17, 12, 8), RED, [x, 0.96, z + Math.sign(z) * 0.32]);
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        b.add(matte, new THREE.BoxGeometry(0.1, 0.09, 0.62), '#3b3d47', [x + Math.cos(a) * 0.98, 0.96 + Math.sin(a) * 0.98, z], [0, 0, a + Math.PI / 2 + 0.4]);
      }
      b.add(gloss, new THREE.TorusGeometry(1.14, 0.1, 8, 18, Math.PI * 0.72), '#ff7a2a', [x, 0.96, z], [0, 0, Math.PI * 0.14], [1, 1, 3.6]);
    }
  // two garden chairs
  for (const z of [-0.55, 0.55]) {
    b.add(matte, box(0.95, 0.16, 0.86, 0.07, 2), stripes(['#2fb8ad', '#f6fffb'], 0.18, 'z'), [-0.35, 1.75, z]);
    b.add(matte, box(0.16, 1.2, 0.86, 0.07, 2), stripes(['#2fb8ad', '#f6fffb'], 0.18, 'z'), [-0.86, 2.28, z], [0, 0, 0.22]);
  }
  // the desk, a stick, a lamp on each side, and a gold umbrella that talks to Earth
  b.add(matte, box(0.34, 0.8, 1.5, 0.1, 2), '#3b3d47', [1.05, 1.95, 0], [0, 0, 0.3]);
  b.add(glowM, box(0.06, 0.34, 0.6, 0.02, 1), (_x, _y, _z, c) => c.set('#6ff0dc').multiplyScalar(1.2), [0.84, 2.1, 0.3], [0, 0, 0.3]);
  b.add(matte, rod([0.55, 1.7, -0.4], [0.62, 2.35, -0.4], 0.05, 6), '#3b3d47');
  b.add(gloss, ball(0.13, 12, 8), RED, [0.63, 2.42, -0.4]);
  for (const z of [-0.72, 0.72]) {
    b.add(matte, cyl(0.34, 0.26, 0.3, 18), '#3b3d47', [2.98, 1.78, z], [0, 0, Math.PI / 2]);
    b.add(glowM, new THREE.CircleGeometry(0.29, 18).rotateY(Math.PI / 2), (_x, _y, _z, c) => c.set('#fff1c8').multiplyScalar(2.2), [3.145, 1.78, z]);
    fairy.add(world(v(3.2, 1.78, z)), '#ffe9b8', 0.62 * g.scale.x, 1.6, 0);
  }
  b.add(gold, rod([2.35, 1.9, -0.8], [2.35, 4.0, -0.8], 0.06, 6), GOLD);
  b.add(gold, new THREE.LatheGeometry([[0, 0], [0.5, 0.1], [0.95, 0.38]].map(([x, y]) => new THREE.Vector2(x, y)), 10), '#ffd890', [2.35, 4.05, -0.8], [0.5, 0, -0.7]);
  b.add(gold, new THREE.LatheGeometry([[0.95, 0.4], [0.5, 0.13], [0, 0.04]].map(([x, y]) => new THREE.Vector2(x, y)), 10), '#ffd890', [2.35, 4.05, -0.8], [0.5, 0, -0.7]);
  // on the back: the cake (nobody has asked how it got here in one piece), and what's to be let off later
  b.at([-2.0, 1.72, 0], [0, 0, 0.16]);
  tallCake(b, ctx, [0, 0, 0], 2.9, (p, color, size) => fairy.add(world(p.applyEuler(new THREE.Euler(0, 0, 0.16)).add(v(-2.0, 1.72, 0))), color, size * 1.5 * g.scale.x, 1.6), { plain });
  b.at();
  const crate = (x: number, y: number, z: number, s: number, color: string, band: string, turn: number) => {
    const old = b.base.clone();
    b.base.multiply(new THREE.Matrix4().compose(v(x, y, z), new THREE.Quaternion().setFromAxisAngle(v(0, 1, 0), turn), v(s, s, s)));
    b.add(gloss, box(1, 0.7, 1, 0.06, 1), color, [0, 0.35, 0]);
    b.add(gloss, new THREE.BoxGeometry(1.03, 0.16, 1.03), band, [0, 0.36, 0]);
    for (let i = 0; i < 4; i++) {
      const at: V3 = [i % 2 ? 0.24 : -0.24, 0.95, i > 1 ? 0.24 : -0.24];
      b.add(gloss, cyl(0.14, 0.14, 0.6, 10), i % 3 ? band : '#fff6ea', at);
      b.add(gloss, cone(0.2, 0.32, 10), i % 3 ? '#fff6ea' : band, [at[0], 1.4, at[2]]);
    }
    b.base.copy(old);
  };
  if (plain) crate(-1.2, 1.74, 0.74, 0.56, '#3a56c9', '#ffd23f', 0.3);
  else battery(inside(party(ctx, b), [-1.2, 1.74, 0.74], [0, 0.3, 0]), 0.78, 0.5, 0.5, 0);
  crate(-2.6, 1.74, 0.8, 0.46, '#e0508f', '#ffd23f', -0.2);
  crate(-1.3, 1.74, -0.76, 0.5, '#7a55d0', '#5fe0c8', 0.1);
  if (!plain) b.add(signs.mat, signs.plate(1.5, 0.42, board('#ffffff', '#15151b', [[0.78, 'MÅNE 1']], { edge: '#d62839' }), 90), '#ffffff', [-2.87, 1.32, 0], [0, -Math.PI / 2, 0]);
  return b;
}
