// ─────────────────────────────────────────────────────────────────────────────
//  RULLETEKSTERNE OG MIDNAT. Aftenens sidste sted: en frossen sø med et klokketårn.
//
//  RULLE         = det, der bliver sagt højt under rulleteksterne.
//  TAVLER        = skiltene, der hænger mellem billederne rundt om søen.
//  NABOER        = dem, der bor i spillene og er kommet for at vinke.
//  TAL           = "Aftenen i tal".
//  NYTAAR_TEKST  = det, der ellers står på skærmen.
//
//  Retter du noget i RULLE, skal stemmen laves igen: npm run voice
//  (Resten kan rettes frit. Det står kun på skærmen.)
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';
import type { Stat } from '../engine/state.ts';

const K = CONFIG.teams.kids;
const V = CONFIG.teams.adults;

export const RULLE = {
  // ═══════════ RUNDT OM SØEN ═══════════
  walk: 'Kom! Vi går en tur rundt om søen. Husk fakler og vanter. Og ingen skubber nogen!',
  vote: 'Vi har hængt jeres billeder op. Tryk på en knap, når I ser det bedste!',
  borge: 'Se! Børge er kommet. Han gik hjemmefra i mandags.',
  misser: 'Og Misser! Den er vågen. Det er et mirakel.',
  zorp: 'Zorp er her som turist. Han har aldrig set sne. Han tror, det er salt.',
  viggo: 'Hej, Viggo! Lad være med at slikke på ham. Han fryser.',
  birthe: 'Birthe tager et varmt bad. Og hun vinker. Med det hele!',

  // ═══════════ ÅRETS FOTO ═══════════
  photo1: 'Og nu: årets foto! I har stemt, og jeg har talt. Trommehvirvel, tak!',
  photoNone: 'Og nu: årets foto! Ingen stemte. Så jeg valgte selv. Med lukkede øjne!',
  photo2: 'Den skal hænge på køleskabet. Resten af livet!',
  bye: 'Nå. Det var det hele. Snip, snap, snude, så er den aften ude!',

  // ═══════════ EFTER RULLETEKSTERNE (kun hvis familien har mødt Kedezilla) ═══════════
  quake: 'Hvad var det? Det var ikke min mave. Jeg har ingen mave!',
  mum1: 'Nååå, der er du! Jeg har ledt efter dig på alle mine dias!',
  mum2: 'Klokken er mange, lille skat. Har du husket at sige pænt tak?',
  mum3: 'Må du blive til klokken tolv? Hm. Okay så. Men så bliver jeg også!',
};

/** Et skilt mellem billederne: lille tekst øverst, stor tekst, en bemærkning – eller rækker med [hvad, hvem]. */
export interface Tavle {
  top?: string;
  stor?: string;
  note?: string;
  raekker?: [string, string][];
  /** Et hold med billede og navn på alle. */
  hold?: 'kids' | 'adults';
  /** Aftenen i tal. */
  tal?: boolean;
}

/** I den rækkefølge, de hænger. Der er plads til 12. */
export const TAVLER: Tavle[] = [
  { top: 'En film af en kunstig intelligens', stor: 'Nytårs­quizzen', note: `${CONFIG.year}` },
  {
    raekker: [
      ['Vært', CONFIG.botName],
      ['Menneskelig assistent', CONFIG.hostName],
      ['Kurts frisure', 'Findes ikke'],
    ],
  },
  {
    raekker: [
      ['Manuskript', 'Claude (en AI fra Anthropic)'],
      ['Dårlige jokes', 'Også Claude'],
      ['Gode jokes', 'Ingen ved, hvem der lukkede dem ind'],
    ],
  },
  { hold: 'kids', top: 'I hovedrollerne', note: 'som sig selv, bare hurtigere' },
  {
    raekker: [
      ['Programmering', 'Claude · 0 timers søvn'],
      ['3D-verden', 'Bygget af tal og alt for meget fantasi'],
      ['Fejl', 'Det var meningen'],
    ],
  },
  {
    raekker: [
      ['Musik', 'Regnet ud, tone for tone'],
      ['Orkester', 'Ingen violiner kom til skade'],
      ['Kurts stemme', 'En computer, der læser højt'],
    ],
  },
  { hold: 'adults', top: 'Og i de lidt langsommere roller', note: 'som sig selv, bare med ondt i ryggen' },
  { tal: true, top: 'Aftenen i tal' },
  {
    raekker: [
      ['Kransekage', '100 % digital · 0 kalorier'],
      ['Champagne', '100 % AI-bobler'],
      ['Fyrværkeri', 'Kun på skærmen. Husk brillerne alligevel!'],
    ],
  },
  {
    raekker: [
      ['Stunts', 'Familien selv. Derfor så det sådan ud'],
      ['Dyrepasser', 'Stillingen er stadig ledig'],
      ['Støvsugning', 'Finn 3000, Kurts fætter'],
    ],
  },
  { top: 'Kurt lover', stor: 'Ingen pixels', note: 'kom til skade under optagelserne. Jo, én. Vi savner den.' },
  { top: 'Kurt vender tilbage i', stor: `Nytårs­quizzen ${CONFIG.nextYear}`, note: 'Nu med lugt-o-vision! 👃' },
];

/** Dem, der står bag ved stien: navn, og hvad de spillede. */
export const NABOER = {
  borge: ['Børge', 'som sig selv'],
  misser: ['Misser', 'som én, der bare ligger der'],
  zorp: ['Zorp', 'som turist'],
  viggo: ['Viggo', 'som bjørn og dessert'],
  birthe: ['Birthe', 'i otte roller'],
} as const;

/** Det, der bliver talt på "Aftenen i tal". Kun de tal, der er noget ved, kommer med. */
export const TAL: [Stat, string][] = [
  ['hits', 'fuldtræffere'],
  ['falls', 'flotte fald'],
  ['sweets', 'stykker slik, som ormene åd'],
  ['strikes', 'keglefamilier, der er flyttet'],
  ['goals', 'mål, der blev jublet over'],
  ['bombs', 'bomber i hænderne på nogen'],
  ['flat', 'familiemedlemmer trådt flade'],
  ['saves', 'redninger i sidste øjeblik'],
  ['crashes', 'uheld i badekar'],
  ['treasure', 'skatte fundet'],
];
/** De står der altid. */
export const TAL_ALTID: [string, string][] = [
  ['1', 'robot, der græd en lille smule'],
  ['0', 'kontroller smadret (håber vi)'],
];

/** Står kun på skærmen. */
export const NYTAAR_TEKST = {
  /** På urskiven. */
  maker: 'KURT-UR',
  year: CONFIG.year,
  next: CONFIG.nextYear,

  // ── Rulleteksterne ──
  leader: 'Kurts lysbilledapparat',
  reel: 'Rulle 1 af 1',
  vote: 'Tryk, og send et hjerte til det bedste billede!',
  left: 'til midnat',
  photo: 'ÅRETS FOTO',
  secret: 'HEMMELIGT',
  /** Den gule seddel i den tomme ramme (\n = ny linje). */
  empty: 'Kommer\nstraks!',
  hearts: 'hjerter',
  end: 'SLUT',
  /** Den lille, når dens mor spørger, om den har sagt tak. */
  mum: 'Kedezillas mor',
  thanks: 'TAK FOR I AFTEN!',
  please: 'Må jeg blive til klokken 12?',
  kids: K.name,
  adults: V.name,
};
