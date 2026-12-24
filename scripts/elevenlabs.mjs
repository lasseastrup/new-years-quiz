// The ElevenLabs side of `npm run voice -- --elevenlabs`, on ElevenLabs' own SDK
// (@elevenlabs/elevenlabs-js): one line of speech at a time with retries, plus the
// account checks the script makes before it spends anything.
// API: https://elevenlabs.io/docs/api-reference/text-to-speech/convert
import { readFileSync } from 'node:fs';
import { StopError } from './openai.mjs';

const BASE = (process.env.ELEVENLABS_BASE_URL ?? '').trim().replace(/\/+$/, ''); // only for tests
const KEY = process.env.ELEVENLABS_API_KEY ?? '';
/** Kurt's voice: the one asked for, or else the one he already has. */
export const VOICE_ID = (process.env.ELEVENLABS_VOICE ?? '').trim() || voiceNow();
export const MODEL = (process.env.ELEVENLABS_MODEL ?? '').trim() || 'eleven_v4';
/** Credits per character: the Flash and Turbo models cost half, and v4 a little less (measured). */
export const CREDITS_PER_CHAR = /flash|turbo/.test(MODEL) ? 0.5 : /v4/.test(MODEL) ? 0.45 : 1;
export const CONCURRENCY = Math.max(1, Number(process.env.ELEVENLABS_CONCURRENCY) || 2);

/** The voice of the lines that have been recorded, if any. */
function voiceNow() {
  try {
    return JSON.parse(readFileSync(new URL('../public/voice-elevenlabs/voice.json', import.meta.url), 'utf8')).voice ?? '';
  } catch {
    return '';
  }
}

/** Voice settings asked for in the environment (API names); the rest stay as the voice has them. */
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
/** The same settings with the SDK's names. */
const SDK_SETTINGS = Object.fromEntries(
  Object.entries(SETTINGS).map(([k, v]) => [k.replace(/_(\w)/g, (_, c) => c.toUpperCase()), v]),
);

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
      '  2. Læg nøglen i en fil, der hedder .env, i projektmappen (git ignorerer den):',
      '       ELEVENLABS_API_KEY=...',
      '     eller sæt den i terminalen. Vælg en stemme (se README) og kør med dens Voice ID, fx:',
      '       ELEVENLABS_VOICE=... npm run voice -- --elevenlabs --sample 6',
      '     (Windows PowerShell:  $env:ELEVENLABS_VOICE="..."; npm run voice -- --elevenlabs --sample 6)',
      '',
    ].join('\n'),
  );
  return false;
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The SDK, loaded the first time it's needed, so the OpenAI voice works even before `npm install`. */
let sdk = null;
async function client() {
  if (sdk) return sdk;
  let mod;
  try {
    mod = await import('@elevenlabs/elevenlabs-js');
  } catch {
    throw new StopError('ElevenLabs\' SDK (@elevenlabs/elevenlabs-js) er ikke installeret.', 'Kør npm install og prøv igen.');
  }
  sdk = {
    // the SDK's own retries are off: speech() retries itself, and knows which errors aren't worth it
    el: new mod.ElevenLabsClient({ apiKey: KEY, ...(BASE ? { baseUrl: BASE } : {}), maxRetries: 0, timeoutInSeconds: 120 }),
    ElevenLabsError: mod.ElevenLabsError,
    TimeoutError: mod.ElevenLabsTimeoutError,
  };
  return sdk;
}

/**
 * One call through the SDK: `{ value }`, or `{ error }` when ElevenLabs answers
 * with an error (see problem). No answer at all is tried a few times, then the run stops.
 */
async function api(call) {
  const { el, ElevenLabsError, TimeoutError } = await client();
  for (let attempt = 0; ; attempt++) {
    try {
      return { value: await call(el) };
    } catch (e) {
      if (e instanceof ElevenLabsError && e.statusCode) return { error: problem(e) };
      if (!(e instanceof ElevenLabsError) && !(e instanceof TimeoutError)) throw e;
      if (attempt >= 3) {
        throw new StopError(`Kan ikke nå ElevenLabs (${e.cause?.cause?.code ?? e.cause?.code ?? e.message}).`, HELP.network);
      }
      await sleep(1500 * 2 ** attempt);
    }
  }
}

/**
 * For the checks before the run, which may be skipped: an answer the SDK can't
 * read (an account field it doesn't know, say) skips the check; the first line will tell.
 */
async function peek(call) {
  try {
    return await api(call);
  } catch (e) {
    if (e instanceof StopError) throw e;
    return { error: { status: 0, code: '', message: String(e?.message ?? e).split('\n')[0], text: '' } };
  }
}

/** What an error answer says: status, `code` (like "quota_exceeded"), a readable message, and when to retry. */
function problem(e) {
  let detail = e.body;
  if (typeof detail === 'string') {
    try {
      detail = JSON.parse(detail);
    } catch {
      /* not JSON */
    }
  }
  detail = detail?.detail ?? detail?.error ?? detail;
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
  if (!message) message = (typeof e.body === 'string' && e.body.slice(0, 300)) || e.message || 'intet svar';
  const retryAfter = Number(e.rawResponse?.headers?.get?.('retry-after')) || 0;
  return { status: e.statusCode, code, message, text: `${code} ${message}`.toLowerCase(), retryAfter };
}

/** A guest's voice isn't there (any more): only that guest's lines have to do without it. */
export class NoSuchVoice extends Error {}

/** Problems that would hit every line stop the whole run instead of failing 400 times. */
function stopIfFatal(p, sent = {}, voice = VOICE_ID) {
  const { status, text: t } = p;
  const why = `${status}: ${p.message.replace(/\.\s*$/, '')}`;
  if (/quota|insufficient|not enough credits|credits? (left|remaining)/.test(t)) {
    throw new StopError(`ElevenLabs-kontoen har ikke credits nok til flere replikker (${why}).`, HELP.quota);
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
    if (voice !== VOICE_ID) throw new NoSuchVoice(`ElevenLabs kender ikke stemmen "${voice}" (${why}).`);
    throw new StopError(`ElevenLabs kender ikke stemmen "${VOICE_ID}" (${why}).`, HELP.voice);
  }
  if ((status === 400 || status === 422) && sent.voiceSettings && /stability|similarity|style|speed|voice_settings/.test(t)) {
    throw new StopError(`ElevenLabs vil ikke have de stemme-indstillinger (${why}).`, HELP.settings);
  }
  if ((status === 400 || status === 422) && /model/.test(t)) {
    throw new StopError(`ElevenLabs kan ikke bruge modellen "${MODEL}" (${why}).`, HELP.model);
  }
}

/** Danish, said out loud – the multilingual v2 models don't take a language code (and others may not: learnt on the fly). */
let language = /multilingual_v2|monolingual/.test(MODEL) ? null : 'da';
let languageNoted = false;
/** The voice settings sent with every line (null: the voice's own). See prepareSettings. */
let voiceSettings = null;

/** One line as an mp3 (44.1 kHz, 128 kbit/s), in Kurt's voice or a guest's. */
export async function speech(text, voice = VOICE_ID) {
  for (let attempt = 0; ; attempt++) {
    const request = { text, modelId: MODEL, outputFormat: 'mp3_44100_128' };
    if (language) request.languageCode = language;
    // (the settings are meant for Kurt: a guest's voice keeps its own)
    if (voiceSettings && voice === VOICE_ID) request.voiceSettings = voiceSettings;
    const r = await api(async (el) => Buffer.from(await new Response(await el.textToSpeech.convert(voice, request)).arrayBuffer()));
    if (r.value) {
      if (r.value.length < 500) throw new Error(`svaret var kun ${r.value.length} bytes`);
      return r.value;
    }
    const p = r.error;
    if (request.languageCode && (p.status === 400 || p.status === 422) && /language/.test(p.text)) {
      language = null;
      if (!languageNoted) {
        languageNoted = true;
        console.log(`  (${MODEL} vil ikke have sproget angivet, så det sendes ikke med. Den hører selv, at det er dansk.)`);
      }
      attempt--;
      continue;
    }
    stopIfFatal(p, request, voice);
    if ((p.status === 429 || p.status >= 500) && attempt < 8) {
      await sleep(p.retryAfter > 0 ? p.retryAfter * 1000 : 1000 * 2 ** Math.min(attempt, 5) + Math.random() * 500);
      continue;
    }
    throw new Error(`ElevenLabs svarede ${p.status}: ${p.message}`);
  }
}

const missingPermission = (p) => /permission/.test(p?.text ?? '');

/**
 * Before anything is spent: is the voice there, and how many credits are left?
 * Prints what it finds. A wrong key stops here; a key that may not read
 * voices or the account just skips those checks.
 */
export async function checkAccount(needed) {
  const voice = await peek((el) => el.voices.get(VOICE_ID));
  let name = null;
  if (voice.value) {
    name = voice.value.name ?? null;
    const category = voice.value.category ? ` (${voice.value.category})` : '';
    console.log(`Stemme: ${name ? `"${name}"` : VOICE_ID}${category} · model ${MODEL}`);
  } else if (missingPermission(voice.error)) {
    console.log(`Stemme: ${VOICE_ID} · model ${MODEL} (nøglen må ikke læse stemmer, så den tjekkes først ved første replik)`);
  } else if (voice.error.status === 401 || voice.error.status === 403) {
    stopIfFatal(voice.error);
  } else if (voice.error.status === 404) {
    console.log(
      `  ⚠ Stemmen ${VOICE_ID} er ikke i My Voices. Er den fra Voice Library, så tilføj den til My Voices på elevenlabs.io.`,
    );
  }

  const sub = (await peek((el) => el.user.subscription.get())).value;
  if (sub && Number.isFinite(sub.characterLimit) && Number.isFinite(sub.characterCount)) {
    const left = Math.max(0, sub.characterLimit - sub.characterCount);
    const reset = sub.nextCharacterCountResetUnix
      ? ` – fornyes ${new Date(sub.nextCharacterCountResetUnix * 1000).toLocaleDateString('da-DK', { day: 'numeric', month: 'long' })}`
      : '';
    console.log(
      `Konto${sub.tier ? ` (${sub.tier})` : ''}: ${num(sub.characterCount)} af ${num(sub.characterLimit)} credits brugt, ` +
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
  if (!Object.keys(SDK_SETTINGS).length) return;
  const stored = (await peek((el) => el.voices.settings.get(VOICE_ID))).value;
  voiceSettings = { ...(stored ?? {}), ...SDK_SETTINGS };
}

/** Prints the voices the key can see (My Voices), with their ids. */
export async function listVoices() {
  const res = await peek((el) => el.voices.getAll());
  if (res.error) {
    if (missingPermission(res.error)) {
      console.error('  Nøglen må ikke læse stemmer. Kopiér Voice ID fra My Voices på elevenlabs.io i stedet.');
      return false;
    }
    stopIfFatal(res.error);
    console.error(
      res.error.status
        ? `  ElevenLabs svarede ${res.error.status}: ${res.error.message}`
        : `  Kunne ikke læse listen fra ElevenLabs (${res.error.message}).`,
    );
    return false;
  }
  const voices = [...(res.value.voices ?? [])].sort(
    (a, b) => String(a.category).localeCompare(String(b.category)) || String(a.name).localeCompare(String(b.name)),
  );
  console.log(`Stemmerne på din ElevenLabs-konto (My Voices), ${voices.length} i alt:`);
  for (const v of voices) {
    const labels = Object.values(v.labels ?? {}).filter(Boolean).join(', ');
    console.log(`  ${String(v.name).slice(0, 28).padEnd(28)} ${v.voiceId}  ${String(v.category ?? '').padEnd(12)} ${labels}`);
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
