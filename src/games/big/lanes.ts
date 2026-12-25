import * as THREE from 'three';
import { iceMaterial } from '../../engine/gfx/materials.ts';
import { surface } from '../../engine/gfx/surface.ts';
import { ball, cyl, ring, turned } from '../../figures/shapes.ts';
import { canvasTex } from '../kit.ts';
import { Build, box, stripes, type Mats } from '../worlds/kit.ts';
import { PIN_MID } from './pins.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Keglekampen's lanes: a long run down from a tower, over a couple of bumps,
//  to a deck with gutters. And the ones who have to stand at the end of it.
//  Every player has one: they lie side by side.
// ─────────────────────────────────────────────────────────────────────────────

export type LanePlace = 'slik' | 'skov' | 'maane';

/**
 * The middle of the pins, in z. (Four lanes are wider than the courts the worlds are
 * dressed for: so the alley stands in front of everything in the corners back there.)
 */
export const PIN_Z = 12;
/** Where the run starts and where the flat deck begins and ends, in z (it runs towards −z). */
export const TOP_Z = PIN_Z + 52;
export const DECK_Z = PIN_Z + 10;
export const DECK_END = PIN_Z - 5.6;
export const DECK_Y = 0.6;
export const BED = 3.35;
export const GUTTER = 1;
/** Half the run's width, up to the rim. */
export const HALF = 2.95;

/** The height of the run at z. */
export function runY(z: number): number {
  const t = THREE.MathUtils.clamp((z - DECK_Z) / (TOP_Z - DECK_Z), 0, 1);
  // steep at the top, flat at the bottom, with two bumps on the way
  const slope = DECK_Y + 11.2 * (t < 0.92 ? Math.pow(t / 0.92, 1.45) : 1);
  const bump = (at: number, w: number, h: number) => h * Math.exp(-(((z - at) / w) ** 2));
  return slope + bump(PIN_Z + 34.5, 2.6, 1.35) + bump(PIN_Z + 19.5, 2.4, 0.95);
}
/** The middle of the run, for the lane whose deck has its middle at `mid`. (The two teams' lanes are each other's mirror images.) */
export function runX(z: number, mid: number): number {
  const t = THREE.MathUtils.clamp((z - DECK_Z) / (TOP_Z - DECK_Z), 0, 1);
  const calm = THREE.MathUtils.smoothstep(t, 0, 0.14) * (1 - THREE.MathUtils.smoothstep(t, 0.84, 0.98));
  return mid + Math.sign(mid) * Math.sin(t * Math.PI * 2.35 + 0.5) * 2.1 * calm;
}
/** How the run's floor rises towards the rim. */
export const cross = (u: number): number => 0.75 * THREE.MathUtils.smoothstep(Math.abs(u), 1.5, HALF) ** 1.5;

const LOOK: Record<LanePlace, { floor: [string, string]; rim: [string, string]; post: string; deck: string; gutter: string }> = {
  slik: { floor: ['#ff86ae', '#ffa0c0'], rim: ['#fff6ec', '#e8384f'], post: '#fff4e6', deck: '#f6cfa0', gutter: '#6d3a22' },
  skov: { floor: ['#a9dcf6', '#c4ecff'], rim: ['#f4f9ff', '#f4f9ff'], post: '#7a5236', deck: '#c4ecff', gutter: '#e9f3ff' },
  maane: { floor: ['#48506a', '#535c78'], rim: ['#e9edf6', '#c5ccdb'], post: '#8f98ab', deck: '#5a637e', gutter: '#262b3b' },
};

/** Build one lane with its middle at `mid`. `bumpers`: soft edges along the gutters. */
export function buildLane(place: LanePlace, mats: Mats, mid: number, color: string, bumpers: boolean): THREE.Group {
  const root = new THREE.Group();
  const L = LOOK[place];
  const b = new Build();

  // ── the run: a cross-section pulled along the curve ──
  const cs: [number, number][] = [];
  for (let i = 0; i <= 16; i++) {
    const u = -HALF + (i / 16) * HALF * 2;
    cs.push([u, cross(u)]);
  }
  const rim: [number, number][] = [];
  for (let i = 0; i <= 8; i++) {
    const a = Math.PI - (i / 8) * Math.PI;
    rim.push([HALF + 0.3 + Math.cos(a) * 0.3, 0.75 + Math.sin(a) * 0.32]);
  }
  const under: [number, number][] = [[HALF + 0.6, 0.6], [HALF + 0.42, 0.05], [HALF * 0.6, -0.45], [0, -0.55], [-HALF * 0.6, -0.45], [-HALF - 0.42, 0.05], [-HALF - 0.6, 0.6]];
  const N = 150;
  const lo = new THREE.Color(L.floor[0]);
  const hi = new THREE.Color(L.floor[1]);
  const line = new THREE.Color(place === 'maane' ? '#8fd8ff' : '#ffffff');
  const run = sweep(cs, N, mid);
  const floorMat = place === 'maane' ? mats.get('metal', 1.6, { tint: 0.12 }) : place === 'skov' ? ice() : surface(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.24, clearcoat: 1, clearcoatRoughness: 0.06 }), { grain: 'none', size: 2, rimK: 0.15 });
  b.add(floorMat, run, (x, _y, z, c) => {
    const u = x - runX(z, mid);
    c.copy(lo).lerp(hi, 0.5 + 0.5 * Math.sin(z * 0.9));
    if (Math.abs(Math.abs(u) - 1.55) < 0.12) c.lerp(line, 0.75);
  });
  const rimMat = place === 'skov' ? mats.get('plaster', 1.2) : mats.get('gloss');
  const [ra, rb] = L.rim.map((c) => new THREE.Color(c));
  for (const s of [-1, 1]) {
    const g = sweep(rim.map(([u, v]) => [u * s, v] as [number, number]), N, mid, s < 0);
    b.add(rimMat, g, (x, _y, z, c) => c.copy(place === 'slik' ? (Math.sin(z * 2.1 + x * 1.3) > 0 ? ra : rb) : ra));
  }
  b.add(place === 'maane' ? mats.get('gloss') : mats.get('plaster', 1.4), sweep(under, N, mid), place === 'slik' ? '#f3a9c1' : place === 'skov' ? '#e2ecfa' : '#9aa3b8');
  // a string of lamps along each rim
  for (let z = DECK_Z + 1; z < TOP_Z; z += 2.4)
    for (const s of [-1, 1]) {
      const at: [number, number, number] = [runX(z, mid) + s * (HALF + 0.3), runY(z) + 1.2, z];
      if (place === 'maane') b.add(mats.get('glow'), box(0.16, 0.09, 1.5, 0.04, 2), color, [at[0], at[1] - 0.05, at[2]]);
      else b.add(mats.get(place === 'slik' ? 'jelly' : 'glow'), ball(place === 'slik' ? 0.24 : 0.13, 14, 10), place === 'slik' ? (Math.round(z / 2.4) % 2 ? color : '#fff2dd') : '#ffcf7a', at);
    }
  // ── legs ──
  for (let z = DECK_Z + 5; z < TOP_Z; z += 5.2)
    for (const s of [-1, 1]) {
      const h = runY(z);
      const x = runX(z, mid) + s * 2.1;
      const paint = place === 'slik' ? stripes(['#ffffff', '#e8384f'], 0.55) : L.post;
      const mat = place === 'skov' ? mats.get('bark', 0.6) : place === 'maane' ? mats.get('metal') : mats.get('gloss');
      b.add(mat, cyl(0.24, 0.2, h, 12), paint, [x, h / 2 - 0.3, z]);
      if (h > 3) b.add(mat, cyl(0.1, 0.1, 4.5, 8), L.post === '#fff4e6' ? '#ffd6e2' : L.post, [runX(z, mid), h * 0.45, z], [0, 0, s * 0.95]);
    }

  // ── the start tower: a platform with a railing and the team's flags ──
  const y0 = runY(TOP_Z);
  const x0 = runX(TOP_Z, mid);
  const wood = place === 'maane' ? mats.get('gloss') : place === 'skov' ? mats.get('wood', 1.2) : mats.get('gloss');
  const plank = place === 'maane' ? '#d5dbe8' : place === 'skov' ? '#a8764a' : '#8a4b2c';
  b.add(wood, box(7.6, 0.5, 6.4, 0.12), plank, [x0, y0 - 0.26, TOP_Z + 3.1]);
  for (const sx of [-1, 1]) {
    for (const sz of [0.3, 6]) b.add(wood, cyl(0.28, 0.28, y0 + 0.4, 14), place === 'slik' ? stripes(['#fff5ea', '#e8384f'], 0.7) : plank, [x0 + sx * 3.4, (y0 - 0.4) / 2, TOP_Z + sz]);
    b.add(wood, cyl(0.12, 0.12, 5.6, 10).rotateX(Math.PI / 2), color, [x0 + sx * 3.6, y0 + 1.2, TOP_Z + 3.2]);
    for (let z = 0.6; z < 6; z += 1.3) b.add(wood, cyl(0.07, 0.07, 1.2, 8), '#ffffff', [x0 + sx * 3.6, y0 + 0.6, TOP_Z + z]);
  }

  // ── the deck, its gutters and the walls (in Slikland the outer ones stick out over the edge of the cake) ──
  const dz = (DECK_Z + DECK_END) / 2;
  const len = DECK_Z - DECK_END;
  const x = mid;
  const deckMat = place === 'maane' ? mats.get('metal', 1.6, { tint: 0.12 }) : place === 'skov' ? floorMat : mats.get('stone', 0.9, { tint: 0.25, bump: 0.25 });
  b.add(deckMat, box(BED * 2, 0.5, len, 0.06), L.deck, [x, DECK_Y - 0.25, dz]);
  // the arrows to aim by, as in a real bowling hall, and a line in the team's colour
  const mark = place === 'maane' ? mats.get('glow') : mats.get('gloss', 1, { snow: 0 });
  for (let i = -3; i <= 3; i++) b.add(mark, new THREE.CylinderGeometry(0.24, 0.24, 0.03, 3).rotateY(Math.PI).scale(0.75, 1, 1.5), i ? color : '#ffffff', [x + i * 0.85, DECK_Y + 0.01, PIN_Z + 6.9 - (3 - Math.abs(i)) * 0.55]);
  for (let i = -3; i <= 3; i++) b.add(mark, cyl(0.09, 0.09, 0.03, 14), '#ffffff', [x + i * 0.85, DECK_Y + 0.01, PIN_Z + 8.6]);
  for (const s of [-1, 1]) b.add(mark, box(0.09, 0.03, len - 0.6, 0.01, 1), color, [x + s * (BED - 0.42), DECK_Y + 0.008, dz]);
  for (const s of [-1, 1]) {
    const gut = new THREE.CylinderGeometry(GUTTER * 0.55, GUTTER * 0.55, len, 18, 1, true, Math.PI / 2, Math.PI).rotateX(Math.PI / 2);
    const inside = gut.toNonIndexed();
    // seen from the inside
    const p = inside.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i += 3) {
      const [ax, ay, az] = [p.getX(i), p.getY(i), p.getZ(i)];
      p.setXYZ(i, p.getX(i + 1), p.getY(i + 1), p.getZ(i + 1));
      p.setXYZ(i + 1, ax, ay, az);
    }
    inside.computeVertexNormals();
    b.add(mats.get('gloss'), inside, L.gutter, [x + s * (BED + GUTTER * 0.5), DECK_Y + 0.02, dz]);
    b.add(rimMat, box(0.42, 0.95, len + 0.2, 0.18), place === 'slik' ? stripes([L.rim[0], L.rim[1]], 1.2, 'z') : L.rim[0], [x + s * (BED + GUTTER + 0.2), DECK_Y - 0.22, dz]);
    if (bumpers) b.add(mats.get('gloss'), new THREE.CapsuleGeometry(0.2, len - 1.4, 8, 16).rotateX(Math.PI / 2), color, [x + s * (BED + 0.08), DECK_Y + 0.42, dz + 0.4]);
    if (place === 'slik') for (let z = DECK_END + 0.8; z < DECK_Z; z += 3.5) b.add(mats.get('gloss'), cyl(0.24, 0.2, 2.6, 12), stripes(['#ffffff', '#e8384f'], 0.55), [x + s * (BED + GUTTER + 0.2), DECK_Y - 1.9, z]);
  }
  b.into(root);
  return root;
}

/** Ice you can paint lines on. */
function ice(): THREE.Material {
  const m = iceMaterial({ color: '#ffffff', deep: '#1f6aa8' });
  m.vertexColors = true;
  return m;
}

/** Pull a cross-section (u to the side, v up) along the run. */
function sweep(cs: [number, number][], n: number, mid: number, flip = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const idx: number[] = [];
  const m = cs.length;
  for (let i = 0; i <= n; i++) {
    const z = DECK_Z - 0.05 + (i / n) * (TOP_Z - DECK_Z + 0.4);
    const x = runX(z, mid);
    const y = runY(z);
    for (const [u, v] of cs) pos.push(x + u, y + v, z);
  }
  for (let i = 0; i < n; i++)
    for (let j = 0; j < m - 1; j++) {
      const a = i * m + j;
      const c = a + m;
      if (flip) idx.push(a, a + 1, c, c, a + 1, c + 1);
      else idx.push(a, c, a + 1, c, c + 1, a + 1);
    }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

// ───────────────────────────── the pins ─────────────────────────────

/** One pin with a face, its middle at the origin. `detail`: fewer corners for the ones that are only seen from far away. */
export function pinGeometry(place: LanePlace, mats: Mats, scared: boolean, gold: boolean, detail = 1): { geo: THREE.BufferGeometry; mat: THREE.Material } {
  const b = new Build();
  const n = (k: number) => (detail === 1 ? k : Math.max(5, Math.round(k * detail)));
  const orb = (r: number, w: number, h: number) => ball(r, n(w), n(h));
  const loop = (r: number, tube: number, seg: number, sides: number) => ring(r, tube, n(seg), n(sides));
  const rod = (r0: number, r1: number, h: number, seg: number) => cyl(r0, r1, h, n(seg));
  const lathe = (pts: [number, number][], seg: number) => turned(pts, n(seg));
  const pill = (r: number, len: number, cap: number, sides: number) => new THREE.CapsuleGeometry(r, len, Math.max(1, Math.round(cap * detail)), n(sides));
  const mat = mats.get(gold ? 'gold' : 'gloss', 1, gold || place === 'skov' ? { snow: 0 } : {});
  const c = (s: string) => (gold ? '#ffcf4a' : s);
  const y = (v: number) => v - PIN_MID;
  const eye = (x: number, yy: number, z: number, r: number, white = '#ffffff') => {
    const k = r * (scared ? 1.4 : 1.05);
    const front = z + k * 0.55;
    b.add(mat, orb(k * 1.14, 16, 12), '#2a1626', [x, yy, z - 0.02], [0, 0, 0], [1, scared ? 1.2 : 1, 0.55]);
    b.add(mat, orb(k, 16, 12), white, [x, yy, z], [0, 0, 0], [1, scared ? 1.2 : 1, 0.6]);
    // scared: tiny pupils, looking up at what's coming
    b.add(mat, orb(r * (scared ? 0.4 : 0.66), 12, 10), '#1c1420', [x * (scared ? 0.9 : 0.96), yy + (scared ? 0.02 : -0.01), front], [0, 0, 0], [1, 1, 0.45]);
    b.add(mat, orb(r * (scared ? 0.13 : 0.2), 8, 6), '#ffffff', [x * 0.96 + r * 0.16, yy + r * 0.22, front + r * 0.22]);
  };
  const mouth = (yy: number, z: number, col = '#4a1420') => {
    if (scared) {
      b.add(mat, orb(0.11, 16, 12), col, [0, yy - 0.04, z], [0, 0, 0], [0.85, 1.35, 0.45]);
      b.add(mat, orb(0.07, 12, 8), '#ff6b7a', [0, yy - 0.12, z + 0.025], [0, 0, 0], [0.9, 0.7, 0.45]);
    }
    else b.add(mat, loop(0.09, 0.024, 16, 6), col, [0, yy + 0.03, z], [0, 0, 0], [1.1, -0.7, 0.6]);
  };
  const arms = (col: string, hand: string, yy: number, r = 0.36) => {
    for (const s of [-1, 1]) {
      const up = scared ? 1 : 0;
      b.add(mat, pill(0.085, 0.36, 4, 10), c(col), [s * (r + (up ? 0.17 : 0.06)), y(yy + (up ? 0.22 : -0.16)), 0.05], [0, 0, up ? -s * 0.75 : s * 0.25]);
      b.add(mat, orb(0.12, 12, 10), c(hand), [s * (r + (up ? 0.34 : 0.13)), y(yy + (up ? 0.42 : -0.4)), 0.07]);
    }
  };
  if (place === 'slik') {
    // a marshmallow twist dipped in chocolate
    const body = lathe(smooth([[0.0001, 0], [0.34, 0.02], [0.46, 0.2], [0.51, 0.6], [0.46, 0.98], [0.3, 1.28], [0.22, 1.42], [0.24, 1.52], [0.36, 1.72], [0.38, 1.95], [0.3, 2.16], [0.14, 2.28], [0.0001, 2.3]], n(52)), 48);
    const [pink, cream, choc] = ['#ff4f86', '#fff3e6', '#4a2413'].map((k) => new THREE.Color(k));
    b.add(mat, body, (x, my, z, o) => {
      const yy = my + PIN_MID;
      const a = Math.atan2(z, x);
      if (gold) return void o.set('#ffcf4a');
      if (yy > 2.0 + 0.06 * Math.sin(a * 5) + 0.03 * Math.sin(a * 11)) return void o.copy(choc);
      o.copy(cream).lerp(pink, THREE.MathUtils.smoothstep(Math.sin(a * 3 + yy * 6), -0.12, 0.12));
    }, [0, -PIN_MID, 0]);
    for (let i = 0; i < 9; i++) b.add(mat, pill(0.025, 0.07, 2, 6), c(['#ffd23f', '#4fd1c5', '#ff5d8f', '#ffffff'][i % 4]), [Math.cos(i * 2.4) * 0.2, y(2.2), Math.sin(i * 2.4) * 0.2], [i, i * 2, 0]);
    arms('#4a2413', '#fff6ef', 1.12, 0.42);
    eye(-0.145, y(1.84), 0.32, 0.115);
    eye(0.145, y(1.84), 0.32, 0.115);
    for (const s of [-1, 1]) b.add(mat, orb(0.06, 10, 8), c('#ff9db8'), [s * 0.25, y(1.66), 0.29], [0, 0, 0], [1, 0.7, 0.4]);
    mouth(y(1.66), 0.34);
  } else if (place === 'skov') {
    // a penguin: born in evening dress, and with a party hat it's ready for New Year's Eve
    const [coat, shirt, orange] = ['#232b45', '#f6f8fc', '#ff9a24'];
    b.add(mat, lathe(smooth([[0.0001, 0], [0.34, 0.02], [0.47, 0.2], [0.52, 0.58], [0.47, 0.98], [0.36, 1.28], [0.32, 1.44], [0.36, 1.64], [0.33, 1.84], [0.2, 1.98], [0.0001, 2.01]], n(34)), 34), c(coat), [0, -PIN_MID, 0]);
    // (it sticks out far enough to cross the coat at a good angle: otherwise the edge gets ragged)
    b.add(mat, orb(0.42, 34, 26), c(shirt), [0, y(0.72), 0.3], [0, 0, 0], [1, 1.42, 0.66]);
    b.add(mat, rod(0.17, 0.03, 0.34, 8), c(coat), [0, y(0.16), -0.5], [-2, 0, 0], [1, 1, 0.5]);
    for (let i = 0; i < 3; i++) b.add(mat, orb(0.034, 9, 7), c('#ffd45e'), [0, y(0.48 + i * 0.25), [0.555, 0.578, 0.54][i]], [0, 0, 0], [1, 1, 0.5]);
    for (const s of [-1, 1]) {
      b.add(mat, orb(0.17, 14, 8), c(orange), [s * 0.2, y(0.07), 0.36], [0, s * 0.25, 0], [1, 0.42, 1.4]);
      b.add(mat, orb(0.18, 18, 14), c(shirt), [s * 0.115, y(1.68), 0.215], [0, 0, 0], [1, 1.12, 0.94]);
      // the flippers: straight down, or up in the air
      b.add(mat, orb(0.36, 16, 12), c(coat), scared ? [s * 0.62, y(1.34), 0.03] : [s * 0.56, y(0.86), 0.03], [0, 0, scared ? -s * 0.75 : s * 0.24], [0.26, 1, 0.56]);
      // the bow tie
      b.add(mat, rod(0.025, 0.1, 0.17, 10), c('#e8304a'), [s * 0.1, y(1.335), 0.37], [0, -s * 0.24, -s * Math.PI / 2], [1.25, 1, 0.6]);
      eye(s * 0.125, y(1.72), 0.35, 0.082);
    }
    b.add(mat, orb(0.05, 10, 8), c('#c01c36'), [0, y(1.335), 0.39]);
    // the beak: wide open, or shut
    if (scared) {
      b.add(mat, orb(0.14, 20, 15), c(orange), [0, y(1.54), 0.37], [0, 0, 0], [1.05, 1.32, 0.66]);
      b.add(mat, rod(0.1, 0.012, 0.2, 14).rotateX(Math.PI / 2 - 0.5), c(orange), [0, y(1.68), 0.45], [0, 0, 0], [1.1, 0.7, 1]);
      mouth(y(1.565), 0.43);
    } else b.add(mat, rod(0.105, 0.012, 0.24, 14).rotateX(Math.PI / 2), c(orange), [0, y(1.55), 0.45], [0, 0, 0], [1.2, 0.85, 1]);
    const paper = ['#2b8fe0', '#ffd23f', '#ff4f86'].map((k) => new THREE.Color(k));
    const [tip, side] = [scared ? -0.24 : -0.08, scared ? 0 : -0.16];
    b.add(mat, lathe([[0.0001, -0.02], [0.24, -0.02], ...Array.from({ length: 13 }, (_, i): [number, number] => [0.27 * (1 - i / 12), (i / 12) * 0.68])], 36), (x, yy, z, o) => {
      if (gold) return void o.set('#ffcf4a');
      // stripes that wind their way up
      const a = (Math.atan2(z, x) / 6.2832) * 3 + (yy - y(1.87)) * 4.2;
      o.copy(paper[((Math.floor(a) % 3) + 3) % 3]);
    }, [0, y(1.87), -0.02], [tip, 0, side]);
    b.add(mat, loop(0.268, 0.042, 26, 8).rotateX(Math.PI / 2), c(shirt), [0, y(1.88), -0.02], [tip, 0, side]);
    for (let i = 0; i < 9; i++) b.add(mat, pill(0.017, 0.12, 2, 6), c(['#ffd23f', '#ff8fb4', '#ffffff'][i % 3]), [-0.69 * Math.sin(side) + Math.cos(i * 2.4) * 0.05, y(1.87) + 0.69 * Math.cos(tip) + 0.04, -0.02 + 0.69 * Math.sin(tip) + Math.sin(i * 2.4) * 0.05], [Math.sin(i * 2.4) * 0.8, 0, -Math.cos(i * 2.4) * 0.8]);
  } else {
    // an astronaut with a big round visor
    b.add(mat, lathe([[0.0001, 0], [0.34, 0.02], [0.46, 0.22], [0.5, 0.62], [0.42, 1.02], [0.27, 1.32], [0.0001, 1.38]], 32), (_x, yy, _z, o) => void o.set(gold ? '#ffcf4a' : yy < 0.2 ? '#c4cbd8' : Math.abs(yy - 0.95) < 0.045 ? '#ff7a3c' : '#f3f6fb'), [0, -PIN_MID, 0]);
    b.add(mat, orb(0.42, 30, 22), c('#f3f6fb'), [0, y(1.72), 0]);
    b.add(mat, orb(0.36, 28, 20), gold ? '#7a4a08' : '#172447', [0, y(1.72), 0.11], [0, 0, 0], [0.95, 0.88, 0.95]);
    b.add(mat, box(0.5, 0.56, 0.26, 0.09), c('#aeb7c8'), [0, y(1.02), -0.42]);
    b.add(mat, box(0.26, 0.17, 0.08, 0.03, 2), c('#5b6478'), [0, y(1.02), 0.4]);
    for (const [i, col] of ['#ff5a5a', '#ffd23f', '#58e08a'].entries()) b.add(mat, orb(0.03, 8, 6), col, [(i - 1) * 0.07, y(1.02), 0.45]);
    b.add(mat, rod(0.02, 0.02, 0.24, 6), c('#aeb7c8'), [0.22, y(2.16), -0.06]);
    b.add(mat, orb(0.055, 10, 8), c('#ff5a5a'), [0.22, y(2.3), -0.06]);
    arms('#f3f6fb', '#ff7a3c', 1.08, 0.4);
    eye(-0.13, y(1.76), 0.42, 0.085);
    eye(0.13, y(1.76), 0.42, 0.085);
    if (scared) mouth(y(1.56), 0.45, '#e85a7a');
    else b.add(mat, loop(0.08, 0.02, 16, 6), '#cfe6ff', [0, y(1.6), 0.45], [0, 0, 0], [1.1, -0.6, 0.6]);
  }
  if (gold) for (let i = 0; i < 5; i++) b.add(mat, rod(0.08, 0.001, 0.28, 8), '#ffe9a0', [Math.cos((i / 5) * 6.283) * 0.24, y(2.38), Math.sin((i / 5) * 6.283) * 0.24]);
  const holder = new THREE.Group();
  const [mesh] = b.into(holder);
  return { geo: mesh.geometry, mat };
}

/** The same profile with more points on it, softly rounded. */
function smooth(p: [number, number][], n: number): [number, number][] {
  const c = new THREE.CatmullRomCurve3(p.map(([x, y]) => new THREE.Vector3(x, y, 0)), false, 'centripetal');
  return c.getPoints(n).map((q) => [Math.max(0.0001, q.x), q.y]);
}

/** The forest's snow lies where the wind has put it: off the lanes with it (`half` = how far out to the sides), into a bank all around them. */
export function shovel(world: THREE.Object3D, half: number): void {
  const snow = world.getObjectByName('drifts') as THREE.Mesh | undefined;
  if (!snow) return;
  const { smoothstep, lerp } = THREE.MathUtils;
  const p = snow.geometry.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    // (0 = shovelled, 1 = nobody has been there)
    const wild = Math.max(smoothstep(Math.abs(p.getX(i)), half, half + 2.2), 1 - smoothstep(p.getZ(i), 1.6, 4));
    p.setY(i, lerp(Math.min(y, 0.05 + Math.min(0.12, Math.max(0, y) * 0.1)), y, wild));
  }
  p.needsUpdate = true;
  snow.geometry.computeVertexNormals();
}

/** A warning over something that stands in the way. You see it through whoever is on the ball. */
export function warning(): THREE.Sprite {
  const m = new THREE.SpriteMaterial({ map: warnTex(), depthTest: false, transparent: true, fog: false });
  m.color.setScalar(1.3);
  const s = new THREE.Sprite(m);
  s.scale.setScalar(1.7);
  s.renderOrder = 20;
  s.visible = false;
  return s;
}
function warnTex(): THREE.CanvasTexture {
  return canvasTex(128, 128, (g) => {
    g.lineJoin = 'round';
    g.beginPath();
    g.moveTo(64, 18);
    g.lineTo(112, 104);
    g.lineTo(16, 104);
    g.closePath();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 26;
    g.stroke();
    g.strokeStyle = g.fillStyle = '#e8203a';
    g.lineWidth = 14;
    g.stroke();
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(57, 40, 14, 36, 6);
    g.roundRect(57, 83, 14, 14, 6);
    g.fill();
  });
}

/** Something in the way on the run. */
export function hurdle(place: LanePlace, mats: Mats, i: number): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  if (place === 'slik') {
    const c = ['#ff4d6d', '#7ed957', '#ffb020', '#9b6bff'][i % 4];
    b.add(mats.get('jelly'), turned(smooth([[0.0001, 0], [0.74, 0.02], [0.78, 0.25], [0.62, 0.8], [0.3, 1.1], [0.0001, 1.15]], 18), 30), c);
    for (let k = 0; k < 40; k++) {
      const a = k * 2.4;
      const h = (k / 40) * 1.05;
      const r = 0.77 * Math.sqrt(Math.max(0, 1 - (h / 1.2) ** 2.2)) + 0.01;
      b.add(mats.get('sugar', 0.3), box(0.06, 0.06, 0.06, 0.012, 1), '#ffffff', [Math.cos(a) * r, h, Math.sin(a) * r], [a, a * 2, 0]);
    }
  } else if (place === 'skov') {
    // a little snowman who had other plans
    const m = mats.get('plaster', 0.8);
    b.add(m, ball(0.66, 26, 20), '#eef4ff', [0, 0.55, 0]);
    b.add(m, ball(0.44, 24, 18), '#eef4ff', [0, 1.32, 0]);
    b.add(mats.get('matte'), cyl(0.09, 0.001, 0.42, 10).rotateX(Math.PI / 2), '#ff8a2a', [0, 1.34, 0.6]);
    for (const s of [-1, 1]) {
      b.add(mats.get('gloss'), ball(0.05, 8, 6), '#16161c', [s * 0.15, 1.46, 0.39]);
      b.add(mats.get('bark', 0.3), cyl(0.035, 0.03, 0.8, 6), '#5d412c', [s * 0.85, 1.0, 0], [0, 0, -s * 0.95]);
    }
    b.add(mats.get('cloth', 0.4), cyl(0.3, 0.27, 0.42, 20), '#23232c', [0, 1.88, 0]);
    b.add(mats.get('cloth', 0.4), cyl(0.46, 0.46, 0.05, 24), '#23232c', [0, 1.68, 0]);
    b.add(mats.get('knit', 0.4), ring(0.4, 0.11, 24, 10).rotateX(Math.PI / 2), ['#d8433b', '#2f8f5b', '#3468c0'][i % 3], [0, 1.03, 0]);
  } else {
    // a crystal from down below
    const c = i % 2 ? '#59f0e0' : '#c98bff';
    for (let k = 0; k < 6; k++) {
      const a = (k / 6) * 6.283 + i;
      const h = k === 0 ? 1.7 : 0.7 + (k % 3) * 0.28;
      b.add(mats.get('jelly'), new THREE.CylinderGeometry(0.001, 0.2, h * 0.35, 6), c, [Math.cos(a) * (k ? 0.42 : 0), h * 0.82, Math.sin(a) * (k ? 0.42 : 0)], [k ? Math.sin(a) * 0.4 : 0, 0, k ? -Math.cos(a) * 0.4 : 0]);
      b.add(mats.get('jelly'), new THREE.CylinderGeometry(0.2, 0.16, h * 0.66, 6), c, [Math.cos(a) * (k ? 0.36 : 0), h * 0.33, Math.sin(a) * (k ? 0.36 : 0)], [k ? Math.sin(a) * 0.4 : 0, 0, k ? -Math.cos(a) * 0.4 : 0]);
    }
    b.add(mats.get('stone', 0.6), ball(0.7, 16, 10), '#8a8f9c', [0, 0, 0], [0, 0, 0], [1, 0.3, 1]);
  }
  b.into(g);
  return g;
}

/**
 * The line on the run in front of the ball: where it's heading. It turns red
 * when something stands in the way.
 */
export class Guide {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pos: Float32Array;
  private red = 0;
  private k = 0;
  private static readonly N = 28;
  private static readonly LEN = 19;

  constructor(color: string) {
    const n = Guide.N;
    this.pos = new Float32Array(n * 2 * 3);
    const uv = new Float32Array(n * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i < n; i++) {
      uv.set([0, i / (n - 1), 1, i / (n - 1)], i * 4);
      if (i < n - 1) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 2, i * 2 + 1, i * 2 + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        uniforms: { uCol: { value: new THREE.Color(color) }, uRed: { value: 0 }, uK: { value: 0 }, uTime: { value: 0 } },
        vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          varying vec2 vP; uniform vec3 uCol; uniform float uRed, uK, uTime;
          void main() {
            float s = abs(vP.x - 0.5) * 2.0;
            // chevrons that run ahead
            float y = vP.y * 9.0 + s * 0.42 - uTime * 2.4;
            float a = smoothstep(0.0, 0.12, fract(y)) * (1.0 - smoothstep(0.5, 0.62, fract(y)));
            a *= (1.0 - smoothstep(0.8, 1.0, s)) * (1.0 - smoothstep(0.55, 1.0, vP.y)) * smoothstep(0.0, 0.08, vP.y);
            vec3 c = mix(uCol * 1.15, vec3(1.0, 0.06, 0.1) * (1.6 + 0.3 * sin(uTime * 7.0)), uRed);
            gl_FragColor = vec4(c, a * uK * mix(0.85, 1.0, uRed));
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.userData.noShadow = true;
    this.mesh.renderOrder = 3;
  }

  update(dt: number, time: number, mid: number, u: number, z: number, r: number, danger: boolean, on: boolean): void {
    this.red += ((danger ? 1 : 0) - this.red) * Math.min(1, dt * 14);
    this.k += ((on ? 1 : 0) - this.k) * Math.min(1, dt * 8);
    const m = this.mesh.material.uniforms;
    m.uRed.value = this.red;
    m.uK.value = this.k;
    m.uTime.value = time;
    this.mesh.visible = this.k > 0.01;
    if (!this.mesh.visible) return;
    const w = r * 0.6;
    for (let i = 0; i < Guide.N; i++) {
      const zz = z - r * 0.9 - (i / (Guide.N - 1)) * Guide.LEN;
      const x = runX(zz, mid) + u;
      for (const s of [0, 1]) {
        const uu = u + (s ? w : -w);
        this.pos.set([x + (s ? w : -w), runY(zz) + (zz < DECK_Z ? 0 : cross(uu)) + 0.07, zz], (i * 2 + s) * 3);
      }
    }
    this.mesh.geometry.attributes.position.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
