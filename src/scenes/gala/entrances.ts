import * as THREE from 'three';
import { Beam } from '../../engine/gfx/beam.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { snowMaterial } from '../../engine/gfx/materials.ts';
import { clamp, ease as E, lerp } from '../../engine/util.ts';
import type { Pose } from '../../figures/figure.ts';
import { ball, cyl, plate, ring, star as starShape, turned } from '../../figures/shapes.ts';
import { LIGHT } from '../../games/final/bulbs.ts';
import { canvasTex } from '../../games/kit.ts';
import { BENCH } from '../../games/final/stadium.ts';
import { lumpGeo } from '../../games/worlds/skov-snow.ts';
import { box, Build, type Mats, shot } from '../../games/worlds/kit.ts';
import type { Star } from './cast.ts';
import { CONFETTI, type Hall, SNOW, SPARKS } from './hall.ts';
import { disc, FLOOR, SPOT } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SEVEN WAYS OF COMING IN. Nobody walks up to fetch a prize here. They come up
//  through the floor (nearly), out of a cannon, down from a saucer, out of a
//  present, from under a cat's paw, inside a snowball, and out of a claw machine.
//
//  All of them end the same way: standing on the podium, a little surprised.
//  Everything is built beforehand and hidden, so nothing has to be made while
//  people are watching.
// ─────────────────────────────────────────────────────────────────────────────

export interface Entrance {
  readonly id: string;
  /** From nowhere to the middle of the podium. */
  play(s: Star): Promise<void>;
  /** Everything it brought is gone again (also if it was broken off halfway). */
  tidy(): void;
}

const PI = Math.PI;
const GOLD = '#ffc04a';
const v = new THREE.Vector3();
const off = new THREE.Vector3();

/** Limbs in all directions. */
const FLAIL = (t: number): Pose => ({ a0: [-2.2 + Math.sin(t * 17) * 0.8, 0.8], a1: [-2.2 + Math.sin(t * 15 + 2) * 0.8, 0.8], l0: [Math.sin(t * 14) * 0.7, 0.15], l1: [Math.sin(t * 14 + PI) * 0.7, 0.15], hx: -0.25 });

/** A figure in the air: its middle is at a place, and it's turned round that. */
function about(s: Star, x: number, y: number, z: number, rx: number, ry: number, rz: number): void {
  const r = s.fig.root;
  r.rotation.set(rx, ry, rz, 'YXZ');
  off.set(0, -1.1, 0).applyEuler(r.rotation);
  r.position.set(x + off.x, y + off.y, z + off.z);
}

/** Hidden, but the graphics card has seen it. */
function prop(hall: Hall): THREE.Group {
  const g = new THREE.Group();
  g.visible = false;
  hall.root.add(g);
  return g;
}

/** In the air it doesn't matter where one is: one belongs to the world. */
function loose(hall: Hall, s: Star): void {
  s.fig.root.visible = true;
  s.fig.body.visible = true;
  if (s.fig.root.parent !== hall.root) hall.root.add(s.fig.root);
  s.busy = true;
  s.fig.play(null);
}

/** Feet on the podium again. */
export function land(hall: Hall, s: Star, k = 1): void {
  s.stand(hall.root, SPOT.x, SPOT.y, SPOT.z);
  s.fig.play(s.calm);
  hall.thump(0.35 * k);
  hall.sound('thud', { vol: 0.7 * k, pitch: 1.1 });
  // (at their feet: nobody has come to see dust)
  for (const q of [-1, 1]) hall.puff(SPOT.x + q * 1.1, SPOT.y - 0.1, SPOT.z + 0.3, { n: Math.round(6 * k), size: 0.8, up: 0.35, wide: 2.2 });
  hall.script.aside(() =>
    hall.script.glide(0.7, (q) => {
      const y = 0.55 + 0.45 * E.outElastic(q);
      if (!s.busy) s.fig.root.scale.set(1 + (1 - y) * 0.6, y, 1 + (1 - y) * 0.6);
    }, E.linear),
  );
}

/** The usual picture of the podium. */
export const FRONT = () => shot([0, 4.3, 9.6], [0, 3.7, -3], 38);

// ───────────────────────────── 1 · the lift ─────────────────────────────

function lift(hall: Hall): Entrance {
  const { script, podium, lens } = hall;
  return {
    id: 'lift',
    async play(s) {
      lens.cut(shot([3.0, 4.1, 5.6], [0, 2.7, -3], 42), shot([1.7, 3.8, 4.9], [0, 3.0, -3], 39), 6);
      hall.light.both(SPOT.x, SPOT.y, SPOT.z, 2.6);
      podium.height = -3.6;
      hall.sound('clunk');
      s.stand(podium.lift, 0, 0, 0);
      await script.glide(0.4, (k) => (podium.open = k), E.inOutSine);
      hall.sound('hum', { vol: 0.8 });
      for (let i = 0; i < 5; i++) hall.puff(SPOT.x, SPOT.y - 0.4, SPOT.z, { n: 7, size: 1.3, up: 2.2, wide: 1.8 });
      s.act('arms', 9);
      await script.glide(1.35, (k) => (podium.height = lerp(-3.6, -1.42, k)), E.inOutSine);
      // … and that was as far as it went
      hall.sound('clunk', { pitch: 0.7 });
      hall.thump(0.3);
      s.fig.mood('wow', 1.2);
      s.act('shock', 0.7);
      await script.pause(0.75);
      hall.sound('rattle');
      await script.glide(0.8, (k) => {
        podium.height = -1.42 + Math.sin(k * 60) * 0.05 - k * 0.12;
        podium.lift.rotation.z = Math.sin(k * 47) * 0.03;
      }, E.linear);
      podium.lift.rotation.z = 0;
      hall.sound('clunk');
      await script.pause(0.3);
      // … and then much too far
      hall.sound('boing', { pitch: 0.8 });
      hall.sound('launch', { vol: 0.5 });
      lens.go(shot([0.8, 4.4, 9.4], [0, 5.2, -3], 44), 0.5, E.outCubic);
      await script.glide(0.12, (k) => (podium.height = lerp(-1.54, 0.5, k)), E.linear);
      script.aside(async () => {
        await script.glide(0.5, (k) => (podium.height = lerp(0.5, 0, k)), E.outBounce);
        await script.glide(0.35, (k) => (podium.open = 1 - k));
      });
      await s.leap(script, hall.root, SPOT, { secs: 1.25, high: 6.2, turns: 2 });
      land(hall, s);
      lens.go(FRONT(), 1.1);
    },
    tidy() {
      podium.height = podium.open = podium.lift.rotation.z = 0;
    },
  };
}

// ───────────────────────────── 2 · the cannon ─────────────────────────────

const HEAP = new THREE.Vector3(8.2, FLOOR, 3.4);

function cannon(hall: Hall, mats: Mats): Entrance {
  const { script, lens } = hall;
  const root = prop(hall);
  const [gloss, gold, wood] = [mats.get('gloss'), mats.get('gold'), mats.get('varnish')];
  // the barrel lies along +y before it's tilted
  const gun = new THREE.Group();
  const b = new Build();
  b.add(gloss, turned([[0, -0.5], [0.7, -0.42], [1.02, -0.1], [1.1, 0.3], [1.02, 1.6], [0.98, 3.2], [1.12, 3.32], [1.14, 3.5], [0.86, 3.54], [0.82, 3.2], [0.8, 1.5], [0, 1.4]], 44), (_x, y, _z, c) => c.set(y > 3.18 ? '#ffd23f' : Math.floor(y * 1.9) % 2 ? '#fff6e6' : '#d42a3c'));
  for (const y of [0.42, 1.95, 3.18]) b.add(gold, ring(1.06, 0.075, 50, 8), GOLD, [0, y, 0], [PI / 2, 0, 0]);
  for (let i = 0; i < 6; i++) b.add(gold, plate((q) => starShape(q, 0.26, 0.46), 0.05, 0.02), GOLD, [Math.sin((i / 6) * PI * 2) * 1.05, 1.18, Math.cos((i / 6) * PI * 2) * 1.05], [0, (i / 6) * PI * 2, 0]);
  b.add(gold, ball(0.26, 16, 12), GOLD, [0, -0.66, 0]);
  b.add(wood, cyl(0.035, 0.035, 0.5, 8), '#e8d8b0', [0, 0.05, 1.18], [0.5, 0, 0]);
  b.into(gun);
  const c = new Build();
  for (const z of [-1, 1]) {
    c.add(wood, box(3.2, 0.5, 0.24, 0.08), '#a5642c', [-0.1, 0.95, z * 1.2], [0, 0, 0.12]);
    // big wheels with spokes
    c.add(gloss, ring(1.12, 0.14, 44, 12), '#ffd23f', [0, 1.26, z * 1.55]);
    for (let i = 0; i < 8; i++) c.add(wood, box(0.14, 1.1, 0.12, 0.04), '#c8843c', [Math.sin((i / 8) * PI * 2) * 0.58, 1.26 + Math.cos((i / 8) * PI * 2) * 0.58, z * 1.55], [0, 0, -(i / 8) * PI * 2]);
    c.add(gold, ball(0.24, 16, 12), GOLD, [0, 1.26, z * 1.6], [0, 0, 0], [1, 1, 0.7]);
  }
  c.into(root);
  gun.position.set(0, 1.55, 0);
  gun.rotation.z = -0.72;
  root.add(gun);
  root.position.set(-13.2, FLOOR, 6.4);
  root.rotation.y = 0.2;
  const heap = new THREE.Mesh(lumpGeo(6, 0.1), snowMaterial({ color: '#a3afd8', drift: 0.3 }));
  heap.scale.set(2.5, 1.5, 2.2);
  heap.position.copy(HEAP);
  heap.visible = false;
  hall.root.add(heap);
  enableShadows(root);
  enableShadows(heap);
  const mouth = new THREE.Vector3();
  const from = new THREE.Vector3();
  return {
    id: 'cannon',
    async play(s) {
      root.visible = heap.visible = true;
      heap.scale.set(2.5, 1.5, 2.2);
      loose(hall, s);
      root.updateWorldMatrix(true, true);
      hall.light.both(-12, FLOOR + 2, 6.4, 3.4, true);
      lens.cut(shot([-7.6, 5.2, 15.2], [-10.9, 4.5, 6], 36), shot([-8.2, 4.7, 13.6], [-11.0, 4.5, 6], 33), 4);
      // a head looks out of it
      const sit = (y: number) => {
        gun.localToWorld(mouth.set(0, y, 0));
        s.fig.root.position.copy(mouth);
        s.fig.root.rotation.set(0, 0.35, -0.72, 'ZYX');
        s.fig.pose({ a0: [-0.2, 0.1], a1: [-0.2, 0.1], l0: [0, 0], l1: [0, 0], hx: 0, hy: Math.sin(y * 9) * 0.3 }, 1);
      };
      sit(0.4);
      hall.sound('plop');
      await script.glide(0.5, (k) => sit(lerp(0.4, 1.95, k)), E.outBack);
      hall.sound('crackle', { vol: 0.9 });
      const fuse = script.each((dt) => {
        gun.localToWorld(v.set(0, 0.28, 1.32));
        hall.glow.emit(v, { count: Math.ceil(dt * 130), jitter: 0.05, spread: 2.2, vel: new THREE.Vector3(0, 2, 0), colors: SPARKS, size: [0.07, 0.2], life: [0.15, 0.4], gravity: -6 });
        sit(1.95 + Math.sin(hall.show.current!.time * 30) * 0.015);
      });
      s.fig.mood('wow', 0.8);
      await script.pause(0.8);
      s.fig.mood('scream', 4);
      await script.pause(0.55);
      fuse();
      // BANG!
      gun.localToWorld(mouth.set(0, 3.6, 0));
      hall.sound('boom', { vol: 1, pitch: 0.8 });
      hall.thump(0.9, 420);
      hall.sparks(mouth.x, mouth.y, mouth.z, 90, 11);
      hall.puff(mouth.x + 0.6, mouth.y + 0.6, mouth.z, { n: 34, size: 2.4, wide: 5, up: 2 });
      hall.cheer('all', 0.8);
      script.aside(() => script.glide(0.7, (k) => gun.position.set(-0.7 * (1 - k), 1.55 - 0.45 * (1 - k), 0), E.outElastic));
      from.copy(mouth);
      const T = 1.75;
      const high = 9.5;
      const at = new THREE.Vector3();
      const was = new THREE.Vector3();
      const where = (k: number, out: THREE.Vector3) => out.set(lerp(from.x, HEAP.x, k), lerp(from.y, HEAP.y + 1.0, k) + Math.sin(k * PI) * high, lerp(from.z, HEAP.z, k));
      hall.sound('whistle', { vol: 0.6 });
      lens.cut(shot([-3, 6.5, 24], [-6, 8, 4], 46));
      lens.follow((q) => {
        q.pos.set(lerp(-3, 3.5, clamp((at.x + 10) / 18)), 5.6, 21);
        q.look.set(at.x * 0.86, at.y * 0.8 + 1.4, at.z * 0.5);
        q.fov = 44;
      }, 9);
      await script.glide(T, (k) => {
        was.copy(at);
        where(k, at);
        where(Math.min(1, k + 0.01), v).sub(at);
        // head first, turning like a corkscrew
        about(s, at.x, at.y, at.z, 0, 0, -Math.atan2(v.x, v.y));
        s.fig.body.rotation.y = k * 17;
        s.fig.pose({ a0: [-2.9, 0.1], a1: [-2.9, 0.1], l0: [0.08, 0], l1: [-0.08, 0], hx: -0.2 }, 0.5);
        hall.light.both(at.x, at.y, at.z, 2.8);
        if (Math.random() < 0.7) hall.glow.emit(v.copy(at), { count: 2, jitter: 0.3, spread: 0.6, colors: SPARKS, size: [0.1, 0.24], life: [0.4, 0.8], gravity: -1 });
      }, E.linear);
      s.fig.body.rotation.y = 0;
      hall.sound('crunch');
      hall.sound('thud', { vol: 0.8 });
      hall.thump(0.45);
      for (let i = 0; i < 3; i++) hall.puff(HEAP.x, HEAP.y + 1, HEAP.z, { n: 12, size: 1.6, wide: 5, up: 3, colors: SNOW });
      // (and the press is there at once)
      hall.pressAt(HEAP.x - 3.6, HEAP.z + 1.6, HEAP.x, HEAP.z);
      lens.cut(shot([6.0, 4.4, 13.2], [6.9, 2.9, 2.6], 34), shot([6.3, 4.1, 11.9], [7.3, 2.8, 2.8], 31), 3);
      // two legs in a heap of snow
      let t = 0;
      const wiggle = script.each((dt) => {
        t += dt;
        about(s, HEAP.x, HEAP.y + 1.55, HEAP.z, PI, 0.4, Math.sin(t * 9) * 0.07);
        s.fig.pose({ a0: [-2.9, 0.2], a1: [-2.9, 0.2], l0: [Math.sin(t * 16) * 0.55, 0.42], l1: [-Math.sin(t * 16) * 0.55, 0.42] }, 0.6);
      });
      hall.light.both(HEAP.x, HEAP.y + 1, HEAP.z, 2.8);
      script.aside(() => script.glide(0.5, (k) => heap.scale.set(2.5 + (1 - k) * 0.7, 1.5 - (1 - k) * 0.6, 2.2 + (1 - k) * 0.6), E.outElastic));
      await script.pause(1.35);
      wiggle();
      hall.sound('plop', { pitch: 0.8 });
      hall.puff(HEAP.x, HEAP.y + 1, HEAP.z, { n: 12, size: 1.3, wide: 4, up: 3, colors: SNOW });
      lens.go(FRONT(), 0.9);
      hall.flash();
      s.fig.root.rotation.set(0, 0, 0);
      s.fig.root.position.set(HEAP.x, HEAP.y + 0.8, HEAP.z);
      hall.light.both(SPOT.x, SPOT.y, SPOT.z, 2.6);
      await s.leap(script, hall.root, SPOT, { secs: 0.95, high: 3.6 });
      land(hall, s);
      s.act('dizzy', 1.1);
    },
    tidy() {
      root.visible = heap.visible = false;
      gun.position.set(0, 1.55, 0);
    },
  };
}

// ───────────────────────────── 3 · the saucer ─────────────────────────────

function saucer(hall: Hall): Entrance {
  const { script, lens, guests } = hall;
  const beam = new Beam('#7dffb0', 1.9);
  Object.assign(beam.mesh.material, LIGHT);
  beam.mesh.userData.noShadow = true;
  beam.mesh.frustumCulled = false;
  beam.opacity = 0;
  hall.root.add(beam.mesh);
  const warm = hall.light.left.color.clone();
  const GREEN = new THREE.Color('#9dffc0');
  return {
    id: 'saucer',
    async play(s) {
      hall.light.off();
      hall.light.dark = 0.75;
      guests.fly(0, 14.4, -3.2, 0.9);
      hall.sound('wave', { vol: 0.8 });
      hall.sound('hum', { vol: 0.9, pitch: 0.6 });
      lens.cut(shot([-3, 2.7, 9.5], [0, 9.5, -3], 52), shot([-1.4, 2.7, 9.3], [0, 8.4, -3], 52), 4);
      await script.pause(1.15);
      hall.sound('poweron');
      for (const f of [hall.light.left, hall.light.right]) f.color.copy(GREEN);
      hall.light.both(SPOT.x, SPOT.y, SPOT.z, 2.3, true);
      loose(hall, s);
      s.fig.mood('wow', 5);
      const T = 2.9;
      const top = new THREE.Vector3();
      let t = 0;
      const shine = script.each((dt) => {
        t += dt;
        top.copy(guests.saucer).setY(guests.saucer.y - 1.0);
        beam.aim(top, v.copy(SPOT).setY(FLOOR + 0.9));
        beam.opacity = 0.2 + Math.sin(t * 31) * 0.02;
        hall.glow.emit(v.set(Math.sin(t * 9) * 1.4, top.y - 1.5, SPOT.z + Math.cos(t * 9) * 1.4), { count: Math.ceil(dt * 60), jitter: 0.3, spread: 0.2, vel: new THREE.Vector3(0, -5.5, 0), colors: ['#8dffc0', '#d8ffe8', '#5ae0a0'], size: [0.08, 0.2], life: [0.9, 1.5], gravity: 0, drag: 0 });
      });
      lens.go(shot([0.6, 3.4, 9.9], [0, 5.6, -3], 46), T, E.inOutSine);
      await script.glide(T, (k) => {
        const y = lerp(12.6, SPOT.y + 3.0, k);
        hall.light.left.to.set(SPOT.x, y, SPOT.z);
        about(s, SPOT.x + Math.sin(k * 9) * 0.3, y, SPOT.z, Math.sin(k * 5) * 0.5 * (1 - k), k * 8, (1 - E.outCubic(k)) * PI * 1.7);
        s.fig.pose(FLAIL(k * T * 0.55), 0.2);
      }, E.outQuad);
      // the electricity bill hasn't been paid up there either
      shine();
      beam.opacity = 0;
      hall.sound('poweroff');
      for (const f of [hall.light.left, hall.light.right]) f.color.copy(warm);
      hall.light.dark = 0;
      s.fig.root.rotation.set(0, 0, 0);
      const y = s.fig.root.position.y;
      s.fig.pose({ a0: [-0.3, 0.5], a1: [-0.3, 0.5], l0: [0, 0.1], l1: [0, 0.1], hx: 0.3 }, 1);
      s.fig.mood('wow', 0.8);
      await script.pause(0.5);
      s.fig.mood('scream', 0.6);
      hall.sound('whistle', { vol: 0.5, pitch: 1.4 });
      await script.glide(0.34, (k) => {
        s.fig.root.position.set(SPOT.x, lerp(y, SPOT.y, k), SPOT.z);
        s.fig.pose(FLAIL(k * 2), 0.5);
      }, E.inQuad);
      land(hall, s, 1.2);
      guests.away();
      lens.go(FRONT(), 0.9);
      await script.pause(0.4);
    },
    tidy() {
      beam.opacity = 0;
      hall.light.dark = 0;
      for (const f of [hall.light.left, hall.light.right]) f.color.copy(warm);
      guests.away();
    },
  };
}

// ───────────────────────────── 4 · the present ─────────────────────────────

const BOX = 2.9;

function present(hall: Hall, mats: Mats): Entrance {
  const { script, lens, podium } = hall;
  const root = prop(hall);
  const gloss = mats.get('gloss');
  const gold = mats.get('gold');
  const body = new THREE.Group();
  const lid = new THREE.Group();
  root.add(body, lid);
  // paper with stars and dots
  const pattern = canvasTex(512, 440, (g, w, h) => {
    g.fillStyle = '#7a35d8';
    g.fillRect(0, 0, w, h);
    for (let y = 0; y < 6; y++) {
      for (let x = 0; x < 7; x++) {
        const [px, py] = [(x + (y % 2 ? 0.5 : 0)) * (w / 6), (y + 0.5) * (h / 6)];
        g.fillStyle = (x + y) % 3 ? '#fff1dc' : '#ffd23f';
        g.beginPath();
        if ((x + y) % 3) g.arc(px, py, 13, 0, 7);
        else for (let i = 0; i < 10; i++) g[i ? 'lineTo' : 'moveTo'](px + Math.sin((i / 10) * PI * 2) * (i % 2 ? 11 : 25), py - Math.cos((i / 10) * PI * 2) * (i % 2 ? 11 : 25));
        g.fill();
      }
    }
  });
  const paper = new THREE.MeshStandardMaterial({ map: pattern, vertexColors: true, roughness: 0.42 });
  const b = new Build();
  const t = 0.12;
  for (const s of [-1, 1]) {
    b.add(paper, new THREE.BoxGeometry(BOX, BOX * 0.86, t), '#ffffff', [0, BOX * 0.43, s * (BOX / 2 - t / 2)]);
    b.add(paper, new THREE.BoxGeometry(t, BOX * 0.86, BOX - t * 2), '#ffffff', [s * (BOX / 2 - t / 2), BOX * 0.43, 0]);
    b.add(gold, box(0.5, BOX * 0.87, 0.05, 0.02), GOLD, [0, BOX * 0.43, s * (BOX / 2 + 0.01)]);
    b.add(gold, box(0.05, BOX * 0.87, 0.5, 0.02), GOLD, [s * (BOX / 2 + 0.01), BOX * 0.43, 0]);
  }
  b.add(mats.get('matte'), box(BOX - 0.1, 0.1, BOX - 0.1, 0.02), '#2a1445', [0, 0.05, 0]);
  b.into(body);
  const l = new Build();
  l.add(gloss, box(BOX + 0.22, 0.42, BOX + 0.22, 0.06), '#8f52e6', [0, 0, 0]);
  l.add(gold, box(0.54, 0.44, BOX + 0.26, 0.03), GOLD, [0, 0.005, 0]);
  l.add(gold, box(BOX + 0.26, 0.44, 0.54, 0.03), GOLD, [0, 0.005, 0]);
  // a bow as large as a hat for a horse
  for (const s of [-1, 1]) {
    l.add(gold, new THREE.TorusGeometry(0.52, 0.15, 10, 26).scale(1, 0.72, 1.5), GOLD, [s * 0.58, 0.52, 0], [0, 0, s * 0.4]);
    l.add(gold, box(0.34, 0.9, 0.08, 0.03), GOLD, [s * 0.5, 0.26, 0.5], [1.25, 0, s * 0.7]);
  }
  l.add(gold, ball(0.28, 18, 12), GOLD, [0, 0.42, 0]);
  l.into(lid);
  // the spring: one turn after another
  const turns = 7;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= turns * 16; i++) pts.push(new THREE.Vector3(Math.sin((i / 16) * PI * 2) * 0.62, i / (turns * 16), Math.cos((i / 16) * PI * 2) * 0.62));
  const spring = new THREE.Group();
  const wire = new Build();
  wire.add(mats.get('gloss'), new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), turns * 22, 0.06, 7), '#e6ecfa');
  const [coil] = wire.into(spring);
  coil.frustumCulled = false;
  // how far up the spring each point of the wire is, and how far from the middle of the wire (the wire doesn't get any thicker)
  const thread = coil.geometry.attributes.position as THREE.BufferAttribute;
  const along = new Float32Array(thread.count);
  const beside = new Float32Array(thread.count);
  for (let i = 0; i < thread.count; i++) {
    const [x, y, z] = [thread.getX(i), thread.getY(i), thread.getZ(i)];
    const a = Math.atan2(x, z) / (PI * 2);
    // (the turn it belongs to: the one whose height comes nearest)
    const n = Math.round(y * turns - a);
    along[i] = clamp((n + a) / turns);
    beside[i] = y - along[i];
  }
  const plateau = new THREE.Group();
  const p = new Build();
  p.add(gloss, disc(0.8, 0.14, 0, 0.04, 26), '#ffd23f', [0, -0.14, 0]);
  p.into(plateau);
  root.add(spring, plateau);
  root.position.copy(SPOT);
  enableShadows(root);
  const set = (y: number) => {
    // (y = how high the plate is above the bottom of the box)
    for (let i = 0; i < thread.count; i++) thread.setY(i, 0.1 + along[i] * Math.max(0.2, y - 0.25) + beside[i]);
    thread.needsUpdate = true;
    plateau.position.y = y;
  };
  return {
    id: 'present',
    async play(s) {
      root.visible = true;
      root.scale.setScalar(1);
      root.rotation.set(0, 0.35, 0);
      body.visible = lid.visible = true;
      spring.visible = plateau.visible = false;
      lid.position.set(0, BOX * 0.86 + 0.1, 0);
      lid.rotation.set(0, 0, 0);
      lens.cut(shot([-1.6, 3.4, 10.4], [0, 4.6, -3], 42));
      hall.sound('whistle', { pitch: 0.8 });
      await script.glide(0.62, (k) => (root.position.y = lerp(SPOT.y + 24, SPOT.y, k)), E.inQuad);
      hall.sound('thud', { vol: 1, pitch: 0.7 });
      hall.thump(0.7);
      hall.puff(SPOT.x, SPOT.y, SPOT.z + 1, { n: 20, size: 1.5, wide: 6, up: 1 });
      lens.go(shot([-1.0, 3.8, 9.4], [0, 3.9, -3], 38), 2.6, E.outCubic);
      await script.glide(0.5, (k) => {
        const q = 0.72 + 0.28 * E.outElastic(k);
        root.scale.set(1 + (1 - q) * 0.5, q, 1 + (1 - q) * 0.5);
      }, E.linear);
      // there's somebody in there
      for (let i = 0; i < 3; i++) {
        hall.sound('thud', { vol: 0.45, pitch: 1.6 + i * 0.1 });
        await script.glide(0.26, (k) => {
          root.position.y = SPOT.y + Math.sin(k * PI) * 0.42;
          root.rotation.set(0, 0.35 + Math.sin(k * PI) * (i % 2 ? 0.2 : -0.2), Math.sin(k * PI) * (i % 2 ? 0.1 : -0.1));
          lid.position.y = BOX * 0.86 + 0.1 + Math.sin(k * PI) * 0.22;
        }, E.linear);
        await script.pause(0.16);
      }
      await script.pause(0.35);
      hall.sound('boing');
      hall.sound('pop');
      hall.sound('fanfare', { vol: 0.5 });
      hall.confetti(SPOT.x, SPOT.y + 3, SPOT.z, 120, CONFETTI, 11);
      spring.visible = plateau.visible = true;
      s.fig.mood('scream', 0.8);
      loose(hall, s);
      root.add(s.fig.root);
      s.fig.root.rotation.set(0, -0.35, 0);
      script.aside(async () => {
        await script.glide(1.5, (k) => {
          lid.position.set(k * 6.5, BOX * 0.86 + Math.sin(k * PI * 0.92) * 7.5 - k * 2.4, k * 3.6);
          lid.rotation.set(k * 5, k * 3, -k * 8);
        }, E.linear);
        lid.visible = false;
        hall.sound('clunk', { vol: 0.6 });
      });
      lens.go(shot([0.8, 4.6, 10.6], [0, 6.0, -3], 42), 0.5, E.outCubic);
      let q = 0;
      await script.glide(2.3, (k) => {
        q = k;
        const y = 3.15 - 2.6 * Math.exp(-k * 3.6) * Math.cos(k * 25);
        set(Math.max(0.3, y));
        s.fig.root.position.set(Math.sin(k * 14) * 0.16 * (1 - k), plateau.position.y, 0);
        s.fig.root.rotation.z = Math.sin(k * 14) * 0.14 * (1 - k);
        s.fig.pose(k < 0.55 ? { a0: [-2.75, 0.7], a1: [-2.75, 0.7], l0: [0, 0.12], l1: [0, 0.12], hx: -0.15 } : { a0: [-0.2, 0.5], a1: [-0.2, 0.5], l0: [0, 0.05], l1: [0, 0.05], hx: 0.1 }, 0.3);
        if (k > 0.55) s.fig.mood('happy', 0.4);
      }, E.linear);
      void q;
      // up, away with the wrapping, and down again
      hall.sound('swoosh-up');
      hall.sound('clunk', { delay: 0.25 });
      script.aside(async () => {
        podium.height = -4.5;
        await script.glide(0.2, (k) => (podium.open = k));
        await script.glide(0.42, (k) => {
          root.position.y = lerp(SPOT.y, SPOT.y - 6, k);
          root.scale.setScalar(lerp(0.92, 0.6, Math.min(1, k * 3)));
        }, E.inQuad);
        root.visible = false;
        podium.height = 0;
        podium.open = 0;
      });
      lens.go(FRONT(), 1.2);
      await s.leap(script, hall.root, SPOT, { secs: 1.05, high: 3.2, turns: 1 });
      land(hall, s);
    },
    tidy() {
      root.visible = false;
      root.position.copy(SPOT);
      podium.height = podium.open = 0;
    },
  };
}

// ───────────────────────────── 5 · the cat ─────────────────────────────

/** Where the cat's toy lies. */
const TOY = new THREE.Vector3(7.4, FLOOR, 6.2);

function cat(hall: Hall): Entrance {
  const { script, lens, guests } = hall;
  const { misser } = guests;
  const [home, turn] = [misser.root.position.clone(), misser.root.rotation.y];
  let free = true;
  const back = () => {
    misser.root.position.copy(home);
    misser.root.rotation.y = turn;
  };
  return {
    id: 'cat',
    async play(s) {
      misser.root.position.set(20.6, 0, 6.4);
      misser.root.rotation.y = -PI / 2;
      misser.root.updateWorldMatrix(true, true);
      hall.pressAt(1.6, 9.4, TOY.x, TOY.z);
      s.stand(hall.root, TOY.x, TOY.y, TOY.z, -0.5);
      s.act('wave', 5);
      hall.light.both(TOY.x, TOY.y, TOY.z, 2.8, true);
      hall.eyes.copy(TOY).setY(3);
      lens.cut(shot([-0.6, 4.4, 16.4], [9.4, 4.3, 5.4], 44), shot([0.6, 4.2, 15.4], [9.8, 4.4, 5.4], 42), 4);
      await script.pause(0.9);
      hall.sound('meow');
      s.fig.mood('wow', 1);
      const paw = async (x: number, z: number, onHit: () => void) => {
        let hit = false;
        // (if she's still busy with the one before, she gets a moment)
        await script.pause(2.5, () => free);
        free = false;
        void misser.strike(v.set(x, FLOOR, z), () => (hit = true), 0.4).then(() => (free = true));
        await script.pause(3, () => hit);
        onHit();
      };
      await paw(TOY.x, TOY.z, () => {
        hall.sound('squeak');
        hall.sound('thud', { vol: 0.8 });
        hall.thump(0.5);
        s.act('star', 3);
        s.fig.mood('dizzy', 2.4);
        s.fig.root.scale.set(1.5, 0.12, 1.5);
      });
      await script.pause(0.42);
      hall.flash();
      await script.pause(0.2);
      hall.sound('plop');
      script.aside(() => script.glide(0.7, (k) => {
        const y = 0.12 + 0.88 * E.outElastic(k);
        s.fig.root.scale.set(1.5 - 0.5 * Math.min(1, k * 2), y, 1.5 - 0.5 * Math.min(1, k * 2));
      }, E.linear));
      s.act('dizzy', 3);
      await paw(TOY.x + 2.0, TOY.z, () => {
        hall.sound('squeak', { pitch: 1.3 });
        hall.sound('slap');
        hall.thump(0.5);
      });
      s.fig.root.scale.setScalar(1);
      hall.sound('whistle', { vol: 0.6, pitch: 1.2 });
      lens.go(FRONT(), 1.0, E.outCubic);
      hall.light.both(SPOT.x, SPOT.y, SPOT.z, 2.6);
      await s.leap(script, hall.root, SPOT, { secs: 1.15, high: 5.2, turns: 3 });
      land(hall, s);
      s.act('dizzy', 0.9);
    },
    tidy() {
      back();
      free = true;
    },
  };
}

// ───────────────────────────── 6 · the snowball ─────────────────────────────

function snowball(hall: Hall): Entrance {
  const { script, lens, guests } = hall;
  const { borge } = guests;
  // (guests.ts leaves his snowball at home during the match: he gets it back for this)
  const lump = (borge as unknown as { ball: THREE.Mesh }).ball;
  lump.material = new THREE.MeshStandardMaterial({ color: '#c3cdee', roughness: 1 });
  borge.root.add(lump);
  const c = new THREE.Vector3();
  const lap = new THREE.Vector3();
  let busy = false;
  return {
    id: 'snowball',
    async play(s) {
      borge.root.updateWorldMatrix(true, true);
      borge.root.localToWorld(lap.set(0, 0, 5.9));
      lap.y = 0;
      s.stand(hall.root, lap.x, 0.02, lap.z, 0.7);
      s.act('wave', 5);
      hall.light.both(lap.x, 1, lap.z, 4.6, true);
      hall.eyes.copy(lap).setY(4);
      lens.cut(shot([-15.4, 4.6, 9.6], [-26.6, 4.8, -1.2], 42), shot([-16.4, 4.2, 8.6], [-26.6, 4.9, -1.2], 40), 4);
      await script.pause(1.35);
      hall.sound('growl', { vol: 0.8 });
      s.fig.mood('happy', 0.5);
      await script.pause(0.35);
      // two very large hands come from behind
      let hit = false;
      await script.pause(3, () => !busy);
      busy = true;
      void borge.strike(v.copy(SPOT).setY(SPOT.y + 1.1), () => (hit = true)).then(() => (busy = false));
      loose(hall, s);
      s.fig.mood('scream', 3);
      let t = 0;
      let flying = false;
      await script.pause(0.2);
      const inside = script.each((dt) => {
        t += dt;
        if (!lump.visible) return;
        borge.root.updateWorldMatrix(true, true);
        lump.getWorldPosition(c);
        // only the head is out, and it has a lot to say
        const spin = flying ? t * 9 : 0;
        about(s, c.x + Math.sin(spin) * 1.55, c.y + Math.cos(spin) * 1.55, c.z, 0, flying ? 0.3 : 0.9, -spin);
        s.fig.pose({ a0: [-1.5 + Math.sin(t * 22) * 0.5, 1.5], a1: [-1.5 - Math.sin(t * 22) * 0.5, 1.5], l0: [0, 0], l1: [0, 0], hy: Math.sin(t * 20) * 0.4 }, 0.5);
      });
      await script.pause(0.98);
      hall.sound('whoosh', { pitch: 0.7 });
      await script.pause(0.12);
      flying = true;
      lens.cut(shot([5.5, 4.2, 9.2], [-7, 5.4, -2.6], 46), shot([3.4, 4.2, 9.6], [-0.4, 3.6, -3], 42), 0.75, E.inQuad);
      hall.light.both(SPOT.x, SPOT.y, SPOT.z, 2.8);
      await script.pause(2, () => hit);
      inside();
      hall.sound('crunch');
      hall.sound('splat', { pitch: 0.7 });
      hall.thump(0.8);
      for (let i = 0; i < 5; i++) hall.puff(SPOT.x + (i - 2) * 0.5, SPOT.y + 1, SPOT.z + 0.6, { n: 11, size: 1.9, wide: 7, up: 3, colors: SNOW });
      hall.bits.emit(v.copy(SPOT).setY(SPOT.y + 1.2), { count: 70, jitter: 0.8, spread: 8, vel: new THREE.Vector3(3, 4, 1), colors: ['#c9d6f5', '#a9b8e8'], size: [0.18, 0.5], life: [0.7, 1.4], gravity: -14, drag: 0.6 });
      land(hall, s, 0.6);
      s.act('dizzy', 1.4);
      lens.go(FRONT(), 1.1);
      await script.pause(0.9);
    },
    tidy() {
      busy = false;
    },
  };
}

// ───────────────────────────── 7 · the claw ─────────────────────────────

const CLAW_Y = 14.5;

function claw(hall: Hall, mats: Mats): Entrance {
  const { script, lens, press } = hall;
  const root = prop(hall);
  const [gloss, gold, metal] = [mats.get('gloss'), mats.get('gold'), mats.get('metal')];
  const b = new Build();
  b.add(gloss, turned([[0, 0], [0.5, 0], [0.86, 0.16], [0.9, 0.5], [0.62, 0.82], [0.24, 0.94], [0, 0.94]], 36), (_x, y, _z, c) => c.set(y > 0.2 && y < 0.5 ? '#ffd23f' : '#d42a3c'));
  b.add(gold, ring(0.9, 0.06, 40, 8), GOLD, [0, 0.34, 0], [PI / 2, 0, 0]);
  b.add(metal, cyl(0.07, 0.07, 26, 8), '#aab4cc', [0, 13.9, 0]);
  b.into(root);
  const legs: THREE.Group[] = [];
  for (let i = 0; i < 3; i++) {
    const g = new THREE.Group();
    const f = new Build();
    const arc = new THREE.CatmullRomCurve3([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0, -0.5, 0.72), new THREE.Vector3(0, -1.35, 1.0), new THREE.Vector3(0, -2.05, 0.7), new THREE.Vector3(0, -2.4, 0.16)]);
    f.add(metal, new THREE.TubeGeometry(arc, 22, 0.11, 10), '#dfe6f7');
    f.add(gloss, ball(0.17, 14, 10), '#d42a3c', [0, -2.4, 0.16]);
    f.add(gold, ball(0.2, 14, 10), GOLD, [0, 0, 0]);
    f.into(g);
    const arm = new THREE.Group();
    arm.rotation.y = (i / 3) * PI * 2 + 0.5;
    arm.add(g);
    g.position.set(0, 0.1, 0.42);
    root.add(arm);
    legs.push(g);
  }
  enableShadows(root);
  /** 0 = shut, 1 = wide open. */
  const grip = (k: number) => legs.forEach((g) => (g.rotation.x = -0.12 - k * 0.62));
  const at = new THREE.Vector3();
  const to = (x: number, y: number, z: number, secs: number, e = E.inOutSine) => {
    const a = root.position.clone();
    return script.glide(secs, (k) => root.position.set(lerp(a.x, x, k), lerp(a.y, y, k), lerp(a.z, z, k)), e);
  };
  return {
    id: 'claw',
    async play(s) {
      const side = s.team === 'kids' ? -1 : 1;
      const x = side * BENCH.x;
      const z = BENCH.z + 0.45;
      root.visible = true;
      root.rotation.set(0, 0, 0);
      root.position.set(x - side * 5, CLAW_Y, z);
      grip(0.5);
      // the last one, all alone on the bench – but for the press
      const birdHome = [press.root.position.clone(), press.root.rotation.y] as const;
      const [sx, bx] = [x + side * 1.6, x - side * 1.7];
      s.stand(hall.root, sx, FLOOR + 0.02, z + 1.0, 0);
      s.act('sad', 9);
      press.root.visible = true;
      press.root.position.set(bx, FLOOR, z + 1.0);
      press.root.rotation.set(0, side * 0.9, 0);
      press.root.scale.setScalar(0.9);
      hall.eyes.set(x, 3, z);
      hall.light.both(x, FLOOR + 1, z + 1, 3.6, true);
      // (from behind the fan: that's where the benches are)
      lens.cut(shot([side * 0.4, 4.5, -10.3], [side * 9.3, 4.2, -12.9], 52), shot([side * 1.7, 4.3, -10.5], [side * 9.3, 4.2, -12.9], 50), 7);
      await script.pause(0.55);
      hall.sound('hum', { vol: 0.8, pitch: 1.2 });
      await to(bx, CLAW_Y - 6, z + 1, 0.8);
      hall.sound('clunk', { vol: 0.7 });
      await to(bx, FLOOR + 3.4, z + 1, 0.55, E.outQuad);
      await script.glide(0.16, (k) => grip(0.5 * (1 - k)));
      // that wasn't a contestant
      hall.sound('clunk');
      hall.sound('quack', { vol: 0.9 });
      s.act('laugh', 1.8);
      let held = true;
      const swing = script.each(() => {
        if (!held) return;
        press.root.position.set(root.position.x, root.position.y - 3.1, root.position.z);
        press.root.rotation.z = Math.sin(hall.show.current!.time * 11) * 0.22;
      });
      await to(bx, FLOOR + 5.6, z + 1, 0.55);
      hall.sound('wrong', { vol: 0.8 });
      await script.pause(0.32);
      held = false;
      swing();
      press.root.rotation.z = 0;
      const drop = press.root.position.y;
      script.aside(async () => {
        await script.glide(0.3, (k) => (press.root.position.y = lerp(drop, FLOOR, k)), E.inQuad);
        hall.sound('squeak', { pitch: 0.7 });
        hall.puff(bx, FLOOR + 0.2, z + 1, { n: 8, size: 0.9 });
      });
      await script.glide(0.18, (k) => grip(0.7 * k));
      await to(sx, FLOOR + 5.6, z + 1, 0.5);
      s.act('wave', 0.8);
      s.fig.mood('happy', 0.8);
      await to(sx, FLOOR + 3.5, z + 1, 0.4, E.outQuad);
      await script.glide(0.16, (k) => grip(0.7 * (1 - k)));
      hall.sound('clunk');
      hall.sound('coin');
      loose(hall, s);
      s.fig.mood('scream', 6);
      let hang = true;
      let t = 0;
      let lean = 0;
      let last = root.position.x;
      const carry = script.each((dt) => {
        if (!hang) return;
        t += dt;
        // it swings after the claw
        const speed = (root.position.x - last) / Math.max(1e-3, dt);
        last = root.position.x;
        lean += (clamp(speed * -0.05, -0.6, 0.6) + Math.sin(t * 5) * 0.09 - lean) * (1 - Math.exp(-dt * 5));
        root.rotation.z = lean * 0.4;
        root.updateWorldMatrix(true, true);
        root.localToWorld(at.set(0, -1.6, 0));
        s.fig.root.rotation.set(0, 0, lean, 'XYZ');
        off.set(0, -1.72, 0).applyEuler(s.fig.root.rotation);
        s.fig.root.position.copy(at).add(off);
        s.fig.pose(FLAIL(t * 0.7), 0.3);
      });
      await to(sx, 11.2, z + 1, 0.8);
      lens.cut(shot([-side * 3, 4.6, 12.5], [side * 3, 8.4, -5], 46));
      lens.follow((q) => {
        q.pos.set(-side * 2, 4.6, 12);
        q.look.set(root.position.x * 0.7, root.position.y - 2.6, root.position.z * 0.6 - 1);
        q.fov = 44;
      }, 5);
      hall.light.both(sx, 9, z + 1, 2.8);
      hall.sound('hum', { vol: 0.8, pitch: 1.3 });
      const follow = script.each(() => hall.light.both(root.position.x, root.position.y - 2, root.position.z, 2.8));
      await to(-side * 3.4, 11.4, SPOT.z, 1.7);
      // (a bit too far, as with all of them)
      await to(SPOT.x, 10.2, SPOT.z, 0.8);
      await to(SPOT.x, 7.6, SPOT.z, 0.55);
      follow();
      hall.light.both(SPOT.x, SPOT.y, SPOT.z, 2.8);
      await script.pause(0.35);
      hang = false;
      carry();
      hall.sound('clunk');
      hall.sound('whistle', { vol: 0.5, pitch: 1.3 });
      script.aside(async () => {
        await script.glide(0.15, (k) => grip(0.7 * k));
        await to(SPOT.x, CLAW_Y + 12, SPOT.z, 1.1, E.inQuad);
        root.visible = false;
      });
      s.fig.root.rotation.set(0, 0, 0);
      const y = s.fig.root.position.y;
      await script.glide(0.36, (k) => {
        s.fig.root.position.set(SPOT.x, lerp(y, SPOT.y, k), SPOT.z);
        s.fig.pose(FLAIL(k * 2), 0.5);
      }, E.inQuad);
      land(hall, s, 1.2);
      lens.go(FRONT(), 0.9);
      press.root.position.copy(birdHome[0]);
      press.root.rotation.set(0, birdHome[1], 0);
      press.root.scale.setScalar(1);
      await script.pause(0.4);
    },
    tidy() {
      root.visible = false;
      press.root.scale.setScalar(1);
      press.root.rotation.z = 0;
      press.root.position.y = FLOOR;
    },
  };
}

/** All seven, in the order they're used. */
export function entrances(hall: Hall): Entrance[] {
  const { mats } = hall;
  return [lift(hall), present(hall, mats), cannon(hall, mats), saucer(hall), cat(hall), snowball(hall), claw(hall, mats)];
}
