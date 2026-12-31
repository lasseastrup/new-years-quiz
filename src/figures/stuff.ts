import * as THREE from 'three';
import { NOISE3 } from '../engine/gfx/fur.ts';
import { MAT_NOISE } from '../engine/gfx/materials.ts';
import { BUMP, SLOPES } from '../engine/gfx/surface.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT THE FIGURES ARE MADE OF
//
//  A Model collects pieces and turns them into ONE mesh with ONE material, no
//  matter whether they are knitted, sewn, forged or baked: every point knows
//  what it's made of, and the shader works out stitches, threads, sequins and
//  scales from that. So a figure can have a hundred little details and still
//  be only a dozen things to draw.
//
//    const m = new Model();
//    m.add(tube(…), '#ff0000', 'knit');                                  // a sleeve
//    m.add(ball(0.1), gold, 'gold', [0, 1, 0]);                          // a button
//    m.add(torso, blue, { of: 'cotton', print: 'dots', ink: '#ffffff', size: 0.1 });
//    group.add(m.mesh(material));
// ─────────────────────────────────────────────────────────────────────────────

export type V3 = [number, number, number];
export type Paint = THREE.ColorRepresentation | ((x: number, y: number, z: number, out: THREE.Color) => void);

/** Pattern, roughness, metal, varnish, and how many cells of the pattern there are per unit. */
interface Def {
  grain: number;
  rough: number;
  metal?: number;
  coat?: number;
  per?: number;
}

const G = {
  none: 0, cotton: 1, knit: 2, rib: 3, denim: 4, velvet: 5, leather: 6, sequin: 7, skin: 8, felt: 9, straw: 10, wood: 11,
  cake: 12, hammered: 13, mail: 14, scales: 15, glitter: 16, glow: 17, hair: 18, brushed: 19, bone: 20, gem: 21, satin: 22, paper: 23,
} as const;

export const STUFF = {
  skin: { grain: G.skin, rough: 0.52 },
  cotton: { grain: G.cotton, rough: 0.86, per: 95 },
  knit: { grain: G.knit, rough: 0.92, per: 24 },
  rib: { grain: G.rib, rough: 0.92, per: 26 },
  denim: { grain: G.denim, rough: 0.85, per: 75 },
  velvet: { grain: G.velvet, rough: 0.95 },
  satin: { grain: G.satin, rough: 0.34 },
  felt: { grain: G.felt, rough: 0.96 },
  leather: { grain: G.leather, rough: 0.5, coat: 0.35 },
  patent: { grain: G.none, rough: 0.3, coat: 1 },
  plastic: { grain: G.none, rough: 0.38, coat: 0.7 },
  rubber: { grain: G.none, rough: 0.72 },
  matt: { grain: G.none, rough: 0.82 },
  paper: { grain: G.paper, rough: 0.8 },
  sequin: { grain: G.sequin, rough: 0.26, metal: 0.85, per: 25 },
  glitter: { grain: G.glitter, rough: 0.4, metal: 0.35, coat: 0.6, per: 90 },
  gold: { grain: G.none, rough: 0.2, metal: 1, coat: 0.3 },
  steel: { grain: G.brushed, rough: 0.27, metal: 1 },
  hammered: { grain: G.hammered, rough: 0.3, metal: 1 },
  mail: { grain: G.mail, rough: 0.42, metal: 0.9, per: 20 },
  scales: { grain: G.scales, rough: 0.55, coat: 0.25, per: 13 },
  straw: { grain: G.straw, rough: 0.8, per: 20 },
  wood: { grain: G.wood, rough: 0.6, coat: 0.25 },
  cake: { grain: G.cake, rough: 0.88 },
  icing: { grain: G.none, rough: 0.24, coat: 0.8 },
  bone: { grain: G.bone, rough: 0.42, coat: 0.4 },
  gem: { grain: G.gem, rough: 0.08, coat: 1 },
  glow: { grain: G.glow, rough: 1 },
  hair: { grain: G.hair, rough: 0.6 },
} as const satisfies Record<string, Def>;
export type Stuff = keyof typeof STUFF;

const PRINTS = ['none', 'stripes', 'dots', 'diamonds', 'tartan', 'pinstripes', 'spiral', 'stars', 'zigzag', 'checks', 'confetti'] as const;
export type Print = (typeof PRINTS)[number];

export interface Made {
  of: Stuff;
  /** Something printed on it (or knitted into it) in another colour, and how big it is in units. */
  print?: Print;
  ink?: THREE.ColorRepresentation;
  size?: number;
  /** The print is made of gold thread. */
  shiny?: boolean;
  /** Other than usual for the stuff. */
  rough?: number;
  coat?: number;
  metal?: number;
  /** Finer (2) or coarser (0.5) stitches than usual. */
  fine?: number;
}

const tmpC = new THREE.Color();
const tmpM = new THREE.Matrix4();
const tmpN = new THREE.Matrix3();
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpE = new THREE.Euler();

/** What a loose part needs to know to move: the time, how fast the figure goes, and which way things swing (angles). */
export interface Wind {
  t: number;
  dt: number;
  speed: number;
  x: number;
  z: number;
  /** The figure sits in something, with a back behind it. */
  sits: boolean;
}
/** Something that moves by itself (a propeller, a pigtail, a flame), or that isn't made of ordinary stuff. */
export interface Part {
  model: Model;
  at: V3;
  rot?: V3;
  move?: (o: THREE.Object3D, w: Wind) => void;
  /** 'glass' = one can see through it, 'beam' = nothing but light. */
  as?: 'glass' | 'beam';
}

/** r, g and b in one number (sRGB, 8 bits each). */
const pack = (c: THREE.ColorRepresentation): number => tmpC.set(c).getHex();

/** The joints a point hangs on, and how much it follows each of them: [joint, share, joint, share]. */
export type Hold = number | ((x: number, y: number, z: number) => readonly [number, number, number, number]);

interface Piece {
  pos: Float32Array;
  nor: Float32Array;
  col: Float32Array;
  pat: Float32Array;
  bone: Uint8Array | null;
  load: Float32Array | null;
  surf: [number, number, number, number];
  print: [number, number, number];
  /** Hair: which way the strand goes at each point. */
  strand: Float32Array | null;
  idx: ArrayLike<number>;
}

export class Model {
  private pieces: Piece[] = [];
  private hold: Hold | null = null;

  /** What is added from here on hangs on this joint (the numbers are the skeleton's; the pieces are made in the joint's own space). */
  on(hold: Hold): this {
    this.hold = hold;
    return this;
  }

  get empty(): boolean {
    return !this.pieces.length;
  }

  /** Add a piece: its shape (used up), colour, stuff, place, turn and size. The paint function sees the finished position. */
  add(geo: THREE.BufferGeometry, paint: Paint, made: Stuff | Made = 'cotton', at: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], scale: V3 | number = 1): this {
    const m: Made = typeof made === 'string' ? { of: made } : made;
    const def: Def = STUFF[m.of];
    const { pos, nor, pat, idx, around } = open(geo);
    const n = pos.length / 3;
    // the pattern goes a whole number of times round
    let per = m.size ?? 1;
    if (!geo.userData.raw) {
      const cols = Math.max(1, Math.round(around * (def.per ?? 40) * (m.fine ?? 1)));
      for (let i = 0; i < n * 2; i++) pat[i] *= cols;
      per = Math.max(1, Math.round(around / (m.size ?? 0.16))) / cols;
    }
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    tmpM.compose(new THREE.Vector3(...at), tmpQ.setFromEuler(tmpE.set(...rot)), new THREE.Vector3(...s));
    tmpN.getNormalMatrix(tmpM);
    const col = new Float32Array(n * 3);
    if (typeof paint !== 'function') tmpC.set(paint);
    for (let i = 0; i < n; i++) {
      tmpV.fromArray(pos, i * 3).applyMatrix4(tmpM).toArray(pos, i * 3);
      if (typeof paint === 'function') paint(tmpV.x, tmpV.y, tmpV.z, tmpC);
      col[i * 3] = tmpC.r;
      col[i * 3 + 1] = tmpC.g;
      col[i * 3 + 2] = tmpC.b;
      tmpV.fromArray(nor, i * 3).applyMatrix3(tmpN).normalize().toArray(nor, i * 3);
    }
    const flip = s[0] * s[1] * s[2] < 0;
    let index = idx;
    if (flip) {
      const f = new Uint32Array(idx.length);
      for (let i = 0; i < idx.length; i += 3) {
        f[i] = idx[i];
        f[i + 1] = idx[i + 2];
        f[i + 2] = idx[i + 1];
      }
      index = f;
    }
    this.pieces.push({
      pos, nor, col, pat, ...this.grip(pos), idx: index,
      strand: m.of === 'hair' ? strands(pos, pat, idx) : null,
      surf: [def.grain, m.rough ?? def.rough, m.metal ?? def.metal ?? 0, m.coat ?? def.coat ?? 0],
      print: [PRINTS.indexOf(m.print ?? 'none') + (m.shiny ? 16 : 0), per, m.ink === undefined ? 0 : pack(m.ink)],
    });
    geo.dispose();
    return this;
  }

  /** Which joints these points follow. */
  private grip(pos: Float32Array): { bone: Uint8Array | null; load: Float32Array | null } {
    if (this.hold === null) return { bone: null, load: null };
    const n = pos.length / 3;
    const bone = new Uint8Array(n * 4);
    const load = new Float32Array(n * 4);
    for (let i = 0; i < n; i++) {
      const h = typeof this.hold === 'number' ? ([this.hold, 1, 0, 0] as const) : this.hold(pos[i * 3], pos[i * 3 + 1], pos[i * 3 + 2]);
      bone[i * 4] = h[0];
      bone[i * 4 + 1] = h[2];
      load[i * 4] = h[1];
      load[i * 4 + 1] = h[3];
    }
    return { bone, load };
  }

  /** All the pieces of another one – as they are, or placed, turned and made bigger. (The other one can be used again.) */
  take(other: Model, at?: V3, rot: V3 = [0, 0, 0], scale = 1): this {
    if (!at) {
      this.pieces.push(...other.pieces);
      return this;
    }
    tmpM.compose(new THREE.Vector3(...at), tmpQ.setFromEuler(tmpE.set(...rot)), new THREE.Vector3(scale, scale, scale));
    const q = tmpQ.clone();
    for (const p of other.pieces) {
      const pos = p.pos.slice();
      const nor = p.nor.slice();
      const strand = p.strand ? p.strand.slice() : null;
      for (let i = 0; i < pos.length; i += 3) {
        tmpV.fromArray(pos, i).applyMatrix4(tmpM).toArray(pos, i);
        tmpV.fromArray(nor, i).applyQuaternion(q).toArray(nor, i);
        if (strand) tmpV.fromArray(strand, i).applyQuaternion(q).toArray(strand, i);
      }
      this.pieces.push({ ...p, pos, nor, strand, ...this.grip(pos) });
    }
    return this;
  }

  /** Everything so far, once more on the other side. */
  mirror(): this {
    for (const p of [...this.pieces]) {
      const pos = p.pos.slice();
      const nor = p.nor.slice();
      for (let i = 0; i < pos.length; i += 3) {
        pos[i] *= -1;
        nor[i] *= -1;
      }
      const idx = new Uint32Array(p.idx.length);
      for (let i = 0; i < idx.length; i += 3) {
        idx[i] = p.idx[i];
        idx[i + 1] = p.idx[i + 2];
        idx[i + 2] = p.idx[i + 1];
      }
      this.pieces.push({ ...p, pos, nor, idx });
    }
    return this;
  }

  /** Darken (or colour) what has been added so far, point by point: shade under a chin, dirt on the knees. */
  shade(fn: (x: number, y: number, z: number, c: THREE.Color) => void): this {
    for (const p of this.pieces) {
      for (let i = 0; i < p.pos.length; i += 3) {
        tmpC.setRGB(p.col[i], p.col[i + 1], p.col[i + 2]);
        fn(p.pos[i], p.pos[i + 1], p.pos[i + 2], tmpC);
        p.col[i] = tmpC.r;
        p.col[i + 1] = tmpC.g;
        p.col[i + 2] = tmpC.b;
      }
    }
    return this;
  }

  /** Move, bend or squash everything that has been added so far. (The surface keeps the way it faces, so only a little.) */
  bend(fn: (v: THREE.Vector3) => void): this {
    for (const p of this.pieces) {
      for (let i = 0; i < p.pos.length; i += 3) {
        tmpV.fromArray(p.pos, i);
        fn(tmpV);
        tmpV.toArray(p.pos, i);
      }
    }
    return this;
  }

  geometry(): THREE.BufferGeometry {
    let n = 0;
    let q = 0;
    for (const p of this.pieces) {
      n += p.pos.length / 3;
      q += p.idx.length;
    }
    const pos = new Float32Array(n * 3);
    const nor = new Float32Array(n * 3);
    const col = new Float32Array(n * 3);
    const pat = new Float32Array(n * 2);
    const surf = new Float32Array(n * 4);
    const print = new Float32Array(n * 3);
    const idx = new Uint32Array(q);
    const jointed = this.pieces.some((p) => p.bone);
    const bone = new Uint8Array(jointed ? n * 4 : 0);
    const load = new Float32Array(jointed ? n * 4 : 0);
    let at = 0;
    let k = 0;
    for (const p of this.pieces) {
      pos.set(p.pos, at * 3);
      nor.set(p.nor, at * 3);
      col.set(p.col, at * 3);
      pat.set(p.pat, at * 2);
      const c = p.pos.length / 3;
      if (p.bone && p.load) {
        bone.set(p.bone, at * 4);
        load.set(p.load, at * 4);
      } else if (jointed) for (let i = 0; i < c; i++) load[(at + i) * 4] = 1;
      for (let i = 0; i < c; i++) {
        surf.set(p.surf, (at + i) * 4);
        if (!p.strand) print.set(p.print, (at + i) * 3);
      }
      if (p.strand) print.set(p.strand, at * 3);
      for (let i = 0; i < p.idx.length; i++) idx[k + i] = p.idx[i] + at;
      at += c;
      k += p.idx.length;
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('aPat', new THREE.BufferAttribute(pat, 2));
    g.setAttribute('aSurf', new THREE.BufferAttribute(surf, 4));
    g.setAttribute('aPrint', new THREE.BufferAttribute(print, 3));
    if (jointed) {
      g.setAttribute('skinIndex', new THREE.BufferAttribute(bone, 4));
      g.setAttribute('skinWeight', new THREE.BufferAttribute(load, 4));
    }
    g.setIndex(new THREE.BufferAttribute(n > 65535 ? idx : new Uint16Array(idx), 1));
    return g;
  }
}

/** The direction in which the second number of the pattern grows, at every point. */
function strands(pos: Float32Array, pat: Float32Array, idx: ArrayLike<number>): Float32Array {
  const out = new Float32Array(pos.length);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
    const [u1, v1, u2, v2] = [pat[b * 2] - pat[a * 2], pat[b * 2 + 1] - pat[a * 2 + 1], pat[c * 2] - pat[a * 2], pat[c * 2 + 1] - pat[a * 2 + 1]];
    const det = u1 * v2 - u2 * v1;
    if (Math.abs(det) < 1e-9) continue;
    const s = Math.sign(det);
    for (let k = 0; k < 3; k++) {
      const t = ((pos[c * 3 + k] - pos[a * 3 + k]) * u1 - (pos[b * 3 + k] - pos[a * 3 + k]) * u2) * s;
      out[a * 3 + k] += t;
      out[b * 3 + k] += t;
      out[c * 3 + k] += t;
    }
  }
  for (let i = 0; i < out.length; i += 3) {
    const l = Math.hypot(out[i], out[i + 1], out[i + 2]) || 1;
    for (let k = 0; k < 3; k++) out[i + k] /= l;
  }
  return out;
}

/**
 * The raw numbers of a shape, and where each point is in its pattern: `pat` is how far round (0–1) and how far
 * along (in the same measure), `around` how long it is all the way round.
 */
function open(geo: THREE.BufferGeometry): { pos: Float32Array; nor: Float32Array; pat: Float32Array; idx: ArrayLike<number>; around: number } {
  if (!geo.attributes.normal) geo.computeVertexNormals();
  let pos = Float32Array.from(geo.attributes.position.array);
  let nor = Float32Array.from(geo.attributes.normal.array);
  const n = pos.length / 3;
  let idx: ArrayLike<number> = geo.index ? geo.index.array : Uint32Array.from({ length: n }, (_, i) => i);
  const own = geo.attributes.pat ?? geo.attributes.uv;
  if (geo.userData.raw) return { pos, nor, pat: Float32Array.from(own.array), idx, around: 1 };
  if (own) {
    // how long is one round, and one length?
    const uv = own.array;
    let [au, av, nu, nv] = [0, 0, 0, 0];
    const step = Math.max(1, Math.floor(idx.length / 900)) * 3;
    for (let i = 0; i + 2 < idx.length; i += step) {
      const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
      const e1 = [pos[b * 3] - pos[a * 3], pos[b * 3 + 1] - pos[a * 3 + 1], pos[b * 3 + 2] - pos[a * 3 + 2]];
      const e2 = [pos[c * 3] - pos[a * 3], pos[c * 3 + 1] - pos[a * 3 + 1], pos[c * 3 + 2] - pos[a * 3 + 2]];
      const [u1, v1, u2, v2] = [uv[b * 2] - uv[a * 2], uv[b * 2 + 1] - uv[a * 2 + 1], uv[c * 2] - uv[a * 2], uv[c * 2 + 1] - uv[a * 2 + 1]];
      const det = u1 * v2 - u2 * v1;
      if (Math.abs(det) < 1e-9) continue;
      au += Math.hypot(e1[0] * v2 - e2[0] * v1, e1[1] * v2 - e2[1] * v1, e1[2] * v2 - e2[2] * v1) / Math.abs(det);
      av += Math.hypot(e2[0] * u1 - e1[0] * u2, e2[1] * u1 - e1[1] * u2, e2[2] * u1 - e1[2] * u2) / Math.abs(det);
      nu++;
      nv++;
    }
    const around = nu ? au / nu : 1;
    const ratio = nv ? av / nv / around : 1;
    const pat = new Float32Array(n * 2);
    for (let i = 0; i < n; i++) {
      pat[i * 2] = uv[i * 2];
      pat[i * 2 + 1] = uv[i * 2 + 1] * ratio;
    }
    return { pos, nor, pat, idx, around };
  }
  // a lump of clay: round its own upright axis
  let far = 0;
  const u = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const [x, z] = [pos[i * 3], pos[i * 3 + 2]];
    far += Math.hypot(x, z);
    u[i] = Math.atan2(x, z) / (Math.PI * 2) + 0.5;
  }
  const around = Math.max(0.05, (far / n) * Math.PI * 2 * 1.12);
  // where the round closes, the points are there twice: once as 0 and once as 1
  const again = new Map<number, number>();
  const extra: number[] = [];
  const out = Uint32Array.from(idx);
  const sewn = new Map<number, [number, number]>();
  for (let i = 0; i < out.length; i += 3) {
    const t = [out[i], out[i + 1], out[i + 2]];
    if (geo.userData.sleeves) {
      // The beginning of an arm: here the pattern goes round the arm, as on the sleeve that comes next. (Round the body
      // it would be pulled out into long stripes on top of the shoulder.) Where the two meet there's a seam.
      const mid = (a: number) => (pos[t[0] * 3 + a] + pos[t[1] * 3 + a] + pos[t[2] * 3 + a]) / 3;
      const side = Math.sign(mid(0));
      if (Math.abs(mid(0)) > 0.2 + 0.35 * Math.max(0, 1.45 - mid(1))) {
        const at = t.map((p) => {
          // (the arm's own direction: from the chest, outwards and a little up)
          const [x, y, z] = [pos[p * 3] * side - 0.17, pos[p * 3 + 1] - 1.265, pos[p * 3 + 2]];
          return [Math.atan2(z, y * 0.96 - x * 0.28), x * 0.96 + y * 0.28];
        });
        const over = Math.max(...at.map((a) => a[0])) - Math.min(...at.map((a) => a[0])) > Math.PI;
        t.forEach((p, k) => {
          const more = over && at[k][0] < 0;
          const key = p * 4 + (side > 0 ? 1 : 0) + (more ? 2 : 0);
          let q = again.get(-1 - key);
          if (q === undefined) {
            q = n + extra.length;
            extra.push(p);
            again.set(-1 - key, q);
            sewn.set(q, [(at[k][0] + (more ? Math.PI * 2 : 0)) * 0.14 / around, -at[k][1] / around]);
          }
          out[i + k] = q;
        });
        continue;
      }
    }
    const us = t.map((p) => u[p]);
    if (Math.max(...us) - Math.min(...us) < 0.5) continue;
    t.forEach((p, k) => {
      if (us[k] > 0.5) return;
      let q = again.get(p);
      if (q === undefined) {
        q = n + extra.length;
        extra.push(p);
        again.set(p, q);
      }
      out[i + k] = q;
    });
  }
  idx = out;
  const total = n + extra.length;
  const pat = new Float32Array(total * 2);
  const [p2, n2] = [new Float32Array(total * 3), new Float32Array(total * 3)];
  p2.set(pos);
  n2.set(nor);
  extra.forEach((p, k) => {
    for (let x = 0; x < 3; x++) {
      p2[(n + k) * 3 + x] = pos[p * 3 + x];
      n2[(n + k) * 3 + x] = nor[p * 3 + x];
    }
  });
  for (let i = 0; i < total; i++) {
    const p = i < n ? i : extra[i - n];
    const s = sewn.get(i);
    pat[i * 2] = s ? s[0] : u[p] + (i < n ? 0 : 1);
    pat[i * 2 + 1] = s ? s[1] : pos[p * 3 + 1] / around;
  }
  pos = p2;
  nor = n2;
  return { pos, nor, pat, idx, around };
}

// ───────────────────────────── the material ─────────────────────────────

/** Skin is never black in the shade: light goes a little way into it, and comes out again red. */
export const SKIN_GLOW = /* glsl */ `
  vec3 skinGlow(vec3 color, vec3 diffuseLight, float ndv, float up, vec3 rim) {
    float light = clamp(dot(diffuseLight, vec3(0.3, 0.5, 0.2)) / max(0.04, dot(color, vec3(0.3, 0.5, 0.2))), 0.0, 2.2);
    float f = pow(1.0 - ndv, 2.4);
    float shade = 1.0 - smoothstep(0.0, 0.75, light);
    return color * (vec3(0.17, 0.142, 0.128) + vec3(0.13, 0.055, 0.035) * shade + vec3(0.42, 0.2, 0.15) * f * light) + rim * f * up * 0.5;
  }
`;

const VERT_HEAD = /* glsl */ `
  #include <common>
  attribute vec2 aPat; attribute vec4 aSurf; attribute vec3 aPrint;
  varying vec2 vPat; varying vec3 vObj; varying vec3 vStrand;
  flat varying vec4 vSurf; flat varying vec3 vInk; flat varying vec2 vPrint;
`;
const VERT_BODY = /* glsl */ `
  #include <begin_vertex>
  vPat = aPat; vObj = position; vSurf = aSurf;
  bool isHair = abs(aSurf.x - 18.0) < 0.5;
  // (hair has no print: there the three numbers are the way the strands go)
  vStrand = isHair ? normalMatrix * aPrint : vec3(0.0);
  vPrint = isHair ? vec2(0.0) : aPrint.xy;
  {
    float p = isHair ? 0.0 : aPrint.z;
    vec3 c = vec3(floor(p / 65536.0), floor(mod(p, 65536.0) / 256.0), mod(p, 256.0)) / 255.0;
    vInk = mix(pow((c + 0.055) / 1.055, vec3(2.4)), c / 12.92, vec3(lessThanEqual(c, vec3(0.04045))));
  }
`;
const FRAG_HEAD = /* glsl */ `
  #include <common>
  uniform vec3 uRim; uniform float uSpark; uniform int uSlopes;
  varying vec2 vPat; varying vec3 vObj; varying vec3 vStrand;
  flat varying vec4 vSurf; flat varying vec3 vInk; flat varying vec2 vPrint;
  vec3 gGlow = vec3(0.0);
  ${MAT_NOISE}
  ${NOISE3}
  ${BUMP}
  ${SKIN_GLOW}
  float inkIn(float d, float aa) { return 1.0 - smoothstep(-aa, aa, d); }
`;

/** Printed on (or knitted into) the colour. */
const PRINT = /* glsl */ `
  #include <color_fragment>
  int gId = int(vSurf.x + 0.5);
  float gInk = 0.0;
  {
    int kind = int(mod(vPrint.x, 16.0) + 0.5);
    if (kind > 0) {
      vec2 g = vPat * vPrint.y;
      // (knitted patterns follow the stitches)
      if (gId == 2 && kind != 10) g = (floor(vPat) + 0.5) * vPrint.y;
      vec2 w = fwidth(vPat * vPrint.y) + 1e-4;
      float aa = max(w.x, w.y);
      if (kind == 1) { float s = abs(fract(g.y) - 0.5) - 0.25; gInk = inkIn(s, w.y * 0.7); }
      else if (kind == 2) { vec2 c = vec2(g.x + 0.5 * mod(floor(g.y), 2.0), g.y); gInk = inkIn(length(fract(c) - 0.5) - 0.27, aa * 0.8); }
      else if (kind == 3) { vec2 c = vec2(g.x + g.y * 0.62, g.x - g.y * 0.62); float s = sin(3.14159 * c.x) * sin(3.14159 * c.y); gInk = smoothstep(-aa * 2.0, aa * 2.0, s); }
      else if (kind == 4) {
        vec2 a = abs(fract(g) - 0.5); vec2 b = 1.0 - smoothstep(vec2(0.2) - w, vec2(0.2) + w, a);
        vec2 l = 1.0 - smoothstep(vec2(0.02), vec2(0.02) + w * 1.5, abs(a - 0.36));
        gInk = (b.x + b.y) * 0.42 + max(l.x, l.y) * 0.4;
      }
      else if (kind == 5) { float s = abs(fract(g.x) - 0.5) - 0.09; gInk = inkIn(s, w.x); }
      else if (kind == 6) { float s = abs(fract(g.x + g.y) - 0.5) - 0.25; gInk = inkIn(s, aa); }
      else if (kind == 7) {
        vec2 c = vec2(g.x + 0.5 * mod(floor(g.y), 2.0), g.y); vec2 p = fract(c) - 0.5;
        float a = atan(p.x, p.y); float k = 6.28318 / 5.0; float q = abs(mod(a + k * 0.5, k) - k * 0.5);
        float r = 0.33 * 0.45 / (cos(q) * 0.45 + sin(q) * (1.0 - 0.45 * cos(k * 0.5)) / sin(k * 0.5));
        gInk = inkIn(length(p) - r, aa);
      }
      else if (kind == 8) { float z = abs(fract(g.x) - 0.5) * 0.9; float s = abs(fract(g.y + z) - 0.5) - 0.17; gInk = inkIn(s, aa); }
      else if (kind == 9) { vec2 s = sin(6.28318 * g); gInk = smoothstep(-aa * 3.0, aa * 3.0, s.x * s.y); }
      else if (kind == 10) {
        vec2 id = floor(g); vec2 r = vec2(mHash(id + 3.7), mHash(id + 9.1)); vec2 p = fract(g) - 0.5 - (r - 0.5) * 0.4;
        gInk = inkIn(length(p) - 0.13 - 0.1 * r.x, aa);
        float h = mHash(id + 21.0) * 6.0;
        vec3 hue = clamp(abs(mod(h + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
        diffuseColor.rgb = mix(diffuseColor.rgb, hue * hue, gInk);
        gInk = 0.0;
      }
      diffuseColor.rgb = mix(diffuseColor.rgb, vInk, clamp(gInk, 0.0, 1.0));
    }
  }
`;

/**
 * Threads, stitches, sequins, scales …: h = height (0–1), k = how deep, t = lighter or darker. The height is also worked
 * out one pixel to the right and one pixel up (see SLOPES): then stitches are round, and not made of small squares.
 */
const GRAIN = /* glsl */ `
  #include <normal_fragment_maps>
  roughnessFactor = vSurf.y;
  metalnessFactor = vSurf.z * metalness;
  if (vPrint.x > 15.5) { metalnessFactor = mix(metalnessFactor, 0.95, gInk); roughnessFactor = mix(roughnessFactor, 0.3, gInk); }
  {
    vec2 qx = dFdx(vPat); vec2 qy = dFdy(vPat); vec3 ox = dFdx(vObj); vec3 oy = dFdy(vObj);
    vec2 fw = abs(qx) + abs(qy);
    float fine = 1.0 - smoothstep(0.2, 0.52, max(fw.x, fw.y));
    float px = max(length(ox), length(oy));
    float h0 = 0.5; float k = 0.0; float t = 0.0; vec2 dh = vec2(0.0);
    #define nz(p, f) mix(0.5, mNoise3((p) * (f)), 1.0 - smoothstep(0.3, 0.8, px * (f)))
    for (int i = 0; i < uSlopes; i++) {
      bool first = i == 0;
      vec2 q = first ? vPat : vPat + (i == 1 ? qx : qy);
      vec3 o = first ? vObj : vObj + (i == 1 ? ox : oy);
      float h = 0.5;
      if (gId == 1) {
        fine = 1.0 - smoothstep(0.08, 0.26, max(fw.x, fw.y));
        vec2 s = sin(q * 6.28318);
        h = 0.5 + 0.5 * s.x * s.y * fine; k = 0.0009;
        if (first) t = (h - 0.5) * 0.07 + (nz(o, 7.0) - 0.5) * 0.09;
      } else if (gId == 2) {
        float u = abs(fract(q.x) - 0.5); float v = fract(q.y * 0.86 + u * 1.5) - 0.5;
        float leg = 1.0 - smoothstep(0.06, 0.29, abs(u - 0.25));
        h = mix(0.7, 0.18 + 0.82 * leg * sqrt(max(0.0, 1.0 - 2.5 * v * v)), fine); k = 0.0105;
        if (first) t = (h - 0.7) * 0.5 + (nz(o, 60.0) - 0.5) * 0.14;
      } else if (gId == 3) {
        h = mix(0.6, pow(max(0.0, 0.5 + 0.5 * cos(q.x * 6.28318)), 0.7), fine); k = 0.016;
        if (first) t = (h - 0.62) * 0.75 + (nz(o, 60.0) - 0.5) * 0.15;
      } else if (gId == 4) {
        h = mix(0.5, abs(fract(q.x + q.y) - 0.5) * 2.0, fine); k = 0.003;
        if (first) {
          float thread = mHash(floor(vec2(q.x + q.y, (q.x - q.y) * 0.5)));
          float worn = nz(o, 3.4);
          t = (h - 0.5) * 0.3 + (thread - 0.5) * 0.34 * fine + (worn - 0.5) * 0.55 + (nz(o * vec3(1.0, 0.18, 1.0), 40.0) - 0.5) * 0.22;
          diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.62, 0.72, 0.88), clamp(t, 0.0, 0.5) * 0.45);
        }
      } else if (gId == 5) {
        t = (nz(o, 5.0) - 0.5) * 0.3 + (nz(o, 70.0) - 0.5) * 0.16;
      } else if (gId == 6) {
        h = nz(o, 58.0) * 0.55 + nz(o + 4.0, 110.0) * 0.45; k = 0.0024;
        if (first) {
          t = (h - 0.5) * 0.24 + (nz(o, 6.0) - 0.5) * 0.2;
          roughnessFactor += (0.5 - h) * 0.25;
        }
      } else if (gId == 7 || gId == 16) {
        bool big = gId == 7;
        vec2 c = vec2(q.x + 0.5 * mod(floor(q.y * 1.12), 2.0), q.y * 1.12); vec2 id = floor(c); vec2 f = fract(c) - 0.5;
        vec3 r = vec3(mHash(id + 1.3), mHash(id + 7.7), mHash(id + 13.1));
        vec3 T = normalize(cross(normal, vec3(0.03, 1.0, 0.05))); vec3 B = cross(normal, T);
        f += big ? vec2(0.0) : (r.xy - 0.5) * 0.36;
        float disc = big ? 1.0 - smoothstep(0.42, 0.53, length(f)) : 1.0 - smoothstep(0.24, 0.36, length(f));
        vec3 n2 = normalize(normal + (T * (r.x - 0.5) + B * (r.y - 0.5)) * (big ? 1.0 : 1.7) * fine);
        // each one is a tiny mirror: now and then one of them catches a lamp
        vec3 V = normalize(vViewPosition);
        vec3 L = normalize(vec3(0.35, 0.8, 0.55));
        float hit = pow(max(dot(reflect(-V, n2), L), 0.0), big ? 26.0 : 60.0) * (big ? 1.0 : step(0.72, r.z));
        gGlow += (diffuseColor.rgb * 1.6 + 0.35) * hit * disc * (0.25 + 0.75 * fine) * (big ? 1.5 : 2.4) * uSpark;
        t = big ? (disc - 0.85) * 0.75 + (r.z - 0.5) * 0.4 * fine : (r.z - 0.35) * 0.55 * fine * disc;
        normal = big ? normalize(mix(normal, n2, 0.85)) : normalize(mix(normal, n2, 0.55 * disc));
        roughnessFactor = mix(roughnessFactor + 0.16, roughnessFactor, fine);
      } else if (gId == 8) {
        t = (nz(o, 34.0) - 0.5) * 0.05;
      } else if (gId == 9) {
        h = nz(o, 85.0) * 0.5 + nz(o + 3.0, 150.0) * 0.5; k = 0.0022;
        if (first) t = (h - 0.5) * 0.3 + (nz(o, 7.0) - 0.5) * 0.12;
      } else if (gId == 10) {
        vec2 c = floor(q); bool over = mod(c.x + c.y, 2.0) < 0.5; vec2 f = fract(q) - 0.5;
        float a = over ? f.x : f.y; float b = over ? f.y : f.x;
        h = mix(0.6, sqrt(max(0.0, 1.0 - 3.2 * a * a)) * (1.0 - 1.1 * b * b), fine); k = 0.012;
        t = (h - 0.65) * 0.8 + (mHash(c) - 0.5) * 0.3 * fine;
      } else if (gId == 11) {
        float a = nz(o * vec3(1.0, 0.1, 1.0), 26.0); float b = nz(o * vec3(1.0, 0.08, 1.0) + 9.0, 70.0);
        h = a * 0.6 + b * 0.4; k = 0.004; t = (h - 0.5) * 1.0;
      } else if (gId == 12) {
        float a = nz(o, 22.0); float b = nz(o + 6.0, 52.0);
        h = smoothstep(0.22, 0.6, a * 0.55 + b * 0.45); k = 0.014;
        if (first) t = (h - 0.7) * 0.7 + (nz(o, 5.0) - 0.5) * 0.4;
      } else if (gId == 13) {
        h = nz(o, 13.0); k = 0.034;
        if (first) {
          t = (nz(o, 30.0) - 0.5) * 0.25;
          roughnessFactor += (nz(o + 2.0, 24.0) - 0.4) * 0.25;
        }
      } else if (gId == 14) {
        vec2 c = vec2(q.x + 0.5 * mod(floor(q.y), 2.0), q.y); vec2 f = fract(c) - 0.5;
        float ring = 1.0 - smoothstep(0.03, 0.19, abs(length(f) - 0.34));
        h = mix(0.5, ring, fine); k = 0.02; t = mix(-0.25, (ring - 0.8) * 1.1, fine);
      } else if (gId == 15) {
        vec2 c = vec2(q.x + 0.5 * mod(floor(q.y), 2.0), q.y); vec2 f = fract(c) - vec2(0.5, 0.0);
        float edge = length(vec2(f.x, f.y * 0.62)) ;
        float d = smoothstep(0.62, 0.36, edge);
        h = mix(0.5, d * (1.0 - f.y * 0.5), fine); k = 0.02;
        t = mix(0.0, (d - 0.8) * 0.7 + (mHash(floor(c)) - 0.5) * 0.24, fine);
      } else if (gId == 17) {
        gGlow += diffuseColor.rgb * 1.9;
        diffuseColor.rgb *= 0.0;
      } else if (gId == 18) {
        float a = mNoise(vec2(q.x, q.y * 2.0)); float b = mNoise(vec2(q.x * 2.7 + 5.0, q.y * 3.5));
        h = mix(0.5, a * 0.6 + b * 0.4, fine); k = 0.02;
        t = (h - 0.5) * 0.95 + (q.y - 0.55) * 0.22;
      } else if (gId == 19) {
        h = nz(o * vec3(1.0, 0.07, 1.0), 90.0); k = 0.0012;
        if (first) {
          t = (h - 0.5) * 0.12;
          roughnessFactor += (nz(o, 9.0) - 0.5) * 0.22;
        }
      } else if (gId == 20) {
        float a = nz(o * vec3(1.0, 0.16, 1.0), 34.0); float b = sin(q.y * 5.0 + nz(o, 12.0) * 3.0);
        h = a * 0.7 + 0.15 + b * 0.15; k = 0.007; t = (h - 0.5) * 0.55;
      } else if (gId == 21) {
        gGlow += diffuseColor.rgb * (0.35 + 0.9 * pow(max(dot(normalize(vViewPosition), normal), 0.0), 3.0));
      } else if (gId == 22) {
        h = nz(o * vec3(1.0, 0.25, 1.0), 9.0); k = 0.012; t = (h - 0.5) * 0.12;
      } else if (gId == 23) {
        h = nz(o, 40.0); k = 0.002; t = (h - 0.5) * 0.12;
      }
      if (first) {
        diffuseColor.rgb *= 1.0 + t;
        h0 = h;
        // (skin, velvet, sequins and lamps have no height)
        if (k <= 0.0) break;
      } else if (i == 1) dh.x = h - h0;
      else dh.y = h - h0;
    }
    if (uSlopes < 3) dh = vec2(dFdx(h0), dFdy(h0));
    if (k > 0.0) normal = sBump(-vViewPosition, normal, dh * k * faceDirection);
  }
`;

/** How much light the edge of it catches: wool and velvet a lot, plastic hardly any. */
const SHINE = /* glsl */ `
  {
    vec3 V = normalize(vViewPosition);
    float ndv = clamp(dot(V, normal), 0.0, 1.0);
    float up = 0.45 + 0.55 * clamp((vec4(normal, 0.0) * viewMatrix).y, 0.0, 1.0);
    float light = dot(totalDiffuse, vec3(0.3, 0.5, 0.2)) / max(0.04, dot(diffuseColor.rgb, vec3(0.3, 0.5, 0.2)));
    light = clamp(light, 0.0, 2.2);
    if (gId == 8) {
      outgoingLight += skinGlow(diffuseColor.rgb, totalDiffuse, ndv, up, uRim);
    } else if (gId == 18) {
      // a band of light across the hair, that moves when the head does
      vec3 T = normalize(vStrand - normal * dot(vStrand, normal) + vec3(1e-5));
      vec3 L = normalize((viewMatrix * vec4(0.15, 1.0, 0.35, 0.0)).xyz);
      vec3 H = normalize(L + V);
      float jag = mNoise(vec2(vPat.x * 1.3, 0.0)) - 0.5;
      float a = dot(normalize(T + normal * jag * 0.22), H);
      float s1 = pow(max(0.0, 1.0 - a * a), 90.0); float s2 = pow(max(0.0, 1.0 - (a + 0.16) * (a + 0.16)), 22.0);
      float face = smoothstep(-0.1, 0.55, dot(normal, H));
      outgoingLight += (vec3(0.5) + diffuseColor.rgb) * s1 * face * 0.34 * light;
      outgoingLight += diffuseColor.rgb * s2 * face * 0.75 * light;
      outgoingLight += (uRim * 0.5 + diffuseColor.rgb * 0.5) * pow(1.0 - ndv, 2.6) * up * 0.8;
    } else {
      float soft = gId == 5 ? 1.05 : gId == 9 || gId == 2 || gId == 3 ? 0.85 : gId == 1 || gId == 4 ? 0.5 : gId == 22 ? 0.7 : gId == 17 ? 0.0 : 0.28;
      float f = pow(1.0 - ndv, gId == 5 ? 1.7 : 2.6);
      outgoingLight += (uRim * (0.35 + 0.65 * diffuseColor.rgb) + diffuseColor.rgb * light * 0.9 * soft) * f * up * soft;
      outgoingLight += diffuseColor.rgb * 0.05;
    }
    outgoingLight += gGlow;
  }
  #include <opaque_fragment>
`;

/** The one material all of a figure's solid parts are made with. */
export function stuffMaterial(): THREE.MeshPhysicalMaterial {
  // (the three numbers are what each piece's own are multiplied by)
  const m = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 1, metalness: 1, clearcoat: 1, clearcoatRoughness: 0.12 });
  const rim = new THREE.Color('#d8e6ff').multiplyScalar(0.42);
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: rim };
    s.uniforms.uSpark = { value: 1 };
    s.uniforms.uSlopes = SLOPES;
    s.vertexShader = s.vertexShader.replace('#include <common>', VERT_HEAD).replace('#include <begin_vertex>', VERT_BODY);
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', FRAG_HEAD)
      .replace('#include <color_fragment>', PRINT)
      .replace('#include <normal_fragment_maps>', GRAIN)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nmaterial.clearcoat *= vSurf.w;')
      .replace('#include <opaque_fragment>', SHINE);
  };
  m.customProgramCacheKey = () => 'figure-stuff';
  return m;
}
