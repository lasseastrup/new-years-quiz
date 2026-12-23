import type { Field, GameKind } from '../content/boards.ts';
import type { Scene, SceneDef } from '../engine/scene.ts';
import type { Show } from '../engine/show.ts';
import { MashGame, StackGame } from '../scenes/act4.ts';
import { BombGame } from './arcade/bomb.ts';
import { DanceGame } from './arcade/dance.ts';
import { MicroGame } from './arcade/micro.ts';
import { PongGame } from './arcade/pong.ts';
import { WormGame } from './arcade/worm.ts';
import type { GameCell } from './common.ts';
import { HuntGame } from './hunt/hunt.ts';
import { RaceGame } from './race/race.ts';
import { BowlGame } from './versus/bowl.ts';
import { DuelGame } from './versus/duel.ts';
import { PaintGame } from './versus/paint.ts';
import { ThrowGame } from './versus/throw.ts';

type Maker = new (show: Show, cell: GameCell) => Scene;

/** Every game: what the host's menu and phone call it, and the scene that plays it. */
export const GAMES: Record<GameKind, { title: string; scene: Maker }> = {
  pong: { title: 'Pong-krigen', scene: PongGame },
  worm: { title: 'Ormefesten', scene: WormGame },
  bomb: { title: 'Kanonslag', scene: BombGame },
  micro: { title: 'Hurlumhej', scene: MicroGame },
  dance: { title: 'Diskodysten', scene: DanceGame },
  hunt: { title: 'Skattejagt', scene: HuntGame },
  race: { title: 'Racerløbet', scene: RaceGame },
  throw: { title: 'Kastekampen', scene: ThrowGame },
  paint: { title: 'Farvekampen', scene: PaintGame },
  duel: { title: 'Lynduellen', scene: DuelGame },
  bowl: { title: 'Keglekampen', scene: BowlGame },
  stack: { title: 'Kransekage-kampen', scene: StackGame },
  mash: { title: 'Champagne-proppen', scene: MashGame },
};

/** The scene for a game field on the board. */
export function gameScene(field: Field, cell: GameCell): SceneDef {
  const g = GAMES[field.game];
  return {
    id: field.world ? `${field.game}-${field.world}` : field.game,
    title: `Spil: ${g.title}`,
    create: (s) => new g.scene(s, { ...cell, world: cell.world ?? field.world }),
  };
}
