import * as THREE from 'three';
import { CREAM, GOLD, PINK, blob, lookAt, paints, pop, smooth, stage } from './common.ts';
import type { Effect } from './types.ts';
import { ease, rand } from '../engine/util.ts';
import { ball, Bag, cone, cyl, plate, ring, taper, turned } from '../figures/shapes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The robot butler and the tiger rug. He comes in from the right with his
//  tray, and every single time he forgets that the tiger has a head. (Every
//  Dane has seen that happen on television on New Year's Eve.) He never spills.
// ─────────────────────────────────────────────────────────────────────────────

/** Where the tiger's head lies: below the board, to the right, in front of Kurt. The rug goes to the left from there. */
const HEAD_X = 11.8;
const LANE_Z = 5;
/** He stops here and shows the players what he's got … */
const LEFT = 7.9;
/** … and turns round when he's out of the picture. */
const RIGHT = 15.6;
const SPEED = 2.7;
const TRIP = 1.75;
const SIZE = 0.86;

const TAU = Math.PI * 2;

/** The rug: a plush tiger that lies flat – except for the head. (It's built with the head towards −x.) */
function rug(bag: Bag, head: Bag): void {
  const orange = new THREE.Color('#ff9a2e');
  const dark = new THREE.Color('#3a2433');
  const cream = new THREE.Color(CREAM);
  const fur = (x: number, _y: number, z: number, out: THREE.Color) => {
    // stripes from the back towards the sides, a pale edge
    const w = Math.abs(z) / 1.45;
    const s = Math.sin(x * 5.2 + Math.sin(z * 2.6 + x) * 0.7);
    out.copy(orange);
    if (s > 0.42 + w * 0.3 && Math.abs(z) > 0.1) out.copy(dark);
    if (w > 0.98 || x > 4.9) out.copy(cream);
  };
  const hide = plate((s) => {
    s.moveTo(0.4, 0.42);
    s.bezierCurveTo(0.7, 0.7, 0.6, 1.5, 0.35, 1.95);
    s.bezierCurveTo(0.6, 2.25, 1.25, 2.1, 1.35, 1.6);
    s.bezierCurveTo(1.5, 1.15, 2.6, 1.1, 2.9, 1.35);
    s.bezierCurveTo(3.1, 1.7, 3.3, 2.05, 3.85, 1.95);
    s.bezierCurveTo(4.2, 1.7, 3.95, 0.85, 4.1, 0.3);
    s.lineTo(5.3, 0.16);
    s.lineTo(5.3, -0.16);
    s.lineTo(4.1, -0.3);
    s.bezierCurveTo(3.95, -0.85, 4.2, -1.7, 3.85, -1.95);
    s.bezierCurveTo(3.3, -2.05, 3.1, -1.7, 2.9, -1.35);
    s.bezierCurveTo(2.6, -1.1, 1.5, -1.15, 1.35, -1.6);
    s.bezierCurveTo(1.25, -2.1, 0.6, -2.25, 0.35, -1.95);
    s.bezierCurveTo(0.6, -1.5, 0.7, -0.7, 0.4, -0.42);
  }, 0.1, 0.05);
  // (enough points for the stripes: cut into slices along the back)
  bag.add(finer(hide), fur, [0, 0.1, 0], [-Math.PI / 2, 0, 0], [1, 1, 1]);

  const face = (x: number, y: number, z: number, out: THREE.Color) => {
    out.copy(orange);
    const a = Math.atan2(z, y - 0.55);
    if (Math.sin(a * 9) > 0.45 && x > -0.25 && y > 0.35) out.copy(dark);
    if (Math.abs(z) < 0.08 && x > -0.3 && y > 0.8) out.copy(dark);
  };
  head.add(ball(0.62, 34, 26), face, [0, 0.52, 0], [0, 0, 0], [0.92, 0.86, 1.06]);
  for (const s of [-1, 1]) {
    head.add(ball(0.22, 16, 12), orange, [0.06, 1.0, s * 0.42], [0, 0, 0], [0.55, 1, 1]);
    head.add(ball(0.13, 14, 10), '#ffc7c9', [-0.05, 1.0, s * 0.42], [0, 0, 0], [0.45, 1, 1]);
    // cheeks with whiskers
    head.add(ball(0.27, 20, 14), CREAM, [-0.5, 0.36, s * 0.17], [0, 0, 0], [0.85, 0.78, 1]);
    for (let i = 0; i < 3; i++) head.add(taper([[-0.6, 0.38 + i * 0.05, s * 0.3], [-0.68, 0.42 + i * 0.1, s * 0.65], [-0.62, 0.4 + i * 0.15, s * 0.95]], [0.014, 0.008], 4, 5), '#ffffff');
  }
  head.add(ball(0.11, 14, 10), '#ff7f96', [-0.72, 0.52, 0], [0, 0, 0], [0.8, 0.75, 1.25], 'skin');
}

/** Long triangles are cut up, so the paint has points to sit on. */
function finer(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const src = g.index ? g.toNonIndexed() : g;
  const p = src.attributes.position as THREE.BufferAttribute;
  const out: number[] = [];
  const cut = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, deep: number) => {
    const [ab, bc, ca] = [a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)];
    const most = Math.max(ab, bc, ca);
    if (deep > 9 || most < 0.26) {
      for (const v of [a, b, c]) out.push(v.x, v.y, v.z);
      return;
    }
    if (most === ab) { const m = a.clone().lerp(b, 0.5); cut(a, m, c, deep + 1); cut(m, b, c, deep + 1); }
    else if (most === bc) { const m = b.clone().lerp(c, 0.5); cut(a, b, m, deep + 1); cut(a, m, c, deep + 1); }
    else { const m = c.clone().lerp(a, 0.5); cut(a, b, m, deep + 1); cut(m, b, c, deep + 1); }
  };
  const v = (i: number) => new THREE.Vector3().fromBufferAttribute(p, i);
  for (let i = 0; i < p.count; i += 3) cut(v(i), v(i + 1), v(i + 2), 0);
  const f = new THREE.BufferGeometry();
  f.setAttribute('position', new THREE.Float32BufferAttribute(out, 3));
  f.computeVertexNormals();
  return f;
}

export function butler(): Effect {
  const g = new THREE.Group();
  const carpet = new THREE.Group();
  const tiger = new THREE.Group();
  const eyes = new THREE.Group();
  const man = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  const tray = new THREE.Group();
  const armR = new THREE.Group();
  const armL = new THREE.Group();
  const legs: THREE.Group[] = [];
  const shadow = blob(0.95, 0.5);
  const HIP = 1.12;
  let x = 0;
  let dir = -1;
  /** Which way he faces: −1 left, 1 right, 0 towards the players. */
  let turn = -1;
  /** Seconds left of standing still. */
  let wait = 0;
  /** Seconds since he tripped (−1: he's walking). */
  let fall = -1;
  /** He has got past the tiger on this trip. */
  let past = false;
  let step = 0;
  let live = false;
  /** The tiger enjoys it. */
  let grin = 0;
  return {
    id: 'butler',
    look: lookAt(new THREE.Vector3(10.9, 1.35, LANE_Z), [8.6, 2.7, LANE_Z + 7.2]),
    build(c) {
      const of = paints(c.env());
      // ── the rug
      const flat = new Bag();
      const skull = new Bag();
      rug(flat, skull);
      carpet.add(...flat.build(of));
      tiger.add(...skull.build(of));
      const e = new Bag();
      for (const s of [-1, 1]) {
        e.add(ball(0.15, 16, 12), '#fff6c9', [-0.42, 0.72, s * 0.26], [0, 0, 0], [0.6, 1, 0.9], 'skin');
        e.add(ball(0.08, 12, 10), '#1a1420', [-0.5, 0.72, s * 0.25], [0, 0, 0], [0.5, 1, 0.8], 'skin');
      }
      eyes.add(...e.build(of));
      const m = new Bag();
      m.add(taper([[-0.62, 0.3, -0.34], [-0.76, 0.16, -0.14], [-0.74, 0.2, 0], [-0.76, 0.16, 0.14], [-0.62, 0.3, 0.34]], [0.02, 0.032, 0.03, 0.032, 0.02], 6, 18), '#3a2433');
      for (const s of [-1, 1]) m.add(cone(0.045, 0.13, 8), '#ffffff', [-0.7, 0.1, s * 0.13], [Math.PI, 0, 0], 1, 'skin');
      tiger.add(eyes, ...m.build(of));
      carpet.add(tiger);
      carpet.position.set(HEAD_X, 0.02, LANE_Z);
      carpet.rotation.y = Math.PI;

      // ── the butler (built facing +x)
      const coat = '#262c52';
      const t = new Bag();
      t.add(turned([[0, 0], [0.4, 0.02], [0.45, 0.2], [0.43, 0.5], [0.52, 0.86], [0.46, 1.08], [0.2, 1.2], [0, 1.21]], 30), coat, [0, 0, 0], [0, 0, 0], [0.86, 1, 1]);
      t.add(ball(0.4, 22, 16), CREAM, [0.17, 0.68, 0], [0, 0, 0], [0.75, 1.15, 0.72], 'skin');
      for (let i = 0; i < 3; i++) t.add(ball(0.045, 10, 8), GOLD, [0.47 - i * i * 0.012, 0.8 - i * 0.2, 0], [0, 0, 0], 1, 'metal');
      for (const s of [-1, 1]) {
        // the tails of the coat, and the bow tie
        t.add(taper([[-0.3, 0.42, s * 0.2], [-0.46, 0.05, s * 0.2], [-0.5, -0.5, s * 0.17]], [0.2, 0.17, 0.05], 8, 8), coat, [0, 0, 0], [0, 0, 0], [1, 1, 1]);
        t.add(cone(0.13, 0.26, 12), PINK, [0.43, 1.12, s * 0.13], [s * Math.PI / 2, 0, 0], [1, 1, 0.75], 'skin');
      }
      t.add(ball(0.075, 10, 8), PINK, [0.45, 1.12, 0], [0, 0, 0], 1, 'skin');
      t.add(cyl(0.1, 0.1, 0.2, 12), '#8b94b8', [0, 1.26, 0], [0, 0, 0], 1, 'metal');
      body.add(...t.build(of));
      // the head: a kettle with good manners
      const h = new Bag();
      h.add(ball(0.42, 30, 22), '#eef1fb', [0, 0.36, 0], [0, 0, 0], [0.95, 0.94, 0.98], 'skin');
      h.add(ball(0.36, 26, 18), '#141830', [0.13, 0.38, 0], [0, 0, 0], [0.86, 0.72, 0.86], 'skin');
      for (const s of [-1, 1]) {
        h.add(ball(0.085, 14, 10), '#7df3ff', [0.405, 0.47, s * 0.15], [0, 0, 0], [0.45, 1.15, 1], 'glow');
        h.add(taper([[0.45, 0.27, s * 0.02], [0.46, 0.23, s * 0.16], [0.4, 0.25, s * 0.28], [0.38, 0.34, s * 0.31]], [0.055, 0.06, 0.035, 0.015], 8, 12), '#20222e');
        h.add(cyl(0.13, 0.13, 0.08, 16), '#8b94b8', [0, 0.4, s * 0.42], [Math.PI / 2, 0, 0], 1, 'metal');
      }
      h.add(ring(0.13, 0.018, 22, 6), GOLD, [0.44, 0.47, 0.15], [0, Math.PI / 2, 0], 1, 'metal');
      h.add(cyl(0.02, 0.02, 0.24, 6), '#8b94b8', [0, 0.84, 0], [0, 0, 0], 1, 'metal');
      h.add(ball(0.065, 12, 8), GOLD, [0, 0.98, 0], [0, 0, 0], 1, 'glow');
      head.add(...h.build(of));
      head.position.y = 1.28;
      body.add(head);
      // arms with white gloves
      for (const [arm, s] of [[armR, 1], [armL, -1]] as const) {
        const a = new Bag();
        a.add(taper([[0, 0, 0], [0.04, -0.34, s * 0.06], [0.16, -0.66, s * 0.04]], [0.13, 0.115, 0.1], 10, 10), coat);
        a.add(ball(0.12, 14, 10), '#ffffff', [0.2, -0.75, s * 0.04]);
        arm.add(...a.build(of));
        arm.position.set(0, 1.0, s * 0.5);
        body.add(arm);
      }
      for (const s of [-1, 1]) {
        const l = new THREE.Group();
        const a = new Bag();
        a.add(taper([[0, 0.05, 0], [0.02, -0.5, 0], [0, -0.98, 0]], [0.17, 0.14, 0.12], 10, 8), '#1b2040');
        a.add(ball(0.17, 16, 10), '#0f1122', [0.09, -1.03, 0], [0, 0, 0], [1.55, 0.6, 0.85], 'skin');
        l.add(...a.build(of));
        l.position.set(0, HIP, s * 0.2);
        legs.push(l);
        man.add(l);
      }
      body.position.y = HIP;
      man.add(body);
      // the tray: two glasses and the piece of cake that is missing
      const tb = new Bag();
      tb.add(turned([[0, 0], [0.55, 0], [0.62, 0.06], [0.6, 0.075], [0.53, 0.025], [0, 0.02]], 32), GOLD, [0, 0, 0], [0, 0, 0], 1, 'metal');
      for (const [px, pz, cc] of [[0.2, 0.2, '#ff7aa8'], [0.22, -0.2, '#ffc23d']] as const) {
        tb.add(turned([[0, 0.02], [0.12, 0.03], [0.02, 0.06], [0.02, 0.26]], 14), '#cfe4ff', [px, 0, pz], [0, 0, 0], 1, 'skin');
        tb.add(turned([[0, 0.24], [0.13, 0.31], [0.2, 0.44], [0, 0.44]], 18), cc, [px, 0, pz], [0, 0, 0], 1, 'skin');
      }
      tb.add(ring(0.24, 0.11, 18, 10), '#e6a656', [-0.2, 0.13, 0], [Math.PI / 2, 0, 0]);
      tb.add(ring(0.24, 0.025, 24, 6), '#fffaf0', [-0.2, 0.235, 0], [Math.PI / 2, 0, 0]);
      tray.add(...tb.build(of));
      man.add(tray);
      g.add(carpet, shadow, man);
      return g;
    },
    update(dt, a, c) {
      const t = c.time;
      if (a <= 0) {
        live = false;
        return;
      }
      if (!live) {
        // he's on his way to the tiger already (or standing with his tray, if it's been going on for a while)
        live = true;
        const late = a >= 1;
        [dir, turn, fall, past, wait] = [late ? 1 : -1, late ? 0 : -1, -1, false, late ? rand(1, 3) : 0];
        x = late ? LEFT : HEAD_X + 3.1;
      }
      const roll = pop(stage(a, 0, 0.2));
      carpet.scale.setScalar(Math.max(0.001, roll * SIZE));
      man.visible = shadow.visible = a > 0.04;
      const grow = smooth(stage(a, 0.04, 0.12));

      // ── where he is
      let speed = 0;
      if (fall >= 0) {
        fall += dt;
        // caught by the head, three far too long steps, and then dignity
        speed = fall < 0.12 ? 0.3 : fall < 0.85 ? 4.3 - fall * 2.6 : fall < 1.3 ? 0.5 : 0;
        if (fall >= TRIP) fall = -1;
      } else if (wait > 0) wait -= dt;
      else {
        speed = SPEED;
        const toHead = (HEAD_X - x) * dir;
        if (!past && toHead < 0.62) {
          fall = 0;
          past = true;
          grin = 1;
        }
        if ((dir > 0 && x > RIGHT) || (dir < 0 && x < LEFT)) {
          wait = dir > 0 ? rand(2.5, 6) : 3.4;
          dir = -dir;
          past = false;
        }
      }
      x += dir * speed * dt;
      // (while he waits on the left he faces the players and holds out the tray)
      turn += ((wait > 0.5 && dir > 0 ? 0 : dir) - turn) * (1 - Math.exp(-dt * 6));
      grin = Math.max(0, grin - dt / 2.4);

      // ── how he looks doing it
      step += speed * dt * 2.5;
      const go = Math.min(1, speed / SPEED);
      let pitch = -0.05 - 0.02 * go;
      let hop = Math.abs(Math.sin(step)) * 0.07 * go;
      let wild = 0;
      let fly = 0;
      if (fall >= 0) {
        const k = fall / TRIP;
        const lean = k < 0.12 ? ease.outCubic(k / 0.12) : k < 0.5 ? 1 - 0.35 * Math.sin(((k - 0.12) / 0.38) * Math.PI * 2) : 1 - ease.outBack(Math.min(1, (k - 0.5) / 0.22));
        pitch = -0.05 - lean * 0.98;
        hop += Math.max(0, Math.sin(Math.min(1, k / 0.3) * Math.PI)) * 0.3;
        wild = k < 0.62 ? smooth(Math.min(1, k * 9)) : Math.max(0, 1 - (k - 0.62) / 0.12);
        fly = k > 0.05 && k < 0.66 ? Math.sin(((k - 0.05) / 0.61) * Math.PI) : 0;
      }
      // (over the rug it's a few centimetres higher)
      const onRug = THREE.MathUtils.smoothstep(x, HEAD_X - 4, HEAD_X - 3.6) * (1 - THREE.MathUtils.smoothstep(x, HEAD_X - 0.7, HEAD_X - 0.2));
      man.position.set(x, hop + onRug * 0.12, LANE_Z);
      man.rotation.y = -Math.PI * 0.5 * (1 - turn);
      man.scale.setScalar(Math.max(0.001, SIZE * grow));
      shadow.position.set(x, 0.06 + onRug * 0.13, LANE_Z);
      const swing = Math.sin(step) * (0.55 * go + 0.5 * wild);
      legs[0].rotation.z = swing;
      legs[1].rotation.z = -swing;
      body.rotation.z = pitch;
      body.rotation.y = Math.sin(step) * 0.05 * go;
      head.rotation.z = -pitch * 0.55 + (fall > 1.25 ? Math.sin((fall - 1.25) * 12) * 0.05 : 0);
      head.rotation.y = fall > 1.1 ? Math.sin((fall - 1.1) * 5) * 0.45 : Math.sin(t * 0.7) * 0.12;
      armR.rotation.z = 1.35 + wild * (0.7 + Math.sin(t * 13) * 0.35) + pitch * -0.6;
      armL.rotation.z = (0.35 + swing * 0.6) * (1 - wild) + wild * (2.5 + Math.sin(t * 13 + 2) * 0.5);
      armL.rotation.x = -0.12 - wild * 0.5;
      // the tray lies on his hand – and when it doesn't, it's on its way back there
      tray.position.set(0.86 + fly * 0.95, HIP + 0.98 + fly * 1.75, 0.5 * (1 - fly * 0.6));
      tray.rotation.set(Math.sin(fly * Math.PI) * 0.35, fly * TAU * 0.5, Math.sin(t * 2.1) * 0.02 + Math.sin(fly * 6) * 0.25);

      // ── the tiger: lies quite still, looks after him, and laughs
      const bump = fall >= 0 && fall < 0.5 ? Math.sin((fall / 0.5) * Math.PI) : 0;
      tiger.scale.set(1 + bump * 0.14, 1 - bump * 0.3, 1 + bump * 0.14);
      const laugh = Math.min(1, grin * 3);
      // (it has its face to the players: one mustn't miss this)
      tiger.rotation.set(Math.sin(t * 9) * 0.09 * laugh, -1.15 + Math.sin(t * 0.5) * 0.14, Math.sin(t * 0.8) * 0.025);
      const lids = Math.max(0.14, 1 - laugh * 0.8) * (Math.sin(t * 0.9) > 0.985 ? 0.14 : 1);
      eyes.scale.y = lids;
      eyes.position.y = 0.72 * (1 - lids);
    },
  };
}
