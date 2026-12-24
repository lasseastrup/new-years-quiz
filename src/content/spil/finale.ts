// ─────────────────────────────────────────────────────────────────────────────
//  FINALEN – Kurts butik og BUMPERBOLD, to mod to på is.
//
//  FINALE       = det, Kurt siger højt (han er kommentator i kampen).
//  FINALE_TEKST = det, der står på skærmen, på bandereklamerne og storskærmen.
//
//  Retter du en linje i FINALE, skal stemmen laves igen: npm run voice
//  (Varerne i butikken – navne, tekster og priser – står i content/shop.ts.)
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../../config.ts';

/** Antal runder i finalen. (0 i config = lige så mange, som det største hold har medlemmer: så kommer alle til at køre.) */
export const FINALE_LEGS: number = CONFIG.finale.legs || Math.max(...Object.values(CONFIG.teams).map((t) => t.members.length));

/** 2025 → "totusind og femogtyve" */
const aar = (y: number): string => {
  const en = ['', 'en', 'to', 'tre', 'fire', 'fem', 'seks', 'syv', 'otte', 'ni'][y % 10];
  const ti = ['', 'ti', 'tyve', 'tredive', 'fyrre'][Math.floor((y % 100) / 10)] ?? '';
  return `totusind og ${en ? `${en}og${ti}` : ti}`;
};
const stort = (s: string): string => s[0].toUpperCase() + s.slice(1);

const Y = CONFIG.year;
const K = CONFIG.teams.kids.name;
const V = CONFIG.teams.adults.name;
/** Hvert fjerde år er et skudår. (Det må man gerne lave sjov med til fodbold.) */
const skud = (Y - 2) % 4 === 0;

export const FINALE = {
  // ═══════════ BUTIKKEN ═══════════
  shop1: 'Velkommen til Kurts butik! Denne gang åbner den rigtigt. Jeg har skruet den fast.',
  shop2: 'Finalen kommer om lidt, og jeres biler er helt almindelige. Det kan vi ikke have!',
  shop3: 'Brug jeres point på opgraderinger. I har plads til tre. A køber, og B fortryder.',
  shop4: 'De point, I bruger, er væk. Men hvert mål i finalen giver flere point tilbage. Hvis I rammer.',
  shopFree: 'Et hold er langt bagud. Så den første ting er gratis. Det hedder fair play. Eller udsalg.',
  shopKede: 'Og den lille dér? Den har søgt job som målmand. Den var den eneste ansøger.',
  buy1: 'God smag! Næsten lige så god som min!',
  buy2: 'Et fremragende valg! Det siger jeg til alle. Men I er de første, jeg mener det om.',
  buy3: 'Solgt! Ingen retur, ingen garanti, ingen brugsanvisning!',
  buy4: 'Den sælger vi rigtig mange af! Det her var den første.',
  buyTurbo: 'Raketmotorer! Husk at bremse. Der følger ikke bremser med.',
  buyBig: 'Kæmpebiler! Så fylder I også mere på parkeringspladsen!',
  buyPlough: 'Sneploven! Den skubber til alt. Også til dem, der ikke er sne!',
  buyCannon: 'Snekanonen! Den skyder med lidt for meget sne. Og lidt for meget kraft!',
  buyFreeze: 'Frysestrålen! Perfekt til fjender og fiskepinde!',
  buyMagnet: 'Boldmagneten! Bolden kan ikke lade være med at elske jer!',
  buySnowman: 'En snemand! Han bevæger sig ikke meget. Men det gør han godt!',
  buyKeeper: 'Pingvinen! Dygtig målmand. Men han bukker, hver gang han redder!',
  buyKede: 'Lille Kedezilla! Den fortæller bolden om totusind og treogtyve, og så falder den i søvn!',
  buyBiggoal: 'Kæmpemål til de andre! Det er en meget fræk gave!',
  buyHat: 'Guldhatte! De gør absolut ingenting. Men SE dem lige!',
  undo1: 'Fortrudt! Vi lader, som om det aldrig er sket.',
  undo2: 'Tilbage på hylden! Den føler sig lidt afvist.',
  poor: 'Det har I ikke point til. Jeg tager heller ikke imod knapper.',
  full: 'Bilerne er fyldt op! Mere kan jeg ikke skrue på!',
  waiting: 'Det ene hold er færdigt. Det andet hold overvejer stadig sin livsstil.',
  hurry: 'Butikken lukker om lidt! Jeg skal selv nå finalen!',
  shopDone: 'Tak for handlen! Og nu: Kør ud på isen. Det er tid til FINALEN!',
  shopNone: 'Nogen har ikke købt noget. Det er enten meget modigt eller meget sparsommeligt.',

  // ═══════════ FINALEN: ÅBNINGEN ═══════════
  open1: 'Mine damer og herrer, børn og snemænd: Velkommen til Kurts Isstadion!',
  open2: 'Det er udsolgt! Jeg har selv købt halvdelen af billetterne!',
  secret: 'Fra nu af er pointene hemmelige. Selv for mig. Jeg har gemt dem et sted, jeg har glemt.',
  /** Kun hvis der er langt mellem holdene (config: finale.goalPointsMax). */
  dear: 'Og i aften giver hvert mål EKSTRA mange point! Det har jeg lige bestemt. Det er mit stadion!',
  rule1: 'Bolden er det gamle år. Det vil ikke gå hjem. Så nu skyder vi det ud!',
  rule2: 'Kør med pinden, og bump med A. Holder I A inde og giver slip, siger det BANG!',
  rule3: 'B er jeres særlige ting. Og rammer I bolden lige efter jeres makker, går der ild i den!',
  rule4: 'Alle skal ud at køre. Så efter hver runde skifter vi chauffører.',

  // ═══════════ RUNDERNE ═══════════
  leg1: 'Første runde! Find ud af, hvor bremsen er. Der er ikke nogen.',
  leg2: 'Anden runde! Jeg synes, jeg kan høre noget oppe over stadion.',
  leg3: 'Tredje runde! Børge og Misser sidder stille. Det gør mig nervøs.',
  legMore: 'Så er vi i gang igen! Isen er glat, og stemningen er varm!',
  legLast: 'Sidste runde! Alle mål tæller DOBBELT! Også de grimme!',
  ready1: 'Zorp kommer med bolden. Den var på tilbud i rummet.',
  ready2: 'Bolden er klar. Er I? Nå, vi starter alligevel!',

  // De andre gamle år falder ned fra himlen
  years: 'Hov! De andre gamle år vil også med! De tæller alle sammen!',
  year1: `${stort(aar(Y - 1))} er tilbage! Det havde glemt sin hue!`,
  year2: skud ? `${stort(aar(Y - 2))}! Det var et skudår! Derfor hopper det!` : `${stort(aar(Y - 2))} er her også! Hvem har givet den adressen?`,
  year3: `Åh nej. ${stort(aar(Y - 3))}. Publikum gaber allerede.`,
  yearOut1: 'Og ud røg det år også!',
  yearOut2: 'Ét år mindre! Nu er der plads i skabet!',
  yearOut3: 'Farvel og tak! Husk at lukke døren!',
  yearBore: 'Det kedelige år er væk! Publikum er vågnet!',

  // Kæmperne løfter banen
  tilt1: 'Børge vil gerne se bedre. Så han løfter lige banen!',
  tilt2: 'Nu løfter Misser også! Slip, Misser! SLIP!',
  tilt4: 'Børge igen! Vi er snart i et andet postnummer!',
  shake: 'De ryster den! Vi er ikke en snekugle, Børge!',

  // Sidste runde
  dark: 'Hvem slukkede lyset?! Tyve sekunder! Tænd forlygterne!',
  ten: 'Ti sekunder! Nu skal der ske noget!',

  // Gyldent mål
  golden: 'Det står lige! Så spiller vi GYLDENT MÅL! Næste mål vinder hele kampen!',
  goldenGrow: 'Målene vokser! De gider ikke vente længere!',
  goldenAll: 'Alle årene på én gang! Skyd på noget!',
  goldenWalk: 'Nu gider bolden ikke mere! Den går selv hjem! Det tæller!',

  // ═══════════ MÅL ═══════════
  goal1: 'MÅÅÅÅL! Lige i hængekøjen! Og den lå der nogen i!',
  goal2: 'MÅL! Det gamle år er smidt ud! Det nåede ikke engang at tage jakke på!',
  goal3: 'MÅL! Sådan skyder man et år af!',
  goal4: 'MÅL! Jeg så det komme, lige efter det skete!',
  goal5: 'MÅÅÅL! Sikke en bane! Sikke en bold! Sikke en kommentator!',
  goal6: 'MÅL! Den sad som en hue på en snemand!',
  goalFire1: 'MÅL med ild i! Har nogen et grydelåg?',
  goalFire2: 'MÅÅÅL! Den var så varm, at nettet lugter af popcorn!',
  goalOwn1: 'Selvmål! Det tæller også. Bare den anden vej.',
  goalOwn2: 'Uha! Det var den forkerte dør! Men en flot forkert dør!',
  goalEven1: 'MÅL! Og nu står det lige! Det er godt for spændingen og skidt for mine batterier!',
  goalEven2: 'MÅL! Lige! Nu kan alt ske! Det meste er allerede sket!',
  goalLead: 'MÅL! Og så er de foran! Det havde jeg også sagt, hvis nogen havde spurgt!',
  goalDouble: 'MÅL! Og det tæller DOBBELT! Det er næsten to mål!',

  // ═══════════ DET, DER SKER HELE TIDEN ═══════════
  save1: 'REDDET! Med bagsmækken!',
  save2: 'Sikke en redning! Jeg måtte blinke med begge øjne!',
  save3: 'Nej! Den var på vej ind! Nu er den på vej ud!',
  save4: 'REDDET! Det dér lærer man ikke på en køreskole!',
  post1: 'STOLPEN! Den stolpe skal have en medalje!',
  post2: 'På stangen! Jeg nåede at råbe mål. Heldigvis kun indeni!',
  fire1: 'MAKKERSKUD! Der er ild i bolden!',
  fire2: 'To makkere, én bold! Den BRÆNDER!',
  fire3: 'MAKKERSKUD! Så varmt har her ikke været siden sommer!',
  doused1: 'Ilden er slukket! Med en bil! Det står ikke i brandskolens bog!',
  doused2: 'De standsede ildkuglen! Nu lugter det lidt af brændt kofanger!',
  bump1: 'BUM! Der røg en hjulkapsel!',
  bump2: 'Av for en bule! Den må forsikringen kigge på!',
  bump3: 'Sikke et bump! Selv tribunen hoppede!',
  mate1: 'Makkerskub! Sådan hjælper man en ven!',
  mate2: 'Skub din makker! Det er helt lovligt her!',
  park1: 'Parkering forbudt! Og fjederen virker!',
  park2: 'BOING! Det er ikke en parkeringsplads. Det er et mål!',
  snore1: 'Bolden snorker! Kan nogen ikke prikke lidt til den?',
  snore2: 'Shh! Den er faldet i søvn. Væk den! Med fuld fart!',
  burst: 'Nu blev bolden sur! Man må ikke klemme gamle år!',
  bored: 'Bolden ruller selv! Den gider ikke vente på jer!',
  dizzy: 'Bolden er rundtosset! Det bliver jeg også af at se på den!',
  impatient: 'Målene keder sig! Nu vokser de!',

  // B-knappen
  cannon: 'Nytårskanon! Direkte fra forhandleren!',
  freeze1: 'Dybfrossen! Et bump fra makkeren, så er der bil igen!',
  freeze2: 'Frosset fast! Den skal tø langsomt op i køleskabet!',
  magnet: 'Bolden klistrer! Skyd, mens den er forelsket!',
  horn: 'DYYYT! Undskyld, vi er her!',

  // Dem på mål
  snowSave: 'Snemanden tog den! Med hele hovedet!',
  snowDown: 'Der røg snemanden! Nogen må finde hans gulerod!',
  penguin1: 'Pingvinen redder! Og så bukker han. Skynd jer!',
  penguin2: 'Han bukker igen! Målet er helt tomt!',
  kede1: 'Nu fortæller den om totusind og treogtyve … og bolden sover.',
  kede2: 'Godnathistorie på mål! Det virker hver gang!',

  // ═══════════ SKIFT, GENTAGELSER OG SLUT ═══════════
  legEnd1: 'Og der fløjter jeg! Slut på runden!',
  legEnd2: 'Stop! Slip bilen! Den har også brug for en pause!',
  legEnd3: 'Tiden er gået! Hvor blev den af? Nå ja. Den er bolden.',
  change1: 'Skift! Ud med de svimle, ind med de friske!',
  change2: 'Nye chauffører! Giv controlleren videre. Forsigtigt. Den har følelser!',
  change3: 'Skift! Husk at tage jeres briller, vanter og undskyldninger med!',
  replay1: 'Lad os se den igen. Fra min gode side!',
  replay2: 'I langsom gengivelse. Læg mærke til mig i baggrunden!',
  replay3: 'Det her er Kurt TV, når det er bedst!',
  newBall: 'Ny bold! Den gamle var gammel!',

  // Fankameraet: værten har sendt et billede fra stuen til storskærmen
  fan1: 'Fankameraet har fundet nogen! Vink til hele stadion!',
  fan2: 'Hov! Hvem er det på storskærmen? Tyve tusind snemænd vinker til jer!',
  fan3: 'Se op på storskærmen! Det er sådan, man bliver verdensberømt!',
  fan4: 'Stadion elsker jer! Jeg har godt nok bedt dem om det. Men de MENER det!',
  fan5: 'Kurt TV zoomer ind! Smil! Mere! MERE! Perfekt!',
  winKids: `DET ER SLUT! ${K} vinder Bumperbold! Verdensmestre! I hvert fald på den her is!`,
  winAdults: `DET ER SLUT! ${V} vinder Bumperbold! De bliver ømme i morgen, men det er det værd!`,
  winBoth: 'DET ER SLUT! Det står lige! Så er I ALLE SAMMEN verdensmestre! Det bliver dyrt i pokaler!',
  lastPush: 'Kom, alle sammen! Hold A inde, og giv det gamle år det sidste skub!',
  end1: 'Det gamle år er skudt ud. Nu mangler vi bare det nye!',
  end2: 'Men hvem vinder hele aftenen? Det ved kun jeg. Og jeg har glemt det. Kom med!',
};

export const FINALE_TEKST = {
  title: 'BUMPERBOLD',
  icon: '⚽',
  sub: 'Skyd det gamle år ud!',
  reward: 'point pr. mål',
  mid: 'FINALE',
  howStick: 'Kør',
  howA: 'Bump! Hold = SUPERBUMP',
  howB: 'Dyt!',
  /** … når nogen har købt noget til B-knappen (her kommer ikonerne bagefter). */
  howBGear: 'Brug',
  howFire: 'Skyd lige efter din makker = ILD',
  /** Det sidste ord i nedtællingen. */
  go: 'SKYD ÅRET UD!',

  // ── Rundernes navne (vises stort, når de begynder) ──
  round: 'RUNDE',
  legs: {
    plain: ['DET GAMLE ÅR', 'Skyd det ud!'],
    years: ['DE ANDRE ÅR', 'vil også være med …'],
    tilt: ['BØRGE OG MISSER', 'vil gerne se bedre …'],
    more: ['MERE BUMPERBOLD', 'fordi det er sjovt'],
    last: ['SIDSTE RUNDE', 'Alle mål tæller DOBBELT!'],
    golden: ['GYLDENT MÅL', 'Næste mål vinder!'],
  },

  // ── Store ord midt i kampen ──
  goal: 'MÅL!',
  goalTwo: 'DOBBELTMÅL!',
  own: 'SELVMÅL!',
  ownNote: 'den anden vej!',
  goalFire: 'ILDMÅL!',
  goalGold: 'GULDMÅL!',
  year: 'UD MED ÅRET!',
  fire: 'MAKKERSKUD!',
  save: 'REDDET!',
  post: 'STOLPEN!',
  mate: 'MAKKERSKUB!',
  parkingWarn: 'PARKERING FORBUDT!',
  parking: 'BOING!',
  burst: 'NU ER DET NOK!',
  frozen: 'FROSSET!',
  asleep: 'ZZZ …',
  bow: ['PINGVINEN BUKKER!', 'Målet er tomt!'],
  tilt: 'BANEN VIPPER!',
  shake: 'HOLD FAST!',
  dark: 'LYSET ER GÅET!',
  impatient: 'MÅLENE VOKSER!',
  yearsIn: 'FLERE GAMLE ÅR!',
  newBall: 'Ny bold! ⚽',
  fan: 'FANKAMERA',
  /** … når værten ikke har valgt, hvem der er på billedet. */
  fanWho: 'HVEM ER DET?',
  fanWave: 'VINK!',

  // ── B-knappen (vises ved spillerens navn) ──
  gear: {
    horn: ['📯', 'Horn'],
    cannon: ['💥', 'Kanon'],
    freeze: ['❄️', 'Frys'],
    magnet: ['🧲', 'Magnet'],
  },

  // ── Skiftet ──
  /** Vises, når alle skal trykke på deres knap for at vise, at de har fundet den rigtige controller. (Resten af kortet står i arkade.ts: SKIFT_TEKST.) */
  check: 'Dyt med',
  /** Den, der har venstre halvdel af en delt controller, dytter ved at trykke styrepinden ned. */
  checkStick: 'Dyt: tryk på',

  // ── Fjernsyn ──
  tv: 'KURT-TV',
  replay: 'GENTAGELSE',
  skip: 'spring over',
  scorer: 'Mål:',
  assist: 'sammen med',
  skipRound: 'Tryk igen for at slutte runden',
  skipEnd: 'Tryk igen for at gå videre',

  // ── Slut ──
  champions: 'VINDER BUMPERBOLD!',
  allWin: 'ALLE VINDER',
  allWin2: 'BUMPERBOLD!',
  lastPush: 'ALLE SAMMEN: HOLD',
  farewell: 'FARVEL!',
  /** Det siger det gamle år selv, på himlen (til venstre og til højre for sig selv). */
  thanks: ['TAK FOR', 'I ÅR!'],
  yearOut: `${CONFIG.year} ER SKUDT UD!`,

  // ── Bedrifterne i kampen: prisuddelingen bagefter bruger dem ──
  // [billede, titel (højst 2 × 12 tegn), hvad tallet er for noget: én, flere]
  prizes: {
    goals: ['⚽', 'MÅL-MASKINEN', 'mål', 'mål'],
    assists: ['🎯', 'ÅRETS AFLEVERING', 'aflevering', 'afleveringer'],
    saves: ['🧤', 'LIV-REDDEREN', 'redning', 'redninger'],
    fires: ['🔥', 'BRAND-CHEFEN', 'ildkugle', 'ildkugler'],
    bumps: ['💥', 'BULE-MESTEREN', 'bump', 'bump'],
    mates: ['🤝', 'BEDSTE MAKKER', 'makkerskub', 'makkerskub'],
    posts: ['🥅', 'STOLPE-SKYTTEN', 'stolpe', 'stolper'],
    supers: ['🚀', 'FART-DJÆVLEN', 'superbump', 'superbump'],
    parked: ['🚫', 'PARKERINGS-EKSPERTEN', 'flyvetur', 'flyveture'],
    specials: ['📯', 'KNAP-VIRTUOSEN', 'tryk på B', 'tryk på B'],
    touches: ['🧲', 'BOLDENS BEDSTE VEN', 'berøring', 'berøringer'],
    metres: ['🛞', 'LANGTURS-CHAUFFØREN', 'meter', 'meter'],
  },

  // ── Stadion ──
  arena: 'KURTS ISSTADION',
  /** Holdnavnene på storskærmen. */
  teams: [K.toUpperCase(), V.toUpperCase()],
  /** Det lysende skilt over begge mål: det gamle år skal ud. */
  exit: 'UDGANG',
  /** Bandereklamerne. Skriv endelig jeres egne! Højst omkring 26 tegn pr. linje. */
  ads: [
    'KURTS KEBAB · Åbent nu. Nok.',
    'BØRGES BRUGTE SNEBOLDE',
    'RØDKÅL TIL ALLE!',
    `${CONFIG.year - 3}: Nu også som sovepille`,
    'HER KUNNE DIN REKLAME STÅ',
    'KRANSEKAGE A/S – vi er på toppen',
    'MISSERS MUSEFÆLDER',
    'VANTER! Vi har kun venstre',
    'BIRTHES OTTEARMEDE MASSAGE',
    'KURT PLUS · Som Kurt. Men dyrere.',
    'ZORPS FLYTTEFIRMA · Vi løfter alt',
    'BRUNEDE KARTOFLER · Nu med mere brunt',
  ],
  /** Det løbende bånd på storskærmen, når der ikke sker andet. */
  board: ['HUSK VANTER', 'BØRGE, SÆT DIG NED', 'TILBUD: GAMMELT ÅR', 'HEJ MOR', 'KURT! KURT! KURT!'],

  // ── Butikken ──
  shop: {
    /** På skodden, før butikken åbner. */
    shut: 'LUKKET',
    shutNote: '(men ikke ret længe)',
    /** Skiltene på stadion udefra. */
    arena: 'KURTS ISSTADION',
    arenaNote: 'I aften: FINALEN · Udsolgt (næsten)',
    gates: ['INDGANG', 'OGSÅ INDGANG'],
    /** Plakaten: over og under hans ansigt. */
    poster: ['DET GAMLE ÅR', 'SKAL UD!'],
    /** Klokken på disken. */
    bell: 'FÆRDIG?',
    points: 'point',
    buy: 'Køb',
    undo: 'Fortryd',
    owned: 'KØBT',
    free: 'GRATIS',
    /** Foran forklaringen på de ting, man bruger med B. */
    whileB: 'i kampen',
    /** Når de står ved klokken. */
    done: 'Er I færdige?',
    doneNote: 'Ring på klokken, når I ikke vil have mere.',
    ring: 'Ring',
    /** Når de har ringet. */
    ready: 'Klar til finalen!',
    readyNote: 'Bilerne varmer op. De andre kigger stadig på varer.',
    wait: 'Vent, vi vil have mere!',
    /** Når noget ikke kan lade sig gøre. */
    mine: 'Den har I allerede!',
    poor: 'Det har I ikke råd til!',
    full: 'Ikke plads til mere!',
    /** Uret, når butikken snart lukker (derefter kommer sekunderne). */
    closing: 'Butikken lukker om',
    again: 'Tryk igen for at lukke butikken',
  },
};
