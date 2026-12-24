// ─────────────────────────────────────────────────────────────────────────────
//  WHEN DOES THE NEW YEAR BEGIN? Everybody who counts down asks here: the clock
//  tower, the sign in the pause, and the alarm that calls the family together.
//
//  The bells on television and this computer don't always agree. The host can
//  move the computer's midnight a second at a time, and it's remembered.
// ─────────────────────────────────────────────────────────────────────────────

const KEY = 'nytaarsquiz-ur';
/** After midnight, the night still belongs to the old year's party until this hour. */
const DAWN = 6;

let shift = 0;
try {
  shift = Number(localStorage.getItem(KEY)) || 0;
} catch {
  // (no storage: then it's the computer's own time)
}
/** A rehearsal: when midnight is pretended to be (milliseconds). */
let fake: number | null = null;

/** Midnight by this computer's clock. */
function real(): number {
  const d = new Date();
  // shortly after midnight it's the one that has just been
  if (d.getHours() >= DAWN) d.setDate(d.getDate() + 1);
  d.setHours(0, 0, 0, 0);
  return d.getTime();
}

export const newYear = {
  /** Seconds left; negative once it's here. */
  get left(): number {
    return ((fake ?? real() + shift * 1000) - Date.now()) / 1000;
  },
  /** The computer's clock is so many seconds ahead of the bells. */
  get shift(): number {
    return shift;
  },
  set shift(secs: number) {
    shift = Math.max(-120, Math.min(120, Math.round(secs)));
    try {
      localStorage.setItem(KEY, String(shift));
    } catch {
      // (then it's only for tonight)
    }
  },
  /** Pretend that midnight comes in so many seconds (null = the real one again). */
  rehearse(secs: number | null): void {
    fake = secs === null ? null : Date.now() + secs * 1000;
  },
  get rehearsal(): boolean {
    return fake !== null;
  },
  /** It's the real night, and there are fewer than so many seconds left – also if somebody is rehearsing right now. */
  near(secs: number): boolean {
    const d = new Date();
    const left = (real() + shift * 1000 - d.getTime()) / 1000;
    return d.getMonth() === 11 && d.getDate() === 31 && left > 0 && left < secs;
  },
  /** What the clocks show. */
  now(): Date {
    if (fake === null) return new Date(Date.now() - shift * 1000);
    const d = new Date();
    d.setHours(24, 0, 0, 0);
    return new Date(d.getTime() - newYear.left * 1000);
  },
};
