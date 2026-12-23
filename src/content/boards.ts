// ─────────────────────────────────────────────────────────────────────────────
//  SPILLEPLADERNE. Ret, slet og tilføj frit.
//
//  Showet er to runder med hver sin spilleplade, og ALLE felter er spil.
//  Runde 1: 5 arkadespil × 4 felter (100–400 point). Det billigste felt er én
//  mod én, resten er to mod to, og jo flere point, jo vildere regler.
//  Runde 2: 6 store 3D-spil × 3 felter (600–1000 point).
//  Holdene skiftes til at vælge et felt. Begge hold spiller, og vinderen får
//  feltets point.
//
//  Kurts replikker til arkadespillene ligger i mappen content/spil/.
// ─────────────────────────────────────────────────────────────────────────────

/** Spillene i runde 1 (src/games/arcade/). */
export type ArcadeKind = 'pong' | 'worm' | 'bomb' | 'micro' | 'dance';
/** Spillene i runde 2. */
export type BigKind = 'hunt' | 'race' | 'throw' | 'paint' | 'duel' | 'bowl' | 'stack' | 'mash';
export type GameKind = ArcadeKind | BigKind;
/** Verdenerne, spillene i runde 2 foregår i (se src/games/worlds.ts). */
export type WorldId = 'stue' | 'slik' | 'skov' | 'hav' | 'maane';

/** Hvad der gemmer sig bag et felt. */
export interface Field {
  game: GameKind;
  world?: WorldId;
}

export interface BoardCategory {
  name: string;
  icon: string;
  color: string;
  /** Ét felt pr. række i `values` – det billigste først. */
  fields: Field[];
}

export interface BoardDef {
  id: 'board1' | 'board2';
  /** Pointværdien for hver række (række 1 først). */
  values: number[];
  categories: BoardCategory[];
}

/** Det samme arkadespil i alle fire rækker: rækken bestemmer selv reglerne. */
const arcade = (game: ArcadeKind): Field[] => [{ game }, { game }, { game }, { game }];
const big = (game: BigKind, ...worlds: WorldId[]): Field[] => worlds.map((world) => ({ game, world }));

// ═════════════════════════════ RUNDE 1 ═════════════════════════════

export const BOARD1: BoardDef = {
  id: 'board1',
  values: [100, 200, 300, 400],
  categories: [
    { name: 'Pong-krigen', icon: '🏓', color: '#ff4d8d', fields: arcade('pong') },
    { name: 'Ormefesten', icon: '🐍', color: '#4ce0a0', fields: arcade('worm') },
    { name: 'Kanonslag', icon: '🧨', color: '#ffb02e', fields: arcade('bomb') },
    { name: 'Hurlumhej', icon: '🤪', color: '#3ddcff', fields: arcade('micro') },
    { name: 'Diskodysten', icon: '🕺', color: '#a66bff', fields: arcade('dance') },
  ],
};

// ═════════════════════════════ RUNDE 2 ═════════════════════════════

export const BOARD2: BoardDef = {
  id: 'board2',
  values: [600, 800, 1000],
  categories: [
    { name: 'Skattejagt', icon: '🔍', color: '#ffb703', fields: big('hunt', 'stue', 'skov', 'maane') },
    { name: 'Racerløbet', icon: '🏎️', color: '#ff5a5f', fields: big('race', 'slik', 'hav', 'skov') },
    { name: 'Kastekampen', icon: '🎯', color: '#3ddcff', fields: big('throw', 'stue', 'hav', 'skov') },
    { name: 'Farvekampen', icon: '🎨', color: '#a66bff', fields: big('paint', 'hav', 'slik', 'maane') },
    { name: 'Lynduellen', icon: '⚡', color: '#4ce0a0', fields: big('duel', 'stue', 'hav', 'maane') },
    { name: 'Keglekampen', icon: '🎳', color: '#ff7ac8', fields: big('bowl', 'slik', 'skov', 'maane') },
  ],
};

export const BOARDS = { board1: BOARD1, board2: BOARD2 };
