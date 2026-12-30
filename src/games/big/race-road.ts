import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { remember } from '../../engine/gfx/revive.ts';
import { BUMP } from '../../engine/gfx/surface.ts';
import { Rng } from '../kit.ts';
import type { Build, Ctx, Mats } from '../worlds/kit.ts';
import { Grove } from '../worlds/skov-set.ts';
import { PLAN_LIGHT, lampFlicker } from '../worlds/skov-snow.ts';
import { WORLDS, type World } from '../worlds/world.ts';
import type { RaceWorld, Track } from './race-track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The road itself. In Slikland it's a bar of chocolate between edges of
//  strawberry icing, on the beach wet sand with tracks in it and then the
//  planks of a pier, in the forest a frozen stream that the snow blows across.
//
//  It's cut into a dozen stretches, so that a camera only draws the ones it
//  sees. Its patterns are worked out in the shader from how far along and how
//  far across a point lies. And it remembers: skid marks, cream and jelly stay
//  where they fell, all through the race.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;

/** How many stretches the road is cut into. */
const PARTS = 12;
/** How far beyond the barriers the road's own strip of land reaches. */
const STRIP = 5.2;

/** Something that stands in many places: one geometry per material. */
/**
 * A few numbers of the worlds' materials are written into their shaders, so
 * every difference is one more shader to make. Matte and gold with the soft
 * light of the gloss, and the forest's own wood: nobody sees it, and it's three fewer.
 */
export const PLAIN = { wrap: 0.02 };
export const timber = (site: Site): THREE.Material => site.mats.get('wood', 1, site.world === 'skov' ? { snow: 0.7 } : {});

export type Pieces = [THREE.Material, THREE.BufferGeometry][];
export const pieces = (b: Build): Pieces => b['merged']();

/** What all the builders of the race share. */
export interface Site {
  world: RaceWorld;
  track: Track;
  land: World;
  mats: Mats;
  rng: Rng;
  /** Everything of the race hangs under this. */
  root: THREE.Group;
  /** The stretches of road, each with what stands along it. */
  parts: THREE.Group[];
  /** For the worlds' own builders (sweets, beach things), which want one. */
  ctx: Ctx;
  /** Called every frame with the time. */
  live: ((dt: number, t: number) => void)[];
}

export function makeSite(world: RaceWorld, track: Track, land: World, seed: number): Site {
  const root = new THREE.Group();
  root.name = 'race';
  const rng = new Rng(seed);
  const parts = Array.from({ length: PARTS }, (_, i) => {
    const g = new THREE.Group();
    g.name = `road-${i}`;
    root.add(g);
    return g;
  });
  const live: Site['live'] = [];
  const ctx = {
    root: land.root,
    rng,
    mats: land.mats,
    theme: land.theme,
    stage: false,
    density: 1,
    extent: track.def.extent,
    heroes: [],
    heightAt: (x: number, z: number) => land.heightAt(x, z),
    add: (o: THREE.Object3D) => root.add(o),
    animate: (fn: (dt: number, t: number) => void) => live.push(fn),
    solid: () => undefined,
    spot: () => undefined,
    light: () => undefined,
  } as unknown as Ctx;
  return { world, track, land, mats: land.mats, rng, root, parts, ctx, live };
}

/** The stretch that this point of the road belongs to. */
export const partOf = (site: Site, s: number): THREE.Group => site.parts[Math.min(PARTS - 1, Math.floor((site.track.wrap(s) / site.track.len) * PARTS))];

const UP = new THREE.Vector3(0, 1, 0);
const tmpP = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();

/** Where something stands along the road: turned with it (its +z is the way ahead, its +x is to the left). */
export function along(track: Track, s: number, lat: number, o: { up?: number; turn?: number; size?: number | [number, number, number]; tip?: number; roll?: number } = {}): THREE.Matrix4 {
  track.point(s, lat, o.up ?? 0, tmpP);
  tmpQ.setFromAxisAngle(UP, track.yawAt(s) + (o.turn ?? 0));
  if (o.tip || o.roll) tmpQ.multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(o.tip ?? 0, 0, o.roll ?? 0)));
  if (Array.isArray(o.size)) tmpS.set(...o.size);
  else tmpS.setScalar(o.size ?? 1);
  return new THREE.Matrix4().compose(tmpP, tmpQ, tmpS);
}

export interface Spot {
  s: number;
  m: THREE.Matrix4;
  c?: THREE.ColorRepresentation;
}

/** Put the same thing in many places along the road: one draw call per stretch and material. */
export function lineUp(site: Site, what: Pieces, spots: readonly Spot[], o: { noCast?: boolean } = {}): void {
  const by = new Map<THREE.Group, Spot[]>();
  for (const p of spots) {
    const g = partOf(site, p.s);
    const list = by.get(g);
    if (list) list.push(p);
    else by.set(g, [p]);
  }
  const col = new THREE.Color();
  for (const [g, list] of by)
    for (const [mat, geo] of what) {
      const im = new THREE.InstancedMesh(geo, mat, list.length);
      list.forEach((p, i) => {
        im.setMatrixAt(i, p.m);
        if (p.c !== undefined) im.setColorAt(i, col.set(p.c));
      });
      im.computeBoundingSphere();
      if (o.noCast) im.userData.noCast = true;
      g.add(im);
    }
}

/**
 * Twelve stretches, and the same half-dozen materials on each of them: that's
 * sixty things to draw for a camera that sees half the lap. So when all of it
 * has been put up, each material becomes one long thing, and the sieve
 * (race-sieve.ts) gives every camera the piece of it that it sees.
 * `road` = the road itself; everything else on the stretches stands beside it.
 * The frames of the gates (`rooted`) go the same way, but they're tall: one
 * sees them from further off.
 */
export function fuse(site: Site, road: ReadonlySet<THREE.Object3D>): void {
  const heaps = new Map<string, THREE.Mesh[]>();
  const where = new Map<THREE.Object3D, THREE.Matrix4>();
  site.root.updateMatrixWorld(true);
  const back = site.root.matrixWorld.clone().invert();
  const kind = (o: THREE.Object3D) => (road.has(o) ? 'road' : o.userData.rooted ? 'tall' : 'beside');
  const take = (o: THREE.Object3D) => {
    const m = o as THREE.InstancedMesh;
    if (!m.isMesh || m.children.length || Array.isArray(m.material)) return;
    where.set(m, new THREE.Matrix4().multiplyMatrices(back, m.matrixWorld));
    const g = m.geometry;
    const same = [m.material.uuid, kind(m), m.castShadow, m.receiveShadow, m.renderOrder, !!g.index, ...Object.keys(g.attributes).sort()];
    if (m.isInstancedMesh) same.push(g.uuid, !!m.instanceColor);
    const key = same.join('|');
    const heap = heaps.get(key);
    if (heap) heap.push(m);
    else heaps.set(key, [m]);
  };
  for (const part of site.parts) part.children.forEach(take);
  for (const o of site.root.children) for (const c of o.children) if (c.userData.rooted) take(c);
  for (const list of heaps.values()) {
    const [first] = list;
    let one: THREE.Mesh;
    if ((first as THREE.InstancedMesh).isInstancedMesh) {
      const crowds = list as THREE.InstancedMesh[];
      const im = new THREE.InstancedMesh(first.geometry, first.material, crowds.reduce((n, c) => n + c.count, 0));
      const [m, c] = [new THREE.Matrix4(), new THREE.Color()];
      let n = 0;
      for (const x of crowds)
        for (let i = 0; i < x.count; i++, n++) {
          x.getMatrixAt(i, m);
          im.setMatrixAt(n, m.premultiply(where.get(x)!));
          if (!x.instanceColor) continue;
          x.getColorAt(i, c);
          im.setColorAt(n, c);
        }
      one = im;
    } else {
      const g = mergeGeometries(list.map((x) => (where.get(x)!.equals(ID) ? x.geometry : x.geometry.clone().applyMatrix4(where.get(x)!))));
      if (!g) continue;
      one = new THREE.Mesh(g, first.material);
    }
    const long = kind(first);
    one.name = long === 'road' ? first.name : long;
    one.castShadow = first.castShadow;
    one.receiveShadow = first.receiveShadow;
    one.renderOrder = first.renderOrder;
    one.userData = { ...first.userData, long };
    for (const x of list) x.removeFromParent();
    site.root.add(one);
  }
}
const ID = new THREE.Matrix4();

// ───────────────────────────── what stays on the road ─────────────────────────────

/** Tyre marks, blots of cream … painted on a picture of the whole road, rolled out flat. */
export class Marks {
  readonly target: THREE.WebGLRenderTarget;
  private readonly scene = new THREE.Scene();
  private readonly cam = new THREE.OrthographicCamera(0, 1, 1, 0, -1, 1);
  private readonly geo = new THREE.BufferGeometry();
  private readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pos: Float32Array;
  private readonly at: Float32Array;
  private readonly col: Float32Array;
  private n = 0;
  private fresh = true;
  private readonly c = new THREE.Color();
  private static readonly MAX = 260;

  constructor(
    private readonly renderer: THREE.WebGLRenderer,
    private readonly track: Track,
  ) {
    this.target = new THREE.WebGLRenderTarget(4096, 256, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    this.target.texture.wrapS = THREE.RepeatWrapping;
    this.target.texture.anisotropy = 4;
    remember(renderer, this.target, () => void (this.fresh = true));
    const N = Marks.MAX;
    this.pos = new Float32Array(N * 12);
    this.at = new Float32Array(N * 12);
    this.col = new Float32Array(N * 16);
    this.geo.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('at', new THREE.BufferAttribute(this.at, 3).setUsage(THREE.DynamicDrawUsage));
    this.geo.setAttribute('tone', new THREE.BufferAttribute(this.col, 4).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < N; i++) idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4 + 2, i * 4 + 1, i * 4 + 3);
    this.geo.setIndex(idx);
    this.mesh = new THREE.Mesh(
      this.geo,
      new THREE.ShaderMaterial({
        transparent: true,
        depthTest: false,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneMinusSrcAlphaFactor,
        vertexShader: 'attribute vec3 at; attribute vec4 tone; varying vec3 vAt; varying vec4 vTone; void main() { vAt = at; vTone = tone; gl_Position = projectionMatrix * vec4(position.xy, 0.0, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec3 vAt; varying vec4 vTone;
          ${MAT_NOISE}
          void main() {
            float a;
            // a stripe, or (with a seed) a blot with a ragged edge
            if (vAt.z <= 0.0) a = (1.0 - smoothstep(0.45, 1.0, abs(vAt.y)));
            else {
              float r = length(vAt.xy); float t = atan(vAt.y, vAt.x);
              float edge = 0.62 + 0.3 * (mNoise(vec2(cos(t), sin(t)) * 2.2 + vAt.z * 9.0) - 0.5) + 0.35 * pow(mNoise(vec2(cos(t), sin(t)) * 6.0 + vAt.z * 5.0), 3.0);
              a = (1.0 - smoothstep(edge - 0.16, edge, r));
              vec2 q = vAt.xy * 5.0 + vAt.z; a = max(a, smoothstep(0.86, 0.93, mNoise(q)) * (1.0 - smoothstep(0.8, 1.0, r)));
            }
            a *= vTone.a;
            gl_FragColor = vec4(vTone.rgb * a, a);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.scene.add(this.mesh);
  }

  private quad(p: readonly number[], uv: readonly number[], z: number, color: THREE.ColorRepresentation, alpha: number): void {
    if (this.n >= Marks.MAX) return;
    const i = this.n++;
    this.c.set(color);
    for (let k = 0; k < 4; k++) {
      this.pos.set([p[k * 2] / this.track.len, p[k * 2 + 1] / (this.track.half * 2) + 0.5, 0], i * 12 + k * 3);
      this.at.set([uv[k * 2], uv[k * 2 + 1], z], i * 12 + k * 3);
      this.col.set([this.c.r, this.c.g, this.c.b, alpha], i * 16 + k * 4);
    }
  }

  /** A stripe from one point of the road to another (`s` need not be wrapped, but both must be on the same side of the line). */
  line(s0: number, lat0: number, s1: number, lat1: number, w: number, color: THREE.ColorRepresentation, alpha: number): void {
    const { len } = this.track;
    const off = Math.floor(s0 / len) * len;
    const [a, b] = [s0 - off, s1 - off];
    const l = Math.hypot(b - a, lat1 - lat0);
    if (l < 1e-3 || l > 12) return;
    // a little longer at both ends, so that one piece runs into the next
    const [ex, ey] = [((b - a) / l) * 0.06, ((lat1 - lat0) / l) * 0.06];
    const [nx, ny] = [(-(lat1 - lat0) / l) * w, ((b - a) / l) * w];
    this.quad([a - ex + nx, lat0 - ey + ny, a - ex - nx, lat0 - ey - ny, b + ex + nx, lat1 + ey + ny, b + ex - nx, lat1 + ey - ny], [0, 1, 0, -1, 1, 1, 1, -1], 0, color, alpha);
  }

  /** A blot. */
  blot(s: number, lat: number, r: number, color: THREE.ColorRepresentation, alpha = 0.9, stretch = 1): void {
    const { len } = this.track;
    const at = this.track.wrap(s);
    const seed = 0.1 + Math.random() * 7;
    const rs = r * stretch;
    for (const o of at < rs ? [0, len] : at > len - rs ? [0, -len] : [0]) this.quad([at + o - rs, lat - r, at + o - rs, lat + r, at + o + rs, lat - r, at + o + rs, lat + r], [-1, -1, -1, 1, 1, -1, 1, 1], seed, color, alpha);
  }

  /** Paint what has come since last time (once per frame). */
  flush(): void {
    if (!this.n && !this.fresh) return;
    const r = this.renderer;
    const old = r.getRenderTarget();
    const auto = r.autoClear;
    r.autoClear = false;
    r.setRenderTarget(this.target);
    if (this.fresh) {
      const c = r.getClearColor(new THREE.Color());
      const a = r.getClearAlpha();
      r.setClearColor(0x000000, 0);
      r.clear(true, false, false);
      r.setClearColor(c, a);
      this.fresh = false;
    }
    if (this.n) {
      this.geo.setDrawRange(0, this.n * 6);
      for (const k of ['position', 'at', 'tone']) this.geo.attributes[k].needsUpdate = true;
      r.render(this.scene, this.cam);
    }
    this.n = 0;
    r.setRenderTarget(old);
    r.autoClear = auto;
  }

  dispose(): void {
    this.target.dispose();
    this.geo.dispose();
    this.mesh.material.dispose();
  }
}

// ───────────────────────────── what it's made of ─────────────────────────────

const rgb = (hex: string): string => {
  const c = new THREE.Color(hex);
  return `vec3(${c.r.toFixed(4)}, ${c.g.toFixed(4)}, ${c.b.toFixed(4)})`;
};

/** Boards that lie across the road, with nails, gaps and a painted edge. */
const PLANKS = /* glsl */ `
  float plankTop(float s) { float k = s / 0.47; float f = fract(k); return smoothstep(0.0, 0.05, min(f, 1.0 - f) * 0.47) * 0.02 + mHash(vec2(floor(k), 3.0)) * 0.012; }
  void planks(float s, float l, float px, float snow, inout vec3 col, inout float h, inout float rough) {
    float W = 0.47; float k = s / W; float id = floor(k); float f = fract(k); float e = min(f, 1.0 - f) * W;
    float a = mHash(vec2(id, 3.0)); float b = mHash(vec2(id, 9.0));
    float grain = mNoise(vec2(l * 0.9 + a * 40.0, s * 15.0)) * 0.6 + mNoise(vec2(l * 3.1 + b * 17.0, s * 41.0)) * 0.4;
    float near = 1.0 - smoothstep(0.06, 0.3, px);
    vec3 wood = mix(${rgb('#7a5a40')}, ${rgb('#c1935f')}, a * 0.75 + 0.15) * (0.82 + 0.3 * b);
    wood = mix(wood, ${rgb('#8f8478')}, smoothstep(0.55, 0.95, b) * 0.55);
    wood *= mix(1.0, 0.66 + 0.6 * grain, near);
    // a board now and then has been replaced by whatever was at hand
    float odd = step(0.955, mHash(vec2(id, 21.0)));
    wood = mix(wood, mix(${rgb('#2f7fb5')}, ${rgb('#d8453a')}, step(0.5, a)) * (0.6 + 0.6 * grain), odd * smoothstep(0.25, 0.5, mNoise(vec2(l * 1.7, s * 6.0))) * 0.85);
    // red and white along the edges, worn by many feet
    float al = abs(l); float band = (1.0 - smoothstep(-px, px, abs(al - 9.2) - 0.36));
    vec3 paint = mod(floor(s / 2.82), 2.0) < 0.5 ? ${rgb('#d92f36')} : ${rgb('#fff1df')};
    wood = mix(wood, paint * (0.75 + 0.35 * grain), band * smoothstep(0.24, 0.42, mNoise(vec2(s * 2.3, l * 5.0)) * 0.6 + grain * 0.4));
    // the gaps are 34 mm wide: how much of a pixel they cover, so that far away they fade into the wood instead of growing into black bars
    float ps = max(fwidth(s), 0.004); float gap = min(clamp((0.017 + ps * 0.5 - e) / ps, 0.0, 1.0), 0.034 / ps);
    vec2 q = vec2((f - 0.5) * W, abs(al - 4.2) - 1.85); float nail = (1.0 - smoothstep(0.03, 0.045 + px, length(q))) * near;
    wood *= 1.0 - 0.86 * gap;
    wood = mix(wood, vec3(0.05, 0.045, 0.05), nail * 0.8);
    col = wood; h = grain * 0.005 * near; rough = 0.72 - 0.2 * grain;
    gSteep = (plankTop(s + ps * 0.5) - plankTop(s - ps * 0.5)) / ps * vec2(dFdx(s), dFdy(s));
    float lies = smoothstep(0.5 - px, 0.62 + px, mNoise(vec2(s * 0.42, l * 0.5)) * 0.62 + smoothstep(4.4, 7.0, al) * 0.5 + mNoise(vec2(s * 2.6, l * 2.1)) * 0.2 - 0.12) * snow;
    col = mix(col, vec3(0.5, 0.57, 0.7), lies * 0.92); h += lies * 0.05; gSteep *= 1.0 - lies; rough = mix(rough, 0.9, lies);
  }`;

const LOOK: Record<RaceWorld, { code: string; body: string }> = {
  slik: {
    code: /* glsl */ `
      float heart(vec2 p) { p.y += 0.22; p.x = abs(p.x); return p.y + p.x > 1.0 ? length(p - vec2(0.25, 0.75)) - 0.3535 : sqrt(min(dot(p - vec2(0.0, 1.0), p - vec2(0.0, 1.0)), dot(p - 0.5 * max(p.x + p.y, 0.0), p - 0.5 * max(p.x + p.y, 0.0)))) * sign(p.x - p.y); }
      float star5(vec2 p, float r, float rf) {
        const vec2 k1 = vec2(0.809016994, -0.587785252); const vec2 k2 = vec2(-k1.x, k1.y);
        p.x = abs(p.x); p -= 2.0 * max(dot(k1, p), 0.0) * k1; p -= 2.0 * max(dot(k2, p), 0.0) * k2; p.x = abs(p.x); p.y -= r;
        vec2 ba = rf * vec2(-k1.y, k1.x) - vec2(0.0, 1.0); float h = clamp(dot(p, ba) / dot(ba, ba), 0.0, r);
        return length(p - ba * h) * sign(p.y * ba.x - p.x * ba.y);
      }
      vec4 krymmel(vec2 p, float size) {
        vec2 g = p / size; vec2 id = floor(g); vec2 f = fract(g) - 0.5; float w = max(fwidth(g.x), fwidth(g.y));
        float h = mHash(id); float h2 = mHash(id + 17.3);
        f -= (vec2(h, h2) - 0.5) * 0.35; float a = h2 * 6.2832; vec2 u = vec2(cos(a), sin(a)); float t = clamp(dot(f, u), -0.2, 0.2);
        float d = length(f - u * t) - 0.1;
        vec3 k = h < 0.24 ? ${rgb('#f6ece6')} : h < 0.42 ? ${rgb('#ffd23e')} : h < 0.6 ? ${rgb('#4fb0ea')} : h < 0.8 ? ${rgb('#d3123f')} : ${rgb('#6fcf9f')};
        return vec4(k, (1.0 - smoothstep(-w, w, d)) * step(0.3, mHash(id + 5.0)) * (1.0 - smoothstep(0.3, 0.9, w)));
      }
      // How high the chocolate stands: plates with round edges, a line pressed into each, and a star or a heart on top.
      // (id = which plate; d = how far in from its edge; em = the star or the heart; line = where the race begins and ends)
      float plate(float s, float l, out vec2 id, out float d, out float em, out float line) {
        vec2 g = vec2(s / uRoad.w, l / 2.8 + 0.5); id = floor(g); vec2 f = fract(g) - 0.5;
        vec2 q = abs(f) - 0.5 + 0.09; d = 0.09 - length(max(q, 0.0)) - min(max(q.x, q.y), 0.0);
        line = step(abs(id.x + 0.5) , 1.1) + step(abs(id.x + 0.5 - uRoad.x / uRoad.w), 1.1);
        vec2 p = f.yx * 2.8; float sd = line > 0.5 ? 1.0 : mod(id.x + id.y, 2.0) < 0.5 ? star5(p, 0.72, 0.46) : (heart(p * 1.05 + vec2(0.0, 0.32)) / 1.05);
        em = 1.0 - smoothstep(-0.07, 0.05, sd);
        return sqrt(smoothstep(0.0, 0.12, d)) * 0.13 + em * 0.075 - (1.0 - smoothstep(0.0, 0.03, abs(d - 0.2))) * 0.03;
      }
      float plate(float s, float l) { vec2 id; float d, em, line; return plate(s, l, id, d, em, line); }`,
    body: /* glsl */ `
      float al = abs(l);
      vec2 id; float d, em, line; plate(s, l, id, d, em, line);
      float near = 1.0 - smoothstep(0.1, 0.5, px);
      // What one pixel covers, along the road and across it. Far ahead that's several joints, so how steep it is has to be measured from
      // one side of the pixel to the other: read at a single point, the edges turn into black and white dashes that flicker.
      vec2 wide = max(vec2(fwidth(s), fwidth(l)), 0.02);
      vec2 steep = vec2(plate(s + wide.x * 0.5, l) - plate(s - wide.x * 0.5, l), plate(s, l + wide.y * 0.5) - plate(s, l - wide.y * 0.5)) / wide;
      vec2 side = abs(fract(vec2(s / uRoad.w, l / 2.8 + 0.5)) - 0.5);
      float w = mix(wide.y, wide.x, smoothstep(-0.04, 0.04, side.x - side.y)) / 2.8;
      float a = mHash(id + 0.5);
      // dark, milk … and white where the race begins and ends
      bool white = line > 0.5 && mod(id.x + id.y, 2.0) < 0.5;
      vec3 c = white ? ${rgb('#f3dfc0')} : line > 0.5 ? ${rgb('#3a1a0d')} : mix(${rgb('#4f2611')}, ${rgb('#8c5229')}, smoothstep(0.3, 0.75, a));
      float melt = mNoise(vec2(s, l) * 0.55) * 0.6 + mNoise(vec2(s, l) * 2.3) * 0.4;
      c *= 0.84 + 0.3 * melt;
      h = melt * 0.012 * near;
      // (a line thinner than the pixel gets wider and fainter, never darker)
      c *= 1.0 - 0.7 * (1.0 - smoothstep(-w, 0.05 + w, d)) * 0.05 / (0.05 + w);
      c *= 1.0 - 0.22 * (1.0 - smoothstep(0.0, 0.03 + w, abs(d - 0.2))) * 0.03 / (0.03 + w);
      c *= 1.0 + 0.1 * em * near;
      rough = 0.36 + 0.16 * melt;
      // crumbs and stray sprinkles
      vec4 st = krymmel(vec2(s, l), 0.62); c = mix(c, st.rgb, st.a * smoothstep(3.4, 6.6, al) * step(0.55, mHash(floor(vec2(s, l) / 0.62) + 31.0)));
      // the edge: icing that has run a little way in over the chocolate
      // (only ever inwards: the rope of icing starts at the edge, and chocolate must never climb it)
      float in_ = al - (uRoad.y - 0.3 - mNoise(vec2(s * 0.5, step(0.0, l) * 9.0)) * 0.55 - mNoise(vec2(s * 1.7, step(0.0, l) * 5.0)) * 0.22);
      float ice = smoothstep(-px, px, in_);
      c *= 1.0 - 0.5 * exp(-max(0.0, -in_) * 7.0) * (1.0 - ice);
      vec3 pink = ${rgb('#f0648f')} * (0.9 + 0.2 * mNoise(vec2(s, l) * 0.8));
      vec4 k = krymmel(vec2(s, l * 1.0 + 3.0), 0.34); pink = mix(pink, k.rgb, k.a);
      c = mix(c, pink, ice); h = mix(h, 0.05 * smoothstep(0.0, 0.16, in_) + k.a * 0.03, ice); rough = mix(rough, 0.24, ice);
      gSteep = (steep.x * vec2(dFdx(s), dFdy(s)) + steep.y * vec2(dFdx(l), dFdy(l))) * (1.0 - ice);
      col = c;`,
  },
  hav: {
    code: PLANKS,
    body: /* glsl */ `
      float al = abs(l); float near = 1.0 - smoothstep(0.06, 0.4, px);
      float n = mNoise(vec2(s, l) * 0.5) * 0.6 + mNoise(vec2(s, l) * 1.9) * 0.4;
      // two pairs of ruts that wander a little
      float w1 = (mNoise(vec2(s * 0.045, 1.0)) - 0.5) * 2.2; float w2 = (mNoise(vec2(s * 0.04, 7.0)) - 0.5) * 2.2;
      float x1 = l + 2.5 - w1; float x2 = l - 2.3 - w2;
      float r1 = abs(abs(x1) - 0.86); float r2 = abs(abs(x2) - 0.86);
      float r = min(r1, r2); float lx = r1 < r2 ? abs(x1) - 0.86 : abs(x2) - 0.86;
      float rut = (1.0 - smoothstep(0.24, 0.4 + px, r)); float lip = (1.0 - smoothstep(0.02, 0.2, abs(r - 0.44))) ;
      float tr = fract(s * 2.6 + abs(lx) * 2.4); float tread = smoothstep(0.3, 0.42, tr) * (1.0 - smoothstep(0.83, 0.95, tr)) * (1.0 - smoothstep(0.05, 0.16, px));
      vec3 c = mix(${rgb('#b5834e')}, ${rgb('#d5a56b')}, n) * (0.93 + 0.14 * mHash(floor(vec2(s, l) * 16.0)) * near);
      // where the wheels have been the sand is dark and wet
      c = mix(c, ${rgb('#7d5533')} * (0.85 + 0.3 * n), rut * 0.72); c *= 1.0 - 0.28 * tread * rut;
      // pools the sea has left: a dark wet rim, then still water
      float deep = mNoise(vec2(s * 0.13, l * 0.3) + 4.0) + (mNoise(vec2(s, l) * 0.9) - 0.5) * 0.07 - smoothstep(4.4, 6.6, al) * 0.5;
      float pool = smoothstep(0.7 - px * 0.1, 0.715 + px * 0.1, deep);
      c *= 1.0 - 0.42 * smoothstep(0.63, 0.7, deep);
      c = mix(c, ${rgb('#4c4a4a')}, pool * 0.6);
      h = ((-rut * 0.055 + lip * 0.022 + tread * rut * 0.02) * (1.0 - pool) + n * 0.05 * (1.0 - pool)) * near;
      rough = mix(mix(0.93, 0.5, rut), 0.08, pool * 0.95);
      // shells along the edge
      vec2 sg = vec2(s, l) * 2.1; vec2 si = floor(sg); float sh = mHash(si + 2.0); vec2 sc = fract(sg) - 0.5 - (vec2(mHash(si + 4.0), mHash(si + 8.0)) - 0.5) * 0.6;
      float shell = (1.0 - smoothstep(0.1, 0.16 + px * 2.0, length(sc * vec2(1.0, 1.4)))) * step(0.72, sh) * smoothstep(4.9, 6.7, al) * near;
      c = mix(c, sh > 0.9 ? ${rgb('#f7b9a5')} : sh > 0.8 ? ${rgb('#fff2e0')} : ${rgb('#c77f5a')}, shell); h += shell * 0.03;
      c = mix(c, ${rgb('#e8bf86')}, smoothstep(5.6, 7.3, al + (n - 0.5) * 1.6) * 0.8 * (1.0 - shell));
      // the line where it begins and ends: a net of flags in the sand
      float ls = min(s, uRoad.x - s); float chk = mod(floor(s / 0.93 + 100.0) + floor(l / 0.933 + 100.0), 2.0);
      float lin = (1.0 - smoothstep(-px, px, ls - 1.86)); vec3 lc = chk < 0.5 ? ${rgb('#fff6e6')} : ${rgb('#23252f')};
      c = mix(c, lc * (0.86 + 0.2 * n), lin * smoothstep(0.12, 0.3, n)); rough = mix(rough, 0.7, lin);
      vec3 pc = c; float ph = h; float pr = rough;
      planks(s, l, px, 0.0, pc, ph, pr);
      // sand blows in over the first boards
      float board = smoothstep(0.55 - px, 0.55 + px, (1.0 - vRoad.z) + (mNoise(vec2(s * 0.7, l * 0.6)) - 0.5) * 0.8);
      col = mix(c, pc, board); h = mix(h, ph, board); gSteep *= board; rough = mix(rough, pr, board);`,
  },
  skov: {
    code: /* glsl */ `
      // how far it is to the border between this cell and the next
      float cells(vec2 p) {
        vec2 i = floor(p); vec2 f = p - i; float a = 9.0; float b = 9.0;
        for (int y = -1; y <= 1; y++) for (int x = -1; x <= 1; x++) {
          vec2 g = vec2(float(x), float(y)); float h = mHash(i + g);
          float d = length(g + 0.15 + 0.7 * vec2(h, fract(h * 57.31)) - f);
          if (d < a) { b = a; a = d; } else b = min(b, d);
        }
        return b - a;
      }
      ${PLANKS}`,
    body: /* glsl */ `
      vec2 p = vWP.xz; float al = abs(l); float near = 1.0 - smoothstep(0.08, 0.45, px);
      float big = mNoise(p * 0.16); float mid = mNoise(p * 0.62 + 3.0); float fin = mNoise(p * 2.9 + 8.0);
      // ice breaks in straight lines: long cracks, and finer ones here and there
      vec2 bend = vec2(mid, big) * 0.35;
      float c1 = cells(p * 0.17 + bend) * 5.9; float c2 = cells(p * 0.52 + bend + 11.0) * 1.92;
      float some = smoothstep(0.45, 0.7, mNoise(p * 0.11 + 31.0));
      float crack = max((1.0 - smoothstep(0.0, 0.075 + px, c1)), (1.0 - smoothstep(0.0, 0.035 + px, c2)) * 0.6 * some);
      float haze = (1.0 - smoothstep(0.0, 0.9, c1)) * 0.3 + (1.0 - smoothstep(0.0, 0.4, c2)) * 0.16 * some;
      vec3 c = mix(${rgb('#062a3d')}, ${rgb('#1d6a80')}, big * 0.55 + mid * 0.35);
      c += (crack * 0.5 + haze * 0.55) * vec3(0.24, 0.42, 0.5);
      // bubbles caught in the ice
      vec2 bi = floor(p * 2.3); vec2 bf = fract(p * 2.3) - 0.5 - (vec2(mHash(bi), mHash(bi + 7.0)) - 0.5) * 0.7; float br = mHash(bi + 3.0) * 0.12;
      c += (1.0 - smoothstep(br * 0.6, br + px * 2.0, length(bf))) * step(0.6, mHash(bi + 5.0)) * 0.1 * near * vec3(0.7, 0.95, 1.0);
      rough = 0.1 + 0.12 * fin; h = -crack * 0.02 * near;
      // two polished lanes where everybody drives; the snow has blown together everywhere else
      float w1 = (mNoise(vec2(s * 0.05, 2.0)) - 0.5) * 2.4;
      float lane = (1.0 - smoothstep(0.5, 1.5, abs(abs(l - w1) - 2.1)));
      float cover = smoothstep(3.6, 7.0, al + (mid - 0.5) * 2.6) * 0.85 + smoothstep(0.45, 0.85, big * 0.6 + mid * 0.45) * 0.5 + (fin - 0.5) * 0.26 - lane * 0.24;
      cover = smoothstep(0.34 - px, 0.56 + px, cover);
      float drift = sin(l * 2.1 + mid * 7.0 + s * 0.35) * 0.5 + 0.5;
      vec3 sn = vec3(0.46, 0.53, 0.67) * (0.86 + 0.2 * drift);
      c = mix(c, sn, cover); rough = mix(rough, 0.93, cover); h = mix(h, (0.05 + 0.03 * drift + 0.02 * fin) * near, cover);
      float ls = min(s, uRoad.x - s); float chk = mod(floor(s / 0.93 + 100.0) + floor(l / 0.933 + 100.0), 2.0);
      float lin = (1.0 - smoothstep(-px, px, ls - 1.86)); c = mix(c, chk < 0.5 ? vec3(0.62, 0.68, 0.8) : ${rgb('#a3182b')}, lin * 0.9); rough = mix(rough, 0.6, lin);
      vec3 pc = c; float ph = h; float pr = rough;
      planks(s, l, px, 1.0, pc, ph, pr); pc *= 0.62;
      float board = smoothstep(0.5 - px, 0.5 + px, (1.0 - vRoad.z) + (mid - 0.5) * 0.5);
      col = mix(c, pc, board); h = mix(h, ph, board); gSteep *= board; rough = mix(rough, pr, board); gIce = (1.0 - cover) * (1.0 - board);`,
  },
};

/** The road's surface. `marks` = what has been left on it. */
function roadMaterial(site: Site, marks: Marks): THREE.MeshStandardMaterial {
  const { world, track } = site;
  const m = new THREE.MeshStandardMaterial({ roughness: 0.8 });
  m.name = 'road';
  const look = LOOK[world];
  const forest = world === 'skov';
  const uniforms: Record<string, THREE.IUniform> = {
    // the lap's length, half the width, where the barriers are, and the length of a plate of chocolate
    uRoad: { value: new THREE.Vector4(track.len, track.half, track.wall, track.len / Math.round(track.len / 2.8)) },
    uMarks: { value: marks.target.texture },
  };
  if (forest) Object.assign(uniforms, Grove.of(site.mats)['plan'], { uFlick: lampFlicker });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, uniforms);
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec3 road; varying vec3 vRoad; varying vec3 vWP;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvRoad = road; vWP = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec3 vRoad; varying vec3 vWP; uniform vec4 uRoad; uniform sampler2D uMarks;
        ${forest ? 'uniform sampler2D uPlan; uniform vec4 uBox; uniform float uFlick;' : ''}
        float gH = 0.0; vec2 gSteep = vec2(0.0); float gRough = 0.8; float gIce = 0.0;
        ${MAT_NOISE}
        ${BUMP}
        ${look.code}`,
      )
      .replace(
        '#include <color_fragment>',
        `{
          float s = vRoad.x; float l = vRoad.y; vec3 col = vec3(0.3); float h = 0.0; float rough = 0.8;
          float px = max(fwidth(s), fwidth(l));
          ${look.body}
          vec4 mk = texture2D(uMarks, vec2(s / uRoad.x, l / (uRoad.y * 2.0) + 0.5)) * step(abs(l), uRoad.y);
          col = col * (1.0 - mk.a) + mk.rgb; gIce *= 1.0 - mk.a;
          // what is light has been put there and stands up a little; what is dark has been worn off
          float on = dot(mk.rgb, vec3(0.4)) ; h += on * 0.05; rough = mix(rough, 0.45, mk.a * 0.7);
          diffuseColor.rgb = col; gH = h; gRough = rough;
        }`,
      )
      .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp(gRough, 0.05, 1.0);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = sBump(-vViewPosition, normal, vec2(dFdx(gH), dFdy(gH)) + gSteep);');
    if (!forest) return;
    s.fragmentShader = s.fragmentShader
      .replace('#include <lights_fragment_begin>', THREE.ShaderChunk.lights_fragment_begin.replace('getDirectionalLightInfo( directionalLight, directLight );', 'getDirectionalLightInfo( directionalLight, directLight ); directLight.color *= 1.0 - 0.75 * gFar;'))
      .replace(
        '#include <lights_physical_fragment>',
        `#include <lights_physical_fragment>
        vec3 plan = texture2D(uPlan, (vWP.xz - uBox.xy) * uBox.z).rgb;
        float gFar = plan.g;
        #if defined( USE_SHADOWMAP ) && NUM_DIR_LIGHT_SHADOWS > 0
          { vec2 c = vDirectionalShadowCoord[0].xy / vDirectionalShadowCoord[0].w; c = min(c, 1.0 - c); gFar *= 1.0 - smoothstep(0.0, 0.07, min(c.x, c.y)); }
        #endif`,
      )
      .replace(
        '#include <opaque_fragment>',
        `{
          vec3 warm = vec3(1.0, 0.53, 0.144);
          outgoingLight += diffuseColor.rgb * warm * plan.r * plan.r * ${PLAN_LIGHT.toFixed(1)} * uFlick;
          // the lanterns are mirrored in the ice: look where a lamp two metres up would be seen from here
          vec3 v = normalize(vWP - cameraPosition); vec3 nw = (vec4(normal, 0.0) * viewMatrix).xyz; vec3 r = reflect(v, normalize(mix(vec3(0.0, 1.0, 0.0), nw, 0.35)));
          float t = 2.3 / max(r.y, 0.07); float far = (1.0 - smoothstep(8.0, 34.0, t));
          float glow = texture2D(uPlan, (vWP.xz + r.xz * t - uBox.xy) * uBox.z).r; glow = pow(glow, 5.0);
          float fres = 0.25 + 0.75 * pow(1.0 - clamp(-v.y, 0.0, 1.0), 2.0);
          outgoingLight += warm * glow * fres * far * 5.0 * gIce * uFlick;
          outgoingLight += vec3(0.02, 0.05, 0.09) * pow(1.0 - clamp(-v.y, 0.0, 1.0), 4.0) * (0.3 + gIce);
        }
        #include <opaque_fragment>`,
      );
  };
  m.customProgramCacheKey = () => `road|${world}`;
  return m;
}

// ───────────────────────────── the ribbons ─────────────────────────────

/** A strip along the road: `cols` points across for every sample from `a` to `b`. Its normals fit those of the next stretch. */
function ribbon(rows: readonly number[], cols: number, at: (s: number, j: number, out: THREE.Vector3) => void, o: { color?: (s: number, j: number, p: THREE.Vector3, out: THREE.Color) => void; road?: (s: number, j: number) => [number, number, number]; before: number; behind: number }): THREE.BufferGeometry {
  const R = rows.length;
  const all = [o.before, ...rows, o.behind];
  const grid = all.map((s) =>
    Array.from({ length: cols }, (_, j) => {
      const p = new THREE.Vector3();
      at(s, j, p);
      return p;
    }),
  );
  const pos = new Float32Array(R * cols * 3);
  const nor = new Float32Array(R * cols * 3);
  const col = o.color ? new Float32Array(R * cols * 3) : null;
  const road = o.road ? new Float32Array(R * cols * 3) : null;
  const [u, v] = [new THREE.Vector3(), new THREE.Vector3()];
  const c = new THREE.Color();
  for (let i = 0; i < R; i++)
    for (let j = 0; j < cols; j++) {
      const q = (i * cols + j) * 3;
      const p = grid[i + 1][j];
      pos.set([p.x, p.y, p.z], q);
      u.subVectors(grid[i + 1][Math.min(cols - 1, j + 1)], grid[i + 1][Math.max(0, j - 1)]);
      v.subVectors(grid[i + 2][j], grid[i][j]);
      u.cross(v).normalize();
      if (u.y < 0) u.negate();
      nor.set([u.x, u.y, u.z], q);
      if (col) {
        o.color!(rows[i], j, p, c);
        col.set([c.r, c.g, c.b], q);
      }
      if (road) road.set(o.road!(rows[i], j), q);
    }
  const idx: number[] = [];
  for (let i = 0; i < R - 1; i++)
    for (let j = 0; j < cols - 1; j++) {
      const a = i * cols + j;
      idx.push(a, a + 1, a + cols, a + 1, a + cols + 1, a + cols);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  if (col) g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  if (road) g.setAttribute('road', new THREE.BufferAttribute(road, 3));
  g.setIndex(idx);
  return g;
}

/** A quiet bumpy number between 0 and 1 along the road (the same on both sides of the line). */
export function bumpy(track: Track, s: number, per: number, seed: number): number {
  // whole waves around the lap, so that it closes
  const n = Math.max(1, Math.round(track.len / per));
  const a = (s / track.len) * Math.PI * 2;
  return 0.5 + 0.22 * Math.sin(a * n + seed) + 0.16 * Math.sin(a * Math.round(n * 1.73) + seed * 2.3) + 0.12 * Math.sin(a * Math.round(n * 2.91) + seed * 5.1);
}

/** On a bridge there's no land outside the road, so its boards go on to the railing: where the outermost points lie then, and how high. */
const DECK: readonly (readonly [number, number])[] = [[-0.22, 0], [0.7, 0], [1.5, 0], [2.2, 0], [2.7, 0], [2.72, 0.2], [2.98, 0.2], [3.06, 0.2], [3.08, -0.4]];

/** How the edge of the road rises: `out` = metres outside it. */
function edgeHeight(site: Site, s: number, side: number, out: number): number {
  const { world, track } = site;
  const seed = side * 3 + 5;
  if (world === 'slik') {
    // a thick rope of icing that has run down on the outside
    const w = 0.92 + 0.3 * bumpy(track, s, 2.1, seed);
    const t = (out + 0.22) / w;
    return t <= 0 ? 0 : t >= 1 ? -0.12 * (t - 1) : 0.34 * Math.sqrt(Math.sin(Math.PI * Math.pow(t, 0.72)));
  }
  if (world === 'hav') return out < 0 ? 0 : 0.17 * Math.sin(Math.PI * clamp(out / 1.3, 0, 1)) * (0.5 + 0.8 * bumpy(track, s, 3.1, seed));
  return out < -0.4 ? 0 : 0.24 * Math.sin(Math.PI * clamp((out + 0.4) / 1.5, 0, 1)) * (0.3 + bumpy(track, s, 2.2, seed)) + 0.05 * smoothstep(out, -0.4, 0.4);
}

/** How much higher than the road the land lies just outside it: the plough's banks of snow, a ridge of sand. */
export function bank(site: Site, s: number, side: number, out: number): number {
  const { world, track } = site;
  if (world === 'slik') return 0.12 * Math.sin(Math.PI * clamp((out - 0.6) / 4, 0, 1));
  const n = bumpy(track, s, world === 'skov' ? 4.3 : 9, side * 2 + 1) * 0.65 + bumpy(track, s, world === 'skov' ? 1.9 : 3, side + 7) * 0.35;
  if (world === 'hav') return 0.32 * n * Math.sin(Math.PI * clamp((out - 1.2) / 5.2, 0, 1)) ** 2;
  // steep towards the road, gentle on the other side
  const t = out < 3 ? smoothstep(out, 1.15, 3) : 1 - smoothstep(out, 3, 6.6);
  return (0.75 + 0.75 * n) * t;
}

export interface Road {
  marks: Marks;
  material: THREE.MeshStandardMaterial;
}

/** Lay the road, and the strip of land it lies in. */
export function buildRoad(site: Site, renderer: THREE.WebGLRenderer): Road {
  const { track, land, world } = site;
  const marks = new Marks(renderer, track);
  const material = roadMaterial(site, marks);
  const ground = land.root.getObjectByName('ground') as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  const own = WORLDS[world];
  const [lo, hi] = own.theme.ground.map((c) => new THREE.Color(c));
  const shade = groundShade(ground.geometry, track.def.extent, lo, hi);
  const { half, wall, step } = track;
  // points across: close together at the edges, wide apart in the middle
  const rim = [-0.22, -0.06, 0.08, 0.24, 0.44, 0.66, 0.88, 1.1, 1.35];
  const cols = rim.length * 2 + 9;
  /** Where the point number `j` across lies: how far to the side, and how high above the road. */
  const across = (s: number, j: number): [number, number] => {
    const k = j < rim.length ? rim.length - 1 - j : j - rim.length - 9;
    if (k < 0) return [(j - rim.length - 4) * 1.5, 0];
    const side = j < rim.length ? -1 : 1;
    const bridge = 1 - track.solidAt(s);
    const land = edgeHeight(site, s, side, rim[k]);
    if (!bridge) return [side * (half + rim[k]), land];
    return [side * (half + lerp(rim[k], DECK[k][0], bridge)), lerp(land, DECK[k][1], bridge)];
  };
  const outs = [-0.5, 0.5, 1.2, 1.7, 2.2, 2.7, 3.2, 3.8, 4.5, 5.3, 6.2, 7.2, wall - half + STRIP];
  const fold = (s: number) => {
    // half as many rows as metres, but no fewer where it bends
    const b = Math.abs(track.bendAt(s));
    return b > 0.012 || world === 'skov' ? 1 : 1.5;
  };
  site.parts.forEach((part, k) => {
    const [a, b] = [(k / PARTS) * track.len, ((k + 1) / PARTS) * track.len];
    const rows: number[] = [];
    for (let s = a; s < b - 0.6; s += fold(s) * step) rows.push(s);
    rows.push(b);
    const [before, behind] = [a - step, b + step];
    // ── the road ──
    const surface = new THREE.Mesh(
      ribbon(
        rows,
        cols,
        (s, j, p) => {
          const [lat, up] = across(s, j);
          track.point(s, lat, up, p);
        },
        { before, behind, road: (s, j) => [s, across(s, j)[0], track.solidAt(s)] },
      ),
      material,
    );
    surface.name = 'road';
    surface.userData.noCast = true;
    part.add(surface);
    // ── the land on both sides ──
    const verges: THREE.BufferGeometry[] = [];
    for (const side of [-1, 1]) {
      const list = side < 0 ? [...outs].reverse() : outs;
      // only where the road lies on the ground – and a few metres in under the bridges, where it goes down
      const reach = (s: number) => {
        let d = 9;
        if (track.solidAt(s)) return 0;
        for (let q = 1; q < 9; q++) if (track.solidAt(s + q) || track.solidAt(s - q)) {
          d = q;
          break;
        }
        return d;
      };
      let run: number[] = [];
      const flush = () => {
        if (run.length > 1) {
          const g = ribbon(
            run,
            list.length,
            (s, j, p) => {
              const out = list[j];
              const bend = track.bendAt(s) * side;
              // on the inside of a tight bend there isn't room for all of it
              const lat = side * Math.min(half + out, bend > 0 ? Math.max(wall + 1.2, 0.95 / Math.max(1e-4, bend)) : 1e9);
              track.point(s, lat, 0, p);
              const y = track.land(p.x, p.z, own.height(p.x, p.z, []));
              const down = reach(s);
              p.y = y + bank(site, s, side, out) * (down ? 0 : 1) - (out < 0 ? 0.3 : 0) - 0.55 * smoothstep(out, wall - half + 3.7, wall - half + STRIP) - down * 0.22;
            },
            {
              before: run[0] - step,
              behind: run[run.length - 1] + step,
              color: (_s, _j, p, c) => {
                const y = p.y;
                c.copy(lo).lerp(hi, clamp((y + 3) / 9 + Math.sin(p.x * 0.07) * Math.cos(p.z * 0.05) * 0.2, 0, 1));
                if (world === 'slik') c.multiplyScalar(shade(p.x, p.z));
              },
            },
          );
          verges.push(g);
        }
        run = [];
      };
      for (const s of rows) {
        if (reach(s) < 6) run.push(s);
        else flush();
      }
      flush();
    }
    if (!verges.length) return;
    const m = new THREE.Mesh(verges.length > 1 ? mergeGeometries(verges) : verges[0], ground.material);
    m.name = 'verge';
    m.userData.noCast = world !== 'skov';
    part.add(m);
  });
  return { marks, material };
}

/** The shadows that the world has painted on its own ground: how bright it is at a place. */
function groundShade(g: THREE.BufferGeometry, extent: number, lo: THREE.Color, hi: THREE.Color): (x: number, z: number) => number {
  const p = g.attributes.position;
  const c = g.attributes.color;
  const seg = Math.round(Math.sqrt(p.count)) - 1;
  const half = extent + 260;
  const cell = (v: number) => clamp(((Math.sign(v) * Math.pow(Math.abs(v) / half, 1 / 1.35) + 1) / 2) * seg, 0, seg - 1.001);
  const at = (i: number, j: number) => {
    const q = j * (seg + 1) + i;
    const plain = lerp(lo.g, hi.g, clamp((p.getY(q) + 3) / 9 + Math.sin(p.getX(q) * 0.07) * Math.cos(p.getZ(q) * 0.05) * 0.2, 0, 1));
    return clamp(c.getY(q) / Math.max(1e-3, plain), 0.35, 1);
  };
  return (x, z) => {
    const [fx, fz] = [cell(x), cell(z)];
    const [i, j] = [Math.floor(fx), Math.floor(fz)];
    const [u, v] = [fx - i, fz - j];
    return lerp(lerp(at(i, j), at(i + 1, j), u), lerp(at(i, j + 1), at(i + 1, j + 1), u), v);
  };
}
