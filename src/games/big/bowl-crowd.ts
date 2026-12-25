import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  The trees, the snowdrifts and most of the sweets are copies of a few things,
//  and all copies of a thing are drawn in one go – also those that are nowhere near
//  the picture. With one wide picture nearly all of them are in it. But a player's
//  own is tall and narrow, so here each camera gets a list with just the ones it
//  can see.
// ─────────────────────────────────────────────────────────────────────────────

type List = THREE.InstancedBufferAttribute;

/** What one camera gets. */
interface Seen {
  has: Uint8Array;
  count: number;
  /** The real lists (places, colours, whatever else each copy has), and this camera's own. */
  lists: Map<List, List>;
  shapes: THREE.BufferGeometry[];
  /** Which edition of the crowd it was made from, and how many more pictures it's good for. */
  edition: number;
  left: number;
}

/** So many metres outside the picture they're still on the list: then it only has to be made again now and then. */
const SPARE = 3;
const GOOD_FOR = 90;
/** Somebody moves the copies: until they've stood still for this many pictures, everybody gets all of them. */
const SETTLED = 10;

const m4 = new THREE.Matrix4();
const v = new THREE.Vector3();

/** The four sides of a camera's picture, as planes that look inwards. */
export class Edges {
  private readonly frustum = new THREE.Frustum();

  aim(cam: THREE.Camera): void {
    cam.updateMatrixWorld();
    this.frustum.setFromProjectionMatrix(m4.multiplyMatrices(cam.projectionMatrix, cam.matrixWorldInverse));
  }
  /** How far inside the picture a point is (metres; less than 0 = outside). */
  inside(x: number, y: number, z: number): number {
    let d = Infinity;
    for (let i = 0; i < 4; i++) {
      const { normal: n, constant } = this.frustum.planes[i];
      d = Math.min(d, n.x * x + n.y * y + n.z * z + constant);
    }
    return d;
  }
}

export class Crowd {
  private readonly matrix: List;
  private readonly color: List | null;
  private count = 0;
  /** Where each of them is, and how big: x, y, z, radius. */
  private readonly balls: Float32Array;
  private readonly place = new THREE.Matrix4();
  private edition = -1;
  private still = 0;
  private readonly seen = new Map<THREE.Camera, Seen>();

  /** Can it be done? (Not when the copies are something three.js doesn't know about.) */
  static fits(mesh: THREE.Mesh): mesh is THREE.InstancedMesh {
    const m = mesh as THREE.InstancedMesh;
    return m.isInstancedMesh && m.instanceMatrix.count >= 4 && !m.morphTexture && !(m.geometry as THREE.InstancedBufferGeometry).isInstancedBufferGeometry;
  }

  constructor(
    private readonly mesh: THREE.InstancedMesh,
    /** The shapes it can have. */
    private readonly shapes: THREE.BufferGeometry[],
  ) {
    this.matrix = mesh.instanceMatrix;
    this.color = mesh.instanceColor;
    this.balls = new Float32Array(this.matrix.count * 4);
    // (three.js would work it out from the list that happens to be there)
    if (!mesh.boundingSphere) mesh.computeBoundingSphere();
  }

  /** Everybody is there again. */
  home(): void {
    const { mesh, matrix, color } = this;
    if (mesh.instanceMatrix === matrix) return;
    mesh.instanceMatrix = matrix;
    mesh.instanceColor = color;
    mesh.count = this.count;
  }

  /** Once per picture, when everybody is home: has anybody moved? */
  look(): void {
    const { mesh, matrix, color } = this;
    let edition = matrix.version + (color?.version ?? 0) + mesh.count / 1e6;
    for (const a of Object.values(mesh.geometry.attributes)) if ((a as List).isInstancedBufferAttribute) edition += (a as List).version;
    if (edition !== this.edition || !this.place.equals(mesh.matrixWorld)) {
      this.edition = edition;
      this.place.copy(mesh.matrixWorld);
      this.still = 0;
    } else if (++this.still === SETTLED) this.measure();
  }

  private measure(): void {
    const { mesh, balls } = this;
    this.count = mesh.count;
    const g = mesh.geometry;
    if (!g.boundingSphere) g.computeBoundingSphere();
    const { center, radius } = g.boundingSphere!;
    for (let i = 0; i < this.count; i++) {
      mesh.getMatrixAt(i, m4);
      m4.premultiply(mesh.matrixWorld);
      v.copy(center).applyMatrix4(m4).toArray(balls, i * 4);
      // (they sway a little)
      balls[i * 4 + 3] = radius * m4.getMaxScaleOnAxis() * 1.1;
    }
    for (const s of this.seen.values()) s.left = 0;
  }

  /** Only those in the picture. */
  thin(cam: THREE.Camera, edges: Edges, shape: number): void {
    if (this.still < SETTLED) return;
    const s = this.seen.get(cam) ?? this.seat(cam);
    if (s.left-- <= 0 || !this.enough(s, edges)) this.fill(s, edges);
    const { mesh } = this;
    mesh.instanceMatrix = s.lists.get(this.matrix)!;
    mesh.instanceColor = this.color && s.lists.get(this.color)!;
    mesh.count = s.count;
    mesh.geometry = s.shapes[shape];
  }

  private seat(cam: THREE.Camera): Seen {
    const lists: Seen['lists'] = new Map();
    const own = (a: List): List => {
      let b = lists.get(a);
      if (!b) lists.set(a, (b = new THREE.InstancedBufferAttribute((a.array as Float32Array).slice(), a.itemSize, a.normalized, a.meshPerAttribute).setUsage(THREE.DynamicDrawUsage) as List));
      return b;
    };
    own(this.matrix);
    if (this.color) own(this.color);
    const shapes = this.shapes.map((real) => {
      if (!Object.values(real.attributes).some((a) => (a as List).isInstancedBufferAttribute)) return real;
      const g = new THREE.BufferGeometry();
      for (const [name, a] of Object.entries(real.attributes)) g.setAttribute(name, (a as List).isInstancedBufferAttribute ? own(a as List) : a);
      g.setIndex(real.index);
      g.boundingSphere = real.boundingSphere;
      return g;
    });
    const s: Seen = { has: new Uint8Array(this.matrix.count), count: 0, lists, shapes, edition: -1, left: 0 };
    this.seen.set(cam, s);
    return s;
  }

  /** Is everybody that can be seen on the list? */
  private enough(s: Seen, edges: Edges): boolean {
    const { balls } = this;
    for (let i = 0; i < this.count; i++) if (!s.has[i] && edges.inside(balls[i * 4], balls[i * 4 + 1], balls[i * 4 + 2]) > -balls[i * 4 + 3]) return false;
    return true;
  }

  private fill(s: Seen, edges: Edges): void {
    const { balls } = this;
    s.left = GOOD_FOR;
    let same = s.edition === this.edition;
    s.edition = this.edition;
    const who: number[] = [];
    for (let i = 0; i < this.count; i++) {
      const has = edges.inside(balls[i * 4], balls[i * 4 + 1], balls[i * 4 + 2]) > -balls[i * 4 + 3] - SPARE ? 1 : 0;
      same &&= s.has[i] === has;
      s.has[i] = has;
      if (has) who.push(i);
    }
    if (same) return;
    s.count = who.length;
    for (const [from, to] of s.lists) {
      const n = from.itemSize;
      who.forEach((i, k) => {
        for (let q = 0; q < n; q++) to.array[k * n + q] = from.array[i * n + q];
      });
      to.clearUpdateRanges();
      to.addUpdateRange(0, who.length * n);
      to.needsUpdate = true;
    }
  }

  dispose(): void {
    this.home();
    for (const s of this.seen.values()) for (const g of s.shapes) if (!this.shapes.includes(g)) g.dispose();
  }
}
