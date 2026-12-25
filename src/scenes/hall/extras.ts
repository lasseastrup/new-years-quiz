import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp, ease, lerp, pick, rand } from '../../engine/util.ts';
import { ball, Bag, cone, pill, ring, taper } from '../../figures/shapes.ts';
import { canvasTex, Rng } from '../../games/kit.ts';
import { card, hoop, CAB, type Machine } from './machine.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Small things on the board of round 1: the frame of light round the plate the
//  cursor is on, the strips of tickets that come out when a game has been won,
//  the joker, and the mouse that moved in after the power cut.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const S = Math.sin;
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);

// ───────────────────────────── the cursor ─────────────────────────────

/** A frame of light that glides from plate to plate. */
export class Frame {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  /** A white line on the inside: the kids' orange would be lost on a machine that's golden itself. */
  private readonly line: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly goal = V();
  private yaw = 0;
  private k = 0;
  private t = 0;
  on = false;
  readonly color = new THREE.Color();

  constructor() {
    this.mesh = new THREE.Mesh(hoop(CAB.plate.w + 0.26, CAB.plate.h + 0.26, 0.33, 0.085), new THREE.MeshBasicMaterial({ color: '#000000' }));
    this.mesh.visible = false;
    this.line = new THREE.Mesh(hoop(CAB.plate.w + 0.05, CAB.plate.h + 0.05, 0.28, 0.038), new THREE.MeshBasicMaterial({ color: '#000000' }));
    this.line.position.z = 0.03;
    this.mesh.add(this.line);
  }

  /** Round this plate. */
  put(m: Machine, row: number): void {
    const p = m.plates[row].root.position;
    m.point(p.x, p.y, CAB.plate.out + 0.4, this.goal);
    this.yaw = m.root.rotation.y;
    // (it doesn't come flying from wherever it was the last time)
    if (this.k < 0.02) {
      this.mesh.position.copy(this.goal);
      this.mesh.rotation.y = this.yaw;
    }
  }

  update(dt: number): void {
    this.t += dt;
    const { mesh } = this;
    const g = 1 - Math.exp(-dt * 15);
    this.k += ((this.on ? 1 : 0) - this.k) * (1 - Math.exp(-dt * 9));
    mesh.visible = this.k > 0.01;
    mesh.position.lerp(this.goal, g);
    mesh.rotation.y += (this.yaw - mesh.rotation.y) * g;
    // (it breathes, about once in three seconds; deeper than the team's own colour, because this much light washes it out)
    const { r, g: green, b } = this.color;
    const bright = this.k * (1.35 + 0.2 * S(this.t * 2.1));
    mesh.material.color.setRGB(r ** 1.4, green ** 1.4, b ** 1.4).multiplyScalar(bright);
    this.line.material.color.setScalar(this.k);
    mesh.scale.setScalar(1 + 0.12 * (1 - this.k));
  }

  dispose(): void {
    for (const m of [this.mesh, this.line]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

// ───────────────────────────── tickets ─────────────────────────────

const LONG = 0.52;
const WIDE = 0.31;

/** One ticket, over and over again. */
function ticketTex(colors: string[]): THREE.CanvasTexture {
  const t = canvasTex(160, 268, (g, w, h) => {
    colors.forEach((c, i) => {
      g.fillStyle = c;
      g.fillRect((w / colors.length) * i, 0, w / colors.length + 1, h);
    });
    g.fillStyle = '#fff6df';
    g.beginPath();
    g.roundRect(20, 26, w - 40, h - 52, 16);
    g.fill();
    // it's torn off along the dots
    g.fillStyle = '#1a0f2c';
    for (let i = 0; i < 9; i++) {
      g.beginPath();
      g.arc(10 + i * 17.5, 0, 5, 0, 7);
      g.arc(10 + i * 17.5, h, 5, 0, 7);
      g.fill();
    }
    g.fillStyle = colors[0];
    g.beginPath();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * PI * 2 - PI / 2;
      const r = i % 2 ? 17 : 40;
      g.lineTo(w / 2 + Math.cos(a) * r, h * 0.38 + S(a) * r);
    }
    g.fill();
    g.fillStyle = colors[colors.length - 1];
    g.font = `700 40px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('KURT', w / 2, h * 0.7);
  });
  t.wrapT = THREE.RepeatWrapping;
  return t;
}

/** A strip of them, hanging out of the slot and lying in folds on the floor. */
class Strip {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly path: THREE.Vector3[];
  private readonly long: number;
  private out = 0;
  private readonly want: number;
  private static readonly ROWS = 72;

  constructor(m: Machine, row: number, mat: THREE.MeshStandardMaterial) {
    const rng = new Rng(311 + m.index * 31 + row * 7);
    const x = 1.02 + (row - 1) * 0.35;
    // out of the slot, down to the floor, and then a fold for every bit that's left
    const pts = [V(x, 1.24, 0.12), V(x, 1.235, 0.34), V(x + 0.01, 1.08, 0.53), V(x, 0.55, 0.6), V(x - 0.01, 0.12, 0.66)];
    let z = 0.8;
    let drift = 0;
    const folds = 3 + row;
    for (let i = 0; i < folds; i++) {
      drift += rng.range(-0.06, 0.06);
      pts.push(V(x + drift, 0.025, z), V(x + drift, rng.range(0.13, 0.24), z + 0.19));
      z += rng.range(0.36, 0.44);
    }
    pts.push(V(x + drift, 0.03, z), V(x + drift + rng.range(-0.1, 0.1), 0.03, z + 0.3));
    const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', 0.45);
    this.long = curve.getLength();
    this.path = curve.getSpacedPoints(160);
    this.want = this.long;

    const n = Strip.ROWS;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array((n + 1) * 6), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array((n + 1) * 4), 2).setUsage(THREE.DynamicDrawUsage));
    const idx: number[] = [];
    for (let i = 0; i < n; i++) idx.push(i * 2, i * 2 + 2, i * 2 + 1, i * 2 + 1, i * 2 + 2, i * 2 + 3);
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, mat);
    this.mesh.position.copy(m.root.position);
    this.mesh.rotation.y = m.root.rotation.y;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.mesh.frustumCulled = false;
    this.lay();
  }

  /** All of it is there already. */
  finish(): void {
    this.out = this.want;
    this.lay();
  }

  private at(s: number, out: THREE.Vector3): THREE.Vector3 {
    const f = clamp(s / this.long) * (this.path.length - 1);
    const i = Math.min(this.path.length - 2, Math.floor(f));
    return out.lerpVectors(this.path[i], this.path[i + 1], f - i);
  }

  private lay(): void {
    const { geometry: g } = this.mesh;
    const p = g.attributes.position as THREE.BufferAttribute;
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const n = Strip.ROWS;
    const q = V();
    for (let i = 0; i <= n; i++) {
      const s = (i / n) * this.out;
      this.at(s, q);
      p.setXYZ(i * 2, q.x - WIDE / 2, q.y, q.z);
      p.setXYZ(i * 2 + 1, q.x + WIDE / 2, q.y, q.z);
      // (what's printed on it comes out with the paper)
      const v = (this.out - s) / LONG;
      uv.setXY(i * 2, 0, v);
      uv.setXY(i * 2 + 1, 1, v);
    }
    p.needsUpdate = uv.needsUpdate = true;
    g.computeVertexNormals();
  }

  update(dt: number): void {
    if (this.out >= this.want) return;
    this.out = Math.min(this.want, this.out + dt * 2.3);
    this.lay();
  }
}

export class Tickets {
  readonly root = new THREE.Group();
  private readonly strips: Strip[] = [];
  private readonly mats = new Map<string, THREE.MeshStandardMaterial>();

  /** For plate `row` of a machine, in the winners' colour. `now` = they come out while we look at it. */
  add(m: Machine, row: number, teams: readonly TeamId[], now: boolean): void {
    if (!teams.length) return;
    const key = teams.join('+');
    let mat = this.mats.get(key);
    if (!mat) {
      const map = ticketTex(teams.map((t) => CONFIG.teams[t].color));
      mat = new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.22, roughness: 0.65, side: THREE.DoubleSide });
      this.mats.set(key, mat);
    }
    const s = new Strip(m, row, mat);
    if (!now) s.finish();
    this.strips.push(s);
    this.root.add(s.mesh);
  }

  update(dt: number): void {
    for (const s of this.strips) s.update(dt);
  }

  dispose(): void {
    for (const s of this.strips) s.mesh.geometry.dispose();
    for (const m of this.mats.values()) {
      m.map?.dispose();
      m.dispose();
    }
  }
}

// ───────────────────────────── the joker ─────────────────────────────

const JW = 384;
const JH = 540;

function jokerFront(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#fffaf0';
  g.fillRect(0, 0, JW, JH);
  g.lineWidth = 12;
  g.strokeStyle = '#7a2bd6';
  g.beginPath();
  g.roundRect(18, 18, JW - 36, JH - 36, 34);
  g.stroke();
  const ink = '#22123f';
  const corner = () => {
    g.fillStyle = '#7a2bd6';
    g.font = `700 74px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText('J', 62, 76);
  };
  corner();
  g.save();
  g.translate(JW, JH);
  g.rotate(PI);
  corner();
  g.restore();

  g.translate(JW / 2, JH * 0.54);
  g.lineJoin = g.lineCap = 'round';
  // the collar: points with bells
  const bell = (x: number, y: number, r = 15) => {
    g.fillStyle = '#ffc928';
    g.strokeStyle = ink;
    g.lineWidth = 5;
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.stroke();
    g.beginPath();
    g.moveTo(x - r * 0.5, y + r * 0.2);
    g.lineTo(x + r * 0.5, y + r * 0.2);
    g.stroke();
  };
  const patch = (color: string, pts: number[][]) => {
    g.fillStyle = color;
    g.strokeStyle = ink;
    g.lineWidth = 7;
    g.beginPath();
    pts.forEach((p, i) => (p.length > 2 ? g.quadraticCurveTo(p[0], p[1], p[2], p[3]) : i ? g.lineTo(p[0], p[1]) : g.moveTo(p[0], p[1])));
    g.closePath();
    g.fill();
    g.stroke();
  };
  patch('#ff4d8d', [[-74, 78], [-122, 150], [-48, 128], [-6, 92]]);
  patch('#3ddcff', [[74, 78], [122, 150], [48, 128], [6, 92]]);
  patch('#ffd23f', [[-46, 96], [0, 176], [46, 96]]);
  bell(-122, 152);
  bell(122, 152);
  bell(0, 178);
  // the hat: three horns
  patch('#ff4d8d', [[-78, -26], [-150, -92, -140, 8], [-196, -96, -96, -152], [-46, -150, -8, -58]]);
  patch('#3ddcff', [[78, -26], [150, -92, 140, 8], [196, -96, 96, -152], [46, -150, 8, -58]]);
  patch('#ffd23f', [[-52, -48], [-62, -150, 0, -196], [62, -150, 52, -48]]);
  bell(-140, 14, 17);
  bell(140, 14, 17);
  bell(0, -200, 17);
  // the face
  g.fillStyle = '#ffdcb8';
  g.strokeStyle = ink;
  g.lineWidth = 7;
  g.beginPath();
  g.ellipse(0, 22, 84, 82, 0, 0, 7);
  g.fill();
  g.stroke();
  patch('#7a2bd6', [[-88, -8], [0, -58, 88, -8], [0, -26, -88, -8]]);
  g.fillStyle = 'rgba(255,90,120,.45)';
  for (const s of [-1, 1]) {
    g.beginPath();
    g.arc(s * 50, 46, 15, 0, 7);
    g.fill();
  }
  // one eye winks
  g.strokeStyle = ink;
  g.lineWidth = 8;
  g.beginPath();
  g.arc(-30, 22, 13, PI * 1.1, PI * 1.9);
  g.stroke();
  g.fillStyle = ink;
  g.beginPath();
  g.ellipse(32, 16, 10, 14, 0, 0, 7);
  g.fill();
  g.fillStyle = '#ffffff';
  g.beginPath();
  g.arc(35, 11, 4, 0, 7);
  g.fill();
  g.fillStyle = '#ff5f7e';
  g.beginPath();
  g.arc(0, 36, 13, 0, 7);
  g.fill();
  g.fillStyle = '#c21f45';
  g.beginPath();
  g.moveTo(-46, 54);
  g.quadraticCurveTo(0, 118, 46, 54);
  g.quadraticCurveTo(0, 74, -46, 54);
  g.fill();
  g.stroke();
}

function jokerBack(g: CanvasRenderingContext2D): void {
  g.fillStyle = '#5a1db0';
  g.fillRect(0, 0, JW, JH);
  g.strokeStyle = '#ffd23f';
  g.lineWidth = 10;
  g.beginPath();
  g.roundRect(20, 20, JW - 40, JH - 40, 30);
  g.stroke();
  g.fillStyle = '#7f3fe0';
  for (let y = 0; y < 8; y++) for (let x = 0; x < 6; x++) {
    if ((x + y) % 2) continue;
    g.save();
    g.translate(60 + x * 53, 70 + y * 57);
    g.rotate(PI / 4);
    g.fillRect(-19, -19, 38, 38);
    g.restore();
  }
}

/** A real card: it flies from the player's hand and lies down on the corner of the plate. */
export class JokerCard {
  readonly root = new THREE.Group();
  /** On the table. */
  on = false;
  private k = 0;
  private t = 0;
  private readonly from = V();
  private readonly goal = V();
  private readonly now = V();
  private yaw = 0;
  private readonly parts: { dispose(): void }[] = [];

  constructor() {
    const g = card(1.12, 1.58, 0.12);
    for (const [draw, turn] of [[jokerFront, 0], [jokerBack, PI]] as const) {
      const map = canvasTex(JW, JH, draw);
      const mat = new THREE.MeshStandardMaterial({ map, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.4, roughness: 0.4 });
      const m = new THREE.Mesh(g, mat);
      m.rotation.y = turn;
      m.position.z = turn ? -0.012 : 0.012;
      m.castShadow = true;
      this.root.add(m);
      this.parts.push(map, mat);
    }
    this.parts.push(g);
    this.root.visible = false;
  }

  /** Where it comes from (and goes back to). */
  hand(at: THREE.Vector3): void {
    this.from.copy(at);
  }
  put(m: Machine, row: number): void {
    const p = m.plates[row].root.position;
    m.point(p.x + CAB.plate.w / 2 - 0.12, p.y + 0.16, CAB.plate.out + 0.85, this.goal);
    this.yaw = m.root.rotation.y;
    if (this.k < 0.05) this.now.copy(this.goal);
  }
  /** Landed. */
  get down(): boolean {
    return this.k >= 1;
  }

  update(dt: number): void {
    this.t += dt;
    this.k = clamp(this.k + (this.on ? dt / 0.62 : -dt / 0.4));
    this.root.visible = this.k > 0;
    if (!this.k) return;
    const e = ease.inOutCubic(this.k);
    this.now.lerp(this.goal, 1 - Math.exp(-dt * 11));
    this.root.position.lerpVectors(this.from, this.now, e);
    this.root.position.y += S(e * PI) * 1.6;
    this.root.rotation.set(0.04 * S(this.t * 1.3), this.yaw + (1 - e) * PI * 4 + 0.1 * S(this.t * 1.1), -0.2 + 0.03 * S(this.t * 1.7) - (1 - e) * 0.8);
    this.root.scale.setScalar(lerp(0.55, 1, e));
  }

  dispose(): void {
    for (const p of this.parts) p.dispose();
  }
}

// ───────────────────────────── the mouse ─────────────────────────────

/** It ate the power cable. Since then it lives here – with a party hat, like everybody else. */
export class HallMouse {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly tail = new THREE.Group();
  private readonly mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 });
  private readonly goal = V();
  private yaw = 0;
  private rest = 2;
  private t = rand(0, 9);
  private stride = 0;
  private up = 0;

  constructor(private readonly places: readonly THREE.Vector3[]) {
    const fur = '#8f86a3';
    const pale = '#d9cfe2';
    const pink = '#f5a9ba';
    const b = new Bag();
    b.add(ball(0.24, 28, 20), (_x, y, _z, o) => void o.set(fur).lerp(new THREE.Color(pale), clamp((0.14 - y) * 5)), [0, 0.23, -0.06], [0, 0, 0], [0.86, 0.86, 1.36]);
    for (const s of [-1, 1]) for (const z of [-0.22, 0.16]) b.add(ball(0.065, 12, 8), pink, [s * 0.14, 0.04, z], [0, 0, 0], [0.9, 0.5, 1.6]);
    this.body.add(...b.build(() => this.mat));
    const h = new Bag();
    h.add(ball(0.17, 26, 18), fur, [0, 0, 0], [0, 0, 0], [0.95, 0.9, 1.05]);
    h.add(cone(0.12, 0.24, 22), fur, [0, -0.03, 0.2], [PI / 2, 0, 0], [1, 1, 0.9]);
    h.add(ball(0.036, 12, 8), '#ff8fa6', [0, -0.03, 0.325]);
    for (const s of [-1, 1]) {
      h.add(ball(0.125, 22, 14), fur, [s * 0.15, 0.16, -0.05], [0, s * 0.35, 0], [1, 1, 0.28]);
      h.add(ball(0.088, 20, 12), pink, [s * 0.155, 0.158, -0.022], [0, s * 0.35, 0], [1, 1, 0.24]);
      h.add(ball(0.03, 12, 10), '#15101f', [s * 0.085, 0.04, 0.142]);
      h.add(ball(0.009, 6, 5), '#ffffff', [s * 0.092, 0.054, 0.168]);
      for (const k of [-1, 0, 1]) h.add(pill(0.004, 0.2, 5), '#ffffff', [s * 0.14, -0.035 + k * 0.02, 0.25], [0, 0, s * (PI / 2 + k * 0.2)]);
    }
    // the hat
    const stripes = [new THREE.Color('#ff4d8d'), new THREE.Color('#ffd23f')];
    h.add(cone(0.085, 0.25, 24), (x, y, z, o) => void o.copy(stripes[(Math.floor(y * 15 + Math.atan2(x, z) * 0.8) & 1)]), [0, 0.27, -0.01], [-0.12, 0, 0.12]);
    h.add(ball(0.034, 12, 8), '#3ddcff', [-0.015, 0.4, -0.03]);
    h.add(ring(0.084, 0.012, 24, 6), '#ffffff', [0.012, 0.15, 0], [PI / 2 - 0.12, 0.12, 0]);
    this.head.add(...h.build(() => this.mat));
    const q = new Bag();
    q.add(taper([[0, 0, 0], [0.05, 0.03, -0.24], [-0.06, 0.1, -0.44], [0.05, 0.2, -0.6]], [0.03, 0.022, 0.015, 0.006], 8, 20), pink);
    this.tail.add(...q.build(() => this.mat));
    this.tail.position.set(0, 0.17, -0.34);
    this.body.add(this.head, this.tail);
    this.root.add(this.body);
    this.root.scale.setScalar(1.3);
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.castShadow = o.receiveShadow = true;
    });
    this.root.position.copy(places[0]);
    this.goal.copy(places[0]);
  }

  update(dt: number): void {
    this.t += dt;
    const { root, goal } = this;
    const dx = goal.x - root.position.x;
    const dz = goal.z - root.position.z;
    const far = Math.hypot(dx, dz);
    const runs = far > 0.05;
    if (runs) {
      const go = Math.min(far, dt * 5.2);
      root.position.x += (dx / far) * go;
      root.position.z += (dz / far) * go;
      this.yaw = Math.atan2(dx, dz);
      this.stride += dt * 17;
    } else {
      this.rest -= dt;
      if (this.rest < 0) {
        this.rest = rand(2.5, 7);
        // (it stays where it is now and then, and only turns round)
        if (Math.random() < 0.3) this.yaw = rand(-1, 1);
        else goal.copy(pick(this.places));
      }
    }
    // it sits up and sniffs
    const sits = !runs && S(this.t * 0.7) > 0.1;
    this.up += ((sits ? 1 : 0) - this.up) * (1 - Math.exp(-dt * 7));
    const d = ((this.yaw - root.rotation.y) % (PI * 2) + PI * 3) % (PI * 2) - PI;
    root.rotation.y += d * (1 - Math.exp(-dt * 10));
    this.body.rotation.x = -0.75 * this.up;
    this.body.position.y = (runs ? Math.abs(S(this.stride)) * 0.05 : 0) + this.up * 0.1;
    this.head.position.set(0, 0.32 + this.up * 0.02, 0.24);
    this.head.rotation.set(this.up * 0.62 + S(this.t * 8) * 0.03 * (runs ? 0 : 1), S(this.t * 1.1) * 0.3 * (runs ? 0 : 1), 0);
    this.tail.rotation.set(-0.15 + this.up * 0.6, S(this.t * 2.2) * 0.35, 0);
  }

  dispose(): void {
    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh) o.geometry.dispose();
    });
    this.mat.dispose();
  }
}
