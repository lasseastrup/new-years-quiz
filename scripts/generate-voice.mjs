// ─────────────────────────────────────────────────────────────────────────────
//  npm run voice  –  Kunstige Kurts stemme, lavet af en AI (OpenAI tekst-til-tale).
//
//  Tager alt hvad Kurt kan sige (src/content/voice-script.ts) og laver én mp3
//  pr. replik i public/voice/, plus public/voice/manifest.json som showet læser.
//  Filer, der allerede findes, springes over – så kør bare scriptet igen, når
//  du har rettet i teksterne.
//
//    npm run voice -- --dry-run   vis hvad der mangler, og hvad det cirka koster (gratis)
//    npm run voice                lav de manglende stemmefiler
//    npm run voice -- --force     lav alle stemmefiler forfra (fx med en ny stemme)
//    npm run voice -- --prune     slet stemmefiler til repliker, der ikke findes længere
//
//  Kræver OPENAI_API_KEY. Valgfrit: VOICE (standard "ash"), VOICE_MODEL.
// ─────────────────────────────────────────────────────────────────────────────
import { existsSync } from 'node:fs';
import { mkdir, readdir, unlink, writeFile } from 'node:fs/promises';
import { spokenLines } from '../src/content/voice-script.ts';
import { hash, voiceText } from '../src/engine/util.ts';
import { haveKey, openai, reportStop, runPool } from './openai.mjs';

const OUT = new URL('../public/voice/', import.meta.url);
const args = new Set(process.argv.slice(2));
const MODEL = process.env.VOICE_MODEL || 'gpt-4o-mini-tts';
const VOICE = process.env.VOICE || 'ash';
/** How Kurt should sound (the TTS model follows these instructions). */
const INSTRUCTIONS = [
  'Du er Kunstige Kurt, en sjov og venlig vært for en nytårsquiz for en dansk familie: børn på 7-11 år mod deres forældre.',
  'Kurt er en AI, men du må IKKE lyde som en robot. Tal som en levende, menneskelig dansk tv-vært: glad, varm og fuld af energi.',
  'Variér tempo og tonefald naturligt, hold en lille pause ved "…" og tankestreger, og giv pointen i en joke et glimt i øjet.',
  'Tal tydeligt og ikke for hurtigt, så børnene kan følge med. Spørgsmål skal lyde nysgerrige, og sejre begejstrede.',
].join(' ');

const file = (id) => new URL(`${id}.mp3`, OUT);

// every distinct line, keyed the same way the show looks them up
const lines = new Map();
for (const text of spokenLines()) {
  const plain = voiceText(text);
  if (plain) lines.set(hash(plain), plain);
}

await mkdir(OUT, { recursive: true });
const todo = [...lines].filter(([id]) => args.has('--force') || !existsSync(file(id)));
const chars = todo.reduce((n, [, t]) => n + t.length, 0);
const minutes = chars / 14 / 60;
console.log(
  `Kurt har ${lines.size} repliker. ${todo.length} mangler en stemmefil ` +
    `(${chars} tegn ≈ ${minutes.toFixed(1)} min. tale ≈ $${Math.max(0.01, minutes * 0.015).toFixed(2)} med ${MODEL}).`,
);

if (args.has('--prune')) {
  for (const name of await readdir(OUT)) {
    const m = name.match(/^([0-9a-f]{8})\.mp3$/);
    if (m && !lines.has(m[1])) {
      await unlink(new URL(name, OUT));
      console.log(`  slettede ${name} (replikken findes ikke længere)`);
    }
  }
}

async function writeManifest() {
  const manifest = {};
  for (const [id, text] of lines) if (existsSync(file(id))) manifest[id] = text;
  await writeFile(new URL('manifest.json', OUT), `${JSON.stringify(manifest, null, 1)}\n`);
  return Object.keys(manifest).length;
}

if (args.has('--dry-run')) {
  for (const [id, text] of todo) console.log(`  ${id}  ${text}`);
  process.exit(0);
}
if (todo.length && !haveKey()) process.exit(1);

let done = 0;
const { quota, failures } = await runPool(todo, 4, async ([id, text]) => {
  const mp3 = await openai(
    'audio/speech',
    { model: MODEL, voice: VOICE, input: text, instructions: INSTRUCTIONS, response_format: 'mp3' },
    { binary: true },
  );
  await writeFile(file(id), mp3);
  done++;
  console.log(`  ✓ ${String(done).padStart(3)}/${todo.length}  ${text.length > 70 ? `${text.slice(0, 67)}…` : text}`);
});
const have = await writeManifest();
console.log(`manifest.json: ${have} af ${lines.size} repliker har en AI-stemme.`);
reportStop(quota, failures, ([id, text]) => `${id} "${text.slice(0, 50)}"`);
