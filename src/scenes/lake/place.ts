import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import type { Show } from '../../engine/show.ts';
import { disposeObject } from '../../engine/textures.ts';
import { flameClock } from '../../games/worlds/fire.ts';
import { Lake, SPAN } from './lake.ts';
import { Mum } from './mum.ts';
import { PLACES } from './neighbours.ts';
import { Tower } from './tower.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE PLACE where the evening ends: the lake with the clock tower beside it.
//  The credits and midnight both happen here, and it goes over from the one to
//  the other: whoever comes next finds it as it was, without having to wait
//  while a forest is planted again.
// ─────────────────────────────────────────────────────────────────────────────

/** Behind these spans there are no trees: somebody is sitting there. */
const OPEN = Object.values(PLACES).map((i): [number, number] => [(i - 0.62) * SPAN, (i + 0.62) * SPAN]);

/** Where the moon hangs over the lake. */
const MOON = new THREE.Vector3(445, 405, -880);

export class Place {
  readonly lake: Lake;
  readonly tower: Tower;
  /** Somebody who came later, and stays. */
  mum: Mum | null = null;
  private readonly guests = new THREE.Group();
  /** What the clock shows (the real time, if nobody says anything else). */
  clock: () => Date = () => new Date();
  private t = 0;

  constructor(private readonly show: Show) {
    const w = show.stage.world;
    this.lake = new Lake(w, OPEN);
    this.tower = new Tower(w.renderer, CONFIG.year);
    this.enter();
    w.shadows(this.tower.root);
  }

  /** Into the world (once more). */
  enter(): void {
    const w = this.show.stage.world;
    w.content.add(this.lake.root, this.tower.root, this.guests);
    w.sky.material.uniforms.uAurora.value = 0.75;
    // (on the other side of the tower: there's room for it, and it mirrors itself in the ice)
    w.setMoon(MOON);
    w.pipe.rays.strength = 0.26;
  }

  get roots(): THREE.Object3D[] {
    return [this.lake.root, this.tower.root, this.guests];
  }

  /** The little one's mother: she's made the first time somebody asks for her. */
  mother(): Mum {
    return (this.mum ??= new Mum(this.guests));
  }

  update(dt: number): void {
    this.t += dt;
    flameClock(this.t);
    this.tower.time(this.clock());
    this.lake.update(dt);
    this.tower.update(dt);
    if (this.mum?.root.visible) this.mum.update(dt);
  }

  dispose(): void {
    for (const o of this.roots) o.removeFromParent();
    this.mum?.dispose();
    this.lake.dispose();
    this.tower.dispose();
  }
}

let kept: { place: Place; timer: number } | null = null;

/** The place as somebody has just left it, or a new one. */
export function takePlace(show: Show): Place {
  if (!kept) return new Place(show);
  window.clearTimeout(kept.timer);
  const { place } = kept;
  kept = null;
  place.enter();
  return place;
}

/** Somebody leaves: if nobody else comes, it's gone in a moment. (Call it in exit(): afterwards the world throws away whatever is in it.) */
export function leavePlace(place: Place): void {
  for (const o of place.roots) o.removeFromParent();
  kept = {
    place,
    timer: window.setTimeout(() => {
      place.dispose();
      for (const o of place.roots) disposeObject(o);
      kept = null;
    }, 3000),
  };
}
