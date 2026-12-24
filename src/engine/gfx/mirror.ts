import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { quality } from './quality.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A FLOOR ONE CAN SEE ONESELF IN: waxed parquet, a frozen lake. It stays the
//  material it was – light, shadows and all – and gets a mirror on top, stronger
//  the flatter one looks at it, and a little blurred, because no floor is glass.
//
//  Everything is drawn once more for it, upside down: put what's dear and can't
//  be seen in it anyway in `unmirrored`. On slow computers there's no mirror at
//  all, just the floor.
// ─────────────────────────────────────────────────────────────────────────────

export interface MirrorOpts {
  /** How much one sees in it from straight above, and along it (0–1). */
  straight?: number;
  along?: number;
  /** How blurred it is, more or less in pixels of a thousand. */
  blur?: number;
  /** GLSL that paints the floor: change `diffuseColor.rgb`, `mShine` (1 = as polished as it gets) and `mBend` (how the picture is bent); `vMw` is the place in the world. */
  paint?: string;
  /** Functions and uniforms that needs. */
  head?: string;
  uniforms?: Record<string, THREE.IUniform>;
  /** Tells two floors with different paint apart. */
  key?: string;
}

export class Mirror<M extends THREE.MeshStandardMaterial = THREE.MeshStandardMaterial> {
  /** Lay it down yourself: the geometry is a flat thing in x and y that looks towards +z. */
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, M>;
  /** What isn't drawn in it. */
  readonly unmirrored: THREE.Object3D[] = [];
  private readonly reflector: Reflector | null = null;
  private readonly u = { tMir: { value: null as THREE.Texture | null }, uMirM: { value: new THREE.Matrix4() }, uMir: { value: 0 } };
  private readonly blank = new THREE.DataTexture(new Uint8Array([0, 0, 0, 255]), 1, 1);
  private strength = 1;

  constructor(geo: THREE.BufferGeometry, material: M, o: MirrorOpts = {}) {
    const { straight = 0.08, along = 0.7, blur = 4 } = o;
    const n = (v: number) => v.toFixed(4);
    const before = material.onBeforeCompile;
    const key = material.customProgramCacheKey();
    material.onBeforeCompile = (s, r) => {
      before.call(material, s, r);
      Object.assign(s.uniforms, this.u, o.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform mat4 uMirM; varying vec4 vMir; varying vec3 vMw;')
        .replace('#include <project_vertex>', '#include <project_vertex>\nvMir = uMirM * vec4(position, 1.0); vMw = (modelMatrix * vec4(position, 1.0)).xyz;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform sampler2D tMir; uniform float uMir; varying vec4 vMir; varying vec3 vMw;\n${o.head ?? ''}`)
        .replace('#include <color_fragment>', `#include <color_fragment>\nfloat mShine = 1.0; vec2 mBend = vec2(0.0);\n{ ${o.paint ?? ''} }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(min(1.0, roughnessFactor + 0.4), roughnessFactor, mShine);')
        .replace(
          '#include <opaque_fragment>',
          `{
            float ndv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
            vec2 m = vMir.xy / max(vMir.w, 1e-4) + mBend;
            // blurred, and most of all downwards: that's how a wet or waxed floor does it
            float lod = ${n(Math.max(0, Math.log2(Math.max(1, blur)) - 1))};
            vec2 d = vec2(${n(blur / 1000 / 1.78)}, ${n(blur / 1000)});
            vec3 mir = textureLod(tMir, m, lod).rgb * 0.34
              + textureLod(tMir, m + d * vec2(0.8, 1.2), lod).rgb * 0.22 + textureLod(tMir, m + d * vec2(-0.8, 1.2), lod).rgb * 0.22
              + textureLod(tMir, m + d * vec2(0.4, 2.8), lod).rgb * 0.11 + textureLod(tMir, m + d * vec2(-0.4, 4.4), lod).rgb * 0.11;
            float f = mix(${n(straight)}, ${n(along)}, pow(1.0 - ndv, 2.8)) * uMir * mShine;
            outgoingLight = outgoingLight * (1.0 - f * 0.85) + min(mir, vec3(4.0)) * f;
          }
          #include <opaque_fragment>`,
        );
    };
    material.customProgramCacheKey = () => `${key}|mirror|${n(straight)}|${n(along)}|${n(blur)}|${o.key ?? ''}`;
    this.mesh = new THREE.Mesh(geo, material);
    this.mesh.name = 'mirror';
    this.mesh.receiveShadow = true;
    this.blank.needsUpdate = true;
    this.u.tMir.value = this.blank;
    if (!quality.tier.mirror) return;
    const big = quality.tier.name === 'mellem' ? 640 : 1024;
    const r = (this.reflector = new Reflector(new THREE.PlaneGeometry(1, 1), { textureWidth: big, textureHeight: Math.round((big * 9) / 16), clipBias: 0.002, multisample: 2 }));
    const { texture } = r.getRenderTarget();
    texture.generateMipmaps = true;
    texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.u.tMir.value = texture;
    this.u.uMir.value = 1;
    this.mesh.onBeforeRender = (gl, scene, camera) => this.reflect(gl, scene, camera);
  }

  /** How strong the whole mirror is (0 = not at all, and then nothing is drawn for it). */
  set shine(k: number) {
    this.strength = k;
    this.u.uMir.value = this.reflector ? k : 0;
  }

  private reflect(gl: THREE.WebGLRenderer, scene: THREE.Scene, camera: THREE.Camera): void {
    if (this.strength <= 0) return;
    const r = this.reflector!;
    // it isn't in the scene itself, but it's the one that knows how: lend it the floor's place
    r.matrixWorld.copy(this.mesh.matrixWorld);
    const hide = this.unmirrored.filter((o) => o.visible);
    for (const o of hide) o.visible = false;
    this.mesh.visible = false;
    (r.onBeforeRender as (...a: unknown[]) => void).call(r, gl, scene, camera);
    this.mesh.visible = true;
    for (const o of hide) o.visible = true;
    // (its matrix is only worked out in there; the picture of this frame uses it at once)
    this.u.uMirM.value.copy((r.material as THREE.ShaderMaterial).uniforms.textureMatrix.value as THREE.Matrix4);
  }

  dispose(): void {
    this.reflector?.dispose();
    this.reflector?.geometry.dispose();
    this.blank.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
