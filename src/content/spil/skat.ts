// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: Kurts replikker (SKAT) og det, der står på skærmen (SKAT_TEKST).
//  Ret frit, og kør `npm run voice` bagefter, så Kurt også SIGER det nye.
// ─────────────────────────────────────────────────────────────────────────────

export const SKAT = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Skattejagt! Find skatten, grav den op, og bær den hjem i teltet. To om at bære er dobbelt så hurtigt!',
  rule2: 'Detektoren gløder, når I er tæt på. Hamr på A for at grave, og kast skatten til makkeren med B.',
  rule3: 'Og de andre? Dem må man gerne tackle. Kærligt!',

  // hvad der er særligt ved hvert sted
  maane: 'Skattejagt på Månen, to mod to! Her hopper man højt, og nogen har gravet skatte ned. Jeg siger ikke hvem.',
  skov: 'Skattejagt i Skoven, to mod to! Børge vil gerne være med. Han kaster efter dem, der bærer.',
  stue: 'Skattejagt i Stuen, to mod to! Skattene ligger i julepapiret. Og sch! Katten sover. Gå på tæer!',

  // graveriet
  dig1: 'Det bipper! Grav, grav, grav!',
  dig2: 'Der er noget dernede! Hamr løs!',
  up1: 'En skat! Hjem med den, før de andre opdager det!',
  up2: 'Guld! Jeg tror, det er mormors. Skynd jer!',
  up3: 'Der var den! Tunge ting skal man være to om.',
  hint: 'Skal jeg hjælpe lidt? Se efter lyset. Jeg har ikke sagt noget.',
  lost: 'Ville ingen have den? Så tager jorden den tilbage.',
  lost2: 'Ville ingen have den? Så pakker jeg den ind igen.',

  // at bære og kaste
  pair: 'Sådan! To om at bære. Det ligner en flyttedag, bare hurtigere!',
  pass1: 'Sikke en aflevering! Den skat fløj på første klasse.',
  pass2: 'Grebet! Det kalder jeg samarbejde.',
  cut: 'Snuppet lige ud af luften! Det var frækt. Jeg kan lide det.',
  far: 'Direkte hjem i lejren! Posten kunne lære noget.',

  // tacklinger
  steal1: 'Tyveri! Eller … det hedder vist en tackling.',
  steal2: 'Av! Den skat skiftede lige ejer.',
  steal3: 'Kisten er løs! Hvem er hurtigst?',
  ole: 'Forbi! Man kan ikke tackle luft. Jeg har prøvet.',

  // hjemme i lejren
  home1: 'Hjemme! Hør, hvor det klirrer!',
  home2: 'Endnu en skat! Husk, at man skal betale skat af skatten.',
  home3: 'Den er i hus! Altså … i telt.',
  home4: 'Guld i bunken! Jeg har talt det. To gange.',
  match: 'Én skat mere, så er det afgjort! Stop dem!',

  // de mærkelige kister
  legs: 'Den skat har ben! Fang den! Den tæller dobbelt!',
  legs2: 'Fanget! Hold godt fast. Den er kilden.',
  legs3: 'Den løber stadig! Den går vist til atletik.',
  jack: 'Bøh! Og nej, den ligner mig ikke. Slet ikke!',

  // dem, der bor der
  zorp1: 'Zorp vil også have en skat! Løb ud af ringen!',
  zorp2: 'Han tog dem med! Styr med pinden deroppe!',
  troll1: 'Børge har lavet en snebold til jer. Løb ud af ringen!',
  troll2: 'En snemand! Med ben! Man kan hoppe, hvis man vil.',
  cat1: 'Sch! Hun vågner! Gå på tæer!',
  cat2: 'Klask! Misser troede, det var garn.',
  cat3: 'Hun slog til skatten! Alt, der ligger på gulvet, er hendes.',
  train: 'Toget standser ikke for nogen. Det har en køreplan.',

  // slutningen
  gold1: 'Se op! Der kommer noget stort. Virkelig stort!',
  gold2: 'Kæmpeskatten! Den tæller dobbelt, og I skal være to om den!',
  gold3: 'De fik kæmpeskatten! Jeg er rørt. Der drypper olie.',
  last: 'Tiden er gået! Men den, der bærer, må gerne bære færdig!',
  tie: 'Helt lige! Den næste skat afgør det hele!',
};

/** Det, der kun står på skærmen. */
export const SKAT_TEKST = {
  /** Målerens fire ord. */
  heat: ['KOLD', 'LUN', 'VARM', 'BRÆNDER!'],
  find: 'FIND SKATTEN!',
  dig: 'GRAV!',
  digMore: 'HAMR LØS!',
  tackle: 'TACKL!',
  pass: 'KAST TIL MAKKER',
  runHome: 'LØB HJEM!',
  help: 'TAG FAT HOS MAKKEREN!',
  catch: 'FANG DEN!',
  loose: 'SNUP DEN!',
  grab: 'GRIB!',
  two: 'I SKAL VÆRE TO!',
  steer: 'STYR MED PINDEN!',
  run: 'LØB UD AF RINGEN!',
  shake: 'RYST SNEEN AF!',
  tiptoe: 'GÅ PÅ TÆER …',
  hush: 'SCH!',

  /** De store ord midt på skærmen. */
  legs: 'DEN HAR BEN!',
  legsSub: 'Fang den: 2 skatte',
  jack: 'BØH!',
  gold: 'KÆMPESKATTEN!',
  goldSub: '2 skatte – og I skal være to',
  last: 'SIDSTE ANGREB!',
  tie: 'LIGE! ⚔️',
  tieSub: 'Næste skat vinder',
  zorp: 'LYSSTRÅLE! 🛸',
  troll: 'KÆMPESNEBOLD! ☃️',
  cat: 'KATTEN VÅGNER! 🐾',

  /** Små ord, der popper op. */
  ole: 'OLÉ!',
  got: 'GREBET!',
  cut: 'SNUPPET!',
  calm: 'HELLE!',
  hit: 'AV!',
};
