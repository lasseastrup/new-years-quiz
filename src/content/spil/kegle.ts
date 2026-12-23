// KEGLEKAMPEN: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const KEGLE = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Keglekampen! Én skubber kuglen i gang, og makkeren balancerer oven på den og styrer. Ja, oven på den!',
  rule2: 'Skub, når pilen er i det grønne. Den, der styrer, kan hoppe med A. Står der kegler tilbage, får I en reservekugle. Flest væltede kegler vinder!',

  // hvad der er særligt ved hvert sted
  slik: 'Keglekampen i Slikland, to mod to! Banen er af glasur, og keglerne er skumfiduser. De ved godt, hvad der skal ske. Se deres øjne!',
  skov: 'Keglekampen i Skoven, to mod to! Banen er af is, og keglerne er nisser. De har fået risengrød for at stille op.',
  maane: 'Keglekampen på Månen, to mod to! Her er næsten ingen tyngdekraft, så keglerne lander måske først til næste år.',

  // undervejs
  strike1: 'STRIKE! Alle sammen! Det giver fem ekstra!',
  strike2: 'STRIKE! Ikke én blev stående!',
  strike3: 'STRIKE! Sådan! Kongen af kegler!',
  spare: 'Der står nogen tilbage! Sigt med pilen, og skyd reservekuglen af sted!',
  spare1: 'SPARE! De sidste måtte også ned at ligge!',
  spare2: 'SPARE! Tre ekstra for flot oprydning!',
  none1: 'Nul. Kuglen ville hellere ud at gå en tur.',
  none2: 'Nul kegler! De griner ad jer.',
  gutter: 'Rendestenen! Klassiker.',
  perfect: 'Perfekt skub!',
  tower: 'Nu er keglerne gået til cirkus. De står oven på hinanden!',
  giant: 'Hov! Hvem har givet den kegle vokseværk?',
  gold: 'Den i midten er af guld. Den giver fem point!',
  run: 'Keglerne er blevet nervøse. De løber deres vej!',
  bomb: 'En kuglebombe! Det står der altså ikke noget om i bowlingreglerne.',
  big: 'Kæmpekugle! Undskyld, kegler!',
  three: 'Tre kugler på én gang! Er det snyd? Ja. Er det lovligt? Også ja.',
  help_slik: 'Viggo hoppede så hårdt, at keglerne væltede. Det tæller!',
  help_skov: 'Børge ramte keglerne. Det tæller! Reglerne er reglerne.',
  help_maane: 'Strålen løftede keglerne op og tabte dem igen. Det tæller!',
  last: 'Tiden er gået! Men kugler, der ruller, får lov at rulle færdigt.',
  tie: 'Præcis lige! Så får hvert hold én kugle til. Alt eller intet!',
};

/** Det, der kun står på skærmen. */
export const KEGLE_TEKST = {
  push: 'skubber',
  steer: 'styrer',
  press: 'Tryk i det grønne!',
  steerHelp: 'Styr!',
  spareBall: 'RESERVEKUGLE!',
  spareTip: 'Skyd, når pilen peger rigtigt!',
  aims: 'sigter',
  spare: 'SPARE!',
  perfect: 'PERFEKT!',
  weak: 'LIDT SLAPT …',
  strike: 'STRIKE!',
  gutter: 'RENDESTENEN!',
  none: 'NUL!',
  big: 'KÆMPEKUGLE!',
  three: 'TRE KUGLER!',
  bomb: 'KUGLEBOMBE!',
  racks: { tower: 'CIRKUS!', gold: 'GULDKEGLEN: 5 POINT', giant: 'KÆMPEKEGLEN: 5 POINT', run: 'NERVØSE KEGLER', wall: 'MUREN', sway: 'KEGLEDANS' } as Record<string, string>,
};
