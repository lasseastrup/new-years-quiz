import '../styles/versus-card.css';
import { CONFIG, type TeamId } from '../config.ts';
import { BTN_COLORS, type Btn, type PadEvent, type Slot } from '../engine/input.ts';
import type { Show } from '../engine/show.ts';
import { TEAM_IDS, type Member } from '../engine/state.ts';
import { el, esc } from '../engine/util.ts';
import type { FieldLook } from './curtain.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The big "who plays now" card before every game: the players' figures from
//  both sides, what the game is called, how it's played, and a "press A when
//  you're ready" for everyone. It gives the family time to pass the controllers
//  on, everybody sees who they are, and behind it the game's world is built.
//  Moves by CSS alone, so it glides even while the computer is busy.
// ─────────────────────────────────────────────────────────────────────────────

export interface CardPlayer {
  member: Member;
  slot: Slot;
  bot?: boolean;
}

/** One line of "how to play": a picture (a button, the stick, an emoji) and a few words. */
export interface HowTo {
  /** A button, 'stick', or an emoji. */
  icon: Btn | 'stick' | string;
  text: string;
}

export interface CardOpts {
  title: string;
  icon: string;
  /** Under the title, e.g. this field's special rule. */
  sub: string;
  points: string;
  /** This team has put its joker on the field. */
  joker?: TeamId | null;
  /** The field that filled the screen a moment ago: the card slides in over its colour. */
  look?: FieldLook;
  players: CardPlayer[];
  howTo: HowTo[];
  /** Both teams play on the same side: this is written between them instead of "VS". */
  together?: string;
}

const FACE = new Set(['A', 'B', 'X', 'Y']);
/** Between two hints at the bottom, and the room there is for all of them. */
const HOW_GAP = 58;
const HOW_ROOM = 1850;

export class VersusCard {
  readonly root: HTMLElement;
  private rows: { p: CardPlayer; box: HTMLElement; pill: HTMLElement; pic: HTMLElement; ready: boolean; own: boolean }[] = [];
  private readonly hows = el('div', 'vc-hows');
  private hinted = '';
  /** "Is the wrong one lighting up?", when controllers have come or gone. */
  private readonly mix = el('div', 'vc-mix', '<span></span>');
  private done: (() => void) | null = null;

  constructor(
    private show: Show,
    parent: HTMLElement,
    private o: CardOpts,
  ) {
    this.root = el('div', `vc n${Math.max(...TEAM_IDS.map((t) => o.players.filter((p) => p.member.team === t).length))}`);
    if (o.together) this.root.classList.add('together');
    if (o.look) {
      this.root.classList.add('from');
      this.root.style.setProperty('--cat', o.look.color);
    }
    for (const t of TEAM_IDS) {
      const cfg = CONFIG.teams[t];
      const side = el('div', `vc-side ${t}`);
      side.style.setProperty('--team', cfg.color);
      side.innerHTML = `<div class="vc-bg"></div><div class="vc-team"><i>${cfg.emoji}</i>${esc(cfg.name)}</div><div class="vc-row"></div>${o.joker === t ? '<div class="vc-joker"><i>🃏</i>JOKER!<small>Dobbelt op, hvis I vinder</small></div>' : ''}`;
      const row = side.querySelector('.vc-row')!;
      const list = o.players.filter((p) => p.member.team === t);
      list.forEach((p, i) => {
        const box = el('div', 'vc-p');
        box.style.setProperty('--i', String(i));
        const pic = el('div', 'vc-pic');
        this.photo(p, pic, false);
        const pill = el('div', 'vc-pill');
        box.append(pic, el('div', 'vc-name', esc(p.member.name)), pill);
        row.appendChild(box);
        this.rows.push({ p, box, pill, pic, ready: false, own: false });
      });
      this.root.appendChild(side);
    }
    this.root.append(
      el('div', 'vc-mid', `<div class="vc-bolt"></div><div class="vc-vs">${o.together ? esc(o.together) : 'VS'}</div>`),
      el('div', 'vc-top', `<div class="vc-title"><i>${o.icon}</i>${esc(o.title)}</div><div class="vc-sub">${esc(o.sub)}<b>${esc(o.points)}</b></div>`),
      this.hows,
      this.mix,
    );
    parent.appendChild(this.root);
    // a screen that isn't 16:9: the card fills it all (and until it has arrived, there's nothing to see there)
    parent.classList.add('wide');
    show.stage.bars(1);
    // a controller the browser doesn't know, that came too late for "Mød holdene": here they press A as well
    show.input.asking = (pad) => !show.input.knows(pad);
    this.refresh();
  }

  /** What the buttons do: always on one line, however long their names are. */
  private hints(): void {
    const html = this.o.howTo.map((h) => `<div class="vc-how">${this.iconOf(h.icon)}<span>${esc(h.text)}</span></div>`).join('');
    if (html === this.hinted) return;
    this.hinted = html;
    this.hows.innerHTML = html;
    this.hows.style.setProperty('--k', '1');
    const all = [...this.hows.children] as HTMLElement[];
    const wide = all.reduce((w, e) => w + e.offsetWidth, HOW_GAP * (all.length - 1));
    if (wide > HOW_ROOM) this.hows.style.setProperty('--k', (HOW_ROOM / wide).toFixed(3));
  }

  private iconOf(icon: string): string {
    if (icon === 'stick') return '<em class="stick"></em>';
    if (FACE.has(icon)) {
      const b = icon as Btn;
      // the teams may have different controllers, and two may share one: show all the names if they differ
      const names = [...new Set(this.o.players.map((p) => this.show.input.label(p.member.team, b, p.slot)))].slice(0, 3);
      return names.map((n) => `<em class="btn-dot" style="--c:${BTN_COLORS[b]}">${esc(n)}</em>`).join('');
    }
    return `<em class="emo">${icon}</em>`;
  }

  private photo(p: CardPlayer, box: HTMLElement, ready: boolean): void {
    const kids = p.member.team === 'kids';
    const pic = this.show.photos.photo(p.member, {
      crop: 'full',
      size: 760,
      turn: kids ? 0.42 : -0.42,
      pose: ready ? 'cheer' : p.slot === 0 ? 'flex' : 'point',
      beat: ready ? 0.45 : 0.4,
      mood: ready ? 'happy' : 'neutral',
    });
    box.replaceChildren(pic);
  }

  /** The buttons' names (a controller may be plugged in while the card is up). */
  refresh(): void {
    this.hints();
    this.mix.hidden = !this.show.input.shaken;
    const how = `🎮 ${this.show.input.words('Forkert hold? Skub pinden mod jeres egen side, og tryk på A')}`;
    const at = this.mix.firstElementChild!;
    if (at.textContent !== how) at.textContent = how;
    for (const r of this.rows) {
      if (r.ready) continue;
      const t = r.p.member.team;
      r.pill.innerHTML = r.p.bot
        ? '🤖 Robot'
        : `Tryk <em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t, 'A', r.p.slot))}</em>`;
    }
  }

  /**
   * A controller that has ended up on the wrong team: the same trick as in "Mød
   * holdene" puts it right, the stick towards one's own side and A. (Only while
   * the hint is there. Otherwise nobody could fidget with their stick in peace.)
   */
  move(e: PadEvent): boolean {
    const { input } = this.show;
    if (!input.shaken || e.pad < 0 || e.btn !== 'A') return false;
    const side = input.pushed(e.pad);
    if (!side) return false;
    const to: TeamId = side < 0 ? 'kids' : 'adults';
    if (to === e.team) return false;
    input.move(e.pad, to);
    // now everybody has to look which one is theirs
    for (const r of this.rows) if (r.ready && !r.p.bot) this.wait(r);
    this.refresh();
    return true;
  }

  /** Someone pressed a button. Returns true the first time (now they're ready). */
  press(team: string, slot: Slot): boolean {
    const r = this.rows.find((x) => x.p.member.team === team && x.p.slot === slot);
    if (!r) return false;
    if (r.ready) {
      r.pic.animate([{ transform: 'translateY(0)' }, { transform: 'translateY(-36px) rotate(-3deg)' }, { transform: 'translateY(0)' }], { duration: 320, easing: 'ease-out' });
      return false;
    }
    this.makeReady(r);
    r.own = true;
    if (this.allReady) {
      // (everybody has seen their own figure cheer, so the controllers are where they should be)
      this.show.input.shaken = false;
      this.done?.();
    }
    return true;
  }

  private wait(r: VersusCard['rows'][number]): void {
    r.ready = r.own = false;
    r.box.classList.remove('ready');
    this.photo(r.p, r.pic, false);
  }

  private makeReady(r: VersusCard['rows'][number]): void {
    r.ready = true;
    r.box.classList.add('ready');
    r.pill.textContent = '✔ KLAR!';
    this.photo(r.p, r.pic, true);
  }

  get allReady(): boolean {
    return this.rows.every((r) => r.ready);
  }

  /** Has this one pressed, and not just been skipped by the host? (null = nobody has: the host was in a hurry) */
  pressed(team: TeamId, slot: Slot): boolean | null {
    const own = this.rows.filter((r) => r.own);
    return own.length ? own.some((r) => r.p.member.team === team && r.p.slot === slot) : null;
  }

  /** Resolves when everybody has pressed (or the host said go). */
  whenReady(): Promise<void> {
    if (this.allReady) return Promise.resolve();
    return new Promise((r) => (this.done = r));
  }

  readyAll(): void {
    for (const r of this.rows) if (!r.ready) this.makeReady(r);
    this.done?.();
  }

  /** The two halves fly apart, and the game is behind them. */
  out(): void {
    this.show.input.asking = null;
    this.root.classList.add('out');
    this.show.stage.bars(0);
    window.setTimeout(() => {
      this.root.parentElement?.classList.remove('wide');
      this.root.remove();
    }, 1100);
  }
}
