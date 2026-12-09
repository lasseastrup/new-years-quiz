import { CONFIG, type TeamId } from '../config.ts';
import { LINES, SAY } from '../content/lines.ts';
import type { BoardCategory, BoardDef, Clue } from '../content/questions.ts';
import { Scene } from '../engine/scene.ts';
import type { Show } from '../engine/show.ts';
import { otherTeam, type GameState } from '../engine/state.ts';
import type { PadEvent } from '../engine/input.ts';
import { el, pick } from '../engine/util.ts';
import { ClaimClue, EmojiClue, McqClue, type CluePlayer, type ClueHost } from './clues.ts';
import type { SceneHostInfo } from '../remote/protocol.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Shared logic for the two quiz boards (round 1 in 2D, round 2 in 3D):
//  turns, the cursor, picking a field, running the clue behind it, the hidden
//  DOBBELT OP field and ending the round. The subclasses only do the visuals.
// ─────────────────────────────────────────────────────────────────────────────

/** Who won a field. */
export type CellResult = 'kids' | 'adults' | 'both' | 'none';
export const encodeResult = (w: readonly TeamId[]): CellResult => (w.length >= 2 ? 'both' : w.length === 1 ? w[0] : 'none');
export const resultTeams = (r: CellResult): TeamId[] => (r === 'both' ? ['kids', 'adults'] : r === 'none' ? [] : [r]);

export interface Cell {
  c: number;
  r: number;
  key: string;
  clue: Clue;
  cat: BoardCategory;
  /** Points for this field (already doubled on the DOBBELT OP field). */
  value: number;
  double: boolean;
}

/** Save a field's result directly in the game state (used by games, while the board isn't running). */
export function recordCell(state: GameState, boardId: string, key: string, winners: readonly TeamId[]): void {
  const used = { ...state.get<Record<string, CellResult>>(`${boardId}.used`, {}) };
  used[key] = encodeResult(winners);
  state.set(`${boardId}.used`, used);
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

export type BoardPhase = 'intro' | 'board' | 'opening' | 'clue' | 'closing' | 'away' | 'outro' | 'done';

export abstract class BoardScene extends Scene {
  protected phase: BoardPhase = 'intro';
  protected used: Record<string, CellResult> = {};
  protected turn: TeamId = 'kids';
  protected cur = { c: 0, r: 0 };
  protected clue: CluePlayer | null = null;
  protected active: Cell | null = null;
  protected doubleKey = '';
  /** 'full' = clues fill the screen (2D); 'side' = clues leave room for a 3D cube. */
  protected abstract readonly layout: 'full' | 'side';
  private nav = { dx: 0, dy: 0, t: 0 };
  private endArmed = 0;

  constructor(
    show: Show,
    protected def: BoardDef,
  ) {
    super(show);
  }

  // ── visuals (implemented by the boards) ──
  /** Where clue UIs are mounted. */
  protected abstract clueRoot(): HTMLElement;
  /** A new turn started (update banners, cursor colour …). */
  protected abstract onTurn(): void;
  /** The chosen field opens (zoom in, cube flies …). */
  protected abstract openCell(cell: Cell): Promise<void>;
  /** Back to the board after a clue; the field shows its result. */
  protected abstract closeCell(cell: Cell, result: CellResult): Promise<void>;
  /** All fields are played (or the host ended the round). */
  protected abstract outro(): Promise<void>;
  protected onRight(_cell: Cell, _team: TeamId): void {}
  protected onWrong(_cell: Cell): void {}
  /** A field has been played and is back on the board (the boards install an upgrade here). */
  protected async afterCell(_cell: Cell): Promise<void> {}
  /** Skip Kurt's "your turn" line once (he is busy announcing something else). */
  protected quietTurn = false;
  /** Games (round 2) – the 2D board has none. */
  protected launchGame(cell: Cell): void {
    this.record(cell, []);
    void this.closeCell(cell, 'none').then(() => this.endTurn());
  }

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

  /** True the first time the round is shown (not after a reload or a game). */
  protected get fresh(): boolean {
    return !this.show.state.get<boolean>(this.k('intro'), false);
  }

  protected markIntroDone(): void {
    this.show.state.set(this.k('intro'), true);
  }

  private pickDouble(): string {
    // a quiz field if there is one (a doubled game is a lot of points) – round 2 is all games, so then a game
    const quiz: string[] = [];
    const games: string[] = [];
    this.def.categories.forEach((cat, c) =>
      cat.clues.forEach((clue, r) => {
        if (r >= 1) (clue.kind === 'game' ? games : quiz).push(`${c}-${r}`);
      }),
    );
    return pick(quiz.length ? quiz : games);
  }

  protected cell(c: number, r: number): Cell {
    const cat = this.def.categories[c];
    const key = `${c}-${r}`;
    const double = key === this.doubleKey;
    const base = this.def.values[r];
    return { c, r, key, cat, clue: cat.clues[r], value: double ? base * 2 : base, double };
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

  /** The team that is behind starts (the kids if it's a tie). */
  protected firstTeam(): TeamId {
    const t = this.show.state.teams;
    return t.adults.score < t.kids.score ? 'adults' : 'kids';
  }

  protected record(cell: Cell, winners: readonly TeamId[]): void {
    this.used[cell.key] = encodeResult(winners);
    this.show.state.set(this.k('used'), { ...this.used });
  }

  // ── turns ──
  protected startTurn(): void {
    if (this.allUsed) {
      this.finishRound();
      return;
    }
    this.phase = 'board';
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
      const line = this.turn === 'kids' ? pick([LINES.turnKids, LINES.turnKids2, LINES.turnKids3]) : pick([LINES.turnAdults, LINES.turnAdults2, LINES.turnAdults3]);
      void this.run(() => this.say(line, { bubble: false }));
    }
  }

  protected endTurn(): void {
    this.show.state.passController(this.turn);
    this.turn = otherTeam(this.turn);
    this.startTurn();
  }

  protected finishRound(): void {
    if (this.phase === 'outro' || this.phase === 'done') return;
    this.phase = 'outro';
    this.show.kurt.skip();
    void this.run(() => this.outro());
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

  protected pick(): void {
    if (this.phase !== 'board') return;
    const cell = this.cell(this.cur.c, this.cur.r);
    if (this.used[cell.key]) return;
    this.phase = 'opening';
    this.active = cell;
    this.show.kurt.skip();
    this.show.audio.play('lock');
    this.show.input.rumble(this.turn, 0.6, 0.6, 200);
    void this.run(async () => {
      await this.openCell(cell);
      if (cell.double) await this.revealDouble();
      if (cell.clue.kind === 'game') {
        this.phase = 'away';
        this.launchGame(cell);
      } else this.startClue(cell);
    });
  }

  /** The hidden DOBBELT OP field: a big shout before the clue. */
  protected async revealDouble(): Promise<void> {
    const d = el('div', 'dbl-op', `<div>DOBBELT</div><div>OP! ✨</div>`);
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

  protected startClue(cell: Cell): void {
    const host: ClueHost = {
      scene: this,
      show: this.show,
      root: this.clueRoot(),
      value: cell.value,
      team: this.turn,
      cat: cell.cat,
      double: cell.double,
      layout: this.layout,
      onResult: (w) => this.record(cell, w),
      onRight: (t) => this.onRight(cell, t),
      onWrong: () => this.onWrong(cell),
    };
    const cl = cell.clue;
    const firstOfKind = !Object.keys(this.used).some((k) => this.cellOf(k).clue.kind === cl.kind);
    if (cl.kind === 'mcq') this.clue = new McqClue(host, cl);
    else if (cl.kind === 'claim') this.clue = new ClaimClue(host, cl.claim, firstOfKind);
    else if (cl.kind === 'emoji') this.clue = new EmojiClue(host, cl.puzzle, firstOfKind);
    else return;
    this.phase = 'clue';
    this.clue.start();
  }

  protected closeClue(): void {
    const cell = this.active;
    if (!cell) return;
    if (!this.used[cell.key]) this.record(cell, []);
    this.clue?.dispose();
    this.clue = null;
    this.phase = 'closing';
    this.show.kurt.skip();
    void this.run(async () => {
      await this.closeCell(cell, this.used[cell.key]);
      this.active = null;
      await this.afterCell(cell);
      this.endTurn();
    });
  }

  // ── per frame / input ──
  update(dt: number): void {
    this.clue?.update(dt);
    if (this.endArmed > 0) this.endArmed -= dt;
    if (this.phase !== 'board') {
      this.nav.dx = this.nav.dy = 0;
      return;
    }
    // steer with stick / d-pad / keys, with auto-repeat
    const s = this.show.input.stick(this.turn);
    let dx = 0;
    let dy = 0;
    if (Math.abs(s.x) > 0.55 || Math.abs(s.y) > 0.55) {
      if (Math.abs(s.x) > Math.abs(s.y)) dx = Math.sign(s.x);
      else dy = Math.sign(s.y);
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
    if (this.phase === 'clue') this.clue?.onPad(e);
    else if (this.phase === 'board' && e.team === this.turn && e.btn === 'A') this.pick();
  }

  hostInfo(): SceneHostInfo {
    const playing = this.phase === 'board' || this.phase === 'opening' || this.phase === 'clue' || this.phase === 'closing';
    return {
      turn: playing ? this.turn : null,
      clue: this.clue?.hostInfo() ?? null,
      canEndRound: this.phase === 'board' || this.phase === 'clue',
    };
  }

  onKey(e: KeyboardEvent): boolean {
    if (e.code === 'KeyE' && !e.repeat && (this.phase === 'board' || this.phase === 'clue')) {
      if (this.endArmed > 0) {
        this.endArmed = 0;
        if (this.phase === 'clue') {
          this.clue?.dispose();
          this.clue = null;
        }
        this.finishRound();
      } else {
        this.endArmed = 2;
        this.show.hud.toast('Tryk E igen for at afslutte runden nu', 2000);
      }
      return true;
    }
    if (this.phase === 'clue') return this.clue?.onKey(e) ?? false;
    if (this.phase !== 'board') return false;
    const dirs: Record<string, [number, number]> = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] };
    const d = dirs[e.code];
    if (!d) return false;
    this.move(d[0], d[1]);
    return true;
  }

  next(): boolean {
    switch (this.phase) {
      case 'board':
        this.pick();
        return true;
      case 'clue':
        if (!this.clue || !this.clue.next()) this.closeClue();
        return true;
      case 'outro':
        if (this.skipLine()) return true;
        this.phase = 'done';
        return false;
      case 'done':
        return false;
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
    this.clue?.dispose();
    this.show.audio.duck(false);
  }
}
