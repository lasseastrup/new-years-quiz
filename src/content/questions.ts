// ─────────────────────────────────────────────────────────────────────────────
//  SPØRGSMÅL. Ret, slet og tilføj frit.
//  Billeder: læg en fil i public/img/<id>.webp (eller kør `npm run images`),
//  så vises den i stedet for emojien.
// ─────────────────────────────────────────────────────────────────────────────

// ── Runde 1: Sandt eller AI-sludder? (begge hold svarer samtidig) ──
export interface Claim {
  id: string;
  text: string;
  truth: boolean;
  explain: string;
  emoji: string;
  /** Prompt til billedgeneratoren (vises også på skærmen, ligesom i 2023). */
  prompt: string;
}

export const ROUND1: Claim[] = [
  {
    id: 'r1-octopus',
    text: 'En blæksprutte har tre hjerter.',
    truth: true,
    explain: 'Ét hjerte pumper blodet rundt i kroppen, og to små hjerter pumper det gennem gællerne. Og blodet er blåt!',
    emoji: '🐙❤️❤️❤️',
    prompt: 'A cheerful cartoon octopus proudly showing three glowing hearts drawn on its chest, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-goldfish',
    text: 'En guldfisk kan kun huske noget i tre sekunder.',
    truth: false,
    explain: 'Guldfisk kan huske ting i flere måneder. Man kan endda lære dem små tricks!',
    emoji: '🐠🧠',
    prompt: 'A goldfish in a fishbowl wearing tiny glasses and reading a thick book, looking very clever, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-wombat',
    text: 'Wombatter laver firkantede lorte.',
    truth: true,
    explain: 'Wombatten fra Australien laver små lorte-terninger. Forskerne tror, det er så de ikke triller væk!',
    emoji: '🐾💩🧊',
    prompt: 'A cute wombat proudly looking at a neat little stack of brown cube-shaped poops like building blocks, funny colorful children’s book illustration, no text',
  },
  {
    id: 'r1-penguin',
    text: 'Pingviner kan flyve – men kun baglæns.',
    truth: false,
    explain: 'Pingviner kan slet ikke flyve. Men under vandet bruger de vingerne til at "flyve" afsted.',
    emoji: '🐧✈️',
    prompt: 'A penguin trying very hard to fly backwards with tiny flapping wings while other penguins watch confused, funny colorful children’s book illustration, no text',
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
    id: 'r1-wall',
    text: 'Man kan se Den Kinesiske Mur fra Månen.',
    truth: false,
    explain: 'Muren er meget lang, men alt for smal. Fra Månen kan man slet ikke se den med det blotte øje.',
    emoji: '🧱🌕🔭',
    prompt: 'An astronaut standing on the Moon squinting through binoculars at the Earth, trying to spot something tiny, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-shark',
    text: 'Hajer har levet på Jorden længere end træer.',
    truth: true,
    explain: 'Hajer har været her i ca. 450 millioner år. De første træer kom først for ca. 385 millioner år siden.',
    emoji: '🦈🌳',
    prompt: 'A friendly old shark with reading glasses and a walking cane next to a tiny baby tree sapling, colorful children’s book illustration, no text',
  },
  {
    id: 'r1-camel',
    text: 'En kamel har vand i puklen.',
    truth: false,
    explain: 'Puklen er fyldt med fedt – ikke vand. Fedtet er kamelens madpakke, når der ikke er noget at spise.',
    emoji: '🐫💧',
    prompt: 'A camel in the desert whose hump is drawn like a big water tank with a little tap, funny colorful children’s book illustration, no text',
  },
];

/** Ekstra påstande, hvis I vil have flere (kopiér op i ROUND1). */
export const ROUND1_EXTRA: Claim[] = [
  {
    id: 'r1-eiffel',
    text: 'Eiffeltårnet bliver højere om sommeren.',
    truth: true,
    explain: 'Jern udvider sig, når det bliver varmt. Tårnet kan vokse op til ca. 15 centimeter!',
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

// ── Runde 2: Emoji-gåden (buzzer) ──
export interface EmojiPuzzle {
  emojis: string[];
  category: string;
  answer: string;
}

export const ROUND2: EmojiPuzzle[] = [
  { emojis: ['🦁', '👑'], category: 'Film', answer: 'Løvernes Konge' },
  { emojis: ['⛏️', '🟩', '🧟'], category: 'Spil', answer: 'Minecraft' },
  { emojis: ['❄️', '👸', '⛄'], category: 'Film', answer: 'Frost' },
  { emojis: ['🐟', '🔍'], category: 'Film', answer: 'Find Nemo' },
  { emojis: ['🧽', '🟨', '👖'], category: 'Tegnefilm', answer: 'SvampeBob Firkant' },
  { emojis: ['🧙‍♂️', '⚡', '👓'], category: 'Film og bøger', answer: 'Harry Potter' },
  { emojis: ['🍄', '👨', '🔧'], category: 'Spil', answer: 'Super Mario' },
  { emojis: ['🍫', '🏭', '🎫'], category: 'Film og bøger', answer: 'Charlie og chokoladefabrikken' },
  { emojis: ['🐉', '🏋️', '❓'], category: 'Film', answer: 'Sådan træner du din drage' },
  { emojis: ['🦆', '💰', '🏊'], category: 'Tegneserie', answer: 'Joakim von And' },
];

export const ROUND2_EXTRA: EmojiPuzzle[] = [
  { emojis: ['🧸', '🍯'], category: 'Tegnefilm', answer: 'Peter Plys' },
  { emojis: ['🐼', '🥋'], category: 'Film', answer: 'Kung Fu Panda' },
  { emojis: ['🦖', '🏝️'], category: 'Film', answer: 'Jurassic Park' },
  { emojis: ['🚀', '👨‍🚀', '🌕'], category: 'Historie', answer: 'Månelandingen' },
];

// ── Runde 3: Kube-quizzen (3D) – hvert felt har et børne- og et voksenspørgsmål ──
export interface MCQ {
  q: string;
  /** Fire svarmuligheder. Rækkefølgen blandes på skærmen. */
  options: [string, string, string, string];
  /** Index (0–3) i `options` for det rigtige svar. */
  correct: number;
  fact?: string;
}
export interface Cube {
  value: number;
  kids: MCQ;
  adults: MCQ;
}
export interface Category {
  name: string;
  icon: string;
  color: string;
  cubes: Cube[];
}

export const ROUND3: Category[] = [
  {
    name: 'Dyr',
    icon: '🐾',
    color: '#4ce0a0',
    cubes: [
      {
        value: 100,
        kids: { q: 'Hvor mange ben har en edderkop?', options: ['6', '8', '10', '12'], correct: 1 },
        adults: { q: 'Hvor mange ben har en hummer – kloerne medregnet?', options: ['6', '8', '10', '12'], correct: 2 },
      },
      {
        value: 200,
        kids: { q: 'Hvad hedder en ko-unge?', options: ['Et føl', 'En kalv', 'Et lam', 'En hvalp'], correct: 1 },
        adults: {
          q: 'Hvilket dyr har de største øjne i hele dyreriget?',
          options: ['Elefanten', 'Blåhvalen', 'Kæmpeblæksprutten', 'Strudsen'],
          correct: 2,
          fact: 'Kæmpeblækspruttens øjne kan være lige så store som en fodbold!',
        },
      },
      {
        value: 300,
        kids: { q: 'Hvilket dyr er det største, der nogensinde har levet?', options: ['T-rex', 'Blåhvalen', 'Mammutten', 'Giraffen'], correct: 1 },
        adults: { q: 'En ko har én mave med flere kamre. Hvor mange?', options: ['2', '3', '4', '6'], correct: 2 },
      },
    ],
  },
  {
    name: 'Rummet',
    icon: '🚀',
    color: '#a66bff',
    cubes: [
      {
        value: 100,
        kids: { q: 'Hvilken planet kaldes "den røde planet"?', options: ['Mars', 'Jupiter', 'Venus', 'Saturn'], correct: 0 },
        adults: { q: 'Hvor mange planeter er der i vores solsystem?', options: ['7', '8', '9', '10'], correct: 1 },
      },
      {
        value: 200,
        kids: {
          q: 'Hvem var den første person, der gik på Månen?',
          options: ['Neil Armstrong', 'Buzz Lightyear', 'Elon Musk', 'Andreas Mogensen'],
          correct: 0,
        },
        adults: {
          q: 'Hvad hedder den første dansker i rummet?',
          options: ['Tycho Brahe', 'Andreas Mogensen', 'Ole Rømer', 'Niels Bohr'],
          correct: 1,
        },
      },
      {
        value: 300,
        kids: { q: 'Hvad er Solen?', options: ['En planet', 'En måne', 'En stjerne', 'En komet'], correct: 2 },
        adults: {
          q: 'Hvor lang tid tager det lyset fra Solen at nå Jorden?',
          options: ['8 sekunder', '8 minutter', '8 timer', '8 dage'],
          correct: 1,
        },
      },
    ],
  },
  {
    name: 'AI og robotter',
    icon: '🤖',
    color: '#3ddcff',
    cubes: [
      {
        value: 100,
        kids: {
          q: 'Hvad står AI for på dansk?',
          options: ['Alle Is’er', 'Kunstig intelligens', 'Automatisk ishockey', 'Aber i Indien'],
          correct: 1,
        },
        adults: { q: 'Hvilket år kom ChatGPT ud?', options: ['2019', '2020', '2022', '2023'], correct: 2 },
      },
      {
        value: 200,
        kids: {
          q: 'Hvad kalder man beskeden, man skriver til en AI for at få den til at lave noget?',
          options: ['En pude', 'En pixel', 'En pølse', 'En prompt'],
          correct: 3,
        },
        adults: {
          q: 'Hvad hed computeren, der i 1997 slog verdensmesteren i skak, Garry Kasparov?',
          options: ['Watson', 'Deep Blue', 'AlphaGo', 'HAL 9000'],
          correct: 1,
        },
      },
      {
        value: 300,
        kids: {
          q: 'Hvad skal en AI bruge for at blive klog?',
          options: ['Gulerødder', 'Masser af eksempler', 'En pegepind', 'En lur'],
          correct: 1,
        },
        adults: {
          q: 'Ordet "robot" kommer fra tjekkisk. Hvad betyder det oprindeligt?',
          options: ['Maskine', 'Metalmand', 'Tvangsarbejde', 'Tjener'],
          correct: 2,
        },
      },
    ],
  },
  {
    name: 'Nytår',
    icon: '🎆',
    color: '#ffd23f',
    cubes: [
      {
        value: 100,
        kids: {
          q: 'Hvad spiser man traditionelt i Danmark ved midnat nytårsaften?',
          options: ['Risalamande', 'Æbleskiver', 'Kransekage', 'Pebernødder'],
          correct: 2,
        },
        adults: { q: 'Hvilket land fejrer nytår allerførst?', options: ['Japan', 'New Zealand', 'Australien', 'Kiribati'], correct: 3 },
      },
      {
        value: 200,
        kids: { q: 'Hvad hopper man ned fra, når klokken slår tolv?', options: ['Et tag', 'En stol', 'En hest', 'En trampolin'], correct: 1 },
        adults: {
          q: 'Hvilket ur slår tolv i radio og tv, når Danmark går ind i det nye år?',
          options: ['Big Ben', 'Rådhusuret i København', 'Vor Frue Kirke', 'Domkirken i Aarhus'],
          correct: 1,
        },
      },
      {
        value: 300,
        kids: {
          q: 'Hvem holder tale i fjernsynet den 31. december klokken 18?',
          options: ['Statsministeren', 'Julemanden', 'Kongen', 'Borgmesteren'],
          correct: 2,
        },
        adults: { q: 'Hvor mange ringe er der i en klassisk kransekage?', options: ['12', '15', '18', '24'], correct: 2 },
      },
    ],
  },
];
