import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { NOISE3 } from '../../engine/gfx/fur.ts';
import { surface } from '../../engine/gfx/surface.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ease } from '../../engine/util.ts';
import { ball, cyl, dome, ring, turned, type V3 } from '../../figures/shapes.ts';
import { canvasTex } from '../kit.ts';
import { Eye } from './creature.ts';
import { Build, type Mats } from './kit.ts';
import { partyHat } from './maane-kit.ts';
import type { Resident } from './resident.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  ZORP – a small green alien who happened to be flying past. He has never seen
//  a party before and isn't sure what it's for, but he would very much like to
//  join in. He has already found a hat (it fits one of his eyes). He hovers
//  behind the court, leans forward in his seat and stares – and when he can't
//  help himself any longer he does the only party trick he knows: the big
//  tractor beam.
//
//  His own space: origin on the ground under the saucer, he looks towards +z.
//  The saucer is 13 units wide.
// ─────────────────────────────────────────────────────────────────────────────

const GREEN = '#6fce3a';
const DEEP = '#2f8f2c';
const LIME = '#c8f06a';
const BEAM = new THREE.Color('#4dffc4');

const clamp = THREE.MathUtils.clamp;
const lerp = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;

// ───────────────────────────── clay ─────────────────────────────

/** His face: how far forward the skin is at a point (the mouth lies on it). */
const FACE = { x0: -1.6, y0: 0.3, step: 0.1, nx: 33, ny: 23 };

let made: { body: THREE.BufferGeometry; hand: THREE.BufferGeometry; face: Float32Array } | null = null;

/** The clay is only shaped once per evening. */
function shapes(): NonNullable<typeof made> {
  if (made) return made;
  const b = new Clay([-2.3, -0.9, -2], [2.3, 3.1, 2.1], 0.085);
  b.egg([0, 0.2, 0], [1.72, 1.35, 1.5], GREEN, 0);
  b.egg([0, 1.35, 0.08], [1.56, 1.2, 1.36], GREEN, 0.7);
  for (const s of [-1, 1]) {
    b.ball(s * 1.0, 1.02, 0.72, 0.52, GREEN, 0.5);
    b.ball(s * 0.78, 2.28, 0.18, 0.34, GREEN, 0.45);
    // the shoulders
    b.ball(s * 1.5, 0.3, 0.45, 0.42, GREEN, 0.4);
  }
  b.ball(0, 2.42, -0.05, 0.4, GREEN, 0.5);
  b.dab([0, 0.0, 1.3], [1.15, 1.0, 1.1], LIME, 0.45);
  b.tint((c, x, y, z) => {
    c.lerp(tmpC.set(DEEP), smooth(-z, -0.1, 1.5) * 0.65 + smooth(-y, -0.2, 0.8) * 0.35);
    c.lerp(tmpC.set(LIME), smooth(y, 1.7, 2.6) * 0.35);
  });
  for (const s of [-1, 1]) b.dab([s * 1.08, 1.05, 1.1], [0.3, 0.2, 0.4], '#ff9a6a', 0.7);
  // his spots
  for (const [x, y, z, r] of [[-1.3, 1.85, 0.35, 0.2], [-1.45, 1.45, -0.05, 0.13], [1.35, 1.7, 0.3, 0.17], [1.12, 2.1, 0.0, 0.12], [-0.9, 2.2, -0.6, 0.24], [0.7, 2.1, -0.85, 0.28], [0, 1.6, -1.3, 0.3], [-0.38, 2.35, 0.62, 0.11], [0.42, 2.3, 0.68, 0.09]] as const) b.dab([x, y, z], [r, r, r * 1.6], '#3f9e2b', 0.35);
  const body = b.skin();

  // where the skin is, seen from the front
  const { x0, y0, step, nx, ny } = FACE;
  const face = new Float32Array(nx * ny).fill(-9);
  const p = body.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const fx = (p.getX(i) - x0) / step;
    const fy = (p.getY(i) - y0) / step;
    for (const u of [Math.floor(fx), Math.ceil(fx)]) for (const v of [Math.floor(fy), Math.ceil(fy)]) if (u >= 0 && v >= 0 && u < nx && v < ny) face[v * nx + u] = Math.max(face[v * nx + u], p.getZ(i));
  }

  const h = new Clay([-0.55, -0.45, -0.5], [0.55, 0.45, 0.7], 0.05);
  h.egg([0, 0, 0], [0.28, 0.2, 0.28], GREEN, 0);
  for (const x of [-0.24, 0, 0.24]) {
    h.limb([x * 0.6, 0, 0.12], [x, -0.05, 0.4], 0.09, 0.08, GREEN, 0.08);
    h.ball(x, -0.07, 0.43, 0.115, LIME, 0.06);
  }
  h.limb([0.18, 0, 0], [0.34, -0.08, 0.12], 0.08, 0.08, GREEN, 0.08);
  made = { body, hand: h.skin(), face };
  return made;
}

function faceAt(x: number, y: number): number {
  const { x0, y0, step, nx, ny } = FACE;
  const u = clamp((x - x0) / step, 0, nx - 1.001);
  const v = clamp((y - y0) / step, 0, ny - 1.001);
  const i = Math.floor(u);
  const j = Math.floor(v);
  const f = shapes().face;
  return lerp(lerp(f[j * nx + i], f[j * nx + i + 1], u - i), lerp(f[(j + 1) * nx + i], f[(j + 1) * nx + i + 1], u - i), v - j);
}

// ───────────────────────────── soft parts ─────────────────────────────

/** Smooth tubes that bend (the stalks of the eyes, the arms), all in one mesh. Move the four points of a line, then update(). */
class Bends {
  readonly mesh: THREE.Mesh;
  readonly lines: THREE.Vector3[][] = [];
  private readonly rings = 14;
  private readonly sides = 12;

  constructor(
    mat: THREE.Material,
    private specs: { r: (t: number) => number; color: (t: number) => string }[],
  ) {
    const { rings, sides } = this;
    const each = (rings + 1) * (sides + 1);
    const n = each * specs.length;
    const g = new THREE.BufferGeometry();
    const col = new Float32Array(n * 3);
    const idx: number[] = [];
    specs.forEach((s, k) => {
      this.lines.push([0, 1, 2, 3].map((i) => new THREE.Vector3(0, i, 0)));
      for (let i = 0; i <= rings; i++) {
        tmpC.set(s.color(i / rings));
        for (let j = 0; j <= sides; j++) {
          const q = k * each + i * (sides + 1) + j;
          col.set([tmpC.r, tmpC.g, tmpC.b], q * 3);
          if (i < rings && j < sides) idx.push(q, q + sides + 1, q + 1, q + 1, q + sides + 1, q + sides + 2);
        }
      }
    });
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
  }

  update(): void {
    const { rings, sides } = this;
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const nor = this.mesh.geometry.attributes.normal as THREE.BufferAttribute;
    let q = 0;
    this.lines.forEach(([a, b, c, d], k) => {
      for (let i = 0; i <= rings; i++) {
        const t = i / rings;
        const u = 1 - t;
        tmpA.set(0, 0, 0).addScaledVector(a, u * u * u).addScaledVector(b, 3 * u * u * t).addScaledVector(c, 3 * u * t * t).addScaledVector(d, t * t * t);
        tmpB.set(0, 0, 0).addScaledVector(a, -u * u).addScaledVector(b, u * u - 2 * u * t).addScaledVector(c, 2 * u * t - t * t).addScaledVector(d, t * t).normalize();
        tmpQ.setFromUnitVectors(UP, tmpB);
        const r = this.specs[k].r(t);
        for (let j = 0; j <= sides; j++, q++) {
          const w = (j / sides) * Math.PI * 2;
          tmpV.set(Math.cos(w), 0, -Math.sin(w)).applyQuaternion(tmpQ);
          pos.setXYZ(q, tmpA.x + tmpV.x * r, tmpA.y + tmpV.y * r, tmpA.z + tmpV.z * r);
          nor.setXYZ(q, tmpV.x, tmpV.y, tmpV.z);
        }
      }
    });
    pos.needsUpdate = nor.needsUpdate = true;
  }
}

/** A mouth that can be a thin smile, a big grin or an astonished "o". It lies on his skin. */
class Mouth {
  readonly mesh: THREE.Mesh;
  /** Half the width, half the height, and how much the corners turn up. */
  wide = 0.9;
  tall = 0.1;
  smile = 0.3;
  private now = [0.9, 0.1, 0.3];
  private readonly U = 26;
  private readonly V = 10;

  constructor(private y: number) {
    const { U, V } = this;
    const map = canvasTex(256, 128, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      // lips, the dark inside, the tongue, and his two teeth
      c.fillStyle = '#2c7a24';
      c.fillRect(0, 0, w, h);
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, '#2a0418');
      g.addColorStop(1, '#6a0f2c');
      c.fillStyle = g;
      c.fillRect(w * 0.035, h * 0.13, w * 0.93, h * 0.74);
      c.fillStyle = '#ff6f8f';
      c.beginPath();
      c.ellipse(w * 0.5, h * 0.88, w * 0.26, h * 0.3, 0, Math.PI, 0);
      c.fill();
      c.fillRect(w * 0.24, h * 0.86, w * 0.52, h * 0.02);
      c.fillStyle = '#fff8e0';
      for (const x of [0.33, 0.6]) {
        c.beginPath();
        c.roundRect(w * x, h * 0.12, w * 0.075, h * 0.3, [0, 0, 8, 8]);
        c.fill();
      }
    });
    const g = new THREE.BufferGeometry();
    const uv: number[] = [];
    const idx: number[] = [];
    for (let j = 0; j <= V; j++)
      for (let i = 0; i <= U; i++) {
        uv.push(i / U, j / V);
        const q = j * (U + 1) + i;
        if (i < U && j < V) idx.push(q, q + 1, q + U + 1, q + 1, q + U + 2, q + U + 1);
      }
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(uv.length * 1.5), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(uv.length * 1.5), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, new THREE.MeshPhysicalMaterial({ map, roughness: 0.35, clearcoat: 0.8, clearcoatRoughness: 0.2, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
    this.mesh.userData.noCast = true;
    this.mesh.frustumCulled = false;
  }

  update(dt: number): void {
    const k = 1 - Math.exp(-dt * 13);
    this.now[0] += (this.wide - this.now[0]) * k;
    this.now[1] += (this.tall - this.now[1]) * k;
    this.now[2] += (this.smile - this.now[2]) * k;
    const [w, h, s] = this.now;
    const { U, V } = this;
    const p = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    for (let j = 0, q = 0; j <= V; j++)
      for (let i = 0; i <= U; i++, q++) {
        const u = (i / U) * 2 - 1;
        const v = (j / V) * 2 - 1;
        const x = Math.sin(u * Math.PI * 0.5) * w;
        const y = this.y + s * u * u + v * h * Math.sqrt(Math.max(0, 1 - u * u * 0.985)) - h * 0.3;
        p.setXYZ(q, x, y, faceAt(x, y) + 0.025);
      }
    p.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/** A party blower: a paper tube that shoots out when he blows, and rolls itself up again. Runs along +x, rolls upwards. */
class Blower {
  readonly mesh: THREE.Mesh;
  /** 0 = rolled up, 1 = all the way out. */
  out = 0;
  static readonly LONG = 2.15;
  private readonly rings = 48;
  private readonly sides = 8;

  constructor(mat: THREE.Material) {
    const { rings, sides } = this;
    const n = (rings + 1) * (sides + 1);
    const col = new Float32Array(n * 3);
    const idx: number[] = [];
    for (let i = 0, q = 0; i <= rings; i++) {
      tmpC.set(i < 4 ? '#ffe2a8' : ['#ff2f7f', '#ffc21f'][Math.floor(i / 5) % 2]);
      for (let j = 0; j <= sides; j++, q++) {
        col.set([tmpC.r, tmpC.g, tmpC.b], q * 3);
        if (i < rings && j < sides) idx.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('normal', new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noCast = true;
    this.mesh.visible = false;
  }

  update(t: number): void {
    const { rings, sides, out } = this;
    const pos = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const nor = this.mesh.geometry.attributes.normal as THREE.BufferAttribute;
    const ds = Blower.LONG / rings;
    // (the tip always keeps a little curl)
    const straight = 0.16 + (Blower.LONG - 0.42) * out;
    const PAPER = 0.045 / Math.PI;
    let roll = Math.sqrt(0.0025 + (Blower.LONG - straight) * PAPER);
    let [x, y, a] = [0, 0, 0];
    for (let i = 0, q = 0; i <= rings; i++) {
      const s = i * ds;
      // full of air as far as it has come out, flat where it's still rolled up
      const air = 1 - smooth(s, straight - 0.12, straight + 0.06);
      const w = s < 0.14 ? 0.08 : lerp(0.2, 0.17, air);
      const h = s < 0.14 ? 0.08 : lerp(0.016, 0.125, air);
      for (let j = 0; j <= sides; j++, q++) {
        const e = (j / sides) * Math.PI * 2;
        const [u, z] = [Math.cos(e), Math.sin(e)];
        pos.setXYZ(q, x - Math.sin(a) * u * h, y + Math.cos(a) * u * h, z * w);
        const l = Math.hypot(u / h, z / w);
        nor.setXYZ(q, (-Math.sin(a) * u) / h / l, (Math.cos(a) * u) / h / l, z / w / l);
      }
      if (s > straight) {
        a += ds / roll;
        roll = Math.sqrt(Math.max(0.0016, roll * roll - ds * PAPER));
      } else a = Math.sin(t * 34 - s * 5) * 0.09 * out * s;
      x += Math.cos(a) * ds;
      y += Math.sin(a) * ds;
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
}

// ───────────────────────────── the beam ─────────────────────────────

interface BeamUniforms extends Record<string, THREE.IUniform> {
  uTime: THREE.IUniform<number>;
  /** Where the light comes from and where it lands; how wide it is there. */
  uA: THREE.IUniform<THREE.Vector3>;
  uB: THREE.IUniform<THREE.Vector3>;
  uR0: THREE.IUniform<number>;
  uR1: THREE.IUniform<number>;
  /** 0–1: only thin rings (he's taking aim) – a solid cone of light. */
  uFill: THREE.IUniform<number>;
  uPower: THREE.IUniform<number>;
  /** How far down it has come. */
  uFront: THREE.IUniform<number>;
  uColor: THREE.IUniform<THREE.Color>;
}

const LIGHT = { transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide } as const;

/** Everything that shines and flies when he uses the beam. Lives in Zorp's own space, not in the saucer's. */
class Beam {
  readonly root = new THREE.Group();
  readonly u: BeamUniforms = {
    uTime: { value: 0 },
    uA: { value: new THREE.Vector3(0, 8, 0) },
    uB: { value: new THREE.Vector3() },
    uR0: { value: 0.8 },
    uR1: { value: 2.8 },
    uFill: { value: 0 },
    /** 1 = a lamp that is simply on: no rings, and it fades out before it gets to the ground. */
    uCalm: { value: 0 },
    uPower: { value: 0 },
    uFront: { value: 1 },
    uColor: { value: BEAM.clone() },
  };
  /** The mark on the floor: how far the aim has closed (0–1), and the time since it landed. */
  private spot = { uAim: { value: 0 }, uAge: { value: 9 } };
  private disc: THREE.Mesh;
  private dust: THREE.Points;

  constructor(
    private reach: number,
    /** The ground (in Zorp's space), where the light has to lie on hills. */
    floor?: (x: number, z: number) => number,
  ) {
    const tube = new THREE.CylinderGeometry(1, 1, 1, 56, 24, true);
    tube.translate(0, 0.5, 0);
    const shell = (k: number) =>
      new THREE.Mesh(
        tube,
        new THREE.ShaderMaterial({
          ...LIGHT,
          uniforms: { ...this.u, uK: { value: k } },
          vertexShader: /* glsl */ `
            uniform vec3 uA; uniform vec3 uB; uniform float uR0; uniform float uR1; uniform float uK; uniform float uFill;
            varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vL;
            void main() {
              vec3 f = vec3(position.x, 0.0, position.z);
              // (while he takes aim, the inner cone is only a thin, straight line)
              float line = step(uK, 0.9) * (1.0 - uFill);
              vec3 a = uA + f * mix(uR0 * uK, 0.1, line); vec3 b = uB + f * mix(uR1 * uK, 0.1, line);
              vec3 n = cross(b - a, vec3(-position.z, 0.0, position.x));
              vec4 mv = modelViewMatrix * vec4(mix(a, b, position.y), 1.0);
              vN = normalMatrix * n; vV = -mv.xyz; vP = position; vL = length(uB - uA);
              gl_Position = projectionMatrix * mv;
            }`,
          fragmentShader: /* glsl */ `
            uniform float uTime; uniform float uFill; uniform float uCalm; uniform float uPower; uniform float uFront; uniform float uK; uniform vec3 uColor;
            varying vec3 vN; varying vec3 vV; varying vec3 vP; varying float vL;
            ${NOISE3}
            void main() {
              float h = vP.y;
              float edge = abs(dot(normalize(vN), normalize(vV)));
              // soft at the sides, as if it had volume
              float soft = smoothstep(0.02, 0.85, edge);
              // (but a hoop is brightest where one looks along it)
              float hoop = 0.4 + 0.6 * (1.0 - smoothstep(0.1, 0.75, edge)) * smoothstep(0.0, 0.08, edge);
              float y = h * vL;
              // broad rings run down it, fine lines stand still
              float run = pow(max(0.5 + 0.5 * cos((y * 0.62 - uTime * 2.6) * 6.2832), 0.0), mix(26.0, 9.0, uFill)) * (1.0 - 0.75 * uCalm);
              float wy = fwidth(y);
              float lines = mix(0.5, 0.5 + 0.5 * cos(y * 6.2832 * 3.2 + uTime * 9.0), 1.0 - smoothstep(0.08, 0.3, wy));
              float rays = mNoise3(vec3(vP.xz * 5.0, uTime * 0.9)) * 0.6 + mNoise3(vec3(vP.xz * 13.0, h * 1.5 - uTime * 2.0)) * 0.4;
              float body = (0.2 + 0.5 * smoothstep(0.35, 0.75, rays)) * (0.72 + 0.28 * lines);
              float a = mix(uK < 0.9 ? 0.75 : run * hoop * 1.5, (body + run * 0.55) * soft, uFill);
              a *= mix(1.5, 0.75, h) * smoothstep(0.0, 0.03, h) * (1.0 - smoothstep(mix(0.93, 0.3, uCalm), 1.0, h));
              a *= 1.0 - smoothstep(uFront - 0.06, uFront, h);
              float hot = 1.0 - uK;
              vec3 c = mix(uColor, vec3(0.9, 1.0, 0.97), hot * 0.75 + run * 0.25);
              gl_FragColor = vec4(c * a * uPower * (1.0 + hot * 0.7), 1.0);
            }`,
        }),
      );
    for (const k of [1, 0.42]) {
      const m = shell(k);
      m.frustumCulled = false;
      m.renderOrder = 4;
      this.root.add(m);
    }

    // the light on the floor: a ring that closes, a bright pool, and a wave that runs out from it
    const pool = new THREE.PlaneGeometry(2, 2, floor ? 40 : 1, floor ? 40 : 1).rotateX(-Math.PI / 2);
    if (floor) {
      const p = pool.attributes.position as THREE.BufferAttribute;
      const k = this.reach * 2.4;
      for (let i = 0; i < p.count; i++) p.setY(i, floor(p.getX(i) * k, p.getZ(i) * k) / k);
    }
    this.disc = new THREE.Mesh(
      pool,
      new THREE.ShaderMaterial({
        ...LIGHT,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        uniforms: { ...this.u, ...this.spot },
        vertexShader: 'varying vec2 vQ; void main() { vQ = position.xz * 2.4; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vQ; uniform float uTime; uniform float uAim; uniform float uAge; uniform float uFill; uniform float uPower; uniform vec3 uColor;
          ${NOISE3}
          void main() {
            float r = length(vQ); float a = atan(vQ.y, vQ.x + 1e-6);
            float w = max(fwidth(r), 0.004);
            // taking aim: a broken ring that turns and closes
            float R = mix(2.1, 0.32, uAim * uAim);
            float dash = smoothstep(0.42, 0.5, abs(fract(a / 6.2832 * 12.0 + uTime * 0.5) - 0.5) + 0.12);
            float off = (r - R) / (0.035 + w);
            float ring = exp(-off * off) * (0.35 + 0.65 * dash) + exp(-abs(r - R) * 9.0) * 0.16;
            float dot0 = exp(-r * r * 60.0) * 1.6;
            vec3 c = uColor * (ring * 1.7 + dot0) * step(0.001, uAim) * (1.0 - uFill) * smoothstep(0.0, 0.12, uAim);
            // the pool of light
            float n = mNoise3(vec3(vQ * 5.0, uTime * 1.6)) * 0.5 + mNoise3(vec3(vQ * 12.0, uTime * 2.4)) * 0.5;
            float in1 = 1.0 - smoothstep(0.94, 1.04, r);
            float waves = pow(max(0.5 + 0.5 * cos((r * 3.4 + uTime * 2.4) * 6.2832), 0.0), 5.0);
            float rim = (r - 0.99) / 0.05;
            float pool = in1 * (0.5 + 0.5 * exp(-r * r * 3.0) + 0.45 * n + 0.35 * waves) + exp(-rim * rim) * 1.1 + exp(-max(r - 1.0, 0.0) * 5.0) * 0.22 * (1.0 - in1);
            c += mix(uColor, vec3(0.85, 1.0, 0.95), 0.35 * exp(-r * r * 4.0)) * pool * uFill * uPower * 0.4;
            // the wave
            float W = 1.0 + 1.6 * (1.0 - exp(-uAge * 3.6));
            float front = (r - W) / 0.11;
            c += uColor * exp(-front * front) * exp(-uAge * 4.2) * 1.5;
            gl_FragColor = vec4(c * (1.0 - smoothstep(2.1, 2.4, r)), 1.0);
          }`,
      }),
    );
    this.disc.scale.setScalar(this.reach * 2.4);
    this.disc.renderOrder = 3;
    this.root.add(this.disc);

    // sparks that rise in the light, and dust thrown out when it lands (one cloud of points: `kind` tells them apart)
    const N = 90;
    const D = 150;
    const seed = new Float32Array((N + D) * 4);
    for (let i = 0; i < N + D; i++) seed.set([Math.random(), Math.random(), Math.random(), i < N ? 0 : 1], i * 4);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((N + D) * 3), 3));
    g.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    this.dust = new THREE.Points(
      g,
      new THREE.ShaderMaterial({
        ...LIGHT,
        uniforms: { ...this.u, ...this.spot, uReach: { value: this.reach } },
        vertexShader: /* glsl */ `
          attribute vec4 seed; uniform vec3 uA; uniform vec3 uB; uniform float uR0; uniform float uR1; uniform float uTime; uniform float uAge; uniform float uFill; uniform float uPower; uniform float uReach; uniform vec3 uColor;
          varying vec3 vC;
          void main() {
            float a = seed.x * 6.2832; vec3 d = vec3(cos(a), 0.0, sin(a)); vec3 p; float size;
            if (seed.w < 0.5) {
              float k = fract(seed.z * 7.0 + uTime * (0.35 + 0.5 * seed.y));
              float r = sqrt(seed.y) * 0.92;
              a += k * 2.4; d = vec3(cos(a), 0.0, sin(a));
              p = mix(uB + d * uR1 * r, uA + d * uR0 * r, k);
              float tw = 0.5 + 0.5 * sin(uTime * (9.0 + seed.x * 14.0) + seed.z * 40.0);
              vC = mix(uColor, vec3(1.0), 0.6) * uFill * uPower * sin(k * 3.14159) * (0.4 + 2.6 * tw * tw);
              size = 0.1 + 0.12 * seed.x;
            } else {
              // Moon dust falls slowly and never hangs in the air
              float v = 3.0 + 6.5 * seed.y; float up = 2.2 + 4.6 * seed.z;
              float y = up * uAge - 3.6 * uAge * uAge;
              p = uB + d * (uReach * (0.55 + 0.45 * seed.z) + v * uAge) + vec3(0.0, max(y, 0.0), 0.0);
              float life = clamp(1.0 - uAge / 1.35, 0.0, 1.0);
              vC = mix(vec3(0.62, 0.64, 0.7), uColor, 0.35) * life * 0.5 * step(0.0, y);
              size = 0.22 + 0.5 * seed.x * seed.x + uAge * 0.3;
            }
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = size * projectionMatrix[1][1] * 540.0 / max(-mv.z, 1.0);
            if (vC.g < 0.002) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
          }`,
        fragmentShader: 'varying vec3 vC; void main() { float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard; gl_FragColor = vec4(vC * pow(1.0 - r, 1.6), 1.0); }',
      }),
    );
    this.dust.frustumCulled = false;
    this.dust.renderOrder = 5;
    this.root.add(this.dust);
    this.root.traverse((o) => (o.userData.noShadow = true));
    this.root.visible = false;
  }

  land(): void {
    this.spot.uAge.value = 0;
  }

  update(dt: number, aim: number): void {
    this.u.uTime.value += dt;
    this.spot.uAim.value = aim;
    this.spot.uAge.value += dt;
    this.disc.position.copy(this.u.uB.value);
    this.disc.position.y += 0.06;
    this.root.visible = this.u.uPower.value > 0.001 || this.spot.uAge.value < 1.6;
  }
}

// ───────────────────────────── glass ─────────────────────────────

/** Clear glass: seen by its edge, its highlights and one soft window that isn't there. */
export function clearGlass(o: { color?: string; body?: number; edge?: number; shine?: V3 } = {}): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({
    color: o.color ?? '#cfe8ff',
    roughness: 0.05,
    clearcoat: 1,
    clearcoatRoughness: 0.03,
    transparent: true,
    depthWrite: false,
    // the highlights are added on top, however clear the glass is
    blending: THREE.CustomBlending,
    blendSrc: THREE.OneFactor,
    blendDst: THREE.OneMinusSrcAlphaFactor,
    premultipliedAlpha: false,
  });
  const tint = new THREE.Color(o.color ?? '#cfe8ff');
  const shine = new THREE.Vector3(...(o.shine ?? [-0.55, 0.62, 0.55])).normalize();
  m.onBeforeCompile = (s) => {
    s.uniforms.uTint = { value: tint };
    s.uniforms.uShine = { value: shine };
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN;').replace('#include <beginnormal_vertex>', '#include <beginnormal_vertex>\nvWN = normalize(mat3(modelMatrix) * objectNormal);');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vWN; uniform vec3 uTint; uniform vec3 uShine;').replace(
      '#include <opaque_fragment>',
      `{
        float f = pow(max(1.0 - abs(dot(normalize(vViewPosition), normal)), 0.0), 2.6);
        float a = mix(${(o.body ?? 0.05).toFixed(3)}, ${(o.edge ?? 0.5).toFixed(3)}, f);
        vec3 wn = normalize(vWN);
        vec3 sx = normalize(cross(vec3(0.0, 1.0, 0.0), uShine)); vec3 sy = cross(uShine, sx);
        vec2 q = vec2(dot(wn, sx), dot(wn, sy)) / vec2(0.16, 0.3);
        float win = (1.0 - smoothstep(0.8, 1.0, pow(abs(q.x), 3.0) + pow(abs(q.y), 3.0))) * step(0.0, dot(wn, uShine)) * (0.55 + 0.45 * q.y);
        // (faint reflections all over would only lie like a haze on what's inside)
        vec3 sp = min(totalSpecular, vec3(4.0)); sp *= mix(smoothstep(0.0, 0.34, max(sp.r, max(sp.g, sp.b))), 1.0, f);
        gl_FragColor = vec4(clamp(totalDiffuse * a + sp + uTint * (f * 0.34 + win * 0.2), vec3(0.0), vec3(60.0)), a);
      }`,
    );
  };
  m.customProgramCacheKey = () => `clearglass|${o.body ?? 0.05}|${o.edge ?? 0.5}`;
  m.name = 'clear-glass';
  return m;
}

// ───────────────────────────── Zorp ─────────────────────────────

const BULBS = 30;
/** The middle of the saucer over the ground when he's just looking. */
const HOVER = 2.4;

export class Zorp implements Resident {
  readonly root = new THREE.Group();
  readonly name = 'Zorp';
  reach = 2.8;
  awake = 0.3;
  /** Give it to the world (`ctx.light`): it follows the saucer around by itself. */
  readonly light = new THREE.PointLight(BEAM, 60, 26, 1.7);
  private awakeNow = 0.3;
  private ship = new THREE.Group();
  private guy = new THREE.Group();
  private bulbs: THREE.InstancedMesh;
  private lamp: THREE.MeshBasicMaterial;
  private eyes: Eye[] = [];
  private bends: Bends;
  private hands: THREE.Mesh[] = [];
  private mouth: Mouth;
  private blower: Blower;
  /** How long ago he began to blow, and how long until he does it again. */
  private toot = 99;
  private patience = 4;
  private beam: Beam;
  private button = new THREE.Group();
  private t = Math.random() * 10;
  private readonly target = new THREE.Vector3(0, 0, 20);
  private yaw = 0;
  private pitch = 0;
  /** Where the saucer is, and how fast it's going (it leans into its turns, and his eyes swing after it). */
  private readonly at = new THREE.Vector3(0, HOVER, 0);
  private readonly speed = new THREE.Vector3();
  private readonly push = new THREE.Vector3();
  private readonly swing = [0, 1, 2].map(() => ({ p: new THREE.Vector3(), v: new THREE.Vector3() }));
  private hop = 0;
  private hopV = 0;
  private wonder = 0;
  private blow: { to: THREE.Vector3; over: THREE.Vector3; from: THREE.Vector3; t: number; hit: boolean; onHit: () => void; done: () => void } | null = null;

  /** How high he hovers. */
  private readonly hover: number;
  /** The light is always on (as a landmark one can see from far away): how wide it is on the ground. */
  private readonly still: number;

  constructor(mats: Mats, o: { hover?: number; still?: number; floor?: (x: number, z: number) => number } = {}) {
    this.hover = o.hover ?? HOVER;
    this.still = o.still ?? 0;
    this.at.y = this.hover;
    this.root.add(this.ship);
    this.buildShip(mats);
    const s = shapes();
    const skin = surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.34, clearcoat: 1, clearcoatRoughness: 0.12 }), { rim: '#d9ff8a', rimK: 0.55, wrap: 0.2 });
    this.guy.position.set(0, 0.6, -0.3);
    this.ship.add(this.guy);
    this.guy.add(new THREE.Mesh(s.body, skin));
    this.mouth = new Mouth(1.32);
    this.guy.add(this.mouth.mesh);
    this.blower = new Blower(mats.get('gloss'));
    this.blower.mesh.position.set(0.02, 1.27, faceAt(0, 1.27) - 0.04);
    this.blower.mesh.quaternion.setFromUnitVectors(tmpA.set(1, 0, 0), TOOT);
    this.guy.add(this.blower.mesh);
    // three stalks and two arms
    const stalk = { r: (t: number) => lerp(0.27, 0.17, Math.min(1, t * 1.4)), color: (t: number) => (t > 0.55 ? '#9be04c' : GREEN) };
    const arm = { r: (t: number) => lerp(0.24, 0.17, t), color: () => GREEN };
    this.bends = new Bends(skin, [stalk, stalk, stalk, arm, arm]);
    this.ship.add(this.bends.mesh);
    for (const [i, r] of [0.5, 0.66, 0.52].entries()) {
      const e = new Eye({ radius: r, iris: '#ffb01f', rim: '#d9480f', lid: '#6cc437', size: 0.66, white: '#fffdf2' });
      e.pupil = 0.4;
      this.eyes.push(e);
      this.ship.add(e.root);
      if (i === 2) e.root.add(hat(mats, r));
    }
    for (const x of [-1, 1]) {
      const h = new THREE.Mesh(s.hand, skin);
      h.scale.set(x * 1.25, 1.25, 1.25);
      this.hands.push(h);
      this.ship.add(h);
    }
    this.beam = new Beam(this.still || this.reach, o.floor);
    this.root.add(this.beam.root);

    // the lights round the edge
    const g = ball(0.19, 12, 8);
    this.bulbs = new THREE.InstancedMesh(g, new THREE.MeshBasicMaterial({ toneMapped: false }), BULBS);
    this.bulbs.userData.noShadow = true;
    for (let i = 0; i < BULBS; i++) {
      const a = (i / BULBS) * Math.PI * 2;
      this.bulbs.setMatrixAt(i, tmpM.makeTranslation(Math.cos(a) * 6.02, 0.52, Math.sin(a) * 6.02));
      this.bulbs.setColorAt(i, tmpC.set('#ffffff'));
    }
    this.ship.add(this.bulbs);
    this.lamp = new THREE.MeshBasicMaterial({ color: BEAM, toneMapped: false });
    const lamp = new THREE.Mesh(turned([[0, -1.44], [1.5, -1.42], [1.66, -1.34]], 40), this.lamp);
    lamp.material.side = THREE.DoubleSide;
    lamp.userData.noShadow = true;
    this.ship.add(lamp);
    for (const o of [this.button, ...this.hands, ...this.eyes.map((e) => e.root)]) o.traverse((m) => (m.userData.noCast = true));
    this.update(0.016);
  }

  private buildShip(mats: Mats): void {
    // one panel of the hull; it repeats all the way round
    const panel = (bump: boolean) =>
      canvasTex(
        128,
        512,
        (c, w, h) => {
          c.fillStyle = bump ? '#808080' : '#ffffff';
          c.fillRect(0, 0, w, h);
          if (!bump) {
            const g = c.createLinearGradient(0, 0, w, 0);
            g.addColorStop(0, 'rgba(60,30,120,.16)');
            g.addColorStop(0.25, 'rgba(60,30,120,0)');
            g.addColorStop(0.75, 'rgba(60,30,120,0)');
            g.addColorStop(1, 'rgba(60,30,120,.16)');
            c.fillStyle = g;
            c.fillRect(0, 0, w, h);
          }
          c.fillStyle = bump ? '#000000' : '#5b4696';
          c.fillRect(0, 0, 3, h);
          c.fillRect(w - 2, 0, 2, h);
          for (const y of [0.34, 0.72]) c.fillRect(0, h * y, w, 5);
          // rivets
          for (const y of [0.05, 0.3, 0.38, 0.68, 0.76, 0.96])
            for (const x of [0.12, 0.37, 0.63, 0.88]) {
              c.fillStyle = bump ? '#ffffff' : '#a896dc';
              c.beginPath();
              c.arc(w * x, h * y, 3.4, 0, 7);
              c.fill();
            }
        },
        { repeat: [16, 1], srgb: !bump },
      );
    const pearl = new THREE.MeshPhysicalMaterial({ map: panel(false), bumpMap: panel(true), bumpScale: 1.4, vertexColors: true, roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08, iridescence: 1, iridescenceIOR: 1.5, iridescenceThicknessMaximum: 420, iridescenceThicknessMinimum: 180 });
    const b = new Build();
    const curve = (pts: [number, number][], n: number): [number, number][] => new THREE.SplineCurve(pts.map(([x, y]) => new THREE.Vector2(x, y))).getPoints(n).map((p) => [p.x, p.y]);
    // the top, the belly
    b.add(pearl, turned(curve([[6.42, 0.3], [6.2, 0.46], [5.3, 0.68], [4.3, 0.98], [3.5, 1.3]], 22), 112), (x, _y, z, c) => c.set('#cdbcff').lerp(tmpC2.set('#8d74e6'), smooth(Math.hypot(x, z), 4.2, 6.4)));
    b.add(pearl, turned(curve([[1.7, -1.36], [2.7, -1.12], [4.2, -0.74], [5.6, -0.34], [6.4, -0.06]], 22), 112), (x, _y, z, c) => c.set('#4a3a92').lerp(tmpC2.set('#7f68d8'), smooth(Math.hypot(x, z), 2, 6.2)));
    // a golden edge, the ring the dome is screwed on to, and the lamp's
    const gold = mats.get('gold');
    b.add(gold, turned(curve([[6.36, -0.1], [6.52, -0.02], [6.58, 0.12], [6.52, 0.26], [6.36, 0.34]], 8), 112), '#ffc65a');
    b.add(gold, ring(3.44, 0.17, 72, 12), '#ffc65a', [0, 1.36, 0], [Math.PI / 2, 0, 0]);
    b.add(gold, ring(1.68, 0.14, 48, 10), '#ffc65a', [0, -1.38, 0], [Math.PI / 2, 0, 0]);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      b.add(gold, ball(0.11, 8, 6), '#ffe0a0', [Math.cos(a) * 3.44, 1.52, Math.sin(a) * 3.44]);
    }
    // sockets for the bulbs
    for (let i = 0; i < BULBS; i++) {
      const a = (i / BULBS) * Math.PI * 2;
      b.add(gold, cyl(0.24, 0.2, 0.12, 12), '#c99a4a', [Math.cos(a) * 6.02, 0.46, Math.sin(a) * 6.02]);
    }
    // indoors: a floor, a soft seat, and the desk with the controls
    const gloss = mats.get('gloss');
    b.add(gloss, cyl(3.4, 3.4, 0.1, 48), '#2b2160', [0, 1.02, 0]);
    b.add(mats.get('matte'), turned([[0, 0], [2.0, 0], [2.25, 0.3], [2.2, 0.75], [1.9, 0.92], [1.5, 0.8], [0, 0.7]], 40), '#ff7fb6', [0, 0.7, -0.5]);
    b.add(gloss, new THREE.TorusGeometry(2.42, 0.42, 14, 40, Math.PI * 0.86).rotateX(Math.PI / 2), '#e9e2ff', [0, 1.0, 0.1], [0, -Math.PI * 0.07, 0], [1, 1.1, 1]);
    const glowM = mats.get('glow');
    const lights = ['#ff5d8f', '#ffd166', '#4dffc4', '#5db8ff', '#ff9a3c'];
    for (let i = 0; i < 19; i++) {
      const a = Math.PI * (0.1 + (0.8 * i) / 18);
      if (Math.abs(i - 9) < 2 || i === 3 || i === 15) continue;
      const r = i % 2 ? 2.28 : 2.52;
      b.add(glowM, ball(0.075, 8, 6), (_x, _y, _z, c) => c.set(lights[i % 5]).multiplyScalar(1.7), [Math.cos(a) * r, 1.45, 0.1 + Math.sin(a) * r], [0, 0, 0], [1, 0.6, 1]);
    }
    // two sticks to hold on to
    for (const s of [-1, 1]) {
      b.add(gold, cyl(0.07, 0.06, 0.55, 10), '#ffe2a8', [s * 1.62, 1.65, 1.85], [0.25, 0, -s * 0.2]);
      b.add(gloss, ball(0.19, 16, 12), '#ff4d6d', [s * 1.68, 1.92, 1.92]);
    }
    // (what's under the glass doesn't: nobody would see it, and every shadow is one more thing to draw)
    for (const m of b.into(this.ship)) m.userData.noCast = m.material !== pearl;
    // the big red button in the middle (he knows he shouldn't)
    const r = new Build();
    r.add(gloss, turned([[0.52, 0], [0.5, 0.1], [0.42, 0.13]], 24), '#ffd21e');
    r.add(gloss, turned([[0.38, 0.05], [0.37, 0.24], [0.28, 0.33], [0, 0.36]], 24), '#ff2438');
    r.into(this.button);
    this.button.position.set(0, 1.4, 2.5);
    this.button.rotation.x = 0.3;
    this.ship.add(this.button);

    const glass = new THREE.Mesh(dome(1, Math.PI * 0.5, 56, 26), clearGlass({ color: '#c9f3ff', body: 0.05, edge: 0.42 }));
    glass.scale.set(3.42, 3.15, 3.42);
    glass.position.y = 1.36;
    glass.renderOrder = 2;
    this.ship.add(glass);

    // his number plate
    const plate = canvasTex(512, 128, (c, w, h) => {
      c.fillStyle = '#ffffff';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#d62839';
      c.lineWidth = 12;
      c.beginPath();
      c.roundRect(9, 9, w - 18, h - 18, 16);
      c.stroke();
      c.fillStyle = '#16161c';
      c.font = `700 92px ${FONT_FUN}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText('ZORP 1', w / 2, h / 2 + 6);
    });
    const arc = 0.36;
    const sign = new THREE.Mesh(new THREE.CylinderGeometry(6.66, 6.6, 0.6, 14, 1, true, -arc / 2, arc), new THREE.MeshStandardMaterial({ map: plate, roughness: 0.4, emissive: '#ffffff', emissiveMap: plate, emissiveIntensity: 0.12 }));
    sign.position.y = 0.08;
    sign.userData.noCast = true;
    this.ship.add(sign);
  }

  watch(at: THREE.Vector3): void {
    this.target.copy(at);
  }

  strike(at: THREE.Vector3, onHit: () => void): Promise<void> {
    if (this.blow) return Promise.resolve();
    this.root.updateWorldMatrix(true, false);
    const to = this.root.worldToLocal(at.clone());
    // he stops a little on his own side of the target, so the beam comes in at a slant and everybody can see where it lands
    const away = Math.hypot(to.x, to.z);
    const back = 2.6 + 4 * clamp((away - 9) / 14, 0, 1);
    const over = new THREE.Vector3(to.x * (1 - back / away), Math.min(this.hover, HOVER) + 3.5, to.z * (1 - back / away));
    return new Promise((done) => {
      this.blow = { to, over, from: this.at.clone(), t: 0, hit: false, onHit, done };
    });
  }
  /** 0–1 while the beam is on its way. */
  get threat(): number {
    const s = this.blow;
    return s && !s.hit ? clamp(s.t / HIT, 0, 1) : 0;
  }

  private moveStrike(dt: number, rest: THREE.Vector3): void {
    const s = this.blow;
    const { u } = this.beam;
    if (!s) {
      this.at.copy(rest);
      u.uPower.value = this.still ? 0.2 + 0.03 * Math.sin(this.t * 1.7) : 0;
      if (this.still) {
        u.uFill.value = 1;
        u.uCalm.value = 1;
        u.uFront.value = 1.2;
        u.uR0.value = 1.45;
        u.uR1.value = this.still;
        u.uB.value.set(0, 0, 0);
        u.uA.value.set(0, -1.4, 0).applyQuaternion(this.ship.quaternion).add(this.ship.position);
      }
      this.beam.update(dt, 0);
      return;
    }
    s.t += dt;
    const t = s.t;
    let aim = 0;
    u.uCalm.value = 0;
    if (t < SLIDE) {
      const k = ease.inOutCubic(t / SLIDE);
      this.at.lerpVectors(s.from, s.over, k);
      this.at.y += Math.sin(k * Math.PI) * 1.1;
    } else if (t < HOLD) {
      // he hangs there, trembling with excitement
      const k = clamp((t - SLIDE) / (HIT - SLIDE), 0, 1);
      const shake = t < HIT ? k * 0.09 : 0.16 * Math.exp(-(t - HIT) * 5);
      this.at.copy(s.over);
      this.at.x += Math.sin(t * 61) * shake;
      this.at.y += Math.sin(t * 47) * shake + (t < HIT ? k * 0.35 : 0.5 * Math.exp(-(t - HIT) * 6) * Math.cos((t - HIT) * 22));
    } else {
      const k = clamp((t - HOLD) / (HOME - HOLD), 0, 1);
      this.at.lerpVectors(s.over, rest, ease.inOutSine(k));
      this.at.y += Math.sin(k * Math.PI) * 1.3;
    }
    u.uB.value.copy(s.to);
    u.uA.value.set(0, -1.4, 0).applyQuaternion(this.ship.quaternion).add(this.ship.position);
    if (t < HIT) {
      aim = clamp((t - 0.22) / (HIT - 0.3), 0, 1);
      // thin rings of light run down a funnel that closes round the target
      u.uFill.value = 0;
      u.uFront.value = 0.2 + 1.2 * clamp((t - 0.25) / 0.3, 0, 1);
      u.uPower.value = clamp((t - 0.25) / 0.25, 0, 1) * (0.75 + 0.25 * Math.sin(t * 70));
      u.uR0.value = 0.34;
      u.uR1.value = this.reach * lerp(1.7, 0.2, aim * aim);
    } else {
      if (!s.hit) {
        s.hit = true;
        this.beam.land();
        this.hopV = -7;
        this.wonder = 1.5;
        s.onHit();
      }
      const k = t - HIT;
      const off = smooth(t, HOLD - 0.12, HOLD + 0.16);
      u.uFill.value = 1;
      u.uFront.value = 1.2;
      u.uPower.value = (0.42 + 0.6 * Math.exp(-k * 10) + 0.04 * Math.sin(k * 40)) * (1 - off);
      u.uR0.value = 1.45 * (1 - off * 0.8);
      u.uR1.value = this.reach * (1 + 0.16 * Math.exp(-k * 7) * Math.cos(k * 30)) * Math.min(1, 0.45 + k * 12) * (1 - off * 0.85);
    }
    this.beam.update(dt, aim);
    if (t >= HOME) {
      this.blow = null;
      // that went well! (he thinks)
      this.patience = 0.25;
      s.done();
    }
  }

  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    const s = this.blow;
    this.awakeNow += ((s ? 1 : this.awake) - this.awakeNow) * (1 - Math.exp(-dt * 3));
    const w = this.awakeNow;
    this.root.updateWorldMatrix(true, false);
    const look = this.root.worldToLocal(tmpT.copy(this.target));
    if (s && !s.hit) look.copy(s.to);

    // ── the saucer ──
    // he drifts towards whatever he's looking at, and comes closer when it gets exciting
    const rest = tmpR.set(clamp(look.x * 0.09, -1.1, 1.1) + Math.sin(t * 0.43) * 0.45, this.hover + Math.sin(t * 1.15) * 0.22 + Math.sin(t * 0.61) * 0.12, w * 0.7 + Math.sin(t * 0.37) * 0.25);
    this.push.copy(this.at);
    this.moveStrike(dt, rest);
    const step = Math.max(dt, 1e-3);
    this.push.subVectors(this.at, this.push).divideScalar(step);
    // (push = the speed now; what changes it is what everybody on board feels)
    const jerk = tmpV2.subVectors(this.push, this.speed).multiplyScalar(1 - Math.exp(-dt * 9));
    this.speed.add(jerk);
    const lean = s ? clamp(s.t / SLIDE, 0, 1) * (1 - clamp((s.t - HOLD) / 0.5, 0, 1)) : 0;
    tmpE.set((this.still ? 0.36 : 0.13) + Math.sin(t * 0.9) * 0.035 + clamp(this.speed.z * 0.016, -0.4, 0.4), Math.sin(t * 0.31) * 0.1, clamp(-this.speed.x * 0.02, -0.45, 0.45) - clamp(look.x * 0.006, -0.07, 0.07) + Math.sin(t * 0.77) * 0.04);
    this.ship.quaternion.setFromEuler(tmpE);
    if (s && lean > 0) {
      // the belly turns towards the target
      tmpA.subVectors(s.to, s.over).normalize().lerp(DOWN, 1 - 0.75 * lean).normalize();
      this.ship.quaternion.premultiply(tmpQ.setFromUnitVectors(DOWN, tmpA));
    }
    this.ship.position.copy(this.at);
    this.ship.updateMatrix();

    // ── the lights ──
    const power = this.beam.u.uPower.value * this.beam.u.uFill.value;
    const fast = s ? 3.2 : 1;
    for (let i = 0; i < BULBS; i++) {
      const a = (i / BULBS) * Math.PI * 2;
      const run = Math.pow(0.5 + 0.5 * Math.sin(a * 3 - t * 2.6 * fast), 4);
      tmpC.set(s ? '#4dffc4' : RUN[i % RUN.length]).multiplyScalar(0.55 + run * (s ? 3.2 : 2.4) + power * 1.2);
      this.bulbs.setColorAt(i, tmpC);
    }
    this.bulbs.instanceColor!.needsUpdate = true;
    this.lamp.color.copy(BEAM).multiplyScalar(0.85 + 0.2 * Math.sin(t * 2.2) + this.beam.u.uPower.value * 1.6);
    const k = this.root.scale.x;
    // (the light travels ahead of the beam: the floor shouldn't be brightest where nothing is going to happen)
    const ahead = s ? smooth(s.t, SLIDE * 0.5, HIT) * (1 - smooth(s.t, HOLD, HOLD + 0.4)) : 0;
    this.light.intensity = (46 + 8 * Math.sin(t * 2.2) - ahead * 14 + power * 28) * k * k;
    tmpA.set(0, -3.1, 0.6).applyQuaternion(this.ship.quaternion).add(this.at);
    if (this.still && !s) tmpA.set(0, 4.5, 0);
    if (s) tmpA.lerp(tmpB.copy(s.to).setY(s.to.y + 3.6), ahead);
    this.light.position.copy(this.root.localToWorld(tmpA));

    this.ride(dt, look, jerk, w);
  }

  /** Zorp himself: he leans, looks, swings with the saucer and works the controls. */
  private ride(dt: number, look: THREE.Vector3, jerk: THREE.Vector3, w: number): void {
    const t = this.t;
    const s = this.blow;
    // everything on board is seen from the saucer
    const inv = tmpM.copy(this.ship.matrix).invert();
    const see = tmpL.copy(look).applyMatrix4(inv);
    // his own party blower surprises him every time
    this.toot += dt;
    this.patience -= dt * (0.4 + w);
    if (s) this.toot = 99;
    else if (this.patience < 0) {
      this.toot = 0;
      this.patience = 8 + Math.random() * 9;
    }
    const T = this.toot;
    const tooting = T < 2.3;
    const paper = this.blower;
    if (tooting || paper.mesh.visible) {
      paper.out = smooth(T, 0.3, 0.44) * (1 - smooth(T, 1.0, 1.3)) + 0.8 * smooth(T, 1.5, 1.62) * (1 - smooth(T, 1.85, 2.1));
      paper.mesh.scale.setScalar(Math.max(0.01, smooth(T, 0.05, 0.2) * (1 - smooth(T, 2.12, 2.28))));
      paper.mesh.visible = tooting;
      paper.update(t);
      const tip = tmpA.copy(TOOT).multiplyScalar(0.3 + Blower.LONG * paper.out).add(paper.mesh.position).applyMatrix4(this.guy.matrix);
      see.lerp(tip, 0.8 * smooth(T, 0.2, 0.4) * (1 - smooth(T, 1.9, 2.3)));
    }
    const from = tmpA.set(0, 3.2, 0.6);
    const dx = see.x - from.x;
    const dy = see.y - from.y;
    const dz = Math.max(2.5, see.z - from.z);
    const yaw = clamp(Math.atan2(dx, dz), -0.9, 0.9);
    const pitch = clamp(Math.atan2(-dy, Math.hypot(dx, dz)), -0.3, 1.1);
    const k = 1 - Math.exp(-dt * (2.5 + 5 * w));
    this.yaw += (yaw * 0.6 - this.yaw) * k;
    this.pitch += (pitch * 0.09 + w * 0.05 - this.pitch) * k;
    // he's as soft as jelly: he hops, and sinks together again
    this.hopV += (-this.hop * 130 - this.hopV * 7 - clamp(jerk.y * 0.6, -3, 3)) * Math.min(dt, 0.033);
    this.hop += this.hopV * Math.min(dt, 0.033);
    const breath = Math.sin(t * 2.1) * 0.012;
    const q = clamp(this.hop, -0.3, 0.3) + (tooting ? 0.07 * smooth(T, 0, 0.25) - 0.13 * paper.out : 0);
    this.guy.scale.set(1 - q * 0.5 - breath, 1 + q + breath * 1.6, 1 - q * 0.5 - breath);
    this.guy.rotation.set(this.pitch, this.yaw, -this.yaw * 0.12 + Math.sin(t * 1.3) * 0.03, 'YXZ');
    this.guy.updateMatrix();

    // ── the eyes ──
    const { lines } = this.bends;
    for (const [i, e] of this.eyes.entries()) {
      const g = this.swing[i];
      const h = Math.min(dt, 0.033);
      // a stalk is a spring with an eye on top
      g.v.addScaledVector(jerk, -0.16).addScaledVector(g.p, -95 * h).multiplyScalar(Math.exp(-6.5 * h));
      g.p.addScaledVector(g.v, h).clampLength(0, 0.85);
      const b = STALKS[i];
      const base = lines[i][0].set(...b.from).applyMatrix4(this.guy.matrix);
      const tip = lines[i][3].set(...b.to);
      tip.x += Math.sin(t * (0.8 + i * 0.13) + i * 2) * 0.07 + Math.sin(this.yaw) * 0.25;
      tip.y += Math.sin(t * (1.1 + i * 0.17) + i) * 0.06 + (w - 0.4) * 0.16;
      tip.z += Math.cos(this.yaw) * 0.1 + pitch * 0.3;
      tip.applyMatrix4(this.guy.matrix).add(g.p);
      lines[i][1].copy(base).addScaledVector(tmpA.set(b.from[0] * 0.5, 1, -0.25).applyQuaternion(this.guy.quaternion), 0.42);
      lines[i][2].copy(tip).addScaledVector(tmpA.set(0, -1, -0.55), 0.45);
      e.root.position.copy(tip);
      const ex = see.x - tip.x;
      const ey = see.y - tip.y;
      const ez = Math.max(2, see.z - tip.z);
      const ya = clamp(Math.atan2(ex, ez), -1, 1);
      const pa = clamp(Math.atan2(-ey, Math.hypot(ex, ez)), -0.5, 1.2);
      e.root.rotation.set(pa * 0.55 - g.p.z * 0.2, ya * 0.55, -g.p.x * 0.25 + b.roll, 'YXZ');
      e.aim.set(clamp(ya * 0.45, -0.42, 0.42), clamp(-pa * 0.45, -0.4, 0.4));
      e.open = s && !s.hit ? 1 : 0.62 + 0.38 * w;
      e.pupil = s ? (s.hit ? 0.25 : 0.9) : 0.35 + 0.35 * w;
      e.update(dt);
    }

    // ── the mouth ──
    this.wonder = Math.max(0, this.wonder - dt);
    const m = this.mouth;
    if (s && !s.hit) [m.wide, m.tall, m.smile] = [1.12, 0.24, 0.36];
    else if (tooting) [m.wide, m.tall, m.smile] = [0.2, 0.17, 0.02];
    else if (this.wonder > 0) [m.wide, m.tall, m.smile] = [0.42, 0.34, 0.02];
    else if (Math.sin(t * 0.5) > 0.72) [m.wide, m.tall, m.smile] = [0.34, 0.2, 0.03];
    else [m.wide, m.tall, m.smile] = [0.85 + w * 0.2, 0.05 + w * 0.1, 0.24 + w * 0.12];
    m.update(dt);

    // ── the hands: on the sticks, and one of them on the button when it matters ──
    const press = s ? smooth(s.t, HIT - 0.5, HIT - 0.2) * (1 - smooth(s.t, HIT + 0.45, HIT + 0.9)) : 0;
    const down = s ? smooth(s.t, HIT - 0.09, HIT) * (1 - smooth(s.t, HIT + 0.35, HIT + 0.55)) : 0;
    this.button.children.forEach((c) => (c.position.y = -0.1 * down));
    for (const [i, x] of [-1, 1].entries()) {
      const line = lines[3 + i];
      line[0].set(x * 1.52, 0.3, 0.5).applyMatrix4(this.guy.matrix);
      const at = line[3].set(x * 1.7 + Math.sin(t * 1.7 + i * 2) * 0.05, 2.02 + Math.sin(t * 2.3 + i) * 0.04, 1.86);
      if (x > 0 && press > 0) at.lerp(tmpA.set(0.05, 1.95 + 0.85 * (1 - down) * press, 2.4), press);
      line[1].copy(line[0]).add(tmpA.set(x * 0.55, 0.05, 0.25));
      line[2].copy(at).add(tmpA.set(x * 0.4, 0.28, -0.5));
      this.hands[i].position.copy(at);
      this.hands[i].rotation.set(0.35 + (x > 0 ? down * 0.3 : 0), -x * 0.45, 0, 'YXZ');
    }
    this.bends.update();
  }
}

/** The bulbs' colours when nothing special is going on. */
const RUN = ['#ff4fa0', '#ffc94a', '#4dffc4'];
/** Seconds into a strike: he's above the target, the beam lands, it's switched off, he's back. */
const SLIDE = 0.52;
const HIT = 1.1;
const HOLD = 1.78;
const HOME = 2.85;

const STALKS: { from: V3; to: V3; roll: number }[] = [
  { from: [-0.78, 2.4, 0.18], to: [-1.36, 2.72, 0.92], roll: 0.1 },
  { from: [0, 2.6, -0.02], to: [-0.04, 3.12, 0.72], roll: 0 },
  { from: [0.78, 2.4, 0.18], to: [1.34, 2.58, 0.92], roll: -0.16 },
];

/** A party hat for one eye. */
function hat(mats: Mats, r: number): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const gloss = mats.get('gloss');
  partyHat(b, gloss, [0, 0, 0], 0.4, 0.98, ['#ff3d8b', '#ffd23f']);
  b.add(gloss, ring(0.39, 0.06, 28, 8), '#ffffff', [0, 0.03, 0], [Math.PI / 2, 0, 0]);
  b.into(g);
  g.position.set(0.1, r * 0.93, -0.06);
  g.rotation.set(-0.15, 0, -0.26);
  return g;
}

const UP = new THREE.Vector3(0, 1, 0);
/** Which way he blows: a little to the side, or nobody in front of him would see it. */
const TOOT = new THREE.Vector3(0.74, 0.42, 0.56).normalize();
const DOWN = new THREE.Vector3(0, -1, 0);
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const tmpT = new THREE.Vector3();
const tmpR = new THREE.Vector3();
const tmpL = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();
const tmpM = new THREE.Matrix4();
const tmpC = new THREE.Color();
const tmpC2 = new THREE.Color();
