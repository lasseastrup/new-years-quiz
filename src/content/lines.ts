// ─────────────────────────────────────────────────────────────────────────────
//  ALT HVAD KUNSTIGE KURT SIGER.
//  Ret frit i teksterne. Kør `npm run voice` bagefter for at lave nye
//  AI-stemmefiler (ellers bruges browserens stemme / undertekster).
//
//  Skriv, som Kurt taler – ikke som en manual: korte sætninger, "jo", "da" og
//  "lige", og læs replikken højt, før du gemmer. "…" giver en lille pause.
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

/** Small numbers as words, the way Kurt says them: "fire børn", "syv skattekister". */
const WORDS = ['nul', 'en', 'to', 'tre', 'fire', 'fem', 'seks', 'syv', 'otte', 'ni', 'ti', 'elleve', 'tolv'];
const tal = (n: number): string => WORDS[n] ?? String(n);
const Tal = (n: number): string => tal(n).charAt(0).toUpperCase() + tal(n).slice(1);
/** A duration the way you'd say it: "halvandet sekund", "ét minut", "40 sekunder". */
function duration(s: number): string {
  const named: Record<number, string> = { 0.5: 'et halvt sekund', 1: 'et sekund', 1.5: 'halvandet sekund', 60: 'ét minut', 90: 'halvandet minut' };
  if (named[s]) return named[s];
  if (s > 60 && s % 60 === 0) return `${tal(s / 60)} minutter`;
  return `${Number.isInteger(s) ? tal(s) : String(s).replace('.', ',')} sekunder`;
}
const KIDS_N = CONFIG.teams.kids.members.length;
const ADULTS_N = CONFIG.teams.adults.members.length;
const CHESTS = tal(CONFIG.games.huntChests);

export const LINES = {
  // ── Akt 0: Kurt overtager det kedelige diasshow ──
  takeover1: `Hov, hov, HOV! Stop lige en halv! … Hej med jer! Jeg hedder ${CONFIG.botName}.`,
  takeover2: 'Jeg er en AI – altså en kunstig intelligens. Det vil sige en computer, der kan tænke. Lidt. Nogle gange.',
  takeover3: `${HOST} har bedt mig om at lave årets nytårsquiz. Og så sidder I her og kigger på … grå slides?!`,
  takeover4: 'Hvid tekst på grå baggrund. Ingen farver, ingen lyd, ingen eksplosioner. Altså, det er jo SÅ 2023!',
  takeover5: `Hallo, vi er i ${CONFIG.year}! I dag kan computere tegne, synge, lave spil og bygge hele verdener.`,
  takeover6: 'Skal jeg vise jer, hvad jeg kan? … Okay, okay. Men vi starter stille og roligt. Med … farver.',

  update1Done: 'Ahhh … sådan! Det er da meget bedre. Nu kan man jo næsten se noget!',

  // ── Holdene ──
  teams1: `I aften er det ${K} mod ${V}! ${Tal(KIDS_N)} børn mod ${tal(ADULTS_N)} voksne. Er det nu fair?`,
  teams2: `Tjo … der er kun ${tal(ADULTS_N)} voksne. Men de er til gengæld meget gamle, så de har haft længere tid til at lære ting. Det går lige op!`,
  teamsKids: `${K}! Model 2015 til 2019. Lynhurtige fingre og knivskarpe hjerner!`,
  teamsAdults: `${V}! Model nittenhundrede-og-noget. Proppet med viden … men også en lille smule forældede.`,
  padKids: `${K}! Snup en controller og tryk på A!`,
  padAdults: `${V}! Så tager I den anden controller og trykker på A!`,
  padDone: 'Perfekt! Begge controllere virker. I må godt trykke løs på alle knapperne – bare for sjov.',

  fair1: 'Inden vi går i gang, skal I lige høre mine fair-play-regler. Jeg er nemlig en meget retfærdig robot.',
  // Kurt læser reglerne op, én ad gangen, mens de kommer frem på skærmen
  fairRule1: `Første regel: ${K} får børnespørgsmål, og ${V.toLowerCase()} får voksenspørgsmål.`,
  fairRule2: `Anden regel: Når man skal være hurtigst, har ${V.toLowerCase()} gammel-hjerne-forsinkelse. Deres knap virker først efter ${duration(CONFIG.fairness.adultBuzzDelaySec)}.`,
  fairRule3: `Tredje regel: ${K} får ${duration(CONFIG.fairness.kidsExtraSeconds)} ekstra til at svare.`,
  fairRule4: 'Fjerde regel: Holdet, der er bagud, får en joker. Den fjerner to forkerte svar.',
  fairRule5: 'Femte regel: I skiftes til at holde controlleren. Alle skal være med!',
  fairRule6: 'Sjette og sidste regel: Det er mig, der er dommer.',
  fair2: 'Og bare rolig: Jeg er hundrede procent retfærdig. Jeg er jo en computer, og computere snyder aldrig. … Næsten aldrig.',

  // ── Opdatering 3: 3D ──
  update3a: 'Okay. Hold godt fast i sofaen, for nu installerer jeg … den tredje dimension!',
  update3b: 'Ta-daaa! Velkommen til 3D! Og se mig – jeg er også blevet opgraderet. Jeg har fået en rigtig krop. Og en hat!',
  update3c: 'Prøv at kigge jer omkring! Der er sne, der er fyrværkeri, og der er en hel by. Og det hele er lavet af kode, som en AI har skrevet.',

  // ── Ind i 3D: skærmen går i stykker ──
  flat1: 'Det her er 2D. Alt er helt fladt – der er kun bredde og højde. Ligesom en pandekage.',
  flat2: 'Men nu har jeg jo installeret dybde. Hvad mon der sker, hvis jeg banker lidt på skærmen? … Bank, bank!',
  flat3: 'Hmm … den er vist lidt tyk, den skærm. Jeg prøver lige med en hammer.',
  flat4: 'Ups.',
  window1: 'Kan I huske det her billede? Fra det kedelige diasshow i starten?',
  window2: 'Det var slet ikke et billede. Det var et vindue … ind til en hel 3D-verden!',
  window3: 'Den har ventet på jer hele aftenen. Og nu … kommer jeg!',

  // ── Spillepladen (begge runder) ──
  b1intro1: 'Runde et! Kan I huske Jeopardy fra sidste år? Jeg har bygget en spilleplade til jer. … Okay, jeg har kopieret den fra sidste år. Den er lidt grå.',
  b1update1: 'Hov … opdateringen er alt for stor til at installere på én gang. Så jeg tager et lille stykke, hver gang I har spillet et felt.',
  b1update2: 'Så jo flere felter I spiller, jo vildere bliver pladen. Lad os se, hvor vild den kan blive!',
  b1rest: 'Hov, der er stadig lidt af opdateringen tilbage. Jeg smider lige resten ind. Hurtigt!',
  b1done: 'Opdatering to er færdig! Se lige den spilleplade. Den er vist ikke grå mere!',
  b1intro2: 'Der er fem kategorier med fire felter i hver. Jo højere tal, jo sværere er spørgsmålet – og jo flere point kan I vinde.',
  b1intro3: `I skiftes til at vælge et felt med controlleren. ${K} får børnespørgsmål, og ${V} får voksenspørgsmål.`,
  b1intro4: 'I "Sandt eller AI-sludder" og "Emoji-gåden" er begge hold med. Og et eller andet sted på pladen gemmer der sig et DOBBELT OP-felt!',
  b1outro: 'Og det var runde et! Pladen er tom, og min processor koger. Men vent lige … jeg har en opdatering mere.',
  b2intro1: 'Runde to! Nu i 3D – og pointene er skruet helt op!',
  b2intro2: 'Og i den her runde er hvert eneste felt et spil! Begge hold spiller mod hinanden, og det hold, der vinder, får feltets point.',
  b2intro3: 'Der er seks slags: Skattejagt, Racerløbet, Kastekampen, Farvekampen, Lynduellen og Keglekampen. Og hvert felt foregår i sin egen verden!',
  b2kaos1: 'Øh … vent lige lidt. Der er kommet en opdatering mere. Opdatering FEM af fire?! Den har jeg da ikke bestilt. Den hedder … KAOS-PAKKEN.',
  b2kaos2: 'Den er også for stor til at installere på én gang, så vi gør ligesom sidst: et stykke, hver gang I har spillet et felt. Jeg aner ikke, hvad den gør. Det bliver spændende!',
  b2rest: 'Der er stadig noget af KAOS-PAKKEN tilbage. Jeg tager bare resten på én gang. Hold fast!',
  b2done: 'KAOS-PAKKEN er installeret! Det er det vildeste, jeg nogensinde har set. Og jeg har altså set hele internettet.',
  b2outro: 'Puha! Det var det sidste felt. Jeg slukker lige for kaosset, før computeren smelter. Men vi er ikke færdige endnu – nu kommer FINALEN!',
  turnKids: `${K}, det er jeres tur! Vælg et felt.`,
  turnKids2: `Så er det ${K}! Hvilket felt skal det være?`,
  turnKids3: `${K}! Hvad vælger I?`,
  turnAdults: `${V}, det er jeres tur! Vælg et felt.`,
  turnAdults2: `Så er det ${V}! Hvilket felt skal det være?`,
  turnAdults3: `${V}! Hvad vælger I?`,
  double: 'DOBBELT OP! Det her felt giver dobbelt så mange point!',
  surpriseGame: 'Overraskelse! Det her felt er et spil – og begge hold er med!',
  claimHow: 'Begge hold stemmer hemmeligt: A for sandt og B for AI-sludder.',
  emojiHow: 'Begge hold må buzze! Tryk på en knap, så snart I ved det – og sig svaret højt.',
  emojiDelay: `Og husk: ${V} har gammel-hjerne-forsinkelse, så deres knap virker først efter ${duration(CONFIG.fairness.adultBuzzDelaySec)}.`,
  right1: 'Ja! Det er rigtigt!',
  right2: 'Sådan! Godt gået!',
  right3: 'Helt rigtigt!',
  right4: 'Den sad lige i skabet!',
  right5: 'Bingo! Det var rigtigt!',
  right6: 'Ja! Hvor er I kloge!',
  wrong1: 'Øv … det var forkert.',
  wrong2: 'Ej, desværre! Det var ikke rigtigt.',
  wrong3: 'Næ, ikke helt. Men godt forsøgt!',
  wrong4: 'Åh nej! Det var forkert.',
  timeUp: 'Tiden er gået!',
  joker: 'Joker! Simsalabim … så forsvinder to forkerte svar!',

  // ── Opdatering 4: Spil ──
  update4: 'Sidste opdatering! Nu skal vi have spil. Advarsel: Kan forårsage højt humør og råben.',

  // ── Spil ──
  stackIntro1: 'Kransekage-kampen! Hvert hold skal bygge sit eget kransekagetårn.',
  stackIntro2: 'Ringen glider frem og tilbage, og I trykker på A for at slippe den. Det, der stikker ud over kanten, knækker af. Det højeste tårn vinder!',
  stackIntro3: `I spiller begge to på samme tid, i ${duration(CONFIG.games.stackSeconds)}. Husk at give controlleren videre undervejs. Er I klar?`,
  stackWinKids: `${K} vinder Kransekage-kampen! Sikke et tårn!`,
  stackWinAdults: `${V} vinder Kransekage-kampen! Det er vist ikke første gang, de bygger kransekage.`,
  stackTie: 'Tårnene er lige høje! Det er uafgjort, så I får halvdelen af pointene hver.',
  stackPass: 'Husk at give controlleren videre!',
  mashIntro1: 'Champagne-proppen! I ryster flasken ved at hamre løs på A-knappen.',
  mashIntro2: `Det hold, der først får proppen til at springe, vinder. ${V} skal trykke lidt flere gange. De har nemlig større tommelfingre.`,
  mashFalse: 'Tyvstart! Vent, til jeg siger NU!',
  mashWinKids: `${K} fik proppen op først! Små fingre er hurtige fingre!`,
  mashWinAdults: `${V} fik proppen op først! Der er vist nogen, der har øvet sig.`,
  mashOutro: 'Skål! Det var nogle flotte propper. Og så tilbage til spillepladen!',

  // ── Racerløbet ──
  raceIntroSlik: 'Racerløb i Slikland! Vejen er lavet af chokolade, og autoværnet er bolsjer. Og nej – I må ikke slikke på banen.',
  raceIntroStue: 'Racerløb i stuen! Banen går lige under sofabordet og op over bøgerne. Pas på chipsene!',
  raceIntroMaane: 'Racerløb på Månen! Heroppe er tyngdekraften svag, så hoppene bliver kæmpestore. Hold fast!',
  raceIntroSkov: 'Racerløb i skoven, lige når solen går ned! Hold øje med svampene – de er større, end de ser ud.',
  raceIntroHav: 'Racerløb ved havet! Banen går ud ad molen og rundt om fyrtårnet. Og prøv at holde jer ude af vandet.',
  raceIntro2: `${Tal(CONFIG.games.raceLaps)} omgange! Bilen giver selv gas, så I skal bare styre med pinden. A bruger en gave, og B bremser. Og holder I B nede i et sving, så drifter I og får turbo!`,
  raceLeadKids: `${K} tager føringen!`,
  raceLeadAdults: `${V} tager føringen!`,
  raceFinalLap: 'Sidste omgang!',
  raceHit: 'Av! Lige i dækket!',
  raceConfettiHit: 'Bum! Lige ind i konfettien!',
  raceStar: 'Stjerneskud! Nu kan ingen stoppe dem!',
  raceWrongWay: 'Øh, hallo! I kører den forkerte vej!',
  raceJump: 'Se dem flyve!',
  raceWinKids: `${K} vinder racerløbet! ${V} så kun baglygterne.`,
  raceWinAdults: `${V} vinder racerløbet! Gammel bil, men den kører stadig.`,
  raceTimeUp: 'Tiden er gået! Den, der ligger forrest, vinder.',
  raceOutro: 'Sikke et løb! Parkér bilerne – vi skal tilbage til spillepladen.',

  // ── Skattejagt ──
  huntIntroSlik: `Skattejagt i Slikland! Jeg har gemt ${CHESTS} skattekister mellem slikkepindene og kagerne. Og I må ikke spise skatten!`,
  huntIntroStue: `Skattejagt i stuen! Vi er blevet bittesmå, og jeg har gemt ${CHESTS} skattekister under bordet, bag gaverne og mellem LEGO-klodserne.`,
  huntIntroMaane: `Skattejagt på Månen! Nogle rumpirater har gemt ${CHESTS} skattekister mellem kratere og sten. Og heroppe kan man hoppe rigtig højt!`,
  huntIntroSkov: `Skattejagt i skoven! Solen er ved at gå ned, og et sted mellem træerne og svampene ligger der ${CHESTS} skattekister.`,
  huntIntroHav: `Skattejagt på skatteøen! En gammel sørøver har gemt ${CHESTS} kister mellem palmerne. Arrr!`,
  huntIntro2: `Det hold, der først finder ${tal(CONFIG.games.huntToWin)} kister, vinder! I går med pinden og hopper med B.`,
  huntCompassKids: `${K} får et kompas, der peger lige mod skatten. ${V} får også et kompas … men det er desværre gået i stykker. Det var bestemt ikke mig!`,
  huntCompassBoth: 'Kompasset peger mod den nærmeste skat. Og jo varmere det bliver, jo tættere er I på!',
  huntHint: 'Psst! Kig efter lyset!',
  huntHint2: 'Okay, I får et lille hint. Se, hvor det lyser!',
  huntFirst: 'Den første skat er fundet!',
  huntFoundKids: `${K} har fundet en kiste!`,
  huntFoundAdults: `${V} har fundet en kiste!`,
  huntOneMoreKids: `${K} mangler kun én kiste mere!`,
  huntOneMoreAdults: `${V} mangler kun én kiste mere!`,
  huntLowTime: 'Tyve sekunder tilbage!',
  huntWinKids: `${K} vinder skattejagten! I er nogle rigtige sørøvere!`,
  huntWinAdults: `${V} vinder skattejagten! Det er al den træning i at lede efter bilnøgler.`,
  huntTimeUp: 'Tiden er gået! Lad os tælle kisterne.',
  huntTie: 'Uafgjort! Så deler I skatten.',
  huntOutro: 'Sikke en skattejagt! Kom, vi går tilbage til spillepladen.',

  // ── Kastekampen, Farvekampen og Lynduellen ──
  vsLowTime: 'Ti sekunder tilbage!',

  throwIntroStue: 'Kastekampen i stuen! Det er pudekamp – og puderne er næsten lige så store som jer. Gem jer bag klodserne!',
  throwIntroSlik: 'Kastekampen i Slikland! I kaster med skumfiduser. Og bliver man ramt, bliver man helt klistret og langsom.',
  throwIntroSkov: 'Kastekampen i skoven! Det sner, og det betyder jo sneboldkamp! Men pas på – snemurene holder kun til tre kast.',
  throwIntroHav: 'Kastekampen på stranden! I kaster med vandballoner, og de sprøjter til alle sider. Så hold afstand!',
  throwIntroMaane: 'Kastekampen på Månen! Heroppe flyver stenene højt hen over det hele. Hold øje med de røde ringe – det er der, de lander!',
  throwRules: `Løb rundt med pinden, og tryk på en knap for at kaste. I sigter helt af jer selv! Det hold, der først rammer ${tal(CONFIG.games.throwToWin)} gange, vinder.`,
  throwFair: `${K} er mindre og derfor sværere at ramme. Og de kaster lidt hurtigere. Det er ikke snyd – det er fysik!`,
  throwFirst: 'Første træffer! Det må have gjort ondt … i stoltheden.',
  throwHitKids: `${K} rammer!`,
  throwHitAdults: `${V} rammer!`,
  throwOneMoreKids: `${K} mangler kun én træffer!`,
  throwOneMoreAdults: `${V} mangler kun én træffer!`,
  throwSudden: 'Det står lige! Så er det næste træffer, der vinder!',
  throwTimeUp: 'Tiden er gået!',
  throwWinKids: `${K} vinder Kastekampen! Det var vist ikke første gang, I har kastet med ting indenfor.`,
  throwWinAdults: `${V} vinder Kastekampen! Flot sigtet – trods briller og dårlig ryg.`,
  throwTie: 'Uafgjort! Så deler I pointene.',
  throwOutro: 'Sikke en kamp! Kom, vi går tilbage til spillepladen.',

  paintIntroStue: 'Farvekampen i stuen! Alt, hvad I går på, bliver jeres farve. Og bare rolig – det går af i vask. Tror jeg.',
  paintIntroSlik: 'Farvekampen i Slikland! I maler glasur på en kæmpestor småkage. Men pas på vingummierne – dem kan man ikke male på.',
  paintIntroSkov: 'Farvekampen i skoven! Der, hvor I maler, vokser der blomster. Men hold jer fra mudderet – der går man helt i stå.',
  paintIntroHav: 'Farvekampen på stranden! Mal sandet i jeres farve – men pas på bølgerne. De skyller malingen væk!',
  paintIntroMaane: 'Farvekampen på Månen! Tryk på en knap for at hoppe. Når I lander, sprøjter malingen ud til alle sider!',
  paintRules: `Det hold, der har malet mest, når tiden er gået, vinder. I har ${duration(CONFIG.games.paintSeconds)}! Og saml bomber og lyn op undervejs.`,
  paintFair: `${K} får en lidt bredere pensel. Det er ikke snyd – det er … pædagogik!`,
  paintBomb: 'Malingbombe! Splat!',
  paintTurbo: 'Turbo! Se dem løbe!',
  paintWave: 'Bølgen kommer! Væk fra vandkanten!',
  paintTimeUp: 'Penslerne ned! Lad os se, hvem der har malet mest.',
  paintWinKids: `${K} vinder Farvekampen! I er jo nogle rigtige kunstnere.`,
  paintWinAdults: `${V} vinder Farvekampen! Al den erfaring med at male plankeværk betaler sig endelig.`,
  paintTie: 'Præcis lige meget! Så deler I pointene.',
  paintOutro: 'Flot kunst! Den hænger vi op på køleskabet. Tilbage til spillepladen!',

  duelIntroStue: 'Lynduellen i stuen! Når lampen tænder, skal I trykke på en knap – hurtigere end de andre.',
  duelIntroSlik: 'Lynduellen i Slikland! Slikautomaten spytter slik ud. Men I må kun trykke, når der kommer en slikkepind!',
  duelIntroSkov: 'Lynduellen i skoven! Når uglen åbner øjnene, skal I trykke på knappen med samme farve som øjnene.',
  duelIntroHav: 'Lynduellen ved havet! Tryk, når fisken bider på, og proppen ryger under vandet. Men pas på – fisken driller!',
  duelIntroMaane: 'Lynduellen på Månen! Raketten tæller ned, men ved fire slukker skærmen. Så skal I trykke præcis, når I tror, den når nul.',
  duelRules: `Først til ${tal(CONFIG.games.duelToWin)} vundne runder. Trykker I for tidligt, får de andre runden. Og efter hver runde går controlleren videre!`,
  duelRulesMaane: `Først til ${tal(CONFIG.games.duelToWin)} vundne runder. Den, der trykker tættest på nul, vinder runden. Og efter hver runde går controlleren videre!`,
  duelFair: `${V} får lige lagt lidt ekstra tid oveni. Det er et tillæg for gamle reflekser.`,
  duelPass: 'Giv controlleren videre!',
  duelFalseStart: 'Tyvstart! Den runde går til de andre.',
  duelWrongColor: 'Forkert farve! Den runde går til de andre.',
  duelWrongSweet: 'Det var jo ikke en slikkepind!',
  duelTease: 'Det var bare fisken, der drillede!',
  duelSlow: 'Hallo? Er der nogen hjemme? Vi tager den lige om.',
  duelDraw: 'Helt lige! Vi tager den lige om.',
  duelPointKids: `${K} mangler kun én runde!`,
  duelPointAdults: `${V} mangler kun én runde!`,
  duelWinKids: `${K} vinder Lynduellen! Lynhurtige fingre – det sagde jeg jo.`,
  duelWinAdults: `${V} vinder Lynduellen! Hvem havde troet, de kunne være så hurtige?`,
  duelOutro: 'Sikke nogle reflekser! Tilbage til spillepladen.',

  bowlIntroStue: 'Keglekampen i stuen! Jeg har bygget to bowlingbaner hen over gulvet. Bare rolig – vasen har jeg flyttet.',
  bowlIntroSlik: 'Keglekampen i Slikland! Keglerne er lavet af bolsjer, og kuglen er en kæmpe tyggegummikugle. Den må I ikke tygge på!',
  bowlIntroSkov: 'Keglekampen i skoven! Banen er af is, kuglen er en snebold, og keglerne … er små snemænd. Undskyld, snemænd!',
  bowlIntroHav: 'Keglekampen på stranden! Kuglen er en badebold, og banen er lavet af planker fra et gammelt sørøverskib. Arrr!',
  bowlIntroMaane: 'Keglekampen på Månen! Her er tyngdekraften så svag, at keglerne flyver helt op i luften. Hold godt fast i kuglen!',
  bowlRules: `Hvert hold har ${tal(CONFIG.games.bowlRolls)} kast. Gå til siden med pinden, og tryk på en knap, når pilen peger det rigtige sted hen. Mens kuglen triller, kan I skrue lidt på den med pinden. Flest væltede kegler vinder!`,
  bowlFair: `${K} får bander langs banen, så kuglen ikke kan ryge ud i rendestenen. Det er ikke snyd – sådan gør man også i en rigtig bowlinghal!`,
  bowlStrikeKids: `STRIKE! ${K} væltede alle ti kegler!`,
  bowlStrikeAdults: `STRIKE! ${V} væltede alle ti kegler!`,
  bowlNine: 'Ni kegler! Så tæt på!',
  bowlGutter: 'Rendestenen! Den kugle ville vist hellere ud at gå en tur.',
  bowlLast: 'Sidste kast!',
  bowlDone: 'Alle kuglerne er kastet! Lad os tælle kegler.',
  bowlWinKids: `${K} vinder Keglekampen! I væltede flest – og det var endda med vilje.`,
  bowlWinAdults: `${V} vinder Keglekampen! Det er alle de år til firmafest i bowlinghallen, der betaler sig.`,
  bowlTie: 'Præcis lige mange kegler! Så deler I pointene.',
  bowlOutro: 'Keglerne er talt, og kuglerne er trætte. Tilbage til spillepladen!',

  // ── Finalerunden: Kurts butik ──
  shop1: 'Velkommen til Kurts Opgraderings-butik! Inden finalen må I bruge jeres point på opgraderinger.',
  shop2: `Men pas på: De point, I bruger, er væk! Til gengæld giver hvert mål i finalen ${GOAL_PTS} point – og vinderen får ${WIN_PTS} point oveni.`,
  shop3: `Hvert hold har plads til ${tal(CONFIG.finale.slots)} opgraderinger. I vælger med pinden: A køber, B fortryder, og Y betyder "vi er færdige"!`,
  shopDone: 'Tak for handlen! Butikken er lukket. Og så er det tid til … FINALEN!',
  shopHat: 'Og til jer med guldhatten: Den gør stadig ingenting. Men I ser fantastiske ud!',
  shopNone: 'Der er nogen, der ikke har købt noget som helst. Det er modigt! … Eller også er det bare nærigt.',

  // ── Finalerunden: Bumperbold ──
  bb1: 'Velkommen til finalen: BUMPERBOLD! Det er fodbold … på is … med bumperbiler!',
  bb2: `Den store kugle er det gamle år, ${CONFIG.year}. I skal skubbe den ind i de andres mål. Det hedder at skyde det gamle år ud!`,
  bb3: `I styrer med pinden, og med A laver I et turbo-bump. Hvert mål giver ${GOAL_PTS} point!`,
  bb4: `Vi spiller ${tal(FINALE_LEGS)} runder, og efter hver runde går controlleren videre. Så alle på holdet kommer til at spille!`,
  bbFreeze: 'Og har I købt frysestrålen, så er det X. Den kan bruges én gang i hver runde.',
  bbZap: 'Ingen parkering foran jeres eget mål! Det må kun snemænd og små robotter.',
  bbLast: 'Sidste runde! Nu gælder det!',
  bbGolden: 'Det står lige! Så spiller vi GYLDENT MÅL – første mål vinder!',
  bbGoal1: 'MÅÅÅL!',
  bbGoal2: 'Sikke et skud!',
  bbGoal3: 'Det gamle år er skudt ud!',
  bbGoal4: 'Lige i nettet!',
  bbWinKids: `${K} vinder Bumperbold! Og det giver ${WIN_PTS} point oveni!`,
  bbWinAdults: `${V} vinder Bumperbold! Og det giver ${WIN_PTS} point oveni!`,
  bbTie: `Uafgjort! Så deler I bonussen, og I får ${formatPoints(Math.round(CONFIG.finale.winBonus / 2 / 50) * 50)} point hver.`,

  // ── Finale ──
  finale1: `Mine damer og herrer, børn og forældre, robotter og støvsugere … Nu skal vi finde vinderen af Nytårsquizzen ${CONFIG.year}!`,
  finale2: 'Jeg har talt alle point. To gange. Med min lommeregner. Trommehvirvel, tak!',
  finaleKids: `Og vinderne af Nytårsquizzen ${CONFIG.year} er … ${K}! Stort tillykke!`,
  finaleAdults: `Og vinderne af Nytårsquizzen ${CONFIG.year} er … ${V}! Stort tillykke!`,
  finaleTie: 'Det er … uafgjort?! Så har I alle sammen vundet. Det er det mest retfærdige, der nogensinde er sket.',
  outro1: 'Tusind tak, fordi I spillede med! Alt i aften – spørgsmålene, spillene, musikken, 3D-verdenen og alle mine dårlige jokes – er lavet af en AI.',
  outro2: 'Men det sjoveste var nu jer. Mennesker er fantastiske. Lidt langsomme … men fantastiske! Godt nytår!',

  // ── Nedtælling til midnat ──
  midnight1: `Nu tæller vi ned til ${CONFIG.nextYear}! Find en stol, for når vi når nul, hopper vi alle sammen ned fra den!`,
  midnightLast: 'Op på stolene, alle sammen! Nu er det lige om lidt!',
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
  rightAnswer: (answer: string) => `Det rigtige svar var: ${answer}.`,
  options: (o: readonly string[]) => `Er det A: ${o[0]}? B: ${o[1]}? X: ${o[2]}? … Eller Y: ${o[3]}?`,
  /** After the SANDT / AI-SLUDDER stamp: the verdict, then why. */
  reveal: (truth: boolean, explain: string) => `${truth ? 'Det er faktisk sandt!' : 'Det er AI-sludder!'} ${explain}`,
  shopFree: (team: string) => `Fair-play: ${team} er bagud, så de får deres første opgradering helt gratis!`,
  matchup: (kid: string, adult: string) => `${kid} mod ${adult}! Er I klar?`,
};
