// ─────────────────────────────────────────────────────────────────────────────
//  OPGRADERINGERNE – spillepladen bliver vildere for hvert felt, der spilles.
//  Runde 1 starter som et gråt 2023-dias. Runde 2 får "KAOS-PAKKEN".
//  Rækkefølgen er vigtig: én opgradering pr. felt (25 felter pr. runde).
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
  { id: 'shine', icon: '✨', name: 'Glimmer', joke: 'Alting glimter nu. Også ting, der ikke burde.' },
  { id: 'confetti', icon: '🎉', name: 'Konfettikanon', joke: 'Konfettikanonen er ladt. Pas på øjnene!' },
  { id: 'bass', icon: '🔊', name: 'Mere bas', joke: 'Bum. Bum. Bum. Naboerne er blevet advaret.' },
  { id: 'glow', icon: '💡', name: 'Neonlys', joke: 'Jeg fandt lyskontakten. Og så skruede jeg helt op.' },
  { id: 'stars', icon: '🌌', name: 'Stjernehimmel', joke: 'Tusindvis af stjerner. Håndplukket af en robot.' },
  { id: 'float', icon: '🎈', name: 'Svævende felter', joke: 'Jeg har slukket lidt for tyngdekraften. Kun lidt.' },
  { id: 'neon', icon: '🔆', name: 'Neonskilte', joke: 'Ligesom i Las Vegas. Bare uden kasinoet.' },
  { id: 'beams', icon: '🔦', name: 'Lyskastere', joke: 'Nu ligner det et rigtigt tv-show. Vink til kameraet!' },
  { id: 'holo', icon: '💿', name: 'Hologram-felter', joke: 'De skinner som de allersjældneste samlekort.' },
  { id: 'tilt', icon: '📐', name: 'Dybde', joke: 'Nu kan pladen læne sig. Jeg øver mig på 3D.' },
  { id: 'fireworks', icon: '🎆', name: 'Fyrværkeri', joke: 'Det er nytår. Så er det tilladt.' },
  { id: 'synth', icon: '🌆', name: 'Retro-tilstand', joke: 'Velkommen til 1985. Hvor er min walkman?' },
  { id: 'trail', icon: '☄️', name: 'Kometmarkør', joke: 'Markøren kører nu på raketbrændstof.' },
  { id: 'rainbow', icon: '🦄', name: 'Regnbuekanter', joke: 'En enhjørning har godkendt den her opdatering.' },
  { id: 'deep', icon: '🕶️', name: '3D-briller', joke: 'Hov! Pladen vælter ind i skærmen. Den tredje dimension banker på!' },
];

export const BOARD2_UPGRADES: Upgrade[] = [
  { id: 'aurora', icon: '🌌', name: 'Nordlys', joke: 'Jeg har lånt nordlyset fra Grønland. Det skal afleveres i morgen.' },
  { id: 'shooting', icon: '🌠', name: 'Stjerneskud', joke: 'Husk at ønske jer noget. Jeg ønsker mig et større grafikkort.' },
  { id: 'fireworks', icon: '🎆', name: 'Dobbelt fyrværkeri', joke: 'Dobbelt så meget fyrværkeri. Hunden er gået ind under sofaen.' },
  { id: 'lasers', icon: '🟢', name: 'Lasershow', joke: 'Pjuu, pjuu! Bare rolig – de er kun til pynt.' },
  { id: 'moon', icon: '🌕', name: 'Kæmpemåne', joke: 'Jeg har pustet månen op. Den var lidt flad.' },
  { id: 'disco', icon: '🪩', name: 'Diskokugle', joke: 'Alle sammen op og danse! Det giver ingen point … men alligevel.' },
  { id: 'rainbow', icon: '🌈', name: 'Regnbuekuber', joke: 'Kuberne skifter farve. De kan ikke bestemme sig.' },
  { id: 'confetti', icon: '🎊', name: 'Konfetti-sne', joke: 'Sneen er blevet til konfetti. Nu er det rigtigt festvejr.' },
  { id: 'city', icon: '🏙️', name: 'Dansende by', joke: 'Hele byen danser med. Selv rådhuset.' },
  { id: 'planets', icon: '🪐', name: 'Planeter', joke: 'Jeg har flyttet et par planeter tættere på. For udsigtens skyld.' },
  { id: 'nebula', icon: '💫', name: 'Stjernetåge', joke: 'En kæmpe sky af rumstøv. Jeg har ikke tid til at støvsuge.' },
  { id: 'balloons', icon: '🎈', name: 'Balloner', joke: 'Tusind balloner. Nogen skal puste dem op. Ikke mig.' },
  { id: 'grid', icon: '🟪', name: 'Neongulv', joke: 'Sneen er skiftet ud med neon. Det er ikke nær så koldt.' },
  { id: 'whales', icon: '🐋', name: 'Rumhvaler', joke: 'Hvaler i rummet. Det giver ingen mening. Derfor er det sjovt.' },
  { id: 'rings', icon: '💍', name: 'Portaler', joke: 'Hvor fører de hen? Ingen anelse. Så lad være med at gå igennem dem.' },
  { id: 'giant', icon: '🤖', name: 'Kæmpe-Kurt', joke: 'Endelig! Et hologram af mig. I størrelse XXXL.' },
  { id: 'meteors', icon: '☄️', name: 'Meteorregn', joke: 'Bare rolig. De lander langt væk. Tror jeg.' },
  { id: 'galaxy', icon: '🌀', name: 'Galakse', joke: 'Jeg har hentet en hel galakse. Den var på tilbud.' },
  { id: 'dragon', icon: '🐉', name: 'Nytårsdrage', joke: 'En drage! Bare rolig, den er sød. Den spiser kun fyrværkeri.' },
  { id: 'crystal', icon: '💎', name: 'Krystalkuber', joke: 'Kuberne er nu af krystal. Ingen fedtede fingre, tak.' },
  { id: 'float', icon: '🫧', name: 'Vægtløshed', joke: 'Tyngdekraften er slået helt fra. Hold godt fast i sofaen!' },
  { id: 'blackhole', icon: '🕳️', name: 'Sort hul', joke: 'Et sort hul! Det suger alt til sig. Ligesom en støvsuger.' },
  { id: 'warp', icon: '🚀', name: 'Lyshastighed', joke: 'Vi flyver med lysets hastighed. Spænd sikkerhedsselen!' },
  { id: 'rainbowsky', icon: '🦄', name: 'Regnbuehimmel', joke: 'Himlen har spist alt for meget slik.' },
  { id: 'max', icon: '🤯', name: 'ALT PÅ MAX', joke: 'Alt er skruet helt op. Min blæser lyder som en flyvemaskine.' },
];

/** What Kurt says when an upgrade is installed. */
export const upgradeLine = (u: Upgrade): string => `${u.name}! ${u.joke}`;
