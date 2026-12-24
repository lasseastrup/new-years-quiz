// ─────────────────────────────────────────────────────────────────────────────
//  RULLETEKSTERNE OG MIDNAT. Aftenens sidste sted: en frossen sø med et klokketårn.
//
//  RULLE         = det, der bliver sagt højt under rulleteksterne.
//  MIDNAT        = det, der bliver sagt højt, mens vi venter på klokken tolv.
//  TOENDER       = krudttønderne: det, familien fylder op, mens den venter.
//  TAVLER        = skiltene, der hænger mellem billederne rundt om søen.
//  NABOER        = dem, der bor i spillene og er kommet for at vinke.
//  TAL           = "Aftenen i tal".
//  NYTAAR_TEKST  = det, der ellers står på skærmen.
//
//  Retter du noget i RULLE, MIDNAT eller TOENDER (say), skal stemmen laves igen:
//  npm run voice. (Resten kan rettes frit. Det står kun på skærmen.)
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
  misser: 'Og Misser! Hun er vågen. Det er et mirakel.',
  zorp: 'Zorp er her som turist. Han har aldrig set sne. Han tror, det er salt.',
  viggo: 'Hej, Viggo! Lad være med at slikke på ham. Han fryser.',
  birthe: 'Birthe tager et varmt bad. Og hun vinker. Med det hele!',

  // ═══════════ ÅRETS FOTO ═══════════
  photo1: 'Og nu: årets foto! I har stemt, og jeg har talt. Trommehvirvel, tak!',
  photoNone: 'Og nu: årets foto! Ingen stemte. Så jeg valgte selv. Med lukkede øjne!',
  photo2: 'Det skal hænge på køleskabet. Resten af livet!',
  bye: 'Nå. Det var det hele. Snip, snap, snude, så er den aften ude!',

  // ═══════════ EFTER RULLETEKSTERNE (kun hvis familien har mødt Kedezilla) ═══════════
  quake: 'Hvad var det? Det var ikke min mave. Jeg har ingen mave!',
  mum1: 'Nååå, der er du! Jeg har ledt efter dig på alle mine dias!',
  mum2: 'Klokken er mange, lille skat. Har du husket at sige pænt tak?',
  mum3: 'Må du blive til klokken tolv? Hm. Okay så. Men så bliver jeg også!',
};

// (Velkomsten "Nu tæller vi ned", "Op på stolene" og "Godt nytår!" står i lines.ts: midnight1, midnightLast, midnightGo.)
export const MIDNAT = {
  // ═══════════ MENS VI VENTER ═══════════
  shoot: 'Mens vi venter, må I skyde raketter af. Tryk! Og hold knappen nede, så bliver de større.',
  powder: 'Hver raket giver krudt til det store fyrværkeri klokken tolv. Fyld alle tønderne!',
  full: 'Alle tønderne er fulde! Nu må ingen nyse.',
  face: 'Hov! Det er jo jer. I himlen! Så store har I aldrig været før.',
  together: 'Alle på én gang! Det var den største endnu!',
  photo: 'Et billede fra telefonen! Det sender jeg direkte op.',

  /** Kurt snakker, når der har været stille længe. Én ad gangen, i tilfældig rækkefølge. */
  wait: [
    'Fyrværkeri er ligesom mig. Det blinker, det larmer, og det koster strøm.',
    'Jeg har talt alle sekunderne i år. Der var enogtredive millioner. Jeg er lidt træt.',
    'Har alle fundet en stol? Og et glas? Og deres sokker?',
    'Mit nytårsforsæt er at blive ti procent sjovere. Så er jeg oppe på elleve.',
    'Kransekagen ville gerne med op i himlen. Jeg sagde nej. Den er til jer.',
    'Hvorfor hopper man ned fra en stol klokken tolv? Fordi det gør ondt at hoppe op på den.',
    'Om lidt er alt det her noget, der skete sidste år.',
    'Min fætter støvsugeren har gemt sig bag kransekagen. Han kan ikke lide høje lyde.',
  ],

  // ═══════════ URET ═══════════
  min10: 'Ti minutter igen! Hvis nogen skal på toilettet, så er det nu. Løb!',
  min5: 'Fem minutter igen! Find glassene frem. Sodavand bobler også!',
  min3: 'Tre minutter igen! Nu kilder det i mit batteri.',
  min2: 'To minutter! Find jeres stole frem! Den med armlæn er min.',
  min1: 'Ét minut igen! Kom så. Op på stolene med jer! Og pas på loftslampen!',
  /** De sidste tønder bliver trillet ind, hvis familien ikke nåede at fylde dem. */
  rolled: 'De sidste tønder havde jeg gemt under sofaen. Værsgo!',
  /** Hvis showet først når hertil efter midnat. */
  late: 'Øh … klokken er over tolv! Pyt med det. Jeg stiller bare uret tilbage. Op på stolene!',

  // ═══════════ DET NYE ÅR ═══════════
  /** Han slukkede for sin flamme for at hoppe med. */
  fell: 'Av! Jeg glemte, at jeg ikke har nogen ben.',
  hug: 'Så! Et helt nyt år. Det er stadig pakket ind. Giv hinanden et kram!',
  lanterns: 'Se! Der er alle billederne fra i aften. Nu flyver de op og bor hos stjernerne.',
  night: 'Tak for i år, mennesker. Jeg glæder mig allerede til næste gang!',
};

/** Tønderne i den rækkefølge, de bliver fyldt. Hver af dem giver et nummer i det store fyrværkeri. */
export const TOENDER: { icon: string; name: string; say: string }[] = [
  { icon: '🌠', name: 'Stjerneskud', say: 'Den første tønde er fuld! Der er stjerneskud i. Tænk på et ønske!' },
  { icon: '❤️', name: 'Hjerter', say: 'Tønde nummer to! Den er fyldt med hjerter. Føj, hvor er det sødt.' },
  { icon: '🌌', name: 'Nordlys', say: 'Tønde nummer tre! Nu kan jeg skrue helt op for nordlyset.' },
  { icon: '🏙️', name: 'Byen danser', say: 'Tønde nummer fire! Så danser hele byen med. Den ved det bare ikke endnu.' },
  { icon: '🛸', name: 'Zorp', say: 'Tønde nummer fem! Zorp har lovet at flyve forbi. Han skulle alligevel samme vej.' },
  { icon: '⛲', name: 'Springvand', say: 'Tønde nummer seks! Birthe ligger under isen og puster. Bare vent!' },
  { icon: '🎆', name: 'Den allerstørste', say: 'Den sidste tønde! Den er så stor, at jeg ikke tør sige, hvad der er i.' },
];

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
  ['0', 'controllere smadret (håber vi)'],
];
/** … og til allersidst: i så mange spil fik nogen en smule hjælp (se fairness i config.ts). */
export const TAL_HJALP = 'gange hjalp Kurt lidt til (ssh!)';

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

  // ── Midnat ──
  count: `Nedtælling til ${CONFIG.nextYear}`,
  now: 'Klokken er',
  /** Knapperne forklares med A, B og en pil. */
  fire: 'Raket',
  bigger: 'Hold = større',
  kind: 'Skift',
  aim: 'Sigt',
  powder: 'Krudt',
  filled: 'Tønden er fyldt!',
  charge: 'FULD KRAFT!',
  together: 'SAMMEN!',
  chairs: 'OP PÅ\nSTOLENE!',
  glass: 'Find en stol · Find glasset',
  hop: 'HOP!',
  happy: 'GODT NYTÅR!',
  rehearsal: 'PRØVE',
  /** Når prøven er slut. */
  tried: 'Det var prøven!',
  rehearsalBack: 'nedtællingen',
  tooLate: '🕛 Nej, nu er det lige om lidt for alvor!',
  /** Værten har flyttet midnat med + eller - (sekunder). */
  shifted: 'Midnat er flyttet. Sekunder:',
  /** Skrevet med ild på himlen. */
  words: ['GODT NYTÅR', 'SKÅL!', 'HURRA!'],
  /** Når alarmen har afbrudt showet, og det nye år er begyndt. */
  back: 'Showet er ikke slut endnu!',
  backTo: 'videre med',

  // ── Alarmen (hvis klokken nærmer sig tolv, og I er midt i noget andet) ──
  /** Kun på værtens telefon. {TI} minutter før. */
  alarm10: '🕛 10 minutter til midnat. Den røde knap på forsiden her går direkte til nedtællingen.',
  alarmSoon: 'til midnat!',
  alarmGo: 'Vi tæller ned om {N} …',
  alarmNow: 'til nedtællingen',
  alarmStay: 'bliv her',

  // ── Den lille ──
  /** Den lille, når dens mor spørger, om den har sagt tak. */
  mum: 'Kedezillas mor',
  thanks: 'TAK FOR I AFTEN!',
  please: 'Må jeg blive til klokken 12?',
  kids: K.name,
  adults: V.name,
};
