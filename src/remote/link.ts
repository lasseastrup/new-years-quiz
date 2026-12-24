// ─────────────────────────────────────────────────────────────────────────────
//  The phone's line to the show, through the local server (scripts/phone-remote.mjs).
//  The key in the QR code is remembered on the phone.
// ─────────────────────────────────────────────────────────────────────────────
import type { RemoteCmd, RemoteExtra, RemoteState, ServerMsg } from './protocol.ts';

export type Conn = 'connecting' | 'online' | 'nogame' | 'lost' | 'denied' | 'noserver';

const STORE = 'kurt-remote-key';

let key = readKey();
let es: EventSource | null = null;
/** When the computer last said something. It says "ping" every five seconds (SILENCE ms without a word: the line is dead). */
let heard = 0;
const SILENCE = 12_000;

export const link = {
  conn: 'connecting' as Conn,
  state: null as RemoteState | null,
  /** Everybody's figure ("kids0" → a picture). */
  faces: {} as Record<string, string>,
};

/** Set by the page. */
export const on = {
  change: () => {},
  /** What's on the TV, as a small picture (only while the phone has asked for it). */
  tv: (_jpg: string) => {},
  trouble: (_text: string) => {},
};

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
  return remembered(STORE) ?? '';
}

/** localStorage, which may be shut (private browsing). */
export function remembered(name: string): string | null {
  try {
    return localStorage.getItem(name);
  } catch {
    return null;
  }
}
export function remember(name: string, value: string): void {
  try {
    localStorage.setItem(name, value);
  } catch {
    /* private browsing: then it's forgotten */
  }
}

/** The code typed in by hand. */
export function useKey(k: string): void {
  key = k;
  remember(STORE, k);
  link.conn = 'connecting';
  connect();
}

const address = (what: string) => `./remote-api/${what}${what.includes('?') ? '&' : '?'}k=${encodeURIComponent(key)}`;

function become(conn: Conn): void {
  link.conn = conn;
  on.change();
}

export function connect(): void {
  es?.close();
  es = null;
  if (!key) return become('denied');
  if (link.conn !== 'online') become('connecting');
  const src = new EventSource(address('events?role=remote'));
  es = src;
  heard = Date.now();
  src.onopen = () => void send({ type: 'hello' });
  src.onmessage = (e) => {
    heard = Date.now();
    const m = JSON.parse(e.data) as RemoteState | RemoteExtra | ServerMsg;
    if (m.type === 'tv') return on.tv(m.jpg);
    if (m.type === 'faces') {
      link.faces = m.faces;
      return on.change();
    }
    if (m.type === 'state') {
      link.state = m;
      return become('online');
    }
    if (m.type !== 'game') return;
    if (!m.online) {
      link.state = null;
      become('nogame');
    } else if (!link.state) become('nogame'); // the show is there; its first update is on the way
  };
  src.onerror = () => {
    if (src !== es) return;
    if (src.readyState === EventSource.CLOSED) void diagnose();
    else become('lost'); // the browser tries again by itself
  };
}

/** The stream was refused: a wrong key, no local server (GitHub Pages), or a hiccup. */
async function diagnose(): Promise<void> {
  let conn: Conn = 'lost';
  let again = 0;
  try {
    const r = await fetch(address('send'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
    if (r.status === 403) conn = 'denied';
    else if (r.status === 400 || (r.status >= 500 && r.status !== 501)) again = 1500; // the server is there (it answers this empty message with 400)
    else conn = 'noserver'; // a plain web server, e.g. GitHub Pages
  } catch {
    again = 2000;
  }
  if (again) window.setTimeout(connect, again);
  become(conn);
}

/** False when it didn't get there (and then the host has been told). */
export async function send(cmd: RemoteCmd): Promise<boolean> {
  try {
    const r = await fetch(address('send'), {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ to: 'game', msg: cmd }),
      // (a "next" that has been hanging in the air for long is better forgotten)
      signal: AbortSignal.timeout?.(5000),
    });
    if (r.ok) return true;
    if (r.status === 403) {
      become('denied');
      return false;
    }
  } catch {
    /* no wifi, or it took too long */
  }
  on.trouble('Ingen forbindelse til computeren');
  return false;
}

/**
 * For a finger that moves: one message at a time, and while it's on its way the
 * next one collects everything that happens in the meantime. So a slow wifi
 * makes the line coarser, never late.
 */
export class Flow {
  private busy = false;
  private more = false;
  /** `next` gives what there is to send right now (null = nothing). `lost`: it didn't get there, and what's new since then is sent in a moment. */
  constructor(private readonly next: () => RemoteCmd | null, private readonly lost?: () => void) {}

  poke(): void {
    if (this.busy) {
      this.more = true;
      return;
    }
    // (busy already now: a long line pokes again from in there, and its pieces must arrive in order)
    this.busy = true;
    const cmd = this.next();
    if (!cmd) {
      this.busy = this.more = false;
      return;
    }
    void send(cmd).then((ok) => {
      if (!ok && this.lost) {
        this.lost();
        this.more = true;
      }
      // (not more often than the TV can show it)
      window.setTimeout(() => {
        this.busy = false;
        if (this.more) {
          this.more = false;
          this.poke();
        }
      }, ok ? 24 : 1000);
    });
  }
}

/** The most a clip may weigh (see CAMERA in scripts/phone-remote.mjs). */
export const MOST = 250e6;
export const TOO_BIG = 'Det fylder for meget. Prøv med et kortere klip.';

/** A picture or a clip on its way to the computer. Gives back its id. (XMLHttpRequest, because fetch can't tell how far it is.) */
export function upload(file: Blob, type: string, progress: (k: number) => void): Promise<string> {
  return new Promise((ok, no) => {
    const x = new XMLHttpRequest();
    x.open('POST', address('upload'));
    x.setRequestHeader('Content-Type', type);
    x.upload.onprogress = (e) => e.lengthComputable && progress(e.loaded / e.total);
    x.onload = () => {
      if (x.status === 200) {
        try {
          return ok((JSON.parse(x.responseText) as { id: string }).id);
        } catch {
          /* not from our server */
        }
      }
      no(new Error(x.status === 413 ? TOO_BIG : x.status === 415 ? 'Den slags fil kan showet ikke vise.' : 'Det kom ikke frem. Prøv igen.'));
    };
    x.onerror = () => no(new Error('Ingen forbindelse til computeren.'));
    x.send(file);
  });
}

// A phone that wakes up, or comes back to the page, gets a new line: the old one
// may be dead although it says it's open. (Not in the very first moment: there
// an iPhone can let a request hang.)
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && link.conn !== 'denied') window.setTimeout(connect, 300);
});
window.setInterval(() => {
  if (document.visibilityState !== 'visible' || link.conn === 'denied' || link.conn === 'noserver') return;
  if (Date.now() - heard > SILENCE) connect();
}, 1000);
window.addEventListener('online', () => connect());
