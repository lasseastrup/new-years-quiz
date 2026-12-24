// ─────────────────────────────────────────────────────────────────────────────
//  What there is on the ice in BUMPERBOLD: the measurements, the numbers behind
//  the feel, and the cars, balls and goalkeepers themselves. What they do to each
//  other is in sim.ts.
// ─────────────────────────────────────────────────────────────────────────────
import type { Sim } from './sim.ts';

/** 0 = the kids (they defend the left end), 1 = the parents. */
export type Team = 0 | 1;
export type Side = -1 | 1;
export const endOf = (t: Team): Side => (t === 0 ? -1 : 1);

export const RINK = {
  /** Half the length, half the width, and the radius of the corners. */
  HL: 18,
  HW: 10.5,
  R: 4.6,
  /** Half the width of a goal, how deep it is, and how thick its posts are. */
  GOAL: 3.3,
  DEPTH: 3.3,
  POST: 0.26,
  /** The half circle in front of a goal where its own team mustn't stand still. */
  CREASE: 4.4,
} as const;

/** What a team's B button does. Everybody has a horn; the rest is bought. */
export type Gear = 'horn' | 'cannon' | 'freeze' | 'magnet';

/** What a team has bought, as far as the physics cares. */
export interface Kit {
  turbo: boolean;
  big: boolean;
  plough: boolean;
  gear: Gear[];
  snowman: boolean;
  keeper: boolean;
  kede: boolean;
  /** The OTHER team's goal is wider. */
  biggoal: boolean;
}
export const bareKit = (): Kit => ({ turbo: false, big: false, plough: false, gear: [], snowman: false, keeper: false, kede: false, biggoal: false });

/** Discreet help, per team: [kids, parents]. */
export interface Help {
  /** Top speed (1 = normal). */
  speed: readonly [number, number];
  /** How much a shot bends towards the goal (0 = not at all, 1 = almost by itself). */
  aim: readonly [number, number];
  /** The width of the goal the team defends (1 = normal). */
  goal: readonly [number, number];
}

export interface Input {
  x: number;
  z: number;
  a: boolean;
  b: boolean;
}

// ───────────────────────────── the numbers behind the feel ─────────────────────────────

export const FEEL = {
  /** Top speed, how hard the car can push itself, and how eagerly it follows the stick near the top. */
  TOP: 11.6,
  PUSH: 29,
  GRIP: 4.8,
  /** Without the stick it glides (per second). */
  GLIDE: 0.95,
  /** How fast the nose follows the stick (radians per second). The body follows later: that's the ice. */
  TURN: 13,
  /** Seconds to load a super bump, and when an overloaded one goes off by itself. */
  LOAD: 0.8,
  OVERLOAD: 1.9,
  /** Below this it's just a tap. */
  TAP: 0.24,
  /** Speed forwards after a tap / a full super bump, from a standing start. */
  NUDGE: 10.5,
  SUPER: 21,
  /** The ball after a tap / a super bump / a cannon. */
  BALL_NUDGE: 17,
  BALL_SUPER: 27,
  BALL_CANNON: 30,
  BALL_FIRE: 33,
  BALL_MAX: 36,
  /** Two partners within this many seconds set the ball on fire; after that the matches have to dry for a while. */
  COMBO: 1.5,
  RELIGHT: 7,
  /** Seconds in front of one's own goal before the parking spring goes off. */
  PARKING: 2.4,
} as const;

/** How long B takes to load again. */
export const RELOAD: Record<Gear, number> = { horn: 4.5, cannon: 3.4, freeze: 6, magnet: 5 };
/** How far it reaches. */
export const REACH = { horn: 5, freeze: 12, magnet: 7.5 } as const;
export const FROZEN = 1.2;

// ───────────────────────────── things on the ice ─────────────────────────────

export interface SimEvent {
  kind:
    | 'charge' | 'full' | 'dash' | 'touch' | 'shot' | 'bump' | 'mate' | 'wall' | 'post' | 'goal' | 'save' | 'fire' | 'doused'
    | 'horn' | 'cannon' | 'blast' | 'freeze' | 'frozen' | 'thaw' | 'magnet' | 'dropped'
    | 'parkwarn' | 'parking' | 'land' | 'burst' | 'bored' | 'crumble' | 'rebuilt' | 'asleep' | 'awake' | 'denied' | 'ballwall' | 'balldrop';
  x: number;
  z: number;
  /** How hard, 0–1 (a full super bump = 1). */
  power: number;
  car?: Car;
  other?: Car;
  ball?: Ball;
  guard?: Guard;
  /** Which way it went (walls: the way out of the wall). */
  nx?: number;
  nz?: number;
  /** Goals: who gets it, and whether it was their own mistake. */
  team?: Team;
  own?: boolean;
  /** Goals and saves: the one who did it alone may have been helped. */
  assist?: Car | null;
  /** Goals: the ball was on fire. */
  hot?: boolean;
}

export class Car {
  readonly team: Team;
  readonly slot: 0 | 1;
  /** 0 = the kids' first, 1 = the parents' first, 2 = the kids' second, 3 = the parents' second. */
  readonly index: number;
  readonly end: Side;
  x = 0;
  z = 0;
  y = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  yaw = 0;
  /** Turning by itself after a knock (radians per second). */
  spin = 0;
  r = 1.15;
  mass = 1;
  top: number = FEEL.TOP;
  loadTime: number = FEEL.LOAD;
  plough = false;
  gear: Gear = 'horn';
  readonly input: Input = { x: 0, z: 0, a: false, b: false };
  /** 0–1: how much super bump there is in the engine (−1 = not loading). */
  charge = -1;
  private held = 0;
  private wasA = false;
  private wasB = false;
  cool = 0;
  /** Seconds left of a bump on its way, and how big it is (0–1). */
  dash = 0;
  power = 0;
  /** Seconds without control. */
  stun = 0;
  frozen = 0;
  /** 0–1: B is ready at 1. */
  load = 1;
  /** Seconds left with the magnet on, and the ball it holds. */
  magnet = 0;
  carries: Ball | null = null;
  /** Seconds spent in front of its own goal. */
  park = 0;
  /** Was the throw into the air by the parking spring? (For the figure in the seat.) */
  airborne = false;

  constructor(team: Team, slot: 0 | 1) {
    this.team = team;
    this.slot = slot;
    this.index = slot * 2 + team;
    this.end = endOf(team);
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }
  /** The nose points this way. */
  get hx(): number {
    return Math.sin(this.yaw);
  }
  get hz(): number {
    return Math.cos(this.yaw);
  }
  get free(): boolean {
    return this.stun <= 0 && this.frozen <= 0 && this.y < 0.35;
  }

  /** The buttons, once per frame. Returns what was pressed or let go of. */
  buttons(dt: number, ev: SimEvent[], sim: Sim): void {
    const { a, b } = this.input;
    const pressed = a && !this.wasA;
    const freed = !a && this.wasA;
    const pressB = b && !this.wasB;
    this.wasA = a;
    this.wasB = b;
    if (!this.free) {
      this.charge = -1;
      this.held = 0;
      return;
    }
    if ((pressed || (a && this.charge < 0 && this.held === 0)) && this.cool <= 0) {
      this.charge = 0;
      this.held = 0;
      ev.push({ kind: 'charge', x: this.x, z: this.z, power: 0, car: this });
    }
    if (this.charge >= 0 && a) {
      this.held += dt;
      const was = this.charge;
      this.charge = Math.min(1, this.held / this.loadTime);
      if (this.charge === 1 && was < 1) ev.push({ kind: 'full', x: this.x, z: this.z, power: 1, car: this });
      // it can't be held back for ever: the kettle boils over
      if (this.held > this.loadTime + FEEL.OVERLOAD) sim.launch(this, 1);
    }
    if (freed && this.charge >= 0) sim.launch(this, this.held < FEEL.TAP ? 0 : this.charge);
    if (freed) this.held = 0;
    if (pressB) sim.special(this);
  }

  /** After a goal, a change, a new round. */
  put(x: number, z: number, yaw: number): void {
    this.x = x;
    this.z = z;
    this.y = this.vx = this.vz = this.vy = this.spin = 0;
    this.yaw = yaw;
    this.charge = -1;
    this.held = 0;
    this.cool = this.dash = this.power = this.stun = this.frozen = this.magnet = this.park = 0;
    this.airborne = false;
    this.drop();
  }

  drop(): void {
    if (this.carries) this.carries.holder = null;
    this.carries = null;
  }
}

export class Ball {
  /** 0 = the old year itself, 1–3 = the years before it. */
  readonly n: number;
  on = false;
  x = 0;
  z = 0;
  y = 0;
  vx = 0;
  vz = 0;
  vy = 0;
  r = 1.4;
  mass = 0.55;
  /** The years before: 1 = as it was, below = lazier. */
  life = 1;
  /** It hops by itself (a leap year). */
  leap = 0;
  /** Seconds left on fire, for which team. */
  fire = 0;
  fireTeam: Team = 0;
  /** Seconds left asleep (somebody has told it about a boring year). */
  asleep = 0;
  /** Seconds since anybody touched it. */
  alone = 0;
  /** Seconds it's been squeezed. */
  squeezed = 0;
  holder: Car | null = null;
  /** The last ones to touch it, newest first. */
  last: { car: Car; t: number; power: number }[] = [];
  /** Who set it off towards a goal (for own goals: the last from each team). */
  readonly by: [Car | null, Car | null] = [null, null];
  private hopIn = 2;

  constructor(n: number) {
    this.n = n;
  }

  get speed(): number {
    return Math.hypot(this.vx, this.vz);
  }

  put(x: number, z: number, y = 0): void {
    this.on = true;
    this.x = x;
    this.z = z;
    this.y = y;
    this.vx = this.vz = this.vy = 0;
    this.fire = this.asleep = this.alone = this.squeezed = 0;
    if (this.holder) this.holder.drop();
    this.holder = null;
    this.last = [];
    this.by[0] = this.by[1] = null;
  }

  /** Leap years can't keep still. */
  hop(dt: number): boolean {
    if (!this.leap || this.y > 0) return false;
    this.hopIn -= dt;
    if (this.hopIn > 0) return false;
    this.hopIn = 1.5 + Math.abs(Math.sin(this.x * 7.3 + this.z)) * 1.6;
    return true;
  }
}

/** Somebody who stands in a team's goal. */
export class Guard {
  readonly kind: 'snowman' | 'keeper' | 'kede';
  readonly team: Team;
  readonly end: Side;
  readonly x: number;
  z = 0;
  vz = 0;
  r: number;
  /** Seconds until it's back on its feet. */
  down = 0;
  /** The goalkeeper takes a bow after every save, the little monster needs a nap after every story: nobody's guarding. */
  tired = 0;
  /** Just did something (for the pictures). */
  act = 0;

  constructor(kind: Guard['kind'], team: Team) {
    this.kind = kind;
    this.team = team;
    this.end = endOf(team);
    this.r = kind === 'snowman' ? 0.8 : kind === 'keeper' ? 0.72 : 0.6;
    this.x = this.end * (RINK.HL - (kind === 'snowman' ? 1.7 : kind === 'keeper' ? 0.7 : 1.3));
  }
}

/** A snowball out of a cannon. */
export interface Shell {
  x: number;
  z: number;
  vx: number;
  vz: number;
  t: number;
  car: Car;
}
