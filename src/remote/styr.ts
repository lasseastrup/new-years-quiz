// ─────────────────────────────────────────────────────────────────────────────
//  STYR: what is going on in the show, a big "next", and the host's other keys.
// ─────────────────────────────────────────────────────────────────────────────
import { box, esc, fmt, get, put, TEAMS, type Tab } from './bits.ts';
import type { DessertInfo, RemoteState } from './protocol.ts';

export const openSections = new Set<string>();
/** The score is a secret in the finale: a tap on it, and it's shown for a moment. */
let peek = 0;
const hush = (s: RemoteState): boolean => s.secret && performance.now() > peek;

export function styr(): Tab {
  const root = box('tab', '<section class="alarm"></section><section class="alarmgo"></section><section class="teams"></section><section class="now"></section><section class="main"></section><section class="extra"></section><section class="time"></section><section class="more"></section>');
  let last: RemoteState | null = null;
  const show = () => last && put(get(root, '.teams'), teams(last));
  get(root, '.teams').addEventListener('click', () => {
    if (!last?.secret) return;
    peek = performance.now() + 3500;
    show();
    window.setTimeout(show, 3600);
  });
  return {
    root,
    update(s) {
      last = s;
      put(get(root, '.alarm'), s.alarm ? `<div class="card alarmcard"><h2>🕛 ${clock(s.alarm.left)} til midnat</h2><p>${s.alarm.jump === null ? 'Gå til nedtællingen, når I er klar. Bagefter kommer I tilbage hertil.' : `Showet går selv til nedtællingen om <b>${s.alarm.jump}</b> sek.`}</p></div>` : '');
      put(get(root, '.alarmgo'), s.alarm ? `<div class="row"><button class="hot" data-cmd="midnight">🕛 Til nedtællingen</button>${s.alarm.jump === null ? '' : '<button data-cmd="stay">Bliv her</button>'}</div>` : '');
      put(get(root, '.teams'), teams(s));
      put(get(root, '.now'), now(s));
      put(get(root, '.main'), s.panel ? '' : main(s));
      put(get(root, '.extra'), extra(s));
      put(get(root, '.time'), time(s));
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
      <div class="tn">${x.emoji} ${esc(x.name)}</div><div class="ts">${hush(s) ? '🤫' : fmt(x.score)}</div>
      <div class="tsub">${hush(s) ? 'Hemmeligt! Tryk for at kigge' : `${'🃏'.repeat(Math.min(3, x.jokers))} 🎮 ${esc(x.holder)}`}</div>
      ${turn ? '<div class="tturn">⭐ har tur</div>' : ''}</div>`;
  }).join('');
}

/** 754 → 12:34 */
const clock = (s: number) => {
  const [h, m] = [Math.floor(s / 3600), Math.floor(s / 60) % 60];
  return `${h ? `${h}:${String(m).padStart(2, '0')}` : m}:${String(Math.floor(s) % 60).padStart(2, '0')}`;
};

export const info = (title: string, text = '', extra = '') => `<div class="card"><h2>${title}</h2>${text ? `<p>${text}</p>` : ''}${extra}</div>`;

function now(s: RemoteState): string {
  if (s.panel) return info('Et værtspanel er åbent på TV’et', '', '<button class="wide" data-key="Escape">Luk panelet</button>');
  const playing = 'Holdene spiller med deres controllere. <b>Næste</b> virker igen bagefter.';
  if (s.game) return info(`🎮 ${esc(s.game.title)}`, s.stop ? playing : '');
  if (s.part.id === 'bumper' && s.stop) return info('🏒 Bumperbold', `${playing} Sidder bolden fast, så tryk <b>Ny bold</b>.`);
  if (s.part.id === 'shop' && s.stop) return info('🛒 Kurts butik', 'Holdene handler med deres controllere. Butikken lukker, når begge hold er færdige.');
  if (s.clock) {
    const c = s.clock;
    if (c.left <= 0) return info(c.rehearsal ? '🎬 Det var en prøve' : '🎆 Godt nytår!', c.back ? `<b>Næste</b> går tilbage til ${esc(c.back)}.` : 'Tag det helt roligt. Raketterne virker stadig.');
    const moved = c.shift ? ` Midnat er flyttet <b>${c.shift > 0 ? '+' : '−'}${Math.abs(c.shift)} sek.</b>` : '';
    return info(`🕛 ${clock(c.left)} til midnat${c.rehearsal ? ' (prøve)' : ''}`, `Passer uret ikke med klokkerne i fjernsynet, så flyt midnat et sekund ad gangen.${moved}`);
  }
  if (s.dessert) return dessert(s.dessert);
  if (s.turn) return info(`${s.teams[s.turn].emoji} ${esc(s.teams[s.turn].name)} vælger et felt`, 'De vælger selv med deres controller.');
  return '';
}

/** They're eating, and nobody knows how long that takes. */
function dessert(d: DessertInfo): string {
  if (d.over) return info('🐟 Pausen er slut', 'Runde 2 begynder om et øjeblik.');
  if (d.left === null) return info(`🍰 Pause: dessert <small>(${d.minutes} min.)</small>`, 'Den slutter ikke af sig selv. Du kan sætte en nedtælling på TV’et, så alle kan nå at blive klar.');
  if (d.left > 0) return info(`⏳ Runde 2 om ${clock(d.left)}`, 'Når tiden er gået, lyder der en gong. Runden begynder først, når du siger til.');
  return info('🔔 Gongen har lydt', 'Sidder alle klar? Så tryk på <b>Pausen er slut</b>.');
}
function dessertMain(d: DessertInfo): string {
  const count = `<div class="row"><button data-cmd="dessert" data-minutes="5">Runde 2 om 5 min.</button><button data-cmd="dessert" data-minutes="10">Runde 2 om 10 min.</button>${d.left === null ? '' : '<button data-cmd="dessert">Fortryd</button>'}</div>`;
  return `${count}<button class="next" data-cmd="dessertOver" data-confirm="Er pausen slut? Så begynder runde 2.">🐟 Pausen er slut</button>`;
}
/** "Next" would end the break: that has a button of its own, which asks first. */
export const eating = (s: RemoteState): boolean => !!s.dessert && !s.dessert.over && !s.wand.act;

function main(s: RemoteState): string {
  // While a game or round is being played, "next" only ends it: that is the stop button's job (it asks first).
  const next = eating(s) ? dessertMain(s.dessert!) : s.stop && !s.wand.act ? '<button class="next" disabled>⏳ I gang …</button>' : '<button class="next" data-cmd="next">Næste ▶</button>';
  return `${next}<div class="row"><button data-key="ArrowLeft">◀ Tilbage</button><button class="skip" data-key="KeyT">🤫 Spring replik over</button></div>`;
}

function extra(s: RemoteState): string {
  const b: string[] = [];
  const time: string[] = [];
  if (s.newBall) b.push('<button data-key="KeyB">⚽ Ny bold</button>');
  if (s.stop) b.push(`<button class="warn" data-cmd="stop" data-confirm="${esc(s.stop.confirm)}">${esc(s.stop.label)}</button>`);
  if (s.clock) {
    if (s.clock.left > 0) time.push('<button data-cmd="clock" data-delta="-1">⏪ 1 sek. før</button>', '<button data-cmd="clock" data-delta="1">⏩ 1 sek. senere</button>');
    if (s.clock.left > 150 || s.clock.left < 0 || s.clock.rehearsal) b.push('<button data-key="KeyS" data-confirm="Prøv midnat nu? Så ser alle ved TV’et hele fyrværkeriet på forhånd.">🎬 Prøv midnat om 15 sek.</button>');
  }
  // (all of them are under Kaos: this is the quick one)
  if (s.curve?.live && !s.wand.act) time.push(`<button data-cmd="curve" data-id="${s.curve.on ?? 'any'}">${s.curve.on ? '✋ Stop kurvebolden' : '🎲 Kast en kurvebold'}</button>`);
  // (during dessert it is a pause already)
  if (!s.dessert || s.wand.paused) b.push(`<button data-cmd="pause">${s.wand.paused ? '▶️ Fortsæt showet' : '⏸️ Pause'}</button>`);
  return `${time.length ? `<div class="row">${time.join('')}</div>` : ''}<div class="row">${b.join('')}</div>`;
}

/** Will they be finished before midnight? And how long is the round going to be? */
function time(s: RemoteState): string {
  const p = s.plan;
  if (!p || s.alarm) return '';
  const fields = (n: number) => (n === 1 ? '1 felt' : `${n} felter`);
  const r = p.round;
  const left = r ? r.limit - r.played : 0;
  const step = r && left > 0
    ? `<p class="lead">Runden slutter efter <b>${fields(left)}</b> mere${r.limit < r.all ? '' : ' (alle)'}.</p>
      <div class="row"><button data-cmd="fields" data-total="${r.limit - 1}" ${left > 1 ? '' : 'disabled'}>− 1 felt</button><button data-cmd="fields" data-total="${r.limit + 1}" ${r.limit < r.all ? '' : 'disabled'}>+ 1 felt</button></div>`
    : '';
  const fit = p.fit ? '<button class="hot wide" data-cmd="fit">✂️ Gør runderne kortere, så det passer</button>' : '';
  return `<div class="card plan ${p.mood ?? ''}"><h2>⏱️ Færdig ca. kl. ${p.end}</h2>${p.advice ? `<p>${esc(p.advice)}</p>` : ''}${fit}${step}</div>`;
}

/** Kurt's secret: who gets a little help in the games. */
function fairPlay(s: RemoteState, open: string): string {
  if (!s.fair) return '';
  const { k, own, follows, less, more } = s.fair;
  const n = Math.abs(k);
  const who = esc(s.teams[k > 0 ? 'kids' : 'adults'].name);
  const how = n < 0.2 ? 'Ingen får hjælp' : `${who} får ${n < 0.65 ? 'lidt hjælp' : n < 1.25 ? 'hjælp' : 'ekstra hjælp'}`;
  const kids = esc(s.teams.kids.name);
  const mine = own ? ` <b>Du har selv skruet ${own > 0 ? 'op' : 'ned'}.</b>` : '';
  return `<details data-sec="fair" ${open}><summary>Fair play: ${how}</summary>
      <p class="lead">${follows ? 'Kurt skruer selv op og ned efter stillingen, så det er spændende længst muligt. Men du kan give et skub.' : 'Er det for let eller for svært for nogen? Så skru lidt her.'} Det gælder fra næste spil, og Kurt siger det ikke til nogen.${mine}</p>
      <div class="row"><button data-cmd="fair" data-delta="-1" ${less ? '' : 'disabled'}>− ${kids}: mindre hjælp</button><button data-cmd="fair" data-delta="1" ${more ? '' : 'disabled'}>+ ${kids}: mere hjælp</button></div></details>`;
}

function more(s: RemoteState): string {
  const open = (id: string) => (openSections.has(id) ? 'open' : '');
  const points = TEAMS.map((t) => {
    const x = s.teams[t];
    return `<div class="pt" style="--team:${x.color}">
      <div class="pt-name"><span>${x.emoji} ${esc(x.name)}</span><b>${s.secret ? '🤫' : fmt(x.score)}</b></div>
      <div class="row"><button data-cmd="score" data-team="${t}" data-delta="-100">−100</button><button data-cmd="score" data-team="${t}" data-delta="100">+100</button></div>
      <div class="row"><span class="lbl">🃏 Jokere: ${x.jokers}</span><button data-cmd="joker" data-team="${t}" data-delta="-1">−</button><button data-cmd="joker" data-team="${t}" data-delta="1">+</button></div>
      <div class="row"><span class="lbl">🎮 ${esc(x.holder)}</span><button data-cmd="pass" data-team="${t}">Send controlleren videre</button></div>
    </div>`;
  }).join('');
  const end = s.canEndRound
    ? '<button class="warn wide" data-cmd="endRound" data-confirm="Afslut hele runden nu? Felterne, der er tilbage, springes over.">Afslut runden på spillepladen</button>'
    : '';
  const parts = s.parts
    .map((p, i) => `<button class="part-item ${i === s.part.index ? 'cur' : ''}" data-cmd="goto" data-index="${i}" data-confirm="${esc(`Gå til ”${p}”?`)}"><span>${i + 1}. ${esc(p)}</span><i>${s.plan?.starts[i] ?? ''}</i></button>`)
    .join('');
  return `<details data-sec="points" ${open('points')}><summary>Point, jokere og controller</summary>${points}<button class="wide" data-cmd="pads">🎮 Controllerne er byttet om</button></details>${fairPlay(s, open('fair'))}
    <details data-sec="parts" ${open('parts')}><summary>Tidsplan, og gå til en del af showet</summary>${end}<div class="parts">${parts}</div></details>`;
}

