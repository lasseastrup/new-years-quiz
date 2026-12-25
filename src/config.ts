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
      emoji: '🧡',
    },
    adults: {
      name: 'Forældrene',
      tagline: 'Model 1900-og-noget. Masser af viden. Lidt forældede.',
      members: ['Mette', 'Simon', 'Johanne'],
      color: '#3d8bff',
      emoji: '💙',
    },
  } satisfies Record<TeamId, TeamConfig>,

  /** Alt der gør det fair mellem 4 børn (7–11 år) og 3 voksne. */
  fairness: {
    /**
     * Kurt holder øje med stillingen. true: fører børnene stort, får de mindre af den hjælp, der står herunder
     * (og til sidst er det de voksne, der får den). Er børnene langt bagud, får de mere. Så er det spændende
     * længere. false: altid præcis som herunder. Du kan også skrue op og ned på telefonen under Styr.
     */
    followScore: true,
    /** Så mange jokere har hvert hold fra start. En joker på et felt giver holdet dobbelt op, hvis det vinder. */
    jokers: 1,
    /** Holdet der er bagud med mindst så mange point får en ekstra joker, når en runde begynder. */
    jokerWhenBehindBy: 200,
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
    paintSpeed: { kids: 1.06, adults: 1.0 },
    /** Farvekampen: hvor bred en stribe holdet maler (1 = normal). */
    paintBrush: { kids: 1.08, adults: 1.0 },
    /** Lynduellen: ekstra sekunder, der lægges oven i holdets reaktionstid. */
    duelHandicap: { kids: 0, adults: 0.15 },
    /** Lynduellen: hvor mange sekunder ringen er grøn, når man skal kaste sig ind foran sin makker. */
    duelRescue: { kids: 0.6, adults: 0.42 },
    /** Keglekampen: bander langs banen, så kuglen ikke kan ryge i rendestenen. */
    bowlBumpers: { kids: true, adults: false },
    /** Keglekampen: hvor let det er at ramme (1 = normal). Større = et bredere grønt felt og en større kugle til de sidste kegler. */
    bowlAim: { kids: 1.3, adults: 1.0 },
    /** Keglekampen: hvor hurtigt keglerne bliver stillet op igen (1 = normal). Større = man når flere kugler. */
    bowlPace: { kids: 1.3, adults: 1.0 },
  },

  /** Spillene på spillepladerne. */
  games: {
    /** Racerløbet: antal omgange. */
    raceLaps: 3,
    /** Racerløbet: længste spilletid i sekunder (så vinder holdet, hvis bageste vogn er længst fremme). */
    raceSeconds: 180,
    /** Skattejagt: så mange skatte skal et hold have hjemme for at vinde med det samme (kisten med ben og kæmpeskatten tæller for to). */
    huntToWin: 5,
    /** Skattejagt: spilletid i sekunder. Så vinder holdet med flest skatte. (Den, der bærer, må løbe færdig, og står det lige, afgør den næste skat det.) */
    huntSeconds: 95,
    /** Skattejagt: Kurt viser vej med en lysstråle, når ingen har fundet noget i så mange sekunder. */
    huntHintEvery: 10,
    /** Kastekampen: længste spilletid i sekunder (så vinder holdet med flest træffere). */
    throwSeconds: 48,
    /** Farvekampen: spilletid i sekunder. */
    paintSeconds: 48,
    /** Lynduellen: så mange runder skal et hold vinde. */
    duelToWin: 3,
    /** Lynduellen: så mange gange må man redde sin makker i hver duel. */
    duelRescues: 2,
    /** Keglekampen: spilletid i sekunder. Alle fire bowler på én gang, så hver spiller når omkring syv kugler på et minut. */
    bowlSeconds: 60,
    /** Overraskelsen før butikken: point til BEGGE hold. (Tallet siges også højt: linjen "points" i content/spil/kede.ts.) */
    bossPoints: 1000,
  },

  /**
   * Tidsplanen: Hvornår vil I senest være færdige med det hele? (Så er der en halv time til at finde overtøj og
   * raketter frem.) Telefonen og G-menuen siger til, hvis det ikke passer, og kan gøre runderne kortere. '' = det er
   * lige meget. (Hvor længe hver del varer, står i running-order.ts.)
   */
  schedule: {
    doneBy: '23:30',
    /**
     * Så mange minutter regner planen med til desserten mellem runde 1 og runde 2. Pausen varer, lige til værten
     * siger stop; tallet bruges kun til at regne ud, hvornår I er færdige.
     */
    breakMinutes: 30,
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
    legSeconds: 36,
    /** Point for hvert mål. */
    goalPoints: 500,
    /**
     * Er der langt mellem holdene, når finalen begynder, er målene mere værd for begge hold: så meget, at en klar
     * sejr i finalen kan vende hele aftenen. (Så er den aldrig afgjort på forhånd.) Kurt siger det højt, og det står
     * på skærmen. Her er det højeste, et mål kan give. Det samme tal som goalPoints = aldrig mere end det.
     */
    goalPointsMax: 1500,
    /** Ekstra point til holdet, der vinder Bumperbold (uafgjort = halvdelen til hver). Bliver målene mere værd, gør sejren det også. */
    winBonus: 2000,
    /** Står det lige til sidst, er der "gyldent mål", til nogen scorer. Målene vokser i så mange sekunder (0 = intet gyldent mål: så vinder begge hold). */
    goldenGoalSeconds: 20,
    /** Hvor mange opgraderinger hvert hold kan købe. */
    slots: 3,
    /** Butikken lukker af sig selv, når der er handlet så mange sekunder (0 = kun når holdene selv siger til). */
    shopSeconds: 90,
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
    /** Hvor meget billedet ryster, når noget brager. 0 = slet ikke, 1 = voldsomt. */
    shake: 0.3,
    /** Hvor kraftigt billedet glimter ved brag, mål og fotografier. 0 = slet ikke, 1 = helt hvidt. */
    flash: 0.4,
  },

  audio: {
    music: true,
    /**
     * Hvor kraftig musikken er, og hvor kraftige lydeffekterne er. De er målt ind efter
     * hinanden og efter Kurts stemme. Er det hele for højt eller lavt, så skru på fjernsynet.
     */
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
     *  'elevenlabs' = public/voice-elevenlabs/ (stemmen Noam, og gæsterne har deres egne: se content/stemmer.ts.
     *                 Replikker, der mangler dér, tages fra public/voice/)
     *  'openai'     = public/voice/
     * Kan også vælges i adressen: ?voices=openai eller ?voices=elevenlabs
     */
    voiceFiles: 'elevenlabs' as 'openai' | 'elevenlabs',
  },

  /** Knapnavne på skærmen: 'auto' gætter ud fra controlleren. */
  controllerLabels: 'auto' as 'auto' | 'xbox' | 'playstation' | 'nintendo',
};
