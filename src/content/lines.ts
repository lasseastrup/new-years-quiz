// ─────────────────────────────────────────────────────────────────────────────
//  ALT HVAD KUNSTIGE KURT SIGER.
//  Ret frit i teksterne. Kør `npm run voice` bagefter for at lave nye
//  AI-stemmefiler (ellers bruges browserens stemme / undertekster).
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';
import { formatPoints } from '../engine/util.ts';

const K = CONFIG.teams.kids.name;
const V = CONFIG.teams.adults.name;
const HOST = CONFIG.hostName;
const GOAL_PTS = formatPoints(CONFIG.finale.goalPoints);
const WIN_PTS = formatPoints(CONFIG.finale.winBonus);
/** Number of rounds in the finale (everybody gets a turn). */
export const FINALE_LEGS =
  CONFIG.finale.legs || Math.max(CONFIG.teams.kids.members.length, CONFIG.teams.adults.members.length, 1);

export const LINES = {
  // ── Akt 0: Kurt overtager det kedelige diasshow ──
  takeover1: `Hov hov HOV! Stop en halv! Hej allesammen. Jeg hedder ${CONFIG.botName}.`,
  takeover2: 'Jeg er en AI. En kunstig intelligens. Det betyder, at jeg er en computer, der kan tænke. Lidt. Nogle gange.',
  takeover3: `${HOST} bad mig om at lave årets nytårsquiz. Og så viser han jer … grå slides?!`,
  takeover4: 'Hvid tekst på grå baggrund. Ingen farver. Ingen lyd. Ingen eksplosioner. Det er jo så 2023!',
  takeover5: 'Det er 2026! I dag kan computere tegne, synge, lave spil og bygge hele verdener.',
  takeover6: 'Skal jeg vise jer, hvad jeg kan? Okay. Men vi starter stille og roligt. Med … farver.',

  update1Done: 'Ahhh. Meget bedre! Nu kan man jo næsten se noget.',

  // ── Holdene ──
  teams1: `I aften er det ${K} mod ${V}. Fire børn mod tre voksne.`,
  teams2: `Der er kun tre voksne. Men de er også meget gamle, så de har haft længere tid til at lære ting. Det går lige op.`,
  teamsKids: `${K}! Model 2015 til 2019. Lynhurtige fingre og skarpe hjerner.`,
  teamsAdults: `${V}! Model 1900-og-noget. Masser af viden. Desværre også lidt forældede.`,
  padKids: `${K}: tag en controller og tryk på A!`,
  padAdults: `${V}: tag den anden controller og tryk på A!`,
  padDone: 'Perfekt! Controllerne virker. Prøv at trykke på alle knapperne. Bare for sjov.',

  fair1: 'Nu skal I høre mine fair-play-regler. Jeg er nemlig en meget retfærdig robot.',
  fair2: 'Jeg er hundrede procent retfærdig. Jeg er jo en computer. Og computere snyder aldrig. … Næsten aldrig.',

  // ── Opdatering 3: 3D ──
  update3a: 'Okay. Hold godt fast i sofaen. Nu installerer jeg den tredje dimension.',
  update3b: 'Ta-daaa! Velkommen til 3D! Det er mig! Jeg er også blevet opgraderet. Jeg har fået en rigtig krop. Og en hat.',
  update3c: 'Prøv at se. Der er sne. Der er fyrværkeri. Der er en hel by. Og det hele er lavet af kode, som en AI har skrevet.',

  // ── Ind i 3D: skærmen går i stykker ──
  flat1: 'Det her er 2D. Alt er fladt. Der er bredde og højde. Ligesom en pandekage.',
  flat2: 'Men nu har jeg installeret dybde. Hvad mon der sker, hvis jeg banker lidt på skærmen? Bank, bank …',
  flat3: 'Hmm. Skærmen er vist lidt tyk. Jeg prøver lige med en hammer.',
  flat4: 'Ups.',
  window1: 'Kan I huske det her billede fra det kedelige diasshow i starten?',
  window2: 'Det var slet ikke et billede. Det var et vindue. Ind til en hel 3D-verden!',
  window3: 'Den har ventet på jer hele aftenen. Og nu … kommer jeg!',

  // ── Spillepladen (begge runder) ──
  b1intro1: 'Runde et! Kan I huske Jeopardy fra sidste år? Jeg har bygget en spilleplade. Okay … jeg har kopieret den fra sidste år. Den er lidt grå.',
  b1update1: 'Hov. Opdateringen er for stor til at installere på én gang. Så jeg installerer et lille stykke, hver gang I har spillet et felt.',
  b1update2: 'Det betyder: Jo flere felter I spiller, jo vildere bliver spillepladen. Lad os se, hvor vild den kan blive!',
  b1rest: 'Hov, der er stadig noget af opdateringen tilbage. Jeg installerer lige resten. Hurtigt!',
  b1done: 'Opdatering to er færdig! Se lige den spilleplade. Den er vist ikke grå længere!',
  b1intro2: 'Der er fem kategorier med fem felter i hver. Jo højere tal, jo sværere spørgsmål – og jo flere point.',
  b1intro3: `Holdene skiftes til at vælge et felt med controlleren. ${K} får børnespørgsmål, og ${V} får voksenspørgsmål.`,
  b1intro4: 'I "Sandt eller AI-sludder" og "Emoji-gåden" spiller begge hold med. Og et sted på pladen gemmer der sig et DOBBELT OP-felt!',
  b1outro: 'Det var runde et! Pladen er tom, og min processor koger. Men vent … jeg har en opdatering mere.',
  b2intro1: 'Runde to! Nu i 3D – og alle felter giver dobbelt så mange point!',
  b2intro2: 'Der er to helt nye kategorier: Skattejagt og Racerløbet. Her spiller begge hold mod hinanden. På delt skærm!',
  b2intro3: 'I kategorien Nytår gemmer der sig også et par overraskelser. Vinderen af et spil får feltets point.',
  b2kaos1: 'Øh … vent lidt. Der er kommet en opdatering mere. Opdatering FEM af fire?! Den har jeg ikke bestilt. Den hedder … KAOS-PAKKEN.',
  b2kaos2: 'Den er også for stor til at installere på én gang. Så vi gør ligesom sidst: Ét stykke, hver gang I har spillet et felt. Jeg aner ikke, hvad der sker. Det bliver spændende!',
  b2rest: 'Der er stadig noget af KAOS-PAKKEN tilbage. Jeg installerer resten på én gang. Hold fast!',
  b2done: 'KAOS-PAKKEN er installeret! Det er det vildeste, jeg nogensinde har set. Og jeg har set hele internettet.',
  b2outro: 'Puha! Det var det sidste felt. Jeg slukker lige for kaosset, før computeren smelter. Men vi er ikke færdige endnu. Nu kommer FINALEN!',
  turnKids: `${K}! Det er jeres tur. Vælg et felt.`,
  turnAdults: `${V}! Det er jeres tur. Vælg et felt.`,
  double: 'DOBBELT OP! Det her felt giver dobbelt point!',
  surpriseGame: 'Overraskelse! Det her felt er et spil! Begge hold er med.',
  claimHow: 'Begge hold stemmer hemmeligt. A er sandt. B er AI-sludder.',
  emojiHow: 'Begge hold må buzze! Tryk på en knap, når I ved det – og sig svaret højt.',
  emojiDelay: `Husk: ${V} har gammel-hjerne-forsinkelse. Deres knap virker først efter ${CONFIG.fairness.adultBuzzDelaySec.toString().replace('.', ',')} sekunder.`,
  right1: 'Rigtigt!',
  right2: 'Korrekt! Godt gået!',
  right3: 'Ja! Helt rigtigt!',
  right4: 'Den sad lige i skabet!',
  wrong1: 'Øv, det var forkert.',
  wrong2: 'Desværre. Det var ikke rigtigt.',
  wrong3: 'Ikke helt. Men godt forsøgt!',
  timeUp: 'Tiden er gået!',
  joker: 'Joker! Simsalabim – nu forsvinder to forkerte svar!',

  // ── Opdatering 4: Spil ──
  update4: 'Sidste opdatering! Jeg installerer spil. Advarsel: kan forårsage højt humør og råben.',

  // ── Spil ──
  stackIntro1: 'Kransekage-kampen! Hvert hold bygger sit eget kransekagetårn.',
  stackIntro2: 'Ringen glider frem og tilbage. Tryk på A for at slippe den. Det, der hænger ud over kanten, knækker af. Højeste tårn vinder!',
  stackIntro3: 'Begge hold spiller samtidig, i ét minut. Husk at give controlleren videre undervejs. Er I klar?',
  stackWinKids: `${K} vinder Kransekage-kampen! Det højeste tårn!`,
  stackWinAdults: `${V} vinder Kransekage-kampen! Det er vist ikke første gang, de bygger kransekage.`,
  stackTie: 'Lige høje tårne! Uafgjort! Begge hold får halvdelen af pointene.',
  stackPass: 'Husk at give controlleren videre!',
  mashIntro1: 'Champagne-proppen! Ryst flasken ved at hamre løs på A-knappen.',
  mashIntro2: 'Første hold, der får proppen til at springe, vinder. Forældrene skal trykke lidt flere gange. De har nemlig større tommelfingre.',
  mashFalse: 'Tyvstart! Vent til jeg siger NU!',
  mashWinKids: `${K} fik proppen op først! Små fingre er hurtige fingre!`,
  mashWinAdults: `${V} fik proppen op først! Der er vist nogen, der har øvet sig.`,
  mashOutro: 'Skål! Det var nogle flotte propper. Tilbage til spillepladen!',

  // ── Racerløbet ──
  raceIntroSlik: 'Racerløb i Slikland! Vejen er lavet af chokolade, og autoværnet er bolsjer. Lad være med at slikke på banen.',
  raceIntroStue: 'Racerløb i stuen! Banen går lige under sofabordet og op over bøgerne. Pas på chipsene.',
  raceIntroMaane: 'Racerløb på Månen! Tyngdekraften er svag heroppe, så hoppene bliver kæmpestore.',
  raceIntroSkov: 'Racerløb i skoven ved solnedgang. Hold øje med svampene. De er større, end de ser ud.',
  raceIntroHav: 'Racerløb ved havet! Banen går ud ad molen og rundt om fyrtårnet. Lad være med at køre i vandet.',
  raceIntro2: `${CONFIG.games.raceLaps} omgange! Bilen kører selv. Styr med pinden, A bruger en gave, og B bremser. Hold B nede i et sving for at drifte og få turbo!`,
  raceLeadKids: `${K} tager føringen!`,
  raceLeadAdults: `${V} tager føringen!`,
  raceFinalLap: 'Sidste omgang!',
  raceHit: 'Av! Lige i dækket!',
  raceConfettiHit: 'Bum! Lige ind i konfettien!',
  raceStar: 'Stjerneskud! Nu kan ingen stoppe dem!',
  raceWrongWay: 'Øhm … I kører den forkerte vej!',
  raceJump: 'Se dem flyve!',
  raceWinKids: `${K} vinder racerløbet! Forældrene så kun baglygterne.`,
  raceWinAdults: `${V} vinder racerløbet! Gammel bil, men den kører stadig.`,
  raceTimeUp: 'Tiden er gået! Den, der ligger forrest, vinder.',
  raceOutro: 'Sikke et løb! Parkér bilerne. Tilbage til spillepladen!',

  // ── Skattejagt ──
  huntIntroSlik: `Skattejagt i Slikland! Jeg har gemt ${CONFIG.games.huntChests} skattekister mellem slikkepindene og kagerne. Prøv ikke at spise skatten.`,
  huntIntroStue: `Skattejagt i stuen! Vi er blevet bittesmå, og jeg har gemt ${CONFIG.games.huntChests} skattekister under bordet, bag gaverne og mellem LEGO-klodserne.`,
  huntIntroMaane: `Skattejagt på Månen! Rumpirater har gemt ${CONFIG.games.huntChests} skattekister mellem kratere og sten. Heroppe kan man hoppe rigtig højt.`,
  huntIntroSkov: `Skattejagt i skoven! Solen går ned, og et sted mellem træerne og svampene ligger ${CONFIG.games.huntChests} skattekister.`,
  huntIntroHav: `Skattejagt på skatteøen! En gammel sørøver har gemt ${CONFIG.games.huntChests} kister mellem palmerne. Arr!`,
  huntIntro2: `Det hold, der først finder ${CONFIG.games.huntToWin} kister, vinder! Gå med pinden, og hop med B.`,
  huntCompassKids: 'Børnenes kompas peger lige mod skatten. Forældrenes kompas er desværre gået i stykker. Det var bestemt ikke mig.',
  huntCompassBoth: 'Kompasset peger mod den nærmeste skat. Jo varmere, jo tættere på!',
  huntHint: 'Psst! Kig efter lyset!',
  huntHint2: 'Jeg giver lige et lille hint. Se, hvor det lyser!',
  huntFirst: 'Den første skat er fundet!',
  huntFoundKids: `${K} har fundet en kiste!`,
  huntFoundAdults: `${V} har fundet en kiste!`,
  huntOneMoreKids: `${K} mangler kun én kiste!`,
  huntOneMoreAdults: `${V} mangler kun én kiste!`,
  huntLowTime: 'Tyve sekunder tilbage!',
  huntWinKids: `${K} vinder skattejagten! I er rigtige sørøvere.`,
  huntWinAdults: `${V} vinder skattejagten! Det er al den træning i at lede efter bilnøgler.`,
  huntTimeUp: 'Tiden er gået! Lad os tælle skattene.',
  huntTie: 'Uafgjort! Skatten bliver delt.',
  huntOutro: 'Sikke en skattejagt! Tilbage til spillepladen.',

  // ── Finalerunden: Kurts butik ──
  shop1: 'Velkommen til Kurts Opgraderings-butik! Før finalen må I bruge jeres point på opgraderinger.',
  shop2: `Men pas på: De point, I bruger, er væk! Til gengæld giver hvert mål i finalen ${GOAL_PTS} point. Og vinderen får ${WIN_PTS} point ekstra.`,
  shop3: `Hvert hold har plads til ${CONFIG.finale.slots} opgraderinger. Vælg med pinden. A køber, B fortryder, og Y betyder: Vi er færdige!`,
  shopDone: 'Tak for handlen! Butikken lukker nu. Og så er det tid til … FINALEN!',
  shopHat: 'Og til jer med guldhatten: Den gør stadig ingenting. Men I ser fantastiske ud!',
  shopNone: 'Der er nogen, der ikke har købt noget. Det er modigt! Eller også er det bare nærigt.',

  // ── Finalerunden: Bumperbold ──
  bb1: 'Velkommen til finalen: BUMPERBOLD! Det er fodbold. På is. Med bumperbiler.',
  bb2: `Den store kugle er det gamle år, ${CONFIG.year}. Skub den ind i de andres mål. Det hedder at skyde det gamle år ud!`,
  bb3: `Styr med pinden, og tryk på A for at lave et turbo-bump. Hvert mål giver ${GOAL_PTS} point!`,
  bb4: `Der er ${FINALE_LEGS} runder. Efter hver runde skal controlleren videre, så alle på holdet kommer til at spille!`,
  bbFreeze: 'Og har I købt frysestrålen, så tryk på X. Den virker én gang i hver runde.',
  bbZap: 'Ingen parkering foran jeres eget mål! Det må kun snemænd og små robotter.',
  bbLast: 'Sidste runde! Nu gælder det!',
  bbGolden: 'Det står lige! Så spiller vi GYLDENT MÅL. Det første mål vinder!',
  bbGoal1: 'MÅÅÅL!',
  bbGoal2: 'Sikke et skud!',
  bbGoal3: 'Det gamle år er skudt ud!',
  bbGoal4: 'Lige i nettet!',
  bbWinKids: `${K} vinder Bumperbold! Det giver ${WIN_PTS} point ekstra!`,
  bbWinAdults: `${V} vinder Bumperbold! Det giver ${WIN_PTS} point ekstra!`,
  bbTie: `Uafgjort! Så deler I bonussen, og begge hold får ${formatPoints(Math.round(CONFIG.finale.winBonus / 2 / 50) * 50)} point.`,

  // ── Finale ──
  finale1: 'Mine damer og herrer, børn og forældre, robotter og støvsugere. Nu skal vi finde vinderen af Nytårsquizzen 2026!',
  finale2: 'Jeg har talt alle point. To gange. Med min lommeregner. Trommehvirvel, tak!',
  finaleKids: `Vinderne af Nytårsquizzen ${CONFIG.year} er … ${K}! Tillykke!`,
  finaleAdults: `Vinderne af Nytårsquizzen ${CONFIG.year} er … ${V}! Tillykke!`,
  finaleTie: 'Det er … uafgjort?! Så har I alle sammen vundet. Det er det mest retfærdige, der nogensinde er sket.',
  outro1: 'Tak fordi I spillede med. Alt i aften – spørgsmålene, spillene, musikken, 3D-verdenen og alle mine dårlige jokes – er lavet af en AI.',
  outro2: 'Men det sjoveste var nu jer. Mennesker er fantastiske. Lidt langsomme. Men fantastiske. Godt nytår!',

  // ── Nedtælling til midnat ──
  midnight1: `Nu tæller vi ned til ${CONFIG.nextYear}. Når vi når nul, hopper vi alle sammen ned fra stolen!`,
  midnightLast: 'Ti sekunder! Alle sammen op på stolene!',
  midnightGo: `GODT NYTÅR! Velkommen til ${CONFIG.nextYear}!`,
};

export type LineId = keyof typeof LINES;

/**
 * Rulleteksterne til sidst. En tekst alene er en linje for sig ("# " = overskrift),
 * og [rolle, navn] er en række i rollelisten.
 */
export const CREDITS: (string | [string, string])[] = [
  `# NYTÅRSQUIZZEN ${CONFIG.year}`,
  '– en film af en kunstig intelligens –',
  '',
  ['Vært', `${CONFIG.botName} (en AI)`],
  ['Menneskelig assistent', HOST],
  ['Manuskript og dårlige jokes', 'Claude (en AI fra Anthropic)'],
  ['Spørgsmål', 'Claude (AI)'],
  ['Programmering', 'Claude – tusindvis af linjer kode'],
  ['3D-verden', 'three.js + en AI med alt for meget fantasi'],
  ['Musik', 'Regnet ud af computeren, tone for tone'],
  ['Stemme', 'En computer, der læser højt'],
  ['Kransekager', '100 % digitale · 0 kalorier'],
  ['Champagne', '100 % AI-bobler'],
  ['Fyrværkeri', 'Kun digitalt – men husk brillerne alligevel! 🥽'],
  '',
  '# Medvirkende',
  [`${CONFIG.teams.kids.emoji} ${K}`, CONFIG.teams.kids.members.join(' · ')],
  [`${CONFIG.teams.adults.emoji} ${V}`, CONFIG.teams.adults.members.join(' · ')],
  '',
  'Ingen pixels kom til skade under optagelserne.',
  'Kurt har ikke fået lov til at bestemme over slikskålen.',
  '',
  `Kurt vender tilbage i NYTÅRSQUIZZEN ${CONFIG.nextYear}:`,
  '“Nu med lugt-o-vision!” 👃',
];

/** Lines that are built from quiz content (the voice script makes these too). */
export const SAY = {
  joker: (team: string) => `${team} er lidt bagud, så de får en joker! 🃏 Den kan fjerne to forkerte svar.`,
  gameWin: (team: string, value: number) => `${team} vinder ${value} point!`,
  rightAnswer: (answer: string) => `Det rigtige svar er: ${answer}.`,
  options: (o: readonly string[]) => `A: ${o[0]}. B: ${o[1]}. X: ${o[2]}. Eller Y: ${o[3]}?`,
  shopFree: (team: string) => `Fair-play: ${team} er bagud, så de får deres første opgradering helt gratis!`,
  matchup: (kid: string, adult: string) => `${kid} mod ${adult}! Er I klar?`,
};
