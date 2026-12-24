import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT NOBODY SEES NEEDN'T BE DRAWN. A figure has a nose, buttons and laces,
//  and every single one of them costs as much as a house: once in the picture,
//  once in the shadows and once more in the ice. From the stand it's only the
//  picture that counts.
// ─────────────────────────────────────────────────────────────────────────────

const at = new THREE.Vector3();
/** How big a piece is where it stands. */
function size(m: THREE.Mesh): number {
  if (!m.geometry.boundingSphere) m.geometry.computeBoundingSphere();
  m.getWorldScale(at);
  return m.geometry.boundingSphere!.radius * Math.max(at.x, at.y, at.z);
}

/** Small things (and everything in `none`) cast no shadows. */
export function fewShadows(root: THREE.Object3D, min = 0.3, none?: ReadonlySet<THREE.Object3D>): void {
  root.updateMatrixWorld(true);
  root.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh && m.castShadow && (none?.has(m) || size(m) < min)) m.castShadow = false;
  });
}

/** The pieces that are too small to be seen in rough ice. (Not those with something bigger hanging on them.) */
export function tiny(root: THREE.Object3D, max = 0.45): THREE.Mesh[] {
  root.updateMatrixWorld(true);
  const out: THREE.Mesh[] = [];
  const big = (o: THREE.Object3D): boolean => ((o as THREE.Mesh).isMesh && size(o as THREE.Mesh) >= max) || o.children.some(big);
  root.traverse((o) => void ((o as THREE.Mesh).isMesh && !big(o) && out.push(o as THREE.Mesh)));
  return out;
}
