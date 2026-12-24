// ─────────────────────────────────────────────────────────────────────────────
//  The physics of a wheel of fortune: pegs that have to bend a flapper out of
//  the way, one after the other, until there's no strength left – and then the
//  last peg pushes the wheel back again. Nobody decides where it stops.
// ─────────────────────────────────────────────────────────────────────────────

export const PEGS = 24;
const STEP = (Math.PI * 2) / PEGS;
/** A peg touches the flapper when it's this close to the middle (radians). */
const NEAR = 0.052;
/** How stiff the flapper is. */
const STIFF = 1.15;

export class Spin {
  /** How far it has turned (radians; grows when it goes the right way). */
  angle = 0;
  speed = 0;
  /** The flapper: −1 … 1. */
  flap = 0;
  private flapV = 0;
  /** Which side the peg is pushing from (0 = nothing touches it). */
  private side = 0;
  private still = 0;
  /** Somebody is holding on to it: it follows `angle`, and nothing slows it down. */
  held = false;
  private last = 0;
  /** A peg has just slipped past. */
  onPeg: (speed: number) => void = () => {};

  /** Has it come to rest? */
  get resting(): boolean {
    return !this.held && this.still > 0.35;
  }

  /** The place on the wheel that the flapper points at: 0–1, once round. */
  get at(): number {
    return (((this.angle / (Math.PI * 2)) % 1) + 1) % 1;
  }

  update(dt: number): void {
    const n = Math.max(1, Math.ceil(dt / 0.002));
    for (let i = 0; i < n; i++) this.step(dt / n);
  }

  private step(dt: number): void {
    // (while somebody holds it, it has been turned from outside since the last step)
    const before = this.held ? this.last : this.angle;
    if (!this.held) {
      const v = this.speed;
      let acc = -Math.sign(v) * (0.3 + 0.075 * Math.abs(v) + 0.012 * v * v);
      if (this.side) acc -= this.side * STIFF * Math.abs(this.flap) * 1.9;
      this.speed += acc * dt;
      // rubbing alone can't make it go the other way
      if (!this.side && Math.sign(this.speed) !== Math.sign(v)) this.speed = 0;
      if (this.side && Math.abs(this.speed) < 0.004) this.speed *= 0.99;
      this.angle += this.speed * dt;
    }
    // where the nearest peg is
    let phi = ((this.angle % STEP) + STEP) % STEP;
    if (phi > STEP / 2) phi -= STEP;
    const dir = Math.sign(this.angle - before);
    if (!this.side) {
      if (Math.abs(phi) < NEAR && dir) this.side = dir;
      // free: it swings back
      this.flapV += (-this.flap * 900 - this.flapV * 16) * dt;
      this.flap += this.flapV * dt;
    }
    if (this.side) {
      const k = this.side > 0 ? (phi + NEAR) / (2 * NEAR) : (NEAR - phi) / (2 * NEAR);
      if (k >= 1 || k <= 0 || Math.abs(phi) >= NEAR) {
        if (k >= 0.9) this.onPeg(Math.abs(this.speed));
        this.side = 0;
        this.flapV = 0;
      } else {
        this.flap = this.side * k;
      }
    }
    this.last = this.angle;
    this.still = Math.abs(this.speed) < 0.02 && !this.held ? this.still + dt : 0;
  }
}
