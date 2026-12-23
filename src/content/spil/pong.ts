// PONG-KRIGEN: Kurts replikker og reglerne. Ret frit, og kør `npm run voice` bagefter.

export const PONG = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Pong-krigen! Verdens første computerspil, men nu med jer i. Skyd bolden i mål hos de andre!',
  rule2: 'Løb op og ned med pinden. Trykker du på A, lige når bolden rammer, så smasher du!',
  rule3: 'Den, der har lavet flest mål, når tiden er gået, vinder!',

  // hvad der er særligt ved hvert felt (sagt, når spillet er blevet forklaret før)
  row1: 'Pong én mod én. Bare en bold, to brædder og en masse ære.',
  row2: 'Pong to mod to! Den ene passer målet, den anden spiller foran. Og jeg … jeg går bare en lille tur i midten.',
  row3: 'Boldstorm! Der kommer flere og flere bolde. Guldbolden giver tre mål. Held og lykke!',
  row4: 'Vanvids-pong! Bolden kan flyve ud foroven og komme ind forneden. Og skyd på kasserne: Der er kræfter i dem!',

  // undervejs
  goal1: 'Mååål!',
  goal2: 'Den sad!',
  goal3: 'Lige i kassen!',
  goal4: 'Åh! Den så målmanden vist aldrig!',
  goldGoal: 'Guldbold! Tre mål på én gang!',
  smash: 'Sikke et smash!',
  rally: 'Hold da op, en lang duel! Bolden er ved at blive svimmel.',
  kurtHit1: 'Av! Mit hoved er ikke en bold!',
  kurtHit2: 'Hov! Jeg går jo bare en tur!',
  kurtHit3: 'Hallo! Jeg har lige fået ny lak!',
  storm: 'Endnu en bold! Jeg har købt alt for mange.',
  big: 'Kæmpebræt!',
  wall: 'En mur! Nu kan der ikke komme noget forbi.',
  triple: 'Nu er der tre af dem!',
  ice: 'Frosset fast! Hold på varmen!',
  curl: 'Skrue! Nu ved bolden heller ikke selv, hvor den skal hen.',
};

/** Navnene, der popper op, når bolden rammer en kasse. */
export const PONG_BOX = {
  big: 'KÆMPEBRÆT!',
  wall: 'MUR!',
  triple: 'TRE BOLDE!',
  ice: 'FROSSET!',
  curl: 'SKRUEBOLD!',
};
