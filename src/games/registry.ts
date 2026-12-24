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
import { worldOf } from './big/big.ts';
import { BowlGame } from './big/bowl.ts';
import { DuelGame } from './big/duel.ts';
import { HuntGame } from './big/hunt.ts';
import { PaintGame } from './big/paint.ts';
import { RaceGame } from './big/race.ts';
import { BalloonGame } from './big/throw-hav.ts';
import { SnowballGame } from './big/throw-skov.ts';
import { PillowGame } from './big/throw-stue.ts';

type Maker = (show: Show, cell: GameCell) => Scene;
const scene =
  (S: new (show: Show, cell: GameCell) => Scene): Maker =>
  (show, cell) =>
    new S(show, cell);
/** What they throw at each other depends on where they are. */
const throwing: Maker = (show, cell) => {
  const w = worldOf(cell);
  return new (w === 'hav' ? BalloonGame : w === 'skov' ? SnowballGame : PillowGame)(show, cell);
};

/** Every game: what the host's menu and phone call it, and the scene that plays it. */
export const GAMES: Record<GameKind, { title: string; make: Maker }> = {
  pong: { title: 'Pong-krigen', make: scene(PongGame) },
  worm: { title: 'Ormefesten', make: scene(WormGame) },
  bomb: { title: 'Kanonslag', make: scene(BombGame) },
  micro: { title: 'Hurlumhej', make: scene(MicroGame) },
  dance: { title: 'Diskodysten', make: scene(DanceGame) },
  hunt: { title: 'Skattejagt', make: scene(HuntGame) },
  race: { title: 'Racerløbet', make: scene(RaceGame) },
  throw: { title: 'Kastekampen', make: throwing },
  paint: { title: 'Farvekampen', make: scene(PaintGame) },
  duel: { title: 'Lynduellen', make: scene(DuelGame) },
  bowl: { title: 'Keglekampen', make: scene(BowlGame) },
  stack: { title: 'Kransekage-kampen', make: scene(StackGame) },
  mash: { title: 'Champagne-proppen', make: scene(MashGame) },
};

/** The scene for a game field on the board. */
export function gameScene(field: Field, cell: GameCell): SceneDef {
  const g = GAMES[field.game];
  return {
    id: field.world ? `${field.game}-${field.world}` : field.game,
    title: `Spil: ${g.title}`,
    create: (s) => g.make(s, { ...cell, world: cell.world ?? field.world }),
  };
}
