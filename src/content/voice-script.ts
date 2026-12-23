// ─────────────────────────────────────────────────────────────────────────────
//  ALT HVAD KURT KAN FINDE PÅ AT SIGE – samlet ét sted.
//  `npm run voice` laver en AI-stemmefil til hver af dem. Hvis du tilføjer en
//  ny slags replik i koden, så tilføj den også her.
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';
import { LINES, SAY } from './lines.ts';
import { HOLD } from './holdene.ts';
import { ARKADE } from './spil/arkade.ts';
import { KANON } from './spil/kanonslag.ts';
import { DANS } from './spil/dans.ts';
import { HURLUM, LYNSPIL } from './spil/hurlumhej.ts';
import { ORME } from './spil/orme.ts';
import { PONG } from './spil/pong.ts';
import { BOARD1_UPGRADES, BOARD2_UPGRADES, upgradeLine } from './upgrades.ts';

const TEAMS = ['kids', 'adults'] as const;

export function spokenLines(): string[] {
  const out: string[] = [LINES, HOLD, ARKADE, PONG, KANON, ORME, DANS, HURLUM].flatMap((o) => Object.values(o));
  for (const l of Object.values(LYNSPIL)) out.push(l.sig);
  for (const t of TEAMS) out.push(SAY.joker(CONFIG.teams[t].name), SAY.shopFree(CONFIG.teams[t].name));
  for (const k of CONFIG.teams.kids.members) for (const a of CONFIG.teams.adults.members) out.push(SAY.matchup(k, a));
  for (const u of [...BOARD1_UPGRADES, ...BOARD2_UPGRADES]) out.push(upgradeLine(u));
  return [...new Set(out)];
}
