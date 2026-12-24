import { rand } from '../../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The mouse that ate the power cable. Drawn by hand (well …) on a canvas, for
//  the power cut – and afterwards it lives on the board.
// ─────────────────────────────────────────────────────────────────────────────

export interface MouseLook {
  /** Which way it's facing: 1 = right, −1 = left. */
  dir: number;
  /** Where in its stride it is (radians); `run` = how much it's running, 0–1. */
  stride: number;
  run: number;
  /** Seconds, for whiskers and tail. */
  t: number;
  /** It has the plug in its mouth. */
  plug?: boolean;
  /** Frightened by the light, 0–1. */
  scared?: number;
  /** Both paws up: it surrenders. */
  hands?: boolean;
  hat?: boolean;
  blink?: boolean;
}

/** About 150 wide and 90 high; (x, y) is where its feet are. */
export function drawMouse(g: CanvasRenderingContext2D, x: number, y: number, o: MouseLook, size = 1): void {
  const S = Math.sin;
  const scared = o.scared ?? 0;
  const up = o.hands ? 1 : 0;
  g.save();
  g.translate(x, y);
  g.scale(size * o.dir, size);
  // sitting on its behind it's upright; running it's long
  const hop = Math.abs(S(o.stride)) * 9 * o.run;
  g.translate(0, -hop);
  const shake = scared * S(o.t * 60) * 1.6;
  g.translate(shake, 0);

  // the tail
  g.lineCap = 'round';
  g.lineJoin = 'round';
  g.strokeStyle = '#e79bab';
  g.lineWidth = 7;
  g.beginPath();
  g.moveTo(-40, -18);
  g.bezierCurveTo(-70, -8 + S(o.t * 5) * 8, -78, -46 + S(o.t * 4) * 12, -104, -34 + S(o.t * 6) * 16 - o.run * 12);
  g.stroke();

  // the feet that are furthest away
  const foot = (fx: number, phase: number, dark: boolean) => {
    const a = o.stride * 2 + phase;
    g.fillStyle = dark ? '#c98292' : '#f2a9b8';
    g.beginPath();
    g.ellipse(fx + S(a) * 17 * o.run, -4 - Math.max(0, Math.cos(a)) * 11 * o.run, 12, 6, 0, 0, 7);
    g.fill();
  };
  foot(-20, 2.2, true);
  if (!up) foot(26, 3.6, true);

  // body and head
  const fur = g.createLinearGradient(0, -78, 0, 0);
  fur.addColorStop(0, '#a9a0b8');
  fur.addColorStop(0.55, '#857c97');
  fur.addColorStop(1, '#5d5670');
  g.fillStyle = fur;
  g.save();
  g.translate(-4, -27 - up * 12);
  g.rotate(-0.12 - up * 0.75);
  g.beginPath();
  g.ellipse(0, 0, 45, 27, 0, 0, 7);
  g.fill();
  g.fillStyle = 'rgba(255,240,245,.35)';
  g.beginPath();
  g.ellipse(9, 12, 27, 11, 0.1, 0, 7);
  g.fill();
  g.restore();

  g.save();
  g.translate(36 - up * 6, -40 - up * 30);
  g.rotate(S(o.t * 2.3) * 0.05 - scared * 0.12);
  // the ear behind
  const ear = (ex: number, ey: number, r: number, dark: boolean) => {
    g.fillStyle = dark ? '#6d6582' : '#9a91ab';
    g.beginPath();
    g.ellipse(ex, ey + scared * 5, r, r * (1.05 - scared * 0.25), -0.2, 0, 7);
    g.fill();
    g.fillStyle = dark ? '#c98292' : '#f5b1bf';
    g.beginPath();
    g.ellipse(ex + 1, ey + 2 + scared * 5, r * 0.64, r * 0.68, -0.2, 0, 7);
    g.fill();
  };
  ear(7, -23, 15, true);
  g.fillStyle = fur;
  g.beginPath();
  g.moveTo(-20, 2);
  g.bezierCurveTo(-22, -26, 14, -30, 26, -10);
  g.bezierCurveTo(34, -4, 42, 0, 42, 5);
  g.bezierCurveTo(40, 14, 14, 24, -4, 20);
  g.bezierCurveTo(-14, 17, -20, 12, -20, 2);
  g.fill();
  ear(-11, -24, 18, false);
  // whiskers
  g.strokeStyle = 'rgba(255,255,255,.65)';
  g.lineWidth = 1.8;
  for (const k of [-1, 0, 1]) {
    g.beginPath();
    g.moveTo(31, 5 + k * 2);
    g.quadraticCurveTo(44, 6 + k * 8, 56, 5 + k * 13 + S(o.t * 9 + k) * 2.5);
    g.stroke();
  }
  // the eye
  if (o.blink) {
    g.strokeStyle = '#1a1626';
    g.lineWidth = 3.4;
    g.beginPath();
    g.arc(14, -6, 6, 0.25, Math.PI - 0.25);
    g.stroke();
  } else {
    const r = 6.4 + scared * 3;
    g.fillStyle = scared > 0.4 ? '#ffffff' : '#120f1c';
    g.beginPath();
    g.arc(14, -6, r + (scared > 0.4 ? 2 : 0), 0, 7);
    g.fill();
    g.fillStyle = '#120f1c';
    g.beginPath();
    g.arc(15, -6, scared > 0.4 ? 3.4 : r, 0, 7);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(16.6, -8.6, 2.2, 0, 7);
    g.fill();
  }
  // the nose
  g.fillStyle = '#ff8fa6';
  g.beginPath();
  g.ellipse(42, 3, 5.6, 4.8, 0, 0, 7);
  g.fill();
  if (o.plug) {
    // the plug, across its mouth
    g.save();
    g.translate(36, 15);
    g.rotate(0.18);
    g.fillStyle = '#f4f4f8';
    g.strokeStyle = '#b9b9c6';
    g.lineWidth = 2;
    g.beginPath();
    g.roundRect(-13, -8, 27, 17, 6);
    g.fill();
    g.stroke();
    g.fillStyle = '#c9a24a';
    g.fillRect(14, -5, 12, 3.4);
    g.fillRect(14, 2.4, 12, 3.4);
    g.restore();
  }
  if (o.hat) {
    g.save();
    g.translate(-2, -34);
    g.rotate(-0.16);
    g.fillStyle = '#ff3d7a';
    g.beginPath();
    g.moveTo(-14, 6);
    g.lineTo(0, -34);
    g.lineTo(14, 6);
    g.closePath();
    g.fill();
    g.strokeStyle = '#ffd23f';
    g.lineWidth = 4;
    g.beginPath();
    g.moveTo(-9, -8);
    g.lineTo(8, -13);
    g.moveTo(-13, 3);
    g.lineTo(12, -3);
    g.stroke();
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.arc(0, -35, 6, 0, 7);
    g.fill();
    g.restore();
  }
  g.restore();

  foot(-30, 0, false);
  if (up) {
    // "I give up"
    g.strokeStyle = '#8f86a1';
    g.lineWidth = 9;
    for (const k of [0, 1]) {
      const w = S(o.t * 9 + k * 2) * 4;
      g.beginPath();
      g.moveTo(16 + k * 12, -48);
      g.quadraticCurveTo(6 + k * 42, -56, 2 + k * 54 + w, -84);
      g.stroke();
      g.fillStyle = '#f2a9b8';
      g.beginPath();
      g.arc(2 + k * 54 + w, -86, 7, 0, 7);
      g.fill();
    }
  } else foot(16, 1.4, false);
  g.restore();
}

/** The mouse as a guest on the board: it sits on the headings and moves now and then. */
export class BoardMouse {
  readonly canvas = document.createElement('canvas');
  private readonly g: CanvasRenderingContext2D;
  private at = 0;
  private from = 0;
  private to = 0;
  private k = 1;
  private wait = 4;
  private t = 0;
  private blink = 2;
  private dir = 1;

  /** `ledge(i)` = the middle of the top edge of heading `i`, in frame pixels. */
  constructor(
    private readonly ledges: number,
    private readonly ledge: (i: number) => { x: number; y: number },
  ) {
    this.canvas.width = 520;
    this.canvas.height = 360;
    this.canvas.className = 'jb-mouse';
    this.g = this.canvas.getContext('2d')!;
    this.at = this.from = this.to = ledges - 1;
  }

  update(dt: number): void {
    this.t += dt;
    this.blink -= dt;
    if (this.blink < -0.12) this.blink = rand(1.5, 4);
    if (this.k < 1) {
      this.k = Math.min(1, this.k + dt / (0.38 * Math.abs(this.to - this.from) + 0.15));
      this.at = this.from + (this.to - this.from) * this.k;
      if (this.k >= 1) this.wait = rand(4, 13);
    } else {
      this.wait -= dt;
      if (this.wait <= 0) {
        this.from = this.at = this.to;
        do this.to = Math.floor(rand(0, this.ledges));
        while (this.to === this.from && this.ledges > 1);
        this.dir = this.to > this.from ? 1 : -1;
        this.k = 0;
      }
    }
    const i = Math.floor(this.at);
    const f = this.at - i;
    const a = this.ledge(i);
    const b = this.ledge(Math.min(this.ledges - 1, i + 1));
    // it jumps across the gaps
    const jump = f > 0.36 && f < 0.64 ? Math.sin(((f - 0.36) / 0.28) * Math.PI) * 34 : 0;
    const x = a.x + (b.x - a.x) * f;
    const y = a.y + (b.y - a.y) * f - jump;
    this.canvas.style.transform = `translate(${x - 130}px, ${y - 158}px)`;
    const g = this.g;
    g.clearRect(0, 0, 520, 360);
    drawMouse(g, 260, 318, { dir: this.dir, stride: this.t * 15, run: this.k < 1 ? 1 : 0, t: this.t, hat: true, blink: this.blink < 0 }, 1.9);
  }
}
