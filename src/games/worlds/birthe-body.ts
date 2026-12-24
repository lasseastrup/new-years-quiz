import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { surface } from '../../engine/gfx/surface.ts';
import { ball, cone, cyl, ring, taper, turned } from '../../figures/shapes.ts';
import { stuff } from './hav-sea.ts';
import { Build, glow, stripes, type Mats } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What Birthe is made of: her wet skin, the clay her head is shaped from, the
//  mouth, the eyes – and the things she's holding tonight. (How she moves is in
//  birthe.ts, and her arms are in birthe-arms.ts.)
// ─────────────────────────────────────────────────────────────────────────────

export const CORAL = '#e5465a';
export const PLUM = '#54206e';
export const BELLY = '#f7a58c';
const ROSE = '#ff7a63';
const BLUSH = '#ff2f62';
const INK = '#3a0d2b';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;

// ───────────────────────────── skin ─────────────────────────────

/** How her skin is moved in the shader: breath, and the top of the head that lags behind like a balloon full of water. */
export interface SkinMove {
  uPuff: { value: number };
  uLag: { value: THREE.Vector2 };
}

/** Wet, smooth skin with paler spots. `rest` = a point's place on the skin (so the spots follow an arm that bends) and how spotted it is there. */
export function skin(move: SkinMove, grain = 0.03): THREE.MeshPhysicalMaterial {
  const m = surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.17 }), { rim: '#ffb08a', rimK: 0.16, wrap: 0.05 });
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r);
    Object.assign(s.uniforms, move, { uGrain: { value: grain } });
    s.vertexShader = s.vertexShader
      .replace('#include <common>', '#include <common>\nattribute vec4 rest; varying vec4 vRest; uniform float uPuff; uniform vec2 uLag;')
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vRest = rest;
        transformed += objectNormal * uPuff * smoothstep(2.6, 7.0, position.y);
        { float lagK = max(0.0, position.y - 3.0) / 6.0; transformed.xz += uLag * lagK * lagK; }`,
      );
    s.fragmentShader = s.fragmentShader
      .replace(
        'void main() {',
        /* glsl */ `varying vec4 vRest; uniform float uGrain;
        // round spots of all sizes: one in most cells of a coarse grid
        float oSpots(vec3 p) {
          vec3 i = floor(p); vec3 f = fract(p); float s = 0.0;
          for (int x = -1; x <= 1; x++) for (int y = -1; y <= 1; y++) for (int z = -1; z <= 1; z++) {
            vec3 g = vec3(float(x), float(y), float(z));
            vec3 c = i + g;
            float h = mHash3(c + 3.7);
            if (h < 0.3) continue;
            vec3 o = vec3(mHash3(c + 11.1), mHash3(c + 23.9), mHash3(c + 37.3)) * 0.7 + 0.15;
            float r = 0.1 + 0.34 * h * h;
            s = max(s, (1.0 - smoothstep(r * 0.7, r, length(g + o - f))));
          }
          return s;
        }
        void main() {`,
      )
      .replace(
        '#include <roughnessmap_fragment>',
        `{
          float sp = vRest.w > 0.01 ? oSpots(vRest.xyz * 0.92) * vRest.w : 0.0;
          diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.5 + vec3(0.5, 0.22, 0.13), sp * 0.85);
          float cloud = mNoise3(vRest.xyz * 0.6) - 0.5;
          diffuseColor.rgb *= 1.0 + cloud * 0.22;
        }
        #include <roughnessmap_fragment>`,
      )
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nnormal = sBump(-vViewPosition, normal, mNoise3(vRest.xyz * 3.4) * 0.6 + mNoise3(vRest.xyz * 8.0) * 0.4, uGrain);')
      .replace(
        '#include <opaque_fragment>',
        `{
          // light that has been inside her comes out redder
          float edge = 1.0 - clamp(dot(normalize(vViewPosition), normal), 0.0, 1.0);
          outgoingLight += diffuseColor.rgb * vec3(0.2, 0.02, 0.05) * (0.3 + edge * 0.7);
        }
        #include <opaque_fragment>`,
      );
  };
  const key = m.customProgramCacheKey();
  m.customProgramCacheKey = () => `${key}|octopus`;
  return m;
}

/** Give a clay shape its place-on-the-skin (`spotted` = how many spots, 0–1). */
function rested(g: THREE.BufferGeometry, spotted: (x: number, y: number, z: number) => number): THREE.BufferGeometry {
  const p = g.attributes.position;
  const a = new Float32Array(p.count * 4);
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    a.set([x, y, z, spotted(x, y, z)], i * 4);
  }
  g.setAttribute('rest', new THREE.BufferAttribute(a, 4));
  g.deleteAttribute('fur');
  return g;
}

/** Where the arms grow out: degrees around her, 0 = towards the beach. The first two are the ones she strikes with. */
export const AROUND = [34, -34, 66, -66, 104, -104, 143, -143] as const;
export const DEG = Math.PI / 180;

let made: { head: THREE.BufferGeometry; skirt: THREE.BufferGeometry; mouth: THREE.BufferGeometry } | null = null;

/** The clay is only shaped once per evening. */
export function shapes(): NonNullable<typeof made> {
  if (made) return made;
  const plum = new THREE.Color(PLUM);
  const rose = new THREE.Color(ROSE);
  const belly = new THREE.Color(BELLY);

  // (open at the bottom: that's two units under water)
  const h = new Clay([-5.4, -2.1, -6.4], [5.4, 11, 5.4], 0.184);
  // a balloon that leans back, a broad face under it
  h.egg([0, 6.15, -1.15], [4.3, 4.2, 4.35], CORAL, 0, [-0.2, 0, 0]);
  h.egg([0, 2.35, 0.55], [4.05, 2.75, 3.55], CORAL, 1.7);
  h.egg([0, -1.3, -0.1], [3.8, 2.3, 3.5], CORAL, 1.5);
  for (const s of [-1, 1]) {
    // each eye sits in its own bump, with a heavy brow
    h.ball(s * 2.12, 4.25, 2.35, 1.62, CORAL, 0.75);
    h.egg([s * 2.2, 5.25, 2.75], [1.42, 0.72, 0.9], CORAL, 0.5, [0.35, s * 0.2, -s * 0.16]);
    h.egg([s * 2.55, 1.75, 2.75], [1.35, 1.0, 1.05], CORAL, 0.8);
    h.scoop([s * 2.16, 4.3, 3.55], [1.28, 1.24, 1.0], null, 0.16);
  }
  h.tint((c, x, y, z) => {
    c.lerp(plum, smooth(y - z * 0.34 + Math.sin(x * 1.3) * 0.25, 4.2, 9.4) * 0.92);
    c.lerp(plum, smooth(-z, 1.4, 4.4) * 0.45);
    // the face is lighter, and the chin is pale
    c.lerp(rose, smooth(z, 0.8, 3.6) * smooth(5.6 - y, 0, 2.4) * 0.85);
    c.lerp(belly, smooth(1.2 - y, 0, 1.5) * smooth(z, -0.5, 3) * 0.75);
  });
  for (const s of [-1, 1]) h.dab([s * 2.75, 1.85, 3.45], [0.82, 0.62, 0.9], BLUSH, 0.75);
  const head = rested(h.skin(), (_x, y, z) => smooth(y - z * 0.55, 3.4, 5.6));

  // the web between the arms, half under water
  const k = new Clay([-7.4, -4, -7], [7.4, 1, 7], 0.25);
  k.egg([0, -1.75, 0], [4.7, 1.35, 4.4], CORAL, 0);
  for (const a of AROUND) {
    const [x, z] = [Math.sin(a * DEG), Math.cos(a * DEG)];
    k.limb([x * 2.6, -1.5, z * 2.6], [x * 5.4, -2.2, z * 5.4], 1.35, 1.0, CORAL, 1.0);
  }
  k.tint((c, _x, y) => c.lerp(plum, smooth(y, -1.8, -0.3) * 0.4));
  const skirt = rested(k.skin(), () => 0.8);

  made = { head, skirt, mouth: mouth(head) };
  return made;
}

/** The front of a shape: how far out it comes at (x, y). */
function frontOf(g: THREE.BufferGeometry, w: number, y0: number, y1: number): (x: number, y: number) => number {
  const p = g.attributes.position;
  const idx = g.index!.array;
  // the triangles in small squares, so that only a handful has to be asked each time
  const cell = 0.25;
  const cols = Math.ceil((2 * w) / cell) + 1;
  const rows = Math.ceil((y1 - y0) / cell) + 1;
  const col = (x: number) => clamp(Math.floor((x + w) / cell), 0, cols - 1);
  const row = (y: number) => clamp(Math.floor((y - y0) / cell), 0, rows - 1);
  const bins: number[][][] = Array.from({ length: cols * rows }, () => []);
  for (let i = 0; i < idx.length; i += 3) {
    const [a, b, c] = [idx[i], idx[i + 1], idx[i + 2]];
    const [az, ax, bx, cx] = [p.getZ(a), p.getX(a), p.getX(b), p.getX(c)];
    if (az < 1) continue;
    const [ay, by, cy] = [p.getY(a), p.getY(b), p.getY(c)];
    const [l, r, d, u] = [Math.min(ax, bx, cx), Math.max(ax, bx, cx), Math.min(ay, by, cy), Math.max(ay, by, cy)];
    if (l > w || r < -w || d > y1 || u < y0) continue;
    const t = [ax, ay, az, bx, by, p.getZ(b), cx, cy, p.getZ(c)];
    for (let k = row(d); k <= row(u); k++) for (let j = col(l); j <= col(r); j++) bins[k * cols + j].push(t);
  }
  return (x, y) => {
    let z = 0;
    for (const t of bins[row(y) * cols + col(x)]) {
      const d = (t[4] - t[7]) * (t[0] - t[6]) + (t[6] - t[3]) * (t[1] - t[7]);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((t[4] - t[7]) * (x - t[6]) + (t[6] - t[3]) * (y - t[7])) / d;
      const v = ((t[7] - t[1]) * (x - t[6]) + (t[0] - t[6]) * (y - t[7])) / d;
      if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
      z = Math.max(z, u * t[2] + v * t[5] + (1 - u - v) * t[8]);
    }
    return z;
  };
}

/** A smile that follows the curve of her face, and opens into a laugh (morph 0) or an "oh!" (morph 1). */
function mouth(head: THREE.BufferGeometry): THREE.BufferGeometry {
  const front = frontOf(head, 2.2, -0.6, 3.2);
  const nx = 30;
  const ny = 12;
  // [half width, height of the corners, height of the middle's upper edge, how far it opens]
  const form = (w: number, corner: number, top: number, open: number, line: number, out: number) => {
    const pos: number[] = [];
    for (let i = 0; i <= nx; i++) {
      const u = (i / nx) * 2 - 1;
      const x = u * w;
      const y0 = top + (corner - top) * u * u;
      const e = Math.sqrt(Math.max(0, 1 - u * u));
      const gap = open * Math.pow(e, 0.8) + line * (0.35 + 0.65 * e);
      for (let j = 0; j <= ny; j++) {
        const v = j / ny;
        const y = y0 + line * 0.5 * (0.35 + 0.65 * e) - v * gap;
        pos.push(x, y, front(x, y) + out);
      }
    }
    return pos;
  };
  const smile = form(1.5, 1.98, 1.42, 0, 0.15, 0.035);
  const laugh = form(1.62, 2.1, 1.6, 1.25, 0.15, 0.04);
  const oh = form(0.62, 1.42, 1.72, 0.95, 0.15, 0.045);
  const col: number[] = [];
  const c = new THREE.Color();
  const dark = new THREE.Color(INK);
  const red = new THREE.Color('#7c1235');
  const tongue = new THREE.Color('#ff7f93');
  for (let i = 0; i <= nx; i++) {
    const u = (i / nx) * 2 - 1;
    for (let j = 0; j <= ny; j++) {
      const v = j / ny;
      c.copy(dark).lerp(red, smooth(v, 0.1, 0.45) * smooth(1 - Math.abs(u), 0.05, 0.3));
      // the tongue lies at the bottom
      c.lerp(tongue, smooth(v - (u + 0.12) * (u + 0.12) * 1.1, 0.5, 0.6) * smooth(1 - v, 0.0, 0.06));
      col.push(c.r, c.g, c.b);
    }
  }
  const idx: number[] = [];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < ny; j++) {
      const a = i * (ny + 1) + j;
      const b = a + ny + 1;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(smile, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  g.morphAttributes.position = [new THREE.Float32BufferAttribute(laugh, 3), new THREE.Float32BufferAttribute(oh, 3)];
  return g;
}

// ───────────────────────────── eyes ─────────────────────────────

const CORAL_C = new THREE.Color('#e8566a');

/** An octopus's eye: the pupil lies down. `root` faces +z. */
export class SeaEye {
  readonly root = new THREE.Group();
  private readonly ball: THREE.Mesh;
  private readonly lids: THREE.Group[] = [];
  private readonly u = { uPupil: { value: 0.4 } };
  /** 0 = shut, 1 = wide open. */
  open = 1;
  /** 0 = a flat line in bright light, 1 = big and round with excitement. */
  pupil = 0.4;
  /** The upper lid leans: above 0 = up to something, below 0 = worried. */
  brow = 0;
  readonly aim = new THREE.Vector2();
  private openNow = 1;
  private pupilNow = 0.4;
  private browNow = 0;
  private readonly aimNow = new THREE.Vector2();

  constructor(
    r: number,
    /** −1 = her right eye (on the left in the picture), 1 = the other. */
    private readonly s: number,
    lid: THREE.Material,
  ) {
    const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.03 });
    m.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = normalize(position);');
      sh.fragmentShader = sh.fragmentShader
        .replace('void main() {', 'varying vec3 vEye; uniform float uPupil; float gHi = 0.0;\nvoid main() {')
        .replace(
          '#include <color_fragment>',
          /* glsl */ `{
            vec3 e = normalize(vEye);
            float r = acos(clamp(e.z, -1.0, 1.0));
            float R = 0.72;
            float a = atan(e.y, e.x);
            float fibre = 0.5 + 0.5 * sin(a * 40.0 + sin(a * 11.0) * 2.0);
            vec3 ir = mix(vec3(1.0, 0.74, 0.13), vec3(0.86, 0.24, 0.03), smoothstep(R * 0.45, R, r));
            ir *= 0.84 + 0.3 * fibre * smoothstep(0.12, R, r);
            // lighter where the light comes out again
            ir += vec3(1.0, 0.62, 0.16) * 0.55 * (1.0 - smoothstep(-0.75, 0.3, e.y / R));
            // the pupil: a bar with round ends, that swells until it's nearly round
            float hh = mix(0.13, 0.4, uPupil);
            float ww = mix(0.43, 0.49, uPupil);
            float d = length(vec2(max(abs(e.x) - (ww - hh), 0.0), e.y - 0.05 * cos(e.x * 5.0) * (1.0 - uPupil))) - hh;
            float w = fwidth(d) + 0.006;
            ir = mix(vec3(0.012, 0.004, 0.012), ir, smoothstep(-w, w, d));
            ir *= 1.0 - 0.3 * (1.0 - smoothstep(0.0, 0.09, d));
            float w2 = fwidth(r) + 0.012;
            vec3 white = mix(vec3(1.0, 0.97, 0.93), vec3(1.0, 0.72, 0.68), smoothstep(0.95, 1.5, r));
            vec3 c = mix(ir, white, smoothstep(R - w2, R + w2, r));
            c *= 1.0 - 0.6 * smoothstep(R * 0.86, R * 0.99, r) * (1.0 - smoothstep(R, R * 1.1, r));
            // two painted highlights: the eye looks alive in any light
            gHi = (1.0 - smoothstep(0.14, 0.19, length(e.xy - vec2(-0.24, 0.32)))) + 0.6 * (1.0 - smoothstep(0.055, 0.09, length(e.xy - vec2(0.27, -0.26))));
            diffuseColor.rgb = c;
          }`,
        )
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.24 + vec3(gHi) * 1.15;\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'sea-eye';
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(r, 40, 28), m);
    this.root.add(this.ball);
    // the lids: half shells that turn over the eye, with a thick soft edge
    for (const up of [1, -1]) {
      const g = new THREE.Group();
      const b = new Build();
      b.add(lid, new THREE.SphereGeometry(r * 1.07, 30, 12, 0, Math.PI * 2, 0, Math.PI / 2), (_x, y, _z, out) => out.set(PLUM).lerp(CORAL_C, up > 0 ? smooth(r - y, 0, r) : 1), [0, 0, 0], [up < 0 ? Math.PI : 0, 0, 0]);
      b.add(lid, ring(r * 1.07, r * 0.075, 40, 8), up > 0 ? '#a8345f' : CORAL, [0, 0, 0], [Math.PI / 2, 0, 0]);
      for (const mesh of b.into(g)) bare(mesh.geometry);
      this.lids.push(g);
      this.root.add(g);
    }
  }

  update(dt: number, shut: number): void {
    const k = 1 - Math.exp(-dt * 11);
    this.openNow += (this.open - this.openNow) * k;
    this.pupilNow += (this.pupil - this.pupilNow) * (1 - Math.exp(-dt * 7));
    this.browNow += (this.brow - this.browNow) * (1 - Math.exp(-dt * 9));
    this.aimNow.lerp(this.aim, 1 - Math.exp(-dt * 13));
    this.u.uPupil.value = this.pupilNow;
    this.ball.rotation.set(-this.aimNow.y, this.aimNow.x, 0);
    const open = clamp(this.openNow * (1 - shut));
    this.lids[0].rotation.set(mix(0.42, -0.92, open) - this.aimNow.y * 0.25 * open, 0, this.s * this.browNow * 0.42 * open, 'ZXY');
    this.lids[1].rotation.set(mix(0.36, 1.0, open) - this.aimNow.y * 0.2 * open, 0, 0);
  }
}

/** A shape in her skin without any spots. */
function bare(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return rested(g, () => 0);
}

// ───────────────────────────── what she holds ─────────────────────────────

const HAT = ['#ffc21f', '#12a79a', '#fff0d8', '#2a5fd0'];

export function partyHat(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const { gloss } = stuff(mats);
  // bands that wind around the cone
  const cols = HAT.map((c) => new THREE.Color(c));
  b.add(gloss, new THREE.ConeGeometry(1.12, 2.7, 40, 16, true), (x, y, z, out) => out.copy(cols[(((Math.floor((Math.atan2(z, x) / (Math.PI * 2)) * 4 + y * 1.1) % 4) + 4) % 4)]), [0, 1.35, 0]);
  b.add(gloss, ring(1.12, 0.07, 40, 8), '#fff6e6', [0, 0.02, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const y = 1 - (i / 25) * 2;
    const r = Math.sqrt(1 - y * y);
    b.add(gloss, cone(0.1, 0.55, 6), i % 3 ? '#ff5f7a' : '#ffd23f', [Math.cos(a) * r * 0.2, 2.78 + y * 0.2, Math.sin(a) * r * 0.2], [0, 0, 0]);
  }
  b.add(gloss, ball(0.36, 16, 12), '#ff5f7a', [0, 2.8, 0]);
  b.into(g);
  return g;
}

/** A paper parasol for a drink – for somebody her size. */
export function cocktailUmbrella(mats: Mats, paper: THREE.Material): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const R = 2.5;
  const n = 14;
  const canopy = new THREE.ConeGeometry(R, 0.95, n * 4, 10, true);
  const p = canopy.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    // the paper sags a little between the ribs
    const a = Math.atan2(p.getZ(i), p.getX(i));
    const r = Math.hypot(p.getX(i), p.getZ(i)) / R;
    p.setY(i, p.getY(i) - Math.abs(Math.sin((a * n) / 2)) * 0.11 * r + 0.1 * r * r);
  }
  canopy.computeVertexNormals();
  const [pink, white, teal, gold] = ['#e8246c', '#ffe6cc', '#0f9a98', '#ffb21f'].map((c) => new THREE.Color(c));
  const up = 2.5;
  b.add(paper, canopy.translate(0, up, 0), (x, _y, z, out) => {
    const r = Math.hypot(x, z) / R;
    const a = (((Math.atan2(z, x) / (Math.PI * 2)) * n) % 1 + 1) % 1;
    out.copy(pink).lerp(new THREE.Color('#ff8a4f'), r * 0.6);
    if (r > 0.93) out.copy(gold);
    else if (r > 0.42 && r < 0.86 && Math.hypot((a - 0.5) * r * 1.25, r - 0.65) < 0.17) out.copy(Math.hypot((a - 0.5) * r * 1.25, r - 0.65) < 0.08 ? gold : white);
    else if (r < 0.3) out.copy(teal);
  });
  const { gloss } = stuff(mats);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI / n;
    b.add(gloss, taper([[Math.cos(a) * 0.1, up + 0.36, Math.sin(a) * 0.1], [Math.cos(a) * R * 0.5, up - 0.03, Math.sin(a) * R * 0.5], [Math.cos(a) * R * 0.98, up - 0.44, Math.sin(a) * R * 0.98]], [0.03, 0.03], 5, 4), '#e8c792');
  }
  b.add(gloss, cyl(0.075, 0.075, 4.6, 10), '#efd3a2', [0, up + 0.55 - 2.3, 0]);
  b.add(gloss, ball(0.13, 12, 8), '#ff4f8b', [0, up + 0.62, 0]);
  b.into(g);
  return g;
}

/** Inflatable armbands. Safety first. */
export function armband(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const rubber = stuff(mats).gloss;
  for (const y of [-0.42, 0.42]) b.add(rubber, ring(1, 0.36, 40, 14), '#1fa3e6', [0, y, 0], [Math.PI / 2, 0, 0]);
  b.add(rubber, ring(1.27, 0.07, 40, 8), '#fff3e0', [0, 0, 0], [Math.PI / 2, 0, 0]);
  b.add(rubber, cyl(0.09, 0.07, 0.26, 10), '#fff3e0', [0, 0.45, 1.42], [Math.PI / 2, 0, 0]);
  b.into(g);
  return g;
}

/** A sparkler: a grey stick, and a star at the end that never looks the same twice. */
export function sparkler(mats: Mats): { root: THREE.Group; star: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> } {
  const g = new THREE.Group();
  const b = new Build();
  b.add(stuff(mats).matte, cyl(0.045, 0.045, 3.4, 8), '#8a8a92', [0, 1.7, 0]);
  b.add(stuff(mats).matte, cyl(0.1, 0.1, 1.2, 8), '#5a5560', [0, 2.7, 0]);
  b.into(g);
  const star = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 4.6),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      // (uK = how bright it is: right beside somebody's face it's better with a bit less)
      uniforms: { uTime: { value: 0 }, uK: { value: 1 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vP = uv * 2.0 - 1.0;
          vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float k = length(modelMatrix[1].xyz);
          gl_Position = projectionMatrix * (c + vec4(position.xy * k, 0.0, 0.0));
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uTime; uniform float uK;
        float h1(float x) { return fract(sin(x * 91.7) * 4371.3); }
        void main() {
          float r = length(vP); float a = atan(vP.y, vP.x) / 6.28318 + 0.5;
          float f = floor(uTime * 14.0);
          float s = 0.0;
          for (int k = 0; k < 2; k++) {
            float n = 26.0 + float(k) * 13.0;
            float id = floor(a * n); float x = abs(fract(a * n) - 0.5) * 2.0;
            float len = 0.25 + 0.72 * h1(id + f * 7.0 + float(k) * 50.0);
            // each spark is a thin ray with a bright end
            float ray = (1.0 - smoothstep(0.0, 0.5, x * (0.2 + r * 1.9))) * (1.0 - smoothstep(len * 0.7, len, r)) * step(0.25, h1(id * 3.0 + f));
            s += ray * (0.35 + 1.5 * smoothstep(len * 0.72, len * 0.95, r));
          }
          float core = exp(-r * r * 60.0) * 6.0 + exp(-r * 6.0) * 0.8;
          vec3 c = mix(vec3(1.0, 0.62, 0.2), vec3(1.0, 0.93, 0.75), (1.0 - smoothstep(0.1, 0.7, r)));
          gl_FragColor = vec4(c * (s * 1.5 + core) * uK * (1.0 - smoothstep(0.8, 1.0, r)), 1.0);
        }`,
    }),
  );
  star.position.y = 3.35;
  star.renderOrder = 5;
  star.userData.noShadow = true;
  g.add(star);
  const gl = glow('#ffb45a', 5.5, 0.5);
  gl.position.y = 3.35;
  g.add(gl);
  return { root: g, star };
}

/** A coconut with a straw, a slice of orange and a cherry. */
export function coconut(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const { gloss } = stuff(mats);
  b.add(gloss, turned([[0, -1.15], [0.55, -1.02], [0.98, -0.55], [1.12, 0], [1.02, 0.42]], 26), '#6e4526');
  b.add(gloss, turned([[1.02, 0.42], [0.94, 0.5], [0.82, 0.42], [0.76, 0.2]], 26), '#fff6e8');
  b.add(gloss, new THREE.CircleGeometry(0.82, 26).rotateX(-Math.PI / 2), '#fff0d8', [0, 0.26, 0]);
  b.add(gloss, taper([[0.2, -0.2, 0], [0.42, 1.5, 0.1], [0.5, 1.9, 0.12], [0.95, 2.2, 0.2]], [0.085, 0.085], 10, 22), stripes(['#ff4f6d', '#fff6ea'], 0.24, 'y'));
  b.add(gloss, new THREE.CylinderGeometry(0.56, 0.56, 0.12, 26), (x, y, z, out) => out.set(Math.hypot(x + 0.86, y - 0.72, z - 0.1) > 0.46 ? '#ff8a1f' : '#ffc55a'), [-0.86, 0.72, 0.1], [Math.PI / 2, 0, 0.3]);
  b.into(g);
  return g;
}
