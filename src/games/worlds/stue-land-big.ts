import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, fade, pillow, stripes, type Hero } from './kit.ts';
import { block, fit, lot, sheet, type Room, type Spot } from './stue-land-kit.ts';
import { SHEET } from './stue-land-stuff.ts';
import { PAPERS, RED, bauble, bottle, clementine, coin, cork, cracker, flag, flagArt, gift, glass, kransekage, marzipanPig, pepperNuts, puzzle, signpost, streamer } from './stue-land-bits.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The big furniture: the Christmas tree, the sofa with a whole little world
//  of dust under it, and the dining table with the remains of the dinner.
//  The sofa and the table are roofs over a corner of the field each.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
const sm = THREE.MathUtils.smoothstep;

// ───────────────────────────── the tree ─────────────────────────────

/**
 * One bough, 1 long, pointing towards +z: a stem, side twigs that get shorter outwards, and needles on all of them.
 * `fine`: three times as many, and shorter ones – for the lowest boughs, which the players look right into.
 */
function bough(fine: boolean): THREE.BufferGeometry {
  const [many, thin, short] = fine ? [3, 0.0058, 0.5] : [1, 0.0105, 1];
  const pos: number[] = [];
  const nor: number[] = [];
  const col: number[] = [];
  const c = new THREE.Color();
  let n = 0;
  const twig = (a: THREE.Vector3, b: THREE.Vector3, some: number) => {
    const count = some * many;
    const dir = b.clone().sub(a);
    const len = dir.length();
    dir.normalize();
    for (let i = 0; i < count; i++) {
      const t = (i + lot(n)) / count;
      const p = a.clone().addScaledVector(dir, len * t);
      const q = lot(n + 1000) * TAU;
      const d = new THREE.Vector3(Math.cos(q), Math.sin(q) * 0.8 + 0.25, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), dir)).addScaledVector(dir, 0.95).normalize();
      const s = new THREE.Vector3(-d.z, 0.35, d.x).normalize().multiplyScalar(thin);
      const L = (0.105 + lot(n + 2000) * 0.05) * short;
      const tip = p.clone().addScaledVector(d, L);
      c.set(lot(n + 3000) < 0.2 ? '#2f9455' : '#0d5533').multiplyScalar(0.4 + 0.5 * Math.abs(p.z) + lot(n + 4000) * 0.2);
      for (const [v, k] of [[p.clone().sub(s), 0.75], [p.clone().add(s), 0.75], [tip, 1.4]] as const) {
        pos.push(v.x, v.y, v.z);
        nor.push(d.x * 0.35, 0.9, d.z * 0.35);
        col.push(c.r * k, c.g * k, c.b * k);
      }
      n++;
    }
  };
  const at = (t: number) => new THREE.Vector3(0, -0.15 * t * t, t * 0.95);
  twig(at(0.12), at(1), 46);
  for (let i = 0; i < 5; i++)
    for (const k of [-1, 1]) {
      const a = at(0.2 + i * 0.15);
      const L = (0.42 - i * 0.06) * (0.9 + lot(i + k * 7) * 0.2);
      twig(a, a.clone().add(new THREE.Vector3(k * L * 0.78, -L * 0.1, L * 0.62)), 13 - i);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  return g;
}

/** A Danish heart, woven of red and white paper. */
function heart(): THREE.BufferGeometry {
  return plate((s) => {
    s.moveTo(0, -1.1);
    s.lineTo(1.05, 0);
    s.absarc(0.52, 0.5, 0.72, -0.75, 2.35, false);
    s.absarc(-0.52, 0.5, 0.72, 0.79, 3.93, false);
    s.lineTo(0, -1.1);
  }, 0.14, 0.03);
}
const woven = (s: Spot, p: V3, turn: number, k: number): void => {
  const a = new THREE.Color('#c4202c');
  const b = new THREE.Color('#eee6d6');
  s.at(p, [0, turn, 0], k).add(s.room.m.matte, heart(), (x, y, _z, out) => {
    const u = (x + y) * 0.7071;
    const v = (y - x) * 0.7071;
    const inside = Math.abs(x) + Math.abs(y - 0.02) < 1.02;
    out.copy(inside ? ((Math.floor(u * 2.8 + 10) + Math.floor(v * 2.8 + 10)) % 2 ? a : b) : x > 0 ? a : b);
  });
};

export function xmasTree(room: Room, h: Hero): void {
  const { m, ctx } = room;
  // (`rot` turns the side that has been decorated towards the room, if it stands in another corner)
  const s = room.zone('west', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const H = 76;
  const wide = (t: number) => 27.5 * (1 - t) ** 0.94 + 1.8;
  const needles = ctx.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8, side: THREE.DoubleSide }), { rimK: 0.1, wrap: 0.03 });
  needles.name = 'needles';
  const list: { at: THREE.Matrix4; tone: number; low: boolean }[] = [];
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const put = (x: number, y: number, z: number, tilt: number, turn: number, roll: number, len: number, tone: number) => {
    list.push({ at: new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), q.setFromEuler(e.set(tilt, turn, roll, 'YXZ')).clone(), new THREE.Vector3(len * 0.92, len * 0.92, len)), tone, low: y < 26 });
  };
  const layers = 25;
  let n = 0;
  for (let i = 0; i < layers; i++) {
    const t = i / layers;
    const R = wide(t);
    const count = Math.round((9 + R * 0.6) * Math.min(1.1, 0.6 + ctx.density * 0.4));
    for (let k = 0; k < count; k++, n++) {
      const a = (k / count) * TAU + i * 1.3 + (lot(n) - 0.5) * 0.3;
      // (nobody ever sees its back)
      if (Math.sin(a) < -0.5) continue;
      put(h.x, 9 + t * (H - 12) + (lot(n + 700) - 0.5) * 1.6, h.z, 0.16 + (1 - t) * 0.16 - t * 0.55 + (lot(n + 1400) - 0.5) * 0.16, a + (h.rot ?? 0), (lot(n + 2100) - 0.5) * 0.6, R * (0.88 + lot(n + 2800) * 0.24), 0.72 + lot(n + 3500) * 0.42);
    }
  }
  // the rest of the tree has become a garland on the mantelpiece
  for (const low of [true, false]) {
    const some = list.filter((x) => x.low === low);
    const im = new THREE.InstancedMesh(bough(low), needles, some.length);
    some.forEach(({ at, tone }, i) => {
      im.setMatrixAt(i, at);
      im.setColorAt(i, new THREE.Color().setScalar(tone));
    });
    im.computeBoundingSphere();
    im.name = 'tree:needles';
    // (it stands in the corner: its shadow only falls on the wallpaper)
    im.userData.noCast = true;
    ctx.add(im);
  }
  s.add(m.wood, cyl(1.9, 0.5, H - 5, 10), '#4a2f1c', [0, H / 2, 0]);
  s.add(m.metal, turned([[0, 0.3], [6.4, 0.3], [7.6, 0], [8.2, 1], [8.8, 8], [9.4, 8.6], [8.6, 9], [0, 8]], 26), '#a8763a');
  s.add(m.cloth, turned([[21, 0.1], [20, 0.5], [12, 1.6], [8.6, 3], [8, 3]], 40), (x, y, z, out) => out.set(Math.hypot(x, z) > 19 ? '#e6dcc6' : '#96202a').multiplyScalar(0.8 + 0.1 * y));
  s.add(m.gold, plate((p) => star(p, 4.6, 0.44), 1, 0.3), '#e0b040', [0, H + 3, 0], [0, HALF, 0]);
  s.add(m.gold, plate((p) => star(p, 4.6, 0.44), 1, 0.3), '#e0b040', [0, H + 3, 0]);
  room.glows.add(s.out(0, H + 3, 0), 34, '#ffc562', 0.7);

  /** On the tip of a branch: t = how high up, a = which way. */
  const tip = (t: number, a: number, out = 1): V3 => {
    const R = wide(t) * 0.93 * out;
    return [Math.sin(a) * R, 9 + t * (H - 12) - R * (0.24 + (1 - t) * 0.1) + t * R * 0.5, Math.cos(a) * R];
  };
  // (nobody sees the back of it: decorations go where the room is)
  const seen = (a: number) => Math.sin(a) > -0.55;
  for (let i = 0; i < 62; i++) {
    const t = ((i + 0.5) / 62) ** 1.2 * 0.93;
    const a = i * 2.39996 + 0.4;
    if (!seen(a)) continue;
    const p = tip(t, a, 0.92 + lot(i) * 0.1);
    p[1] -= 1.9;
    if (i % 4 === 0) bauble(s.at([p[0], p[1] - 1.7, p[2]]), 1.75, ['#c4202c', '#d9a441', '#c9ccd4'][i % 3], true, 16);
    else if (i % 4 === 1) s.add(m.gold, ball(1.4, 14, 10), '#d9a441', p);
    else if (i % 4 === 2) woven(s, p, a, 1.75);
    else s.add(m.gloss, turned([[0, -2], [0.6, -1.2], [1.25, 0], [0.7, 1], [0, 1.8]], 12), ['#1f6f5c', '#a3202c', '#2f5a9e'][i % 3], p);
  }
  // the flags go round and round, and so do the lights
  for (let i = 0; i < 84; i++) {
    const a = i * 0.36;
    if (!seen(a)) continue;
    const { geo, mat } = room.prints.plate(2.8, 2.1, flagArt, 36, 'flag', 2);
    s.add(mat, geo, '#ffffff', tip(0.04 + (i / 84) * 0.86, a, 1.03), [0, a + HALF + (lot(i) - 0.5) * 0.5, 0]);
  }
  for (let i = 0; i < 190; i++) {
    const a = i * 0.52 + 2;
    if (!seen(a)) continue;
    const p = tip((i / 190) ** 1.15 * 0.95, a, 0.97);
    s.add(m.glow, ball(0.4, 6, 4), (_x, _y, _z, out) => out.setRGB(4, 2.3, 0.9), p);
    room.glows.add(s.out(...p), 5.4, '#ffa845', 0.5, 2);
  }
  room.glows.add(s.out(14, 26, 0), 92, '#ff9d3c', 0.07);

  // what's still under it
  const under: [number, number, number, number, number, number][] = [
    [15, -15, 12, 10, 11, 0], [17.5, 13, 11, 12, 10, 2], [20, -1, 8, 6, 9, 4], [10, 24, 14, 8, 11, 1], [8, -25, 10, 13, 10, 5], [18.6, 5.4, 5, 4, 5, 3], [20, -8.4, 4.6, 5, 4.6, 1],
  ];
  for (const [x, z, w, hh, d, k] of under) gift(s.at([x, 0, z], [0, (lot(k + x) - 0.5) * 0.7, 0]), w, hh, d, k);
  gift(s.at([15.4, 10, -15], [0, 0.7, 0]), 7, 5, 7, 3);
  room.bulk.push({ x: h.x + 12, z: h.z, hx: 9, hz: 20, rot: 0, y0: 0, y1: 9 });
}

// ───────────────────────────── the sofa ─────────────────────────────

/** Bulbs of a cheap string of lights, and the light each of them throws on what's near it. */
const PARTY: [string, V3][] = [['#ff4a30', [1, 0.3, 0.2]], ['#ffb52e', [1, 0.7, 0.24]], ['#3fd06a', [0.3, 0.9, 0.42]], ['#4a8cff', [0.3, 0.52, 1.1]], ['#ff6ab0', [1, 0.42, 0.7]]];

const TEAL = '#3a7280';
const TEAL2 = '#478592';
const SOFA_Y = 7.6;

export function sofa(room: Room, h: Hero): { foot: THREE.Group } {
  const { m, ctx } = room;
  const s = room.zone('sofa').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  s.add(m.cloth, box(80, 7, 33, 2.4, 2), TEAL, [0, SOFA_Y + 3.6, 0]);
  s.add(m.cloth, box(82, 26, 9, 4, 3), TEAL, [0, 24, -13.5], [-0.1, 0, 0]);
  for (const k of [-1, 1]) {
    s.add(m.cloth, box(9, 17, 35, 4, 3), TEAL, [k * 42, 16, 0]);
    s.add(m.cloth, cyl(5, 5, 35, 22), TEAL2, [k * 42, 25.4, 0], [HALF, 0, 0]);
    // the end of the roll, with a button in it
    for (const z of [-17.5, 17.5]) s.add(m.cloth, ball(5, 20, 8), TEAL2, [k * 42, 25.4, z], [0, 0, 0], [1, 1, 0.16]);
    s.add(m.cloth, ball(0.8, 10, 6), TEAL, [k * 42, 25.4, 18.4], [0, 0, 0], [1, 1, 0.5]);
  }
  for (let i = 0; i < 3; i++) {
    s.add(m.cloth, pillow(25.6, 8.4, 28, 0.35), TEAL2, [-25.6 + i * 25.6, 18.6, 3]);
    s.add(m.cloth, pillow(25, 21, 9, 0.5), TEAL2, [-25.6 + i * 25.6, 30.5, -8.5], [-0.16, 0, 0]);
  }
  s.add(m.knit, pillow(15, 15, 5, 0.9, 10), '#a8332a', [-30, 29, 2], [-0.35, 0.3, 0.14]);
  s.add(m.knit, pillow(14, 14, 5, 0.9, 10), '#c9973a', [-20, 28.4, 4], [-0.45, 0.05, -0.2]);
  // a blanket hangs down over the edge
  const plaid = stripes(['#cfc4ac', '#a3262e', '#cfc4ac', '#2f6a55'], 2.6, 'x');
  s.add(m.drape, sheet(20, 14, (u, v) => {
    const a = v * 17;
    const x = 6 + u * 15;
    const bulge = Math.sin(u * 14) * 0.4;
    return a < 8.5 ? [x, 9.6 + a + 5 * sm(a, 6, 8.5) * 0.2, 17.9 + bulge * (1 - a / 14)] : [x, 19.4 + 1.6 * sm(a, 8.5, 12) + bulge * 0.2, 17.6 - (a - 8.5) * 1.1];
  }), plaid);
  // Uncle has lain down for a moment. One of his socks is missing.
  const legs = s.at([38, 28.6, 2]);
  for (const k of [-1, 1]) {
    legs.add(m.cloth, cyl(2.6, 2.1, 13, 14), '#2c2f3e', [-2.4, 0.3, k * 3.2], [0, 0, -HALF]);
    legs.add(m.cloth, ring(2.15, 0.5, 18, 6), '#383c4e', [4, 0.3, k * 3.2], [0, HALF, 0]);
  }
  const sock = legs.at([7.4, 0.4, -3.2], [0, 0.1, 0]);
  sock.add(m.knit, ball(2, 14, 10), '#9c2a30', [0, 0, 0], [0, 0, 0], [1.1, 1, 0.92]);
  sock.add(m.knit, box(3, 8.6, 3.7, 1.45, 3), stripes(['#9c2a30', '#d9cdb2'], 1, 'y'), [0.8, 3, 0], [0, 0, -0.12]);
  sock.add(m.gloss, ball(0.95, 12, 9), '#d59a7c', [1.4, 7.4, 1], [0, 0, 0], [1, 1.1, 0.9]);
  const foot = room.thing((f) => {
    const skin = '#d59a7c';
    f.add(m.soft, ball(2, 16, 12), skin, [0, 0, 0], [0, 0, 0], [1.1, 1, 0.92]);
    f.add(m.soft, box(2.8, 8, 3.5, 1.35, 3), skin, [0.7, 2.9, 0], [0, 0, -0.12]);
    for (let i = 0; i < 5; i++) f.add(m.soft, ball(0.9 - i * 0.09, 12, 9), skin, [1.5, 7.3 - i * i * 0.05, 1.35 - i * 0.68], [0, 0, 0], [0.95, 1.15, 0.85]);
  });
  foot.position.copy(legs.out(7, 0.2, 3.2));
  foot.rotation.y = (h.rot ?? 0) - 0.16;
  ctx.add(foot);

  // legs, and the underside: black cloth that has seen better days
  for (const x of [-37, 37]) for (const z of [-13, 13]) {
    s.add(m.varnish, turned([[1, 0], [1.25, 0.6], [1.8, 5.6], [2.2, SOFA_Y + 0.4]], 14), fade('#5a3519', '#7d4d28', 0, 8), [x, 0, z]);
    s.post(1.8, SOFA_Y, x, z);
  }
  s.add(SHEET.linen, sheet(26, 12, (u, v) => {
    const sag = Math.sin(u * Math.PI * 3) ** 2 * Math.sin(v * Math.PI) * 0.55;
    return [(u - 0.5) * 79, SOFA_Y - 0.05 - sag, (v - 0.5) * 32];
  }), '#2e2a2c');
  s.add(m.metal, taper([...Array(26).keys()].map((i): V3 => [Math.cos(i * 0.9) * (0.9 - i * 0.012), SOFA_Y - i * 0.1, Math.sin(i * 0.9) * (0.9 - i * 0.012)]), [0.11, 0.09], 5, 90), '#8f949c', [18, 0, 3]);
  s.roof(39, 16, SOFA_Y - 0.5);
  s.solid(4.6, 17.4, 30, { x: 42, bottom: SOFA_Y });
  underSofa(room.zone('dust', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]));
  return { foot };
}

/** Where all lost things go. The dust bunnies are celebrating too. */
function underSofa(s: Spot): void {
  const { m } = s.room;
  // the field ends behind them: a flat box on wheels with everything that has to be out of sight tonight
  const bx = s.at([10, 0, -9.5]);
  bx.add(m.wood, block(44, 4.6, 12, 0.3), '#6d5a46', [0, 2.9, 0]);
  bx.add(m.wood, block(45, 0.7, 12.6, 0.2), '#7d6851', [0, 5.3, 0]);
  for (const x of [-20, -7, 7, 20]) bx.add(m.gloss, cyl(0.7, 0.7, 0.8, 12), '#1a1a1e', [x, 0.7, 5.4], [HALF, 0, 0]);
  bx.print(17, 3.4, (c, w, h) => {
    c.fillStyle = '#e2d5b4';
    c.fillRect(0, 0, w, h);
    c.fillStyle = '#7a2a22';
    fit(c, 'VIGTIGT – SORTERES I 2009', w / 2, h / 2, w * 0.92, h * 0.6);
  }, { px: 24, pos: [-4, 3, 6.06], rot: [0, 0, 0.03] });
  bx.solid(22.4, 6.2, 5.6);

  // every town has its New Year's lights: the coloured ones that were too ugly for the tree
  const wire = (x: number): number => 5 - 1.5 * Math.abs(Math.sin((x + 11) * (Math.PI / 8.6))) ** 0.8;
  s.add(m.gloss, taper([...Array(51).keys()].map((i): V3 => [-11 + i * 0.86, wire(-11 + i * 0.86), -3.2]), [0.07, 0.07], 4, 100), '#1c3a2a');
  for (let i = 0; i < 15; i++) {
    const x = -9.4 + i * 2.87;
    const [hex, c] = PARTY[i % PARTY.length];
    const y = wire(x) - 0.42;
    s.add(m.gloss, cyl(0.13, 0.13, 0.34, 7), '#1c3a2a', [x, y + 0.3, -3.1]);
    s.add(m.glow, ball(0.27, 9, 7), (_x, _y, _z, out) => out.set(hex).multiplyScalar(2.6), [x, y, -3.1], [0, 0, 0], [1, 1.35, 1]);
    s.room.glows.add(s.out(x, y, -2.9), 4.6, hex, 0.62);
    s.room.lamps.push({ p: s.out(x, y - 0.6, -1.6), r: 4.4, k: 0.62, c });
  }
  const town = s.at([13, 0, 0]);
  // a birthday candle for a lamp post
  const lamp = town.at([-1.4, 0, 0.6]);
  lamp.add(m.wax, cyl(0.42, 0.4, 3.4, 10), stripes(['#c85a72', '#f0e2cc'], 0.42, 'y'), [0, 1.7, 0]);
  lamp.add(m.gloss, turned([[0, 0], [1.1, 0], [0.9, 0.3], [0.5, 0.5]], 14), '#e9dcc0');
  lamp.post(0.6, 3.4);
  s.room.glows.flame(lamp.out(0, 3.4, 0), 1.7, 2.6);
  s.room.glows.add(lamp.out(0, 4, 0), 15, '#ff9a42', 0.6, 1);
  s.room.lamps.push({ p: lamp.out(0, 2.6, 1), r: 7.5, k: 1 });
  const folk: [number, number, number, number, 'hat' | 'pearls' | 'party' | 'none'][] = [
    [-4.6, -0.2, 1.55, 0.5, 'hat'], [2.2, -0.6, 1.4, -0.4, 'pearls'], [-3.2, 2.6, 0.8, 0.9, 'party'], [1, 2.8, 0.72, -0.5, 'party'], [4.8, 1.4, 0.95, -0.9, 'party'], [7.4, -1, 1.15, -0.6, 'none'],
  ];
  for (const [x, z, r, rot, wears] of folk) dustBunny(town.at([x, 0, z], [0, rot, 0]), r, wears);
  signpost(town.at([-7.6, 0, -1.4], [0, 0.35, 0]), 'NULLERMANDSBY\nindb. 214', { w: 7, h: 2.7, y: 3.3, key: 'nuller' });
  signpost(town.at([10.4, 0, -1.2], [0, -0.3, 0.05]), 'STØVSUGEREN\nER I STYKKER.\nGODT NYTÅR!', { w: 5.6, h: 3, y: 3.4, key: 'stov', paper: '#d9c9a0', ink: '#7a2a22' });
  // the cake they've saved since last year
  const cake = s.at([28.4, 0, 1.4]);
  const top = kransekage(cake, 3, 2.9, true);
  flag(cake.at([0.3, top - 1, 0.2], [0, 0.3, 0.12]), 3.4, 2.3);
  cake.post(3.1, top);
  // Uncle's other sock, the remote control, and a small fortune
  const sock = s.at([-3.4, 0, 7.4], [0, 0.5, 0]);
  sock.add(m.knit, taper([[-4.4, 1.1, 0], [-1.5, 1.15, 0.3], [1.4, 1.2, 0], [2.7, 1.3, 1.2], [2.9, 1.2, 3.6]], [1.35, 1.25, 1.35, 1.5, 1.05], 14, 24), stripes(['#9c2a30', '#d9cdb2'], 1, 'x'), [0, 0, 0], [0, 0, 0], [1, 0.85, 1]);
  sock.solid(4.3, 1.1, 2, { x: -0.8, z: 0.1 });
  sock.solid(1.2, 1.8, 2, { x: 2.8, z: 2.2 });
  const rc = s.at([24.6, 0, 12], [0, -0.3, 0]);
  rc.add(m.gloss, block(6.6, 0.9, 2, 0.24), '#1b1b20', [0, 0.45, 0]);
  for (let i = 0; i < 11; i++) rc.add(m.matte, cyl(0.24, 0.24, 0.16, 9), ['#a03030', '#8a8d96', '#8a8d96', '#3a6a9a'][i % 4], [-2.6 + (i % 6) * 0.95, 0.94, i < 6 ? -0.45 : 0.45]);
  rc.solid(3.2, 0.95, 0.95);
  signpost(rc.at([-4.6, 0, -0.6], [0, 0.6, -0.06]), 'SÅ DÉR\nVAR DEN!', { w: 3.6, h: 1.9, y: 2.5, key: 'rc' });
  for (const [x, z, k] of [[18, 9, 0], [19.6, 8.2, 2], [20.6, 10, 1], [-9, 4, 1], [34, 8, 0]] as const) coin(s.at([x, 0, z], [0, x, 0]), k);
  coin(s.at([33.2, 0, 9.6], [0, 0.6, 0.14]), 1, false);
  puzzle(s.at([6, 0, 11.4], [0, 0.8, 0]), '#3f7fa8');
  // a ball-point pen, popcorn from some film or other
  const pen = s.at([-14, 0, 9.4], [0, 0.35, 0]);
  pen.add(m.gloss, turned([[0, -3.4], [0.12, -3.3], [0.34, -2.4], [0.36, 2.6], [0.24, 3.1], [0.2, 3.5], [0, 3.6]], 12), fade('#24508a', '#3a78c0', -1, 1), [0, 0.38, 0], [0, 0, HALF]);
  for (let i = 0; i < 8; i++) popcorn(s.at([-20 + lot(i) * 56, 0, 5 + lot(i + 30) * 9], [lot(i + 7) * 2, i * 2.1, 0]), i);
  // the white king: the chess players are looking for him
  const king = s.at([-3.4, 0, 12.6], [0, -0.7, 0]);
  chessman(king.at([-2.2, 0.98, 0], [0, 0, -HALF + 0.09]), 'king', true);
  king.solid(2.3, 0.8, 1.5);
}

/** Popcorn: a burst husk with white clouds coming out of it on all sides, no two alike. */
function popcorn(s: Spot, n: number): void {
  const { m } = s.room;
  s.add(m.gloss, ball(0.2, 7, 5), '#a86a24', [0, 0.36, 0], [0, 0, 0], [1.2, 0.8, 1]);
  for (let k = 0; k < 7; k++) {
    const a = k * 2.39996 + n;
    const y = lot(k + n * 9) * 1.3 - 0.4;
    const q = Math.sqrt(Math.max(0.1, 1 - y * y));
    s.add(m.soft, ball(0.2 + lot(k * 3 + n) * 0.16, 8, 6), (_x, py, _z, out) => out.set('#fff3d2').multiplyScalar(0.72 + 0.34 * Math.min(1, py)), [Math.cos(a) * q * 0.34, 0.42 + y * 0.26, Math.sin(a) * q * 0.34], [0, 0, 0], [1, 0.8 + lot(k + n) * 0.4, 1]);
  }
}

/** A fluff of dust with eyes. They dress up for New Year's Eve like everybody else. */
export function dustBunny(s: Spot, r: number, wears: 'hat' | 'pearls' | 'party' | 'none'): void {
  const { m } = s.room;
  const lo = new THREE.Color('#8d8588');
  const hi = new THREE.Color('#e2dad0');
  s.add(m.matte, ball(r * 0.8, 14, 10), (_x, y, _z, out) => out.copy(lo).lerp(hi, sm(y, 0, r * 2) * 0.5), [0, r * 0.88, 0], [0, 0, 0], [1.04, 0.95, 1]);
  // fluff: hundreds of fine threads, each with a curl of its own, tangled with its neighbours
  const pos: number[] = [];
  const nor: number[] = [];
  const far: number[] = [];
  const [d, t, u, p] = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()];
  const N = 380;
  for (let i = 0; i < N; i++) {
    const y = 1 - ((i + 0.5) / N) * 2;
    const q = Math.sqrt(1 - y * y);
    const a = i * 2.39996;
    d.set(Math.cos(a) * q, y, Math.sin(a) * q);
    t.set(-d.z, 0.15, d.x).normalize();
    u.crossVectors(d, t);
    // (none across the face)
    const face = d.z > 0.62 && d.y > -0.35 && d.y < 0.62 ? 0.45 : 1;
    const L = r * (0.24 + lot(i) * 0.26) * face;
    const [c1, c2] = [(lot(i + 900) - 0.5) * 2.4, (lot(i + 1700) - 0.5) * 2.4];
    const at = (k: number, side: number) => {
      p.copy(d).multiplyScalar(r * 0.74 + L * k).addScaledVector(t, c1 * L * k * k + side).addScaledVector(u, c2 * L * k * k);
      pos.push(p.x, Math.max(0.04 - r * 0.88, p.y), p.z);
      nor.push(d.x, d.y + 0.25, d.z);
      far.push(k);
    };
    const w = r * 0.019;
    at(0, -w); at(0, w); at(0.6, w * 0.8);
    at(0, -w); at(0.6, w * 0.8); at(0.6, -w * 0.8);
    at(0.6, -w * 0.8); at(0.6, w * 0.8); at(1, 0);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
  let n = 0;
  s.add(m.leaflet, g, (_x, y, _z, out) => out.copy(lo).lerp(hi, 0.25 + 0.55 * far[n++] + 0.2 * sm(y, 0, r * 2)), [0, r * 0.88, 0]);
  for (const k of [-1, 1]) {
    s.add(m.gloss, ball(r * 0.27, 12, 9), '#ffffff', [k * r * 0.34, r * 1.12, r * 0.72]);
    s.add(m.gloss, ball(r * 0.13, 9, 7), '#120d0c', [k * r * 0.32, r * 1.13, r * 0.94]);
  }
  s.add(m.matte, taper([[-r * 0.3, r * 0.68, r * 0.86], [0, r * 0.56, r * 0.95], [r * 0.3, r * 0.68, r * 0.86]], [r * 0.03, r * 0.045, r * 0.03], 5, 8), '#2a1a1c');
  const top = s.at([0, r * 1.74, 0], [0, 0, 0.14]);
  if (wears === 'hat') {
    top.add(m.cloth, cyl(r * 0.62, r * 0.62, 0.08, 18), '#17161a');
    top.add(m.cloth, cyl(r * 0.36, r * 0.42, r * 0.8, 16), '#17161a', [0, r * 0.4, 0]);
    top.add(m.gloss, cyl(r * 0.375, r * 0.375, r * 0.16, 16), RED, [0, r * 0.14, 0]);
  } else if (wears === 'party') {
    top.add(m.gloss, cone(r * 0.42, r * 1.1, 14), stripes([PAPERS[Math.round(r * 40) % 5][0], '#e8c25a'], r * 0.24, 'y'), [0, r * 0.45, 0]);
    top.add(m.cloth, ball(r * 0.14, 8, 6), '#e9e2d0', [0, r * 1.02, 0]);
  } else if (wears === 'pearls') for (let i = 0; i < 11; i++) s.add(m.gloss, ball(r * 0.09, 7, 5), '#efe6da', [Math.sin((i - 5) * 0.27) * r * 0.86, r * (0.4 + Math.abs(i - 5) * 0.022), Math.cos((i - 5) * 0.27) * r * 0.92]);
  s.post(r * 0.9, r * 1.7);
}

// ───────────────────────────── chess ─────────────────────────────

type Man = 'pawn' | 'rook' | 'knight' | 'bishop' | 'queen' | 'king';
/** A chessman, about as tall as a player. */
export function chessman(s: Spot, kind: Man, white: boolean): void {
  const { m } = s.room;
  const lo = white ? '#b99a6a' : '#1c1412';
  const hi = white ? '#e6d2a6' : '#43302a';
  const H = { pawn: 3, rook: 3.4, knight: 3.8, bishop: 4.4, queen: 5, king: 5.6 }[kind];
  const paint = fade(lo, hi, 0, H * 0.9);
  const foot: [number, number][] = [[0, 0], [1.02, 0], [1.05, 0.3], [0.9, 0.46], [0.94, 0.62], [0.62, 0.85]];
  if (kind === 'pawn') s.add(m.varnish, turned([...foot, [0.4, 1.5], [0.36, 1.8], [0.62, 1.94], [0.3, 2.08], [0.5, 2.3], [0.56, 2.56], [0.4, 2.86], [0, 2.98]], 18), paint);
  else if (kind === 'rook') {
    s.add(m.varnish, turned([...foot, [0.56, 1.4], [0.54, 2.3], [0.84, 2.5], [0.84, 3.05], [0.56, 3.05], [0.56, 2.8], [0, 2.8]], 18), paint);
    for (let i = 0; i < 6; i++) s.add(m.varnish, block(0.36, 0.42, 0.3, 0.05), hi, [Math.cos((i / 6) * TAU) * 0.7, 3.2, Math.sin((i / 6) * TAU) * 0.7], [0, -(i / 6) * TAU + HALF, 0]);
  } else if (kind === 'knight') {
    s.add(m.varnish, turned([...foot, [0.6, 1.1], [0, 1.2]], 18), paint);
    s.add(m.varnish, plate((q) => {
      q.moveTo(-0.62, 0);
      q.bezierCurveTo(-0.95, 1.1, -0.65, 2.2, 0.05, 2.72);
      q.lineTo(0.2, 3);
      q.lineTo(0.42, 2.62);
      q.bezierCurveTo(0.8, 2.4, 1.0, 1.95, 1.3, 1.6);
      q.bezierCurveTo(1.36, 1.3, 1.08, 1.14, 0.86, 1.28);
      q.bezierCurveTo(0.6, 1.5, 0.45, 1.42, 0.32, 1.42);
      q.bezierCurveTo(0.6, 0.9, 0.72, 0.4, 0.62, 0);
    }, 0.52, 0.12), paint, [0, 0.95, 0]);
    for (const k of [-1, 1]) s.add(m.gloss, ball(0.09, 7, 5), white ? '#5a3a1c' : '#d9b98a', [0.6, 3.1, k * 0.36]);
  } else if (kind === 'bishop') s.add(m.varnish, turned([...foot, [0.4, 1.7], [0.34, 2.5], [0.66, 2.7], [0.36, 2.86], [0.56, 3.2], [0.5, 3.6], [0.16, 4.1], [0.2, 4.2], [0.14, 4.36], [0, 4.4]], 18), paint);
  else {
    s.add(m.varnish, turned([...foot, [0.44, 1.8], [0.36, 3], [0.74, 3.2], [0.4, 3.36], [0.56, 3.9], [0.74, 4.4], [0.6, 4.42], [0.3, 4.6], [0, 4.7]], 20), paint);
    if (kind === 'queen') for (let i = 0; i < 9; i++) s.add(m.varnish, ball(0.13, 7, 5), hi, [Math.cos((i / 9) * TAU) * 0.68, 4.5, Math.sin((i / 9) * TAU) * 0.68]);
    else {
      s.add(m.varnish, block(0.2, 0.86, 0.16, 0.04), hi, [0, 5.08, 0]);
      s.add(m.varnish, block(0.6, 0.2, 0.16, 0.04), hi, [0, 5.2, 0]);
    }
  }
}

// ───────────────────────────── the table ─────────────────────────────

const TOP = 22.6;
const BEAM = 17.8;

/** A chair with a woven seat, as old as the table. */
function chair(s: Spot): void {
  const { m } = s.room;
  const W = fade('#5a4024', '#8d6a42', 0, 14);
  for (const x of [-6, 6]) {
    s.add(m.varnish, turned([[0.62, 0], [0.8, 0.5], [0.9, 6], [0.95, 14]], 10), W, [x, 0, 6]);
    s.add(m.varnish, taper([[x, 0, -7.4], [x * 0.99, 7, -6.4], [x * 0.98, 14, -6], [x * 0.95, 23, -7], [x * 0.92, 31.5, -8.6]], [0.75, 0.9, 0.95, 0.8, 0.6], 9, 14), W);
    s.add(m.varnish, cyl(0.42, 0.42, 12.6, 8), W, [x, 5.4, -0.3], [HALF, 0, 0]);
    s.post(0.85, 14, x, 6);
    s.post(0.85, 30, x, -7);
  }
  s.add(m.varnish, cyl(0.45, 0.45, 12, 8), W, [0, 6.6, 6], [0, 0, HALF]);
  for (const [y, z] of [[20.5, -6.9], [25, -7.5], [29.5, -8.3]] as const) s.add(m.varnish, box(11.6, 2.2, 0.7, 0.3, 1), W, [0, y, z], [-0.14, 0, 0]);
  // paper cord, woven from all four sides towards the middle
  s.add(m.cloth, sheet(24, 24, (u, v) => {
    const [x, z] = [(u - 0.5) * 13, (v - 0.5) * 13.4];
    return [x, 14.1 - 0.7 * Math.max(0, 1 - (x / 6.5) ** 2) * Math.max(0, 1 - (z / 6.7) ** 2), z];
  }).rotateX(0), (x, _y, z, out) => out.set(Math.abs(x) > Math.abs(z) ? (Math.sin(z * 11) > 0 ? '#b79a68' : '#9a7d4e') : Math.sin(x * 11) > 0 ? '#b08f5e' : '#947748'));
  s.add(m.cloth, box(13.4, 1.3, 13.8, 0.6, 1), '#8f7448', [0, 13.2, 0]);
  s.roof(6.6, 6.8, 12.4);
}

export function diningTable(room: Room, h: Hero): void {
  const { m } = room;
  const s = room.zone('table').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]);
  const [W, D] = [58, 35];
  const wood = fade('#4a321c', '#7d5a34', 0, 20);
  for (const x of [-W / 2 + 3, W / 2 - 3]) for (const z of [-D / 2 + 3, D / 2 - 3]) {
    s.add(m.varnish, turned([[1.3, 0], [1.7, 0.6], [1.2, 1.5], [1.5, 2.6], [1.9, 6], [1.5, 9.6], [2.1, 10.4], [1.5, 11.2], [2.2, 12.4], [2.3, 18]], 20), wood, [x, 0, z]);
    s.post(1.8, 18, x, z);
  }
  for (const k of [-1, 1]) {
    s.add(m.varnish, block(W - 6, 3.4, 1.4, 0.3), wood, [0, TOP - 3.4, k * (D / 2 - 3)]);
    s.add(m.varnish, block(1.4, 3.4, D - 6, 0.3), wood, [k * (W / 2 - 3), TOP - 3.4, 0]);
  }
  s.add(m.varnish, block(W, 1.6, D, 0.6), wood, [0, TOP - 0.9, 0]);
  // on the underside: chewing gum, and what the children wrote there in 1974
  for (const [x, z, c] of [[-20, 6, '#c98a94'], [-12, -9, '#a8b98a'], [-23, -3, '#c98a94']] as const) s.add(m.gloss, ball(0.7, 10, 7), c, [x, TOP - 1.8, z], [0, 0, 0], [1, 0.4, 0.8]);
  cloth(s, W, D);
  // (up there nothing can throw a shadow on the field)
  setTable(room.zone('east', true).at([h.x, 0, h.z], [0, h.rot ?? 0, 0]).at([0, TOP + 0.12, 0]));
  s.roof(W / 2, D / 2, BEAM);
  // the chairs: two were pushed back when the fireworks began
  chair(s.at([15.2, 0, -17]));
  chair(s.at([31, 0, -21], [0, -0.35, 0]));
  chair(s.at([-15, 0, 19.5], [0, Math.PI + 0.12, 0]));
  chair(s.at([7, 0, 21], [0, Math.PI - 0.2, 0]));
  chair(s.at([37, 0, 1], [0, -HALF, 0]));
  underTable(room.zone('bits').at([h.x, 0, h.z], [0, h.rot ?? 0, 0]));
}

/** White linen with a red border; it hangs in folds, and its corners nearly reach the players' heads. */
function cloth(s: Spot, W: number, D: number): void {
  const { m } = s.room;
  const [hw, hd, r] = [W / 2 + 0.3, D / 2 + 0.3, 2.2];
  const sides = [hw * 2 - r * 2, hd * 2 - r * 2, hw * 2 - r * 2, hd * 2 - r * 2];
  const arc = (HALF * r);
  const total = sides[0] * 2 + sides[1] * 2 + arc * 4;
  /** A point on the table's edge, and the way out from there. */
  const edge = (u: number): [number, number, number, number, number] => {
    let d = u * total;
    for (let k = 0; k < 4; k++) {
      const [cx, cz] = [[-hw + r, -hd + r], [hw - r, -hd + r], [hw - r, hd - r], [-hw + r, hd - r]][k];
      const [nx, nz] = [[0, -1], [1, 0], [0, 1], [-1, 0]][k];
      const [tx, tz] = [[1, 0], [0, 1], [-1, 0], [0, -1]][k];
      if (d < sides[k]) return [cx + nx * r + tx * d, cz + nz * r + tz * d, nx, nz, 0];
      d -= sides[k];
      const [ex, ez] = [cx + tx * sides[k], cz + tz * sides[k]];
      if (d < arc) {
        const a = d / r;
        const [ox, oz] = [nx * Math.cos(a) + tx * Math.sin(a), nz * Math.cos(a) + tz * Math.sin(a)];
        return [ex + ox * r, ez + oz * r, ox, oz, Math.sin((d / arc) * Math.PI)];
      }
      d -= arc;
    }
    return edge(0);
  };
  const paint = (x: number, y: number, z: number, out: THREE.Color) => {
    void x;
    void z;
    const v = (TOP - y) / 9;
    out.set('#cfc7b6').multiplyScalar(0.92 - 0.24 * Math.max(0, v));
    if (v > 0.7 && v < 0.94) out.set('#a3262e').multiplyScalar(0.85);
  };
  const N = 260;
  s.add(m.drape, sheet(N, 12, (u, v0) => {
    const v = 1 - v0;
    const [x, z, nx, nz, corner] = edge(u % 1);
    // the folds open downwards; at the corners the cloth hangs in a long tip
    const L = 8.6 + corner * 4.4;
    const f = (Math.sin(u * total * 0.62) * 0.75 + Math.sin(u * total * 0.27 + 1) * 0.5) * v * 1.05;
    const o = 0.15 + v * (0.7 + corner * 1.1) + f * (1 - corner * 0.5);
    return [x + nx * o, TOP + 0.1 - v * L, z + nz * o];
  }), paint);
  s.add(m.cloth, block(W + 0.7, 0.3, D + 0.7, 0.2), '#cfc7b6', [0, TOP, 0]);
}

/** What's left of the dinner. From the floor you see the tall things; from the air all of it. */
function setTable(s: Spot): void {
  const { m, glows } = s.room;
  const top = kransekage(s.at([-14, 0.4, -3]), 13, 5.6);
  s.add(m.gloss, turned([[0, 0], [6.6, 0], [7.4, 0.5], [7.2, 0.6], [0, 0.4]], 30), '#d9d6cc', [-14, 0, -3]);
  flag(s.at([-14, top - 0.6, -3]), 6, 4.2);
  for (let i = 0; i < 6; i++) flag(s.at([-14 + Math.cos(i * 1.05) * (4.4 - i * 0.35), 3 + i * 1.9, -3 + Math.sin(i * 1.05) * (4.4 - i * 0.35)], [0, i, -Math.cos(i * 1.05) * 0.5]), 3, 2);
  // two silver candelabra
  for (const x of [3, 21]) {
    const g = s.at([x, 0, 1]);
    g.add(m.metal, turned([[0, 0], [3, 0], [3.1, 0.4], [1.2, 1.2], [0.5, 2], [0.8, 4.5], [0.4, 6], [0.4, 11], [1, 11.6], [1, 12.2], [0, 12.2]], 18), '#c9c6bd');
    for (const k of [-1, 1]) {
      g.add(m.metal, taper([[0, 6.4, 0], [k * 2, 5.6, 0], [k * 3.8, 6.8, 0], [k * 4, 9.6, 0]], [0.34, 0.3, 0.34], 8, 14), '#c9c6bd');
      g.add(m.metal, turned([[0.3, 0], [1, 0.5], [1, 1], [0, 1]], 14), '#c9c6bd', [k * 4, 9.2, 0]);
    }
    for (const [dx, y, l] of [[-4, 10.1, 5], [0, 12.2, 6.2], [4, 10.1, 4.2]] as const) {
      g.add(m.wax, cyl(0.52, 0.48, l, 10), fade('#a02a30', '#e0584a', y, y + l), [dx, y + l / 2, 0]);
      glows.flame(g.out(dx, y + l, 0), 2.3, 2.4);
      glows.add(g.out(dx, y + l + 1, 0), 15, '#ff9b45', 0.42, 1);
    }
  }
  s.room.lamps.push({ p: s.out(3, 14, 1), r: 12, k: 0.4 }, { p: s.out(21, 14, 1), r: 12, k: 0.4 });
  s.add(m.metal, turned([[0, 0], [3.4, 0], [4.2, 6.6], [4.6, 7], [4, 7], [3.7, 6.4], [0, 6]], 24), '#b9bcc4', [11, 0, -5]);
  bottle(s.at([11.6, 3.2, -5], [0, 0, -0.2]), {});
  for (const [x, z] of [[-23, -11], [-4, -12], [16, -12], [-22, 11], [-3, 11], [16, 11.4]] as const) {
    s.add(m.gloss, turned([[0, 0.1], [2.2, 0.1], [3.7, 0.5], [3.6, 0.62], [2.2, 0.3], [0, 0.3]], 18), '#d9d6cc', [x, 0, z]);
    s.add(m.gold, ring(3.66, 0.07, 18, 3), '#c9973f', [x, 0.56, z], [HALF, 0, 0]);
    glass(s.at([x + 4.8, 0, z + (z > 0 ? -2.6 : 2.6)]), lot(x + 50));
    s.add(m.metal, block(0.4, 0.12, 5, 0.04), '#b9bcc4', [x + 4.6, 0.1, z]);
    s.add(m.cloth, turned([[2, 0], [1.4, 1.4], [0, 4.4]], 9), '#96202a', [x, 0.4, z]);
  }
  for (let i = 0; i < 7; i++) clementine(s.at([-3 + Math.cos(i * 1.05) * (i ? 1.9 : 0), 0.7 + (i ? 0 : 1.5), 1.6 + Math.sin(i * 1.05) * (i ? 1.9 : 0)]));
  s.add(m.gloss, turned([[0, 0], [2, 0], [3.4, 1.4], [3.8, 2.4], [3.5, 2.4], [2, 0.6], [0, 0.6]], 22), '#2a4a6a', [-3, 0, 1.6]);
  cracker(s.at([27, 0, -6], [0, 0.8, 0]), '#a3202c');
  cracker(s.at([-26.4, 0, 2], [0, 1.9, 0]), '#1f5f4e');
  const st = [['#d9a441', -20], ['#a3202c', 6], ['#3a78a8', 18]] as const;
  for (const [c, x] of st) streamer(s, [[x, 0, -9], [x + 4, 0, 2], [x - 2, 0, 12]], c, 6, 0.45, 0.5);
}

/** Under the table: what fell down in the course of the evening. */
function underTable(s: Spot): void {
  const { m } = s.room;
  // a napkin, still folded a little
  s.add(m.drape, sheet(18, 18, (u, v) => {
    const [x, z] = [(u - 0.5) * 11, (v - 0.5) * 11];
    const y = 0.12 + Math.max(0, Math.sin(x * 0.9 + z * 0.5) * Math.cos(z * 0.7 - x * 0.2)) * 0.95 * (1 - Math.max(Math.abs(u - 0.5), Math.abs(v - 0.5)) * 1.1);
    return [x, Math.max(0.1, y), z];
  }), (x, _y, z, out) => out.set(Math.max(Math.abs(x - 4), Math.abs(z - 8.6)) > 4.7 ? '#cbb98f' : '#96202a'), [4, 0, 8.6], [0, 0.5, 0]);
  const fork = s.at([-18, 0, 2.5], [0, 0.9, 0]);
  fork.add(m.metal, taper([[-4.4, 0.3, 0], [-1, 0.24, 0], [1.6, 0.4, 0], [2.4, 0.3, 0]], [0.42, 0.24, 0.2, 0.42], 8, 14), '#c3c6cc', [0, 0, 0], [0, 0, 0], [1, 0.7, 1]);
  fork.add(m.metal, block(1.3, 0.2, 1.7, 0.08), '#c3c6cc', [3, 0.32, 0]);
  for (let i = 0; i < 4; i++) fork.add(m.metal, block(2.6, 0.18, 0.2, 0.06), '#c3c6cc', [4.8, 0.4, -0.66 + i * 0.44], [0, 0, 0.1]);
  // a bite of kransekage, big as a bench
  const bite = s.at([-22.6, 0, -9.6], [0, 0.7, 0]);
  bite.add(m.cake, taper([[-3, 0.95, 0.9], [-1, 0.95, -0.2], [1, 0.95, -0.2], [3, 0.95, 0.9]], [0.95, 0.98, 0.95], 10, 16), '#cf9348');
  bite.add(m.gloss, taper([...Array(15).keys()].map((i): V3 => [-2.8 + i * 0.4, 1.75 + (i % 2) * 0.12, 0.62 - 0.3 * Math.cos((i - 7) * 0.4) + (i % 2 ? 0.5 : -0.4)]), [0.14, 0.14], 5, 50), '#f1e9d8');
  bite.solid(3.2, 1, 1.8, { z: 0.2 });
  marzipanPig(s.at([-8, 0, 6.4], [0, 2.4, 0]));
  s.post(1.7, 3.2, -8, 6.4);
  signpost(s.at([-12.4, 0, 7], [0, 2.8, 0.04]), 'MANDELGAVE\n(brugt)', { w: 4.4, h: 1.9, y: 2.8, key: 'mandel' });
  pepperNuts(s.at([-16, 0, -11]), 15, 3.4, true);
  clementine(s.at([-32.4, 0, 2.6]), false);
  s.post(1, 1.9, -32.4, 2.6);
  clementine(s.at([-8.4, 0, -11.6], [0, 1, 0]), true);
  s.post(1, 1.9, -8.4, -11.6);
  cork(s.at([-20.6, 0, -14.4]));
  s.post(0.8, 2.4, -20.6, -14.4);
  cork(s.at([-13, 0.86, 6.4], [HALF, 0, 0.7]));
  cracker(s.at([-23, 0, 6], [0, 2.2, 0]), '#274a86', true);
  // the bottle that rolled furthest is the end of the world here
  bottle(s.at([-20, 0, 10.6], [0, 0.12, 0]), { lying: true });
  s.solid(5, 1.5, 3.1, { x: -20, z: 10.6, rot: 0.12 });
  s.add(m.gloss, ball(3.4, 24, 6), '#c98f2f', [-12.6, 0, 12.4], [0, 0, 0], [1.35, 0.025, 0.8]);
}
