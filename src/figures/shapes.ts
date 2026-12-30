import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Small modelling kit for the figures: every piece is painted with vertex
//  colours and collected in a Bag, which merges them into one mesh per
//  material. A whole figure is then about ten draw calls.
// ─────────────────────────────────────────────────────────────────────────────

export type V3 = [number, number, number];
export type Paint = THREE.ColorRepresentation | ((x: number, y: number, z: number, out: THREE.Color) => void);
export type Kind = 'cloth' | 'skin' | 'metal' | 'glow';

const tmpC = new THREE.Color();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

/**
 * A mirrored piece (a negative scale) has all its triangles the wrong way round:
 * one would look straight through the front and see the back from the inside.
 * This puts them right. (For geometry without an index.)
 */
export function turnTriangles(g: THREE.BufferGeometry): THREE.BufferGeometry {
  for (const a of Object.values(g.attributes) as THREE.BufferAttribute[]) {
    const n = a.itemSize;
    const v = a.array;
    for (let i = 0; i + 2 < a.count; i += 3) for (let k = 0; k < n; k++) {
      const [p, q] = [(i + 1) * n + k, (i + 2) * n + k];
      const keep = v[p];
      v[p] = v[q];
      v[q] = keep;
    }
  }
  return g;
}

export class Bag {
  private parts = new Map<Kind, THREE.BufferGeometry[]>();

  /** Add a piece: its geometry (used up), paint, place, turn and size. The paint function sees the finished position. */
  add(geo: THREE.BufferGeometry, paint: Paint, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1, kind: Kind = 'cloth'): this {
    const g = geo.index ? geo.toNonIndexed() : geo;
    if (g !== geo) geo.dispose();
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    tmpM.compose(new THREE.Vector3(...pos), tmpQ.setFromEuler(tmpE.set(...rot)), new THREE.Vector3(...s));
    g.applyMatrix4(tmpM);
    for (const name of Object.keys(g.attributes)) if (name !== 'position' && name !== 'normal') g.deleteAttribute(name);
    if (tmpM.determinant() < 0) turnTriangles(g);
    const p = g.attributes.position as THREE.BufferAttribute;
    const col = new Float32Array(p.count * 3);
    if (typeof paint === 'function') {
      for (let i = 0; i < p.count; i++) {
        paint(p.getX(i), p.getY(i), p.getZ(i), tmpC);
        col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
      }
    } else {
      tmpC.set(paint);
      for (let i = 0; i < p.count; i++) col.set([tmpC.r, tmpC.g, tmpC.b], i * 3);
    }
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    const list = this.parts.get(kind);
    if (list) list.push(g);
    else this.parts.set(kind, [g]);
    return this;
  }

  /** The finished meshes, one per material used. */
  build(material: (kind: Kind) => THREE.Material): THREE.Mesh[] {
    const out: THREE.Mesh[] = [];
    for (const [kind, list] of this.parts) {
      const g = mergeGeometries(list);
      for (const x of list) x.dispose();
      out.push(new THREE.Mesh(g, material(kind)));
    }
    this.parts.clear();
    return out;
  }
}

export const ball = (r: number, w = 20, h = 14): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h);
export const cone = (r: number, h: number, seg = 20): THREE.BufferGeometry => new THREE.ConeGeometry(r, h, seg);
export const cyl = (r0: number, r1: number, h: number, seg = 22, open = false): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, h, seg, 1, open);
export const ring = (r: number, tube: number, seg = 28, sides = 10): THREE.BufferGeometry => new THREE.TorusGeometry(r, tube, sides, seg);
export const pill = (r: number, len: number, seg = 14): THREE.BufferGeometry => new THREE.CapsuleGeometry(r, len, 6, seg);
/** The top part of a ball, down to `angle` (radians from the top). */
export const dome = (r: number, angle: number, w = 28, h = 12): THREE.BufferGeometry => new THREE.SphereGeometry(r, w, h, 0, Math.PI * 2, 0, angle);
export const turned = (pts: [number, number][], seg = 28): THREE.BufferGeometry => new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(Math.max(0.0001, x), y)), seg);

/** A bent, tapering tube through the points (horns, tails, locks of hair, droopy hats). */
export function taper(points: V3[], radii: number[], sides = 12, rings = 18): THREE.BufferGeometry {
  const curve = new THREE.CatmullRomCurve3(points.map((p) => new THREE.Vector3(...p)));
  const frames = curve.computeFrenetFrames(rings, false);
  const pos: number[] = [];
  const idx: number[] = [];
  const at = new THREE.Vector3();
  for (let i = 0; i <= rings; i++) {
    const t = i / rings;
    curve.getPointAt(t, at);
    const f = t * (radii.length - 1);
    const k = Math.min(radii.length - 2, Math.floor(f));
    const r = THREE.MathUtils.lerp(radii[k], radii[k + 1], f - k);
    for (let j = 0; j < sides; j++) {
      const a = (j / sides) * Math.PI * 2;
      const n = frames.normals[i];
      const b = frames.binormals[i];
      pos.push(at.x + (n.x * Math.cos(a) + b.x * Math.sin(a)) * r, at.y + (n.y * Math.cos(a) + b.y * Math.sin(a)) * r, at.z + (n.z * Math.cos(a) + b.z * Math.sin(a)) * r);
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < sides; j++) {
      const a = i * sides + j;
      const b = i * sides + ((j + 1) % sides);
      idx.push(a, b, a + sides, b, b + sides, a + sides);
    }
  }
  for (const [ringNo, dir] of [[0, 1], [rings, -1]] as const) {
    const c = pos.length / 3;
    curve.getPointAt(ringNo / rings, at);
    pos.push(at.x, at.y, at.z);
    for (let j = 0; j < sides; j++) {
      const a = ringNo * sides + j;
      const b = ringNo * sides + ((j + 1) % sides);
      if (dir > 0) idx.push(c, b, a);
      else idx.push(c, a, b);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A flat shape with some thickness and rounded edges (stars, wings, emblems). */
export function plate(draw: (s: THREE.Shape) => void, depth: number, bevel = 0.012): THREE.BufferGeometry {
  const s = new THREE.Shape();
  draw(s);
  const g = new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2, curveSegments: 14 });
  g.translate(0, 0, -depth / 2);
  return g;
}

export function star(s: THREE.Shape, r: number, inner = 0.45, points = 5): void {
  for (let i = 0; i <= points * 2; i++) {
    const a = (i / (points * 2)) * Math.PI * 2 + Math.PI / 2;
    const q = i % 2 === 0 ? r : r * inner;
    if (i === 0) s.moveTo(Math.cos(a) * q, Math.sin(a) * q);
    else s.lineTo(Math.cos(a) * q, Math.sin(a) * q);
  }
}
