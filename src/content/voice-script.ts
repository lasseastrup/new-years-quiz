// ─────────────────────────────────────────────────────────────────────────────
//  ALT HVAD KURT KAN FINDE PÅ AT SIGE – samlet ét sted.
//  `npm run voice` laver en AI-stemmefil til hver af dem. Hvis du tilføjer en
//  ny slags replik i koden, så tilføj den også her.
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';
import { LINES, SAY } from './lines.ts';
import { BOARD1, BOARD2, CLAIMS_EXTRA, type MCQ } from './questions.ts';
import { BOARD1_UPGRADES, BOARD2_UPGRADES, upgradeLine } from './upgrades.ts';

const TEAMS = ['kids', 'adults'] as const;

function mcqLines(q: MCQ, kids: boolean): string[] {
  const out = [q.q, SAY.rightAnswer(q.options[q.correct])];
  if (kids) out.push(SAY.options(q.options));
  if (q.fact) out.push(q.fact);
  return out;
}

export function spokenLines(): string[] {
  const out: string[] = [...Object.values(LINES)];
  for (const t of TEAMS) out.push(SAY.joker(CONFIG.teams[t].name), SAY.shopFree(CONFIG.teams[t].name));
  for (const k of CONFIG.teams.kids.members) for (const a of CONFIG.teams.adults.members) out.push(SAY.matchup(k, a));
  for (const board of [BOARD1, BOARD2]) {
    for (const cat of board.categories) {
      for (const clue of cat.clues) {
        if (clue.kind === 'claim') out.push(clue.claim.text, SAY.reveal(clue.claim.truth, clue.claim.explain));
        else if (clue.kind === 'mcq') out.push(...mcqLines(clue.kids, true), ...mcqLines(clue.adults, false));
      }
    }
  }
  for (const c of CLAIMS_EXTRA) out.push(c.text, SAY.reveal(c.truth, c.explain));
  for (const u of [...BOARD1_UPGRADES, ...BOARD2_UPGRADES]) out.push(upgradeLine(u));
  return [...new Set(out)];
}
