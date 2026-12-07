// ─────────────────────────────────────────────────────────────────────────────
//  ALT HVAD KURT KAN FINDE PÅ AT SIGE – samlet ét sted.
//  `npm run voice` laver en AI-stemmefil til hver af dem. Hvis du tilføjer en
//  ny slags replik i koden, så tilføj den også her.
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';
import { LINES, SAY } from './lines.ts';
import { ROUND1, ROUND1_EXTRA, ROUND3 } from './questions.ts';

const TEAMS = ['kids', 'adults'] as const;

export function spokenLines(): string[] {
  const out: string[] = [...Object.values(LINES)];
  for (const t of TEAMS) out.push(SAY.joker(CONFIG.teams[t].name));
  // Runde 1: påstanden og forklaringen
  for (const c of [...ROUND1, ...ROUND1_EXTRA]) out.push(c.text, c.explain);
  // Runde 3: spørgsmålet, svarmulighederne (kun for børnene), det rigtige svar og fun fact
  for (const cat of ROUND3) {
    for (const cube of cat.cubes) {
      for (const t of TEAMS) {
        const q = cube[t];
        out.push(q.q, SAY.rightAnswer(q.options[q.correct]));
        if (t === 'kids') out.push(SAY.options(q.options));
        if (q.fact) out.push(q.fact);
      }
    }
  }
  return out;
}
