import type { HatId } from '../figures/looks.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  FILMTRAILEREN (Opdatering 4). Installationen går i stå på 99 %, og mens man
//  venter, har Kurt … tilfældigvis … lavet en film. Familien spiller selv med,
//  præcis som de så ud, da de valgte tøj i "Mød holdene".
//
//  Alt, hvad der bliver sagt og skrevet, står her. "Næste" én gang springer en
//  del over, og to gange hurtigt efter hinanden springer hele filmen over.
//
//  Navne står kun på skærmen og bliver aldrig sagt højt: så behøver man ikke
//  lave nye stemmer, hvis der kommer en gæst mere.
// ─────────────────────────────────────────────────────────────────────────────

/** Det, der bliver sagt højt (ændrer man en linje, skal dens stemme laves om: se README). */
export const TRAILER = {
  // ── Kurt, mens installationen hænger ──
  hang1: 'Nioghalvfems procent! Om et øjeblik er spillene klar.',
  hang2: 'Det plejer altså ikke at tage så lang tid.',
  hang3: 'Nå. Mens vi venter … så har jeg tilfældigvis lavet en film.',
  hush: 'Sluk lyset! Og luk munden, når I tygger. Det er en biograf.',
  meow: 'Miav.',

  // ── den dybe stemme i filmen ──
  world: 'I en verden … helt uden lektier …',
  seven: '… var der kun syv, der kunne redde nytåret.',
  /** Hvis der ikke er syv på holdene. */
  flock: '… var der kun én flok, der kunne redde nytåret.',
  dig: 'De gravede … for dybt.',
  drive: 'De kørte … for stærkt.',
  toss: 'De kastede … med alt.',
  paint: 'Og de tørrede … ikke op efter sig.',
  duel: 'De blinkede … for tidligt.',
  pins: 'Og keglerne … rejste sig igen.',
  from: 'Fra robotten, der gav jer … Det Kedelige Diasshow.',
  title: 'De store spil!',
  tonight: 'Allerede i aften.',
  now: 'Faktisk … nu.',

  // ── Kurt igen ──
  chips: 'Undskyld … er der flere chips?',
  back: 'Hundrede procent! Se, det gik jo helt af sig selv.',
  ready: 'Runde to er klar. Find controllerne frem!',
};

/** Det, der kun står på skærmen. */
export const TRAILER_TEKST = {
  // ── vinduet med installationen ──
  bar: 'Kurt-Opdatering 4 af 4',
  title: 'SPILLEPAKKEN 🎮',
  sub: 'Nu skal I selv styre. Med knapper. Og råben.',
  steps: [
    'Sætter batterier i controllerne …',
    'Fylder karrene med badevand …',
    'Ryster puderne …',
    'Kalibrerer tommelfingre …',
    'Installerer højt humør og råben …',
  ],
  /** De står der én efter én, mens den hænger på 99 %. */
  stuck: ['Den sidste procent er lidt genert …', 'Prøver at sige »værsgo« …', 'Den har låst sig inde på badeværelset …'],
  done: 'SPIL KLAR! Find controllerne frem! 🎮',

  // ── det grønne skilt før filmen ──
  okHead: 'DENNE TRAILER ER GODKENDT FOR ALLE,',
  okLine: 'DER HAR SPIST OP',
  okAge: '7+',
  okWhy: ['VOLDSOMME MÆNGDER KONFETTI', 'ENKELTE BLINK', 'EN BADEAND I FARE'],
  okFoot: 'Godkendt af Kurt. Han har også lavet den.',

  // ── filmselskabet ──
  company: 'KURT PICTURES',
  motto: 'KUN FOR SJOV',

  /** Guldbogstaverne mellem scenerne: først den ene linje, så den anden. */
  cards: {
    dig: ['DE GRAVEDE', 'FOR DYBT'],
    drive: ['DE KØRTE', 'FOR STÆRKT'],
    toss: ['DE KASTEDE', 'MED ALT'],
    paint: ['OG DE TØRREDE', 'IKKE OP EFTER SIG'],
    duel: ['DE BLINKEDE', 'FOR TIDLIGT'],
    pins: ['OG KEGLERNE', 'REJSTE SIG IGEN'],
  },

  /** "KARLA som DRONNINGEN": rollen kommer af den hat, man har valgt. */
  as: 'som',
  roles: {
    none: 'DEN UDEN HAT',
    nisse: 'NISSEN',
    fest: 'FESTEN',
    krone: 'MAJESTÆTEN',
    viking: 'VIKINGEN',
    trold: 'TROLDMANDEN',
    pirat: 'PIRATEN',
    propel: 'PILOTEN',
    astro: 'ASTRONAUTEN',
    kok: 'KOKKEN',
    enhjorning: 'ENHJØRNINGEN',
    kat: 'KATTEN',
    kanin: 'KANINEN',
    hojhat: 'TRYLLEKUNSTNEREN',
    cowboy: 'COWBOYEN',
    horebof: 'DISKJOCKEYEN',
    bae: 'DEN FARLIGE DUFT',
    kage: 'LAGKAGEN',
    rensdyr: 'RENSDYRET',
    blomster: 'BLOMSTEN',
    ufo: 'DEN FRA RUMMET',
    and: 'BADEANDEN',
  } satisfies Record<HatId, string>,

  /** Hvad anmelderne siger: ordene, hvem, og hvor mange stjerner af fem. */
  reviews: [
    { say: 'Jeg faldt næsten ikke i søvn', by: 'Kurts mor', stars: 5 },
    { say: 'Alt for sjovt', by: 'Det kedelige diasshow', stars: 1 },
    { say: 'Hvem har taget fjernbetjeningen?', by: 'En voksen i sofaen', stars: 4 },
  ],

  /** Titlen i guld. */
  name: ['DE STORE', 'SPIL'],
  tonight: 'ALLEREDE I AFTEN',
  now: 'FAKTISK … NU',
  /** Den lange, tynde tekst nederst på en filmplakat. */
  small:
    'KURT PICTURES præsenterer EN FILM AF KURT · skrevet af KURT · instrueret af KURT · med KURT som KURT · musik KURT (på savtand) · stunts EN HOVEDPUDE · kaffe EN VOKSEN · ingen badeænder kom til skade',
};
