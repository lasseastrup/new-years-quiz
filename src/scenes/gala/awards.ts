import { type Prize, PRISER } from '../../content/kaaring.ts';
import type { GameState, Member } from '../../engine/state.ts';
import { allMembers, memberKey } from '../../engine/state.ts';
import type { Deeds } from '../../games/final/tally.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHO GETS WHICH PRIZE. Everybody in the family gets one, all of them are
//  different, and together they fit as well as possible: a prize goes to
//  somebody who has done a lot of that thing, best of all more than anybody
//  else. Whoever has nothing to count gets one of those that aren't about
//  counting.
// ─────────────────────────────────────────────────────────────────────────────

export interface Given {
  member: Member;
  prize: Prize;
  /** How many times (0 = it isn't a prize with a number). */
  n: number;
}

/** The best way of giving n people one of m things each (worth[person][thing], m ≥ n): the thing for every person. */
export function share(worth: number[][]): number[] {
  // (the Hungarian method: one person at a time, and everybody moves over if that makes the whole better)
  const n = worth.length;
  const m = worth[0]?.length ?? 0;
  const u = new Array<number>(n + 1).fill(0);
  const v = new Array<number>(m + 1).fill(0);
  const who = new Array<number>(m + 1).fill(0);
  const way = new Array<number>(m + 1).fill(0);
  for (let i = 1; i <= n; i++) {
    who[0] = i;
    let j0 = 0;
    const least = new Array<number>(m + 1).fill(Infinity);
    const used = new Array<boolean>(m + 1).fill(false);
    do {
      used[j0] = true;
      const i0 = who[j0];
      let d = Infinity;
      let j1 = 0;
      for (let j = 1; j <= m; j++) {
        if (used[j]) continue;
        const c = -worth[i0 - 1][j - 1] - u[i0] - v[j];
        if (c < least[j]) [least[j], way[j]] = [c, j0];
        if (least[j] < d) [d, j1] = [least[j], j];
      }
      for (let j = 0; j <= m; j++) {
        if (used[j]) {
          u[who[j]] += d;
          v[j] -= d;
        } else least[j] -= d;
      }
      j0 = j1;
    } while (who[j0]);
    do {
      const j1 = way[j0];
      who[j0] = who[j1];
      j0 = j1;
    } while (j0);
  }
  const out = new Array<number>(n).fill(-1);
  for (let j = 1; j <= m; j++) if (who[j]) out[who[j] - 1] = j - 1;
  return out;
}

/** Always the same for the same two, but different for everybody (0–1). */
function chance(a: string, b: string): number {
  let h = 2166136261;
  for (const c of `${a}/${b}`) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
  return ((h ^ (h >>> 13)) >>> 0) / 4294967296;
}

/** `count(member, prize)` = how much of it somebody has done. */
export function award(members: Member[], prizes: Prize[], count: (m: Member, p: Prize) => number): Given[] {
  const table = members.map((m) => prizes.map((p) => (p.stat || p.deed ? count(m, p) : 0)));
  const worth = members.map((m, i) =>
    prizes.map((p, j) => {
      const luck = chance(`${m.team}${m.index}`, p.id);
      if (!p.stat && !p.deed) return 0.12 + 0.08 * luck;
      const n = table[i][j];
      if (n < (p.min ?? 1)) return -4;
      const all = table.map((row) => row[j]);
      const most = Math.max(...all);
      const others = Math.max(...all.filter((_, k) => k !== i), 0);
      // how close to the best; first of all; and how far ahead of the next
      const k = (n / most) ** 1.5 + (n >= most ? 0.45 : 0) + (n > others ? 0.35 * Math.min(1, (n - others) / Math.max(1, others)) : 0);
      return k * (p.love ?? 1) + 0.04 * luck;
    }),
  );
  return share(worth).map((j, i) => ({ member: members[i], prize: prizes[j], n: table[i][j] }));
}

/**
 * The order on the stage: kids and adults take turns as far as they go, the
 * kids first and last, and the funniest ones neither first nor last.
 */
export function order(list: Given[]): Given[] {
  const kids = list.filter((g) => g.member.team === 'kids');
  const adults = list.filter((g) => g.member.team === 'adults');
  const [big, small] = kids.length >= adults.length ? [kids, adults] : [adults, kids];
  const out: Given[] = [];
  big.forEach((g, i) => {
    out.push(g);
    // (as evenly as they'll go between the others)
    const from = Math.round((i * small.length) / Math.max(1, big.length - 1));
    const to = Math.round(((i + 1) * small.length) / Math.max(1, big.length - 1));
    if (i < big.length - 1) out.push(...small.slice(from, to));
  });
  return big.length > 1 ? out : [...out, ...small];
}

/** The evening's prizes, in the order they're given. The same ones every time the scene is seen. */
export function prizes(state: GameState): Given[] {
  const deeds = state.get<Deeds>('finale.deeds', {});
  const members = allMembers();
  const count = (m: Member, p: Prize): number => (p.stat ? state.stat(m, p.stat) : p.deed ? (deeds[memberKey(m.team, m.index)]?.[p.deed] ?? 0) : 0);
  return order(award(members, PRISER, count));
}
