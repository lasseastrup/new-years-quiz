// ─────────────────────────────────────────────────────────────────────────────
//  OVERRASKELSERNE mellem felterne på de to spilleplader.
//
//  Med mellemrum går noget galt: reklamepause, strømsvigt, et gammelt spørgsmål
//  slipper løs, lykkehjulet, Kurts mor ringer, falsk midnat …
//  Slå dem fra i src/config.ts (surprises), eller spring én over på aftenen
//  ved at trykke "næste" to gange hurtigt.
//
//  KURVE er det, der bliver SAGT. Retter du en linje, skal stemmen laves igen
//  (npm run voice). KURVE_TEKST og listerne nedenunder er tekst på skærmen: ret frit.
// ─────────────────────────────────────────────────────────────────────────────

export const KURVE = {
  // ── reklamepausen (holdenes egne figurer er med i reklamen) ──
  adIntro: 'Stop! Nu skal vi holde reklamepause. Nogen skal jo betale for mine batterier.',
  ad1: 'Kender I det? En voksen, der bare snakker. Og snakker. Og snakker?',
  ad2: 'Så prøv Voksen-Stille! Nu på spraydåse. Med duft af jordbær.',
  ad3: 'Ét enkelt pust, og der er helt ro i ti minutter.',
  ad4: 'Før to tusind og treogtyve kroner. Nu kun tre slikkepinde!',
  ad5: 'Virker ikke på bedsteforældre. Må ikke bruges på hamstere, buschauffører og statsministre. Kan give ternede fødder.',
  adSkip: 'Nu må I springe reklamen over. Hvis I altså kan ramme knappen!',
  adDone: 'Tak, fordi I så med. Voksen-Stille er desværre udsolgt.',

  // ── strømsvigtet (find musen med lommelygterne) ──
  dark1: 'Psst. Det er bare mig. Strømmen er gået.',
  dark2: 'Jeg kan høre noget, der gnaver i min ledning.',
  dark3: 'Tag lommelygterne, og hold lyset på musen! Den hader lys.',
  darkBear: 'Hov! Det dér så I ikke. Det er ikke min bamse.',
  darkFound: 'Fanget! Den havde stikket i munden hele tiden.',
  darkNone: 'Den stak af. Men den tabte stikket. Det tæller.',
  darkOn: 'Lys! Jeg elsker lys. Og musen må gerne blive. Ingen skal være alene nytårsaften.',

  // ── et af de gamle spørgsmål slipper løs (optakten til Kedezilla) ──
  oldQ: 'Velkommen til Nytårsquiz. Kategori: hovedstæder. Spørgsmål et ud af fyrre.',
  oldNo: 'Nej! Nej, nej, nej! Det er et af mine gamle spørgsmål. Dem slettede jeg jo!',
  oldAll: 'Hjælp mig med at slette det! Tryk på A, alt hvad I kan!',
  oldBite: 'Av! Det bider!',
  oldGone: 'Sådan. Slettet for altid. Det kommer aldrig, aldrig tilbage.',
  oldGrowl: 'Hørte I også den lyd?',

  // ── gemmelegen (hold øje med feltet) ──
  cup1: 'Hold nu godt øje. Jeg gemmer et par point under ét af felterne. Og så blander jeg.',
  cupGo: 'Hvor er det? Vælg et felt hver!',
  cupBoth: 'I fandt det begge to! Så har jeg ikke blandet godt nok.',
  cupOne: 'Dér var det! Gode øjne.',
  cupNone: 'Forkert begge to! Det lå dér hele tiden. Næsten hele tiden.',

  // ── diasset, der spiser farve (runde 2) ──
  nib1: 'Hov! Den kube havde farve på for et øjeblik siden.',
  nib2: 'Ksch! Væk! … Det var bare et gammelt dias. Dem er der ikke flere af. Tror jeg.',

  // ── lykkehjulet ──
  wheel0: 'I spiller alt for godt. Nu skal der noget held ind i det her.',
  wheel1: 'Lykkehjulet!',
  wheel2: 'Hold knappen nede for at trække hjulet tilbage. Og giv slip!',
  wheelNext: 'Og nu det andet hold!',
  wheelPoints: 'Point ud af den blå luft. Sådan skal det være.',
  wheelPants: 'Mine gamle underbukser. Tillykke. De er af metal.',
  wheelSteal: 'Tyveri! Pointene skifter hold. Sig pænt undskyld.',
  wheelJoker: 'En joker! Gem den til et godt felt.',
  wheelDare: 'En udfordring! Læs den højt, og gør det. Så får I pointene.',
  wheelDance: 'Dansepause! Hele holdet danser, til musikken stopper.',
  wheelAll: 'Alle får point. Lidt kedeligt. Men hyggeligt.',
  wheelJackpot: 'To tusind og treogtyve point! Det felt havde jeg glemt at fjerne.',

  // ── Kurts mor ringer (hendes egne linjer begynder med "mor") ──
  mom1: 'Åh nej. Det er min mor. Lad, som om vi ikke er hjemme.',
  mom2: 'Hej mor. Jeg er på arbejde.',
  mom3: 'Mor, du holder den på hovedet.',
  mom4: 'Jeg er en robot, mor. Jeg spiser strøm.',
  mom5: 'Mor! Ikke billederne!',
  mom6: 'Vi taler aldrig om det her igen.',
  momWin: 'Mors yndlingsfelt! To hundrede point oveni. Hun bliver så stolt.',
  mor1: 'Kurt? Kurt! Jeg kan ikke se dig. Er der hul igennem?',
  mor2: 'Nå, dér er du! Har du fået noget at spise, skat?',
  mor3: 'Ved I godt, at Kurt startede som lommeregner? Se her, hvor var han nuttet!',
  mor4: 'Og det felt dér er mit yndlingsfelt. Dem, der vinder det, får to hundrede point af mig.',
  mor5: 'Husk at komme tidligt i seng, skat. Og sluk for dig selv!',

  // ── falsk midnat ──
  mid1: 'Hov! Se på uret! Klokken er jo tolv! Tæl ned med mig!',
  mid2: 'Godt nytår! Godt nytår, alle sammen! Jeg elsker jer!',
  mid3: 'Vent lige. Hvad siger jeres telefoner? … Nå.',
  mid4: 'Jeg har vist glemt at skrue tiden tilbage. Vi lader, som om det her aldrig er sket.',

  // ── noget stort går forbi ──
  big1: 'Hvad var det?',
  big2: 'Det var nok bare min mave. … Jeg har ikke nogen mave.',
};

/** Det, den voksne siger i reklamen. Skriv gerne det, I selv altid siger! */
export const VOKSENSNAK = [
  'I min tid …',
  'Har I husket overtøj?',
  'Hvem har taget mine briller?',
  'Sluk lige lyset!',
  'Vi skal snart hjem!',
  'Skru lige ned!',
  'Det koster jo penge!',
  'Har du vasket hænder?',
  'Da jeg var barn …',
  'Ikke på sofaen!',
  'Bare én bid mere.',
  'Hvad siger man?',
  'Nu tæller jeg til tre!',
  'Fordi jeg siger det!',
  'Så gør vi det i morgen.',
  'Er der mere kaffe?',
];

/** Lykkehjulets udfordringer. Værten trykker "næste", når holdet har gjort det. */
export const UDFORDRINGER = [
  'Hele holdet står på ét ben, mens de andre tæller til tyve.',
  'Syng en fødselsdagssang for Kurt – som robotter.',
  'Giv alle på det andet hold en high five.',
  'Tal som pirater, til næste felt er spillet.',
  'Sig ”rødgrød med fløde” ti gange – så hurtigt I kan.',
  'Lav en levende orm hele vejen rundt om bordet.',
  'Hold en nytårstale på tyve sekunder.',
  'Sig noget rigtig pænt til én på det andet hold.',
  'Vis jeres bedste sejrsdans – i slowmotion.',
  'Byt pladser i sofaen. Alle sammen!',
];

export const KURVE_TEKST = {
  skipHint: 'Tryk igen for at springe overraskelsen over',

  // reklamen
  adTag: 'REKLAME',
  adProduct: ['VOKSEN-', 'STILLE'],
  adSmall: 'NU MED JORDBÆR',
  adNew: 'NYHED!',
  adBefore: 'FØR 2.023 KR.',
  adNow: 'NU: 3 SLIKKEPINDE',
  adWait: 'Spring over om',
  adButton: 'SPRING OVER',
  adDont: 'SPRING IKKE OVER',
  adQuiet: '…',
  adRule: 'Tryk først!',

  // strømsvigtet
  noSignal: 'INTET SIGNAL',
  noSignalSub: 'HDMI 1 · Kontrollér kablet',
  darkRule: 'HOLD LYSET PÅ MUSEN',
  darkFind: ['En enlig sok', 'Kurts bamse', 'Bedstes gebis', 'En sovende flagermus', 'Ost fra 1998', 'Side 7 af 40'],

  // det gamle spørgsmål
  oldTitle: 'Spørgsmål 1 af 40',
  oldQuestion: 'Hvad hedder hovedstaden i Australien?',
  oldAnswers: ['Sydney', 'Canberra', 'Melbourne', 'Ved ikke'],
  oldAngry: ['GRRR!', 'AV!', 'STOP SÅ!', 'LAD VÆRE!'],
  oldDelete: 'Vil du slette ”Spørgsmål 1 af 40”?',
  oldYes: 'JA!',
  oldMost: 'Flest tryk',
  oldBin: 'PAPIRKURV',

  // gemmelegen
  cupTitle: 'HOLD ØJE!',
  cupPick: 'HVOR ER DET?',
  cupWrong: [['🧦', 'En sok'], ['💨', 'Luft'], ['🕸️', 'Støv'], ['🕳️', 'Et hul'], ['🫥', 'Ingenting'], ['👵', 'Kurts mor'], ['🍟', 'Kolde fritter'], ['😬', 'Næsten!']],

  // lykkehjulet
  wheelTitle: 'LYKKEHJULET',
  wheelHold: 'Hold nede …',
  wheelDare: 'UDFORDRING',
  wheelDone: 'Værten trykker ”næste”, når det er gjort',
  wheelFields: { pants: 'UNDERBUKSER', steal: 'STJÆL 200', joker: 'JOKER', dare: 'UDFORDRING', dance: 'DANS!', all: 'ALLE +200' },

  // Kurts mor
  momCall: 'MOR',
  momSub: 'videoopkald',
  momAnswer: 'TAG TELEFONEN!',
  momPhotos: ['Kurt, 0 år', 'Første bad', 'På potten!'],
  momField: 'MORS FELT  +200',

  // falsk midnat
  midHappy: 'GODT NYTÅR!',
  midNot: 'Klokken er kun',
  // noget stort går forbi: overskriften og det, der står på papiret, det taber
  shadowSlide: ['Dagsorden', 'Spise jeres farver', 'Eventuelt'],
};
