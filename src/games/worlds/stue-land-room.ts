import * as THREE from 'three';
import { ball, cyl, dome, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { canvasTex } from '../kit.ts';
import { FarFireworks, flame } from './fire.ts';
import { fade, pillow, type Hero } from './kit.ts';
import { flagArt } from './stue-land-bits.ts';
import { corkMan, goggles, hands, inside, mirrors, standing, year } from './fest.ts';
import { block, curvy, fit, lot, plump, sheet, type Room, type Spot } from './stue-land-kit.ts';
import { WALL, WINDOWS, moonDir } from './stue-land-plan.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The room itself: four walls with panels and wallpaper, three tall windows
//  with the New Year's night behind them, a door ajar, and the furniture along
//  the walls. Nobody gets this far, so it's all built to be looked at from a
//  distance – and mostly from below.
// ─────────────────────────────────────────────────────────────────────────────

const PANEL = 31; // so high goes the panelling
const CREAM = '#cfc4ae';
const HALF = Math.PI / 2;
const sm = THREE.MathUtils.smoothstep;
const { clamp } = THREE.MathUtils;

/** The wall's own light: warm by the lamp and the fire, and it gets darker up under the ceiling. */
function mood(color: string, k = 1): (x: number, y: number, z: number, out: THREE.Color) => void {
  const base = new THREE.Color(color);
  return (_x, y, _z, out) => {
    const v = (1 - 0.55 * sm(y, 26, WALL.top)) * (0.72 + 0.28 * sm(y, 0, 9)) * k;
    out.copy(base).multiplyScalar(v);
  };
}

type Hole = [x0: number, x1: number, y0: number, y1: number];

/** One wall: `s` stands in its middle and looks into the room. */
function wall(s: Spot, paper: THREE.Material, x0: number, x1: number, holes: Hole[]): void {
  const { m } = s.room;
  const cuts = [x0, x1, ...holes.flatMap((h) => [h[0], h[1]])].sort((a, b) => a - b);
  for (let i = 0; i + 1 < cuts.length; i++) {
    const [a, b] = [cuts[i], cuts[i + 1]];
    if (b - a < 0.1) continue;
    const mid = (a + b) / 2;
    const hole = holes.find((h) => mid > h[0] && mid < h[1]);
    const parts: [number, number][] = hole ? [[0, hole[2]], [hole[3], WALL.top]] : [[0, WALL.top]];
    for (const [lo, hi] of parts) {
      if (hi - lo < 0.5) continue;
      const up = Math.max(lo, PANEL);
      if (hi > up) {
        const [nx, ny] = [Math.max(1, Math.round((b - a) / 9)), Math.max(1, Math.round((hi - up) / 8))];
        const g = new THREE.PlaneGeometry(b - a, hi - up, nx, ny);
        const p = g.attributes.position as THREE.BufferAttribute;
        const uv = g.attributes.uv as THREE.BufferAttribute;
        for (let k = 0; k < p.count; k++) uv.setXY(k, (p.getX(k) + mid) / 22, (p.getY(k) + (hi + up) / 2) / 22);
        s.add(paper, g, mood('#ffffff'), [mid, (hi + up) / 2, 0]);
      }
      if (lo < PANEL) panels(s, a, b, lo, Math.min(hi, PANEL));
    }
  }
  // skirting board, the rail on top of the panels, and stucco under the ceiling
  const doors = holes.filter((h) => h[2] < 1).sort((a, b) => a[0] - b[0]);
  let from = x0;
  for (const h of [...doors, [x1, x1, 0, 0] as Hole]) {
    const w = h[0] - from;
    if (w > 1) {
      const c = from + w / 2;
      s.add(m.plaster, block(w, 5, 1.6, 0.3), mood(CREAM), [c, 2.5, 0.8]);
      s.add(m.plaster, block(w, 1, 2.2, 0.45), mood(CREAM), [c, 5.2, 1]);
      s.add(m.plaster, block(w, 1.3, 2.6, 0.5), mood(CREAM, 1.05), [c, PANEL + 0.4, 1.2]);
      s.add(m.plaster, block(w, 0.9, 1.6, 0.3), mood(CREAM), [c, PANEL - 1.2, 0.7]);
    }
    from = h[1];
  }
  const W = x1 - x0;
  const c = (x0 + x1) / 2;
  s.add(m.plaster, block(W, 2, 2, 0.8), mood('#b9ad98'), [c, WALL.top - 7, 1]);
  s.add(m.plaster, block(W, 3.4, 4, 1.4), mood('#b9ad98'), [c, WALL.top - 3.6, 1.6]);
  s.add(m.plaster, block(W, 2, 7, 0.8), mood('#b9ad98'), [c, WALL.top - 1, 3]);
}

/** Painted panelling from a to b. */
function panels(s: Spot, a: number, b: number, lo: number, hi: number): void {
  const { m } = s.room;
  const n = Math.max(1, Math.round((b - a) / 17));
  const w = (b - a) / n;
  const y0 = Math.max(lo, 5);
  const h = hi - y0;
  for (let i = 0; i < n; i++) {
    const x = a + (i + 0.5) * w;
    s.add(m.plaster, new THREE.PlaneGeometry(w, h, 2, 3), mood(CREAM, 0.8), [x, y0 + h / 2, 0.02]);
    if (w < 5 || h < 6) continue;
    s.add(m.plaster, block(2.6, h, 0.9, 0.25), mood(CREAM), [x - w / 2 + 1.3, y0 + h / 2, 0.45]);
    s.add(m.plaster, block(2.6, h, 0.9, 0.25), mood(CREAM), [x + w / 2 - 1.3, y0 + h / 2, 0.45]);
    s.add(m.plaster, block(w - 5, 3, 0.9, 0.25), mood(CREAM), [x, y0 + 1.5, 0.45]);
    s.add(m.plaster, block(w - 5, 3, 0.9, 0.25), mood(CREAM), [x, hi - 1.5, 0.45]);
    s.add(m.plaster, block(w - 8.4, h - 9, 0.8, 0.7), mood(CREAM, 1.04), [x, y0 + h / 2, 0.35]);
  }
}

/** Deep green paper with twigs and small gold stars. */
function wallpaper(): THREE.Material {
  const map = canvasTex(512, 512, (c, w, h) => {
    c.fillStyle = '#28443f';
    c.fillRect(0, 0, w, h);
    const twig = (x: number, y: number, flip: number) => {
      c.save();
      c.translate(x, y);
      c.scale(flip, 1);
      c.strokeStyle = '#4c7067';
      c.lineWidth = 5;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo(-18, 118);
      c.bezierCurveTo(30, 60, -40, 10, 14, -108);
      c.stroke();
      for (let i = 0; i < 11; i++) {
        const t = i / 10;
        const [px, py] = [-18 + 34 * Math.sin(t * 3.4) - t * 8, 110 - t * 214];
        for (const k of [-1, 1]) {
          c.fillStyle = (i + (k > 0 ? 1 : 0)) % 3 ? '#41655c' : '#5b8074';
          c.beginPath();
          c.ellipse(px + k * 25, py - 12, 23 - t * 7, 8.5 - t * 2, k * -0.7, 0, Math.PI * 2);
          c.fill();
        }
      }
      for (const [bx, by] of [[34, 34], [-38, -26], [30, -66]]) {
        c.fillStyle = '#b98f45';
        c.beginPath();
        c.arc(bx, by, 7, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
    };
    for (const [x, y, f] of [[128, 128, 1], [384, 128, -1], [0, 384, -1], [256, 384, 1], [512, 384, -1]] as const) twig(x, y, f);
    c.fillStyle = '#a07d3e';
    for (const [x, y] of [[256, 128], [0, 128], [512, 128], [128, 384], [384, 384]]) {
      for (let i = 0; i < 4; i++) {
        c.beginPath();
        c.ellipse(x, y, 13, 2.6, (i * Math.PI) / 4, 0, Math.PI * 2);
        c.fill();
      }
    }
  }, { repeat: [1, 1] });
  map.anisotropy = 4;
  const m = new THREE.MeshStandardMaterial({ map, vertexColors: true, roughness: 0.92 });
  m.name = 'wallpaper';
  return m;
}

/** The hero 'room': the shell with windows, door and night. */
export function shell(room: Room, shut = false): { night: FarFireworks; tick: (dt: number, t: number) => void } {
  const { m } = room;
  const paper = wallpaper();
  const n = room.zone('north', true).at([0, 0, WALL.n]);
  const e = room.zone('east', true).at([WALL.e, 0, 0], [0, -HALF, 0]);
  const s = room.zone('south', true).at([0, 0, WALL.s], [0, Math.PI, 0]);
  const w = room.zone('west', true).at([WALL.w, 0, 0], [0, HALF, 0]);
  const { hw, y0, y1 } = WINDOWS;
  wall(n, paper, WALL.w, WALL.e, WINDOWS.x.map((x): Hole => [x - hw, x + hw, y0, y1]));
  wall(e, paper, WALL.n, WALL.s, []);
  wall(s, paper, -WALL.e, -WALL.w, [[-6, 20, 0, 64]]);
  wall(w, paper, -WALL.s, -WALL.n, []);
  // the ceiling, with a rosette in the middle
  const top = room.zone('south', true).at([0, WALL.top, 0], [HALF, 0, 0]);
  const [cw, cd] = [WALL.e - WALL.w, WALL.s - WALL.n];
  top.add(m.plaster, new THREE.PlaneGeometry(cw, cd, 12, 12), (x, y, _z, out) => out.set('#6f6659').multiplyScalar(0.75 - 0.35 * sm(Math.max(Math.abs(x) / cw, Math.abs(y) / cd) * 2, 0.5, 1)), [(WALL.e + WALL.w) / 2, (WALL.s + WALL.n) / 2, 0]);
  for (const [r, t] of [[15, 1.3], [11, 0.9], [4, 1.6]] as const) top.add(m.plaster, ring(r, t, 40, 6), '#85796a', [0, 0, 0.4]);
  for (let i = 0; i < 12; i++) top.add(m.plaster, ball(2.4, 10, 6), '#85796a', [Math.sin((i / 12) * Math.PI * 2) * 7.6, Math.cos((i / 12) * Math.PI * 2) * 7.6, 0], [0, 0, (-i / 12) * Math.PI * 2], [0.7, 1.35, 0.35]);

  WINDOWS.x.forEach((x, i) => casement(n.at([x, 0, 0]), i));
  drapes(n);
  door(s.at([7, 0, 0]), shut ? 0 : 0.72);
  const night = outside(room);
  pictures(room);
  mouseDoor(w.at([-46, 0, 0]));
  return night;
}

// ───────────────────────────── windows ─────────────────────────────

let frost: THREE.Material | null = null;
/** Ice flowers creep in from the corners of the panes. */
function frostGlass(): THREE.Material {
  if (frost) return frost;
  const map = canvasTex(512, 1024, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.lineCap = 'round';
    const fern = (x: number, y: number, a: number, len: number, d: number) => {
      const [ex, ey] = [x + Math.cos(a) * len, y + Math.sin(a) * len];
      c.strokeStyle = `rgba(215,232,255,${0.2 + d * 0.13})`;
      c.lineWidth = 0.8 + d * 0.9;
      c.beginPath();
      c.moveTo(x, y);
      c.lineTo(ex, ey);
      c.stroke();
      if (d <= 0) return;
      for (let i = 1; i <= 5; i++) for (const k of [-1, 1]) fern(x + (ex - x) * (i / 6), y + (ey - y) * (i / 6), a + k * 0.75, len * 0.5 * (1.05 - i / 7), d - 1);
    };
    for (let px = 0; px < 2; px++)
      for (const [y0, y1] of [[0, 0.34], [0.34, 1]]) {
        const [x0, x1] = [px * w * 0.5 + 10, (px + 1) * w * 0.5 - 10];
        const [ya, yb] = [y0 * h + 10, y1 * h - 10];
        for (const [x, y, a] of [[x0, yb, -0.9], [x1, yb, -2.2], [(x0 + x1) / 2, yb, -1.5], [x0, ya, 0.8], [x1, ya, 2.3]]) {
          const g = c.createRadialGradient(x, y, 0, x, y, 120);
          g.addColorStop(0, 'rgba(205,225,255,0.5)');
          g.addColorStop(1, 'rgba(205,225,255,0)');
          c.save();
          c.beginPath();
          c.rect(x0, ya, x1 - x0, yb - ya);
          c.clip();
          c.fillStyle = g;
          c.fillRect(x - 130, y - 130, 260, 260);
          for (let i = 0; i < 4; i++) fern(x + (Math.random() - 0.5) * 26, y, a + (Math.random() - 0.5) * 1.5, 60 + Math.random() * 62, 2);
          c.restore();
        }
      }
  });
  frost = new THREE.MeshBasicMaterial({ map, vertexColors: true, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, fog: false });
  frost.name = 'glow';
  return frost;
}

/** A Danish window: four panes around a cross, like the flag. */
function casement(s: Spot, i: number): void {
  const { m } = s.room;
  const { hw, y0, y1 } = WINDOWS;
  const H = y1 - y0;
  const mid = (y0 + y1) / 2;
  const W = '#d8d0c0';
  // the wall is thick: a deep niche around the window
  for (const k of [-1, 1]) {
    s.add(m.plaster, block(1.4, H, 9, 0.2), W, [k * (hw + 0.4), mid, -4.2]);
    s.add(m.plaster, block(4.4, H + 6, 2, 0.6), W, [k * (hw + 2.2), mid + 1, 1]);
    s.add(m.plaster, block(1.6, H - 2, 1.8, 0.4), W, [k * (hw - 0.8), mid, -6]);
  }
  s.add(m.plaster, block(hw * 2, 1.4, 9, 0.2), W, [0, y1 + 0.4, -4.2]);
  s.add(m.plaster, block(hw * 2 + 10, 4, 2.6, 0.8), W, [0, y1 + 3.4, 1.2]);
  s.add(m.plaster, block(hw * 2 + 12, 1.6, 4, 0.6), W, [0, y1 + 6, 1.8]);
  s.add(m.plaster, block(hw * 2 + 8, 1.8, 13, 0.7), '#e2dbcc', [0, y0 - 0.9, -1.4]);
  s.add(m.plaster, block(hw * 2, 1.6, 1.8, 0.4), W, [0, y1 - 0.8, -6]);
  s.add(m.plaster, block(hw * 2, 1.6, 1.8, 0.4), W, [0, y0 + 0.8, -6]);
  // the cross
  const bar = y0 + H * 0.66;
  s.add(m.plaster, block(2.2, H, 2.2, 0.5), W, [0, mid, -6]);
  s.add(m.plaster, block(hw * 2, 2.2, 2.2, 0.5), W, [0, bar, -6]);
  for (const k of [-1, 1]) {
    s.add(m.gold, block(0.5, 2.6, 0.9, 0.2), '#c9973f', [k * 1.2, y0 + H * 0.3, -4.8]);
    s.add(m.gold, block(0.5, 1.6, 0.9, 0.2), '#c9973f', [k * 1.2, y0 + H * 0.82, -4.8]);
  }
  s.add(frostGlass(), new THREE.PlaneGeometry(hw * 2 - 2, H - 2), '#5f7fb5', [0, mid, -6.6]);
  // a radiator below
  for (let k = 0; k < 13; k++) s.add(m.plaster, block(1.7, 13.6, 3, 0.8), fade('#8f8778', '#c9bfac', 1, 12), [-13.2 + k * 2.2, 9.4, 3]);
  s.add(m.metal, cyl(0.5, 0.5, 30, 8), '#a89b86', [0, 3.6, 3], [0, 0, HALF]);
  if (i === 0) {
    // the guest of honour has found the best seat for the fireworks
    corkMan(standing(s.at([-6.5, y0, -0.6], [0, 0.3, 0], 0.92)), '#b8367a', 1);
    pot(s.at([7, y0, -3]), '#8c5a9e');
  } else if (i === 1) {
    mirrorLamp(s.at([0, y0 + 32, -2.5]));
    for (const x of [-9, -3, 3, 9]) stick(s.at([x, y0, -2]), 5 + (x > 4 ? 0.8 : x < -4 ? -1.2 : 0));
  } else {
    pot(s.at([-7.5, y0, -3]), '#d8cfe6');
    pot(s.at([-1.5, y0, -2.5]), '#c85a72');
    // cards with good wishes for the new year
    for (const [k, [paper, ink]] of ([['#2b3f94', '#ffd56a'], ['#e6dcc4', '#b8367a'], ['#b8367a', '#fff0d2']] as const).entries()) {
      const c = s.at([5 + k * 2.9, y0 + 2.5, -2 - k * 0.5], [-0.12, 0.5 - k * 0.4, 0]);
      c.add(m.matte, block(3.6, 5, 0.16, 0.05), paper);
      c.print(3.4, 4.8, (q, w, h) => {
        q.fillStyle = paper;
        q.fillRect(0, 0, w, h);
        q.strokeStyle = q.fillStyle = ink;
        q.lineWidth = w * 0.035;
        for (let i = 0; i < 14; i++) {
          const a = (i / 14) * Math.PI * 2;
          const l = w * (i % 2 ? 0.26 : 0.36);
          q.beginPath();
          q.moveTo(w / 2 + Math.cos(a) * w * 0.1, h * 0.34 + Math.sin(a) * w * 0.1);
          q.lineTo(w / 2 + Math.cos(a) * l, h * 0.34 + Math.sin(a) * l);
          q.stroke();
        }
        fit(q, 'GODT\nNYTÅR', w / 2, h * 0.79, w * 0.8, h * 0.3);
      }, { px: 26, pos: [0, 0, 0.09] });
    }
  }
}

/** A candle in a small brass stick, lit. */
export function stick(s: Spot, h: number, power = 2.4): void {
  const { m } = s.room;
  s.add(m.gold, turned([[1.5, 0], [1.6, 0.3], [0.5, 0.8], [0.42, 1.5], [0.85, 1.7], [0.85, 2], [0, 2]], 14), '#d9a441');
  s.add(m.wax, cyl(0.46, 0.44, h, 12), fade('#e8d3a4', '#fff0cc', 2, 2 + h), [0, 1.9 + h / 2, 0]);
  const p = s.out(0, 1.9 + h, 0);
  s.room.glows.flame(p, 1.9, power);
  s.room.glows.add(s.out(0, 2.8 + h, 0), 11, '#ff9b45', 0.5, 1);
}

/** Hyacinths: they smell of the darkest week of the year. */
function pot(s: Spot, color: string): void {
  const { m } = s.room;
  s.add(m.gloss, turned([[0, 0], [1.7, 0], [2.3, 3], [2.5, 3.1], [2.4, 3.5], [0, 3.3]], 16), '#c9c2b2');
  for (let i = 0; i < 6; i++) s.add(m.matte, ball(1, 8, 6), '#3e6a3c', [Math.cos(i * 1.05) * 0.9, 5, Math.sin(i * 1.05) * 0.9], [Math.sin(i * 1.05) * 0.3, 0, -Math.cos(i * 1.05) * 0.3], [0.4, 2.6, 0.22]);
  for (let i = 0; i < 34; i++) {
    const [a, y] = [i * 2.4, 6 + (i / 34) * 4.6];
    const r = 1.15 * Math.sqrt(1 - ((i / 34) * 0.85) ** 2);
    s.add(m.matte, ball(0.5, 6, 4), new THREE.Color(color).offsetHSL(0, 0, lot(i) * 0.08 - 0.04), [Math.cos(a) * r, y, Math.sin(a) * r]);
  }
}

/** A small mirror ball in the window, on a string: every rocket outside is in here a hundred times. */
function mirrorLamp(s: Spot): void {
  const { m, mirror, glows } = s.room;
  s.add(m.gloss, ball(5.3, 26, 18), '#1d2036');
  s.add(mirror, mirrors(5.5, 18), '#dfe3f0');
  s.add(m.gold, cyl(1, 1.2, 1, 14), '#d9a441', [0, 5.7, 0]);
  s.add(m.matte, cyl(0.08, 0.08, 22, 5), '#d8cfc0', [0, 17, 0]);
  // some of the mirrors have caught a lamp
  const n = new THREE.Vector3();
  for (let i = 0; i < 16; i++) {
    const [a, b] = [0.5 + lot(i + 3) * 2, (lot(i + 40) - 0.5) * 2.4];
    n.set(Math.sin(a) * Math.sin(b), Math.cos(a), Math.sin(a) * Math.cos(b)).multiplyScalar(5.6);
    glows.add(s.out(n.x, n.y, n.z), 5, ['#ffd58a', '#ff9ad0', '#9ac8ff', '#ffffff'][i % 4], 0.8, 2);
  }
  glows.add(s.out(0, 0, 2), 40, '#c9b0ff', 0.2);
}

/** Heavy curtains between the windows. */
function drapes(n: Spot): void {
  const { m } = n.room;
  const { hw, x, y1 } = WINDOWS;
  const xs = [x[0] - hw - 4.5, (x[0] + x[1]) / 2, (x[1] + x[2]) / 2, x[2] + hw + 4.5];
  xs.forEach((cx, i) => {
    const w = i === 0 || i === 3 ? 13 : 9.5;
    const top = y1 + 9;
    const g = sheet(44, 16, (u, v) => {
      // tied together at a third of the height
      const tie = Math.exp(-(((v - 0.36) * 5.2) ** 2));
      const wide = w * (1 - 0.42 * tie);
      const fold = Math.sin(u * 27 + Math.sin(v * 3 + i) * 0.5) * (1.25 - 0.45 * tie) + Math.sin(u * 11 + i) * 0.5;
      return [(u - 0.5) * wide, 0.6 + v * (top - 0.6), 6.4 + fold - tie * 0.8];
    });
    n.add(m.drape, g, fade('#3d1546', '#6a2868', 0, 70), [cx, 0, 0]);
    n.add(m.gold, ring(w * 0.31, 0.45, 20, 8), '#c9973f', [cx, top * 0.36, 6.2], [HALF, 0, 0], [1, 0.62, 1]);
  });
  const L = xs[3] - xs[0] + 26;
  n.add(m.gold, cyl(0.9, 0.9, L, 12), '#b98a3a', [(xs[0] + xs[3]) / 2, y1 + 9.6, 6.4], [0, 0, HALF]);
  for (const k of [-1, 1]) n.add(m.gold, ball(2, 16, 12), '#c9973f', [(xs[0] + xs[3]) / 2 + (k * L) / 2, y1 + 9.6, 6.4]);
}

/** What's outside: a sleeping town in the snow, and all its rockets. */
function outside(room: Room): { night: FarFireworks; tick: (dt: number, t: number) => void } {
  const { ctx } = room;
  const W = 3800;
  const H = 1500;
  const map = canvasTex(2048, 1024, (c, w, h) => {
    // (y = 0 … h is 1420 … −80 units high)
    const at = (y: number) => ((1420 - y) / H) * h;
    const sky = c.createLinearGradient(0, 0, 0, h);
    sky.addColorStop(0, '#070d24');
    sky.addColorStop(0.55, '#14224e');
    sky.addColorStop(0.8, '#2f4078');
    sky.addColorStop(0.93, '#5a5f8e');
    c.fillStyle = sky;
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 520; i++) {
      const r = Math.random();
      c.fillStyle = `rgba(${225 + r * 30},${232 + r * 20},255,${0.25 + Math.random() * 0.75})`;
      const s = 0.8 + Math.random() ** 4 * 2.4;
      c.fillRect(Math.random() * w, Math.random() * h * 0.8, s, s);
    }
    const house = (x: number, wd: number, top: number, tone: string, snow: string, seed: number) => {
      const y = at(top);
      const roof = wd * (0.3 + lot(seed) * 0.25);
      c.fillStyle = tone;
      c.fillRect(x, y, wd, h - y);
      c.fillStyle = snow;
      c.beginPath();
      c.moveTo(x - 4, y + 2);
      c.lineTo(x + wd * 0.18, y - roof);
      c.lineTo(x + wd * 0.82, y - roof);
      c.lineTo(x + wd + 4, y + 2);
      c.fill();
      c.fillStyle = 'rgba(20,28,66,0.45)';
      c.fillRect(x - 4, y, wd + 8, 3);
      // a chimney with a white cap
      c.fillStyle = tone;
      const cx = x + wd * (0.25 + lot(seed + 5) * 0.4);
      c.fillRect(cx, y - roof - 14, 9, 18);
      c.fillStyle = snow;
      c.fillRect(cx - 1.5, y - roof - 17, 12, 4);
      const nx = Math.floor(wd / 15);
      for (let i = 0; i < nx; i++)
        for (let j = 0; j < 6; j++) {
          const q = lot(seed * 31 + i * 7 + j * 3);
          if (y + 12 + j * 20 > h) break;
          c.fillStyle = q > 0.55 ? (q > 0.8 ? '#ffd58a' : '#f2a551') : 'rgba(8,12,34,0.75)';
          c.fillRect(x + 7 + i * 15, y + 11 + j * 20, 7, 10);
        }
    };
    for (let i = 0; i < 24; i++) house(i * 90 - 30 + lot(i) * 30, 70 + lot(i + 50) * 44, 150 + lot(i + 9) * 70, '#232f60', '#7484bd', i);
    // the church
    const sp = w * 0.63;
    c.fillStyle = '#1d2853';
    c.fillRect(sp - 17, at(250), 34, 300);
    c.beginPath();
    c.moveTo(sp - 21, at(250));
    c.lineTo(sp, at(470));
    c.lineTo(sp + 21, at(250));
    c.fill();
    c.strokeStyle = '#8b9bd2';
    c.lineWidth = 3;
    c.beginPath();
    c.moveTo(sp - 21, at(250));
    c.lineTo(sp, at(470));
    c.stroke();
    c.fillStyle = '#ffe2a0';
    c.beginPath();
    c.arc(sp, at(222), 8, 0, Math.PI * 2);
    c.fill();
    for (let i = 0; i < 20; i++) house(i * 108 - 40 + lot(i + 20) * 34, 84 + lot(i + 70) * 40, 70 + lot(i + 33) * 60, '#141d42', '#98a7dc', i + 40);
  });
  const far = new THREE.Mesh(new THREE.PlaneGeometry(W, H), new THREE.MeshBasicMaterial({ map, fog: false, toneMapped: false, color: '#c4ccec' }));
  far.position.set(150, 1420 - H / 2, -1300);
  far.name = 'town';
  far.userData.noShadow = true;
  ctx.add(far);
  // the full moon, exactly where its light comes from
  const dir = moonDir();
  const disc = new THREE.Mesh(
    new THREE.PlaneGeometry(420, 420),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.xy / 210.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vQ;
        float spot(vec2 c, float r) { return (1.0 - smoothstep(r * 0.6, r, length(vQ * 5.6 - c))); }
        void main() {
          float r = length(vQ);
          float d = (1.0 - smoothstep(0.172, 0.182, r));
          float seas = spot(vec2(-0.35, 0.3), 0.42) * 0.3 + spot(vec2(0.25, 0.42), 0.3) * 0.25 + spot(vec2(0.1, -0.1), 0.36) * 0.2 + spot(vec2(-0.25, -0.5), 0.26) * 0.2;
          vec3 c = vec3(1.0, 0.97, 0.86) * (1.9 - seas * 2.2) * d;
          c += vec3(0.5, 0.65, 1.0) * (pow(max(0.0, 1.0 - r), 3.0) * 0.42 + pow(max(0.0, 1.0 - r), 14.0) * 0.8) * (1.0 - d);
          gl_FragColor = vec4(c, 1.0);
        }`,
    }),
  );
  disc.position.copy(dir).multiplyScalar(1500);
  disc.lookAt(0, 0, 0);
  disc.name = 'moon';
  disc.userData.noShadow = true;
  ctx.add(disc);

  // snow, falling past the panes
  const N = 420;
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(N * 4);
  for (let i = 0; i < N; i++) p.set([-34 + lot(i) * 134, lot(i + 900) * 90, WALL.n - 12 - lot(i + 300) * 70, lot(i + 600)], i * 4);
  const ib = new THREE.InterleavedBuffer(p, 4);
  g.setAttribute('position', new THREE.InterleavedBufferAttribute(ib, 3, 0));
  g.setAttribute('seed', new THREE.InterleavedBufferAttribute(ib, 1, 3));
  const time = { value: 0 };
  const snow = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: time },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime; varying float vA;
        void main() {
          vec3 q = position;
          q.y = mod(q.y - uTime * (5.0 + seed * 5.0), 90.0) + 6.0;
          q.x += sin(uTime * (0.6 + seed) + seed * 40.0) * 2.5;
          vec4 mv = viewMatrix * vec4(q, 1.0);
          gl_PointSize = clamp((0.7 + seed) * 520.0 / -mv.z, 1.5, 9.0);
          vA = 0.55 + 0.45 * seed;
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5); if (r > 0.5) discard; gl_FragColor = vec4(vec3(0.74, 0.83, 1.0), (1.0 - smoothstep(0.15, 0.5, r)) * vA * 0.8); }',
    }),
  );
  // (the snow and the rockets move in their shaders: this is where they can be)
  g.boundingSphere = new THREE.Sphere(new THREE.Vector3(33, 50, WALL.n - 47), 96);
  snow.name = 'snow';
  snow.userData.noShadow = true;
  ctx.add(snow);

  const night = new FarFireworks(new THREE.Vector3(260, 520, -1150), new THREE.Vector3(900, 150, 40), 210, 8);
  night.rate = 0.75;
  night.points.name = 'rockets';
  night.points.geometry.boundingSphere = new THREE.Sphere(new THREE.Vector3(260, 480, -1150), 800);
  night.points.frustumCulled = true;
  ctx.add(night.points);
  return {
    night,
    tick(dt, t) {
      time.value = t;
      night.update(dt);
    },
  };
}

// ───────────────────────────── the door ─────────────────────────────

/** Somebody has left the door to the hall ajar. `s` = the middle of the doorway. */
function door(s: Spot, ajar: number): void {
  const { m } = s.room;
  const W = '#d5ccba';
  for (const k of [-1, 1]) {
    s.add(m.plaster, block(4, 67, 2.4, 0.7), W, [k * 15, 33.5, 1.1]);
    s.add(m.plaster, block(1.2, 64, 8, 0.2), W, [k * 13.4, 32, -4]);
  }
  s.add(m.plaster, block(36, 4.6, 3, 0.8), W, [0, 66.3, 1.3]);
  s.add(m.plaster, block(39, 1.6, 4.4, 0.6), W, [0, 69.2, 1.9]);
  // the hall behind it: warm light, coats on their pegs and far too many shoes
  const g = m.glow;
  const h = s.at([0, 0, -34]);
  h.add(g, new THREE.PlaneGeometry(90, 76, 6, 6), (x, y, _z, out) => out.setRGB(1.25, 0.74, 0.32).multiplyScalar(0.28 + 1.05 * Math.exp(-(((x - 4) / 26) ** 2) - ((y - 46) / 26) ** 2)), [0, 38, 0]);
  h.add(g, new THREE.PlaneGeometry(90, 34, 6, 3).rotateX(-HALF), (_x, _y, z, out) => out.setRGB(0.95, 0.5, 0.2).multiplyScalar(0.16 + z * 0.014), [0, 0.02, 17]);
  h.add(g, block(66, 2, 1.4, 0.4), '#4a2a12', [0, 44, 1.2]);
  for (const [i, c] of ['#3a2a3c', '#5e2222', '#263a4a', '#4a3a1c', '#2d3b28'].entries()) {
    const x = -20 + i * 10;
    h.add(g, turned([[0, 0], [4.8, 0], [5.2, 4], [4.6, 20], [2.6, 28], [0.6, 30]], 12), fade(c, '#8a5a34', -6, 40), [x, 13, 3], [0, i, 0], [1, 1, 0.5]);
  }
  for (let i = 0; i < 9; i++) h.add(g, ball(1, 10, 8), ['#2a1a12', '#5a2018', '#1d2c3a', '#3a2a14'][i % 4], [-18 + i * 4.6, 1.6, 12 + lot(i) * 6], [0, lot(i + 3) * 2, 0], [1.5, 1.7, 3.6]);
  // the door leaf, hinged on the right (seen from inside)
  const l = s.at([13, 0, 0.5], [0, ajar, 0]);
  l.add(m.plaster, block(25.4, 63, 1.7, 0.35), W, [-12.7, 32, 0]);
  for (const f of [-1, 1])
    for (const [x, y, w, hh] of [[-18.6, 14, 9, 21], [-6.8, 14, 9, 21], [-18.6, 45, 9, 31], [-6.8, 45, 9, 31]] as const) {
      l.add(m.plaster, block(w, hh, 0.5, 0.2), '#beb4a0', [x, y, f * 0.86]);
      l.add(m.plaster, block(w - 2.4, hh - 2.4, 0.9, 0.42), W, [x, y, f * 0.9]);
    }
  for (const f of [-1, 1]) {
    l.add(m.gold, ball(1.3, 16, 12), '#d9a441', [-23.4, 30, f * 3]);
    l.add(m.gold, cyl(0.4, 0.4, 2.4, 10), '#d9a441', [-23.4, 30, f * 1.6], [HALF, 0, 0]);
    l.add(m.gold, block(2, 6, 0.3, 0.1), '#c9973f', [-23.4, 29, f * 1]);
  }
  l.print(13, 8.6, (c, w, h2) => {
    c.fillStyle = '#f2e6c4';
    c.fillRect(0, 0, w, h2);
    c.strokeStyle = '#b3242c';
    c.lineWidth = 8;
    c.strokeRect(8, 8, w - 16, h2 - 16);
    c.fillStyle = '#b3242c';
    fit(c, 'SHH!', w / 2, h2 * 0.37, w * 0.7, h2 * 0.46);
    c.fillStyle = '#3a2a20';
    fit(c, 'Misser sover', w / 2, h2 * 0.74, w * 0.8, h2 * 0.24, 600);
  }, { px: 26, pos: [-12.6, 40, 1.45], rot: [0, 0, 0.05] });
  l.add(m.gold, ring(2, 0.12, 14, 5), '#c9973f', [-12.6, 45.4, 1.3]);
}

/** Behind the skirting board lives a family with a letter box of its own. */
function mouseDoor(s: Spot): void {
  const { m } = s.room;
  s.add(m.matte, plate((q) => {
    q.moveTo(-1.6, 0);
    q.lineTo(1.6, 0);
    q.lineTo(1.6, 2);
    q.absarc(0, 2, 1.6, 0, Math.PI, false);
  }, 0.2, 0.05), '#0c0705', [0, 0.1, 1.62]);
  s.add(m.wood, block(2, 1.4, 1, 0.2), '#c4242e', [3.4, 2.4, 2]);
}

// ───────────────────────────── things on the walls ─────────────────────────────

export function frame(s: Spot, w: number, h: number, gold = '#b98a3a'): void {
  const { m } = s.room;
  for (const k of [-1, 1]) {
    s.add(m.gold, block(w + 5, 2.6, 2, 0.8), gold, [0, (k * (h + 2.6)) / 2, 1]);
    s.add(m.gold, block(2.6, h, 2, 0.8), gold, [(k * (w + 2.6)) / 2, 0, 1]);
  }
}

function pictures(room: Room): void {
  // the family's ancestor on the wall behind the sofa: Misser the First
  const p = room.zone('north', true).at([-62, 60, WALL.n + 0.6]);
  frame(p, 24, 30);
  p.print(24, 30, (c, w, h) => {
    const g = c.createRadialGradient(w / 2, h * 0.4, 10, w / 2, h * 0.5, h * 0.7);
    g.addColorStop(0, '#6e4a26');
    g.addColorStop(1, '#1d120a');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    const e = (x: number, y: number, rx: number, ry: number, col: string, a = 0) => {
      c.fillStyle = col;
      c.beginPath();
      c.ellipse(x * w, y * h, rx * w, ry * h, a, 0, Math.PI * 2);
      c.fill();
    };
    e(0.5, 0.98, 0.42, 0.28, '#5a1620');
    e(0.5, 0.74, 0.32, 0.075, '#f1e8d4');
    e(0.5, 0.71, 0.27, 0.055, '#d9cdb2');
    for (const k of [-1, 1]) e(0.5 + k * 0.19, 0.29, 0.085, 0.13, '#c9762b', k * 0.35);
    e(0.5, 0.48, 0.27, 0.2, '#d9832f');
    for (const k of [-1, 1]) {
      e(0.5 + k * 0.09, 0.57, 0.1, 0.065, '#f0d3a4');
      e(0.5 + k * 0.115, 0.45, 0.062, 0.05, '#b9d05a');
      e(0.5 + k * 0.115, 0.45, 0.018, 0.045, '#120a06');
    }
    e(0.5, 0.53, 0.03, 0.017, '#c96a5a');
    c.strokeStyle = '#8f4a18';
    c.lineWidth = w * 0.022;
    for (const k of [-1, 0, 1]) {
      c.beginPath();
      c.moveTo((0.5 + k * 0.08) * w, h * 0.3);
      c.lineTo((0.5 + k * 0.05) * w, h * 0.38);
      c.stroke();
    }
  }, { px: 9 });
  // a string of flags for whoever has a birthday on the last day of the year
  const f = room.zone('south', true).at([-6, 0, WALL.s - 2.4], [0, Math.PI, 0]);
  for (let i = 0; i < 17; i++) {
    const u = i / 16;
    const { geo, mat } = room.prints.plate(5.2, 3.9, flagArt, 20, 'flag', 2);
    f.add(mat, geo, '#ffffff', [-44 + u * 88, 80 - Math.sin(u * Math.PI) * 8 - 2, 0], [0, (lot(i) - 0.5) * 0.5, (0.5 - u) * 0.5]);
  }
  // the night's results so far: a paper chain over the east wall
  const e = room.zone('east', true).at([WALL.e, 0, 0], [0, -HALF, 0]);
  chain(e, -92, 78, -36, 74, 12);
  chain(e, 36, 74, 92, 78, 12);
  const w = room.zone('west', true).at([WALL.w, 0, 0], [0, HALF, 0]);
  chain(w, -92, 78, -30, 76, 13);
}

/** A chain of paper rings, hanging in an arc. */
function chain(s: Spot, x0: number, y0: number, x1: number, y1: number, sag: number): void {
  const n = Math.round(Math.abs(x1 - x0) / 2.3);
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const y = y0 + (y1 - y0) * t - Math.sin(t * Math.PI) * sag;
    s.add(s.room.m.matte, new THREE.CylinderGeometry(1.75, 1.75, 1.1, 12, 1, true), ['#b8367a', '#d9b04a', '#2f4aa0', '#d9d0bd'][i % 4], [x0 + (x1 - x0) * t, y, 2.6], i % 2 ? [HALF, 0, 0] : [0.4, 0, HALF]);
  }
}

// ───────────────────────────── fireplace ─────────────────────────────

export function fireplace(room: Room, h: Hero): void {
  const { m, ctx } = room;
  const s = room.zone('east', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const W = '#cfc5b3';
  const hot = (x: number, y: number, z: number, out: THREE.Color) => {
    // the bricks glow with the fire in front of them
    const k = Math.exp(-((x / 13) ** 2) - ((y - 5) / 13) ** 2);
    out.setRGB(0.1 + k * 0.75, 0.035 + k * 0.2, 0.02 + k * 0.04);
    void z;
  };
  // chimney breast, pillars, lintel and shelf
  s.add(m.plaster, block(68, WALL.top - 46, 12, 0.8), mood('#8d8674'), [0, 46 + (WALL.top - 46) / 2, 6]);
  for (const k of [-1, 1]) {
    s.add(m.plaster, block(13, 42, 15, 0.8), W, [k * 26, 21, 7.5]);
    s.add(m.plaster, block(15, 5, 17, 0.8), W, [k * 26, 2.5, 8]);
    s.add(m.plaster, block(15, 3, 17, 0.8), W, [k * 26, 39.5, 8]);
    for (let i = -2; i <= 2; i++) s.add(m.plaster, cyl(0.75, 0.75, 31, 8), W, [k * 26 + i * 2.2, 21.5, 15]);
  }
  s.add(m.plaster, block(66, 11, 15, 0.8), W, [0, 40.5, 7.5]);
  s.add(m.plaster, block(76, 2.6, 21, 0.9), '#dbd2c0', [0, 47.4, 9.5]);
  s.add(m.plaster, block(70, 1.6, 18, 0.6), W, [0, 45.4, 8.5]);
  // stucco: a swag of leaves over the fire
  for (let i = -9; i <= 9; i++) s.add(m.plaster, ball(1.5, 8, 6), '#dbd2c0', [i * 1.75, 40.4 + (i * i) * 0.034, 15], [0, 0, i * 0.12], [0.75, 1.2, 0.5]);
  // the firebox, built of bricks
  for (let j = 0; j < 15; j++)
    for (let i = -4; i <= 4; i++) {
      const x = i * 4.7 + (j % 2 ? 2.3 : 0);
      if (Math.abs(x) > 19.5) continue;
      s.add(m.stone, block(4.4, 2.1, 1.4, 0.3), hot, [x, 1.6 + j * 2.35, -7 + lot(i * 9 + j) * 0.3]);
    }
  for (const k of [-1, 1]) for (let j = 0; j < 15; j++) for (let i = 0; i < 4; i++) s.add(m.stone, block(1.4, 2.1, 4.8, 0.3), hot, [k * 19.4, 1.6 + j * 2.35, -4.4 + i * 5.1 + (j % 2 ? 1.6 : 0)]);
  s.add(m.stone, new THREE.PlaneGeometry(42, 22).rotateX(HALF), '#0a0403', [0, 35.6, 3]);
  s.add(m.stone, block(82, 1.8, 30, 0.7), '#55504c', [0, 0.9, 15]);
  for (let i = -4; i <= 4; i++) s.add(m.stone, block(8.6, 0.5, 27, 0.2), ['#5f5a55', '#524d49', '#68625c'][(i + 9) % 3], [i * 9, 1.9, 15]);
  // logs on an iron grate, and what's left of the others
  for (const [x, y, z, r, a] of [[-5, 5.4, 2.6, 2.2, 0.16], [5, 5.2, 0.4, 2.4, -0.2], [0.5, 9, 1.4, 2.1, 0.5], [-1, 5, 5.6, 1.8, -0.1]] as const) {
    s.add(m.stone, cyl(r, r * 0.92, 21, 30), (_x, py, _z, out) => out.setRGB(0.07, 0.03, 0.018).lerp(new THREE.Color(0.9, 0.2, 0.03), sm(4.4 - py, -1.2, 1.4)), [x, y, z], [0, a, HALF]);
  }
  for (let i = -3; i <= 3; i++) s.add(m.metal, block(0.7, 0.7, 11, 0.2), '#2a2a2e', [i * 3.6, 3, 2.6]);
  for (const k of [-1, 1]) s.add(m.metal, turned(curvy([[1.2, 0], [0.6, 1], [0.5, 7], [1, 8], [1.1, 9.4], [0, 10]]), 28), '#6a5a3a', [k * 15, 1.8, 9]);
  s.add(m.glow, new THREE.PlaneGeometry(32, 13, 8, 4).rotateX(-HALF), (x, _y, z, out) => out.setRGB(2.4, 0.5, 0.06).multiplyScalar(0.25 + 0.75 * (0.5 + 0.5 * Math.sin(x * 2.1 + z * 3)) * Math.exp(-((x / 13) ** 2))), [0, 2.3, 2.5]);
  const flames: THREE.Mesh[] = [];
  for (const [w, hh, x, z, p] of [[27, 27, 0, 1, 1.7], [15, 19, -6.5, 3.4, 2.1], [14, 17, 7, 3.8, 2.1], [9, 11, 1, 6.4, 2.2]] as const) {
    const f = flame(w, hh, { power: p });
    f.position.copy(s.out(x, 3.6, z));
    flames.push(f);
    ctx.add(f);
  }
  room.glows.add(s.out(0, 12, 13), 92, '#ff6a1c', 0.52, 1);

  // on the shelf: candles, a clock that's always a little slow, and the mirror
  for (const [x, hh] of [[-32, 8], [-28.6, 5.6], [28.6, 7], [32, 4.4]] as const) stick(s.at([x, 48.7, 10]), hh);
  s.add(m.varnish, block(11, 12, 6, 2.2), '#5a2f18', [15, 54.6, 9]);
  s.add(m.varnish, dome(5.5, HALF, 20, 8), '#5a2f18', [15, 60, 9], [0, 0, 0], [1, 0.6, 0.55]);
  s.add(m.gold, ring(3.9, 0.4, 24, 8), '#d9a441', [15, 56.4, 12.1]);
  s.add(m.matte, cyl(3.7, 3.7, 0.3, 24), '#efe6cf', [15, 56.4, 12], [HALF, 0, 0]);
  s.add(m.matte, block(0.4, 2.3, 0.2, 0.05), '#1a1410', [15.6, 57.3, 12.3], [0, 0, -0.55]);
  s.add(m.matte, block(0.3, 3.2, 0.2, 0.05), '#1a1410', [13.6, 55.7, 12.3], [0, 0, 2.05]);
  const mir = s.at([0, 69, 12.2]);
  frame(mir, 40, 26);
  mir.add(m.metal, new THREE.PlaneGeometry(40, 26, 4, 4), fade('#44586e', '#26303f', -13, 13), [0, 0, 0.3]);
  // the year in gold – and safety goggles on a hook each for Mum and Dad, for the cat, and for the robot
  year(standing(s.at([-7.5, 48.7, 12.6], [0, 0.06, 0])), 8.4, '#e0b040');
  const specs: [name: string, color: string, w: number][] = [['MOR', '#b8367a', 8.4], ['FAR', '#2f4aa0', 8.8], ['MISSER', '#c9782a', 6.4], ['KURT', '#2a8592', 8.4]];
  specs.forEach(([name, c, w], i) => {
    const k = s.at([-18.6 + i * 12.4, 44.4, 18.7], [0, 0, (lot(i + 4) - 0.5) * 0.14]);
    k.add(m.gold, taper([[0, 0.9, -0.3], [0, 0, 0], [0, -0.7, 0.5], [0, -0.3, 1]], [0.17, 0.15], 6, 10), '#c9973f');
    // the elastic band hangs on the hook, the goggles hang in the band
    for (const q of [-1, 1]) k.add(m.cloth, taper([[0, -0.3, 0.5], [q * w * 0.24, -1.7, 0.4], [q * w * 0.5, -4, 0.1]], [0.26, 0.26], 6, 10), c, [0, 0, 0], [0, 0, 0], [1, 1, 0.5]);
    goggles(inside(standing(k), [0, -4.4, 0.4], [-0.1, 0, 0]), w, c, i === 3);
    // (the cat's have holes for the ears)
    if (i === 2) for (const q of [-1, 1]) k.add(m.gloss, ring(0.7, 0.16, 16, 6), c, [q * w * 0.27, -1.9, 0.5]);
    k.print(5.6, 2, (q, W, H) => {
      q.fillStyle = '#efe4cc';
      q.fillRect(0, 0, W, H);
      q.fillStyle = c;
      fit(q, name, W / 2, H / 2, W * 0.86, H * 0.86);
    }, { px: 22, pos: [0, -8.4, 0.5], rot: [-0.06, 0, (lot(i + 14) - 0.5) * 0.12] });
    k.add(m.matte, cyl(0.05, 0.05, 1.6, 4), '#d8cfc0', [0, -6.8, 0.45]);
  });

  // by the hearth: firewood, tools, and a bowl with a name on it
  const f = room.zone('hearth');
  basket(f.at([73, 0, 27], [0, 0.3, 0]));
  const bowl = f.at([60, 0, -15], [0, -1.2, 0]);
  bowl.add(m.gloss, turned([[0, 0.2], [4.2, 0.2], [4.6, 0], [5, 0.4], [4.2, 3], [3.9, 3.1], [3.4, 1.2], [0, 1]], 30), fade('#8d2430', '#c4343f', 0, 3));
  bowl.add(m.matte, cyl(3.4, 3.4, 0.4, 20), '#7a4a2a', [0, 1.5, 0]);
  bowl.print(6, 1.7, (c, w, hh) => {
    c.fillStyle = '#c4343f';
    c.fillRect(0, 0, w, hh);
    c.fillStyle = '#fff3dc';
    fit(c, 'MISSER', w / 2, hh / 2, w * 0.94, hh * 0.9);
  }, { px: 26, pos: [0, 1.55, 0], rot: [-0.2, 0, 0], seg: 8, bend: (x) => Math.sqrt(Math.max(0, 4.72 ** 2 - x * x)) });
  fishbone(bowl.at([7.5, 0, 2.6], [0, 0.7, 0]));
  const tools = f.at([76, 0, -28]);
  tools.add(m.metal, turned([[4, 0], [4.2, 0.6], [1, 1.4], [0.5, 2], [0.5, 25], [1.2, 26], [0, 27]], 14), '#3a332b');
  for (const [i, l] of [21, 20, 22].entries()) {
    const a = i * 2.1;
    tools.add(m.metal, cyl(0.34, 0.34, l, 8), '#4a4036', [Math.cos(a) * 2.1, 3 + l / 2, Math.sin(a) * 2.1]);
    tools.add(m.gold, ball(0.9, 10, 8), '#c9973f', [Math.cos(a) * 2.1, 3 + l, Math.sin(a) * 2.1]);
    tools.add(m.metal, block(i === 1 ? 4 : 1.6, i === 1 ? 4.4 : 3, 0.6, 0.2), '#3a332b', [Math.cos(a) * 2.1, 3.4, Math.sin(a) * 2.1], [0, a, 0]);
  }
}

/** The tail of a fish. */
const taperTail = (): THREE.BufferGeometry =>
  plate((q) => {
    q.moveTo(-0.7, 0);
    q.quadraticCurveTo(-0.5, 2, -2, 4.2);
    q.quadraticCurveTo(0, 3.2, 0, 3.2);
    q.quadraticCurveTo(0, 3.2, 2, 4.2);
    q.quadraticCurveTo(0.5, 2, 0.7, 0);
  }, 0.5, 0.1);

function fishbone(s: Spot): void {
  const { m } = s.room;
  const B = '#e6ddc4';
  s.add(m.matte, cyl(0.16, 0.16, 5.4, 6), B, [0, 0.4, 0], [0, 0, HALF]);
  for (let i = 0; i < 5; i++) s.add(m.matte, cyl(0.11, 0.11, 2.6 - i * 0.36, 5), B, [-1.4 + i * 0.85, 0.4, 0], [HALF, 0, 0.18]);
  s.add(m.matte, ball(1.05, 10, 8), B, [-3, 0.6, 0], [0, 0, 0], [1.1, 0.75, 0.55]);
  s.add(m.matte, taperTail(), B, [2.4, 0.4, 0], [HALF, 0, -HALF], 0.36);
}

function basket(s: Spot): void {
  const { m } = s.room;
  for (let j = 0; j < 8; j++) for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2 + (j % 2) * 0.14;
    const r = 8.6 + j * 0.28;
    s.add(m.wood, ball(1, 7, 5), j % 2 ? '#8a5c30' : '#a87440', [Math.cos(a) * r, 0.9 + j * 1.35, Math.sin(a) * r * 0.8], [0, -a, 0], [0.42, 0.72, 1.35]);
  }
  s.add(m.wood, ring(11, 0.7, 30, 7), '#9a683a', [0, 11.6, 0], [HALF, 0, 0], [1, 0.8, 1]);
  for (let i = 0; i < 9; i++) {
    const [a, r] = [i * 2.4, 2 + (i % 3) * 2.2];
    const l = 13 + lot(i) * 4;
    s.add(m.wood, cyl(1.9, 1.7, l, 9), (_x, y, _z, out) => out.set(y > 7 + l * 0.8 ? '#d3a878' : '#5b3b22'), [Math.cos(a) * r, 6 + l / 2 - 1, Math.sin(a) * r * 0.8], [Math.sin(a) * 0.2, 0, -Math.cos(a) * 0.2]);
  }
  s.room.bulk.push({ x: s.out(0, 0, 0).x, z: s.out(0, 0, 0).z, hx: 9, hz: 7, rot: 0, y0: 0, y1: 14 });
}

// ───────────────────────────── furniture along the walls ─────────────────────────────

/** The bench and the television. Returns the place of the picture. */
export function tvBench(room: Room, h: Hero): { at: THREE.Vector3; turn: number } {
  const { m } = room;
  const s = room.zone('south', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  s.add(m.varnish, block(66, 11, 16, 0.6), fade('#3d2212', '#5e3719', 2, 14), [0, 8.5, 9]);
  s.add(m.varnish, block(68, 1.4, 17.4, 0.5), '#6d4120', [0, 14.6, 9]);
  for (const x of [-22, 0, 22]) {
    s.add(m.varnish, block(20.6, 8.6, 0.8, 0.3), '#6a3f20', [x, 8.6, 17]);
    s.add(m.gold, ball(0.7, 10, 8), '#c9973f', [x + 8, 9, 17.7]);
  }
  for (const x of [-30, 30]) for (const z of [3, 15]) s.add(m.varnish, cyl(0.7, 1.1, 3.4, 10), '#3d2212', [x, 1.7, z]);
  s.add(m.gloss, block(56, 33, 1.8, 0.6), '#0a0a0d', [0, 34.4, 7]);
  s.add(m.gloss, block(20, 0.8, 8, 0.3), '#0a0a0d', [0, 15.7, 8]);
  s.add(m.gloss, block(4, 3, 1.4, 0.3), '#0a0a0d', [0, 17.2, 7]);
  // on top of it all: somebody's party hat
  s.add(m.gloss, turned([[2.6, 0], [0.1, 6.4]], 18), (_x, y, _z, out) => out.set(Math.sin(y * 3.4) > 0 ? '#d8a52f' : '#7a3fa0'), [21, 50.8, 7], [0, 0, -0.16]);
  s.add(m.cloth, ball(0.8, 10, 8), '#efe6d2', [22, 57.2, 7]);
  room.bulk.push({ x: h.x, z: h.z - 9, hx: 33, hz: 8, rot: 0, y0: 0, y1: 15 });
  return { at: s.out(0, 34.4, 8.05), turn: h.rot ?? 0 };
}

const SPINES = ['#7a2430', '#2a4a5e', '#8a6a34', '#2f5a48', '#5a3a62', '#9a4a2a', '#b7a684', '#3a3f58', '#6a5a2a'];

export function bookcase(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('south', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const [W, H, D] = [44, 74, 11];
  const wood = fade('#2c170b', '#4c2b15', 0, 60);
  for (const x of [-W / 2, 0, W / 2]) s.add(m.varnish, block(1.8, H, D, 0.4), wood, [x, H / 2, D / 2]);
  s.add(m.varnish, block(W + 5, 2.4, D + 3, 0.8), wood, [0, H + 1, D / 2]);
  s.add(m.varnish, block(W, H, 0.8, 0.2), '#1d0f07', [0, H / 2, 0.4]);
  s.add(m.varnish, block(W + 3, 5, D + 1, 0.8), wood, [0, 2.5, D / 2]);
  let n = 0;
  for (let j = 0; j < 5; j++) {
    const y = 6 + j * 13.6;
    s.add(m.varnish, block(W, 1.4, D - 0.6, 0.3), wood, [0, y, D / 2]);
    for (const k of [-1, 1]) {
      let x = k < 0 ? -W / 2 + 1.4 : 1.4;
      const end = x + W / 2 - 3;
      while (x < end) {
        n++;
        const w = 1.2 + lot(n) * 1.7;
        // now and then something other than books
        if (lot(n + 500) < 0.05 && end - x > 7) {
          s.add(m.gold, turned([[1.7, 0], [1.7, 0.6], [0.5, 1.2], [0.5, 2.6], [1.9, 5], [2.2, 7.4], [1.9, 7.4], [0, 4]], 14), '#c9973f', [x + 3, y + 0.7, D / 2 + 1]);
          x += 6.5;
          continue;
        }
        if (x + w > end) break;
        const hh = 8 + lot(n * 3) * 3.6;
        const lean = lot(n + 77) < 0.08 ? 0.16 : 0;
        s.add(m.cloth, block(w * 0.94, hh, 6.6, 0.25), SPINES[Math.floor(lot(n * 7) * SPINES.length)], [x + w / 2 + lean * 5, y + 0.7 + hh / 2, D / 2 + 1], [0, 0, -lean]);
        if (lot(n * 5) > 0.5) s.add(m.gold, block(w * 0.96, 0.5, 6.7, 0.1), '#b98f45', [x + w / 2 + lean * 5, y + 0.7 + hh * 0.8, D / 2 + 1], [0, 0, -lean]);
        x += w + lean * 14;
      }
    }
  }
  // fairy lights along the top
  for (let i = 0; i < 13; i++) {
    const p: V3 = [-W / 2 + (i / 12) * W, H - 1 - Math.abs(Math.sin(i * 1.05)) * 3, D + 1.4];
    s.add(m.glow, ball(0.5, 6, 5), '#ffd08a', p);
    room.glows.add(s.out(...p), 6, '#ffa94d', 0.55, 2);
  }
  room.bulk.push({ x: h.x, z: h.z - 5, hx: 22, hz: 6, rot: 0, y0: 0, y1: 70 });
}

/** A grandfather clock from Bornholm, wound up and right. */
export function clock(room: Room, h: Hero): (t: number) => void {
  const { m, ctx } = room;
  const s = room.zone('south', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const A = fade('#3b1d0d', '#7a4420', 0, 50);
  s.add(m.varnish, block(17, 16, 11, 0.8), A, [0, 8, 6]);
  s.add(m.varnish, block(12.4, 34, 8.6, 0.7), A, [0, 32, 5.4]);
  s.add(m.varnish, block(15, 2, 10.4, 0.7), A, [0, 16.6, 5.8]);
  s.add(m.varnish, block(15, 2, 10.4, 0.7), A, [0, 49, 5.8]);
  s.add(m.varnish, block(17, 16.5, 10, 1.6), A, [0, 58, 5.8]);
  s.add(m.varnish, dome(8.5, HALF, 24, 8), A, [0, 66, 5.8], [0, 0, 0], [1, 0.55, 0.6]);
  for (const x of [-7, 0, 7]) s.add(m.gold, ball(1.1, 12, 8), '#c9973f', [x, x ? 68 : 72, 6]);
  s.add(m.matte, block(7.6, 24, 0.3, 0.1), '#120905', [0, 32, 9.8]);
  s.add(m.gold, ring(6.5, 0.5, 30, 8), '#d9a441', [0, 58, 11]);
  s.print(12.6, 12.6, (c, w, hh) => {
    c.fillStyle = '#efe4c8';
    c.beginPath();
    c.arc(w / 2, hh / 2, w / 2, 0, Math.PI * 2);
    c.fill();
    c.fillStyle = '#2a1a10';
    c.save();
    c.translate(w / 2, hh / 2);
    ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((t, i) => {
      c.save();
      c.rotate((i / 12) * Math.PI * 2);
      fit(c, t, 0, -w * 0.39, w * 0.17, w * 0.13);
      c.restore();
    });
    const hand = (a: number, l: number, b: number) => {
      c.save();
      c.rotate(a);
      c.beginPath();
      c.moveTo(-b, 6);
      c.lineTo(0, -l);
      c.lineTo(b, 6);
      c.fill();
      c.restore();
    };
    const [hour, minute] = hands();
    hand(hour, w * 0.22, 6);
    hand(minute, w * 0.33, 4.5);
    c.restore();
  }, { px: 20, pos: [0, 58, 11.1] });
  // the pendulum swings on its own
  const p = room.thing((q) => {
    q.add(m.gold, cyl(0.22, 0.22, 17, 6), '#c9973f', [0, -8.5, 0]);
    q.add(m.gold, cyl(2.7, 2.7, 0.6, 24), '#d9a441', [0, -17.5, 0], [HALF, 0, 0]);
  });
  p.children[0].userData.noCast = true;
  p.position.copy(s.out(0, 42.5, 10.2));
  p.rotation.y = h.rot ?? 0;
  ctx.add(p);
  room.bulk.push({ x: h.x, z: h.z - 6, hx: 8, hz: 6, rot: 0, y0: 0, y1: 70 });
  return (t) => {
    p.rotation.z = Math.sin(t * 2.6) * 0.16;
  };
}

/** An old upright piano; its keys catch the moonlight. */
export function piano(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('east', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const B = fade('#120b08', '#2b1a12', 0, 40);
  s.add(m.varnish, block(50, 42, 10, 0.8), B, [0, 21, 6]);
  s.add(m.varnish, block(53, 1.8, 13, 0.6), B, [0, 42.6, 6.5]);
  s.add(m.varnish, block(50, 3, 20, 0.7), B, [0, 21.6, 15]);
  for (const k of [-1, 1]) {
    s.add(m.varnish, block(3.4, 6, 14, 0.8), B, [k * 23.4, 25, 17]);
    s.add(m.varnish, turned([[1.6, 0], [1.1, 1.4], [1.8, 5], [1, 10], [1.9, 16], [2, 20]], 14), B, [k * 22, 0, 22]);
    stick(s.at([k * 20, 43.4, 8]), 6 + k);
  }
  s.add(m.gloss, block(43, 1.2, 9, 0.2), '#e6dfcf', [0, 23.7, 19]);
  for (let i = 0; i < 36; i++) s.add(m.gloss, block(0.06, 0.1, 9.05, 0.01), '#4a4238', [-21 + i * 1.2, 24.32, 19]);
  for (let i = 0; i < 35; i++) if ([0, 1, 3, 4, 5].includes(i % 7)) s.add(m.gloss, block(0.72, 1, 5.4, 0.2), '#0b0908', [-19.8 + i * 1.2, 24.7, 17.3]);
  s.print(13, 9, (c, w, hh) => {
    c.fillStyle = '#f0e8d4';
    c.fillRect(0, 0, w, hh);
    c.fillStyle = '#2a2018';
    fit(c, 'Vær velkommen, Herrens Kat', w / 2, hh * 0.13, w * 0.84, hh * 0.12);
    c.strokeStyle = '#6a5a48';
    c.lineWidth = 1;
    for (let r = 0; r < 4; r++) {
      for (let k = 0; k < 5; k++) {
        c.beginPath();
        c.moveTo(w * 0.06, hh * (0.28 + r * 0.18) + k * 4);
        c.lineTo(w * 0.94, hh * (0.28 + r * 0.18) + k * 4);
        c.stroke();
      }
      for (let k = 0; k < 13; k++) {
        c.beginPath();
        c.ellipse(w * (0.1 + k * 0.064), hh * (0.28 + r * 0.18) + lot(k + r * 20) * 17, 3.4, 2.6, -0.4, 0, Math.PI * 2);
        c.fill();
      }
    }
  }, { px: 18, pos: [2, 33, 12], rot: [-0.18, 0, 0] });
  // the stool in front of it
  const st = room.zone('east', true).at([h.x - 36, 0, h.z + 4], [0, 0.4, 0]);
  st.add(m.cloth, pillow(15, 4, 15, 0.6), '#6d1f2c', [0, 15.4, 0]);
  st.add(m.varnish, cyl(7, 7.4, 1.6, 24), '#2b1a12', [0, 13.2, 0]);
  for (let i = 0; i < 4; i++) st.add(m.varnish, turned([[1.2, 0], [0.7, 1], [1.2, 5], [0.7, 9], [1.2, 13]], 10), '#2b1a12', [Math.cos(i * HALF + 0.8) * 5.6, 0, Math.sin(i * HALF + 0.8) * 5.6], [Math.sin(i * HALF + 0.8) * 0.14, 0, -Math.cos(i * HALF + 0.8) * 0.14]);
  room.bulk.push({ x: h.x - 8, z: h.z, hx: 9, hz: 25, rot: 0, y0: 0, y1: 42 });
}

/** The lamp everything is lit by, really (its shade glows and doesn't care about light). */
export function floorLamp(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('chair', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  s.add(m.gold, turned([[0, 0], [6.6, 0], [7, 0.6], [5.6, 1.5], [1.4, 2.4], [0.8, 4.4], [0.7, 6]], 28), '#c9973f');
  s.add(m.gold, cyl(0.62, 0.62, 44, 12), '#c9973f', [0, 24, 0]);
  s.add(m.gold, ball(1.3, 12, 10), '#d9a441', [0, 24, 0]);
  // the shade: brightest where the bulb is
  const power = h.power ?? 1;
  const lit = (_x: number, y: number, _z: number, out: THREE.Color) => {
    const k = Math.exp(-(((y - 47) / 6.4) ** 2));
    out.setRGB(1.3 * (0.42 + k), 0.62 * (0.34 + k), 0.2 * (0.25 + k)).multiplyScalar(power);
  };
  s.add(m.glow, turned([[12.4, 41], [11.6, 45], [9.6, 50], [7.2, 55.4]], 40), lit);
  s.add(m.glow, turned([[7.1, 55.4], [9.4, 50], [11.4, 45], [12.2, 41]], 40), (_x, y, _z, out) => out.setRGB(2.1, 1.35, 0.62).multiplyScalar((0.7 + 0.3 * sm(y, 41, 48)) * power));
  for (const [r, y] of [[12.5, 41], [7.3, 55.4]] as const) s.add(m.gold, ring(r, 0.35, 40, 6), '#a87a34', [0, y, 0], [HALF, 0, 0]);
  for (let i = 0; i < 40; i++) s.add(m.cloth, block(0.3, 2.4, 0.3, 0.1), '#c99a55', [Math.cos((i / 40) * Math.PI * 2) * 12.5, 39.8, Math.sin((i / 40) * Math.PI * 2) * 12.5]);
  room.glows.add(s.out(0, 47, 0), 96, '#ffae54', 0.5 * power);
  room.glows.add(s.out(0, 41, 0), 34, '#ffd9a0', 0.4 * power);
}

/**
 * Father's old wing chair: buttons in deep folds, rolled arms, brass nails.
 * (Kurt sleeps in it during the breaks, and then it fills the whole TV.)
 */
export function armchair(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('chair', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const [A, B, BRASS] = ['#7a4326', '#90552f', '#c9973f'];
  s.add(m.cloth, plump(35, 10, 32, 7), A, [0, 9.8, 0]);
  // the back leans. Its front is stuffed between the buttons
  const back = s.at([0, 27, -14.2], [-0.14, 0, 0]);
  back.add(m.cloth, plump(33, 35, 9.6, 4.5, 14), A);
  const front = (x: number, y: number) => 4.8 * Math.max(0, 1 - Math.abs(x / 16.5) ** 4.5 - Math.abs(y / 17.5) ** 4.5) ** (1 / 4.5);
  const [dx, dy] = [6.4, 7];
  /** 0 in the folds, 1 in the middle of a cushion between four buttons. */
  const puff = (x: number, y: number) => (Math.abs(Math.sin(Math.PI * (x / dx + y / dy))) * Math.abs(Math.sin(Math.PI * (x / dx - y / dy)))) ** 0.42;
  const dark = new THREE.Color('#4a2412');
  const light = new THREE.Color('#8a4e2c');
  back.add(m.cloth, sheet(52, 56, (u, v) => {
    const [x, y] = [(u - 0.5) * 27.4, -11.5 + v * 27];
    const edge = Math.min(1, 7 * Math.min(u, 1 - u)) * Math.min(1, 7 * Math.min(v, 1 - v));
    return [x, y, front(x, y) - 0.35 + edge * (0.5 + 1.7 * puff(x, y))];
  }), (x, y, _z, out) => out.copy(dark).lerp(light, 0.15 + 0.85 * puff(x, y)));
  for (let i = -3; i <= 3; i++)
    for (let j = -2; j <= 4; j++) {
      const [x, y] = [(i * dx) / 2, (j * dy) / 2];
      if ((i + j) % 2 || Math.abs(x) > 11.5 || y > 13 || y < -9) continue;
      back.add(m.gold, ball(0.62, 10, 7), BRASS, [x, y, front(x, y) + 0.3], [0, 0, 0], [1, 1, 0.6]);
    }
  for (const k of [-1, 1]) {
    // the wings keep the draught away
    s.add(m.cloth, plump(5.6, 22, 13.5, 2.9, 12), B, [k * 15.8, 34.5, -9.6], [-0.12, -k * 0.34, 0]);
    s.add(m.cloth, plump(8.2, 17, 33.4, 7), B, [k * 18, 12.8, 0.5]);
    // an arm, rolled up, with a rosette and nails at the end
    const arm = s.at([k * 18, 21.3, 0.5]);
    arm.add(m.cloth, turned([[0.01, -17], [3.9, -17], [4.55, -16.75], [4.9, -16.1], [4.95, -15], [4.95, 15], [4.9, 16.1], [4.55, 16.75], [3.9, 17], [0.01, 17]], 40), B, [0, 0, 0], [HALF, 0, 0]);
    arm.add(m.cloth, sheet(72, 5, (u, v) => {
      const [a, r] = [-u * Math.PI * 2, 0.4 + v * 3.3];
      return [Math.cos(a) * r, Math.sin(a) * r, 17.05 + Math.abs(Math.sin(a * 9)) ** 0.6 * (0.2 + 0.28 * Math.sin(v * Math.PI * 0.8))];
    }), A);
    arm.add(m.gold, ball(0.85, 14, 9), BRASS, [0, 0, 17.2], [0, 0, 0], [1, 1, 0.55]);
    for (let i = 0; i < 22; i++) arm.add(m.gold, ball(0.27, 7, 5), BRASS, [Math.cos((i / 22) * Math.PI * 2) * 4.22, Math.sin((i / 22) * Math.PI * 2) * 4.22, 16.95]);
  }
  // the seat, with a cord along its edges
  s.add(m.cloth, plump(26.6, 8.6, 27.6, 5.5, 12), B, [0, 17.5, 2]);
  const round = (c: number) => Math.sign(c) * Math.abs(c) ** (2 / 5.5);
  for (const y of [-2.9, 2.9]) {
    const cord = Array.from({ length: 48 }, (_, i) => new THREE.Vector3(round(Math.cos((i / 48) * Math.PI * 2)) * 13.1, y, round(Math.sin((i / 48) * Math.PI * 2)) * 13.6));
    s.add(m.cloth, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(cord, true), 110, 0.34, 6, true), A, [0, 17.5, 2]);
  }
  s.add(m.knit, pillow(14, 5.4, 14, 1, 18).rotateX(HALF), '#c9b78e', [-5, 27, -5], [-0.3, 0.2, 0.16]);
  // a blanket over the arm: up on the inside, round it, and down on the outside
  const plaid = (x: number, y: number, z: number, out: THREE.Color) => out.set(Math.sin(z * 1.5) > 0.72 ? '#e8d9b0' : Math.sin(z * 1.5 + 1.4) > 0.55 ? '#24594a' : '#a3262e').multiplyScalar(0.9 + 0.1 * Math.sin(x * 2 + y));
  const R = 5.2;
  const [IN, OUT] = [3.6, 10.5];
  const over = (u: number, d: number): V3 => {
    const z = 3 + (u - 0.5) * 17;
    const a = clamp((d - IN) / R, 0, Math.PI);
    // (what hangs down hangs in folds)
    const hang = d < IN ? IN - d : Math.max(0, d - IN - Math.PI * R);
    const fold = Math.sin(u * 16 + (d < IN ? 1 : 0)) * Math.min(0.55, hang * 0.09);
    return [18 - Math.cos(a) * (R + fold), 21.3 + Math.sin(a) * R - hang, z + Math.sin(d * 0.3) * 0.25];
  };
  const LONG = IN + Math.PI * R + OUT;
  s.add(m.drape, sheet(34, 44, (u, v) => over(u, v * LONG)), plaid);
  for (let i = 0; i < 17; i++) {
    const [x, y, z] = over((i + 0.5) / 17, LONG);
    s.add(m.knit, cyl(0.24, 0.13, 1.7, 6), '#e8d9b0', [x, y - 0.8, z], [0, 0, (lot(i) - 0.5) * 0.3]);
  }
  for (const x of [-13, 13]) for (const z of [-11, 12]) s.add(m.varnish, turned([[1.05, 0.9], [1.2, 1.3], [1.8, 5.6]], 18), '#3d2212', [x, 0, z]).add(m.gold, cyl(1.05, 1.2, 1.1, 18), BRASS, [x, 0.55, z]);
  room.bulk.push({ x: h.x, z: h.z, hx: 21, hz: 17, rot: h.rot ?? 0, y0: 0, y1: 26 });
}
