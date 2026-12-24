import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  A SHEET OF PAPER that can be bent, folded, curled and blown away. It has a
//  front and a back, and says where each of its points is by itself: one gives it
//  a function from the flat sheet to space.
// ─────────────────────────────────────────────────────────────────────────────

export interface SheetOpts {
  cols?: number;
  rows?: number;
  /** The picture has torn edges or holes (transparent pixels). */
  torn?: boolean;
  rough?: number;
  /** The colour of the back, if it has no picture. */
  back?: string;
}

/** Colours straight from a canvas. */
export function sheetTexture(c: HTMLCanvasElement, anisotropy = 8): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = anisotropy;
  return t;
}

export class Sheet {
  readonly root = new THREE.Group();
  readonly geometry: THREE.PlaneGeometry;
  readonly face: THREE.MeshStandardMaterial;
  readonly behind: THREE.MeshStandardMaterial;
  private readonly flat: Float32Array;
  private readonly p = new THREE.Vector3();
  private readonly cols: number;
  private readonly rows: number;

  constructor(
    front: HTMLCanvasElement,
    back: HTMLCanvasElement | null,
    readonly w: number,
    readonly h: number,
    o: SheetOpts = {},
  ) {
    this.cols = o.cols ?? 32;
    this.rows = o.rows ?? 44;
    this.geometry = new THREE.PlaneGeometry(w, h, this.cols, this.rows);
    this.flat = Float32Array.from(this.geometry.attributes.position.array);
    for (const k of ['position', 'normal']) (this.geometry.attributes[k] as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    const base: THREE.MeshStandardMaterialParameters = { roughness: o.rough ?? 0.88, envMapIntensity: 0.6, alphaTest: o.torn ? 0.5 : 0 };
    this.face = new THREE.MeshStandardMaterial({ ...base, map: sheetTexture(front) });
    const map = back ? sheetTexture(back) : o.torn ? sheetTexture(front) : null;
    if (map) {
      // (seen from behind it's the other way round)
      map.wrapS = THREE.RepeatWrapping;
      map.repeat.x = -1;
      map.offset.x = 1;
    }
    this.behind = new THREE.MeshStandardMaterial({ ...base, map, color: back ? '#ffffff' : (o.back ?? '#e9dcc0'), side: THREE.BackSide });
    for (const m of [this.face, this.behind]) {
      const mesh = new THREE.Mesh(this.geometry, m);
      mesh.castShadow = m === this.face;
      mesh.receiveShadow = true;
      mesh.frustumCulled = false;
      this.root.add(mesh);
    }
    this.face.shadowSide = THREE.DoubleSide;
  }

  /** `fn` gets a point of the flat sheet (its middle is 0, 0) and puts it where it is now. */
  shape(fn: (x: number, y: number, p: THREE.Vector3) => void): void {
    const { flat, p, cols, rows } = this;
    const pos = this.geometry.attributes.position as THREE.BufferAttribute;
    const nor = this.geometry.attributes.normal as THREE.BufferAttribute;
    const a = pos.array as Float32Array;
    for (let i = 0; i < flat.length; i += 3) {
      p.set(flat[i], flat[i + 1], 0);
      fn(flat[i], flat[i + 1], p);
      a[i] = p.x;
      a[i + 1] = p.y;
      a[i + 2] = p.z;
    }
    // the normals, from the neighbours in both directions
    const n = nor.array as Float32Array;
    const row = (cols + 1) * 3;
    for (let r = 0; r <= rows; r++) {
      for (let c = 0; c <= cols; c++) {
        const i = r * row + c * 3;
        const [l, e] = [c ? i - 3 : i, c < cols ? i + 3 : i];
        const [u, d] = [r ? i - row : i, r < rows ? i + row : i];
        const [ax, ay, az] = [a[e] - a[l], a[e + 1] - a[l + 1], a[e + 2] - a[l + 2]];
        const [bx, by, bz] = [a[u] - a[d], a[u + 1] - a[d + 1], a[u + 2] - a[d + 2]];
        const [nx, ny, nz] = [ay * bz - az * by, az * bx - ax * bz, ax * by - ay * bx];
        const len = Math.hypot(nx, ny, nz) || 1;
        n[i] = nx / len;
        n[i + 1] = ny / len;
        n[i + 2] = nz / len;
      }
    }
    pos.needsUpdate = nor.needsUpdate = true;
  }
}
