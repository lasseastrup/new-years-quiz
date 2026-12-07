// ─────────────────────────────────────────────────────────────────────────────
//  ALT HVAD KUNSTIGE KURT SIGER.
//  Ret frit i teksterne. Kør `npm run voice` bagefter for at lave nye
//  AI-stemmefiler (ellers bruges browserens stemme / undertekster).
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../config.ts';

const K = CONFIG.teams.kids.name;
const V = CONFIG.teams.adults.name;
const HOST = CONFIG.hostName;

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

  // ── Runde 1: Sandt eller AI-sludder ──
  r1intro1: 'Runde et! Sandt eller AI-sludder!',
  r1intro2: 'AI’er som mig ved rigtig meget. Men nogle gange finder vi bare på ting – og siger dem meget selvsikkert. Det kalder man at hallucinere.',
  r1intro3: 'Jeg siger nogle ting. Nogle er sande, og nogle har jeg fundet på. I stemmer hemmeligt på controlleren. A er sandt. B er sludder.',
  r1outro: 'Godt klaret! I er svære at narre. Det er godt. Man skal ikke tro på alt, hvad en computer siger. Heller ikke mig.',

  update2Done: 'Hører I det? Det er lyd! Og alting bevæger sig! Hvad bliver det næste?',

  // ── Runde 2: Emoji-gåden ──
  r2intro1: 'Runde to: Emoji-gåden! Jeg taler flydende emoji.',
  r2intro2: 'Jeg viser nogle emojis. De gemmer på en film, et spil eller en ting. Tryk på en hvilken som helst knap, når I ved det. Så siger I svaret højt.',
  r2intro3: `Forældrene har gammel-hjerne-forsinkelse. Deres knap virker først efter ${CONFIG.fairness.adultBuzzDelaySec.toString().replace('.', ',')} sekunder.`,
  r2outro: 'Emojier er sjove. Men ved I, hvad der er endnu sjovere? En ekstra dimension!',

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

  // ── Runde 3: Kube-quizzen ──
  r3intro1: 'Runde tre: Kube-quizzen! Sidste år var det Jeopardy på en flad skærm. I år er det i 3D.',
  r3intro2: `Holdene skiftes til at vælge en kube med controlleren. ${K} får børnespørgsmål. ${V} får voksenspørgsmål. Jo højere tal, jo sværere.`,
  r3intro3: 'Svar med knapperne A, B, X eller Y. Hvis I har en joker, kan I trykke på LB. Så fjerner jeg to forkerte svar.',
  r3turnKids: `${K}! Det er jeres tur. Vælg en kube.`,
  r3turnAdults: `${V}! Det er jeres tur. Vælg en kube.`,
  r3right1: 'Rigtigt!',
  r3right2: 'Korrekt! Godt gået!',
  r3right3: 'Ja! Helt rigtigt!',
  r3right4: 'Den sad lige i skabet!',
  r3wrong1: 'Øv, det var forkert.',
  r3wrong2: 'Desværre. Det var ikke rigtigt.',
  r3wrong3: 'Ikke helt. Men godt forsøgt!',
  r3timeUp: 'Tiden er gået!',
  r3joker: 'Joker! Simsalabim – nu er der to forkerte svar, der forsvinder!',
  r3outro: 'Puha. Min processor koger. Det var mange spørgsmål. Nu fortjener vi en pause med … SPIL!',

  // ── Opdatering 4: Spil ──
  update4: 'Sidste opdatering! Jeg installerer spil. Advarsel: kan forårsage højt humør og råben.',

  // ── Spil ──
  stackIntro1: 'Kransekage-kampen! Hvert hold bygger sit eget kransekagetårn.',
  stackIntro2: 'Ringen glider frem og tilbage. Tryk på A for at slippe den. Det, der hænger ud over kanten, knækker af. Højeste tårn vinder 500 point!',
  stackIntro3: 'Begge hold spiller samtidig, i ét minut. Husk at give controlleren videre undervejs. Er I klar?',
  stackWinKids: `${K} vinder Kransekage-kampen! Det højeste tårn! ${CONFIG.games.stackPoints} point!`,
  stackWinAdults: `${V} vinder Kransekage-kampen! ${CONFIG.games.stackPoints} point! Det er vist ikke første gang, de bygger kransekage.`,
  stackTie: `Lige høje tårne! Uafgjort! Begge hold får ${CONFIG.games.stackPoints / 2} point.`,
  stackPass: 'Husk at give controlleren videre!',
  mashIntro1: 'Champagne-proppen! Ryst flasken ved at hamre løs på A-knappen.',
  mashIntro2: 'Første hold, der får proppen til at springe, vinder. Forældrene skal trykke lidt flere gange. De har nemlig større tommelfingre.',
  mashFalse: 'Tyvstart! Vent til jeg siger NU!',
  mashWinKids: `${K} fik proppen op først! ${CONFIG.games.mashPoints} point! Små fingre er hurtige fingre!`,
  mashWinAdults: `${V} fik proppen op først! ${CONFIG.games.mashPoints} point! Der er vist nogen, der har øvet sig.`,
  mashOutro: 'Skål! Det var nogle flotte propper. Og nu er det tid til … finalen!',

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
  joker: (team: string) => `${team} er lidt bagud, så de får en joker! 🃏 Den kan fjerne to forkerte svar i kube-quizzen.`,
  rightAnswer: (answer: string) => `Det rigtige svar er: ${answer}.`,
  options: (o: readonly string[]) => `A: ${o[0]}. B: ${o[1]}. X: ${o[2]}. Eller Y: ${o[3]}?`,
};
