import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { HURLUM, LOKKE } from '../../content/spil/hurlumhej.ts';
import type { SfxName } from '../../engine/audio.ts';
import { clamp, ease, rand, shuffle } from '../../engine/util.ts';
import { canvasTex, lathe, stripeTex } from '../kit.ts';
import type { Player } from './arcade.ts';
import { hazardTex, kransekage, partyCake, tableCloth, tinyKurt } from './micro-props.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The tiny games of Hurlumhej. Each is a function that sets up its things on
//  every player's stand and gives back what to do each frame and on a press.
//  `yes(s)` and `no(s)` settle it for one player; whatever isn't settled when
//  the time is up follows the game's `end`.
//
//  Left/right are the screen's: a figure stands facing the audience.
//  Everything here must work with half a controller: one stick, A and B.
// ─────────────────────────────────────────────────────────────────────────────

/** The figures' size, and the height of what they stand on. */
export const SIZE = 1.95;
export const TOP = 0.5;

/** One player's place on the stage. n, t, v, w and flag belong to the game being played. */
export interface Stand {
  p: Player;
  i: number;
  x: number;
  /** This round's things: x = 0 in the middle of the stand, y from the floor. */
  prop: THREE.Group;
  /** 1 = made it, -1 = didn't, 0 = still playing. */
  ok: -1 | 0 | 1;
  n: number;
  t: number;
  v: number;
  w: number;
  /** The figure is somewhere in the air. */
  flag: boolean;
  /** This frame's flick of the stick: 0 left, 1 down, 2 up, 3 right, -1 none. */
  flick: number;
  stick: number;
  mark: THREE.Sprite;
  markT: number;
  /** A new random number every round, for the computer players' talent. */
  bot: number;
}

export interface FxOpts {
  count?: number;
  jitter?: number;
  spread?: number;
  vel?: [number, number, number];
  gravity?: number;
  colors: string[];
  size?: [number, number];
  life?: [number, number];
  drag?: number;
}

/** What a tiny game can use. */
export interface Ctx {
  stands: Stand[];
  /** Seconds since the start of the round, and how many it lasts. */
  readonly t: number;
  readonly T: number;
  /** 1 at first, up to about 1.85. */
  readonly speed: number;
  /** 0–2: how wild the field is. */
  readonly hard: number;
  kid(s: Stand): boolean;
  /** How much help this team gets (0 = none, 1 = what the children normally get, see engine/fair.ts). */
  help(s: Stand): number;
  yes(s: Stand): void;
  no(s: Stand): void;
  /** Add something to a stand (with shadows). */
  put<T extends THREE.Object3D>(s: Stand, o: T, x?: number, y?: number, z?: number): T;
  sfx(name: SfxName, o?: { vol?: number; pitch?: number; delay?: number }): void;
  mat(color: string, rough?: number, metal?: number, emissive?: string, k?: number): THREE.MeshStandardMaterial;
  skin<T extends THREE.Material>(key: string, make: () => T): T;
  fx(kind: 'glow' | 'bits' | 'smoke', x: number, y: number, z: number, o: FxOpts): void;
  bang(at: THREE.Vector3, color: string, size?: number): void;
  jolt(k: number): void;
  rumble(s: Stand, k?: number, ms?: number): void;
  pop(s: Stand, text: string, cls?: 'good' | 'bad' | 'info'): void;
  quip(key: string, line: string): void;
  blow(s: Stand): void;
  /** What the A button is called on their controllers. */
  readonly a: string;
  /** Change what the strip over the picture says one has to do. */
  hint(text: string): void;
  /** Draw everything that's on the big screen (under the strip). */
  screen(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): void;
}

export interface Run {
  tick?(dt: number): void;
  press?(s: Stand): void;
  /** The computer player: set s.flick, s.p.move, s.p.a or call its own press. */
  bot?(s: Stand, dt: number): void;
}
export interface Micro {
  id: string;
  secs: number;
  /** The wallpaper: two colours and a pattern (0 sun, 1 stripes, 2 dots, 3 checks, 4 zigzag, 5 rings, 6 swirl). */
  colors: [string, string, number];
  /** What it means to have done nothing when the time is up. */
  end?: 'win' | 'lose';
  /** The game moves the figures itself, also after it's settled. */
  keepPose?: boolean;
  make(c: Ctx): Run;
}

// ───────────────────────────── small tools ─────────────────────────────

const P = Math.PI;
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const at = (s: Stand, x: number, y: number, z: number) => new THREE.Vector3(s.x + x, y, z);
const box = (w: number, h: number, d: number, r = 0.08) => new RoundedBoxGeometry(w, h, d, 3, r);
const EMOJI = '"Segoe UI Emoji", "Apple Color Emoji", "Noto Color Emoji", sans-serif';
export const FUN = `Fredoka, ${EMOJI}`;
const GOLD: [string, number, number] = ['#ffc23d', 0.24, 0.9];

function mesh(geo: THREE.BufferGeometry, mat: THREE.Material | THREE.Material[], x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0): THREE.Mesh {
  const m = new THREE.Mesh(geo, mat);
  m.position.set(x, y, z);
  m.rotation.set(rx, ry, rz);
  return m;
}
function group(...o: THREE.Object3D[]): THREE.Group {
  const g = new THREE.Group();
  g.add(...o);
  return g;
}
/** Text on the big screen, with a thick edge. */
function write(g: CanvasRenderingContext2D, text: string, x: number, y: number, size: number, fill = '#ffffff', edge = 'rgba(20,8,50,.85)', font = FUN): void {
  g.font = `700 ${size}px ${font}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  if (edge) {
    g.strokeStyle = edge;
    g.lineWidth = size * 0.2;
    g.strokeText(text, x, y);
  }
  g.fillStyle = fill;
  g.fillText(text, x, y);
}
/** The round button itself, pressed so far down (0–1). For those who haven't learnt to read this fast yet. */
function roundButton(g: CanvasRenderingContext2D, label: string, x: number, y: number, r: number, down: number): void {
  const disc = (cy: number, k: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x, y + cy * r, r * k, 0, 7);
    g.fill();
  };
  const top = 0.17 * down;
  disc(0.2, 1.1, 'rgba(12,5,36,.55)');
  disc(0.2, 0.94, '#0b7a3b');
  disc(top, 0.94, '#22c55e');
  g.fillStyle = 'rgba(255,255,255,.3)';
  g.beginPath();
  g.ellipse(x - r * 0.3, y + (top - 0.5) * r, r * 0.4, r * 0.18, -0.45, 0, 7);
  g.fill();
  write(g, label, x, y + (top + 0.06) * r, r * 1.12, '#ffffff', 'rgba(4,58,26,.6)');
}
/** The stick, from above, leaning to one side (−1 to 1). */
function thumbStick(g: CanvasRenderingContext2D, x: number, y: number, r: number, lean: number): void {
  const disc = (cx: number, k: number, color: string) => {
    g.fillStyle = color;
    g.beginPath();
    g.arc(x + cx * r, y, r * k, 0, 7);
    g.fill();
  };
  disc(0, 1.12, '#ffffff');
  disc(0, 1, '#1d1530');
  disc(lean * 0.36, 0.62, '#0b0718');
  disc(lean * 0.44, 0.6, '#54496e');
  disc(lean * 0.44, 0.42, '#6d618a');
}
/** Again and again: pressed three times a second. */
const again = (t: number): number => clamp(Math.sin(t * P * 6) * 1.6);
/** A big picture on the screen. */
function emoji(g: CanvasRenderingContext2D, e: string, x: number, y: number, px: number): void {
  g.font = `${px}px ${EMOJI}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ffffff';
  g.fillText(e, x, y);
}
/** An arrow in a round button: 0 left, 1 down, 2 up, 3 right. */
export function arrow(g: CanvasRenderingContext2D, x: number, y: number, r: number, dir: number, color: string, ink = '#ffffff'): void {
  g.save();
  g.translate(x, y);
  g.fillStyle = 'rgba(10,4,30,.35)';
  g.beginPath();
  g.arc(0, r * 0.1, r * 1.04, 0, 7);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(0, 0, r, 0, 7);
  g.fill();
  g.fillStyle = color;
  g.beginPath();
  g.arc(0, 0, r * 0.88, 0, 7);
  g.fill();
  g.rotate([P, P / 2, -P / 2, 0][dir]);
  g.fillStyle = ink;
  g.beginPath();
  g.moveTo(r * 0.62, 0);
  g.lineTo(r * 0.02, -r * 0.56);
  g.lineTo(r * 0.02, -r * 0.23);
  g.lineTo(-r * 0.58, -r * 0.23);
  g.lineTo(-r * 0.58, r * 0.23);
  g.lineTo(r * 0.02, r * 0.23);
  g.lineTo(r * 0.02, r * 0.56);
  g.closePath();
  g.fill();
  g.restore();
}
export const ARROW_COLORS = ['#3d8bff', '#22c55e', '#ffb300', '#ff3d5a'];

/** Kurt's face, drawn on the screen. */
export function kurtFace(g: CanvasRenderingContext2D, x: number, y: number, k: number, eye: string, closed: number, mood: 'glad' | 'sur' | 'sover' = 'glad'): void {
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.fillStyle = 'rgba(10,4,30,.3)';
  g.beginPath();
  g.roundRect(-130, -93, 260, 210, 56);
  g.fill();
  const shell = g.createLinearGradient(0, -105, 0, 105);
  shell.addColorStop(0, '#ffffff');
  shell.addColorStop(1, '#bcc8e6');
  g.fillStyle = shell;
  for (const s of [-1, 1]) {
    g.beginPath();
    g.roundRect(s * 138 - 17, -34, 34, 68, 14);
    g.fill();
  }
  g.beginPath();
  g.roundRect(-130, -105, 260, 210, 56);
  g.fill();
  g.fillStyle = '#10172e';
  g.beginPath();
  g.roundRect(-104, -78, 208, 146, 40);
  g.fill();
  g.shadowColor = eye;
  g.shadowBlur = 18;
  g.fillStyle = g.strokeStyle = eye;
  g.lineCap = 'round';
  g.lineWidth = 12;
  for (const s of [-1, 1]) {
    if (closed > 0.85) {
      g.beginPath();
      g.arc(s * 46, -24, 18, 0.15 * P, 0.85 * P);
      g.stroke();
      continue;
    }
    const h = 48 * (1 - closed);
    g.beginPath();
    g.roundRect(s * 46 - 16, -18 - h / 2, 32, h, Math.min(15, h / 2));
    g.fill();
    if (mood === 'sur') {
      g.beginPath();
      g.moveTo(s * 72, -62);
      g.lineTo(s * 26, -48);
      g.stroke();
    }
  }
  g.beginPath();
  if (mood === 'sur') g.arc(0, 58, 28, 1.2 * P, 1.8 * P);
  else if (mood === 'sover') g.arc(0, 34, 9, 0, 7);
  else g.arc(0, 16, 28, 0.2 * P, 0.8 * P);
  g.stroke();
  g.restore();
}

/** Poses for left, down, up and right. */
export const DANCE_POSES = [
  { a0: [0, 1.7] as [number, number], a1: [-1.2, -0.8] as [number, number], rz: 0.24, sx: -0.28, hz: 0.2, hy: -0.5 },
  { y: -0.3, a0: [-0.6, 0.7] as [number, number], a1: [-0.6, 0.7] as [number, number], l0: [0, 0.8] as [number, number], l1: [0, 0.8] as [number, number], hx: 0.25 },
  { y: 0.45, a0: [0, 2.85] as [number, number], a1: [0, 2.85] as [number, number], hx: -0.25, l0: [0.2, 0.15] as [number, number], l1: [-0.2, 0.15] as [number, number] },
  { a1: [0, 1.7] as [number, number], a0: [-1.2, -0.8] as [number, number], rz: -0.24, sx: 0.28, hz: -0.2, hy: 0.5 },
];

// ═════════════════════════════ HOP! into the new year ═════════════════════════════

function hop(c: Ctx): Run {
  const velvet = c.mat('#c21f45', 0.72);
  const dark = c.mat('#8d1231', 0.8);
  const gold = c.mat(...GOLD);
  const seat = 1.1;
  for (const s of c.stands) {
    const ch = group(
      mesh(box(2.35, 0.44, 1.75, 0.2), velvet, 0, seat - 0.2, 0),
      mesh(box(2.42, 0.2, 1.82, 0.08), gold, 0, seat - 0.46, 0),
      mesh(box(2.1, 2.3, 0.34, 0.16), velvet, 0, seat + 1.2, -1),
      mesh(box(2.34, 2.55, 0.2, 0.1), gold, 0, seat + 1.22, -1.1),
      mesh(new THREE.SphereGeometry(0.2, 20, 14), gold, 0, seat + 2.62, -1.05),
    );
    for (const x of [-1, 1]) {
      ch.add(mesh(new THREE.SphereGeometry(0.15, 18, 12), gold, x * 1.05, seat + 2.5, -1.08));
      for (const z of [-0.72, 0.72]) ch.add(mesh(lathe([[0.1, 0], [0.13, 0.06], [0.08, 0.2], [0.11, 0.55], [0.15, 0.9]], 18), gold, x * 1.0, 0, z));
    }
    for (const [x, y] of [[-0.55, 0.7], [0, 0.7], [0.55, 0.7], [-0.28, 1.3], [0.28, 1.3], [-0.55, 1.9], [0, 1.9], [0.55, 1.9]]) ch.add(mesh(new THREE.SphereGeometry(0.055, 10, 8), dark, x, seat + y - 0.1, -0.83));
    c.put(s, ch, 0, TOP, -0.1);
    s.p.fig.root.position.y = TOP + seat;
    s.t = -1;
  }
  // the hand may hesitate at the very last second, for those who can't wait
  const step = 0.42 / Math.sqrt(c.speed);
  const slow = Math.random() < 0.4 ? rand(0.45, 1) : 0;
  const strike = Math.min(c.T - 0.75, step * (4 + Math.floor(rand(0, 4))) + slow);
  let tick = -1;
  let rang = false;
  const stars = Array.from({ length: 60 }, () => [Math.random(), Math.random() * 0.7, rand(1, 3)]);
  const shells: { x: number; y: number; h: number; t: number }[] = [];
  const secAt = (t: number) => {
    const left = strike - t;
    if (left <= 0) return 60;
    return left < slow + step ? 59 : Math.max(0, 59 - Math.ceil((left - slow - step) / step));
  };
  const draw = (t: number) =>
    c.screen((g, w, h) => {
      const sky = g.createLinearGradient(0, 0, 0, h);
      sky.addColorStop(0, '#0a1140');
      sky.addColorStop(1, rang ? '#7a2b8f' : '#2c2a78');
      g.fillStyle = sky;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#ffffff';
      for (const [x, y, r] of stars) g.fillRect(x * w, y * h, r, r);
      for (const f of shells) {
        const k = clamp((t - f.t) / 0.9);
        if (k <= 0 || k >= 1) continue;
        g.strokeStyle = `hsla(${f.h} 100% 68% / ${1 - k})`;
        g.lineWidth = 7 * (1 - k) + 1;
        g.lineCap = 'round';
        for (let i = 0; i < 18; i++) {
          const a = (i / 18) * P * 2;
          const r = 150 * ease.outCubic(k);
          g.beginPath();
          g.moveTo(f.x + Math.cos(a) * r * 0.55, f.y + Math.sin(a) * r * 0.55 + k * k * 30);
          g.lineTo(f.x + Math.cos(a) * r, f.y + Math.sin(a) * r + k * k * 40);
          g.stroke();
        }
      }
      // roofs, and the town hall's tower
      g.fillStyle = '#0c0b2c';
      for (let i = 0; i < 18; i++) {
        const x = i * 84 - 20;
        const y = h - 120 + Math.sin(i * 12.9) * 45;
        g.beginPath();
        g.moveTo(x, h);
        g.lineTo(x, y);
        g.lineTo(x + 42, y - 46);
        g.lineTo(x + 84, y);
        g.lineTo(x + 84, h);
        g.fill();
      }
      g.fillStyle = '#7c2f33';
      g.fillRect(w / 2 - 262, 20, 524, h);
      g.fillStyle = '#5c1f27';
      for (let y = 40; y < h; y += 26) for (let x = 0; x < 9; x++) g.fillRect(w / 2 - 262 + x * 62 + ((y / 26) % 2) * 31, y, 54, 3);
      const [cx, cy, r] = [w / 2, h / 2, h * 0.445];
      g.fillStyle = '#e9b949';
      g.beginPath();
      g.arc(cx, cy, r + 18, 0, 7);
      g.fill();
      g.fillStyle = rang ? '#fffbe2' : '#f6f1df';
      g.beginPath();
      g.arc(cx, cy, r, 0, 7);
      g.fill();
      ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'].forEach((n, i) => {
        const a = (i / 12) * P * 2 - P / 2;
        write(g, n, cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r * 0.8, i ? 34 : 50, i ? '#2a2140' : '#d8203f', '');
      });
      const hand = (a: number, len: number, wide: number, col: string) => {
        g.save();
        g.translate(cx, cy);
        g.rotate(a);
        g.fillStyle = col;
        g.beginPath();
        g.moveTo(-wide, 26);
        g.lineTo(-wide * 0.5, -len);
        g.lineTo(wide * 0.5, -len);
        g.lineTo(wide, 26);
        g.fill();
        g.restore();
      };
      const sec = secAt(t);
      const since = t - tick;
      const shiver = sec === 59 && slow > 0 ? Math.sin(t * 70) * 0.012 : Math.exp(-Math.max(0, since) * 14) * Math.sin(since * 60) * 0.05;
      const near = 1 - sec / 60;
      hand(-near * 0.09, r * 0.5, 13, '#2a2140');
      hand(-near * 0.12, r * 0.72, 9, '#2a2140');
      hand((sec / 60) * P * 2 + shiver, r * 0.86, 6, '#d8203f');
      g.fillStyle = '#d8203f';
      g.beginPath();
      g.arc(cx, cy, 16, 0, 7);
      g.fill();
      if (rang) {
        write(g, 'GODT', 220, h / 2 - 30, 112, '#ffe14d');
        write(g, 'NYTÅR!', w - 224, h / 2 - 30, 96, '#ffe14d');
      }
    });
  draw(0);
  let seen = -1;
  return {
    tick(dt) {
      const t = c.t;
      const sec = secAt(t);
      if (sec !== seen) {
        seen = sec;
        tick = t;
        if (sec < 60) c.sfx('tick', { vol: 1.4, pitch: 0.75 + (60 - Math.max(50, sec)) * -0.02 + 0.2 });
      }
      if (!rang && t >= strike) {
        rang = true;
        c.sfx('bell', { vol: 1.1, pitch: 0.7 });
        c.sfx('crackle', { vol: 0.5, delay: 0.15 });
        c.jolt(0.25);
        for (let i = 0; i < 7; i++) shells.push({ x: i % 2 ? rand(1010, 1360) : rand(40, 390), y: rand(70, 260), h: rand(0, 360), t: t + i * 0.13 });
      }
      draw(t);
      for (const s of c.stands) {
        const f = s.p.fig;
        if (s.t >= 0) {
          // in the air, and down again
          const k = clamp((t - s.t) / 0.5);
          f.root.position.z = 1.35 * ease.outQuad(k);
          f.root.position.y = TOP + seat * (1 - k * k) + 5.4 * k * (1 - k);
          if (k < 1) f.pose({ a0: [0, 2.7], a1: [0, 2.7], l0: [0, 0.35 + k * 0.3], l1: [0, 0.35 + k * 0.3], hx: -0.2 }, damp(24, dt));
          else if (s.w === 0) {
            s.w = 1;
            c.fx('smoke', s.x, TOP + 0.1, 1.5, { count: 9, spread: 2.6, vel: [0, 0.8, 0], colors: ['#e8e2f4'], size: [0.5, 1.2], life: [0.3, 0.7], drag: 3 });
            c.sfx('thud', { vol: 0.6, pitch: 1.2 });
            if (s.ok === 1) {
              f.play('cheer');
              c.fx('bits', s.x, 5.2, 1.4, { count: 44, spread: 5, vel: [0, 7, 0], gravity: 9, colors: ['#ff4fa0', '#ffe14d', '#3fd0ff', '#5cff9d', '#ffffff'], size: [0.14, 0.34], life: [0.9, 1.9], drag: 1.2 });
            }
          } else if (s.ok === -1) f.pose({ rx: 1.42, y: 0.28, a0: [-2.6, 0.5], a1: [-2.6, 0.5], hx: -0.7, hy: Math.sin(t * 9) * 0.25 }, damp(16, dt));
        } else if (s.ok === 0) {
          // getting ready, more and more
          const k = clamp((t - strike + 1.4) / 1.4);
          f.play(null);
          f.pose({ y: -0.05 - 0.09 * k + Math.sin(t * 26) * 0.012 * k, rx: 0.12 + 0.18 * k, a0: [0.5 + k * 0.5, 0.25], a1: [0.5 + k * 0.5, 0.25], hx: -0.25 }, damp(12, dt));
          if (t > strike + 0.45 + 0.12 * c.help(s)) {
            c.pop(s, 'FOR SENT!', 'bad');
            c.no(s);
            f.play('sad');
          }
        }
      }
    },
    press(s) {
      s.t = c.t;
      const d = c.t - strike;
      c.sfx('swoosh-up', { vol: 0.5, pitch: 1.1 + s.i * 0.05 });
      if (d > -0.16 - 0.06 * c.help(s)) c.yes(s);
      else {
        c.pop(s, 'FOR TIDLIGT!', 'bad');
        c.no(s);
      }
    },
    bot(s) {
      if (s.t >= 0) return;
      const when = strike + (s.bot < 0.16 ? -0.5 : 0.05 + s.bot * 0.3);
      if (c.t > when) this.press!(s);
    },
  };
}

// ═════════════════════════════ DUK! the cork is coming ═════════════════════════════

function duk(c: Ctx): Run {
  const glass = c.mat('#1d6b3a', 0.12, 0.1);
  const foil = c.mat(...GOLD);
  const label = c.mat('#fff4d8', 0.7);
  const cork = c.mat('#e2b27c', 0.85);
  const iron = c.mat('#3b3f58', 0.35, 0.8);
  // one after the other, in a random order: somebody else's POP! is a fine trap
  const order = shuffle(c.stands.map((_, i) => i));
  const fly = 0.6 / Math.sqrt(c.speed);
  const S = c.stands.map((s) => {
    const b = group(
      mesh(lathe([[0, 0], [0.52, 0.02], [0.56, 0.12], [0.56, 1.25], [0.5, 1.6], [0.24, 2.1], [0.2, 2.35]], 40), glass),
      mesh(lathe([[0.57, 0.4], [0.575, 0.42], [0.575, 1.08], [0.57, 1.1]], 40), label),
      mesh(lathe([[0.3, 1.98], [0.255, 2.1], [0.215, 2.36], [0.245, 2.42], [0.245, 2.54], [0.19, 2.56]], 32), foil),
    );
    const plug = group(mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.4, 20), cork, 0, 0.1, 0), mesh(new THREE.SphereGeometry(0.27, 24, 16).scale(1, 0.72, 1), cork, 0, 0.36, 0));
    plug.position.y = 2.42;
    b.add(plug);
    const gun = new THREE.Group();
    gun.add(b);
    b.rotation.x = -P / 2 + 0.52;
    c.put(s, gun, -Math.sign(s.x) * (Math.abs(s.x) > 8 ? 2.1 : 0.4), 0.9, 6.1);
    gun.rotation.y = -Math.atan2(-gun.position.x, 5.4);
    const cart = group(mesh(box(1.3, 0.3, 1.5, 0.1), iron, 0, -0.35, -0.6));
    for (const x of [-1, 1]) cart.add(mesh(new THREE.TorusGeometry(0.42, 0.11, 12, 32), foil, x * 0.78, -0.42, -0.5, 0, P / 2, 0));
    gun.add(cart);
    const slot = order.indexOf(s.i) / Math.max(1, c.stands.length - 1);
    return { b, plug, pop: 0.7 + slot * (c.T - fly - 1.5) * 0.85 + rand(0, 0.3), gone: false, done: false, from: new THREE.Vector3(), z: 0, out: new THREE.Vector3(), fake: c.hard > 0 && Math.random() < 0.5 };
  });
  c.screen((g, w, h) => {
    g.fillStyle = '#0d4a2c';
    g.fillRect(0, 0, w, h);
    emoji(g, '🍾', w / 2 - 190, h / 2 - 10, 230);
    write(g, '=', w / 2 + 10, h / 2 - 14, 150);
    roundButton(g, c.a, w / 2 + 200, h / 2 - 24, 112, 0);
  });
  const p = new THREE.Vector3();
  return {
    tick(dt) {
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        const t = c.t - q.pop;
        // it shakes more and more
        const k = q.gone ? 0 : clamp(1 + t / 0.9);
        q.b.rotation.z = Math.sin(c.t * 55 + s.i) * 0.09 * k * k;
        q.b.position.y = Math.abs(Math.sin(c.t * 43 + s.i)) * 0.09 * k;
        if (k > 0.2 && Math.random() < dt * 30 * k) c.fx('bits', s.x, 2.3, 4.2, { count: 1, spread: 1, vel: [0, 2.4, -1], gravity: 9, colors: ['#fff6d8'], size: [0.1, 0.24], life: [0.3, 0.6] });
        if (!q.gone && t > 0) {
          q.gone = true;
          q.plug.getWorldPosition(q.from);
          q.plug.removeFromParent();
          c.put(s, q.plug);
          c.sfx('pop', { vol: 1.3, pitch: 0.8 });
          c.sfx('whoosh', { vol: 0.35, pitch: 1.5 });
          c.fx('bits', q.from.x, q.from.y, q.from.z, { count: 40, jitter: 0.15, spread: 2, vel: [0, 4.4, -7], gravity: 13, colors: ['#ffffff', '#fff1c4', '#ffe39a'], size: [0.12, 0.42], life: [0.35, 0.9] });
          c.fx('smoke', q.from.x, q.from.y, q.from.z, { count: 6, spread: 1, vel: [0, 1.4, -2], colors: ['#ffffff'], size: [0.5, 1.3], life: [0.3, 0.7], drag: 2 });
          c.jolt(0.12);
        }
        if (q.gone) {
          const u = t / fly;
          q.plug.rotation.set(c.t * 19, 0, c.t * 13);
          if (!q.done) {
            p.set(s.x, 4.1, 0.75);
            q.plug.position.lerpVectors(q.from, p, Math.min(1, u)).x -= s.x;
            q.plug.position.y += Math.sin(Math.min(1, u) * P) * 0.5;
            if (u >= 1) {
              q.done = true;
              if (c.t - s.t < 0.62) {
                c.yes(s);
                q.out.set(rand(-1, 1), 1.6, -11);
              } else {
                c.no(s);
                q.out.set(rand(-3, 3), 9, 5);
                c.sfx('bump', { vol: 1.2, pitch: 1.4 });
                c.fx('glow', s.x, 4.4, 1, { count: 14, spread: 5, vel: [0, 3, 1], gravity: 6, colors: ['#ffe14d', '#ffffff'], size: [0.2, 0.5], life: [0.3, 0.7] });
                c.jolt(0.3);
                s.w = c.t;
              }
            }
          } else {
            q.plug.position.addScaledVector(q.out, dt);
            q.out.y -= 16 * dt;
            q.plug.visible = q.plug.position.y > -3;
          }
        }
        const down = c.t - s.t < 0.6 && s.ok !== -1;
        f.root.scale.y += ((down ? 0.56 : 1) * SIZE - f.root.scale.y) * damp(26, dt);
        if (s.ok === 0 || down) {
          f.play(null);
          if (down) f.pose({ a0: [-2.7, -0.35], a1: [-2.7, -0.35], hx: 0.35, l0: [0, 0.4], l1: [0, 0.4] }, damp(26, dt));
          else f.pose({ a0: [-0.5 * k, 0.4], a1: [-0.5 * k, 0.4], hx: 0.12 - 0.2 * k, rx: 0.05, y: Math.abs(Math.sin(c.t * 9)) * 0.05 * k }, damp(12, dt));
          if (k > 0.5 && !down) f.mood('wow', 0.2);
        } else if (s.ok === -1) {
          const e = c.t - s.w;
          if (e < 0.35) f.pose({ rx: -0.5, hx: -0.7, a0: [0.8, 1.2], a1: [0.8, 1.2] }, damp(30, dt));
          else f.play('dizzy');
        } else if (f.playing === null) f.play('cheer');
      }
    },
    press(s) {
      if (c.t - s.t < 1.0) return;
      s.t = c.t;
      c.sfx('whoosh', { vol: 0.4, pitch: 0.8 });
    },
    bot(s) {
      const q = S[s.i];
      if (s.bot < 0.2) return;
      if (c.t > q.pop + fly * (0.25 + s.bot * 0.45) && !q.done) this.press!(s);
    },
  };
}

// ═════════════════════════════ PUST! ═════════════════════════════

function pust(c: Ctx): Run {
  const N = 5;
  const wax = ['#ff4fa0', '#3fd0ff', '#ffe14d', '#5cff9d', '#b48cff'];
  const hot = c.skin('flame1', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(3.2, 1.35, 0.25) }));
  const core = c.skin('flame2', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(3.4, 2.9, 1.6) }));
  const z0 = 1.75;
  const high = 1.05;
  const S = c.stands.map((s) => {
    c.put(s, tableCloth(c, 1.62, high, s.p.color), 0, TOP, z0);
    c.put(s, partyCake(c), 0, TOP + high, z0);
    const flames = wax.map((col, i) => {
      const x = (i - (N - 1) / 2) * 0.4;
      const z = z0 + 0.42 - Math.abs(i - 2) * 0.16;
      const y = TOP + high + 0.98;
      c.put(s, mesh(new THREE.CylinderGeometry(0.075, 0.075, 0.5, 16), c.skin('wax' + i, () => new THREE.MeshStandardMaterial({ map: stripeTex([col, '#ffffff'], 3, 'd'), roughness: 0.5 }))), x, y + 0.25, z);
      const fl = group(
        mesh(lathe([[0, -0.02], [0.07, 0.04], [0.1, 0.12], [0.075, 0.24], [0.03, 0.36], [0, 0.42]], 16), hot),
        mesh(lathe([[0, 0], [0.045, 0.05], [0.055, 0.1], [0.03, 0.2], [0, 0.26]], 12), core, 0, 0.01, 0.055),
      );
      c.put(s, fl, x, y + 0.52, z);
      fl.traverse((o) => ((o as THREE.Mesh).castShadow = false));
      return fl;
    });
    return { flames, need: Math.max(5, Math.round(c.T * (2.75 - 0.5 * c.help(s)))), out: 0 };
  });
  const draw = () =>
    c.screen((g, w, h) => {
      g.fillStyle = '#7c1d57';
      g.fillRect(0, 0, w, h);
      emoji(g, '🎂', w / 2 - 170, h / 2 - 12, 240);
      roundButton(g, c.a, w / 2 + 170, h / 2 - 24, 126, again(c.t));
    });
  draw();
  return {
    tick(dt) {
      draw();
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        s.w = Math.max(0, s.w - dt * 4.5);
        q.flames.forEach((fl, i) => {
          const lit = i >= q.out;
          const k = lit ? 1 - s.w * 0.45 : 0;
          fl.visible = fl.scale.x > 0.03;
          const fk = fl.scale.x + (k - fl.scale.x) * damp(lit ? 14 : 30, dt);
          fl.scale.set(fk, fk * (1 + Math.sin(c.t * 21 + i * 2.4) * 0.12), fk);
          fl.rotation.x = s.w * 1.1 + Math.sin(c.t * 9 + i) * 0.06;
          fl.rotation.z = Math.sin(c.t * 7 + i * 1.7) * 0.1;
        });
        if (s.ok === 0) {
          f.play(null);
          const b = s.w;
          f.pose({ rx: 0.12 + b * 0.24, hx: b > 0.55 ? 0.12 : -0.16 + b * 0.2, a0: [0.3 + b * 0.5, 0.5], a1: [0.3 + b * 0.5, 0.5], y: -b * 0.05 }, damp(24, dt));
        }
      }
    },
    press(s) {
      const q = S[s.i];
      s.n++;
      s.w = 1;
      s.p.fig.mood('effort', 0.35);
      c.sfx('whoosh', { vol: 0.28, pitch: 1.5 + (s.n / q.need) * 0.5 });
      c.fx('smoke', s.x, 3.55, 1, { count: 5, jitter: 0.12, spread: 0.9, vel: [0, -1.4, 5.2], colors: ['#ffffff', '#dff4ff'], size: [0.22, 0.6], life: [0.18, 0.42], drag: 2 });
      const out = Math.floor((N * s.n) / q.need);
      while (q.out < out && q.out < N) {
        const fl = q.flames[q.out++];
        c.fx('smoke', s.x + fl.position.x, fl.position.y + 0.15, fl.position.z, { count: 7, jitter: 0.05, spread: 0.3, vel: [0, 2.4, 0.4], colors: ['#d9d4e8', '#b9b2cc'], size: [0.18, 0.6], life: [0.5, 1.1], drag: 1 });
        c.sfx('pop', { vol: 0.5, pitch: 1 + q.out * 0.14 });
        c.rumble(s, 0.3, 60);
      }
      if (q.out >= N) c.yes(s);
    },
    bot(s, dt) {
      s.v += dt * (S[s.i].need / c.T) * (0.85 + s.bot * 0.6);
      if (s.v > 1) {
        s.v -= 1;
        this.press!(s);
      }
    },
  };
}

// ═════════════════════════════ TRYK! and TRYK IKKE! ═════════════════════════════
//  They look exactly alike. That's the whole point.

function button(c: Ctx, not: boolean): Run {
  const red = c.skin('knap', () => new THREE.MeshPhysicalMaterial({ color: '#f01532', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.08, emissive: '#ff0a2a', emissiveIntensity: 0.35 })) as THREE.MeshPhysicalMaterial;
  const hazard = c.skin('fare', () => new THREE.MeshStandardMaterial({ map: hazardTex(), roughness: 0.5 }));
  const steel = c.mat('#c8d0e4', 0.25, 0.9);
  const lamp = c.skin('knaplys', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 0.35, 0.4) }));
  const S = c.stands.map((s) => {
    const y = 1.5;
    c.put(
      s,
      group(
        mesh(lathe([[1.15, 0], [1.2, 0.05], [1.12, 0.22], [0.86, 0.34], [0.8, 0.5]], 48), steel),
        mesh(new THREE.CylinderGeometry(0.92, 0.8, y - 0.55, 48, 1, true), hazard, 0, 0.5 + (y - 0.55) / 2 - 0.05, 0),
        mesh(lathe([[0.92, y - 0.1], [1.14, y - 0.06], [1.18, y + 0.04], [1.1, y + 0.14], [0.98, y + 0.16]], 48), steel),
        mesh(new THREE.TorusGeometry(1.0, 0.045, 10, 48).rotateX(P / 2), lamp, 0, y + 0.18, 0),
      ),
      0,
      TOP,
      1.85,
    );
    const top = c.put(s, mesh(lathe([[0.94, 0], [0.95, 0.12], [0.88, 0.3], [0.66, 0.46], [0.34, 0.55], [0, 0.575]], 48), red), 0, TOP + y + 0.14, 1.85);
    return { top, y: TOP + y + 0.14, flag: null as THREE.Group | null };
  });
  let line = 0;
  const lines = shuffle([...LOKKE]);
  const draw = () =>
    c.screen((g, w, h) => {
      g.fillStyle = '#ffd21f';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#17121f';
      const o = (c.t * 60) % 120;
      for (let x = -h - 120; x < w + 120; x += 120) {
        g.beginPath();
        g.moveTo(x + o, h);
        g.lineTo(x + o + 60, h);
        g.lineTo(x + o + 60 + h, 0);
        g.lineTo(x + o + h, 0);
        g.fill();
      }
      g.fillStyle = '#fff7e0';
      g.beginPath();
      g.roundRect(46, 46, w - 92, h - 92, 40);
      g.fill();
      g.fillStyle = '#f01532';
      g.beginPath();
      g.arc(250, h / 2 + 10, 148, 0, 7);
      g.fill();
      g.fillStyle = '#ff7387';
      g.beginPath();
      g.ellipse(215, h / 2 - 52, 66, 34, -0.5, 0, 7);
      g.fill();
      write(g, not ? 'TRYK IKKE!' : 'TRYK!', 868, h / 2 - (not ? 42 : 0), not ? 142 : 200, '#17121f', '');
      if (not && c.t > 0.7) write(g, lines[line], 868, h / 2 + 88, 78, '#f01532', '');
    });
  draw();
  let hint = 0;
  return {
    tick(dt) {
      if (not) {
        const l = Math.floor(c.t / 1.15) % lines.length;
        if (l !== line) {
          line = l;
          c.sfx('beep', { vol: 0.3, pitch: 1.4 });
        }
        if (hint === 0 && c.t > 0.8) {
          hint = 1;
          c.quip('dont1', HURLUM.dont1);
        }
      }
      draw();
      red.emissiveIntensity = 0.5 + 0.2 * Math.sin(c.t * 4);
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        const down = s.n > 0 ? 0.26 : 0;
        q.top.position.y += (q.y - down - q.top.position.y) * damp(30, dt);
        if (s.flag) continue;
        if (s.ok === 0) {
          // the hand hovers right above it …
          f.play(null);
          const j = Math.sin(c.t * 38 + s.i) * 0.03;
          f.pose({ rx: 0.16, a0: [-1.18 + j, -0.12], a1: [0.2, 0.3], hx: 0.3, hy: Math.sin(c.t * 1.8 + s.i) * 0.15 }, damp(14, dt));
        }
        if (q.flag) {
          const k = clamp((c.t - s.t) / 0.35);
          q.flag.scale.setScalar(ease.outBack(k));
          q.flag.rotation.z = Math.sin(c.t * 5) * 0.08;
        }
        if (s.n > 0 && s.t < -5 && s.v > 0 && (s.v -= dt) <= 0) {
          // … and there it went
          s.t = c.t;
          c.bang(at(s, 0, 2.6, 1.9), '#ff7a1f', 1.5);
          c.jolt(0.8);
          c.blow(s);
          c.quip('boom', HURLUM.boom);
        }
      }
    },
    press(s) {
      if (s.n) return;
      s.n = 1;
      c.sfx('thud', { vol: 0.9, pitch: 1.5 });
      s.p.fig.pose({ rx: 0.3, a0: [-0.95, -0.1], hx: 0.35 }, 1);
      if (not) {
        s.v = 0.28;
        c.sfx('error', { vol: 0.8 });
        s.p.fig.mood('wow', 2);
        c.no(s);
      } else {
        s.t = c.t;
        c.yes(s);
        const flag = group(
          mesh(new THREE.CylinderGeometry(0.05, 0.05, 1.9, 12), c.mat('#ffffff', 0.4), 0, 0.95, 0),
          mesh(new THREE.PlaneGeometry(1.7, 0.95), c.skin('bang', () => new THREE.MeshStandardMaterial({ map: bangTex(), side: THREE.DoubleSide, roughness: 0.7 })), 0.88, 1.42, 0.02),
        );
        S[s.i].flag = c.put(s, flag, 0.3, S[s.i].y + 0.1, 1.95);
        flag.scale.setScalar(0.01);
        c.fx('bits', s.x, 2.7, 1.9, { count: 46, jitter: 0.2, spread: 4, vel: [0, 11, 0.6], gravity: 12, colors: ['#ff4fa0', '#ffe14d', '#3fd0ff', '#5cff9d', '#ffffff'], size: [0.14, 0.36], life: [0.9, 1.8], drag: 1 });
        c.sfx('tada', { vol: 0.35, pitch: 1 + s.i * 0.06 });
      }
    },
    bot(s) {
      if (not ? s.bot < 0.2 && c.t > c.T * 0.6 : c.t > 0.25 + s.bot * 0.9) this.press!(s);
    },
  };
}
function bangTex(): THREE.Texture {
  return canvasTex(512, 288, (g, w, h) => {
    g.fillStyle = '#ffe14d';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff3d5a';
    g.beginPath();
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * P * 2;
      const r = i % 2 ? 0.34 : 0.49;
      g.lineTo(w / 2 + Math.cos(a) * w * r, h / 2 + Math.sin(a) * h * r);
    }
    g.fill();
    write(g, 'BANG!', w / 2, h / 2 + 6, 116, '#ffffff', '#7a0f2a');
  });
}

// ═════════════════════════════ TÆL! ═════════════════════════════

const THINGS = ['🐱', '🎩', '🍩', '🚀', '⭐', '🦄', '🍓', '👑', '🐧', '🎈'];

/** With a glow behind it: a black hat has to be seen on a dark board, too. */
function thing(g: CanvasRenderingContext2D, e: string, x: number, y: number, px: number): void {
  g.font = `${px}px ${EMOJI}`;
  g.shadowColor = 'rgba(214, 226, 255, .95)';
  for (const blur of [0.34, 0.12]) {
    g.shadowBlur = px * blur;
    g.fillText(e, x, y);
  }
  g.shadowColor = 'transparent';
}

function tael(c: Ctx): Run {
  const [what, ...others] = shuffle([...THINGS]);
  const right = Math.floor(rand(3, 7 + c.hard + (c.speed > 1.3 ? 1 : 0)));
  const mix = 2 + c.hard;
  // three answers in a row, the right one anywhere
  const low = Math.max(1, right - Math.floor(rand(0, 3)));
  const options = [low, low + 1, low + 2];
  const area = { x: 60, y: 4, w: 1280, h: 272 };
  c.hint(`Hvor mange ${what}?`);
  const all = [...Array.from({ length: right }, () => what), ...Array.from({ length: mix }, (_, i) => others[i % 2])].map((e) => {
    const a = rand(0, 7);
    const v = 60 * c.speed + 34 + c.hard * 34;
    return { e, x: rand(area.x + 60, area.x + area.w - 60), y: rand(area.y + 50, area.y + area.h - 50), vx: Math.cos(a) * v, vy: Math.sin(a) * v, r: rand(-0.3, 0.3) };
  });
  // not on top of each other
  for (let k = 0; k < 80; k++) {
    for (const a of all) {
      for (const b of all) {
        if (a === b) continue;
        const [dx, dy] = [a.x - b.x, a.y - b.y];
        const d = Math.hypot(dx, dy) || 1;
        if (d < 104) {
          a.x = clamp(a.x + (dx / d) * 6, area.x + 50, area.x + area.w - 50);
          a.y = clamp(a.y + (dy / d) * 6, area.y + 44, area.y + area.h - 44);
        }
      }
    }
  }
  const back = c.skin('kort', () => new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w) => { g.fillStyle = '#5a2be0'; g.fillRect(0, 0, w, w); write(g, '?', w / 2, w / 2 + 8, 190, '#ffe14d', '#2a0f7a'); }), roughness: 0.5 }));
  const S = c.stands.map((s) => {
    const card = c.put(s, mesh(box(1.9, 1.9, 0.12, 0.06), back), 0, 2.7, 1.5);
    card.visible = false;
    return { card, shown: false };
  });
  const draw = (dt: number, reveal: boolean) =>
    c.screen((g, w, h) => {
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#2b1a78');
      bg.addColorStop(1, '#160b45');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      let n = 0;
      for (const o of all) {
        if (!reveal) {
          o.x += o.vx * dt;
          o.y += o.vy * dt;
          if ((o.x < area.x + 40 && o.vx < 0) || (o.x > area.x + area.w - 40 && o.vx > 0)) o.vx *= -1;
          if ((o.y < area.y + 40 && o.vy < 0) || (o.y > area.y + area.h - 40 && o.vy > 0)) o.vy *= -1;
        }
        g.save();
        g.translate(o.x, o.y);
        if (reveal && o.e !== what) g.globalAlpha = 0.2;
        g.rotate(o.r + Math.sin(c.t * 5 + o.x * 0.01) * 0.12);
        thing(g, o.e, 0, 4, 92);
        g.restore();
        if (reveal && o.e === what) write(g, String(++n), o.x + 34, o.y + 32, 46, '#ffe14d');
      }
      options.forEach((v, i) => {
        // (close together, and the numbers furthest in: there's somebody's tall hat in front of either end)
        const x = w / 2 + (i - 1) * 232;
        const side = i === 2 ? -1 : 1;
        const good = reveal && v === right;
        g.fillStyle = good ? '#17c964' : 'rgba(255,255,255,.14)';
        g.beginPath();
        g.roundRect(x - 111, h - 158, 222, 124, 34);
        g.fill();
        arrow(g, x - 50 * side, h - 96, 46, [0, 2, 3][i], good ? '#0c8a43' : ARROW_COLORS[[0, 2, 3][i]]);
        write(g, String(v), x + 52 * side, h - 92, 104, '#ffffff', '');
      });
    });
  draw(0, false);
  let told = false;
  return {
    tick(dt) {
      const over = c.t >= c.T - 0.02 || c.stands.every((s) => s.n > 0);
      if (over && !told) {
        // everybody shows their card at the same time
        told = true;
        for (const s of c.stands) {
          if (!s.n) {
            c.no(s);
            continue;
          }
          const q = S[s.i];
          q.shown = true;
          s.t = c.t;
          const v = options[s.n - 1];
          (q.card as THREE.Mesh).material = c.skin(`tal${v}${v === right}`, () => new THREE.MeshStandardMaterial({ map: canvasTex(256, 256, (g, w) => { g.fillStyle = v === right ? '#17c964' : '#f31260'; g.fillRect(0, 0, w, w); write(g, String(v), w / 2, w / 2 + 8, 190, '#ffffff', 'rgba(0,0,0,.35)'); }), roughness: 0.5 }));
          if (v === right) c.yes(s);
          else c.no(s);
        }
        c.sfx('stamp', { vol: 0.8 });
      }
      draw(dt, told);
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        if (s.ok === 0 && !s.n && s.flick >= 0 && s.flick !== 1) {
          s.n = [1, 0, 2, 3][s.flick];
          s.v = c.t;
          q.card.visible = true;
          c.sfx('lock', { vol: 0.6, pitch: 1 + s.i * 0.08 });
          c.rumble(s, 0.3, 70);
        }
        if (q.card.visible) {
          // in front of the tummy (above their heads it would cover the answers for the others), and up in the air when everybody has to show theirs
          const k = ease.outBack(clamp((c.t - s.v) / 0.28));
          const up = q.shown ? ease.outBack(clamp((c.t - s.t) / 0.3)) : 0;
          q.card.position.set(0, 2.2 + 0.5 * k + 3.65 * up, 1.5 - 0.75 * clamp(up));
          q.card.scale.setScalar(0.4 + 0.6 * k);
          q.card.rotation.y = q.shown ? P * 2 * (1 - ease.outCubic(clamp((c.t - s.t) / 0.4))) : 0;
          q.card.rotation.z = Math.sin(c.t * 4 + s.i) * 0.05;
          f.play(null);
          f.pose(
            q.shown
              ? { a0: [-0.35, 2.75], a1: [-0.35, 2.75], hx: s.ok === -1 ? 0.35 : -0.12, y: s.ok === 1 ? Math.abs(Math.sin(c.t * 9)) * 0.2 : 0 }
              : { a0: [-1.25, 0.12], a1: [-1.25, 0.12], hx: -0.05, hz: Math.sin(c.t * 4 + s.i) * 0.06 },
            damp(18, dt),
          );
        } else if (s.ok === 0) {
          // pointing along
          f.play(null);
          const j = Math.floor(c.t * 4 + s.i) % 2;
          f.pose({ a0: [-1.5 - j * 0.25, 0.1], a1: [0, 0.2], hx: -0.2, hy: Math.sin(c.t * 3 + s.i) * 0.5, ry: Math.sin(c.t * 3 + s.i) * 0.12 }, damp(14, dt));
        }
      }
    },
    bot(s) {
      if (!s.n && c.t > c.T * (0.4 + s.bot * 0.4)) s.flick = [0, 2, 3][s.bot > 0.25 ? options.indexOf(right) : (options.indexOf(right) + 1) % 3];
    },
  };
}

// ═════════════════════════════ GRIB! ═════════════════════════════

function grib(c: Ctx): Run {
  const Z = 1.35;
  const wicker = c.skin('kurv', () => new THREE.MeshStandardMaterial({ map: wickerTex(), roughness: 0.85, side: THREE.DoubleSide }));
  const rim = c.mat('#a5672f', 0.8);
  const n = 6;
  const need = 3;
  const fall = 1.25 / Math.pow(c.speed, 0.6);
  const S = c.stands.map((s) => {
    const basket = c.put(s, group(mesh(lathe([[0.0, 0], [0.62, 0.02], [0.8, 0.3], [0.92, 0.72]], 36), wicker), mesh(new THREE.TorusGeometry(0.93, 0.085, 10, 40).rotateX(P / 2), rim, 0, 0.74, 0)), 0, 2.35, Z);
    const boots = shuffle([0, 1, 2, 3, 4, 5]).slice(0, 2);
    let last = 0;
    const drops = Array.from({ length: n }, (_, i) => {
      const bad = boots.includes(i);
      let x = rand(-2, 2);
      if (Math.abs(x - last) < 0.9) x = clamp(last + (last > 0 ? -1 : 1) * rand(1, 2), -2, 2);
      last = x;
      const o = c.put(s, bad ? boot(c) : treat(c, i), x, 12, Z);
      o.visible = false;
      return { o, bad, x, at: 0.15 + (i * (c.T - fall - 0.35)) / (n - 1), state: 0, spin: rand(-4, 4) };
    });
    return { basket, drops, walk: 0, vx: 0 };
  });
  c.screen((g, w, h) => {
    g.fillStyle = '#ffb8dc';
    g.fillRect(0, 0, w, h);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `150px ${EMOJI}`;
    const y = h / 2 - 88;
    g.fillText('🧁', w * 0.14, y);
    g.fillText('🧁', w * 0.86, y);
    write(g, `GRIB ${need}!`, w / 2, y, 170, '#ffffff', '#b8237a');
    // (big, dark and with a picture: it has to be read with 160 pixels in four shades of green, too)
    const [bx, by, r] = [w * 0.26, h / 2 + 96, 74];
    g.font = `112px ${EMOJI}`;
    g.fillText('🥾', bx, by + 6);
    g.strokeStyle = '#e4002b';
    g.lineWidth = 20;
    g.beginPath();
    g.arc(bx, by, r, 0, P * 2);
    g.moveTo(bx - r * 0.7, by - r * 0.7);
    g.lineTo(bx + r * 0.7, by + r * 0.7);
    g.stroke();
    write(g, 'IKKE STØVLER', w * 0.61, by + 4, 104, '#5c0a3a', '');
  });
  return {
    tick(dt) {
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        const want = s.ok === -1 ? 0 : s.p.move.x * 7.2;
        q.vx += (want - q.vx) * damp(14, dt);
        s.v = clamp(s.v + q.vx * dt, -2.15, 2.15);
        if (Math.abs(s.v) >= 2.15) q.vx = 0;
        q.walk += Math.abs(q.vx) * dt * 2.6;
        f.root.position.x = s.x + s.v;
        const go = clamp(Math.abs(q.vx) / 5);
        if (s.ok !== -1) {
          f.play(null);
          const st = Math.sin(q.walk * 2);
          f.pose({ a0: [-1.25, -0.12], a1: [-1.25, -0.12], l0: [0, 0.05 + st * 0.35 * go], l1: [0, 0.05 - st * 0.35 * go], rz: -q.vx * 0.03, y: Math.abs(st) * 0.08 * go + (s.ok === 1 ? Math.abs(Math.sin(c.t * 8)) * 0.25 : 0), hx: s.ok === 1 ? -0.1 : -0.35 }, damp(22, dt));
        }
        q.basket.position.x = s.v;
        q.basket.position.y = 2.35 + f.body.position.y * SIZE;
        q.basket.rotation.z = -q.vx * 0.025 + Math.sin(c.t * 30) * s.w * 0.12;
        s.w = Math.max(0, s.w - dt * 4);
        for (const d of q.drops) {
          if (d.state === 2) continue;
          const k = (c.t - d.at) / fall;
          if (k < 0) continue;
          d.o.visible = true;
          const y = 12.5 - 9.5 * k * (0.55 + 0.45 * k);
          if (d.state === 0) {
            d.o.position.y = y;
            d.o.rotation.set(c.t * d.spin * 0.4, 0, c.t * d.spin * 0.6);
            if (y < 3.25 && Math.abs(d.x - s.v) < 1.02 && s.ok !== -1) {
              // plop, into the basket
              d.state = 2;
              s.w = 1;
              if (d.bad) {
                d.o.visible = false;
                s.n = Math.max(0, s.n - 1);
                c.pop(s, 'FØJ!', 'bad');
                f.mood('sad', 0.7);
                c.sfx('bump', { vol: 0.8, pitch: 0.7 });
                c.fx('smoke', s.x + s.v, 3.2, Z, { count: 8, spread: 1.4, vel: [0, 2, 0], colors: ['#9fc24a', '#6f8f2a'], size: [0.4, 1], life: [0.4, 0.9], drag: 2 });
              } else {
                s.n++;
                q.basket.add(d.o);
                const a = s.n * 2.2;
                d.o.position.set(Math.cos(a) * 0.36, 0.5 + s.n * 0.14, Math.sin(a) * 0.3);
                d.o.rotation.set(rand(-0.4, 0.4), 0, rand(-0.4, 0.4));
                f.mood('happy', 0.5);
                c.sfx('coin', { vol: 0.4, pitch: 0.9 + s.n * 0.12 });
                c.fx('glow', s.x + s.v, 3.3, Z, { count: 10, spread: 3, vel: [0, 3, 0], gravity: 8, colors: ['#ffe14d', '#ff9fd0'], size: [0.14, 0.34], life: [0.25, 0.6] });
                if (s.ok === 0 && s.n >= need) c.yes(s);
              }
            } else if (y < TOP + 0.3) {
              d.state = 1;
              d.o.position.y = TOP + 0.05;
              d.o.rotation.set(0, 0, 0);
              d.o.scale.set(1.35, 0.3, 1.35);
              if (!d.bad) {
                c.sfx('thud', { vol: 0.35, pitch: 1.5 });
                c.fx('bits', s.x + d.x, TOP + 0.2, Z, { count: 9, spread: 3, vel: [0, 3, 0], gravity: 14, colors: ['#ff9fd0', '#ffffff', '#c98a4b'], size: [0.1, 0.24], life: [0.3, 0.6] });
              }
            }
          }
        }
      }
    },
    bot(s) {
      const q = S[s.i];
      const d = q.drops.filter((x) => x.state === 0 && !x.bad && c.t > x.at - 0.15).sort((a, b) => a.at - b.at)[0];
          if (!d) return;
      const dx = d.x + (s.bot < 0.25 ? 1.3 : 0) - s.v;
      s.p.move.x = clamp(dx * 2.4, -1, 1) * (0.55 + s.bot * 0.45);
    },
  };
}
function wickerTex(): THREE.Texture {
  return canvasTex(256, 128, (g, w, h) => {
    g.fillStyle = '#b87c42';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < h; y += 16) {
      for (let x = -16; x < w; x += 32) {
        const o = (y / 16) % 2 ? 16 : 0;
        const gr = g.createLinearGradient(0, y, 0, y + 15);
        gr.addColorStop(0, '#e8b878');
        gr.addColorStop(1, '#a5672f');
        g.fillStyle = gr;
        g.beginPath();
        g.roundRect(x + o + 1, y + 1, 30, 14, 7);
        g.fill();
      }
    }
  }, { repeat: [4, 1] });
}
function treat(c: Ctx, i: number): THREE.Group {
  const icing = ['#ff7fb8', '#7be0ff', '#fff3d6', '#b48cff'][i % 4];
  return group(
    mesh(lathe([[0, 0], [0.3, 0], [0.42, 0.36]], 24), c.mat(['#d8203f', '#3d7bff', '#22a55e'][i % 3], 0.7), 0, -0.3, 0),
    mesh(lathe([[0.44, 0.06], [0.5, 0.16], [0.42, 0.3], [0.38, 0.33], [0.36, 0.44], [0.24, 0.55], [0.2, 0.62], [0.06, 0.78], [0, 0.8]], 28), c.mat(icing, 0.42), 0, 0, 0),
    mesh(new THREE.SphereGeometry(0.13, 16, 12), c.mat('#e3123d', 0.15), 0, 0.84, 0),
  );
}
function boot(c: Ctx): THREE.Group {
  const leather = c.mat('#5a3d28', 0.8);
  const sole = c.mat('#241a14', 0.9);
  return group(
    mesh(new THREE.CylinderGeometry(0.27, 0.25, 0.75, 20), leather, 0, 0.35, 0),
    mesh(new THREE.TorusGeometry(0.27, 0.06, 8, 24).rotateX(P / 2), c.mat('#7d5836', 0.8), 0, 0.72, 0),
    mesh(new THREE.SphereGeometry(0.29, 20, 14).scale(1.65, 0.85, 0.95), leather, 0.24, -0.02, 0),
    mesh(new THREE.SphereGeometry(0.3, 20, 14).scale(1.72, 0.3, 1), sole, 0.23, -0.18, 0),
  );
}

// ═════════════════════════════ SPIS! ═════════════════════════════

function spis(c: Ctx): Run {
  const z0 = 1.8;
  const high = 0.95;
  const N = 8;
  const S = c.stands.map((s) => {
    c.put(s, tableCloth(c, 1.55, high, s.p.color), 0, TOP, z0);
    const tower = c.put(s, kransekage(c, N), 0, TOP + high, z0);
    return { rings: tower.userData.rings as THREE.Object3D[], need: Math.max(6, Math.round(c.T * (2.6 - 0.5 * c.help(s)))), eaten: 0 };
  });
  const draw = () =>
    c.screen((g, w, h) => {
      g.fillStyle = '#7a4a10';
      g.fillRect(0, 0, w, h);
      // left, right, left, right
      const k = Math.sin(c.t * P * 4);
      arrow(g, w / 2 - 290, h / 2, 118 + 18 * clamp(-k), 0, ARROW_COLORS[0]);
      arrow(g, w / 2 + 290, h / 2, 118 + 18 * clamp(k), 3, ARROW_COLORS[3]);
      emoji(g, '😋', w / 2 + k * 14, h / 2 + 6, 230);
    });
  draw();
  const bite = (s: Stand, dir: number) => {
    const q = S[s.i];
    s.n++;
    s.w = dir;
    s.t = c.t;
    s.p.fig.mood(s.n % 2 ? 'effort' : 'happy', 0.4);
    c.sfx('bump', { vol: 0.35, pitch: 1.7 + (s.n % 3) * 0.12 });
    const top = TOP + high + 0.25 + (N - q.eaten) * 0.24;
    c.fx('bits', s.x + dir * 0.4, top, z0 + 0.2, { count: 9, jitter: 0.2, spread: 2.6, vel: [dir * 1.6, 3, 1], gravity: 14, colors: ['#e8b46a', '#fff6e2', '#c98a4b'], size: [0.09, 0.26], life: [0.35, 0.8] });
    const e = Math.floor((N * s.n) / q.need);
    while (q.eaten < e && q.eaten < N) {
      const r = q.rings[N - 1 - q.eaten++];
      r.visible = false;
      c.sfx('pop', { vol: 0.4, pitch: 0.9 + q.eaten * 0.08 });
      c.rumble(s, 0.3, 60);
    }
    if (q.eaten >= N) {
      c.yes(s);
      c.sfx('buzz', { vol: 0.35, pitch: 0.55, delay: 0.3 });
      c.pop(s, 'BØVS!', 'good');
    }
  };
  return {
    tick(dt) {
      draw();
      for (const s of c.stands) {
        const f = s.p.fig;
        if (s.ok === 0 && (s.flick === 0 || s.flick === 3)) {
          const dir = s.flick === 0 ? -1 : 1;
          if (dir !== s.w) bite(s, dir);
        }
        // the stomach grows
        const fat = 1 + 0.24 * clamp(s.n / S[s.i].need);
        f.body.scale.x += (fat - f.body.scale.x) * damp(8, dt);
        f.body.scale.z = f.body.scale.x;
        if (s.ok === 0) {
          const k = Math.exp(-(c.t - s.t) * 7);
          const deep = 0.12 + 0.3 * (S[s.i].eaten / N);
          f.play(null);
          f.pose({ rx: deep + k * 0.16, hx: 0.12 + k * 0.3, hz: -s.w * 0.3 * (0.4 + k), rz: -s.w * 0.13, hy: s.w * 0.35, a0: [-1.05, -0.05], a1: [-1.05, -0.05] }, damp(20, dt));
        }
      }
    },
    bot(s, dt) {
      s.v += dt * (S[s.i].need / c.T) * (0.85 + s.bot * 0.6);
      if (s.v > 1) {
        s.v -= 1;
        s.flick = s.w === -1 ? 3 : 0;
      }
    },
  };
}

// ═════════════════════════════ GØR SOM KURT! and the opposite ═════════════════════════════

function follow(c: Ctx, not: boolean): Run {
  const n = c.hard > 0 ? 4 : 3;
  const dirs: number[] = [];
  for (let i = 0; i < n; i++) {
    let d = Math.floor(rand(0, 4));
    if (d === dirs[i - 1]) d = (d + 1 + Math.floor(rand(0, 3))) % 4;
    dirs.push(d);
  }
  const D = (c.T - 0.15) / n;
  let k = -1;
  let since = 0;
  const pressed = c.stands.map(() => ({ dir: -1, t: -9 }));
  const NAMES = ['VENSTRE', 'NED', 'OP', 'HØJRE'];
  const draw = () =>
    c.screen((g, w, h) => {
      const bg = g.createLinearGradient(0, 0, w, h);
      bg.addColorStop(0, not ? '#5b0f6e' : '#0f3a8f');
      bg.addColorStop(1, not ? '#c22a7a' : '#1fa0c8');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.07)';
      for (let i = 0; i < 12; i++) {
        g.beginPath();
        g.moveTo(w / 2, h / 2);
        g.arc(w / 2, h / 2, 800, (i / 6) * P + c.t * 0.3, ((i + 0.5) / 6) * P + c.t * 0.3);
        g.fill();
      }
      if (k < 0) {
        write(g, not ? 'MODSAT!' : 'KLAR?', w / 2, h / 2, 180, '#ffffff');
        return;
      }
      const d = dirs[Math.min(k, n - 1)];
      const e = Math.exp(-since * 9);
      const [mx, my] = [[-1, 0], [0, 1], [0, -1], [1, 0]][d];
      kurtFace(g, w * 0.17 + mx * 40 * (1 - e), h / 2 + 4 + my * 34 * (1 - e), 1.35, not ? '#ff9ad5' : '#7ff6ff', 0, 'glad');
      arrow(g, w / 2 + mx * e * -60, h / 2 - 46 + my * e * -30, 146 * (1 + e * 0.12), d, ARROW_COLORS[d]);
      write(g, NAMES[d], w / 2, h - 62, 76, '#ffffff');
      for (let i = 0; i < n; i++) {
        g.fillStyle = i < k ? '#5cff9d' : i === k ? '#ffe14d' : 'rgba(255,255,255,.3)';
        g.beginPath();
        g.arc(w - 60, 70 + i * 74, 22, 0, 7);
        g.fill();
      }
    });
  draw();
  return {
    tick(dt) {
      const now = Math.floor((c.t - 0.12) / D);
      since += dt;
      if (now !== k && k < n) {
        // time's up for the last one
        if (k >= 0) for (const s of c.stands) if (s.ok === 0 && s.n <= k) c.no(s);
        k = now;
        since = 0;
        if (k < n) c.sfx('beep', { vol: 0.6, pitch: [0.8, 0.65, 1.2, 1][dirs[k]] });
        else for (const s of c.stands) if (s.ok === 0) c.yes(s);
      }
      draw();
      for (const s of c.stands) {
        const f = s.p.fig;
        const q = pressed[s.i];
        if (s.ok === 0 && s.flick >= 0 && k >= 0 && k < n && since > 0.08 && s.n === k) {
          const want = not ? 3 - dirs[k] : dirs[k];
          q.dir = s.flick;
          q.t = c.t;
          if (s.flick === want) {
            s.n = k + 1;
            c.sfx('click', { vol: 0.7, pitch: 1 + s.i * 0.1 });
            c.fx('glow', s.x, 4.2, 1.2, { count: 10, spread: 4, vel: [0, 2, 0], gravity: 5, colors: [ARROW_COLORS[s.flick], '#ffffff'], size: [0.15, 0.4], life: [0.25, 0.55] });
            if (s.n >= n) c.yes(s);
          } else c.no(s);
        }
        const held = c.t - q.t < Math.min(0.6, D * 0.8);
        if (s.ok >= 0 || held) {
          f.play(null);
          f.pose(held ? DANCE_POSES[q.dir] : { hx: -0.15, hy: Math.sin(c.t * 1.4 + s.i) * 0.15, y: Math.abs(Math.sin(c.t * 5)) * 0.05, a0: [-0.3, 0.45], a1: [-0.3, 0.45] }, damp(24, dt));
        } else f.play('dizzy');
      }
    },
    bot(s) {
      if (k < 0 || k >= n || s.n !== k || since < 0.28 + s.bot * 0.3) return;
      const want = not ? 3 - dirs[k] : dirs[k];
      s.flick = s.bot < 0.22 && k === n - 1 ? dirs[(k + 1) % n] : want;
    },
  };
}

// ═════════════════════════════ FIND KURT! ═════════════════════════════

function find(c: Ctx): Run {
  const z0 = 1.9;
  const high = 1.55;
  const top = TOP + high;
  const red = c.mat('#e02b4e', 0.25);
  const white = c.mat('#fff7ea', 0.35);
  const d = 0.4 / Math.pow(c.speed, 0.85);
  const swaps = Math.max(3, Math.floor((c.T * 0.56) / d));
  const S = c.stands.map((s) => {
    const w = 4.3;
    c.put(s, group(mesh(box(w, 0.22, 1.5, 0.1), c.mat('#7a4a24', 0.55), 0, high - 0.11, 0), mesh(box(w - 0.5, high - 0.3, 1.1, 0.08), c.mat(s.p.color, 0.6), 0, (high - 0.2) / 2, 0)), 0, TOP, z0);
    const signs = mesh(new THREE.PlaneGeometry(3.6, 0.95), c.skin('pile', () => new THREE.MeshStandardMaterial({ map: canvasTex(720, 190, (g) => [0, 2, 3].forEach((q, i) => arrow(g, 120 + i * 240, 90, 78, q, ARROW_COLORS[q]))), transparent: true, roughness: 0.5 })));
    signs.userData.noShadow = true;
    c.put(s, signs, 0, TOP + 0.72, z0 + 0.58);
    const cups = [0, 1, 2].map((i) =>
      c.put(
        s,
        group(
          mesh(lathe([[0.56, 0], [0.6, 0.02], [0.6, 0.1], [0.55, 0.14], [0.42, 1.12], [0.38, 1.18], [0, 1.18]], 36), red),
          mesh(lathe([[0.505, 0.45], [0.515, 0.46], [0.468, 0.8], [0.455, 0.8]], 36), white),
        ),
        (i - 1) * 1.3,
        top,
        z0,
      ),
    );
    const kurt = c.put(s, tinyKurt(c), 0, top, z0);
    const home = Math.floor(rand(0, 3));
    cups[home].position.y = top + 1.35;
    kurt.position.x = (home - 1) * 1.3;
    // where the cups go: slot[i] = where cup i is
    const slot = [0, 1, 2];
    const plan: [number, number][] = [];
    for (let i = 0; i < swaps; i++) {
      const a = Math.floor(rand(0, 3));
      plan.push([a, (a + 1 + Math.floor(rand(0, 2))) % 3]);
    }
    return { cups, kurt, home, slot, plan, step: 0, pick: -1 };
  });
  /** One swap is over. */
  const done = (q: { slot: number[]; plan: [number, number][]; step: number }) => {
    const [a, b] = q.plan[q.step++];
    q.slot.forEach((sl, i) => (q.slot[i] = sl === a ? b : sl === b ? a : sl));
  };
  let phase = 0; // 0 lid goes down, 1 round and round, 2 choose
  const down = 0.32;
  const draw = () =>
    c.screen((g, w, h) => {
      g.fillStyle = '#0c5a4a';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.08)';
      for (let i = 0; i < 9; i++) g.fillRect(i * 150, 0, 75, h);
      if (phase < 2) {
        kurtFace(g, w / 2 + Math.sin(c.t * 8) * 60, h / 2, 1.5, '#7ff6ff', 0);
      } else {
        write(g, 'HVOR ER JEG?', w / 2, 92, 112, '#ffffff');
        [0, 2, 3].forEach((q, i) => arrow(g, w / 2 + (i - 1) * 270, h / 2 + 74, 98, q, ARROW_COLORS[q]));
      }
    });
  draw();
  return {
    tick(dt) {
      const was = phase;
      phase = c.t < down ? 0 : c.t < down + swaps * d ? 1 : 2;
      if (phase === 2 && was !== 2) {
        c.sfx('bell', { vol: 0.5, pitch: 1.4 });
        c.hint('Vælg med pinden');
      }
      if (phase !== was || phase < 2) draw();
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        if (phase === 0) q.cups[q.home].position.y = top + 1.35 * (1 - ease.inCubic(clamp(c.t / down)));
        else if (phase === 1) {
          const u = (c.t - down) / d;
          const st = Math.min(swaps - 1, Math.floor(u));
          while (q.step < st) done(q);
          const k = ease.inOutSine(clamp(u - st));
          const [a, b] = q.plan[st];
          q.cups.forEach((cup, i) => {
            const sl = q.slot[i];
            const go = sl === a ? b : sl === b ? a : sl;
            cup.position.x = (sl + (go - sl) * k - 1) * 1.3;
            cup.position.z = z0 + (sl === a ? 1 : sl === b ? -1 : 0) * Math.sin(k * P) * 0.62;
            cup.position.y = top;
            cup.rotation.z = (go - sl) * -0.1 * Math.sin(k * P);
          });
          if (Math.random() < dt * 9) c.sfx('roll', { vol: 0.12, pitch: 1.6 });
        } else {
          while (q.step < swaps) done(q);
          q.cups.forEach((cup, i) => {
            cup.position.x = (q.slot[i] - 1) * 1.3;
            cup.position.z = z0;
            cup.rotation.z = 0;
          });
          if (s.ok === 0 && (s.flick === 0 || s.flick === 2 || s.flick === 3)) {
            const chosen = [0, -1, 1, 2][s.flick];
            q.pick = q.slot.indexOf(chosen);
            s.t = c.t;
            c.sfx('pop', { vol: 0.7, pitch: 1 + s.i * 0.08 });
            if (q.pick === q.home) c.yes(s);
            else c.no(s);
          }
        }
        q.kurt.position.x = q.cups[q.home].position.x;
        q.kurt.position.z = q.cups[q.home].position.z;
        q.kurt.visible = q.cups[q.home].position.y > top + 0.05;
        if (s.ok !== 0) {
          // up with the lids
          const k = ease.outBack(clamp((c.t - Math.max(s.t, 0)) / 0.25));
          if (q.pick >= 0) q.cups[q.pick].position.y = top + 1.35 * k;
          const late = ease.outBack(clamp((c.t - Math.max(s.t, 0) - 0.3) / 0.25));
          if (q.pick !== q.home) q.cups[q.home].position.y = top + 1.35 * late;
          q.kurt.position.y = top + (s.ok === 1 ? Math.abs(Math.sin(c.t * 10)) * 0.25 : 0);
          q.kurt.rotation.y = Math.sin(c.t * 7) * 0.4;
        } else {
          f.play(null);
          const x = phase === 1 ? q.cups[q.home].position.x : 0;
          f.pose({ rx: 0.2, hx: 0.35, hy: phase === 1 ? Math.sin(c.t * 7) * 0.4 : x * 0.2, a0: [-0.9, 0.3], a1: [-0.9, 0.3] }, damp(12, dt));
        }
      }
    },
    bot(s) {
      const q = S[s.i];
      if (phase < 2 || c.t < down + swaps * d + 0.25 + s.bot * 0.8) return;
      const sl = s.bot > 0.3 ? q.slot[q.home] : (q.slot[q.home] + 1) % 3;
      s.flick = [0, 2, 3][sl];
    },
  };
}

// ═════════════════════════════ SKÆNK! ═════════════════════════════

function skaenk(c: Ctx): Run {
  const [gx, gz] = [1.42, 1.1];
  const y0 = TOP + 0.62;
  const H = 2.35;
  const R0 = 0.62;
  const R1 = 0.86;
  const clear = c.skin('glas', glassMaterial);
  const lineMat = c.skin('streg', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 2.2, 0.75) }));
  const zone = c.skin('zone', () => new THREE.MeshBasicMaterial({ color: new THREE.Color(0.25, 1.5, 0.55), transparent: true, opacity: 0.5, side: THREE.DoubleSide, depthWrite: false }));
  const S = c.stands.map((s) => {
    const kid = c.kid(s);
    // raspberry fizz for the kids, champagne for the grown-ups
    const juice = c.skin(kid ? 'brus' : 'bobler', () => new THREE.MeshStandardMaterial({ color: kid ? '#ff2f6d' : '#ffb52e', roughness: 0.1, emissive: kid ? '#ff1f5a' : '#ff9a1f', emissiveIntensity: 0.3 }));
    const foam = c.mat(kid ? '#ffd0e0' : '#fff6dc', 0.7);
    c.put(s, mesh(lathe([[0.72, 0], [0.74, 0.05], [0.3, 0.12], [0.13, 0.2], [0.12, 0.45], [0.3, 0.58], [R0, 0.62]], 40), clear), gx, TOP, gz);
    const liquid = c.put(s, mesh(new THREE.CylinderGeometry(1, 1, 1, 40), juice), gx, y0, gz);
    const top = c.put(s, mesh(new THREE.CylinderGeometry(1, 1, 0.12, 40), foam), gx, y0, gz);
    const wall = c.put(s, mesh(lathe([[R0, 0], [(R0 + R1) / 2, H / 2], [R1, H], [R1 + 0.035, H + 0.03], [R1, H + 0.05]], 48), clear), gx, y0, gz);
    wall.renderOrder = 3;
    const line = rand(0.52, 0.86);
    const r = R0 + (R1 - R0) * line + 0.03;
    // the green band is where to stop
    const tol = 0.075 + 0.025 * c.help(s);
    const wide = (u: number) => R0 + (R1 - R0) * u + 0.02;
    const band = c.put(s, mesh(lathe([[wide(line - tol), -tol * H], [wide(line + tol), tol * H]], 48), zone), gx, y0 + line * H, gz);
    band.castShadow = false;
    band.renderOrder = 4;
    for (const u of [-tol, tol]) c.put(s, mesh(new THREE.TorusGeometry(wide(line + u), 0.03, 8, 56).rotateX(P / 2), lineMat), gx, y0 + (line + u) * H, gz).castShadow = false;
    const mark = c.put(s, mesh(new THREE.ConeGeometry(0.2, 0.42, 4), lineMat, 0, 0, 0, 0, 0, P / 2), gx + r + 0.42, y0 + line * H, gz);
    mark.castShadow = false;
    const col = kid ? '#e8274f' : '#1d6b3a';
    const bottle = group(
      mesh(lathe([[0, 0], [0.34, 0.02], [0.37, 0.1], [0.37, 0.95], [0.3, 1.2], [0.13, 1.5], [0.12, 1.72], [0.15, 1.74], [0.15, 1.82]], 28), c.mat(col, 0.12)),
      mesh(lathe([[0.375, 0.3], [0.38, 0.31], [0.38, 0.78], [0.375, 0.79]], 28), c.mat('#fff4d8', 0.7)),
    );
    c.put(s, bottle, gx - 0.6, 4.6, gz);
    const jet = c.put(s, mesh(new THREE.CylinderGeometry(0.075, 0.11, 1, 14), juice), gx, 3, gz);
    jet.visible = liquid.visible = top.visible = false;
    s.p.fig.root.position.x = s.x - 1.15;
    return { liquid, top, line, bottle, jet, tol, tip: 0, aim: 0, spill: 0, held: false };
  });
  const draw = () =>
    c.screen((g, w, h) => {
      g.fillStyle = '#3a1466';
      g.fillRect(0, 0, w, h);
      emoji(g, '🥂', w / 2 - 190, h / 2 - 8, 230);
      // held down while the ring fills, and let go in the green
      const [x, y, r] = [w / 2 + 190, h / 2 - 14, 104];
      const u = (c.t % 2.1) / 1.7;
      const at = (k: number) => k * P * 2 - P / 2;
      g.lineWidth = 26;
      g.lineCap = 'butt';
      const ring = (from: number, to: number, color: string) => {
        g.strokeStyle = color;
        g.beginPath();
        g.arc(x, y, r + 62, at(from), at(to));
        g.stroke();
      };
      ring(0, 1, 'rgba(255,255,255,.16)');
      ring(0.7, 0.92, '#1f9d55');
      ring(0, clamp(u, 0, 0.82), '#ffe14d');
      if (u >= 0.82) ring(0.7, 0.92, '#5cff9d');
      roundButton(g, c.a, x, y - 8, r, u > 0.02 && u < 0.82 ? 1 : 0);
    });
  draw();
  return {
    tick(dt) {
      draw();
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        const on = s.ok === 0 && s.p.a;
        q.tip += ((on ? 1 : 0) - q.tip) * damp(on ? 16 : 22, dt);
        // the first drops take a moment; then it runs faster and faster
        const pour = on && q.tip > 0.6;
        if (pour) {
          s.w += dt;
          s.v += (dt / (c.T * 0.62)) * (0.65 + Math.min(0.7, s.w * 0.45)) * 1.25;
        }
        if (s.ok === 0) {
          if (s.v >= 1.03) {
            // over the edge
            q.spill = 1;
            c.no(s);
            c.pop(s, 'UPS!', 'bad');
          } else if (q.held && !on && s.v > 0.05) {
            if (Math.abs(s.v - q.line) <= q.tol) {
              c.yes(s);
              c.pop(s, Math.abs(s.v - q.line) < 0.025 ? 'PERFEKT!' : 'SKÅL!', 'good');
            } else if (s.v > q.line) {
              c.no(s);
              c.pop(s, 'FOR MEGET!', 'bad');
            } else s.w = 0;
          }
          q.held = on;
        }
        const lv = Math.min(1, s.v);
        const rr = (R0 + (R1 - R0) * lv) * 0.94;
        q.liquid.scale.set((R0 * 0.94 + rr) / 2, Math.max(0.001, lv * H), (R0 * 0.94 + rr) / 2);
        q.liquid.position.y = y0 + (lv * H) / 2;
        q.liquid.visible = q.top.visible = lv > 0.01;
        q.top.scale.set(rr, 1 + (pour ? 0.7 : 0.2), rr);
        q.top.position.y = y0 + lv * H + 0.03;
        q.bottle.rotation.z = -0.5 - q.tip * 1.65;
        q.bottle.position.set(gx - 0.95 - 0.42 * q.tip, 3.85 + 0.65 * q.tip, gz);
        q.jet.visible = pour;
        if (pour) {
          const from = 4.05;
          const to = y0 + lv * H;
          q.jet.scale.set(1 + Math.sin(c.t * 40) * 0.12, Math.max(0.05, from - to), 1);
          q.jet.position.y = (from + to) / 2;
          if (Math.random() < dt * 34) c.fx('bits', s.x + gx, to + 0.1, gz, { count: 1, jitter: 0.3, spread: 1.2, vel: [0, 1.8, 0], gravity: 9, colors: [c.kid(s) ? '#ff9ab8' : '#ffe39a'], size: [0.06, 0.16], life: [0.2, 0.45] });
          if (Math.random() < dt * 14) c.sfx('bump', { vol: 0.06, pitch: 2 + lv * 1.6 });
        }
        if (q.spill > 0) {
          q.spill -= dt * 0.9;
          if (Math.random() < dt * 60) c.fx('bits', s.x + gx, y0 + H, gz, { count: 2, jitter: R1, spread: 1.6, vel: [0, 1.6, 0], gravity: 13, colors: [c.kid(s) ? '#ff5a8a' : '#ffc95a'], size: [0.12, 0.3], life: [0.4, 0.9] });
        }
        if (s.ok === 0) {
          f.play(null);
          f.pose({ a1: [-0.35, 1.95 + q.tip * 0.25], a0: [0, 0.3], hz: -0.12, hy: 0.5, hx: 0.1 + lv * 0.05, rz: -0.05 }, damp(16, dt));
        }
      }
    },
    bot(s) {
      const q = S[s.i];
      if (!q.aim) q.aim = q.line + (s.bot < 0.25 ? 0.16 : (s.bot - 0.6) * q.tol * 1.3);
      s.p.a = c.t > 0.2 && s.v < q.aim;
    },
  };
}

// ═════════════════════════════ BALANCÉR! ═════════════════════════════

function balancer(c: Ctx): Run {
  // (no higher: a fifth one would stand in front of the words on the screen)
  const wraps: [string, string][] = [['#ff3d6a', '#ffe14d'], ['#3d8bff', '#ffffff'], ['#ffb300', '#7a3cff'], ['#a04cff', '#5cff9d']];
  const n = wraps.length;
  const h = 0.8;
  const base = 4.98;
  const S = c.stands.map((s) => {
    s.p.fig.hat.visible = false;
    const boxes = wraps.map(([a, b], i) => {
      const w = 1.35 - i * 0.12;
      const paper = c.skin('papir' + i, () => new THREE.MeshStandardMaterial({ map: wrapTex(a, b, i), roughness: 0.42 }));
      const bow = c.mat(b, 0.3);
      const g = group(mesh(box(w, h * 0.96, w, 0.05), paper, 0, h / 2, 0), mesh(box(w * 1.02, h * 0.98, 0.2, 0.04), bow, 0, h / 2, 0), mesh(box(0.2, h * 0.98, w * 1.02, 0.04), bow, 0, h / 2, 0));
      if (i === n - 1) for (const x of [-1, 1]) g.add(mesh(new THREE.TorusGeometry(0.2, 0.075, 10, 24), bow, x * 0.21, h + 0.14, 0, 0.3, 0, x * 0.5));
      return c.put(s, g, 0, base + i * h, 0.05);
    });
    s.v = (Math.random() < 0.5 ? -1 : 1) * rand(0.03, 0.07);
    return { boxes, fall: false, vel: boxes.map(() => new THREE.Vector3()), gust: rand(0.8, 1.4) };
  });
  const draw = () =>
    c.screen((g, w, hh) => {
      g.fillStyle = '#0b6b6b';
      g.fillRect(0, 0, w, hh);
      // (all of it in the middle: the piles of presents stand in front of the rest)
      const lean = Math.sin(c.t * 3.2);
      thumbStick(g, w / 2, hh / 2, 118, lean);
      arrow(g, w / 2 - 226, hh / 2, 74 + 10 * clamp(-lean), 0, ARROW_COLORS[0]);
      arrow(g, w / 2 + 226, hh / 2, 74 + 10 * clamp(lean), 3, ARROW_COLORS[3]);
    });
  draw();
  return {
    tick(dt) {
      draw();
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        if (!q.fall) {
          // an upside-down pendulum: s.v = how much it leans, s.w = how fast
          const g = (2.6 + c.speed * 1.5) * (1 - 0.15 * c.help(s));
          s.w += (g * s.v + s.p.move.x * 5.6) * dt;
          if (s.ok === 0 && c.t > q.gust) {
            q.gust = c.t + rand(0.9, 1.7) / c.speed;
            const push = (Math.random() < 0.5 ? -1 : 1) * rand(0.35, 0.65);
            s.w += push;
            c.fx('smoke', s.x - Math.sign(push) * 2.2, 7, 0.4, { count: 5, jitter: 0.6, spread: 0.6, vel: [Math.sign(push) * 6, 0, 0], colors: ['#ffffff'], size: [0.3, 0.8], life: [0.25, 0.5], drag: 1 });
            c.sfx('whoosh', { vol: 0.16, pitch: 1.3 });
          }
          s.w *= 1 - 1.5 * dt;
          if (s.ok === 1) {
            s.w = 0;
            s.v *= 1 - 6 * dt;
          }
          s.v += s.w * dt;
          const lean = Math.abs(s.v);
          let [x, y] = [f.body.position.x * SIZE, base + f.body.position.y * SIZE];
          q.boxes.forEach((b, i) => {
            const a = -s.v * (0.35 + i * 0.36);
            b.position.set(x, y, 0.05);
            b.rotation.z = a;
            x += Math.sin(-a) * h;
            y += Math.cos(a) * h;
          });
          if (lean > 0.3) f.mood('wow', 0.2);
          f.play(null);
          f.pose({ a0: [0, 1.5 - s.v * 1.6 + Math.sin(c.t * 14) * lean * 0.6], a1: [0, 1.5 + s.v * 1.6 + Math.cos(c.t * 14) * lean * 0.6], sx: s.v * 0.35, rz: -s.v * 0.3, l0: [0, 0.12 + lean * 0.4], l1: [0, 0.12 + lean * 0.4] }, damp(18, dt));
          if (lean > 0.62 && s.ok === 0) {
            q.fall = true;
            q.vel.forEach((v, i) => v.set(Math.sign(s.v) * (1.2 + i * 1.5) + rand(-0.5, 0.5), rand(1, 3), rand(0.5, 3)));
            c.no(s);
            c.sfx('bump', { vol: 0.8, pitch: 0.8 });
            c.sfx('thud', { vol: 0.7, delay: 0.55 });
          }
        } else {
          q.boxes.forEach((b, i) => {
            const v = q.vel[i];
            v.y -= 22 * dt;
            b.position.addScaledVector(v, dt);
            b.rotation.x += v.z * dt * 0.9;
            b.rotation.z -= v.x * dt * 0.9;
            const ground = Math.hypot(b.position.x, b.position.z) < 2.5 ? TOP : 0;
            if (b.position.y < ground + 0.1 && v.y < 0) {
              b.position.y = ground + 0.1;
              if (v.y < -4) c.fx('bits', s.x + b.position.x, b.position.y + 0.3, b.position.z, { count: 7, spread: 3, vel: [0, 3, 0], gravity: 12, colors: ['#ffe14d', '#ff4fa0'], size: [0.1, 0.24], life: [0.3, 0.7] });
              v.y *= -0.3;
              v.x *= 0.6;
              v.z *= 0.6;
            }
          });
        }
      }
    },
    bot(s) {
      const good = s.bot > 0.25;
      s.p.move.x = clamp(-(s.v * (good ? 7 : 3) + s.w * (good ? 2.4 : 0.6)), -1, 1);
    },
  };
}
/** Glass you can see through, bright along the edges. */
function glassMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    vertexShader: 'varying vec3 vN, vV; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vV = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
    fragmentShader: `varying vec3 vN, vV;
      void main() {
        vec3 n = normalize(vN);
        float f = pow(1.0 - abs(dot(n, normalize(vV))), 2.2);
        // two tall windows, reflected
        float shine = (1.0 - smoothstep(0.0, 0.03, abs(n.x - 0.42) - 0.05)) + (1.0 - smoothstep(0.0, 0.02, abs(n.x + 0.62) - 0.03)) * 0.6;
        gl_FragColor = vec4(vec3(0.82, 0.93, 1.0) * (0.75 + shine * 0.5), 0.1 + f * 0.7 + shine * 0.42);
      }`,
  });
}
function wrapTex(a: string, b: string, i: number): THREE.Texture {
  return canvasTex(256, 256, (g, w) => {
    g.fillStyle = a;
    g.fillRect(0, 0, w, w);
    g.fillStyle = b;
    g.globalAlpha = 0.55;
    if (i % 3 === 0) for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) { g.beginPath(); g.arc(x * 56 + (y % 2) * 28, y * 56 + 20, 13, 0, 7); g.fill(); }
    else if (i % 3 === 1) for (let x = -w; x < w; x += 52) { g.beginPath(); g.moveTo(x, w); g.lineTo(x + 22, w); g.lineTo(x + 22 + w, 0); g.lineTo(x + w, 0); g.fill(); }
    else {
      g.font = `52px ${EMOJI}`;
      g.globalAlpha = 1;
      for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) { write(g, '★', x * 68 + 26 + (y % 2) * 30, y * 68 + 32, 46, b, ''); }
    }
  });
}

// ═════════════════════════════ LØB! ═════════════════════════════

function loeb(c: Ctx): Run {
  const snow = c.skin('sneball', () => new THREE.MeshStandardMaterial({ map: snowmanTex(), roughness: 0.9, bumpScale: 1 }));
  const carrot = c.mat('#ff7a1f', 0.6);
  const R = 2.7;
  const far = -5.4;
  const near = -3;
  const belt = c.skin('baand', () => new THREE.MeshStandardMaterial({ map: canvasTex(128, 256, (g, w, h) => { g.fillStyle = '#22263c'; g.fillRect(0, 0, w, h); g.fillStyle = '#ffe14d'; for (let y = 0; y < 4; y++) { g.beginPath(); g.moveTo(14, y * 64 + 12); g.lineTo(64, y * 64 + 44); g.lineTo(114, y * 64 + 12); g.lineTo(114, y * 64 + 28); g.lineTo(64, y * 64 + 60); g.lineTo(14, y * 64 + 28); g.fill(); } }, { repeat: [1, 1] }), roughness: 0.6 })) as THREE.MeshStandardMaterial;
  const S = c.stands.map((s) => {
    c.put(s, mesh(box(2.3, 0.14, 4.4, 0.06), c.mat('#c8d0e4', 0.25, 0.9)), 0, TOP + 0.05, -0.1);
    const b = c.put(s, mesh(new THREE.PlaneGeometry(1.9, 4.1).rotateX(-P / 2), belt), 0, TOP + 0.13, -0.1);
    b.castShadow = false;
    const ball = group(mesh(new THREE.SphereGeometry(R, 56, 36).rotateZ(P / 2), snow));
    // three angry faces, so there's always one to run from
    for (let i = 0; i < 3; i++) {
      const a = (i / 3) * P * 2;
      ball.add(mesh(new THREE.ConeGeometry(0.26, 1.2, 20).rotateX(P / 2), carrot, 0, -Math.sin(a) * (R + 0.45), Math.cos(a) * (R + 0.45), a, 0, 0));
    }
    const roll = c.put(s, group(ball), 0, R + 0.1, far);
    s.p.fig.root.position.y = TOP + 0.13;
    // 1 = far behind, 0 = got you
    s.v = 0.62;
    return { ball, roll, rate: (3.35 - 0.65 * c.help(s)) * Math.pow(c.speed, 0.5), step: 0, flat: 0, z: far };
  });
  const wind = Array.from({ length: 22 }, () => [Math.random(), Math.random(), rand(60, 220), rand(500, 900)]);
  const draw = () =>
    c.screen((g, w, h) => {
      g.fillStyle = '#1f6fb8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.35)';
      for (const [x, y, long, v] of wind) g.fillRect((((x * w + c.t * v) % (w + 260)) + w + 260) % (w + 260) - 240, y * h, long, 7);
      emoji(g, '🏃', w / 2 - 170, h / 2 - 8, 230);
      roundButton(g, c.a, w / 2 + 170, h / 2 - 24, 126, again(c.t));
    });
  draw();
  return {
    tick(dt) {
      draw();
      if (belt.map) belt.map.offset.y = (belt.map.offset.y + dt * 1.6) % 1;
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        s.w = Math.max(0, s.w - dt * 2.2);
        if (s.ok === 0) {
          s.v = Math.min(1, s.v - dt * q.rate * 0.115);
          if (s.v <= 0) {
            s.t = c.t;
            c.no(s);
            c.sfx('thud', { vol: 1, pitch: 0.7 });
            c.jolt(0.5);
          }
        }
        const z = far + (near - far) * (1 - clamp(s.v));
        if (s.ok === 0) q.z += (z - q.z) * damp(9, dt);
        else q.z += dt * (s.ok === 1 ? -4 : 13); // away, or right over
        q.roll.position.z = q.z;
        q.roll.position.y = R + 0.1 + (q.z > 7.4 ? -Math.pow(q.z - 7.4, 2) * 0.35 : 0) + Math.abs(Math.sin(c.t * 13 + s.i)) * 0.07;
        q.roll.visible = q.z < 17;
        q.ball.rotation.x += dt * (s.ok === 1 ? -1 : 5.5);
        if (Math.random() < dt * 26 && q.z < 8) c.fx('bits', s.x + rand(-1.2, 1.2), 0.3, q.z + 1.2, { count: 1, spread: 1.4, vel: [0, 2.6, 2], gravity: 11, colors: ['#ffffff', '#dff0ff'], size: [0.12, 0.34], life: [0.3, 0.7] });
        q.step += dt * (7 + s.w * 13);
        if (s.ok === -1) {
          // as flat as a pancake
          if (q.z > -1.4) q.flat = Math.min(1, q.flat + dt * 9);
          const back = clamp((c.t - s.t - 0.95) / 0.25);
          const k = q.flat * (1 - ease.outBack(back));
          f.root.scale.set(SIZE * (1 + 0.5 * k), SIZE * (1 - 0.93 * k), SIZE * (1 + 0.5 * k));
          f.play(q.flat > 0.5 && back <= 0 ? 'star' : back > 0 ? 'dizzy' : null);
        } else if (s.ok === 0) {
          f.play(null);
          f.animate(q.step, 1, false);
          f.root.position.z = 0.25 + s.v * 0.55;
          if (s.v < 0.3) f.mood('wow', 0.2);
          else if (s.w > 0.5) f.mood('effort', 0.2);
        }
      }
    },
    press(s) {
      s.n++;
      s.w = 1;
      s.v = Math.min(1, s.v + 0.115);
      c.sfx('tick', { vol: 0.4, pitch: 0.7 + (s.n % 2) * 0.15 });
      c.fx('smoke', s.x, TOP + 0.2, -0.4, { count: 2, jitter: 0.2, spread: 0.6, vel: [0, 0.7, -3], colors: ['#ffffff'], size: [0.2, 0.55], life: [0.2, 0.45], drag: 2 });
    },
    bot(s, dt) {
      s.t += dt * S[s.i].rate * (0.8 + s.bot * 0.5) + (s.t < 0 ? 9 : 0);
      if (s.t > 1) {
        s.t -= 1;
        this.press!(s);
      }
    },
  };
}
function snowmanTex(): THREE.Texture {
  return canvasTex(1024, 512, (g, w, h) => {
    g.fillStyle = '#c9d8ee';
    g.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(${150 + Math.random() * 60}, ${185 + Math.random() * 40}, 235, ${Math.random() * 0.16})`;
      g.beginPath();
      g.arc(rand(0, w), rand(0, h), rand(4, 26), 0, 7);
      g.fill();
    }
    // three angry faces on their way round (the ball rolls along the picture)
    g.fillStyle = '#16131f';
    for (let k = 0; k < 3; k++) {
      g.save();
      g.translate((k * w) / 3 + w / 4, h / 2);
      g.rotate(-P / 2);
      g.scale(1.25, 1);
      for (const s of [-1, 1]) {
        g.beginPath();
        g.arc(s * 58, -42, 22, 0, 7);
        g.fill();
        g.save();
        g.translate(s * 60, -80);
        g.rotate(s * 0.45);
        g.fillRect(-40, -8, 80, 16);
        g.restore();
      }
      for (let i = 0; i < 7; i++) {
        const a = P * (1.15 + (i / 6) * 0.7);
        g.beginPath();
        g.arc(Math.cos(a) * 78, 104 + Math.sin(a) * 46, 10, 0, 7);
        g.fill();
      }
      g.restore();
    }
  });
}

// ═════════════════════════════ LIST! ═════════════════════════════

function stille(c: Ctx): Run {
  const gold = c.mat(...GOLD);
  const from = -1.95;
  const to = 1.25;
  // asleep, one eye … awake!
  const plan: { t: number; open: boolean }[] = [];
  let t0 = 0;
  const f0 = 1 / Math.pow(c.speed, 0.6);
  for (let i = 0; t0 < c.T; i++) {
    const open = i % 2 === 1;
    plan.push({ t: t0, open });
    t0 += (open ? rand(0.65, 1) : i ? rand(0.75, 1.5) : rand(0.9, 1.4)) * f0;
  }
  const S = c.stands.map((s) => {
    c.put(s, group(mesh(lathe([[0.72, 0], [0.74, 0.08], [0.46, 0.2], [0.36, 0.5], [0.36, 1.5], [0.6, 1.66], [0.72, 1.76], [0.7, 1.84], [0, 1.84]], 36), c.mat('#f3ecff', 0.35)), mesh(new THREE.TorusGeometry(0.4, 0.06, 10, 32).rotateX(P / 2), gold, 0, 1.45, 0)), 2.25, TOP, 0.3);
    const prize = c.put(s, group(treat(c, 1)), 2.25, TOP + 2.24, 0.3);
    prize.scale.setScalar(1.25);
    s.p.fig.root.position.x = s.x + from;
    s.p.fig.root.rotation.y = 1.15;
    s.v = 0;
    return { prize, walk: s.i * 1.3, still: 0, need: c.T * (0.46 - 0.06 * c.help(s)), took: 0 };
  });
  let eye = 1;
  let open = false;
  let opened = -9;
  const draw = () =>
    c.screen((g, w, h) => {
      const danger = open ? 1 : 0;
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, danger ? '#7a0a22' : '#101a4a');
      bg.addColorStop(1, danger ? '#c8102e' : '#1f2f7a');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      kurtFace(g, w / 2, h / 2 + 4, 1.8, danger ? '#ff5a5a' : '#7ff6ff', eye, danger ? 'sur' : 'sover');
      if (!danger) for (let i = 0; i < 3; i++) write(g, 'Z', w / 2 + 310 + i * 78 + Math.sin(c.t * 2 + i) * 10, 190 - i * 54, 66 + i * 22, '#ffffff', '');
      else {
        write(g, 'STOP!', 210, h / 2, 124, '#ffffff', '#5a0010');
        write(g, 'STOP!', w - 210, h / 2, 124, '#ffffff', '#5a0010');
      }
    });
  draw();
  return {
    tick(dt) {
      const now = [...plan].reverse().find((x) => x.t <= c.t)!;
      const next = plan.find((x) => x.t > c.t);
      const was = open;
      open = now.open && c.stands.some((s) => s.ok === 0);
      if (open && !was) {
        opened = c.t;
        c.sfx('error', { vol: 0.6, pitch: 1.2 });
        c.jolt(0.1);
      }
      // a twitch, just before
      const soon = !open && next && next.open ? clamp(1 - (next.t - c.t) / 0.32) : 0;
      eye += ((open ? 0 : 1 - soon * 0.45) - eye) * damp(open ? 30 : 16, dt);
      draw();
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        const go = s.ok === 0 && s.p.a;
        if (go) {
          if (open && c.t - opened > 0.2 + 0.1 * c.help(s)) {
            c.no(s);
            c.pop(s, 'SET!', 'bad');
            s.t = c.t;
            c.fx('glow', s.x + f.root.position.x - s.x, 5.6, 0.6, { count: 16, spread: 5, vel: [0, 3, 0], gravity: 6, colors: ['#ff3d5a', '#ffffff'], size: [0.2, 0.5], life: [0.3, 0.7] });
          } else {
            s.v += dt / q.need;
            const w0 = q.walk;
            q.walk += dt * 5.4;
            if (Math.floor(w0 / P) !== Math.floor(q.walk / P)) c.sfx('tick', { vol: 0.25, pitch: 0.6 });
          }
        }
        f.root.position.x = s.x + from + (to - from) * clamp(s.v);
        if (s.ok === 0) {
          f.play(null);
          const k = Math.sin(q.walk);
          f.root.rotation.y = 1.15;
          if (open && !go) f.pose({ rx: 0.12, a0: [-1.4, 0.2], a1: [-0.5, 0.2], l0: [-0.55, 0], l1: [0.25, 0], hy: -0.9, y: 0.02 }, damp(20, dt));
          else f.pose({ rx: 0.24, a0: [-1.25 + k * 0.35, 0.05], a1: [-1.25 - k * 0.35, 0.05], l0: [k * 0.75, 0], l1: [-k * 0.75, 0], hy: -0.55, hx: -0.1, y: Math.abs(k) * 0.12 }, damp(20, dt));
          if (open) f.mood('wow', 0.2);
          if (s.v >= 1) {
            c.yes(s);
            s.t = c.t;
          }
        } else if (s.ok === -1) {
          f.root.rotation.y += (0 - f.root.rotation.y) * damp(12, dt);
          f.play('shock');
        } else {
          // mine!
          f.root.rotation.y += (0.1 - f.root.rotation.y) * damp(10, dt);
          q.took = Math.min(1, q.took + dt * 4);
          f.play(null);
          f.pose({ a0: [0, 2.7], a1: [0, 2.7], y: Math.abs(Math.sin(c.t * 8)) * 0.3, hx: -0.2 }, damp(16, dt));
          q.prize.position.set(THREE.MathUtils.lerp(2.25, to, q.took), THREE.MathUtils.lerp(TOP + 2.24, 6.3 + f.body.position.y * SIZE, q.took), 0.3);
        }
        if (q.took === 0) q.prize.rotation.y = c.t * 1.6;
      }
    },
    bot(s) {
      const late = s.bot < 0.22;
      s.p.a = !open || (late && c.t - opened < 0.6 && c.t > c.T * 0.3);
      if (s.bot > 0.8 && eye < 0.7) s.p.a = false;
    },
  };
}

// ═════════════════════════════ HAMR! ═════════════════════════════

function hamr(c: Ctx): Run {
  const N = 11;
  const gold = c.mat(...GOLD);
  const wood = c.mat('#8a5a2e', 0.7);
  const head = c.mat('#e02b4e', 0.35);
  const [tx, tz] = [1.35, -0.35];
  const y0 = TOP + 0.75;
  const gap = 0.56;
  const zone = (s: Stand) => N - (c.help(s) > 0.5 ? 3 : 2);
  const period = 1.35 / Math.pow(c.speed, 0.8);
  const S = c.stands.map((s) => {
    c.put(s, group(mesh(box(1.15, N * gap + 0.75, 0.34, 0.12), c.mat('#2a1b5e', 0.4), 0, (N * gap) / 2 + 0.2, 0), mesh(box(1.3, 0.24, 0.5, 0.1), gold, 0, N * gap + 0.5, 0)), tx, y0 - 0.35, tz);
    const lamps = Array.from({ length: N }, (_, i) => {
      const good = i >= zone(s);
      const m = new THREE.MeshBasicMaterial({ color: '#333333' });
      const l = c.put(s, mesh(box(0.8, gap * 0.74, 0.14, 0.06), m), tx, y0 + i * gap + 0.12, tz + 0.2);
      l.castShadow = false;
      return { m, on: 0, base: new THREE.Color(good ? '#3dff8f' : i > N * 0.45 ? '#ffb300' : '#ff4a4a') };
    });
    const bell = c.put(s, mesh(lathe([[0.5, 0], [0.46, 0.07], [0.33, 0.24], [0.26, 0.42], [0.1, 0.52], [0, 0.54]], 32), gold), tx, y0 + N * gap + 0.42, tz);
    c.put(s, group(mesh(new THREE.CylinderGeometry(0.62, 0.7, 0.3, 32), c.mat('#c8d0e4', 0.25, 0.9)), mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.12, 32), head, 0, 0.2, 0)), 0.55, TOP + 0.15, 1.55);
    const hammer = group(mesh(new THREE.CylinderGeometry(0.075, 0.085, 2.3, 14), wood, 0, 0.95, 0), mesh(new THREE.CylinderGeometry(0.42, 0.42, 1.15, 28).rotateZ(P / 2), head, 0, 2.05, 0));
    for (const x of [-1, 1]) hammer.add(mesh(new THREE.CylinderGeometry(0.45, 0.45, 0.14, 28).rotateZ(P / 2), gold, x * 0.52, 2.05, 0));
    c.put(s, hammer, -0.6, 3, 0.6);
    s.p.fig.root.position.x = s.x - 0.75;
    s.t = -9;
    return { lamps, bell, hammer, puck: 0, hit: -9, level: 0, ding: false, off: s.i * 0.23 };
  });
  const level = (s: Stand) => {
    const u = (((c.t + S[s.i].off) / period) % 1) * 2;
    return (u < 1 ? u : 2 - u) * (N - 0.01);
  };
  c.screen((g, w, h) => {
    g.fillStyle = '#ffb300';
    g.fillRect(0, 0, w, h);
    g.fillStyle = '#ff8a1f';
    for (let i = 0; i < 24; i += 2) {
      g.beginPath();
      g.moveTo(w / 2, h / 2);
      g.arc(w / 2, h / 2, 800, (i / 12) * P, ((i + 1) / 12) * P);
      g.fill();
    }
    // (between the towers: they stand in front of it)
    const [x, y] = [c.stands.length > 2 ? w * 0.605 : w / 2, h * 0.38];
    emoji(g, '🟢', x - 150, y, 150);
    write(g, '=', x - 4, y - 4, 120, '#ffffff', '#8a2a00');
    roundButton(g, c.a, x + 142, y - 8, 86, 0);
  });
  return {
    tick(dt) {
      for (const s of c.stands) {
        const q = S[s.i];
        const f = s.p.fig;
        const e = c.t - s.t;
        const swinging = e < 0.75;
        // the lamp that runs up and down, or the shot going up
        let lv = s.ok === 0 && !swinging ? level(s) : -1;
        if (e > 0.16 && e < 1.6) {
          const u = clamp((e - 0.16) / 0.26);
          lv = q.level * ease.outQuad(u);
          if (e > 0.5 && s.ok !== 1) lv = q.level * (1 - clamp((e - 0.5) / 0.25));
        }
        if (s.ok === 1 && q.ding) lv = N;
        q.lamps.forEach((l, i) => {
          const want = s.ok === 1 && q.ding ? 0.75 + 0.25 * Math.sin(c.t * 6 - i) : i <= lv ? (i > lv - 1 ? 1 : swinging ? 0.8 : 0.22) : 0.06;
          l.on += (want - l.on) * damp(want > l.on ? 60 : 16, dt);
          l.m.color.copy(l.base).multiplyScalar(0.1 + l.on * 1.35);
        });
        if (s.ok === 0 || swinging) {
          // up over the head, and DOWN
          const k = swinging ? (e < 0.16 ? ease.inCubic(e / 0.16) : 1 - ease.inOutSine(clamp((e - 0.34) / 0.4))) : 0;
          f.play(null);
          f.pose({ a0: [-2.75 + k * 1.75, -0.12], a1: [-2.75 + k * 1.75, -0.12], rx: -0.1 + k * 0.42, ry: 0.42, hx: k * 0.25, y: -k * 0.07 }, damp(40, dt));
          q.hammer.rotation.set(-0.45 + k * 2.05, 0.42, -0.12);
          q.hammer.position.set(-0.62 + k * 0.55, 4.45 - k * 2.3, 0.35 + k * 0.62);
          if (!swinging) q.hammer.position.y += Math.sin(c.t * 5 + s.i) * 0.05;
        } else if (s.ok === -1) q.hammer.visible = false;
        if (s.v > 0 && e > 0.15) {
          // it lands
          s.v = 0;
          c.sfx('thud', { vol: 1, pitch: 0.8 + q.level * 0.04 });
          c.sfx('swoosh-up', { vol: 0.35, pitch: 0.7 + q.level * 0.06 });
          c.jolt(0.18);
          c.rumble(s, 0.6, 90);
          c.fx('bits', s.x + 0.55, TOP + 0.5, 1.6, { count: 12, spread: 4, vel: [0, 4, 0], gravity: 14, colors: ['#ffe14d', '#ffffff'], size: [0.12, 0.3], life: [0.3, 0.6] });
        }
        // (a blow that lands in the very last moment counts, too: the judge doesn't wait for the lamp to get to the top)
        if (!q.ding && q.level >= zone(s) && (e > 0.4 || c.t >= c.T) && s.n > 0) {
          q.ding = true;
          c.yes(s);
          c.sfx('bell', { vol: 0.9, pitch: 1.2 });
          c.fx('glow', s.x + tx, y0 + N * gap + 0.8, tz + 0.3, { count: 30, spread: 6, vel: [0, 4, 1], gravity: 7, colors: ['#ffe14d', '#ffffff', '#3dff8f'], size: [0.2, 0.55], life: [0.4, 0.9] });
          q.hammer.visible = false;
        }
        q.bell.rotation.z = q.ding ? Math.sin(c.t * 24) * 0.25 * Math.exp(-(e - 0.4) * 1.5) : 0;
      }
    },
    press(s) {
      const q = S[s.i];
      if (c.t - s.t < 0.78 || q.ding) return;
      q.level = level(s);
      s.t = c.t;
      s.v = 1;
      s.n++;
      s.p.fig.mood('effort', 0.5);
      c.sfx('whoosh', { vol: 0.4, pitch: 0.9 });
      // so near …
      if (q.level < zone(s) && q.level > zone(s) - 1.3) c.pop(s, 'NÆSTEN!', 'info');
    },
    bot(s) {
      const want = s.bot > 0.3 ? zone(s) + 0.5 : zone(s) - 2;
      if (c.t > 0.5 + s.bot * 0.8 && Math.abs(level(s) - want) < 0.5) this.press!(s);
    },
  };
}

// ─────────────────────────────────────────────────────────────────────────────

export const MICROS: Micro[] = [
  { id: 'hop', secs: 4.8, colors: ['#3a2bc8', '#2a1a9a', 0], keepPose: true, make: hop },
  { id: 'duk', secs: 4.6, colors: ['#12a05a', '#0c7f45', 1], keepPose: true, make: duk },
  { id: 'pust', secs: 4.8, colors: ['#ff6fb0', '#f0489a', 2], make: pust },
  { id: 'trykikke', secs: 4.4, colors: ['#ffc21f', '#f0a800', 1], end: 'win', make: (c) => button(c, true) },
  { id: 'tryk', secs: 2.8, colors: ['#ffc21f', '#f0a800', 1], make: (c) => button(c, false) },
  { id: 'tael', secs: 5.6, colors: ['#7a3cff', '#5f22e0', 3], keepPose: true, make: tael },
  { id: 'grib', secs: 5.6, colors: ['#ff8fc8', '#ff6fb4', 5], keepPose: true, make: grib },
  { id: 'spis', secs: 4.8, colors: ['#ffb14a', '#ff9a24', 4], make: spis },
  { id: 'efterlign', secs: 4.4, colors: ['#1fa8d8', '#1590c0', 6], keepPose: true, make: (c) => follow(c, false) },
  { id: 'modsat', secs: 5, colors: ['#c8339a', '#a81f80', 6], keepPose: true, make: (c) => follow(c, true) },
  { id: 'find', secs: 6, colors: ['#12a58a', '#0c8a72', 3], make: find },
  { id: 'skaenk', secs: 5, colors: ['#8a3cff', '#7020e8', 2], make: skaenk },
  { id: 'balancer', secs: 5, colors: ['#18b0b0', '#109494', 4], end: 'win', keepPose: true, make: balancer },
  { id: 'loeb', secs: 4.6, colors: ['#4ab4ff', '#2f9cf0', 1], end: 'win', make: loeb },
  { id: 'stille', secs: 6.2, colors: ['#2a3aa8', '#1f2c8a', 5], keepPose: true, make: stille },
  { id: 'hamr', secs: 5.2, colors: ['#ff6a2a', '#f05010', 0], keepPose: true, make: hamr },
];
