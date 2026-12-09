import { CONFIG, type TeamId } from '../config.ts';

export const TEAM_IDS: readonly TeamId[] = ['kids', 'adults'];
export const otherTeam = (t: TeamId): TeamId => (t === 'kids' ? 'adults' : 'kids');

export interface TeamState {
  score: number;
  jokers: number;
  /** Index into CONFIG.teams[x].members – who holds the controller. */
  holder: number;
}

export interface ScoreEvent {
  team: TeamId;
  delta: number;
  score: number;
  reason?: string;
}

const KEY = 'nytaarsquiz-2026';

interface Saved {
  sceneIndex: number;
  teams: Record<TeamId, TeamState>;
  data: Record<string, unknown>;
}

/** Scores, jokers and per-scene progress. Saved to localStorage on every change. */
export class GameState {
  sceneIndex = 0;
  teams: Record<TeamId, TeamState> = {
    kids: { score: 0, jokers: 0, holder: 0 },
    adults: { score: 0, jokers: 0, holder: 0 },
  };
  /** Free-form per-scene data, e.g. which 3D cubes have been used. */
  data: Record<string, unknown> = {};
  private listeners = new Set<(e: ScoreEvent) => void>();
  readonly hadSave: boolean;

  constructor() {
    this.hadSave = this.load();
  }

  onScore(fn: (e: ScoreEvent) => void): () => void {
    this.listeners.add(fn);
    return () => this.listeners.delete(fn);
  }

  addScore(team: TeamId, delta: number, reason?: string): void {
    const t = this.teams[team];
    t.score = Math.max(0, t.score + delta);
    this.save();
    for (const fn of this.listeners) fn({ team, delta, score: t.score, reason });
  }

  setScore(team: TeamId, value: number): void {
    this.addScore(team, value - this.teams[team].score, 'host');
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

  holderName(team: TeamId): string {
    const m = CONFIG.teams[team].members;
    return m.length ? m[this.teams[team].holder % m.length] : CONFIG.teams[team].name;
  }

  /** Pass the controller to the next team member. Returns their name. */
  passController(team: TeamId): string {
    this.teams[team].holder = (this.teams[team].holder + 1) % Math.max(1, CONFIG.teams[team].members.length);
    this.save();
    return this.holderName(team);
  }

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

  save(): void {
    const s: Saved = { sceneIndex: this.sceneIndex, teams: this.teams, data: this.data };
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
      const s = JSON.parse(raw) as Saved;
      this.sceneIndex = s.sceneIndex ?? 0;
      if (s.teams?.kids && s.teams?.adults) this.teams = s.teams;
      this.data = s.data ?? {};
      return true;
    } catch {
      return false;
    }
  }

  reset(): void {
    this.sceneIndex = 0;
    this.teams = {
      kids: { score: 0, jokers: 0, holder: 0 },
      adults: { score: 0, jokers: 0, holder: 0 },
    };
    this.data = {};
    this.save();
    for (const team of TEAM_IDS) for (const fn of this.listeners) fn({ team, delta: 0, score: 0, reason: 'reset' });
  }
}
