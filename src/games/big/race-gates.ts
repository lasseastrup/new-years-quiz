import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { scallop, starfish } from '../worlds/hav-props.ts';
import { box, glow } from '../worlds/kit.ts';
import { KRYMMEL, Sweets } from '../worlds/slik-sweets.ts';
import { surface } from '../../engine/gfx/surface.ts';
import { C, Heap, before, copies, flag, more, rosette, sheet } from '../worlds/slik-stuff.ts';
import { PLAIN, timber, type Site } from './race-road.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What one drives through and under: the gate at the finishing line with its
//  traffic light, two arches with a word of advice from Kurt, something huge to
//  drive right through – a doughnut, a sandcastle, a hollow log – and, on the
//  last lap, a bottle of champagne as big as a bus.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;

// ───────────────────────────── letters ─────────────────────────────

/** A line of big letters on a see-through plane. Facing −z: that's where the drivers come from. */
export class Letters {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private readonly ctx: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;

  constructor(
    text: string,
    w: number,
    h: number,
    private readonly look: { color: string; shade?: string; edge?: string; light?: number },
  ) {
    const c = document.createElement('canvas');
    c.width = 1024;
    c.height = Math.round((1024 * h) / w);
    this.ctx = c.getContext('2d')!;
    this.tex = new THREE.CanvasTexture(c);
    this.tex.colorSpace = THREE.SRGBColorSpace;
    this.tex.anisotropy = 8;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(w, h).rotateY(Math.PI),
      new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, alphaTest: 0.05, roughness: 0.4, emissiveMap: this.tex, emissive: new THREE.Color('#ffffff').multiplyScalar(look.light ?? 0.12), polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }),
    );
    this.mesh.userData.noCast = true;
    this.write(text);
  }

  write(text: string): void {
    const { ctx, look } = this;
    const { width: W, height: H } = ctx.canvas;
    ctx.clearRect(0, 0, W, H);
    const lines = text.split('\n');
    let px = (H / lines.length) * 0.86;
    const font = () => (ctx.font = `700 ${px}px ${FONT_FUN}`);
    font();
    const wide = Math.max(...lines.map((l) => ctx.measureText(l).width));
    if (wide > W * 0.93) {
      px *= (W * 0.93) / wide;
      font();
    }
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round';
    lines.forEach((l, i) => {
      const y = (H * (i + 0.5)) / lines.length + px * 0.05;
      if (look.shade) {
        ctx.fillStyle = look.shade;
        ctx.fillText(l, W / 2 + px * 0.035, y + px * 0.055);
      }
      if (look.edge) {
        ctx.strokeStyle = look.edge;
        ctx.lineWidth = px * 0.14;
        ctx.strokeText(l, W / 2, y);
      }
      ctx.fillStyle = look.color;
      ctx.fillText(l, W / 2, y);
    });
    this.tex.needsUpdate = true;
  }
}

// ───────────────────────────── gates ─────────────────────────────

/** Half as wide as the road with its barriers, and a little more. */
const POST = 11.4;

interface Frame {
  root: THREE.Group;
  /** The sign hangs under this: it can be turned round to show something new. */
  sign: THREE.Group;
  /** Where the lamps go. */
  lamps: V3[];
}

/** A thing that stands across the road at `s`. */
function stand(site: Site, s: number): THREE.Group {
  const g = new THREE.Group();
  site.track.point(s, 0, 0, g.position);
  g.rotation.y = site.track.yawAt(s);
  site.root.add(g);
  return g;
}

/** All that hangs in it by now stands still for ever: `fuse` (race-road.ts) may melt it together with the rest. */
const rooted = (g: THREE.Group): void => g.children.forEach((c) => (c.userData.rooted = true));

function slikGate(site: Site, root: THREE.Group, big: boolean, tone: number): Frame {
  const h = new Heap();
  const sw = new Sweets(site.ctx, h, big ? 0.62 : 0.5);
  const { glaze, cream, bake, choc } = sw.stuff;
  const high = big ? 12.4 : 9.6;
  // (not red and white: then they hang on a tree in December)
  const stripes = big ? [C.white, '#f0559a', C.white, C.lemon] : tone ? [C.white, C.sky, C.white, C.lemon] : [C.white, C.pink, C.white, '#f0559a'];
  for (const s of [-1, 1]) {
    sw.at(s * POST, 0, 0, s > 0 ? Math.PI : 0).stok(high, big ? 0.62 : 0.5, stripes);
    // a foot of cream and sweets
    sw.at(s * POST, -0.15, 0, 0, [1.7, 1.1, 1.7]).top(C.cream);
    for (let i = 0; i < 5; i++) {
      const a = i * 1.26 + s;
      sw.at(s * POST + Math.cos(a) * 1.75, 0, Math.sin(a) * 1.75, 0, 0.45);
      h.add(sw.gloss, turned([[0, 0], [0.86, 0], [1, 0.22], [0.8, 0.86], [0.32, 1.23], [0, 1.27]], 14), [C.lemon, C.mint, C.sky, '#ff7aa8', '#ffa04a'][i]);
    }
  }
  h.into(root);
  // ── the biscuit ──
  const sign = new THREE.Group();
  const [w, d] = big ? [6.6, 1.55] : [5.2, 1.15];
  const y = high - (big ? 3.35 : 2.75);
  h.at();
  const n = big ? 40 : 34;
  const wave = plate((s) => {
    for (let i = 0; i <= n * 2; i++) {
      const a = (i / (n * 2)) * TAU;
      const q = i % 2 ? 1.03 : 1;
      const p: [number, number] = [Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.26) * w * q, Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.3) * d * q];
      if (i) s.lineTo(...p);
      else s.moveTo(...p);
    }
  }, 0.34, 0.1);
  h.add(bake, wave, '#e0a75c');
  // icing on the front and the back, a little smaller than the biscuit
  for (const s of [-1, 1])
    h.add(
      glaze,
      plate((q) => {
        for (let i = 0; i <= 72; i++) {
          const a = (i / 72) * TAU;
          const r = 0.9 + 0.012 * Math.sin(a * 9 + s) + 0.01 * Math.sin(a * 17);
          const p: [number, number] = [Math.sign(Math.cos(a)) * Math.pow(Math.abs(Math.cos(a)), 0.28) * w * r, Math.sign(Math.sin(a)) * Math.pow(Math.abs(Math.sin(a)), 0.34) * d * r * 0.94];
          if (i) q.lineTo(...p);
          else q.moveTo(...p);
        }
      }, 0.08, 0.05),
      big ? '#e8457c' : tone ? '#2f9fd8' : '#7d4a2a',
      [0, 0, s * 0.27],
    );
  // cream and cherries along the top
  const m = big ? 9 : 7;
  for (let i = 0; i < m; i++) {
    const x = ((i + 0.5) / m - 0.5) * w * 1.86;
    const lift = d * (0.98 - 0.1 * Math.pow(Math.abs(x / w), 4));
    h.add(cream, rosette(1.2, 7, 0.3, 28, 8), C.cream, [x, lift, 0], [0, i, 0], [0.56, 0.52, 0.56]);
    if (i % 2 === 0) h.add(sw.gloss, ball(0.24, 12, 9), C.berry, [x, lift + 0.66, 0]);
  }
  for (let i = 0; i < (big ? 46 : 30); i++) {
    const x = site.rng.range(-0.86, 0.86) * w;
    const up = site.rng.chance(0.5) ? 1 : -1;
    h.add(sw.gloss, sw.krymmel(0.05, 0.2), KRYMMEL[i % KRYMMEL.length], [x, up * site.rng.range(0.74, 0.84) * d, -0.37], [0, 0, site.rng.range(0, 3)]);
  }
  h.into(sign);
  sign.position.set(0, y, 0);
  // ── the cords it hangs in, and a bar of chocolate for the lamps ──
  const k = (big ? 0.62 : 0.5) * 3.1;
  for (const s of [-1, 1]) h.add(sw.gloss, taper([[s * (POST - k * 2 + 0.15), high - k * 1.35, 0], [s * w * 0.8, y + d * 0.6, 0]], [0.09, 0.09], 6, 4), C.licorice);
  const lamps: V3[] = [];
  if (big) {
    h.add(choc, box(7.6, 1.5, 0.7, 0.16, 2), C.choc, [0, y - d - 1.0, 0]);
    for (const s of [-1, 1]) h.add(sw.gloss, taper([[s * 3, y - d + 0.1, 0], [s * 3, y - d - 0.4, 0]], [0.08, 0.08], 6, 2), C.licorice);
    for (let i = 0; i < 4; i++) {
      lamps.push([(1.5 - i) * 1.72, y - d - 1.0, -0.42]);
      h.add(cream, ring(0.64, 0.12, 22, 8), C.cream, [(1.5 - i) * 1.72, y - d - 1.0, -0.36]);
    }
  }
  h.into(root);
  rooted(root);
  return { root, sign, lamps };
}

function havGate(site: Site, root: THREE.Group, big: boolean, tone: number): Frame {
  const { mats } = site;
  const h = new Heap();
  const [varnish, gloss, cloth, knit, matte] = [mats.get('varnish'), mats.get('gloss'), mats.get('cloth'), mats.get('knit', 1.6), mats.get('matte', 1, PLAIN)];
  const high = big ? 12 : 9.8;
  const [red, white] = [new THREE.Color('#e8323c'), new THREE.Color('#fff4e2')];
  for (const s of [-1, 1]) {
    h.at([s * POST, 0, 0]);
    if (big) {
      h.add(varnish, cyl(0.42, 0.28, high + 2, 14).translate(0, high / 2, 0), (_x, y, _z, o) => void o.copy(y < 4 && Math.floor(y / 0.8) % 2 ? red : y < 4 ? white : o.set('#c99a5e')));
      for (const q of flag(2.3, 2.2, 0.14).entries()) h.add(q[0] === 2 ? varnish : cloth, q[1], ['#d4182c', '#fff6ea', '#e8d2a8'][q[0]], [0, high + 0.9, 0], [0, s > 0 ? Math.PI * 0.9 : 0.2, 0]);
      // buoys and rope round the foot
      for (const [y, r] of [[0.35, 1.0], [0.85, 0.86], [1.28, 0.74]]) h.add(gloss, ring(r, 0.27, 26, 9), (x, _y, z, o) => void o.copy(Math.floor((Math.atan2(z, x - s * POST) / TAU + 0.5) * 8) % 2 ? red : white), [0, y, 0], [Math.PI / 2, 0, 0]);
    } else {
      // two surfboards stuck in the sand, leaning towards each other
      const board = plate((q) => {
        q.moveTo(0, -4.6);
        q.bezierCurveTo(1.25, -3.4, 1.35, 1.6, 0, 4.8);
        q.bezierCurveTo(-1.35, 1.6, -1.25, -3.4, 0, -4.6);
      }, 0.2, 0.09);
      const [a, b] = [new THREE.Color(tone ? '#ffb321' : '#23a9c9'), new THREE.Color('#fff4e2')];
      const c = new THREE.Color(tone ? '#e8323c' : '#ff7a3c');
      h.at([s * (POST + 0.2), 4.1, 0], [0, 0, s * 0.13]);
      h.add(gloss, board, (x, y, _z, o) => {
        const l = x - s * (POST + 0.2) + (y - 4.1) * s * 0.13;
        o.copy(Math.abs(l) < 0.13 ? c : Math.abs(y - 5.4 + Math.abs(l) * 0.9) < 0.42 || Math.abs(y - 3.0 + Math.abs(l) * 0.9) < 0.42 ? b : a);
      });
    }
  }
  h.at();
  h.into(root);
  // ── a sail between them ──
  const sign = new THREE.Group();
  const [w, d] = big ? [6.9, 1.6] : [5.6, 1.15];
  const y = high - (big ? 2.4 : 1.9);
  for (const flip of [false, true])
    h.add(
      cloth,
      sheet(26, 8, (u, v, o) => {
        const [x, q] = [(u - 0.5) * 2, (v - 0.5) * 2];
        // drawn out to its four corners, and filled by the wind
        o.set(x * w * (1 - 0.035 * (1 - q * q)), q * d * (1 - 0.1 * (1 - x * x)), 0.42 * (1 - x * x) * (1 - q * q) + (flip ? 0.02 : 0));
      }, { flip }),
      (x, q, _z, o) => void o.copy(Math.abs(q) > d * 0.74 || Math.abs(x) > w * 0.95 ? (big || !tone ? red : o.set('#1f7fb8')) : white),
    );
  for (const s of [-1, 1]) for (const q of [-1, 1]) h.add(mats.get('gold', 1, PLAIN), ring(0.16, 0.045, 14, 6), '#ffc23a', [s * w * 0.97, q * d * 0.93, 0]);
  h.into(sign);
  sign.position.set(0, y, 0);
  for (const s of [-1, 1])
    for (const q of [-1, 1]) h.add(knit, taper([[s * w * 0.97, y + q * d * 0.93, 0], [s * (POST - 0.2), y + q * (d + 0.7), 0]], [0.06, 0.06], 5, 3), '#f2dfb8');
  const lamps: V3[] = [];
  if (big) {
    h.add(varnish, box(7.8, 1.55, 0.6, 0.12, 2), '#8a5f3c', [0, y - d - 1.05, 0.1]);
    h.add(varnish, box(8.2, 0.22, 0.8, 0.08, 1), '#c99a5e', [0, y - d - 0.2, 0.1]);
    for (const s of [-1, 1]) h.add(knit, taper([[s * 3.5, y - d * 0.82, 0.05], [s * 3.5, y - d - 0.2, 0.05]], [0.06, 0.06], 5, 2), '#f2dfb8');
    for (let i = 0; i < 4; i++) {
      lamps.push([(1.5 - i) * 1.76, y - d - 1.05, -0.3]);
      h.add(mats.get('gold', 1, PLAIN), ring(0.62, 0.11, 24, 9), '#ffc23a', [(1.5 - i) * 1.76, y - d - 1.05, -0.22]);
    }
    // three gulls who have the best seats
    for (const [x, turn] of [[-5.6, 0.4], [-4.7, -0.3], [5.2, 2.7]]) {
      h.at([x, y + d * 0.93, 0], [0, turn, 0], 0.9);
      h.add(matte, ball(0.3, 12, 9), (_x, q, _z, o) => void o.set(q > y + d * 0.93 + 0.36 ? '#aab4c4' : '#fbfaf6'), [0, 0.32, 0], [0.35, 0, 0], [0.8, 0.8, 1.35]);
      h.add(matte, ball(0.18, 11, 8), '#fbfaf6', [0, 0.66, 0.26]);
      h.add(gloss, cone(0.06, 0.26, 7), '#ffb021', [0, 0.63, 0.5], [Math.PI / 2 + 0.15, 0, 0]);
      for (const e of [-1, 1]) h.add(gloss, ball(0.032, 6, 5), '#17131a', [e * 0.11, 0.71, 0.39]);
    }
  } else {
    // a string of paper lanterns under the sail
    for (let i = 0; i < 7; i++) {
      const x = ((i + 0.5) / 7 - 0.5) * w * 1.8;
      const q = y - d - 0.55 - 0.28 * (1 - (x / w) ** 2);
      h.add(mats.get('glow'), ball(0.27, 12, 9), ['#ff6a5e', '#ffc65a', '#5ed3a0', '#64b8ff'][i % 4], [x, q, 0], [0, 0, 0], [1, 0.85, 1]);
      h.add(matte, cyl(0.12, 0.12, 0.07, 8), '#3b2c30', [x, q + 0.24, 0]);
    }
    h.at();
    h.add(knit, taper([[-w, y - d * 0.9, 0], [0, y - d - 0.56, 0], [w, y - d * 0.9, 0]], [0.04, 0.04], 5, 14), '#3b2c30');
  }
  h.into(root);
  rooted(root);
  return { root, sign, lamps };
}

/** A plank with soft edges, in `n` pieces along its length: so that light can be painted on it. */
function plank(w: number, h: number, d: number, n: number): THREE.BufferGeometry {
  const soft = (c: number) => Math.sign(c) * Math.pow(Math.abs(c), 0.3);
  return sheet(16, n + 4, (u, v, o) => {
    const j = Math.round(v * (n + 4));
    const e = Math.min(j, n + 4 - j);
    const x = w / 2 - (e < 2 ? 0 : 0.05);
    const k = [0, 0.88][e] ?? 1;
    const a = u * TAU;
    o.set(j < 2 || j > n + 2 ? Math.sign(j - 2) * x : lerp(-x, x, (j - 2) / n), (soft(Math.sin(a)) * h * k) / 2, (soft(Math.cos(a)) * d * k) / 2);
  }, { wrap: true, flip: true });
}

/** Wood in the light of lamps that one doesn't see: the forest is dark, and signs are there to be read. */
const lit = new WeakMap<Site, THREE.Material>();
function lampwood(site: Site): THREE.Material {
  let m = lit.get(site);
  if (!m) {
    m = more(surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 }), { grain: 'wood', size: 2.4, tint: 0.42, bump: 0.12, rimK: 0.05 }), 'log-lit', (s) => {
      s.fragmentShader = before(s.fragmentShader, 'opaque_fragment', 'outgoingLight += diffuseColor.rgb * vec3(1.0, 0.62, 0.34) * 0.75;');
    });
    lit.set(site, m);
  }
  return m;
}

function skovGate(site: Site, root: THREE.Group, big: boolean, tone: number): Frame {
  const { mats } = site;
  const h = new Heap();
  const [bark, wood, matte, glowing, gloss] = [mats.get('bark'), lampwood(site), mats.get('matte', 1, PLAIN), mats.get('glow'), mats.get('gloss')];
  const high = big ? 12.8 : 10.2;
  const [snow, shade] = [new THREE.Color('#eef4ff'), new THREE.Color('#c3d0ee')];
  const r = big ? 0.62 : 0.4;
  for (const s of [-1, 1]) {
    h.at([s * POST, 0, 0], [0, 0, s * -0.02]);
    // each with a lantern, and the wood in its light
    const [lx, ly] = [s * (POST - r * 1.2 - 0.5), 3.4];
    const post = turned(Array.from({ length: 19 }, (_, i) => [lerp(r * 1.25, r, i / 18), -0.8 + (i / 18) * (high + 1)] as [number, number]).concat([[0, high + 0.2]]), 14);
    h.add(wood, post, (x, q, z, o) => {
      const near = Math.exp(-(((q - ly) / 1.9) ** 2)) * (0.45 + 0.55 * clamp(-(x - s * POST) * s / r, 0, 1));
      const [a, b] = [Math.atan2(z, x - s * POST), Math.sin(q * 3.1) * 0.4];
      o.set('#6f4a31').multiplyScalar((0.2 + 1.35 * near + 0.18 * smoothstep(q, high - 4, high - 1)) * (0.8 + 0.2 * Math.sin(a * 5 + b)));
    });
    h.add(wood, cyl(r * 0.36, r * 0.2, 2.2, 7), '#2f1f16', [-s * 0.95, high * 0.7, 0], [0, 0, s * 0.95]);
    h.at();
    h.add(gloss, taper([[s * (POST - r), ly + 0.95, 0], [lx, ly + 1.0, 0], [lx, ly + 0.62, 0]], [0.06, 0.05], 6, 8), '#2b3140');
    h.add(gloss, cone(0.42, 0.34, 4).rotateY(Math.PI / 4), '#2b3140', [lx, ly + 0.55, 0]);
    h.add(matte, ball(0.3, 10, 7), '#eef4ff', [lx, ly + 0.68, 0], [0, 0, 0], [1.15, 0.45, 1.15]);
    h.add(glowing, box(0.42, 0.62, 0.42, 0.06, 1), '#ffb65a', [lx, ly + 0.08, 0]);
    for (const [q, w2] of [[0.42, 0.54], [-0.27, 0.56]]) h.add(gloss, box(w2, 0.08, w2, 0.03, 1), '#2b3140', [lx, ly + q, 0]);
    for (const a of [-1, 1]) for (const b of [-1, 1]) h.add(gloss, box(0.055, 0.7, 0.055, 0.02, 1), '#2b3140', [lx + a * 0.225, ly + 0.08, b * 0.225]);
    const halo = glow('#ffae52', big ? 5 : 4, 0.32);
    halo.position.set(lx, ly + 0.08, 0);
    halo.userData.noShadow = true;
    root.add(halo);
    h.at([s * POST, 0, 0], [0, 0, s * -0.02]);
    h.add(matte, ball(1, 16, 9), (_x, y, _z, o) => void o.copy(shade).lerp(snow, smoothstep(y, 0, 0.8)), [0, 0.05, 0], [0, 0, 0], [r * 3, 0.85, r * 2.7]);
    h.add(matte, ball(1, 12, 8), '#eef4ff', [0, high + 0.35, 0], [0, 0, 0], [r * 1.35, 0.42, r * 1.35]);
  }
  h.at();
  // ── a log across, with a thick lid of snow and icicles ──
  h.add(bark, cyl(r * 0.85, r * 0.8, POST * 2 + 2.6, 12).rotateZ(Math.PI / 2), '#6f4a31', [0, high - 0.5, 0]);
  h.add(
    matte,
    sheet(44, 9, (u, v, o) => {
      const [x, a] = [(u - 0.5) * (POST * 2 + 2.2), (v - 0.5) * Math.PI * 1.16];
      const k = r * 0.86 + (0.2 + 0.1 * Math.sin(x * 1.7) + 0.07 * Math.sin(x * 4.1 + 1)) * Math.cos(a * 0.9) + 0.03;
      o.set(x, high - 0.5 + Math.cos(a) * k, Math.sin(a) * k);
    }),
    '#eef4ff',
  );
  for (let i = 0; i < (big ? 34 : 22); i++) {
    const x = (site.rng.next() - 0.5) * (POST * 2 - 1);
    const long = site.rng.range(0.3, 1.0) * (1 - 0.4 * Math.abs(x) / POST);
    h.add(gloss, cone(0.075, long, 6).rotateX(Math.PI), '#b9d9f2', [x, high - 0.5 - r * 0.8 - long / 2 + 0.06, site.rng.range(-0.2, 0.2)]);
  }
  // ── a golden streamer with lamps in it, wound round the log ──
  const turns = big ? 9 : 7;
  const wind: V3[] = [];
  for (let i = 0; i <= turns * 8; i++) {
    const t = i / (turns * 8);
    const a = t * turns * TAU;
    wind.push([(t - 0.5) * (POST * 2 - 0.8), high - 0.5 + Math.cos(a) * r * 1.12, Math.sin(a) * r * 1.12]);
  }
  h.add(gloss, taper(wind, [0.13, 0.13], 6, turns * 16), '#e2a52e');
  wind.forEach((p, i) => {
    if (i % 3 === 1) h.add(glowing, ball(0.13, 8, 6), ['#ffd98a', '#ff62b0', '#46d2e4', '#a68cff'][(i / 3) % 4 | 0], [p[0], p[1] + (p[1] - high + 0.5) * 0.22, p[2] * 1.22]);
  });
  h.into(root);
  // ── planks in two chains ──
  const sign = new THREE.Group();
  const [w, d] = big ? [6.4, 1.5] : [5.2, 1.1];
  const y = high - (big ? 3.5 : 2.9);
  const rows = 3;
  // two lamps with hoods lean out over it, and light it from above
  const pool = (tone2: string, dim: number) => {
    const c = new THREE.Color(tone2);
    return (x: number, q: number, z: number, o: THREE.Color) => {
      const down = clamp((d - q) / (d * 2), 0, 1);
      const near = Math.exp(-(((Math.abs(x) - w * 0.5) / (w * (0.34 + 0.3 * down))) ** 2));
      o.copy(c).multiplyScalar(z > 0.1 ? 0.35 : dim * (0.42 + 1.05 * near * (1 - 0.45 * down)));
    };
  };
  for (let i = 0; i < rows; i++)
    h.add(wood, plank(w * 2 + (i === 1 ? 0.5 : i ? 0.1 : -0.25), (d * 2) / rows - 0.05, 0.28, 22), pool(['#7d5133', '#8f6040', '#84573a'][i], 1), [i === 1 ? -0.1 : 0.12, (i - 1) * ((d * 2) / rows), 0], [0, 0, (i - 1) * 0.008]);
  for (const s of [-1, 1]) {
    h.add(gloss, taper([[s * w * 0.5, d - 0.1, 0.1], [s * w * 0.5, d + 0.55, -0.15], [s * w * 0.5, d + 0.62, -0.85], [s * w * 0.5, d + 0.3, -1.1]], [0.05, 0.05], 6, 8), '#2b3140');
    h.add(gloss, turned([[0, 0.26], [0.16, 0.24], [0.46, -0.02], [0.5, 0], [0.2, 0.3], [0.1, 0.34]], 16), '#b8323a', [s * w * 0.5, d + 0.02, -1.14], [0.5, 0, 0]);
    h.add(glowing, ball(0.17, 10, 8), '#ffd98a', [s * w * 0.5, d + 0.04, -1.12]);
  }
  for (const s of [-1, 1]) h.add(bark, cyl(0.13, 0.13, d * 2 + 0.7, 7), '#5e3f2b', [s * w * 0.82, 0, 0.2]);
  h.into(sign);
  sign.position.set(0, y, 0);
  for (const s of [-1, 1])
    for (let i = 0; i < 6; i++) h.add(gloss, ring(0.13, 0.04, 10, 5), '#3a3f4c', [s * w * 0.82, lerp(y + d + 0.25, high - 0.5 - r * 0.8, (i + 0.4) / 6), 0.2], [0, (i % 2) * (Math.PI / 2), 0], [0.75, 1.25, 1]);
  const lamps: V3[] = [];
  if (big) {
    h.add(wood, box(7.8, 1.5, 0.55, 0.14, 1), (_x, q, z, o) => void o.set('#5e3f2b').multiplyScalar(z > 0.2 ? 0.4 : 0.75 + 0.35 * clamp((q - y + d + 1.7) / 1.5, 0, 1)), [0, y - d - 1.0, 0.1]);
    h.add(matte, box(7.9, 0.26, 0.75, 0.12, 2), '#eef4ff', [0, y - d - 0.2, 0.1]);
    for (let i = 0; i < 4; i++) {
      lamps.push([(1.5 - i) * 1.74, y - d - 1.0, -0.28]);
      h.add(bark, ring(0.62, 0.13, 20, 7), '#8f6a4a', [(1.5 - i) * 1.74, y - d - 1.0, -0.18]);
    }
  }
  // an owl who stays up late
  h.at([big ? 6.2 : tone ? -5 : 5, high - 0.5 + r * 0.95, 0], [0, Math.PI + 0.25, 0], big ? 1.25 : 1);
  h.add(matte, ball(0.5, 14, 11), '#7a5f4c', [0, 0.55, 0], [0, 0, 0], [0.92, 1.2, 0.85]);
  h.add(matte, ball(0.36, 12, 9), '#cdb79c', [0, 0.46, 0.18], [0, 0, 0], [0.9, 1.15, 0.8]);
  for (const s of [-1, 1]) {
    h.add(matte, ball(0.25, 12, 9), '#e4d3ba', [s * 0.2, 0.95, 0.3], [0, 0, 0], [1, 1, 0.5]);
    h.add(glowing, ball(0.17, 11, 8), '#ffbe3a', [s * 0.2, 0.95, 0.38], [0, 0, 0], [1, 1, 0.5]);
    h.add(gloss, ball(0.085, 9, 7), '#140f12', [s * 0.19, 0.95, 0.46]);
    h.add(matte, cone(0.12, 0.34, 6), '#6b5240', [s * 0.27, 1.32, 0.02], [0, 0, -s * 0.4]);
    h.add(matte, ball(0.3, 10, 8), '#6b5240', [s * 0.44, 0.52, -0.05], [0, 0, s * 0.18], [0.4, 1.25, 0.9]);
  }
  h.add(gloss, cone(0.07, 0.18, 6), '#ffa53a', [0, 0.84, 0.5], [Math.PI * 0.75, 0, 0]);
  h.into(root);
  rooted(root);
  return { root, sign, lamps };
}

/** A sign that hangs and sways – and whirls round when something far too big drives under it. */
export class Hanging {
  private a = 0;
  private v = 0;
  private t = 0;
  constructor(
    readonly obj: THREE.Object3D,
    /** Where it hangs over the road. */
    readonly s: number,
  ) {}

  get still(): boolean {
    return Math.abs(this.v) < 6;
  }

  knock(): void {
    this.v = 19;
  }

  update(dt: number): void {
    this.t += dt;
    if (this.v || this.a) {
      this.v = (this.v - Math.sin(this.a) * 26 * dt) * Math.exp(-dt * 0.8);
      this.a += this.v * dt;
      if (Math.abs(this.v) < 0.05 && Math.abs(Math.sin(this.a)) < 0.02) this.v = this.a = 0;
    }
    this.obj.rotation.x = this.a + Math.sin(this.t * 1.3) * 0.02;
  }
}

/** The gate at the line: a sign that can turn round, and a traffic light. */
export class StartGate {
  private readonly letters: Letters;
  private readonly sign: THREE.Group;
  /** What a giant knocks against. */
  readonly hanging: Hanging;
  private readonly bulbs: { ball: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; halo: THREE.Sprite; on: number; want: number }[] = [];
  private turn = 0;
  private next: string | null = null;

  constructor(site: Site, text: string) {
    const root = stand(site, 1.2);
    const make = { slik: slikGate, hav: havGate, skov: skovGate }[site.world];
    const f = make(site, root, true, 0);
    this.sign = f.sign;
    this.hanging = new Hanging(f.sign, 1.2);
    root.add(f.sign);
    this.letters = new Letters(text, 11.6, 2.35, { slik: { color: '#fff6ec', shade: '#8d1240', light: 0.14 }, hav: { color: '#d4182c', shade: '#ffd08a', light: 0.05 }, skov: { color: '#ffd27a', shade: '#3a2013', light: 0.9 } }[site.world]);
    this.letters.mesh.position.z = { slik: -0.38, hav: -0.02, skov: -0.17 }[site.world];
    f.sign.add(this.letters.mesh);
    f.lamps.forEach((p, i) => {
      const ball2 = new THREE.Mesh(ball(0.55, 20, 14).scale(1, 1, 0.55), new THREE.MeshStandardMaterial({ color: '#2a1c22', roughness: 0.22, emissive: '#000000' }));
      ball2.position.set(...p);
      const halo = glow(i === 3 ? '#3aff7a' : '#ff3a2a', 3.4, 0);
      halo.position.set(p[0], p[1], p[2] - 0.5);
      halo.userData.noShadow = true;
      root.add(ball2, halo);
      this.bulbs.push({ ball: ball2, halo, on: 0, want: 0 });
    });
  }

  /** How many red lamps are lit (0–3); 4 = go. */
  light(n: number): void {
    this.bulbs.forEach((b, i) => (b.want = n === 4 ? (i === 3 ? 1 : 0) : i < n ? 1 : 0));
  }

  /** Turn the sign round to a new text. */
  say(text: string): void {
    this.next = text;
    this.turn = 0.0001;
  }

  update(dt: number): void {
    if (this.turn > 0) {
      this.turn = Math.min(1, this.turn + dt / 1.3);
      if (this.next !== null && this.turn > 0.25) {
        this.letters.write(this.next);
        this.next = null;
      }
      const k = 1 - Math.pow(1 - this.turn, 3);
      this.sign.rotation.x = k * TAU + Math.sin(this.turn * 16) * 0.12 * (1 - this.turn);
      if (this.turn >= 1) this.turn = this.sign.rotation.x = 0;
    } else this.hanging.update(dt);
    this.bulbs.forEach((b, i) => {
      b.on += (b.want - b.on) * (1 - Math.exp(-dt * 16));
      const c = i === 3 ? [0.02, 1.0, 0.2] : [1.25, 0.02, 0.01];
      b.ball.material.emissive.setRGB(c[0] * b.on, c[1] * b.on, c[2] * b.on);
      b.ball.material.color.setRGB(0.03 + c[0] * 0.2 * b.on, 0.012 + c[1] * 0.2 * b.on, 0.018 + c[2] * 0.2 * b.on);
      b.halo.material.opacity = b.on * 0.55;
      b.halo.visible = b.on > 0.01;
    });
  }
}

/** The two arches along the way. */
export function buildArches(site: Site, texts: readonly string[]): Hanging[] {
  const make = { slik: slikGate, hav: havGate, skov: skovGate }[site.world];
  return site.track.def.arches.map((share, i) => {
    const s = site.track.at(share);
    const root = stand(site, s);
    const f = make(site, root, false, i % 2);
    root.add(f.sign);
    const l = new Letters(texts[i] ?? '', 8.8, 1.7, { slik: { color: '#fff6ec', shade: '#3a1a0d', light: 0.14 }, hav: { color: '#1f3f78', shade: '#ffd9a0', light: 0.05 }, skov: { color: '#ffd27a', shade: '#3a2013', light: 0.9 } }[site.world]);
    l.mesh.position.z = { slik: -0.38, hav: -0.02, skov: -0.17 }[site.world];
    f.sign.add(l.mesh);
    return new Hanging(f.sign, s);
  });
}

// ───────────────────────────── something to drive through ─────────────────────────────

function doughnut(site: Site, root: THREE.Group): void {
  const h = new Heap();
  const sw = new Sweets(site.ctx, h, 0.9);
  const { bake, glaze } = sw.stuff;
  const [R, r] = [14.3, 3.5];
  const [brown, pale] = [new THREE.Color(C.bake), new THREE.Color('#f3cf92')];
  root.scale.set(1, 0.9, 1);
  const at = (a: number, f: number, t: number, o: THREE.Vector3) => {
    // f = 0 is the side towards the drivers, a goes round the hole
    const q = R + Math.sin(f) * t;
    return o.set(Math.cos(a) * q, Math.sin(a) * q - 0.6, -Math.cos(f) * t);
  };
  const [a0, a1] = [-0.12, Math.PI + 0.12];
  h.add(
    bake,
    sheet(72, 22, (u, v, o) => void at(lerp(a1, a0, u), v * TAU, r, o), { flip: true }),
    (x, y, z, o) => {
      const q = Math.hypot(x, y + 0.6) - R;
      o.copy(brown).lerp(pale, Math.exp(-(((Math.atan2(q, -z) - 1.75) / 0.2) ** 2)) + Math.exp(-(((Math.atan2(q, -z) + 1.75) / 0.2) ** 2)));
    },
  );
  const edge = (a: number) => 1.36 + 0.17 * Math.sin(a * 11 + 1) + 0.13 * Math.sin(a * 19 + 2) + 0.08 * Math.sin(a * 31);
  h.add(
    glaze,
    sheet(150, 22, (u, v, o) => {
      const a = lerp(a1, a0, u);
      const k = v * 2 - 1;
      const e = Math.min(1, (1 - Math.abs(k)) / 0.16);
      at(a, k * edge(a + (k > 0 ? 0 : 4)), r + 0.34 * Math.sqrt(Math.max(0, 1 - (1 - e) ** 2)) - 0.04, o);
    }, { flip: true }),
    '#f7689a',
  );
  const p = new THREE.Vector3();
  const n = new THREE.Vector3();
  const spots: THREE.Matrix4[][] = KRYMMEL.map(() => []);
  for (let i = 0; i < 330; i++) {
    const [a, f] = [site.rng.range(0.02, Math.PI - 0.02), site.rng.range(-1.12, 1.12)];
    at(a, f, r + 0.38, p);
    n.set(Math.cos(a) * Math.sin(f), Math.sin(a) * Math.sin(f), -Math.cos(f));
    const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), n).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 0, 1), site.rng.range(0, 3)));
    spots[i % KRYMMEL.length].push(new THREE.Matrix4().compose(p, q, new THREE.Vector3(1, 1, 1)));
  }
  const small = new THREE.CapsuleGeometry(0.13, 0.55, 2, 6);
  spots.forEach((m, i) => h.add(sw.gloss, copies(small, m), KRYMMEL[i]));
  h.into(root);
}

function sandGate(site: Site, root: THREE.Group): void {
  const { mats, rng } = site;
  const h = new Heap();
  const sand = mats.get('sand', 1.6, { bump: 0.8 });
  const [lo, hi] = [new THREE.Color('#c58a52'), new THREE.Color('#efc48a')];
  const paint = (_x: number, y: number, _z: number, o: THREE.Color) => void o.copy(lo).lerp(hi, smoothstep(y, -1, 8));
  const wall = (g: THREE.BufferGeometry, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0]) => h.add(sand, g, paint, pos, rot);
  const T = 14.2;
  for (const s of [-1, 1]) {
    // a tower made of two buckets on top of each other
    wall(turned([[0, -1], [3.6, -1], [3.5, 0.2], [3.15, 6.6], [3.3, 6.7], [3.3, 7.3], [2.9, 7.4], [0, 7.4]], 30), [s * T, 0, 0]);
    wall(turned([[0, 7.3], [2.3, 7.3], [2.05, 11], [2.25, 11.1], [2.25, 11.7], [0, 11.7]], 26), [s * T, 0, 0]);
    for (const [y, r, n, k] of [[7.4, 3.0, 9, 1], [11.7, 1.95, 7, 0.75]] as const)
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        wall(box(0.95 * k, 0.95 * k, 0.75 * k, 0.16, 2), [s * T + Math.cos(a) * r, y + 0.4 * k, Math.sin(a) * r], [0, -a + Math.PI / 2, 0]);
      }
    // windows, and a cone for a roof with a flag
    for (const [x, y] of [[-0.9, 4], [0.9, 4], [0, 9.2]]) h.add(mats.get('matte', 1, PLAIN), box(0.62, 1.25, 0.5, 0.28, 3), '#5a3520', [s * T + x, y, -(y > 8 ? 2.05 : 3.12)]);
    wall(cone(1.65, 2.6, 22), [s * T, 13, 0]);
    for (const q of flag(1.7, 2, 0.14).entries()) h.add(q[0] === 2 ? mats.get('varnish') : mats.get('cloth'), q[1], ['#d4182c', '#fff6ea', '#e8d2a8'][q[0]], [s * T, 14.1, 0], [0, s > 0 ? 2.7 : 0.3, 0]);
    // the heap it stands on
    wall(ball(1, 26, 10), [s * T, -0.5, 0], [0, 0, 0]);
  }
  h.add(sand, ball(1, 30, 10), paint, [-T, -0.7, 0], [0, 0, 0], [5.4, 1.6, 4.8]);
  h.add(sand, ball(1, 30, 10), paint, [T, -0.7, 0], [0, 0, 0], [5.4, 1.6, 4.8]);
  // ── the arch ──
  const deep = 5;
  const g = plate((s) => {
    s.moveTo(-12.4, -0.6);
    s.lineTo(-12.4, 10.4);
    s.lineTo(12.4, 10.4);
    s.lineTo(12.4, -0.6);
    s.lineTo(10.7, -0.6);
    for (let i = 0; i <= 26; i++) {
      const a = (i / 26) * Math.PI;
      s.lineTo(Math.cos(a) * 10.7, Math.sin(a) * 8.4 + 0.0);
    }
    s.lineTo(-10.7, -0.6);
  }, deep, 0.22);
  wall(g);
  for (let i = 0; i < 11; i++) for (const z of [-1, 1]) wall(box(1.25, 1.1, 0.8, 0.18, 2), [(i - 5) * 2.15, 10.95, z * (deep / 2 - 0.3)]);
  wall(box(24, 0.5, deep + 0.9, 0.2, 2), [0, 10.35, 0]);
  // ── shells and starfish pressed into it round the opening ──
  const [shell, fish] = [scallop(), starfish()];
  for (let i = 0; i <= 12; i++) {
    const a = 0.16 + (i / 12) * (Math.PI - 0.32);
    const x = Math.cos(a) * 11.5;
    const y = Math.sin(a) * 9.2;
    const c = ['#ffb7a0', '#fff1dc', '#ff8f6b', '#ffd98a'][i % 4];
    if (y > 9.6) continue;
    h.add(mats.get('gloss'), i % 3 === 1 ? fish : shell, i % 3 === 1 ? '#ff5f4a' : c, [x, y, -deep / 2 - 0.26], [-Math.PI / 2, 0, 0], i % 3 === 1 ? 0.85 : 0.9 + rng.next() * 0.3);
  }
  h.into(root);
}

function hollowLog(site: Site, root: THREE.Group, long: number): void {
  const { mats, rng } = site;
  const h = new Heap();
  const [bark, matte, glowing] = [mats.get('bark', 3, { snow: 0 }), mats.get('matte', 1, PLAIN), mats.get('glow')];
  // the toadstools light up the inside: warm at the bottom, dark under the roof
  const wood = lampwood(site);
  const [R0, R1, sink] = [10.7, 12.6, 2.4];
  const bump = (a: number, z: number) => 0.42 * Math.abs(Math.sin(a * 13 + Math.sin(z * 0.6) * 0.8)) + 0.3 * Math.sin(a * 5 + z * 0.35) + 0.16 * Math.sin(z * 1.3 + a * 3);
  const ends = (a: number, side: number) => 0.7 * Math.sin(a * 7 + side * 2) + 0.45 * Math.sin(a * 17 + side);
  const skin = (a: number, v: number, r: number, o: THREE.Vector3) => {
    const z = lerp(-long / 2 - ends(a, 0), long / 2 + ends(a, 1), v);
    return o.set(Math.cos(a) * r, Math.sin(a) * r * 0.98 - sink, z);
  };
  const [a0, a1] = [0.1, Math.PI - 0.1];
  // the toadstools inside, and what each of them lights up
  const tones = ['#4affd0', '#ff7ad8', '#ffc24a', '#7ab4ff'].map((c) => new THREE.Color(c));
  const stools = Array.from({ length: 26 }, (_, i) => ({ s: i % 2 ? 1 : -1, a: rng.range(0.34, 0.95), z: ((i + 0.5) / 26 - 0.5) * (long - 2), k: rng.range(0.32, 0.72), tone: tones[i % 4] }));
  h.add(bark, sheet(90, 22, (u, v, o) => void skin(lerp(a1, a0, u), v, R1 + bump(lerp(a1, a0, u), v * long), o), { flip: true }), (x, y, z, o) => void o.set('#9a6c4c').multiplyScalar(0.72 + 0.5 * Math.abs(Math.sin(Math.atan2(y + sink, x) * 13 + Math.sin(z * 0.6) * 0.8))));
  h.add(wood, sheet(72, 30, (u, v, o) => void skin(lerp(a1, a0, u), v, R0 + 0.12 * Math.sin(u * 40), o)), (x, y, z, o) => {
    o.set('#80523a').multiplyScalar(clamp(0.8 - 0.075 * y, 0.16, 0.8));
    for (const q of stools) {
      const d2 = (x - Math.cos(q.a) * R0 * q.s) ** 2 + (y - Math.sin(q.a) * R0 * 0.98 + sink) ** 2 + (z - q.z) ** 2;
      const k = Math.exp(-d2 / (2.2 * q.k + 0.4)) * 0.46;
      // (the lamplight the wood stands in is orange: a blue lamp has to be bluer than blue)
      o.r += q.tone.r * k * 0.7;
      o.g += q.tone.g * k;
      o.b += q.tone.b * k * 1.9;
    }
  });
  // the cut ends, with the rings of its years
  const years = [new THREE.Color('#a87a50'), new THREE.Color('#7a5236')];
  for (const side of [0, 1])
    h.add(
      wood,
      sheet(90, 14, (u, v, o) => void skin(lerp(side ? a0 : a1, side ? a1 : a0, u), side, lerp(R0, R1 + bump(lerp(side ? a0 : a1, side ? a1 : a0, u), side * long) * 0.9, v), o), { flip: true }),
      (x, y, _z, o) => void o.copy(years[0]).lerp(years[1], 0.5 + 0.5 * Math.sin(Math.hypot(x, y + sink) * 9)).multiplyScalar(clamp(0.95 - 0.04 * y, 0.5, 0.95)),
    );
  // ── a thick lid of snow ──
  const edge = (z: number, s: number) => 0.62 + 0.14 * Math.sin(z * 0.9 + s * 2) + 0.09 * Math.sin(z * 2.1 + s);
  h.add(
    matte,
    sheet(30, 26, (u, v, o) => {
      const z = (v - 0.5) * (long + 0.5);
      const k = (u - 0.5) * 2;
      const a = Math.PI / 2 - k * edge(z, Math.sign(k));
      const lid = Math.sqrt(Math.max(0, 1 - Math.abs(k) ** 6)) * Math.sqrt(Math.max(0, 1 - Math.abs(v * 2 - 1) ** 10));
      const r = R1 - 0.1 + 1.05 * lid + 0.18 * Math.sin(z * 0.8 + a * 4) * lid;
      o.set(Math.cos(a) * r, Math.sin(a) * r * 0.98 - sink, z);
    }),
    '#eef4ff',
  );
  for (let i = 0; i < 40; i++) {
    const s = i % 2 ? 1 : -1;
    const a = Math.PI / 2 + rng.range(-0.95, 0.95);
    const l = rng.range(0.4, 1.7);
    h.add(mats.get('gloss'), cone(0.12, l, 6).rotateX(Math.PI), '#b9d9f2', [Math.cos(a) * (R0 + 0.7), Math.sin(a) * (R0 + 0.7) * 0.98 - sink - l / 2 + 0.2, s * (long / 2 + 0.25)]);
  }
  // ── inside: toadstools that glow ──
  const cap = turned([[0, 0.55], [0.55, 0.32], [0.95, 0], [0.9, -0.08], [0.3, 0.02], [0, 0.04]].map(([q, w]) => [q, w] as [number, number]).reverse(), 14);
  for (const { s, a, z, k, tone } of stools) {
    h.at([Math.cos(a) * R0 * s, Math.sin(a) * R0 * 0.98 - sink, z], [0, 0, s * (Math.PI / 2 - a) * 0.8], k);
    h.add(glowing, cyl(0.27, 0.19, 1.3, 9), (_x, _y, _z, o) => void o.set('#e6d8c4').multiply(tone).multiplyScalar(0.55), [0, 0.4, 0]);
    h.add(glowing, cap.clone(), new THREE.Color(tone).multiplyScalar(0.92), [0, 1.0, 0]);
    for (let j = 0; j < 4; j++) h.add(glowing, ball(0.13, 7, 5), '#fff8ec', [Math.cos(j * 1.7) * 0.5, 1.33 + 0.09 * (j % 2), Math.sin(j * 1.7) * 0.5], [0, 0, 0], [1, 0.5, 1]);
    h.at();
  }
  h.into(root);
}

export function buildTunnel(site: Site): THREE.Group {
  const { at, long } = site.track.def.tunnel;
  const root = stand(site, site.track.at(at) + long / 2);
  if (site.world === 'slik') doughnut(site, root);
  else if (site.world === 'hav') sandGate(site, root);
  else hollowLog(site, root, long);
  rooted(root);
  return root;
}

// ───────────────────────────── the bottle ─────────────────────────────

function label(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 768;
  const g = c.getContext('2d')!;
  g.fillStyle = '#fbf0d6';
  g.fillRect(0, 0, 1024, 768);
  g.strokeStyle = '#c9972f';
  g.lineWidth = 22;
  g.strokeRect(34, 34, 956, 700);
  g.lineWidth = 6;
  g.strokeRect(62, 62, 900, 644);
  const line = (t: string, y: number, px: number, color: string, w = 700) => {
    g.fillStyle = color;
    g.font = `${w} ${px}px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(t, 512, y);
  };
  line('CHÂTEAU', 150, 84, '#8a6420', 500);
  line('KURT', 336, 270, '#8f1626');
  line('BRUT · 2027', 530, 104, '#22301f');
  line('god til tænderne', 640, 62, '#8a6420', 500);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

/** The bottle that comes down on the last lap. One drives in at the bottom and leaves by the neck. */
export class Bottle {
  readonly root = new THREE.Group();
  /** Everything that shakes and bulges. */
  private readonly body = new THREE.Group();
  private readonly portal: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly cork: THREE.Group;
  private readonly sign: THREE.Group;
  private readonly carpet: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly home = new THREE.Vector3();
  /** Where they come out. */
  readonly mouth = new THREE.Vector3();
  /** Which way the neck points. */
  readonly aim = new THREE.Vector3();
  private fall = -1;
  private hop = 0;
  /** Counts down after it has fired. */
  private kick = 0;
  /** How hard it shakes (somebody is inside). */
  shiver = 0;
  private t = 0;

  constructor(site: Site, text: string, carpet: THREE.BufferGeometry) {
    const { track, mats } = site;
    const { home, yaw, pitch, aim, mouth } = track.cannon();
    this.home.copy(home);
    this.aim.copy(aim);
    this.mouth.copy(mouth);
    this.root.position.copy(this.home);
    this.root.rotation.y = yaw;
    this.root.visible = false;
    this.root.add(this.body);
    this.body.position.y = 2.35;
    this.body.rotation.x = -pitch;
    const h = new Heap();
    const gloss = mats.get('gloss');
    const outline: [number, number][] = [[2.62, 0], [2.95, 0.25], [3.05, 0.8], [3.05, 6.6], [2.9, 7.8], [2.4, 9.1], [1.7, 10.4], [1.28, 11.6], [1.16, 13], [1.12, 15.2], [1.34, 15.3], [1.36, 15.9], [1.1, 16]];
    const lie = (g: THREE.BufferGeometry) => g.rotateX(Math.PI / 2);
    const [deep, clear] = [new THREE.Color('#0c2e1c'), new THREE.Color('#2f7d46')];
    h.add(gloss, lie(turned(outline.slice(0, 9), 40)), (_x, _y, z, o) => void o.copy(deep).lerp(clear, smoothstep(z, 5, 11) * 0.7));
    // foil round the neck, crinkled where it ends
    h.add(
      mats.get('gold', 1, PLAIN),
      sheet(56, 14, (u, v, o) => {
        const a = u * TAU;
        const z = lerp(10.2 + 0.32 * Math.sin(a * 9), 16, v);
        const base = z < 10.4 ? 1.7 : z < 11.6 ? lerp(1.7, 1.28, (z - 10.4) / 1.2) : z < 15.2 ? lerp(1.28, 1.13, (z - 11.6) / 3.6) : 1.36;
        const r = base + 0.07 + 0.03 * Math.sin(a * 13 + z * 3) * Math.sin(z * 4 + a * 5);
        o.set(Math.cos(a) * r, Math.sin(a) * r, z);
      }, { wrap: true, flip: true }),
      '#ffc44a',
    );
    // the inside, dark, and the thick rim at the bottom
    h.add(gloss, lie(turned([[1.2, 14], [2.6, 7], [2.6, 0.02]], 30)), '#0a1f14');
    h.add(gloss, ring(2.72, 0.26, 40, 10), '#1c5432', [0, 0, 0.12]);
    h.into(this.body);
    const tex = label();
    const paper = new THREE.Mesh(
      new THREE.CylinderGeometry(3.09, 3.09, 4.6, 40, 1, true, -1.05, 2.1),
      new THREE.MeshStandardMaterial({ map: tex, roughness: 0.62, side: THREE.DoubleSide }),
    );
    // it reads from behind and above, the way one comes
    paper.rotation.set(Math.PI / 2, 0, 0);
    const holder = new THREE.Group();
    holder.add(paper);
    holder.rotation.z = Math.PI;
    holder.position.z = 4;
    this.body.add(holder);
    // ── the light one drives into ──
    this.portal = new THREE.Mesh(
      new THREE.CircleGeometry(2.62, 40).rotateY(Math.PI),
      new THREE.ShaderMaterial({
        uniforms: { uTime: { value: 0 }, uLoad: { value: 0 } },
        vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vP; uniform float uTime, uLoad;
          void main() {
            float r = length(vP); float a = atan(vP.y, vP.x);
            float w = sin(a * 5.0 + log(r + 0.05) * 7.0 + uTime * 6.0);
            vec3 c = mix(vec3(1.0, 0.5, 0.08), vec3(1.0, 0.86, 0.42), smoothstep(-0.2, 0.7, w));
            c = mix(c, vec3(1.0, 0.97, 0.85), (1.0 - smoothstep(0.0, 0.55, r)));
            // bubbles that rise in it
            vec2 q = vP * 4.0 + vec2(0.0, -uTime * 1.6); vec2 f = fract(q) - 0.5; float h = fract(sin(dot(floor(q), vec2(12.99, 78.23))) * 43758.5);
            c += (1.0 - smoothstep(0.0, 0.05, abs(length(f - (h - 0.5) * 0.4) - 0.16 * h))) * 0.5;
            gl_FragColor = vec4(c * (1.15 + 0.35 * sin(uTime * 9.0) * uLoad + uLoad * 0.8) * mix(1.0, 0.5, smoothstep(0.75, 1.0, r)), 1.0);
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.portal.position.z = 0.75;
    this.portal.userData.noShadow = true;
    const halo = glow('#ffb84a', 11, 0.5);
    halo.position.z = -0.6;
    halo.userData.noShadow = true;
    this.body.add(this.portal, halo);
    // ── the cork, in its wire ──
    this.cork = new THREE.Group();
    h.add(mats.get('matte', 1, PLAIN), turned([[0, 0], [0.98, 0], [1.0, 1.1], [1.5, 1.5], [1.62, 2.3], [1.3, 2.9], [0, 3.05]], 22).rotateX(Math.PI / 2), '#d9ae74', [0, 0, 15.3]);
    h.add(mats.get('gold', 1, PLAIN), cyl(1.05, 1.05, 0.12, 20).rotateX(Math.PI / 2), '#ffc44a', [0, 0, 18.36]);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * TAU + 0.4;
      const [c, q] = [Math.cos(a), Math.sin(a)];
      h.add(mats.get('gold', 1, PLAIN), taper([[c * 1.42, q * 1.42, 15.6], [c * 1.66, q * 1.66, 17.2], [c * 1.45, q * 1.45, 18.1], [c * 0.6, q * 0.6, 18.45]], [0.06, 0.06], 5, 8), '#ffd98a');
    }
    h.into(this.cork);
    this.body.add(this.cork);
    // ── what it lies on: two wedges of the wood its crate was made of ──
    for (const [z, y, w] of [[2.4, 0.7, 5.2], [8, 2.6, 4.2]]) {
      h.add(timber(site), box(w, y * 2 + 1.2, 0.8, 0.12, 1), '#a9743f', [0, y - 0.55, z]);
      h.add(timber(site), box(w + 0.9, 0.5, 1.2, 0.12, 1), '#8a5c30', [0, -0.05, z]);
    }
    h.into(this.root);
    // ── the sign over the opening ──
    this.sign = new THREE.Group();
    const l = new Letters(text, 6.4, 1.5, { color: '#fff3c4', edge: '#8f1626', light: 1 });
    this.sign.add(l.mesh);
    const arrow = new THREE.Mesh(
      plate((q) => {
        q.moveTo(-0.45, 0.9);
        q.lineTo(0.45, 0.9);
        q.lineTo(0.45, 0);
        q.lineTo(1.05, 0);
        q.lineTo(0, -1.15);
        q.lineTo(-1.05, 0);
        q.lineTo(-0.45, 0);
      }, 0.3, 0.1),
      new THREE.MeshStandardMaterial({ color: '#ffb21a', emissive: '#ff8a00', emissiveIntensity: 0.9, roughness: 0.4 }),
    );
    arrow.position.y = -1.75;
    this.sign.add(arrow);
    this.sign.position.set(0, 9.2, -0.6);
    this.root.add(this.sign);
    // ── arrows on the road that lead to it ──
    this.carpet = new THREE.Mesh(
      carpet,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -3,
        polygonOffsetUnits: -3,
        uniforms: { uTime: { value: 0 }, uOn: { value: 0 } },
        vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vP; uniform float uTime, uOn;
          void main() {
            float x = abs(vP.x - 0.5) * 2.0; float y = vP.y * 9.0 + x * 0.7 - uTime * 3.2; float f = fract(y); float w = fwidth(y);
            float a = smoothstep(0.3 - w, 0.3 + w, f) * (1.0 - smoothstep(0.82 - w, 0.82 + w, f)) * (1.0 - smoothstep(0.92, 1.0, x));
            gl_FragColor = vec4(mix(vec3(1.0, 0.45, 0.03), vec3(1.0, 0.85, 0.3), vP.y) * 1.5, a * uOn * smoothstep(0.0, 0.2, vP.y));
            #include <colorspace_fragment>
          }`,
      }),
    );
    this.carpet.visible = false;
    this.carpet.renderOrder = 1;
    this.carpet.userData.noShadow = true;
    site.root.add(this.root, this.carpet);
  }

  /** It falls out of the sky. `onLand` is called when it hits the ground. */
  drop(onLand: () => void): void {
    this.root.visible = true;
    this.fall = 0;
    this.landed = onLand;
  }
  private landed: (() => void) | null = null;

  get open(): boolean {
    return this.root.visible && this.fall < 0;
  }

  /** Somebody leaves by the neck. */
  pop(): void {
    this.kick = 1;
    this.cork.visible = false;
  }

  update(dt: number, load: number): void {
    this.t += dt;
    if (!this.root.visible) return;
    if (this.fall >= 0) {
      this.fall += dt;
      const k = Math.min(1, this.fall / 1.15);
      this.root.position.copy(this.home).setY(this.home.y + 95 * (1 - k * k));
      this.root.rotation.x = (1 - k) * 1.2;
      if (k >= 1) {
        this.fall = -1;
        this.hop = 1;
        this.root.rotation.x = 0;
        this.carpet.visible = true;
        this.landed?.();
        this.landed = null;
      }
    }
    this.hop = Math.max(0, this.hop - dt * 1.5);
    this.kick = Math.max(0, this.kick - dt * 2.2);
    if (this.fall < 0) this.root.position.y = this.home.y + Math.abs(Math.sin((1 - this.hop) * Math.PI * 2.5)) * this.hop * this.hop * 1.6;
    // it swells and shivers before it goes off, and jumps back when it has
    const w = Math.max(load, this.shiver);
    const swell = w * 0.1 + Math.sin(this.t * 34) * 0.02 * w;
    this.body.scale.set(1 + swell - this.kick * 0.12 + this.hop * 0.16 * Math.sin(this.hop * 20), 1 + swell - this.kick * 0.12, 1 - swell * 0.6 + this.kick * 0.2);
    this.body.position.set(Math.sin(this.t * 71) * 0.09 * w, 2.35 + Math.sin(this.t * 59) * 0.07 * w, -this.kick * 1.4);
    this.portal.material.uniforms.uTime.value = this.t;
    this.portal.material.uniforms.uLoad.value = w;
    this.sign.position.y = 9.2 + Math.sin(this.t * 4.4) * 0.35;
    this.sign.rotation.z = Math.sin(this.t * 2.1) * 0.05;
    this.carpet.material.uniforms.uTime.value = this.t;
    this.carpet.material.uniforms.uOn.value = clamp(this.carpet.material.uniforms.uOn.value + dt * 2, 0, 1);
  }
}
