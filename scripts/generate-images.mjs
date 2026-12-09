// ─────────────────────────────────────────────────────────────────────────────
//  npm run images  –  AI-billeder til påstandene i runde 1 (OpenAI billedmodel).
//
//  Hver påstand i src/content/questions.ts har en `prompt` (den vises også på
//  skærmen, ligesom i 2023). Scriptet laver public/img/<id>.webp ud fra den.
//  Mangler et billede, viser showet bare påstandens emoji i stedet.
//  Billeder, der allerede findes, springes over.
//
//    npm run images -- --dry-run         vis hvad der mangler, og hvad det cirka koster (gratis)
//    npm run images                      lav de manglende billeder
//    npm run images -- --force           lav alle billeder forfra
//    npm run images -- r1-octopus ...    lav kun bestemte billeder (forfra)
//
//  Kræver OPENAI_API_KEY. Valgfrit: IMAGE_MODEL (standard "gpt-image-1"), IMAGE_QUALITY.
// ─────────────────────────────────────────────────────────────────────────────
import './env.mjs'; // API-nøgler fra .env – skal stå først
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
import { BOARD1, BOARD2, CLAIMS_EXTRA } from '../src/content/questions.ts';
import { haveKey, openai, reportStop, runPool } from './openai.mjs';

const OUT = new URL('../public/img/', import.meta.url);
const flags = new Set(process.argv.slice(2).filter((a) => a.startsWith('--')));
const only = new Set(process.argv.slice(2).filter((a) => !a.startsWith('--')));
const MODEL = process.env.IMAGE_MODEL || 'gpt-image-1';
const QUALITY = process.env.IMAGE_QUALITY || 'medium';
const PRICE = { low: 0.011, medium: 0.042, high: 0.167 }[QUALITY] ?? 0.05;

const file = (id) => new URL(`${id}.webp`, OUT);
const boardClaims = [BOARD1, BOARD2].flatMap((b) => b.categories.flatMap((c) => c.clues)).filter((c) => c.kind === 'claim').map((c) => c.claim);
const all = [...boardClaims, ...CLAIMS_EXTRA].map((c) => ({ id: c.id, prompt: c.prompt }));
for (const id of only) if (!all.some((p) => p.id === id)) console.warn(`  (kender ikke billedet "${id}")`);
const todo = all.filter((p) => (only.size ? only.has(p.id) : flags.has('--force') || !existsSync(file(p.id))));

await mkdir(OUT, { recursive: true });
console.log(`${all.length} billeder i alt, ${todo.length} skal laves (≈ $${(todo.length * PRICE).toFixed(2)} med ${MODEL}, kvalitet ${QUALITY}).`);
if (flags.has('--dry-run')) {
  for (const p of todo) console.log(`  ${p.id}: ${p.prompt}`);
  process.exit(0);
}
if (todo.length && !haveKey()) process.exit(1);

const { stop, failures } = await runPool(todo, 3, async (p) => {
  const res = await openai('images/generations', {
    model: MODEL,
    prompt: p.prompt,
    size: '1024x1024',
    quality: QUALITY,
    output_format: 'webp',
    output_compression: 85,
    n: 1,
  });
  const b64 = res.data?.[0]?.b64_json;
  if (!b64) throw new Error('svaret indeholdt intet billede');
  await writeFile(file(p.id), Buffer.from(b64, 'base64'));
  console.log(`  ✓ public/img/${p.id}.webp`);
});
reportStop(stop, failures, (p) => p.id);
