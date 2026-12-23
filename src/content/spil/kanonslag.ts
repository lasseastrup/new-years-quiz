// KANONSLAG: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const KANON = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Kanonslag! Tryk på A for at lægge et kanonslag, og løb! Ilden flyver ud til alle fire sider.',
  rule2: 'Spræng gaverne, for der gemmer sig gode ting i dem. Og spræng de andre! Hver gang de ryger i luften, får I et point.',
  rule3: 'Kransekagerne kan ikke sprænges. De er fra 2023, så de er lige så hårde som sten.',

  // hvad der er særligt ved hvert felt
  row1: 'Kanonslag én mod én. Husk nu: Først lægger man det, og så LØBER man. Ikke omvendt.',
  row2: 'Kanonslag to mod to, med ekstra krudt! Nu er der også støvler, skjolde og … hikke i gaverne.',
  row3: 'Nu med KÆMPEKANONSLAG! Når det lander, skal I gemme jer bag en kransekage. Og det skal gå hurtigt!',
  row4: 'Det store nytårskaos! Kæmpekanonslag, og så flyver jeg selv forbi og smider lidt ekstra. Undskyld på forhånd!',

  // undervejs
  hit1: 'BUM! Lige i numsen!',
  hit2: 'Op i luften med dig!',
  hit3: 'Kabuuum! Det kunne mærkes helt herind.',
  hit4: 'Husk beskyttelsesbrillerne! Nej, ikke på hunden.',
  two: 'To på én gang!',
  self1: 'Du sprængte dig selv i luften! Det er faktisk det eneste, man ikke må.',
  self2: 'Hov! Det var dit eget kanonslag. Point til de andre!',
  mate: 'Av! Det var jo din egen makker!',
  hiccup: 'Åh nej, hikke! Nu taber du et kanonslag, hver gang du hikker.',
  mega: 'Kæmpekrudt! Det næste når helt ud til kanten!',
  giant: 'KÆMPEKANONSLAG! Gem jer bag en kransekage!',
  giantAll: 'Alle nåede i skjul! Det var næsten lidt skuffende.',
  giantHit: 'Det var ikke bag en kransekage!',
  kurt1: 'Pas på hovedet! Nytårsbomber fra luften!',
  kurt2: 'Hov, jeg tabte lige et par stykker!',
};

/** Det, der popper op, når man samler noget op. */
export const KANON_BOX = {
  fire: 'LÆNGERE FLAMMER!',
  more: 'ET KANONSLAG MERE!',
  shoe: 'HURTIGE STØVLER!',
  kick: 'SPARK TIL DEM!',
  shield: 'SKJOLD!',
  mega: 'KÆMPEKRUDT!',
  hiccup: 'HIK!',
};
