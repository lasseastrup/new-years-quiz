import * as THREE from 'three';
import { mergeVertices, toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MAGI_TEKST as T } from '../content/magi.ts';
import { FONT_BOOK, FONT_FILM, FONT_HEAD, fontsReady } from '../engine/fonts.ts';
import { Beam } from '../engine/gfx/beam.ts';
import { lettering } from '../engine/gfx/letters.ts';
import { Mirror } from '../engine/gfx/mirror.ts';
import { surface } from '../engine/gfx/surface.ts';
import { Kurt3D } from '../engine/kurt3d.ts';
import { clamp, lerp } from '../engine/util.ts';
import { ball, cyl, plate, ring, star, turned } from '../figures/shapes.ts';
import { LIGHT, onlyLight } from '../games/final/bulbs.ts';
import { canvasTex } from '../games/kit.ts';
import { box, Build, type Mats } from '../games/worlds/kit.ts';
import { disc, velvet } from '../scenes/gala/set.ts';
import { paintAll } from './paintings.ts';
import { breathe, kurtPicture } from './print.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT'S MUSEUM OF MODERN ART: a hall with silk on the walls and a waxed floor,
//  his own collection, a marble Kurt who thinks – and two large golden frames
//  with a curtain in front of them. What's going to hang there has to be made
//  first.
//
//  Units as everywhere: a person is 2.3 tall. The end wall is z = 0, and one
//  looks at it from +z.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const GOLD = '#ffc04a';
const CREAM = '#efe6d4';
const SILK = '#0d4a4a';
const RED = '#a5122b';

/** Half as wide as the hall is, and its height. */
export const HALL = { w: 15.4, h: 11.6, back: -1 } as const;
/** The middle of the frames (at ±x). */
export const HANG = { x: 6.95, y: 5.3 } as const;
/** The round plinths where the living statues stand. */
export const PLINTH = { x: 4.7, z: 13.2, y: 0.55, r: 2.55 } as const;
/** As much as the curtain hides: half its width, and its height. */
const HIDE = { w: 3.62, h: 6.7 } as const;
/** The lamp over the marble Kurt. */
export const NICHE = 26;
/** The doorway in the middle: half its width, and where the arch begins. */
const DOOR = { w: 2.15, y: 4.9 } as const;

// ───────────────────────────── golden frames ─────────────────────────────

/** From the picture's edge outwards, and how far it stands out from the wall (for a frame of 1). */
const PROFILE: [number, number][] = [[0, 0.2], [0.035, 0.3], [0.07, 0.31], [0.1, 0.24], [0.18, 0.25], [0.25, 0.33], [0.33, 0.47], [0.43, 0.58], [0.54, 0.62], [0.64, 0.57], [0.72, 0.44], [0.76, 0.38], [0.82, 0.4], [0.87, 0.36], [0.92, 0.2], [0.92, 0]];

/** Carved leaves that run from the corners towards the middle of each side. */
const leaves = (s: number, k: number): number => {
  const bell = clamp(1 - ((k - 0.56) / 0.2) ** 2);
  if (!bell) return 0;
  const q = (Math.abs(s) / 0.42 + Math.abs(k - 0.56) * 2.2) % 1;
  return bell * (Math.sin(q * PI) ** 0.7 * 0.13 - 0.05 - (q < 0.1 ? 0.05 : 0));
};

/** A moulding all the way round something of w × h, `size` = how broad it is. */
function moulding(w: number, h: number, size: number, carved: boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const corner = [[1, 1], [-1, 1], [-1, -1], [1, -1]];
  const at = (side: number, t: number, p: number, len: number): [number, number, number] => {
    const [a, b] = [corner[side], corner[(side + 1) % 4]];
    const [o, d] = PROFILE[p];
    const [hw, hh] = [w / 2 + o * size, h / 2 + o * size];
    const s = (t - 0.5) * len;
    return [lerp(a[0], b[0], t) * hw, lerp(a[1], b[1], t) * hh, (d + (carved ? leaves(s / size, o) : 0)) * size];
  };
  for (let side = 0; side < 4; side++) {
    const len = side % 2 ? h : w;
    const n = carved ? Math.max(8, Math.round((len / size) * 15)) : 1;
    for (let j = 0; j < n; j++) {
      for (let p = 0; p < PROFILE.length - 1; p++) {
        const [a, b, c, d] = [at(side, j / n, p, len), at(side, j / n, p + 1, len), at(side, (j + 1) / n, p + 1, len), at(side, (j + 1) / n, p, len)];
        pos.push(...a, ...b, ...c, ...a, ...c, ...d);
      }
    }
  }
  const raw = new THREE.BufferGeometry();
  raw.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const joined = mergeVertices(raw, 1e-4);
  const g = toCreasedNormals(joined, 0.7);
  raw.dispose();
  if (g !== joined) joined.dispose();
  return g;
}

/** A scallop: it covers the corners, where the leaves meet. */
function shell(r: number, lobes = 9): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, lobes * 8, 9);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = p.getX(i) + 0.5;
    const q = p.getY(i) + 0.5;
    const a = lerp(-1.95, 1.95, u);
    const rib = Math.abs(Math.sin(u * lobes * PI));
    const R = r * (0.06 + 0.94 * q) * (0.9 + 0.1 * rib);
    p.setXYZ(i, Math.sin(a) * R, Math.cos(a) * R, r * (0.36 * Math.sin(0.35 + q * 1.9) + 0.1 * rib * q));
  }
  g.computeVertexNormals();
  return g;
}

/** A frame with everything on it: for a picture of w × h whose middle is the origin. */
export function goldFrame(mats: Mats, w: number, h: number, size = 0.62): THREE.Group {
  const g = new THREE.Group();
  const gold = mats.get('gold');
  const b = new Build();
  const tone = (x: number, y: number, _z: number, c: THREE.Color): void => void c.set(GOLD).multiplyScalar(0.9 + 0.12 * Math.sin(x * 7 + y * 9));
  b.add(gold, moulding(w, h, size, true), tone);
  const out = 0.5 * size;
  for (const [sx, sy] of [[1, 1], [-1, 1], [-1, -1], [1, -1]]) {
    b.add(gold, shell(0.72 * size), GOLD, [sx * (w / 2 + out * 0.9), sy * (h / 2 + out * 0.9), 0.4 * size], [0, 0, Math.atan2(-sx, sy)]);
    b.add(gold, ball(0.13 * size, 14, 10), '#ffe09a', [sx * (w / 2 + out * 0.86), sy * (h / 2 + out * 0.86), 0.78 * size]);
  }
  // a crest at the top, and a smaller shell in the middle of the other sides
  b.add(gold, shell(0.82 * size, 11), GOLD, [0, h / 2 + 0.6 * size, 0.38 * size]);
  b.add(gold, plate((s) => star(s, 0.26 * size, 0.45), 0.08 * size, 0.02), '#ffe09a', [0, h / 2 + 0.82 * size, 0.82 * size]);
  b.add(gold, shell(0.5 * size, 7), GOLD, [0, -h / 2 - 0.52 * size, 0.42 * size], [0, 0, PI]);
  for (const s of [-1, 1]) b.add(gold, shell(0.5 * size, 7), GOLD, [s * (w / 2 + 0.52 * size), 0, 0.42 * size], [0, 0, -s * PI / 2]);
  // beads along the picture
  const r = 0.045 * size;
  const bead = (x: number, y: number) => b.add(gold, new THREE.IcosahedronGeometry(r, 1), '#ffd98a', [x, y, 0.29 * size]);
  const inset = 0.14 * size;
  for (const [len, across] of [[w, 0], [h, 1]] as const) {
    const n = Math.round((len + inset * 2) / (r * 3.1));
    for (let i = 0; i < n; i++) {
      const s = ((i + 0.5) / n - 0.5) * (len + inset * 2);
      for (const k of [-1, 1]) if (across) bead(k * (w / 2 + inset), s); else bead(s, k * (h / 2 + inset));
    }
  }
  b.into(g);
  g.name = 'frame';
  return g;
}

// ───────────────────────────── what hangs in them ─────────────────────────────

// (finished colours: a photograph must look exactly as it did on the phone, see COMPOSITE_FRAG)
const PHOTO = /* glsl */ `
  uniform sampler2D tPic; uniform float uLit; uniform vec2 uSize;
  varying vec2 vUv;
  void main() {
    vec3 col = texture2D(tPic, vUv).rgb;
    // the frame throws a little shadow on it from above
    vec2 d = vec2(min(vUv.x, 1.0 - vUv.x) * uSize.x, (1.0 - vUv.y) * uSize.y);
    col *= mix(0.62, 1.0, smoothstep(0.0, 0.13, d.y)) * mix(0.84, 1.0, smoothstep(0.0, 0.06, d.x));
    gl_FragColor = vec4(col * uLit, 8.0);
  }
`;
const SCAN = /* glsl */ `
  uniform float uLine; uniform float uOn; uniform vec2 uSize; uniform float uTime;
  varying vec2 vUv;
  void main() {
    vec2 p = vUv * uSize;
    float d = (vUv.y - uLine) * uSize.y;
    float line = exp(-abs(d) * 26.0) * 1.6 + exp(-abs(d) * 5.0) * 0.35;
    float behind = d > 0.0 ? exp(-d * 1.5) : 0.0;
    vec2 g = abs(fract(p / 0.32) - 0.5) * 0.32;
    float grid = max((1.0 - smoothstep(0.0, 0.012, 0.16 - g.x)), (1.0 - smoothstep(0.0, 0.012, 0.16 - g.y)));
    float a = line + behind * (0.1 + 0.35 * grid);
    gl_FragColor = vec4(vec3(0.32, 1.0, 0.58) * a * uOn * (0.95 + 0.05 * sin(uTime * 7.0)), 1.0);
  }
`;
const PLAIN = 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';

const NX = 78;
const NY = 14;

/** One half of the curtain. `side` −1 = the left one. */
class Half {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
  constructor(mat: THREE.Material, private readonly side: -1 | 1) {
    const g = new THREE.PlaneGeometry(1, 1, NX, NY);
    g.deleteAttribute('uv');
    const n = (NX + 1) * (NY + 1);
    const col = new Float32Array(n * 3);
    const c = new THREE.Color();
    for (let i = 0; i < n; i++) {
      const v = Math.floor(i / (NX + 1)) / NY;
      c.set(v > 0.9 ? '#ffc65a' : RED);
      col.set([c.r, c.g, c.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    for (const k of ['position', 'normal']) (g.attributes[k] as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.frustumCulled = false;
  }
  /** 0 = shut, 1 = open; the hem comes `lag` later than the rings do. */
  set(open: number, lag: number, t: number, stir: number): void {
    const p = this.mesh.geometry.attributes.position as THREE.BufferAttribute;
    const { w, h } = HIDE;
    for (let j = 0; j <= NY; j++) {
      const v = j / NY;
      const o = clamp(open - lag * v * v);
      const inner = lerp(-0.12, w - 0.55, o);
      const outer = w + 0.06 * o;
      const deep = lerp(0.075, 0.2, o) * (0.6 + 0.4 * v);
      for (let i = 0; i <= NX; i++) {
        const u = i / NX;
        const a = u * PI * 2 * 9.5;
        const sway = Math.sin(t * 1.3 + u * 5) * 0.02 * v + Math.sin(t * 9 + u * 14 + v * 5) * 0.09 * stir * v;
        const x = lerp(outer, inner, u) + Math.cos(a * 2) * deep * 0.16 * o;
        p.setXYZ(j * (NX + 1) + i, this.side * x, HIDE.h / 2 - v * h, Math.sin(a) * deep + Math.sin(a * 0.37 + 1) * 0.05 + sway);
      }
    }
    p.needsUpdate = true;
    this.mesh.geometry.computeVertexNormals();
  }
}

/** A frame on the wall, with a curtain in front of it until it has something to show. */
export class Exhibit {
  readonly root = new THREE.Group();
  /** The picture itself (units). */
  w = 5.5;
  h = 4.12;
  /** How far the curtain has been drawn (0–1), and how much somebody is rummaging behind it. */
  open = 0;
  stir = 0;
  /** Its own lamp (0–1). */
  lit = 0;
  /** Where Kurt's scanner has got to: 1 = the top, 0 = the bottom; `scanning` = how strong the light is. */
  line = 1;
  scanning = 0;
  private lag = 0;
  private was = -1;
  private t = Math.random() * 9;
  private frame: THREE.Group | null = null;
  private pic: THREE.Texture | null = null;
  private readonly photo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly scan: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly halves: Half[];
  private readonly plaque: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly lampMat = new THREE.MeshBasicMaterial({ color: '#fff0cc', toneMapped: false });
  private readonly beam = new Beam('#ffe2ac', 2.9);
  readonly spot = new THREE.SpotLight('#ffe9c6', 0, 26, 0.42, 0.55, 1.4);

  constructor(private readonly mats: Mats, readonly side: -1 | 1) {
    const { root } = this;
    root.position.set(side * HANG.x, HANG.y, 0);
    const size = new THREE.Vector2(1, 1);
    this.photo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ name: 'MuseumPhoto', vertexShader: PLAIN, fragmentShader: PHOTO, blending: THREE.NoBlending, toneMapped: false, uniforms: { tPic: { value: null }, uLit: { value: 0 }, uSize: { value: size } } }));
    this.photo.position.z = 0.09;
    this.photo.visible = false;
    this.scan = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.ShaderMaterial({ name: 'ArtScan', vertexShader: PLAIN, fragmentShader: SCAN, transparent: true, depthWrite: false, ...LIGHT, uniforms: { uLine: { value: 1 }, uOn: { value: 0 }, uSize: { value: size }, uTime: { value: 0 } } }));
    this.scan.position.z = 0.1;
    this.scan.visible = false;
    root.add(this.photo, this.scan);

    // the curtain on its rod
    const cloth = velvet(mats).clone() as THREE.MeshStandardMaterial;
    cloth.onBeforeCompile = (velvet(mats) as THREE.MeshStandardMaterial).onBeforeCompile;
    cloth.customProgramCacheKey = (velvet(mats) as THREE.MeshStandardMaterial).customProgramCacheKey;
    cloth.side = THREE.DoubleSide;
    this.halves = [new Half(cloth, -1), new Half(cloth, 1)];
    const hang = new THREE.Group();
    hang.position.z = 0.98;
    for (const h of this.halves) hang.add(h.mesh);
    root.add(hang);
    const b = new Build();
    const gold = mats.get('gold');
    const top = HIDE.h / 2 + 0.06;
    b.add(gold, cyl(0.075, 0.075, HIDE.w * 2 + 0.2, 18).rotateZ(PI / 2), GOLD, [0, top, 0.98]);
    // (towards the door there's only room for a small knob: the letters are there)
    b.add(gold, turned([[0, 0], [0.11, 0.02], [0.13, 0.08], [0.07, 0.14], [0.16, 0.26], [0.17, 0.36], [0.1, 0.48], [0, 0.56]], 20).rotateZ(-side * PI / 2), GOLD, [side * (HIDE.w + 0.1), top, 0.98]);
    b.add(gold, ball(0.12, 16, 12), GOLD, [-side * (HIDE.w + 0.12), top, 0.98]);
    for (const s of [-1, 1]) b.add(gold, cyl(0.05, 0.05, 1.0, 10).rotateX(PI / 2), GOLD, [s * (HIDE.w - 0.1), top, 0.5]);
    // the lamp above it, on a long arm
    b.add(gold, new THREE.TorusGeometry(0.55, 0.04, 8, 18, PI / 2), GOLD, [0, top + 0.12, 0.72], [0, -PI / 2, PI / 2]);
    b.add(gold, cyl(0.2, 0.2, 2.1, 20, true).rotateZ(PI / 2), GOLD, [0, top + 0.72, 1.3]);
    for (const s of [-1, 1]) b.add(gold, disc(0.2, 0.05, 0, 0.015, 18).rotateZ(PI / 2), GOLD, [s * 1.05 + 0.025, top + 0.72, 1.3]);
    b.into(root);
    const lamp = new THREE.Mesh(cyl(0.08, 0.08, 1.9, 10).rotateZ(PI / 2), this.lampMat);
    lamp.position.set(0, top + 0.6, 1.33);
    lamp.userData.noShadow = true;
    root.add(lamp);

    this.plaque = new THREE.Mesh(new THREE.PlaneGeometry(2.3, 0.62), new THREE.MeshStandardMaterial({ roughness: 0.42, metalness: 0.35, color: '#fff4dc' }));
    // (thick enough to come out in front of the rail that runs along the wall)
    const brass = new THREE.Mesh(box(2.42, 0.74, 0.22, 0.03), gold);
    brass.position.set(0, -HANG.y + 1.62, 0.11);
    this.plaque.position.set(0, -HANG.y + 1.62, 0.224);
    root.add(brass, this.plaque);

    this.beam.aim(new THREE.Vector3(side * -0.6, 6.0, 7.2), new THREE.Vector3(0, -0.4, 0.2));
    onlyLight(this.beam.mesh);
    root.add(this.beam.mesh);
    this.spot.position.set(side * -0.6, 6.0, 8.2);
    this.spot.target.position.set(0, 0, 0);
    root.add(this.spot, this.spot.target);
    this.label('?', '');
    this.fit(4 / 3);
    this.update(0);
  }

  /** The frame is made to measure: it's allowed to be anything from tall to wide. */
  private fit(ratio: number): void {
    const r = clamp(ratio, 0.72, 1.8);
    // as large as the place allows
    this.w = Math.min(5.75, 4.9 * r);
    this.h = this.w / r;
    if (this.h > 4.9) [this.w, this.h] = [4.9 * r, 4.9];
    if (this.frame) {
      this.root.remove(this.frame);
      this.frame.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    }
    this.frame = goldFrame(this.mats, this.w, this.h);
    this.root.add(this.frame);
    for (const m of [this.photo, this.scan]) m.scale.set(this.w + 0.02, this.h + 0.02, 1);
    (this.photo.material.uniforms.uSize.value as THREE.Vector2).set(this.w, this.h);
  }
  static ratio(w: number, h: number): number {
    return clamp(w / h, 0.72, 1.8);
  }

  /** Something to hang in it (while the curtain is drawn). */
  hangUp(c: HTMLCanvasElement): void {
    const ratio = c.width / c.height;
    if (Math.abs(ratio - this.w / this.h) > 0.02) this.fit(ratio);
    this.pic?.dispose();
    const t = (this.pic = new THREE.CanvasTexture(c));
    // (the shader hands the colours on as they are)
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    this.photo.material.uniforms.tPic.value = t;
    this.photo.visible = true;
  }
  get full(): boolean {
    return this.pic !== null;
  }

  /** The little sign under it. */
  label(title: string, by: string): void {
    const old = this.plaque.material.map;
    this.plaque.material.map = canvasTex(920, 248, (g, w, h) => {
      const m = g.createLinearGradient(0, 0, 0, h);
      m.addColorStop(0, '#ffe7a6');
      m.addColorStop(0.5, '#e3b04e');
      m.addColorStop(1, '#c98a2e');
      g.fillStyle = m;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#6a3d0c';
      g.lineWidth = 6;
      g.strokeRect(14, 14, w - 28, h - 28);
      g.fillStyle = '#3a1c04';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let px = 104;
      do g.font = `900 ${px}px ${FONT_HEAD}`;
      while (g.measureText(title).width > w - 90 && (px -= 4) > 30);
      g.fillText(title, w / 2, by ? h * 0.4 : h * 0.52);
      g.font = `400 58px ${FONT_BOOK}`;
      if (by) g.fillText(by, w / 2, h * 0.76);
    });
    this.plaque.material.needsUpdate = !old;
    old?.dispose();
  }

  update(dt: number): void {
    this.t += dt;
    // the hem hurries after the rings
    const speed = dt > 0 && this.was >= 0 ? clamp((this.open - this.was) / dt / 1.4, -1, 1) : 0;
    this.lag += (speed * 0.42 - this.lag) * (1 - Math.exp(-dt * 6));
    this.stir = Math.max(0, this.stir - dt * 0.7);
    if (this.open < 0.999 || Math.abs(this.lag) > 0.004 || this.was < 1) for (const h of this.halves) h.set(this.open, this.lag, this.t, this.stir);
    this.was = this.open;
    this.spot.intensity = 190 * this.lit;
    this.beam.opacity = 0.05 * this.lit;
    this.lampMat.color.set('#fff0cc').multiplyScalar(0.3 + 2.1 * this.lit);
    this.photo.material.uniforms.uLit.value = 0.16 + 0.84 * Math.min(1, this.lit);
    const u = this.scan.material.uniforms;
    this.scan.visible = this.scanning > 0.01;
    u.uLine.value = this.line;
    u.uOn.value = this.scanning;
    u.uTime.value = this.t;
  }

  /** Where the scanner's line is, in the world (`end` −1 … 1). */
  onLine(end: number, out: THREE.Vector3): THREE.Vector3 {
    return out.set(this.root.position.x + (end * this.w) / 2, this.root.position.y + (this.line - 0.5) * this.h, 0.16);
  }

  dispose(): void {
    this.pic?.dispose();
    this.plaque.material.map?.dispose();
    this.spot.dispose();
  }
}

// ───────────────────────────── the hall ─────────────────────────────

/** Silk with leaves in it: the same colour twice, one of them shines a little more. */
function silk(): THREE.CanvasTexture {
  return canvasTex(512, 640, (g, w, h) => {
    g.fillStyle = SILK;
    g.fillRect(0, 0, w, h);
    const leaf = (l: number, wide: number) => {
      g.beginPath();
      g.moveTo(0, 0);
      g.bezierCurveTo(wide, -l * 0.35, wide * 0.7, -l * 0.8, 0, -l);
      g.bezierCurveTo(-wide * 0.7, -l * 0.8, -wide, -l * 0.35, 0, 0);
      g.fill();
    };
    const motif = (x: number, y: number) => {
      g.save();
      g.translate(x, y);
      g.fillStyle = '#1b6460';
      for (let i = -4; i <= 4; i++) {
        g.save();
        g.rotate(i * 0.36);
        g.translate(0, -26);
        leaf(118 - Math.abs(i) * 13, 21 - Math.abs(i));
        g.restore();
      }
      g.fillStyle = SILK;
      for (let i = -3; i <= 3; i++) {
        g.save();
        g.rotate(i * 0.36);
        g.translate(0, -44);
        leaf(66 - Math.abs(i) * 8, 7);
        g.restore();
      }
      g.fillStyle = '#1f6d67';
      g.beginPath();
      g.arc(0, -10, 20, 0, 7);
      g.fill();
      // two scrolls below, and a stem
      g.strokeStyle = '#1b6460';
      g.lineWidth = 11;
      g.lineCap = 'round';
      for (const s of [-1, 1]) {
        g.beginPath();
        for (let a = 0; a < 5.4; a += 0.2) g.lineTo(s * (18 + 34 + Math.cos(a) * (36 - a * 5)), 52 - Math.sin(a) * (36 - a * 5));
        g.stroke();
        g.save();
        g.translate(s * 22, 92);
        g.rotate(s * 2.2);
        leaf(70, 15);
        g.restore();
      }
      g.beginPath();
      g.moveTo(0, 12);
      g.lineTo(0, 118);
      g.stroke();
      g.restore();
    };
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h], [w / 2, h / 2]]) motif(x, y);
    // threads
    for (let y = 0; y < h; y += 4) {
      g.fillStyle = `rgba(${y % 8 ? '255,255,255' : '0,0,0'},.018)`;
      g.fillRect(0, y, w, 2);
    }
  }, { repeat: [1, 1] });
}

/** Boards laid in a zigzag, waxed every night by somebody who doesn't exist. */
const PARQUET = /* glsl */ `
  vec2 q = vMw.xz * vec2(0.62, 1.0);
  float col = floor(q.x);
  float u = fract(q.x);
  float up = mod(col, 2.0) < 0.5 ? 1.0 : -1.0;
  float v = (vMw.z + up * u * 1.15) * 2.35;
  float id = floor(v);
  float f = fract(v);
  float w = max(fwidth(vMw.z) * 2.6, 1e-4);
  float r1 = fract(sin(dot(vec2(col, id), vec2(12.9898, 78.233))) * 43758.5453);
  float r2 = fract(sin(dot(vec2(id, col), vec2(39.346, 11.135))) * 24634.6345);
  // the grain runs along each board
  vec2 along = vec2(u * 1.5 + r1 * 9.0, f * 1.0);
  float g1 = sin(along.y * 34.0 + sin(along.x * 5.0 + r1 * 20.0) * 2.4 + r2 * 30.0) * (1.0 - smoothstep(0.02, 0.35, w));
  float tone = 0.74 + 0.34 * r1 + 0.07 * g1;
  vec3 wood = mix(vec3(0.42, 0.205, 0.085), vec3(0.62, 0.36, 0.17), r2) * tone;
  float gap = min(min(f, 1.0 - f) / 2.35, min(u, 1.0 - u) / 0.62);
  float seam = 1.0 - smoothstep(0.004, 0.004 + max(w * 0.6, 0.01), gap);
  wood *= 1.0 - seam * 0.6 * (1.0 - smoothstep(0.1, 0.5, w));
  diffuseColor.rgb = wood;
  mShine = (0.8 + 0.2 * r2) * (1.0 - seam * 0.5);
  // no board lies exactly like the next one
  mBend = (vec2(r1, r2) - 0.5) * 0.006;
`;

/** Marble one can turn anything into: snow white, with grey veins. `stone.value` = how high up it goes. */
export function marble(stone: { value: number }, face = false): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial(face ? { transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, roughness: 0.5 } : { vertexColors: true, roughness: 0.42 });
  surface(m, { grain: 'plaster', size: 1.4, tint: 0.06, bump: 0.1, rim: '#fff4e0', rimK: 0.22, wrap: 0.05 });
  const before = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.uniforms.uStone = stone;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vMarble;').replace('#include <project_vertex>', '#include <project_vertex>\nvMarble = (modelMatrix * vec4(transformed, 1.0)).xyz;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nuniform float uStone; varying vec3 vMarble; float vEdge = 0.0;')
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 q = vMarble * 0.9;
          float wob = sin(q.x * 9.0 + q.z * 7.0) * 0.05 + sin(q.x * 23.0 - q.z * 17.0) * 0.025;
          float k = 1.0 - smoothstep(0.0, 0.03, vMarble.y + wob - uStone);
          vEdge = (1.0 - smoothstep(0.0, 0.16, abs(vMarble.y + wob - uStone)));
          float vein = abs(sin(q.x * 2.1 + q.y * 3.4 + sin(q.y * 2.7 + q.z * 3.1) * 1.7 + sin(q.x * 5.3 - q.z * 4.1) * 0.6));
          float l = dot(diffuseColor.rgb, vec3(0.3, 0.59, 0.11));
          vec3 white = ${face ? 'mix(vec3(0.30, 0.28, 0.27), vec3(0.84, 0.82, 0.78), smoothstep(0.0, 0.85, l))' : 'vec3(0.86, 0.84, 0.80) * mix(0.66, 1.0, smoothstep(0.0, 0.45, l)) * mix(0.8, 1.0, smoothstep(0.0, 0.16, vein))'};
          diffuseColor.rgb = mix(diffuseColor.rgb, white, k);
        }`,
      )
      .replace('#include <opaque_fragment>', 'outgoingLight += vec3(1.0, 0.86, 0.6) * vEdge * 1.3;\n#include <opaque_fragment>');
  };
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|marble${face ? 'face' : ''}`;
  return m;
}

export class Museum {
  readonly root = new THREE.Group();
  readonly floor: Mirror;
  readonly left: Exhibit;
  readonly right: Exhibit;
  /** Lights up the marble Kurt. */
  readonly spot = new THREE.SpotLight('#dfe8ff', NICHE, 22, 0.62, 0.6, 1.3);
  private readonly waste: { dispose(): void }[] = [];

  constructor(private readonly mats: Mats) {
    this.left = new Exhibit(mats, -1);
    this.right = new Exhibit(mats, 1);
    // (a little beyond the walls, so that there's no crack)
    const wood = new THREE.MeshStandardMaterial({ roughness: 0.3, envMapIntensity: 0.4 });
    this.floor = new Mirror(new THREE.PlaneGeometry(HALL.w * 2 + 0.4, 45), wood, { straight: 0.13, along: 0.8, blur: 6, paint: PARQUET, key: 'parquet' });
    this.floor.mesh.rotation.x = -PI / 2;
    this.floor.mesh.position.set(0, 0, 15);
    this.root.add(this.floor.mesh, this.left.root, this.right.root);
  }

  async build(): Promise<void> {
    const { mats, root } = this;
    await fontsReady('900 "Playfair Display"', 'italic 700 "Playfair Display"', '400 "Old Standard TT"', '700 "Old Standard TT"', '700 Cinzel');
    this.walls();
    await breathe();
    this.wood();
    await breathe();
    this.door();
    await breathe();
    this.ropes();
    this.plinths();
    await breathe();

    // his name over the door, in letters like on a temple
    const gold = mats.get('gold');
    const b = new Build();
    const [big, small] = T.museumSign;
    const width = (geo: THREE.BufferGeometry) => {
      geo.computeBoundingBox();
      return geo.boundingBox!.max.x - geo.boundingBox!.min.x;
    };
    const put = (text: string, most: number, height: number, y: number) => {
      const geo = lettering(text, { height, depth: 0.22, bevel: 0.05, gap: 0.06, font: FONT_FILM });
      b.add(gold, geo, (_x, gy, _z, c) => c.set('#ffb545').lerp(new THREE.Color('#fff0c0'), clamp((gy - y) / height)), [0, y, 0.2], [0, 0, 0], Math.min(1, most / width(geo)));
    };
    put(big, 5.9, 0.8, 8.95);
    await breathe();
    put(small, 5.5, 0.44, 8.2);
    b.into(root);
    await breathe();

    // the collection
    const kurt = await kurtPicture();
    const art = await paintAll(kurt, T.notCake);
    const hang = (c: HTMLCanvasElement, name: string, h: number, x: number, y: number, z: number, turn: number, how: 'gold' | 'black') => {
      const w = (h * c.width) / c.height;
      const g = new THREE.Group();
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 8;
      const m = new THREE.MeshStandardMaterial({ map, roughness: 0.55, envMapIntensity: 0.3, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.16 });
      const pic = new THREE.Mesh(new THREE.PlaneGeometry(w, h), m);
      pic.position.z = 0.07;
      g.add(pic);
      if (how === 'gold') g.add(goldFrame(mats, w, h, 0.36));
      else {
        const f = new Build();
        for (const s of [-1, 1]) f.add(mats.get('gloss'), box(w + 0.24, 0.12, 0.16, 0.02), '#1a1418', [0, (s * (h + 0.12)) / 2, 0.08]).add(mats.get('gloss'), box(0.12, h, 0.16, 0.02), '#1a1418', [(s * (w + 0.12)) / 2, 0, 0.08]);
        f.into(g);
      }
      const sign = canvasTex(400, 84, (q, sw, sh) => {
        q.fillStyle = '#f6efdf';
        q.fillRect(0, 0, sw, sh);
        q.fillStyle = '#2a1a10';
        q.textAlign = 'center';
        q.textBaseline = 'middle';
        let px = 44;
        do q.font = `italic 700 ${px}px ${FONT_HEAD}`;
        while (q.measureText(name).width > sw - 26 && (px -= 2) > 14);
        q.fillText(name, sw / 2, sh / 2 + 2);
      });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 0.273), new THREE.MeshStandardMaterial({ map: sign, roughness: 0.6 }));
      label.position.set(0, -h / 2 - 0.72, 0.03);
      g.add(label);
      g.position.set(x, y, z);
      g.rotation.y = turn;
      root.add(g);
      this.waste.push(map, sign);
    };
    const [m1, m2, m3, m4, m5, m6] = T.paintings;
    hang(art.mona, m1, 3.2, -13.0, 5.3, 0, 0, 'gold');
    hang(art.scream, m2, 3.2, 13.0, 5.3, 0, 0, 'gold');
    await breathe();
    const s = HALL.w - 0.02;
    hang(art.night, m3, 3.0, -s, 5.3, 4.6, PI / 2, 'gold');
    hang(art.quiet, m4, 3.1, -s, 5.3, 10.2, PI / 2, 'gold');
    hang(art.squares, m5, 3.0, s, 5.3, 4.6, -PI / 2, 'black');
    hang(art.cake, m6, 2.7, s, 5.3, 10.2, -PI / 2, 'gold');
    await breathe();
    this.thinker();
  }

  private walls(): void {
    const { mats, root } = this;
    const map = silk();
    this.waste.push(map);
    const m = mats.dress(new THREE.MeshStandardMaterial({ map, roughness: 0.6, envMapIntensity: 0.5 }), { grain: 'cloth', size: 0.5, bump: 0.12, tint: 0.05 });
    const uv = (g: THREE.BufferGeometry) => {
      const [p, t] = [g.attributes.position, g.attributes.uv];
      for (let i = 0; i < p.count; i++) t.setXY(i, p.getX(i) / 2.7 + 0.5, p.getY(i) / 3.375);
      return g;
    };
    // the end wall, with a hole for the door
    const shape = new THREE.Shape();
    shape.moveTo(-HALL.w, 0);
    around(shape, DOOR.w, -1);
    shape.lineTo(HALL.w, 0);
    shape.lineTo(HALL.w, HALL.h);
    shape.lineTo(-HALL.w, HALL.h);
    shape.closePath();
    const end = new THREE.Mesh(uv(new THREE.ShapeGeometry(shape, 40)), m);
    end.receiveShadow = true;
    root.add(end);
    for (const s of [-1, 1]) {
      const side = new THREE.Mesh(uv(new THREE.PlaneGeometry(38, HALL.h).translate(0, HALL.h / 2, 0)), m);
      side.position.set(s * HALL.w, 0, 18);
      side.rotation.y = (-s * PI) / 2;
      side.receiveShadow = true;
      root.add(side);
    }
    // the ceiling: coffers with a golden rose in each
    const lid = canvasTex(512, 512, (g, w, h) => {
      g.fillStyle = '#d9cdb6';
      g.fillRect(0, 0, w, h);
      for (const [k, c] of [[36, '#b9ab90'], [52, '#efe6d4'], [70, '#a99a7c'], [84, '#1d5a58']] as const) {
        g.fillStyle = c;
        g.fillRect(k, k, w - k * 2, h - k * 2);
      }
      g.translate(w / 2, h / 2);
      for (let i = 0; i < 12; i++) {
        g.rotate(PI / 6);
        g.fillStyle = i % 2 ? '#e8b04a' : '#ffd88a';
        g.beginPath();
        g.ellipse(0, -62, 19, 50, 0, 0, 7);
        g.fill();
      }
      g.fillStyle = '#fff0c0';
      g.beginPath();
      g.arc(0, 0, 26, 0, 7);
      g.fill();
    }, { repeat: [11, 13] });
    this.waste.push(lid);
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(HALL.w * 2, 38).rotateX(PI / 2), new THREE.MeshStandardMaterial({ map: lid, roughness: 0.85 }));
    roof.position.set(0, HALL.h, 18);
    roof.userData.noShadow = true;
    root.add(roof);
  }

  /** Panels along the floor, and the cornice under the ceiling. */
  private wood(): void {
    const { mats, root } = this;
    const b = new Build();
    const paint = mats.get('gloss');
    const gold = mats.get('gold');
    const wide = (geo: () => THREE.BufferGeometry, color: string, mat: THREE.Material, from: number, to: number, y: number, z: number) => {
      const len = to - from;
      b.add(mat, geo().rotateY(PI / 2), color, [(from + to) / 2, y, z], [0, 0, 0], [len, 1, 1]);
    };
    // one long profile per piece: z (out from the wall) and y
    const bar = (pts: [number, number][]) => () => {
      const s = new THREE.Shape(pts.map(([z, y]) => new THREE.Vector2(-z, y)));
      return new THREE.ExtrudeGeometry(s, { depth: 1, bevelEnabled: false }).translate(0, 0, -0.5);
    };
    const skirting = bar([[0, 0], [0.16, 0], [0.16, 0.34], [0.1, 0.4], [0.1, 0.46], [0, 0.5]]);
    const rail = bar([[0, 1.62], [0.08, 1.64], [0.17, 1.74], [0.17, 1.8], [0.06, 1.86], [0, 1.88]]);
    const crown = bar([[0, 10.1], [0.1, 10.14], [0.12, 10.36], [0.24, 10.44], [0.28, 10.8], [0.52, 11.1], [0.62, 11.3], [0.62, 11.6], [0, 11.6]]);
    const run = (from: number, to: number) => {
      const len = to - from;
      b.add(paint, new THREE.BoxGeometry(len, 1.66, 0.05), CREAM, [(from + to) / 2, 0.83, 0.02]);
      wide(skirting, CREAM, paint, from, to, 0, 0);
      wide(rail, CREAM, paint, from, to, 0, 0);
      const n = Math.max(1, Math.round(len / 1.9));
      for (let i = 0; i < n; i++) {
        const x = from + ((i + 0.5) / n) * len;
        const w = len / n - 0.34;
        for (const s of [-1, 1]) {
          b.add(paint, box(w, 0.06, 0.05, 0.02, 1), '#fff9ea', [x, 1.05 + s * 0.4, 0.06]);
          b.add(paint, box(0.06, 0.86, 0.05, 0.02, 1), '#fff9ea', [x + (s * w) / 2, 1.05, 0.06]);
        }
      }
    };
    const lap = (len: number) => {
      wide(crown, CREAM, paint, -len / 2, len / 2, 0, 0);
      b.add(gold, new THREE.BoxGeometry(len, 0.05, 0.03), GOLD, [0, 10.4, 0.2]);
      const n = Math.round(len / 0.5);
      for (let i = 0; i < n; i++) b.add(paint, new THREE.BoxGeometry(0.26, 0.22, 0.16), '#fff9ea', [((i + 0.5) / n - 0.5) * len, 10.62, 0.34]);
      // the rail the pictures hang on
      b.add(gold, cyl(0.035, 0.035, len, 8).rotateZ(PI / 2), GOLD, [0, 9.86, 0.07]);
    };
    run(-HALL.w, -DOOR.w - 0.5);
    run(DOOR.w + 0.5, HALL.w);
    lap(HALL.w * 2);
    for (const s of [-1, 1]) {
      b.at([s * HALL.w, 0, 10], [0, (-s * PI) / 2, 0]);
      run(-10, 10);
      lap(20);
    }
    b.at();
    b.into(root);
  }

  /** The doorway, and the little round room behind it. */
  private door(): void {
    const { mats, root } = this;
    const b = new Build();
    const paint = mats.get('gloss');
    const gold = mats.get('gold');
    const band = (inner: number, outer: number, depth: number, z: number, color: string, mat = paint) => {
      const s = new THREE.Shape();
      s.moveTo(-outer, 0);
      around(s, inner, -1);
      s.lineTo(outer, 0);
      around(s, outer, 1);
      s.closePath();
      b.add(mat, new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 36 }), color, [0, 0, z]);
    };
    band(DOOR.w, DOOR.w + 0.5, 0.12, 0, CREAM);
    band(DOOR.w + 0.12, DOOR.w + 0.34, 0.1, 0.12, '#fff9ea');
    band(DOOR.w + 0.2, DOOR.w + 0.26, 0.06, 0.22, GOLD, gold);
    band(DOOR.w, DOOR.w + 0.12, 1.2, -1.2, CREAM);
    // the stone that holds it all together: with a face, of course
    b.add(paint, plate((s) => {
      s.moveTo(-0.3, 0);
      s.lineTo(0.3, 0);
      s.lineTo(0.46, 0.95);
      s.lineTo(-0.46, 0.95);
      s.closePath();
    }, 0.4, 0.04), '#fff9ea', [0, DOOR.y + DOOR.w - 0.1, 0.24]);
    b.add(gold, shell(0.36, 9), GOLD, [0, DOOR.y + DOOR.w + 0.28, 0.46]);
    // columns on both sides, with grooves
    for (const s of [-1, 1]) {
      const x = s * (DOOR.w + 0.72);
      const shaft = new THREE.CylinderGeometry(0.3, 0.34, DOOR.y - 1.1, 120, 1, true);
      const p = shaft.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const a = Math.atan2(p.getX(i), p.getZ(i));
        const k = 1 - 0.09 * Math.max(0, Math.sin(a * 18)) ** 0.6;
        p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
      }
      shaft.computeVertexNormals();
      b.add(paint, shaft, '#fff6e4', [x, 0.7 + (DOOR.y - 1.1) / 2, 0.42]);
      b.add(paint, box(0.96, 0.42, 0.96, 0.03), CREAM, [x, 0.21, 0.44]);
      b.add(paint, ring(0.36, 0.09, 40, 12).rotateX(PI / 2), CREAM, [x, 0.52, 0.42]);
      b.add(paint, ring(0.33, 0.06, 40, 12).rotateX(PI / 2), CREAM, [x, 0.66, 0.42]);
      const top = DOOR.y - 0.4;
      b.add(gold, ring(0.31, 0.05, 40, 10).rotateX(PI / 2), GOLD, [x, top + 0.02, 0.42]);
      for (const k of [-1, 1]) b.add(gold, new THREE.TorusGeometry(0.15, 0.06, 10, 26), GOLD, [x + k * 0.33, top + 0.2, 0.66]).add(gold, ball(0.09, 12, 8), '#ffe09a', [x + k * 0.33, top + 0.2, 0.7]);
      b.add(paint, box(0.92, 0.2, 0.86, 0.04), CREAM, [x, top + 0.22, 0.4]);
      b.add(paint, box(1.06, 0.16, 0.98, 0.03), '#fff9ea', [x, top + 0.42, 0.42]);
    }
    b.into(root);
    // a night sky all the way round, so that he has something to think about
    const stars = canvasTex(1024, 512, (g, w, h) => {
      const s = g.createLinearGradient(0, 0, 0, h);
      s.addColorStop(0, '#0d1442');
      s.addColorStop(1, '#2a3d92');
      g.fillStyle = s;
      g.fillRect(0, 0, w, h);
      for (let i = 0; i < 230; i++) {
        const [x, y, r] = [Math.random() * w, Math.random() * h * 0.9, 1 + Math.random() ** 3 * 7];
        g.fillStyle = `rgba(255,${200 + Math.random() * 50},130,${0.35 + Math.random() * 0.6})`;
        g.beginPath();
        for (let k = 0; k < 10; k++) g.lineTo(x + Math.sin((k / 5) * PI) * r * (k % 2 ? 0.42 : 1), y - Math.cos((k / 5) * PI) * r * (k % 2 ? 0.42 : 1));
        g.fill();
      }
    });
    this.waste.push(stars);
    const back = new THREE.Mesh(new THREE.CylinderGeometry(4.2, 4.2, 9, 48, 1, true, PI / 2, PI), new THREE.MeshStandardMaterial({ map: stars, roughness: 0.8, side: THREE.BackSide, emissive: '#ffffff', emissiveMap: stars, emissiveIntensity: 0.5 }));
    back.position.set(0, 4.5, -1.1);
    back.userData.noShadow = true;
    root.add(back);
    const lid = new THREE.Mesh(new THREE.CircleGeometry(4.3, 40, PI, PI).rotateX(PI / 2), new THREE.MeshBasicMaterial({ color: '#0b0f30' }));
    lid.position.set(0, 9, -1.1);
    root.add(lid);
    this.spot.position.set(1.5, 8.4, -0.5);
    this.spot.target.position.set(-0.1, 4.0, -3.1);
    root.add(this.spot, this.spot.target);
  }

  /** Do not touch. */
  private ropes(): void {
    const { mats, root } = this;
    const gold = mats.get('gold');
    const b = new Build();
    for (const s of [-1, 1]) {
      const xs = [3.5, 6.95, 10.4].map((x) => s * x);
      for (const x of xs) {
        b.add(gold, disc(0.32, 0.1, 0, 0.03, 26), GOLD, [x, 0, 2.7]);
        b.add(gold, cyl(0.055, 0.045, 1.1, 14), GOLD, [x, 0.6, 2.7]);
        b.add(gold, ball(0.12, 16, 12), GOLD, [x, 1.22, 2.7]);
      }
      for (let i = 0; i < 2; i++) {
        const c = new THREE.QuadraticBezierCurve3(new THREE.Vector3(xs[i], 1.08, 2.7), new THREE.Vector3((xs[i] + xs[i + 1]) / 2, 0.42, 2.7), new THREE.Vector3(xs[i + 1], 1.08, 2.7));
        b.add(velvet(mats), new THREE.TubeGeometry(c, 26, 0.07, 10), RED);
      }
    }
    b.into(root);
  }

  private plinths(): void {
    const { mats, root } = this;
    const b = new Build();
    const stone = mats.get('gloss', 1.5);
    for (const s of [-1, 1]) {
      b.at([s * PLINTH.x, 0, PLINTH.z]);
      b.add(stone, disc(PLINTH.r + 0.16, 0.16, 0, 0.05, 56), '#2c2a33');
      b.add(stone, disc(PLINTH.r - 0.04, PLINTH.y - 0.2, 0, 0.03, 56), '#cfc4b2', [0, 0.14, 0]);
      b.add(stone, disc(PLINTH.r + 0.06, 0.1, 0, 0.04, 56), '#ddd2c0', [0, PLINTH.y - 0.1, 0]);
      b.add(mats.get('gold'), ring(PLINTH.r, 0.035, 90, 8).rotateX(PI / 2), GOLD, [0, PLINTH.y - 0.12, 0]);
    }
    b.at().into(root);
  }

  /** He sits there and thinks. (Is it plugged in?) */
  private thinker(): void {
    const { root } = this;
    const stone = marble({ value: 99 });
    const plain = marble({ value: 99 });
    plain.vertexColors = false;
    const g = new THREE.Group();
    const k = new Kurt3D();
    // (his lamps would mean new shaders for everything in here)
    const off: THREE.Object3D[] = [];
    k.root.traverse((o) => {
      const m = (o as THREE.Mesh).material as THREE.MeshBasicMaterial | undefined;
      if (o instanceof THREE.Light || (m && (m.blending === THREE.AdditiveBlending || (m.isMeshBasicMaterial && m.map)))) off.push(o);
    });
    for (const o of off) o.removeFromParent();
    k.root.visible = true;
    k.root.scale.setScalar(0.82);
    k.root.rotation.set(0.1, 0.34, 0);
    k.root.position.set(-0.1, 2.58, -3.1);
    k.poseSpeed = 1000;
    k.puppet({ armL: [-0.25, 0.75, 0.82], armR: [-0.35, 2.05, 0.95], lean: 0.16, roll: 0, turn: 0, nod: 0.2 });
    k.update(0.6, 0, false);
    k.root.updateMatrixWorld(true);
    k.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        (m.material as THREE.Material).dispose();
        m.material = plain;
      }
    });
    g.add(k.root);
    const b = new Build();
    // the eyes: two lines somebody has cut in the stone
    const face = new Build();
    for (const s of [-1, 1]) face.add(stone, new THREE.TorusGeometry(0.17, 0.035, 8, 20, PI), '#1a1a1a', [s * 0.38, 0.08, 0.72], [0, 0, PI]);
    face.add(stone, box(0.42, 0.06, 0.05, 0.02), '#1a1a1a', [0.04, -0.27, 0.72], [0, 0, 0.1]);
    face.into(k.head);
    // a rough block to sit on, and a column under it all
    const rock = new THREE.IcosahedronGeometry(1, 5);
    const p = rock.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
      const n = 1 + Math.sin(x * 4 + 1) * Math.cos(y * 5) * 0.08 + Math.sin(z * 6 + x * 3) * 0.05;
      const flat = Math.min(y * n, 0.52);
      p.setXYZ(i, x * n * 1.06, flat, z * n * 0.95);
    }
    rock.computeVertexNormals();
    b.add(stone, rock, '#e6e2da', [-0.05, 2.86, -3.1], [0, 0.4, 0], [1.05, 0.72, 1.0]);
    b.add(stone, disc(1.35, 0.2, 0, 0.05, 48), '#fffaf0', [0, 2.22, -3.1]);
    b.add(stone, cyl(1.12, 1.12, 2.0, 48), '#e9e4da', [0, 1.22, -3.1]);
    b.add(stone, disc(1.4, 0.22, 0, 0.05, 48), '#fffaf0', [0, 0, -3.1]);
    b.into(g);
    g.name = 'thinker';
    root.add(g);
  }

  update(dt: number): void {
    this.left.update(dt);
    this.right.update(dt);
  }

  dispose(): void {
    this.floor.dispose();
    this.left.dispose();
    this.right.dispose();
    this.spot.dispose();
    for (const w of this.waste) w.dispose();
  }
}

/** Along the edge of a doorway that's 2 × `half` wide: from left to right (−1) or from right to left (1). */
function around(p: THREE.Path, half: number, way: -1 | 1): void {
  p.lineTo(way * half, 0);
  p.lineTo(way * half, DOOR.y);
  p.absarc(0, DOOR.y, half, way < 0 ? PI : 0, way < 0 ? 0 : PI, way < 0);
  p.lineTo(-way * half, 0);
}
