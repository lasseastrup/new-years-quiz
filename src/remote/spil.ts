// ─────────────────────────────────────────────────────────────────────────────
//  Under STYR: straight into one of the games. While they're choosing a field on
//  the board it counts, as if they had chosen it themselves. At any other time
//  it's just for fun: no points, the board doesn't hear about it, and afterwards
//  the show is back where it was. It says which of the two before it happens.
// ─────────────────────────────────────────────────────────────────────────────
import { BOARDS, LEVELS, WORLD_NAMES, type BoardDef, type Field } from '../content/boards.ts';
import { esc, fmt } from './bits.ts';
import type { RemoteState } from './protocol.ts';

/** These parts of the show carry on when a game for fun is over. The others begin again. */
const CARRY_ON = new Set(['teams', 'board1', 'pause', 'board2']);

/** "Slikland", or how wild the rules are – and the whole of it: "Racerløbet i Slikland". */
function names(game: string, f: Field, row: number): { short: string; full: string } {
  if (f.world) return { short: WORLD_NAMES[f.world].name, full: `${game} ${WORLD_NAMES[f.world].at}` };
  const level = LEVELS[row] ?? `Række ${row + 1}`;
  return { short: level, full: `${game} (${level.toLowerCase()})` };
}

/** What's going to happen: it's asked before it does. */
function question(s: RemoteState, game: string, points: number | null): string {
  if (points !== null) return `Åbn ${game} nu? Det gælder ${fmt(points)} point, som om ${s.chooser} selv havde valgt feltet.`;
  const stop = s.game && s.stop ? ' Det spil, I er i gang med, stopper uden point.' : '';
  const after = CARRY_ON.has(s.part.id) ? `går I tilbage til ”${s.part.title}”` : `begynder ”${s.part.title}” forfra`;
  return `Åbn ${game}, bare for sjov? Ingen får point.${stop} Bagefter ${after}.`;
}

function row(s: RemoteState, board: BoardDef, c: number): string {
  const cat = board.categories[c];
  const fields = cat.fields.map((f, r) => {
    const key = `${c}-${r}`;
    const done = s.played[board.id].includes(key);
    const real = s.picking === board.id && !done;
    const { short, full } = names(cat.name, f, r);
    return `<button class="${real ? 'real' : ''}" data-cmd="play" data-board="${board.id}" data-field="${key}" ${real ? 'data-real' : ''} data-confirm="${esc(question(s, full, real ? board.values[r] : null))}">${esc(short)}<small>${real ? `${fmt(board.values[r])} point` : done ? '✓ spillet' : ''}</small></button>`;
  });
  return `<div class="game" style="--c:${cat.color};--n:${fields.length}"><span><i>${cat.icon}</i>${esc(cat.name)}</span>${fields.join('')}</div>`;
}

export function games(s: RemoteState, open: string): string {
  // (the files are new, but the TV is still showing the page from before: it doesn't know this yet)
  if (!s.played) return '';
  const lead = s.picking
    ? `<b>Dem med point tæller</b>, som om ${esc(s.chooser)} selv havde valgt feltet. Resten er bare for sjov.`
    : 'Lige nu er det bare for sjov: Ingen får point, og spillepladen bliver ikke rørt. Skal det tælle, så vent, til et hold skal vælge et felt.';
  const rounds = Object.values(BOARDS).map((b, i) => `<h3>Runde ${i + 1}</h3>${b.categories.map((_, c) => row(s, b, c)).join('')}`);
  return `<details data-sec="games" ${open}><summary>Åbn et bestemt spil</summary><p class="lead">${lead}</p>${rounds.join('')}</details>`;
}
