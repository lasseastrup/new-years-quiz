// KEGLEKAMPEN: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const KEGLE = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Keglekampen! Alle bowler på én gang. I har hver jeres bane og hver jeres kugle, og I kører selv med. Ja, oven på den!',
  rule2: 'Hold A nede, og slip, når måleren er i det grønne. Styr med pinden, og hop med A. Holdets kegler bliver lagt sammen, og to strikes lige efter hinanden giver fem ekstra!',

  // hvad der er særligt ved hvert sted
  slik: 'Keglekampen i Slikland, to mod to! Banen er af glasur, og keglerne er skumfiduser. De ved godt, hvad der skal ske. Se deres øjne!',
  skov: 'Keglekampen i Skoven, to mod to! Banen er af is, og keglerne er pingviner i kjole og hvidt. De tror, de skal til nytårsfest!',
  maane: 'Keglekampen på Månen, to mod to! Her er næsten ingen tyngdekraft, så keglerne lander måske først til næste år.',

  // undervejs
  strike1: 'STRIKE! Alle sammen! Det giver fem ekstra!',
  strike2: 'STRIKE! Ikke én blev stående!',
  strike3: 'STRIKE! Sådan! Kongen af kegler!',
  double1: 'DOBBELT STRIKE! I må være i familie! Fem ekstra!',
  double2: 'To strikes lige efter hinanden! Det er dobbelt op, og det giver fem ekstra!',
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
  tie: 'Præcis lige! Så får I én kugle til hver. Alt eller intet!',
};

/** Det, der kun står på skærmen. (\u00AD i et ord: her må det deles, når billedet er smalt.) */
export const KEGLE_TEKST = {
  /** Foran står den knap, man skal trykke på. */
  hold: 'Hold nede!',
  slip: 'Slip i det grønne!',
  /** Efter den står knappen. */
  steer: 'Styr med pinden, og hop med',
  spareBall: 'RESERVE\u00ADKUGLE!',
  spareTip: 'Skyd, når pilen peger rigtigt!',
  spare: 'SPARE!',
  /** På den andens billede, når ens makker lige har lavet en strike. */
  lamp: 'Strike nu: 5 ekstra!',
  double: 'DOBBELT STRIKE!',
  doubleSmall: '+5 ekstra',
  perfect: 'PERFEKT!',
  weak: 'LIDT SLAPT …',
  strike: 'STRIKE!',
  gutter: 'RENDE\u00ADSTENEN!',
  none: 'NUL!',
  big: 'KÆMPE\u00ADKUGLE!',
  three: 'TRE KUGLER!',
  bomb: 'KUGLE\u00ADBOMBE!',
  racks: { tower: 'CIRKUS!', gold: 'GULD\u00ADKEGLEN: 5 POINT', giant: 'KÆMPE\u00ADKEGLEN: 5 POINT', run: 'NERVØSE KEGLER', wall: 'MUREN', sway: 'KEGLE\u00ADDANS' } as Record<string, string>,
};
