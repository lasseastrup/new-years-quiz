import type { HatId } from '../figures/looks.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  FILMTRAILEREN. Runde 1 er slut, og der er dessert på vej. Men først har Kurt
//  lavet en film om det, der kommer bagefter. Familien spiller selv med, præcis
//  som de så ud, da de valgte tøj i "Mød holdene". Når filmen er slut, begynder
//  pausen af sig selv (den står i src/content/pause.ts).
//
//  Alt, hvad der bliver sagt og skrevet, står her. "Næste" én gang springer en
//  del over, og to gange hurtigt efter hinanden springer hele filmen over.
//
//  Navne står kun på skærmen og bliver aldrig sagt højt: så behøver man ikke
//  lave nye stemmer, hvis der kommer en gæst mere.
// ─────────────────────────────────────────────────────────────────────────────

/** Det, der bliver sagt højt (ændrer man en linje, skal dens stemme laves om: se README). */
export const TRAILER = {
  // ── Kurt, når runde 1 er slut ──
  soon: 'Og nu … er der dessert!',
  almost: 'Næsten! Først skal I se min film … om alt det, der kommer bagefter.',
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
  after: 'Lige efter desserten.',

  // ── Kurt spiller også med ──
  chips: 'Undskyld … er der flere chips?',
};

/** Det, der kun står på skærmen. */
export const TRAILER_TEKST = {
  // ── når Kurt siger "nu er der dessert" … og så stemplet hen over det ──
  sweet: 'DESSERT!',
  soon: 'OM LIDT',

  // ── det grønne skilt før filmen ──
  okHead: 'DENNE TRAILER ER GODKENDT FOR ALLE,',
  okLine: 'DER HAR SPIST OP',
  okAge: '7+',
  okWhy: ['VOLDSOMME MÆNGDER KONFETTI', 'LØSSLUPNE PUDER', 'EN BADEAND I FARE'],
  okFoot: 'Godkendt af Kurt. Han har også lavet den.',
  /** Står under skiltet, hvis en langsom computer skal bruge lidt længere tid … */
  wait: 'Filmen skal lige spoles tilbage …',
  /** … og hvis det slet ikke lykkes at vise den. */
  broken: 'Filmen knækkede. Så tager vi bare pausen nu.',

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
    fest: 'FESTEN',
    raket: 'RAKETTEN',
    kransekage: 'KRANSEKAGEN',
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
  /** Det allersidste: hvornår går det løs? */
  after: ['RUNDE 2', 'EFTER DESSERTEN'],
  /** Den lange, tynde tekst nederst på en filmplakat. */
  small:
    'KURT PICTURES præsenterer EN FILM AF KURT · skrevet af KURT · instrueret af KURT · med KURT som KURT · musik KURT (på savtand) · stunts EN HOVEDPUDE · kaffe EN VOKSEN · ingen badeænder kom til skade',
};
