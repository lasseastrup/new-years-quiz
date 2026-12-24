import * as THREE from 'three';
import type { AudioEngine } from '../engine/audio.ts';
import { quality } from '../engine/gfx/quality.ts';
import { el, rand } from '../engine/util.ts';
import type { PenId } from '../remote/protocol.ts';
import type { Glass } from './glass.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  DRAWING ON THE TV with a finger on the phone. The strokes come in small bits
//  and are drawn as they arrive: neon tubes, chalk, a rainbow, or stardust that
//  drifts off. When nobody has drawn for a while it all fades away by itself.
//
//  While the screen is frozen over, every pen scratches in the ice instead.
// ─────────────────────────────────────────────────────────────────────────────

const W = 1920;
const H = 1080;
/** Seconds a drawing stays after the last stroke. */
const STAY = 16;
const RAINBOW = ['#ff3b4e', '#ff9f1c', '#ffe03a', '#3fd977', '#35b6ff', '#9b5cff'];

interface Line {
  /** The last corner, and the middle of the last piece (the curve goes from middle to middle). */
  x: number;
  y: number;
  mx: number;
  my: number;
  /** The way it was going. */
  nx: number;
  ny: number;
  long: number;
}

type Pen2D = CanvasRenderingContext2D;

export class Ink {
  readonly root = el('div', 'magi-ink');
  private readonly glow = this.sheet('glow');
  private readonly tube = this.sheet('tube');
  private readonly light = this.sheet('light');
  private readonly stickers = el('div', 'magi-stickers');
  private readonly lines = new Map<number, Line>();
  private readonly chalks = new Map<string, CanvasPattern>();
  private readonly dust: Dust;
  /** Seconds since the last stroke. */
  private idle = 0;
  private any = false;
  /** Set while the screen is frozen over: takes the strokes. */
  scratch: ((x0: number, y0: number, x1: number, y1: number, first: boolean) => void) | null = null;

  constructor(
    glass: Glass,
    private readonly audio: AudioEngine,
  ) {
    this.dust = new Dust(glass);
    this.root.append(this.stickers);
    this.root.hidden = true;
  }

  private sheet(cls: string): Pen2D {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    c.className = cls;
    this.root.append(c);
    const g = c.getContext('2d')!;
    g.lineCap = g.lineJoin = 'round';
    return g;
  }

  get busy(): boolean {
    return this.dust.busy;
  }

  /** A bit of a stroke: x, y, x, y … in thousandths of the picture. */
  draw(id: number, pen: PenId, color: string, pts: number[]): void {
    if (!/^#[0-9a-f]{6}$/i.test(color)) color = '#ffffff';
    this.idle = 0;
    this.any = true;
    this.root.hidden = false;
    this.root.classList.remove('fade');
    let l = this.lines.get(id);
    for (let i = 0; i + 1 < pts.length; i += 2) {
      const x = (Math.min(1000, Math.max(0, pts[i])) / 1000) * W;
      const y = (Math.min(1000, Math.max(0, pts[i + 1])) / 1000) * H;
      if (!l) {
        l = { x, y, mx: x, my: y, nx: 0, ny: 1, long: rand(0, 900) };
        this.lines.set(id, l);
        if (this.lines.size > 60) this.lines.delete(this.lines.keys().next().value!);
        this.begin(pen);
        this.scratch?.(x, y, x, y, true);
        continue;
      }
      if (x === l.x && y === l.y) continue;
      this.piece(l, pen, color, x, y);
    }
  }

  private begin(pen: PenId): void {
    if (this.scratch) this.audio.play('scratch', { pitch: rand(1.1, 1.5), vol: 0.5 });
    else if (pen === 'neon') {
      this.audio.play('zap', { pitch: 1.6, vol: 0.16 });
      this.audio.play('hum', { vol: 0.25 });
      // the tube flickers before it's lit
      this.root.animate([{ opacity: 0.25 }, { opacity: 1 }, { opacity: 0.35 }, { opacity: 1 }], { duration: 260 });
    } else if (pen === 'kridt') this.audio.play('scratch', { pitch: 1.7, vol: 0.3 });
    else this.audio.play('sparkle', { vol: 0.35, pitch: rand(0.9, 1.3) });
  }

  private piece(l: Line, pen: PenId, color: string, x: number, y: number): void {
    const [mx, my] = [(l.x + x) / 2, (l.y + y) / 2];
    const [x0, y0, cx, cy] = [l.mx, l.my, l.x, l.y];
    if (this.scratch) this.scratch(x0, y0, x, y, false);
    else if (pen === 'stjerner') this.dust.along(l.x, l.y, x, y, color);
    else if (pen === 'regnbue') this.bands(l, x, y);
    else {
      const go = (g: Pen2D, w: number, style: string | CanvasPattern) => {
        g.lineWidth = w;
        g.strokeStyle = style;
        g.beginPath();
        g.moveTo(x0, y0);
        g.quadraticCurveTo(cx, cy, mx, my);
        g.lineTo(x, y);
        g.stroke();
      };
      if (pen === 'neon') {
        go(this.glow, 30, color);
        go(this.tube, 15, color);
        go(this.light, 6, '#ffffff');
      } else go(this.tube, 24, this.chalk(color));
    }
    l.long += Math.hypot(x - l.x, y - l.y);
    Object.assign(l, { x, y, mx, my });
  }

  /** Six stripes beside each other, that follow the bends. */
  private bands(l: Line, x: number, y: number): void {
    const g = this.tube;
    const [dx, dy] = [x - l.x, y - l.y];
    const d = Math.hypot(dx, dy) || 1;
    let [nx, ny] = [-dy / d, dx / d];
    // (always the same way up, and never a sudden turn)
    if (nx * l.nx + ny * l.ny < -0.2 && l.long > 0) [nx, ny] = [-nx, -ny];
    const k = Math.min(1, d / 40);
    const [ax, ay] = [l.nx, l.ny];
    nx = ax + (nx - ax) * k;
    ny = ay + (ny - ay) * k;
    const s = Math.hypot(nx, ny) || 1;
    nx /= s;
    ny /= s;
    g.lineWidth = 12.5;
    this.glow.lineWidth = 60;
    this.glow.strokeStyle = 'rgba(255, 210, 160, .35)';
    this.glow.beginPath();
    this.glow.moveTo(l.x, l.y);
    this.glow.lineTo(x, y);
    this.glow.stroke();
    RAINBOW.forEach((c, i) => {
      const o = (i - 2.5) * 11.5;
      g.strokeStyle = c;
      g.beginPath();
      g.moveTo(l.x + ax * o, l.y + ay * o);
      g.lineTo(x + nx * o, y + ny * o);
      g.stroke();
    });
    l.nx = nx;
    l.ny = ny;
    if (Math.random() < 0.5) this.dust.along(x, y, x + 1, y, '#fff3c4');
  }

  /** Chalk doesn't get into every pore. */
  private chalk(color: string): CanvasPattern {
    let p = this.chalks.get(color);
    if (p) return p;
    const c = document.createElement('canvas');
    c.width = c.height = 256;
    const g = c.getContext('2d')!;
    g.fillStyle = color;
    g.fillRect(0, 0, 256, 256);
    const img = g.getImageData(0, 0, 256, 256);
    // the wall's pores in two sizes, and streaks where the stick has dragged
    const grid = Float32Array.from({ length: 64 * 64 }, () => Math.random());
    for (let i = 0; i < 256 * 256; i++) {
      const [x, y] = [i % 256, Math.floor(i / 256)];
      const [gx, gy] = [x / 4, y / 4];
      const [ix, iy] = [Math.floor(gx), Math.floor(gy)];
      const [fx, fy] = [gx - ix, gy - iy];
      const q = (a: number, b: number) => grid[((iy + b) % 64) * 64 + ((ix + a) % 64)];
      const wide = (q(0, 0) * (1 - fx) + q(1, 0) * fx) * (1 - fy) + (q(0, 1) * (1 - fx) + q(1, 1) * fx) * fy;
      const k = wide * 0.72 + Math.random() * 0.28 + Math.sin((x + y) * 0.8 + wide * 3) * 0.05;
      img.data[i * 4 + 3] = Math.round(255 * Math.min(0.96, Math.max(0.04, (k - 0.2) * 3.4)));
    }
    g.putImageData(img, 0, 0);
    p = g.createPattern(c, 'repeat')!;
    this.chalks.set(color, p);
    return p;
  }

  /** A sticker on the screen. */
  stamp(emoji: string, u: number, v: number): void {
    this.root.hidden = false;
    this.root.classList.remove('fade');
    this.idle = 0;
    this.any = true;
    const d = el('i', 'magi-sticker');
    d.textContent = emoji.slice(0, 8);
    d.style.cssText = `left:${u * W}px;top:${v * H}px;--turn:${rand(-16, 16).toFixed(1)}deg`;
    this.stickers.append(d);
    while (this.stickers.childElementCount > 40) this.stickers.firstElementChild!.remove();
    this.audio.play('stamp', { pitch: rand(1.2, 1.5), vol: 0.7 });
  }

  /** The window wiper has come this far (pixels from the left). */
  wipe(x: number): void {
    for (const g of [this.glow, this.tube, this.light]) g.clearRect(0, 0, x, H);
    for (const s of [...this.stickers.children] as HTMLElement[]) if (parseFloat(s.style.left) < x) s.remove();
    if (x >= W) this.clear();
  }
  clear(): void {
    for (const g of [this.glow, this.tube, this.light]) g.clearRect(0, 0, W, H);
    this.stickers.replaceChildren();
    this.lines.clear();
    this.any = false;
    this.root.hidden = true;
  }

  update(dt: number): void {
    this.dust.update(dt);
    if (!this.any) return;
    this.idle += dt;
    if (this.idle > STAY) this.root.classList.add('fade');
    if (this.idle > STAY + 1.6) this.clear();
  }
}

// ── stardust ──

const DUST_VERT = /* glsl */ `
  attribute vec4 aLife;
  attribute vec3 aCol;
  attribute vec2 aVel;
  uniform float uT;
  uniform float uPx;
  varying vec3 vC;
  varying float vK;
  varying float vTurn;
  void main() {
    float t = uT - aLife.x;
    float k = t / aLife.y;
    vK = 0.0;
    gl_Position = vec4(2.0);
    gl_PointSize = 1.0;
    if (k < 0.0 || k >= 1.0) return;
    vec3 p = position;
    p.xy += aVel * (1.0 - exp(-t * 1.6)) / 1.6;
    p.y -= 0.32 * t * t;
    p.x += sin(t * 2.2 + aLife.w * 6.28) * 0.12 * t;
    float twinkle = 0.55 + 0.45 * sin(t * (7.0 + aLife.w * 9.0) + aLife.w * 40.0);
    vK = smoothstep(0.0, 0.06, k) * (1.0 - k) * twinkle;
    vC = aCol;
    vTurn = aLife.w * 6.28 + t * (aLife.w - 0.5) * 3.0;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = aLife.z * uPx / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const DUST_FRAG = /* glsl */ `
  varying vec3 vC;
  varying float vK;
  varying float vTurn;
  void main() {
    vec2 d = gl_PointCoord - 0.5;
    d = mat2(cos(vTurn), sin(vTurn), -sin(vTurn), cos(vTurn)) * d;
    float r = length(d) * 2.0;
    float star = max(0.0, 1.0 - r) * (0.14 / (0.04 + 12.0 * abs(d.x * d.y) + r * 0.5));
    float core = (1.0 - smoothstep(0.0, 0.32, r));
    gl_FragColor = vec4((vC * star * 1.4 + vec3(core)) * vK, 0.0);
  }
`;

class Dust {
  private readonly most = Math.round(5200 * Math.max(0.5, quality.tier.density));
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly a: Record<'pos' | 'life' | 'col' | 'vel', THREE.BufferAttribute>;
  private head = 0;
  private t = 0;
  private until = 0;

  constructor(private readonly glass: Glass) {
    const f = (n: number) => new THREE.BufferAttribute(new Float32Array(this.most * n), n).setUsage(THREE.DynamicDrawUsage);
    this.a = { pos: f(3), life: f(4), col: f(3), vel: f(2) };
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', this.a.pos);
    g.setAttribute('aLife', this.a.life);
    g.setAttribute('aCol', this.a.col);
    g.setAttribute('aVel', this.a.vel);
    this.points = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        name: 'Stardust', vertexShader: DUST_VERT, fragmentShader: DUST_FRAG, transparent: true, depthWrite: false, depthTest: false,
        // (light and nothing else: it's added to the show behind)
        blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor,
        uniforms: { uT: { value: 0 }, uPx: { value: 1000 } },
      }),
    );
    this.points.frustumCulled = false;
    this.points.renderOrder = 20;
    this.points.visible = false;
    glass.scene.add(this.points);
  }

  get busy(): boolean {
    return this.t < this.until;
  }

  along(x0: number, y0: number, x1: number, y1: number, color: string): void {
    const n = Math.max(1, Math.round((Math.hypot(x1 - x0, y1 - y0) / 7) * Math.max(0.5, quality.tier.density)));
    const c = new THREE.Color(color);
    const { pos, life, col, vel } = this.a;
    for (let i = 0; i < n; i++) {
      const k = Math.random();
      const j = this.head;
      this.head = (this.head + 1) % this.most;
      const off = (Math.random() - 0.5) * 34;
      pos.setXYZ(j, (x0 + (x1 - x0) * k + off - W / 2) / 100, (H / 2 - y0 - (y1 - y0) * k + (Math.random() - 0.5) * 34) / 100, 0.1);
      life.setXYZW(j, this.t - Math.random() * 0.03, rand(1.6, 5), rand(0.14, 0.62) * (Math.random() < 0.12 ? 1.8 : 1), Math.random());
      const w = Math.random() * 0.45;
      col.setXYZ(j, c.r + (1 - c.r) * w, c.g + (1 - c.g) * w, c.b + (1 - c.b) * w);
      vel.setXY(j, rand(-0.5, 0.5), rand(-0.35, 0.6));
    }
    for (const a of [pos, life, col, vel]) a.needsUpdate = true;
    this.until = this.t + 5;
    this.points.visible = true;
  }

  update(dt: number): void {
    if (!this.points.visible) return;
    this.t += dt;
    const u = this.points.material.uniforms;
    u.uT.value = this.t;
    u.uPx.value = this.glass.canvas.height / (2 * Math.tan(THREE.MathUtils.degToRad(this.glass.camera.fov / 2)));
    if (!this.busy) this.points.visible = false;
  }
}
