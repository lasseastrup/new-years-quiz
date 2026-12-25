// ─────────────────────────────────────────────────────────────────────────────
//  DET ALLERSIDSTE: fyrværkeri og godnat (efter prisuddelingen og plakaten).
//
//  FARVEL        = det, Kurt siger højt.
//  FARVEL_TEKST  = det, der står på skærmen.
//
//  Retter du noget i FARVEL, skal stemmen laves igen: npm run voice
//  (FARVEL_TEKST kan rettes frit).
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';

export const FARVEL = {
  // ═══════════ LUNTEN (alle holder en knap nede, og gnisten skriver det nye år på gulvet) ═══════════
  fuse: 'Så skal der fyrværkeri til! Nu skal I hjælpe hinanden. Hold knappen nede, alle sammen, så brænder lunten!',

  // ═══════════ MENS I SKYDER RAKETTER AF ═══════════
  /** Første gang en stor raket bliver til et ansigt … */
  face: 'Hov! Det er jo jer. I himlen! Så store har I aldrig været før.',
  /** … og første gang alle skyder på én gang. */
  together: 'Alle på én gang! Det var den største endnu!',
  photo: 'Et billede fra telefonen! Det sender jeg direkte op.',

  // ═══════════ GODNAT ═══════════
  lanterns: 'Se! Der er alle billederne fra i aften. Nu flyver de op og bor hos stjernerne.',
  night: 'Tak for i år, mennesker. Jeg glæder mig allerede til næste gang!',
  last: 'Rigtig godt nytår! Og husk at hoppe ind i det nye år klokken tolv. Jeg kan ikke. Jeg har ingen ben.',

  /** Hvis nogen bliver ved med at skyde: én ad gangen, i tilfældig rækkefølge. */
  more: [
    'Fyrværkeri er ligesom mig. Det blinker, det larmer, og det koster strøm.',
    'Jeg har talt alle sekunderne i år. Der var enogtredive millioner. Jeg er lidt træt.',
    'Mit nytårsforsæt er at blive ti procent sjovere. Så er jeg oppe på elleve.',
    'Kransekagen ville gerne med op i himlen. Jeg sagde nej. Den er til jer.',
    'Hvorfor hopper man ned fra en stol klokken tolv? Fordi det gør ondt at hoppe op på den.',
    'Om lidt er alt det her noget, der skete sidste år.',
    'Min fætter støvsugeren har gemt sig bag kransekagen. Han kan ikke lide høje lyde.',
  ],
};

export const FARVEL_TEKST = {
  /** På kassen med fyrværkeriet. */
  box: 'KURTS KRUDT',
  boxUp: 'DENNE SIDE OP',
  hold: 'HOLD EN KNAP NEDE!',
  holdHow: 'Alle sammen!',
  /** På storskærmen. */
  happy: 'GODT NYTÅR',
  thanks: 'TAK FOR I AFTEN',
  /** Hen over himlen til sidst. */
  end: `GODT NYTÅR ${CONFIG.nextYear}`,
  endSub: 'Tak for i aften!',

  // ── Jeres egne raketter ──
  fire: 'Raket',
  bigger: 'Hold = større',
  kind: 'Skift',
  together: 'SAMMEN!',
  /** Skrevet med ild på himlen. */
  words: ['GODT NYTÅR', 'SKÅL!', 'HURRA!'],
};
