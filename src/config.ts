// ─────────────────────────────────────────────────────────────────────────────
//  INDSTILLINGER – ret navne, farver og "fair-play"-tal her.
// ─────────────────────────────────────────────────────────────────────────────

export type TeamId = 'kids' | 'adults';

export interface TeamConfig {
  /** Holdnavn som vises på skærmen. */
  name: string;
  /** Kort beskrivelse til holdpræsentationen (Kurt-humor). */
  tagline: string;
  /** Holdets medlemmer – controlleren går på skift mellem dem. */
  members: string[];
  /** Holdfarve (CSS-farve). */
  color: string;
  emoji: string;
}

export const CONFIG = {
  year: 2026,
  nextYear: 2027,
  hostName: 'Lasse',
  /** AI-værtens navn. */
  botName: 'Kunstige Kurt',

  teams: {
    kids: {
      name: 'Børnene',
      tagline: 'Model 2015–2019. Lynhurtige fingre. Skarpe hjerner.',
      members: ['Bjørk', 'Karla', 'Solveig', 'Alfred'],
      color: '#ff9f1c',
      emoji: '🧒',
    },
    adults: {
      name: 'Forældrene',
      tagline: 'Model 1900-og-noget. Masser af viden. Lidt forældede.',
      members: ['Mette', 'Simon', 'Johanne'],
      color: '#3d8bff',
      emoji: '🧓',
    },
  } satisfies Record<TeamId, TeamConfig>,

  /** Alt der gør det fair mellem 4 børn (7–11 år) og 3 voksne. */
  fairness: {
    /** Så mange jokere har hvert hold fra start. En joker på et felt giver holdet dobbelt op, hvis det vinder. */
    jokers: 1,
    /** Holdet der er bagud med mindst så mange point får en ekstra joker, når en runde begynder. */
    jokerWhenBehindBy: 200,
    /** Kransekage-spillet: hvor hurtigt ringen glider (1 = normal). */
    stackSpeed: { kids: 0.85, adults: 1.0 },
    /** Champagne-spillet: antal tryk før proppen springer. */
    mashTarget: { kids: 50, adults: 65 },
    /** Bumperbold (finalen): hvor hurtigt holdets bil kører (1 = normal). */
    podSpeed: { kids: 1.08, adults: 1.0 },
    /** Bumperbold: bredden på det mål, holdet selv forsvarer (1 = normal). Mindre = sværere at score på. */
    goalWidth: { kids: 0.92, adults: 1.0 },
    /** Bumperbold: hvor meget skuddene af sig selv drejer mod målet (0 = slet ikke, 0.35 = en venlig hånd). */
    shotAim: { kids: 0.3, adults: 0.15 },
    /** Holdet der er bagud med mindst så mange point, får sin første opgradering gratis i butikken (0 = aldrig). */
    freeUpgradeWhenBehindBy: 1000,
    /** Racerløbet: holdets topfart (1 = normal). */
    raceSpeed: { kids: 1.02, adults: 1.0 },
    /** Racerløbet: ekstra fart til den, der er bagud (0.16 = op til 16 % hurtigere, og det dobbelte, når man er meget langt bagud). Større = tættere løb. */
    raceCatchUp: { kids: 0.16, adults: 0.13 },
    /** Racerløbet: styrehjælp, der holder bilen på banen, ud over den lille smule, alle får (0 = ikke mere, 1 = kører næsten selv). */
    raceAssist: { kids: 0.35, adults: 0 },
    /** Skattejagt: løbefart (1 = normal). Lidt gør meget: med 1.05 vinder børnene omkring to ud af tre gange over nogen, der er lige så gode. */
    huntSpeed: { kids: 1.05, adults: 1.0 },
    /** Skattejagt: hvem har et kompas, der peger på den nærmeste skat? (Alle har varme/kulde-måleren.) */
    huntCompass: { kids: true, adults: false },
    /** Kastekampen: sekunder mellem to kast. */
    throwReload: { kids: 0.55, adults: 0.75 },
    /** Kastekampen: hvor tæt på holdet (i meter) et kast skal komme for at ramme. Mindre = sværere at ramme. */
    throwHitbox: { kids: 0.8, adults: 1.0 },
    /** Farvekampen: løbefart (1 = normal). */
    paintSpeed: { kids: 1.1, adults: 1.0 },
    /** Farvekampen: hvor bred en stribe holdet maler (1 = normal). */
    paintBrush: { kids: 1.15, adults: 1.0 },
    /** Lynduellen: ekstra sekunder, der lægges oven i holdets reaktionstid. */
    duelHandicap: { kids: 0, adults: 0.15 },
    /** Lynduellen: hvor mange sekunder ringen er grøn, når man skal kaste sig ind foran sin makker. */
    duelRescue: { kids: 0.6, adults: 0.42 },
    /** Keglekampen: bander langs banen, så kuglen ikke kan ryge i rendestenen. */
    bowlBumpers: { kids: true, adults: false },
    /** Keglekampen: hvor hurtigt sigtepilen svinger frem og tilbage (1 = normal). Mindre = lettere at ramme. */
    bowlAimSpeed: { kids: 0.8, adults: 1.0 },
  },

  /** Spillene på spillepladerne. */
  games: {
    /** Kransekage-kampen: spilletid i sekunder. */
    stackSeconds: 60,
    /** Point til vinderen af Kransekage-kampen (uafgjort = halvdelen til hver). */
    stackPoints: 500,
    /** Point til holdet, der først får champagneproppen til at springe. */
    mashPoints: 300,
    /** Racerløbet: antal omgange (Slikland får én mere, for banen er kort dér). */
    raceLaps: 3,
    /** Racerløbet: længste spilletid i sekunder (så vinder holdet, hvis bageste vogn er længst fremme). */
    raceSeconds: 240,
    /** Skattejagt: antal gemte skattekister. */
    huntChests: 7,
    /** Skattejagt: så mange skatte skal et hold have hjemme for at vinde med det samme (kisten med ben og kæmpeskatten tæller for to). */
    huntToWin: 6,
    /** Skattejagt: spilletid i sekunder. Så vinder holdet med flest skatte. (Den, der bærer, må løbe færdig, og står det lige, afgør den næste skat det.) */
    huntSeconds: 150,
    /** Skattejagt: Kurt viser vej med en lysstråle, når ingen har fundet noget i så mange sekunder. */
    huntHintEvery: 14,
    /** Kastekampen: så mange gange skal et hold ramme for at vinde. */
    throwToWin: 7,
    /** Kastekampen: længste spilletid i sekunder (så vinder holdet med flest træffere). */
    throwSeconds: 75,
    /** Farvekampen: spilletid i sekunder. */
    paintSeconds: 75,
    /** Lynduellen: så mange runder skal et hold vinde. */
    duelToWin: 4,
    /** Lynduellen: så mange gange må man redde sin makker i hver duel. */
    duelRescues: 2,
    /** Keglekampen: kast pr. hold (alle ti kegler står klar til hvert kast). */
    bowlRolls: 4,
    /** Keglekampen: spilletid i sekunder. */
    bowlSeconds: 90,
    /** Overraskelsen før butikken: point til BEGGE hold. (Tallet siges også højt: linjen "points" i content/spil/kede.ts.) */
    bossPoints: 1000,
  },

  /**
   * Overraskelser mellem felterne: reklamepause, strømsvigt, lykkehjulet … (false = slået fra).
   * Tekster og udfordringer: content/spil/kurve.ts. Aftenens rækkefølge: scenes/surprises/index.ts.
   */
  surprises: true,

  /** Finalerunden: Kurts butik + Bumperbold, hvor alle på holdet spiller. */
  finale: {
    /** Antal runder. 0 = lige så mange som det største hold har medlemmer (så alle får en tur). */
    legs: 0,
    /** Sekunder pr. runde. */
    legSeconds: 55,
    /** Point for hvert mål. */
    goalPoints: 500,
    /** Ekstra point til holdet, der vinder Bumperbold (uafgjort = halvdelen til hver). */
    winBonus: 2000,
    /** Står det lige til sidst, spilles der "gyldent mål" i så mange sekunder (0 = slået fra). */
    goldenGoalSeconds: 30,
    /** Hvor mange opgraderinger hvert hold kan købe. */
    slots: 3,
    /** Butikken lukker af sig selv, når der er handlet så mange sekunder (0 = kun når holdene selv siger til). */
    shopSeconds: 110,
    /** Spejlblank is med spejlinger. Slå den fra, hvis computeren hakker. */
    mirrorIce: true,
  },

  /** Billedet i 3D. */
  look: {
    /**
     * Hvor flot 3D-grafikken er. 'auto' måler selv, hvad computeren kan klare,
     * og skruer lidt ned, hvis billedet begynder at hakke.
     * 'lav' / 'mellem' / 'høj' / 'ultra' låser den fast.
     */
    quality: 'auto' as 'auto' | 'lav' | 'mellem' | 'høj' | 'ultra',
    /** Hvor meget lyse ting "gløder" (bloom). 1 = fuld styrke, 0 = slet ikke. */
    bloom: 0.6,
  },

  audio: {
    music: true,
    musicVolume: 0.32,
    sfxVolume: 0.7,
    /** Fyrværkeriet i baggrunden i forhold til de andre lydeffekter (1 = fuld styrke). */
    fireworksVolume: 0.45,
    /**
     * Kurts stemme:
     *  'auto'    = brug AI-lydfiler hvis de findes, ellers browserens danske stemme
     *  'files'   = kun lydfiler
     *  'browser' = kun browserens indbyggede stemme
     *  'off'     = kun undertekster
     */
    voice: 'auto' as 'auto' | 'files' | 'browser' | 'off',
    /**
     * Hvilke AI-stemmefiler Kurt bruger (se README):
     *  'elevenlabs' = public/voice-elevenlabs/ (stemmen Noam; repliker, der mangler dér, tages fra public/voice/)
     *  'openai'     = public/voice/
     * Kan også vælges i adressen: ?voices=openai eller ?voices=elevenlabs
     */
    voiceFiles: 'elevenlabs' as 'openai' | 'elevenlabs',
  },

  /** Knapnavne på skærmen: 'auto' gætter ud fra controlleren. */
  controllerLabels: 'auto' as 'auto' | 'xbox' | 'playstation' | 'nintendo',
};
