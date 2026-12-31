import '../styles/board.css';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES, SAY } from '../content/lines.ts';
import { BOARDS, type BoardCategory, type BoardDef, type BoardId, type Field } from '../content/boards.ts';
import { resultTeams, type CellResult, type CellWinners } from '../games/common.ts';
import { gameScene } from '../games/registry.ts';
import { Scene } from '../engine/scene.ts';
import type { Show } from '../engine/show.ts';
import { otherTeam } from '../engine/state.ts';
import { BTN_COLORS, type PadEvent } from '../engine/input.ts';
import { el, esc, formatPoints, pick } from '../engine/util.ts';
import type { SceneHostInfo } from '../remote/protocol.ts';
import type { FieldLook } from '../ui/curtain.ts';
import type { Who } from '../ui/faces.ts';
import { KURVE_TEKST } from '../content/spil/kurve.ts';
import { STOPS } from '../remote/protocol.ts';
import { dueSurprise, spendSurprise } from './surprises/index.ts';
import type { Home, Surprise } from './surprises/surprise.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Shared logic for the two boards (round 1: hall/board.ts, round 2: act3.ts):
//  turns, the cursor, jokers, picking a field, playing the game behind it, coming
//  back with a result, the hidden DOBBELT OP field, the surprises between the
//  turns and ending the round. The subclasses only do the visuals.
//
//  A game replaces the board on screen, so what it was started from is saved
//  ("pending"): when the board comes back – also after a reload – it carries on.
// ─────────────────────────────────────────────────────────────────────────────

export interface Cell {
  c: number;
  r: number;
  key: string;
  field: Field;
  cat: BoardCategory;
  /** Points for this field (already doubled on the DOBBELT OP field). */
  value: number;
  double: boolean;
}

/** The field a game was started from. */
export interface Pending {
  key: string;
  team: TeamId;
  joker?: boolean;
}

/** Give a joker to a team that is far behind. Returns the team (or null). */
export async function catchUpJoker(scene: Scene, show: Show): Promise<TeamId | null> {
  const t = show.state.trailing(CONFIG.fairness.jokerWhenBehindBy);
  if (!t) return null;
  show.state.teams[t].jokers++;
  show.state.save();
  show.hud.pulse(t);
  show.audio.play('sparkle');
  await scene.say(SAY.joker(CONFIG.teams[t].name));
  return t;
}

export type BoardPhase = 'intro' | 'board' | 'opening' | 'closing' | 'surprise' | 'away' | 'outro' | 'done';

export abstract class BoardScene extends Scene {
  override resumes = true;
  protected phase: BoardPhase = 'intro';
  protected used: Record<string, CellResult> = {};
  protected turn: TeamId = 'kids';
  protected cur = { c: 0, r: 0 };
  protected doubleKey = '';
  /** The team whose turn it is has put its joker on the table for the next field. */
  protected joker = false;
  private nav = { dx: 0, dy: 0, t: 0 };
  /** The controller that's steering (−1 = the keyboard), and for how long it has been still. */
  private hand: { pad: number | null; still: number } = { pad: null, still: 0 };
  private endArmed = 0;
  /** Something unexpected is going on (scenes/surprises/). */
  private surprise: Surprise | null = null;
  private skipArmed = 0;
  /** The round's goodbye isn't over yet. */
  private ending = false;
  /** The facts the banner was made from. */
  private said = '';

  constructor(
    show: Show,
    protected def: BoardDef,
  ) {
    super(show);
  }

  // ── visuals (implemented by the boards) ──
  /** A new turn started, or the joker was put down or taken back (update banners, cursor …). */
  protected abstract onTurn(): void;
  /** The chosen field opens (zoom in, cube flies …) until it fills the screen. */
  protected abstract openCell(cell: Cell): Promise<void>;
  /** The game is over: out of the field again. `result` is undefined if it had no winner. */
  protected abstract closeCell(cell: Cell, result: CellResult | undefined): Promise<void>;
  /** All fields are played (or the host ended the round). */
  protected abstract outro(): Promise<void>;
  /** A field has been played and is back on the board (in round 2 something new is installed then). */
  protected async afterCell(_cell: Cell): Promise<void> {}
  /** What the surprises may use of the board. */
  protected abstract home(): Home;
  /** Skip Kurt's "your turn" line once (he is busy announcing something else). */
  protected quietTurn = false;

  // ── state ──
  protected k(name: string): string {
    return `${this.def.id}.${name}`;
  }

  protected loadState(): void {
    const st = this.show.state;
    this.used = { ...st.get<Record<string, CellResult>>(this.k('used'), {}) };
    // a show saved before the board changed size: forget fields that are gone
    for (const key of Object.keys(this.used)) if (!this.onBoard(key)) delete this.used[key];
    this.turn = st.get<TeamId>(this.k('turn'), this.firstTeam());
    this.doubleKey = st.get<string>(this.k('double'), '');
    if (!this.onBoard(this.doubleKey)) {
      this.doubleKey = this.pickDouble();
      st.set(this.k('double'), this.doubleKey);
    }
  }

  /** The host went on in the show from the middle of a game on another board: the joker they had put on it comes along to this one. */
  private bringJokers(): void {
    const { state } = this.show;
    for (const id of Object.keys(BOARDS)) {
      if (id === this.def.id) continue;
      const p = state.get<Pending | null>(`${id}.pending`, null);
      if (!p) continue;
      state.set(`${id}.pending`, null);
      const res = state.get<Record<string, CellResult>>(`${id}.used`, {})[p.key] ?? 'none';
      if (p.joker && res === 'none') state.teams[p.team].jokers++;
    }
    state.save();
  }

  /** The game we come back from, if any (it is forgotten at once). */
  protected takePending(): Pending | null {
    this.bringJokers();
    const p = this.show.state.get<Pending | null>(this.k('pending'), null);
    if (!p) return null;
    this.show.state.set(this.k('pending'), null);
    if (!this.onBoard(p.key)) return null;
    const [c, r] = p.key.split('-').map(Number);
    this.cur = { c, r };
    this.turn = p.team;
    // (at once: with a surprise in between it takes a minute until the next turn begins, and if somebody reloads the page …)
    this.show.state.set(this.k('turn'), this.used[p.key] ? otherTeam(p.team) : p.team);
    // no result, or the host stopped it: nobody loses a joker on that
    if (p.joker && (this.used[p.key] ?? 'none') === 'none') {
      this.show.state.teams[p.team].jokers++;
      this.show.state.save();
      this.show.hud.toast(`🃏 <b>${esc(CONFIG.teams[p.team].name)}</b> får deres joker igen`, 2600, 'joker');
    }
    return p;
  }

  /** Coming back from a game: out of the field, show who won it, next turn. */
  protected async backFromGame(p: Pending): Promise<void> {
    this.phase = 'closing';
    const cell = this.cellOf(p.key);
    const res = this.used[p.key];
    await this.closeCell(cell, res);
    if (res) {
      this.show.plan.field(this.def.id);
      await this.afterCell(cell);
      await this.surpriseThem();
      this.endTurn();
    } else {
      this.show.hud.toast('Spillet blev ikke færdigt – feltet er stadig åbent', 3000);
      this.startTurn();
    }
  }

  /** Those who won this field. (Nobody, if it was saved before we remembered that.) */
  protected winnersOf(key: string): Who[] {
    const won = this.show.state.get<Record<string, CellWinners>>(this.k('who'), {})[key] ?? {};
    return resultTeams(this.used[key] ?? 'none').flatMap((team) => (won[team] ?? []).map((index) => ({ team, index })));
  }

  private get played(): number {
    return Object.keys(this.used).length;
  }
  /** A surprise is about to come: whatever Kurt is saying must be finished first. */
  protected get surpriseNext(): boolean {
    return !this.over && dueSurprise(this.show, this.def.id, this.played, this.limit / (this.cols * this.rows)) !== null;
  }

  /** `?surprise=…` in the address: play it as soon as the board is there. */
  protected get testing(): boolean {
    return new URLSearchParams(location.search).has('surprise');
  }

  /** Between two turns: is it time for something unexpected? */
  protected async surpriseThem(): Promise<void> {
    if (this.over) return;
    const plan = dueSurprise(this.show, this.def.id, this.played, this.limit / (this.cols * this.rows));
    if (!plan) return;
    spendSurprise(this.show, this.def.id, plan.id, this.played);
    this.phase = 'surprise';
    this.quietTurn = false;
    const s = (this.surprise = plan.make(this.show, this.home()));
    await s.play(this.root);
    this.surprise = null;
  }

  /** True the first time the round is shown (not after a reload or a game). */
  protected get fresh(): boolean {
    return !this.show.state.get<boolean>(this.k('intro'), false);
  }

  protected markIntroDone(): void {
    this.show.state.set(this.k('intro'), true);
  }

  private pickDouble(): string {
    const keys: string[] = [];
    this.def.categories.forEach((cat, c) => cat.fields.forEach((_f, r) => r >= 1 && keys.push(`${c}-${r}`)));
    return pick(keys);
  }

  protected cell(c: number, r: number): Cell {
    const cat = this.def.categories[c];
    const key = `${c}-${r}`;
    const double = key === this.doubleKey;
    const base = this.def.values[r];
    return { c, r, key, cat, field: cat.fields[r], value: double ? base * 2 : base, double };
  }

  /** Is `key` ("c-r") a field on this board? */
  private onBoard(key: string): boolean {
    const [c, r] = key.split('-').map(Number);
    return c >= 0 && c < this.cols && r >= 0 && r < this.rows;
  }

  protected cellOf(key: string): Cell {
    const [c, r] = key.split('-').map(Number);
    return this.cell(c, r);
  }

  protected get cols(): number {
    return this.def.categories.length;
  }

  protected get rows(): number {
    return this.def.values.length;
  }

  protected get allUsed(): boolean {
    for (let c = 0; c < this.cols; c++) for (let r = 0; r < this.rows; r++) if (!this.used[`${c}-${r}`]) return false;
    return true;
  }

  /** The host may have made the round shorter (see timeplan.ts). */
  private get limit(): number {
    return this.show.plan.limit(this.def.id);
  }
  /** The round is over: every field has been played, or as many as there's time for. */
  protected get over(): boolean {
    return this.allUsed || this.played >= this.limit;
  }

  /** The team that is behind starts (the kids if it's a tie). */
  protected firstTeam(): TeamId {
    const t = this.show.state.teams;
    return t.adults.score < t.kids.score ? 'adults' : 'kids';
  }

  // ── turns ──
  protected startTurn(): void {
    if (this.over) {
      this.finishRound();
      return;
    }
    this.calm = 0.9;
    this.show.plan.turn();
    this.phase = 'board';
    this.joker = false;
    this.hand = { pad: null, still: 0 };
    this.show.state.set(this.k('turn'), this.turn);
    if (this.used[`${this.cur.c}-${this.cur.r}`]) {
      outer: for (let r = 0; r < this.rows; r++)
        for (let c = 0; c < this.cols; c++)
          if (!this.used[`${c}-${r}`]) {
            this.cur = { c, r };
            break outer;
          }
    }
    this.onTurn();
    this.show.audio.play('join');
    this.show.hud.pulse(this.turn);
    if (this.quietTurn) this.quietTurn = false;
    else {
      const { state } = this.show;
      const kids = this.turn === 'kids';
      const left = this.limit - this.played;
      const line =
        left === 1
          ? kids ? LINES.lastFieldKids : LINES.lastFieldAdults
          : left === 3 && state.firstTime(this.k('tre'))
            ? LINES.threeFields
            : kids
              ? state.oneOf('turn-kids', [LINES.turnKids, LINES.turnKids2, LINES.turnKids3, LINES.turnKids4, LINES.turnKids5])
              : state.oneOf('turn-adults', [LINES.turnAdults, LINES.turnAdults2, LINES.turnAdults3, LINES.turnAdults4, LINES.turnAdults5]);
      void this.run(() => this.say(line, { bubble: false }));
    }
  }

  /** "Karla vælger med ✛ og A": only one of them does. */
  protected asks(): string {
    const { state, input } = this.show;
    return `<span>🎮 ${esc(state.chooser(this.turn).name)} vælger med ✛ og
      <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(input.label(this.turn, 'A'))}</span></span>`;
  }

  /** The other team's turn. (Who holds the controllers is decided when a game starts.) */
  protected endTurn(): void {
    this.turn = otherTeam(this.turn);
    this.startTurn();
  }

  protected finishRound(): void {
    if (this.phase === 'outro' || this.phase === 'done') return;
    this.phase = 'outro';
    this.show.kurt.skip();
    // (`scripting` can't be trusted here: the script that ended the round says that it's over, and then this one is only at its beginning)
    this.ending = true;
    void this.run(() => this.outro()).finally(() => (this.ending = false));
  }

  /** Move the cursor to the nearest free field in a direction. */
  protected move(dx: number, dy: number): boolean {
    let best: { c: number; r: number } | null = null;
    let bestScore = Infinity;
    for (let c = 0; c < this.cols; c++) {
      for (let r = 0; r < this.rows; r++) {
        if (this.used[`${c}-${r}`]) continue;
        const ddx = c - this.cur.c;
        const ddy = r - this.cur.r;
        if (dx && Math.sign(ddx) !== dx) continue;
        if (dy && Math.sign(ddy) !== dy) continue;
        if (!dx && !dy) continue;
        const score = dx ? Math.abs(ddx) + Math.abs(ddy) * 2.5 : Math.abs(ddy) + Math.abs(ddx) * 2.5;
        if (score < bestScore) {
          bestScore = score;
          best = { c, r };
        }
      }
    }
    if (best) {
      this.cur = best;
      this.show.audio.play('click', { pitch: 0.8 + best.r * 0.12 });
      this.show.input.rumble(this.turn, 0.15, 0.3, 60);
      return true;
    }
    this.show.audio.play('tick', { vol: 2 });
    return false;
  }

  /** Put the joker on the next field, or take it back. */
  protected toggleJoker(): void {
    if (this.phase !== 'board') return;
    if (!this.show.state.teams[this.turn].jokers) {
      this.show.audio.play('tick', { vol: 2 });
      return;
    }
    this.joker = !this.joker;
    this.show.audio.play(this.joker ? 'sparkle' : 'click');
    this.show.input.rumble(this.turn, 0.4, 0.6, 120);
    this.onTurn();
    if (this.joker && this.show.state.firstTime('joker')) void this.run(() => this.say(LINES.jokerOn, { bubble: false }));
  }

  /** What else the turn banner says: the joker (which button, or that it's on the table), and when the round is about to end. */
  protected hints(): string {
    this.said = this.facts();
    const left = this.limit - this.played;
    const few = left <= 3 || this.limit < this.cols * this.rows;
    return `${this.jokerHint()}${few ? `<span class="turn-left ${left === 1 ? 'last' : ''}">🏁 ${left === 1 ? 'Sidste felt!' : `${left} felter igen`}</span>` : ''}`;
  }
  /** What the banner says that the host can change from the phone: how long the round is, who has the controller, and whether there's a joker. */
  private facts(): string {
    const { state } = this.show;
    return `${this.limit}|${state.teams[this.turn].jokers > 0}|${state.chooser(this.turn).name}`;
  }
  private jokerHint(): string {
    if (!this.show.state.teams[this.turn].jokers) return '';
    const key = `<span class="btn-dot" style="--c:${BTN_COLORS.X}">${esc(this.show.input.label(this.turn, 'X'))}</span>`;
    return `<span class="turn-joker ${this.joker ? 'on' : ''}">🃏 ${this.joker ? 'JOKER! Dobbelt op, hvis I vinder' : `Joker: ${key}`}</span>`;
  }

  protected pick(): void {
    if (this.phase !== 'board') return;
    const cell = this.cell(this.cur.c, this.cur.r);
    if (this.used[cell.key]) return;
    this.phase = 'opening';
    this.show.kurt.skip();
    this.show.audio.play('lock');
    this.show.input.rumble(this.turn, 0.6, 0.6, 200);
    void this.run(async () => {
      if (cell.double) await this.revealDouble();
      await this.openCell(cell);
      if (!this.alive) return;
      this.phase = 'away';
      const { state } = this.show;
      state.chose(this.turn);
      const joker = this.joker && state.teams[this.turn].jokers > 0;
      if (joker) state.teams[this.turn].jokers--;
      state.set(this.k('pending'), { key: cell.key, team: this.turn, joker } satisfies Pending);
      const look: FieldLook = { color: cell.cat.color };
      this.show.playSub(
        gameScene(cell.field, { boardId: this.def.id, key: cell.key, value: cell.value, world: cell.field.world, joker: joker ? this.turn : null, look }),
        look,
      );
    });
  }

  /** The host opens a field from the phone: from here on it's as if they had chosen it themselves. */
  override openField(board: BoardId, key: string): boolean {
    if (board !== this.def.id || this.phase !== 'board' || !this.onBoard(key) || this.used[key]) return false;
    const [c, r] = key.split('-').map(Number);
    this.cur = { c, r };
    this.pick();
    return true;
  }

  /** The hidden DOBBELT OP field: a big shout before the game. */
  protected async revealDouble(): Promise<void> {
    const { value } = this.cell(this.cur.c, this.cur.r);
    const d = el('div', 'dbl-op', `<div>DOBBELT</div><div>OP!</div><p>${formatPoints(value)} POINT</p>`);
    this.root.appendChild(d);
    const a = this.show.audio;
    a.play('fanfare');
    a.play('sparkle', { delay: 0.2 });
    this.show.stage.fx.confetti(960, 420, 260, 1.2);
    await this.say(LINES.double, { bubble: false });
    d.classList.add('out');
    await this.wait(0.35);
    d.remove();
  }

  // ── per frame / input ──
  /**
   * Seconds in which no button counts. They were hammering on them a moment ago,
   * to cheer or to get on, and would pick a field without having looked at it.
   */
  private calm = 0;

  /**
   * They have two controllers, but only one of them is choosing. The other one's
   * counts too – they may have swapped – but not while the right one is in use.
   */
  private steers(pad: number): boolean {
    const { input, state } = this.show;
    if (pad !== -1 && pad !== this.hand.pad && this.hand.pad !== null && this.hand.still < 4) {
      const pads = input.padsOf(this.turn);
      const own = pads[state.players(this.turn).findIndex((m) => m.index === state.chooser(this.turn).index)] ?? pads[0];
      if (own?.index !== pad) return false;
    }
    this.hand = { pad, still: 0 };
    return true;
  }

  update(dt: number): void {
    if (this.calm > 0) this.calm -= dt;
    if (this.endArmed > 0) this.endArmed -= dt;
    if (this.skipArmed > 0) this.skipArmed -= dt;
    this.surprise?.tick(dt);
    if (this.phase !== 'board') {
      this.nav.dx = this.nav.dy = 0;
      return;
    }
    // the host has made the round shorter, or passed the controller on …
    if (this.said !== this.facts()) this.onTurn();
    // steer with stick / d-pad / keys, with auto-repeat
    this.hand.still += dt;
    let dx = 0;
    let dy = 0;
    for (const { pad, stick: s } of this.show.input.sticks(this.turn)) {
      if (Math.max(Math.abs(s.x), Math.abs(s.y)) <= 0.55 || !this.steers(pad)) continue;
      const flat = Math.abs(s.x) > Math.abs(s.y);
      dx = flat ? Math.sign(s.x) : 0;
      dy = flat ? 0 : Math.sign(s.y);
    }
    const n = this.nav;
    if (dx !== n.dx || dy !== n.dy) {
      n.dx = dx;
      n.dy = dy;
      n.t = 0.38;
      if (dx || dy) this.move(dx, dy);
    } else if (dx || dy) {
      n.t -= dt;
      if (n.t <= 0) {
        n.t = 0.17;
        this.move(dx, dy);
      }
    }
  }

  onPad(e: PadEvent): void {
    this.surprise?.press(e);
    if (this.phase !== 'board' || e.team !== this.turn || !this.steers(e.pad)) return;
    if (this.calm > 0) {
      // (still hammering: then it takes a little longer)
      this.calm = Math.max(this.calm, 0.35);
      return;
    }
    if (e.btn === 'A') this.pick();
    else if (e.btn === 'X' || e.btn === 'Y') this.toggleJoker();
  }

  hostInfo(): SceneHostInfo {
    const playing = this.phase === 'board' || this.phase === 'opening' || this.phase === 'closing';
    const waiting = this.phase === 'board';
    return {
      turn: playing ? this.turn : null,
      chooser: this.show.state.chooser(this.turn).name,
      picking: waiting ? this.def.id : null,
      canEndRound: waiting,
      stop: this.surprise ? STOPS.surprise : null,
    };
  }

  onKey(e: KeyboardEvent): boolean {
    if (this.phase !== 'board') return false;
    if (e.code === 'KeyE' && !e.repeat) {
      if (this.endArmed > 0) {
        this.endArmed = 0;
        this.finishRound();
      } else {
        this.endArmed = 2;
        this.show.hud.toast('Tryk E igen for at afslutte runden nu', 2000);
      }
      return true;
    }
    if (e.key === '+' || e.key === '-') {
      this.show.plan.nudge(e.key === '+' ? 1 : -1);
      return true;
    }
    const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dirs[e.code];
    if (!d) return false;
    this.move(d[0], d[1]);
    return true;
  }

  next(): boolean {
    switch (this.phase) {
      case 'board':
        if (this.calm <= 0) this.pick();
        return true;
      case 'outro':
        // once: what Kurt is saying; twice: on to the next part
        if (this.ending && this.skipArmed <= 0) {
          this.skipArmed = 2;
          this.show.kurt.skip();
          this.show.hud.toast('Tryk igen for at gå videre', 2000);
          return true;
        }
        this.phase = 'done';
        return false;
      case 'done':
        return false;
      case 'surprise':
        if (this.surprise?.onNext()) return true;
        // once: Kurt's line; twice: the whole thing
        if (this.skipArmed > 0) this.surprise?.skip();
        else {
          this.skipArmed = 2;
          this.show.hud.toast(KURVE_TEKST.skipHint, 2000);
        }
        this.show.kurt.skip();
        return true;
      default:
        this.skipLine();
        return true;
    }
  }

  prev(): boolean {
    // don't fall out of the round by accident – use G (menu) to jump around
    return this.phase !== 'intro' && this.phase !== 'done';
  }

  exit(): void {
    this.surprise?.end();
    this.surprise = null;
    this.show.audio.duck(false);
  }
}
