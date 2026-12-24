import type { Home } from './surprise.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What the two boards lend to the surprises.
// ─────────────────────────────────────────────────────────────────────────────

/** A field or a heading: where it is now, in the picture (1920 × 1080). Row 0 is the headings. */
export interface Spot {
  x: number;
  y: number;
  w: number;
  h: number;
  row: number;
  col: number;
}

/** The flat board of round 1. */
export interface FlatHome extends Home {
  rects(): Spot[];
  /** Has this field been played? */
  used(s: Spot): boolean;
  /** Blurred and dark, with something in front of it. */
  dim(on: boolean): void;
  /** Something has taken a bite of it. (The mark stays for the rest of the round.) */
  bite(s: Spot): void;
  /** Show or hide the fields (the headings stay). */
  fields(on: boolean): void;
  /** A copy of what a field looks like right now, and the classes its parent needs to look that way. */
  face(s: Spot): HTMLElement;
  look(): string;
  /** Knock the whole board about: pixels to the side and down. */
  jolt(x: number, y: number): void;
}
