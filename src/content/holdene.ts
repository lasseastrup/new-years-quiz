// ─────────────────────────────────────────────────────────────────────────────
//  MØD HOLDENE – i Kurts spillehal, hvor hele familien bliver lavet om til figurer.
//
//  HOLD siger Kurt højt: ret frit, og kør `npm run voice` bagefter.
//  HOLD_TEKST står kun på skærmen.
// ─────────────────────────────────────────────────────────────────────────────

import { CONFIG } from '../config.ts';

export const HOLD = {
  velkommen: 'Velkommen til Kurts Spillehal! Øjeblik … jeg skal lige finde kontakten.',
  lys: 'Sådan! Nej, nej, nej … I må ikke kigge under lagnerne endnu! Først vil jeg se, hvem I er.',

  // ── Controllerne ──
  styr1: 'Først skal vi have styr på controllerne. Tag en controller, og skub pinden over mod jeres eget hold. Tryk så på A!',
  styr2: 'Har I kun én controller, så del den! Den ene tager venstre side, og den anden tager højre side.',
  /** Kun, når nogen har en PlayStation-controller: på den er der ikke noget A. */
  styrPS: 'Til jer med PlayStation-controller: Når jeg siger A, mener jeg krydset. Og når jeg siger B, mener jeg cirklen. Sådan er vi forskellige.',
  styrIngen: 'Øh … jeg kan ikke få øje på nogen controllere. Tænd dem, og tryk på en knap, så de vågner!',
  styrKlar: 'Perfekt! Så er der styr på det.',

  // ── Figurerne ──
  lav1: 'Nu skal I laves om til spilfigurer! I må selv vælge tre ting: en hat, noget tøj … og en farve.',
  lav2: 'Skub pinden til siden, når I vil skifte. Tryk på A, når I vil videre. Og hvis I er i tvivl, så tryk på B. Så overrasker jeg jer!',
  naeste: 'Flot, flot, flot! Så er det de næste. Giv controllerne videre!',
  rykker: 'I ser fantastiske ud. Men nytåret venter altså ikke på nogen. Tryk på A, til I er færdige!',

  // ── Kurts små bemærkninger, når nogen vælger noget bestemt ──
  bae: 'Er det … en bæ? På hovedet? … Okay. Jeg dømmer ingen.',
  raket: 'En raket på hovedet! Husk nu at holde god afstand til dig selv.',
  kransekage: 'Kransekage på hovedet! Så er der da lidt til senere.',
  glimmer: 'Uh, en glitterjakke! Nu ligner det nytårsaften.',
  ens: 'Hov! To af jer har den samme hat på. Det er sådan noget, der sker til meget fine fester.',
  tilfaeldig: 'Det var mig, der valgte det dér. Det klæder dig … synes jeg selv.',
  dino: 'En dinosaur! Dem har jeg ikke set nogen af i flere år.',

  // ── Holdfotoet ──
  foto: 'Og nu: holdfoto! Find en sjov stilling med A. Når kameraet tæller ned, skal I stå helt stille!',
  fotoKlar: 'Flot! I blinkede næsten ikke. Og hov … jeg kom vist til at gå ind foran. Det billede gemmer jeg til senere!',
};

/**
 * Kurts fair-play-regler, med hele familien på en vippe (scenes/opening/fairplay.ts).
 * Den første og den sidste replik (fair1 og fair2) står i lines.ts.
 */
export const RET = {
  regel1: 'Første regel: Jeg vælger, hvem der skal spille. Og jeg holder regnskab, så alle kommer lige meget til!',
  regel2: `Anden regel: ${CONFIG.teams.kids.name} får en lille smule hjælp i spillene.`,
  regel2ikke: 'Det er ikke snyd. Det er pædagogik!',
  regel3: 'Tredje regel: Hvert hold har en joker. Læg den på et felt, inden I spiller det.',
  regel3dobbelt: 'Vinder I, får I dobbelt så mange point!',
  regel4: 'Fjerde regel: Er man langt bagud …',
  regel4joker: '… får man en ekstra joker!',
  regel5: 'Femte og sidste regel: Det er mig, der er dommer.',
};

export const RET_TEKST = {
  titel: 'KURTS FAIR-PLAY-REGLER',
  klar: 'SÅ ER VI KLAR!',
  regel: 'REGEL',
  /** Kortene forneden: [ikon, reglen, med småt] */
  regler: [
    ['🔄', 'Kurt vælger, hvem der spiller.', 'Alle kommer lige meget til.'],
    ['🪶', `${CONFIG.teams.kids.name} får en lille smule hjælp i spillene.`, 'Det er ikke snyd. Det er pædagogik.'],
    ['🃏', 'Hvert hold har en joker: dobbelt op på et felt!', 'Hvis I altså vinder det.'],
    ['🛟', 'Er man langt bagud, får man en ekstra joker.', ''],
    ['🤖', 'Kurt er dommer. Kurt er 100 % retfærdig.*', '*næsten'],
  ] as [string, string, string][],
  /** På vippen, på fjeren, på stemplet og på feltet (før og efter jokeren) */
  skilt: '100 % FAIR',
  fjer: 'LIDT HJÆLP',
  stempel: 'PÆDAGOGIK',
  felt: ['200', '400'],
  /** Det, der sidder bagpå: overskriften og håndtagets tre stillinger */
  snyd: ['SNYD', 'NUL', 'LIDT', 'MEGET'],
};

export const HOLD_TEKST = {
  titel: 'MØD HOLDENE!',
  controllere: 'TAG EN CONTROLLER!',
  controllereSmaa: 'Skub pinden mod jeres hold – og tryk på A',
  ingen: 'Tænd controllerne, og tryk på en knap …',
  /** Til værten, når et program som Steam laver en kopi af hver controller. */
  kopi: '🎮 To controllere gør præcis det samme! Det er nok Steam eller DS4Windows. Luk det helt, når I kan',
  /** Knapperne sættes ind, hvor der er {} */
  kryds: 'På PlayStation er {A} krydset {✕}, og {B} er cirklen {○}',
  lav: 'LAV JERES FIGURER!',
  foto: 'HOLDFOTO!',
  fotoSmaa: 'Find en sjov stilling med A',
  stille: 'STÅ STILLE!',
  fotoTitel: 'Nytårsaften',
};
