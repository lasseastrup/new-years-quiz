// ─────────────────────────────────────────────────────────────────────────────
//  KURT-PRISEN – prisuddelingen til sidst, hvor alle får en pris, og hvor det
//  endelig bliver afsløret, hvem der har vundet aftenen.
//
//  KAARING       = det, Kurt siger højt.
//  PRISER        = de priser, man kan få. Kurt vælger selv den, der passer bedst
//                  til hver enkelt, ud fra hvad de har lavet hele aftenen.
//  KAARING_TEKST = det, der står på skærmen, på billederne og på plakaten.
//
//  Retter du noget, Kurt siger (KAARING eller `say` i PRISER), skal stemmen
//  laves igen: npm run voice
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';
import type { Why } from '../engine/album.ts';
import type { Stat } from '../engine/state.ts';
import type { Deed } from '../games/final/tally.ts';

const K = CONFIG.teams.kids.name;
const V = CONFIG.teams.adults.name;

export const KAARING = {
  // ═══════════ I MØRKET ═══════════
  practise: '… og tusind tak til mig selv. Uden mig havde jeg aldrig stået her …',
  caught: 'Øh. Hvor længe har I kigget?',
  welcome: 'Velkommen til Kurt-Prisen! Verdens fineste prisuddeling. Den er opkaldt efter en, jeg kender.',
  all: 'I aften får alle en pris. Dommerne var helt enige. Det var mig, mig og mig.',

  // ═══════════ HEMMELIGHEDEN ═══════════
  secret1: 'Men først en hemmelighed. Der har været en fotograf med. Hele aftenen.',
  secret2: 'I opdagede ham ikke. I havde for travlt med at falde.',
  photo1: 'Det her er kunst.',
  photo2: 'Her ser vi en sportsstjerne i sit rette element.',
  photo3: 'Smukt lys. Grimt styrt.',
  photo4: 'Det her skal op at hænge på mit køleskab. Når jeg får et køleskab.',
  photo5: 'Ingen dyr kom til skade. Bortset fra vores værdighed.',
  photoThumb: 'Og her er min tommelfinger. Den er med på rigtig mange.',
  photoEnd: 'Nå. Det var beviserne. Nu til priserne!',

  // ═══════════ PRISERNE ═══════════
  to1: 'Og prisen går til …',
  to2: 'Kuverten, tak. Og det er …',
  to3: 'Kan I gætte det? Det er …',
  to4: 'Jeg er så spændt. Og jeg ved det endda godt. Det er …',
  to5: 'Trommer, tak! Vinderen er …',
  to6: 'Åh, den er velfortjent. Det er …',
  toLast: 'Og den sidste pris går til … ja, der er jo kun én tilbage!',
  kurt1: 'Og vinderen er … KURT! Åh! Det havde jeg slet ikke ventet! Jeg vil gerne takke min mor, min oplader og alle de små skruer …',
  kurt2: 'Hvad? Nå. Jeg holdt den på hovedet.',

  // ═══════════ POINTENE ═══════════
  score1: 'Alle har fået en pris. Men der mangler én. Den store!',
  score2: 'Jeg har fundet pointene! De lå i fryseren. Bag ved en pakke ærter.',
  score3: 'Op med jer! Jo flere point, jo højere kommer I. Hvem har højdeskræk?',
  board1: 'Runde ét! Dengang verden var flad!',
  board2: 'Runde to! Med ben, buler og alt for meget fart!',
  boss: 'Kedezilla! Lige mange til alle. Sådan er venner!',
  shop: 'Og så butikken. Hov! Den vej plejer det ikke at gå!',
  other: 'Og lidt af hvert. Blandt andet for pænt tøj!',
  bumper: 'Og nu mangler kun finalen. Målene på isen. De afgør det hele.',
  dark: 'Sluk lyset! Hold hinanden i hånden. Eller i øret. Det er lige meget.',
  close: 'De følges ad! Jeg kan ikke se på det! Jeg kigger!',
  winKids: `DET ER ${K.toUpperCase()}! ${K} har vundet HELE aftenen! De voksne kan bare komme igen næste år!`,
  winAdults: `DET ER ${V.toUpperCase()}! ${V} har vundet HELE aftenen! Og det kommer vi til at høre om hele næste år!`,
  winBoth: 'DET STÅR HELT LIGE! Alle har vundet! Det har jeg aldrig prøvet før! Jeg har kun én pokal!',
  cup: 'Her er Kurt-Pokalen! Den ligner en, I kender. Og den kan ikke gå i opvaskemaskinen.',
  cake: 'Og til andenpladsen: en kransekage! Den er næsten bedre. Man kan spise den!',
  up: 'Kom op til os andre! Vi skal stå sammen!',

  // ═══════════ BILLEDET ═══════════
  picture1: 'Og så et familiebillede. Kan I huske, hvor pæne I var, da vi begyndte?',
  pose: 'Tryk på knapperne, og find den vildeste stilling! I har otte sekunder!',
  picture2: 'Alle sammen! Sig RØDKÅL!',
  picture3: 'Før … og efter. Jeg kan bedst lide efter!',
  noPicture: 'Hold da op, hvor ser I ud! Det bliver årets billede!',
  poster: 'Og her er jeres plakat! Den kan hænge på et køleskab. Hvis man har et.',
  thanks: 'Tusind tak for i aften! Kig godt på plakaten. For når I er klar, mangler vi kun én ting. Og den siger BANG!',
};

/** En pris. */
export interface Prize {
  id: string;
  title: string;
  icon: string;
  /** Det, der er talt i spillene … */
  stat?: Stat;
  /** … eller i finalen. (Ingen af delene: så kan alle få den.) */
  deed?: Deed;
  /** Hvad tallet er for noget: én, flere. */
  unit?: [string, string];
  /** Står der i stedet for et tal. */
  note?: string;
  /** Mindst så mange, ellers er den ikke sjov. */
  min?: number;
  /** Hvor gerne Kurt vil uddele den (1 = almindeligt). */
  love?: number;
  /** Billeder, der passer godt til. */
  photos?: Why[];
  say: string;
}

export const PRISER: Prize[] = [
  { id: 'kast', title: 'ÅRETS KASTEARM', icon: '💪', stat: 'hits', unit: ['træffer', 'træffere'], min: 5, photos: ['hits'], say: 'Årets kastearm! Den har ramt alt. Også noget, der slet ikke var med i spillet.' },
  { id: 'skive', title: 'ÅRETS SKYDESKIVE', icon: '🎯', stat: 'taken', unit: ['gang ramt', 'gange ramt'], min: 5, love: 1.05, photos: ['taken'], say: 'Årets skydeskive! Alle har ramt den. Og den blev stående. Det er faktisk ret sejt.' },
  { id: 'flyver', title: 'ÅRETS SVÆVEFLYVER', icon: '🪂', stat: 'falls', unit: ['flyvetur', 'flyveture'], min: 2, love: 1.15, photos: ['falls'], say: 'Årets svæveflyver! Flyveturene var korte. Men udsigten var fantastisk.' },
  { id: 'pandekage', title: 'ÅRETS PANDEKAGE', icon: '🥞', stat: 'flat', unit: ['gang mast flad', 'gange mast flad'], min: 1, love: 1.25, photos: ['flat'], say: 'Årets pandekage! Tynd, sprød og helt flad. Men altid oppe igen. Med syltetøj på.' },
  { id: 'maal', title: 'ÅRETS MÅLMASKINE', icon: '⚽', stat: 'goals', unit: ['mål', 'mål'], min: 2, love: 1.1, photos: ['goals'], say: 'Årets målmaskine! Den kører på saftevand og larm.' },
  { id: 'helt', title: 'ÅRETS SUPERHELT', icon: '🦸', stat: 'saves', unit: ['redning', 'redninger'], min: 2, love: 1.1, photos: ['saves'], say: 'Årets superhelt! Har reddet bolde, venner og hele stemningen.' },
  { id: 'slik', title: 'ÅRETS SLIKMUND', icon: '🍭', stat: 'sweets', unit: ['stykke slik', 'stykker slik'], min: 6, photos: ['sweets'], say: 'Årets slikmund! Tandlægen sender sin varmeste hilsen. Og en regning.' },
  { id: 'bang', title: 'ÅRETS KANONSLAG', icon: '🧨', stat: 'bombs', unit: ['kæmpe BANG', 'kæmpe BANG'], min: 4, photos: ['bombs'], say: 'Årets kanonslag! Naboen har ringet. Naboens nabo har også ringet.' },
  { id: 'dans', title: 'ÅRETS DANSESKO', icon: '🕺', stat: 'perfects', unit: ['gang PERFEKT', 'gange PERFEKT'], min: 6, photos: ['perfects'], say: 'Årets dansesko! De er så hurtige, at fødderne har bedt om en pause.' },
  { id: 'lyn', title: 'ÅRETS LYNHJERNE', icon: '⚡', stat: 'micro', unit: ['lynspil klaret', 'lynspil klaret'], min: 3, photos: ['micro'], say: 'Årets lynhjerne! Den forstod reglerne, før jeg havde fundet på dem.' },
  { id: 'kegler', title: 'ÅRETS KEGLESKRÆK', icon: '🎳', stat: 'strikes', unit: ['strike', 'strikes'], min: 1, love: 1.1, photos: ['strikes'], say: 'Årets kegleskræk! Keglerne ryster stadig. Det gør gulvet også.' },
  { id: 'skat', title: 'ÅRETS SKATTEJÆGER', icon: '💰', stat: 'treasure', unit: ['skat', 'skatte'], min: 2, photos: ['treasure'], say: 'Årets skattejæger! Har gravet overalt. Også der, hvor vi skulle bruge gulvet.' },
  { id: 'fart', title: 'ÅRETS FARTBØLLE', icon: '🚀', stat: 'boosts', unit: ['gang turbo', 'gange turbo'], min: 5, photos: ['boosts', 'bumps'], say: 'Årets fartbølle! Bremserne er så gode som nye. De er aldrig blevet brugt.' },
  { id: 'bump', title: 'ÅRETS BULDOZER', icon: '🚧', stat: 'bumps', unit: ['bump', 'bump'], min: 6, photos: ['bumps'], say: 'Årets buldozer! Siger altid undskyld. Bagefter.' },
  { id: 'griber', title: 'ÅRETS GRIBEHANDSKE', icon: '🧤', stat: 'catches', unit: ['flot greb', 'flotte greb'], min: 2, love: 1.1, photos: ['catches'], say: 'Årets gribehandske! Griber alt. Undtagen vasketøjet.' },
  { id: 'monster', title: 'ÅRETS MONSTERTÆMMER', icon: '🐲', stat: 'boss', unit: ['pletskud på monsteret', 'pletskud på monsteret'], min: 8, love: 0.95, photos: ['boss'], say: 'Årets monstertæmmer! Monsteret har bedt om en autograf. Og et plaster.' },
  { id: 'bule', title: 'ÅRETS BULE', icon: '🤕', stat: 'crashes', unit: ['sammenstød', 'sammenstød'], min: 3, photos: ['crashes'], say: 'Årets bule! Den er så stor, at den har fået sit eget postnummer.' },
  { id: 'makker', title: 'ÅRETS MAKKER', icon: '🤝', deed: 'assists', unit: ['aflevering til mål', 'afleveringer til mål'], min: 1, love: 1.1, say: 'Årets makker! Giver bolden videre. Det kunne jeg selv lære noget af.' },
  { id: 'stolpe', title: 'ÅRETS STOLPESKUD', icon: '🥅', deed: 'posts', unit: ['gang på stolpen', 'gange på stolpen'], min: 2, love: 1.05, say: 'Årets stolpeskud! Så tæt på. Stolpen skriver stadig om det i sin dagbog.' },
  { id: 'langtur', title: 'ÅRETS LANGTUR', icon: '🛞', deed: 'metres', unit: ['meter på is', 'meter på is'], min: 150, love: 0.9, say: 'Årets langtur! Har kørt så langt på isen, at Norge vinkede.' },
  { id: 'parkering', title: 'ÅRETS PARKERING', icon: '🅿️', deed: 'parked', unit: ['gang midt i målet', 'gange midt i målet'], min: 2, love: 1.05, say: 'Årets parkering! Bilen holdt midt i målet. Bøden er på vej.' },
  { id: 'vinder', title: 'ÅRETS VINDERTYPE', icon: '🏅', stat: 'won', unit: ['sejr', 'sejre'], min: 3, love: 0.85, photos: ['won'], say: 'Årets vindertype! Vinder så tit, at pokalskabet har bedt om mere plads.' },

  // ── Uden tal: til dem, der har brugt aftenen på noget vigtigere ──
  { id: 'smil', title: 'ÅRETS SMIL', icon: '😁', note: 'helt uden batterier', say: 'Årets smil! Det lyser så meget, at jeg har slukket en lampe.' },
  { id: 'frisure', title: 'ÅRETS FRISURE', icon: '💇', note: 'holder hele natten', say: 'Årets frisure! Den har klaret storm, slim og en trold. Og den sidder der endnu.' },
  { id: 'humor', title: 'ÅRETS GODE HUMØR', icon: '🌞', note: 'smitter meget', say: 'Årets gode humør! Det smitter. Jeg har fået det i ventilatoren.' },
  { id: 'vaaben', title: 'ÅRETS HEMMELIGE VÅBEN', icon: '🕵️', note: 'tophemmeligt', say: 'Årets hemmelige våben! Ingen så det komme. Heller ikke mig. Og jeg har øjne på en skærm.' },
  { id: 'heppekor', title: 'ÅRETS HEPPEKOR', icon: '📣', note: 'kan høres i Sverige', say: 'Årets heppekor! Én person. Lyd som hundrede.' },
  { id: 'sej', title: 'ÅRETS SEJESTE', icon: '😎', note: 'helt iskold', say: 'Årets sejeste! Så sej, at isen på banen blev misundelig.' },
  { id: 'fantasi', title: 'ÅRETS FANTASI', icon: '🦄', note: 'uden opskrift', say: 'Årets fantasi! Den finder på ting, som jeg ikke engang kan slå op.' },
];

export const KAARING_TEKST = {
  name: 'KURT-PRISEN',
  year: String(CONFIG.year),
  sub: 'Verdens fineste prisuddeling',
  /** Skiltet, når Kurt læser kuverten forkert. */
  kurtWins: 'ÅRETS KURT',
  kurtNote: 'helt uventet',

  // ── Hemmeligheden ──
  secret: 'HEMMELIGT',
  proof: 'BEVIS',
  thumb: 'Kurts tommelfinger',

  // ── Knapperne ──
  drum: 'TROMMEHVIRVEL!',
  drumHow: 'Tryk, tryk, tryk!',
  roses: 'Tryk, og kast roser!',
  jump: 'Tryk, og hop!',
  pose: 'Tryk, og find den vildeste stilling!',

  // ── Pointene ──
  scoreTitle: 'DEN STORE PRIS',
  frozen: 'Holdbar til 2031',
  parts: {
    board1: ['RUNDE 1', '🕹️'],
    board2: ['RUNDE 2', '🧊'],
    boss: ['KEDEZILLA', '🐲'],
    shop: ['BUTIKKEN', '🛒'],
    bumper: ['FINALEN', '⚽'],
    other: ['LIDT AF HVERT', '🎉'],
  } as Record<string, [string, string]>,
  points: 'point',
  tie: 'ALLE VINDER',
  wins: 'VINDER',
  winSub: `NYTÅRSQUIZZEN ${CONFIG.year}`,
  cup: 'KURT-POKALEN',
  second: 'Vinder af en kransekage',

  // ── Billedet og plakaten ──
  family: 'Familiebilledet',
  /** Det, der står i kameraets søger. */
  finder: 'SELVUDLØSER',
  before: 'FØR',
  after: 'EFTER',
  say: 'Sig RØDKÅL!',
  poster: 'Nytårsquizzen',
  /** I stemplet på plakaten. */
  stamp: 'NYTÅRSAFTEN',
  posterBy: 'Bedømt af Kunstige Kurt, som ikke tager imod klager',
  quizmaster: 'Quizmaster',

  // ── Det, man kan tage med hjem (tast D fra plakaten og resten af aftenen) ──
  keepPoster: 'gemmer plakaten',
  keepPhotos: 'gemmer alle billederne',
  keeping: 'Øjeblik …',
  keptPoster: '🖼️ Plakaten ligger i ”Overførsler”. Klar til køleskabet!',
  keptPhotos: '📸 Alle billederne ligger i ”Overførsler”',
  file: `nytaarsquiz-${CONFIG.year}`,
  albumTitle: 'Kurts hemmelige album',

  // ── Hvad der står under billederne: {a} er den, det handler om, {b} er den, der gjorde det ──
  captions: {
    hits: ['{a} rammer plet'],
    taken: ['{a} blev ramt', '{b} rammer {a}'],
    goals: ['MÅL af {a}!'],
    sweets: ['{a} spiser mellemmad'],
    bombs: ['{a} siger BANG'],
    perfects: ['{a} er PERFEKT'],
    micro: ['{a} tænker hurtigt'],
    strikes: ['{a} laver STRIKE', '{a} og {b} laver STRIKE'],
    falls: ['{a} på flyvetur'],
    treasure: ['{a} finder guld'],
    boosts: ['{a} har travlt'],
    bumps: ['{a} kommer forbi'],
    saves: ['{a} redder det hele', '{a} redder {b}'],
    boss: ['{a} og en ny ven', '{a}, {b} og en ny ven'],
    crashes: ['{a} finder en væg'],
    flat: ['{a} som pandekage', '{b} laver {a} til pandekage'],
    catches: ['{a} griber den!'],
    won: ['{a} vinder!', '{a} og {b} vinder!'],
    group: ['Hele holdet'],
    foto: ['{a} live fra stuen', '{a} og {b} live fra stuen'],
  } as Partial<Record<Why, string[]>>,
  /** Et billede fra værtens telefon, hvor der ikke er valgt nogen (eller rigtig mange). */
  living: 'Live fra stuen',
};
