import * as THREE from 'three';
import { taper, type V3 } from '../../figures/shapes.ts';
import { canvasTex } from '../kit.ts';
import type { Mats } from './kit.ts';
import { lot, sheet } from './stue-land-kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Heaps of crumpled wrapping paper, left over from Christmas Eve: what one
//  digs in when one hunts for treasure in a living room. One shape, four kinds
//  of paper; however many heaps there are, they're a single draw call.
//
//    paperHeap(mats, kind)      – one heap by itself
//    new PaperHeaps(mats, max)  – a pool: set(i, …), hide(i)
// ─────────────────────────────────────────────────────────────────────────────

/** How wide a heap of size 1 is, and how high. */
export const HEAP_R = 2.5;
export const HEAP_H = 1.75;
export const HEAP_KINDS = 4;
/** Scraps that fly when somebody digs, for each kind of paper. */
export const HEAP_BITS: string[][] = [
  ['#b3202a', '#e9dfca', '#d9a441', '#cfc8ba'],
  ['#1f5f4e', '#e9dfca', '#c4232f', '#cfc8ba'],
  ['#274a86', '#e8c25a', '#e9dfca', '#cfc8ba'],
  ['#d8c49a', '#b3202a', '#7a5230', '#cfc8ba'],
];
const RIBBONS = ['#e0ae3c', '#c4232f', '#e6dcc4', '#b3202a'];

/** Four patterns on one sheet: hearts, trees, stars, and brown paper with red string. */
function patterns(): THREE.CanvasTexture {
  const S = 1024;
  const t = canvasTex(S, S, (c) => {
    const tile = (k: number, bg: string, draw: (w: number) => void) => {
      const w = S / 2;
      c.save();
      c.translate((k % 2) * w, Math.floor(k / 2) * w);
      c.beginPath();
      c.rect(0, 0, w, w);
      c.clip();
      c.fillStyle = bg;
      c.fillRect(0, 0, w, w);
      draw(w);
      c.restore();
    };
    const rows = (n: number, w: number, fn: (x: number, y: number, i: number) => void) => {
      for (let j = 0; j <= n; j++) for (let i = 0; i <= n; i++) fn(((i + (j % 2) / 2) / n) * w, (j / n) * w, i + j * 3);
    };
    tile(0, '#ab1d28', (w) =>
      rows(7, w, (x, y, i) => {
        c.fillStyle = i % 2 ? '#ecdfc6' : '#dca840';
        c.beginPath();
        c.moveTo(x, y + 19);
        c.bezierCurveTo(x - 34, y - 6, x - 16, y - 28, x, y - 9);
        c.bezierCurveTo(x + 16, y - 28, x + 34, y - 6, x, y + 19);
        c.fill();
      }),
    );
    tile(1, '#1c5747', (w) =>
      rows(6, w, (x, y, i) => {
        c.fillStyle = i % 3 ? '#e9dfca' : '#c4232f';
        for (let k = 0; k < 3; k++) {
          c.beginPath();
          c.moveTo(x, y - 34 + k * 15);
          c.lineTo(x - 12 - k * 5, y - 8 + k * 15);
          c.lineTo(x + 12 + k * 5, y - 8 + k * 15);
          c.fill();
        }
        c.fillRect(x - 3, y + 20, 6, 10);
      }),
    );
    tile(2, '#23437c', (w) => {
      for (let i = 0; i < 9; i++) {
        c.fillStyle = 'rgba(255,255,255,0.07)';
        c.fillRect(0, i * 60, w, 28);
      }
      rows(6, w, (x, y, i) => {
        c.fillStyle = i % 2 ? '#e8c25a' : '#e9e4d6';
        c.beginPath();
        for (let k = 0; k < 10; k++) {
          const [a, r] = [(k / 10) * Math.PI * 2, k % 2 ? 9 : 24];
          c.lineTo(x + Math.sin(a) * r, y - Math.cos(a) * r);
        }
        c.fill();
      });
    });
    tile(3, '#c9a468', (w) => {
      for (let i = 0; i < 1500; i++) {
        c.fillStyle = i % 2 ? 'rgba(90,56,24,0.16)' : 'rgba(255,236,196,0.2)';
        c.fillRect(Math.random() * w, Math.random() * w, 1.5 + Math.random() * 9, 1.4);
      }
      rows(5, w, (x, y) => {
        c.strokeStyle = '#a3202a';
        c.lineWidth = 6;
        for (let k = 0; k < 6; k++) {
          const a = (k / 6) * Math.PI * 2;
          c.beginPath();
          c.moveTo(x, y);
          c.lineTo(x + Math.cos(a) * 27, y + Math.sin(a) * 27);
          c.stroke();
        }
      });
    });
  });
  t.anisotropy = 8;
  return t;
}

const smooth = (t: number) => t * t * (3 - 2 * t);
/** Noise with sharp folds (0–1). */
function folds(x: number, y: number, z: number): number {
  const [i, j, k] = [Math.floor(x), Math.floor(y), Math.floor(z)];
  const [u, v, w] = [smooth(x - i), smooth(y - j), smooth(z - k)];
  const h = (a: number, b: number, c: number) => lot((i + a) * 17 + (j + b) * 59 + (k + c) * 113);
  const mix = THREE.MathUtils.lerp;
  const n = mix(mix(mix(h(0, 0, 0), h(1, 0, 0), u), mix(h(0, 1, 0), h(1, 1, 0), u), v), mix(mix(h(0, 0, 1), h(1, 0, 1), u), mix(h(0, 1, 1), h(1, 1, 1), u), v), w);
  return 1 - Math.abs(n * 2 - 1);
}

let shape: THREE.BufferGeometry | null = null;
/** The heap: a few paper balls, half-open sheets, and curls of ribbon (u < 0 = ribbon). */
function heapShape(): THREE.BufferGeometry {
  if (shape) return shape;
  const pos: number[] = [];
  const nor: number[] = [];
  const uvs: number[] = [];
  const shade: number[] = [];
  const [a, b, c, n, m] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  /** Every little face keeps most of its own direction: that's what makes it paper and not dough. */
  const put = (g: THREE.BufferGeometry, uv: ((x: number, y: number, z: number) => [number, number]) | null, crisp: number) => {
    const q = g.index ? g.toNonIndexed() : g;
    q.computeVertexNormals();
    const p = q.attributes.position;
    // soft normals by place, to blend with
    const soft = new Map<string, THREE.Vector3>();
    const key = (i: number) => `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    for (let i = 0; i < p.count; i++) {
      const k = key(i);
      const v = soft.get(k) ?? new THREE.Vector3();
      soft.set(k, v.add(m.fromBufferAttribute(q.attributes.normal, i)));
    }
    for (let i = 0; i < p.count; i += 3) {
      a.fromBufferAttribute(p, i);
      b.fromBufferAttribute(p, i + 1);
      c.fromBufferAttribute(p, i + 2);
      n.crossVectors(m.copy(b).sub(a), c.clone().sub(a)).normalize();
      for (let j = 0; j < 3; j++) {
        const v = [a, b, c][j];
        pos.push(v.x, Math.max(0.03, v.y), v.z);
        m.copy(soft.get(key(i + j))!).normalize().lerp(n, crisp).normalize();
        nor.push(m.x, m.y, m.z);
        uvs.push(...(uv ? uv(v.x, v.y, v.z) : ([-1, 0] as [number, number])));
        // deep down between the balls it's dark
        shade.push(0.42 + 0.58 * Math.min(1, Math.max(0, v.y * 0.75 + Math.hypot(v.x, v.z) * 0.22 - 0.1)));
      }
    }
  };
  // paper balls: a ball of folds
  const balls: [number, number, number, number, number][] = [[-0.55, 0.62, 0.35, 0.95, 1], [0.85, 0.55, -0.35, 0.86, 2], [0.1, 1.12, -0.15, 0.78, 3], [-0.4, 0.44, -1.15, 0.7, 4], [0.75, 0.42, 1.1, 0.66, 5], [1.75, 0.3, 0.5, 0.46, 6], [-1.7, 0.32, -0.35, 0.5, 7]];
  for (const [x, y, z, r, k] of balls) {
    const g = new THREE.IcosahedronGeometry(1, r > 0.7 ? 4 : 2);
    const p = g.attributes.position;
    for (let i = 0; i < p.count; i++) {
      a.fromBufferAttribute(p, i).normalize();
      const f = 0.68 + 0.3 * folds(a.x * 1.7 + k * 9, a.y * 1.7, a.z * 1.7) + 0.15 * folds(a.x * 3.9, a.y * 3.9 + k * 5, a.z * 3.9);
      p.setXYZ(i, x + a.x * r * f, y + a.y * r * f * 0.92, z + a.z * r * f);
    }
    // each ball shows its own part of the pattern, spread from its top and down on all sides
    const [ou, ov] = [0.42 + lot(k) * 0.16, 0.42 + lot(k + 9) * 0.16];
    put(g, (px, py, pz) => {
      n.set(px - x, (py - y) / 0.92, pz - z).normalize();
      const far = (Math.acos(n.y) * r) / 4.6 / (Math.hypot(n.x, n.z) || 1);
      return [ou + n.x * far, ov - n.z * far];
    }, 0.3);
  }
  // sheets that were only thrown there
  for (const [x, z, turn, size, k] of [[-1.1, 0.95, 0.5, 2.3, 0], [1.2, -1.1, 2.4, 2.1, 1], [-1.0, -1.0, 3.9, 1.9, 2], [0.5, 1.5, 5.3, 1.6, 3]] as const) {
    const [ct, st] = [Math.cos(turn), Math.sin(turn)];
    const g = sheet(11, 11, (u, v): V3 => {
      const [lx, lz] = [(u - 0.5) * size, (v - 0.5) * size];
      const f = folds(u * 3.1 + k * 7, v * 3.1, k * 3.7);
      const g2 = folds(u * 7 + k, v * 7 + 4, k * 1.7);
      // one edge leans on the heap, the others curl up from the floor
      const lean = Math.max(0, 0.5 - v) * 1.25;
      const y = 0.05 + f * 0.36 + g2 * 0.12 + lean + Math.max(0, Math.abs(u - 0.5) + Math.abs(v - 0.5) - 0.66) * 1.1;
      return [x + lx * ct + lz * st, y, z - lx * st + lz * ct];
    });
    const p = g.attributes.position;
    const at = new Map<string, [number, number]>();
    for (let i = 0; i < p.count; i++) at.set(`${p.getX(i).toFixed(3)},${p.getZ(i).toFixed(3)}`, [0.06 + ((i % 12) / 11) * 0.7, 0.08 + (Math.floor(i / 12) / 11) * 0.7]);
    put(g, (px, _py, pz) => at.get(`${px.toFixed(3)},${pz.toFixed(3)}`) ?? [0.5, 0.5], 0.3);
  }
  // ribbon, curled with the back of a knife
  for (const [x, y, z, turn, k] of [[-0.2, 1.5, 0.5, 0.4, 0], [0.9, 0.95, 0.4, 2.2, 1], [-1.4, 0.7, -0.7, 4, 2]] as const) {
    const g = sheet(44, 1, (u, v): V3 => {
      const w = u * 13 + k;
      const r = 0.24 + u * 0.13;
      const d = u * 2.3;
      return [x + Math.cos(turn) * d + Math.cos(w) * r, Math.max(0.1, y + 0.16 - d * 0.62 + Math.sin(w) * r) + (v - 0.5) * 0.02, z + Math.sin(turn) * d + (v - 0.5) * 0.24];
    });
    put(g, null, 0.1);
  }
  put(taper([[-0.6, 1.3, 0.9], [0.1, 1.72, 0.55], [0.7, 1.45, -0.3], [1.3, 0.8, -0.9]], [0.06, 0.06], 5, 16), null, 0);
  shape = new THREE.BufferGeometry();
  shape.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  shape.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  shape.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  shape.setAttribute('shade', new THREE.Float32BufferAttribute(shade, 1));
  return shape;
}

/**
 * What makes it paper: it was squeezed in seven directions, and every squeeze
 * left flat faces with sharp creases between them. Along a crease the print has
 * worn off. Returns the slope there; `edge` = how far it is to the nearest crease.
 */
const CRUMPLE = /* glsl */ `
  vec3 pSqueeze(vec3 p, vec3 d, float f, float o, float a, inout float edge) {
    float t = fract(dot(p, d) * f + o) - 0.5;
    edge = min(edge, min(abs(t), 0.5 - abs(t)) / f);
    return d * (t < 0.0 ? -a : a);
  }
  vec3 pCrumple(vec3 p, out float edge) {
    edge = 9.0;
    // (not quite straight: no two places were squeezed alike)
    vec3 q = p + 0.09 * sin(p.yzx * 2.3 + vec3(0.7, 2.9, 5.2)) + 0.03 * sin(p.zxy * 5.9 + vec3(4.1, 1.3, 3.0));
    vec3 g = pSqueeze(q, vec3(0.62, 0.55, -0.56), 1.13, 0.21, 0.3, edge);
    g += pSqueeze(q, vec3(-0.71, 0.31, -0.63), 1.47, 0.64, 0.27, edge);
    g += pSqueeze(q, vec3(0.18, -0.52, -0.83), 1.31, 0.37, 0.28, edge);
    g += pSqueeze(q, vec3(-0.35, -0.86, 0.37), 1.79, 0.83, 0.22, edge);
    g += pSqueeze(q, vec3(0.94, -0.12, 0.31), 1.61, 0.09, 0.24, edge);
    g += pSqueeze(q, vec3(0.27, 0.77, 0.58), 2.37, 0.52, 0.18, edge);
    g += pSqueeze(q, vec3(-0.51, 0.09, 0.86), 2.71, 0.71, 0.16, edge);
    return g;
  }`;

const stuffs = new WeakMap<Mats, THREE.MeshStandardMaterial>();
/** Wrapping paper: printed on one side, white on the other. */
function paperStuff(mats: Mats): THREE.MeshStandardMaterial {
  let m = stuffs.get(mats);
  if (m) return m;
  m = new THREE.MeshStandardMaterial({ map: patterns(), roughness: 0.42, metalness: 0.06, side: THREE.DoubleSide });
  m.name = 'wrapping paper';
  const ribbons = RIBBONS.map((c) => new THREE.Color(c));
  m.onBeforeCompile = (s) => {
    s.uniforms.uRibbon = { value: ribbons };
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float shade; attribute float kind; varying float vShade; flat varying float vKind; varying vec3 vPaper; flat varying mat3 vTurn;')
      .replace('#include <uv_vertex>', 'vShade = shade; vKind = kind; vMapUv = uv; vPaper = position; vTurn = mat3(modelViewMatrix) * mat3(instanceMatrix); vTurn /= length(vTurn[0]);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>
        uniform vec3 uRibbon[4]; varying float vShade; flat varying float vKind; varying vec3 vPaper; flat varying mat3 vTurn; float hRib = 0.0; vec3 hFold = vec3(0.0);
        ${CRUMPLE}`)
      .replace(
        '#include <map_fragment>',
        /* glsl */ `
        {
          int k = int(vKind + 0.5);
          hRib = step(vMapUv.x, -0.001);
          vec2 q = clamp(vMapUv, 0.012, 0.988) * 0.5 + vec2(mod(vKind, 2.0), 1.0 - floor(vKind * 0.5)) * 0.5;
          vec3 c = texture2D(map, q).rgb;
          if (!gl_FrontFacing) c = vec3(0.62, 0.59, 0.53);
          float edge; hFold = pCrumple(vPaper, edge) * (1.0 - hRib);
          float px = max(fwidth(vPaper.x), max(fwidth(vPaper.y), fwidth(vPaper.z)));
          // (the print is only worn here and there)
          float worn = smoothstep(0.1, 0.9, sin(vPaper.x * 2.9 + vPaper.y * 1.7) * sin(vPaper.z * 3.3 - vPaper.y * 2.1 + 1.0) + 0.35);
          c = mix(c, c * 0.75 + 0.16, (1.0 - smoothstep(0.0, 0.007 + px * 0.8, edge)) * (1.0 - smoothstep(0.02, 0.07, px)) * worn);
          c = mix(c, uRibbon[k], hRib);
          diffuseColor.rgb = c * vShade;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = mix(gl_FrontFacing ? 0.36 : 0.8, 0.24, hRib);')
      .replace('#include <normal_fragment_maps>', '{ vec3 g = vTurn * hFold * faceDirection; g -= dot(g, normal) * normal; normal = normalize(normal - g); }')
      .replace(
        '#include <opaque_fragment>',
        /* glsl */ `
        // paper lets a little light through, and its folds catch the lamp
        outgoingLight += diffuseColor.rgb * 0.075;
        outgoingLight += diffuseColor.rgb * pow(1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0), 3.0) * 0.25;
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => 'stue-paper';
  stuffs.set(mats, m);
  return m;
}

/** One heap of paper, `kind` 0–3. Its foot is in the origin; it's about 5 wide and 1.8 high. */
export function paperHeap(mats: Mats, kind = 0): THREE.Mesh {
  const heaps = new PaperHeaps(mats, 1);
  heaps.set(0, 0, 0, 0, 0, 1, 1, kind);
  return heaps.root;
}

/** Many heaps in one draw call. */
export class PaperHeaps {
  readonly root: THREE.InstancedMesh;
  private kinds: THREE.InstancedBufferAttribute;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly p = new THREE.Vector3();
  private readonly s = new THREE.Vector3();

  constructor(
    mats: Mats,
    readonly max: number,
  ) {
    const g = heapShape().clone();
    this.kinds = new THREE.InstancedBufferAttribute(new Float32Array(max).map((_v, i) => i % HEAP_KINDS), 1);
    g.setAttribute('kind', this.kinds);
    this.root = new THREE.InstancedMesh(g, paperStuff(mats), max);
    this.root.name = 'paper heaps';
    this.root.frustumCulled = false;
    this.root.castShadow = this.root.receiveShadow = true;
    for (let i = 0; i < max; i++) this.hide(i);
  }

  /** Put heap `i` somewhere. `squash` 1 = as it was left, 0 = trodden flat. */
  set(i: number, x: number, y: number, z: number, rot = 0, scale = 1, squash = 1, kind = this.kinds.getX(i)): void {
    // (flat, but not gone: it spreads a little instead)
    const flat = 1 - Math.min(1, Math.max(0, squash));
    this.m.compose(this.p.set(x, y, z), this.q.setFromAxisAngle(UP, rot), this.s.set(scale * (1 + flat * 0.3), scale * (1 - flat * 0.86), scale * (1 + flat * 0.3)));
    this.root.setMatrixAt(i, this.m);
    this.root.instanceMatrix.needsUpdate = true;
    if (kind !== this.kinds.getX(i)) {
      this.kinds.setX(i, kind);
      this.kinds.needsUpdate = true;
    }
  }

  hide(i: number): void {
    this.root.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    this.root.instanceMatrix.needsUpdate = true;
  }
}
const UP = new THREE.Vector3(0, 1, 0);
