import * as THREE from 'three';
import { FONT_FUN } from '../engine/textures.ts';
import { type Pen, sheetOf } from './print.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A BLACKBOARD. Whatever one draws on it with an ordinary pen looks like chalk:
//  the slate shows through, there's dust round the lines, and what was there
//  before never quite goes away.
// ─────────────────────────────────────────────────────────────────────────────

const TAU = Math.PI * 2;

/** What chalk doesn't cover: the pores of the slate, a bit longer the way one writes. */
function pores(): HTMLCanvasElement {
  const S = 256;
  const [c, g] = sheetOf(S, S);
  for (let i = 0; i < 5200; i++) {
    const [x, y] = [Math.random() * S, Math.random() * S];
    g.fillStyle = `rgba(0,0,0,${0.25 + Math.random() * 0.75})`;
    const w = Math.random() < 0.12 ? 3 + Math.random() * 4 : 0.8 + Math.random() * 1.5;
    const h = 0.7 + Math.random() * 1.2;
    for (const [dx, dy] of [[0, 0], [-S, 0], [0, -S]]) g.fillRect(x + dx, y + dy, w, h);
  }
  return c;
}

export class Slate {
  readonly w: number;
  readonly h: number;
  readonly texture: THREE.CanvasTexture;
  readonly material: THREE.MeshStandardMaterial;
  private readonly g: Pen;
  private readonly page: HTMLCanvasElement;
  private readonly pen: Pen;
  private readonly bare: HTMLCanvasElement;
  private readonly holes: CanvasPattern;
  private key = '';

  /** In pixels. */
  constructor(w: number, h: number) {
    this.w = w;
    this.h = h;
    const [canvas, g] = sheetOf(w, h);
    this.g = g;
    [this.page, this.pen] = sheetOf(w, h);
    this.holes = this.pen.createPattern(pores(), 'repeat')!;
    this.bare = this.wiped();
    this.texture = new THREE.CanvasTexture(canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 8;
    this.material = new THREE.MeshStandardMaterial({ map: this.texture, emissiveMap: this.texture, emissive: '#ffffff', emissiveIntensity: 0.4, roughness: 0.94 });
    g.drawImage(this.bare, 0, 0);
  }

  /** The slate as it looks when somebody has wiped it with a dry sponge. */
  private wiped(): HTMLCanvasElement {
    const { w, h } = this;
    const [c, g] = sheetOf(w, h);
    g.fillStyle = '#202b29';
    g.fillRect(0, 0, w, h);
    g.lineCap = 'round';
    for (let i = 0; i < 46; i++) {
      const [x, y] = [Math.random() * w, Math.random() * h];
      const [dx, dy] = [(Math.random() - 0.5) * w * 0.9, (Math.random() - 0.5) * h * 0.24];
      g.strokeStyle = `rgba(226,236,230,${0.006 + Math.random() * 0.018})`;
      g.lineWidth = 34 + Math.random() * 70;
      g.beginPath();
      g.moveTo(x, y);
      g.quadraticCurveTo(x + dx * 0.5 + dy, y + dy * 0.5 - dx * 0.12, x + dx, y + dy);
      g.stroke();
    }
    const edge = g.createRadialGradient(w / 2, h / 2, w * 0.4, w / 2, h / 2, h * 0.72);
    edge.addColorStop(0, 'rgba(0,0,0,0)');
    edge.addColorStop(1, 'rgba(0,0,0,.34)');
    g.fillStyle = edge;
    g.fillRect(0, 0, w, h);
    return c;
  }

  /** `key` = what it says: nothing is drawn again as long as that's the same. */
  write(key: string, draw: (g: Pen, w: number, h: number) => void): void {
    if (key === this.key) return;
    this.key = key;
    const { pen, page, g, w, h } = this;
    pen.save();
    pen.clearRect(0, 0, w, h);
    pen.textAlign = 'center';
    pen.textBaseline = 'middle';
    pen.lineCap = pen.lineJoin = 'round';
    pen.fillStyle = pen.strokeStyle = CHALK;
    draw(pen, w, h);
    pen.restore();
    pen.save();
    pen.globalCompositeOperation = 'destination-out';
    pen.fillStyle = this.holes;
    pen.fillRect(0, 0, w, h);
    pen.restore();
    g.drawImage(this.bare, 0, 0);
    // the dust round it
    g.globalAlpha = 0.07;
    for (const [dx, dy] of [[-4, 1], [4, 2], [-1, -4], [2, 6], [-6, 5], [7, -3]]) g.drawImage(page, dx, dy);
    g.globalAlpha = 0.95;
    g.drawImage(page, 0, 0);
    g.globalAlpha = 1;
    this.texture.needsUpdate = true;
  }

  dispose(): void {
    this.texture.dispose();
    this.material.dispose();
  }
}

export const CHALK = '#f7f5ea';

/** One line of text, as large as there's room for (at most `px`). */
export function chalkText(g: Pen, text: string, x: number, y: number, px: number, most: number, color = CHALK, weight = 600): void {
  g.font = `${weight} ${px}px ${FONT_FUN}`;
  const wide = g.measureText(text).width;
  if (wide > most) g.font = `${weight} ${(px * most) / wide}px ${FONT_FUN}`;
  g.fillStyle = color;
  g.fillText(text, x, y);
}

/** A wavy line under something. */
export function chalkWave(g: Pen, x: number, y: number, wide: number, color: string): void {
  g.strokeStyle = color;
  g.lineWidth = 9;
  g.beginPath();
  for (let i = 0; i <= 40; i++) g.lineTo(x - wide / 2 + (i / 40) * wide, y + Math.sin(i * 0.95) * 7);
  g.stroke();
}

/** A cup of something hot that's in a good mood. `s` = its width in pixels. */
export function chalkCup(g: Pen, x: number, y: number, s: number): void {
  g.save();
  g.translate(x, y);
  g.scale(s / 200, s / 200);
  g.strokeStyle = CHALK;
  g.lineWidth = 9;
  g.beginPath();
  g.moveTo(-84, -48);
  g.bezierCurveTo(-80, 70, -52, 92, 0, 92);
  g.bezierCurveTo(52, 92, 80, 70, 84, -48);
  g.stroke();
  g.beginPath();
  g.ellipse(0, -48, 84, 20, 0, 0, TAU);
  g.stroke();
  g.beginPath();
  g.moveTo(80, -22);
  g.bezierCurveTo(140, -40, 142, 48, 62, 52);
  g.stroke();
  g.beginPath();
  g.ellipse(0, 100, 104, 15, 0, 0.1, Math.PI - 0.1);
  g.stroke();
  // its face
  g.fillStyle = CHALK;
  for (const k of [-1, 1]) {
    g.beginPath();
    g.ellipse(k * 27, 12, 8, 11, 0, 0, TAU);
    g.fill();
  }
  g.strokeStyle = '#ff9fb8';
  g.beginPath();
  g.arc(0, 26, 20, 0.35, Math.PI - 0.35);
  g.stroke();
  // steam
  g.strokeStyle = 'rgba(247,245,234,.75)';
  g.lineWidth = 8;
  for (const [dx, up] of [[-34, 0], [2, -16], [38, 2]]) {
    g.beginPath();
    g.moveTo(dx, -84 + up);
    g.bezierCurveTo(dx - 20, -108 + up, dx + 22, -124 + up, dx, -152 + up);
    g.stroke();
  }
  g.restore();
}

/** A five-pointed star, filled. */
export function chalkStar(g: Pen, x: number, y: number, r: number, color: string): void {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * TAU - Math.PI / 2;
    const q = i % 2 ? r * 0.46 : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.fill();
}

/** A robot vacuum cleaner, from the side. */
export function chalkVac(g: Pen, x: number, y: number, s: number, color: string): void {
  g.save();
  g.translate(x, y);
  g.scale(s / 100, s / 100);
  g.strokeStyle = color;
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(-50, -14, 100, 30, 15);
  g.stroke();
  for (const k of [-1, 1]) {
    g.beginPath();
    g.arc(18 + k * 13, -27, 11, 0, TAU);
    g.stroke();
    g.fillStyle = color;
    g.beginPath();
    g.arc(21 + k * 13, -26, 4.5, 0, TAU);
    g.fill();
  }
  g.restore();
}
