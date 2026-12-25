import * as THREE from 'three';
import { CREAM, FONT, GOLD, NIGHT, PINK, blob, canvasTexture, faceBoard, lookAt, merge, paints, part, pointScale, pop, smooth, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { clearGlass, withRim } from '../engine/gfx/materials.ts';
import { ease, rand } from '../engine/util.ts';
import { ball, Bag, cone, cyl, taper, turned } from '../figures/shapes.ts';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';

// ─────────────────────────────────────────────────────────────────────────────
//  Round 2's props on the ground round the board: chairs that hop to the left
//  (the table bomb behind them is in bomb.ts, the cake and the train further
//  back in cake.ts), and by Kurt on the right a tower of glasses and a giant
//  bottle that fills them. They come when they're installed and then just
//  potter about, calmly.
//  The board stands at z = 0 (about x ±9.3); Kurt hovers at x = 12, z = 1.8.
// ─────────────────────────────────────────────────────────────────────────────

export const CHAIRS_AT = new THREE.Vector3(-14.2, 0, 3);
export const GLASSES_AT = new THREE.Vector3(16.3, 0, -2);
export const BOTTLE_AT = new THREE.Vector3(23, 0, -8.5);

const TAU = Math.PI * 2;

// ───────────────────────────── Hoppestole ─────────────────────────────

/** A dining chair with a face, a party hat and trainers on: about 2.7 high, its front is +z. */
function chair(color: string, second: string, hat: string): Bag {
  const b = new Bag();
  const dark = new THREE.Color(color).multiplyScalar(0.62);
  const box = (w: number, h: number, d: number, r = 0.07, soft = 1) => new RoundedBoxGeometry(w, h, d, soft, r);
  b.add(box(1.5, 0.2, 1.4), color, [0, 1.22, 0], [0, 0, 0], 1, 'skin');
  // the cushion, with a button in the middle
  b.add(box(1.3, 0.24, 1.2, 0.12, 2), second, [0, 1.4, 0.02]);
  b.add(ball(0.09, 12, 8), hat, [0, 1.51, 0.02], [0, 0, 0], [1, 0.5, 1]);
  for (const x of [-1, 1]) {
    for (const z of [-1, 1]) {
      // legs in striped socks
      b.add(taper([[x * 0.6, 1.2, z * 0.54], [x * 0.66, 0.6, z * 0.6], [x * 0.7, 0.16, z * 0.64]], [0.1, 0.085, 0.075], 8, 10), (_x, y, _z, out) => out.set(y < 0.62 ? (Math.floor(y / 0.1) % 2 ? '#ffffff' : second) : color), [0, 0, 0], [0, 0, 0], 1, 'skin');
      b.add(ball(0.2, 12, 8), hat, [x * 0.7, 0.17, z * 0.64 + 0.09], [0, 0, 0], [0.82, 0.72, 1.45], 'skin');
      b.add(box(0.36, 0.09, 0.62, 0.04), '#ffffff', [x * 0.7, 0.05, z * 0.64 + 0.09]);
    }
    // the posts of the back
    b.add(taper([[x * 0.62, 1.2, -0.6], [x * 0.64, 2.0, -0.7], [x * 0.6, 2.78, -0.86]], [0.1, 0.09, 0.08], 8, 6), color, [0, 0, 0], [0, 0, 0], 1, 'skin');
  }
  b.add(box(1.42, 0.62, 0.16, 0.08), color, [0, 2.42, -0.78], [-0.2, 0, 0], 1, 'skin');
  b.add(box(1.24, 0.22, 0.12, 0.05), dark, [0, 1.86, -0.68], [-0.14, 0, 0], 1, 'skin');
  // a face on the back
  for (const x of [-1, 1]) {
    b.add(ball(0.2, 16, 10), '#ffffff', [x * 0.3, 2.5, -0.68], [0, 0, 0], [1, 1.12, 0.6], 'skin');
    b.add(ball(0.095, 12, 8), '#15151f', [x * 0.27, 2.47, -0.56], [0, 0, 0], [1, 1.1, 0.5], 'skin');
    b.add(ball(0.03, 8, 6), '#ffffff', [x * 0.27 + 0.035, 2.52, -0.51], [0, 0, 0], 1, 'skin');
  }
  b.add(taper([[-0.2, 2.24, -0.65], [0, 2.17, -0.63], [0.2, 2.24, -0.65]], [0.03, 0.035, 0.03], 8, 12), '#15151f');
  // the hat sits a little crooked
  const c = [new THREE.Color(hat), new THREE.Color(CREAM)];
  b.add(cone(0.36, 0.85, 22), (x, y, _z, out) => out.copy(c[Math.abs(Math.floor((y + x * 0.7) / 0.17)) % 2]), [0.2, 3.12, -0.86], [-0.08, 0, -0.2], 1, 'skin');
  b.add(ball(0.12, 12, 10), GOLD, [0.29, 3.56, -0.9]);
  return b;
}

/** In Denmark one jumps down from a chair into the new year. These have been practising all by themselves. */
export function chairs(): Effect {
  const g = new THREE.Group();
  g.position.copy(CHAIRS_AT);
  const all: { root: THREE.Group; body: THREE.Group; shadow: ReturnType<typeof blob>; size: number }[] = [];
  const RX = 3.3;
  const RZ = 1.75;
  let hops = 0;
  const TIME = 0.78;
  return {
    id: 'chairs',
    look: lookAt(new THREE.Vector3(CHAIRS_AT.x + 0.2, 1.8, CHAIRS_AT.z), [CHAIRS_AT.x + 3.2, 3.9, CHAIRS_AT.z + 8.6]),
    build(c) {
      const of = paints(c.env());
      const looks: [string, string, string][] = [
        ['#3557e0', GOLD, PINK], [PINK, CREAM, '#3ddcff'], [GOLD, '#8a4dff', '#3557e0'], ['#26c3b0', PINK, GOLD], ['#8a4dff', GOLD, '#3ddcff'],
      ];
      looks.forEach((l, i) => {
        const root = new THREE.Group();
        const body = new THREE.Group();
        body.add(...chair(...l).build(of));
        const shadow = blob(1.35, 0.5);
        root.add(shadow, body);
        g.add(root);
        all.push({ root, body, shadow, size: [0.86, 0.72, 0.8, 0.66, 0.76][i] });
      });
      return g;
    },
    update(dt, a, c) {
      hops += (dt / TIME) * smooth(stage(a, 0.55, 0.3));
      all.forEach((ch, i) => {
        // each of them gets there from above, one after the other
        const down = stage(a, i * 0.075, 0.24);
        const drop = (1 - ease.inQuad(down)) * 9;
        const hit = stage(a, i * 0.075 + 0.24, 0.16);
        const thump = Math.sin(hit * Math.PI) * (1 - hit) * 0.55;
        // a hop: up and forward, then a moment on the ground to gather strength
        const p = hops * 1 - i * 0.17;
        const n = Math.floor(p);
        const f = p - n;
        const air = Math.min(1, f / 0.62);
        const still = f > 0.62 ? (f - 0.62) / 0.38 : 0;
        const go = smooth(stage(a, 0.55, 0.2));
        const jump = 4 * air * (1 - air) * 0.95 * go;
        const th = (n + smooth(air)) * 0.13 - i * 0.98;
        ch.root.position.set(Math.cos(th) * RX, 0, Math.sin(th) * RZ);
        ch.root.rotation.y = Math.atan2(-RX * Math.sin(th), RZ * Math.cos(th));
        ch.root.visible = a > i * 0.075;
        ch.body.position.y = drop + jump;
        const squash = 1 - 0.15 * Math.sin(still * Math.PI) * go - thump;
        const long = 1 + 0.07 * (jump > 0 ? Math.abs(1 - 2 * air) : 0) + (down < 1 && down > 0 ? 0.12 : 0);
        ch.body.scale.set(ch.size * (2 - squash) ** 0.6, ch.size * squash * long, ch.size * (2 - squash) ** 0.6);
        ch.body.rotation.set((air - 0.5) * 0.26 * go * (jump > 0 ? 1 : 0), 0, Math.sin(c.time * 1.7 + i * 1.9) * 0.03);
        ch.shadow.material.opacity = 0.5 * stage(a, i * 0.075, 0.2) * (1 - 0.35 * jump);
        ch.shadow.scale.setScalar(ch.size * (1 - 0.18 * jump));
      });
    },
  };
}

// ───────────────────────────── Glastårn ─────────────────────────────

const LAYERS = 4;
const STEP = 1.14;
const GLASS_H = 1.07;
const TABLE = 1.15;
/** The top glass (the bottle aims for it). */
export const TOP_GLASS = new THREE.Vector3(GLASSES_AT.x, TABLE + (LAYERS - 0.12) * GLASS_H, GLASSES_AT.z);

/** Thirty glasses on top of each other: first empty and nervous, later full of whatever comes out of the bottle. */
export function glassTower(): Effect {
  const g = new THREE.Group();
  g.position.copy(GLASSES_AT);
  g.rotation.y = -0.42;
  const table = new THREE.Group();
  const shadow = blob(3.9, 0.55);
  let glasses: THREE.InstancedMesh | null = null;
  let drinks: THREE.InstancedMesh | null = null;
  const spots: { layer: number; x: number; z: number; at: number }[] = [];
  for (let k = 0; k < LAYERS; k++) {
    const n = LAYERS - k;
    for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) spots.push({ layer: k, x: (i - (n - 1) / 2) * STEP, z: (j - (n - 1) / 2) * STEP, at: 0.12 + k * 0.17 + ((i * 3 + j * 5) % 7) * 0.012 });
  }
  /** How many layers are full (from the top). */
  let full = 0;
  let before = 0;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  return {
    id: 'glasses',
    look: lookAt(new THREE.Vector3(GLASSES_AT.x - 0.4, 3.1, GLASSES_AT.z), [GLASSES_AT.x - 4.4, 5.6, GLASSES_AT.z + 10.5]),
    build(c) {
      const of = paints(c.env());
      const b = new Bag();
      // a round table with a cloth in folds, and a gold tray
      const cloth = new THREE.CylinderGeometry(3.1, 3.35, TABLE, 72, 5, true);
      const cp = cloth.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < cp.count; i++) {
        const low = 0.5 - cp.getY(i) / TABLE;
        const an = Math.atan2(cp.getZ(i), cp.getX(i));
        const k = 1 + Math.sin(an * 26) * 0.03 * low;
        cp.setXYZ(i, cp.getX(i) * k, cp.getY(i), cp.getZ(i) * k);
      }
      cloth.computeVertexNormals();
      b.add(cloth, (_x, y, _z, out) => out.set(y < 0.16 ? GOLD : '#3a4cc4'), [0, TABLE / 2, 0]);
      b.add(cyl(3.1, 3.1, 0.02, 60), '#3a4cc4', [0, TABLE - 0.02, 0]);
      b.add(cyl(2.75, 2.75, 0.04, 60), '#141c5c', [0, TABLE + 0.01, 0], [0, 0, 0], 1, 'skin');
      b.add(turned([[2.72, 0.03], [2.86, 0.16], [2.94, 0.13], [2.78, 0]], 60), GOLD, [0, TABLE, 0], [0, 0, 0], 1, 'metal');
      table.add(...b.build(of));
      const glass = turned([[0.32, 0], [0.34, 0.03], [0.08, 0.08], [0.05, 0.2], [0.05, 0.46], [0.1, 0.54], [0.36, 0.66], [0.54, 0.84], [0.57, GLASS_H], [0.545, GLASS_H], [0.51, 0.85], [0.34, 0.69], [0.06, 0.58]], 16);
      const see = clearGlass('#cfe6ff', 0.6);
      see.envMap = c.env();
      see.envMapIntensity = 1.35;
      glasses = new THREE.InstancedMesh(glass, see, spots.length);
      glasses.renderOrder = 3;
      glasses.frustumCulled = false;
      // what's in them: every glass its own flavour
      drinks = new THREE.InstancedMesh(turned([[0, 0], [0.28, 0.08], [0.47, 0.26], [0.5, 0.36], [0, 0.36]], 14), withRim(new THREE.MeshStandardMaterial({ roughness: 0.12, envMap: c.env(), envMapIntensity: 0.7 }), { wrap: 1.3, strength: 0.5 }), spots.length);
      drinks.frustumCulled = false;
      const col = new THREE.Color();
      spots.forEach((_, i) => drinks!.setColorAt(i, col.set(['#ffc23d', '#ff7aa8', '#ffd76a', '#ff9a4a', '#ff5f95'][(i * 7) % 5])));
      g.add(shadow, table, glasses, drinks);
      return g;
    },
    update(dt, a, c) {
      // the bottle has been opened: it runs down from glass to glass
      const poured = c.amount('champagne');
      if (a <= 0) full = 0;
      else if (poured <= 0) full = Math.max(0, full - dt * 3);
      else if (before <= 0 && a >= 1 && poured >= 1) full = LAYERS;
      else if (poured > 0.78) full = Math.min(LAYERS, full + dt * 1.9);
      before = a;
      const up = pop(stage(a, 0, 0.2));
      table.scale.set(up, Math.max(0.001, up), up);
      shadow.material.opacity = 0.55 * stage(a, 0, 0.2);
      if (!glasses || !drinks) return;
      const t = c.time;
      // when the last one is on, the whole tower has to think about whether it wants to stay up
      const scare = a < 1 ? stage(a, 0.7, 0.12) * (1 - stage(a, 0.86, 0.14)) : 0;
      const lean = Math.sin(t * 1.3) * 0.006 + Math.sin(t * 5.2) * 0.05 * scare;
      spots.forEach((sp, i) => {
        const k = stage(a, sp.at, 0.2);
        const y = TABLE + 0.04 + sp.layer * GLASS_H;
        const drop = (1 - ease.outBounce(k)) * 2.6;
        const h = y - TABLE;
        const off = lean * h * (1 + h * 0.22);
        e.set(Math.sin(t * 1.1 + 1) * 0.003 * h, 0, -lean * (1 + h * 0.4));
        q.setFromEuler(e);
        p.set(sp.x + off, y + drop - Math.abs(sp.x) * Math.abs(lean) * 0.2, sp.z + Math.sin(t * 1.1 + 1) * 0.003 * h * h);
        const size = k > 0 ? 0.6 + 0.4 * Math.min(1, k * 3) : 0;
        glasses!.setMatrixAt(i, m.compose(p, q, s.setScalar(size)));
        const f = THREE.MathUtils.clamp(full - (LAYERS - 1 - sp.layer), 0, 1);
        p.addScaledVector(s.set(0, 1, 0).applyQuaternion(q), 0.61);
        const w = f <= 0 ? 0 : 0.45 + 0.55 * f ** 0.6;
        drinks!.setMatrixAt(i, m.compose(p, q, s.set(w, Math.max(0.0001, f), w)));
      });
      glasses.instanceMatrix.needsUpdate = true;
      drinks.instanceMatrix.needsUpdate = true;
      drinks.visible = full > 0;
    },
  };
}

// ───────────────────────────── Børnebobler ─────────────────────────────

function labelTexture(): THREE.CanvasTexture {
  // wraps round the bottle; the middle of the canvas faces the board. The text sits a little to the right of it, so that
  // it can be read both from there and by the camera that shows the bottle being opened
  return canvasTexture(1024, 224, (ctx) => {
    ctx.fillStyle = '#fff3d6';
    ctx.fillRect(0, 0, 1024, 224);
    ctx.fillStyle = '#d4a531';
    ctx.fillRect(0, 10, 1024, 10);
    ctx.fillRect(0, 204, 1024, 10);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = NIGHT;
    ctx.font = `700 60px ${FONT}`;
    ctx.fillText('BØRNE-', 550, 62);
    ctx.fillText('BOBLER', 550, 118);
    ctx.fillStyle = PINK;
    ctx.font = `700 32px ${FONT}`;
    ctx.fillText('★ 2027 ★', 550, 174);
  });
}

export function champagne(): Effect {
  const g = new THREE.Group();
  g.position.copy(BOTTLE_AT);
  faceBoard(g, BOTTLE_AT);
  g.updateMatrixWorld(true);
  const bottle = new THREE.Group();
  const cork = new THREE.Group();
  const shadow = blob(3, 0.5);
  const SIZE = 1.25;
  /** What flies out when it's opened. */
  let spray: THREE.InstancedMesh | null = null;
  const drops = Array.from({ length: 46 }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), s: 0, life: 0 }));
  /** The arc over to the top glass, and the bubbles in it. */
  let arc: THREE.Mesh<THREE.TubeGeometry, THREE.Material> | null = null;
  let bubbles: THREE.InstancedMesh | null = null;
  const BUB = 52;
  const ARC = 44;
  const bub = Array.from({ length: BUB }, () => ({ at: Math.random(), speed: rand(0.42, 0.6), x: rand(-1, 1), y: rand(-1, 1), s: rand(0.55, 1.25) }));
  const target = g.worldToLocal(TOP_GLASS.clone());
  /** Seconds since it popped (−1: the cork is in). */
  let since = -1;
  let before = 0;
  const corkV = new THREE.Vector3();
  const mouth = new THREE.Vector3();
  const from = new THREE.Vector3();
  const at = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const MOUTH_Y = 8.05;
  const TILT = new THREE.Euler(0.13, 0, 0.17);
  mouth.set(0, MOUTH_Y * SIZE, 0).applyEuler(TILT);
  /** Along the arc: 0 = at the bottle, 1 = in the glass. */
  const onArc = (k: number, out: THREE.Vector3) => {
    out.lerpVectors(mouth, target, k);
    out.y += 4 * k * (1 - k) * 2.2;
    return out;
  };
  const line = new THREE.CatmullRomCurve3(Array.from({ length: 15 }, (_, i) => onArc(i / 14, new THREE.Vector3())));
  const restCork = () => {
    cork.position.set(-2.4, 0.52, 3.2);
    cork.rotation.set(0.3, 0.6, Math.PI / 2);
    cork.scale.setScalar(SIZE);
  };
  return {
    id: 'champagne',
    look: lookAt(new THREE.Vector3(BOTTLE_AT.x - 2.6, 6.2, BOTTLE_AT.z + 2), [BOTTLE_AT.x - 3.6, 7.4, BOTTLE_AT.z + 23]),
    build(c) {
      const v2 = (r: number, y: number) => new THREE.Vector2(r, y);
      const glass = new THREE.MeshPhysicalMaterial({
        color: '#27349a', roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1, envMap: c.env(), envMapIntensity: 1.5, emissive: '#0c1348', emissiveIntensity: 0.9,
      });
      const shape = [v2(0, 0), v2(1.25, 0), v2(1.32, 0.15), v2(1.35, 0.5), v2(1.35, 4.2), v2(1.3, 4.7), v2(1.05, 5.4), v2(0.7, 6.0), v2(0.5, 6.5), v2(0.46, 7.6), v2(0.5, 7.75), v2(0.5, 7.95), v2(0.42, 8.0)];
      const gold = std('#e8c25a', { metalness: 0.85, roughness: 0.3, envMap: c.env(), emissive: '#4a3205', emissiveIntensity: 0.4 });
      const foil = [v2(0.54, 6.25), v2(0.51, 6.6), v2(0.5, 7.6), v2(0.54, 7.78), v2(0.54, 7.98), v2(0.3, 8.03)];
      const tex = labelTexture();
      const label = new THREE.Mesh(
        new THREE.CylinderGeometry(1.37, 1.37, 1.9, 48, 1, true, Math.PI, TAU),
        std('#ffffff', { map: tex, roughness: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.25 }),
      );
      label.position.y = 2.6;
      // a mushroom of a cork
      cork.add(new THREE.Mesh(merge([
        part(new THREE.CylinderGeometry(0.42, 0.38, 0.5, 18), [0, 0.25, 0]),
        part(new THREE.SphereGeometry(0.55, 18, 10, 0, TAU, 0, Math.PI / 2), [0, 0.48, 0], [1, 0.7, 1]),
      ]), std('#c8935a', { roughness: 0.9, emissive: '#3a2410', emissiveIntensity: 0.4 })));
      bottle.add(new THREE.Mesh(new THREE.LatheGeometry(shape, 40), glass), new THREE.Mesh(new THREE.LatheGeometry(foil, 40), gold), label);
      bottle.rotation.copy(TILT);
      const drink = new THREE.MeshStandardMaterial({ color: '#ffd77a', transparent: true, opacity: 0.62, roughness: 0.05, envMap: c.env(), emissive: '#ffb43c', emissiveIntensity: 0.55, depthWrite: false });
      arc = new THREE.Mesh(new THREE.TubeGeometry(line, ARC, 0.13, 8), drink);
      arc.renderOrder = 2;
      const shine = new THREE.MeshStandardMaterial({ color: '#fff3c4', roughness: 0.05, metalness: 0.2, envMap: c.env(), emissive: '#ffe08a', emissiveIntensity: 0.6 });
      bubbles = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 12, 8), shine, BUB);
      spray = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 7), shine, drops.length);
      for (const m of [bubbles, spray]) m.frustumCulled = false;
      g.add(shadow, bottle, cork, arc, bubbles, spray);
      return g;
    },
    update(dt, a, c) {
      if (a <= 0) since = -1;
      // it rises out of the snow …
      const e = pop(stage(a, 0, 0.42));
      bottle.scale.set(SIZE * (0.6 + 0.4 * e), Math.max(0.001, SIZE * e), SIZE * (0.6 + 0.4 * e));
      shadow.material.opacity = 0.5 * stage(a, 0, 0.3);
      if (since < 0) {
        // … and the cork creeps up, until it can't be held back (back from a game, it's lying in the snow already)
        if (before <= 0 && a >= 1) {
          since = 99;
          restCork();
        } else if (a > 0.5) {
          since = 0;
          corkV.set(-1.6, 13, 2.4);
          for (const d of drops) {
            d.p.copy(mouth);
            d.v.set(rand(-2.2, 1.6), rand(5, 11), rand(-1.4, 2));
            d.s = rand(0.6, 1.4);
            d.life = rand(1.1, 1.8);
          }
        } else {
          const creep = stage(a, 0.28, 0.22);
          cork.position.copy(mouth).multiplyScalar(Math.max(0.001, e) * (1 + creep * 0.045 - 0.012));
          cork.rotation.set(TILT.x, 0, TILT.z + Math.sin(c.time * 24) * 0.05 * creep);
          cork.scale.setScalar(Math.max(0.001, SIZE * e));
        }
      } else if (since < 90) {
        if (cork.position.y > 0.52 || corkV.y > 0) {
          corkV.y -= 18 * dt;
          cork.position.addScaledVector(corkV, dt);
          cork.rotation.x += dt * 9;
          cork.rotation.z += dt * 4;
          if (cork.position.y <= 0.52) {
            corkV.set(0, 0, 0);
            restCork();
          }
        }
        since += dt;
      }
      before = a;
      if (!bubbles || !spray || !arc) return;
      // the first of it goes straight up …
      spray.visible = since >= 0 && since < 2;
      if (spray.visible) {
        drops.forEach((d, i) => {
          d.v.y -= 15 * dt;
          d.p.addScaledVector(d.v, dt);
          const left = 1 - since / d.life;
          spray!.setMatrixAt(i, m4.compose(d.p, q, sc.setScalar(left > 0 ? d.s * Math.min(1, left * 3) : 0)));
        });
        spray.instanceMatrix.needsUpdate = true;
      }
      // … and then it finds the glasses, if there are any
      const glasses = c.amount('glasses');
      const run = since < 0 ? 0 : stage(since, 0.2, 0.55) * Math.min(1, 0.4 + a) * stage(glasses, 0.5, 0.5);
      arc.visible = bubbles.visible = run > 0;
      if (!run) return;
      arc.geometry.setDrawRange(0, Math.floor(run * ARC) * 8 * 6);
      bub.forEach((b, i) => {
        b.at = (b.at + dt * b.speed) % 1;
        const k = b.at;
        onArc(k, at);
        from.set(b.x, b.y + Math.sin(c.time * 2 + i) * 0.4, b.x * b.y).multiplyScalar(0.05 + 0.13 * k);
        at.add(from);
        bubbles!.setMatrixAt(i, m4.compose(at, q, sc.setScalar(k < run ? b.s * Math.min(1, k * 9, (1 - k) * 7) : 0)));
      });
      bubbles.instanceMatrix.needsUpdate = true;
    },
  };
}

// ───────────────────────────── Isterninger ─────────────────────────────

const FIZZ_VERT = /* glsl */ `
  attribute vec3 seed;
  uniform float uTime;
  uniform float uScale;
  varying float vA;
  varying float vRing;
  void main() {
    vec3 p = position;
    vRing = step(0.45, seed.y);
    // the bubbles rise to the surface and sway a little; the glitter stays where it is
    float run = uTime * (0.045 + 0.05 * seed.x) + seed.z;
    float k = fract(run);
    if (vRing > 0.5) {
      p.y = k * 15.0;
      p.x += sin(uTime * (0.6 + seed.x) + seed.z * 40.0) * 0.35;
      vA = smoothstep(0.0, 0.08, k) * (1.0 - smoothstep(0.86, 1.0, k)) * 0.75;
    } else {
      vA = pow(max(0.0, sin(uTime * (0.8 + seed.x * 1.4) + seed.z * 40.0)), 8.0);
    }
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = (0.16 + seed.x * 0.22) * uScale / -mv.z;
    gl_Position = projectionMatrix * mv;
  }
`;
const FIZZ_FRAG = /* glsl */ `
  uniform float uAmt;
  varying float vA;
  varying float vRing;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float r = length(p);
    vec3 col;
    if (vRing > 0.5) {
      // a bubble: a bright edge, and the light in the corner
      float edge = smoothstep(0.3, 0.43, r) * (1.0 - smoothstep(0.43, 0.5, r));
      float dot0 = 1.0 - smoothstep(0.02, 0.1, length(p - vec2(-0.16, -0.16)));
      col = vec3(1.0, 0.86, 0.55) * edge * 1.1 + vec3(1.5) * dot0;
    } else {
      float star = max((1.0 - smoothstep(0.0, 0.08, abs(p.x))) * (1.0 - smoothstep(0.0, 0.5, abs(p.y))), (1.0 - smoothstep(0.0, 0.08, abs(p.y))) * (1.0 - smoothstep(0.0, 0.5, abs(p.x))));
      col = vec3(2.0, 2.0, 2.4) * (star + 1.0 - smoothstep(0.0, 0.18, r));
    }
    gl_FragColor = vec4(col * vA * uAmt, 1.0);
  }
`;

/** The cubes themselves are turned into ice by the board; this puts them in a glass full of bubbles. */
export function iceCubes(): Effect {
  let mat: THREE.ShaderMaterial | null = null;
  return {
    id: 'crystal',
    look: { pos: [0, 8.2, 17.5], target: [0, 7.4, 0] },
    build() {
      const N = 230;
      const pos = new Float32Array(N * 3);
      const seed = new Float32Array(N * 3);
      for (let i = 0; i < N; i++) {
        pos.set([rand(-9.5, 9.5), rand(0.5, 13), rand(-2.2, 1.8)], i * 3);
        seed.set([Math.random(), Math.random(), Math.random()], i * 3);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('seed', new THREE.BufferAttribute(seed, 3));
      mat = new THREE.ShaderMaterial({
        vertexShader: FIZZ_VERT,
        fragmentShader: FIZZ_FRAG,
        uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uScale: { value: 1000 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      return new THREE.Points(geo, mat);
    },
    update(_dt, a, c) {
      if (!mat) return;
      mat.uniforms.uTime.value = c.time;
      mat.uniforms.uAmt.value = a;
      mat.uniforms.uScale.value = pointScale(c);
    },
  };
}
