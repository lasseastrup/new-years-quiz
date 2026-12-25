import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cone, cyl, plate, ring, star, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import { canvasTex, type Rng } from '../kit.ts';
import { curl, FEST, hands, inside, made, mirrors, partyHat, year, type Place } from './fest.ts';
import { flame } from './fire.ts';
import { box, dye, flock, Loom, own, Palms, soften, windy } from './hav-green.ts';
import { stuff, thin, type Surf } from './hav-sea.ts';
import { boulder, box as rounded, Build, type Ctx, type Mats } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Everything that lies about on the beach. A prop is a function that builds
//  itself into the shared `Build` at the place where the bag stands just now,
//  so a whole beach of small things is one mesh per material.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (c: string) => dye(c).clone();
const clamp = (v: number, a = 0, b = 1) => Math.min(b, Math.max(a, v));
const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const TAU = Math.PI * 2;

export const FESTIVE = ['#ff3b4e', '#ffc629', '#2fd48a', '#35a7ff', '#ff6fb5', '#ff8a1f'];

// ───────────────────────────── signs ─────────────────────────────

/** Where each sign is in the one picture they share: x, y, width, height. */
export const SIGNS = {
  bar: [0, 0, 1024, 256],
  menu: [0, 264, 376, 504],
  hugs: [384, 264, 376, 248],
  gulls: [384, 520, 376, 248],
  snow: [768, 264, 256, 72],
  near: [768, 344, 256, 72],
  soon: [768, 424, 256, 72],
  home: [768, 504, 256, 72],
  boat: [768, 584, 256, 64],
  cold: [768, 656, 256, 80],
  clock: [768, 744, 200, 200],
  banner: [0, 780, 756, 148],
  dry: [0, 940, 376, 80],
  sale: [388, 940, 300, 80],
  busy: [700, 954, 300, 62],
} as const satisfies Record<string, readonly [number, number, number, number]>;
export type SignName = keyof typeof SIGNS;

function drawSigns(c: CanvasRenderingContext2D): void {
  const text = (s: string, x: number, y: number, px: number, color: string, o: { shade?: string; room?: number; weight?: number; align?: CanvasTextAlign; off?: number } = {}) => {
    let size = px;
    const font = () => (c.font = `${o.weight ?? 700} ${size}px ${FONT_FUN}`);
    font();
    const w = c.measureText(s).width;
    if (o.room && w > o.room) {
      size *= o.room / w;
      font();
    }
    c.textAlign = o.align ?? 'center';
    c.textBaseline = 'middle';
    if (o.shade) {
      c.fillStyle = o.shade;
      c.fillText(s, x + (o.off ?? size * 0.05), y + (o.off ?? size * 0.05));
    }
    c.fillStyle = color;
    c.fillText(s, x, y);
  };
  const boards = (name: SignName, color: string, n: number, dark = 0.12) => {
    const [x, y, w, h] = SIGNS[name];
    // a little over the edge, so nothing else shines through from far away
    c.fillStyle = color;
    c.fillRect(x - 3, y - 3, w + 6, h + 6);
    for (let i = 0; i < n; i++) {
      c.fillStyle = `rgba(${i % 2 ? '255,240,210' : '20,0,20'},${i % 2 ? 0.05 : 0.06})`;
      c.fillRect(x, y + (i * h) / n, w, h / n);
      if (i) {
        c.fillStyle = `rgba(10,0,20,${dark * 2.4})`;
        c.fillRect(x, y + (i * h) / n - 1.5, w, 3);
      }
    }
    // worn at the edges
    for (let i = 0; i < 46; i++) {
      const e = (i * 0.618) % 1;
      c.fillStyle = `rgba(255,226,180,${0.1 + ((i * 7) % 5) * 0.05})`;
      const long = 6 + ((i * 13) % 26);
      if (i % 2) c.fillRect(x + e * (w - long), y + (i % 4 === 1 ? 1 : h - 4), long, 2 + (i % 3));
      else c.fillRect(x + (i % 4 ? 1 : w - 4), y + e * (h - 12), 3, 5 + (i % 5) * 2);
    }
    return [x, y, w, h] as const;
  };
  /** A small octopus who waves. */
  const octopus = (x: number, y: number, r: number, color: string) => {
    c.strokeStyle = color;
    c.fillStyle = color;
    c.lineCap = 'round';
    c.lineWidth = r * 0.34;
    for (let i = 0; i < 6; i++) {
      const s = i < 3 ? -1 : 1;
      const k = i % 3;
      c.beginPath();
      c.moveTo(x + s * r * (0.2 + k * 0.24), y + r * 0.5);
      c.bezierCurveTo(x + s * r * (0.5 + k * 0.5), y + r * (1.5 - k * 0.2), x + s * r * (1.1 + k * 0.6), y + r * (1.6 - k * 0.5), x + s * r * (1.0 + k * 0.72), y + r * (0.95 - k * 0.72));
      c.stroke();
    }
    c.beginPath();
    c.ellipse(x, y - r * 0.12, r * 0.86, r, 0, 0, TAU);
    c.fill();
    for (const s of [-1, 1]) {
      c.fillStyle = '#fffaf0';
      c.beginPath();
      c.arc(x + s * r * 0.33, y - r * 0.02, r * 0.25, 0, TAU);
      c.fill();
      c.fillStyle = '#2a1030';
      c.beginPath();
      c.ellipse(x + s * r * 0.33, y, r * 0.17, r * 0.1, 0, 0, TAU);
      c.fill();
    }
    c.strokeStyle = '#7a1238';
    c.lineWidth = r * 0.07;
    c.beginPath();
    c.arc(x, y + r * 0.22, r * 0.3, 0.3, Math.PI - 0.3);
    c.stroke();
  };

  {
    const [x, y, w, h] = boards('bar', '#0d6470', 4);
    c.strokeStyle = '#ffcf5a';
    c.lineWidth = 7;
    c.strokeRect(x + 16, y + 16, w - 32, h - 32);
    text('BIRTHES BAR', x + w / 2, y + h * 0.43, 128, '#fff1d2', { shade: '#e8344e', off: 7, room: 640 });
    text('8 arme · 0 ventetid', x + w / 2, y + h * 0.8, 52, '#ffcf5a');
    octopus(x + 104, y + 106, 40, '#ff5f6a');
    octopus(x + w - 104, y + 106, 40, '#ff5f6a');
  }
  {
    const [x, y, w, h] = SIGNS.menu;
    c.fillStyle = '#2a2f35';
    c.fillRect(x - 3, y - 3, w + 6, h + 6);
    for (let i = 0; i < 30; i++) {
      c.fillStyle = `rgba(255,255,255,${0.012 + (i % 3) * 0.01})`;
      c.beginPath();
      c.ellipse(x + ((i * 97) % w), y + ((i * 61) % h), 60, 16, i, 0, TAU);
      c.fill();
    }
    const cx = x + w / 2;
    text('I AFTEN', cx, y + 44, 50, '#ffd76a');
    const rows: [string, string][] = [
      ['SANDwich', 'med ægte sand'],
      ['Kokosnød', 'sugerør er med i prisen'],
      ['Kransekage', 'næsten 18 ringe'],
      ['Snebold', 'smeltet, serveres i glas'],
      ['Rød pølse', 'UDSOLGT. Spørg mågen'],
    ];
    rows.forEach(([a, b], i) => {
      text(a, cx, y + 104 + i * 84, 42, '#f6efe2', { room: w - 40 });
      text(b, cx, y + 138 + i * 84, 24, i === 4 ? '#ff8f8f' : '#a9d6d4', { weight: 500, room: w - 36 });
    });
  }
  {
    const [x, y, w] = boards('hugs', '#f3dfb4', 4);
    text('BLÆKSPRUTTEN', x + w / 2, y + 54, 46, '#c42a45', { room: w - 40 });
    text('BIDER IKKE.', x + w / 2, y + 112, 46, '#c42a45', { room: w - 40 });
    text('HUN KRAMMER', x + w / 2, y + 190, 50, '#0d6470', { room: w - 40 });
  }
  {
    const [x, y, w, h] = boards('gulls', '#fff0d0', 4);
    text('FODR IKKE', x + w / 2, y + 62, 56, '#1f3f78', { room: w - 40 });
    text('MÅGERNE', x + w / 2, y + 126, 62, '#1f3f78', { room: w - 40 });
    text('De tager selv', x + w / 2, y + h - 48, 38, '#c42a45', { room: w - 40 });
  }
  const arrow = (name: SignName, color: string, big: string, small: string) => {
    const [x, y, w, h] = boards(name, color, 2);
    c.textAlign = 'left';
    text(big, x + 14, y + h / 2 + 2, 42, '#fff6e2', { align: 'left', room: w * 0.52 });
    text(small, x + w - 12, y + h / 2 + 3, 27, '#fff6e2', { align: 'right', weight: 500, room: w * 0.37 });
  };
  arrow('snow', '#2a6fc0', 'SNE', '7.214 km');
  arrow('near', '#d8344c', 'BAR', '9 skridt');
  arrow('soon', '#e2931a', 'NYTÅR', 'om hjørnet');
  arrow('home', '#1f8f62', 'HJEM', 'nej tak');
  {
    const [x, y, w, h] = boards('boat', '#fff3dc', 1);
    text('SYNKEFRI', x + w / 2, y + h / 2 + 3, 50, '#1b3f73', { room: w - 24 });
  }
  {
    const [x, y, w, h] = SIGNS.cold;
    c.fillStyle = '#fdf6ea';
    c.fillRect(x - 3, y - 3, w + 6, h + 6);
    text('KOLDT!', x + w / 2, y + h / 2 + 3, 62, '#1d7fd0', { shade: '#bfe6ff', off: 3, room: w - 24 });
  }
  {
    const [x, y, w] = SIGNS.clock;
    const r = w / 2;
    c.fillStyle = '#fff6e4';
    c.fillRect(x - 3, y - 3, w + 6, w + 6);
    c.save();
    c.translate(x + r, y + r);
    c.strokeStyle = '#3a2a3a';
    for (let i = 0; i < 12; i++) {
      c.lineWidth = i % 3 ? 4 : 9;
      c.beginPath();
      c.moveTo(0, -r * 0.86);
      c.lineTo(0, -r * 0.7);
      c.stroke();
      c.rotate(TAU / 12);
    }
    c.restore();
  }
  {
    // the banner behind the aeroplane
    const [x, y, w, h] = SIGNS.banner;
    c.fillStyle = '#d8243a';
    c.fillRect(x - 3, y - 3, w + 6, h + 6);
    c.fillStyle = '#fff3dc';
    c.fillRect(x, y + 15, w, h - 30);
    text('GODT NYTÅR!', x + w / 2, y + h / 2 + 5, 104, '#d8243a', { room: w - 190, shade: '#ffc95a', off: 5 });
    for (const s of [0, 1]) {
      c.fillStyle = '#ffb92a';
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const [a, r] = [(i / 10) * TAU, i % 2 ? 15 : 35];
        c.lineTo(x + (s ? w - 54 : 54) + Math.sin(a) * r, y + h / 2 - Math.cos(a) * r);
      }
      c.fill();
    }
  }
  {
    const [x, y, w, h] = boards('dry', '#fff0d0', 1);
    text('SMELTER IKKE', x + w / 2, y + h / 2 + 3, 50, '#1f3f78', { room: w - 28 });
  }
  {
    const [x, y, w, h] = boards('sale', '#fff6ea', 1);
    text('TIL SALG', x + w / 2, y + h * 0.36, 48, '#d8243a', { room: w - 28 });
    text('havudsigt, til højvande', x + w / 2, y + h * 0.78, 24, '#1f3f78', { weight: 500, room: w - 20 });
  }
  {
    const [x, y, w, h] = boards('busy', '#d8243a', 1);
    text('OPTAGET', x + w / 2, y + h / 2 + 3, 48, '#fff6ea', { room: w - 24 });
  }
}

let signTex: THREE.CanvasTexture | null = null;

// ───────────────────────────── the bag ─────────────────────────────

const m4 = new THREE.Matrix4();
const v3 = V();

/** What fest.ts builds, made of what everything else on the beach is made of, and standing where the bag stands. */
export const party = (bag: Bag): Place => {
  const { m } = bag;
  const of = { matte: m.matte, gloss: m.gloss, cloth: m.cloth, gold: m.gold, metal: m.gold, wood: m.varnish, cake: m.matte, glow: m.glow };
  return made(bag.ctx.mats, (f) => of[f], (mat, geo, paint, pos, rot, scale) => void bag.b.add(mat, geo, typeof paint === 'function' ? bag.own(paint) : paint, pos, rot, scale));
};

/** What the props of one world are built with. */
export class Bag {
  b = new Build();
  readonly palms: Palms;
  readonly rng: Rng;
  private readonly lamps: number[] = [];
  private flags: THREE.Matrix4[] = [];
  readonly m;

  constructor(
    readonly ctx: Ctx,
    /** The way to the sun. */
    readonly sun: THREE.Vector3,
    readonly surf: Surf,
  ) {
    const { mats } = ctx;
    this.rng = ctx.rng;
    this.palms = new Palms(mats, sun, ctx.rng, ctx.stage ? 30 : 15);
    signTex ??= canvasTex(1024, 1024, drawSigns);
    this.m = {
      ...stuff(mats),
      sand: mats.get('sand', 0.8, { bump: 0.2, tint: 0.5 }),
      paper: thin(mats, sun, '#ffa24a', 1.05, {}, { roughness: 0.75 }),
      sign: mats.dress(new THREE.MeshStandardMaterial({ map: signTex, vertexColors: true, roughness: 0.72 }), { grain: 'wood', size: 1.5, tint: 0.16, bump: 0.05, rimK: 0.05 }),
    };
  }

  /** For a game that wants a few of these things on its court: build into `bag.b`, then `bag.b.into(...)`. */
  static spare(mats: Mats, sun: THREE.Vector3, rng: Rng): Bag {
    return new Bag({ mats, rng, stage: true, heightAt: () => 0 } as unknown as Ctx, sun, null as unknown as Surf);
  }

  /** Stand on the ground at a place, turned and scaled, while `fn` builds. */
  put(x: number, z: number, rot: number, scale: number, fn: (bag: Bag) => void, y?: number, tilt: [number, number] = [0, 0]): void {
    this.b.at([x, y ?? this.ctx.heightAt(x, z), z], [tilt[0], rot, tilt[1]], scale);
    fn(this);
    this.b.at();
  }

  /** Build something relative to where we stand now. */
  in(pos: V3, rot: V3, scale: V3 | number, fn: () => void): void {
    const { base } = this.b;
    const old = base.clone();
    const s: V3 = typeof scale === 'number' ? [scale, scale, scale] : scale;
    base.multiply(m4.compose(V(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), V(...s)));
    fn();
    base.copy(old);
  }

  /** The same bag, building into something that moves on its own (lamps and flags stay with the big one). */
  within(b: Build): Bag {
    const o = Object.create(this) as Bag;
    o.b = b;
    return o;
  }

  /** Paint that sees the thing's own space, wherever it stands. */
  own(fn: (x: number, y: number, z: number, out: THREE.Color) => void): Paint {
    const inv = this.b.base.clone().invert();
    const p = V();
    return (x, y, z, out) => {
      p.set(x, y, z).applyMatrix4(inv);
      fn(p.x, p.y, p.z, out);
    };
  }

  /** Paint from one colour (at height y0 in the thing's own space) to another. */
  fade(lo: string, hi: string, y0: number, y1: number): Paint {
    const [a, b] = [C(lo), C(hi)];
    return this.own((_x, y, _z, out) => void out.copy(a).lerp(b, smooth(y, y0, y1)));
  }

  /** How high the ground is at a point, seen from where we stand. */
  floor(x: number, z: number): number {
    const { base } = this.b;
    v3.set(x, 0, z).applyMatrix4(base);
    const s = base.getMaxScaleOnAxis();
    return (this.ctx.heightAt(v3.x, v3.z) - v3.y) / s;
  }

  /** Something along +y, 1 unit long, put between two points. */
  between(mat: THREE.Material, geo: THREE.BufferGeometry, paint: Paint, a: V3, z: V3): void {
    const from = V(...a);
    const to = V(...z).sub(from);
    const len = to.length();
    const e = new THREE.Euler().setFromQuaternion(new THREE.Quaternion().setFromUnitVectors(V(0, 1, 0), to.divideScalar(len)));
    this.b.add(mat, geo, paint, a, [e.x, e.y, e.z], [1, len, 1]);
  }

  /** A round pole from one point to another. */
  pole(mat: THREE.Material, r: number, paint: Paint, a: V3, z: V3, sides = 9, r1 = r): void {
    this.between(mat, cyl(r, r1, 1, sides).translate(0, 0.5, 0), paint, a, z);
  }

  /** Bamboo: thicker at every joint. */
  bamboo(r: number, a: V3, z: V3, tone = 0, round = 9): void {
    // (from a kart nobody can count the corners)
    const fine = this.ctx.stage;
    const sides = fine ? round : Math.min(round, 6);
    const len = V(...a).distanceTo(V(...z));
    const n = Math.max(2, Math.round(len / (r * 7)));
    const pts: [number, number][] = [[0, 0]];
    for (let i = 0; i < n; i++) {
      const [y0, y1] = [i / n, (i + 1) / n];
      const d = 0.03 / n;
      if (fine) pts.push([r * 1.13, y0 + d * 0.5], [r * 0.96, y0 + d * 5], [r * 0.94, (y0 + y1) / 2], [r * 0.97, y1 - d * 5], [r * 1.13, y1 - d * 0.5]);
      else pts.push([r * 1.12, y0 + d * 0.5], [r * 0.95, y0 + d * 5], [r * 0.95, y1 - d * 5]);
    }
    pts.push([0, 1]);
    const [lo, hi] = [C('#b98a3c').offsetHSL(tone * 0.02, 0, tone * 0.06), C('#e2c069').offsetHSL(tone * 0.02, 0, tone * 0.06)];
    const joint = C('#7d5a2a');
    const from = V(...a);
    const dir = V(...z).sub(from).divideScalar(len);
    this.between(
      this.m.varnish,
      turned(pts, sides),
      this.own((x, y, zz, out) => {
        const k = clamp(V(x, y, zz).sub(from).dot(dir) / len) * n;
        const f = Math.abs(k - Math.round(k));
        out.copy(lo).lerp(hi, 0.5 + 0.5 * Math.sin(Math.floor(k) * 2.3 + tone * 9)).lerp(joint, smooth(0.07 - f, 0, 0.06) * 0.8);
      }),
      a,
      z,
    );
  }

  /** The picture of a sign, `w` × `h`, facing +z. */
  face(name: SignName, w: number, h: number, pos: V3 = [0, 0, 0], rot: V3 = [0, 0, 0], tint: string = '#ffffff'): void {
    const [x, y, sw, sh] = SIGNS[name];
    const g = new THREE.PlaneGeometry(w, h);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * sw) / 1024, 1 - (y + (1 - uv.getY(i)) * sh) / 1024);
    this.b.add(this.m.sign, g, tint, pos, rot);
  }

  /** A little lamp: a bulb, and a glow that twinkles. */
  lamp(x: number, y: number, z: number, color: string, size = 0.13): void {
    const { base } = this.b;
    this.b.add(this.m.glow, ball(size, 7, 5), C(color).multiplyScalar(1.15), [x, y, z], [0, 0, 0], [1, 1.25, 1]);
    v3.set(x, y, z).applyMatrix4(base);
    const c = C(color);
    this.lamps.push(v3.x, v3.y, v3.z, c.r, c.g, c.b, size * base.getMaxScaleOnAxis(), this.rng.next());
  }

  /** A string of coloured lamps that hangs between two points. */
  string(a: V3, z: V3, sag: number, n: number, colors: readonly string[] = FESTIVE, size = 0.13): void {
    const pts: V3[] = [];
    for (let i = 0; i <= 10; i++) {
      const t = i / 10;
      pts.push([mix(a[0], z[0], t), mix(a[1], z[1], t) - sag * 4 * t * (1 - t), mix(a[2], z[2], t)]);
    }
    this.b.add(this.m.matte, taper(pts, [0.022, 0.022], 4, 16), '#3a2c34');
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      this.lamp(mix(a[0], z[0], t), mix(a[1], z[1], t) - sag * 4 * t * (1 - t) - size * 1.2, mix(a[2], z[2], t), colors[i % colors.length], size);
    }
  }

  /** A Danish flag on a stick, waving. `w` = its width; the foot of the stick is at (x, y, z). */
  flag(x: number, y: number, z: number, high: number, w: number, turn = 0): void {
    this.pole(this.m.varnish, w * 0.05, '#f4e6cf', [x, y, z], [x, y + high, z], 7);
    this.b.add(this.m.gold, ball(w * 0.08, 10, 7), '#ffc23a', [x, y + high, z]);
    const m = this.b.base.clone().multiply(m4.compose(V(x, y + high - w * 0.4, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, turn, 0)), V(w, w, w)));
    this.flags.push(m);
  }

  /** Put everything into the world. */
  finish(): void {
    const { ctx } = this;
    this.palms.finish(ctx);
    for (const m of this.b.into(ctx.root)) {
      if (m.material === this.m.glow) m.userData.noShadow = true;
      // (what a sign says lies on a board that already throws a shadow)
      if (m.material === this.m.sign) m.userData.noCast = true;
    }
    this.finishFlags();
    this.finishLamps();
  }

  private finishFlags(): void {
    if (!this.flags.length) return;
    const g = new Loom();
    const [red, white] = [C('#d4182c'), C('#fff6ea')];
    g.sheet(18, 14, (u, v, o) => void o.set(u, (v - 0.5) * 0.757, 0), (u, v, o) => void o.copy((u > 0.315 && u < 0.445) || (v > 0.41 && v < 0.59) ? white : red), true);
    this.ctx.add(flock(g.done(), windy(this.ctx.mats, this.sun, 'flag', '#ff9a4a', 0.9, 0.8), this.flags));
  }

  private finishLamps(): void {
    const n = this.lamps.length / 8;
    if (!n) return;
    const data = new THREE.InstancedInterleavedBuffer(new Float32Array(this.lamps), 8);
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0], 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    g.setAttribute('at', new THREE.InterleavedBufferAttribute(data, 3, 0));
    g.setAttribute('tone', new THREE.InterleavedBufferAttribute(data, 3, 3));
    g.setAttribute('how', new THREE.InterleavedBufferAttribute(data, 2, 6));
    g.instanceCount = n;
    const mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: { uNow: NOW },
        vertexShader: /* glsl */ `
          attribute vec3 at; attribute vec3 tone; attribute vec2 how; uniform float uNow; varying vec2 vP; varying vec3 vC;
          void main() {
            float tw = 0.72 + 0.28 * sin(uNow * (1.6 + how.y * 1.8) + how.y * 40.0);
            vP = position.xy; vC = tone * tw;
            vec4 p = viewMatrix * vec4(at, 1.0);
            p.xy += position.xy * how.x * 6.0;
            // in front of its own bulb
            p.z += how.x * 1.6;
            gl_Position = projectionMatrix * p;
          }`,
        fragmentShader: /* glsl */ `
          varying vec2 vP; varying vec3 vC;
          void main() {
            float d = length(vP);
            float a = pow(max(0.0, 1.0 - d), 2.6) * 0.75 + (1.0 - smoothstep(0.0, 0.2, d)) * 0.7;
            gl_FragColor = vec4(vC * a, 1.0);
          }`,
      }),
    );
    mesh.frustumCulled = false;
    mesh.renderOrder = 5;
    mesh.userData.noShadow = true;
    this.ctx.add(mesh);
  }
}

/** The time, for the lamps. */
export const NOW = { value: 0 };

// ───────────────────────────── on the sand ─────────────────────────────

/** A torch on a bamboo pole. */
export function torch(bag: Bag, high = 3): void {
  const { m, b, ctx } = bag;
  bag.bamboo(0.1, [0, -0.4, 0], [0, high - 0.35, 0], 0.4);
  // a basket of split bamboo around a pot of oil
  b.add(m.gold, turned([[0, 0], [0.16, 0.02], [0.2, 0.2], [0.17, 0.34], [0, 0.34]], 12), '#5a4636', [0, high - 0.3, 0]);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * TAU;
    const [c, s] = [Math.cos(a), Math.sin(a)];
    b.add(m.varnish, taper([[c * 0.09, high - 0.6, s * 0.09], [c * 0.22, high - 0.3, s * 0.22], [c * 0.3, high + 0.1, s * 0.3]], [0.03, 0.036], 5, 4), i % 2 ? '#d9b25e' : '#b98a3c');
  }
  for (const [y, r] of [[-0.42, 0.2], [-0.12, 0.27]] as const) b.add(m.cloth, ring(r, 0.03, 16, 6), '#c0392f', [0, high + y, 0], [Math.PI / 2, 0, 0]);
  const f = flame(1.25, 1.75, { hot: '#ffd889', cool: '#ff4a0a', power: 2.3 });
  f.position.set(0, high + 0.02, 0).applyMatrix4(b.base);
  f.scale.setScalar(b.base.getMaxScaleOnAxis());
  ctx.add(f);
}

/** A parasol: striped cloth between eight ribs, with a frill along the edge. */
export function parasol(bag: Bag, colors: [string, string], R = 2.7, high = 4.1): void {
  const { m, b } = bag;
  const [c0, c1] = colors.map(C);
  bag.pole(m.varnish, 0.075, '#f1e2c6', [0, -0.5, 0], [0, high + 0.15, 0], 10);
  b.add(m.gloss, ball(0.13, 12, 9), colors[0], [0, high + 0.22, 0]);
  const loom = new Loom();
  const at = (a: number, r: number): [number, number] => {
    // between the ribs the cloth hangs a little
    const s = 0.5 - 0.5 * Math.cos(a * 8);
    return [r * R * (1 - s * 0.05 * r), high - 0.02 - R * (0.3 * r * r + 0.16 * r) - s * 0.09 * r * R];
  };
  for (let g = 0; g < 8; g++) {
    const c = g % 2 ? c1 : c0;
    const place = (u: number, v: number, o: THREE.Vector3) => {
      const a = ((g + u) / 8) * TAU;
      const [r, y] = at(a, v);
      o.set(Math.cos(a) * r, y, Math.sin(a) * r);
    };
    loom.sheet(5, 6, place, (_u, _v, o) => void o.copy(c), false, true);
    loom.sheet(5, 1, (u, v, o) => {
      place(u, 1, o);
      o.y -= v * (0.2 + 0.2 * Math.sin(u * Math.PI));
    }, (_u, v, o) => void o.copy(v > 0.5 ? c : c).multiplyScalar(1 - v * 0.1), false, true);
  }
  own(b, m.paper, loom.done());
  for (let g = 0; g < 8; g++) {
    const a = (g / 8) * TAU;
    const [r, y] = at(a, 0.97);
    b.add(m.varnish, taper([[0, high - 0.12, 0], [Math.cos(a) * r * 0.5, high - 0.14 - R * 0.17, Math.sin(a) * r * 0.5], [Math.cos(a) * r, y - 0.05, Math.sin(a) * r]], [0.028, 0.02], 4, 5), '#e8d2a8');
  }
}

/** A striped towel that follows the ground. */
export function towel(bag: Bag, colors: string[], w = 1.7, d = 3.2, kind: 'stripes' | 'flag' | 'dots' = 'stripes'): void {
  const { b, m } = bag;
  const cols = colors.map(C);
  const loom = new Loom();
  const [nu, nv] = [18, 34];
  const fold = (x: number, z: number) => 0.045 + Math.max(0, Math.sin(x * 2.1 + z * 1.4 + 0.6)) * 0.05 * smooth(Math.abs(z), 0.2, d / 2) + smooth(x, w * 0.3, w * 0.5) * 0.06 * Math.max(0, Math.sin(z * 2.2));
  const at = (u: number, v: number, o: THREE.Vector3) => {
    const [x, z] = [(u - 0.5) * w, (0.5 - v) * d];
    o.set(x, bag.floor(x, z) + fold(x, z), z);
  };
  loom.sheet(nu, nv, at, (u, v, o) => {
    if (kind === 'flag') o.copy(Math.abs(u - 0.5) < 0.09 || Math.abs(v - 0.64) < 0.055 ? cols[1] : cols[0]);
    else if (kind === 'dots') o.copy(Math.hypot(((u * 4) % 1) - 0.5, (((v * 7.5 + (Math.floor(u * 4) % 2) * 0.5) % 1) - 0.5) * 1.0) < 0.3 ? cols[1] : cols[0]);
    else {
      const k = Math.floor(v * 17);
      o.copy(cols[[0, 1, 0, 0, 2, 0, 1, 1, 0, 0, 1, 1, 0, 2, 0, 0, 1][k] % cols.length]);
    }
  }, true);
  own(b, m.cloth, loom.done());
  // fringes
  const f = new Loom();
  for (const s of [0, 1]) {
    for (let i = 0; i < 22; i++) {
      const [p, q] = [V(), V()];
      at((i + 0.5) / 22, s, p);
      q.copy(p).add(V(Math.sin(i * 2.3) * 0.03, 0, (s ? -1 : 1) * 0.17));
      q.y = bag.floor(q.x, q.z) + 0.03;
      f.ribbon(s ? [q, p] : [p, q], [0.022, 0.022], V(s ? 1 : -1, 0, 0).negate(), [cols[1 % cols.length]]);
    }
  }
  own(b, m.paper, f.done());
}

/** A shiny evening shoe, about 0.9 long, with a striped sock still in it. */
export function shoe(bag: Bag, x: number, z: number, rot: number, lie = 0): void {
  const { b, m } = bag;
  bag.in([x, bag.floor(x, z) + (lie ? 0.2 : 0), z], [0, rot, lie], 1.15, () => {
    b.add(m.matte, box(0.3, 0.06, 0.78, 0.03), '#4a3a34', [0, 0.03, 0.12]);
    b.add(m.gloss, ball(0.19, 12, 7), '#171826', [0, 0.13, 0.29], [0, 0, 0], [0.88, 0.62, 1.25]);
    b.add(m.gloss, ball(0.18, 12, 7), '#171826', [0, 0.17, -0.06], [0, 0, 0], [0.86, 0.95, 1.2]);
    for (const s of [-1, 1]) b.add(m.gloss, ball(0.045, 8, 6), '#2c2e44', [s * 0.05, 0.26, 0.2], [0, 0, 0], [1.3, 0.8, 0.8]);
    b.add(m.cloth, taper([[0, 0.2, -0.08], [0, 0.46, -0.1], [0.03, 0.62, -0.04], [0.12, 0.66, 0.1], [0.17, 0.5, 0.2]], [0.115, 0.115, 0.115, 0.11, 0.1], 10, 12), bag.own((_x, y, z, o) => void o.copy(dye(Math.sin((y - z) * 42) > 0 ? FEST.pink : '#ffd76a'))));
  });
}

/** Somebody's deck chair, with a party jacket over the back, a hat on the corner, and shoes in the sand: somebody has gone for a swim. It looks towards +z. */
export function partyChair(bag: Bag): void {
  const { b, m } = bag;
  const W = 0.72;
  const wood = '#d9a866';
  // two frames that cross
  for (const s of [-1, 1]) {
    bag.pole(m.varnish, 0.055, wood, [s * W, 0, 1.25], [s * W, 2.45, -1.35], 8);
    bag.pole(m.varnish, 0.055, wood, [s * (W - 0.13), 0, -1.25], [s * (W - 0.13), 1.1, 0.95], 8);
    bag.pole(m.varnish, 0.045, wood, [s * (W - 0.02), 1.42, -0.5], [s * (W - 0.02), 1.3, 0.55], 7);
  }
  for (const [y, z, w] of [[2.45, -1.35, W], [0.06, 1.2, W], [1.1, 0.95, W - 0.13], [0.06, -1.2, W - 0.13]] as const) bag.pole(m.varnish, 0.055, wood, [-w - 0.05, y, z], [w + 0.05, y, z], 8);
  const cloth = new Loom();
  const stripes = ['#1c9aa0', '#fff2dc', '#1c9aa0', '#ffc13b', '#1c9aa0', '#fff2dc', '#1c9aa0'].map(C);
  const sling = new THREE.CatmullRomCurve3([V(0, 2.45, -1.35), V(0, 1.65, -0.95), V(0, 0.92, -0.35), V(0, 0.82, 0.3), V(0, 1.12, 0.96)]);
  const hang = (u: number, v: number, o: THREE.Vector3) => {
    sling.getPoint(v, o);
    o.x = (u - 0.5) * 2 * (W - 0.1);
    o.y -= Math.sin(u * Math.PI) * 0.07 * Math.sin(v * Math.PI);
  };
  cloth.sheet(14, 16, hang, (u, _v, o) => void o.copy(stripes[Math.floor(u * 6.999)]), true, true);
  own(b, m.paper, cloth.done());

  // the jacket: over the top bar, most of it down the back
  const coat = new Loom();
  const blue = C('#3350b4');
  const deep = C('#1b2a72');
  const drape = (u: number, v: number, o: THREE.Vector3) => {
    const x = (u - 0.5) * 2;
    const folds = Math.sin(x * 7 + v * 2) * 0.045 * smooth(v, 0.28, 0.9);
    // v = 0: hem on the seat's side; 0.25: over the bar; 1: hem at the back
    if (v < 0.25) {
      const k = (0.25 - v) / 0.25;
      o.set(x * (0.62 + k * 0.05), 2.54 - k * 0.55, -1.3 + k * 0.36);
    } else {
      const k = (v - 0.25) / 0.75;
      const top = Math.min(1, k * 7);
      o.set(x * (0.62 + k * 0.24), 2.54 + 0.05 * Math.sin(top * Math.PI) - k * 1.72, -1.3 - 0.2 * Math.sin((top * Math.PI) / 2) - k * 0.18 - folds);
    }
  };
  coat.sheet(20, 24, drape, (u, v, o) => void o.copy(blue).lerp(deep, 0.5 + 0.5 * Math.sin((u - 0.5) * 14 + v * 2)));
  const seam = (from: [number, number], to: [number, number], r: number, n = 10) => {
    const pts: V3[] = [];
    const p = V();
    for (let i = 0; i <= n; i++) {
      drape(mix(from[0], to[0], i / n), mix(from[1], to[1], i / n), p);
      pts.push([p.x, p.y, p.z - (mix(from[1], to[1], i / n) > 0.25 ? 0.02 : -0.02)]);
    }
    b.add(m.gold, taper(pts, [r, r], 5, n), '#ffc23a');
  };
  own(b, bag.m.cloth, coat.done());
  own(b, bag.m.cloth, (() => {
    // its lining
    const l = new Loom();
    l.sheet(10, 12, (u, v, o) => {
      drape(u, v, o);
      o.z += v < 0.25 ? -0.02 : 0.02;
    }, (_u, _v, o) => void o.copy(dye('#c2408a')), false, true);
    return l.done();
  })());
  // gold braid along the hem, up the middle and round the collar
  seam([0, 1], [1, 1], 0.03, 14);
  seam([0, 0], [1, 0], 0.03);
  seam([0.3, 0.27], [0.7, 0.27], 0.05, 6);
  // the year on the back: that's how the band finds each other in the dark
  bag.in([0, 1.5, -1.76], [0.1, Math.PI, 0], 1, () => year(party(bag), 0.46, '#ffc23a'));
  // sleeves
  for (const s of [-1, 1]) {
    b.add(m.cloth, taper([[s * 0.52, 2.5, -1.46], [s * 0.86, 2.2, -1.56], [s * 0.98, 1.6, -1.6], [s * 0.94, 1.18, -1.58]], [0.15, 0.17, 0.16, 0.18], 12, 14), bag.fade('#1b2a72', '#3a58c4', 1.1, 2.4));
    // (the cuffs of a white shirt, with gold in them)
    b.add(m.cloth, ring(0.155, 0.05, 16, 7), '#fff4ea', [s * 0.94, 1.13, -1.58], [Math.PI / 2, 0, 0]);
    b.add(m.gold, ball(0.045, 8, 6), '#ffc23a', [s * 1.11, 1.15, -1.62]);
  }
  // a pink bow tie, a hat on the corner of the chair, and the shoes
  for (const s of [-1, 1]) b.add(m.cloth, cone(0.12, 0.24, 10), FEST.pink, [s * 0.12, 2.5, -1.06], [0, 0, s * (Math.PI / 2)], [1, 1, 0.55]);
  b.add(m.cloth, ball(0.06, 8, 6), '#b32c78', [0, 2.5, -1.05]);
  bag.in([W + 0.02, 2.5, -1.36], [-0.1, 0, -0.22], 1, () => partyHat(party(bag), 0.27, 0.66, 0));
  shoe(bag, 1.42, 0.3, 2.6);
  shoe(bag, 1.86, -0.1, 2.2, 1.45);
}

/** A mirror ball on a string that hangs from `at`. `r` = its radius. */
export function mirrorBall(bag: Bag, at: V3, r: number, drop: number): void {
  const { b, m } = bag;
  const y = at[1] - drop - r;
  b.add(m.matte, cyl(0.025, 0.025, drop, 5), '#3a2c34', [at[0], at[1] - drop / 2, at[2]]);
  b.add(m.gold, cyl(r * 0.2, r * 0.2, r * 0.16, 10), '#ffc23a', [at[0], y + r * 1.02, at[2]]);
  b.add(m.gloss, ball(r * 0.965, 18, 12), '#2a2340', [at[0], y, at[2]]);
  b.add(m.gold, mirrors(r, 9), '#f6f1ff', [at[0], y, at[2]]);
  // the sun finds a few of the mirrors
  for (let i = 0; i < 5; i++) {
    const a = i * 2.4;
    const h = 0.55 - i * 0.27;
    bag.lamp(at[0] + Math.sin(a) * r * Math.sqrt(1 - h * h), y + h * r, at[2] + Math.cos(a) * r * Math.sqrt(1 - h * h), '#ffe6b0', r * 0.09);
  }
}

/** Streamers that hang down round `at`: `n` of them, in a ring `r` wide. */
export function streamers(bag: Bag, at: V3, r: number, n: number, len: number): void {
  const p = party(bag);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.4;
    curl(inside(p, [at[0] + Math.sin(a) * r, at[1] - (i % 2) * 0.2, at[2] + Math.cos(a) * r]), len * (0.7 + ((i * 5) % 4) * 0.12), 0.12, 3 + (i % 2), [FEST.pink, '#ffc23a', '#fff3dc', '#35a7ff'][i % 4]);
  }
}

/** A bucket (upright), its spade stuck in the sand next to it. */
export function bucket(bag: Bag, color = '#ff4b3e', spade = '#ffc629'): void {
  const { b, m } = bag;
  b.add(m.gloss, turned([[0, 0.02], [0.3, 0], [0.34, 0.08], [0.45, 0.72], [0.5, 0.74], [0.49, 0.8], [0.42, 0.78], [0.31, 0.12], [0, 0.1]], 26), bag.own((_x, y, _z, o) => void o.copy(dye(y > 0.36 && y < 0.54 ? '#fff3dc' : color))));
  b.add(m.sand, ball(0.4, 16, 8), '#d2a066', [0, 0.6, 0], [0, 0, 0], [1, 0.5, 1]);
  b.add(m.gloss, taper([[-0.46, 0.74, 0], [-0.32, 1.02, 0.18], [0, 1.12, 0.26], [0.32, 1.02, 0.18], [0.46, 0.74, 0]], [0.025, 0.025], 6, 16), '#fff3dc');
  bag.in([0.95, bag.floor(0.95, 0.3), 0.3], [-0.22, 0.5, -0.24], 1, () => {
    b.add(m.gloss, cyl(0.045, 0.045, 0.9, 9), spade, [0, 0.62, 0]);
    b.add(m.gloss, ring(0.11, 0.035, 18, 8), spade, [0, 1.16, 0], [0, 0, 0], [1.25, 0.8, 1]);
    b.add(m.gloss, box(0.38, 0.5, 0.06, 0.05), spade, [0, 0.02, 0]);
  });
}

/** Water in a pool or a moat: flat, but it catches the light as if a breath of wind ran over it. */
export function puddle(r: number): THREE.BufferGeometry {
  const g = new THREE.RingGeometry(0.01, r, 44, 9).rotateX(-Math.PI / 2);
  const [p, n] = [g.attributes.position, g.attributes.normal];
  const v = V();
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    v.set(Math.sin(x * 3.1 + z * 1.7) * 0.07 + Math.sin(z * 4.3 - x * 2) * 0.05, 1, Math.cos(z * 2.7 - x * 1.9) * 0.07 + Math.sin(x * 3.9 + z) * 0.05).normalize();
    n.setXYZ(i, v.x, v.y, v.z);
  }
  return g;
}

/** A ball of six colours. */
export function beachBall(bag: Bag, r = 0.62): void {
  const { b, m } = bag;
  const cols = ['#ff3b4e', '#fff6ea', '#2aa8e0', '#fff6ea', '#ffc629', '#fff6ea'].map(C);
  const loom = new Loom();
  for (let g = 0; g < 6; g++) {
    loom.sheet(bag.ctx.stage ? 5 : 3, bag.ctx.stage ? 14 : 9, (u, v, o) => {
      const a = ((g + u) / 6) * TAU;
      const p = v * Math.PI;
      o.set(Math.sin(p) * Math.cos(a) * r, -Math.cos(p) * r, -Math.sin(p) * Math.sin(a) * r);
    }, (_u, v, o) => void o.copy(v < 0.08 || v > 0.92 ? cols[1] : cols[g]), true);
  }
  own(b, m.gloss, loom.done(), [0, r * 0.86, 0], [0.7, 0.3, 0.5]);
}

/** Half a coconut (or a whole one) with a straw, a slice of orange and a paper umbrella. */
export function drink(bag: Bag, color = '#ff5f8a'): void {
  const { b, m, rng } = bag;
  b.add(m.bark, ball(0.36, 16, 12), '#7a5232', [0, 0.32, 0], [0, 0, 0], [1, 0.95, 1]);
  b.add(m.matte, cyl(0.24, 0.24, 0.05, 18), '#fff8ec', [0, 0.62, 0]);
  b.add(m.gloss, cyl(0.2, 0.2, 0.02, 18), '#f7efe0', [0, 0.65, 0]);
  const a = rng.range(0, 6);
  b.add(m.gloss, taper([[0, 0.5, 0], [Math.cos(a) * 0.12, 1.02, Math.sin(a) * 0.12], [Math.cos(a) * 0.3, 1.14, Math.sin(a) * 0.3]], [0.03, 0.03], 7, 8), bag.own((_x, y, _z, o) => void o.copy(dye(Math.floor(y * 14) % 2 ? '#ff3b4e' : '#fff8ec'))));
  b.add(m.gloss, cyl(0.17, 0.17, 0.04, 18), '#ff9d1f', [Math.cos(a + 2) * 0.24, 0.72, Math.sin(a + 2) * 0.24], [Math.PI / 2, 0, a]);
  b.add(m.varnish, cyl(0.012, 0.012, 0.62, 5), '#e8cfa0', [Math.cos(a + 4) * 0.1, 0.84, Math.sin(a + 4) * 0.1], [0.2, 0, 0.2]);
  b.add(m.paper, new THREE.ConeGeometry(0.27, 0.13, 8, 1, true), color, [Math.cos(a + 4) * 0.1 - 0.06, 1.12, Math.sin(a + 4) * 0.1 + 0.06], [0.2, 0, 0.2]);
}

/** A cool box full of ice, with bottles sticking out. */
export function cooler(bag: Bag): void {
  const { b, m, rng } = bag;
  b.add(m.gloss, rounded(1.9, 0.95, 1.15, 0.12), '#2a93d5', [0, 0.52, 0]);
  b.add(m.gloss, rounded(1.98, 0.14, 1.23, 0.06), '#fdf6ea', [0, 1.0, 0]);
  bag.in([0, 1.08, -0.62], [-1.15, 0, 0], 1, () => b.add(m.gloss, rounded(1.98, 0.2, 1.2, 0.08), '#fdf6ea', [0, 0.1, 0.6]));
  bag.face('cold', 1.2, 0.375, [0, 0.52, 0.585]);
  for (let i = 0; i < 26; i++) b.add(m.gloss, box(0.2, 0.2, 0.2, 0.04), rng.pick(['#dff6ff', '#c4ecfb', '#f4fdff']), [rng.range(-0.8, 0.8), 1.05 + rng.range(-0.03, 0.08), rng.range(-0.44, 0.44)], [rng.range(0, 3), rng.range(0, 3), 0]);
  for (const [x, z, c, t] of [[-0.55, 0.1, '#1f7a46', 0.25], [-0.1, -0.18, '#c23a2a', -0.2], [0.4, 0.12, '#1f7a46', 0.12], [0.7, -0.15, '#e0a01c', -0.3]] as const) {
    b.add(m.gloss, turned([[0, 0], [0.13, 0], [0.14, 0.42], [0.06, 0.62], [0.055, 0.84], [0.075, 0.85], [0.07, 0.92], [0, 0.93]], 14), bag.own((_x, y, _z, o) => void o.copy(dye(y > 1.72 ? '#ffd24a' : c))), [x, 0.95, z], [t * 0.6, 0, t]);
  }
  for (const s of [-1, 1]) b.add(m.gloss, ring(0.2, 0.04, 14, 7), '#fdf6ea', [s * 0.98, 0.62, 0], [0, Math.PI / 2, 0], [1.3, 0.8, 1]);
}

/** The sole of a left foot of length 1: how far in and out it goes at each place from the heel to the ball. */
const SOLE: [number, number, number][] = [
  [-0.5, -0.05, 0.05], [-0.47, -0.11, 0.11], [-0.38, -0.15, 0.15], [-0.25, -0.12, 0.15], [-0.1, -0.05, 0.13],
  [0.04, -0.04, 0.14], [0.17, -0.13, 0.18], [0.28, -0.19, 0.2], [0.37, -0.18, 0.17], [0.43, -0.1, 0.08],
];
/** Somebody has walked here barefoot: from one place to another, `size` = the length of a foot. */
export function footprints(bag: Bag, way: [number, number][], size = 0.62): void {
  const { b, m, ctx } = bag;
  const line = new THREE.CatmullRomCurve3(way.map(([x, z]) => V(x, 0, z)));
  const n = Math.round(line.getLength() / (size * 1.75));
  const mark = new Loom();
  const up = V(0, 1, 0);
  const [shade, sand, light] = [dye('#a5774f'), dye('#cda276'), dye('#ffe3b8')];
  const k = new THREE.Color();
  // a dent: the edge towards the sun lies in shadow, the far edge catches the light (`out` = which way the edge faces)
  const at = (p: THREE.Vector3, out: number) => mark.corner(p, up, k.copy(sand).lerp(out < 0 ? shade : light, Math.min(1, Math.abs(out) * 1.2)));
  for (let i = 0; i < n; i++) {
    const p = line.getPointAt(i / (n - 1));
    const d = line.getTangentAt(i / (n - 1));
    const side = i % 2 ? 1 : -1;
    const a = Math.atan2(d.x, d.z) + side * 0.12;
    const [s, c] = [Math.sin(a), Math.cos(a)];
    // (`side` 1 = a left foot, on the left of the line, with its big toe towards the other)
    const [x, z] = [p.x + d.z * side * size * 0.3, p.z - d.x * side * size * 0.3];
    const spot = (u: number, v: number) => {
      const [px, pz] = [x + (c * u * side + s * v) * size, z + (-s * u * side + c * v) * size];
      return V(px, ctx.heightAt(px, pz) + 0.014, pz);
    };
    /** Which way (towards the sun or away from it) something in the foot's own directions points. */
    const faces = (u: number, v: number) => -s * u * side + c * v;
    const rows = SOLE.map(([v, l, r], j) => {
      const end = j === 0 ? -0.8 : j === SOLE.length - 1 ? 0.8 : 0;
      return [[spot(l, v), faces(-1, end)], [spot((l + r) / 2, v), faces(0, end)], [spot(r, v), faces(1, end)]] as const;
    });
    const quad = (list: readonly (readonly [THREE.Vector3, number])[]) => {
      // (a right foot is a mirrored left one: turn it round so that it still faces up)
      for (const q of side > 0 ? [0, 1, 2, 2, 1, 3] : [0, 2, 1, 2, 3, 1]) at(list[q][0], list[q][1]);
    };
    for (let j = 1; j < rows.length; j++) for (const q of [0, 1]) quad([rows[j - 1][q], rows[j][q], rows[j - 1][q + 1], rows[j][q + 1]]);
    for (let t = 0; t < 5; t++) {
      const [tu, tv, w, l] = [-(0.17 - t * 0.085), 0.53 - t * t * 0.014, t ? 0.04 : 0.062, t ? 0.046 : 0.07];
      const mid = spot(tu, tv);
      const rim = Array.from({ length: 8 }, (_, e) => {
        const [su, sv] = [Math.sin((e / 8) * TAU), Math.cos((e / 8) * TAU)];
        return [spot(tu + su * w, tv + sv * l), faces(su, sv)] as const;
      });
      rim.forEach((r, e) => {
        const next = rim[(e + 1) % 8];
        at(mid, 0);
        for (const [q, f] of side > 0 ? [r, next] : [next, r]) at(q, f);
      });
    }
  }
  own(b, m.sand, mark.done());
}

/** Rockets that wait for a grown-up, in bottles in the sand. */
export function rockets(bag: Bag): void {
  const { b, m } = bag;
  for (const [x, z, t, c, d, h] of [[0, 0, 0.1, '#e0243c', '#ffcf3a', 1], [0.75, 0.3, -0.16, '#2458c8', '#fff3dc', 0.85], [-0.5, 0.62, -0.05, '#7a2fb8', '#58e0b0', 0.92]] as const) {
    bag.in([x, bag.floor(x, z) - 0.12, z], [t * 0.7, 0, t], h, () => {
      b.add(m.gloss, turned([[0, 0], [0.16, 0], [0.17, 0.55], [0.07, 0.8], [0.065, 1.05], [0.085, 1.07], [0.08, 1.14], [0.05, 1.14], [0.045, 0.8], [0, 0.7]], 16), '#1d6b43');
      b.add(m.wood, cyl(0.022, 0.022, 2.5, 6), '#e2c48f', [0.02, 1.5, 0]);
      b.add(m.gloss, cyl(0.14, 0.14, 0.72, 18), bag.own((_x, y, _z, o) => void o.copy(dye(Math.floor(y * 8.3) % 2 ? c : d))), [0.12, 2.55, 0]);
      b.add(m.gloss, cone(0.2, 0.38, 18), c, [0.12, 3.08, 0]);
      b.add(m.cloth, taper([[0.12, 2.2, 0], [0.16, 2.05, 0.05], [0.12, 1.92, 0.02]], [0.014, 0.01], 4, 6), '#4a4048');
    });
  }
}

/** A post with arrows to everywhere, and a clock that knows what time it is. */
export function signpost(bag: Bag): void {
  const { b, m } = bag;
  bag.pole(m.wood, 0.13, bag.fade('#8d6440', '#c79a63', 0, 3), [0, -0.5, 0], [0.05, 4.3, 0], 10, 0.11);
  const arrow = (name: SignName, y: number, dir: number, tilt: number, w: number) => {
    const h = 0.52;
    bag.in([0.03, y, 0.1], [0, 0, tilt], 1, () => {
      const g = plate((s) => {
        s.moveTo(-w * 0.32, -h / 2);
        s.lineTo(w * 0.68, -h / 2);
        s.lineTo(w * 0.68 + 0.34, 0);
        s.lineTo(w * 0.68, h / 2);
        s.lineTo(-w * 0.32, h / 2);
      }, 0.09, 0.015);
      b.add(m.wood, g, { snow: '#235fa6', near: '#bd2c42', soon: '#c98216', home: '#1b7d55' }[name as 'snow'], [0, 0, 0], [0, dir > 0 ? 0 : Math.PI, 0]);
      bag.face(name, w * 0.98, h * 0.94, [dir * w * 0.18, 0, 0.064]);
    });
  };
  arrow('soon', 3.72, 1, 0.07, 1.9);
  arrow('snow', 3.1, -1, -0.05, 1.8);
  arrow('near', 2.48, 1, -0.06, 1.8);
  arrow('home', 1.88, -1, 0.09, 1.7);
  bag.in([0.05, 4.72, 0.02], [0, 0, 0.05], 1, () => {
    b.add(m.varnish, cyl(0.5, 0.5, 0.16, 30), '#a2622e', [0, 0, 0], [Math.PI / 2, 0, 0]);
    b.add(m.gold, ring(0.47, 0.05, 30, 8), '#ffc23a', [0, 0, 0.08]);
    const g = new THREE.CircleGeometry(0.45, 28);
    const uv = g.attributes.uv as THREE.BufferAttribute;
    const [x, y, w] = SIGNS.clock;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, (x + uv.getX(i) * w) / 1024, 1 - (y + (1 - uv.getY(i)) * w) / 1024);
    b.add(m.sign, g, '#ffffff', [0, 0, 0.085]);
    for (const [i, a] of hands().entries()) {
      const long = i ? 0.33 : 0.22;
      b.add(m.gloss, box(i ? 0.035 : 0.05, long, 0.02, 0.008), '#3a2a3a', [Math.sin(a) * long * 0.42, Math.cos(a) * long * 0.42, 0.1 + i * 0.015], [0, 0, -a]);
    }
  });
}

/** A board on two legs. */
export function board(bag: Bag, name: SignName, w: number, h: number, lift = 0.9): void {
  const { b, m } = bag;
  for (const s of [-1, 1]) bag.pole(m.wood, 0.08, bag.fade('#7d5a3a', '#c79a63', 0, 1.8), [s * w * 0.36, -0.4, -0.06], [s * w * 0.35, lift + h * 0.95, -0.06], 8);
  b.add(m.wood, box(w + 0.12, h + 0.1, 0.1, 0.03), '#a87a4a', [0, lift + h / 2, 0]);
  bag.face(name, w, h, [0, lift + h / 2, 0.056]);
  for (const x of [-1, 1]) for (const y of [-1, 1]) b.add(m.gold, ball(0.035, 7, 5), '#5a5560', [x * w * 0.45, lift + h / 2 + y * h * 0.41, 0.06]);
}

/** Surfboards stuck in the sand. */
export function surfboards(bag: Bag, looks: [string, string, string][]): void {
  const { b, m } = bag;
  looks.forEach(([a, c, d], i) => {
    bag.in([i * 1.05, bag.floor(i * 1.05, 0) - 0.35, Math.sin(i * 2) * 0.2], [-0.12, 0.15 * (i - 1), 0.07 * (1 - i)], 1, () => {
      const paint = bag.own((x, y, _z, o) => {
        const k = Math.abs(x);
        o.copy(dye(k < 0.035 ? '#f4e6cf' : k < 0.17 ? c : y > 2.7 && y < 3.3 ? d : a));
      });
      const g = new THREE.SphereGeometry(1, 24, 30);
      b.add(m.gloss, g, paint, [0, 2, 0], [0, 0, 0], [0.5, 2.1, 0.09]);
      b.add(m.gloss, plate((s) => {
        s.moveTo(0, 0);
        s.quadraticCurveTo(-0.1, 0.22, -0.3, 0.26);
        s.quadraticCurveTo(-0.24, 0.06, -0.22, 0);
      }, 0.02, 0.008), c, [0, 0.7, -0.08], [0, Math.PI / 2, 0]);
    });
  });
}

// ───────────────────────────── the rowing boat ─────────────────────────────

/** The unsinkable: a small clinker-built boat, 5.4 long, the bow towards +x. */
export function boat(bag: Bag): void {
  const { b, m, rng } = bag;
  const L = 5.4;
  const beam = (u: number) => 1.12 * (1 - Math.pow(u, 3.4)) * (0.7 + 0.3 * Math.sin(Math.min(1, u * 2.3) * Math.PI * 0.5));
  const gun = (u: number) => 1.05 + 0.5 * Math.pow(u, 2.6) + 0.12 * Math.pow(1 - u, 3);
  const keel = (u: number) => 0.05 + 0.85 * Math.pow(u, 6) + 0.1 * Math.pow(1 - u, 4);
  const hull = (inset: number) => (u: number, v: number, o: THREE.Vector3) => {
    const q = (v - 0.5) * 2;
    const k = Math.abs(q);
    // five planks a side; the lower edge of each lies over the next
    const f = (k * 5) % 1;
    const lap = inset ? 0 : (1 - f) * 0.04 * smooth(f, 0, 0.2);
    const w = Math.max(0, beam(u) - inset) * Math.pow(k, 0.72) + lap * smooth(k, 0.1, 0.3);
    o.set((u - 0.5) * L, mix(keel(u) + inset, gun(u), Math.pow(k, 1.75)), Math.sign(q) * w);
  };
  const paint = [C('#a8372c'), C('#a8372c'), C('#1a8f98'), C('#1a8f98'), C('#fbeed6')];
  const skin = new Loom();
  skin.sheet(26, 50, hull(0), (u, v, o) => {
    const k = Math.abs(v - 0.5) * 2;
    o.copy(paint[Math.min(4, Math.floor(k * 5))]);
    // worn, and darker under each lap
    o.multiplyScalar(0.8 + 0.2 * ((k * 5) % 1) + Math.sin(u * 40 + k * 60) * 0.03);
  }, true);
  own(b, m.varnish, skin.done());
  const inside = new Loom();
  inside.sheet(20, 24, hull(0.07), (_u, v, o) => void o.copy(dye('#8a5a34')).lerp(dye('#c98f56'), Math.abs(v - 0.5) * 2), false, true);
  own(b, m.wood, inside.done());
  // the edge, stem and stern
  const p = V();
  for (const s of [0, 1]) {
    const pts: V3[] = [];
    for (let i = 0; i <= 12; i++) {
      hull(0.03)(i / 12, s, p);
      pts.push([p.x, p.y + 0.01, p.z]);
    }
    b.add(m.varnish, taper(pts, [0.075, 0.075], 8, 26), '#7a4526');
  }
  b.add(m.varnish, taper([...[0.62, 0.74, 0.84, 0.92, 0.97, 1].map((u): V3 => [(u - 0.5) * L + 0.02, keel(u) - 0.02, 0]), [L / 2 + 0.07, 1.3, 0], [L / 2 + 0.05, 1.82, 0]], [0.05, 0.085, 0.09, 0.08], 8, 20), '#7a4526');
  b.add(m.varnish, plate((s) => {
    s.moveTo(0, 0.12);
    s.quadraticCurveTo(0.62, 0.3, beam(0) - 0.02, 1.16);
    s.lineTo(-beam(0) + 0.02, 1.16);
    s.quadraticCurveTo(-0.62, 0.3, 0, 0.12);
  }, 0.08, 0.02), '#fbeed6', [-L / 2, 0, 0], [0, Math.PI / 2, 0]);
  // benches, floor and ribs
  for (const x of [-1.7, -0.3, 1.1]) b.add(m.wood, box(0.42, 0.08, beam(x / L + 0.5) * 1.84, 0.03), '#d8a468', [x, 0.82, 0]);
  for (const z of [-0.3, 0, 0.3]) b.add(m.wood, box(3.5, 0.05, 0.26, 0.02), '#b98252', [-0.3, 0.32, z]);
  for (let i = 1; i < 8; i++) {
    const u = 0.08 + i * 0.1;
    const pts: V3[] = [];
    for (let j = 0; j <= 10; j++) {
      hull(0.1)(u, j / 10, p);
      pts.push([p.x, p.y, p.z]);
    }
    b.add(m.wood, taper(pts, [0.035, 0.035], 5, 14), '#9a6a40');
  }
  // oars
  for (const s of [-1, 1]) {
    bag.in([-0.2, 1.22, s * 0.5], [0, s * 0.16, s * 0.05], 1, () => {
      b.add(m.varnish, cyl(0.05, 0.05, 4.4, 8), '#e6bd83', [0, 0, 0], [0, 0, Math.PI / 2]);
      b.add(m.varnish, box(0.95, 0.045, 0.3, 0.02), bag.own((x, _y, _z, o) => void o.copy(dye(x < -2.35 ? '#d8344c' : '#e6bd83'))), [-2.35, 0, 0]);
    });
  }
  // the name, and the reason nobody believes it
  const side = (u: number, v: number, w: number, fn: () => void) => {
    const a = V();
    const q = V();
    hull(0)(u, v, a);
    hull(0)(u, v - 0.03, q);
    const lean = Math.atan2(a.z - q.z, a.y - q.y);
    hull(0)(u + 0.04, v, q);
    const yaw = -Math.atan2(q.z - a.z, q.x - a.x);
    bag.in([a.x, a.y, a.z + w], [0, yaw, 0], 1, () => bag.in([0, 0, 0], [-lean, 0, 0], 1, fn));
  };
  side(0.66, 0.955, 0.02, () => {
    b.add(m.wood, box(1.44, 0.4, 0.06, 0.02), '#fff3dc', [0, 0, 0.03]);
    bag.face('boat', 1.38, 0.345, [0, 0, 0.063]);
  });
  side(0.3, 0.9, 0.03, () => {
    b.add(m.wood, box(0.85, 0.62, 0.08, 0.02), '#dcae72', [0, 0, 0.03], [0, 0, 0.14]);
    for (const x of [-1, 1]) for (const y of [-1, 1]) b.add(m.gold, ball(0.035, 7, 5), '#5a5560', [x * 0.34, y * 0.22 + x * 0.05, 0.08]);
    b.add(m.cloth, box(0.6, 0.17, 0.04, 0.015), '#f1c39a', [0.02, 0.02, 0.1], [0, 0, 0.75]);
    b.add(m.cloth, box(0.6, 0.17, 0.04, 0.015), '#f1c39a', [0.02, 0.02, 0.125], [0, 0, -0.7]);
  });
  // a rope with an anchor that somebody dropped
  const rope: V3[] = [[L / 2, 1.5, 0]];
  for (const [x, z] of [[3.1, 0.25], [3.7, 0.9], [4.4, 0.7], [4.9, 1.15]] as const) rope.push([x, bag.floor(x, z) + 0.05, z]);
  b.add(m.cloth, taper(rope, [0.04, 0.04], 6, 40), '#d9b77c');
  bag.in([4.9, bag.floor(4.9, 1.15) + 0.1, 1.15], [1.35, 0.4, 0.5], 1, () => {
    b.add(m.gold, cyl(0.05, 0.045, 0.95, 8), '#4d5560', [0, 0.42, 0]);
    b.add(m.gold, taper([[-0.42, 0.2, 0], [-0.24, -0.02, 0], [0, -0.1, 0], [0.24, -0.02, 0], [0.42, 0.2, 0]], [0.03, 0.06, 0.03], 7, 14), '#4d5560');
    b.add(m.gold, cyl(0.035, 0.035, 0.5, 7), '#4d5560', [0, 0.76, 0], [0, 0, Math.PI / 2]);
    b.add(m.gold, ring(0.09, 0.025, 14, 6), '#4d5560', [0, 0.97, 0]);
  });
  // rope, a net and a lunch box in the bow
  for (let i = 0; i < 4; i++) b.add(m.cloth, ring(0.3 - i * 0.02, 0.04, 20, 6), rng.pick(['#d9b77c', '#c9a468']), [1.75, 0.62 + i * 0.07, 0], [Math.PI / 2, 0, 0]);
}

// ───────────────────────────── stones, shells and what the sea left ─────────────────────────────

/** A stone, dark and green where the water reaches it. */
export function rock(bag: Bag, x: number, z: number, size: V3, rot = 0, level: number | null = null, y?: number, tone = '#8f8590', detail = size[0] > 1.6 ? 5 : 4): void {
  const { ctx, rng } = bag;
  const base = y ?? ctx.heightAt(x, z);
  const top = C(tone);
  const low = C('#4a4450');
  const moss = C('#5f7a3a');
  const g = soften(boulder(rng, detail, 1, 1.25));
  bag.b.add(
    bag.m.stone,
    g,
    (px, py, pz, o) => {
      const n = Math.sin(px * 1.9 + pz * 1.3) * 0.5 + 0.5;
      o.copy(low).lerp(top, smooth(py, base - size[1] * 0.2, base + size[1] * 0.75));
      o.lerp(moss, 0.35 * n * smooth(py, base + size[1] * 0.25, base + size[1] * 0.9));
      if (level !== null) o.multiplyScalar(mix(0.42, 1, smooth(py, level + 0.15 + n * 0.1, level + 0.6 + n * 0.25)));
    },
    [x, base + size[1] * 0.18, z],
    [0, rot, 0],
    size,
  );
}

/** A starfish: five fat arms, 1 unit from the middle to a tip. */
export function starfish(): THREE.BufferGeometry {
  const loom = new Loom();
  const at = (u: number, v: number, o: THREE.Vector3) => {
    const a = u * TAU;
    const arm = Math.pow(0.5 + 0.5 * Math.cos(a * 5), 1.6);
    const r = v * (0.42 + 0.58 * arm);
    o.set(Math.sin(a) * r, (1 - Math.pow(v, 2.4)) * (0.2 + 0.05 * arm) + 0.02, Math.cos(a) * r);
  };
  loom.sheet(50, 6, at, (u, v, o) => {
    const arm = Math.pow(0.5 + 0.5 * Math.cos(u * TAU * 5), 1.6);
    o.copy(dye('#ffffff')).lerp(dye('#ffd9a8'), smooth(arm, 0.75, 1) * 0.5 * (1 - v * 0.5)).multiplyScalar(0.8 + 0.2 * (1 - v));
  }, false, true);
  return loom.done();
}

/** A scallop: ribs that spread like a fan, 1 unit wide. */
export function scallop(): THREE.BufferGeometry {
  const loom = new Loom();
  loom.sheet(22, 5, (u, v, o) => {
    const a = (u - 0.5) * 2.5;
    const r = v * (0.94 + 0.06 * Math.cos(u * Math.PI * 22));
    const rib = Math.cos(u * Math.PI * 22) * 0.025 * v;
    o.set(Math.sin(a) * r * 0.6, 0.03 + Math.sin(Math.min(1, v * 1.02) * Math.PI * 0.86) * 0.2 * Math.cos(a * 0.8) + rib, (0.5 - Math.cos(a) * r) * 0.95);
  }, (u, v, o) => void o.copy(dye('#fff3e6')).lerp(dye('#ff9f86'), (0.5 + 0.5 * Math.sin(v * 17)) * 0.55).multiplyScalar(0.86 + 0.14 * Math.cos(u * Math.PI * 22)));
  return loom.done();
}

/** A pointed snail shell, 1 unit long, lying down. */
export function spire(): THREE.BufferGeometry {
  const pts: V3[] = [];
  const rad: number[] = [];
  for (let i = 0; i <= 44; i++) {
    const t = i / 44;
    const a = t * TAU * 4.2;
    const r = 0.24 * Math.pow(1 - t, 1.15) + 0.004;
    pts.push([-0.42 + t * 0.95, 0.24 * (1 - t) + 0.02 + Math.cos(a) * r * 0.62, Math.sin(a) * r * 0.62]);
    rad.push(r * 0.66);
  }
  return taper(pts, rad, 6, 58);
}

/** The message in a bottle: it's a long one, it sticks out. */
export function bottlePost(bag: Bag): void {
  const { b, m } = bag;
  bag.in([0, 0.15, 0], [0, 0, Math.PI / 2 - 0.13], 1, () => {
    b.add(m.gloss, turned([[0, 0], [0.19, 0], [0.21, 0.07], [0.21, 0.64], [0.17, 0.78], [0.085, 0.92], [0.08, 1.1], [0.105, 1.11], [0.1, 1.17], [0.05, 1.17]], 20), '#2f9a78');
    b.add(m.matte, turned([[0, 1.0], [0.062, 1.0], [0.066, 1.52], [0.05, 1.53], [0.045, 1.4], [0, 1.4]], 12), '#f7e8c8');
    b.add(m.cloth, ring(0.066, 0.018, 14, 6), '#d8344c', [0, 1.3, 0], [Math.PI / 2, 0, 0]);
    b.add(m.wood, cyl(0.075, 0.085, 0.17, 12), '#c08a52', [0.34, 1.2, 0.1], [0.5, 0, 1.2]);
  });
}

/** Flip-flops, one of them upside down. */
export function flipflops(bag: Bag, color = '#ff5f8a'): void {
  const { b, m } = bag;
  for (const [x, z, r] of [[0, 0, 0.2], [0.42, 0.2, -0.35]] as const) {
    bag.in([x, bag.floor(x, z) + 0.04, z], [0, r, 0], 1, () => {
      b.add(m.matte, box(0.3, 0.07, 0.72, 0.035), color, [0, 0, 0]);
      b.add(m.gloss, taper([[-0.13, 0.03, 0.08], [-0.04, 0.12, -0.12], [0, 0.04, -0.2]], [0.025, 0.025], 5, 8), '#fff3dc');
      b.add(m.gloss, taper([[0.13, 0.03, 0.08], [0.04, 0.12, -0.12], [0, 0.04, -0.2]], [0.025, 0.025], 5, 8), '#fff3dc');
    });
  }
}

/** A gold star for the top of something. */
export function topStar(bag: Bag, r: number, y: number): void {
  bag.b.add(bag.m.gold, plate((s) => star(s, r, 0.46), r * 0.24, r * 0.07), '#ffc23a', [0, y, 0]);
}
