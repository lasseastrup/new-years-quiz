import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  The grey slides that KEDEZILLA is made of: sixteen of them side by side in
//  one picture, drawn the way they looked in 2023 – Arial on grey.
// ─────────────────────────────────────────────────────────────────────────────

export const SLIDE_COLS = 4;
export const SLIDE_COUNT = 16;
const W = 512;
const H = 288;
const DARK = '#2b2b2d';
const LIGHT = '#c9c9c9';
const ARIAL = 'Arial, Helvetica, "Liberation Sans", sans-serif';

type G = CanvasRenderingContext2D;

const font = (g: G, size: number, bold = false) => (g.font = `${bold ? 700 : 400} ${size}px ${ARIAL}`);
function centre(g: G, lines: string[], size: number, y = H / 2, bold = false): void {
  font(g, size, bold);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(l, W / 2, y + (i - (lines.length - 1) / 2) * size * 1.15, W - 40));
}
function points(g: G, lines: string[], y = 96, size = 25): void {
  font(g, size);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  lines.forEach((l, i) => g.fillText(`•  ${l}`, 48, y + i * size * 1.45));
}
function heading(g: G, t: string): void {
  font(g, 36, true);
  g.textAlign = 'left';
  g.textBaseline = 'middle';
  g.fillText(t, 44, 46);
}
/** A line of text that nobody has ever read. */
function mumble(g: G, x: number, y: number, w: number, rows: number, step = 17): void {
  const full = g.globalAlpha;
  g.globalAlpha = full * 0.42;
  for (let r = 0; r < rows; r++) {
    let at = x;
    const end = x + w * (r === rows - 1 ? 0.6 : 1);
    while (at < end - 12) {
      const l = Math.min(end - at, 14 + ((at * 7 + r * 131) % 46));
      g.fillRect(at, y + r * step, l, 6);
      at += l + 8;
    }
  }
  g.globalAlpha = full;
}

/** Each slide: is it a dark one (from the real show), and what's on it. */
const SLIDES: [dark: boolean, draw: (g: G) => void][] = [
  [true, (g) => centre(g, ['HEJ OG', 'VELKOMMEN'], 68)],
  [true, (g) => centre(g, ['TIL DEN STORE', 'NYTÅRS QUIZ 2023!'], 47)],
  [false, (g) => {
    g.setLineDash([9, 7]);
    g.lineWidth = 3;
    g.strokeRect(36, 30, W - 72, 74);
    g.strokeRect(36, 124, W - 72, 128);
    g.setLineDash([]);
    centre(g, ['Klik for at tilføje en titel'], 31, 68);
    centre(g, ['Klik for at tilføje tekst'], 22, 188);
  }],
  [true, (g) => {
    centre(g, ['(Disclaimer)'], 42, 42);
    mumble(g, 40, 88, W - 80, 10);
  }],
  [false, (g) => {
    heading(g, 'Dagsorden');
    points(g, ['Velkommen', 'Punkt 1', 'Punkt 2', 'Punkt 3', 'Eventuelt']);
  }],
  [true, (g) => centre(g, ['Hvor jeg igen har', 'lavet ALT med AI'], 47)],
  [false, (g) => {
    heading(g, 'Kedsomhed pr. slide');
    [0.3, 0.42, 0.55, 0.7, 0.84, 1].forEach((v, i) => g.fillRect(62 + i * 70, 250 - v * 160, 46, v * 160));
    g.fillRect(44, 250, 430, 4);
  }],
  [true, (g) => centre(g, ['Slide 1 af 2.023'], 47)],
  [true, (g) => {
    heading(g, 'Fordeling af gab');
    g.globalAlpha = 0.62;
    g.beginPath();
    g.moveTo(156, 172);
    g.arc(156, 172, 88, 0.15, Math.PI * 2 - 0.25);
    g.fill();
    g.globalAlpha = 0.35;
    g.beginPath();
    g.moveTo(166, 170);
    g.arc(166, 170, 88, -0.25, 0.15);
    g.fill();
    g.globalAlpha = 1;
    font(g, 23);
    g.fillText('98 % gab', 280, 148);
    g.fillText('2 % andet', 280, 188);
  }],
  [false, (g) => centre(g, ['Er der', 'spørgsmål?'], 62)],
  [true, (g) => {
    heading(g, 'Uddybende tekst');
    mumble(g, 44, 88, 200, 10);
    mumble(g, 268, 88, 200, 10);
  }],
  [false, (g) => centre(g, ['PAUSE', '(15 min.)'], 62)],
  [true, (g) => {
    heading(g, 'Skema');
    g.globalAlpha = 0.55;
    g.lineWidth = 3;
    for (let i = 0; i <= 5; i++) g.strokeRect(44, 84 + i * 34, W - 88, 0.1);
    for (let i = 0; i <= 4; i++) g.strokeRect(44 + i * 106, 84, 0.1, 170);
    for (let r = 0; r < 5; r++) for (let c = 0; c < 4; c++) g.fillRect(58 + c * 106, 96 + r * 34, 30 + ((r * 31 + c * 17) % 40), 7);
    g.globalAlpha = 1;
  }],
  [false, (g) => {
    heading(g, 'Organisation');
    const box = (x: number, y: number) => g.fillRect(x - 42, y - 15, 84, 30);
    box(256, 100);
    for (const x of [96, 256, 416]) {
      box(x, 176);
      box(x, 238);
      g.fillRect(x - 1.5, 138, 3, 100);
    }
    g.fillRect(96, 137, 320, 3);
    g.fillRect(254.5, 100, 3, 40);
  }],
  [true, (g) => centre(g, ['Tak for', 'i dag'], 68)],
  [false, (g) => {
    heading(g, 'Næste skridt');
    points(g, ['Flere slides', 'Flere punkter', 'Et møde om mødet', 'Referat af mødet']);
  }],
];

/** The numbers of the dark ones and of the light ones. */
export const DARK_SLIDES = SLIDES.flatMap(([dark], i) => (dark ? [i] : []));
export const LIGHT_SLIDES = SLIDES.flatMap(([dark], i) => (dark ? [] : [i]));

let atlas: THREE.CanvasTexture | null = null;
/** All the slides in one picture (4 × 4), made once. */
export function slideAtlas(): THREE.CanvasTexture {
  if (atlas) return atlas;
  const c = document.createElement('canvas');
  c.width = W * SLIDE_COLS;
  c.height = H * SLIDE_COLS;
  const g = c.getContext('2d')!;
  SLIDES.forEach(([dark, draw], i) => {
    g.save();
    g.translate((i % SLIDE_COLS) * W, Math.floor(i / SLIDE_COLS) * H);
    g.beginPath();
    g.rect(0, 0, W, H);
    g.clip();
    g.fillStyle = dark ? DARK : LIGHT;
    g.fillRect(0, 0, W, H);
    // a thin frame, so every single slide can be seen in the pile
    g.strokeStyle = dark ? '#8a8a8a' : '#6d6d6d';
    g.lineWidth = 9;
    g.strokeRect(0, 0, W, H);
    g.fillStyle = g.strokeStyle = dark ? '#f2f2f2' : '#3b3b3b';
    draw(g);
    g.restore();
  });
  atlas = new THREE.CanvasTexture(c);
  atlas.colorSpace = THREE.SRGBColorSpace;
  atlas.anisotropy = 8;
  return atlas;
}

/** GLSL: a colour from the slide atlas. `slide` = its number, `p` = 0–1 inside it. */
export const SLIDE_GLSL = /* glsl */ `
  vec2 slideUv(float slide, vec2 p) {
    vec2 at = vec2(mod(slide, ${SLIDE_COLS}.0), floor(slide / ${SLIDE_COLS}.0));
    p = clamp(p, 0.004, 0.996);
    return vec2((at.x + p.x) / ${SLIDE_COLS}.0, 1.0 - (at.y + 1.0 - p.y) / ${SLIDE_COLS}.0);
  }
`;
