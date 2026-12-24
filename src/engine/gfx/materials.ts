import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Materials with a little extra: snow that glitters, ice with scratches and
//  depth, and a soft edge light that makes figures stand out from the scene.
// ─────────────────────────────────────────────────────────────────────────────

/** Fast value noise for the material patches below (names of its own, so it can't clash). */
export const MAT_NOISE = /* glsl */ `
  float mHash(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float mNoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(mHash(i), mHash(i + vec2(1.0, 0.0)), u.x), mix(mHash(i + vec2(0.0, 1.0)), mHash(i + vec2(1.0, 1.0)), u.x), u.y);
  }
`;

type Shader = Parameters<THREE.Material['onBeforeCompile']>[0];

/** Give a material's shader the world position (vWPos) in the fragment part. */
function worldPos(s: Shader): void {
  s.vertexShader = s.vertexShader
    .replace('#include <common>', '#include <common>\nvarying vec3 vWPos;')
    .replace(
      '#include <project_vertex>',
      `#include <project_vertex>
      vec4 wp_ = vec4(transformed, 1.0);
      #ifdef USE_INSTANCING
        wp_ = instanceMatrix * wp_;
      #endif
      vWPos = (modelMatrix * wp_).xyz;`,
    );
  s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\nvarying vec3 vWPos;\n${MAT_NOISE}`);
}

/** Snow: soft drifts, fine grain, and tiny flakes that flash when the light hits them right. */
export function snowMaterial(o: { color?: THREE.ColorRepresentation; sparkle?: number; drift?: number; fogFree?: boolean } = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: o.color ?? '#c9d6f5', roughness: 0.92, metalness: 0, fog: !o.fogFree });
  const sparkle = (o.sparkle ?? 1).toFixed(2);
  const drift = (o.drift ?? 1).toFixed(2);
  m.onBeforeCompile = (s) => {
    worldPos(s);
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <normal_fragment_maps>',
        `#include <normal_fragment_maps>
        float sDist = length(vViewPosition);
        {
          float fadeN = 1.0 - smoothstep(25.0, 110.0, sDist);
          vec2 p = vWPos.xz;
          float e = 0.12;
          float a = mNoise(p * 0.55) * 1.6 + mNoise(p * 2.6) * 0.35 + mNoise(p * 9.0) * 0.06;
          float bx = mNoise((p + vec2(e, 0.0)) * 0.55) * 1.6 + mNoise((p + vec2(e, 0.0)) * 2.6) * 0.35 + mNoise((p + vec2(e, 0.0)) * 9.0) * 0.06;
          float bz = mNoise((p + vec2(0.0, e)) * 0.55) * 1.6 + mNoise((p + vec2(0.0, e)) * 2.6) * 0.35 + mNoise((p + vec2(0.0, e)) * 9.0) * 0.06;
          vec3 bump = vec3((a - bx) / e, 0.0, (a - bz) / e) * 0.22 * ${drift} * fadeN;
          normal = normalize(normal + (viewMatrix * vec4(bump, 0.0)).xyz);
        }`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          // glitter: one flake per little cell, each tilted its own way
          vec2 g = vWPos.xz * 9.0;
          vec2 id = floor(g);
          float h = mHash(id);
          vec3 flake = normalize(vec3(mHash(id + 3.1) - 0.5, 1.1, mHash(id + 7.7) - 0.5));
          vec3 v = normalize(cameraPosition - vWPos);
          float s = pow(max(dot(reflect(-v, flake), normalize(vec3(-0.42, 0.75, -0.45))), 0.0), 36.0);
          float dotMask = (1.0 - smoothstep(0.05, 0.34, length(fract(g) - 0.5)));
          float near = 1.0 - smoothstep(18.0, 60.0, length(cameraPosition - vWPos));
          outgoingLight += vec3(0.85, 0.93, 1.0) * s * dotMask * step(0.72, h) * near * 2.4 * ${sparkle};
          // light travels through snow: the shaded side stays blue, never black
          outgoingLight += diffuseColor.rgb * vec3(0.05, 0.075, 0.13);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `snow|${sparkle}|${drift}`;
  return m;
}

/** Clear ice: dark in the depths, white skate marks and cracks on top, shiny. */
export function iceMaterial(o: { color?: THREE.ColorRepresentation; deep?: THREE.ColorRepresentation; scratches?: number } = {}): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: o.color ?? '#bfe6ff', roughness: 0.12, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.06 });
  const deep = new THREE.Color(o.deep ?? '#1b5d8f');
  const scr = (o.scratches ?? 1).toFixed(2);
  m.onBeforeCompile = (s) => {
    worldPos(s);
    s.uniforms.uDeep = { value: deep };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uDeep;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 v = normalize(cameraPosition - vWPos);
          vec2 p = vWPos.xz;
          // cracks and bubbles lie below the surface: they shift with the view
          vec2 q = p - v.xz / max(v.y, 0.25) * 0.55;
          float c1 = abs(mNoise(q * 0.35 + 11.0) - 0.5);
          float c2 = abs(mNoise(q * 0.8 + 3.0) - 0.5);
          float crack = (1.0 - smoothstep(0.0, 0.018, c1)) * 0.55 + (1.0 - smoothstep(0.0, 0.012, c2)) * 0.3;
          float cloud = mNoise(q * 0.22) * 0.6 + mNoise(q * 0.9) * 0.4;
          vec3 body = mix(uDeep, diffuseColor.rgb, 0.45 + 0.45 * cloud);
          float a = mNoise(p * vec2(14.0, 0.7) + 5.0) * mNoise(p.yx * vec2(11.0, 0.6));
          float scratch = smoothstep(0.52, 0.8, a) * 0.35 * ${scr};
          diffuseColor.rgb = body + vec3(crack + scratch);
        }`,
      );
  };
  m.customProgramCacheKey = () => `ice|${scr}`;
  return m;
}

export interface RimOpts {
  color?: THREE.ColorRepresentation;
  strength?: number;
  /** How soft the shadow side is: light seems to pass a little way into skin and cloth. */
  wrap?: number;
}

/** Adds a soft edge light (seen from every side) and softer shading to a standard material. */
export function withRim<T extends THREE.MeshStandardMaterial>(m: T, o: RimOpts = {}): T {
  const color = new THREE.Color(o.color ?? '#cfe4ff').multiplyScalar(o.strength ?? 0.35);
  const wrap = (o.wrap ?? 0.14).toFixed(3);
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: color };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace(
        '#include <opaque_fragment>',
        `{
          float f = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 2.6);
          float upness = 0.45 + 0.55 * clamp((vec4(normal, 0.0) * viewMatrix).y, 0.0, 1.0);
          outgoingLight += uRim * f * upness * (0.35 + 0.65 * diffuseColor.rgb);
          outgoingLight += diffuseColor.rgb * ${wrap} * 0.35;
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `rim|${wrap}`;
  return m;
}

/** Clear glass: you see straight through it, apart from what it mirrors and a soft edge. */
export function clearGlass(edge: THREE.ColorRepresentation = '#bfe4ff', strength = 0.5): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ color: '#000000', roughness: 0.04, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.5, transparent: true, depthWrite: false });
  const color = new THREE.Color(edge).multiplyScalar(strength);
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: color };
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform vec3 uRim;')
      .replace(
        '#include <opaque_fragment>',
        `{
          float f = pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.4);
          outgoingLight += uRim * f;
          // only what shines covers anything
          float a = clamp(max(outgoingLight.r, max(outgoingLight.g, outgoingLight.b)), 0.0, 1.0);
          diffuseColor.a = a;
          outgoingLight /= max(a, 0.001);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'glass';
  return m;
}
