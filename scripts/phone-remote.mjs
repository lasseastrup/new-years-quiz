// ─────────────────────────────────────────────────────────────────────────────
//  Kurts fjernbetjening – værten styrer showet fra sin telefon.
//
//  When the show runs from this computer (`npm run dev` or `npm run preview`),
//  this Vite plugin turns the local server into a tiny message relay:
//
//    phone  ──POST /remote-api/send──▶  server  ──event stream──▶  the show
//    phone  ◀──event stream──  server  ◀──POST /remote-api/send──  the show
//
//  Pictures and clips from the phone's camera go the same way, except that they
//  wait here (in memory, never on the disk) until the show fetches them:
//
//    phone  ──POST /remote-api/upload──▶  server  ◀──GET /remote-api/media/<id>──  the show
//
//  The show prints a QR code with the phone address and a secret key. Only a
//  phone that knows the key can send commands, and only this computer can ask
//  for the key. Nothing leaves the local network; no internet is needed.
//  On GitHub Pages none of this exists, and the show simply has no remote.
//
//  One exception, and only if the host switches it on: with an ElevenLabs key
//  in .env, Kurt can say what the host types in his own voice. That text is
//  sent to ElevenLabs (POST /remote-api/say).
// ─────────────────────────────────────────────────────────────────────────────
import './env.mjs'; // ELEVENLABS_API_KEY from .env, if there is one
import { randomBytes } from 'node:crypto';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { networkInterfaces } from 'node:os';

/**
 * The QR code library. If `npm install` wasn't run after an update it is
 * missing: the show must still start, and the phone can still connect with
 * the address and the code (just no QR picture).
 * @type {Promise<typeof import('uqr') | null>}
 */
const qrLib = import('uqr').catch(() => null);

const API = '/remote-api/';
/** (Vite shows any file in this folder to anyone on the wifi, except the ones that end in .key and a few more.) */
const KEY_FILE = new URL('../node_modules/.cache/phone-remote.key', import.meta.url);
const PAGE = 'remote.html';

/** What the camera may send, the most it may weigh, and how many are kept (the oldest go first). */
const CAMERA = {
  photo: { types: ['image/jpeg', 'image/png', 'image/webp'], most: 15e6, keep: 40 },
  clip: { types: ['video/mp4', 'video/quicktime', 'video/webm'], most: 250e6, keep: 3 },
};

// ── Kurt's own voice for whatever the host types (off unless there's a key) ──
const ELEVEN_KEY = (process.env.ELEVENLABS_API_KEY ?? '').trim();
const ELEVEN_URL = (process.env.ELEVENLABS_BASE_URL ?? '').trim().replace(/\/+$/, '') || 'https://api.elevenlabs.io'; // (only for tests)
/** The same voice as his ready-made lines. */
function kurtsVoice() {
  try {
    const v = JSON.parse(readFileSync(new URL('../public/voice-elevenlabs/voice.json', import.meta.url), 'utf8'));
    if (/^\w+$/.test(v.voice)) return { id: v.voice, model: String(v.model ?? ''), settings: v.settings ?? {} };
  } catch {
    /* no ready-made lines from ElevenLabs */
  }
  const id = (process.env.ELEVENLABS_VOICE ?? '').trim();
  return /^\w+$/.test(id) ? { id, model: (process.env.ELEVENLABS_MODEL ?? '').trim() || 'eleven_v4', settings: {} } : null;
}

/** The secret in the QR code. Kept between restarts, so a scanned phone keeps working. */
function loadKey() {
  try {
    const k = readFileSync(KEY_FILE, 'utf8').trim();
    if (/^[a-z0-9]{8,}$/.test(k)) return k;
  } catch {
    /* first run */
  }
  const abc = 'abcdefghijkmnpqrstuvwxyz23456789';
  const k = [...randomBytes(10)].map((b) => abc[b % abc.length]).join('');
  try {
    mkdirSync(new URL('.', KEY_FILE), { recursive: true });
    writeFileSync(KEY_FILE, k);
  } catch {
    /* read-only folder: a new key per start is fine too */
  }
  return k;
}

/**
 * This computer's addresses on the local network, best guess first: home
 * Wi-Fi/Ethernet ranges before virtual adapters (WSL, Docker, VPNs).
 */
export function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(networkInterfaces())) {
    for (const a of list ?? []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      const ip = a.address;
      let score = 0;
      if (ip.startsWith('192.168.')) score += 3;
      else if (ip.startsWith('10.')) score += 2;
      else if (/^172\.(1[6-9]|2\d|3[01])\./.test(ip)) score += 1;
      if (/wi-?fi|wlan|wireless|^en\d|^eth\d|ethernet/i.test(name)) score += 2;
      if (/vethernet|virtual|vmware|vbox|docker|^br-|^veth|tailscale|zerotier|utun|wsl|hyper-v/i.test(name)) score -= 5;
      out.push({ ip, score });
    }
  }
  return out.sort((a, b) => b.score - a.score).map((a) => a.ip);
}

/** False when the server only listens on this computer (`vite` without `--host`): no phone can reach it then. */
function listensOnNetwork(server) {
  const a = server?.httpServer?.address();
  if (!a || typeof a === 'string') return true;
  return a.address !== '::1' && !a.address.startsWith('127.');
}

/** Requests from this computer itself (the show), not from a phone. */
function isLocal(addr) {
  const ip = String(addr ?? '').replace(/^::ffff:/, '');
  if (ip === '127.0.0.1' || ip === '::1') return true;
  return Object.values(networkInterfaces()).some((list) => list?.some((a) => a.address === ip));
}

export function phoneRemote() {
  const key = loadKey();
  /** @type {Record<'game' | 'remote', Set<import('node:http').ServerResponse>>} */
  const clients = { game: new Set(), remote: new Set() };
  let lastState = null;
  let server = null;
  /** @type {Map<string, { kind: 'photo' | 'clip', type: string, data: Buffer }>} */
  const media = new Map();
  const voice = ELEVEN_KEY ? kurtsVoice() : null;

  /** Write to an event stream, unless the phone or the show has just gone. */
  const write = (res, text) => {
    if (!res.destroyed && !res.writableEnded) res.write(text);
  };
  const push = (res, msg) => write(res, `data: ${JSON.stringify(msg)}\n\n`);
  const broadcast = (role, msg) => {
    for (const res of clients[role]) push(res, msg);
  };
  const presence = () => {
    broadcast('game', { type: 'remotes', count: clients.remote.size });
    broadcast('remote', { type: 'game', online: clients.game.size > 0 });
  };
  const heartbeat = setInterval(() => {
    for (const set of Object.values(clients)) for (const res of set) write(res, ': ping\n\n');
  }, 15000);
  heartbeat.unref?.();
  // An iPhone that has been locked can keep a dead line "open" for ages. The page
  // can't hear the pings above, but it can hear these, so silence means something.
  const pulse = setInterval(() => broadcast('remote', { type: 'ping' }), 5000);
  pulse.unref?.();

  const phoneUrl = (port) => lanAddresses().map((ip) => `http://${ip}:${port}/${PAGE}#k=${key}`);

  /** @type {typeof import('uqr') | null} */
  let qr = null;

  /** @type {import('vite').Connect.NextHandleFunction} */
  const handle = (req, res, next) => {
    const url = new URL(req.url ?? '/', 'http://x');
    if (url.pathname === '/remote' || url.pathname === '/remote/') {
      res.writeHead(302, { Location: `/${PAGE}` });
      res.end();
      return;
    }
    if (!url.pathname.startsWith(API)) return next();
    const what = url.pathname.slice(API.length);
    const local = isLocal(req.socket.remoteAddress);

    // ── only for the show on this computer: the key and the QR code ──
    if (what === 'info' || what === 'qr.svg') {
      if (!local) return deny(res, 403);
      const open = listensOnNetwork(server);
      const urls = open ? phoneUrl(req.socket.localPort) : [];
      if (what === 'info') {
        const problem = !open ? 'host' : urls.length ? null : 'network';
        return json(res, { key, url: urls[0] ?? null, alt: urls.slice(1), problem, qr: !!qr, live: !!voice });
      }
      if (!urls.length || !qr) return deny(res, 404);
      res.writeHead(200, { 'Content-Type': 'image/svg+xml', 'Cache-Control': 'no-store' });
      res.end(qr.renderSVG(urls[0], { ecc: 'M', border: 2 }));
      return;
    }
    if (url.searchParams.get('k') !== key) return deny(res, 403);

    // ── the event stream: commands to the show, state to the phones ──
    if (what === 'events' && req.method === 'GET') {
      const role = url.searchParams.get('role') === 'game' ? 'game' : 'remote';
      res.writeHead(200, {
        'Content-Type': 'text/event-stream; charset=utf-8',
        'Cache-Control': 'no-cache, no-transform',
        Connection: 'keep-alive',
        'X-Accel-Buffering': 'no',
      });
      res.on('error', () => clients[role].delete(res));
      write(res, 'retry: 1000\n\n');
      clients[role].add(res);
      if (role === 'remote' && lastState) push(res, lastState);
      presence();
      req.on('close', () => {
        clients[role].delete(res);
        if (role === 'game' && clients.game.size === 0) lastState = null;
        presence();
      });
      return;
    }

    // ── a message for the other side ──
    if (what === 'send' && req.method === 'POST') {
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (c) => {
        body += c;
        if (body.length > 100_000) req.destroy();
      });
      req.on('end', () => {
        let m;
        try {
          m = JSON.parse(body);
        } catch {
          return deny(res, 400);
        }
        if ((m?.to !== 'game' && m?.to !== 'remote') || typeof m.msg !== 'object' || !m.msg) return deny(res, 400);
        if (m.to === 'remote' && m.msg.type === 'state') lastState = m.msg;
        broadcast(m.to, m.msg);
        res.writeHead(204);
        res.end();
      });
      return;
    }

    // ── a picture or a clip from the phone's camera ──
    if (what === 'upload' && req.method === 'POST') {
      const type = String(req.headers['content-type'] ?? '').split(';')[0].trim().toLowerCase();
      const kind = Object.keys(CAMERA).find((k) => CAMERA[k].types.includes(type));
      if (!kind) return deny(res, 415);
      const { most, keep } = CAMERA[kind];
      const parts = [];
      let size = 0;
      req.on('data', (c) => {
        size += c.length;
        if (size > most) {
          deny(res, 413);
          req.destroy();
        } else parts.push(c);
      });
      req.on('end', () => {
        if (!size || size > most) return;
        const id = randomBytes(8).toString('hex');
        media.set(id, { kind, type, data: Buffer.concat(parts) });
        const same = [...media].filter(([, m]) => m.kind === kind);
        for (const [old] of same.slice(0, Math.max(0, same.length - keep))) media.delete(old);
        json(res, { id });
      });
      return;
    }
    if (what.startsWith('media/') && req.method === 'GET') return serve(req, res, media.get(what.slice(6)));

    // ── something for Kurt to say, in his own voice (only the show may ask, and only with a key in .env) ──
    if (what === 'say' && req.method === 'POST') {
      if (!local) return deny(res, 403);
      if (!voice) return deny(res, 501);
      let text = '';
      req.setEncoding('utf8');
      req.on('data', (c) => {
        text += c;
        if (text.length > 2000) req.destroy();
      });
      req.on('end', () => void speak(voice, text, res));
      return;
    }
    deny(res, 404);
  };

  /** Tell the host where the phone page is, right under Vite's own addresses. */
  const announce = (s) => {
    server = s;
    const print = s.printUrls.bind(s);
    s.printUrls = () => {
      print();
      if (!listensOnNetwork(s)) {
        console.log('\n  📱 Fjernbetjening: start med "npm run dev", så telefonen kan forbinde (serveren lytter kun på denne computer).\n');
        return;
      }
      const port = s.httpServer?.address()?.port;
      const urls = port ? phoneUrl(port) : [];
      if (!urls.length) {
        console.log('\n  📱 Fjernbetjening: computeren er ikke på et netværk, så telefonen kan ikke forbinde.\n');
        return;
      }
      console.log(`\n  📱 Fjernbetjening (scan med telefonen, på samme wifi):\n  ${urls[0]}\n`);
      if (qr) console.log(qr.renderUnicodeCompact(urls[0], { border: 1 }).replace(/^/gm, '  '));
      else console.log('  (Kør "npm install" for at få en QR-kode. Indtil da: skriv adressen på telefonen.)');
      for (const u of urls.slice(1)) console.log(`  Virker den ikke, så prøv: ${u}`);
      console.log('');
    };
  };

  return {
    name: 'kurt-phone-remote',
    async configureServer(server) {
      qr = await qrLib;
      server.middlewares.use(handle);
      announce(server);
    },
    async configurePreviewServer(server) {
      qr = await qrLib;
      server.middlewares.use(handle);
      announce(server);
    },
  };
}

/**
 * A picture or a clip. A video player asks for a clip bit by bit, and jumps
 * around in it, so it must be able to get just a part.
 */
function serve(req, res, m) {
  if (!m) return deny(res, 404);
  const head = {
    // (what an iPhone calls "quicktime" is the same thing as mp4 inside, but only mp4 is played without asking)
    'Content-Type': m.type === 'video/quicktime' ? 'video/mp4' : m.type,
    'Cache-Control': 'no-store',
    'Accept-Ranges': 'bytes',
    'X-Content-Type-Options': 'nosniff',
  };
  const size = m.data.length;
  const r = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
  if (r && (r[1] || r[2])) {
    const from = r[1] ? Number(r[1]) : Math.max(0, size - Number(r[2]));
    const to = r[1] && r[2] ? Math.min(size - 1, Number(r[2])) : size - 1;
    if (from > to) {
      res.writeHead(416, { 'Content-Range': `bytes */${size}` });
      return res.end();
    }
    res.writeHead(206, { ...head, 'Content-Range': `bytes ${from}-${to}/${size}`, 'Content-Length': to - from + 1 });
    return res.end(m.data.subarray(from, to + 1));
  }
  res.writeHead(200, { ...head, 'Content-Length': size });
  res.end(m.data);
}

/** One typed line in Kurt's voice, as an mp3. No answer within a few seconds: then the computer's own voice says it. */
async function speak(voice, text, res) {
  try {
    const body = { text, model_id: voice.model };
    if (!/multilingual_v2|monolingual/.test(voice.model)) body.language_code = 'da';
    if (Object.keys(voice.settings).length) body.voice_settings = voice.settings;
    const r = await fetch(`${ELEVEN_URL}/v1/text-to-speech/${voice.id}?output_format=mp3_44100_128`, {
      method: 'POST',
      headers: { 'xi-api-key': ELEVEN_KEY, 'Content-Type': 'application/json', Accept: 'audio/mpeg' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(9000),
    });
    if (!r.ok) throw new Error(`${r.status} ${(await r.text()).slice(0, 200)}`);
    const mp3 = Buffer.from(await r.arrayBuffer());
    res.writeHead(200, { 'Content-Type': 'audio/mpeg', 'Cache-Control': 'no-store', 'Content-Length': mp3.length });
    res.end(mp3);
  } catch (e) {
    console.warn(`  Kurts egen stemme svarede ikke (${e instanceof Error ? e.message : e}).`);
    deny(res, 502);
  }
}

function json(res, data) {
  res.writeHead(200, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(data));
}

function deny(res, code) {
  res.writeHead(code, { 'Content-Type': 'text/plain' });
  res.end(String(code));
}
