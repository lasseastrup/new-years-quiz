import * as THREE from 'three';
import { FARVEL_TEKST as T } from '../../content/farvel.ts';
import { fontsReady } from '../../engine/fonts.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { lerp } from '../../engine/util.ts';
import { cyl, ring } from '../../figures/shapes.ts';
import { LIGHT } from '../../games/final/bulbs.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';
import { FLOOR } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE FUSE, and what's at the other end of it. It's a long one, and somebody has
//  laid it out on the stage so that it spells the new year: the spark writes the
//  number in gold, goes round behind everybody, and ends in a wooden box.
// ─────────────────────────────────────────────────────────────────────────────

type P = [number, number];
/**
 * Digits written without lifting the pen, in a box one wide and one high. Each
 * list is one smooth stroke, and where one ends and the next begins there's a corner.
 */
const PEN: Record<string, P[][]> = {
  0: [[[0.5, 0], [0.12, 0.17], [0, 0.5], [0.12, 0.83], [0.5, 1], [0.88, 0.83], [1, 0.5], [0.88, 0.17], [0.5, 0]]],
  1: [[[0.12, 0.72], [0.4, 0.84], [0.6, 1]], [[0.6, 1], [0.6, 0]]],
  2: [[[0.02, 0.72], [0.14, 0.92], [0.5, 1], [0.86, 0.92], [0.98, 0.7], [0.8, 0.44], [0.4, 0.2], [0, 0]], [[0, 0], [1, 0]]],
  3: [[[0.04, 0.84], [0.25, 0.97], [0.55, 1], [0.88, 0.9], [0.92, 0.7], [0.75, 0.57], [0.42, 0.53]], [[0.42, 0.53], [0.8, 0.48], [1, 0.27], [0.84, 0.06], [0.45, 0], [0, 0.14]]],
  4: [[[0.74, 0], [0.74, 1]], [[0.74, 1], [0, 0.32]], [[0, 0.32], [1, 0.32]]],
  5: [[[0.92, 1], [0.16, 1]], [[0.16, 1], [0.08, 0.54]], [[0.08, 0.54], [0.45, 0.64], [0.85, 0.55], [1, 0.32], [0.84, 0.08], [0.45, 0], [0, 0.12]]],
  6: [[[0.84, 0.96], [0.4, 0.8], [0.1, 0.5], [0.02, 0.27], [0.2, 0.05], [0.5, 0], [0.86, 0.08], [1, 0.3], [0.84, 0.52], [0.5, 0.58], [0.12, 0.42]]],
  7: [[[0, 1], [1, 1]], [[1, 1], [0.62, 0.55], [0.34, 0]]],
  8: [[[0.5, 0.54], [0.12, 0.66], [0.08, 0.86], [0.5, 1], [0.92, 0.86], [0.88, 0.66], [0.5, 0.54], [0.08, 0.4], [0, 0.2], [0.5, 0], [1, 0.2], [0.92, 0.4], [0.5, 0.54]]],
  9: [[[0.9, 0.6], [0.5, 0.42], [0.1, 0.52], [0, 0.72], [0.16, 0.93], [0.5, 1], [0.86, 0.92], [0.98, 0.7], [0.88, 0.36], [0.6, 0]]],
};

/** Where the number lies: from the audience's side it's the right way up. */
const NUMBER = { left: -7.7, right: 7.7, top: 5.9, low: 11.1, gap: 1.35 } as const;
/** The loose end, the way round everybody, and the hole in the box. */
const LOOSE: P[] = [[-9.5, 9.5], [-8.9, 8.2]];
const ROUND: P[] = [[7.6, 11.4], [10.6, 9.6], [11.6, 5.6], [10.4, 1.2], [7.2, -2.6], [4.2, -4.0], [2.5, -4.25]];
/** How thick the string is, and how many sides it has. */
const R = 0.085;
const SIDES = 7;
const STEP = 0.11;
/** How far the light reaches to each side, and how fine the map of a digit is (dots per unit). */
const WIDE = 0.95;
const FINE = 24;

const V = (p: P) => new THREE.Vector3(p[0], FLOOR + R * 0.9, p[1]);
const smooth = (pts: THREE.Vector3[]): THREE.Vector3[] => {
  const c = new THREE.CatmullRomCurve3(pts, false, 'centripetal');
  return c.getSpacedPoints(Math.max(2, Math.ceil(c.getLength() / STEP)));
};

// How it glows. `near` = how far it is from the middle of the string, `d` = how far behind the spark.
const GLOW = /* glsl */ `
  uniform float uS; uniform float uTime; uniform float uStay;
  vec4 glow(float near, float s, float ink) {
    float d = uS - s;
    if (d < 0.0) discard;
    // white-hot at first, and what is part of the number goes on glowing
    float hot = exp(-d * 0.8);
    float coal = 0.86 + 0.14 * sin(s * 1.9 - uTime * 1.6) * sin(s * 0.73 + uTime * 0.9);
    float k = max(hot, ink * uStay * coal) * smoothstep(0.0, 0.5, d);
    float core = exp(-near * near * 37.0);
    float halo = max(0.0, exp(-near * near * 4.6) - 0.016);
    vec3 c = mix(vec3(1.0, 0.42, 0.08), vec3(1.0, 0.72, 0.26), core) + vec3(0.9, 0.75, 0.5) * hot * core;
    return vec4(c * (1.25 + 0.9 * hot), k * (core + 0.34 * halo));
  }`;
const LINE_VERT = /* glsl */ `
  attribute float aS; attribute float aAcross;
  varying float vS; varying float vA;
  void main() { vS = aS; vA = aAcross; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const LINE_FRAG = /* glsl */ `
  ${GLOW}
  varying float vS; varying float vA;
  void main() { gl_FragColor = glow(abs(vA) * ${WIDE.toFixed(3)}, vS, 0.0); }`;
const DIGIT_VERT = /* glsl */ `
  varying vec2 vUv;
  void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`;
const DIGIT_FRAG = /* glsl */ `
  ${GLOW}
  uniform sampler2D tMap; uniform float uFrom;
  varying vec2 vUv;
  void main() { vec2 m = texture2D(tMap, vUv).rg; gl_FragColor = glow(m.x, uFrom + m.y, 1.0); }`;

export class Fuse {
  readonly root = new THREE.Group();
  /** All of it, in world units. */
  readonly long: number;
  /** How far one has come (0–1) when each of the digits has been written. */
  readonly ends: number[] = [];
  private readonly pts: THREE.Vector3[] = [];
  /** How far along each point is. */
  private readonly s: number[] = [];
  private readonly ink: boolean[] = [];
  private readonly rope: THREE.Mesh;
  /** What all the glowing pieces share. */
  private readonly told = { uS: { value: -1 }, uTime: { value: 0 }, uStay: { value: 1 } };
  private readonly maps: THREE.DataTexture[] = [];

  constructor(mats: Mats, text: string) {
    const { ink } = this;
    const put = (list: THREE.Vector3[], written: boolean) => {
      for (const p of list) {
        const last = this.pts[this.pts.length - 1];
        if (last && last.distanceTo(p) < 1e-3) continue;
        this.pts.push(p);
        ink.push(written);
      }
    };
    const n = text.length;
    const { left, right, top, low, gap } = NUMBER;
    const w = (right - left - gap * (n - 1)) / n;
    /** (Which points belong to each of the digits.) */
    const done: [number, number][] = [];
    /** (x and y in a digit's own box, i = which one.) */
    const at = (i: number, x: number, y: number) => V([left + i * (w + gap) + x * w, low + (top - low) * y]);
    let last: P = [0, 0];
    [...text].forEach((d, i) => {
      const strokes = PEN[d] ?? PEN[0];
      const [x0, y0] = strokes[0][0];
      if (!i) put(smooth([...LOOSE.map(V), at(0, x0, y0)]), false);
      else {
        // (the piece of string between two of them goes through the gap, not across what has been written)
        const [x, y] = last;
        const g = gap / w;
        put(smooth([at(i - 1, x, y), at(i - 1, 1 + g * 0.35, lerp(y, y0, 0.22)), at(i - 1, 1 + g * 0.7, lerp(y, y0, 0.7)), at(i, x0, y0)]), false);
      }
      const from = this.pts.length - 1;
      for (const s of strokes) put(smooth(s.map(([x, y]) => at(i, x, y))), true);
      const end = strokes[strokes.length - 1];
      last = end[end.length - 1];
      done.push([from, this.pts.length - 1]);
    });
    put(smooth([at(n - 1, ...last), ...ROUND.map(V)]), false);

    const { pts, s } = this;
    pts.forEach((p, i) => s.push(i ? s[i - 1] + p.distanceTo(pts[i - 1]) : 0));
    this.long = s[s.length - 1];
    for (const [, to] of done) this.ends.push(s[to] / this.long);
    const side = pts.map((_, i) => {
      const d = pts[Math.min(pts.length - 1, i + 1)].clone().sub(pts[Math.max(0, i - 1)]);
      return new THREE.Vector3(-d.z, 0, d.x).normalize();
    });

    // ── the string: red and white, like all the best ones ──
    const N = pts.length;
    const pos = new Float32Array(N * SIDES * 3);
    const nor = new Float32Array(N * SIDES * 3);
    const col = new Float32Array(N * SIDES * 3);
    const [red, white] = [new THREE.Color('#e02a3c'), new THREE.Color('#fff1dc')];
    const v = new THREE.Vector3();
    for (let i = 0; i < N; i++) for (let j = 0; j < SIDES; j++) {
      const a = (j / SIDES) * Math.PI * 2;
      const o = (i * SIDES + j) * 3;
      v.copy(side[i]).multiplyScalar(Math.cos(a));
      v.y += Math.sin(a);
      v.toArray(nor, o);
      v.multiplyScalar(R).add(pts[i]).toArray(pos, o);
      (Math.floor(s[i] / 0.42 + j / SIDES) % 2 ? red : white).toArray(col, o);
    }
    const idx: number[] = [];
    for (let i = 0; i < N - 1; i++) for (let j = 0; j < SIDES; j++) {
      const [a, b] = [i * SIDES + j, i * SIDES + ((j + 1) % SIDES)];
      idx.push(a, b, a + SIDES, b, b + SIDES, a + SIDES);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setIndex(idx);
    this.rope = new THREE.Mesh(g, mats.get('matte'));
    this.rope.frustumCulled = false;

    // ── what the spark leaves behind. Between the digits: a line of light that goes out again ──
    const lp = new Float32Array(N * 6);
    const ls = new Float32Array(N * 2);
    const la = new Float32Array(N * 2);
    for (let i = 0; i < N; i++) for (const e of [0, 1]) {
      const o = i * 2 + e;
      v.copy(side[i]).multiplyScalar((e ? 1 : -1) * WIDE).add(pts[i]).setY(FLOOR + 0.045).toArray(lp, o * 3);
      ls[o] = s[i];
      la[o] = e ? 1 : -1;
    }
    const strip: number[] = [];
    for (let i = 0; i < N - 1; i++) if (!(ink[i] && ink[i + 1])) strip.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    const l = new THREE.BufferGeometry();
    l.setAttribute('position', new THREE.BufferAttribute(lp, 3));
    l.setAttribute('aS', new THREE.BufferAttribute(ls, 1));
    l.setAttribute('aAcross', new THREE.BufferAttribute(la, 1));
    l.setIndex(strip);
    const light = (name: string, vertexShader: string, fragmentShader: string, more = {}) => new THREE.ShaderMaterial({ name, vertexShader, fragmentShader, transparent: true, depthWrite: false, side: THREE.DoubleSide, ...LIGHT, uniforms: { ...this.told, ...more } });
    this.root.add(this.rope, new THREE.Mesh(l, light('FuseLine', LINE_VERT, LINE_FRAG)));
    // … and the digits, which stay. (A ribbon would be torn at the corners: every
    // digit has a map that says how far one is from the string, and where on it)
    for (const [from, to] of done) this.root.add(this.digit(from, to, light));
    for (const o of this.root.children) {
      if (o === this.rope) continue;
      o.frustumCulled = false;
      o.renderOrder = 2;
      o.userData.noShadow = true;
    }
    this.root.name = 'fuse';
    this.set(0);
  }

  private digit(from: number, to: number, light: (name: string, vert: string, frag: string, more: Record<string, THREE.IUniform>) => THREE.ShaderMaterial): THREE.Mesh {
    const { pts, s } = this;
    const own = pts.slice(from, to + 1);
    const [xs, zs] = [own.map((p) => p.x), own.map((p) => p.z)];
    const [x0, z0] = [Math.min(...xs) - WIDE, Math.min(...zs) - WIDE];
    const [w, d] = [Math.max(...xs) + WIDE - x0, Math.max(...zs) + WIDE - z0];
    const [W, H] = [Math.ceil(w * FINE), Math.ceil(d * FINE)];
    const data = new Uint16Array(W * H * 2);
    for (let j = 0; j < H; j++) for (let i = 0; i < W; i++) {
      const x = x0 + ((i + 0.5) / W) * w;
      const z = z0 + ((j + 0.5) / H) * d;
      let [best, where] = [1e9, 0];
      for (let k = 0; k < own.length - 1; k++) {
        const [a, b] = [own[k], own[k + 1]];
        const [bx, bz] = [b.x - a.x, b.z - a.z];
        const t = Math.min(1, Math.max(0, ((x - a.x) * bx + (z - a.z) * bz) / (bx * bx + bz * bz)));
        const [dx, dz] = [x - a.x - bx * t, z - a.z - bz * t];
        const q = dx * dx + dz * dz;
        if (q >= best) continue;
        best = q;
        where = s[from + k] + t * (s[from + k + 1] - s[from + k]);
      }
      data[(j * W + i) * 2] = THREE.DataUtils.toHalfFloat(Math.sqrt(best));
      data[(j * W + i) * 2 + 1] = THREE.DataUtils.toHalfFloat(where - s[from]);
    }
    const map = new THREE.DataTexture(data, W, H, THREE.RGFormat, THREE.HalfFloatType);
    map.minFilter = map.magFilter = THREE.LinearFilter;
    map.needsUpdate = true;
    this.maps.push(map);
    const g = new THREE.BufferGeometry();
    const y = FLOOR + 0.05;
    g.setAttribute('position', new THREE.Float32BufferAttribute([x0, y, z0, x0 + w, y, z0, x0, y, z0 + d, x0 + w, y, z0 + d], 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 0, 1, 1, 1], 2));
    g.setIndex([0, 2, 1, 1, 2, 3]);
    return new THREE.Mesh(g, light('FuseDigit', DIGIT_VERT, DIGIT_FRAG, { tMap: { value: map }, uFrom: { value: s[from] } }));
  }

  /** The spark has come so far (0–1). */
  set(u: number): void {
    const at = u * this.long;
    this.told.uS.value = u > 0 ? at : -1;
    this.rope.visible = u < 1;
    this.rope.geometry.setDrawRange(this.find(at) * SIDES * 6, Infinity);
  }
  /** How much the number still glows (1 = all it can). */
  set stay(k: number) {
    this.told.uStay.value = k;
  }

  /** Where that is on the floor. */
  at(u: number, out: THREE.Vector3): THREE.Vector3 {
    const { pts, s } = this;
    const at = Math.min(1, Math.max(0, u)) * this.long;
    const i = Math.min(pts.length - 2, this.find(at));
    return out.lerpVectors(pts[i], pts[i + 1], Math.min(1, (at - s[i]) / Math.max(1e-6, s[i + 1] - s[i])));
  }
  /** Is it writing there, or only on its way? */
  writes(u: number): boolean {
    return this.ink[this.find(Math.min(1, Math.max(0, u)) * this.long)];
  }
  /** The last point before that. */
  private find(at: number): number {
    const { s } = this;
    let [lo, hi] = [0, s.length - 1];
    while (hi - lo > 1) {
      const mid = (lo + hi) >> 1;
      if (s[mid] <= at) lo = mid;
      else hi = mid;
    }
    return lo;
  }

  update(dt: number): void {
    this.told.uTime.value += dt;
  }

  dispose(): void {
    for (const m of this.maps) m.dispose();
  }
}

// ───────────────────────────── the box ─────────────────────────────

const BOX = new THREE.Vector3(0, FLOOR, -4.9);
const WOOD = ['#a8743f', '#97652f', '#b37f49', '#8c5c2b'];
const PAPER = ['#ff9f1c', '#3d8bff', '#ffd23f', '#ff4d6d', '#fff6e6', '#4ce0a0'];

/** A wooden box with a lot of cardboard tubes in it. */
export class Battery {
  readonly root = new THREE.Group();
  private readonly tubes: THREE.Vector3[] = [];
  private n = 0;
  private kick = 0;
  private shiver = 0;
  private t = 0;

  constructor(mats: Mats) {
    const wood = mats.get('wood', 0.8);
    const gloss = mats.get('gloss');
    const dark = mats.get('matte');
    const b = new Build();
    const [w, h, d] = [5, 1.62, 2.1];
    // planks, with a bit of air between them
    for (let i = 0; i < 4; i++) {
      const y = 0.24 + i * 0.4;
      for (const s of [-1, 1]) {
        b.add(wood, box(w, 0.36, 0.13, 0.03), WOOD[(i + (s > 0 ? 0 : 2)) % 4], [0, y, (s * d) / 2]);
        b.add(wood, box(0.13, 0.36, d - 0.1, 0.03), WOOD[(i + 1) % 4], [(s * w) / 2, y, 0]);
      }
    }
    for (const x of [-1, 1]) for (const z of [-1, 1]) b.add(wood, box(0.22, h + 0.06, 0.2, 0.04), '#7d5226', [x * (w / 2 - 0.1), h / 2, z * (d / 2 + 0.05)]);
    b.add(dark, box(w - 0.2, 0.1, d - 0.2, 0.02), '#1d1530', [0, h - 0.42, 0]);
    // the hole the fuse goes into
    b.add(dark, cyl(0.2, 0.2, 0.06, 20), '#120b1e', [w / 2 + 0.07, 0.3, 0.65], [0, 0, Math.PI / 2]);
    b.add(mats.get('gold'), ring(0.21, 0.045, 24, 8), '#ffc04a', [w / 2 + 0.1, 0.3, 0.65], [0, Math.PI / 2, 0]);
    // three rows of tubes, the tallest in the middle
    for (let z = 0; z < 3; z++) for (let x = 0; x < 7; x++) {
      const u = (x - 3) / 3;
      const high = 1.5 + 0.55 * (1 - u * u) + (z === 0 ? 0.25 : 0);
      const at = new THREE.Vector3((x - 3) * 0.66 + (z % 2 ? 0.16 : -0.1), 0.5, (z - 1) * 0.6);
      const color = PAPER[(x + z * 2) % PAPER.length];
      b.add(gloss, cyl(0.235, 0.235, high, 20), color, [at.x, at.y + high / 2, at.z]);
      b.add(gloss, ring(0.225, 0.04, 22, 8), '#fff6e6', [at.x, at.y + high, at.z], [Math.PI / 2, 0, 0]);
      b.add(gloss, cyl(0.24, 0.24, 0.16, 20), color === '#fff6e6' ? '#e02a3c' : '#fff6e6', [at.x, at.y + high - 0.35, at.z]);
      b.add(dark, cyl(0.19, 0.19, 0.03, 18), '#130c20', [at.x, at.y + high + 0.005, at.z]);
      this.tubes.push(at.clone().setY(at.y + high));
    }
    b.into(this.root);
    // what's in it, in white paint. (The other thing has been put on by somebody who didn't read it)
    const words = (text: string, px: number, W: number, H: number) => {
      const c = document.createElement('canvas');
      [c.width, c.height] = [W, H];
      const map = new THREE.CanvasTexture(c);
      map.colorSpace = THREE.SRGBColorSpace;
      map.anisotropy = 4;
      void fontsReady(`700 ${FONT_FUN}`).then(() => {
        const g = c.getContext('2d')!;
        let z = px;
        do g.font = `700 ${z}px ${FONT_FUN}`;
        while (g.measureText(text).width > W - 20 && (z -= 4) > 20);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillStyle = '#fff1dc';
        g.fillText(text, W / 2, H / 2 + z * 0.05);
        map.needsUpdate = true;
      });
      return new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, opacity: 0.9 });
    };
    const name = new THREE.Mesh(new THREE.PlaneGeometry(4.1, 0.95), words(T.box, 190, 1024, 238));
    name.position.set(0, 0.98, d / 2 + 0.075);
    const up = new THREE.Mesh(new THREE.PlaneGeometry(1.25, 0.24), words(T.boxUp, 90, 640, 123));
    up.position.set(1.55, 0.27, d / 2 + 0.075);
    up.rotation.z = Math.PI + 0.06;
    for (const m of [name, up]) m.userData.noShadow = true;
    this.root.add(name, up);
    this.root.position.copy(BOX);
    this.root.name = 'battery';
  }

  /** One of the tubes goes off: this is where it comes out. */
  fire(out = new THREE.Vector3()): THREE.Vector3 {
    this.n = (this.n + 5) % this.tubes.length;
    this.kick = Math.min(1, this.kick + 0.5);
    return out.copy(this.tubes[this.n]).add(this.root.position);
  }
  /** It's about to. */
  rattle(k: number): void {
    this.shiver = k;
  }

  update(dt: number): void {
    this.t += dt;
    this.kick *= Math.exp(-dt * 9);
    const { root, kick: k, shiver, t } = this;
    root.scale.set(1 + k * 0.03, 1 - k * 0.09, 1 + k * 0.03);
    root.position.y = BOX.y + Math.abs(Math.sin(t * 21)) * 0.07 * shiver;
    root.rotation.z = Math.sin(t * 17) * 0.014 * shiver;
  }
}
