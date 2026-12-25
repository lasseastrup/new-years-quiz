// FARVEKAMPEN: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const FARVE = {
  // forklaringen, første gang spillet dukker op
  rule1: 'Farvekampen! Alt, hvad I løber på, bliver malet i jeres farve. Det hold, der har malet mest, når tiden er gået, vinder.',
  rule2: 'Tryk på A for at kaste maling, og hold den nede for en ordentlig klat. I løber hurtigt på jeres egen farve og meget langsomt på de andres!',

  // hvad der er særligt ved hvert sted
  hav: 'Farvekampen på stranden, to mod to! Mal lærredet, men skynd jer. Havet kan ikke lide moderne kunst, og bølgerne vasker det hele af.',
  slik: 'Farvekampen i Slikland, to mod to! I skal glasere verdens største småkage. Og pas på dejrullen. Den tager ingen hensyn!',
  maane: 'Farvekampen på Månen, to mod to! Malingen lyser i mørke. Og med B ruller I ikke, I HOPPER. Når I lander, sprøjter det til alle sider!',

  // undervejs
  ball1: 'Der kom en bold! Løb ind i den, så ruller den rundt og maler i JERES farve.',
  ball2: 'Den bold maler bedre end jer. Ingen fornærmelse.',
  wave1: 'Bølgen kommer! Væk fra vandet!',
  wave2: 'Havet har skiftet mening om jeres maleri.',
  pin1: 'Dejrullen! Løb, eller bliv til småkager!',
  pin2: 'Dejrullen igen! Den kører efter opskriften.',
  flat: 'Flad som en vaffel. Det klæder jer faktisk.',
  meteor1: 'Meteorregn! Universet har også nogle idéer til maleriet.',
  meteor2: 'Flere meteorer! Den her gang har jeg ikke bestilt dem.',
  ink: 'Birthe har spildt blæk ud over det hele! Hun undskylder. Otte gange.',
  viggo: 'Viggo landede midt i glasuren. Nu har han sukker på numsen.',
  beam: 'Strålen har byttet om på farverne! Hvad der var jeres, er nu de andres!',
  hit1: 'Lige i jakken! Den skal på tres grader.',
  hit2: 'Flot! Nu matcher I gulvet.',
  hit3: 'Det går af i vask. Det sagde jeg også sidste gang.',
  hidden: 'Nu skjuler jeg procenterne. Jeg har læst, at det hedder spænding.',

  // kunstkritikeren
  stop: 'Penslerne ned! Lad os se på kunstværket.',
  art1: 'Hm. Ja. Et meget modent værk. Af nogen, der meget tydeligt ikke er modne.',
  art2: 'Jeg ser en storm. Jeg ser en hest. Og jeg ser en plet, hvor nogen faldt.',
  art3: 'Smukt! Jeg har fået det vurderet til femogtredive kroner. Med ramme.',
  art4: 'Præcis sådan ser der ud inde i mit hoved.',
};

/** Det, der kun står på skærmen. */
export const FARVE_TEKST = {
  mega: 'MALERBOMBE!',
  wide: 'KÆMPERULLE!',
  shoes: 'TURBO!',
  splat: ['KLASK!', 'SPLAT!', 'PLET!', 'SVUP!'],
  ball: 'KÆMPEBOLD!',
  wave: 'BØLGE! 🌊',
  pin: 'DEJRULLE! 🥖',
  meteor: 'METEORREGN! ☄️',
  swap: 'FARVEBYT!',
  hidden: 'Hvem fører? 🙈',
  /** Messingskiltet på rammen: tilfældig titel og vurdering. */
  titler: ['Kaos i to farver', 'Uden titel (med fodspor)', 'Mor, se, hvad vi lavede', 'Solnedgang set af en våd hund', 'Havregrød i modvind', 'Portræt af en mand, der løb', 'Nytårsaften, kl. sent', 'Rodeværelset, sommer', 'Tante Oda på knallert', 'Efter opvasken', 'Det var ikke mig'],
  priser: ['Vurderet til 35 kr.', 'Vurderet til 12 kr. og en bolle', 'Uvurderligt (altså 0 kr.)', 'Byttes for en brugt cykel', 'Vurderet til 4 mio. Nej, 40 kr.', 'Kan ikke gives væk'],
};
