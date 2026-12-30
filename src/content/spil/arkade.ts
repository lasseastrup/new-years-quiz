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

  time: 'Tiden er gået!',
  tenLeft: 'Ti sekunder tilbage!',
  overtime: 'Det står lige! Så spiller vi videre, til nogen fører!',
  winKids1: `${K} vinder!`,
  winKids2: `${K} tog den! Og de grinede endda imens.`,
  winKids3: `Point til ${K}! De voksne må gerne gå ud og øve sig.`,
  winKids4: `${K} vinder! Det skal nok blive en lang aften for nogen.`,
  winKids5: `${K} vinder! ${V} påstår, at de fik solen i øjnene.`,
  winKids6: `Den gik til ${K}! Jeg foreslår, at de voksne går tidligt i seng.`,
  winKids7: `${K} vinder! De voksne vil have en ny dommer. Svaret er nej.`,
  winAdults1: `${V} vinder!`,
  winAdults2: `${V} tog den! Så gammel er man heller ikke.`,
  winAdults3: `Point til ${V}! De har øvet sig siden 1987.`,
  winAdults4: `${V} vinder! Pas på ryggen, når I jubler.`,
  winAdults5: `${V} vinder! Man kan altså godt lære gamle hunde nye tricks.`,
  winAdults6: `Den gik til ${V}! De puster ikke. De trækker bare vejret meget tydeligt.`,
  winAdults7: `${V} vinder! Nu bliver de umulige at bo sammen med.`,
  tie: 'Uafgjort! Så deler I pointene.',
  stopped: 'Okay, vi stopper her. Tilbage til spillepladen!',

  // når nogen bliver sprængt op mod skærmen
  crack: 'Øh … fortæl ikke nogen, at jeg har ødelagt fjernsynet.',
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

/** På skærmen, når billedet har delt sig (Skattejagten og Racerløbet): alle finder deres eget felt og trykker, før der tælles ned. */
export const FELT_TEKST = {
  find: 'FIND DIG SELV!',
  you: 'Det er dig!',
  press: 'Tryk',
  ready: '✔ KLAR!',
  robot: '🤖 Robot',
  /** … og hvis nogen lader vente på sig: "Vi mangler Karla og Simon". */
  missing: 'Vi mangler',
  and: 'og',
};
