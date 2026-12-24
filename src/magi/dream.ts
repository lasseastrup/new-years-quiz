import { CONFIG, type TeamId } from '../config.ts';
import { MAGI_TEKST as T, VITSER } from '../content/magi.ts';
import type { Script } from '../engine/script.ts';
import { el, esc, formatPoints, shuffle } from '../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT KURT DREAMS: a cloud over his head with jokes, electric sheep that he
//  counts the way a computer does it (1, 10, 11, 100 …), and points.
// ─────────────────────────────────────────────────────────────────────────────

/** Puffs round the edge of the cloud: where (0–1) and how big (pixels). */
const PUFFS: [number, number, number][] = [
  [0.1, 0.52, 190], [0.17, 0.26, 200], [0.36, 0.13, 220], [0.58, 0.12, 200], [0.78, 0.2, 210], [0.92, 0.45, 180],
  [0.86, 0.74, 190], [0.68, 0.88, 200], [0.47, 0.9, 190], [0.26, 0.82, 200], [0.12, 0.74, 150],
];

const WOOL: [number, number, number][] = [[34, 46, 17], [48, 34, 18], [64, 36, 18], [76, 48, 16], [62, 58, 17], [44, 60, 16], [55, 48, 20]];
const wool = (extra: string) => WOOL.map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" ${extra}/>`).join('');
const SHEEP = `<svg viewBox="-8 -4 136 100"><g fill="none" stroke="#3b3563" stroke-width="4.5" stroke-linecap="round" stroke-linejoin="round">
  <path d="M20 50q-18 0-16-18"/><path d="M-3 32h14v-9h-14z" fill="#3b3563"/><path d="M0 22v-7M8 22v-7"/>
  <path class="lg" d="M42 72l6 4-9 4 9 4-6 5"/><path class="lg" d="M70 72l6 4-9 4 9 4-6 5"/></g>
  <g stroke="#3b3563" stroke-width="9">${wool('')}</g><g fill="#fff">${wool('')}</g>
  <path d="M98 24v-11" stroke="#3b3563" stroke-width="4"/><circle cx="98" cy="9" r="5" fill="#ff5a96"/>
  <rect x="78" y="24" width="42" height="34" rx="11" fill="#23263c"/>
  <g fill="#5ff8ff"><circle cx="91" cy="39" r="4.4"/><circle cx="107" cy="39" r="4.4"/></g><path d="M94 48q5 4 10 0" fill="none" stroke="#5ff8ff" stroke-width="3" stroke-linecap="round"/></svg>`;
const FENCE = `<svg class="fence" viewBox="0 0 120 100"><g fill="#c98f5a" stroke="#3b3563" stroke-width="4" stroke-linejoin="round"><path d="M4 42h112v12H4zM4 68h112v12H4z"/><path d="M22 100V26l9-10 9 10v74zM80 100V26l9-10 9 10v74z"/></g></svg>`;

export class Dream {
  readonly root: HTMLElement;
  private readonly body = el('div', 'in');
  private readonly trail = [0, 1, 2].map((i) => el('i', `pa-bubble b${i}`));
  private jokes: [string, string][] = [];
  /** How many sheep he has got to tonight. */
  private sheep = 0;
  private on = false;

  constructor(layer: HTMLElement) {
    this.root = el('div', 'pa-cloud', PUFFS.map(([x, y, r], i) => `<i style="left:${x * 100}%;top:${y * 100}%;width:${r}px;height:${r}px;animation-delay:${-i * 0.7}s"></i>`).join('') + '<u></u>');
    this.root.append(this.body);
    layer.append(...this.trail, this.root);
  }

  get open(): boolean {
    return this.on;
  }

  /** Where his head is in the picture: small bubbles rise from it. */
  aim(x: number, y: number): void {
    this.trail.forEach((b, i) => {
      const k = 0.16 + i * 0.3;
      // (a curve from his forehead to the cloud's lower right corner)
      const [cx, cy] = [660, 330];
      b.style.translate = `${(x + (cx - x) * k - 20).toFixed(1)}px ${(y + (cy - y) * k - Math.sin(k * Math.PI) * 46 - 20).toFixed(1)}px`;
    });
  }

  private show(on: boolean): void {
    this.on = on;
    this.root.classList.toggle('on', on);
    this.trail.forEach((b, i) => {
      b.style.transitionDelay = `${on ? i * 0.12 : (2 - i) * 0.08}s`;
      b.classList.toggle('on', on);
    });
  }
  /** (a new picture in the same cloud) */
  private fill(cls: string, inner: string): void {
    this.body.className = `in ${cls}`;
    this.body.innerHTML = inner;
  }
  hide(): void {
    this.show(false);
  }

  /** `enough` = the host wants the next one (or somebody has begun to play). */
  async joke(s: Script, enough: () => boolean): Promise<void> {
    if (!this.jokes.length) this.jokes = shuffle([...VITSER]);
    const [q, a] = this.jokes.pop()!;
    this.fill('joke', `<b>${esc(q)}</b><em><s></s><s></s><s></s></em>`);
    this.show(true);
    await s.pause(3.4 + q.length * 0.1, enough);
    if (enough()) return this.close(s);
    this.body.classList.add('told');
    this.body.querySelector('em')!.outerHTML = `<strong>${esc(a)}</strong>`;
    await s.pause(7.5, enough);
    await this.close(s);
  }

  /** Electric sheep over a fence, counted in ones and noughts. */
  async count(s: Script, enough: () => boolean, n = 6): Promise<void> {
    this.fill('sheep', `<small>${esc(T.pauseSheep)}</small><code>${this.sheep.toString(2)}</code><div class="field">${FENCE}</div>`);
    const field = this.body.querySelector('.field')!;
    const code = this.body.querySelector('code')!;
    this.show(true);
    await s.pause(1.2, enough);
    for (let i = 0; i < n && !enough(); i++) {
      const w = el('div', 'one', SHEEP);
      field.append(w);
      let counted = false;
      s.aside(() =>
        s.glide(3.1, (k) => {
          const x = -150 + k * 860;
          // the jump, and small steps before and after it
          const j = Math.max(0, Math.min(1, (x - 150) / 260));
          const hop = Math.sin(j * Math.PI) * 92;
          const step = j > 0 && j < 1 ? 0 : Math.abs(Math.sin(k * 26)) * 9;
          w.style.transform = `translate(${x.toFixed(1)}px, ${(-hop - step).toFixed(1)}px) rotate(${j > 0 && j < 1 ? ((j - 0.5) * 34).toFixed(1) : 0}deg)`;
          if (j >= 0.5 && !counted) {
            counted = true;
            code.textContent = (++this.sheep).toString(2);
            code.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 260, easing: 'ease-out' });
          }
          if (k === 1) w.remove();
        }, (k) => k),
      );
      await s.pause(1.75, enough);
    }
    await s.pause(1.6, enough);
    await this.close(s);
  }

  /** The score, as one sees it when one's asleep. */
  async points(s: Script, enough: () => boolean, scores: Record<TeamId, number>): Promise<void> {
    const side = (t: TeamId) => `<div style="--c:${CONFIG.teams[t].color}"><span>${CONFIG.teams[t].emoji} ${esc(CONFIG.teams[t].name)}</span><b>${formatPoints(scores[t])}</b></div>`;
    this.fill('points', `<small>${esc(T.pauseScore)}</small><div class="two">${side('kids')}${side('adults')}</div>`);
    this.show(true);
    await s.pause(9, enough);
    await this.close(s);
  }

  private async close(s: Script): Promise<void> {
    this.show(false);
    await s.pause(0.6);
  }
}
