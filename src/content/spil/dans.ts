// DISKODYSTEN: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const DANS = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Diskodysten! Pilene kommer rullende i takt til musikken. Lige når en pil rammer ringen, skal I trykke samme vej!',
  rule2: 'Brug pinden, krydset eller de fire knapper. Venstre er venstre, og op er op. Så langt er det ret nemt.',
  rule3: 'Rammer I mange i træk, bliver pointene ganget op. Og ja: Det er jeres egen figur, der danser!',

  // hvad der er særligt ved hvert felt
  row1: 'Dans én mod én. Stille og roligt. Vi varmer lige hofterne op.',
  row2: 'Dans to mod to! Rammer I to begge perfekt på samme tid, er I synkrone, og det giver ekstra point.',
  row3: 'Dans med sabotage! Ram guldpilene, så går der kludder i de andres dansegulv.',
  row4: 'Nu er det mig, der styrer musikken, og jeg skruer op! Og husk: Rør ikke ved noderne med mit ansigt på!',

  // undervejs
  speed1: 'Jeg skruer lige lidt op!',
  speed2: 'Endnu hurtigere!',
  speed3: 'Nu er vi helt oppe på fuld skrue!',
  kurtHit1: 'Av! Ikke ansigtet!',
  kurtHit2: 'Hov! Jeg sagde jo, I ikke måtte røre!',
  fire: 'Der er ild i dansegulvet!',
  sync: 'Helt synkront! Har I øvet jer?',
  combo: 'Hold da op, sikke nogle hofter!',
  miss: 'Bare lad, som om det var med vilje.',
  fog: 'Røg på dansegulvet!',
  wave: 'Nu bølger gulvet!',
  roll: 'En tur i tørretumbleren!',
  mini: 'Bittesmå pile! Find brillerne frem!',
};

/** Dommene, og det, der popper op, når man saboterer. */
export const DANS_ORD = {
  perfekt: 'PERFEKT!',
  godt: 'GODT!',
  ok: 'OK',
  forbi: 'FORBI',
  av: 'AV!',
  sync: 'SYNKRON!',
  fog: 'RØG!',
  wave: 'BØLGER!',
  roll: 'TØRRETUMBLER!',
  mini: 'BITTESMÅ PILE!',
};
