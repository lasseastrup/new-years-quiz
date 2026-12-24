import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  KEDEZILLA's face: a few letters in Arial on an old computer screen. It's all
//  the feeling it has.
// ─────────────────────────────────────────────────────────────────────────────

export type KedeMood =
  | 'bored' | 'look' | 'huh' | 'angry' | 'hurt' | 'yawn' | 'tired' | 'roar' | 'beam' | 'scared' | 'beaten' | 'happy' | 'sorry' | 'off';

/** Left eye, mouth, right eye. */
const FACES: Record<KedeMood, [string, string, string]> = {
  bored: ['–', '_', '–'],
  look: ['•', '_', '•'],
  huh: ['o', '.', 'O'],
  angry: ['ò', '–', 'ó'],
  hurt: ['>', '~', '<'],
  yawn: ['–', 'O', '–'],
  tired: ['–', '~', '–'],
  roar: ['ò', 'O', 'ó'],
  beam: ['', '', ''],
  scared: ['O', 'o', 'O'],
  beaten: ['x', '_', 'x'],
  happy: ['^', 'u', '^'],
  sorry: ['•', 'n', '•'],
  off: ['', '', ''],
};

const W = 512;
const H = 384;
const ARIAL = 'Arial, Helvetica, "Liberation Sans", sans-serif';

export class KedeFace {
  readonly canvas = document.createElement('canvas');
  readonly texture: THREE.CanvasTexture;
  mood: KedeMood = 'off';
  /** The mouth while it speaks (0–1). */
  talk = 0;
  /** Where it looks (-1 … 1). */
  readonly gaze = new THREE.Vector2();
  /** A slide instead of a face: a title, and what's under it (null = its face again). */
  slide: [title: string, text: string] | null = null;
  /** Splashes of paint on the glass. */
  private splats: { x: number; y: number; r: number; color: string; seed: number }[] = [];
  private g: CanvasRenderingContext2D;
  private key = '';
  private blink = 2;
  private t = 0;
  private dirty = true;
  /** 1 = the picture has just been switched on (a white line that opens). */
  private warm = 0;

  constructor() {
    this.canvas.width = W;
    this.canvas.height = H;
    this.g = this.canvas.getContext('2d')!;
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.anisotropy = 4;
    this.draw();
  }

  set(mood: KedeMood): void {
    if (this.mood === 'off' && mood !== 'off') this.warm = 1;
    this.mood = mood;
  }

  /** Paint hits the screen (0–1 from the top left). */
  splat(x: number, y: number, r: number, color: string): void {
    this.splats.push({ x: x * W, y: y * H, r: r * W, color, seed: Math.random() * 10 });
    if (this.splats.length > 14) this.splats.shift();
    this.dirty = true;
  }
  wipe(): void {
    this.splats = [];
    this.dirty = true;
  }

  update(dt: number): void {
    this.t += dt;
    this.warm = Math.max(0, this.warm - dt * 1.6);
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = 1.8 + Math.random() * 3.5;
    const shut = this.blink < 0 ? 1 : 0;
    const talk = Math.round(this.talk * 3);
    const key = [this.slide?.join('/') ?? this.mood, talk, shut, Math.round(this.gaze.x * 10), Math.round(this.gaze.y * 10), this.warm > 0 ? this.warm : 0, this.mood === 'beam' ? Math.floor(this.t * 20) : 0].join('|');
    if (key === this.key && !this.dirty) return;
    this.key = key;
    this.dirty = false;
    this.draw(talk, shut === 1);
  }

  private draw(talk = 0, shut = false): void {
    const g = this.g;
    g.globalAlpha = 1;
    g.fillStyle = this.mood === 'off' ? '#0c0c0c' : this.mood === 'beam' ? '#f4f4f4' : '#212121';
    g.fillRect(0, 0, W, H);
    if (this.slide && this.mood !== 'off') {
      const [title, text] = this.slide;
      g.fillStyle = '#f2f2f2';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `700 92px ${ARIAL}`;
      g.fillText(title, W / 2, 104, W - 50);
      g.fillRect(56, 164, W - 112, 5);
      g.font = `400 ${text.length > 6 ? 84 : 150}px ${ARIAL}`;
      g.fillText(text, W / 2, 266, W - 50);
    } else if (this.mood !== 'off' && this.mood !== 'beam') {
      const [l, m, r] = FACES[this.mood];
      const quiet = this.mood === 'bored' || this.mood === 'look' || this.mood === 'huh' || this.mood === 'angry' || this.mood === 'happy' || this.mood === 'sorry' || this.mood === 'tired';
      const blinks = shut && l !== '–' && l !== '>' && l !== 'x' && l !== '^';
      const mouth = quiet && talk > 0 ? ['_', '.', 'o', 'O'][talk] : m;
      const gx = this.gaze.x * 46;
      const gy = this.gaze.y * 26;
      g.fillStyle = '#f2f2f2';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const put = (t: string, x: number, y: number, size: number) => {
        g.font = `700 ${size}px ${ARIAL}`;
        // letters sit at different heights in their line: put the ink itself in the middle
        const b = g.measureText(t);
        g.fillText(t, x, y + (b.actualBoundingBoxAscent - b.actualBoundingBoxDescent) / 2);
      };
      put(blinks ? '–' : l, 146 + gx, 138 + gy, l === '•' ? 230 : 190);
      put(blinks ? '–' : r, 366 + gx, 138 + gy, r === '•' ? 230 : 190);
      put(mouth, 256 + gx * 0.6, 274 + gy * 0.6, mouth === 'O' ? (this.mood === 'yawn' || this.mood === 'roar' ? 210 : 150) : 170);
    }
    for (const s of this.splats) {
      g.fillStyle = s.color;
      for (let i = 0; i < 13; i++) {
        const a = i * 2.4 + s.seed;
        const d = i === 0 ? 0 : s.r * (0.35 + 0.5 * Math.abs(Math.sin(i * 7.3 + s.seed)));
        g.beginPath();
        g.arc(s.x + Math.cos(a) * d, s.y + Math.sin(a) * d, i === 0 ? s.r * 0.72 : s.r * (0.16 + 0.24 * Math.abs(Math.sin(i * 3.1 + s.seed))), 0, 7);
        g.fill();
      }
      // it runs down the glass
      for (let i = -1; i <= 1; i++) g.fillRect(s.x + i * s.r * 0.42 - 6, s.y, 12, s.r * (1.1 + 0.6 * Math.sin(i * 5 + s.seed)));
    }
    // the lines of an old screen
    g.fillStyle = 'rgba(0,0,0,.16)';
    for (let y = 0; y < H; y += 6) g.fillRect(0, y, W, 2);
    if (this.warm > 0 && this.mood !== 'off') {
      const k = 1 - this.warm;
      const open = Math.max(0.012, Math.min(1, (k - 0.35) * 2.6));
      g.fillStyle = '#0c0c0c';
      g.fillRect(0, 0, W, (H / 2) * (1 - open));
      g.fillRect(0, H - (H / 2) * (1 - open), W, (H / 2) * (1 - open));
      g.fillStyle = `rgba(255,255,255,${(this.warm * 0.9).toFixed(2)})`;
      const wide = Math.min(1, k * 4);
      g.fillRect((W / 2) * (1 - wide), (H / 2) * (1 - open), W * wide, H * open);
    }
    this.texture.needsUpdate = true;
  }
}
