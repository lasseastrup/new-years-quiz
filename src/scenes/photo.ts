import { kurtSvg } from '../ui/kurt.ts';
import type { Show } from '../engine/show.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Real photographs of what is on the stage, kept for the prize-giving at the
//  end. They have their own place in the browser's storage: the show's own save
//  is written again and again, and should stay small.
// ─────────────────────────────────────────────────────────────────────────────

const KEY = 'nytaarsquiz-foto';
const WIDE = 1280;

let kurt: HTMLImageElement | null = null;
/** Kurt always manages to get into the picture. Draw him in good time. */
export function wakeKurt(): void {
  if (kurt) return;
  kurt = new Image();
  kurt.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(kurtSvg())}`;
}

/** Photograph the stage as it is right now, so many pixels wide. `bomb` = Kurt gets into it too, at the right edge. */
export function takePhoto(show: Show, bomb = true, W = WIDE): HTMLCanvasElement {
  const st = show.stage;
  const H = Math.round((W * 9) / 16);
  // the picture is only there right after it has been drawn
  st.render();
  const from = st.renderer.domElement;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const scale = Math.max(W / from.width, H / from.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(from, (W - from.width * scale) / 2, (H - from.height * scale) / 2, from.width * scale, from.height * scale);
  if (bomb && kurt?.complete && kurt.naturalWidth > 0) {
    // much too close to the camera, and a little out of focus
    g.save();
    g.translate(W * 0.955, H * 0.94);
    g.rotate(-0.22);
    g.filter = 'blur(1.6px)';
    g.shadowColor = 'rgba(20, 8, 50, .55)';
    g.shadowBlur = 34;
    const h = H * 0.92;
    const w = (h * 220) / 260;
    g.drawImage(kurt, -w / 2, -h * 0.56, w, h);
    g.restore();
  }
  return c;
}

export function savePhoto(c: HTMLCanvasElement): void {
  try {
    localStorage.setItem(KEY, c.toDataURL('image/jpeg', 0.84));
  } catch {
    /* no room: then there is no picture at the end */
  }
}

/** The team photo as an image address, or null if it was never taken. */
export function savedPhoto(): string | null {
  try {
    const s = localStorage.getItem(KEY);
    return s?.startsWith('data:image/') ? s : null;
  } catch {
    return null;
  }
}
