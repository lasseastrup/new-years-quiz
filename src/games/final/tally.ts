import { FINALE_TEKST as T } from '../../content/spil/finale.ts';
import { type Member, memberKey } from '../../engine/state.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Who did what in the match. The numbers are for the ceremony afterwards:
//  that's where everybody gets a prize.
// ─────────────────────────────────────────────────────────────────────────────

/** Something one can be good at (their names and signs are in FINALE_TEKST.prizes). */
export type Deed = keyof typeof T.prizes;
export type Deeds = Record<string, Partial<Record<Deed, number>>>;

export class Tally {
  private readonly sums: Deeds = {};

  add(m: Member | null | undefined, deed: Deed, n = 1): void {
    if (!m) return;
    const s = (this.sums[memberKey(m.team, m.index)] ??= {});
    s[deed] = (s[deed] ?? 0) + n;
  }

  get(m: Member, deed: Deed): number {
    return this.sums[memberKey(m.team, m.index)]?.[deed] ?? 0;
  }

  /** Everybody's, by `memberKey`; only what they've really done, in whole numbers. */
  deeds(): Deeds {
    const out: Deeds = {};
    for (const [who, s] of Object.entries(this.sums)) {
      const real = Object.entries(s).map(([d, n]) => [d, Math.round(n)] as const).filter(([, n]) => n > 0);
      if (real.length) out[who] = Object.fromEntries(real);
    }
    return out;
  }
}
