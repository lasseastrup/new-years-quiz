// ─────────────────────────────────────────────────────────────────────────────
//  npm run voice  –  Kunstige Kurts stemme, lavet af en AI.
//
//  Tager alt hvad Kurt kan sige (src/content/voice-script.ts) og laver én mp3
//  pr. replik plus en manifest.json, som showet læser. Filer, der allerede
//  findes, springes over – så kør bare scriptet igen, når du har rettet i teksterne.
//
//  Hvem der siger hvad (gæsterne har deres egne stemmer), og om det skal hviskes
//  eller råbes, står i src/content/stemmer.ts. Retter du dér, laver scriptet kun
//  de replikker om, der er ændret.
//
//  To slags AI-stemme, hver i sin egen mappe:
//    OpenAI      →  public/voice/              kræver OPENAI_API_KEY
//    ElevenLabs  →  public/voice-elevenlabs/   tilføj --elevenlabs; kræver ELEVENLABS_API_KEY
//  Showet bruger dem fra ElevenLabs (CONFIG.audio.voiceFiles eller ?voices=… i adressen)
//  og tager dem fra OpenAI, der mangler. Hør dem side om side på /voices.html.
//
//    npm run voice -- --dry-run      vis hvad der mangler, og hvad det cirka koster (gratis)
//    npm run voice                   lav de manglende stemmefiler
//    npm run voice -- --sample 6     lav kun 6 prøver spredt over showet, til at høre stemmen
//    npm run voice -- --force        lav dem forfra (fx med en ny stemme)
//    npm run voice -- --only "ord"   kun de replikker, hvor det står (i replikken, regien eller gæstens navn)
//    npm run voice -- --only "ord" --force   … og lav dem om, fx fordi en af dem lød mærkeligt
//    npm run voice -- --prune        slet stemmefiler til replikker, der ikke findes længere
//    npm run voice -- --elevenlabs --voices   vis stemmerne på din ElevenLabs-konto
//
//  OpenAI, valgfrit: VOICE (standard "ash"), VOICE_MODEL.
//  ElevenLabs, valgfrit: ELEVENLABS_VOICE (en anden stemmes Voice ID; ellers den, Kurt har),
//  ELEVENLABS_MODEL (standard "eleven_v4"), ELEVENLABS_STABILITY, ELEVENLABS_SIMILARITY,
//  ELEVENLABS_STYLE, ELEVENLABS_SPEED (ellers stemmens egne indstillinger),
//  ELEVENLABS_CONCURRENCY (standard 2 ad gangen).
// ─────────────────────────────────────────────────────────────────────────────
import './env.mjs'; // API-nøgler fra .env – skal stå først
import { existsSync, readFileSync } from 'node:fs';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { gaestFor, manuskript, naevnte, regiFor } from '../src/content/stemmer.ts';
import { spokenLines } from '../src/content/voice-script.ts';
import { hash, voiceText } from '../src/engine/util.ts';
import * as eleven from './elevenlabs.mjs';
import { haveKey, openai, reportStop, runPool, StopError } from './openai.mjs';

const argv = process.argv.slice(2);
const has = (flag) => argv.includes(flag);
const ELEVEN = has('--elevenlabs');
const DRY = has('--dry-run');
let force = has('--force');
const sampleArg = argv.find((a) => a.startsWith('--sample'));
const sample = sampleArg ? Number(sampleArg.split('=')[1] ?? argv[argv.indexOf(sampleArg) + 1]) || 6 : 0;
const onlyArg = argv.find((a) => a.startsWith('--only'));
const only = onlyArg ? (onlyArg.split('=')[1] ?? argv[argv.indexOf(onlyArg) + 1] ?? '').toLowerCase() : '';

const FOLDER = ELEVEN ? 'public/voice-elevenlabs/' : 'public/voice/';
const OUT = new URL(`../${FOLDER}`, import.meta.url);
const MODEL = process.env.VOICE_MODEL || 'gpt-4o-mini-tts';
const VOICE = process.env.VOICE || 'ash';
/** How Kurt should sound (OpenAI's model follows these instructions; ElevenLabs gets it from the voice). */
const INSTRUCTIONS = [
  'Du er Kunstige Kurt, en sjov og venlig vært for en nytårsquiz for en dansk familie: børn på 7-11 år mod deres forældre.',
  'Kurt er en AI, men du må IKKE lyde som en robot. Tal som en levende, menneskelig dansk tv-vært: glad, varm og fuld af energi.',
  'Variér tempo og tonefald naturligt, hold en lille pause ved "…" og tankestreger, og giv pointen i en joke et glimt i øjet.',
  'Tal tydeligt og ikke for hurtigt, så børnene kan følge med. Spørgsmål skal lyde nysgerrige, og sejre begejstrede.',
].join(' ');

const file = (id) => new URL(`${id}.mp3`, OUT);
const short = (text) => (text.length > 70 ? `${text.slice(0, 67)}…` : text);

// every distinct line, keyed the same way the show looks them up
const lines = new Map();
/** How each of them is said: what the voice is sent, and whose voice it is (see src/content/stemmer.ts). */
const script = new Map();
for (const text of spokenLines()) {
  const plain = voiceText(text);
  if (!plain) continue;
  const id = hash(plain);
  const guest = gaestFor(text);
  lines.set(id, plain);
  script.set(id, {
    sagt: ELEVEN ? voiceText(manuskript(text)) : plain,
    regi: regiFor(text),
    ...(ELEVEN && guest ? { af: guest.hvem, stemme: guest.stemme, fart: guest.fart } : {}),
  });
}
for (const text of new Set(naevnte())) {
  if (!lines.has(hash(voiceText(text)))) console.log(`  ⚠ stemmer.ts nævner en replik, der ikke findes mere: "${short(text)}"`);
}

/** `n` ordinary-length lines spread evenly over the show: a fair taste of the voice. */
function spread(entries, n) {
  const pool = entries.filter(([, t]) => t.length >= 40 && t.length <= 160);
  const from = pool.length >= n ? pool : entries;
  return Array.from({ length: Math.min(n, from.length) }, (_, k) => from[Math.floor(((k + 0.5) * from.length) / n)]);
}

await mkdir(OUT, { recursive: true });

if (ELEVEN && has('--voices')) {
  if (!eleven.haveElevenKey()) process.exit(1);
  process.exit((await stopOnError(eleven.listVoices)) ? 0 : 1);
}

// ElevenLabs: one voice per folder. Files from another voice, model or settings
// only go when you say --force, so Kurt never switches voice halfway through the show.
const VOICE_JSON = new URL('voice.json', OUT);
const fingerprint = ELEVEN ? { voice: eleven.VOICE_ID, model: eleven.MODEL, settings: eleven.SETTINGS } : null;
const mp3s = (await readdir(OUT)).filter((n) => /^[0-9a-f]{8}\.mp3$/.test(n));
const old = ELEVEN ? readJson(VOICE_JSON) : null;
let oldVoice = null;
if (ELEVEN && eleven.VOICE_ID && mp3s.length) {
  const same = old && JSON.stringify([old.voice, old.model, old.settings ?? {}]) === JSON.stringify(Object.values(fingerprint));
  if (!same) {
    oldVoice = old ?? { voice: '(ukendt)' };
    const what = `${FOLDER} har ${mp3s.length} stemmefiler med ${describe(oldVoice)}, men nu er det ${describe(fingerprint)}.`;
    if (!force && !DRY) {
      console.error(
        `\n  ${what}\n  Kør med --force for at skifte: så slettes de gamle filer, og de nye laves forfra,\n` +
          '  så Kurt ikke skifter stemme midt i showet.\n',
      );
      process.exit(1);
    }
    console.log(`${what}${force ? ' --force: de gamle slettes, så snart den nye virker.' : ' (Med --force laves de forfra.)'}`);
    force = true;
  }
}

/** What the folder says about its files: id → text, or more about it when it isn't just Kurt saying it (see entry). */
const made = new Map(Object.entries(readJson(new URL('manifest.json', OUT)) ?? {}));
/** What manifest.json says about a line recorded the way it should be now. */
function entry(id) {
  const text = lines.get(id);
  const { sagt, af, stemme, fart } = script.get(id);
  return sagt === text && !af ? text : { text, sagt, ...(af ? { af, stemme, fart } : {}) };
}
/** Two of those were said in the same way, by the same voice. */
const alike = (a, b) => (a.sagt ?? a) === (b.sagt ?? b) && a.stemme === b.stemme;
/** There's a file for the line, and it's said the way it should be. */
const ready = (id) => existsSync(file(id)) && (!ELEVEN || alike(made.get(id) ?? lines.get(id), entry(id)));

const all = [...lines];
/** The line has the word in it, or in its directions, or in the name of the guest. */
const mentions = ([id, text]) => [id, text, script.get(id).sagt, script.get(id).af ?? ''].some((s) => s.toLowerCase().includes(only));
const wanted = only ? all.filter(mentions) : sample ? spread(all, sample) : all;
const todo = wanted.filter(([id]) => force || !ready(id));
const length = (list) => list.reduce((n, [id]) => n + script.get(id).sagt.length, 0);
const chars = length(todo);
const allChars = length(all);
if (only) console.log(`Kun de ${wanted.length} replikker, hvor der står "${only}".`);
else if (sample) console.log(`Prøver: ${wanted.length} replikker spredt over showet.`);
if (ELEVEN) {
  console.log(
    `Kurt har ${lines.size} replikker. ${todo.length} skal laves til ${FOLDER} ` +
      `(${eleven.num(chars)} tegn ≈ ${eleven.num(chars * eleven.CREDITS_PER_CHAR)} credits med ${eleven.MODEL}).`,
  );
  if (sample) console.log(`Hele showet er ${eleven.num(allChars)} tegn ≈ ${eleven.num(allChars * eleven.CREDITS_PER_CHAR)} credits.`);
} else {
  const minutes = chars / 14 / 60;
  console.log(
    `Kurt har ${lines.size} replikker. ${todo.length} mangler en stemmefil ` +
      `(${chars} tegn ≈ ${minutes.toFixed(1)} min. tale ≈ $${Math.max(0.01, minutes * 0.015).toFixed(2)} med ${MODEL}).`,
  );
}

if (has('--prune')) {
  const gone = mp3s.filter((name) => !lines.has(name.slice(0, 8)));
  if (!DRY) {
    for (const name of gone) await unlink(new URL(name, OUT));
    if (gone.length) await writeManifest();
  }
  if (gone.length) console.log(`${DRY ? 'Ville slette' : 'Slettede'} ${gone.length} stemmefiler, hvis replikker ikke findes længere.`);
}

if (DRY) {
  for (const [id] of todo) console.log(`  ${id}  ${script.get(id).af ? `${script.get(id).af}: ` : ''}${script.get(id).sagt}`);
  if (ELEVEN && process.env.ELEVENLABS_API_KEY && eleven.VOICE_ID) {
    await stopOnError(() => eleven.checkAccount(chars * eleven.CREDITS_PER_CHAR));
  }
  process.exit(process.exitCode ?? 0);
}

let done = 0;
const total = todo.length;
/** Guests whose voice ElevenLabs doesn't have (any more). */
const lost = new Set();
if (ELEVEN) {
  if (!eleven.haveElevenKey()) process.exit(1);
  if (!eleven.VOICE_ID) {
    console.error('\n  Vælg en stemme: sæt ELEVENLABS_VOICE til stemmens Voice ID.\n');
    await stopOnError(eleven.listVoices);
    process.exit(1);
  }
  if (todo.length) {
    const account = await stopOnError(() => eleven.checkAccount(chars * eleven.CREDITS_PER_CHAR));
    if (!account) process.exit(1);
    await stopOnError(eleven.prepareSettings);
    if (oldVoice) {
      // the first line with the new voice comes before the old files go, so a typo in the
      // voice or the model costs nothing
      const at = Math.max(0, todo.findIndex(([id]) => !script.get(id).stemme));
      const [[id, text]] = todo.splice(at, 1);
      const first = await stopOnError(() => eleven.speech(script.get(id).sagt));
      for (const name of mp3s) if (existsSync(new URL(name, OUT))) await unlink(new URL(name, OUT));
      made.clear();
      await writeFile(file(id), first);
      made.set(id, entry(id));
      done++;
      console.log(`  ✓ ${String(done).padStart(3)}/${total}  ${short(text)}`);
    }
    const name = account.name ?? (oldVoice ? null : (old?.name ?? null));
    await writeFile(VOICE_JSON, `${JSON.stringify({ ...fingerprint, name, made: today() }, null, 1)}\n`);
  }
} else if (todo.length && !haveKey()) {
  process.exit(1);
}

/** One line in Kurt's OpenAI voice. (The guests are him too: the show plays them slower or faster.) */
async function openaiSpeech(text, regi) {
  const instructions = regi ? `${INSTRUCTIONS} Regi til netop den her replik: ${regi}` : INSTRUCTIONS;
  return openai('audio/speech', { model: MODEL, voice: VOICE, input: text, instructions, response_format: 'mp3' }, { binary: true });
}

/** Records a line, and remembers how it was said. */
async function record(id, text) {
  const { sagt, regi, af, stemme } = script.get(id);
  if (!ELEVEN) return writeFile(file(id), await openaiSpeech(text, regi));
  try {
    await writeFile(file(id), await eleven.speech(sagt, stemme));
    made.set(id, entry(id));
  } catch (e) {
    if (!(e instanceof eleven.NoSuchVoice)) throw e;
    lost.add(af);
    if (existsSync(file(id))) return; // the one we have will do
    await writeFile(file(id), await eleven.speech(sagt));
    made.set(id, { text, sagt });
  }
}

let saving = Promise.resolve();
const { stop, failures } = await runPool(todo, ELEVEN ? eleven.CONCURRENCY : 4, async ([id, text]) => {
  await record(id, text);
  done++;
  console.log(`  ✓ ${String(done).padStart(3)}/${total}  ${script.get(id).af ? `${script.get(id).af}: ` : ''}${short(text)}`);
  // (now and then, in case somebody stops the script in the middle)
  if (done % 20 === 0) saving = saving.then(writeManifest);
});
await saving;
const have = await writeManifest();
for (const who of lost) {
  console.log(`  ⚠ ElevenLabs har ikke stemmen til "${who}" længere. Vælg en anden i src/content/stemmer.ts (indtil da klarer Kurt den selv).`);
}
console.log(`manifest.json: ${have} af ${lines.size} replikker har en ${ELEVEN ? 'ElevenLabs-' : 'AI-'}stemme.`);
reportStop(stop, failures, ([id, text]) => `${id} "${text.slice(0, 50)}"`);
if (ELEVEN && done) {
  console.log(
    [
      '',
      'Hør dem (start showet med npm run dev først):',
      '  side om side med OpenAI-stemmen:  http://localhost:5173/voices.html',
      '  i showet:                         http://localhost:5173/?voices=elevenlabs',
    ].join('\n'),
  );
}

/** manifest.json: id → text (or entry) for every line that has a file, in show order. */
async function writeManifest() {
  // written by hand, because an object would put the ids that look like numbers first
  const have = [...lines].filter(([id]) => existsSync(file(id)));
  const about = (id, text) => {
    if (!ELEVEN) return text;
    // (somebody may only have changed how fast a guest is played)
    const was = made.get(id) ?? text;
    return alike(was, entry(id)) ? entry(id) : was;
  };
  const body = have.map(([id, text]) => ` ${JSON.stringify(id)}: ${JSON.stringify(about(id, text))}`).join(',\n');
  await writeFile(new URL('manifest.json', OUT), have.length ? `{\n${body}\n}\n` : '{}\n');
  return have.length;
}

/** Runs `fn`; if it fails (wrong key, no credits …), says why and ends the script. */
async function stopOnError(fn) {
  try {
    return await fn();
  } catch (e) {
    if (e instanceof StopError) reportStop(e, [], () => '');
    else console.error(`\n  ✗ ${e.message}\n`);
    if (!DRY) await writeManifest(); // the files on disk may have changed (--prune)
    process.exit(1);
  }
}

function readJson(url) {
  try {
    return JSON.parse(readFileSync(url, 'utf8'));
  } catch {
    return null;
  }
}

function describe(v) {
  const settings = Object.entries(v.settings ?? {}).map(([k, x]) => `${k} ${x}`);
  return [`stemmen ${v.name ? `"${v.name}" (${v.voice})` : v.voice}`, v.model, ...settings].filter(Boolean).join(', ');
}

function today() {
  return new Date().toISOString().slice(0, 10);
}
