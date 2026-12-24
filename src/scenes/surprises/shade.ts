import * as THREE from 'three';
import { clamp, lerp, pick, rand } from '../../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The shadow of something enormous, far behind the city: torn paper in one
//  dark colour, an old computer for a head, and a face of Arial letters. (What
//  it is, they find out after the board: games/boss/kedezilla.ts.) When somebody
//  turns round it's a flock of loose paper.
//
//  It's 100 high, stands on y = 0 and walks to the left. Everything in it is
//  flat, so it's drawn from the back to the front like a paper theatre.
// ─────────────────────────────────────────────────────────────────────────────

const INK = ['#09081a', '#0c0b20', '#100f27', '#14132e', '#0b0a1d'];
/** Where the neck and the hips are. */
const NECK = [-15, 80] as const;
const HIPS = [2, 38] as const;

/** Pages, pages and pages, in one piece of geometry. */
class Rag {
  private pos: number[] = [];
  private col: number[] = [];
  private readonly c = new THREE.Color();

  private tri(p: number[][], ink: string): void {
    this.c.set(ink);
    for (const [x, y] of p) {
      this.pos.push(x, y, 0);
      this.col.push(this.c.r, this.c.g, this.c.b);
    }
  }
  /** One page. */
  page(x: number, y: number, w: number, h: number, turn: number, ink = pick(INK)): this {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const at = (u: number, v: number) => [x + u * w * c - v * h * s, y + u * w * s + v * h * c];
    const [a, b, d, e] = [at(-0.5, -0.5), at(0.5, -0.5), at(0.5, 0.5), at(-0.5, 0.5)];
    this.tri([a, b, d], ink);
    this.tri([a, d, e], ink);
    return this;
  }
  /** Any four corners. */
  four(a: number[], b: number[], c: number[], d: number[], ink = INK[1]): this {
    this.tri([a, b, c], ink);
    this.tri([a, c, d], ink);
    return this;
  }
  /** A round lump of pages. */
  lump(x: number, y: number, rx: number, ry: number, turn: number, pages: number, size: number): this {
    const c = Math.cos(turn);
    const s = Math.sin(turn);
    const at = (a: number, r: number) => {
      const u = Math.cos(a) * rx * r;
      const v = Math.sin(a) * ry * r;
      return [x + u * c - v * s, y + u * s + v * c];
    };
    const n = 26;
    for (let i = 0; i < n; i++) this.tri([[x, y], at((i / n) * Math.PI * 2, 1), at(((i + 1) / n) * Math.PI * 2, 1)], INK[1]);
    for (let i = 0; i < pages; i++) {
      const a = rand(0, Math.PI * 2);
      const r = 1 - Math.pow(Math.random(), 2.4) * 0.9;
      const [px, py] = at(a, r * 0.98);
      const w = size * rand(0.7, 1.25);
      this.page(px, py, w, w * 0.56, a + turn + rand(-0.9, 0.9));
    }
    return this;
  }
  mesh(mat: THREE.Material): THREE.Mesh {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.pos, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.col, 3));
    const m = new THREE.Mesh(g, mat);
    m.castShadow = false;
    return m;
  }
}

function faceTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 384;
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.textAlign = 'center';
  g.textBaseline = 'alphabetic';
  g.font = '700 250px Arial, "Liberation Sans", Helvetica, sans-serif';
  g.fillText('ò', 138, 214);
  g.fillText('ó', 374, 214);
  g.fillRect(186, 296, 140, 22);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Shade {
  readonly root = new THREE.Group();
  /** 0 = it looks where it's going, 1 = it looks at you. */
  turn = 0;
  /** How far its eyes are open. */
  eyes = 0;
  /** Which step it's on: whole numbers = both feet on the ground. */
  stride = 0;
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly side = new THREE.Group();
  private readonly front = new THREE.Group();
  private readonly legs = [new THREE.Group(), new THREE.Group()];
  private readonly tail: THREE.Group[] = [];
  private readonly arm = new THREE.Group();
  private readonly face: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private time = 0;

  constructor() {
    // (transparent, so that it's drawn after what's behind it, page by page from the back)
    const mat = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: true, depthWrite: false, fog: false, side: THREE.DoubleSide });
    // legs: thigh, shin and a whole computer for a shoe
    this.legs.forEach((l, i) => {
      l.position.set(HIPS[0] + i * 3, HIPS[1], i ? -1.5 : 1.5);
      l.add(new Rag().lump(0, -8, 11, 15, 0.2, 90, 7).lump(-1, -24, 6.5, 10, -0.1, 50, 5.5).page(-3, -35, 19, 7, 0, INK[2]).mesh(mat));
      this.root.add(l);
    });
    // body, with the big pages up along its back
    const b = new Rag();
    const back = [[6, 79, 0.9], [13, 71, 0.75], [18, 61, 0.55], [21, 50, 0.35], [21, 40, 0.1]];
    for (const [x, y, turn] of back) for (const d of [-0.22, 0.12]) b.page(x, y, 17, 11, turn + d, INK[2]);
    b.lump(4, 42, 17, 17, 0, 190, 8).lump(-3, 60, 13.5, 18, 0.32, 200, 7.5).lump(-10, 73, 8, 11, 0.5, 90, 6);
    this.body.add(b.mesh(mat));
    // small arms with long fingers
    const a = new Rag().lump(-6, -2, 8, 3.6, 0.25, 40, 5).lump(-14, -7, 5, 2.6, 0.9, 24, 4);
    for (const [x, turn] of [[-19, 0.5], [-17, 0.95], [-14.5, 1.35]]) a.page(x, -13, 9, 1.5, turn, INK[0]);
    this.arm.add(a.mesh(mat));
    this.arm.position.set(-11, 64, 2.5);
    this.body.add(this.arm);
    // the head from the side: a fat old screen, and from the front, with the face on it
    this.side.add(
      new Rag().four([-13, -9], [-13, 10], [-5, 10.5], [-5, -9.5], INK[0]).four([-5, -8.5], [-5, 9.5], [10, 5], [10, -5], INK[2]).page(-1, -11, 11, 4, 0, INK[1]).mesh(mat),
    );
    this.front.add(
      new Rag().page(0, 0, 28, 21, 0, INK[2]).page(0, 0, 24, 17, 0, '#04030c').page(0, -12, 12, 5, 0, INK[1]).mesh(mat),
    );
    const eyes = new THREE.MeshBasicMaterial({ map: faceTexture(), transparent: true, depthWrite: false, fog: false });
    eyes.color.setScalar(3.4);
    this.face = new THREE.Mesh(new THREE.PlaneGeometry(22, 16.5), eyes);
    this.face.position.z = 1;
    this.front.add(this.face);
    // two cables for hair
    const hair = new Rag();
    for (const s of [-1, 1]) {
      let [x, y] = [s * 4, 9];
      for (let i = 0; i < 9; i++) {
        const an = Math.PI / 2 - s * (0.25 + i * 0.27);
        hair.page(x + Math.cos(an) * 1.1, y + Math.sin(an) * 1.1, 2.8, 0.95, an, INK[0]);
        x += Math.cos(an) * 2.2;
        y += Math.sin(an) * 2.2;
      }
    }
    this.head.add(hair.mesh(mat), this.side, this.front);
    this.head.position.set(NECK[0], NECK[1] + 9, 4);
    this.body.add(this.head);
    this.root.add(this.body);
    // the tail
    let last: THREE.Group = this.body;
    for (let i = 0; i < 11; i++) {
      const t = new THREE.Group();
      const r = lerp(12, 1.6, i / 10);
      t.position.set(i ? 8.2 : 13, i ? 0 : 34, i ? 0 : -3);
      t.add(new Rag().lump(3, 0, 7, r, 0, Math.round(16 + r * 4), 3 + r * 0.4).mesh(mat));
      last.add(t);
      last = t;
      this.tail.push(t);
    }
    this.update(0);
  }

  /** Some point on it (for the paper it turns into), seen from the root. */
  spot(): [x: number, y: number] {
    const a = rand(0, Math.PI * 2);
    const r = Math.sqrt(Math.random());
    const [x, y, rx, ry] = pick([[4, 42, 17, 17], [-3, 60, 13, 18], [-10, 73, 8, 11], [NECK[0], NECK[1] + 9, 13, 10], [30, 28, 22, 8], [2, 20, 12, 18]]);
    return [x + Math.cos(a) * r * rx, y + Math.sin(a) * r * ry];
  }

  update(dt: number): void {
    this.time += dt;
    const t = this.time;
    const n = Math.floor(this.stride);
    const e = this.stride - n;
    // one leg swings forward while the other carries it
    const swing = (n % 2 ? -1 : 1) * Math.cos(Math.PI * e) * 0.3;
    const lift = Math.sin(Math.PI * e);
    this.legs[0].rotation.z = swing;
    this.legs[1].rotation.z = -swing;
    this.legs[n % 2].position.y = HIPS[1] + lift * 4;
    this.legs[(n + 1) % 2].position.y = HIPS[1];
    this.body.position.y = lift * 2.2 + Math.sin(t * 1.3) * 0.5;
    this.body.rotation.z = (n % 2 ? 1 : -1) * lift * 0.03 + Math.sin(t * 1.3) * 0.008;
    this.arm.rotation.z = Math.sin(t * 1.9) * 0.09 - lift * 0.12;
    this.head.rotation.z = Math.sin(t * 1.3 + 0.8) * 0.03 - lift * 0.06;
    this.tail.forEach((g, i) => (g.rotation.z = (i ? 0.02 + i * 0.016 : -0.42) + Math.sin(t * 1.7 - i * 0.5) * 0.055));
    // it turns its head like a page
    const k = clamp(this.turn) * Math.PI * 0.5;
    this.side.scale.x = Math.max(0.001, Math.cos(k));
    this.front.scale.x = Math.max(0.001, Math.sin(k));
    this.side.visible = k < 1.56;
    this.front.visible = k > 0.01;
    this.face.scale.y = Math.max(0.001, this.eyes);
    this.face.visible = this.eyes > 0.02;
  }
}

/** Loose paper that flies up like a flock of birds. */
export class Flock {
  readonly mesh: THREE.InstancedMesh;
  private readonly birds: { p: THREE.Vector3; v: THREE.Vector3; size: number; beat: number; wait: number }[] = [];
  private time = 0;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly s = new THREE.Vector3();

  /** `spot` gives a place to start from, `away` is where they're going (both seen from where the mesh is put). */
  constructor(count: number, spot: () => [number, number], away: THREE.Vector3, size: number) {
    const geo = new THREE.PlaneGeometry(1.7, 1);
    this.mesh = new THREE.InstancedMesh(geo, new THREE.MeshBasicMaterial({ color: '#ffffff', fog: false, transparent: true, side: THREE.DoubleSide }), count);
    this.mesh.frustumCulled = false;
    const c = new THREE.Color();
    for (let i = 0; i < count; i++) {
      const [x, y] = spot();
      this.birds.push({
        p: new THREE.Vector3(x, y, rand(-2, 2)),
        v: new THREE.Vector3(rand(-1, 1), rand(-0.2, 1.3), rand(-0.4, 0.4)).multiplyScalar(size * 5).addScaledVector(away, rand(0.4, 1.1)),
        size: size * rand(0.6, 1.3),
        beat: rand(9, 15),
        wait: rand(0, 0.35),
      });
      this.mesh.setColorAt(i, c.set(pick(['#2a2a3c', '#3b3b52', '#55556e', '#7b7b90'])));
    }
    this.update(0);
  }

  update(dt: number): void {
    this.time += dt;
    this.birds.forEach((b, i) => {
      const t = Math.max(0, this.time - b.wait);
      if (dt > 0 && t > 0) {
        b.v.x += Math.sin(t * 2.1 + i) * b.size * 9 * dt;
        b.v.y += (Math.cos(t * 1.7 + i * 2) * 7 + 5) * b.size * dt;
        b.p.addScaledVector(b.v, dt);
      }
      const f = Math.sin(this.time * b.beat + i);
      this.q.setFromAxisAngle(this.s.set(0, 0, 1), Math.sin(t * 2 + i) * 0.6);
      this.m.compose(b.p, this.q, this.s.set(b.size, b.size * (0.25 + 0.75 * Math.abs(f)), 1));
      this.mesh.setMatrixAt(i, this.m);
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}
