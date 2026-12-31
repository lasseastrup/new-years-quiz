import { CONFIG } from '../config.ts';
import { BOARDS, type BoardDef, type BoardId } from '../content/boards.ts';
import type { PlanInfo } from '../remote/protocol.ts';
import type { SceneDef } from './scene.ts';
import type { Show } from './show.ts';
import { clamp } from './util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE TIME PLAN. The show lasts a whole evening, and nobody knows exactly how
//  long: that depends on how fast this family picks its fields, passes the
//  controllers on and stops laughing. So the plan starts out with what a field
//  usually takes, looks at the clock every time one has been played, and tells
//  the host (on the phone, and in the G menu) when each part will come and what
//  time they are finished – and what to do about it if that's later than they
//  wanted (`schedule.doneBy` in config.ts).
//
//  The two rounds are the only thing that can be made shorter without anybody
//  missing anything: the host decides after how many fields a round ends, and
//  Kurt announces the last ones. How long each part lasts is in running-order.ts.
// ─────────────────────────────────────────────────────────────────────────────

/** So many fields a round ought to have, however late it is: every game once. */
const LEAST: Record<BoardId, number> = { board1: 5, board2: 5 };
/** The planned time counts as much as so many of the evening's own fields. */
const TRUST = 3;
/** Minutes to spare that count as plenty of time … */
const PLENTY = 15;
/** … and minutes too late that don't matter. */
const LATE = 8;
/** A clock time on the phone only moves when it's wrong by this many minutes. */
const STEADY = 4;

const MIN = 60_000;
const boardOf = (def: SceneDef | undefined): BoardDef | undefined => (def ? (BOARDS as Partial<Record<string, BoardDef>>)[def.id] : undefined);
const fieldsOf = (b: BoardDef): number => b.categories.length * b.values.length;
const hhmm = (ms: number): string => {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, '0')}.${String(d.getMinutes()).padStart(2, '0')}`;
};
/** 100 → "1 time og 40 minutter" */
const lasting = (minutes: number): string => {
  const m = minutes < 60 ? Math.max(5, Math.round(minutes / 5) * 5) : Math.round(minutes / 10) * 10;
  const [h, rest] = [Math.floor(m / 60), m % 60];
  const hours = h ? `${h} ${h === 1 ? 'time' : 'timer'}` : '';
  return [hours, rest ? `${rest} minutter` : ''].filter(Boolean).join(' og ');
};
const fields = (n: number): string => (n === 1 ? '1 felt' : `${n} felter`);

/** What's left of a part: seconds of talking, and in a round the fields (`left` = until it ends, `open` = on the board). */
interface Rest {
  talk: number;
  board: BoardDef | null;
  left: number;
  open: number;
  /** Seconds per field, and how many of them the field that's on has had already. */
  per: number;
  busy: number;
}

/** What the evening has taught us. It's saved, so a reload doesn't forget it. */
interface Memory {
  /** How long each field took, compared with the plan (1 = exactly). */
  pace: number[];
  /** When each part began (ms). */
  began: Record<string, number>;
}

export class TimePlan {
  /** Seconds the show has been awake: a pause, or a game just for fun, doesn't make the family slow. */
  private awake = 0;
  private last = performance.now();
  /** When the part that's on began, and the field that's being picked or played. */
  private partFrom = 0;
  private fieldFrom: number | null = null;
  private shown = new Map<string, number>();
  private cache: { at: number; info: PlanInfo | null } = { at: -Infinity, info: null };

  constructor(private readonly show: Show) {}

  /** Something the evening has saved. (One from an older version of the show begins all over, so nothing of it counts.) */
  private saved<T>(key: string, none: T): T {
    const { state } = this.show;
    return state.outdated ? none : state.get(key, none);
  }

  private get memory(): Memory {
    return this.saved<Memory>('tidsplan', { pace: [], began: {} });
  }

  // ── what the show tells it ──

  /** Every frame. */
  update(): void {
    const now = performance.now();
    if (!this.show.wand.paused && !this.show.playingForFun) this.awake += Math.min(2, (now - this.last) / 1000);
    this.last = now;
  }

  /** A part begins (or a round goes on after a game). */
  part(id: string): void {
    const m = this.memory;
    if (this.show.state.get('tidsplan.del', '') !== id) {
      this.show.state.set('tidsplan.del', id);
      this.partFrom = this.awake;
      this.fieldFrom = null;
    }
    if (!m.began[id]) this.show.state.set('tidsplan', { ...m, began: { ...m.began, [id]: Date.now() } });
    this.cache.at = -Infinity;
  }

  /** The first turn of a round (or the first one after a reload). */
  turn(): void {
    this.fieldFrom ??= this.awake;
  }

  /** A field has been played to the end. */
  field(id: BoardId): void {
    const def = this.show.scenes.find((s) => s.id === id);
    if (this.fieldFrom !== null && def?.fieldSecs) {
      // (somebody may have gone for coffee in the middle of it)
      const pace = clamp((this.awake - this.fieldFrom) / def.fieldSecs, 0.3, 2.5);
      const m = this.memory;
      this.show.state.set('tidsplan', { ...m, pace: [...m.pace, Math.round(pace * 100) / 100].slice(-12) });
    }
    this.fieldFrom = this.awake;
    this.cache.at = -Infinity;
  }

  // ── how long a round is ──

  /** The round ends when so many of its fields have been played. */
  limit(id: BoardId): number {
    const all = fieldsOf(BOARDS[id]);
    return clamp(this.saved(`${id}.limit`, all), 1, all);
  }

  /** The host makes the round that's on shorter or longer: so many fields in all. */
  setLimit(total: number): void {
    const board = boardOf(this.show.scenes[this.show.index]);
    if (!board) return;
    const all = fieldsOf(board);
    const played = this.played(board.id);
    if (played >= all) return;
    const n = clamp(Math.round(total), played + 1, all);
    this.show.state.set(`${board.id}.limit`, n);
    this.cache.at = -Infinity;
    this.show.hud.toast(n === all ? '🏁 Alle felter i runden bliver spillet' : `🏁 Runden slutter efter ${fields(n - played)} mere`, 2600, 'runde');
  }

  /** One field more or less (+ and − on the keyboard). */
  nudge(by: number): void {
    const board = boardOf(this.show.scenes[this.show.index]);
    if (board) this.setLimit(this.limit(board.id) + by);
  }

  /** The fields that have been played ("column-row"). */
  playedOn(id: BoardId): string[] {
    return Object.keys(this.saved<Record<string, unknown>>(`${id}.used`, {}));
  }
  private played(id: BoardId): number {
    return this.playedOn(id).length;
  }

  // ── the plan ──

  /** How fast it goes this evening (1 = as planned, 1.3 = everything takes a third longer). */
  private get pace(): number {
    const p = this.memory.pace;
    return (p.reduce((a, b) => a + b, 0) + TRUST) / (p.length + TRUST);
  }

  /** What each part will still take, in seconds, if the show is at part `at`. */
  private rests(at: number): Rest[] {
    return this.show.scenes.map((def, i) => {
      const nothing: Rest = { talk: 0, board: null, left: 0, open: 0, per: 0, busy: 0 };
      if (i < at) return nothing;
      const secs = def.secs ?? 60;
      const here = i === this.show.index;
      const spent = here ? this.awake - this.partFrom : 0;
      const board = boardOf(def);
      if (!board) return { ...nothing, talk: here ? Math.max(secs * 0.1, secs - spent) : secs };
      const played = this.played(board.id);
      const per = (def.fieldSecs ?? 150) * this.pace;
      const busy = here && this.fieldFrom !== null ? Math.min(per * 0.9, this.awake - this.fieldFrom) : 0;
      // (once it's under way, only the ending is left of the talking)
      return { talk: played || busy ? secs * 0.35 : secs, board, left: Math.max(0, this.limit(board.id) - played), open: fieldsOf(board) - played, per, busy };
    });
  }

  /** When it ought to be over (null = there's no hurry). */
  private goal(): number | null {
    const [h, m] = CONFIG.schedule.doneBy.split(':').map(Number);
    const d = new Date();
    // (after midnight there's nothing left to be in time for)
    if (!Number.isFinite(h) || !Number.isFinite(m) || d.getHours() < 6) return null;
    d.setHours(h, m, 0, 0);
    return d.getTime();
  }

  /** A clock time, rounded to five minutes, that doesn't jump up and down. */
  private steady(key: string, ms: number): string {
    const was = this.shown.get(key);
    const now = was !== undefined && Math.abs(was - ms) < STEADY * MIN ? was : Math.round(ms / (5 * MIN)) * 5 * MIN;
    this.shown.set(key, now);
    return hhmm(now);
  }

  /** For the phone and the G menu. null = there's nothing left to plan (the last part goes on for as long as they like). */
  info(): PlanInfo | null {
    const t = performance.now();
    if (t - this.cache.at > 1000) this.cache = { at: t, info: this.work() };
    return this.cache.info;
  }

  private work(): PlanInfo | null {
    const { show } = this;
    const at = show.index;
    if (at < 0 || at >= show.scenes.length - 1) return null;
    const now = Date.now();
    const rests = this.rests(at);
    const began = this.memory.began;
    let clock = now;
    const starts = show.scenes.map((def, i) => {
      const t = i <= at ? began[def.id] : clock;
      const r = rests[i];
      clock += (r.talk + Math.max(0, r.left * r.per - r.busy)) * 1000;
      return t === undefined ? '' : i <= at ? hhmm(t) : `ca. ${this.steady(def.id, t)}`;
    });
    const end = clock;
    const goal = this.goal();
    const cut = goal === null ? null : this.cut(rests, (goal - now) / 1000);
    const spare = goal === null ? Infinity : (goal - end) / MIN;
    const here = rests[at].board;
    const played = here ? this.played(here.id) : 0;
    const all = here ? fieldsOf(here) : 0;
    return {
      end: this.steady('end', end),
      mood: goal === null ? null : spare >= PLENTY ? 'god' : spare >= -LATE ? 'lige' : 'sent',
      advice: goal === null ? '' : this.advice(spare, cut, at, rests),
      starts,
      fit: spare < -LATE && Object.entries(cut ?? {}).some(([i, n]) => n < rests[Number(i)].left),
      round: here && played < all ? { played, all, limit: this.limit(here.id) } : null,
    };
  }

  /**
   * How many fields there's time for in each round that's left (by part): the
   * same share of both, but never more than the host has already decided.
   * null = not even the shortest rounds would be enough.
   */
  private cut(rests: Rest[], room: number): Record<number, number> | null {
    let open = rests.map((r, i) => ({ ...r, i })).filter((r) => r.board && r.left);
    if (!open.length) return null;
    const out: Record<number, number> = {};
    let space = room - rests.reduce((n, r) => n + r.talk - r.busy, 0);
    let spent = 0;
    while (open.length) {
      const share = clamp(space / open.reduce((n, r) => n + r.open * r.per, 0), 0, 1);
      const short = open.filter((r) => r.left <= r.open * share);
      for (const r of short.length ? short : open) {
        const least = Math.min(r.left, Math.max(1, LEAST[r.board!.id] - this.played(r.board!.id)));
        out[r.i] = short.length ? r.left : clamp(Math.floor(r.open * share + 0.25), least, r.left);
        space -= out[r.i] * r.per;
        spent += out[r.i] * r.per;
      }
      open = short.length ? open.filter((r) => !short.includes(r)) : [];
    }
    return space < -LATE * 60 && spent > 0 ? null : out;
  }

  /** Make the rounds so short that they're finished in time. */
  fit(): void {
    const { show } = this;
    const goal = this.goal();
    if (goal === null) return;
    const rests = this.rests(show.index);
    const cut = this.cut(rests, (goal - Date.now()) / 1000);
    for (const [i, n] of Object.entries(cut ?? {})) {
      const { board, left } = rests[Number(i)];
      if (n < left) show.state.set(`${board!.id}.limit`, this.played(board!.id) + n);
    }
    this.cache.at = -Infinity;
    const here = rests[show.index]?.board;
    if (here) this.setLimit(this.limit(here.id));
    else show.hud.whisper(`Runderne er gjort kortere, så I er færdige til ${this.by}`, 3000);
  }

  /** "kl. 23.30" */
  private get by(): string {
    return `kl. ${CONFIG.schedule.doneBy.replace(':', '.')}`;
  }

  private advice(spare: number, cut: Record<number, number> | null, at: number, rests: Rest[]): string {
    if (spare >= PLENTY) return `I har god tid: ca. ${lasting(spare)} til overs.`;
    if (spare >= -LATE) return `Det passer lige med at være færdig ${this.by}.`;
    const boards = Object.keys(cut ?? {}).map(Number).filter((i) => cut![i] < rests[i].left);
    if (!boards.length) return `Det bliver lidt senere end ${this.by}. Det gør ikke noget, hvis alle stadig er friske.`;
    const parts = boards.map((i) =>
      i === at ? `kun ${fields(cut![i])} mere i denne runde` : `ca. ${fields(cut![i])} i runde ${rests[i].board!.id === 'board1' ? 1 : 2}`,
    );
    return `Der er ikke tid til alle felterne. Spil ${parts.join(' og ')}, så er I færdige til ${this.by}.`;
  }

  /** For the start screen: how long it takes from part `from` on, and when they'd be finished. */
  forecast(from: number): string {
    const rests = this.rests(from);
    const secs = rests.reduce((n, r) => n + r.talk + r.left * r.per, 0);
    const end = Date.now() + secs * 1000;
    const goal = this.goal();
    const what = `${from ? 'Resten' : 'Hele showet'} varer ca. <b>${lasting(secs / 60)}</b>. ${from ? 'Fortsætter' : 'Starter'} I nu, er I færdige ca. kl. <b>${hhmm(Math.round(end / (5 * MIN)) * 5 * MIN)}</b>.`;
    const spare = goal === null ? Infinity : (goal - end) / MIN;
    return spare >= -LATE ? what : `${what}<br>${this.advice(spare, this.cut(rests, (goal! - Date.now()) / 1000), -1, rests)}`;
  }
}
