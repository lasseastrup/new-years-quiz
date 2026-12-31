// ─────────────────────────────────────────────────────────────────────────────
//  Kurts fjernbetjening – the page on the host's phone, opened by scanning the
//  QR code on the TV. Four tabs: run the show (Styr), take pictures for it
//  (Kamera), make trouble in it (Kaos), and speak through Kurt (Kurt).
// ─────────────────────────────────────────────────────────────────────────────
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/700.css';
import './remote.css';
import type { TeamId } from '../config.ts';
import type { BoardId } from '../content/boards.ts';
import { esc, flash, get, put, type Tab } from './bits.ts';
import { kamera } from './kamera.ts';
import { kaos } from './kaos.ts';
import { kurt } from './kurt.ts';
import { connect, Flow, link, on, remember, remembered, send, useKey } from './link.ts';
import type { CurveId, RemoteKey, RemoteState } from './protocol.ts';
import { eating, info, openSections, styr } from './styr.ts';

/** Ignore a second tap on "Næste" this soon after the first: in the games, two quick ones stop the game. */
const NEXT_GAP_MS = 450;
/** … and this long, if the TV hasn't answered: two that arrive together would skip a whole part of the show. */
const NO_ANSWER_MS = 3000;
const TIP = 'kurt-tip-lock';

const app = document.getElementById('app')!;
app.innerHTML = '<header id="top"></header><section id="card"></section><section id="act"></section><main id="tabs"></main><nav id="nav"></nav><div id="flash"></div>';

const TABS: { id: string; icon: string; name: string; tab: Tab }[] = [
  { id: 'styr', icon: '🎬', name: 'Styr', tab: styr() },
  { id: 'kamera', icon: '📸', name: 'Kamera', tab: kamera() },
  { id: 'kaos', icon: '😈', name: 'Kaos', tab: kaos() },
  { id: 'kurt', icon: '🤖', name: 'Kurt', tab: kurt() },
];
let open = 'styr';
let lastNext = 0;
/** The number of that tap: the TV says it back when it has obeyed. */
let asked = 0;
let lastToast = 0;
/** A finger is on the slider until then: it must not be replaced under it. */
let held = 0;

for (const t of TABS) {
  t.tab.root.hidden = t.id !== open;
  get(app, '#tabs').append(t.tab.root);
}

// ───────────────────────────── drawing ─────────────────────────────

function render(): void {
  const s = link.conn === 'online' ? link.state : null;
  if (s?.toast && s.toast.id !== lastToast) flash(s.toast.text);
  if (s?.toast) lastToast = s.toast.id;
  // the whole page goes away while there's nothing to steer
  const live = !!s && !s.boot;
  put(get(app, '#top'), top(s));
  put(get(app, '#card'), live ? tip() : card(s));
  if (performance.now() >= held) put(get(app, '#act'), live ? act(s) : '');
  put(get(app, '#nav'), live ? TABS.map((t) => `<button data-tab="${t.id}" class="${t.id === open ? 'on' : ''}"><i>${t.icon}</i>${t.name}</button>`).join('') : '');
  get(app, '#tabs').hidden = !live;
  if (s?.heard === asked) app.classList.remove('asking');
  if (live) for (const t of TABS) t.tab.update(s);
}
on.change = render;
on.trouble = flash;

function top(s: RemoteState | null): string {
  const { conn } = link;
  const dot = { online: 'ok', connecting: 'wait', nogame: 'wait', lost: 'bad', denied: 'bad', noserver: 'bad' }[conn];
  const label = {
    online: 'Forbundet',
    connecting: 'Forbinder …',
    nogame: 'Venter på showet …',
    lost: 'Forbindelsen er væk – prøver igen …',
    denied: 'Mangler koden',
    noserver: 'Ingen forbindelse',
  }[conn];
  const live = s && !s.boot;
  const part = live ? s.part.title : 'Kurts fjernbetjening';
  const sub = s?.game ? `<div class="sub">🎮 ${esc(s.game.title)}</div>` : '';
  const mute = live ? `<button class="icon" data-key="KeyM" aria-label="Lyd til eller fra">${s.muted ? '🔇' : '🔊'}</button>` : '';
  // the other tabs have a small "next" up here
  const next = live && open !== 'styr' && !(s.stop && !s.wand.act) && !eating(s) && !s.panel ? '<button class="icon small-next" data-cmd="next">Næste ▶</button>' : '';
  return `<div class="where"><div class="conn ${dot}"><i></i>${label}</div><div class="part">${esc(part)}</div>${sub}</div>${next}${mute}`;
}

/** Whatever fills the TV right now, with its own buttons. */
function act(s: RemoteState): string {
  const { act: a, waiting } = s.wand;
  if (!a) return waiting ? '<div class="card act"><h2>⏳ Lige om lidt …</h2><p>Kurt taler færdig først.</p></div>' : '';
  const buttons = a.buttons.map((b) => `<button class="${b.kind ?? ''}" data-act="${b.cmd}">${esc(b.label)}</button>`).join('');
  const slider = a.slider === undefined ? '' : `<input type="range" min="0" max="1000" value="${Math.round(a.slider * 1000)}" data-slider>`;
  return `<div class="card act"><h2>${esc(a.title)}</h2>${a.note ? `<p>${esc(a.note)}</p>` : ''}${slider}
    ${buttons ? `<div class="grid two">${buttons}</div>` : ''}
    <button class="wide close" data-act="luk">✖ Luk, og gå tilbage til showet${waiting ? ` (${waiting} venter)` : ''}</button></div>`;
}

const tip = (): string =>
  remembered(TIP) ? '' : `<div class="card tip"><p>💡 Slå <b>Automatisk lås</b> fra på telefonen i aften (Indstillinger → Skærm), så den ikke slukker midt i det hele.</p><button data-tip>OK</button></div>`;

function card(s: RemoteState | null): string {
  switch (link.conn) {
    case 'denied':
      return info(
        'Skriv koden fra TV’et',
        'Scan QR-koden på TV’et med telefonens kamera, eller skriv koden, der står under den. Tryk <b>H</b> på computeren for at se den igen.',
        `<form id="code"><input name="k" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="kode"><button>Forbind</button></form>`,
      );
    case 'noserver':
      return info('Fjernbetjeningen virker kun, når showet kører fra computeren', 'Start showet med <b>npm run dev</b> på computeren, og scan QR-koden på TV’et igen.');
    case 'nogame':
      return info('Showet er ikke åbent', 'Åbn showet i Chrome på computeren. Telefonen forbinder af sig selv.');
    case 'lost':
      return info('Forbindelsen er væk', 'Er telefonen på samme wifi som computeren?');
  }
  if (s?.boot) {
    return info('Klar til at starte', 'Tryk på <b>mellemrum</b> på computerens tastatur for at starte showet – først da må browseren spille lyd. Derefter kan du styre det hele herfra.');
  }
  return info('Forbinder …');
}

function show(id: string): void {
  if (id === open) return;
  for (const t of TABS) {
    if (t.id === open) t.tab.open?.(false);
    t.tab.root.hidden = t.id !== id;
  }
  open = id;
  TABS.find((t) => t.id === id)?.tab.open?.(true);
  window.scrollTo(0, 0);
  render();
}

// ───────────────────────────── taps ─────────────────────────────

app.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLElement>('button, label.file');
  if (!b) return;
  b.classList.add('pressed');
  window.setTimeout(() => b.classList.remove('pressed'), 160);
  const d = b.dataset;
  if (d.tab) return show(d.tab);
  if ('tip' in d) {
    remember(TIP, '1');
    return render();
  }
  if (d.confirm && !window.confirm(d.confirm)) return;
  if (d.key) return void send({ type: 'key', code: d.key as RemoteKey });
  if (d.act) return void send({ type: 'act', cmd: d.act });
  const team = d.team as TeamId;
  switch (d.cmd) {
    case 'next': {
      const now = Date.now();
      if (now - lastNext < (asked && link.state?.heard !== asked ? NO_ANSWER_MS : NEXT_GAP_MS)) return;
      lastNext = now;
      asked = Math.ceil(Math.random() * 1e9);
      app.classList.add('asking');
      window.setTimeout(() => Date.now() - lastNext >= NO_ANSWER_MS && app.classList.remove('asking'), NO_ANSWER_MS + 50);
      void send({ type: 'key', code: 'Space', id: asked }).then((ok) => {
        if (!ok) lastNext = 0; // it never got there: one more tap is fine
      });
      break;
    }
    case 'score':
      void send({ type: 'score', team, delta: Number(d.delta) });
      break;
    case 'joker':
      void send({ type: 'joker', team, delta: Number(d.delta) > 0 ? 1 : -1 });
      break;
    case 'pass':
      void send({ type: 'pass', team });
      break;
    case 'pads':
      void send({ type: 'pads' });
      break;
    case 'fair':
      void send({ type: 'fair', delta: Number(d.delta) > 0 ? 1 : -1 });
      break;
    case 'goto':
      void send({ type: 'goto', index: Number(d.index) });
      break;
    case 'play':
      void send({ type: 'play', board: d.board as BoardId, field: d.field!, real: 'real' in d });
      // (what's on now, and the button that stops it, are at the top)
      window.scrollTo({ top: 0, behavior: 'smooth' });
      break;
    case 'fields':
      void send({ type: 'fields', total: Number(d.total) });
      break;
    case 'fit':
      void send({ type: 'fit' });
      break;
    case 'stop':
      void send({ type: 'stop' });
      break;
    case 'endRound':
      void send({ type: 'endRound' });
      break;
    case 'dessert':
      void send({ type: 'dessert', minutes: d.minutes ? Number(d.minutes) : null });
      break;
    case 'dessertOver':
      void send({ type: 'dessertOver' });
      break;
    case 'curve':
      void send({ type: 'curve', id: d.id as CurveId | 'any' });
      break;
    case 'pause':
      void send({ type: 'pause', on: !link.state?.wand.paused });
      break;
  }
});

/** Dragging the slider: where it is right now, one message at a time. */
let where = -1;
const scrub = new Flow(() => {
  if (where < 0) return null;
  const cmd = { type: 'act', cmd: 'scrub', value: where } as const;
  where = -1;
  return cmd;
});
const isSlider = (e: Event) => 'slider' in ((e.target as HTMLElement).dataset ?? {});
app.addEventListener('input', (e) => {
  if (!isSlider(e)) return;
  where = Number((e.target as HTMLInputElement).value) / 1000;
  held = performance.now() + 2500;
  scrub.poke();
});
app.addEventListener('pointerdown', (e) => {
  if (isSlider(e)) held = performance.now() + 2500;
});
app.addEventListener('change', (e) => {
  if (!isSlider(e)) return;
  // (let go: a moment later the TV has told where it has got to)
  held = performance.now() + 300;
  window.setTimeout(render, 350);
});
window.setInterval(() => {
  // (a finger that only touched it)
  if (held && performance.now() >= held) {
    held = 0;
    render();
  }
}, 500);

// <details> don't bubble 'toggle': listen while it travels down
app.addEventListener(
  'toggle',
  (e) => {
    const det = e.target as HTMLDetailsElement;
    const id = det.dataset?.sec;
    if (!id) return;
    if (det.open) openSections.add(id);
    else openSections.delete(id);
  },
  true,
);

app.addEventListener('submit', (e) => {
  if ((e.target as HTMLElement).id !== 'code') return;
  e.preventDefault();
  const v = String(new FormData(e.target as HTMLFormElement).get('k') ?? '').trim().toLowerCase();
  if (v) useKey(v);
});

// While the phone sleeps, Vite's own line to the page breaks, and then it would
// load the page anew: what one has typed, and a picture that isn't sent yet,
// would be gone. It waits for this first – for ever.
import.meta.hot?.on('vite:ws:disconnect', () => new Promise<void>(() => {}));

connect();
