// ─────────────────────────────────────────────────────────────────────────────
//  ARKADESPILLENE i runde 1 – alt det, Kurt siger, som er fælles for dem.
//  Hvert spil har også sin egen fil her i mappen. Ret frit i teksterne, og kør
//  `npm run voice` bagefter (så Kurt også SIGER det nye).
// ─────────────────────────────────────────────────────────────────────────────
import { CONFIG } from '../../config.ts';

const K = CONFIG.teams.kids.name;
const V = CONFIG.teams.adults.name;

export const ARKADE = {
  ready1: 'Find controllerne frem, og tryk på A, når I er klar!',
  ready2: 'Tryk på A, når I er klar!',
  readyWait: 'Vi mangler nogen. Tryk på A, hvis det er dig!',
  first: 'Det her er spillehallen. Grafikken er … øh … lavet i PowerPoint. Men bare vent!',

  // Kurt installerer bedre grafik, mens I spiller
  gen1: 'Spil bare videre! Jeg installerer lige noget bedre grafik. Nu med hele to farver: sort og hvid!',
  gen2: 'Ny grafik! Velkommen til 1989. Alting er grønt. Spørg jeres forældre!',
  gen3: 'Otte bit! Seksten farver på én gang. Min processor sveder.',
  gen4: 'Seksten bit! Og jeg har fundet et kæmpestort, tykt fjernsyn på loftet.',
  gen5: 'Neon! Sådan troede man, at fremtiden ville se ud. Sejt, ikke?',
  gen6: 'HD-grafik! Knivskarpt! Men … hvorfor er alting blevet brunt?',
  gen7: 'Nu installerer jeg det hele. Alle pixels på én gang. Hold fast … ULTRA-grafik!',

  time: 'Tiden er gået!',
  tenLeft: 'Ti sekunder tilbage!',
  overtime: 'Det står lige! Så spiller vi videre, til nogen fører!',
  winKids1: `${K} vinder!`,
  winKids2: `${K} tog den! Og de grinede endda imens.`,
  winKids3: `Point til ${K}! De voksne må gerne gå ud og øve sig.`,
  winKids4: `${K} vinder! Det skal nok blive en lang aften for nogen.`,
  winAdults1: `${V} vinder!`,
  winAdults2: `${V} tog den! Så gammel er man heller ikke.`,
  winAdults3: `Point til ${V}! De har øvet sig siden 1987.`,
  winAdults4: `${V} vinder! Pas på ryggen, når I jubler.`,
  tie: 'Uafgjort! Så deler I pointene.',
  back1: 'Tilbage til spillepladen!',
  back2: 'Godt kæmpet! Vi går tilbage til pladen.',
  stopped: 'Okay, vi stopper her. Tilbage til spillepladen!',

  // når nogen bliver sprængt op mod skærmen
  crack: 'Øh … fortæl ikke nogen, at jeg har ødelagt fjernsynet.',

  // Kurveboldene
  curve: 'KURVEBOLD!',
  tw_flip: 'Hov! Jeg kom til at holde fjernsynet på hovedet.',
  tw_mirror: 'Nu er alting spejlvendt. Højre er venstre, og venstre er … den anden.',
  tw_dark: 'Strømsvigt! Tag det roligt, jeg har en lommelygte til hver.',
  tw_dvd: 'Øh … pauseskærmen er gået i gang. Spil bare videre!',
  tw_dvdCorner: 'Den ramte hjørnet! Den ramte hjørnet! Det har jeg ventet på hele mit liv!',
  tw_spin: 'Vi er vist kommet ud at sejle. Er der nogen, der bliver søsyge?',
  tw_turbo: 'Turbo! Jeg har skruet op for farten. Den kan ikke skrues ned igen.',
  tw_slow: 'Slow-motion! Nu går alting lige så langsomt som en mandag.',
  tw_swap: 'Byttebytte! Nu styrer du din makker, og din makker styrer dig!',
  tw_back: 'Omvendt! Nu er op ned, og ned er op.',
  tw_tiles: 'Dobbeltsyn! Nej … firedobbeltsyn! Hvilken en er du?',
  tw_heat: 'Varmekamera! Nu kan man se, hvem der sveder.',
  tw_ascii: 'Grafikkortet er løbet tør for billeder. Så nu er alting lavet af bogstaver!',
  tw_pencil: 'Printeren er løbet tør for farve. Jeg har tegnet resten i hånden.',
  tw_bricks: 'Jeg har bygget det hele om til klodser. Lad være med at træde på dem!',
  tw_comic: 'Nu er vi med i en tegneserie! Bum! Pow! Splat!',
  tw_ads: 'Undskyld … gratisversionen har lidt reklamer. Tryk på B for at lukke dem!',
  tw_kurt: 'Hvad laver I? Må jeg se? Jeg læner mig lige lidt frem.',
  tw_retro: 'Ups! Jeg faldt over ledningen. Nu er vi tilbage i 1980.',
  tw_quake: 'Jordskælv! Hold fast i sofaen!',
};

/** På skærmen, når nogle andre skal have controllerne midt i et spil (hos Kedezilla og i finalen): ét kort til hver. */
export const SKIFT_TEKST = {
  title: 'SKIFT!',
  give: 'Giv controlleren til',
  /** … når den samme spiller videre (på et lille hold). */
  stay: 'En tur mere til',
  half: { left: 'venstre halvdel', right: 'højre halvdel' },
  whole: 'controlleren',
  keys: 'tastaturet',
  /** Den, der har venstre halvdel af en delt controller, har ingen B-knap: så trykker man styrepinden ned. */
  stick: 'pinden',
  found: 'KLAR!',
};
