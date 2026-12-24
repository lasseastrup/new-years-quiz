// ─────────────────────────────────────────────────────────────────────────────
//  What the show and the host's phone say to each other (see scripts/phone-remote.mjs).
// ─────────────────────────────────────────────────────────────────────────────
import type { TeamId } from '../config.ts';

/** Only for the host: the question on screen and its answer. */
export interface ClueInfo {
  kind: 'mcq' | 'claim' | 'emoji';
  /** Category and points, e.g. "Dyr · 300 point". */
  label: string;
  /** Whose question it is (multiple choice), otherwise null. */
  team: TeamId | null;
  question: string;
  answer: string;
  /** The clue's own phase, e.g. 'question' | 'locked' | 'reveal' | 'vote' | 'emojis' | 'open' | 'buzzed' | 'revealed'. */
  phase: string;
  /** Emoji round: the team that buzzed and is answering now. */
  buzzed: TeamId | null;
  /** Emoji round: teams that already answered wrong. */
  out: TeamId[];
}

/** A game, a round or the shop that can be ended early right now ("next" twice quickly). */
export interface StopInfo {
  /** The button on the phone, e.g. "⏹ Afbryd spillet". */
  label: string;
  /** Asked before it happens. */
  confirm: string;
}

/** What a scene can tell the host's phone (see Scene.hostInfo). */
export interface SceneHostInfo {
  /** Whose turn it is to pick a field. */
  turn?: TeamId | null;
  clue?: ClueInfo | null;
  /** The board round can be ended early (E twice). */
  canEndRound?: boolean;
  /** Something is being played that "next" twice would end. */
  stop?: StopInfo | null;
  /** Bumperbold: a stuck ball can be replaced (B). */
  newBall?: boolean;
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
  /** The start screen is up: the show starts with a key press on the computer (it may play sound after that). */
  boot: boolean;
  part: { index: number; id: string; title: string };
  /** A game started from a board field: its id and title. */
  game: { id: string; title: string } | null;
  parts: string[];
  teams: Record<TeamId, TeamInfo>;
  turn: TeamId | null;
  clue: ClueInfo | null;
  canEndRound: boolean;
  stop: StopInfo | null;
  newBall: boolean;
  /** The message that pops up on the TV right now, e.g. "🔇 Lyd slukket". */
  toast: { id: number; text: string } | null;
  speaking: boolean;
  muted: boolean;
  /** A host panel (P / G / H) is open on the TV. */
  panel: string | null;
}

/** Host keys the phone may press (the same as on the keyboard). */
export const REMOTE_KEYS = ['Space', 'ArrowLeft', 'KeyR', 'KeyF', 'KeyT', 'KeyB', 'KeyM', 'KeyS', 'Escape'] as const;
export type RemoteKey = (typeof REMOTE_KEYS)[number];

/** Phone → show. */
export type RemoteCmd =
  | { type: 'key'; code: RemoteKey }
  | { type: 'score'; team: TeamId; delta: number }
  | { type: 'joker'; team: TeamId; delta: 1 | -1 }
  | { type: 'pass'; team: TeamId }
  | { type: 'goto'; index: number }
  /** End what SceneHostInfo.stop names: "next" twice quickly. */
  | { type: 'stop' }
  /** End the board round now: E twice. */
  | { type: 'endRound' }
  | { type: 'hello' };

/** Server → show / phones. */
export type ServerMsg = { type: 'remotes'; count: number } | { type: 'game'; online: boolean };

/** The phone's stop buttons (see SceneHostInfo.stop). */
export const STOPS = {
  /** Kransekage-kampen ends as if the time ran out. */
  stack: { label: '⏹ Stop spillet', confirm: 'Stop spillet nu? Tårnene tæller, som de står.' },
  /** The other games end without points. */
  abort: { label: '⏹ Afbryd spillet', confirm: 'Afbryd spillet nu? Så får ingen point.' },
  round: { label: '⏹ Afslut runden', confirm: 'Afslut runden nu? Stillingen tæller, som den står.' },
  surprise: { label: '⏭ Spring over', confirm: 'Spring overraskelsen over?' },
  shop: { label: '🛒 Luk butikken', confirm: 'Luk butikken nu? Holdene beholder det, de har købt.' },
} satisfies Record<string, StopInfo>;
