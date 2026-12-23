// HURLUMHEJ: lynspil på få sekunder. Ret frit, og kør `npm run voice` bagefter
// (det er Kurts replikker og det, der står efter `sig`, der bliver læst op).

export const HURLUM = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Hurlumhej! En hel masse bittesmå spil lige efter hinanden. Hvert spil varer kun fem sekunder!',
  rule2: 'Læs ordet på skærmen, og gør det! I bruger kun pinden og A. Resten må I selv regne ud.',
  rule3: 'Hver gang én af jer klarer det, får holdet et point. Og det går hurtigere og hurtigere!',

  // hvad der er særligt ved hvert felt
  row1: 'Hurlumhej én mod én. Læs, tænk, tryk! I den rækkefølge.',
  row2: 'Hurlumhej to mod to! Klarer I det begge to, får I et ekstra point.',
  row3: 'Hurlumhej i højt tempo! Nogle runder tæller dobbelt. Og læs nu rigtigt: Der er forskel på tryk og tryk ikke!',
  row4: 'Det vildeste hurlumhej! Og til sidst holder jeg nytårstale. Hør godt efter: I skal kun gøre det, når Kurt siger det!',

  // undervejs
  faster1: 'Hurtigere!',
  faster2: 'Endnu hurtigere!',
  double: 'Dobbelt op!',
  allGood: 'Alle klarede den! Hvem havde troet det?',
  allBad: 'Ingen klarede den! Flot. Jeg er imponeret.',
  dont1: 'Kom nu. Bare et lille tryk.',
  dont2: 'Jeg siger det ikke til nogen.',
  boom: 'Jeg sagde jo, I ikke skulle trykke!',

  // bossen: Kurts nytårstale
  speech: 'Kære danskere. Nu skal I høre efter! Når Kurt siger det, så gør I det. Og kun, når Kurt siger det!',
  up: 'Kurt siger: Op!',
  down: 'Kurt siger: Ned!',
  left: 'Kurt siger: Venstre!',
  right: 'Kurt siger: Højre!',
  trapUp: 'Op!',
  trapDown: 'Ned!',
  trapLeft: 'Venstre!',
  trapRight: 'Højre!',
  gotcha: 'Aha! Kurt sagde ikke noget!',
  thanks: 'Tak for i aften. Og godt nytår! Næsten.',
};

/** Ordet, der braser ind, en lille hjælp under det, og det, Kurt siger højt. */
export const LYNSPIL: Record<string, { ord: string; hjaelp: string; ikon: string; sig: string }> = {
  hop: { ord: 'HOP!', hjaelp: 'A, præcis når klokken slår 12', ikon: '🕛', sig: 'Hop, når klokken slår tolv!' },
  duk: { ord: 'DUK DIG!', hjaelp: 'A, når proppen kommer', ikon: '🍾', sig: 'Duk dig!' },
  pust: { ord: 'PUST!', hjaelp: 'Tryk A igen og igen', ikon: '🎂', sig: 'Pust lysene ud!' },
  trykikke: { ord: 'TRYK IKKE!', hjaelp: '', ikon: '🔴', sig: 'Tryk ikke på knappen!' },
  tryk: { ord: 'TRYK!', hjaelp: '', ikon: '🔴', sig: 'Tryk på knappen!' },
  tael: { ord: 'TÆL!', hjaelp: 'Vælg med pinden', ikon: '🔢', sig: 'Tæl dem!' },
  grib: { ord: 'GRIB!', hjaelp: 'Løb med pinden', ikon: '🍰', sig: 'Grib kagen!' },
  spis: { ord: 'SPIS!', hjaelp: 'Venstre, højre, venstre, højre', ikon: '😋', sig: 'Spis kransekagen!' },
  efterlign: { ord: 'GØR SOM KURT!', hjaelp: 'Samme vej som pilen', ikon: '🤖', sig: 'Gør som mig!' },
  modsat: { ord: 'GØR DET MODSATTE!', hjaelp: 'Modsat pilen!', ikon: '🙃', sig: 'Gør det modsatte!' },
  find: { ord: 'FIND KURT!', hjaelp: 'Hold øje med bægeret', ikon: '🥤', sig: 'Find mig!' },
  skaenk: { ord: 'SKÆNK!', hjaelp: 'Hold A – slip i det grønne', ikon: '🥂', sig: 'Skænk op – og stop i det grønne!' },
  balancer: { ord: 'BALANCÉR!', hjaelp: 'Venstre og højre', ikon: '🎁', sig: 'Hold balancen!' },
  loeb: { ord: 'LØB!', hjaelp: 'Tryk A igen og igen', ikon: '🏃', sig: 'Løb!' },
  stille: { ord: 'LIST!', hjaelp: 'Hold A – men stå stille, når Kurt kigger', ikon: '👁️', sig: 'List, når jeg ikke kigger!' },
  hamr: { ord: 'HAMR!', hjaelp: 'A, når den er øverst', ikon: '🔨', sig: 'Hamr til den!' },
};

/** Det, Kurts skærm prøver at lokke med, når man ikke må trykke. */
export const LOKKE = ['Ikke?', 'Er du sikker?', 'Bare ét tryk?', 'Ingen ser det', 'Den er SÅ rød', 'Kom nuuu'];
export const TALE_TITEL = 'KURTS NYTÅRSTALE';
