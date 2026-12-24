import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cyl, pill, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { canvasTex, type Placement } from '../kit.ts';
import { box } from './kit.ts';
import { C, Outline, copies, drips, flag, join, rounded, sheet, twist, mend } from './slik-stuff.ts';
import type { Sweets } from './slik-sweets.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The big things in Slikland: the layer cake with candles, the kransekage
//  (almond rings, white icing, flags: no Danish New Year without one), the
//  rainbow of candy ropes, the birthday cake-man, the bag of pick-and-mix, the
//  dentist's toothbrush, signs of biscuit – and what's far away: mountains of
//  ice-cream cones, hills of ice cream and clouds of cotton candy.
// ─────────────────────────────────────────────────────────────────────────────

const { lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;

// ───────────────────────────── flames ─────────────────────────────

/** All the small flames on a cake as one mesh. Each turns to the viewer by itself. */
export function flames(at: V3[], h: number, time: THREE.IUniform<number>): THREE.Mesh {
  const corner: number[] = [];
  const foot: number[] = [];
  const idx: number[] = [];
  at.forEach((p, i) => {
    for (const [x, y] of [[-1, 0], [1, 0], [1, 1], [-1, 1]]) {
      corner.push(x, y, i * 1.7);
      foot.push(...p);
    }
    idx.push(i * 4, i * 4 + 1, i * 4 + 2, i * 4, i * 4 + 2, i * 4 + 3);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(foot, 3));
  g.setAttribute('corner', new THREE.Float32BufferAttribute(corner, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms: { uTime: time, uH: { value: h } },
      vertexShader: /* glsl */ `
        attribute vec3 corner; varying vec2 vC; varying float vS; uniform float uTime; uniform float uH;
        void main() {
          vC = corner.xy; vS = corner.z;
          vec3 f = (modelMatrix * vec4(position, 1.0)).xyz;
          float s = length(modelMatrix[1].xyz) * uH;
          vec2 to = normalize(cameraPosition.xz - f.xz + 1e-4);
          float lean = sin(uTime * 5.0 + vS * 3.0) * 0.08 + sin(uTime * 11.3 + vS) * 0.05;
          f += vec3(to.y, 0.0, -to.x) * (corner.x * 0.36 + lean * corner.y) * s + vec3(0.0, corner.y * s, 0.0);
          gl_Position = projectionMatrix * viewMatrix * vec4(f, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying vec2 vC; varying float vS; uniform float uTime;
        void main() {
          float y = vC.y; float w = 0.95 * pow(max(0.0, 1.0 - y), 0.72) * smoothstep(-0.05, 0.28, y);
          float d = abs(vC.x) / max(w, 0.001);
          float a = (1.0 - smoothstep(0.72, 1.0, d));
          float core = (1.0 - smoothstep(0.0, 0.9, d + y * 0.7));
          vec3 c = mix(vec3(1.5, 0.42, 0.05), vec3(2.0, 1.45, 0.62), core);
          c = mix(c, vec3(0.35, 0.55, 1.3), (1.0 - smoothstep(0.02, 0.2, y)) * 0.6);
          gl_FragColor = vec4(c, a * (0.75 + 0.25 * core));
        }`,
    }),
  );
  m.frustumCulled = false;
  m.renderOrder = 3;
  m.userData.noShadow = true;
  return m;
}

// ───────────────────────────── writing ─────────────────────────────

/** The few characters the candles are made of, as lines in a field 0.7 wide and 1 high. */
const LINES: Record<string, [number, number][][]> = {
  '0': [[[0.33, 1], [0.08, 0.82], [0.0, 0.5], [0.08, 0.18], [0.33, 0], [0.58, 0.18], [0.66, 0.5], [0.58, 0.82], [0.33, 1]]],
  '2': [[[0.03, 0.76], [0.14, 0.95], [0.36, 1], [0.58, 0.88], [0.6, 0.66], [0.44, 0.42], [0.2, 0.18], [0.03, 0]], [[0.03, 0], [0.35, 0.0], [0.64, 0]]],
  '7': [[[0.02, 1], [0.32, 1], [0.64, 1]], [[0.64, 1], [0.46, 0.62], [0.32, 0.3], [0.24, 0]]],
};

/** All signs share one picture: every sign gets a field of it. */
export class Signs {
  private canvas = document.createElement('canvas');
  private readonly tex: THREE.CanvasTexture;
  readonly mat: THREE.MeshStandardMaterial;
  private n = 0;

  constructor(private s: Sweets) {
    this.tex = canvasTex(1024, 1024, () => {});
    this.canvas = this.tex.image as HTMLCanvasElement;
    this.mat = s.ctx.mats.dress(new THREE.MeshStandardMaterial({ map: this.tex, vertexColors: true, transparent: true, roughness: 0.35, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }), { rimK: 0.05, wrap: 0.04 });
  }

  /** The writing as a plate `w` × `h` facing +z, at `z`. `lines`: text, size (share of the height), colour. */
  text(w: number, h: number, at: V3, lines: [string, number, string][], tilt = 0): void {
    const k = this.n++;
    const [cw, ch] = [512, 256];
    const [x0, y0] = [(k % 2) * cw, Math.floor(k / 2) * ch];
    const g = this.canvas.getContext('2d')!;
    g.save();
    g.beginPath();
    g.rect(x0, y0, cw, ch);
    g.clip();
    g.translate(x0 + cw / 2, y0);
    // the field has a fixed shape; the letters are squeezed so that they come out right on the sign
    g.scale((cw / ch) * (h / w), 1);
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const sum = lines.reduce((a, l) => a + l[1], 0);
    let y = (1 - sum) / 2;
    for (const [text, size, color] of lines) {
      let px = size * ch * 0.86;
      g.font = `700 ${px}px ${FONT_FUN}`;
      const room = (cw * 0.94) / ((cw / ch) * (h / w));
      const need = g.measureText(text).width;
      if (need > room) g.font = `700 ${(px *= room / need)}px ${FONT_FUN}`;
      g.fillStyle = color;
      g.fillText(text, 0, (y + size / 2) * ch);
      y += size;
    }
    g.restore();
    this.tex.needsUpdate = true;
    const p = new THREE.PlaneGeometry(w, h);
    const uv = p.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x0 + uv.getX(i) * cw) / 1024, 1 - (y0 + (1 - uv.getY(i)) * ch) / 1024);
    this.s.add(this.mat, p, '#ffffff', at, [0, 0, tilt]);
  }

  /** A sign of butter biscuit on two sticks of candy. `w` × `h`, its foot on the ground, facing +z. */
  skilt(w: number, h: number, up: number, lines: [string, number, string][], tilt = 0): void {
    const { s } = this;
    const fine = s.q > 0.7;
    const edge = (sh: THREE.Shape) => {
      // the crimped edge every such biscuit has
      const n = (l: number) => Math.round(l / (fine ? 0.3 : 0.42));
      const wave = fine ? [[0, 0], [0.25, 0.075], [0.5, 0.1], [0.75, 0.075]] : [[0, 0], [0.5, 0.11]];
      const pts: [number, number][] = [];
      const side = (ax: number, ay: number, bx: number, by: number) => {
        const k = n(Math.hypot(bx - ax, by - ay));
        for (let i = 0; i < k; i++)
          for (const [t, o] of wave) {
            const q = (i + t) / k;
            const l = Math.hypot(bx - ax, by - ay);
            pts.push([lerp(ax, bx, q) + ((by - ay) / l) * o, lerp(ay, by, q) - ((bx - ax) / l) * o]);
          }
      };
      side(-w / 2, -h / 2, w / 2, -h / 2);
      side(w / 2, -h / 2, w / 2, h / 2);
      side(w / 2, h / 2, -w / 2, h / 2);
      side(-w / 2, h / 2, -w / 2, -h / 2);
      pts.forEach(([x, y], i) => (i ? sh.lineTo(x, y) : sh.moveTo(x, y)));
    };
    const c = Math.cos(tilt);
    const k = Math.sin(tilt);
    s.add(s.stuff.bake, mend(plate(edge, 0.2, 0.05)), '#ecbd6f', [0, up + h / 2, 0], [0, 0, tilt]);
    // little holes along the edge
    const holes: THREE.Matrix4[] = [];
    const [nx, ny] = [Math.round(w / 0.62), Math.round(h / 0.62)];
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= ny; j++) {
        if (i > 0 && i < nx && j > 0 && j < ny) continue;
        const [x, y] = [(i / nx - 0.5) * (w - 0.42), (j / ny - 0.5) * (h - 0.42)];
        holes.push(new THREE.Matrix4().makeScale(0.055, 0.055, 0.02).setPosition(x * c - y * k, up + h / 2 + x * k + y * c, 0.153));
      }
    s.add(s.stuff.bake, copies(new THREE.IcosahedronGeometry(1, fine ? 1 : 0), holes), '#8a5526');
    this.text(w * 0.9, h * 0.86, [0, up + h / 2, 0.175], lines, tilt);
    for (const x of [-1, 1]) {
      const [g0, g1] = twist([[x * w * 0.3, -0.4, -0.22], [x * w * 0.3, up * 0.5, -0.22], [x * w * 0.3, up + h * 0.75, -0.22]], 0.13, { colors: 2, turns: 3.2, rings: fine ? 44 : 28, sides: fine ? 14 : 8 });
      s.add(s.gloss, g0, C.white).add(s.gloss, g1, C.berry);
    }
  }
}

// ───────────────────────────── the layer cake ─────────────────────────────

/** Radius and height of the three layers, bottom to top. */
const TIERS: [number, number][] = [[10, 5], [7.2, 4.4], [4.6, 3.8]];

/** The birthday cake of the year: 10 wide each way, 13.2 high without its candles. Returns where the flames and the raspberries go (in its own space). */
export function lagkage(s: Sweets, fine = true): { fire: V3[]; digits: V3[]; berries: Placement[] } {
  const { stuff, gloss, rng } = s;
  const fire: V3[] = [];
  const digits: V3[] = [];
  const berries: Placement[] = [];
  const glaze = ['#ee7fa4', '#fff1e2', '#47210f'];
  let y = 0;
  s.add(stuff.paper, turned([[0, 0.02], [11.4, 0.02], [11.5, 0.1], [11.3, 0.16], [0, 0.18]], 72), C.white);
  const lace: THREE.Matrix4[] = [];
  for (let i = 0; i < 56; i++) lace.push(new THREE.Matrix4().makeScale(0.75, 0.08, 0.75).setPosition(Math.cos((i / 56) * TAU) * 11.5, 0.08, Math.sin((i / 56) * TAU) * 11.5));
  s.add(stuff.paper, copies(cyl(1, 1, 1, 14), lace), C.white);
  TIERS.forEach(([r, h], k) => {
    const line = Outline.circle(r, fine ? 0.24 : 0.5);
    s.b.base.multiply(tmpM.makeTranslation(0, y, 0));
    s.slab(line, h - 0.16, glaze[k], { sponge: k === 1 ? '#f4d6a0' : k === 2 ? '#7a4524' : '#efc98d', jam: k === 2 ? '#f08fb0' : C.berry, long: [0.5, h * 0.62], edge: 0.6 });
    // whipped cream along the edge, and a raspberry between every two
    const n = Math.round((TAU * (r - 1)) / (k === 2 ? 1.75 : 2.1));
    for (let i = 0; i < n; i++) {
      const a = (i / n) * TAU;
      const rr = r - 1.0;
      s.b.base.multiply(tmpM.compose(tmpV.set(Math.cos(a) * rr, h - 0.05, Math.sin(a) * rr), tmpQ.setFromAxisAngle(UP, -a), tmpS.set(0.82, 0.82, 0.82)));
      s.top(k === 1 ? '#f9c3d2' : C.cream);
      s.b.base.multiply(tmpM.invert());
      const b = ((i + 0.5) / n) * TAU;
      if (k < 2 || i % 2) berries.push({ x: Math.cos(b) * rr, y: y + h - 0.05, z: Math.sin(b) * rr, rot: rng.range(0, 6), scale: 1.05 });
    }
    s.b.base.multiply(tmpM.makeTranslation(0, -y, 0));
    // sugar pearls where one layer stands on the next
    s.perler(r + 0.12, Math.round((TAU * r) / 0.62), 0.27, k === 0 ? '#fff4e6' : k === 1 ? '#f9c3d2' : '#fff4e6', y);
    y += h;
  });
  // eight candles, and the year
  for (let i = 0; i < 8; i++) {
    const a = ((i + 0.5) / 8) * TAU;
    const [x, z] = [Math.cos(a) * 2.5, Math.sin(a) * 2.1 - 0.5];
    const [g0, g1] = twist([[x, y - 0.1, z], [x, y + 0.8, z], [x, y + 1.6, z]], 0.17, { colors: 2, turns: 2.6, rings: 26, sides: 12 });
    s.add(gloss, g0, C.white).add(gloss, g1, [C.berry, C.sky, C.lemon, '#5fbf92'][i % 4]);
    s.add(stuff.choc, cyl(0.03, 0.03, 0.26, 6), C.licorice, [x, y + 1.7, z]);
    fire.push([x, y + 1.72, z]);
  }
  [...'2027'].forEach((ch, i) => {
    const [size, z] = [1.9, 0.9];
    const x0 = (i - 1.5) * 1.62 - 0.33 * size;
    for (const l of LINES[ch]) {
      const pts = l.map(([a, b]): V3 => [x0 + a * size, y + 1.0 + b * size * 1.2, z]);
      s.add(gloss, taper(pts, [0.25, 0.25], 12, l.length > 4 ? 30 : 8), C.berry, [0, 0, 0]);
      s.add(gloss, taper(pts.map(([a, b]): V3 => [a, b, z + 0.17]), [0.13, 0.13], 10, l.length > 4 ? 30 : 8), '#ffe9a8');
      for (const e of [pts[0], pts[pts.length - 1]]) s.add(gloss, ball(0.25, 12, 8), C.berry, e).add(gloss, ball(0.13, 10, 6), '#ffe9a8', [e[0], e[1], z + 0.17]);
    }
    const x = x0 + 0.33 * size;
    s.add(gloss, cyl(0.09, 0.09, 1.3, 8), C.white, [x, y + 0.4, z]);
    s.add(stuff.choc, cyl(0.035, 0.035, 0.24, 6), C.licorice, [x, y + 1.2 + size * 1.2 + 0.2, z]);
    digits.push([x, y + 1.2 + size * 1.2 + 0.22, z]);
  });
  // Danish flags, because it's somebody's birthday every day of the year
  for (let i = 0; i < 7; i++) {
    const a = 0.35 + (i / 7) * TAU;
    flags(s, [Math.cos(a) * 6.55, 9.2, Math.sin(a) * 6.55], 1.5, 2.5, [Math.sin(a) * 0.16, rng.range(-0.5, 0.5), -Math.cos(a) * 0.16]);
  }
  return { fire, digits, berries };
}
const tmpM = new THREE.Matrix4();
const tmpV = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** Dannebrog on a stick. */
export function flags(s: Sweets, at: V3, w: number, stick: number, rot: V3): void {
  const [red, white, pole] = flag(w, stick);
  s.add(s.stuff.paper, red, '#d01030', at, rot).add(s.stuff.paper, white, '#fff8f0', at, rot).add(s.stuff.powder, pole, '#e8c48a', at, rot);
}

// ───────────────────────────── the kransekage ─────────────────────────────

/** Eighteen almond rings on top of each other, with icing, flags and a cracker. About 4 wide each way, 10.4 high. */
export function kransekage(s: Sweets, n = 17): void {
  const { stuff, rng } = s;
  const fine = s.q > 0.7 ? 1 : 0.6;
  s.add(stuff.paper, turned([[0, 0.02], [4.3, 0.02], [4.35, 0.08], [0, 0.12]], 56), C.white);
  const lace = [...Array(34).keys()].map((i) => new THREE.Matrix4().makeScale(0.45, 0.07, 0.45).setPosition(Math.cos((i / 34) * TAU) * 4.35, 0.05, Math.sin((i / 34) * TAU) * 4.35));
  s.add(stuff.paper, copies(cyl(1, 1, 1, 12), lace), C.white);
  let y = 0.1;
  const brown = new THREE.Color('#b87430');
  const pale = new THREE.Color('#e9b56c');
  for (let i = 0; i < n; i++) {
    const t = i / (n - 1);
    const R = lerp(3.35, 0.5, t);
    const r = lerp(0.37, 0.31, t);
    y += r * 0.9;
    const [x, z] = [rng.range(-0.05, 0.05), rng.range(-0.05, 0.05)];
    const y0 = y;
    s.add(stuff.bake, ring(R, r, Math.round(lerp(76, 26, t) * fine), s.q > 0.7 ? 14 : 8).rotateX(Math.PI / 2), (_x, py, _z, out) => out.copy(brown).lerp(pale, 0.35 + 0.65 * THREE.MathUtils.smoothstep(Math.abs(py - y0), 0, r)), [x, y, z], [rng.range(-0.012, 0.012), rng.range(0, 6), rng.range(-0.012, 0.012)]);
    // icing: up and down, all the way round
    const m = Math.max(9, Math.round((TAU * R) / 0.42));
    const line = (u: number, out: THREE.Vector3) => {
      const a = u * TAU;
      const k = Math.sin(u * m * TAU);
      const f = 0.16 + (Math.abs(k) ** 0.8 * Math.sign(k)) * 0.72;
      out.set(x + Math.cos(a) * (R + Math.cos(f) * (r + 0.02)), y0 + Math.sin(f) * (r + 0.02), z + Math.sin(a) * (R + Math.cos(f) * (r + 0.02)));
    };
    const p = new THREE.Vector3();
    const q = new THREE.Vector3();
    const d = new THREE.Vector3();
    const e = new THREE.Vector3();
    const steps = m * (s.q > 0.7 ? 11 : 5);
    let last = -1;
    s.add(
      stuff.glaze,
      sheet(
        s.q > 0.7 ? 5 : 3,
        steps,
        (u, v, out) => {
          // the points round the icing come one after the other: the line itself is only worked out once for them
          if (v !== last) {
            last = v;
            line(v, p);
            line(v + 0.2 / steps, q);
            d.subVectors(q, p).normalize();
            const a = v * TAU;
            e.set(Math.cos(a), 0.2, Math.sin(a)).normalize();
            q.crossVectors(d, e).normalize();
          }
          out.copy(p).addScaledVector(q, Math.cos(u * TAU) * 0.044).addScaledVector(e, Math.sin(u * TAU) * 0.044);
        },
        { wrap: true, flip: true },
      ),
      '#fffaf2',
    );
    y += r * 0.9;
  }
  for (let i = 0; i < 11; i++) {
    const a = i * 2.4 + 0.5;
    const t = 0.1 + (i / 11) * 0.72;
    const R = lerp(3.35, 0.5, t);
    flags(s, [Math.cos(a) * (R + 0.1), y * t + 0.3, Math.sin(a) * (R + 0.1)], 0.95, 1.6, [Math.sin(a) * 0.5, -a * 0.2, -Math.cos(a) * 0.5]);
  }
  s.b.base.multiply(tmpM.compose(tmpV.set(0, y - 0.05, 0), tmpQ.setFromEuler(new THREE.Euler(0.1, 0.5, 0.14)), tmpS.set(1, 1, 1)));
  knallert(s, C.berry, 1);
  s.b.base.multiply(tmpM.invert());
}

/** A cracker lying along x: 3.4 long, 0.9 high. */
function knallert(s: Sweets, color: string, k = 1): void {
  const { gloss, stuff } = s;
  const gold = s.ctx.mats.get('gold');
  s.add(gloss, cyl(0.42 * k, 0.42 * k, 1.5 * k, 28).rotateZ(Math.PI / 2), color, [0, 0.42 * k, 0]);
  for (const x of [-0.6, 0, 0.6]) s.add(gold, cyl(0.436 * k, 0.436 * k, (x ? 0.1 : 0.3) * k, 28, true).rotateZ(Math.PI / 2), '#f2c14a', [x * k, 0.42 * k, 0]);
  const ends = [-1, 1].map((d) =>
    sheet(48, 5, (u, v, out) => {
      const a = u * TAU;
      const r = (v < 0.2 ? lerp(0.42, 0.17, v / 0.2) : lerp(0.17, 0.5, (v - 0.2) / 0.8)) * (1 + 0.14 * v * Math.cos(a * 10)) * k;
      out.set(d * (0.75 + v * 0.95) * k, 0.42 * k + Math.sin(a) * r, Math.cos(a) * r);
    }, { wrap: true }),
  );
  s.add(stuff.paper, join(ends), color);
}

// ───────────────────────────── the rainbow ─────────────────────────────

/** Six ropes of sour candy in a bow from −z to +z (a road along x goes under it). 22 high; there's room for a car park under it. */
export function regnbue(s: Sweets): void {
  const mat = s.ctx.mats.get('sugar', 2.2, { bump: 1.6, tint: 0.35 });
  const colors: [string, string][] = [[C.berry, '#ff8095'], ['#ff8b3d', '#ffc48f'], [C.lemon, '#fff0ac'], ['#45b985', '#b2ecd0'], [C.sky, '#b9e4fb'], ['#9468d2', '#dac6f5']];
  colors.forEach((c, i) => {
    const r = 22 - i * 1.3;
    const pts: V3[] = [...Array(13).keys()].map((k) => {
      const a = (k / 12) * (Math.PI + 0.24) - 0.12;
      return [0, Math.sin(a) * r, Math.cos(a) * r];
    });
    const parts = twist(pts, 0.69, { colors: 2, repeat: 2, turns: 9 + i, lobes: 4, dent: 0.17, rings: s.q > 0.7 ? 190 : 104, sides: s.q > 0.7 ? 24 : 16 });
    parts.forEach((g, k) => s.add(mat, g, c[k]));
  });
}

const cloudShape: [THREE.BufferGeometry | null, THREE.BufferGeometry | null] = [null, null];
/** A cloud of cotton candy: 11 long, 5 high, its foot at y = 0. */
export function sky(s: Sweets, color = '#ffffff'): void {
  const fine = s.q > 0.7 ? 1 : 0;
  if (!cloudShape[fine]) {
    const c = new Clay([-6.2, -0.4, -3.6], [6.2, 5.8, 3.6], fine ? 0.3 : 0.44);
    const balls: [number, number, number, number][] = [[0, 2.4, 0, 2.4], [-2.6, 1.7, 0.3, 1.7], [2.7, 1.8, -0.2, 1.8], [-4.4, 1.1, -0.1, 1.1], [4.5, 1.1, 0.3, 1.15], [1.2, 3.6, 0.4, 1.6], [-1.3, 3.2, -0.6, 1.5], [0.8, 1.5, 1.6, 1.4], [-1.4, 1.4, 1.5, 1.3], [1.5, 1.4, -1.6, 1.4], [-2.2, 1.3, -1.4, 1.2], [3.4, 1.0, 1.2, 0.9]];
    for (const [x, y, z, r] of balls) c.ball(x, y, z, r, '#ffffff', 0.55);
    cloudShape[fine] = c.skin();
  }
  s.add(s.stuff.fluff, cloudShape[fine]!, color);
}

// ───────────────────────────── the cake-man ─────────────────────────────

const men: [THREE.BufferGeometry | null, THREE.BufferGeometry | null] = [null, null];

/** A kagemand: every Danish child gets one on its birthday. Stands facing +z (lay him down!): 13.6 high, 5.2 wide each way, 1.6 thick. */
export function kagemand(s: Sweets): void {
  const { stuff, gloss, rng } = s;
  const fine = s.q > 0.5 ? 1 : 0;
  if (!men[fine]) {
    const c = new Clay([-6.4, -0.6, -2], [6.4, 14.4, 2], fine ? 0.24 : 0.4);
    const B = C.bake;
    c.egg([0, 11.2, 0], [2.45, 2.5, 1.5], B, 0);
    c.egg([0, 6.3, 0], [2.75, 3.4, 1.65], B, 0.9);
    for (const x of [-1, 1]) {
      c.limb([x * 1.7, 8.3, 0], [x * 4.6, 7.2 + x * 1.2, 0], 1.3, 1.15, B, 0.7);
      c.limb([x * 1.25, 4.0, 0], [x * 2.1, 1.0, 0], 1.5, 1.4, B, 0.7);
    }
    men[fine] = c.skin();
  }
  const thin: V3 = [1, 1, 0.6];
  s.add(stuff.bake, men[fine]!, '#dfa05a', [0, 0, 0], [0, 0, 0], thin);
  // pink icing on his tummy with a wavy edge
  const w = rng.range(0, 6);
  const wavy = (rx: number, ry: number, k: number) =>
    sheet(56, 8, (u, v, out) => {
      const a = u * TAU;
      const q = (1 + 0.07 * Math.sin(a * 5 + w) + 0.05 * Math.sin(a * 9 + w)) * (1 - (1 - v) ** 1.2);
      const [x, y] = [Math.cos(a) * rx * q, Math.sin(a) * ry * q];
      out.set(x, y, k + 0.86 * Math.sqrt(Math.max(0, 1 - (x / 2.9) ** 2 - (y / 3.6) ** 2)) + (v > 0.92 ? -0.12 : 0));
    }, { wrap: true, flip: true });
  s.add(stuff.glaze, wavy(2.05, 2.55, 0.44), '#ee7fa4', [0, 6.4, 0]);
  s.strew(gloss, s.krymmel(0.09, 0.3), fine ? 70 : 22, [C.white, C.lemon, C.sky, C.berry], () => {
    const a = rng.range(0, TAU);
    const q = Math.sqrt(rng.next()) * 0.85;
    const [x, y] = [Math.cos(a) * 2.05 * q, Math.sin(a) * 2.55 * q];
    return [[x, 6.4 + y, 0.48 + 0.86 * Math.sqrt(1 - (x / 2.9) ** 2 - (y / 3.6) ** 2)], [x * 0.2, y * 0.15, 1]];
  });
  const fz = (x: number, y: number) => 0.9 * Math.sqrt(Math.max(0, 1 - (x / 2.45) ** 2 - ((y - 11.2) / 2.5) ** 2));
  // three boiled sweets for buttons
  [C.lemon, C.sky, C.berry].forEach((c, i) => s.add(gloss, ball(0.42, fine ? 18 : 10, fine ? 12 : 7), c, [0, 7.9 - i * 1.5, 1.34], [0, 0, 0], [1, 1, 0.6]));
  // the face: liquorice eyes, a red smile, pink cheeks, and hair of liquorice laces
  for (const x of [-1, 1]) {
    s.add(gloss, ball(0.34, fine ? 16 : 9, fine ? 12 : 7), C.licorice, [x * 0.82, 11.65, fz(0.82, 11.65)], [0, 0, 0], [1, 1.2, 0.5]);
    s.add(gloss, ball(0.09, 8, 6), '#ffffff', [x * 0.82 - 0.1, 11.8, fz(0.82, 11.8) + 0.17]);
    s.add(stuff.powder, ball(0.42, fine ? 16 : 10, fine ? 8 : 5), '#f59bb0', [x * 1.45, 10.75, fz(1.45, 10.75) - 0.04], [0, 0, 0], [1, 0.8, 0.2]);
  }
  const smile: V3[] = [-1.05, -0.55, 0, 0.55, 1.05].map((x) => [x, 10.25 + x * x * 0.36, fz(x, 10.25 + x * x * 0.36) + 0.05]);
  s.add(gloss, taper(smile, [0.08, 0.14, 0.14, 0.14, 0.08], fine ? 10 : 6, fine ? 22 : 12), C.berry);
  for (let i = 0; i < 9; i++) {
    const x = -1.75 + i * 0.44;
    const y = 11.2 + 2.5 * Math.sqrt(1 - (x / 2.45) ** 2);
    const pts: V3[] = [[x * 0.9, y - 0.75, 0.75]];
    for (let k = 1; k <= 5; k++) pts.push([x + Math.sin(k * 2.2 + i) * 0.22, y - 0.55 + k * 0.28, 0.62 - k * 0.1]);
    s.add(gloss, taper(pts, [0.11, 0.11, 0.09], fine ? 8 : 5, fine ? 18 : 9), C.licorice);
  }
  // everybody knows where he gets cut first …
  for (let i = 0; i < 8; i++) {
    const x = -1.4 + i * 0.4;
    s.add(stuff.glaze, pill(0.055, 0.16, 8).rotateZ(Math.PI / 2), '#fffaf2', [x, 9.05 - (x * x) * 0.04, 0.72 * Math.sqrt(Math.max(0, 1 - (x / 2.3) ** 2)) + 0.18]);
  }
  for (const [x, y, r] of [[-5.3, 6.3, 0.25], [5.4, 8.9, -0.2], [-2.3, 0.8, 0.2]] as const) flags(s, [x, y, 0.2], 1.5, 2.8, [0.75, 0, r]);
}

// ───────────────────────────── pick and mix ─────────────────────────────

/** A striped paper bag lying on its side, its mouth towards +z. 5.6 long, 3.4 wide, 2.6 high. */
export function slikpose(s: Sweets): void {
  const { stuff } = s;
  const n = 18;
  const around = (u: number, v: number, inside: number, out: THREE.Vector3) => {
    // a flattened tube with corners, a bit crumpled, squashed at the back
    const a = u * TAU;
    const [c, k] = [Math.cos(a), Math.sin(a)];
    const p = 0.55;
    const x = Math.sign(c) * Math.abs(c) ** p;
    const y = Math.sign(k) * Math.abs(k) ** p;
    const flat = lerp(1, 0.52, THREE.MathUtils.smoothstep(v, 0.72, 1));
    const cr = 0.05 * Math.sin(v * 13 + a * 3) + 0.045 * Math.sin(v * 7 - a * 5 + 1.7);
    const zig = v < 0.02 ? 0.12 * (Math.abs(((u * 54) % 1) - 0.5) * 2 - 0.5) : 0;
    out.set(x * (1.72 + cr - inside), 1.24 + y * (1.2 * flat + cr - inside) - (1 - flat) * 0.9, 2.8 - v * 5.6 + zig);
  };
  for (let i = 0; i < n; i++)
    s.add(stuff.paper, sheet(6, 22, (u, v, out) => around((i + u) / n, v, 0, out)), i % 2 ? '#fff6ee' : '#f27d9e');
  s.add(stuff.paper, sheet(54, 14, (u, v, out) => around(u, 0.01 + v * 0.98, 0.05, out), { wrap: true }), '#fbe3e6');
  // folded shut at the back
  s.add(stuff.paper, box(3.3, 0.9, 0.12, 0.05), '#fff6ee', [0, 0.62, -2.85], [0.2, 0, 0]);
}

/** The scoop that belongs to it. 3.4 long, lying along z. */
export function slikskovl(s: Sweets): void {
  const { gloss } = s;
  s.add(s.stuff.paper, sheet(20, 12, (u, v, out) => {
    const a = Math.PI * (0.08 + u * 0.84);
    const r = 0.85 * (v > 0.86 ? Math.sqrt(Math.max(0, 1 - ((v - 0.86) / 0.14) ** 2)) : 1);
    out.set(Math.cos(a) * r, 0.9 - Math.sin(a) * r * 0.95, 1.2 - v * 2.1 - (1 - Math.sin(a)) * 0.35 * (1 - v));
  }), C.sky);
  s.add(gloss, taper([[0, 0.55, -0.85], [0, 0.75, -1.5], [0, 0.6, -2.3]], [0.17, 0.2, 0.24], 12, 14), C.sky);
}

// ───────────────────────────── the dentist's ─────────────────────────────

/** A toothbrush as tall as a house, stuck in the icing by its handle, with toothpaste on. 11 high. */
export function tandborste(s: Sweets): void {
  const { gloss, stuff } = s;
  const fine = s.q > 0.7;
  s.add(gloss, taper([[0, -0.6, 0], [0, 2, 0.1], [0, 4.5, 0], [0, 6.4, -0.12], [0, 7.6, 0]], [0.62, 0.72, 0.6, 0.34, 0.36], fine ? 22 : 12, fine ? 40 : 18), C.sky, [0, 0, 0], [0, 0, 0], [1, 1, 0.75]);
  s.add(stuff.powder, taper([[0, 1.0, 0.44], [0, 2.4, 0.56], [0, 4.0, 0.44]], [0.12, 0.34, 0.12], fine ? 14 : 8, fine ? 24 : 12), C.white, [0, 0, 0], [0, 0, 0], [1, 1, 1]);
  s.add(gloss, box(1.25, 3.5, 0.5, 0.25, fine ? 4 : 2), C.sky, [0, 9.2, 0]);
  const tufts: THREE.Matrix4[][] = [[], []];
  for (let j = 0; j < 9; j++)
    for (let i = 0; i < 4; i++) tufts[(i + j) % 5 === 0 || j === 0 || j === 8 ? 1 : 0].push(new THREE.Matrix4().makeRotationX(Math.PI / 2).setPosition((i - 1.5) * 0.28, 7.75 + j * 0.36, 0.72));
  const tuft = turned([[0.11, -0.5], [0.12, 0], [0.16, 0.5], [0, 0.52]], fine ? 9 : 5);
  s.add(stuff.powder, copies(tuft, tufts[0]), '#fffdf8').add(stuff.powder, copies(tuft, tufts[1]), '#8fd0f2');
  const paste: V3[] = [[0, 7.7, 1.42], [0.12, 8.3, 1.55], [-0.08, 9.1, 1.5], [0.1, 9.9, 1.56], [0.0, 10.7, 1.5], [0.1, 11.0, 1.95]];
  const parts = twist(paste, (t) => 0.42 * Math.min(1, 0.6 + t * 3) * (t > 0.86 ? Math.max(0.03, (1 - t) / 0.14) ** 0.7 : 1), { colors: 3, repeat: 2, turns: 1.1, rings: fine ? 60 : 32, sides: fine ? 30 : 16 });
  parts.forEach((g, i) => s.add(stuff.glaze, g, [C.white, '#e23a55', '#6cc3ef'][i]));
}

// ───────────────────────────── far away ─────────────────────────────

/** A mountain: an ice-cream cone standing on its head, with ice cream that has run down from the top. Radius 1, 1.9 high (only for `many()`). */
export function vaffelbjerg(s: Sweets): void {
  s.add(s.stuff.waffle(0.17), new THREE.ConeGeometry(1, 1.9, 40, 1, true).translate(0, 0.95, 0), '#e0a04e');
}
/** What has run down it, made on its own so that it can have a colour. */
export function vaffelis(s: Sweets): void {
  const run = drips(s.rng, 6, { every: 0.55, least: 0.42, long: [0.35, 0.95], width: [0.1, 0.17] });
  const L = Math.hypot(1, 1.9);
  s.add(
    s.stuff.cream,
    sheet(
      s.q > 0.5 ? 96 : 54,
      s.q > 0.5 ? 40 : 20,
      (u, v, out) => {
        const a = u * TAU;
        const y = v * 1.35;
        const d = run(u * 6, y);
        const t = d > 0 ? 0.075 * rounded(d, 0.16) * (1 + run.tip(u * 6, y) * 0.5) : -0.05;
        const q = y / L;
        // the very top is round
        const r = q + (t * 1.9) / L;
        const h = 1.9 * (1 - q) + t / L;
        out.set(Math.cos(a) * r, h - (v < 0.06 ? (0.06 - v) * 0.6 : 0), Math.sin(a) * r);
        return d > 0;
      },
      { wrap: true },
    ),
    '#ffffff',
  );
}

/** A hill: a ball of ice cream that has begun to melt. Radius 1, 0.95 high (only for `many()`). */
export function iskugle(s: Sweets): void {
  const w = s.rng.range(0, 9);
  s.add(
    s.stuff.cream,
    sheet(
      s.q > 0.5 ? 72 : 46,
      s.q > 0.5 ? 26 : 15,
      (u, v, out) => {
        const a = u * TAU;
        const f = v * Math.PI * 0.56;
        const rough = 0.018 * Math.sin(a * 9 + f * 14 + w) + 0.014 * Math.sin(a * 17 - f * 23) + 0.02 * Math.sin(f * 9 + Math.sin(a * 3 + w) * 2);
        const lip = v > 0.8 ? 0.13 * Math.sin(((v - 0.8) / 0.2) * Math.PI) * (1 + 0.5 * Math.sin(a * 11 + w)) : 0;
        const r = Math.sin(f) * (0.9 + rough + lip);
        out.set(Math.cos(a) * r, 0.95 * Math.cos(f) * (1 + rough) + (v > 0.8 ? -0.02 : 0), Math.sin(a) * r);
      },
      { wrap: true },
    ),
    '#ffffff',
  );
}
