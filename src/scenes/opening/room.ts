import type { TeamId } from '../../config.ts';
import type { Show } from '../../engine/show.ts';
import type { ArcadeView } from '../../games/arcade/view.ts';

/** What those who help out in "Mød holdene" can use of the scene. */
export interface Room {
  readonly show: Show;
  readonly view: ArcadeView;
  /** Signs and boxes on top of the picture. */
  readonly layer: HTMLElement;
  /** Test robots play (?bots). */
  readonly bots: boolean;
  confetti(x: number, y: number, z: number, count: number): void;
  /** The players have done what they had to: on with the show. */
  finished(): void;
}

/** The children are on the left, and the grown-ups on the right. */
export const side = (t: TeamId): -1 | 1 => (t === 'kids' ? -1 : 1);

/** n places from a to b, from left to right; the middle if there is only one. */
export function spread(n: number, a: number, b: number): number[] {
  if (n === 1) return [(a + b) / 2];
  return Array.from({ length: n }, (_, i) => a + ((b - a) * i) / (n - 1)).sort((p, q) => p - q);
}
