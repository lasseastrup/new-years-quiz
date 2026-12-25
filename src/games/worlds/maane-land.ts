import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, fade, heroGroup, type Build, type Ctx, type Hero } from './kit.ts';
import { solar } from './maane-base.ts';
import { rod, rover } from './maane-craft.ts';
import { noise2 } from './maane-ground.ts';
import { board, lampWire, moonKit } from './maane-kit.ts';
import { bootPrints, cheeseMine, crystals, holiday, letterBox, partyTable, rock, signpost, snowman, stand, stones, washing, wheelTracks, type Spot, type Stand } from './maane-props.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The Moon as a landscape to walk and drive around in: stones and fields of
//  crystals, and here and there something people have left behind – a tent, a
//  bus stop, the only garden for 384.400 km. Every one of them is a place
//  where something could be hidden.
// ─────────────────────────────────────────────────────────────────────────────

const RED = '#e02f3c';
const ORANGE = '#ff8430';
const TEAL = '#2fb8ad';
const CREAM = '#eadfc8';
const YELLOW = '#ffd21e';
const GOLD = '#ffc65a';
const STEEL = '#c9ccd6';
const v = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** Finished: and one can't walk through it. */
function done(ctx: Ctx, at: Spot, s: Stand, r: number, h: number): void {
  s.settle();
  const k = at.scale ?? 1;
  ctx.solid(at.x, at.z, r * k, h * k);
}

/** A board on two legs, with something important on it. */
function notice(b: Build, ctx: Ctx, at: V3, turn: number, w: number, h: number, bg: string, ink: string, lines: [number, string][], edge?: string): void {
  const { signs } = moonKit(ctx);
  const wood = ctx.mats.get('wood', 0.7);
  const old = b.base.clone();
  b.base.multiply(new THREE.Matrix4().makeRotationY(turn).setPosition(...at));
  for (const s of [-1, 1]) b.add(wood, box(0.13, 1.6 + h, 0.12, 0.03, 1), '#b98046', [s * w * 0.36, 0.5 + h / 2, -0.1]);
  b.add(wood, box(w + 0.16, h + 0.16, 0.12, 0.05, 2), bg, [0, 1.2 + h / 2, 0]);
  b.add(signs.mat, signs.plate(w, h, board(bg, ink, lines, { edge }), 96, lines.map((l) => l[1]).join()), '#ffffff', [0, 1.2 + h / 2, 0.068]);
  b.base.copy(old);
}

// ───────────────────────────── to live in ─────────────────────────────

/** A tent for one night (and nights are two weeks long here). */
function tent(ctx: Ctx, at: Spot, colors: [string, string]): void {
  const s = stand(ctx, at);
  const { b, lamp } = s;
  const matte = ctx.mats.get('matte');
  const gloss = ctx.mats.get('gloss');
  const N = 8;
  const R = 2.15;
  /** The cloth: `t` runs from the top (0) to the ground (1); it hangs in a little between the poles. */
  const skin = (a: number, t: number, out = 0): V3 => {
    const u = (a / (Math.PI * 2)) * N + 0.5;
    const hang = Math.sin((u - Math.floor(u)) * Math.PI);
    const e = t * Math.PI * 0.5;
    const r = R * Math.sin(e) * (1 - 0.09 * hang * Math.sin(e)) + out * Math.sin(e);
    return [Math.sin(a) * r, 1.95 * Math.cos(e) * (1 - 0.05 * hang) + out * Math.cos(e), Math.cos(a) * r];
  };
  const patch = (a0: number, a1: number, t0: number, t1: number, n: number, out: number): THREE.BufferGeometry => {
    const g = new THREE.PlaneGeometry(1, 1, n, n);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setXYZ(i, ...skin(a0 + (a1 - a0) * (p.getX(i) + 0.5), t0 + (t1 - t0) * (0.5 - p.getY(i)), out));
    g.computeVertexNormals();
    return g;
  };
  const w = (Math.PI * 2) / N;
  for (let i = 0; i < N; i++) {
    b.add(matte, patch((i - 0.5) * w, (i + 0.5) * w, 0, 1, 7, 0), colors[i % 2]);
    const a = (i + 0.5) * w;
    b.add(gloss, taper([0.02, 0.25, 0.5, 0.75, 1.02].map((t) => skin(a, t, 0.03)), [0.045, 0.045], 5, 9), CREAM);
    // ropes and pegs
    if (i % 2 === 0) {
      const p = skin(a, 0.5, 0.03);
      const q: V3 = [Math.sin(a) * 3.1, 0.12, Math.cos(a) * 3.1];
      b.add(matte, rod(p, q, 0.016, 4), '#f2efe6');
      b.add(gloss, rod([q[0], -0.25, q[2]], [q[0] * 1.03, 0.22, q[2] * 1.03], 0.04, 6), ORANGE);
    }
  }
  b.add(matte, turned([[R * 0.99, -0.9], [R * 0.995, 0.02]], 48), '#5a5560');
  b.add(gloss, ball(0.12, 12, 9), CREAM, [0, 1.99, 0]);
  // the door is open, and there's light inside
  const warm = new THREE.Color('#ffb45c');
  const door = patch(-0.29, 0.29, 0.44, 1, 10, 0.035);
  b.add(ctx.mats.get('glow'), door, (x, y, _z, c) => c.copy(warm).multiplyScalar(0.55 + 0.75 * Math.exp(-(x * x * 3 + (y - 0.35) ** 2 * 2.2))));
  b.add(matte, taper([[-0.62, 0.02, 2.08], [-0.6, 0.55, 2.0], [-0.46, 1.1, 1.72], [-0.1, 1.5, 1.34], [0.3, 1.38, 1.46], [0.55, 0.8, 1.9]], [0.1, 0.12, 0.1, 0.06], 8, 20), colors[1]);
  for (const x of [0, 1]) {
    b.add(gloss, box(0.3, 0.24, 0.62, 0.1, 2), '#f4f5fa', [0.72 + x * 0.36, 0.14, 2.55 + x * 0.12], [0, 0.25 - x * 0.4, 0]);
    b.add(gloss, cyl(0.16, 0.18, 0.42, 12), '#f4f5fa', [0.72 + x * 0.36, 0.4, 2.36 + x * 0.14]);
  }
  // a lantern
  b.add(gloss, cyl(0.17, 0.2, 0.08, 14), '#3a3c48', [-1.25, 0.06, 2.35]);
  b.add(gloss, cyl(0.12, 0.17, 0.12, 14), '#3a3c48', [-1.25, 0.5, 2.35]);
  lamp([-1.25, 0.28, 2.35], '#ffc06a', 0.3, 2, 0);
  lamp([0, 0.7, 2.1], '#ff9d45', 1.3, 0.45, 3);
  done(ctx, at, s, 2.3, 2.2);
}

const GOODS = ['FESTHATTE', 'RUGBRØD', 'LEVERPOSTEJ', 'LAKRIDS', 'TØRRE SOKKER', 'KAFFE', 'REMOULADE', 'KRANSEKAGE', 'NÆSTEN ILT', 'SKRUER'];

/** Boxes nobody has unpacked yet. */
function boxes(ctx: Ctx, at: Spot, first: number): void {
  const s = stand(ctx, at);
  const { signs } = moonKit(ctx);
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  const cols = [ORANGE, '#d9d4c8', TEAL, '#ffc53a', '#cdd2dc'];
  const stack: [number, number, number, number, number, number, number][] = [
    [-0.75, 0, 0, 1.7, 1.25, 1.3, 0.12],
    [1.15, 0, 0.25, 1.5, 1.0, 1.2, -0.18],
    [0.05, 1.18, 0.05, 1.45, 0.95, 1.15, 0.3],
    [-0.5, 0, 1.75, 1.2, 0.8, 0.95, 0.55],
  ];
  stack.forEach(([x, y, z, w, h, d, turn], i) => {
    const { b } = s;
    b.at([x, y, z], [0, turn, 0]);
    b.add(gloss, box(w, h, d, 0.1, 2), cols[(first + i) % cols.length], [0, h / 2, 0]);
    for (const e of [-1, 1]) {
      b.add(matte, new THREE.BoxGeometry(0.16, h + 0.04, d + 0.04), '#3a3c48', [e * w * 0.38, h / 2, 0]);
      b.add(ctx.mats.get('gold'), new THREE.BoxGeometry(0.2, 0.16, 0.05), GOLD, [e * w * 0.38, h * 0.62, d / 2 + 0.03]);
    }
    const text = GOODS[(first * 3 + i) % GOODS.length];
    const label = () => signs.plate(w * 0.58, h * 0.36, board('#fff6ea', '#22222a', [[0.66, text]]), 105, `box|${text}|${i}`);
    for (const e of [0, Math.PI]) b.add(signs.mat, label(), '#ffffff', [0, h * 0.5, Math.cos(e) * (d / 2 + 0.012)], [0, e, 0]);
    b.at();
  });
  done(ctx, at, s, 1.9, 2.2);
}

// ───────────────────────────── to do ─────────────────────────────

/** The only garden for 384.400 km: six blades of grass, and nobody may walk on them. */
function garden(ctx: Ctx, at: Spot): void {
  const s = stand(ctx, at);
  const { b } = s;
  const leaf = ctx.mats.get('leaf');
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  const W = 1.55;
  b.add(ctx.mats.get('plaster', 2), box(W * 2, 0.5, W * 2, 0.12, 3), '#5b3b28', [0, -0.06, 0]);
  const rng = ctx.rng;
  for (let i = 0; i < 9; i++) {
    const [x, z] = [rng.range(-1.1, 1.1), rng.range(-1.1, 1.1)];
    for (let k = 0; k < 6; k++) {
      const a = k * 1.05 + i;
      const h = rng.range(0.34, 0.72);
      b.add(leaf, taper([[x, 0.15, z], [x + Math.cos(a) * h * 0.18, 0.15 + h * 0.6, z + Math.sin(a) * h * 0.18], [x + Math.cos(a) * h * 0.5, 0.15 + h * 0.95, z + Math.sin(a) * h * 0.5]], [0.045, 0.035, 0.006], 4, 4), i % 2 ? '#4fb84a' : '#83d356');
    }
  }
  // one daisy
  b.add(leaf, rod([0.2, 0.1, 0.35], [0.25, 0.95, 0.42], 0.028, 5), '#4fb84a');
  b.at([0.25, 0.98, 0.43], [0.9, 0.2, 0]);
  for (let k = 0; k < 9; k++) b.add(matte, ball(0.1, 8, 6), '#ffffff', [Math.cos(k * 0.698) * 0.17, 0, Math.sin(k * 0.698) * 0.17], [0, -k * 0.698, 0], [1.1, 0.3, 0.6]);
  b.add(matte, ball(0.095, 10, 8), '#ffc21e', [0, 0.03, 0], [0, 0, 0], [1, 0.6, 1]);
  b.at();
  // a white picket fence
  const side = (x: number, z: number, turn: number) => {
    b.at([x, 0, z], [0, turn, 0]);
    for (const y of [0.38, 0.72]) b.add(matte, box(W * 2 + 0.5, 0.09, 0.06, 0.02, 1), '#c4c0b6', [0, y, 0]);
    for (let i = 0; i < 6; i++) b.add(matte, plate((q) => { q.moveTo(-0.13, -0.5); q.lineTo(0.13, -0.5); q.lineTo(0.13, 0.82); q.lineTo(0, 1.0); q.lineTo(-0.13, 0.82); q.closePath(); }, 0.05, 0.02), '#c4c0b6', [(i - 2.5) * 0.64, 0, 0.05]);
    b.at();
  };
  const F = W + 0.28;
  side(0, F, 0);
  side(0, -F, Math.PI);
  side(F, 0, Math.PI / 2);
  side(-F, 0, -Math.PI / 2);
  notice(b, ctx, [-0.2, 0.15, -F - 0.4], 0.06, 2.3, 1.1, '#2e7d46', '#ffffff', [[0.3, 'GRÆSSET MÅ'], [0.3, 'IKKE BETRÆDES']], '#ffffff');
  // a watering can (it takes the water a while to come out)
  b.at([1.4, 0, F + 0.7], [0, 0.6, 0]);
  b.add(gloss, turned([[0.3, 0], [0.32, 0.05], [0.27, 0.62], [0.2, 0.66]], 20), RED);
  b.add(gloss, rod([0.24, 0.12, 0], [0.78, 0.68, 0], 0.055, 8), RED);
  b.add(gloss, cone(0.16, 0.16, 14), RED, [0.8, 0.7, 0], [0, 0, 2.35]);
  b.add(gloss, new THREE.TorusGeometry(0.26, 0.035, 8, 18, 3.4), RED, [-0.18, 0.45, 0], [0, 0, 1.2]);
  b.at();
  done(ctx, at, s, 2.3, 1.2);
}

/** Moon golf. It's easy to hit far, and hard to find the ball. */
function golf(ctx: Ctx, at: Spot): void {
  const s = stand(ctx, at);
  const { b, g } = s;
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  // the green: a carpet that lies on the ground as it is (and has been mown in circles)
  const rings = 8;
  const n = 40;
  const at3 = (i: number, j: number): V3 => {
    const a = (j / n) * Math.PI * 2;
    const r = (i / rings) * (2.9 + 0.35 * Math.sin(a * 2 + 1) + 0.2 * Math.sin(a * 3));
    const p = g.localToWorld(v(Math.cos(a) * r, 0, Math.sin(a) * r));
    return [Math.cos(a) * r, ctx.heightAt(p.x, p.z) - g.position.y + (i === rings ? -0.1 : 0.09), Math.sin(a) * r];
  };
  for (let i = 0; i < rings; i++) {
    const pos: number[] = [];
    for (let j = 0; j < n; j++) pos.push(...at3(i, j), ...at3(i, j + 1), ...at3(i + 1, j), ...at3(i, j + 1), ...at3(i + 1, j + 1), ...at3(i + 1, j));
    const g1 = new THREE.BufferGeometry();
    g1.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g1.computeVertexNormals();
    b.add(matte, g1, i === rings - 1 ? '#23682f' : i % 2 ? '#3f9f4c' : '#5bb95f');
  }
  const y = 0.1;
  b.add(matte, new THREE.CircleGeometry(0.24, 24).rotateX(-Math.PI / 2), '#0c0d12', [0.7, y + 0.03, -0.5]);
  b.add(gloss, ring(0.25, 0.03, 28, 8), '#ffffff', [0.7, y + 0.03, -0.5], [Math.PI / 2, 0, 0]);
  b.add(gloss, cyl(0.045, 0.045, 3.2, 8), CREAM, [0.7, 1.6, -0.5]);
  b.add(matte, plate((q) => { q.moveTo(0, 0); q.lineTo(1.25, -0.42); q.lineTo(0, -0.84); q.closePath(); }, 0.03, 0.01), RED, [0.74, 3.15, -0.5]);
  b.add(gloss, ball(0.13, 14, 10), '#ffffff', [-0.6, y + 0.14, 0.6]);
  b.add(gloss, rod([-1.0, y + 0.1, 0.75], [-1.9, 2.1, 1.5], 0.035, 6), STEEL);
  b.add(gloss, box(0.42, 0.18, 0.16, 0.06, 2), '#3a3c48', [-0.88, y + 0.1, 0.72], [0, 0.5, 0.2]);
  notice(b, ctx, [-2.1, 0, -2.3], 0.25, 2.1, 1.1, CREAM, '#22222a', [[0.3, 'MÅNEGOLF'], [0.17, 'Slå ikke for hårdt.'], [0.17, 'Vi har kun én bold.']], '#3f9f4c');
  done(ctx, at, s, 0.6, 3);
}

/** The night bus to Earth. */
function busStop(ctx: Ctx, at: Spot): void {
  const s = stand(ctx, at);
  const { b, lamp } = s;
  const { signs } = moonKit(ctx);
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  const wood = ctx.mats.get('wood', 0.7);
  // a little house of coloured plates with a round roof
  for (const x of [-1.9, 1.9]) for (const z of [-0.75, 0.75]) b.add(gloss, cyl(0.08, 0.08, 3.6, 10), STEEL, [x, 1.2, z]);
  const arc = (r: number) => [...Array(17).keys()].map((i): [number, number] => [Math.sin((i / 8 - 1) * 0.63) * r, Math.cos((i / 8 - 1) * 0.63) * r - 3.24]);
  const roof = plate((q) => { for (const [i, [x, y]] of [...arc(4), ...arc(3.84).reverse()].entries()) if (i) q.lineTo(x, y); else q.moveTo(x, y); q.closePath(); }, 2.3, 0.04);
  b.add(gloss, roof, YELLOW, [0, 2.82, 0]);
  b.add(gloss, box(3.7, 1.7, 0.09, 0.03, 1), '#8fd0dc', [0, 1.45, -0.78]);
  b.add(matte, box(3.8, 0.12, 0.13, 0.03, 1), STEEL, [0, 2.32, -0.78]);
  b.add(matte, box(3.8, 0.12, 0.13, 0.03, 1), STEEL, [0, 0.6, -0.78]);
  for (const z of [-0.32, -0.02]) b.add(wood, box(3.0, 0.09, 0.26, 0.03, 1), '#b98046', [0, 0.72, z]);
  for (const x of [-1.2, 1.2]) b.add(matte, box(0.1, 0.72, 0.5, 0.03, 1), '#3a3c48', [x, 0.34, -0.16]);
  // someone has been waiting for a while: a suitcase, and a thermos
  b.add(gloss, box(0.95, 0.68, 0.34, 0.1, 3), '#8a4f2a', [0.95, 0.36, 0.55], [0, 0.3, 0]);
  b.add(gloss, new THREE.TorusGeometry(0.15, 0.035, 8, 16, Math.PI), '#3a2418', [0.95, 0.7, 0.55], [0, 0.3, 0]);
  for (const x of [-0.28, 0.28]) b.add(matte, box(0.09, 0.7, 0.36, 0.02, 1), '#e2b36a', [0.95 + x * 0.955, 0.36, 0.55 - x * 0.3], [0, 0.3, 0]);
  b.add(gloss, turned([[0.13, 0.76], [0.13, 1.18], [0.09, 1.22], [0.09, 1.34], [0, 1.35]], 16), RED, [-0.95, 0, -0.15]);
  b.add(matte, rod([0, 3.5, 0.1], [0, 3.1, 0.1], 0.03, 5), '#3a3c48');
  lamp([0, 3.0, 0.1], '#ffe0a0', 0.36, 1.6, 0);
  // the sign
  b.add(gloss, cyl(0.07, 0.07, 2.9, 10), STEEL, [2.95, 1.0, 0.7]);
  b.add(gloss, box(1.25, 1.55, 0.16, 0.07, 2), YELLOW, [2.95, 3.1, 0.7]);
  const text = board(YELLOW, '#15151b', [[0.27, 'NATBUS'], [0.2, 'JORDEN'], [0.13, 'hver 28. dag']]);
  for (const e of [0, Math.PI]) b.add(signs.mat, signs.plate(1.12, 1.4, text, 100, 'bus'), '#ffffff', [2.95, 3.1, 0.7 + Math.cos(e) * 0.088], [0, e, 0]);
  done(ctx, at, s, 2.1, 3.7);
}

/** A satellite that came down for a rest. Somebody has put plasters on it. */
function satellite(ctx: Ctx, at: Spot): void {
  const s = stand(ctx, at);
  const { b, lamp } = s;
  const { foil } = moonKit(ctx);
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  const gold = ctx.mats.get('gold');
  const T = new THREE.Matrix4().compose(v(0, 1.15, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0.32, 0.3, -0.42)), v(1, 1, 1));
  b.base.copy(T);
  b.add(foil, box(1.7, 1.9, 1.6, 0.16, 3), '#ffb83a');
  b.add(gloss, turned([[0, 0], [0.5, 0.08], [0.95, 0.34], [0.9, 0.36], [0.45, 0.13], [0, 0.06]], 28), '#d3cfc6', [0, 1.15, 0], [0.25, 0, 0]);
  b.add(gold, rod([0, 1.15, 0], [0.05, 1.95, 0.12], 0.035, 6), GOLD);
  b.add(gold, ball(0.09, 10, 8), GOLD, [0.05, 1.98, 0.12]);
  // wings: one of them has got a kink
  const wing = (side: number, bend: number) => {
    for (let k = 0; k < 2; k++) {
      b.base.copy(T).multiply(new THREE.Matrix4().compose(v(side * (0.95 + (k ? 1.75 : 0)), k ? Math.sin(bend) * -0.25 : 0, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(0, 0, side * (k ? bend : 0.03))), v(1, 1, 1)));
      b.add(matte, box(1.62, 1.15, 0.09, 0.03, 1), '#dfe3ec', [side * 0.88, 0, 0]);
      for (let i = 0; i < 3; i++) for (let j = 0; j < 2; j++) for (const f of [1, -1]) b.add(gloss, new THREE.BoxGeometry(0.48, 0.5, 0.04), (i + j) % 2 ? '#1d3f9a' : '#16307c', [side * (0.36 + i * 0.52), (j - 0.5) * 0.54, f * 0.045]);
    }
  };
  wing(1, 0.1);
  wing(-1, -0.75);
  b.base.copy(T);
  for (const r of [0.7, -0.75]) b.add(matte, box(0.24, 0.92, 0.03, 0.012, 2), '#f2b98c', [0.25, -0.1, 0.815], [0, 0, r]);
  b.add(matte, box(0.26, 0.26, 0.036, 0.012, 1), '#ffdcbc', [0.25, -0.1, 0.818], [0, 0, 0.7]);
  const eye = b.base.clone();
  b.at();
  lamp(v(-0.55, 0.55, 0.86).applyMatrix4(eye).toArray() as V3, '#ff3a30', 0.4, 2.6, 2);
  for (let i = 0; i < 5; i++) b.add(moonKit(ctx).rock, rock(i % 3, 2), fade('#5c5a60', '#b3afa9', -0.1, 0.5), [Math.cos(i * 1.3 + 0.6) * 1.55, 0.1, Math.sin(i * 1.3 + 0.6) * 1.4], [i, i * 2, 0], 0.28 + (i % 3) * 0.1);
  done(ctx, at, s, 1.6, 2.6);
}

/** Tanks with what an expedition can't do without. */
function tank(ctx: Ctx, at: Spot, label: string, color: string): void {
  const s = stand(ctx, at);
  const { b, lamp } = s;
  const { signs } = moonKit(ctx);
  const gloss = ctx.mats.get('gloss');
  const gold = ctx.mats.get('gold');
  const matte = ctx.mats.get('matte');
  b.add(gloss, new THREE.SphereGeometry(1.45, 32, 22), (_x, y, _z, c) => c.set(Math.abs(y - 2.15) < 0.62 ? color : CREAM), [0, 2.15, 0]);
  for (const y of [-0.62, 0.62]) b.add(gold, ring(Math.sqrt(1.45 ** 2 - y * y), 0.06, 36, 6), GOLD, [0, 2.15 + y, 0], [Math.PI / 2, 0, 0]);
  for (let i = 0; i < 4; i++) {
    const a = Math.PI / 4 + (i * Math.PI) / 2;
    b.add(matte, rod([Math.cos(a) * 1.05, 1.5, Math.sin(a) * 1.05], [Math.cos(a) * 1.35, -0.5, Math.sin(a) * 1.35], 0.1, 8), '#3a3c48');
    b.add(gloss, cyl(0.34, 0.4, 0.14, 16), STEEL, [Math.cos(a) * 1.3, 0.04, Math.sin(a) * 1.3]);
  }
  b.add(gloss, cyl(0.42, 0.5, 0.3, 24), color, [0, 3.65, 0]);
  b.add(gold, new THREE.TorusGeometry(0.3, 0.05, 8, 24), GOLD, [0, 3.95, 0], [Math.PI / 2, 0, 0]);
  // the text goes round it (made for a cylinder, laid on the ball)
  const arc = 1.5;
  const text = signs.plate(2.2, 0.62, board(color, '#fffaf0', [[0.8, label]]), 100, `tank|${label}`);
  const bent = new THREE.PlaneGeometry(2.2, 0.62, 14, 4);
  const uv0 = text.attributes.uv;
  const p = bent.attributes.position as THREE.BufferAttribute;
  const uv = bent.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const a = (p.getX(i) / 2.2) * arc;
    const y = p.getY(i);
    const r = Math.sqrt(1.47 ** 2 - y * y);
    p.setXYZ(i, Math.sin(a) * r, y, Math.cos(a) * r);
    const [k, l] = [uv.getX(i), uv.getY(i)];
    uv.setXY(i, uv0.getX(0) + (uv0.getX(1) - uv0.getX(0)) * k, uv0.getY(2) + (uv0.getY(0) - uv0.getY(2)) * l);
  }
  bent.computeVertexNormals();
  b.add(signs.mat, bent, '#ffffff', [0, 2.15, 0]);
  // a tap, and a mug under it
  b.add(gold, rod([0, 0.95, 0.75], [0, 0.95, 1.3], 0.07, 10), GOLD);
  b.add(gold, rod([0, 1.0, 1.28], [0, 0.72, 1.28], 0.06, 10), GOLD);
  b.add(gloss, box(0.36, 0.06, 0.09, 0.03, 1), RED, [0, 1.12, 1.2]);
  b.add(matte, box(0.7, 0.42, 0.5, 0.05, 1), '#8d6b4b', [0, 0.2, 1.35]);
  b.add(gloss, turned([[0.1, 0.42], [0.13, 0.44], [0.14, 0.64], [0.11, 0.64], [0.1, 0.6], [0, 0.6]], 16), '#fffaf0', [0, 0, 1.34]);
  b.add(gloss, new THREE.TorusGeometry(0.07, 0.022, 6, 12), '#fffaf0', [0.16, 0.54, 1.34]);
  lamp([0, 4.1, 0], '#ffcf7a', 0.3, 1.6, 1);
  done(ctx, at, s, 1.7, 4);
}

/** New Year's rockets, ready to go. On the Moon everything is outdoors. */
function fireworks(ctx: Ctx, at: Spot): void {
  const s = stand(ctx, at);
  const { b, lamp } = s;
  const { signs } = moonKit(ctx);
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  const gold = ctx.mats.get('gold');
  b.add(ctx.mats.get('wood', 0.7), box(2.9, 0.95, 1.1, 0.06, 2), '#b98046', [0, 0.42, 0]);
  b.add(matte, box(2.66, 0.1, 0.86, 0.02, 1), '#3a2a1c', [0, 0.88, 0]);
  const cols: [string, string][] = [[RED, CREAM], ['#3a6be0', YELLOW], ['#8b4bd8', CREAM], [TEAL, YELLOW], ['#ff7ab0', CREAM]];
  cols.forEach(([a, c], i) => {
    const h = 1.5 + ((i * 7) % 5) * 0.24;
    b.at([(i - 2) * 0.55, 0.8, (i % 2) * 0.24 - 0.12], [((i * 3) % 4) * 0.05 - 0.06, i, (i - 2) * -0.07]);
    b.add(matte, rod([0.2, -0.2, 0], [0.2, h, 0], 0.03, 5), '#e0b070');
    for (let k = 0; k < 5; k++) b.add(gloss, cyl(0.19, 0.19, 0.19, 18), k % 2 ? c : a, [0, h + (k - 2) * 0.19, 0]);
    b.add(gloss, cone(0.27, 0.46, 20), a, [0, h + 0.7, 0]);
    b.add(gold, ring(0.19, 0.03, 20, 6), GOLD, [0, h - 0.46, 0], [Math.PI / 2, 0, 0]);
    b.add(matte, rod([0, h - 0.5, 0], [-0.08, h - 0.8, 0.06], 0.02, 4), '#2b2d38');
  });
  b.at();
  b.add(signs.mat, signs.plate(2.3, 0.62, board(YELLOW, '#15151b', [[0.5, 'KUN UDENDØRS']], { edge: RED }), 96, 'udendoers'), '#ffffff', [0, 0.46, 0.565]);
  lamp([1.9, 0.3, 0.8], '#ffb45a', 0.24, 1.8, 1);
  b.add(matte, cyl(0.1, 0.1, 0.24, 12), CREAM, [1.9, 0.1, 0.8]);
  done(ctx, at, s, 1.7, 2.6);
}

/** A telescope for looking home through (it does point at the Earth). It takes coins. */
function telescope(ctx: Ctx, spot: Spot, home: THREE.Vector3): void {
  const at = { ...spot, rot: Math.atan2(home.x, home.z) };
  const s = stand(ctx, at);
  const { b } = s;
  const { signs } = moonKit(ctx);
  const gloss = ctx.mats.get('gloss');
  const gold = ctx.mats.get('gold');
  const matte = ctx.mats.get('matte');
  b.add(matte, turned([[0.75, -0.5], [0.75, 0.16], [0.62, 0.24], [0.2, 0.28], [0.16, 1.5], [0.26, 1.6], [0, 1.66]], 28), '#3f5f8f');
  b.base.compose(v(0, 1.95, 0), new THREE.Quaternion().setFromEuler(new THREE.Euler(-Math.asin(home.y), 0, 0)), v(1, 1, 1));
  b.add(gloss, new THREE.CylinderGeometry(0.3, 0.24, 1.8, 24).rotateX(Math.PI / 2), CREAM, [0, 0, 0.35]);
  b.add(gloss, new THREE.CylinderGeometry(0.4, 0.33, 0.4, 24).rotateX(Math.PI / 2), ORANGE, [0, 0, 1.35]);
  b.add(gloss, new THREE.CylinderGeometry(0.13, 0.17, 0.5, 18).rotateX(Math.PI / 2), '#3a3c48', [0, 0, -0.75]);
  for (const z of [-0.45, 0.6, 1.14]) b.add(gold, new THREE.TorusGeometry(0.31, 0.04, 8, 24), GOLD, [0, 0, z]);
  b.add(ctx.mats.get('glow'), new THREE.CircleGeometry(0.33, 22), (_x, _y, _z, c) => c.set('#7fd8ff').multiplyScalar(0.55), [0, 0, 1.556]);
  b.at();
  b.add(gloss, box(0.5, 0.62, 0.34, 0.08, 2), RED, [0, 1.05, -0.2]);
  b.add(signs.mat, signs.plate(0.4, 0.4, board(RED, '#ffffff', [[0.4, '1 KR.'], [0.22, 'pr. planet']]), 140, 'kroner'), '#ffffff', [0, 1.08, -0.376], [0, Math.PI, 0]);
  // a step for those who can't reach
  b.add(ctx.mats.get('wood', 0.7), box(0.95, 0.32, 0.6, 0.05, 1), '#b98046', [0, 0.14, -1.35]);
  done(ctx, at, s, 0.8, 2.6);
}

/** Power: some panels in the sun, and the box everything is plugged into. */
function power(ctx: Ctx, at: Spot): void {
  const s = stand(ctx, at);
  const { b, g, lamp } = s;
  const { signs } = moonKit(ctx);
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  for (const [i, x] of [-3.9, 0, 3.9].entries()) {
    const p = g.localToWorld(v(x, 0, 0));
    solar(b, ctx, [x, ctx.heightAt(p.x, p.z) - g.position.y, i % 2 ? -0.3 : 0], 0);
    b.add(matte, taper([[x, 0.25, -0.2], [x * 0.7, 0.08, 1.0], [x * 0.3 + 0.5, 0.06, 1.7], [0.9, 0.3, 2.2]], [0.05, 0.05], 6, 18), '#20222b');
  }
  b.add(gloss, box(1.3, 1.5, 0.8, 0.12, 3), YELLOW, [1.0, 0.72, 2.4], [0, 0.15, 0]);
  b.at([1.0, 0, 2.4], [0, 0.15, 0]);
  b.add(signs.mat, signs.plate(1.0, 0.72, board(YELLOW, '#15151b', [[0.42, 'STRØM'], [0.2, 'til lyskæden']]), 100, 'stroem'), '#ffffff', [0, 0.9, 0.412]);
  for (const [i, x] of [-0.35, 0, 0.35].entries()) b.add(gloss, ball(0.07, 8, 6), ['#ff5a4a', '#ffd23f', '#7bd66a'][i], [x, 0.36, 0.41]);
  b.at();
  lamp([1.0, 1.75, 2.4], '#7bff9a', 0.26, 1.6, 2);
  for (const x of [-3.9, 3.9]) {
    const p = g.localToWorld(v(x, 0, 0));
    ctx.solid(p.x, p.z, 1.5 * g.scale.x, 3);
  }
  done(ctx, at, s, 1.7, 3);
}

// ───────────────────────────── stones of a size ─────────────────────────────

/** A bow of rock one can walk (or drive) under. Nobody knows who made it. */
function arch(ctx: Ctx, at: Spot): void {
  const s = stand(ctx, at);
  const { b, g } = s;
  const W = 4.6;
  const H = 5.6;
  const rings = 40;
  const sides = 14;
  const pos: number[] = [];
  const foot = [-1, 1].map((e) => {
    const p = g.localToWorld(v(e * W, 0, 0));
    ctx.solid(p.x, p.z, 1.9 * g.scale.x, H);
    return ctx.heightAt(p.x, p.z) - g.position.y;
  });
  const point = (i: number, j: number): V3 => {
    const t = i / rings;
    const a = Math.PI * t;
    const c = v(-Math.cos(a) * W, lerp(foot[0], foot[1], t) + Math.sin(a) ** 0.8 * H - 0.6, Math.sin(a * 2 + 0.4) * 0.5);
    const w = (j / sides) * Math.PI * 2;
    // thick feet, a thin back, and edges as on all other stones here
    const r = (0.85 + 1.15 * (1 - Math.sin(a)) ** 1.6) * (1 + 0.26 * (noise2(t * 9 + 3, Math.cos(w) * 1.6 + 5) - 0.5) + 0.2 * (noise2(t * 23, Math.sin(w) * 2.4 + 9) - 0.5));
    const n = v(-Math.cos(a), Math.sin(a), 0);
    return [c.x + n.x * Math.cos(w) * r, c.y + n.y * Math.cos(w) * r, c.z + Math.sin(w) * r * 1.15];
  };
  for (let i = 0; i < rings; i++) for (let j = 0; j < sides; j++) pos.push(...point(i, j), ...point(i, j + 1), ...point(i + 1, j), ...point(i, j + 1), ...point(i + 1, j + 1), ...point(i + 1, j));
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.computeVertexNormals();
  b.add(moonKit(ctx).rock, geo, fade('#59575d', '#a9a59f', 0, H * 1.1));
  s.settle();
}
const { lerp } = THREE.MathUtils;

/** One that has just landed: the crust is black, and in the cracks one can see how hot it still is. */
function meteor(ctx: Ctx, at: Spot): void {
  const s = stand(ctx, at);
  const { b, lamp } = s;
  const { ember } = moonKit(ctx);
  b.add(ember, rock(2, 4), fade('#120e10', '#332a2b', 0, 2.2), [0, 0.75, 0], [0.4, 0.3, 0.2], 1.45);
  for (let i = 0; i < 9; i++) {
    const a = i * 0.7;
    b.add(ember, rock(i % 3, 1), '#1d1819', [Math.cos(a) * (1.9 + (i % 3) * 0.35), 0.08, Math.sin(a) * (1.9 + (i % 2) * 0.4)], [i, i, i], 0.16 + (i % 4) * 0.06);
  }
  lamp([0, 1.2, 0], '#ff6a1f', 2.0, 0.55, 3);
  done(ctx, at, s, 1.7, 2.4);
}

// ───────────────────────────── the whole land ─────────────────────────────

/** Everything between the landmarks. `home` = where the Earth is. */
export function dressLand(ctx: Ctx, home: THREE.Vector3): void {
  const { rng, extent: E } = ctx;
  const ground = (ctx.root.getObjectByName('ground') as THREE.Mesh).material as THREE.Material;
  const near = (x: number, z: number) => Math.abs(x) < E * 0.97 && Math.abs(z) < E * 0.97;
  /** Is the ground level enough to put something on? */
  const level = (x: number, z: number, r: number, slope: number) => {
    let [lo, hi] = [Infinity, -Infinity];
    for (let i = 0; i < 7; i++) {
      const y = i < 6 ? ctx.heightAt(x + Math.cos(i * 1.047) * r, z + Math.sin(i * 1.047) * r) : ctx.heightAt(x, z);
      lo = Math.min(lo, y);
      hi = Math.max(hi, y);
    }
    return hi - lo < r * slope;
  };
  /** Room for one thing; it turns its front towards the middle of the land (more or less). Things could be hidden behind it. */
  const put = (r: number, make: (at: Spot) => void, scale = 1) => {
    for (const slope of [0.3, 0.55, 9]) {
      const p = ctx.place(1, r * scale, { gap: 2.2, zone: (x, z) => near(x, z) && level(x, z, r * scale * 0.7, slope), solid: false, spot: true })[0];
      if (!p) continue;
      make({ x: p.x, z: p.z, rot: Math.atan2(-p.x, -p.z) + rng.range(-0.6, 0.6), scale });
      return;
    }
  };

  // ── what needs most room first ──
  const things: [number, (at: Spot) => void, number?][] = [
    [6.5, (at) => arch(ctx, at), 1.15],
    [5, (at) => cheeseMine(ctx, at, ground)],
    [6, (at) => power(ctx, at)],
    [3.4, (at) => tent(ctx, at, [ORANGE, CREAM]), 1.15],
    [3.6, (at) => busStop(ctx, at), 1.1],
    [3.4, (at) => garden(ctx, at), 1.05],
    [3.4, (at) => golf(ctx, at), 1.1],
    [3.4, (at) => satellite(ctx, at), 1.15],
    [2.6, (at) => boxes(ctx, at, 0), 1.1],
    [2.4, (at) => tank(ctx, at, 'KAKAO', '#8a4b2c'), 1.1],
    [2.4, (at) => fireworks(ctx, at), 1.1],
    [2.6, (at) => holiday(ctx, at), 1.1],
    [2.2, (at) => meteor(ctx, at), 1.1],
    [1.6, (at) => snowman(ctx, at, { hat: 'party', scarf: [TEAL, '#fff6ea'] }), 1.15],
    [2.4, (at) => signpost(ctx, at, [{ text: ['DANMARK', '384.400 km'], bg: '#d4152c', ink: '#ffffff', tip: 0.3 }, { text: ['MORMOR', '384.401 km'], bg: CREAM, ink: '#22222a', left: true }, { text: ['KIOSK', 'lukket i dag'], bg: '#ffc53a', ink: '#3a2a1a', rot: 0.5 }]), 1.05],
    [1.4, (at) => telescope(ctx, at, home), 1.15],
    [2, (at) => partyTable(ctx, at), 1.05],
    // (from here on it depends on how big the land is)
    [3.4, (at) => tent(ctx, at, [TEAL, CREAM]), 1.15],
    [2.6, (at) => boxes(ctx, at, 2), 1.1],
    [3, (at) => rover(ctx, { kind: 'rover', ...at, r: 3 }), 1.05],
    [1.6, (at) => snowman(ctx, at, { hat: 'top', scarf: [ORANGE, '#5b3fb0'] }), 1.3],
    [2.4, (at) => tank(ctx, at, 'SODAVAND', '#e0465a'), 1.1],
    [6.5, (at) => arch(ctx, at), 1.5],
    [2.2, (at) => meteor(ctx, at), 1.4],
    [3.4, (at) => satellite(ctx, at), 0.95],
    [1.6, (at) => snowman(ctx, at, { hat: 'none', scarf: ['#e0508f', CREAM] }), 0.95],
    [2.6, (at) => boxes(ctx, at, 4), 1.1],
    [4, (at) => washing(ctx, at, 6.4), 1.1],
    [3.4, (at) => tent(ctx, at, ['#8b5cd6', CREAM]), 1.15],
    [2.4, (at) => tank(ctx, at, 'ILT', TEAL), 1.1],
  ];
  const n = Math.round(THREE.MathUtils.clamp((E / 60) ** 0.9, 1, 2) * 17);
  for (const [r, make, scale] of things.slice(0, n)) put(r, make, scale);

  // ── stones: giants, some to hide behind, and small ones everywhere ──
  const k = (E / 60) ** 1.4;
  stones(ctx, ctx.place(Math.round(7 * k), 1, { scale: [3.2, 6], gap: 3, tilt: 0.3, lift: -0.9, spot: true, zone: (x, z) => Math.hypot(x, z) > E * 0.3 }), { first: 3, kinds: 2 });
  stones(ctx, ctx.place(Math.round(30 * k), 1, { scale: [1.1, 2.4], gap: 1.6, tilt: 0.4, lift: -0.25, spot: true }), { detail: 3 });
  stones(ctx, ctx.place(Math.round(46 * k), 0.7, { scale: [0.5, 1.1], gap: 0.8, tilt: 0.5, lift: -0.1, solid: false }), { first: 1, kinds: 2, detail: 2 });
  stones(ctx, ctx.place(Math.round(260 * k * ctx.density), 0.3, { scale: [0.2, 0.75], gap: 0.1, tilt: 0.6, lift: -0.04, solid: false, zone: near }), { kinds: 2, detail: 1, cast: false });

  // ── fields of crystals: each part of the land has its own colour ──
  const field = (x: number, z: number) => noise2(x * 0.034 + 40, z * 0.034 - 7);
  crystals(ctx, ctx.place(Math.round(20 * k), 1.1, { scale: [0.8, 2.4], gap: 0.6, zone: (x, z) => field(x, z) > 0.62, spot: true, tilt: 0.1, lift: -0.05 }), 'teal');
  crystals(ctx, ctx.place(Math.round(16 * k), 1.1, { scale: [0.7, 2], gap: 0.6, zone: (x, z) => field(x, z) < 0.36, spot: true, tilt: 0.1, lift: -0.05 }), 'pink');
}

/** What stands outside the base: a road with lamps up to the door, and what one needs when one lives far away. (The base's own space: z is out from the door.) */
export function yard(ctx: Ctx, h: Hero): void {
  const g = heroGroup(ctx, h);
  const s = stand(ctx, { x: h.x, z: h.z, rot: h.rot, scale: h.scale });
  const { b } = s;
  const { fairy } = moonKit(ctx);
  const k = h.scale ?? 1;
  const gloss = ctx.mats.get('gloss');
  const matte = ctx.mats.get('matte');
  const lie = (x: number, z: number) => {
    const p = g.localToWorld(v(x, 0, z));
    return (ctx.heightAt(p.x, p.z) - g.position.y) / k;
  };
  const place = (x: number, z: number, turn = 0): Spot => {
    const p = g.localToWorld(v(x, 0, z));
    return { x: p.x, z: p.z, rot: (h.rot ?? 0) + turn, scale: k };
  };
  // lamps along the way from the airlock (at x −16) out to the edge of the yard
  const line: [number, number][] = [[-19.6, 15.6], [-18.4, 20.4], [-14.2, 24.8]];
  const other: [number, number][] = [[-12.4, 15.6], [-11.4, 18.8], [-7.6, 22.4]];
  for (const row of [line, other]) {
    row.forEach(([x, z], i) => {
      const y = lie(x, z);
      b.add(gloss, cyl(0.12, 0.09, 3.6, 10), STEEL, [x, y + 1.6, z]);
      b.add(gloss, turned([[0.34, 0], [0.3, 0.1], [0.12, 0.2], [0, 0.22]], 16), ORANGE, [x, y + 3.62, z]);
      b.add(ctx.mats.get('glow'), ball(0.24, 14, 10), (_x, _y, _z, c) => c.set('#ffcf86').multiplyScalar(1.3), [x, y + 3.45, z]);
      fairy.add(g.localToWorld(v(x, y + 3.42, z)), '#ffb45a', 0.55 * k, 0.6, 0);
      if (i) lampWire(b, matte, fairy, g, v(row[i - 1][0], lie(...row[i - 1]) + 3.3, row[i - 1][1]), v(x, y + 3.3, z), 0.6, 7, { size: 0.24 });
    });
  }
  // small flags for whoever comes home
  for (let i = 0; i < 9; i++)
    for (const e of [-1, 1]) {
      const t = i / 8;
      const [x, z] = [lerp(-16, -10.6, t * t) + e * 1.9, 16.4 + t * 8.4];
      const y = lie(x, z);
      b.add(matte, rod([x, y - 0.3, z], [x, y + 1.25, z], 0.022, 5), '#e8d5b0');
      b.at([x, y + 1.02, z], [0, 0.3 * e + i, 0]);
      b.add(matte, new THREE.BoxGeometry(0.62, 0.42, 0.02), '#d4152c', [0.32, 0, 0]);
      b.add(matte, new THREE.BoxGeometry(0.1, 0.424, 0.03), '#ffffff', [0.24, 0, 0]);
      b.add(matte, new THREE.BoxGeometry(0.624, 0.1, 0.034), '#ffffff', [0.32, 0, 0]);
      b.at();
    }
  s.settle();
  g.removeFromParent();
  letterBox(ctx, place(-20.8, 17.4, 0.5));
  boxes(ctx, place(-3.4, 16.2, 0.4), 1);
  snowman(ctx, place(1.2, 13.6, 0.1), { hat: 'top', scarf: ['#3a50b8', '#ffd23f'] });
  ctx.spot(place(1.2, 13.6).x, 0, place(1.2, 13.6).z);
  rover(ctx, { kind: 'rover', r: 3, ...place(8.6, 18.6, -2.5) });
  ctx.spot(place(8.6, 18.6).x, 0, place(8.6, 18.6).z);
  partyTable(ctx, place(-9.6, 12.2, 0.2));
  const w = (x: number, z: number): [number, number] => {
    const p = place(x, z);
    return [p.x, p.z];
  };
  bootPrints(ctx, [
    { path: [w(-16, 16.5), w(-15.4, 19.5), w(-13, 22.6), w(-10, 25.6)] },
    { path: [w(-15.6, 17), w(-12.6, 15), w(-10.2, 13.8)] },
    { path: [w(-14.6, 18), w(-8, 17.4), w(-2, 18.4), w(5.6, 17.6)] },
    { path: [w(1.4, 15.4), w(3, 19), w(1, 24)], step: 1.8, hop: true },
  ]);
  wheelTracks(ctx, [[w(9.5, 19.3), w(13, 22.5), w(19, 24.5), w(26, 24)], [w(6, 26.5), w(8.6, 23), w(9, 20)]]);
}
