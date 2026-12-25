import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { Clay } from '../../engine/gfx/clay.ts';
import { Fur, type FurOpts } from '../../engine/gfx/fur.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ease } from '../../engine/util.ts';
import { canvasTex } from '../kit.ts';
import { catHead, catPaw, DARK, FUR, LIGHT, ORANGE, WHITE } from './cat.ts';
import { Eye, FurTube } from './creature.ts';
import type { Resident } from './resident.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  MISSER, ASLEEP. The same cat as in cat.ts, curled up in the middle of the
//  field: whoever wants to get past had better walk on tiptoe.
//
//    awake 0    sound asleep: she breathes, an ear twitches, the tip of her
//               tail is dreaming, and now and then there's a Z
//    awake 0.5  one eye half open, and an ear turns towards the noise
//    awake 1    head up, big pupils, and she looks at whoever it was
//
//  `strike` slaps a point up to 15 units away, in any direction: her head,
//  neck and forelegs hang on a turntable in the middle of her.
//
//  Her own space: origin in the middle of the cushion she lies on (`floor` =
//  how far down the floor is), nose towards +z.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep: sm } = THREE.MathUtils;
const TAU = Math.PI * 2;
/** The short way round from one direction to another. */
const turnTo = (from: number, to: number): number => ((((to - from + Math.PI) % TAU) + TAU) % TAU) - Math.PI;

/** Finer and shorter hair than on the stage: people run past right under her nose. */
const COAT: FurOpts = { ...FUR, length: 0.66, density: 13, rimK: 0.55 };
/** It's evening in here: her coat catches more of the little light there is than a wall would. */
const GLOW = new THREE.Color(1.88, 1.86, 1.66);
/** (white fur is bright enough by itself) */
const GLOW_PAWS = new THREE.Color(1.3, 1.26, 1.2);

let made: { head: Face; body: THREE.BufferGeometry; paw: THREE.BufferGeometry } | null = null;

/** Coarser than on the stage: here she's drawn in four pictures at once. */
function shapes(): NonNullable<typeof made> {
  if (made) return made;
  const dark = new THREE.Color(DARK).multiplyScalar(0.5);
  const b = new Clay([-9.8, -0.6, -9.6], [9.8, 8, 10], 0.6);
  // her back goes round in a C, from the hips (front right) over the back to the shoulders (left)
  const R = 4.5;
  for (let i = 0; i <= 9; i++) {
    const t = i / 9;
    const a = lerp(1.9, 5.05, t);
    // (hips and shoulders are higher than what's between them)
    const dip = Math.sin(t * Math.PI) ** 2;
    b.ball(Math.sin(a) * R, 3.1 - 0.15 * dip, Math.cos(a) * R, 3.66 - 0.2 * t - 0.42 * dip, ORANGE, i ? 1.7 : 0);
  }
  b.egg([0, 1.9, 0.6], [4.4, 2.7, 4.4], LIGHT, 1.2);
  // thigh, hind foot, shoulder, and the white bib her chin rests on
  b.egg([5.2, 2.6, 2.7], [2.9, 2.75, 3.7], ORANGE, 1.1, [0, -0.35, 0.1]);
  b.egg([4.5, 0.8, 6.9], [1.25, 0.95, 2.3], WHITE, 0.6, [0, -0.62, 0], 0.6);
  b.egg([-4.7, 2.9, 2.7], [2.6, 2.8, 3], ORANGE, 1.3);
  b.egg([-0.8, 1.7, 4.6], [3.3, 1.9, 2.5], WHITE, 1.2);
  b.warp((d, _x, y) => Math.max(d, -y));
  b.tint((c, x, y, z) => {
    const a = Math.atan2(x, z);
    const q = Math.hypot(x, z);
    // tabby stripes from the spine and down her side, thinner and thinner, and a dark line along the spine
    const round = Math.atan2(y - 3, q - R);
    const back = sm(q, 2.6, 4.2) * (a > 1.4 || a < -0.9 ? 1 : 0.25 * sm(Math.abs(a), 0.6, 1.4));
    const thin = -0.15 + 0.7 * sm(Math.abs(round - 1.05), 0.3, 1.9);
    c.lerp(dark, sm(Math.sin(a * 16.5 + Math.sin(y * 0.9 + a * 2) * 0.55), thin, thin + 0.3) * back * 0.95);
    c.lerp(dark, sm(1 - Math.abs(round - 1.05) * 4.2, 0.15, 0.75) * (a > 1.7 || a < -1.5 ? 0.9 : 0));
  });
  made = { head: withFace(snow(catHead(0.34))), body: b.skin(), paw: snow(catPaw(0.29)) };
  return made;
}

/** White fur in the shade looks like soot, so it's whiter than white wherever the lamp doesn't reach. */
function snow(g: THREE.BufferGeometry, all = 0): THREE.BufferGeometry {
  const [c, n] = [g.attributes.color as THREE.BufferAttribute, g.attributes.normal as THREE.BufferAttribute];
  for (let i = 0; i < c.count; i++) {
    const [red, green, blue] = [c.getX(i), c.getY(i), c.getZ(i)];
    const k = 1 + 0.65 * sm(blue / Math.max(red, 0.01), 0.45, 0.75) * Math.max(all, 1 - sm(n.getY(i), -0.1, 0.75));
    c.setXYZ(i, red * k, green * k, blue * k);
  }
  return g;
}

/** Fur with as many layers as one can tell apart from where the camera is (there are four of them), and none if it looks elsewhere. */
function trim(f: Fur, around: THREE.Sphere, glow = GLOW): Fur {
  const { skin, hair, uniforms } = f;
  hair.material.color.copy(glow);
  skin.material.color.copy(glow);
  // fur is never quite dark: the light gets around in it (and white fur would look dirty otherwise)
  if (glow === GLOW_PAWS) hair.material.emissive.set('#ffd2a8').multiplyScalar(0.11);
  else hair.material.emissive.set('#ff7a2e').multiplyScalar(0.05);
  const most = Math.max(8, Math.round(uniforms.uShells.value * 0.62));
  skin.geometry.boundingSphere = around;
  hair.boundingSphere = around;
  skin.frustumCulled = hair.frustumCulled = true;
  hair.onBeforeRender = (_r, _s, cam) => {
    const d = v3.setFromMatrixPosition(hair.matrixWorld).distanceTo(v4.setFromMatrixPosition(cam.matrixWorld));
    hair.count = uniforms.uShells.value = Math.round(lerp(most, Math.min(most, 6), sm(d, 13, 52)));
  };
  return f;
}
const coat = (geo: THREE.BufferGeometry, o: FurOpts, glow = GLOW): Fur => {
  geo.computeBoundingSphere();
  const ball = geo.boundingSphere!.clone();
  ball.radius += o.length;
  return trim(new Fur(geo, o), ball, glow);
};

// ───────────────────────────── her face ─────────────────────────────

/** The head with whiskers and closed eyes, all in one skin; `lids` = which of its points cover the left and the right eye. */
interface Face {
  geo: THREE.BufferGeometry;
  lids: [from: number, to: number][];
}

/** One colour and one length of fur for all of a shape. */
function dyed(g: THREE.BufferGeometry, color: THREE.ColorRepresentation, k: number, fur: number): THREE.BufferGeometry {
  const c = new THREE.Color(color).multiplyScalar(k);
  const n = g.attributes.position.count;
  g.deleteAttribute('uv');
  g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(n * 3).map((_v, i) => [c.r, c.g, c.b][i % 3]), 3));
  g.setAttribute('fur', new THREE.BufferAttribute(new Float32Array(n).fill(fur), 1));
  return g;
}

/** Bare eyelids look like marbles from close by, so shut eyes are covered with short fur, and the lashes draw a smile. */
function shutEye(side: number): THREE.BufferGeometry {
  const at = (a: number, y: number, r = 1.13) => new THREE.Vector3(side * 1.42 + Math.sin(a + side * 0.2) * r, 0.62 + y, 1.98 + Math.cos(a + side * 0.2) * r);
  const tone = new THREE.Color(ORANGE).lerp(new THREE.Color(LIGHT), 0.45);
  const smile = new THREE.CatmullRomCurve3([at(-0.95, 0.1), at(-0.5, -0.17), at(0, -0.27), at(0.5, -0.17), at(0.95, 0.1)]);
  return mergeGeometries([
    dyed(new THREE.SphereGeometry(1.1, 16, 11).scale(1, 0.98, 0.72).rotateY(side * 0.2).translate(side * 1.42, 0.62, 1.98), tone, 1, 0.5),
    dyed(new THREE.TubeGeometry(smile, 12, 0.085, 4), '#2a120a', 0.5, 0),
    ...[0.6, 0.86].map((a) => dyed(new THREE.TubeGeometry(new THREE.LineCurve3(at(side * a, -0.06), at(side * (a + 0.2), -0.28, 1.5)), 1, 0.045, 3), '#2a120a', 0.5, 0)),
  ])!;
}

function withFace(head: THREE.BufferGeometry): Face {
  const parts = [head];
  const lids: Face['lids'] = [];
  let n = head.attributes.position.count;
  for (const x of [-1, 1]) {
    const lid = shutEye(x);
    lids.push([n, (n += lid.attributes.position.count)]);
    parts.push(lid);
  }
  for (const x of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const hair = new THREE.QuadraticBezierCurve3(new THREE.Vector3(x * 1.2, -1 - i * 0.16, 2.75), new THREE.Vector3(x * 3.2, -0.45 - i * 0.36, 3.1), new THREE.Vector3(x * 5.2, -0.5 - i * 0.66, 2.3));
      parts.push(dyed(new THREE.TubeGeometry(hair, 6, 0.036, 3), '#ffffff', 0.5, 0));
    }
  const geo = mergeGeometries(parts)!;
  return { geo, lids };
}

// ───────────────────────────── ears ─────────────────────────────

/** An ear that can turn and fold, though it's part of the head's own skin. */
class Ear {
  private readonly points: { i: number; w: number; p: THREE.Vector3; n: THREE.Vector3 }[] = [];
  private readonly hinge: THREE.Vector3;
  turn = 0;
  fold = 0;
  private was = '';

  constructor(
    private geo: THREE.BufferGeometry,
    readonly side: number,
  ) {
    this.hinge = new THREE.Vector3(side * 1.95, 2.35, -0.4);
    const [p, n] = [geo.attributes.position, geo.attributes.normal];
    for (let i = 0; i < p.count; i++) {
      const v = new THREE.Vector3().fromBufferAttribute(p, i);
      if (v.x * side < 0.7 || v.y < 2.2) continue;
      const w = sm(v.y + (v.x * side - 1.9) * 0.2, 2.35, 3.5);
      if (w > 0) this.points.push({ i, w, p: v.sub(this.hinge), n: new THREE.Vector3().fromBufferAttribute(n, i) });
    }
  }

  update(): void {
    const k = `${this.turn.toFixed(2)},${this.fold.toFixed(2)}`;
    if (k === this.was) return;
    this.was = k;
    const [pos, nor] = [this.geo.attributes.position as THREE.BufferAttribute, this.geo.attributes.normal as THREE.BufferAttribute];
    for (const { i, w, p, n } of this.points) {
      q0.setFromEuler(e0.set(-this.fold * w, this.turn * w, -this.side * this.fold * 0.35 * w, 'YXZ'));
      v0.copy(p).applyQuaternion(q0).add(this.hinge);
      pos.setXYZ(i, v0.x, v0.y, v0.z);
      v0.copy(n).applyQuaternion(q0);
      nor.setXYZ(i, v0.x, v0.y, v0.z);
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
}

// ───────────────────────────── forelegs ─────────────────────────────

/** A paw that lies in front of her until it's needed. The leg behind it only shows when it reaches out. */
class Foreleg {
  readonly paw: Fur;
  readonly tube: FurTube;
  readonly at = new THREE.Vector3();
  /** Where the leg begins. */
  readonly from = new THREE.Vector3();
  tilt = 0;
  yaw = 0;
  roll = 0;
  squash = 0;
  /** 0 = asleep, 1 = reaching out. */
  out = 0;

  constructor(
    parent: THREE.Object3D,
    readonly rest: THREE.Vector3,
    readonly restYaw: number,
  ) {
    this.paw = coat(shapes().paw, { ...COAT, length: 0.3, droop: new THREE.Vector3(0, -0.25, -0.4) }, GLOW_PAWS);
    this.tube = new FurTube(
      5,
      (t) => 1.9 - 0.62 * Math.min(1, t * 1.3) + 0.08 * t,
      (t, a) => (t > 0.76 ? WHITE : Math.sin(t * 26) > 0.35 && Math.sin(a) > -0.4 ? DARK : ORANGE),
      { ...COAT, length: 0.46 },
      (t) => (t > 0.93 ? 0.5 : 1),
      24,
      10,
    );
    trim(this.tube.fur, new THREE.Sphere(new THREE.Vector3(0, 5, 0), 18));
    this.at.copy(rest);
    this.yaw = restYaw;
    parent.add(this.paw.root, this.tube.root);
  }

  update(): void {
    this.paw.root.position.copy(this.at);
    this.paw.root.rotation.set(-this.tilt, this.yaw, this.roll, 'YXZ');
    this.paw.root.scale.set(1 + this.squash * 0.25, 1 - this.squash * 0.4, 1 + this.squash * 0.2);
    const { root, points } = this.tube;
    root.visible = this.out > 0.02;
    if (!root.visible) return;
    const [a, b] = [this.from, v0.copy(this.at)];
    // the wrist sits behind the paw
    b.x -= Math.sin(this.yaw) * 1.1;
    b.z -= Math.cos(this.yaw) * 1.1;
    b.y += 0.3;
    const arch = Math.max(0, 1.5 - a.distanceTo(b) * 0.06);
    points[0].copy(a);
    points[4].copy(b);
    for (const [i, t] of [[1, 0.28], [2, 0.56], [3, 0.82]] as const) {
      points[i].lerpVectors(a, b, t);
      points[i].y += Math.sin(t * Math.PI) * arch;
    }
    this.tube.update();
  }
}

// ───────────────────────────── Z z ─────────────────────────────

const ZS = 3;
/** What sleeping looks like from the outside: one draw call. */
class Snore {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  readonly u = { uTime: { value: 0 }, uShow: { value: 1 }, uFrom: { value: new THREE.Vector3() }, uMap: { value: null as THREE.Texture | null } };

  constructor() {
    this.u.uMap.value = canvasTex(128, 128, (c, w, h) => {
      c.font = `800 ${h * 0.86}px ${FONT_FUN}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.strokeStyle = '#3a2a55';
      c.lineWidth = 16;
      c.strokeText('Z', w / 2, h * 0.54);
      c.fillStyle = '#fff3d6';
      c.fillText('Z', w / 2, h * 0.54);
    });
    const q = new THREE.PlaneGeometry(1, 1);
    const g = new THREE.InstancedBufferGeometry();
    g.index = q.index;
    g.setAttribute('position', q.attributes.position);
    g.setAttribute('uv', q.attributes.uv);
    g.setAttribute('aNo', new THREE.InstancedBufferAttribute(new Float32Array(ZS).map((_v, i) => i), 1));
    g.instanceCount = ZS;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: this.u,
        vertexShader: /* glsl */ `
          attribute float aNo; uniform float uTime; uniform vec3 uFrom; varying vec2 vUv; varying float vA;
          void main() {
            vUv = uv;
            // one after the other, and then a pause to breathe in
            float t = fract(uTime / 5.4 - aNo * 0.17); float k = t / 0.62;
            vA = smoothstep(0.0, 0.14, k) * (1.0 - smoothstep(0.62, 1.0, k));
            vec4 p = modelMatrix * vec4(uFrom, 1.0);
            p.y += k * 6.2;
            vec4 mv = viewMatrix * p;
            float a = 0.16 + sin(k * 5.0 + aNo * 1.7) * 0.2;
            vec2 q = position.xy * (0.9 + k * 1.5) * (1.0 + aNo * 0.16);
            mv.xy += mat2(cos(a), sin(a), -sin(a), cos(a)) * q;
            mv.x += k * 2.1 + sin(k * 5.0 + aNo * 2.0) * 0.55;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform sampler2D uMap; uniform float uShow; varying vec2 vUv; varying float vA;
          void main() {
            vec4 c = texture2D(uMap, vUv); float a = c.a * vA * uShow; if (a < 0.01) discard;
            gl_FragColor = vec4(c.rgb * 0.95, a);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 6;
    this.mesh.userData.noShadow = true;
    this.mesh.name = 'zzz';
    // (disposeObject throws out the pictures it finds on a material, but it doesn't look into the uniforms)
    Object.assign(this.mesh.material, { picture: this.u.uMap.value });
  }
}

// ───────────────────────────── the cat ─────────────────────────────

/** Where her head lies when she's asleep, and how (pitch, yaw, roll). */
const HEAD_AT = new THREE.Vector3(-0.9, 3.5, 5.5);
const HEAD_TURN = new THREE.Euler(0.2, 0.16, 0.17, 'YXZ');
/** The parts of a blow, in seconds. */
const UP = 0.78;
const WAIT = 0.3;
const DOWN = 0.13;
const HOLD = 0.45;
const BACK = 0.95;

export class CatNap implements Resident {
  readonly root = new THREE.Group();
  readonly name = 'Misser';
  readonly reach = 2.8;
  /** How far from her middle she can slap. */
  readonly far = 15;
  awake = 0;
  private now = 0;
  /** How far she has come in her breathing. (Not "time × speed": every time the speed changed, she would tremble.) */
  private lungs = 0;
  private t = 3;
  private readonly body: Fur;
  private readonly head = new THREE.Group();
  private readonly ears: Ear[];
  private readonly eyes: Eye[] = [];
  /** The head's points, and those of them that cover each eye while it's shut. */
  private readonly points: THREE.BufferAttribute;
  private readonly shut: { from: number; at: Float32Array; on: boolean }[];
  private readonly neck: FurTube;
  private readonly tail: FurTube;
  private readonly legs: Foreleg[];
  private readonly snore = new Snore();
  /** Something to look at (in the world). */
  private readonly target = new THREE.Vector3(0, 0, 20);
  /** Which way her upper half is turned, and her nose. */
  private turn = 0;
  private yaw = HEAD_TURN.y;
  private pitch = HEAD_TURN.x;
  private twitch = { ear: 0, t: 9, next: 1.5 };
  /** The slap that's under way. Whoever plays with her may move where it lands (`a` = direction from her nose, `r` = distance) as long as the paw is going up: she follows a runner with it. */
  blow: { leg: Foreleg; r: number; a: number; from: number; t: number; hit: boolean; onHit: () => void; done: () => void } | null = null;

  constructor(
    /** How far the floor is below her cushion's top. */
    private readonly floor = 0,
  ) {
    const s = shapes();
    this.body = coat(s.body, COAT);
    this.root.add(this.body.root);

    const face = s.head.geo.clone();
    this.points = face.attributes.position as THREE.BufferAttribute;
    this.shut = s.head.lids.map(([from, to]) => ({ from, at: (this.points.array as Float32Array).slice(from * 3, to * 3), on: true }));
    this.head.add(coat(face, { ...COAT, length: 0.52 }).root);
    this.ears = [-1, 1].map((x) => new Ear(face, x));
    for (const x of [-1, 1]) {
      const e = new Eye({ radius: 1.02, iris: '#9fd24a', rim: '#33691e', slit: 1, lid: '#d98d48', size: 0.94, white: '#cfe08a' });
      e.root.position.set(x * 1.42, 0.62, 1.98);
      e.root.rotation.y = x * 0.2;
      e.root.traverse((o) => (o.userData.noCast = true));
      e.open = 0;
      this.eyes.push(e);
      this.head.add(e.root);
    }
    this.root.add(this.head);

    this.neck = new FurTube(4, (t) => 3 - 0.7 * t, (t, a) => (Math.sin(a) < -0.35 ? WHITE : Math.sin(t * 15) > 0.5 ? DARK : ORANGE), COAT, () => 1, 16, 14, 0.06);
    trim(this.neck.fur, new THREE.Sphere(new THREE.Vector3(0, 5, 1), 9));
    this.tail = new FurTube(7, (t) => 1.08 - 0.26 * t, (t) => (t > 0.86 ? WHITE : Math.sin(t * 34) > 0.3 ? DARK : ORANGE), { ...COAT, length: 0.72 }, (t) => (t > 0.97 ? 0.8 : 1), 32, 10);
    trim(this.tail.fur, new THREE.Sphere(new THREE.Vector3(3.6, 1.6, 4.6), 9));
    snow(this.tail.fur.skin.geometry, 0.8);
    this.root.add(this.neck.root, this.tail.root);
    this.legs = [new Foreleg(this.root, new THREE.Vector3(-4.7, 1.2, 7), -0.36), new Foreleg(this.root, new THREE.Vector3(2.35, 1.2, 7.6), 0.3)];
    this.root.add(this.snore.mesh);
    this.root.traverse((o) => {
      if (!o.name) o.name = 'cat';
    });
    this.update(0);
  }

  watch(at: THREE.Vector3): void {
    this.target.copy(at);
  }

  /** 0–1 while the paw is in the air before the blow. */
  get threat(): number {
    const s = this.blow;
    return s && !s.hit ? clamp(s.t / (UP + WAIT), 0, 1) : 0;
  }

  strike(at: THREE.Vector3, hit: () => void): Promise<void> {
    if (this.blow) return Promise.resolve();
    this.root.updateWorldMatrix(true, false);
    const p = this.root.worldToLocal(at.clone());
    const a = Math.atan2(p.x, p.z);
    return new Promise((done) => {
      // (the paw on the side where it is; right behind her either will do)
      this.blow = { leg: this.legs[Math.sin(a) < -0.05 ? 0 : 1], r: clamp(Math.hypot(p.x, p.z), 4, this.far), a, from: this.turn, t: 0, hit: false, onHit: hit, done };
    });
  }

  /** Puts the fur over a shut eye, or tucks it away inside the head. */
  private close(i: number, on: boolean): void {
    const lid = this.shut[i];
    if (lid.on === on) return;
    lid.on = on;
    for (let k = 0; k < lid.at.length; k += 3) {
      if (on) this.points.setXYZ(lid.from + k / 3, lid.at[k], lid.at[k + 1], lid.at[k + 2]);
      else this.points.setXYZ(lid.from + k / 3, 0, 0.6, 0);
    }
    this.points.needsUpdate = true;
  }

  private moveBlow(dt: number): void {
    const s = this.blow;
    if (!s) return;
    s.t += dt;
    const { leg } = s;
    // everything in turns around her middle: that way the paw never goes through her
    const [a0, r0] = [Math.atan2(leg.rest.x, leg.rest.z), Math.hypot(leg.rest.x, leg.rest.z)];
    const da = turnTo(a0, s.a);
    const high = 11.2;
    const r1 = clamp(s.r * 0.6, 7.6, 10);
    const put = (k: number, r: number, y: number) => {
      const a = a0 + da * k;
      leg.at.set(Math.sin(a) * r, y, Math.cos(a) * r);
      leg.yaw = lerp(leg.restYaw, a, Math.min(1, k * 1.6));
    };
    const ground = (s.r > 9.4 ? -this.floor : -this.floor * sm(s.r, 8.4, 9.4)) + 1.05;
    if (s.t < UP) {
      const k = ease.inOutSine(s.t / UP);
      put(k, lerp(r0, r1, k) + Math.sin(k * Math.PI) * 1.2, lerp(leg.rest.y, high, ease.outCubic(k)));
      leg.tilt = 0.95 * k;
      leg.out = k;
    } else if (s.t < UP + WAIT) {
      // a little wiggle: here it comes …
      const k = (s.t - UP) / WAIT;
      put(1, r1 - k * 0.9, high + Math.sin(k * 12.5) * 0.24 + k * 0.9);
      leg.tilt = 0.95 + k * 0.25;
      leg.out = 1;
    } else if (s.t < UP + WAIT + DOWN) {
      const k = ((s.t - UP - WAIT) / DOWN) ** 2;
      put(1, lerp(r1 - 0.9, s.r, k), lerp(high + 0.9, ground, k));
      leg.tilt = 1.2 * (1 - k);
    } else {
      if (!s.hit) {
        s.hit = true;
        leg.squash = 1;
        s.onHit();
      }
      const k = s.t - UP - WAIT - DOWN;
      leg.squash *= Math.exp(-dt * 7);
      if (k < HOLD) {
        put(1, s.r, ground);
        leg.tilt = 0;
      } else {
        const b = Math.min(1, (k - HOLD) / BACK);
        const e = ease.inOutSine(b);
        put(1 - e, lerp(s.r, r0, e), lerp(ground, leg.rest.y, e) + Math.sin(b * Math.PI) * (1.6 + Math.abs(da) * 1.6));
        leg.tilt = Math.sin(b * Math.PI) * 0.4;
        leg.out = 1 - e;
        if (b >= 1) {
          leg.at.copy(leg.rest);
          leg.yaw = leg.restYaw;
          leg.tilt = leg.squash = leg.out = 0;
          this.blow = null;
          s.done();
        }
      }
    }
  }

  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    const s = this.blow;
    // she wakes up faster than she falls asleep again
    const goal = s ? 1 : clamp(this.awake, 0, 1);
    this.now += (goal - this.now) * (1 - Math.exp(-dt * (s ? 6 : goal > this.now ? 2.8 : 0.75)));
    const w = this.now;
    const deep = 1 - sm(w, 0.18, 0.5);
    const lift = sm(w, 0.52, 0.95);

    // ── breathing ──
    this.lungs += dt * (1.25 + w * 1.4);
    const breath = 0.5 + 0.5 * Math.sin(this.lungs);
    this.body.root.scale.set(1 + breath * 0.016, 1 + breath * 0.045, 1 + breath * 0.016);

    // ── where to look ──
    const look = this.root.worldToLocal(v1.copy(this.target));
    if (s) look.set(Math.sin(s.a) * s.r, 0, Math.cos(s.a) * s.r);
    const to = Math.atan2(look.x, look.z);
    // when she's awake she sways a little from side to side
    const aim = lift > 0.02 ? to : 0;
    const quick = s ? 7 : 2.2 + 3 * w;
    this.turn += turnTo(this.turn, aim) * (1 - Math.exp(-dt * quick * (lift > 0.02 ? 1 : 0.5)));
    const up = v2.set(Math.sin(this.turn) * 2.5, 8.9 + breath * 0.12, Math.cos(this.turn) * 2.5 + 0.5);
    // (over her own back on the way, not through it)
    this.head.position.lerpVectors(HEAD_AT, up, lift);
    this.head.position.y += breath * 0.16 * (1 - lift) + Math.sin(lift * Math.PI) * 0.5;
    const pitch = clamp(Math.atan2(this.head.position.y - look.y, Math.max(4, Math.hypot(look.x - this.head.position.x, look.z - this.head.position.z))), -0.2, 0.62);
    const k = 1 - Math.exp(-dt * quick);
    this.yaw += turnTo(this.yaw, lift > 0.02 ? to : HEAD_TURN.y) * k;
    this.pitch += (pitch - this.pitch) * k;
    this.head.rotation.set(lerp(HEAD_TURN.x + breath * 0.02, this.pitch, lift), HEAD_TURN.y + turnTo(HEAD_TURN.y, this.yaw) * lift, lerp(HEAD_TURN.z, Math.sin(t * 0.7) * 0.04, lift), 'YXZ');

    // ── eyes: first one of them, then both ──
    const one = sm(w, 0.26, 0.5) * 0.42;
    const both = sm(w, 0.55, 0.92);
    const off = turnTo(this.head.rotation.y, to);
    this.eyes.forEach((e, i) => {
      e.open = Math.max(i ? one : 0, both);
      e.pupil = lerp(0.12, s ? 0.75 : 1, both);
      e.aim.set(clamp(off, -0.55, 0.55), clamp(this.head.rotation.x - pitch, -0.35, 0.35));
      // shut, they lie a little deeper in the fur
      e.root.position.z = 1.98 - 0.16 * (1 - sm(e.open, 0, 0.3));
      e.update(dt);
    });
    this.eyes.forEach((e, i) => this.close(i, !(e.root.visible = e.open > 0.02)));

    // ── ears: one of them twitches in her sleep; then they turn towards the noise ──
    const q = this.twitch;
    if ((q.next -= dt) < 0) {
      q.next = 2.2 + Math.random() * 4.5;
      q.ear = Math.random() < 0.7 ? 1 : 0;
      q.t = 0;
    }
    q.t += dt;
    const flick = Math.exp(-q.t * 4.2) * Math.sin(q.t * 34) * (1 - 0.6 * lift);
    const noise = sm(w, 0.12, 0.42) * (1 - lift);
    this.ears.forEach((ear, i) => {
      const mine = off * ear.side > 0 ? 1 : 0.25;
      ear.turn = (i === q.ear ? flick * 0.5 : 0) + clamp(off, -1.1, 1.1) * noise * mine;
      ear.fold = (i === q.ear ? Math.abs(flick) * 0.55 : 0) + 0.3 * deep + (s && !s.hit ? 0.75 * Math.min(1, s.t * 3) : 0);
      ear.update();
    });

    // ── the neck only shows when the head is up ──
    this.neck.root.visible = lift > 0.04;
    if (this.neck.root.visible) {
      const n = this.neck;
      n.root.rotation.y = this.turn;
      const h = v2.copy(this.head.position).applyAxisAngle(UPWARD, -this.turn);
      n.points[0].set(0, lerp(1.4, 2.6, lift), lerp(1.8, -0.7, lift));
      n.points[3].set(h.x, h.y - 0.6, h.z - 1);
      n.points[1].lerpVectors(n.points[0], n.points[3], 0.36);
      n.points[1].z -= 0.35;
      n.points[2].lerpVectors(n.points[0], n.points[3], 0.7);
      n.update();
    }

    // ── the tail lies around her; only its tip is never quite still ──
    const dream = 0.35 + 0.65 * Math.max(0, Math.sin(t * 0.37)) ** 4;
    const f = dream + w * 1.6;
    const p = this.tail.points;
    p[0].set(6.4, 2.1, -0.6);
    p[1].set(8, 1.35, 2.2);
    p[2].set(8.05, 1.1, 5.2);
    p[3].set(6.4, 1.1, 7.9);
    p[4].set(4.3 + Math.sin(t * 1.9) * 0.1 * f, 1.15, 9.2);
    p[5].set(1.9 + Math.sin(t * 2.4 - 0.5) * 0.2 * f, 1.25 + Math.max(0, Math.sin(t * 2.4)) * 0.3 * f, 9.75);
    p[6].set(-0.4 + Math.sin(t * 2.4 - 1.1) * 0.35 * f, 1.4 + Math.max(0, Math.sin(t * 2.4 - 0.5)) * 1.1 * f, 9.7 + Math.sin(t * 2.4 - 1.1) * 0.5 * f);
    this.tail.update();

    // ── forelegs ──
    this.moveBlow(dt);
    this.legs.forEach((leg, i) => {
      // she runs in her sleep
      if (leg !== this.blow?.leg) leg.tilt = i ? Math.max(0, Math.sin(t * 9)) * 0.16 * deep * Math.max(0, Math.sin(t * 0.37)) ** 6 : 0;
      const side = i ? 1 : -1;
      leg.from.set(side * 2.1, 5.4, 1.5).applyAxisAngle(UPWARD, this.turn);
      leg.update();
    });

    this.snore.u.uTime.value = t;
    this.snore.u.uShow.value = deep;
    this.snore.mesh.visible = deep > 0.02;
    this.snore.u.uFrom.value.copy(this.head.position).y += 3.4;
  }
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const v4 = new THREE.Vector3();
const q0 = new THREE.Quaternion();
const e0 = new THREE.Euler();
const UPWARD = new THREE.Vector3(0, 1, 0);
