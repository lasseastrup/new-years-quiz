import { CONFIG } from '../../config.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  How much the graphics card is asked to do. The show starts at the level the
//  computer can handle (measured while the boring slides are on screen, see
//  bench.ts) and quietly steps down if the picture starts to stutter. Nothing in
//  the games depends on it: only the picture changes.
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
const HZ_KEY = 'nytaarsquiz-hz';
/** A frame slower than this (ms) counts as stutter: under about 45 pictures per second … */
const SLOW_MS = 22;
/** … unless the screen itself is that slow: some TVs only show 30 pictures a second. */
const SLOW_BEATS = 1.35;

class Quality {
  /** The level right now. */
  private index = 2;
  /** The level this computer can handle. A very heavy game may need a lower one, for itself. */
  private home = 2;
  private readonly lower = new Map<string, number>();
  private part = '';
  private readonly fixed: boolean;
  private listeners = new Set<(t: Tier) => void>();
  private slow = 0;
  private frames = 0;
  private rest = 0;
  /** ms between two pictures on this screen, measured while there's nothing to draw. */
  private beat = 1000 / 60;
  private beats: number[] = [];
  /** ms it takes to draw a picture, measured during the first slides (0 = not measured). */
  measured = 0;

  constructor() {
    const asked = new URLSearchParams(location.search).get('quality') ?? CONFIG.look.quality;
    const named = TIERS.findIndex((t) => t.name === asked || (asked === 'hoej' && t.name === 'høj'));
    this.fixed = named >= 0;
    if (named >= 0) this.index = this.home = named;
    else {
      try {
        const saved = TIERS.findIndex((t) => t.name === localStorage.getItem(KEY));
        if (saved >= 0) this.index = this.home = saved;
        const hz = Number(localStorage.getItem(HZ_KEY));
        if (hz >= 20 && hz <= 400) this.beat = 1000 / hz;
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

  /** For the host's help: "høj · 60 billeder i sekundet". */
  get report(): string {
    const hz = Math.round(1000 / this.beat);
    return `${this.tier.name}${this.fixed ? ' (valgt)' : ''} · skærmen viser ${hz} billeder i sekundet`;
  }

  onChange(fn: (t: Tier) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  /** The computer has been measured: this is its level from now on. */
  set(name: QualityName): void {
    const i = TIERS.findIndex((t) => t.name === name);
    if (i < 0) return;
    this.home = i;
    this.lower.clear();
    this.save(KEY, name);
    this.to(i);
  }

  private to(i: number): void {
    if (i === this.index) return;
    this.index = i;
    this.settle(4);
    console.info(`🖥️ Grafik: ${this.tier.name}`);
    for (const fn of [...this.listeners]) fn(this.tier);
  }

  private save(key: string, value: string): void {
    try {
      localStorage.setItem(key, value);
    } catch {
      /* ignore */
    }
  }

  /** The device pixel ratio for a window of w × h CSS pixels. */
  ratio(w: number, h: number): number {
    const t = this.tier;
    return Math.min(window.devicePixelRatio || 1, t.maxRatio, Math.sqrt(t.maxPixels / Math.max(1, w * h)));
  }

  /**
   * A new part of the show or a new game begins (called before it's built). It gets
   * the computer's own level, unless it was too heavy for that the last time.
   */
  enter(id: string): void {
    this.part = id.split('-')[0];
    this.settle();
    if (!this.fixed) this.to(Math.min(this.home, this.lower.get(this.part) ?? this.home));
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
    if (ms > Math.max(SLOW_MS, this.beat * SLOW_BEATS)) this.slow++;
    if (this.frames < 150) return;
    const share = this.slow / this.frames;
    this.slow = this.frames = 0;
    if (share <= 0.4) return;
    this.lower.set(this.part, this.index - 1);
    // one game may be too heavy; if there are two, the computer isn't as strong as we thought
    const heavy = [...this.lower.values()].filter((i) => i < this.home);
    if (heavy.length > 1) {
      this.home = Math.max(...heavy);
      this.save(KEY, TIERS[this.home].name);
    }
    this.to(this.index - 1);
  }

  /** The graphics card has given up once: for the rest of this evening it's asked for a little less. */
  ease(): void {
    if (this.fixed || this.index === 0) return;
    this.home = this.index - 1;
    this.to(this.home);
  }

  /** The time between two frames with nothing to draw: that's how often this screen can show a new picture. */
  idle(ms: number): void {
    if (ms <= 1 || ms > 60) return;
    this.beats.push(ms);
    if (this.beats.length < 90) return;
    this.beats.sort((a, b) => a - b);
    this.beat = this.beats[45];
    this.beats.length = 0;
    this.save(HZ_KEY, (1000 / this.beat).toFixed(1));
  }

  /** Forget the last few frames (a new scene has just been built). */
  settle(seconds = 2): void {
    this.slow = this.frames = 0;
    this.rest = Math.max(this.rest, seconds);
  }
}

export const quality = new Quality();
