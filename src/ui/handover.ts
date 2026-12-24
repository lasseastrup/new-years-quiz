import '../styles/handover.css';
import { SKIFT_TEKST as T } from '../content/spil/arkade.ts';
import { BTN_COLORS, type Input } from '../engine/input.ts';
import type { Show } from '../engine/show.ts';
import { type GameState, type Member, TEAM_IDS } from '../engine/state.ts';
import { el, esc } from '../engine/util.ts';
import type { Player } from '../games/arcade/arcade.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SOMEBODY ELSE'S TURN, in the middle of a game: who gets which controller (or
//  which half of it), with their picture. Everybody shows that they've found
//  the right one by pressing the button that's written on their card.
//
//  Used by the fight with Kedezilla and by the finale.
// ─────────────────────────────────────────────────────────────────────────────

const dot = (btn: 'A' | 'B', label: string) => `<em class="btn-dot" style="--c:${BTN_COLORS[btn]}">${esc(label)}</em>`;

/** Whoever has the left half of a shared controller has no B: they press the stick itself. */
const stickIsB = (input: Input, p: Player, btn: 'A' | 'B') => btn === 'B' && p.slot === 0 && input.shared(p.team);
/** What the button is called on the piece of controller this player is holding. */
export const buttonOf = (input: Input, p: Player, btn: 'A' | 'B'): string => dot(btn, stickIsB(input, p, btn) ? T.stick : input.label(p.team, btn, p.slot));

/** A controller with the half you hold in your team's colour. */
const pad = (half: 'left' | 'right' | 'all') => `
  <svg class="ho-pad ${half}" viewBox="0 0 220 140" aria-hidden="true">
    <g><path class="l" d="M110 26 H62 C34 26 22 50 14 84 C6 116 16 130 32 130 C50 130 58 100 78 100 H110 Z"/>
    <path class="r" d="M110 26 H158 C186 26 198 50 206 84 C214 116 204 130 188 130 C170 130 162 100 142 100 H110 Z"/></g>
    <circle class="k" cx="64" cy="60" r="15"/><circle class="k" cx="156" cy="60" r="15"/>
    <circle class="s" cx="64" cy="56" r="10"/><circle class="s" cx="156" cy="56" r="10"/>
  </svg>`;

/** The two pictures on a card: before and after they've found their controller. */
export type CardFace = 'card' | 'yes';
/** A picture for a card. Taking one makes the whole show stop for a moment: call this for everybody beforehand (they're remembered). */
export function cardPhoto(show: Show, m: Member, face: CardFace): HTMLCanvasElement {
  const turn = m.team === 'kids' ? 0.3 : -0.3;
  return show.photos.photo(m, face === 'card' ? { crop: 'bust', size: 420, turn, mood: 'happy' } : { crop: 'bust', size: 420, turn: 0, pose: 'cheer', mood: 'happy' });
}

/** Who plays next in somebody's place (the same one, in a small team). */
export interface Turn {
  p: Player;
  to: Member;
  stays: boolean;
}

/** Who's next, place by place: those who have played the least. Whoever goes on keeps their controller. */
export function nextTurns(state: GameState, players: Player[]): Turn[] {
  const same = (a: { index: number }, b: { index: number }) => a.index === b.index;
  return TEAM_IDS.flatMap((team) => {
    const mine = players.filter((p) => p.team === team).sort((a, b) => a.slot - b.slot);
    if (!mine.length) return [];
    const next = state.lineUp(team, Math.min(2, mine.length) as 1 | 2);
    const seats = mine.map((p) => next.find((m) => same(m, p.member)) ?? null);
    const rest = next.filter((m) => !seats.some((s) => s && same(s, m)));
    return mine.map((p, k) => {
      const to = seats[k] ?? rest.shift() ?? next[k % next.length];
      return { p, to, stays: same(to, p.member) };
    });
  });
}

/** What the button on the card does in this game. */
export interface Check {
  /** "Hop med" … B. */
  press: string;
  /** The same for whoever has to press the stick. */
  stick: string;
}

export class Handover {
  private readonly box: HTMLElement;
  private readonly cards: { index: number; member: Member; box: HTMLElement; ok: boolean }[];

  constructor(
    show: Show,
    parent: HTMLElement,
    turns: Turn[],
    check: Check,
    private readonly photo: (m: Member, face: CardFace) => HTMLCanvasElement,
  ) {
    const { input } = show;
    this.box = el('div', 'ho', `<div class="ho-title">${esc(T.title)}</div><div class="ho-row"></div>`);
    const row = this.box.querySelector('.ho-row')!;
    this.cards = turns.map(({ p, to, stays }, i) => {
      const keys = input.kind(p.team, p.slot) === 'keyboard';
      const shared = input.shared(p.team);
      const half = shared ? (p.slot === 0 ? 'left' : 'right') : 'all';
      const which = keys ? T.keys : shared ? T.half[half as 'left' | 'right'] : T.whole;
      const box = el(
        'div',
        `ho-card ${p.team}`,
        `<div class="pic"></div><div class="give">${esc(stays ? T.stay : T.give)}</div><div class="name">${esc(to.name)}</div>
         <div class="hold">${keys ? '<i class="ho-keys">⌨️</i>' : pad(half)}<span>${esc(which)}</span></div>
         <div class="press">${esc(stickIsB(input, p, 'B') ? check.stick : check.press)} ${buttonOf(input, p, 'B')}</div><div class="ok">${esc(T.found)}</div>`,
      );
      box.style.setProperty('--team', p.color);
      box.style.setProperty('--i', String(i));
      box.querySelector('.pic')!.appendChild(photo(to, 'card'));
      row.appendChild(box);
      return { index: p.index, member: to, box, ok: false };
    });
    parent.appendChild(this.box);
  }

  /** Somebody has found their controller. (False if we knew that already.) */
  found(p: Player): boolean {
    const c = this.cards.find((x) => x.index === p.index);
    if (!c || c.ok) return false;
    c.ok = true;
    c.box.classList.add('found');
    c.box.querySelector('.pic')!.replaceChildren(this.photo(c.member, 'yes'));
    return true;
  }
  get allFound(): boolean {
    return this.cards.every((c) => c.ok);
  }

  close(): void {
    this.box.classList.add('out');
    window.setTimeout(() => this.box.remove(), 600);
  }
}
