import '../styles/faces.css';
import { CONFIG, type TeamId } from '../config.ts';
import type { Show } from '../engine/show.ts';
import { el } from '../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The family's own figures as cut-out heads: on the scoreboard, on the fields
//  somebody has won, and over the games. They're all the same pictures, so each
//  only has to be taken once.
// ─────────────────────────────────────────────────────────────────────────────

export type Who = { team: TeamId; index: number };

/** Head and shoulders, turned towards the middle of the screen. */
export const face = (show: Show, m: Who): HTMLCanvasElement => show.photos.photo(m, { crop: 'bust', size: 180, turn: m.team === 'kids' ? 0.35 : -0.35 });

/** Several of them next to each other (styles/faces.css). */
export function faces(show: Show, who: readonly Who[]): HTMLElement {
  const row = el('span', `faces n${who.length}`);
  who.forEach((m, i) => {
    const one = el('span', 'face');
    one.style.setProperty('--team', CONFIG.teams[m.team].color);
    one.style.setProperty('--i', String(i));
    one.appendChild(face(show, m));
    row.appendChild(one);
  });
  return row;
}

/** A copy of a piece of the page, with its pictures. (The browser's own copy leaves every canvas empty.) */
export function cloneWithPictures(node: HTMLElement): HTMLElement {
  const copy = node.cloneNode(true) as HTMLElement;
  const from = node.querySelectorAll('canvas');
  copy.querySelectorAll('canvas').forEach((c, i) => c.getContext('2d')!.drawImage(from[i], 0, 0));
  return copy;
}
