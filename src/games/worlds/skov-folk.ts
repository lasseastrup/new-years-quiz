import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { Fur, type FurOpts } from '../../engine/gfx/fur.ts';
import { ball, cone, cyl, ring, taper, turned, type Paint, type V3 } from '../../figures/shapes.ts';
import { FurTube } from './creature.ts';
import { Build, box, stripes, type Ctx, type Mats } from './kit.ts';
import { Grove, stuff, type Part } from './skov-set.ts';
import { SNOW, lumpGeo } from './skov-snow.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Those who live in the forest (apart from Børge): squirrels who are on their
//  way to a party, a snowman who has had his cocoa, a fox with its eye on the
//  cake, a deer, and bullfinches.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sm = THREE.MathUtils.smoothstep;

/** A Part or a Build: both collect pieces the same way. */
interface Collects {
  add(mat: THREE.Material, geo: THREE.BufferGeometry, paint: Paint, pos?: V3, rot?: V3, scale?: V3 | number): unknown;
}

// ───────────────────────────── the guests ─────────────────────────────

export interface GuestOpts {
  coat?: string;
  /** Two colours for the stripes of the hat. */
  hat?: [string, string];
  fur?: string;
  /** What the arms do: hang, hold on to a tree, hold something out in front, or wave. */
  arms?: 'down' | 'peek' | 'hold' | 'wave' | 'up';
  sits?: boolean;
  /** All of one material, for those who stand far away: then they are only drawn once. */
  plain?: boolean;
}

/** Turned straight towards you all over: then no snow settles on it, and it stays as dark as it is. */
const facing = (g: THREE.BufferGeometry): THREE.BufferGeometry => {
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < n.count; i++) n.setXYZ(i, 0, 0, 1);
  return g;
};

/** A squirrel dressed for New Year's Eve, about 1.8 units high with its hat on: a warm coat, a party hat, and safety goggles. It faces +z. */
export function guest(to: Collects, mats: Mats, o: GuestOpts = {}): void {
  const wool = stuff.cloth(mats);
  const gloss = o.plain ? wool : stuff.gloss(mats);
  const { coat = '#3c58b8', hat = ['#ffd23f', '#e8509a'], fur = '#c06a30', arms = 'down' } = o;
  const pale = '#f8e6cc';
  const low = o.sits ? -0.2 : 0;
  const y = (v: number) => v + low;
  for (const s of [-1, 1]) {
    if (o.sits) {
      to.add(wool, taper([[s * 0.12, 0.12, 0.1], [s * 0.15, 0.16, 0.38], [s * 0.17, 0.1, 0.6]], [0.11, 0.1, 0.09], 8, 8), fur);
      to.add(wool, ball(0.13, 10, 8), '#4a3a5c', [s * 0.17, 0.13, 0.68], [-1.1, 0, 0], [0.95, 0.75, 1.5]);
    } else {
      to.add(wool, cyl(0.095, 0.1, 0.26, 9), fur, [s * 0.13, 0.2, 0]);
      to.add(wool, ball(0.13, 10, 8), '#4a3a5c', [s * 0.14, 0.09, 0.07], [0, s * 0.2, 0], [0.95, 0.72, 1.55]);
    }
  }
  // the coat, its buttons, and a scarf
  to.add(wool, turned([[0.02, y(0.24)], [0.32, y(0.24)], [0.36, y(0.33)], [0.33, y(0.52)], [0.25, y(0.74)], [0.17, y(0.86)], [0.02, y(0.88)]], 16), coat);
  for (let i = 0; i < 3; i++) to.add(gloss, ball(0.032, 6, 4), '#ffd23f', [0, y(0.4 + i * 0.14), 0.36 - i * 0.035]);
  to.add(wool, ring(0.185, 0.062, 16, 7), hat[1], [0, y(0.84), 0.01], [Math.PI / 2 - 0.08, 0, 0]);
  to.add(wool, taper([[0.1, y(0.84), 0.2], [0.14, y(0.68), 0.31], [0.16, y(0.52), 0.35]], [0.05, 0.055, 0.05], 6, 6), hat[1]);
  const hands: Record<NonNullable<GuestOpts['arms']>, [V3, V3][]> = {
    down: [[[-0.38, 0.6, 0.06], [-0.36, 0.42, 0.16]], [[0.38, 0.6, 0.06], [0.36, 0.42, 0.16]]],
    peek: [[[-0.36, 0.72, 0.14], [-0.3, 0.86, 0.36]], [[0.36, 0.72, 0.14], [0.3, 0.84, 0.36]]],
    hold: [[[-0.34, 0.6, 0.18], [-0.14, 0.6, 0.42]], [[0.34, 0.6, 0.18], [0.14, 0.64, 0.44]]],
    wave: [[[-0.38, 0.6, 0.06], [-0.36, 0.42, 0.16]], [[0.42, 0.82, 0.06], [0.52, 1.08, 0.1]]],
    up: [[[-0.42, 0.85, 0.06], [-0.46, 1.14, 0.1]], [[0.42, 0.85, 0.06], [0.46, 1.14, 0.1]]],
  };
  for (const [i, [a, b]] of hands[arms].entries()) {
    const x = i ? 1 : -1;
    to.add(wool, taper([[x * 0.2, y(0.76), 0], [a[0], y(a[1]), a[2]], [b[0], y(b[1]), b[2]]], [0.12, 0.105, 0.085], 8, 9), coat);
    to.add(wool, ball(0.09, 9, 7), fur, [b[0], y(b[1]), b[2]]);
  }
  // the tail is as big as the rest
  to.add(wool, taper([[0, y(0.36), -0.24], [0, y(0.42), -0.58], [0, y(0.82), -0.74], [0, y(1.2), -0.6], [0, y(1.4), -0.82]], [0.09, 0.19, 0.25, 0.21, 0.05], 10, 14), fur);
  to.add(wool, taper([[0, y(1.16), -0.68], [0, y(1.32), -0.76], [0, y(1.44), -0.9]], [0.17, 0.13, 0.02], 8, 6), pale);
  // the head: pale round the mouth, two teeth, and ears with tufts
  to.add(wool, ball(0.245, 16, 12), fur, [0, y(1.05), 0.02], [0, 0, 0], [1.04, 0.95, 0.96]);
  to.add(wool, ball(0.13, 12, 9), pale, [0, y(0.97), 0.17], [0, 0, 0], [1.2, 0.8, 1]);
  to.add(wool, ball(0.042, 8, 6), '#33201c', [0, y(1.02), 0.3], [0, 0, 0], [1.2, 0.85, 0.9]);
  to.add(gloss, box(0.075, 0.075, 0.025, 0.008, 1), '#ffffff', [0, y(0.885), 0.268], [0.2, 0, 0]);
  for (const s of [-1, 1]) {
    if (o.plain) {
      to.add(wool, facing(ball(0.056, 9, 7)), '#17120f', [s * 0.1, y(1.1), 0.225]);
      to.add(wool, facing(ball(0.017, 5, 4)), '#ffffff', [s * 0.1 + 0.02, y(1.122), 0.274]);
    } else to.add(gloss, ball(0.047, 9, 7), '#17120f', [s * 0.1, y(1.1), 0.225]);
    to.add(wool, cone(0.08, 0.26, 8), fur, [s * 0.185, y(1.3), -0.02], [0, 0, -s * 0.24]);
    to.add(wool, cone(0.026, 0.17, 6), '#5a2f1c', [s * 0.219, y(1.44), -0.02], [0, 0, -s * 0.22]);
    to.add(gloss, ring(0.088, 0.024, 14, 5), '#ffd23f', [s * 0.1, y(1.1), 0.245], [0, s * 0.2, 0]);
  }
  // (the elastic goes round the back, not across the eyes)
  to.add(gloss, new THREE.TorusGeometry(0.252, 0.02, 4, 14, Math.PI * 2 - 1.7).rotateZ(Math.PI / 2 + 0.85), '#2c2a44', [0, y(1.11), 0.02], [Math.PI / 2, 0, 0]);
  // (the stripes run straight across, however the hat sits)
  to.add(wool, cone(0.165, 0.46, 16), stripes([hat[0], hat[1]], 0.1, 'y'), [0.02, y(1.47), -0.01], [-0.06, 0, -0.1]);
  to.add(wool, ball(0.06, 9, 7), hat[0], [0.045, y(1.71), -0.025]);
}

/** Guests behind the trees: they pop up, look, and duck again. In a landscape they duck when somebody comes close. */
export class Peepers {
  private parts: THREE.InstancedMesh[];
  private who: { at: THREE.Vector3; rot: number; size: number; side: THREE.Vector3; up: number; down: boolean; t: number; hold: number }[];
  /** Where the cameras were in the last picture (there can be four). */
  private seen: THREE.Vector3[] = [];

  constructor(
    ctx: Ctx,
    /** Where each hides, which way it looks, and which way it leans out. `size` = scale. */
    places: { at: THREE.Vector3; rot: number; size: number }[],
    private shy: number,
  ) {
    const b = new Build();
    guest(b, ctx.mats, { arms: 'peek', coat: '#c2468a', hat: ['#ffd23f', '#4a72e0'], plain: true });
    const all = b.many(places.map((p) => ({ x: p.at.x, y: p.at.y, z: p.at.z, rot: p.rot, scale: p.size })), ctx.rng, ['#ffffff', '#fff0e0', '#e6f0ff', '#ffe9e9']);
    this.parts = all.children as THREE.InstancedMesh[];
    this.who = places.map((p, i) => ({ ...p, side: V(Math.cos(p.rot), 0, -Math.sin(p.rot)).multiplyScalar(i % 2 ? 1 : -1), up: 1, down: false, t: ctx.rng.range(0, 5), hold: ctx.rng.range(2, 6) }));
    const cams = this.seen;
    for (const m of this.parts) {
      m.userData.noCast = true;
      m.frustumCulled = false;
    }
    // (one part is enough: it's drawn once for each camera)
    this.parts[0].name = 'peepers';
    this.parts[0].onBeforeRender = (_r, _s, cam) => {
      if (cams.length < 4) cams.push(cam.getWorldPosition(V(0, 0, 0)));
    };
    ctx.add(all);
  }

  update(dt: number): void {
    const { who, seen, parts } = this;
    who.forEach((w, i) => {
      w.t += dt;
      let want: number;
      if (this.shy > 0 && seen.some((c) => Math.hypot(c.x - w.at.x, c.z - w.at.z) < this.shy)) want = 0;
      else {
        if (w.t > w.hold) {
          w.t = 0;
          w.down = !w.down;
          w.hold = w.down ? 0.8 + Math.random() * 1.6 : 2.5 + Math.random() * 5;
        }
        want = w.down ? 0 : 1;
      }
      w.up += (want - w.up) * (1 - Math.exp(-dt * (want ? 5 : 13)));
      const [k, s] = [w.up, w.size];
      tQ.setFromEuler(tE.set(0, w.rot + Math.sin(w.t * 1.7 + i) * 0.35 * k, Math.sin(w.t * 1.1 + i) * 0.06));
      tP.copy(w.at).addScaledVector(w.side, 0.3 * s * (k - 1));
      tP.y -= (1 - k) * 1.75 * s;
      tM.compose(tP, tQ, tS.set(s, s * (0.9 + 0.1 * k), s));
      for (const m of parts) m.setMatrixAt(i, tM);
    });
    for (const m of parts) m.instanceMatrix.needsUpdate = true;
    seen.length = 0;
  }
}

// ───────────────────────────── the snowman ─────────────────────────────

/** He was built at noon and has been standing next to the cocoa since. Rocks a little, and hiccups. */
export function snowman(ctx: Ctx, at: THREE.Vector3, rot: number, size = 1): void {
  const { mats } = ctx;
  const grove = Grove.of(mats);
  const g = new THREE.Group();
  g.position.copy(at);
  g.rotation.y = rot;
  g.scale.setScalar(size);
  const top = new THREE.Group();
  top.position.y = 0.9;
  const b = new Build();
  const cloth = stuff.cloth(mats);
  const matte = stuff.matte(mats);
  const bark = stuff.wood(mats);
  b.add(grove.snow, lumpGeo(6, 0.06), SNOW, [0, 0.72, 0], [0, 0, 0], [1.08, 0.9, 1.05]);
  const parts = b.into(g);
  b.add(grove.snow, lumpGeo(6, 0.05), SNOW, [0, 1.05, 0], [0, 1, 0], [0.8, 0.72, 0.78]);
  b.add(grove.snow, lumpGeo(6, 0.05), SNOW, [0.04, 2.05, 0.02], [0, 2, 0.1], [0.6, 0.57, 0.58]);
  // a carrot, coal, and cheeks that give him away
  b.add(matte, taper([[0.05, 2.05, 0.5], [0.09, 2.03, 0.85], [0.17, 1.97, 1.18]], [0.12, 0.085, 0.015], 9, 8), '#f08a2a');
  for (const s of [-1, 1]) {
    b.add(matte, ball(0.075, 10, 8), '#17131a', [0.05 + s * 0.21, 2.21 + (s > 0 ? 0.06 : 0), 0.5]);
    b.add(cloth, ball(0.13, 10, 8), '#ff8f92', [0.05 + s * 0.35, 1.99, 0.46], [0, s * 0.6, 0], [1, 0.75, 0.35]);
  }
  for (let i = 0; i < 6; i++) b.add(matte, ball(0.045, 8, 6), '#17131a', [-0.17 + i * 0.09, 1.79 - Math.sin((i / 5) * Math.PI) * 0.09 + i * 0.018, 0.53]);
  for (let i = 0; i < 3; i++) b.add(matte, ball(0.07, 8, 6), '#17131a', [0.02, 1.45 - i * 0.27, 0.72 + Math.sin(i * 1.4) * 0.06]);
  // dressed for a party
  b.add(cloth, cone(0.36, 0.86, 22), stripes(['#ffd23f', '#e8327a', '#3fb6e0'], 0.15, 'y'), [-0.12, 2.93, -0.05], [-0.1, 0, 0.3]);
  b.add(cloth, ball(0.11, 10, 8), '#ffffff', [-0.26, 3.36, -0.1]);
  b.add(cloth, ring(0.47, 0.13, 26, 9), stripes(['#d8508f', '#f4ecd0'], 0.17, 'x'), [0.02, 1.58, 0], [Math.PI / 2 + 0.05, 0.05, 0], [1, 1, 0.8]);
  b.add(cloth, taper([[0.32, 1.55, 0.36], [0.44, 1.2, 0.62], [0.5, 0.75, 0.68]], [0.13, 0.15, 0.13], 8, 8), stripes(['#d8508f', '#f4ecd0'], 0.17, 'y'), [0, 0, 0], [0, 0, 0], [1, 1, 1]);
  // arms of twigs: one holds the mug, the other the balance
  b.add(bark, taper([[0.66, 1.2, 0], [1.1, 1.3, 0.25], [1.42, 1.55, 0.5]], [0.07, 0.055, 0.035], 6, 8), '#8a6a4a');
  for (const d of [-0.16, 0.02, 0.2]) b.add(bark, taper([[1.4, 1.53, 0.48], [1.55 + d * 0.3, 1.62 + d, 0.58]], [0.035, 0.015], 5, 3), '#8a6a4a');
  b.add(bark, taper([[-0.66, 1.2, 0], [-1.15, 1.5, 0.1], [-1.5, 1.95, 0.05]], [0.07, 0.055, 0.035], 6, 8), '#8a6a4a');
  for (const d of [-0.18, 0.02, 0.2]) b.add(bark, taper([[-1.48, 1.93, 0.05], [-1.6 - Math.abs(d) * 0.3, 2.12 + d * 0.4, 0.05 + d]], [0.035, 0.015], 5, 3), '#8a6a4a');
  b.add(cloth, cyl(0.17, 0.2, 0.36, 16), '#3f6fd0', [1.5, 1.78, 0.6], [0, 0, -0.25]);
  b.add(cloth, cyl(0.17, 0.17, 0.02, 16), '#5a3018', [1.545, 1.945, 0.6], [0, 0, -0.25]);
  b.add(cloth, ring(0.1, 0.028, 14, 6), '#3f6fd0', [1.72, 1.74, 0.64], [0, -0.3, -0.25]);
  parts.push(...b.into(top));
  g.add(top);
  ctx.add(g);
  for (const m of parts) {
    if (m.material === grove.snow) grove.late.push(m);
    else m.userData.noCast = m.material !== cloth;
  }
  let hop = 0;
  let next = 2;
  ctx.animate((dt, t) => {
    if (t > next) {
      hop = 1;
      next = t + 3 + Math.random() * 6;
    }
    hop = Math.max(0, hop - dt * 4);
    const hik = Math.sin(hop * Math.PI);
    top.rotation.set(Math.sin(t * 0.9) * 0.05, 0, Math.sin(t * 1.25) * 0.09 + Math.sin(t * 0.7) * 0.05);
    top.position.y = 0.9 + hik * 0.2;
    top.scale.set(1 - hik * 0.04, 1 + hik * 0.07, 1 - hik * 0.04);
  });
}

// ───────────────────────────── bullfinches ─────────────────────────────

/** One bird, about 0.8 units long, facing +z. Its feet are at the origin. */
function finch(mats: Mats): Build {
  const b = new Build();
  const m = stuff.matte(mats);
  const [red, grey, black, white] = ['#ee5a3a', '#7e8aa8', '#15131a', '#f4f0ea'].map((c) => new THREE.Color(c));
  b.add(m, ball(0.27, 18, 13), (_x, y, z, out) => {
    // red in front, grey behind, and a white patch over the tail
    out.copy(grey).lerp(red, sm(z - (y - 0.32) * 0.5, -0.06, 0.03));
    if (z < -0.24) out.copy(white);
  }, [0, 0.33, 0], [-0.45, 0, 0], [0.98, 0.92, 1.22]);
  b.add(m, ball(0.19, 16, 11), (_x, y, z, out) => {
    out.copy(red);
    if (y > 0.63 - (z - 0.1) * 0.1 || z > 0.32) out.copy(black);
  }, [0, 0.6, 0.17]);
  b.add(m, cone(0.075, 0.13, 8), '#15131a', [0, 0.585, 0.38], [Math.PI / 2, 0, 0]);
  for (const s of [-1, 1]) {
    b.add(m, ball(0.024, 6, 5), '#ffffff', [s * 0.1, 0.66, 0.31]);
    b.add(m, ball(0.2, 12, 8), (_x, _y, z, out) => out.copy(z > -0.02 && z < 0.05 ? white : black), [s * 0.23, 0.34, -0.1], [-0.35, s * 0.15, 0], [0.28, 0.62, 1.35]);
    b.add(m, cyl(0.012, 0.012, 0.12, 4), '#5a4038', [s * 0.08, 0.05, 0.03]);
  }
  b.add(m, box(0.17, 0.045, 0.4, 0.02, 1), '#15131a', [0, 0.3, -0.42], [0.35, 0, 0]);
  return b;
}

/** A few birds that hop, peck and look around. `spots` = where they sit, and which way they look. */
export function finches(ctx: Ctx, spots: { at: THREE.Vector3; rot: number }[], size = 1): void {
  if (!spots.length) return;
  const g = finch(ctx.mats).many(spots.map((s) => ({ x: s.at.x, y: s.at.y, z: s.at.z, rot: s.rot, scale: size })), ctx.rng);
  ctx.add(g);
  const birds = spots.map((s, i) => ({ ...s, t: i * 1.3, next: 1 + i, act: 0, turn: 0, look: 0 }));
  ctx.animate((dt) => {
    birds.forEach((b, i) => {
      b.t += dt;
      if (b.t > b.next) {
        b.t = 0;
        b.next = 0.7 + Math.random() * 2.6;
        b.act = Math.floor(Math.random() * 3);
        b.look = (Math.random() - 0.5) * 1.7;
      }
      const k = Math.min(1, b.t / 0.32);
      const bow = Math.sin(k * Math.PI);
      b.turn += (b.look - b.turn) * (1 - Math.exp(-dt * 12));
      tE.set(b.act === 0 ? bow * 0.75 : 0, b.rot + b.turn, 0, 'YXZ');
      tP.copy(b.at);
      if (b.act === 1) tP.y += bow * 0.28 * size;
      tM.compose(tP, tQ.setFromEuler(tE), tS.setScalar(size));
      for (const m of g.children as THREE.InstancedMesh[]) m.setMatrixAt(i, tM);
    });
    for (const m of g.children as THREE.InstancedMesh[]) m.instanceMatrix.needsUpdate = true;
  });
}

// ───────────────────────────── the fox ─────────────────────────────

let foxClay: { body: THREE.BufferGeometry; head: THREE.BufferGeometry } | null = null;
const FOX = '#f59a4a';
const CREAM = '#fff1de';
const SOCK = '#4a2f2a';

/** Sits in the snow and thinks about kransekage. Every now and then it looks up, all innocence. `eye` = what it wants (in the world). */
export function fox(ctx: Ctx, at: THREE.Vector3, rot: number, want: THREE.Vector3, size = 1): void {
  if (!foxClay) {
    const b = new Clay([-1.1, -0.1, -1.5], [1.1, 2.1, 1.1], 0.105);
    b.egg([0, 0.72, -0.5], [0.62, 0.7, 0.78], FOX);
    b.egg([0, 1.15, 0.12], [0.46, 0.8, 0.42], FOX, 0.35, [-0.25, 0, 0]);
    for (const s of [-1, 1]) {
      b.egg([s * 0.46, 0.45, -0.35], [0.3, 0.46, 0.56], FOX, 0.2);
      b.egg([s * 0.42, 0.1, 0.12], [0.17, 0.12, 0.32], SOCK, 0.12, [0, 0, 0], 0.5);
      b.limb([s * 0.2, 1.0, 0.36], [s * 0.2, 0.12, 0.52], 0.17, 0.13, FOX, 0.12, 0.6);
      b.dab([s * 0.2, 0.12, 0.5], [0.25, 0.4, 0.3], SOCK, 0.2, 0.4);
    }
    b.dab([0, 1.2, 0.5], [0.34, 0.68, 0.34], CREAM, 0.3);
    const h = new Clay([-0.8, -0.65, -0.65], [0.8, 0.95, 1.05], 0.072);
    h.egg([0, 0, 0], [0.47, 0.4, 0.42], FOX);
    h.limb([0, -0.08, 0.25], [0, -0.16, 0.82], 0.25, 0.09, FOX, 0.16, 0.45);
    for (const s of [-1, 1]) {
      h.egg([s * 0.3, 0.42, -0.08], [0.17, 0.38, 0.09], FOX, 0.1, [-0.1, s * 0.3, -s * 0.25], 0.5);
      h.scoop([s * 0.3, 0.42, 0.04], [0.09, 0.24, 0.07], '#4a2a24', 0.04);
      h.dab([s * 0.38, 0.72, -0.08], [0.16, 0.18, 0.2], SOCK, 0.2);
      h.dab([s * 0.3, -0.2, 0.34], [0.3, 0.2, 0.4], CREAM, 0.25);
    }
    h.dab([0, -0.32, 0.45], [0.2, 0.16, 0.55], CREAM, 0.3);
    h.ball(0, -0.14, 0.88, 0.075, '#120d10', 0.02, 0);
    foxClay = { body: b.skin(), head: h.skin() };
  }
  const hair: FurOpts = { length: 0.2, density: 34, droop: V(0, -0.5, -0.2), rim: '#cfe0ff', rimK: 0.4, clumps: 0.4 };
  const g = new THREE.Group();
  g.position.copy(at);
  g.rotation.y = rot;
  g.scale.setScalar(size);
  g.add(new Fur(foxClay.body, hair).root);
  const head = new THREE.Group();
  head.add(new Fur(foxClay.head, { ...hair, length: 0.13, density: 40 }).root);
  const shiny = stuff.gloss(ctx.mats);
  const eb = new Build();
  for (const s of [-1, 1]) {
    eb.add(shiny, ball(0.1, 14, 10), '#1a0f0a', [s * 0.2, 0.08, 0.36]);
    eb.add(stuff.glow(ctx.mats), ball(0.028, 6, 5), '#ffffff', [s * 0.2 + 0.025, 0.12, 0.445]);
  }
  eb.into(head);
  g.add(head);
  const tail = new FurTube(5, (t) => 0.12 + 0.2 * Math.sin(Math.min(1, t * 1.15) * Math.PI * 0.92), (t) => (t > 0.76 ? CREAM : FOX), { ...hair, length: 0.26 }, () => 1, 16, 9, 0.12);
  g.add(tail.root);
  ctx.add(g);
  g.updateMatrixWorld(true);
  const cake = g.worldToLocal(want.clone());
  const away = V(-2, 2.2, 7);
  const look = cake.clone();
  let next = 2;
  let innocent = false;
  ctx.animate((dt, t) => {
    if (t > next) {
      innocent = !innocent;
      next = t + (innocent ? 1.6 : 4) + Math.random() * 2;
    }
    look.lerp(innocent ? away : cake, 1 - Math.exp(-dt * (innocent ? 9 : 3)));
    const lean = innocent ? 0 : 0.14 + 0.05 * Math.sin(t * 2.2);
    head.position.set(0, 2.0 - lean * 0.5, 0.35 + lean * 1.6);
    tP.copy(look).sub(head.position);
    head.rotation.set(THREE.MathUtils.clamp(Math.atan2(-tP.y, Math.hypot(tP.x, tP.z)), -0.5, 0.7), THREE.MathUtils.clamp(Math.atan2(tP.x, tP.z), -1.2, 1.2), innocent ? 0.16 : Math.sin(t * 5) * 0.02, 'YXZ');
    const p = tail.points;
    const w = Math.sin(t * 1.6) * 0.12;
    p[0].set(0, 0.35, -1.1);
    p[1].set(0.65, 0.24, -1.25);
    p[2].set(1.12, 0.24, -0.62);
    p[3].set(1.08, 0.26 + Math.max(0, w), 0.1 + w);
    p[4].set(0.68, 0.24 + Math.max(0, w) * 2, 0.72 + w);
    tail.update();
  });
}

// ───────────────────────────── the deer ─────────────────────────────

let deerClay: { body: THREE.BufferGeometry; neck: THREE.BufferGeometry } | null = null;

/** A stag at the edge of the forest. It grazes under the snow, lifts its head and listens. About 5 units high. */
export function deer(ctx: Ctx, at: THREE.Vector3, rot: number, size = 1): void {
  const [coatC, pale, dark] = ['#8a5f42', '#d9bf9c', '#4a3228'];
  if (!deerClay) {
    const b = new Clay([-1.2, -0.1, -2.2], [1.2, 3.9, 1.9], 0.15);
    b.egg([0, 2.55, 0.55], [0.72, 0.82, 0.95], coatC);
    b.egg([0, 2.6, -0.75], [0.72, 0.78, 1.05], coatC, 0.6);
    for (const s of [-1, 1]) {
      b.limb([s * 0.38, 2.3, 0.9], [s * 0.34, 1.15, 0.95], 0.34, 0.15, coatC, 0.25);
      b.limb([s * 0.34, 1.15, 0.95], [s * 0.34, 0.05, 0.9], 0.14, 0.12, dark, 0.1);
      b.limb([s * 0.42, 2.4, -1.25], [s * 0.38, 1.25, -1.55], 0.46, 0.16, coatC, 0.25);
      b.limb([s * 0.38, 1.25, -1.55], [s * 0.36, 0.05, -1.35], 0.14, 0.12, dark, 0.1);
    }
    b.ball(0, 2.95, -1.75, 0.22, pale, 0.15);
    b.dab([0, 2.5, -1.9], [0.62, 0.8, 0.6], pale, 0.3);
    b.dab([0, 1.8, 0], [0.55, 0.3, 1.6], pale, 0.4);
    const n = new Clay([-0.9, -0.7, -0.7], [0.9, 2.5, 1.7], 0.115);
    n.limb([0, 0, 0], [0, 1.5, 0.45], 0.52, 0.32, coatC);
    n.egg([0, 1.75, 0.62], [0.3, 0.33, 0.4], coatC, 0.2);
    n.limb([0, 1.7, 0.8], [0, 1.52, 1.35], 0.24, 0.15, coatC, 0.15);
    n.ball(0, 1.5, 1.45, 0.12, dark, 0.06);
    for (const s of [-1, 1]) {
      n.egg([s * 0.45, 1.98, 0.42], [0.34, 0.13, 0.08], coatC, 0.08, [0, s * 0.4, s * 0.35]);
      n.ball(s * 0.25, 1.83, 0.82, 0.06, '#120d10', 0);
    }
    n.dab([0, 0.7, 0.55], [0.4, 0.7, 0.35], pale, 0.4);
    deerClay = { body: b.skin(), neck: n.skin() };
  }
  const { mats } = ctx;
  const m = stuff.cloth(mats);
  const g = new THREE.Group();
  g.position.copy(at);
  g.rotation.y = rot;
  g.scale.setScalar(size);
  g.add(new THREE.Mesh(deerClay.body, m));
  const neck = new THREE.Group();
  neck.position.set(0, 2.9, 1.0);
  neck.add(new THREE.Mesh(deerClay.neck, m));
  const horn = new Build();
  const bone = stuff.matte(mats);
  for (const s of [-1, 1]) {
    horn.add(bone, taper([[s * 0.13, 2.02, 0.5], [s * 0.42, 2.5, 0.2], [s * 0.85, 2.95, 0.15], [s * 0.95, 3.6, 0.35]], [0.075, 0.07, 0.055, 0.02], 6, 14), '#d9b98a');
    for (const [a, b2] of [[[s * 0.24, 2.25, 0.36], [s * 0.3, 2.6, 0.85]], [[s * 0.55, 2.68, 0.17], [s * 0.45, 3.2, 0.4]], [[s * 0.86, 2.97, 0.16], [s * 1.35, 3.3, 0.25]]] as [V3, V3][]) horn.add(bone, taper([a, [(a[0] + b2[0]) / 2, (a[1] + b2[1]) / 2 - 0.06, (a[2] + b2[2]) / 2], b2], [0.055, 0.045, 0.012], 5, 7), '#d9b98a');
  }
  horn.into(neck);
  g.add(neck);
  g.name = 'deer';
  ctx.add(g);
  let up = 1;
  let want = 1;
  let next = 3;
  ctx.animate((dt, t) => {
    if (t > next) {
      want = 1 - want;
      next = t + (want ? 3.5 : 5) + Math.random() * 4;
    }
    up += (want - up) * (1 - Math.exp(-dt * 2.2));
    neck.rotation.set((1 - up) * 1.75 + (want ? 0 : Math.sin(t * 6) * 0.03), want ? Math.sin(t * 0.8) * 0.5 * up : 0, 0);
  });
}

const tM = new THREE.Matrix4();
const tQ = new THREE.Quaternion();
const tE = new THREE.Euler();
const tP = new THREE.Vector3();
const tS = new THREE.Vector3();

/** One guest as a part of something bigger. */
export function guestAt(p: Part, at: V3, turn: number, size: number, o: GuestOpts): void {
  const old = p.b.base.clone();
  p.b.base.multiply(new THREE.Matrix4().compose(V(...at), new THREE.Quaternion().setFromAxisAngle(V(0, 1, 0), turn), V(size, size, size)));
  guest(p.b, p.mats, o);
  p.b.base.copy(old);
}
