import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import type { Theme } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The sea: clear and green at the beach, dark further out, with foam that
//  runs up the sand and the sun's glitter on the waves. It knows the sea floor
//  (a picture of the heights around), so the shore is always where it should be.
// ─────────────────────────────────────────────────────────────────────────────

const VERT = /* glsl */ `
  uniform float uTime; uniform sampler2D tFloor; uniform float uSpan; uniform float uChop;
  varying vec3 vWorld;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    float ground = texture2D(tFloor, w.xz / (uSpan * 2.0) + 0.5).r;
    float deep = clamp((w.y - ground) * 0.5, 0.12, 1.0);
    if (max(abs(w.x), abs(w.z)) > uSpan) deep = 1.0;
    w.y += (sin(w.x * 0.11 + uTime * 1.1) * 0.2 + sin(w.z * 0.083 - uTime * 0.9) * 0.2 + sin((w.x + w.z) * 0.24 + uTime * 1.7) * 0.09) * deep * uChop;
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const FRAG = /* glsl */ `
  uniform float uTime; uniform sampler2D tFloor; uniform float uSpan;
  uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uFoam;
  uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uSide;
  uniform vec3 uSunCol; uniform vec3 uSunDir; uniform vec3 uFogCol; uniform float uFogDensity;
  varying vec3 vWorld;
  ${MAT_NOISE}
  float swell(vec2 p) {
    return mNoise(p * 0.32 + vec2(uTime * 0.28, uTime * 0.11)) * 0.62
      + mNoise(p * 0.93 - vec2(uTime * 0.37, -uTime * 0.23)) * 0.27
      + mNoise(p * 2.7 + vec2(-uTime * 0.5, uTime * 0.6)) * 0.11;
  }
  void main() {
    vec2 p = vWorld.xz;
    float dist = length(cameraPosition - vWorld);
    vec3 v = (cameraPosition - vWorld) / dist;
    float e = 0.09 + dist * 0.004;
    float h0 = swell(p);
    vec2 g = vec2(h0 - swell(p + vec2(e, 0.0)), h0 - swell(p + vec2(0.0, e))) / e;
    float calm = 1.0 / (1.0 + dist * 0.012);
    vec3 n = normalize(vec3(g.x * 1.15 * calm, 1.0, g.y * 1.15 * calm));
    float ground = texture2D(tFloor, p / (uSpan * 2.0) + 0.5).r;
    float depth = max(abs(p.x), abs(p.y)) > uSpan ? 30.0 : max(0.0, vWorld.y - ground);
    float thick = 1.0 - exp(-depth * 0.42);
    // the sky seen in it
    vec3 r = reflect(-v, n); r.y = abs(r.y);
    vec3 sky = mix(uHorizon, uTop, pow(clamp(r.y * 1.25, 0.0, 1.0), 0.7));
    vec2 rf = normalize(r.xz + 1e-5); vec2 sf = normalize(uSunDir.xz + 1e-5);
    sky += uSide * pow(max(dot(rf, sf) * 0.5 + 0.5, 0.0), 3.0) * exp(-r.y * 4.0);
    float fres = 0.03 + 0.97 * pow(1.0 - clamp(dot(n, v), 0.0, 1.0), 5.0);
    vec3 body = mix(uShallow, uDeep, thick);
    // light through the top of the waves
    body += uShallow * smoothstep(0.55, 0.85, h0) * 0.22 * (1.0 - thick * 0.6);
    vec3 col = mix(body, sky, clamp(fres * 1.25, 0.0, 0.92));
    float sp = max(dot(r, uSunDir), 0.0);
    col += uSunCol * (pow(sp, 420.0) * 9.0 + pow(sp, 60.0) * 0.5);
    // foam: lines that roll in, and the lace along the edge
    float ln = mNoise(p * 0.7 + uTime * 0.12);
    float roll = sin(depth * 5.2 + uTime * 1.25 + ln * 3.0);
    float lace = mNoise(p * 2.6 + vec2(uTime * 0.2, 0.0)) * 0.6 + mNoise(p * 7.0 - uTime * 0.15) * 0.4;
    float f = smoothstep(0.62, 0.95, roll) * (1.0 - smoothstep(0.1, 1.25, depth)) * smoothstep(0.35, 0.6, lace);
    f = max(f, (1.0 - smoothstep(0.02, 0.26, depth + (lace - 0.5) * 0.22)));
    col = mix(col, uFoam, clamp(f, 0.0, 1.0) * 0.92);
    float a = mix(clamp(0.24 + thick * 0.95 + fres, 0.0, 1.0), 1.0, clamp(f, 0.0, 1.0)) * smoothstep(0.0, 0.03, depth);
    float fog = 1.0 - exp(-pow(uFogDensity * dist, 2.0));
    gl_FragColor = vec4(mix(col, uFogCol, fog), a);
  }
`;

export class Water {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private floor: THREE.DataTexture;

  constructor(
    t: Theme,
    sunDir: THREE.Vector3,
    heightAt: (x: number, z: number) => number,
    /** Half the width of the area whose sea floor is known. */
    span: number,
  ) {
    const n = 256;
    const data = new Float32Array(n * n);
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) data[j * n + i] = heightAt(((i + 0.5) / n - 0.5) * span * 2, ((j + 0.5) / n - 0.5) * span * 2);
    this.floor = new THREE.DataTexture(data, n, n, THREE.RedFormat, THREE.FloatType);
    this.floor.minFilter = this.floor.magFilter = THREE.LinearFilter;
    this.floor.needsUpdate = true;
    const w = t.water!;
    const geo = new THREE.PlaneGeometry(2, 2, 200, 200);
    geo.rotateX(-Math.PI / 2);
    // finer near the middle, where one looks at it
    const p = geo.attributes.position as THREE.BufferAttribute;
    const far = (v: number) => Math.sign(v) * Math.pow(Math.abs(v), 2.4) * 1700;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, far(p.getX(i)), 0, far(p.getZ(i)));
    const c = (s: string) => ({ value: new THREE.Color(s) });
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      transparent: true,
      uniforms: {
        uTime: { value: 0 },
        uChop: { value: 1 },
        tFloor: { value: this.floor },
        uSpan: { value: span },
        uDeep: c(w.deep),
        uShallow: c(w.shallow),
        uFoam: c(w.foam ?? '#fff6ee'),
        uTop: c(t.sky.top),
        uHorizon: c(t.sky.horizon),
        uSide: c(t.sky.sunside ?? '#000000'),
        uSunCol: c(t.sun.color),
        uSunDir: { value: sunDir.clone() },
        uFogCol: c(t.fog[0]),
        uFogDensity: { value: t.fog[1] },
      },
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = w.level;
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 1;
  }

  update(t: number): void {
    this.mesh.material.uniforms.uTime.value = t;
  }
  dispose(): void {
    this.floor.dispose();
  }
}
