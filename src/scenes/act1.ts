import '../styles/act1.css';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { ROUND1, ROUND2, type Claim, type EmojiPuzzle } from '../content/questions.ts';
import { Scene } from '../engine/scene.ts';
import { TEAM_IDS, otherTeam } from '../engine/state.ts';
import { BTN_COLORS, type PadEvent } from '../engine/input.ts';
import type { Show } from '../engine/show.ts';
import type { TrackName } from '../engine/audio.ts';
import { el, esc } from '../engine/util.ts';

const FACE = new Set(['A', 'B', 'X', 'Y']);

/** Shared look for the 2D acts: level 1 = colours only, level 2 = moving + music. */
function applyLook(scene: Scene, show: Show, level: 1 | 2, music: TrackName | null = null): void {
  const b = show.stage.backdrop;
  b.mat.uniforms.uEnergy.value = level === 1 ? 0.0 : 1.0;
  b.setColors('#ff4d8d', '#3ddcff', '#a66bff', '#1a0b3d');
  show.audio.setMusic(level >= 2 ? music ?? 'groove' : null);
  show.kurt.setLook('svg');
  void scene;
}

/** Image if one exists in public/img, otherwise emoji. */
function picture(elm: HTMLElement, id: string, emoji: string): void {
  elm.textContent = emoji;
  const img = new Image();
  img.onload = () => {
    elm.textContent = '';
    elm.style.backgroundImage = `url(${img.src})`;
  };
  img.src = `${import.meta.env.BASE_URL}img/${id}.webp`;
}

/** Give a joker to a team that is far behind. Returns the team (or null). */
export async function catchUpJoker(scene: Scene, show: Show): Promise<TeamId | null> {
  const t = show.state.trailing(CONFIG.fairness.jokerWhenBehindBy);
  if (!t) return null;
  show.state.teams[t].jokers++;
  show.state.save();
  show.hud.pulse(t);
  show.audio.play('sparkle');
  await scene.say(`${CONFIG.teams[t].name} er lidt bagud, så de får en joker! 🃏 Den kan fjerne to forkerte svar i kube-quizzen.`);
  return t;
}

// ───────────────────────────── Teams ─────────────────────────────

export class TeamsScene extends Scene {
  level = 1;
  mode = 'backdrop' as const;
  showScores = false;
  private step = 0;
  private cards = {} as Record<TeamId, HTMLElement>;
  private pairing: TeamId | null = null;
  private ready = new Set<TeamId>();

  enter(): void {
    applyLook(this, this.show, 1);
    const root = this.html('fun');
    root.innerHTML = `<div class="fun-title pop-in" style="top:34px;font-size:104px">MØD HOLDENE!</div>`;
    this.show.stage.fx.confetti(960, 300, 260, 1.4);
    this.show.audio.play('tada');
    for (const t of TEAM_IDS) {
      const cfg = CONFIG.teams[t];
      const c = el('div', `team-card ${t} hidden`);
      c.style.setProperty('--team', cfg.color);
      c.innerHTML = `
        <div class="tc-emoji">${cfg.emoji}</div>
        <div class="tc-name">${esc(cfg.name)}</div>
        <div class="tc-tag">${esc(cfg.tagline)}</div>
        <div class="tc-members">${cfg.members.map((m) => `<span>${esc(m)}</span>`).join('')}</div>
        <div class="tc-pad hidden"></div>`;
      root.appendChild(c);
      this.cards[t] = c;
    }
    this.run(async () => {
      await this.say(LINES.update1Done);
      await this.say(LINES.teams1);
      await this.say(LINES.teams2);
    });
  }

  next(): boolean {
    if (this.skipLine()) return true;
    this.step++;
    if (this.step === 1) this.reveal('kids', LINES.teamsKids);
    else if (this.step === 2) this.reveal('adults', LINES.teamsAdults);
    else if (this.step === 3) this.startPairing();
    else return false;
    return true;
  }

  private reveal(t: TeamId, line: string): void {
    const c = this.cards[t];
    c.classList.remove('hidden');
    c.classList.add(t === 'kids' ? 'slide-l' : 'slide-r');
    this.show.audio.play('whoosh');
    this.show.stage.fx.confetti(t === 'kids' ? 540 : 1380, 300, 90);
    this.run(() => this.say(line));
  }

  private startPairing(): void {
    this.show.input.autoBind = false;
    for (const t of TEAM_IDS) {
      const pad = this.cards[t].querySelector<HTMLElement>('.tc-pad')!;
      pad.classList.remove('hidden');
      this.setPadStatus(t);
    }
    this.pairing = 'kids';
    this.run(async () => {
      await this.say(LINES.padKids);
      if (this.pairing === 'adults' || this.ready.has('kids')) await this.say(LINES.padAdults);
    });
  }

  private setPadStatus(t: TeamId): void {
    const pad = this.cards[t].querySelector<HTMLElement>('.tc-pad')!;
    if (this.ready.has(t)) {
      const kind = this.show.input.kind(t);
      const name = { xbox: 'Xbox-controller', playstation: 'PlayStation-controller', nintendo: 'Nintendo-controller', generic: 'controller', keyboard: 'tastatur' }[kind];
      pad.className = 'tc-pad ready';
      pad.textContent = `✔ Klar! (${name})`;
    } else {
      pad.className = `tc-pad ${this.pairing === t ? 'wait' : ''}`;
      pad.innerHTML = `Tryk på <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t, 'A'))}</span>`;
    }
  }

  onPad(e: PadEvent): void {
    if (!this.pairing) return;
    let team = e.team;
    if (team === null && e.pad >= 0) {
      // an unpaired controller: give it to the team we are waiting for
      const waiting = TEAM_IDS.find((t) => !this.ready.has(t)) ?? null;
      if (!waiting) return;
      this.show.input.bind(e.pad, waiting);
      team = waiting;
    }
    if (!team) return;
    if (!this.ready.has(team)) {
      this.ready.add(team);
      this.show.audio.play('join', { pitch: team === 'kids' ? 1 : 0.8 });
      this.show.input.rumble(team, 0.8, 0.8, 300);
      this.show.stage.fx.confetti(team === 'kids' ? 540 : 1380, 700, 120);
      if (team === 'kids' && !this.ready.has('adults')) {
        this.pairing = 'adults';
        this.run(() => this.say(LINES.padAdults));
      }
      if (this.ready.size === 2) this.run(() => this.say(LINES.padDone));
    } else if (FACE.has(e.btn)) {
      this.show.audio.play('click', { pitch: 0.8 + Math.random() * 0.8 });
      this.show.input.rumble(team, 0.3, 0.3, 80);
      this.cards[team].classList.remove('shake');
      void this.cards[team].offsetWidth;
      this.cards[team].classList.add('shake');
    }
    for (const t of TEAM_IDS) this.setPadStatus(t);
  }

  exit(): void {
    this.show.input.autoBind = true;
  }
}

// ───────────────────────────── Fair play ─────────────────────────────

export class FairnessScene extends Scene {
  level = 1;
  mode = 'backdrop' as const;
  private shown = 0;
  private list!: HTMLElement;
  private rules = [
    ['🧒', `${CONFIG.teams.kids.name} får børnespørgsmål. ${CONFIG.teams.adults.name} får voksenspørgsmål.`, ''],
    ['🐢', `Når man skal være hurtigst, har ${CONFIG.teams.adults.name.toLowerCase()} "gammel-hjerne-forsinkelse".`, `Deres knap virker først efter ${String(CONFIG.fairness.adultBuzzDelaySec).replace('.', ',')} sekunder.`],
    ['⏱️', `${CONFIG.teams.kids.name} får ${CONFIG.fairness.kidsExtraSeconds} sekunder ekstra til at svare.`, ''],
    ['🃏', 'Holdet, der er bagud, får en joker.', 'Jokeren fjerner to forkerte svar.'],
    ['🎮', 'I skiftes til at holde controlleren. Alle skal være med!', ''],
    ['🤖', 'Kurt er dommer. Kurt er 100 % retfærdig.*', '*næsten'],
  ];

  enter(): void {
    applyLook(this, this.show, 1);
    const root = this.html('fun');
    root.innerHTML = `<div class="fun-title pop-in" style="top:120px;font-size:100px">KURTS FAIR-PLAY-REGLER</div>`;
    this.list = el('div', 'rules');
    root.appendChild(this.list);
    this.run(() => this.say(LINES.fair1));
  }

  next(): boolean {
    if (this.skipLine()) return true;
    if (this.shown < this.rules.length) {
      const [icon, text, small] = this.rules[this.shown++];
      const r = el('div', 'rule pop-in', `<div class="ri">${icon}</div><div>${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}</div>`);
      this.list.appendChild(r);
      this.show.audio.play('pop', { pitch: 0.8 + this.shown * 0.1 });
      if (this.shown === this.rules.length) this.run(() => this.say(LINES.fair2));
      return true;
    }
    return false;
  }
}

// ───────────────────────────── Round 1: Sandt eller AI-sludder ─────────────────────────────

type R1Phase = 'intro' | 'claim' | 'reveal' | 'outro' | 'done';

export class Round1 extends Scene {
  level = 1;
  mode = 'backdrop' as const;
  private phase: R1Phase = 'intro';
  private idx = -1;
  private votes: Partial<Record<TeamId, boolean>> = {};
  private box!: HTMLElement;
  private claims: Claim[] = ROUND1;

  enter(): void {
    applyLook(this, this.show, 1);
    this.box = this.html('fun');
    this.box.innerHTML = `<div class="fun-title pop-in" style="top:300px">RUNDE 1</div>
      <div class="fun-title pop-in" style="top:460px;font-size:96px;animation-delay:.3s">SANDT ELLER AI-SLUDDER?</div>`;
    this.show.audio.play('fanfare');
    const saved = this.show.state.get<number>('r1.idx', -1);
    this.run(async () => {
      if (saved >= 0) {
        this.showClaim(saved);
        return;
      }
      await this.say(LINES.r1intro1);
      await this.say(LINES.r1intro2);
      await this.say(LINES.r1intro3);
    });
  }

  private showClaim(i: number): void {
    this.idx = i;
    this.show.state.set('r1.idx', i);
    this.phase = 'claim';
    this.votes = {};
    if (i > 0) for (const t of TEAM_IDS) this.show.state.passController(t);
    const c = this.claims[i];
    this.box.innerHTML = `
      <div class="round-tag">RUNDE 1 · SANDT ELLER AI-SLUDDER?</div>
      <div class="claim-card pop-in">
        <div class="claim-count">Påstand ${i + 1} af ${this.claims.length}</div>
        <div class="claim-pic"></div>
        <div class="claim-text">${esc(c.text)}</div>
        <div class="claim-prompt">*${esc(c.prompt)}</div>
      </div>
      <div class="votes">
        ${TEAM_IDS.map((t) => `<div class="vote ${t}" style="--team:${CONFIG.teams[t].color}">
          <span class="vi">${CONFIG.teams[t].emoji}</span><span>${esc(CONFIG.teams[t].name)}</span><span class="vs">⏳ tænker …</span></div>`).join('')}
      </div>
      <div class="legend">
        <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label('kids', 'A'))}</span> SANDT
        &nbsp;&nbsp;&nbsp;&nbsp;
        <span class="btn-dot" style="--c:${BTN_COLORS.B}">${esc(this.show.input.label('kids', 'B'))}</span> AI-SLUDDER
      </div>`;
    picture(this.box.querySelector('.claim-pic')!, c.id, c.emoji);
    this.show.audio.play('whoosh');
    this.run(() => this.say(c.text));
  }

  onPad(e: PadEvent): void {
    if (this.phase !== 'claim' || !e.team) return;
    if (e.btn !== 'A' && e.btn !== 'B') return;
    if (this.votes[e.team] !== undefined) return;
    this.votes[e.team] = e.btn === 'A';
    this.show.audio.play('lock');
    this.show.input.rumble(e.team, 0.5, 0.5, 120);
    const v = this.box.querySelector<HTMLElement>(`.vote.${e.team}`)!;
    v.classList.add('locked');
    v.querySelector('.vs')!.textContent = '🔒 har stemt!';
    if (Object.keys(this.votes).length === 2) this.show.audio.play('tick', { pitch: 0.7 });
  }

  private reveal(): void {
    this.phase = 'reveal';
    const c = this.claims[this.idx];
    this.show.audio.stopVoice();
    const stamp = el('div', `stamp ${c.truth}`, c.truth ? 'SANDT!' : 'AI-SLUDDER!');
    this.box.appendChild(stamp);
    this.show.audio.play('stamp');
    for (const t of TEAM_IDS) {
      const v = this.box.querySelector<HTMLElement>(`.vote.${t}`)!;
      const vote = this.votes[t];
      const right = vote === c.truth;
      v.classList.add(right ? 'right' : 'wrong');
      v.querySelector('.vs')!.textContent =
        vote === undefined ? '😴 stemte ikke' : `${vote ? 'Sandt' : 'Sludder'} ${right ? '✔ +100' : '✘'}`;
      if (right) {
        this.show.state.addScore(t, 100);
        this.show.input.rumble(t, 0.6, 0.9, 250);
      }
    }
    const anyRight = TEAM_IDS.some((t) => this.votes[t] === c.truth);
    this.show.audio.play(anyRight ? 'correct' : 'wrong', { delay: 0.35 });
    if (anyRight) this.show.stage.fx.confetti(960, 400, 140);
    this.run(async () => {
      await this.wait(1.3);
      stamp.classList.add('fade');
      const text = this.box.querySelector<HTMLElement>('.claim-text')!;
      text.className = 'claim-explain pop-in';
      text.innerHTML = `<b>${c.truth ? '✅ Sandt!' : '🤪 AI-sludder!'}</b>${esc(c.explain)}`;
      await this.say(c.explain);
    });
  }

  next(): boolean {
    if (this.skipLine()) return true;
    switch (this.phase) {
      case 'intro':
        this.showClaim(0);
        return true;
      case 'claim':
        this.reveal();
        return true;
      case 'reveal':
        if (this.idx < this.claims.length - 1) this.showClaim(this.idx + 1);
        else {
          this.phase = 'outro';
          this.box.innerHTML = `<div class="fun-title pop-in" style="top:330px">GODT GÆTTET!</div>`;
          this.show.stage.fx.rain(220);
          this.run(() => this.say(LINES.r1outro));
        }
        return true;
      case 'outro':
        this.phase = 'done';
        this.show.state.set('r1.idx', -1);
        return false;
      default:
        return false;
    }
  }

  prev(): boolean {
    if (this.phase === 'reveal' || (this.phase === 'claim' && this.idx > 0)) {
      this.showClaim(this.phase === 'reveal' ? this.idx : this.idx - 1);
      return true;
    }
    return false;
  }
}

// ───────────────────────────── Round 2: Emoji-gåden ─────────────────────────────

type R2Phase = 'intro' | 'emojis' | 'open' | 'buzzed' | 'revealed' | 'outro' | 'done';

export class Round2 extends Scene {
  level = 2;
  mode = 'backdrop' as const;
  private phase: R2Phase = 'intro';
  private idx = -1;
  private box!: HTMLElement;
  private openAt = 0;
  private buzzedBy: TeamId | null = null;
  private out = new Set<TeamId>();
  private puzzles: EmojiPuzzle[] = ROUND2;
  private readonly points = 200;

  enter(): void {
    applyLook(this, this.show, 2, 'groove');
    this.box = this.html('fun');
    this.box.innerHTML = `<div class="fun-title pop-in" style="top:300px">RUNDE 2</div>
      <div class="fun-title pop-in" style="top:460px;font-size:110px;animation-delay:.3s">EMOJI-GÅDEN 🤔</div>`;
    this.show.audio.play('fanfare');
    const saved = this.show.state.get<number>('r2.idx', -1);
    this.run(async () => {
      if (saved >= 0) {
        this.showPuzzle(saved);
        return;
      }
      await this.say(LINES.r2intro1);
      await this.say(LINES.r2intro2);
      await this.say(LINES.r2intro3);
      await catchUpJoker(this, this.show);
    });
  }

  private showPuzzle(i: number): void {
    this.idx = i;
    this.show.state.set('r2.idx', i);
    this.phase = 'emojis';
    this.buzzedBy = null;
    this.out.clear();
    if (i > 0) for (const t of TEAM_IDS) this.show.state.passController(t);
    const p = this.puzzles[i];
    this.box.innerHTML = `
      <div class="round-tag">RUNDE 2 · EMOJI-GÅDEN · ${i + 1}/${this.puzzles.length}</div>
      <div class="emoji-cat pop-in">${esc(p.category)}</div>
      <div class="emoji-row"></div>
      <div class="buzz-row">
        ${TEAM_IDS.map((t) => `<div class="buzzer ${t}" style="--team:${CONFIG.teams[t].color}"><span class="bt"></span><div class="fuse"></div></div>`).join('')}
      </div>
      <div class="host-hint">Vært: R = rigtigt · F = forkert · Mellemrum = vis svaret</div>`;
    this.setBuzzerText('kids', 'Vent …');
    this.setBuzzerText('adults', 'Vent …');
    const row = this.box.querySelector('.emoji-row')!;
    this.run(async () => {
      for (const e of p.emojis) {
        await this.wait(0.55);
        const s = el('span', 'pop', e);
        row.appendChild(s);
        this.show.audio.play('pop', { pitch: 0.9 + Math.random() * 0.4 });
      }
      await this.wait(0.3);
      this.openBuzzers();
    });
  }

  private setBuzzerText(t: TeamId, text: string): void {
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
      this.setBuzzerText(t, t === 'adults' && this.out.size === 0 ? 'Gammel-hjerne-forsinkelse …' : 'TRYK NU!');
    }
  }

  update(): void {
    if (this.phase !== 'open' || this.out.size > 0) return;
    const delay = CONFIG.fairness.adultBuzzDelaySec;
    const p = Math.min(1, (this.time - this.openAt) / delay);
    const fuse = this.box.querySelector<HTMLElement>('.buzzer.adults .fuse');
    if (fuse) fuse.style.width = `${p * 100}%`;
    if (p >= 1) this.setBuzzerText('adults', 'TRYK NU!');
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
    this.show.audio.play('buzz');
    this.show.audio.duck(true);
    this.show.input.rumble(e.team, 1, 1, 400);
    this.show.hud.pulse(e.team, 'buzzed');
    const b = this.box.querySelector<HTMLElement>(`.buzzer.${e.team}`)!;
    b.classList.add('buzzed');
    this.setBuzzerText(e.team, `${CONFIG.teams[e.team].name.toUpperCase()} SVARER!`);
    const other = otherTeam(e.team);
    if (!this.out.has(other)) this.setBuzzerText(other, '…');
  }

  onKey(e: KeyboardEvent): boolean {
    if (this.phase !== 'buzzed' || !this.buzzedBy) return false;
    const t = this.buzzedBy;
    if (e.code === 'KeyR') {
      this.show.audio.duck(false);
      this.show.state.addScore(t, this.points);
      this.show.audio.play('correct');
      this.show.stage.fx.confetti(t === 'kids' ? 560 : 1360, 650, 200);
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
      this.setBuzzerText(t, '✘ Forkert');
      this.buzzedBy = null;
      if (this.out.size === 2) this.revealAnswer();
      else this.openBuzzers();
      return true;
    }
    return false;
  }

  private revealAnswer(): void {
    this.phase = 'revealed';
    const p = this.puzzles[this.idx];
    this.box.querySelector('.buzz-row')?.classList.add('hidden');
    const a = el('div', 'answer-reveal pop-in', esc(p.answer));
    this.box.appendChild(a);
    this.show.audio.play('tada');
  }

  next(): boolean {
    if (this.skipLine()) return true;
    switch (this.phase) {
      case 'intro':
        this.showPuzzle(0);
        return true;
      case 'emojis':
      case 'open':
      case 'buzzed':
        this.show.audio.duck(false);
        this.revealAnswer();
        return true;
      case 'revealed':
        if (this.idx < this.puzzles.length - 1) this.showPuzzle(this.idx + 1);
        else {
          this.phase = 'outro';
          this.box.innerHTML = `<div class="fun-title pop-in" style="top:330px">🤩 😎 🥳</div>`;
          this.show.stage.fx.rain(220);
          this.run(() => this.say(LINES.r2outro));
        }
        return true;
      case 'outro':
        this.phase = 'done';
        this.show.state.set('r2.idx', -1);
        return false;
      default:
        return false;
    }
  }

  prev(): boolean {
    if (this.idx > 0 && this.phase !== 'intro') {
      this.showPuzzle(this.idx - 1);
      return true;
    }
    return false;
  }
}
