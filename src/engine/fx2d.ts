import { rand, pick } from './util.ts';

interface Bit {
  x: number; y: number; vx: number; vy: number;
  rot: number; vr: number; w: number; h: number;
  color: string; life: number; maxLife: number;
  kind: 'confetti' | 'spark' | 'star' | 'emoji';
  text?: string;
}

const CONFETTI = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff', '#ff9f1c', '#ffffff'];

/** 2D particle overlay (confetti, sparks) drawn on top of the slides. Coordinates are 1920×1080. */
export class Fx2D {
  private ctx: CanvasRenderingContext2D;
  private bits: Bit[] = [];

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(pixelScale: number): void {
    this.canvas.width = Math.round(1920 * pixelScale);
    this.canvas.height = Math.round(1080 * pixelScale);
    this.ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
  }

  confetti(x = 960, y = 540, count = 160, spread = 1): void {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(300, 1100) * spread;
      this.bits.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s - rand(200, 700),
        rot: rand(0, 6), vr: rand(-12, 12), w: rand(10, 22), h: rand(6, 12),
        color: pick(CONFETTI), life: 0, maxLife: rand(2.5, 4.5), kind: 'confetti',
      });
    }
  }

  /** Confetti raining from the top edge. */
  rain(count = 200): void {
    for (let i = 0; i < count; i++) {
      this.bits.push({
        x: rand(0, 1920), y: rand(-600, -20), vx: rand(-60, 60), vy: rand(100, 400),
        rot: rand(0, 6), vr: rand(-8, 8), w: rand(10, 22), h: rand(6, 12),
        color: pick(CONFETTI), life: 0, maxLife: rand(4, 7), kind: 'confetti',
      });
    }
  }

  sparks(x: number, y: number, color = '#ffd23f', count = 40): void {
    for (let i = 0; i < count; i++) {
      const a = rand(0, Math.PI * 2);
      const s = rand(200, 800);
      this.bits.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: 0, vr: 0, w: rand(3, 7), h: 0,
        color, life: 0, maxLife: rand(0.4, 0.9), kind: 'spark',
      });
    }
  }

  emojiBurst(x: number, y: number, emojis: string[], count = 24): void {
    for (let i = 0; i < count; i++) {
      const a = rand(-Math.PI, 0);
      const s = rand(400, 1000);
      this.bits.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: rand(-1, 1), vr: rand(-4, 4), w: rand(48, 90), h: 0,
        color: '#fff', life: 0, maxLife: rand(2, 3.5), kind: 'emoji', text: pick(emojis),
      });
    }
  }

  clear(): void {
    this.bits = [];
    this.ctx.clearRect(0, 0, 1920, 1080);
  }

  get active(): boolean {
    return this.bits.length > 0;
  }

  update(dt: number): void {
    const ctx = this.ctx;
    ctx.clearRect(0, 0, 1920, 1080);
    if (!this.bits.length) return;
    const alive: Bit[] = [];
    for (const b of this.bits) {
      b.life += dt;
      if (b.life > b.maxLife || b.y > 1250) continue;
      alive.push(b);
      if (b.kind === 'confetti') {
        b.vx *= Math.pow(0.4, dt);
        b.vy = b.vy * Math.pow(0.5, dt) + 900 * dt * 0.6;
        b.x += b.vx * dt + Math.sin(b.life * 3 + b.rot) * 40 * dt;
      } else if (b.kind === 'emoji') {
        b.vy += 1400 * dt;
        b.x += b.vx * dt;
      } else {
        b.vx *= Math.pow(0.05, dt);
        b.vy = b.vy * Math.pow(0.05, dt) + 300 * dt;
        b.x += b.vx * dt;
      }
      b.y += b.vy * dt;
      b.rot += b.vr * dt;
      const fade = Math.min(1, (b.maxLife - b.life) / 0.6);
      ctx.globalAlpha = Math.max(0, fade);
      if (b.kind === 'confetti') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.scale(1, Math.cos(b.life * 8 + b.rot));
        ctx.fillStyle = b.color;
        ctx.fillRect(-b.w / 2, -b.h / 2, b.w, b.h);
        ctx.restore();
      } else if (b.kind === 'emoji') {
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        ctx.font = `${b.w}px "Apple Color Emoji","Segoe UI Emoji","Noto Color Emoji",sans-serif`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText(b.text ?? '🎉', 0, 0);
        ctx.restore();
      } else {
        ctx.fillStyle = b.color;
        ctx.beginPath();
        ctx.arc(b.x, b.y, b.w * (1 - b.life / b.maxLife), 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
    this.bits = alive;
  }
}
