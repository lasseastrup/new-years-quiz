import type { TeamId } from '../config.ts';
import type { WorldId } from '../content/boards.ts';
import type { Show } from '../engine/show.ts';
import type { GameState } from '../engine/state.ts';
import type { FieldLook } from '../ui/curtain.ts';

/** Who won a field. */
export type CellResult = 'kids' | 'adults' | 'both' | 'none';
const encodeResult = (w: readonly TeamId[]): CellResult => (w.length >= 2 ? 'both' : w.length === 1 ? w[0] : 'none');
export const resultTeams = (r: CellResult): TeamId[] => (r === 'both' ? ['kids', 'adults'] : r === 'none' ? [] : [r]);

/** Which of the team's members won a field. */
export type CellWinners = Partial<Record<TeamId, number[]>>;

/** Save a field's result directly in the game state (the board isn't running while a game is). */
function recordCell(state: GameState, boardId: string, key: string, winners: readonly TeamId[]): void {
  const used = { ...state.get<Record<string, CellResult>>(`${boardId}.used`, {}) };
  used[key] = encodeResult(winners);
  state.set(`${boardId}.used`, used);
  const who = { ...state.get<Record<string, CellWinners>>(`${boardId}.who`, {}) };
  who[key] = Object.fromEntries(winners.map((t) => [t, state.players(t).map((m) => m.index)]));
  state.set(`${boardId}.who`, who);
}

/** What a game started from a board field needs to know. */
export interface GameCell {
  boardId: string;
  /** "column-row" on the board. */
  key: string;
  /** Points for the winner (already doubled on a DOBBELT OP field). */
  value: number;
  world?: WorldId;
  /** This team played its joker: twice the points if they win. */
  joker?: TeamId | null;
  /** How the field looked when it filled the screen, so the picture can change without a jump. */
  look?: FieldLook;
  /** The host has opened it from the phone, just for fun: nobody gets any points, and the board doesn't hear about it. */
  fun?: boolean;
}

/** What a team gets for winning (`split` = a tie, half to each). */
export function pointsFor(cell: GameCell, split = false, team: TeamId | null = null): number {
  if (split) return Math.round(cell.value / 2 / 50) * 50;
  return cell.value * (team && cell.joker === team ? 2 : 1);
}

/**
 * A game has a result: save it on the board and pay out. Call it once.
 * `split` = a tie where both teams share the points. Returns what the winner
 * (or each team, after a tie) got.
 */
export function finishGame(show: Show, cell: GameCell, winners: readonly TeamId[], split = false): number {
  if (cell.fun) return 0;
  recordCell(show.state, cell.boardId, cell.key, winners);
  const tie = split && winners.length > 1;
  for (const t of winners) show.state.addScore(t, pointsFor(cell, tie, t), 'spil');
  return pointsFor(cell, tie, winners.length === 1 ? winners[0] : null);
}
