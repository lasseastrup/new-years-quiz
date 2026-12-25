import { CONFIG, type TeamId } from '../../config.ts';
import type { PadEvent } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { Timeline } from '../../engine/tween.ts';
import { el, ease, formatPoints } from '../../engine/util.ts';
import type { SayOpts } from '../../ui/kurt.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A surprise between two turns on a board: something goes wrong, somebody
//  calls, the power goes … It has a clock of its own, so the host can end it at
//  any moment, and whatever goes wrong inside it, the evening goes on.
// ─────────────────────────────────────────────────────────────────────────────

/** What a board lends to a surprise. */
export interface Home {
  /** Take the board off the screen (the surprise fills it), or put it back with its own music and light. */
  hide(on: boolean): void;
}

/** Thrown inside a surprise's script when it's over before the script is. */
const STOP = Symbol('surprise-over');

export abstract class Surprise<H extends Home = Home> {
  /** Its own layer, over the board (1920 × 1080). */
  readonly layer = el('div', 'surp');
  protected readonly tl = new Timeline();
  /** Seconds since it began. */
  protected time = 0;
  /** Players per team who can join in: with 2, two people sharing a controller have half each. */
  protected readonly hands: 1 | 2 = 1;
  private over = false;
  private leave: () => void = () => {};
  private readonly left = new Promise<void>((r) => (this.leave = r));

  constructor(
    protected readonly show: Show,
    protected readonly home: H,
  ) {}

  /** What happens, from beginning to end. */
  protected abstract script(): Promise<void>;
  /** Put everything back as it was. (Also called when the host ends it halfway.) */
  protected tidy(): void {}
  protected update(_dt: number): void {}
  press(_e: PadEvent): void {}
  /** The host pressed "next". True = the surprise was waiting for exactly that. */
  onNext(): boolean {
    return false;
  }

  // ── driven by the board ──

  /** Resolves when it's over, one way or the other. */
  async play(root: HTMLElement): Promise<void> {
    root.appendChild(this.layer);
    this.show.input.perTeam = this.hands;
    const script = this.script().catch((err) => {
      if (err !== STOP) console.error('Overraskelsen gik i stykker', err);
    });
    await Promise.race([script, this.left]);
    this.end();
  }

  /** The host has seen enough. */
  skip(): void {
    this.leave();
  }

  /** Stop everything and tidy up (also when the whole board goes away). */
  end(): void {
    if (this.over) return;
    this.over = true;
    this.tl.kill();
    this.show.input.perTeam = 1;
    try {
      this.tidy();
    } catch (err) {
      console.error(err);
    }
    this.layer.remove();
    this.leave();
  }

  tick(dt: number): void {
    if (this.over) return;
    this.time += dt;
    this.tl.update(dt);
    this.update(dt);
  }

  // ── for the scripts ──

  protected wait(seconds: number): Promise<void> {
    return this.tl.wait(seconds);
  }
  /** Wait until something is true, but no longer than `most` seconds. */
  protected async until(cond: () => boolean, most: number): Promise<void> {
    const end = this.time + most;
    while (!cond() && this.time < end) await this.tl.wait(0.03);
  }
  protected say(line: string, o?: SayOpts): Promise<void> {
    const said = this.utter(line, o);
    // (nobody waits for a line that's said beside the script, if the surprise is over in the meantime: that's no error)
    said.catch((e) => {
      if (e !== STOP) console.error(e);
    });
    return said;
  }
  private async utter(line: string, o?: SayOpts): Promise<void> {
    if (this.over) throw STOP;
    await this.show.kurt.say(line, o);
    if (this.over) throw STOP;
  }
  protected html(cls: string, inner = '', into: HTMLElement = this.layer): HTMLElement {
    const d = el('div', cls, inner);
    into.appendChild(d);
    return d;
  }
  protected sound(...a: Parameters<Show['audio']['play']>): void {
    this.show.audio.play(...a);
  }
  protected rumble(strong: number, weak: number, ms: number): void {
    for (const t of TEAM_IDS) this.show.input.rumble(t, strong, weak, ms);
  }
  /** Points for a team, with a big number where it happened. */
  protected award(team: TeamId, points: number, x = 960, y = 470): void {
    this.show.state.addScore(team, points);
    this.show.hud.pulse(team);
    this.pop(`+${formatPoints(points)}`, x, y, CONFIG.teams[team].color);
    this.show.stage.fx.enabled = true;
    this.show.stage.fx.confetti(x, y, 120, 1.1);
    this.sound('fanfare', { vol: 0.8 });
    this.show.input.rumble(team, 0.7, 0.9, 400);
  }
  /** A word that jumps up and flies away. */
  protected pop(text: string, x: number, y: number, color = '#ffffff', size = 120): void {
    const d = this.html('surp-pop', '');
    d.textContent = text;
    d.style.cssText = `left:${x}px;top:${y}px;color:${color};font-size:${size}px`;
    void this.tl
      .tween(1.7, (v) => {
        const up = ease.outBack(Math.min(1, v * 4));
        d.style.transform = `translate(-50%, -50%) translateY(${-v * 90}px) scale(${up})`;
        d.style.opacity = String(Math.min(1, (1 - v) * 3.5));
      }, ease.linear)
      .then(() => d.remove());
  }
  /** Is this the team that's behind? (It gets a little help now and then.) */
  protected behind(team: TeamId): boolean {
    return this.show.state.trailing(1) === team;
  }
}
