// ─────────────────────────────────────────────────────────────────────────────
//  MØD HOLDENE – papirteatret, hvor hele familien bliver lavet om til figurer.
//
//  HOLD siger Kurt højt: ret frit, og kør `npm run voice` bagefter.
//  HOLD_TEKST står kun på skærmen.
// ─────────────────────────────────────────────────────────────────────────────

export const HOLD = {
  velkommen: 'Velkommen til mit teater! Det hele er lavet af papir. Det var det, der var råd til.',

  // ── Controllerne ──
  styr1: 'Først skal vi have styr på controllerne. Tag en controller, og skub pinden over mod jeres eget hold. Tryk så på A!',
  styr2: 'Har I kun én controller, så del den! Den ene tager venstre side, og den anden tager højre side.',
  styrIngen: 'Øh … jeg kan ikke få øje på nogen controllere. Tænd dem, og tryk på en knap, så de vågner!',
  styrKlar: 'Perfekt! Så er der styr på det.',

  // ── Figurerne ──
  lav1: 'Nu skal I laves om til spilfigurer! Jeg har klippet jer ud i papir … men I bestemmer selv, hvordan I ser ud.',
  lav2: 'Skub pinden til siden, når I vil skifte. Tryk på A, når I vil videre. Og hvis I er i tvivl, så tryk på B. Så overrasker jeg jer!',
  naeste: 'Flot, flot, flot! Så er det de næste. Giv controllerne videre!',
  rykker: 'I ser fantastiske ud. Men nytåret venter altså ikke på nogen. Tryk på A, til I er færdige!',

  // ── Kurts små bemærkninger, når nogen vælger noget bestemt ──
  bae: 'Er det … en bæ? På hovedet? … Okay. Jeg dømmer ingen.',
  robot: 'Robotøjne! Endelig en med god smag.',
  ens: 'Hov! To af jer har den samme hat på. Det er sådan noget, der sker til meget fine fester.',
  skaldet: 'Helt skaldet! Det er meget aerodynamisk. Godt til racerløb.',
  tilfaeldig: 'Det var mig, der valgte det dér. Det klæder dig … synes jeg selv.',
  marsmand: 'Grøn hud! Velkommen til Jorden. Vi spiser kransekage her.',
  skaeg: 'Sikke et flot skæg! Er det dit eget?',
  dino: 'En dinosaur! Dem har jeg ikke set nogen af i flere år.',

  // ── Pumpen ──
  flade1: 'Se lige der! Hele familien. I ser simpelthen så godt ud … Lad os lige se jer fra siden!',
  flade2: 'Hov. I er jo … helt flade. Som pandekager!',
  pumpe: 'Bare rolig. Jeg har en pumpe! Alle sammen: Tryk på A, så hurtigt I kan!',
  pumpet: 'Så! Nu er der luft i jer. Og nej … I kan ikke få den ud igen.',

  // ── Holdfotoet ──
  foto: 'Og nu: holdfoto! Find en sjov pose med A. Når kameraet tæller ned, skal I stå helt stille!',
  fotoKlar: 'Flot! I blinkede næsten ikke. Og hov … jeg kom vist til at gå ind foran. Det billede gemmer jeg til senere!',
  flad: 'Jeg er forresten selv stadig helt flad. Men det taler vi om en anden dag. Eller … senere i aften.',
};

export const HOLD_TEKST = {
  titel: 'MØD HOLDENE!',
  controllere: 'TAG EN CONTROLLER!',
  controllereSmaa: 'Skub pinden mod jeres hold – og tryk på A',
  ingen: 'Tænd controllerne, og tryk på en knap …',
  lav: 'LAV JERES FIGURER!',
  pumpe: 'PUMP!',
  pumpeSmaa: 'Tryk løs på A!',
  pumpet: ['PUMPET!', 'FULD AF LUFT!'],
  foto: 'HOLDFOTO!',
  fotoSmaa: 'Find en sjov pose med A',
  stille: 'STÅ STILLE!',
  fotoTitel: 'Nytårsaften',
};
