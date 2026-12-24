import { CONFIG, type TeamId } from '../config.ts';
import { rand } from '../engine/util.ts';
import { kurtSvg } from '../ui/kurt.ts';
import type { HostPhoto } from './photos.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  FOR PRINTING ON PAPER: the right part of a photograph, dots like in a
//  newspaper, headlines that fill their space, and paper that isn't quite clean.
//  (The people in the photographs are never changed: only cropped and printed.)
// ─────────────────────────────────────────────────────────────────────────────

export type Pen = CanvasRenderingContext2D;

export function sheetOf(w: number, h: number): [HTMLCanvasElement, Pen] {
  const c = document.createElement('canvas');
  c.width = Math.round(w);
  c.height = Math.round(h);
  return [c, c.getContext('2d')!];
}

/** Let the show breathe between two heavy bits of work. */
export const breathe = () => new Promise<void>((r) => window.setTimeout(r, 0));

/**
 * As much of a photograph as fits this shape, with the most important place well
 * inside it. `zoom` 2 = half as much, closer up.
 */
export function cut(p: HostPhoto, w: number, h: number, zoom = 1): HTMLCanvasElement {
  const [c, g] = sheetOf(w, h);
  const { pic, focus } = p;
  const k = Math.max(w / pic.width, h / pic.height) * zoom;
  const [sw, sh] = [w / k, h / k];
  // (a face looks best a little above the middle)
  const x = Math.min(pic.width - sw, Math.max(0, focus[0] * pic.width - sw / 2));
  const y = Math.min(pic.height - sh, Math.max(0, focus[1] * pic.height - sh * 0.44));
  g.imageSmoothingQuality = 'high';
  g.drawImage(pic, x, y, sw, sh, 0, 0, c.width, c.height);
  return c;
}

/** How bright a picture is, from its darkest to its brightest (0–255). Half a percent at each end doesn't count. */
function levels(d: Uint8ClampedArray): [number, number] {
  const count = new Uint32Array(256);
  let n = 0;
  for (let i = 0; i < d.length; i += 28, n++) count[(d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) >> 8]++;
  let [lo, hi, sum] = [0, 255, 0];
  while (lo < 254 && (sum += count[lo]) < n * 0.005) lo++;
  sum = 0;
  while (hi > lo + 1 && (sum += count[hi]) < n * 0.005) hi--;
  return [lo, hi];
}

/** Print it in one ink: `step` pixels between the dots, `dots` = how much of a dot pattern it is (0 = a fine photograph). */
export async function print(c: HTMLCanvasElement, o: { ink: [number, number, number]; paper: [number, number, number]; step?: number; dots?: number; light?: number }): Promise<void> {
  const g = c.getContext('2d', { willReadFrequently: true })!;
  const { width: w, height: h } = c;
  const img = g.getImageData(0, 0, w, h);
  const d = img.data;
  const [lo, hi] = levels(d);
  const { ink, paper, step = 7, dots = 0.6, light = 0.86 } = o;
  const turn = Math.PI / step;
  for (let y = 0; y < h; y++) {
    if (y % 160 === 159) await breathe();
    for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      let v = ((d[i] * 54 + d[i + 1] * 183 + d[i + 2] * 19) / 256 - lo) / (hi - lo);
      v = v <= 0 ? 0 : v >= 1 ? 1 : v ** light;
      // a grid of dots at 45°: dark places have large ones
      const s = (Math.cos((x + y) * turn) * Math.cos((x - y) * turn) + 1) / 2;
      const dot = Math.min(1, Math.max(0, (v - s) * 3.2 + 0.5));
      const k = v * (1 - dots) + dot * dots;
      d[i] = ink[0] + (paper[0] - ink[0]) * k;
      d[i + 1] = ink[1] + (paper[1] - ink[1]) * k;
      d[i + 2] = ink[2] + (paper[2] - ink[2]) * k;
    }
  }
  g.putImageData(img, 0, 0);
}

/** Split a text into `n` lines that are as equally long as possible. */
function balance(widths: number[], space: number, n: number): number[] {
  const m = widths.length;
  // best[k][i]: the widest line when the first i words are on k lines
  const best = [[0, ...new Array<number>(m).fill(Infinity)]];
  const from: number[][] = [[]];
  for (let k = 1; k <= n; k++) {
    best.push(new Array<number>(m + 1).fill(Infinity));
    from.push(new Array<number>(m + 1).fill(0));
    for (let i = k; i <= m; i++) {
      let w = -space;
      for (let j = i - 1; j >= k - 1; j--) {
        w += widths[j] + space;
        const v = Math.max(w, best[k - 1][j]);
        if (v < best[k][i]) [best[k][i], from[k][i]] = [v, j];
      }
    }
  }
  const ends = [m];
  for (let k = n; k > 1; k--) ends.unshift(from[k][ends[0]]);
  return ends;
}

/** A headline: broken where it becomes largest inside w × h. Gives back the lines and the size of the letters. */
export function fill(g: Pen, text: string, font: (px: number) => string, w: number, h: number, o: { lines?: number; lead?: number; most?: number } = {}): { lines: string[]; px: number; lead: number } {
  const { lines: most = 4, lead = 1, most: cap = 400 } = o;
  const words = text.trim().split(/\s+/);
  g.font = font(100);
  const widths = words.map((x) => g.measureText(x).width);
  const space = g.measureText(' ').width;
  let out = { lines: [text], px: 10, lead };
  for (let n = 1; n <= Math.min(most, words.length); n++) {
    const ends = balance(widths, space, n);
    const lines = ends.map((e, i) => words.slice(i ? ends[i - 1] : 0, e).join(' '));
    const wide = Math.max(...lines.map((l) => g.measureText(l).width));
    const px = Math.min(cap, (w / wide) * 100, h / (n * lead));
    if (px > out.px * 1.02) out = { lines, px, lead };
  }
  return out;
}

/** Plain text in a column, straight in both sides. Gives back where it ended; stops at `bottom`. */
export function column(g: Pen, text: string, x: number, y: number, w: number, lead: number, bottom: number): number {
  const words = text.split(/\s+/);
  let line: string[] = [];
  const put = (last: boolean) => {
    if (y + lead > bottom) return;
    const free = w - line.reduce((s, t) => s + g.measureText(t).width, 0);
    const gap = last || line.length < 2 ? g.measureText(' ').width : free / (line.length - 1);
    let at = x;
    for (const t of line) {
      g.fillText(t, at, y);
      at += g.measureText(t).width + gap;
    }
    y += lead;
  };
  for (const t of words) {
    if (line.length && g.measureText([...line, t].join(' ')).width > w) {
      put(false);
      line = [];
    }
    line.push(t);
  }
  put(true);
  return y;
}

/** Fibres, stains and darker edges. `age` 0–1. */
export function wear(g: Pen, w: number, h: number, age: number, color = '90,60,20'): void {
  g.save();
  g.globalCompositeOperation = 'multiply';
  for (let i = 0; i < 5 + age * 16; i++) {
    const [x, y, r] = [rand(0, w), rand(0, h), rand(0.05, 0.3) * w];
    const s = g.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, `rgba(${color},${0.1 * age})`);
    s.addColorStop(0.7, `rgba(${color},${0.07 * age})`);
    s.addColorStop(1, `rgba(${color},0)`);
    g.fillStyle = s;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  g.lineWidth = Math.max(1, w / 1400);
  for (let i = 0; i < w * 1.1; i++) {
    const [x, y, a, l] = [rand(0, w), rand(0, h), rand(0, 6.3), rand(3, 16) * (w / 1000)];
    g.strokeStyle = `rgba(${color},${rand(0.03, 0.13) * (0.5 + age)})`;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * l, y + Math.sin(a) * l);
    g.stroke();
  }
  const edge = g.createRadialGradient(w / 2, h / 2, Math.min(w, h) * 0.42, w / 2, h / 2, Math.hypot(w, h) * 0.56);
  edge.addColorStop(0, `rgba(${color},0)`);
  edge.addColorStop(1, `rgba(${color},${0.22 + 0.4 * age})`);
  g.fillStyle = edge;
  g.fillRect(0, 0, w, h);
  g.restore();
}

/** Kurt, smiling, as something that can be drawn on a canvas (220 × 260). */
export async function kurtPicture(): Promise<HTMLImageElement> {
  const img = new Image();
  img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(kurtSvg().replace('<svg ', '<svg width="880" height="1040" ').replace('class="k-mouth"', 'display="none"'))}`;
  await img.decode().catch(() => {});
  return img;
}

const nameOf = (key: string): string => CONFIG.teams[key.replace(/\d+$/, '') as TeamId]?.members[Number(/\d+$/.exec(key)?.[0] ?? 0)] ?? '';

/** "Karla", "Karla og Mette", "Børnene", "Hele familien" – or nothing, if nobody has been chosen. */
export function namesOf(who: readonly string[]): string {
  const names = who.map(nameOf).filter(Boolean);
  if (names.length < 2) return names[0] ?? '';
  const teams = new Set(who.map((k) => k.replace(/\d+$/, '') as TeamId));
  if (teams.size === 1) {
    const team = CONFIG.teams[[...teams][0]];
    if (names.length === team.members.length && names.length > 2) return team.name;
  }
  if (names.length > 3) return 'Hele familien';
  return `${names.slice(0, -1).join(', ')} og ${names[names.length - 1]}`;
}
