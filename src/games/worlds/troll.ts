import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { Fur, type FurOpts } from '../../engine/gfx/fur.ts';
import { ease } from '../../engine/util.ts';
import { taper, type V3 } from '../../figures/shapes.ts';
import { canvasTex, merge } from '../kit.ts';
import { Eye, FurTube } from './creature.ts';
import { Build, box, type Mats } from './kit.ts';
import type { Resident } from './resident.ts';
import { Lumps, Puffs, Shape, SNOW, cushion, lumpGeo, warmed, winter } from './skov-snow.ts';
import { limb, sprig } from './skov-trees.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  BØRGE – the snow troll. He is as big as a house, sits in the snow like a
//  child in a sandpit and would so like to join in. He only knows one game:
//  snowballs. His own are as big as the players. He scoops up the snow with
//  both hands, pats it round, shrinks under it, peeps out … and is either very
//  proud or very sorry afterwards.
//
//  His own space: origin on the ground under him, he looks towards +z with his
//  legs stretched out in front of him. About 11 units high, 14 wide.
// ─────────────────────────────────────────────────────────────────────────────

const MID = '#ece8ec';
const DARK = '#bfb9c8';
const LIGHT = '#fffaf2';
const SKIN = '#d79a8c';
const SORE = '#d8655a';
const HORN = '#ecd9ac';
const MOUTH = '#3a1016';

const FUR: FurOpts = { length: 1.1, density: 11.5, droop: new THREE.Vector3(0, -0.72, 0.06), rim: '#bcd0ff', rimK: 0.5, clumps: 0.8, roughness: 0.85 };

const sm = THREE.MathUtils.smoothstep;
const { lerp } = THREE.MathUtils;

type Bits = Record<'hips' | 'torso' | 'head' | 'jaw' | 'nose' | 'ear' | 'brow' | 'hand' | 'foot', THREE.BufferGeometry>;
let made: Bits | null = null;

/** The clay is only shaped once per evening. */
function shapes(): Bits {
  if (made) return made;
  const dark = new THREE.Color(DARK);
  const pale = new THREE.Color(LIGHT);
  const sore = new THREE.Color(SORE);

  const hips = new Clay([-7.4, -0.6, -5.4], [7.4, 6.6, 7.4], 0.5);
  hips.egg([0, 2.6, -0.5], [4.7, 3.3, 4.1], MID);
  for (const s of [-1, 1]) hips.limb([s * 2.5, 1.7, 1.0], [s * 4.3, 1.3, 4.3], 1.85, 1.2, MID, 1.2);
  hips.tint((c, _x, y, z) => c.lerp(dark, sm(1.6 - y, 0, 2) * 0.5 + sm(-z, 1, 4) * 0.4));
  hips.warp((d, _x, y) => Math.max(d, -y - 0.2));

  const torso = new Clay([-7, -1.4, -6.2], [7, 9.8, 4.8], 0.5);
  torso.egg([0, 1.4, 0], [4.5, 3.4, 3.8], MID);
  torso.egg([0, 4.4, -1.1], [4.3, 3.4, 3.3], MID, 1.8);
  torso.egg([0, 6.6, -2.1], [3.6, 2.5, 2.8], MID, 1.8);
  for (const s of [-1, 1]) torso.egg([s * 3.6, 5.2, -0.7], [1.9, 1.95, 1.9], MID, 1.3);
  torso.egg([0, 4.3, 1.2], [2.4, 2.1, 2.0], MID, 1.4);
  torso.dab([0, 1.5, 3.2], [3.1, 3.2, 2.6], LIGHT, 0.45);
  torso.tint((c, x, y, z) => c.lerp(dark, sm(y, 4, 8.5) * 0.65 * sm(-z, -1.5, 2) + sm(Math.abs(x), 3.6, 5.4) * 0.25));

  const head = new Clay([-4.2, -3.4, -3.4], [4.2, 3.6, 3.8], 0.24);
  head.egg([0, 0.3, -0.4], [2.75, 2.4, 2.45], MID);
  for (const s of [-1, 1]) head.egg([s * 1.62, -0.95, 0.75], [1.42, 1.15, 1.3], LIGHT, 0.8, [0, 0, 0], 0.85);
  head.egg([0, -1.0, 1.5], [1.75, 0.75, 1.2], LIGHT, 0.6, [0, 0, 0], 0.3);
  head.tint((c, _x, y, z) => c.lerp(dark, sm(y, 1.2, 2.6) * 0.35 + sm(-z, 0, 2.4) * 0.5));
  for (const s of [-1, 1]) {
    // hollows for the eyes; the hair round them is short, or it would hang down in front of them
    head.scoop([s * 1.12, 0.6, 2.25], [0.86, 0.8, 0.62], null, 0.25);
    head.dab([s * 1.1, 0.95, 2.0], [1.35, 1.25, 1.1], MID, 0.25, 0.16);
    head.dab([s * 1.12, 0.56, 2.1], [1.0, 0.92, 0.9], '#a48a98', 0.14, 0.04);
  }
  head.scoop([0, -1.98, 1.75], [1.55, 0.6, 1.5], MOUTH, 0.14);
  head.dab([0, -2.0, 1.6], [1.6, 0.7, 1.7], MOUTH, 0.08, 0);

  // the lower jaw: a grin that turns up at the ends, with the tongue in it. Its hinge is the origin
  const jaw = new Clay([-2.9, -2.4, -0.8], [2.9, 1, 3.4], 0.17);
  jaw.egg([0, -0.85, 1.0], [1.4, 0.6, 1.35], LIGHT, 0, [0, 0, 0], 0.7);
  const lip: V3[] = [[-2.0, 0.22, 0.75], [-1.35, -0.46, 1.75], [0, -0.78, 2.2], [1.35, -0.46, 1.75], [2.0, 0.22, 0.75]];
  for (let i = 0; i < 4; i++) jaw.limb(lip[i], lip[i + 1], i === 0 ? 0.32 : 0.48, i === 3 ? 0.32 : 0.48, LIGHT, 0.3, 0.4);
  jaw.scoop([0, -0.2, 0.95], [1.2, 0.5, 1.1], MOUTH, 0.12);
  jaw.dab([0, -0.15, 0.95], [1.28, 0.56, 1.25], MOUTH, 0.06, 0);
  jaw.egg([0, -0.52, 1.0], [0.78, 0.3, 0.95], '#d0606a', 0.06, [0, 0, 0], 0);

  const nose = new Clay([-1.7, -1.5, -1.4], [1.7, 1.4, 1.5], 0.115);
  nose.egg([0, 0, 0], [1.05, 0.8, 0.95], SKIN);
  nose.ball(0.4, 0.28, 0.42, 0.46, SKIN, 0.3);
  nose.ball(-0.48, 0.08, 0.5, 0.42, SKIN, 0.3);
  for (const s of [-1, 1]) nose.egg([s * 0.68, -0.26, 0.05], [0.54, 0.46, 0.62], SKIN, 0.25);
  for (const s of [-1, 1]) nose.scoop([s * 0.4, -0.7, 0.42], [0.2, 0.22, 0.26], '#4a1f22', 0.08);
  nose.tint((c, x, y, z) => c.lerp(sore, sm(z, -0.3, 1.0) * 0.5 + 0.12 * Math.sin(x * 5 + y * 7)));

  const ear = new Clay([-1.3, -3.2, -0.9], [1.3, 0.7, 0.9], 0.2);
  ear.egg([0, -1.35, 0], [0.86, 1.5, 0.34], MID);
  ear.ball(0, -0.1, 0, 0.5, MID, 0.4);
  ear.scoop([0, -1.35, 0.42], [0.54, 1.05, 0.32], SKIN, 0.15);
  ear.dab([0, -1.35, 0.4], [0.58, 1.1, 0.36], SKIN, 0.12, 0);

  const brow = new Clay([-1.7, -0.9, -0.9], [1.7, 0.9, 0.9], 0.17);
  brow.egg([0, 0, 0], [0.9, 0.3, 0.36], LIGHT);
  brow.limb([0.45, 0, 0], [1.2, -0.12, -0.3], 0.3, 0.14, LIGHT, 0.2);

  // a hand: fingers along +z, palm down, thumb to the left
  const hand = new Clay([-2.2, -1.3, -2.2], [1.8, 1.2, 3.0], 0.19);
  hand.egg([0, 0, 0.05], [1.12, 0.55, 1.2], SKIN);
  hand.ball(0, 0.05, -1.0, 0.86, SKIN, 0.5);
  for (const i of [-1, 0, 1]) {
    const x = i * 0.72;
    const z = 1.75 - Math.abs(i) * 0.2;
    hand.limb([x, 0, 0.8], [x * 1.12, -0.05, z], 0.43, 0.38, SKIN, 0.16);
    hand.limb([x * 1.12, -0.05, z], [x * 1.1, -0.42, z + 0.62], 0.38, 0.36, SKIN, 0.06);
  }
  hand.limb([-0.8, -0.05, -0.1], [-1.5, -0.2, 0.75], 0.42, 0.36, SKIN, 0.2);
  hand.dab([0, 0, 0], [4, 4, 4], SKIN, 0.1, 0);
  hand.dab([0.05, 0.75, -0.25], [1.25, 0.72, 1.35], MID, 0.18, 0.9);
  hand.dab([0, 0, -1.5], [1.4, 1.3, 0.75], MID, 0.2, 1);
  hand.tint((c, _x, y, z) => c.lerp(sore, sm(z, 1.4, 2.3) * 0.45 * sm(-y, -0.6, 0.2)));

  // a foot, seen from below: the sole faces +z, the toes point up
  const foot = new Clay([-2, -1.6, -1.7], [2, 3.5, 1.5], 0.2);
  foot.egg([0, 0.85, 0], [1.12, 1.6, 0.68], SKIN);
  foot.ball(0, -0.25, 0, 0.92, SKIN, 0.4);
  foot.egg([0, 0.3, -0.7], [1.1, 1.3, 0.9], MID, 0.5);
  const toes: [number, number, number][] = [[-0.68, 2.3, 0.52], [0.08, 2.48, 0.4], [0.62, 2.28, 0.36], [1.04, 1.94, 0.32]];
  for (const [x, y, r] of toes) foot.ball(x, y, 0.12, r, SKIN, 0.14);
  foot.dab([0, 0.9, 0.6], [1.4, 2.5, 0.75], SKIN, 0.12, 0);
  for (const [x, y, r] of toes) foot.dab([x, y, 0.15], [r * 1.15, r * 1.15, r * 1.3], SKIN, 0.12, 0);
  foot.dab([0.1, 1.45, 0.75], [0.72, 0.42, 0.5], SORE, 0.4);
  foot.dab([0, -0.3, 0.8], [0.58, 0.5, 0.5], SORE, 0.4);
  for (const [x, y, r] of toes) foot.dab([x, y, 0.45], [r * 0.7, r * 0.7, 0.4], SORE, 0.4);
  foot.tint((c, _x, y) => c.lerp(pale, 0.06 + 0.04 * Math.sin(y * 9)));

  made = { hips: hips.skin(), torso: torso.skin(), head: head.skin(), jaw: jaw.skin(), nose: nose.skin(), ear: ear.skin(), brow: brow.skin(), hand: hand.skin(), foot: foot.skin() };
  return made;
}

const FONT: Record<string, string[]> = {
  B: ['1110', '1001', '1110', '1001', '1110'],
  Ø: ['0111', '1011', '1111', '1101', '1110'],
  R: ['1110', '1001', '1110', '1010', '1001'],
  G: ['0111', '1000', '1011', '1001', '0111'],
  E: ['1111', '1000', '1110', '1000', '1111'],
};

/** Knitting, stitch by stitch: on the left plain stripes, on the right the end of the scarf with his name in it. */
function knitting(): THREE.CanvasTexture {
  const cols = 32;
  const rows = 112;
  const S = 8;
  return canvasTex(cols * 2 * S, rows * S, (c) => {
    const stitch = (x: number, y: number, tone: string) => {
      c.fillStyle = '#5c0d18';
      c.fillRect(x * S, y * S, S, S);
      c.strokeStyle = tone;
      c.lineWidth = S * 0.36;
      c.lineCap = 'round';
      c.beginPath();
      c.moveTo((x + 0.2) * S, (y + 0.1) * S);
      c.lineTo((x + 0.5) * S, (y + 0.86) * S);
      c.lineTo((x + 0.8) * S, (y + 0.1) * S);
      c.stroke();
    };
    const red = ['#c92a35', '#d2333c', '#bf2430'];
    const cream = '#fff0d8';
    for (let y = 0; y < rows; y++) {
      for (let x = 0; x < cols; x++) {
        const plain = y % 28 >= 21 && y % 28 < 25 ? cream : red[(x * 7 + y * 3) % 3];
        stitch(x, y, plain);
        const edge = y > rows - 4;
        stitch(x + cols, y, edge ? cream : red[(x * 5 + y * 3) % 3]);
      }
    }
    // the name, from top to bottom; the Ø got a bit crooked
    [...'BØRGE'].forEach((l, i) => {
      FONT[l].forEach((row, ry) =>
        [...row].forEach((on, rx) => {
          if (on === '0') return;
          for (let a = 0; a < 5; a++) for (let b = 0; b < 3; b++) stitch(cols + 6 + rx * 5 + a + (l === 'Ø' ? 1 : 0), 17 + i * 18 + ry * 3 + b, cream);
        }),
      );
    });
  }, { repeat: [1, 1] });
}

/** Where a hand is, which way its fingers point and which way its palm faces. */
interface Grip {
  p: V3;
  f: V3;
  n: V3;
}

/** One arm: shoulder, elbow, wrist and a big hand that can be put anywhere. */
class Arm {
  readonly tube: FurTube;
  readonly hand = new THREE.Group();
  readonly at = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private wantP = new THREE.Vector3();
  private wantQ = new THREE.Quaternion();

  constructor(
    parent: THREE.Object3D,
    readonly side: 1 | -1,
    private shoulder: THREE.Vector3,
  ) {
    this.tube = new FurTube(
      5,
      (t) => 1.45 - 0.35 * t + 0.12 * Math.sin(t * Math.PI),
      (t) => (t > 0.9 ? LIGHT : t < 0.3 ? DARK : MID),
      { ...FUR, length: 0.95 },
      () => 1,
      20,
      12,
      0.08,
    );
    const f = new Fur(shapes().hand, { ...FUR, length: 0.5, droop: new THREE.Vector3(0, -0.1, 0.35) });
    // the other hand is its mirror image
    f.root.scale.x = side;
    this.hand.add(f.root);
    parent.add(this.tube.root, this.hand);
  }

  /** `speed`: how fast it gets there (per second). */
  reach(g: Grip, dt: number, speed: number): void {
    this.wantP.set(...g.p);
    tZ.set(...g.f).normalize();
    tY.set(...g.n).negate();
    tX.crossVectors(tY, tZ).normalize();
    tY.crossVectors(tZ, tX);
    this.wantQ.setFromRotationMatrix(tM.makeBasis(tX, tY, tZ));
    const k = 1 - Math.exp(-dt * speed);
    this.at.lerp(this.wantP, k);
    this.q.slerp(this.wantQ, k);
  }

  update(torso: THREE.Object3D): void {
    const p = this.tube.points;
    this.hand.position.copy(this.at);
    this.hand.quaternion.copy(this.q);
    const a = p[0].copy(this.shoulder).applyMatrix4(torso.matrix);
    const w = p[4].set(0, 0.05, -1.05).applyQuaternion(this.q).add(this.at);
    // the elbow: outwards, a bit down and back
    const d = tX.subVectors(w, a);
    const len = d.length();
    const half = 4.5;
    const h = Math.sqrt(Math.max(0, half * half - Math.min(half, len / 2) ** 2));
    d.divideScalar(len || 1);
    tY.set(this.side, -0.45, -0.55);
    tY.addScaledVector(d, -tY.dot(d)).normalize();
    p[2].lerpVectors(a, w, 0.5).addScaledVector(tY, h * 0.9);
    p[1].lerpVectors(a, p[2], 0.5).addScaledVector(tY, h * 0.12);
    p[3].lerpVectors(p[2], w, 0.5).addScaledVector(tY, h * 0.12);
    this.tube.update();
  }
}

/** How he feels: everything in his face and body that moves slowly from one state to the next. */
interface Mood {
  /** Leans forward (> 0) or back. */
  lean: number;
  jaw: number;
  ears: number;
  /** Eyebrows: up, and slanted (> 0 = sorry, < 0 = cheeky). */
  brow: number;
  slant: number;
  eyes: number;
  /** Head: nods, tilts, and is drawn in between the shoulders. */
  nod: number;
  tilt: number;
  duck: number;
}

const CALM: Mood = { lean: 0, jaw: 0.1, ears: 1.15, brow: 0, slant: 0.1, eyes: 0.78, nod: 0, tilt: 0, duck: 0 };

/** The seconds of a throw. */
const T = { down: 0.2, scoop: 0.42, press: 0.64, up: 0.92, wait: 1.16, go: 1.26, hit: 2.0, end: 3.0 };
/** Where he holds the snowball: in his lap, over his head. */
const LAP: V3 = [0, 2.75, 5.5];
/** On his forehead rather than above it: any higher and the scoreboard and the warning under it would hide it. */
const OVER: V3 = [0, 5.45, 7.1];
const R = 1.62;

export class Troll implements Resident {
  readonly root = new THREE.Group();
  readonly name = 'Børge';
  reach = 2.8;
  /** 0 = nodding off, 1 = beside himself with excitement. */
  awake = 0.4;
  private awakeNow = 0.4;
  /** How far he has come in his breathing. (Not "time × speed": every time the speed changed, he would tremble.) */
  private lungs = 0;
  private torso = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private ears: THREE.Group[] = [];
  private brows: THREE.Group[] = [];
  private eyes: Eye[] = [];
  readonly feet: THREE.Group[] = [];
  private arms: Arm[] = [];
  private ball: THREE.Mesh;
  private mound: THREE.Mesh;
  private moundAge = 99;
  private puffs = new Puffs(84);
  private lumps: Lumps;
  private t = Math.random() * 20;
  private readonly target = new THREE.Vector3(0, 1, 6);
  private yaw = 0;
  private pitch = 0;
  private now: Mood = { ...CALM };
  private breath = 0;
  private trail = 0;
  /** What he's doing to pass the time, and for how long. */
  private habit: 'wave' | 'scratch' | 'flake' | 'toes' | 'blow' | 'none' = 'none';
  private habitT = 0;
  private habitFor = 3;
  private hand = 1;
  /** The side he leans on. */
  private prop = -1;
  private blow: { to: THREE.Vector3; t: number; hit: boolean; sorry: boolean; onHit: () => void; done: () => void } | null = null;

  constructor(mats: Mats) {
    const s = shapes();
    const snow = winter({ lit: 'points' });
    const long = FUR;
    this.root.add(new Fur(s.hips, { ...long, length: 0.85 }).root);
    this.torso.position.set(0, 2.4, -0.4);
    const body = new Fur(s.torso, long);
    this.torso.add(body.root);
    this.root.add(this.torso);
    const face = new Fur(s.head, { ...long, length: 0.8, density: 12, droop: new THREE.Vector3(0, -0.6, 0.12) });
    this.head.add(face.root);
    this.torso.add(this.head);

    const gullet = new THREE.Mesh(new THREE.SphereGeometry(1, 18, 12), new THREE.MeshStandardMaterial({ color: MOUTH, roughness: 0.6 }));
    gullet.scale.set(1.62, 0.95, 1.35);
    gullet.position.set(0, -1.75, 0.72);
    this.head.add(gullet);
    this.jaw.position.set(0, -1.25, 0.1);
    this.jaw.add(new Fur(s.jaw, { ...long, length: 0.66, density: 12, droop: new THREE.Vector3(0, -0.8, 0) }).root);
    this.head.add(this.jaw);

    const skin = mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 0.4, clearcoatRoughness: 0.35 }), { snow: 0, wrap: 0.16, rimK: 0.3 });
    const nose = new THREE.Mesh(s.nose, skin);
    nose.position.set(0, -0.55, 2.78);
    this.head.add(nose);

    for (const x of [-1, 1]) {
      const e = new Eye({ radius: 0.74, iris: '#b9752a', rim: '#472309', slit: 0, lid: '#a48a98', size: 0.68, white: '#fff6e8' });
      e.root.position.set(x * 1.12, 0.62, 1.88);
      e.root.rotation.y = x * 0.12;
      this.eyes.push(e);
      this.head.add(e.root);
      const b = new THREE.Group();
      const bf = new Fur(s.brow, { ...long, length: 0.6, density: 12 });
      bf.root.scale.x = x;
      b.add(bf.root);
      this.brows.push(b);
      this.head.add(b);
      const ear = new THREE.Group();
      ear.position.set(x * 2.4, 1.0, -0.35);
      ear.add(new Fur(s.ear, { ...long, length: 0.55, density: 12 }).root);
      this.ears.push(ear);
      this.head.add(ear);
      const foot = new THREE.Group();
      const ff = new Fur(s.foot, { ...long, length: 0.6, droop: new THREE.Vector3(0, -0.5, 0.2) });
      ff.root.scale.x = x;
      foot.add(ff.root);
      foot.position.set(x * 4.4, 1.2, 5.85);
      this.feet.push(foot);
      this.root.add(foot);
      this.arms.push(new Arm(this.root, x as 1 | -1, new THREE.Vector3(x * 4.0, 5.2, 0.1)));
    }

    // horns and teeth
    const bone = mats.get('wax', 1, { snow: 0 });
    const hb = new Build();
    const ivory = new THREE.Color(HORN);
    const ringed = (x: number, y: number, z: number, out: THREE.Color) => out.copy(ivory).multiplyScalar(0.72 + 0.28 * sm(y, 1.9, 3.2) + 0.09 * Math.sin((y + Math.abs(x) * 0.4 + z * 0.2) * 24));
    for (const x of [-1, 1]) hb.add(bone, taper([[x * 1.5, 1.85, 0.2], [x * 1.78, 2.6, 0.25], [x * 2.2, 3.08, 0.45], [x * 2.18, 3.5, 0.7]], [0.42, 0.36, 0.22, 0.05], 12, 16), ringed);
    hb.into(this.head);
    const tb = new Build();
    for (const x of [-1, 1]) tb.add(bone, taper([[x * 1.0, -0.62, 1.92], [x * 1.08, -0.15, 2.12], [x * 1.1, 0.34, 2.16]], [0.25, 0.22, 0.09], 10, 8), HORN);
    tb.into(this.jaw);

    this.wool(mats);
    this.litter(snow);
    // the big shapes throw the shadow; drawing every tooth and eyelid once more from the moon would be a waste
    this.torso.traverse((o) => {
      if (o !== face.skin && o !== body.skin) o.userData.noCast = true;
    });

    this.ball = new THREE.Mesh(warmed(lumpGeo(7, 0.07), 0.3), snow);
    this.ball.castShadow = true;
    this.ball.visible = false;
    this.mound = new THREE.Mesh(warmed(cushion(2.3, 0.9, 2.3, { seed: 4, rings: 7, seg: 26, lumps: 1.8 }), 0.22), snow);
    this.mound.visible = false;
    this.lumps = new Lumps(40, snow);
    this.root.add(this.ball, this.mound, this.puffs.mesh, this.lumps.mesh);
    for (let i = 0; i < 2; i++) this.arms[i].reach(this.rest(i ? 1 : -1), 9, 9);
    this.update(0);
  }

  /** The scarf somebody has knitted for him. */
  private wool(mats: Mats): void {
    const map = knitting();
    map.wrapT = THREE.RepeatWrapping;
    const m = mats.dress(new THREE.MeshStandardMaterial({ map, roughness: 0.95 }), { snow: 0, rimK: 0.35, wrap: 0.06 });
    // an end: a flat strip that follows a line; `v0` … `v1` = which rows of the knitting it shows
    const end = (pts: V3[], v0: number, v1: number, w = 1.6) => {
      const c = new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p)));
      const n = 26;
      const g = new THREE.BoxGeometry(w, 0.3, 1, 5, 1, n);
      const p = g.attributes.position as THREE.BufferAttribute;
      const uv = g.attributes.uv as THREE.BufferAttribute;
      const side = new THREE.Vector3();
      const up = new THREE.Vector3();
      for (let i = 0; i < p.count; i++) {
        const [x, y, t] = [p.getX(i), p.getY(i), THREE.MathUtils.clamp(p.getZ(i) + 0.5, 0, 1)];
        const q = c.getPointAt(t);
        const d = c.getTangentAt(t);
        side.set(1, 0, 0).addScaledVector(d, -d.x).normalize();
        up.crossVectors(d, side).normalize();
        q.addScaledVector(side, x).addScaledVector(up, y * (1 - 0.5 * (Math.abs(x) / (w / 2)) ** 4) + 0.05 * Math.sin(t * 11 + x * 2));
        p.setXYZ(i, q.x, q.y, q.z);
        uv.setXY(i, 0.5 + 0.5 * (x / w + 0.5), 1 - lerp(v0, v1, t));
      }
      g.computeVertexNormals();
      return g;
    };
    const around = new THREE.TorusGeometry(2.62, 0.72, 14, 44);
    const p = around.attributes.position as THREE.BufferAttribute;
    const uv = around.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const a = uv.getX(i) * Math.PI * 2;
      const w = 1 + 0.07 * Math.sin(a * 5 + 1) + 0.05 * Math.sin(a * 9);
      p.setXYZ(i, p.getX(i) * w, p.getY(i) * w, p.getZ(i) * (1.15 + 0.14 * Math.sin(a * 4)));
      uv.setXY(i, 0.5 * uv.getY(i), uv.getX(i) * 4);
    }
    around.computeVertexNormals();
    around.rotateX(-Math.PI / 2 + 0.62);
    around.translate(0, 2.1, 1.5);
    const knot = box(1.7, 1.15, 0.8, 0.36, 4);
    const ku = knot.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < ku.count; i++) ku.setXY(i, ku.getX(i) * 0.45, ku.getY(i) * 0.28);
    knot.rotateZ(0.2);
    knot.translate(0.35, 0.72, 4.1);
    const wear = (parent: THREE.Object3D, ...g: THREE.BufferGeometry[]) => {
      const mesh = new THREE.Mesh(merge(...g), m);
      parent.add(mesh);
    };
    wear(this.torso, around, knot);
    // the ends are far too long: they run down his stomach and out on the snow
    const long: V3[] = [[0.75, 3.5, 4.45], [0.95, 2.6, 4.95], [1.05, 1.25, 5.35], [1.2, 0.5, 6.1], [1.4, 0.36, 7.25]];
    const short: V3[] = [[-0.1, 3.4, 4.4], [-0.75, 2.5, 4.8], [-1.05, 1.5, 4.95]];
    const tassels = (at: V3, dx: number, dy: number, dz: number, turn: number) =>
      [...Array(6).keys()].map((i) => {
        const k = (i - 2.5) * 0.28;
        const p0: V3 = [at[0] + k, at[1] - k * turn, at[2]];
        const t = taper([p0, [p0[0] + dx * 0.35 + k * 0.05, p0[1] + dy * 0.35 + 0.03, p0[2] + dz * 0.35], [p0[0] + dx * 0.7 + k * 0.2, p0[1] + dy * 0.7, p0[2] + dz * 0.7]], [0.08, 0.1, 0.05], 6, 5);
        const c = t.attributes.position.count;
        t.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(c * 2).map((_, j) => (j % 2 ? 0.3 : 0.1 + i * 0.05)), 2));
        return t;
      });
    wear(this.root, end(long, 0, 1), end(short, 0.8, 1, 1.4), ...tassels([1.42, 0.34, 7.25], 0.1, -0.1, 0.85, 0), ...tassels([-1.06, 1.5, 4.98], -0.1, -0.8, 0.12, 0.1));
  }

  /** Snow and twigs that have got stuck in his fur. */
  private litter(snow: THREE.Material): void {
    const heap = (parent: THREE.Object3D, list: [V3, number, number, V3][]) => {
      const b = new Build();
      list.forEach(([p, r, h, rot], i) => b.add(snow, cushion(r, h, r * 0.8, { seed: i * 3 + 1, lumps: 1.8, seg: 16 }), SNOW, p, rot));
      b.into(parent);
    };
    heap(this.torso, [
      [[-3.5, 7.15, -0.5], 1.7, 0.7, [0, 0.4, 0.42]],
      [[3.7, 7.0, -0.7], 1.5, 0.62, [0.1, -0.3, -0.45]],
      [[0.6, 9.05, -2.2], 2.1, 0.75, [0.08, 0.6, -0.1]],
    ]);
    heap(this.head, [[[0.15, 2.72, -0.3], 1.35, 0.62, [0.06, 0.3, 0.04]], [[-0.7, 2.62, 0.55], 0.6, 0.34, [0.35, 0, 0.1]]]);
    const s = new Shape();
    const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
    const wood = new THREE.Color('#5a4232');
    const twig = (at: THREE.Vector3, dir: THREE.Vector3, len: number, needles: boolean) => {
      const pts = [0, 0.35, 0.7, 1].map((t) => at.clone().addScaledVector(dir, len * t).add(V(0, 0.12 * Math.sin(t * 5) * len, 0)));
      limb(s, pts, [0.07, 0.06, 0.045, 0.02], 5, 0.05, (_u, _a, k) => k.copy(wood));
      const side = V(0, 1, 0).cross(dir).normalize();
      for (let i = 0; i < (needles ? 14 : 2); i++) {
        const t = 0.25 + (i / 14) * 0.72;
        const d = dir.clone().multiplyScalar(0.8).addScaledVector(side, i % 2 ? 0.9 : -0.9).add(V(0, 0.1, 0)).normalize();
        sprig(s, at.clone().addScaledVector(dir, len * t), d, V(0, 1, 0).cross(d).normalize(), V(0, 1, 0), 0.42, 0.05, i % 4 ? 0.1 : 0.4);
      }
    };
    twig(V(0.95, 2.45, 0.2), V(0.55, 0.8, 0.25).normalize(), 1.5, true);
    twig(V(-1.9, 1.75, 0.3), V(-0.85, 0.45, 0.3).normalize(), 1.1, false);
    const m = new THREE.Mesh(s.geometry(), snow);
    this.head.add(m);
  }

  watch(at: THREE.Vector3): void {
    this.target.copy(at);
  }

  /** 0–1 from the moment he has a snowball until it lands. */
  get threat(): number {
    const s = this.blow;
    return s && !s.hit ? THREE.MathUtils.clamp((s.t - T.scoop) / (T.hit - T.scoop), 0, 1) : 0;
  }

  /** A snowball for whoever stands at `at`. `onHit` when it lands; resolves when he sits quietly again. */
  strike(at: THREE.Vector3, onHit: () => void): Promise<void> {
    if (this.blow) return Promise.resolve();
    this.root.updateWorldMatrix(true, false);
    const to = this.root.worldToLocal(at.clone());
    this.habit = 'none';
    this.habitT = 0;
    return new Promise((done) => {
      this.blow = { to, t: 0, hit: false, sorry: Math.random() < 0.55, onHit, done };
    });
  }

  /** One hand in the snow beside him, the other on his knee. */
  private rest(side: number): Grip {
    const y = Math.sin(this.t * 0.9 + side) * 0.04;
    return side === this.prop
      ? { p: [side * 6.9, 0.75 + y, 3.9], f: [side * 0.35, -0.12, 1], n: [side * 0.12, -1, -0.1] }
      : { p: [side * 3.9, 3.85 + y, 2.9], f: [-side * 0.85, -0.3, 0.75], n: [-side * 0.1, -1, -0.3] };
  }

  /** The hands on either side of a snowball; a little behind it when it's up, so that everybody sees how big it is. */
  private hold(side: number, c: V3, r: number, up = 0): Grip {
    return { p: [c[0] + side * (r + 0.32 + up * 0.3), c[1] - 0.25 - up * 0.45, c[2] - 0.1 - up * 0.85], f: [-side * 0.18, 0.12 + up * 0.75, 1 - up * 0.5], n: [-side, up * 0.55, 0.1] };
  }

  private moveStrike(dt: number, m: Mood, grips: Grip[]): number {
    const s = this.blow!;
    s.t += dt;
    const { t, to } = s;
    const ball = this.ball;
    let speed = 16;
    let r = 0;
    const c: V3 = [...LAP];
    if (t < T.down) {
      // both hands down into the snow …
      for (const [i, x] of [-1, 1].entries()) grips[i] = { p: [x * 2.6, 1.0, 5.4], f: [-x * 0.35, -0.75, 0.8], n: [-x, 0, -0.1] };
      m.lean = 0.26;
      m.jaw = 0.3;
      m.brow = 0.25;
    } else if (t < T.scoop) {
      // … together, and there's something between them
      const k = (t - T.down) / (T.scoop - T.down);
      r = lerp(0.3, R * 0.8, ease.outQuad(k));
      c[1] = lerp(0.9, LAP[1] - 0.2, k);
      for (const [i, x] of [-1, 1].entries()) grips[i] = this.hold(x, c, r);
      if (this.trail <= 0) {
        this.trail = 0.05;
        this.puffs.cloud(tA.set((Math.random() - 0.5) * 3, 0.8, 5.6), 3, 0.42);
      }
      m.lean = 0.2;
      m.jaw = 0.42;
      m.brow = 0.35;
    } else if (t < T.press) {
      // pat, pat
      const k = (t - T.scoop) / (T.press - T.scoop);
      const pat = Math.abs(Math.sin(k * Math.PI * 2));
      r = lerp(R * 0.8, R, k);
      for (const [i, x] of [-1, 1].entries()) grips[i] = this.hold(x, c, r + pat * 0.75);
      m.lean = 0.1;
      m.jaw = 0.5;
      m.slant = -0.25;
    } else if (t < T.wait) {
      // up with it, and then the moment when everybody understands
      const k = ease.inOutSine(Math.min(1, (t - T.press) / (T.up - T.press)));
      r = R;
      const w = sm(t, T.up, T.up + 0.08);
      c[0] = Math.sin(t * 30) * 0.12 * w;
      c[1] = lerp(LAP[1], OVER[1], k) + w * Math.sin((t - T.up) * 9) * 0.2;
      c[2] = lerp(LAP[2], OVER[2], k) + Math.sin(k * Math.PI) * 1.6;
      for (const [i, x] of [-1, 1].entries()) grips[i] = this.hold(x, c, r * (1 - k * 0.12), k);
      // he shrinks under it until his chin is in the snow, and peeps out from below …
      m.lean = lerp(0.05, 0.1, k);
      m.duck = 2.7 * k;
      m.brow = 0.7 * k;
      m.eyes = 1;
      m.jaw = 0.25 + 0.35 * w;
      m.ears = 1.3;
      speed = 22;
    } else {
      const k = Math.min(1, (t - T.wait) / (T.go - T.wait));
      r = R;
      if (t < T.go) {
        c[1] = OVER[1] + 0.35 * Math.sin(k * Math.PI);
        c[2] = lerp(OVER[2], OVER[2] + 1.8, k * k);
        for (const [i, x] of [-1, 1].entries()) grips[i] = this.hold(x, c, r * 0.88, 1);
      } else {
        // a high arc through the air
        const q = Math.min(1, (t - T.go) / (T.hit - T.go));
        c[0] = to.x * q;
        c[1] = lerp(OVER[1], to.y + R * 0.7, q) + 4 * 3.3 * q * (1 - q);
        c[2] = lerp(OVER[2] + 1.8, to.z, q);
        const follow = sm(t, T.go, T.go + 0.3);
        for (const [i, x] of [-1, 1].entries()) grips[i] = { p: [x * lerp(2.2, 4.3, follow) + to.x * 0.08, lerp(7.6, 4.3, follow), lerp(6.2, 6.6, follow)], f: [x * 0.25, lerp(0.8, 0.05, follow), 1], n: [0, -1, 0.5] };
        if (this.trail <= 0 && q < 1) {
          this.trail = 0.028;
          this.puffs.emit({ at: tA.set(c[0] + (Math.random() - 0.5) * 1.4, c[1] + (Math.random() - 0.5) * 1.4, c[2] + (Math.random() - 0.5)), size: 0.5 + Math.random() * 0.4, grow: 2.2, life: 0.75, alpha: 0.45, fall: 1.5 });
        }
      }
      // … and shoots up again as he lets go
      m.lean = 0.2;
      m.jaw = 0.75;
      m.brow = 0.55;
      m.eyes = 1;
      m.ears = 1.6;
      speed = 24;
      if (t >= T.hit) {
        r = 0;
        if (!s.hit) {
          s.hit = true;
          this.moundAge = 0;
          this.mound.position.copy(to);
          this.mound.rotation.y = Math.random() * 6;
          this.lumps.fire(tA.copy(to).add(tB.set(0, 0.8, 0)), 1.6, to.y);
          this.puffs.floor = this.root.localToWorld(tA.copy(to)).y;
          this.puffs.cloud(tA.copy(to).add(tB.set(0, 0.6, 0)), 30, 1.15);
          s.onHit();
        }
        const a = t - T.hit;
        if (s.sorry) {
          // oh no. Both hands over his mouth
          for (const [i, x] of [-1, 1].entries()) grips[i] = { p: [x * 1.15, 4.0, 6.75], f: [-x * 0.75, 0.85, 0], n: [0, 0, -1] };
          Object.assign(m, { lean: 0.08, jaw: 0.35, brow: 0.75, slant: 0.75, eyes: 1, ears: 0.25, duck: 0.35, nod: 0 });
          speed = 13;
        } else {
          // he has never thrown a better one
          const clap = Math.abs(Math.sin(a * 13));
          for (const [i, x] of [-1, 1].entries()) grips[i] = { p: [x * (0.5 + clap * 1.7), 3.6 + clap * 0.4, 6.9], f: [-x * 0.12, 0.85, 0.6], n: [-x, 0, 0] };
          Object.assign(m, { lean: 0.05 + 0.06 * clap, jaw: 0.95, brow: 0.6, slant: -0.1, eyes: 0.6, ears: 1.5, nod: -0.12, tilt: Math.sin(a * 6.5) * 0.12 });
          speed = 24;
        }
        if (t > T.end - 0.25) {
          grips[0] = this.rest(-1);
          grips[1] = this.rest(1);
          speed = 7;
        }
        if (t >= T.end) {
          this.blow = null;
          ball.visible = false;
          s.done();
          return speed;
        }
      }
    }
    ball.visible = r > 0;
    ball.position.set(...c);
    const pat = t > T.scoop && t < T.press ? Math.abs(Math.sin(((t - T.scoop) / (T.press - T.scoop)) * Math.PI * 2)) : 1;
    ball.scale.set(r * (0.86 + 0.14 * pat), r * (1.08 - 0.08 * pat), r);
    if (t > T.go) ball.rotation.x += dt * 7;
    this.trail -= dt;
    return speed;
  }

  /** Small things he does when nothing else happens. */
  private pass(dt: number, m: Mood, grips: Grip[]): number {
    const w = this.awakeNow;
    this.habitT += dt;
    if (this.habitT > this.habitFor) {
      this.habitT = 0;
      const next = this.habit !== 'none' ? 'none' : w < 0.35 ? (['none', 'scratch', 'toes'] as const)[Math.floor(Math.random() * 3)] : (['wave', 'scratch', 'flake', 'toes', 'blow'] as const)[Math.floor(Math.random() * 5)];
      this.habit = next;
      this.hand = Math.random() < 0.5 ? 0 : 1;
      if (Math.random() < 0.35) this.prop = -this.prop;
      this.habitFor = next === 'none' ? 2 + Math.random() * 4 : next === 'flake' ? 3.4 : 2.6;
    }
    const a = this.habitT;
    const i = this.hand;
    const x = i ? 1 : -1;
    if (this.habit === 'wave') {
      const f = Math.sin(a * 9) * 0.5;
      grips[i] = { p: [x * (6.2 + f * 0.5), 6.1, 4.3], f: [x * 0.25 + f, 1, 0.15], n: [0, 0, 1] };
      Object.assign(m, { jaw: 0.55, brow: 0.5, tilt: x * 0.1, ears: 1.1 });
      return 9;
    }
    if (this.habit === 'scratch') {
      grips[i] = { p: [x * (2.6 + Math.sin(a * 13) * 0.25), 2.9 + Math.cos(a * 13) * 0.4, 4.5], f: [-x * 0.9, -0.2, 0.4], n: [0, 0.1, -1] };
      Object.assign(m, { eyes: m.eyes * 0.6, tilt: -x * 0.12, jaw: 0.25 });
      return 9;
    }
    if (this.habit === 'flake') {
      // a snowflake! Chin up, mouth open …
      Object.assign(m, { nod: -0.42, jaw: a < 2.5 ? 0.9 : 0, brow: 0.6, eyes: 1, tilt: Math.sin(a * 1.7) * 0.1 });
      return 6;
    }
    if (this.habit === 'blow') {
      // cold fingers
      for (const [k, q] of [-1, 1].entries()) grips[k] = { p: [q * (1.75 + Math.sin(a * 14) * 0.12), 2.75 + q * Math.sin(a * 14) * 0.12, 6.7], f: [-q, 0.35 + q * 0.12, 0.05], n: [0, 0.3, -1] };
      Object.assign(m, { jaw: 0.3, brow: 0.2, nod: 0.1, eyes: 0.6 });
      if (Math.floor(a * 7) !== Math.floor((a - dt) * 7)) this.puffs.emit({ at: this.mouth(tA), vel: tB.set((Math.random() - 0.5) * 2, -0.5, 3.4), size: 0.35, grow: 2.6, life: 0.8, alpha: 0.35, fall: -1 });
      return 9;
    }
    return 5;
  }

  /** Where his breath comes out. */
  private mouth(out: THREE.Vector3): THREE.Vector3 {
    return out.set(0, -1.65, 3.1).applyMatrix4(this.head.matrix).applyMatrix4(this.torso.matrix);
  }

  update(dt: number): void {
    this.t += dt;
    const t = this.t;
    this.awakeNow += ((this.blow ? 1 : this.awake) - this.awakeNow) * (1 - Math.exp(-dt * 2.5));
    const w = this.awakeNow;
    const m: Mood = { ...CALM, eyes: 0.36 + 0.54 * sm(w, 0.1, 0.6), ears: 0.6 + w * 0.8, nod: (1 - sm(w, 0, 0.45)) * 0.28, brow: w * 0.25, jaw: 0.14 + w * 0.3 };
    const grips = [this.rest(-1), this.rest(1)];
    const speed = this.blow ? this.moveStrike(dt, m, grips) : this.pass(dt, m, grips);

    // from one mood to the next
    const k = 1 - Math.exp(-dt * (this.blow ? 15 : 6));
    const n = this.now;
    for (const key of Object.keys(m) as (keyof Mood)[]) n[key] += (m[key] - n[key]) * k;

    // breathing: the whole mountain rises and sinks, and it steams
    this.lungs += dt * (1.35 + w * 0.7);
    const inhale = Math.sin(this.lungs);
    this.torso.scale.set(1 + inhale * 0.012, 1 + inhale * 0.016, 1 + inhale * 0.02);
    this.torso.rotation.set(n.lean, 0, Math.sin(t * 0.55) * 0.014);
    this.breath -= dt;
    if (inhale < 0 && Math.cos(this.lungs) < 0 && this.breath <= 0 && dt > 0) {
      this.breath = 0.16;
      this.puffs.emit({ at: this.mouth(tA), vel: tB.set((Math.random() - 0.5) * 1.6, -0.4, 2.6 + Math.random()), size: 0.42, grow: 3.4, life: 1.7, alpha: 0.24, fall: -0.45 });
    }

    // looking: at the ball while it flies, otherwise at what goes on
    const s = this.blow;
    const at = s ? (s.t > T.go && s.t < T.hit ? tA.copy(this.ball.position) : tA.copy(s.to)) : this.root.worldToLocal(tA.copy(this.target));
    tB.set(0, 5.6 - n.duck, 3);
    at.sub(tB);
    const far = Math.max(2.5, at.z);
    const yaw = THREE.MathUtils.clamp(Math.atan2(at.x, far), -0.8, 0.8);
    const pitch = THREE.MathUtils.clamp(Math.atan2(-at.y, Math.hypot(at.x, far)), -0.35, 0.5);
    const kh = 1 - Math.exp(-dt * (1.6 + 4.5 * w));
    this.yaw += (yaw * (0.3 + 0.45 * w) - this.yaw) * kh;
    this.pitch += (pitch * 0.45 - this.pitch) * kh;
    this.head.position.set(this.yaw * 0.9, 3.25 + inhale * 0.07 - n.duck * 1.15 - (1 - sm(w, 0, 0.5)) * 0.3, 3.35 + n.duck * 0.35);
    this.head.rotation.set(this.pitch + n.nod - n.lean * 0.8 + Math.sin(t * 0.8) * 0.012, this.yaw, n.tilt + this.yaw * -0.1 + Math.sin(t * 0.47) * 0.025, 'YXZ');
    this.jaw.rotation.x = 0.04 + n.jaw * 0.5;
    this.jaw.position.y = -1.25 - n.jaw * 0.12;
    for (const [i, x] of [-1, 1].entries()) {
      const e = this.eyes[i];
      e.open = n.eyes;
      e.pupil = 0.4 + 0.5 * w;
      e.aim.set(THREE.MathUtils.clamp(yaw - this.yaw, -0.55, 0.55), THREE.MathUtils.clamp(this.pitch + n.nod - pitch, -0.45, 0.45));
      e.update(dt);
      this.brows[i].position.set(x * 1.12, 1.62 + n.brow * 0.42 - n.slant * 0.04, 2.02 - n.brow * 0.16);
      this.brows[i].rotation.set(-0.2, x * 0.24, x * (-0.14 - n.slant * 0.42));
      const flop = Math.sin(t * 1.9 + x) * 0.03 + this.yaw * x * 0.25;
      this.ears[i].rotation.set(0.1, x * 0.35, x * (n.ears + flop));
      const wig = this.habit === 'toes' && !s ? Math.sin(this.habitT * 6 + (i ? 0 : 0.9)) * sm(this.habitT, 0, 0.4) : Math.sin(t * 0.7 + i * 2) * 0.12;
      this.feet[i].rotation.set(-0.3 + (s && s.t > T.hit ? Math.sin(t * 12) * 0.06 : 0), x * 0.16, x * (-0.2 + wig * 0.3));
      this.arms[i].reach(grips[i], dt || 9, speed);
    }
    this.torso.updateMatrix();
    this.head.updateMatrix();
    for (const a of this.arms) a.update(this.torso);

    this.lumps.update(dt);
    this.puffs.update(dt);
    this.moundAge += dt;
    this.mound.visible = this.moundAge < 2.2;
    if (this.mound.visible) {
      const up = ease.outBack(Math.min(1, this.moundAge / 0.12)) * (1 - ease.inQuad(Math.min(1, Math.max(0, this.moundAge - 0.9) / 1.3)));
      this.mound.scale.set(0.55 + 0.45 * Math.min(1, this.moundAge / 0.15), Math.max(0.001, up), 0.55 + 0.45 * Math.min(1, this.moundAge / 0.15));
    }
  }
}

const tA = new THREE.Vector3();
const tB = new THREE.Vector3();
const tX = new THREE.Vector3();
const tY = new THREE.Vector3();
const tZ = new THREE.Vector3();
const tM = new THREE.Matrix4();
