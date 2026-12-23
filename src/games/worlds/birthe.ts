import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { BUMP, surface } from '../../engine/gfx/surface.ts';
import { ease } from '../../engine/util.ts';
import { ball, cone, cyl, ring, taper, turned } from '../../figures/shapes.ts';
import { Spray, type Ring, type Surf } from './hav-sea.ts';
import { Build, glow, stripes, type Mats } from './kit.ts';
import type { Resident } from './resident.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  BIRTHE – the octopus in the sea. She's as big as a house, has eight arms
//  and no idea of her own strength. She hangs over the edge of the beach like
//  somebody in a swimming pool, follows the game with her big eyes, and now
//  and then she wants to join in: an arm comes up out of the water, bends
//  over the court … and SMACKS down.
//
//  Her own space: the origin is on the surface of the water under the middle
//  of her head, she looks towards +z. The head is about 8 units wide and 9
//  high. The arms have no bones: each is a middle line that is worked out
//  afresh every frame, with one skin around all eight.
// ─────────────────────────────────────────────────────────────────────────────

const CORAL = '#e5465a';
const PLUM = '#54206e';
const ROSE = '#ff7a63';
const BELLY = '#f7a58c';
const BLUSH = '#ff2f62';
const INK = '#3a0d2b';

const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const mix = THREE.MathUtils.lerp;
const smooth = THREE.MathUtils.smoothstep;
const UP = new THREE.Vector3(0, 1, 0);

// ───────────────────────────── skin ─────────────────────────────

/** How her skin is moved in the shader: breath, and the top of the head that lags behind like a balloon full of water. */
interface SkinMove {
  uPuff: { value: number };
  uLag: { value: THREE.Vector2 };
}

/** Wet, smooth skin with paler spots. `rest` = a point's place on the skin (so the spots follow an arm that bends) and how spotted it is there. */
function skin(move: SkinMove): THREE.MeshPhysicalMaterial {
  const m = surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.5, clearcoat: 1, clearcoatRoughness: 0.17 }), { rim: '#ffb08a', rimK: 0.16, wrap: 0.05 });
  const inner = m.onBeforeCompile;
  m.onBeforeCompile = (s, r) => {
    inner.call(m, s, r);
    Object.assign(s.uniforms, move);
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
        /* glsl */ `varying vec4 vRest;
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
            s = max(s, smoothstep(r, r * 0.7, length(g + o - f)));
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
      .replace('#include <clearcoat_normal_fragment_begin>', '#include <clearcoat_normal_fragment_begin>\nnormal = sBump(-vViewPosition, normal, mNoise3(vRest.xyz * 3.4) * 0.6 + mNoise3(vRest.xyz * 8.0) * 0.4, 0.03);')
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
void BUMP;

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
const AROUND = [34, -34, 66, -66, 104, -104, 143, -143] as const;
const DEG = Math.PI / 180;

let made: { head: THREE.BufferGeometry; skirt: THREE.BufferGeometry; mouth: THREE.BufferGeometry } | null = null;

/** The clay is only shaped once per evening. */
function shapes(): NonNullable<typeof made> {
  if (made) return made;
  const plum = new THREE.Color(PLUM);
  const rose = new THREE.Color(ROSE);
  const belly = new THREE.Color(BELLY);

  const h = new Clay([-5.4, -3.4, -6.4], [5.4, 11, 5.4], 0.172);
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
  const tri: number[][] = [];
  for (let i = 0; i < idx.length; i += 3) {
    const t: number[] = [];
    for (let e = 0; e < 3; e++) t.push(p.getX(idx[i + e]), p.getY(idx[i + e]), p.getZ(idx[i + e]));
    if (t[2] < 1 || Math.min(t[0], t[3], t[6]) > w || Math.max(t[0], t[3], t[6]) < -w || Math.min(t[1], t[4], t[7]) > y1 || Math.max(t[1], t[4], t[7]) < y0) continue;
    tri.push(t);
  }
  return (x, y) => {
    let z = 0;
    for (const [ax, ay, az, bx, by, bz, cx, cy, cz] of tri) {
      const d = (by - cy) * (ax - cx) + (cx - bx) * (ay - cy);
      if (Math.abs(d) < 1e-9) continue;
      const u = ((by - cy) * (x - cx) + (cx - bx) * (y - cy)) / d;
      const v = ((cy - ay) * (x - cx) + (ax - cx) * (y - cy)) / d;
      if (u < -0.01 || v < -0.01 || u + v > 1.01) continue;
      z = Math.max(z, u * az + v * bz + (1 - u - v) * cz);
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

/** An octopus's eye: the pupil lies down. `root` faces +z. */
class SeaEye {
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
    private readonly r: number,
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
            ir += vec3(1.0, 0.62, 0.16) * 0.55 * smoothstep(0.3, -0.75, e.y / R);
            // the pupil: a bar with round ends, that swells until it's nearly round
            float hh = mix(0.13, 0.4, uPupil);
            float ww = mix(0.43, 0.49, uPupil);
            float d = length(vec2(max(abs(e.x) - (ww - hh), 0.0), e.y - 0.05 * cos(e.x * 5.0) * (1.0 - uPupil))) - hh;
            float w = fwidth(d) + 0.006;
            ir = mix(vec3(0.012, 0.004, 0.012), ir, smoothstep(-w, w, d));
            ir *= 1.0 - 0.3 * smoothstep(0.09, 0.0, d);
            float w2 = fwidth(r) + 0.012;
            vec3 white = mix(vec3(1.0, 0.97, 0.93), vec3(1.0, 0.72, 0.68), smoothstep(0.95, 1.5, r));
            vec3 c = mix(ir, white, smoothstep(R - w2, R + w2, r));
            c *= 1.0 - 0.6 * smoothstep(R * 0.86, R * 0.99, r) * smoothstep(R * 1.1, R, r);
            // two painted highlights: the eye looks alive in any light
            gHi = smoothstep(0.19, 0.14, length(e.xy - vec2(-0.24, 0.32))) + 0.6 * smoothstep(0.09, 0.055, length(e.xy - vec2(0.27, -0.26)));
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
    void this.r;
  }
}
const CORAL_C = new THREE.Color('#e8566a');

/** A shape in her skin without any spots. */
function bare(g: THREE.BufferGeometry): THREE.BufferGeometry {
  return rested(g, () => 0);
}

// ───────────────────────────── arms ─────────────────────────────

const RINGS = 46;
const SIDES = 14;
/** The last rings are close together and make the round tip. */
const TIP = 5;
const CAP = 0.32;

/** How thick an arm is, `d` units from its tip. */
function thick(d: number): number {
  const r = 0.21 + 0.95 * (1 - Math.exp(-d / 6));
  const x = Math.max(0, 1 - d / CAP);
  return r * Math.sqrt(Math.max(0, 1 - x * x));
}

/** One arm: a middle line, and which way the suckers face along it. */
class Arm {
  readonly line = new Float32Array((RINGS + 1) * 3);
  readonly dir = new Float32Array((RINGS + 1) * 3);
  readonly inn = new Float32Array((RINGS + 1) * 3);
  /** How far each ring is from the tip. */
  readonly from = new Float32Array(RINGS + 1);
  len = 14;
  fat = 1;
  /** The way the arm reaches out (level): the suckers are on the inside of a bend in that direction. */
  readonly out = new THREE.Vector3(0, 0, 1);
  /** Pressed flat against the ground, near the tip. */
  flat = 0;
  /** A bulge that runs up the arm: where (units from the tip) and how big. */
  bulge = 0;
  bulgeAt = 0;

  protected setLength(len: number): void {
    this.len = len;
    const n = RINGS - TIP;
    for (let i = 0; i <= RINGS; i++) this.from[i] = i <= n ? CAP + (len - CAP) * Math.pow(1 - i / n, 1.22) : CAP * (1 - Math.sin(((i - n) / TIP) * Math.PI * 0.5));
  }

  /** The ring (with a fraction) that lies `d` units from the tip. */
  ringAt(d: number): number {
    if (d >= this.len) return 0;
    return d <= CAP ? RINGS - TIP : (1 - Math.pow((d - CAP) / (this.len - CAP), 1 / 1.22)) * (RINGS - TIP);
  }

  /** After the line has moved: directions, and a frame that doesn't twist. */
  frames(down: number): void {
    const { line, dir, inn, out } = this;
    const last = RINGS - TIP;
    for (let i = 0; i <= RINGS; i++) {
      const a = Math.max(0, Math.min(i, last) - 1) * 3;
      const b = Math.min(last, Math.min(i, last) + 1) * 3;
      v0.set(line[b] - line[a], line[b + 1] - line[a + 1], line[b + 2] - line[a + 2]).normalize();
      dir.set([v0.x, v0.y, v0.z], i * 3);
    }
    side.crossVectors(out, UP).normalize();
    nn.crossVectors(v0.fromArray(dir, 0), side);
    for (let i = 0; i <= RINGS; i++) {
      v0.fromArray(dir, i * 3);
      // carried along from the ring before …
      nn.addScaledVector(v0, -nn.dot(v0)).normalize();
      // … and pulled gently to where the suckers belong
      v1.crossVectors(v0, side);
      const sure = v1.length();
      nn.addScaledVector(v1, sure * 0.22);
      if (down > 0) nn.y -= down * (1 - v0.y * v0.y);
      nn.addScaledVector(v0, -nn.dot(v0)).normalize();
      inn.set([nn.x, nn.y, nn.z], i * 3);
    }
  }

  radius(d: number): number {
    const b = this.bulge > 0 ? 1 + this.bulge * Math.exp(-(((d - this.bulgeAt) / 1.3) ** 2)) : 1;
    return thick(d) * this.fat * b;
  }
}

/** How a free arm holds itself. */
interface Pose {
  /** Leans in over her head (above 0) or out over the water (below 0). */
  lean: number;
  /** How far the tip rolls up (radians), and where along the arm that begins. */
  curl: number;
  start: number;
  /** How much it sways to the sides. */
  sway: number;
  len: number;
  /** The tip is wound (level) around something it holds: how far round, and how much of the arm that takes. */
  wind?: number;
  grip?: number;
}

/** An arm that waves about in the air. */
class Curler extends Arm {
  readonly now: Pose;
  readonly want: Pose;
  /** Extra sideways swing (for waving). */
  swing = 0;
  /** The middle of the coil: what it holds goes there. */
  readonly hand = new THREE.Vector3();

  constructor(
    readonly az: number,
    readonly home: Pose,
    readonly phase: number,
    fat = 1,
  ) {
    super();
    this.fat = fat;
    this.now = { ...home };
    this.want = { ...home };
    this.out.set(Math.sin(az), 0, Math.cos(az));
  }

  update(dt: number, t: number, lively: number): void {
    const { now, want, out } = this;
    const k = 1 - Math.exp(-dt * 3.2);
    for (const key of ['lean', 'curl', 'start', 'sway', 'len'] as const) now[key] += (want[key] - now[key]) * k;
    this.setLength(now.len);
    const f = this.phase;
    const slow = 0.55 + lively * 0.5;
    const curl = now.curl * (1 + 0.16 * Math.sin(t * 0.8 * slow + f * 2.1));
    const lean = now.lean + Math.sin(t * 0.6 * slow + f) * 0.1;
    const { line, from, len, inn, dir, hand } = this;
    const { wind = 0, grip = 0 } = this.home;
    side.crossVectors(out, UP);
    // it starts deep under her, runs outwards and turns up through the surface
    let x = out.x * 3.1;
    let y = -1.75;
    let z = out.z * 3.1;
    line.set([x, y, z], 0);
    for (let i = 1; i <= RINGS; i++) {
      const s0 = len - from[i - 1];
      const s1 = len - from[i];
      const u = (s0 + s1) / 2 / len;
      const roll = Math.max(0, (u - now.start) / (1 - now.start));
      const th = -0.1 + (Math.PI / 2 + lean + 0.1) * smooth(u, 0, 0.36) + Math.sin(t * 1.15 * slow + f * 1.7 - u * 4.2) * 0.26 * smooth(u, 0.18, 0.7) - curl * Math.pow(roll, 1.7);
      const g = grip ? clamp((u - 1 + grip) / grip) : 0;
      const ps = (Math.sin(t * 0.85 * slow + f * 2.9 - u * 3.1) * now.sway + this.swing * u * 1.4) * u * (1 - g) + wind * g;
      const hold = smooth(g, 0, 0.12);
      const c = Math.cos(th * (1 - hold) + 0.2 * hold);
      const sn = Math.sin(th * (1 - hold) + 0.2 * hold);
      const [cp, sp] = [Math.cos(ps), Math.sin(ps)];
      const d = s1 - s0;
      x += (c * (cp * out.x + sp * side.x)) * d;
      y += sn * d;
      z += (c * (cp * out.z + sp * side.z)) * d;
      // an upright arm can still lean sideways
      x += side.x * sp * 0.55 * d * (1 - g);
      z += side.z * sp * 0.55 * d * (1 - g);
      line.set([x, y, z], i * 3);
    }
    this.frames(0);
    if (!grip) return;
    // the middle of the coil, and suckers that hold on to what's in it
    let n = 0;
    hand.set(0, 0, 0);
    for (let i = 0; i <= RINGS; i++) {
      if (from[i] > len * grip * 0.9 || from[i] < 0.2) continue;
      hand.add(v1.fromArray(line, i * 3));
      n++;
    }
    hand.divideScalar(Math.max(1, n));
    for (let i = 0; i <= RINGS; i++) {
      const g = smooth(1 - from[i] / len, 1 - grip * 1.15, 1 - grip * 0.8);
      if (g <= 0) continue;
      v0.fromArray(dir, i * 3);
      v1.copy(hand).sub(v2.fromArray(line, i * 3)).normalize();
      nn.fromArray(inn, i * 3).lerp(v1, g);
      nn.addScaledVector(v0, -nn.dot(v0)).normalize();
      inn.set([nn.x, nn.y, nn.z], i * 3);
    }
  }
}

const POINTS = 7;
const SAMPLES = 96;
type Line = THREE.Vector3[];
const newLine = (): Line => Array.from({ length: POINTS }, () => new THREE.Vector3());

/** An arm that reaches for things: a line through seven points. */
class Reacher extends Arm {
  readonly at = newLine();
  readonly rest = newLine();
  private readonly curve = new THREE.CatmullRomCurve3(this.at, false, 'centripetal');
  private readonly way = new Float32Array((SAMPLES + 1) * 3);
  private readonly sum = new Float32Array(SAMPLES + 1);

  constructor(readonly s: number) {
    super();
    this.fat = 1.22;
  }

  update(): void {
    const { way, sum, line, from } = this;
    for (let k = 0; k <= SAMPLES; k++) {
      this.curve.getPoint(k / SAMPLES, v0);
      way.set([v0.x, v0.y, v0.z], k * 3);
      sum[k] = k ? sum[k - 1] + Math.hypot(way[k * 3] - way[k * 3 - 3], way[k * 3 + 1] - way[k * 3 - 2], way[k * 3 + 2] - way[k * 3 - 1]) : 0;
    }
    const L = sum[SAMPLES];
    this.setLength(L);
    let k = 0;
    for (let i = 0; i <= RINGS; i++) {
      const s = clamp(L - from[i], 0, L);
      while (k < SAMPLES - 1 && sum[k + 1] < s) k++;
      const f = clamp((s - sum[k]) / Math.max(1e-6, sum[k + 1] - sum[k]));
      for (let x = 0; x < 3; x++) line[i * 3 + x] = mix(way[k * 3 + x], way[k * 3 + 3 + x], f);
    }
    this.frames(0.04);
  }
}

const side = new THREE.Vector3();
const nn = new THREE.Vector3();
const bb = new THREE.Vector3();
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const m4 = new THREE.Matrix4();

/** One skin around all the arms, and their suckers: two meshes, rebuilt every frame. */
class ArmSkin {
  readonly mesh: THREE.Mesh;
  readonly cups: THREE.InstancedMesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly nor: THREE.BufferAttribute;
  /** Suckers: how far from the tip each pair sits. */
  private readonly pairs: number[] = [];

  constructor(
    private readonly arms: Arm[],
    material: THREE.Material,
  ) {
    const per = (RINGS + 1) * (SIDES + 1);
    const n = per * arms.length;
    const g = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    this.nor = new THREE.BufferAttribute(new Float32Array(n * 3), 3).setUsage(THREE.DynamicDrawUsage);
    const col = new Float32Array(n * 3);
    const rest = new Float32Array(n * 4);
    const idx: number[] = [];
    const c = new THREE.Color();
    const plum = new THREE.Color(PLUM);
    const belly = new THREE.Color(BELLY);
    const coral = new THREE.Color(CORAL);
    arms.forEach((_, k) => {
      for (let i = 0; i <= RINGS; i++) {
        const t = i / RINGS;
        for (let j = 0; j <= SIDES; j++) {
          const q = k * per + i * (SIDES + 1) + j;
          const a = (j / SIDES) * Math.PI * 2;
          // pale where the suckers sit, plum along the back
          const inside = Math.cos(a);
          c.copy(coral).lerp(plum, smooth(-inside, 0.1, 1) * 0.72 * (1 - t * 0.35));
          c.lerp(belly, smooth(inside, 0.3, 0.78) * 0.9);
          col.set([c.r, c.g, c.b], q * 3);
          const r = 1.05 - t * 0.7;
          rest.set([Math.cos(a) * r + k * 17.3, (1 - Math.pow(1 - t, 1.22)) * 15, Math.sin(a) * r, smooth(-inside, -0.25, 0.35) * (1 - smooth(t, 0.75, 0.95))], q * 4);
          if (i < RINGS && j < SIDES) idx.push(q, q + 1, q + SIDES + 1, q + 1, q + SIDES + 2, q + SIDES + 1);
        }
      }
    });
    g.setAttribute('position', this.pos);
    g.setAttribute('normal', this.nor);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    g.setAttribute('rest', new THREE.BufferAttribute(rest, 4));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(g, material);
    this.mesh.frustumCulled = false;

    for (let d = 0.5; d < 24 && this.pairs.length < 34; d += thick(d) * 0.86) this.pairs.push(d);
    const cup = turned([[0.9, -0.2], [1.06, 0.16], [0.98, 0.4], [0.8, 0.5], [0.62, 0.42], [0.5, 0.24], [0.34, 0.12], [0.0, 0.1]], 14);
    const p = cup.attributes.position;
    const cc = new Float32Array(p.count * 3);
    for (let i = 0; i < p.count; i++) {
      const r = Math.hypot(p.getX(i), p.getZ(i));
      c.set('#8e1f4c').lerp(new THREE.Color('#ffd8bd'), smooth(r, 0.4, 0.62));
      cc.set([c.r, c.g, c.b], i * 3);
    }
    cup.setAttribute('color', new THREE.BufferAttribute(cc, 3));
    const cm = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34 }), { rim: '#ffb08a', rimK: 0.1, wrap: 0.05 });
    this.cups = new THREE.InstancedMesh(cup, cm, arms.length * this.pairs.length * 2);
    this.cups.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.cups.frustumCulled = false;
    this.cups.userData.noCast = true;
  }

  update(): void {
    const { arms, pairs, cups } = this;
    const pos = this.pos.array as Float32Array;
    const nor = this.nor.array as Float32Array;
    let q = 0;
    let cup = 0;
    for (const arm of arms) {
      const { line, dir, inn, from } = arm;
      for (let i = 0; i <= RINGS; i++) {
        const d = from[i];
        const r = arm.radius(d);
        const slope = clamp((arm.radius(d + 0.02) - arm.radius(Math.max(0, d - 0.02))) / (d < 0.02 ? 0.02 + d : 0.04), -6, 6);
        // pressed flat where it lies on the ground
        const f = arm.flat * Math.exp(-((d / 7) ** 2));
        const [ka, kb] = [1 - 0.3 * f, 1 + 0.3 * f];
        const o = i * 3;
        nn.set(inn[o], inn[o + 1], inn[o + 2]);
        v0.set(dir[o], dir[o + 1], dir[o + 2]);
        bb.crossVectors(v0, nn);
        for (let j = 0; j <= SIDES; j++, q++) {
          const a = (j / SIDES) * Math.PI * 2;
          const ca = Math.cos(a);
          const sa = Math.sin(a);
          // a little flatter on the side with the suckers
          const x = ca * r * ka * (ca > 0 ? 0.88 : 1);
          const y = sa * r * kb;
          pos[q * 3] = line[o] + nn.x * x + bb.x * y;
          pos[q * 3 + 1] = line[o + 1] + nn.y * x + bb.y * y;
          pos[q * 3 + 2] = line[o + 2] + nn.z * x + bb.z * y;
          v1.set(0, 0, 0).addScaledVector(nn, ca / ka).addScaledVector(bb, sa / kb).normalize().addScaledVector(v0, slope).normalize();
          nor[q * 3] = v1.x;
          nor[q * 3 + 1] = v1.y;
          nor[q * 3 + 2] = v1.z;
        }
      }
      for (const d of pairs) {
        const hidden = d > arm.len - 1.5;
        const at = arm.ringAt(d);
        const i = Math.min(RINGS - 1, Math.floor(at));
        const k = at - i;
        const f = arm.flat * Math.exp(-((d / 7) ** 2));
        const r = arm.radius(d);
        for (const s of [-1, 1]) {
          if (hidden) {
            cups.setMatrixAt(cup++, GONE);
            continue;
          }
          const o = i * 3;
          nn.set(mix(inn[o], inn[o + 3], k), mix(inn[o + 1], inn[o + 4], k), mix(inn[o + 2], inn[o + 5], k)).normalize();
          v0.set(mix(dir[o], dir[o + 3], k), mix(dir[o + 1], dir[o + 4], k), mix(dir[o + 2], dir[o + 5], k)).normalize();
          bb.crossVectors(v0, nn);
          const a = 0.52 * s;
          v1.set(0, 0, 0).addScaledVector(nn, Math.cos(a)).addScaledVector(bb, Math.sin(a));
          v2.crossVectors(v0, v1);
          const size = r * 0.4;
          m4.set(
            v0.x * size, v1.x * size, v2.x * size, mix(line[o], line[o + 3], k) + (nn.x * Math.cos(a) * 0.88 * (1 - 0.3 * f) + bb.x * Math.sin(a) * (1 + 0.3 * f)) * r,
            v0.y * size, v1.y * size, v2.y * size, mix(line[o + 1], line[o + 4], k) + (nn.y * Math.cos(a) * 0.88 * (1 - 0.3 * f) + bb.y * Math.sin(a) * (1 + 0.3 * f)) * r,
            v0.z * size, v1.z * size, v2.z * size, mix(line[o + 2], line[o + 5], k) + (nn.z * Math.cos(a) * 0.88 * (1 - 0.3 * f) + bb.z * Math.sin(a) * (1 + 0.3 * f)) * r,
            0, 0, 0, 1,
          );
          cups.setMatrixAt(cup++, m4);
        }
      }
    }
    this.pos.needsUpdate = this.nor.needsUpdate = true;
    cups.instanceMatrix.needsUpdate = true;
  }
}
const GONE = new THREE.Matrix4().makeScale(0, 0, 0);

// ───────────────────────────── what she holds ─────────────────────────────

const HAT = ['#ffc21f', '#12a79a', '#fff0d8', '#2a5fd0'];

function partyHat(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const gloss = mats.get('gloss');
  // bands that wind around the cone
  const cols = HAT.map((c) => new THREE.Color(c));
  b.add(gloss, new THREE.ConeGeometry(1.12, 2.7, 40, 16, true), (x, y, z, out) => out.copy(cols[(((Math.floor((Math.atan2(z, x) / (Math.PI * 2)) * 4 + y * 1.1) % 4) + 4) % 4)]), [0, 1.35, 0]);
  b.add(gloss, ring(1.12, 0.07, 40, 8), '#fff6e6', [0, 0.02, 0], [Math.PI / 2, 0, 0]);
  const tuft = mats.get('cloth', 0.5);
  for (let i = 0; i < 26; i++) {
    const a = i * 2.4;
    const y = 1 - (i / 25) * 2;
    const r = Math.sqrt(1 - y * y);
    b.add(tuft, cone(0.1, 0.55, 6), i % 3 ? '#ff5f7a' : '#ffd23f', [Math.cos(a) * r * 0.2, 2.78 + y * 0.2, Math.sin(a) * r * 0.2], [0, 0, 0]);
  }
  b.add(tuft, ball(0.36, 16, 12), '#ff5f7a', [0, 2.8, 0]);
  b.into(g);
  return g;
}

/** A paper parasol for a drink – for somebody her size. */
function cocktailUmbrella(mats: Mats, paper: THREE.Material): THREE.Group {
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
  const wood = mats.get('wood', 0.5);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * Math.PI * 2 + Math.PI / n;
    b.add(wood, taper([[Math.cos(a) * 0.1, up + 0.36, Math.sin(a) * 0.1], [Math.cos(a) * R * 0.5, up - 0.03, Math.sin(a) * R * 0.5], [Math.cos(a) * R * 0.98, up - 0.44, Math.sin(a) * R * 0.98]], [0.03, 0.03], 5, 4), '#e8c792');
  }
  b.add(wood, cyl(0.075, 0.075, 4.6, 10), '#efd3a2', [0, up + 0.55 - 2.3, 0]);
  b.add(mats.get('gloss'), ball(0.13, 12, 8), '#ff4f8b', [0, up + 0.62, 0]);
  b.into(g);
  return g;
}

/** Inflatable armbands. Safety first. */
function armband(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const rubber = mats.get('jelly');
  for (const y of [-0.42, 0.42]) b.add(rubber, ring(1, 0.36, 40, 14), '#1fa3e6', [0, y, 0], [Math.PI / 2, 0, 0]);
  b.add(rubber, ring(1.27, 0.07, 40, 8), '#fff3e0', [0, 0, 0], [Math.PI / 2, 0, 0]);
  b.add(rubber, cyl(0.09, 0.07, 0.26, 10), '#fff3e0', [0, 0.45, 1.42], [Math.PI / 2, 0, 0]);
  b.into(g);
  return g;
}

/** A sparkler: a grey stick, and a star at the end that never looks the same twice. */
function sparkler(mats: Mats): { root: THREE.Group; star: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> } {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('metal', 0.5), cyl(0.045, 0.045, 3.4, 8), '#8a8a92', [0, 1.7, 0]);
  b.add(mats.get('matte'), cyl(0.1, 0.1, 1.2, 8), '#5a5560', [0, 2.7, 0]);
  b.into(g);
  const star = new THREE.Mesh(
    new THREE.PlaneGeometry(4.6, 4.6),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: { uTime: { value: 0 } },
      vertexShader: /* glsl */ `
        varying vec2 vP;
        void main() {
          vP = uv * 2.0 - 1.0;
          vec4 c = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float k = length(modelMatrix[1].xyz);
          gl_Position = projectionMatrix * (c + vec4(position.xy * k, 0.0, 0.0));
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uTime;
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
            float ray = smoothstep(0.5, 0.0, x * (0.2 + r * 1.9)) * smoothstep(len, len * 0.7, r) * step(0.25, h1(id * 3.0 + f));
            s += ray * (0.35 + 1.5 * smoothstep(len * 0.72, len * 0.95, r));
          }
          float core = exp(-r * r * 60.0) * 6.0 + exp(-r * 6.0) * 0.8;
          vec3 c = mix(vec3(1.0, 0.62, 0.2), vec3(1.0, 0.93, 0.75), smoothstep(0.7, 0.1, r));
          gl_FragColor = vec4(c * (s * 1.5 + core) * smoothstep(1.0, 0.8, r), 1.0);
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
function coconut(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('bark', 0.8), turned([[0, -1.15], [0.55, -1.02], [0.98, -0.55], [1.12, 0], [1.02, 0.42]], 26), '#6e4526');
  b.add(mats.get('matte'), turned([[1.02, 0.42], [0.94, 0.5], [0.82, 0.42], [0.76, 0.2]], 26), '#fff6e8');
  b.add(mats.get('gloss'), new THREE.CircleGeometry(0.82, 26).rotateX(-Math.PI / 2), '#fff0d8', [0, 0.26, 0]);
  b.add(mats.get('gloss'), taper([[0.2, -0.2, 0], [0.42, 1.5, 0.1], [0.5, 1.9, 0.12], [0.95, 2.2, 0.2]], [0.085, 0.085], 10, 22), stripes(['#ff4f6d', '#fff6ea'], 0.24, 'y'));
  b.add(mats.get('matte'), new THREE.CylinderGeometry(0.56, 0.56, 0.12, 26), (x, y, z, out) => out.set(Math.hypot(x + 0.86, y - 0.72, z - 0.1) > 0.46 ? '#ff8a1f' : '#ffc55a'), [-0.86, 0.72, 0.1], [Math.PI / 2, 0, 0.3]);
  b.into(g);
  return g;
}

// ───────────────────────────── Birthe ─────────────────────────────

/** A blow: the arm comes up, reaches over, hangs – and lands. */
const RISE = 0.5;
const REACH = 0.36;
const HANG = 0.16;
const FALL = 0.13;
const HOLD = 0.46;
const BACK = 0.95;

interface Blow {
  arm: Reacher;
  /** In her own space. */
  to: THREE.Vector3;
  t: number;
  hit: boolean;
  onHit: () => void;
  done: () => void;
  up: Line;
  over: Line;
  drawn: Line;
  down: Line;
  from: Line;
}

export class Birthe implements Resident {
  readonly root = new THREE.Group();
  readonly name = 'Birthe';
  reach = 2.6;
  /** 0 = dozing with her chin in the water, 1 = wide awake. */
  awake = 0.4;
  private awakeNow = 0.4;
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly hat: THREE.Group;
  private readonly eyes: SeaEye[] = [];
  private readonly smile: THREE.Mesh;
  private readonly move: SkinMove = { uPuff: { value: 0 }, uLag: { value: new THREE.Vector2() } };
  private readonly front: Reacher[];
  private readonly free: Curler[];
  private readonly arms: Arm[];
  private readonly skin: ArmSkin;
  private readonly rings: Ring[] = [];
  private readonly spray: Spray;
  private readonly held: { umbrella: THREE.Group; drink: THREE.Group; spark: ReturnType<typeof sparkler>; bands: { g: THREE.Group; arm: Curler; d: number }[] };
  private t = Math.random() * 20;
  private yaw = 0;
  private pitch = 0;
  private roll = 0;
  private readonly target = new THREE.Vector3(0, 6, 40);
  private readonly drift = new THREE.Vector3(0, 6, 40);
  private seen = 99;
  private glance = 1;
  private blinkT = 2;
  private blink = 0;
  private winkT = 7;
  private wink = 0;
  private waveT = 4;
  private waving = 0;
  private surprise = 0;
  private glee = 0;
  private lagV = new THREE.Vector2();
  private was = new THREE.Vector3();
  private blow: Blow | null = null;
  private placed = false;

  constructor(
    mats: Mats,
    private readonly surf: Surf,
    private readonly ground: (x: number, z: number) => number,
    paper: THREE.Material,
  ) {
    const s = shapes();
    const face = skin(this.move);
    const still = skin({ uPuff: { value: 0 }, uLag: { value: new THREE.Vector2() } });
    this.root.add(this.body);
    this.body.add(this.head);
    this.head.add(new THREE.Mesh(s.head, face));
    this.root.add(new THREE.Mesh(s.skirt, still));
    for (const x of [-1, 1]) {
      const e = new SeaEye(1.3, x, still);
      e.root.position.set(x * 2.14, 4.28, 2.72);
      e.root.rotation.y = x * 0.2;
      this.eyes.push(e);
      this.head.add(e.root);
    }
    this.smile = new THREE.Mesh(s.mouth, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35 }));
    this.smile.userData.noCast = true;
    this.head.add(this.smile);
    this.hat = partyHat(mats);
    this.head.add(this.hat);

    this.front = [1, -1].map((x) => new Reacher(x));
    const pose = (lean: number, curl: number, start: number, sway: number, len: number, wind = 0, grip = 0): Pose => ({ lean, curl, start, sway, len, wind, grip });
    this.free = [
      new Curler(AROUND[2] * DEG, pose(-0.2, 1.5, 0.34, 0.1, 15.5, -8.4, 0.23), 0.4),
      new Curler(AROUND[3] * DEG, pose(-0.3, 1.2, 0.36, 0.14, 15, 8.4, 0.23), 2.1),
      new Curler(AROUND[4] * DEG, pose(-0.2, 5.6, 0.46, 0.14, 18), 3.3),
      new Curler(AROUND[5] * DEG, pose(-0.12, 1.55, 0.36, 0.1, 18.5, 5.7, 0.33), 4.9),
      new Curler(AROUND[6] * DEG, pose(-0.1, 5.4, 0.45, 0.25, 17), 1.2),
      new Curler(AROUND[7] * DEG, pose(-0.06, 5.0, 0.4, 0.25, 16.5), 5.7),
    ];
    this.arms = [...this.front, ...this.free];
    this.skin = new ArmSkin(this.arms, still);
    this.root.add(this.skin.mesh, this.skin.cups);

    const umbrella = cocktailUmbrella(mats, paper);
    const drink = coconut(mats);
    const spark = sparkler(mats);
    const bands = [
      { g: armband(mats), arm: this.free[1], d: 8.2 },
      { g: armband(mats), arm: this.free[2], d: 9.6 },
    ];
    this.held = { umbrella, drink, spark, bands };
    this.root.add(umbrella, drink, spark.root, ...bands.map((b) => b.g));
    this.spray = new Spray(170, (x, z) => Math.max(surf.level, ground(x, z)) - 0.05);
    this.rings.push(surf.ring(0, 0, 4.1, 0));
    for (let i = 0; i < 8; i++) this.rings.push(surf.ring(0, 0, 1, 0));
  }

  /** The drops fly in the world, not in her space. */
  get splashes(): THREE.Object3D {
    return this.spray.mesh;
  }

  watch(at: THREE.Vector3): void {
    this.target.copy(at);
    this.seen = 0;
  }

  /** 0–1 while the arm is in the air before the blow. */
  get threat(): number {
    const b = this.blow;
    return b && !b.hit ? clamp(b.t / 1.05) : 0;
  }

  strike(at: THREE.Vector3, hit: () => void): Promise<void> {
    if (this.blow) return Promise.resolve();
    if (!this.placed) this.settle();
    this.root.updateWorldMatrix(true, false);
    const to = this.root.worldToLocal(at.clone());
    const arm = this.front[to.x < 0 ? 1 : 0];
    return new Promise((done) => {
      const b: Blow = { arm, to, t: 0, hit: false, onHit: hit, done, up: newLine(), over: newLine(), drawn: newLine(), down: newLine(), from: newLine() };
      this.lineUp(b);
      this.blow = b;
    });
  }

  // ═════════════════════════════ the arms in front ═════════════════════════════

  /** The ground at a point of her own space, in her own height. */
  private floorAt(x: number, z: number): number {
    v2.set(x, 0, z).applyMatrix4(this.root.matrixWorld);
    const s = this.root.scale.y || 1;
    return (Math.max(this.surf.level - 0.6, this.ground(v2.x, v2.z)) - this.root.position.y) / s;
  }

  /** Where the two front arms lie when they've nothing to do: over the edge of the beach. */
  private settle(): void {
    this.root.updateWorldMatrix(true, false);
    for (const a of this.front) {
      const { s, rest } = a;
      const lie = (x: number, z: number, up: number) => Math.max(0, this.floorAt(x, z)) + up;
      rest[0].set(s * 3.0, -2.1, 1.4);
      rest[1].set(s * 5.4, -1.5, 2.7);
      rest[2].set(s * 7.5, 0.5, 3.8);
      rest[3].set(s * 8.7, Math.max(1.5, lie(s * 8.7, 5.2, 1.0)), 5.2);
      rest[4].set(s * 8.5, lie(s * 8.5, 7.0, 0.72), 7.0);
      rest[5].set(s * 7.2, lie(s * 7.2, 8.2, 0.5), 8.2);
      rest[6].set(s * 5.5, lie(s * 5.5, 8.3, 0.4), 8.3);
      a.at.forEach((p, i) => p.copy(rest[i]));
    }
    this.placed = true;
  }

  /** Work out the poses of one blow. */
  private lineUp(b: Blow): void {
    const { arm, to } = b;
    const { s } = arm;
    const root = v0.set(s * 3.0, -2.1, 1.4);
    // it leaves the water between her side and the target
    const wx = clamp(mix(s * 6.4, to.x, 0.3), -9.5, 9.5);
    const wz = 3.9;
    const [dx, dz] = [to.x - wx, to.z - wz];
    const D = Math.hypot(dx, dz) || 1;
    const [ex, ez] = [dx / D, dz / D];
    const at = (p: THREE.Vector3, q: number, y: number) => p.set(wx + dx * q, y, wz + dz * q);
    b.from.forEach((p, i) => p.copy(arm.at[i]));

    // up like a snake: back, then forward again with the tip nodding
    b.up[0].copy(root);
    b.up[1].set(mix(s * 5.6, wx, 0.4), -0.9, 3.0);
    b.up[2].set(mix(s * 6.6, wx, 0.6) + s * 0.7, 2.7, 3.3);
    b.up[3].set(mix(s * 6.6, wx, 0.6) + s * 0.2, 5.8, 1.9);
    b.up[4].set(mix(s * 6.2, wx, 0.6) - s * 0.7, 8.7, 2.7);
    b.up[5].set(mix(s * 6.0, wx, 0.6) - s * 0.3 + ex * 1.5, 9.3, 5.4);
    b.up[6].set(mix(s * 6.0, wx, 0.6) + ex * 2.6, 7.2, 7.0);

    // over the court, the tip hanging down above the target
    const top = 7.4 + clamp(D - 8, 0, 14) * 0.13;
    b.over[0].copy(root);
    b.over[1].set(wx, -0.7, wz - 0.6);
    at(b.over[2], 0.02, 3.4);
    at(b.over[3], 0.18, top - 0.5);
    at(b.over[4], 0.56, top + 1.5);
    at(b.over[5], 0.95, top + 0.3);
    at(b.over[6], 1.04, top - 2.5 + to.y * 0.4);

    // drawn back like a whip
    b.over.forEach((p, i) => b.drawn[i].copy(p));
    b.drawn[4].y += 1.1;
    b.drawn[5].addScaledVector(v1.set(ex, 0, ez), -1.6).y += 2.2;
    b.drawn[6].addScaledVector(v1.set(ex, 0, ez), -0.6).y += 2.7;

    // flat along the ground, the tip rolled up around the target
    const floor = to.y;
    const hump = clamp((D - 5.5) / 8, 0.22, 1);
    b.down[0].copy(root);
    b.down[1].set(wx, -0.55, wz - 0.4);
    at(b.down[2], 0.2, 1.1 + 1.7 * hump + floor * 0.3);
    at(b.down[3], 0.46, 0.9 + 2.3 * hump + floor * 0.5);
    b.down[4].set(to.x - ex * 3.1, floor + 0.78, to.z - ez * 3.1);
    b.down[5].set(to.x + ex * 0.5 + ez * s * 0.1, floor + 0.6, to.z + ez * 0.5 - ex * s * 0.1);
    b.down[6].set(to.x + ex * 1.5 - ez * s * 1.5, floor + 0.46, to.z + ez * 1.5 + ex * s * 1.5);
  }

  /** From one pose to another; the root goes first and the tip comes last. */
  private blend(out: Line, a: Line, b: Line, k: number, late: number): void {
    for (let i = 0; i < POINTS; i++) out[i].lerpVectors(a[i], b[i], clamp(k * (1 + late) - (late * i) / (POINTS - 1)));
  }

  private moveBlow(dt: number): void {
    const b = this.blow;
    if (!b) return;
    const was = b.t;
    b.t += dt;
    const { t, arm } = b;
    const { at } = arm;
    const T1 = RISE;
    const T2 = T1 + REACH;
    const T3 = T2 + HANG;
    const T4 = T3 + FALL;
    if (was === 0) this.splashAt(arm, 26, 3.4, 8.5);
    if (t < T1) {
      this.blend(at, b.from, b.up, ease.outCubic(t / T1), 0.7);
    } else if (t < T2) {
      this.blend(at, b.up, b.over, ease.inOutSine((t - T1) / REACH), 0.35);
    } else if (t < T3) {
      const k = (t - T2) / HANG;
      this.blend(at, b.over, b.drawn, ease.outQuad(k), 0);
      at[6].x += Math.sin(t * 60) * 0.16 * k;
      at[5].x += Math.sin(t * 60 + 1) * 0.08 * k;
    } else if (t < T4) {
      const k = (t - T3) / FALL;
      this.blend(at, b.drawn, b.down, k * k, 0.45);
    } else {
      if (!b.hit) {
        b.hit = true;
        arm.flat = 1;
        arm.bulge = 0.5;
        arm.bulgeAt = 0;
        this.surprise = 1;
        this.glee = 1;
        v1.copy(b.to).applyMatrix4(this.root.matrixWorld);
        this.spray.crown(v1, 40, 6.5, 7.5, 0.13, 1.6);
        this.spray.crown(v1, 22, 3.6, 9.5, 0.1, 1.0);
        b.onHit();
      }
      const k = t - T4;
      arm.bulgeAt = k * 17;
      arm.bulge = 0.5 * Math.exp(-k * 3.4);
      if (k < HOLD) {
        b.down.forEach((p, i) => at[i].copy(p));
        // it bounces once, and the shake runs back towards her
        at[4].y += Math.abs(Math.sin(k * 15)) * 0.45 * Math.exp(-k * 8);
        at[3].y += Math.sin(k * 24) * 0.7 * Math.exp(-k * 6.5);
        at[2].y += Math.sin(k * 24 - 1.2) * 0.6 * Math.exp(-k * 6);
        arm.flat = 0.45 + 0.55 * Math.exp(-k * 9);
      } else {
        // home again: the tip is dragged back over the sand and into the water
        const q = clamp((k - HOLD) / BACK);
        const drag = ease.inOutSine(clamp(q / 0.72));
        const home = smooth(q, 0.42, 1);
        for (let i = 0; i < POINTS; i++) {
          const p = b.down[i];
          const near = b.down[1];
          const pull = drag * clamp((i - 1) / 3) * 0.86;
          at[i].lerpVectors(p, near, pull);
          if (i > 1) at[i].y = Math.max(p.y * (1 - pull * 0.6), this.floorAt(at[i].x, at[i].z) + 0.45);
          at[i].lerp(arm.rest[i], home);
        }
        arm.flat = 0.45 * (1 - q);
        if (q >= 1) {
          arm.flat = arm.bulge = 0;
          this.blow = null;
          b.done();
        }
      }
    }
    // it's just been under water: it drips
    if (t < T3 && Math.random() < dt * 60) {
      const i = Math.floor(Math.random() * (RINGS - 14)) + 12;
      v1.fromArray(arm.line, i * 3);
      v1.y -= arm.radius(arm.from[i]) * 0.9;
      v1.applyMatrix4(this.root.matrixWorld);
      if (v1.y > this.surf.level + 0.5) this.spray.drop(v1.x, v1.y, v1.z, (Math.random() - 0.5) * 0.6, -0.5, (Math.random() - 0.5) * 0.6, 0.06 + Math.random() * 0.07);
    }
  }

  /** Water flies where an arm breaks the surface. */
  private splashAt(arm: Arm, n: number, out: number, up: number): void {
    const p = this.through(arm);
    if (!p) return;
    v1.set(p.x, 0.1, p.z).applyMatrix4(this.root.matrixWorld);
    this.spray.crown(v1, n, out, up, 0.13, 1);
  }

  /** Where an arm goes through the surface, and how thick it is there. */
  private through(arm: Arm): { x: number; z: number; r: number } | null {
    const { line } = arm;
    for (let i = 1; i <= RINGS - TIP; i++) {
      const [a, b] = [line[i * 3 - 2], line[i * 3 + 1]];
      if (a < 0 && b >= 0) {
        const k = -a / (b - a);
        return { x: mix(line[i * 3 - 3], line[i * 3], k), z: mix(line[i * 3 - 1], line[i * 3 + 2], k), r: arm.radius(arm.from[i]) };
      }
    }
    return null;
  }

  // ═════════════════════════════ all the time ═════════════════════════════

  /** Put something at a point of an arm, `d` units from the tip. */
  private hold(o: THREE.Object3D, arm: Arm, d: number, off = 0): void {
    const i = Math.round(arm.ringAt(d));
    o.position.set(arm.line[i * 3] + arm.inn[i * 3] * off, arm.line[i * 3 + 1] + arm.inn[i * 3 + 1] * off, arm.line[i * 3 + 2] + arm.inn[i * 3 + 2] * off);
  }

  update(dt: number): void {
    if (!this.placed) this.settle();
    this.t += dt;
    const { t } = this;
    this.awakeNow += ((this.blow ? 1 : this.awake) - this.awakeNow) * (1 - Math.exp(-dt * 2.6));
    const w = this.awakeNow;
    this.root.updateWorldMatrix(true, false);
    this.surprise *= Math.exp(-dt * 1.9);
    this.glee *= Math.exp(-dt * 0.9);

    // ── the front arms ──
    for (const a of this.front) {
      const mine = this.blow?.arm === a;
      if (!mine) {
        // the tip drums on the sand when she's bored
        const beat = (t * (0.8 + w * 0.5) + (a.s > 0 ? 0 : 1.7)) % 5.2;
        const tap = beat < 1.6 ? Math.abs(Math.sin(beat * Math.PI * 2.5)) * (0.35 + w * 0.5) : 0;
        const sway = Math.sin(t * 0.9 + a.s) * 0.16;
        a.at.forEach((p, i) => {
          p.copy(a.rest[i]);
          p.x += sway * (i / 6) * (i > 4 ? 1.6 : 1);
          if (i > 1 && i < 5) p.y += Math.sin(t * 1.1 + a.s * 1.3 - i) * 0.1;
        });
        a.at[6].y += tap;
        a.at[5].y += tap * 0.4;
      }
      a.out.set(a.s * 0.1, 0, 1).normalize();
      if (mine) a.out.lerp(v1.set(this.blow!.to.x - a.at[1].x, 0, this.blow!.to.z - a.at[1].z).normalize(), smooth(this.blow!.t, 0.1, 0.6) * (1 - smooth(this.blow!.t, 2, 2.5))).normalize();
    }
    this.moveBlow(dt);
    for (const a of this.front) a.update();

    // ── the others ──
    this.waveT -= dt * (0.6 + w);
    if (this.waveT < 0) {
      this.waveT = 9 + Math.random() * 7;
      this.waving = 2.6;
    }
    this.waving = Math.max(0, this.waving - dt);
    const hi = smooth(Math.min(this.waving, 2.6 - this.waving), 0, 0.45);
    const waver = this.free[1];
    waver.want.lean = mix(waver.home.lean, -0.1, hi);
    waver.want.curl = mix(waver.home.curl, 0.7, hi);
    waver.swing = Math.sin(t * 7.5) * 0.5 * hi;
    const joy = Math.max(this.glee, this.blow ? 0.6 : 0);
    this.free.forEach((a, i) => {
      if (i !== 1) a.want.curl = a.home.curl * (1 - joy * 0.25);
      a.want.len = a.home.len * (0.9 + w * 0.08 + joy * 0.07);
      a.update(dt, t, w + joy * 0.8);
    });
    this.skin.update();

    // ── what she holds ──
    const { umbrella, drink, spark, bands } = this.held;
    umbrella.position.copy(this.free[0].hand);
    umbrella.rotation.set(Math.sin(t * 0.7) * 0.07 + 0.2, t * 0.25, -0.2 + Math.sin(t * 0.55) * 0.06);
    drink.position.copy(this.free[3].hand);
    drink.rotation.set(Math.sin(t * 0.9 + 1) * 0.07 + 0.12, 0.6, Math.sin(t * 0.8) * 0.08);
    spark.root.position.copy(this.free[1].hand);
    spark.root.position.y -= 0.7;
    spark.root.rotation.set(0.2, 0, 0.3 + Math.sin(t * 1.3) * 0.16 + waver.swing * 0.9);
    spark.star.material.uniforms.uTime.value = t;
    for (const b of bands) {
      const i = Math.round(b.arm.ringAt(b.d));
      this.hold(b.g, b.arm, b.d);
      v0.fromArray(b.arm.dir, i * 3);
      nn.fromArray(b.arm.inn, i * 3);
      bb.crossVectors(nn, v0);
      b.g.quaternion.setFromRotationMatrix(m4.makeBasis(bb, v0, nn.negate()));
      b.g.scale.setScalar(b.arm.radius(b.arm.from[i]) * 1.02);
    }

    this.think(dt, w);

    // ── the water around her ──
    const r = this.rings;
    const s = this.root.scale.x;
    v1.set(this.body.position.x, 0, this.body.position.z + 0.3).applyMatrix4(this.root.matrixWorld);
    const wet = this.ground(v1.x, v1.z) < this.surf.level - 0.3 ? 1 : 0;
    Object.assign(r[0], { x: v1.x, z: v1.z, r: 3.75 * s, power: wet });
    this.arms.forEach((a, i) => {
      const p = this.through(a);
      if (!p) return void (r[i + 1].power = 0);
      v1.set(p.x, 0, p.z).applyMatrix4(this.root.matrixWorld);
      Object.assign(r[i + 1], { x: v1.x, z: v1.z, r: p.r * s * 1.05, power: wet });
    });
    this.spray.update(dt);
  }

  /** Head, eyes and mouth. */
  private think(dt: number, w: number): void {
    const { t, head, body } = this;
    this.seen += dt;
    this.glance -= dt;
    if (this.glance < 0) {
      // nobody has asked her to look at anything: mostly she looks at you
      this.glance = 1.6 + Math.random() * 2.6;
      const q = Math.random();
      if (q < 0.55) this.drift.set((Math.random() - 0.5) * 8, 7 + Math.random() * 4, 40);
      else this.drift.set((Math.random() - 0.5) * 60, 3 + Math.random() * 14, 10 + Math.random() * 10);
    }
    const b = this.blow;
    const look = b ? v1.copy(b.to) : v1.copy(this.seen < 3 ? this.target : this.drift).applyMatrix4(m4.copy(this.root.matrixWorld).invert());
    look.y -= 4.3 + body.position.y;
    look.z -= 2;
    const yaw = clamp(Math.atan2(look.x, Math.max(2, look.z)), -1, 1);
    const pitch = clamp(Math.atan2(-look.y, Math.hypot(look.x, look.z)), -0.45, 0.7);
    const k = 1 - Math.exp(-dt * (2 + 4 * w));
    const wind = b && !b.hit ? smooth(b.t, 0, 0.5) : 0;
    this.yaw += (yaw * (0.4 + 0.3 * w) - this.yaw) * k;
    this.pitch += (pitch * 0.55 + (1 - w) * 0.05 - wind * 0.06 - this.pitch) * k;
    const tilt = Math.sin(t * 0.5) * 0.045 + this.yaw * 0.08 + (b ? -b.arm.s * wind * 0.12 : 0);
    this.roll += (tilt - this.roll) * k;
    head.rotation.set(this.pitch, this.yaw, this.roll, 'YXZ');

    // she rises and sinks with the sea, ducks before a blow and hops when it lands
    const sea = this.surf.at(this.root.position.x, this.root.position.z) - this.surf.level;
    const low = (1 - w) * 1.5;
    const hop = this.surprise * Math.sin(clamp(1 - this.surprise) * Math.PI) * 1.5;
    body.position.set(Math.sin(t * 0.43) * 0.25 + (b ? -b.arm.s * wind * 0.7 : 0), sea * 0.9 - low - wind * 0.45 + hop, Math.sin(t * 0.37) * 0.15 + wind * 0.5);

    // breath, and the top of the head following after
    const breath = Math.sin(t * (1.1 + w * 0.8));
    this.move.uPuff.value = 0.09 + breath * 0.1 - wind * 0.12 + this.surprise * 0.18;
    v0.set(body.position.x + this.yaw * 3.2, body.position.y, body.position.z + this.pitch * -3);
    const lag = this.move.uLag.value;
    if (dt > 0 && this.was.lengthSq() > 0) {
      this.lagV.x += (-lag.x * 70 - this.lagV.x * 6.5) * dt - (v0.x - this.was.x) * 7;
      this.lagV.y += (-lag.y * 70 - this.lagV.y * 6.5) * dt - (v0.z - this.was.z) * 7;
      lag.x = clamp(lag.x + this.lagV.x * dt, -1.3, 1.3);
      lag.y = clamp(lag.y + this.lagV.y * dt, -1.3, 1.3);
    }
    this.was.copy(v0);
    const p = this.move.uPuff.value;
    this.hat.position.set(1.62 + lag.x * 0.92 + p * 0.4, 9.18 + p * 0.85, -0.35 + lag.y * 0.92);
    this.hat.rotation.set(-0.02 + lag.y * 0.1, 0, -0.42 - lag.x * 0.12);
    this.hat.scale.setScalar(1.28);

    // eyes
    this.blinkT -= dt;
    if (this.blinkT < 0) {
      this.blink = 1;
      this.blinkT = 2 + Math.random() * 4;
    }
    this.blink = Math.max(0, this.blink - dt * 6);
    this.winkT -= dt * (b ? 0 : 1);
    if (this.winkT < 0) {
      this.winkT = 11 + Math.random() * 12;
      this.wink = 0.62;
    }
    this.wink = Math.max(0, this.wink - dt);
    const shut = Math.sin(Math.min(1, this.blink) * Math.PI);
    this.eyes.forEach((e, i) => {
      e.open = 0.6 + 0.34 * w + this.surprise * 0.25;
      e.pupil = clamp(0.12 + 0.4 * w + wind * 0.4 + this.surprise * 0.5);
      e.brow = wind * 0.8 - this.surprise * 0.9 + 0.12;
      e.aim.set(clamp(yaw - this.yaw, -0.5, 0.5), clamp(this.pitch - pitch, -0.42, 0.42));
      e.update(dt, Math.max(shut, i === 0 ? smooth(this.wink, 0, 0.12) : 0));
    });
    const inf = this.smile.morphTargetInfluences!;
    const oh = clamp(this.surprise * 1.4 - 0.15);
    inf[1] += (oh - inf[1]) * (1 - Math.exp(-dt * 16));
    const laugh = clamp(this.glee * 1.2 - this.surprise * 1.6 + (this.wink > 0 ? 0.45 : 0) + wind * 0.35 + smooth(this.waving, 0, 0.4) * 0.5);
    inf[0] += (clamp(laugh, 0, 1 - inf[1]) - inf[0]) * (1 - Math.exp(-dt * 9));
  }
}
