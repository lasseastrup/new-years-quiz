import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import type { RaceWorld } from './race-track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What there is in Racerløbet: the numbers one can turn, the things from the
//  presents, everything that can happen to somebody, and what's known about a
//  kart. What it all does to each other is in race-sim.ts.
// ─────────────────────────────────────────────────────────────────────────────

/** Metres per second, without help and hindrance. */
export const TOP = 18.4;
export const GRAVITY = 24;
export const TURN = 2.25;
/**
 * Help that nobody notices, on top of `CONFIG.fairness`. People steer late and
 * too much, and weave from one barrier to the other; and some never find out
 * what B is for. (Tried out on a few thousand races with clumsy drivers.)
 */
export const HELP = {
  /** Everybody's wheel is held a little: let go of the stick, and the vehicle slowly straightens up along the road. */
  hand: 0.22,
  /** … a little more while it slides, … */
  drift: 0.3,
  /** … and more for whoever keeps hitting the barrier: this much per bump, at most this much, and so fast forgotten (per second). */
  bump: 0.25,
  most: 0.65,
  forget: 0.006,
  /** … and the verge doesn't brake them any more: so much of their speed is left there (0.66 for the others). */
  verge: 1,
  /** Speed for whoever hasn't had a turbo from a drift for a long time. */
  tame: 0.08,
  /** The catch-up goes on growing when somebody is really far behind: up to this many times as much on top. */
  far: 1,
} as const;
/** How long a drift takes to reach blue, orange and pink sparks, and the turbo each gives. */
export const DRIFT_AT = [0.6, 1.45, 2.5] as const;
export const DRIFT_BOOST = [0.55, 1.0, 1.6] as const;
/** The string of lights: how close, how long until it slings, and when it breaks. */
export const LINK = { near: 11, secs: 3, far: 17, rest: 9 } as const;
export const GIANT_SECS = 8;
/** The home stretch: where the front one of each team starts to sprint, where it's in full swing (metres before the goal), and how much faster it gets. */
export const SPURT = { from: 480, full: 360, more: 0.3 } as const;
/** The job after the finish: seconds between two shots, and between two turbos for the partner. */
export const JOB = { load: 1.15, turbo: 5.5, reach: 2.7, fall: 0.62 } as const;

export type Item = 'prop' | 'bonbon' | 'raket' | 'stjerne' | 'floede' | 'skjold' | 'bombe';
export const ITEMS: readonly Item[] = ['prop', 'bonbon', 'raket', 'stjerne', 'floede', 'skjold', 'bombe'];
/** How often each thing turns up: for the one in front, and for the last one. */
export const CHANCE: Record<Item, [first: number, last: number]> = {
  prop: [1.6, 2],
  bonbon: [2.4, 0.4],
  raket: [0.5, 2.6],
  stjerne: [0, 1.9],
  floede: [1, 1.3],
  skjold: [2.2, 0.5],
  bombe: [0.4, 1.7],
};

/** What hit somebody. */
export type Blow = 'prop' | 'bonbon' | 'bombe' | 'stjerne' | 'kaede' | 'flad' | 'arm' | 'sne' | 'skud' | 'tramp' | 'viggo';
/** Where a turbo came from. */
export type Push = 'drift' | 'pad' | 'raket' | 'kaede' | 'start' | 'ramp' | 'slik' | 'makker' | 'pop' | 'kanon' | 'fald';

/** Through the air along an arc of its own, not along the road. */
export interface Flight {
  why: 'kanon' | 'melt' | 'pop';
  t: number;
  secs: number;
  /** Seconds it waits before it takes off (in the bottle). */
  hold: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  high: number;
  /** A curve that bends (out of the bottle, and down along the road): what it bends towards. */
  via: [THREE.Vector3, THREE.Vector3] | null;
  d0: number;
  d1: number;
  lat1: number;
}

/** What somebody who has finished flies around with. */
export interface Job {
  /** The one it's aiming at. */
  target: Kart | null;
  /** Where the ring lies: metres ahead of the target, and across the road. */
  ahead: number;
  lat: number;
  load: number;
  turbo: number;
  pos: THREE.Vector3;
  yaw: number;
}

export type RaceEvent =
  | { t: 'hop' | 'drift' | 'jump' | 'trick' | 'sweet' | 'dodge' | 'spurt' | 'job' | 'block' | 'loaded' | 'jelly' | 'wet' | 'unstick'; k: Kart }
  | { t: 'tier'; k: Kart; n: number }
  | { t: 'boost'; k: Kart; why: Push; secs: number }
  | { t: 'land'; k: Kart; v: number }
  | { t: 'wall'; k: Kart; v: number; side: number }
  | { t: 'bump'; a: Kart; b: Kart; v: number }
  | { t: 'gift'; k: Kart; row: number; i: number }
  | { t: 'pass'; from: Kart; to: Kart; item: Item }
  | { t: 'item'; k: Kart; item: Item }
  | { t: 'use'; k: Kart; item: Item; at?: Cork | Trap | Bomb }
  | { t: 'cream'; from: Kart; to: Kart }
  | { t: 'gone'; what: 'cork' | 'trap'; id: number; hit: boolean }
  | { t: 'bang'; bomb: Bomb }
  | { t: 'hit'; k: Kart; how: Blow; by: Kart | null }
  | { t: 'link'; team: TeamId }
  | { t: 'sling'; team: TeamId; rear: Kart; front: Kart }
  | { t: 'snap'; team: TeamId; who: Kart | null }
  | { t: 'giant'; team: TeamId; phase: 'call' | 'ride' | 'pop' }
  | { t: 'stomp'; team: TeamId; k: Kart }
  | { t: 'lap'; k: Kart; lap: number }
  | { t: 'world'; lap: number }
  | { t: 'strike'; dist: number; lat: number; secs: number }
  | { t: 'ball'; ball: Ball }
  | { t: 'burst'; ball: Ball }
  | { t: 'shoot'; k: Kart; shot: JobShot }
  | { t: 'splash'; shot: JobShot; hit: boolean }
  | { t: 'finish'; k: Kart; place: number }
  | { t: 'win'; team: TeamId; gap: number; late: boolean };

export interface Cork {
  id: number;
  dist: number;
  lat: number;
  v: number;
  by: Kart;
  target: Kart | null;
  life: number;
}
export interface Trap {
  id: number;
  dist: number;
  lat: number;
  by: Kart;
  t: number;
}
export interface Bomb {
  id: number;
  from: THREE.Vector3;
  dist: number;
  lat: number;
  t: number;
  by: Kart;
}
/** Something on the road that stays for a while. */
export interface Puddle {
  id: number;
  dist: number;
  lat: number;
  r: number;
  life: number;
  what: 'gele' | 'vand';
}
/** The giant snowball. */
export interface Ball {
  id: number;
  dist: number;
  lat: number;
  v: number;
  r: number;
  life: number;
}
export interface JobShot {
  id: number;
  from: THREE.Vector3;
  dist: number;
  lat: number;
  t: number;
  by: Kart;
}

export const BOMB_FALL = 1.35;

export class Kart {
  readonly index: number;
  readonly team: TeamId;
  readonly slot: 0 | 1;
  /** Whoever drives puts this in: the stick (x to the right, y downwards) and the buttons held. */
  readonly stick = { x: 0, y: 0 };
  a = false;
  b = false;
  private wasA = false;
  private wasB = false;

  // ── where it is ──
  dist = 0;
  lat = 0;
  rel = 0;
  y = 0;
  /** Seconds in the air (0 = on the road), and how fast it rises. */
  air = 0;
  vy = 0;
  v = 0;
  side = 0;
  steer = 0;
  /** In the world, for the picture. */
  readonly pos = new THREE.Vector3();
  yaw = 0;
  /** The height of the road under it. */
  floor = 0;

  // ── what it's doing ──
  drift = 0;
  charge = 0;
  tier = 0;
  boost = 0;
  kick = 1;
  /** Seconds left of … */
  spin = 0;
  flat = 0;
  rolled = 0;
  safe = 0;
  star = 0;
  shield = 0;
  cream = 0;
  tangled = 0;
  slip = 0;
  /** A jump from a ramp, and whether something was done with it. */
  leap = false;
  trick = false;
  waiting = false;
  offRoad = false;
  fly: Flight | null = null;

  // ── what it has ──
  item: Item | null = null;
  ammo = 0;
  /** Seconds until the present has been unwrapped. */
  unwrap = 0;
  /** A thing on its way from the partner. */
  mail = 0;
  next: Item | null = null;

  // ── how it's going ──
  lap = -1;
  place = 1;
  finished = 0;
  job: Job | null = null;
  still = 0;
  bumpT = 0;
  wallT = 0;
  jellyT = 0;
  /** How much tighter than usual somebody holds on to its wheel. */
  aid = 0;
  /** Seconds since its last turbo from a drift. */
  tame = 0;
  /** How hard it sprints for home (0 … 1), and whether it has been told so. */
  spurt = 0;
  spurted = false;
  hits = 0;
  /** How long it has been at the back (for whoever comments). */
  best = 0;

  constructor(index: number) {
    this.index = index;
    this.team = index % 2 ? 'adults' : 'kids';
    this.slot = index < 2 ? 0 : 1;
  }

  get racing(): boolean {
    return this.finished === 0;
  }
  /** Somebody drives it right now. */
  get free(): boolean {
    return this.spin <= 0 && this.flat <= 0 && this.rolled <= 0 && !this.fly;
  }
  /** Nothing can happen to it. */
  get untouchable(): boolean {
    return this.safe > 0 || this.star > 0 || !!this.fly || this.finished > 0;
  }
  /** Was a button pressed since the last time somebody asked? */
  pressed(): { a: boolean; b: boolean } {
    const out = { a: this.a && !this.wasA, b: this.b && !this.wasB };
    this.wasA = this.a;
    this.wasB = this.b;
    return out;
  }
}

export interface Giant {
  phase: 'call' | 'ride';
  t: number;
  /** The one it drives as, and the one that came flying. */
  lead: Kart;
  rider: Kart;
  stomp: number;
}

export interface Link {
  on: boolean;
  /** 0–1: how many of the bulbs are lit. */
  k: number;
  near: number;
  rest: number;
}

export interface RaceOpts {
  world: RaceWorld;
  laps: number;
  perTeam: 1 | 2;
  /** Seconds from the call until whoever lives here hits the road. */
  strikeSecs: number;
  tell: (e: RaceEvent) => void;
  random?: () => number;
}

export const otherSide = (t: TeamId): TeamId => (t === 'kids' ? 'adults' : 'kids');
export const SIDES: readonly TeamId[] = ['kids', 'adults'];

/** Where the presents of a row stand, half a pad's width, and half the bottle's. */
export const GIFT_LATS = [-5.2, -2.6, 0, 2.6, 5.2] as const;
export const PAD_HALF = 2.4;
export const BOTTLE_HALF = 2.05;
