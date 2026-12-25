import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { Clay } from '../../engine/gfx/clay.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball as orb, cyl, ring, taper } from '../../figures/shapes.ts';
import { Rng, canvasTex } from '../kit.ts';
import { Eye } from '../worlds/creature.ts';
import { Build, type Mats } from '../worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE OLD YEAR. It's a ball, and it's an old man: grey beard, big nose, bushy
//  eyebrows, and a paper hat with the year on it. It put that on for a party in
//  January, the confetti is still in its beard, and it doesn't want to go. It
//  rolls for real; when it slows down it finds its feet and looks at us. It
//  snores when nobody touches it, gets dizzy when it has rolled too far, and
//  holds its breath in front of a goal.
//  (No nightcap with a white edge, and no white beard: that's a man who comes
//  a week earlier.)
//
//  Built with radius 1, face towards +z; `root` is put where it is on the deck.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** Hat (two stripes and an edge), skin, hair: the old year, and the three before it. The one from three years ago is grey all over. */
const LOOKS = [
  { a: '#6a35c8', b: '#fff0cf', skin: '#f2b691', nose: '#e8967a', hair: '#bdb8cc', tip: '#ffc93c', iris: '#3f86d8', lid: '#e3a27f' },
  { a: '#0f9a6c', b: '#eafff2', skin: '#eeb48c', nose: '#e27a58', hair: '#e9c987', tip: '#ff6a4d', iris: '#3a9c5c', lid: '#dda078' },
  { a: '#e2316b', b: '#ffe6ef', skin: '#f7c3a4', nose: '#f0846e', hair: '#c9713a', tip: '#7ef0e0', iris: '#8a5a2a', lid: '#ecb08f' },
  { a: '#7c828f', b: '#a7adb8', skin: '#b4b7bd', nose: '#989ca4', hair: '#c9ccd2', tip: '#8b909b', iris: '#6f757f', lid: '#a3a7af' },
] as const;

const tmp = new THREE.Vector3();
const axis = new THREE.Vector3();
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const UP = new THREE.Vector3(0, 1, 0);

/** The paper hat is a cone: its brim, where somebody has sat on it, and its point. */
const [BRIM, CREASE, POINT] = [0.62, 1.32, 2.02];
const hatAt = (y: number): number => (0.81 * (POINT - y)) / (POINT - BRIM);
const PAPER = ['#ffc93c', '#ff5fa8', '#27c4b4', '#5b7dff'];

let clay: THREE.BufferGeometry[] | null = null;

/** Head, hair and beard in one lump; the colours differ from year to year. */
function heads(): THREE.BufferGeometry[] {
  if (clay) return clay;
  clay = LOOKS.map((l, year) => {
    // (the three guests are seen from farther away, and only for a while)
    const c = new Clay([-1.5, -1.6, -1.35], [1.5, 1.35, 1.6], year ? 0.075 : 0.058);
    c.ball(0, 0, 0, 0.97, l.skin);
    for (const s of [-1, 1]) {
      c.egg([s * 0.99, 0.04, 0.02], [0.13, 0.22, 0.17], l.skin, 0.08);
      c.scoop([s * 1.09, 0.04, 0.08], [0.06, 0.12, 0.08], l.nose, 0.04);
      // cheeks
      c.ball(s * 0.44, -0.1, 0.76, 0.27, l.skin, 0.14);
      c.dab([s * 0.5, -0.09, 0.94], [0.2, 0.15, 0.2], l.nose, 0.6);
      // hollows for the eyes
      c.scoop([s * 0.32, 0.27, 0.98], [0.23, 0.22, 0.2], null, 0.08);
      // the moustache, turned up at the ends
      c.limb([s * 0.08, -0.24, 1.03], [s * 0.36, -0.3, 0.98], 0.13, 0.11, l.hair, 0.05);
      c.limb([s * 0.36, -0.3, 0.98], [s * 0.6, -0.17, 0.86], 0.11, 0.045, l.hair, 0.05);
    }
    c.egg([0, 0.06, 1.04], [0.24, 0.21, 0.22], l.nose, 0.07);
    // hair: locks all the way round the back, and a beard from ear to ear
    const lock = (lon: number, lat: number, r: number, out: number, drop = 0.1) => {
      const [x, y, z] = [Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat)];
      c.limb([x * 0.86, y * 0.86, z * 0.86], [x * out, y * out - drop, z * out], r, r * 0.45, l.hair, 0.07);
    };
    for (let i = 0; i < 15; i++) {
      const lon = (i / 14 - 0.5) * PI * 1.16;
      lock(lon, -0.52 - 0.12 * Math.cos(lon), 0.23, 1.16 + 0.07 * Math.cos(lon * 2.0) + (i % 2) * 0.04);
      if (i % 2 === 0) lock(lon * 0.8, -0.92, 0.25, 1.2, 0.12);
    }
    lock(0, -1.1, 0.3, 1.32, 0.12);
    for (let i = 0; i < 13; i++) {
      const lon = PI * 0.62 + (i / 12) * PI * 0.76;
      lock(lon, 0.1 + (i % 2) * 0.12, 0.22, 1.09, 0.12);
      lock(lon, -0.32, 0.24, 1.12, 0.12);
      if (i % 2) lock(lon, -0.75, 0.25, 1.11, 0.06);
    }
    // the mouth is a hole in the beard
    c.scoop([0, -0.47, 1.06], [0.21, 0.09, 0.2], '#4a1020', 0.05);
    const g = c.skin();
    g.deleteAttribute('fur');
    return g;
  });
  return clay;
}

/** The year on two curved labels: across the back of the head, and on the hat. */
function label(year: number, look: (typeof LOOKS)[number]): { back: THREE.BufferGeometry; hat: THREE.BufferGeometry; tex: THREE.CanvasTexture } {
  const tex = canvasTex(512, 256, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    c.font = `700 190px ${FONT_FUN}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 34;
    c.strokeStyle = look.a;
    c.strokeText(String(year), w / 2, h / 2 + 10);
    c.fillStyle = '#ffffff';
    c.fillText(String(year), w / 2, h / 2 + 10);
  });
  const patch = (put: (u: number, v: number, o: THREE.Vector3) => void) => {
    const g = new THREE.PlaneGeometry(1, 1, 20, 6);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      put(p.getX(i), p.getY(i), tmp);
      p.setXYZ(i, tmp.x, tmp.y, tmp.z);
    }
    g.computeVertexNormals();
    return g;
  };
  const back = patch((u, v, o) => void o.set(-Math.sin(u * 1.75) * Math.cos(v * 0.92 - 0.05), Math.sin(v * 0.92 - 0.05), -Math.cos(u * 1.75) * Math.cos(v * 0.92 - 0.05)).multiplyScalar(1.17));
  const hat = patch((u, v, o) => {
    const y = 0.92 + v * 0.42;
    const r = hatAt(y) + 0.014;
    o.set(Math.sin(u * 1.3) * r, y, Math.cos(u * 1.3) * r);
  });
  return { back, hat, tex };
}

export interface BallLook {
  x: number;
  y: number;
  z: number;
  vx: number;
  vz: number;
  fire: number;
  asleep: number;
}

export type Feeling = 'awake' | 'snore' | 'dizzy' | 'scared' | 'angry' | 'asleep' | 'fire' | 'out';

export class BallView {
  readonly root = new THREE.Group();
  /** Rolls. */
  readonly roll = new THREE.Group();
  private readonly cap = new THREE.Group();
  private readonly tip = new THREE.Group();
  private readonly eyes: Eye[] = [];
  private readonly brows: THREE.Mesh[] = [];
  private readonly mouth: THREE.Mesh;
  private readonly flame: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly zzz: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly tex: THREE.Texture;
  private readonly skin: THREE.MeshStandardMaterial;
  private readonly wool: THREE.MeshStandardMaterial;
  feeling: Feeling = 'awake';
  private t = Math.random() * 9;
  private px = 0;
  private pz = 0;
  private spun = 0;
  private idle = 0;
  private sq = 0;
  private sqV = 0;
  private browY = 0;
  private browR = 0;
  private open = 0.2;
  private puff = 1;
  private droop = new THREE.Vector2();
  private droopV = new THREE.Vector2();
  private readonly droopWas = new THREE.Vector3();
  /** How hot it looks (follows `fire`). */
  private hot = 0;
  /** Which way it likes to face when it stands still (radians; 0 = the viewers). */
  face = 0;
  /** Seconds until it may look tired again. */
  private wake = 0;
  size = 1;
  /** Set for the ride over the city: the game moves it by hand. */
  free = false;

  constructor(mats: Mats, readonly n: number, flame: THREE.ShaderMaterial, zTex: THREE.Texture) {
    const l = LOOKS[n];
    const year = CONFIG.year - n;
    this.root.add(this.roll);
    this.skin = mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.72 }), { rimK: 0.3, wrap: 0.08 });
    const head = new THREE.Mesh(heads()[n], this.skin);
    head.name = `year ${year}`;
    this.roll.add(head);
    for (const x of [-1, 1]) {
      const e = new Eye({ radius: 0.235, iris: l.iris, rim: '#1c2238', slit: 0, lid: l.lid, size: 0.68, white: '#fffdf5' });
      e.root.position.set(x * 0.32, 0.27, 0.8);
      e.root.rotation.y = x * 0.16;
      e.root.traverse((o) => (o.userData.noCast = true));
      this.eyes.push(e);
      this.roll.add(e.root);
    }
    // (its own piece of the same cloth: in the dark the old years glow, and nothing else does)
    const from = mats.get('cloth', 0.42);
    const cloth = (this.wool = from.clone() as THREE.MeshStandardMaterial);
    cloth.onBeforeCompile = from.onBeforeCompile;
    cloth.customProgramCacheKey = from.customProgramCacheKey;
    // eyebrows like two small hedges
    for (const x of [-1, 1]) {
      const b = new Build();
      b.add(cloth, taper([[-0.21, -0.02, 0], [-0.08, 0.05, 0.04], [0.08, 0.05, 0.04], [0.22, -0.03, -0.03]], [0.05, 0.105, 0.1, 0.03], 9, 12), l.hair);
      const [m] = b.into(this.roll);
      m.position.set(x * 0.34, 0.56, 0.93);
      m.scale.x = x;
      m.userData.noCast = true;
      this.brows.push(m);
    }
    // the inside of the mouth
    this.mouth = new THREE.Mesh(orb(0.13, 18, 12), new THREE.MeshStandardMaterial({ color: n === 3 ? '#3c3f47' : '#5a1022', roughness: 0.5 }));
    this.mouth.position.set(0, -0.47, 0.98);
    this.mouth.userData.noCast = true;
    this.roll.add(this.mouth);

    // the paper hat: a striped cone with a crease in the middle; the top half bends by itself
    const bands = (into: Build, from: number, to: number, down: number, out: number, tones: readonly string[]) => {
      const step = (to - from) / tones.length;
      tones.forEach((tone, i) => into.add(cloth, cyl(hatAt(from + i * step) + out, hatAt(from + (i + 1) * step) + out, step, 40, true), tone, [0, from + (i + 0.5) * step - down, 0]));
    };
    const cb = new Build();
    bands(cb, BRIM, CREASE, 0, 0, [l.a, l.a, l.b, l.a]);
    cb.add(cloth, orb(hatAt(CREASE), 24, 10), l.a, [0, CREASE, 0], [0, 0, 0], [1, 0.3, 1]);
    cb.add(cloth, ring(hatAt(BRIM) + 0.005, 0.05, 44, 8), l.tip, [0, BRIM, 0], [PI / 2, 0, 0]);
    cb.into(this.cap)[0].name = 'cap';
    const tb = new Build();
    bands(tb, CREASE - 0.1, POINT, CREASE, 0.02, [l.b, l.a, l.b, l.a]);
    tb.add(cloth, ring(hatAt(CREASE - 0.1) + 0.015, 0.028, 36, 6), l.tip, [0, -0.1, 0], [PI / 2, 0, 0]);
    // paper streamers at the very top
    for (let i = 0; i < 11; i++) {
      const w = i * 2.4;
      const far = 0.24 + (i % 3) * 0.07;
      const [x, z] = [Math.cos(w), Math.sin(w)];
      tb.add(cloth, taper([[0, 0.64, 0], [x * far * 0.5, 0.82, z * far * 0.5], [x * far, 0.74 - (i % 2) * 0.08, z * far], [x * far * 1.25, 0.5 - (i % 2) * 0.08, z * far * 1.25]], [0.035, 0.045, 0.045, 0.02], 6, 10), n === 3 ? [l.tip, l.b][i % 2] : PAPER[i % 4]);
    }
    tb.into(this.tip);
    this.tip.position.set(0, CREASE, 0);
    this.cap.add(this.tip);
    // (it sits a little askew)
    this.cap.rotation.set(-0.1, 0, -0.07);
    this.roll.add(this.cap);
    // confetti, right where the beard sticks out the most
    if (n < 3) {
      const [p, nor] = [head.geometry.attributes.position, head.geometry.attributes.normal];
      const rng = new Rng(7 + n);
      const cf = new Build();
      const e = new THREE.Euler();
      for (let i = 0; i < 30; i++) {
        const [lon, lat] = [rng.range(-1.4, 1.4), rng.range(-1.2, -0.38)];
        if (Math.abs(lon) < 0.3 && lat > -0.66) continue;
        axis.set(Math.sin(lon) * Math.cos(lat), Math.sin(lat), Math.cos(lon) * Math.cos(lat));
        let [best, far] = [-1, 0];
        for (let k = 0; k < p.count; k++) {
          const r = tmp.fromBufferAttribute(p, k).length();
          if (r > far && tmp.dot(axis) > r * 0.996) [best, far] = [k, r];
        }
        if (best < 0) continue;
        tmp.fromBufferAttribute(nor, best);
        e.setFromQuaternion(q0.setFromUnitVectors(Z, tmp).multiply(q1.setFromAxisAngle(Z, rng.range(0, 3))));
        cf.add(cloth, i % 3 ? new THREE.BoxGeometry(0.13, 0.075, 0.022) : cyl(0.055, 0.055, 0.022, 12).rotateX(PI / 2), PAPER[i % 4], [p.getX(best) + tmp.x * 0.012, p.getY(best) + tmp.y * 0.012, p.getZ(best) + tmp.z * 0.012], [e.x, e.y, e.z]);
      }
      for (const m of cf.into(this.roll)) m.userData.noCast = true;
    }

    const lab = label(year, l);
    this.tex = lab.tex;
    const print = new THREE.MeshStandardMaterial({ map: lab.tex, alphaTest: 0.4, roughness: 0.8, side: THREE.DoubleSide });
    for (const [geo, on] of [[lab.back, this.roll], [lab.hat, this.cap]] as const) {
      const tag = new THREE.Mesh(geo, print);
      tag.userData.noCast = true;
      on.add(tag);
    }

    this.flame = new THREE.Mesh(new THREE.SphereGeometry(1, 40, 26), flame);
    this.flame.visible = false;
    this.flame.renderOrder = 5;
    this.flame.userData.noShadow = true;
    this.root.add(this.flame);
    for (let i = 0; i < 3; i++) {
      const z = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: zTex, transparent: true, depthWrite: false, toneMapped: false }));
      z.visible = false;
      z.userData.noShadow = true;
      z.renderOrder = 6;
      this.zzz.push(z);
      this.root.add(z);
    }
    this.root.visible = false;
  }

  /** 0–1: how much it shines by itself. */
  set glow(k: number) {
    this.skin.emissive.set('#ffcaa8').multiplyScalar(k * (this.n === 3 ? 0.1 : 0.3));
    this.wool.emissive.set('#c9d2ff').multiplyScalar(k * (this.n === 3 ? 0.1 : 0.3));
  }

  /** Something hits it. */
  bump(k: number): void {
    this.sqV = Math.max(this.sqV, 10 * k);
    this.wake = 1.5;
    this.idle = 0;
  }

  /** Put it down somewhere without rolling there. */
  place(x: number, z: number): void {
    this.px = x;
    this.pz = z;
    this.spun = this.idle = 0;
    this.free = false;
  }

  /**
   * `s` = where it is. `danger` 0–1 = how close it is to going in. `view` = the
   * camera, seen from the deck (the Zzz turn towards it).
   */
  update(dt: number, s: BallLook, danger: number, view: THREE.Quaternion, r: number): void {
    this.t += dt;
    const { t } = this;
    const speed = Math.hypot(s.vx, s.vz);
    this.idle = speed < 2.6 && this.wake <= 0 ? this.idle + dt : 0;
    this.wake -= dt;
    // ── it rolls ──
    const dx = s.x - this.px;
    const dz = s.z - this.pz;
    this.px = s.x;
    this.pz = s.z;
    const d = Math.hypot(dx, dz);
    if (d > 1e-5 && d < 3) {
      axis.set(dz / d, 0, -dx / d);
      q0.setFromAxisAngle(axis, (d / r) * 0.92);
      this.roll.quaternion.premultiply(q0);
      if (speed > 9) this.spun += dt;
    }
    if (speed < 5) this.spun = Math.max(0, this.spun - dt * 0.8);
    // slow enough: it gets its feet under it, and looks at us
    const calm = THREE.MathUtils.clamp(1 - (speed - 1.2) / 5, 0, 1);
    if (calm > 0 && !this.free) {
      const sway = speed > 0.4 ? Math.sin(t * 6) * 0.1 : Math.sin(t * 1.3) * 0.04;
      q1.setFromAxisAngle(UP, this.face);
      q0.setFromAxisAngle(tmp.set(0, 0, 1), sway);
      q1.multiply(q0);
      this.roll.quaternion.slerp(q1, 1 - Math.exp(-dt * 6.5 * calm));
    }
    // ── how it feels ──
    const f: Feeling = this.feeling === 'out' ? 'out' : s.asleep > 0 ? 'asleep' : s.fire > 0 ? 'fire' : danger > 0.35 ? 'scared' : this.feeling === 'angry' && this.wake > 0 ? 'angry' : this.idle > 2.4 ? 'snore' : this.spun > 1.1 && speed < 8 ? 'dizzy' : 'awake';
    this.feeling = f;
    const sleepy = f === 'snore' || f === 'asleep';
    const breath = Math.sin(t * 2.1);
    let [open, pupil, by, br, mouth] = [0.55, 0.5, 0, 0.12, 0.25];
    const look = tmp.set(0, 0, 0);
    if (sleepy) [open, by, br, mouth] = [0, -0.05, -0.05, 0.5 + 0.45 * breath];
    else if (f === 'dizzy') {
      [open, pupil, by, br, mouth] = [0.85, 0.2, 0.08, -0.3, 0.6];
      look.set(Math.sin(t * 9) * 0.5, Math.cos(t * 9) * 0.5, 0);
    } else if (f === 'scared') [open, pupil, by, br, mouth] = [1, 0.12, 0.13, -0.35, 0.06];
    else if (f === 'angry') [open, pupil, by, br, mouth] = [0.62, 0.3, -0.1, 0.5, 0.9];
    else if (f === 'fire' || f === 'out') [open, pupil, by, br, mouth] = [1, 0.1, 0.15, -0.2, 1.5];
    else if (this.n === 3) [open, pupil, by, br, mouth] = [0.38, 0.45, -0.02, -0.02, 0.1];
    const k = 1 - Math.exp(-dt * 12);
    for (const [i, e] of this.eyes.entries()) {
      e.open = f === 'awake' && i === 1 && this.n === 0 ? open * 0.9 : open;
      e.pupil = pupil;
      e.aim.set(look.x, look.y);
      e.update(dt);
    }
    this.browY += (by - this.browY) * k;
    this.browR += (br - this.browR) * k;
    this.brows.forEach((m, i) => {
      const x = i ? 1 : -1;
      m.position.y = 0.56 + this.browY + (sleepy ? breath * 0.012 : 0);
      m.rotation.z = x * this.browR;
    });
    this.open += (mouth - this.open) * k;
    this.mouth.scale.set(1.15 + this.open * 0.35, 0.25 + this.open * 0.95, 0.85);
    // it holds its breath, or its cheeks go up and down in its sleep
    const puff = f === 'scared' ? 1.09 + Math.sin(t * 30) * 0.008 : sleepy ? 1 + breath * 0.035 : 1;
    this.puff += (puff - this.puff) * k;
    this.skin.color.setRGB(1, 1, 1);
    if (f === 'scared') this.skin.color.lerp(BLUE, 0.35 * danger);
    // ── squash ──
    const n = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < n; i++) {
      this.sqV += (-this.sq * 380 - this.sqV * 12) * (dt / n);
      this.sq += this.sqV * (dt / n);
    }
    const q = THREE.MathUtils.clamp(this.sq, -0.2, 0.32);
    const z = r * this.size * this.puff;
    this.root.position.set(s.x, s.y + r * this.size * (1 - q * 0.55), s.z);
    this.roll.scale.setScalar(z);
    this.root.scale.set(1 + q * 0.5, 1 - q, 1 + q * 0.5);
    // ── the hat: only paper, so it folds when it's underneath, and swings when it isn't ──
    const up = tmp.copy(UP).applyQuaternion(this.roll.quaternion).y;
    const fold = THREE.MathUtils.clamp((-up + 0.1) / 0.9, 0, 1);
    this.cap.scale.set(1 + fold * 0.1, 1 - fold * 0.42, 1 + fold * 0.1);
    this.tip.scale.setScalar(1 - fold * 0.55);
    if (dt > 0) {
      const at = this.tip.getWorldPosition(axis);
      const vx = THREE.MathUtils.clamp((at.x - this.droopWas.x) / dt, -14, 14);
      const vz = THREE.MathUtils.clamp((at.z - this.droopWas.z) / dt, -14, 14);
      this.droopWas.copy(at);
      this.droopV.x += (-this.droop.x * 60 - this.droopV.x * 6 + vx * 3.2) * dt;
      this.droopV.y += (-this.droop.y * 60 - this.droopV.y * 6 + vz * 3.2) * dt;
      this.droop.x = THREE.MathUtils.clamp(this.droop.x + this.droopV.x * dt, -1.1, 1.1);
      this.droop.y = THREE.MathUtils.clamp(this.droop.y + this.droopV.y * dt, -1.1, 1.1);
    }
    this.tip.rotation.set(-this.droop.y * 0.36, 0, this.droop.x * 0.36 - 0.2 + (sleepy ? breath * 0.05 : 0));

    // ── fire: a tail of flames, away from where it's going ──
    this.hot += ((s.fire > 0 || f === 'out' ? 1 : 0) - this.hot) * (1 - Math.exp(-dt * 10));
    this.flame.visible = this.hot > 0.03;
    if (this.flame.visible) {
      const len = 1 + Math.min(1.6, speed / 22);
      if (speed > 1) this.flame.quaternion.setFromUnitVectors(Z, axis.set(-s.vx, 0, -s.vz).normalize());
      this.flame.scale.set(z * 1.24 * this.hot, z * 1.24 * this.hot, z * (1.2 + len * 0.95) * this.hot);
      this.flame.position.set(0, 0, 0).addScaledVector(axis.set(-s.vx, 0, -s.vz).normalize(), speed > 1 ? z * len * 0.62 : 0);
      this.flame.material.uniforms.uTime.value = t;
    }
    // ── Zzz ──
    for (let i = 0; i < 3; i++) {
      const m = this.zzz[i];
      const p = (t * 0.55 + i / 3) % 1;
      m.visible = sleepy;
      if (!sleepy) continue;
      m.position.set(r * (0.5 + p * 1.0) + Math.sin(p * 7 + i) * 0.16, r * (0.95 + p * 1.75), r * 0.35);
      m.scale.setScalar(r * (0.32 + p * 0.5));
      m.quaternion.copy(view);
      m.rotateZ(Math.sin(p * 6 + i) * 0.25);
      m.material.opacity = Math.sin(p * PI) * 1.0;
    }
  }

  dispose(): void {
    this.tex.dispose();
  }
}

const BLUE = new THREE.Color('#8fb2ff');
const Z = new THREE.Vector3(0, 0, 1);

/** What all four balls share: the flames and the Zzz. */
export function ballMaterials(): { flame: THREE.ShaderMaterial; z: THREE.CanvasTexture } {
  const NOISE = /* glsl */ `
      uniform float uTime;
      float h(vec3 p) { return fract(sin(dot(p, vec3(12.98, 78.23, 37.7))) * 43758.5); }
      float n(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(h(i), h(i + vec3(1,0,0)), f.x), mix(h(i + vec3(0,1,0)), h(i + vec3(1,1,0)), f.x), f.y), mix(mix(h(i + vec3(0,0,1)), h(i + vec3(1,0,1)), f.x), mix(h(i + vec3(0,1,1)), h(i + vec3(1,1,1)), f.x), f.y), f.z); }`;
  const flame = new THREE.ShaderMaterial({
    name: 'BallFire',
    transparent: true,
    depthWrite: false,
    // (light that is only added disappears on white ice: these flames cover what's behind them)
    premultipliedAlpha: true,
    blending: THREE.NormalBlending,
    uniforms: { uTime: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec3 vP; varying vec3 vN; varying vec3 vV; ${NOISE}
      void main() {
        vP = position;
        // round in front, drawn out to a point behind (+z), with tongues that lick outwards
        vec3 p = position;
        float b = smoothstep(-0.35, 1.0, p.z);
        p.xy *= 1.0 - 0.74 * b * b;
        float lick = n(position * vec3(3.4, 3.4, 2.0) - vec3(0.0, 0.0, uTime * 6.5)) - 0.35;
        p += normalize(vec3(position.xy, 0.25)) * lick * (0.05 + 0.5 * b * (1.0 - 0.5 * b));
        p.z += max(lick, 0.0) * b * 0.55;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vN = normalMatrix * normal; vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vP; varying vec3 vN; varying vec3 vV; ${NOISE}
      void main() {
        vec3 q = vP * vec3(3.0, 3.0, 1.7) - vec3(0.0, 0.0, uTime * 6.0);
        float f = n(q) * 0.6 + n(q * 2.4 + 4.0) * 0.4;
        float back = smoothstep(-0.75, 0.95, vP.z);
        float edge = 1.0 - clamp(abs(dot(normalize(vN), normalize(vV))), 0.0, 1.0);
        // in front only a glowing rim (somebody's in there), behind it a tail that falls apart in tongues
        float rim = pow(edge, 1.7) * (0.55 + 0.9 * f);
        float tail = smoothstep(0.2 + 0.42 * back, 0.42 + 0.4 * back, f + 0.14) * smoothstep(0.05, 0.4, back);
        float a = clamp(max(rim, tail * (0.92 - 0.35 * pow(edge, 3.0))), 0.0, 1.0);
        float hot = clamp(f * 1.25 + 0.32 - back * 0.62 - edge * 0.18, 0.0, 1.0);
        vec3 c = mix(vec3(0.75, 0.05, 0.01), vec3(1.5, 0.3, 0.02), smoothstep(0.12, 0.38, hot));
        c = mix(c, vec3(1.9, 0.86, 0.12), smoothstep(0.36, 0.62, hot));
        c = mix(c, vec3(2.4, 1.9, 0.9), smoothstep(0.66, 0.92, hot));
        gl_FragColor = vec4(c * a, a * 0.92);
      }`,
  });
  const z = canvasTex(128, 128, (c, w, h) => {
    c.font = `700 104px ${FONT_FUN}`;
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.lineJoin = 'round';
    c.lineWidth = 16;
    c.strokeStyle = '#2a2060';
    c.strokeText('Z', w / 2, h / 2 + 4);
    c.fillStyle = '#ffffff';
    c.fillText('Z', w / 2, h / 2 + 4);
  });
  return { flame, z };
}
