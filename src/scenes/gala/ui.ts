import { CONFIG, type TeamId } from '../../config.ts';
import { KAARING_TEKST as T } from '../../content/kaaring.ts';
import type { AudioEngine } from '../../engine/audio.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { el, esc, formatPoints } from '../../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE SIGNS at the prize-giving: the name of the prize, the drum roll, who got
//  it and the evidence, and the numbers beside the towers. Everything 3D is
//  somewhere else; this is only paper and gold leaf. (Styles: gala.css.)
// ─────────────────────────────────────────────────────────────────────────────

export interface CardInfo {
  team: TeamId | null;
  name: string;
  title: string;
  icon: string;
  /** A number and what it's a number of, or else a remark. */
  n?: number;
  unit?: string;
  note?: string;
}

const put = (parent: HTMLElement, cls: string, html = ''): HTMLElement => {
  const e = el('div', cls);
  e.innerHTML = html;
  parent.appendChild(e);
  return e;
};

export class Ui {
  readonly root: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly drum: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly card: HTMLElement;
  private readonly shelf: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly board: HTMLElement;
  private readonly nums: Record<TeamId, HTMLElement>;
  private readonly plus: Record<TeamId, HTMLElement>;
  private readonly part: HTMLElement;
  private readonly big: HTMLElement;
  private count: { el: HTMLElement; to: number; t: number; shown: number } | null = null;
  private kick = 0;

  constructor(
    parent: HTMLElement,
    private readonly audio: AudioEngine,
  ) {
    this.root = put(parent, 'ga');
    this.banner = put(this.root, 'ga-banner');
    this.shelf = put(this.root, 'ga-shelf');
    this.card = put(this.root, 'ga-card');
    this.drum = put(this.root, 'ga-drum', `<i>🥁</i><div><b>${esc(T.drum)}</b><span>${esc(T.drumHow)}</span><p><u></u></p></div>`);
    this.bar = this.drum.querySelector('u')!;
    this.hint = put(this.root, 'ga-hint');
    this.board = put(
      this.root,
      'ga-board',
      TEAM_IDS.map((t) => `<div class="ga-sum ${t}" style="--c:${CONFIG.teams[t].color}"><h3>${CONFIG.teams[t].emoji} ${esc(CONFIG.teams[t].name)}</h3><b>0</b><span></span></div>`).join('') + '<div class="ga-part"></div>',
    );
    const of = (t: TeamId, q: string) => this.board.querySelector<HTMLElement>(`.${t} ${q}`)!;
    this.nums = { kids: of('kids', 'b'), adults: of('adults', 'b') };
    this.plus = { kids: of('kids', 'span'), adults: of('adults', 'span') };
    this.part = this.board.querySelector('.ga-part')!;
    this.big = put(this.root, 'ga-big');
  }

  private static again(e: HTMLElement, cls: string): void {
    e.classList.remove(cls);
    void e.offsetWidth;
    e.classList.add(cls);
  }

  /** The prize in question (null = the sign goes away). */
  sign(title: string | null, icon = ''): void {
    if (title === null) {
      this.banner.classList.remove('on');
      return;
    }
    this.banner.innerHTML = `<i>${icon}</i><b>${esc(title)}</b><i>${icon}</i>`;
    Ui.again(this.banner, 'on');
  }

  /** How far the drum roll has come (0–1; null = no drums). `hit`: somebody has just pressed. */
  roll(k: number | null, hit = false): void {
    this.drum.classList.toggle('on', k !== null);
    if (k === null) return;
    this.bar.style.width = `${Math.round(k * 100)}%`;
    if (hit) this.kick = 1;
  }

  who(o: CardInfo | null): void {
    this.count = null;
    if (!o) {
      this.card.classList.remove('on');
      return;
    }
    const color = o.team ? CONFIG.teams[o.team].color : '#57e3ff';
    const number = o.n ? `<em><strong>0</strong> ${esc(o.unit ?? '')}</em>` : o.note ? `<em>${esc(o.note)}</em>` : '';
    this.card.style.setProperty('--c', color);
    this.card.innerHTML = `<i>${o.icon}</i><div><b>${esc(o.name)}</b><span>${esc(o.title)}</span></div>${number}`;
    Ui.again(this.card, 'on');
    const n = this.card.querySelector<HTMLElement>('strong');
    if (n && o.n) this.count = { el: n, to: o.n, t: -0.55, shown: 0 };
  }

  /** The evidence: prints on both sides. */
  proof(prints: HTMLCanvasElement[]): void {
    this.shelf.innerHTML = '';
    prints.forEach((c, i) => {
      const p = put(this.shelf, `ga-proof p${i}`, `<s>${esc(T.proof)}</s>`);
      p.prepend(c);
      p.style.animationDelay = `${0.35 + i * 0.4}s`;
      window.setTimeout(() => p.isConnected && this.audio.play('slap', { vol: 0.5, pitch: 0.9 + i * 0.15 }), 480 + i * 400);
    });
    this.shelf.classList.toggle('on', prints.length > 0);
  }
  /** They fall off the wall. */
  noProof(): void {
    this.shelf.classList.remove('on');
  }

  /** What the buttons are good for right now (null = nothing). */
  help(text: string | null): void {
    if (text) this.hint.textContent = text;
    this.hint.classList.toggle('on', !!text);
  }

  // ── the score ──

  sums(on: boolean): void {
    this.board.classList.toggle('on', on);
  }
  total(team: TeamId, n: number | null): void {
    this.nums[team].textContent = n === null ? '?' : formatPoints(Math.round(n));
    this.nums[team].parentElement!.classList.toggle('dark', n === null);
  }
  add(team: TeamId, n: number): void {
    const e = this.plus[team];
    e.textContent = n ? `${n > 0 ? '+' : '−'}${formatPoints(Math.abs(n))}` : '';
    e.classList.toggle('minus', n < 0);
    if (n) Ui.again(e, 'on');
    else e.classList.remove('on');
  }
  /** Which part of the evening it's about. */
  chapter(id: string | null): void {
    if (!id) {
      this.part.classList.remove('on');
      return;
    }
    const [name, icon] = T.parts[id] ?? T.parts.other;
    this.part.innerHTML = `<i>${icon}</i><b>${esc(name)}</b>`;
    Ui.again(this.part, 'on');
  }

  /** The biggest word of the evening. */
  shout(text: string | null, sub = '', color = '#ffd23f'): void {
    if (text === null) {
      this.big.classList.remove('on');
      return;
    }
    this.big.style.setProperty('--c', color);
    this.big.innerHTML = `<b>${[...text].map((c, i) => `<span style="--i:${i}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('')}</b><p>${esc(sub)}</p>`;
    // (some names are longer than others)
    const b = this.big.querySelector('b')!;
    const wide = b.offsetWidth;
    if (wide > 1800) b.style.fontSize = `${Math.floor((218 * 1800) / wide)}px`;
    Ui.again(this.big, 'on');
  }

  /** Everything away. */
  clear(): void {
    this.sign(null);
    this.roll(null);
    this.who(null);
    this.noProof();
    this.help(null);
    this.chapter(null);
    this.shout(null);
  }

  update(dt: number): void {
    const c = this.count;
    if (c && c.shown < c.to) {
      c.t += dt;
      const n = c.t < 0 ? 0 : Math.min(c.to, Math.ceil(Math.min(1, c.t / 0.9) * c.to));
      if (n !== c.shown) {
        c.shown = n;
        c.el.textContent = formatPoints(n);
        this.audio.play('tick', { vol: 0.5, pitch: 0.9 + (n / c.to) * 0.7 });
        if (n === c.to) {
          Ui.again(c.el, 'done');
          this.audio.play('coin', { vol: 0.7 });
        }
      }
    }
    this.kick = Math.max(0, this.kick - dt * 6);
    this.drum.style.setProperty('--k', this.kick.toFixed(3));
  }
}
