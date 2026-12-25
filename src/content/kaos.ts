// ─────────────────────────────────────────────────────────────────────────────
//  GRAFIK OG KURVEBOLDE – det, værten kan sætte i gang fra telefonen (under
//  Kaos). Showet begynder i den bedste grafik, og der sker ikke noget af det her,
//  medmindre værten trykker på det.
//
//    GRAFIK      hele billedet ser ud, som om en anden slags computer har tegnet
//                det – indtil man vælger en ny (eller næste del af showet begynder)
//    KURVEBOLDE  midt i et spil: noget bliver lavet om i 11–17 sekunder
//
//  `say` er det, Kurt siger (grafikken: kun første gang på en aften). Ret frit i
//  teksterne, og kør `npm run voice` bagefter, så han også SIGER det nye.
// ─────────────────────────────────────────────────────────────────────────────
import type { CurveId, LookId } from '../remote/protocol.ts';

interface Grafik {
  icon: string;
  /** På knappen på telefonen, og med store bogstaver på fjernsynet. */
  label: string;
  /** I det lille felt foran navnet: hvor gammel grafikken er. */
  tag: string;
  /** Med småt bagefter. */
  joke: string;
  say: string;
}

export const GRAFIK: Record<LookId, Grafik> = {
  ultra: { icon: '💎', label: 'Ultra', tag: '2026', joke: 'Alle pixels. På én gang.', say: 'Så! Alle pixels er tilbage på plads. Ahh … ULTRA-grafik!' },
  brown: { icon: '🟤', label: 'HD', tag: '2008', joke: 'Skarpere end nogensinde. Men hvorfor er alting brunt?', say: 'HD-grafik! Knivskarpt! Men … hvorfor er alting blevet brunt?' },
  vector: { icon: '🌆', label: 'Neon', tag: '1999', joke: 'Sådan troede man, fremtiden ville se ud.', say: 'Neon! Sådan troede man, at fremtiden ville se ud. Sejt, ikke?' },
  crt: { icon: '📺', label: '16-bit', tag: '1992', joke: 'Nu på et rigtigt tykt fjernsyn. Det vejer 40 kilo.', say: 'Seksten bit! Og jeg har fundet et kæmpestort, tykt fjernsyn på loftet.' },
  eightbit: { icon: '👾', label: '8-bit', tag: '1985', joke: 'Hele 16 farver! Husk at puste i spillet først.', say: 'Otte bit! Seksten farver på én gang. Min processor sveder.' },
  gameboy: { icon: '🔋', label: 'Lommespil', tag: '1989', joke: 'Fire slags grøn. Batterier medfølger ikke.', say: 'Ny grafik! Velkommen til 1989. Alting er grønt. Spørg jeres forældre!' },
  onebit: { icon: '🕹️', label: 'Sort og hvid', tag: '1980', joke: 'Én bit. Det er ikke ret mange bits.', say: 'Ups! Jeg faldt over ledningen. Nu er vi tilbage i 1980.' },
  powerpoint: { icon: '📊', label: 'PowerPoint', tag: '2023', joke: 'Fire slags grå. Den femte kostede ekstra.', say: 'Åh nej. PowerPoint! Den grafik havde jeg lige slettet!' },
  comic: { icon: '💥', label: 'Tegneserie', tag: 'NR. 7', joke: 'Må ikke krølles. Den er min fætters.', say: 'Nu er vi med i en tegneserie! Bum! Pow! Splat!' },
  bricks: { icon: '🧱', label: 'Klodser', tag: '2.073.600', joke: 'Så mange klodser er der. Én mangler, og den ligger på gulvet.', say: 'Jeg har bygget det hele om til klodser. Lad være med at træde på dem!' },
  pencil: { icon: '✏️', label: 'Blyant', tag: 'HB', joke: 'Hvis nogen visker, forsvinder I.', say: 'Printeren er løbet tør for farve. Jeg har tegnet resten i hånden.' },
  ascii: { icon: '🔡', label: 'Bogstaver', tag: 'A–Å', joke: 'Kan læses højt. Det tager 11 år.', say: 'Grafikkortet er løbet tør for billeder. Så nu er alting lavet af bogstaver!' },
  heat: { icon: '🌡️', label: 'Varmekamera', tag: '37,0°', joke: 'Den varmeste er nok den, der snyder.', say: 'Varmekamera! Nu kan man se, hvem der sveder.' },
};

export const KURVEBOLDE: Record<CurveId, { icon: string; label: string; say: string }> = {
  flip: { icon: '🙃', label: 'På hovedet', say: 'Hov! Jeg kom til at holde fjernsynet på hovedet.' },
  mirror: { icon: '🪞', label: 'Spejlvendt', say: 'Nu er alting spejlvendt. Højre er venstre, og venstre er … den anden.' },
  tiles: { icon: '👀', label: 'Firedobbeltsyn', say: 'Dobbeltsyn! Nej … firedobbeltsyn! Hvilken en er du?' },
  spin: { icon: '⛵', label: 'Søgang', say: 'Vi er vist kommet ud at sejle. Er der nogen, der bliver søsyge?' },
  dvd: { icon: '📼', label: 'Pauseskærm', say: 'Øh … pauseskærmen er gået i gang. Spil bare videre!' },
  dark: { icon: '🔦', label: 'Strømsvigt', say: 'Strømsvigt! Tag det roligt, jeg har en lommelygte til hver.' },
  swap: { icon: '🔀', label: 'Bytte-bytte', say: 'Byttebytte! Nu styrer du din makker, og din makker styrer dig!' },
  back: { icon: '↕️', label: 'Omvendt', say: 'Omvendt! Nu er op ned, og ned er op.' },
  turbo: { icon: '⚡', label: 'Turbo', say: 'Turbo! Jeg har skruet op for farten. Den kan ikke skrues ned igen.' },
  slow: { icon: '🐌', label: 'Slowmotion', say: 'Slow-motion! Nu går alting lige så langsomt som en mandag.' },
  ads: { icon: '🪟', label: 'Reklamer', say: 'Undskyld … gratisversionen har lidt reklamer. Tryk på B for at lukke dem!' },
  kurt: { icon: '🤖', label: 'Kurt vil se med', say: 'Hvad laver I? Må jeg se? Jeg læner mig lige lidt frem.' },
  quake: { icon: '🫨', label: 'Jordskælv', say: 'Jordskælv! Hold fast i sofaen!' },
};

/** Når pauseskærmen rammer hjørnet helt præcist. */
export const HJOERNE = 'Den ramte hjørnet! Den ramte hjørnet! Det har jeg ventet på hele mit liv!';
