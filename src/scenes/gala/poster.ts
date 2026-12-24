import { CONFIG, type TeamId } from '../../config.ts';
import { KAARING_TEKST as T } from '../../content/kaaring.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp, formatPoints } from '../../engine/util.ts';
import type { Mood } from '../../figures/face.ts';
import type { Emote } from '../../figures/figure.ts';
import { cutOut } from '../../figures/portrait.ts';
import { Rng } from '../../games/kit.ts';
import { kurtSvg } from '../../ui/kurt.ts';
import { savedPhoto } from '../photo.ts';
import { type Given, prizes } from './awards.ts';
import { winner } from './count.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE POSTER: everything that happened tonight on one sheet of A4, for the
//  fridge. Who won, how they looked before and after, and what each of them was
//  given a prize for. It's drawn from what the show remembers, so it can be made
//  again at any time – also after a reload, and in print size.
// ─────────────────────────────────────────────────────────────────────────────

/** A4. Everything below is measured in these. */
const W = 1654;
const H = 2339;
/** Room for the frame with the bulbs. */
const EDGE = 92;

type G = CanvasRenderingContext2D;
type Pic = HTMLCanvasElement | HTMLImageElement | ImageBitmap;

const TAU = Math.PI * 2;
const GOLD = ['#fff6cf', '#ffd65e', '#f0a62a', '#c97a12'];
const NIGHT = '#170838';
const PARTY = ['#ff9f1c', '#3d8bff', '#ffd23f', '#ff5a8a', '#7fe0a0', '#ffffff', '#b45cff'];
/** Everybody strikes a different pose on their card. */
const POSES: { pose: Emote; beat: number; mood: Mood; turn: number }[] = [
  { pose: 'cheer', beat: 0.5, mood: 'happy', turn: 0.3 },
  { pose: 'flex', beat: 0.4, mood: 'smug', turn: -0.2 },
  { pose: 'wave', beat: 0.7, mood: 'star', turn: 0.25 },
  { pose: 'point', beat: 0.5, mood: 'wow', turn: -0.3 },
  { pose: 'arms', beat: 0.5, mood: 'wow', turn: 0.2 },
  { pose: 'star', beat: 0.5, mood: 'star', turn: -0.15 },
  { pose: 'laugh', beat: 0.3, mood: 'happy', turn: 0.2 },
];

/** Let the screen draw a picture in between: nobody should notice that something is being made. */
const breathe = (): Promise<void> => new Promise((ok) => requestAnimationFrame(() => ok()));

async function picture(src: string): Promise<HTMLImageElement | null> {
  const i = new Image();
  i.src = src;
  try {
    await i.decode();
    return i;
  } catch {
    return null;
  }
}

/** How they looked at the end: the family picture from the prize-giving, if there is one. */
export async function lastPicture(show: Show): Promise<ImageBitmap | null> {
  await show.album.ready;
  const s = [...show.album.snaps].reverse().find((x) => x.kind === 'familie');
  return s ? show.album.picture(s) : null;
}

// ───────────────────────────── the tools ─────────────────────────────

const font = (size: number, weight = 700) => `${weight} ${size}px ${FONT_FUN}, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', sans-serif`;

/** The largest size (up to `max`) at which the text is no wider than that. */
function fit(g: G, text: string, wide: number, max: number, weight = 700): number {
  g.font = font(max, weight);
  const w = g.measureText(text).width;
  const size = w > wide ? (max * wide) / w : max;
  g.font = font(size, weight);
  return size;
}
function box(g: G, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}
function down(g: G, y0: number, y1: number, colors: readonly string[]): CanvasGradient {
  const c = g.createLinearGradient(0, y0, 0, y1);
  colors.forEach((k, i) => c.addColorStop(i / (colors.length - 1), k));
  return c;
}
function shadow(g: G, blur: number, y: number, alpha = 0.5): void {
  g.shadowColor = `rgba(5, 0, 25, ${alpha})`;
  g.shadowBlur = blur * scaleOf(g);
  g.shadowOffsetY = y * scaleOf(g);
}
function noShadow(g: G): void {
  g.shadowColor = 'transparent';
}
/** (Shadows are measured in real pixels, whatever the canvas is scaled by.) */
const scaleOf = (g: G) => g.canvas.width / W;

/** Letters along an arch. `radius` > 0 = highest in the middle. Everything is painted once for all the letters before the next layer. */
function arch(g: G, text: string, cx: number, y: number, radius: number, layers: ((c: string) => void)[], spacing = 1): void {
  const letters = [...text];
  const wide = letters.map((c) => g.measureText(c).width * spacing);
  const all = wide.reduce((a, b) => a + b, 0);
  g.textAlign = 'center';
  for (const paint of layers) {
    let a = -all / 2 / radius;
    letters.forEach((c, i) => {
      a += wide[i] / 2 / radius;
      g.save();
      g.translate(cx, y + radius);
      g.rotate(a);
      g.translate(0, -radius);
      paint(c);
      g.restore();
      a += wide[i] / 2 / radius;
    });
  }
}

/** A picture that fills a frame. */
function cover(g: G, p: Pic, x: number, y: number, w: number, h: number): void {
  const [pw, ph] = [p.width, p.height];
  const k = Math.max(w / pw, h / ph);
  g.save();
  g.beginPath();
  g.rect(x, y, w, h);
  g.clip();
  g.imageSmoothingQuality = 'high';
  g.drawImage(p, x + (w - pw * k) / 2, y + (h - ph * k) / 2, pw * k, ph * k);
  g.restore();
}

function sunburst(g: G, x: number, y: number, r: number, n: number, color: string, turn = 0): void {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < n; i++) {
    const a = turn + (i / n) * TAU;
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
    g.lineTo(x + Math.cos(a + TAU / n / 2) * r, y + Math.sin(a + TAU / n / 2) * r);
    g.closePath();
  }
  g.fill();
}

/** A star with n points. */
function star(g: G, x: number, y: number, r: number, n: number, inner: number, turn = 0): void {
  g.beginPath();
  for (let i = 0; i < n * 2; i++) {
    const a = turn - Math.PI / 2 + (i / (n * 2)) * TAU;
    const k = i % 2 ? r * inner : r;
    g.lineTo(x + Math.cos(a) * k, y + Math.sin(a) * k);
  }
  g.closePath();
}

// ───────────────────────────── the pieces ─────────────────────────────

/** Night, rays, fireworks and confetti. */
function backdrop(g: G, rng: Rng): void {
  const sky = g.createRadialGradient(W / 2, 760, 60, W / 2, 1000, 1550);
  for (const [at, c] of [[0, '#7a3fe0'], [0.35, '#4a2199'], [0.7, '#250f63'], [1, '#0f0533']] as const) sky.addColorStop(at, c);
  g.fillStyle = sky;
  g.fillRect(0, 0, W, H);
  sunburst(g, W / 2, 330, 2600, 26, 'rgba(255, 222, 140, .075)', 0.06);
  for (let i = 0; i < 170; i++) {
    g.fillStyle = `rgba(255, 255, 255, ${rng.range(0.15, 0.7).toFixed(2)})`;
    g.beginPath();
    g.arc(rng.range(0, W), rng.range(0, H), rng.range(1, 3.4), 0, TAU);
    g.fill();
  }
  const bang = (x: number, y: number, r: number, colors: string[]) => {
    const n = 26;
    g.lineCap = 'round';
    for (let ring = 0; ring < 2; ring++) {
      for (let i = 0; i < n; i++) {
        const a = ((i + ring * 0.5) / n) * TAU;
        const [from, to] = ring ? [r * 0.18, r * 0.6] : [r * 0.42, r * (0.9 + 0.1 * Math.sin(i * 5))];
        const [c, s] = [Math.cos(a), Math.sin(a)];
        const line = g.createLinearGradient(x + c * from, y + s * from, x + c * to, y + s * to);
        line.addColorStop(0, `${colors[ring]}00`);
        line.addColorStop(1, colors[ring]);
        g.strokeStyle = line;
        g.lineWidth = 5;
        g.beginPath();
        g.moveTo(x + c * from, y + s * from);
        g.lineTo(x + c * to, y + s * to);
        g.stroke();
        g.fillStyle = i % 2 ? '#ffffff' : colors[ring];
        g.beginPath();
        g.arc(x + c * to, y + s * to, 7, 0, TAU);
        g.fill();
      }
    }
  };
  g.save();
  g.globalAlpha = 0.85;
  bang(268, 250, 205, ['#ff5a8a', '#ffd23f']);
  bang(W - 262, 262, 190, ['#57e3ff', '#ffffff']);
  bang(500, 118, 96, ['#7fe0a0', '#ffffff']);
  bang(W - 500, 128, 104, ['#ff9f1c', '#ffd23f']);
  g.restore();
  // paper everywhere, but most of it along the edges
  for (let i = 0; i < 230; i++) {
    const side = rng.chance(0.62);
    const x = side ? (rng.chance(0.5) ? rng.range(40, 230) : W - rng.range(40, 230)) : rng.range(60, W - 60);
    const y = rng.range(50, H - 50);
    g.save();
    g.translate(x, y);
    g.rotate(rng.range(0, TAU));
    g.fillStyle = rng.pick(PARTY);
    const [w, h] = [rng.range(10, 24), rng.range(6, 13)];
    if (rng.chance(0.25)) {
      g.beginPath();
      g.arc(0, 0, w * 0.4, 0, TAU);
      g.fill();
    } else g.fillRect(-w / 2, (-h / 2) * rng.range(0.4, 1), w, h);
    g.restore();
  }
}

/** The kind of frame there is round a cinema's sign. */
function frame(g: G): void {
  const at = 40;
  const [w, h, r] = [W - at * 2, H - at * 2, 64];
  shadow(g, 22, 4, 0.7);
  g.lineWidth = 40;
  g.strokeStyle = '#7a1230';
  box(g, at, at, w, h, r);
  g.stroke();
  noShadow(g);
  g.lineWidth = 7;
  for (const d of [-20, 20]) {
    g.strokeStyle = down(g, 0, H, [GOLD[1], GOLD[3], GOLD[1], GOLD[2]]);
    box(g, at - d, at - d, w + d * 2, h + d * 2, r + d);
    g.stroke();
  }
  // the bulbs, the same distance apart all the way round
  const path: [number, number][] = [];
  const step = 3;
  const line = (x0: number, y0: number, x1: number, y1: number) => {
    const n = Math.round(Math.hypot(x1 - x0, y1 - y0) / step);
    for (let i = 0; i < n; i++) path.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  const turn = (cx: number, cy: number, from: number) => {
    const n = Math.round((Math.PI * r) / 2 / step);
    for (let i = 0; i < n; i++) path.push([cx + Math.cos(from + (i / n) * (Math.PI / 2)) * r, cy + Math.sin(from + (i / n) * (Math.PI / 2)) * r]);
  };
  line(at + r, at, at + w - r, at);
  turn(at + w - r, at + r, -Math.PI / 2);
  line(at + w, at + r, at + w, at + h - r);
  turn(at + w - r, at + h - r, 0);
  line(at + w - r, at + h, at + r, at + h);
  turn(at + r, at + h - r, Math.PI / 2);
  line(at, at + h - r, at, at + r);
  turn(at + r, at + r, Math.PI);
  const n = Math.round((path.length * step) / 49);
  for (let i = 0; i < n; i++) {
    const [x, y] = path[Math.round((i / n) * path.length) % path.length];
    const glow = g.createRadialGradient(x, y, 2, x, y, 30);
    glow.addColorStop(0, 'rgba(255, 226, 140, .75)');
    glow.addColorStop(1, 'rgba(255, 190, 60, 0)');
    g.fillStyle = glow;
    g.fillRect(x - 30, y - 30, 60, 60);
    const bulb = g.createRadialGradient(x - 3, y - 4, 1, x, y, 11);
    bulb.addColorStop(0, '#ffffff');
    bulb.addColorStop(0.55, '#fff0b8');
    bulb.addColorStop(1, '#ffb52e');
    g.fillStyle = bulb;
    g.beginPath();
    g.arc(x, y, 10.5, 0, TAU);
    g.fill();
  }
}

function heading(g: G, kurt: Pic | null): void {
  if (kurt) {
    // he looks over the top of it, of course
    g.save();
    shadow(g, 30, 10);
    const h = 330;
    g.drawImage(kurt, W / 2 - (h * 220) / 260 / 2, 66, (h * 220) / 260, h);
    g.restore();
  }
  const text = T.poster.toUpperCase();
  const size = fit(g, text, 1290, 200);
  g.lineJoin = 'round';
  g.textBaseline = 'alphabetic';
  const y = 384;
  arch(g, text, W / 2, y, 3500, [
    (c) => {
      g.strokeStyle = 'rgba(8, 0, 30, .55)';
      g.lineWidth = size * 0.2;
      g.strokeText(c, 0, 16);
    },
    (c) => {
      g.strokeStyle = NIGHT;
      g.lineWidth = size * 0.2;
      g.strokeText(c, 0, 0);
    },
    (c) => {
      g.strokeStyle = '#8a4b08';
      g.lineWidth = size * 0.075;
      g.strokeText(c, 0, 5);
    },
    (c) => {
      g.fillStyle = down(g, -size * 0.74, 0, GOLD.slice(0, 3));
      g.fillText(c, 0, 0);
    },
    (c) => {
      // a shine across the upper half
      g.save();
      g.beginPath();
      g.rect(-size, -size, size * 2, size * 0.6);
      g.clip();
      g.fillStyle = 'rgba(255, 255, 255, .32)';
      g.fillText(c, 0, 0);
      g.restore();
    },
  ]);
  // the year, on a seal
  g.save();
  g.translate(W - 222, 176);
  g.rotate(0.2);
  shadow(g, 20, 8);
  g.fillStyle = '#e5204e';
  star(g, 0, 0, 122, 18, 0.86);
  g.fill();
  noShadow(g);
  g.strokeStyle = 'rgba(255, 255, 255, .8)';
  g.lineWidth = 4;
  g.beginPath();
  g.arc(0, 0, 88, 0, TAU);
  g.stroke();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  fit(g, T.year, 150, 76);
  g.fillText(T.year, 0, 6);
  g.restore();
}

/** Who won, on a ribbon right across. */
function ribbon(g: G, won: TeamId | null): void {
  const color = won ? CONFIG.teams[won].color : '#e5204e';
  const text = won ? `${CONFIG.teams[won].name} ${T.wins}!`.toUpperCase() : `${T.tie}!`;
  const [y, h, bend] = [456, 130, 26];
  const [l, r] = [178, W - 178];
  const band = (dy: number, over: number) => {
    g.beginPath();
    g.moveTo(l - over, y + bend + dy);
    g.quadraticCurveTo(W / 2, y - bend + dy, r + over, y + bend + dy);
    g.lineTo(r + over, y + h + bend + dy);
    g.quadraticCurveTo(W / 2, y + h - bend + dy, l - over, y + h + bend + dy);
    g.closePath();
  };
  // the ends, folded behind
  for (const s of [-1, 1]) {
    const x = s < 0 ? l : r;
    g.fillStyle = color;
    g.beginPath();
    g.moveTo(x - s * 46, y + bend + 40);
    g.lineTo(x + s * 96, y + bend + 52);
    g.lineTo(x + s * 52, y + bend + 52 + h / 2);
    g.lineTo(x + s * 96, y + bend + 52 + h);
    g.lineTo(x - s * 46, y + bend + 40 + h);
    g.closePath();
    g.fill();
    g.fillStyle = 'rgba(15, 0, 45, .38)';
    g.fill();
  }
  shadow(g, 26, 10);
  g.fillStyle = color;
  band(0, 0);
  g.fill();
  noShadow(g);
  g.save();
  g.clip();
  g.fillStyle = down(g, y - bend, y + h + bend, ['rgba(255,255,255,.34)', 'rgba(255,255,255,0)', 'rgba(20,0,60,.26)']);
  g.fillRect(0, y - bend, W, h + bend * 2);
  g.restore();
  g.lineWidth = 5;
  g.strokeStyle = 'rgba(255, 255, 255, .75)';
  g.setLineDash([16, 12]);
  for (const dy of [11, h - 11]) {
    g.beginPath();
    g.moveTo(l + 14, y + bend + dy);
    g.quadraticCurveTo(W / 2, y - bend + dy, r - 14, y + bend + dy);
    g.stroke();
  }
  g.setLineDash([]);
  const size = fit(g, text, r - l - 120, 104);
  g.lineJoin = 'round';
  arch(g, text, W / 2, y + h / 2 + size * 0.355, 8400, [
    (c) => {
      g.strokeStyle = 'rgba(30, 5, 70, .85)';
      g.lineWidth = size * 0.17;
      g.strokeText(c, 0, 5);
    },
    (c) => {
      g.fillStyle = '#fff';
      g.fillText(c, 0, 0);
    },
  ]);
}

/** What it ended with. */
function result(g: G, scores: Record<TeamId, number>, won: TeamId | null): void {
  const [y, h] = [646, 112];
  const w = 640;
  g.textBaseline = 'middle';
  TEAM_IDS.forEach((t, i) => {
    const team = CONFIG.teams[t];
    const x = i ? W - EDGE - 28 - w : EDGE + 28;
    const best = won === t;
    shadow(g, 20, 8);
    g.fillStyle = 'rgba(18, 6, 48, .92)';
    box(g, x, y, w, h, 40);
    g.fill();
    noShadow(g);
    g.lineWidth = best ? 9 : 6;
    g.strokeStyle = best ? down(g, y, y + h, [GOLD[0], GOLD[1], GOLD[2]]) : team.color;
    g.stroke();
    g.textAlign = 'left';
    g.fillStyle = '#fff';
    const name = `${best ? '👑' : team.emoji} ${team.name}`;
    fit(g, name, 330, 50, 600);
    g.fillText(name, x + 32, y + h / 2 + 3);
    g.textAlign = 'right';
    g.fillStyle = best ? '#ffd65e' : '#fff';
    const n = formatPoints(scores[t]);
    fit(g, n, 230, 88);
    g.fillText(n, x + w - 34, y + h / 2 + 6);
  });
  g.textAlign = 'center';
  g.fillStyle = 'rgba(255, 255, 255, .85)';
  g.font = font(44, 600);
  g.fillText('–', W / 2, y + h / 2);
}

/** A picture with a white edge, stuck on with tape. */
function polaroid(g: G, p: Pic, cx: number, cy: number, w: number, turn: number, label: string): void {
  const m = w * 0.03;
  const ph = ((w - m * 2) * 9) / 16;
  const foot = w * (w < 700 ? 0.115 : 0.075);
  const h = ph + m * 2 + foot;
  g.save();
  g.translate(cx, cy);
  g.rotate(turn);
  shadow(g, 40, 16, 0.65);
  g.fillStyle = '#fdfaf2';
  g.fillRect(-w / 2, -h / 2, w, h);
  noShadow(g);
  cover(g, p, -w / 2 + m, -h / 2 + m, w - m * 2, ph);
  g.strokeStyle = 'rgba(60, 40, 20, .3)';
  g.lineWidth = 2;
  g.strokeRect(-w / 2 + m, -h / 2 + m, w - m * 2, ph);
  g.fillStyle = '#2b2350';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = font(foot * 0.78);
  g.fillText(label, 0, h / 2 - (foot + m) / 2 + 2);
  g.fillStyle = 'rgba(255, 226, 138, .82)';
  g.translate(0, -h / 2);
  g.rotate(-turn * 1.6);
  g.fillRect(-w * 0.1 - 20, -26, w * 0.2 + 40, 52);
  g.restore();
}

/** The postmark: on this very evening. */
function stamp(g: G, x: number, y: number, r: number): void {
  g.save();
  g.translate(x, y);
  g.rotate(-0.24);
  g.globalAlpha = 0.95;
  g.strokeStyle = g.fillStyle = '#ffd65e';
  g.lineWidth = 7;
  for (const k of [r, r * 0.64]) {
    g.beginPath();
    g.arc(0, 0, k, 0, TAU);
    g.stroke();
  }
  g.font = font(r * 0.215);
  g.textBaseline = 'middle';
  g.textAlign = 'center';
  const round = (text: string, from: number, flip: boolean) => {
    const letters = [...text];
    const wide = letters.map((c) => g.measureText(c).width + r * 0.035);
    const R = r * 0.82;
    let a = from - (wide.reduce((s, k) => s + k, 0) / 2 / R) * (flip ? -1 : 1);
    letters.forEach((c, i) => {
      const half = (wide[i] / 2 / R) * (flip ? -1 : 1);
      a += half;
      g.save();
      g.rotate(a);
      g.translate(0, -R);
      if (flip) g.rotate(Math.PI);
      g.fillText(c, 0, 0);
      g.restore();
      a += half;
    });
  };
  round(T.stamp, 0, false);
  round(`31.12.${CONFIG.year}`, Math.PI, true);
  // a clock that's almost there
  g.lineWidth = 9;
  g.lineCap = 'round';
  for (let i = 0; i < 12; i++) {
    g.save();
    g.rotate((i / 12) * TAU);
    g.fillRect(-3, -r * 0.55, 6, i % 3 ? r * 0.05 : r * 0.1);
    g.restore();
  }
  for (const [a, l] of [[-0.1, r * 0.3], [-0.52, r * 0.42]] as const) {
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(Math.sin(a) * l, -Math.cos(a) * l);
    g.stroke();
  }
  g.restore();
}

/** Somebody, what they got a prize for, and how much of it. */
function card(g: G, given: Given, portrait: HTMLCanvasElement, x: number, y: number, w: number, h: number): void {
  const { member, prize, n } = given;
  const team = CONFIG.teams[member.team];
  shadow(g, 24, 10);
  g.fillStyle = team.color;
  box(g, x, y, w, h, 34);
  g.fill();
  noShadow(g);
  g.save();
  g.clip();
  const mid = x + w / 2;
  const glow = g.createRadialGradient(mid, y + h * 0.42, 20, mid, y + h * 0.42, w * 0.75);
  glow.addColorStop(0, 'rgba(255, 255, 255, .75)');
  glow.addColorStop(1, 'rgba(255, 255, 255, 0)');
  g.fillStyle = glow;
  g.fillRect(x, y, w, h);
  sunburst(g, mid, y + h * 0.42, w, 18, 'rgba(255, 255, 255, .22)', member.index * 0.3);
  g.restore();
  // the portrait stands a little out of its frame
  const size = Math.min(w * 0.98, h * 0.84);
  g.save();
  g.beginPath();
  g.rect(x - 30, y - 80, w + 60, h * 0.62 + 80);
  g.clip();
  shadow(g, 14, 6, 0.45);
  g.imageSmoothingQuality = 'high';
  g.drawImage(portrait, mid - size / 2, y + h * 0.655 - size * 0.97, size, size);
  g.restore();
  // the plate
  const py = y + h * 0.605;
  g.save();
  box(g, x, y, w, h, 34);
  g.clip();
  g.fillStyle = down(g, py, y + h, ['rgba(34, 12, 76, .97)', 'rgba(14, 4, 38, .98)']);
  g.fillRect(x, py, w, h);
  g.fillStyle = down(g, py, py + 6, [GOLD[1], GOLD[2]]);
  g.fillRect(x, py - 3, w, 6);
  g.restore();
  g.lineWidth = 7;
  g.strokeStyle = down(g, y, y + h, [GOLD[0], GOLD[1], GOLD[2], GOLD[1]]);
  box(g, x, y, w, h, 34);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#fff';
  fit(g, member.name, w - 40, 58);
  g.fillText(member.name, mid, py + 36);
  g.fillStyle = '#ffd65e';
  fit(g, prize.title, w - 34, 32);
  g.fillText(prize.title, mid, py + 78);
  const what = n ? `${formatPoints(n)} ${n === 1 ? prize.unit?.[0] ?? '' : prize.unit?.[1] ?? ''}` : (prize.note ?? '');
  g.fillStyle = 'rgba(255, 255, 255, .88)';
  fit(g, what, w - 44, 28, 500);
  g.fillText(what, mid, py + 109);
  // and the medal
  g.save();
  g.translate(x + w - 48, y + 50);
  g.rotate(0.16);
  shadow(g, 12, 5);
  g.fillStyle = '#c97a12';
  star(g, 0, 0, 58, 14, 0.88);
  g.fill();
  noShadow(g);
  g.fillStyle = down(g, -50, 50, GOLD.slice(0, 3));
  g.beginPath();
  g.arc(0, 0, 50, 0, TAU);
  g.fill();
  // (dark in the middle: half of the little pictures are yellow themselves)
  g.fillStyle = down(g, -42, 42, ['#4a2199', '#1d0b52']);
  g.beginPath();
  g.arc(0, 0, 42, 0, TAU);
  g.fill();
  g.font = font(48);
  g.fillText(prize.icon, 0, 5);
  g.restore();
}

/** No photograph: then they all line up for one. */
function lineUp(show: Show, given: Given[]): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = 1280;
  c.height = 720;
  const g = c.getContext('2d')!;
  g.fillStyle = down(g, 0, 720, ['#57b6ff', '#b9e6ff']);
  g.fillRect(0, 0, 1280, 720);
  sunburst(g, 640, 420, 1200, 20, 'rgba(255,255,255,.25)');
  const all = [...given].sort((a, b) => TEAM_IDS.indexOf(a.member.team) - TEAM_IDS.indexOf(b.member.team) || a.member.index - b.member.index);
  const w = Math.min(260, 1200 / all.length);
  all.forEach((x, i) => {
    const p = POSES[i % POSES.length];
    const pic = show.photos.photo(x.member, { crop: 'full', size: 640, pose: p.pose, beat: p.beat, mood: p.mood });
    const wide = 640 * 0.75;
    g.drawImage(pic, 640 + (i - (all.length - 1) / 2) * w - wide / 2, 720 - 650, wide, 640);
  });
  return c;
}

// ───────────────────────────── the whole thing ─────────────────────────────

/** Draw the evening's poster, `width` pixels wide (A4). It takes its time, and lets the show go on meanwhile. */
export async function drawPoster(show: Show, o: { width?: number; after?: HTMLCanvasElement | null } = {}): Promise<HTMLCanvasElement> {
  const { width = W, after: now } = o;
  const { state } = show;
  const given = prizes(state);
  const scores = { kids: state.teams.kids.score, adults: state.teams.adults.score };
  const won = winner(scores.kids, scores.adults);
  const saved = savedPhoto();
  const before = saved ? await picture(saved) : null;
  const after: Pic = now ?? (await lastPicture(show)) ?? lineUp(show, given);
  // (a mouth for talking and one for smiling: he's done talking)
  const kurt = await picture(`data:image/svg+xml;charset=utf-8,${encodeURIComponent(kurtSvg().replace('class="k-mouth"', 'display="none"'))}`);
  for (const weight of [500, 600, 700]) await document.fonts.load(`${weight} 60px ${FONT_FUN}`).catch(() => []);

  const c = document.createElement('canvas');
  c.width = width;
  c.height = Math.round((width * H) / W);
  const g = c.getContext('2d')!;
  g.scale(width / W, width / W);
  backdrop(g, new Rng(CONFIG.year));
  await breathe();
  heading(g, kurt);
  ribbon(g, won);
  result(g, scores, won);
  await breathe();

  if (before) {
    polaroid(g, before, 358, 996, 552, -0.085, T.before);
    stamp(g, 288, 1330, 112);
    polaroid(g, after, 1092, 1112, 940, 0.032, T.after);
  } else polaroid(g, after, W / 2, 1122, 1010, -0.022, `${T.family} ${T.year}`);
  await breathe();

  // everybody: one team in each row (the lower one first, or a pointed hat gets in the way of what somebody was given a prize for)
  const [top, high, gap] = [1488, 352, 24];
  const inner = W - EDGE * 2 - 8;
  for (const [row, t] of [...TEAM_IDS.entries()].reverse()) {
    const list = given.filter((x) => x.member.team === t).sort((a, b) => a.member.index - b.member.index);
    const w = clamp((inner - (list.length - 1) * gap) / Math.max(1, list.length), 200, 470);
    const all = list.length * w + (list.length - 1) * gap;
    for (const [i, x] of list.entries()) {
      const p = POSES[(i + row * 4) % POSES.length];
      const pic = show.photos.photo(x.member, { crop: 'bust', size: Math.round(420 * Math.max(1, width / W)), pose: p.pose, beat: p.beat, mood: p.mood, turn: p.turn });
      card(g, x, cutOut(pic, 7 * Math.max(1, width / W)), W / 2 - all / 2 + i * (w + gap), top + row * (high + 34), w, high);
      await breathe();
    }
  }

  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = 'rgba(255, 255, 255, .86)';
  const foot = `${T.posterBy}  ·  ${T.quizmaster}: ${CONFIG.hostName}`;
  fit(g, foot, inner - 40, 29, 500);
  g.fillText(foot, W / 2, H - 87);
  frame(g);
  if ('close' in after) after.close();
  return c;
}
