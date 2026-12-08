import * as THREE from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, type TeamId } from '../config.ts';
import { TEAM_IDS, otherTeam } from '../engine/state.ts';
import { Kurt3D } from '../engine/kurt3d.ts';
import { FONT_FUN, canvasTexture } from '../engine/textures.ts';
import { clamp, ease, lerp, rand } from '../engine/util.ts';
import type { Timeline } from '../engine/tween.ts';
import type { World3D } from '../engine/world.ts';
import type { UpgradeId } from '../content/shop.ts';

// ═══════════════════════════════════════════════════════════════════════════
//  BUMPERBOLD – the ice rink of the finale. 3D models + a small 2D physics
//  simulation (everything slides on the x/z plane). Used by both the shop
//  (as a showroom) and the game itself.
// ═══════════════════════════════════════════════════════════════════════════

/** Half length of the rink (x). */
export const HL = 16;
/** Half width of the rink (z). */
export const HW = 9.5;
const CR = 3.5;
const WALL_H = 1.0;
const WALL_T = 0.45;
/** Normal goal width (before fair-play factors and upgrades). */
const GOAL_W = 6.2;
const GOAL_MAX = 11.4;
const GOAL_D = 2.6;
const GOAL_H = 2.7;
const POST_R = 0.16;
export const POD_R = 1.0;
export const BALL_R = 1.15;
/** Which end each team defends: the kids the left goal, the parents the right one. */
export const SIDE: Record<TeamId, 1 | -1> = { kids: -1, adults: 1 };

const MAX_V = 8.6;
const ACCEL = 3.4;
const GLIDE = 0.8;
const DASH_V = 10.5;
const DASH_T = 0.32;
const FREEZE_T = 3;
const SNOWMAN_X = HL - 2.7;
const SNOWMAN_R = 0.85;
const KEEPER_X = HL - 0.95;
const KEEPER_R = 0.78;
const KEEPER_V = 5.4;
/** No parking in front of your own goal: after this long in the crease, the car is zapped out. */
const CREASE_R = 3.6;
const CREASE_MAX = 1.2;
const CREASE_KICK = 12;
const CREASE_STUN = 1.1;
/** The ice curves up a little along the boards (this far in), so a slow ball rolls back out. */
const EDGE = 1.3;
const EDGE_PUSH = 4.5;
const FONT_EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

/** What a team's upgrades (and Kurt's fair-play rules) do to the game. */
export interface TeamMods {
  speed: number;
  dashCd: number;
  turbo: boolean;
  big: boolean;
  cannon: boolean;
  freeze: boolean;
  snowman: boolean;
  keeper: boolean;
  hat: boolean;
  /** Width of the goal this team defends. */
  goalW: number;
}

export function teamMods(team: TeamId, own: ReadonlySet<UpgradeId>, theirs: ReadonlySet<UpgradeId>): TeamMods {
  const turbo = own.has('turbo');
  return {
    speed: CONFIG.fairness.podSpeed[team] * (turbo ? 1.25 : 1),
    dashCd: turbo ? 0.85 : 1.5,
    turbo,
    big: own.has('big'),
    cannon: own.has('cannon'),
    freeze: own.has('freeze'),
    snowman: own.has('snowman'),
    keeper: own.has('keeper'),
    hat: own.has('hat'),
    goalW: Math.min(GOAL_MAX, GOAL_W * CONFIG.fairness.goalWidth[team] * (theirs.has('biggoal') ? 1.55 : 1)),
  };
}

export interface Controls {
  x: number;
  y: number;
  /** A was pressed this frame. */
  dash: boolean;
}

export type HitKind = 'bump' | 'kick' | 'cannon' | 'wall' | 'post' | 'dash' | 'land' | 'save' | 'zap';

export interface ArenaEvents {
  /** The ball crossed a goal line. `scorer` is the team that gets the goal. */
  goal?: (scorer: TeamId) => void;
  hit?: (kind: HitKind, strength: number, team: TeamId | null) => void;
}

interface Body {
  pos: THREE.Vector2;
  vel: THREE.Vector2;
  r: number;
  m: number;
}

export interface Pod extends Body {
  team: TeamId;
  yaw: number;
  dashT: number;
  cooldown: number;
  frozen: number;
  thrust: number;
  /** Seconds spent parked in front of the team's own goal. */
  crease: number;
  /** Seconds left of being towed away (spinning, no steering) after parking in the crease. */
  stun: number;
  view: PodView;
}

interface Ball extends Body {
  y: number;
  vy: number;
  live: boolean;
  dropping: boolean;
  mesh: THREE.Mesh;
}

interface Keeper {
  kurt: Kurt3D;
  z: number;
  vz: number;
  on: boolean;
  show: number;
}

const hex = (c: string) => new THREE.Color(c);

// ───────────────────────────── textures ─────────────────────────────

/** The painted ice: lines, goal creases, frost and scratches (transparent where there is no paint). */
function paintTexture(): THREE.CanvasTexture {
  const S = 64;
  const W = HL * 2 * S;
  const H = HW * 2 * S;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  const X = (x: number) => (x + HL) * S;
  const Y = (z: number) => (z + HW) * S;
  const kc = CONFIG.teams.kids.color;
  const ac = CONFIG.teams.adults.color;

  g.save();
  g.beginPath();
  g.roundRect(0, 0, W, H, CR * S);
  g.clip();
  // frost piled up along the boards
  g.filter = 'blur(26px)';
  g.strokeStyle = 'rgba(225, 238, 255, 0.55)';
  g.lineWidth = 2.2 * S;
  g.beginPath();
  g.roundRect(0, 0, W, H, CR * S);
  g.stroke();
  g.filter = 'none';
  // skate scratches
  for (let i = 0; i < 320; i++) {
    g.strokeStyle = `rgba(215, 232, 255, ${rand(0.025, 0.08).toFixed(3)})`;
    g.lineWidth = rand(1, 2.6);
    g.beginPath();
    const a = rand(0, Math.PI * 2);
    g.arc(rand(0, W), rand(0, H), rand(80, 700), a, a + rand(0.15, 0.8));
    g.stroke();
  }
  // goal creases
  for (const [x, col] of [[-HL, kc], [HL, ac]] as const) {
    g.fillStyle = col;
    g.globalAlpha = 0.26;
    g.beginPath();
    g.arc(X(x), Y(0), 3.6 * S, 0, Math.PI * 2);
    g.fill();
    g.globalAlpha = 0.9;
    g.strokeStyle = col;
    g.lineWidth = 0.12 * S;
    g.stroke();
  }
  // team lines
  g.globalAlpha = 0.8;
  for (const [x, col] of [[-5.6, kc], [5.6, ac]] as const) {
    g.fillStyle = col;
    g.fillRect(X(x) - 0.13 * S, 0, 0.26 * S, H);
  }
  // face-off spots
  for (const [x, col] of [[-10.5, kc], [10.5, ac]] as const) {
    for (const z of [-4.6, 4.6]) {
      g.strokeStyle = col;
      g.lineWidth = 0.1 * S;
      g.beginPath();
      g.arc(X(x), Y(z), 1.6 * S, 0, Math.PI * 2);
      g.stroke();
      g.fillStyle = col;
      g.beginPath();
      g.arc(X(x), Y(z), 0.3 * S, 0, Math.PI * 2);
      g.fill();
    }
  }
  // centre line + circle with next year in it
  g.globalAlpha = 0.85;
  g.fillStyle = '#ffffff';
  g.fillRect(X(0) - 0.1 * S, 0, 0.2 * S, H);
  g.strokeStyle = '#ffffff';
  g.lineWidth = 0.13 * S;
  g.beginPath();
  g.arc(X(0), Y(0), 3.4 * S, 0, Math.PI * 2);
  g.stroke();
  g.globalAlpha = 0.6;
  g.fillStyle = '#ffd23f';
  g.font = `700 ${1.7 * S}px ${FONT_FUN}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(String(CONFIG.nextYear), X(0), Y(0) + 0.1 * S);
  g.restore();
  const tex = canvasTexture(c);
  tex.anisotropy = 16;
  return tex;
}

const ADS = [
  `GODT NYTÅR ${CONFIG.nextYear}`,
  'KURT-COLA · 0 % SUKKER · 100 % KODE',
  'SKYD DET GAMLE ÅR UD!',
  'AI-PØLSER · NU MED KETCHUP.EXE',
  'ROBOT-REJSER: MÅNEN TUR/RETUR',
  'BUMPERBOLD-FINALEN',
];
const AD_COLORS = ['#ffd23f', '#ff4d8d', '#3ddcff', '#4ce0a0', '#ff9f1c', '#c08bff'];
/** One texture repeat covers this much wall (metres). */
const AD_LEN = 32;

/** The advertising boards along the rink. */
function adTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 4096;
  c.height = 128;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 128);
  grad.addColorStop(0, '#f4f7ff');
  grad.addColorStop(0.12, '#f4f7ff');
  grad.addColorStop(0.13, '#0d0b2e');
  grad.addColorStop(0.87, '#15124a');
  grad.addColorStop(0.88, '#f4f7ff');
  grad.addColorStop(1, '#f4f7ff');
  g.fillStyle = grad;
  g.fillRect(0, 0, 4096, 128);
  g.font = `700 54px ${FONT_FUN}`;
  g.textBaseline = 'middle';
  const widths = ADS.map((a) => g.measureText(a).width);
  const gap = (4096 - widths.reduce((a, b) => a + b, 0)) / ADS.length;
  let x = gap / 2;
  ADS.forEach((a, i) => {
    g.fillStyle = AD_COLORS[i % AD_COLORS.length];
    g.fillText(a, x, 66);
    x += widths[i] + gap;
    g.fillStyle = '#ffffff';
    g.fillText('★', x - gap / 2 - 18, 64);
  });
  const tex = canvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  return tex;
}

function netTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  g.strokeStyle = 'rgba(255,255,255,0.95)';
  g.lineWidth = 5;
  g.strokeRect(0, 0, 64, 64);
  const t = canvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A soft round glow (white; tint it with the material colour). */
function glowTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  const r = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  r.addColorStop(0, 'rgba(255,255,255,1)');
  r.addColorStop(0.35, 'rgba(255,255,255,0.45)');
  r.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = r;
  g.fillRect(0, 0, 128, 128);
  return canvasTexture(c);
}

function emojiTexture(emoji: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const g = c.getContext('2d')!;
  g.font = `100px ${FONT_EMOJI}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillText(emoji, 64, 72);
  return canvasTexture(c);
}

/** "2026" – the old year, which has to be pushed out. */
function ballTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 512;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 512);
  grad.addColorStop(0, '#fff1b8');
  grad.addColorStop(0.5, '#ffc93c');
  grad.addColorStop(1, '#d98a12');
  g.fillStyle = grad;
  g.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 90; i++) {
    g.fillStyle = ['#ff4d8d', '#3ddcff', '#ffffff', '#4ce0a0'][i % 4];
    g.globalAlpha = 0.85;
    g.beginPath();
    g.arc(rand(0, 1024), rand(60, 452), rand(4, 9), 0, Math.PI * 2);
    g.fill();
  }
  g.globalAlpha = 1;
  g.font = `700 150px ${FONT_FUN}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.lineJoin = 'round';
  for (const x of [256, 768]) {
    g.strokeStyle = '#5a2a00';
    g.lineWidth = 18;
    g.strokeText(String(CONFIG.year), x, 262);
    g.fillStyle = '#ffffff';
    g.fillText(String(CONFIG.year), x, 262);
  }
  return canvasTexture(c);
}

// ───────────────────────────── the ice ─────────────────────────────

const ICE_VERT = /* glsl */ `
uniform mat4 textureMatrix;
varying vec4 vRefl;
varying vec2 vUv;
varying vec3 vWorld;
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vUv = uv;
  vRefl = textureMatrix * vec4(position, 1.0);
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vWorld = wp.xyz;
  gl_Position = projectionMatrix * viewMatrix * wp;
  #include <logdepthbuf_vertex>
}`;

const ICE_FRAG = /* glsl */ `
uniform vec3 color;
uniform sampler2D tDiffuse;
uniform sampler2D tPaint;
uniform float uMirror;
uniform float uFlash;
uniform vec3 uFlashCol;
uniform vec4 uGlow[5];
uniform vec3 uGlowCol[5];
varying vec4 vRefl;
varying vec2 vUv;
varying vec3 vWorld;
#include <logdepthbuf_pars_fragment>

float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
float noise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  f = f * f * (3.0 - 2.0 * f);
  return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + 1.0), f.x), f.y);
}

void main() {
  #include <logdepthbuf_fragment>
  float n = noise(vWorld.xz * 0.8) * 0.6 + noise(vWorld.xz * 3.1) * 0.4;
  vec3 col = mix(vec3(0.010, 0.026, 0.060), vec3(0.030, 0.070, 0.130), n);
  if (uMirror > 0.5) {
    // slightly uneven ice: wobble + blur the mirror image a little
    vec2 wob = vec2(noise(vWorld.xz * 1.7 + 7.0), noise(vWorld.xz * 1.7 - 3.0)) - 0.5;
    vec4 rc = vRefl;
    rc.xy += wob * 0.012 * rc.w;
    float b = 0.0035 * rc.w;
    vec3 refl = texture2DProj(tDiffuse, rc).rgb * 0.4;
    refl += texture2DProj(tDiffuse, rc + vec4(b, 0.0, 0.0, 0.0)).rgb * 0.15;
    refl += texture2DProj(tDiffuse, rc - vec4(b, 0.0, 0.0, 0.0)).rgb * 0.15;
    refl += texture2DProj(tDiffuse, rc + vec4(0.0, b, 0.0, 0.0)).rgb * 0.15;
    refl += texture2DProj(tDiffuse, rc - vec4(0.0, b, 0.0, 0.0)).rgb * 0.15;
    // soft knee: fireworks in the sky must not turn the whole rink white
    float m = max(max(refl.r, refl.g), refl.b);
    if (m > 0.6) refl *= (0.6 + (m - 0.6) / (1.0 + (m - 0.6) * 1.5)) / m;
    vec3 V = normalize(cameraPosition - vWorld);
    float fres = 0.3 + 0.55 * pow(1.0 - clamp(V.y, 0.0, 1.0), 3.0);
    col += refl * fres * (0.75 + 0.35 * n);
  }
  // pools of light under the cars and the ball
  for (int i = 0; i < 5; i++) {
    vec2 d = vWorld.xz - uGlow[i].xy;
    col += uGlowCol[i] * uGlow[i].w * exp(-dot(d, d) / (uGlow[i].z * uGlow[i].z));
  }
  vec4 paint = texture2D(tPaint, vUv);
  col = mix(col, paint.rgb * (0.5 + 0.4 * n), paint.a);
  col += uFlashCol * uFlash;
  gl_FragColor = vec4(col, 1.0);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function roundRectShape(hl: number, hw: number, r: number): THREE.Shape {
  const s = new THREE.Shape();
  s.moveTo(-hl + r, -hw);
  s.lineTo(hl - r, -hw);
  s.absarc(hl - r, -hw + r, r, -Math.PI / 2, 0, false);
  s.lineTo(hl, hw - r);
  s.absarc(hl - r, hw - r, r, 0, Math.PI / 2, false);
  s.lineTo(-hl + r, hw);
  s.absarc(-hl + r, hw - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-hl, -hw + r);
  s.absarc(-hl + r, -hw + r, r, Math.PI, Math.PI * 1.5, false);
  return s;
}

// ───────────────────────────── walls ─────────────────────────────

interface PathPt {
  x: number;
  z: number;
  /** Inward normal (into the rink). */
  nx: number;
  nz: number;
}

/** One long side of the boards, from the right goal post round to the left one. s = -1 far side, 1 near side. */
function boardPath(s: 1 | -1, gR: number, gL: number): PathPt[] {
  const pts: PathPt[] = [];
  const e = HW - CR;
  pts.push({ x: HL, z: s * gR, nx: -1, nz: 0 }, { x: HL, z: s * e, nx: -1, nz: 0 });
  const N = 14;
  for (let i = 1; i <= N; i++) {
    const a = (i / N) * (Math.PI / 2);
    pts.push({ x: HL - CR + Math.cos(a) * CR, z: s * (e + Math.sin(a) * CR), nx: -Math.cos(a), nz: -s * Math.sin(a) });
  }
  pts.push({ x: -(HL - CR), z: s * HW, nx: 0, nz: -s });
  for (let i = 1; i <= N; i++) {
    const a = Math.PI / 2 + (i / N) * (Math.PI / 2);
    pts.push({ x: -(HL - CR) + Math.cos(a) * CR, z: s * (e + Math.sin(a) * CR), nx: -Math.cos(a), nz: -s * Math.sin(a) });
  }
  pts.push({ x: -HL, z: s * gL, nx: 1, nz: 0 });
  return pts;
}

/** Tiny helper for hand-built geometry (keeps the winding pointing along a given normal). */
class Geo {
  pos: number[] = [];
  nor: number[] = [];
  uv: number[] = [];
  col: number[] = [];
  idx: number[] = [];
  v(x: number, y: number, z: number, nx: number, ny: number, nz: number, u = 0, w = 0, c?: THREE.Color): number {
    this.pos.push(x, y, z);
    this.nor.push(nx, ny, nz);
    this.uv.push(u, w);
    if (c) this.col.push(c.r, c.g, c.b);
    return this.pos.length / 3 - 1;
  }
  /** Quad a-b-c-d (in order round the edge) facing along n. */
  quad(a: number, b: number, c: number, d: number, nx: number, ny: number, nz: number): void {
    const p = this.pos;
    const ux = p[b * 3] - p[a * 3], uy = p[b * 3 + 1] - p[a * 3 + 1], uz = p[b * 3 + 2] - p[a * 3 + 2];
    const vx = p[c * 3] - p[a * 3], vy = p[c * 3 + 1] - p[a * 3 + 1], vz = p[c * 3 + 2] - p[a * 3 + 2];
    const fx = uy * vz - uz * vy, fy = uz * vx - ux * vz, fz = ux * vy - uy * vx;
    if (fx * nx + fy * ny + fz * nz >= 0) this.idx.push(a, b, c, a, c, d);
    else this.idx.push(a, c, b, a, d, c);
  }
  build(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.uv, 2));
    if (this.col.length) g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    g.setIndex(this.idx);
    return g;
  }
}

// ───────────────────────────── pieces ─────────────────────────────

/** A team's bumper car: a candy-coloured hover saucer with a glass dome and a driver. */
class PodView {
  readonly root = new THREE.Group();
  readonly tilt = new THREE.Group();
  readonly light: THREE.PointLight;
  private flames: THREE.Mesh[] = [];
  private glow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private ring: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private ice: THREE.Mesh<THREE.BoxGeometry, THREE.MeshPhysicalMaterial>;
  readonly parts: Record<'hat' | 'turbo' | 'cannon' | 'freeze', THREE.Object3D>;
  private ringBase: THREE.Color;
  scale = 1;
  iceAmt = 0;

  constructor(team: TeamId, glowTex: THREE.Texture) {
    const col = hex(CONFIG.teams[team].color);
    this.root.add(this.tilt);
    const body = new THREE.Mesh(
      new THREE.LatheGeometry(
        [[0, 0.14], [0.8, 0.15], [0.96, 0.24], [1.0, 0.35], [0.96, 0.46], [0.84, 0.54], [0.6, 0.6], [0.001, 0.62]].map(
          ([x, y]) => new THREE.Vector2(x, y),
        ),
        48,
      ),
      new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.3, metalness: 0.25, clearcoat: 1, clearcoatRoughness: 0.12 }),
    );
    const rubber = new THREE.Mesh(
      new THREE.TorusGeometry(1.0, 0.15, 12, 48),
      new THREE.MeshStandardMaterial({ color: '#1b1a2c', roughness: 0.55, metalness: 0.1 }),
    );
    rubber.rotation.x = Math.PI / 2;
    rubber.position.y = 0.33;
    this.ringBase = col.clone().multiplyScalar(2.6);
    this.ring = new THREE.Mesh(new THREE.TorusGeometry(1.04, 0.035, 8, 64), new THREE.MeshBasicMaterial({ color: this.ringBase.clone() }));
    this.ring.rotation.x = Math.PI / 2;
    this.ring.position.y = 0.47;
    const dome = new THREE.Mesh(
      new THREE.SphereGeometry(0.52, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2),
      new THREE.MeshPhysicalMaterial({
        color: '#cfe9ff',
        transparent: true,
        opacity: 0.3,
        roughness: 0.05,
        clearcoat: 1,
        depthWrite: false,
      }),
    );
    dome.position.y = 0.58;
    dome.renderOrder = 3;
    const driver = new THREE.Sprite(new THREE.SpriteMaterial({ map: emojiTexture(CONFIG.teams[team].emoji), depthWrite: false }));
    driver.scale.setScalar(0.66);
    driver.position.y = 0.88;
    driver.renderOrder = 2;
    const lampMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.9, 2.4) });
    const lampGeo = new THREE.SphereGeometry(0.075, 10, 6);
    for (const z of [-0.33, 0.33]) {
      const l = new THREE.Mesh(lampGeo, lampMat);
      l.position.set(0.9, 0.42, z);
      this.tilt.add(l);
    }
    const flameMat = new THREE.MeshBasicMaterial({
      color: new THREE.Color(3, 1.5, 0.4),
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    const flameGeo = new THREE.ConeGeometry(0.13, 0.7, 10);
    flameGeo.translate(0, 0.35, 0);
    flameGeo.rotateZ(Math.PI / 2);
    for (const z of [-0.3, 0.3]) {
      const f = new THREE.Mesh(flameGeo, flameMat);
      f.position.set(-0.92, 0.36, z);
      this.flames.push(f);
      this.tilt.add(f);
    }
    // under-glow on the ice
    this.glow = new THREE.Mesh(
      new THREE.CircleGeometry(1.8, 32),
      new THREE.MeshBasicMaterial({
        map: glowTex,
        color: col.clone().multiplyScalar(1.2),
        transparent: true,
        opacity: 0.6,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = 0.05;
    this.light = new THREE.PointLight(col, 7, 9, 1.5);
    this.light.position.y = 1.1;
    this.ice = new THREE.Mesh(
      new THREE.BoxGeometry(2.5, 1.6, 2.5),
      new THREE.MeshPhysicalMaterial({
        color: '#c4ecff',
        transparent: true,
        opacity: 0.55,
        roughness: 0.12,
        clearcoat: 1,
        emissive: '#3aa0ff',
        emissiveIntensity: 0.35,
        depthWrite: false,
      }),
    );
    this.ice.position.y = 0.75;
    this.ice.visible = false;
    this.ice.renderOrder = 4;
    this.tilt.add(body, rubber, this.ring, dome, driver);
    this.root.add(this.glow, this.light, this.ice);

    // upgrade parts (hidden until bought)
    const gold = new THREE.MeshStandardMaterial({ color: '#ffcc33', metalness: 1, roughness: 0.22, emissive: '#5a3a00', emissiveIntensity: 0.6 });
    const hat = new THREE.Group();
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.25, 0.27, 0.42, 24), gold);
    crown.position.y = 0.21;
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.44, 0.44, 0.04, 28), gold);
    const band = new THREE.Mesh(
      new THREE.CylinderGeometry(0.275, 0.275, 0.09, 24),
      new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.5 }),
    );
    band.position.y = 0.07;
    hat.add(crown, brim, band);
    hat.position.set(0, 1.08, 0);
    hat.rotation.z = -0.18;
    const metal = new THREE.MeshStandardMaterial({ color: '#d7dcef', metalness: 0.9, roughness: 0.25 });
    const turbo = new THREE.Group();
    const red = new THREE.MeshStandardMaterial({ color: '#ff3b3b', metalness: 0.4, roughness: 0.3, emissive: '#600000' });
    for (const z of [-0.5, 0.5]) {
      const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.2, 0.8, 16), red);
      tube.rotation.z = Math.PI / 2;
      tube.position.set(-0.55, 0.66, z);
      const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.14, 0.18, 16), metal);
      nozzle.rotation.z = Math.PI / 2;
      nozzle.position.set(-1.02, 0.66, z);
      const f = new THREE.Mesh(flameGeo, flameMat);
      f.position.set(-1.1, 0.66, z);
      f.scale.setScalar(1.6);
      this.flames.push(f);
      turbo.add(tube, nozzle, f);
    }
    const cannon = new THREE.Group();
    const barrel = new THREE.Mesh(
      new THREE.CylinderGeometry(0.13, 0.17, 0.75, 16),
      new THREE.MeshStandardMaterial({ color: '#2a2d3e', metalness: 0.8, roughness: 0.35 }),
    );
    barrel.rotation.z = -Math.PI / 2;
    barrel.position.set(0.95, 0.62, 0);
    const muzzle = new THREE.Mesh(new THREE.TorusGeometry(0.15, 0.05, 8, 20), gold);
    muzzle.rotation.y = Math.PI / 2;
    muzzle.position.set(1.32, 0.62, 0);
    cannon.add(barrel, muzzle);
    const freeze = new THREE.Group();
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.55, 6), metal);
    stick.position.y = 0.28;
    const crystal = new THREE.Mesh(
      new THREE.OctahedronGeometry(0.2),
      new THREE.MeshStandardMaterial({ color: '#bff6ff', emissive: '#3ddcff', emissiveIntensity: 1.6, roughness: 0.1 }),
    );
    crystal.position.y = 0.62;
    freeze.add(stick, crystal);
    freeze.position.set(-0.45, 0.62, -0.42);
    this.parts = { hat, turbo, cannon, freeze };
    for (const p of Object.values(this.parts)) {
      p.visible = false;
      this.tilt.add(p);
    }
  }

  /** Show/hide an upgrade part (with a little pop). */
  setPart(id: keyof PodView['parts'], on: boolean): void {
    const p = this.parts[id];
    if (on && !p.visible) {
      p.visible = true;
      p.userData.pop = 0;
    } else if (!on) p.visible = false;
  }

  update(pod: Pod, dt: number, t: number): void {
    this.root.position.set(pod.pos.x, 0, pod.pos.y);
    this.root.scale.setScalar(this.scale);
    this.tilt.rotation.set(0, pod.yaw, 0);
    // lean into the motion
    const sp = pod.vel.length();
    this.tilt.rotation.z = clamp(-pod.thrust * 0.12 - Math.min(sp, 12) * 0.006, -0.25, 0.25) * (pod.frozen > 0 ? 0 : 1);
    this.tilt.position.y = 0.08 + Math.sin(t * 3.1 + pod.pos.x) * 0.05;
    const flicker = 0.75 + Math.random() * 0.5;
    const thrust = pod.frozen > 0 ? 0 : Math.max(pod.thrust, pod.dashT > 0 ? 1.6 : 0);
    for (const f of this.flames) f.scale.x = Math.max(0.001, thrust * flicker) * (f.parent === this.tilt ? 1 : 1.6);
    const dash = pod.dashT > 0 ? 1 : 0;
    this.glow.material.opacity = 0.45 + dash * 0.5 + Math.sin(t * 5) * 0.05;
    this.glow.scale.setScalar(1 + dash * 0.4);
    const ready = pod.cooldown <= 0 && pod.frozen <= 0;
    this.ring.material.color.copy(this.ringBase).multiplyScalar(ready ? 1 + 0.25 * Math.sin(t * 8) : 0.35);
    // frozen solid
    this.iceAmt += ((pod.frozen > 0 ? 1 : 0) - this.iceAmt) * (1 - Math.exp(-dt * 12));
    this.ice.visible = this.iceAmt > 0.02;
    this.ice.scale.setScalar(Math.max(0.001, ease.outBack(clamp(this.iceAmt))));
    this.ice.rotation.y = pod.yaw;
    for (const p of Object.values(this.parts)) {
      if (!p.visible || p.userData.pop === undefined) continue;
      p.userData.pop = Math.min(1, (p.userData.pop as number) + dt * 2.5);
      p.scale.setScalar(Math.max(0.001, ease.outBack(p.userData.pop as number)));
    }
  }
}

/** A goal: glowing posts, a net and a fireworks battery on top. Built so the width can change. */
class GoalView {
  readonly root = new THREE.Group();
  private posts: THREE.Mesh[] = [];
  private backPosts: THREE.Mesh[] = [];
  private bars: THREE.Mesh[] = [];
  private sideBars: THREE.Mesh[] = [];
  private nets: { back: THREE.Mesh; roof: THREE.Mesh; sides: THREE.Mesh[] };
  private mortars: THREE.Mesh[] = [];
  private plank: THREE.Mesh;
  private field: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private frameMat: THREE.MeshStandardMaterial;
  w = GOAL_W;
  flash = 0;

  constructor(readonly team: TeamId, netTex: THREE.Texture) {
    const col = hex(CONFIG.teams[team].color);
    this.frameMat = new THREE.MeshStandardMaterial({ color: col, emissive: col, emissiveIntensity: 1.5, roughness: 0.3, metalness: 0.4 });
    const postGeo = new THREE.CylinderGeometry(POST_R, POST_R, 1, 14);
    postGeo.translate(0, 0.5, 0);
    const barGeo = new THREE.CylinderGeometry(POST_R, POST_R, 1, 14);
    for (let i = 0; i < 2; i++) {
      const p = new THREE.Mesh(postGeo, this.frameMat);
      p.scale.y = GOAL_H;
      this.posts.push(p);
      const b = new THREE.Mesh(postGeo, this.frameMat);
      b.scale.set(0.6, GOAL_H * 0.92, 0.6);
      b.position.x = GOAL_D;
      this.backPosts.push(b);
      // bar from the front post to the back post (along +x)
      const sb = new THREE.Mesh(postGeo, this.frameMat);
      sb.rotation.z = -Math.PI / 2;
      sb.scale.set(0.6, GOAL_D, 0.6);
      sb.position.y = GOAL_H * 0.96;
      this.sideBars.push(sb);
    }
    for (let i = 0; i < 2; i++) {
      // crossbar (front) and back bar, along z
      const bar = new THREE.Mesh(barGeo, this.frameMat);
      bar.rotation.x = Math.PI / 2;
      bar.position.set(i === 0 ? 0 : GOAL_D, i === 0 ? GOAL_H : GOAL_H * 0.92, 0);
      if (i === 1) bar.scale.set(0.6, 1, 0.6);
      this.bars.push(bar);
    }
    const netMat = (rep: THREE.Texture) =>
      new THREE.MeshBasicMaterial({
        map: rep,
        color: col.clone().lerp(new THREE.Color('#ffffff'), 0.55),
        transparent: true,
        opacity: 0.6,
        side: THREE.DoubleSide,
        depthWrite: false,
      });
    const plane = new THREE.PlaneGeometry(1, 1);
    const back = new THREE.Mesh(plane, netMat(netTex.clone()));
    back.rotation.y = Math.PI / 2;
    back.position.set(GOAL_D, GOAL_H * 0.46, 0);
    const roof = new THREE.Mesh(plane, netMat(netTex.clone()));
    roof.rotation.x = -Math.PI / 2;
    roof.position.set(GOAL_D / 2, GOAL_H * 0.94, 0);
    const sideTex = netTex.clone();
    sideTex.repeat.set(GOAL_D / 0.3, GOAL_H / 0.3);
    const sides = [0, 1].map(() => {
      const m = new THREE.Mesh(plane, netMat(sideTex));
      m.scale.set(GOAL_D, GOAL_H * 0.94, 1);
      m.position.set(GOAL_D / 2, GOAL_H * 0.47, 0);
      return m;
    });
    this.nets = { back, roof, sides };
    // the fireworks battery on the roof
    this.plank = new THREE.Mesh(
      new THREE.BoxGeometry(1, 0.32, 0.9),
      new THREE.MeshStandardMaterial({ color: '#c8102e', roughness: 0.5, emissive: '#3a0008' }),
    );
    this.plank.position.set(GOAL_D * 0.55, GOAL_H + 0.16, 0);
    const tubeMat = new THREE.MeshStandardMaterial({ color: '#ffd23f', roughness: 0.4, metalness: 0.2 });
    const tubeGeo = new THREE.CylinderGeometry(0.17, 0.17, 0.55, 14, 1, true);
    for (let i = 0; i < 5; i++) {
      const m = new THREE.Mesh(tubeGeo, tubeMat);
      m.position.set(GOAL_D * 0.55, GOAL_H + 0.55, 0);
      this.mortars.push(m);
    }
    // the shimmering "no cars" curtain across the mouth
    this.field = new THREE.Mesh(
      new THREE.PlaneGeometry(1, GOAL_H),
      new THREE.MeshBasicMaterial({
        color: col.clone().multiplyScalar(0.8),
        transparent: true,
        opacity: 0.08,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
        depthWrite: false,
      }),
    );
    this.field.rotation.y = Math.PI / 2;
    this.field.position.set(0.05, GOAL_H / 2, 0);
    this.root.add(...this.posts, ...this.backPosts, ...this.bars, ...this.sideBars, back, roof, ...sides, this.plank, ...this.mortars, this.field);
    const side = SIDE[team];
    this.root.position.x = side * HL;
    this.root.rotation.y = side === 1 ? 0 : Math.PI;
    this.layout(GOAL_W);
  }

  layout(w: number): void {
    this.w = w;
    const h = w / 2;
    this.posts.forEach((p, i) => (p.position.z = i ? h : -h));
    this.backPosts.forEach((p, i) => (p.position.z = i ? h : -h));
    this.sideBars.forEach((p, i) => (p.position.z = i ? h : -h));
    for (const b of this.bars) b.scale.y = w;
    const { back, roof, sides } = this.nets;
    back.scale.set(w, GOAL_H * 0.92, 1);
    (back.material as THREE.MeshBasicMaterial).map!.repeat.set(w / 0.3, (GOAL_H * 0.92) / 0.3);
    roof.scale.set(GOAL_D, w, 1);
    (roof.material as THREE.MeshBasicMaterial).map!.repeat.set(GOAL_D / 0.3, w / 0.3);
    sides.forEach((s, i) => (s.position.z = i ? h : -h));
    this.plank.geometry.dispose();
    this.plank.geometry = new THREE.BoxGeometry(0.9, 0.32, w * 0.8);
    this.mortars.forEach((m, i) => (m.position.z = (i / (this.mortars.length - 1) - 0.5) * w * 0.66));
    this.field.scale.x = w;
  }

  /** World positions of the mortar tubes (where goal fireworks start). */
  mortarPositions(): THREE.Vector3[] {
    return this.mortars.map((m) => m.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, 0.3, 0)));
  }

  update(dt: number, t: number): void {
    this.flash = Math.max(0, this.flash - dt * 1.2);
    this.frameMat.emissiveIntensity = 1.4 + Math.sin(t * 3) * 0.15 + this.flash * 5;
    this.field.material.opacity = 0.06 + Math.sin(t * 7) * 0.02 + this.flash * 0.4;
  }
}

/** A snowman in team colours who guards the goal. He is not very fast. */
function snowman(team: TeamId): THREE.Group {
  const g = new THREE.Group();
  const snow = new THREE.MeshStandardMaterial({ color: '#f4f8ff', roughness: 0.85, emissive: '#7f97d8', emissiveIntensity: 0.12 });
  const black = new THREE.MeshStandardMaterial({ color: '#16161e', roughness: 0.6 });
  const balls: [number, number][] = [[0.85, 0.75], [0.6, 1.85], [0.42, 2.62]];
  for (const [r, y] of balls) {
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 28, 18), snow);
    m.position.y = y;
    g.add(m);
  }
  const eyeGeo = new THREE.SphereGeometry(0.055, 8, 6);
  for (const z of [-0.15, 0.15]) {
    const e = new THREE.Mesh(eyeGeo, black);
    e.position.set(0.36, 2.72, z);
    g.add(e);
  }
  for (const y of [1.65, 1.9, 2.15]) {
    const b = new THREE.Mesh(eyeGeo, black);
    b.position.set(0.58 - Math.abs(y - 1.9) * 0.3, y, 0);
    g.add(b);
  }
  const nose = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.42, 10), new THREE.MeshStandardMaterial({ color: '#ff7a1a', roughness: 0.5 }));
  nose.rotation.z = -Math.PI / 2;
  nose.position.set(0.58, 2.62, 0);
  g.add(nose);
  const scarf = new THREE.Mesh(
    new THREE.TorusGeometry(0.42, 0.1, 10, 24),
    new THREE.MeshStandardMaterial({ color: CONFIG.teams[team].color, roughness: 0.7 }),
  );
  scarf.rotation.x = Math.PI / 2;
  scarf.position.y = 2.28;
  g.add(scarf);
  const hat = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.3, 0.45, 18), black);
  hat.position.y = 3.15;
  const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.46, 0.05, 20), black);
  brim.position.y = 2.94;
  g.add(hat, brim);
  const wood = new THREE.MeshStandardMaterial({ color: '#6b4426', roughness: 0.9 });
  for (const s of [-1, 1]) {
    const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.03, 1.1, 6), wood);
    arm.position.set(0, 2.0, s * 0.95);
    arm.rotation.x = s * 1.0;
    g.add(arm);
  }
  return g;
}

/** Rows of little fans behind the far boards (one instanced mesh). */
class Crowd {
  readonly root = new THREE.Group();
  private mesh: THREE.InstancedMesh;
  private seats: { x: number; y: number; z: number; ph: number; sp: number; side: 1 | -1 }[] = [];
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3(1, 1, 1);
  private p = new THREE.Vector3();
  /** Cheering per half of the stands (kids' fans left, parents' fans right). */
  cheer: Record<TeamId, number> = { kids: 0, adults: 0 };

  constructor() {
    const rows = 5;
    const standMat = new THREE.MeshStandardMaterial({ color: '#1d2246', roughness: 0.8 });
    const edgeMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.6, 0.75, 2.2) });
    const len = HL * 2 + 4;
    const z0 = -(HW + WALL_T + 1.1);
    for (let r = 0; r < rows; r++) {
      const h = 0.5 + r * 0.55;
      const step = new THREE.Mesh(new THREE.BoxGeometry(len, h, 1.25), standMat);
      step.position.set(0, h / 2, z0 - r * 1.2);
      const edge = new THREE.Mesh(new THREE.BoxGeometry(len, 0.05, 0.05), edgeMat);
      edge.position.set(0, h + 0.02, z0 - r * 1.2 + 0.62);
      this.root.add(step, edge);
      for (let x = -len / 2 + 0.6; x < len / 2 - 0.4; x += rand(0.7, 0.95)) {
        if (Math.random() < 0.08) continue;
        this.seats.push({ x, y: h, z: z0 - r * 1.2 + rand(-0.15, 0.15), ph: rand(0, 6.3), sp: rand(4, 7), side: x < 0 ? -1 : 1 });
      }
    }
    const body = new THREE.CylinderGeometry(0.2, 0.25, 0.6, 8);
    body.translate(0, 0.3, 0);
    const head = new THREE.SphereGeometry(0.17, 10, 8);
    head.translate(0, 0.78, 0);
    const geo = mergeGeometries([body.toNonIndexed(), head.toNonIndexed()])!;
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ roughness: 0.7 }), this.seats.length);
    const c = new THREE.Color();
    const kc = hex(CONFIG.teams.kids.color);
    const ac = hex(CONFIG.teams.adults.color);
    this.seats.forEach((s, i) => {
      if (Math.random() < 0.55) c.copy(s.side < 0 ? kc : ac).offsetHSL(rand(-0.04, 0.04), 0, rand(-0.15, 0.1));
      else c.setHSL(Math.random(), 0.6, rand(0.45, 0.65), THREE.SRGBColorSpace);
      this.mesh.setColorAt(i, c);
    });
    this.root.add(this.mesh);
  }

  update(dt: number, t: number): void {
    for (const k of TEAM_IDS) this.cheer[k] = Math.max(0, this.cheer[k] - dt * 0.35);
    this.seats.forEach((s, i) => {
      const ch = s.side < 0 ? this.cheer.kids : this.cheer.adults;
      const jump = Math.abs(Math.sin(t * s.sp + s.ph)) * (0.04 + ch * 0.55);
      this.p.set(s.x, s.y + jump, s.z);
      this.m.compose(this.p, this.q, this.s);
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

const BEAM_VERT = /* glsl */ `
varying float vH;
varying vec3 vN;
varying vec3 vV;
void main() {
  vH = uv.y;
  vec4 wp = modelMatrix * vec4(position, 1.0);
  vN = normalize(mat3(modelMatrix) * normal);
  vV = normalize(cameraPosition - wp.xyz);
  gl_Position = projectionMatrix * viewMatrix * wp;
}`;
const BEAM_FRAG = /* glsl */ `
uniform vec3 uColor;
uniform float uOpacity;
varying float vH;
varying vec3 vN;
varying vec3 vV;
void main() {
  float edge = pow(abs(dot(normalize(vN), normalize(vV))), 2.0);
  gl_FragColor = vec4(uColor, pow(vH, 1.8) * edge * uOpacity);
}`;

/** A floodlight mast with a visible light beam pointing at the rink. */
function floodlight(at: THREE.Vector3, target: THREE.Vector3, withLight: boolean): THREE.Group {
  const g = new THREE.Group();
  const metal = new THREE.MeshStandardMaterial({ color: '#3b4060', metalness: 0.7, roughness: 0.4 });
  const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, at.y, 10), metal);
  pole.position.set(at.x, at.y / 2, at.z);
  g.add(pole);
  const head = new THREE.Group();
  head.position.copy(at);
  head.lookAt(target);
  const panel = new THREE.Mesh(new THREE.BoxGeometry(2.6, 1.5, 0.3), metal);
  head.add(panel);
  const bulbMat = new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 3.7, 3.1) });
  const bulbGeo = new THREE.CircleGeometry(0.22, 16);
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 2; j++) {
      const b = new THREE.Mesh(bulbGeo, bulbMat);
      b.position.set(-0.9 + i * 0.6, -0.33 + j * 0.66, 0.16);
      head.add(b);
    }
  }
  g.add(head);
  const dir = target.clone().sub(at);
  const len = dir.length() * 0.9;
  const cone = new THREE.Mesh(
    new THREE.ConeGeometry(4.2, len, 32, 1, true),
    new THREE.ShaderMaterial({
      vertexShader: BEAM_VERT,
      fragmentShader: BEAM_FRAG,
      uniforms: { uColor: { value: new THREE.Color('#fff2d9') }, uOpacity: { value: 0.16 } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
  cone.position.copy(at).addScaledVector(dir.normalize(), len / 2);
  cone.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.clone().negate());
  g.add(cone);
  if (withLight) {
    const spot = new THREE.SpotLight('#fff4e6', 140, 70, 0.5, 0.7, 1.1);
    spot.position.copy(at);
    spot.target.position.copy(target);
    g.add(spot, spot.target);
  }
  return g;
}

// ───────────────────────────── physics helpers ─────────────────────────────

/** Signed distance from the rink's rounded rectangle (negative inside) and the outward normal. */
function rinkSdf(x: number, z: number, out: THREE.Vector2): number {
  const qx = Math.abs(x) - (HL - CR);
  const qz = Math.abs(z) - (HW - CR);
  if (qx > 0 && qz > 0) {
    const l = Math.hypot(qx, qz);
    out.set((Math.sign(x) * qx) / l, (Math.sign(z) * qz) / l);
    return l - CR;
  }
  if (qx > qz) {
    out.set(Math.sign(x), 0);
    return qx - CR;
  }
  out.set(0, Math.sign(z));
  return qz - CR;
}

/** Collide a body with a fixed (or moving) circle. Returns the impact speed. */
function hitCircle(b: Body, cx: number, cz: number, cr: number, e: number, kvx = 0, kvz = 0): number {
  const dx = b.pos.x - cx;
  const dz = b.pos.y - cz;
  const R = b.r + cr;
  const d2 = dx * dx + dz * dz;
  if (d2 >= R * R) return 0;
  const d = Math.sqrt(d2) || 1e-4;
  const nx = dx / d;
  const nz = dz / d;
  b.pos.set(cx + nx * R, cz + nz * R);
  const vn = (b.vel.x - kvx) * nx + (b.vel.y - kvz) * nz;
  if (vn >= 0) return 0;
  b.vel.x -= (1 + e) * vn * nx;
  b.vel.y -= (1 + e) * vn * nz;
  return -vn;
}

/** Collide two bodies. Returns the normal (a → b) and the impact speed, or null. */
function hitBodies(a: Body, b: Body, e: number): { nx: number; nz: number; v: number } | null {
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.y - a.pos.y;
  const R = a.r + b.r;
  const d2 = dx * dx + dz * dz;
  if (d2 >= R * R) return null;
  const d = Math.sqrt(d2) || 1e-4;
  const nx = dx / d;
  const nz = dz / d;
  const ia = 1 / a.m;
  const ib = 1 / b.m;
  const pen = R - d;
  a.pos.x -= (nx * pen * ia) / (ia + ib);
  a.pos.y -= (nz * pen * ia) / (ia + ib);
  b.pos.x += (nx * pen * ib) / (ia + ib);
  b.pos.y += (nz * pen * ib) / (ia + ib);
  const vn = (b.vel.x - a.vel.x) * nx + (b.vel.y - a.vel.y) * nz;
  if (vn >= 0) return { nx, nz, v: 0 };
  const j = (-(1 + e) * vn) / (ia + ib);
  a.vel.x -= j * ia * nx;
  a.vel.y -= j * ia * nz;
  b.vel.x += j * ib * nx;
  b.vel.y += j * ib * nz;
  return { nx, nz, v: -vn };
}

const angleLerp = (a: number, b: number, k: number) => {
  let d = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
  if (d < -Math.PI) d += Math.PI * 2;
  return a + d * k;
};

// ═══════════════════════════════════════════════════════════════════════════

export class Arena {
  readonly root = new THREE.Group();
  readonly pods: Record<TeamId, Pod>;
  readonly ball: Ball;
  readonly crowd = new Crowd();
  mods: Record<TeamId, TeamMods>;
  events: ArenaEvents = {};
  /** Showroom mode (the shop): the cars sit on turntables in the middle. */
  showroom = false;
  private goals: Record<TeamId, GoalView>;
  private snowmen: Record<TeamId, { g: THREE.Group; on: boolean; show: number }>;
  private keepers: Record<TeamId, Keeper>;
  private walls = new THREE.Group();
  private wallMats: { ad: THREE.MeshStandardMaterial; shell: THREE.MeshStandardMaterial; led: THREE.MeshBasicMaterial };
  private ice: THREE.Mesh;
  private iceMat: THREE.ShaderMaterial;
  private reflector: Reflector | null = null;
  private glowTex = glowTexture();
  private ballGlow: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>;
  private sdfN = new THREE.Vector2();
  private cool = new Map<string, number>();
  private flash = 0;
  private flashCol = new THREE.Color();
  private warnCol = new THREE.Color('#ff2a3d');
  private time = 0;
  private wallKey = '';
  private q = new THREE.Quaternion();
  private axis = new THREE.Vector3();

  constructor(
    private world: World3D,
    private tl: Timeline,
  ) {
    // ── ice ──
    const shape = new THREE.ShapeGeometry(roundRectShape(HL, HW, CR), 24);
    const p = shape.attributes.position as THREE.BufferAttribute;
    const uv = shape.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) + HL) / (2 * HL), (p.getY(i) + HW) / (2 * HW));
    const paint = paintTexture();
    const iceShader = {
      name: 'BumperIce',
      uniforms: {
        color: { value: new THREE.Color(0x7f7f7f) },
        tDiffuse: { value: null },
        textureMatrix: { value: new THREE.Matrix4() },
        tPaint: { value: null },
        uMirror: { value: 1 },
        uFlash: { value: 0 },
        uFlashCol: { value: new THREE.Color() },
        uGlow: { value: [0, 1, 2, 3, 4].map(() => new THREE.Vector4(0, 0, 1, 0)) },
        uGlowCol: { value: [0, 1, 2, 3, 4].map(() => new THREE.Color()) },
      },
      vertexShader: ICE_VERT,
      fragmentShader: ICE_FRAG,
    };
    if (CONFIG.finale.mirrorIce) {
      const r = new Reflector(shape, { textureWidth: 1024, textureHeight: 576, clipBias: 0.003, shader: iceShader });
      this.reflector = r;
      this.ice = r;
      this.iceMat = r.material as THREE.ShaderMaterial;
    } else {
      this.iceMat = new THREE.ShaderMaterial(iceShader);
      this.iceMat.uniforms.uMirror.value = 0;
      this.ice = new THREE.Mesh(shape, this.iceMat);
    }
    // the uniforms were cloned – hand over the real objects
    const u = this.iceMat.uniforms;
    u.tPaint.value = paint;
    u.uGlow.value = [0, 1, 2, 3, 4].map(() => new THREE.Vector4(0, 0, 1, 0));
    u.uGlowCol.value = [0, 1, 2, 3, 4].map(() => new THREE.Color());
    this.ice.rotation.x = -Math.PI / 2;
    this.ice.position.y = 0.02;
    this.root.add(this.ice);
    // a dark frame around the ice so the snow doesn't show through the gap under the boards
    const rim = new THREE.Mesh(
      new THREE.ShapeGeometry(roundRectShape(HL + 3, HW + 3, CR + 3), 16),
      new THREE.MeshStandardMaterial({ color: '#2a2f55', roughness: 0.9 }),
    );
    rim.rotation.x = -Math.PI / 2;
    rim.position.y = 0.005;
    this.root.add(rim);

    // ── boards ──
    const adTex = adTexture();
    this.wallMats = {
      ad: new THREE.MeshStandardMaterial({ map: adTex, emissiveMap: adTex, emissive: '#ffffff', emissiveIntensity: 0.7, roughness: 0.4 }),
      shell: new THREE.MeshStandardMaterial({ color: '#e9edf8', roughness: 0.35, metalness: 0.05 }),
      led: new THREE.MeshBasicMaterial({ vertexColors: true }),
    };
    this.root.add(this.walls);

    // ── goals, snowmen, keepers ──
    const netTex = netTexture();
    this.goals = { kids: new GoalView('kids', netTex), adults: new GoalView('adults', netTex) };
    this.snowmen = {} as Arena['snowmen'];
    this.keepers = {} as Arena['keepers'];
    for (const t of TEAM_IDS) {
      this.root.add(this.goals[t].root);
      const s = snowman(t);
      s.position.set(SIDE[t] * SNOWMAN_X, 0, 0);
      s.rotation.y = SIDE[t] === 1 ? Math.PI : 0;
      s.visible = false;
      this.root.add(s);
      this.snowmen[t] = { g: s, on: false, show: 0 };
      const k = new Kurt3D();
      k.root.scale.setScalar(0.001);
      k.root.position.set(SIDE[t] * KEEPER_X, 0, 0);
      k.root.rotation.y = -SIDE[t] * 0.9;
      this.root.add(k.root);
      this.keepers[t] = { kurt: k, z: 0, vz: 0, on: false, show: 0 };
    }

    // ── cars and the ball ──
    const mkPod = (team: TeamId): Pod => {
      const view = new PodView(team, this.glowTex);
      this.root.add(view.root);
      return { team, pos: new THREE.Vector2(), vel: new THREE.Vector2(), r: POD_R, m: 1, yaw: 0, dashT: 0, cooldown: 0, frozen: 0, thrust: 0, crease: 0, stun: 0, view };
    };
    this.pods = { kids: mkPod('kids'), adults: mkPod('adults') };
    const btex = ballTexture();
    const ballMesh = new THREE.Mesh(
      new THREE.SphereGeometry(BALL_R, 48, 32),
      new THREE.MeshPhysicalMaterial({
        map: btex,
        roughness: 0.28,
        metalness: 0.3,
        clearcoat: 1,
        clearcoatRoughness: 0.1,
        emissive: '#ffffff',
        emissiveMap: btex,
        emissiveIntensity: 0.32,
      }),
    );
    this.root.add(ballMesh);
    this.ball = { pos: new THREE.Vector2(), vel: new THREE.Vector2(), r: BALL_R, m: 0.55, y: BALL_R, vy: 0, live: false, dropping: false, mesh: ballMesh };
    this.ballGlow = new THREE.Mesh(
      new THREE.CircleGeometry(2, 32),
      new THREE.MeshBasicMaterial({
        map: this.glowTex,
        color: new THREE.Color(1.4, 1.0, 0.4),
        transparent: true,
        opacity: 0.5,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
      }),
    );
    this.ballGlow.rotation.x = -Math.PI / 2;
    this.ballGlow.position.y = 0.05;
    this.root.add(this.ballGlow);

    // ── stadium ──
    this.root.add(this.crowd.root);
    const centre = new THREE.Vector3(0, 0, 0);
    this.root.add(floodlight(new THREE.Vector3(-(HL + 4), 14, -(HW + 7)), centre.clone().set(-5, 0, 1), true));
    this.root.add(floodlight(new THREE.Vector3(HL + 4, 14, -(HW + 7)), centre.clone().set(5, 0, 1), true));
    this.root.add(floodlight(new THREE.Vector3(-(HL + 7), 12, HW + 2), centre.clone().set(-6, 0, -2), false));
    this.root.add(floodlight(new THREE.Vector3(HL + 7, 12, HW + 2), centre.clone().set(6, 0, -2), false));

    const none = new Set<UpgradeId>();
    this.mods = { kids: teamMods('kids', none, none), adults: teamMods('adults', none, none) };
    this.applyMods(false);
    this.kickoff();
  }

  // ───────────────────────────── upgrades ─────────────────────────────

  /** Apply both teams' upgrades. `animate` = pop things in (the shop). */
  setUpgrades(own: Record<TeamId, ReadonlySet<UpgradeId>>, animate = true): void {
    this.mods = {
      kids: teamMods('kids', own.kids, own.adults),
      adults: teamMods('adults', own.adults, own.kids),
    };
    this.applyMods(animate);
  }

  private applyMods(animate: boolean): void {
    for (const t of TEAM_IDS) {
      const m = this.mods[t];
      const pod = this.pods[t];
      const v = pod.view;
      pod.r = POD_R * (m.big ? 1.45 : 1);
      pod.m = m.big ? 2.4 : 1;
      const s0 = v.scale;
      const s1 = m.big ? 1.45 : 1;
      if (animate && s0 !== s1) void this.tl.tween(0.7, (k) => (v.scale = lerp(s0, s1, k)), ease.outElastic);
      else v.scale = s1;
      v.setPart('hat', m.hat);
      v.setPart('turbo', m.turbo);
      v.setPart('cannon', m.cannon);
      v.setPart('freeze', m.freeze);
      this.snowmen[t].on = m.snowman;
      this.keepers[t].on = m.keeper;
      const goal = this.goals[t];
      const w0 = goal.w;
      if (Math.abs(w0 - m.goalW) > 1e-3) {
        if (animate) {
          void this.tl.tween(0.8, (k) => {
            goal.layout(lerp(w0, m.goalW, k));
            this.buildWalls();
          }, ease.outElastic);
        } else goal.layout(m.goalW);
      }
    }
    this.buildWalls();
  }

  private buildWalls(): void {
    const gK = this.goals.kids.w / 2;
    const gA = this.goals.adults.w / 2;
    const key = `${gK.toFixed(3)}|${gA.toFixed(3)}`;
    if (key === this.wallKey) return;
    this.wallKey = key;
    for (const c of [...this.walls.children]) {
      this.walls.remove(c);
      (c as THREE.Mesh).geometry.dispose();
    }
    const inner = new Geo();
    const shell = new Geo();
    const led = new Geo();
    const kc = hex(CONFIG.teams.kids.color);
    const ac = hex(CONFIG.teams.adults.color);
    const lc = new THREE.Color();
    for (const s of [-1, 1] as const) {
      const pts = boardPath(s, Math.max(0.3, gA + POST_R * 0.5), Math.max(0.3, gK + POST_R * 0.5));
      // the far side runs right → left, so its ads must run backwards to read left → right
      const dir = s === -1 ? -1 : 1;
      let dist = 0;
      let prev: { i0: number; i1: number; o0: number; o1: number; t0: number; t1: number; l0: number; l1: number } | null = null;
      for (let i = 0; i < pts.length; i++) {
        const p = pts[i];
        if (i > 0) dist += Math.hypot(p.x - pts[i - 1].x, p.z - pts[i - 1].z);
        const ox = p.x - p.nx * WALL_T;
        const oz = p.z - p.nz * WALL_T;
        const u = (dir * dist) / AD_LEN;
        lc.copy(kc).lerp(ac, clamp((p.x + HL) / (2 * HL))).multiplyScalar(2.4);
        const mx = p.x - p.nx * (WALL_T / 2);
        const mz = p.z - p.nz * (WALL_T / 2);
        const cur = {
          i0: inner.v(p.x, 0, p.z, p.nx, 0, p.nz, u, 0),
          i1: inner.v(p.x, WALL_H, p.z, p.nx, 0, p.nz, u, 1),
          o0: shell.v(ox, 0, oz, -p.nx, 0, -p.nz),
          o1: shell.v(ox, WALL_H, oz, -p.nx, 0, -p.nz),
          t0: shell.v(p.x, WALL_H, p.z, 0, 1, 0),
          t1: shell.v(ox, WALL_H, oz, 0, 1, 0),
          l0: led.v(mx + p.nx * 0.07, WALL_H + 0.006, mz + p.nz * 0.07, 0, 1, 0, 0, 0, lc),
          l1: led.v(mx - p.nx * 0.07, WALL_H + 0.006, mz - p.nz * 0.07, 0, 1, 0, 0, 0, lc),
        };
        if (prev) {
          inner.quad(prev.i0, cur.i0, cur.i1, prev.i1, p.nx, 0, p.nz);
          shell.quad(prev.o0, cur.o0, cur.o1, prev.o1, -p.nx, 0, -p.nz);
          shell.quad(prev.t0, cur.t0, cur.t1, prev.t1, 0, 1, 0);
          led.quad(prev.l0, cur.l0, cur.l1, prev.l1, 0, 1, 0);
        }
        prev = cur;
      }
      // end caps at the goal posts (both face the goal mouth)
      for (const k of [0, pts.length - 1]) {
        const p = pts[k];
        const ox = p.x - p.nx * WALL_T;
        const oz = p.z - p.nz * WALL_T;
        const a = shell.v(p.x, 0, p.z, 0, 0, -s);
        const b = shell.v(ox, 0, oz, 0, 0, -s);
        const c = shell.v(ox, WALL_H, oz, 0, 0, -s);
        const d = shell.v(p.x, WALL_H, p.z, 0, 0, -s);
        shell.quad(a, b, c, d, 0, 0, -s);
      }
    }
    this.walls.add(
      new THREE.Mesh(inner.build(), this.wallMats.ad),
      new THREE.Mesh(shell.build(), this.wallMats.shell),
      new THREE.Mesh(led.build(), this.wallMats.led),
    );
  }

  // ───────────────────────────── game control ─────────────────────────────

  /** Cars back to their halves, the ball (dead) in the middle. */
  kickoff(): void {
    for (const t of TEAM_IDS) {
      const p = this.pods[t];
      p.pos.set(SIDE[t] * 7, 0);
      p.vel.set(0, 0);
      p.yaw = SIDE[t] === -1 ? 0 : Math.PI;
      p.dashT = 0;
      p.frozen = 0;
      p.thrust = 0;
      p.crease = 0;
      p.stun = 0;
    }
    const b = this.ball;
    b.pos.set(0, 0);
    b.vel.set(0, 0);
    b.live = false;
    b.dropping = false;
    b.y = BALL_R;
    b.vy = 0;
    b.mesh.visible = true;
  }

  /** Drop a new ball from the sky onto the centre spot. */
  dropBall(): void {
    const b = this.ball;
    b.pos.set(0, 0);
    b.vel.set(0, 0);
    b.y = 11;
    b.vy = 0;
    b.live = false;
    b.dropping = true;
    b.mesh.visible = true;
  }

  /** Fire the freeze ray from `team` at the other car. */
  freeze(team: TeamId): void {
    const target = this.pods[otherTeam(team)];
    const from = this.pods[team];
    target.frozen = FREEZE_T;
    target.dashT = 0;
    const fw = this.world.fireworks;
    const a = new THREE.Vector3(from.pos.x, 1, from.pos.y);
    const b = new THREE.Vector3(target.pos.x, 1, target.pos.y);
    for (let i = 0; i <= 12; i++) {
      const p = a.clone().lerp(b, i / 12);
      fw.emit(p, { count: 14, speed: 1.2, size: 0.09, colors: ['#bff6ff', '#3ddcff', '#ffffff'], life: 0.7, grav: -0.2, sparkle: true });
    }
    fw.emit(b, { count: 160, speed: 4, size: 0.1, colors: ['#ffffff', '#bff6ff', '#3ddcff'], life: 1.1, grav: 0.3, sparkle: true });
  }

  /** Light up the ice and a goal (when someone scores). */
  goalFlash(defender: TeamId, scorer: TeamId): void {
    this.goals[defender].flash = 1;
    this.flash = 1;
    this.flashCol.set(CONFIG.teams[scorer].color);
    this.crowd.cheer[scorer] = 1;
  }

  goalMortars(defender: TeamId): THREE.Vector3[] {
    return this.goals[defender].mortarPositions();
  }

  // ───────────────────────────── physics ─────────────────────────────

  step(dt: number, controls: Record<TeamId, Controls>): void {
    for (const t of TEAM_IDS) {
      const p = this.pods[t];
      const c = controls[t];
      if (c.dash && p.cooldown <= 0 && p.frozen <= 0 && p.stun <= 0) {
        let dx = c.x;
        let dz = c.y;
        const l = Math.hypot(dx, dz);
        if (l > 0.3) {
          dx /= l;
          dz /= l;
        } else {
          dx = Math.cos(p.yaw);
          dz = -Math.sin(p.yaw);
        }
        p.vel.x += dx * DASH_V;
        p.vel.y += dz * DASH_V;
        p.dashT = DASH_T;
        p.cooldown = this.mods[t].dashCd;
        this.events.hit?.('dash', 1, t);
      }
    }
    const N = 4;
    const h = dt / N;
    for (let i = 0; i < N; i++) this.substep(h, controls);
    for (const [k, v] of this.cool) this.cool.set(k, v - dt);
  }

  private substep(h: number, controls: Record<TeamId, Controls>): void {
    const b = this.ball;
    for (const t of TEAM_IDS) {
      const p = this.pods[t];
      const m = this.mods[t];
      p.cooldown -= h;
      p.dashT = Math.max(0, p.dashT - h);
      if (p.frozen > 0 || p.stun > 0) {
        p.frozen = Math.max(0, p.frozen - h);
        p.stun = Math.max(0, p.stun - h);
        p.vel.multiplyScalar(Math.exp(-h * (p.stun > 0 ? 1.4 : 0.3)));
        p.thrust = 0;
      } else {
        const c = controls[t];
        let cx = c.x;
        let cz = c.y;
        const mag = Math.hypot(cx, cz);
        if (mag > 1) {
          cx /= mag;
          cz /= mag;
        }
        const vmax = MAX_V * m.speed * (m.big ? 0.93 : 1);
        if (mag > 0.05) {
          const k = 1 - Math.exp(-h * ACCEL * (p.dashT > 0 ? 0.25 : 1));
          p.vel.x += (cx * vmax - p.vel.x) * k;
          p.vel.y += (cz * vmax - p.vel.y) * k;
          p.thrust = Math.min(1, mag);
        } else {
          p.vel.multiplyScalar(Math.exp(-h * GLIDE));
          p.thrust = 0;
        }
      }
      const sp = p.vel.length();
      if (sp > 20) p.vel.multiplyScalar(20 / sp);
      p.pos.addScaledVector(p.vel, h);
      // no parking in your own crease (the keeper upgrades are the way to defend the goal)
      const cx = SIDE[t] * HL;
      const cd = Math.hypot(p.pos.x - cx, p.pos.y);
      if (cd < CREASE_R) {
        p.crease += h;
        if (p.crease > CREASE_MAX) {
          const nx = cd > 0.01 ? (p.pos.x - cx) / cd : -SIDE[t];
          const nz = cd > 0.01 ? p.pos.y / cd : 0;
          p.vel.set(nx * CREASE_KICK, nz * CREASE_KICK);
          p.stun = CREASE_STUN;
          p.dashT = 0;
          p.crease = 0;
          this.events.hit?.('zap', 1, t);
        }
      } else p.crease = Math.max(0, p.crease - h * 2);
    }
    if (b.live) {
      b.vel.multiplyScalar(Math.exp(-h * 0.32));
      const sp = b.vel.length();
      if (sp > 28) b.vel.multiplyScalar(28 / sp);
      b.pos.addScaledVector(b.vel, h);
    }

    // car ↔ car
    const pk = this.pods.kids;
    const pa = this.pods.adults;
    const hit = hitBodies(pk, pa, 0.9);
    if (hit && hit.v > 0) {
      // a dash knocks the other car flying
      if (pk.dashT > 0 && pa.frozen <= 0) {
        pa.vel.x += hit.nx * 6;
        pa.vel.y += hit.nz * 6;
      }
      if (pa.dashT > 0 && pk.frozen <= 0) {
        pk.vel.x -= hit.nx * 6;
        pk.vel.y -= hit.nz * 6;
      }
      if (hit.v > 2 && this.ready('bump')) this.events.hit?.('bump', clamp(hit.v / 14), null);
    }

    if (b.live) {
      // car ↔ ball
      for (const t of TEAM_IDS) {
        const p = this.pods[t];
        const r = hitBodies(p, b, 0.75);
        if (!r || r.v <= 0) continue;
        let kind: HitKind = 'kick';
        if (p.dashT > 0) {
          const cannon = this.mods[t].cannon;
          const extra = cannon ? 13 : 6;
          b.vel.x += r.nx * extra;
          b.vel.y += r.nz * extra;
          p.dashT = 0;
          if (cannon) kind = 'cannon';
        }
        if ((r.v > 2.5 || kind !== 'kick') && this.ready(`kick${t}`)) {
          this.events.hit?.(kind, clamp(b.vel.length() / 24), t);
          if (kind === 'cannon') {
            this.world.fireworks.emit(new THREE.Vector3(b.pos.x, 0.8, b.pos.y), {
              count: 90, speed: 5, size: 0.09, colors: ['#ffffff', '#ffd23f', '#ff6b3d'], life: 0.6, grav: 0.4,
            });
          }
        }
      }
      // keepers and snowmen
      for (const t of TEAM_IDS) {
        const side = SIDE[t];
        const k = this.keepers[t];
        if (k.on && k.show > 0.5) {
          const v = hitCircle(b, side * KEEPER_X, k.z, KEEPER_R, 0.85, 0, k.vz);
          if (v > 2 && this.ready(`save${t}`)) this.events.hit?.('save', clamp(v / 15), t);
        }
        if (this.snowmen[t].on) {
          const v = hitCircle(b, side * SNOWMAN_X, 0, SNOWMAN_R, 0.6);
          if (v > 2 && this.ready(`snow${t}`)) this.events.hit?.('save', clamp(v / 15), t);
        }
        // goal posts
        const gw2 = this.goals[t].w / 2;
        for (const pz of [-gw2, gw2]) {
          const v = hitCircle(b, side * HL, pz, POST_R, 0.7);
          if (v > 3 && this.ready('post')) this.events.hit?.('post', clamp(v / 15), null);
        }
      }
      this.ballWalls(h);
    }
    for (const t of TEAM_IDS) {
      const p = this.pods[t];
      for (const o of TEAM_IDS) {
        const k = this.keepers[o];
        if (k.on && k.show > 0.5) hitCircle(p, SIDE[o] * KEEPER_X, k.z, KEEPER_R, 0.4, 0, k.vz);
        if (this.snowmen[o].on) hitCircle(p, SIDE[o] * SNOWMAN_X, 0, SNOWMAN_R, 0.4);
      }
      const d = rinkSdf(p.pos.x, p.pos.y, this.sdfN);
      if (d + p.r > 0) {
        const n = this.sdfN;
        p.pos.addScaledVector(n, -(d + p.r));
        const vn = p.vel.dot(n);
        if (vn > 0) {
          p.vel.addScaledVector(n, -1.5 * vn);
          if (vn > 4 && this.ready(`wall${p.team}`)) this.events.hit?.('wall', clamp(vn / 15), p.team);
        }
      }
    }
    this.moveKeepers(h);
  }

  private ballWalls(h: number): void {
    const b = this.ball;
    const ax = Math.abs(b.pos.x);
    const defender: TeamId = b.pos.x < 0 ? 'kids' : 'adults';
    const gw2 = this.goals[defender].w / 2;
    if (Math.abs(b.pos.y) < gw2) {
      // inside the goal mouth: the end boards are open here
      if (ax > HL) {
        const lim = gw2 - b.r;
        if (Math.abs(b.pos.y) > lim) {
          b.pos.y = Math.sign(b.pos.y) * lim;
          if (b.vel.y * Math.sign(b.pos.y) > 0) b.vel.y *= -0.5;
        }
        const back = HL + GOAL_D - b.r;
        if (ax > back) {
          b.pos.x = Math.sign(b.pos.x) * back;
          b.vel.x *= -0.3;
        }
        if (ax > HL + b.r * 0.9) {
          b.live = false;
          this.events.goal?.(otherTeam(defender));
        }
      }
      return;
    }
    const d = rinkSdf(b.pos.x, b.pos.y, this.sdfN);
    const gap = -(d + b.r);
    if (gap < EDGE) b.vel.addScaledVector(this.sdfN, -EDGE_PUSH * (1 - Math.max(0, gap) / EDGE) * h);
    if (d + b.r > 0) {
      const n = this.sdfN;
      b.pos.addScaledVector(n, -(d + b.r));
      const vn = b.vel.dot(n);
      if (vn > 0) {
        b.vel.addScaledVector(n, -1.82 * vn);
        if (vn > 5 && this.ready('bwall')) this.events.hit?.('wall', clamp(vn / 20), null);
      }
    }
  }

  private moveKeepers(h: number): void {
    const b = this.ball;
    for (const t of TEAM_IDS) {
      const k = this.keepers[t];
      if (!k.on) continue;
      const side = SIDE[t];
      const gw2 = this.goals[t].w / 2;
      let tz = b.pos.y * 0.55;
      if (b.live && b.vel.x * side > 0.5) {
        const tHit = (side * KEEPER_X - b.pos.x) / b.vel.x;
        if (tHit > 0 && tHit < 1.6) tz = b.pos.y + b.vel.y * tHit;
      }
      tz = clamp(tz, -(gw2 - 0.6), gw2 - 0.6);
      k.vz = clamp((tz - k.z) * 7, -KEEPER_V, KEEPER_V);
      k.z += k.vz * h;
    }
  }

  private ready(key: string, gap = 0.12): boolean {
    if ((this.cool.get(key) ?? 0) > 0) return false;
    this.cool.set(key, gap);
    return true;
  }

  // ───────────────────────────── per frame (visuals) ─────────────────────────────

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    for (const team of TEAM_IDS) {
      const p = this.pods[team];
      if (this.showroom) {
        // turntables in the middle of the rink
        p.pos.set(SIDE[team] * 3.6, 1.2);
        p.vel.set(0, 0);
        p.yaw += dt * 0.6 * -SIDE[team];
        p.thrust = 0.35 + 0.25 * Math.sin(t * 2);
      } else if (p.stun > 0) {
        p.yaw += dt * 16;
      } else if (p.vel.lengthSq() > 0.8 && p.frozen <= 0) {
        p.yaw = angleLerp(p.yaw, Math.atan2(-p.vel.y, p.vel.x), 1 - Math.exp(-dt * 10));
      }
      p.view.update(p, dt, t);
      // snowman + keeper pop in/out
      const s = this.snowmen[team];
      s.show = clamp(s.show + (s.on ? dt : -dt) * 2.2);
      s.g.visible = s.show > 0.01;
      s.g.scale.setScalar(Math.max(0.001, ease.outBack(s.show)));
      const k = this.keepers[team];
      k.show = clamp(k.show + (k.on ? dt : -dt) * 2.2);
      k.kurt.root.visible = k.show > 0.01;
      k.kurt.root.scale.setScalar(Math.max(0.001, ease.outBack(k.show) * 0.42));
      k.kurt.root.position.set(SIDE[team] * KEEPER_X, 0, k.z);
      if (this.showroom) k.z = Math.sin(t * 1.3 + (team === 'kids' ? 0 : 2)) * 1.8;
      k.kurt.eyeLook.set(clamp((this.ball.pos.y - k.z) * 0.3, -1, 1), 0);
      if (k.kurt.root.visible) k.kurt.update(dt, 0, false);
      this.goals[team].update(dt, t);
    }
    // the ball: drop, roll
    const b = this.ball;
    if (b.dropping) {
      b.vy -= 32 * dt;
      b.y += b.vy * dt;
      if (b.y <= BALL_R) {
        b.y = BALL_R;
        if (Math.abs(b.vy) > 4) this.events.hit?.('land', clamp(Math.abs(b.vy) / 20), null);
        b.vy = -b.vy * 0.42;
        if (Math.abs(b.vy) < 2.5) {
          b.vy = 0;
          b.dropping = false;
          b.live = true;
        }
      }
    }
    b.mesh.position.set(b.pos.x, b.y, b.pos.y);
    const sp = b.vel.length();
    if (sp > 0.01) {
      this.axis.set(b.vel.y, 0, -b.vel.x).normalize();
      this.q.setFromAxisAngle(this.axis, (sp * dt) / BALL_R);
      b.mesh.quaternion.premultiply(this.q);
    }
    if (this.showroom) b.mesh.rotation.y += dt * 0.5;
    this.ballGlow.position.set(b.pos.x, 0.05, b.pos.y);
    this.ballGlow.material.opacity = b.mesh.visible ? 0.5 * clamp(1.6 - (b.y - BALL_R) / 6) : 0;
    if (b.live && sp > 15 && Math.random() < 0.7) {
      this.world.fireworks.emit(new THREE.Vector3(b.pos.x, b.y, b.pos.y), {
        count: 3, speed: 0.4, size: 0.07, colors: ['#ffd23f', '#ffffff'], life: 0.45, grav: 0,
      });
    }
    this.crowd.update(dt, t);
    // ice: pools of light + goal flash
    this.flash = Math.max(0, this.flash - dt * 1.4);
    const u = this.iceMat.uniforms;
    u.uFlash.value = this.flash * 0.2;
    (u.uFlashCol.value as THREE.Color).copy(this.flashCol);
    const glow = u.uGlow.value as THREE.Vector4[];
    const gcol = u.uGlowCol.value as THREE.Color[];
    TEAM_IDS.forEach((team, i) => {
      const p = this.pods[team];
      glow[i].set(p.pos.x, p.pos.y, 2.0 * p.view.scale * (p.dashT > 0 ? 1.3 : 1), 0.55);
      gcol[i].set(CONFIG.teams[team].color);
    });
    glow[2].set(b.pos.x, b.pos.y, 2.2, b.mesh.visible ? 0.4 * clamp(1.6 - (b.y - BALL_R) / 6) : 0);
    gcol[2].setRGB(1, 0.7, 0.25);
    TEAM_IDS.forEach((team, i) => {
      // the crease blinks red while the team's own car is parked in it
      const warn = clamp((this.pods[team].crease - 0.4) / (CREASE_MAX - 0.4));
      const blink = warn > 0 ? warn * (0.55 + 0.45 * Math.sin(t * 22)) : 0;
      glow[3 + i].set(SIDE[team] * HL, 0, 4, 0.25 + this.goals[team].flash * 1.5 + blink * 1.4);
      gcol[3 + i].set(CONFIG.teams[team].color).lerp(this.warnCol, blink);
    });
  }

  dispose(): void {
    this.reflector?.dispose();
    this.glowTex.dispose();
  }
}
