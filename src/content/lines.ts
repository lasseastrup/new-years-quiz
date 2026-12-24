// ─────────────────────────────────────────────────────────────────────────────
//  ALT HVAD KUNSTIGE KURT SIGER.
//  Ret frit i teksterne. Kør `npm run voice` bagefter for at lave nye
//  AI-stemmefiler (ellers bruges browserens stemme / undertekster).
//
//  Skriv, som Kurt taler – ikke som en manual: korte sætninger, "jo", "da" og
//  "lige", og læs replikken højt, før du gemmer. "…" giver en lille pause.
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';

const K = CONFIG.teams.kids.name;
const V = CONFIG.teams.adults.name;
const HOST = CONFIG.hostName;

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

  fair1: 'Inden vi går i gang, skal I lige høre mine fair-play-regler. Jeg er nemlig en meget retfærdig robot.',
  // Kurt læser reglerne op, én ad gangen, mens de kommer frem på skærmen
  fairRule1: 'Første regel: Jeg vælger, hvem der skal spille, og jeg holder regnskab. Så alle kommer lige meget til!',
  fairRule2: `Anden regel: ${K} får en lille smule hjælp i spillene. Det er ikke snyd. Det er pædagogik!`,
  fairRule3: 'Tredje regel: Når to spiller sammen, skal de samarbejde. Man må gerne råbe ad sin makker. Men kun pæne ting.',
  fairRule4: 'Fjerde regel: Hvert hold har en joker. Læg den på et felt, inden I spiller det. Vinder I, får I dobbelt så mange point!',
  fairRule5: 'Femte regel: Er man langt bagud, får man en ekstra joker.',
  fairRule6: 'Sjette og sidste regel: Det er mig, der er dommer.',
  fair2: 'Og bare rolig: Jeg er hundrede procent retfærdig. Jeg er jo en computer, og computere snyder aldrig. … Næsten aldrig.',

  // ── Opdatering 3: 3D ──
  update3a: 'Okay. Hold godt fast i sofaen, for nu installerer jeg … den tredje dimension!',
  // (resten af det øjeblik står i dybde.ts)

  // ── Spillepladen (begge runder) ──
  b1intro1: 'Runde et! Kan I huske Jeopardy fra sidste år? Jeg har bygget en spilleplade til jer. … Okay, jeg har kopieret den fra sidste år. Den er lidt grå.',
  b1games: 'Men jeg har slettet alle spørgsmålene. Der var alligevel ingen, der kunne svare på dem. Så nu er hvert eneste felt … et spil!',
  b1update1: 'Hov … opdateringen er alt for stor til at installere på én gang. Så jeg tager et lille stykke, hver gang I har spillet et felt.',
  b1update2: 'Så jo flere felter I spiller, jo vildere bliver pladen. Lad os se, hvor vild den kan blive!',
  b1rest: 'Hov, der er stadig lidt af opdateringen tilbage. Jeg smider lige resten ind. Hurtigt!',
  b1done: 'Opdatering to er færdig! Se lige den spilleplade. Den er vist ikke grå mere!',
  b1intro2: 'Der er fem spil med fire felter i hver. Det billigste felt er én mod én. Resten er to mod to, og jo flere point, jo vildere bliver det!',
  b1intro3: 'I skiftes til at vælge et felt. Begge hold spiller, og det hold, der vinder, får feltets point.',
  b1intro4: 'Og et eller andet sted på pladen gemmer der sig et DOBBELT OP-felt!',
  b1outro: 'Og det var runde et! Pladen er tom, og min processor koger. Men vent lige … jeg har en opdatering mere.',
  b2intro1: 'Runde to! Nu i 3D – og pointene er skruet helt op!',
  b2intro2: 'De små spil er slut. Nu kommer de STORE spil! Og hvert felt foregår i sin helt egen verden.',
  b2intro3: 'Der er seks slags: Skattejagt, Racerløbet, Kastekampen, Farvekampen, Lynduellen og Keglekampen.',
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
  jokerOn: 'En joker! Hvis de vinder det her felt, får de dobbelt så mange point. Hvis …',

  // ── Opdatering 4: Spil ──
  update4: 'Sidste opdatering! Nu bliver spillene STORE. Advarsel: Kan forårsage højt humør og råben.',

  // ── Spil ──
  stackIntro1: 'Kransekage-kampen! Hvert hold skal bygge sit eget kransekagetårn.',
  stackIntro2: 'Ringen glider frem og tilbage, og I trykker på A for at slippe den. Det, der stikker ud over kanten, knækker af. Det højeste tårn vinder!',
  stackIntro3: `I spiller begge to på samme tid, i ${duration(CONFIG.games.stackSeconds)}. Husk at give controlleren videre undervejs. Er I klar?`,
  stackWinKids: `${K} vinder Kransekage-kampen! Sikke et tårn!`,
  stackWinAdults: `${V} vinder Kransekage-kampen! Det er vist ikke første gang, de bygger kransekage.`,
  stackTie: 'Tårnene er lige høje! Det er uafgjort, så I får halvdelen af pointene hver.',
  mashIntro1: 'Champagne-proppen! I ryster flasken ved at hamre løs på A-knappen.',
  mashIntro2: `Det hold, der først får proppen til at springe, vinder. ${V} skal trykke lidt flere gange. De har nemlig større tommelfingre.`,
  mashFalse: 'Tyvstart! Vent, til jeg siger NU!',
  mashWinKids: `${K} fik proppen op først! Små fingre er hurtige fingre!`,
  mashWinAdults: `${V} fik proppen op først! Der er vist nogen, der har øvet sig.`,
  mashOutro: 'Skål! Det var nogle flotte propper. Og så tilbage til spillepladen!',

  // ── Finale ──
  finale1: `Mine damer og herrer, børn og forældre, robotter og støvsugere … Nu skal vi finde vinderen af Nytårsquizzen ${CONFIG.year}!`,
  finale2: 'Jeg har talt alle point. To gange. Med min lommeregner. Trommehvirvel, tak!',
  finaleKids: `Og vinderne af Nytårsquizzen ${CONFIG.year} er … ${K}! Stort tillykke!`,
  finaleAdults: `Og vinderne af Nytårsquizzen ${CONFIG.year} er … ${V}! Stort tillykke!`,
  finaleTie: 'Det er … uafgjort?! Så har I alle sammen vundet. Det er det mest retfærdige, der nogensinde er sket.',
  outro1: 'Tusind tak, fordi I spillede med! Alt i aften – spillene, musikken, figurerne, 3D-verdenen og alle mine dårlige jokes – er lavet af en AI.',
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
  ['Spil', 'Claude (AI) · 0 timers søvn'],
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

/** Lines that are built from names (the voice script makes these too). */
export const SAY = {
  joker: (team: string) => `${team} er lidt bagud, så de får en ekstra joker! Brug den klogt.`,
  matchup: (kid: string, adult: string) => `${kid} mod ${adult}! Er I klar?`,
};
