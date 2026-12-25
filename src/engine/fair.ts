import { CONFIG, type TeamId } from '../config.ts';
import { BOARD1, BOARD2 } from '../content/boards.ts';
import type { FairInfo } from '../remote/protocol.ts';
import type { GameState } from './state.ts';
import { clamp } from './util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  FAIR PLAY. CONFIG.fairness says how much help the children get, game by game.
//  But nobody knows beforehand whether it's enough, or far too much: that
//  depends on this family. So Kurt keeps an eye on the score. Whoever runs away
//  with the evening gets a little less help from field to field, and if they
//  still run away, it's the others who get some.
//
//  k = 1: exactly what CONFIG.fairness says. 0: nobody gets any help. −1: the
//  grown-ups have got what the children should have had. It's worked out when a
//  game begins, never during one. (Only the duel tips its scales from round to
//  round as well: there the same fingers are slow every time.)
//
//  And the last safety net, which is no secret at all: if there's a long way
//  between the teams when the finale begins, its goals are worth more.
// ─────────────────────────────────────────────────────────────────────────────

type Help = typeof CONFIG.fairness;
type Of<T> = { [K in keyof Help]: Help[K] extends Record<TeamId, T> ? K : never }[keyof Help];
/** Something to be good at: so fast, so wide. (The grown-ups' number is the ordinary one.) */
type Amount = Exclude<Of<number>, 'duelHandicap'>;
/** Something one has or hasn't. */
type Thing = Of<boolean>;

const LEAST = -1.25;
const MOST = 1.6;
/** The children are so many fields ahead: then nobody gets any help. (Tried out on thousands of made-up evenings: most of them are still open when the finale begins.) */
const EVEN = 1.5;
/** They're so many behind: twice the help (if it weren't for MOST). */
const TWICE = 3;
/** One tap on the host's phone. */
const NUDGE = 0.4;

const KEY = 'fair.own';
const TIMES = 'fair.times';
const mean = (list: readonly number[]): number => list.reduce((a, b) => a + b, 0) / Math.max(1, list.length);

/** What the finale has given each team (if it's played once more, that's taken back again). */
export const AWARDED = 'finale.awarded';
/** How many points the children are ahead – before the finale, if there has been one. */
const ahead = (state: GameState): number => {
  const paid = state.get<Partial<Record<TeamId, number>> | null>(AWARDED, null);
  const [k, a] = (['kids', 'adults'] as const).map((t) => state.teams[t].score - (paid?.[t] ?? 0));
  return k - a;
};
/** Those who are behind can be this many goals away, at the most. (Winning is worth four, so they have to win clearly. Between equals that happens every third or fourth time.) */
const FAR = 6;
/** What a goal in the finale is worth tonight. */
export function goalWorth(state: GameState): number {
  const { goalPoints, goalPointsMax } = CONFIG.finale;
  return clamp(Math.ceil(Math.abs(ahead(state)) / FAR / 100) * 100, goalPoints, Math.max(goalPoints, goalPointsMax));
}

/** What there is to win at a time: a field on the board that's on (or comes next), and in the finale a goal. */
const ROUND2 = ['update3', 'enter3d', 'trailer', 'pause', BOARD2.id];
const FINALE = ['boss', 'shop', 'bumper', 'finale', 'credits', 'midnight'];

/** ?help=0 – the same amount all evening (for trying things out). */
const asked = new URLSearchParams(location.search).get('help');
const fixed = asked !== null && Number.isFinite(Number(asked)) ? Number(asked) : null;

class Fair {
  /** How much help there is right now. */
  private k = 1;

  /** Something begins (`game`: one where it matters): this is how it is until the next one. */
  weigh(state: GameState, game: boolean): void {
    this.k = this.coming(state);
    if (game && Math.abs(this.k) > 0.2) state.set(TIMES, this.times(state) + 1);
  }
  /** In so many games somebody has had a bit of help. (Kurt owns up to it in the credits.) */
  times(state: GameState): number {
    return state.get(TIMES, 0);
  }

  /** How far ahead are the children, and what does that mean for the next game? */
  private follow(state: GameState): number {
    if (!CONFIG.fairness.followScore) return 1;
    // (counted in fields, so it's the same to be behind in round 1 and in round 2 – and at last in goals. There are lots
    // of them in one match, and the match itself helps those who are behind: so there a goal counts for less than a field.)
    const last = FINALE.includes(state.part);
    const one = last ? goalWorth(state) : mean(ROUND2.includes(state.part) ? BOARD2.values : BOARD1.values);
    const lead = ahead(state) / Math.max(1, one) / (last ? 2.5 : 1);
    return clamp(1 - lead / (lead > 0 ? EVEN : TWICE), LEAST, MOST);
  }

  /** … and with what the host has put on top, or taken away. */
  private coming(state: GameState): number {
    return clamp(fixed ?? this.follow(state) + state.get(KEY, 0), LEAST, MOST);
  }

  /** A tap on the phone: a bit more for the children, or a bit less, than right now. */
  tap(state: GameState, by: 1 | -1): void {
    state.set(KEY, clamp(this.coming(state) + by * NUDGE, LEAST, MOST) - this.follow(state));
  }

  info(state: GameState): FairInfo {
    const k = this.coming(state);
    const own = state.get(KEY, 0);
    return { k: Math.round(k * 20) / 20, own: Math.abs(own) < 0.1 ? 0 : own > 0 ? 1 : -1, follows: CONFIG.fairness.followScore, less: k > LEAST, more: k < MOST };
  }

  /** … with a `tilt`: so much more for the children, because they're behind in the game that's on. */
  private with(tilt: number): number {
    return CONFIG.fairness.followScore && tilt ? clamp(this.k + tilt, LEAST, MOST) : this.k;
  }

  /** The team's helping: 0 = none, 1 = what the children normally get. */
  help(team: TeamId, tilt = 0): number {
    const k = this.with(tilt);
    return Math.max(0, team === 'kids' ? k : -k);
  }

  /** One of the numbers from CONFIG.fairness, as it is for this team now. */
  of(key: Amount, team: TeamId, tilt = 0): number {
    const { kids, adults } = CONFIG.fairness[key];
    // (whatever somebody writes in the settings, it won't turn round and become negative)
    return Math.max(Math.min(kids, adults) * 0.6, adults + (kids - adults) * this.help(team, tilt));
  }

  /**
   * Seconds put on top of a team's reaction time. That's a burden, so it's the other way round: whoever needs help hasn't
   * got it. A duel is won by a few hundredths, and those who are far ahead tonight needn't have the fastest fingers: so
   * the children only get a burden of their own if they're winning this very duel.
   */
  slow(team: TeamId, tilt = 0): number {
    const { kids, adults } = CONFIG.fairness.duelHandicap;
    const own = Math.max(0, this.k);
    const more = (adults - kids) * (CONFIG.fairness.followScore ? clamp(own + tilt, -1, MOST) : own);
    const s = Math.min(kids, adults) + Math.max(0, team === 'adults' ? more : -more);
    return s < 0.02 ? 0 : s;
  }

  /** Bumpers, a compass. Nobody has theirs taken away, but the others may get one, too. */
  has(key: Thing, team: TeamId): boolean {
    const { kids, adults } = CONFIG.fairness[key];
    return CONFIG.fairness[key][team] || ((kids || adults) && (team === 'kids' ? this.k : -this.k) > -0.25);
  }
}

export const fair = new Fair();
