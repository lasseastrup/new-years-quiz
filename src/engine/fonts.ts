import '../styles/fonts.css';

// ─────────────────────────────────────────────────────────────────────────────
//  Letters for things that are printed. A canvas doesn't wait for a font: it
//  just uses another one. So load what you're going to write with first.
// ─────────────────────────────────────────────────────────────────────────────

/** An old newspaper's name. */
export const FONT_GOTHIC = 'UnifrakturMaguntia, serif';
/** Headlines (900, or italic 700). */
export const FONT_HEAD = '"Playfair Display", Georgia, serif';
/** What's in the paper (400 and 700). */
export const FONT_BOOK = '"Old Standard TT", Georgia, "Times New Roman", serif';
/** The wild west. */
export const FONT_WEST = 'Rye, Georgia, serif';
/** The film (700, capitals only). */
export const FONT_FILM = 'Cinzel, Georgia, serif';

/** `fonts`: as a canvas wants them, without a size ("900 \"Playfair Display\""). Never fails: then there's a plainer font. */
export async function fontsReady(...fonts: string[]): Promise<void> {
  await Promise.allSettled(fonts.map((f) => document.fonts.load(f.replace(/^((?:italic )?\d+) /, '$1 48px '), 'Aæ')));
}
