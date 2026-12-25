import '../../styles/big-bowl.css';
import { KEGLE_TEKST } from '../../content/spil/kegle.ts';
import type { Show } from '../../engine/show.ts';
import { el, esc } from '../../engine/util.ts';
import { face } from '../../ui/faces.ts';
import type { Player } from '../arcade/arcade.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Keglekampen: what is written on one player's part of the screen. At the
//  bottom a plate with face, name and points in all; over it the ten pins of
//  this ball, which light up one by one; beside the figure how hard one pushes;
//  and big words in the middle.
// ─────────────────────────────────────────────────────────────────────────────

export type Mode = 'wait' | 'aim' | 'hold' | 'roll' | 'spare' | 'over';

export class Column {
  readonly root: HTMLElement;
  private readonly mark: HTMLElement;
  private readonly tip: HTMLElement;
  private readonly word: HTMLElement;
  private readonly lamp: HTMLElement;
  private readonly fuse: HTMLElement;
  private readonly pips: HTMLElement;
  private readonly sum: HTMLElement;
  private readonly now: HTMLElement;
  private wordT = 0;
  private modeIs: Mode | '' = '';
  private tipIs = '';
  /** Pins that stood there when the ball began. */
  private of = 0;
  /** So many big letters there's room for side by side. */
  private readonly room: number;

  /** `green`: from where to where the push is perfect (0–1). `x`, `w`: which part of the screen (1920 wide). */
  constructor(show: Show, layer: HTMLElement, p: Player, o: { x: number; w: number; green: [number, number] }) {
    this.room = o.w > 700 ? 9 : 7;
    const r = (this.root = el('div', `bw-col ${p.team}${o.w > 700 ? ' wide' : ''}`));
    r.style.cssText = `left:${o.x}px;width:${o.w}px`;
    r.style.setProperty('--team', p.color);
    r.innerHTML = `
      <div class="bw-hello"><b>${esc(p.name)}</b><i></i></div>
      <div class="bw-meter"><u></u><i></i></div>
      <div class="bw-tip"></div>
      <div class="bw-word"></div>
      <div class="bw-lamp"><span>${esc(KEGLE_TEKST.lamp)}</span><i><b></b></i></div>
      <div class="bw-plate"><span class="f"></span><div class="w"><b>${esc(p.name)}</b><span class="p"></span></div><div class="n">0</div><div class="a"></div></div>`;
    const q = (s: string) => r.querySelector<HTMLElement>(s)!;
    q('.f').appendChild(face(show, p.member));
    // long names are written smaller
    const fit = Math.min(1, 8.5 / Math.max(1, p.name.length));
    r.style.setProperty('--fit', fit.toFixed(2));
    this.mark = q('.bw-meter i');
    this.tip = q('.bw-tip');
    this.word = q('.bw-word');
    this.lamp = q('.bw-lamp');
    this.fuse = q('.bw-lamp i b');
    this.pips = q('.p');
    this.sum = q('.n');
    this.now = q('.a');
    Object.assign(q('.bw-meter u').style, { bottom: `${(o.green[0] * 100).toFixed(1)}%`, height: `${((o.green[1] - o.green[0]) * 100).toFixed(1)}%` });
    layer.appendChild(r);
    this.power(0, false);
  }

  /** The picture has just become this player's own: here you are! */
  hello(on: boolean): void {
    this.root.classList.toggle('on', true);
    this.root.classList.toggle('hi', on);
  }

  mode(m: Mode, tip = ''): void {
    if (m !== this.modeIs) {
      this.modeIs = m;
      this.root.dataset.mode = m;
    }
    if (tip !== this.tipIs) {
      this.tipIs = tip;
      if (tip) this.tip.innerHTML = tip;
      this.tip.classList.toggle('show', !!tip);
    }
  }

  /** How hard the push would be right now (0–1), and whether it's in the green. */
  power(k: number, good: boolean): void {
    this.mark.style.bottom = `${(k * 100).toFixed(1)}%`;
    this.mark.classList.toggle('good', good);
  }

  /** A new ball: so many pins are waiting. */
  rack(n: number): void {
    this.of = n;
    this.pips.innerHTML = '<i></i>'.repeat(n);
    this.pips.style.setProperty('--n', String(n));
    this.now.classList.remove('show');
  }
  /** So many of them have fallen. */
  fallen(n: number): void {
    const pip = this.pips.children[Math.min(n, this.of) - 1];
    pip?.classList.add('down');
  }

  /** Points in all, and what this ball gave (0 = say nothing). */
  points(sum: number, got: number): void {
    this.sum.textContent = String(sum);
    this.sum.classList.toggle('long', sum > 99);
    if (!got) return;
    this.sum.classList.remove('bump');
    void this.sum.offsetWidth;
    this.sum.classList.add('bump');
    this.now.textContent = `+${got}`;
    this.now.classList.remove('show');
    void this.now.offsetWidth;
    this.now.classList.add('show');
  }

  /** The team has just had a strike: another one before this has burnt down (1–0) counts extra. */
  double(k: number): void {
    this.lamp.classList.toggle('show', k > 0);
    if (k > 0) this.fuse.style.transform = `scaleX(${k.toFixed(3)})`;
  }

  /**
   * Big words in this player's picture. `low`: down on the floor of the lane, so they don't hide the one
   * who flies through the air behind it. `high`: up in the sky, so they don't hide what lies ahead on the run.
   */
  say(text: string, cls: '' | 'good' | 'bad' | 'dim' | 'strike', secs: number, at: '' | 'low' | 'high' = '', small = ''): void {
    if (!text) return;
    const d = this.word;
    // (a long word is divided where it may be if the picture is narrow, and otherwise it gets smaller letters)
    const words = this.room > 7 ? text.replaceAll('\u00AD', '') : text;
    d.innerHTML = `<span>${esc(words)}</span>${small ? `<small>${esc(small)}</small>` : ''}`;
    const long = Math.max(...words.split(' ').map((w) => (w.replaceAll('\u00AD', '').length <= this.room ? 1 : Math.max(...w.split('\u00AD').map((x, i, all) => x.length + (i < all.length - 1 ? 0.6 : 0))))));
    d.style.setProperty('--w', Math.min(1, this.room / long).toFixed(2));
    d.className = `bw-word ${cls} ${at}`;
    void d.offsetWidth;
    d.classList.add('show');
    this.wordT = secs;
  }

  /** Make room: something bigger is about to be said. */
  hush(): void {
    this.wordT = 0;
    this.word.classList.remove('show');
  }

  update(dt: number): void {
    if (this.wordT > 0 && (this.wordT -= dt) <= 0) this.hush();
  }

  /** The game is over: only the winners' party is left. */
  away(): void {
    this.root.classList.remove('on', 'hi');
  }
}

/** Something both mates have done together: one banner over both their pictures. */
export function together(layer: HTMLElement, o: { x: number; w: number; color: string; text: string; small: string }): void {
  const d = el('div', 'bw-both', `<b>${esc(o.text)}</b><span>${esc(o.small)}</span>`);
  d.style.cssText = `left:${o.x}px;width:${o.w}px`;
  d.style.setProperty('--team', o.color);
  layer.appendChild(d);
  window.setTimeout(() => d.classList.add('out'), 1700);
  window.setTimeout(() => d.remove(), 2200);
}
