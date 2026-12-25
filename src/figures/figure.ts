import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { canvasTexture, FONT_FUN } from '../engine/textures.ts';
import { withRim } from '../engine/gfx/materials.ts';
import { realShadows } from '../engine/gfx/light.ts';
import { COLORS, HAIR_COLORS, SKINS, type Look } from './looks.ts';
import { faceTexture, showMood, type Mood } from './face.ts';
import { R, addExtra, addHair, addHat, type Moving } from './parts.ts';
import { Bag, ball, cone, cyl, pill, plate, ring, taper, turned, type Kind, type Paint } from './shapes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A family member as a 3D figure. About 2.3 units tall without a hat, feet at
//  y = 0, nose towards +z. Used by every game.
//
//  Joints (the games turn these themselves): legs[0/1] at the hips (0.72 up),
//  arms[0/1] at the shoulders (±0.47, 1.36), hands 0.55 further down. Number 0
//  is on the -x side: the figure's right hand.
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
}

export type Emote =
  | 'idle' | 'cheer' | 'wave' | 'sad' | 'flex' | 'clap' | 'laugh' | 'point' | 'floss' | 'robot' | 'dab'
  | 'disco' | 'twist' | 'jump' | 'arms' | 'star' | 'dizzy' | 'shock';

const S = Math.sin;
const C = Math.cos;
const P = Math.PI;
const saw = (t: number) => t - Math.floor(t);
const snap = (t: number) => { const k = saw(t); const e = k < 0.3 ? k / 0.3 : 1; return Math.floor(t) + e * e * (3 - 2 * e); };

/** The moves, as a function of time in beats. Arms: x −1.57 = straight ahead, −3.14 = up; z = out to the side. */
export const EMOTES: Record<Emote, (b: number) => Pose> = {
  idle: (b) => ({ a0: [S(b * 0.8) * 0.05, 0.13], a1: [-S(b * 0.8) * 0.05, 0.13], hy: S(b * 0.37) * 0.25, hz: S(b * 0.5) * 0.04, y: 0 }),
  cheer: (b) => ({ a0: [-2.9 + S(b * P * 2) * 0.25, 0.35], a1: [-2.9 - S(b * P * 2) * 0.25, 0.35], y: Math.abs(S(b * P)) * 0.34, l0: [S(b * P) * 0.25, 0.1], l1: [-S(b * P) * 0.25, 0.1], hx: -0.18 }),
  wave: (b) => ({ a0: [-0.1, 2.55 + S(b * P * 2) * 0.35], a1: [0, 0.16], rz: -0.05, hz: 0.1 + S(b * P) * 0.05 }),
  sad: (b) => ({ a0: [0.1, 0.06], a1: [0.1, 0.06], rx: 0.16, hx: 0.42 + S(b * 0.7) * 0.05, y: -0.03 }),
  flex: (b) => ({ a0: [-0.2, 1.75 + S(b * P) * 0.12], a1: [-0.2, 1.75 + S(b * P) * 0.12], ry: S(b * P * 0.5) * 0.4, hx: -0.1, y: Math.abs(S(b * P)) * 0.04 }),
  clap: (b) => ({ a0: [-1.75, -0.25 + Math.abs(S(b * P)) * 0.45], a1: [-1.75, -0.25 + Math.abs(S(b * P)) * 0.45], y: Math.abs(S(b * P)) * 0.06 }),
  laugh: (b) => ({ a0: [-0.9, -0.25], a1: [-0.9, -0.25], rx: 0.18 + S(b * P * 4) * 0.05, hx: -0.25 + S(b * P * 4) * 0.08, y: Math.abs(S(b * P * 4)) * 0.03 }),
  point: (b) => ({ a0: [-1.6, 0.05], a1: [0.1, 0.7], ry: -0.15, y: Math.abs(S(b * P)) * 0.04 }),
  floss: (b) => {
    const s = S(b * P);
    const front = saw(b / 2) < 0.5;
    return { a0: [front ? -0.55 : 0.45, -s * 0.85], a1: [front ? -0.45 : 0.55, s * 0.85], sx: -s * 0.13, rz: s * 0.1, l0: [0, 0.06 + s * 0.1], l1: [0, 0.06 - s * 0.1] };
  },
  robot: (b) => {
    const k = snap(b);
    const q = Math.round(k) % 4;
    const e = [[-1.57, 0.1, 0.1, 0.1], [-1.57, 0.1, -1.57, 0.1], [0, 1.57, -1.57, 0.1], [0, 1.57, 0, 1.57]][q];
    return { a0: [e[0], e[1]], a1: [e[2], e[3]], ry: S(k * P * 0.5) * 0.5, hy: -S(k * P * 0.5) * 0.6, y: (1 - Math.min(1, saw(b) / 0.3)) * 0.05 };
  },
  dab: (b) => {
    const s = Math.floor(b / 2) % 2 ? 1 : -1;
    const k = Math.min(1, saw(b / 2) * 6);
    const up: [number, number] = [-0.5 * k, 0.13 + 2.0 * k];
    const over: [number, number] = [-1.7 * k, 0.13 - 0.95 * k];
    return { a0: s > 0 ? up : over, a1: s > 0 ? over : up, rz: s * 0.16 * k, hx: 0.55 * k, hy: -s * 0.55 * k, l0: [0, 0.18 * k], l1: [0, 0.18 * k], y: -0.05 * k };
  },
  disco: (b) => {
    const u = 0.5 + 0.5 * S(b * P);
    return { a0: [-0.35, 0.3 + u * 2.35], a1: [-0.5, 0.75], sx: S(b * P) * 0.09, rz: -S(b * P) * 0.1, l1: [0, 0.12], l0: [-0.15 * u, 0.08], hy: 0.35 - u * 0.7, y: Math.abs(C(b * P)) * 0.05 };
  },
  twist: (b) => ({ ry: S(b * P) * 0.75, a0: [-1.1 + S(b * P) * 0.4, 0.35], a1: [-1.1 - S(b * P) * 0.4, 0.35], y: -0.08 + Math.abs(S(b * P)) * 0.05, l0: [0.15, 0.12], l1: [-0.15, 0.12], hy: -S(b * P) * 0.5 }),
  jump: (b) => {
    const k = saw(b);
    const y = 4 * k * (1 - k) * 0.75;
    return { y, a0: [-0.4, 0.4 + y * 2.6], a1: [-0.4, 0.4 + y * 2.6], l0: [0, 0.1 + y * 0.55], l1: [0, 0.1 + y * 0.55] };
  },
  arms: (b) => ({ a0: [-0.15, 1.57 + S(b * P) * 0.5], a1: [-0.15, 1.57 - S(b * P) * 0.5], sx: S(b * P) * 0.08, rz: S(b * P) * 0.09, y: Math.abs(S(b * P)) * 0.05 }),
  star: () => ({ a0: [-0.2, 2.35], a1: [-0.2, 2.35], l0: [0, 0.42], l1: [0, 0.42], y: -0.05, hx: -0.15 }),
  dizzy: (b) => ({ rz: S(b * 1.9) * 0.2, rx: C(b * 1.6) * 0.14, hz: S(b * 2.6) * 0.35, a0: [S(b * 2) * 0.3, 0.6], a1: [-S(b * 2) * 0.3, 0.6], sx: S(b * 1.9) * 0.08 }),
  shock: (b) => ({ a0: [-2.3, 0.55 + S(b * 40) * 0.03], a1: [-2.3, 0.55 - S(b * 40) * 0.03], hx: -0.2, y: 0.03, l0: [0, 0.2], l1: [0, 0.2] }),
};

const OUTLINE_VERT = /* glsl */ `
  uniform float uWidth;
  uniform float uPaper;
  void main() {
    // a paper doll is a figure squashed flat, so its edge must be added before the squashing
    vec4 mv = modelViewMatrix * vec4(position + normal * uWidth * uPaper, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    mv.xyz += n * uWidth * (1.0 - uPaper);
    gl_Position = projectionMatrix * mv;
  }
`;
const OUTLINE_FRAG = /* glsl */ `
  uniform vec3 uColor;
  void main() { gl_FragColor = vec4(uColor, 1.0); }
`;

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

export class Figure {
  readonly root = new THREE.Group();
  /** Everything but the ring and the shadow: squash and stretch this. */
  readonly body = new THREE.Group();
  readonly head = new THREE.Group();
  readonly hat = new THREE.Group();
  readonly legs: THREE.Group[] = [];
  readonly arms: THREE.Group[] = [];
  /** Soft dark spot on the ground (shown only without real shadows). Not a child: the games place it. */
  readonly shadow: THREE.Mesh;
  /** Glowing ring in the team's colour around the feet. */
  readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;

  private mats: THREE.Material[] = [];
  private texs: THREE.Texture[] = [];
  private kinds = new Map<Kind, THREE.Material>();
  private face!: THREE.Texture;
  private moving: Moving[] = [];
  private wings: THREE.Object3D[] = [];
  /** How far the wings and the cape have come in their beat (they beat faster the faster it goes, so the clock can't tell). */
  private flap = 0;
  private flutter = 0;
  private flames: THREE.Object3D[] = [];
  private cape: { geo: THREE.BufferGeometry; rest: Float32Array } | null = null;
  private outlines: THREE.Mesh[] = [];
  private outlineMat: THREE.ShaderMaterial | null = null;

  private t = Math.random() * 20;
  private blinkT = 1 + Math.random() * 3;
  private mood_: Mood = 'neutral';
  private moodFor = 0;
  private shown: Mood = 'neutral';
  private emote: Emote | null = null;
  private emoteK = 0;
  private last = new THREE.Vector3(NaN, 0, 0);
  private vel = new THREE.Vector3();
  private sway = new THREE.Vector2();
  private swayV = new THREE.Vector2();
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
    const skin = SKINS[look.skin % SKINS.length];
    const hair = HAIR_COLORS[look.hairColor % HAIR_COLORS.length];
    const mat = (k: Kind) => this.material(k);
    this.root.add(this.body);

    const torso = new Bag();
    const legs = [new Bag(), new Bag()];
    const arms = [new Bag(), new Bag()];
    this.dress(torso, legs, arms, main, teamColor, skin, mat);

    // a scarf in the team's colour: who is with whom must be clear at a glance
    torso.add(ring(0.225, 0.083, 26, 12), (x, _y, z, o) => void o.set(teamColor).multiplyScalar(0.86 + 0.2 * S(Math.atan2(z, x) * 14)), [0, 1.42, 0], [P / 2, 0, 0], [1.05, 1, 1]);
    torso.add(new THREE.BoxGeometry(0.13, 0.36, 0.05, 1, 6, 1), (_x, y, _z, o) => void o.set(teamColor).multiplyScalar(y < 1.08 ? 1.35 : 0.9 + 0.12 * S(y * 60)), [0.17, 1.2, 0.33], [-0.1, 0.2, 0.12]);

    this.body.add(...torso.build(mat));
    if (initial) this.body.add(this.badge(initial, teamColor));
    for (const i of [0, 1]) {
      const hip = new THREE.Group();
      hip.position.set(i ? 0.17 : -0.17, 0.72, 0);
      hip.add(...legs[i].build(mat));
      this.legs.push(hip);
      const sh = new THREE.Group();
      sh.position.set(i ? 0.47 : -0.47, 1.36, 0);
      sh.rotation.z = i ? 0.13 : -0.13;
      sh.add(...arms[i].build(mat));
      this.arms.push(sh);
      this.body.add(hip, sh);
    }

    // ── head ──
    this.head.position.set(0, 1.42, 0);
    this.body.add(this.head);
    const skull = new THREE.Group();
    skull.position.y = 0.42;
    this.head.add(skull);
    const hb = new Bag();
    hb.add(ball(R, 40, 28), skin, [0, 0, 0], [0, 0, 0], [1.02, 1, 0.98], 'skin');
    hb.add(ball(0.052, 12, 10), new THREE.Color(skin).lerp(new THREE.Color('#ff6f6f'), 0.25).getStyle(), [0, -0.035, R * 0.985], [0, 0, 0], [1.1, 0.9, 0.9], 'skin');
    for (const s of [-1, 1]) hb.add(ball(0.09, 14, 10), skin, [s * R * 1.0, -0.01, -0.01], [0, 0, 0], [0.55, 1, 0.8], 'skin');
    addHair(hb, look.hair, hair, look.hat);
    addExtra(hb, look.extra, hair);
    skull.add(...hb.build(mat));

    this.face = faceTexture(look.face, look.extra);
    showMood(this.face, 'neutral');
    this.texs.push(this.face);
    const phi = 1.12;
    const fg = new THREE.SphereGeometry(R * 1.012, 36, 28, P / 2 - phi, phi * 2, P / 2 - 0.86, 1.72);
    const fm = this.keep(new THREE.MeshStandardMaterial({ map: this.face, transparent: true, roughness: 0.55, polygonOffset: true, polygonOffsetFactor: -2, depthWrite: false }));
    const face = new THREE.Mesh(fg, fm);
    face.scale.set(1.02, 1, 0.98);
    face.userData.noShadow = true;
    face.renderOrder = 1;
    skull.add(face);

    const hatBag = new Bag();
    this.moving = addHat(hatBag, look.hat, teamColor, mat);
    for (const o of [...hatBag.build(mat), ...this.moving.map((m) => m.obj)]) this.hat.add(o);
    skull.add(this.hat);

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

  private material(k: Kind): THREE.Material {
    let m = this.kinds.get(k);
    if (!m) {
      if (k === 'glow') m = new THREE.MeshBasicMaterial({ vertexColors: true, color: new THREE.Color(1.9, 1.9, 1.9) });
      else if (k === 'metal') m = new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.85, roughness: 0.24, envMapIntensity: 1.5 });
      else if (k === 'skin') m = withRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }), { color: '#ffd9c8', strength: 0.4, wrap: 0.3 });
      else m = withRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.78 }), { color: '#d8e6ff', strength: 0.42, wrap: 0.16 });
      this.kinds.set(k, m);
      this.mats.push(m);
    }
    return m;
  }

  /** Clothes: the torso, the legs (hip at 0,0,0) and the arms (shoulder at 0,0,0). */
  private dress(torso: Bag, legs: Bag[], arms: Bag[], main: string, team: string, skin: string, mat: (k: Kind) => THREE.Material): void {
    const outfit = this.look.outfit;
    const dark = new THREE.Color(main).multiplyScalar(0.55).getStyle();
    const light = new THREE.Color(main).lerp(new THREE.Color('#ffffff'), 0.55).getStyle();
    let body: Paint = main;
    let sleeve: Paint = main;
    let trousers = '#2c3350';
    let shoes = '#1d1b2a';
    let hands = skin;
    let bodyKind: Kind = 'cloth';
    let legKind: Kind = 'cloth';
    const A = new THREE.Color(main);
    const B = new THREE.Color(light);
    const W = new THREE.Color('#ffffff');
    switch (outfit) {
      case 'striber':
        body = (_x, y, _z, o) => void o.copy(saw(y * 5.6) < 0.5 ? A : W);
        sleeve = (_x, y, _z, o) => void o.copy(saw(y * 5.6 + 0.2) < 0.5 ? A : W);
        break;
      case 'glimmer': {
        // the jacket for the last night of the year: shiny diamonds, and a spark where they meet
        const deep = new THREE.Color(main).multiplyScalar(0.42);
        const [N, UP] = [7, 5.2];
        body = (x, y, z, o) => {
          const u = (Math.atan2(x, z) / P) * N;
          const v = (y - 0.6) * UP * 1.35;
          o.copy((Math.floor((u + v) / 2) + Math.floor((u - v) / 2)) % 2 ? deep : A);
        };
        bodyKind = 'metal';
        trousers = '#1c1c28';
        shoes = '#ffcf3a';
        const wide = (y: number) => 0.1 + (y - 0.78) * 1.5;
        const girth: [number, number][] = [[0.6, 0.0], [0.68, 0.33], [0.82, 0.375], [0.95, 0.385], [1.12, 0.365], [1.28, 0.32], [1.39, 0.24]];
        const r = (y: number) => {
          const i = Math.max(1, girth.findIndex((g) => g[0] >= y));
          return THREE.MathUtils.mapLinear(y, girth[i - 1][0], girth[i][0], girth[i - 1][1], girth[i][1]);
        };
        for (let k = 1; k < 7; k++) {
          const y = 0.6 + k / (UP * 1.35);
          for (let i = 0; i < N * 2; i++) {
            if (y > 1.36 || (i + k) % 2) continue;
            let a = (i / N) * P;
            if (a > P) a -= 2 * P;
            if (Math.abs(a) > wide(y) + 0.2) torso.add(new THREE.OctahedronGeometry(0.02), '#fff6d8', [S(a) * r(y) * 1.02, y, Math.cos(a) * r(y) * 1.0], [0, a, 0], 1, 'glow');
          }
        }
        // a white shirt, black lapels and a gold bow tie
        torso.add(front([[0.384, 0.78], [0.392, 0.95], [0.373, 1.12], [0.329, 1.28], [0.254, 1.385]], wide), '#ffffff');
        for (const q of [-1, 1]) {
          const at = (y: number, out: number): [number, number, number] => [q * S(wide(y) + 0.06) * (r(y) + out), y, Math.cos(wide(y) + 0.06) * (r(y) + out)];
          torso.add(taper([at(0.77, 0.0), at(0.95, 0.012), at(1.14, 0.014), at(1.3, 0.01), at(1.385, 0)], [0.016, 0.04, 0.052, 0.05, 0.03], 8, 18), '#17151f');
          torso.add(cone(0.075, 0.14, 4), '#ffcf3a', [q * 0.07, 1.33, 0.345], [0, 0, (q * P) / 2], [1, 1, 0.5]);
        }
        torso.add(ball(0.034, 10, 8), '#fff0c0', [0, 1.33, 0.37]);
        break;
      }
      case 'smoking':
        body = '#1c1c28';
        torso.add(front([[0.372, 0.86], [0.386, 0.95], [0.369, 1.12], [0.325, 1.28], [0.25, 1.385]], (y) => 0.12 + (y - 0.86) * 0.95), '#ffffff');
        for (const q of [-1, 1]) torso.add(taper([[q * 0.05, 0.86, 0.39], [q * 0.15, 1.06, 0.365], [q * 0.2, 1.25, 0.285], [q * 0.16, 1.36, 0.2]], [0.02, 0.045, 0.05, 0.03], 8, 12), '#34344a');
        sleeve = (_x, y, _z, o) => void o.set(y < -0.44 ? '#ffffff' : '#1c1c28');
        trousers = '#1c1c28';
        for (const s of [-1, 1]) torso.add(cone(0.07, 0.13, 4), main, [s * 0.065, 1.3, 0.385], [0, 0, (s * P) / 2], [1, 1, 0.5]);
        for (const y of [0.92, 1.05]) torso.add(ball(0.02, 8, 6), '#1c1c28', [0, y, 0.385]);
        break;
      case 'kjole': {
        const dots: Paint = (x, y, z, o) => {
          const u = Math.atan2(x, z) * 3.2;
          const v = y * 8.5;
          const d = Math.hypot(saw(u + (Math.floor(v) % 2) * 0.5) - 0.5, saw(v) - 0.5);
          o.copy(d < 0.24 ? W : A);
        };
        body = dots;
        sleeve = main;
        trousers = '#f4e9ee';
        shoes = main;
        torso.add(turned([[0.35, 0.98], [0.42, 0.86], [0.55, 0.64], [0.62, 0.52], [0.6, 0.5], [0.34, 0.86]], 64), dots);
        break;
      }
      case 'helt':
        trousers = dark;
        shoes = '#ffcf3a';
        torso.add(ring(0.355, 0.045, 30, 8), '#ffcf3a', [0, 0.78, 0], [P / 2, 0, 0]);
        torso.add(ball(0.075, 12, 8), '#ffcf3a', [0, 0.78, 0.36], [0, 0, 0], [1.2, 1, 0.5], 'metal');
        this.cape = this.makeCape(team);
        break;
      case 'rumdragt':
        body = (x, y, z, o) => void o.set(Math.abs(y - 0.86) < 0.035 || (z > 0.2 && Math.abs(x) > 0.2 && y > 1.12 && y < 1.2) ? main : '#eef2fa');
        sleeve = (_x, y, _z, o) => void o.set(Math.abs(y + 0.2) < 0.04 ? main : '#eef2fa');
        trousers = '#eef2fa';
        shoes = '#8d98b3';
        hands = main;
        torso.add(new THREE.BoxGeometry(0.52, 0.58, 0.24, 3, 3, 3), '#dbe2f0', [0, 1.12, -0.4]);
        torso.add(new THREE.BoxGeometry(0.2, 0.13, 0.05), '#2b3350', [0, 0.98, 0.37]);
        for (const [x, c] of [[-0.05, '#ff4b5c'], [0, '#ffd02e'], [0.05, '#4ce0a0']] as const) torso.add(ball(0.02, 8, 6), c, [x, 0.98, 0.4], [0, 0, 0], 1, 'glow');
        break;
      case 'dino': {
        torso.add(ball(0.3, 26, 18), (_x, y, _z, o) => void o.set(light).multiplyScalar(saw(y * 9) < 0.14 ? 0.82 : 1), [0, 0.98, 0.115], [0, 0, 0], [0.86, 1.05, 0.95]);
        trousers = main;
        shoes = dark;
        hands = main;
        torso.add(taper([[0, 0.86, -0.24], [0, 0.6, -0.56], [0, 0.36, -0.86], [0, 0.42, -1.16]], [0.27, 0.2, 0.12, 0.015], 16, 20), main);
        for (let i = 0; i < 7; i++) {
          const k = i / 6;
          torso.add(cone(0.1 - k * 0.035, 0.2 - k * 0.06, 4), '#ffd02e', [0, 1.36 - k * 0.68, -0.33 - Math.pow(k, 1.7) * 0.42], [-1.1 - k * 0.4, 0, 0], [0.4, 1, 1]);
        }
        break;
      }
      case 'vinger': {
        body = (_x, y, _z, o) => void o.copy(A).lerp(B, (y - 0.7) * 1.4);
        trousers = dark;
        for (const s of [-1, 1]) {
          const g = new THREE.Group();
          const w = new Bag();
          const shape = (k: number) => (q: THREE.Shape) => {
            q.moveTo(0, 0);
            q.bezierCurveTo(0.12 * k, 0.55 * k, 0.72 * k, 0.72 * k, 0.8 * k, 0.36 * k);
            q.bezierCurveTo(0.84 * k, 0.08 * k, 0.4 * k, 0.0, 0.2 * k, -0.04 * k);
            q.bezierCurveTo(0.55 * k, -0.1 * k, 0.62 * k, -0.5 * k, 0.36 * k, -0.52 * k);
            q.bezierCurveTo(0.14 * k, -0.52 * k, 0.02 * k, -0.24 * k, 0, 0);
          };
          w.add(plate(shape(1.12), 0.02, 0.006), dark, [0, 0, 0], [0, s < 0 ? P : 0, 0]);
          w.add(plate(shape(0.92), 0.034, 0.006), (x, y, _z, o) => void o.copy(A).lerp(B, saw(Math.hypot(x, y) * 3.1)), [s * 0.05, 0.02, 0], [0, s < 0 ? P : 0, 0]);
          for (const [x, y, r] of [[0.52, 0.36, 0.085], [0.32, -0.28, 0.06]]) w.add(cyl(r, r, 0.05, 18), '#ffffff', [s * x, y, 0], [P / 2, 0, 0]);
          g.add(...w.build(mat));
          g.position.set(s * 0.06, 1.16, -0.35);
          g.userData.side = s;
          this.wings.push(g);
          this.body.add(g);
        }
        break;
      }
      case 'jetpack':
        body = (_x, y, _z, o) => void o.copy(Math.abs(y - 1.1) < 0.05 ? B : A);
        for (const s of [-1, 1]) {
          torso.add(pill(0.14, 0.4, 18), '#d8deea', [s * 0.17, 1.12, -0.44], [0, 0, 0], 1, 'metal');
          torso.add(cone(0.14, 0.16, 18), '#ff4b5c', [s * 0.17, 1.49, -0.44]);
          torso.add(cyl(0.11, 0.075, 0.1, 16), '#3a3f55', [s * 0.17, 0.75, -0.44], [0, 0, 0], 1, 'metal');
          const f = new THREE.Group();
          const b = new Bag();
          b.add(cone(0.075, 0.34, 14), '#ff8a1f', [0, -0.17, 0], [P, 0, 0], 1, 'glow');
          b.add(cone(0.042, 0.22, 12), '#fff2b0', [0, -0.11, 0.01], [P, 0, 0], 1, 'glow');
          f.add(...b.build(mat));
          f.position.set(s * 0.17, 0.7, -0.44);
          this.flames.push(f);
          this.body.add(f);
          torso.add(new THREE.BoxGeometry(0.07, 0.66, 0.03), '#2b2f45', [s * 0.2, 1.1, 0.33], [-0.1, 0, -s * 0.08]);
        }
        break;
      case 'overall': {
        const denim = new THREE.Color('#3a62b0');
        body = (x, y, z, o) => void o.copy(y < 0.94 || (z > 0.12 && y < 1.2 && Math.abs(x) < 0.2) ? denim : saw(y * 7) < 0.5 ? A : B);
        sleeve = (_x, y, _z, o) => void o.copy(saw(y * 7) < 0.5 ? A : B);
        trousers = '#3a62b0';
        shoes = '#7a4a24';
        for (const s of [-1, 1]) {
          torso.add(new THREE.BoxGeometry(0.075, 0.36, 0.03), '#3a62b0', [s * 0.16, 1.28, 0.3], [-0.42, 0, 0]);
          torso.add(ball(0.035, 10, 8), '#ffcf3a', [s * 0.16, 1.16, 0.37], [0, 0, 0], [1, 1, 0.5], 'metal');
        }
        torso.add(new THREE.BoxGeometry(0.2, 0.12, 0.03), '#31549a', [0, 1.02, 0.375]);
        break;
      }
      case 'ridder':
        body = '#aeb8cc';
        bodyKind = legKind = 'metal';
        sleeve = '#aeb8cc';
        trousers = '#8f9ab3';
        shoes = '#6d7790';
        hands = '#8f9ab3';
        for (const s of [-1, 1]) torso.add(ball(0.2, 20, 12), '#c6cfe0', [s * 0.42, 1.37, 0], [0, 0, 0], [1, 0.8, 1], 'metal');
        torso.add(plate((q) => {
          q.moveTo(-0.17, 0.2);
          q.lineTo(0.17, 0.2);
          q.lineTo(0.17, 0);
          q.quadraticCurveTo(0.15, -0.16, 0, -0.24);
          q.quadraticCurveTo(-0.15, -0.16, -0.17, 0);
          q.closePath();
        }, 0.03, 0.01), main, [0, 1.1, 0.385], [-0.06, 0, 0]);
        break;
      case 'hoodie':
        torso.add(ring(0.26, 0.11, 26, 12), main, [0, 1.36, -0.1], [P / 2 - 0.5, 0, 0], [1.05, 1, 0.9]);
        torso.add(new THREE.BoxGeometry(0.36, 0.2, 0.06, 2, 2, 2), dark, [0, 0.86, 0.35]);
        for (const s of [-1, 1]) torso.add(pill(0.016, 0.2, 6), '#ffffff', [s * 0.08, 1.2, 0.38], [0.08, 0, 0]);
        break;
    }
    // the round body
    torso.add(turned([[0.0, 0.6], [0.22, 0.61], [0.33, 0.68], [0.375, 0.82], [0.385, 0.95], [0.365, 1.12], [0.32, 1.28], [0.24, 1.39], [0.12, 1.44], [0, 1.45]].flatMap((p, i, a) => {
      // more rows, so painted stripes come out sharp
      const n = a[i + 1];
      return n ? [0, 1, 2, 3].map((k): [number, number] => [THREE.MathUtils.lerp(p[0], n[0], k / 4), THREE.MathUtils.lerp(p[1], n[1], k / 4)]) : [p as [number, number]];
    }), 84), body, [0, 0, 0], [0, 0, 0], [1, 1, 0.98], bodyKind);
    for (const q of [-1, 1]) torso.add(ball(0.135, 16, 12), typeof sleeve === 'function' ? (typeof body === 'function' ? main : body) : sleeve, [q * 0.36, 1.33, 0], [0, 0, 0], [1.25, 0.95, 1], bodyKind);
    for (const i of [0, 1]) {
      legs[i].add(pill(0.142, 0.32, 16), trousers, [0, -0.28, 0], [0, 0, 0], 1, legKind);
      legs[i].add(ball(0.17, 18, 12), shoes, [0, -0.625, 0.075], [0, 0, 0], [0.95, 0.62, 1.42], legKind);
      legs[i].add(cyl(0.165, 0.165, 0.035, 18), '#f4f6fb', [0, -0.7, 0.07], [0, 0, 0], [0.98, 1, 1.42]);
      arms[i].add(new THREE.CapsuleGeometry(0.112, 0.34, 8, 14, 12), sleeve, [0, -0.23, 0], [0, 0, 0], 1, bodyKind);
      arms[i].add(ring(0.095, 0.032, 16, 8), team, [0, -0.45, 0], [P / 2, 0, 0]);
      const hk: Kind = hands === skin ? 'skin' : outfit === 'ridder' ? 'metal' : 'cloth';
      arms[i].add(ball(0.128, 18, 14), hands, [0, -0.56, 0], [0, 0, 0], [1, 1, 0.95], hk);
      arms[i].add(ball(0.052, 10, 8), hands, [(i ? -1 : 1) * 0.07, -0.53, 0.095], [0, 0, 0], [1, 1.35, 1], hk);
    }
  }

  private makeCape(color: string): { geo: THREE.BufferGeometry; rest: Float32Array } {
    const geo = new THREE.PlaneGeometry(1, 1, 8, 9);
    const p = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const u = p.getX(i) * 2; // -1..1
      const v = 0.5 - p.getY(i); // 0 top, 1 bottom
      const w = 0.24 + v * 0.36;
      p.setXYZ(i, u * w, 1.4 - v * 1.02, -0.26 - (1 - u * u) * 0.13 - v * 0.16);
    }
    geo.computeVertexNormals();
    const m = this.keep(withRim(new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide }), { strength: 0.3 }));
    const mesh = new THREE.Mesh(geo, m);
    mesh.castShadow = true;
    this.body.add(mesh);
    return { geo, rest: (p.array as Float32Array).slice() };
  }

  /** The letter on the chest, in the team's colour. */
  private badge(initial: string, color: string): THREE.Mesh {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d')!;
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(64, 64, 60, 0, 7);
    g.fill();
    g.fillStyle = color;
    g.beginPath();
    g.arc(64, 64, 51, 0, 7);
    g.fill();
    g.fillStyle = '#ffffff';
    g.font = `700 76px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(initial.slice(0, 1).toUpperCase(), 64, 70);
    const tex = canvasTexture(c);
    this.texs.push(tex);
    const geo = new THREE.CircleGeometry(0.125, 26);
    const m = new THREE.Mesh(geo, this.keep(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.5, polygonOffset: true, polygonOffsetFactor: -3 })));
    m.position.set(-0.13, 1.17, 0.372);
    m.rotation.set(-0.22, -0.34, 0);
    m.userData.noShadow = true;
    return m;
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
        const o = new THREE.Mesh(m.geometry, this.outlineMat);
        o.userData.noShadow = true;
        o.userData.shared = true;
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
    this.blinkT -= dt;
    if (this.blinkT < 0) this.blinkT = 1.8 + Math.random() * 3.4;
    const canBlink = this.mood_ === 'neutral' || this.mood_ === 'sad' || this.mood_ === 'angry' || this.mood_ === 'wow' || this.mood_ === 'stern' || this.mood_ === 'smug';
    const m: Mood = this.blinkT < 0.11 && canBlink ? 'blink' : this.mood_;
    if (m !== this.shown) {
      this.shown = m;
      showMood(this.face, m);
    }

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
    for (const x of this.moving) x.update(t, dt);
    this.flap += dt * (5 + Math.min(10, this.vel.length() / scale));
    for (const w of this.wings) {
      const s = w.userData.side as number;
      w.rotation.y = s * (0.5 + S(this.flap) * 0.42);
    }
    for (const f of this.flames) f.scale.set(1, 0.5 + 0.25 * S(t * 31) * S(t * 17) + Math.min(1.1, this.vel.length() * 0.13 / scale), 1);
    if (this.cape) this.wave(ahead, rise, dt);
  }

  private wave(ahead: number, rise: number, dt: number): void {
    const { geo, rest } = this.cape!;
    const p = geo.attributes.position as THREE.BufferAttribute;
    const lift = THREE.MathUtils.clamp(ahead * 0.085 - rise * 0.03, -0.05, 1.05);
    this.flutter += dt * (4 + lift * 9);
    for (let i = 0; i < p.count; i++) {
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

  dispose(): void {
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.shared) m.geometry.dispose();
    });
    this.shadow.geometry.dispose();
    for (const t of this.texs) t.dispose();
    for (const m of this.mats) m.dispose();
  }
}

/** A curved front piece (a shirt front): profile as in turned(), `half` = half its angle at a height. */
function front(pts: [number, number][], half: (y: number) => number): THREE.BufferGeometry {
  const n = 14;
  const rows: [number, number][] = [];
  pts.forEach((p, i) => {
    const q = pts[i + 1];
    if (!q) rows.push(p);
    else for (let k = 0; k < 4; k++) rows.push([THREE.MathUtils.lerp(p[0], q[0], k / 4), THREE.MathUtils.lerp(p[1], q[1], k / 4)]);
  });
  const g = new THREE.PlaneGeometry(1, 1, n, rows.length - 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [r, y] = rows[rows.length - 1 - Math.floor(i / (n + 1))];
    const a = p.getX(i) * 2 * half(y);
    p.setXYZ(i, Math.sin(a) * (r + 0.006), y, Math.cos(a) * (r + 0.006));
  }
  g.computeVertexNormals();
  return g;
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


