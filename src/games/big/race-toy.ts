import * as THREE from 'three';
import { NOISE3 } from '../../engine/gfx/fur.ts';
import { BUMP } from '../../engine/gfx/surface.ts';
import type { Paint, V3 } from '../../figures/shapes.ts';
import { STUFF } from '../../figures/stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What the vehicles, the wheels and the things from the boxes are made of.
//
//  There are four pictures, and each of them draws everything. So a whole
//  bathtub – enamel, brass, foam, rubber duck – is one single piece: every
//  point knows for itself whether it's metal or wood, and one material reads
//  that. A driver far away is drawn from a frozen copy in one piece, too.
// ─────────────────────────────────────────────────────────────────────────────

/** Roughness, metal, lacquer, light of its own – and the pattern: 0 none, 1 wood, 2 velvet, 3 knit, 4 bread, 5 brushed metal. */
const KINDS = {
  gloss: [0.3, 0, 1, 0, 0],
  paint: [0.42, 0, 0.6, 0, 0],
  matte: [0.86, 0, 0, 0, 0],
  rubber: [0.74, 0, 0.12, 0, 0],
  chrome: [0.13, 1, 0, 0, 0],
  gold: [0.23, 1, 0, 0, 0],
  metal: [0.36, 0.9, 0, 0, 5],
  wood: [0.5, 0, 0.35, 0, 1],
  velvet: [0.92, 0, 0, 0, 2],
  knit: [0.95, 0, 0, 0, 3],
  bread: [0.55, 0, 0.25, 0, 4],
  foam: [0.6, 0, 0.35, 0.1, 0],
  tinsel: [0.3, 0.45, 0, 0.5, 0],
  glow: [0.6, 0, 0, 1.1, 0],
  lamp: [0.5, 0, 0, 2.2, 0],
} as const satisfies Record<string, readonly [number, number, number, number, number]>;
export type ToyKind = keyof typeof KINDS;

const RIM = new THREE.Color('#fff0dc');
/** A little light from the camera's side: so that orange stays orange and blue blue, also in a forest at night. */
const FILL = new THREE.Color(0, 0, 0);
/** Where the four vehicles are, and (w) how much of each one sees in the picture that's being drawn now. The fifth is the snowball. */
const SEEN = { value: Array.from({ length: 5 }, () => new THREE.Vector4(1e6, 0, 0, 1)) };

/** How much each vehicle shines in all colours (it holds a star), and the time that makes them run. */
const GILD = { value: [0, 0, 0, 0] };
const CLOCK = { value: 0 };

let shared: THREE.MeshPhysicalMaterial | null = null;

/** The one material of everything that drives. `uniforms.uRim` = the light from behind (it follows the world). */
export function toyMaterial(): THREE.MeshPhysicalMaterial {
  if (shared) return shared;
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, metalness: 0, clearcoat: 1, clearcoatRoughness: 0.08 });
  m.name = 'toy';
  m.onBeforeCompile = (s) => {
    s.uniforms.uRimC = { value: RIM };
    s.uniforms.uFill = { value: FILL };
    s.uniforms.uSeen = SEEN;
    s.uniforms.uGild = GILD;
    s.uniforms.uClock = CLOCK;
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 toy; attribute float grain; attribute float whose; varying vec4 vToy; varying float vGrain; varying vec3 vObj; varying vec3 vObjN; uniform vec4 uSeen[5]; uniform float uGild[4]; varying float vSeen; varying float vGild;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vToy = toy; vGrain = grain; vObj = position; vObjN = normal;
        {
          // which vehicle does this belong to? the nearest one (a giant is tall) – except for wheels, which say so
          // themselves (\`whose\` = 10 + number; where a shape has no such list, the graphics card reads 0 or 1)
          vec4 mid = vec4(0.0, 0.0, 0.0, 1.0);
          #ifdef USE_INSTANCING
            mid = instanceMatrix * mid;
          #endif
          mid = modelMatrix * mid; vSeen = 1.0; vGild = 0.0; float best = 9.0;
          for (int i = 0; i < 4; i++) { vec3 q = mid.xyz - uSeen[i].xyz; q.y *= 0.35; float d = dot(q, q); if (whose > 9.5 ? abs(whose - 10.0 - float(i)) < 0.5 : d < best) { best = d; vSeen = uSeen[i].w; vGild = uGild[i]; } }
          if (whose > 13.5) vSeen = uSeen[4].w + 2.0;
        }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec4 vToy; varying float vGrain; varying vec3 vObj; varying vec3 vObjN; uniform vec3 uRimC, uFill; uniform float uClock; varying float vSeen; varying float vGild; float tH = 0.0;\n${NOISE3}\n${BUMP}`)
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        // (whoever comes right in front of a camera must not hide the one it follows: grains of it are left out, others in
        // every frame, so that the eye sees something thin. The snowball keeps its edge, like a ball of glass)
        {
          float seen = vSeen;
          if (seen > 1.5) { seen -= 2.0; float edge = 1.0 - abs(dot(normalize(vNormal), normalize(vViewPosition))); seen += (1.0 - seen) * 0.85 * edge * edge * smoothstep(0.0, 0.25, seen); }
          if (seen < 0.995 && seen < 0.004 + fract(52.9829189 * fract(dot(gl_FragCoord.xy + 5.588238 * mod(floor(uClock * 60.0), 64.0), vec2(0.06711056, 0.00583715))))) discard;
        }
        {
          vec3 p = vObj; float w = max(fwidth(p.x), max(fwidth(p.y), fwidth(p.z)));
          if (vGrain > 0.5 && vGrain < 1.5) {
            float k = 1.0 - smoothstep(0.02, 0.08, w); float f = mNoise3(vec3(p.x * 16.0, p.y * 16.0, p.z * 1.6)) * 0.6 + mNoise3(vec3(p.x * 34.0, p.y * 34.0, p.z * 3.0)) * 0.4;
            diffuseColor.rgb *= 1.0 + (f - 0.5) * 0.42 * k; tH = f * 0.006 * k;
          } else if (vGrain > 1.5 && vGrain < 2.5) {
            float f = mNoise3(p * 4.0) * 0.6 + mNoise3(p * 11.0) * 0.4; diffuseColor.rgb *= 0.86 + 0.28 * f;
            float k = 1.0 - smoothstep(0.004, 0.02, w); tH = mNoise3(p * 60.0) * 0.004 * k;
          } else if (vGrain > 2.5 && vGrain < 3.5) {
            float k = 1.0 - smoothstep(0.012, 0.05, w); vec3 a = abs(vObjN); float u = a.x > a.z ? p.z : p.x; float v = a.y > 0.8 ? p.z : p.y;
            float x = fract(u * 11.0) - 0.5; float y = fract(v * 13.0 + abs(x) * 1.3); float h = (1.0 - smoothstep(0.18, 0.5, abs(x))) * (0.45 + 0.55 * sin(y * 3.1416));
            tH = h * 0.014 * k; diffuseColor.rgb *= mix(1.0, 0.62 + 0.55 * h, k);
          } else if (vGrain > 3.5 && vGrain < 4.5) {
            float f = mNoise3(p * 5.0) * 0.5 + mNoise3(p * 14.0) * 0.5; diffuseColor.rgb *= 0.84 + 0.32 * f; float k = 1.0 - smoothstep(0.01, 0.05, w); tH = f * 0.012 * k;
          } else if (vGrain > 4.5) {
            float k = 1.0 - smoothstep(0.004, 0.03, w); float f = mNoise3(vec3(p.x * 6.0, p.y * 50.0, p.z * 6.0)); diffuseColor.rgb *= 1.0 + (f - 0.5) * 0.2 * k;
          }
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = vToy.x;')
      .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = vToy.y;')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nif (vGrain > 0.5) normal = sBump(-vViewPosition, normal, tH, 1.0);')
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\n#ifdef USE_CLEARCOAT\nmaterial.clearcoat = clamp(vToy.z, 0.0, 1.0);\n#endif')
      .replace(
        '#include <opaque_fragment>',
        `{
          float look = clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0); float f = pow(1.0 - look, 3.0);
          outgoingLight += diffuseColor.rgb * uFill * (0.3 + 0.7 * look);
          outgoingLight += uRimC * f * (0.12 + 0.3 * diffuseColor.rgb) * (1.0 - vToy.y) * (vGrain > 1.5 && vGrain < 3.5 ? 1.6 : 0.8);
          outgoingLight += diffuseColor.rgb * vToy.w;
          if (vGild > 0.001) {
            // all the colours of the rainbow run backwards along it
            vec3 bow = 0.5 + 0.5 * cos(6.2832 * (vObj.z * 0.24 - vObj.y * 0.2 + uClock * 1.3 + vec3(0.0, 0.33, 0.67)));
            outgoingLight = mix(outgoingLight, outgoingLight * 0.5 + bow * bow * (0.3 + 1.5 * f), vGild);
          }
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'toy';
  shared = m;
  return m;
}

/** The colour of the light that catches the edges (warm on the beach, blue in the forest). */
export function toyRim(color: THREE.ColorRepresentation, k = 1): void {
  RIM.set(color).multiplyScalar(k);
}

/** The light from the camera's side. */
export function toyFill(color: THREE.ColorRepresentation, k: number): void {
  FILL.set(color).multiplyScalar(k);
}

/** How much of vehicle `i` (4 = the snowball) one sees (0–1) in the picture that's about to be drawn. */
export function toySeen(i: number, at: THREE.Vector3, k: number): void {
  SEEN.value[i].set(at.x, at.y, at.z, k);
}

/** Vehicle `i` shines in all colours (0–1). */
export function toyGild(i: number, k: number): void {
  GILD.value[i] = k;
}
export function toyClock(t: number): void {
  CLOCK.value = t % 100;
}

const tM = new THREE.Matrix4();
const tN = new THREE.Matrix3();
const tQ = new THREE.Quaternion();
const tE = new THREE.Euler();
const tP = new THREE.Vector3();
const tS = new THREE.Vector3();
const tC = new THREE.Color();
const tV = new THREE.Vector3();

/** Collects painted pieces of all kinds and gives one geometry. */
export class Toy {
  private pos: number[] = [];
  private nor: number[] = [];
  private col: number[] = [];
  private toy: number[] = [];
  private grain: number[] = [];
  private idx: number[] = [];
  private readonly base = new THREE.Matrix4();

  /** Everything after this is built relative to a place (nothing = back to the middle). */
  at(pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    this.base.compose(tP.set(...pos), tQ.setFromEuler(tE.set(...rot)), tS.set(...s));
    return this;
  }

  /** `paint` sees the piece where it stands in the thing's own space (before `at`). `mirror`: also put it on the other side (−x). */
  add(kind: ToyKind, geo: THREE.BufferGeometry, paint: Paint, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    tM.compose(tP.set(...pos), tQ.setFromEuler(tE.set(...rot)), tS.set(...s));
    this.put(kind, geo, paint, tM);
    return this;
  }

  /** The same piece on both sides. */
  both(kind: ToyKind, geo: THREE.BufferGeometry, paint: Paint, pos: V3, rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    this.add(kind, geo, paint, pos, rot, scale);
    return this.add(kind, geo, paint, [-pos[0], pos[1], pos[2]], [rot[0], -rot[1], -rot[2]], scale);
  }

  /** Something along +y, one unit long, between two points. */
  rod(kind: ToyKind, r0: number, r1: number, paint: Paint, a: V3, b: V3, sides = 10): this {
    tV.set(b[0] - a[0], b[1] - a[1], b[2] - a[2]);
    const len = tV.length();
    tM.compose(tP.set(...a), tQ.setFromUnitVectors(new THREE.Vector3(0, 1, 0), tV.divideScalar(len)), tS.set(1, len, 1));
    this.put(kind, new THREE.CylinderGeometry(r1, r0, 1, sides, 1).translate(0, 0.5, 0), paint, tM);
    return this;
  }

  private put(kind: ToyKind, geo: THREE.BufferGeometry, paint: Paint, m: THREE.Matrix4): void {
    const k = KINDS[kind];
    const from = this.pos.length / 3;
    const p = geo.attributes.position;
    const q = geo.attributes.normal;
    const full = new THREE.Matrix4().multiplyMatrices(this.base, m);
    tN.getNormalMatrix(full);
    const flip = full.determinant() < 0;
    if (typeof paint !== 'function') tC.set(paint);
    for (let i = 0; i < p.count; i++) {
      tV.fromBufferAttribute(p, i).applyMatrix4(m);
      if (typeof paint === 'function') paint(tV.x, tV.y, tV.z, tC);
      tV.applyMatrix4(this.base);
      this.pos.push(tV.x, tV.y, tV.z);
      tV.fromBufferAttribute(q, i).applyMatrix3(tN).normalize();
      this.nor.push(tV.x, tV.y, tV.z);
      this.col.push(tC.r, tC.g, tC.b);
      this.toy.push(k[0], k[1], k[2], k[3]);
      this.grain.push(k[4]);
    }
    const n = geo.index ? geo.index.count : p.count;
    for (let i = 0; i < n; i += 3) {
      const [a, b, c] = geo.index ? [geo.index.getX(i), geo.index.getX(i + 1), geo.index.getX(i + 2)] : [i, i + 1, i + 2];
      if (flip) this.idx.push(from + a, from + c, from + b);
      else this.idx.push(from + a, from + b, from + c);
    }
  }

  /** What has been collected, as one geometry. */
  done(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setAttribute('toy', new THREE.Float32BufferAttribute(this.toy, 4));
    g.setAttribute('grain', new THREE.Float32BufferAttribute(this.grain, 1));
    g.setIndex(this.idx);
    this.pos = [];
    this.nor = [];
    this.col = [];
    this.toy = [];
    this.grain = [];
    this.idx = [];
    this.at();
    return g;
  }

  mesh(name = ''): THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial> {
    const m = new THREE.Mesh(this.done(), toyMaterial());
    m.name = name;
    return m;
  }
}

type Attr = 'position' | 'normal' | 'color' | 'toy' | 'grain';
const WIDTH: Record<Attr, number> = { position: 3, normal: 3, color: 3, toy: 4, grain: 1 };

/**
 * A figure as it sits right now, in one piece and in the space of `within`. Its
 * body hangs on bones, so every point goes where they take it. Only what's solid
 * comes along: a face is moved about by its own shader, glass and light are seen
 * through, and an outline is drawn inside out.
 */
export function freeze(root: THREE.Object3D, within: THREE.Object3D): THREE.BufferGeometry {
  within.updateWorldMatrix(true, false);
  root.updateMatrixWorld(true);
  const back = within.matrixWorld.clone().invert();
  const out: Record<Attr, number[]> = { position: [], normal: [], color: [], toy: [], grain: [] };
  const idx: number[] = [];
  const m = new THREE.Matrix4();
  const n = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const tip = new THREE.Vector3();
  const seen = (o: THREE.Object3D): boolean => {
    for (let q: THREE.Object3D | null = o; q && q !== root; q = q.parent) if (!q.visible) return false;
    return true;
  };
  root.traverse((o) => {
    const mesh = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
    if (!mesh.isMesh || !mesh.geometry.attributes.aSurf || !seen(mesh)) return;
    const mat = mesh.material;
    if (mat.transparent || mat.side === THREE.BackSide) return;
    const g = mesh.geometry;
    const { position: p, normal: q, color: c, aSurf: s } = g.attributes;
    const skin = mesh instanceof THREE.SkinnedMesh ? mesh : null;
    const from = out.grain.length;
    m.multiplyMatrices(back, mesh.matrixWorld);
    n.getNormalMatrix(m);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i);
      tip.fromBufferAttribute(q, i);
      if (skin) {
        // (a direction turns with the bones, too: they take a point just off the surface along)
        tip.multiplyScalar(0.01).add(v);
        skin.applyBoneTransform(i, v);
        skin.applyBoneTransform(i, tip);
        tip.sub(v);
      }
      v.applyMatrix4(m);
      tip.applyMatrix3(n).normalize();
      out.position.push(v.x, v.y, v.z);
      out.normal.push(tip.x, tip.y, tip.z);
      out.color.push(c.getX(i), c.getY(i), c.getZ(i));
      out.toy.push(s.getY(i), s.getZ(i) * mat.metalness, s.getW(i), s.getX(i) === STUFF.glow.grain ? 1 : 0);
      out.grain.push(0);
    }
    const list = g.index!;
    for (let k = 0; k < list.count; k++) idx.push(from + list.getX(k));
  });
  const g = new THREE.BufferGeometry();
  for (const k of Object.keys(WIDTH) as Attr[]) g.setAttribute(k, new THREE.Float32BufferAttribute(out[k], WIDTH[k]));
  g.setIndex(idx);
  return g;
}

/**
 * Several toys as one, with far fewer points: everything in the same little box
 * of space (that has the same colour and faces the same way) becomes one point.
 * It's what one sees of a vehicle far away, and what throws its shadow.
 */
export function rough(list: readonly { geo: THREE.BufferGeometry; at?: THREE.Matrix4 }[], cell: number): THREE.BufferGeometry {
  const at = new Map<number, number>();
  const sum: Record<Attr, number[]> = { position: [], normal: [], color: [], toy: [], grain: [] };
  const many: number[] = [];
  const idx: number[] = [];
  const known = new Set<number>();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const nm = new THREE.Matrix3();
  const box = (x: number) => Math.round(x / cell) + 128;
  const tone = (x: number) => Math.min(3, Math.round(x * 3));
  // (a driver has a hundred thousand points: so numbers as keys, and nothing made anew for each of them)
  const add = (to: number[], i: number, x: number, y: number, z: number) => {
    to[i] = (to[i] ?? 0) + x;
    to[i + 1] = (to[i + 1] ?? 0) + y;
    to[i + 2] = (to[i + 2] ?? 0) + z;
  };
  for (const { geo, at: m } of list) {
    const a = geo.attributes as unknown as Record<Attr, THREE.BufferAttribute>;
    if (m) nm.getNormalMatrix(m);
    const to: number[] = [];
    for (let i = 0; i < a.position.count; i++) {
      v.fromBufferAttribute(a.position, i);
      n.fromBufferAttribute(a.normal, i);
      if (m) {
        v.applyMatrix4(m);
        n.applyMatrix3(nm).normalize();
      }
      const [ax, ay, az] = [Math.abs(n.x), Math.abs(n.y), Math.abs(n.z)];
      const face = ax > ay && ax > az ? (n.x > 0 ? 0 : 1) : ay > az ? (n.y > 0 ? 2 : 3) : n.z > 0 ? 4 : 5;
      const [r, g, b] = [a.color.getX(i), a.color.getY(i), a.color.getZ(i)];
      const key = (((((box(v.x) * 256 + box(v.y)) * 256 + box(v.z)) * 6 + face) * 4 + tone(r)) * 4 + tone(g)) * 4 + tone(b);
      let k = at.get(key);
      if (k === undefined) at.set(key, (k = many.push(0) - 1));
      many[k]++;
      add(sum.position, k * 3, v.x, v.y, v.z);
      add(sum.normal, k * 3, n.x, n.y, n.z);
      add(sum.color, k * 3, r, g, b);
      add(sum.toy, k * 4, a.toy.getX(i), a.toy.getY(i), a.toy.getZ(i));
      sum.toy[k * 4 + 3] = (sum.toy[k * 4 + 3] ?? 0) + a.toy.getW(i);
      sum.grain[k] ??= 0;
      to.push(k);
    }
    const order = geo.index;
    const corner = (i: number) => to[order ? order.getX(i) : i];
    for (let i = 0; i < (order ? order.count : to.length); i += 3) {
      const [p, q, r] = [corner(i), corner(i + 1), corner(i + 2)];
      if (p === q || q === r || r === p) continue;
      const [low, high] = [Math.min(p, q, r), Math.max(p, q, r)];
      const key = (low * 2 ** 17 + (p + q + r - low - high)) * 2 ** 17 + high;
      if (known.has(key)) continue;
      known.add(key);
      idx.push(p, q, r);
    }
  }
  const g = new THREE.BufferGeometry();
  for (const name of Object.keys(WIDTH) as Attr[]) {
    const w = WIDTH[name];
    const arr = new Float32Array(sum[name].length);
    for (let i = 0; i < many.length; i++) for (let c = 0; c < w; c++) arr[i * w + c] = sum[name][i * w + c] / many[i];
    g.setAttribute(name, new THREE.BufferAttribute(arr, w));
  }
  g.normalizeNormals();
  g.setIndex(idx);
  return g;
}

/** The rough copy: always there in the shadow map, but in the picture only when `far` says so. */
export class Stand extends THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial> {
  far = false;

  constructor(geo: THREE.BufferGeometry) {
    super(geo, toyMaterial(), 1);
    this.setMatrixAt(0, new THREE.Matrix4());
    this.computeBoundingSphere();
    this.castShadow = true;
    // (three.js calls these right before it draws: nought copies cost nothing)
    this.onBeforeShadow = () => void (this.count = 1);
    this.onBeforeRender = () => void (this.count = this.far ? 1 : 0);
  }
}
