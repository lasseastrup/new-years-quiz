import * as THREE from 'three';
import { MAT_NOISE } from './materials.ts';
import { quality } from './quality.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Fur: the same skin drawn many times, each a little further out, with holes
//  between the hairs. Needs a geometry with `color` and `fur` (how long the
//  hair is, 0–1) at every point, as Clay makes them.
// ─────────────────────────────────────────────────────────────────────────────

export interface FurOpts {
  /** The longest hair (in the geometry's own units). */
  length: number;
  /** Hairs per unit. */
  density: number;
  /** Which way it hangs, and how much (in the geometry's own space). */
  droop?: THREE.Vector3;
  roughness?: number;
  /** Light shining through the tips from behind. */
  rim?: THREE.ColorRepresentation;
  rimK?: number;
  /** Tangled in locks (0 = like velvet, 1 = shaggy). */
  clumps?: number;
}

const SHELLS = [10, 16, 24, 32];
const tierShells = () => SHELLS[Math.min(3, ['lav', 'mellem', 'høj', 'ultra'].indexOf(quality.tier.name))];

/** Give it a body of clay, and it grows hair. Move and turn `root` as you like. */
export class Fur {
  readonly root = new THREE.Group();
  readonly skin: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly hair: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly uniforms: { uLen: THREE.IUniform<number>; uDroop: THREE.IUniform<THREE.Vector3>; uShells: THREE.IUniform<number> };

  constructor(geo: THREE.BufferGeometry, o: FurOpts) {
    const n = tierShells();
    this.uniforms = {
      uLen: { value: o.length },
      uDroop: { value: o.droop?.clone() ?? new THREE.Vector3(0, -0.35, 0) },
      uShells: { value: n },
    };
    // the skin is darker where there's hair on top of it: the shade between the hairs
    const under = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 });
    under.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute float fur;\nvarying float vFur;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFur = fur;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vFur;')
        .replace('#include <color_fragment>', '#include <color_fragment>\ndiffuseColor.rgb *= mix(1.0, 0.36, smoothstep(0.0, 0.15, vFur));')
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.42, 0.9, smoothstep(0.0, 0.1, vFur));');
    };
    under.customProgramCacheKey = () => 'fur-skin';
    this.skin = new THREE.Mesh(geo, under);
    this.skin.castShadow = this.skin.receiveShadow = true;
    const m = new THREE.MeshStandardMaterial({ vertexColors: true, color: '#ffffff', roughness: o.roughness ?? 0.72 });
    const rim = new THREE.Color(o.rim ?? '#ffe9cf').multiplyScalar(o.rimK ?? 0.5);
    const clumps = (o.clumps ?? 0.5).toFixed(2);
    const density = o.density.toFixed(2);
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms, { uRim: { value: rim } });
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nattribute float fur;\nuniform float uLen; uniform float uShells; uniform vec3 uDroop;\nvarying float vH; varying float vFur; varying vec3 vFurPos;')
        .replace(
          '#include <begin_vertex>',
          `vH = (float(gl_InstanceID) + 1.0) / uShells;
          vFur = fur;
          vFurPos = position;
          vec3 transformed = position + (normal * vH + uDroop * vH * vH) * uLen * fur;`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform vec3 uRim;\nvarying float vH; varying float vFur; varying vec3 vFurPos;\n${MAT_NOISE}\n${NOISE3}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            if (vFur < 0.03) discard;
            vec3 q = vFurPos * ${density};
            float lock = mNoise3(q * 0.16 + 7.0);
            float tuft = mNoise3(q * 0.42);
            vec3 c = floor(q);
            float hair = mHash3(c + 5.1);
            float tall = mix(1.0, 0.35 + 0.9 * lock * (0.5 + tuft), ${clumps}) * (0.45 + 0.55 * hair);
            // every hair stands on its own spot, and gets thinner towards the tip
            vec3 spot = 0.5 + (vec3(mHash3(c + 17.3), mHash3(c + 41.7), hair) - 0.5) * 0.55;
            if (length(fract(q) - spot) > 0.66 * (1.0 - pow(max(0.0, vH) / max(tall, 0.05), 1.6))) discard;
            diffuseColor.rgb *= mix(0.4, 1.32, pow(max(0.0, vH), 0.7)) * (0.9 + 0.2 * hair) * (0.9 + 0.2 * lock);
          }`,
        )
        .replace(
          '#include <opaque_fragment>',
          `{
            float f = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.2);
            outgoingLight += uRim * f * vH * (0.25 + 0.75 * diffuseColor.rgb);
          }
          #include <opaque_fragment>`,
        );
    };
    m.customProgramCacheKey = () => `fur|${clumps}|${density}`;
    this.hair = new THREE.InstancedMesh(geo, m, n);
    // the skin throws the shadow: the hair in the shadow map would cost as much as in the picture
    this.hair.userData.noCast = true;
    const id = new THREE.Matrix4();
    for (let i = 0; i < n; i++) this.hair.setMatrixAt(i, id);
    this.hair.receiveShadow = true;
    this.hair.frustumCulled = false;
    this.root.add(this.skin, this.hair);
  }
}

/** Noise in three dimensions (for hair, wood, stone …). */
export const NOISE3 = /* glsl */ `
  float mHash3(vec3 p) { p = fract(p * 0.1031); p += dot(p, p.zyx + 31.32); return fract((p.x + p.y) * p.z); }
  float mNoise3(vec3 p) {
    vec3 i = floor(p); vec3 f = fract(p); vec3 u = f * f * (3.0 - 2.0 * f);
    return mix(
      mix(mix(mHash3(i), mHash3(i + vec3(1.0, 0.0, 0.0)), u.x), mix(mHash3(i + vec3(0.0, 1.0, 0.0)), mHash3(i + vec3(1.0, 1.0, 0.0)), u.x), u.y),
      mix(mix(mHash3(i + vec3(0.0, 0.0, 1.0)), mHash3(i + vec3(1.0, 0.0, 1.0)), u.x), mix(mHash3(i + vec3(0.0, 1.0, 1.0)), mHash3(i + vec3(1.0, 1.0, 1.0)), u.x), u.y),
      u.z);
  }
`;
