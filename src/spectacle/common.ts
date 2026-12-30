import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { withRim } from '../engine/gfx/materials.ts';
import { rand } from '../engine/util.ts';
import { turnTriangles, type Kind } from '../figures/shapes.ts';
import type { SpecCtx } from './types.ts';

export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let glow: THREE.Texture | null = null;
/** Soft round glow (white in the middle, transparent at the edge). */
export function glowTexture(): THREE.Texture {
  glow ??= canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  return glow;
}

/** An additive glowing sprite. */
export function glowSprite(color: THREE.ColorRepresentation, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  s.scale.setScalar(size);
  return s;
}

/** The camera position of the 3D board (round 2). */
export const BOARD_CAM = new THREE.Vector3(0, 7.4, 21.5);

/**
 * A point in the sky as seen from the board camera: azimuth (degrees, + is to
 * the right), elevation (degrees) and distance. The board itself covers about
 * ±19° × -15…17°; above it there's free sky up to the top of the screen at 25°.
 */
export function boardSky(azimuthDeg: number, elevationDeg: number, dist: number): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  return new THREE.Vector3(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, -Math.cos(az) * Math.cos(el) * dist).add(BOARD_CAM);
}

/** A camera move for showing off something at `target`, seen from `from`. */
export function lookAt(target: THREE.Vector3, from: THREE.Vector3Tuple = [0, 6, 32]): { pos: THREE.Vector3Tuple; target: THREE.Vector3Tuple } {
  return { pos: from, target: target.toArray() };
}

export const smooth = (t: number): number => t * t * (3 - 2 * t);
export const PARTY = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff', '#ff9f1c'];
/** The evening's own colours: midnight blue, gold and pink (and the paper is cream). */
export const NIGHT = '#1d2a78';
export const GOLD = '#ffcf4a';
export const PINK = '#ff4d8d';
export const CREAM = '#fff3dc';
export const FONT = '"Fredoka", "Baloo 2", system-ui, sans-serif';

// ───────────────────────────── building props ─────────────────────────────

/** A lit material for the props (give dark ones a little `emissive`, or they vanish at night). */
export function std(color: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
}

let paintSet: { env: THREE.Texture; of: Record<Kind, THREE.Material> } | null = null;
/**
 * What the props that are put together from painted pieces (a Bag, see figures/shapes.ts) are made of:
 * 'cloth' = paper, cloth and wood · 'skin' = lacquer and plastic · 'metal' = foil and gold · 'glow' = lamps.
 */
export function paints(env: THREE.Texture): (kind: Kind) => THREE.Material {
  if (paintSet?.env !== env) {
    const one = (o: THREE.MeshStandardMaterialParameters, wrap: number, strength = 0.3) => withRim(new THREE.MeshStandardMaterial({ vertexColors: true, ...o }), { wrap, strength });
    paintSet = {
      env,
      of: {
        // (paper has two sides)
        cloth: one({ roughness: 0.75, side: THREE.DoubleSide }, 0.42),
        skin: one({ roughness: 0.25, metalness: 0.05, envMap: env, envMapIntensity: 0.9 }, 0.36),
        metal: one({ roughness: 0.24, metalness: 0.9, envMap: env, envMapIntensity: 1.7 }, 0.5, 0.45),
        glow: new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.5, 1.5, 1.5) }),
      },
    };
  }
  const { of } = paintSet;
  return (kind) => of[kind];
}

/** A copy of `geo`, scaled, turned and moved: one piece for merge(). */
export function part(geo: THREE.BufferGeometry, pos: THREE.Vector3Tuple = [0, 0, 0], scale: THREE.Vector3Tuple | number = 1, rot: THREE.Vector3Tuple = [0, 0, 0]): THREE.BufferGeometry {
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), s);
  const g = (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
  return m.determinant() < 0 ? turnTriangles(g) : g;
}

/** Many pieces as one geometry (one draw call). */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts);
  if (!g) throw new Error('merge: the pieces have different attributes');
  for (const p of parts) p.dispose();
  return g;
}

/** One step of a fade-in: 0 → 1 while `a` goes from `from` to `from + span`. */
export const stage = (a: number, from: number, span: number): number => THREE.MathUtils.clamp((a - from) / span, 0, 1);

/** Overshoots a little, then settles: for things that pop into place. */
export const pop = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2);

let blobTex: THREE.Texture | null = null;
/** A soft shadow on the snow under a prop. */
export function blob(radius: number, opacity = 0.5): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  blobTex ??= canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(14,16,48,1)');
    g.addColorStop(0.5, 'rgba(14,16,48,0.6)');
    g.addColorStop(1, 'rgba(14,16,48,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.05;
  return m;
}

/** Turn something standing at `at` so its front (+z) faces the board camera. */
export function faceBoard(obj: THREE.Object3D, at: THREE.Vector3): void {
  obj.rotation.y = Math.atan2(BOARD_CAM.x - at.x, BOARD_CAM.z - at.z);
}

let puffTex: THREE.Texture | null = null;
/** A soft round puff (smoke, steam, a cloud of snow). */
export function puffTexture(): THREE.Texture {
  puffTex ??= canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  return puffTex;
}

/** A pool of smoke puffs that rise, grow and fade. */
export class Puffs {
  readonly group = new THREE.Group();
  private list: { s: THREE.Sprite; t: number; life: number; v: THREE.Vector3; grow: number }[] = [];
  private next = 0;

  constructor(n: number, color: THREE.ColorRepresentation = '#e6ebff', private opacity = 0.55) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), color, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      this.group.add(s);
      this.list.push({ s, t: 0, life: 0, v: new THREE.Vector3(), grow: 1 });
    }
  }

  emit(at: THREE.Vector3, v: THREE.Vector3, size: number, life: number, grow = 1): void {
    const p = this.list[this.next];
    this.next = (this.next + 1) % this.list.length;
    p.s.position.copy(at);
    p.s.scale.setScalar(size);
    p.s.visible = true;
    p.t = 0;
    p.life = life;
    p.v.copy(v);
    p.grow = grow;
  }

  update(dt: number): void {
    for (const p of this.list) {
      if (!p.s.visible) continue;
      p.t += dt;
      if (p.t >= p.life) {
        p.s.visible = false;
        continue;
      }
      const k = p.t / p.life;
      p.s.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(Math.exp(-dt * 0.8));
      p.s.scale.multiplyScalar(1 + dt * p.grow);
      p.s.material.opacity = this.opacity * Math.min(1, k * 6) * (1 - k);
    }
  }

  clear(): void {
    for (const p of this.list) p.s.visible = false;
  }
}

// ───────────────────────────── paper ─────────────────────────────

const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** Bits of paper that are thrown into the air, turn over and over and sail down. */
export class Confetti {
  readonly mesh: THREE.InstancedMesh;
  private bits: { p: THREE.Vector3; v: THREE.Vector3; turn: THREE.Euler; spin: THREE.Vector3; t: number; life: number; s: number }[];
  private next = 0;
  private flying = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private sc = new THREE.Vector3();

  constructor(n: number, size = 0.2, colors: readonly string[] = PARTY) {
    const mat = withRim(new THREE.MeshStandardMaterial({ roughness: 0.6, side: THREE.DoubleSide }), { wrap: 0.9, strength: 0.1 });
    this.mesh = new THREE.InstancedMesh(new THREE.PlaneGeometry(size, size * 1.5), mat, n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      this.mesh.setMatrixAt(i, HIDDEN);
      this.mesh.setColorAt(i, col.set(colors[i % colors.length]));
    }
    this.bits = Array.from({ length: n }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), turn: new THREE.Euler(), spin: new THREE.Vector3(), t: 1, life: 0, s: 1 }));
  }

  /** Throw `n` bits from `at`: `up` = how fast upwards, `wide` = how much to the sides. */
  burst(at: THREE.Vector3, n: number, up: number, wide: number, life = 3.4): void {
    for (let i = 0; i < n; i++) {
      const b = this.bits[this.next];
      this.next = (this.next + 1) % this.bits.length;
      const an = rand(0, Math.PI * 2);
      const r = Math.sqrt(Math.random()) * wide;
      b.p.copy(at).add(this.sc.set(rand(-0.4, 0.4), rand(-0.2, 0.4), rand(-0.4, 0.4)));
      b.v.set(Math.cos(an) * r, up * rand(0.55, 1.1), Math.sin(an) * r);
      b.turn.set(rand(0, 6), rand(0, 6), rand(0, 6));
      b.spin.set(rand(-7, 7), rand(-5, 5), rand(-7, 7));
      b.t = 0;
      b.life = life * rand(0.7, 1.2);
      b.s = rand(0.7, 1.4);
    }
    this.flying = Math.max(this.flying, life * 1.2);
    this.mesh.visible = true;
  }

  update(dt: number): void {
    if (this.flying <= 0) return;
    this.flying -= dt;
    this.bits.forEach((b, i) => {
      b.t += dt;
      if (b.t >= b.life) {
        this.mesh.setMatrixAt(i, HIDDEN);
        return;
      }
      // paper: the air soon stops it, and then it sails
      const drag = Math.exp(-dt * 1.9);
      b.v.x *= drag;
      b.v.z *= drag;
      b.v.y = (b.v.y + 3.4) * drag - 3.4;
      b.p.addScaledVector(b.v, dt);
      b.p.x += Math.sin(b.t * 3 + i) * dt * 0.7;
      if (b.p.y < 0.04) b.p.y = 0.04;
      else {
        b.turn.x += b.spin.x * dt;
        b.turn.y += b.spin.y * dt;
        b.turn.z += b.spin.z * dt;
      }
      const s = b.s * Math.min(1, (b.life - b.t) * 2.5);
      this.mesh.setMatrixAt(i, this.m.compose(b.p, this.q.setFromEuler(b.turn), this.sc.setScalar(s)));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (this.flying <= 0) this.mesh.visible = false;
  }

  clear(): void {
    this.flying = 0;
    this.mesh.visible = false;
    for (const b of this.bits) b.t = b.life = 1;
  }
}

/** Bits of paper lying on the snow, `r0`–`r1` from the middle. */
export function litter(n: number, r0: number, r1: number, size = 0.2, colors: readonly string[] = PARTY): THREE.Mesh {
  const col = new THREE.Color();
  const bits = Array.from({ length: n }, (_, i) => {
    const an = rand(0, Math.PI * 2);
    const r = r0 + (r1 - r0) * Math.random() ** 1.3;
    const g = part(new THREE.PlaneGeometry(size, size * 1.5), [Math.cos(an) * r, rand(0.05, 0.1), Math.sin(an) * r], rand(0.7, 1.4), [-Math.PI / 2 + rand(-0.35, 0.35), rand(-0.35, 0.35), rand(0, 6)]);
    col.set(colors[i % colors.length]);
    g.setAttribute('color', new THREE.Float32BufferAttribute(Array.from({ length: 6 }, () => [col.r, col.g, col.b]).flat(), 3));
    return g;
  });
  return new THREE.Mesh(merge(bits), withRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), { wrap: 0.5, strength: 0.1 }));
}

/** A flat paper ribbon along a row of points; `twist` = how many times it turns over on the way. */
export function ribbon(points: THREE.Vector3[], width: number, twist = 0, seg = 40): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points);
  const at = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= seg; i++) {
    const t = i / seg;
    curve.getPoint(t, at);
    curve.getTangent(t, tan);
    side.set(-tan.z, 0, tan.x);
    if (side.lengthSq() < 1e-6) side.set(1, 0, 0);
    side.normalize().applyAxisAngle(tan, t * twist * Math.PI * 2).multiplyScalar(width / 2);
    pos.push(at.x + side.x, at.y + side.y, at.z + side.z, at.x - side.x, at.y - side.y, at.z - side.z);
    if (i < seg) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A party blower: a paper tongue that rolls out when somebody blows, and curls up again. It points along +z. */
export class Blower {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  private readonly pos: THREE.BufferAttribute;
  private static readonly SEG = 60;

  constructor(private length: number, private width: number, colors: [string, string] = [PINK, GOLD]) {
    const n = Blower.SEG;
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array((n + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage);
    geo.setAttribute('position', this.pos);
    const col: number[] = [];
    const idx: number[] = [];
    const pair = colors.map((c) => new THREE.Color(c));
    for (let i = 0; i <= n; i++) {
      const c = pair[Math.floor(i / 5) % 2];
      col.push(c.r, c.g, c.b, c.r, c.g, c.b);
      if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    geo.setIndex(idx);
    this.mesh = new THREE.Mesh(geo, withRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.6, side: THREE.DoubleSide }), { wrap: 0.6 }));
    this.mesh.frustumCulled = false;
    this.set(0);
  }

  /** How far it's rolled out (0–1). */
  set(k: number): void {
    const n = Blower.SEG;
    const L = this.length;
    const out = L * THREE.MathUtils.clamp(k, 0.02, 1);
    // what isn't out is rolled up at the end: a spiral that gets smaller as the paper is used
    const r0 = L * 0.018;
    const thick = L * 0.006;
    const big = Math.sqrt(r0 * r0 + ((L - out) * thick) / Math.PI);
    let turn = 0;
    let before = big;
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * L;
      let y = 0;
      let z = s;
      if (s > out) {
        const r = Math.sqrt(r0 * r0 + ((L - s) * thick) / Math.PI);
        turn += (s - Math.max(out, s - L / n)) / ((r + before) / 2);
        before = r;
        y = big - Math.cos(turn) * r;
        z = out + Math.sin(turn) * r;
      }
      // (it bends a little under its own weight)
      y += Math.min(s, out) ** 2 * (0.02 / L) * k;
      this.pos.setXYZ(i * 2, -this.width / 2, y, z);
      this.pos.setXYZ(i * 2 + 1, this.width / 2, y, z);
    }
    this.pos.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

// ───────────────────────────── sparks ─────────────────────────────

const SPARKS_VERT = /* glsl */ `
  attribute vec4 aSeed;
  uniform float uTime; uniform float uAmt; uniform float uReach; uniform float uLife; uniform float uFall; uniform float uSize; uniform float uScale;
  varying float vA; varying float vHot;
  float h(float n) { return fract(sin(n * 78.233 + 3.1) * 43758.5453); }
  void main() {
    float run = uTime / uLife * (0.75 + 0.5 * aSeed.y) + aSeed.x;
    // (the tail: the same spark, a moment ago)
    float t = fract(run) - aSeed.w * 0.05;
    float n = floor(run) + aSeed.z * 91.0;
    float up = h(n) * 2.0 - 1.0;
    float an = h(n + 17.0) * 6.2831;
    vec3 dir = vec3(cos(an) * sqrt(1.0 - up * up), up, sin(an) * sqrt(1.0 - up * up));
    vec3 p = position + dir * uReach * (0.55 + 0.45 * h(n + 5.0)) * (1.0 - exp(-3.2 * t));
    p.y -= uFall * t * t;
    vA = t < 0.0 ? 0.0 : pow(1.0 - t, 1.6) * uAmt * (1.0 - aSeed.w * 0.28);
    vHot = 1.0 - t;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = max(1.0, uSize * (1.0 - aSeed.w * 0.2) * uScale / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const SPARKS_FRAG = /* glsl */ `
  uniform vec3 uColor;
  varying float vA; varying float vHot;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    float core = 1.0 - smoothstep(0.0, 1.0, r);
    gl_FragColor = vec4(mix(uColor, vec3(1.6, 1.45, 1.1), vHot * 0.45) * core * vA, 1.0);
  }
`;

/** What flies off a sparkler (or a fuse): sparks in all directions from one point, for as long as it burns. */
export class Sparks {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(rays: number, o: { reach: number; life?: number; fall?: number; size?: number; color?: string }) {
    const TAIL = 4;
    const seed = new Float32Array(rays * TAIL * 4);
    for (let i = 0; i < rays; i++) {
      const s = [Math.random(), Math.random(), Math.random()];
      for (let k = 0; k < TAIL; k++) seed.set([...s, k], (i * TAIL + k) * 4);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(rays * TAIL * 3), 3));
    geo.setAttribute('aSeed', new THREE.BufferAttribute(seed, 4));
    const u = {
      uTime: { value: 0 }, uAmt: { value: 0 }, uReach: { value: o.reach }, uLife: { value: o.life ?? 0.7 }, uFall: { value: o.fall ?? o.reach * 0.5 },
      uSize: { value: o.size ?? o.reach * 0.1 }, uScale: { value: 1000 }, uColor: { value: new THREE.Color(o.color ?? '#ffb84a').multiplyScalar(1.5) },
    };
    this.points = new THREE.Points(geo, new THREE.ShaderMaterial({ vertexShader: SPARKS_VERT, fragmentShader: SPARKS_FRAG, uniforms: u, transparent: true, depthWrite: false, blending: THREE.AdditiveBlending }));
    this.points.frustumCulled = false;
    this.points.visible = false;
  }

  /** Every frame: how much it burns (0–1). */
  burn(k: number, c: SpecCtx): void {
    this.points.visible = k > 0.001;
    const u = this.points.material.uniforms;
    u.uTime.value = c.time;
    u.uAmt.value = k;
    u.uScale.value = pointScale(c);
  }
}

/** Pixels a unit of length covers at distance 1: what a point has to be multiplied by. */
export const pointScale = (c: SpecCtx): number => (540 * c.pixelScale) / Math.tan(THREE.MathUtils.degToRad(c.camera.fov) / 2);
