import type * as THREE from 'three';
import type { CamRig } from '../../engine/camrig.ts';
import type { World3D } from '../../engine/world.ts';
import type { FieldBox } from '../tivoli/boxes.ts';
import type { Fair } from '../tivoli/fair.ts';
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

/** The board of round 1: five machines in the arcade. (The camera stands still while it's lent out.) */
export interface HallHome extends Home {
  rects(): Spot[];
  /** Has this field been played? */
  used(s: Spot): boolean;
  /** Blurred and dark, with something in front of it. */
  dim(on: boolean): void;
  /** Something has taken a bite of it. (The mark stays for the rest of the round.) */
  bite(s: Spot): void;
  /** Show or hide the fields (the headings stay). */
  fields(on: boolean): void;
  /** What a field looks like right now, as something that fills the box it's put in. */
  face(s: Spot): HTMLElement;
  /** Knock the whole picture about: pixels to the side and down. */
  jolt(x: number, y: number): void;
  /** Turn all the machines and the lights in the hall off, or on again. (It takes a moment.) */
  power(on: boolean): void;
}

/** One of the glass boxes on the board of round 2. */
export interface Cube {
  key: string;
  col: number;
  row: number;
  box: FieldBox;
  /** (the box's own: everything in it hangs on it) */
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  /** Where it belongs, and which way it looks there. */
  home: THREE.Vector3;
  yaw: number;
  /** The colour of its category. */
  color: string;
  used: boolean;
}

/** The board of round 2: the fair on the ice. (The family has gone out to the sides while it's lent out.) */
export interface CubeHome extends Home {
  readonly world: World3D;
  readonly rig: CamRig;
  /** Where the camera is when they choose a field, and what it looks at. */
  readonly eye: THREE.Vector3;
  readonly aim: THREE.Vector3;
  /** Where Kurt stands. */
  readonly kurt: THREE.Vector3;
  cubes(): Cube[];
  readonly fair: Fair;
  /** Take a box over from the board (or give it back). */
  hold(c: Cube, on: boolean): void;
  /** The meter, out of the way. */
  meter(on: boolean): void;
  /** This is his mother's favourite field from now on. */
  favourite(c: Cube): void;
}
