import type { Show } from '../engine/show.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A SMALL PICTURE OF THE TV for the phone, so the host can see where to throw and
//  draw. The 3D picture is simply copied; the slides and signs in front of it are
//  web page, which nobody can photograph – so they're drawn once more, roughly:
//  boxes, colours and words.
// ─────────────────────────────────────────────────────────────────────────────

const W = 480;
const H = 270;
/** Seconds between two pictures. */
const EVERY = 0.4;

export class Watch {
  /** Somebody is looking until then (the phone says so again now and then). */
  private until = 0;
  private next = 0;
  private busy = false;
  private readonly page: CanvasRenderingContext2D;

  constructor(private readonly show: Show) {
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    this.page = c.getContext('2d')!;
  }

  look(on: boolean): void {
    this.until = on ? performance.now() + 180_000 : 0;
    this.next = 0;
  }

  /** Right after the show has been drawn (its canvas forgets the picture after that). */
  take(): void {
    const now = performance.now();
    if (this.busy || now > this.until || now < this.next || !this.show.remote.phones) return;
    this.next = now + EVERY * 1000;
    const { stage } = this.show;
    const g = this.page;
    g.globalAlpha = 1;
    g.fillStyle = '#0a0b14';
    g.fillRect(0, 0, W, H);
    if (stage.mode !== 'off' || stage.covered) {
      // the frame's part of the canvas
      const gl = stage.renderer.domElement;
      const r = stage.frame.getBoundingClientRect();
      const k = gl.width / Math.max(1, gl.clientWidth);
      const [fw, fh] = [1920 * stage.scale, 1080 * stage.scale];
      const [cx, cy] = [r.left + r.width / 2, r.top + r.height / 2];
      const [sx, sy] = document.getElementById('tv')!.style.transform ? [(window.innerWidth - fw) / 2, (window.innerHeight - fh) / 2] : [cx - fw / 2, cy - fh / 2];
      try {
        g.drawImage(gl, sx * k, sy * k, fw * k, fh * k, 0, 0, W, H);
      } catch {
        /* then only the signs */
      }
    }
    if (!stage.covered) this.signs(g);
    this.busy = true;
    g.canvas.toBlob(
      (b) => {
        if (!b) {
          this.busy = false;
          return;
        }
        const read = new FileReader();
        read.onload = () => void this.show.remote.extra({ type: 'tv', jpg: read.result as string }).finally(() => (this.busy = false));
        read.onerror = () => (this.busy = false);
        read.readAsDataURL(b);
      },
      'image/jpeg',
      0.62,
    );
  }

  private signs(g: CanvasRenderingContext2D): void {
    const { frame, scale } = this.show.stage;
    const home = frame.getBoundingClientRect();
    const k = W / 1920 / scale;
    // (when the picture is turned or shrunk there's no telling where things are)
    if (Math.abs(home.width / (1920 * scale) - 1) > 0.02 || !scale) return;
    let left = 420;
    const walk = (e: Element, alpha: number): void => {
      if (left-- <= 0 || !(e instanceof HTMLElement || e instanceof SVGElement)) return;
      const s = getComputedStyle(e);
      const a = alpha * Number(s.opacity);
      if (s.display === 'none' || s.visibility === 'hidden' || a < 0.05) return;
      const r = e.getBoundingClientRect();
      const [x, y, w, h] = [(r.left - home.left) * k, (r.top - home.top) * k, r.width * k, r.height * k];
      const seen = w > 1 && h > 1 && x < W && y < H && x + w > 0 && y + h > 0;
      g.globalAlpha = a;
      if (seen && e instanceof HTMLCanvasElement) {
        if (e.width) {
          try {
            g.drawImage(e, x, y, w, h);
          } catch {
            /* … */
          }
        }
      } else if (seen && e instanceof HTMLImageElement) {
        if (e.complete && e.naturalWidth) g.drawImage(e, x, y, w, h);
      } else if (seen && e instanceof HTMLElement) {
        const back = s.backgroundImage !== 'none' ? firstColor(s.backgroundImage) : s.backgroundColor;
        if (back && back !== 'rgba(0, 0, 0, 0)' && back !== 'transparent') {
          g.fillStyle = back;
          g.beginPath();
          g.roundRect(x, y, w, h, Math.min(w / 2, h / 2, (parseFloat(s.borderTopLeftRadius) || 0) * (W / 1920)));
          g.fill();
        }
        for (const n of e.childNodes) {
          const text = n.nodeType === Node.TEXT_NODE ? n.textContent!.trim() : '';
          const size = parseFloat(s.fontSize) * (W / 1920);
          if (!text || size < 3.5) continue;
          g.font = `${s.fontWeight} ${size}px ${s.fontFamily}`;
          g.fillStyle = s.color;
          g.textBaseline = 'middle';
          const range = document.createRange();
          range.selectNodeContents(n);
          const t = range.getBoundingClientRect();
          const lines = Math.max(1, Math.round((t.height * k) / (size * 1.25)));
          const each = Math.ceil(text.length / lines);
          for (let i = 0; i < lines; i++) {
            g.fillText(text.slice(i * each, (i + 1) * each), (t.left - home.left) * k, (t.top - home.top) * k + size * (0.62 + i * 1.22), (t.width * k) + 4);
          }
        }
      }
      if (e instanceof HTMLElement) for (const c of e.children) walk(c, a);
    };
    for (const c of frame.children) walk(c, 1);
    g.globalAlpha = 1;
  }
}

function firstColor(image: string): string | null {
  return /(rgba?\([^)]*\)|#[0-9a-f]{3,8})/i.exec(image)?.[1] ?? null;
}
