// ─────────────────────────────────────────────────────────────────────────────
//  PAUSEN mellem runde 1 og runde 2: der er dessert, og fjernsynet er blevet
//  til et akvarium med en stor, lidt fornærmet torsk.
//
//  Pausen varer, til værten siger stop: på telefonen (”Pausen er slut”) eller
//  med to tryk på næste. Værten kan også sætte en nedtælling i gang – men
//  runden begynder aldrig af sig selv.
//
//  PAUSE er det, Kurt siger højt. PAUSE_TEKST kan man kun læse på skærmen, og
//  der kan du skrive om, tilføje og fjerne, lige så tosset du vil.
// ─────────────────────────────────────────────────────────────────────────────

export const PAUSE = {
  /** Når fjernsynet er fyldt med vand. */
  hello: 'Så er der pause! Jeg har fyldt jeres fjernsyn med vand. Det er sikkert helt ufarligt.',
  /** … og hvis der er tændt en controller: */
  fish: 'Har man lyst til at være en fisk, tager man bare en controller.',

  /**
   * Resten af tiden holder han mund – næsten. Hver af dem kommer kun én gang, og
   * hvornår det er, står i PAUSE_TID nederst (i samme rækkefølge).
   */
  rare: [
    'Nioghalvfems procent! Om et øjeblik er spillene klar.',
    'Det plejer altså ikke at tage så lang tid.',
    'Jeg har spurgt torsken, om den vil have kage. Den siger blub.',
    'Hvis nogen hælder flødeskum i slangen, siger jeg ikke nej.',
    'Husk, at man ikke må svømme lige efter maden. Medmindre man er en fisk.',
    'Torsken og jeg leger gemmeleg. Den er ikke særlig god til det.',
  ],

  /** Når værten sætter nedtællingen i gang. */
  soon: 'Så nærmer runde to sig. Spis op, tis af, og vask fingrene.',
  /** Når den er nået til nul. */
  now: 'Så er det nu! Kom og sæt jer. Torsken vil gerne have lidt ro.',

  /** Når værten siger, at pausen er slut, er alting pludselig hentet. */
  back: 'Hundrede procent! Se, det gik jo helt af sig selv.',
  ready: 'Runde to er klar. Find controllerne frem!',
};

/** Hvor mange minutter pausen har varet, når Kurt siger hver af linjerne i `rare`. */
export const PAUSE_TID = [5, 9, 14, 20, 28, 38];

export const PAUSE_TEKST = {
  /** De store bogstaver i sandet, og flagene over dem. */
  word: 'PAUSE',
  sweet: 'DESSERT',
  /** Skiltet på tårnet, etiketten på flasken og skiltet ved porten i kagen. */
  tower: 'RÅDHUSET',
  bottle: ['BOBLER', 'FRA BUNDEN'] as [string, string],
  gate: 'OMKLÆDNING',

  /** Over torskens tanker. */
  cod: 'Torkild, pausetorsk',
  /** Det, den tænker, når den ser ud på jer. (Den siger det aldrig højt.) */
  stare: [
    'Fortæl mig, at det ikke er torsk, I har fået.',
    'Jeg kan godt se jer.',
    'Hatten var ikke min idé.',
    'Blub.',
    'Jeg fik at vide, at der var udklædning.',
    'Er det dér til mig?',
    'I sidder på den forkerte side af glasset.',
    'Ingen siger ordet sennepssovs. Er vi enige?',
    'Den dér robot kan ikke engang svømme.',
    'Hvad laver de med alle de gafler?',
    'Nu har jeg glemt, hvad jeg ville sige.',
    'Må jeg få flødeskummet, hvis I ikke kan mere?',
    'Jeg er fredet. I hvert fald i aften.',
    'Hvem vinder? Ikke at det rager mig.',
    'Jeg har set det hele før. På den anden side.',
    'Har I overvejet at spise en gulerod i stedet?',
    'Det var mere stille i går.',
    'Glas har den fordel, at man slipper for at give hånd.',
    'Bare spis. Jeg kigger ikke.',
    'Er det normalt, at I sidder så stille?',
    'Sig til, hvis I vil have mig til at gå.',
    'Jeg har fri om et kvarter.',
  ],
  /** … når den gemmer sig bag den eneste, tynde plante: */
  hide: ['Her finder de mig aldrig.', 'Jeg er en plante.', 'Shh.', 'Er de gået?', 'Tæl til hundrede.'],
  /** … når nogen svømmer ind i den: */
  sulk: ['Hmpf.', 'Undskyld mig!', 'Der er ellers plads nok.', 'Av. Min hat.', 'Det skriver jeg ned.', 'Jeg kommer fra en meget fin familie.'],
  /** … og når den lige har taget et stykke kage: */
  ate: ['Hvilken kage?', 'Det var ikke mig.', 'Den var tør.', 'Jeg har ikke rørt noget.', 'Det var bare for at hjælpe.', 'Spørg sildene.', 'Den faldt ind i munden på mig.', 'Jeg er faktisk på kur.', 'Kun et lille stykke. Af det hele.', 'Nå. Så var den væk.'],

  /** Sildene kan stave. Det er de eneste fisk, der kan det. (Årstallet kommer af sig selv.) */
  herrings: ['♥', 'KAGE?', 'HEJ!', 'BLUB', 'MUMS', '☺', 'SKÅL'],
  /** … og det her skriver de, når nedtællingen er slut, og når pausen er det. */
  come: 'KOM!',
  round: 'RUNDE 2',

  /** Ved siden af fiskene: hvad knapperne gør. */
  dash: 'Fart',
  bubble: 'Boble',
  /** Når ingen spiller, minder skærmen om det en gang imellem. */
  hint: 'Tag en controller, og vær en fisk',

  /** Bjælken nederst. */
  bar: 'Runde 2 hentes',
  full: 'Runde 2 er hentet!',
  clock: 'Klokken er',
  count: 'Runde 2 om',
  zero: 'Så er det nu!',
  sit: 'Kom og sæt jer',
  /** Når værten har trykket på næste én gang. */
  again: 'Tryk igen for at slutte pausen',

  /** Hvad der bliver lavet imens. Rækkefølgen er ny hver gang. */
  doing: [
    'Puster puderne op',
    'Graver skatten ned. Igen',
    'Maler malingen',
    'Lister forbi katten i stuen',
    'Pumper dækkene på et badekar',
    'Tæller svuppere. Den ene mangler',
    'Lærer skattekisten at gå selv',
    'Pudser et lyn',
    'Oplader badeanden',
    'Spørger torsken, om det er i orden',
    'Stabler kasserne på hinanden',
    'Holder fast i alt det, der svæver',
    'Tæller fjer. Én, to, tre …',
    'Øver mig i at se overrasket ud',
    'Fylder vandballoner. Hov',
    'Tjekker, om de voksne snyder',
    'Tjekker, om børnene snyder',
    'Gemmer et stykke kage til Kurt',
    'Tørrer støv af pointene',
    'Strikker en målstreg',
    'Blander farver. Det blev brunt',
    'Sætter låg på malingen. Nej, vent',
    'Klipper græsset omkring skatten',
    'Leder efter den, der tog det sidste stykke',
    'Genstarter badeanden',
    'Ruller garnnøglet sammen igen',
    'Læser reglerne højt for fiskene',
    'Pudser isen. Den var glat',
    'Overtaler puderne til at være med',
    'Regner på, hvor langt en hovedpude kan flyve',
    'Flytter en sofa. Den var tung',
    'Tester, om gulvet er lava. Det er det ikke',
    'Skriver ”husk dyner” på en seddel',
    'Rører rundt i det hele',
    'Finder på en undskyldning',
    'Smører lidt mere sjov på',
    'Venter på, at kaffen er færdig',
    'Støvsuger havbunden',
    'Vækker tyngdekraften',
    'Næsten færdig. Nej',
    'Nu! … Det var bare en boble',
  ],
  /** Når bjælken falder tilbage (det gør den et par gange). */
  oops: ['Hov. Nogen trådte på slangen', 'Den tabte jeg. Forfra', 'Torsken bed i ledningen'],
};
