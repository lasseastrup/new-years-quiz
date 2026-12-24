// LYNDUELLEN: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const DUEL = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Lynduellen! To træder frem. Når der står NU på skiltet, gælder det om at trykke først. Kun NU. Ikke NUDEL. Ikke NUMSE.',
  rule2: 'Makkerne må gerne drille med A imens. Og flyver der noget mod din makker, så tryk, når ringen bliver grøn, og kast dig ind foran!',

  // hvad der er særligt ved hvert sted
  stue: 'Duel i stuen, to mod to! Det er snart midnat, og byen er ikke stor nok til begge hold. Taberen får en lagkage i hovedet.',
  hav: 'Duel på planken, to mod to! Taberen får en torsk i hovedet. Torsken er mindst lige så ked af det.',
  maane: 'Duel på Månen, to mod to! I skyder med svuppere, og taberen svæver en tur rundt om Månen. Husk at vinke!',

  // runderne
  nu: 'Vent på NU. Alt andet er fup.',
  pil: 'Skub pinden den vej, pilen peger. Men er pilen rød, skal I den MODSATTE vej!',
  alle: 'Alle mand frem! Begge på holdet skal trykke, og det er den langsomste, der tæller.',
  moerke: 'Nu slukker jeg lyset. Tryk, når I tror, der er gået præcis fem sekunder!',
  musik: 'Dans! Og når musikken stopper, trykker I!',
  hoens: 'Tæl hønsene! Tryk ved høne nummer fem. Ænder tæller ikke. Det har de aldrig gjort.',

  // her prøver Kurt at narre dem til at trykke for tidligt
  fup1: 'Nu … skal I altså ikke trykke endnu.',
  fup2: 'Nu … blev jeg pludselig sulten.',
  fup3: 'Tryk! … ikke endnu.',
  fup4: 'Nu begynder det. Om lidt.',
  fup5: 'Er I klar? Er I HELT klar? Er I helt, helt, HELT klar?',
  fup6: 'Nudler! Undskyld. Det ord popper bare op.',

  // undervejs
  early1: 'Tyvstart! Så får man den selv i hovedet.',
  early2: 'Der stod altså ikke NU. Der stod noget HELT andet.',
  early3: 'For tidligt! Fingeren var hurtigere end hovedet.',
  early4: 'Tyvstart! Tålmodighed er en dyd. Det er lagkage også.',
  both: 'Begge hold tyvstarter! Den slags lønner sig aldrig.',
  wrong: 'Forkert vej! Det var den ANDEN vej.',
  save1: 'REDDET! Sikke en makker!',
  save2: 'Sikke et spring! Direkte ud af en actionfilm!',
  save3: 'Reddet! DET er ægte venskab.',
  dive1: 'For tidligt! Men det var et meget flot mavepladask.',
  dive2: 'Lidt for sent! Tanken var god nok.',
  tie: 'Præcis samtidig! Så får alle sammen én.',
  slow: 'Hallo? Er der nogen hjemme? Så prøver vi igen.',
  close: 'Så tæt på! Der manglede kun et øjenblink.',
  fast: 'Hurtigere end lynet! Er der batterier i?',
  dark1: 'Næsten præcis fem sekunder! Har du slugt et ur?',
  dark2: 'Fem sekunder, sagde jeg. Ikke fem minutter.',
  last: 'Kampbold! Så finder vi de STORE frem.',
  stue_op: 'Rolig! Det var bare Misser.',
  hav_op: 'Rolig! Det var bare Birthe.',
  maane_op: 'Rolig! Det var bare ham i den flyvende tallerken.',
  round: 'En hel omgang rundt om Månen! Velkommen hjem.',
  wet: 'Plask! Og fisken blev siddende.',
};

/** Det, der kun står på skærmen (og på skiltet). */
export const DUEL_TEKST = {
  now: 'NU!',
  /** Skiltet narrer: ord, der ligner NU. */
  fake: ['NØ!', 'NUDEL!', 'NUMSE!', 'NUL!', 'NORGE!', 'NISSE!', 'NÆH!', 'NÆSTEN!', 'NYSER!', 'NEJ!', 'NUTTET!', 'NUGGET!', 'NÅ?', 'UN!'],
  wait: ['VENT …', 'ROLIG …', 'KLAR …', 'SNART …', 'ØJEBLIK …'],
  /** Det, makkerne råber, når de driller med A. */
  heckle: ['NU!', 'BØH!', 'TRYK!', 'SE DER!', 'NUMSE!', 'PRUT!', 'BANG!', 'NU-HU!', 'VENT!', 'HVAD ER DET?', 'SLANGE!'],
  /** … i mørke og i hønsegården råber de tal. */
  numbers: ['TO!', 'FIRE …', 'NI!', 'SYV!', 'ÉN …', 'HUNDREDE!', 'SEKS!', 'TRE …'],
  /** Beskeder, der pludselig popper op på skærmen, mens de venter. */
  mail: [
    ['👵', 'Mormor', 'Er I klar til kransekagen?'],
    ['📦', 'Pakkeposten', 'Vi har stillet din pakke op på taget.'],
    ['🦷', 'Tandlægen', 'Vi ses i januar!'],
    ['🐶', 'Naboens hund', 'Vov. Vov vov. Vov!'],
    ['🎅', 'Julemanden', 'Glemte jeg min hue hos jer?'],
  ] as [string, string, string][],
  rounds: {
    nu: { name: 'HURTIGST!', help: 'Tryk, når der står NU!' },
    pil: { name: 'DEN RIGTIGE VEJ', help: 'Grøn pil: samme vej · Rød pil: MODSAT vej' },
    alle: { name: 'ALLE MAND!', help: 'Begge på holdet skal trykke ved NU!' },
    moerke: { name: 'I MØRKE', help: 'Tryk efter præcis 5 sekunder' },
    musik: { name: 'DANS!', help: 'Tryk, når musikken stopper' },
    hoens: { name: 'HØNSEGÅRDEN', help: 'Tryk ved høne nummer 5' },
  },
  round: 'RUNDE',
  first: 'Først til',
  against: 'mod',
  opposite: 'MODSAT!',
  seconds: '5 SEK.',
  early: 'TYVSTART!',
  wrong: 'FORKERT VEJ!',
  tie: 'LIGE!',
  slow: 'HALLO?',
  save: 'REDDET!',
  tooSoon: 'FOR TIDLIGT!',
  tooLate: 'FOR SENT!',
  rescue: 'RED',
  none: 'Ingen redninger tilbage',
  tease: 'driller',
  last: 'KAMPBOLD!',
  bang: { stue: ['SPLAT!', 'KLASK!', 'FLØDESKUM!', 'BASK!'], hav: ['TORSK!', 'KLASK!', 'SMASK!', 'FISK!'], maane: ['SVUP!', 'PLOP!', 'FARVEL!', 'SVUUUP!'] },
  bonus: 'tillæg',
};
