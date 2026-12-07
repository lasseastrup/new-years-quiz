import type { TeamId } from '../config.ts';
import { CONFIG } from '../config.ts';
import { Scene } from '../engine/scene.ts';
import type { Show } from '../engine/show.ts';
import { esc } from '../engine/util.ts';
import { finishGame, type GameCell } from './common.ts';

/**
 * Fallback game: the host decides who won (1 = børnene, 2 = forældrene,
 * 0 = ingen). Used if a game can't run on this computer.
 */
export class HostJudgedGame extends Scene {
  level = 4;
  mode = 'backdrop' as const;
  private done = false;

  constructor(
    show: Show,
    private cell: GameCell,
    private title: string,
  ) {
    super(show);
  }

  enter(): void {
    this.html(
      'g-title',
      `<div class="pop-in">${esc(this.title)}</div><div class="pop-in sub">${this.cell.value} point · Værten vælger vinderen:<br>1 = ${esc(CONFIG.teams.kids.name)} · 2 = ${esc(CONFIG.teams.adults.name)} · 0 = ingen</div>`,
    );
  }

  onKey(e: KeyboardEvent): boolean {
    if (this.done) return false;
    const map: Record<string, TeamId[]> = { Digit1: ['kids'], Digit2: ['adults'], Digit0: [] };
    const w = map[e.code];
    if (!w) return false;
    this.done = true;
    finishGame(this.show, this.cell, w);
    this.show.audio.play(w.length ? 'fanfare' : 'wrong');
    this.show.hud.toast(w.length ? `${CONFIG.teams[w[0]].name} vinder!` : 'Ingen vinder', 2000);
    return true;
  }

  next(): boolean {
    return false;
  }
}
