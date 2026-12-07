import type { TeamId } from '../config.ts';
import type { WorldId } from '../content/questions.ts';
import type { Show } from '../engine/show.ts';
import { recordCell } from '../scenes/board.ts';

/** What a game started from a board field needs to know. */
export interface GameCell {
  boardId: string;
  /** "column-row" on the board. */
  key: string;
  /** Points for the winner (already doubled on a DOBBELT OP field). */
  value: number;
  world?: WorldId;
}

/**
 * A game has a result: save it on the board and pay out. Call it once.
 * `split` = a tie where both teams share the points.
 */
export function finishGame(show: Show, cell: GameCell, winners: readonly TeamId[], split = false): number {
  recordCell(show.state, cell.boardId, cell.key, winners);
  const pts = split && winners.length > 1 ? Math.round(cell.value / 2 / 50) * 50 : cell.value;
  for (const t of winners) show.state.addScore(t, pts, 'spil');
  return pts;
}

/** Points shown in banners ("+600"). */
export function pointsFor(cell: GameCell, split = false): number {
  return split ? Math.round(cell.value / 2 / 50) * 50 : cell.value;
}
