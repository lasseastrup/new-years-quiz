import * as THREE from 'three';
import { cone } from '../../figures/shapes.ts';
import { stripeTex } from '../kit.ts';
import type { KedeMood } from './face.ts';
import { Kedezilla } from './kedezilla.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What's left of KEDEZILLA when the boring has gone out of it: somebody small
//  in all colours, with a party hat, who only wanted to join in. From then on
//  it's a guest like everybody else, and turns up in the scenes that follow.
// ─────────────────────────────────────────────────────────────────────────────

/** Everything it had been eating. */
export const COLOURS = ['#ff2f55', '#ff8a00', '#ffd23f', '#17c964', '#1f7bff', '#a45bff', '#ff3d9a'];
/** How big it is now (of the monster: it's about nine units tall). */
export const SMALL = 0.19;
export const HAT_Y = 10.1;

/** A party hat, as big as it has to be. */
function partyHat(): THREE.Group {
  const g = new THREE.Group();
  const map = stripeTex(['#ff2f55', '#ffd23f', '#21c7ff'], 4, 'd');
  const paper = new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.3, roughness: 0.55 });
  const hat = new THREE.Mesh(cone(3.5, 8.6, 40).translate(0, 4.3, 0), paper);
  const gold = new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#a86a00', emissiveIntensity: 0.5, roughness: 0.4 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.45, 0.42, 10, 40).rotateX(Math.PI / 2), gold);
  const ball = new THREE.Mesh(new THREE.IcosahedronGeometry(1.25, 3), gold);
  ball.position.y = 8.8;
  g.add(hat, rim, ball);
  g.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  return g;
}

/** Give it a hat. (It goes away with the monster.) */
export function hatOn(k: Kedezilla): THREE.Group {
  const hat = partyHat();
  hat.position.set(0.8, HAT_Y, 1.9);
  hat.rotation.z = -0.13;
  k.head.add(hat);
  return hat;
}

/** It has never done this before. `beat` = beats since the music began. */
export function dance(k: Kedezilla, beat: number): void {
  const s = Math.sin(beat * Math.PI);
  k.speed = 14;
  k.to.side = s * 0.24;
  k.to.twist = Math.sin(beat * Math.PI * 0.5) * 0.4;
  k.to.crouch = 1 + Math.abs(Math.cos(beat * Math.PI)) * 3.4;
  k.to.tilt = -s * 0.3;
  k.hands[0].set(-10, 24 + s * 9, 8);
  k.hands[1].set(10, 24 - s * 9, 8);
  k.tail.swing = 0.6;
  k.tail.speed = 5;
}

/**
 * The little one as a guest in another scene. `parent` has to be something that
 * isn't moved or turned (its slides live in the world): place `root`.
 */
export class LittleKede {
  readonly kede: Kedezilla;
  /** It dances to the music (otherwise it stands and looks). */
  dancing = false;

  constructor(parent: THREE.Object3D, size = SMALL) {
    const k = (this.kede = new Kedezilla(parent));
    k.root.scale.setScalar(size);
    k.scales.paintAll(COLOURS.map((c) => new THREE.Color(c)));
    k.ink.value = 1;
    k.to.core = 0;
    k.hands[0].set(-9, 12, 9);
    k.hands[1].set(9, 12, 9);
    k.face.set('happy');
    k.settle();
    hatOn(k);
  }
  get root(): THREE.Object3D {
    return this.kede.root;
  }
  mood(m: KedeMood): void {
    this.kede.face.set(m);
  }
  /** Both arms up, and a hop. */
  cheer(): void {
    this.kede.hands[0].set(-9, 34, 6);
    this.kede.hands[1].set(9, 34, 6);
    this.kede.shove(0.6);
  }
  update(dt: number, beat: number | null): void {
    if (this.dancing) dance(this.kede, beat ?? performance.now() / 500);
    this.kede.update(dt);
  }
  dispose(): void {
    this.kede.dispose();
  }
}
