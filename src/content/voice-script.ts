// ─────────────────────────────────────────────────────────────────────────────
//  ALT HVAD KURT KAN FINDE PÅ AT SIGE – samlet ét sted.
//  `npm run voice` laver en AI-stemmefil til hver af dem. Hvis du tilføjer en
//  ny slags replik i koden, så tilføj den også her.
//
//  Uden stemmefil bruger showet computerens egen danske stemme (hvis den har
//  en), og ellers står replikken kun i boblen. Intet går i stå.
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';
import { DYBDE } from './dybde.ts';
import { HOLD, RET } from './holdene.ts';
import { KAARING, PRISER } from './kaaring.ts';
import { GRAFIK, HJOERNE, KURVEBOLDE } from './kaos.ts';
import { LINES, SAY } from './lines.ts';
import { MAGI, SVAR_LISTE, VITSER } from './magi.ts';
import { MIDNAT, RULLE, TOENDER } from './nytaar.ts';
import { ARKADE } from './spil/arkade.ts';
import { DANS } from './spil/dans.ts';
import { DUEL } from './spil/duel.ts';
import { FARVE } from './spil/farve.ts';
import { FINALE } from './spil/finale.ts';
import { HURLUM, LYNSPIL } from './spil/hurlumhej.ts';
import { KANON } from './spil/kanonslag.ts';
import { KAST } from './spil/kast.ts';
import { KEDE } from './spil/kede.ts';
import { KEGLE } from './spil/kegle.ts';
import { KURVE } from './spil/kurve.ts';
import { LOEB } from './spil/loeb.ts';
import { ORME } from './spil/orme.ts';
import { PONG } from './spil/pong.ts';
import { SKAT } from './spil/skat.ts';
import { VERDEN } from './spil/verdener.ts';
import { PAUSE } from './pause.ts';
import { TRAILER } from './trailer.ts';
import { BOARD2_UPGRADES, upgradeLine } from './upgrades.ts';

const TEAMS = ['kids', 'adults'] as const;

/** Alle replikker i et objekt, også dem der står i lister (hvor Kurt vælger én af dem). */
const all = (o: object): string[] => Object.values(o).flatMap((v): string[] => (typeof v === 'string' ? [v] : v && typeof v === 'object' ? all(v) : []));

/** Replikkerne i den rækkefølge, man møder dem på aftenen. */
export function spokenLines(): string[] {
  const out: string[] = [
    // begyndelsen, holdene og de to tavler
    ...all(LINES), ...all(HOLD), ...all(RET), ...all(DYBDE), ...all(TRAILER), ...all(PAUSE), ...all(KURVE), ...all(VERDEN),
    // spillene i runde 1
    ...all(ARKADE), ...all(PONG), ...all(KANON), ...all(ORME), ...all(DANS), ...all(HURLUM),
    ...Object.values(LYNSPIL).map((l) => l.sig),
    // spillene i runde 2, monsteret og finalen
    ...all(SKAT), ...all(LOEB), ...all(KAST), ...all(FARVE), ...all(DUEL), ...all(KEGLE), ...all(KEDE), ...all(FINALE),
    // prisuddelingen, rulleteksterne og midnat
    ...all(KAARING), ...PRISER.map((p) => p.say), ...all(RULLE), ...all(MIDNAT), ...TOENDER.map((t) => t.say),
    // det, værten kan finde på med telefonen
    ...all(MAGI), ...SVAR_LISTE, ...VITSER.flat(),
    ...Object.values(GRAFIK).map((g) => g.say), ...Object.values(KURVEBOLDE).map((k) => k.say), HJOERNE,
  ];
  for (const t of TEAMS) out.push(SAY.joker(CONFIG.teams[t].name));
  for (const k of CONFIG.teams.kids.members) for (const a of CONFIG.teams.adults.members) out.push(SAY.matchup(k, a));
  for (const u of BOARD2_UPGRADES) out.push(upgradeLine(u));
  return [...new Set(out)];
}
