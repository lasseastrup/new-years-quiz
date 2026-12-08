import type { Clue } from '../content/questions.ts';
import type { SceneDef } from '../engine/scene.ts';
import { MashGame, StackGame } from '../scenes/act4.ts';
import type { GameCell } from './common.ts';
import { HuntGame } from './hunt/hunt.ts';
import { RaceGame } from './race/race.ts';

type GameClue = Extract<Clue, { kind: 'game' }>;

/** The scene for a game field on the board. */
export function gameScene(clue: GameClue, cell: GameCell): SceneDef {
  switch (clue.game) {
    case 'stack':
      return { id: 'stack', title: 'Spil: Kransekage-kampen', create: (s) => new StackGame(s, cell) };
    case 'mash':
      return { id: 'mash', title: 'Spil: Champagne-proppen', create: (s) => new MashGame(s, cell) };
    case 'hunt':
      return { id: `hunt-${clue.world}`, title: 'Spil: Skattejagt', create: (s) => new HuntGame(s, { ...cell, world: cell.world ?? clue.world }) };
    case 'race':
      return { id: `race-${clue.world}`, title: 'Spil: Racerløbet', create: (s) => new RaceGame(s, { ...cell, world: cell.world ?? clue.world }) };
  }
}
