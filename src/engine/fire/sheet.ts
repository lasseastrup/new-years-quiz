import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  A sheet to draw a burst on: where each star starts, how fast it goes, how
//  long it burns, and in which colours. What is written here is all the graphics
//  card needs to know (see ../fireworks.ts).
// ─────────────────────────────────────────────────────────────────────────────

/** What kind of light it is (may be added together). */
export const SPARKLE = 1;
export const STROBE = 2;
export const FORM = 4;
export const SMOKE = 8;
export const BEE = 16;
/** White-hot in the first moment. */
export const HOT = 32;
/** A spark somebody has dropped: fades away from the start. */
export const SPARK = 64;
/** A dot in a picture. */
export const TWINKLE = 128;
/** One of hundreds that start in the same place: gets its light as they get room (or they'd only be a white spot). */
export const CROWD = 256;

/** A colour as the graphics card wants it: linear, 0–255. */
export type Ink = readonly [number, number, number];
const inks = new Map<string, Ink>();
const tmpC = new THREE.Color();
export function ink(c: string): Ink {
  let i = inks.get(c);
  if (!i) {
    tmpC.set(c);
    inks.set(c, (i = [Math.round(tmpC.r * 255), Math.round(tmpC.g * 255), Math.round(tmpC.b * 255)]));
  }
  return i;
}
export const WHITE: Ink = [255, 255, 255];

/** The most one single burst may use. */
const SHEET = 26_000;

/**
 *  A sheet to draw a burst on before it's lit. The shapes write on it; when
 *  they're done, it's copied to the graphics card in one piece.
 */
export class Sheet {
  readonly pos = new Float32Array(SHEET * 3);
  readonly vel = new Float32Array(SHEET * 3);
  readonly time = new Float32Array(SHEET * 4);
  readonly look = new Float32Array(SHEET * 4);
  readonly col = new Uint8Array(SHEET * 3);
  readonly col2 = new Uint8Array(SHEET * 3);
  n = 0;
  /** When the last of them burns out. */
  dies = 0;
  /** The time now, and where the burst is. */
  now = 0;
  readonly at = new THREE.Vector3();
  /** How much there may be of it (the computer's graphics level). */
  plenty = 1;

  // ── the pen: what the next star is like ──
  life = 2;
  size = 1.6;
  drag = 1.6;
  grav = 1;
  what = 0;
  /** At this point of its life (0–1) it turns from `c1` into `c2`. */
  change = 9;
  c1: Ink = WHITE;
  c2: Ink = WHITE;
  /** Lit this much later. */
  delay = 0;
  /** This sheet is one big burst (see CROWD). */
  crowd = false;

  begin(now: number, at: THREE.Vector3): this {
    this.n = 0;
    this.crowd = false;
    this.dies = now;
    this.now = now;
    this.at.copy(at);
    return this.pen();
  }

  /** A clean pen. */
  pen(life = 2, size = 1.6, drag = 1.6, grav = 1, what = 0): this {
    this.life = life;
    this.size = size;
    this.drag = drag;
    this.grav = grav;
    this.what = what;
    this.change = 9;
    this.delay = 0;
    return this;
  }

  color(c1: Ink, c2: Ink = c1): this {
    this.c1 = c1;
    this.c2 = c2;
    return this;
  }

  /** A star: from here (measured from the middle of the burst), this way. */
  star(vx: number, vy: number, vz: number, x = 0, y = 0, z = 0): void {
    const i = this.n;
    if (i >= SHEET) return;
    this.n++;
    const a = i * 3;
    const b = i * 4;
    const { pos, vel, time, look, col, col2, at, c1, c2 } = this;
    pos[a] = at.x + x;
    pos[a + 1] = at.y + y;
    pos[a + 2] = at.z + z;
    vel[a] = vx;
    vel[a + 1] = vy;
    vel[a + 2] = vz;
    const born = this.now + this.delay;
    time[b] = born;
    time[b + 1] = this.life;
    time[b + 2] = this.drag;
    time[b + 3] = this.grav;
    look[b] = this.size;
    look[b + 1] = this.crowd && x === 0 && y === 0 && z === 0 && !(this.what & (FORM | SPARK | SMOKE)) ? this.what | CROWD : this.what;
    look[b + 2] = Math.random();
    look[b + 3] = this.change;
    col[a] = c1[0];
    col[a + 1] = c1[1];
    col[a + 2] = c1[2];
    col2[a] = c2[0];
    col2[a + 1] = c2[1];
    col2[a + 2] = c2[2];
    if (born + this.life > this.dies) this.dies = born + this.life;
  }

  /** Where a star drawn with this pen has got to after `t` seconds. */
  where(vx: number, vy: number, vz: number, t: number): [number, number, number] {
    const k = Math.max(this.drag, 0.02);
    const s = (1 - Math.exp(-k * t)) / k;
    return [vx * s, vy * s - (9.8 * this.grav * (t - s)) / k, vz * s];
  }

  /**
   *  The sparks a star drops on its way: they stay where they were dropped, sink
   *  a little and go out. (Call it with the pen the star itself was drawn with.)
   */
  trail(vx: number, vy: number, vz: number, n: number, o: { life: number; size?: number; color?: Ink; until?: number; sparkle?: boolean; spread?: number; grav?: number }): void {
    const { life, size, drag, grav, what, change, c1, c2, delay } = this;
    const k = Math.max(drag, 0.02);
    const g = 9.8 * grav;
    const until = life * (o.until ?? 0.8);
    const spread = o.spread ?? 0.5;
    this.what = SPARK | (o.sparkle ? SPARKLE : 0);
    this.drag = 1.4;
    this.grav = o.grav ?? 0.22;
    this.change = 9;
    if (o.color) this.c1 = this.c2 = o.color;
    for (let j = 0; j < n; j++) {
      const t = ((j + Math.random()) / n) * until;
      const q = Math.exp(-k * t);
      // (near the middle every star's sparks lie on top of each other: a few are plenty)
      if (this.crowd && Math.random() > (1 - q) * 2.5) continue;
      const s = (1 - q) / k;
      this.delay = delay + t;
      this.life = o.life * (0.55 + Math.random() * 0.75) * (1 - (0.35 * t) / until);
      this.size = size * (o.size ?? 0.55) * (0.7 + Math.random() * 0.6);
      // (it still has a little of the star's speed)
      this.star(
        vx * q * 0.07 + (Math.random() - 0.5) * spread,
        (vy * q - (g / k) * (1 - q)) * 0.07 + (Math.random() - 0.5) * spread,
        vz * q * 0.07 + (Math.random() - 0.5) * spread,
        vx * s,
        vy * s - (g * (t - s)) / k,
        vz * s,
      );
    }
    this.life = life;
    this.size = size;
    this.drag = drag;
    this.grav = grav;
    this.what = what;
    this.change = change;
    this.c1 = c1;
    this.c2 = c2;
    this.delay = delay;
  }
}
