import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { ease } from '../../engine/util.ts';
import { ball, taper, type V3 } from '../../figures/shapes.ts';
import { glowTexture } from '../../spectacle/common.ts';
import { Eye } from './creature.ts';
import { hands } from './fest.ts';
import { stripes, type Ctx } from './kit.ts';
import type { Resident } from './resident.ts';
import { C, Heap, Stuff, after, more, sheet, type Blob } from './slik-stuff.ts';
import type { Sweets } from './slik-sweets.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  VINGUMMI-VIGGO – a wine-gum bear as big as a house. He's kind, he's calm,
//  and not much goes on in his head. In honour of New Year he's wearing a bow
//  tie (a wrapped sweet) – and it's he who has swallowed the clock: one can
//  see it in his tummy, and it still shows the right time. When the players get
//  too exciting he has to join in: he bounces, leaps, and lands on his bottom.
//
//  Everything about him wobbles: his skin hangs on ten bones, and every bone
//  hangs in a spring that lags behind when he moves.
//
//  His own space: origin on the floor under his bottom, he looks towards +z.
//  He's about 10.4 units high.
// ─────────────────────────────────────────────────────────────────────────────

const RED = '#d81a20';
const PALE = '#ff8f8c';
const DARK = '#4a0214';

/** Eggs that fill him, for the light on its way through (see JellyOpts). */
const BLOBS: Blob[] = [
  [[0, 3.05, -0.2], [2.95, 3.25, 2.45]],
  [[0, 2.5, 0.8], [2.55, 2.3, 2.1]],
  [[0, 7.35, 0.1], [2.8, 2.45, 2.35]],
  [[0, 6.62, 1.6], [2.5, 1.25, 1.5]],
  [[0, 0.7, 0.7], [3.3, 1.3, 3.1]],
  ...[-1, 1].flatMap((s): Blob[] => [
    [[s * 2.02, 9.3, -0.15], [1.12, 1.14, 0.76]],
    [[s * 2.25, 4.35, 1.6], [1.12, 1.25, 2.25]],
    [[s * 2.15, 1.4, 2.6], [1.45, 1.6, 2.5]],
  ]),
];

const { smoothstep, lerp } = THREE.MathUtils;

let skin: THREE.BufferGeometry | null = null;

/** The bones: where each one turns, and which one it hangs on. */
const BONES: { at: V3; on: number }[] = [
  { at: [0, 0, 0], on: -1 }, // 0 bottom
  { at: [0, 3.0, 0], on: 0 }, // 1 chest
  { at: [0, 5.6, 0.1], on: 1 }, // 2 head
  { at: [-1.75, 8.5, -0.1], on: 2 }, // 3, 4 ears
  { at: [1.75, 8.5, -0.1], on: 2 },
  { at: [-2.45, 4.75, 0.6], on: 1 }, // 5, 6 arms
  { at: [2.45, 4.75, 0.6], on: 1 },
  { at: [-1.75, 1.35, 1.2], on: 0 }, // 7, 8 legs
  { at: [1.75, 1.35, 1.2], on: 0 },
  { at: [0, 2.6, 0.6], on: 0 }, // 9 tummy
];

/** How far a point is from the line between a and b, and how far along it (0–1). */
function along(p: V3, a: V3, b: V3): [number, number] {
  const d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]];
  const t = THREE.MathUtils.clamp(((p[0] - a[0]) * d[0] + (p[1] - a[1]) * d[1] + (p[2] - a[2]) * d[2]) / (d[0] ** 2 + d[1] ** 2 + d[2] ** 2), 0, 1);
  return [Math.hypot(p[0] - a[0] - d[0] * t, p[1] - a[1] - d[1] * t, p[2] - a[2] - d[2] * t), t];
}

/** His body in clay; the smaller the `cell`, the finer. `fur` holds how much sugar there is on him. */
function model(cell: number): THREE.BufferGeometry {
  const b = new Clay([-4.3, -0.3, -3.1], [4.3, 10.85, 5.5], cell);
  const S: V3 = [0, 0, 0];
  b.egg([0, 3.05, -0.2], [2.95, 3.25, 2.45], RED, 0, S, 0);
  b.egg([0, 2.5, 0.8], [2.55, 2.3, 2.1], RED, 0.9, S, 0);
  b.egg([0, 7.35, 0.1], [2.8, 2.42, 2.35], RED, 0.42, S, 0);
  for (const s of [-1, 1]) {
    b.egg([s * 1.35, 6.6, 1.1], [1.5, 1.25, 1.3], RED, 0.75, S, 0);
    b.egg([s * 2.02, 9.3, -0.15], [1.1, 1.12, 0.74], RED, 0.32, [0, s * 0.18, -s * 0.12], 0);
    b.scoop([s * 2.06, 9.32, 0.72], [0.62, 0.66, 0.5], null, 0.22);
    b.limb([s * 2.4, 4.75, 0.35], [s * 2.05, 4.12, 2.75], 1.0, 0.92, RED, 0.3, 0);
    b.limb([s * 1.75, 1.35, 0.8], [s * 2.35, 1.3, 3.4], 1.32, 1.22, RED, 0.45, 0);
    b.egg([s * 2.4, 1.62, 3.95], [1.26, 1.5, 0.92], RED, 0.35, [-0.12, s * 0.12, 0], 0);
  }
  b.egg([0, 6.72, 2.0], [1.42, 1.0, 1.12], RED, 0.4, S, 0);
  b.warp((d, _x, y) => Math.max(d, -y));
  // the soles: a big pad and three toes, pressed in
  for (const s of [-1, 1]) {
    b.scoop([s * 2.44, 1.28, 4.98], [0.66, 0.56, 0.24], PALE, 0.1);
    b.dab([s * 2.44, 1.28, 4.9], [0.66, 0.54, 0.5], PALE, 0.1);
    for (const k of [-1, 0, 1]) {
      b.scoop([s * 2.44 + k * 0.56, 2.26 + (k === 0 ? 0.2 : 0), 4.74 - Math.abs(k) * 0.04], [0.28, 0.3, 0.24], PALE, 0.08);
      b.dab([s * 2.44 + k * 0.56, 2.26 + (k === 0 ? 0.2 : 0), 4.7], [0.26, 0.28, 0.4], PALE, 0.12);
    }
    // sugar on his heels, his ears and the backs of his hands
    b.dab([s * 2.4, 0.2, 3.9], [1.5, 0.9, 1.5], RED, 0.5, 0.85);
    b.dab([s * 2.2, 10.2, -0.2], [1.0, 0.6, 1.0], RED, 0.5, 0.7);
    b.dab([s * 2.1, 3.9, 3.5], [0.9, 0.9, 0.7], RED, 0.5, 0.55);
  }
  // … and all over his tummy
  b.dab([0, 1.35, 2.9], [2.0, 1.0, 1.2], RED, 0.55, 0.8);
  b.dab([0, 0, 0], [3.4, 0.5, 3.4], RED, 0.6, 0.9);
  b.dab([0.3, 9.9, -0.3], [1.7, 0.5, 1.6], RED, 0.6, 0.5);
  return b.skin();
}

/** The clay is only shaped once per evening. */
function shape(): THREE.BufferGeometry {
  if (skin) return skin;
  const g = model(0.16);
  // which bones a point hangs on
  const p = g.attributes.position as THREE.BufferAttribute;
  const idx = new Uint16Array(p.count * 4);
  const wgt = new Float32Array(p.count * 4);
  const w = new Array<number>(BONES.length);
  const nor = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const q: V3 = [p.getX(i), p.getY(i), p.getZ(i)];
    const [x, y, z] = q;
    const side = x < 0 ? 0 : 1;
    const s = side ? 1 : -1;
    w.fill(0);
    const [da, ta] = along(q, [s * 2.4, 4.75, 0.35], [s * 2.05, 4.12, 2.75]);
    // between paw and thigh there's only a narrow gap: what faces down belongs to the arm, what faces up to the leg
    const up = smoothstep(nor.getY(i), -0.25, 0.25);
    const between = smoothstep(z, 1.2, 2.0) * smoothstep(y, 2.3, 2.7) * (1 - smoothstep(y, 3.3, 3.8));
    const arm = smoothstep(-da, -1.5, -0.95) * smoothstep(ta, 0.05, 0.6) * smoothstep(z, 0.6, 1.7) * smoothstep(y, 2.7, 3.1) * (1 - smoothstep(y, 5.3, 5.9)) * (1 - between * up);
    const [dl, tl] = along(q, [s * 1.75, 1.35, 0.8], [s * 2.35, 1.4, 4]);
    const leg = smoothstep(-dl, -1.9, -1.2) * smoothstep(tl, 0.1, 0.7) * (1 - between * (1 - up));
    const head = smoothstep(y, 5.0, 6.1) * (1 - arm);
    const ear = head * smoothstep(Math.hypot(x, (y - 7.3) * 1.02), 2.35, 3.0) * smoothstep(y, 8.2, 8.9);
    const rest = Math.max(0, 1 - arm - leg - head);
    const belly = rest * 0.75 * Math.exp(-(((x / 2.1) ** 2 + ((y - 2.5) / 2.0) ** 2 + ((z - 2.4) / 1.9) ** 2) ** 1.5));
    const chest = (rest - belly) * smoothstep(y, 0.8, 3.8);
    w[2] = head - ear;
    w[3 + side] = ear;
    w[5 + side] = arm;
    w[7 + side] = leg;
    w[9] = belly;
    w[1] = chest;
    w[0] = rest - belly - chest;
    // the four strongest
    let sum = 0;
    for (let j = 0; j < 4; j++) {
      let k = 0;
      for (let b = 1; b < w.length; b++) if (w[b] > w[k]) k = b;
      idx[i * 4 + j] = k;
      sum += wgt[i * 4 + j] = Math.max(0, w[k]);
      w[k] = -1;
    }
    for (let j = 0; j < 4; j++) wgt[i * 4 + j] /= sum || 1;
  }
  g.setAttribute('skinIndex', new THREE.BufferAttribute(idx, 4));
  g.setAttribute('skinWeight', new THREE.BufferAttribute(wgt, 4));
  return (skin = g);
}

let small: THREE.BufferGeometry | null = null;
/** One of his small relatives: the same bear without bones, in any colour (only for `many()`, with `colors`). Sits, 10.4 high. */
export function bamse(s: Sweets): void {
  small ??= model(0.5);
  const jelly = s.stuff.jelly('bamse', { blobs: [BLOBS[0], BLOBS[2], BLOBS[4], ...[-1, 1].flatMap((d): Blob[] => [[[d * 2.02, 9.3, -0.15], [1.12, 1.14, 0.76]], [[d * 2.15, 1.4, 2.6], [1.45, 1.6, 2.5]]])], deep: 1.7, milk: 1.1, rough: 0.25, sugar: 0.35, grain: 7 });
  s.add(jelly, small, '#ffffff');
  for (const d of [-1, 1]) s.add(s.gloss, ball(0.36, 12, 8), C.licorice, [d * 1.05, 7.9, 2.28], [0, 0, 0], [1, 1.15, 0.6]);
  s.add(s.gloss, ball(0.46, 12, 8), C.licorice, [0, 7.18, 3.0], [0, 0, 0], [1, 0.72, 0.7]);
}

/** Something that swings back to where it should be, a few times too far. */
class Spring {
  x = 0;
  v = 0;
  to = 0;
  /** `hz` swings per second; `calm` = how quickly it dies out (1 = no swing at all). */
  constructor(
    private hz: number,
    private calm: number,
  ) {}
  step(dt: number): void {
    const w = this.hz * Math.PI * 2;
    this.v += ((this.to - this.x) * w * w - 2 * this.calm * w * this.v) * dt;
    this.x += this.v * dt;
  }
}

/** The strike, second by second. */
const T = { crouch: 0.17, hop1: 0.41, hop2: 0.68, deep: 0.79, land: 1.2, stay: 1.98, dip: 2.08, home: 2.52, end: 2.62 };

export class Viggo implements Resident {
  readonly root = new THREE.Group();
  readonly name = 'Vingummi-Viggo';
  reach = 3.3;
  /** 0 = nodding off, 1 = wide awake and up to something. */
  awake = 0.3;
  private awakeNow = 0.3;
  /** How far he has come in his breathing. (Not "time × speed": every time the speed changed, he would tremble.) */
  private lungs = 0;
  /** Moves when he leaps (the root stays at home). */
  private body = new THREE.Group();
  private bones: THREE.Bone[] = [];
  private eyes: Eye[] = [];
  private brows: THREE.Mesh[] = [];
  private spot: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private sugar: Puff;
  private t = Math.random() * 10;
  private readonly target = new THREE.Vector3(0, 0, 20);
  private yaw = 0;
  private pitch = 0;
  /** Up and down, leaning (sideways, forwards), the head, the tummy, ears, arms, legs. */
  private s = {
    tall: new Spring(2.5, 0.11),
    leanX: new Spring(1.9, 0.13),
    leanZ: new Spring(2.0, 0.13),
    head: new Spring(3.1, 0.13),
    nod: new Spring(2.6, 0.14),
    roll: new Spring(2.7, 0.14),
    belly: new Spring(3.6, 0.1),
    drop: new Spring(3.2, 0.1),
    ears: [new Spring(4.6, 0.09), new Spring(5.0, 0.09)],
    arms: [new Spring(3.0, 0.16), new Spring(3.2, 0.16)],
    legs: [new Spring(3.4, 0.15), new Spring(3.7, 0.15)],
  };
  private all: Spring[];
  private readonly was = new THREE.Vector3();
  private readonly vel = new THREE.Vector3();
  private blow: { to: THREE.Vector3; t: number; hit: boolean; back: boolean; onHit: () => void; done: () => void } | null = null;
  /** Small habits when nothing happens. */
  private habit: { kind: 'hik' | 'pat' | 'toes' | 'tilt' | 'ears'; t: number; side: number } | null = null;
  private rest = 3;
  private blinkIn = 2;
  private tilt = 0;
  private ripple = { value: 0 };
  /** How far he ducks to be seen under the scoreboard (0–1), and how far the cameras of this frame want him to. */
  private duck = 0;
  private want = 0;
  private asked = false;

  constructor(ctx: Ctx) {
    const stuff = Stuff.of(ctx);
    const s = this.s;
    this.all = [s.tall, s.leanX, s.leanZ, s.head, s.nod, s.roll, s.belly, s.drop, ...s.ears, ...s.arms, ...s.legs];
    const jelly = more(
      stuff.jelly('viggo', { blobs: BLOBS, deep: 1.62, milk: 1, rough: 0.2, sugar: 'painted', grain: 11, stuck: { at: [0.02, 3.3, 1.8], r: [0.92, 0.92, 0.36], turn: 0.22, hands: hands() }, bubbles: 1.1 }),
      'ripple',
      (sh) => {
        sh.uniforms.uRipple = this.ripple;
        sh.vertexShader = after(after(sh.vertexShader, 'common', 'uniform float uRipple; uniform float uJT;'), 'begin_vertex', 'transformed += objectNormal * uRipple * (sin(position.y * 2.3 - uJT * 21.0) * 0.6 + sin(position.x * 2.9 + position.z * 2.1 + uJT * 17.0) * 0.4);');
        sh.uniforms.uJT = stuff.time;
      },
    );
    const mesh = new THREE.SkinnedMesh(shape(), jelly);
    mesh.frustumCulled = false;
    mesh.onBeforeRender = (_r, _s, cam) => this.seenBy(cam);
    for (const { at, on } of BONES) {
      const b = new THREE.Bone();
      const o = on < 0 ? [0, 0, 0] : BONES[on].at;
      b.position.set(at[0] - o[0], at[1] - o[1], at[2] - o[2]);
      this.bones.push(b);
      (on < 0 ? mesh : this.bones[on]).add(b);
    }
    this.body.add(mesh);
    this.root.add(this.body);
    mesh.updateMatrixWorld(true);
    mesh.bind(new THREE.Skeleton(this.bones));

    this.dress(ctx);

    // the light that gets through him makes a red spot in his shadow
    this.spot = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1).rotateX(-Math.PI / 2),
      new THREE.MeshBasicMaterial({ map: glowTexture(), color: '#ff2a48', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    this.spot.renderOrder = 1;
    this.root.add(this.spot);
    this.sun.copy(stuff.sun);
    this.sugar = new Puff(ctx);
    this.root.add(this.sugar.mesh);
  }
  private readonly sun = new THREE.Vector3();

  /** Eyes, nose, smile, a hat and the bow tie. They hang on his bones. */
  private dress(ctx: Ctx): void {
    const head = this.bones[2];
    const [hx, hy, hz] = BONES[2].at;
    const place = (o: THREE.Object3D, x: number, y: number, z: number) => o.position.set(x - hx, y - hy, z - hz);
    for (const s of [-1, 1]) {
      const e = new Eye({ radius: 0.66, iris: '#7a4019', rim: '#2a0f06', lid: '#c0141f', size: 0.6, white: '#fff4e6' });
      place(e.root, s * 1.13, 7.82, 1.72);
      // he squints a tiny bit outwards: that's what makes him look so mild
      e.root.rotation.y = s * 0.24;
      e.root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m) m.roughness = 0.24;
        o.userData.noCast = true;
      });
      this.eyes.push(e);
      head.add(e.root);
    }
    const gloss = ctx.mats.get('gloss');
    const f = new Heap();
    f.base.makeTranslation(-hx, -hy, -hz);
    // a liquorice nose, a smile that's a little longer on one side, and the tip of his tongue
    f.add(gloss, ball(1, 24, 16), C.licorice, [0, 7.18, 3.0], [-0.25, 0, 0], [0.5, 0.36, 0.34]);
    const lip = (x: number): V3 => {
      const y = 6.36 + 0.24 * x * x;
      const k = Math.max(0, 1 - (x / 1.46) ** 2 - ((y - 6.72) / 1.02) ** 2);
      return [x, y, 2.0 + 1.14 * Math.sqrt(k)];
    };
    f.add(gloss, taper([-0.98, -0.6, -0.2, 0.2, 0.6, 0.86].map(lip), [0.05, 0.085, 0.08, 0.08, 0.085, 0.05], 8, 30), DARK);
    const [tx, ty, tz] = lip(0.42);
    f.add(gloss, ball(1, 18, 12), '#ff9fb0', [tx, ty - 0.13, tz - 0.06], [0.5, 0.22, 0.1], [0.25, 0.3, 0.1]);
    // a paper hat with a bobble
    const tip: V3 = [0.62, 9.75, 0.15];
    const lean: V3 = [0.08, 0, -0.26];
    f.at([tip[0] - hx, tip[1] - hy, tip[2] - hz], lean);
    for (let i = 0; i < 10; i++)
      f.add(
        gloss,
        sheet(4, 14, (u, v, out) => {
          const a = ((i + u) / 10 + v * 0.28) * Math.PI * 2;
          const r = 1.0 * (1 - v) + 0.02;
          out.set(Math.cos(a) * r, v * 2.15 - 0.1, -Math.sin(a) * r);
        }),
        i % 2 ? C.lemon : C.white,
      );
    f.add(ctx.mats.get('cloth', 0.5), ball(0.3, 14, 10), C.sky, [0, 2.1, 0]);
    for (let i = 0; i < 18; i++) f.add(ctx.mats.get('cloth', 0.5), ball(0.14, 8, 6), C.sky, [Math.cos(i * 0.349) * 1.0, -0.08 + (i % 2) * 0.05, Math.sin(i * 0.349) * 1.0]);
    for (const m of f.into(head)) m.name = 'face';
    const brow = new Heap();
    for (const s of [-1, 1]) {
      brow.add(gloss, taper([[-0.36, 0, 0], [0, 0.05, 0.05], [0.36, 0, 0]], [0.045, 0.085, 0.045], 8, 12), DARK);
      const [m] = brow.into(head);
      place(m, s * 1.16, 8.72, 2.02);
      m.userData.noCast = true;
      this.brows.push(m);
    }
    // the bow tie: a boiled sweet in its paper
    const t = new Heap();
    const [cx, cy, cz] = BONES[1].at;
    t.at([0 - cx, 5.2 - cy, 2.28 - cz], [-0.35, 0, 0]);
    t.add(gloss, ball(1, 26, 18), stripes([C.lemon, C.white], 0.24, 'x', 0.12), [0, 0, 0], [0, 0, 0], [0.62, 0.54, 0.46]);
    const PLEATS = 9;
    for (const s of [-1, 1])
      for (let i = 0; i < PLEATS * 2; i++)
        for (const [v0, v1] of [[0, 0.86], [0.86, 1]])
          t.add(
            gloss,
            sheet(
              4,
              v1 === 1 ? 1 : 6,
              (u, v, out) => {
                const a = ((i + u) / (PLEATS * 2)) * Math.PI * 2;
                const q = v0 + (v1 - v0) * v;
                const fold = Math.cos(a * PLEATS);
                const r = (0.13 + 0.86 * Math.pow(q, 0.8)) * (1 + 0.16 * q * fold);
                out.set(s * (0.52 + 1.12 * q + 0.07 * q * fold), Math.sin(a) * r, Math.cos(a) * r * 0.42);
              },
              { flip: s > 0 },
            ),
            v1 === 1 || i % 4 === 1 ? C.white : C.lemon,
          );
    t.into(this.bones[1]);
  }

  watch(at: THREE.Vector3): void {
    this.target.copy(at);
  }

  get threat(): number {
    const b = this.blow;
    return b && !b.hit ? Math.min(1, b.t / T.land) : 0;
  }

  strike(at: THREE.Vector3, onHit: () => void): Promise<void> {
    if (this.blow) return Promise.resolve();
    this.habit = null;
    this.root.updateWorldMatrix(true, false);
    const to = this.root.worldToLocal(at.clone());
    // his bottom is a little behind the middle of him
    to.z -= 1.0;
    return new Promise((done) => {
      this.blow = { to, t: 0, hit: false, back: false, onHit, done };
    });
  }

  /** Bounce, bounce, leap, SQUASH, look proud, and home again. Returns what he does on purpose; the springs do the rest. */
  private moveStrike(dt: number, pose: Pose): void {
    const b = this.blow;
    if (!b) return;
    b.t += dt;
    const { t, to } = b;
    const s = this.s;
    const p = this.body.position;
    const part = (a: number, z: number) => THREE.MathUtils.clamp((t - a) / (z - a), 0, 1);
    const hop = (k: number) => 4 * k * (1 - k);
    pose.glad = 1;
    if (t < T.crouch) pose.tall = -0.24 * ease.inOutSine(part(0, T.crouch));
    else if (t < T.hop2) {
      const first = t < T.hop1;
      const k = first ? part(T.crouch, T.hop1) : part(T.hop1, T.hop2);
      p.y = hop(k) * (first ? 1.7 : 2.9);
      pose.tall = k < 0.5 ? lerp(0.2, 0.06, k * 2) : lerp(0.06, -0.22, (k * 2 - 1) ** 3);
      pose.arms = 0.5 + hop(k) * 0.9;
      pose.legs = hop(k) * 0.35;
    } else if (t < T.deep) {
      pose.tall = -0.22 - 0.2 * Math.sin(part(T.hop2, T.deep) * Math.PI * 0.5);
      pose.arms = -0.2;
      p.y = 0;
    } else if (t < T.land) {
      const k = part(T.deep, T.land);
      const d = Math.hypot(to.x, to.z);
      p.lerpVectors(HOME, to, k);
      p.y += hop(k) * (7.5 + d * 0.1);
      pose.tall = lerp(0.3, 0.05, k);
      pose.arms = 1.5;
      pose.legs = lerp(-0.4, 0.75, k);
      // he leans into the leap and then sits back: bottom first
      pose.lean = lerp(0.35, -0.42, ease.inOutSine(k));
      pose.turn = Math.sin(k * Math.PI) * THREE.MathUtils.clamp(Math.atan2(to.x, to.z), -0.9, 0.9);
    } else if (t < T.dip) {
      if (!b.hit) {
        b.hit = true;
        this.splat(1);
        b.onHit();
      }
      p.copy(to);
      const k = part(T.land, T.land + 0.3) * (1 - part(T.stay - 0.12, T.stay));
      pose.arms = 0.85 * k;
      pose.proud = k;
      pose.tall = t > T.stay ? -0.3 * part(T.stay, T.dip) : 0;
    } else if (t < T.home) {
      const k = part(T.dip, T.home);
      p.lerpVectors(to, HOME, k);
      p.y += hop(k) * 6.5;
      pose.tall = lerp(0.24, 0.04, k);
      pose.arms = 1.1;
      pose.legs = lerp(-0.3, 0.6, k);
      pose.lean = lerp(-0.3, 0.15, k);
    } else {
      if (!b.back) {
        b.back = true;
        this.splat(0.6);
      }
      p.copy(HOME);
      if (t > T.end) {
        this.blow = null;
        b.done();
      }
    }
    s.tall.to = 0;
  }

  /**
   * Some games look down on the court so steeply that the scoreboard would hide
   * his eyes. Then he sinks together a little and leans in over the edge of the
   * court, just as far as it takes.
   */
  private seenBy(cam: THREE.Camera): void {
    let want = 0;
    if (cam.matrixWorld.elements[9] > 0.45) {
      const high = this.root.localToWorld(tmpA.set(...EYES.up)).project(cam);
      if (Math.abs(high.x) > 1 || high.z > 1) return;
      const low = this.root.localToWorld(tmpB.set(...EYES.down)).project(cam).y;
      if (low < 1) want = THREE.MathUtils.clamp((high.y - 0.69) / Math.max(0.01, high.y - low), 0, 1);
    }
    // with several pictures on the screen the one he has to duck least for decides
    this.want = this.asked ? Math.min(this.want, want) : want;
    this.asked = true;
  }

  /** He lands: everything that can wobble does. */
  private splat(k: number): void {
    const s = this.s;
    const r = () => Math.random() * 2 - 1;
    s.tall.x = -0.3 * k;
    s.tall.v = -3.2 * k;
    s.leanX.v += r() * 1.4 * k;
    s.leanZ.v += r() * 1.0 * k;
    s.head.v -= 3.4 * k;
    s.nod.v += 3.0 * k;
    s.roll.v += r() * 2.2 * k;
    s.belly.v += 5.0 * k;
    s.drop.v -= 5.0 * k;
    for (const e of s.ears) e.v += (7 + r() * 2) * k;
    for (const e of s.arms) e.v += (5 + r()) * k;
    for (const e of s.legs) e.v += (5 + r()) * k;
    this.ripple.value = 0.11 * k;
    this.sugar.burst(this.body.position, k);
  }

  private moveHabit(dt: number, pose: Pose): void {
    if (this.blow) return;
    if (!this.habit) {
      this.rest -= dt * (0.5 + this.awakeNow);
      if (this.rest > 0) return;
      this.habit = { kind: HABITS[Math.floor(Math.random() * HABITS.length)], t: 0, side: Math.random() < 0.5 ? -1 : 1 };
    }
    const h = this.habit;
    const old = h.t;
    h.t += dt;
    const s = this.s;
    const at = (time: number) => old < time && h.t >= time;
    let len = 1;
    if (h.kind === 'hik') {
      // a hiccup, and he's surprised every time
      len = 1.4;
      if (at(0.05)) {
        s.tall.v += 1.5;
        s.head.v += 1.6;
        s.belly.v += 2.4;
        for (const e of s.ears) e.v += 3.5;
      }
      pose.glad = h.t < 0.8 ? 1 : 0;
    } else if (h.kind === 'pat') {
      // two pats on the tummy where the clock is
      len = 1.5;
      const k = h.t < 1.2 ? Math.max(0, Math.sin(h.t * 10.5)) * smoothstep(h.t, 0, 0.15) : 0;
      pose.pat = k * h.side;
      for (const time of [0.6, 1.2]) if (at(time)) s.belly.v -= 2.6;
    } else if (h.kind === 'toes') {
      len = 1.8;
      s.legs[h.side < 0 ? 0 : 1].to = Math.sin(h.t * 7) * 0.13 * Math.sin((Math.PI * h.t) / len);
    } else if (h.kind === 'tilt') {
      // his head goes a little to one side: he didn't quite get that
      len = 2.6;
      this.tilt = 0.2 * h.side * smoothstep(h.t, 0, 0.35) * (1 - smoothstep(h.t, 2.1, 2.6));
      pose.puzzled = Math.abs(this.tilt) * 5;
    } else if (at(0.02)) {
      s.ears[h.side < 0 ? 0 : 1].v += 6;
    }
    if (h.t > len) {
      this.habit = null;
      this.tilt = 0;
      for (const l of s.legs) l.to = 0;
      this.rest = 1.2 + Math.random() * 3.5;
    }
  }

  update(dt: number): void {
    this.t += dt;
    const { t, s, bones, body } = this;
    this.awakeNow += ((this.blow ? 1 : this.awake) - this.awakeNow) * (1 - Math.exp(-dt * 3));
    const w = this.awakeNow;
    const pose: Pose = { tall: 0, lean: 0, turn: 0, arms: 0, legs: 0, glad: 0, proud: 0, pat: 0, puzzled: 0 };
    this.moveStrike(dt, pose);
    this.moveHabit(dt, pose);

    // what the body feels when he's moved about: everything soft lags behind
    tmpA.copy(body.position).sub(this.was).divideScalar(Math.max(dt, 1e-4));
    tmpB.copy(tmpA).sub(this.vel).divideScalar(Math.max(dt, 1e-4)).clampLength(0, 260);
    this.vel.copy(tmpA);
    this.was.copy(body.position);
    if (this.blow) {
      const k = dt * 0.016;
      s.tall.v -= tmpB.y * k * 0.35;
      s.leanX.v -= tmpB.x * k;
      s.leanZ.v -= tmpB.z * k;
      s.drop.v -= tmpB.y * k;
      for (const e of s.ears) e.v += tmpB.y * k * 0.9;
    }

    this.asked = false;
    const duck = (this.duck += ((this.blow ? 0 : this.want) - this.duck) * (1 - Math.exp(-dt * (this.blow ? 14 : 2.2))));

    // looking
    const look = this.blow && !this.blow.hit ? tmpA.copy(this.blow.to) : this.root.worldToLocal(tmpA.copy(this.target));
    look.sub(tmpB.set(body.position.x, body.position.y + 7.4, body.position.z));
    const yaw = THREE.MathUtils.clamp(Math.atan2(look.x, Math.max(2, look.z)), -0.9, 0.9);
    const pitch = THREE.MathUtils.clamp(Math.atan2(-look.y, Math.hypot(look.x, look.z)), -0.3, 0.6);
    const k = 1 - Math.exp(-dt * (1.6 + 4.4 * w));
    const y0 = this.yaw;
    const p0 = this.pitch;
    this.yaw += (yaw * (0.35 + 0.45 * w) * (1 - pose.proud) - this.yaw) * k;
    this.pitch += (lerp(pitch * (0.35 + 0.4 * w) + (1 - w) * 0.16, -0.2, pose.proud) - this.pitch) * k;
    // turning his head makes his cheeks and ears wobble
    s.roll.v -= (this.yaw - y0) * 3.2;
    s.nod.v -= (this.pitch - p0) * 2.4;
    for (const [i, e] of s.ears.entries()) e.v += (this.yaw - y0) * (i ? 5 : -5);
    s.leanX.v += (this.yaw - y0) * 0.9;

    // breathing
    this.lungs += dt * (1.35 + w * 0.7);
    const breath = Math.sin(this.lungs);
    s.tall.to = breath * 0.012 - (1 - w) * 0.05;
    s.belly.to = -breath * 0.03;
    // steps of at most 1/120 s keep the springs from exploding on a slow computer
    const n = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < n; i++) for (const e of this.all) e.step(dt / n);
    this.ripple.value *= Math.exp(-dt * 3.2);

    const c = THREE.MathUtils.clamp;
    const tall = 1 + c(s.tall.x + pose.tall - duck * 0.27, -0.5, 0.45);
    const wide = Math.pow(tall, -0.55);
    bones[0].scale.set(wide, tall, wide);
    bones[0].rotation.set(pose.lean, pose.turn, 0, 'YXZ');
    const lx = c(s.leanX.x, -0.4, 0.4);
    const lz = c(s.leanZ.x, -0.35, 0.35);
    bones[1].rotation.set(lz * 0.6 + duck * 0.5, this.yaw * 0.16, -lx * 0.6);
    const hs = c(s.head.x, -0.25, 0.25);
    bones[2].scale.set(1 - hs * 0.45, 1 + hs, 1 - hs * 0.45);
    bones[2].rotation.set(this.pitch - duck * 0.48 + c(s.nod.x, -0.35, 0.35) + lz * 0.5, this.yaw, this.tilt + c(s.roll.x, -0.35, 0.35) - lx * 0.5 + Math.sin(t * 0.8) * 0.02, 'YXZ');
    for (const i of [0, 1]) {
      const side = i ? 1 : -1;
      const e = c(s.ears[i].x, -0.7, 0.7);
      bones[3 + i].rotation.set(e * 0.55, 0, -side * e * 0.4);
      const a = pose.arms + c(s.arms[i].x, -0.5, 0.5) * 0.6;
      const pat = pose.pat * side > 0 ? Math.abs(pose.pat) : 0;
      bones[5 + i].rotation.set(-a * 0.75 - pat * 0.55, 0, side * (a * 0.85 + pat * 0.12), 'ZXY');
      bones[7 + i].rotation.set(-(pose.legs + c(s.legs[i].x, -0.5, 0.5) * 0.5), side * 0.12 * pose.arms, 0);
    }
    const be = c(s.belly.x, -0.3, 0.3);
    bones[9].scale.set(1 + be * 0.4, 1 - be * 0.3, 1 + be);
    bones[9].position.y = BONES[9].at[1] + c(s.drop.x, -0.35, 0.35) * 1.1;

    // the face
    const shut = pose.proud > 0.4 ? 0.12 : 0;
    // both eyes blink together – except when he winks at somebody
    if ((this.blinkIn -= dt) < 0) {
      this.blinkIn = 2 + Math.random() * 4;
      const wink = Math.random() < 0.12 ? Math.floor(Math.random() * 2) : -1;
      this.eyes.forEach((e, i) => i !== wink && (e['blink'] = 1));
    }
    this.eyes.forEach((e, i) => {
      // his eyes don't get to blink by themselves, each in its own time (in brackets: the shared eye keeps that to itself)
      e['blinkT'] = 9;
      e.open = shut || c(0.72 + 0.16 * w + 0.3 * pose.glad + 0.1 * pose.puzzled + 0.16 * duck, 0, 1);
      e.pupil = 0.55 + 0.35 * w;
      e.aim.set(c(yaw - this.yaw + (i ? 0.03 : -0.03), -0.5, 0.5) - (i ? 0.2 : -0.2) * 0.5, c(this.pitch - pitch, -0.42, 0.42));
      e.update(dt);
    });
    const up = 0.1 * w + 0.3 * pose.glad + 0.16 * pose.proud;
    this.brows.forEach((m, i) => {
      const side = i ? 1 : -1;
      m.position.y = 8.6 - BONES[2].at[1] + up + (side === Math.sign(this.tilt) ? 0.22 * pose.puzzled : 0);
      m.rotation.z = side * (-0.34 + 0.2 * pose.glad);
      m.rotation.y = side * 0.45;
    });

    // the red light on the floor slides away from him when he's in the air
    const far = (body.position.y + 4.4) / Math.max(0.3, this.sun.y);
    // the court he jumps to is a little higher than the ground he sits on
    const to = this.blow?.to;
    const floor = to ? to.y * smoothstep(Math.hypot(body.position.x, body.position.z) / Math.max(1, Math.hypot(to.x, to.z)), 0.4, 0.75) : 0;
    this.spot.position.set(body.position.x - this.sun.x * far, floor + 0.05, body.position.z - this.sun.z * far + 0.5);
    this.spot.scale.setScalar(7.5 + body.position.y * 0.4);
    this.spot.material.opacity = 0.6 / (1 + body.position.y * 0.2);
    this.sugar.update(dt);
  }
}

interface Pose {
  tall: number;
  lean: number;
  turn: number;
  arms: number;
  legs: number;
  glad: number;
  proud: number;
  pat: number;
  puzzled: number;
}

const HABITS = ['hik', 'pat', 'toes', 'tilt', 'tilt', 'ears'] as const;
/** Between his eyes when he sits up, and when he ducks. */
const EYES: { up: V3; down: V3 } = { up: [0, 7.9, 2.3], down: [0, 5.4, 4.6] };
const HOME = new THREE.Vector3();
const tmpA = new THREE.Vector3();
const tmpB = new THREE.Vector3();

/** Sugar that flies off him when he lands. */
class Puff {
  readonly mesh: THREE.InstancedMesh;
  private readonly n = 90;
  private p: Float32Array;
  private v: Float32Array;
  private life = 0;
  private floor = 0;

  constructor(ctx: Ctx) {
    const m = new THREE.MeshStandardMaterial({ color: '#fbeef0', roughness: 0.4 });
    this.mesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.11, 0), ctx.mats.dress(m, { rimK: 0.3, wrap: 0.1 }), this.n);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.userData.noCast = true;
    this.p = new Float32Array(this.n * 3);
    this.v = new Float32Array(this.n * 3);
  }

  burst(at: THREE.Vector3, k: number): void {
    this.life = 1.3;
    this.floor = at.y;
    this.mesh.visible = true;
    for (let i = 0; i < this.n; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2.2 + Math.random() * 1.6;
      this.p.set([at.x + Math.cos(a) * r, at.y + 0.2 + Math.random() * 1.2, at.z + 1 + Math.sin(a) * r], i * 3);
      const sp = (3 + Math.random() * 7) * k;
      this.v.set([Math.cos(a) * sp, (4 + Math.random() * 9) * k, Math.sin(a) * sp], i * 3);
    }
  }

  update(dt: number): void {
    if (this.life <= 0) return;
    this.life -= dt;
    this.mesh.visible = this.life > 0;
    const { p, v } = this;
    for (let i = 0; i < this.n; i++) {
      const q = i * 3;
      v[q + 1] -= 26 * dt;
      for (let x = 0; x < 3; x++) p[q + x] += v[q + x] * dt;
      if (p[q + 1] < this.floor + 0.08) {
        p[q + 1] = this.floor + 0.08;
        v[q + 1] *= -0.3;
        v[q] *= 0.6;
        v[q + 2] *= 0.6;
      }
      const s = (0.5 + (i % 7) * 0.13) * Math.min(1, this.life * 3);
      this.mesh.setMatrixAt(i, tmpM.makeScale(s, s, s).setPosition(p[q], p[q + 1], p[q + 2]));
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
const tmpM = new THREE.Matrix4();
