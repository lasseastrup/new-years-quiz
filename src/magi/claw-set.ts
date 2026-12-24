import * as THREE from 'three';
import { MAGI_TEKST as T } from '../content/magi.ts';
import { FONT_FUN } from '../engine/textures.ts';
import { clamp, lerp } from '../engine/util.ts';
import { ball, cone, cyl, plate, ring, star, taper } from '../figures/shapes.ts';
import { bulbs, LIGHT, string, type Lamp } from '../games/final/bulbs.ts';
import { canvasTex, Rng } from '../games/kit.ts';
import { box, Build, type Mats } from '../games/worlds/kit.ts';
import { disc } from '../scenes/gala/set.ts';
import { breathe, kurtPicture } from './print.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT'S CLAW MACHINE, as large as a house, in a tent at the fair. In it: seven
//  plush toys one knows, up to their waists in plastic balls.
//
//  Units as everywhere: a person is 2.3 tall. The machine stands in the middle of
//  the floor (y = 0), and one looks at it from +z.
// ─────────────────────────────────────────────────────────────────────────────

/** Inside the glass: half as wide and half as deep as this, from its floor to its ceiling. */
export const W = 4.4;
export const D = 2.4;
export const FLOOR = 2.6;
export const TOP = 9.5;
/** How high the claw hangs when it has nothing to do (where the cable holds it). */
export const REST = 8.15;
/** The hole it drops things into. */
export const CHUTE = { x: 3.5, z: 1.5, r: 0.82 } as const;
/** The door they come out of. */
export const DOOR = { x: 3.0, z: D + 0.56, w: 2.0, h: 2.02 } as const;
/** The joystick: that's Kurt's. */
export const STICK = new THREE.Vector3(-5.45, 2.75, 2.95);
export const KURT = new THREE.Vector3(-7.35, 0.25, 3.0);

const PI = Math.PI;
const RED = '#e2183f';
const DEEP = '#8f0c33';
const CREAM = '#fff1d6';
const GOLD = '#ffc04a';
const CANDY = ['#ff3b6b', '#ffb01f', '#2f9bff', '#35d07f', '#a66bff', '#ffe14d', '#ff7ab8', '#24c8c8'];

/** How high the balls lie. */
export const heap = (x: number, z: number): number => 3.5 - z * 0.17 + Math.sin(x * 1.7 + 0.6) * 0.09 + Math.cos(x * 0.9 - z * 2.1) * 0.07;

// ───────────────────────────── the claw ─────────────────────────────

const OPEN = 0.5;
const SHUT = -0.2;

export class Claw {
  /** Where the cable holds it; it hangs down from there. */
  readonly root = new THREE.Group();
  /** 0 = wide open, 1 = shut. */
  grip = 0;
  private readonly fingers: THREE.Group[] = [];

  constructor(mats: Mats, chrome: THREE.Material) {
    const b = new Build();
    const paint = mats.get('gloss');
    b.add(chrome, cyl(0.1, 0.07, 0.26, 18), '#dfe6f2', [0, -0.1, 0]);
    b.add(paint, disc(0.42, 0.52, 0, 0.09, 36), (_x, y, _z, o) => void o.set(y > -0.46 && y < -0.36 ? CREAM : RED), [0, -0.74, 0]);
    b.add(chrome, ring(0.43, 0.045, 40, 10), '#ffffff', [0, -0.72, 0], [PI / 2, 0, 0]);
    b.add(chrome, new THREE.SphereGeometry(0.36, 30, 12, 0, PI * 2, PI / 2, PI / 2), '#e6ecf7', [0, -0.74, 0]);
    b.add(mats.get('gold'), ball(0.09, 14, 10), GOLD, [0, -1.1, 0]);
    b.into(this.root);
    for (let i = 0; i < 3; i++) {
      const arm = new THREE.Group();
      arm.rotation.y = (i / 3) * PI * 2 + PI / 6;
      const f = new THREE.Group();
      f.position.set(0.34, -0.8, 0);
      const g = new Build();
      g.add(chrome, taper([[0, 0, 0], [0.3, -0.12, 0], [0.52, -0.42, 0], [0.6, -0.8, 0], [0.5, -1.2, 0], [0.24, -1.52, 0], [0.04, -1.62, 0]], [0.1, 0.1, 0.1, 0.095, 0.085, 0.07, 0.05], 12, 30), '#dfe6f2');
      for (const [x, y] of [[0, 0], [0.55, -0.5]]) g.add(chrome, cyl(0.13, 0.13, 0.24, 18).rotateX(PI / 2), '#c3ccdc', [x, y, 0]);
      g.add(mats.get('gloss'), ball(0.1, 14, 10), RED, [0.04, -1.63, 0], [0, 0, 0.5], [1.4, 0.8, 1]);
      g.into(f);
      arm.add(f);
      this.root.add(arm);
      this.fingers.push(f);
    }
  }
  update(): void {
    for (const f of this.fingers) f.rotation.z = lerp(OPEN, SHUT, this.grip);
  }
}

// ───────────────────────────── the balls ─────────────────────────────

/** Somebody who stands in them (or a claw that digs in them). */
export interface Post {
  x: number;
  z: number;
  /** From here and up. */
  y: number;
  r: number;
}

interface Loose {
  i: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  hits: number;
  gone: number;
}

const BALL = 0.33;
const SPARE = 44;

export class Balls {
  readonly mesh: THREE.InstancedMesh;
  private readonly rest: THREE.Vector3[] = [];
  private readonly now: THREE.Vector3[] = [];
  private readonly loose: Loose[] = [];
  private readonly free: number[] = [];
  private readonly m = new THREE.Matrix4();

  constructor(mat: THREE.Material) {
    const rng = new Rng(27);
    const step = BALL * 1.86;
    for (let layer = 0; layer < 4; layer++) {
      for (let x = -W + BALL; x < W - BALL * 0.5; x += step) {
        for (let z = -D + BALL; z < D - BALL * 0.4; z += step) {
          const px = clamp(x + (layer % 2) * step * 0.5 + rng.range(-0.09, 0.09), -W + BALL, W - BALL);
          const pz = clamp(z + (layer % 2) * step * 0.5 + rng.range(-0.09, 0.09), -D + BALL, D - BALL * 0.9);
          if (Math.abs(px - CHUTE.x) < CHUTE.r + BALL * 0.8 && Math.abs(pz - CHUTE.z) < CHUTE.r + BALL * 0.8) continue;
          const y = heap(px, pz) - BALL * 0.55 - layer * BALL * 1.35 + rng.range(-0.07, 0.07);
          if (y < FLOOR - BALL * 0.4) continue;
          this.rest.push(new THREE.Vector3(px, y, pz));
        }
      }
    }
    for (const p of this.rest) this.now.push(p.clone());
    const n = this.rest.length;
    this.mesh = new THREE.InstancedMesh(new THREE.SphereGeometry(BALL, 20, 14), mat, n + SPARE);
    const c = new THREE.Color();
    for (let i = 0; i < n + SPARE; i++) {
      this.mesh.setColorAt(i, c.set(rng.pick(CANDY)));
      if (i >= n) this.free.push(i);
      this.m.makeScale(0, 0, 0);
      this.mesh.setMatrixAt(i, this.m);
    }
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  /** Somebody has been pulled out (or has fallen in). */
  burst(x: number, z: number, n: number, power = 1): void {
    for (let k = 0; k < n; k++) {
      const i = this.free.pop();
      if (i === undefined) return;
      const a = Math.random() * PI * 2;
      const s = (0.6 + Math.random() * 1.6) * power;
      this.loose.push({ i, p: new THREE.Vector3(x + Math.cos(a) * 0.4, heap(x, z), z + Math.sin(a) * 0.4), v: new THREE.Vector3(Math.cos(a) * s, (3.5 + Math.random() * 4.5) * power, Math.sin(a) * s * 0.8), hits: 0, gone: 1 });
    }
  }

  update(dt: number, posts: Post[]): void {
    const { rest, now, m, mesh } = this;
    const k = 1 - Math.exp(-dt * 11);
    for (let i = 0; i < rest.length; i++) {
      const r = rest[i];
      let [x, y, z] = [r.x, r.y, r.z];
      for (const p of posts) {
        if (y + BALL < p.y) continue;
        const [dx, dz] = [x - p.x, z - p.z];
        const d = Math.hypot(dx, dz) || 0.01;
        const need = p.r + BALL * 0.92;
        if (d >= need) continue;
        // out of the way: to the side, and a little up
        x = p.x + (dx / d) * need;
        z = p.z + (dz / d) * need;
        y += (need - d) * 0.34;
      }
      const q = now[i];
      q.x += (clamp(x, -W + BALL, W - BALL) - q.x) * k;
      q.y += (y - q.y) * k;
      q.z += (clamp(z, -D + BALL, D - BALL * 0.9) - q.z) * k;
      mesh.setMatrixAt(i, m.makeTranslation(q));
    }
    for (let n = this.loose.length - 1; n >= 0; n--) {
      const l = this.loose[n];
      l.v.y -= 21 * dt;
      l.p.addScaledVector(l.v, dt);
      for (const [a, edge] of [['x', W - BALL], ['z', D - BALL]] as const) {
        if (Math.abs(l.p[a]) < edge) continue;
        l.p[a] = Math.sign(l.p[a]) * edge;
        l.v[a] *= -0.6;
      }
      const ground = heap(l.p.x, l.p.z) + BALL * 0.35;
      if (l.p.y < ground && l.v.y < 0) {
        l.p.y = ground;
        l.v.y *= -0.42;
        l.v.x *= 0.7;
        l.v.z *= 0.7;
        l.hits++;
      }
      if (l.hits > 3) l.gone -= dt * 1.6;
      const s = Math.max(0, l.gone);
      mesh.setMatrixAt(l.i, m.makeScale(s, s, s).setPosition(l.p));
      if (l.gone > 0) continue;
      this.free.push(l.i);
      this.loose.splice(n, 1);
    }
    mesh.instanceMatrix.needsUpdate = true;
  }
}

// ───────────────────────────── the machine ─────────────────────────────

/** Rays from a point, two colours. */
function rays(g: CanvasRenderingContext2D, x: number, y: number, n: number, r: number, a: string, b: string): void {
  g.fillStyle = a;
  g.fillRect(0, 0, g.canvas.width, g.canvas.height);
  g.fillStyle = b;
  for (let i = 0; i < n; i++) {
    g.beginPath();
    g.moveTo(x, y);
    g.arc(x, y, r, (i / n) * PI * 2, ((i + 0.5) / n) * PI * 2);
    g.fill();
  }
}
function starAt(g: CanvasRenderingContext2D, x: number, y: number, r: number, color: string, turn = 0): void {
  g.fillStyle = color;
  g.beginPath();
  for (let i = 0; i < 10; i++) {
    const a = turn + (i / 10) * PI * 2 - PI / 2;
    const q = i % 2 ? r * 0.46 : r;
    g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
  }
  g.closePath();
  g.fill();
}
function word(g: CanvasRenderingContext2D, t: string, x: number, y: number, size: number, fill: string, edge: string, width: number, most = 1e4): void {
  g.font = `700 ${size}px ${FONT_FUN}`;
  const k = Math.min(1, most / g.measureText(t).width);
  g.save();
  g.translate(x, y);
  g.scale(k, k);
  g.lineJoin = 'round';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.strokeStyle = edge;
  g.lineWidth = width;
  g.strokeText(t, 0, 0);
  g.fillStyle = fill;
  g.fillText(t, 0, 0);
  g.restore();
}

/** The outline of the sign on top (its lower edge is y = 0). */
const SIGN = { w: 11.4, h: 1.75, hump: 0.85 } as const;
function signShape(s: THREE.Shape, grow = 0): void {
  const { w, h, hump } = SIGN;
  const [x, r] = [w / 2 + grow, 0.5 + grow];
  s.moveTo(-x + r, -grow);
  s.lineTo(x - r, -grow);
  s.quadraticCurveTo(x, -grow, x, r - grow);
  s.lineTo(x, h - r + grow);
  s.quadraticCurveTo(x, h + grow, x - r, h + grow);
  s.bezierCurveTo(x * 0.55, h + grow, x * 0.5, h + hump + grow, 0, h + hump + grow);
  s.bezierCurveTo(-x * 0.5, h + hump + grow, -x * 0.55, h + grow, -x + r, h + grow);
  s.quadraticCurveTo(-x, h + grow, -x, h - r + grow);
  s.lineTo(-x, r - grow);
  s.quadraticCurveTo(-x, -grow, -x + r, -grow);
}

export class Machine {
  readonly root = new THREE.Group();
  /** What shakes when somebody is thrown about in it. */
  readonly body = new THREE.Group();
  readonly claw: Claw;
  readonly balls: Balls;
  /** Where the claw is (the point where the cable holds it), if it didn't swing. */
  readonly at = new THREE.Vector3(0, REST, 0);
  /** … and how it swings (angles towards +x and +z). */
  readonly swing = new THREE.Vector2();
  private readonly swingV = new THREE.Vector2();
  private readonly was = new THREE.Vector3(0, REST, 0);
  private readonly speed = new THREE.Vector3();
  private readonly beam = new THREE.Group();
  private readonly trolley = new THREE.Group();
  private readonly cable: THREE.Mesh;
  private readonly stick = new THREE.Group();
  private readonly button: THREE.Mesh;
  private readonly flap = new THREE.Group();
  /** 0 = shut, 1 = the door is wide open. */
  door = 0;
  /** The red button is down. */
  pressed = 0;
  /** It shakes. */
  rumble = 0;
  private t = 0;

  constructor(
    private readonly mats: Mats,
    chrome: THREE.Material,
    /** What it says on the sign. */
    private readonly text: string,
  ) {
    this.claw = new Claw(mats, chrome);
    this.balls = new Balls(new THREE.MeshPhysicalMaterial({ roughness: 0.34, clearcoat: 0.7, clearcoatRoughness: 0.2 }));
    this.cable = new THREE.Mesh(cyl(0.045, 0.045, 1, 10).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: '#30323e', roughness: 0.5, metalness: 0.6 }));
    this.button = new THREE.Mesh(disc(0.3, 0.2, 0, 0.07, 30), new THREE.MeshPhysicalMaterial({ color: '#ff2a3f', emissive: '#ff1a2e', emissiveIntensity: 0.7, roughness: 0.25, clearcoat: 1 }));
    this.root.add(this.body);
    this.body.add(this.beam, this.trolley, this.cable, this.claw.root, this.balls.mesh);
    this.rails(chrome);
  }

  /** The heavy parts, one at a time. */
  async build(): Promise<void> {
    this.cabinet();
    await breathe();
    this.panes();
    this.desk();
    await breathe();
    this.sign();
    await breathe();
    await this.front();
  }

  private rails(chrome: THREE.Material): void {
    const b = new Build();
    const y = TOP - 0.34;
    for (const x of [-1, 1]) b.add(chrome, cyl(0.07, 0.07, D * 2, 14).rotateX(PI / 2), '#dfe6f2', [x * (W - 0.18), y, 0]);
    b.into(this.body);
    b.add(chrome, cyl(0.075, 0.075, W * 2 - 0.4, 14).rotateZ(PI / 2), '#eef2f9', [0, 0, -0.2]);
    b.add(chrome, cyl(0.075, 0.075, W * 2 - 0.4, 14).rotateZ(PI / 2), '#eef2f9', [0, 0, 0.2]);
    for (const x of [-1, 1]) b.add(this.mats.get('gloss'), box(0.3, 0.34, 0.7, 0.08), RED, [x * (W - 0.2), 0, 0]);
    b.into(this.beam);
    this.beam.position.y = y;
    b.add(this.mats.get('gloss'), box(0.95, 0.4, 0.8, 0.12), RED, [0, -0.05, 0]);
    b.add(this.mats.get('gloss'), box(0.97, 0.1, 0.82, 0.04), CREAM, [0, -0.05, 0]);
    b.add(chrome, cyl(0.17, 0.13, 0.24, 20), '#dfe6f2', [0, -0.34, 0]);
    for (const x of [-0.3, 0.3]) for (const z of [-0.2, 0.2]) b.add(chrome, cyl(0.13, 0.13, 0.1, 18).rotateX(PI / 2), '#9aa6bd', [x, 0.12, z]);
    b.into(this.trolley);
    this.trolley.position.y = y;
  }

  private cabinet(): void {
    const { mats } = this;
    const b = new Build();
    const paint = mats.get('gloss');
    const gold = mats.get('gold');
    const [w, d] = [W * 2 + 1.1, D * 2 + 1.1];
    // the box under it, with golden rims
    b.add(paint, box(w, FLOOR - 0.35, d, 0.3, 4), RED, [0, (FLOOR - 0.35) / 2 + 0.3, 0]);
    b.add(paint, box(w + 0.3, 0.34, d + 0.3, 0.12), DEEP, [0, 0.17, 0]);
    b.add(gold, box(w + 0.16, 0.16, d + 0.16, 0.07), GOLD, [0, FLOOR - 0.06, 0]);
    b.add(gold, box(w + 0.1, 0.1, d + 0.1, 0.045), GOLD, [0, 0.42, 0]);
    // the posts, the ceiling
    for (const x of [-1, 1]) for (const z of [-1, 1]) {
      b.add(paint, box(0.4, TOP - FLOOR + 0.2, 0.4, 0.1), CREAM, [x * (W + 0.27), (TOP + FLOOR) / 2, z * (D + 0.27)]);
      b.add(gold, ball(0.27, 20, 14), GOLD, [x * (W + 0.27), TOP + 0.66, z * (D + 0.27)]);
    }
    b.add(paint, box(w, 0.6, d, 0.2, 4), RED, [0, TOP + 0.3, 0]);
    b.add(gold, box(w + 0.12, 0.13, d + 0.12, 0.05), GOLD, [0, TOP + 0.04, 0]);
    // a lamp along the upper edge, on the inside
    b.add(mats.get('glow'), box(W * 2 - 0.6, 0.12, 0.16, 0.05), '#fff3d8', [0, TOP - 0.12, D - 0.12]);
    // four feet
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(gold, cyl(0.34, 0.26, 0.2, 20), GOLD, [x * (w / 2 - 0.4), 0.02, z * (d / 2 - 0.4)]);
    b.into(this.body);
    // the painted wall at the back
    const sky = canvasTex(1400, 1100, (g, cw, ch) => {
      rays(g, cw / 2, ch * 0.52, 22, 1600, '#0b8fa6', '#14aeba');
      const light = g.createRadialGradient(cw / 2, ch * 0.52, 0, cw / 2, ch * 0.52, 640);
      light.addColorStop(0, 'rgba(255,250,214,.4)');
      light.addColorStop(1, 'rgba(255,250,214,0)');
      g.fillStyle = light;
      g.fillRect(0, 0, cw, ch);
      const rng = new Rng(8);
      for (let i = 0; i < 26; i++) {
        const [x, y] = [rng.range(40, cw - 40), rng.range(40, ch * 0.72)];
        if (Math.hypot(x - cw / 2, y - ch * 0.5) > 250) starAt(g, x, y, rng.range(14, 38), rng.pick(['#fff6d8', '#ffd23f', '#ffffff']), rng.range(0, 1));
      }
      const cloud = (x: number, y: number, s: number) => {
        g.fillStyle = '#ffffff';
        for (const [dx, dy, r] of [[-70, 8, 44], [-22, -22, 60], [44, -8, 52], [92, 14, 34]]) {
          g.beginPath();
          g.arc(x + dx * s, y + dy * s, r * s, 0, 7);
          g.fill();
        }
      };
      cloud(230, 300, 1.05);
      cloud(1150, 230, 1.2);
      cloud(1010, 620, 0.8);
      cloud(330, 660, 0.72);
    });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(W * 2 + 0.2, TOP - FLOOR), new THREE.MeshStandardMaterial({ map: sky, roughness: 0.85, emissive: '#ffffff', emissiveMap: sky, emissiveIntensity: 0.1 }));
    back.position.set(0, (TOP + FLOOR) / 2, -D - 0.1);
    this.body.add(back);
    // bulbs up and down the posts, and along the edges
    const lamps: Lamp[] = [];
    for (const x of [-1, 1]) lamps.push(...string([[x * (W + 0.27), FLOOR + 0.3, D + 0.5], [x * (W + 0.27), TOP - 0.1, D + 0.5]], 0.46, 0, lamps.length));
    lamps.push(...string([[-W - 0.2, FLOOR - 0.06, D + 0.68], [W + 0.4, FLOOR - 0.06, D + 0.68]], 0.46, 0, lamps.length));
    this.body.add(bulbs(lamps, 0.095));
  }

  private panes(): void {
    // the glass itself can't be seen – only what shines in it
    const shine = canvasTex(512, 512, (g, w, h) => {
      g.clearRect(0, 0, w, h);
      g.save();
      g.translate(w * 0.26, h / 2);
      g.rotate(0.5);
      for (const [x, bw, a] of [[-60, 70, 0.55], [40, 22, 0.4], [330, 46, 0.32], [398, 14, 0.24]]) {
        const s = g.createLinearGradient(0, -h * 0.7, 0, h * 0.7);
        s.addColorStop(0, `rgba(255,255,255,${a})`);
        s.addColorStop(0.55, `rgba(255,255,255,${a * 0.35})`);
        s.addColorStop(1, 'rgba(255,255,255,0)');
        g.fillStyle = s;
        g.fillRect(x, -h, bw, h * 2);
      }
      g.restore();
    });
    const mat = () => new THREE.MeshBasicMaterial({ map: shine, transparent: true, opacity: 0.085, depthWrite: false, side: THREE.DoubleSide, ...LIGHT });
    const front = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, TOP - FLOOR), mat());
    front.position.set(0, (TOP + FLOOR) / 2, D + 0.1);
    this.body.add(front);
    for (const x of [-1, 1]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(D * 2, TOP - FLOOR), mat());
      side.rotation.y = (x * PI) / 2;
      side.position.set(x * (W + 0.1), (TOP + FLOOR) / 2, 0);
      this.body.add(side);
    }
    // the box round the hole
    const { x, z, r } = CHUTE;
    const h = 1.75;
    const clear = new THREE.MeshPhysicalMaterial({ color: '#bfefff', transparent: true, opacity: 0.16, roughness: 0.08, clearcoat: 1, side: THREE.DoubleSide, depthWrite: false });
    const wall = (px: number, pz: number, turn: number) => {
      const m = new THREE.Mesh(new THREE.PlaneGeometry(r * 2, h), clear);
      m.position.set(px, FLOOR + h / 2, pz);
      m.rotation.y = turn;
      this.body.add(m);
    };
    wall(x - r, z, PI / 2);
    wall(x, z - r, 0);
    const b = new Build();
    const gold = this.mats.get('gold');
    b.add(gold, box(0.07, 0.07, r * 2, 0.03), GOLD, [x - r, FLOOR + h, z]);
    b.add(gold, box(r * 2, 0.07, 0.07, 0.03), GOLD, [x, FLOOR + h, z - r]);
    b.add(gold, box(0.07, h, 0.07, 0.03), GOLD, [x - r, FLOOR + h / 2, z - r]);
    // (the hole)
    b.add(this.mats.get('matte'), new THREE.CircleGeometry(r * 0.94, 36).rotateX(-PI / 2), '#0a0512', [x, FLOOR + 0.09, z]);
    b.into(this.body);
  }

  private desk(): void {
    const { mats } = this;
    const b = new Build();
    const paint = mats.get('gloss');
    const gold = mats.get('gold');
    const { x, y, z } = STICK;
    // it sticks out of the left side of the machine, a little askew
    b.add(paint, box(1.5, y - 0.75, 1.9, 0.22, 4), DEEP, [x, (y - 0.75) / 2 + 0.05, z - 0.55]);
    b.add(paint, box(1.7, 0.3, 2.1, 0.13, 4), CREAM, [x, y - 0.6, z - 0.55], [0.12, 0, 0]);
    b.add(gold, ring(0.36, 0.05, 36, 10), GOLD, [x, y - 0.42, z - 0.3], [PI / 2 + 0.12, 0, 0]);
    b.add(gold, ring(0.34, 0.05, 36, 10), GOLD, [x + 0.02, y - 0.35, z - 1.05], [PI / 2 + 0.12, 0, 0]);
    b.into(this.body);
    this.button.position.set(x + 0.02, y - 0.42, z - 1.05);
    const s = new Build();
    s.add(mats.get('metal'), cyl(0.07, 0.05, 0.85, 14), '#c3ccdc', [0, 0.42, 0]);
    s.add(paint, ball(0.23, 24, 16), '#ff2a3f', [0, 0.92, 0]);
    s.add(mats.get('matte'), cone(0.3, 0.24, 26), '#20212c', [0, 0.1, 0]);
    s.into(this.stick);
    this.stick.position.set(x, y - 0.44, z - 0.3);
    this.body.add(this.button, this.stick);
  }

  private sign(): void {
    const { w, h, hump } = SIGN;
    const { mats } = this;
    const face = canvasTex(2280, 520, (g, cw, ch) => {
      rays(g, cw / 2, ch * 1.1, 44, 2400, '#4a1486', '#6427b0');
      word(g, T.lotsSign[0], cw / 2, 92, 74, '#ffffff', '#24084f', 22, 1000);
      // as large as it can be, in one line or two
      g.font = `700 100px ${FONT_FUN}`;
      const wide = g.measureText(this.text).width;
      const words = this.text.split(' ');
      let lines = [this.text];
      if (wide > 1150 && words.length > 1) {
        let best = Infinity;
        for (let i = 1; i < words.length; i++) {
          const two = [words.slice(0, i).join(' '), words.slice(i).join(' ')];
          const most = Math.max(...two.map((t) => g.measureText(t).width));
          if (most < best) [best, lines] = [most, two];
        }
      }
      const most = Math.max(...lines.map((t) => g.measureText(t).width));
      const size = Math.min(lines.length > 1 ? 168 : 236, (2060 / most) * 100);
      lines.forEach((t, i) => word(g, t, cw / 2, 318 + (i - (lines.length - 1) / 2) * size * 1.02, size, '#ffe04a', '#a80f3a', size * 0.2, 2100));
      word(g, T.lotsSign[1], cw - 150, 486, 34, '#cdb4ff', 'rgba(0,0,0,0)', 0);
    });
    const shape = new THREE.Shape();
    signShape(shape);
    const geo = new THREE.ShapeGeometry(shape, 24);
    const p = geo.attributes.position as THREE.BufferAttribute;
    const uv = geo.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / (h + hump));
    const sign = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: face, emissive: '#ffffff', emissiveMap: face, emissiveIntensity: 0.32, roughness: 0.6 }));
    const b = new Build();
    b.add(mats.get('gloss'), plate((s) => signShape(s, 0.24), 0.4, 0.08), RED, [0, 0, -0.26]);
    b.add(mats.get('gold'), plate((s) => signShape(s, 0.1), 0.16, 0.05), GOLD, [0, 0, -0.1]);
    // a big star on the top
    b.add(mats.get('gold'), plate((s) => star(s, 0.62, 0.46), 0.22, 0.06), GOLD, [0, h + hump + 0.55, -0.1]);
    const g = new THREE.Group();
    b.into(g);
    sign.position.z = 0.09;
    g.add(sign);
    const pts = new THREE.Shape();
    signShape(pts, 0.17);
    const line = pts.getSpacedPoints(64);
    g.add(bulbs(line.map((q, n) => ({ x: q.x, y: q.y, z: 0.12, n })), 0.115));
    g.position.set(0, TOP + 0.72, D + 0.32);
    g.rotation.x = 0.04;
    this.body.add(g);
  }

  /** The front of the box: painted, with Kurt on it, and with a door in it. */
  private async front(): Promise<void> {
    const kurt = await kurtPicture();
    const [w, h] = [W * 2 + 0.7, FLOOR - 0.75];
    const art = canvasTex(2048, Math.round((2048 * h) / w), (g, cw, ch) => {
      g.fillStyle = CREAM;
      g.fillRect(0, 0, cw, ch);
      g.fillStyle = '#ff5c86';
      for (let i = -4; i < 40; i++) {
        g.beginPath();
        g.moveTo(i * 110, ch);
        g.lineTo(i * 110 + 55, ch);
        g.lineTo(i * 110 + 55 + ch * 0.6, 0);
        g.lineTo(i * 110 + ch * 0.6, 0);
        g.fill();
      }
      g.fillStyle = '#5a1f9a';
      g.beginPath();
      g.roundRect(60, ch * 0.16, 1290, ch * 0.68, 60);
      g.fill();
      g.lineWidth = 12;
      g.strokeStyle = '#ffd83d';
      g.stroke();
      const r = ch * 0.46;
      g.save();
      g.beginPath();
      g.arc(250, ch / 2, r, 0, 7);
      g.fillStyle = '#24c8c8';
      g.fill();
      g.lineWidth = 14;
      g.strokeStyle = '#ffd83d';
      g.stroke();
      g.clip();
      g.drawImage(kurt, 250 - r * 0.78, ch / 2 - r * 0.86, r * 1.56, (r * 1.56 * 260) / 220);
      g.restore();
      word(g, T.lotsFront, 870, ch / 2 + 6, 150, '#ffffff', '#24084f', 30, 780);
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: art, roughness: 0.4 }));
    m.position.set(0, FLOOR / 2 + 0.17, D + 0.565);
    this.body.add(m);
    // the door
    const b = new Build();
    const { mats } = this;
    b.add(mats.get('gold'), box(DOOR.w + 0.36, DOOR.h + 0.22, 0.2, 0.08), GOLD, [DOOR.x, DOOR.h / 2 + 0.14, DOOR.z]);
    b.add(mats.get('matte'), box(DOOR.w, DOOR.h - 0.06, 0.22, 0.08), '#07040d', [DOOR.x, DOOR.h / 2 + 0.12, DOOR.z + 0.012]);
    b.into(this.body);
    const f = new Build();
    f.add(mats.get('gloss'), box(DOOR.w - 0.08, DOOR.h - 0.16, 0.07, 0.03), RED, [0, -(DOOR.h - 0.16) / 2, 0]);
    f.add(mats.get('gold'), box(0.7, 0.12, 0.14, 0.05), GOLD, [0, -DOOR.h + 0.5, 0.06]);
    f.into(this.flap);
    const exit = canvasTex(512, 300, (g, cw, ch) => {
      g.fillStyle = '#19a34a';
      g.beginPath();
      g.roundRect(8, 8, cw - 16, ch - 16, 34);
      g.fill();
      g.lineWidth = 14;
      g.strokeStyle = '#ffffff';
      g.stroke();
      word(g, T.lotsOut, cw / 2, 104, 104, '#ffffff', 'rgba(0,0,0,0)', 0, 440);
      // somebody on their way out, and quickly
      g.lineCap = g.lineJoin = 'round';
      g.lineWidth = 24;
      const line = (...q: number[]) => {
        g.beginPath();
        for (let i = 0; i < q.length; i += 2) g.lineTo(cw / 2 + q[i], 222 + q[i + 1]);
        g.stroke();
      };
      line(-58, 34, -20, 10, 14, -22, 60, -14);
      line(14, -22, 34, 18, 74, 22);
      line(-4, -4, -44, -34);
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.arc(cw / 2 + 60, 222 - 48, 20, 0, 7);
      g.fill();
    });
    const plaque = new THREE.Mesh(new THREE.PlaneGeometry(1.35, 0.79), new THREE.MeshStandardMaterial({ map: exit, emissive: '#ffffff', emissiveMap: exit, emissiveIntensity: 0.35, roughness: 0.5 }));
    plaque.position.set(0, -0.72, 0.045);
    this.flap.add(plaque);
    this.flap.position.set(DOOR.x, DOOR.h + 0.08, DOOR.z + 0.16);
    this.body.add(this.flap);
  }

  /** Where the claw's root really is right now. */
  readonly hook = new THREE.Vector3();

  update(dt: number, posts: Post[]): void {
    this.t += dt;
    const { at, was, speed, swing, swingV, claw } = this;
    const top = TOP - 0.7;
    if (dt > 0) {
      // the claw lags behind when the trolley starts, and overtakes it when it stops
      const long = 1.1 + (REST - at.y) * 0.45;
      for (const [k, a] of [['x', 'x'], ['y', 'z']] as const) {
        const v = (at[a] - was[a]) / dt;
        const acc = clamp((v - speed[a]) / dt, -40, 40);
        speed[a] = v;
        swingV[k] += (-acc * 0.22 / long - (swing[k] * 15) / long - swingV[k] * 1.5) * dt;
        swing[k] = clamp(swing[k] + swingV[k] * dt, -0.5, 0.5);
      }
      was.copy(at);
    }
    const l = top - at.y;
    this.hook.set(at.x + Math.sin(swing.x) * l, top - Math.cos(Math.hypot(swing.x, swing.y)) * l, at.z + Math.sin(swing.y) * l);
    claw.root.position.copy(this.hook);
    claw.root.rotation.set(-swing.y, 0, swing.x);
    claw.update();
    this.beam.position.z = at.z;
    this.trolley.position.set(at.x, this.beam.position.y, at.z);
    this.cable.position.set(at.x, top + 0.1, at.z);
    this.cable.rotation.set(-swing.y, 0, swing.x);
    this.cable.scale.y = l + 0.12;
    const lean = 1 - Math.exp(-dt * 14);
    this.stick.rotation.z += (-clamp(speed.x * 0.16, -0.5, 0.5) - this.stick.rotation.z) * lean;
    this.stick.rotation.x += (clamp(speed.z * 0.16, -0.5, 0.5) - this.stick.rotation.x) * lean;
    this.button.position.y = STICK.y - 0.42 - this.pressed * 0.11;
    this.flap.rotation.x = -this.door * 1.75;
    this.rumble = Math.max(0, this.rumble - dt * 1.4);
    const r = this.rumble * 0.07;
    this.body.position.set(Math.sin(this.t * 61) * r, Math.abs(Math.sin(this.t * 47)) * r, 0);
    this.body.rotation.z = Math.sin(this.t * 53) * r * 0.12;
    this.balls.update(dt, posts);
  }
  /** The knob of the joystick, in the world. */
  knob(out: THREE.Vector3): THREE.Vector3 {
    this.stick.updateWorldMatrix(true, false);
    return this.stick.localToWorld(out.set(0, 1.02, 0));
  }
}

// ───────────────────────────── the tent ─────────────────────────────

/** The tent round it, the floor, and what else stands there. */
export function tent(mats: Mats): THREE.Group {
  const root = new THREE.Group();
  const cloth = canvasTex(2048, 512, (g, w, h) => {
    const n = 32;
    for (let i = 0; i < n; i++) {
      const [a, b] = [(i / n) * w, ((i + 1) / n) * w];
      const s = g.createLinearGradient(a, 0, b, 0);
      const [dark, light] = i % 2 ? ['#2a0f55', '#5b2a9c'] : ['#8e2a6e', '#e0559a'];
      s.addColorStop(0, dark);
      s.addColorStop(0.5, light);
      s.addColorStop(1, dark);
      g.fillStyle = s;
      g.fillRect(a, 0, b - a + 1, h);
    }
    const down = g.createLinearGradient(0, 0, 0, h);
    down.addColorStop(0, 'rgba(16,4,40,.55)');
    down.addColorStop(0.5, 'rgba(16,4,40,0)');
    down.addColorStop(1, 'rgba(16,4,40,.6)');
    g.fillStyle = down;
    g.fillRect(0, 0, w, h);
  });
  const mat = new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.95, side: THREE.BackSide });
  const wall = new THREE.Mesh(new THREE.CylinderGeometry(22, 22, 17, 64, 1, true).translate(0, 8.5, 0), mat);
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.5, 22, 9, 64, 1, true).translate(0, 21.5, 0), mat);
  wall.userData.noShadow = roof.userData.noShadow = true;
  root.add(wall, roof);
  // boards on the floor
  const boards = canvasTex(1024, 1024, (g, w, h) => {
    const rng = new Rng(5);
    for (let i = 0; i < 16; i++) {
      const y = (i / 16) * h;
      g.fillStyle = rng.pick(['#7a4526', '#8a5230', '#6d3b20', '#935a36']);
      g.fillRect(0, y, w, h / 16);
      for (let k = 0; k < 26; k++) {
        g.fillStyle = `rgba(40,16,8,${rng.range(0.04, 0.16)})`;
        g.fillRect(rng.range(-200, w), y + rng.range(2, h / 16 - 4), rng.range(120, 560), rng.range(1, 3));
      }
      g.fillStyle = 'rgba(20,6,4,.75)';
      g.fillRect(0, y, w, 3);
      const x = rng.range(0, w);
      g.fillRect(x, y, 4, h / 16);
      g.fillRect((x + w / 2) % w, y, 4, h / 16);
    }
  }, { repeat: [4, 4] });
  const floor = new THREE.Mesh(new THREE.CircleGeometry(22, 64).rotateX(-PI / 2), new THREE.MeshStandardMaterial({ map: boards, roughness: 0.42, metalness: 0.05 }));
  floor.userData.noCast = true;
  root.add(floor);
  const b = new Build();
  // a carpet under the machine
  b.add(mats.get('cloth', 0.3), disc(8.9, 0.1, 0, 0.04, 90), '#3f1470', [0, 0, 0.9]);
  b.add(mats.get('gold'), ring(8.6, 0.06, 120, 8), GOLD, [0, 0.1, 0.9], [PI / 2, 0, 0], [1, 1, 0.6]);
  // presents for those who have been lucky
  const rng = new Rng(3);
  const gift = (x: number, y: number, z: number, w: number, h: number, turn: number, paper: string, bow: string) => {
    b.at([x, y, z], [0, turn, 0]);
    b.add(mats.get('gloss'), box(w, h, w, 0.09), paper, [0, h / 2, 0]);
    b.add(mats.get('gloss'), box(w * 0.2, h + 0.03, w + 0.03, 0.04), bow, [0, h / 2, 0]);
    b.add(mats.get('gloss'), box(w + 0.03, h + 0.03, w * 0.2, 0.04), bow, [0, h / 2, 0]);
    for (const s of [-1, 1]) b.add(mats.get('gloss'), ring(w * 0.17, w * 0.055, 22, 10), bow, [s * w * 0.17, h + w * 0.13, 0], [0, 0.4 * s, s * 0.5], [1, 0.75, 1]);
    b.at();
  };
  gift(7.4, 0.1, 1.5, 1.9, 1.6, 0.3, '#24c8c8', '#ffe14d');
  gift(8.9, 0.1, 2.9, 1.35, 1.1, -0.35, '#ffb01f', '#e2183f');
  gift(7.5, 1.7, 1.55, 1.15, 1.0, -0.2, '#ff5c9a', '#ffffff');
  gift(6.9, 0.1, 3.7, 0.95, 0.8, 0.7, '#7434c2', '#35d07f');
  // a bunch of balloons
  const root0: [number, number, number] = [9.4, 0.1, 0.2];
  for (let i = 0; i < 9; i++) {
    const a = i * 2.4;
    const [x, y, z] = [root0[0] + Math.cos(a) * (0.5 + (i % 3) * 0.42), 6.3 + (i % 4) * 0.72, root0[2] + Math.sin(a) * (0.5 + (i % 3) * 0.4)];
    const c = CANDY[i % CANDY.length];
    b.add(mats.get('gloss'), ball(0.72, 26, 20), c, [x, y, z], [0, 0, rng.range(-0.15, 0.15)], [0.92, 1.12, 0.92]);
    b.add(mats.get('gloss'), cone(0.12, 0.14, 12), c, [x, y - 0.86, z]);
    b.add(mats.get('matte'), taper([[x, y - 0.9, z], [lerp(x, root0[0], 0.45), y * 0.45, lerp(z, root0[2], 0.4)], root0], [0.013, 0.013, 0.013], 5, 14), '#e8ddff');
  }
  b.into(root);
  // strings of lamps from the top of the tent
  const lamps: Lamp[] = [];
  for (let i = 0; i < 9; i++) {
    const a = PI * (0.62 + (i / 8) * 1.76) - PI / 2 + PI;
    lamps.push(...string([[Math.cos(a) * 2, 21, Math.sin(a) * 2], [Math.cos(a) * 20.5, 11.5, Math.sin(a) * 20.5]], 0.95, 3.2, lamps.length, ['#ffc873', '#ff9ac8', '#9fe8ff']));
  }
  root.add(bulbs(lamps, 0.17));
  return root;
}
