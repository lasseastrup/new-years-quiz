import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The sky over the worlds: colours, sun or moon, clouds with light in their
//  edges, stars, the Milky Way and northern lights.
// ─────────────────────────────────────────────────────────────────────────────

export interface SkyLook {
  /** Straight up, halfway, and at the horizon. */
  top: string;
  mid: string;
  horizon: string;
  /** Under the horizon (seen from high up). */
  below: string;
  /** A glow in the sky on the sun's side. */
  sunside?: string;
  /** The sun (or moon) itself: its size in degrees, and how far its light spreads. */
  disc?: { color: string; size: number; glow: number; moon?: boolean };
  clouds?: { amount: number; light: string; dark: string; scale?: number; speed?: number };
  stars?: number;
  milky?: number;
}

const VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;
const FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon; uniform vec3 uBelow; uniform vec3 uSide;
  uniform vec3 uSunDir; uniform vec4 uDisc; uniform float uGlow; uniform float uMoon;
  uniform vec4 uCloud; uniform vec3 uCLight; uniform vec3 uCDark; uniform float uMilky; uniform float uTime;
  ${MAT_NOISE}
  float cfbm(vec2 p) {
    float a = 0.5; float s = 0.0;
    for (int i = 0; i < 5; i++) { s += a * mNoise(p); p = mat2(1.6, 1.2, -1.2, 1.6) * p + 3.7; a *= 0.5; }
    return s;
  }
  float cover(vec2 q) { return smoothstep(1.0 - uCloud.x, 1.32 - uCloud.x, cfbm(q)); }
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uMid, smoothstep(0.0, 0.24, h));
    col = mix(col, uTop, smoothstep(0.16, 0.8, h));
    float s = dot(d, uSunDir);
    vec2 flat2 = normalize(d.xz + 1e-5); vec2 sun2 = normalize(uSunDir.xz + 1e-5);
    float side = pow(max(dot(flat2, sun2) * 0.5 + 0.5, 0.0), 3.0) * exp(-max(h, 0.0) * 4.2);
    col += uSide * side;
    if (uMilky > 0.0) {
      vec3 ax = normalize(vec3(0.5, 0.42, -0.75));
      float b = dot(d, ax);
      float n = cfbm(d.xz * 5.0 + d.y * 3.0);
      float band = exp(-b * b * 26.0) * (0.35 + 0.95 * n);
      float dust = smoothstep(0.42, 0.7, cfbm(d.zy * 7.0 + 4.0)) * exp(-b * b * 90.0);
      col += vec3(0.42, 0.46, 0.72) * band * (1.0 - dust * 0.8) * uMilky * smoothstep(0.0, 0.25, h);
    }
    if (uDisc.w > 0.0) {
      float a = acos(clamp(s, -1.0, 1.0));
      float r = a / uDisc.w;
      vec3 face = uDisc.rgb;
      if (uMoon > 0.5) {
        vec3 ux = normalize(cross(vec3(0.0, 1.0, 0.0), uSunDir)); vec3 uy = cross(uSunDir, ux);
        vec2 m = vec2(dot(d, ux), dot(d, uy)) / uDisc.w;
        float c = cfbm(m * 1.7 + 8.0) * 0.7 + mNoise(m * 6.0) * 0.3;
        face *= mix(0.62, 1.1, smoothstep(0.35, 0.65, c)) * sqrt(max(0.0, 1.0 - r * r * 0.72));
      }
      col = mix(col, face, (1.0 - smoothstep(0.97, 1.03, r)));
      col += uDisc.rgb * (exp(-a * 9.0) * 0.32 + exp(-a * 34.0) * 0.5) * uGlow;
    }
    if (uCloud.x > 0.0 && h > 0.012) {
      vec2 q = d.xz / (h + 0.16) * uCloud.y + vec2(uTime * uCloud.z, uTime * uCloud.z * 0.4);
      float c = cover(q);
      if (c > 0.002) {
        // thinner towards the light = a bright edge
        float l = clamp(c - cover(q + sun2 * 0.16 * uCloud.y), -1.0, 1.0);
        float lit = clamp(0.45 + l * 0.9 + pow(max(s, 0.0), 6.0) * 0.55, 0.0, 1.4);
        vec3 cc = mix(uCDark, uCLight, lit);
        cc += uDisc.rgb * pow(max(s, 0.0), 10.0) * (1.0 - c) * 0.6 * uGlow;
        col = mix(col, cc, c * smoothstep(0.012, 0.16, h) * 0.94);
      }
    }
    col = mix(col, uBelow, (1.0 - smoothstep(-0.06, 0.0, h)));
    gl_FragColor = vec4(col, 1.0);
  }
`;

export class Sky {
  readonly root = new THREE.Group();
  private dome: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  private stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;

  constructor(l: SkyLook, sunDir: THREE.Vector3) {
    const c = (s?: string) => ({ value: new THREE.Color(s ?? '#000000') });
    const disc = new THREE.Color(l.disc?.color ?? '#000000');
    if (l.disc && !l.disc.moon) disc.multiplyScalar(3);
    const cl = l.clouds;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      side: THREE.BackSide,
      depthWrite: false,
      fog: false,
      uniforms: {
        uTop: c(l.top),
        uMid: c(l.mid),
        uHorizon: c(l.horizon),
        uBelow: c(l.below),
        uSide: c(l.sunside),
        uSunDir: { value: sunDir.clone() },
        uDisc: { value: new THREE.Vector4(disc.r, disc.g, disc.b, l.disc ? THREE.MathUtils.degToRad(l.disc.size) : 0) },
        uGlow: { value: l.disc?.glow ?? 0 },
        uMoon: { value: l.disc?.moon ? 1 : 0 },
        uCloud: { value: new THREE.Vector4(cl?.amount ?? 0, cl?.scale ?? 0.9, cl?.speed ?? 0.006, 0) },
        uCLight: c(cl?.light),
        uCDark: c(cl?.dark),
        uMilky: { value: l.milky ?? 0 },
        uTime: { value: 0 },
      },
    });
    this.dome = new THREE.Mesh(new THREE.SphereGeometry(1600, 48, 32), mat);
    this.dome.renderOrder = -10;
    this.dome.frustumCulled = false;
    this.root.add(this.dome);
    if (l.stars) {
      this.stars = makeStars(l.stars);
      this.root.add(this.stars);
    }
  }

  /** Something far away that travels with the sky (the Earth, northern lights). */
  hang(o: THREE.Object3D): void {
    this.root.add(o);
  }

  update(t: number): void {
    this.dome.material.uniforms.uTime.value = t;
    if (this.stars) this.stars.material.uniforms.uTime.value = t;
  }
  follow(cam: THREE.Camera): void {
    this.root.position.copy(cam.position);
  }
}

function makeStars(amount: number): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const n = 5200;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.randomDirection();
    v.y = Math.abs(v.y) * 0.98 + 0.02;
    v.normalize().multiplyScalar(1500);
    pos.set([v.x, v.y, v.z], i * 3);
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const p = new THREE.Points(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      fog: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 }, uAmount: { value: amount } },
      vertexShader: /* glsl */ `
        attribute float seed; uniform float uTime; varying float vA; varying vec3 vC;
        void main() {
          vA = 0.6 + 0.4 * sin(uTime * (0.7 + seed * 2.5) + seed * 40.0);
          float big = pow(fract(seed * 7.13), 9.0);
          vC = mix(vec3(0.75, 0.85, 1.0), vec3(1.0, 0.86, 0.7), fract(seed * 13.7)) * (0.55 + big * 3.2);
          gl_PointSize = 1.5 + fract(seed * 3.3) * 1.6 + big * 4.5;
          gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying vec3 vC; uniform float uAmount;
        void main() {
          float r = length(gl_PointCoord - 0.5);
          if (r > 0.5) discard;
          gl_FragColor = vec4(vC * vA * uAmount * (1.0 - smoothstep(0.05, 0.5, r)), 1.0);
        }`,
    }),
  );
  p.frustumCulled = false;
  p.renderOrder = -9;
  return p;
}

/** Northern lights: long waving curtains. Hang them in the sky. */
export class Aurora {
  readonly root = new THREE.Group();
  private u = { uTime: { value: 0 }, uPower: { value: 1 } };

  /** `az`: which way (0 = straight ahead, −z), `spread` = how wide (degrees). */
  constructor(az = 0, spread = 130, colors: [string, string] = ['#3dffa0', '#a04dff']) {
    const mat = (seed: number) =>
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        fog: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { ...this.u, uSeed: { value: seed }, uA: { value: new THREE.Color(colors[0]) }, uB: { value: new THREE.Color(colors[1]) } },
        vertexShader: /* glsl */ `
          varying vec2 vUv; uniform float uTime; uniform float uSeed;
          void main() {
            vUv = uv;
            vec3 p = position;
            float w = sin(uv.x * 9.0 + uTime * 0.13 + uSeed) * 70.0 + sin(uv.x * 23.0 - uTime * 0.21 + uSeed * 2.0) * 26.0;
            p.xz *= 1.0 + w / 900.0;
            p.y += sin(uv.x * 6.0 + uTime * 0.09 + uSeed) * 50.0;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vUv; uniform float uTime; uniform float uSeed; uniform float uPower; uniform vec3 uA; uniform vec3 uB;
          ${MAT_NOISE}
          void main() {
            float x = vUv.x * 60.0;
            float ray = mNoise(vec2(x * 1.6 + uTime * 0.35, uSeed)) * 0.6 + mNoise(vec2(x * 5.0 - uTime * 0.5, uSeed + 9.0)) * 0.4;
            float slow = smoothstep(0.25, 0.8, mNoise(vec2(vUv.x * 5.0 + uTime * 0.05, uTime * 0.04 + uSeed)));
            float y = vUv.y;
            float body = smoothstep(0.0, 0.07, y) * exp(-y * (2.2 + 3.4 * (1.0 - ray)));
            float ends = smoothstep(0.0, 0.14, vUv.x) * (1.0 - smoothstep(0.86, 1.0, vUv.x));
            vec3 c = mix(uA, uB, smoothstep(0.1, 0.72, y + ray * 0.18));
            gl_FragColor = vec4(c * body * (0.3 + ray) * slow * ends * uPower, 1.0);
          }`,
      });
    for (let k = 0; k < 3; k++) {
      const n = 140;
      const g = new THREE.PlaneGeometry(1, 1, n, 10);
      const p = g.attributes.position as THREE.BufferAttribute;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const R = 1100 + k * 90;
      for (let i = 0; i < p.count; i++) {
        const a = THREE.MathUtils.degToRad(az + (uv.getX(i) - 0.5) * spread * (1 - k * 0.15) + k * 13);
        p.setXYZ(i, Math.sin(a) * R, 190 + k * 70 + uv.getY(i) * (420 + k * 80), -Math.cos(a) * R);
      }
      const m = new THREE.Mesh(g, mat(k * 5.3 + 1));
      m.frustumCulled = false;
      m.renderOrder = -8;
      this.root.add(m);
    }
  }
  update(t: number, power = 1): void {
    this.u.uTime.value = t;
    this.u.uPower.value = power;
  }
}
