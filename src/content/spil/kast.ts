// KASTEKAMPEN: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const KAST = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Kastekampen! Løb rundt, og tryk på A for at kaste. I sigter helt af jer selv. Holder I knappen nede, bliver kastet hårdere.',
  rule2: 'Tryk på B for at rulle væk. Og ruller I lige i det øjeblik, I bliver ramt, så GRIBER I kastet, og så er det de andres tur til at være sure!',

  // hvad der er særligt ved hvert sted
  stue: 'Pudekamp i stuen, to mod to! Pas på tigeren på gulvet. Den er der altid nogen, der falder over. Hvert eneste år!',
  hav: 'Vandballoner på stranden, to mod to! De sprøjter til alle sider, så det er ikke nok kun NÆSTEN at være væk.',
  skov: 'Sneboldkamp i skoven, to mod to! Bliver du ramt, bliver du til en snemand, og så skal din makker befri dig. Er I begge snemænd, koster det dyrt!',

  // undervejs
  first: 'Første træffer! Den kunne mærkes helt herind.',
  hit1: 'Lige i kasketten!',
  hit2: 'Avs! Den sad!',
  hit3: 'Det bliver man vågen af!',
  hit4: 'Sådan én får man ikke i julegave.',
  both: 'Begge to på gulvet! Det giver et ekstra point!',
  catch1: 'Grebet! Nu bliver nogen nervøse.',
  catch2: 'Sikke en gribning! Tænk, hvis du også kunne gribe opvasken.',
  tiger1: 'Der røg den første over tigeren! Samme procedure som sidste år.',
  tiger2: 'Tigeren igen! Samme procedure som HVERT år.',
  tiger3: 'Den tiger har været død i hundrede år, og den vinder stadig.',
  vac1: 'Hov! Hvem har tændt robotstøvsugeren?',
  vac2: 'Det er min fætter Finn. Han er den eneste i familien, der laver noget.',
  vac3: 'Svup! Så blev der støvsuget. Også bag ørerne.',
  paw1: 'Splat! Flad som en pandekage.',
  paw2: 'Misser ét, familien nul.',
  arm: 'Birthe vil bare gerne lege. Hun har otte arme og ingen fornemmelse for sin egen styrke.',
  gull: 'Mågen har stjålet en kæmpeballon! Den følger efter én af jer. Løb hen til de andre!',
  gull2: 'Mågen er tilbage! Og den har noget med til jer.',
  gull3: 'Bombe fra oven! Den ramte plet. Eller måge-klat.',
  wet1: 'Så er der vasket hår!',
  wet2: 'Våd helt ind til underbukserne!',
  wet3: 'Det var ikke engang et bad. Det var to.',
  crab1: 'Av! Krabben hedder Klaus, og han hilser på alle. Med kloen.',
  crab2: 'Klaus igen! Det er altså hans strand.',
  castle: 'Dér røg slottet. Det tog tre timer at bygge!',
  frozen1: 'En snemand! Så hjælp dog, makker!',
  frozen2: 'Endnu en snemand. Der mangler bare en gulerod.',
  thaw: 'Fri igen! Godt med sådan en makker.',
  wipe: 'Begge to er snemænd! Det giver tre point til de andre.',
  roll: 'Kæmpesnebold! Løb! LØB!',
  rolled: 'Den tog dem med! De ligner rosiner i en bolle.',
  tree: 'Sikke et læs! Stå aldrig under et grantræ i en sneboldkamp.',

  // de sidste femten sekunder
  giants: 'Femten sekunder tilbage! Og nu er ALTING kæmpestort!',
};

/** Det, der popper op på skærmen. */
export const KAST_TEKST = {
  mega: { stue: 'KÆMPEPUDE!', hav: 'KÆMPEBALLON!', skov: 'KÆMPESNEBOLD!' },
  triple: 'TRE PÅ ÉN GANG!',
  shoes: { stue: 'HURTIGE SOKKER!', hav: 'SVØMMEFØDDER!', skov: 'SNEKÆDER!' },
  /** De sidste sekunder: alt, hvad der bliver kastet, er kæmpestort. */
  giants: { stue: 'KÆMPEPUDER TIL ALLE!', hav: 'KÆMPEBALLONER TIL ALLE!', skov: 'KÆMPESNEBOLDE TIL ALLE!' },
  giantsUnder: 'De sidste 15 sekunder',
  both: 'BEGGE TO!',
  wipe: 'BEGGE ER SNEMÆND!',
  vac: 'STØVSUGER! 🧹',
  gull: 'MÅGEN KOMMER! 🐦',
  roll: 'LAVINE! ☃️',
  bang: ['POF!', 'BONK!', 'DUNK!', 'DASK!', 'KLASK!'],
  splash: ['PLASK!', 'SPLASJ!', 'PJASK!'],
  catch: 'GREBET!',
  trip: 'UPS!',
  free: 'FRI!',
  frozen: 'SNEMAND!',
  /** Til den, der lige er blevet en snemand. */
  shake: 'RYST DIG FRI!',
  back: 'RETUR!',
  pinch: 'AV!',
  suck: 'SVUP!',
};
