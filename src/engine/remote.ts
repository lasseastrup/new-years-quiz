import { CONFIG, type TeamId } from '../config.ts';
import { BOARDS } from '../content/boards.ts';
import { REMOTE_KEYS, type RemoteCmd, type RemoteExtra, type RemoteState, type ServerMsg, type TeamInfo } from '../remote/protocol.ts';
import { fair } from './fair.ts';
import { TEAM_IDS } from './state.ts';
import type { Show } from './show.ts';
import { esc } from './util.ts';

/** `key` values for the host keys the phone presses. */
const KEY_CHAR: Record<string, string> = {
  Space: ' ', ArrowLeft: 'ArrowLeft', KeyT: 't', KeyB: 'b', KeyM: 'm', KeyD: 'd', KeyE: 'e', Escape: 'Escape',
};

/**
 * Kurts fjernbetjening, the show's side. When the show runs from the local
 * server (scripts/phone-remote.mjs), it listens for the host's phone, which
 * presses the same host keys as the keyboard, and it tells the phone what is
 * going on: the part of the show, scores, whose turn. Everything the phone can
 * conjure up is handed on to the magic wand (src/magi/).
 * Anywhere else (GitHub Pages) the server isn't there and nothing happens.
 */
export class Remote {
  /** The phone's address and the secret, once the local server has answered. */
  info: { key: string; url: string | null; alt: string[]; problem: 'host' | 'network' | null; qr: boolean; live?: boolean } | null = null;
  /** Phones connected right now. */
  phones = 0;
  readonly ready: Promise<void>;
  private sent = '';
  /** The last key press the phone has made (it wants to know that it got here). */
  private heard = 0;
  private greeted = false;

  constructor(private show: Show) {
    this.ready = this.start();
  }

  private async start(): Promise<void> {
    try {
      const res = await fetch('./remote-api/info', { cache: 'no-store' });
      if (!res.ok || !res.headers.get('content-type')?.includes('json')) return;
      this.info = await res.json();
    } catch {
      return; // not running from the local server
    }
    const es = new EventSource(`./remote-api/events?role=game&k=${encodeURIComponent(this.info!.key)}`);
    es.onmessage = (e) => {
      try {
        this.onMessage(JSON.parse(e.data) as RemoteCmd | ServerMsg);
      } catch (err) {
        console.warn('Fjernbetjening:', err);
      }
    };
    window.setInterval(() => this.publish(), 250);
  }

  private onMessage(m: RemoteCmd | ServerMsg): void {
    if (m.type === 'remotes') {
      // (only the first time: it comes back every time it has been asleep, and that's nothing to tell everybody in the middle of a game)
      if (m.count && !this.greeted) this.show.hud.toast('📱 Telefonen er forbundet', 2500);
      this.greeted ||= m.count > 0;
      if (m.count < this.phones) this.show.wand.letGo();
      this.phones = m.count;
      this.sent = '';
      for (const s of document.querySelectorAll('.remote-status')) {
        s.textContent = m.count ? '✅ Telefonen er forbundet' : '';
      }
      return;
    }
    if (m.type === 'game' || m.type === 'ping') return;
    // The show starts with a key press on the computer: only that lets the browser play sound.
    if (document.body.dataset.boot) return;
    const state = this.show.state;
    const team = (t: unknown): t is TeamId => TEAM_IDS.includes(t as TeamId);
    switch (m.type) {
      case 'hello':
        this.sent = '';
        break;
      case 'key':
        if ((REMOTE_KEYS as readonly string[]).includes(m.code)) this.press(m.code);
        this.heard = Number(m.id) || 0;
        break;
      case 'score':
        if (team(m.team) && Number.isFinite(m.delta) && Math.abs(m.delta) <= 5000) state.addScore(m.team, Math.round(m.delta), 'host');
        this.show.refreshPanel();
        break;
      case 'joker':
        if (team(m.team)) {
          const t = state.teams[m.team];
          t.jokers = Math.max(0, t.jokers + (m.delta > 0 ? 1 : -1));
          state.save();
        }
        this.show.refreshPanel();
        break;
      case 'pass':
        if (team(m.team)) this.show.passOn(m.team);
        this.show.refreshPanel();
        break;
      case 'pads':
        this.show.mixPads();
        break;
      case 'fair':
        fair.tap(state, m.delta > 0 ? 1 : -1);
        break;
      case 'goto':
        if (Number.isInteger(m.index) && m.index >= 0 && m.index < this.show.scenes.length) {
          this.show.closePanel();
          this.show.goto(m.index);
        }
        break;
      case 'play':
        if (!Object.hasOwn(BOARDS, m.board)) break;
        this.show.closePanel();
        if (!this.show.openGame(m.board, String(m.field), m.real === true)) this.show.hud.whisper('Det kunne ikke lade sig gøre lige nu. Prøv igen om lidt', 3500);
        break;
      case 'fields':
        if (Number.isFinite(m.total)) this.show.plan.setLimit(m.total);
        break;
      case 'fit':
        this.show.plan.fit();
        break;
      case 'stop':
        // "next" twice quickly, like on the keyboard – only while that ends something
        if (this.show.panelOpen || !this.show.current?.hostInfo()?.stop) break;
        this.press('Space');
        window.setTimeout(() => this.press('Space'), 150);
        break;
      case 'endRound':
        if (this.show.panelOpen || !this.show.current?.hostInfo()?.canEndRound) break;
        this.press('KeyE');
        window.setTimeout(() => this.press('KeyE'), 150);
        break;
      case 'dessert':
        if (m.minutes === null || (Number.isFinite(m.minutes) && m.minutes > 0 && m.minutes <= 60)) this.show.current?.dessert(m.minutes);
        break;
      case 'dessertOver':
        this.show.closePanel();
        this.show.current?.dessert('over');
        break;
      default:
        this.show.wand.handle(m);
        break;
    }
    window.setTimeout(() => this.publish(), 50);
  }

  /** Press and release a host key, exactly as if it came from the keyboard (S and E are also controller stand-ins). */
  private press(code: string): void {
    const init = { code, key: KEY_CHAR[code] ?? code, bubbles: true, cancelable: true };
    window.dispatchEvent(new KeyboardEvent('keydown', init));
    window.dispatchEvent(new KeyboardEvent('keyup', init));
  }

  private snapshot(): RemoteState {
    const show = this.show;
    const def = show.scenes[show.index];
    const info = show.current?.hostInfo() ?? null;
    const toast = show.hud.lastToast;
    const teams = {} as Record<TeamId, TeamInfo>;
    for (const t of TEAM_IDS) {
      const c = CONFIG.teams[t];
      const s = show.state.teams[t];
      teams[t] = { name: c.name, emoji: c.emoji, color: c.color, score: s.score, jokers: s.jokers, holder: show.holder(t) };
    }
    return {
      type: 'state',
      heard: this.heard,
      boot: !!document.body.dataset.boot,
      part: { index: show.index, id: def?.id ?? '', title: def?.title ?? '' },
      game: show.subInfo,
      parts: show.scenes.map((s) => s.title),
      teams,
      turn: info?.turn ?? null,
      chooser: info?.chooser ?? '',
      picking: info?.picking ?? null,
      played: { board1: show.plan.playedOn('board1'), board2: show.plan.playedOn('board2') },
      canEndRound: info?.canEndRound ?? false,
      stop: info?.stop ?? null,
      newBall: info?.newBall ?? false,
      fans: info?.fans ?? false,
      secret: info?.secret ?? false,
      curve: info?.curve ?? null,
      dessert: info?.dessert ?? null,
      plan: show.plan.info(),
      fair: info?.secret ? null : fair.info(show.state),
      toast: toast && toast.until > performance.now() ? { id: toast.id, text: toast.text } : null,
      speaking: show.kurt.speaking,
      muted: show.audio.muted,
      panel: document.body.dataset.panel ?? null,
      wand: show.wand.info(),
    };
  }

  /** Send the state to the phones when it has changed. */
  private publish(): void {
    if (!this.info || !this.phones) return;
    const s = JSON.stringify(this.snapshot());
    if (s === this.sent) return;
    this.sent = s;
    this.post(s).catch(() => {
      this.sent = ''; // try again next time
    });
  }

  private post(msg: string): Promise<Response> {
    return fetch(`./remote-api/send?k=${encodeURIComponent(this.info!.key)}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: `{"to":"remote","msg":${msg}}`,
    });
  }

  /** Something besides the state for the phones. False = it didn't get there. */
  async extra(msg: RemoteExtra): Promise<boolean> {
    if (!this.info || !this.phones) return false;
    return this.post(JSON.stringify(msg)).then((r) => r.ok, () => false);
  }

  /** The address of something the phone's camera has sent. */
  media(id: string): string {
    return `./remote-api/media/${encodeURIComponent(id)}?k=${encodeURIComponent(this.info?.key ?? '')}`;
  }

  /** Kurt's own voice for a text the host has typed, if there's a key for it (the text is sent to ElevenLabs). */
  async voice(text: string): Promise<ArrayBuffer | null> {
    if (!this.info?.live) return null;
    try {
      const res = await fetch(`./remote-api/say?k=${encodeURIComponent(this.info.key)}`, { method: 'POST', body: text });
      return res.ok ? await res.arrayBuffer() : null;
    } catch {
      return null;
    }
  }

  /** The QR code for the phone (start screen and help panel). Empty without the local server. */
  qrHtml(): string {
    if (!this.info) return '';
    if (this.info.problem === 'host') return '<div class="remote-qr"><span>📱 Vil du styre showet fra telefonen? Start det med <b>npm run dev</b>.</span></div>';
    if (!this.info.url) return '<div class="remote-qr">📱 Computeren er ikke på et netværk, så telefonen kan ikke forbinde.</div>';
    const page = this.info.url.replace(/remote\.html#.*$/, 'remote');
    const alt = this.info.alt.length ? `<br><small>Virker den ikke: ${this.info.alt.map((u) => esc(u.replace(/remote\.html#.*$/, 'remote'))).join(' · ')}</small>` : '';
    const img = this.info.qr ? '<img src="./remote-api/qr.svg" alt="">' : '';
    const how = this.info.qr
      ? 'Scan koden med telefonens kamera.<br>Telefonen skal være på samme wifi.<small>Eller skriv'
      : 'Telefonen skal være på samme wifi.<small>(Kør <b>npm install</b> for at få en QR-kode.) Skriv';
    return `<div class="remote-qr">${img}
      <div><b>📱 Styr showet fra telefonen</b><br>${how} ${esc(page)} · kode: ${esc(this.info.key)}</small>${alt}
        <div class="remote-status">${this.phones ? '✅ Telefonen er forbundet' : ''}</div></div>
    </div>`;
  }

  /** Add the QR code to an element (the start screen) once the server has answered. */
  async addQr(box: HTMLElement): Promise<void> {
    await this.ready;
    if (box.isConnected && this.info) box.insertAdjacentHTML('beforeend', this.qrHtml());
  }
}
