// ─────────────────────────────────────────────────────────────────────────────
//  VERDENERNE i runde 2: hvad Kurt siger om dem og om dem, der bor der.
//  Ret frit i teksterne, og kør `npm run voice` bagefter (så Kurt også SIGER
//  det nye). Teksterne i VERDEN_TEKST står kun på skærmen.
// ─────────────────────────────────────────────────────────────────────────────

export const VERDEN = {
  // første gang vi er i en verden
  stue: 'Velkommen til stuen! Jeg har gjort jer små. Meget små. Ingen har ryddet op, og katten hedder Misser.',
  slik: 'Velkommen til Slikland! Floden er af chokolade, og bamsen bagved er af vingummi. Den må ikke spises.',
  skov: 'Velkommen til Skoven! Pas på Børge. Han er en snetrold, og han vil så gerne være med.',
  hav: 'Velkommen til Havet! Sikke en solnedgang. Og sig pænt goddag til blæksprutten Birthe!',
  maane: 'Velkommen til Månen! Her er næsten ingen tyngdekraft. Og ham i den flyvende tallerken? Ham kender jeg ikke.',

  // når beboeren blander sig
  stue_op: 'Pas på Misser! Hun kan ikke lade være!',
  slik_op: 'Pas på bamsen! Den vil hoppe med!',
  skov_op: 'Børge har fundet en snebold. En stor en!',
  hav_op: 'Birthe rækker en arm op. Eller … otte!',
  maane_op: 'Hvad er det for et lys? Løb!',
};

/** Navneskiltet, når vi flyver ind i en verden. */
export const VERDEN_TEKST: Record<'stue' | 'slik' | 'skov' | 'hav' | 'maane', { navn: string; under: string; beboer: string; advarsel: string }> = {
  stue: { navn: 'STUEN', under: 'Efter middagen. Ingen har ryddet op.', beboer: 'Misser', advarsel: 'PAS PÅ POTEN! 🐾' },
  slik: { navn: 'SLIKLAND', under: 'Tandlægen fraråder dette sted.', beboer: 'Vingummi-Viggo', advarsel: 'VIGGO HOPPER! 🧸' },
  skov: { navn: 'SKOVEN', under: '−4 grader og nordlys.', beboer: 'Børge', advarsel: 'KÆMPESNEBOLD! ☃️' },
  hav: { navn: 'HAVET', under: 'Vandet er 26 grader. I december!', beboer: 'Birthe', advarsel: 'PAS PÅ ARMEN! 🐙' },
  maane: { navn: 'MÅNEN', under: '384.400 km til nærmeste toilet.', beboer: 'Zorp', advarsel: 'LYSSTRÅLE! 🛸' },
};
