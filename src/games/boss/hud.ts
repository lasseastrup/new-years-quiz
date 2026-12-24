import { KEDE_TEKST as T } from '../../content/spil/kede.ts';
import type { Show } from '../../engine/show.ts';
import type { Member } from '../../engine/state.ts';
import { el, esc, formatPoints } from '../../engine/util.ts';
import type { Runner } from './field.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What's written on the screen while they fight KEDEZILLA: everybody's face
//  (grey when they sleep), how many slides are left, a little slide in the
//  corner that announces what it'll do next, and what it mumbles.
// ─────────────────────────────────────────────────────────────────────────────

/** Everybody's face at the top. (They're remembered: take them while loading.) */
export const chipPhoto = (show: Show, m: Member): HTMLCanvasElement => show.photos.photo(m, { crop: 'bust', size: 180, turn: m.team === 'kids' ? 0.35 : -0.35 });

interface Chip {
  r: Runner;
  box: HTMLElement;
  key: string;
}

export class BossHud {
  readonly root = el('div', 'kb');
  private chips: Chip[] = [];
  private number: HTMLElement;
  private fill: HTMLElement;
  private mid: HTMLElement;
  private card: HTMLElement;
  private sub: HTMLElement;
  private subT = 0;
  private shown = 2023;
  private n = 0;
  private bumpT = 0;

  constructor(
    private show: Show,
    private layer: HTMLElement,
    crew: Runner[],
    readonly full: number,
  ) {
    const sides = { kids: el('div', 'kb-side kids'), adults: el('div', 'kb-side adults') };
    for (const r of crew) {
      const box = el('div', 'kb-chip', `<div class="kb-face"></div><b>${esc(r.p.name)}</b><i class="kb-zzz">💤</i><i class="kb-sup"></i>`);
      box.style.setProperty('--c', r.css);
      box.querySelector('.kb-face')!.appendChild(chipPhoto(show, r.p.member));
      sides[r.p.team].appendChild(box);
      this.chips.push({ r, box, key: '' });
    }
    this.mid = el('div', 'kb-mid', `<div class="kb-name">${esc(T.title)}</div><div class="kb-bar"><div class="kb-fill"></div><div class="kb-count"><b></b><span>${esc(T.left)}</span></div></div>`);
    this.fill = this.mid.querySelector('.kb-fill')!;
    this.number = this.mid.querySelector('.kb-count b')!;
    this.root.append(sides.kids, this.mid, sides.adults);
    this.card = el('div', 'kb-slide');
    this.sub = el('div', 'kb-sub');
    layer.classList.add('kede');
    layer.append(this.root, this.card, this.sub, this.streak);
    this.shown = full;
    this.write();
  }

  private write(): void {
    this.number.textContent = formatPoints(Math.max(0, Math.round(this.shown)));
    this.fill.style.width = `${(this.shown / this.full) * 100}%`;
  }

  /** Every frame. `count` = slides left. */
  update(dt: number, count: number): void {
    if (count !== this.shown) {
      const gap = count - this.shown;
      const step = Math.sign(gap) * Math.max(1, Math.abs(gap) * Math.min(1, dt * 9));
      this.shown = Math.abs(step) >= Math.abs(gap) ? count : this.shown + step;
      this.write();
      if (this.bumpT <= 0) {
        this.bumpT = 0.16;
        this.mid.classList.toggle('bump', (this.n = 1 - this.n) === 1);
      }
    }
    this.bumpT -= dt;
    if (this.subT > 0 && (this.subT -= dt) <= 0) this.sub.classList.remove('on');
    for (const c of this.chips) {
      const key = `${c.r.asleep > 0}|${c.r.supers}`;
      if (key === c.key) continue;
      c.key = key;
      c.box.classList.toggle('asleep', c.r.asleep > 0);
      c.box.querySelector('.kb-sup')!.textContent = '🎈'.repeat(c.r.supers);
    }
  }

  /** Somebody else has got this place. */
  seat(r: Runner): void {
    const box = this.chips.find((c) => c.r === r)?.box;
    if (!box) return;
    box.querySelector('b')!.textContent = r.p.name;
    box.querySelector('.kb-face')!.replaceChildren(chipPhoto(this.show, r.p.member));
    this.turn(r);
  }
  /** What everybody steers (null = they're on foot again). */
  roles(of: Map<Runner, string> | null): void {
    for (const c of this.chips) {
      c.box.querySelector('.kb-role')?.remove();
      const icon = of?.get(c.r);
      if (icon) c.box.appendChild(el('i', 'kb-role', icon));
    }
  }
  /** It's somebody's turn. */
  turn(r: Runner): void {
    const box = this.chips.find((c) => c.r === r)?.box;
    if (!box) return;
    box.classList.remove('turn');
    void box.offsetWidth;
    box.classList.add('turn');
  }
  /** So many in a row (0 = it's gone). */
  combo(n: number): void {
    this.streak.classList.toggle('on', n > 2);
    if (n < 3) return;
    this.streak.innerHTML = `${esc(T.combo)} <b>${n}</b>`;
    this.streak.style.setProperty('--n', String(Math.min(1, n / 16)));
    this.streak.classList.remove('b');
    void this.streak.offsetWidth;
    this.streak.classList.add('b');
  }
  private streak = el('div', 'kb-combo');

  /** A slide pushes in from the side: what comes next, and what to do about it. */
  slide(title: string, hint: string, good = false): void {
    this.n0++;
    const old = this.card;
    old.classList.remove('on');
    old.classList.add('gone');
    window.setTimeout(() => old.remove(), 500);
    this.card = el('div', 'kb-slide', `<div class="ks-t">${esc(title)}</div><div class="ks-h ${good ? 'good' : ''}">${esc(hint)}</div><div class="ks-n">${this.n0}</div>`);
    this.layer.appendChild(this.card);
    void this.card.offsetWidth;
    this.card.classList.add('on');
  }
  private n0 = 0;
  clearSlide(): void {
    this.card.classList.remove('on');
    this.card.classList.add('gone');
  }

  /** What the monster says, in Arial. */
  mumble(text: string, secs = 4): void {
    this.sub.innerHTML = `<div>${esc(text)}</div>`;
    void this.sub.offsetWidth;
    this.sub.classList.add('on');
    this.subT = secs;
  }
  /** Where its head is on the screen. */
  mouthAt(x: number, y: number): void {
    this.sub.style.transform = `translate(${Math.min(1270, Math.max(20, x)).toFixed(0)}px, ${Math.min(1000, Math.max(330, y)).toFixed(0)}px)`;
  }
  hush(): void {
    this.sub.classList.remove('on');
    this.subT = 0;
  }
}
