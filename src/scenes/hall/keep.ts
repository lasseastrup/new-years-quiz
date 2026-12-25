import type * as THREE from 'three';
import type { Show } from '../../engine/show.ts';
import { disposeObject } from '../../engine/textures.ts';
import { ArcadeView } from '../../games/arcade/view.ts';
import { GameHall } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Mød holdene", the rules and the board of round 1 all take place in the same
//  hall. So nobody pulls it down in between: the scene that leaves lets go of
//  it, and the scene that comes in takes it over as it stands. The picture just
//  goes on, and nobody has to wait for anything to be built.
//
//  If the next scene has no use for it (a game, the trailer …), it's cleared
//  away the moment that scene is up.
// ─────────────────────────────────────────────────────────────────────────────

export interface Stay {
  view: ArcadeView;
  hall: GameHall;
  /** What belongs to the hall itself. Everything else in the scene is thrown out when somebody new comes in. */
  own: Set<THREE.Object3D>;
}

let empty: { stay: Stay; timer: number; tidy?: () => void } | null = null;

function clear(s: Stay): void {
  s.hall.dispose();
  s.view.dispose();
}

/**
 * Into the hall. `kept` = it was standing already, just as the last scene left
 * it (the sheets, the lights, and where its camera was).
 */
export function enterHall(show: Show, o: { covered: boolean }): Stay & { kept: boolean } {
  const old = empty;
  empty = null;
  if (old) {
    window.clearTimeout(old.timer);
    const { stay, tidy } = old;
    if (stay.hall.covered === o.covered) {
      const { view } = stay;
      const out = view.scene.children.filter((c) => !stay.own.has(c));
      for (const c of out) c.removeFromParent();
      // (a shader is thrown away with the last thing that uses it, and most of what
      // comes in needs the same ones: so the old things aren't let go of until then)
      window.setTimeout(() => {
        tidy?.();
        for (const c of out) disposeObject(c);
      }, 6000);
      view.beforeRender = null;
      view.photo = null;
      // (the host has jumped back from the middle of the unveiling)
      if (o.covered && stay.hall.machines.some((m) => !m.covered)) stay.hall.covered = true;
      show.stage.view = view;
      return { ...stay, kept: true };
    }
    tidy?.();
    clear(stay);
  }
  const view = new ArcadeView(show.stage.renderer);
  const hall = new GameHall(view, show.stage.renderer, o);
  show.stage.view = view;
  return { view, hall, own: new Set(view.scene.children), kept: false };
}

/** Out of it again (in the scene's `exit`). `tidy` clears away what you brought with you: later, when nobody needs it. */
export function leaveHall(s: Stay, tidy?: () => void): void {
  if (empty) {
    window.clearTimeout(empty.timer);
    empty.tidy?.();
    clear(empty.stay);
  }
  // (the next scene is up before the browser gets to this)
  const timer = window.setTimeout(() => {
    empty = null;
    tidy?.();
    clear(s);
  }, 0);
  empty = { stay: s, timer, tidy };
}
