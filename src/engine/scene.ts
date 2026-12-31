import type * as THREE from 'three';
import { Timeline } from './tween.ts';
import { el } from './util.ts';
import type { TeamId } from '../config.ts';
import type { BoardId } from '../content/boards.ts';
import type { PadEvent, Slot } from './input.ts';
import type { StageMode } from './stage.ts';
import type { Show } from './show.ts';
import type { World3D } from './world.ts';
import type { SayOpts } from '../ui/kurt.ts';
import type { HostPhoto } from '../magi/photos.ts';
import type { CurveId, LookId, PhotoUse, SceneHostInfo } from '../remote/protocol.ts';

/** Thrown inside scene scripts when the host has already moved on. */
const DEAD = Symbol('scene-dead');

/**
 * A scene is one part of the show (a slide sequence, a quiz round, a game …).
 * The host presses "next"; a scene returns true from next() while it still
 * has internal steps left, and false when the show should move on.
 */
export abstract class Scene {
  readonly root: HTMLElement;
  readonly tl = new Timeline();
  /** What the WebGL layer should show behind this scene. */
  mode: StageMode = 'off';
  /** Escalation level 0–5, used for HUD styling and the "how wild are we" meter. */
  level = 0;
  /** Keep the KAOS upgrades of round 2 running in the 3D world (cleared on every other scene). */
  keepSpectacle = false;
  /** Show the scoreboard during this scene. */
  showScores = true;
  /** It can be started again in the middle of the evening without anything being lost (a board). */
  resumes = false;
  /** The show leaves it only for a moment, to play a game just for fun, and comes back: nothing that's needed then may be forgotten. */
  backSoon = false;
  /** Seconds since the scene started (scene time). */
  time = 0;

  constructor(protected show: Show) {
    this.root = el('div', 'scene-root');
  }

  /** Called after the root has been added to the DOM. */
  enter(): void {}
  /** Clean up. The root element and 3D content are removed automatically. */
  exit(): void {}
  update(_dt: number): void {}
  next(): boolean {
    return false;
  }
  prev(): boolean {
    return false;
  }
  onPad(_e: PadEvent): void {}
  /** Who plays with a team's first or second controller right now – only while they can't do without it. */
  playerOf(_team: TeamId, _slot: Slot): string | null {
    return null;
  }
  /** Host keys that a scene may use itself. Return true if it was one of them. */
  onKey(_e: KeyboardEvent): boolean {
    return false;
  }
  /** What the host's phone shows for this scene: whose turn it is, how long there is left … */
  hostInfo(): SceneHostInfo | null {
    return null;
  }
  /** Nothing can wait right now (fireworks to music): what the phone conjures up mustn't stop the show. */
  get urgent(): boolean {
    return false;
  }
  /** A picture from the host's phone. True = the scene itself has a place for it. */
  onPhoto(_photo: HostPhoto, _as: PhotoUse): boolean {
    return false;
  }

  /** Another computer is to draw the picture (magi/looks.ts). True = the scene does it itself; otherwise the finished picture is changed. */
  wear(_look: LookId, _atOnce?: boolean): boolean {
    return false;
  }
  /** The phone's buttons for the break: round two in so many minutes (null = never mind), or it's over now. */
  dessert(_what: number | null | 'over'): void {}
  /** The phone opens a field on the board they're choosing from. False = nobody is choosing there right now. */
  openField(_board: BoardId, _key: string): boolean {
    return false;
  }
  /** The phone throws a curveball (only the games can catch them). */
  throwCurve(_id: CurveId | 'any'): void {}
  /** The scene has a Kurt of its own in the picture right now (not show.kurt3d): then he's the one who says what the phone wants said. */
  get hasKurt(): boolean {
    return false;
  }
  /** Kurt has something to say about what the phone has done. True = the scene lets him say it; otherwise he pops up in a corner. */
  letKurtSay(_line: string): boolean {
    return false;
  }

  // ── helpers ──
  get world(): World3D {
    return this.show.stage.world;
  }
  wait(seconds: number): Promise<void> {
    return this.tl.wait(seconds);
  }

  /** True while a scripted sequence (run()) is playing. */
  protected scripting = false;

  /**
   * Run an async script (Kurt talking, animations …). If the host skips to
   * another scene the script silently stops at its next say()/wait().
   */
  run(fn: () => Promise<void>): Promise<void> {
    this.scripting = true;
    return fn()
      .catch((e) => {
        if (e === DEAD) return;
        console.error(e);
        if (this.alive) this.show.scriptBroke();
      })
      .finally(() => {
        if (this.alive) this.scripting = false;
      });
  }

  /** Kurt says a line; throws (stopping the script) if the scene is gone. */
  say(text: string, o?: SayOpts): Promise<void> {
    const said = this.speak(text, o);
    // (nobody waits for a line that's said beside the script, if the scene goes in the meantime: that's no error)
    said.catch((e) => {
      if (e !== DEAD) console.error(e);
    });
    return said;
  }
  private async speak(text: string, o?: SayOpts): Promise<void> {
    if (!this.alive) throw DEAD;
    await this.show.kurt.say(text, o);
    if (!this.alive) throw DEAD;
  }

  /** Default "next" while a script is running: skip Kurt's current line. */
  skipLine(): boolean {
    if (!this.scripting) return false;
    this.show.kurt.skip();
    return true;
  }
  /** Is this scene still the active one? Use after awaits. */
  get alive(): boolean {
    return this.tl.isAlive;
  }
  add3D(obj: THREE.Object3D): void {
    this.world.content.add(obj);
  }
  /** Shorthand to append HTML to the scene root. */
  html(cls: string, inner = ''): HTMLDivElement {
    const d = el('div', cls, inner);
    this.root.appendChild(d);
    return d;
  }

  /** @internal driven by Show */
  _tick(dt: number): void {
    this.time += dt;
    this.tl.update(dt);
    this.update(dt);
  }
}

export interface SceneDef {
  id: string;
  title: string;
  /** How long it usually lasts, in seconds (for the time plan, see timeplan.ts). A round: its beginning and end, without the fields. */
  secs?: number;
  /** A round: from one field to the next. */
  fieldSecs?: number;
  create: (show: Show) => Scene;
}
