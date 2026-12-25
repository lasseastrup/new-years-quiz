import { CONFIG } from '../config.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { rand } from '../engine/util.ts';
import { kurtSvg } from '../ui/kurt.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE LIVING ROOM round a very, very small TV. It's painted once, on a canvas:
//  the room behind the show's picture, and the set itself in front of it, with a
//  hole where the picture shows through.
// ─────────────────────────────────────────────────────────────────────────────

/** Where the show's picture is when it's small (its middle, and its width). */
export const SCREEN = { x: 936, y: 505, w: 408 };
const TALL = (SCREEN.w * 9) / 16;

/** So much is painted outside the 16:9 picture on each side, for a screen that has another shape. */
const MORE = { x: 330, y: 190 };

type G = CanvasRenderingContext2D;

export function drawRoom(back: HTMLElement, front: HTMLElement): void {
  const sheet = (into: HTMLElement): G => {
    const c = document.createElement('canvas');
    c.width = 1920 + 2 * MORE.x;
    c.height = 1080 + 2 * MORE.y;
    c.style.left = `${-MORE.x}px`;
    c.style.top = `${-MORE.y}px`;
    into.append(c);
    const g = c.getContext('2d')!;
    g.translate(MORE.x, MORE.y);
    return g;
  };
  room(sheet(back));
  set(sheet(front));
}

function glow(g: G, x: number, y: number, r: number, color: string): void {
  const k = g.createRadialGradient(x, y, 0, x, y, r);
  k.addColorStop(0, color);
  k.addColorStop(1, 'rgba(0,0,0,0)');
  g.fillStyle = k;
  g.fillRect(x - r, y - r, r * 2, r * 2);
}
function down(g: G, y0: number, y1: number, ...stops: string[]): CanvasGradient {
  const k = g.createLinearGradient(0, y0, 0, y1);
  stops.forEach((s, i) => k.addColorStop(i / (stops.length - 1), s));
  return k;
}
function rounded(g: G, x: number, y: number, w: number, h: number, r: number): void {
  g.beginPath();
  g.roundRect(x, y, w, h, r);
}

function room(g: G): void {
  // the wall, with wallpaper grandma chose
  const [left, wide] = [-MORE.x, 1920 + 2 * MORE.x];
  g.fillStyle = down(g, 0, 760, '#2c3f3f', '#4d6b5e', '#3d5449');
  g.fillRect(left, -MORE.y, wide, 1080 + MORE.y);
  g.lineWidth = 3;
  for (let y = -3; y < 9; y++) {
    for (let x = -4; x < 25; x++) {
      const [cx, cy] = [x * 96 + (y % 2) * 48, y * 88 + 24];
      g.strokeStyle = 'rgba(214, 190, 120, .16)';
      g.beginPath();
      for (let i = 0; i <= 40; i++) {
        const a = (i / 40) * Math.PI * 2;
        const r = 15 + 12 * Math.abs(Math.cos(a * 2));
        g.lineTo(cx + Math.cos(a) * r * 0.8, cy + Math.sin(a) * r);
      }
      g.stroke();
      g.fillStyle = 'rgba(214, 190, 120, .1)';
      g.beginPath();
      g.arc(cx, cy, 6, 0, 7);
      g.fill();
    }
  }
  // the lamp's light on it
  g.globalCompositeOperation = 'screen';
  glow(g, 330, 330, 760, 'rgba(255, 176, 84, .75)');
  glow(g, 940, 480, 620, 'rgba(120, 170, 255, .22)');
  g.globalCompositeOperation = 'source-over';
  // a panel along the bottom, and the floor
  g.fillStyle = down(g, 690, 790, '#5d3b26', '#3b2417');
  g.fillRect(left, 700, wide, 90);
  g.fillStyle = 'rgba(255, 220, 160, .2)';
  g.fillRect(left, 700, wide, 4);
  g.fillStyle = down(g, 790, 1080, '#5b3620', '#8a5733');
  g.fillRect(left, 790, wide, 290 + MORE.y);
  g.strokeStyle = 'rgba(30, 14, 6, .45)';
  g.lineWidth = 3;
  for (let i = -20; i <= 20; i++) {
    g.beginPath();
    g.moveTo(960 + i * 74, 790);
    g.lineTo(960 + i * (190 + 0.4 * MORE.y), 1080 + MORE.y);
    g.stroke();
  }
  glow(g, 330, 960, 640, 'rgba(255, 176, 84, .22)');
  // a rug
  g.save();
  g.translate(940, 960);
  g.scale(1, 0.26);
  for (const [r, c] of [[640, '#7c2434'], [590, '#d9b26a'], [560, '#8f2b3e'], [380, '#d9b26a'], [350, '#5a1c33']] as const) {
    g.fillStyle = c;
    g.beginPath();
    g.arc(0, 0, r, 0, 7);
    g.fill();
  }
  g.restore();

  // a window with the winter outside
  const [wx, wy, ww, wh] = [1420, 130, 330, 400];
  g.fillStyle = '#f0e6d2';
  g.fillRect(wx - 18, wy - 18, ww + 36, wh + 36);
  g.fillStyle = down(g, wy, wy + wh, '#0c1440', '#27408a', '#5a6fb8');
  g.fillRect(wx, wy, ww, wh);
  g.fillStyle = '#fdf6d8';
  g.beginPath();
  g.arc(wx + 236, wy + 92, 34, 0, 7);
  g.fill();
  glow(g, wx + 236, wy + 92, 120, 'rgba(253, 246, 216, .35)');
  g.fillStyle = '#e8eefc';
  g.beginPath();
  g.moveTo(wx, wy + wh);
  g.quadraticCurveTo(wx + 90, wy + wh - 100, wx + 190, wy + wh - 50);
  g.quadraticCurveTo(wx + 270, wy + wh - 80, wx + ww, wy + wh - 40);
  g.lineTo(wx + ww, wy + wh);
  g.fill();
  for (let i = 0; i < 80; i++) {
    g.fillStyle = `rgba(255,255,255,${rand(0.4, 1)})`;
    g.beginPath();
    g.arc(wx + rand(4, ww - 4), wy + rand(4, wh - 60), rand(1, 4), 0, 7);
    g.fill();
  }
  g.fillStyle = '#f0e6d2';
  g.fillRect(wx + ww / 2 - 6, wy, 12, wh);
  g.fillRect(wx, wy + wh * 0.42, ww, 12);
  for (const s of [-1, 1]) {
    // curtains
    const x0 = s < 0 ? wx - 92 : wx + ww - 10;
    for (let i = 0; i < 6; i++) {
      g.fillStyle = i % 2 ? '#8e2f3f' : '#b04354';
      g.beginPath();
      g.moveTo(x0 + i * 17, wy - 46);
      g.quadraticCurveTo(x0 + i * 17 + 12, wy + 260, x0 + i * 17 + s * 8, wy + wh + 70);
      g.lineTo(x0 + i * 17 + 22 + s * 8, wy + wh + 70);
      g.quadraticCurveTo(x0 + i * 17 + 28, wy + 260, x0 + i * 17 + 20, wy - 46);
      g.fill();
    }
  }
  g.fillStyle = '#d9b26a';
  rounded(g, wx - 130, wy - 62, ww + 260, 16, 8);
  g.fill();

  // the lamp
  g.fillStyle = '#2b1a10';
  g.fillRect(322, 330, 12, 560);
  g.beginPath();
  g.ellipse(328, 892, 74, 18, 0, 0, 7);
  g.fill();
  g.fillStyle = down(g, 190, 350, '#ffe3a8', '#ffb95e');
  g.beginPath();
  g.moveTo(262, 190);
  g.lineTo(394, 190);
  g.lineTo(446, 352);
  g.lineTo(210, 352);
  g.fill();
  g.strokeStyle = '#b06a2c';
  g.lineWidth = 6;
  for (let i = 0; i <= 16; i++) {
    g.beginPath();
    g.moveTo(214 + i * 14.4, 352);
    g.lineTo(214 + i * 14.4, 370);
    g.stroke();
  }

  // Kurt's mother, in a gold frame
  g.save();
  g.translate(620, 246);
  g.rotate(-0.035);
  g.fillStyle = '#b8862f';
  rounded(g, -104, -128, 208, 256, 14);
  g.fill();
  g.fillStyle = '#e9c873';
  rounded(g, -96, -120, 192, 240, 10);
  g.fill();
  g.fillStyle = down(g, -108, 108, '#6d4d3a', '#3a2620');
  g.fillRect(-82, -106, 164, 212);
  g.restore();
  const mum = new Image();
  mum.onload = () => {
    g.save();
    g.translate(620, 252);
    g.rotate(-0.035);
    g.beginPath();
    g.rect(-82, -112, 164, 212);
    g.clip();
    g.drawImage(mum, -82, -92, 164, 194);
    // the curls
    g.fillStyle = '#d6d3e6';
    for (let i = 0; i < 13; i++) {
      const a = Math.PI * (1.02 + (i / 12) * 0.96);
      g.beginPath();
      g.arc(Math.cos(a) * 58, -14 + Math.sin(a) * 40, 17, 0, 7);
      g.fill();
    }
    g.restore();
  };
  mum.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(kurtSvg().replace('class="k-mouth"', 'display="none"'))}`;

  // the little table
  g.fillStyle = 'rgba(0, 0, 0, .35)';
  g.beginPath();
  g.ellipse(960, 922, 380, 26, 0, 0, 7);
  g.fill();
  g.fillStyle = '#4a2815';
  for (const x of [690, 1216]) {
    g.beginPath();
    g.moveTo(x - 14, 690);
    g.lineTo(x + 14, 690);
    g.lineTo(x + (x < 960 ? -14 : 20), 920);
    g.lineTo(x + (x < 960 ? -28 : 6), 920);
    g.fill();
  }
  g.fillStyle = down(g, 668, 706, '#a9683a', '#6d3d1f');
  rounded(g, 618, 670, 676, 34, 12);
  g.fill();
  // lace
  g.fillStyle = '#f4ecdf';
  g.beginPath();
  g.moveTo(690, 668);
  g.lineTo(1204, 668);
  for (let i = 0; i <= 18; i++) g.arc(1204 - i * 28.5, 682, 15, 0, Math.PI);
  g.fill();
}

/** The set: everything round the picture. */
function set(g: G): void {
  const { x, y, w } = SCREEN;
  const [l, t] = [x - w / 2, y - TALL / 2];
  // rabbit ears
  g.lineWidth = 6;
  g.strokeStyle = '#c9cdd6';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.moveTo(980 + s * 14, t - 44);
    g.lineTo(980 + s * 116, t - 216);
    g.stroke();
    g.fillStyle = '#eef1f6';
    g.beginPath();
    g.arc(980 + s * 116, t - 216, 9, 0, 7);
    g.fill();
  }
  g.fillStyle = '#2a2a33';
  g.beginPath();
  g.ellipse(980, t - 40, 58, 24, 0, Math.PI, 0);
  g.fill();
  // the box, with a hole in it
  const wood = down(g, t - 50, t + TALL + 60, '#b9743c', '#8a4e24', '#6b3917');
  g.fillStyle = wood;
  g.beginPath();
  g.roundRect(l - 46, t - 42, w + 178, TALL + 92, 26);
  g.roundRect(l, t, w, TALL, 20);
  g.fill('evenodd');
  g.save();
  g.beginPath();
  g.roundRect(l - 46, t - 42, w + 178, TALL + 92, 26);
  g.roundRect(l, t, w, TALL, 20);
  g.clip('evenodd');
  g.strokeStyle = 'rgba(50, 22, 6, .28)';
  g.lineWidth = 2;
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    const yy = t - 40 + i * 13;
    g.moveTo(l - 60, yy);
    g.bezierCurveTo(l + 160, yy + Math.sin(i) * 14, l + 360, yy - Math.cos(i * 1.7) * 12, l + w + 150, yy + Math.sin(i * 2.1) * 8);
    g.stroke();
  }
  g.restore();
  // the dark edge round the picture
  g.strokeStyle = '#17120e';
  g.lineWidth = 14;
  rounded(g, l - 4, t - 4, w + 8, TALL + 8, 24);
  g.stroke();
  g.strokeStyle = 'rgba(255, 230, 190, .35)';
  g.lineWidth = 2;
  rounded(g, l - 12, t - 12, w + 24, TALL + 24, 28);
  g.stroke();
  // the glass is bulging: a light in the corner, and dark corners
  const shine = g.createLinearGradient(l, t, l + w * 0.6, t + TALL);
  shine.addColorStop(0, 'rgba(255,255,255,.3)');
  shine.addColorStop(0.32, 'rgba(255,255,255,.05)');
  shine.addColorStop(0.33, 'rgba(255,255,255,0)');
  g.fillStyle = shine;
  rounded(g, l, t, w, TALL, 20);
  g.fill();
  const vig = g.createRadialGradient(x, y, TALL * 0.45, x, y, w * 0.62);
  vig.addColorStop(0, 'rgba(0,0,0,0)');
  vig.addColorStop(1, 'rgba(0,0,0,.6)');
  g.fillStyle = vig;
  g.fill();
  // two knobs and a loudspeaker
  const kx = l + w + 68;
  for (const [ky, turn] of [[t + 34, 0.5], [t + 100, -0.9]]) {
    g.fillStyle = '#efe3c8';
    g.beginPath();
    g.arc(kx, ky, 27, 0, 7);
    g.fill();
    g.fillStyle = '#3a2a1c';
    g.beginPath();
    g.arc(kx, ky, 18, 0, 7);
    g.fill();
    g.strokeStyle = '#efe3c8';
    g.lineWidth = 5;
    g.beginPath();
    g.moveTo(kx, ky);
    g.lineTo(kx + Math.sin(turn) * 16, ky - Math.cos(turn) * 16);
    g.stroke();
  }
  g.strokeStyle = '#2b170a';
  g.lineWidth = 6;
  for (let i = 0; i < 6; i++) {
    g.beginPath();
    g.moveTo(kx - 32, t + 152 + i * 13);
    g.lineTo(kx + 32, t + 152 + i * 13);
    g.stroke();
  }
  g.fillStyle = '#e9c873';
  g.font = '700 17px Fredoka, sans-serif';
  g.textAlign = 'center';
  g.fillText('KURT-TV', x - 130, t + TALL + 34);
  // the family, seen from the wall behind them: small TV, long way
  let i = 0;
  const all = TEAM_IDS.flatMap((team) => CONFIG.teams[team].members.map(() => team));
  for (const team of all) {
    const hx = 250 + i * (1420 / (all.length - 1));
    const kid = team === 'kids';
    const r = kid ? 62 : 74;
    const hy = 1010 - (kid ? 0 : 34) + (i % 2) * 12;
    g.fillStyle = '#140d14';
    g.beginPath();
    g.arc(hx, hy, r, 0, 7);
    g.ellipse(hx, hy + r + 74, r * 1.7, 92, 0, 0, 7);
    g.fill();
    // paper hats
    g.fillStyle = `color-mix(in srgb, ${CONFIG.teams[team].color} 62%, #140d14)`;
    g.beginPath();
    g.moveTo(hx - r * 0.72, hy - r * 0.5);
    g.lineTo(hx + r * 0.12, hy - r * 2.05);
    g.lineTo(hx + r * 0.78, hy - r * 0.42);
    g.fill();
    g.strokeStyle = 'rgba(255, 190, 110, .35)';
    g.lineWidth = 4;
    g.beginPath();
    g.arc(hx, hy, r - 2, Math.PI * 1.05, Math.PI * 1.5);
    g.stroke();
    i++;
  }
  g.fillStyle = down(g, 1010, 1080, '#3a1f2b', '#1c0e16');
  rounded(g, 110, 1040, 1700, 120 + MORE.y, 50);
  g.fill();
}
