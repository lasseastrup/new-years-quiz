import type { TrackName } from '../../engine/audio.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  GRAFIK-GENERATIONERNE – runde 1's store gennemgående joke. Spillene starter
//  med grafik som i et PowerPoint-dias, og MENS der bliver spillet, installerer
//  Kurt den næste generation. Efter syv felter er vi fremme ved i dag, og så
//  begynder kurveboldene i stedet (se twists.ts).
// ─────────────────────────────────────────────────────────────────────────────

/** Every look the style shader can make (the number is its `case` in style.ts). */
export const STYLE = {
  powerpoint: 0,
  onebit: 1,
  gameboy: 2,
  eightbit: 3,
  crt: 4,
  vector: 5,
  brown: 6,
  ultra: 7,
  heat: 8,
  ascii: 9,
  pencil: 10,
  bricks: 11,
  comic: 12,
} as const;
export type StyleName = keyof typeof STYLE;

/**
 * What the world itself must leave out for a look to be readable: old
 * computers had no glow and no backgrounds. `glow` 0–1 = lamps, light floors
 * and bloom; `hall` = the arcade around the game is there; `plain` = the floor
 * is this flat colour instead of light tiles.
 */
export const DRESS: Record<StyleName, { glow: number; hall: boolean; plain: string | null }> = {
  powerpoint: { glow: 0.06, hall: false, plain: '#a9a9b4' },
  onebit: { glow: 0.03, hall: false, plain: '#08080c' },
  gameboy: { glow: 0.05, hall: false, plain: '#8f9a86' },
  eightbit: { glow: 0.4, hall: true, plain: null },
  crt: { glow: 0.7, hall: true, plain: null },
  vector: { glow: 0.8, hall: true, plain: null },
  brown: { glow: 0.6, hall: true, plain: null },
  ultra: { glow: 1, hall: true, plain: null },
  heat: { glow: 0.35, hall: false, plain: null },
  ascii: { glow: 0.2, hall: false, plain: '#101014' },
  pencil: { glow: 0.05, hall: false, plain: '#b9b9b4' },
  bricks: { glow: 0.45, hall: true, plain: null },
  comic: { glow: 0.3, hall: true, plain: null },
};

export interface Gen {
  style: StyleName;
  /** Printed on screen: "GRAFIK 3.0". */
  version: string;
  year: string;
  name: string;
  /** Small print under the name. */
  joke: string;
  /** Frames per second of the picture (0 = as many as possible): old computers were slow. */
  fps: number;
  /** How old the sound is: 0 = as new, 1 = a beeping calculator. */
  crush: number;
  music: TrackName;
}

export const GENS: readonly Gen[] = [
  { style: 'powerpoint', version: '0.5', year: '2023', name: 'POWERPOINT', joke: 'Fire slags grå. Den femte kostede ekstra.', fps: 12, crush: 1, music: 'lounge' },
  { style: 'onebit', version: '1.0', year: '1980', name: 'SORT OG HVID', joke: 'Én bit. Det er ikke ret mange bits.', fps: 24, crush: 0.95, music: 'chiptune' },
  { style: 'gameboy', version: '2.0', year: '1989', name: 'LOMMESPIL', joke: 'Fire slags grøn. Batterier medfølger ikke.', fps: 30, crush: 0.8, music: 'chiptune' },
  { style: 'eightbit', version: '3.0', year: '1985', name: '8-BIT', joke: 'Hele 16 farver! Husk at puste i spillet først.', fps: 0, crush: 0.6, music: 'chiptune' },
  { style: 'crt', version: '4.0', year: '1992', name: '16-BIT', joke: 'Nu på et rigtigt tykt fjernsyn. Det vejer 40 kilo.', fps: 0, crush: 0.3, music: 'chiptune' },
  { style: 'vector', version: '5.0', year: '1999', name: 'NEON', joke: 'Sådan troede man, fremtiden ville se ud.', fps: 0, crush: 0, music: 'synthwave' },
  { style: 'brown', version: '6.0', year: '2008', name: 'HD', joke: 'Skarpere end nogensinde. Men hvorfor er alting brunt?', fps: 0, crush: 0, music: 'groove' },
  { style: 'ultra', version: '7.0', year: '2026', name: 'ULTRA', joke: 'Alle pixels. På én gang.', fps: 0, crush: 0, music: 'finale' },
];
export const LAST_GEN = GENS.length - 1;
