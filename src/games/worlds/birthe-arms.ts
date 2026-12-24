import * as THREE from 'three';
import { surface } from '../../engine/gfx/surface.ts';
import { turned } from '../../figures/shapes.ts';
import { BELLY, CORAL, PLUM } from './birthe-body.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Birthe's eight arms. They have no bones: each is a middle line that is
//  worked out afresh every frame (a free one waves and curls, a reaching one
//  follows seven points), and one skin is stretched around all of them.
// ─────────────────────────────────────────────────────────────────────────────

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const UP = new THREE.Vector3(0, 1, 0);

// (used again and again, so nothing has to be cleaned up while the game runs)
const side = new THREE.Vector3();
const nn = new THREE.Vector3();
const bb = new THREE.Vector3();
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

// ───────────────────────────── arms ─────────────────────────────

export const RINGS = 46;
const SIDES = 14;
/** The last rings are close together and make the round tip. */
export const TIP = 5;
const CAP = 0.32;

/** How thick an arm is, `d` units from its tip. */
function thick(d: number): number {
  const r = 0.21 + 0.95 * (1 - Math.exp(-d / 6));
  const x = Math.max(0, 1 - d / CAP);
  return r * Math.sqrt(Math.max(0, 1 - x * x));
}

/** One arm: a middle line, and which way the suckers face along it. */
export class Arm {
  readonly line = new Float32Array((RINGS + 1) * 3);
  readonly dir = new Float32Array((RINGS + 1) * 3);
  readonly inn = new Float32Array((RINGS + 1) * 3);
  /** How far each ring is from the tip. */
  readonly from = new Float32Array(RINGS + 1);
  len = 14;
  fat = 1;
  /** The way the arm reaches out (level): the suckers are on the inside of a bend in that direction. */
  readonly out = new THREE.Vector3(0, 0, 1);
  /** Pressed flat against the ground, near the tip. */
  flat = 0;
  /** A bulge that runs up the arm: where (units from the tip) and how big. */
  bulge = 0;
  bulgeAt = 0;

  protected setLength(len: number): void {
    this.len = len;
    const n = RINGS - TIP;
    for (let i = 0; i <= RINGS; i++) this.from[i] = i <= n ? CAP + (len - CAP) * Math.pow(1 - i / n, 1.22) : CAP * (1 - Math.sin(((i - n) / TIP) * Math.PI * 0.5));
  }

  /** The ring (with a fraction) that lies `d` units from the tip. */
  ringAt(d: number): number {
    if (d >= this.len) return 0;
    return d <= CAP ? RINGS - TIP : (1 - Math.pow((d - CAP) / (this.len - CAP), 1 / 1.22)) * (RINGS - TIP);
  }

  /** After the line has moved: directions, and a frame that doesn't twist. */
  frames(down: number): void {
    const { line, dir, inn, out } = this;
    const last = RINGS - TIP;
    for (let i = 0; i <= RINGS; i++) {
      const a = Math.max(0, Math.min(i, last) - 1) * 3;
      const b = Math.min(last, Math.min(i, last) + 1) * 3;
      v0.set(line[b] - line[a], line[b + 1] - line[a + 1], line[b + 2] - line[a + 2]).normalize();
      dir.set([v0.x, v0.y, v0.z], i * 3);
    }
    side.crossVectors(out, UP).normalize();
    nn.crossVectors(v0.fromArray(dir, 0), side);
    for (let i = 0; i <= RINGS; i++) {
      v0.fromArray(dir, i * 3);
      // carried along from the ring before …
      nn.addScaledVector(v0, -nn.dot(v0)).normalize();
      // … and pulled gently to where the suckers belong
      v1.crossVectors(v0, side);
      const sure = v1.length();
      nn.addScaledVector(v1, sure * 0.22);
      if (down > 0) nn.y -= down * (1 - v0.y * v0.y);
      nn.addScaledVector(v0, -nn.dot(v0)).normalize();
      inn.set([nn.x, nn.y, nn.z], i * 3);
    }
  }

  radius(d: number): number {
    const b = this.bulge > 0 ? 1 + this.bulge * Math.exp(-(((d - this.bulgeAt) / 1.3) ** 2)) : 1;
    return thick(d) * this.fat * b;
  }
}

/** How a free arm holds itself. */
export interface Pose {
  /** Leans in over her head (above 0) or out over the water (below 0). */
  lean: number;
  /** How far the tip rolls up (radians), and where along the arm that begins. */
  curl: number;
  start: number;
  /** How much it sways to the sides. */
  sway: number;
  len: number;
  /** The tip is wound (level) around something it holds: how far round, and how much of the arm that takes. */
  wind?: number;
  grip?: number;
}

/** An arm that waves about in the air. */
export class Curler extends Arm {
  readonly now: Pose;
  readonly want: Pose;
  /** Extra sideways swing (for waving). */
  swing = 0;
  /** The middle of the coil: what it holds goes there. */
  readonly hand = new THREE.Vector3();
  /** Its own time: it runs faster when she's lively (and never jumps, whatever her mood). */
  private clock = Math.random() * 20;

  constructor(
    readonly az: number,
    readonly home: Pose,
    readonly phase: number,
    fat = 1,
  ) {
    super();
    this.fat = fat;
    this.now = { ...home };
    this.want = { ...home };
    this.out.set(Math.sin(az), 0, Math.cos(az));
  }

  update(dt: number, lively: number): void {
    const { now, want, out } = this;
    const k = 1 - Math.exp(-dt * 3.2);
    for (const key of ['lean', 'curl', 'start', 'sway', 'len'] as const) now[key] += (want[key] - now[key]) * k;
    this.setLength(now.len);
    const f = this.phase;
    this.clock += dt * (0.55 + lively * 0.5);
    const t = this.clock;
    const curl = now.curl * (1 + 0.16 * Math.sin(t * 0.8 + f * 2.1));
    const lean = now.lean + Math.sin(t * 0.6 + f) * 0.1;
    const { line, from, len, inn, dir, hand } = this;
    const { wind = 0, grip = 0 } = this.home;
    side.crossVectors(out, UP);
    // it starts deep under her, runs outwards and turns up through the surface
    let x = out.x * 3.1;
    let y = -1.75;
    let z = out.z * 3.1;
    line.set([x, y, z], 0);
    for (let i = 1; i <= RINGS; i++) {
      const s0 = len - from[i - 1];
      const s1 = len - from[i];
      const u = (s0 + s1) / 2 / len;
      const roll = Math.max(0, (u - now.start) / (1 - now.start));
      const th = -0.1 + (Math.PI / 2 + lean + 0.1) * smooth(u, 0, 0.36) + Math.sin(t * 1.15 + f * 1.7 - u * 4.2) * 0.26 * smooth(u, 0.18, 0.7) - curl * Math.pow(roll, 1.7);
      const g = grip ? clamp((u - 1 + grip) / grip) : 0;
      const ps = (Math.sin(t * 0.85 + f * 2.9 - u * 3.1) * now.sway + this.swing * u * 1.4) * u * (1 - g) + wind * g;
      const hold = smooth(g, 0, 0.12);
      const c = Math.cos(th * (1 - hold) + 0.2 * hold);
      const sn = Math.sin(th * (1 - hold) + 0.2 * hold);
      const [cp, sp] = [Math.cos(ps), Math.sin(ps)];
      const d = s1 - s0;
      x += (c * (cp * out.x + sp * side.x)) * d;
      y += sn * d;
      z += (c * (cp * out.z + sp * side.z)) * d;
      // an upright arm can still lean sideways
      x += side.x * sp * 0.55 * d * (1 - g);
      z += side.z * sp * 0.55 * d * (1 - g);
      line.set([x, y, z], i * 3);
    }
    this.frames(0);
    if (!grip) return;
    // the middle of the coil, and suckers that hold on to what's in it
    let n = 0;
    hand.set(0, 0, 0);
    for (let i = 0; i <= RINGS; i++) {
      if (from[i] > len * grip * 0.9 || from[i] < 0.2) continue;
      hand.add(v1.fromArray(line, i * 3));
      n++;
    }
    hand.divideScalar(Math.max(1, n));
    for (let i = 0; i <= RINGS; i++) {
      const g = smooth(1 - from[i] / len, 1 - grip * 1.15, 1 - grip * 0.8);
      if (g <= 0) continue;
      v0.fromArray(dir, i * 3);
      v1.copy(hand).sub(v2.fromArray(line, i * 3)).normalize();
      nn.fromArray(inn, i * 3).lerp(v1, g);
      nn.addScaledVector(v0, -nn.dot(v0)).normalize();
      inn.set([nn.x, nn.y, nn.z], i * 3);
    }
  }
}

export const POINTS = 7;
const SAMPLES = 96;
export type Line = THREE.Vector3[];
export const newLine = (): Line => Array.from({ length: POINTS }, () => new THREE.Vector3());

/** An arm that reaches for things: a line through seven points. */
export class Reacher extends Arm {
  readonly at = newLine();
  readonly rest = newLine();
  private readonly curve = new THREE.CatmullRomCurve3(this.at, false, 'centripetal');
  private readonly way = new Float32Array((SAMPLES + 1) * 3);
  private readonly sum = new Float32Array(SAMPLES + 1);

  constructor(readonly s: number) {
    super();
    this.fat = 1.22;
  }

  update(): void {
    const { way, sum, line, from } = this;
    for (let k = 0; k <= SAMPLES; k++) {
      this.curve.getPoint(k / SAMPLES, v0);
      way.set([v0.x, v0.y, v0.z], k * 3);
      sum[k] = k ? sum[k - 1] + Math.hypot(way[k * 3] - way[k * 3 - 3], way[k * 3 + 1] - way[k * 3 - 2], way[k * 3 + 2] - way[k * 3 - 1]) : 0;
    }
    const L = sum[SAMPLES];
    this.setLength(L);
    let k = 0;
    for (let i = 0; i <= RINGS; i++) {
      const s = clamp(L - from[i], 0, L);
      while (k < SAMPLES - 1 && sum[k + 1] < s) k++;
      const f = clamp((s - sum[k]) / Math.max(1e-6, sum[k + 1] - sum[k]));
      for (let x = 0; x < 3; x++) line[i * 3 + x] = mix(way[k * 3 + x], way[k * 3 + 3 + x], f);
    }
    this.frames(0.04);
  }
}

/**
 * What throws the arms' shadow is a little slimmer than the arms: otherwise the
 * edge of their own shadow lies like a comb along them where the sun only grazes.
 */
const slim = new THREE.MeshDepthMaterial();
slim.onBeforeCompile = (s) => {
  s.vertexShader = s.vertexShader
    .replace('void main() {', 'attribute vec4 rest;\nvoid main() {')
    .replace('#include <begin_vertex>', '#include <begin_vertex>\ntransformed -= normal * 0.2 * (1.0 - smoothstep(10.0, 14.8, rest.y));');
};
slim.customProgramCacheKey = () => 'slim arms';

/** One skin around all the arms, and their suckers: two meshes, rebuilt every frame. */
export class ArmSkin {
  readonly mesh: THREE.Mesh;
  readonly cups: THREE.InstancedMesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly nor: THREE.BufferAttribute;
  /** Suckers: how far from the tip each pair sits. */
  private readonly pairs: number[] = [];

  constructor(
    private readonly arms: Arm[],
    material: THREE.Material,
    /** Round suckers with a rim (behind a court), or simple ones (far from the road of a race). */
    fine: boolean,
  ) {
    const per = (RINGS + 1) * (SIDES + 1);
    const n = per * arms.length;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(n * 3);
    const rest = new Float32Array(n * 4);
    const idx: number[] = [];
    const c = new THREE.Color();
    const plum = new THREE.Color(PLUM);
    const belly = new THREE.Color(BELLY);
    const coral = new THREE.Color(CORAL);
    arms.forEach((_, k) => {
      for (let i = 0; i <= RINGS; i++) {
        const t = i / RINGS;
        for (let j = 0; j <= SIDES; j++) {
          const q = k * per + i * (SIDES + 1) + j;
          const a = (j / SIDES) * Math.PI * 2;
          // pale where the suckers sit, plum along the back
          const inside = Math.cos(a);
          c.copy(coral).lerp(plum, smooth(-inside, 0.1, 1) * 0.72 * (1 - t * 0.35));
          c.lerp(belly, smooth(inside, 0.3, 0.78) * 0.9);
          col.set([c.r, c.g, c.b], q * 3);
          const r = 1.05 - t * 0.7;
          rest.set([Math.cos(a) * r + k * 17.3, (1 - Math.pow(1 - t, 1.22)) * 15, Math.sin(a) * r, smooth(-inside, -0.25, 0.35) * (1 - smooth(t, 0.75, 0.95))], q * 4);
          if (i < RINGS && j < SIDES) idx.push(q, q + 1, q + SIDES + 1, q + 1, q + SIDES + 2, q + SIDES + 1);
        }
      }
    });
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('rest', new THREE.BufferAttribute(rest, 4));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;
    this.mesh.customDepthMaterial = slim;
    material.shadowSide = THREE.FrontSide;

    for (let d = 0.5; d < 24 && this.pairs.length < 34; d += thick(d) * 0.86) this.pairs.push(d);
    const cup = fine ? turned([[0.92, -0.2], [1.05, 0.2], [0.94, 0.44], [0.76, 0.48], [0.56, 0.3], [0.0, 0.1]], 12) : turned([[1.0, -0.1], [0.96, 0.44], [0.6, 0.36], [0.0, 0.1]], 8);
    const p = cup.attributes.position;
    const cc = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i));
      c.set('#8e1f4c').lerp(new THREE.Color('#ffd8bd'), smooth(r, 0.4, 0.62));
      cc.set([c.r, c.g, c.b], i * 3);
    }
    cup.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    const cm = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34 }), { rim: '#ffb08a', rimK: 0.1, wrap: 0.05 });
    this.cups = new THREE.InstancedMesh(cup, cm, arms.length * this.pairs.length * 2);
    this.cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cups.frustumCulled = false;
    this.cups.userData.noCast = true;
  }

  update(): void {
    const { arms, pairs, cups } = this;
    const pos = this.pos.array as Float32Array;
    const nor = this.nor.array as Float32Array;
    let q = 0;
    let cup = 0;
    for (const arm of arms) {
      const { line, dir, inn, from } = arm;
      for (let i = 0; i <= RINGS; i++) {
        const d = from[i];
        const r = arm.radius(d);
        const slope = clamp((arm.radius(d + 0.02) - arm.radius(Math.max(0, d - 0.02))) / (d < 0.02 ? 0.02 + d : 0.04), -6, 6);
        // pressed flat where it lies on the ground
        const f = arm.flat * Math.exp(-((d / 7) ** 2));
        const [ka, kb] = [1 - 0.3 * f, 1 + 0.3 * f];
        const o = i * 3;
        nn.set(inn[o], inn[o + 1], inn[o + 2]);
        v0.set(dir[o], dir[o + 1], dir[o + 2]);
        bb.crossVectors(v0, nn);
        for (let j = 0; j <= SIDES; j++, q++) {
          const a = (j / SIDES) * Math.PI * 2;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          // a little flatter on the side with the suckers
          const x = ca * r * ka * (ca > 0 ? 0.88 : 1);
          const y = sa * r * kb;
          pos[q * 3] = line[o] + nn.x * x + bb.x * y;
          pos[q * 3 + 1] = line[o + 1] + nn.y * x + bb.y * y;
          pos[q * 3 + 2] = line[o + 2] + nn.z * x + bb.z * y;
          v1.set(0, 0, 0).addScaledVector(nn, ca / ka).addScaledVector(bb, sa / kb).normalize().addScaledVector(v0, slope).normalize();
          nor[q * 3] = v1.x;
          nor[q * 3 + 1] = v1.y;
          nor[q * 3 + 2] = v1.z;
        }
      }
      for (const d of pairs) {
        const hidden = d > arm.len - 1.5;
        const at = arm.ringAt(d);
        const i = Math.min(RINGS - 1, Math.floor(at));
        const k = at - i;
        const f = arm.flat * Math.exp(-((d / 7) ** 2));
        const r = arm.radius(d);
        for (const s of [-1, 1]) {
          if (hidden) {
            cups.setMatrixAt(cup++, GONE);
            continue;
          }
          const o = i * 3;
          nn.set(mix(inn[o], inn[o + 3], k), mix(inn[o + 1], inn[o + 4], k), mix(inn[o + 2], inn[o + 5], k)).normalize();
          v0.set(mix(dir[o], dir[o + 3], k), mix(dir[o + 1], dir[o + 4], k), mix(dir[o + 2], dir[o + 5], k)).normalize();
          bb.crossVectors(v0, nn);
          const a = 0.52 * s;
          v1.set(0, 0, 0).addScaledVector(nn, Math.cos(a)).addScaledVector(bb, Math.sin(a));
          v2.crossVectors(v0, v1);
          const size = r * 0.4;
          m4.set(
            v0.x * size, v1.x * size, v2.x * size, mix(line[o], line[o + 3], k) + (nn.x * Math.cos(a) * 0.88 * (1 - 0.3 * f) + bb.x * Math.sin(a) * (1 + 0.3 * f)) * r,
            v0.y * size, v1.y * size, v2.y * size, mix(line[o + 1], line[o + 4], k) + (nn.y * Math.cos(a) * 0.88 * (1 - 0.3 * f) + bb.y * Math.sin(a) * (1 + 0.3 * f)) * r,
            v0.z * size, v1.z * size, v2.z * size, mix(line[o + 2], line[o + 5], k) + (nn.z * Math.cos(a) * 0.88 * (1 - 0.3 * f) + bb.z * Math.sin(a) * (1 + 0.3 * f)) * r,
            0, 0, 0, 1,
          );
          cups.setMatrixAt(cup++, m4);
        }
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
    cups.instanceMatrix.needsUpdate = true;
  }
}
