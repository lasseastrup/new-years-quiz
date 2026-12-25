import * as THREE from 'three';
import type { SfxName } from '../../engine/audio.ts';
import type { Kurt3D, KurtPose } from '../../engine/kurt3d.ts';
import { ease } from '../../engine/util.ts';
import { ball, cyl, turned } from '../../figures/shapes.ts';
import { BIG } from './crew.ts';
import type { Runner } from './field.ts';
import type { Kedezilla } from './kedezilla.ts';
import { VIVID } from './scales.ts';
import { slideAtlas, SLIDE_COLS, SLIDE_COUNT } from './slides.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Part 3 of the fight: Kurt is as tall as a house, and the family sit on him
//  and steer: one has his shield (the lid of a very large pot), one his boxing
//  glove on an arm that stretches, one his rocket and one his laser.
//
//  Here is what it looks like. When somebody has to press, and how well they
//  did it, is decided in boss.ts.
// ─────────────────────────────────────────────────────────────────────────────

export type Part = 'shield' | 'fist' | 'rocket' | 'laser';
export const PARTS: Part[] = ['shield', 'fist', 'rocket', 'laser'];
/** … or all four at the same time. */
export type Move = Part | 'all';
/** The way he stands when he isn't in the middle of a blow. */
export type Stance = 'calm' | 'brave' | 'grow' | 'guard' | 'cheer';

/** How many times bigger than usual he is. */
export const HUGE = 11;
export const HOME = new THREE.Vector3(-21, 0.6, -14);
export const HOME_TURN = 0.92;
/** How big the family is up there (of Kurt). */
const RIDER = 0.27;
/** Where the monster stands now. */
export const RING = new THREE.Vector3(23, 0, -15);
export const RING_TURN = -0.9;

const { clamp, damp, lerp, smoothstep } = THREE.MathUtils;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const v = V(0, 0, 0);
const v2 = V(0, 0, 0);
const v3 = V(0, 0, 0);
const v4 = V(0, 0, 0);
const v5 = V(0, 0, 0);
const q = new THREE.Quaternion();
/** The rack on his back, seen from his body. */
const RACK: [number, number, number] = [-0.2, 0.2, -0.86];
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const RAINBOW = ['#ff2f55', '#ff8a00', '#ffd23f', '#17c964', '#1f7bff', '#a45bff', '#ff3d9a'];

export interface GiantFx {
  sound(name: SfxName, o?: { vol?: number; pitch?: number; delay?: number }): void;
  shake(k: number): void;
  hitStop(s: number): void;
  /** Coloured bits, light and smoke at a point. */
  bits(at: THREE.Vector3, n: number, speed: number, colors: string[], size?: number): void;
  sparks(at: THREE.Vector3, n: number, speed: number, colors: string[], size?: number): void;
  puff(at: THREE.Vector3, n: number, spread: number, size: number): void;
  /** The blow has landed (0–3 = how well it was done). */
  hit(move: Move, at: THREE.Vector3, quality: number): void;
  /** The shield was there. */
  blocked(at: THREE.Vector3): void;
  /** It hit Kurt instead. */
  hurt(at: THREE.Vector3): void;
  /** The camera jumps closer. */
  zoom(k: number): void;
  /** Somebody has landed where they sit. */
  seated(r: Runner): void;
}

/** A thick beam of light between two points. */
class Ray {
  readonly mesh: THREE.Mesh<THREE.CylinderGeometry, THREE.ShaderMaterial>;
  private u = { uTime: { value: 0 }, uK: { value: 0 }, uLong: { value: 1 } };
  constructor(rainbow: boolean) {
    const g = new THREE.CylinderGeometry(1, 1, 1, 20, 1, true).translate(0, 0.5, 0).rotateX(Math.PI / 2);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.OneFactor,
        blendDstAlpha: THREE.OneFactor,
        vertexShader: /* glsl */ `
          varying float vZ; varying vec3 vN; varying vec3 vE; varying vec3 vA;
          void main() {
            vZ = position.z;
            vA = normalize((modelViewMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz);
            vec4 p = modelViewMatrix * vec4(position, 1.0);
            vN = normalize(normalMatrix * vec3(position.xy, 0.0));
            vE = normalize(-p.xyz);
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uTime, uK, uLong; varying float vZ; varying vec3 vN; varying vec3 vE; varying vec3 vA;
          void main() {
            // bright in the middle, soft at the edges, and it rushes along
            float mid = abs(dot(normalize(vN), normalize(vE)));
            float z = vZ * uLong;
            float rush = 0.75 + 0.22 * sin(z * 1.3 - uTime * 17.0) + 0.2 * sin(z * 0.37 - uTime * 8.0);
${
            rainbow
              ? /* glsl */ `
            // a real rainbow: red along the top, violet along the bottom
            float side = dot(cross(normalize(vN), normalize(vE)), normalize(vA)) + 0.07 * sin(z * 0.5 - uTime * 10.0);
            float hue = clamp(side * 0.46 + 0.5, 0.0, 1.0) * 0.82;
            vec3 c = clamp(abs(mod(hue * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
            float a = smoothstep(0.02, 0.5, mid) * uK;
            gl_FragColor = vec4(c * c * a * (0.3 + 0.2 * rush), min(1.0, a * 1.6) * ${VIVID}.0);`
              : /* glsl */ `
            float a = pow(mid, 1.6) * rush * uK;
            float core = pow(mid, 7.0) * uK;
            gl_FragColor = vec4(vec3(0.62, 0.66, 0.72) * a * 1.5 + vec3(1.0) * core * 1.9, 0.0);`
          }
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 7;
    this.mesh.userData.noShadow = true;
    this.mesh.visible = false;
  }
  set(a: THREE.Vector3, b: THREE.Vector3, radius: number, k: number, dt: number): void {
    this.mesh.visible = k > 0.01;
    this.mesh.position.copy(a);
    this.mesh.lookAt(b);
    const d = Math.max(0.1, a.distanceTo(b));
    this.mesh.scale.set(radius, radius, d);
    this.u.uLong.value = d;
    this.u.uK.value = k;
    this.u.uTime.value += dt;
  }
  off(): void {
    this.mesh.visible = false;
  }
}

/** A giant slide on its way through the air. */
interface Card {
  mesh: THREE.Mesh;
  from: THREE.Vector3;
  bend: THREE.Vector3;
  t: number;
  secs: number;
  spin: THREE.Vector3;
}

/** Somebody on the way to their place on him (or down again: `part` is null). */
interface Rider {
  r: Runner;
  part: Part | null;
  from: THREE.Vector3;
  size: number;
  to: THREE.Vector3;
  t: number;
  secs: number;
}

export class Giant {
  readonly root = new THREE.Group();
  /** 0 = Kurt as he always is, 1 = as big as he gets. */
  size = 0;
  /** Where he stands, and which way he's turned. */
  readonly base = HOME.clone();
  turn = HOME_TURN;
  stance: Stance = 'calm';
  /** He and the monster are in the ring. */
  fighting = false;
  /** Who steers what. */
  readonly crewOf: Partial<Record<Part, Runner>> = {};
  /** How sure of themselves they are (0–1): the glove grows, and the lid. */
  power = 0;
  /** The monster comes closer to see what's wrong with him (0–1). */
  nosy = 0;
  /** The last beam: null, or how far it has been pushed towards the monster (0–1). */
  clash: number | null = null;
  /** He gets ready for something: how far along (0–1). */
  readonly ready: Record<Part, number> = { shield: 0, fist: 0, rocket: 0, laser: 0 };
  private readonly lead: Record<Part, [left: number, of: number]> = { shield: [-1, 1], fist: [-1, 1], rocket: [-1, 1], laser: [-1, 1] };

  private pose: KurtPose = { armL: [0.35, 0, 1], armR: [0.35, 0, 1], lean: 0, roll: 0, turn: 0, nod: 0 };
  private riders: Rider[] = [];
  private glove = new THREE.Group();
  private lid = new THREE.Group();
  private rack = new THREE.Group();
  private lidRim: THREE.MeshStandardMaterial;
  private laser = new Ray(true);
  private theirs = new Ray(false);
  private ours = new Ray(true);
  private meet: THREE.Mesh<THREE.IcosahedronGeometry, THREE.ShaderMaterial>;
  private cards: Card[] = [];
  private spare: THREE.Mesh[] = [];
  /** What he's doing right now, and for how long he's been doing it. */
  private act: { move: Move; t: number; quality: number; done: boolean; n: number } | null = null;
  private blow: { t: number; kind: 'cards' | 'lunge' } | null = null;
  private hurtT = 0;
  private blockT = 0;
  private off = V(0, 0, 0);
  private sweep = 0;
  private clashK = 0;
  private hues = RAINBOW.map((c) => new THREE.Color(c));
  private lunge = 0;
  private knock = 0;
  private wobble = 0;
  private pokeT = 0;
  private t = 0;

  constructor(
    private kurt: Kurt3D,
    private kede: Kedezilla,
    /** The one lamp that's already there (another one would mean new shaders). */
    private lamp: THREE.PointLight,
    private fx: GiantFx,
  ) {
    const shiny = (color: string, o: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.12, ...o });

    // ── a boxing glove, on the arm nearest the audience ──
    const red = shiny('#e8152f');
    const white = shiny('#fff6ea', { roughness: 0.6, clearcoat: 0.3 });
    const fist = new THREE.Mesh(ball(0.47, 32, 24), red);
    fist.scale.set(1.02, 1.12, 0.96);
    fist.position.y = -0.34;
    const top = new THREE.Mesh(ball(0.36, 28, 20), red);
    top.scale.set(1.12, 0.9, 1.1);
    top.position.set(0, -0.58, 0.1);
    const thumb = new THREE.Mesh(ball(0.19, 20, 14), red);
    thumb.scale.set(0.9, 1.5, 0.95);
    thumb.position.set(0.42, -0.36, 0.16);
    thumb.rotation.z = 0.3;
    const cuff = new THREE.Mesh(cyl(0.33, 0.37, 0.34, 28), white);
    cuff.position.y = 0.1;
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.345, 0.045, 10, 32).rotateX(Math.PI / 2), red);
    band.position.y = 0.2;
    this.glove.add(fist, top, thumb, cuff, band);

    // ── the lid of a very large pot, on the arm nearest the monster ──
    const steel = new THREE.MeshStandardMaterial({ color: '#dfe6f2', roughness: 0.24, metalness: 0.75, side: THREE.DoubleSide });
    const dome = new THREE.Mesh(turned([[0.98, 0], [0.96, 0.05], [0.8, 0.14], [0.5, 0.24], [0.2, 0.29], [0, 0.3]], 56), steel);
    this.lidRim = new THREE.MeshStandardMaterial({ color: '#ff3d5a', emissive: '#ff3d5a', emissiveIntensity: 0.25, roughness: 0.3 });
    const rim = new THREE.Mesh(new THREE.TorusGeometry(0.97, 0.075, 12, 64).rotateX(Math.PI / 2), this.lidRim);
    const inner = new THREE.Mesh(new THREE.TorusGeometry(0.55, 0.03, 8, 48).rotateX(Math.PI / 2), this.lidRim);
    inner.position.y = 0.225;
    const knob = new THREE.Mesh(cyl(0.09, 0.15, 0.16, 24), this.lidRim);
    knob.position.y = 0.36;
    this.lid.add(dome, rim, inner, knob);
    this.lid.position.set(0, -0.12, 0.05);
    this.lid.rotation.set(Math.PI, 0, 0);

    // ── a rack behind him for the one with the rocket ──
    const plate = new THREE.Mesh(new THREE.CylinderGeometry(0.34, 0.26, 0.09, 24), steel);
    const rail = new THREE.Mesh(new THREE.TorusGeometry(0.33, 0.035, 8, 32).rotateX(Math.PI / 2), this.lidRim);
    rail.position.y = 0.05;
    const strut = new THREE.Mesh(new THREE.CapsuleGeometry(0.05, 0.4, 4, 10).rotateX(Math.PI / 2 - 0.35), steel);
    strut.position.set(0, 0.03, 0.32);
    this.rack.add(plate, rail, strut);
    this.rack.position.set(...RACK);

    this.kit(0);
    kurt.handL.add(this.glove);
    kurt.handR.add(this.lid);
    kurt.body.add(this.rack);
    for (const o of [this.glove, this.lid, this.rack]) o.traverse((m) => void (m.castShadow = m.receiveShadow = true));

    // ── two beams that meet ──
    this.meet = new THREE.Mesh(
      new THREE.IcosahedronGeometry(1, 4),
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 } },
        vertexShader: 'varying vec3 vN; varying vec3 vE; void main() { vec4 p = modelViewMatrix * vec4(position, 1.0); vN = normalize(normalMatrix * normal); vE = normalize(-p.xyz); gl_Position = projectionMatrix * p; }',
        fragmentShader: `uniform float uTime; varying vec3 vN; varying vec3 vE; void main() { float m = abs(dot(normalize(vN), normalize(vE))); vec3 c = 0.5 + 0.5 * cos(6.2832 * (m * 0.7 + uTime * 1.7 + vec3(0.0, 0.33, 0.67))); gl_FragColor = vec4(mix(c * 2.0, vec3(3.4), smoothstep(0.35, 0.9, m)), ${VIVID}.0); }`,
      }),
    );
    this.meet.userData.noShadow = true;
    this.meet.visible = false;
    this.root.add(this.laser.mesh, this.theirs.mesh, this.ours.mesh, this.meet);

    // ── giant slides to throw ──
    const atlas = slideAtlas();
    for (let i = 0; i < 6; i++) {
      const g = new THREE.PlaneGeometry(9.6, 5.4, 6, 1);
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const n = (i * 5 + 1) % SLIDE_COUNT;
      for (let k = 0; k < uv.count; k++) uv.setXY(k, ((n % SLIDE_COLS) + uv.getX(k)) / SLIDE_COLS, 1 - (Math.floor(n / SLIDE_COLS) + 1 - uv.getY(k)) / SLIDE_COLS);
      const m = new THREE.Mesh(g, new THREE.MeshStandardMaterial({ map: atlas, emissiveMap: atlas, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.7, side: THREE.DoubleSide }));
      m.visible = false;
      m.castShadow = true;
      this.spare.push(m);
      this.root.add(m);
    }
  }

  /** The glove, the lid and the rack: 0 = not there. */
  private kit(k: number): void {
    const s = Math.max(0.001, k);
    this.glove.scale.setScalar(s);
    this.lid.scale.setScalar(s);
    this.rack.scale.setScalar(s);
  }

  /** From now on he does what's said here. */
  start(): void {
    this.kurt.puppet(this.pose);
  }
  /** At once, without gliding there. */
  snap(): void {
    this.off.set(0, 0, 0);
    this.kurt.root.position.copy(this.base);
    this.kurt.root.rotation.set(0, this.turn, 0);
  }
  /** Hand Kurt back as he was. */
  dispose(): void {
    this.glove.removeFromParent();
    this.lid.removeFromParent();
    this.rack.removeFromParent();
    this.root.removeFromParent();
    this.kurt.puppet(null);
  }

  // ═════════════════════════════ the family ═════════════════════════════

  /** Somebody jumps to a place on him. */
  take(part: Part, r: Runner, secs = 0.95): void {
    this.riders = this.riders.filter((x) => x.r !== r);
    this.riders.push({ r, part, from: r.pos.clone(), size: r.p.fig.root.scale.x, to: V(0, 0, 0), t: 0, secs });
    this.crewOf[part] = r;
    r.p.fig.ring.visible = false;
    r.p.fig.play(null);
  }
  /** Everybody down again. */
  drop(r: Runner, to: THREE.Vector3, secs = 1): void {
    const x = this.riders.find((q) => q.r === r);
    if (!x) return;
    Object.assign(x, { part: null, from: r.pos.clone(), size: r.p.fig.root.scale.x, to: to.clone(), t: 0, secs });
  }
  rides(r: Runner): boolean {
    return this.riders.some((x) => x.r === r);
  }

  /** Where they sit, in the world. */
  private seat(part: Part, out: THREE.Vector3): THREE.Vector3 {
    const k = this.kurt;
    const big = k.root.scale.x;
    if (part === 'laser') return k.head.localToWorld(out.set(-0.3, 0.77, 0.1));
    if (part === 'rocket') return k.body.localToWorld(out.set(RACK[0], RACK[1] + 0.05, RACK[2]));
    if (part === 'fist') {
      k.handL.localToWorld(out.set(0, -0.36, 0));
      out.y += 0.48 * this.glove.scale.x * big;
      return out;
    }
    // on the upper edge of the lid
    k.handR.localToWorld(out.set(0, -0.12, 0.05));
    k.handR.getWorldQuaternion(q);
    const n = v4.set(0, -1, 0).applyQuaternion(q);
    const up = v5.set(0, 1, 0).addScaledVector(n, -n.y);
    if (up.lengthSq() > 0.001) out.addScaledVector(up.normalize(), 0.99 * this.lid.scale.x * big);
    return out;
  }

  private ride(dt: number): void {
    const big = this.kurt.root.scale.x;
    const a = this.act;
    for (const x of this.riders) {
      const f = x.r.p.fig;
      const was = x.t;
      x.t = Math.min(1, x.t + dt / x.secs);
      const at = x.part ? this.seat(x.part, v) : v.copy(x.to);
      const size = x.part ? RIDER * big : BIG;
      if (x.t < 1) {
        const e = x.t;
        const pos = x.r.pos;
        pos.lerpVectors(x.from, at, e * e * (3 - 2 * e));
        pos.y = lerp(x.from.y, at.y, x.part ? ease.outQuad(e) : e * e) + Math.sin(e * Math.PI) * (x.part ? 9 : 6);
        f.root.position.copy(pos);
        f.root.scale.setScalar(lerp(x.size, size, e));
        f.root.rotation.set(-e * Math.PI * 2, damp(f.root.rotation.y, this.turn, 6, dt), 0);
        f.pose({ a0: [-2.7, 0.7], a1: [-2.7, 0.7], l0: [-0.6, 0.3], l1: [0.5, 0.3] }, 0.4);
        continue;
      }
      x.r.pos.copy(at);
      f.root.position.copy(at);
      f.root.scale.setScalar(size);
      f.root.rotation.set(0, x.part ? this.kurt.root.rotation.y : f.root.rotation.y, 0);
      if (was < 1) {
        x.r.land = 0.22;
        this.fx.seated(x.r);
      }
      if (f.playing || !x.part) continue;
      const w = this.t * 9 + x.r.p.index;
      const flies = a && (a.move === 'rocket' || a.move === 'all') && a.t < 1.1;
      const busy = a?.move === x.part || (x.part === 'shield' && this.blockT > 0);
      if (this.stance === 'cheer') f.pose({ a0: [-2.8, 0.3 + Math.sin(w) * 0.3], a1: [-2.8, 0.3 - Math.sin(w) * 0.3], l0: [0, 0.15], l1: [0, 0.15], y: Math.abs(Math.sin(w * 0.6)) * 0.35 }, 0.3);
      else if (flies) f.pose({ a0: [-2.9, 0.5], a1: [-2.9, 0.5], l0: [0.5, 0.2], l1: [0.3, 0.2], rx: 0.25 }, 0.4);
      else if (busy) f.pose({ a0: [-1.7, 0.2], a1: [-1.7, 0.2], l0: [0.5, 0.2], l1: [-0.4, 0.2], rx: 0.3 }, 0.45);
      else if (this.clash !== null) f.pose({ a0: [-1.5 + Math.sin(w * 3) * 0.35, 0.2], a1: [-1.5 - Math.sin(w * 3) * 0.35, 0.2], l0: [0.4, 0.25], l1: [-0.4, 0.25], rx: 0.25 }, 0.5);
      else if (this.ready[x.part] > 0) f.pose({ a0: [-0.9 - this.ready[x.part] * 1.5, 0.25], a1: [-0.9 - this.ready[x.part] * 1.5, 0.25], l0: [0.3, 0.2], l1: [-0.3, 0.2], y: -0.12 }, 0.3);
      else f.pose({ a0: [-0.7 + Math.sin(w) * 0.14, 0.4], a1: [-0.7 - Math.sin(w) * 0.14, 0.4], l0: [0, 0.2], l1: [0, 0.2], ry: Math.sin(this.t * 1.3 + x.r.p.index) * 0.3, y: Math.abs(Math.sin(w * 0.35)) * 0.08 }, 0.2);
    }
    this.riders = this.riders.filter((x) => x.part || x.t < 1);
  }

  /** Where the sign for a part hangs (in the world). */
  anchor(p: Part, out: THREE.Vector3): THREE.Vector3 {
    if (p === 'fist') return this.kurt.handL.localToWorld(out.set(0, -0.4, 0));
    if (p === 'shield') return this.kurt.handR.localToWorld(out.set(0, -0.2, 0));
    if (p === 'rocket') return this.kurt.body.localToWorld(out.set(RACK[0], 0, RACK[2]));
    return this.kurt.antenna(out);
  }
  /** The middle of Kurt. */
  middle(out: THREE.Vector3): THREE.Vector3 {
    return this.kurt.body.localToWorld(out.set(0, 1.3, 0));
  }

  // ═════════════════════════════ what they do ═════════════════════════════

  /** It's nearly time for this one. */
  prepare(part: Part, secs: number): void {
    this.lead[part] = [secs, secs];
  }
  /** Somebody pressed: do it (0 = they didn't). */
  go(move: Move, quality: number): void {
    const s = this.fx.sound;
    for (const p of PARTS) if (move === 'all' || p === move) this.lead[p] = [-1, 1];
    if (move === 'shield') {
      this.blockT = quality ? 0.95 : 0;
      if (quality) s('whoosh', { vol: 0.5, pitch: 1.4 });
      return;
    }
    if (!quality) return;
    this.act = { move, t: 0, quality, done: false, n: 0 };
    if (move === 'fist') s('whoosh', { vol: 1, pitch: 0.7 });
    if (move === 'laser' || move === 'all') s('zap', { vol: 1, pitch: 0.7 });
    if (move === 'rocket' || move === 'all') {
      s('launch', { vol: 1, pitch: 0.8 });
      this.fx.puff(v.copy(this.base).setY(1), 60, 14, 5);
    }
  }
  /** Is somebody in the middle of something? */
  get busy(): boolean {
    return this.act !== null || this.blow !== null;
  }

  /** The monster attacks: it arrives after `secs`. */
  threaten(secs: number, kind: 'cards' | 'lunge'): void {
    this.blow = { t: secs, kind };
    if (kind === 'lunge') return;
    this.fx.sound('growl', { vol: 0.5, pitch: 0.6 });
    const to = this.middle(V(0, 0, 0));
    for (let i = 0; i < 3; i++) {
      const mesh = this.spare.pop();
      if (!mesh) return;
      const from = this.kede.mouth(V(0, 0, 0));
      this.cards.push({ mesh, from, bend: V((from.x + to.x) / 2, 40 + i * 7, lerp(from.z, to.z, 0.5) + (i - 1) * 16), t: -i * 0.07, secs: secs + 0.07, spin: V(rand(3, 6), rand(2, 5), rand(-4, 4)) });
    }
  }
  /** It prods him with a claw. He's stiff as a statue. */
  poke(): void {
    this.pokeT = 0.7;
  }

  private landed(): void {
    const kind = this.blow!.kind;
    this.blow = null;
    const at = this.anchor('shield', V(0, 0, 0));
    if (this.blockT > 0) {
      this.fx.sound('gong', { vol: 0.9, pitch: 1.5 });
      this.fx.sound('shatter', { vol: 0.8 });
      this.fx.shake(0.7);
      this.fx.hitStop(0.07);
      this.fx.bits(at, 90, 30, RAINBOW, 0.9);
      this.fx.sparks(at, 60, 34, ['#ffffff', '#ffe14d'], 2.2);
      if (kind === 'lunge') {
        this.kede.shove(1);
        this.knock = 0.6;
      }
      this.fx.blocked(at);
      return;
    }
    this.middle(at);
    this.hurtT = 1;
    this.fx.sound('slap', { vol: 1.2, pitch: 0.6 });
    this.fx.sound('bump', { vol: 1 });
    this.fx.shake(1.1);
    this.fx.bits(at, 50, 22, ['#d8d8d8', '#9a9a9a', '#ffffff'], 0.8);
    this.fx.hurt(at);
  }

  update(dt: number): void {
    this.t += dt;
    const k = this.kurt;
    const p = this.pose;
    if (!k.pose) return;
    const big = lerp(1, HUGE, this.size);
    this.hurtT = Math.max(0, this.hurtT - dt * 1.5);
    this.blockT = Math.max(0, this.blockT - dt);
    this.wobble = Math.max(0, this.wobble - dt * 0.55);
    for (const q of PARTS) {
      const l = this.lead[q];
      l[0] -= dt;
      this.ready[q] = l[0] > -0.7 && l[1] > 0 ? clamp(1 - l[0] / l[1], 0, 1) : damp(this.ready[q], 0, 9, dt);
    }
    k.root.scale.setScalar(big);
    const pop = this.stance === 'guard' || this.stance === 'cheer' ? clamp(this.size * 1.5 - 0.5, 0, 1) : 0;
    const more = 1 + this.power * 0.45;
    const guard = this.blockT > 0 ? 1.4 : 0.86 + this.ready.shield * 0.24;
    this.kitK = damp(this.kitK, pop, 9, dt);
    this.glove.scale.setScalar(Math.max(0.001, this.kitK * more));
    this.rack.scale.setScalar(Math.max(0.001, this.kitK));
    this.lid.scale.setScalar(Math.max(0.001, damp(this.lid.scale.x, this.kitK * guard * more, 16, dt)));
    this.lidRim.emissiveIntensity = damp(this.lidRim.emissiveIntensity, this.blockT > 0 ? 3 : 0.25 + this.ready.shield * 1.2, 14, dt);

    // ── the way he stands ──
    const sway = Math.sin(this.t * 2.1);
    let turn = this.turn;
    const off = v3.set(0, 0, 0);
    p.lean = 0;
    p.roll = p.nod = p.turn = 0;
    k.poseSpeed = 12;
    k.thrust = 1;
    k.charge = 0;
    if (this.stance === 'calm') {
      p.armL = [0.35 + sway * 0.05, 0, 1];
      p.armR = [0.35 - sway * 0.05, 0, 1];
    } else if (this.stance === 'brave') {
      p.armL = [1.35, 0.2, 1.1];
      p.armR = [1.35, 0.2, 1.1];
      p.lean = 0.12;
    } else if (this.stance === 'grow') {
      p.armL = [0.95 + sway * 0.1, 0.5, 1];
      p.armR = [0.95 - sway * 0.1, 0.5, 1];
      p.roll = Math.sin(this.t * 21) * 0.03;
      p.nod = -0.12;
      k.thrust = 1.5;
    } else if (this.stance === 'cheer') {
      p.armL = [2.5 + Math.sin(this.t * 8) * 0.25, 0.2, 1.1];
      p.armR = [2.5 - Math.sin(this.t * 8) * 0.25, 0.2, 1.1];
      off.y = Math.abs(Math.sin(this.t * 5)) * 0.12 * big;
    } else {
      p.lean = 0.06 - this.hurtT * 0.5;
      p.roll = this.hurtT * 0.22 * Math.sin(this.t * 24);
      const block = Math.max(this.ready.shield * 0.6, this.blockT > 0 ? 1 : 0);
      p.armR = [lerp(0.5, 0.12, block), lerp(1.15, 1.6, block) + sway * 0.04, 1 + block * 0.3];
      const wind = ease.outCubic(this.ready.fist);
      p.armL = [lerp(0.55, 0.9, wind), lerp(1.3, -0.9, wind) - sway * 0.05, 1 - wind * 0.15];
      turn -= wind * 0.35;
      k.poseSpeed = 15;
      k.thrust = 1 + this.ready.rocket * (1.15 + 0.22 * Math.sin(this.t * 11));
      k.charge = this.ready.laser;
      off.y = -0.19 * this.ready.rocket * big;
      off.x = Math.sin(this.t * 26) * this.ready.rocket * 0.16;
    }
    const a = this.act;
    let hard = false;
    if (a) {
      a.t += dt;
      if (a.move === 'fist') turn = this.punch(a, off, turn);
      else if (a.move === 'laser') this.beam(a, dt);
      else if (a.move === 'rocket') hard = this.fly(a, off);
      else {
        hard = true;
        turn = this.ultra(a, off, turn, dt);
      }
    } else this.laser.off();
    if (this.clash !== null) {
      // everything he has
      p.armL = [0.9, 0.5 + sway * 0.05, 1.1];
      p.armR = [0.9, 0.5 - sway * 0.05, 1.1];
      p.lean = 0.2;
      off.x += Math.sin(this.t * 24) * 0.18 - 2 * (0.5 - this.clash);
      k.charge = 1.6;
    }
    this.off.lerp(off, hard || a?.move === 'fist' ? 1 : 1 - Math.exp(-dt * 20));
    k.root.position.copy(this.base).add(this.off);
    k.root.rotation.y = damp(k.root.rotation.y, turn, a?.move === 'fist' || a?.move === 'all' ? 40 : 9, dt);
    k.root.rotation.z = Math.sin(this.t * 7) * this.wobble * 0.22;
    this.toss(dt);
    if (this.fighting) this.fight(dt);
    this.ride(dt);
  }
  private kitK = 0;

  /** A straight one on an arm made of rubber. */
  private punch(a: NonNullable<Giant['act']>, off: THREE.Vector3, turn: number): number {
    const HIT = 0.13;
    const out = a.t < HIT ? ease.inQuad(a.t / HIT) : a.t < 0.32 ? 1 : 1 - smoothstep(a.t, 0.32, 0.85);
    const goal = this.kede.eye(V(0, 0, 0)).add(v2.set(-3, -2, 2));
    off.x += 9 * out;
    off.y += 3 * out;
    this.kurt.poseSpeed = 70;
    const [o, f, r] = this.kurt.reachFor(0, goal);
    this.pose.armL = [lerp(0.55, o, out), lerp(1.3, f, out), lerp(1, clamp(r - 0.5, 1, 4.6), out)];
    this.pose.lean = 0.06 + out * 0.12;
    if (a.t >= HIT && !a.done) {
      a.done = true;
      this.smack(goal, 'fist', a.quality);
      this.kede.to.twist = 0.55;
      this.kede.to.tilt = 0.5;
      this.kede.speed = 14;
      this.knock = 0.5;
    }
    if (a.t > 0.95) this.act = null;
    return turn + out * 0.5;
  }

  /** The laser paints a stripe from its knees to its nose. */
  private beam(a: NonNullable<Giant['act']>, dt: number): void {
    const T = 0.7;
    const k = clamp(a.t / T, 0, 1);
    this.kurt.charge = 1.5 * (1 - k * 0.6);
    this.stripe(a, k, 16);
    const at = this.kede.scales.where(this.sweep, v2);
    this.laser.set(this.kurt.antenna(v), at, 1.5 * Math.sin(Math.min(1, k * 1.15) * Math.PI) + 0.4, 1 - smoothstep(a.t, T, T + 0.15), dt);
    this.fx.shake(0.12);
    if (a.t >= T * 0.5 && !a.done) {
      a.done = true;
      this.fx.hit('laser', at, a.quality);
      this.kede.shove(0.7);
      this.kede.to.lean = -0.25;
      this.kede.speed = 9;
    }
    if (a.t > T + 0.2) {
      this.act = null;
      this.laser.off();
    }
  }
  private stripe(a: NonNullable<Giant['act']>, k: number, steps: number): void {
    const s = this.kede.scales;
    const n = Math.floor(k * steps);
    while (a.n <= n) {
      this.sweep = s.front(0.15 + (a.n / steps) * 0.85);
      s.where(this.sweep, v2);
      s.splash(v2, 3.3, this.hues[a.n % this.hues.length]);
      this.fx.sparks(v2, 5, 15, RAINBOW, 1.6);
      a.n++;
    }
  }

  /** Up, out of the picture – and down on its head. */
  private fly(a: NonNullable<Giant['act']>, off: THREE.Vector3): boolean {
    const [UP, HANG, DOWN, BACK] = [0.42, 0.72, 0.9, 1.75];
    const top = this.kede.eye(V(0, 0, 0));
    const dx = top.x + 2 - this.base.x;
    const dz = top.z - 5 - this.base.z;
    const head = 42;
    const k = this.kurt;
    this.pose.armL = [1.9, 0.3, 1];
    this.pose.armR = [1.9, 0.3, 1];
    if (a.t < UP) {
      const u = ease.inQuad(a.t / UP);
      off.set(dx * u * 0.4, 62 * u, dz * u * 0.4);
      k.thrust = 2.4;
    } else if (a.t < HANG) {
      const u = (a.t - UP) / (HANG - UP);
      off.set(dx * lerp(0.4, 1, u), 62, dz * lerp(0.4, 1, u));
    } else if (a.t < DOWN) {
      const u = (a.t - HANG) / (DOWN - HANG);
      off.set(dx, lerp(62, head, u * u), dz);
      this.pose.armL = [2.7, 0.2, 1];
      this.pose.armR = [2.7, 0.2, 1];
      if (!a.n) {
        a.n = 1;
        this.fx.sound('whistle', { vol: 0.5, pitch: 0.6 });
      }
    } else {
      if (!a.done) {
        a.done = true;
        this.kede.to.crouch = 7;
        this.kede.speed = 26;
        this.smack(V(top.x, top.y + 5, top.z + 4), 'rocket', a.quality);
        this.kede.scales.tear(top, 16, 20, 0.3);
      }
      const u = clamp((a.t - DOWN) / (BACK - DOWN), 0, 1);
      off.set(dx * (1 - u), lerp(head, 0, u * u) + Math.sin(u * Math.PI) * 17, dz * (1 - u));
      if (u > 0.25) {
        this.kede.to.crouch = 0;
        this.kede.speed = 7;
      }
      k.thrust = 1.3;
      if (a.t >= BACK) {
        this.act = null;
        this.fx.puff(v.copy(this.base).setY(1), 40, 12, 4);
        this.fx.sound('thud', { vol: 0.8, pitch: 0.6 });
        this.fx.shake(0.4);
      }
    }
    return true;
  }

  /** All four at once: laser on, glove first, straight through the air. */
  private ultra(a: NonNullable<Giant['act']>, off: THREE.Vector3, turn: number, dt: number): number {
    const [GO, HIT, STAY, BACK] = [0.4, 0.68, 0.86, 1.8];
    const k = this.kurt;
    const m = this.kede;
    const eye = m.eye(V(0, 0, 0));
    const [dx, dy, dz] = [eye.x - 15 - this.base.x, 9, eye.z - 1 - this.base.z];
    this.kurt.charge = 1.6;
    const at = v2.copy(eye).add(v4.set(-4, -2, 2));
    if (a.t < HIT) this.laser.set(k.antenna(v), eye, 2, clamp(a.t / 0.2, 0, 1), dt);
    else this.laser.off();
    if (a.t < GO) {
      const u = ease.outCubic(a.t / GO);
      off.set(-6 * u, 1.5 * u, 0);
      this.pose.armL = [0.9, -1, 0.9];
      this.pose.armR = [0.5, 1.5, 1];
      this.pose.lean = -0.25 * u;
      k.thrust = 1 + u * 1.6;
      this.stripe(a, u, 10);
      return turn + 0.35 * u;
    }
    k.poseSpeed = 60;
    if (a.t < STAY) {
      const u = clamp((a.t - GO) / (HIT - GO), 0, 1);
      off.set(lerp(-6, dx, u * u), lerp(1.5, dy, u), dz * u * u);
      const [o, f] = k.reachFor(0, at);
      this.pose.armL = [o, f, lerp(1, 1.9, u)];
      this.pose.armR = [0.4, 1.5, 1.1];
      this.pose.lean = 0.45 * u;
      k.thrust = 2.8;
      if (a.t >= HIT && !a.done) {
        a.done = true;
        m.to.crouch = 4;
        m.to.twist = 0.8;
        m.to.tilt = 0.6;
        m.to.lean = -0.45;
        m.speed = 20;
        this.knock = 1.5;
        this.smack(at, 'all', a.quality);
        m.scales.tear(m.heart(V(0, 0, 0)), 24, 30, 0.55);
        this.fx.sparks(at, 90, 60, RAINBOW, 3.4);
        this.fx.puff(v.copy(m.root.position).setY(1), 70, 18, 6);
      }
      return turn + 0.5;
    }
    const u = clamp((a.t - STAY) / (BACK - STAY), 0, 1);
    off.set(dx * (1 - u), dy * (1 - u) + Math.sin(u * Math.PI) * 13, dz * (1 - u));
    this.pose.turn = ease.inOutSine(u) * Math.PI * 2;
    this.pose.armL = [2.2, 0.2, 1];
    this.pose.armR = [2.2, 0.2, 1];
    if (a.t >= BACK) {
      this.act = null;
      this.pose.turn = 0;
      this.fx.puff(v.copy(this.base).setY(1), 40, 12, 4);
      this.fx.sound('thud', { vol: 0.8, pitch: 0.6 });
    }
    return turn;
  }

  private smack(at: THREE.Vector3, move: Move, quality: number): void {
    const s = this.kede.scales;
    const k = move === 'all' ? 1.6 : quality >= 3 ? 1 : 0.65;
    this.fx.hitStop(0.05 + 0.08 * k);
    this.fx.shake(0.4 + k);
    this.fx.zoom(k);
    this.fx.sound('thud', { vol: 1.5, pitch: 0.6 });
    this.fx.sound('slap', { vol: 1, pitch: 0.5 });
    this.fx.sound('boom', { vol: 0.7, pitch: 0.9 });
    this.fx.bits(at, 70, 34, RAINBOW, 0.9);
    this.fx.sparks(at, 50, 40, ['#ffffff', '#ffe14d', '#ff8a00'], 2.6);
    s.splash(at, 8, this.hues[Math.floor(Math.random() * this.hues.length)]);
    s.tear(at, 11, 24, 0.5);
    this.kede.shove(1.2);
    this.kede.face.set('hurt');
    this.fx.hit(move, at, quality);
  }

  /** The slides it throws. */
  private toss(dt: number): void {
    if (!this.cards.length) return;
    const to = this.anchor('shield', v);
    for (const c of this.cards) {
      c.t += dt;
      const k = clamp(c.t / c.secs, 0, 1);
      const m = c.mesh;
      m.visible = c.t > 0 && k < 1;
      const [a, b] = [1 - k, k];
      m.position.set(
        a * a * c.from.x + 2 * a * b * c.bend.x + b * b * to.x,
        a * a * c.from.y + 2 * a * b * c.bend.y + b * b * to.y,
        a * a * c.from.z + 2 * a * b * c.bend.z + b * b * to.z,
      );
      m.rotation.set(c.t * c.spin.x, c.t * c.spin.y, c.t * c.spin.z);
      m.scale.setScalar(Math.min(1, 0.15 + k * 2.2));
      if (k >= 1) this.spare.push(m);
    }
    this.cards = this.cards.filter((c) => c.t < c.secs);
  }

  /** What the monster does. */
  private fight(dt: number): void {
    const m = this.kede;
    let lunge = 0;
    const b = this.blow;
    m.gaze = this.kurt.head.getWorldPosition(this.gaze);
    if (b) {
      b.t -= dt;
      const far = b.t > 0.35;
      if (b.kind === 'lunge') {
        // back … and forward
        lunge = far ? -4 * smoothstep(1.6 - b.t, 0, 1.2) : lerp(17, -4, clamp(b.t / 0.35, 0, 1));
        m.to.lean = far ? -0.2 : 0.35;
        m.to.twist = far ? 0.7 : -0.6;
        m.speed = far ? 4 : 18;
        m.hands[1].set(far ? 13 : 3, far ? 26 : 25, far ? -2 : 26);
      } else {
        m.to.jaw = b.t > 0.2 ? 1 : 0;
        m.to.lean = 0.15;
      }
      if (b.t <= 0) {
        this.landed();
        m.hands[1].set(8, 22, 10);
      }
    } else if (!this.act && this.clash === null) {
      // it comes back to itself
      m.to.twist = damp(m.to.twist, 0, 4, dt);
      m.to.tilt = damp(m.to.tilt, 0, 4, dt);
      m.to.lean = damp(m.to.lean, 0.05, 4, dt);
      m.to.jaw = damp(m.to.jaw, 0, 6, dt);
      m.to.crouch = damp(m.to.crouch, 0, 4, dt);
      m.speed = damp(m.speed, 4, 2, dt);
    }
    // ── is he broken? ──
    if (this.nosy > 0) {
      lunge = Math.max(lunge, 13 * this.nosy);
      const prod = this.pokeT > 0 ? Math.sin((1 - this.pokeT / 0.7) * Math.PI) : 0;
      m.hands[1].set(6, 23, lerp(12, 24, prod));
      m.to.tilt = 0.3;
      if (this.pokeT > 0) {
        const was = this.pokeT;
        this.pokeT -= dt;
        if (was > 0.35 && this.pokeT <= 0.35) {
          this.wobble = 1;
          this.fx.sound('gong', { vol: 0.35, pitch: 2.2 });
          this.fx.shake(0.2);
        }
      }
    }
    this.lunge = damp(this.lunge, lunge, lunge > 14 ? 30 : 6, dt);
    this.knock = damp(this.knock, 0, 3.2, dt);
    m.root.position.x = RING.x - this.lunge + this.knock * 7;

    // ── two beams ──
    this.clashK = damp(this.clashK, this.clash === null ? 0 : 1, this.clash === null ? 14 : 5, dt);
    if (this.clashK < 0.02) {
      this.ours.off();
      this.theirs.off();
      this.meet.visible = false;
      this.lamp.intensity = damp(this.lamp.intensity, 0, 8, dt);
      return;
    }
    const from = this.kurt.antenna(v);
    const eye = m.eye(v2);
    const u = clamp(this.clash ?? 0.5, 0.06, 1);
    const at = v3.lerpVectors(from, eye, 0.12 + 0.8 * u);
    at.y += Math.sin(this.t * 31) * 0.25 - Math.sin(u * Math.PI) * 3;
    const flick = 0.95 + 0.05 * Math.sin(this.t * 9);
    this.ours.set(from, at, (1.5 + 0.9 * u) * flick, this.clashK, dt);
    this.theirs.set(eye, at, (2.4 - 1.1 * u) * flick, this.clashK, dt);
    this.meet.visible = true;
    this.meet.material.uniforms.uTime.value += dt;
    this.meet.position.copy(at);
    this.meet.scale.setScalar((2.6 + Math.sin(this.t * 13) * 0.25) * this.clashK);
    this.lamp.position.copy(at).add(v4.set(0, 2, 8));
    this.lamp.color.setHSL((this.t * 0.22) % 1, 0.8, 0.65);
    this.lamp.distance = 90;
    this.lamp.intensity = 900 * this.clashK * flick;
    this.fx.sparks(at, 3, 26, RAINBOW, 1.8);
    if (Math.random() < 0.4) this.fx.bits(at, 1, 24, RAINBOW, 0.6);
    this.fx.shake(0.16);
  }
  private readonly gaze = V(0, 0, 0);

  /** The fight is over, wherever it was. */
  stop(): void {
    this.act = this.blow = this.clash = null;
    this.fighting = false;
    this.clashK = this.nosy = this.wobble = this.knock = this.lunge = this.blockT = this.hurtT = 0;
    this.lamp.intensity = 0;
    for (const o of [this.laser, this.ours, this.theirs]) o.off();
    this.meet.visible = false;
    for (const c of this.cards) {
      c.mesh.visible = false;
      this.spare.push(c.mesh);
    }
    this.cards = [];
    for (const p of PARTS) this.lead[p] = [-1, 1];
    this.kurt.frozen = false;
    this.kede.gaze = null;
  }
}
