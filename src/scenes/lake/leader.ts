import { NYTAAR_TEKST as T } from '../../content/nytaar.ts';
import { FONT_BOOK } from '../../engine/fonts.ts';
import { clamp } from '../../engine/util.ts';
import { type Pen, sheetOf } from '../../magi/print.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE BEGINNING OF AN OLD FILM: numbers, scratches, hairs, and somebody who
//  walks in front of the projector. Behind it a whole lake is being built, and
//  if that takes a bit longer the film gets stuck, as films did. In the end it
//  burns through, and there it is.
// ─────────────────────────────────────────────────────────────────────────────

const W = 960;
const H = 540;
/** The burn is worked out much coarser than it's drawn: that's what makes it look wet. */
const BW = 336;
const BH = 189;
/** Pictures a second. */
const FPS = 18;

export class Leader {
  readonly canvas: HTMLCanvasElement;
  private readonly g: Pen;
  /** The number, and how far round the hand is (0–1). */
  n = 5;
  sweep = 0;
  /** It's stuck: the same two pictures over and over. */
  stuck = false;
  /** Somebody gives the projector a slap. */
  jolt = 0;
  /** A shadow at the lower edge, on its way past: 0–1 (negative = nobody). */
  shadow = -1;
  /** How much has burnt away (0–1). */
  burn = 0;
  private due = 0;
  private frame = 0;
  private readonly paper: HTMLCanvasElement;
  private readonly heat = new Float32Array(BW * BH);
  private readonly char: [HTMLCanvasElement, Pen];
  private readonly hole: [HTMLCanvasElement, Pen];
  private hairs: { x: number; y: number; a: number; long: number; life: number }[] = [];
  private lines: { x: number; v: number; life: number; dark: boolean }[] = [];

  constructor(parent: HTMLElement) {
    [this.canvas, this.g] = sheetOf(W, H);
    this.canvas.className = 'cr-film dark';
    parent.appendChild(this.canvas);
    this.char = sheetOf(BW, BH);
    this.hole = sheetOf(BW, BH);
    // the light of an old lamp on yellowed film
    const [c, g] = sheetOf(W, H);
    this.paper = c;
    const l = g.createRadialGradient(W / 2, H / 2, 30, W / 2, H / 2, W * 0.62);
    l.addColorStop(0, '#f6e9c8');
    l.addColorStop(0.55, '#dcc594');
    l.addColorStop(1, '#6a4e28');
    g.fillStyle = l;
    g.fillRect(0, 0, W, H);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = `rgba(60,38,12,${(Math.random() * 0.09).toFixed(3)})`;
      g.fillRect(Math.random() * W, Math.random() * H, 1 + Math.random() * 2, 1 + Math.random() * 2);
    }
    // where it gets hottest, and in what order the rest goes
    const spots = [[0.56, 0.46, 0], [0.24, 0.7, 0.3], [0.83, 0.24, 0.36]];
    const wave = (x: number, y: number) => {
      let s = 0;
      for (const [f, k] of [[5, 0.5], [11, 0.28], [23, 0.15]]) s += k * Math.sin(x * f + Math.sin(y * f * 1.3 + f) * 1.7) * Math.cos(y * f * 1.1 + Math.sin(x * f * 0.7) * 1.4);
      return s;
    };
    let most = 0;
    for (let y = 0; y < BH; y++) for (let x = 0; x < BW; x++) {
      const [u, v] = [x / BW, y / BH];
      let d = 9;
      for (const [a, b, late] of spots) d = Math.min(d, Math.hypot((u - a) * 1.78, v - b) + late);
      const k = Math.max(0, d + wave(u * 1.78, v) * 0.13);
      this.heat[y * BW + x] = k;
      most = Math.max(most, k);
    }
    for (let i = 0; i < this.heat.length; i++) this.heat[i] /= most;
    this.draw();
  }

  update(dt: number): void {
    this.jolt = Math.max(0, this.jolt - dt * 3.2);
    this.due -= dt;
    if (this.due > 0) return;
    this.due = Math.max(0, this.due + 1 / FPS);
    this.frame++;
    this.draw();
  }

  private draw(): void {
    const { g, frame } = this;
    // the holes in the edge are worn: it never lands in quite the same place
    const x = (Math.random() - 0.5) * 3;
    const y = (Math.random() - 0.5) * 4 + (frame % 17 === 0 ? 6 : 0) + (this.stuck ? (frame % 2 ? -26 : 9) : 0) + this.jolt * Math.sin(frame * 2.4) * 60;
    g.setTransform(1, 0, 0, 1, 0, 0);
    g.globalCompositeOperation = 'source-over';
    g.globalAlpha = 1;
    g.fillStyle = '#1a1006';
    g.fillRect(0, 0, W, H);
    g.setTransform(1.02, 0, 0, 1.02, x - W * 0.01, y - H * 0.01);
    g.drawImage(this.paper, 0, 0);
    this.numbers(g);
    if (this.shadow >= 0) this.somebody(g, this.shadow);
    // between two pictures there's a black bar (one only sees it when it's stuck)
    g.fillStyle = '#160d05';
    g.fillRect(-20, -34, W + 40, 34);
    g.fillRect(-20, H, W + 40, 34);
    g.setTransform(1, 0, 0, 1, 0, 0);
    this.dirt(g);
    g.fillStyle = `rgba(20,10,0,${(0.03 + Math.random() * 0.09 + (frame % 23 === 0 ? 0.12 : 0)).toFixed(3)})`;
    g.fillRect(0, 0, W, H);
    if (this.burn > 0) this.fire(g);
  }

  private numbers(g: Pen): void {
    const [cx, cy] = [W / 2, H / 2];
    // the hand that goes round
    g.fillStyle = 'rgba(46,28,8,.36)';
    g.beginPath();
    g.moveTo(cx, cy);
    g.arc(cx, cy, W, -Math.PI / 2, -Math.PI / 2 + clamp(this.sweep) * Math.PI * 2);
    g.closePath();
    g.fill();
    g.strokeStyle = '#2b1a08';
    g.lineWidth = 3;
    g.beginPath();
    g.moveTo(0, cy);
    g.lineTo(W, cy);
    g.moveTo(cx, 0);
    g.lineTo(cx, H);
    g.stroke();
    g.lineWidth = 6;
    for (const r of [196, 218]) {
      g.beginPath();
      g.arc(cx, cy, r, 0, 7);
      g.stroke();
    }
    g.lineWidth = 4;
    const a = -Math.PI / 2 + clamp(this.sweep) * Math.PI * 2;
    g.beginPath();
    g.moveTo(cx, cy);
    g.lineTo(cx + Math.cos(a) * W, cy + Math.sin(a) * W);
    g.stroke();
    g.fillStyle = '#1d1005';
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.font = `700 330px ${FONT_BOOK}`;
    const m = g.measureText(String(this.n));
    g.fillText(String(this.n), cx, cy + (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2);
    g.font = `400 25px ${FONT_BOOK}`;
    g.letterSpacing = '5px';
    g.fillText(T.leader.toUpperCase(), cx, H - 22);
    g.letterSpacing = '0px';
    g.textAlign = 'left';
    g.fillText(T.reel, 34, 42);
    g.textAlign = 'right';
    g.fillText(`${T.year}`, W - 34, 42);
    // (the mark that tells whoever runs it to have the next reel ready)
    if (this.n === 2 && this.sweep < 0.4) {
      g.fillStyle = '#1d1005';
      g.beginPath();
      g.ellipse(W - 74, 92, 15, 19, 0, 0, 7);
      g.fill();
    }
  }

  /** He's only going to fetch his torch. */
  private somebody(g: Pen, k: number): void {
    const x = -190 + k * (W + 380);
    const y = H + 34 - Math.sin(k * Math.PI) * 60 + Math.abs(Math.sin(k * 26)) * -13;
    g.save();
    g.translate(x, y);
    g.rotate(0.05 * Math.sin(k * 26));
    g.filter = 'blur(5px)';
    g.fillStyle = 'rgba(24,13,3,.84)';
    g.beginPath();
    g.roundRect(-104, -190, 208, 156, 46);
    g.roundRect(-128, -142, 26, 62, 12);
    g.roundRect(102, -142, 26, 62, 12);
    g.roundRect(-26, -40, 52, 26, 6);
    g.roundRect(-88, -20, 176, 130, 40);
    g.fill();
    g.fillRect(-5, -240, 10, 56);
    g.beginPath();
    g.arc(0, -246, 17, 0, 7);
    g.fill();
    // a hand in front of the light, because one shouldn't be seen
    g.beginPath();
    g.roundRect(104, -40 - Math.sin(k * 26) * 14, 86, 28, 14);
    g.arc(196, -28 - Math.sin(k * 26) * 14, 24, 0, 7);
    g.fill();
    g.restore();
  }

  private dirt(g: Pen): void {
    if (Math.random() < 0.09) this.lines.push({ x: Math.random() * W, v: (Math.random() - 0.5) * 5, life: 8 + Math.random() * 50, dark: Math.random() < 0.55 });
    if (Math.random() < 0.07) this.hairs.push({ x: Math.random() * W, y: Math.random() * H, a: Math.random() * 7, long: 20 + Math.random() * 60, life: 2 + Math.random() * 5 });
    this.lines = this.lines.filter((l) => l.life-- > 0);
    this.hairs = this.hairs.filter((l) => l.life-- > 0);
    g.lineCap = 'round';
    for (const l of this.lines) {
      l.x += l.v * Math.random();
      g.strokeStyle = l.dark ? 'rgba(30,16,2,.35)' : 'rgba(255,248,226,.5)';
      g.lineWidth = 1 + Math.random();
      g.beginPath();
      g.moveTo(l.x, 0);
      g.lineTo(l.x + Math.random() * 3, H);
      g.stroke();
    }
    g.strokeStyle = 'rgba(26,14,2,.7)';
    g.lineWidth = 2;
    for (const h of this.hairs) {
      g.beginPath();
      g.moveTo(h.x, h.y);
      g.bezierCurveTo(h.x + Math.cos(h.a) * h.long, h.y + Math.sin(h.a) * h.long, h.x + Math.cos(h.a + 1.4) * h.long, h.y + Math.sin(h.a + 1.4) * h.long, h.x + Math.cos(h.a + 0.8) * h.long * 1.7, h.y + Math.sin(h.a + 0.8) * h.long * 1.7);
      g.stroke();
    }
    for (let i = 0; i < 9; i++) {
      g.fillStyle = Math.random() < 0.6 ? 'rgba(26,14,2,.6)' : 'rgba(255,250,232,.7)';
      g.beginPath();
      g.arc(Math.random() * W, Math.random() * H, Math.random() * 3.2, 0, 7);
      g.fill();
    }
  }

  /** The lamp is too hot for a picture that doesn't move. */
  private fire(g: Pen): void {
    const [cc, cg] = this.char;
    const [hc, hg] = this.hole;
    const a = cg.createImageData(BW, BH);
    const b = hg.createImageData(BW, BH);
    // (outside the picture it's still dark in the cinema, but not when it's gone)
    this.canvas.classList.toggle('dark', this.burn < 0.4);
    const k = this.burn * 1.32 - 0.02;
    for (let i = 0; i < this.heat.length; i++) {
      const d = this.heat[i] - k;
      const j = i * 4;
      if (d < 0.2) {
        // brown, then black, and right at the edge it glows
        const e = clamp(1 - d / 0.2);
        const hot = clamp(1.25 - Math.abs(d - 0.007) / 0.011) * (0.8 + Math.random() * 0.2);
        const mix = (from: number, to: number) => from + (to - from) * hot;
        a.data[j] = mix(74 * (1 - e) + 12, 255);
        a.data[j + 1] = mix(40 * (1 - e) + 4, 120 + 110 * hot);
        a.data[j + 2] = mix(10 * (1 - e), 20 + 90 * hot * hot);
        a.data[j + 3] = Math.max(255 * Math.min(1, e * 1.35), 255 * hot);
      }
      b.data[j + 3] = 255 * clamp(0.5 - d / 0.008);
    }
    cg.putImageData(a, 0, 0);
    hg.putImageData(b, 0, 0);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = 'high';
    g.drawImage(cc, 0, 0, W, H);
    g.globalCompositeOperation = 'destination-out';
    g.drawImage(hc, 0, 0, W, H);
    g.globalCompositeOperation = 'source-over';
  }

  remove(): void {
    this.canvas.remove();
  }
}
