import * as THREE from 'three';
import { Clay } from '../../engine/gfx/clay.ts';
import { ball, cone, cyl, pill, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, dye, flock, Loom, own, windy } from './hav-green.ts';
import { goggles, inside, partyHat } from './fest.ts';
import { drink, FESTIVE, party, type Bag } from './hav-props.ts';
import { stuff, type Surf } from './hav-sea.ts';
import { Build, type Ctx, type Mats } from './kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Everybody else who's here tonight: gulls (one of them a thief), a crab with
//  somewhere to be, a walrus on holiday – and far out a tall ship and a
//  balloon on their way to the party.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const C = (c: string) => dye(c).clone();
const smooth = THREE.MathUtils.smoothstep;
const mix = THREE.MathUtils.lerp;
const TAU = Math.PI * 2;

// ───────────────────────────── gulls ─────────────────────────────

/** A gull in flight, 3 units from wing tip to wing tip, looking towards +x. */
function gull(): THREE.BufferGeometry {
  const b = new Build();
  const any = new THREE.MeshBasicMaterial();
  const white = C('#fff8f0');
  const grey = C('#8f98b4');
  const wings = new Loom();
  for (const s of [-1, 1]) {
    wings.sheet(10, 4, (u, v, o) => {
      // out along the wing (u), from the front edge to the back (v)
      const sweep = 0.12 * Math.sin(u * 3.0) - u * u * 0.34;
      const wide = mix(0.36, 0.1, u ** 1.6) * (1 - smooth(u, 0.93, 1) * 0.7);
      o.set(0.16 + sweep - (v - 0.2) * wide, 0.06 + Math.sin(v * Math.PI) * 0.03 * (1 - u), s * (0.08 + u * 1.42));
    }, (u, v, o) => void o.copy(grey).lerp(white, Math.max(smooth(v, 0.72, 0.9), 1 - smooth(u, 0.02, 0.12)) * 0.9).lerp(dye('#241d2c'), smooth(u + v * 0.05, 0.84, 0.9)), false, s > 0);
  }
  own(b, any, wings.done());
  b.add(any, ball(1, 14, 10), (_x, y, _z, o) => void o.copy(white).lerp(grey, smooth(y, 0.02, 0.12)), [0, 0, 0], [0, 0, 0], [0.5, 0.16, 0.17]);
  b.add(any, ball(0.14, 12, 9), white, [0.5, 0.08, 0]);
  b.add(any, cone(0.05, 0.22, 8), '#ffb02a', [0.7, 0.05, 0], [0, 0, -Math.PI / 2 - 0.15]);
  for (const s of [-1, 1]) b.add(any, ball(0.025, 6, 5), '#1a1420', [0.58, 0.12, s * 0.105]);
  const tail = new Loom();
  tail.sheet(4, 3, (u, v, o) => void o.set(-0.4 - v * 0.3, 0.03, (u - 0.5) * (0.12 + v * 0.3)), (_u, _v, o) => void o.copy(white));
  own(b, any, tail.done());
  const holder = new THREE.Group();
  const [mesh] = b.into(holder);
  any.dispose();
  return mesh.geometry;
}

/** Gulls that glide in circles and now and then beat their wings. */
export function gulls(ctx: Ctx, sun: THREE.Vector3, loops: { x: number; y: number; z: number; r: number; speed: number }[]): void {
  const im = flock(gull(), windy(ctx.mats, sun, 'gull', '#ffc890', 0.5, 0.7, 0.3), loops.map(() => new THREE.Matrix4()));
  im.frustumCulled = false;
  im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  im.userData.noShadow = true;
  ctx.add(im);
  const [q, e, p, s, mt] = [new THREE.Quaternion(), new THREE.Euler(0, 0, 0, 'YXZ'), V(), V(1, 1, 1), new THREE.Matrix4()];
  ctx.animate((_dt, t) => {
    loops.forEach((l, i) => {
      const a = (t * l.speed) / l.r + i * 1.9;
      const way = Math.sign(l.speed);
      const r = l.r * (1 + Math.sin(a * 2 + i) * 0.18);
      p.set(l.x + Math.cos(a) * r, l.y + Math.sin(t * 0.4 + i * 2) * 1.1, l.z + Math.sin(a) * r * 0.7);
      e.set(way * 0.42 + Math.sin(t * 0.7 + i) * 0.1, Math.atan2(-Math.cos(a) * 0.7 * way, -Math.sin(a) * way), 0);
      im.setMatrixAt(i, mt.compose(p, q.setFromEuler(e), s.setScalar(1.05)));
    });
    im.instanceMatrix.needsUpdate = true;
  });
}

/** The gull on the post. It has somebody's sausage, and it isn't sorry. */
export function thief(bag: Bag): void {
  const { b, m, ctx } = bag;
  // the post and the bird's body stand still
  bag.pole(m.wood, 0.19, bag.fade('#5d4632', '#a88258', -0.2, 2.2), [0, -0.6, 0], [0.04, 2.25, 0], 11, 0.17);
  for (const y of [1.5, 1.58, 1.66]) b.add(m.cloth, ring(0.2, 0.04, 14, 6), '#dcc08c', [0.03, y, 0], [Math.PI / 2 + 0.08, 0, 0]);
  const white = '#fff8f0';
  bag.in([0.04, 2.27, 0], [0, 0, 0], 1.15, () => {
    for (const s of [-1, 1]) {
      b.add(m.gloss, cyl(0.022, 0.022, 0.3, 6), '#ff9a2a', [0.02, 0.15, s * 0.1]);
      b.add(m.gloss, ball(0.085, 9, 6), '#ff9a2a', [0.07, 0.02, s * 0.1], [0, 0, 0], [1.2, 0.3, 0.9]);
    }
    b.add(m.matte, taper([[-0.62, 0.42, 0], [-0.28, 0.42, 0], [0.05, 0.5, 0], [0.26, 0.72, 0], [0.3, 0.92, 0]], [0.05, 0.22, 0.3, 0.22, 0.15], 16, 18), white);
    for (const s of [-1, 1]) b.add(m.matte, taper([[0.16, 0.6, s * 0.24], [-0.2, 0.5, s * 0.27], [-0.62, 0.42, s * 0.12], [-0.88, 0.42, s * 0.03]], [0.13, 0.17, 0.1, 0.02], 10, 12), bag.own((x, _y, _z, o) => void o.copy(dye('#8f98b4')).lerp(dye('#221c2b'), smooth(-0.5 - x, 0, 0.1))));
  });
  // the head turns
  const at = V(0.04 + 0.3 * 1.15, 2.27 + 0.98 * 1.15, 0).applyMatrix4(b.base);
  const head = new Build();
  head.add(m.gloss, ball(0.21, 18, 14), white, [0, 0.05, 0], [0, 0, 0], [1.08, 1, 0.95]);
  head.add(m.gloss, taper([[0.14, 0.05, 0], [0.34, 0.05, 0], [0.47, -0.02, 0]], [0.085, 0.06, 0.02], 9, 8), '#ffb02a');
  for (const s of [-1, 1]) {
    head.add(m.gloss, ball(0.062, 12, 9), '#ffe9a8', [0.11, 0.12, s * 0.155]);
    head.add(m.gloss, ball(0.04, 10, 8), '#1a1420', [0.135, 0.125, s * 0.18]);
    // one eyebrow says it all
    head.add(m.gloss, taper([[0.02, 0.2, s * 0.17], [0.12, 0.2 - s * 0.02, s * 0.2], [0.2, 0.15, s * 0.17]], [0.012, 0.024, 0.01], 5, 6), '#8f98b4');
  }
  // a red sausage in its bun
  head.add(m.gloss, taper([[0.3, -0.08, -0.62], [0.36, -0.02, -0.3], [0.36, 0, 0], [0.36, -0.02, 0.3], [0.3, -0.08, 0.62]], [0.05, 0.075, 0.075, 0.075, 0.05], 12, 18), '#d3202f');
  const g = new THREE.Group();
  head.into(g);
  g.position.copy(at);
  const s = 1.15 * b.base.getMaxScaleOnAxis();
  g.scale.setScalar(s);
  ctx.add(g);
  const yaw = new THREE.Euler().setFromRotationMatrix(b.base, 'YXZ').y;
  let [now, want, wait] = [0, 0, 0];
  ctx.animate((dt, t) => {
    wait -= dt;
    if (wait < 0) {
      wait = 0.6 + Math.random() * 2.2;
      want = Math.random() * 2.2 - 1.1;
    }
    now += (want - now) * Math.min(1, dt * 11);
    g.rotation.set(0, yaw + now, Math.sin(t * 1.3) * 0.06 + (Math.sin(t * 0.7) > 0.86 ? Math.sin(t * 18) * 0.12 : 0));
  });
}

// ───────────────────────────── a crab ─────────────────────────────

/** What a crab is made of: a body, two claws that wave (turn them about x) and two sets of legs that take turns. About a unit wide, looking towards +z. */
export function crabBody(mats: Mats, color = '#f0442c'): { root: THREE.Group; claws: THREE.Group[]; legs: THREE.Group[] } {
  const shell = stuff(mats).gloss;
  const root = new THREE.Group();
  const body = new Build();
  const dark = C(color).multiplyScalar(0.72);
  const pale = C(color).lerp(dye('#ffd9a8'), 0.65);
  body.add(shell, ball(1, 22, 14), (x, y, z, o) => void o.set(color).lerp(pale, smooth(0.3 - y, 0, 0.2)).lerp(dark, smooth(Math.sin(x * 17) * Math.sin(z * 19), 0.45, 0.8) * 0.5), [0, 0.32, 0], [0, 0, 0], [0.44, 0.2, 0.32]);
  for (const s of [-1, 1]) {
    body.add(shell, cyl(0.025, 0.03, 0.22, 7), color, [s * 0.13, 0.55, 0.2], [0.2, 0, -s * 0.12]);
    body.add(shell, ball(0.085, 14, 10), '#fffaf0', [s * 0.145, 0.68, 0.22]);
    body.add(shell, ball(0.05, 10, 8), '#1a1420', [s * 0.14, 0.695, 0.285]);
  }
  body.add(shell, taper([[-0.12, 0.3, 0.3], [0, 0.26, 0.335], [0.12, 0.3, 0.3]], [0.012, 0.016, 0.012], 5, 8), '#6b1414');
  const claws: THREE.Group[] = [];
  body.into(root);
  for (const s of [-1, 1]) {
    const c = new Build();
    const k = s > 0 ? 1.3 : 1;
    c.add(shell, taper([[0, 0, 0], [s * 0.2, 0.03, 0.12], [s * 0.24, 0.1, 0.3]], [0.06, 0.055, 0.07], 8, 8), color);
    c.add(shell, ball(1, 16, 12), color, [s * 0.23, 0.17, 0.42], [0.3, 0, 0], [0.11 * k, 0.13 * k, 0.17 * k]);
    for (const j of [-1, 1]) c.add(shell, taper([[s * 0.23 + j * 0.05 * k, 0.24, 0.5], [s * 0.23 + j * 0.1 * k, 0.36 * k, 0.58], [s * 0.23 + j * 0.02, 0.44 * k, 0.6]], [0.06 * k, 0.05 * k, 0.012], 8, 8), j > 0 ? color : dark);
    const g = new THREE.Group();
    c.into(g);
    g.position.set(s * 0.3, 0.32, 0.12);
    root.add(g);
    claws.push(g);
  }
  // two sets of legs that take turns
  const legs = [0, 1].map((set) => {
    const l = new Build();
    for (const s of [-1, 1]) {
      for (let i = 0; i < 3; i++) {
        if ((i + (s > 0 ? 1 : 0)) % 2 !== set) continue;
        const z = 0.1 - i * 0.15;
        l.add(shell, taper([[s * 0.32, 0.28, z], [s * 0.58, 0.42, z * 1.3], [s * 0.72, 0.2, z * 1.6], [s * 0.76, 0.0, z * 1.7]], [0.05, 0.045, 0.035, 0.012], 6, 9), dark);
      }
    }
    const g = new THREE.Group();
    l.into(g);
    root.add(g);
    return g;
  });
  return { root, claws, legs };
}

/** A crab that has to be somewhere else: it runs sideways between `stops`, waits, waves its claws, runs on. */
export function crab(ctx: Ctx, stops: [number, number][], color = '#f0442c', size = 1): void {
  const { root, claws, legs } = crabBody(ctx.mats, color);
  root.scale.setScalar(size);
  // (its body throws a shadow; nobody counts the legs)
  root.traverse((o) => void (o.userData.noCast = !ctx.stage || o.parent !== root));
  ctx.add(root);
  let i = 0;
  let k = 1;
  let wait = 1.5;
  let run = 1;
  let step = 0;
  const [a, z] = [V(), V()];
  const set = (v: THREE.Vector3, j: number) => v.set(stops[j][0], ctx.heightAt(stops[j][0], stops[j][1]), stops[j][1]);
  set(a, 0);
  set(z, 0);
  root.position.copy(a);
  let face = 0;
  ctx.animate((dt, t) => {
    if (k >= 1) {
      wait -= dt;
      // it waves, mostly at nobody
      claws.forEach((c, j) => (c.rotation.x = -0.35 - Math.max(0, Math.sin(t * 5 + j * 2.5)) * 0.55 * smooth(Math.sin(t * 0.9), 0, 0.5)));
      root.position.y = a.y + 0.02;
      if (wait < 0) {
        i = (i + 1) % stops.length;
        a.copy(root.position);
        set(z, i);
        run = Math.max(0.3, a.distanceTo(z) / (3.4 * size));
        k = 0;
        // sideways, of course
        face = Math.atan2(-(z.z - a.z), z.x - a.x);
        if (Math.cos(face) < 0) face += Math.PI;
        wait = 0.8 + Math.random() * 3.4;
      }
    } else {
      k = Math.min(1, k + dt / run);
      step += dt * 30;
      root.position.lerpVectors(a, z, k);
      root.position.y = ctx.heightAt(root.position.x, root.position.z) + 0.03 + Math.abs(Math.sin(step)) * 0.04;
      claws.forEach((c, j) => (c.rotation.x = -0.9 + Math.sin(step * 0.5 + j) * 0.12));
      if (k >= 1) a.copy(root.position);
    }
    root.rotation.y += (face - root.rotation.y) * Math.min(1, dt * 14);
    root.rotation.z = k < 1 ? Math.sin(step) * 0.05 : 0;
    legs.forEach((l, j) => {
      const s = k < 1 ? Math.sin(step + j * Math.PI) : 0;
      l.position.set(s * 0.09, Math.max(0, Math.cos(step + j * Math.PI)) * (k < 1 ? 0.07 : 0), 0);
    });
  });
}

// ───────────────────────────── the walrus's day off ─────────────────────────────

/** The brown of a walrus, and the shorts it goes on holiday in. */
export const WALRUS = '#b9806a';
export const SHORTS = '#2f55c8';

/** A walrus who has had enough of ice (made once per evening): `body` lies on its back, the head to −x; `head` looks towards +z. */
let walrusSkin: { body: THREE.BufferGeometry; head: THREE.BufferGeometry } | null = null;
export function walrusShape(): NonNullable<typeof walrusSkin> {
  if (walrusSkin) return walrusSkin;
  const k = new Clay([-1.9, 0, -1.35], [2.2, 1.45, 1.35], 0.07);
  k.egg([-0.08, 0.64, 0], [0.92, 0.62, 0.76], WALRUS);
  k.egg([-0.78, 0.64, 0], [0.55, 0.46, 0.7], WALRUS, 0.25);
  k.egg([0.6, 0.52, 0], [0.5, 0.42, 0.68], SHORTS, 0.08);
  for (const s of [-1, 1]) {
    k.limb([0.7, 0.45, s * 0.3], [1.12, 0.45, s * 0.36], 0.32, 0.28, SHORTS, 0.1);
    k.limb([1.05, 0.44, s * 0.36], [1.62, 0.42, s * 0.44], 0.2, 0.14, WALRUS, 0.03);
    k.egg([1.84, 0.64, s * 0.52], [0.1, 0.36, 0.26], WALRUS, 0.08, [s * 0.25, s * -0.2, -0.15]);
  }
  // one flipper behind the head, the other holds a drink on the stomach
  k.limb([-0.85, 0.72, -0.6], [-1.2, 0.72, -1.14], 0.2, 0.17, WALRUS, 0.1);
  k.limb([-1.2, 0.72, -1.14], [-1.62, 0.85, -0.6], 0.17, 0.15, WALRUS, 0.08);
  k.limb([-0.8, 0.7, 0.62], [-0.3, 0.52, 1.08], 0.2, 0.17, WALRUS, 0.1);
  k.limb([-0.3, 0.52, 1.08], [0.18, 1.0, 0.66], 0.17, 0.14, WALRUS, 0.08);
  k.egg([0.24, 1.05, 0.58], [0.18, 0.12, 0.21], WALRUS, 0.08);
  k.dab([-0.15, 1.24, 0], [0.6, 0.22, 0.5], '#dca88e', 0.7);
  k.dab([0.08, 1.24, 0], [0.06, 0.06, 0.06], '#8a5040', 0.4);
  // gold spots on the shorts
  for (const [x, y, z] of [[0.42, 0.94, -0.24], [0.62, 0.93, 0.2], [0.86, 0.78, -0.42], [0.5, 0.82, 0.52], [0.98, 0.76, 0.3], [0.72, 0.9, -0.1]]) k.dab([x, y, z], [0.085, 0.085, 0.085], '#ffd23f', 0.15);

  // the head looks towards +z and stands upright
  const h = new Clay([-0.75, -1.05, -0.65], [0.75, 0.7, 0.8], 0.05);
  h.egg([0, 0.02, 0], [0.5, 0.48, 0.46], WALRUS);
  h.egg([0, -0.36, 0.0], [0.48, 0.38, 0.42], WALRUS, 0.12);
  // it smiles in its sleep
  h.scoop([0, -0.4, 0.46], [0.15, 0.08, 0.14], '#7a2c34', 0.03);
  for (const s of [-1, 1]) {
    h.egg([s * 0.17, -0.18, 0.41], [0.24, 0.18, 0.2], '#e2b79c', 0.05);
    h.limb([s * 0.16, -0.32, 0.5], [s * 0.2, -0.88, 0.56], 0.075, 0.035, '#fff6e0', 0.015);
    h.dab([s * 0.38, -0.02, 0.32], [0.13, 0.1, 0.13], '#f07e70', 0.7);
  }
  h.egg([0, -0.02, 0.53], [0.115, 0.075, 0.07], '#4a2a34', 0.02);
  walrusSkin = { body: k.skin(), head: h.skin() };
  return walrusSkin;
}

/** The head with everything on it: whiskers, a party hat, and sunglasses or (for somebody with work to do) safety goggles. */
export function walrusHead(bag: Bag, sun: boolean): void {
  const { b, m } = bag;
  own(b, m.skin, walrusShape().head.clone());
  for (const s of [-1, 1])
    for (let i = 0; i < 4; i++) {
      const y = -0.1 - i * 0.055;
      b.add(m.gloss, taper([[s * 0.24, y, 0.56], [s * 0.42, y + 0.05 - i * 0.03, 0.6], [s * 0.6, y - 0.02 - i * 0.05, 0.5]], [0.014, 0.007], 4, 5), '#fff0dc');
    }
  if (sun) {
    for (const s of [-1, 1]) {
      b.add(m.gloss, cyl(0.155, 0.155, 0.05, 22), '#15121c', [s * 0.18, 0.13, 0.46], [Math.PI / 2 - 0.05, 0, -s * 0.28]);
      b.add(m.gloss, taper([[s * 0.32, 0.15, 0.43], [s * 0.46, 0.15, 0.2], [s * 0.5, 0.11, 0]], [0.024, 0.02], 6, 8), '#15121c');
    }
    b.add(m.gloss, taper([[-0.06, 0.16, 0.49], [0, 0.19, 0.5], [0.06, 0.16, 0.49]], [0.022, 0.022], 6, 6), '#15121c');
  } else {
    goggles(inside(party(bag), [0, 0.13, 0.42]), 0.78, '#ffc629');
    b.add(m.gloss, ring(0.485, 0.028, 26, 5), '#2c2a44', [0, 0.13, 0.0], [Math.PI / 2, 0, 0], [1.03, 0.95, 1]);
  }
  partyHat(inside(party(bag), [0.02, 0.36, -0.06], [sun ? -0.12 : -0.2, 0, sun ? 0.08 : -0.08]), 0.34, 0.74, sun ? 0 : 1);
}

/** An air mattress with a walrus in shorts on it, on the water at a point. */
export function walrusAfloat(ctx: Ctx, surf: Surf, bag: Bag, x: number, z: number, rot: number, scale = 1): void {
  const g = new THREE.Group();
  const b = new Build();
  const { m } = bag;
  const cols = ['#ffc629', '#fff6ea', '#19a7a8', '#fff6ea', '#ffc629'];
  for (let i = 0; i < 5; i++) b.add(m.gloss, pill(0.32, 3.7, 14), cols[i], [0.1, 0.1, (i - 2) * 0.55], [0, 0, Math.PI / 2], [1, 1, 1.02]);
  b.add(m.gloss, pill(0.36, 2.3, 14), '#19a7a8', [-1.95, 0.36, 0], [Math.PI / 2, 0, 0]);
  own(b, m.skin, walrusShape().body.clone());
  const mine = bag.within(b);
  // the head lies on the pillow, with the crown away from the feet, and is turned a little to the side
  const up = V(-0.62, 0.78, -0.1).normalize();
  const face = V(0.5, 0.34, 0.8);
  face.addScaledVector(up, -face.dot(up)).normalize();
  const turn = new THREE.Euler().setFromRotationMatrix(new THREE.Matrix4().makeBasis(V().crossVectors(up, face), up, face));
  mine.in([-1.42, 1.12, 0.02], [turn.x, turn.y, turn.z], 1.08, () => walrusHead(mine, true));
  mine.in([0.3, 1.14, 0.56], [0, 0, 0], 0.62, () => drink(mine, '#35b7d8'));
  for (const mesh of b.into(g)) mesh.userData.noCast = true;
  g.scale.setScalar(scale);
  ctx.add(g);
  const r = surf.ring(x, z, 1.9 * scale, 0.55);
  ctx.animate((_dt, t) => {
    const [px, pz] = [x + Math.sin(t * 0.13) * 1.1, z + Math.cos(t * 0.17) * 0.7];
    g.position.set(px, surf.at(px, pz) - 0.02 * scale, pz);
    g.rotation.set(Math.sin(t * 0.8) * 0.04, rot + Math.sin(t * 0.11) * 0.3, Math.sin(t * 0.95 + 1) * 0.045);
    r.x = px;
    r.z = pz;
  });
}

// ───────────────────────────── far out ─────────────────────────────

/** A tall ship, about 30 long, the bow towards +x, with the sun in her sails. */
export function ship(ctx: Ctx, bag: Bag, x: number, z: number, rot: number, scale = 1): void {
  const { m } = bag;
  const b = new Build();
  const beam = (u: number) => 3.1 * (1 - Math.pow(u, 3)) * (0.78 + 0.22 * Math.min(1, u * 5));
  const hull = new Loom();
  const deck = (u: number) => 3.4 + 2.2 * Math.pow(1 - u, 4) + 1.4 * u ** 3;
  hull.sheet(24, 20, (u, v, o) => {
    const q = (v - 0.5) * 2;
    const k = Math.abs(q);
    o.set((u - 0.5) * 26 + k * u * u * 2, mix(-1.6, deck(u), k ** 1.4), Math.sign(q) * beam(u) * k ** 0.5);
  }, (u, v, o) => {
    const k = Math.abs(v - 0.5) * 2;
    o.copy(dye(k > 0.93 ? '#d9a441' : k > 0.72 && k < 0.84 ? (Math.floor(u * 24) % 3 === 1 ? '#ffcf72' : '#f6e6cc') : '#54251f'));
  }, true);
  own(b, m.matte, hull.done());
  b.add(m.wood, box(21, 0.3, 4.6, 0.1), '#b98252', [-1.5, 3.1, 0]);
  b.add(m.matte, box(4.4, 2.4, 4.6, 0.3), '#6b2f27', [-10.6, 4.4, 0]);
  for (const s of [-1, 0, 1]) b.add(m.glow, box(0.1, 0.9, 0.8, 0.05), '#ffc268', [-12.85, 4.7, s * 1.35]);
  const sails = new Loom();
  const [cream, warm] = [C('#fff3dc'), C('#f2cfa0')];
  const masts: [number, number, number][] = [[-6.8, 17, 3], [0.6, 21, 4], [7.4, 17.5, 3]];
  for (const [mx, h, n] of masts) {
    b.add(m.varnish, cyl(0.26, 0.12, h, 8), '#7a4526', [mx, 3 + h / 2, 0]);
    for (let i = 0; i < n; i++) {
      const y0 = 5.4 + (i * (h - 4)) / n;
      const hh = (h - 4) / n - 0.5;
      const w = mix(5.6, 2.9, i / n);
      const brace = 0.72 - i * 0.05;
      const [c, s] = [Math.cos(brace), Math.sin(brace)];
      b.add(m.varnish, cyl(0.09, 0.09, w * 2 + 0.6, 6), '#7a4526', [mx + 0.15, y0 + hh, 0], [Math.PI / 2, 0, -brace]);
      sails.sheet(8, 6, (u, v, o) => {
        const k = 0.3 + Math.sin(u * Math.PI) * Math.sin(v * Math.PI * 0.86 + 0.2) * 1.6;
        const side = (u - 0.5) * 2 * w * mix(1.04, 0.94, v);
        o.set(mx + k * c - side * s, y0 + v * hh + Math.sin(u * Math.PI) * 0.35 * (1 - v), side * c + k * s);
      }, (u, v, o) => void o.copy(cream).lerp(warm, 0.35 + 0.4 * Math.abs(Math.sin(u * 9.4)) * (1 - v)));
    }
  }
  b.add(m.varnish, taper([[11.5, 4.4, 0], [16, 6.2, 0], [19, 7.4, 0]], [0.26, 0.1], 7, 8), '#7a4526');
  for (const [a, h] of [[17.6, 15], [15, 12]] as const) {
    sails.sheet(5, 8, (u, v, o) => void o.set(mix(mix(a, 8.6, u), 7.8, v), mix(6.6 - u * 0.7, h, v), Math.sin(u * Math.PI) * 0.9 * (1 - v)), (_u, v, o) => void o.copy(cream).lerp(warm, 0.5 - v * 0.3));
  }
  own(b, m.paper, sails.done());
  // she carries lamps over the tops, and the flag
  const tops: V3[] = [[19, 7.4, 0], [7.4, 20.4, 0], [0.6, 24, 0], [-6.8, 20, 0], [-13, 7, 0]];
  const g = new THREE.Group();
  for (let i = 0; i < 4; i++) {
    for (let k = 0; k < 9; k++) {
      const t = (k + 0.5) / 9;
      const [p, q] = [tops[i], tops[i + 1]];
      b.add(m.glow, ball(0.2, 6, 5), FESTIVE[(i * 9 + k) % 6], [mix(p[0], q[0], t), mix(p[1], q[1], t) - 4 * t * (1 - t) * 1.1, 0]);
    }
  }
  const danish = new Loom();
  danish.sheet(9, 7, (u, v, o) => void o.set(-13.4 - u * 3.4, 6.6 + (v - 0.5) * 2.5 - u * 0.5, Math.sin(u * 5) * 0.3), (u, v, o) => void o.copy(dye((u > 0.33 && u < 0.45) || (v > 0.42 && v < 0.58) ? '#fff6ea' : '#d4182c')), true);
  own(b, m.paper, danish.done());
  for (const mesh of b.into(g)) mesh.userData.noShadow = true;
  g.scale.setScalar(scale);
  ctx.add(g);
  const y = ctx.theme.water!.level;
  ctx.animate((_dt, t) => {
    g.position.set(x + Math.sin(t * 0.03) * 3, y + Math.sin(t * 0.6) * 0.25 * scale, z);
    g.rotation.set(Math.sin(t * 0.5) * 0.035, rot, Math.sin(t * 0.42 + 1) * 0.02);
  });
}

/** A hot-air balloon that looks like something from the tree. */
export function balloon(ctx: Ctx, bag: Bag, x: number, y: number, z: number, scale = 1): void {
  const { m } = bag;
  const b = new Build();
  const skin = new Loom();
  const [red, white, gold] = [C('#d8243a'), C('#fff3e2'), C('#ffb92e')];
  const R = 6;
  const prof = (v: number): [number, number] => {
    // round on top, drawn in to the mouth
    const a = v * Math.PI;
    const r = Math.sin(a) * R;
    const h = -Math.cos(a) * R;
    const neck = smooth(0.34 - v, 0, 0.3);
    return [mix(r, 1.15 + v * 3.4, neck), h - neck * 2.4];
  };
  skin.sheet(48, 30, (u, v, o) => {
    const a = u * TAU;
    const [r, h] = prof(0.09 + v * 0.91);
    const bulge = 1 + 0.035 * Math.abs(Math.sin(a * 6));
    o.set(Math.cos(a) * r * bulge, h, -Math.sin(a) * r * bulge);
  }, (u, v, o) => {
    const zig = Math.abs(((u * 12) % 1) - 0.5) * 0.09;
    if (v > 0.5 + zig && v < 0.6 + zig) o.copy(gold);
    else if (v > 0.44 + zig && v < 0.66 + zig) o.copy(white);
    else o.copy(Math.floor(u * 12) % 2 ? red : v > 0.62 ? white : red);
  }, true);
  own(b, m.paper, skin.done());
  // the cap and the loop it would hang from
  b.add(m.gold, turned([[0, 0.9], [1.1, 0.8], [1.25, 0.1], [1.32, -0.2]].reverse() as [number, number][], 24), '#ffc23a', [0, R - 0.1, 0]);
  b.add(m.gold, ring(0.62, 0.11, 22, 8), '#ffc23a', [0, R + 1.25, 0]);
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * TAU;
    b.add(m.matte, taper([[Math.cos(a) * 1.9, -7.2, Math.sin(a) * 1.9], [Math.cos(a) * 0.85, -11, Math.sin(a) * 0.85]], [0.04, 0.04], 4, 2), '#5a4436');
  }
  b.add(m.wood, turned([[0, -12.7], [0.9, -12.7], [1.05, -11.1], [1.15, -11], [1.0, -10.9], [0.85, -12.4], [0, -12.4]], 18), '#b07a42');
  for (const [s, c] of [[-0.4, '#1f7f8a'], [0.4, '#e0243c']] as const) {
    b.add(m.matte, pill(0.26, 0.6, 10), c, [s, -11, 0]);
    b.add(m.matte, ball(0.28, 12, 9), '#f0b48c', [s, -10.25, 0]);
    b.add(m.cloth, cone(0.27, 0.6, 12), c, [s, -9.85, 0]);
  }
  b.add(m.glow, ball(0.4, 10, 8), '#ffb03a', [0, -8.4, 0], [0, 0, 0], [0.8, 1.7, 0.8]);
  const g = new THREE.Group();
  for (const mesh of b.into(g)) mesh.userData.noShadow = true;
  g.scale.setScalar(scale);
  ctx.add(g);
  ctx.animate((_dt, t) => {
    g.position.set(x + Math.sin(t * 0.05) * 5, y + Math.sin(t * 0.21) * 1.2, z);
    g.rotation.set(Math.sin(t * 0.3) * 0.03, t * 0.04, Math.cos(t * 0.27) * 0.03);
  });
}

/** Hills on the horizon, one ridge behind the other, bluer the further away. */
export function farIslands(bag: Bag, list: [x: number, z: number, wide: number, high: number][]): void {
  const { b, m, rng } = bag;
  const level = bag.ctx.theme.water!.level;
  for (const [x, z, w, h] of list) {
    const s = rng.range(0, 50);
    const loom = new Loom();
    const far = smooth(Math.hypot(x, z), 180, 620);
    const [foot, wood, top] = [C('#e0a070').lerp(dye('#e59a7c'), far), C('#2f6a5a').lerp(dye('#8a5f90'), 0.25 + far * 0.6), C('#6a7a9c').lerp(dye('#a9739c'), 0.3 + far * 0.5)];
    // seen from the court: a wall of hills, bent around so that it has a front and an end
    const ridge = (u: number) => {
      const a = u * 9 + s;
      const n = 0.5 + 0.32 * Math.sin(a * 0.9) + 0.2 * Math.sin(a * 2.1 + 1) + 0.1 * Math.abs(Math.sin(a * 5.3)) + 0.05 * Math.abs(Math.sin(a * 13.7 + s));
      return Math.max(0.05, n) * Math.pow(Math.sin(Math.PI * u), 0.65);
    };
    const turn = Math.atan2(x, z);
    const [cx, cz] = [Math.cos(turn), -Math.sin(turn)];
    for (const k of [1, 0.55]) {
      loom.sheet(64, 9, (u, v, o) => {
        const along = (u - 0.5) * 2 * w * (k === 1 ? 1 : 1.25);
        const back = (k === 1 ? 26 : 0) + Math.sin(u * Math.PI) * 10 * (1 - v) * -1;
        const y = ridge(k === 1 ? u : (u * 1.3 + 0.37) % 1 * 0.8 + 0.1) * h * k * v * (k === 1 ? 1 : Math.sin(Math.PI * u) ** 0.5);
        const out = back + v * 12;
        o.set(x + cx * along + Math.sin(turn) * out, level - 0.6 + y + Math.sin(u * 90 + v * 20) * h * 0.012 * v, z + cz * along + Math.cos(turn) * out);
      }, (u, v, o) => void o.copy(foot).lerp(wood, smooth(v, 0.02, 0.16)).lerp(top, v * (k === 1 ? 0.85 : 0.35)).multiplyScalar(0.94 + 0.06 * Math.sin(u * 120 + v * 30)), false, true);
    }
    own(b, m.paper, loom.done());
  }
}
