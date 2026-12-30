import * as THREE from 'three';
import { MAT_NOISE } from '../engine/gfx/materials.ts';
import type { FaceId } from './looks.ts';
import { EYE, facePatch, onHead, tube } from './sculpt.ts';
import { SKIN_GLOW, type V3 } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE FACES
//
//  Eyes: shiny balls with an iris, that look around, under lids that can close
//  from above and below. Lids, lashes and brows are one mesh with the eyes, and
//  the shader moves them, so any expression can glide into any other.
//
//  Mouth: drawn by the shader on the skin itself, from a handful of numbers (how
//  wide, how open, how much of a smile, teeth, tongue …). Those glide as well.
//
//  An expression is a row in the table below.
// ─────────────────────────────────────────────────────────────────────────────

export const MOODS = ['neutral', 'blink', 'happy', 'wow', 'sad', 'angry', 'dizzy', 'effort', 'stern', 'smug', 'scream', 'star'] as const;
export type Mood = (typeof MOODS)[number];

interface Look {
  /** The edge of the upper lid, for each eye, and of the lower one: radians above the middle of the eye. */
  up: [number, number];
  lo: [number, number];
  /** Lids lean: + = down at the temples (sad), − = down at the nose (angry). */
  tilt: number;
  /** The brows' height, and how they lean: + = up in the middle (worried), − = down in the middle (cross). */
  brow: [number, number];
  furrow: number;
  /** How big the eyes and their pupils are. */
  eye: number;
  pupil: number;
  /** Half its width, how much the corners turn up, and how far it's open above and below that line. */
  mouth: [number, number, number, number];
  /** One corner higher than the other; upper teeth, lower teeth, tongue. */
  bite: [number, number, number, number];
  /** Waves in the lips, and where the mouth is. */
  more: [number, number, number];
}

const L = (o: Partial<Look>): Look => ({ up: [0.71, 0.71], lo: [-0.72, -0.72], tilt: 0, brow: [0.012, 0.012], furrow: 0.1, eye: 1, pupil: 1, mouth: [0.112, 0.046, 0.002, 0.005], bite: [0, 0, 0, 0], more: [0, 0, 0], ...o });
const FACES: Record<Mood, Look> = {
  neutral: L({}),
  blink: L({ up: [-0.22, -0.22], lo: [-0.24, -0.24] }),
  happy: L({ up: [0.74, 0.74], lo: [-0.3, -0.3], brow: [0.034, 0.034], furrow: 0.12, pupil: 1.06, mouth: [0.13, 0.036, 0.002, 0.1], bite: [0, 1, 0, 1], more: [0, 0, 0.016] }),
  wow: L({ up: [1.05, 1.05], lo: [-0.95, -0.95], brow: [0.052, 0.052], furrow: 0.16, eye: 1.06, pupil: 0.82, mouth: [0.048, 0, 0.046, 0.06], bite: [0, 0, 0, 0.5] }),
  sad: L({ up: [0.5, 0.5], lo: [-0.6, -0.6], tilt: 0.3, brow: [0.012, 0.012], furrow: 0.46, pupil: 1.12, mouth: [0.066, -0.028, 0.003, 0.004], more: [0, 0, -0.012] }),
  angry: L({ up: [0.36, 0.36], lo: [-0.42, -0.42], tilt: -0.4, brow: [-0.03, -0.03], furrow: -0.42, pupil: 0.86, mouth: [0.086, -0.022, 0.024, 0.026], bite: [0, 1, 1, 0] }),
  dizzy: L({ up: [0.86, 0.7], lo: [-0.8, -0.72], brow: [0.035, 0.0], furrow: 0.2, mouth: [0.092, 0.0, 0.012, 0.024], bite: [0, 0, 0, 1], more: [0.013, 0, 0] }),
  effort: L({ up: [0.1, 0.1], lo: [0.0, 0.0], tilt: -0.34, brow: [-0.034, -0.034], furrow: -0.34, mouth: [0.098, -0.004, 0.03, 0.034], bite: [0, 1, 1, 0] }),
  stern: L({ up: [0.26, 0.26], lo: [-0.42, -0.42], tilt: -0.14, brow: [-0.018, -0.018], furrow: -0.2, mouth: [0.07, -0.009, 0.002, 0.003] }),
  smug: L({ up: [0.22, 0.44], lo: [-0.34, -0.42], brow: [-0.008, 0.05], furrow: 0.0, mouth: [0.082, 0.02, 0.002, 0.006], bite: [0.026, 0, 0, 0], more: [0, 0.016, 0] }),
  scream: L({ up: [1.1, 1.1], lo: [-1.0, -1.0], brow: [0.06, 0.06], furrow: 0.34, eye: 1.08, pupil: 0.6, mouth: [0.09, -0.008, 0.05, 0.12], bite: [0, 1, 0, 1], more: [0, 0, 0.004] }),
  star: L({ up: [0.98, 0.98], lo: [-0.8, -0.8], brow: [0.05, 0.05], furrow: 0.12, eye: 1.06, mouth: [0.126, 0.036, 0.004, 0.092], bite: [0, 1, 0, 1], more: [0, 0, 0.014] }),
};

/** What's special about each kind of face, on top of the expression. */
const KIND: Record<FaceId, { lid: number; size: number; iris: number; lash: number; brow: number; raise: [number, number]; skew: number; shade: number }> = {
  glad: { lid: 0, size: 1, iris: 1, lash: 0, brow: 1, raise: [0, 0], skew: 0, shade: 0 },
  store: { lid: 0.1, size: 1.07, iris: 1.08, lash: 0.7, brow: 0.8, raise: [0.008, 0.008], skew: 0, shade: 0.12 },
  fraek: { lid: -0.06, size: 1, iris: 1, lash: 0, brow: 1.05, raise: [-0.004, 0.02], skew: 0.01, shade: 0 },
  sej: { lid: -0.2, size: 0.98, iris: 0.98, lash: 0.35, brow: 1.2, raise: [-0.012, -0.012], skew: 0.006, shade: 0 },
  vipper: { lid: 0.06, size: 1.04, iris: 1.05, lash: 1, brow: 0.78, raise: [0.008, 0.008], skew: 0, shade: 0.42 },
  robot: { lid: 0.2, size: 1, iris: 1.1, lash: 0, brow: 0.9, raise: [0, 0], skew: 0, shade: 0 },
};

/** Lids stand a little out from the ball. */
const LID = 1.06;

function eyesGeometry(grown: boolean, face: FaceId, skin: THREE.Color, hair: THREE.Color): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const eye: number[] = [];
  const idx: number[] = [];
  const k = KIND[face];
  const put = (g: THREE.BufferGeometry, kind: number, side: number, paint: (i: number) => THREE.Color, flip = false) => {
    const at = pos.length / 3;
    const [p, n] = [g.attributes.position, g.attributes.normal];
    for (let i = 0; i < p.count; i++) {
      const s = flip ? -1 : 1;
      pos.push(p.getX(i) * s, p.getY(i), p.getZ(i));
      nor.push(n.getX(i) * s, n.getY(i), n.getZ(i));
      const c = paint(i);
      col.push(c.r, c.g, c.b);
      eye.push(kind, side);
    }
    const q = g.index!;
    for (let i = 0; i < q.count; i += 3) {
      if (flip) idx.push(at + q.getX(i), at + q.getX(i + 2), at + q.getX(i + 1));
      else idx.push(at + q.getX(i), at + q.getX(i + 1), at + q.getX(i + 2));
    }
    g.dispose();
  };
  const grid = (nu: number, nv: number, at: (i: number, j: number) => V3): THREE.BufferGeometry => {
    const p: number[] = [];
    const q: number[] = [];
    for (let j = 0; j < nv; j++) for (let i = 0; i < nu; i++) p.push(...at(i, j));
    for (let j = 0; j < nv - 1; j++) {
      for (let i = 0; i < nu - 1; i++) {
        const a = j * nu + i;
        q.push(a, a + 1, a + nu, a + 1, a + nu + 1, a + nu);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(p, 3));
    g.setIndex(q);
    g.computeVertexNormals();
    return g;
  };

  const lash = new THREE.Color('#1c0f12').lerp(hair, 0.18);
  const lid = skin.clone().multiply(new THREE.Color(1, 0.93, 0.91));
  const powder = lid.clone().lerp(new THREE.Color('#c05a8c'), k.shade);
  const shade = new THREE.Color();
  const N = 25;
  for (const s of [-1, 1]) {
    // the ball (only the half one can see): the middle of it points forwards
    const ball = grid(33, 13, (i, j) => {
      const a = (i / 32) * Math.PI * 2;
      const r = (1 - j / 12) * 1.62;
      return [Math.sin(r) * Math.cos(a), Math.sin(r) * Math.sin(a), Math.cos(r)];
    });
    for (let i = 0; i < ball.attributes.position.count; i++) ball.attributes.normal.setXYZ(i, ball.attributes.position.getX(i), ball.attributes.position.getY(i), ball.attributes.position.getZ(i));
    put(ball, 0, s, () => shade.setRGB(1, 1, 1));

    // the lids: [how far up from the edge, how far out from the ball, how much of it is the line of the lashes]
    const line = 0.1 + 0.05 * k.lash;
    const edge: [number, number, number][] = [[0.09, 0.985, 1], [0.0, 1.0, 1], [-0.022, 1.03, 1], [0.0, LID + 0.012, 1], [line * 0.55, LID + 0.018, 1], [line, LID + 0.006, 0.9], [line + 0.03, LID, 0], [0.3, LID, 0], [0.5, LID, 0], [0.75, LID - 0.002, 0], [1.05, LID - 0.006, 0], [1.4, LID - 0.012, 0], [1.9, LID - 0.02, 0]];
    for (const up of [1, -1]) {
      const rows = up > 0 ? edge : edge.map(([a, r, d]): [number, number, number] => [a < line + 0.02 && a > 0 ? a * 0.5 : a, r > 1 ? 1 + (r - 1) * 0.34 : r, d * 0.2]);
      const g = grid(N, rows.length, (i, j) => {
        const psi = (i / (N - 1) - 0.5) * Math.PI;
        const row = rows[up > 0 ? j : rows.length - 1 - j];
        // the line is thickest over the middle and the outer half, and thin at the nose
        const th = row[0] * up;
        const r = 1 + (row[1] - 1);
        return [Math.sin(psi) * r, Math.cos(psi) * Math.sin(th) * r, Math.cos(psi) * Math.cos(th) * r];
      });
      put(g, up > 0 ? 1 : 2, s, (i) => {
        const j = Math.floor(i / N);
        const row = rows[up > 0 ? j : rows.length - 1 - j];
        const out = (((i % N) / (N - 1)) * 2 - 1) * s;
        const thin = up > 0 ? THREE.MathUtils.smoothstep(out, -1.0, -0.55) : 1;
        shade.copy(up > 0 && row[0] < 1 ? powder : lid);
        return shade.lerp(lash, row[2] * (0.35 + 0.65 * thin) * (up > 0 ? 1 : 0.8));
      });
    }

    // lashes, longest at the outer corner
    if (k.lash > 0.1) {
      const n = k.lash > 0.9 ? 4 : 3;
      for (let i = 0; i < n; i++) {
        const t = i / (n - 1);
        const psi = THREE.MathUtils.lerp(k.lash > 0.9 ? 0.34 : 0.62, 1.2, t) * s;
        const long = (0.16 + 0.2 * Math.sin((0.25 + 0.75 * t) * Math.PI * 0.62)) * (0.55 + 0.6 * k.lash);
        const at = (r: number, th: number, more: number): V3 => [Math.sin(psi + more * s) * r, Math.cos(psi + more * s) * Math.sin(th) * r, Math.cos(psi + more * s) * Math.cos(th) * r];
        const g = tube([at(LID - 0.02, 0.05, 0), at(LID + long * 0.45, 0.0, 0.04), at(LID + long * 0.86, 0.1, 0.1), at(LID + long, 0.24, 0.16)], (q) => 0.052 * (1 - q * 0.8), { sides: 5, rings: 6, end: 0 });
        put(g, 1, s, () => lash);
      }
    }

    // the brow
    const mid = onHead(grown, 0.4 * s, 0.5);
    const inner = 0.155;
    const outer = 0.66;
    const bow: V3[] = [];
    for (let i = 0; i <= 6; i++) {
      const t = i / 6;
      const p = onHead(grown, THREE.MathUtils.lerp(inner, outer, t) * s, 0.468 + 0.085 * Math.sin(Math.pow(t, 0.85) * Math.PI) - 0.05 * t, 0.007);
      bow.push([p[0] - mid[0], p[1] - mid[1], p[2] - mid[2]]);
    }
    const thick = (grown ? 0.0245 : 0.0215) * k.brow;
    const brow = tube(bow, (t) => thick * (0.72 + 0.5 * Math.sin(Math.min(1, t * 1.5) * Math.PI * 0.5) - 0.86 * Math.max(0, t - 0.45)), { sides: 9, rings: 16, flat: 0.62, up: [s * 0.35, 0.2, 1] });
    const tone = hair.clone().multiplyScalar(0.62);
    put(brow, 3, s, () => tone);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setAttribute('aEye', new THREE.Float32BufferAttribute(eye, 2));
  g.setIndex(idx);
  return g;
}

const EYE_VERT = /* glsl */ `
  attribute vec2 aEye;
  uniform vec3 uAt; uniform float uSize; uniform vec4 uUp; uniform vec4 uBrow; uniform vec3 uBrowAt; uniform float uTilt;
  varying vec3 vDir; varying vec2 vEye;
  vec3 gPos = vec3(0.0); vec3 gNor = vec3(0.0);
  vec2 turn2(vec2 p, float a) { float c = cos(a); float s = sin(a); return vec2(p.x * c - p.y * s, p.x * s + p.y * c); }
  void moveEye() {
    float s = aEye.y;
    bool left = s > 0.0;
    vec3 p = position; vec3 n = normal;
    vDir = position; vEye = aEye;
    vec3 at = vec3(uAt.x * s, uAt.yz);
    if (aEye.x > 2.5) {
      float dy = left ? uBrow.y : uBrow.x;
      float a = uBrow.z * s;
      p.xy = turn2(p.xy, -a); n.xy = turn2(n.xy, -a);
      gPos = vec3(uBrowAt.x * s, uBrowAt.yz) + p + vec3(0.0, dy, -dy * 0.5);
      gNor = n;
      return;
    }
    if (aEye.x > 0.5) {
      float a = aEye.x < 1.5 ? (left ? uUp.y : uUp.x) : (left ? uUp.w : uUp.z);
      p.zy = turn2(p.zy, a); n.zy = turn2(n.zy, a);
      p.xy = turn2(p.xy, -uTilt * s); n.xy = turn2(n.xy, -uTilt * s);
      // they lie round the head: turned a little outwards
      float o = 0.2 * s;
      p = vec3(p.x * cos(o) + p.z * sin(o), p.y, p.z * cos(o) - p.x * sin(o));
      n = vec3(n.x * cos(o) + n.z * sin(o), n.y, n.z * cos(o) - n.x * sin(o));
    }
    gPos = at + p * uSize * vec3(1.0, 1.06, 1.0);
    gNor = n;
  }
`;

const EYE_FRAG = /* glsl */ `
  uniform vec3 uIris; uniform vec2 uGaze; uniform vec4 uKind; uniform vec4 uUp; uniform float uTime; uniform float uPupil; uniform float uIrisR; uniform vec3 uRim; uniform float uStone;
  varying vec3 vDir; varying vec2 vEye;
  vec3 gGlow = vec3(0.0);
  ${MAT_NOISE}
  ${SKIN_GLOW}
  float starD(vec2 p, float r) {
    float a = atan(p.x, p.y); float k = 6.28318 / 5.0; float q = abs(mod(a + k * 0.5, k) - k * 0.5);
    return length(p) - r * 0.46 / (cos(q) * 0.46 + sin(q) * (1.0 - 0.46 * cos(k * 0.5)) / sin(k * 0.5));
  }
  vec3 eyeBall() {
    vec3 d = normalize(vDir);
    float s = vEye.y;
    float yaw = uGaze.x - s * 0.05;
    vec3 g = vec3(sin(yaw) * cos(uGaze.y), sin(uGaze.y), cos(yaw) * cos(uGaze.y));
    vec3 rt = normalize(vec3(g.z, 0.0, -g.x)); vec3 u = cross(g, rt);
    vec2 q = dot(d, g) > 0.0 ? vec2(dot(d, rt), dot(d, u)) / uIrisR : vec2(9.0);
    float r = length(q);
    float aa = max(fwidth(q.x), fwidth(q.y)) + 1e-4;
    vec3 white = vec3(0.90, 0.92, 0.95);
    // colour of the eye: threads from the pupil out, dark at the edge, and light collected at the bottom
    float an = atan(q.y, q.x);
    float threads = mNoise(vec2(an * 7.0, r * 1.7 + 3.0)) * 0.6 + mNoise(vec2(an * 15.0, r * 2.6)) * 0.4;
    vec3 iris = uIris * (0.62 + 0.75 * threads);
    iris = mix(iris, uIris * 0.16, smoothstep(0.66, 1.0, r));
    iris += mix(uIris, vec3(1.0), 0.28) * smoothstep(0.35, -0.75, q.y) * smoothstep(0.98, 0.6, r) * 0.75;
    float pr = 0.54 * uPupil;
    iris = mix(iris, vec3(0.008, 0.006, 0.012), 1.0 - smoothstep(pr - aa, pr + aa, r));
    vec3 c = mix(white, iris, 1.0 - smoothstep(1.0 - aa, 1.0 + aa, r));
    if (uKind.x > 0.01) {
      // a star in each eye
      float e = starD(q, 1.12); float b = starD(q, 1.34);
      vec3 st = mix(vec3(1.0, 0.44, 0.02), vec3(1.0, 0.86, 0.16), smoothstep(-0.55, -0.1, e));
      vec3 k = mix(mix(uIris * 0.2, white, smoothstep(1.32 - aa, 1.32 + aa, r)), vec3(0.24, 0.06, 0.0), 1.0 - smoothstep(-aa, aa, b));
      k = mix(k, st, 1.0 - smoothstep(-aa, aa, e));
      gGlow += st * (1.0 - smoothstep(-aa, aa, e)) * 0.35 * uKind.x;
      c = mix(c, k, uKind.x);
    }
    if (uKind.y > 0.01) {
      // round and round
      float w = r * 0.72 - s * an / 6.28318 - uTime * 0.9; float f = abs(fract(w) - 0.5) - 0.25; float fa = fwidth(r) * 0.72 + 1e-4;
      vec3 k = mix(vec3(0.05, 0.04, 0.09), white, smoothstep(-fa, fa, f));
      c = mix(c, k, uKind.y);
    }
    if (uKind.z > 0.5) {
      float ring = 1.0 - smoothstep(0.0, 0.12, abs(r - 0.72)); float dotc = 1.0 - smoothstep(0.24, 0.32, r); float net = 0.75 + 0.25 * step(0.5, fract(d.y * 16.0));
      c = vec3(0.02, 0.05, 0.08); gGlow += vec3(0.15, 0.95, 1.0) * (ring + dotc) * net * 1.6;
    }
    // the shade the lid throws, and the ball turning away from us
    float el = atan(d.y, d.z);
    float top = s > 0.0 ? uUp.y : uUp.x; float low = s > 0.0 ? uUp.w : uUp.z;
    c *= mix(0.42, 1.0, smoothstep(0.02, 0.42, top - el));
    c *= mix(0.8, 1.0, smoothstep(0.0, 0.16, el - low));
    c *= mix(0.62, 1.0, smoothstep(0.42, 0.86, d.z));
    // lamps in the eye: they're what makes somebody look alive
    vec3 h1 = normalize(vec3(-0.27, 0.36, 0.9) + g * 0.35); vec3 h2 = normalize(vec3(0.25, -0.27, 0.95) + g * 0.35);
    float a1 = acos(clamp(dot(d, h1), -1.0, 1.0)); float a2 = acos(clamp(dot(d, h2), -1.0, 1.0));
    float ab = max(fwidth(a1), 1e-4);
    float lamp = (1.0 - smoothstep(0.135 - ab, 0.135 + ab, a1)) + 0.75 * (1.0 - smoothstep(0.06 - ab, 0.06 + ab, a2));
    gGlow += vec3(1.05) * lamp * (1.0 - uStone);
    return c;
  }
`;

const MOUTH_FRAG = /* glsl */ `
  uniform vec4 uMouth; uniform vec4 uBite; uniform vec4 uMore; uniform vec3 uLip; uniform vec3 uSkin; uniform float uFreckles; uniform vec4 uPart; uniform float uStone;
  varying vec2 vPart;
  ${MAT_NOISE}
  float gWet = 0.0;
  vec4 drawMouth() {
    // where we are on the face, in the same units as the head
    vec2 f = vec2((vPart.x - 0.5) * uPart.x, mix(uPart.y, uPart.z, vPart.y));
    vec2 m = f - vec2(uMore.y, uPart.w + uMore.z);
    float px = 0.5 * (length(dFdx(f)) + length(dFdy(f))) + 1e-5;
    float W = uMouth.x; float e = m.x / W; float a = abs(e);
    float env = sqrt(max(0.0, 1.0 - min(1.0, e * e)));
    float c = uMouth.y * (min(e * e, 1.3) - 0.35) + uBite.x * e + uMore.x * sin(m.x * 78.0) * smoothstep(1.0, 0.7, a);
    float hi = c + uMouth.z * env; float lo = c - uMouth.w * pow(env, 0.72);
    float d = a < 1.0 ? max(m.y - hi, lo - m.y) : length(vec2((a - 1.0) * W, m.y - c));
    // (up and down isn't the shortest way to a steep edge)
    float gr = length(vec2(dFdx(d), dFdy(d))) / (px * 1.4142);
    d /= clamp(gr, 1.0, 4.0);
    float t = uMore.w * (1.0 - 0.3 * smoothstep(0.55, 1.0, a));
    float ink = 1.0 - smoothstep(t - px, t + px, d);
    float hole = 1.0 - smoothstep(-px, px, d + 0.0015);
    float h = max(1e-4, hi - lo);
    vec3 dark = mix(vec3(0.26, 0.03, 0.05), vec3(0.07, 0.008, 0.02), smoothstep(0.0, 1.0, (m.y - lo) / h));
    vec3 inside = dark;
    float open = smoothstep(0.012, 0.03, uMouth.z + uMouth.w);
    if (uBite.w > 0.01) {
      float ty = (m.y - (c - uMouth.w * 1.02)) / max(1e-4, uMouth.w * 0.66); float tx = m.x / (W * 0.62);
      float g = tx * tx + ty * ty;
      vec3 tongue = mix(vec3(0.86, 0.17, 0.2), vec3(1.0, 0.42, 0.42), smoothstep(-0.2, 0.9, ty)) * (1.0 - 0.3 * smoothstep(0.05, 0.0, abs(tx)) * smoothstep(1.0, 0.2, ty));
      float k = (1.0 - smoothstep(0.94, 1.06, g)) * uBite.w * open;
      inside = mix(inside, tongue, k); gWet = max(gWet, k);
    }
    float tooth = min(0.036, h * 0.42);
    vec3 enamel = vec3(0.93, 0.92, 0.87);
    float k1 = smoothstep(-px, px, m.y - (hi - tooth * (0.55 + 0.45 * env))) * uBite.y * open;
    float k2 = smoothstep(-px, px, (lo + tooth * (0.5 + 0.5 * env)) - m.y) * uBite.z * open;
    float both = uBite.y * uBite.z;
    float mid = 0.5 * (hi + lo);
    k1 = mix(k1, 1.0, both); k2 *= 1.0 - both;
    vec3 row = enamel * (0.84 + 0.16 * smoothstep(hi, hi - 0.02, m.y));
    // clenched: one sees each of them
    float gap = min(abs(m.y - mid) * 1.3, abs(fract(m.x / 0.031 + 0.5) - 0.5) * 0.031);
    row *= mix(1.0, 0.45 + 0.55 * smoothstep(0.0, 0.0035, gap), both);
    inside = mix(inside, row, max(k1, k2)); gWet = max(gWet, max(k1, k2));
    vec3 color = mix(uLip, inside, hole * open);
    float alpha = ink;
    gWet *= hole * open;
    // a soft shade under the lip
    float under = (1.0 - smoothstep(0.0, 0.026, abs(m.y - (lo - 0.034)))) * smoothstep(0.85, 0.15, a) * 0.2;
    color = mix(uSkin * vec3(0.72, 0.5, 0.46), color, alpha / max(1e-4, max(alpha, under)));
    alpha = max(alpha, under);
    if (uFreckles > 0.01) {
      vec2 g = f / 0.03; vec2 id = floor(g); vec2 r = vec2(mHash(id + 3.1), mHash(id + 8.7));
      float where = max(1.0 - length(vec2((abs(f.x) - 0.17) / 0.12, (f.y + 0.075) / 0.062)), 1.0 - length(vec2(f.x / 0.07, (f.y + 0.02) / 0.035)));
      float there = step(0.42, mHash(id + 17.0)) * smoothstep(-0.05, 0.2, where);
      float k = (1.0 - smoothstep(0.0036 + 0.0035 * r.x - px, 0.0036 + 0.0035 * r.x + px, length((fract(g) - 0.5 - (r - 0.5) * 0.55) * 0.03))) * there * uFreckles * 0.8;
      color = mix(uSkin * vec3(0.62, 0.36, 0.24), color, alpha / max(1e-4, max(alpha, k)));
      alpha = max(alpha, k);
    }
    return vec4(color, alpha);
  }
`;

/** The part of the head the mouth can be on: how far round, from where to where (radians). */
const PATCH = { turn: 0.74, low: -0.84, high: 0.2 } as const;

export interface FaceOpts {
  face: FaceId;
  skin: string;
  hair: string;
  iris: string;
  grown: boolean;
  freckles: boolean;
}

const eyesMade = new Map<string, THREE.BufferGeometry>();
const glide = (k: number, dt: number) => 1 - Math.exp(-k * dt);

export class Face {
  readonly eyes: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  readonly mouth: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  /** Where the eyes look, if they aren't left to themselves: sideways and up, in radians. */
  gaze: [number, number] | null = null;
  private readonly u;
  private readonly kind: (typeof KIND)[FaceId];
  private readonly grown: boolean;
  private mood: Mood = 'neutral';
  private readonly now: number[];
  private to: number[];
  private stars = 0;
  private spin = 0;
  private blinkT = 1 + Math.random() * 3;
  private lookT = Math.random() * 2;
  private want: [number, number] = [0, 0];

  constructor(o: FaceOpts) {
    this.kind = KIND[o.face];
    this.grown = o.grown;
    const [skin, hair] = [new THREE.Color(o.skin), new THREE.Color(o.hair)];
    const key = [o.grown, o.face, o.skin, o.hair].join('|');
    let geo = eyesMade.get(key);
    if (!geo) eyesMade.set(key, (geo = eyesGeometry(o.grown, o.face, skin, hair)));
    const brow = onHead(o.grown, 0.4, 0.5);
    const lip = skin.clone().multiply(new THREE.Color(0.36, 0.13, 0.11));
    const u = (this.u = {
      uAt: { value: new THREE.Vector3(EYE.x, EYE.y, EYE.z) },
      uSize: { value: EYE.r as number },
      uUp: { value: new THREE.Vector4() },
      uTilt: { value: 0 },
      uBrow: { value: new THREE.Vector4() },
      uBrowAt: { value: new THREE.Vector3(...brow) },
      uIris: { value: new THREE.Color(o.iris) },
      uGaze: { value: new THREE.Vector2() },
      uKind: { value: new THREE.Vector4(0, 0, o.face === 'robot' ? 1 : 0, 0) },
      uTime: { value: 0 },
      uPupil: { value: 1 },
      uIrisR: { value: Math.sin(0.77 * this.kind.iris) },
      uRim: { value: new THREE.Color('#d8e6ff').multiplyScalar(0.42) },
      uStone: { value: 0 },
      uMouth: { value: new THREE.Vector4() },
      uBite: { value: new THREE.Vector4() },
      uMore: { value: new THREE.Vector4() },
      uLip: { value: lip },
      uSkin: { value: skin },
      uFreckles: { value: o.freckles ? 1 : 0 },
      uPart: { value: new THREE.Vector4(2 * PATCH.turn * 0.42, PATCH.low * 0.42, PATCH.high * 0.42, -0.178) },
    });

    const eye = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.03 });
    eye.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n${EYE_VERT}`)
        .replace('#include <beginnormal_vertex>', 'moveEye();\nvec3 objectNormal = gNor;')
        .replace('#include <begin_vertex>', 'vec3 transformed = gPos;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${EYE_FRAG}`)
        .replace('#include <color_fragment>', '#include <color_fragment>\nbool gBall = vEye.x < 0.5;\nif (gBall) diffuseColor.rgb = mix(eyeBall(), vec3(0.62, 0.6, 0.57), uStone);\nelse diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.6, 0.58, 0.55) * (0.6 + 0.4 * dot(diffuseColor.rgb, vec3(0.333))), uStone);')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = gBall ? 0.16 : vEye.x > 2.5 ? 0.6 : 0.52;')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= gBall ? 1.0 - uStone : 0.0;')
        .replace('#include <opaque_fragment>', `{
          float ndv = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          float up = 0.45 + 0.55 * clamp((vec4(normal, 0.0) * viewMatrix).y, 0.0, 1.0);
          if (!gBall && uStone < 0.5) outgoingLight += skinGlow(diffuseColor.rgb, totalDiffuse, ndv, up, uRim);
          else if (gBall) outgoingLight += diffuseColor.rgb * 0.06;
          outgoingLight += gGlow;
        }
        #include <opaque_fragment>`);
    };
    eye.customProgramCacheKey = () => 'figure-eyes';
    this.eyes = new THREE.Mesh(geo, eye);
    this.eyes.frustumCulled = false;
    this.eyes.userData.noShadow = true;
    this.eyes.userData.face = true;
    this.eyes.receiveShadow = true;

    const lips = new THREE.MeshPhysicalMaterial({ transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2, roughness: 0.55, clearcoat: 1, clearcoatRoughness: 0.12 });
    lips.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vPart;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvPart = uv;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\n${MOUTH_FRAG}`)
        .replace('#include <color_fragment>', '{ vec4 q = drawMouth(); if (q.a < 0.004) discard; q.rgb = mix(q.rgb, vec3(0.5, 0.48, 0.45) * (0.45 + 0.8 * dot(q.rgb, vec3(0.333))), uStone); diffuseColor = vec4(q.rgb * diffuse, q.a); }')
        .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= gWet * (1.0 - uStone);');
    };
    lips.customProgramCacheKey = () => 'figure-mouth';
    this.mouth = new THREE.Mesh(facePatch(o.grown, PATCH.turn, PATCH.low, PATCH.high, 0.0045), lips);
    this.mouth.renderOrder = 1;
    this.mouth.userData.noShadow = true;
    this.mouth.userData.face = true;
    this.mouth.receiveShadow = true;

    this.to = this.numbers('neutral');
    this.now = [...this.to];
    this.show();
  }

  private numbers(m: Mood): number[] {
    const f = FACES[m];
    const k = this.kind;
    const shut = f.up[0] - f.lo[0] < 0.2;
    const lid = shut ? 0 : k.lid * (f.up[0] > 0.9 ? 0.3 : 1);
    const calm = m === 'neutral' || m === 'smug' ? 1 : 0;
    return [
      f.up[0] + lid, f.up[1] + lid, f.lo[0], f.lo[1], f.tilt,
      f.brow[0] + k.raise[0], f.brow[1] + k.raise[1], f.furrow,
      f.eye * k.size * (this.grown ? 0.93 : 1), f.pupil,
      f.mouth[0], f.mouth[1], f.mouth[2], f.mouth[3],
      f.bite[0] + k.skew * calm, f.bite[1], f.bite[2], f.bite[3],
      f.more[0], f.more[1], f.more[2],
    ];
  }

  set(m: Mood): void {
    if (m === this.mood) return;
    this.mood = m;
    // (a wink is only for the eyes: the mouth goes on with what it was doing)
    const n = this.numbers(m);
    this.to = m === 'blink' ? [...n.slice(0, 8), ...this.to.slice(8)] : n;
  }

  /** As if carved in marble, with everything else about the figure (0 = not at all, 1 = altogether). */
  set stone(k: number) {
    this.u.uStone.value = k;
  }

  /** At once, without gliding there (a photograph). */
  settle(): void {
    this.to.forEach((v, i) => (this.now[i] = v));
    this.stars = this.mood === 'star' ? 1 : 0;
    this.spin = this.mood === 'dizzy' ? 1 : 0;
    this.blinkT = 2;
    this.want = [0, 0];
    this.u.uGaze.value.set(...(this.gaze ?? [0, 0]));
    this.show();
  }

  update(dt: number): void {
    const k = glide(20, dt);
    this.to.forEach((v, i) => (this.now[i] += (v - this.now[i]) * k));
    this.stars += ((this.mood === 'star' ? 1 : 0) - this.stars) * k;
    this.spin += ((this.mood === 'dizzy' ? 1 : 0) - this.spin) * k;
    this.u.uTime.value = (this.u.uTime.value + dt) % 1000;
    this.blinkT -= dt;
    if (this.blinkT < -0.17) this.blinkT = Math.random() < 0.16 ? 0.12 : 1.6 + Math.random() * 3.6;
    // eyes never keep still: they jump from one thing to the next, and mostly back again
    this.lookT -= dt;
    if (this.lookT < 0) {
      this.lookT = 0.5 + Math.random() * 1.9;
      this.want = Math.random() < 0.52 ? [0, 0] : [(Math.random() - 0.5) * 0.62, (Math.random() - 0.5) * 0.26];
    }
    const calm = this.mood === 'neutral' || this.mood === 'smug' || this.mood === 'stern' || this.mood === 'sad' ? 1 : this.mood === 'wow' || this.mood === 'angry' ? 0.4 : 0;
    const [x, y] = this.gaze ?? [this.want[0] * calm, this.want[1] * calm - (this.mood === 'sad' ? 0.16 : 0)];
    const g = this.u.uGaze.value;
    const q = glide(this.gaze ? 14 : 34, dt);
    g.x += (x - g.x) * q;
    g.y += (y - g.y) * q;
    this.show();
  }

  private show(): void {
    const { u, now: n } = this;
    // 0 = open … 1 = shut (quicker down than up again)
    const b = this.blinkT < 0 ? (this.blinkT > -0.06 ? -this.blinkT / 0.06 : Math.max(0, 1 - (-this.blinkT - 0.06) / 0.11)) : 0;
    const shut = (up: number, lo: number): [number, number] => {
      const seam = Math.min(up, Math.max(lo, -0.2));
      return [up + (seam - up) * b, lo + (seam - 0.02 - lo) * b * 0.6 - 0.02 * (1 - b)];
    };
    const [u0, l0] = shut(n[0], n[2]);
    const [u1, l1] = shut(n[1], n[3]);
    // the lid follows a little when the eye looks up or down
    const y = u.uGaze.value.y * 0.5 * (n[0] - n[2] > 0.5 ? 1 : 0);
    u.uUp.value.set(u0 + y, u1 + y, l0, l1);
    u.uTilt.value = n[4];
    u.uBrow.value.set(n[5] - b * 0.006, n[6] - b * 0.006, n[7], 0);
    u.uSize.value = EYE.r * n[8];
    u.uPupil.value = n[9];
    u.uMouth.value.set(n[10], n[11], n[12], n[13]);
    u.uBite.value.set(n[14], n[15], n[16], n[17]);
    u.uMore.value.set(n[18], n[19], n[20], 0.0092);
    u.uKind.value.x = this.stars;
    u.uKind.value.y = this.spin;
  }

  dispose(): void {
    // (the eyes' shape is kept for the next one with the same face)
    this.mouth.geometry.dispose();
    this.eyes.material.dispose();
    this.mouth.material.dispose();
  }
}
