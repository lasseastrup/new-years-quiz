import '../styles/clues.css';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES, SAY } from '../content/lines.ts';
import type { Claim, EmojiPuzzle, MCQ } from '../content/questions.ts';
import { BTN_COLORS, type PadEvent } from '../engine/input.ts';
import type { Scene } from '../engine/scene.ts';
import type { Show } from '../engine/show.ts';
import { TEAM_IDS, otherTeam } from '../engine/state.ts';
import { el, esc, pick, shuffle } from '../engine/util.ts';
import type { ClueInfo } from '../remote/protocol.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The three kinds of questions that hide behind a field on the boards:
//   • McqClue   – multiple choice, only the team that picked the field answers
//   • ClaimClue – "Sandt eller AI-sludder?", both teams vote secretly
//   • EmojiClue – emoji riddle with buzzers, the host judges with R / F
//  The boards own the turn order; a clue only asks, scores and reports back.
// ─────────────────────────────────────────────────────────────────────────────

export type FaceBtn = 'A' | 'B' | 'X' | 'Y';
export const FACE_BTNS: FaceBtn[] = ['A', 'B', 'X', 'Y'];
const FACE = new Set<string>(FACE_BTNS);

export interface ClueCat {
  name: string;
  icon: string;
  color: string;
}

export interface ClueHost {
  scene: Scene;
  show: Show;
  /** Element the clue renders into (fills the 1920×1080 frame). */
  root: HTMLElement;
  /** Points for a right answer (already doubled on a DOBBELT OP field). */
  value: number;
  /** The team that picked the field. */
  team: TeamId;
  cat: ClueCat;
  double: boolean;
  /** 'full' = the 2D board (clue fills the screen); 'side' = the 3D board (cube hovers on the left). */
  layout: 'full' | 'side';
  /** Called once, the moment the result is known (before any celebration). */
  onResult(winners: TeamId[]): void;
  /** Effects hooks for the 3D board. */
  onRight?(team: TeamId): void;
  onWrong?(): void;
}

/** Image from public/img if one exists, otherwise the emoji. */
export function picture(elm: HTMLElement, id: string, emoji: string): void {
  elm.textContent = emoji;
  const img = new Image();
  img.onload = () => {
    elm.textContent = '';
    elm.style.backgroundImage = `url(${img.src})`;
  };
  img.src = `${import.meta.env.BASE_URL}img/${id}.webp`;
}

export abstract class CluePlayer {
  /** Root element of this clue's UI. */
  protected box: HTMLElement;
  protected reported = false;

  constructor(protected h: ClueHost) {
    this.box = el('div', `clue ${h.layout}`);
    this.box.style.setProperty('--cat', h.cat.color);
    h.root.appendChild(this.box);
  }

  abstract start(): void;
  update(_dt: number): void {}
  onPad(_e: PadEvent): void {}
  onKey(_e: KeyboardEvent): boolean {
    return false;
  }
  /** The host pressed "next". true = handled here; false = the clue is over. */
  abstract next(): boolean;
  /** Has the result been given out? */
  get hasResult(): boolean {
    return this.reported;
  }
  /** The question and its answer, for the host's phone. */
  abstract hostInfo(): ClueInfo;

  /** "Dyr · 300 point" (+ DOBBELT OP). */
  protected hostLabel(): string {
    return `${this.h.cat.name} · ${this.h.value} point${this.h.double ? ' · DOBBELT OP' : ''}`;
  }

  dispose(): void {
    const b = this.box;
    b.classList.add('out');
    window.setTimeout(() => b.remove(), 400);
  }

  protected get show(): Show {
    return this.h.show;
  }

  protected say(text: string, bubble = true): Promise<void> {
    return this.h.scene.say(text, { bubble });
  }

  protected run(fn: () => Promise<void>): void {
    void this.h.scene.run(fn);
  }

  /** Report the result once and pay out. */
  protected award(winners: TeamId[]): void {
    if (this.reported) return;
    this.reported = true;
    this.h.onResult(winners);
    for (const t of winners) this.show.state.addScore(t, this.h.value, this.h.cat.name);
  }

  protected tag(): string {
    const d = this.h.double ? '<b class="clue-double">DOBBELT OP!</b>' : '';
    return `<div class="clue-tag">${this.h.cat.icon} ${esc(this.h.cat.name)} · <span>${this.h.value} point</span>${d}</div>`;
  }
}

// ═════════════════════════ Multiple choice ═════════════════════════

export class McqClue extends CluePlayer {
  private phase: 'question' | 'locked' | 'reveal' = 'question';
  private q: MCQ;
  private removed = new Set<number>();
  private jokerUsed = false;
  private timerOn = false;
  private timerLen = 1;
  private left = 0;
  private lastSec = 0;
  private token = 0;
  private panel!: HTMLElement;

  constructor(h: ClueHost, pair: { kids: MCQ; adults: MCQ }) {
    super(h);
    this.q = pair[h.team];
  }

  start(): void {
    const { team: t, cat } = this.h;
    const team = CONFIG.teams[t];
    const q = this.q;
    const p = el('div', `cq-panel ${this.h.layout}`);
    p.style.setProperty('--team', team.color);
    p.style.setProperty('--cat', cat.color);
    const opt = (i: number) => {
      const btn = FACE_BTNS[i];
      return `<div class="cq-opt pos-${btn}" data-i="${i}">
        <span class="btn-dot" style="--c:${BTN_COLORS[btn]}">${esc(this.show.input.label(t, btn))}</span>
        <span class="cq-txt">${esc(q.options[i])}</span></div>`;
    };
    p.innerHTML = `
      <div class="cq-head">
        <span class="cq-cat">${cat.icon} ${esc(cat.name)}</span>
        <span class="cq-who">${team.emoji} ${esc(team.name)}s spørgsmål</span>
        <span class="cq-val">${this.h.double ? '<b>DOBBELT OP!</b> ' : ''}${this.h.value} point</span>
      </div>
      <div class="cq-q">${esc(q.q)}</div>
      <div class="cq-opts">${[0, 1, 2, 3].map(opt).join('')}</div>
      <div class="cq-foot">
        <div class="cq-timer"><div class="cq-fill"></div></div>
        <span class="cq-secs">⏳</span>
        <span class="cq-joker"></span>
      </div>`;
    this.box.appendChild(p);
    this.panel = p;
    this.updateJokerHint();
    const token = ++this.token;
    this.run(async () => {
      await this.say(q.q, false);
      if (token !== this.token || this.phase !== 'question') return;
      if (t === 'kids') await this.say(SAY.options(q.options), false);
      if (token === this.token && this.phase === 'question') this.startTimer();
    });
  }

  private startTimer(): void {
    this.timerOn = true;
    this.timerLen = CONFIG.fairness.answerSeconds + (this.h.team === 'kids' ? CONFIG.fairness.kidsExtraSeconds : 0);
    this.left = this.timerLen;
    this.lastSec = Math.ceil(this.timerLen);
    this.show.audio.play('beep');
  }

  update(dt: number): void {
    if (!this.timerOn || this.phase !== 'question') return;
    this.left = Math.max(0, this.left - dt);
    const fill = this.panel.querySelector<HTMLElement>('.cq-fill');
    const secs = this.panel.querySelector<HTMLElement>('.cq-secs');
    if (fill) fill.style.width = `${(this.left / this.timerLen) * 100}%`;
    const s = Math.ceil(this.left);
    if (secs) secs.textContent = String(s);
    if (s !== this.lastSec) {
      this.lastSec = s;
      if (s <= 5 && s > 0) this.show.audio.play('tick', { vol: 3, pitch: 0.8 });
      this.panel.classList.toggle('hurry', s <= 5);
    }
    if (this.left <= 0) this.answer(null);
  }

  private updateJokerHint(): void {
    const j = this.panel.querySelector('.cq-joker');
    if (!j) return;
    const n = this.show.state.teams[this.h.team].jokers;
    j.innerHTML =
      n > 0 && !this.jokerUsed
        ? `🃏 <span class="btn-dot small" style="--c:#5b5f7a">${esc(this.show.input.label(this.h.team, 'LB'))}</span> = joker`
        : '';
  }

  private useJoker(): void {
    const t = this.h.team;
    const st = this.show.state;
    if (this.jokerUsed || st.teams[t].jokers <= 0) {
      this.show.audio.play('error', { vol: 0.4 });
      return;
    }
    st.teams[t].jokers--;
    st.save();
    this.jokerUsed = true;
    const wrong = shuffle([0, 1, 2, 3].filter((i) => i !== this.q.correct)).slice(0, 2);
    for (const i of wrong) {
      this.removed.add(i);
      this.panel.querySelector(`[data-i="${i}"]`)?.classList.add('gone');
    }
    this.show.audio.play('sparkle');
    this.show.audio.play('swoosh-up', { pitch: 1.6, vol: 0.5 });
    this.show.hud.pulse(t);
    this.updateJokerHint();
    if (this.timerOn) this.run(() => this.say(LINES.joker, false));
  }

  private answer(btn: FaceBtn | null): void {
    if (this.phase !== 'question') return;
    const i = btn ? FACE_BTNS.indexOf(btn) : -1;
    if (i >= 0 && this.removed.has(i)) {
      this.show.audio.play('error', { vol: 0.4 });
      return;
    }
    this.phase = 'locked';
    this.timerOn = false;
    this.show.kurt.skip();
    const q = this.q;
    const t = this.h.team;
    const p = this.panel;
    const ok = i === q.correct;
    const a = this.show.audio;
    const token = ++this.token;
    if (i >= 0) {
      p.querySelector(`[data-i="${i}"]`)?.classList.add('locked');
      a.play('lock');
      this.show.input.rumble(t, 0.5, 0.5, 150);
    } else {
      a.play('error');
      p.classList.add('timeout');
    }
    this.run(async () => {
      a.play('drumroll', { vol: 0.7 });
      await this.h.scene.wait(1.7);
      p.querySelector(`[data-i="${q.correct}"]`)?.classList.add('right');
      if (!ok && i >= 0) p.querySelector(`[data-i="${i}"]`)?.classList.add('wrong');
      this.award(ok ? [t] : []);
      p.appendChild(el('div', `cq-stamp ${ok ? 'ok' : 'no'}`, ok ? `RIGTIGT! +${this.h.value}` : i >= 0 ? 'ØV – FORKERT' : 'TIDEN ER GÅET'));
      this.phase = 'reveal';
      if (ok) {
        a.play('correct');
        this.h.onRight?.(t);
        this.show.input.rumble(t, 1, 1, 400);
        this.show.stage.fx.confetti(this.h.layout === 'full' ? 960 : 700, 260, 160);
        await this.say(pick([LINES.right1, LINES.right2, LINES.right3, LINES.right4, LINES.right5, LINES.right6]), false);
      } else {
        a.play('wrong');
        this.h.onWrong?.();
        await this.say(i >= 0 ? pick([LINES.wrong1, LINES.wrong2, LINES.wrong3, LINES.wrong4]) : LINES.timeUp, false);
        if (token !== this.token) return;
        await this.say(SAY.rightAnswer(q.options[q.correct]), false);
      }
      if (token !== this.token || !q.fact) return;
      const foot = p.querySelector('.cq-foot');
      if (foot) foot.outerHTML = `<div class="cq-fact">💡 ${esc(q.fact)}</div>`;
      await this.say(q.fact, false);
    });
  }

  hostInfo(): ClueInfo {
    const q = this.q;
    const answer = `${FACE_BTNS[q.correct]}: ${q.options[q.correct]}`;
    return { kind: 'mcq', label: this.hostLabel(), team: this.h.team, question: q.q, answer, phase: this.phase, buzzed: null, out: [] };
  }

  onPad(e: PadEvent): void {
    if (e.team !== this.h.team || this.phase !== 'question') return;
    if (e.btn === 'LB') this.useJoker();
    else if (FACE.has(e.btn)) this.answer(e.btn as FaceBtn);
  }

  next(): boolean {
    if (this.h.scene.skipLine()) return true;
    return this.phase !== 'reveal';
  }

  dispose(): void {
    this.token++;
    this.panel?.classList.add('out');
    super.dispose();
  }
}

// ═════════════════════════ Sandt eller AI-sludder? ═════════════════════════

export class ClaimClue extends CluePlayer {
  private phase: 'vote' | 'reveal' = 'vote';
  private votes: Partial<Record<TeamId, boolean>> = {};

  constructor(
    h: ClueHost,
    private c: Claim,
    private first: boolean,
  ) {
    super(h);
  }

  start(): void {
    const c = this.c;
    const lbl = (b: 'A' | 'B') => esc(this.show.input.label('kids', b));
    this.box.innerHTML = `
      ${this.tag()}
      <div class="claim-card pop-in">
        <div class="claim-pic"></div>
        <div class="claim-text">${esc(c.text)}</div>
        <div class="claim-prompt">*${esc(c.prompt)}</div>
      </div>
      <div class="votes">
        ${TEAM_IDS.map((t) => `<div class="vote ${t}" style="--team:${CONFIG.teams[t].color}">
          <span class="vi">${CONFIG.teams[t].emoji}</span><span>${esc(CONFIG.teams[t].name)}</span><span class="vs">⏳ tænker …</span></div>`).join('')}
      </div>
      <div class="legend">
        <span class="btn-dot" style="--c:${BTN_COLORS.A}">${lbl('A')}</span> SANDT
        &nbsp;&nbsp;&nbsp;&nbsp;
        <span class="btn-dot" style="--c:${BTN_COLORS.B}">${lbl('B')}</span> AI-SLUDDER
      </div>`;
    picture(this.box.querySelector('.claim-pic')!, c.id, c.emoji);
    this.show.audio.play('whoosh');
    this.run(async () => {
      if (this.first) await this.say(LINES.claimHow);
      if (this.phase === 'vote') await this.say(c.text, false);
    });
  }

  hostInfo(): ClueInfo {
    const c = this.c;
    return { kind: 'claim', label: this.hostLabel(), team: null, question: c.text, answer: c.truth ? 'Sandt' : 'AI-sludder', phase: this.phase, buzzed: null, out: [] };
  }

  onPad(e: PadEvent): void {
    if (this.phase !== 'vote' || !e.team) return;
    if (e.btn !== 'A' && e.btn !== 'B') return;
    if (this.votes[e.team] !== undefined) return;
    this.votes[e.team] = e.btn === 'A';
    this.show.audio.play('lock');
    this.show.input.rumble(e.team, 0.5, 0.5, 120);
    const v = this.box.querySelector<HTMLElement>(`.vote.${e.team}`)!;
    v.classList.add('locked');
    v.querySelector('.vs')!.textContent = '🔒 har stemt!';
    if (Object.keys(this.votes).length === 2) {
      // both have voted: reveal by itself after a short breath
      this.run(async () => {
        await this.h.scene.wait(0.9);
        if (this.phase === 'vote') this.reveal();
      });
    }
  }

  private reveal(): void {
    this.phase = 'reveal';
    const c = this.c;
    this.show.kurt.skip();
    const stamp = el('div', `stamp ${c.truth}`, c.truth ? 'SANDT!' : 'AI-SLUDDER!');
    this.box.appendChild(stamp);
    this.show.audio.play('stamp');
    const winners = TEAM_IDS.filter((t) => this.votes[t] === c.truth);
    for (const t of TEAM_IDS) {
      const v = this.box.querySelector<HTMLElement>(`.vote.${t}`)!;
      const vote = this.votes[t];
      const right = vote === c.truth;
      v.classList.add(right ? 'right' : 'wrong');
      v.querySelector('.vs')!.textContent =
        vote === undefined ? '😴 stemte ikke' : `${vote ? 'Sandt' : 'Sludder'} ${right ? `✔ +${this.h.value}` : '✘'}`;
      if (right) this.show.input.rumble(t, 0.6, 0.9, 250);
    }
    this.award(winners);
    this.show.audio.play(winners.length ? 'correct' : 'wrong', { delay: 0.35 });
    if (winners.length) this.show.stage.fx.confetti(960, 400, 140);
    this.run(async () => {
      await this.h.scene.wait(1.3);
      stamp.classList.add('fade');
      const text = this.box.querySelector<HTMLElement>('.claim-text')!;
      text.className = 'claim-explain pop-in';
      text.innerHTML = `<b>${c.truth ? '✅ Sandt!' : '🤪 AI-sludder!'}</b>${esc(c.explain)}`;
      await this.say(SAY.reveal(c.truth, c.explain), false);
    });
  }

  next(): boolean {
    if (this.h.scene.skipLine()) return true;
    if (this.phase === 'vote') {
      this.reveal();
      return true;
    }
    return false;
  }
}

// ═════════════════════════ Emoji-gåden ═════════════════════════

export class EmojiClue extends CluePlayer {
  private phase: 'emojis' | 'open' | 'buzzed' | 'revealed' = 'emojis';
  private openAt = 0;
  private time = 0;
  private buzzedBy: TeamId | null = null;
  private out = new Set<TeamId>();

  constructor(
    h: ClueHost,
    private p: EmojiPuzzle,
    private first: boolean,
  ) {
    super(h);
  }

  start(): void {
    const p = this.p;
    this.box.innerHTML = `
      ${this.tag()}
      <div class="emoji-cat pop-in">${esc(p.category)}</div>
      <div class="emoji-row"></div>
      <div class="buzz-row">
        ${TEAM_IDS.map((t) => `<div class="buzzer ${t}" style="--team:${CONFIG.teams[t].color}"><span class="bt"></span><div class="fuse"></div></div>`).join('')}
      </div>
      <div class="host-hint">Vært: R = rigtigt · F = forkert · Mellemrum = vis svaret</div>`;
    for (const t of TEAM_IDS) this.setText(t, 'Vent …');
    const row = this.box.querySelector('.emoji-row')!;
    this.run(async () => {
      if (this.first) {
        await this.say(LINES.emojiHow);
        await this.say(LINES.emojiDelay);
        this.show.kurt.hide();
      }
      for (const e of p.emojis) {
        await this.h.scene.wait(0.55);
        if (this.phase !== 'emojis') return;
        row.appendChild(el('span', 'pop', e));
        this.show.audio.play('pop', { pitch: 0.9 + Math.random() * 0.4 });
      }
      await this.h.scene.wait(0.3);
      if (this.phase === 'emojis') this.openBuzzers();
    });
  }

  private setText(t: TeamId, text: string): void {
    const b = this.box.querySelector<HTMLElement>(`.buzzer.${t} .bt`);
    if (b) b.textContent = text;
  }

  private openBuzzers(): void {
    this.phase = 'open';
    this.openAt = this.time;
    this.show.audio.play('beep', { pitch: 1.3 });
    for (const t of TEAM_IDS) {
      if (this.out.has(t)) continue;
      this.box.querySelector(`.buzzer.${t}`)?.classList.add('armed');
      this.setText(t, t === 'adults' && this.out.size === 0 ? 'Gammel-hjerne-forsinkelse …' : 'TRYK NU!');
    }
  }

  update(dt: number): void {
    this.time += dt;
    if (this.phase !== 'open' || this.out.size > 0) return;
    const delay = CONFIG.fairness.adultBuzzDelaySec;
    const k = Math.min(1, (this.time - this.openAt) / delay);
    const fuse = this.box.querySelector<HTMLElement>('.buzzer.adults .fuse');
    if (fuse) fuse.style.width = `${k * 100}%`;
    if (k >= 1) this.setText('adults', 'TRYK NU!');
  }

  hostInfo(): ClueInfo {
    const p = this.p;
    return {
      kind: 'emoji',
      label: `${this.hostLabel()} · ${p.category}`,
      team: null,
      question: p.emojis.join(' '),
      answer: p.answer,
      phase: this.phase,
      buzzed: this.buzzedBy,
      out: [...this.out],
    };
  }

  onPad(e: PadEvent): void {
    if (this.phase !== 'open' || !e.team || this.out.has(e.team)) return;
    if (!FACE.has(e.btn) && e.btn !== 'LB' && e.btn !== 'RB') return;
    if (e.team === 'adults' && this.out.size === 0 && this.time - this.openAt < CONFIG.fairness.adultBuzzDelaySec) {
      const b = this.box.querySelector<HTMLElement>('.buzzer.adults')!;
      b.classList.remove('shake');
      void b.offsetWidth;
      b.classList.add('shake');
      this.show.audio.play('error', { vol: 0.3 });
      return;
    }
    this.buzzedBy = e.team;
    this.phase = 'buzzed';
    this.show.kurt.skip();
    this.show.audio.play('buzz');
    this.show.audio.duck(true);
    this.show.input.rumble(e.team, 1, 1, 400);
    this.show.hud.pulse(e.team, 'buzzed');
    this.box.querySelector(`.buzzer.${e.team}`)?.classList.add('buzzed');
    this.setText(e.team, `${CONFIG.teams[e.team].name.toUpperCase()} SVARER!`);
    const other = otherTeam(e.team);
    if (!this.out.has(other)) this.setText(other, '…');
  }

  onKey(e: KeyboardEvent): boolean {
    if (this.phase !== 'buzzed' || !this.buzzedBy) return false;
    const t = this.buzzedBy;
    if (e.code === 'KeyR') {
      this.show.audio.duck(false);
      this.show.audio.play('correct');
      this.show.stage.fx.confetti(t === 'kids' ? 560 : 1360, 650, 200);
      this.award([t]);
      this.revealAnswer();
      return true;
    }
    if (e.code === 'KeyF') {
      this.show.audio.duck(false);
      this.show.audio.play('wrong');
      this.out.add(t);
      const b = this.box.querySelector<HTMLElement>(`.buzzer.${t}`)!;
      b.classList.remove('buzzed', 'armed');
      b.classList.add('out');
      this.setText(t, '✘ Forkert');
      this.buzzedBy = null;
      if (this.out.size === 2) this.revealAnswer();
      else this.openBuzzers();
      return true;
    }
    return false;
  }

  private revealAnswer(): void {
    this.phase = 'revealed';
    this.award([]); // no-op if someone already got the points
    this.box.querySelector('.buzz-row')?.classList.add('hidden');
    this.box.querySelector('.host-hint')?.classList.add('hidden');
    this.box.appendChild(el('div', 'answer-reveal pop-in', esc(this.p.answer)));
    this.show.audio.play('tada');
  }

  next(): boolean {
    if (this.h.scene.skipLine()) return true;
    if (this.phase === 'revealed') return false;
    // The emojis are still coming in (or Kurt is between two lines of his explanation):
    // a press meant to hurry Kurt along must not give the answer away before the riddle is shown.
    if (this.phase === 'emojis') return true;
    this.show.audio.duck(false);
    this.revealAnswer();
    return true;
  }

  dispose(): void {
    this.show.audio.duck(false);
    super.dispose();
  }
}
