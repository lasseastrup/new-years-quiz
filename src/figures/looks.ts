import type { TeamId } from '../config.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  How everybody in the family looks in the games. I "Mød holdene" vælger alle
//  tre ting selv: en hat, noget tøj og en farve. Resten – hår, øjne, briller og
//  skæg – står længere nede (HER ER FAMILIEN), sammen med det, man har på, hvis
//  man ikke når at vælge.
// ─────────────────────────────────────────────────────────────────────────────

export const SKINS = ['#ffd9bd', '#f6c19b', '#e2a074', '#b87547', '#8a5230', '#5d3620', '#8fe08a', '#8fc7ff', '#d9a3ff'] as const;
export const HAIR_COLORS = ['#3a2417', '#6e4020', '#b5702c', '#f0c35a', '#c8471f', '#1b1b24', '#dfe3ee', '#ff5fa8', '#37c8ff', '#58dd6a', '#8a5bff'] as const;
export const COLORS = ['#ff4b5c', '#ff8a1f', '#ffd02e', '#7bd23f', '#1fb67a', '#25c4dd', '#3d7bff', '#7a52f4', '#e052d6', '#ff7fb2', '#8a5a34', '#f3f5fb', '#2b2f45'] as const;

export const HATS = [
  { id: 'none', name: 'Ingen hat', emoji: '🚫' },
  { id: 'fest', name: 'Festhat', emoji: '🎉' },
  { id: 'raket', name: 'Nytårsraket', emoji: '🚀' },
  { id: 'kransekage', name: 'Kransekage', emoji: '🍩' },
  { id: 'krone', name: 'Krone', emoji: '👑' },
  { id: 'viking', name: 'Vikingehjelm', emoji: '🪓' },
  { id: 'trold', name: 'Troldmandshat', emoji: '🧙' },
  { id: 'pirat', name: 'Pirathat', emoji: '🏴‍☠️' },
  { id: 'propel', name: 'Propelkasket', emoji: '🚁' },
  { id: 'astro', name: 'Rumhjelm', emoji: '👩‍🚀' },
  { id: 'kok', name: 'Kokkehue', emoji: '👨‍🍳' },
  { id: 'enhjorning', name: 'Enhjørningehorn', emoji: '🦄' },
  { id: 'kat', name: 'Katteører', emoji: '🐱' },
  { id: 'kanin', name: 'Kaninører', emoji: '🐰' },
  { id: 'hojhat', name: 'Høj hat', emoji: '🎩' },
  { id: 'cowboy', name: 'Cowboyhat', emoji: '🤠' },
  { id: 'horebof', name: 'Høretelefoner', emoji: '🎧' },
  { id: 'bae', name: 'Bæ-hat', emoji: '💩' },
  { id: 'kage', name: 'Lagkage med lys', emoji: '🎂' },
  { id: 'blomster', name: 'Blomsterkrans', emoji: '🌸' },
  { id: 'ufo', name: 'Svævende ufo', emoji: '🛸' },
  { id: 'and', name: 'Badeand', emoji: '🦆' },
] as const;
export type HatId = (typeof HATS)[number]['id'];

export const HAIRS = [
  { id: 'kort', name: 'Kort hår', emoji: '💇' },
  { id: 'pigget', name: 'Pigget hår', emoji: '🦔' },
  { id: 'krollet', name: 'Krøller', emoji: '➰' },
  { id: 'afro', name: 'Afro', emoji: '☁️' },
  { id: 'page', name: 'Pagehår', emoji: '🍄' },
  { id: 'langt', name: 'Langt hår', emoji: '🌊' },
  { id: 'rottehaler', name: 'Rottehaler', emoji: '🎀' },
  { id: 'hestehale', name: 'Hestehale', emoji: '🐴' },
  { id: 'knold', name: 'Knold', emoji: '🧶' },
  { id: 'fletninger', name: 'Fletninger', emoji: '🥨' },
  { id: 'hanekam', name: 'Hanekam', emoji: '🐓' },
  { id: 'skaldet', name: 'Skaldet', emoji: '🥚' },
] as const;
export type HairId = (typeof HAIRS)[number]['id'];

export const FACES = [
  { id: 'glad', name: 'Glade øjne', emoji: '😊' },
  { id: 'store', name: 'Store øjne', emoji: '🥺' },
  { id: 'fraek', name: 'Fræk', emoji: '😏' },
  { id: 'sej', name: 'Sej', emoji: '😠' },
  { id: 'vipper', name: 'Øjenvipper', emoji: '😍' },
  { id: 'robot', name: 'Robotøjne', emoji: '🤖' },
] as const;
export type FaceId = (typeof FACES)[number]['id'];

export const EXTRAS = [
  { id: 'none', name: 'Ingenting', emoji: '🚫' },
  { id: 'briller', name: 'Briller', emoji: '👓' },
  { id: 'solbriller', name: 'Solbriller', emoji: '😎' },
  { id: 'stjernebriller', name: 'Stjernebriller', emoji: '🤩' },
  { id: 'klap', name: 'Klap for øjet', emoji: '🏴‍☠️' },
  { id: 'moustache', name: 'Moustache', emoji: '🥸' },
  { id: 'skaeg', name: 'Fuldskæg', emoji: '🧔' },
  { id: 'fregner', name: 'Fregner', emoji: '🍓' },
  { id: 'klovn', name: 'Klovnenæse', emoji: '🤡' },
  { id: 'maske', name: 'Heltemaske', emoji: '🦸' },
] as const;
export type ExtraId = (typeof EXTRAS)[number]['id'];

export const OUTFITS = [
  { id: 'striber', name: 'Stribet trøje', emoji: '👕' },
  { id: 'glimmer', name: 'Glitterjakke', emoji: '✨' },
  { id: 'helt', name: 'Superheltekappe', emoji: '🦸' },
  { id: 'smoking', name: 'Smoking', emoji: '🤵' },
  { id: 'kjole', name: 'Prikket kjole', emoji: '👗' },
  { id: 'rumdragt', name: 'Rumdragt', emoji: '👨‍🚀' },
  { id: 'dino', name: 'Dinodragt', emoji: '🦖' },
  { id: 'vinger', name: 'Sommerfuglevinger', emoji: '🦋' },
  { id: 'jetpack', name: 'Jetpack', emoji: '🔥' },
  { id: 'overall', name: 'Overalls', emoji: '👖' },
  { id: 'ridder', name: 'Ridderrustning', emoji: '⚔️' },
  { id: 'hoodie', name: 'Hættetrøje', emoji: '🧥' },
] as const;
export type OutfitId = (typeof OUTFITS)[number]['id'];

export interface Look {
  skin: number;
  hair: HairId;
  hairColor: number;
  hat: HatId;
  face: FaceId;
  extra: ExtraId;
  outfit: OutfitId;
  color: number;
}

/** De tre ting, man selv vælger, i den rækkefølge det står på skærmen. */
export const PARTS = [
  { id: 'hat', name: 'Hat', icon: '🎩' },
  { id: 'outfit', name: 'Tøj', icon: '👕' },
  { id: 'color', name: 'Farve', icon: '🎨' },
] as const;
export type PartId = (typeof PARTS)[number]['id'];

const COLOR_NAMES = ['Rød', 'Orange', 'Gul', 'Lime', 'Grøn', 'Turkis', 'Blå', 'Lilla', 'Pink', 'Lyserød', 'Brun', 'Hvid', 'Sort'];

export interface Option {
  id?: string;
  name: string;
  emoji?: string;
  color?: string;
}
const swatches = (colors: readonly string[], names: string[]): Option[] => colors.map((color, i) => ({ color, name: names[i] ?? '' }));

/** Alt, hvad man kan vælge imellem. */
export const OPTIONS: Record<PartId, readonly Option[]> = {
  hat: HATS,
  outfit: OUTFITS,
  color: swatches(COLORS, COLOR_NAMES),
};

/** Which option a look has chosen for a part. */
export function choice(look: Look, part: PartId): number {
  const v = look[part];
  return typeof v === 'number' ? v : Math.max(0, OPTIONS[part].findIndex((o) => o.id === v));
}

/** The same look with another option for a part. */
export function withChoice(look: Look, part: PartId, index: number): Look {
  return { ...look, [part]: OPTIONS[part][index].id ?? index };
}

/**
 * HER ER FAMILIEN, i samme rækkefølge som i config.ts. Hud, hår, øjne og pynt er
 * noget, man bare har; hat, tøj og farve er det, man starter med, når der skal
 * vælges. (skin, hairColor og color er numre i listerne øverst, og 0 er den første.)
 */
const DEFAULTS: Record<TeamId, Look[]> = {
  kids: [
    { skin: 0, hair: 'pigget', hairColor: 2, hat: 'propel', face: 'glad', extra: 'none', outfit: 'helt', color: 3 },
    { skin: 0, hair: 'rottehaler', hairColor: 3, hat: 'krone', face: 'vipper', extra: 'fregner', outfit: 'vinger', color: 8 },
    { skin: 0, hair: 'langt', hairColor: 1, hat: 'enhjorning', face: 'store', extra: 'none', outfit: 'kjole', color: 5 },
    { skin: 0, hair: 'kort', hairColor: 3, hat: 'viking', face: 'fraek', extra: 'none', outfit: 'dino', color: 4 },
    { skin: 1, hair: 'krollet', hairColor: 0, hat: 'pirat', face: 'glad', extra: 'none', outfit: 'striber', color: 1 },
  ],
  adults: [
    { skin: 0, hair: 'page', hairColor: 1, hat: 'fest', face: 'vipper', extra: 'none', outfit: 'glimmer', color: 0 },
    { skin: 0, hair: 'kort', hairColor: 0, hat: 'hojhat', face: 'glad', extra: 'moustache', outfit: 'smoking', color: 6 },
    { skin: 0, hair: 'hestehale', hairColor: 3, hat: 'trold', face: 'store', extra: 'briller', outfit: 'jetpack', color: 7 },
    { skin: 1, hair: 'knold', hairColor: 4, hat: 'cowboy', face: 'sej', extra: 'none', outfit: 'overall', color: 2 },
  ],
};

export function defaultLook(team: TeamId, index: number): Look {
  const list = DEFAULTS[team];
  return { ...list[index % list.length] };
}

/** A look from an older version of the show: whatever isn't here any more becomes what this person starts with. */
export function mended(old: Partial<Look>, base: Look): Look {
  const one = <T extends string>(list: readonly { id: T }[], v: unknown, or: T): T => list.find((o) => o.id === v)?.id ?? or;
  const nr = (list: readonly unknown[], v: unknown, or: number) => (typeof v === 'number' && v in list ? v : or);
  return {
    skin: nr(SKINS, old.skin, base.skin),
    hair: one<HairId>(HAIRS, old.hair, base.hair),
    hairColor: nr(HAIR_COLORS, old.hairColor, base.hairColor),
    hat: one<HatId>(HATS, old.hat, base.hat),
    face: one<FaceId>(FACES, old.face, base.face),
    extra: one<ExtraId>(EXTRAS, old.extra, base.extra),
    outfit: one<OutfitId>(OUTFITS, old.outfit, base.outfit),
    color: nr(COLORS, old.color, base.color),
  };
}

const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** "Overrask mig!" – the three things one chooses oneself, and never what one has on already. */
export function surpriseLook(now: Look): Look {
  const other = <T extends string>(list: readonly { id: T }[], old: T): T => any(list.filter((o) => o.id !== old && o.id !== 'none')).id;
  return {
    ...now,
    hat: other<HatId>(HATS, now.hat),
    outfit: other<OutfitId>(OUTFITS, now.outfit),
    color: (now.color + 1 + Math.floor(Math.random() * (COLORS.length - 1))) % COLORS.length,
  };
}
