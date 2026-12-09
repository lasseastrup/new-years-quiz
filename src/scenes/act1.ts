import '../styles/act1.css';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { Scene } from '../engine/scene.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { BTN_COLORS, type PadEvent } from '../engine/input.ts';
import type { Show } from '../engine/show.ts';
import type { TrackName } from '../engine/audio.ts';
import { el, esc } from '../engine/util.ts';

const FACE = new Set(['A', 'B', 'X', 'Y']);

/** Shared look for the 2D acts: level 1 = colours only, level 2 = moving + music. */
export function applyLook(scene: Scene, show: Show, level: 1 | 2, music: TrackName | null = null): void {
  const b = show.stage.backdrop;
  b.mat.uniforms.uEnergy.value = level === 1 ? 0.0 : 1.0;
  b.setColors('#ff4d8d', '#3ddcff', '#a66bff', '#1a0b3d');
  show.audio.setMusic(level >= 2 ? music ?? 'groove' : null);
  show.kurt.setLook('svg');
  void scene;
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
  /** [icon, text on the card, small print, what Kurt says] */
  private rules = [
    ['🧒', `${CONFIG.teams.kids.name} får børnespørgsmål. ${CONFIG.teams.adults.name} får voksenspørgsmål.`, '', LINES.fairRule1],
    ['🐢', `Når man skal være hurtigst, har ${CONFIG.teams.adults.name.toLowerCase()} "gammel-hjerne-forsinkelse".`, `Deres knap virker først efter ${String(CONFIG.fairness.adultBuzzDelaySec).replace('.', ',')} sekunder.`, LINES.fairRule2],
    ['⏱️', `${CONFIG.teams.kids.name} får ${CONFIG.fairness.kidsExtraSeconds} sekunder ekstra til at svare.`, '', LINES.fairRule3],
    ['🃏', 'Holdet, der er bagud, får en joker.', 'Jokeren fjerner to forkerte svar.', LINES.fairRule4],
    ['🎮', 'I skiftes til at holde controlleren. Alle skal være med!', '', LINES.fairRule5],
    ['🤖', 'Kurt er dommer. Kurt er 100 % retfærdig.*', '*næsten', LINES.fairRule6],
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
      const [icon, text, small, spoken] = this.rules[this.shown++];
      const r = el('div', 'rule pop-in', `<div class="ri">${icon}</div><div>${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}</div>`);
      this.list.appendChild(r);
      this.show.audio.play('pop', { pitch: 0.8 + this.shown * 0.1 });
      // Kurt reads the rule out. The card is the subtitle, so no speech bubble to cover
      // the list; after the last rule comes the joke the last card already shows.
      const last = this.shown === this.rules.length;
      void this.run(async () => {
        await this.say(spoken, { bubble: false });
        if (last) await this.say(LINES.fair2, { bubble: false });
      });
      return true;
    }
    return false;
  }
}
