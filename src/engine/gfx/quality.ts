import { CONFIG } from '../../config.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  How much the graphics card is asked to do. The show starts at the level the
//  computer can handle (measured while the boring slides are on screen) and
//  quietly steps down if the picture starts to stutter. Nothing in the games
//  depends on it: only the picture changes.
// ─────────────────────────────────────────────────────────────────────────────

export type QualityName = 'lav' | 'mellem' | 'høj' | 'ultra';

export interface Tier {
  name: QualityName;
  /** Most pixels the 3D picture is drawn with (a 4K screen is scaled up from this). */
  maxPixels: number;
  /** Highest device pixel ratio used. */
  maxRatio: number;
  /** Antialiasing samples in the 3D picture. */
  msaa: number;
  /** Shadow map size (0 = no real shadows, soft blobs instead). */
  shadow: number;
  /** Soft contact shadows in corners and under things. */
  ao: boolean;
  /** Light shafts from the sun and the moon. */
  rays: boolean;
  /** Blurred background in the camera flights. */
  dof: boolean;
  /** How much grass, snow, confetti … (1 = everything). */
  density: number;
  /** Mirrors (ice, polished floors). */
  mirror: boolean;
}

export const TIERS: readonly Tier[] = [
  { name: 'lav', maxPixels: 1.0e6, maxRatio: 1, msaa: 2, shadow: 0, ao: false, rays: false, dof: false, density: 0.35, mirror: false },
  { name: 'mellem', maxPixels: 2.1e6, maxRatio: 1, msaa: 4, shadow: 1024, ao: false, rays: false, dof: false, density: 0.6, mirror: true },
  { name: 'høj', maxPixels: 2.6e6, maxRatio: 1.5, msaa: 4, shadow: 2048, ao: true, rays: true, dof: true, density: 1, mirror: true },
  { name: 'ultra', maxPixels: 4.8e6, maxRatio: 2, msaa: 4, shadow: 4096, ao: true, rays: true, dof: true, density: 1.4, mirror: true },
];

const KEY = 'nytaarsquiz-quality';
/** A frame slower than this (ms) counts as stutter: under about 45 pictures per second. */
const SLOW_MS = 22;

class Quality {
  private index = 2;
  private readonly fixed: boolean;
  private listeners = new Set<(t: Tier) => void>();
  private slow = 0;
  private frames = 0;
  private rest = 0;

  constructor() {
    const asked = new URLSearchParams(location.search).get('quality') ?? CONFIG.look.quality;
    const named = TIERS.findIndex((t) => t.name === asked || (asked === 'hoej' && t.name === 'høj'));
    this.fixed = named >= 0;
    if (named >= 0) this.index = named;
    else {
      try {
        const saved = TIERS.findIndex((t) => t.name === localStorage.getItem(KEY));
        if (saved >= 0) this.index = saved;
      } catch {
        /* private mode – start at the default */
      }
    }
  }

  get tier(): Tier {
    return TIERS[this.index];
  }

  /** True when the level was chosen in config.ts or in the address: it never changes by itself then. */
  get isFixed(): boolean {
    return this.fixed;
  }

  onChange(fn: (t: Tier) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  set(name: QualityName): void {
    const i = TIERS.findIndex((t) => t.name === name);
    if (i < 0 || i === this.index) return;
    this.index = i;
    this.slow = this.frames = 0;
    this.rest = 4;
    try {
      localStorage.setItem(KEY, name);
    } catch {
      /* ignore */
    }
    console.info(`🖥️ Grafik: ${name}`);
    for (const fn of [...this.listeners]) fn(this.tier);
  }

  /** The device pixel ratio for a window of w × h CSS pixels. */
  ratio(w: number, h: number): number {
    const t = this.tier;
    return Math.min(window.devicePixelRatio || 1, t.maxRatio, Math.sqrt(t.maxPixels / Math.max(1, w * h)));
  }

  /** The time a 3D frame took (ms). Steps down a level when too many in a row are slow. */
  frame(ms: number): void {
    if (this.fixed || this.index === 0) return;
    // a hidden tab, a breakpoint, or a scene being built: not the graphics card's fault
    if (ms > 250) return;
    if (this.rest > 0) {
      this.rest -= ms / 1000;
      return;
    }
    this.frames++;
    if (ms > SLOW_MS) this.slow++;
    if (this.frames < 150) return;
    const share = this.slow / this.frames;
    this.slow = this.frames = 0;
    if (share > 0.4) this.set(TIERS[this.index - 1].name);
  }

  /** Forget the last few frames (a new scene has just been built). */
  settle(seconds = 2): void {
    this.slow = this.frames = 0;
    this.rest = Math.max(this.rest, seconds);
  }
}

export const quality = new Quality();
