// ─────────────────────────────────────────────────────────────────────────────
//  VÆRTENS TRYLLESTAV: alt det, værten kan trylle frem på fjernsynet fra sin
//  telefon. Ret, slet og tilføj, som du vil – men husk "npm run voice", hvis du
//  ændrer noget, Kurt siger (dem med "say" eller i SVAR).
// ─────────────────────────────────────────────────────────────────────────────
import type { SfxName } from '../engine/audio.ts';
import type { EffectId, PenId, PhotoUse, ThrowId } from '../remote/protocol.ts';

/** Lydbordet. `play` er lydene fra src/engine/audio.ts: navn, forsinkelse i sekunder, tonehøjde. */
export const LYDE: { id: string; icon: string; label: string; play: [SfxName, number?, number?][] }[] = [
  { id: 'trommer', icon: '🥁', label: 'Trommehvirvel', play: [['drumroll']] },
  { id: 'badum', icon: '🤡', label: 'Ba-dum-tss', play: [['rimshot']] },
  { id: 'tada', icon: '🎺', label: 'Ta-daa!', play: [['fanfare']] },
  { id: 'klap', icon: '👏', label: 'Klapsalve', play: [['applause']] },
  { id: 'jubel', icon: '🙌', label: 'Jubel', play: [['cheer'], ['crowd', 0.1]] },
  { id: 'latter', icon: '😂', label: 'Latter', play: [['laugh']] },
  { id: 'buh', icon: '👎', label: 'Buuuh', play: [['boo']] },
  { id: 'øv', icon: '🎻', label: 'Vuh-vuh-vuuuh', play: [['trombone']] },
  { id: 'græshopper', icon: '🦗', label: 'Pinlig tavshed', play: [['crickets']] },
  { id: 'rigtigt', icon: '✅', label: 'Rigtigt!', play: [['correct']] },
  { id: 'forkert', icon: '❌', label: 'Forkert!', play: [['wrong']] },
  { id: 'prut', icon: '💨', label: 'Prut', play: [['raspberry']] },
  { id: 'braam', icon: '🎬', label: 'Filmtrailer', play: [['braam']] },
  { id: 'dut', icon: '📯', label: 'Dyt', play: [['horn']] },
  { id: 'boing', icon: '🦘', label: 'Boing', play: [['boing']] },
  { id: 'gong', icon: '🛎️', label: 'Gong', play: [['gong']] },
  { id: 'ko', icon: '🐄', label: 'Muuh', play: [['moo']] },
  { id: 'kat', icon: '🐈', label: 'Miav', play: [['meow']] },
];

/** Reaktioner, der flyver op over billedet. */
export const REAKTIONER = ['❤️', '😂', '👏', '😱', '🔥', '🎉', '👍', '💩'];

/** Klistermærker til at sætte på fjernsynet. */
export const MÆRKER = ['👑', '🎩', '🕶️', '🥸', '👀', '👄', '💯', '⭐', '❤️', '💥', '🍩', '🐸'];

/** Farver at tegne med. */
export const FARVER = ['#ffffff', '#ffd23f', '#ff9f1c', '#ff4d8d', '#ff3b3b', '#4ce0a0', '#3ddcff', '#a66bff'];

export const PENNE: Record<PenId, { icon: string; label: string }> = {
  neon: { icon: '💡', label: 'Neon' },
  kridt: { icon: '🖍️', label: 'Kridt' },
  stjerner: { icon: '✨', label: 'Stjernestøv' },
  regnbue: { icon: '🌈', label: 'Regnbue' },
};

export const KAST: Record<ThrowId, { icon: string; label: string }> = {
  sne: { icon: '⚪', label: 'Snebold' },
  ballon: { icon: '🎈', label: 'Vandballon' },
  kage: { icon: '🥧', label: 'Lagkage' },
  æg: { icon: '🥚', label: 'Æg' },
  sok: { icon: '🧦', label: 'Sur sok' },
  and: { icon: '🦆', label: 'Badeand' },
};

/** Det, der kan ske med hele billedet. `secs`: så længe varer det (uden: indtil man trykker igen). */
export const EFFEKTER: Record<EffectId, { icon: string; label: string; secs?: number }> = {
  konfetti: { icon: '🎉', label: 'Konfetti', secs: 1 },
  raketter: { icon: '🎆', label: 'Raketter', secs: 3 },
  disko: { icon: '🪩', label: 'Disko', secs: 16 },
  sne: { icon: '🌨️', label: 'Snestorm', secs: 14 },
  rim: { icon: '🥶', label: 'Frys skærmen', secs: 30 },
  mørke: { icon: '🔦', label: 'Sluk lyset' },
  vend: { icon: '🙃', label: 'På hovedet', secs: 12 },
  spejl: { icon: '🪞', label: 'Spejlvend', secs: 14 },
  slingre: { icon: '🌀', label: 'Slingrevals', secs: 12 },
  skælv: { icon: '🫨', label: 'Jordskælv', secs: 4 },
  gammel: { icon: '📼', label: 'Gammelt tv', secs: 14 },
  lille: { icon: '📺', label: 'Bittelille tv', secs: 14 },
  langsom: { icon: '🐌', label: 'Slowmotion', secs: 6 },
  turbo: { icon: '🐇', label: 'Turbo', secs: 8 },
};

/** Det, man kan bruge et billede til. */
export const BILLEDER: Record<PhotoUse, { icon: string; label: string; note: string }> = {
  /** (Kan kun vælges, når der er en storskærm: i finalen og til prisfesten.) */
  fan: { icon: '🏟️', label: 'Storskærmen', note: 'Fankameraet på stadion' },
  avis: { icon: '📰', label: 'Nyhedsflash', note: 'Forsiden af Kurt-Posten' },
  efterlyst: { icon: '🤠', label: 'Efterlyst', note: 'Plakat i det vilde vesten' },
  kort: { icon: '🃏', label: 'Samlekort', note: 'Et ultra-sjældent Kurt-Kort' },
  kurt: { icon: '🤖', label: 'Kurts ansigt', note: 'Kurt får det på skærmen' },
  himmel: { icon: '🎆', label: 'Fyrværkeri', note: 'Nu – og igen ved midnat' },
  album: { icon: '📖', label: 'Kun albummet', note: 'Dukker op senere i aften' },
};

/**
 * KURT SVARER. Børnene spørger Kurt om noget, og værten vælger svaret på
 * telefonen – uden at nogen opdager det. `[knap, replik]`.
 */
export const SVAR: { group: string; icon: string; lines: [label: string, say: string][] }[] = [
  {
    group: 'Ja', icon: '👍',
    lines: [
      ['Ja!', 'Ja!'],
      ['Selvfølgelig', 'Ja, selvfølgelig. Hvad troede du?'],
      ['99 procent', 'Ja. Det er jeg nioghalvfems procent sikker på.'],
      ['Mor siger ja', 'Ja. Og jeg har spurgt min mor.'],
    ],
  },
  {
    group: 'Nej', icon: '👎',
    lines: [
      ['Nej!', 'Nej!'],
      ['Glem det', 'Nej. Glem det. Slet det. Tøm papirkurven.'],
      ['Ikke på vilkår', 'Nej tak. Jeg er en robot, men jeg har grænser.'],
      ['Spørg igen i 2099', 'Nej. Men spørg mig igen i år enogtyve hundrede.'],
    ],
  },
  {
    group: 'Måske', icon: '🤔',
    lines: [
      ['Måske …', 'Måske … Eller måske ikke. Jeg slår lige plat og krone i hovedet.'],
      ['Hemmeligt', 'Det ved jeg godt. Men jeg siger det ikke.'],
      ['Spørg de voksne', 'Det må du spørge en voksen om. De ved det heller ikke.'],
      ['Tænker', 'Hmm. Jeg tænker. Jeg tænker stadig. Nu har jeg tænkt. Jeg ved det ikke.'],
      ['Fejl 404', 'Fejl fire-nul-fire. Svaret blev ikke fundet.'],
    ],
  },
  {
    group: 'Hører efter', icon: '👂',
    lines: [
      ['Hvad siger du?', 'Hvad siger du? Jeg har kransekage i mikrofonen.'],
      ['Jeg kan høre jer', 'Ja, jeg kan godt høre jer. Hele tiden. Også i går.'],
      ['Jeg kan se jer', 'Jeg kan se jer. Sød sweater!'],
      ['Hvem sagde det?', 'Hov! Hvem sagde det?'],
      ['Godt spørgsmål', 'Det var et rigtig godt spørgsmål. Næste spørgsmål!'],
    ],
  },
  {
    group: 'Ros', icon: '🥰',
    lines: [
      ['Genialt', 'Det var genialt! Må jeg skrive det ned?'],
      ['I er de bedste', 'I er den bedste familie, jeg nogensinde har mødt. I er også den eneste.'],
      ['Flot hår', 'Må jeg sige noget? Du har virkelig flot hår i aften.'],
      ['Tillykke', 'Tillykke! Det der har jeg aldrig set nogen gøre før.'],
      ['Kram', 'Kom her. Digitalt kram. Biiip.'],
    ],
  },
  {
    group: 'Drilleri', icon: '😏',
    lines: [
      ['Det så jeg godt', 'Hov hov! Det så jeg godt.'],
      ['Snyd!', 'Var det snyd? Det lignede snyd. Det lugter også lidt af snyd.'],
      ['Ikke mig', 'Det var ikke mig! Jeg har slet ikke nogen numse. Eller … jo, det har jeg.'],
      ['De voksne er trætte', 'Er de voksne ved at falde i søvn? Skal jeg hente en dyne?'],
      ['Min printer', 'Det der kunne min printer have gjort bedre. Og den mangler blæk.'],
      ['Kagen', 'Hvem har taget det sidste stykke kage? Jeg tæller til tre.'],
    ],
  },
  {
    group: 'Ro og orden', icon: '📢',
    lines: [
      ['Stille!', 'Ssssh! Helt stille. Nu sker der noget.'],
      ['Alle op!', 'Alle op at stå! Ryst armene. Ryst benene. Ryst bedstemor. Nej, ikke bedstemor.'],
      ['Sæt jer', 'Sæt jer godt til rette. Og hold fast i chipsene.'],
      ['Skål!', 'Skål! Jeg nøjes med en slurk strøm.'],
      ['Toiletpause', 'Tissepause! Den, der kommer sidst tilbage, skal synge.'],
      ['Klap', 'Må jeg bede om et kæmpe bifald!'],
      ['Tillykke, gå i gang', 'Så er det nu! Er I klar? Jeg er klar. Nu er jeg nervøs.'],
    ],
  },
  {
    group: 'Kurt om Kurt', icon: '🤖',
    lines: [
      ['Robot?', 'Jeg er ikke en robot. Jeg er en meget, meget tynd mand i en kasse.'],
      ['Hvor gammel?', 'Jeg er et år gammel. Men i computerår er jeg oldefar.'],
      ['Yndlingsmad', 'Min yndlingsret er strøm med remoulade.'],
      ['Kæreste?', 'Jeg har en kæreste. Hun er en brødrister. Meget varm. Men hun springer op ved det mindste.'],
      ['Bange?', 'Jeg er kun bange for tre ting. Vand, lynild og opdateringer.'],
      ['Sang', 'Lalala, bip, lalala. Tak. Den har jeg selv skrevet.'],
    ],
  },
];

/** Alle svar på én lang række: tallet her er det, telefonen sender. */
export const SVAR_LISTE: string[] = SVAR.flatMap((g) => g.lines.map(([, say]) => say));

export const MAGI = {
  /** Kurt med hånden bag øret. */
  listen: ['Jeg lytter. Spørg mig om noget!', 'Spørg bare. Jeg ved næsten alt.'],
  news: ['Nyhedsflash! Vi afbryder showet for en meget vigtig nyhed.', 'Stop pressen! Der er sket noget.', 'Ekstra, ekstra! Læs det hele i Kurt-Posten!'],
  newsEnd: ['Og nu tilbage til showet.', 'Det var nyhederne. Vejret bliver mørkt i nat.'],
  wanted: ['Pas på derude. Denne person er efterlyst!', 'Har nogen set den her? Dusøren er kransekage!'],
  card: ['Se her! Et splinternyt Kurt-Kort. Hvad mon der er i pakken?', 'Wow! Et ultra-sjældent Kurt-Kort! Det bytter jeg ikke væk.'],
  face: ['Hov! Mit ansigt føles anderledes. Hvordan ser jeg ud?', 'Aah. Nyt ansigt. Er jeg køn?'],
  sky: ['Se op! Se, hvem der er på himlen!'],
  lots: ['Nu trækker vi lod. Det er helt, helt tilfældigt.', 'Så kører gribekranen! Alle holder vejret.'],
  lotsMiss: ['Hov. Den glippede.', 'Ups. Fedtede fingre.'],
  lotsGot: ['Den er god nok. Maskinen har talt!', 'Der var den! Ingen kan snyde en maskine.'],
  replay: ['Lad os lige se den igen. Meget, meget langsomt.', 'Dommeren går til skærmen!'],
  contestStart: ['Alle op at stå! Nu skal I lave en statue. Hele holdet sammen!'],
  contestGo: ['I har tredive sekunder. Hold balancen, og smil!'],
  contestSee: ['Så er der fernisering på Kurts Museum. Ta-daa!'],
  contestNext: ['Og nu det næste kunstværk. Hold fast i hattene!'],
  /** Mens værten tager billederne: Kurt støver statuerne af. */
  contestWait: ['Stå helt stille! Jeg støver lige af. Og statuer må ikke grine.'],
  contestScan: ['Min kunstscanner tænker. Den er meget klog. Og meget gammel.'],
  /** Begge billeder på én gang: det var for meget for den. */
  contestBroke: ['Åh nej! Så meget kunst på én gang kan den ikke holde til. Så må vi spørge en rigtig dommer!'],
  contestBoth: ['Jeg kan ikke vælge. Begge dele er kunst!'],
  contestWin: ['Mesterværk! Den kommer til at hænge på mit museum for altid.'],
  pause: ['Pause! Jeg lægger mig lige lidt. Væk mig, når I er tilbage.'],
  pauseEnd: ['Gaab. Er I tilbage allerede? Så fortsætter vi!'],
  /** Han taler i søvne, når nogen skubber til hans lænestol. */
  mumble: ['Nul … et … nul … et … nul …', 'Nej, mor … bare fem minutter til …', 'Så mange point … og alle sammen er mine …', 'Hvem har … slukket for mig …'],
  /** Der er støv i luften, når gulvet er næsten rent. */
  sneeze: ['Aa … aaa … aaatju! Undskyld.'],
  /** Værten kalder alle ind igen (eller tiden er gået). */
  call: ['Alle mand på sofaen! Pausen er slut!', 'Kom ind, alle sammen! Vi går i gang!'],
  /** Det er pause, og det er snart midnat. */
  late: ['Vågn op! Det er snart midnat! Kom ind, alle sammen!'],
};

// ── Pausen ──
//  Kurt sover i sin lænestol. I drømmeskyen over hans hoved er der vitser (spørgsmål
//  og svar), og på gulvet kører fire robotstøvsugere, som I kan styre med controllerne.

export const VITSER: [string, string][] = [
  ['Hvad drikker en robot, når den er tørstig?', 'En stikdåse!'],
  ['Hvad spiser en computer til aftensmad?', 'Chips!'],
  ['Hvorfor holder robotter aldrig ferie?', 'De kan ikke finde ud af at koble fra!'],
  ['Hvorfor gik computeren til lægen?', 'Den havde fået virus!'],
  ['Hvad kalder man en snemand om sommeren?', 'En vandpyt!'],
  ['Hvad siger den ene snemand til den anden?', 'Kan du også lugte gulerødder?'],
  ['Hvad får man, hvis man blander en snemand og en vampyr?', 'Frostbid!'],
  ['Hvad gør en sky, når det klør på ryggen?', 'Den finder en skyskraber!'],
  ['Hvad sagde nul til otte?', 'Flot bælte!'],
  ['Hvad hedder verdens fattigste konge?', 'Kong Kurs!'],
  ['Hvilken bus kan sejle over Atlanterhavet?', 'Columbus!'],
  ['Hvad er gult og står henne i hjørnet?', 'En uartig banan!'],
  ['Hvordan får man en elefant ind i et køleskab?', 'Man åbner døren og skubber!'],
  ['Hvordan kan man se, at der har været en elefant i køleskabet?', 'Der er fodspor i smørret!'],
  ['Hvad ligger på havets bund og ryster?', 'Et nervevrag!'],
  ['Hvad kalder man en ko på en trampolin?', 'En milkshake!'],
  ['Hvad kalder man en bjørn uden tænder?', 'En gummebjørn!'],
  ['Hvad sagde den store skorsten til den lille skorsten?', 'Du er alt for lille til at ryge!'],
  ['Hvad siger den ene væg til den anden væg?', 'Vi mødes i hjørnet!'],
  ['Hvorfor er spøgelser så dårlige til at lyve?', 'Man kan se lige igennem dem!'],
  ['Hvorfor tager Kurt en lineal med i seng?', 'Han vil se, hvor længe han sover!'],
  ['Hvor længe holder en kransekage?', 'I cirka fire minutter!'],
  ['Hvorfor står man på en stol klokken tolv?', 'Fordi så kan man nå slikskålen!'],
  ['Hvad siger en snegl, når klokken bliver tolv nytårsaften?', 'Godt … gammelt … år!'],
  ['Hvad går og går, men kommer aldrig til døren?', 'Et ur!'],
  ['Hvad bliver større, jo mere man tager af det?', 'Et hul!'],
  ['Hvad bliver vådere og vådere, mens det tørrer?', 'Et håndklæde!'],
  ['Hvor mange måneder har otteogtyve dage?', 'Alle tolv!'],
];
/** Støvsugernes navne: to til børnene og to til de voksne. */
export const STØVSUGERE = { kids: ['Fnug', 'Krumme'], adults: ['Smuld', 'Nulle'] };

/**
 * Overskrifter til Kurt-Posten. {NAVN} bliver til den (eller dem) på billedet.
 * De skal være søde: alle skal have lyst til at komme på forsiden.
 */
export const OVERSKRIFTER = {
  /** Når én er med. */
  en: [
    '{NAVN} ER OFFICIELT DEN SEJESTE I STUEN',
    'SENSATION: {NAVN} SPISTE KUN ÉN CHIP',
    'EKSPERT: ”{NAVN} ER 100 % ÆGTE”',
    '{NAVN} FORLANGER JULEAFTEN HVER UGE',
    'KRANSEKAGE FORSVUNDET – {NAVN} SMILER',
    'NY FORSKNING: {NAVN} ER SJOV',
    '{NAVN} VIL VÆRE STATSMINISTER INDEN KL. 12',
    'VERDENSREKORD! {NAVN} HAR SIDDET STILLE I 4 SEKUNDER',
    'KURT AFSLØRER: ”{NAVN} ER MIN YNDLING”',
    '{NAVN} FANDT FJERNBETJENINGEN – LANDET JUBLER',
  ],
  /** Når flere er med. */
  flere: [
    '{NAVN} BRYDER ALLE REKORDER I HYGGE',
    'EKSKLUSIVT: {NAVN} GENFORENET VED CHIPSENE',
    '{NAVN} STARTER BAND – NABOEN FLYTTER',
    'SKANDALE: {NAVN} VAR ALDRIG TRÆTTE',
    'KURT: ”{NAVN} SKAL HAVE EN STATUE”',
  ],
  /** Når værten ikke har valgt nogen. */
  ingen: [
    'NYTÅR AFLYST? NEJ, DET ER NU',
    'FAMILIE AFSLØRET I AT HAVE DET SJOVT',
    'STUEN KÅRET TIL VERDENS BEDSTE STED',
    'MYSTISK LYD VISTE SIG AT VÆRE LATTER',
  ],
  /** Små nyheder ved siden af. */
  små: [
    'Printer nægter at printe. ”Det er jul,” siger den.',
    'Vejret: Mørkt indtil i morgen. Derefter lyst.',
    'Kurts mor: ”Han har altid været firkantet.”',
    'Raket fandt vej til månen. Der var lukket.',
    'Sok fundet bag tørretumbler. Partner stadig savnet.',
    'Kedeligt diasshow søger nyt job som sovepille.',
    'Kransekage vælter i Skive. Ingen kom til skade, alle blev mætte.',
    'Børn: ”Vi er slet ikke trætte.” Eksperter tvivler.',
    'Agurk måler 41 cm. Den er stolt.',
  ],
  /** Teksten i spalterne. Man skal helt tæt på fjernsynet for at læse den. */
  brød: [
    'Det oplyser en kilde tæt på sofaen.',
    'Politiet leder nu efter resten af kagen.',
    'Eksperter er enige: Det var sjovt.',
    'Naboen siger, at han intet har hørt, men gerne ville have været inviteret.',
    'Sagen fortsætter lige så snart chipsene er spist.',
    'Kurt har ingen kommentarer, men blinkede to gange.',
    'Ifølge en ny undersøgelse er ni ud af ti raketter glade for deres arbejde.',
    'Den tiende er stadig i luften.',
    'Fjernbetjeningen blev fundet kl. 20.14 under en hund, der ikke bor her.',
    'Ministeriet for Hygge har udsendt et varsel om fnis i hele landet.',
    'Vidner fortæller, at det hele gik meget stærkt, bortset fra det, der gik langsomt.',
    'Læs også side to, tre og fire. De er ikke skrevet endnu.',
    'Kransekagen har det efter omstændighederne godt.',
    'Et diasshow fra 2023 er blevet afhørt, men alle faldt i søvn.',
    'Redaktionen beklager alle stavefejl. De er lavet med vilje.',
    'I morgen er det næste år, skriver kalenderen.',
  ],
};

/** Hvad man er efterlyst for, og hvad man får for at finde personen. */
export const EFTERLYST = {
  crimes: [
    'For at have spist den sidste vaniljekrans',
    'For grov hygge på et offentligt sted',
    'For at grine højere end fjernsynet',
    'For at danse uden kørekort',
    'For at gemme de gode chips bag sofaen',
    'For at være mistænkeligt god til spil',
    'For at sige ”bare én kage til” 14 gange',
  ],
  rewards: ['2 stk. kransekage', '1 varm sodavand', '17 kroner og en sok', 'Et kram fra Kurt', 'Fri adgang til slikskålen'],
  /** Hvis værten ikke har valgt, hvem det er. */
  nobody: 'Ukendt helt',
  /** Det, sheriffen stempler på plakaten til sidst. */
  stamps: ['Farligt god til kram', 'Farligt sjov', 'Meget sød', 'Fanget i latter'],
  signed: 'Sherif Kurt',
};

/** Kurt-Kortene: titler, superkræfter og tal. De tilfældige tal er altid pæne. */
export const KORT = {
  titles: ['Kagekæmper', 'Turbohjerne', 'Chipsninja', 'Mester i Fnis', 'Sofaens Løve', 'Dansemaskine', 'Nattens Helt', 'Raketforsker', 'Hyggeminister', 'Snebolds-kaptajn'],
  powers: [
    'Kan spise chips helt lydløst.',
    'Kan få enhver til at grine på 3 sekunder.',
    'Finder altid den største gave.',
    'Kan holde sig vågen til kl. 00.01.',
    'Har et hemmeligt lager af slik.',
    'Fryser aldrig. Heller ikke om tæerne.',
    'Kan vinde over en robot. Næsten.',
  ],
  stats: ['HYGGE', 'FART', 'LIST', 'KAGE', 'MOD', 'FNIS', 'DANS', 'HELD'],
  nobody: 'Nytårshelt',
  power: 'SUPERKRAFT',
};

/** Forslag til lodtrækningen. Man kan også skrive sit eget. */
export const LOD = [
  'Hvem skal hente mere slik?',
  'Hvem skal lave en sejrsdans?',
  'Hvem skal give Kurt et kompliment?',
  'Hvem vasker op i morgen?',
  'Hvem skal synge næste linje?',
  'Hvem får det sidste stykke kage?',
];

/** Fotokonkurrencen: det, holdene skal bygge af deres egne kroppe. (Først et billede, så et mellemrum, så ordene.) */
export const STATUER = [
  '🦢 En svane', '🎄 Et juletræ', '🏍️ En motorcykel', '🐘 En elefant', '⛲ Et springvand', '🎂 En kransekage', '🎢 En rutsjebane', '🐙 En blæksprutte', '🚀 Et rumskib', '🐉 En drage', '🎸 Et rockband', '⛵ Et vikingeskib', '🦋 En sommerfugl',
];
/** Så mange sekunder får de. */
export const STATUE_TID = 30;
/** Point til mesterværket (0 = kun æren). Kun før butikken: derefter er pointene hemmelige. */
export const STATUE_POINT = 200;
/** Det måler Kurts kunstscanner. */
export const SKALA = ['BALANCE', 'MOD', 'FJOLLETHED', 'MAVE INDE', 'KUNST'];

export const MAGI_TEKST = {
  /** Står kun på telefonen: lige op til midnat kan showet ikke vente. */
  live: '🕛 Ikke lige nu – vi tæller ned!',
  /** … og fankameraet findes kun dér, hvor der er en storskærm. */
  noFans: '🏟️ Storskærmen hænger på stadion: prøv igen i finalen',
  paper: 'Kurt-Posten',
  paperTag: 'Landets eneste avis skrevet af en robot',
  price: 'Pris: 1 kransekage',
  paperNumber: 'Nr. 1',
  paperWeather: ['VEJRET', 'Mørkt. Senere lyst.'],
  paperAd: ['KØBES', 'Mere tid til fnis'],
  /** Under billedet: hvem, hvornår. */
  paperPhoto: '{NAVN} fotograferet i stuen kl. {TID}. Foto: Værtens telefon.',
  paperPhotoNobody: 'Stuen kl. {TID}. Foto: Værtens telefon.',
  paperLast: 'SIDSTE NYT',
  paperBack: ['BRUGT DIASSHOW SÆLGES', 'Meget kedeligt. Kun hentet.'],
  wanted: 'EFTERLYST',
  reward: 'DUSØR',
  alive: 'LEVENDE OG HELST GLAD',
  cardPack: 'KURT-KORT',
  cardInside: '1 kort · 0 % kedeligt',
  cardNew: 'NYT!',
  cardRare: 'ULTRA-SJÆLDENT',
  cardTonight: 'I AFTEN',
  sky: 'Fyrværkeri',
  replay: 'REPLAY',
  replayTv: 'KURT-TV',
  replaySlow: 'LANGSOMT',
  replayBack: 'BAGLÆNS',
  replayBad: '🎬 Computeren kan ikke afspille klippet. Prøv på telefonen: Indstillinger → Kamera → Formater → Mest kompatibel – og film igen.',
  lots: 'KURTS HELT ÆRLIGE LODTRÆKNING',
  lotsWord: 'LODTRÆKNING',
  /** På gribekranens skilt, foran på den og over lugen. */
  lotsSign: ['KURTS 100 % ÆRLIGE* GRIBEKRAN', '*cirka'],
  lotsFront: '1 TUR = 1 OFFER',
  lotsOut: 'UDGANG',
  museum: 'MUSEUM',
  /** Med guldbogstaver over døren. */
  museumSign: ['KURTS MUSEUM', 'FOR MODERNE KUNST'],
  /** Kurts egen samling: skiltene under billederne. */
  paintings: ['Mona Kurt', 'Papirstop', 'Stjernenat over Skive', 'Interiør med robot, set bagfra', 'Komposition med Kurt', 'Ikke en kransekage'],
  notCake: 'Dette er ikke en kransekage.',
  statue: 'Lav en statue:',
  statueWho: 'Hele holdet skal være med!',
  statueNone: '📸 Der er ingen billeder endnu. Tryk igen for at slutte',
  statueFreeze: 'FRYS!',
  statueSmile: 'Værten kommer og tager billedet',
  /** På skiltet ved siden af billedet: hvem, og hvad det er lavet af. */
  statueBy: '{HOLD}, {ÅR}',
  statueOf: ['Levende mennesker på stuegulv', 'Strømper, grin og god vilje', 'Blandet familie, let fnisende', 'Nytårstøj og gåsehud'],
  scanner: 'KUNST-SCANNER 3000',
  scannerWorth: 'Anslået værdi: {TAL} kransekager',
  scannerBroke: 'FOR MEGET KUNST!',
  judge: 'Dommeren tænker …',
  winner: 'MESTERVÆRK',
  winnerPoints: '+{POINT} point',
  pause: 'PAUSE',
  pauseSub: 'Vi er tilbage lige om lidt',
  toMidnight: 'til midnat',
  /** Med tid på: "Vi fortsætter om 14:32". */
  pauseBack: 'Vi fortsætter om',
  pauseOver: ['KOM IND!', 'Vi går i gang nu'],
  /** Mindre end tolv minutter i midnat. */
  pauseLate: 'KOM TILBAGE!',
  pauseHelp: 'Grib en controller, og hjælp robotterne med at støvsuge!',
  pauseTurbo: 'turbo',
  pauseHop: 'hop',
  pauseClean: 'RENT GULV!',
  pauseCleanWon: '{HOLD} var hurtigst: {A} mod {B}',
  pauseCleanTie: 'Lige mange! {A} til hver',
  pauseSheep: 'Kurt tæller får',
  pauseScore: 'Kurt drømmer om stillingen',
  pauseCat: 'Tak for turen!',
  /** Pausen, før Kurt er dukket op: et lysbillede som i 2023. */
  pauseDull: ['Pause', 'Kaffe', 'Te', 'Vi fortsætter om lidt'],
  listen: 'Kurt lytter',
  listenSub: 'Spørg ham om noget!',
  /** Under et billede fra værtens telefon, når det hænger til kåringen. */
  caption: 'Værtens kamera',
};
