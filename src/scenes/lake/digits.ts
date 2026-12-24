import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import { lettering, rims } from '../../engine/gfx/letters.ts';
import { bulbs, BULBS } from '../../games/final/bulbs.ts';
import { ICE } from './chairs.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE LAST TEN SECONDS. Every second is a number of solid gold, as tall as a
//  house, that falls out of the sky and lands on the one before it. It hits the
//  ice exactly when it's that many seconds to midnight: so one can shout it.
// ─────────────────────────────────────────────────────────────────────────────

/** How tall they are, and where they land. */
export const TALL_AS = 12.4;
export const HERE = new THREE.Vector3(-4.2, ICE, -21);
/** Seconds they're on their way down, and from how high. */
const FALL = 0.44;
const FROM = 52;

export class Digits {
  readonly root = new THREE.Group();
  /** One has just landed (and what was there before is in pieces). */
  onHit: ((n: number, was: THREE.Object3D | null) => void) | null = null;
  private readonly all = new Map<number, THREE.Group>();
  private last: number | null = null;
  private t = 0;

  /** `gold` = what the gold has to mirror. */
  constructor(gold: THREE.Texture) {
    this.root.position.copy(HERE);
    this.root.rotation.y = 0.14;
    this.root.name = 'digits';
    this.metal = new THREE.MeshStandardMaterial({ color: '#ffb52e', metalness: 1, roughness: 0.2, envMap: gold, envMapIntensity: 0.95 });
  }
  private readonly metal: THREE.MeshStandardMaterial;

  /** Make them (one at a time: `breathe` lets the picture move in between). */
  async build(breathe: () => Promise<void>): Promise<void> {
    for (let n = 10; n > 0; n--) {
      const g = new THREE.Group();
      const o = { height: TALL_AS, depth: 0.24, bevel: 0.05, weight: 700 };
      const mesh = new THREE.Mesh(lettering(String(n), o), this.metal);
      enableShadows(mesh);
      const z = (0.24 * 0.5 + 0.02) * (TALL_AS / 0.7);
      const lamps = bulbs(rims(String(n), 0.95, o).map(([x, y], i) => ({ x, y, z, n: i })), 0.2, '#ffd9a0');
      g.add(mesh, lamps);
      g.visible = false;
      this.root.add(g);
      this.all.set(n, g);
      await breathe();
    }
  }

  /** `left` = seconds to midnight. */
  update(left: number, dt: number): void {
    this.t += dt;
    BULBS.uTime.value = this.t * 2.2;
    const here = left > 0 && left <= 10 ? Math.ceil(left) : null;
    if (here !== this.last) {
      const was = this.last === null ? null : this.all.get(this.last) ?? null;
      this.last = here;
      if (here !== null) this.onHit?.(here, was);
    }
    for (const [n, g] of this.all) {
      const high = left - n;
      if (n === here) {
        const u = -high;
        g.visible = true;
        g.position.y = 0;
        // (heavy, but not quite as stiff as it looks)
        const s = 0.17 * Math.exp(-u * 8) * Math.cos(u * 27);
        g.scale.set(1 + s * 0.55, 1 - s, 1 + s * 0.55);
        g.rotation.z = 0.02 * Math.exp(-u * 5) * Math.sin(u * 31) * (n % 2 ? 1 : -1);
      } else if (high > 0 && high < FALL && n <= 10) {
        const k = 1 - high / FALL;
        g.visible = true;
        g.position.y = FROM * (1 - k * k);
        g.scale.set(0.93, 1.12, 0.93);
        g.rotation.z = 0.12 * (1 - k) * (n % 2 ? 1 : -1);
      } else g.visible = false;
    }
  }
}
