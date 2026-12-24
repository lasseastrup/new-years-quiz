import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { NYTAAR_TEKST as T, TAL, TAL_ALTID, TAL_HJALP, type Tavle } from '../../content/nytaar.ts';
import { fair } from '../../engine/fair.ts';
import { FONT_HEAD, fontsReady } from '../../engine/fonts.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers } from '../../engine/state.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { formatPoints } from '../../engine/util.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';
import { ball, cyl } from '../../figures/shapes.ts';
import { type Pen, sheetOf } from '../../magi/print.ts';
import { RATIO } from '../gala/snaps.ts';
import { at, HIGH, inwards, RING, SPAN } from './lake.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT HANGS ON THE ROPE between the posts round the lake: the evening's
//  pictures on paper, and the credits on blue velvet with a golden edge.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** A picture and a banner, in the world. */
export const PHOTO_W = 7.7;
const BANNER = { w: 9.1, h: 7.35 };
const TAG = { w: 7.4, h: 2.05 };
/** The middle of the rope between two posts. */
const MID = { r: RING.posts * Math.cos(SPAN / 2), y: HIGH.rope - 0.24 };

const CREAM = '#fff3d6';
const GOLD = '#ffcb62';

// ───────────────────────────── drawing ─────────────────────────────

const BIG = (px: number) => `900 ${px}px ${FONT_HEAD}`;
const LEAN = (px: number) => `italic 700 ${px}px ${FONT_HEAD}`;
const FUN = (w: number) => (px: number) => `${w} ${px}px ${FONT_FUN}`;
/** Load what the banners are written with. */
export const bannerFonts = (): Promise<void> => fontsReady(`900 ${FONT_HEAD}`, `italic 700 ${FONT_HEAD}`, `500 ${FONT_FUN}`, `600 ${FONT_FUN}`, `700 ${FONT_FUN}`);

/** Break a text into lines no wider than `most` (a soft hyphen shows where a word may be broken). */
function lines(g: Pen, text: string, most: number): string[] {
  const out: string[] = [];
  let line = '';
  for (const word of text.split(' ')) {
    const more = line ? `${line} ${word}` : word;
    if (line && g.measureText(more.replace(/\u00ad/g, '')).width > most) {
      out.push(line);
      line = word;
    } else line = more;
  }
  if (line) out.push(line);
  return out.map((l) => l.replace(/\u00ad/g, ''));
}

/** Write a text in the middle of a line, as big as there's room for. Returns how high it became. */
function write(g: Pen, text: string, x: number, y: number, o: { font: (px: number) => string; px: number; w: number; rows?: number; color: string; least?: number }): number {
  let { px } = o;
  let l: string[];
  for (;;) {
    g.font = o.font(px);
    l = lines(g, text, o.w);
    if ((l.length <= (o.rows ?? 1) && l.every((s) => g.measureText(s).width <= o.w)) || px <= (o.least ?? 22)) break;
    px -= 2;
  }
  g.fillStyle = o.color;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  l.forEach((s, i) => g.fillText(s, x, y + px * (0.78 + i * 1.08), o.w));
  return l.length * px * 1.08;
}

/** Small golden capitals with air between them. */
function small(g: Pen, text: string, x: number, y: number, px: number, w: number, color = GOLD): void {
  g.letterSpacing = `${px * 0.16}px`;
  g.font = FUN(600)(px);
  while (g.measureText(text.toUpperCase()).width > w && px > 16) g.font = FUN(600)((px -= 1));
  g.fillStyle = color;
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.fillText(text.toUpperCase(), x + px * 0.08, y);
  g.letterSpacing = '0px';
}

function star(g: Pen, x: number, y: number, r: number): void {
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * PI * 2 - PI / 2;
    const q = i % 2 ? r * 0.45 : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  g.fill();
}

/** Midnight-blue velvet with a golden edge. */
function velvet(g: Pen, W: number, H: number): void {
  const l = g.createLinearGradient(0, 0, 0, H);
  l.addColorStop(0, '#2b3c82');
  l.addColorStop(0.35, '#1c2860');
  l.addColorStop(1, '#101842');
  g.fillStyle = l;
  g.fillRect(0, 0, W, H);
  // stars woven into it, that one only sees when one looks for them
  g.fillStyle = 'rgba(255,255,255,.045)';
  const n = W / 96;
  for (let y = 0; y * n * 6 < H + 60; y++) for (let x = 0; x < 18; x++) star(g, (x + (y % 2 ? 0.5 : 0)) * n * 6, y * n * 6, n * 1.3);
  // folds
  for (let i = 0; i < 7; i++) {
    const x = ((i + 0.5) / 7) * W;
    const f = g.createLinearGradient(x - W * 0.07, 0, x + W * 0.07, 0);
    f.addColorStop(0, 'rgba(0,0,0,.16)');
    f.addColorStop(0.45, 'rgba(255,255,255,.05)');
    f.addColorStop(1, 'rgba(0,0,0,.16)');
    g.fillStyle = f;
    g.fillRect(x - W * 0.0714, 0, W * 0.143, H);
  }
  const gold = g.createLinearGradient(0, 0, W, H);
  gold.addColorStop(0, '#ffe39a');
  gold.addColorStop(0.3, '#d9962f');
  gold.addColorStop(0.55, '#ffdf8e');
  gold.addColorStop(1, '#c47f22');
  const e = W * 0.02;
  g.strokeStyle = gold;
  g.lineWidth = e;
  g.strokeRect(e / 2, e / 2, W - e, H - e);
  g.lineWidth = e * 0.18;
  g.strokeRect(e * 1.9, e * 1.9, W - e * 3.8, H - e * 3.8);
}
/** A line with a star in the middle. */
function rule(g: Pen, x: number, y: number, w: number): void {
  g.fillStyle = GOLD;
  star(g, x, y, 11);
  for (const s of [-1, 1]) {
    const l = g.createLinearGradient(x + s * 24, 0, x + s * w, 0);
    l.addColorStop(0, 'rgba(255,203,98,.9)');
    l.addColorStop(1, 'rgba(255,203,98,0)');
    g.fillStyle = l;
    g.fillRect(Math.min(x + s * 24, x + s * w), y - 1.5, w - 24, 3);
  }
}

/** What the evening's numbers say. */
function numbers(show: Show): [string, string][] {
  const { state } = show;
  const list = TAL.map(([s, text]) => [allMembers().reduce((n, m) => n + state.stat(m, s), 0), text] as const).filter(([n]) => n > 1);
  const helped = fair.times(state);
  const last: [string, string][] = helped > 1 ? [...TAL_ALTID, [`${helped}`, TAL_HJALP]] : TAL_ALTID;
  const rows = list.slice(0, 6 - last.length).map(([n, text]): [string, string] => [formatPoints(n), text]);
  return [...rows, ...last].slice(0, 6);
}

/** One of the credits' banners. (Load `bannerFonts()` first.) */
export function banner(show: Show, t: Tavle): HTMLCanvasElement {
  const W = 1152;
  const H = Math.round((W * BANNER.h) / BANNER.w);
  const [c, g] = sheetOf(W, H);
  velvet(g, W, H);
  const X = W / 2;
  const room = W * 0.86;
  if (t.hold) {
    const team = CONFIG.teams[t.hold];
    small(g, t.top ?? '', X, H * 0.13, 42, room);
    write(g, team.name, X, H * 0.15, { font: BIG, px: 108, w: room, color: CREAM });
    const n = team.members.length;
    const r = Math.min(116, (room / n) * 0.45);
    team.members.forEach((name, index) => {
      const x = X + (index - (n - 1) / 2) * Math.min(room / n, 280);
      const y = H * 0.545;
      const l = g.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
      l.addColorStop(0, '#6f8be8');
      l.addColorStop(1, '#27367c');
      g.save();
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.fillStyle = l;
      g.fill();
      g.clip();
      const pic = show.photos.photo({ team: t.hold!, index }, { crop: 'bust', size: 320, mood: index % 2 ? 'happy' : 'smug', turn: (index - (n - 1) / 2) * -0.16 });
      const k = (r * 2.1) / pic.width;
      g.drawImage(pic, x - (pic.width * k) / 2, y + r * 1.02 - pic.height * k, pic.width * k, pic.height * k);
      g.restore();
      g.beginPath();
      g.arc(x, y, r, 0, 7);
      g.strokeStyle = team.color;
      g.lineWidth = 9;
      g.stroke();
      write(g, name, x, H * 0.7, { font: BIG, px: 62, w: Math.min(room / n, 280) - 10, color: CREAM });
    });
    write(g, t.note ?? '', X, H * 0.825, { font: LEAN, px: 56, w: room, color: GOLD });
    return c;
  }
  const rows = t.tal ? numbers(show) : t.raekker;
  if (t.tal) {
    small(g, t.top ?? '', X, H * 0.14, 56, room);
    rule(g, X, H * 0.19, W * 0.3);
    const step = Math.min(112, (H * 0.7) / rows!.length);
    rows!.forEach(([n, text], i) => {
      const y = H * 0.25 + (i + (6 - rows!.length) * 0.35) * step;
      g.textBaseline = 'alphabetic';
      g.textAlign = 'right';
      g.fillStyle = GOLD;
      let px = 90;
      do g.font = BIG(px);
      while (g.measureText(n).width > W * 0.24 && (px -= 2) > 30);
      g.fillText(n, W * 0.32, y + 62);
      g.textAlign = 'left';
      g.fillStyle = CREAM;
      px = 56;
      do g.font = FUN(600)(px);
      while (g.measureText(text).width > W * 0.58 && (px -= 1) > 22);
      g.fillText(text, W * 0.35, y + 58);
    });
    return c;
  }
  if (rows) {
    const step = (H * 0.86) / rows.length;
    rows.forEach(([what, who], i) => {
      const y = H * 0.085 + i * step;
      small(g, what, X, y + 40, 42, room);
      const two = who.length > 21;
      write(g, who, X, y + 58, { font: BIG, px: two ? 74 : 98, w: room, rows: two ? 2 : 1, color: CREAM });
      if (i < rows.length - 1) rule(g, X, y + step - 18, W * 0.24);
    });
    return c;
  }
  // one big thing
  small(g, t.top ?? '', X, H * 0.24, 46, room);
  const h = write(g, t.stor ?? '', X, H * 0.31, { font: BIG, px: 148, w: room, rows: 2, color: CREAM });
  rule(g, X, H * 0.31 + h + 34, W * 0.3);
  const year = /^\d+$/.test(t.note ?? '');
  write(g, t.note ?? '', X, H * 0.31 + h + 62, { font: year ? BIG : LEAN, px: year ? 130 : 64, w: room, rows: 2, color: GOLD });
  return c;
}

/** A name over somebody's head. */
export function nameTag(name: string, as: string): HTMLCanvasElement {
  const W = 960;
  const H = Math.round((W * TAG.h) / TAG.w);
  const [c, g] = sheetOf(W, H);
  velvet(g, W, H);
  write(g, name, W / 2, H * 0.09, { font: BIG, px: 128, w: W * 0.8, color: CREAM });
  write(g, as, W / 2, H * 0.6, { font: LEAN, px: 66, w: W * 0.88, color: GOLD });
  return c;
}

/** Somebody in the family, for when there aren't enough pictures: a portrait as if it had been taken this evening. */
export function portrait(show: Show, i: number): HTMLCanvasElement {
  const m = allMembers()[i % allMembers().length];
  const team = CONFIG.teams[m.team];
  const W = 640;
  const [c, g] = sheetOf(W, Math.round(W * RATIO));
  g.fillStyle = '#fdfaf2';
  g.fillRect(0, 0, c.width, c.height);
  const e = W * 0.05;
  const [pw, ph] = [W - e * 2, (W - e * 2) * 0.75];
  g.save();
  g.beginPath();
  g.rect(e, e, pw, ph);
  g.clip();
  const l = g.createRadialGradient(W / 2, e + ph * 0.4, 20, W / 2, e + ph * 0.5, pw * 0.7);
  l.addColorStop(0, '#fff2c8');
  l.addColorStop(1, team.color);
  g.fillStyle = l;
  g.fillRect(e, e, pw, ph);
  g.globalAlpha = 0.22;
  g.fillStyle = '#fff';
  g.translate(W / 2, e + ph * 0.62);
  for (let k = 0; k < 12; k++) {
    g.rotate(PI / 6);
    g.beginPath();
    g.moveTo(0, 0);
    g.lineTo(W, -W * 0.13);
    g.lineTo(W, W * 0.13);
    g.fill();
  }
  g.restore();
  const pic = show.photos.photo(m, { crop: 'bust', size: 480, mood: (['star', 'happy', 'smug', 'wow'] as const)[i % 4], turn: i % 2 ? 0.22 : -0.22 });
  const k = (ph * 0.96) / pic.height;
  g.drawImage(pic, W / 2 - (pic.width * k) / 2, e + ph - pic.height * k, pic.width * k, pic.height * k);
  write(g, m.name, W / 2, e + ph + 10, { font: FUN(600), px: 48, w: pw, color: '#2b2350' });
  return c;
}

// ───────────────────────────── on the rope ─────────────────────────────

const VERT = /* glsl */ `
  uniform float uTime; uniform float uSeed; uniform float uWind; uniform float uSoft; uniform float uSwing;
  varying vec2 vUv; varying float vTurn; varying vec3 vW;
  void main() {
    vUv = uv;
    float k = 1.0 - uv.y;
    float a = (sin(uTime * 1.25 + uSeed) * 0.075 + sin(uTime * 2.1 + uSeed * 2.3) * 0.03 + 0.02) * uWind + uSwing;
    float twist = sin(uTime * 0.9 + uSeed * 1.7) * 0.05 * uWind * k;
    float bend = a * (0.75 + 0.5 * k);
    float fold = sin(uv.x * 21.0 + uSeed + sin(uTime * 1.4 + uSeed) * 0.6) * 0.1 * uSoft * (0.35 + 0.65 * k);
    vec3 p = position;
    float down = -position.y;
    p.y = -cos(bend) * down;
    p.z += sin(bend) * down + sin(twist) * position.x + (uv.x - 0.5) * (uv.x - 0.5) * 0.5 * k * (1.0 - uSoft) + fold;
    vTurn = bend + twist * 1.4 + (uv.x - 0.5) * 0.12 * k * (1.0 - uSoft) + cos(uv.x * 21.0 + uSeed + sin(uTime * 1.4 + uSeed) * 0.6) * 0.24 * uSoft * (0.35 + 0.65 * k);
    vec4 w = modelMatrix * vec4(p, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
// (finished colours, see COMPOSITE_FRAG – but in the ice it's only light like everything else: that camera is under it)
const FRAG = /* glsl */ `
  uniform sampler2D tPic; uniform float uLit; uniform float uGlow; uniform vec3 uBack; uniform vec3 uWarm;
  varying vec2 vUv; varying float vTurn; varying vec3 vW;
  void main() {
    vec3 col = gl_FrontFacing ? texture2D(tPic, vUv).rgb : uBack;
    float shine = (1.0 - smoothstep(0.0, 0.1, abs(vUv.x * 0.6 + vUv.y - 0.9 - vTurn * 3.4))) * 0.07;
    // the lamps hang right over it
    col = col * (0.9 + 0.12 * vUv.y - vTurn * 0.4) + shine;
    col = col * uWarm * uLit * (gl_FrontFacing ? 1.0 : 0.45) + uGlow * vec3(1.0, 0.82, 0.5) * 0.3;
    if (cameraPosition.y < 0.0) gl_FragColor = vec4(pow(clamp(col, 0.0, 1.0), vec3(2.2)), 1.0);
    else gl_FragColor = vec4(clamp(col, 0.0, 1.0), 8.0);
  }
`;

export type SheetKind = 'photo' | 'banner' | 'tag';

/** Something that hangs on the rope. */
export class Sheet {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  /** Its middle, in the world. */
  readonly middle = new THREE.Vector3();
  readonly h: number;
  /** Hearts it has been given. */
  hearts = 0;
  /** It isn't on the rope any more: whoever took it decides how it moves. */
  still = false;
  private bump = 0;
  private pushV = 0;
  private pushA = 0;
  private readonly badge: THREE.Mesh<THREE.ShapeGeometry, THREE.ShaderMaterial> | null = null;
  private pen: Pen | null = null;

  constructor(
    readonly canvas: HTMLCanvasElement,
    readonly kind: SheetKind,
    /** The angle it hangs at. */
    readonly a: number,
    readonly w = kind === 'photo' ? PHOTO_W : kind === 'banner' ? BANNER.w : TAG.w,
  ) {
    this.h = (w * canvas.height) / canvas.width;
    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.NoColorSpace;
    tex.anisotropy = 8;
    const soft = kind === 'photo' ? 0 : 1;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, this.h, soft ? 28 : 6, 8).translate(0, -this.h / 2, 0),
      new THREE.ShaderMaterial({
        name: 'Sheet', vertexShader: VERT, fragmentShader: FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false,
        uniforms: {
          tPic: { value: tex }, uTime: { value: 0 }, uSeed: { value: a * 17 }, uWind: { value: soft ? 0.7 : 1 }, uSoft: { value: soft }, uSwing: { value: 0 }, uLit: { value: 1 }, uGlow: { value: 0 },
          // (white paper under yellow lamps isn't white)
          uWarm: { value: soft ? new THREE.Vector3(1, 1, 1) : new THREE.Vector3(0.97, 0.935, 0.87) },
          uBack: { value: soft ? new THREE.Vector3(0.1, 0.14, 0.34) : new THREE.Vector3(0.93, 0.91, 0.87) },
        },
      }),
    );
    at(a, MID.r, MID.y - (soft ? 0.36 : 0), this.mesh.position);
    this.mesh.rotation.y = inwards(a);
    if (!soft) this.mesh.rotation.z = Math.sin(a * 53) * 0.025;
    this.mesh.geometry.computeBoundingSphere();
    this.mesh.geometry.boundingSphere!.radius += 1;
    this.mesh.userData.noShadow = true;
    at(a, MID.r, MID.y - this.h / 2, this.middle);
    if (kind === 'photo') {
      const [c, g] = sheetOf(192, 192);
      this.pen = g;
      const t = new THREE.CanvasTexture(c);
      t.colorSpace = THREE.NoColorSpace;
      t.anisotropy = 8;
      this.badge = new THREE.Mesh(heartGeo(1.02), new THREE.ShaderMaterial({ name: 'Badge', vertexShader: BADGE_VERT, fragmentShader: BADGE_FRAG, blending: THREE.NoBlending, toneMapped: false, uniforms: { tPic: { value: t } } }));
      this.badge.position.set(w * 0.42, -this.h * 0.9, 0.5);
      this.badge.visible = false;
      this.badge.userData.noShadow = true;
      this.mesh.add(this.badge);
    }
  }

  /** Somebody likes it. */
  like(): void {
    this.hearts++;
    this.bump = 1;
    this.pushV -= 0.9;
    const { badge, pen: g } = this;
    if (!badge || !g) return;
    badge.visible = true;
    // (the mesh is the heart: only what's on it is painted here)
    g.fillStyle = '#fff';
    g.fillRect(0, 0, 192, 192);
    heartPath(g, 96, 96, 84);
    const red = g.createLinearGradient(0, 20, 0, 170);
    red.addColorStop(0, '#ff4d6d');
    red.addColorStop(1, '#d3123f');
    g.fillStyle = red;
    g.fill();
    g.fillStyle = '#fff';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.font = `700 ${this.hearts > 99 ? 58 : 78}px ${FONT_FUN}`;
    g.fillText(String(this.hearts), 96, 88);
    (badge.material.uniforms.tPic.value as THREE.Texture).needsUpdate = true;
  }

  update(dt: number, t: number, lit: number): void {
    const u = this.mesh.material.uniforms;
    u.uTime.value = t;
    u.uLit.value = lit;
    this.bump *= Math.exp(-dt * 5);
    // it's pushed by whatever hits it
    const n = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < n; i++) {
      this.pushV += (-this.pushA * 26 - this.pushV * 2.4) * (dt / n);
      this.pushA += this.pushV * (dt / n);
    }
    u.uSwing.value = this.pushA * 0.32;
    u.uGlow.value = this.bump * 0.6;
    if (this.still) return;
    this.mesh.scale.setScalar(1 + this.bump * 0.05);
    this.badge?.scale.setScalar(1 + this.bump * 0.55);
  }

  dispose(): void {
    (this.mesh.material.uniforms.tPic.value as THREE.Texture).dispose();
    (this.badge?.material.uniforms.tPic.value as THREE.Texture | undefined)?.dispose();
  }
}

/** A heart round (x, y), `r` from the middle to the side. */
export function heartPath(g: Pen, x: number, y: number, r: number): void {
  g.beginPath();
  g.moveTo(x, y + r * 0.92);
  g.bezierCurveTo(x - r * 1.5, y - r * 0.15, x - r * 0.85, y - r * 1.12, x, y - r * 0.42);
  g.bezierCurveTo(x + r * 0.85, y - r * 1.12, x + r * 1.5, y - r * 0.15, x, y + r * 0.92);
  g.closePath();
}

/** The same heart as something solid: `r` from the middle to the side, with a drawing of 2 × 2 on it. */
export function heartGeo(r: number, bend = 14): THREE.ShapeGeometry {
  const s = new THREE.Shape();
  s.moveTo(0, -r * 0.92);
  s.bezierCurveTo(-r * 1.5, r * 0.15, -r * 0.85, r * 1.12, 0, r * 0.42);
  s.bezierCurveTo(r * 0.85, r * 1.12, r * 1.5, r * 0.15, 0, -r * 0.92);
  const g = new THREE.ShapeGeometry(s, bend);
  const [p, uv] = [g.attributes.position, g.attributes.uv];
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / 2 + 0.5, p.getY(i) / 2 + 0.5);
  return g;
}

const BADGE_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
`;
const BADGE_FRAG = /* glsl */ `
  uniform sampler2D tPic; varying vec2 vUv;
  void main() {
    vec3 c = texture2D(tPic, vUv).rgb;
    gl_FragColor = cameraPosition.y < 0.0 ? vec4(pow(c, vec3(2.2)), 1.0) : vec4(c, 8.0);
  }
`;

/** Pegs, poles, cords and tassels for everything that hangs there (all in one). */
export function hooks(b: Build, mats: Mats, sheets: Sheet[]): void {
  const wood = mats.get('wood', 0.8);
  const gold = mats.get('gold');
  const cloth = mats.get('cloth', 0.4);
  for (const s of sheets) {
    b.at([s.mesh.position.x, s.mesh.position.y, s.mesh.position.z], [0, s.mesh.rotation.y, 0]);
    if (s.kind === 'photo') {
      for (const x of [-1, 1]) b.add(wood, box(0.22, 0.86, 0.3, 0.07), '#e0b070', [x * s.w * 0.36, 0.05, 0.02], [0, 0, x * 0.05]);
    } else {
      b.add(gold, cyl(0.1, 0.1, s.w + 0.5, 12).rotateZ(PI / 2), '#ffc65a', [0, 0.02, 0]);
      for (const x of [-1, 1]) {
        b.add(gold, ball(0.2, 14, 10), '#ffc65a', [x * (s.w / 2 + 0.3), 0.02, 0]);
        b.add(cloth, cyl(0.035, 0.035, 0.5, 6), '#ffd98a', [x * s.w * 0.36, 0.26, 0]);
      }
    }
  }
  b.at();
}

/** The credits' sign for a picture nobody has chosen. */
export const PHOTO_TITLE = T.photo;
