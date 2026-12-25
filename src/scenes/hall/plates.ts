import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { CONFIG } from '../../config.ts';
import { word } from './films.ts';
import type { Plate } from './machine.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What a plate can look like besides its number: who won it, a golden one (the
//  hidden DOBBELT OP), and one that somebody has taken a bite of.
// ─────────────────────────────────────────────────────────────────────────────

type G = CanvasRenderingContext2D;
const TAU = Math.PI * 2;
/** `k` of the way from one colour to another. */
const mix = (a: string, b: string, k: number): string => `#${new THREE.Color(a).lerp(new THREE.Color(b), k).getHexString()}`;

/** Smoked glass with a light along the edge. Two teams share it: one from each corner. */
function glass(g: G, w: number, h: number, colors: readonly string[]): void {
  const list = colors.length ? colors : ['#5b5478'];
  const back = g.createLinearGradient(0, 0, w, h * 0.35);
  list.forEach((c, i) => {
    const from = i / list.length;
    back.addColorStop(from ? from + 0.02 : 0, mix(c, '#0b0518', 0.58));
    back.addColorStop(i === list.length - 1 ? 1 : (i + 1) / list.length - 0.02, mix(c, '#0b0518', 0.7));
  });
  g.fillStyle = back;
  g.fillRect(0, 0, w, h);
  // darker towards the bottom, and a soft lamp behind whoever is on it
  const down = g.createLinearGradient(0, 0, 0, h);
  down.addColorStop(0, 'rgba(6,2,16,0)');
  down.addColorStop(1, 'rgba(6,2,16,.55)');
  g.fillStyle = down;
  g.fillRect(0, 0, w, h);
  g.fillStyle = 'rgba(255,255,255,.08)';
  g.beginPath();
  g.roundRect(26, 14, w - 52, 22, 11);
  g.fill();
  const edge = g.createLinearGradient(0, 0, w, 0);
  list.forEach((c, i) => {
    edge.addColorStop(i / list.length, c);
    edge.addColorStop((i + 1) / list.length, c);
  });
  g.lineWidth = 9;
  g.strokeStyle = edge;
  g.globalAlpha = 0.8;
  g.beginPath();
  g.roundRect(11, 11, w - 22, h - 22, 40);
  g.stroke();
  g.globalAlpha = 1;
}

export interface Head {
  color: string;
  pic: HTMLCanvasElement;
}

/** It has been played: those who won it look out of round windows. */
export function playedPlate(p: Plate, teams: readonly TeamId[], heads: readonly Head[]): void {
  p.paint((g, w, h) => {
    glass(g, w, h, teams.map((t) => CONFIG.teams[t].color));
    if (!heads.length) {
      // (nobody won it, or it was saved before we remembered who did)
      const text = !teams.length ? '–' : teams.length > 1 ? 'BEGGE' : CONFIG.teams[teams[0]].name.toUpperCase();
      word(g, text, w / 2, h / 2 + 8, 130, teams.length ? '#fff6e0' : '#8a82ab', { line: 20, edge: '#0b0518', wide: w - 90 });
      return;
    }
    const n = heads.length;
    const d = Math.min(226, (w - 56) / n - 8);
    const step = Math.min(d + 34, (w - 40 - d) / Math.max(1, n - 1));
    heads.forEach(({ color, pic }, i) => {
      const x = w / 2 + (i - (n - 1) / 2) * step;
      const y = h / 2 + 3;
      const r = d / 2;
      const lamp = g.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
      lamp.addColorStop(0, mix(color, '#ffffff', 0.45));
      lamp.addColorStop(1, mix(color, '#0b0518', 0.2));
      g.save();
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fillStyle = lamp;
      g.fill();
      g.clip();
      // (the picture is a bust: its shoulders go out of the window at the bottom)
      const s = d * 1.1;
      g.drawImage(pic, x - s / 2, y + r - s * 0.97, s, s);
      g.restore();
      g.beginPath();
      g.arc(x, y, r - 1, 0, TAU);
      g.lineWidth = 9;
      g.strokeStyle = mix(color, '#ffffff', 0.35);
      g.stroke();
    });
  });
}

/** It was this one all the time! */
export function goldPlate(p: Plate, value: number): void {
  p.paint((g, w, h) => {
    const back = g.createLinearGradient(0, 0, 0, h);
    back.addColorStop(0, '#ffe88a');
    back.addColorStop(0.5, '#f7b51d');
    back.addColorStop(1, '#c97a08');
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w / 2, h / 2);
    g.fillStyle = 'rgba(255,250,214,.34)';
    for (let i = 0; i < 16; i++) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos(((i - 0.24) / 16) * TAU) * w, Math.sin(((i - 0.24) / 16) * TAU) * w);
      g.lineTo(Math.cos(((i + 0.24) / 16) * TAU) * w, Math.sin(((i + 0.24) / 16) * TAU) * w);
      g.fill();
    }
    g.restore();
    g.lineWidth = 9;
    g.strokeStyle = '#fff6cf';
    g.beginPath();
    g.roundRect(11, 11, w - 22, h - 22, 40);
    g.stroke();
    word(g, String(value), w / 2, h / 2 + 11, 226, '#ffffff', { line: 44, edge: '#6b2c02' });
  });
}

/** Somebody has been hungry: three bites out of the upper right corner, and some crumbs. */
export function bitePlate(p: Plate): void {
  const g = p.canvas.getContext('2d')!;
  // (paint() begins with a clean canvas: what's on it now has to be kept)
  const now = document.createElement('canvas');
  now.width = p.canvas.width;
  now.height = p.canvas.height;
  now.getContext('2d')!.drawImage(p.canvas, 0, 0);
  p.paint((_g, w, h) => {
    g.drawImage(now, 0, 0);
    const bites: [number, number, number][] = [[w + 6, -10, 96], [w - 92, 4, 58], [w - 14, 96, 58], [w - 66, 52, 50]];
    for (const [x, y, r] of bites) {
      // the edge of the glass, and then nothing
      g.beginPath();
      g.arc(x, y, r + 7, 0, TAU);
      g.fillStyle = 'rgba(255,255,255,.5)';
      g.fill();
    }
    g.fillStyle = '#04020a';
    for (const [x, y, r] of bites) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
    g.fillStyle = 'rgba(255,255,255,.75)';
    for (const [x, y, r] of [[w - 178, 40, 5], [w - 150, 78, 4], [w - 96, 150, 5], [w - 60, 176, 3.5]]) {
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
    }
  });
}
