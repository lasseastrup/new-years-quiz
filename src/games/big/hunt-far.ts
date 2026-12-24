import * as THREE from 'three';
import { mergeGeometries, mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import { quality } from '../../engine/gfx/quality.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: what nobody can see needn't be drawn. Four cameras look at the
//  same field, so everything costs four times. Fur outside a picture is skipped
//  (nobody else does that), fur far away gets fewer layers, and the smallest
//  parts of whoever is at the other end of the field stay away.
// ─────────────────────────────────────────────────────────────────────────────

const { lerp, smoothstep } = THREE.MathUtils;
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

/** Is any of a ball with this middle and this radius in the picture? */
function inSight(cam: THREE.Camera, at: THREE.Vector3, r: number): boolean {
  const p = v1.copy(at).applyMatrix4(cam.matrixWorldInverse);
  const e = cam.projectionMatrix.elements;
  const beyond = (side: number, k: number) => (Math.abs(side) * k + p.z) / Math.hypot(k, 1) > r;
  return p.z < r && !beyond(p.x, e[0]) && !beyond(p.y, e[5]);
}

/** Layers that are left of the thickest fur at the other end of the field. */
const FEW = 7;

/**
 * Fur is the same skin drawn up to 24 times. While there are four pictures
 * (`on`) every camera gets as many layers as it can tell apart, and none when it
 * looks elsewhere. `reach` = how far furry arms and tails can get from where
 * they're fastened.
 */
export class ThinFur {
  on = false;

  constructor(root: THREE.Object3D, reach: number) {
    root.traverse((o) => {
      const hair = o as THREE.InstancedMesh<THREE.BufferGeometry, THREE.Material>;
      // (fur that is culled has somebody looking after it already)
      if (!hair.isInstancedMesh || hair.frustumCulled || !hair.material.customProgramCacheKey().startsWith('fur|')) return;
      // the shader has to know the number of layers too, and Fur keeps that to itself: ask the way three.js does
      const shader = { uniforms: {} as Record<string, THREE.IUniform<number>>, vertexShader: '', fragmentShader: '' };
      hair.material.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, null as unknown as THREE.WebGLRenderer);
      const { uShells, uLen } = shader.uniforms;
      if (uShells) this.thin(hair, uShells, uLen?.value ?? 1, reach);
    });
  }

  private thin(hair: THREE.InstancedMesh, layers: THREE.IUniform<number>, long: number, reach: number): void {
    const most = layers.value;
    const geo = hair.geometry;
    if (!geo.boundingSphere) geo.computeBoundingSphere();
    // a limb changes its shape all the time, everything else is stiff
    const limb = hair.parent?.children[0].frustumCulled === false;
    const middle = limb ? new THREE.Vector3() : geo.boundingSphere!.center.clone();
    const r = limb ? reach : geo.boundingSphere!.radius + long;
    hair.onBeforeRender = (_r, _s, cam) => {
      v0.copy(middle).applyMatrix4(hair.matrixWorld);
      if (!inSight(cam, v0, r * hair.matrixWorld.getMaxScaleOnAxis())) {
        hair.count = 0;
        return;
      }
      const d = this.on ? v1.setFromMatrixPosition(cam.matrixWorld).distanceTo(v0) : 0;
      hair.count = layers.value = Math.round(lerp(most, Math.min(most, FEW), smoothstep(d, 18, 64)));
    };
  }
}

/**
 * A sleeve and its hand never come apart, so they're drawn as one: that's 32
 * calls less in a frame where everybody sees everybody. (The hand is made of
 * wool now. Nobody has noticed.)
 */
export function mendArms(arms: readonly THREE.Object3D[]): void {
  for (const arm of arms) {
    const [sleeve, hand, more] = arm.children as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>[];
    const plain = (m?: typeof sleeve) => m?.isMesh && m.material.vertexColors && !m.material.map && !m.material.metalness;
    if (more || !plain(sleeve) || !plain(hand)) continue;
    const both = [sleeve, hand].map((m) => {
      m.updateMatrix();
      const g = (m.geometry.index ? m.geometry.toNonIndexed() : m.geometry.clone()).applyMatrix4(m.matrix);
      for (const k of Object.keys(g.attributes)) if (!sleeve.geometry.attributes[k] || !hand.geometry.attributes[k]) g.deleteAttribute(k);
      return g;
    });
    const one = mergeVertices(mergeGeometries(both));
    for (const g of [...both, sleeve.geometry, hand.geometry]) g.dispose();
    hand.removeFromParent();
    sleeve.geometry = one;
    sleeve.position.set(0, 0, 0);
    sleeve.quaternion.identity();
    sleeve.scale.setScalar(1);
  }
}

/** Parts that look smaller than this (their radius for every unit they're away) aren't drawn. */
const CRUMB: Record<string, number> = { lav: 0.012, mellem: 0.009 };

/** The small parts of somebody or something that moves about. */
export class Crumbs {
  private readonly parts: { o: THREE.Object3D; r: number }[] = [];
  private readonly least = CRUMB[quality.tier.name] ?? 0.0065;

  constructor(private readonly root: THREE.Object3D) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const { geometry } = o as THREE.Mesh;
      if (!geometry) return;
      if (!geometry.boundingSphere) geometry.computeBoundingSphere();
      const r = geometry.boundingSphere!.radius * o.matrixWorld.getMaxScaleOnAxis();
      if (r < 0.45) this.parts.push({ o, r });
      // (a button throws no shadow that anybody would miss)
      if (r < 0.3) o.castShadow = false;
    });
  }

  /** For the camera that's about to take its picture. (`visible` belongs to whoever moves the figure, so this uses the layers.) */
  before(cam: THREE.Camera): void {
    const d = v0.setFromMatrixPosition(cam.matrixWorld).distanceTo(this.root.position);
    for (const { o, r } of this.parts) o.layers.mask = r < d * this.least ? 0 : 1;
  }

  /** Everything is there again. */
  all(): void {
    for (const { o } of this.parts) o.layers.mask = 1;
  }
}
