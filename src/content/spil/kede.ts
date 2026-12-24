// ─────────────────────────────────────────────────────────────────────────────
//  KEDEZILLA – aftenens store overraskelse, midt i det hele (mellem runde 2 og
//  butikken). Alle de kedelige slides, som Kurt slettede i starten af aftenen,
//  er blevet til et monster. Børn og voksne skal slå det SAMMEN.
//
//  KEDE       = det, der bliver sagt højt. Linjer, der begynder med "m_", siges
//               af monsteret, som har sin egen stemme (se content/stemmer.ts).
//  KEDE_TEKST = det, der står på skærmen.
//
//  Retter du en linje i KEDE, skal stemmen laves igen: npm run voice
// ─────────────────────────────────────────────────────────────────────────────

export const KEDE = {
  // ── Åbningen: det ligner butikken … ──
  shop: 'Velkommen til Kurts butik! I dag er der tilbud på næsten …',
  trash1: 'Øh. Kan I huske alle de kedelige slides, jeg slettede i starten af aftenen?',
  trash2: 'Dem lagde jeg i papirkurven. Og den … er lige gået i stykker.',
  grey: 'Hvor blev farverne af? Jeg er helt grå! Jeg kan ikke engang finde på en joke!',
  m_hello: 'Hej. Og velkommen.',
  m_name: 'Mit navn er Kedezilla. Jeg har totusind og treogtyve slides. Dem gennemgår vi nu. Alle sammen.',
  never: 'Totusind og treogtyve?! Så er den først færdig til påske! Så bliver det aldrig nytår!',
  only: 'I er de eneste, der har farver tilbage. Børn og voksne: Nu er I på samme hold!',

  // ── Reglerne ──
  rule1: 'Tryk A for at kaste maling. Mal monsteret, til det ikke er kedeligt mere!',
  rule2: 'Alt, der er rødt på jorden, gør ondt. Løb væk, eller hop med B!',
  rule3: 'Bliver du ramt, falder du i søvn. Så skal en ven røre ved dig, så du vågner.',

  // ── Første del: mal den! ──
  first: 'Det virker! Den får farver på!',
  jump: 'Hop! Tryk B, når bølgen kommer!',
  pie: 'Stil jer i det grønne stykke! Skynd jer!',
  pie2: 'To procent sjov! Nu skal I stå tæt!',
  light: 'Løb fra lyset! Og kast maling på dens skærm!',
  blind: 'Den kan ikke se noget! Godt kastet!',
  bucket: 'En spand maling! Det næste kast bliver kæmpestort!',
  shake: 'Den ryster malingen af sig! Den har åbenbart flere slides!',
  all: 'VÅGN OP! Det var da utroligt!',
  m_bullets: 'Første punkt. Andet punkt. Og tredje punkt.',
  m_letters: 'Husk at læse det med småt.',
  m_bars: 'Som I kan se på grafen, går det op.',
  m_pie: 'Her er et diagram. Det meste er kedeligt.',
  m_stomp: 'Næste slide.',
  m_beam: 'Nu slukker vi lyset. Og sidder helt stille.',

  // ── Mellem kampens dele skifter I: så får nogle andre controllerne ──
  m_pause: 'Så holder vi pause. Der er kaffe. Og en tør kiks.',
  change1: 'Den holder pause! Skynd jer: Skift! Giv controllerne videre!',
  m_over: 'Pausen er slut.',
  change2: 'Den ser stjerner! Skynd jer: Skift en gang til!',

  // ── Anden del: inde i diasshowet ──
  m_yawn: 'Nu bliver jeg … træt.',
  suck: 'Den gaber! Hold fast i noget! Der er ikke noget at holde fast i!',
  inside1: 'Hvor er I henne? Åh nej. I er inde i diasshowet. Det fra totusind og treogtyve!',
  inside2: 'Hop på bogstaverne! De kan ikke tåle, at nogen har det sjovt!',
  mouse: 'Pas på musen! Den maler bogstaverne grå igen. Hop oven i hovedet på den!',
  grab: 'Den tog en voksen! Nå. Det må den godt.',
  copy: 'Ha! Den kom til at kopiere dig! Nu er der to af dig!',
  m_next: 'Næste slide, tak.',
  close: 'Vil I afslutte diasshowet? Ja! Hop på JA!',
  runaway: 'Knappen løber! Hvem har lært den det?',
  smash: 'Slut på diasshowet? Så hop! Hop alle sammen, til det går i stykker!',

  // ── Tredje del: Kæmpe-Kurt ──
  out: 'I kom ud! Og I er ikke spor flade. Næsten.',
  enough: 'Nu er det nok. Ingen skal kalde mine venner for et punkt på dagsordenen.',
  grow1: 'Kurt!',
  grow2: 'Opgradering!',
  grow3: 'KÆMPESTOR!',
  crew: 'Hop op på mig! I styrer hver jeres del af mig. Når ringen lukker sig, trykker I!',
  hit1: 'BUM! Lige i skærmen!',
  hit2: 'Sådan gør en robot!',
  hit3: 'Den kunne mærkes helt ned i tastaturet!',
  miss1: 'Av! Min fine hat!',
  miss2: 'Det kildede. På den onde måde.',
  perfect: 'Alle fire! I er jo ét stort … mig!',
  hang: 'Kurt … svarer … ikke …',
  restart: 'Tak! Har I prøvet at slukke og tænde? Ja, det har I!',
  swap: 'Ups! Ledningerne er byttet om! Nu styrer I noget helt andet!',
  final: 'Nu skyder den med alt, hvad den har! Alle sammen: HAMR PÅ A!',
  more: 'Mere! Råb! Hamr! Det hjælper, når I råber!',

  // ── Slutningen ──
  m_what: 'Hvad er det, der sker … inde i mig?',
  m_fun: 'Er det her … sjov?',
  yes: 'Ja. Det hedder sjov. Det er sådan noget, vi laver her.',
  m_join: 'Jeg ville jo bare så gerne … være med.',
  hat: 'Så kom da med! Men alle skal have hat på.',
  points: 'Tusind point til BEGGE hold! For første gang i aften har I vundet sammen!',
  back: 'Nå! Hvor kom vi fra? Nå ja. Butikken!',
};

export const KEDE_TEKST = {
  title: 'KEDEZILLA',
  icon: '🥱',
  sub: 'Verdens kedeligste monster',
  /** På kortet, i stedet for "VS". */
  mid: 'SAMMEN',
  reward: 'point til begge hold',
  howStick: 'Løb',
  howA: 'Kast maling',
  howB: 'Hop',
  howRed: 'Rødt gør ondt',
  howWake: 'Væk dine venner: rør ved dem',
  /** Når nedtællingen er slut. */
  go: 'MAL DEN!',

  // Den falske butik og papirkurven
  trashBar: 'Papirkurv',
  trashFull: 'Papirkurven er fuld.',
  trashItems: '2.023 kedelige slides kan ikke være her mere.',
  trashAsk: 'Vil du lukke dem ud?',
  yes: 'Ja',
  no: 'Nej',
  trashOut: 'Lukker 2.023 slides ud …',

  // Navneskiltet
  cardName: 'KEDEZILLA',
  cardFacts: ['47 meter høj', '2.023 slides', '0 jokes'],

  // Øverst på skærmen under kampen
  left: 'slides tilbage',
  allAsleep: 'ALLE SOVER …',

  // Angrebene (hvert får sin egen overskrift, som på et slide)
  bullets: 'Punktopstilling',
  letters: '(Disclaimer)',
  bars: 'Søjlediagram',
  pie: 'Lagkagediagram',
  stomp: 'Næste slide',
  beam: 'Projektor',
  /** Lagkagen: først det gode stykke, så resten. */
  pie1: ['SJOVT 30 %', 'KEDELIGT', 'GAB', 'MØDE', 'KEDELIGT'],
  pie2: ['SJOVT 15 %', 'MEGET KEDELIGT', 'GAB', 'SKEMA', 'BILAG'],
  pie3: ['SJOVT 2 %', 'KEDELIGT', 'KEDELIGT', 'KEDELIGT', 'KEDELIGT'],

  // Skiftet: monsteret holder pause (på dets skærm, på dets krus og på dets kiks)
  break: ['Pause', '10 sekunder'],
  breakOver: ['Pause', 'Slut'],
  mug: ['VERDENS', 'BEDSTE', 'MØDE'],
  biscuit: 'KEDE',
  /** Alle viser, at de har fundet den rigtige controller, ved at hoppe med B … */
  check: 'Hop med',
  /** … eller med styrepinden, hvis man har venstre halvdel af en delt controller. */
  checkStick: 'Hop: tryk på',

  // Inde i diasshowet
  slide1: ['HEJ OG', 'VELKOMMEN'],
  slide2: ['TIL DEN STORE', 'NYTÅRS QUIZ', '2023!'],
  slide3: ['(Disclaimer)', 'Alt er lavet med AI.', 'Også monsteret.', 'Det beklager vi.'],
  notes: 'Klik for at tilføje noter',
  goal: 'HOP PÅ ALLE BOGSTAVERNE!',
  closeBar: 'Diasshow',
  closeAsk: 'Vil du afslutte diasshowet?',
  /** Når nogen har fanget JA-knappen. */
  goalYes: 'FANG KNAPPEN! HOP PÅ JA!',
  theEnd: 'Slut på diasshow. Klik for at afslutte.',
  goalSmash: 'HOP, TIL DET GÅR I STYKKER!',
  undo: 'Fortryd',
  menu: ['Klip', 'Kopiér', 'Sæt ind'],

  // Kæmpe-Kurt: hvem styrer hvad
  shield: 'SKJOLD',
  fist: 'NÆVE',
  rocket: 'RAKET',
  laser: 'LASER',
  perfect: 'PERFEKT!',
  good: 'GODT!',
  okay: 'TJA …',
  /** Skjoldet kom ikke op i tide. */
  late: 'AV!',
  tooLate: 'FOR SENT!',
  blocked: 'KLONK!',
  everyone: 'ALLE FIRE!',
  combo: 'KOMBO',
  big: 'KÆMPE-KURT!',
  swapped: 'LEDNINGERNE ER BYTTET OM!',
  hangTitle: 'Kurt svarer ikke',
  hangText: 'Venter på, at nogen hamrer på A …',
  mash: 'HAMR PÅ',
  /** Spøgen med råbe-måleren. */
  shout: 'RÅBE-MÅLER',
  shoutFake: '(Kurt har ingen mikrofon. Men det lød godt!)',

  // Slutningen
  together: 'SAMMEN KAN I ALT!',
  won: 'DET ER IKKE KEDELIGT MERE!',
};
