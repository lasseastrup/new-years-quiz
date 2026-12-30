import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { remember } from '../../engine/gfx/revive.ts';
import { surface, type SurfaceOpts } from '../../engine/gfx/surface.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A floor to paint on. The paint is wet and thick: blots flow together, the
//  edges bulge and shine. What it looks like is remembered in a picture on the
//  graphics card (red = the kids' paint, green = the parents', blue = ink);
//  who owns what is counted in a grid of small squares here on the side.
// ─────────────────────────────────────────────────────────────────────────────

const BATCH = 160;
export const INK = 'ink';
export type Paint = TeamId | typeof INK | null;

export interface PaintOpts {
  w: number;
  h: number;
  /** Height of the floor. */
  y: number;
  colors: Record<TeamId, string>;
  base: THREE.MeshStandardMaterialParameters;
  grain: SurfaceOpts;
  /** How the paint looks: wet paint, icing with sprinkles, or light in the dark. */
  kind: 'paint' | 'icing' | 'neon';
  /** The floor's own colour, worked out from `p` (x, z): change `col`. */
  pattern?: string;
}

const STAMP_VERT = /* glsl */ `
  attribute vec4 iA; attribute vec4 iB; attribute vec4 iC;
  uniform vec2 uSize;
  varying vec2 vQ; varying vec4 vB; varying float vSeed; varying float vLong;
  void main() {
    vec2 q = position.xy * 1.4;
    vQ = q; vB = iB; vSeed = iA.w; vLong = iC.z;
    vec2 p = q * iA.z * vec2(iC.z, 1.0);
    p = vec2(p.x * iC.x - p.y * iC.y, p.x * iC.y + p.y * iC.x) + iA.xy;
    gl_Position = vec4(p.x / uSize.x * 2.0, -p.y / uSize.y * 2.0, 0.0, 1.0);
  }`;
const STAMP_FRAG = /* glsl */ `
  varying vec2 vQ; varying vec4 vB; varying float vSeed; varying float vLong;
  ${MAT_NOISE}
  void main() {
    float d = length(vQ);
    vec2 dir = vQ / max(d, 0.001);
    float wild = clamp(vB.w - 1.0, 0.0, 1.0);
    // a ragged edge with a few long tongues
    float n = mNoise(dir * 1.7 + vSeed * 7.3) - 0.5;
    float t = mNoise(dir * 4.6 + vSeed * 3.1);
    float R = 0.8 + n * (0.12 + 0.3 * wild) + smoothstep(0.72, 0.95, t) * 0.3 * wild;
    float a = (1.0 - smoothstep(R - 0.34, R, d));
    // drops that flew a little further
    for (int i = 0; i < 6; i++) {
      float k = float(i) + vSeed * 17.0;
      float an = mHash(vec2(k, 1.3)) * 6.2832;
      float r = 0.05 + 0.08 * mHash(vec2(k, 4.7));
      vec2 c = vec2(cos(an), sin(an)) * (0.98 + 0.28 * mHash(vec2(k, 9.1)));
      a = max(a, (1.0 - smoothstep(r * 0.35, r, length(vQ - c))) * wild);
    }
    if (a < 0.01) discard;
    gl_FragColor = vec4(vB.rgb, a * min(1.0, vB.w));
  }`;

export class PaintFloor {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  /** How much of the floor each team has (0–1). */
  readonly share: Record<TeamId, number> = { kids: 0, adults: 0 };
  /** The owners, square by square: 0 nobody, 1 the kids, 2 the parents, 3 ink. */
  readonly grid: Uint8Array;
  readonly nx: number;
  readonly nz: number;
  readonly cell = 0.26;
  private count = [0, 0, 0, 0];
  private target: THREE.WebGLRenderTarget;
  private stamps: THREE.InstancedBufferGeometry;
  private a = new Float32Array(BATCH * 4);
  private b = new Float32Array(BATCH * 4);
  private c = new Float32Array(BATCH * 4);
  private queue: number[][] = [];
  private scene = new THREE.Scene();
  private cam = new THREE.Camera();
  private stampMat: THREE.ShaderMaterial;
  private readonly u = {
    tPaint: { value: null as THREE.Texture | null },
    uKids: { value: new THREE.Color() },
    uAdults: { value: new THREE.Color() },
    uPSize: { value: new THREE.Vector2() },
    uPTime: { value: 0 },
    /** 1 = the paint is as flat as in a book (seen from above at the end). */
    uDry: { value: 0 },
    /** A ring of light running out: x, z and how far it has come. */
    uRing: { value: new THREE.Vector3(0, 0, 99) },
  };

  constructor(
    private renderer: THREE.WebGLRenderer,
    readonly o: PaintOpts,
  ) {
    this.nx = Math.ceil(o.w / this.cell);
    this.nz = Math.ceil(o.h / this.cell);
    this.grid = new Uint8Array(this.nx * this.nz);
    const res = 44;
    this.target = new THREE.WebGLRenderTarget(Math.round(o.w * res), Math.round(o.h * res), { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, magFilter: THREE.LinearFilter });
    this.target.texture.name = 'paint';
    this.target.texture.anisotropy = 8;
    const g = new THREE.InstancedBufferGeometry();
    const quad = new THREE.PlaneGeometry(2, 2);
    g.index = quad.index;
    g.setAttribute('position', quad.attributes.position);
    g.setAttribute('iA', new THREE.InstancedBufferAttribute(this.a, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iB', new THREE.InstancedBufferAttribute(this.b, 4).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('iC', new THREE.InstancedBufferAttribute(this.c, 4).setUsage(THREE.DynamicDrawUsage));
    this.stamps = g;
    this.stampMat = new THREE.ShaderMaterial({ vertexShader: STAMP_VERT, fragmentShader: STAMP_FRAG, uniforms: { uSize: { value: new THREE.Vector2(o.w, o.h) } }, transparent: true, depthTest: false, depthWrite: false, side: THREE.DoubleSide });
    const m = new THREE.Mesh(g, this.stampMat);
    m.frustumCulled = false;
    this.scene.add(m);
    this.clear();
    remember(renderer, this.target, () => this.repaint());

    this.u.tPaint.value = this.target.texture;
    this.u.uKids.value.set(o.colors.kids);
    this.u.uAdults.value.set(o.colors.adults);
    this.u.uPSize.value.set(o.w, o.h);
    const mat = surface(new THREE.MeshPhysicalMaterial({ roughness: 0.85, clearcoat: 0.0001, ...o.base }), { world: true, ...o.grain });
    const inner = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => {
      inner.call(mat, s, r);
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vFloor;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvFloor = position.xz;');
      s.fragmentShader = s.fragmentShader
        .replace(
          '#include <common>',
          `#include <common>
          varying vec2 vFloor;
          uniform sampler2D tPaint; uniform vec3 uKids; uniform vec3 uAdults; uniform vec2 uPSize; uniform float uPTime; uniform float uDry; uniform vec3 uRing;
          float gPaint; float gThick; vec2 gSlope; vec3 gPaintCol; float gEdge;
          ${MAT_NOISE}
          ${PAINT_GLSL}`,
        )
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            vec3 col = diffuseColor.rgb;
            vec2 p = vFloor;
            ${o.pattern ?? ''}
            paintAt(p);
            ${o.kind === 'icing' ? SPRINKLES : ''}
            diffuseColor.rgb = mix(col, gPaintCol${o.kind === 'neon' ? ' * 0.32' : ''}, gPaint);
          }`,
        )
        .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, ${o.kind === 'icing' ? '0.26' : '0.14'} + uDry * 0.5, gPaint);`)
        .replace(
          '#include <normal_fragment_maps>',
          `#include <normal_fragment_maps>
          vec2 dh = vec2(dFdx(gThick) + dot(gSlope, dFdx(vFloor)), dFdy(gThick) + dot(gSlope, dFdy(vFloor)));
          normal = normalize(mix(normal, sBump(-vViewPosition, normalize(vNormal), dh * ${o.kind === 'icing' ? '0.3' : '0.2'} * (1.0 - uDry * 0.7)), gPaint));`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          `#include <emissivemap_fragment>
          totalEmissiveRadiance += vec3(0.7, 1.0, 0.85) * (1.0 - smoothstep(0.0, 0.5, abs(length(vFloor - uRing.xy) - uRing.z))) * (1.0 - smoothstep(2.0, 9.0, uRing.z)) * 1.6;
          ${o.kind === 'neon' ? 'totalEmissiveRadiance += gPaintCol * gPaint * (0.34 + 0.3 * mNoise(vFloor * 0.6 + uPTime * 0.5)) + gPaintCol * gEdge * 1.1;' : ''}`,
        );
    };
    const key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => `${key}|paint-${o.kind}-${(o.pattern ?? '').length}`;
    const geo = new THREE.PlaneGeometry(o.w, o.h).rotateX(-Math.PI / 2);
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.position.y = o.y;
    this.mesh.receiveShadow = true;
  }

  private clear(): void {
    const old = this.renderer.getRenderTarget();
    const col = this.renderer.getClearColor(new THREE.Color());
    const al = this.renderer.getClearAlpha();
    this.renderer.setRenderTarget(this.target);
    this.renderer.setClearColor(0x000000, 1);
    this.renderer.clear();
    this.renderer.setRenderTarget(old);
    this.renderer.setClearColor(col, al);
  }

  /** The graphics card has lost the picture: paint it again from the squares, one small blot for each. */
  private repaint(): void {
    this.clear();
    const { nx, cell, o } = this;
    this.grid.forEach((v, k) => {
      if (!v) return;
      const [x, z] = [((k % nx) + 0.5) * cell - o.w / 2, (Math.floor(k / nx) + 0.5) * cell - o.h / 2];
      this.queue.push([x, z, cell * 1.3, Math.random() * 10, v === 1 ? 1 : 0, v === 2 ? 1 : 0, v === 3 ? 1 : 0, 1, 1, 0, 1, 0]);
    });
  }

  /** A ring of light runs out over the paint. */
  ripple(x: number, z: number): void {
    this.u.uRing.value.set(x, z, 0);
  }

  set dry(k: number) {
    this.u.uDry.value = k;
  }

  /**
   * A blot. `wild` 0 = a neat round one (a brush), 1 = a splash with tongues
   * and drops; `long` stretches it along `angle`. null washes the paint away.
   */
  splat(x: number, z: number, r: number, who: Paint, wild = 0, long = 1, angle = 0): void {
    const v = who === 'kids' ? [1, 0, 0] : who === 'adults' ? [0, 1, 0] : who === INK ? [0, 0, 1] : [0, 0, 0];
    this.queue.push([x, z, r, Math.random() * 10, v[0], v[1], v[2], 1 + wild, Math.cos(angle), Math.sin(angle), long, 0]);
    // the same in the grid (without the ragged edge)
    const id = who === 'kids' ? 1 : who === 'adults' ? 2 : who === INK ? 3 : 0;
    const e = r * 0.82;
    const { cell, nx, nz } = this;
    const c = Math.cos(angle);
    const s = Math.sin(angle);
    const reach = e * Math.max(1, long);
    const x0 = Math.max(0, Math.floor((x - reach + this.o.w / 2) / cell));
    const x1 = Math.min(nx - 1, Math.ceil((x + reach + this.o.w / 2) / cell));
    const z0 = Math.max(0, Math.floor((z - reach + this.o.h / 2) / cell));
    const z1 = Math.min(nz - 1, Math.ceil((z + reach + this.o.h / 2) / cell));
    for (let j = z0; j <= z1; j++) {
      for (let i = x0; i <= x1; i++) {
        const dx = (i + 0.5) * cell - this.o.w / 2 - x;
        const dz = (j + 0.5) * cell - this.o.h / 2 - z;
        const u = (dx * c + dz * s) / long;
        const w = -dx * s + dz * c;
        if (u * u + w * w > e * e) continue;
        const k = j * nx + i;
        const old = this.grid[k];
        if (old === id) continue;
        this.count[old]--;
        this.count[id]++;
        this.grid[k] = id;
      }
    }
    const all = nx * nz;
    this.share.kids = this.count[1] / all;
    this.share.adults = this.count[2] / all;
  }

  /** Whose paint is under (x, z)? */
  at(x: number, z: number): Paint {
    const i = Math.floor((x + this.o.w / 2) / this.cell);
    const j = Math.floor((z + this.o.h / 2) / this.cell);
    if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) return null;
    const v = this.grid[j * this.nx + i];
    return v === 1 ? 'kids' : v === 2 ? 'adults' : v === 3 ? INK : null;
  }

  /** How much of an area (half sizes) a team does NOT have (0–1), for the computer's players. */
  lack(team: TeamId, x: number, z: number, hx: number, hz: number): number {
    let n = 0;
    let miss = 0;
    const id = team === 'kids' ? 1 : 2;
    for (let a = -1; a <= 1; a += 0.5) {
      for (let b = -1; b <= 1; b += 0.5) {
        const i = Math.floor((x + a * hx + this.o.w / 2) / this.cell);
        const j = Math.floor((z + b * hz + this.o.h / 2) / this.cell);
        if (i < 0 || j < 0 || i >= this.nx || j >= this.nz) continue;
        n++;
        if (this.grid[j * this.nx + i] !== id) miss++;
      }
    }
    return n ? miss / n : 0;
  }

  update(dt: number): void {
    this.u.uPTime.value += dt;
    this.u.uRing.value.z += dt * 9;
    if (!this.queue.length) return;
    const r = this.renderer;
    const old = r.getRenderTarget();
    const auto = r.autoClear;
    r.autoClear = false;
    while (this.queue.length) {
      const list = this.queue.splice(0, BATCH);
      list.forEach((q, i) => {
        this.a.set(q.slice(0, 4), i * 4);
        this.b.set(q.slice(4, 8), i * 4);
        this.c.set(q.slice(8, 12), i * 4);
      });
      this.stamps.instanceCount = list.length;
      for (const n of ['iA', 'iB', 'iC']) this.stamps.attributes[n].needsUpdate = true;
      r.setRenderTarget(this.target);
      r.render(this.scene, this.cam);
    }
    r.setRenderTarget(old);
    r.autoClear = auto;
  }

  dispose(): void {
    this.target.dispose();
    this.stamps.dispose();
    this.stampMat.dispose();
  }
}

/** Where the paint is, how thick, and whose. */
const PAINT_GLSL = /* glsl */ `
  float paintHigh(vec2 p) {
    vec4 m = texture2D(tPaint, vec2(p.x / uPSize.x + 0.5, 0.5 - p.y / uPSize.y));
    return smoothstep(0.42, 0.86, max(m.r, max(m.g, m.b))) * 0.8;
  }
  void paintAt(vec2 p) {
    vec4 m = texture2D(tPaint, vec2(p.x / uPSize.x + 0.5, 0.5 - p.y / uPSize.y));
    float big = max(m.r, max(m.g, m.b));
    float w = max(fwidth(big) * 0.75, 0.012);
    gPaint = smoothstep(0.5 - w, 0.5 + w, big);
    // the border between two colours is as sharp as the screen allows, but no sharper: then it would have stair steps
    float duo = m.r - m.g;
    float ink = m.b - max(m.r, m.g);
    vec2 soft = max(vec2(fwidth(duo), fwidth(ink)) * 0.75, 0.01);
    vec3 c = mix(mix(uAdults, uKids, smoothstep(-soft.x, soft.x, duo)), vec3(0.012, 0.01, 0.03), smoothstep(-soft.y, soft.y, ink));
    // thick in the middle, a round edge, and slow waves in the surface
    float n = mNoise(p * 1.3 + vec2(0.0, uPTime * 0.05)) * 0.6 + mNoise(p * 3.4 + 4.0) * 0.4;
    gThick = n * 0.55;
    // (the edges are measured in the paint and not on the screen: dFdx only knows blocks of two by two pixels, and they show)
    vec2 e = max((abs(dFdx(p)) + abs(dFdy(p))) * 0.75, 0.03);
    gSlope = vec2(paintHigh(p + vec2(e.x, 0.0)) - paintHigh(p - vec2(e.x, 0.0)), paintHigh(p + vec2(0.0, e.y)) - paintHigh(p - vec2(0.0, e.y))) / (2.0 * e);
    gPaintCol = c * (0.86 + 0.22 * n);
    gEdge = smoothstep(0.3, 0.5, big) * (1.0 - smoothstep(0.5, 0.72, big));
  }`;

/** Coloured sprinkles on top of the icing. */
const SPRINKLES = /* glsl */ `
  {
    vec2 g = p * 1.75; vec2 id = floor(g);
    float px = max(0.01, max(fwidth(g.x), fwidth(g.y)) * 0.6);
    for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
      vec2 c = id + vec2(float(i), float(j));
      float h1 = mHash(c + 0.7); float h2 = mHash(c * 1.7 + 3.1); float h3 = mHash(c * 2.3 + 8.0);
      if (h3 < 0.35) continue;
      vec2 o = c + 0.25 + 0.5 * vec2(h1, h2);
      vec4 at = texture2D(tPaint, vec2(o.x / 1.75 / uPSize.x + 0.5, 0.5 - o.y / 1.75 / uPSize.y));
      if (max(at.r, at.g) < 0.85) continue;
      float an = h1 * 6.2832; vec2 q = g - o; q = vec2(q.x * cos(an) + q.y * sin(an), -q.x * sin(an) + q.y * cos(an));
      q.x = abs(q.x) - 0.16; q.x = max(q.x, 0.0);
      float s = 1.0 - smoothstep(0.065 - px, 0.065 + px, length(q));
      vec3 sc = h2 < 0.2 ? vec3(1.0, 0.95, 0.85) : h2 < 0.4 ? vec3(1.0, 0.72, 0.1) : h2 < 0.6 ? vec3(0.2, 0.75, 0.45) : h2 < 0.8 ? vec3(0.95, 0.2, 0.42) : vec3(0.42, 0.3, 0.85);
      gPaintCol = mix(gPaintCol, sc, s);
      vec2 round = q * (s * 9.0);
      round.x *= sign(cos(an) * (g.x - o.x) + sin(an) * (g.y - o.y));
      gSlope -= vec2(round.x * cos(an) - round.y * sin(an), round.x * sin(an) + round.y * cos(an)) * 4.0;
    }
  }`;
