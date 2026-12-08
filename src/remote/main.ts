// ─────────────────────────────────────────────────────────────────────────────
//  Kurts fjernbetjening – the page on the host's phone.
//  It shows what is going on in the show and presses host keys through the
//  local server (scripts/phone-remote.mjs). Opened by scanning the QR code on
//  the TV; the key in the QR code is remembered on the phone.
// ─────────────────────────────────────────────────────────────────────────────
import '@fontsource/fredoka/500.css';
import '@fontsource/fredoka/700.css';
import './remote.css';
import type { TeamId } from '../config.ts';
import type { ClueInfo, RemoteCmd, RemoteKey, RemoteState } from './protocol.ts';

type Conn = 'connecting' | 'online' | 'nogame' | 'lost' | 'denied' | 'noserver';

const TEAMS: TeamId[] = ['kids', 'adults'];
const STORE = 'kurt-remote-key';
/** Ignore a second tap on "Næste" this soon after the first: in the games, two quick ones stop the game. */
const NEXT_GAP_MS = 450;

const app = document.getElementById('app')!;
app.innerHTML = `<header id="top"></header><section id="teams"></section><section id="card"></section>
  <section id="main"></section><section id="extra"></section><section id="more"></section><div id="flash"></div>`;
const sections = ['top', 'teams', 'card', 'main', 'extra', 'more'] as const;
const shown: Record<string, string> = {};

let key = readKey();
let conn: Conn = 'connecting';
let state: RemoteState | null = null;
let es: EventSource | null = null;
let lastNext = 0;
let lastToast = 0;
const openSections = new Set<string>();

function readKey(): string {
  const fromHash = new URLSearchParams(location.hash.slice(1)).get('k');
  if (fromHash) {
    try {
      localStorage.setItem(STORE, fromHash);
      history.replaceState(null, '', location.pathname); // keep the key out of the address bar
    } catch {
      /* private browsing: keep it in the address instead */
    }
    return fromHash;
  }
  try {
    return localStorage.getItem(STORE) ?? '';
  } catch {
    return '';
  }
}

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const fmt = (n: number) => n.toLocaleString('da-DK');

// ───────────────────────────── connection ─────────────────────────────

function connect(): void {
  es?.close();
  es = null;
  if (!key) {
    conn = 'denied';
    render();
    return;
  }
  if (conn !== 'online') conn = 'connecting';
  render();
  const src = new EventSource(`./remote-api/events?role=remote&k=${encodeURIComponent(key)}`);
  es = src;
  src.onopen = () => void send({ type: 'hello' });
  src.onmessage = (e) => {
    const m = JSON.parse(e.data) as RemoteState | { type: 'game'; online: boolean };
    if (m.type === 'state') {
      buzzAlert(state, m);
      if (m.toast && m.toast.id !== lastToast) flash(m.toast.text);
      if (m.toast) lastToast = m.toast.id;
      state = m;
      conn = 'online';
    } else if (m.type === 'game') {
      if (!m.online) {
        state = null;
        conn = 'nogame';
      } else if (!state) conn = 'nogame'; // the show is there; its first update is on the way
    }
    render();
  };
  src.onerror = () => {
    if (src !== es) return;
    if (src.readyState === EventSource.CLOSED) void diagnose();
    else {
      conn = 'lost'; // the browser tries again by itself
      render();
    }
  };
}

/** The stream was refused: a wrong key, no local server (GitHub Pages), or a hiccup. */
async function diagnose(): Promise<void> {
  try {
    const r = await fetch(`./remote-api/send?k=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: '{}',
    });
    if (r.status === 403) conn = 'denied';
    else if (r.status === 400 || (r.status >= 500 && r.status !== 501)) {
      conn = 'lost'; // the server is there (it answers this empty message with 400): try again
      window.setTimeout(connect, 1500);
    } else conn = 'noserver'; // a plain web server, e.g. GitHub Pages
  } catch {
    conn = 'lost';
    window.setTimeout(connect, 2000);
  }
  render();
}

async function send(cmd: RemoteCmd): Promise<void> {
  try {
    const r = await fetch(`./remote-api/send?k=${encodeURIComponent(key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: 'game', msg: cmd }),
    });
    if (r.status === 403) {
      conn = 'denied';
      render();
    }
  } catch {
    flash('Ingen forbindelse til computeren');
  }
}

/** Buzz the phone when a team buzzes in the emoji round. */
function buzzAlert(before: RemoteState | null, now: RemoteState): void {
  const is = now.clue?.buzzed ?? null;
  if (is && is !== (before?.clue?.buzzed ?? null)) navigator.vibrate?.([80, 60, 80]);
}

// ───────────────────────────── drawing ─────────────────────────────

function render(): void {
  const live = conn === 'online' && state !== null;
  const html: Record<(typeof sections)[number], string> = {
    top: top(),
    teams: live && !state!.boot ? teams(state!) : '',
    card: card(),
    main: live && !state!.boot && !state!.panel ? main(state!) : '',
    extra: live && !state!.boot ? extra(state!) : '',
    more: live && !state!.boot ? more(state!) : '',
  };
  // only touch what changed, so a tap never lands on a button that is being replaced
  for (const id of sections) {
    if (shown[id] === html[id]) continue;
    shown[id] = html[id];
    document.getElementById(id)!.innerHTML = html[id];
  }
  document.querySelector('.skip')?.classList.toggle('live', !!state?.speaking);
}

function top(): string {
  const dot = { online: 'ok', connecting: 'wait', nogame: 'wait', lost: 'bad', denied: 'bad', noserver: 'bad' }[conn];
  const label = {
    online: 'Forbundet',
    connecting: 'Forbinder …',
    nogame: 'Venter på showet …',
    lost: 'Forbindelsen er væk – prøver igen …',
    denied: 'Mangler koden',
    noserver: 'Ingen forbindelse',
  }[conn];
  const s = conn === 'online' ? state : null;
  const part = s && !s.boot ? s.part.title : 'Kurts fjernbetjening';
  const sub = s?.game ? `<div class="sub">🎮 ${esc(s.game.title)}</div>` : '';
  const mute = s && !s.boot ? `<button class="icon" data-key="KeyM" aria-label="Lyd til eller fra">${s.muted ? '🔇' : '🔊'}</button>` : '';
  return `<div class="conn ${dot}"><i></i>${label}</div><div class="part">${esc(part)}</div>${sub}${mute}`;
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

const info = (title: string, text = '', extra = '') => `<div class="card"><h2>${title}</h2>${text ? `<p>${text}</p>` : ''}${extra}</div>`;

function card(): string {
  if (conn === 'denied') {
    return info(
      'Skriv koden fra TV’et',
      'Scan QR-koden på TV’et med telefonens kamera, eller skriv koden, der står under den. Tryk <b>H</b> på computeren for at se den igen.',
      `<form id="code"><input name="k" autocomplete="off" autocapitalize="off" autocorrect="off" spellcheck="false" placeholder="kode"><button>Forbind</button></form>`,
    );
  }
  if (conn === 'noserver') {
    return info('Fjernbetjeningen virker kun, når showet kører fra computeren', 'Start showet med <b>npm run dev</b> på computeren, og scan QR-koden på TV’et igen.');
  }
  if (conn === 'nogame') return info('Showet er ikke åbent', 'Åbn showet i Chrome på computeren. Telefonen forbinder af sig selv.');
  if (conn !== 'online' || !state) return info(conn === 'lost' ? 'Forbindelsen er væk' : 'Forbinder …', conn === 'lost' ? 'Er telefonen på samme wifi som computeren?' : '');
  const s = state;
  if (s.boot) {
    return info('Klar til at starte', 'Tryk på <b>mellemrum</b> på computerens tastatur for at starte showet – først da må browseren spille lyd. Derefter kan du styre det hele herfra.');
  }
  if (s.panel) return info('Et værtspanel er åbent på TV’et', '', '<button class="wide" data-key="Escape">Luk panelet</button>');
  if (s.clue) return clueCard(s, s.clue);
  const playing = 'Holdene spiller med deres controllere. <b>Næste</b> virker igen bagefter.';
  if (s.game) return info(`🎮 ${esc(s.game.title)}`, s.stop ? playing : '');
  if (s.part.id === 'bumper' && s.stop) return info('🏒 Bumperbold', `${playing} Sidder bolden fast, så tryk <b>Ny bold</b>.`);
  if (s.part.id === 'shop' && s.stop) return info('🛒 Kurts butik', 'Holdene handler med deres controllere. Butikken lukker, når begge hold er færdige.');
  if (s.turn) return info(`${s.teams[s.turn].emoji} ${esc(s.teams[s.turn].name)} vælger et felt`, 'De vælger selv med deres controller.');
  return '';
}

function clueCard(s: RemoteState, c: ClueInfo): string {
  const icon = { mcq: '❓', claim: '🤥', emoji: '🤔' }[c.kind];
  const team = (t: TeamId) => s.teams[t];
  let status = 'Svaret er vist';
  let judge = '';
  if (c.kind === 'mcq') {
    if (c.phase === 'question' && c.team) status = `${team(c.team).emoji} ${esc(team(c.team).name)} svarer …`;
    else if (c.phase === 'locked') status = 'Svaret er låst …';
  } else if (c.kind === 'claim') {
    if (c.phase === 'vote') status = 'Holdene stemmer …';
  } else if (c.phase === 'emojis') {
    status = 'Emojierne kommer …';
  } else if (c.phase === 'open') {
    const out = c.out.length ? ` ${c.out.map((t) => esc(team(t).name)).join(' og ')} har svaret forkert.` : '';
    status = `Venter på en buzzer …${out}<br><small>Næste viser svaret, uden point.</small>`;
  } else if (c.phase === 'buzzed' && c.buzzed) {
    const t = team(c.buzzed);
    status = `<b class="buzz" style="--team:${t.color}">${t.emoji} ${esc(t.name.toUpperCase())} SVARER!</b>`;
    judge = '<div class="judge"><button class="right" data-key="KeyR">✔ Rigtigt</button><button class="wrong" data-key="KeyF">✘ Forkert</button></div>';
  }
  const who = c.team ? `<div class="who">${team(c.team).emoji} ${esc(team(c.team).name)}s spørgsmål</div>` : '';
  return `<div class="card clue ${c.kind}">
    <div class="label">${icon} ${esc(c.label)}</div>${who}
    <div class="q">${esc(c.question)}</div>
    <div class="answer"><span>Rigtigt svar (kun på din telefon)</span>${esc(c.answer)}</div>
    <div class="status">${status}</div>${judge}</div>`;
}

function main(s: RemoteState): string {
  // While a game or round is being played, "next" only ends it: that is the stop button's job (it asks first).
  const next = s.stop
    ? '<button class="next" disabled>⏳ I gang …</button>'
    : '<button class="next" data-cmd="next">Næste ▶</button>';
  return `${next}<div class="row"><button data-key="ArrowLeft">◀ Tilbage</button><button class="skip" data-key="KeyT">🤫 Spring replik over</button></div>`;
}

function extra(s: RemoteState): string {
  const b: string[] = [];
  if (s.newBall) b.push('<button data-key="KeyB">⚽ Ny bold</button>');
  if (s.stop) b.push(`<button class="warn" data-cmd="stop" data-confirm="${esc(s.stop.confirm)}">${esc(s.stop.label)}</button>`);
  if (s.part.id === 'midnight') b.push('<button data-key="KeyS">🕛 Prøv midnat om 15 sek.</button>');
  return b.length ? `<div class="row">${b.join('')}</div>` : '';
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

let flashTimer = 0;
function flash(text: string): void {
  const f = document.getElementById('flash')!;
  f.textContent = text;
  f.classList.add('on');
  window.clearTimeout(flashTimer);
  flashTimer = window.setTimeout(() => f.classList.remove('on'), 2200);
}

// ───────────────────────────── taps ─────────────────────────────

app.addEventListener('click', (e) => {
  const b = (e.target as HTMLElement).closest<HTMLButtonElement>('button');
  if (!b || b.closest('form')) return;
  const d = b.dataset;
  if (d.confirm && !window.confirm(d.confirm)) return;
  navigator.vibrate?.(12);
  b.classList.add('pressed');
  window.setTimeout(() => b.classList.remove('pressed'), 160);
  if (d.key) {
    void send({ type: 'key', code: d.key as RemoteKey });
    return;
  }
  const team = d.team as TeamId;
  switch (d.cmd) {
    case 'next': {
      const now = Date.now();
      if (now - lastNext < NEXT_GAP_MS) return;
      lastNext = now;
      void send({ type: 'key', code: 'Space' });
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
    case 'goto':
      void send({ type: 'goto', index: Number(d.index) });
      break;
    case 'stop':
      void send({ type: 'stop' });
      break;
    case 'endRound':
      void send({ type: 'endRound' });
      break;
  }
});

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
  e.preventDefault();
  const v = String(new FormData(e.target as HTMLFormElement).get('k') ?? '').trim().toLowerCase();
  if (!v) return;
  key = v;
  try {
    localStorage.setItem(STORE, v);
  } catch {
    /* private browsing */
  }
  conn = 'connecting';
  connect();
});

// a phone that wakes up, or comes back to the page, reconnects straight away
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && es?.readyState !== EventSource.OPEN && conn !== 'denied') connect();
});
window.addEventListener('online', () => connect());

connect();
