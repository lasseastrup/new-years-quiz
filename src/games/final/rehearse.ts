import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  The first time the graphics card meets something, it has to fetch it: its
//  shape, its picture and its shader. That takes a moment, and the moment
//  mustn't be when a roller door goes up and everybody is looking. So
//  everything is drawn once while the curtain is still closed – also what is
//  hidden or out of sight – in a picture as big as a stamp.
// ─────────────────────────────────────────────────────────────────────────────

const lamp = (o: THREE.Object3D): boolean => (o as THREE.Light).isLight || o.children.some(lamp);

/**
 * All shadows are drawn with one and the same material, and its shader is only
 * picked anew when the next thing is of another kind (one of them, or a whole
 * row). So a cape that happens to be right behind a row of bulbs can ask for a
 * shader that nobody has needed yet. Here all the kinds there are come past,
 * too small to be seen: have them in the picture once, and throw them away.
 */
export function everyShadow(): { root: THREE.Group; dispose(): void } {
  const root = new THREE.Group();
  const geo = new THREE.BoxGeometry(0.01, 0.01, 0.01);
  const one = new THREE.MeshBasicMaterial();
  const both = new THREE.MeshBasicMaterial({ side: THREE.DoubleSide });
  const rows: THREE.InstancedMesh[] = [];
  // (0 = one of them, 1 = a row, 2 = a row in many colours; never two of a kind after each other)
  for (const [kind, mat] of [[1, one], [0, both], [1, both], [0, one], [2, one], [0, one], [2, both], [1, one]] as const) {
    let m: THREE.Mesh;
    if (kind) {
      const row = new THREE.InstancedMesh(geo, mat, 1);
      if (kind === 2) row.setColorAt(0, new THREE.Color());
      rows.push(row);
      m = row;
    } else m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.frustumCulled = false;
    root.add(m);
  }
  return {
    root,
    dispose: () => {
      root.removeFromParent();
      for (const x of [...rows, geo, one, both]) x.dispose();
    },
  };
}

export function rehearse(r: THREE.WebGLRenderer, scene: THREE.Scene, root: THREE.Object3D, cam: THREE.Camera): void {
  const hidden: THREE.Object3D[] = [];
  const culled: THREE.Object3D[] = [];
  root.traverse((o) => {
    // (another lamp would mean another set of shaders for everything)
    if (!o.visible && !lamp(o)) hidden.push(o);
    if (o.frustumCulled) culled.push(o);
  });
  for (const o of hidden) o.visible = true;
  for (const o of culled) o.frustumCulled = false;
  const kinds = everyShadow();
  scene.add(kinds.root);
  const was = r.getRenderTarget();
  // (shaders for a picture like the pipeline's own: see compileScene)
  const stamp = new THREE.WebGLRenderTarget(32, 18, { type: THREE.HalfFloatType });
  try {
    r.setRenderTarget(stamp);
    // (all shaders are set going at once – that's quicker than one at a time, as they turn up in the picture)
    r.compile(scene, cam);
    // (twice: the shadows' shaders go by the lamps in the picture before)
    r.render(scene, cam);
    r.render(scene, cam);
  } finally {
    r.setRenderTarget(was);
    stamp.dispose();
    kinds.dispose();
    for (const o of hidden) o.visible = false;
    for (const o of culled) o.frustumCulled = true;
  }
}
