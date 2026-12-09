// ─────────────────────────────────────────────────────────────────────────────
//  OPGRADERINGERNE – spillepladen bliver vildere for hvert felt, der spilles.
//  Runde 1 starter som et gråt 2023-dias. Runde 2 får "KAOS-PAKKEN": ting,
//  dyr og planeter, der dukker op i verdenen rundt om spillepladen.
//  Rækkefølgen er vigtig: én opgradering pr. felt (runde 1 har 20 felter,
//  runde 2 har 18). Den sidste i hver liste skal blive stående til sidst.
//  `id` bruges i koden – ret kun i `name` og `joke`.
// ─────────────────────────────────────────────────────────────────────────────

export interface Upgrade {
  id: string;
  icon: string;
  name: string;
  /** Kurt siger: "<name>! <joke>" */
  joke: string;
}

export const BOARD1_UPGRADES: Upgrade[] = [
  { id: 'color', icon: '🎨', name: 'Farver', joke: 'Nu med 16 millioner farver. Jeg har talt dem.' },
  { id: 'font', icon: '🔤', name: 'Sjov skrifttype', joke: 'Arial er sendt på pension. Den var også ret træt.' },
  { id: 'round', icon: '🟣', name: 'Runde hjørner', joke: 'Nu kan ingen slå sig på de skarpe hjørner.' },
  { id: 'emoji', icon: '😎', name: 'Emojis', joke: 'Et billede siger mere end tusind ord. En emoji siger bare … sej.' },
  { id: 'fill', icon: '🖌️', name: 'Farvede felter', joke: 'Jeg har malet alle felterne. Med en meget lille pensel.' },
  { id: 'shadow', icon: '🌑', name: 'Skygger', joke: 'Med skygger ser alting 37 procent vigtigere ud.' },
  { id: 'gold', icon: '🪙', name: 'Guld-point', joke: 'Pointene er nu lavet af guld. Lidt. Næsten. Nej.' },
  { id: 'bg', icon: '🌀', name: 'Levende baggrund', joke: 'Baggrunden har drukket tre kopper kaffe.' },
  { id: 'music', icon: '🎵', name: 'Musik', joke: 'Komponeret af en AI. Undskyld på forhånd.' },
  { id: 'cursor', icon: '🦘', name: 'Hoppende markør', joke: 'Markøren har lært at hoppe. Den er meget stolt.' },
  { id: 'confetti', icon: '🎉', name: 'Konfettikanon', joke: 'Konfettikanonen er ladt. Pas på øjnene!' },
  { id: 'bass', icon: '🔊', name: 'Mere bas', joke: 'Bum. Bum. Bum. Naboerne er blevet advaret.' },
  { id: 'glow', icon: '💡', name: 'Neonlys', joke: 'Jeg fandt lyskontakten. Og så skruede jeg helt op.' },
  { id: 'stars', icon: '🌌', name: 'Stjernehimmel', joke: 'Tusindvis af stjerner. Håndplukket af en robot.' },
  { id: 'beams', icon: '🔦', name: 'Lyskastere', joke: 'Nu ligner det et rigtigt tv-show. Vink til kameraet!' },
  { id: 'tilt', icon: '📐', name: 'Dybde', joke: 'Nu kan pladen læne sig. Jeg øver mig på 3D.' },
  { id: 'fireworks', icon: '🎆', name: 'Fyrværkeri', joke: 'Det er nytår. Så er det tilladt.' },
  { id: 'synth', icon: '🌆', name: 'Retro-tilstand', joke: 'Velkommen til 1985. Hvor er min walkman?' },
  { id: 'rainbow', icon: '🦄', name: 'Regnbuekanter', joke: 'En enhjørning har godkendt den her opdatering.' },
  { id: 'deep', icon: '🕶️', name: '3D-briller', joke: 'Hov! Pladen vælter ind i skærmen. Den tredje dimension banker på!' },
];

export const BOARD2_UPGRADES: Upgrade[] = [
  { id: 'snowman', icon: '⛄', name: 'Kæmpesnemand', joke: 'Han hedder Bent, og han er lavet af ægte computersne. Vink til ham!' },
  { id: 'tree', icon: '🎄', name: 'Nytårstræ', joke: 'Juletræet ville ikke gå hjem efter jul. Så nu er det et nytårstræ.' },
  { id: 'penguins', icon: '🐧', name: 'Pingviner', joke: 'Fem pingviner med festhatte. De har danset kædedans siden juleaften.' },
  { id: 'presents', icon: '🎁', name: 'Gavebjerg', joke: 'Et helt bjerg af gaver. Og nej, I må ikke ryste dem.' },
  { id: 'airballoon', icon: '🎈', name: 'Luftballon', joke: 'Den er fyldt med varm luft. Lidt ligesom mig.' },
  { id: 'moon', icon: '🌕', name: 'Kæmpemåne', joke: 'Jeg har pustet månen op. Den var lidt flad.' },
  { id: 'wheel', icon: '🎡', name: 'Pariserhjul', joke: 'Det drejer så langsomt, at man kan nå at spise tre is på én tur.' },
  { id: 'train', icon: '🚂', name: 'Nytårstoget', joke: 'Alle mand om bord! Næste stop: 2027.' },
  { id: 'champagne', icon: '🍾', name: 'Børnebobler', joke: 'Pas på proppen! Den har ikke kørekort.' },
  { id: 'crystal', icon: '💎', name: 'Krystalkuber', joke: 'Kuberne er nu af krystal. Ingen fedtede fingre, tak.' },
  { id: 'whales', icon: '🐋', name: 'Rumhvaler', joke: 'Hvaler i rummet. Det giver ingen mening. Derfor er det sjovt.' },
  { id: 'carousel', icon: '🎠', name: 'Karrusel', joke: 'Hestene løber rundt og rundt. De er aldrig kommet nogen vegne.' },
  { id: 'clock', icon: '🕛', name: 'Nytårsuret', joke: 'Det viser, hvad klokken er lige nu. Er det snart midnat?' },
  { id: 'ufo', icon: '🛸', name: 'UFO', joke: 'De er kommet helt fra Mars for at se showet. Hils pænt!' },
  { id: 'dragon', icon: '🐉', name: 'Nytårsdrage', joke: 'En drage! Bare rolig, den er sød. Den spiser kun fyrværkeri.' },
  { id: 'planets', icon: '🪐', name: 'Planeter', joke: 'Jeg har flyttet et par planeter tættere på. For udsigtens skyld.' },
  { id: 'giant', icon: '🤖', name: 'Kæmpe-Kurt', joke: 'Endelig! Et hologram af mig. I størrelse XXXL.' },
  { id: 'rocket', icon: '🚀', name: 'Kæmperaketten', joke: 'Verdens største raket. Vi tænder den, når runden er slut!' },
];

/** What Kurt says when an upgrade is installed. */
export const upgradeLine = (u: Upgrade): string => `${u.name}! ${u.joke}`;
