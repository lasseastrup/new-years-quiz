import type { PadEvent } from '../engine/input.ts';
import { Script } from '../engine/script.ts';
import type { Show } from '../engine/show.ts';
import { clamp, el } from '../engine/util.ts';
import type { WandInfo } from '../remote/protocol.ts';
import type { SayOpts } from '../ui/kurt.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  AN ACT: something the host starts from the phone that has the whole TV to
//  itself for a while – a front page, a claw machine, a replay. The show stands
//  still behind it, and goes on from the same place when it's over.
//
//  It lives on a clock of its own (real seconds), and it can be ended at any
//  moment: by the host's "next", by the phone, or because the show moves on.
// ─────────────────────────────────────────────────────────────────────────────

export type ActButton = NonNullable<WandInfo['act']>['buttons'][number];

export abstract class Act {
  /** Its layer in front of the TV (1920 × 1080). */
  readonly layer: HTMLElement;
  /** What the phone calls it. */
  abstract readonly title: string;
  /** What the host should do or know right now. */
  note = '';
  buttons: ActButton[] = [];
  /** A slider on the phone: where it is (0–1). */
  slider: number | undefined;
  /** It takes the TV's place: snowballs, drawings and snow land on it as they do on the show. (Otherwise it's in front of all that.) */
  readonly behind: boolean = true;
  /** The show stops at once, while it's still getting ready (something has happened in the living room). */
  readonly atOnce: boolean = false;
  /** Seconds since it began. */
  protected time = 0;
  protected readonly s = new Script();
  private over = false;
  private leave: () => void = () => {};
  private readonly left = new Promise<void>((r) => (this.leave = r));

  constructor(
    protected readonly show: Show,
    readonly id: string,
  ) {
    this.layer = el('div', `act act-${id}`);
  }

  /** What takes time and can be done while the show still goes on (pictures, shaders). */
  prepare(): Promise<void> {
    return Promise.resolve();
  }
  /** What happens, from beginning to end. */
  protected abstract script(): Promise<void>;
  /** Put everything away (also when it's ended halfway). */
  protected tidy(): void {}
  protected update(_dt: number): void {}
  /** Drawn every frame, if it has a picture of its own. */
  draw(): void {}
  /** A button on the phone. */
  cmd(_name: string, _value?: number): void {}
  press(_e: PadEvent): void {}
  /** The host's "next". True = it was used for something; otherwise the act is over. */
  onNext(): boolean {
    return false;
  }
  /** "Close it, and go back to the show": the same thing, unless it has steps of its own. */
  protected onClose(): boolean {
    return this.onNext();
  }

  // ── driven by the wand ──

  /** Resolves when it's over, one way or the other. */
  async play(into: HTMLElement): Promise<void> {
    into.appendChild(this.layer);
    await Promise.race([this.s.run(() => this.script()), this.left]);
    this.end();
  }
  /** Enough! */
  skip(): void {
    this.leave();
  }
  /** The host presses "next". */
  next(): void {
    if (!this.onNext()) this.skip();
  }
  /** Enough – but nicely, if it knows how to (the second time it's just gone). */
  close(): void {
    if (!this.onClose()) this.skip();
  }
  end(): void {
    if (this.over) return;
    this.over = true;
    this.s.stop();
    try {
      this.tidy();
    } catch (err) {
      console.error(err);
    }
    this.layer.remove();
    this.leave();
  }
  get done(): boolean {
    return this.over;
  }
  tick(dt: number): void {
    if (this.over) return;
    this.time += dt;
    this.s.update(dt);
    this.update(dt);
  }

  // ── for the scripts ──

  protected html(cls: string, inner = '', into: HTMLElement = this.layer): HTMLElement {
    const d = el('div', cls, inner);
    into.appendChild(d);
    return d;
  }
  protected sound(...a: Parameters<Show['audio']['play']>): void {
    this.show.audio.play(...a);
  }
  /** Kurt says a line. It's over when he has said it (or the host doesn't want to hear the rest). */
  protected say(line: string, o: SayOpts = {}): Promise<void> {
    let said = false;
    void this.show.kurt.say(line, { over: true, look: 'none', stay: false, ...o }).then(() => (said = true));
    return this.s.pause(24, () => said);
  }
  /** How far something is between two moments of the act's clock (0–1). */
  protected between(from: number, to: number): number {
    return clamp((this.time - from) / (to - from));
  }
}
