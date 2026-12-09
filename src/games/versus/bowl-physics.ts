// ─────────────────────────────────────────────────────────────────────────────
//  Keglekampen: the ball and the ten pins on one lane, as plain numbers (no
//  three.js), so the game can draw it and a test can run it in Node.
//
//  Lane space: x from the middle of the lane, z along it (the pins are at
//  negative z, the bowler near z = 5). The pins are discs on the floor while
//  they stand; a pin that is knocked over tips around its foot, and its body
//  sweeps over the pins next to it as it goes down – that is where strikes
//  come from.
// ─────────────────────────────────────────────────────────────────────────────

/** Half the width of the lane bed (the gutters are outside it). */
export const BED = 1.7;
export const GUTTER = 0.7;
export const FOUL_Z = 3.0;
/** The head pin. */
export const HEAD_Z = -3.6;
/** The end of the pin deck (the pit is behind it). */
export const PIT_Z = -7.6;
export const PIN_H = 1.25;
export const PIN_R = 0.2;
export const SPACING = 0.98;
export const BALL_R = 0.34;
/** The side walls along the pin deck, beyond the gutters. */
export const KICKBACK = BED + GUTTER + 0.05;
/** The pit behind the deck: its floor, and the curtain at the back. */
export const PIT_FLOOR = -0.35;
export const CURTAIN = PIT_Z - 1.0;
const GUTTER_FLOOR = -0.32;
const BALL_M = 6;
const HALF_PI = Math.PI / 2;

/** The ten spots: four rows, the head pin nearest the bowler. */
export const RACK: readonly (readonly [number, number])[] = (() => {
  const out: [number, number][] = [];
  for (let row = 0; row < 4; row++) for (let i = 0; i <= row; i++) out.push([(i - row / 2) * SPACING, HEAD_Z - row * SPACING * 0.866]);
  return out;
})();

export interface PinBody {
  x0: number;
  z0: number;
  /** The foot of the pin. */
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  /** 0 = standing, π/2 = lying down. */
  tilt: number;
  tiltV: number;
  /** The way it falls. */
  dx: number;
  dz: number;
  falling: boolean;
  /** -1 / 1: lying in a gutter. */
  gutter: number;
  /** Fell into the pit. */
  pit: boolean;
  pitT: number;
  wobble: number;
  wobbleT: number;
  /** Spin about its own axis (looks). */
  yaw: number;
  yawV: number;
  /** Pins this one has already knocked with its body (bit mask). */
  hit: number;
}

export interface BallBody {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  /** -1 / 1: rolling in a gutter. */
  gutter: number;
  /** On its way down the lane (false before the roll and once it is in the pit). */
  live: boolean;
  /** Has gone past the end of the deck. */
  pit: boolean;
}

export interface DeckOpts {
  bumpers: boolean;
  /** Sideways pull from the stick (units/s² at full stick). */
  hook: number;
  /** Gravity for pins in the air. */
  gravity: number;
  /** How high knocked pins jump (1 = normal, more on the moon). */
  lift: number;
  /** How quickly pins tip over (1 = normal, less on the moon). */
  topple: number;
}

export interface DeckEvents {
  /** A pin is knocked over (strength ~ how hard). */
  knock?(strength: number): void;
  bump?(): void;
  gutter?(): void;
  /** The ball lands on the lane after the release. */
  land?(speed: number): void;
}

export class Deck {
  readonly pins: PinBody[];
  readonly ball: BallBody = { x: 0, y: BALL_R, z: FOUL_Z, vx: 0, vy: 0, vz: 0, gutter: 0, live: false, pit: false };
  /** -1 … 1 from the stick while the ball rolls. */
  steer = 0;

  constructor(
    readonly o: DeckOpts,
    readonly ev: DeckEvents = {},
    private readonly random: () => number = Math.random,
  ) {
    this.pins = RACK.map(([x, z]) => ({
      x0: x, z0: z, x, z, y: 0, vx: 0, vz: 0, vy: 0, tilt: 0, tiltV: 0, dx: 0, dz: -1, falling: false, gutter: 0, pit: false, pitT: 0, wobble: 0, wobbleT: 0, yaw: 0, yawV: 0, hit: 0,
    }));
  }

  /** A fresh rack. */
  setPins(): void {
    for (const p of this.pins) {
      Object.assign(p, { x: p.x0, z: p.z0, y: 0, vx: 0, vz: 0, vy: 0, tilt: 0, tiltV: 0, dx: 0, dz: -1, falling: false, gutter: 0, pit: false, pitT: 0, wobble: 0, wobbleT: 0, yaw: 0, yawV: 0, hit: 0 });
    }
  }

  /** The ball leaves the hand. */
  launch(x: number, y: number, z: number, angle: number, speed: number): void {
    Object.assign(this.ball, { x, y: Math.max(BALL_R, y), z, vx: Math.sin(angle) * speed, vy: 0, vz: -Math.cos(angle) * speed, gutter: 0, live: true, pit: false });
    this.steer = 0;
  }

  /** The stick works until the ball is nearly at the pins (and not in a gutter). */
  get steerable(): boolean {
    const b = this.ball;
    return b.live && !b.gutter && b.z > HEAD_Z + 0.8;
  }

  /** Pins down: lying, in a gutter or in the pit. */
  down(): number {
    return this.pins.filter((p) => p.falling || p.gutter || p.pit).length;
  }

  /** Nothing on the deck moves any more. */
  quiet(): boolean {
    return this.pins.every((p) => {
      if (p.pit) return true;
      if (Math.hypot(p.vx, p.vz) > 0.05 || p.wobble > 0) return false;
      if (!p.gutter && (p.y !== 0 || p.vy !== 0)) return false;
      return !p.falling || (p.tilt >= HALF_PI - 1e-3 && p.tiltV === 0);
    });
  }

  step(h: number): void {
    this.moveBall(h);
    this.movePins(h);
    this.collide();
  }

  private moveBall(h: number): void {
    const b = this.ball;
    if (!b.live) {
      if (b.pit) {
        // down into the pit, and up against the curtain
        const floor = PIT_FLOOR + BALL_R;
        if (b.y > floor || b.vy > 0) {
          b.vy -= 20 * h;
          b.y = Math.max(floor, b.y + b.vy * h);
          if (b.y === floor) b.vy = 0;
        }
        b.vz *= Math.exp(-1.5 * h);
        b.z += b.vz * h;
        if (b.z < CURTAIN + BALL_R) {
          b.z = CURTAIN + BALL_R;
          b.vz = 0;
        }
      }
      return;
    }
    // the drop from the hand to the lane
    if (b.y > BALL_R || b.vy > 0) {
      b.vy -= 26 * h;
      b.y += b.vy * h;
      if (b.y <= BALL_R && !b.gutter) {
        b.y = BALL_R;
        this.ev.land?.(-b.vy);
        b.vy = 0;
      }
    }
    if (!b.gutter) {
      if (this.steerable) b.vx += this.steer * this.o.hook * h;
      b.vx = Math.max(-3, Math.min(3, b.vx));
      const edge = BED - BALL_R * 0.35;
      if (Math.abs(b.x) > edge) {
        const s = Math.sign(b.x);
        if (this.o.bumpers) {
          b.x = s * edge;
          b.vx = -s * Math.max(0.6, Math.abs(b.vx) * 0.55);
          this.ev.bump?.();
        } else {
          b.gutter = s;
          this.ev.gutter?.();
        }
      }
    } else {
      // in the gutter, all the way past the pins
      const gx = b.gutter * (BED + GUTTER / 2);
      b.x += (gx - b.x) * Math.min(1, h * 14);
      b.vx = 0;
      b.y = Math.max(BALL_R - GUTTER / 2, b.y - h * 2.5);
    }
    // a crowd of pins slows the ball down, but it always gets through
    if (b.vz > -3) b.vz = -3;
    b.x += b.vx * h;
    b.z += b.vz * h;
    if (b.z < PIT_Z - 0.3) {
      b.live = false;
      b.pit = true;
      b.vy = 0;
      b.vx = 0;
    }
  }

  private movePins(h: number): void {
    const o = this.o;
    for (const p of this.pins) {
      if (p.pit) p.pitT += h;
      if (p.falling) {
        p.tiltV += 13 * o.topple * o.topple * Math.sin(Math.max(0.15, Math.min(HALF_PI, p.tilt))) * h;
        p.tilt += p.tiltV * h;
        if (p.tilt >= HALF_PI) {
          p.tilt = HALF_PI;
          p.tiltV = p.tiltV > 2.5 ? -p.tiltV * 0.18 : 0;
        }
        p.yaw += p.yawV * h;
        p.yawV *= Math.exp(-h * 2.5);
      }
      // down onto the deck, into a gutter or the pit
      const floor = p.pit ? PIT_FLOOR : p.gutter ? GUTTER_FLOOR : 0;
      if (p.y > floor || p.vy > 0) {
        p.vy -= o.gravity * h;
        p.y += p.vy * h;
        if (p.y <= floor) {
          p.vy = p.vy < -1.5 && floor === 0 ? -p.vy * 0.22 : 0;
          p.y = floor;
        }
      }
      if (p.gutter) {
        // slides along the gutter
        p.x += (p.gutter * (BED + GUTTER / 2) - p.x) * Math.min(1, h * 12);
        p.vx = 0;
      }
      p.x += p.vx * h;
      p.z += p.vz * h;
      const air = p.y > floor + 0.02;
      const fr = air ? 0.3 : p.falling || p.gutter || p.pit ? 2.6 : 7;
      const k = Math.exp(-fr * h);
      p.vx *= k;
      p.vz *= k;
      if (p.wobble > 0) {
        p.wobbleT += h;
        if (p.wobbleT > 2) {
          p.wobble = 0;
          p.wobbleT = 0;
        }
      }
      if (!p.gutter && !p.pit && Math.abs(p.x) > BED + 0.12) {
        // a pin that flies sideways off the deck hits the side wall and comes back;
        // a slow one drops into the gutter
        const out = Math.sign(p.x);
        const back = Math.sign(p.vx) === -out && Math.abs(p.vx) > 0.8;
        if (p.z < HEAD_Z + 0.8 && (back || Math.abs(p.vx) > 2.5)) {
          if (Math.abs(p.x) > KICKBACK) {
            p.x = out * KICKBACK;
            p.vx = -p.vx * 0.5;
            p.vz *= 0.8;
            this.ev.knock?.(0.6);
          }
        } else {
          p.gutter = out;
          if (!p.falling) this.topple(p, 1.5, 0, p.vz < 0 ? -1 : 1);
        }
      }
      if (!p.pit && p.z < PIT_Z - 0.1) {
        p.pit = true;
        p.pitT = 0;
        if (!p.falling) this.topple(p, 1.5, 0, -1);
      }
      if (p.pit) {
        // the curtain at the back and the walls at the sides stop it
        if (p.z < CURTAIN) {
          p.z = CURTAIN;
          p.vz = Math.abs(p.vz) * 0.15;
        }
        const side = KICKBACK - 0.25;
        if (Math.abs(p.x) > side) {
          p.x = Math.sign(p.x) * side;
          p.vx = -p.vx * 0.3;
        }
      }
    }
  }

  private collide(): void {
    const b = this.ball;
    const pins = this.pins;
    // the ball against the pins
    if (b.live && !b.gutter && b.z < HEAD_Z + 1.2) for (const p of pins) this.ballPin(p);
    for (let i = 0; i < pins.length; i++) {
      const a = pins[i];
      if (!this.solid(a)) continue;
      // pin against pin (their feet)
      for (let j = i + 1; j < pins.length; j++) if (this.solid(pins[j])) this.pinPin(a, pins[j]);
      // a pin on its way down (or sliding on its side) sweeps over the ones next to it
      const sp = Math.hypot(a.vx, a.vz);
      if (!a.falling || a.tilt < 0.25 || (a.tiltV < 0.6 && sp < 0.6)) continue;
      const reach = Math.sin(a.tilt) * PIN_H * 0.95;
      const hx = a.x + a.dx * reach;
      const hz = a.z + a.dz * reach;
      for (let j = 0; j < pins.length; j++) {
        const c = pins[j];
        if (j === i || c.falling || c.pit || c.gutter || a.hit & (1 << j)) continue;
        if (segDist(c.x, c.z, a.x, a.z, hx, hz) > PIN_R * 2.5) continue;
        a.hit |= 1 << j;
        const push = Math.max(1.1, a.tiltV * 0.7 + sp * 0.8);
        c.vx += a.dx * push * 0.55 + a.vx * 0.35;
        c.vz += a.dz * push * 0.55 + a.vz * 0.35;
        this.topple(c, push, c.x - a.x + a.dx * 0.5, c.z - a.z + a.dz * 0.5);
      }
    }
  }

  /** On the deck and low enough to bump into things. */
  private solid(p: PinBody): boolean {
    return !p.pit && !p.gutter && p.y < 0.6;
  }

  private ballPin(p: PinBody): void {
    const b = this.ball;
    if (!this.solid(p)) return;
    const dx = p.x - b.x;
    const dz = p.z - b.z;
    const d = Math.hypot(dx, dz);
    const min = BALL_R + PIN_R;
    if (d >= min || d < 1e-5) return;
    const nx = dx / d;
    const nz = dz / d;
    const rv = (b.vx - p.vx) * nx + (b.vz - p.vz) * nz;
    if (rv > 0) {
      const j = (1.5 * rv) / (1 / BALL_M + 1);
      p.vx += j * nx;
      p.vz += j * nz;
      b.vx -= (j / BALL_M) * nx;
      b.vz -= (j / BALL_M) * nz;
      this.topple(p, j * 0.4, nx, nz);
    }
    p.x = b.x + nx * min;
    p.z = b.z + nz * min;
  }

  private pinPin(a: PinBody, c: PinBody): void {
    const dx = c.x - a.x;
    const dz = c.z - a.z;
    const d = Math.hypot(dx, dz);
    const min = PIN_R * 2;
    if (d >= min || d < 1e-5) return;
    const nx = dx / d;
    const nz = dz / d;
    const push = (min - d) / 2;
    a.x -= nx * push;
    a.z -= nz * push;
    c.x += nx * push;
    c.z += nz * push;
    const rv = (a.vx - c.vx) * nx + (a.vz - c.vz) * nz;
    if (rv <= 0) return;
    const j = (1.5 * rv) / 2;
    a.vx -= j * nx;
    a.vz -= j * nz;
    c.vx += j * nx;
    c.vz += j * nz;
    this.topple(c, j * 1.2, nx, nz);
    this.topple(a, j * 0.6, -nx, -nz);
  }

  /** A pin is hit: a small knock makes it wobble, a real one knocks it over. */
  private topple(p: PinBody, strength: number, dirX: number, dirZ: number): void {
    if (p.falling || p.pit) return;
    const len = Math.hypot(dirX, dirZ) || 1;
    if (strength < 0.5) {
      if (p.wobble === 0 && strength > 0.08) {
        p.wobble = 0.06 + strength * 0.22;
        p.wobbleT = 0;
        p.dx = dirX / len;
        p.dz = dirZ / len;
      }
      return;
    }
    const o = this.o;
    p.falling = true;
    p.wobble = 0;
    p.dx = dirX / len;
    p.dz = dirZ / len;
    p.tiltV = (1.5 + Math.min(strength, 5) * 1.0) * o.topple;
    p.vy = Math.min(2.6, strength * 0.45) * o.lift;
    p.yawV = (this.random() * 2 - 1) * 7;
    this.ev.knock?.(strength);
  }
}

/** Distance from point p to the segment a–b (on the floor). */
function segDist(px: number, pz: number, ax: number, az: number, bx: number, bz: number): number {
  const vx = bx - ax;
  const vz = bz - az;
  const L = vx * vx + vz * vz;
  const t = L > 1e-9 ? Math.max(0, Math.min(1, ((px - ax) * vx + (pz - az) * vz) / L)) : 0;
  return Math.hypot(px - (ax + vx * t), pz - (az + vz * t));
}
