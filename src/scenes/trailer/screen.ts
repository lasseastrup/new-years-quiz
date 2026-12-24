import { TRAILER_TEKST as T } from '../../content/trailer.ts';
import { el, esc } from '../../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What lies on top of the film: black bars, subtitles, names, reviews – and
//  the sign without which no trailer may be shown.
// ─────────────────────────────────────────────────────────────────────────────

/** Two branches of laurel, as round every prize a film has ever won. */
function laurel(): string {
  let leaves = '';
  for (let i = 0; i < 9; i++) {
    const a = 0.34 + i * 0.265;
    const [x, y] = [100 - Math.sin(a) * 78, 100 + Math.cos(a) * 86];
    const turn = (a * 180) / Math.PI;
    for (const s of [-1, 1]) leaves += `<ellipse cx="0" cy="-15" rx="6" ry="15" transform="translate(${x.toFixed(1)} ${y.toFixed(1)}) rotate(${(turn - 90 + s * 32).toFixed(1)}) scale(${(1.06 - i * 0.05).toFixed(2)})"/>`;
  }
  const one = `<g fill="currentColor"><path d="M84 186 A86 86 0 0 1 24 58" fill="none" stroke="currentColor" stroke-width="4"/>${leaves}</g>`;
  return `<svg viewBox="0 0 110 200">${one}</svg>`;
}

export class Screen {
  readonly root: HTMLElement;
  /** Everything that belongs to the film (hidden until it starts). */
  readonly film: HTMLElement;
  private readonly veil: HTMLElement;
  private readonly strips: [HTMLElement, HTMLElement];
  private readonly sub: HTMLElement;
  private readonly name: HTMLElement;
  private readonly quote: HTMLElement;
  private readonly small: HTMLElement;
  private readonly dull: HTMLElement;
  private readonly ok: HTMLElement;
  /** The installation goes on, up there in the corner. */
  private readonly pct: HTMLElement;
  private subOff = 0;
  private rolling = false;

  /** `bars` = how black it is outside the 16:9 picture, on a screen that has something there. */
  constructor(root: HTMLElement, private readonly bars: (k: number) => void) {
    this.root = root;
    const add = (cls: string, html = '', to = root) => to.appendChild(el('div', cls, html));
    this.veil = add('tr-veil');
    this.film = add('tr-film');
    this.dull = add('s23 tr-dull', '<div class="line title">Nytårsquiz 2023</div><div class="line" style="top:470px;font-size:76px">Spørgsmål 1 af 100</div><div class="disclaimer" style="top:620px;text-align:center">(næste spørgsmål kommer efter dette spørgsmål)</div>', this.film);
    this.name = add('tr-name', '', this.film);
    this.quote = add('tr-quote', '', this.film);
    this.strips = [add('tr-bar up', '', this.film), add('tr-bar low', '', this.film)];
    this.sub = add('tr-sub', '', this.film);
    // (a line may end with a dot, but never begin with one)
    this.small = add('tr-small', esc(T.small).replace(/ · /g, '&nbsp;· '), this.film);
    this.pct = add('tr-pct', '99 %', this.film);
    this.ok = add(
      'tr-ok',
      `<div class="paper">
        <div class="head">${esc(T.okHead)}</div>
        <div class="line">${esc(T.okLine)}</div>
        <div class="box"><b>${esc(T.okAge)}</b><div>${T.okWhy.map((w) => `<span>${esc(w)}</span>`).join('')}</div></div>
        <div class="foot">${esc(T.okFoot)}</div>
      </div>`,
    );
  }

  /** 1 = black. */
  black(k: number): void {
    this.veil.style.opacity = String(k);
    this.veil.style.visibility = k > 0.002 ? 'visible' : 'hidden';
    if (!this.rolling) this.bars(k);
  }
  /** The sign: on or off. */
  approved(on: boolean): void {
    this.ok.classList.toggle('on', on);
  }
  /** The film starts, or it's over. */
  roll(on: boolean): void {
    this.film.classList.toggle('on', on);
    this.rolling = on;
    this.bars(on ? 1 : Number(this.veil.style.opacity));
    if (!on) this.clear();
  }
  /** Nothing is written anywhere. */
  clear(): void {
    this.say('');
    this.who(null);
    this.review(null);
    this.boring(false);
    this.credits(false);
    this.strip(0);
  }

  /** How much the black bars have closed: 0 = cinema, 1 = nothing left. */
  strip(k: number): void {
    const h = 138 + k * (540 - 138);
    for (const b of this.strips) b.style.height = `${h}px`;
  }

  say(text: string): void {
    window.clearTimeout(this.subOff);
    this.sub.textContent = text;
    this.sub.classList.toggle('on', !!text);
  }

  /** Who this is, on the left (−1) or on the right (1). What they play comes with `part()`. */
  who(name: string | null, role = '', side: -1 | 1 = 1, color = '#ffffff'): void {
    this.name.className = `tr-name ${name ? `on ${side < 0 ? 'left' : 'right'}` : ''}`;
    if (!name) return;
    this.name.style.setProperty('--c', color);
    // (long names must fit, too)
    const size = Math.min(160, 1130 / Math.max(5, name.length));
    this.name.innerHTML = `<div class="n" style="font-size:${size.toFixed(0)}px">${esc(name)}</div><div class="r"><i>${esc(T.as)}</i> ${esc(role)}</div>`;
    // the same movement for everybody, from the start
    void this.name.offsetWidth;
    this.name.classList.add('go');
  }

  /** … as … */
  part(): void {
    this.name.classList.add('two');
  }

  review(r: { say: string; by: string; stars: number } | null): void {
    this.quote.classList.toggle('on', !!r);
    if (!r) return;
    this.quote.classList.remove('go');
    this.quote.innerHTML = `<div class="wreath">${laurel()}<div><div class="stars">${'★'.repeat(r.stars)}<span>${'★'.repeat(5 - r.stars)}</span></div><div class="q">»${esc(r.say)}«</div><div class="by">${esc(r.by)}</div></div>${laurel()}</div>`;
    void this.quote.offsetWidth;
    this.quote.classList.add('go');
  }

  /** The most boring slide show in the world. */
  boring(on: boolean): void {
    this.dull.classList.toggle('on', on);
  }
  /** The long, thin text at the bottom of every film poster. */
  credits(on: boolean): void {
    this.small.classList.toggle('on', on);
  }
  /** How far the installation has got: 99.1 … 99.9 %. */
  progress(p: number): void {
    const s = `${p.toFixed(1).replace('.', ',')} %`;
    if (this.pct.textContent !== s) this.pct.textContent = s;
  }
}
