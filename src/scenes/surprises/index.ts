import '../../styles/surprises.css';
import { CONFIG } from '../../config.ts';
import type { BoardDef } from '../../content/boards.ts';
import type { Show } from '../../engine/show.ts';
import { Advert } from './advert.ts';
import { Blackout } from './blackout.ts';
import type { CubeHome, FlatHome } from './homes.ts';
import { FalseMidnight, midnightIsFar } from './midnight.ts';
import { MomCall } from './momcall.ts';
import { Nibble } from './nibble.ts';
import { Wheel } from './wheel.ts';
import { OldSlide } from './oldslide.ts';
import { Shadow } from './shadow.ts';
import { Shuffle } from './shuffle.ts';
import type { Home, Surprise } from './surprise.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Which surprises there are, and when they come. Nobody may be able to work it
//  out, so each comes a field earlier or later than planned.
// ─────────────────────────────────────────────────────────────────────────────

interface Plan {
  id: string;
  /** Comes when this many fields have been played (or one more or less). */
  after: number;
  /** The exact number matters. */
  fixed?: boolean;
  /** Not before so many fields have been played, however short the round is. */
  least?: number;
  /** Only when this is true (otherwise it's dropped). */
  when?: () => boolean;
  make: (show: Show, home: Home) => Surprise;
}

const PLAN: Record<BoardDef['id'], Plan[]> = {
  board1: [
    { id: 'reklame', after: 4, make: (s, h) => new Advert(s, h) },
    { id: 'strøm', after: 8, make: (s, h) => new Blackout(s, h as FlatHome) },
    { id: 'gammel', after: 12, make: (s, h) => new OldSlide(s, h as FlatHome) },
    { id: 'gemme', after: 16, make: (s, h) => new Shuffle(s, h as FlatHome) },
  ],
  board2: [
    { id: 'dias', after: 3, make: (s, h) => new Nibble(s, h as CubeHome) },
    { id: 'hjul', after: 6, make: (s, h) => new Wheel(s, h as CubeHome) },
    { id: 'mor', after: 10, make: (s, h) => new MomCall(s, h as CubeHome) },
    // the thirteenth field installs the clock tower (content/upgrades.ts)
    { id: 'midnat', after: 13, fixed: true, least: 13, when: midnightIsFar, make: (s, h) => new FalseMidnight(s, h as CubeHome) },
    // the last one, right before the fight (games/boss)
    { id: 'skygge', after: 16, fixed: true, make: (s, h) => new Shadow(s, h as CubeHome) },
  ],
};

/** For testing: `?surprise=reklame` plays that one straight away. */
const asked = (): string | null => new URLSearchParams(location.search).get('surprise');

/** The surprise that comes after `played` fields, if any. (In a round that's only half as long, `part` = 0.5, they come twice as soon.) */
export function dueSurprise(show: Show, board: BoardDef['id'], played: number, part = 1): Plan | null {
  const test = asked();
  if (test) return PLAN[board].find((p) => p.id === test) ?? null;
  if (!CONFIG.surprises) return null;
  const { state } = show;
  let when = state.get<Record<string, number> | null>(`${board}.plan`, null);
  if (!when) {
    when = {};
    for (const p of PLAN[board]) when[p.id] = p.after + (p.fixed ? 0 : Math.floor(Math.random() * 3) - 1);
    state.set(`${board}.plan`, when);
  }
  const done = state.get<string[]>(`${board}.surprises`, []);
  // (never two right after each other)
  if (done.length && played < state.get(`${board}.lastSurprise`, -9) + 2) return null;
  const due = (p: Plan): number => Math.max(p.least ?? 1, Math.round((when[p.id] ?? p.after) * part));
  return PLAN[board].find((p) => !done.includes(p.id) && played >= due(p) && (p.when?.() ?? true)) ?? null;
}

/** It has been used now: it doesn't come again, not even after a reload. */
export function spendSurprise(show: Show, board: BoardDef['id'], id: string, played: number): void {
  const done = show.state.get<string[]>(`${board}.surprises`, []);
  show.state.set(`${board}.lastSurprise`, played);
  show.state.set(`${board}.surprises`, [...done, id]);
}
