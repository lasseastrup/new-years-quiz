import * as THREE from 'three';
import { camp } from './camp.ts';
import { BOARD_CAM, Blower, CREAM, FONT, GOLD, NIGHT, PARTY, PINK, Puffs, blob, boardSky, canvasTexture, faceBoard, glowSprite, lookAt, merge, paints, part, pop, ribbon, smooth, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { ease, rand } from '../engine/util.ts';
import { ball, Bag, cone, cyl, ring, taper, type V3 } from '../figures/shapes.ts';
import { STROKES } from '../games/worlds/fest.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Round 2's big props further out: the year in gold balloons at the top of the
//  picture, a Ferris wheel and a clock tower in the distance, a UFO, and a giant
//  rocket behind the board that takes off at the very end of the round.
// ─────────────────────────────────────────────────────────────────────────────

export const WHEEL_AT = new THREE.Vector3(74, 0, -112);
export const CLOCK_AT = new THREE.Vector3(-55, 0, -85);
export const UFO_AT = boardSky(27, 13, 46);
export const ROCKET_AT = new THREE.Vector3(0, 0, -64);

const TAU = Math.PI * 2;

// ───────────────────────────── 2027-balloner ─────────────────────────────

/** A tube of foil along a line, with the creases such a balloon has along its seam. */
function foil(points: V3[], r: number): THREE.BufferGeometry {
  const g = taper(points, [r * 0.82, r, r, r, r * 0.82], 18, 54);
  const p = g.attributes.position as THREE.BufferAttribute;
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y, z] = [p.getX(i), p.getY(i), p.getZ(i)];
    const seam = Math.max(0, 1 - Math.abs(z) / (r * 0.8)) ** 1.5;
    const k = -Math.abs(Math.sin(x * 9 + y * 7) * Math.cos(y * 8 - x * 5)) * r * 0.2 * seam;
    p.setXYZ(i, x + n.getX(i) * k, y + n.getY(i) * k, (z + n.getZ(i) * k) * 0.92);
  }
  g.computeVertexNormals();
  return g;
}

/** The year in foil balloons. They're blown up side by side, and then they hang themselves up on both sides of the meter. */
export function numberBalloons(): Effect {
  const g = new THREE.Group();
  /** Where each of them ends (seen from the board camera: between the scoreboards and the meter). */
  const HOMES = [[-12.6, 17.35], [-9.75, 17.45], [9.35, 17.45], [12.1, 17.35]].map(([x, y]) => new THREE.Vector3(x, y, -9));
  const all: THREE.Group[] = [];
  const show = new THREE.Vector3();
  /** Seconds since they were all blown up. */
  let since = 0;
  let before = 0;
  /** When they were last here (they don't need to be shown off again just because they've been away for a moment). */
  let seen = -999;
  return {
    id: 'airballoon',
    look: { pos: [0, 11.6, 21.5], target: [0, 11.2, 0] },
    build(c) {
      const of = paints(c.env());
      ['2', '0', '2', '7'].forEach((d, i) => {
        const b = new Bag();
        if (d === '0') {
          const loop = new THREE.TorusGeometry(1, 0.42, 18, 60).scale(0.78, 1.36, 1);
          b.add(loop, GOLD, [0, 0, 0], [0, 0, 0], 1, 'metal');
        } else for (const line of STROKES[d]) b.add(foil(line, 0.42), GOLD, [0, 0, 0], [0, 0, 0], 1, 'metal');
        // the little flap one blows in, and a curl of ribbon
        const x = d === '7' ? -0.22 : 0;
        b.add(cone(0.13, 0.3, 10), '#e0a52c', [x, -1.98, 0], [Math.PI, 0, 0], 1, 'metal');
        const curl = Array.from({ length: 12 }, (_, k) => new THREE.Vector3(x + Math.sin(k * 1.15 + i) * (0.05 + k * 0.022), -2.1 - k * 0.17, Math.cos(k * 1.15 + i) * (0.05 + k * 0.022)));
        b.add(ribbon(curl, 0.09, 0.6, 50), PARTY[(i * 2) % PARTY.length]);
        const root = new THREE.Group();
        root.add(...b.build(of));
        g.add(root);
        all.push(root);
      });
      return g;
    },
    update(dt, a, c) {
      const t = c.time;
      if (a <= 0) since = 0;
      else if (before <= 0 && (a >= 1 || t - seen < 240)) since = 99;
      else if (a >= 1) since += dt;
      before = a;
      if (a > 0) seen = t;
      all.forEach((b, i) => {
        const k = stage(a, 0.04 + i * 0.17, 0.3);
        const full = pop(k);
        const wob = Math.sin(t * 13 + i) * 0.1 * k * (1 - k) * 4;
        b.visible = k > 0;
        // flat as a pancake first
        const thick = 0.12 + 0.88 * full;
        b.scale.set(full * (1 + wob), full * (1 - wob), thick * Math.max(0.05, full));
        const go = smooth(stage(since, 0.35 + i * 0.12, 1.7));
        show.set((i - 1.5) * 3.35, 8.6 + 2.9 * smooth(k) + Math.sin(t * 1.4 + i * 1.7) * 0.14, 3.4);
        b.position.lerpVectors(show, HOMES[i], go);
        b.position.y += Math.sin(go * Math.PI) * 1.6;
        b.position.x += Math.sin(t * 0.55 + i * 2.1) * 0.1 * go;
        b.rotation.set(Math.sin(t * 0.8 + i) * 0.06, Math.sin(t * 0.63 + i * 1.9) * 0.24, Math.sin(t * 0.5 + i * 2.6) * 0.06);
      });
    },
  };
}

// ───────────────────────────── Pariserhjul ─────────────────────────────

const WHEEL_R = 16;
const HUB_Y = 19;

export function ferrisWheel(): Effect {
  const g = new THREE.Group();
  g.position.copy(WHEEL_AT);
  faceBoard(g, WHEEL_AT);
  const frame = new THREE.Group();
  const wheel = new THREE.Group();
  wheel.position.y = HUB_Y;
  const cabins: THREE.Group[] = [];
  const N = 16;
  let bulbs: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  /** Lamps on every spoke, from the hub outwards, and round the edge. */
  const PER = 6;
  const EDGE = 32;
  const lamps: { r: number; spoke: number }[] = [];
  for (let i = 0; i < N; i++) for (let k = 0; k < PER; k++) lamps.push({ r: (k + 1.4) / (PER + 1), spoke: i });
  for (let i = 0; i < EDGE; i++) lamps.push({ r: 1, spoke: i / 2 });
  const NB = lamps.length;
  const col = new THREE.Color();
  const warm = new THREE.Color(1.25, 1.0, 0.65);
  const palette = PARTY.map((p) => new THREE.Color(p).multiplyScalar(2.2));
  /** Seconds between two bursts of light. */
  const EVERY = 4.6;
  let spin = 0;
  let tents: THREE.Group | null = null;
  return {
    id: 'wheel',
    look: lookAt(new THREE.Vector3(WHEEL_AT.x - 4, HUB_Y, WHEEL_AT.z), [WHEEL_AT.x - 27, 17, WHEEL_AT.z + 44]),
    build(c) {
      const white = std('#ffe2a0', { metalness: 0.55, roughness: 0.32, envMap: c.env(), emissive: '#4a3410', emissiveIntensity: 0.7 });
      const blue = std('#3a55dd', { metalness: 0.3, roughness: 0.4, emissive: '#0d1850', emissiveIntensity: 0.8 });
      const bits: THREE.BufferGeometry[] = [];
      for (const z of [-1.2, 1.2]) {
        bits.push(part(new THREE.TorusGeometry(WHEEL_R, 0.28, 8, 96), [0, 0, z]));
        bits.push(part(new THREE.TorusGeometry(WHEEL_R * 0.55, 0.16, 6, 64), [0, 0, z]));
        for (let i = 0; i < N; i++) {
          const an = (i / N) * TAU;
          bits.push(part(new THREE.BoxGeometry(0.16, WHEEL_R, 0.16), [Math.cos(an) * WHEEL_R * 0.5, Math.sin(an) * WHEEL_R * 0.5, z], 1, [0, 0, an - Math.PI / 2]));
        }
      }
      for (let i = 0; i < N; i++) {
        const an = (i / N) * TAU;
        bits.push(part(new THREE.CylinderGeometry(0.1, 0.1, 2.6, 6), [Math.cos(an) * WHEEL_R, Math.sin(an) * WHEEL_R, 0], 1, [Math.PI / 2, 0, 0]));
      }
      wheel.add(new THREE.Mesh(merge(bits), white), new THREE.Mesh(part(new THREE.CylinderGeometry(1.1, 1.1, 3.4, 20), [0, 0, 0], 1, [Math.PI / 2, 0, 0]), blue));
      bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.36, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffffff' }), NB);
      const m4 = new THREE.Matrix4();
      lamps.forEach((l, i) => {
        const an = (l.spoke / N) * TAU;
        bulbs!.setMatrixAt(i, m4.makeTranslation(Math.cos(an) * WHEEL_R * l.r, Math.sin(an) * WHEEL_R * l.r, 1.5));
        bulbs!.setColorAt(i, col.setRGB(0, 0, 0));
      });
      wheel.add(bulbs);
      // the A-frame legs and a platform
      const legs: THREE.BufferGeometry[] = [];
      const len = Math.hypot(9, HUB_Y);
      const lean = Math.atan2(9, HUB_Y);
      for (const z of [-2.4, 2.4]) {
        for (const s of [-1, 1]) legs.push(part(new THREE.BoxGeometry(0.5, len, 0.5), [s * 4.5, HUB_Y / 2, z], 1, [0, 0, s * lean]));
        legs.push(part(new THREE.BoxGeometry(9, 0.35, 0.35), [0, HUB_Y * 0.35, z]));
      }
      legs.push(part(new THREE.BoxGeometry(14, 1.0, 7), [0, 0.5, 0]));
      frame.add(new THREE.Mesh(merge(legs), blue), wheel);
      // the cabins hang from the wheel and stay upright
      const body = merge([
        part(new THREE.CylinderGeometry(1.0, 0.85, 1.5, 12), [0, -1.9, 0]),
        part(new THREE.CylinderGeometry(0.06, 0.06, 1.2, 6), [0, -0.6, 0]),
      ]);
      const roof = part(new THREE.ConeGeometry(1.2, 0.6, 12), [0, -0.95, 0]);
      for (let i = 0; i < N; i++) {
        const cab = new THREE.Group();
        const color = PARTY[i % PARTY.length];
        cab.add(new THREE.Mesh(body, std(color, { roughness: 0.45, emissive: color, emissiveIntensity: 0.2 })), new THREE.Mesh(roof, white));
        cabins.push(cab);
        frame.add(cab);
      }
      tents = camp(c.env(), 10, 13, 25, 3, 0.25);
      g.add(frame, tents, blob(12, 0.45));
      return g;
    },
    update(dt, a, c) {
      const e = pop(stage(a, 0, 0.7));
      frame.scale.set(Math.max(0.001, e), Math.max(0.001, e), Math.max(0.001, e));
      tents?.scale.set(1, Math.max(0.001, pop(stage(a, 0.35, 0.4))), 1);
      spin += dt * 0.07 * smooth(stage(a, 0.4, 0.6));
      wheel.rotation.z = spin;
      cabins.forEach((cab, i) => {
        const an = spin + (i / N) * TAU;
        cab.position.set(Math.cos(an) * WHEEL_R, HUB_Y + Math.sin(an) * WHEEL_R, 0);
        cab.rotation.z = Math.sin(c.time * 1.1 + i) * 0.05;
      });
      if (bulbs) {
        const on = stage(a, 0.4, 0.3);
        // like a rocket: it starts in the middle, opens up slowly in one colour, and goes out softly from the inside
        const u = c.time / EVERY;
        const shot = Math.floor(u);
        const front = (u - shot) * 2.1;
        const [one, two] = [palette[shot % palette.length], palette[(shot + 2) % palette.length]];
        lamps.forEach((l, i) => {
          const d = front - l.r;
          const k = d < 0 ? 0 : THREE.MathUtils.smoothstep(d, 0, 0.16) * (1 - THREE.MathUtils.smoothstep(d, 0.3, 0.95));
          col.copy(warm).multiplyScalar(l.r === 1 ? 0.65 : 0.3).lerp(Math.floor(l.spoke) % 2 ? one : two, k);
          bulbs!.setColorAt(i, col.multiplyScalar(0.16 + 0.84 * on));
        });
        bulbs.instanceColor!.needsUpdate = true;
      }
    },
  };
}

// ───────────────────────────── Nytårsuret ─────────────────────────────

function brickTexture(lit: boolean): THREE.CanvasTexture {
  return canvasTexture(256, 1024, (ctx) => {
    if (!lit) {
      ctx.fillStyle = '#8a4b3c';
      ctx.fillRect(0, 0, 256, 1024);
      for (let y = 0; y < 1024; y += 16) {
        for (let x = (y / 16) % 2 ? -16 : 0; x < 256; x += 32) {
          ctx.fillStyle = `hsl(${10 + Math.random() * 8}, ${35 + Math.random() * 15}%, ${30 + Math.random() * 10}%)`;
          ctx.fillRect(x + 1, y + 1, 30, 14);
        }
      }
    } else {
      ctx.fillStyle = '#000000';
      ctx.fillRect(0, 0, 256, 1024);
    }
    // tall arched windows, warm light in some
    for (const [y, on] of [[180, true], [470, false], [760, true]] as const) {
      ctx.fillStyle = lit ? (on ? '#ffcf7a' : '#000000') : '#1a1f3a';
      ctx.beginPath();
      ctx.moveTo(98, y + 120);
      ctx.lineTo(98, y + 30);
      ctx.arc(128, y + 30, 30, Math.PI, 0);
      ctx.lineTo(158, y + 120);
      ctx.closePath();
      ctx.fill();
    }
  });
}

function clockFace(): THREE.CanvasTexture {
  return canvasTexture(512, 512, (ctx) => {
    ctx.fillStyle = '#fff8e8';
    ctx.beginPath();
    ctx.arc(256, 256, 250, 0, TAU);
    ctx.fill();
    ctx.strokeStyle = '#1a1a2a';
    ctx.lineCap = 'round';
    for (let i = 0; i < 60; i++) {
      const an = (i / 60) * TAU;
      const big = i % 5 === 0;
      ctx.lineWidth = big ? 12 : 4;
      const r0 = big ? 200 : 222;
      ctx.beginPath();
      ctx.moveTo(256 + Math.sin(an) * r0, 256 - Math.cos(an) * r0);
      ctx.lineTo(256 + Math.sin(an) * 236, 256 - Math.cos(an) * 236);
      ctx.stroke();
    }
    ctx.fillStyle = '#1a1a2a';
    ctx.font = `700 64px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [n, x, y] of [['12', 256, 130], ['3', 384, 258], ['6', 256, 386], ['9', 128, 258]] as const) ctx.fillText(n, x, y);
  });
}

/** A bicycle, about 4.6 long: its front is +x, and it stands on y = 0. */
function bicycle(b: Bag): void {
  const tube = (from: V3, to: V3, r = 0.09, color = PINK) => b.add(taper([from, [(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], to], [r, r], 8, 4), color, [0, 0, 0], [0, 0, 0], 1, 'skin');
  const back: V3 = [-1.45, 1.05, 0];
  const front: V3 = [1.5, 1.05, 0];
  const crank: V3 = [-0.2, 1.0, 0];
  const seat: V3 = [-0.62, 2.35, 0];
  const head: V3 = [1.02, 2.45, 0];
  for (const w of [back, front]) {
    b.add(ring(1, 0.1, 40, 8), '#20222e', w);
    b.add(ring(0.9, 0.035, 36, 6), '#e6ebf8', w, [0, 0, 0], 1, 'metal');
    b.add(cyl(0.09, 0.09, 0.26, 10), '#e6ebf8', w, [Math.PI / 2, 0, 0], 1, 'metal');
    for (let i = 0; i < 6; i++) b.add(cyl(0.014, 0.014, 1.8, 4), '#cfd6ea', w, [0, 0, (i / 6) * Math.PI]);
  }
  tube(back, crank);
  tube(back, seat, 0.06);
  tube(crank, seat);
  tube(crank, head);
  tube([seat[0] + 0.1, seat[1] - 0.2, 0], [head[0], head[1] - 0.12, 0]);
  tube(front, head);
  tube(head, [0.92, 2.85, 0], 0.07, '#e6ebf8');
  b.add(taper([[0.62, 2.88, -0.55], [0.95, 2.95, -0.25], [0.95, 2.95, 0.25], [0.62, 2.88, 0.55]], [0.07, 0.06, 0.07], 8, 14), '#20222e');
  tube(seat, [-0.68, 2.62, 0], 0.06, '#e6ebf8');
  b.add(ball(0.3, 16, 10), '#6a3d1e', [-0.7, 2.7, 0], [0, 0, 0], [1.25, 0.42, 0.75]);
  b.add(ring(0.24, 0.05, 20, 6), '#e6ebf8', [crank[0], crank[1], 0.1], [0, 0, 0], 1, 'metal');
  for (const s of [-1, 1]) b.add(new THREE.BoxGeometry(0.32, 0.07, 0.2), '#20222e', [crank[0] + s * 0.32, crank[1] - s * 0.22, s * 0.2]);
  // a basket with a parcel of chips in it, and a lamp
  b.add(cyl(0.26, 0.36, 0.5, 14, true), '#c98d4e', [1.62, 2.45, 0]);
  b.add(ball(0.17, 14, 10), '#fff0b8', [1.3, 1.95, 0.02], [0, 0, 0], 1, 'glow');
}

/** What the clock says instead of the real time: minutes after midnight or noon (null = the truth). */
export const clockLies: { minutes: number | null } = { minutes: null };

export function clockTower(): Effect {
  const g = new THREE.Group();
  g.position.copy(CLOCK_AT);
  faceBoard(g, CLOCK_AT);
  const tower = new THREE.Group();
  const hands: { hour: THREE.Object3D; minute: THREE.Object3D }[] = [];
  const bike = new THREE.Group();
  const CLOCK_Y = 25.3;
  let stalls: THREE.Group | null = null;
  return {
    id: 'clock',
    look: lookAt(new THREE.Vector3(CLOCK_AT.x + 1, 23.5, CLOCK_AT.z), [CLOCK_AT.x + 31, 24, CLOCK_AT.z + 61]),
    build(c) {
      const stone = std('#e6dac2', { roughness: 0.85, emissive: '#2c2618', emissiveIntensity: 0.5 });
      const brick = std('#ffffff', { map: brickTexture(false), emissive: '#ffffff', emissiveMap: brickTexture(true), emissiveIntensity: 0.9, roughness: 0.9 });
      const gold = std('#ffcf4a', { metalness: 0.85, roughness: 0.3, envMap: c.env(), emissive: '#5a3a00', emissiveIntensity: 0.5 });
      const dark = std('#1a1a26', { roughness: 0.4, metalness: 0.3 });
      const box = new THREE.BoxGeometry(1, 1, 1);
      tower.add(
        new THREE.Mesh(merge([
          part(box, [0, 0.6, 0], [6.4, 1.2, 6.4]),
          part(box, [0, 22.25, 0], [5.8, 0.5, 5.8]),
          part(box, [0, CLOCK_Y, 0], [5.6, 5.6, 5.6]),
          part(box, [0, 28.3, 0], [6.2, 0.45, 6.2]),
        ]), stone),
        new THREE.Mesh(part(box, [0, 11.6, 0], [4.8, 21, 4.8]), brick),
      );
      // instead of a roof it has a party hat on – and some joker has been up there with a bicycle
      const b = new Bag();
      const [one, two] = [new THREE.Color(PINK), new THREE.Color(CREAM)];
      b.add(cone(4.0, 9, 40), (x, y, z, out) => out.copy(Math.floor((y + Math.atan2(z, x) * 1.05) / 1.65) % 2 ? one : two), [0, 33, 0], [0, 0, 0], 1, 'skin');
      b.add(ring(3.95, 0.34, 40, 10), GOLD, [0, 28.7, 0], [Math.PI / 2, 0, 0], 1, 'metal');
      for (let i = 0; i < 14; i++) b.add(ball(rand(0.4, 0.62), 10, 8), GOLD, [rand(-0.55, 0.55), 37.4 + rand(-0.5, 0.5), rand(-0.55, 0.55)]);
      tower.add(...b.build(paints(c.env())));
      const bk = new Bag();
      bicycle(bk);
      bike.add(...bk.build(paints(c.env())));
      bike.position.set(-0.55, 33.6, 1.25);
      bike.scale.setScalar(1.45);
      tower.add(bike);
      // a lit clock face on every side, showing the real time
      const face = clockFace();
      const faceMat = std('#ffffff', { map: face, emissive: '#fff4d6', emissiveMap: face, emissiveIntensity: 0.7, roughness: 0.5 });
      const hourGeo = new THREE.BoxGeometry(0.22, 1.35, 0.07).translate(0, 0.5, 0);
      const minuteGeo = new THREE.BoxGeometry(0.14, 1.95, 0.07).translate(0, 0.8, 0);
      for (let k = 0; k < 4; k++) {
        const side = new THREE.Group();
        side.rotation.y = (k * Math.PI) / 2;
        const disc = new THREE.Mesh(new THREE.CircleGeometry(2.25, 48), faceMat);
        disc.position.set(0, CLOCK_Y, 2.82);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(2.3, 0.13, 8, 48), gold);
        rim.position.copy(disc.position);
        const hour = new THREE.Mesh(hourGeo, dark);
        hour.position.set(0, CLOCK_Y, 2.88);
        const minute = new THREE.Mesh(minuteGeo, dark);
        minute.position.set(0, CLOCK_Y, 2.92);
        const pin = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.14, 12).rotateX(Math.PI / 2), gold);
        pin.position.set(0, CLOCK_Y, 2.95);
        side.add(disc, rim, hour, minute, pin);
        hands.push({ hour, minute });
        tower.add(side);
      }
      stalls = camp(c.env(), 7, 9.5, 17, 6, 0);
      g.add(tower, stalls, blob(6, 0.4));
      return g;
    },
    update(_dt, a, c) {
      // it comes up out of the ground, and the hands spin round to the right time
      const e = smooth(stage(a, 0, 0.62));
      tower.position.set(e < 1 ? Math.sin(c.time * 9) * 0.07 : 0, -44 * (1 - e), 0);
      stalls?.scale.set(1, Math.max(0.001, pop(stage(a, 0.55, 0.35))), 1);
      // the bicycle arrives by air, and never quite stops rocking
      const land = stage(a, 0.6, 0.28);
      bike.visible = land > 0;
      bike.position.y = 33.6 + (1 - ease.outBounce(land)) * 14;
      bike.rotation.set(-0.1, 0.12, -0.13 + Math.sin(c.time * 1.1) * 0.05 + (1 - land) * 0.5);
      const now = new Date();
      const all = clockLies.minutes ?? now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
      const min = all % 60;
      const hr = (all / 60) % 12;
      const whirl = (1 - smooth(stage(a, 0.4, 0.6))) * 6 * Math.PI;
      for (const h of hands) {
        h.hour.rotation.z = -(hr / 12) * TAU - whirl * 0.25;
        h.minute.rotation.z = -(min / 60) * TAU - whirl;
      }
    },
  };
}

// ───────────────────────────── UFO ─────────────────────────────

export function ufo(): Effect {
  const g = new THREE.Group();
  const saucer = new THREE.Group();
  const cockpit = new THREE.Group();
  const alienArm = new THREE.Group();
  const blower = new Blower(1.7, 0.2, ['#3ddcff', CREAM]);
  let toot = 3;
  let lights: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  const NL = 14;
  const col = new THREE.Color();
  const palette = PARTY.map((p) => new THREE.Color(p));
  const far = new THREE.Vector3(320, 140, -620);
  const spot = new THREE.Vector3();
  const from = new THREE.Vector3();
  const to = new THREE.Vector3();
  /** It hops between a few spots in the sky, like UFOs do. */
  const SPOTS = [new THREE.Vector3(0, 0, 0), new THREE.Vector3(-2, 0.7, -1.5), new THREE.Vector3(1.5, -0.4, 1), new THREE.Vector3(-0.8, 1.1, 1.5)];
  let hop = 6;
  let si = 0;
  let hopT = 1;
  return {
    id: 'ufo',
    look: lookAt(UFO_AT, [UFO_AT.x - 9, UFO_AT.y - 2, UFO_AT.z + 20]),
    build(c) {
      const metal = std('#c9d2e6', { metalness: 0.85, roughness: 0.22, envMap: c.env(), envMapIntensity: 1.3, emissive: '#1a2238', emissiveIntensity: 0.5 });
      const v2 = (r: number, y: number) => new THREE.Vector2(r, y);
      const disc = new THREE.Mesh(new THREE.LatheGeometry([v2(0, -0.55), v2(1.2, -0.5), v2(2.6, -0.25), v2(3.4, 0), v2(2.6, 0.32), v2(1.4, 0.5), v2(0, 0.55)], 48), metal);
      const under = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 1.3) }));
      under.rotation.x = Math.PI / 2;
      under.position.y = -0.55;
      lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), NL);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < NL; i++) {
        const an = (i / NL) * TAU;
        lights.setMatrixAt(i, m4.makeTranslation(Math.cos(an) * 3.2, 0.05, Math.sin(an) * 3.2));
      }
      saucer.add(disc, under, lights);
      // a little green pilot under a glass dome, waving
      const green = std('#7be36f', { roughness: 0.5, emissive: '#1d5a18', emissiveIntensity: 0.6 });
      const eye = std('#101018', { roughness: 0.15 });
      const orb = new THREE.SphereGeometry(1, 20, 14);
      cockpit.add(
        new THREE.Mesh(merge([part(orb, [0, 0.95, 0], [0.48, 0.55, 0.46]), part(orb, [0, 0.35, 0], [0.32, 0.4, 0.3])]), green),
        new THREE.Mesh(merge([part(orb, [-0.19, 1.02, 0.36], [0.14, 0.2, 0.08], [0, 0, 0.35]), part(orb, [0.19, 1.02, 0.36], [0.14, 0.2, 0.08], [0, 0, -0.35])]), eye),
        new THREE.Mesh(merge([
          part(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 5), [-0.2, 1.65, 0], 1, [0, 0, 0.3]),
          part(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 5), [0.2, 1.65, 0], 1, [0, 0, -0.3]),
          part(orb, [-0.28, 1.9, 0], 0.08),
          part(orb, [0.28, 1.9, 0], 0.08),
        ]), green),
      );
      alienArm.add(new THREE.Mesh(merge([part(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), [0, 0.25, 0]), part(orb, [0, 0.52, 0], 0.1)]), green));
      alienArm.position.set(0.3, 0.55, 0.1);
      cockpit.add(alienArm);
      // a party hat and safety goggles: it's New Year's Eve on Mars as well
      const dress = new Bag();
      const [one, two] = [new THREE.Color(PINK), new THREE.Color(GOLD)];
      dress.add(cone(0.24, 0.62, 20), (x, y, _z, out) => out.copy(Math.floor((y + x * 0.7) / 0.13) % 2 ? one : two), [0.02, 1.76, -0.04], [0, 0, -0.1], 1, 'skin');
      dress.add(ball(0.09, 10, 8), CREAM, [0.05, 2.09, -0.04]);
      for (const x of [-1, 1]) dress.add(ring(0.2, 0.045, 22, 8), '#ff9f1c', [x * 0.2, 1.03, 0.42], [0, x * 0.3, 0], 1, 'skin');
      dress.add(ring(0.47, 0.035, 30, 6), '#ff9f1c', [0, 1.05, 0], [Math.PI / 2, 0, 0], [1, 0.96, 1]);
      cockpit.add(...dress.build(paints(c.env())));
      blower.mesh.position.set(0, 0.72, 0.44);
      cockpit.add(blower.mesh);
      // paper garlands under the edge
      const paper = new Bag();
      for (let i = 0; i < 9; i++) {
        const [p, q] = [(i / 9) * TAU, ((i + 1) / 9) * TAU];
        const mid = (p + q) / 2;
        const down = new THREE.Vector3(Math.cos(mid) * 2.75, -1.0, Math.sin(mid) * 2.75);
        paper.add(ribbon([new THREE.Vector3(Math.cos(p) * 2.95, -0.2, Math.sin(p) * 2.95), down, new THREE.Vector3(Math.cos(q) * 2.95, -0.2, Math.sin(q) * 2.95)], 0.2, 0, 14), PARTY[i % PARTY.length]);
        const tail = Array.from({ length: 6 }, (_, k) => new THREE.Vector3(Math.cos(p) * 2.95 + Math.sin(k * 1.6) * 0.1, -0.25 - k * 0.3, Math.sin(p) * 2.95 + Math.cos(k * 1.6) * 0.1));
        paper.add(ribbon(tail, 0.13, 0.5, 18), PARTY[(i + 2) % PARTY.length]);
      }
      saucer.add(...paper.build(paints(c.env())));
      const dome = new THREE.Mesh(
        new THREE.SphereGeometry(1.35, 32, 16, 0, TAU, 0, Math.PI / 2),
        new THREE.MeshStandardMaterial({ color: '#a8ecff', transparent: true, opacity: 0.35, roughness: 0.05, metalness: 0.1, envMap: c.env(), emissive: '#1d6f8a', emissiveIntensity: 0.4, depthWrite: false }),
      );
      dome.position.y = 0.4;
      dome.renderOrder = 2;
      cockpit.add(dome);
      g.add(saucer, cockpit);
      return g;
    },
    update(dt, a, c) {
      const t = c.time;
      // hop to the next spot now and then
      hop -= dt;
      if (hop <= 0 && a >= 1) {
        hop = rand(7, 11);
        from.copy(SPOTS[si]);
        si = (si + 1) % SPOTS.length;
        to.copy(SPOTS[si]);
        hopT = 0;
      }
      hopT = Math.min(1, hopT + dt / 0.7);
      spot.lerpVectors(from, to, smooth(hopT));
      spot.add(UFO_AT);
      spot.x += Math.sin(t * 0.6) * 0.6;
      spot.y += Math.sin(t * 1.1) * 0.35;
      // it zooms in from far away, in a curve
      const e = smooth(stage(a, 0, 1));
      g.position.lerpVectors(far, spot, e);
      g.position.y += Math.sin(e * Math.PI) * 25;
      g.visible = a > 0.001;
      saucer.rotation.y += dt * (1.2 + (1 - e) * 6);
      const lean = (1 - e) * 0.5 + (hopT < 1 ? Math.sin(hopT * Math.PI) * 0.25 : 0);
      g.rotation.set(Math.cos(t * 0.7) * 0.06, 0, Math.sin(t * 0.9) * 0.08 - lean);
      // the pilot looks at the board camera and waves
      cockpit.rotation.y = Math.atan2(BOARD_CAM.x - g.position.x, BOARD_CAM.z - g.position.z);
      alienArm.rotation.z = -0.5 - Math.max(0, Math.sin(t * 0.8)) * (0.6 + 0.4 * Math.sin(t * 7));
      // toot!
      toot = toot <= 0 ? rand(4, 7) : toot - dt;
      blower.set(smooth(Math.max(0, 1 - Math.abs(toot - 0.8) / 0.8)));
      if (lights) {
        // one bright light strolling round the rim
        const lead = (t * 3) % NL;
        for (let i = 0; i < NL; i++) {
          const d = Math.abs(i - lead);
          const head = Math.max(0, 1 - Math.min(d, NL - d) / 2);
          lights.setColorAt(i, col.copy(palette[i % palette.length]).multiplyScalar(0.55 + 0.9 * head));
        }
        lights.instanceColor!.needsUpdate = true;
      }
    },
  };
}

// ───────────────────────────── Kæmperaketten ─────────────────────────────

/** Seconds from ignition until it bursts high up in the sky. */
export const ROCKET_FLIGHT = 4.4;
const LIFT = 1.3;
const ROCKET_H = 30;

function rocketTexture(): THREE.CanvasTexture {
  // u goes round the rocket (the middle faces the board), v goes from the bottom to the tip
  return canvasTexture(512, 1024, (ctx) => {
    const paper = ctx.createLinearGradient(0, 300, 0, 1024);
    paper.addColorStop(0, '#3348c8');
    paper.addColorStop(1, NIGHT);
    ctx.fillStyle = paper;
    ctx.fillRect(0, 0, 512, 1024);
    // the nose in stripes, like a party hat
    for (let i = -8; i < 12; i++) {
      ctx.fillStyle = i % 2 ? PINK : CREAM;
      ctx.beginPath();
      ctx.moveTo(0, i * 64);
      ctx.lineTo(512, i * 64 - 128);
      ctx.lineTo(512, i * 64 - 64);
      ctx.lineTo(0, i * 64 + 64);
      ctx.fill();
    }
    ctx.fillStyle = paper;
    ctx.fillRect(0, 300, 512, 724);
    // stars, but not where the year is
    ctx.fillStyle = GOLD;
    for (let i = 0; i < 60; i++) {
      const [x, y, r] = [(i * 197) % 512, 350 + ((i * 131) % 500), 5 + (i % 4) * 3];
      if (Math.abs(x - 256) < 78) continue;
      ctx.beginPath();
      for (let k = 0; k < 10; k++) ctx.lineTo(x + Math.sin(k * 0.628) * r * (k % 2 ? 0.45 : 1), y - Math.cos(k * 0.628) * r * (k % 2 ? 0.45 : 1));
      ctx.fill();
    }
    ctx.fillStyle = PINK;
    ctx.fillRect(0, 880, 512, 144);
    ctx.fillStyle = GOLD;
    ctx.fillRect(0, 294, 512, 22);
    ctx.fillRect(0, 866, 512, 18);
    ctx.fillStyle = '#ffe9a8';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 92px ${FONT}`;
    ['2', '0', '2', '7'].forEach((ch, i) => ctx.fillText(ch, 256, 560 + i * 82));
  });
}

export function giantRocket(): Effect {
  const g = new THREE.Group();
  g.position.copy(ROCKET_AT);
  faceBoard(g, ROCKET_AT);
  const pad = new THREE.Group();
  const gantry = new THREE.Group();
  const rocket = new THREE.Group();
  const flame = new THREE.Group();
  const smoke = new Puffs(48, '#d6dcf2', 0.7);
  let stands: THREE.Group | null = null;
  const beacon = glowSprite('#ff3b3b', 2.2, 0.8);
  const tmp = new THREE.Vector3();
  const vel = new THREE.Vector3();
  /** -1: waiting on the pad; then seconds since ignition. */
  let flight = -1;
  let gone = false;
  let vent = 0;
  return {
    id: 'rocket',
    look: lookAt(new THREE.Vector3(ROCKET_AT.x, 17, ROCKET_AT.z), [12, 21, 24]),
    build(c) {
      const concrete = std('#8d93a8', { roughness: 0.9, emissive: '#1c2030', emissiveIntensity: 0.6 });
      const pink = std(PINK, { roughness: 0.4, metalness: 0.2, emissive: '#4a0f2c', emissiveIntensity: 0.7 });
      const steel = std('#3a3f52', { metalness: 0.7, roughness: 0.35, envMap: c.env() });
      const orange = std('#e8b04a', { roughness: 0.5, metalness: 0.3, emissive: '#3c2a08', emissiveIntensity: 0.6 });
      pad.add(new THREE.Mesh(part(new THREE.CylinderGeometry(6, 6.6, 1.2, 40), [0, 0.6, 0]), concrete));
      // the rocket: midnight blue paper with gold stars, a striped nose, fins and portholes
      const v2 = (r: number, y: number) => new THREE.Vector2(r, y);
      const shape = [v2(0.01, 0.8), v2(2.0, 0.8), v2(2.6, 1.6), v2(3.0, 3.0), v2(3.1, 6), v2(3.1, 18), v2(2.9, 21), v2(2.4, 24), v2(1.6, 27), v2(0.8, 29), v2(0.01, ROCKET_H)];
      const tex = rocketTexture();
      rocket.add(new THREE.Mesh(new THREE.LatheGeometry(shape, 40, Math.PI, TAU), std('#ffffff', { map: tex, roughness: 0.35, metalness: 0.15, envMap: c.env(), envMapIntensity: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.14 })));
      rocket.add(new THREE.Mesh(part(new THREE.CylinderGeometry(1.5, 2.3, 1.6, 28, 1, true), [0, 0.2, 0]), steel));
      const fin = new THREE.Shape();
      fin.moveTo(0, 8);
      fin.lineTo(0, 0.8);
      fin.lineTo(3.2, -1.2);
      fin.quadraticCurveTo(3.6, 1.5, 2.9, 3.6);
      fin.closePath();
      const finGeo = new THREE.ExtrudeGeometry(fin, { depth: 0.4, bevelEnabled: true, bevelThickness: 0.1, bevelSize: 0.1, bevelSegments: 2 }).translate(2.7, 0, -0.2);
      rocket.add(new THREE.Mesh(merge([0, 1, 2, 3].map((k) => part(finGeo, [0, 0, 0], 1, [0, Math.PI / 4 + (k * Math.PI) / 2, 0]))), pink));
      // … and the stick every proper New Year's rocket has
      const stick = new Bag();
      stick.add(cyl(0.3, 0.3, 25, 12), '#dfb77c', [3.55, 9.2, -0.4]);
      for (const y of [7.4, 18]) stick.add(ring(3.42, 0.17, 44, 8), GOLD, [0.14, y, -0.05], [Math.PI / 2, 0, 0], [1.04, 1, 1.6], 'metal');
      rocket.add(...stick.build(paints(c.env())));
      const glass = new THREE.MeshBasicMaterial({ color: new THREE.Color(0.35, 0.95, 1.25) });
      const gold = std('#ffcf4a', { metalness: 0.85, roughness: 0.3, envMap: c.env(), emissive: '#5a3a00', emissiveIntensity: 0.5 });
      for (const y of [17, 13]) {
        const glassDisc = new THREE.Mesh(new THREE.CircleGeometry(0.72, 28), glass);
        glassDisc.position.set(0, y, 3.13);
        const rim = new THREE.Mesh(new THREE.TorusGeometry(0.78, 0.17, 10, 28), gold);
        rim.position.set(0, y, 3.12);
        rocket.add(glassDisc, rim);
      }
      // the flame, hidden until it goes
      const fire = (r: number, h: number, color: THREE.Color) => {
        // wide at the nozzle, the tip pointing down
        const geo = new THREE.ConeGeometry(r, h, 16, 1, true).rotateX(Math.PI).translate(0, -h / 2, 0);
        return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color, transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
      };
      flame.add(fire(2.0, 9, new THREE.Color(1.6, 0.55, 0.12)), fire(1.1, 6, new THREE.Color(2.2, 1.8, 0.9)), glowSprite('#ffb347', 22, 0.9));
      flame.position.y = -0.6;
      flame.visible = false;
      rocket.add(flame);
      rocket.position.y = 1.2;
      // the launch tower next to it, with a blinking light on top
      const bars: THREE.BufferGeometry[] = [];
      const box = new THREE.BoxGeometry(1, 1, 1);
      for (const x of [-1.2, 1.2]) for (const z of [-1.2, 1.2]) bars.push(part(box, [x, 13.5, z], [0.3, 27, 0.3]));
      for (let y = 2; y < 27; y += 3) {
        bars.push(part(box, [0, y, -1.2], [2.6, 0.22, 0.22]), part(box, [0, y, 1.2], [2.6, 0.22, 0.22]));
        bars.push(part(box, [-1.2, y, 0], [0.22, 0.22, 2.6]), part(box, [1.2, y, 0], [0.22, 0.22, 2.6]));
        bars.push(part(box, [0, y + 1.5, 1.2], [0.16, 3.4, 0.16], [0, 0, 0.72]));
      }
      bars.push(part(box, [3.3, 22, 0], [4.2, 0.5, 0.8]));
      gantry.add(new THREE.Mesh(merge(bars), orange));
      beacon.position.y = 27.6;
      gantry.add(beacon);
      gantry.position.set(-7.6, 1.2, 0);
      pad.add(gantry);
      // (everybody wants to see it go, from a sensible distance)
      stands = camp(c.env(), 9, 13, 23, 12, 0.1);
      g.add(pad, rocket, smoke.group, blob(9, 0.45), stands);
      return g;
    },
    act(what) {
      if (what === 'launch' && flight < 0 && !gone) flight = 0;
    },
    update(dt, a, c) {
      const t = c.time;
      const e = smooth(stage(a, 0, 0.8));
      pad.scale.setScalar(Math.max(0.001, pop(stage(a, 0, 0.35))));
      gantry.scale.y = Math.max(0.001, pop(stage(a, 0.15, 0.5)));
      stands?.scale.setScalar(Math.max(0.001, pop(stage(a, 0.3, 0.5))));
      beacon.material.opacity = 0.8 * (Math.sin(t * 4) > 0.6 ? 1 : 0.15) * stage(a, 0.6, 0.4);
      smoke.update(dt);
      if (a <= 0) {
        // switched off: if it ever comes back, it's back on its pad
        smoke.clear();
        flight = -1;
        gone = false;
        return;
      }
      if (flight < 0) {
        // it rises up out of the launch pad, and lets off a little steam now and then
        rocket.visible = !gone;
        rocket.position.set(0, 1.2 - (1 - e) * (ROCKET_H + 2), 0);
        vent -= dt;
        if (vent <= 0 && e >= 1) {
          vent = rand(0.9, 1.6);
          const s = Math.random() < 0.5 ? -1 : 1;
          smoke.emit(tmp.set(s * 3.4, 1.6, 1.5), vel.set(s * 1.6, 0.9, 0.4), 1.4, 2.2, 0.7);
        }
        return;
      }
      // LIFT-OFF: it rumbles on the pad in a cloud of smoke, then climbs faster and faster
      flight += dt;
      flame.visible = !gone;
      const fl = Math.min(1, flight / 0.6);
      flame.scale.set(fl * (1 + Math.sin(t * 50) * 0.08), fl * (1 + Math.sin(t * 37) * 0.15), fl * (1 + Math.sin(t * 50) * 0.08));
      const up = flight < LIFT ? 0 : 7 * (flight - LIFT) ** 2;
      rocket.position.set(flight < LIFT + 0.8 ? Math.sin(t * 60) * 0.08 : 0, 1.2 + up, 0);
      vent -= dt;
      if (vent <= 0 && flight < 3.2 && !gone) {
        vent = 0.05;
        const an = rand(0, TAU);
        smoke.emit(tmp.set(Math.cos(an) * 2.5, rocket.position.y + 0.5, Math.sin(an) * 2.5), vel.set(Math.cos(an) * rand(6, 11), rand(0, 1.5), Math.sin(an) * rand(6, 11)), rand(3, 5), rand(2.5, 3.5), 0.5);
      }
      if (!gone && flight >= ROCKET_FLIGHT) {
        // BOOM: one giant burst and a crown of smaller ones
        gone = true;
        rocket.visible = false;
        flame.visible = false;
        const top = rocket.getWorldPosition(new THREE.Vector3()).add(new THREE.Vector3(0, ROCKET_H * 0.5, 0));
        const fw = c.world.fireworks;
        // (big, but not so big that it fills the launch camera's view: it's about 150 away)
        fw.burst(top, { size: 3, shape: 'peony', colors: ['#ffd23f', '#ff4d8d', '#3ddcff'], flash: 0.3 });
        for (let i = 0; i < 6; i++) {
          const an = (i / 6) * TAU;
          fw.burst(top.clone().add(new THREE.Vector3(Math.cos(an) * 34, Math.sin(an) * 22, 0)), { size: 1.3, colors: [PARTY[i % PARTY.length], PARTY[(i + 2) % PARTY.length]], flash: 0 });
        }
      }
    },
  };
}
