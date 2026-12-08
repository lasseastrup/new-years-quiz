// ─────────────────────────────────────────────────────────────────────────────
//  SPØRGSMÅL OG SPILLEPLADER. Ret, slet og tilføj frit.
//
//  Quizzen er to runder med hver sin spilleplade: 5 kategorier × 5 felter.
//  Holdene skiftes til at vælge et felt. Jo højere tal, jo sværere – og jo
//  flere point. Runde 2 giver dobbelt point.
//
//  Billeder til "Sandt eller AI-sludder": læg en fil i public/img/<id>.webp
//  (eller kør `npm run images`), så vises den i stedet for emojien.
// ─────────────────────────────────────────────────────────────────────────────

// ── Typer ──

/** Påstand: begge hold stemmer hemmeligt Sandt / AI-sludder. */
export interface Claim {
  id: string;
  text: string;
  truth: boolean;
  explain: string;
  emoji: string;
  /** Prompt til billedgeneratoren (vises også på skærmen, ligesom i 2023). */
  prompt: string;
}

/** Emoji-gåde: begge hold kan buzze. Værten dømmer med R / F. */
export interface EmojiPuzzle {
  emojis: string[];
  category: string;
  answer: string;
}

/** Multiple choice: kun holdet, der valgte feltet, svarer. */
export interface MCQ {
  q: string;
  /** Fire svarmuligheder i rækkefølgen A, B, X, Y. */
  options: [string, string, string, string];
  /** Index (0–3) i `options` for det rigtige svar. */
  correct: number;
  fact?: string;
}

/** Spillene. Begge hold spiller – vinderen får feltets point. */
export type GameKind = 'hunt' | 'race' | 'stack' | 'mash';
/** Verdenerne til Skattejagt og Racerløbet (se src/games/worlds.ts). */
export type WorldId = 'stue' | 'slik' | 'skov' | 'hav' | 'maane';

export type Clue =
  | { kind: 'mcq'; kids: MCQ; adults: MCQ }
  | { kind: 'claim'; claim: Claim }
  | { kind: 'emoji'; puzzle: EmojiPuzzle }
  | { kind: 'game'; game: GameKind; world?: WorldId };

export interface BoardCategory {
  name: string;
  icon: string;
  color: string;
  /** Fem felter – det billigste først. */
  clues: Clue[];
}

export interface BoardDef {
  id: 'board1' | 'board2';
  /** Pointværdien for række 1–5. */
  values: number[];
  categories: BoardCategory[];
}

const mcq = (kids: MCQ, adults: MCQ): Clue => ({ kind: 'mcq', kids, adults });
const game = (g: GameKind, world?: WorldId): Clue => ({ kind: 'game', game: g, world });
const emoji = (emojis: string[], category: string, answer: string): Clue => ({ kind: 'emoji', puzzle: { emojis, category, answer } });

// ── Påstande til "Sandt eller AI-sludder?" ──

const CLAIMS: Record<string, Claim> = {
  penguin: {
    id: 'r1-penguin',
    text: 'Pingviner kan flyve – men kun baglæns.',
    truth: false,
    explain: 'Pingviner kan slet ikke flyve. Men under vandet bruger de vingerne til at "flyve" af sted!',
    emoji: '🐧✈️',
    prompt: 'A penguin trying very hard to fly backwards with tiny flapping wings while other penguins watch confused, funny colorful children’s book illustration, no text',
  },
  octopus: {
    id: 'r1-octopus',
    text: 'En blæksprutte har tre hjerter.',
    truth: true,
    explain: 'Ét hjerte pumper blodet rundt i kroppen, og to små hjerter pumper det gennem gællerne. Og blodet er blåt!',
    emoji: '🐙❤️❤️❤️',
    prompt: 'A cheerful cartoon octopus proudly showing three glowing hearts drawn on its chest, colorful children’s book illustration, no text',
  },
  wall: {
    id: 'r1-wall',
    text: 'Man kan se Den Kinesiske Mur fra Månen.',
    truth: false,
    explain: 'Muren er meget lang, men alt for smal. Fra Månen kan man slet ikke se den med det blotte øje.',
    emoji: '🧱🌕🔭',
    prompt: 'An astronaut standing on the Moon squinting through binoculars at the Earth, trying to spot something tiny, colorful children’s book illustration, no text',
  },
  wombat: {
    id: 'r1-wombat',
    text: 'Wombatter laver firkantede lorte.',
    truth: true,
    explain: 'Wombatten fra Australien laver små lorte-terninger. Forskerne tror, det er så de ikke triller væk!',
    emoji: '🐾💩🧊',
    prompt: 'A cute wombat proudly looking at a neat little stack of brown cube-shaped poops like building blocks, funny colorful children’s book illustration, no text',
  },
  shark: {
    id: 'r1-shark',
    text: 'Hajer har levet på Jorden længere end træer.',
    truth: true,
    explain: 'Hajer har været her i omkring 450 millioner år. De første træer kom først for cirka 385 millioner år siden.',
    emoji: '🦈🌳',
    prompt: 'A friendly old shark with reading glasses and a walking cane next to a tiny baby tree sapling, colorful children’s book illustration, no text',
  },
};

/** Ekstra påstande – byt dem ind på pladen, hvis I vil. */
export const CLAIMS_EXTRA: Claim[] = [
  {
    id: 'r1-goldfish',
    text: 'En guldfisk kan kun huske noget i tre sekunder.',
    truth: false,
    explain: 'Guldfisk kan huske ting i flere måneder. Man kan endda lære dem små tricks!',
    emoji: '🐠🧠',
    prompt: 'A goldfish in a fishbowl wearing tiny glasses and reading a thick book, looking very clever, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-banana',
    text: 'En banan er et bær. Men et jordbær er ikke et bær.',
    truth: true,
    explain: 'Botanisk set er bananen et bær. Jordbærret er en "falsk frugt" – de små prikker udenpå er de rigtige frugter!',
    emoji: '🍌🍓',
    prompt: 'A smiling banana standing proudly among a group of blueberries and grapes, while a confused strawberry stands outside the group, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-camel',
    text: 'En kamel har vand i puklen.',
    truth: false,
    explain: 'Puklen er fyldt med fedt – ikke vand. Fedtet er kamelens madpakke, når der ikke er noget at spise.',
    emoji: '🐫💧',
    prompt: 'A camel in the desert whose hump is drawn like a big water tank with a little tap, funny colorful children’s book illustration, no text',
  },
  {
    id: 'r1-eiffel',
    text: 'Eiffeltårnet bliver højere om sommeren.',
    truth: true,
    explain: 'Jern udvider sig, når det bliver varmt. Tårnet kan vokse op til 15 centimeter!',
    emoji: '🗼☀️',
    prompt: 'The Eiffel Tower sweating in the hot summer sun and stretching upwards like it is growing, funny colorful children’s book illustration, no text',
  },
  {
    id: 'r1-seahorse',
    text: 'Hos søheste er det far, der føder ungerne.',
    truth: true,
    explain: 'Hunnen lægger æggene i farens mavelomme. Så er det far, der føder!',
    emoji: '🐴🌊👶',
    prompt: 'A proud seahorse dad with a round belly surrounded by tiny baby seahorses, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-lightning',
    text: 'Lynet slår aldrig ned det samme sted to gange.',
    truth: false,
    explain: 'Lyn kan sagtens ramme det samme sted mange gange. Empire State Building bliver ramt omkring 20 gange om året!',
    emoji: '⚡🏢',
    prompt: 'A skyscraper being struck by lightning while a cartoon cloud looks mischievous, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-brain',
    text: 'Mennesker bruger kun 10 procent af hjernen.',
    truth: false,
    explain: 'Vi bruger hele hjernen – bare ikke alle dele på samme tid.',
    emoji: '🧠🔟',
    prompt: 'A cartoon brain wearing a party hat with most of it lit up like a city at night, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-snail',
    text: 'Snegle har tusindvis af tænder.',
    truth: true,
    explain: 'En snegl har en tunge fyldt med tusindvis af bittesmå tænder. Den rasper maden i stykker!',
    emoji: '🐌🦷',
    prompt: 'A snail smiling widely showing a huge number of tiny shiny teeth, funny colorful children’s book illustration, no text',
  },
];

/** Ekstra emoji-gåder. */
export const EMOJI_EXTRA: EmojiPuzzle[] = [
  { emojis: ['🐟', '🔍'], category: 'Film', answer: 'Find Nemo' },
  { emojis: ['🧙‍♂️', '⚡', '👓'], category: 'Film og bøger', answer: 'Harry Potter' },
  { emojis: ['🐉', '🏋️', '❓'], category: 'Film', answer: 'Sådan træner du din drage' },
  { emojis: ['🦆', '💰', '🏊'], category: 'Tegneserie', answer: 'Joakim von And' },
  { emojis: ['🧸', '🍯'], category: 'Tegnefilm', answer: 'Peter Plys' },
  { emojis: ['🐼', '🥋'], category: 'Film', answer: 'Kung Fu Panda' },
  { emojis: ['🦖', '🏝️'], category: 'Film', answer: 'Jurassic Park' },
  { emojis: ['🚀', '👨‍🚀', '🌕'], category: 'Historie', answer: 'Månelandingen' },
];

// ═════════════════════════════ RUNDE 1 ═════════════════════════════

export const BOARD1: BoardDef = {
  id: 'board1',
  values: [100, 200, 300, 400, 500],
  categories: [
    {
      name: 'Sandt eller AI-sludder?',
      icon: '🤥',
      color: '#ff4d8d',
      clues: [CLAIMS.penguin, CLAIMS.octopus, CLAIMS.wall, CLAIMS.wombat, CLAIMS.shark].map((claim) => ({ kind: 'claim', claim }) as const),
    },
    {
      name: 'Emoji-gåden',
      icon: '🤔',
      color: '#ffd23f',
      clues: [
        emoji(['🦁', '👑'], 'Film', 'Løvernes Konge'),
        emoji(['⛏️', '🟩', '🧟'], 'Spil', 'Minecraft'),
        emoji(['❄️', '👸', '⛄'], 'Film', 'Frost'),
        emoji(['🧽', '🟨', '👖'], 'Tegnefilm', 'SvampeBob Firkant'),
        emoji(['🍫', '🏭', '🎫'], 'Film og bøger', 'Charlie og chokoladefabrikken'),
      ],
    },
    {
      name: 'Dyr',
      icon: '🐾',
      color: '#4ce0a0',
      clues: [
        mcq(
          { q: 'Hvad hedder en ko-unge?', options: ['Et føl', 'En kalv', 'Et lam', 'En hvalp'], correct: 1 },
          { q: 'Hvor mange ben har en hummer – kloerne medregnet?', options: ['6', '8', '10', '12'], correct: 2 },
        ),
        mcq(
          { q: 'Hvor mange ben har en edderkop?', options: ['6', '10', '12', '8'], correct: 3 },
          { q: 'En ko har én mave med flere kamre. Hvor mange?', options: ['2', '4', '3', '6'], correct: 1 },
        ),
        mcq(
          { q: 'Hvad spiser en panda allermest?', options: ['Fisk', 'Bananer', 'Bambus', 'Myrer'], correct: 2 },
          {
            q: 'Hvilken fugl kan flyve baglæns?',
            options: ['Spurven', 'Ørnen', 'Pingvinen', 'Kolibrien'],
            correct: 3,
            fact: 'Kolibrien kan flyve baglæns – og stå helt stille i luften, ligesom en helikopter.',
          },
        ),
        mcq(
          {
            q: 'Hvilket dyr er det største, der nogensinde har levet?',
            options: ['Blåhvalen', 'T-rex', 'Mammutten', 'Giraffen'],
            correct: 0,
            fact: 'Blåhvalen kan blive 30 meter lang. Det er længere end to busser!',
          },
          {
            q: 'Hvor længe er en elefant drægtig – altså gravid?',
            options: ['9 måneder', '1 år', 'Næsten 2 år', '3 år'],
            correct: 2,
            fact: 'En elefantmor går med sin unge i omkring 22 måneder. Det er rekord blandt landdyr!',
          },
        ),
        mcq(
          {
            q: 'Hvilket dyr er det hurtigste på land?',
            options: ['Løven', 'Geparden', 'Hesten', 'Strudsen'],
            correct: 1,
            fact: 'En gepard kan løbe over 100 kilometer i timen – næsten lige så hurtigt som en bil på motorvejen!',
          },
          {
            q: 'Hvilket dyr har de største øjne i hele dyreriget?',
            options: ['Elefanten', 'Blåhvalen', 'Strudsen', 'Kæmpeblæksprutten'],
            correct: 3,
            fact: 'Kæmpeblækspruttens øjne kan være lige så store som en fodbold!',
          },
        ),
      ],
    },
    {
      name: 'Verden rundt',
      icon: '🌍',
      color: '#3ddcff',
      clues: [
        mcq(
          { q: 'Hvilke farver har det danske flag?', options: ['Blå og gul', 'Rød og hvid', 'Grøn og hvid', 'Rød og gul'], correct: 1 },
          { q: 'Hvad hedder Norges hovedstad?', options: ['Bergen', 'Trondheim', 'Oslo', 'Stavanger'], correct: 2 },
        ),
        mcq(
          { q: 'I hvilket land står Eiffeltårnet?', options: ['Italien', 'Spanien', 'Tyskland', 'Frankrig'], correct: 3 },
          {
            q: 'Hvor mange lande grænser Danmark op til på land?',
            options: ['Ét', 'Ingen', 'To', 'Tre'],
            correct: 0,
            fact: 'Kun Tyskland! Til Sverige skal man over vand – for eksempel over Øresundsbroen.',
          },
        ),
        mcq(
          {
            q: 'Hvor bor isbjørne?',
            options: ['Ved Sydpolen', 'Ved Nordpolen', 'I Afrika', 'I Australien'],
            correct: 1,
            fact: 'Isbjørne bor ved Nordpolen, og pingviner bor mest ved Sydpolen. Så de møder aldrig hinanden!',
          },
          { q: 'Hvad er hovedstaden i Australien?', options: ['Canberra', 'Sydney', 'Melbourne', 'Perth'], correct: 0 },
        ),
        mcq(
          { q: 'Hvad hedder verdens største hav?', options: ['Atlanterhavet', 'Det Døde Hav', 'Stillehavet', 'Østersøen'], correct: 2 },
          {
            q: 'Hvilket land har flest indbyggere?',
            options: ['Kina', 'USA', 'Indonesien', 'Indien'],
            correct: 3,
            fact: 'Indien overhalede Kina i 2023. Der bor nu over 1,4 milliarder mennesker i landet!',
          },
        ),
        mcq(
          { q: 'Hvilket land ligner en støvle på landkortet?', options: ['Norge', 'Italien', 'Japan', 'Brasilien'], correct: 1 },
          {
            q: 'Hvilket land har flest tidszoner?',
            options: ['Rusland', 'USA', 'Frankrig', 'Kina'],
            correct: 2,
            fact: 'Frankrig har hele 12 tidszoner, fordi landet også har øer over hele verden.',
          },
        ),
      ],
    },
    {
      name: 'Film og spil',
      icon: '🎬',
      color: '#a66bff',
      clues: [
        mcq(
          { q: 'Hvad hedder snemanden i Frost?', options: ['Sven', 'Olaf', 'Kristoffer', 'Hans'], correct: 1 },
          { q: 'Hvad hedder lederen af Olsen-banden?', options: ['Benny', 'Kjeld', 'Egon', 'Dynamit-Harry'], correct: 2 },
        ),
        mcq(
          { q: 'Hvilken farve har Pikachu?', options: ['Rød', 'Blå', 'Grøn', 'Gul'], correct: 3 },
          {
            q: 'Hvilket spil handler om at stable klodser, der falder ned?',
            options: ['Tetris', 'Pac-Man', 'Pong', 'Snake'],
            correct: 0,
            fact: 'Tetris blev opfundet i 1984 af en russisk programmør, der hedder Aleksej Pajitnov.',
          },
        ),
        mcq(
          { q: 'Hvad hedder den grønne trold, der bor i en sump?', options: ['Grinchen', 'Hulk', 'Shrek', 'Yoda'], correct: 2 },
          { q: 'Hvilket år kom den første Star Wars-film i biografen?', options: ['1971', '1977', '1983', '1989'], correct: 1 },
        ),
        mcq(
          { q: 'Hvad hedder cowboy-dukken i Toy Story?', options: ['Woody', 'Buzz', 'Rex', 'Slinky'], correct: 0 },
          { q: 'Hvilken dansk film vandt en Oscar i 2021?', options: ['Jagten', 'Festen', 'Flugt', 'Druk'], correct: 3 },
        ),
        mcq(
          { q: 'Hvad hedder Harry Potters ugle?', options: ['Errol', 'Hedvig', 'Fawkes', 'Gnaver'], correct: 1 },
          {
            q: 'Hvem instruerede filmen Jurassic Park?',
            options: ['George Lucas', 'James Cameron', 'Steven Spielberg', 'Ridley Scott'],
            correct: 2,
          },
        ),
      ],
    },
  ],
};

// ═════════════════════════════ RUNDE 2 ═════════════════════════════

export const BOARD2: BoardDef = {
  id: 'board2',
  values: [200, 400, 600, 800, 1000],
  categories: [
    {
      name: 'Skattejagt',
      icon: '🔍',
      color: '#ffb703',
      clues: [game('hunt', 'stue'), game('hunt', 'slik'), game('hunt', 'skov'), game('hunt', 'hav'), game('hunt', 'maane')],
    },
    {
      name: 'Racerløbet',
      icon: '🏎️',
      color: '#ff5a5f',
      clues: [game('race', 'slik'), game('race', 'stue'), game('race', 'maane'), game('race', 'skov'), game('race', 'hav')],
    },
    {
      name: 'Nytår',
      icon: '🎆',
      color: '#ffd23f',
      clues: [
        mcq(
          { q: 'Hvad hopper man ned fra, når klokken slår tolv?', options: ['Et tag', 'En stol', 'En hest', 'En trampolin'], correct: 1 },
          {
            q: 'Hvilket land fejrer nytår allerførst?',
            options: ['Japan', 'New Zealand', 'Australien', 'Kiribati'],
            correct: 3,
            fact: 'Kiribati ligger lige ved datolinjen i Stillehavet. Der fejrer de nytår hele 13 timer før os!',
          },
        ),
        game('mash'),
        mcq(
          {
            q: 'Hvad spiser man ved midnat nytårsaften?',
            options: ['Risalamande', 'Æbleskiver', 'Kransekage', 'Pebernødder'],
            correct: 2,
          },
          {
            q: 'Hvilke klokker kan man høre slå tolv i radio og tv?',
            options: ['Big Ben', 'Rådhusuret i København', 'Vor Frue Kirke', 'Domkirken i Aarhus'],
            correct: 1,
          },
        ),
        game('stack'),
        mcq(
          {
            q: 'Hvem holder tale i fjernsynet den 31. december klokken 18?',
            options: ['Statsministeren', 'Julemanden', 'Kongen', 'Borgmesteren'],
            correct: 2,
          },
          { q: 'Hvor mange ringe er der i en klassisk kransekage?', options: ['12', '15', '24', '18'], correct: 3 },
        ),
      ],
    },
    {
      name: 'Rummet',
      icon: '🚀',
      color: '#a66bff',
      clues: [
        mcq(
          { q: 'Hvilken planet kaldes "den røde planet"?', options: ['Jupiter', 'Mars', 'Venus', 'Saturn'], correct: 1 },
          { q: 'Hvor mange planeter er der i vores solsystem?', options: ['7', '9', '8', '10'], correct: 2 },
        ),
        mcq(
          { q: 'Hvilken planet har store ringe omkring sig?', options: ['Mars', 'Merkur', 'Jorden', 'Saturn'], correct: 3 },
          {
            q: 'Hvad hedder den første dansker i rummet?',
            options: ['Andreas Mogensen', 'Tycho Brahe', 'Ole Rømer', 'Niels Bohr'],
            correct: 0,
          },
        ),
        mcq(
          {
            q: 'Hvem var den første person, der gik på Månen?',
            options: ['Buzz Lightyear', 'Elon Musk', 'Neil Armstrong', 'Andreas Mogensen'],
            correct: 2,
          },
          {
            q: 'Hvad hed hunden, der som det første dyr kom i kredsløb om Jorden?',
            options: ['Lassie', 'Laika', 'Bella', 'Fido'],
            correct: 1,
            fact: 'Laika fløj ud i rummet i 1957 i det sovjetiske rumskib Sputnik 2.',
          },
        ),
        mcq(
          { q: 'Hvad er Solen?', options: ['En stjerne', 'En planet', 'En måne', 'En komet'], correct: 0 },
          {
            q: 'Hvor mange måner har Mars?',
            options: ['Ingen', '1', '5', '2'],
            correct: 3,
            fact: 'De hedder Phobos og Deimos – det betyder Frygt og Rædsel!',
          },
        ),
        mcq(
          {
            q: 'Hvad hedder det, når Månen gemmer Solen væk midt på dagen?',
            options: ['Et stjerneskud', 'En solformørkelse', 'En fuldmåne', 'Et nordlys'],
            correct: 1,
          },
          {
            q: 'Hvor lang tid tager det lyset fra Solen at nå Jorden?',
            options: ['8 sekunder', '8 timer', '8 minutter', '8 dage'],
            correct: 2,
          },
        ),
      ],
    },
    {
      name: 'AI og robotter',
      icon: '🤖',
      color: '#3ddcff',
      clues: [
        mcq(
          {
            q: 'Hvad står AI for på dansk?',
            options: ['Alle Is’er', 'Automatisk ishockey', 'Kunstig intelligens', 'Aber i Indien'],
            correct: 2,
          },
          { q: 'Hvilket år kom ChatGPT ud?', options: ['2019', '2022', '2020', '2023'], correct: 1 },
        ),
        mcq(
          {
            q: 'Hvad kalder man beskeden, man skriver til en AI for at få den til at lave noget?',
            options: ['En pude', 'En prompt', 'En pølse', 'En pixel'],
            correct: 1,
          },
          {
            q: 'Hvad hedder testen, hvor en computer skal narre et menneske til at tro, at den også er et menneske?',
            options: ['Einstein-testen', 'Matrix-testen', 'Bohr-testen', 'Turing-testen'],
            correct: 3,
            fact: 'Den er opkaldt efter Alan Turing, der fandt på den i 1950.',
          },
        ),
        mcq(
          {
            q: 'Hvad hedder den lille robot, der rydder op på Jorden i en film fra Pixar?',
            options: ['R2-D2', 'Baymax', 'Robocop', 'WALL-E'],
            correct: 3,
          },
          {
            q: 'Hvad hed computeren, der i 1997 slog verdensmesteren i skak, Garry Kasparov?',
            options: ['Deep Blue', 'Watson', 'AlphaGo', 'Siri'],
            correct: 0,
          },
        ),
        mcq(
          {
            q: 'Hvad skal en AI bruge for at blive klog?',
            options: ['Gulerødder', 'En pegepind', 'Masser af eksempler', 'En lur'],
            correct: 2,
          },
          {
            q: 'Hvad hedder den snakkende computer i filmen “Rumrejsen år 2001”?',
            options: ['KITT', 'HAL 9000', 'Skynet', 'Jarvis'],
            correct: 1,
          },
        ),
        mcq(
          {
            q: 'Kan en AI tage fejl?',
            options: ['Ja', 'Nej', 'Kun om tirsdagen', 'Kun når den er træt'],
            correct: 0,
            fact: 'Ja! En AI kan sagtens tage fejl. Også mig. Derfor skal man altid tjekke efter.',
          },
          {
            q: 'Ordet "robot" kommer fra tjekkisk. Hvad betyder det oprindeligt?',
            options: ['Maskine', 'Metalmand', 'Tjener', 'Tvangsarbejde'],
            correct: 3,
            fact: 'Ordet blev brugt første gang i et tjekkisk teaterstykke fra 1920.',
          },
        ),
      ],
    },
  ],
};

export const BOARDS = { board1: BOARD1, board2: BOARD2 };
