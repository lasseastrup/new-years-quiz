// The ElevenLabs side of `npm run voice -- --elevenlabs`: one line of speech
// at a time with retries, plus the account checks the script makes before it
// spends anything. No dependencies – just Node's fetch.
// API: https://elevenlabs.io/docs/api-reference/text-to-speech/convert
import { StopError } from './openai.mjs';

const BASE = (process.env.ELEVENLABS_BASE_URL || 'https://api.elevenlabs.io').replace(/\/+$/, '');
const KEY = process.env.ELEVENLABS_API_KEY ?? '';
export const VOICE_ID = (process.env.ELEVENLABS_VOICE ?? '').trim();
export const MODEL = (process.env.ELEVENLABS_MODEL ?? '').trim() || 'eleven_v4';
/** Credits per character: the Flash and Turbo models cost half. */
export const CREDITS_PER_CHAR = /flash|turbo/.test(MODEL) ? 0.5 : 1;
export const CONCURRENCY = Math.max(1, Number(process.env.ELEVENLABS_CONCURRENCY) || 2);

/** Voice settings asked for in the environment; the rest stay as the voice has them. */
export const SETTINGS = (() => {
  const out = {};
  for (const [key, env, lo, hi] of [
    ['stability', 'ELEVENLABS_STABILITY', 0, 1],
    ['similarity_boost', 'ELEVENLABS_SIMILARITY', 0, 1],
    ['style', 'ELEVENLABS_STYLE', 0, 1],
    ['speed', 'ELEVENLABS_SPEED', 0.7, 1.2],
  ]) {
    const raw = process.env[env]?.trim().replace(',', '.');
    if (!raw) continue;
    const v = Number(raw);
    if (!Number.isFinite(v) || v < lo || v > hi) {
      console.error(`  ${env}=${process.env[env]} skal være et tal fra ${lo} til ${hi}.`);
      process.exit(1);
    }
    out[key] = v;
  }
  return out;
})();

const HELP = {
  key:
    'Tjek at ELEVENLABS_API_KEY er nøglen fra elevenlabs.io (Developers → API Keys), og at den har\n' +
    'adgang til "Text to Speech". Bruger du en stemme fra Voice Library på en gratis konto? Det tillader\n' +
    'ElevenLabs ikke via API\'et: vælg en af deres egne standardstemmer, eller opgrader til Starter.',
  quota:
    'Vent til dine credits bliver fornyet, eller opgrader på elevenlabs.io (Subscription).\n' +
    'Kør så scriptet igen – det fortsætter, hvor det slap.',
  unusual:
    'Det sker for gratis-konti, når forbindelsen går gennem en VPN, en proxy eller en server i skyen.\n' +
    'Kør scriptet på din egen computer uden VPN, eller brug en betalt konto (Starter er nok).',
  paid:
    'Gratis-konti kan ikke bruge stemmer fra Voice Library via API\'et. Vælg en af ElevenLabs\' egne\n' +
    'standardstemmer (npm run voice -- --elevenlabs --voices viser dem), eller opgrader til Starter.',
  voice:
    'Find stemmen på elevenlabs.io under My Voices og kopiér dens Voice ID. En stemme fra Voice Library\n' +
    'skal først tilføjes til My Voices. npm run voice -- --elevenlabs --voices viser dem, nøglen kan se.',
  model:
    'Prøv en anden model, fx ELEVENLABS_MODEL=eleven_multilingual_v2\n' +
    '(modellerne: https://elevenlabs.io/docs/overview/models).',
  settings: 'Ret eller fjern ELEVENLABS_STABILITY / _SIMILARITY / _STYLE / _SPEED og prøv igen.',
  network:
    'Tjek internetforbindelsen. Kører du det i en cloud-session med proxy, så start det med\n' +
    'NODE_USE_ENV_PROXY=1 foran, ellers går Node uden om proxyen.',
};

/** True when the key is set. Prints a friendly explanation otherwise. */
export function haveElevenKey() {
  if (KEY) return true;
  console.error(
    [
      '',
      '  Der mangler en ElevenLabs-nøgle.',
      '  1. Lav en konto på https://elevenlabs.io og en API-nøgle (Developers → API Keys).',
      '     Giv den adgang til "Text to Speech", og gerne "Voices" og "User" (læse), så scriptet',
      '     kan tjekke stemmen og dine credits, før det bruger nogen.',
      '  2. Vælg en stemme (se README) og kør med nøglen og stemmens Voice ID, fx:',
      '       ELEVENLABS_API_KEY=... ELEVENLABS_VOICE=... npm run voice -- --elevenlabs --sample 6',
      '     (Windows PowerShell:',
      '       $env:ELEVENLABS_API_KEY="..."; $env:ELEVENLABS_VOICE="..."; npm run voice -- --elevenlabs --sample 6)',
      '',
    ].join('\n'),
  );
  return false;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function call(path, { method = 'GET', body } = {}) {
  for (let attempt = 0; ; attempt++) {
    try {
      return await fetch(`${BASE}${path}`, {
        method,
        headers: { 'xi-api-key': KEY, ...(body ? { 'Content-Type': 'application/json' } : {}) },
        body: body ? JSON.stringify(body) : undefined,
      });
    } catch (e) {
      if (attempt >= 3) throw new StopError(`Kan ikke nå ElevenLabs (${e.cause?.code ?? e.message}).`, HELP.network);
      await sleep(1500 * 2 ** attempt);
    }
  }
}

/** What an error answer says: `code` (like "quota_exceeded") and a readable message. */
async function problem(res) {
  const raw = await res.text().catch(() => '');
  let detail = null;
  try {
    const json = JSON.parse(raw);
    detail = json.detail ?? json.error ?? json;
  } catch {
    /* not JSON */
  }
  let code = '';
  let message = '';
  if (Array.isArray(detail)) {
    message = detail.map((d) => [d.loc?.join?.('.'), d.msg].filter(Boolean).join(': ')).join('; ');
  } else if (detail && typeof detail === 'object') {
    code = String(detail.status ?? detail.code ?? detail.type ?? '');
    message = String(detail.message ?? detail.msg ?? '');
  } else if (typeof detail === 'string') {
    message = detail;
  }
  if (!message) message = raw.slice(0, 300) || res.statusText || 'intet svar';
  return { code, message, text: `${code} ${message}`.toLowerCase() };
}

/** Problems that would hit every line stop the whole run instead of failing 400 times. */
function stopIfFatal(status, p, sent = {}) {
  const t = p.text;
  const why = `${status}: ${p.message.replace(/\.\s*$/, '')}`;
  if (/quota|insufficient|not enough credits|credits? (left|remaining)/.test(t)) {
    throw new StopError(`ElevenLabs-kontoen har ikke credits nok til flere repliker (${why}).`, HELP.quota);
  }
  if (/unusual.?activity/.test(t)) {
    throw new StopError(`ElevenLabs har slået gratis-brug fra for den her forbindelse (${why}).`, HELP.unusual);
  }
  if (status === 429 || status >= 500) return; // busy (too many at once, say): worth another try
  if (status === 402 || /paid plan|upgrade|free (tier|users?|plan)/.test(t)) {
    throw new StopError(`ElevenLabs kræver en betalt konto til det her (${why}).`, HELP.paid);
  }
  if (status === 401 || status === 403) throw new StopError(`ElevenLabs afviste nøglen eller adgangen (${why}).`, HELP.key);
  if (status === 404 || /voice.?not.?found|voice_id/.test(t)) {
    throw new StopError(`ElevenLabs kender ikke stemmen "${VOICE_ID}" (${why}).`, HELP.voice);
  }
  if ((status === 400 || status === 422) && sent.voice_settings && /stability|similarity|style|speed|voice_settings/.test(t)) {
    throw new StopError(`ElevenLabs vil ikke have de stemme-indstillinger (${why}).`, HELP.settings);
  }
  if ((status === 400 || status === 422) && /model/.test(t)) {
    throw new StopError(`ElevenLabs kan ikke bruge modellen "${MODEL}" (${why}).`, HELP.model);
  }
}

/** Danish, said out loud – unless the model is one that won't take a language code (learnt on the fly too). */
let language = /multilingual_v2|monolingual/.test(MODEL) ? null : 'da';
let languageNoted = false;
/** The voice settings sent with every line (null: the voice's own). See prepareSettings. */
let voiceSettings = null;

/** One line of Kurt as an mp3 (44.1 kHz, 128 kbit/s). */
export async function speech(text) {
  for (let attempt = 0; ; attempt++) {
    const body = { text, model_id: MODEL };
    if (language) body.language_code = language;
    if (voiceSettings) body.voice_settings = voiceSettings;
    const res = await call(`/v1/text-to-speech/${encodeURIComponent(VOICE_ID)}?output_format=mp3_44100_128`, {
      method: 'POST',
      body,
    });
    if (res.ok) {
      const mp3 = Buffer.from(await res.arrayBuffer());
      if (mp3.length < 500) throw new Error(`svaret var kun ${mp3.length} bytes`);
      return mp3;
    }
    const p = await problem(res);
    if (body.language_code && (res.status === 400 || res.status === 422) && /language/.test(p.text)) {
      language = null;
      if (!languageNoted) {
        languageNoted = true;
        console.log(`  (${MODEL} vil ikke have sproget angivet, så det sendes ikke med. Den hører selv, at det er dansk.)`);
      }
      attempt--;
      continue;
    }
    stopIfFatal(res.status, p, body);
    if ((res.status === 429 || res.status >= 500) && attempt < 8) {
      const after = Number(res.headers.get('retry-after'));
      await sleep(after > 0 ? after * 1000 : 1000 * 2 ** Math.min(attempt, 5) + Math.random() * 500);
      continue;
    }
    throw new Error(`ElevenLabs svarede ${res.status}: ${p.message}`);
  }
}

/** GET some JSON; on an error answer, `{ error: status, ...problem }` instead. */
async function getJson(path) {
  const res = await call(path);
  if (res.ok) return res.json();
  return { error: res.status, ...(await problem(res)) };
}

const missingPermission = (r) => r?.error && /permission/.test(r.text);

/**
 * Before anything is spent: is the voice there, and how many credits are left?
 * Prints what it finds. A wrong key stops here; a key that may not read
 * voices or the account just skips those checks.
 */
export async function checkAccount(needed) {
  const voice = await getJson(`/v1/voices/${encodeURIComponent(VOICE_ID)}`);
  let name = null;
  if (!voice.error) {
    name = voice.name ?? null;
    console.log(`Stemme: ${name ? `"${name}"` : VOICE_ID}${voice.category ? ` (${voice.category})` : ''} · model ${MODEL}`);
  } else if (missingPermission(voice)) {
    console.log(`Stemme: ${VOICE_ID} · model ${MODEL} (nøglen må ikke læse stemmer, så den tjekkes først ved første replik)`);
  } else if (voice.error === 401 || voice.error === 403) {
    stopIfFatal(voice.error, voice);
  } else if (voice.error === 404) {
    console.log(
      `  ⚠ Stemmen ${VOICE_ID} er ikke i My Voices. Er den fra Voice Library, så tilføj den til My Voices på elevenlabs.io.`,
    );
  }

  const sub = await getJson('/v1/user/subscription');
  if (!sub.error && Number.isFinite(sub.character_limit) && Number.isFinite(sub.character_count)) {
    const left = Math.max(0, sub.character_limit - sub.character_count);
    const reset = sub.next_character_count_reset_unix
      ? ` – fornyes ${new Date(sub.next_character_count_reset_unix * 1000).toLocaleDateString('da-DK', { day: 'numeric', month: 'long' })}`
      : '';
    console.log(
      `Konto${sub.tier ? ` (${sub.tier})` : ''}: ${num(sub.character_count)} af ${num(sub.character_limit)} credits brugt, ` +
        `${num(left)} tilbage${reset}.`,
    );
    if (needed > left) {
      console.log(
        `  ⚠ Det her kræver ca. ${num(needed)} credits. Scriptet stopper, når de er brugt – kør det igen, når de er fornyet,\n` +
          '    eller opgrader. Tryk Ctrl+C nu, hvis du hellere vil vente.',
      );
    }
  }
  return { name };
}

/**
 * The settings sent with every line. With nothing asked for in the environment
 * the voice's own settings apply (nothing is sent); otherwise the voice's
 * settings with the asked-for ones changed, so the rest stay as the voice has them.
 */
export async function prepareSettings() {
  if (!Object.keys(SETTINGS).length) return;
  const stored = await getJson(`/v1/voices/${encodeURIComponent(VOICE_ID)}/settings`);
  voiceSettings = stored.error ? { ...SETTINGS } : { ...stored, ...SETTINGS };
}

/** Prints the voices the key can see (My Voices), with their ids. */
export async function listVoices() {
  const res = await getJson('/v1/voices');
  if (res.error) {
    if (missingPermission(res)) {
      console.error('  Nøglen må ikke læse stemmer. Kopiér Voice ID fra My Voices på elevenlabs.io i stedet.');
      return false;
    }
    stopIfFatal(res.error, res);
    console.error(`  ElevenLabs svarede ${res.error}: ${res.message}`);
    return false;
  }
  const voices = [...(res.voices ?? [])].sort(
    (a, b) => String(a.category).localeCompare(String(b.category)) || String(a.name).localeCompare(String(b.name)),
  );
  console.log(`Stemmerne på din ElevenLabs-konto (My Voices), ${voices.length} i alt:`);
  for (const v of voices) {
    const labels = Object.values(v.labels ?? {}).filter(Boolean).join(', ');
    console.log(`  ${String(v.name).slice(0, 28).padEnd(28)} ${v.voice_id}  ${String(v.category ?? '').padEnd(12)} ${labels}`);
  }
  console.log(
    [
      '',
      '"premade" er ElevenLabs\' egne stemmer (de virker også på en gratis konto). Danske stemmer finder du',
      'i Voice Library på elevenlabs.io (filtrér på dansk) – tilføj dem til My Voices, så dukker de op her.',
      'Vælg én og prøv den, fx:',
      '  ELEVENLABS_VOICE=<id> npm run voice -- --elevenlabs --sample 6',
    ].join('\n'),
  );
  return true;
}

export const num = (x) => Math.round(x).toLocaleString('da-DK');
