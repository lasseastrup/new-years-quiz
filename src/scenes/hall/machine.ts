import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import type { ArcadeKind, BoardCategory } from '../../content/boards.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp, ease as E } from '../../engine/util.ts';
import { Rng, canvasTex } from '../../games/kit.ts';
import { box, Build, Mats } from '../../games/worlds/kit.ts';
import { FILM, FILMS, SIGN, sign, thanks, word, type Cast } from './films.ts';
import { Linen, Sheet, type Block } from './sheet.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  ONE OF THE GIANT MACHINES: from the floor and up there's a coin door, three
//  plates of light with the points on them, a panel with four sticks (two for
//  each team), a screen that shows a little film of the game, and a sign with
//  its name. A tube of light follows the edge all the way round.
//
//  Its own space: the floor is y = 0, the wall behind the plates is z = 0, and
//  its front is +z.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** Its measurements. */
export const CAB = {
  /** Half the width, how high it is, how deep, and how far the panel with the sticks sticks out. */
  hx: 2.36,
  h: 11.5,
  back: -3.3,
  nose: 1.24,
  plate: { w: 3.96, h: 1.36, gap: 0.12, top: 6.22, out: 0.3 },
  screen: { w: 3.98, h: 2.62, y: 8.61, z: -0.2, lean: 0.05 },
  sign: { w: 4.42, h: 1.32, y: 10.76, z: 0.66 },
} as const;

/** The middle of a plate's front (row 0 is the one on top). */
export const plateAt = (row: number, out = new THREE.Vector3()): THREE.Vector3 =>
  out.set(0, CAB.plate.top - CAB.plate.h / 2 - row * (CAB.plate.h + CAB.plate.gap), CAB.plate.out + 0.02);

/** What a sheet has to hang over. */
const BLOCKS: readonly Block[] = [
  { x: CAB.hx, z0: CAB.back, z1: 0.36, y0: -1, y1: CAB.h },
  { x: CAB.hx, z0: -1, z1: CAB.nose, y0: 6.2, y1: 7.0 },
  // (the sticks)
  { x: 1.95, z0: -1, z1: 1.0, y0: 6.9, y1: 7.72 },
  { x: CAB.hx, z0: -1, z1: 0.72, y0: 10, y1: CAB.h },
];

const DARK = '#1b1330';
const DEEP = '#0c0818';

/** A line through the points with its corners rounded off. */
function outline(points: readonly [number, number, number][], n = 5): THREE.Vector2[] {
  const out: THREE.Vector2[] = [];
  points.forEach(([x, y, r], i) => {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[(i + 1) % points.length];
    const p = new THREE.Vector2(x, y);
    if (r <= 0) {
      out.push(p);
      return;
    }
    const u = new THREE.Vector2(a[0] - x, a[1] - y);
    const v = new THREE.Vector2(b[0] - x, b[1] - y);
    const d = Math.min(r, u.length() * 0.45, v.length() * 0.45);
    u.setLength(d).add(p);
    v.setLength(d).add(p);
    for (let k = 0; k <= n; k++) {
      const t = k / n;
      out.push(new THREE.Vector2((1 - t) ** 2 * u.x + 2 * t * (1 - t) * x + t * t * v.x, (1 - t) ** 2 * u.y + 2 * t * (1 - t) * y + t * t * v.y));
    }
  });
  return out;
}

/** The side of the machine: z and y, and how round each corner is. */
const SIDE: readonly [number, number, number][] = [
  [CAB.back, 0, 0.1],
  [0.36, 0, 0.12],
  [0.36, 6.28, 0.3],
  [CAB.nose, 6.5, 0.16],
  [CAB.nose - 0.02, 6.94, 0.22],
  [0.2, 7.4, 0.3],
  [0.02, 9.9, 0.3],
  [0.7, 10.08, 0.16],
  [0.7, CAB.h, 0.34],
  [CAB.back, CAB.h, 0.5],
];

/** A rectangle with round corners, whose picture fills it from edge to edge. */
export function card(w: number, h: number, r: number): THREE.BufferGeometry {
  const s = new THREE.Shape(outline([[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]], 6));
  const g = new THREE.ShapeGeometry(s);
  const p = g.attributes.position;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) uv.setXY(i, p.getX(i) / w + 0.5, p.getY(i) / h + 0.5);
  return g;
}

/** … and the edge of one, as a tube. */
export function hoop(w: number, h: number, r: number, thick: number): THREE.BufferGeometry {
  const pts = outline([[-w / 2, -h / 2, r], [w / 2, -h / 2, r], [w / 2, h / 2, r], [-w / 2, h / 2, r]], 6).map((p) => new THREE.Vector3(p.x, p.y, 0));
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'catmullrom', 0.08), 120, thick, 8, true);
}

const GLASS_VERT = /* glsl */ `
  varying vec2 vUv;
  #include <fog_pars_vertex>
  void main() {
    vUv = uv;
    vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
    gl_Position = projectionMatrix * mvPosition;
    #include <fog_vertex>
  }
`;
/** A television from back then: it opens from a line in the middle, it has lines across, and a lamp is reflected in the glass. */
const GLASS_FRAG = /* glsl */ `
  varying vec2 vUv;
  uniform sampler2D map;
  uniform float uOn;
  uniform float uFill;
  uniform vec3 uColor;
  uniform float uPower;
  #include <fog_pars_fragment>
  void main() {
    vec2 q = vUv * 2.0 - 1.0;
    float open = smoothstep(0.22, 1.0, uOn);
    float line = smoothstep(0.0, 0.16, uOn);
    float h = mix(0.014, 1.02, open * open);
    float w = mix(0.05, 1.02, smoothstep(0.02, 0.3, uOn));
    float edge = fwidth(q.y) * 1.5;
    float in_ = (1.0 - smoothstep(h - edge, h + edge, abs(q.y))) * (1.0 - smoothstep(w - edge, w + edge, abs(q.x)));
    vec3 pic = texture2D(map, vec2(vUv.x, clamp(q.y / h, -1.0, 1.0) * 0.5 + 0.5)).rgb;
    // (close up one can see the lines; from the sofa they'd only be a grey veil)
    float f = fwidth(vUv.y) * 175.0;
    pic *= 1.0 - (0.2 - 0.2 * cos(vUv.y * 175.0 * 6.2832)) * (1.0 - smoothstep(0.25, 0.5, f));
    vec3 col = mix(vec3(0.85, 0.95, 1.0) * 1.3, pic * 1.25, open) * in_ * line * uPower;
    vec2 v = vUv * (1.0 - vUv);
    col *= mix(pow(clamp(v.x * v.y * 18.0, 0.0, 1.0), 0.24), 1.0, uFill);
    col = mix(col, uColor, uFill);
    // the glass
    float lamp = smoothstep(0.0, 0.5, vUv.y - 0.42 - vUv.x * 0.22) * (1.0 - smoothstep(0.3, 0.62, vUv.y - 0.42 - vUv.x * 0.22 + 0.1));
    col += vec3(0.75, 0.82, 1.0) * lamp * 0.035 * (1.0 - uFill);
    gl_FragColor = vec4(col + vec3(0.006, 0.005, 0.012), 1.0);
    #include <fog_fragment>
  }
`;

/** What all five have in common: made once. */
export class Parts {
  readonly mats = new Mats(0, '#9d8cff');
  readonly body = new THREE.Group();
  /** The pieces that have each machine's own colour. */
  readonly side: THREE.BufferGeometry;
  readonly tube: THREE.BufferGeometry;
  readonly trim: THREE.BufferGeometry;
  readonly art: THREE.CanvasTexture;
  readonly plate = box(CAB.plate.w, CAB.plate.h, CAB.plate.out, 0.13, 4);
  readonly front = card(CAB.plate.w - 0.1, CAB.plate.h - 0.1, 0.2);
  readonly rim = hoop(CAB.plate.w + 0.02, CAB.plate.h + 0.02, 0.26, 0.05);
  readonly glass: THREE.BufferGeometry;
  readonly sign = card(CAB.sign.w, CAB.sign.h, 0.16);
  readonly linen = new Linen();

  constructor() {
    const profile = outline(SIDE);
    // the two sides
    const shape = new THREE.Shape(profile);
    const flat = new THREE.ExtrudeGeometry(shape, { depth: 0.2, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 1 });
    // (its picture lies along z and y)
    const uv = flat.attributes.uv as THREE.BufferAttribute;
    const p = flat.attributes.position;
    for (let i = 0; i < p.count; i++) uv.setXY(i, (p.getX(i) - CAB.back) / (CAB.nose - CAB.back), p.getY(i) / CAB.h);
    flat.rotateY(-PI / 2);
    const one = flat.clone().translate(-CAB.hx + 0.2, 0, 0);
    const two = flat.translate(CAB.hx, 0, 0);
    this.side = join([one, two]);
    // the tube of light along the edge: up the front, over the top
    const edge = profile.slice(6, -6).map((q) => new THREE.Vector3(0, q.y, q.x));
    const line = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(edge, false, 'catmullrom', 0.02), 190, 0.066, 8, false);
    this.tube = join([line.clone().translate(-CAB.hx + 0.1, 0, 0.05), line.translate(CAB.hx - 0.1, 0, 0.05)]);
    this.art = sideArt();
    this.trim = this.build();
    this.glass = bulge(CAB.screen.w, CAB.screen.h);
  }

  private build(): THREE.BufferGeometry {
    const { mats } = this;
    const b = new Build();
    const lacquer = mats.get('gloss');
    const metal = mats.get('metal', 1, { grain: 'none' });
    const matte = mats.get('matte');
    const wide = (CAB.hx - 0.2) * 2;
    // the box itself
    b.add(lacquer, box(wide, 6.5, 0.3, 0.05), DARK, [0, 3.25, -0.15]);
    b.add(matte, box(wide, CAB.h - 0.3, 0.3, 0.05), DEEP, [0, CAB.h / 2, CAB.back + 0.35]);
    b.add(matte, box(wide, 0.3, -CAB.back + 0.5, 0.05), DEEP, [0, CAB.h - 0.2, CAB.back / 2 + 0.2]);
    // a foot that's a little too big, as with everything that mustn't fall over
    b.add(lacquer, box(wide + 0.02, 0.5, 0.36, 0.08), '#2a1e4a', [0, 0.25, 0.1]);
    // the coin door
    b.add(metal, box(1.5, 1.02, 0.12, 0.08), '#8f8aa8', [-0.95, 1.12, 0.04]);
    b.add(lacquer, box(1.34, 0.86, 0.1, 0.06), '#241a40', [-0.95, 1.12, 0.08]);
    for (const x of [-1.28, -0.62]) {
      b.add(metal, box(0.46, 0.62, 0.1, 0.06), '#c9c4de', [x, 1.14, 0.14]);
      b.add(matte, box(0.05, 0.26, 0.04, 0.01), '#05030c', [x, 1.2, 0.2]);
    }
    b.add(metal, new THREE.CylinderGeometry(0.06, 0.06, 0.05, 16).rotateX(PI / 2), '#ffd98a', [-0.95, 0.76, 0.15]);
    // the slot where the tickets come out
    b.add(metal, box(1.24, 0.5, 0.16, 0.1), '#ffd070', [1.02, 1.22, 0.08]);
    b.add(matte, box(0.96, 0.1, 0.06, 0.02), '#05030c', [1.02, 1.22, 0.15]);
    // small holes for the sound
    for (let i = 0; i < 7; i++) b.add(matte, box(0.62, 0.05, 0.03, 0.01), '#05030c', [1.02, 0.62 + (i % 2) * 0.0 + i * 0.075 - 0.02, 0.02]);
    // frames round the plates
    for (let r = 0; r < 3; r++) {
      const y = plateAt(r).y;
      b.add(metal, frame(wide - 0.06, CAB.plate.h + 0.16, CAB.plate.w - 0.06, CAB.plate.h - 0.06, 0.24, 0.1), '#6d6788', [0, y, 0.0]);
    }
    // the panel with the sticks
    const wedge = new THREE.Shape([[0, 6.32], [1.0, 6.56], [CAB.nose - 0.06, 6.86], [0.16, 7.3], [-0.5, 7.3], [-0.5, 6.32]].map(([z, y]) => new THREE.Vector2(z, y)));
    b.add(lacquer, new THREE.ExtrudeGeometry(wedge, { depth: wide, bevelEnabled: false }).rotateY(-PI / 2).translate(wide / 2, 0, 0), '#2b1f4e');
    const slope = Math.atan2(7.3 - 6.86, CAB.nose - 0.06 - 0.16);
    const on = (z: number): [number, number] => [7.3 - Math.tan(slope) * (z - 0.16), z];
    const team = [CONFIG.teams.kids.color, CONFIG.teams.adults.color];
    for (let i = 0; i < 4; i++) {
      const x = [-1.72, -0.76, 0.42, 1.38][i];
      const c = team[i >> 1];
      const [y, z] = on(0.62);
      b.add(metal, new THREE.CylinderGeometry(0.17, 0.2, 0.06, 24), '#b9b4cc', [x, y + 0.03, z], [slope, 0, 0]);
      b.add(metal, new THREE.CylinderGeometry(0.045, 0.045, 0.28, 12), '#e8e6f4', [x, y + 0.16, z + 0.06], [slope + (i % 2 ? 0.1 : -0.06), 0, i % 3 ? 0.06 : -0.08]);
      b.add(lacquer, new THREE.SphereGeometry(0.16, 24, 16), c, [x + (i % 3 ? -0.02 : 0.03), y + 0.33, z + 0.12]);
      const [y1, z1] = on(0.7);
      b.add(metal, new THREE.CylinderGeometry(0.17, 0.17, 0.05, 24), '#b9b4cc', [x + 0.44, y1 + 0.02, z1], [slope, 0, 0]);
      b.add(lacquer, new THREE.CylinderGeometry(0.115, 0.13, 0.11, 24), '#fff4d8', [x + 0.44, y1 + 0.06, z1 + 0.02], [slope, 0, 0]);
    }
    // the hole the screen sits in
    const s = CAB.screen;
    b.add(matte, frame(wide, 2.98, s.w - 0.02, s.h - 0.02, 0.26, 0.28), '#0e0a1c', [0, s.y, s.z + 0.08], [-s.lean, 0, 0]);
    b.add(metal, hoop(s.w + 0.04, s.h + 0.04, 0.28, 0.035), '#7d76a0', [0, s.y, s.z + 0.37], [-s.lean, 0, 0]);
    // what the sign hangs in
    b.add(lacquer, box(wide, 1.44, 1.1, 0.06), DARK, [0, CAB.sign.y, 0.08]);
    b.add(matte, box(wide, 0.16, 0.9, 0.05), DEEP, [0, 9.98, 0.12]);
    b.into(this.body);
    // and what has the machine's own colour: a stripe along the foot, and a lip over and under the sign
    const t = new Build();
    const m = mats.get('gloss', 1, { rimK: 0.11 });
    t.add(m, box(wide + 0.02, 0.09, 0.05, 0.02), '#ffffff', [0, 0.54, 0.26]);
    for (const y of [CAB.sign.y - CAB.sign.h / 2 - 0.05, CAB.sign.y + CAB.sign.h / 2 + 0.05]) t.add(m, box(wide + 0.02, 0.1, 0.14, 0.04), '#ffffff', [0, y, 0.68]);
    const g = new THREE.Group();
    return t.into(g)[0].geometry;
  }
}

function join(list: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const parts = list.map((g) => {
    const f = g.index ? g.toNonIndexed() : g;
    if (f !== g) g.dispose();
    return f;
  });
  const n = parts.reduce((s, g) => s + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'uv'] as const) {
    const size = name === 'uv' ? 2 : 3;
    const all = new Float32Array(n * size);
    let k = 0;
    for (const g of parts) {
      all.set(g.attributes[name].array as Float32Array, k);
      k += g.attributes[name].count * size;
    }
    out.setAttribute(name, new THREE.BufferAttribute(all, size));
  }
  for (const g of parts) g.dispose();
  return out;
}

/** A frame with a round-cornered hole. */
function frame(w: number, h: number, iw: number, ih: number, r: number, depth: number): THREE.BufferGeometry {
  const s = new THREE.Shape([[-w / 2, -h / 2], [w / 2, -h / 2], [w / 2, h / 2], [-w / 2, h / 2]].map(([x, y]) => new THREE.Vector2(x, y)));
  s.holes.push(new THREE.Path(outline([[-iw / 2, -ih / 2, r], [-iw / 2, ih / 2, r], [iw / 2, ih / 2, r], [iw / 2, -ih / 2, r]], 6)));
  return new THREE.ExtrudeGeometry(s, { depth, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2, curveSegments: 1 });
}

/** The glass isn't quite flat. */
function bulge(w: number, h: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(w, h, 20, 14);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) p.setZ(i, 0.16 * (1 - (p.getX(i) / (w / 2)) ** 2) * (1 - (p.getY(i) / (h / 2)) ** 2 * 0.7));
  g.computeVertexNormals();
  return g;
}

/** What's painted on the sides: rays, stars and stripes in one colour (white here; every machine gives it its own). */
function sideArt(): THREE.CanvasTexture {
  const rng = new Rng(2027);
  return canvasTex(256, 640, (g, w, h) => {
    g.fillStyle = '#2a2440';
    g.fillRect(0, 0, w, h);
    g.save();
    g.translate(w * 0.42, h * 0.52);
    for (let i = 0; i < 18; i += 2) {
      g.beginPath();
      g.moveTo(0, 0);
      g.lineTo(Math.cos((i / 18) * PI * 2) * 700, Math.sin((i / 18) * PI * 2) * 700);
      g.lineTo(Math.cos(((i + 1) / 18) * PI * 2) * 700, Math.sin(((i + 1) / 18) * PI * 2) * 700);
      g.fillStyle = '#5b5478';
      g.fill();
    }
    g.restore();
    for (const [y, t, c] of [[0.74, 34, '#ffffff'], [0.82, 16, '#c8c2e6'], [0.87, 8, '#ffffff']] as const) {
      g.beginPath();
      g.moveTo(-20, h * y);
      g.bezierCurveTo(w * 0.4, h * (y - 0.06), w * 0.6, h * (y - 0.24), w + 20, h * (y - 0.4));
      g.lineWidth = t;
      g.strokeStyle = c;
      g.stroke();
    }
    for (let i = 0; i < 26; i++) {
      const [x, y, r] = [rng.next() * w, rng.next() * h, rng.range(3, 13)];
      g.beginPath();
      for (let k = 0; k < 10; k++) {
        const a = (k / 10) * PI * 2 - PI / 2;
        const q = k % 2 ? r * 0.45 : r;
        g.lineTo(x + Math.cos(a) * q, y + Math.sin(a) * q);
      }
      g.closePath();
      g.fillStyle = i % 3 ? '#ffffff' : '#a9a2cc';
      g.fill();
    }
  });
}

/** A plate of light with a number on it. */
export class Plate {
  readonly root = new THREE.Group();
  readonly canvas = document.createElement('canvas');
  private readonly map: THREE.CanvasTexture;
  private readonly front: THREE.MeshPhysicalMaterial;
  private readonly body: THREE.MeshStandardMaterial;
  readonly rim: THREE.MeshBasicMaterial;
  /** How much it shines: 1 = as it does when nobody points at it. It glides there. */
  glow = 1;
  /** How far it has come out (0–1). */
  out = 0;
  private lit = 0;
  private pushed = 0;
  /** What the light round it is like right now. */
  readonly edge = new THREE.Color();
  private readonly color: THREE.Color;

  constructor(
    parts: Parts,
    readonly value: number,
    readonly tone: string,
    readonly row: number,
  ) {
    this.color = new THREE.Color(tone);
    this.canvas.width = 768;
    this.canvas.height = 256;
    this.map = new THREE.CanvasTexture(this.canvas);
    this.map.colorSpace = THREE.SRGBColorSpace;
    this.map.anisotropy = 8;
    this.front = new THREE.MeshPhysicalMaterial({ color: '#3a3a3a', map: this.map, emissive: '#ffffff', emissiveMap: this.map, roughness: 0.4, clearcoat: 1, clearcoatRoughness: 0.16, envMapIntensity: 0.4 });
    this.body = new THREE.MeshStandardMaterial({ color: this.color.clone().multiplyScalar(0.5), emissive: this.color, roughness: 0.3 });
    this.rim = new THREE.MeshBasicMaterial({ color: '#000000' });
    const body = new THREE.Mesh(parts.plate, this.body);
    body.position.z = -CAB.plate.out / 2;
    const front = new THREE.Mesh(parts.front, this.front);
    front.position.z = 0.012;
    const rim = new THREE.Mesh(parts.rim, this.rim);
    rim.position.z = -0.03;
    this.root.add(body, front, rim);
    plateAt(row, this.root.position);
    this.edge.copy(this.color).multiplyScalar(1.1);
    this.number();
  }

  /** Paint it anew: `draw` gets a clean canvas (768 × 256). */
  paint(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
    const g = this.canvas.getContext('2d')!;
    g.save();
    g.clearRect(0, 0, 768, 256);
    draw(g, 768, 256);
    g.restore();
    this.map.needsUpdate = true;
  }

  /** The points. */
  number(): void {
    this.paint((g, w, h) => {
      const c = this.color;
      const css = (k: number, to = 0) => `#${c.clone().lerp(new THREE.Color(to ? '#ffffff' : '#0b0420'), k).getHexString()}`;
      const back = g.createLinearGradient(0, 0, 0, h);
      back.addColorStop(0, css(0.12));
      back.addColorStop(0.45, css(0.27));
      back.addColorStop(1, css(0.58));
      g.fillStyle = back;
      g.fillRect(0, 0, w, h);
      // the lamp behind it, and the light along the upper edge
      const lamp = g.createRadialGradient(w / 2, h * 0.5, 10, w / 2, h * 0.5, w * 0.5);
      lamp.addColorStop(0, css(0.1, 1));
      lamp.addColorStop(1, `${css(0)}00`);
      g.fillStyle = lamp;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,255,255,.2)';
      g.beginPath();
      g.roundRect(26, 14, w - 52, 26, 13);
      g.fill();
      g.lineWidth = 8;
      g.strokeStyle = 'rgba(255,255,255,.22)';
      g.beginPath();
      g.roundRect(10, 10, w - 20, h - 20, 40);
      g.stroke();
      const gold = g.createLinearGradient(0, 50, 0, 210);
      gold.addColorStop(0, '#ffffff');
      gold.addColorStop(1, '#ffe9a6');
      word(g, String(this.value), w / 2, h / 2 + 11, 236, gold, { line: 42, edge: css(0.9), font: FONT_FUN });
    });
  }

  update(dt: number, power: number): void {
    const k = 1 - Math.exp(-dt * 7);
    this.lit += (this.glow * power - this.lit) * k;
    this.pushed += (this.out - this.pushed) * k;
    this.front.emissiveIntensity = this.lit * 1.06;
    this.body.emissiveIntensity = this.lit * 0.55;
    this.rim.color.copy(this.edge).multiplyScalar(this.lit);
    this.root.position.z = CAB.plate.out + 0.02 + this.pushed * 0.34;
  }

  dispose(): void {
    this.map.dispose();
    this.front.dispose();
    this.body.dispose();
    this.rim.dispose();
  }
}

export class Machine {
  readonly root = new THREE.Group();
  /** All of it but the sheet. */
  private readonly inner = new THREE.Group();
  /** Seconds since the sheet was pulled off. */
  private bare = 9;
  readonly plates: Plate[];
  readonly color: THREE.Color;
  readonly kind: ArcadeKind;
  /** Switched on, or not. */
  on = false;
  /** Everything about it is this much brighter or darker (1 = as it should be). */
  dim = 1;
  /** The screen fills with the machine's own colour (0–1): that's where one flies in. */
  fill = 0;
  /** The screen says something else than its film. */
  finished = false;
  cast?: Cast;
  /** 0 = off … 1 = quite warm. */
  power = 0;
  /** (Sewn the first time somebody asks for it.) */
  private sheet: Sheet | null = null;
  private readonly glass: THREE.ShaderMaterial;
  private readonly tube: THREE.MeshBasicMaterial;
  private readonly signMat: THREE.MeshBasicMaterial;
  private readonly trim: THREE.MeshStandardMaterial;
  private readonly art: THREE.MeshPhysicalMaterial;
  private readonly film = document.createElement('canvas');
  private readonly filmMap: THREE.CanvasTexture;
  private readonly signMap: THREE.CanvasTexture;
  /** Something that lies on top of the sheet, and flies with it. */
  private hat: THREE.Object3D | null = null;
  private t: number;
  private shown = -1;

  constructor(
    readonly parts: Parts,
    readonly index: number,
    readonly cat: BoardCategory,
    values: readonly number[],
  ) {
    this.root.name = `machine ${cat.name}`;
    const root = this.inner;
    this.root.add(root);
    this.kind = cat.fields[0].game as ArcadeKind;
    const color = (this.color = new THREE.Color(cat.color));
    this.t = index * 1.7;
    for (const m of parts.body.children as THREE.Mesh[]) root.add(new THREE.Mesh(m.geometry, m.material));
    this.art = new THREE.MeshPhysicalMaterial({ color: color.clone().lerp(new THREE.Color('#ffffff'), 0.08), map: parts.art, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.1 });
    this.trim = new THREE.MeshPhysicalMaterial({ color, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.08 });
    this.tube = new THREE.MeshBasicMaterial({ color: '#000000' });
    root.add(new THREE.Mesh(parts.side, this.art), new THREE.Mesh(parts.trim, this.trim));
    const tube = new THREE.Mesh(parts.tube, this.tube);
    tube.name = 'tube';
    root.add(tube);

    this.film.width = FILM.w;
    this.film.height = FILM.h;
    this.filmMap = new THREE.CanvasTexture(this.film);
    this.filmMap.colorSpace = THREE.SRGBColorSpace;
    this.filmMap.generateMipmaps = true;
    this.filmMap.minFilter = THREE.LinearMipmapLinearFilter;
    this.filmMap.anisotropy = 4;
    this.glass = new THREE.ShaderMaterial({
      name: 'MachineGlass',
      vertexShader: GLASS_VERT,
      fragmentShader: GLASS_FRAG,
      fog: true,
      uniforms: { ...THREE.UniformsUtils.clone(THREE.UniformsLib.fog), map: { value: this.filmMap }, uOn: { value: 0 }, uFill: { value: 0 }, uColor: { value: color.clone() }, uPower: { value: 1 } },
    });
    const glass = new THREE.Mesh(parts.glass, this.glass);
    glass.position.set(0, CAB.screen.y, CAB.screen.z + 0.1);
    glass.rotation.x = -CAB.screen.lean;
    glass.name = 'screen';
    root.add(glass);

    this.signMap = canvasTex(SIGN.w, SIGN.h, (g) => sign(g, this.kind, cat.name, cat.color));
    this.signMat = new THREE.MeshBasicMaterial({ map: this.signMap, color: '#000000' });
    const name = new THREE.Mesh(parts.sign, this.signMat);
    name.position.set(0, CAB.sign.y, CAB.sign.z + 0.02);
    root.add(name);

    this.plates = values.map((v, r) => new Plate(parts, v, cat.color, r));
    for (const p of this.plates) root.add(p.root);

    this.paint();
  }

  /** Under its sheet. */
  get covered(): boolean {
    return !!this.sheet?.on;
  }
  set covered(on: boolean) {
    if (on && !this.sheet) {
      this.sheet = new Sheet(BLOCKS, this.parts.linen, this.index, 40 + this.index * 17);
      this.sheet.mesh.castShadow = this.sheet.mesh.receiveShadow = true;
      this.root.add(this.sheet.mesh);
    }
    if (this.sheet) this.sheet.on = on;
    if (this.hat) this.hat.visible = on;
  }

  /** Off with the sheet, and on with the lights. */
  async unveil(): Promise<void> {
    if (!this.covered) {
      this.on = true;
      return;
    }
    const away = this.sheet!.pull();
    // (it's on by the time one can see all of it)
    await new Promise<void>((r) => (this.soon = { left: 0.75, go: r }));
    this.on = true;
    await away;
    if (this.hat) this.hat.visible = false;
  }
  private soon: { left: number; go: () => void } | null = null;

  /** Put this on top of the sheet. */
  crown(o: THREE.Object3D): void {
    this.hat = o;
    this.root.add(o);
    this.sheet?.crown(o.position);
    o.visible = this.covered;
  }

  /** A place on it, in the hall. */
  point(x: number, y: number, z: number, out = new THREE.Vector3()): THREE.Vector3 {
    this.root.updateWorldMatrix(true, false);
    return this.root.localToWorld(out.set(x, y, z));
  }
  /** Which way its front looks. */
  facing(out = new THREE.Vector3()): THREE.Vector3 {
    return out.set(0, 0, 1).applyQuaternion(this.root.quaternion);
  }

  /** The next picture of the film. */
  paint(): void {
    this.shown = this.t;
    const g = this.film.getContext('2d')!;
    g.save();
    if (this.finished) thanks(g, this.t, this.cat.color, this.index);
    else FILMS[this.kind](g, this.t, this.cast);
    g.restore();
    this.filmMap.needsUpdate = true;
  }
  /** How much it shines on the floor in front of it. */
  get shine(): number {
    return E.inOutSine(clamp(this.power * 1.4 - 0.2)) * this.dim;
  }
  /** Seconds since its screen got a new picture. */
  get age(): number {
    return this.power > 0.05 ? this.t - this.shown : 0;
  }

  update(dt: number): void {
    this.t += dt;
    if (this.soon) {
      this.soon.left -= dt;
      if (this.soon.left <= 0) {
        this.soon.go();
        this.soon = null;
      }
    }
    this.sheet?.update(dt);
    // (it makes itself a bit smaller under the sheet, and until that's well out of the way: then its corners don't come through)
    if (this.sheet) {
      this.bare = this.covered ? 0 : this.bare + dt;
      const small = 1 - E.inOutSine(clamp((this.bare - 0.62) / 0.35));
      this.inner.scale.set(1 - 0.065 * small, 1 - 0.02 * small, 1 - 0.09 * small);
    }
    if (this.hat?.visible) this.sheet?.crown(this.hat.position);
    this.power = clamp(this.power + (this.on ? dt / 1.5 : -dt / 0.7));
    const p = this.power;
    const u = this.glass.uniforms;
    u.uOn.value = clamp(p * 1.9 - 0.15);
    u.uFill.value = this.fill;
    u.uPower.value = 0.25 + 0.75 * this.dim;
    // one lamp after the other: the edge, the plates from below, the screen, and last of all the name
    const lit = (from: number) => E.inOutSine(clamp((p - from) / 0.35)) * this.dim;
    // (every tube breathes a little, one a bit out of step with the next)
    const breath = 1 + 0.035 * Math.sin(this.t * 0.9 + this.index * 1.3);
    this.tube.color.copy(this.color).lerp(WHITE, 0.12).multiplyScalar(0.03 + 1.75 * lit(0) * breath);
    this.signMat.color.setScalar(0.035 + 1.05 * lit(0.62));
    this.plates.forEach((q, r) => q.update(dt, lit(0.14 + (2 - r) * 0.12)));
  }

  dispose(): void {
    this.filmMap.dispose();
    this.signMap.dispose();
    this.sheet?.mesh.geometry.dispose();
    for (const m of [this.glass, this.tube, this.signMat, this.trim, this.art]) m.dispose();
    for (const p of this.plates) p.dispose();
  }
}
const WHITE = new THREE.Color('#ffffff');
