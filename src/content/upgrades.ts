// ─────────────────────────────────────────────────────────────────────────────
//  OPGRADERINGERNE – i runde 2 bliver spillepladen vildere for hvert felt, der
//  spilles. Den får "KAOS-PAKKEN": alt det, der hører til en nytårsaften, dukker
//  op i tivoliet rundt om den.
//  Rækkefølgen er vigtig: der kommer én for hvert felt, der er spillet, og et par
//  gange to på én gang (der er 15 felter og 18 opgraderinger). Den sidste på
//  listen skal blive stående til sidst.
//  `id` bruges i koden – ret kun i `name` og `joke`.
// ─────────────────────────────────────────────────────────────────────────────

export interface Upgrade {
  id: string;
  icon: string;
  name: string;
  /** Kurt siger: "<name>! <joke>" */
  joke: string;
}

export const BOARD2_UPGRADES: Upgrade[] = [
  { id: 'bomb', icon: '🎉', name: 'Kæmpe-bordbombe', joke: 'Den plejer at stå på et bord. Vi har ikke et bord, der er stort nok.' },
  { id: 'kransekage', icon: '🎂', name: 'Kransekage', joke: 'Nogen har taget en bid af den. Det var ikke mig. Krummerne er bare … pynt.' },
  { id: 'train', icon: '🚂', name: 'Nytårstoget', joke: 'Alle mand om bord! Næste stop: 2027.' },
  { id: 'chairs', icon: '🪑', name: 'Hoppestole', joke: 'I aften skal alle hoppe ned fra en stol. Stolene er allerede begyndt at øve sig.' },
  { id: 'airballoon', icon: '🎈', name: 'Kæmpeballoner', joke: 'Jeg har pustet hele 2027 op. Nu er jeg lidt svimmel.' },
  { id: 'wheel', icon: '🎡', name: 'Pariserhjul', joke: 'Det drejer så langsomt, at man kan nå at spise tre is på én tur.' },
  { id: 'cod', icon: '🐟', name: 'Nytårstorsk', joke: 'De fandt ud af, hvad der var til middag. Så tog de flugten.' },
  { id: 'glasses', icon: '🥂', name: 'Glastårn', joke: 'Tredive glas oven på hinanden. Nu må ingen nyse!' },
  { id: 'champagne', icon: '🍾', name: 'Børnebobler', joke: 'Pas på proppen! Den har ikke kørekort.' },
  { id: 'crystal', icon: '🧊', name: 'Isterninger', joke: 'Felterne er blevet til isterninger. Perfekt til børnebobler.' },
  { id: 'moon', icon: '🥽', name: 'Månebriller', joke: 'Selv månen har fået sikkerhedsbriller på. Husk også jeres egne i aften!' },
  { id: 'butler', icon: '🐯', name: 'Robotbutler', joke: 'Han snubler over tigertæppet hver eneste gang. Samme procedure som sidste år!' },
  { id: 'clock', icon: '🕗', name: 'Nytårsuret', joke: 'Det viser, hvad klokken er lige nu. Og hvem har sat en cykel op på toppen? Nytårsløjer!' },
  { id: 'ufo', icon: '🛸', name: 'UFO', joke: 'De er kommet helt fra Mars for at se showet. Hils pænt!' },
  { id: 'dragon', icon: '🐉', name: 'Nytårsdrage', joke: 'En drage! Bare rolig, den er sød. Den spiser kun fyrværkeri.' },
  { id: 'disco', icon: '🕺', name: 'Diskokugle', joke: 'Nu er hele sneen et dansegulv. Pas på, det er glat!' },
  { id: 'giant', icon: '🤖', name: 'Kæmpe-Kurt', joke: 'Endelig! Et hologram af mig. I størrelse XXXL.' },
  { id: 'rocket', icon: '🚀', name: 'Kæmperaketten', joke: 'Verdens største raket. Vi tænder den, når runden er slut!' },
];

/** What Kurt says when an upgrade is installed. */
export const upgradeLine = (u: Upgrade): string => `${u.name}! ${u.joke}`;
