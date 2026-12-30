import * as THREE from 'three';
import { MAT_NOISE, snowMaterial } from '../../engine/gfx/materials.ts';
import { letters } from '../../engine/gfx/letters.ts';
import { Mirror } from '../../engine/gfx/mirror.ts';
import { ball, cyl, plate, ring, star, type V3 } from '../../figures/shapes.ts';
import { Toy } from '../../games/big/race-toy.ts';
import type { Seat } from '../../games/final/crowd.ts';
import { Rng, canvasTex } from '../../games/kit.ts';
import { box } from '../../games/worlds/kit.ts';
import { along, Bulbs, FairPaint, type Bulb } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE SQUARE the fair stands on: a frozen pond in the middle of the old town,
//  so shiny that everything is there twice. Round it a bank of snow, coloured
//  houses with a party behind every window, lamps on strings from mast to
//  mast – and in front, the gate one comes in by.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const TAU = PI * 2;
const [S, C] = [Math.sin, Math.cos];

/** The pond: its middle, and how far it is to the edge (x and z). */
const POND = { z: 14, x: 30, d: 27 } as const;
const wobble = (a: number): number => 1 + 0.05 * S(a * 3) + 0.03 * S(a * 7 + 1);
/** A point on the edge of the ice (`k` = further out), `a` = 0 is behind the camera, ±π is behind the board. */
export const shore = (a: number, k = 1): [number, number] => [S(a) * POND.x * wobble(a) * k, POND.z + C(a) * POND.d * wobble(a) * k];

/** Is there anything there already? (Everything the KAOS-PAKKE will put up.) */
const TAKEN: readonly [number, number, number][] = [[-29, -21, 11.2], [-15.4, -4, 2.6], [-15.4, 3, 4.4], [17.4, -2, 2.6], [23, -8.5, 3.4], [12, 1.8, 3], [23, 6, 0.1]];
const free = (x: number, z: number, r = 0): boolean => TAKEN.every(([a, b, q]) => Math.hypot(x - a, z - b) > q + r);

// ───────────────────────────── the ice ─────────────────────────────

export function ice(): Mirror {
  const s = new THREE.Shape();
  for (let i = 0; i <= 90; i++) {
    const [x, z] = shore((i / 90) * TAU, 1.05);
    if (i) s.lineTo(x, -z);
    else s.moveTo(x, -z);
  }
  const mat = new THREE.MeshStandardMaterial({ color: '#4d86c4', roughness: 0.16, metalness: 0.0 });
  const m = new Mirror(new THREE.ShapeGeometry(s), mat, {
    straight: 0.16,
    along: 0.86,
    blur: 5,
    key: 'fair',
    head: `${MAT_NOISE}
      float arcs(vec2 p, vec2 c, float gap, float seed) {
        // the marks of skates: rings with a common middle, but only pieces of each
        vec2 q = p - c; float r = length(q) + 0.25 * mNoise(p * 0.5 + seed); float n = floor(r / gap);
        float w = fwidth(r); float d = abs(fract(r / gap) - 0.5) * gap;
        float on = step(0.45, fract(sin(n * 91.7 + seed) * 4375.5)) * smoothstep(0.35, 0.7, mNoise(vec2(atan(q.x, q.y) * 2.2 + n * 3.1, seed)));
        return on * (1.0 - smoothstep(0.012, 0.012 + w * 1.4, d)) * clamp(0.03 / max(w, 0.012), 0.0, 1.0);
      }`,
    paint: /* glsl */ `
      vec2 p = vMw.xz; vec2 e = vec2(p.x / ${POND.x.toFixed(1)}, (p.y - ${POND.z.toFixed(1)}) / ${POND.d.toFixed(1)}); float a = atan(e.x, e.y);
      float out_ = length(e) / (1.0 + 0.05 * sin(a * 3.0) + 0.03 * sin(a * 7.0 + 1.0));
      float n = mNoise(p * 0.3) * 0.5 + mNoise(p * 1.1 + 5.0) * 0.32 + mNoise(p * 4.1) * 0.18;
      // darker where it's deep, and milky where there's air in it
      diffuseColor.rgb *= 0.62 + 0.5 * n; diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.36, 0.62, 0.86), 0.35 * smoothstep(0.5, 0.8, mNoise(p * 0.17 + 9.0)));
      float deep = abs(mNoise(p * 0.42 + 2.0) - 0.5); float crack = (1.0 - smoothstep(0.0, 0.014, deep)) * smoothstep(0.4, 0.7, mNoise(p * 0.2 + 4.0));
      float marks = arcs(p, vec2(-7.0, 9.0), 0.42, 1.0) + arcs(p, vec2(9.0, 12.0), 0.5, 5.0) + arcs(p, vec2(0.0, 3.0), 0.46, 9.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.86, 0.94, 1.0), clamp(crack * 0.3 + marks * 0.42, 0.0, 0.6));
      // what the wind has left, and the drifts at the edge
      float dust = smoothstep(0.62, 0.92, mNoise(p * 0.16 + 3.0) * 0.55 + mNoise(p * vec2(0.9, 2.3)) * 0.45) * 0.3;
      float bank = smoothstep(0.9, 1.0, out_ + (n - 0.5) * 0.16);
      float white = clamp(max(dust, bank), 0.0, 1.0);
      diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.74, 0.81, 0.98), white);
      mShine = 1.0 - white; mBend = (vec2(mNoise(p * 1.7), mNoise(p * 1.7 + 31.0)) - 0.5) * 0.007;`,
  });
  m.mesh.rotation.x = -PI / 2;
  m.mesh.position.y = 0.025;
  m.mesh.name = 'pond';
  return m;
}

/** The snow that has been shovelled off it. */
export function bank(): THREE.Mesh {
  const [N, M] = [220, 9];
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= N; i++) {
    const a = (i / N) * TAU;
    // (there's a way in, right in front: that's where the gate is)
    const gate = THREE.MathUtils.smoothstep(Math.abs(Math.atan2(S(a), C(a))), 0.2, 0.34);
    const h = (0.62 + 0.24 * S(a * 11) + 0.16 * S(a * 29 + 2) + 0.09 * S(a * 61)) * gate;
    const w = 1.5 + 0.35 * S(a * 17 + 1);
    for (let j = 0; j <= M; j++) {
      const u = j / M;
      const [x, z] = shore(a, 1.0 + ((u - 0.35) * w) / 28);
      pos.push(x, S(u * PI) ** 0.8 * h * (1 + 0.14 * S(u * 9 + a * 40)) - 0.03, z);
    }
  }
  for (let i = 0; i < N; i++) for (let j = 0; j < M; j++) {
    const k = i * (M + 1) + j;
    idx.push(k, k + 1, k + M + 1, k + 1, k + M + 2, k + M + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, snowMaterial({ color: '#a9b6dd' }));
  m.receiveShadow = true;
  m.name = 'bank';
  return m;
}

// ───────────────────────────── the houses ─────────────────────────────

const WALLS = ['#e2a02c', '#c0392f', '#2f78b8', '#e8dcc4', '#d9692a', '#3f8f78', '#cf7f92', '#6a5ab0'] as const;
/** A front is this wide and high in the picture they're cut out of. */
const TILE = { w: 7.4, h: 15.5, px: 296, py: 620 } as const;
/** The lowest windows start here (there are 2.5 between the floors), and they're this high. */
export const SILL = 3.55;
const PANE = 1.55;

/** How the fronts lie in their picture; and how many there are, and how wide each of them is. */
const SHEET = { cols: 4, rows: 2 } as const;
export const FRONTS = { n: WALLS.length, w: TILE.w } as const;
/** Where in the picture a point on front number `kind` is (`x` = metres from its middle, `y` = metres above the street). */
export const onFront = (kind: number, x: number, y: number): [number, number] => [
  (kind % SHEET.cols) / SHEET.cols + (x / TILE.w + 0.5) * (1 / SHEET.cols) * 0.99 + 0.0012,
  1 - (Math.floor(kind / SHEET.cols) + 1) / SHEET.rows + Math.min(0.998, y / TILE.h) / SHEET.rows,
];

/** A window: its middle, which way it looks, and how wide it is. */
export interface Pane {
  x: number;
  y: number;
  z: number;
  yaw: number;
  w: number;
}

/** One front: what it looks like by day (left), and what shines in it (right). Returns how many windows there are side by side. */
function front(g: CanvasRenderingContext2D, e: CanvasRenderingContext2D, x0: number, y0: number, wall: string, rng: Rng): number {
  const { px: W, py: H } = TILE;
  const u = W / TILE.w;
  const y = (m: number) => y0 + H - m * u;
  g.save();
  e.save();
  for (const q of [g, e]) {
    q.beginPath();
    q.rect(x0, y0, W, H);
    q.clip();
  }
  g.fillStyle = wall;
  g.fillRect(x0, y0, W, H);
  // (the street lamps shine on the lower part of it)
  const glow = e.createLinearGradient(0, y(0), 0, y(11));
  const c = new THREE.Color(wall);
  const css = (k: number) => c.clone().multiplyScalar(k).getStyle();
  glow.addColorStop(0, css(0.34));
  glow.addColorStop(0.35, css(0.2));
  glow.addColorStop(1, css(0.09));
  e.fillStyle = glow;
  e.fillRect(x0, y0, W, H);
  // plaster that has been there for three hundred years
  for (let i = 0; i < 130; i++) {
    g.fillStyle = rng.next() < 0.5 ? 'rgba(255,255,255,.05)' : 'rgba(20,10,30,.07)';
    g.fillRect(x0 + rng.next() * W, y0 + rng.next() * H, rng.range(6, 60), rng.range(2, 14));
  }
  const cols = rng.pick([3, 4, 4]);
  const step = TILE.w / cols;
  const win = step * 0.52;
  const lights = ['#ffd27a', '#ffc55c', '#ffe3a8', '#ffb14a', '#ffd9a0', '#ff9fc0', '#9fd8ff'];
  for (let f = 0; f < 5; f++) {
    const y1 = SILL + f * 2.5;
    // a line between the floors
    g.fillStyle = 'rgba(255,250,240,.75)';
    g.fillRect(x0, y(y1 - 0.32), W, 0.09 * u);
    for (let i = 0; i < cols; i++) {
      const cx = x0 + (i + 0.5) * step * u;
      const [w, h] = [win * u, 1.55 * u];
      const top = y(y1 + 1.55);
      g.fillStyle = '#fffaf0';
      g.fillRect(cx - w / 2 - 5, top - 5, w + 10, h + 12);
      g.fillStyle = '#0d1230';
      g.fillRect(cx - w / 2, top, w, h);
      const on = rng.next() < 0.8;
      if (on) {
        const l = rng.pick(lights);
        const warm = e.createRadialGradient(cx, top + h * 0.3, 2, cx, top + h * 0.4, h * 0.95);
        warm.addColorStop(0, '#fff6dc');
        warm.addColorStop(0.35, l);
        warm.addColorStop(1, new THREE.Color(l).multiplyScalar(0.4).getStyle());
        e.fillStyle = warm;
        e.fillRect(cx - w / 2, top, w, h);
        // somebody's dancing in there
        if (rng.next() < 0.55) for (let k = 0; k < rng.int(1, 3); k++) {
          const hx = cx + rng.range(-0.32, 0.32) * w;
          const hh = rng.range(0.42, 0.6) * h;
          e.fillStyle = 'rgba(40,16,30,.86)';
          e.beginPath();
          e.arc(hx, top + h - hh, 5, 0, 7);
          e.fill();
          e.beginPath();
          e.roundRect(hx - 6.5, top + h - hh + 4, 13, hh, 5);
          e.fill();
          if (rng.next() < 0.6) {
            // … and has a party hat on
            e.beginPath();
            e.moveTo(hx - 5, top + h - hh - 3);
            e.lineTo(hx + rng.range(-2, 3), top + h - hh - 14);
            e.lineTo(hx + 5, top + h - hh - 3);
            e.fill();
          }
          if (rng.next() < 0.5) {
            e.lineWidth = 3;
            e.strokeStyle = 'rgba(40,16,30,.86)';
            e.beginPath();
            e.moveTo(hx + 4, top + h - hh + 9);
            e.lineTo(hx + 13, top + h - hh - 6);
            e.stroke();
          }
        } else if (rng.next() < 0.5) {
          e.fillStyle = 'rgba(120,20,40,.55)';
          for (const s of [-1, 1]) e.fillRect(cx + (s * w) / 2 - (s > 0 ? w * 0.24 : 0), top, w * 0.24, h);
        }
      }
      // the bars across it
      for (const q of [g, e]) {
        q.fillStyle = q === g ? '#fffaf0' : 'rgba(70,45,30,1)';
        q.fillRect(cx - 2, top, 4, h);
        q.fillRect(cx - w / 2, top + h * 0.36, w, 4);
      }
      // and snow on the sill
      g.fillStyle = '#eef4ff';
      g.fillRect(cx - w / 2 - 7, top + h + 3, w + 14, 6);
      e.fillStyle = 'rgba(120,135,190,.35)';
      e.fillRect(cx - w / 2 - 7, top + h + 3, w + 14, 6);
    }
  }
  // the ground floor: a shop, and a door
  g.fillStyle = 'rgba(18,12,34,.5)';
  g.fillRect(x0, y(3.0), W, 3.0 * u);
  const shop = rng.range(0.42, 0.56) * W;
  const door = rng.next() < 0.5;
  const [sx, dx] = door ? [x0 + W * 0.36, x0 + W * 0.1] : [x0 + W * 0.08, x0 + W * 0.74];
  g.fillStyle = '#fffaf0';
  g.fillRect(sx - 5, y(2.45) - 5, shop + 10, 1.95 * u + 10);
  const light = e.createLinearGradient(0, y(2.45), 0, y(0.5));
  light.addColorStop(0, '#fff0c8');
  light.addColorStop(1, '#ff9f3d');
  e.fillStyle = light;
  e.fillRect(sx, y(2.45), shop, 1.95 * u);
  for (let i = 0; i < 6; i++) {
    e.fillStyle = 'rgba(80,30,20,.7)';
    const q = sx + ((i + 0.5) / 6) * shop;
    e.beginPath();
    e.arc(q, y(0.85), rng.range(6, 11), 0, 7);
    e.fill();
  }
  const cloth = rng.pick(['#ff4d6d', '#3ddcff', '#ffd23f', '#4ce0a0']);
  const n = 8;
  for (let i = 0; i < n; i++) for (const q of [g, e]) {
    q.fillStyle = q === g ? (i % 2 ? '#ffffff' : cloth) : new THREE.Color(i % 2 ? '#ffffff' : cloth).multiplyScalar(0.3).getStyle();
    q.beginPath();
    q.moveTo(sx - 8 + (i * (shop + 16)) / n, y(3.02));
    q.lineTo(sx - 8 + ((i + 1) * (shop + 16)) / n, y(3.02));
    q.lineTo(sx - 8 + ((i + 1) * (shop + 16)) / n, y(2.42));
    q.arc(sx - 8 + ((i + 0.5) * (shop + 16)) / n, y(2.42), (shop + 16) / n / 2, 0, PI);
    q.fill();
  }
  g.fillStyle = rng.pick(['#7a1f2c', '#1f4a5c', '#2c5a3a']);
  g.fillRect(dx, y(2.3), W * 0.17, 2.3 * u);
  e.fillStyle = '#ffcf7a';
  e.fillRect(dx + W * 0.03, y(2.1), W * 0.11, 0.7 * u);
  g.restore();
  e.restore();
  return cols;
}

/** How the houses stand. (Without one: as they do round the fair.) */
export interface TownPlan {
  /** They stand on both sides, from this angle to this one (0 = behind the board, π = behind the camera). */
  from?: number;
  to?: number;
  /** How much further out than the others the ones at an angle stand. */
  out?: (a: number) => number;
  /** Streets: nobody has built anything between these two angles. */
  streets?: readonly (readonly [number, number])[];
  /** They're seen from the sides and from behind as well (from the fair one only sees the fronts). */
  whole?: boolean;
}

export class Town {
  readonly root = new THREE.Group();
  readonly bulbs: Bulb[] = [];
  /** Every window in town. (Somebody may want to look out.) */
  readonly panes: Pane[] = [];
  /** All the fronts. (The houses further away use it too.) */
  readonly mat: THREE.MeshStandardMaterial;
  private readonly tex: THREE.Texture[] = [];

  constructor(plan: TownPlan = {}) {
    const { from = 0.31, to = 1.75, out = (a: number) => Math.max(0, a - 1.2) * 6, streets = [], whole = false } = plan;
    const rng = new Rng(1884);
    // all the fronts, in one picture
    const { cols, rows } = SHEET;
    const [w, h] = [TILE.px * cols, TILE.py * rows];
    const shine = document.createElement('canvas');
    shine.width = w;
    shine.height = h;
    const e = shine.getContext('2d')!;
    const abreast: number[] = [];
    const map = canvasTex(w, h, (g) => WALLS.forEach((c, i) => (abreast[i] = front(g, e, (i % cols) * TILE.px, Math.floor(i / cols) * TILE.py, c, rng))));
    const lit = new THREE.CanvasTexture(shine);
    lit.colorSpace = THREE.SRGBColorSpace;
    lit.anisotropy = map.anisotropy = 8;
    this.tex.push(map, lit);
    this.mat = new THREE.MeshStandardMaterial({ map, emissiveMap: lit, emissive: '#ffffff', emissiveIntensity: 1.25, roughness: 0.85 });

    const pos: number[] = [];
    const uv: number[] = [];
    const roof = new Toy();
    const v = new THREE.Vector3();
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    let last = -1;
    for (const side of [-1, 1]) {
      let a = from;
      while (a < to) {
        const wide = rng.range(6.2, 8.2);
        const r = 47 + rng.range(-0.8, 1.6) + out(a);
        const half = Math.atan(wide / 2 / r);
        const street = streets.find(([p, q]) => a + half * 2 > p && a < q);
        if (street) {
          a = street[1];
          continue;
        }
        a += half;
        const [x, z] = [side * S(a) * r, 5 - C(a) * r];
        a += half + 0.004;
        let kind = rng.int(0, WALLS.length - 1);
        if (kind === last) kind = (kind + 3) % WALLS.length;
        last = kind;
        const high = rng.pick([8.2, 10.7, 10.7, 13.2]);
        const gable = rng.next() < 0.45;
        const peak = gable ? wide * 0.62 : 3.1;
        const yaw = -side * (a - half);
        m.compose(v.set(x, 0, z), q.setFromAxisAngle(up, yaw), new THREE.Vector3(1, 1, 1));
        const put = (px: number, py: number) => {
          v.set(px, py, 0).applyMatrix4(m);
          pos.push(v.x, v.y, v.z);
          uv.push(...onFront(kind, px, py));
        };
        const W = Math.min(wide, TILE.w - 0.1) / 2;
        const quad: [number, number][] = [[-W, 0], [W, 0], [W, high], [-W, 0], [W, high], [-W, high]];
        for (const [px, py] of quad) put(px, py);
        if (gable) for (const [px, py] of [[-W, high], [W, high], [0, high + peak]]) {
          // (up there it's the wall between two rows of windows that's used, or there'd be half a window)
          v.set(px, py, 0).applyMatrix4(m);
          pos.push(v.x, v.y, v.z);
          uv.push(...onFront(kind, px * 0.02, 3.28));
        }
        const D = 8;
        if (whole) {
          /** A piece of wall: [along the picture, up, x, z] for each corner. */
          const tri = (...p: [number, number, number, number][]) => {
            for (const [u, py, px, pz] of p) {
              v.set(px, py, pz).applyMatrix4(m);
              pos.push(v.x, v.y, v.z);
              uv.push(...onFront(kind, u, py > high || u === 0 ? 3.28 : py));
            }
          };
          const wall = ([ax, az]: [number, number], [bx, bz]: [number, number]) => {
            const l = Math.min(Math.hypot(ax - bx, az - bz), TILE.w - 0.1) / 2;
            tri([-l, 0, ax, az], [l, 0, bx, bz], [l, high, bx, bz], [-l, 0, ax, az], [l, high, bx, bz], [-l, high, ax, az]);
          };
          wall([W, 0], [W, -D]);
          wall([W, -D], [-W, -D]);
          wall([-W, -D], [-W, 0]);
          // … and under the roof
          if (gable) tri([0, high, W, -D], [0, high, -W, -D], [0, high + peak, 0, -D]);
          else for (const s of [-1, 1]) tri([0, high, s * W, s > 0 ? 0 : -D], [0, high, s * W, s > 0 ? -D : 0], [0, high + peak, s * W, -D / 2]);
        }
        for (let i = 0; i < abreast[kind]; i++) for (let y = SILL + PANE / 2; y + PANE / 2 < high; y += 2.5) {
          const pane = TILE.w / abreast[kind];
          const px = (i + 0.5) * pane - TILE.w / 2;
          if (Math.abs(px) > W - 0.5) continue;
          v.set(px, y, 0.1).applyMatrix4(m);
          this.panes.push({ x: v.x, y: v.y, z: v.z, yaw, w: pane * 0.52 });
        }
        // everything that isn't the front
        const wall = new THREE.Color(WALLS[kind]).multiplyScalar(0.5);
        roof.at([x, 0, z], [0, yaw, 0]);
        if (!whole) for (const s of [-1, 1]) roof.add('matte', new THREE.PlaneGeometry(D, high).rotateY((s * PI) / 2), wall, [s * W, high / 2, -D / 2]);
        const snow = (px: number, py: number, pz: number, c: THREE.Color) => c.set('#c9d6f6').multiplyScalar(0.82 + 0.16 * S(px * 2.1 + pz) + 0.04 * S(py * 9));
        if (gable) {
          const l = Math.hypot(W, peak);
          const tilt = Math.atan2(peak, W);
          for (const s of [-1, 1]) roof.add('matte', box(l + 0.55, 0.34, D + 0.7, 0.15, 2), snow, [s * (W / 2 + 0.06), high + peak / 2 + 0.12, -D / 2 + 0.2], [0, 0, -s * tilt]);
          for (const s of [-1, 1]) roof.add('gloss', new THREE.BoxGeometry(l + 0.5, 0.16, 0.12), '#fff4e2', [s * (W / 2 + 0.04), high + peak / 2 - 0.1, 0.12], [0, 0, -s * tilt]);
        } else {
          const l = Math.hypot(D / 2, peak);
          const tilt = Math.atan2(peak, D / 2);
          for (const s of [-1, 1]) roof.add('matte', box(W * 2 + 0.5, 0.34, l + 0.5, 0.15, 2), snow, [0, high + peak / 2 + 0.1, -D / 2 + s * (D / 4 + 0.05)], [s * tilt, 0, 0]);
          // two windows in the roof
          for (const s of [-1, 1]) {
            roof.add('matte', box(1.5, 1.5, 1.6, 0.05, 1), wall, [s * W * 0.48, high + 1.0, -1.1]);
            roof.add('matte', box(1.8, 0.3, 2.0, 0.14, 2), snow, [s * W * 0.48, high + 1.82, -1.0]);
            roof.add('lamp', new THREE.PlaneGeometry(0.8, 0.86), (_x, _y, _z, c) => c.set('#ffb95a').multiplyScalar(0.4), [s * W * 0.48, high + 1.02, -0.28]);
            roof.add('gloss', new THREE.BoxGeometry(0.06, 0.86, 0.05), '#fff4e2', [s * W * 0.48, high + 1.02, -0.27]);
          }
          roof.add('gloss', new THREE.BoxGeometry(W * 2 + 0.1, 0.2, 0.2), '#fff4e2', [0, high - 0.06, 0.08]);
        }
        const cx = rng.pick([-1, 1]) * W * 0.5;
        const cy = high + (gable ? peak * 0.72 : peak * 0.95);
        roof.add('matte', new THREE.BoxGeometry(0.8, 2.1, 0.8), '#7d4034', [cx, cy, -D / 2 - 0.6]);
        roof.add('matte', box(0.96, 0.24, 0.96, 0.1, 2), snow, [cx, cy + 1.1, -D / 2 - 0.6]);
        // a flag now and then: it is a birthday, after all, for a year
        if (rng.next() < 0.6) {
          const fy = high * 0.62;
          roof.rod('gloss', 0.05, 0.04, '#ffffff', [W * 0.1, fy, 0.05], [W * 0.1, fy + 1.5, 1.7], 6);
          roof.at([x, 0, z], [0, yaw, 0]);
          roof.add('foam', new THREE.BoxGeometry(0.04, 0.9, 1.2), '#d8142c', [W * 0.1 + 0.03, fy + 0.62, 1.4], [0.1, 0, 0]);
          roof.add('foam', new THREE.BoxGeometry(0.055, 0.9, 0.18), '#ffffff', [W * 0.1 + 0.03, fy + 0.64, 1.18], [0.1, 0, 0]);
          roof.add('foam', new THREE.BoxGeometry(0.055, 0.17, 1.2), '#ffffff', [W * 0.1 + 0.03, fy + 0.62, 1.4], [0.1, 0, 0]);
        }
        roof.at();
        // lamps along the gutter
        const from = new THREE.Vector3(-W, high - 0.35, 0.3).applyMatrix4(m);
        const to = new THREE.Vector3(W, high - 0.35, 0.3).applyMatrix4(m);
        this.bulbs.push(...along([[from.x, from.y, from.z], [to.x, to.y, to.z]], 0.95, { sag: 0.35, size: 0.15, colors: ['#ffe0a0', '#ffc46a'] }));
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.computeVertexNormals();
    const fronts = new THREE.Mesh(g, this.mat);
    fronts.name = 'fronts';
    this.paint = new FairPaint();
    this.paint.on.value = 1;
    const rest = new THREE.Mesh(roof.done(), this.paint.mat);
    rest.name = 'roofs';
    this.root.add(fronts, rest);
    this.root.userData.noShadow = true;
  }
  private readonly paint: FairPaint;

  /** How much light there is behind the windows. */
  set light(k: number) {
    this.mat.emissiveIntensity = 1.25 * k;
    this.paint.on.value = k;
  }

  dispose(): void {
    this.mat.dispose();
    this.paint.dispose();
    for (const t of this.tex) t.dispose();
  }
}

// ───────────────────────────── the audience ─────────────────────────────

/** Where they stand: in rows behind the snow, on both sides. */
export function places(): Seat[] {
  const out: Seat[] = [];
  for (const side of [-1, 1]) {
    for (let row = 0; row < 4; row++) {
      const n = 24 + row * 2;
      for (let i = 0; i < n; i++) {
        const a = side * (1.95 + ((i + (row % 2) * 0.5) / n) * 0.86);
        const [x, z] = shore(a, 1.075 + row * 0.046);
        if (Math.abs(x) < 13.6 || !free(x, z, 0.5)) continue;
        out.push({ x, y: 0.12 + row * 0.42, z, turn: Math.atan2(-x * 0.9, 9 - z), team: side < 0 ? 0 : 1 });
      }
    }
  }
  return out;
}

/** What they stand on: steps of snow. */
export function steps(): THREE.Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  const N = 40;
  // (across: up over each step)
  const cut: [number, number][] = [[1.045, 0.0], [1.05, 0.14], [1.094, 0.16], [1.1, 0.55], [1.142, 0.57], [1.147, 0.97], [1.189, 0.99], [1.194, 1.39], [1.245, 1.41], [1.3, 0.0]];
  for (const side of [-1, 1]) {
    const from = pos.length / 3;
    for (let i = 0; i <= N; i++) {
      const a = side * (1.88 + (i / N) * 1.0);
      const end = Math.min(1, Math.min(i, N - i) / 2.5);
      for (const [k, y] of cut) {
        const [x, z] = shore(a, k);
        pos.push(x, y * end + 0.05 * S(a * 37 + k * 50) * end - 0.02, z);
      }
    }
    const M = cut.length;
    for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) {
      const k = from + i * M + j;
      if (side > 0) idx.push(k, k + 1, k + M, k + 1, k + M + 1, k + M);
      else idx.push(k, k + M, k + 1, k + 1, k + M, k + M + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, snowMaterial({ color: '#9aa8d4' }));
  m.receiveShadow = true;
  m.name = 'steps';
  return m;
}

// ───────────────────────────── masts, strings, and the gate ─────────────────────────────

export const GAY = ['#ff4d6d', '#ffd23f', '#3ddcff', '#4ce0a0', '#ff9f1c', '#c38bff'];
/** Where the masts stand (one side; the other is a mirror image), and how high they are. */
const MASTS: readonly V3[] = [[18.8, 11.6, 6.2], [23.5, 12.4, 17], [21, 12.4, 30]];

/** A mast with two lanterns on arms. `turn`: 0 = the arms point to the sides. */
export function mast(t: Toy, [x, y, z]: V3, turn = 0): void {
  const [cx, cz] = [C(turn), -S(turn)];
  t.rod('gloss', 0.16, 0.09, '#2c3f7a', [x, 0, z], [x, y + 0.4, z], 12);
  t.add('gold', ball(0.24, 16, 12), '#ffcf4a', [x, y + 0.55, z]);
  for (const [h, r] of [[0.25, 0.42], [0.62, 0.3]]) t.add('gold', cyl(r, r * 0.8, 0.14, 18), '#e8b13c', [x, h, z]);
  for (const q of [-1, 1]) {
    const at = (k: number, h: number): V3 => [x + q * k * cx, h, z + q * k * cz];
    t.rod('gold', 0.045, 0.035, '#e8b13c', [x, y - 1.6, z], at(0.85, y - 1.25), 8);
    t.add('gold', cyl(0.05, 0.3, 0.2, 14), '#e8b13c', at(0.95, y - 1.22), [PI, 0, 0]);
    t.add('lamp', ball(0.25, 18, 12), (_x, _y, _z, c) => c.set('#ffd48a').multiplyScalar(0.62), at(0.95, y - 1.5));
    t.add('gold', ball(0.07, 8, 6), '#e8b13c', at(0.95, y - 1.8));
  }
}

/** Masts with lamps, and strings from the attractions to the masts. `end` = where the board ends (right side). */
export function strings(t: Toy, end: V3): Bulb[] {
  const out: Bulb[] = [];
  for (const s of [-1, 1]) {
    let from: V3 = [s * end[0], end[1], end[2]];
    for (const [x, y, z] of MASTS) {
      const p: V3 = [s * x, y, z];
      mast(t, p);
      const l = Math.hypot(p[0] - from[0], p[2] - from[2]);
      out.push(...along([from, p], 0.62, { sag: l * 0.13, colors: GAY, size: 0.12, from: out.length }));
      from = p;
    }
    // and one across to the next mast but one, over everybody's heads
    out.push(...along([[s * MASTS[0][0], MASTS[0][1], MASTS[0][2]], [s * 12.6, 14.4, 15]], 0.62, { sag: 0.9, colors: GAY, size: 0.12, from: 3 }));
  }
  return out;
}

export const GATE = { x: 8.6, y: 11.2, z: 41.5 } as const;

/** One stripe of a stick of rock: it winds its way up, from angle `a` to `b` where it starts. (Two colours in the same net of points would only give a zigzag.) */
function ribbon(r0: number, r1: number, h: number, a: number, b: number, twist: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, 6, 30);
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const v = p.getY(i) + 0.5;
    const t = a + (p.getX(i) + 0.5) * (b - a) + v * twist;
    const r = r0 + (r1 - r0) * v;
    p.setXYZ(i, S(t) * r, (v - 0.5) * h, C(t) * r);
  }
  g.computeVertexNormals();
  return g;
}

/** The gate one comes in by. It looks out (towards +z). */
export class Gate {
  readonly root = new THREE.Group();
  /** Its own bulbs (it's only there while one comes in, and then they have to go with it). */
  readonly lamps: Bulbs;
  readonly signs: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  readonly paint = new FairPaint();
  private readonly colors: THREE.Color[] = [];

  constructor() {
    const t = new Toy();
    const bulbs: Bulb[] = [];
    const { x: X, y: Y } = GATE;
    for (const s of [-1, 1]) {
      // a tower on each side, striped like a stick of rock
      for (let i = 0; i < 6; i++) t.add('gloss', ribbon(1.3, 1.15, Y - 1.4, (i / 6) * TAU, ((i + 1) / 6) * TAU, s * 5.4), i % 2 ? '#fff2e6' : '#ff3d62', [s * X, (Y - 1.4) / 2, 0]);
      for (const [y, r] of [[0.3, 1.6], [Y - 1.5, 1.45], [Y - 1.1, 1.3]]) t.add('gold', cyl(r, r * 0.94, 0.4, 30), '#ffcf4a', [s * X, y, 0]);
      t.add('gloss', new THREE.ConeGeometry(1.7, 2.9, 30, 1, false), '#3a49c8', [s * X, Y + 0.55, 0]);
      t.add('gold', ball(0.3, 18, 13), '#ffcf4a', [s * X, Y + 2.1, 0]);
      t.add('gold', plate((q) => star(q, 0.75), 0.16, 0.05), '#ffe08a', [s * X, Y + 2.75, 0]);
      bulbs.push(...along(Array.from({ length: 19 }, (_, i): V3 => [s * X + C((i / 18) * TAU) * 1.5, Y - 1.28, S((i / 18) * TAU) * 1.5]), 0.5, { size: 0.12 }));
    }
    // the arch the name stands on
    const R = 22;
    const up = (x: number): number => Y - 0.9 + Math.sqrt(R * R - x * x) - Math.sqrt(R * R - X * X);
    const line = (dy: number): V3[] => Array.from({ length: 25 }, (_, i): V3 => {
      const x = -X + 0.9 + (i / 24) * (X - 0.9) * 2;
      return [x, up(x) + dy, 0];
    });
    const [lo, hi] = [line(0), line(2.7)];
    for (let i = 0; i < 24; i++) {
      for (const [p, q] of [[lo[i], lo[i + 1]], [hi[i], hi[i + 1]]]) t.rod('gold', 0.12, 0.12, '#ffcf4a', [p[0], p[1], -0.12], [q[0], q[1], -0.12], 8);
      if (i % 2) t.rod('gold', 0.06, 0.06, '#d99a2a', [lo[i][0], lo[i][1], -0.2], [hi[i + 1][0], hi[i + 1][1], -0.2], 6);
      else t.rod('gold', 0.06, 0.06, '#d99a2a', [hi[i][0], hi[i][1], -0.2], [lo[i + 1][0], lo[i + 1][1], -0.2], 6);
    }
    bulbs.push(...along(hi.map(([x, y]): V3 => [x, y, 0.08]), 0.36, { size: 0.1 }), ...along(lo.map(([x, y]): V3 => [x, y, 0.08]), 0.36, { size: 0.1, from: 1 }));
    t.add('gold', plate((q) => star(q, 1.0), 0.2, 0.06), '#ffe08a', [0, up(0) + 3.7, 0]);
    t.add('gold', ring(1.18, 0.07, 40, 8), '#ffcf4a', [0, up(0) + 3.7, -0.02]);
    this.root.add(new THREE.Mesh(t.done(), this.paint.mat));
    this.paint.on.value = 0;
    for (const [i, x] of [-7, 0, 7].entries()) this.paint.spot(i, new THREE.Vector3(x, i === 1 ? 17 : 9, GATE.z + (i === 1 ? 5 : 7)), '#fff0dc', i === 1 ? 2.6 : 2.0);
    // the name: twelve letters that can be lit one at a time
    const text = 'NYTÅRSTIVOLI';
    const o = { height: 1.62, depth: 0.22, bevel: 0.04, gap: 0.06, lean: true };
    const list = letters(text, o);
    const wide = list[list.length - 1].x + list[list.length - 1].w / 2 - (list[0].x - list[0].w / 2);
    const s = Math.min(1, ((X - 2.2) * 2) / wide);
    list.forEach((l, i) => {
      const tone = new THREE.Color(GAY[i % GAY.length]);
      const m = new THREE.Mesh(l.geo, new THREE.MeshBasicMaterial({ color: '#000000', toneMapped: false }));
      const x = l.x * s;
      m.position.set(x, up(x) + 0.5, 0);
      m.rotation.z = -Math.asin(x / R);
      m.scale.setScalar(s);
      this.colors.push(tone);
      this.signs.push(m);
      this.root.add(m);
    });
    // strings of lamps on to the first masts in there
    const [mx, my, mz] = MASTS[MASTS.length - 1];
    for (const s of [-1, 1]) bulbs.push(...along([[s * X, Y - 0.6, 0], [s * mx, my, mz - GATE.z]], 0.62, { sag: 1.3, colors: GAY, size: 0.12, from: 2 }));
    this.lamps = new Bulbs([bulbs]);
    this.root.add(this.lamps.mesh);
    this.root.position.z = GATE.z;
    this.glow(0);
  }

  /** The first `n` letters are lit (it needn't be a whole number). */
  glow(n: number): void {
    this.signs.forEach((m, i) => {
      const k = THREE.MathUtils.clamp(n - i, 0, 1);
      m.material.color.copy(this.colors[i]).multiplyScalar(0.05 + 1.0 * k + 0.9 * Math.max(0, 1 - Math.abs(n - i - 1.2)) * k);
    });
    const k = THREE.MathUtils.clamp(n / this.signs.length, 0, 1);
    this.paint.on.value = 0.25 + 0.75 * k;
    this.lamps.power[0] = 0.12 + 0.88 * k;
  }

  dispose(): void {
    this.paint.dispose();
    this.lamps.dispose();
    for (const m of this.signs) m.material.dispose();
  }
}
