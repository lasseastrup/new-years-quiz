import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, plate, ring, star, taper, type V3 } from '../../figures/shapes.ts';
import { canvasTex, type Rng } from '../kit.ts';
import { box, fade, solidBox, type Ctx, type Hero, type Mats } from './kit.ts';
import { Grove, stuff, type Part } from './skov-set.ts';
import { SNOW, Shape, pebble } from './skov-snow.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The cottage in the forest: tarred logs, a roof that can hardly be seen for
//  snow, icicles, light in all windows and a flag, because somebody always has
//  a birthday. Also: signs and windows, which the oak and others use too.
// ─────────────────────────────────────────────────────────────────────────────

const sm = THREE.MathUtils.smoothstep;

// ───────────────────────────── pictures ─────────────────────────────

/** Four windows seen from outside: a mirror ball and three who dance, a kransekage, a cat, and a small round one with a cup on the sill. */
function drawWindows(c: CanvasRenderingContext2D, W: number): void {
  const S = W / 2;
  const light = (x: number, y: number, warm: string, hot: string) => {
    const g = c.createRadialGradient(x + S * 0.5, y + S * 0.42, S * 0.05, x + S * 0.5, y + S * 0.5, S * 0.75);
    g.addColorStop(0, hot);
    g.addColorStop(0.45, warm);
    g.addColorStop(1, '#a8431a');
    c.fillStyle = g;
    c.fillRect(x, y, S, S);
  };
  const curtain = (x: number, y: number, a: string, b: string) => {
    for (const d of [0, 1]) {
      c.save();
      c.translate(x + (d ? S : 0), y);
      if (d) c.scale(-1, 1);
      c.beginPath();
      c.moveTo(0, 0);
      c.lineTo(S * 0.44, 0);
      c.quadraticCurveTo(S * 0.36, S * 0.34, S * 0.13, S * 0.5);
      c.quadraticCurveTo(S * 0.15, S * 0.75, S * 0.2, S);
      c.lineTo(0, S);
      c.clip();
      c.fillStyle = a;
      c.fillRect(0, 0, S, S);
      c.fillStyle = b;
      for (let i = 0; i < 9; i++) for (let j = 0; j < 16; j++) if ((i + j) % 2) c.fillRect((i * S) / 16, (j * S) / 16, S / 16, S / 16);
      const g = c.createLinearGradient(0, 0, S * 0.4, 0);
      g.addColorStop(0, 'rgba(70,10,0,0.55)');
      g.addColorStop(1, 'rgba(255,190,90,0.25)');
      c.fillStyle = g;
      c.fillRect(0, 0, S, S);
      c.restore();
    }
  };
  // 1: there's dancing in there
  light(0, 0, '#ff9a5a', '#ffe0b0');
  const spots = ['#fff3c0', '#ff8fc8', '#8fc4ff', '#ffd45a'];
  for (let i = 0; i < 26; i++) {
    c.globalAlpha = 0.75;
    c.fillStyle = spots[i % 4];
    c.beginPath();
    c.ellipse(S * (0.5 + Math.sin(i * 2.4) * (0.14 + (i % 5) * 0.07)), S * (0.3 + Math.cos(i * 2.4) * (0.12 + (i % 4) * 0.07)), 7, 5, i, 0, 7);
    c.fill();
  }
  c.globalAlpha = 1;
  c.strokeStyle = '#6a3a5a';
  c.lineWidth = 2;
  c.beginPath();
  c.moveTo(S * 0.5, 0);
  c.lineTo(S * 0.5, S * 0.16);
  c.stroke();
  c.save();
  c.beginPath();
  c.arc(S * 0.5, S * 0.27, S * 0.12, 0, 7);
  c.clip();
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 11; i++) {
      c.fillStyle = ['#fffbe8', '#b9a8d8', '#ffd9ec', '#8f8ac0', '#ffe9a8'][(i * 7 + j * 3) % 5];
      c.fillRect(S * 0.37 + i * S * 0.025, S * 0.145 + j * S * 0.029, S * 0.022, S * 0.026);
    }
  c.restore();
  for (const [x, lean, h] of [[0.32, -0.2, 0.3], [0.52, 0.14, 0.36], [0.7, -0.1, 0.28]]) {
    c.save();
    c.translate(S * x, S);
    c.rotate(lean);
    c.fillStyle = '#5a2038';
    c.strokeStyle = '#5a2038';
    c.lineWidth = 9;
    c.lineCap = 'round';
    c.beginPath();
    c.ellipse(0, -S * 0.1, S * 0.07, S * 0.15, 0, 0, 7);
    c.arc(0, -S * h, S * 0.055, 0, 7);
    c.fill();
    for (const d of [-1, 1]) {
      c.beginPath();
      c.moveTo(0, -S * h * 0.62);
      c.lineTo(d * S * 0.1, -S * (h + (d > 0 ? 0.06 : -0.04)));
      c.stroke();
    }
    c.beginPath();
    c.moveTo(-S * 0.045, -S * (h + 0.04));
    c.lineTo(S * 0.01, -S * (h + 0.17));
    c.lineTo(S * 0.05, -S * (h + 0.04));
    c.fill();
    c.restore();
  }
  curtain(0, 0, '#3a5ac0', '#e8ecff');
  // 2: the cake is waiting on the sill
  light(S, 0, '#ffa63c', '#ffd98a');
  for (let i = 0; i < 9; i++) {
    const [w, y] = [S * (0.2 - i * 0.019), S * (0.9 - i * 0.075)];
    c.fillStyle = '#9a5420';
    c.beginPath();
    c.ellipse(S * 1.5, y, w, S * 0.047, 0, 0, 7);
    c.fill();
    c.strokeStyle = '#fff3dc';
    c.lineWidth = 3;
    c.beginPath();
    for (let k = 0; k <= 12; k++) c.lineTo(S * 1.5 - w * 0.9 + (k / 12) * w * 1.8, y + (k % 2 ? 6 : -5));
    c.stroke();
  }
  for (const [x, y, d] of [[1.42, 0.44, -1], [1.57, 0.56, 1], [1.39, 0.68, -1], [1.5, 0.27, 1]]) {
    c.strokeStyle = '#6a3a1a';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(S * x, S * y);
    c.lineTo(S * (x + d * 0.05), S * (y - 0.13));
    c.stroke();
    c.fillStyle = '#d3202c';
    c.fillRect(S * (x + d * 0.05), S * (y - 0.13), d * 26, 18);
    c.fillStyle = '#fff6e6';
    c.fillRect(S * (x + d * 0.05) + d * 7, S * (y - 0.13), d * 5, 18);
    c.fillRect(S * (x + d * 0.05), S * (y - 0.13) + 7, d * 26, 5);
  }
  curtain(S, 0, '#a83a78', '#ffe6c8');
  // 3: the cat on the sill, watching the snow
  light(0, S, '#ffb550', '#ffe9ae');
  curtain(0, S, '#d9862e', '#fff0d0');
  c.fillStyle = '#4a1f12';
  c.beginPath();
  c.ellipse(S * 0.52, S * 1.83, S * 0.15, S * 0.2, 0, 0, 7);
  c.ellipse(S * 0.5, S * 1.58, S * 0.1, S * 0.09, 0, 0, 7);
  c.fill();
  for (const d of [-1, 1]) {
    c.beginPath();
    c.moveTo(S * (0.5 + d * 0.095), S * 1.57);
    c.lineTo(S * (0.5 + d * 0.085), S * 1.44);
    c.lineTo(S * (0.5 + d * 0.02), S * 1.51);
    c.fill();
    c.fillStyle = '#ffe27a';
    c.beginPath();
    c.arc(S * (0.5 + d * 0.04), S * 1.575, 5, 0, 7);
    c.fill();
    c.fillStyle = '#4a1f12';
  }
  c.lineWidth = 11;
  c.strokeStyle = '#4a1f12';
  c.beginPath();
  c.moveTo(S * 0.64, S * 1.95);
  c.quadraticCurveTo(S * 0.82, S * 1.94, S * 0.78, S * 1.78);
  c.stroke();
  // 4: a small one
  light(S, S, '#ffad44', '#ffe49a');
  c.fillStyle = '#8a3a1c';
  c.fillRect(S * 1.36, S * 1.68, S * 0.2, S * 0.2);
  c.lineWidth = 8;
  c.strokeStyle = '#8a3a1c';
  c.beginPath();
  c.arc(S * 1.59, S * 1.77, S * 0.06, -1.5, 1.5);
  c.stroke();
  c.fillStyle = 'rgba(255,246,214,0.6)';
  for (let i = 0; i < 3; i++) {
    c.beginPath();
    c.ellipse(S * (1.42 + i * 0.05), S * (1.58 - i * 0.07), 7, 20, 0.3, 0, 7);
    c.fill();
  }
  c.fillStyle = '#7a3014';
  c.fillRect(S, S * 1.88, S, S * 0.12);
}

const wins = new WeakMap<Mats, THREE.MeshBasicMaterial>();
/** Light behind glass. */
export function windowMat(mats: Mats): THREE.MeshBasicMaterial {
  let m = wins.get(mats);
  if (!m) {
    m = new THREE.MeshBasicMaterial({ map: canvasTex(512, 512, (c, w) => drawWindows(c, w)), color: new THREE.Color(1.5, 1.35, 1.2) });
    m.name = 'window';
    wins.set(mats, m);
  }
  return m;
}

/** A piece of glass that shows window number `n` (0–3). `round` = a porthole. */
export function glassPane(w: number, h: number, n: number, round = false): THREE.BufferGeometry {
  const g = round ? new THREE.CircleGeometry(w / 2, 22) : new THREE.PlaneGeometry(w, h);
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * 0.96 + 0.02 + (n % 2)) / 2, (uv.getY(i) * 0.96 + 0.02 + (n < 2 ? 1 : 0)) / 2);
  return g;
}

const SIGNS: [string, 1 | -1 | 0][] = [
  ['NÆSTE ÅR: LIGE UD', 1],
  ['KAKAO (snart)', -1],
  ['KRANSEKAGE', 1],
  ['BØRGE – må klappes', -1],
  ['FESTHUSET', 0],
  ['STØV STØVLERNE AF', 0],
  ['KUN FISK OVER 30 cm', 0],
  ['BRUG BRILLER!', 0],
];
const boards = new WeakMap<Mats, THREE.MeshStandardMaterial>();
/** Painted boards: all the signs of the forest share one picture. */
function signMat(mats: Mats): THREE.MeshStandardMaterial {
  let m = boards.get(mats);
  if (!m) {
    const rowH = 100;
    const map = canvasTex(640, rowH * SIGNS.length, (c, w) => {
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      SIGNS.forEach(([text], i) => {
        const y = i * rowH;
        c.fillStyle = ['#7a5236', '#86593a', '#6f4a31', '#805638'][i % 4];
        c.fillRect(0, y, w, rowH);
        for (let k = 0; k < 16; k++) {
          c.strokeStyle = k % 2 ? 'rgba(40,20,8,0.28)' : 'rgba(255,220,170,0.12)';
          c.lineWidth = 1 + (k % 3);
          c.beginPath();
          const yy = y + ((k * 37) % rowH);
          c.moveTo(0, yy);
          c.bezierCurveTo(w * 0.3, yy + 9, w * 0.6, yy - 9, w, yy + 4);
          c.stroke();
        }
        let size = 70;
        // (700 and 500 are the weights that are ready when a game starts, see main.ts)
        do c.font = `700 ${(size -= 2)}px ${FONT_FUN}`;
        while (c.measureText(text).width > w * 0.8);
        c.fillStyle = 'rgba(30,12,4,0.55)';
        c.fillText(text, w / 2 + 3, y + rowH / 2 + 6);
        c.fillStyle = '#fff1d2';
        c.fillText(text, w / 2, y + rowH / 2 + 3);
      });
    });
    m = mats.dress(new THREE.MeshStandardMaterial({ map, roughness: 0.8 }), { snow: 0.7, rimK: 0.1 });
    m.name = 'signs';
    boards.set(mats, m);
  }
  return m;
}

/** A board with writing on both sides; an arrow if the sign points somewhere. Its middle is the origin. */
export function sign(p: Part, n: number, w: number, pos: V3, rot: V3 = [0, 0, 0]): void {
  const h = w * 0.2;
  const dir = SIGNS[n][1];
  const g = plate((s) => {
    s.moveTo(-w / 2, -h / 2);
    if (dir > 0) s.lineTo(w / 2 - h * 0.45, -h / 2).lineTo(w / 2, 0).lineTo(w / 2 - h * 0.45, h / 2);
    else s.lineTo(w / 2, -h / 2).lineTo(w / 2, h / 2);
    s.lineTo(-w / 2, h / 2);
    if (dir < 0) s.lineTo(-w / 2 - h * 0.45, 0);
    s.lineTo(-w / 2, -h / 2);
  }, 0.09, 0.02);
  const at = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) {
    const u = THREE.MathUtils.clamp(at.getX(i) / w + 0.5, 0.01, 0.99);
    uv.setXY(i, at.getZ(i) < 0 ? 1 - u : u, 1 - (n + THREE.MathUtils.clamp(0.5 - at.getY(i) / h, 0.03, 0.97)) / SIGNS.length);
  }
  p.add(signMat(p.mats), g, '#ffffff', pos, rot);
  if (p.scale > 0.5) p.snow([pos[0], pos[1] + h / 2 - 0.01, pos[2]], w * 0.47, 0.13, 0.12, { rings: 4, seg: 14, square: 4, rot });
}

// ───────────────────────────── snow on a roof ─────────────────────────────

/**
 * A thick quilt of snow over a roof with its ridge along x: `len` = half the
 * ridge, `span` = half the width, from the ridge (y1) down to the eaves (y0).
 */
function roofSnow(len: number, span: number, y1: number, y0: number, thick: number, seed: number, nu = 30, nv = 30): THREE.BufferGeometry {
  const s = new Shape();
  const crowd = (v: number) => Math.sign(v) * (1 - Math.pow(1 - Math.abs(v), 1.7));
  const drop = (q: number) => y1 - ((y1 - y0) * (Math.sqrt(q * q + 0.03) - 0.173)) / 0.842;
  s.patch(
    nu,
    nv,
    (u, v, p) => {
      const a = crowd(u * 2 - 1);
      const q = crowd(v * 2 - 1);
      const x = a * len;
      const e = Math.pow(1 - Math.abs(q) ** 9, 0.5) * Math.pow(Math.max(0, 1 - Math.abs(a) ** 14), 0.5);
      // it creeps down, further in some places than in others
      const creep = 1 + 0.05 * Math.sin(x * 1.3 + seed) + 0.03 * Math.sin(x * 3.1 + seed * 2);
      const z = -q * span * (Math.abs(q) > 0.6 ? 1 + (creep - 1) * sm(Math.abs(q), 0.6, 1) : 1);
      const y = drop(q);
      const slope = (drop(q + 0.02) - drop(q - 0.02)) / (0.04 * span);
      const L = Math.hypot(1, slope);
      const lump = 1 + 0.16 * Math.sin(x * 0.9 + seed) * Math.cos(q * 3.4 + seed) + 0.1 * Math.sin(x * 2.3 + q * 5 + seed);
      const h = thick * (0.82 + 0.34 * Math.abs(q) ** 2) * lump * e;
      p.set(x + Math.sign(a) * 0.16 * thick * e * sm(Math.abs(a), 0.8, 1), y + h / L, z - (h * -slope) / L);
    },
    (_u, _v, c) => c.set(SNOW),
  );
  return s.geometry();
}

/** Icicles along an edge from a to b. */
export function icicles(p: Part, rng: Rng, a: V3, b: V3, n: number, long = 1): void {
  const ice = stuff.gloss(p.mats);
  for (let i = 0; i < n; i++) {
    const t = (i + rng.range(0.1, 0.9)) / n;
    const h = long * (0.25 + 0.95 * Math.pow(Math.abs(Math.sin(t * 9 + 1)) * rng.next(), 1.2));
    const r = 0.05 + h * 0.065;
    p.add(ice, cone(r, h, 6), fade('#eef7ff', '#a9c8ee', 0, 1), [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t - h / 2, a[2] + (b[2] - a[2]) * t], [Math.PI, rng.range(0, 6), 0]);
  }
}

/** A big star with a smaller one on it, about two units wide, and streamers under it. It faces +z. */
function bigStar(p: Part, pos: V3, size: number, streamers = 5): void {
  const paper = stuff.matte(p.mats);
  const foil = stuff.metal(p.mats);
  const o = p.b.base.clone();
  p.b.base.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion(), new THREE.Vector3(size, size, size)));
  // (curled with the back of a knife, as one does)
  for (let i = 0; i < streamers; i++) {
    const [x, long] = [(i - (streamers - 1) / 2) * 0.2, 1.1 + ((i * 7) % 5) * 0.14];
    const line = [...Array(34).keys()].map((k): V3 => [x + Math.cos(k * 0.85 + i) * 0.075, -0.3 - (k / 33) * long, -0.03 + Math.sin(k * 0.85 + i) * 0.05]);
    p.b.add(paper, taper(line, [0.026, 0.026], 4, 44), ['#e8509a', '#ffd23f', '#4a72e0', '#fff3dc', '#35a8b0'][i % 5]);
  }
  p.b.add(foil, plate((q) => star(q, 1), 0.14, 0.04), '#f0bc4a', [0, 0, 0]);
  p.b.add(paper, plate((q) => star(q, 0.56), 0.1, 0.03), '#e8509a', [0, 0, 0.12]);
  p.b.add(foil, ball(0.12, 12, 8), '#fff0c0', [0, 0, 0.2]);
  p.b.base.copy(o);
}

// ───────────────────────────── the cottage ─────────────────────────────

/** One window with frame, shutters and a sill full of snow. It faces +z. */
function windowAt(p: Part, x: number, y: number, z: number, n: number, w = 2.1, h = 2.2): void {
  const wood = stuff.wood(p.mats);
  p.add(windowMat(p.mats), glassPane(w, h, n), '#ffffff', [x, y, z]);
  const frame = '#f1e6d2';
  for (const d of [-1, 1]) {
    p.add(wood, box(0.26, h + 0.5, 0.34, 0.06, 2), frame, [x + d * (w / 2 + 0.08), y, z + 0.06]);
    // shutters with a star cut out
    p.add(wood, box(0.95, h + 0.36, 0.16, 0.05, 2), '#b03c7c', [x + d * (w / 2 + 0.74), y, z + 0.1], [0, -d * 0.16, 0]);
    p.add(wood, box(0.8, 0.12, 0.1, 0.03, 2), '#8a2a60', [x + d * (w / 2 + 0.74), y + h * 0.36, z + 0.2], [0, -d * 0.16, 0]);
    p.add(wood, box(0.8, 0.12, 0.1, 0.03, 2), '#8a2a60', [x + d * (w / 2 + 0.74), y - h * 0.36, z + 0.2], [0, -d * 0.16, 0]);
    p.add(stuff.matte(p.mats), plate((s) => star(s, 0.3), 0.05, 0.01), '#ffe9b8', [x + d * (w / 2 + 0.74), y, z + 0.2], [0, -d * 0.16, 0]);
  }
  p.add(wood, box(w + 0.6, 0.26, 0.36, 0.06, 2), frame, [x, y + h / 2 + 0.1, z + 0.06]);
  p.add(wood, box(0.11, h, 0.12, 0.03, 2), frame, [x, y, z + 0.06]);
  p.add(wood, box(w, 0.11, 0.12, 0.03, 2), frame, [x, y + h * 0.12, z + 0.06]);
  p.add(wood, box(w + 0.7, 0.2, 0.62, 0.06, 2), frame, [x, y - h / 2 - 0.1, z + 0.2]);
  p.snow([x, y - h / 2, z + 0.3], w / 2 + 0.3, 0.36, 0.34, { rings: 5, seg: 16, square: 3.5 });
  p.snow([x, y + h / 2 + 0.22, z + 0.12], w / 2 + 0.26, 0.2, 0.2, { rings: 4, seg: 14, square: 3.5 });
}

export function cottage(ctx: Ctx, h: Hero): void {
  const { mats, rng } = ctx;
  const grove = Grove.of(mats);
  const wood = stuff.wood(mats);
  const stone = stuff.stone(mats);
  const matte = stuff.matte(mats);
  const [X, Z] = [6.7, 4.4];
  if (!ctx.stage && h.y === undefined) {
    // on a hillside the front door decides how high it stands
    const [a, s] = [h.rot ?? 0, h.scale ?? 1];
    h = { ...h, y: ctx.heightAt(h.x + Math.sin(a) * 7 * s, h.z + Math.cos(a) * 7 * s) + 0.1 };
  }
  const p = grove.part(ctx, h);
  if (!ctx.stage) p.add(stone, box(X * 2 + 0.5, 3.4, Z * 2 + 0.5, 0.3, 2), (x, y, z, out) => out.set(Math.sin(x * 2.1 + Math.floor(y * 1.6) * 2) * Math.sin(z * 2.3 + y) > 0 ? '#7d8296' : '#6a7086'), [0, -1.6, 0]);

  // a foundation of field stones
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    const [c, k] = [Math.cos(a), Math.sin(a)];
    const q = 1 / Math.max(Math.abs(c) / (X + 0.1), Math.abs(k) / (Z + 0.1));
    if (k > 0.75 && Math.abs(c * q) < 1.5) continue;
    p.add(stone, pebble(rng, 0.8), rng.pick(['#7d8296', '#8d8f9c', '#6e7487']), [c * q, 0.12, k * q], [0, a * 3, 0], rng.range(0.5, 0.78));
  }
  // the walls, log on log; they cross at the corners
  const tints = ['#b98b62', '#c79a6e', '#a97c56', '#bd8f66', '#b08259'];
  const step = 0.74;
  /** Where the front wall has a hole at this height: window, door, window (from left to right). */
  const holes = (y: number): [number, number][] => {
    const win = y > 1.75 && y < 4.5;
    return [...(win ? [[-5.5, -3.1]] : []), ...(y < 4.7 ? [[-1.3, 1.3]] : []), ...(win ? [[3.1, 5.5]] : [])] as [number, number][];
  };
  for (let i = 0; i < 9; i++) {
    const y = 0.72 + i * step;
    const half = X + 0.85 + (i % 2) * 0.12;
    let from = -half;
    for (const [a, b] of [...holes(y), [half, half]]) {
      p.log([from, y, Z], [a, y, Z], 0.43, tints[(i * 3 + 1) % 5]);
      from = b;
    }
    p.log([-half, y, -Z], [half, y, -Z], 0.43, tints[(i * 2) % 5]);
    for (const s of [-1, 1]) p.log([s * X, y - step / 2, Z + 0.8], [s * X, y - step / 2, -Z - 0.8], 0.43, tints[(i + s + 1) % 5]);
  }
  const top = 7.1;
  const ridge = 12.3;
  for (let i = 0; i < 7; i++) {
    const y = top + i * step - 0.35;
    const w = ((ridge - 0.5 - y) / (ridge - top)) * (Z + 0.75);
    for (const s of [-1, 1]) if (w > 0.4) p.log([s * X, y, w], [s * X, y, -w], 0.43, tints[(i + 2) % 5]);
  }
  // dark inside, or the light would show between the logs
  p.add(matte, box(X * 2 - 0.4, 6.8, Z * 2 - 0.4, 0.1, 2), '#2a1710', [0, 3.6, 0]);

  // the roof: boards underneath, carved barge boards, and the great quilt
  const eave = 6.05;
  const L = Math.hypot(6.3, ridge - eave);
  const tilt = Math.atan2(ridge - eave, 6.3);
  for (const s of [-1, 1]) {
    p.add(wood, box(15.8, 0.28, L + 0.2, 0.08, 2), '#6a4630', [0, (ridge + eave) / 2 + 0.05, s * 3.15], [s * tilt, 0, 0]);
    for (const e of [-1, 1]) {
      p.add(wood, box(0.3, 0.72, L + 1.1, 0.1, 2), '#3a56b0', [e * 7.95, (ridge + eave) / 2 + 0.2, s * 3.02], [s * tilt, 0, 0]);
      p.add(wood, box(0.2, 0.2, L + 0.8, 0.06, 2), '#f1e6d2', [e * 8.06, (ridge + eave) / 2 - 0.02, s * 3.08], [s * tilt, 0, 0]);
    }
  }
  for (const e of [-1, 1]) for (const s of [-1, 1]) p.add(wood, taper([[e * 7.95, 12.3, 0], [e * 7.95, 13.4, -s * 0.8], [e * 7.95, 13.9, -s * 1.5], [e * 7.95, 13.6, -s * 1.85]], [0.24, 0.22, 0.16, 0.08], 8, 10), '#3a56b0');
  p.shape(grove.snow, roofSnow(7.85, 6.75, ridge + 0.12, eave - 0.15, 1.15, 2 + (h.x % 3), 34, 34));
  icicles(p, rng, [-7.6, eave - 0.05, 6.55], [-2.6, eave - 0.05, 6.55], 17, 1.25);
  icicles(p, rng, [2.6, eave - 0.05, 6.55], [7.6, eave - 0.05, 6.55], 17, 1.4);
  icicles(p, rng, [-7.6, eave - 0.05, -6.55], [7.6, eave - 0.05, -6.55], 18, 0.9);

  // the chimney
  p.add(stone, box(1.7, 4.2, 1.6, 0.25, 2), (x, y, z, out) => out.set((Math.floor(y * 2.2) + Math.floor((x + z) * 1.7 + (Math.floor(y * 2.2) % 2) * 0.5)) % 2 ? '#8b7f82' : '#767084'), [3.9, 12.1, -1.3]);
  p.add(stone, box(2.05, 0.4, 1.95, 0.14, 2), '#6a6678', [3.9, 14.15, -1.3]);
  p.snow([3.9, 14.32, -1.3], 1.05, 0.5, 1.0, { square: 3.4, seg: 20 });
  p.add(stone, cyl(0.42, 0.42, 0.6, 12), '#3a3540', [3.9, 14.75, -1.3]);
  p.smoke([3.9, 14.9, -1.3], { rise: 13, size: 5.2, life: 11, n: 15, thick: 0.5 });

  // the door, with a star and streamers, under a little roof of its own
  p.add(wood, box(2.6, 4.7, 0.3, 0.12, 2), '#f1e6d2', [0, 2.65, Z + 0.12]);
  p.add(wood, box(2.05, 4.2, 0.3, 0.1, 2), (x, _y, _z, out) => out.set(Math.abs(((x + 10.03) * 2.4) % 1) < 0.09 ? '#6d1f4c' : '#bc3f82'), [0, 2.45, Z + 0.24]);
  p.add(windowMat(mats), glassPane(0.95, 0.95, 3, true), '#ffffff', [0, 3.55, Z + 0.42]);
  p.add(wood, ring(0.5, 0.09, 22, 8), '#f1e6d2', [0, 3.55, Z + 0.42]);
  p.add(stuff.metal(mats), ball(0.12, 12, 8), '#e8b64a', [0.75, 2.3, Z + 0.46]);
  bigStar(p, [0, 2.25, Z + 0.5], 0.62);
  for (const s of [-1, 1]) {
    p.log([s * 2.0, 0.2, 7.35], [s * 2.0, 5.6, 7.35], 0.2, '#c79a6e');
    p.add(wood, box(0.24, 0.24, 3, 0.06, 2), '#7a5236', [s * 2.0, 5.55, 6.0]);
    for (const e of [0, 1]) p.add(wood, box(0.2, 0.22, 3.2, 0.06, 2), e ? '#3a56b0' : '#6a4630', [s * 1.3, 6.32, 5.9 + e * 1.62], [0, 0, 0]);
    p.add(wood, box(3.05, 0.2, 3.5, 0.07, 2), '#6a4630', [s * 1.28, 6.42, 5.75], [0, 0, -s * 0.62]);
    p.add(wood, box(3.2, 0.5, 0.24, 0.08, 2), '#3a56b0', [s * 1.28, 6.44, 7.55], [0, 0, -s * 0.62]);
  }
  const porch = roofSnow(1.95, 2.85, 7.35, 5.5, 0.62, 5, 14, 22);
  porch.rotateY(Math.PI / 2);
  p.shape(grove.snow, porch, [0, 0, 5.85]);
  icicles(p, rng, [-2.7, 5.45, 7.4], [-2.6, 5.45, 4.6], 6, 0.7);
  icicles(p, rng, [2.7, 5.45, 7.4], [2.6, 5.45, 4.6], 6, 0.7);
  sign(p, 4, 2.9, [0, 5.35, 7.62]);
  p.add(stone, box(3.4, 0.5, 1.5, 0.2, 2), '#8d8f9c', [0, 0.2, 5.9]);
  p.add(stone, box(2.9, 0.34, 1.2, 0.16, 2), '#7d8296', [0, 0.1, 7.1]);
  p.add(stuff.cloth(mats), box(1.9, 0.08, 0.95, 0.03, 2), '#7c5a3a', [0, 0.5, 5.75]);
  lantern(p, [1.35, 4.55, 7.2], 0.7, false);

  windowAt(p, -4.3, 3.15, Z + 0.12, 0);
  windowAt(p, 4.3, 3.15, Z + 0.12, 1);
  // light in the gables, with the biggest star in the forest
  for (const s of [-1, 1]) {
    const e = grove.part(ctx, h);
    e.at([s * (X + 0.46), 0, 0], [0, (s * Math.PI) / 2, 0]);
    e.add(windowMat(mats), glassPane(1.7, 1.7, 2, true), '#ffffff', [0, 8.6, 0]);
    e.add(wood, ring(0.92, 0.17, 26, 8), '#f1e6d2', [0, 8.6, 0.05]);
    e.add(wood, box(0.1, 1.7, 0.1, 0.03, 2), '#f1e6d2', [0, 8.6, 0.04]);
    e.add(wood, box(1.7, 0.1, 0.1, 0.03, 2), '#f1e6d2', [0, 8.6, 0.04]);
    windowAt(e, 0, 3.2, 0.08, s > 0 ? 2 : 0, 1.9, 2.0);
    bigStar(e, [0, 6.35, 0.3], 1.05, 0);
    e.lamp([0, 3.4, 2.4], { power: 0.9 });
    e.lamp([0, 8.6, 1.6], { power: 0.35, halo: 4.5, glow: 0.24, flicker: 0.1 });
  }
  p.at();
  for (const x of [-4.3, 4.3]) p.lamp([x, 3.1, 7.6], { power: 1.35, halo: 7, glow: 0.24, flicker: 0.12 });
  p.lamp([0, 3.4, 8.6], { power: 1.3 });

  // snow against the walls
  for (const [x, z, r, q] of [[-7.6, 0, 3.4, 1.7], [7.6, -1, 3.6, 1.8], [-4.5, -5.6, 3.4, 1.9], [3.5, -5.8, 3.9, 2.2], [-6.2, 5.4, 2.3, 1.1], [6.4, 5.3, 2.5, 1.2]]) p.heap(x, z, r, q);

  // around the house: firewood, a shovel, skis, and the milk that has frozen
  firewood(p, rng, [8.0, 0, 1.0], 4.4, 5, Math.PI / 2);
  p.at([-3.0, 0, 6.6], [0.16, 0.3, 0.12]);
  p.add(wood, cyl(0.075, 0.075, 3.2, 8), '#c79a6e', [0, 2.2, 0]);
  p.add(wood, box(0.6, 0.12, 0.14, 0.05, 2), '#3a56b0', [0, 3.8, 0]);
  p.add(stuff.metal(mats), box(1.05, 1.2, 0.1, 0.05, 2), '#a9b4c8', [0, 0.55, 0.05]);
  p.at([2.45, 0, 5.05], [0, -0.12, 0]);
  for (const s of [0, 1]) p.add(stuff.gloss(mats), taper([[s * 0.35, 0.2, 0], [s * 0.35, 3.6, 0.0], [s * 0.35, 4.4, 0.1], [s * 0.35, 4.75, 0.42]], [0.13, 0.14, 0.12, 0.05], 6, 14), '#3f7fc0');
  p.at();

  flag(ctx, p, [-8.7, 0, 8.4], 12.5);

  if (h.y === undefined || !ctx.stage) {
    solidBox(ctx, h, X + 0.9, Z + 1.2, 13);
    const s = h.scale ?? 1;
    const at = (x: number, z: number) => p.where(x, 0, z);
    for (const [x, z] of [[9.6, 4.2], [-9.4, -3.5]]) {
      const w = at(x, z);
      ctx.spot(w.x, ctx.heightAt(w.x, w.z), w.z);
    }
    const f = at(-8.7, 8.4);
    ctx.solid(f.x, f.z, 0.35 * s, 12);
  }
}

/** Split logs in a neat pile, `w` wide and `rows` high, with snow on top. */
export function firewood(p: Part, rng: Rng, at: V3, w: number, rows: number, turn = 0): void {
  const o = p.b.base.clone();
  p.b.base.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn), new THREE.Vector3(1, 1, 1)));
  const r = 0.24;
  const n = Math.floor(w / (r * 2));
  for (let j = 0; j < rows; j++) {
    for (let i = 0; i < n - (j % 2); i++) {
      const x = -w / 2 + r + i * r * 2 + (j % 2) * r;
      const y = r + j * r * 1.76;
      const d = rng.range(-0.07, 0.07);
      p.log([x, y, -0.62 + d], [x, y, 0.62 + d], r * rng.range(0.88, 1.04), rng.pick(['#e8d6c4', '#c9a98c', '#ffffff', '#b89a80']));
    }
  }
  const top = r + rows * r * 1.76;
  for (const s of [-1, 1]) p.log([s * (w / 2 + 0.08), 0, 0], [s * (w / 2 + 0.12), top + 0.3, 0], 0.09, '#b98b62');
  p.snow([0, top - 0.12, 0], w / 2 + 0.1, 0.62, 0.78, { square: 3.4, seg: 24, rings: 7 });
  p.b.base.copy(o);
}

/** A lantern with a candle. `at` = its foot; hanging or standing. `real` = also lights the snow. */
export function lantern(p: Part, at: V3, size = 1, real = true): void {
  const iron = stuff.metal(p.mats);
  const o = p.b.base.clone();
  p.b.base.multiply(new THREE.Matrix4().compose(new THREE.Vector3(...at), new THREE.Quaternion(), new THREE.Vector3(size, size, size)));
  p.add(iron, box(0.8, 0.12, 0.8, 0.04, 2), '#4a4658', [0, 0.06, 0]);
  for (const x of [-1, 1]) for (const z of [-1, 1]) p.add(iron, box(0.09, 0.95, 0.09, 0.03, 1), '#4a4658', [x * 0.32, 0.56, z * 0.32]);
  p.add(iron, cone(0.66, 0.42, 4), '#4a4658', [0, 1.24, 0], [0, Math.PI / 4, 0]);
  p.add(iron, ring(0.14, 0.035, 14, 6), '#4a4658', [0, 1.55, 0]);
  p.add(stuff.glow(p.mats), box(0.56, 0.86, 0.56, 0.05, 1), fade('#ffb24a', '#e06a1c', 0.1, 1.1), [0, 0.55, 0]);
  if (size > 0.6) p.snow([0, 1.2, 0], 0.62, 0.42, 0.62, { seg: 12, rings: 5, square: 2.8 });
  p.lamp([0, 0.62, 0], { power: real ? 0.8 : 0, halo: 3.8, glow: 0.42, flicker: 0.5 });
  p.b.base.copy(o);
}

// ───────────────────────────── Dannebrog ─────────────────────────────

/** The flag on its pole. It waves by itself. */
function flag(ctx: Ctx, p: Part, at: V3, high: number): void {
  const pole = stuff.gloss(ctx.mats);
  p.add(pole, cyl(0.13, 0.07, high, 12), '#f4f1ea', [at[0], high / 2, at[2]]);
  p.add(stuff.metal(ctx.mats), ball(0.24, 14, 10), '#e8b64a', [at[0], high + 0.2, at[2]]);
  p.snow([at[0], 0, at[2]], 0.9, 0.45);
  const [w, h] = [4.6, 3.48];
  const g = new THREE.PlaneGeometry(w, h, 37, 28);
  g.translate(w / 2 + 0.12, 0, 0);
  const pos = g.attributes.position as THREE.BufferAttribute;
  const col = new Float32Array(pos.count * 3);
  const [red, white] = [new THREE.Color('#d1182b'), new THREE.Color('#fff7ee')];
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i) - 0.12;
    const y = pos.getY(i);
    const c = Math.abs(x - 1.49) < 0.3 || Math.abs(y) < 0.3 ? white : red;
    col.set([c.r, c.g, c.b], i * 3);
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85, side: THREE.DoubleSide });
  const time = { value: 0 };
  m.onBeforeCompile = (s) => {
    s.uniforms.uFlag = time;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uFlag;')
      .replace(
        '#include <beginnormal_vertex>',
        `#include <beginnormal_vertex>
        float fk = clamp(position.x / 4.7, 0.0, 1.0);
        float fa = position.x * 1.75 - uFlag * 4.2 + position.y * 0.45; float fb = position.x * 3.1 - uFlag * 6.1 - position.y * 0.3;
        objectNormal = normalize(vec3(-(cos(fa) * 1.75 * 0.36 + cos(fb) * 3.1 * 0.09) * sqrt(fk), 0.0, 1.0));`,
      )
      .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed.z += (sin(fa) * 0.36 + sin(fb) * 0.09) * sqrt(fk);\ntransformed.y -= fk * fk * 0.55 + 0.1 * sin(uFlag * 1.3) * fk;');
  };
  m.customProgramCacheKey = () => 'dannebrog';
  const f = new THREE.Mesh(g, m);
  p.b.base.decompose(f.position, f.quaternion, f.scale);
  f.position.copy(p.where(at[0], high - h / 2 - 0.35, at[2]));
  ctx.add(f);
  ctx.animate((_dt, t) => {
    time.value = t;
  });
}
