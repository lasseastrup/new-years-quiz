import type { TeamId } from '../../config.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE EVENING'S ACCOUNTS, told so that nobody can guess the end. The state
//  knows which part of the show gave whom how many points; here they're put in
//  the order that makes the lead change hands as often as it possibly can. The
//  sums are what they are: only the order is show business.
// ─────────────────────────────────────────────────────────────────────────────

/** What one part of the evening gave. */
export interface Slice {
  /** One of KAARING_TEKST.parts. */
  id: string;
  kids: number;
  adults: number;
}

/** They have a line and a sign of their own; everything else is "a bit of everything". */
const KNOWN = ['board1', 'board2', 'boss', 'shop', 'bumper'];
/** That one is told last, whatever it was worth. */
const LAST = 'bumper';

/** From the state's accounts (which always add up to the score) to the parts one talks about. */
export function slices(account: readonly { part: string; kids: number; adults: number }[]): Slice[] {
  const out = new Map<string, Slice>();
  for (const a of account) {
    const id = KNOWN.includes(a.part) ? a.part : 'other';
    const s = out.get(id) ?? { id, kids: 0, adults: 0 };
    s.kids += a.kids;
    s.adults += a.adults;
    out.set(id, s);
  }
  return [...out.values()].filter((s) => s.kids || s.adults);
}

function* orders<T>(list: T[]): Generator<T[]> {
  if (list.length < 2) {
    yield list;
    return;
  }
  for (let i = 0; i < list.length; i++) {
    for (const rest of orders([...list.slice(0, i), ...list.slice(i + 1)])) yield [list[i], ...rest];
  }
}

/** How exciting it is (the last one isn't in the list: `end` is it). */
function thrill(list: Slice[], end: Slice | null): number {
  let [k, a] = [0, 0];
  let lead = 0;
  let sum = 0;
  let most = 1;
  list.forEach((s, i) => {
    k += s.kids;
    a += s.adults;
    most = Math.max(most, k, a);
    // (a tower can't go down through the floor)
    if (k < 0 || a < 0) sum -= 50;
    const now = Math.sign(k - a);
    if (now && lead && now !== lead) sum += 1;
    if (now) lead = now;
    // the first ones first, if it's all the same
    sum -= KNOWN.indexOf(s.id) * i * -0.004;
  });
  // side by side before the last one is best …
  sum += 1.4 * (1 - Math.min(1, Math.abs(k - a) / most));
  // … and best of all if the one who's behind wins in the end
  if (end && lead && Math.sign(k + end.kids - a - end.adults) === -lead) sum += 0.6;
  return sum;
}

/** The order they're told in. The last one is kept back for the dark. */
export function drama(list: Slice[]): Slice[] {
  if (list.length < 2) return [...list];
  // the match, whatever it was worth – or, if there wasn't any, the one that makes the best end (never a bill)
  const last = list.filter((s) => s.id === LAST);
  const some = list.filter((s) => s.id !== 'shop');
  const all = list.reduce((n, s) => n + Math.abs(s.kids) + Math.abs(s.adults), 0);
  let best = list;
  let most = -Infinity;
  for (const end of last.length ? last : some.length ? some : list) {
    const weight = (Math.abs(end.kids) + Math.abs(end.adults)) / all;
    for (const o of orders(list.filter((s) => s !== end))) {
      const t = thrill(o, end) + weight;
      if (t > most) [most, best] = [t, [...o, end]];
    }
  }
  return best;
}

/** Who has won: null if it's a draw. */
export const winner = (kids: number, adults: number): TeamId | null => (kids === adults ? null : kids > adults ? 'kids' : 'adults');
