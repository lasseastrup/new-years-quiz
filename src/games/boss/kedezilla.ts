import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { cyl, taper, type V3 } from '../../figures/shapes.ts';
import { canvasTex, merge } from '../kit.ts';
import { KedeFace } from './face.ts';
import { Scales, VIVID } from './scales.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KEDEZILLA, the most boring monster in the world. Made of 2,023 grey slides,
//  with an old computer screen for a head, a keyboard for a jaw, two computers
//  for feet and a mouse at the end of its tail. About 47 units tall. Its feet
//  are at y = 0 of `root`, and it faces +z.
//
//  The scenes tell it what to do through `to` (it glides there), feet, hands
//  and `tail`; the rest – breathing, balance, the tail that lags behind – it
//  does by itself. Call update(dt) every frame.
// ─────────────────────────────────────────────────────────────────────────────

const HIP_Y = 15.5;
const BELLY = 10;
const CHEST = 9;
const NECK = 5.5;
const THIGH = 8.6;
const SHIN = 8;
const ANKLE = 2.6;
const HIP_X = 5.4;
const ARM = 5.2;
const FOREARM = 5;
const TAIL_BONES = 13;
const TAIL_BONE = 3.15;
export const KEDE_TALL = 47;

const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const { clamp, lerp, smoothstep, damp } = THREE.MathUtils;

/** Turn a bone so that its y runs from `a` to `b` and its z leans towards `front`. */
function aim(bone: THREE.Object3D, a: THREE.Vector3, b: THREE.Vector3, front: THREE.Vector3): void {
  bone.position.copy(a);
  Y.subVectors(b, a);
  if (Y.lengthSq() < 1e-6) return;
  Y.normalize();
  Z.copy(front).addScaledVector(Y, -front.dot(Y));
  if (Z.lengthSq() < 1e-6) Z.set(0, 0, 1);
  Z.normalize();
  X.crossVectors(Y, Z);
  bone.quaternion.setFromRotationMatrix(m4.makeBasis(X, Y, Z));
}

/** The middle joint of a leg or an arm that reaches from `a` to `b`, bent towards `pole`. */
function knee(a: THREE.Vector3, b: THREE.Vector3, l1: number, l2: number, pole: THREE.Vector3, out: THREE.Vector3): THREE.Vector3 {
  const d = v.subVectors(b, a);
  const far = clamp(d.length(), Math.abs(l1 - l2) + 0.01, l1 + l2 - 0.01);
  d.normalize();
  const x = (l1 * l1 - l2 * l2 + far * far) / (2 * far);
  const h = Math.sqrt(Math.max(0, l1 * l1 - x * x));
  v2.copy(pole).addScaledVector(d, -pole.dot(d)).normalize();
  return out.copy(a).addScaledVector(d, x).addScaledVector(v2, h);
}

/** Everything that isn't a slide: grey until it has been painted (`uInk`), and then in all colours. */
function dull(color: string, ink: THREE.IUniform<number>, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.6, metalness: 0.05, ...o });
  m.onBeforeCompile = (s) => {
    s.uniforms.uInk = ink;
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vOwn = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n varying vec3 vOwn;\n uniform float uInk;\n float gInk;\n ${MAT_NOISE}`)
      .replace('#include <color_fragment>', /* glsl */ `#include <color_fragment>
        {
          float n = mNoise(vOwn.xy * 0.42 + vOwn.z * 0.31) * 0.7 + mNoise(vOwn.zy * 1.1 + 7.0) * 0.3;
          gInk = smoothstep(n - 0.02, n + 0.02, uInk * 1.08 - 0.04);
          // blots in the colours the family throws
          vec2 q = vOwn.xy * 0.3 + vOwn.zx * vec2(0.17, 0.23) + 3.0;
          float h = floor(mod(mNoise(q) * 9.0 + mNoise(q * 2.3 + 9.0) * 1.2, 5.0));
          vec3 c = h < 1.0 ? vec3(1.0, 0.34, 0.012) : h < 2.0 ? vec3(0.05, 0.25, 1.0) : h < 3.0 ? vec3(1.0, 0.08, 0.36) : h < 4.0 ? vec3(0.04, 0.68, 0.25) : vec3(1.0, 0.67, 0.012);
          diffuseColor.rgb = mix(diffuseColor.rgb, c, gInk);
        }`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a = mix(1.0, ${VIVID}.0, gInk);`);
  };
  return m;
}

/** What the colours it has eaten look like, in there behind the slides. */
function coreMaterial(u: { uTime: THREE.IUniform<number>; uCore: THREE.IUniform<number> }): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ color: '#0b0b0c', roughness: 0.9 });
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\n varying vec3 vOwn;').replace('#include <begin_vertex>', '#include <begin_vertex>\n vOwn = position;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\n varying vec3 vOwn;\n uniform float uTime;\n uniform float uCore;\n ${MAT_NOISE}`)
      .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
        float a = atan(vOwn.x, vOwn.z);
        float n = mNoise(vec2(a * 1.6 + uTime * 0.25, vOwn.y * 0.3 - uTime * 0.7)) + 0.5 * mNoise(vec2(a * 4.0 - uTime * 0.4, vOwn.y * 0.8 - uTime));
        vec3 c = 0.5 + 0.5 * cos(6.2832 * (n * 0.9 + vOwn.y * 0.04 - uTime * 0.12 + vec3(0.0, 0.33, 0.67)));
        totalEmissiveRadiance += c * c * uCore * (0.6 + 1.8 * smoothstep(0.5, 1.1, n));`)
      .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a = mix(1.0, ${VIVID}.0, clamp(uCore * 1.6, 0.0, 1.0));`);
  };
  return m;
}

/** The front of an old computer: holes for the fan, a drive, a lamp and a sticker. */
function towerFront(g: CanvasRenderingContext2D, w: number, h: number): void {
  g.fillStyle = '#b9b5aa';
  g.fillRect(0, 0, w, h);
  g.fillStyle = '#8f8b80';
  g.fillRect(w * 0.06, h * 0.12, w * 0.42, h * 0.2);
  g.fillStyle = '#4a4842';
  g.fillRect(w * 0.1, h * 0.2, w * 0.34, h * 0.035);
  g.fillStyle = '#a5a195';
  g.fillRect(w * 0.55, h * 0.12, w * 0.38, h * 0.12);
  g.fillStyle = '#3a3833';
  g.fillRect(w * 0.6, h * 0.165, w * 0.28, h * 0.03);
  for (let i = 0; i < 9; i++) g.fillRect(w * 0.08 + i * w * 0.045, h * 0.5, w * 0.022, h * 0.36);
  g.fillStyle = '#f2f2f2';
  g.beginPath();
  g.arc(w * 0.83, h * 0.72, h * 0.075, 0, 7);
  g.fill();
  g.fillStyle = '#6d6a61';
  g.font = `700 ${h * 0.15}px Arial, sans-serif`;
  g.fillText('2023', w * 0.54, h * 0.52);
}

export interface Stance {
  /** Forwards (+) or back, and to the side; radians. */
  lean: number;
  side: number;
  /** The body turns on the hips. */
  twist: number;
  /** Down in the knees, in units. */
  crouch: number;
  /** The keyboard drops: 0–1. */
  jaw: number;
  /** The head by itself: nod, turn, tilt. */
  nod: number;
  turn: number;
  tilt: number;
  /** The slides stand on end. */
  flutter: number;
  /** The plates on the back light up. */
  charge: number;
  /** The colours inside shine through. */
  core: number;
}

export class Kedezilla {
  readonly root = new THREE.Group();
  readonly scales = new Scales(1800);
  readonly face = new KedeFace();
  readonly head = new THREE.Group();
  readonly to: Stance = { lean: 0, side: 0, twist: 0, crouch: 0, jaw: 0, nod: 0, turn: 0, tilt: 0, flutter: 0, charge: 0, core: 0 };
  readonly now: Stance = { ...this.to };
  /** How fast it glides to a new stance (per second). */
  speed = 3.5;
  /** Look at this point in the world (null = straight ahead). */
  gaze: THREE.Vector3 | null = null;
  /** Where the hands are, seen from the root. */
  readonly hands = [new THREE.Vector3(-8, 22, 9), new THREE.Vector3(8, 22, 9)];
  private readonly handAt = [this.hands[0].clone(), this.hands[1].clone()];
  /** The feet, seen from the root. */
  readonly feet = [new THREE.Vector3(-6.4, 0, 1), new THREE.Vector3(6.4, 0, 1)];
  /** The tail: how far it swings, how fast, how straight it's held (0–1) and its height over the ground at the tip. */
  readonly tail = { swing: 0.28, speed: 1.1, straight: 0, tip: 1.2, bend: 0 };
  readonly tailBones: THREE.Object3D[] = [];
  /** 0 = a cloud of slides in the air, 1 = a monster. */
  gather = 1;
  /** Called when a foot hits the ground. */
  onStep: ((at: THREE.Vector3) => void) | null = null;
  /** How much of what isn't slides has been painted. */
  readonly ink = { value: 0 };

  private readonly time = { value: 0 };
  private readonly coreK = { value: 0 };
  private readonly hips = new THREE.Object3D();
  private readonly belly = new THREE.Object3D();
  private readonly chest = new THREE.Object3D();
  private readonly neck = new THREE.Object3D();
  private readonly jaw = new THREE.Group();
  private readonly screen: THREE.MeshStandardMaterial;
  private readonly solid: THREE.Object3D[] = [];
  private readonly thigh = [new THREE.Object3D(), new THREE.Object3D()];
  private readonly shin = [new THREE.Object3D(), new THREE.Object3D()];
  private readonly foot = [new THREE.Group(), new THREE.Group()];
  private readonly upper = [new THREE.Object3D(), new THREE.Object3D()];
  private readonly fore = [new THREE.Object3D(), new THREE.Object3D()];
  private readonly hand = [new THREE.Group(), new THREE.Group()];
  private readonly tailAt: THREE.Vector3[] = [];
  private mouse = new THREE.Group();
  private walking: { side: number; k: number; from: THREE.Vector3; to: THREE.Vector3; secs: number; high: number } | null = null;
  private jolt = 0;

  constructor(readonly parent: THREE.Object3D) {
    const ink = this.ink;
    const beige = dull('#b3afa3', ink, { roughness: 0.52 });
    const dark = dull('#26262a', ink, { roughness: 0.45 });
    const metal = dull('#d9dce3', ink, { roughness: 0.28, metalness: 0.45 });
    const core = coreMaterial({ uTime: this.time, uCore: this.coreK });
    const flesh = (bone: THREE.Object3D, geo: THREE.BufferGeometry) => {
      const mesh = new THREE.Mesh(geo, core);
      mesh.castShadow = true;
      bone.add(mesh);
      this.solid.push(mesh);
    };

    this.root.add(this.hips);
    this.hips.add(this.belly);
    this.belly.add(this.chest);
    this.chest.position.y = BELLY;
    this.chest.add(this.neck);
    this.neck.position.y = CHEST;
    this.neck.add(this.head);
    this.head.position.y = NECK;

    // ── the body under the slides ──
    const oval = (r0: number, r1: number, h: number, flat: number) => {
      const g = new THREE.CapsuleGeometry(1, 1, 8, 24);
      const p = g.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const k = clamp((p.getY(i) + 1.5) / 3, 0, 1);
        const r = lerp(r0, r1, k);
        p.setXYZ(i, p.getX(i) * r, k * h * 1.06 - h * 0.03, p.getZ(i) * r * flat);
      }
      g.computeVertexNormals();
      return g;
    };
    // a pear: heavy at the bottom, with shoulders at the top
    const bellyR = (t: number) => 9.6 - 3.2 * (t - 0.28) * (t - 0.28);
    const chestR = (t: number) => 8.1 - 3.1 * t * t;
    const neckR = (t: number) => 4.7 - 0.9 * t;
    // its front is light, like a penguin's
    const front = (wide: number) => (ang: number) => (Math.abs(ang) < wide ? 0.94 : 0.1);
    flesh(this.belly, oval(8.3, 7.7, BELLY, 0.86));
    flesh(this.chest, oval(7.3, 4.5, CHEST, 0.84));
    flesh(this.neck, oval(4.1, 3.2, NECK, 0.95));
    this.scales.coat({ bone: this.belly, length: BELLY, rx: bellyR, rz: (t) => bellyR(t) * 0.88, size: () => 4.4, hang: 1, capA: 0.42, light: front(0.85) });
    this.scales.coat({ bone: this.chest, length: CHEST, rx: chestR, rz: (t) => chestR(t) * 0.86, size: (t) => 4.2 - 0.7 * t, hang: 1, light: front(0.8) });
    this.scales.coat({ bone: this.neck, length: NECK, rx: neckR, rz: neckR, size: () => 3, hang: 1, light: front(0.7) });

    // ── legs with a computer for each foot, arms with paper-clip claws ──
    const tower = new THREE.CanvasTexture(canvasTex(512, 256, towerFront).image as HTMLCanvasElement);
    tower.colorSpace = THREE.SRGBColorSpace;
    const badge = dull('#ffffff', ink, { map: tower, roughness: 0.5 });
    const box = new RoundedBoxGeometry(6.2, 3.1, 9.4, 3, 0.35);
    const plate = new THREE.PlaneGeometry(5.7, 2.75);
    const claw = clipGeometry();
    for (const i of [0, 1]) {
      const s = i ? 1 : -1;
      this.root.add(this.thigh[i], this.shin[i], this.foot[i], this.upper[i], this.fore[i], this.hand[i]);
      flesh(this.thigh[i], oval(4.7, 3.3, THIGH, 1));
      flesh(this.shin[i], oval(3.1, 2.6, SHIN, 1));
      const legR = (t: number) => 5.4 - 1.7 * t;
      const shinR = (t: number) => 3.7 - 0.6 * t;
      this.scales.coat({ bone: this.thigh[i], length: THIGH, rx: legR, rz: legR, size: () => 3.6, hang: -1 });
      this.scales.coat({ bone: this.shin[i], length: SHIN, rx: shinR, rz: shinR, size: () => 3, hang: -1, capA: 0.42 });
      const f = new THREE.Mesh(box, beige);
      f.position.set(0, 1.55, 1.6);
      const face = new THREE.Mesh(plate, badge);
      face.position.set(0, 1.55, 6.32);
      this.foot[i].add(f, face);
      this.solid.push(f, face);

      const armR = (t: number) => 2.7 - 0.45 * t;
      const foreR = (t: number) => 2.25 - 0.55 * t;
      flesh(this.upper[i], oval(2.3, 1.9, ARM, 1));
      flesh(this.fore[i], oval(1.85, 1.35, FOREARM, 1));
      this.scales.coat({ bone: this.upper[i], length: ARM, rx: armR, rz: armR, size: () => 2.5, hang: -1, capA: 0.4 });
      this.scales.coat({ bone: this.fore[i], length: FOREARM, rx: foreR, rz: foreR, size: () => 2.1, hang: -1, capA: 0.36 });
      const palm = new THREE.Mesh(new THREE.SphereGeometry(1.7, 18, 14), dark);
      palm.scale.set(1, 1.1, 0.75);
      this.hand[i].add(palm);
      for (const k of [-1, 0, 1]) {
        const c = new THREE.Mesh(claw, metal);
        c.position.set(k * 1.05, 0.8, 0.1);
        c.rotation.set(0.35, 0, -k * 0.34);
        c.scale.setScalar(1.55);
        this.hand[i].add(c);
      }
      const thumb = new THREE.Mesh(claw, metal);
      thumb.position.set(-s * 1.4, 0.1, 0.6);
      thumb.rotation.set(0.9, 0, s * 0.9);
      thumb.scale.setScalar(1.2);
      this.hand[i].add(thumb);
    }

    // ── the tail, with a mouse at the end ──
    for (let i = 0; i < TAIL_BONES; i++) {
      const b = new THREE.Object3D();
      this.root.add(b);
      this.tailBones.push(b);
      this.tailAt.push(new THREE.Vector3());
      const t0 = i / TAIL_BONES;
      const t1 = (i + 1) / TAIL_BONES;
      const r = (t: number) => 0.85 + 5.9 * Math.pow(1 - t, 1.35);
      flesh(b, oval(r(t0) * 0.86, r(t1) * 0.86, TAIL_BONE, 0.95));
      const size = 1.5 + 2.7 * Math.pow(1 - t0, 1.1);
      this.scales.coat({ bone: b, length: TAIL_BONE, rx: (t) => r(lerp(t0, t1, t)), rz: (t) => r(lerp(t0, t1, t)) * 0.95, size: () => size, hang: -1 });
    }
    this.tailAt.push(new THREE.Vector3());
    this.tailAt.forEach((p, i) => p.set(0, Math.max(1.5, 11 - i * 1.6), -4 - i * TAIL_BONE));
    this.mouse = mouse(beige, dark);
    this.root.add(this.mouse);
    this.solid.push(this.mouse);

    // ── plates along the back: whole slides on edge, alternately to each side ──
    //    `r` = how far out they're planted, `turn` = how far round from straight back
    const fin = (bone: THREE.Object3D, y: number, r: number, size: number, side: number, turn: number, rise: number) => {
      // the top of the slide points away from the back, its picture faces forwards
      Y.set(side * Math.sin(turn), 0, -Math.cos(turn));
      Z.set(side * Math.cos(turn), 0, Math.sin(turn));
      X.crossVectors(Y, Z);
      m4.makeBasis(X, Y, Z);
      const q = new THREE.Quaternion().setFromRotationMatrix(m4);
      // and one corner stands up like a spike
      const tip = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), -rise * side);
      this.scales.add(bone, m4.compose(v2.set(0, y, 0).addScaledVector(Y, r + size * 0.17), q.multiply(tip), v3.setScalar(size)), size, true, true);
    };
    for (const s of [-1, 1]) {
      [2, 7.4].forEach((y, i) => fin(this.belly, y, bellyR(y / BELLY) * 0.84, 10.5 + i * 3, s, 0.98, 0.45));
      [3.6, 9.2].forEach((y, i) => fin(this.chest, y, chestR(y / CHEST) * 0.86, 16 - i * 1.5, s, 1.02, 0.5));
      fin(this.neck, 4.4, 3.4, 10, s, 0.95, 0.55);
    }
    for (let i = 0; i < TAIL_BONES - 1; i++) fin(this.tailBones[i], TAIL_BONE * 0.5, 0.75 + 4.6 * Math.pow(1 - i / TAIL_BONES, 1.35), 5.6 * Math.pow(1 - i / TAIL_BONES, 0.9) + 0.9, i % 2 ? 1 : -1, 0.2, 0.2);

    // ── the head ──
    this.screen = this.buildHead(beige, dark, metal);

    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.castShadow = m.receiveShadow = true;
    });
    parent.add(this.root, this.scales.mesh);
    this.settle();
  }

  private buildHead(beige: THREE.Material, dark: THREE.Material, metal: THREE.Material): THREE.MeshStandardMaterial {
    const add = (parent: THREE.Object3D, geo: THREE.BufferGeometry, mat: THREE.Material, x = 0, y = 0, z = 0) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      parent.add(m);
      return m;
    };
    const set = new THREE.Group();
    set.position.set(0, 4.4, 1.4);
    this.head.add(set);
    this.solid.push(this.head);
    // the frame, and the big hump behind it
    const frame = new RoundedBoxGeometry(12.4, 10.2, 3.2, 4, 0.7);
    add(set, frame, beige, 0, 0, 2.6);
    const hump = new RoundedBoxGeometry(11.2, 9.2, 6.6, 4, 0.8);
    const p = hump.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const k = clamp((-p.getZ(i) + 3.3) / 6.6, 0, 1);
      p.setX(i, p.getX(i) * (1 - 0.42 * k * k));
      p.setY(i, p.getY(i) * (1 - 0.38 * k * k) + k * 0.5);
    }
    hump.computeVertexNormals();
    add(set, hump, beige, 0, 0, -1.9);
    for (let i = -3; i <= 3; i++) add(set, new THREE.BoxGeometry(6.4, 0.24, 0.5), dark, 0, i * 0.62 + 1.6, -5.1 + Math.abs(i) * 0.08);
    add(set, new RoundedBoxGeometry(10.4, 7.9, 0.6, 3, 0.3), dark, 0, 0.45, 4.15);

    // the glass bulges a little, as they did
    const glass = new THREE.PlaneGeometry(9.5, 7.1, 16, 12);
    const gp = glass.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gp.count; i++) gp.setZ(i, 0.55 * (1 - (gp.getX(i) / 4.75) ** 2) * (1 - (gp.getY(i) / 3.55) ** 2) + 0.02);
    glass.computeVertexNormals();
    const screen = new THREE.MeshStandardMaterial({ color: '#000000', map: null, emissive: '#ffffff', emissiveMap: this.face.texture, emissiveIntensity: 1.5, roughness: 0.16, metalness: 0 });
    screen.onBeforeCompile = (s) => {
      // paint on the glass keeps its colours
      s.fragmentShader = s.fragmentShader.replace(
        '#include <dithering_fragment>',
        `#include <dithering_fragment>
         { vec3 t = texture2D(emissiveMap, vEmissiveMapUv).rgb; gl_FragColor.a = mix(1.0, ${VIVID}.0, step(0.06, max(t.r, max(t.g, t.b)) - min(t.r, min(t.g, t.b)))); }`,
      );
    };
    add(set, glass, screen, 0, 0.45, 4.46);

    // buttons, a lamp, a year and a yellow note that nobody has read
    for (let i = 0; i < 3; i++) add(set, cyl(0.26, 0.26, 0.3, 18), beige, 2 + i * 0.85, -4.35, 4.2).rotation.x = Math.PI / 2;
    const lamp = add(set, new THREE.SphereGeometry(0.2, 14, 10), new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 2.5 }), 4.9, -4.35, 4.25);
    lamp.scale.z = 0.5;
    const label = canvasTex(256, 96, (g, w, h) => {
      g.fillStyle = '#c9c5b8';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#55524a';
      g.font = '700 62px Arial, sans-serif';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('KEDE 2023', w / 2, h / 2 + 4, w - 16);
    });
    add(set, new THREE.PlaneGeometry(3.2, 0.95), new THREE.MeshStandardMaterial({ map: label, roughness: 0.6 }), -3.6, -4.4, 4.22);
    const note = canvasTex(256, 256, (g, w) => {
      g.fillStyle = '#d9d9d9';
      g.fillRect(0, 0, w, w);
      g.fillStyle = '#3c3c3c';
      g.font = 'italic 46px Arial, sans-serif';
      ['HUSK:', 'tøm papir-', 'kurven!!'].forEach((t, i) => g.fillText(t, 22, 72 + i * 62));
    });
    const paper = add(set, new THREE.PlaneGeometry(2.2, 2.2), new THREE.MeshStandardMaterial({ map: note, roughness: 0.9, side: THREE.DoubleSide }), -5.7, 2.9, 4.5);
    paper.rotation.set(-0.12, -0.08, 0.12);

    // horns bent from two enormous paper clips
    for (const s of [-1, 1]) {
      const horn = add(set, hornGeometry(s), metal, s * 4.3, 4.6, 0.4);
      horn.rotation.y = s * 0.25;
    }
    // cables from the back of the screen down into the neck
    for (const [x, z, r] of [[-1.6, -4.6, 0.34], [-0.4, -5.1, 0.42], [0.9, -4.8, 0.3], [2, -4.2, 0.36]] as const) {
      const pts: V3[] = [[x, 0.4, z], [x * 1.5, -2.6, z - 2.2], [x * 1.2, -6.2, z - 1.6], [x * 0.7, -9.5, z + 1.2]];
      add(set, taper(pts, [r, r, r, r], 8, 18), dark);
    }

    // ── the jaw: a keyboard ──
    this.jaw.position.set(0, -0.9, -0.6);
    this.head.add(this.jaw);
    const base = new RoundedBoxGeometry(11.4, 1.5, 6.6, 3, 0.4);
    add(this.jaw, base, beige, 0, 0, 3.9);
    const key = new RoundedBoxGeometry(0.72, 0.62, 0.72, 2, 0.14);
    const keys: THREE.Matrix4[] = [];
    for (let r = 0; r < 5; r++) for (let c = 0; c < 13; c++) if (r < 4 || c < 3 || c > 9) keys.push(new THREE.Matrix4().makeTranslation(-4.92 + c * 0.82, 0.92 + (4 - r) * 0.05, 1.7 + r * 0.92));
    keys.push(new THREE.Matrix4().compose(v.set(0, 0.94, 5.38), new THREE.Quaternion(), v2.set(6.4, 1, 1)));
    const row = new THREE.InstancedMesh(key, dull('#d3cfc4', this.ink, { roughness: 0.45 }), keys.length);
    keys.forEach((k, i) => row.setMatrixAt(i, k));
    row.castShadow = row.receiveShadow = true;
    this.jaw.add(row);
    return screen;
  }

  // ═════════════════════════════ what it can do ═════════════════════════════

  /** Take a step: one foot to a new place, seen from the root. */
  step(side: 0 | 1, to: THREE.Vector3, secs = 0.7, high = 5): Promise<void> {
    this.walking = { side, k: 0, from: this.feet[side].clone(), to: to.clone(), secs, high };
    return new Promise((r) => (this.stepped = r));
  }
  private stepped: (() => void) | null = null;

  /** A shove (a hit in the head, a stamp): it jerks and settles. */
  shove(k: number): void {
    this.jolt = Math.max(this.jolt, k);
  }

  /** The mouth, out in the world (the beam and the dots come from here). */
  mouth(out: THREE.Vector3): THREE.Vector3 {
    this.head.updateWorldMatrix(true, false);
    return out.set(0, 0.2, 6.5).applyMatrix4(this.head.matrixWorld);
  }
  /** The middle of the screen. */
  eye(out: THREE.Vector3): THREE.Vector3 {
    this.head.updateWorldMatrix(true, false);
    return out.set(0, 4.9, 6).applyMatrix4(this.head.matrixWorld);
  }
  /** The middle of the body. */
  heart(out: THREE.Vector3): THREE.Vector3 {
    this.chest.updateWorldMatrix(true, false);
    return out.set(0, 1, 0).applyMatrix4(this.chest.matrixWorld);
  }
  /** Where a hand is in the world. */
  handPos(i: 0 | 1, out: THREE.Vector3): THREE.Vector3 {
    return this.hand[i].getWorldPosition(out);
  }

  /** Take the pose at once (no gliding). */
  settle(): void {
    Object.assign(this.now, this.to);
    this.hands.forEach((h, i) => this.handAt[i].copy(h));
    for (let i = 0; i < 40; i++) this.moveTail(1 / 20);
    this.update(0);
  }

  /** Show or hide everything that isn't slides. */
  set bare(on: boolean) {
    for (const o of this.solid) o.visible = !on;
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    this.time.value += dt;
    const t = this.time.value;
    const n = this.now;
    const k = 1 - Math.exp(-dt * this.speed);
    for (const key of Object.keys(n) as (keyof Stance)[]) n[key] += (this.to[key] - n[key]) * k;
    this.jolt = damp(this.jolt, 0, 5, dt);
    this.walk(dt);

    // breathing, and the weight that shifts from foot to foot
    const breath = Math.sin(t * 1.15);
    const drift = Math.sin(t * 0.52);
    const shift = (this.feet[0].x + this.feet[1].x) / 2;
    const step = (this.feet[0].z + this.feet[1].z) / 2 - 1;
    const lift = Math.min(1.2, Math.max(this.feet[0].y, this.feet[1].y) * 0.14);
    const onFoot = this.walking ? (this.walking.side ? -1 : 1) * Math.sin(Math.min(1, this.walking.k) * Math.PI) * 1.5 : 0;
    this.hips.position.set(shift + drift * 0.45 + onFoot, HIP_Y - n.crouch + breath * 0.12 - lift * 0.3 - this.jolt * 1.4, step - n.crouch * 0.15);
    this.hips.rotation.set(0, n.twist * 0.4, drift * 0.02 + onFoot * 0.03 + n.side * 0.5);
    this.belly.rotation.set(0.1 + n.lean * 0.5 + breath * 0.012 - this.jolt * 0.16, n.twist * 0.3, n.side * 0.4);
    this.chest.rotation.set(0.12 + n.lean * 0.5 - breath * 0.02 - this.jolt * 0.2, n.twist * 0.3, n.side * 0.35 - drift * 0.02);
    this.chest.scale.setScalar(1 + breath * 0.012 + n.flutter * 0.03);

    // the head stays level whatever the body does, and turns to what it looks at
    let turn = n.turn;
    let nod = n.nod;
    if (this.gaze) {
      this.neck.updateWorldMatrix(true, false);
      v.setFromMatrixPosition(this.neck.matrixWorld);
      v2.copy(this.gaze).sub(v);
      const yaw = Math.atan2(v2.x, v2.z) - this.root.rotation.y;
      turn += clamp(Math.atan2(Math.sin(yaw), Math.cos(yaw)), -1.25, 1.25);
      nod += clamp(-Math.atan2(v2.y, Math.hypot(v2.x, v2.z)), -0.8, 1);
    }
    this.look.x = damp(this.look.x, turn, 5, dt);
    this.look.y = damp(this.look.y, nod, 5, dt);
    const body = this.belly.rotation.x + this.chest.rotation.x;
    this.neck.rotation.set(-body * 0.45 + this.look.y * 0.4 + 0.12, this.look.x * 0.4 - n.twist * 0.6, n.tilt * 0.4);
    this.head.rotation.set(-body * 0.5 + this.look.y * 0.6 - 0.12 - n.jaw * 0.16 + this.jolt * 0.35, this.look.x * 0.6 - n.twist * 0.4, n.tilt * 0.6 + drift * 0.025);
    this.jaw.rotation.x = 0.06 + n.jaw * 0.78 + this.face.talk * 0.24;

    this.root.updateMatrixWorld(true);
    m4.copy(this.root.matrixWorld).invert();
    const own = (o: THREE.Object3D, x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z).applyMatrix4(o.matrixWorld).applyMatrix4(toRoot);
    const toRoot = new THREE.Matrix4().copy(m4);
    const ahead = v3.set(0, 0, 1);

    // ── legs ──
    for (const i of [0, 1] as const) {
      const s = i ? 1 : -1;
      const hip = own(this.hips, s * HIP_X, 0.2, 0, this.p0);
      const ankle = this.p1.copy(this.feet[i]);
      ankle.y += ANKLE;
      const pole = this.pole.set(s * 0.35, 0.1, 1);
      const joint = knee(hip, ankle, THIGH, SHIN, pole, this.p2);
      aim(this.thigh[i], hip, joint, ahead);
      aim(this.shin[i], joint, ankle, ahead);
      this.foot[i].position.copy(this.feet[i]);
      this.foot[i].rotation.set(this.feet[i].y * 0.05, s * 0.14, 0);
    }
    // ── arms ──
    for (const i of [0, 1] as const) {
      const s = i ? 1 : -1;
      const h = this.handAt[i];
      h.lerp(this.hands[i], 1 - Math.exp(-dt * this.speed * 1.5));
      const shoulder = own(this.chest, s * 6.1, 5.2, 2.2, this.p0);
      const goal = this.p1.copy(h);
      goal.y += breath * 0.2 + Math.sin(t * 1.7 + i * 2) * 0.12;
      const far = goal.distanceTo(shoulder);
      if (far > ARM + FOREARM - 0.1) goal.sub(shoulder).multiplyScalar((ARM + FOREARM - 0.1) / far).add(shoulder);
      const elbow = knee(shoulder, goal, ARM, FOREARM, this.pole.set(s * 0.9, -0.7, -0.25), this.p2);
      aim(this.upper[i], shoulder, elbow, ahead);
      aim(this.fore[i], elbow, goal, ahead);
      this.hand[i].position.copy(goal);
      this.hand[i].quaternion.copy(this.fore[i].quaternion);
    }
    this.moveTail(dt);

    this.scales.uniforms.uFlutter.value = n.flutter;
    this.scales.uniforms.uCharge.value = n.charge * (0.85 + 0.15 * Math.sin(t * 30));
    this.coreK.value = n.core * (0.9 + 0.1 * Math.sin(t * 3));
    this.face.gaze.set(clamp(this.look.x * 0.5, -1, 1), clamp(this.look.y * 0.6, -1, 1));
    this.face.update(dt);
    this.screen.emissiveIntensity = this.face.mood === 'beam' ? 2.6 : 1.5;
    this.root.updateMatrixWorld(true);
    this.scales.gather = this.gather;
    this.scales.update(dt);
  }
  private readonly look = new THREE.Vector2();
  private readonly pole = new THREE.Vector3();
  private readonly p0 = new THREE.Vector3();
  private readonly p1 = new THREE.Vector3();
  private readonly p2 = new THREE.Vector3();

  private walk(dt: number): void {
    const w = this.walking;
    if (!w) return;
    w.k += dt / w.secs;
    const e = smoothstep(w.k, 0, 1);
    const f = this.feet[w.side];
    f.lerpVectors(w.from, w.to, e);
    // up slowly, down hard
    f.y = lerp(w.from.y, w.to.y, e) + Math.sin(Math.pow(clamp(w.k, 0, 1), 0.75) * Math.PI) * w.high;
    if (w.k >= 1) {
      f.copy(w.to);
      this.walking = null;
      this.shove(0.35);
      // (a foot that's stopped in the air doesn't stamp)
      if (f.y < 0.5) this.onStep?.(this.foot[w.side].getWorldPosition(v));
      this.stepped?.();
      this.stepped = null;
    }
  }

  /** The tail hangs from the hips, wags, and every joint follows the one before a little late. */
  private moveTail(dt: number): void {
    const t = this.time.value;
    const T = this.tail;
    const at = this.tailAt;
    this.hips.updateWorldMatrix(true, false);
    m4.copy(this.root.matrixWorld).invert().multiply(this.hips.matrixWorld);
    at[0].set(0, 0.5, -4.6).applyMatrix4(m4);
    const base = this.hips.rotation.y + this.now.twist * 0.4;
    for (let i = 1; i <= TAIL_BONES; i++) {
      const k = i / TAIL_BONES;
      const wag = Math.sin(t * T.speed - k * 2.6) * T.swing * (0.35 + k) * (1 - T.straight * 0.75) + T.bend * k;
      const yaw = base + wag;
      // down from the hips to the ground, and along it
      const y0 = lerp(at[0].y, T.tip, smoothstep(k, 0, 0.62));
      v.set(at[i - 1].x - Math.sin(yaw) * TAIL_BONE, y0 + Math.sin(t * T.speed * 1.4 - k * 4) * 0.5 * k * (1 - T.straight), at[i - 1].z - Math.cos(yaw) * TAIL_BONE);
      at[i].lerp(v, 1 - Math.exp(-dt * (15 - 8 * k)));
      // the joints keep their distance
      v2.subVectors(at[i], at[i - 1]).setLength(TAIL_BONE);
      at[i].addVectors(at[i - 1], v2);
    }
    const up = v3.set(0, 1, 0);
    for (let i = 0; i < TAIL_BONES; i++) {
      // its back (the plates) is the bone's -z, so that has to point up
      aim(this.tailBones[i], at[i], at[i + 1], this.pole.copy(up).negate());
    }
    const tip = this.tailBones[TAIL_BONES - 1];
    this.mouse.position.copy(at[TAIL_BONES]);
    this.mouse.quaternion.copy(tip.quaternion);
  }

  dispose(): void {
    this.parent.remove(this.root, this.scales.mesh);
    this.scales.dispose();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) {
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      }
    });
    this.face.texture.dispose();
  }
}

/** A claw: one end of a paper clip. */
function clipGeometry(): THREE.BufferGeometry {
  const pts: V3[] = [[-0.34, 0, 0], [-0.36, 1.5, 0.05], [-0.18, 2.25, 0.3], [0.05, 2.45, 0.42], [0.26, 2.2, 0.3], [0.34, 1.5, 0.05], [0.34, 0.2, 0]];
  return taper(pts, pts.map(() => 0.16), 8, 26);
}

function hornGeometry(s: number): THREE.BufferGeometry {
  const pts: V3[] = [[0, -0.6, 0], [s * 1.4, 1.2, 0], [s * 2.9, 3.2, 0.1], [s * 3, 5.6, 0.3], [s * 1.7, 6.7, 0.5], [s * 0.6, 5.6, 0.6], [s * 1.1, 4, 0.6], [s * 1.9, 4.2, 0.6]];
  return taper(pts, [0.42, 0.42, 0.42, 0.4, 0.38, 0.36, 0.33, 0.3], 12, 46);
}

/** The computer mouse at the end of the tail (y points away from the monster). */
function mouse(body: THREE.Material, dark: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const shell = new THREE.SphereGeometry(1, 28, 20);
  shell.scale(2.1, 3, 1.35);
  shell.translate(0, 2.4, 0);
  const m = new THREE.Mesh(shell, body);
  const line = merge(new THREE.TorusGeometry(2.05, 0.07, 6, 40).scale(1, 0.62, 0.8).translate(0, 3.4, -0.05), new THREE.BoxGeometry(0.1, 2.2, 0.2).translate(0, 4, -1.12));
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.2, 10, 20).rotateY(Math.PI / 2).translate(0, 3.9, -1.05), dark);
  g.add(m, new THREE.Mesh(line, dark), wheel);
  return g;
}
