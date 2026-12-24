// ─────────────────────────────────────────────────────────────────────────────
//  DEN TREDJE DIMENSION – det øjeblik, hvor showet bliver til 3D.
//
//  Teksterne i DYBDE bliver sagt af Kurt. Retter du en af dem, skal lyden laves
//  igen (se README). DYBDE_TEKST står på skærmen og kan frit rettes.
//  (Kun ren tekst her: filen læses også af scripts/make-voice.mjs.)
// ─────────────────────────────────────────────────────────────────────────────

export const DYBDE = {
  // ── Alt er fladt ──
  flad1: 'Det her er 2D. Alt er helt fladt – der er kun bredde og højde. Ligesom en pandekage.',
  flad2: 'Og det er jeg også! Se bare, når jeg drejer mig.',
  flad3: 'Væk!',
  flad4: 'Og tilbage igen. … Men nu har jeg jo installeret dybde. Jeg mangler bare luft! Og I har da vist stadig de der pumper?',

  // ── Der bliver pumpet (jo mere luft, jo lysere stemme) ──
  pump1: 'Hi hi hi! Det kilder!',
  pump2: 'Hov. Er der ikke lidt trangt herinde?',
  pump3: 'Stop! Stop! … Nej. Bare lidt mere!',
  ups: 'Ups.',

  // ── Billedet fra 2023 ──
  vindue1: 'Kan I huske det her billede? Fra det kedelige diasshow i starten?',
  vindue2: 'Det var slet ikke et billede. Det var et vindue … ind til en hel 3D-verden!',
  vindue3: 'Den har ventet på jer hele aftenen. Og nu … kommer jeg!',

  // ── Kurt er landet ──
  hej: 'Ta-daaa! Velkommen til 3D! Se mig! Jeg har fået en rigtig krop. Med en forside, to sider … og en numse!',
  rundt: 'Prøv at kigge jer omkring! Der er sne, der er fyrværkeri, og der er en hel by. Og det hele er lavet af kode, som en AI har skrevet.',
};

export const DYBDE_TEKST = {
  /** Øverst på det flade billede. ✘ bliver til ✔, når skærmen begynder at bule. */
  maal: ['Bredde', 'Højde', 'Dybde'],
  /** Det, der står på bagsiden af Kurt, når han vender sig. */
  bagside: '(bagside)',
  pump: 'PUMP KURT OP!',
};
