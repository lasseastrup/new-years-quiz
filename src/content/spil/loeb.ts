// RACERLØBET: Kurts replikker. Ret frit, og kør `npm run voice` bagefter.

export const LOEB = {
  // Reglerne (første gang), og det korte, når de har prøvet det før
  regel1: 'Det første hold med BEGGE vogne i mål vinder. Så vent på hinanden. I kalder det vist kærlighed.',
  regel2: 'Kør tæt på din makker, så springer der en lyskæde over. Når alle pærer lyser, slynger den jer frem.',
  regel3: 'Hold B nede i svingene. Når I slipper, får I turbo! Med A bruger I det, der var i kassen. Bremsen har jeg spist.',
  igen: 'Begge vogne i mål, ellers tæller det ikke. Jeg har pudset målstregen. Med en kartoffel.',

  // De tre baner
  slik: 'Vejen er af chokolade. Man må gerne spise den, men ikke mens man kører på den.',
  hav: 'Vi kører på stranden. Saltvand er skidt for robotter, så jeg hepper fra et meget tørt sted.',
  skov: 'Skoven er glat, mørk og fuld af trolde. Præcis som mit gamle serverrum.',

  // Starten
  start_god: 'Perfekt start! Sådan reagerer kun robotter og folk, der hører nogen åbne en pose chips.',
  start_skidt: 'For tidligt! Motoren hostede. Det gør min onkel også, og han er en støvsuger.',

  // Lyskæden
  lys: 'Lyskæden er tændt! Bliv sammen, til alle pærer lyser. Det er godt for farten og for familien.',
  slyng1: 'Slynget afsted! Det er fysik. Eller fyrværkeri. Jeg blander dem sammen.',
  slyng2: 'Den bageste fik et ordentligt spark. Med lys i. Sådan burde man altid få hjælp.',
  slyng3: 'Fuld lyskæde, fuld fart! Nu ved jeg, hvorfor I gemmer dem i en kasse på loftet.',
  snubl1: 'Viklet ind i en lyskæde! Den vogn ligner et diskotek på hjul.',
  snubl2: 'Man kører ikke igennem folks lyskæde. Man siger, at den er flot, og kører udenom.',

  // Tingene fra kasserne med fyrværkeri
  prop: 'Champagneproppen jager den, der er foran. Den har øjne. Det har jeg klaget over.',
  bonbon: 'Nogen kørte over en knallert. Ikke sådan en, man kører på. Sådan en, der siger bang.',
  raket: 'Raketter bag på et møbel. Det frarådede de i vejledningen på nitten sprog.',
  stjerne: 'Et stjerneskud! Ingen kan røre den vogn. Ønsk jer noget, men skynd jer.',
  floede: 'Flødeskum på ruden! Vrik med pinden, så glider det af. Det hjælper ikke at slikke på indersiden.',
  skjold: 'Glimmer om begge vogne! Intet kommer igennem glimmer. Spørg støvsugeren i januar.',
  bombe: 'Bordbombe på vej! Den hører til på et bord, men vejen var nærmest.',
  post: 'Hænderne var fulde, så kassen fløj over til makkeren. Der kan posten lære noget.',

  // Kæmpekarten
  kaempe1: 'KÆMPEKART! De to, der er bagud, er blevet til én. Nu styrer de sammen. Held og lykke med det.',
  kaempe2: 'To vogne er blevet til én stor. Alle foran bør overveje at være et andet sted.',
  flad1: 'Flad som en pandekage! Bare rolig, den popper op igen. Det gør mine pandekager aldrig.',
  flad2: 'Kørt over af et møbel oven på et møbel. Sådan føles det også at flytte.',

  // Anden omgang: den, der bor her, blander sig
  slik_to: 'Pas på! Viggo springer ned på vejen. Han efterlader gele, og den fjedrer. Hop på den!',
  hav_to: 'Pas på! Birthe vinker med hele armen. Hun har otte, og ingen af dem har kørekort.',
  skov_to: 'Pas på! Børge har sluppet en snebold løs. Den ruller efter den forreste, så kør, som om I mener det.',

  // Sidste omgang
  sidste: 'Sidste omgang! Jeg har dæmpet lyset og skruet op for musikken. Det hedder stemning.',
  flaske: 'Der landede en champagneflaske på vejen. Kør ind i den. Ja, det var også en ny sætning for mig.',
  flaske_ud: 'Skudt ud af en flaske! Sådan kom jeg også til verden, stort set.',

  // Målet
  ene: 'Én i mål, én på vejen! Hjælp fra luften: Skyd med A, og send turbo til makkeren med B.',
  halv: 'Første vogn er i mål, men det tæller først, når makkeren også er hjemme. Skynd jer roligt.',
  taet: 'Det var så tæt, at jeg måtte måle med en lineal. Og først måtte jeg finde en lineal.',
  hjemme: 'Begge vogne i mål! Det kalder jeg et hold. Og en meget rodet parkeringsplads.',
  tiden: 'Tiden er gået! Nu tæller den bageste vogn på hvert hold. Den, der er længst fremme, vinder. Jeg fandt på reglen i bad.',

  // Undervejs
  foering1: 'Føringen har skiftet igen! Jeg når ikke at blive skuffet, før jeg bliver glad.',
  foering2: 'Nu er de andre foran. Hvis I er forvirrede, så tænk på, hvordan vognene har det.',
  uheld: 'Av! Heldigvis er vognene lavet af ting, I alligevel burde have skiftet ud.',
};

/** Det, der kun står på skærmen */
export const LOEB_TEKST = {
  titel: 'RACERLØBET',
  under: 'Fire vogne, to hold, én regel: Begge skal i mål!',
  hjaelp: ['Styr: vognen kører selv', 'Hold nede i sving, slip: TURBO', 'Brug det, du fandt i kassen', 'Kør tæt sammen: Lyskæden slynger jer frem'],
  // Portens skilt
  start: 'START',
  omgang: ['1. OMGANG', '2. OMGANG', '3. OMGANG', '4. OMGANG', '5. OMGANG'],
  sidste: 'SIDSTE OMGANG',
  maal: 'MÅL',
  // Øverst på skærmen
  lap: 'OMGANG',
  // Skiltene langs vejen
  skilte: {
    slik: ['FART GIVER HULLER', 'BREMSEN ER SPIST'],
    hav: ['BLÆKSPRUTTEN HAR FORKØRSEL', 'PLASK FORUDE'],
    skov: ['VINTERDÆK ANBEFALES', 'TROLDE HAR FORKØRSEL'],
  },
  genvej: 'GENVEJ!',
  // Store ord midt på skærmen
  advarsel: { slik: 'VIGGO SPRINGER!', hav: 'BIRTHE VINKER!', skov: 'BØRGE KASTER!' },
  sidste_stor: 'SIDSTE OMGANG!',
  sidste_lille: 'Kør ind i flasken i højre side',
  kaempe: 'KÆMPEKART!',
  kaempe_lille: 'Styr sammen – A tramper',
  tid: 'TIDEN ER GÅET!',
  tid_lille: 'Den bageste vogn på hvert hold tæller',
  foto: 'MÅLFOTO!',
  forskel: 'Forskel:',
  // På den enkeltes billede
  turbo_start: 'STARTTURBO!',
  for_tidligt: 'FOR TIDLIGT!',
  slyng: 'SLYNG!',
  spurt: 'SLUTSPURT!',
  vrik: 'VRIK MED PINDEN!',
  i_maal: 'I MÅL!',
  skyd: 'Skyd',
  turbo_til: 'Turbo til',
  trick: 'FLOT!',
  undveg: 'HOP!',
  traeffer: 'TRÆFFER!',
  pandekage: 'PANDEKAGE!',
  // Lyset på vognens pult, før der startes
  tryk: 'Tryk A, når SPIL! kommer',
};
