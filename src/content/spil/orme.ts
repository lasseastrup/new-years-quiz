// ORMEFESTEN: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const ORME = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Ormefesten! I er landet i en kæmpe lagkage, og I er sultne. Styr jeres orm med pinden, og spis alt det slik, I kan!',
  rule2: 'Pas på: Kører dit hoved ind i en af de andre orme, så siger det POP, og så er du slik.',
  rule3: 'Det hold, der har de længste orme til sidst, vinder. Hold A nede for at suse, men det koster lidt af halen!',

  // hvad der er særligt ved hvert felt
  row1: 'Orm mod orm i en lagkage. Den længste vinder!',
  row2: 'Ormefest to mod to! Din makker kan du kravle lige igennem. De andre … knap så meget. Og hold øje med chili og sakse!',
  row3: 'Ormefest med gaffel! Der er nogen, der gerne vil smage på kagen. Øh … det er mig.',
  row4: 'Nu kommer Kurt-ormen! Han er stor, han er sulten, og han er lavet af metal. Kan I få ham til at sige pop?',

  // undervejs
  pop1: 'Pop! Så blev det til slik.',
  pop2: 'Av! Lige ind i siden!',
  pop3: 'Orm til salg! Kun brugt én gang.',
  popBig: 'Kæmpe-pop! Det regner med slik!',
  chili: 'Chili! Nu går det stærkt!',
  cut: 'Klip! Der røg halen!',
  fork1: 'Undskyld, må jeg lige smage?',
  fork2: 'Bare én mundfuld til!',
  forkHit: 'Hov! Der var en orm i min kage.',
  boll: 'En flødebolle! Først til mølle!',
  kurtPop: 'Åh nej! Kurt-ormen er gået i stykker! Skynd jer at spise ham!',
  long: 'Hold da op, sikke en lang orm!',
};

/** Det, der popper op, når man spiser noget særligt. */
export const ORME_BOX = {
  chili: 'CHILI!',
  magnet: 'SLIK-MAGNET!',
  saks: 'SAKS!',
  ghost: 'SPØGELSE!',
  boll: 'FLØDEBOLLE!',
};
