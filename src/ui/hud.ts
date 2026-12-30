import { CONFIG, type TeamId } from '../config.ts';
import { TEAM_IDS, type Member } from '../engine/state.ts';
import { el, esc, formatPoints } from '../engine/util.ts';
import type { Show } from '../engine/show.ts';
import { faces } from './faces.ts';

interface Pill {
  root: HTMLElement;
  score: HTMLElement;
  sub: HTMLElement;
  jokers: HTMLElement;
  /** The heads of those who have the controllers, and which ones they are. */
  faces: HTMLElement;
  who: string;
  shown: number;
}

/** Scoreboard, toasts and floating "+100" labels. Styled per escalation level via CSS. */
export class Hud {
  private root: HTMLElement;
  private board: HTMLElement;
  private pills = {} as Record<TeamId, Pill>;
  private toastBox: HTMLElement;
  private refresh = 0;

  constructor(private show: Show) {
    this.root = show.stage.hudLayer;
    this.board = el('div', 'hud-board');
    for (const t of TEAM_IDS) {
      const cfg = CONFIG.teams[t];
      const root = el('div', `hud-team ${t}`);
      root.style.setProperty('--team', cfg.color);
      root.innerHTML = `
        <div class="ht-faces"></div>
        <div class="ht-info"><div class="ht-name">${esc(cfg.name)}</div><div class="ht-sub"></div></div>
        <div class="ht-score">0</div>
        <div class="ht-jokers"></div>`;
      this.board.appendChild(root);
      this.pills[t] = {
        root,
        score: root.querySelector('.ht-score')!,
        sub: root.querySelector('.ht-sub')!,
        jokers: root.querySelector('.ht-jokers')!,
        faces: root.querySelector('.ht-faces')!,
        who: '',
        shown: show.state.teams[t].score,
      };
    }
    for (const t of TEAM_IDS) this.pills[t].score.textContent = formatPoints(this.pills[t].shown);
    this.root.appendChild(this.board);
    this.toastBox = el('div', 'hud-toasts');
    this.root.appendChild(this.toastBox);
    show.state.onScore((e) => {
      if (e.delta !== 0 && e.reason !== 'reset' && e.reason !== 'silent') this.floatPoints(e.team, e.delta);
      if (e.reason === 'reset') this.pills[e.team].shown = 0;
      this.renderStatic();
    });
    this.renderStatic();
  }

  setVisible(v: boolean): void {
    this.board.classList.toggle('hidden', !v);
    if (v) this.renderFaces();
  }
  /** Those who have the controllers – or, where only one of them has anything to do (such as choosing on a board), that one. */
  private who(t: TeamId): Member[] {
    const { state, input } = this.show;
    return input.perTeam === 1 ? [state.chooser(t)] : state.players(t);
  }
  /** Who has the controllers now? (Only while it can be seen: the pictures have to be taken first.) */
  private renderFaces(): void {
    if (this.board.classList.contains('hidden')) return;
    const { state } = this.show;
    for (const t of TEAM_IDS) {
      const p = this.pills[t];
      const who = this.who(t);
      const key = JSON.stringify(who.map((m) => [m.index, state.look(t, m.index)]));
      if (key === p.who) continue;
      p.who = key;
      p.faces.replaceChildren(faces(this.show, who));
    }
  }

  /** Pop the score pill (e.g. when a team buzzes). */
  pulse(team: TeamId, cls = 'pulse'): void {
    const r = this.pills[team].root;
    r.classList.remove(cls);
    void r.offsetWidth;
    r.classList.add(cls);
  }

  private renderStatic(): void {
    for (const t of TEAM_IDS) {
      const s = this.show.state.teams[t];
      this.pills[t].jokers.textContent = '🃏'.repeat(Math.min(3, s.jokers));
    }
  }

  floatPoints(team: TeamId, delta: number): void {
    const f = el('div', `hud-float ${team} ${delta < 0 ? 'neg' : ''}`, `${delta > 0 ? '+' : ''}${formatPoints(delta)}`);
    f.style.setProperty('--team', CONFIG.teams[team].color);
    this.root.appendChild(f);
    window.setTimeout(() => f.remove(), 1800);
    this.pulse(team);
  }

  /** The newest toast and until when it shows (performance.now()), for the host's phone. */
  lastToast: { id: number; text: string; until: number } | null = null;

  /** A message on the TV (and the phone). One with a `key` takes the place of the last one with the same key. */
  toast(html: string, ms = 1800, key = ''): void {
    const t = el('div', 'hud-toast', html);
    if (key) {
      this.toastBox.querySelector(`[data-key="${key}"]`)?.remove();
      t.dataset.key = key;
    }
    this.toastBox.appendChild(t);
    this.whisper(t.textContent ?? '', ms);
    window.setTimeout(() => t.classList.add('out'), ms);
    window.setTimeout(() => t.remove(), ms + 500);
  }

  /** Take one away again: what it said isn't true any more. */
  untoast(key: string): void {
    this.toastBox.querySelector(`[data-key="${key}"]`)?.remove();
  }

  /** Something only the host has to know: it's shown on the phone, and not on the TV. */
  whisper(text: string, ms = 1800): void {
    this.lastToast = { id: (this.lastToast?.id ?? 0) + 1, text, until: performance.now() + ms };
  }

  update(dt: number): void {
    for (const t of TEAM_IDS) {
      const p = this.pills[t];
      const target = this.show.state.teams[t].score;
      if (p.shown !== target) {
        const diff = target - p.shown;
        const step = Math.sign(diff) * Math.max(1, Math.abs(diff) * Math.min(1, dt * 6));
        p.shown = Math.abs(step) >= Math.abs(diff) ? target : p.shown + step;
        p.score.textContent = formatPoints(p.shown);
      }
    }
    this.refresh -= dt;
    if (this.refresh <= 0) {
      this.refresh = 0.5;
      this.renderStatic();
      this.renderFaces();
      for (const t of TEAM_IDS) {
        const icon = this.show.input.hasPad(t) ? '🎮' : '⌨️';
        this.pills[t].sub.textContent = `${icon} ${this.who(t).map((m) => m.name).join(' & ')}`;
      }
    }
  }
}
