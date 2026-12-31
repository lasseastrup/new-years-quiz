import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { realShadows } from '../engine/gfx/light.ts';
import { clearGlass } from '../engine/gfx/materials.ts';
import { COLORS, HAIR_COLORS, SKINS, type Look } from './looks.ts';
import { Face, type Mood } from './face.ts';
import { hair } from './hair.ts';
import { COVER, extra, hat } from './hats.ts';
import { dress, handModel, type Dressed } from './outfits.ts';
import { CHEST, ELBOW, HIP, J, KNEE, SHOULDER } from './rig.ts';
import { headSkin, sheet, type Grip } from './sculpt.ts';
import { Model, stuffMaterial, type Paint, type Part, type V3, type Wind } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A family member as a 3D figure. About 2.3 units tall without a hat, feet at
//  y = 0, nose towards +z. Used by every game.
//
//  Joints (the games turn these themselves): legs[0/1] at the hips (0.72 up),
//  arms[0/1] at the shoulders (±0.47, 1.36), hands 0.55 further down. Number 0
//  is on the -x side: the figure's right hand.
//
//  Elbows and knees bend by themselves, as it suits what the arms and legs are
//  doing; a pose can also say how much. The whole body is one skin over the
//  joints (rig.ts); clothes, hair and hats are made in files of their own.
//
//  Call update(dt) every frame: it blinks, breathes, flaps and lets hat, cape
//  and hair follow a little late.
// ─────────────────────────────────────────────────────────────────────────────

/** Angles of a whole pose. Everything left out is at rest. */
export interface Pose {
  /** arm = [forward/back (x), out from the body (z)]; index as arms[]. */
  a0?: [number, number];
  a1?: [number, number];
  l0?: [number, number];
  l1?: [number, number];
  /** Height, and turn of the whole body around x, y, z. */
  y?: number;
  rx?: number;
  ry?: number;
  rz?: number;
  /** Sideways shift of the hips. */
  sx?: number;
  hx?: number;
  hy?: number;
  hz?: number;
  /** Elbows: [forwards, out from the body], like the arms; knees; and what the hands do. Left out = as it comes naturally. */
  e0?: [number, number];
  e1?: [number, number];
  k0?: number;
  k1?: number;
  g0?: Grip;
  g1?: Grip;
}

export type Emote =
  | 'idle' | 'cheer' | 'wave' | 'sad' | 'flex' | 'clap' | 'laugh' | 'point' | 'floss' | 'robot' | 'dab'
  | 'disco' | 'twist' | 'jump' | 'arms' | 'star' | 'dizzy' | 'shock';

const S = Math.sin;
const C = Math.cos;
const P = Math.PI;
const saw = (t: number) => t - Math.floor(t);
const snap = (t: number) => { const k = saw(t); const e = k < 0.3 ? k / 0.3 : 1; return Math.floor(t) + e * e * (3 - 2 * e); };

/** One hand on the hip. */
const HIP_ARM: [number, number] = [0.22, 0.78];
const HIP_ELBOW: [number, number] = [0, -1.72];

/** The moves, as a function of time in beats. Arms: x −1.57 = straight ahead, −3.14 = up; z = out to the side. Elbows the same way, compared to the upper arm. */
export const EMOTES: Record<Emote, (b: number) => Pose> = {
  idle: (b) => ({ a0: [S(b * 0.8) * 0.05, 0.13], a1: [-S(b * 0.8) * 0.05, 0.13], hy: S(b * 0.37) * 0.25, hz: S(b * 0.5) * 0.04, y: 0 }),
  cheer: (b) => {
    const s = S(b * P * 2);
    return { a0: [-2.9 + s * 0.2, 0.4], a1: [-2.9 - s * 0.2, 0.4], e0: [0.1 + s * 0.3, -0.35], e1: [0.1 - s * 0.3, -0.35], g0: 'open', g1: 'open', y: Math.abs(S(b * P)) * 0.34, l0: [S(b * P) * 0.25, 0.1], l1: [-S(b * P) * 0.25, 0.1], hx: -0.18 };
  },
  wave: (b) => ({ a0: [-0.2, 1.95 + S(b * P * 2) * 0.12], e0: [0, 0.62 + S(b * P * 2 - 0.5) * 0.55], g0: 'open', a1: [0, 0.16], rz: -0.05, hz: 0.1 + S(b * P) * 0.05 }),
  sad: (b) => ({ a0: [0.1, 0.06], a1: [0.1, 0.06], e0: [-0.12, 0], e1: [-0.12, 0], rx: 0.16, hx: 0.42 + S(b * 0.7) * 0.05, y: -0.03 }),
  flex: (b) => {
    const q = 1.62 + S(b * P) * 0.24;
    return { a0: [-0.2, 1.5], a1: [-0.2, 1.5], e0: [0, q], e1: [0, q], g0: 'fist', g1: 'fist', ry: S(b * P * 0.5) * 0.4, hx: -0.1, y: Math.abs(S(b * P)) * 0.04 };
  },
  clap: (b) => {
    const q = Math.sqrt(Math.abs(S(b * P)));
    return { a0: [-1.3, -0.34 + q * 0.26], a1: [-1.3, -0.34 + q * 0.26], e0: [-0.25, -0.78 + q * 0.5], e1: [-0.25, -0.78 + q * 0.5], g0: 'open', g1: 'open', y: Math.abs(S(b * P)) * 0.06 };
  },
  laugh: (b) => ({ a0: [-0.42, 0.0], a1: [-0.42, 0.0], e0: [-1.05, -0.82], e1: [-1.05, -0.82], rx: 0.18 + S(b * P * 4) * 0.05, hx: -0.25 + S(b * P * 4) * 0.08, y: Math.abs(S(b * P * 4)) * 0.03 }),
  point: (b) => ({ a0: [-1.6, 0.05], e0: [0, 0], g0: 'point', a1: HIP_ARM, e1: HIP_ELBOW, g1: 'fist', ry: -0.15, y: Math.abs(S(b * P)) * 0.04 }),
  floss: (b) => {
    const s = S(b * P);
    const front = saw(b / 2) < 0.5;
    return { a0: [front ? -0.55 : 0.45, -s * 0.85], a1: [front ? -0.45 : 0.55, s * 0.85], e0: [0, 0], e1: [0, 0], g0: 'fist', g1: 'fist', sx: -s * 0.13, rz: s * 0.1, l0: [0, 0.06 + s * 0.1], l1: [0, 0.06 - s * 0.1], k0: 0.1 + 0.25 * Math.max(0, s), k1: 0.1 + 0.25 * Math.max(0, -s) };
  },
  robot: (b) => {
    const k = snap(b);
    const q = Math.round(k) % 4;
    const e = [[-1.57, 0.1, 0.1, 0.1], [-1.57, 0.1, -1.57, 0.1], [0, 1.57, -1.57, 0.1], [0, 1.57, 0, 1.57]][q];
    // the forearms stand at right angles to the rest: up, or straight ahead
    const f: [number, number][] = [[-1.57, 0], [-1.57, 0], [0, 0], [0, 1.57], [0, 1.57], [0, -1.57]];
    const [x, y] = [[f[0], f[1]], [f[2], f[0]], [f[3], f[2]], [f[5], f[4]]][q];
    return { a0: [e[0], e[1]], a1: [e[2], e[3]], e0: x, e1: y, g0: 'open', g1: 'open', ry: S(k * P * 0.5) * 0.5, hy: -S(k * P * 0.5) * 0.6, y: (1 - Math.min(1, saw(b) / 0.3)) * 0.05 };
  },
  dab: (b) => {
    const s = Math.floor(b / 2) % 2 ? 1 : -1;
    const k = Math.min(1, saw(b / 2) * 6);
    const up: [number, number] = [-0.5 * k, 0.13 + 2.0 * k];
    const over: [number, number] = [-1.75 * k, 0.13 - 0.72 * k];
    const [straight, bent]: [number, number][] = [[-0.2 * (1 - k), 0], [-0.35 * k - 0.2 * (1 - k), -1.15 * k]];
    return { a0: s > 0 ? up : over, a1: s > 0 ? over : up, e0: s > 0 ? straight : bent, e1: s > 0 ? bent : straight, g0: 'open', g1: 'open', rz: s * 0.16 * k, hx: 0.55 * k, hy: -s * 0.55 * k, l0: [0, 0.18 * k], l1: [0, 0.18 * k], k0: 0.28 * k, k1: 0.28 * k, y: -0.05 * k };
  },
  disco: (b) => {
    const u = 0.5 + 0.5 * S(b * P);
    return { a0: [-0.35, 0.3 + u * 2.35], e0: [0, 0], g0: 'point', a1: HIP_ARM, e1: HIP_ELBOW, g1: 'fist', sx: S(b * P) * 0.09, rz: -S(b * P) * 0.1, l1: [0, 0.12], l0: [-0.15 * u, 0.08], k0: 0.1 + 0.3 * u, hy: 0.35 - u * 0.7, y: Math.abs(C(b * P)) * 0.05 };
  },
  twist: (b) => ({ ry: S(b * P) * 0.75, a0: [-0.6 + S(b * P) * 0.5, 0.3], a1: [-0.6 - S(b * P) * 0.5, 0.3], e0: [-1.25, 0], e1: [-1.25, 0], g0: 'fist', g1: 'fist', y: -0.08 + Math.abs(S(b * P)) * 0.05, l0: [0.05, 0.12], l1: [-0.25, 0.12], k0: 0.4, k1: 0.4, hy: -S(b * P) * 0.5 }),
  jump: (b) => {
    const k = saw(b);
    const y = 4 * k * (1 - k) * 0.75;
    return { y, a0: [-0.4, 0.4 + y * 2.6], a1: [-0.4, 0.4 + y * 2.6], g0: 'open', g1: 'open', l0: [0, 0.1 + y * 0.55], l1: [0, 0.1 + y * 0.55], k0: y * 0.9, k1: y * 0.9 };
  },
  // (a wave goes through both arms, from one hand to the other)
  arms: (b) => ({ a0: [-0.15, 1.57 + S(b * P) * 0.42], a1: [-0.15, 1.57 - S(b * P) * 0.42], e0: [0, S(b * P + 1.1) * 0.7], e1: [0, -S(b * P - 1.1) * 0.7], g0: 'open', g1: 'open', sx: S(b * P) * 0.08, rz: S(b * P) * 0.09, y: Math.abs(S(b * P)) * 0.05 }),
  star: () => ({ a0: [-0.2, 2.35], a1: [-0.2, 2.35], e0: [0, 0], e1: [0, 0], g0: 'open', g1: 'open', l0: [0, 0.42], l1: [0, 0.42], k0: 0, k1: 0, y: -0.05, hx: -0.15 }),
  dizzy: (b) => ({ rz: S(b * 1.9) * 0.2, rx: C(b * 1.6) * 0.14, hz: S(b * 2.6) * 0.35, a0: [S(b * 2) * 0.3, 0.6], a1: [-S(b * 2) * 0.3, 0.6], e0: [-0.3, 0.2], e1: [-0.3, 0.2], sx: S(b * 1.9) * 0.08 }),
  // hands to the cheeks
  shock: (b) => ({ a0: [-1.5, 0.34 + S(b * 40) * 0.02], a1: [-1.5, 0.34 - S(b * 40) * 0.02], e0: [-1.5, -0.42], e1: [-1.5, -0.42], g0: 'open', g1: 'open', hx: -0.2, y: 0.03, l0: [0, 0.2], l1: [0, 0.2] }),
};

const OUTLINE_VERT = /* glsl */ `
  #include <common>
  #include <skinning_pars_vertex>
  uniform float uWidth;
  uniform float uPaper;
  void main() {
    #include <beginnormal_vertex>
    #include <skinbase_vertex>
    #include <skinnormal_vertex>
    vec3 transformed = position;
    #include <skinning_vertex>
    // a paper doll is a figure squashed flat, so its edge must be added before the squashing
    vec4 mv = modelViewMatrix * vec4(transformed + objectNormal * uWidth * uPaper, 1.0);
    vec3 n = normalize(normalMatrix * objectNormal);
    mv.xyz += n * uWidth * (1.0 - uPaper);
    gl_Position = projectionMatrix * mv;
  }
`;
const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  void main() { gl_FragColor = vec4(uColor, 1.0); }
`;

const STRAIGHT = [0, 0] as const;
const FREE: { e: ([number, number] | null)[]; k: (number | null)[]; g: (Grip | null)[] } = { e: [null, null], k: [null, null], g: [null, null] };

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const q0 = new THREE.Quaternion();
const m0 = new THREE.Matrix4();
const m1 = new THREE.Matrix4();
/** The middle of a cape somebody sits with: so many bits, each with its height, how far back, and which way it goes. */
const FOLDS = 18;
const line = new Float32Array((FOLDS + 1) * 3);
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const ramp = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

/** Irises: everybody has the eyes that go with their hair. */
const IRIS = ['#7a4420', '#8a6a24', '#3f8f4a', '#2f86d6', '#3fa05a', '#5b3418', '#4a90c8', '#7a4bd0', '#22a6a0', '#b0702a', '#4a6ad0'];

/** Shapes are made once, and used again by everybody who looks the same. The one that has waited longest makes room. */
const shelf = new Map<string, { geo: THREE.BufferGeometry | null; parts: { geo: THREE.BufferGeometry; part: Part }[]; more: unknown }>();
const ROOM = 160;
function made<T>(key: string, make: () => { model: Model; parts?: Part[]; more: T }): { geo: THREE.BufferGeometry | null; parts: { geo: THREE.BufferGeometry; part: Part }[]; more: T } {
  let x = shelf.get(key);
  if (x) shelf.delete(key);
  else {
    const r = make();
    x = { geo: r.model.empty ? null : r.model.geometry(), parts: (r.parts ?? []).map((part) => ({ geo: part.model.geometry(), part })), more: r.more };
    if (shelf.size >= ROOM) {
      const [old, y] = shelf.entries().next().value!;
      shelf.delete(old);
      // (if somebody still has it on, the graphics card just gets it once more)
      y.geo?.dispose();
      for (const p of y.parts) p.geo.dispose();
    }
  }
  shelf.set(key, x);
  return x as { geo: THREE.BufferGeometry | null; parts: { geo: THREE.BufferGeometry; part: Part }[]; more: T };
}

export class Figure {
  readonly root = new THREE.Group();
  /** Everything but the ring and the shadow: squash and stretch this. */
  readonly body = new THREE.Group();
  readonly head = new THREE.Group();
  readonly hat = new THREE.Group();
  readonly legs: THREE.Group[] = [];
  readonly arms: THREE.Group[] = [];
  /** Like `arms`, but what hangs here follows the forearm when the elbow bends. (An arm that has got something hung on itself doesn't bend.) */
  readonly hands: THREE.Group[] = [];
  /** Soft dark spot on the ground (shown only without real shadows). Not a child: the games place it. */
  readonly shadow: THREE.Mesh;
  /** Glowing ring in the team's colour around the feet. */
  readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** The eyes and the mouth. */
  readonly face: Face;
  /** A place in the world the eyes keep looking at (null = they look about as they like). */
  watch: THREE.Vector3 | null = null;

  private mats: THREE.Material[] = [];
  private stuff = this.keep(stuffMaterial());
  private readonly skull = new THREE.Group();
  private readonly skeleton: THREE.Skeleton;
  private readonly bones: THREE.Object3D[] = [];
  private readonly stumps: { limb: THREE.Group; bone: THREE.Object3D }[] = [];
  private readonly moving: { o: THREE.Object3D; move: NonNullable<Part['move']> }[] = [];
  private readonly wind: Wind = { t: 0, dt: 0, speed: 0, x: 0, z: 0, sits: false };
  private readonly palms: { mesh: THREE.Mesh; grip: Grip }[] = [];
  private readonly dressed: Dressed;
  private readonly skin: string;
  private cape: { geo: THREE.BufferGeometry; rest: Float32Array } | null = null;
  /** How far the cape has come in its beat (it beats faster the faster it goes, so the clock can't tell). */
  private flutter = 0;
  /** What there is behind somebody who sits: how far back, and how high it is there. */
  private behind: readonly (readonly [number, number])[] | null = null;
  private outlines: THREE.Mesh[] = [];
  private outlineMat: THREE.ShaderMaterial | null = null;

  private t = Math.random() * 20;
  private mood_: Mood = 'neutral';
  private moodFor = 0;
  private emote: Emote | null = null;
  private emoteK = 0;
  private last = new THREE.Vector3(NaN, 0, 0);
  private vel = new THREE.Vector3();
  private sway = new THREE.Vector2();
  private swayV = new THREE.Vector2();
  /** Elbows [forwards, outwards] and knees: where they are, and what a pose has asked for (null = whatever suits the arm). */
  private readonly elbow = [new THREE.Vector2(), new THREE.Vector2()];
  private readonly knee = [0, 0];
  private asked = FREE;
  private readonly legWas = [0, 0];
  private stride = 0;
  private strideT = 0;
  /** Time for the emotes, in beats. Set it to follow the music; otherwise it runs by itself. */
  beat = Math.random() * 8;
  beatFree = true;

  constructor(
    readonly team: TeamId,
    readonly look: Look,
    /** The letter on the chest. */
    initial = '',
  ) {
    const teamColor = CONFIG.teams[team].color;
    const main = COLORS[look.color % COLORS.length];
    const skin = (this.skin = SKINS[look.skin % SKINS.length]);
    const hairTone = HAIR_COLORS[look.hairColor % HAIR_COLORS.length];
    const grown = team === 'adults';
    this.root.add(this.body);

    // ── the joints ──
    const bone = (on: THREE.Object3D, at: V3): THREE.Object3D => {
      const o = new THREE.Object3D();
      o.position.set(...at);
      on.add(o);
      return o;
    };
    const chest = bone(this.body, [0, CHEST, 0]);
    this.bones[J.body] = this.body;
    this.bones[J.chest] = chest;
    const inverse: THREE.Matrix4[] = [];
    inverse[J.chest] = new THREE.Matrix4().makeTranslation(0, -CHEST, 0);
    for (const i of [0, 1]) {
      const hip = new THREE.Group();
      hip.position.set(...HIP[i]);
      const thigh = bone(hip, [0, 0, 0]);
      const [knee, shin] = [bone(thigh, [0, KNEE, 0]), bone(thigh, [0, KNEE, 0])];
      const sh = new THREE.Group();
      sh.position.set(...SHOULDER[i]);
      sh.rotation.z = i ? 0.13 : -0.13;
      const upper = bone(sh, [0, 0, 0]);
      const [elbow, fore] = [bone(upper, [0, ELBOW, 0]), bone(upper, [0, ELBOW, 0])];
      this.bones[J.leg[i]] = thigh;
      this.bones[J.knee[i]] = knee;
      this.bones[J.shin[i]] = shin;
      this.bones[J.arm[i]] = upper;
      this.bones[J.elbow[i]] = elbow;
      this.bones[J.fore[i]] = fore;
      for (const k of [J.knee[i], J.shin[i]]) inverse[k] = new THREE.Matrix4().makeTranslation(0, -KNEE, 0);
      for (const k of [J.elbow[i], J.fore[i]]) inverse[k] = new THREE.Matrix4().makeTranslation(0, -ELBOW, 0);
      const palm = new THREE.Group();
      palm.position.y = -ELBOW;
      fore.add(palm);
      this.hands.push(palm);
      this.legs.push(hip);
      this.arms.push(sh);
      this.stumps.push({ limb: hip, bone: thigh }, { limb: sh, bone: upper });
      this.body.add(hip, sh);
    }

    // ── the clothes ──
    const suit = made(['suit', look.outfit, look.color, team, skin, initial].join('|'), () => {
      const s = dress({ look, grown, main, team: teamColor, skin, initial });
      return { model: s.model, parts: s.parts, more: { limbs: s.limbs, dressed: s.dressed } };
    });
    this.dressed = suit.more.dressed;
    for (const l of suit.more.limbs) {
      const o = bone(this.bones[l.on], l.on === J.chest ? [l.at[0], l.at[1] - CHEST, l.at[2]] : l.at);
      if (l.rot) o.rotation.set(...l.rot);
      if (l.move) this.moving.push({ o, move: l.move });
      this.bones.push(o);
    }
    this.skeleton = new THREE.Skeleton(this.bones as THREE.Bone[], this.bones.map((_, i) => inverse[i] ?? new THREE.Matrix4()));
    const flesh = new THREE.SkinnedMesh(suit.geo!, this.stuff);
    flesh.bind(this.skeleton, new THREE.Matrix4());
    flesh.boundingSphere = new THREE.Sphere(new THREE.Vector3(0, 1.1, 0), 2.6);
    this.body.add(flesh);
    this.hang(suit.parts, this.body);
    for (const i of [0, 1]) {
      const mesh = new THREE.Mesh(this.handShape(i, 'rest'), this.stuff);
      this.hands[i].add(mesh);
      this.palms.push({ mesh, grip: 'rest' });
    }
    if (this.dressed.cape) this.cape = this.makeCape(this.dressed.cape);

    // ── the head ──
    this.head.position.set(0, 1.42, 0);
    this.body.add(this.head);
    this.skull.position.y = 0.42;
    this.head.add(this.skull);
    const under = COVER[look.hat];
    const top = made(['head', skin, grown, look.hair, look.hairColor, look.extra, look.face === 'vipper' ? 1 : 0, JSON.stringify(under), teamColor].join('|'), () => {
      const h = hair(look.hair, { color: hairTone, team: teamColor, grown }, under);
      const m = new Model();
      m.add(headSkin(grown), skinPaint(skin, grown), 'skin');
      extra(m, h.parts, look.extra, { team: teamColor, main, hair: hairTone, grown });
      m.take(h.model);
      return { model: m, parts: h.parts, more: null };
    });
    this.skull.add(new THREE.Mesh(top.geo!, this.stuff));
    this.hang(top.parts, this.skull);
    this.face = new Face({ face: look.face, skin, hair: hairTone, iris: IRIS[look.hairColor % IRIS.length], grown, freckles: look.extra === 'fregner' });
    this.skull.add(this.face.eyes, this.face.mouth);
    this.mats.push(this.face.eyes.material, this.face.mouth.material);

    const crown = made(['hat', look.hat, teamColor, look.color, hairTone].join('|'), () => ({ ...hat(look.hat, { team: teamColor, main, hair: hairTone, grown }), more: null }));
    if (crown.geo) this.hat.add(new THREE.Mesh(crown.geo, this.stuff));
    this.hang(crown.parts, this.hat);
    this.skull.add(this.hat);

    // ── on the ground ──
    this.shadow = new THREE.Mesh(new THREE.CircleGeometry(0.62, 28), this.keep(new THREE.MeshBasicMaterial({ map: softDot(), color: '#000000', transparent: true, opacity: realShadows() ? 0 : 0.55, depthWrite: false })));
    this.shadow.rotation.x = -P / 2;
    this.shadow.userData.noShadow = true;
    this.ring = new THREE.Mesh(
      new THREE.RingGeometry(0.56, 0.7, 44),
      this.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(teamColor).multiplyScalar(1.6), transparent: true, opacity: 0.85, depthWrite: false })),
    );
    this.ring.rotation.x = -P / 2;
    this.ring.position.y = 0.03;
    this.ring.visible = false;
    this.ring.userData.noShadow = true;
    this.root.add(this.ring);

    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.noShadow) m.castShadow = m.receiveShadow = true;
    });
  }

  private keep<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }

  /** Put the loose parts on, each on its own axis. */
  private hang(list: { geo: THREE.BufferGeometry; part: Part }[], on: THREE.Object3D): void {
    for (const { geo, part } of list) {
      const o = new THREE.Mesh(geo, part.as === 'glass' ? this.glass() : part.as === 'beam' ? this.beam() : this.stuff);
      o.position.set(...part.at);
      if (part.rot) o.rotation.set(...part.rot);
      if (part.as) {
        o.userData.noShadow = true;
        o.renderOrder = 2;
      }
      if (part.move) this.moving.push({ o, move: part.move });
      on.add(o);
    }
  }
  private glass_: THREE.Material | null = null;
  private glass(): THREE.Material {
    return (this.glass_ ??= this.keep(clearGlass('#cfe8ff', 0.75)));
  }
  private beam_: THREE.Material | null = null;
  private beam(): THREE.Material {
    return (this.beam_ ??= this.keep(new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.3, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide })));
  }

  private handShape(i: number, grip: Grip): THREE.BufferGeometry {
    return made(['hand', i, grip, this.skin, this.dressed.glove ? `${this.look.outfit}${this.look.color}` : ''].join('|'), () => ({ model: handModel(i, grip, this.skin, this.dressed), more: null })).geo!;
  }
  /** What a hand does: hang, wave, hold on, point. */
  private take(i: number, grip: Grip): void {
    const p = this.palms[i];
    if (p.grip === grip) return;
    p.grip = grip;
    p.mesh.geometry = this.handShape(i, grip);
    for (const o of this.outlines) if (o.parent === p.mesh) o.geometry = p.mesh.geometry;
  }

  private makeCape(c: { color: string; lining: string }): { geo: THREE.BufferGeometry; rest: Float32Array } {
    const m = new Model();
    const outside = new THREE.Color(c.color);
    m.add(sheet((u, v) => {
      const s = u * 2 - 1;
      const w = 0.23 + 0.4 * Math.pow(v, 0.8);
      // it falls in folds, deeper towards the hem
      const fold = 0.036 * Math.pow(v, 0.8) * C(s * 11) + 0.02 * v * S(s * 23 + 1);
      return [-s * w, 1.41 - v * 1.06, -0.245 - (1 - s * s) * 0.1 * (1 - 0.4 * v) - v * 0.17 - fold];
    }, 0.016, 34, 20), outside, { of: 'satin', rough: 0.42 });
    const geo = m.geometry();
    const n = geo.attributes.normal;
    const col = geo.attributes.color;
    const lining = new THREE.Color(c.lining);
    // (the half that faces the back is the lining)
    for (let i = n.count / 2; i < n.count; i++) col.setXYZ(i, lining.r, lining.g, lining.b);
    const mesh = new THREE.Mesh(geo, this.stuff);
    mesh.userData.own = true;
    this.body.add(mesh);
    return { geo, rest: (geo.attributes.position.array as Float32Array).slice() };
  }

  // ───────────────────────────── moods, emotes, outline ─────────────────────────────

  /** How the face looks, for a while (0 = until told otherwise). */
  mood(m: Mood, seconds = 0): void {
    this.mood_ = m;
    this.moodFor = seconds;
  }

  /** Start a move (null = stand still and let the game move the limbs). */
  play(e: Emote | null): void {
    if (e === this.emote) return;
    this.emote = e;
    this.emoteK = 0;
  }
  get playing(): Emote | null {
    return this.emote;
  }

  /**
   * A solid edge around the whole figure: a sticker, a highlight, a target.
   * null removes it. `paper` = the figure is squashed flat (root.scale.z near 0).
   */
  outline(color: THREE.ColorRepresentation | null, width = 0.035, glow = 1, paper = false): void {
    if (color === null) {
      for (const m of this.outlines) m.visible = false;
      return;
    }
    if (!this.outlineMat) {
      this.outlineMat = this.keep(new THREE.ShaderMaterial({ vertexShader: OUTLINE_VERT, fragmentShader: OUTLINE_FRAG, side: THREE.BackSide, uniforms: { uColor: { value: new THREE.Color() }, uWidth: { value: width }, uPaper: { value: 0 } } }));
      const list: THREE.Mesh[] = [];
      this.body.traverse((o) => {
        const m = o as THREE.Mesh;
        if (m.isMesh && !m.userData.noShadow) list.push(m);
      });
      for (const m of list) {
        let o: THREE.Mesh;
        if ((m as THREE.SkinnedMesh).isSkinnedMesh) {
          const k = new THREE.SkinnedMesh(m.geometry, this.outlineMat);
          k.bind(this.skeleton, new THREE.Matrix4());
          k.boundingSphere = (m as THREE.SkinnedMesh).boundingSphere;
          o = k;
        } else o = new THREE.Mesh(m.geometry, this.outlineMat);
        o.userData.noShadow = true;
        m.add(o);
        this.outlines.push(o);
      }
    }
    (this.outlineMat.uniforms.uColor.value as THREE.Color).set(color).multiplyScalar(glow);
    this.outlineMat.uniforms.uWidth.value = width;
    this.outlineMat.uniforms.uPaper.value = paper ? 1 : 0;
    for (const m of this.outlines) m.visible = true;
  }

  /** Darken all its colours (1 = as they are). Paper lies flat in the light and would be too bright. */
  dim(k: number): void {
    for (const m of this.mats) {
      if (!(m instanceof THREE.MeshStandardMaterial)) continue;
      m.userData.full ??= m.color.clone();
      m.color.copy(m.userData.full as THREE.Color).multiplyScalar(k);
    }
  }

  // ───────────────────────────── movement ─────────────────────────────

  /** Walking and jumping: phase = walk cycle, speed 0..1, air = in the air. */
  /** Something on its feet (0 = right, −x; 1 = left): it's in the shoe's own space, with the sole at y = 0, and goes where the shin goes. */
  shoe(i: number, o: THREE.Object3D): void {
    const foot = new THREE.Group();
    foot.position.y = -HIP[i][1] - KNEE;
    foot.add(o);
    this.bones[J.shin[i]].add(foot);
  }

  animate(phase: number, speed: number, air: boolean): void {
    const s = Math.sin(phase);
    const swing = s * 0.85 * speed;
    this.legs[0].rotation.x = air ? -0.6 : swing;
    this.legs[1].rotation.x = air ? 0.35 : -swing;
    this.arms[0].rotation.x = air ? -2.5 : -swing * 0.95;
    this.arms[1].rotation.x = air ? -2.5 : swing * 0.95;
    this.arms[0].rotation.z = -0.13 - speed * 0.16;
    this.arms[1].rotation.z = 0.13 + speed * 0.16;
    this.body.position.y = air ? 0 : Math.abs(s) * 0.085 * speed;
    this.body.rotation.z = air ? 0 : s * 0.05 * speed;
    this.body.rotation.x = speed * 0.09;
    this.body.rotation.y = air ? 0 : -s * 0.11 * speed;
    this.strideT = 0.15;
    this.stride = air ? 0 : speed;
    this.asked = FREE;
  }

  /** Set a whole pose at once; k < 1 glides towards it. */
  pose(p: Pose, k = 1): void {
    const go = (o: THREE.Object3D, x: number, y: number, z: number) => {
      o.rotation.x += (x - o.rotation.x) * k;
      o.rotation.y += (y - o.rotation.y) * k;
      o.rotation.z += (z - o.rotation.z) * k;
    };
    const a0 = p.a0 ?? [0, 0.13];
    const a1 = p.a1 ?? [0, 0.13];
    const l0 = p.l0 ?? [0, 0];
    const l1 = p.l1 ?? [0, 0];
    go(this.arms[0], a0[0], 0, -a0[1]);
    go(this.arms[1], a1[0], 0, a1[1]);
    go(this.legs[0], l0[0], 0, -l0[1]);
    go(this.legs[1], l1[0], 0, l1[1]);
    go(this.body, p.rx ?? 0, p.ry ?? 0, p.rz ?? 0);
    go(this.head, p.hx ?? 0, p.hy ?? 0, p.hz ?? 0);
    this.body.position.y += ((p.y ?? 0) - this.body.position.y) * k;
    this.body.position.x += ((p.sx ?? 0) - this.body.position.x) * k;
    this.asked = p.e0 || p.e1 || p.g0 || p.g1 || p.k0 !== undefined || p.k1 !== undefined ? { e: [p.e0 ?? null, p.e1 ?? null], k: [p.k0 ?? null, p.k1 ?? null], g: [p.g0 ?? null, p.g1 ?? null] } : FREE;
    if (k >= 1) this.limber(1);
  }

  /** Elbows, knees and hands: what's asked for, or what suits the arms and legs. `k` = how fast they get there. */
  private limber(k: number, dt = 0): void {
    const { asked, stride } = this;
    for (const i of [0, 1]) {
      const a = this.arms[i];
      const held = a.children.length > 1;
      const [ax, out] = [a.rotation.x, i ? a.rotation.z : -a.rotation.z];
      const far = Math.max(Math.abs(ax), out - 0.35);
      let e = asked.e[i] as readonly [number, number] | null;
      if (held) e = STRAIGHT;
      else if (!e) {
        // a hanging arm is never quite straight, and one that runs is bent
        const hang = 1 - ramp(0.55, 1.3, far);
        e = [-(0.2 + 1.2 * stride) * hang - 0.07 * (1 - hang), 0];
      }
      const el = this.elbow[i];
      el.x += (e[0] - el.x) * k;
      el.y += (e[1] - el.y) * k;
      const z = (i ? 1 : -1) * el.y;
      const [mid, fore] = [this.bones[J.elbow[i]], this.bones[J.fore[i]]];
      fore.rotation.set(el.x, 0, z);
      mid.quaternion.copy(q0.identity()).slerp(fore.quaternion, 0.5);
      this.take(i, asked.g[i] ?? (held || this.hands[i].children.length > 1 || stride > 0.45 ? 'fist' : ax < -2.05 || out > 1.35 ? 'open' : 'rest'));

      const x = this.legs[i].rotation.x;
      let b = asked.k[i];
      if (b === null) {
        // the leg that comes forward is bent, and so is one that sits
        const pace = dt > 0 ? (x - this.legWas[i]) / dt : 0;
        b = 0.03 + stride * 0.14 + THREE.MathUtils.clamp(-pace * 0.13, 0, 1.15) + ramp(0.75, 1.45, -x) * 1.3 + ramp(0.2, 1, x) * 0.45;
      }
      this.legWas[i] = x;
      this.knee[i] += (Math.min(1.9, b) - this.knee[i]) * k;
      this.bones[J.shin[i]].rotation.x = this.knee[i];
      this.bones[J.knee[i]].rotation.x = this.knee[i] / 2;
    }
  }

  update(dt: number): void {
    this.t += dt;
    if (this.beatFree) this.beat += dt * 2;
    const t = this.t;
    if (this.emote) {
      this.emoteK = Math.min(1, this.emoteK + dt * 5);
      this.pose(EMOTES[this.emote](this.beat), Math.min(1, damp(16, dt) + (this.emoteK >= 1 ? 0.45 : 0)));
    }

    // the face
    if (this.moodFor > 0) {
      this.moodFor -= dt;
      if (this.moodFor <= 0) this.mood_ = 'neutral';
    }
    this.face.set(this.mood_);

    this.strideT -= dt;
    if (this.strideT < 0) this.stride *= 1 - damp(12, dt);
    this.limber(damp(22, dt), dt);
    // (a limb that's hidden is hidden from the skin, too)
    for (const s of this.stumps) s.bone.scale.setScalar(s.limb.visible ? 1 : 1e-4);
    const breath = S(t * (1.7 + this.stride * 3));
    this.bones[J.chest].scale.set(1 + 0.007 * breath, 1 + 0.004 * breath, 1 + 0.014 * breath);

    // what hangs loose follows a little late
    this.root.updateWorldMatrix(true, false);
    this.head.getWorldPosition(v0);
    if (Number.isNaN(this.last.x) || v0.distanceToSquared(this.last) > 25) this.last.copy(v0);
    if (dt > 0) {
      v1.copy(v0).sub(this.last).divideScalar(dt);
      this.last.copy(v0);
      this.vel.lerp(v1, damp(14, dt));
    }
    const e = this.root.matrixWorld.elements;
    const scale = Math.max(0.001, Math.hypot(e[0], e[1], e[2]));
    const side = (this.vel.x * e[0] + this.vel.z * e[2]) / (scale * scale);
    const ahead = (this.vel.x * e[8] + this.vel.z * e[10]) / (scale * scale);
    const rise = this.vel.y / scale;
    const aim = v1.set(THREE.MathUtils.clamp(-ahead * 0.035 - rise * 0.02, -0.4, 0.4), 0, THREE.MathUtils.clamp(side * 0.035, -0.4, 0.4));
    const h = Math.min(dt, 0.033);
    this.swayV.x += ((aim.x - this.sway.x) * 190 - this.swayV.x * 13) * h;
    this.swayV.y += ((aim.z - this.sway.y) * 190 - this.swayV.y * 13) * h;
    this.sway.addScaledVector(this.swayV, h);
    this.hat.rotation.set(this.sway.x * 0.7, 0, this.sway.y * 0.7);
    this.hat.position.y = THREE.MathUtils.clamp(-rise * 0.012, -0.02, 0.1);
    const w = this.wind;
    w.t = t;
    w.dt = dt;
    w.speed = this.vel.length() / scale;
    w.x = this.sway.x;
    w.z = this.sway.y;
    for (const x of this.moving) x.move(x.o, w);
    if (this.cape) this.wave(ahead, rise, dt);

    if (this.watch) {
      const p = this.skull.worldToLocal(v0.copy(this.watch));
      this.face.gaze = [THREE.MathUtils.clamp(Math.atan2(p.x, Math.max(0.1, p.z)), -0.5, 0.5), THREE.MathUtils.clamp(Math.atan2(p.y, Math.hypot(p.x, p.z)), -0.32, 0.32)];
    } else this.face.gaze = null;
    this.face.update(dt);
  }

  /** As if carved in stone (0–1): nothing in the face has any colour or shines. (The rest is up to whoever does it.) */
  stone(k: number): void {
    this.face.stone = k;
  }

  /** For a photograph: the face is what it's supposed to be, at once. */
  settle(): void {
    this.face.set(this.mood_);
    this.face.settle();
    this.limber(1);
  }

  /**
   * Sits in something with a back. `behind` = the top of it as a line, from the
   * back of the seat and outwards: [z, height], in the figure's own measures. The
   * cape lies on it instead of going straight through, and a tail stands up in
   * front of it. null = gets up again.
   */
  sit(behind: readonly (readonly [number, number])[] | null): void {
    this.behind = behind;
    this.wind.sits = behind !== null;
  }

  private wave(ahead: number, rise: number, dt: number): void {
    const { geo, rest } = this.cape!;
    const p = geo.attributes.position as THREE.BufferAttribute;
    const lift = THREE.MathUtils.clamp(ahead * 0.085 - rise * 0.03, -0.05, 1.05);
    this.flutter += dt * (4 + lift * 9);
    if (this.behind) this.drape(p, rest, this.behind, THREE.MathUtils.clamp(lift, 0, 1));
    else for (let i = 0; i < p.count; i++) {
      const x = rest[i * 3];
      const y = rest[i * 3 + 1];
      const z = rest[i * 3 + 2];
      const v = (1.4 - y) / 1.02;
      const w = v * v;
      const flutter = S(this.flutter - v * 4.5 + x * 3) * (0.035 + lift * 0.09) * v;
      p.setXYZ(i, x * (1 + lift * 0.12 * v), y + w * lift * 0.52 + flutter * 0.4, z - w * lift * 0.72 - flutter - 0.02 * v);
    }
    p.needsUpdate = true;
    geo.computeVertexNormals();
  }

  /** The cape of somebody who sits: over the edge of what's behind, and straight out when it goes fast. */
  private drape(p: THREE.BufferAttribute, rest: Float32Array, behind: readonly (readonly [number, number])[], wind: number): void {
    const { lerp, smoothstep } = THREE.MathUtils;
    const LONG = 1.06;
    const step = LONG / FOLDS;
    const [first, last] = [behind[0], behind[behind.length - 1]];
    const under = (z: number): number => {
      if (z > first[0] || z < last[0]) return -9;
      let i = 1;
      while (z < behind[i][0]) i++;
      const [a, b] = [behind[i - 1], behind[i]];
      return lerp(a[1], b[1], (z - a[0]) / (b[0] - a[0]));
    };
    this.body.updateMatrix();
    const [out, back] = [m0.copy(this.body.matrix), m1.copy(this.body.matrix).invert()];
    // a line down the middle of it, from the shoulders: with the wind, but never lower than what it lies on
    const from = v0.set(0, 1.41, -0.25).applyMatrix4(out);
    let [y, z] = [from.y, from.z];
    const x0 = from.x;
    for (let i = 0; i <= FOLDS; i++) {
      const t = i / FOLDS;
      const still = lerp(-0.3, -1.35, smoothstep(-z, -last[0] - 0.03, -last[0] + 0.12));
      let a = lerp(still, 0.13, wind) + S(this.flutter - t * 5) * (0.02 + 0.2 * wind) * t;
      a = lerp(-P / 2, a, smoothstep(t, 0, 0.15));
      const free = (q: number) => y + S(q) * step >= under(z - C(q) * step) + 0.045;
      if (i > 1 && !free(a)) {
        let up = P / 2;
        for (let k = 0; k < 7; k++) {
          const half = (a + up) / 2;
          if (free(half)) up = half;
          else a = half;
        }
        a = up;
      }
      line[i * 3] = y;
      line[i * 3 + 1] = z;
      line[i * 3 + 2] = a;
      y += S(a) * step;
      z -= C(a) * step;
    }
    for (let i = 0; i < p.count; i++) {
      const [rx, ry, rz] = [rest[i * 3], rest[i * 3 + 1], rest[i * 3 + 2]];
      const v = THREE.MathUtils.clamp((1.41 - ry) / LONG, 0, 1);
      const j = Math.min(FOLDS - 1, Math.floor(v * FOLDS)) * 3;
      const f = v * FOLDS - j / 3;
      const a = lerp(line[j + 2], line[j + 5], f);
      // (how far it is from the middle line: folds, and that it goes round the back)
      const fold = -(rz + 0.245 + 0.17 * v);
      const n = (fold < 0 ? fold * 0.5 : fold) + (1 + S(this.flutter - v * 4.5 + rx * 3)) * (0.004 + 0.035 * wind) * v;
      v0.set(x0 + rx * (1 - 0.26 * v), lerp(line[j], line[j + 3], f) + C(a) * n, lerp(line[j + 1], line[j + 4], f) + S(a) * n).applyMatrix4(back);
      const k = smoothstep(v, 0, 0.2);
      p.setXYZ(i, lerp(rx, v0.x, k), lerp(ry, v0.y, k), lerp(rz, v0.z, k));
    }
  }

  dispose(): void {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      // (nearly all of its shapes are kept for the next one who looks like this)
      if (m.userData.own) m.geometry.dispose();
    });
    this.shadow.geometry.dispose();
    this.ring.geometry.dispose();
    this.face.dispose();
    this.skeleton.dispose();
    for (const m of this.mats) m.dispose();
  }
}

/** Rosy cheeks, ears and nose, and a little darker where the light doesn't get in. */
function skinPaint(skin: string, grown: boolean): Paint {
  const base = new THREE.Color(skin);
  const rose = base.clone().multiply(new THREE.Color(1, 0.66, 0.62));
  const blush = grown ? 0.5 : 0.78;
  return (x, y, z, c) => {
    const cheek = Math.exp(-(((Math.abs(x) - 0.225) / 0.085) ** 2) - ((y + 0.1) / 0.066) ** 2) * (z > 0 ? 1 : 0);
    const nose = Math.exp(-((x / 0.05) ** 2) - ((y + 0.06) / 0.045) ** 2) * ramp(0.42, 0.47, z);
    const ear = ramp(0.455, 0.5, Math.abs(x));
    c.copy(base).lerp(rose, Math.min(1, cheek * blush + nose * 0.55 + ear * 0.4));
    c.multiplyScalar(1 - 0.24 * ramp(-0.3, -0.42, y));
  };
}

let dot: THREE.Texture | null = null;
/** A soft round spot (shared, never thrown away). */
function softDot(): THREE.Texture {
  if (!dot) {
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const g = c.getContext('2d')!;
    const r = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    r.addColorStop(0, 'rgba(255,255,255,1)');
    r.addColorStop(0.55, 'rgba(255,255,255,0.65)');
    r.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = r;
    g.fillRect(0, 0, 64, 64);
    dot = new THREE.CanvasTexture(c);
  }
  return dot;
}


