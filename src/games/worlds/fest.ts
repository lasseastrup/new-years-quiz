import * as THREE from 'three';
import { ball, cone, cyl, dome, ring, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import { Build, box, fade, type Ctx } from './kit.ts';
import { Prints, fit, lot, type Draw, type Spot } from './stue-land-kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What belongs to New Year's Eve, for all the worlds: the tall cake, boxes of
//  fireworks, table bombs, rockets on sticks, party hats, safety goggles,
//  mirror balls, the year in gold – and a bottle of fizz that stands guard.
//
//  Every world builds in a way of its own (one mesh per material here, one mesh
//  for a whole piece of furniture there). So these things only ask for a Place:
//  something that takes a shape, what it's made of, its colour, and where it goes.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const O: V3 = [0, 0, 0];

/** The evening's own colours: midnight blue, gold and pink – with cream, turquoise and plum for company. */
export const FEST = { night: '#263c94', gold: '#e2ab3c', pink: '#dc3d94', cream: '#f2e7d2', sea: '#2d98a4', plum: '#6d3c98' };

export type Fabric = 'matte' | 'gloss' | 'cloth' | 'gold' | 'metal' | 'wood' | 'cake' | 'glow';

export interface Place {
  add(of: Fabric | THREE.Material, geo: THREE.BufferGeometry, paint: Paint, pos?: V3, rot?: V3, scale?: V3 | number): void;
  /** A picture on a plate, to be added like any other shape. `fine` = more or fewer pixels than usual. */
  plate(w: number, h: number, draw: Draw, key: string, seg: number, fine?: number): { geo: THREE.BufferGeometry; mat: THREE.Material };
}

/** Everything that is printed in a world lies on the same few sheets. */
const sheets = new WeakMap<object, Prints>();

/** A place where `of` says what each fabric is, and `put` takes the pieces. `who` shares the printed sheets with everybody else who says the same. */
export function made(who: object, of: (f: Fabric) => THREE.Material, put: (mat: THREE.Material, geo: THREE.BufferGeometry, paint: Paint, pos: V3, rot: V3, scale: V3 | number) => void): Place {
  let prints = sheets.get(who);
  if (!prints) sheets.set(who, (prints = new Prints()));
  const sheet = prints;
  return {
    add: (f, geo, paint, pos = O, rot = O, scale = 1) => put(f instanceof THREE.Material ? f : of(f), geo, paint, pos, rot, scale),
    plate(w, h, draw, key, seg, fine = 1) {
      const p = sheet.plate(w, h, draw, 40 * fine, key, seg);
      sheet.done();
      return p;
    },
  };
}

/** Into a Build, relative to where it stands just now. `as` = fabrics that are drawn as another one. */
export const building = (ctx: Ctx, b: Build, as: Partial<Record<Fabric, Fabric>> = {}): Place =>
  made(ctx, (fabric) => {
    const f = as[fabric] ?? fabric;
    return ctx.mats.get(f === 'cake' ? 'sugar' : f);
  }, (mat, geo, paint, pos, rot, scale) => {
    if (typeof paint !== 'function') return void b.add(mat, geo, paint, pos, rot, scale);
    // (paint sees its own coordinates, and Build those of the whole)
    const back = b.base.clone().invert();
    const v = new THREE.Vector3();
    b.add(mat, geo, (x, y, z, out) => {
      v.set(x, y, z).applyMatrix4(back);
      paint(v.x, v.y, v.z, out);
    }, pos, rot, scale);
  });

/** One piece of furniture made of what belongs to the evening. It stands alone, and each of its materials is one more thing to draw: so it makes do with few. */
export function festive(ctx: Ctx, parent: THREE.Object3D, build: (p: Place) => void): THREE.Mesh[] {
  const b = new Build();
  build(building(ctx, b, { metal: 'gold', wood: 'gloss' }));
  const all = b.into(parent);
  // (what is printed lies flat on something that has a shadow already)
  for (const m of all) if ((m.material as THREE.Material).name === 'print') m.userData.noCast = true;
  return all;
}

/** Into the big living room. */
export const standing = (s: Spot): Place => ({
  add: (of, geo, paint, pos = O, rot = O, scale = 1) => void s.add(of instanceof THREE.Material ? of : s.room.m[of], geo, paint, pos, rot, scale),
  plate: (w, h, draw, key, seg, fine = 1) => s.room.prints.plate(w, h, draw, 24 * fine, `fest ${key}`, seg),
});

const matrix = (pos: V3, rot: V3, scale: V3 | number): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale));

/** A place inside another one: paint sees its own coordinates. */
export function inside(p: Place, pos: V3, rot: V3 = O, scale: V3 | number = 1): Place {
  const base = matrix(pos, rot, scale);
  const back = base.clone().invert();
  const v = new THREE.Vector3();
  return {
    add: (of, geo, paint, q = O, r = O, s = 1) =>
      p.add(of, geo.applyMatrix4(matrix(q, r, s)).applyMatrix4(base), typeof paint !== 'function' ? paint : (x, y, z, out) => {
        v.set(x, y, z).applyMatrix4(back);
        paint(v.x, v.y, v.z, out);
      }),
    plate: p.plate,
  };
}

/** The way something points that leans `t` away from upright, in direction `a` (0 = towards +z). */
export function lean(a: number, t: number, turn = 0): V3 {
  const q = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), a);
  q.multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), t)).multiply(new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), turn));
  const e = new THREE.Euler().setFromQuaternion(q);
  return [e.x, e.y, e.z];
}

/** A picture on something. `round`: wrapped around an upright cylinder with that radius (`pos` is then a point on its axis). */
export function print(p: Place, w: number, h: number, draw: Draw, key: string, pos: V3, rot: V3 = O, { round = 0, fine = 1 } = {}): void {
  const { geo, mat } = p.plate(w, h, draw, key, round ? 12 : 1, fine);
  if (round) {
    const at = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < at.count; i++) {
      const a = at.getX(i) / round;
      at.setXYZ(i, Math.sin(a) * round, at.getY(i), Math.cos(a) * round);
    }
    geo.computeVertexNormals();
  }
  p.add(mat, geo, '#ffffff', pos, rot);
}

const dark = (c: string, k = 0.55): string => `#${new THREE.Color(c).multiplyScalar(k).getHexString()}`;

// ───────────────────────────── hats, goggles, flags ─────────────────────────────

/** Colours that go together, two and two. */
export const PAIRS: [string, string][] = [[FEST.pink, FEST.gold], [FEST.night, FEST.cream], [FEST.sea, FEST.gold], [FEST.plum, '#f0b4d2']];

/** One stripe of a cone, from angle a0 to a1 and from height v0 to v1 (0–1); `twist` = how far it winds on its way up. */
function stripe(r: number, h: number, a0: number, a1: number, v0: number, v1: number, twist: number, nu: number, nv: number): THREE.BufferGeometry {
  const g = new THREE.PlaneGeometry(1, 1, nu, nv);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const v = v0 + (p.getY(i) + 0.5) * (v1 - v0);
    const a = a0 + (p.getX(i) + 0.5) * (a1 - a0) + twist * v;
    const q = r * (1 - v * 0.98);
    p.setXYZ(i, Math.sin(a) * q, v * h, Math.cos(a) * q);
  }
  g.computeVertexNormals();
  return g;
}

/** A party hat standing on its brim: `r` wide, `h` high. Every other kind has stripes that wind upwards. */
export function partyHat(p: Place, r: number, h: number, k: number): void {
  const [a, b] = PAIRS[k % PAIRS.length];
  if (k % 2) for (let i = 0; i < 12; i++) p.add('gloss', stripe(r, h, (i / 12) * TAU, ((i + 1) / 12) * TAU, 0, 1, 2.2, 3, 9), i % 2 ? b : a);
  else for (let i = 0; i < 7; i++) p.add('gloss', stripe(r, h, 0, TAU, i / 7, (i + 1) / 7, 0, 26, 1), i % 2 ? b : a);
  p.add('cloth', ball(r * 0.27, 10, 7), b, [0, h, 0]);
  for (let i = 0; i < 16; i++) p.add('cloth', ball(r * 0.1, 5, 3), b, [Math.cos((i / 16) * TAU) * r, r * 0.07, Math.sin((i / 16) * TAU) * r]);
}

/** Safety goggles, `w` wide, looking towards +z, the middle in the origin. `one`: with a single wide lens, for somebody with a screen for a face. */
export function goggles(p: Place, w: number, color: string, one = false): void {
  const r = w * 0.23;
  for (const k of one ? [0] : [-1, 1]) {
    const wide = one ? 1.9 : 1.04;
    p.add('gloss', ring(r, w * 0.045, 22, 6), color, [k * w * 0.25, 0, 0], O, [wide, 0.86, 1.7]);
    p.add('gloss', ball(r, 18, 6), (x, y, _z, out) => out.set('#9fe2ee').lerp(new THREE.Color('#e9fbff'), THREE.MathUtils.clamp(0.4 + (y - (x - k * w * 0.25) * 0.5) / r, 0, 1)), [k * w * 0.25, 0, 0], O, [wide, 0.86, 0.16]);
    p.add('gloss', new THREE.BoxGeometry(w * 0.07, w * 0.1, w * 0.06), color, [(k || 1) * w * 0.49, 0, -w * 0.02]);
  }
  if (one) p.add('gloss', new THREE.BoxGeometry(w * 0.07, w * 0.1, w * 0.06), color, [-w * 0.49, 0, -w * 0.02]);
  else p.add('gloss', new THREE.BoxGeometry(w * 0.12, w * 0.07, w * 0.07), color, [0, w * 0.03, 0]);
}

export const dannebrog: Draw = (c, w, h) => {
  c.fillStyle = '#c8102e';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#fbf6ec';
  c.fillRect(w * 0.31, 0, w * 0.13, h);
  c.fillRect(0, h * 0.42, w, h * 0.16);
};

/** A little paper flag on a stick, `h` high. */
export function flag(p: Place, h: number, w: number): void {
  const hh = w * 0.76;
  p.add('wood', cyl(h * 0.02, h * 0.02, h, 6), '#d9c49a', [0, h / 2, 0]);
  p.add('gold', ball(h * 0.042, 6, 4), FEST.gold, [0, h, 0]);
  const { geo, mat } = p.plate(w, hh, dannebrog, 'flag', 6);
  const at = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < at.count; i++) at.setZ(i, Math.sin((at.getX(i) * 6.2) / w) * w * 0.054);
  geo.computeVertexNormals();
  p.add(mat, geo, '#ffffff', [w / 2, h - hh / 2 - h * 0.035, 0]);
}

/** Paper that has been curled: a spiral hanging down from the origin, `len` long. */
export function curl(p: Place, len: number, r: number, turns: number, color: string): void {
  const n = Math.round(turns * 8);
  const pts = [...Array(n + 1).keys()].map((i): V3 => {
    const t = i / n;
    const a = t * turns * TAU;
    const q = r * Math.min(1, t * 6) * (1 - t * 0.25);
    return [Math.sin(a) * q, -t * len, Math.cos(a) * q];
  });
  p.add('matte', taper(pts, [r * 0.17, r * 0.17], 3, n), color, O, O, [1, 1, 1]);
}

// ───────────────────────────── the year ─────────────────────────────

/** The strokes that 2 and 7 are written with, 3 high with the middle in the origin. (0 is a ring.) */
export const STROKES: Record<string, V3[][]> = {
  2: [
    [[-0.82, 0.75, 0], [-0.6, 1.28, 0], [0, 1.5, 0], [0.62, 1.22, 0], [0.72, 0.62, 0], [0.32, -0.12, 0], [-0.32, -0.78, 0], [-0.8, -1.36, 0]],
    [[-0.86, -1.42, 0], [0, -1.44, 0], [0.86, -1.4, 0]],
  ],
  7: [
    [[-0.86, 1.4, 0], [0, 1.42, 0], [0.84, 1.4, 0]],
    [[0.78, 1.38, 0], [0.42, 0.6, 0], [0.02, -0.35, 0], [-0.2, -1.5, 0]],
  ],
};

/** 2027 in gold, `h` high (and 2.6 times as wide), standing on y = 0. */
export function year(p: Place, h: number, color = FEST.gold): void {
  const k = h / 3.5;
  [...'2027'].forEach((d, i) => {
    const q = inside(p, [(i - 1.5) * 2.3 * k, h / 2, 0], [0, 0, [0.06, -0.03, 0.03, -0.06][i]], k);
    if (d === '0') q.add('gold', new THREE.TorusGeometry(1, 0.29, 7, 26), color, O, O, [0.78, 1.42, 1]);
    else for (const line of STROKES[d]) q.add('gold', taper(line, [0.25, 0.29, 0.29, 0.25], 7, 14), color);
  });
}

/** One big digit on a paper card, for a garland. */
export const digitCard = (d: string, paper: string, ink: string): Draw => (c, w, h) => {
  c.fillStyle = paper;
  c.fillRect(0, 0, w, h);
  c.strokeStyle = ink;
  c.lineWidth = w * 0.035;
  c.strokeRect(w * 0.07, w * 0.07, w * 0.86, h - w * 0.14);
  c.fillStyle = ink;
  fit(c, d, w / 2, h * 0.54, w * 0.8, h * 0.92);
};

// ───────────────────────────── fireworks ─────────────────────────────

/** What's in the shop: the name, the small print, the paper, the letters and the band. */
const GOODS: [name: string, note: string, paper: string, ink: string, band: string][] = [
  ['FARS\nSTOLTHED', '100 skud', FEST.night, '#ffd56a', FEST.pink],
  ['GULD-\nREGN', 'hold afstand', FEST.plum, '#ffd56a', FEST.night],
  ['KNALD-\nPERLER', 'til små fødder', FEST.pink, '#fff3dc', FEST.night],
  ['STJERNE-\nKASTERE', '10 stk.', FEST.sea, '#fff3dc', FEST.plum],
  ['PIP!', 'meget lille', FEST.gold, '#23307c', FEST.pink],
  ['HUSK\nBRILLERNE', 'også 1. række', FEST.cream, FEST.night, FEST.pink],
];

const burst = (c: CanvasRenderingContext2D, x: number, y: number, r: number, points: number, inner: number): void => {
  c.beginPath();
  for (let i = 0; i < points * 2; i++) {
    const a = (i / (points * 2)) * TAU;
    const q = i % 2 ? r * inner : r;
    c.lineTo(x + Math.sin(a) * q, y - Math.cos(a) * q);
  }
  c.closePath();
  c.fill();
};

/** The label of a box of fireworks: rays, stars, the name as big as it can be. */
const label = ([name, note, paper, ink, band]: (typeof GOODS)[number]): Draw => (c, w, h) => {
  c.fillStyle = paper;
  c.fillRect(0, 0, w, h);
  // rays from the middle
  c.fillStyle = 'rgba(255,255,255,0.13)';
  const far = Math.hypot(w, h);
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * TAU;
    c.beginPath();
    c.moveTo(w / 2, h * 0.45);
    c.lineTo(w / 2 + Math.cos(a) * far, h * 0.45 + Math.sin(a) * far);
    c.lineTo(w / 2 + Math.cos(a + 0.22) * far, h * 0.45 + Math.sin(a + 0.22) * far);
    c.fill();
  }
  c.fillStyle = ink;
  for (const [x, y, r] of [[0.08, 0.14, 0.05], [0.92, 0.12, 0.06], [0.07, 0.66, 0.045], [0.93, 0.6, 0.04], [0.2, 0.06, 0.025], [0.8, 0.74, 0.025]]) burst(c, x * w, y * h, r * w, 5, 0.45);
  c.save();
  c.translate(w / 2, h * 0.42);
  c.rotate(-0.05);
  c.lineJoin = 'round';
  // (twice: the shadow first)
  c.fillStyle = 'rgba(10,8,30,0.45)';
  fit(c, name, w * 0.012, h * 0.018, w * 0.78, h * 0.62);
  c.fillStyle = ink;
  fit(c, name, 0, 0, w * 0.78, h * 0.62);
  c.restore();
  c.fillStyle = band;
  c.fillRect(0, h * 0.82, w, h * 0.18);
  c.fillStyle = '#fff3dc';
  fit(c, note, w / 2, h * 0.915, w * 0.8, h * 0.15, 500);
};

/** A box of fireworks: tubes side by side, its name on the front (+z), and the fuse. */
export function battery(p: Place, w: number, h: number, d: number, k: number): void {
  const [, , paper, , band] = GOODS[k % GOODS.length];
  const u = Math.min(w, h, d);
  p.add('gloss', box(w, h, d, u * 0.03, 1), fade(dark(paper), paper, 0, h * 0.85), [0, h / 2, 0]);
  for (const y of [0.035, 0.965]) p.add('gold', box(w + u * 0.03, h * 0.05, d + u * 0.03, 0.01, 1), FEST.gold, [0, h * y, 0]);
  // the tubes look out of the top, row after row
  const r = u * 0.1;
  const [nx, nz] = [Math.floor((w * 0.92) / (r * 2.25)), Math.floor((d * 0.92) / (r * 2.25))];
  for (let i = 0; i < nx; i++)
    for (let j = 0; j < nz; j++) {
      const [x, z] = [(i - (nx - 1) / 2) * r * 2.25, (j - (nz - 1) / 2) * r * 2.25];
      // (cardboard has an inside as well)
      p.add('matte', turned([[r, 0], [r, u * 0.08], [r * 0.84, u * 0.08], [r * 0.84, u * 0.04]], 12), (i + j) % 2 ? band : FEST.cream, [x, h, z]);
      p.add('matte', new THREE.CircleGeometry(r * 0.9, 12).rotateX(-HALF), (i + j) % 2 ? dark(band, 0.2) : '#3a2c26', [x, h + u * 0.045, z]);
    }
  print(p, w * 0.9, h * 0.84, label(GOODS[k % GOODS.length]), `goods${k % GOODS.length}`, [0, h / 2, d / 2 + u * 0.004]);
  p.add('matte', taper([[w * 0.3, h, d * 0.3], [w * 0.42, h + u * 0.2, d * 0.38], [w * 0.53, h * 0.92, d * 0.5], [w * 0.545, h * 0.6, d * 0.53]], [u * 0.022, u * 0.022], 6, 14), '#5a8f4a');
  p.add('matte', cyl(u * 0.034, u * 0.034, u * 0.13, 7), FEST.pink, [w * 0.545, h * 0.57, d * 0.53]);
}

const BOMBS: [string, string, string][] = [[FEST.night, '#ffd56a', FEST.pink], [FEST.pink, '#fff3dc', FEST.night], [FEST.gold, '#23307c', FEST.pink], [FEST.sea, '#fff3dc', FEST.plum]];
/** A table bomb: a cardboard tube full of confetti, `r` wide and `h` high. */
export function bomb(p: Place, r: number, h: number, k: number): void {
  const [paper, ink, band] = BOMBS[k % BOMBS.length];
  p.add('gloss', cyl(r, r, h, 34), fade(dark(paper), paper, 0, h * 0.85), [0, h / 2, 0]);
  for (const y of [0.03, 0.97]) p.add('gold', cyl(r * 1.035, r * 1.035, h * 0.06, 34), FEST.gold, [0, h * y, 0]);
  // the lid bulges: what's inside can hardly wait
  p.add('matte', ball(r * 0.97, 28, 10), FEST.cream, [0, h * 0.99, 0], O, [1, 0.17, 1]);
  for (let i = 0; i < 11; i++) {
    const [a, q] = [i * 2.4, Math.sqrt((i + 0.6) / 12) * r * 0.84];
    p.add('matte', cyl(r * 0.075, r * 0.075, r * 0.04, 8), PAIRS[i % 4][i % 2], [Math.cos(a) * q, h * 0.99 + r * 0.17 * Math.sqrt(Math.max(0, 1 - (q / r / 0.97) ** 2)), Math.sin(a) * q]);
  }
  p.add('cloth', taper([[-r * 0.2, h + r * 0.14, 0], [-r * 0.16, h + r * 0.46, 0], [r * 0.16, h + r * 0.46, 0], [r * 0.2, h + r * 0.14, 0]], [r * 0.045, r * 0.045], 6, 14), band);
  print(p, r * 2.7, h * 0.56, (c, w, hh) => {
    c.fillStyle = band;
    c.fillRect(0, 0, w, hh);
    c.fillStyle = FEST.gold;
    c.fillRect(0, 0, w, hh * 0.05);
    c.fillRect(0, hh * 0.95, w, hh * 0.05);
    c.fillStyle = 'rgba(255,255,255,0.2)';
    burst(c, w / 2, hh / 2, w * 0.46, 18, 0.72);
    c.fillStyle = ink;
    for (const [x, y] of [[0.07, 0.2], [0.93, 0.2], [0.07, 0.8], [0.93, 0.8]]) burst(c, x * w, y * hh, w * 0.035, 5, 0.45);
    fit(c, 'BORD-\nBOMBE', w / 2, hh * 0.51, w * 0.72, hh * 0.84);
  }, `bomb${k % BOMBS.length}`, [0, h / 2, 0], O, { round: r * 1.012 });
  // the fuse sticks out at the foot
  p.add('matte', taper([[r * 0.8, h * 0.1, r * 0.5], [r * 1.2, h * 0.1, r * 0.62], [r * 1.42, h * 0.24, r * 0.66]], [r * 0.05, r * 0.045], 6, 10), '#5a8f4a');
}

/** A rocket on its stick, `len` long, standing on y = 0. */
export function rocket(p: Place, len: number, k: number): void {
  const [a, b] = PAIRS[k % PAIRS.length];
  const r = len * 0.052;
  p.add('wood', cyl(len * 0.012, len * 0.012, len * 0.78, 6), '#d8b27c', [0, len * 0.39, 0]);
  for (let i = 0; i < 5; i++) p.add('gloss', cyl(r, r, len * 0.056, 14), i % 2 ? b : a, [r * 1.15, len * (0.58 + i * 0.056), 0]);
  p.add('gloss', cone(r * 1.2, len * 0.13, 14), k % 2 ? FEST.pink : FEST.gold, [r * 1.15, len * 0.897, 0]);
  p.add('matte', taper([[r * 1.15, len * 0.56, 0], [r * 1.5, len * 0.5, r * 0.3], [r * 0.9, len * 0.46, r * 0.5]], [r * 0.12, r * 0.12], 5, 8), '#5a8f4a');
}

/** A champagne cooler that is full of rockets, `r` wide at the top. */
export function rockets(p: Place, r: number, n: number): void {
  const h = r * 1.7;
  p.add('metal', turned([[0, 0], [r * 0.74, 0], [r * 0.98, h * 0.94], [r * 1.07, h], [r * 0.95, h], [r * 0.9, h * 0.9], [0, h * 0.86]], 28), '#c4c9d6');
  for (const k of [-1, 1]) p.add('gold', ring(r * 0.2, r * 0.045, 14, 6), FEST.gold, [k * r * 1.02, h * 0.84, 0], [0, HALF, 0]);
  for (let i = 0; i < n; i++) {
    const a = (i / n) * TAU + 0.5;
    rocket(inside(p, [Math.sin(a) * r * 0.34, h * 0.12, Math.cos(a) * r * 0.34], lean(a, 0.2, i * 1.9)), r * (4.5 + lot(i) * 0.9), i);
  }
}

/** A sparkler on its wire, `len` long, burning at the top (what burns shines by itself). */
export function sparkler(p: Place, len: number): void {
  p.add('metal', cyl(len * 0.008, len * 0.008, len, 6), '#c9ccd4', [0, len / 2, 0]);
  p.add('matte', cyl(len * 0.017, len * 0.017, len * 0.5, 8), '#8b8890', [0, len * 0.72, 0]);
  p.add('glow', ball(len * 0.028, 8, 6), (_x, _y, _z, out) => out.setRGB(6, 4.6, 2.4), [0, len * 0.985, 0]);
  for (let i = 0; i < 16; i++) {
    const y = 1 - ((i + 0.5) / 16) * 1.8;
    const q = Math.sqrt(1 - Math.min(1, y * y));
    const a = i * 2.39996;
    const l = len * (0.1 + lot(i + 3) * 0.09);
    p.add('glow', cone(len * 0.006, l, 4), (_x, _y, _z, out) => out.setRGB(4.4, 2.9, 1.1), [Math.sin(a) * q * l * 0.6, len * 0.985 + y * l * 0.6, Math.cos(a) * q * l * 0.6], lean(a, Math.acos(Math.max(-1, y))));
  }
}

// ───────────────────────────── time ─────────────────────────────

/** Where a clock's hands point right now [hours, minutes], in radians from twelve: every clock in every world agrees with the one on the wall at home. */
export function hands(): [number, number] {
  const d = new Date();
  const m = d.getMinutes() / 60;
  return [(((d.getHours() % 12) + m) / 12) * TAU, m * TAU];
}

// ───────────────────────────── cake ─────────────────────────────

/** A point on the outside of a cake: at height t (0–1), in direction `a` (0 = towards +z), `out` further out. */
export type Crust = (t: number, a: number, out?: number) => V3;

/**
 * One ring of a kransekage, `t` thick, lying down with its middle in the origin. Only the outside is there: the rest is hidden by the
 * rings above and below. (`top`: the uppermost one, which one can look down into.)
 */
export function bun(r: number, t: number, seg: number, top = false): THREE.BufferGeometry {
  const n = top ? 8 : 5;
  return turned([...Array(n + 1).keys()].map((i): [number, number] => {
    const a = -1.3 + (i / n) * (top ? 4.44 : 3);
    return [r + Math.cos(a) * t, Math.sin(a) * t];
  }), seg);
}

/** Kransekage as tall as a tree: `H` high, `R` wide at the bottom, on a cake stand with a foot of its own. */
export function cakeTower(p: Place, H: number, R: number, foot = H * 0.12): Crust {
  p.add('gloss', turned([[0, 0], [R * 0.5, 0], [R * 0.52, foot * 0.12], [R * 0.3, foot * 0.3], [R * 0.13, foot * 0.5], [R * 0.16, foot * 0.72], [R * 0.6, foot * 0.86], [R * 1.12, foot * 0.92], [R * 1.17, foot * 1.04], [R * 1.13, foot * 1.06], [R * 1.1, foot], [0, foot]], 52), '#efe8da');
  for (const [r, y] of [[1.165, 1.05], [0.515, 0.08]]) p.add('gold', ring(R * r, R * 0.016, 60, 6), FEST.gold, [0, foot * y, 0], [HALF, 0, 0]);
  const n = 18;
  const t = (H - foot) / (n * 1.5 + 0.5);
  const wide = (i: number) => R - t - ((R - t * 2.1) * i) / (n - 1);
  const up = (i: number) => foot + t + i * t * 1.5;
  const [pale, brown] = [new THREE.Color('#dea860'), new THREE.Color('#a5642a')];
  for (let i = 0; i < n; i++) {
    const [r, y0] = [wide(i), up(i)];
    const [x, z] = [(lot(i) - 0.5) * t * 0.14, (lot(i + 9) - 0.5) * t * 0.14];
    // it got more heat underneath than on top, and a little more on one side
    p.add('cake', bun(r, t, Math.round(18 + (r / R) * 34), i === n - 1), (px, y, pz, out) => out.copy(pale).lerp(brown, THREE.MathUtils.clamp(0.34 - ((y - y0) / t) * 0.36 + Math.sin(Math.atan2(pz, px) + i) * 0.12, 0, 1)), [x, y0, z]);
    // icing in zigzag, all the way round
    const m = Math.max(6, Math.round((r / t) * 3.3));
    const line = [...Array(m * 2 + 1).keys()].map((k): V3 => {
      const a = (k / (m * 2)) * TAU + i;
      const q = r + t * (k % 2 ? 0.99 : 0.6);
      return [x + Math.cos(a) * q, y0 + t * (k % 2 ? -0.16 : 0.79), z + Math.sin(a) * q];
    });
    p.add('gloss', taper(line, [t * 0.13, t * 0.13], 4, m * 4), '#fbf5e8');
  }
  return (at, a, out = 0) => {
    const i = at * (n - 1);
    const q = wide(i) + t * 0.96 + out;
    return [Math.sin(a) * q, up(i), Math.cos(a) * q];
  };
}

/**
 * The tower in all its glory: flags all the way up, the year on top – and a sign put up by somebody who knows this family.
 * `front` = the direction it's looked at from. (`foot`: see above.)
 */
export function bigCake(p: Place, H: number, R: number, o: { foot?: number; front?: number } = {}): Crust {
  const front = o.front ?? 0;
  const at = cakeTower(p, H, R, o.foot);
  for (let i = 0; i < 44; i++) {
    const a = i * 2.39996 + 0.4;
    const t = Math.pow((i + 0.5) / 44, 1.2) * 0.95;
    // (nobody ever sees its back)
    if (Math.cos(a - front) < -0.6) continue;
    flag(inside(p, at(t, a, -0.7), lean(a, 0.62 + (i % 3) * 0.12, front + (i % 2 ? 0.5 : 2.6))), 9.5 - t * 2.5, 5.4 - t * 1.4);
  }
  const s = inside(p, at(0.2, front + 0.42, -0.5), lean(front + 0.42, 0.42));
  s.add('wood', cyl(0.28, 0.28, 10, 8), '#d9c49a', [0, 4.5, 0]);
  print(s, 15, 8.4, (c, w, h) => {
    c.fillStyle = '#fff6e2';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = FEST.pink;
    c.lineWidth = h * 0.05;
    c.strokeRect(h * 0.05, h * 0.05, w - h * 0.1, h * 0.9);
    c.fillStyle = FEST.night;
    fit(c, 'HUSK: KUN\nÉT STYKKE HVER', w / 2, h * 0.38, w * 0.86, h * 0.52);
    c.fillStyle = FEST.pink;
    fit(c, '(Kurt: to)', w / 2, h * 0.8, w * 0.8, h * 0.22, 500);
  }, 'cake', [0, 11, 0.5], [-0.3, 0, 0.05]);
  const top = inside(p, [0, H, 0], [0, front, 0]);
  for (const x of [-5, 5]) top.add('wood', cyl(0.3, 0.3, 7, 8), '#d9c49a', [x, 1, 0]);
  year(inside(top, [0, 2.4, 0]), 9);
  return at;
}

// ───────────────────────────── guests and guards ─────────────────────────────

/** Somebody who has just popped out of a bottle: a cork with a hat on, 7 high. He sits on an edge with his legs over it. */
export function corkMan(p: Place, coat: string, k: number): void {
  const black = '#17171f';
  const speck = (x: number, y: number, z: number, out: THREE.Color): void => void out.set('#dcb486').multiplyScalar(Math.sin(x * 7.3 + y * 5.1) * Math.sin(z * 8.7 - y * 4.3) > 0.6 ? 0.66 : 1);
  p.add('matte', turned([[0, 0], [1.42, 0], [1.38, 1.3], [1.22, 2.5], [1.26, 2.9], [1.74, 3.5], [1.9, 4.2], [1.76, 4.86], [0, 5.02]], 26), speck);
  // a waistcoat, and a bow tie where the wire was
  p.add('cloth', turned([[1.47, 0.1], [1.43, 1.3], [1.28, 2.42]], 26), coat);
  p.add('metal', ring(1.3, 0.06, 26, 5), '#c4c9d6', [0, 2.6, 0], [HALF, 0, 0]);
  for (const q of [-1, 1]) {
    p.add('gloss', cone(0.3, 0.62, 12), FEST.gold, [q * 0.34, 2.55, 1.34], [0, 0, q * HALF], [1, 1, 0.6]);
    p.add('gloss', ball(0.4, 14, 10), '#ffffff', [q * 0.58, 4.02, 1.62]);
    p.add('gloss', ball(0.2, 10, 8), black, [q * 0.54, 4.0, 1.96]);
    p.add('cloth', taper([[q * 1.3, 2.1, 0.2], [q * 2.1, 1.5 + q * 0.5, 0.9], [q * 2.2, 1.3 + q * 1.5, 1.5]], [0.3, 0.27, 0.24], 9, 10), coat);
    p.add('gloss', ball(0.36, 12, 9), '#fdf8ee', [q * 2.2, 1.3 + q * 1.7, 1.6]);
    p.add('cloth', taper([[q * 0.7, 0.3, 1], [q * 0.76, 0.35, 2.5], [q * 0.8, -1, 2.95]], [0.34, 0.34, 0.28], 9, 10), FEST.night);
    p.add('gloss', ball(0.6, 12, 9), black, [q * 0.8, -1.3, 3.25], O, [0.8, 0.66, 1.3]);
  }
  p.add('gloss', taper([[-0.5, 3.32, 1.66], [0, 3.1, 1.72], [0.5, 3.32, 1.66]], [0.05, 0.1, 0.05], 6, 10), '#8a3a34');
  goggles(inside(p, [0, 4.72, 1.6], [-0.42, 0, 0]), 2.7, coat);
  partyHat(inside(p, [0.1, 4.9, -0.1], [0, 0, -0.14]), 1.05, 2.5, k);
}

/** A bottle of fizz standing guard on a pedestal, 16 high, looking towards +z. It carries a sparkler or a party horn. */
export function sentry(p: Place, glass: string, bow: string, arm: 'sparkler' | 'horn'): void {
  const black = '#17171f';
  p.add('gloss', box(6, 1.2, 5, 0.3, 2), FEST.night, [0, 0.6, 0]);
  p.add('gold', box(6.12, 0.26, 5.12, 0.08, 1), FEST.gold, [0, 1.02, 0]);
  for (const k of [-1, 1]) {
    p.add('gloss', box(1.75, 0.95, 2.8, 0.42, 2), black, [k * 1.08, 1.66, 0.5]);
    p.add('cloth', cyl(0.7, 0.62, 2.4, 14), FEST.cream, [k * 1.02, 3.1, 0]);
  }
  // the bottle: shoulders, a neck in gold foil, and the cork for a hat
  p.add('gloss', turned([[0, 3.7], [1.9, 3.72], [2.32, 4.05], [2.4, 4.6], [2.4, 9.8], [2.22, 10.9], [1.62, 12], [1.12, 12.9], [0, 13]], 34), fade(dark(glass, 0.5), glass, 3.6, 11));
  p.add('gold', turned([[1.78, 11.86], [1.68, 12.06], [1.16, 13], [1.06, 14], [1.18, 14.14], [1.18, 14.5], [0, 14.56]], 28), FEST.gold);
  p.add('matte', turned([[0.72, 14.5], [0.7, 14.95], [1.06, 15.25], [1.12, 15.7], [0.92, 16.1], [0, 16.2]], 20), (x, y, z, out) => out.set('#d8b080').multiplyScalar(Math.sin(x * 9.3 + y * 7.1) * Math.sin(z * 10.7 - y * 5.3) > 0.62 ? 0.62 : 1));
  print(p, 5.7, 3.6, (c, w, h) => {
    c.fillStyle = '#fbf1dc';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = '#d9a030';
    c.lineWidth = h * 0.05;
    c.strokeRect(h * 0.06, h * 0.06, w - h * 0.12, h * 0.88);
    c.fillStyle = FEST.night;
    fit(c, '2027', w / 2, h * 0.4, w * 0.8, h * 0.62);
    c.fillStyle = FEST.pink;
    fit(c, '★ PÅ VAGT ★', w / 2, h * 0.8, w * 0.8, h * 0.2);
  }, 'sentry', [0, 6.1, 0], O, { round: 2.425 });
  // the face sits where the shoulders begin
  for (const k of [-1, 1]) {
    p.add('gloss', ball(0.52, 14, 9), '#ffffff', [k * 0.72, 10.55, 1.98]);
    p.add('gloss', ball(0.27, 10, 7), black, [k * 0.68, 10.52, 2.4]);
    p.add('gloss', taper([[k * 0.35, 11.25, 2.02], [k * 0.75, 11.42, 1.94], [k * 1.18, 11.2, 1.7]], [0.08, 0.14, 0.05], 6, 8), black);
    // a moustache one could hang one's coat on
    p.add('cloth', taper([[0, 9.52, 2.5], [k * 0.7, 9.36, 2.58], [k * 1.4, 9.62, 2.3], [k * 1.72, 10.02, 2.05]], [0.24, 0.32, 0.2, 0.05], 8, 11), black);
    // the bow tie
    p.add('gloss', cone(0.52, 1.05, 14), bow, [k * 0.55, 8.5, 2.6], [0, 0, k * HALF], [1, 1, 0.55]);
    // shoulders with gold on them, sleeves, white gloves
    p.add('gold', dome(1.02, 1.35, 18, 8), FEST.gold, [k * 2.5, 9.35, 0]);
    for (let i = 0; i < 9; i++) p.add('gold', cyl(0.08, 0.08, 0.6, 5), FEST.gold, [k * 2.5 + Math.cos(i * 0.7) * 0.94, 9.32, Math.sin(i * 0.7) * 0.94]);
    p.add('cloth', taper([[k * 2.5, 9.3, 0], [k * 3.2, 7.6, 0.2], [k * 3.15, 6.1, 0.95]], [0.62, 0.58, 0.5], 11, 8), glass);
    p.add('gloss', ball(0.68, 12, 8), '#fdf8ee', [k * 3.15, 5.75, 1.2]);
  }
  p.add('gloss', ball(0.42, 14, 10), '#ff9a86', [0, 9.98, 2.56], O, [0.95, 1.05, 1]);
  p.add('gloss', ball(0.3, 12, 9), bow, [0, 8.5, 2.72]);
  if (arm === 'sparkler') sparkler(inside(p, [-3.2, 3.6, 1.35], [0.03, 0, 0.04]), 13);
  else {
    // a party horn, over the shoulder like a rifle
    const horn = inside(p, [3.2, 5.3, 1.45], [-0.16, 0, -0.08]);
    for (let i = 0; i < 6; i++) horn.add('gloss', cyl(0.14 + i * 0.05, 0.19 + i * 0.05, 1, 14), i % 2 ? FEST.gold : FEST.pink, [0, i, 0]);
    horn.add('gloss', turned([[0.5, 0], [0.7, 1.2], [1.42, 2.6], [1.35, 2.6], [0.62, 1.2], [0.44, 0]], 22), FEST.gold, [0, 5.5, 0]);
    for (let i = 0; i < 7; i++) curl(inside(horn, [Math.cos(i * 0.9) * 0.8, 8, Math.sin(i * 0.9) * 0.8], [Math.sin(i * 0.9) * 0.5, 0, -Math.cos(i * 0.9) * 0.5]), 2.2 + lot(i) * 1.4, 0.2, 3, PAIRS[i % 4][0]);
  }
}

// ───────────────────────────── mirror balls ─────────────────────────────

/** The outside of a mirror ball: small flat mirrors in rows, none of them quite straight. (Put a dark ball inside, 0.97 as big.) */
export function mirrors(r: number, rows = 12): THREE.BufferGeometry {
  const pos: number[] = [];
  const nor: number[] = [];
  const n = new THREE.Vector3();
  const at = (a: number, b: number): V3 => [Math.sin(a) * Math.sin(b) * r, Math.cos(a) * r, Math.sin(a) * Math.cos(b) * r];
  for (let j = 0; j < rows; j++) {
    const [a0, a1] = [((j + 0.05) / rows) * Math.PI, ((j + 0.95) / rows) * Math.PI];
    const around = Math.max(4, Math.round(Math.sin(((j + 0.5) / rows) * Math.PI) * rows * 2));
    for (let i = 0; i < around; i++) {
      const [b0, b1] = [((i + 0.04) / around) * TAU, ((i + 0.96) / around) * TAU];
      const q = [at(a0, b0), at(a1, b0), at(a1, b1), at(a0, b1)];
      const k = j * 71 + i;
      n.set(...at((a0 + a1) / 2, (b0 + b1) / 2)).normalize();
      n.x += (lot(k) - 0.5) * 0.12;
      n.y += (lot(k + 300) - 0.5) * 0.12;
      n.z += (lot(k + 600) - 0.5) * 0.12;
      n.normalize();
      for (const c of [0, 1, 2, 0, 2, 3]) {
        pos.push(...q[c]);
        nor.push(n.x, n.y, n.z);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  return g;
}
