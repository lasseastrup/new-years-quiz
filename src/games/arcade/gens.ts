import type { TrackName } from '../../engine/audio.ts';
import type { LookId } from '../../remote/protocol.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE LOOKS. The show is drawn as well as tonight's computer can – but the host
//  can let it be done by one from 1980 instead, or by somebody with a pencil (on
//  the phone, under Kaos; names and jokes are in content/kaos.ts). The games know
//  how to dress for it (DRESS); everywhere else the finished picture is changed
//  (magi/looks.ts).
// ─────────────────────────────────────────────────────────────────────────────

/** Every look the style shader can make (the number is its `case` in style.ts). */
export const STYLE: Record<LookId, number> = {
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
};
export type StyleName = LookId;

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

/** What else an old computer can't do. */
export interface Machine {
  /** Frames per second of the picture (0 = as many as possible). */
  fps: number;
  /** How old the sound is: 0 = as new, 1 = a beeping calculator. */
  crush: number;
  /** The games' own tune gives way to one from its time. */
  music?: TrackName;
}
const TODAY: Machine = { fps: 0, crush: 0 };
const MACHINES: Partial<Record<StyleName, Machine>> = {
  powerpoint: { fps: 12, crush: 1, music: 'lounge' },
  onebit: { fps: 24, crush: 0.95, music: 'chiptune' },
  gameboy: { fps: 30, crush: 0.8, music: 'chiptune' },
  eightbit: { fps: 0, crush: 0.6, music: 'chiptune' },
  crt: { fps: 0, crush: 0.3, music: 'chiptune' },
};
export const machine = (look: StyleName): Machine => MACHINES[look] ?? TODAY;
