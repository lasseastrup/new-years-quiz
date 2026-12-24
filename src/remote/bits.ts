// Small things all the tabs on the phone use.
import { CONFIG, type TeamId } from '../config.ts';
import { link } from './link.ts';
import type { RemoteState } from './protocol.ts';

export interface Tab {
  readonly root: HTMLElement;
  update(s: RemoteState): void;
  /** The tab is opened or left. */
  open?(on: boolean): void;
}

export const TEAMS: TeamId[] = ['kids', 'adults'];
export const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
export const fmt = (n: number) => n.toLocaleString('da-DK');

export function box(cls: string, html = ''): HTMLElement {
  const d = document.createElement('div');
  d.className = cls;
  d.innerHTML = html;
  return d;
}

/** Find a piece that is known to be there. */
export const get = <T extends Element = HTMLElement>(root: ParentNode, sel: string): T => root.querySelector<T>(sel)!;

/** innerHTML, but only when it's something else than last time (so a tap never lands on a button that is being replaced). */
const last = new WeakMap<Element, string>();
export function put(at: Element, html: string): void {
  if (last.get(at) === html) return;
  last.set(at, html);
  at.innerHTML = html;
}

export const PEOPLE = TEAMS.flatMap((t) => CONFIG.teams[t].members.map((name, i) => ({ key: `${t}${i}`, name, color: CONFIG.teams[t].color })));

let flashTimer = 0;
export function flash(text: string, ms = Math.max(2200, text.length * 75)): void {
  const f = document.getElementById('flash')!;
  f.textContent = text;
  f.classList.add('on');
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => f.classList.remove('on'), ms);
}

/** The whole family in a row: tap to choose one or more. */
export class People {
  readonly root = box('people');
  readonly chosen = new Set<string>();
  /** `none`: a button for "nobody in particular", and then there's only one at a time. */
  constructor(private readonly none?: string) {
    this.root.addEventListener('click', (e) => {
      const b = (e.target as HTMLElement).closest<HTMLElement>('[data-who]');
      if (!b) return;
      const who = b.dataset.who!;
      const was = this.chosen.has(who);
      if (none) this.chosen.clear();
      if (who && !was) this.chosen.add(who);
      else this.chosen.delete(who);
      this.draw();
    });
    this.draw();
  }
  clear(): void {
    this.chosen.clear();
    this.draw();
  }
  draw(): void {
    const one = (key: string, name: string, color: string, inner: string, on: boolean) =>
      `<button class="person ${on ? 'on' : ''}" data-who="${key}" style="--team:${color}"><i>${inner}</i>${esc(name)}</button>`;
    put(
      this.root,
      (this.none ? one('', this.none, 'var(--yellow)', '🎲', this.chosen.size === 0) : '') +
        PEOPLE.map((p) => one(p.key, p.name, p.color, link.faces[p.key] ? `<img src="${link.faces[p.key]}" alt="">` : esc(p.name[0] ?? '?'), this.chosen.has(p.key))).join(''),
    );
  }
}
