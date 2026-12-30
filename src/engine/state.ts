import { CONFIG, type TeamId } from '../config.ts';
import { defaultLook, mended, type Look } from '../figures/looks.ts';
import { shuffle } from './util.ts';

export const TEAM_IDS: readonly TeamId[] = ['kids', 'adults'];
export const otherTeam = (t: TeamId): TeamId => (t === 'kids' ? 'adults' : 'kids');

export interface TeamState {
  score: number;
  jokers: number;
  /** The members (indexes into CONFIG.teams[x].members) who have the controllers: one or two. */
  lineup: number[];
}

export interface ScoreEvent {
  team: TeamId;
  delta: number;
  score: number;
  reason?: string;
}

/** Someone in the family. */
export interface Member {
  team: TeamId;
  index: number;
  name: string;
}

/** What the games count about each player, for the awards at the end. */
export type Stat =
  | 'played' | 'won' | 'hits' | 'taken' | 'goals' | 'sweets' | 'bombs' | 'perfects' | 'micro'
  | 'falls' | 'treasure' | 'paint' | 'boosts' | 'bumps' | 'draws' | 'saves' | 'boss' | 'crashes' | 'flat' | 'catches';

const KEY = 'nytaarsquiz-2027';
/**
 * Counts up when an evening that was begun in an older version of the show can't go on in this one, because the parts
 * or the boards aren't the same any more. Then only the figures are kept.
 */
const FORM = 3;

interface Saved {
  form: number;
  sceneIndex: number;
  /** The id of that part: it's still right when somebody has moved things about in running-order.ts. */
  part: string;
  teams: Record<TeamId, TeamState>;
  data: Record<string, unknown>;
  /** By member key ("kids0"): how often they have played, and when last. */
  turns: Record<string, { n: number; last: number }>;
  /** By pair ("kids0+kids2"): how often they have played together. */
  pairs: Record<string, number>;
  /** By member key: how often they have chosen a field on a board, and when last. */
  chosen: Record<string, { n: number; last: number }>;
  stats: Record<string, Partial<Record<Stat, number>>>;
  looks: Record<string, Look>;
  clock: number;
  ledger: Record<string, Record<TeamId, number>>;
}

const freshTeams = (): Record<TeamId, TeamState> => ({
  kids: { score: 0, jokers: CONFIG.fairness.jokers, lineup: [0] },
  adults: { score: 0, jokers: CONFIG.fairness.jokers, lineup: [0] },
});

export const memberKey = (team: TeamId, index: number): string => `${team}${index}`;

/** Has an evening begun in this browser (at this address)? */
export function begun(): boolean {
  try {
    return localStorage.getItem(KEY) !== null;
  } catch {
    return false;
  }
}

/** Everybody in the family, the kids first. */
export function allMembers(): Member[] {
  return TEAM_IDS.flatMap((team) => CONFIG.teams[team].members.map((name, index) => ({ team, index, name })));
}

/** Scores, line-ups, looks, statistics and per-scene progress. Saved to localStorage on every change. */
export class GameState {
  sceneIndex = 0;
  teams = freshTeams();
  /** Free-form per-scene data, e.g. which 3D cubes have been used. */
  data: Record<string, unknown> = {};
  private turns: Saved['turns'] = {};
  private pairs: Saved['pairs'] = {};
  private chosen: Saved['chosen'] = {};
  /** Somebody else chooses this time, because the host says so (an index into the team). */
  private instead: Partial<Record<TeamId, number>> = {};
  private stats: Saved['stats'] = {};
  private looks: Saved['looks'] = {};
  /** Where the points come from: for each part of the show what it gave (or cost) the teams. */
  private ledger: Saved['ledger'] = {};
  /** The part of the show that's on (the scene's id). Points are booked on it. */
  part = '';
  /** Counts line-ups, so "who played longest ago" survives a reload. */
  private clock = 0;
  private listeners = new Set<(e: ScoreEvent) => void>();
  /** An evening has been begun here, and it can go on. */
  readonly hadSave: boolean;
  /** … or it was begun in an older version of the show, and can't. */
  outdated = false;

  constructor() {
    this.hadSave = this.load();
  }

  onScore(fn: (e: ScoreEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  addScore(team: TeamId, delta: number, reason?: string): void {
    const t = this.teams[team];
    const before = t.score;
    t.score = Math.max(0, t.score + delta);
    if (t.score !== before) (this.ledger[this.part || '?'] ??= { kids: 0, adults: 0 })[team] += t.score - before;
    this.save();
    for (const fn of this.listeners) fn({ team, delta, score: t.score, reason });
  }

  /** What each part of the show gave the teams, in the order they were played. Together they are exactly the score. */
  get account(): { part: string; kids: number; adults: number }[] {
    const list = Object.entries(this.ledger).map(([part, p]) => ({ part, ...p }));
    // (a show saved before there was a ledger, or changed by hand)
    const [kids, adults] = TEAM_IDS.map((t) => this.teams[t].score - list.reduce((n, p) => n + p[t], 0));
    const odd = list.find((p) => p.part === '?');
    if (!odd) list.push({ part: '?', kids, adults });
    else [odd.kids, odd.adults] = [odd.kids + kids, odd.adults + adults];
    return list.filter((p) => p.kids || p.adults);
  }

  setScore(team: TeamId, value: number): void {
    this.addScore(team, value - this.teams[team].score, 'host');
  }

  /** Has anything happened yet, apart from somebody having a look at the first slides? */
  get begun(): boolean {
    return TEAM_IDS.some((t) => this.teams[t].score > 0) || Object.keys(this.data).some((k) => !k.startsWith('tidsplan'));
  }

  leader(): TeamId | null {
    const { kids, adults } = this.teams;
    if (kids.score === adults.score) return null;
    return kids.score > adults.score ? 'kids' : 'adults';
  }

  /** Team that is behind by at least `by` points, or null. */
  trailing(by: number): TeamId | null {
    const diff = this.teams.kids.score - this.teams.adults.score;
    if (diff <= -by) return 'kids';
    if (diff >= by) return 'adults';
    return null;
  }

  // ───────────────────────── who plays ─────────────────────────

  /** The team's players right now: one or two members. */
  players(team: TeamId): Member[] {
    const names = CONFIG.teams[team].members;
    if (!names.length) return [{ team, index: 0, name: CONFIG.teams[team].name }];
    return this.teams[team].lineup.map((i) => ({ team, index: i % names.length, name: names[i % names.length] }));
  }

  /** "Karla", or "Karla & Alfred" when two of them play. */
  holderName(team: TeamId): string {
    return this.players(team).map((m) => m.name).join(' & ');
  }

  /**
   * The one who chooses for the team on a board: of those who have the controllers
   * already, whoever has done it the least (and then whoever has waited longest).
   * Unless the host has asked for somebody else.
   */
  chooser(team: TeamId): Member {
    const index = this.instead[team];
    const name = index === undefined ? undefined : CONFIG.teams[team].members[index];
    if (index !== undefined && name) return { team, index, name };
    const times = (m: Member) => this.chosen[memberKey(team, m.index)] ?? { n: 0, last: -1 };
    return this.players(team).reduce((a, b) => (times(b).n - times(a).n || times(b).last - times(a).last) < 0 ? b : a);
  }
  /** They have chosen: next time it's somebody else, if there is anybody. */
  chose(team: TeamId): void {
    const key = memberKey(team, this.chooser(team).index);
    this.chosen[key] = { n: (this.chosen[key]?.n ?? 0) + 1, last: ++this.clock };
    delete this.instead[team];
    this.save();
  }
  /** Somebody else on the team is to choose: the next one after whoever it is now, and so on round. */
  passChoice(team: TeamId): void {
    const size = CONFIG.teams[team].members.length;
    if (size > 1) this.instead[team] = (this.chooser(team).index + 1) % size;
  }

  /**
   * Choose who plays now: those who have played the least come first, then those
   * who have waited longest, and with two players a partner they haven't had
   * (so much) before. Returns the new players.
   */
  lineUp(team: TeamId, count: 1 | 2): Member[] {
    const size = CONFIG.teams[team].members.length;
    const n = Math.min(count, Math.max(1, size));
    const turn = (i: number) => this.turns[memberKey(team, i)] ?? { n: 0, last: -1 };
    const order = [...Array(Math.max(1, size)).keys()].sort((a, b) => turn(a).n - turn(b).n || turn(a).last - turn(b).last || a - b);
    const chosen = [order[0]];
    if (n === 2) {
      const rest = order.slice(1);
      const least = turn(rest[0]).n;
      const mates = rest.filter((i) => turn(i).n === least);
      mates.sort((a, b) => (this.pairs[pairKey(team, order[0], a)] ?? 0) - (this.pairs[pairKey(team, order[0], b)] ?? 0) || turn(a).last - turn(b).last);
      chosen.push(mates[0]);
      const k = pairKey(team, chosen[0], chosen[1]);
      this.pairs[k] = (this.pairs[k] ?? 0) + 1;
    }
    this.clock++;
    for (const i of chosen) this.turns[memberKey(team, i)] = { n: turn(i).n + 1, last: this.clock };
    this.teams[team].lineup = chosen;
    delete this.instead[team];
    this.save();
    return this.players(team);
  }

  /** Pass the controller(s) on to the next. Returns their name(s). */
  passController(team: TeamId): string {
    this.lineUp(team, this.teams[team].lineup.length === 2 ? 2 : 1);
    return this.holderName(team);
  }

  // ───────────────────────── looks and statistics ─────────────────────────

  look(team: TeamId, index: number): Look {
    return this.looks[memberKey(team, index)] ?? defaultLook(team, index);
  }
  setLook(team: TeamId, index: number, look: Look): void {
    this.looks[memberKey(team, index)] = { ...look };
    this.save();
  }

  /** Told when somebody has done something that counts (the evening's photographer listens in). */
  onCount: ((m: { team: TeamId; index: number }, stat: Stat) => void) | null = null;

  /** Remember something a player did, for the awards. */
  count(m: { team: TeamId; index: number } | null | undefined, stat: Stat, n = 1): void {
    if (!m) return;
    this.onCount?.(m, stat);
    const s = (this.stats[memberKey(m.team, m.index)] ??= {});
    s[stat] = (s[stat] ?? 0) + n;
    this.dirty = true;
  }
  /** Counted things are saved now and then, not on every hit. */
  private dirty = false;
  flush(): void {
    if (this.dirty) this.save();
  }
  stat(m: { team: TeamId; index: number }, stat: Stat): number {
    return this.stats[memberKey(m.team, m.index)]?.[stat] ?? 0;
  }

  // ───────────────────────── storage ─────────────────────────

  /** A stored value, or the fallback when there is none (a key cleared to undefined/null counts as none). */
  get<T>(key: string, fallback: T): T {
    const v = this.data[key];
    return v === undefined || v === null ? fallback : (v as T);
  }

  set(key: string, value: unknown): void {
    this.data[key] = value;
    this.save();
  }

  /**
   * True the first time it's asked about `what`, false ever after (also after a
   * reload, until the show is reset): for things Kurt only needs to explain once.
   */
  firstTime(what: string): boolean {
    const key = `once:${what}`;
    if (this.get<boolean>(key, false)) return false;
    this.set(key, true);
    return true;
  }

  /**
   * One of several lines about the same thing: a new one each time, and none of them comes
   * back until all the others have been used (also after a reload).
   */
  oneOf(what: string, lines: readonly string[]): string {
    const key = `lines:${what}`;
    const was = this.get<{ left?: number[]; last?: number }>(key, {});
    let left = (was.left ?? []).filter((i) => i < lines.length);
    if (!left.length) {
      left = shuffle(lines.map((_, i) => i));
      if (left[0] === was.last) left.reverse(); // (never the same one twice in a row)
    }
    const [i, ...rest] = left;
    this.set(key, { left: rest, last: i });
    return lines[i];
  }

  save(): void {
    this.dirty = false;
    const s: Saved = {
      form: FORM,
      sceneIndex: this.sceneIndex,
      part: this.part,
      teams: this.teams,
      data: this.data,
      turns: this.turns,
      pairs: this.pairs,
      chosen: this.chosen,
      stats: this.stats,
      looks: this.looks,
      clock: this.clock,
      ledger: this.ledger,
    };
    try {
      localStorage.setItem(KEY, JSON.stringify(s));
    } catch {
      /* private mode etc. – ignore */
    }
  }

  private load(): boolean {
    try {
      const raw = localStorage.getItem(KEY);
      if (!raw) return false;
      const s = JSON.parse(raw) as Partial<Saved>;
      this.sceneIndex = s.sceneIndex ?? 0;
      this.part = s.part ?? '';
      for (const t of TEAM_IDS) {
        const from = s.teams?.[t];
        if (from) this.teams[t] = { score: from.score ?? 0, jokers: from.jokers ?? 0, lineup: from.lineup?.length ? from.lineup : [0] };
      }
      this.data = s.data ?? {};
      this.turns = s.turns ?? {};
      this.pairs = s.pairs ?? {};
      this.chosen = s.chosen ?? {};
      this.stats = s.stats ?? {};
      this.looks = {};
      for (const [key, look] of Object.entries(s.looks ?? {})) {
        const [, team, index] = /^(kids|adults)(\d+)$/.exec(key) ?? [];
        if (team) this.looks[key] = mended(look, defaultLook(team as TeamId, Number(index)));
      }
      this.clock = s.clock ?? 0;
      this.ledger = s.ledger ?? {};
      this.outdated = s.form !== FORM;
      return !this.outdated;
    } catch {
      return false;
    }
  }

  /**
   * Start all over. The figures are kept, unless `looks` says otherwise: they took time to make. (`quietly`: nobody
   * is told, so the album keeps its pictures.)
   */
  reset(looks = false, quietly = false): void {
    this.sceneIndex = 0;
    this.outdated = false;
    this.teams = freshTeams();
    this.data = {};
    this.turns = {};
    this.pairs = {};
    this.chosen = {};
    this.instead = {};
    this.stats = {};
    this.ledger = {};
    this.clock = 0;
    if (looks) this.looks = {};
    this.save();
    if (quietly) return;
    for (const team of TEAM_IDS) for (const fn of this.listeners) fn({ team, delta: 0, score: 0, reason: 'reset' });
  }
}

function pairKey(team: TeamId, a: number, b: number): string {
  return `${memberKey(team, Math.min(a, b))}+${Math.max(a, b)}`;
}
