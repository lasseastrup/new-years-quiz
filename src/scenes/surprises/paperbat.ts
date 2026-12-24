import * as THREE from 'three';
import { clamp, lerp } from '../../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A grey slide that has learnt to fly: a sheet of paper that beats its wings,
//  sits on things, and bends over them. Its face is letters in Arial, like all
//  of the family (see games/boss/face.ts).
// ─────────────────────────────────────────────────────────────────────────────

const W = 3.4;
const H = 1.92;
const NX = 24;
const NY = 10;
const ARIAL = 'Arial, "Liberation Sans", Helvetica, sans-serif';

export type BatEyes = '•' | '–' | 'O' | '^' | 'ò' | '';

export class PaperBat {
  readonly root = new THREE.Group();
  readonly sheet: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  /** How fast and how much its wings beat. */
  beat = 9;
  span = 1;
  /** How far it has bent forward over what it's sitting on (radians, from its lower edge). */
  bend = 0;
  /** Swallowing: a bulge that travels up through the paper, 0–1 (< 0 = none). */
  gulp = -1;
  /** Where it's looking, −1 … 1. */
  gaze = 0;
  private eyes: BatEyes = '•';
  private phase = Math.random() * 6;
  private readonly canvas = document.createElement('canvas');
  private readonly tex: THREE.CanvasTexture;
  private readonly rest: Float32Array;
  private drawn = '';

  constructor(
    /** What's written on it. */
    private readonly title = 'Dagsorden',
    private readonly lines = ['Velkommen', 'Punkt 1', 'Punkt 2', 'Punkt 3', 'Eventuelt'],
  ) {
    this.canvas.width = 680;
    this.canvas.height = 384;
    this.tex = new THREE.CanvasTexture(this.canvas);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 4;
    const geo = new THREE.PlaneGeometry(W, H, NX, NY);
    this.rest = Float32Array.from(geo.attributes.position.array);
    const mat = new THREE.MeshStandardMaterial({
      map: this.tex, roughness: 0.85, side: THREE.DoubleSide,
      // a little light of its own: it's grey, and it's night
      emissive: '#ffffff', emissiveMap: this.tex, emissiveIntensity: 0.16,
    });
    this.sheet = new THREE.Mesh(geo, mat);
    this.sheet.frustumCulled = false;
    this.root.add(this.sheet);
    // two hooks to sit with
    const claw = new THREE.TorusGeometry(0.13, 0.035, 6, 14, Math.PI * 1.25);
    const ink = new THREE.MeshStandardMaterial({ color: '#3a3a40', roughness: 0.5 });
    for (const x of [-0.5, 0.5]) {
      const c = new THREE.Mesh(claw, ink);
      c.position.set(x, -H / 2 - 0.05, 0.05);
      c.rotation.set(0, Math.PI / 2, -0.6);
      this.root.add(c);
    }
    this.draw();
  }

  look(eyes: BatEyes): void {
    this.eyes = eyes;
  }

  /** Fly: `v` = which way, `bank` = how much it leans (radians). `k` = how much of it is flying (0 = upright, facing `face`). */
  aim(v: THREE.Vector3, bank: number, k: number, face: THREE.Vector3): void {
    const f = v.clone().normalize();
    const right = f.clone().cross(new THREE.Vector3(0, 1, 0)).normalize();
    const up = right.clone().cross(f);
    const m = new THREE.Matrix4().makeBasis(right, f, up);
    const fly = new THREE.Quaternion().setFromRotationMatrix(m);
    fly.premultiply(new THREE.Quaternion().setFromAxisAngle(f, bank));
    const z = face.clone().setY(face.y * 0.3).normalize();
    const x = new THREE.Vector3(0, 1, 0).cross(z).normalize();
    const y = z.clone().cross(x);
    const sit = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(x, y, z));
    this.root.quaternion.copy(sit).slerp(fly, k);
  }

  update(dt: number): void {
    this.phase += dt * this.beat;
    const p = this.sheet.geometry.attributes.position as THREE.BufferAttribute;
    const out = p.array as Float32Array;
    // it bends over its lower edge, and the rest hangs down: walk up through the rows
    const rows: [y: number, z: number, turn: number][] = [];
    let y0 = 0;
    let z0 = 0;
    for (let j = 0; j <= NY; j++) {
      const h = j / NY;
      const t = this.bend * THREE.MathUtils.smoothstep(h, 0, 0.42);
      rows.push([y0, z0, t]);
      const mid = this.bend * THREE.MathUtils.smoothstep(h + 0.5 / NY, 0, 0.42);
      y0 += (Math.cos(mid) * H) / NY;
      z0 += (Math.sin(mid) * H) / NY;
    }
    for (let i = 0; i < p.count; i++) {
      const x = this.rest[i * 3];
      const h = this.rest[i * 3 + 1] + H / 2;
      const r = Math.abs(x) / (W / 2);
      // the tips are a little late, so it's soft
      const a = Math.sin(this.phase - r * 1.15) * 0.95 * this.span * (0.35 + 0.65 * r);
      const wx = Math.sign(x) * Math.abs(x) * Math.cos(a);
      let wz = Math.abs(x) * Math.sin(a);
      if (this.gulp >= 0) wz += 0.2 * Math.exp(-(((h / H - this.gulp * 1.3) * 6) ** 2)) * (1 - r * r);
      const [y, z, t] = rows[Math.round((h / H) * NY)];
      out[i * 3] = wx;
      out[i * 3 + 1] = y - H / 2 - wz * Math.sin(t);
      out[i * 3 + 2] = z + wz * Math.cos(t);
    }
    p.needsUpdate = true;
    this.sheet.geometry.computeVertexNormals();
    this.draw();
  }

  private draw(): void {
    const gaze = Math.round(this.gaze * 12);
    const key = this.eyes + gaze;
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.canvas.getContext('2d')!;
    g.fillStyle = '#c9c9c9';
    g.fillRect(0, 0, 680, 384);
    g.strokeStyle = '#8f8f8f';
    g.lineWidth = 6;
    g.strokeRect(3, 3, 674, 378);
    g.fillStyle = '#2b2b2d';
    g.textBaseline = 'middle';
    g.textAlign = 'left';
    g.globalAlpha = this.eyes ? 0.32 : 1;
    g.font = `700 46px ${ARIAL}`;
    g.fillText(this.title, 44, 58);
    g.font = `400 34px ${ARIAL}`;
    this.lines.forEach((l, i) => g.fillText(`•  ${l}`, 52, 130 + i * 50));
    g.globalAlpha = 1;
    if (this.eyes) {
      g.textAlign = 'center';
      const big = this.eyes === '•' ? 330 : 250;
      g.font = `700 ${big}px ${ARIAL}`;
      const m = g.measureText(this.eyes);
      const dy = (m.actualBoundingBoxAscent - m.actualBoundingBoxDescent) / 2;
      const right = this.eyes === 'ò' ? 'ó' : this.eyes;
      g.fillStyle = this.eyes === 'ò' ? '#c41230' : '#141416';
      g.fillText(this.eyes, 215 + gaze * 5, 185 + dy);
      g.fillText(right, 465 + gaze * 5, 185 + dy);
    }
    this.tex.needsUpdate = true;
  }

  /** The colour it has eaten: 0 = grey as ever. */
  tint(c: THREE.Color, k: number): void {
    this.sheet.material.color.setRGB(lerp(1, c.r * 1.5 + 0.1, k), lerp(1, c.g * 1.5 + 0.1, k), lerp(1, c.b * 1.5 + 0.1, k));
    this.sheet.material.emissive.copy(this.sheet.material.color);
    this.sheet.material.emissiveIntensity = 0.16 + 0.5 * clamp(k);
  }
}
