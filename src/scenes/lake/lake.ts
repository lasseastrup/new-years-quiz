import * as THREE from 'three';
import { MAT_NOISE, snowMaterial } from '../../engine/gfx/materials.ts';
import { Mirror } from '../../engine/gfx/mirror.ts';
import { quality } from '../../engine/gfx/quality.ts';
import type { World3D } from '../../engine/world.ts';
import { ball, cyl } from '../../figures/shapes.ts';
import { LIGHT } from '../../games/final/bulbs.ts';
import { Rng, UP } from '../../games/kit.ts';
import { box, Build, Mats } from '../../games/worlds/kit.ts';
import { cushion, winter } from '../../games/worlds/skov-snow.ts';
import { spruce } from '../../games/worlds/skov-trees.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE LAKE. The last place of the evening: black ice one can see the whole sky
//  in, a trodden path all the way round it, and strings of lamps from post to
//  post. The credits walk round it, and midnight comes to it.
//
//  Everything lies in rings round the middle. An angle is what one sees from out
//  on the ice: 0 is the town, and it grows to the right.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** The rings: where the ice ends, where one walks, where the posts stand. */
export const RING = { ice: 36, path: 42.2, posts: 48, trees: 56 };
/** Posts, and one string of lamps from each to the next. */
export const SPANS = 30;
export const SPAN = (PI * 2) / SPANS;
/** How high the lamps hang, and the rope for the pictures under them. */
export const HIGH = { lamps: 12.8, rope: 11.7 };
/** The clock tower's place (its door looks at the middle of the lake), as an angle and from the middle: between two posts. */
export const TOWN = { a: SPAN, r: 57 };

/** A hot spring behind the path. Somebody is bathing in it. */
export const POND = { a: SPAN * 25, r: 57, size: 6.6, level: 1.15 };

/** A place on a ring. */
export const at = (a: number, r: number, y = 0, out = new THREE.Vector3()): THREE.Vector3 => out.set(Math.sin(a) * r, y, -Math.cos(a) * r);
/** The turn of somebody at that angle who looks out from the middle (0), or back at it (PI). */
export const outwards = (a: number): number => PI - a;
export const inwards = (a: number): number => -a;

/** Where the ice ends. */
const shore = (a: number): number => RING.ice + 1.1 * Math.sin(a * 3 + 1) + 0.6 * Math.sin(a * 7 + 2.2) + 0.25 * Math.sin(a * 13);
const sm = (x: number, lo: number, hi: number): number => THREE.MathUtils.smoothstep(x, lo, hi);

/** How high the snow lies. */
export function ground(x: number, z: number): number {
  const r = Math.hypot(x, z);
  const a = Math.atan2(x, -z);
  const bank = sm(r - shore(a), -0.5, 2.7);
  const rough = Math.sin(x * 0.61 + z * 0.23) * Math.cos(z * 0.47 - x * 0.31) * 0.5 + Math.sin(x * 1.3 - z * 1.1) * 0.18;
  // trodden flat where one walks; drifts on both sides of it
  const path = Math.max(sm(r, 45.2, 49.5), 1 - sm(r, 37.4, 39.6));
  // (the square in front of the tower has been swept)
  const s = at(TOWN.a, TOWN.r);
  const square = sm(Math.hypot(x - s.x, z - s.z), 8.5, 13);
  const y = -0.12 + bank * (0.5 + path * square * (0.24 + 0.42 * rough) + sm(r, 47, 56) * square * 0.8);
  const land = y * (1 - sm(r, 58, 69)) - sm(r, 62, 69) * 0.25;
  const p = at(POND.a, POND.r);
  const d = Math.hypot(x - p.x, z - p.z);
  if (d > POND.size + 4) return land;
  // (it lies a little higher than everything round it, or nobody would see the water)
  const rim = THREE.MathUtils.lerp(POND.level + 0.12, land, sm(d, POND.size + 1, POND.size + 4));
  return THREE.MathUtils.lerp(POND.level - 1.8, rim, sm(d, POND.size - 1.2, POND.size + 0.6));
}

/** What the place's own lamps need to know, in every shader that is lit by them. */
export const LAMPS = {
  /** How bright, and how far round they have been switched on (0–1, from the tower and both ways). */
  uLampK: { value: 1 },
  uLampOn: { value: 1 },
};
const LAMP_HEAD = 'uniform float uLampK; uniform float uLampOn;';
/** Whether the lamps at the angle `la` are on. */
const LAMP_ON = (la: string) => `(1.0 - smoothstep(uLampOn * 1.06 - 0.05, uLampOn * 1.06, abs(atan(sin(${la} - ${TOWN.a.toFixed(3)}), cos(${la} - ${TOWN.a.toFixed(3)}))) / 3.14159))`;

/**
 * The light of the strings of lamps, for a material that stands about here. There are far too many lamps
 * for real ones, but together they are a ring, and how much light one gets from a ring can be worked out.
 */
export function lamplit<T extends THREE.MeshStandardMaterial>(m: T, k = 1): T {
  const was = m.onBeforeCompile;
  const key = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    was.call(m, s, r);
    Object.assign(s.uniforms, LAMPS);
    s.fragmentShader = s.fragmentShader.replace('#include <common>', `#include <common>\n${LAMP_HEAD}`).replace(
      '#include <opaque_fragment>',
      `{
        mat3 lW = transpose(mat3(viewMatrix));
        vec3 lP = lW * (-vViewPosition) + cameraPosition;
        vec3 lN = lW * normal;
        float lr = length(lP.xz); float la = atan(lP.x, -lP.z);
        vec2 lq = lP.xz / max(lr, 0.01);
        vec3 lt = vec3(lq.x * (${RING.posts.toFixed(1)} - lr), ${(HIGH.lamps - 0.8).toFixed(1)} - lP.y, lq.y * (${RING.posts.toFixed(1)} - lr));
        float ld = length(lt);
        float lk = (0.25 + 0.75 * max(dot(lN, lt / max(ld, 0.01)), 0.0)) / (1.0 + ld * ld * 0.018) * (0.86 + 0.14 * cos(la * ${SPANS}.0 + 3.14159));
        outgoingLight += diffuseColor.rgb * vec3(1.0, 0.56, 0.21) * lk * ${LAMP_ON('la')} * uLampK * ${k.toFixed(3)};
      }
      #include <opaque_fragment>`,
    );
  };
  m.customProgramCacheKey = () => `${key}|lamplit|${k.toFixed(3)}`;
  return m;
}

// ───────────────────────────── the ice ─────────────────────────────

/** What can happen to the ice. */
export interface IceState {
  /** Where something has hit it (x, z), how far the cracks have come from there, and how much they glow. */
  uHit: { value: THREE.Vector4 };
  uGlow: { value: THREE.Color };
  /** A ring of light that runs out over it: how far it is from (0, 0), and how strong. */
  uWave: { value: THREE.Vector2 };
}

const ICE_HEAD = /* glsl */ `
  ${MAT_NOISE}
  uniform vec4 uHit; uniform vec3 uGlow; uniform vec2 uWave;
  // the border between two cells of a crooked net: how far away it is
  float net(vec2 p) {
    vec2 c = floor(p); vec2 f = fract(p); float a = 9.0; float b = 9.0;
    for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
      vec2 g = vec2(float(x), float(y)); vec2 o = vec2(mHash(c + g), mHash(c + g + 41.7));
      float d = length(g + o * 0.9 - f);
      if (d < a) { b = a; a = d; } else b = min(b, d);
    }
    return b - a;
  }
`;
const ICE = /* glsl */ `
  vec2 p = vMw.xz;
  float r = length(p);
  float px = max(length(dFdx(p)), length(dFdy(p)));
  // what lies under the surface moves when one moves
  vec3 v = normalize(cameraPosition - vMw);
  vec2 q = p - v.xz / max(v.y, 0.3) * 0.5;
  float cloud = mNoise(q * 0.09 + 4.0) * 0.6 + mNoise(q * 0.31) * 0.4;
  float wob = mNoise(q * 0.7) * 1.1;
  float big = net((q + wob) * 0.085); float small = net((q + wob * 0.6) * 0.27 + 7.0);
  float crack = (1.0 - smoothstep(0.004, 0.012 + px * 0.11, big)) * 0.7 + (1.0 - smoothstep(0.004, 0.02 + px * 0.3, small)) * 0.26 * smoothstep(0.35, 0.7, cloud);
  // bubbles, frozen on their way up
  vec2 bc = q * 1.7; float bh = mHash(floor(bc) + 3.0);
  float bub = (1.0 - smoothstep(0.05, 0.1 + bh * 0.1, length(fract(bc) - 0.5 - (vec2(mHash(floor(bc)), bh) - 0.5) * 0.5))) * step(0.72, bh) * (1.0 - smoothstep(0.02, 0.1, px)) * smoothstep(0.45, 0.8, cloud);
  // somebody has been skating
  float s1 = abs(length(p - vec2(-7.0, 5.0)) - 9.0 - 0.7 * sin(atan(p.y, p.x) * 3.0)); float s2 = abs(length(p - vec2(9.0, -6.0)) - 6.5); float s3 = abs(p.y * 0.6 + p.x * 0.35 + 5.0 * sin(p.x * 0.11));
  float w = 0.035 + px * 0.7;
  float skate = (1.0 - smoothstep(0.0, w, min(s1, min(s2, s3)))) * 0.22 * min(1.0, 0.07 / w) * smoothstep(0.3, 0.6, mNoise(p * 0.8));
  // snow the wind has left behind
  float snow = mNoise(p * 0.07 + 11.0) * 0.55 + mNoise(p * vec2(0.24, 0.17)) * 0.3 + mNoise(p * 1.1) * 0.15;
  snow = smoothstep(0.66, 0.84, snow + smoothstep(${(RING.ice - 6).toFixed(1)}, ${(RING.ice + 1).toFixed(1)}, r) * 0.36);
  vec3 body = mix(vec3(0.004, 0.011, 0.026), vec3(0.018, 0.052, 0.088), cloud);
  body = mix(body, vec3(0.26, 0.36, 0.5), clamp(crack + skate + bub * 0.5, 0.0, 1.0) * 0.62);
  diffuseColor.rgb = mix(body, vec3(0.36, 0.41, 0.58) * (0.86 + 0.2 * mNoise(p * 3.0)), snow);
  mShine = mix(1.0 - crack * 0.4 - bub * 0.3, 0.0, smoothstep(0.1, 0.7, snow));
  // (ice isn't water: it bends the picture only a little, and less the further away it is)
  mBend = ((vec2(mNoise(p * 0.32), mNoise(p * 0.32 + 31.0)) - 0.5) * 0.017 + (vec2(mNoise(p * 1.7 + 5.0), mNoise(p * 1.7 + 17.0)) - 0.5) * 0.004) / (1.0 + length(cameraPosition - vMw) * 0.035);
  // where something has hit it: rays and rings, and light comes up through them
  if (uHit.z > 0.0) {
    vec2 d = p - uHit.xy; float dr = length(d); float da = atan(d.y, d.x + 1e-5);
    float hit = 9.0;
    for (int i = 0; i < 2; i++) {
      float n = i == 0 ? 11.0 : 23.0; float seg = da / 6.28318 * n + float(i) * 0.4; float id = mod(floor(seg), n);
      float bent = (mNoise(vec2(dr * 0.55, id * 7.3 + float(i) * 50.0)) - 0.5) * 0.75;
      float ray = abs(fract(seg) - 0.5 + bent) * 6.28318 * dr / n;
      float len = uHit.z * (0.45 + 0.65 * mHash(vec2(id, float(i) + 3.0))) - (i == 0 ? 0.0 : uHit.z * 0.12);
      hit = min(hit, ray + smoothstep(len * 0.75, len, dr) * 0.5 + (i == 0 ? 0.0 : (1.0 - smoothstep(2.0, 5.0, dr)) * 0.6));
      float rr = abs(fract(dr * 0.2 + (mNoise(vec2(id, float(i))) - 0.5) * 0.8 + abs(fract(seg) - 0.5) * 0.25) - 0.5) / 0.2;
      hit = min(hit, rr + smoothstep(uHit.z * 0.5, uHit.z * 0.75, dr) * 0.5 + step(0.55, mHash(vec2(id * 3.1, floor(dr * 0.2)))) * 0.6);
    }
    float thin = 0.05 + px * 0.6;
    float line = (1.0 - smoothstep(thin * 0.4, thin, hit)) * min(1.0, 0.11 / thin);
    float halo = exp(-hit * 2.6) * 0.16 * (1.0 - smoothstep(uHit.z * 0.4, uHit.z, dr));
    diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.5, 0.62, 0.8), line * 0.7);
    totalEmissiveRadiance += uGlow * uHit.w * (line * 2.6 + halo);
  }
  if (uWave.y > 0.0) {
    float d = r - uWave.x;
    float front = exp(-d * d * 0.25) + exp(-max(-d, 0.0) * 0.16) * step(d, 0.0) * 0.22;
    totalEmissiveRadiance += uGlow * uWave.y * front * (0.4 + 1.8 * crack + 0.5 * snow);
  }
`;

// ───────────────────────────── the lamps ─────────────────────────────

const BULB_VERT = /* glsl */ `
  attribute vec4 lamp; attribute vec3 tone;
  uniform float uTime; uniform float uParty;
  ${LAMP_HEAD}
  varying vec3 vC; varying vec3 vN; varying vec3 vV; varying float vOn;
  void main() {
    float la = atan(lamp.x, -lamp.z);
    float calm = 0.86 + 0.14 * sin(uTime * (0.8 + fract(lamp.w * 0.37) * 1.7) + lamp.w * 5.1);
    float wild = 0.12 + 1.1 * step(0.5, fract(lamp.w * 0.25 - uTime));
    vOn = mix(calm, wild, uParty) * ${LAMP_ON('la')} * uLampK;
    vC = tone;
    vec4 mv = modelViewMatrix * vec4(position + lamp.xyz, 1.0);
    vN = normalMatrix * normal; vV = -mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
const BULB_FRAG = /* glsl */ `
  varying vec3 vC; varying vec3 vN; varying vec3 vV; varying float vOn;
  void main() {
    float f = clamp(dot(normalize(vN), normalize(vV)), 0.0, 1.0);
    vec3 glass = vC * (0.06 + 0.1 * pow(1.0 - f, 2.0)) + vec3(0.1) * pow(f, 20.0);
    vec3 light = mix(vC, vec3(1.0, 0.93, 0.8), 0.6 * f * f) * (1.1 + 1.9 * f);
    gl_FragColor = vec4(mix(glass, light, min(vOn, 1.0)) * max(1.0, vOn), 1.0);
  }`;
/** One in five is a colour; the others are the kind one has always had. */
const TONES = ['#ff5a3c', '#ffc23f', '#4fd08a', '#5aa8ff', '#ff7ab8'];

export class Lake {
  readonly root = new THREE.Group();
  readonly mats = new Mats(0, '#cfe0ff');
  readonly ice: Mirror;
  readonly state: IceState = { uHit: { value: new THREE.Vector4() }, uGlow: { value: new THREE.Color('#ffc46a') }, uWave: { value: new THREE.Vector2() } };
  private readonly bulb: THREE.ShaderMaterial;
  private readonly trees: THREE.InstancedMesh[] = [];
  private t = 0;

  constructor(
    world: World3D,
    /** Angles with something else than a tree behind them: from, to. */
    private readonly open: [number, number][] = [],
  ) {
    LAMPS.uLampK.value = LAMPS.uLampOn.value = 1;
    this.bulb = new THREE.ShaderMaterial({ name: 'LakeBulbs', vertexShader: BULB_VERT, fragmentShader: BULB_FRAG, uniforms: { ...LAMPS, uTime: { value: 0 }, uParty: { value: 0 } } });

    // the ice
    const edge = new THREE.Shape(Array.from({ length: 180 }, (_, i) => (i / 180) * PI * 2).map((a) => new THREE.Vector2(Math.sin(a) * (shore(a) + 0.9), Math.cos(a) * (shore(a) + 0.9))));
    this.ice = new Mirror(new THREE.ShapeGeometry(edge), new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0, envMapIntensity: 0.7 }), {
      straight: 0.16, along: 0.92, blur: 3, head: ICE_HEAD, paint: ICE, uniforms: this.state as unknown as Record<string, THREE.IUniform>, key: 'lake',
    });
    this.ice.mesh.rotation.x = -PI / 2;
    this.ice.mesh.position.y = 0.05;
    this.ice.unmirrored.push(world.snow, world.ground);
    this.root.add(this.ice.mesh);
    this.root.add(this.land());
    this.posts();
    this.forest();
    this.root.name = 'lake';
  }

  /** The snow all the way round. */
  private land(): THREE.Mesh {
    const N = 288;
    const rs = [-1.2, -0.5, 0, 0.5, 1, 1.6, 2.2, 2.9].map((d) => ({ d, r: 0 })).concat([39.6, 40.8, 42.2, 43.6, 45, 46, 47, 48, 49, 50.2, 51.6, 53.2, 55, 57, 59.5, 62, 65, 69].map((r) => ({ d: 0, r })));
    const pos: number[] = [];
    for (let i = 0; i <= N; i++) {
      const a = (i / N) * PI * 2;
      for (const { d, r } of rs) {
        // (where the ice reaches far out the path's rings make way, or the snow would fold over itself)
        const p = at(a, r ? Math.max(r, shore(a) + 3.1 + (r - 39.6) * 0.4) : shore(a) + d);
        pos.push(p.x, ground(p.x, p.z), p.z);
      }
    }
    const idx: number[] = [];
    const M = rs.length;
    for (let i = 0; i < N; i++) for (let j = 0; j < M - 1; j++) {
      const [a, b, c, d] = [i * M + j, i * M + j + 1, (i + 1) * M + j, (i + 1) * M + j + 1];
      idx.push(a, c, b, b, c, d);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    const m = lamplit(snowMaterial({ color: '#8b96bd' }), 1.5);
    // many feet have been here: the path is trodden and a little greyer, with prints that point the way
    const was = m.onBeforeCompile;
    const key = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => {
      was.call(m, s, r);
      s.fragmentShader = s.fragmentShader.replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          float pr = length(vWPos.xz); float pa = atan(vWPos.x, -vWPos.z);
          vec2 pq = vec2(pa * ${RING.path.toFixed(1)}, pr - ${RING.path.toFixed(1)});
          float on = 1.0 - smoothstep(1.9, 3.1, abs(pq.y + 0.5 * sin(pa * 9.0)));
          float near = 1.0 - smoothstep(30.0, 75.0, length(vViewPosition));
          float dent = 0.0;
          for (int i = 0; i < 3; i++) {
            vec2 c = pq / vec2(0.95, 0.62) + float(i) * vec2(0.37, 0.61); vec2 id = floor(c) + float(i) * 17.0;
            vec2 e = (fract(c) - 0.5 - (vec2(mHash(id), mHash(id + 9.0)) - 0.5) * 0.45) * vec2(0.95, 0.62) / vec2(0.3, 0.13);
            dent = max(dent, (1.0 - smoothstep(0.6, 1.1, length(e))) * step(0.3, mHash(id + 4.0)));
          }
          diffuseColor.rgb *= 1.0 - on * (0.12 + 0.3 * dent * near + 0.1 * mNoise(pq * vec2(0.8, 2.0)));
        }`,
      );
    };
    m.customProgramCacheKey = () => `${key}|path`;
    const mesh = new THREE.Mesh(g, m);
    mesh.receiveShadow = true;
    mesh.name = 'land';
    return mesh;
  }

  /** Posts, ropes and hundreds of lamps. */
  private posts(): void {
    const b = new Build();
    const wood = lamplit(this.mats.get('wood', 1.4) as THREE.MeshStandardMaterial, 1.1);
    const snow = lamplit(winterPlain(), 1.1);
    const ropes = new Build();
    const rope = lamplit(this.mats.get('cloth', 0.4) as THREE.MeshStandardMaterial, 1.1);
    const [lamps, tones]: [number[], number[]] = [[], []];
    const c = new THREE.Color();
    let n = 0;
    for (let i = 0; i < SPANS; i++) {
      const a = (i + 0.5) * SPAN;
      const p = at(a, RING.posts);
      const y = ground(p.x, p.z);
      b.at([p.x, y, p.z], [0, inwards(a), 0]);
      b.add(wood, cyl(0.24, 0.17, HIGH.lamps - y + 0.5, 10).translate(0, (HIGH.lamps - y + 0.5) / 2, 0), '#7a5236');
      b.add(wood, box(0.16, 1.5, 0.16, 0.04), '#6a452c', [0.55, HIGH.lamps - y - 0.95, 0], [0, 0, 0.72]);
      b.add(wood, box(0.16, 1.5, 0.16, 0.04), '#6a452c', [-0.55, HIGH.lamps - y - 0.95, 0], [0, 0, -0.72]);
      b.add(snow, ball(0.34, 12, 8), '#dfe8fb', [0, HIGH.lamps - y + 0.55, 0], [0, 0, 0], [1, 0.72, 1]);
      b.add(snow, cushion(0.9, 0.42, 0.9, { seed: i, rings: 3, seg: 12 }), '#dfe8fb', [0, -0.06, 0]);
      b.at();
      // two ropes to the next one: the upper has lamps on it, from the lower hang the pictures
      const q = at(a + SPAN, RING.posts);
      const hang = (h: number, sag: number, k: number, out = new THREE.Vector3()) => out.lerpVectors(p, q, k).setY(h - 4 * k * (1 - k) * sag);
      for (const [h, sag, r] of [[HIGH.lamps, 1.05, 0.035], [HIGH.rope, 0.28, 0.05]] as const) {
        ropes.add(rope, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(Array.from({ length: 7 }, (_, j) => hang(h, sag, j / 6))), 10, r, 5), '#2c2430');
      }
      const m = 13;
      for (let j = 0; j < m; j++) {
        const l = hang(HIGH.lamps - 0.17, 1.05, (j + 0.5) / m);
        lamps.push(l.x, l.y, l.z, n);
        c.set(n % 5 === 2 ? TONES[(n * 7) % TONES.length] : '#ffb95e');
        tones.push(c.r, c.g, c.b);
        n++;
      }
    }
    b.into(this.root);
    // (thin black lines on the snow only look like a mistake)
    for (const m of ropes.into(this.root)) m.userData.noCast = true;
    const g = new THREE.IcosahedronGeometry(0.155, quality.tier.name === 'lav' ? 0 : 1);
    g.setAttribute('lamp', new THREE.InstancedBufferAttribute(new Float32Array(lamps), 4));
    g.setAttribute('tone', new THREE.InstancedBufferAttribute(new Float32Array(tones), 3));
    const mesh = new THREE.InstancedMesh(g, this.bulb, n);
    mesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, HIGH.lamps, 0), RING.posts + 2);
    mesh.userData.noShadow = true;
    mesh.name = 'lamps';
    this.root.add(mesh);
  }

  /** Tall spruces with a lot of snow on them, and light from the nearest post. */
  private forest(): void {
    const rng = new Rng(2027);
    const kinds = [0, 1, 2].map((i) => spruce({ h: [11, 14, 8.5][i], r: [3.5, 4.1, 3.0][i], tiers: [9, 11, 7][i], paws: 8, droop: 0.55, snow: 1.15, seed: i + 5, lod: quality.tier.name === 'lav' ? 0 : 1 }));
    const mat = winter({ lit: 'lamp', sway: 0.0007, twoSided: true, far: 0.55 });
    const spots: { a: number; r: number; k: number; s: number }[][] = [[], [], []];
    const many = Math.round(150 * Math.min(1, quality.tier.density));
    const shut = (a: number, r: number) => {
      const q = Math.atan2(Math.sin(a), Math.cos(a));
      // the view of the town stays open, and so does the way to the tower
      if (q > -0.62 && q < 0.72) return true;
      return this.open.some(([lo, hi]) => { const m = (lo + hi) / 2; return Math.abs(Math.atan2(Math.sin(a - m), Math.cos(a - m))) < (hi - lo) / 2 && r < 64; });
    };
    for (let i = 0, made = 0; i < many * 6 && made < many; i++) {
      const a = rng.range(0, PI * 2);
      const r = RING.trees - 1.5 + Math.pow(rng.next(), 1.5) * 22;
      if (shut(a, r)) continue;
      const p = at(a, r);
      if (spots.some((l) => l.some((o) => at(o.a, o.r).distanceTo(p) < 3.6 + o.s))) continue;
      spots[made % 3].push({ a, r, k: rng.range(0.55, 1), s: rng.range(0.8, 1.3) });
      made++;
    }
    const m4 = new THREE.Matrix4();
    const [p, q, s] = [new THREE.Vector3(), new THREE.Quaternion(), new THREE.Vector3()];
    const c = new THREE.Color();
    spots.forEach((list, i) => {
      const mesh = new THREE.InstancedMesh(kinds[i], mat, Math.max(1, list.length));
      mesh.count = list.length;
      const lamp = new Float32Array(Math.max(1, list.length) * 4);
      list.forEach((o, j) => {
        at(o.a, o.r, 0, p);
        const y = o.r > 66 ? -0.2 : ground(p.x, p.z) - 0.15;
        mesh.setMatrixAt(j, m4.compose(p.setY(y), q.setFromAxisAngle(UP, rng.range(0, 6.28)), s.set(o.s, o.s * rng.range(0.9, 1.15), o.s)));
        mesh.setColorAt(j, c.setScalar(o.k * 0.85));
        const l = at((Math.round(o.a / SPAN - 0.5) + 0.5) * SPAN, RING.posts, HIGH.lamps - 1);
        lamp.set([l.x, l.y, l.z, 2.6], j * 4);
      });
      mesh.geometry.setAttribute('lamp', new THREE.InstancedBufferAttribute(lamp, 4));
      mesh.computeBoundingSphere();
      mesh.name = 'spruces';
      this.trees.push(mesh);
      this.root.add(mesh);
    });
  }

  /** The lamps blink with the music instead of just glowing (0–1), at that beat. */
  party(k: number, beat: number): void {
    this.bulb.uniforms.uParty.value = k;
    this.bulb.uniforms.uTime.value = k > 0.5 ? beat * 0.5 : this.t;
  }

  update(dt: number): void {
    this.t += dt;
    if (this.bulb.uniforms.uParty.value < 0.5) this.bulb.uniforms.uTime.value = this.t;
  }

  dispose(): void {
    this.ice.dispose();
  }
}

/** Snow on things: white, soft, and it lets a little light through. */
function winterPlain(): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92 });
  m.name = 'lake-snow';
  return m;
}

/** Light on the ground that isn't one of the lamps': a soft round pool. `uK` = how strong it is. */
export function pool(color: THREE.ColorRepresentation, radius: number, k = 1): THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(
    new THREE.CircleGeometry(radius, 40).rotateX(-PI / 2),
    new THREE.ShaderMaterial({
      name: 'Pool', transparent: true, depthWrite: false, ...LIGHT, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2,
      uniforms: { uK: { value: k }, uC: { value: new THREE.Color(color) }, uR: { value: radius } },
      vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'varying vec2 vQ; uniform float uK; uniform float uR; uniform vec3 uC; void main() { float k = max(0.0, 1.0 - length(vQ) / uR); gl_FragColor = vec4(uC * k * k * uK, 1.0); }',
    }),
  );
  m.renderOrder = 1;
  m.userData.noShadow = true;
  return m;
}
