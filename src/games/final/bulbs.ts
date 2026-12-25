import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Fairground bulbs: hundreds of small lamps along edges, signs and roofs.
//  They glow calmly, run after each other, or blink like mad – all of them
//  are one thing to draw, however many there are.
// ─────────────────────────────────────────────────────────────────────────────

export interface Lamp {
  x: number;
  y: number;
  z: number;
  /** Which number it has in its row (the running light follows it). */
  n: number;
  color?: THREE.ColorRepresentation;
  size?: number;
}

/** Shared by all bulbs: the time, how bright (0 = switched off) and how wild (0 = calm, 1 = everything blinks). */
export const BULBS = {
  uTime: { value: 0 },
  uPower: { value: 1 },
  uParty: { value: 0 },
};

let material: THREE.ShaderMaterial | null = null;
const bulbMaterial = (): THREE.ShaderMaterial =>
  (material ??= new THREE.ShaderMaterial({
    name: 'Bulbs',
    uniforms: BULBS,
    vertexShader: /* glsl */ `
      attribute vec4 lamp; attribute vec3 tone;
      uniform float uTime; uniform float uPower; uniform float uParty;
      varying vec3 vC; varying vec3 vN; varying vec3 vV; varying float vOn;
      float rnd(float n) { return fract(sin(n * 91.3458) * 47453.5453); }
      void main() {
        float run = 0.5 + 0.5 * sin(lamp.w * 1.05 - uTime * 3.0);
        // (at a party every other lamp takes its turn, softly: a whole stadium that blinks is too much)
        float wild = 0.35 + 0.65 * smoothstep(0.3, 0.7, abs(fract(lamp.w * 0.5 + uTime * 1.2) * 2.0 - 1.0));
        float dead = step(0.012, rnd(lamp.w + lamp.x)); // (one now and then has gone out: it's Kurt's stadium)
        vOn = mix(0.55 + 0.45 * smoothstep(0.2, 0.9, run), wild, uParty) * uPower * mix(step(0.4, sin(uTime * 5.0 + lamp.w)) * 0.4, 1.0, dead);
        vC = tone;
        vec4 mv = modelViewMatrix * vec4(position * length(vec3(lamp.w * 0.0 + 1.0, 0.0, 0.0)) + lamp.xyz, 1.0);
        vN = normalMatrix * normal; vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vC; varying vec3 vN; varying vec3 vV; varying float vOn;
      void main() {
        float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
        vec3 glass = vC * (0.10 + 0.12 * pow(1.0 - f, 2.0)) + vec3(0.10) * pow(f, 20.0);
        vec3 light = mix(vC, vec3(1.0, 0.93, 0.8), 0.55 * f * f) * (0.9 + 1.5 * f);
        gl_FragColor = vec4(mix(glass, light, vOn), 1.0);
      }`,
  }));

export function bulbs(list: Lamp[], size = 0.13, color: THREE.ColorRepresentation = '#ffc873'): THREE.InstancedMesh {
  const g = new THREE.IcosahedronGeometry(size, 1);
  const at = new Float32Array(list.length * 4);
  const tone = new Float32Array(list.length * 3);
  const c = new THREE.Color();
  const box = new THREE.Box3();
  const v = new THREE.Vector3();
  list.forEach((l, i) => {
    at.set([l.x, l.y, l.z, l.n], i * 4);
    c.set(l.color ?? color);
    tone.set([c.r, c.g, c.b], i * 3);
    box.expandByPoint(v.set(l.x, l.y, l.z));
  });
  g.setAttribute('lamp', new THREE.InstancedBufferAttribute(at, 4));
  g.setAttribute('tone', new THREE.InstancedBufferAttribute(tone, 3));
  const m = new THREE.InstancedMesh(g, bulbMaterial(), Math.max(1, list.length));
  m.count = list.length;
  m.boundingSphere = box.isEmpty() ? new THREE.Sphere() : box.getBoundingSphere(new THREE.Sphere());
  m.boundingSphere.radius += size;
  m.userData.noShadow = true;
  m.name = 'bulbs';
  return m;
}

/** Lamps on a string through the points, hanging a little between them. */
export function string(points: THREE.Vector3Tuple[], gap: number, sag = 0, from = 0, colors?: string[]): Lamp[] {
  const out: Lamp[] = [];
  let n = from;
  for (let i = 0; i < points.length - 1; i++) {
    const [a, b] = [points[i], points[i + 1]];
    const l = Math.hypot(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const k = Math.max(1, Math.round(l / gap));
    for (let j = 0; j < k; j++) {
      const t = j / k;
      const s = 4 * t * (1 - t) * sag;
      out.push({ x: a[0] + (b[0] - a[0]) * t, y: a[1] + (b[1] - a[1]) * t - s, z: a[2] + (b[2] - a[2]) * t, n, color: colors?.[n % colors.length] });
      n++;
    }
  }
  return out;
}

/**
 * For everything that only adds light. (Ordinary additive blending also adds up the picture's alpha, and
 * the last pass of the pipeline reads things into that: five rings on top of each other became dark squares.)
 */
export const LIGHT = { blending: THREE.CustomBlending, blendSrc: THREE.SrcAlphaFactor, blendDst: THREE.OneFactor, blendSrcAlpha: THREE.ZeroFactor, blendDstAlpha: THREE.OneFactor } as const;
/** … and for things somebody else has made. */
export function onlyLight(root: THREE.Object3D): void {
  root.traverse((o) => {
    const m = (o as THREE.Mesh).material as THREE.Material | undefined;
    if (m && !Array.isArray(m) && m.blending === THREE.AdditiveBlending) Object.assign(m, LIGHT);
  });
}

/** A beam one can see in the cold air. The geometry's v is 1 at the lamp; `uK` = how strong it is. */
export const shaft = (color: THREE.ColorRepresentation, k = 1): THREE.ShaderMaterial =>
  new THREE.ShaderMaterial({
    name: 'Shafts',
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    ...LIGHT,
    uniforms: { uK: { value: k }, uC: { value: new THREE.Color(color) } },
    vertexShader: 'varying float vK; varying vec3 vN; varying vec3 vV; void main() { vK = uv.y; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
    fragmentShader: 'varying float vK; varying vec3 vN; varying vec3 vV; uniform float uK; uniform vec3 uC; void main() { float f = abs(dot(normalize(vN), normalize(vV))); gl_FragColor = vec4(uC * pow(f, 2.6) * vK * vK * uK, 1.0); }',
  });

/** The scene is over: the next one makes its own. */
export function forgetBulbs(): void {
  material?.dispose();
  material = null;
}
