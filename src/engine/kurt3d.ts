import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { FONT_FUN } from './textures.ts';
import { clamp } from './util.ts';

/** 'brave' = eyebrows; 'hang' = he has stopped answering (a spinning circle); 'sleep', and 'peek' = he has opened one eye a little. */
export type KurtMood = 'normal' | 'happy' | 'wow' | 'sad' | 'brave' | 'hang' | 'sleep' | 'peek';

/** What a puppet Kurt does with his body. Left and right are his own. */
export interface KurtPose {
  /** Each arm: out to the side, forwards (radians; 0, 0 = hanging down) and how far it's stretched (1 = as usual). */
  armL: [out: number, forward: number, reach: number];
  armR: [out: number, forward: number, reach: number];
  /** The whole body: forwards, to the side, round. */
  lean: number;
  roll: number;
  turn: number;
  nod: number;
}

const FACE_W = 512;
const FACE_H = 384;

/**
 * Kunstige Kurt v3 – the 3D version. A hovering robot with a screen face
 * whose mouth follows his voice, a glowing antenna and (of course) a party hat.
 * About 4 units tall; his feet (well, his thruster) are at y = 0 of `root`.
 */
export class Kurt3D {
  /**
   * A photograph on his screen instead of a face (from the host's phone, see
   * src/magi/). Every Kurt there is has it.
   */
  static picture: HTMLCanvasElement | null = null;
  /** Move/rotate this. */
  readonly root = new THREE.Group();
  /** Look direction offset for the eyes (-1..1). */
  readonly eyeLook = new THREE.Vector2();
  mood: KurtMood = 'normal';
  private moodTimer = 0;
  /** A puppet: his body does what this says instead of fidgeting (null = he's himself). */
  pose: KurtPose | null = null;
  /** How quickly he takes a pose (per second). */
  poseSpeed = 12;
  /** Hold something: add it here (the origin is the middle of the hand, y points up the arm). */
  readonly handL = new THREE.Group();
  readonly handR = new THREE.Group();
  /** … or on his head. */
  readonly head = new THREE.Group();
  readonly body = new THREE.Group();
  /** His party hat (hide it, and he can wear something else). */
  readonly hat = new THREE.Group();
  /** The small screen on his chest. */
  readonly chest: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  /** 0 = he hovers and fidgets as always, 1 = he lies completely still. */
  calm = 0;
  /** How far he has breathed in (0–1). One only sees it when he's asleep. */
  breath = 0;
  private hover = this.body;
  private armL = new THREE.Group();
  private armR = new THREE.Group();
  private bones: THREE.Mesh[] = [];
  private now: KurtPose = { armL: [0.35, 0, 1], armR: [0.35, 0, 1], lean: 0, roll: 0, turn: 0, nod: 0 };
  private antennaBall: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>;
  private flame: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>;
  private thrusterLight = new THREE.PointLight('#3df5ff', 2, 5, 1.5);
  private faceCanvas = document.createElement('canvas');
  private faceCtx: CanvasRenderingContext2D;
  private faceTex: THREE.CanvasTexture;
  private faceKey = '';
  private t = Math.random() * 10;
  private blinkT = 2;
  private readonly cheeks: THREE.Mesh[] = [];
  /** They wobble when he swings his hips. */
  private jelly = 0;
  private jellyV = 0;
  private lastRoll = 0;
  private waveT = 0;
  private spinT = 0;
  private hop = 0;

  constructor() {
    const shell = new THREE.MeshPhysicalMaterial({
      color: '#f4f7ff',
      roughness: 0.28,
      metalness: 0.05,
      clearcoat: 1,
      clearcoatRoughness: 0.15,
    });
    const metal = new THREE.MeshStandardMaterial({ color: '#9aa6c0', roughness: 0.35, metalness: 0.7 });
    const dark = new THREE.MeshStandardMaterial({ color: '#0b1530', roughness: 0.2, metalness: 0.3 });

    this.root.add(this.hover);
    this.hover.position.y = 0.55;

    // ── body ──
    const body = new THREE.Mesh(new RoundedBoxGeometry(1.35, 1.05, 1.0, 5, 0.34), shell);
    body.position.y = 0.75;
    this.hover.add(body);
    // (a real body has a back side too)
    for (const side of [-1, 1]) {
      const cheek = new THREE.Mesh(new THREE.SphereGeometry(0.34, 24, 18), shell);
      cheek.position.set(side * 0.31, 0.56, -0.42);
      this.cheeks.push(cheek);
      this.hover.add(cheek);
    }
    const chest = (this.chest = new THREE.Mesh(
      new THREE.PlaneGeometry(0.8, 0.45),
      new THREE.MeshBasicMaterial({ map: chestTexture(), transparent: true, toneMapped: false }),
    ));
    chest.position.set(0, 0.78, 0.505);
    this.hover.add(chest);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 0.3, 20), metal);
    neck.position.y = 1.38;
    this.hover.add(neck);

    // ── arms ──
    for (const [arm, side] of [[this.armL, -1], [this.armR, 1]] as const) {
      arm.position.set(side * 0.74, 1.05, 0);
      const upper = new THREE.Mesh(new THREE.CapsuleGeometry(0.13, 0.5, 6, 14), metal);
      upper.position.y = -0.34;
      const hand = side < 0 ? this.handL : this.handR;
      hand.add(new THREE.Mesh(new THREE.SphereGeometry(0.2, 20, 14), shell));
      hand.position.y = -0.72;
      this.bones.push(upper);
      arm.add(upper, hand);
      arm.rotation.z = side * 0.35;
      this.hover.add(arm);
    }

    // ── head ──
    this.head.position.y = 2.25;
    this.hover.add(this.head);
    const skull = new THREE.Mesh(new RoundedBoxGeometry(2.0, 1.55, 1.35, 6, 0.45), shell);
    this.head.add(skull);
    const bezel = new THREE.Mesh(new RoundedBoxGeometry(1.66, 1.16, 0.2, 4, 0.08), dark);
    bezel.position.z = 0.6;
    this.head.add(bezel);

    this.faceCanvas.width = FACE_W;
    this.faceCanvas.height = FACE_H;
    this.faceCtx = this.faceCanvas.getContext('2d')!;
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.faceTex.anisotropy = 4;
    const face = new THREE.Mesh(
      new THREE.PlaneGeometry(1.56, 1.17),
      new THREE.MeshBasicMaterial({ map: this.faceTex, transparent: true, toneMapped: false }),
    );
    face.position.z = 0.711;
    this.head.add(face);

    for (const side of [-1, 1]) {
      const ear = new THREE.Mesh(new THREE.CylinderGeometry(0.24, 0.24, 0.22, 24), metal);
      ear.rotation.z = Math.PI / 2;
      ear.position.x = side * 1.06;
      const glow = new THREE.Mesh(
        new THREE.TorusGeometry(0.17, 0.035, 8, 24),
        new THREE.MeshBasicMaterial({ color: new THREE.Color('#3df5ff').multiplyScalar(2.5), toneMapped: false }),
      );
      glow.rotation.y = Math.PI / 2;
      glow.position.x = side * 1.18;
      this.head.add(ear, glow);
    }

    // antenna
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.045, 0.75, 10), metal);
    stick.position.set(-0.62, 1.05, 0);
    stick.rotation.z = 0.38;
    this.antennaBall = new THREE.Mesh(
      new THREE.SphereGeometry(0.15, 20, 14),
      new THREE.MeshStandardMaterial({ color: '#ff9f1c', emissive: '#ff9f1c', emissiveIntensity: 2.5 }),
    );
    this.antennaBall.position.set(-0.78, 1.42, 0);
    this.head.add(stick, this.antennaBall);

    // party hat
    const { hat } = this;
    const cone = new THREE.Mesh(
      new THREE.ConeGeometry(0.46, 1.05, 40, 1, true),
      new THREE.MeshStandardMaterial({ map: hatTexture(), roughness: 0.5, side: THREE.DoubleSide }),
    );
    const pom = new THREE.Mesh(
      new THREE.IcosahedronGeometry(0.16, 2),
      new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb000', emissiveIntensity: 0.6, roughness: 0.9 }),
    );
    pom.position.y = 0.56;
    hat.add(cone, pom);
    hat.position.set(0.32, 1.22, 0);
    hat.rotation.z = -0.22;
    this.head.add(hat);

    // hover thruster
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.22, 0.22, 24), metal);
    nozzle.position.y = 0.14;
    this.hover.add(nozzle);
    this.flame = new THREE.Mesh(
      new THREE.ConeGeometry(0.24, 0.9, 20, 1, true),
      new THREE.MeshBasicMaterial({
        color: new THREE.Color('#3df5ff').multiplyScalar(2),
        transparent: true,
        opacity: 0.75,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      }),
    );
    this.flame.rotation.x = Math.PI;
    this.flame.position.y = -0.4;
    this.hover.add(this.flame);
    this.thrusterLight.position.y = -0.3;
    this.hover.add(this.thrusterLight);

    // fill light so he reads well against the night sky
    const key = new THREE.PointLight('#ffffff', 2.5, 9, 1.2);
    key.position.set(1.5, 3.2, 3.5);
    this.root.add(key);

    this.root.visible = false;
    this.drawFace(0, false);
  }

  /** Wave with the right arm for a while. */
  wave(seconds = 2.5): void {
    this.waveT = seconds;
  }

  /** Spin around once (celebration). */
  twirl(): void {
    this.spinT = 1;
  }

  /** Little jump. */
  bounce(): void {
    this.hop = 1;
  }

  setMood(m: KurtMood, seconds = 0): void {
    this.mood = m;
    this.moodTimer = seconds;
  }

  /** Hide and reset (used when the host jumps between scenes). */
  reset(): void {
    this.root.visible = false;
    this.root.position.set(0, 0, 0);
    this.root.rotation.set(0, 0, 0);
    this.root.scale.setScalar(1);
    this.mood = 'normal';
    this.frozen = false;
    this.thrust = 1;
    this.charge = 0;
    this.waveT = this.spinT = this.hop = 0;
    if (this.pose) this.puppet(null);
  }

  /** Give him strings, or cut them (null). */
  puppet(pose: KurtPose | null): void {
    this.pose = pose;
    if (pose) return;
    this.stretch(0, 1);
    this.stretch(1, 1);
    this.hover.rotation.set(0, 0, 0);
  }
  private stretch(i: number, k: number): void {
    this.bones[i].scale.y = k;
    this.bones[i].position.y = -0.34 * k;
    (i ? this.handR : this.handL).position.y = -0.72 * k;
  }
  /** The pose of an arm that reaches for a point in the world (0 = armL, 1 = armR). */
  reachFor(side: 0 | 1, at: THREE.Vector3): [number, number, number] {
    const s = side ? 1 : -1;
    this.hover.updateWorldMatrix(true, false);
    const v = this.hover.worldToLocal(at.clone()).sub(new THREE.Vector3(s * 0.74, 1.05, 0));
    const d = Math.max(0.2, v.length());
    v.divideScalar(d);
    return [Math.asin(clamp(v.x * s, -1, 1)), Math.atan2(v.z, -v.y), d / 0.72];
  }
  /** Nothing moves any more (only the face does). */
  frozen = false;
  /** How big the flame under him is (1 = as usual). */
  thrust = 1;
  /** The ball on his antenna, in the world. */
  antenna(out: THREE.Vector3): THREE.Vector3 {
    return this.antennaBall.getWorldPosition(out);
  }
  /** Let the antenna shine (0 = as usual). */
  charge = 0;

  update(dt: number, mouth: number, speaking: boolean): void {
    this.t += dt;
    const t = this.t;
    if (this.frozen) return this.drawFace(0, false);
    if (this.moodTimer > 0) {
      this.moodTimer -= dt;
      if (this.moodTimer <= 0) this.mood = 'normal';
    }

    // hovering
    let hopY = 0;
    if (this.hop > 0) {
      this.hop = Math.max(0, this.hop - dt * 1.6);
      hopY = Math.sin((1 - this.hop) * Math.PI) * 0.9;
    }
    const live = 1 - this.calm;
    const asleep = this.mood === 'sleep' || this.mood === 'peek';
    this.breath = 0.5 - 0.5 * Math.cos(t * 1.55);
    this.hover.position.y = 0.55 + Math.sin(t * 2.1) * 0.12 * live + hopY;
    this.hover.rotation.z = Math.sin(t * 1.3) * 0.04 * live;
    this.hover.rotation.x = Math.sin(t * 1.7) * 0.03 * live;
    if (this.spinT > 0) {
      this.spinT = Math.max(0, this.spinT - dt * 0.9);
      const e = 1 - this.spinT;
      this.hover.rotation.y = (e < 0.5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2) * Math.PI * 2;
    } else this.hover.rotation.y = 0;

    // talking head
    this.head.rotation.x = -mouth * 0.12 + Math.sin(t * 0.8) * 0.03 * live - (asleep ? this.breath * 0.05 : 0);
    this.head.rotation.z = speaking && !asleep ? Math.sin(t * 5.3) * 0.05 : Math.sin(t * 0.6) * 0.03 * live;
    this.head.rotation.y = this.eyeLook.x * 0.25;
    this.antennaBall.material.emissiveIntensity = (asleep ? 0.3 + this.breath * 2.4 : 2 + Math.sin(t * 6) * 0.8) + mouth * 3 + this.charge * 12;

    // arms
    const p = this.pose;
    if (p) {
      const k = 1 - Math.exp(-dt * this.poseSpeed);
      const n = this.now;
      for (let i = 0; i < 3; i++) {
        n.armL[i] += (p.armL[i] - n.armL[i]) * k;
        n.armR[i] += (p.armR[i] - n.armR[i]) * k;
      }
      n.lean += (p.lean - n.lean) * k;
      n.roll += (p.roll - n.roll) * k;
      n.turn += (p.turn - n.turn) * k;
      n.nod += (p.nod - n.nod) * k;
      this.armL.rotation.set(-n.armL[1], 0, -n.armL[0]);
      this.armR.rotation.set(-n.armR[1], 0, n.armR[0]);
      this.stretch(0, n.armL[2]);
      this.stretch(1, n.armR[2]);
      this.hover.rotation.x += n.lean;
      this.hover.rotation.z += n.roll;
      this.hover.rotation.y += n.turn;
      this.head.rotation.x += n.nod;
    } else if (this.waveT > 0) {
      this.waveT -= dt;
      this.armR.rotation.z = THREE.MathUtils.lerp(this.armR.rotation.z, 2.6, 1 - Math.exp(-dt * 10));
      this.armR.rotation.x = Math.sin(t * 9) * 0.45;
    } else {
      this.armR.rotation.z = THREE.MathUtils.lerp(this.armR.rotation.z, 0.35 + Math.sin(t * 1.9) * 0.08 + mouth * 0.3, 1 - Math.exp(-dt * 6));
      this.armR.rotation.x = THREE.MathUtils.lerp(this.armR.rotation.x, 0, 1 - Math.exp(-dt * 6));
    }
    const cheer = this.mood === 'happy' || this.mood === 'wow';
    if (!p) this.armL.rotation.x = THREE.MathUtils.lerp(this.armL.rotation.x, 0, 1 - Math.exp(-dt * 6));
    if (!p) this.armL.rotation.z = THREE.MathUtils.lerp(
      this.armL.rotation.z,
      cheer ? -2.5 + Math.sin(t * 8) * 0.25 : -0.35 - Math.sin(t * 1.7) * 0.08 - mouth * 0.25,
      1 - Math.exp(-dt * 6),
    );

    const roll = this.hover.rotation.z;
    this.jellyV += (roll - this.lastRoll) * 26 - (this.jelly * 330 + this.jellyV * 8) * dt;
    this.jelly = THREE.MathUtils.clamp(this.jelly + this.jellyV * dt, -1, 1);
    this.lastRoll = roll;
    this.cheeks.forEach((c, i) => {
      const k = (i ? 1 : -1) * this.jelly;
      c.scale.set(1 - k * 0.12, 1 + k * 0.22, 1 + k * 0.16);
      c.position.y = 0.56 + k * 0.1;
    });

    // the flame breathes. (Never anything new every frame: his light falls on all that's around him.)
    const f = 1 + Math.sin(t * 9.1) * 0.07 + Math.sin(t * 14.3 + 1) * 0.05;
    this.flame.scale.set(0.7 + 0.3 * this.thrust, f * this.thrust, 0.7 + 0.3 * this.thrust);
    this.flame.position.y = 0.05 - 0.45 * f * this.thrust;
    this.flame.material.opacity = 0.7 + Math.sin(t * 11.7 + 2) * 0.08;
    this.thrusterLight.intensity = 2 + Math.sin(t * 5.3) * 0.12;

    // face
    this.blinkT -= dt;
    const blink = this.blinkT < 0.12;
    if (this.blinkT < 0) this.blinkT = 2 + Math.random() * 3;
    this.drawFace(mouth, blink);
  }

  private shown: HTMLCanvasElement | null = null;
  /** The photograph, and below it a little wave: that's his voice. */
  private drawPicture(pic: HTMLCanvasElement, mouth: number): void {
    const beat = Math.round(mouth * 10);
    const key = `pic|${beat}|${beat ? Math.floor(this.t * 14) : 0}`;
    if (key === this.faceKey && this.shown === pic) return;
    this.faceKey = key;
    this.shown = pic;
    const c = this.faceCtx;
    c.clearRect(0, 0, FACE_W, FACE_H);
    c.save();
    roundRect(c, 6, 6, FACE_W - 12, FACE_H - 12, 70);
    c.clip();
    const k = Math.max(FACE_W / pic.width, FACE_H / pic.height);
    c.imageSmoothingQuality = 'high';
    c.drawImage(pic, (FACE_W - pic.width * k) / 2, (FACE_H - pic.height * k) / 2, pic.width * k, pic.height * k);
    if (beat) {
      c.strokeStyle = '#5ff8ff';
      c.shadowColor = '#3df5ff';
      c.shadowBlur = 16;
      c.lineWidth = 7;
      c.lineCap = 'round';
      for (let i = 0; i < 17; i++) {
        const x = 128 + i * 16;
        const h = 4 + mouth * 40 * Math.abs(Math.sin(i * 1.7 + this.t * 21)) * Math.sin(((i + 0.5) / 17) * Math.PI);
        c.beginPath();
        c.moveTo(x, FACE_H - 52 - h);
        c.lineTo(x, FACE_H - 52 + h);
        c.stroke();
      }
    }
    c.restore();
    this.faceTex.needsUpdate = true;
  }

  private drawFace(mouth: number, blink: boolean): void {
    if (Kurt3D.picture) return this.drawPicture(Kurt3D.picture, mouth);
    const m = Math.round(clamp(mouth) * 12) / 12;
    const ex = Math.round(this.eyeLook.x * 8);
    const ey = Math.round(this.eyeLook.y * 6);
    const spin = this.mood === 'hang' ? Math.floor(this.t * 9) % 9 : 0;
    const sleeps = this.mood === 'sleep' || this.mood === 'peek';
    const air = sleeps ? Math.round(this.breath * 12) / 12 : 0;
    const key = `${m}|${blink}|${this.mood}|${ex}|${ey}|${spin}|${air}`;
    if (key === this.faceKey) return;
    this.faceKey = key;
    const c = this.faceCtx;
    c.clearRect(0, 0, FACE_W, FACE_H);
    c.fillStyle = '#081026';
    roundRect(c, 6, 6, FACE_W - 12, FACE_H - 12, 70);
    c.fill();
    // scanlines
    c.fillStyle = 'rgba(61,245,255,0.05)';
    for (let y = 12; y < FACE_H; y += 8) c.fillRect(20, y, FACE_W - 40, 3);

    c.save();
    c.translate(ex * 3, ey * 3);
    c.fillStyle = c.strokeStyle = '#5ff8ff';
    c.shadowColor = '#3df5ff';
    c.shadowBlur = 28;
    c.lineCap = 'round';
    c.lineWidth = 22;
    const L = 168;
    const R = 344;
    const EY = 160;
    if (this.mood === 'hang') {
      // "please wait"
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        c.globalAlpha = 0.12 + 0.88 * (((i - spin + 9) % 9) / 8);
        c.beginPath();
        c.arc(256 + Math.sin(a) * 88, 190 - Math.cos(a) * 88, 19, 0, Math.PI * 2);
        c.fill();
      }
      c.restore();
      this.faceTex.needsUpdate = true;
      return;
    }
    if (sleeps) {
      for (const x of [L, R]) {
        c.beginPath();
        if (x === R && this.mood === 'peek') {
          // the lid is heavy
          c.ellipse(x, EY + 6, 36, 36, 0, 0, Math.PI);
          c.fill();
          c.beginPath();
          c.moveTo(x - 46, EY + 2);
          c.lineTo(x + 46, EY - 4);
        } else c.arc(x, EY - 20, 46, Math.PI * 0.14, Math.PI * 0.86);
        c.stroke();
      }
    } else if (blink) {
      for (const x of [L, R]) {
        c.beginPath();
        c.moveTo(x - 38, EY);
        c.lineTo(x + 38, EY);
        c.stroke();
      }
    } else if (this.mood === 'happy') {
      for (const x of [L, R]) {
        c.beginPath();
        c.arc(x, EY + 22, 42, Math.PI * 1.1, Math.PI * 1.9);
        c.stroke();
      }
    } else if (this.mood === 'sad') {
      for (const x of [L, R]) {
        c.beginPath();
        c.arc(x, EY - 18, 40, Math.PI * 0.15, Math.PI * 0.85);
        c.stroke();
      }
    } else {
      const big = this.mood === 'wow' ? 1.3 : 1;
      for (const x of [L, R]) {
        c.beginPath();
        c.ellipse(x, EY, 38 * big, 50 * big, 0, 0, Math.PI * 2);
        c.fill();
      }
      c.shadowBlur = 0;
      c.fillStyle = '#ffffff';
      for (const x of [L, R]) {
        c.beginPath();
        c.arc(x + 12, EY - 18, 11, 0, Math.PI * 2);
        c.fill();
      }
      c.fillStyle = '#5ff8ff';
      c.shadowBlur = 28;
      if (this.mood === 'brave') {
        // cut off by two fierce eyebrows
        c.shadowBlur = 0;
        c.fillStyle = '#081026';
        for (const [x, s] of [[L, 1], [R, -1]]) {
          c.beginPath();
          c.moveTo(x - 60 * s, EY - 62);
          c.lineTo(x + 66 * s, EY - 6);
          c.lineTo(x + 66 * s, EY - 90);
          c.lineTo(x - 60 * s, EY - 90);
          c.fill();
        }
        c.fillStyle = '#5ff8ff';
        c.shadowBlur = 28;
        for (const [x, s] of [[L, 1], [R, -1]]) {
          c.beginPath();
          c.moveTo(x - 56 * s, EY - 62);
          c.lineTo(x + 54 * s, EY - 14);
          c.stroke();
        }
      }
    }

    // mouth
    const MY = 292;
    if (m > 0.04) {
      c.beginPath();
      c.ellipse(256, MY, 62 - m * 14, 8 + m * 50, 0, 0, Math.PI * 2);
      c.fill();
    } else if (sleeps) {
      // it opens a little when he breathes in
      c.lineWidth = 16;
      c.beginPath();
      c.ellipse(256, MY - 6, 17 + air * 9, 6 + air * 20, 0, 0, Math.PI * 2);
      c.stroke();
    } else if (this.mood === 'sad') {
      c.beginPath();
      c.arc(256, MY + 50, 64, Math.PI * 1.2, Math.PI * 1.8);
      c.stroke();
    } else if (this.mood === 'brave') {
      c.beginPath();
      c.moveTo(196, MY + 6);
      c.quadraticCurveTo(262, MY + 34, 322, MY - 10);
      c.stroke();
    } else if (this.mood === 'wow') {
      c.beginPath();
      c.ellipse(256, MY, 30, 38, 0, 0, Math.PI * 2);
      c.fill();
    } else {
      c.beginPath();
      c.arc(256, MY - 50, 74, Math.PI * 0.22, Math.PI * 0.78);
      c.stroke();
    }
    c.restore();
    this.faceTex.needsUpdate = true;
  }
}

function roundRect(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number): void {
  c.beginPath();
  c.roundRect(x, y, w, h, r);
}

function hatTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 256, 0);
  grad.addColorStop(0, '#ff3b6b');
  grad.addColorStop(1, '#ff7a3b');
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = '#ffd23f';
  for (let i = -4; i < 8; i++) {
    g.save();
    g.translate(i * 48, 0);
    g.rotate(0.5);
    g.fillRect(0, -40, 16, 400);
    g.restore();
  }
  g.fillStyle = '#ffffff';
  for (let i = 0; i < 26; i++) {
    g.beginPath();
    g.arc(Math.random() * 256, Math.random() * 256, 5, 0, Math.PI * 2);
    g.fill();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

function chestTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 144;
  const g = c.getContext('2d')!;
  g.fillStyle = '#0b1530';
  g.beginPath();
  g.roundRect(4, 4, 248, 136, 40);
  g.fill();
  g.font = `700 96px ${FONT_FUN}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#ff4d8d';
  g.shadowColor = '#ff4d8d';
  g.shadowBlur = 20;
  g.fillText('AI', 128, 78);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}
