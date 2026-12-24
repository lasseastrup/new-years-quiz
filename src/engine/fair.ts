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
/** What there is to win at a time: a field on the board that's on (or comes next), and in the finale a goal. */
const ROUND2 = ['update3', 'enter3d', 'update4', BOARD2.id];
const FINALE = ['boss', 'shop', 'bumper', 'finale', 'credits', 'midnight'];
const prize = (part: string): number => (FINALE.includes(part) ? CONFIG.finale.goalPoints : mean(ROUND2.includes(part) ? BOARD2.values : BOARD1.values));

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
    // (counted in fields, so it's the same to be behind in round 1 and in round 2)
    const lead = (state.teams.kids.score - state.teams.adults.score) / Math.max(1, prize(state.part));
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

  /** Seconds put on top of a team's reaction time. (That's a burden, so it's the other way round: whoever needs help hasn't got it.) */
  slow(team: TeamId, tilt = 0): number {
    const { kids, adults } = CONFIG.fairness.duelHandicap;
    const more = (adults - kids) * this.with(tilt);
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
