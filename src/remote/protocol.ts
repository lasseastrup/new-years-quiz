// ─────────────────────────────────────────────────────────────────────────────
//  What the show and the host's phone say to each other (see scripts/phone-remote.mjs).
// ─────────────────────────────────────────────────────────────────────────────
import type { TeamId } from '../config.ts';
import type { BoardId } from '../content/boards.ts';

/** A game, a round or the shop that can be ended early right now ("next" twice quickly). */
export interface StopInfo {
  /** The button on the phone, e.g. "⏹ Afbryd spillet". */
  label: string;
  /** Asked before it happens. */
  confirm: string;
}

/** The little help in the games (src/engine/fair.ts). */
export interface FairInfo {
  /** How much the children get in the next game: 1 = as in config.ts, 0 = nobody gets any, −1 = the grown-ups do. */
  k: number;
  /** The host has turned it up (1) or down (−1). */
  own: -1 | 0 | 1;
  /** It follows the score. */
  follows: boolean;
  /** Can it be turned further down, and up? */
  less: boolean;
  more: boolean;
}

// ───────────────────────────── graphics and curveballs ─────────────────────────────
//  (names, jokes and what Kurt says about them: src/content/kaos.ts)

/** What the whole picture can look like: tonight's best, older and older computers, and a few that were never in the shops. */
export const LOOKS = ['ultra', 'brown', 'vector', 'crt', 'eightbit', 'gameboy', 'onebit', 'powerpoint', 'comic', 'bricks', 'pencil', 'ascii', 'heat'] as const;
export type LookId = (typeof LOOKS)[number];

/** What can be thrown into a game while it's being played. */
export const CURVES = ['flip', 'mirror', 'tiles', 'spin', 'dvd', 'dark', 'swap', 'back', 'turbo', 'slow', 'ads', 'kurt', 'quake'] as const;
export type CurveId = (typeof CURVES)[number];

export interface CurveInfo {
  /** The ones that this game can take. */
  fit: CurveId[];
  /** The one that's on, or on its way. */
  on: CurveId | null;
  /** They're playing: now one can be thrown. */
  live: boolean;
}

/** What a scene can tell the host's phone (see Scene.hostInfo). */
export interface SceneHostInfo {
  /** Whose turn it is to pick a field, and who does it. */
  turn?: TeamId | null;
  chooser?: string;
  /** The board they're choosing a field on right now: a game that the phone opens from it counts. */
  picking?: BoardId | null;
  /** The board round can be ended early (E twice). */
  canEndRound?: boolean;
  /** Something is being played that "next" twice would end. */
  stop?: StopInfo | null;
  /** Bumperbold: a stuck ball can be replaced (B). */
  newBall?: boolean;
  /** There's a big screen, and a picture from the phone can be shown on it. */
  fans?: boolean;
  /** Nobody is to know who's ahead right now: the phone hides the score until it's tapped. */
  secret?: boolean;
  /** A game that curveballs can be thrown into. */
  curve?: CurveInfo | null;
  /** They're having dessert. */
  dessert?: DessertInfo | null;
}

/** The break between the rounds (src/scenes/pause/). */
export interface DessertInfo {
  /** How long it has lasted (minutes). */
  minutes: number;
  /** Seconds until the gong, 0 when it has sounded; null = the host hasn't started a countdown. */
  left: number | null;
  /** The host has ended it, and the goodbye is on. */
  over: boolean;
}

/** The time plan (src/engine/timeplan.ts). Clock times are the show's own: "23.10". */
export interface PlanInfo {
  /** When they are finished, if they go on like this. */
  end: string;
  /** Plenty of time, just enough, or too late. null = there's no hurry. */
  mood: 'god' | 'lige' | 'sent' | null;
  /** What the host can do about it. */
  advice: string;
  /** When each part begins ("ca. 21.05") or began ("20.14"; '' = it was skipped). */
  starts: string[];
  /** The round that's on: it ends when `limit` of its `all` fields have been played. */
  round: { played: number; all: number; limit: number } | null;
  /** It's getting late, and shorter rounds would help. */
  fit: boolean;
}

export interface TeamInfo {
  name: string;
  emoji: string;
  color: string;
  score: number;
  jokers: number;
  /** Who holds the controller. */
  holder: string;
}

/** The show → phones, whenever something changes. */
export interface RemoteState {
  type: 'state';
  /** The last press of a key that the TV has obeyed (its `id`), so the phone knows it got there. */
  heard: number;
  /** The start screen is up: the show starts with a key press on the computer (it may play sound after that). */
  boot: boolean;
  part: { index: number; id: string; title: string };
  /** A game started from a board field: its id and title. */
  game: { id: string; title: string } | null;
  parts: string[];
  teams: Record<TeamId, TeamInfo>;
  turn: TeamId | null;
  /** The one who picks a field for them. */
  chooser: string;
  /** The board where that is happening (null = nobody is choosing right now), and the fields that have been played on each ("column-row"). */
  picking: BoardId | null;
  played: Record<BoardId, string[]>;
  canEndRound: boolean;
  stop: StopInfo | null;
  newBall: boolean;
  fans: boolean;
  secret: boolean;
  curve: CurveInfo | null;
  dessert: DessertInfo | null;
  /** Will they be finished in time? */
  plan: PlanInfo | null;
  /** Who gets a little help in the next game? (null = that would give the score away) */
  fair: FairInfo | null;
  /** The message that pops up on the TV right now, e.g. "🔇 Lyd slukket". */
  toast: { id: number; text: string } | null;
  speaking: boolean;
  muted: boolean;
  /** A host panel (P / G / H) is open on the TV. */
  panel: string | null;
  /** What the phone has conjured up. */
  wand: WandInfo;
}

/** Host keys the phone may press (the same as on the keyboard). */
export const REMOTE_KEYS = ['Space', 'ArrowLeft', 'KeyT', 'KeyB', 'KeyM', 'KeyD', 'Escape'] as const;
export type RemoteKey = (typeof REMOTE_KEYS)[number];

/** Phone → show. */
export type RemoteCmd =
  | { type: 'key'; code: RemoteKey; id?: number }
  | { type: 'score'; team: TeamId; delta: number }
  | { type: 'joker'; team: TeamId; delta: 1 | -1 }
  | { type: 'pass'; team: TeamId }
  /** The controllers are on the wrong teams: they can be moved on the next rule card. */
  | { type: 'pads' }
  /** A bit more help for the children in the games, or a bit less. */
  | { type: 'fair'; delta: 1 | -1 }
  | { type: 'goto'; index: number }
  /**
   * Open the game behind a field ("column-row"). `real` = they're choosing on that board, and it's as if they had chosen
   * this one themselves (if they no longer are, nothing happens). Otherwise it's for fun: no points, and nothing on the board.
   */
  | { type: 'play'; board: BoardId; field: string; real: boolean }
  /** The round that's on ends when so many fields have been played in all. */
  | { type: 'fields'; total: number }
  /** Make the rounds so short that they're finished in time. */
  | { type: 'fit' }
  /** End what SceneHostInfo.stop names: "next" twice quickly. */
  | { type: 'stop' }
  /** End the board round now: E twice. */
  | { type: 'endRound' }
  /** The break: round two in so many minutes (null = never mind), or right now. */
  | { type: 'dessert'; minutes: number | null }
  | { type: 'dessertOver' }
  | { type: 'hello' }
  | WandCmd;

/** Server → show / phones. */
export type ServerMsg = { type: 'remotes'; count: number } | { type: 'game'; online: boolean } | { type: 'ping' };

/** The phone's stop buttons (see SceneHostInfo.stop). */
export const STOPS = {
  /** The games on the boards end without points. */
  abort: { label: '⏹ Afbryd spillet', confirm: 'Afbryd spillet nu? Så får ingen point.' },
  round: { label: '⏹ Afslut runden', confirm: 'Afslut runden nu? Stillingen tæller, som den står.' },
  surprise: { label: '⏭ Spring over', confirm: 'Spring overraskelsen over?' },
  shop: { label: '🛒 Luk butikken', confirm: 'Luk butikken nu? Holdene beholder det, de har købt.' },
} satisfies Record<string, StopInfo>;

// ───────────────────────────── the magic wand ─────────────────────────────
//  What the host can conjure up on the TV (src/magi/). Places on the screen are
//  0–1 from its top left corner.

/** Things to throw at the TV. */
export const THROWS = ['sne', 'ballon', 'kage', 'æg', 'sok', 'and'] as const;
export type ThrowId = (typeof THROWS)[number];

/** Things to draw with. (The last one scratches in the frost, when the screen has frozen over.) */
export const PENS = ['neon', 'kridt', 'stjerner', 'regnbue'] as const;
export type PenId = (typeof PENS)[number];

/** What happens to the whole picture. */
export const EFFECTS = [
  'konfetti', 'raketter', 'disko', 'sne', 'rim', 'mørke', 'vend', 'spejl', 'slingre', 'skælv', 'gammel', 'lille', 'langsom', 'turbo',
] as const;
export type EffectId = (typeof EFFECTS)[number];

/** What to do with a picture from the camera. */
export const PHOTO_USES = ['fan', 'avis', 'efterlyst', 'kort', 'kurt', 'himmel', 'album'] as const;
export type PhotoUse = (typeof PHOTO_USES)[number];

export type WandCmd =
  /** One from the sound board (src/content/magi.ts). */
  | { type: 'sound'; id: string }
  /** An emoji floats up over the picture. */
  | { type: 'react'; emoji: string }
  | { type: 'throw'; what: ThrowId; x: number; y: number }
  /** A bit of a stroke: x, y, x, y … in thousandths of the picture. */
  | { type: 'ink'; stroke: number; pen: PenId; color: string; pts: number[] }
  | { type: 'stamp'; emoji: string; x: number; y: number }
  /** Everything that has been drawn and thrown goes away. */
  | { type: 'wipe' }
  | { type: 'effect'; id: EffectId }
  /** Let another computer draw the picture. */
  | { type: 'look'; id: LookId }
  /** A curveball for those who are playing ('any' = Kurt chooses; the one that's on = stop it). */
  | { type: 'curve'; id: CurveId | 'any' }
  /** The torch in the dark, or the red dot that Misser can't leave alone (`null` = the finger is lifted). */
  | { type: 'point'; what: 'lygte' | 'laser'; at: [x: number, y: number] | null }
  /** One of Kurt's ready-made answers (its number in SVAR). */
  | { type: 'answer'; n: number }
  /** Kurt says what the host has typed. `own` = in his own voice (the text is sent to ElevenLabs). */
  | { type: 'say'; text: string; own: boolean }
  /** Kurt pops up with a hand behind his ear. */
  | { type: 'listen'; on: boolean }
  /** `focus`: the most important place in the picture, usually a face (0–1). */
  | { type: 'photo'; media: string; as: PhotoUse; who: string[]; text: string; focus: [x: number, y: number] }
  | { type: 'clip'; media: string }
  /** The claw machine: `who` ("kids0") is caught, whatever it looks like. null = it really is chance. */
  | { type: 'lots'; text: string; who: string | null; among: string[] }
  /** The photo competition: start it, a picture of a team, or who has won. */
  | { type: 'contest'; cmd: 'start'; theme: string }
  | { type: 'contest'; cmd: 'photo'; team: TeamId; media: string }
  | { type: 'contest'; cmd: 'win'; team: TeamId | 'both' }
  /** One of the buttons in WandInfo.act (`value`: 0–1, for the slider). */
  | { type: 'act'; cmd: string; value?: number }
  | { type: 'pause'; on: boolean }
  /** The phone wants to see what's on the TV (while one draws and throws). */
  | { type: 'watch'; on: boolean }
  /** … and what the family's figures look like. */
  | { type: 'faces' };

export interface WandInfo {
  /** What fills the TV right now, and the buttons it would like to have on the phone. */
  act: {
    id: string;
    title: string;
    /** What the host should do or know. */
    note?: string;
    buttons: { cmd: string; label: string; kind?: 'big' | 'warn' | 'on' }[];
    /** A slider: where it is (0–1). Sends cmd 'scrub'. */
    slider?: number;
  } | null;
  /** How many things are waiting for their turn. */
  waiting: number;
  paused: boolean;
  /** Effects that are on right now. */
  effects: EffectId[];
  /** What the picture looks like. */
  look: LookId;
  listening: boolean;
  /** Kurt's own voice can say what the host types (there's an ElevenLabs key in .env). */
  live: boolean;
  /** Kurt has been pumped up: from then on the pictures may be 3D. */
  round: boolean;
  /** A picture can be seen in the sky (or it's kept for the fireworks at the end). */
  sky: boolean;
  /** Somebody's picture is on Kurt's face. */
  face: boolean;
  /** Where the photo competition has got to. */
  contest: { theme: string; kids: boolean; adults: boolean; judging: boolean } | null;
}

/** Show → phones, besides RemoteState: a small picture of the TV, and of everybody's figure ("kids0" → a data URL). */
export type RemoteExtra = { type: 'tv'; jpg: string } | { type: 'faces'; faces: Record<string, string> };
