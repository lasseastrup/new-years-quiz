import { CONFIG, type TeamId } from '../../config.ts';
import { FINALE_TEKST as T } from '../../content/spil/finale.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers, type Member } from '../../engine/state.ts';
import { el, esc } from '../../engine/util.ts';
import { buttonOf, cardPhoto, Handover, type Turn } from '../../ui/handover.ts';
import type { Player } from '../arcade/arcade.ts';
import type { Gear } from './sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What's written on the screen in the finale: whose turn it is, how long is
//  left, who scored – and Kurt TV's frame round the replays. (The score and the
//  faces at the top are the arcade's own bar; this keeps it up to date.)
// ─────────────────────────────────────────────────────────────────────────────

/** The pictures of everybody that will be needed. */
const FACES = {
  /** in the bar at the top */
  bar: { size: 180, turn: 0.35 },
  /** on the big screen */
  star: { size: 512, turn: 0, pose: 'cheer', mood: 'star' },
} as const;
type Face = keyof typeof FACES | 'card' | 'yes';
const ALL: Face[] = ['bar', 'card', 'yes', 'star'];

/** They're taken before the match: a photographer in the middle of a goal would make everything stop for a moment. */
export class Album {
  private readonly pics = new Map<string, HTMLCanvasElement>();
  constructor(private readonly show: Show) {
    for (const m of allMembers()) for (const f of ALL) this.find(m, f);
  }
  private find(m: Member, face: Face): HTMLCanvasElement {
    const key = `${m.team}${m.index}${face}`;
    let c = this.pics.get(key);
    if (!c) {
      if (face === 'card' || face === 'yes') c = cardPhoto(this.show, m, face);
      else {
        const o = FACES[face];
        c = this.show.photos.photo(m, { crop: 'bust', ...o, turn: m.team === 'kids' ? o.turn : -o.turn });
      }
      this.pics.set(key, c);
    }
    return c;
  }
  /** A print of it. */
  get(m: Member, face: Face): HTMLCanvasElement {
    const from = this.find(m, face);
    const c = document.createElement('canvas');
    c.width = from.width;
    c.height = from.height;
    c.getContext('2d')!.drawImage(from, 0, 0);
    return c;
  }
}

export class FinaleHud {
  private readonly clockBox: HTMLElement;
  private readonly tab = el('div', 'fb-tab');
  private readonly big = el('div', 'fb-count');
  private readonly tv = el('div', 'fb-tv');
  private readonly wipeBox = el('div', 'fb-wipe', `<i></i><b>${esc(T.tv)}</b>`);
  private change: Handover | null = null;
  private shown = '';
  private counted = -1;
  private readonly tags = new Map<HTMLElement, { load: number; gear: string }>();

  constructor(
    private readonly show: Show,
    private readonly layer: HTMLElement,
    private readonly root: HTMLElement,
    readonly album: Album,
  ) {
    layer.classList.add('finale');
    this.clockBox = layer.querySelector('.ar-clock')!;
    this.tv.innerHTML = `<div class="fb-logo"><i></i>${esc(T.tv)}</div><div class="fb-rep">${esc(T.replay)}</div><div class="fb-by"></div>`;
    layer.append(this.tab, this.big, this.tv);
    root.append(this.wipeBox);
  }

  // ── the bar ──

  clock(sec: number, still: boolean): void {
    const s = Math.max(0, Math.ceil(sec - 0.001));
    const text = `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
    if (text !== this.shown) {
      this.shown = text;
      this.clockBox.textContent = text;
    }
    this.clockBox.classList.toggle('low', s <= 10 && !still);
    this.clockBox.classList.toggle('still', still);
  }
  /** No clock: whoever scores wins. */
  sudden(): void {
    this.shown = '';
    this.clockBox.classList.remove('low', 'still');
    this.clockBox.textContent = '🏆';
  }
  round(text: string, hot = false): void {
    this.tab.textContent = text;
    this.tab.classList.toggle('on', !!text);
    this.tab.classList.toggle('hot', hot);
  }
  /** Other faces in the bar. */
  crew(team: TeamId, players: Player[]): void {
    const box = this.layer.querySelector(`.ar-team.${team}`);
    if (!box) return;
    box.querySelector('.ar-faces')!.replaceChildren(...players.map((p) => this.album.get(p.member, 'bar')));
    box.querySelector('.ar-who span')!.textContent = players.map((p) => p.name).join(' & ');
  }

  /** The name over a car, with what B does and whether it's ready. */
  tag(p: Player, gear: Gear, load: number): void {
    const was = this.tags.get(p.tag);
    const key = `${p.name}|${gear}`;
    if (was?.gear !== key) {
      p.tag.innerHTML = `<span>${esc(p.name)}</span><i class="fb-gear">${T.gear[gear][0]}</i>`;
      this.tags.set(p.tag, { load: -1, gear: key });
    }
    const now = this.tags.get(p.tag)!;
    const k = Math.round(Math.min(1, load) * 20) / 20;
    if (k === now.load) return;
    now.load = k;
    p.tag.style.setProperty('--load', String(k));
    p.tag.classList.toggle('ready', k >= 1);
  }

  /** Big numbers for the last seconds. */
  count(n: number): void {
    if (n === this.counted) return;
    this.counted = n;
    this.big.innerHTML = n > 0 ? `<b>${n}</b>` : '';
  }

  // ── announcements ──

  /** A new round: its number, its name and what's special about it. */
  banner(over: string, title: string, sub: string, hot = false): HTMLElement {
    const b = el('div', `fb-title ${hot ? 'hot' : ''}`, `<div class="t0">${esc(over)}</div><div class="t1">${esc(title)}</div><div class="t2">${esc(sub)}</div>`);
    this.root.appendChild(b);
    return b;
  }
  out(e: HTMLElement | null, ms = 450): void {
    if (!e) return;
    e.classList.add('out');
    window.setTimeout(() => e.remove(), ms);
  }

  /** Who did it. */
  goal(word: string, color: string, who: Member | null, helper: Member | null, note = ''): HTMLElement {
    const g = el('div', `fb-goal ${word.length > 6 ? 'long' : ''}`, `<div class="g1">${[...word].map((c, i) => `<span style="--i:${i}">${c === ' ' ? '&nbsp;' : esc(c)}</span>`).join('')}</div>`);
    g.style.setProperty('--team', color);
    if (who || note) {
      const row = el('div', 'g2');
      if (who) {
        row.appendChild(this.album.get(who, 'yes'));
        row.appendChild(el('div', '', `<b>${esc(who.name)}</b>${helper ? `<span>${esc(T.assist)} ${esc(helper.name)}</span>` : note ? `<span>${esc(note)}</span>` : ''}`));
      } else row.appendChild(el('div', '', `<b>${esc(note)}</b>`));
      g.appendChild(row);
    }
    this.root.appendChild(g);
    return g;
  }

  // ── television ──

  /** Kurt TV's logo sweeps across: whatever has to be cut can be cut behind it. */
  wipe(): void {
    this.wipeBox.classList.remove('go');
    void this.wipeBox.offsetWidth;
    this.wipeBox.classList.add('go');
    // (outside the 16:9 picture as well, on a screen that has something there)
    this.show.stage.bars(1, '#e0233a', 0.22);
    window.clearTimeout(this.wiped);
    this.wiped = window.setTimeout(() => {
      this.wiped = 0;
      this.outside(0.25);
    }, 430);
  }
  private wiped = 0;
  /** The frame, or the bars, go on outside the 16:9 picture. */
  private outside(secs = 0): void {
    // (what changes behind the logo can be seen when that has passed)
    if (this.wiped || !this.layer.isConnected) return;
    const c = this.layer.classList;
    if (c.contains('tv')) this.show.stage.bars(1, '#1b0f3d', secs);
    else if (c.contains('film')) this.show.stage.bars(1, '#05030d', secs);
    else this.show.stage.bars(0, '', secs);
  }
  replay(on: boolean, by = '', skip = ''): void {
    this.layer.classList.toggle('tv', on);
    this.outside();
    this.tv.querySelector('.fb-by')!.innerHTML = `${by ? `<b>${esc(by)}</b>` : ''}${skip}`;
  }
  /** Black bars, no numbers and no names. */
  film(on: boolean): void {
    this.layer.classList.toggle('film', on);
    this.outside(0.5);
  }

  // ── somebody else's turn ──

  swap(turns: Turn[]): void {
    this.change = new Handover(this.show, this.root, turns, { press: T.check, stick: T.checkStick }, (m, face) => this.album.get(m, face));
    this.layer.classList.add('pit');
  }
  /** Somebody has found their controller. */
  found(p: Player): boolean {
    return this.change?.found(p) ?? false;
  }
  get allFound(): boolean {
    return this.change?.allFound ?? true;
  }
  swapped(): void {
    this.change?.close();
    this.layer.classList.remove('pit');
    this.change = null;
  }

  // ── the end ──

  winner(team: TeamId, a: number, b: number): HTMLElement {
    const cfg = CONFIG.teams[team];
    const w = el('div', 'fb-win', `<div class="w1">${cfg.emoji} ${esc(cfg.name.toUpperCase())}</div><div class="w2">${esc(T.champions)}<b>${a} – ${b}</b></div>`);
    w.style.setProperty('--team', cfg.color);
    this.root.appendChild(w);
    return w;
  }
  /** Nobody lost. */
  allWin(a: number, b: number): HTMLElement {
    const w = el('div', 'fb-win', `<div class="w1">${esc(T.allWin)}</div><div class="w2">${esc(T.allWin2)}<b>${a} – ${b}</b></div>`);
    w.style.setProperty('--team', '#7a2fd0');
    this.root.appendChild(w);
    return w;
  }
  /** Something everybody has to do. */
  together(p: Player): HTMLElement {
    const t = el('div', 'fb-together', `<span>${esc(T.lastPush)}</span>${buttonOf(this.show.input, p, 'A')}`);
    this.root.appendChild(t);
    return t;
  }
  /** Everybody gets one. */
  dispose(): void {
    this.wipeBox.remove();
    this.change?.close();
  }
}
