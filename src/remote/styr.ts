// ─────────────────────────────────────────────────────────────────────────────
//  STYR: what is going on in the show, a big "next", and the host's other keys.
// ─────────────────────────────────────────────────────────────────────────────
import { box, esc, fmt, get, put, TEAMS, type Tab } from './bits.ts';
import type { RemoteState } from './protocol.ts';

export const openSections = new Set<string>();

export function styr(): Tab {
  const root = box('tab', '<section class="teams"></section><section class="now"></section><section class="main"></section><section class="extra"></section><section class="more"></section>');
  return {
    root,
    update(s) {
      put(get(root, '.teams'), teams(s));
      put(get(root, '.now'), now(s));
      put(get(root, '.main'), s.panel ? '' : main(s));
      put(get(root, '.extra'), extra(s));
      put(get(root, '.more'), more(s));
      root.querySelector('.skip')?.classList.toggle('live', s.speaking);
    },
  };
}

function teams(s: RemoteState): string {
  return TEAMS.map((t) => {
    const x = s.teams[t];
    const turn = s.turn === t;
    return `<div class="team ${turn ? 'turn' : ''}" style="--team:${x.color}">
      <div class="tn">${x.emoji} ${esc(x.name)}</div><div class="ts">${fmt(x.score)}</div>
      <div class="tsub">${'🃏'.repeat(Math.min(3, x.jokers))} 🎮 ${esc(x.holder)}</div>
      ${turn ? '<div class="tturn">⭐ har tur</div>' : ''}</div>`;
  }).join('');
}

export const info = (title: string, text = '', extra = '') => `<div class="card"><h2>${title}</h2>${text ? `<p>${text}</p>` : ''}${extra}</div>`;

function now(s: RemoteState): string {
  if (s.panel) return info('Et værtspanel er åbent på TV’et', '', '<button class="wide" data-key="Escape">Luk panelet</button>');
  const playing = 'Holdene spiller med deres controllere. <b>Næste</b> virker igen bagefter.';
  if (s.game) return info(`🎮 ${esc(s.game.title)}`, s.stop ? playing : '');
  if (s.part.id === 'bumper' && s.stop) return info('🏒 Bumperbold', `${playing} Sidder bolden fast, så tryk <b>Ny bold</b>.`);
  if (s.part.id === 'shop' && s.stop) return info('🛒 Kurts butik', 'Holdene handler med deres controllere. Butikken lukker, når begge hold er færdige.');
  if (s.turn) return info(`${s.teams[s.turn].emoji} ${esc(s.teams[s.turn].name)} vælger et felt`, 'De vælger selv med deres controller.');
  return '';
}

function main(s: RemoteState): string {
  // While a game or round is being played, "next" only ends it: that is the stop button's job (it asks first).
  const next = s.stop && !s.wand.act ? '<button class="next" disabled>⏳ I gang …</button>' : '<button class="next" data-cmd="next">Næste ▶</button>';
  return `${next}<div class="row"><button data-key="ArrowLeft">◀ Tilbage</button><button class="skip" data-key="KeyT">🤫 Spring replik over</button></div>`;
}

function extra(s: RemoteState): string {
  const b: string[] = [];
  if (s.newBall) b.push('<button data-key="KeyB">⚽ Ny bold</button>');
  if (s.stop) b.push(`<button class="warn" data-cmd="stop" data-confirm="${esc(s.stop.confirm)}">${esc(s.stop.label)}</button>`);
  if (s.part.id === 'midnight') b.push('<button data-key="KeyS">🕛 Prøv midnat om 15 sek.</button>');
  b.push(`<button data-cmd="pause">${s.wand.paused ? '▶️ Fortsæt showet' : '⏸️ Pause'}</button>`);
  return `<div class="row">${b.join('')}</div>`;
}

function more(s: RemoteState): string {
  const open = (id: string) => (openSections.has(id) ? 'open' : '');
  const points = TEAMS.map((t) => {
    const x = s.teams[t];
    return `<div class="pt" style="--team:${x.color}">
      <div class="pt-name"><span>${x.emoji} ${esc(x.name)}</span><b>${fmt(x.score)}</b></div>
      <div class="row"><button data-cmd="score" data-team="${t}" data-delta="-100">−100</button><button data-cmd="score" data-team="${t}" data-delta="100">+100</button></div>
      <div class="row"><span class="lbl">🃏 Jokere: ${x.jokers}</span><button data-cmd="joker" data-team="${t}" data-delta="-1">−</button><button data-cmd="joker" data-team="${t}" data-delta="1">+</button></div>
      <div class="row"><span class="lbl">🎮 ${esc(x.holder)}</span><button data-cmd="pass" data-team="${t}">Send controlleren videre</button></div>
    </div>`;
  }).join('');
  const end = s.canEndRound
    ? '<button class="warn wide" data-cmd="endRound" data-confirm="Afslut hele runden nu? Felterne, der er tilbage, springes over.">Afslut runden på spillepladen</button>'
    : '';
  const parts = s.parts
    .map((p, i) => `<button class="part-item ${i === s.part.index ? 'cur' : ''}" data-cmd="goto" data-index="${i}" data-confirm="${esc(`Gå til “${p}”?`)}">${i + 1}. ${esc(p)}</button>`)
    .join('');
  return `<details data-sec="points" ${open('points')}><summary>Point, jokere og controller</summary>${points}</details>
    <details data-sec="parts" ${open('parts')}><summary>Gå til en del af showet</summary>${end}<div class="parts">${parts}</div></details>`;
}

