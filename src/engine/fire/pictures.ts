import * as THREE from 'three';
import { textCanvas } from '../textures.ts';
import { pick } from '../util.ts';
import { type Ink, ink } from './sheet.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WORDS AND PICTURES IN THE SKY. Something is drawn on a canvas, and where
//  there's ink, there will be a star. Fire can't be dark: what's black in the
//  picture becomes a deep violet, and the outline is lit up, so that one can see
//  who it is from the other side of the lake.
// ─────────────────────────────────────────────────────────────────────────────

export interface Dot {
  /** Measured in heights of the picture, from its middle. */
  x: number;
  y: number;
  size: number;
  ink: Ink;
}

/** Points where `on` says yes, about `n` of them, evenly spread but not in rows. */
function sprinkle(w: number, h: number, n: number, on: (i: number) => boolean): { list: [number, number][]; gap: number } {
  let area = 0;
  for (let i = 0; i < w * h; i++) if (on(i)) area++;
  const gap = Math.max(1, Math.sqrt(area / Math.max(1, n)));
  const list: [number, number][] = [];
  let odd = 0;
  for (let y = gap / 2; y < h; y += gap * 0.87) {
    odd ^= 1;
    for (let x = (odd ? 0.25 : 0.75) * gap; x < w; x += gap * 1.15) {
      const px = x + (Math.random() - 0.5) * gap * 0.5;
      const py = y + (Math.random() - 0.5) * gap * 0.5;
      const i = Math.floor(py) * w + Math.floor(px);
      if (px >= 0 && px < w && py >= 0 && py < h && on(i)) list.push([px, py]);
    }
  }
  return { list, gap };
}

const words = new Map<string, Dot[]>();

/** A word, in one or more colours. */
export function wordDots(text: string, colors: string[]): Dot[] {
  const key = `${text}|${colors.join()}`;
  let dots = words.get(key);
  if (!dots) {
    // (there has to be room for the ring on top of an Å)
    const pad = 36;
    const c = textCanvas(text, { size: 220, padding: pad });
    const { data, width: w, height: h } = c.getContext('2d')!.getImageData(0, 0, c.width, c.height);
    const unit = h - pad * 2 + 20;
    const { list, gap } = sprinkle(w, h, Math.min(4600, 1000 + [...text].length * 480), (i) => data[i * 4 + 3] > 128);
    const inks = colors.map(ink);
    dots = list.map(([x, y]) => ({ x: (x - w / 2) / unit, y: (h / 2 - y) / unit, size: (gap / unit) * 2.3, ink: pick(inks) }));
    // (the same words come back all evening)
    if (words.size > 40) words.clear();
    words.set(key, dots);
  }
  return dots;
}

const hsl = { h: 0, s: 0, l: 0 };
const c = new THREE.Color();
/** A colour of paint as a colour of fire. */
function burning(r: number, g: number, b: number, edge: boolean, power: number): Ink {
  c.setRGB(r / 255, g / 255, b / 255, THREE.SRGBColorSpace).getHSL(hsl, THREE.SRGBColorSpace);
  if (hsl.l < 0.2) c.setHSL(0.7, 0.75, edge ? 0.55 : 0.2, THREE.SRGBColorSpace);
  else c.setHSL(hsl.h, Math.min(1, hsl.s * 1.35), edge ? Math.max(0.62, hsl.l) : Math.min(0.72, Math.max(0.3, hsl.l * 0.92)), THREE.SRGBColorSpace);
  const k = edge ? 235 : 120 * power;
  return [Math.round(c.r * k), Math.round(c.g * k), Math.round(c.b * k)];
}

const seen = new WeakMap<HTMLCanvasElement, Dot[]>();

/**
 * A picture on a transparent background. (Drawn once: the next time one asks for the
 * same canvas, one gets the same dots.) `power`: how brightly it burns. A photograph
 * needs more dots and more light than a drawing.
 */
export function pictureDots(pic: HTMLCanvasElement, n = 6400, power = 1): Dot[] {
  let dots = seen.get(pic);
  if (dots) return dots;
  const h = 300;
  const w = Math.max(1, Math.round((h * pic.width) / pic.height));
  const small = document.createElement('canvas');
  small.width = w;
  small.height = h;
  const g = small.getContext('2d', { willReadFrequently: true })!;
  g.drawImage(pic, 0, 0, w, h);
  const d = g.getImageData(0, 0, w, h).data;
  const on = (i: number) => d[i * 4 + 3] > 140;
  const light = (i: number) => d[i * 4] * 0.3 + d[i * 4 + 1] * 0.59 + d[i * 4 + 2] * 0.11;
  // the outline, and where something light meets something dark: eyes, mouths, buttons
  const edge = new Uint8Array(w * h);
  const R = 2;
  for (let y = R; y < h - R; y++) {
    for (let x = R; x < w - R; x++) {
      const i = y * w + x;
      if (!on(i)) continue;
      const near = [i - R, i + R, i - R * w, i + R * w];
      if (near.some((j) => !on(j))) edge[i] = 1;
      else if (near.some((j) => light(i) - light(j) > 46)) edge[i] = 2;
    }
  }
  const body = sprinkle(w, h, n * 0.68, on);
  const line = sprinkle(w, h, n * 0.32, (i) => edge[i] === 1);
  const inner = sprinkle(w, h, n * 0.12, (i) => edge[i] === 2);
  const dot = (list: [number, number][], size: number, bright: boolean): Dot[] =>
    list.map(([x, y]) => {
      const i = (Math.floor(y) * w + Math.floor(x)) * 4;
      return { x: (x - w / 2) / h, y: 0.5 - y / h, size, ink: burning(d[i], d[i + 1], d[i + 2], bright, power) };
    });
  dots = [
    ...dot(body.list, (body.gap / h) * (power > 1 ? 2.5 : 1.9), false),
    ...dot(line.list, Math.min(0.02, (line.gap / h) * 2.4), true),
    ...dot(inner.list, Math.min(0.016, (inner.gap / h) * 2), true),
  ];
  seen.set(pic, dots);
  return dots;
}
