import { PAUSE_TEKST as T } from '../../content/pause.ts';
import { BTN_COLORS } from '../../engine/input.ts';
import { el, esc } from '../../engine/util.ts';
import { Rng } from '../../games/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT CAN BE READ. Everything here is large enough for whoever sits farthest
//  from the TV with a spoon in their hand: how it's going with round two (it
//  isn't), what the time is, and – when the host says so – how long there is left.
//
//  The bar goes by the clock on the wall, not by the picture: after a reload it
//  is exactly where it was. A fixed number of elements, and nothing is written
//  that already stands there.
// ─────────────────────────────────────────────────────────────────────────────

/** How long each of the silly texts stands (seconds). */
const SAY = 11;
/** When the bar loses its grip (minutes into the break), and how far back it falls. */
const OOPS: [at: number, to: number][] = [[11.5, 63], [24, 38], [41, 12]];

/** How far it has got after so many minutes: quickly to 99 % (it's there when Kurt says so, see PAUSE_TID), and then it never quite arrives. */
export function progress(min: number): { pct: number; oops: number } {
  let [from, base] = [0, 0];
  let oops = -1;
  OOPS.forEach(([at, to], i) => {
    if (min < at) return;
    from = at;
    base = to;
    if (min < at + 0.25) oops = i;
  });
  const t = min - from;
  const quick = base + (98.6 - base) * (1 - Math.exp(-t / 0.85));
  // (the last bit is the hardest, as everybody knows who has waited for something)
  return { pct: quick + 1.38 * (1 - Math.exp(-Math.max(0, t - 2) / 4)), oops };
}

/** A long thought stands on two lines of about the same length (and the cloud is no wider than they are). */
function twoLines(s: string): string {
  if (s.length < 27) return s;
  let best = -1;
  for (let i = s.indexOf(' '); i >= 0; i = s.indexOf(' ', i + 1)) if (best < 0 || Math.abs(i - s.length / 2) < Math.abs(best - s.length / 2)) best = i;
  return best < 0 ? s : `${s.slice(0, best)}\n${s.slice(best + 1)}`;
}

/** A name with what the buttons do, next to somebody's fish. */
export class Tag {
  readonly root: HTMLElement;
  private key = '';
  left = 0;
  x = 960;
  y = 540;
  /** How much higher it hangs than it would like to, because somebody else's is there. */
  lift = 0;
  /** Half of its width (names and keys can be long). */
  half = 230;
  constructor(parent: HTMLElement) {
    this.root = parent.appendChild(el('div', 'br-tag'));
  }
  show(name: string, color: string, a: string, b: string, secs: number): void {
    const key = `${name}|${color}|${a}|${b}`;
    if (key !== this.key) {
      this.key = key;
      this.root.style.setProperty('--team', color);
      const btn = (label: string, c: string | undefined, what: string) => (label ? `<span><em class="btn-dot" style="--c:${c}">${esc(label)}</em>${esc(what)}</span>` : '');
      this.root.innerHTML = `<b>${esc(name)}</b>${btn(a, BTN_COLORS.A, T.dash)}${btn(b, BTN_COLORS.B, T.bubble)}`;
      this.half = [...this.root.children].reduce((w, o) => w + (o as HTMLElement).offsetWidth + 12, -12) / 2;
    }
    this.left = secs;
    this.root.classList.add('on');
  }
  /** Where the fish is now. */
  at(x: number, y: number): void {
    this.x = Math.max(this.half + 20, Math.min(1900 - this.half, x));
    this.y = Math.max(230, Math.min(870, y));
  }
  hide(): void {
    this.left = 0;
    this.root.classList.remove('on');
  }
}

export class Panel {
  readonly tags: Tag[];
  private readonly fill: HTMLElement;
  private readonly thought: HTMLElement;
  private readonly hint: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly rail: HTMLElement;
  private readonly count: HTMLElement;
  private readonly strip: HTMLElement;
  private readonly drain: HTMLElement;
  private readonly was = new Map<HTMLElement, string>();
  private readonly order: string[];
  private thinkT = 0;
  private hintT = 0;
  /** How long the water in front has been on its way out. */
  private gone = -1;
  private done = false;

  constructor(private readonly root: HTMLElement, seed: number) {
    // (each evening its own order, and the same again after a reload)
    const rng = new Rng(seed);
    this.order = [...T.doing];
    for (let i = this.order.length - 1; i > 0; i--) {
      const j = rng.int(0, i);
      [this.order[i], this.order[j]] = [this.order[j], this.order[i]];
    }
    const drops = Array.from({ length: 14 }, (_, i) => `<i style="--x:${4 + ((i * 37) % 92)}%;--s:${14 + ((i * 29) % 40)}px;--d:${(i * 0.43) % 3.4}s;--t:${3.4 + (i % 5) * 0.5}s"></i>`).join('');
    const add = (cls: string, html = '', to = root) => to.appendChild(el('div', cls, html));
    this.fill = add('br-fill', `<div class="sea"><div class="wave a"></div><div class="wave b"></div><div class="deep"></div></div>${drops}`);
    const tags = add('br-tags');
    this.tags = [0, 1, 2, 3].map(() => new Tag(tags));
    this.thought = add('br-thought', `<div class="cloud"><small>${esc(T.cod)}</small><b></b></div><i></i><i></i>`);
    this.hint = add('br-hint', `<span>${esc(T.hint)}</span>`);
    this.strip = add(
      'br-strip',
      `<div class="br-bar"><div class="top"><b>${esc(T.bar)}</b><span class="pct"></span></div><div class="rail"><i></i></div><div class="say"></div></div>
       <div class="br-count"><small></small><b></b></div>
       <div class="br-clock"><small>${esc(T.clock)}</small><b></b></div>`,
    );
    this.bar = this.strip.querySelector('.br-bar')!;
    this.rail = this.strip.querySelector('.rail i')!;
    this.count = this.strip.querySelector('.br-count')!;
    this.drain = add('br-drain', '<div class="edge"></div>');
  }

  /** Written only when it's something new. */
  private text(o: HTMLElement, s: string): void {
    if (this.was.get(o) === s) return;
    this.was.set(o, s);
    o.textContent = s;
  }
  private q(from: HTMLElement, sel: string): HTMLElement {
    return from.querySelector<HTMLElement>(sel)!;
  }

  /** The TV fills with water (`at` once after a reload: then it has been full for a long time). */
  rise(atOnce: boolean): void {
    this.fill.classList.add(atOnce ? 'full' : 'rise');
  }
  /** Now one can see what's in it. */
  clear(): void {
    this.fill.classList.add('clear');
    this.gone = 0;
    this.strip.classList.add('on');
  }
  /** There's no aquarium on this computer: then the word itself has to do. */
  plain(): void {
    this.fill.appendChild(el('div', 'word', `<b>${esc(T.word)}</b><span>${esc(T.sweet)}</span>`));
    this.strip.classList.add('on');
  }
  /** Somebody has pulled the plug. */
  empty(): void {
    this.strip.classList.remove('on');
    this.drain.classList.add('on');
    this.thought.classList.remove('on');
    this.hint.classList.remove('on');
    for (const t of this.tags) t.hide();
  }

  /** `min` = how long the break has lasted, `secs` = the time left (null = nobody has said anything). */
  update(dt: number, min: number, secs: number | null): void {
    const { pct, oops } = progress(min);
    if (!this.done) {
      const shown = pct < 98.6 ? Math.floor(pct).toString() : (Math.floor(pct * 100) / 100).toFixed(pct > 99.5 ? 2 : 1).replace('.', ',');
      this.text(this.q(this.bar, '.pct'), `${shown} %`);
      const w = `${pct.toFixed(1)}%`;
      if (this.was.get(this.rail) !== w) {
        this.was.set(this.rail, w);
        this.rail.style.width = w;
      }
      const s = min * 60;
      this.text(this.q(this.bar, '.say'), oops >= 0 ? T.oops[oops % T.oops.length] : this.order[Math.floor(s / SAY) % this.order.length]);
    }
    const now = new Date();
    this.text(this.q(this.strip, '.br-clock b'), `${now.getHours()}.${String(now.getMinutes()).padStart(2, '0')}`);
    const on = secs !== null && !this.done;
    this.count.classList.toggle('on', on);
    if (on) {
      const s = Math.max(0, Math.ceil(secs));
      this.count.classList.toggle('zero', s === 0);
      this.text(this.q(this.count, 'small'), s ? T.count : T.sit);
      this.text(this.q(this.count, 'b'), s ? `${Math.floor(s / 60)}.${String(s % 60).padStart(2, '0')}` : T.zero);
    }
    // (what nobody sees any more shouldn't go on making waves for an hour)
    if (this.gone >= 0 && (this.gone += dt) > 2.4) {
      this.gone = -1;
      this.fill.remove();
    }
    if (this.thinkT > 0) {
      this.thinkT -= dt;
      if (this.thinkT <= 0) this.thought.classList.remove('on');
    }
    if (this.hintT > 0) {
      this.hintT -= dt;
      if (this.hintT <= 0) this.hint.classList.remove('on');
    }
  }

  /** Suddenly it's all there. */
  complete(): void {
    this.done = true;
    this.strip.classList.add('on');
    this.text(this.q(this.bar, '.pct'), '100 %');
    this.text(this.q(this.bar, '.say'), T.full);
    this.bar.classList.add('done');
    this.rail.style.width = '100%';
    this.count.classList.remove('on');
  }

  /** Two names never lie on top of each other: whoever comes last hangs a step higher. */
  settle(dt: number): void {
    const taken: Tag[] = [];
    for (const t of this.tags) {
      if (t.left <= 0) continue;
      t.left -= dt;
      if (t.left <= 0) {
        t.hide();
        continue;
      }
      let y = t.y;
      for (let k = 0; k < taken.length; k++) for (const o of taken) if (Math.abs(o.x - t.x) < o.half + t.half + 12 && Math.abs(o.y - o.lift - y) < 62) y = o.y - o.lift - 63;
      t.lift += (t.y - y - t.lift) * (taken.length ? 1 - Math.exp(-dt * 10) : 1);
      taken.push(t);
      t.root.style.translate = `${Math.round(t.x)}px ${Math.round(Math.max(150, t.y - t.lift))}px`;
    }
  }

  think(text: string, secs: number): void {
    this.text(this.q(this.thought, 'b'), twoLines(text));
    this.thinkT = secs;
    this.thought.classList.add('on');
  }
  get thinking(): boolean {
    return this.thinkT > 0;
  }
  /** Where the thought comes from. */
  mind(x: number, y: number): void {
    if (this.thinkT <= 0) return;
    const left = x > 960;
    this.thought.classList.toggle('left', left);
    this.thought.style.translate = `${Math.round(Math.max(120, Math.min(1800, x)))}px ${Math.round(Math.max(300, Math.min(760, y)))}px`;
  }
  remind(secs: number): void {
    this.hintT = secs;
    this.hint.classList.toggle('on', secs > 0);
  }
  get reminding(): boolean {
    return this.hintT > 0;
  }

  /** (The scene's root is thrown away with everything in it.) */
  get size(): number {
    return this.root.querySelectorAll('*').length;
  }
}
