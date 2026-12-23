import type { TeamId } from '../config.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  How everybody in the family looks in the games. Alle vælger selv i "Mød
//  holdene" – her står, hvad man kan vælge imellem, og hvordan man ser ud, hvis
//  man ikke når det.
// ─────────────────────────────────────────────────────────────────────────────

export const SKINS = ['#ffd9bd', '#f6c19b', '#e2a074', '#b87547', '#8a5230', '#5d3620', '#8fe08a', '#8fc7ff', '#d9a3ff'] as const;
export const HAIR_COLORS = ['#3a2417', '#6e4020', '#b5702c', '#f0c35a', '#c8471f', '#1b1b24', '#dfe3ee', '#ff5fa8', '#37c8ff', '#58dd6a', '#8a5bff'] as const;
export const COLORS = ['#ff4b5c', '#ff8a1f', '#ffd02e', '#7bd23f', '#1fb67a', '#25c4dd', '#3d7bff', '#7a52f4', '#e052d6', '#ff7fb2', '#8a5a34', '#f3f5fb', '#2b2f45'] as const;

export const HATS = [
  { id: 'none', name: 'Ingen hat', emoji: '🚫' },
  { id: 'nisse', name: 'Nissehue', emoji: '🎅' },
  { id: 'fest', name: 'Festhat', emoji: '🎉' },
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
  { id: 'rensdyr', name: 'Rensdyrgevir', emoji: '🦌' },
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
  { id: 'jul', name: 'Julesweater', emoji: '🎄' },
  { id: 'helt', name: 'Superheltekappe', emoji: '🦸' },
  { id: 'smoking', name: 'Smoking', emoji: '🤵' },
  { id: 'kjole', name: 'Prikket kjole', emoji: '👗' },
  { id: 'rumdragt', name: 'Rumdragt', emoji: '🚀' },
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

/** Det, man kan lave om på sin figur, i den rækkefølge det står på skærmen. */
export const PARTS = [
  { id: 'hat', name: 'Hat', icon: '🎩' },
  { id: 'outfit', name: 'Tøj', icon: '👕' },
  { id: 'color', name: 'Tøjets farve', icon: '🎨' },
  { id: 'face', name: 'Øjne', icon: '👀' },
  { id: 'extra', name: 'Pynt', icon: '🕶️' },
  { id: 'hair', name: 'Hår', icon: '💇' },
  { id: 'hairColor', name: 'Hårfarve', icon: '🌈' },
  { id: 'skin', name: 'Hud', icon: '✋' },
] as const;
export type PartId = (typeof PARTS)[number]['id'];

const COLOR_NAMES = ['Rød', 'Orange', 'Gul', 'Lime', 'Grøn', 'Turkis', 'Blå', 'Lilla', 'Pink', 'Lyserød', 'Brun', 'Hvid', 'Sort'];
const HAIR_NAMES = ['Mørkebrun', 'Brun', 'Lysebrun', 'Blond', 'Rød', 'Sort', 'Grå', 'Pink', 'Blå', 'Grøn', 'Lilla'];
const SKIN_NAMES = ['', '', '', '', '', '', 'Marsmand', 'Isbjerg', 'Bolsje'];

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
  face: FACES,
  extra: EXTRAS,
  hair: HAIRS,
  hairColor: swatches(HAIR_COLORS, HAIR_NAMES),
  skin: swatches(SKINS, SKIN_NAMES),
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

/** Sådan ser man ud, hvis man ikke vælger selv (efter plads på holdet). */
const DEFAULTS: Record<TeamId, Look[]> = {
  kids: [
    { skin: 0, hair: 'pigget', hairColor: 2, hat: 'propel', face: 'glad', extra: 'none', outfit: 'helt', color: 3 },
    { skin: 0, hair: 'rottehaler', hairColor: 3, hat: 'krone', face: 'vipper', extra: 'fregner', outfit: 'vinger', color: 8 },
    { skin: 0, hair: 'langt', hairColor: 1, hat: 'enhjorning', face: 'store', extra: 'none', outfit: 'kjole', color: 5 },
    { skin: 0, hair: 'kort', hairColor: 3, hat: 'viking', face: 'fraek', extra: 'none', outfit: 'dino', color: 4 },
    { skin: 1, hair: 'krollet', hairColor: 0, hat: 'pirat', face: 'glad', extra: 'none', outfit: 'striber', color: 1 },
  ],
  adults: [
    { skin: 0, hair: 'page', hairColor: 1, hat: 'fest', face: 'vipper', extra: 'none', outfit: 'jul', color: 0 },
    { skin: 0, hair: 'kort', hairColor: 0, hat: 'hojhat', face: 'glad', extra: 'moustache', outfit: 'smoking', color: 6 },
    { skin: 0, hair: 'hestehale', hairColor: 3, hat: 'trold', face: 'store', extra: 'briller', outfit: 'jetpack', color: 7 },
    { skin: 1, hair: 'knold', hairColor: 4, hat: 'cowboy', face: 'sej', extra: 'none', outfit: 'overall', color: 2 },
  ],
};

export function defaultLook(team: TeamId, index: number): Look {
  const list = DEFAULTS[team];
  return { ...list[index % list.length] };
}

const any = <T>(list: readonly T[]): T => list[Math.floor(Math.random() * list.length)];

/** "Overrask mig!" */
export function randomLook(): Look {
  return {
    skin: Math.random() < 0.8 ? Math.floor(Math.random() * 6) : 6 + Math.floor(Math.random() * 3),
    hair: any(HAIRS).id,
    hairColor: Math.floor(Math.random() * HAIR_COLORS.length),
    hat: any(HATS.slice(1)).id,
    face: any(FACES).id,
    extra: Math.random() < 0.4 ? 'none' : any(EXTRAS).id,
    outfit: any(OUTFITS).id,
    color: Math.floor(Math.random() * COLORS.length),
  };
}
