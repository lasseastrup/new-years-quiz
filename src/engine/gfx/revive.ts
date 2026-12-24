import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  WHEN THE GRAPHICS CARD FORGETS. A driver that restarts, a computer that has
//  slept, a very long and hot evening: then everything on the card is gone, and
//  the browser gives us a new, empty one. three.js sends the meshes and the
//  textures again by itself. But pictures that were drawn on the card once and
//  for all (what gold reflects, the paint on a floor) are only there. Whoever has
//  such a picture says here how to draw it again.
//
//  What the family sees in the meantime is in ui/faint.ts.
// ─────────────────────────────────────────────────────────────────────────────

interface Known {
  renderer: THREE.WebGLRenderer;
  again: () => void;
}
const known = new Map<THREE.WebGLRenderTarget, Known>();

/** `again` draws the picture once more, if the card loses it. (Forgotten when the picture is thrown out.) */
export function remember(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget, again: () => void): void {
  known.set(target, { renderer, again });
  const gone = () => {
    known.delete(target);
    target.removeEventListener('dispose', gone);
  };
  target.addEventListener('dispose', gone);
}

/** A picture that is drawn once, by `make` – and once more if it gets lost. */
export function keep(renderer: THREE.WebGLRenderer, make: () => THREE.WebGLRenderTarget): THREE.WebGLRenderTarget {
  const target = make();
  remember(renderer, target, () => {
    // Materials all over the place know the old one, so that gets what's behind the
    // new one on the card. (They may be cubes with many sizes: not easy to copy.)
    // The new one is only an empty shell after that, and must not be thrown out.
    const fresh = make();
    const { properties } = renderer;
    Object.assign(properties.get(target) as object, properties.get(fresh));
    Object.assign(properties.get(target.texture) as object, properties.get(fresh.texture));
  });
  return target;
}

/** The card is back: everything that was only drawn once is drawn again. */
export function revive(renderer: THREE.WebGLRenderer): void {
  for (const k of [...known.values()]) {
    if (k.renderer !== renderer) continue;
    try {
      k.again();
    } catch (err) {
      console.warn('Et billede kunne ikke tegnes igen', err);
    }
  }
}
