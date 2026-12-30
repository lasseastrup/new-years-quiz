import * as THREE from 'three';
import type { Figure } from '../../figures/figure.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATES: a blade that curls up at the toe, and two posts. They're put under
//  whatever the family has on its feet, slippers and rubber boots alike.
// ─────────────────────────────────────────────────────────────────────────────

/** How much taller they make you. */
const LIFT = 0.1;
let blade: THREE.BufferGeometry | null = null;
let steel: THREE.MeshStandardMaterial | null = null;

function shape(): THREE.BufferGeometry {
  if (blade) return blade;
  // seen from the side: x is along the foot (the toe is at +)
  const s = new THREE.Shape();
  s.moveTo(-0.2, -LIFT);
  s.lineTo(0.27, -LIFT);
  s.bezierCurveTo(0.42, -LIFT, 0.46, -0.03, 0.4, 0.03);
  s.bezierCurveTo(0.41, -0.04, 0.36, -0.06, 0.27, -0.062);
  s.lineTo(0.2, -0.062);
  s.lineTo(0.19, 0.03);
  s.lineTo(0.09, 0.03);
  s.lineTo(0.1, -0.062);
  s.lineTo(-0.07, -0.062);
  s.lineTo(-0.06, 0.03);
  s.lineTo(-0.16, 0.03);
  s.lineTo(-0.17, -0.062);
  s.lineTo(-0.2, -0.062);
  const g = new THREE.ExtrudeGeometry(s, { depth: 0.03, bevelEnabled: false, curveSegments: 7 });
  g.translate(0, 0, -0.015);
  // (the foot points along +z)
  g.rotateY(-Math.PI / 2);
  return (blade = g);
}

/** They keep them on for as long as they live. */
export function putSkates(f: Figure): void {
  steel ??= new THREE.MeshStandardMaterial({ color: '#dfe9f5', metalness: 1, roughness: 0.22, envMapIntensity: 1.8 });
  for (const i of [0, 1]) {
    const m = new THREE.Mesh(shape(), steel);
    m.name = 'skate';
    m.position.z = 0.02;
    f.shoe(i, m);
  }
}
/** … and so everything of theirs is this much higher up. */
export const SKATE_LIFT = LIFT;
