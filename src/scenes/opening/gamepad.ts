import * as THREE from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, type TeamId } from '../../config.ts';
import { BTN_COLORS, type Btn, type PadKind, type PadLike } from '../../engine/input.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp, ease } from '../../engine/util.ts';
import { canvasTex } from '../../games/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A big controller that floats in the air, and does what the real one in
//  somebody's hands does: the sticks lean, the buttons go down, and the whole
//  thing tips over the way one pushes. So everybody can see at once which of
//  them is theirs.
//
//  Its own space: about 3.8 wide, the front looks towards +z.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
const SHELLS = ['#f4f1ff', '#3a3568', '#ff6fa8', '#8fe05a'];
const FRONT = 0.34;

type Draw = (s: THREE.Shape) => void;
const outline: Draw = (s) => {
  s.moveTo(-0.95, 0.66);
  s.lineTo(0.95, 0.66);
  s.bezierCurveTo(1.4, 0.76, 1.62, 0.38, 1.74, -0.25);
  s.bezierCurveTo(1.9, -1.02, 1.66, -1.36, 1.34, -1.22);
  s.bezierCurveTo(1.02, -1.06, 0.98, -0.56, 0.62, -0.52);
  s.lineTo(-0.62, -0.52);
  s.bezierCurveTo(-0.98, -0.56, -1.02, -1.06, -1.34, -1.22);
  s.bezierCurveTo(-1.66, -1.36, -1.9, -1.02, -1.74, -0.25);
  s.bezierCurveTo(-1.62, 0.38, -1.4, 0.76, -0.95, 0.66);
};
const rounded = (w: number, h: number, r: number): Draw => (s) => {
  const [x, y] = [w / 2, h / 2];
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -HALF, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, HALF, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, HALF, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
};
/** Thick, and soft all round the edge. */
function slab(draw: Draw, depth: number, soft: number, seg = 6): THREE.BufferGeometry {
  const s = new THREE.Shape();
  draw(s);
  const raw = new THREE.ExtrudeGeometry(s, { depth: depth - soft * 2, bevelEnabled: soft > 0, bevelSize: soft * 0.8, bevelThickness: soft, bevelOffset: -soft * 0.2, bevelSegments: seg, curveSegments: 18 });
  raw.translate(0, 0, -(depth - soft * 2) / 2);
  const g = toCreasedNormals(raw, 0.9);
  raw.dispose();
  return g;
}

/** A letter to put on a button. */
const letters = new Map<string, THREE.CanvasTexture>();
function letter(char: string): THREE.CanvasTexture {
  let t = letters.get(char);
  if (!t) {
    t = canvasTex(96, 96, (g) => {
      g.clearRect(0, 0, 96, 96);
      g.fillStyle = '#ffffff';
      g.font = `700 70px ${FONT_FUN}, sans-serif`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText(char, 48, 52);
    });
    letters.set(char, t);
  }
  return t;
}
/** Kurt's own button in the middle: he's pleased when somebody is ready. */
let faces: THREE.CanvasTexture[] | null = null;
const face = (): THREE.CanvasTexture[] =>
  (faces ??= [false, true].map((glad) => canvasTex(128, 96, (g, w, h) => {
    g.fillStyle = '#071018';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = g.fillStyle = '#5cf2ff';
    g.lineWidth = 8;
    g.lineCap = 'round';
    for (const x of [40, 88]) {
      g.beginPath();
      if (glad) {
        g.arc(x, 44, 12, Math.PI * 1.08, Math.PI * 1.92);
        g.stroke();
      } else {
        g.ellipse(x, 38, 9, 12, 0, 0, 7);
        g.fill();
      }
    }
    g.beginPath();
    g.arc(64, glad ? 56 : 58, glad ? 16 : 11, 0.35, Math.PI - 0.35);
    g.stroke();
  })));

/** Bottom, right, left, top – as they sit on each kind of controller, and what the game calls them. */
const FACE_BTNS: Record<'standard' | 'nintendo', readonly Btn[]> = { standard: ['A', 'B', 'X', 'Y'], nintendo: ['B', 'A', 'Y', 'X'] };
const SIGNS: Partial<Record<Btn, string>> = { A: '✕', B: '○', X: '□', Y: '△' };
const SPOTS = [[1.0, -0.12], [1.27, 0.15], [0.73, 0.15], [1.0, 0.42]] as const;

export type PadShape = PadKind;

export class Gamepad {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly sticks: { o: THREE.Object3D; k: number }[] = [];
  private readonly buttons: { o: THREE.Object3D; i: number[]; v: number; z: number }[] = [];
  private readonly mats: THREE.Material[] = [];
  private readonly geos: THREE.BufferGeometry[] = [];
  private readonly led: THREE.MeshBasicMaterial;
  private eyes: THREE.MeshBasicMaterial | null = null;
  /** The glow round the button everybody is asked to press. */
  private halo: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial> | null = null;
  private readonly tick: THREE.Mesh;
  team: TeamId | null = null;
  ready = false;
  gone = false;
  /** Where it's going to float. */
  readonly to = new THREE.Vector2(0, 6);
  private readonly at = new THREE.Vector2(0, 17);
  private readonly v = new THREE.Vector2();
  private roll = 0;
  private rollV = 0;
  private hop = 0;
  /** Smaller while it belongs to nobody. */
  private grown = 0.72;
  private tickK = 0;
  private t: number;
  private readonly want = new THREE.Color('#8d86c9');

  constructor(
    readonly pad: number,
    readonly kind: PadShape,
    n: number,
    private readonly size = 1.12,
  ) {
    this.t = n * 1.7;
    const color = SHELLS[n % SHELLS.length];
    const dark = color === '#3a3568';
    const shell = this.keep(new THREE.MeshPhysicalMaterial({ color, roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.2 }));
    const rubber = this.keep(new THREE.MeshStandardMaterial({ color: dark ? '#d9d3f2' : '#332f52', roughness: 0.62 }));
    const well = this.keep(new THREE.MeshStandardMaterial({ color: dark ? '#231f45' : '#b9b1da', roughness: 0.5 }));
    this.led = this.keep(new THREE.MeshBasicMaterial({ color: '#8d86c9' }));
    if (kind === 'phone') this.phone(rubber);
    else if (kind === 'keyboard') this.keyboard(shell, rubber);
    else this.pad3(shell, rubber, well);

    this.tick = this.mesh(slab((s) => {
      s.moveTo(-0.62, 0.02);
      s.lineTo(-0.32, 0.32);
      s.lineTo(-0.1, 0.08);
      s.lineTo(0.5, 0.7);
      s.lineTo(0.8, 0.4);
      s.lineTo(-0.1, -0.52);
      s.closePath();
    }, 0.3, 0.07, 3), this.keep(new THREE.MeshStandardMaterial({ color: '#38d667', emissive: '#1fae4a', emissiveIntensity: 0.55, roughness: 0.35 })), 1.5, 1.0, 0.5);
    this.tick.scale.setScalar(0.001);
    this.root.add(this.body);
    this.root.visible = false;
  }

  private keep<T extends THREE.Material>(m: T): T {
    this.mats.push(m);
    return m;
  }
  private mesh(g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number, to: THREE.Object3D = this.body): THREE.Mesh {
    this.geos.push(g);
    const o = new THREE.Mesh(g, m);
    o.position.set(x, y, z);
    to.add(o);
    return o;
  }

  private stick(x: number, y: number, k: number, r: number, rubber: THREE.Material, well: THREE.Material): void {
    this.mesh(new THREE.CylinderGeometry(r * 1.5, r * 1.5, 0.06, 32).rotateX(HALF), well, x, y, FRONT);
    this.mesh(new THREE.TorusGeometry(r * 1.5, 0.035, 8, 36), rubber, x, y, FRONT + 0.03);
    const o = new THREE.Group();
    o.position.set(x, y, FRONT);
    this.mesh(new THREE.CylinderGeometry(r * 0.5, r * 0.62, 0.26, 18).rotateX(HALF), rubber, 0, 0, 0.13, o);
    this.mesh(new THREE.CylinderGeometry(r, r * 0.86, 0.1, 28).rotateX(HALF), rubber, 0, 0, 0.27, o);
    this.mesh(new THREE.TorusGeometry(r * 0.9, 0.045, 10, 30), rubber, 0, 0, 0.32, o);
    this.body.add(o);
    this.sticks.push({ o, k });
  }

  private button(btn: Btn, sign: string, index: number, x: number, y: number, r: number): void {
    const c = BTN_COLORS[btn] ?? '#ffffff';
    const m = this.keep(new THREE.MeshPhysicalMaterial({ color: c, emissive: c, emissiveIntensity: btn === 'A' ? 0.5 : 0.18, roughness: 0.25, clearcoat: 1 }));
    const o = new THREE.Group();
    o.position.set(x, y, FRONT);
    this.mesh(new THREE.CylinderGeometry(r, r, 0.16, 26).rotateX(HALF), m, 0, 0, 0.05, o);
    const cap = this.mesh(new THREE.SphereGeometry(r, 26, 10, 0, Math.PI * 2, 0, HALF).rotateX(HALF), m, 0, 0, 0.13, o);
    cap.scale.z = 0.34;
    if (sign) {
      const t = this.mesh(new THREE.PlaneGeometry(r * 1.7, r * 1.7), this.keep(new THREE.MeshBasicMaterial({ map: letter(sign), transparent: true, depthWrite: false })), 0, 0, 0.14 + r * 0.36, o);
      t.renderOrder = 2;
      t.userData.noShadow = true;
    }
    this.body.add(o);
    this.buttons.push({ o, i: [index], v: 0, z: FRONT });
    if (btn === 'A') {
      const h = (this.halo = new THREE.Mesh(new THREE.RingGeometry(r * 1.12, r * 1.5, 40), this.keep(new THREE.MeshBasicMaterial({ color: new THREE.Color(c).multiplyScalar(1.6), transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }))));
      this.geos.push(h.geometry);
      h.position.set(x, y, FRONT + 0.05);
      h.userData.noShadow = true;
      this.body.add(h);
    }
  }

  private pad3(shell: THREE.Material, rubber: THREE.Material, well: THREE.Material): void {
    this.mesh(slab(outline, 0.66, 0.24, 8), shell, 0, 0, 0);
    // (thick where one holds it)
    for (const s of [-1, 1]) {
      const grip = this.mesh(new THREE.SphereGeometry(0.5, 28, 20), shell, s * 1.43, -0.68, -0.1);
      grip.scale.set(0.74, 1.12, 0.88);
      grip.rotation.z = s * 0.2;
    }
    this.stick(-1.0, 0.16, 0, 0.235, rubber, well);
    this.stick(0.46, -0.2, 1, 0.235, rubber, well);
    // the cross
    const cross = this.mesh(slab((s) => {
      const [a, b] = [0.095, 0.28];
      s.moveTo(-a, -b);
      for (const [x, y] of [[a, -b], [a, -a], [b, -a], [b, a], [a, a], [a, b], [-a, b], [-a, a], [-b, a], [-b, -a], [-a, -a]]) s.lineTo(x, y);
      s.closePath();
    }, 0.16, 0.03, 3), rubber, -0.46, -0.2, FRONT + 0.05);
    this.buttons.push({ o: cross, i: [12, 13, 14, 15], v: 0, z: FRONT + 0.05 });
    const names = FACE_BTNS[this.kind === 'nintendo' ? 'nintendo' : 'standard'];
    SPOTS.forEach(([x, y], i) => this.button(names[i], this.kind === 'playstation' ? SIGNS[names[i]]! : names[i], i, x, y, 0.135));
    for (const [i, j, x] of [[4, 6, -1.12], [5, 7, 1.12]] as const) {
      const b = this.mesh(slab(rounded(0.72, 0.26, 0.11), 0.4, 0.08, 4), rubber, x, 0.76, -0.04);
      b.rotation.z = -Math.sign(x) * 0.07;
      this.buttons.push({ o: b, i: [i, j], v: 0, z: -0.04 });
    }
    // a light in the team's colour, and somebody who keeps an eye on things
    this.mesh(slab(rounded(0.86, 0.09, 0.044), 0.1, 0.02, 2), this.led, 0, 0.5, FRONT + 0.01);
    this.home(0, 0.2, 0.2);
  }

  private home(x: number, y: number, r: number): void {
    const m = (this.eyes = this.keep(new THREE.MeshBasicMaterial({ map: face()[0] })));
    this.mesh(slab(rounded(r * 2.3, r * 1.8, r * 0.5), 0.08, 0.02, 2), this.keep(new THREE.MeshStandardMaterial({ color: '#e9e4ff', roughness: 0.4 })), x, y, FRONT + 0.01);
    this.mesh(new THREE.PlaneGeometry(r * 1.9, r * 1.42), m, x, y, FRONT + 0.056);
  }

  private phone(rubber: THREE.Material): void {
    this.mesh(slab(rounded(3.0, 1.56, 0.26), 0.3, 0.1), this.keep(new THREE.MeshPhysicalMaterial({ color: '#2a2740', roughness: 0.3, clearcoat: 1 })), 0, 0, 0.1);
    this.mesh(slab(rounded(2.7, 1.3, 0.16), 0.06, 0.01, 1), this.keep(new THREE.MeshStandardMaterial({ color: '#2f63c9', emissive: '#2f7be0', emissiveIntensity: 0.35, roughness: 0.2 })), 0, 0, 0.25);
    this.stick(-0.76, 0, 0, 0.26, rubber, rubber);
    this.button('A', 'A', 0, 0.92, -0.18, 0.2);
    this.button('B', 'B', 1, 0.5, 0.2, 0.16);
    this.mesh(slab(rounded(0.7, 0.08, 0.036), 0.08, 0.02, 2), this.led, 0, 0.62, 0.27);
    this.home(0, -0.02, 0.17);
  }

  private keyboard(shell: THREE.Material, rubber: THREE.Material): void {
    this.mesh(slab(rounded(3.7, 1.72, 0.2), 0.4, 0.12), shell, 0, 0, 0);
    const key = slab(rounded(0.38, 0.38, 0.08), 0.22, 0.05, 3);
    const gold = this.keep(new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb020', emissiveIntensity: 0.3, roughness: 0.4 }));
    for (let r = 0; r < 3; r++) for (let c = 0; c < 7; c++) this.mesh(key, (r + c) % 5 === 0 ? gold : rubber, (c - 3) * 0.47, (1 - r) * 0.47 - 0.05, 0.24);
    this.mesh(slab(rounded(0.9, 0.07, 0.03), 0.08, 0.02, 2), this.led, 0, 0.76, 0.2);
  }

  jump(): void {
    this.hop = 1;
    this.rollV += (Math.random() - 0.5) * 5;
  }
  /** No, there's no room for it there. */
  refuse(dir: number): void {
    this.v.x += dir * 14;
    this.rollV -= dir * 5;
  }

  update(dt: number, gp: PadLike | undefined): void {
    this.t += dt;
    const h = Math.min(dt, 1 / 30);
    const high = this.gone ? 17 : this.to.y;
    this.v.x += ((this.to.x - this.at.x) * 60 - this.v.x * 9) * h;
    this.v.y += ((high - this.at.y) * 50 - this.v.y * 10) * h;
    this.at.addScaledVector(this.v, h);
    this.rollV += (-this.roll * 46 - this.rollV * 4 - this.v.x * 0.5) * h;
    this.roll += this.rollV * h;
    this.hop = Math.max(0, this.hop - dt * 2.4);
    const ax = gp?.axes ?? [];
    const bob = Math.sin(this.t * 1.15) * 0.09;
    this.root.visible = this.at.y < 16;
    this.root.position.set(this.at.x, this.at.y + bob + Math.sin(this.hop * Math.PI) * 0.7, 2.6);
    // it leans the way somebody pushes (either of the sticks)
    const push = (i: number) => clamp((ax[i] ?? 0) + (ax[i + 2] ?? 0), -1, 1);
    const k = 1 - Math.exp(-dt * 16);
    this.grown += ((this.team ? 1 : 0.72) - this.grown) * (1 - Math.exp(-dt * 7));
    this.body.scale.setScalar(this.size * this.grown);
    const b = this.body.rotation;
    b.x += (-0.16 + Math.sin(this.t * 0.9) * 0.05 + push(1) * 0.42 - b.x) * k;
    b.y += (Math.sin(this.t * 0.7 + 1) * 0.16 + push(0) * 0.6 - b.y) * k;
    b.z = this.roll + Math.sin(this.hop * Math.PI * 2) * 0.14;
    for (const s of this.sticks) {
      const [x, y] = [ax[s.k * 2] ?? 0, ax[s.k * 2 + 1] ?? 0];
      s.o.rotation.set(y * 0.5, x * 0.5, 0);
    }
    for (const x of this.buttons) {
      const on = x.i.some((i) => gp?.buttons[i]?.pressed);
      x.v += ((on ? 1 : 0) - x.v) * Math.min(1, dt * 30);
      x.o.position.z = x.z - x.v * 0.07;
      x.o.scale.setScalar(1 + x.v * 0.14);
    }
    // the A is what it's all about, until somebody has pressed it
    if (this.halo) {
      const m = this.halo.material;
      m.opacity += ((this.ready ? 0 : 0.45 + 0.4 * Math.sin(this.t * 3.4)) - m.opacity) * k;
      this.halo.scale.setScalar(1.05 + 0.16 * Math.sin(this.t * 3.4));
    }
    this.want.set(this.team ? CONFIG.teams[this.team].color : '#8d86c9').multiplyScalar(this.team ? (this.ready ? 2.1 : 1.3) : 0.8);
    this.led.color.lerp(this.want, k);
    if (this.eyes) this.eyes.map = face()[this.ready ? 1 : 0];
    this.tickK = this.ready ? Math.min(1, this.tickK + dt * 3) : Math.max(0, this.tickK - dt * 6);
    this.tick.scale.setScalar(Math.max(0.001, this.ready ? ease.outBack(this.tickK) : this.tickK));
  }

  /** It's out of sight, and can be thrown away. */
  get away(): boolean {
    return this.gone && this.at.y > 15.5;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) m.dispose();
  }
}
