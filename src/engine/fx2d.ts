import { rand, pick } from './util.ts';

interface Bit {
  x: number; y: number; vx: number; vy: number;
  rot: number; vr: number; w: number; h: number;
  color: string; life: number; maxLife: number;
  kind: 'confetti' | 'spark' | 'star' | 'emoji' | 'rocket' | 'ember' | 'twinkle';
  text?: string;
  /** rockets: height where they explode, and the colours of the burst */
  ty?: number;
  colors?: string[];
}

const FIREWORK_COLORS = [
  ['#ffd23f', '#ff4d4d'], ['#3ddcff', '#ffffff'], ['#ff4d8d', '#ffd23f'], ['#4ce0a0', '#3ddcff'],
  ['#a66bff', '#ff4d8d'], ['#ffffff', '#ffd23f'], ['#ff9f1c', '#a66bff'],
];

const CONFETTI = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff', '#ff9f1c', '#ffffff'];

/** 2D particle overlay (confetti, sparks) drawn on top of the slides. Coordinates are 1920×1080. */
export class Fx2D {
  private ctx: CanvasRenderingContext2D;
  private bits: Bit[] = [];
  /** When false nothing new is spawned (the "boring" levels of the board). */
  enabled = true;

  constructor(private canvas: HTMLCanvasElement) {
    this.ctx = canvas.getContext('2d')!;
  }

  resize(pixelScale: number): void {
    this.canvas.width = Math.round(1920 * pixelScale);
    this.canvas.height = Math.round(1080 * pixelScale);
    this.ctx.setTransform(pixelScale, 0, 0, pixelScale, 0, 0);
  }

  confetti(x = 960, y = 540, count = 160, spread = 1): void {
    if (!this.enabled) return;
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
    if (!this.enabled) return;
    for (let i = 0; i < count; i++) {
      this.bits.push({
        x: rand(0, 1920), y: rand(-600, -20), vx: rand(-60, 60), vy: rand(100, 400),
        rot: rand(0, 6), vr: rand(-8, 8), w: rand(10, 22), h: rand(6, 12),
        color: pick(CONFETTI), life: 0, maxLife: rand(4, 7), kind: 'confetti',
      });
    }
  }

  sparks(x: number, y: number, color = '#ffd23f', count = 40): void {
    if (!this.enabled) return;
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
    if (!this.enabled) return;
    for (let i = 0; i < count; i++) {
      const a = rand(-Math.PI, 0);
      const s = rand(400, 1000);
      this.bits.push({
        x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: rand(-1, 1), vr: rand(-4, 4), w: rand(48, 90), h: 0,
        color: '#fff', life: 0, maxLife: rand(2, 3.5), kind: 'emoji', text: pick(emojis),
      });
    }
  }

  /** A rocket flies up from the bottom and bursts at (x, y). */
  firework(x: number, y: number, colors = pick(FIREWORK_COLORS)): void {
    if (!this.enabled) return;
    const sx = x + rand(-120, 120);
    const t = rand(0.7, 1.0);
    this.bits.push({
      x: sx, y: 1100, vx: (x - sx) / t, vy: (y - 1100) / t, rot: 0, vr: 0, w: 3, h: 0,
      color: '#ffe9b0', life: 0, maxLife: t + 0.5, kind: 'rocket', ty: y, colors,
    });
  }

  /** A small glittering sparkle (comet trails). */
  twinkle(x: number, y: number, color = '#ffffff'): void {
    if (!this.enabled) return;
    const a = rand(0, Math.PI * 2);
    const s = rand(20, 120);
    this.bits.push({
      x, y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: rand(0, 6), vr: rand(-6, 6), w: rand(5, 11), h: 0,
      color, life: 0, maxLife: rand(0.5, 1.1), kind: 'twinkle',
    });
  }

  private burst(b: Bit): void {
    const colors = b.colors ?? ['#ffd23f', '#ffffff'];
    const n = 90;
    const power = rand(380, 560);
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2 + rand(-0.05, 0.05);
      const s = power * rand(0.85, 1.05);
      this.bits.push({
        x: b.x, y: b.y, vx: Math.cos(a) * s, vy: Math.sin(a) * s, rot: 0, vr: 0, w: rand(2.4, 3.6), h: 0,
        color: colors[i % colors.length], life: 0, maxLife: rand(1.3, 2.0), kind: 'ember',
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
      if (b.kind === 'rocket') {
        if (b.y <= (b.ty ?? 0)) {
          this.burst(b);
          alive.pop();
          continue;
        }
      } else if (b.kind === 'ember') {
        b.vx *= Math.pow(0.18, dt);
        b.vy = b.vy * Math.pow(0.18, dt) + 160 * dt;
        b.x += b.vx * dt;
      } else if (b.kind === 'twinkle') {
        b.vx *= Math.pow(0.1, dt);
        b.vy = b.vy * Math.pow(0.1, dt) + 30 * dt;
        b.x += b.vx * dt;
      }
      if (b.kind === 'rocket' || b.kind === 'ember' || b.kind === 'twinkle') {
        if (b.kind === 'rocket') b.x += b.vx * dt;
      } else if (b.kind === 'confetti') {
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
      if (b.kind === 'rocket' || b.kind === 'ember') {
        // glowing streaks, added on top of each other
        ctx.globalCompositeOperation = 'lighter';
        ctx.strokeStyle = b.color;
        ctx.lineWidth = b.w;
        ctx.lineCap = 'round';
        const k = b.kind === 'rocket' ? 0.06 : 0.05;
        ctx.beginPath();
        ctx.moveTo(b.x - b.vx * k, b.y - b.vy * k);
        ctx.lineTo(b.x, b.y);
        ctx.stroke();
        if (b.kind === 'ember' && b.life > b.maxLife * 0.6 && Math.random() < 0.3) {
          ctx.fillStyle = '#fff';
          ctx.fillRect(b.x - 1.5, b.y - 1.5, 3, 3);
        }
        ctx.globalCompositeOperation = 'source-over';
      } else if (b.kind === 'twinkle') {
        ctx.globalCompositeOperation = 'lighter';
        ctx.save();
        ctx.translate(b.x, b.y);
        ctx.rotate(b.rot);
        const r = b.w * (1 - b.life / b.maxLife);
        ctx.fillStyle = b.color;
        ctx.beginPath();
        for (let k = 0; k < 8; k++) {
          const rr = k % 2 ? r * 0.28 : r;
          const aa = (k / 8) * Math.PI * 2;
          ctx.lineTo(Math.cos(aa) * rr, Math.sin(aa) * rr);
        }
        ctx.closePath();
        ctx.fill();
        ctx.restore();
        ctx.globalCompositeOperation = 'source-over';
      } else if (b.kind === 'confetti') {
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
