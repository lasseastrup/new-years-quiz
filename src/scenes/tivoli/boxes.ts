import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import type { BigKind, WorldId } from '../../content/boards.ts';
import { ease } from '../../engine/util.ts';
import { ball, cone, star, plate } from '../../figures/shapes.ts';
import { Toy } from '../../games/big/race-toy.ts';
import { Rng, canvasTex } from '../../games/kit.ts';
import { box } from '../../games/worlds/kit.ts';
import { card, hoop } from '../hall/machine.ts';
import { Mini, ROOM, litMaterial, type Lit } from './minis.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE FIELDS of round 2: glass boxes with a frame of neon and a tiny world
//  inside (minis.ts). When a field has been played, whoever won it stands in it
//  as a cardboard figure, in front of their team's colour.
//
//  `mesh` is the box itself: everything else hangs on it, so whoever moves,
//  turns or blows up the mesh takes all of it along.
// ─────────────────────────────────────────────────────────────────────────────

export const BOX = { w: 3.6, h: 2.46, d: 2.2, wall: 0.17 } as const;
const TAU = Math.PI * 2;

function rounded(w: number, h: number, r: number): [number, number][] {
  const out: [number, number][] = [];
  for (const [sx, sy, a0] of [[1, -1, -0.25], [1, 1, 0], [-1, 1, 0.25], [-1, -1, 0.5]] as const) {
    for (let i = 0; i <= 7; i++) {
      const a = (a0 + (i / 7) * 0.25) * TAU;
      out.push([sx * (w / 2 - r) + Math.cos(a) * r, sy * (h / 2 - r) + Math.sin(a) * r]);
    }
  }
  return out;
}
let shell: THREE.BufferGeometry | null = null;
/** A frame that's as deep as the box, with a back to it. */
function shellGeometry(): THREE.BufferGeometry {
  if (shell) return shell;
  const v = (p: [number, number][]) => p.map(([x, y]) => new THREE.Vector2(x, y));
  const { w, h, d, wall } = BOX;
  const o = { bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 3, curveSegments: 1 };
  const s = new THREE.Shape(v(rounded(w - 0.1, h - 0.1, 0.3)));
  s.holes.push(new THREE.Path(v(rounded(w - wall * 2 + 0.1, h - wall * 2 + 0.1, 0.2))));
  const frame = new THREE.ExtrudeGeometry(s, { ...o, depth: d - 0.1 }).translate(0, 0, -d / 2 + 0.05);
  const back = new THREE.ExtrudeGeometry(new THREE.Shape(v(rounded(w - 0.1, h - 0.1, 0.3))), { ...o, depth: 0.03 }).translate(0, 0, -d / 2 + 0.02);
  return (shell = mergeGeometries([frame, back]));
}

let tube: THREE.BufferGeometry | null = null;
let ice: THREE.BufferGeometry | null = null;
/** Snow on top, and icicles underneath. */
function iceGeometry(): THREE.BufferGeometry {
  if (ice) return ice;
  const t = new Toy();
  const rng = new Rng(77);
  for (let i = 0; i < 9; i++) {
    const x = -1.5 + i * 0.375;
    t.add('foam', ball(0.3, 14, 9), '#f2f8ff', [x, BOX.h / 2 + 0.03 + 0.05 * Math.sin(i * 2.1), rng.range(-0.1, 0.16)], [0, 0, 0], [1.1, 0.5 + 0.18 * Math.sin(i * 1.7) ** 2, 3.1]);
  }
  for (let i = 0; i < 13; i++) {
    const x = -1.62 + i * 0.27 + rng.range(-0.05, 0.05);
    const l = rng.range(0.16, 0.5);
    t.add('gloss', cone(rng.range(0.045, 0.075), l, 7), (_x, y, _z, o) => o.set('#dff3ff').lerp(new THREE.Color('#8fd0ff'), THREE.MathUtils.clamp((-BOX.h / 2 - y) * 2.2, 0, 1)), [x, -BOX.h / 2 - l / 2 + 0.03, 1.0], [Math.PI, 0, 0]);
  }
  return (ice = t.done());
}
let frostTex: THREE.Texture | null = null;
/** Ice flowers that have grown in from the edges of the glass. */
const frostPicture = (): THREE.Texture =>
  (frostTex ??= canvasTex(512, 336, (g, w, h) => {
    const rng = new Rng(9);
    g.strokeStyle = '#ffffff';
    g.lineCap = 'round';
    const twig = (x: number, y: number, a: number, l: number, n: number): void => {
      if (n <= 0 || l < 3) return;
      const [x1, y1] = [x + Math.cos(a) * l, y + Math.sin(a) * l];
      g.globalAlpha = 0.16 + n * 0.07;
      g.lineWidth = 0.7 + n * 0.55;
      g.beginPath();
      g.moveTo(x, y);
      g.lineTo(x1, y1);
      g.stroke();
      for (const s of [-1, 1]) twig(x + Math.cos(a) * l * 0.5, y + Math.sin(a) * l * 0.5, a + s * 0.95, l * 0.46, n - 1);
      twig(x1, y1, a + rng.range(-0.2, 0.2), l * 0.8, n - 1);
    };
    for (let i = 0; i < 74; i++) {
      const u = rng.next() * 2 * (w + h);
      const [x, y] = u < w ? [u, 0] : u < w + h ? [w, u - w] : u < 2 * w + h ? [u - w - h, h] : [0, u - 2 * w - h];
      // (thickest in the corners: the figures in the middle must be easy to read)
      const corner = Math.max(Math.abs(x / w - 0.5), Math.abs(y / h - 0.5)) * 2 * Math.min(Math.abs(x / w - 0.5) + 0.5, 1) * Math.min(Math.abs(y / h - 0.5) + 0.5, 1);
      twig(x, y, Math.atan2(h / 2 - y, w / 2 - x) + rng.range(-0.5, 0.5), 8 + 26 * corner * rng.range(0.6, 1.3), 4);
    }
    g.globalAlpha = 1;
    for (const [x, y] of [[0, 0], [w, 0], [0, h], [w, h]]) {
      const r = g.createRadialGradient(x, y, 0, x, y, 120);
      r.addColorStop(0, 'rgba(235,246,255,.75)');
      r.addColorStop(1, 'rgba(235,246,255,0)');
      g.fillStyle = r;
      g.fillRect(0, 0, w, h);
    }
  }));

// ───────────────────────────── who won it ─────────────────────────────

const BITS = ['#ffd23f', '#ff4d8d', '#3ddcff', '#4ce0a0', '#ffffff', '#a66bff'];
let bits: THREE.BufferGeometry | null = null;
/** What lies on the floor after a party. */
function litter(): THREE.BufferGeometry {
  if (bits) return bits;
  const t = new Toy();
  const rng = new Rng(21);
  for (let i = 0; i < 90; i++) t.add('foam', new THREE.BoxGeometry(0.07, 0.012, 0.045), rng.pick(BITS), [rng.range(-1.5, 1.5), -ROOM.y + rng.range(0.015, 0.05), rng.range(-0.85, 0.9)], [rng.range(-0.5, 0.5), rng.range(0, 3), rng.range(-0.5, 0.5)]);
  for (const s of [-1, 1]) t.add('gold', plate((q) => star(q, 0.2, 0.5), 0.07, 0.03), '#ffc93f', [s * 1.32, 0.78, -0.5], [0, 0, s * 0.25]);
  return (bits = t.done());
}

/** Rays in the team's colour (or in both of them). */
function raysTexture(colors: string[]): THREE.CanvasTexture {
  return canvasTex(512, 336, (g, w, h) => {
    const [cx, cy] = [w / 2, h * 0.82];
    colors.forEach((c, k) => {
      const col = new THREE.Color(c);
      const [lo, hi] = [col.clone().multiplyScalar(0.34).getStyle(), col.clone().multiplyScalar(0.72).getStyle()];
      g.save();
      g.beginPath();
      g.rect((k * w) / colors.length, 0, w / colors.length + 1, h);
      g.clip();
      g.fillStyle = lo;
      g.fillRect(0, 0, w, h);
      g.fillStyle = hi;
      for (let i = 0; i < 26; i += 2) {
        g.beginPath();
        g.moveTo(cx, cy);
        g.arc(cx, cy, w, (i / 26) * TAU + 0.06, ((i + 1) / 26) * TAU + 0.06);
        g.fill();
      }
      const r = g.createRadialGradient(cx, cy, 10, cx, cy, w * 0.62);
      r.addColorStop(0, 'rgba(255,250,225,.85)');
      r.addColorStop(0.35, 'rgba(255,250,225,.18)');
      r.addColorStop(1, 'rgba(10,5,30,.35)');
      g.fillStyle = r;
      g.fillRect(0, 0, w, h);
      g.restore();
    });
  });
}

/** A picture of somebody, cut out with a white edge round it. */
function cutout(face: HTMLCanvasElement): THREE.CanvasTexture {
  return canvasTex(256, 256, (g, w) => {
    const size = 226;
    const white = document.createElement('canvas');
    white.width = white.height = w;
    const q = white.getContext('2d')!;
    q.drawImage(face, (w - size) / 2, w - size - 4, size, size);
    q.globalCompositeOperation = 'source-in';
    q.fillStyle = '#ffffff';
    q.fillRect(0, 0, w, w);
    for (let i = 0; i < 20; i++) g.drawImage(white, Math.cos((i / 20) * TAU) * 7, Math.sin((i / 20) * TAU) * 7);
    g.drawImage(face, (w - size) / 2, w - size - 4, size, size);
  });
}

export interface Used {
  /** The colours of the teams that won it (none = nobody did). */
  colors: string[];
  faces: HTMLCanvasElement[];
}

/** … standing in the box. */
class Winners {
  readonly root = new THREE.Group();
  private readonly glow: Lit = litMaterial();
  private readonly mats: THREE.MeshBasicMaterial[] = [];
  private readonly tex: THREE.Texture[] = [];
  private readonly stand: THREE.Mesh[] = [];

  constructor({ colors, faces }: Used) {
    const flat = (tex: THREE.Texture, cut = false) => {
      const m = new THREE.MeshBasicMaterial({ map: tex, alphaTest: cut ? 0.5 : 0 });
      this.tex.push(tex);
      this.mats.push(m);
      return m;
    };
    if (!colors.length) {
      // nobody won it: two boards have been nailed across it
      const t = new Toy();
      t.add('matte', new THREE.PlaneGeometry(ROOM.x * 2, ROOM.y * 2), '#141a33', [0, 0, ROOM.back]);
      for (const s of [-1, 1]) {
        t.add('wood', box(3.3, 0.42, 0.09, 0.03, 2), s > 0 ? '#a8713c' : '#8f5e30', [0, 0, 0.82 + s * 0.06], [0, 0, s * 0.42]);
        for (const x of [-1.38, 1.38]) t.add('metal', ball(0.05, 10, 8), '#c9d2e6', [x * Math.cos(0.42), s * x * Math.sin(0.42), 0.9 + s * 0.06]);
      }
      this.root.add(new THREE.Mesh(t.done(), this.glow.mat));
      return;
    }
    const wall = new THREE.PlaneGeometry(ROOM.x * 2, ROOM.y * 2, 24, 1);
    const p = wall.attributes.position;
    for (let i = 0; i < p.count; i++) p.setZ(i, ROOM.back + 0.5 * Math.abs(p.getX(i) / ROOM.x) ** 5);
    const back = new THREE.Mesh(wall, flat(raysTexture(colors)));
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(ROOM.x * 2, 1.96).rotateX(-Math.PI / 2).translate(0, -ROOM.y + 0.005, 0), new THREE.MeshStandardMaterial({ color: new THREE.Color(colors[0]).multiplyScalar(0.5), roughness: 0.25 }));
    this.root.add(back, floor, new THREE.Mesh(litter(), this.glow.mat));
    const n = faces.length;
    const size = [0, 2.0, 1.86, 1.62, 1.44][n] ?? 1.3;
    const step = [0, 0, 1.36, 1.02, 0.84][n] ?? 0.7;
    faces.forEach((f, i) => {
      const k = i - (n - 1) / 2;
      const m = new THREE.Mesh(new THREE.PlaneGeometry(size, size).translate(0, size / 2, 0), flat(cutout(f), true));
      // (those in the middle stand in front)
      m.position.set(k * step, -ROOM.y - 0.02, 0.42 - Math.abs(k) * 0.24);
      m.rotation.y = -k * 0.1;
      this.stand.push(m);
      this.root.add(m);
    });
  }

  /** They get up from the floor: 0 = they're lying down. */
  rise(k: number): void {
    this.stand.forEach((m, i) => (m.rotation.x = -1.5 * (1 - ease.outBack(THREE.MathUtils.clamp(k * 1.5 - i * 0.16, 0, 1)))));
  }

  light(k: number): void {
    this.glow.lit.value = k;
    for (const m of this.mats) m.color.setScalar(Math.min(1, 0.06 + k * 0.86));
  }

  update(t: number): void {
    this.stand.forEach((m, i) => (m.rotation.z = 0.02 * Math.sin(t * 1.6 + i * 2)));
  }

  dispose(): void {
    this.root.removeFromParent();
    this.glow.mat.dispose();
    for (const x of [...this.tex, ...this.mats]) x.dispose();
    for (const o of this.root.children) if (o instanceof THREE.Mesh && o.geometry !== bits) o.geometry.dispose();
  }
}

// ───────────────────────────── the box ─────────────────────────────

const tmp = new THREE.Color();
const PALE = new THREE.Color('#c4e8ff');
const GREY = new THREE.Color('#6a6a6e');

export class FieldBox {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly neon: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly mini: Mini;
  private won: Winners | null = null;
  private wonColor: string | null = null;
  private frozen: THREE.Group | null = null;
  private frost = 0;
  private readonly paint: THREE.Color;
  /** How bright it is in there (0 = the lamp is out). */
  power = 1;
  /** Something has drunk its colour (0–1). */
  drained = 0;
  private dry = 0;
  private t = 0;

  constructor(
    game: BigKind,
    world: WorldId,
    value: number,
    readonly color: string,
  ) {
    this.paint = new THREE.Color(color).multiplyScalar(0.62);
    this.mesh = new THREE.Mesh(shellGeometry(), new THREE.MeshPhysicalMaterial({ color: this.paint, roughness: 0.32, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.12, emissive: color, emissiveIntensity: 0.05 }));
    this.mesh.name = `field ${game} ${world}`;
    tube ??= hoop(BOX.w - 0.12, BOX.h - 0.12, 0.27, 0.05);
    this.neon = new THREE.Mesh(tube, new THREE.MeshBasicMaterial({ toneMapped: false }));
    this.neon.position.z = BOX.d / 2 + 0.03;
    this.neon.userData.noShadow = true;
    this.mini = new Mini(game, world, value, color);
    this.mesh.add(this.neon, this.mini.root);
    this.glow(0, 0);
  }

  /** `k`: the cursor is on it (0–1). */
  private glow(k: number, beat: number): void {
    if (this.dry !== this.drained) {
      this.dry = this.drained;
      this.tint();
    }
    const p = this.power * (1 - 0.45 * this.dry);
    const used = this.wonColor !== null;
    tmp.set(this.wonColor ?? this.color);
    // (a little white in it, or the tube looks like painted plastic)
    tmp.lerp(PALE, this.frost * 0.75).lerp(new THREE.Color(1, 1, 1), 0.16).lerp(GREY, this.dry);
    this.neon.material.color.copy(tmp).multiplyScalar(0.05 + p * (used ? 0.55 : 1.0 + 0.2 * k + 0.12 * beat));
    this.mini.glow.lit.value = p * (0.5 + 0.3 * k);
    this.mini.glow.grey.value = this.dry;
    this.won?.light(p * (0.62 + 0.3 * k));
    this.mesh.material.emissiveIntensity = 0.03 + 0.1 * p;
  }

  /** It has been played: this is who won it. (null = it can be played again) */
  use(u: Used | null): void {
    this.won?.dispose();
    this.won = null;
    this.wonColor = null;
    this.mini.root.visible = !u;
    if (u) {
      this.won = new Winners(u);
      this.wonColor = u.colors.length > 1 ? '#ffd23f' : (u.colors[0] ?? '#5a648c');
      this.mesh.add(this.won.root);
    }
    this.tint();
  }
  /** … and they get up from the floor. */
  rise(k: number): void {
    this.won?.rise(k);
  }

  private tint(): void {
    const m = this.mesh.material;
    if (this.wonColor) this.paint.set(this.wonColor).multiplyScalar(0.34);
    else this.paint.set(this.color).multiplyScalar(0.62);
    m.color.copy(this.paint).lerp(PALE, this.frost * 0.8).lerp(GREY, this.dry);
    m.emissive.set(this.wonColor ?? this.color).lerp(tmp.set('#3f8fd6'), this.frost).lerp(GREY, this.dry);
  }

  /** The KAOS-PAKKE turns it to ice (0–1). */
  freeze(k: number, env: () => THREE.Texture): void {
    if (Math.abs(k - this.frost) < 1e-3 && (k > 0 || !this.frozen)) return;
    this.frost = k;
    const m = this.mesh.material;
    if (k > 0 && !this.frozen) {
      this.frozen = new THREE.Group();
      const lumps = new THREE.Mesh(iceGeometry(), this.mini.glow.mat);
      const pane = new THREE.Mesh(card(ROOM.x * 2, ROOM.y * 2, 0.2), new THREE.MeshBasicMaterial({ map: frostPicture(), transparent: true, depthWrite: false, opacity: 0 }));
      pane.position.z = ROOM.front + 0.03;
      pane.userData.noShadow = true;
      this.frozen.add(lumps, pane);
      this.mesh.add(this.frozen);
      m.envMap = env();
      m.needsUpdate = true;
    }
    if (this.frozen) {
      this.frozen.visible = k > 0.01;
      const [lumps, pane] = this.frozen.children as THREE.Mesh[];
      lumps.scale.set(1, 1, 1).multiplyScalar(0.92 + 0.08 * k);
      (pane.material as THREE.MeshBasicMaterial).opacity = k * 0.9;
    }
    m.envMapIntensity = 1 + k * 0.6;
    m.roughness = 0.32 - 0.2 * k;
    m.iridescence = k * 0.7;
    this.tint();
  }

  update(dt: number, k: number, beat = 0): void {
    this.t += dt;
    if (!this.wonColor) this.mini.update(dt, k);
    this.won?.update(this.t);
    this.glow(k, beat);
  }

  dispose(): void {
    this.won?.dispose();
    this.mini.dispose();
    this.mesh.material.dispose();
    this.neon.material.dispose();
    if (this.frozen) {
      const pane = this.frozen.children[1] as THREE.Mesh<THREE.BufferGeometry, THREE.Material>;
      pane.geometry.dispose();
      pane.material.dispose();
    }
    this.mesh.removeFromParent();
  }
}

// ───────────────────────────── the cursor ─────────────────────────────

/** A frame of light round the box that's chosen: two sparks run round in it. */
export class Cursor {
  readonly root = new THREE.Group();
  readonly color = new THREE.Color('#ffffff');
  private readonly u = { uColor: { value: this.color }, uTime: { value: 0 }, uFast: { value: 0 }, uOn: { value: 0 } };
  /** 1 = the joker is on the table. */
  joker = 0;

  constructor() {
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vUv; uniform vec3 uColor; uniform float uTime; uniform float uOn;
        void main() {
          float run = pow(max(0.0, 0.5 + 0.5 * cos(6.2832 * (vUv.x * 2.0 - uTime))), 14.0);
          gl_FragColor = vec4(mix(uColor * 1.5, vec3(2.1), run * 0.75) * uOn, uOn);
        }`,
      transparent: true,
      depthWrite: false,
    });
    const big = new THREE.Mesh(hoop(BOX.w + 0.4, BOX.h + 0.4, 0.46, 0.085), mat);
    const thin = new THREE.Mesh(hoop(BOX.w + 0.78, BOX.h + 0.78, 0.62, 0.028), mat);
    this.root.add(big, thin);
    this.root.userData.noShadow = true;
    for (const m of [big, thin]) {
      m.renderOrder = 5;
      m.userData.noShadow = true;
    }
    this.root.visible = false;
  }

  update(dt: number, on: boolean, t: number): void {
    const { u } = this;
    u.uOn.value += ((on ? 1 : 0) - u.uOn.value) * (1 - Math.exp(-dt * 14));
    this.root.visible = u.uOn.value > 0.02;
    u.uTime.value = (u.uTime.value + dt * (0.45 + 0.7 * this.joker)) % 1;
    this.root.children[1].scale.setScalar(1 + 0.012 * Math.sin(t * 3.2));
    this.root.children[1].scale.y = 1 + 0.018 * Math.sin(t * 3.2);
  }

  dispose(): void {
    for (const m of this.root.children as THREE.Mesh<THREE.BufferGeometry, THREE.Material>[]) {
      m.geometry.dispose();
      m.material.dispose();
    }
    this.root.removeFromParent();
  }
}
