import type { Clue } from '../content/questions.ts';
import type { SceneDef } from '../engine/scene.ts';
import { MashGame, StackGame } from '../scenes/act4.ts';
import type { GameCell } from './common.ts';
import { HuntGame } from './hunt/hunt.ts';
import { RaceGame } from './race/race.ts';
import { BowlGame } from './versus/bowl.ts';
import { DuelGame } from './versus/duel.ts';
import { PaintGame } from './versus/paint.ts';
import { ThrowGame } from './versus/throw.ts';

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
    case 'throw':
      return { id: `throw-${clue.world}`, title: 'Spil: Kastekampen', create: (s) => new ThrowGame(s, { ...cell, world: cell.world ?? clue.world }) };
    case 'paint':
      return { id: `paint-${clue.world}`, title: 'Spil: Farvekampen', create: (s) => new PaintGame(s, { ...cell, world: cell.world ?? clue.world }) };
    case 'duel':
      return { id: `duel-${clue.world}`, title: 'Spil: Lynduellen', create: (s) => new DuelGame(s, { ...cell, world: cell.world ?? clue.world }) };
    case 'bowl':
      return { id: `bowl-${clue.world}`, title: 'Spil: Keglekampen', create: (s) => new BowlGame(s, { ...cell, world: cell.world ?? clue.world }) };
  }
}
