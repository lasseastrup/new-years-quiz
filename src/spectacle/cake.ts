import * as THREE from 'three';
import { CREAM, FONT, GOLD, PARTY, PINK, Puffs, Sparks, blob, canvasTexture, glowSprite, lookAt, merge, paints, part, pop, smooth, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { surface } from '../engine/gfx/surface.ts';
import { ease, rand } from '../engine/util.ts';
import { ball, Bag, cone, cyl, taper, turned } from '../figures/shapes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The New Year cake: a kransekage as tall as a house, ring upon ring of almond
//  and icing with a sparkler on top. (Somebody has taken a bite of it.) And the
//  train that goes round it.
// ─────────────────────────────────────────────────────────────────────────────

export const CAKE_AT = new THREE.Vector3(-29, 0, -21);

const TAU = Math.PI * 2;

// ───────────────────────────── Kransekage ─────────────────────────────

const RINGS = 15;
const BASE_Y = 0.62;
const RISE = 0.82;
const TUBE = 0.56;
const CAKE_TOP = BASE_Y + RINGS * RISE;
const ringR = (i: number): number => 5.3 - (i / (RINGS - 1)) * 4.55;
const ringY = (i: number): number => BASE_Y + 0.42 + i * RISE;
/** The ring somebody has had a go at, and how much of it is gone (radians). */
const BITTEN = 2;
const BITE = 0.5;
/** Which way the board is, seen from the cake (0 = along +x, π/2 = along +z). */
const FRONT = Math.atan2(21.5 - CAKE_AT.z, -CAKE_AT.x);

/** One ring: almond that's golden at the sides and toasted on top, with icing in a zigzag. */
function almondRing(i: number, bag: Bag, y: number): void {
  const R = ringR(i);
  const gone = i === BITTEN ? BITE : 0;
  const from = FRONT + 0.16 + gone / 2;
  const light = new THREE.Color('#f7cf8c');
  const mid = new THREE.Color('#e6a656');
  const dark = new THREE.Color('#b26a2c');
  const n = (x: number, yy: number, z: number) => Math.sin(x * 2.3 + i * 5) * Math.cos(z * 2.1 - i) * 0.5 + Math.sin(x * 5.1 + yy * 4 + z * 4.3) * 0.3;
  const geo = new THREE.TorusGeometry(R, TUBE, 11, Math.round(22 + R * 7), TAU - gone);
  geo.rotateX(Math.PI / 2);
  bag.add(geo, (x, yy, z, out) => {
    const up = (yy - y) / (TUBE * 0.86);
    const k = n(x, yy, z);
    out.copy(mid).lerp(light, THREE.MathUtils.smoothstep(-up * 0.7 + k * 0.4, -0.2, 0.9)).lerp(dark, THREE.MathUtils.smoothstep(up + k * 0.35, 0.45, 1.25) * 0.75);
  }, [0, y, 0], [0, -from, 0], [1, 0.86, 1]);
  // (where it's been bitten one sees what's inside: more cake, and the dark on the other side of it)
  if (gone) bag.add(cyl(R - 0.3, R - 0.42, 0.95, 40), '#6b3d1a', [0, y, 0]);
  if (gone) for (const s of [0, 1]) {
    const an = from + (s ? 0.02 : TAU - gone - 0.02);
    for (const [dx, dy, r] of [[0, 0, 0.5], [0.2, 0.16, 0.26], [-0.22, -0.1, 0.28]]) bag.add(ball(r, 14, 10), '#fff0cf', [Math.cos(an) * (R + dx), y + dy, Math.sin(an) * (R + dx)], [0, -an, 0], [1, 0.9, 0.34]);
  }
  // the icing runs from the inside of the ring to the outside and back
  const zig = Math.max(5, Math.round(R * 3.6));
  const all = TAU - gone;
  const N = zig * 6;
  const pts: THREE.Vector3[] = [];
  for (let k = 0; k <= N; k++) {
    const u = k / N;
    const an = from + 0.03 + u * (all - 0.06);
    const psi = 0.42 + Math.sin(u * zig * TAU) * 0.86;
    const r = R + Math.sin(psi) * (TUBE + 0.03);
    pts.push(new THREE.Vector3(Math.cos(an) * r, y + Math.cos(psi) * (TUBE * 0.86 + 0.03), Math.sin(an) * r));
  }
  const line = new THREE.CatmullRomCurve3(pts);
  line.arcLengthDivisions = N * 3;
  bag.add(new THREE.TubeGeometry(line, N, 0.085, 4), '#fffaf0', [0, 0, 0], [0, 0, 0], 1, 'skin');
}

export function kransekage(): Effect {
  const g = new THREE.Group();
  g.position.copy(CAKE_AT);
  /** The rings one by one while they arrive, and then all of them in one piece. */
  const loose: THREE.Group[] = [];
  const whole = new THREE.Group();
  const plate = new THREE.Group();
  const top = new THREE.Group();
  const shadow = blob(8.4, 0.55);
  const sparks = new Sparks(90, { reach: 2.3, life: 0.7, size: 0.19, fall: 1.2 });
  const shine = glowSprite('#ffc46b', 5, 0);
  const crumbs = new THREE.Group();
  const flags: { an: number; i: number; ph: number; at: number }[] = [];
  let cloths: THREE.InstancedMesh | null = null;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler(0, 0, 0, 'YZX');
  const p = new THREE.Vector3();
  const sc = new THREE.Vector3();
  return {
    id: 'kransekage',
    look: lookAt(new THREE.Vector3(CAKE_AT.x + 1.5, 6.9, CAKE_AT.z), [CAKE_AT.x + 13.5, 7.4, CAKE_AT.z + 25]),
    build(c) {
      const lacquer = paints(c.env());
      const almond = surface(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), { grain: 'plaster', size: 1.8, bump: 0.5, tint: 0.4, rim: '#ffe2b0', rimK: 0.22, wrap: 0.18 });
      const of = (kind: Parameters<typeof lacquer>[0]) => (kind === 'cloth' ? almond : lacquer(kind));
      const all = new Bag();
      for (let i = 0; i < RINGS; i++) {
        const one = new Bag();
        almondRing(i, one, 0);
        const r = new THREE.Group();
        r.add(...one.build(of));
        loose.push(r);
        g.add(r);
        almondRing(i, all, ringY(i));
      }
      whole.add(...all.build(of));
      // a silver-white cake board with a gold edge
      const b = new Bag();
      b.add(turned([[0, 0.3], [6.3, 0.3], [6.55, 0.22], [6.55, 0.06], [6.2, 0], [0, 0]], 64), CREAM, [0, 0.16, 0], [0, 0, 0], 1, 'skin');
      b.add(turned([[6.45, 0.38], [6.72, 0.3], [6.75, 0.14], [6.6, 0.06]], 64), GOLD, [0, 0.12, 0], [0, 0, 0], 1, 'metal');
      plate.add(...b.build(lacquer));
      // crumbs lead away from the bite
      const cr = new Bag();
      for (let i = 0; i < 26; i++) {
        const an = FRONT + 0.16 + rand(-0.3, 0.3);
        const r = 6.6 + rand(0, 3.6);
        cr.add(ball(rand(0.08, 0.24), 7, 5), i % 3 ? '#f2c178' : '#fffaf0', [Math.cos(an) * r, 0.1, Math.sin(an) * r], [rand(0, 3), rand(0, 3), 0], [1, 0.7, 1]);
      }
      crumbs.add(...cr.build(lacquer));
      // little Danish flags on sticks, all the way up
      const f = new Bag();
      f.add(cyl(0.045, 0.035, 1.9, 6), '#e9cfa0', [0, 0.95, 0]);
      f.add(ball(0.08, 8, 6), GOLD, [0, 1.93, 0]);
      f.add(new THREE.BoxGeometry(1.22, 0.9, 0.03), '#ffffff', [0.63, 1.4, 0]);
      for (const [x, w] of [[0.2, 0.34], [0.89, 0.7]]) for (const y of [-1, 1]) f.add(new THREE.BoxGeometry(w, 0.36, 0.045), '#ff2036', [x, 1.4 + y * 0.27, 0]);
      for (let i = 1; i < RINGS - 1; i++) {
        const n = i < 5 ? 2 : 1;
        for (let k = 0; k < n; k++) flags.push({ i, an: FRONT + (((i * 0.79 + k * 1.31) % 2.5) - 1.25) * 1.02, ph: rand(0, 6), at: 0.68 + (i / RINGS) * 0.2 });
      }
      const [cloth] = f.build(lacquer);
      cloths = new THREE.InstancedMesh(cloth.geometry, cloth.material, flags.length);
      cloths.frustumCulled = false;
      // the sparkler
      const w = new Bag();
      w.add(cyl(0.05, 0.05, 1.5, 8), '#c9d2e6', [0, 0.75, 0], [0, 0, 0], 1, 'metal');
      w.add(taper([[0, 1.3, 0], [0, 2.0, 0], [0, 2.5, 0]], [0.11, 0.12, 0.08], 8, 8), '#6a6470', [0, 0, 0]);
      top.add(...w.build(lacquer), sparks.points, shine);
      sparks.points.position.y = shine.position.y = 2.45;
      top.position.y = CAKE_TOP - 0.35;
      g.add(shadow, plate, whole, crumbs, cloths, top);
      return g;
    },
    update(_dt, a, c) {
      const t = c.time;
      shadow.material.opacity = 0.55 * stage(a, 0, 0.2);
      plate.scale.setScalar(Math.max(0.001, pop(stage(a, 0, 0.18))));
      // ring by ring from above; every landing gives the pile a little nudge
      const done = a >= 0.82;
      whole.visible = done;
      let nudge = 0;
      loose.forEach((r, i) => {
        const from = 0.08 + i * 0.036;
        const k = stage(a, from, 0.17);
        r.visible = !done && k > 0;
        if (k >= 1) nudge = Math.max(nudge, 1 - (a - from - 0.17) / 0.06);
        const flat = k >= 1 ? 0.12 * Math.sin(Math.min(1, (a - from - 0.17) / 0.09) * Math.PI) : 0;
        r.position.set(0, ringY(i) + (1 - ease.inQuad(k)) * 11, 0);
        r.scale.set(1 + flat * 0.4, 1 - flat, 1 + flat * 0.4);
      });
      const sway = 0.012 * Math.max(0, nudge) + 0.004;
      const lean = Math.sin(t * 1.2) * sway;
      whole.rotation.z = lean;
      top.rotation.z = lean;
      const s = pop(stage(a, 0.72, 0.14));
      top.scale.setScalar(Math.max(0.001, s));
      top.visible = s > 0;
      crumbs.visible = a > 0.4;
      if (cloths) {
        const yaw = Math.PI / 2 - FRONT;
        flags.forEach((f, i) => {
          const k = pop(stage(a, f.at, 0.12));
          const R = ringR(f.i) + TUBE * 0.55;
          // they stick out to the sides, and flutter
          const out = Math.sin(FRONT - f.an);
          p.set(Math.cos(f.an) * R, ringY(f.i) + 0.12, Math.sin(f.an) * R);
          e.set(0.22, yaw + Math.sin(t * 1.7 + f.ph) * 0.2, -out * 0.62 + Math.sin(t * 2.3 + f.ph) * 0.03);
          cloths!.setMatrixAt(i, m.compose(p, q.setFromEuler(e), sc.setScalar(Math.max(0.0001, k * (1.05 - f.i * 0.02)))));
        });
        cloths.instanceMatrix.needsUpdate = true;
      }
      const lit = stage(a, 0.84, 0.1);
      sparks.burn(lit, c);
      shine.material.opacity = lit * (0.42 + Math.sin(t * 3.1) * 0.05) * c.glow;
    },
  };
}

// ───────────────────────────── Nytårstoget ─────────────────────────────

const TRACK_R = 8.8;
/** Wheel centre height (they sit on the rails). */
const WY = 0.66;

function signTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = CREAM;
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = PINK;
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, 494, 238);
    ctx.fillStyle = '#1f3c88';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 46px ${FONT}`;
    ctx.fillText('NÆSTE STOP', 256, 70);
    ctx.fillStyle = PINK;
    ctx.font = `700 120px ${FONT}`;
    ctx.fillText('2027', 256, 168);
  });
}

export function train(): Effect {
  const g = new THREE.Group();
  g.position.copy(CAKE_AT);
  const track = new THREE.Group();
  const cars: THREE.Group[] = [];
  /** How far behind the engine each car rides (along the track). */
  const behind = [0, 3.35, 6.3, 9.25];
  const smoke = new Puffs(14, '#e9eeff', 0.6);
  const chimney = new THREE.Vector3();
  const rise = new THREE.Vector3();
  const hat = new THREE.Group();
  let travelled = 3;
  let puffT = 0;
  /** The hat on the chimney: how high it is, and how fast it moves. */
  let hatY = 0;
  let hatV = 0;
  return {
    id: 'train',
    look: lookAt(new THREE.Vector3(CAKE_AT.x + 4.6, 2.4, CAKE_AT.z + 5.5), [CAKE_AT.x + 9.5, 5.2, CAKE_AT.z + 19.5]),
    build(c) {
      // the track: two rails on sleepers, round the tree
      const steel = std('#aab4c8', { metalness: 0.8, roughness: 0.3, envMap: c.env(), emissive: '#202838', emissiveIntensity: 0.4 });
      for (const r of [TRACK_R - 0.5, TRACK_R + 0.5]) {
        const rail = new THREE.Mesh(new THREE.TorusGeometry(r, 0.07, 6, 180), steel);
        rail.rotation.x = Math.PI / 2;
        rail.position.y = 0.2;
        track.add(rail);
      }
      const N = 72;
      const sleepers = new THREE.InstancedMesh(new THREE.BoxGeometry(0.32, 0.12, 1.6), std('#6b4a2e', { roughness: 0.95, emissive: '#1d1208', emissiveIntensity: 0.5 }), N);
      const m4 = new THREE.Matrix4();
      const q = new THREE.Quaternion();
      const up = new THREE.Vector3(0, 1, 0);
      for (let i = 0; i < N; i++) {
        const an = (i / N) * TAU;
        q.setFromAxisAngle(up, Math.PI / 2 - an);
        sleepers.setMatrixAt(i, m4.compose(new THREE.Vector3(Math.cos(an) * TRACK_R, 0.08, Math.sin(an) * TRACK_R), q, new THREE.Vector3(1, 1, 1)));
      }
      track.add(sleepers);

      const pink = std(PINK, { roughness: 0.4, metalness: 0.15, envMap: c.env(), envMapIntensity: 0.5, emissive: '#4a0f2c', emissiveIntensity: 0.6 });
      const navy = std('#2f49c8', { roughness: 0.3, metalness: 0.35, envMap: c.env(), emissive: '#0c1648', emissiveIntensity: 0.7 });
      const black = std('#1c1d24', { roughness: 0.5, metalness: 0.4, emissive: '#08080e', emissiveIntensity: 0.5 });
      const gold = std('#ffcf4a', { roughness: 0.3, metalness: 0.8, envMap: c.env(), emissive: '#5a3a00', emissiveIntensity: 0.4 });
      const lit = new THREE.MeshBasicMaterial({ color: new THREE.Color(1.5, 1.15, 0.6) });
      const wheel = new THREE.CylinderGeometry(0.4, 0.4, 0.16, 18);
      wheel.rotateX(Math.PI / 2);
      const box = new THREE.BoxGeometry(1, 1, 1);
      const wheels = (xs: number[]) => merge(xs.flatMap((x) => [part(wheel, [x, WY, -0.5]), part(wheel, [x, WY, 0.5])]));

      // the engine (built facing +x, the way it drives)
      const loco = new THREE.Group();
      const boilerGeo = new THREE.CylinderGeometry(0.62, 0.62, 2.1, 22);
      boilerGeo.rotateZ(Math.PI / 2);
      const band = new THREE.TorusGeometry(0.64, 0.05, 6, 24);
      band.rotateY(Math.PI / 2);
      loco.add(
        new THREE.Mesh(wheels([-1.0, 0.05, 1.05]), pink),
        new THREE.Mesh(merge([
          part(box, [0, WY + 0.25, 0], [3.3, 0.3, 1.25]),
          part(new THREE.CylinderGeometry(0.64, 0.64, 0.3, 22), [1.65, 1.68, 0], 1, [0, 0, Math.PI / 2]),
          part(new THREE.CylinderGeometry(0.34, 0.2, 0.85, 16), [1.3, 2.62, 0]),
          part(box, [-0.95, 2.67, 0], [1.5, 0.15, 1.65]),
        ]), black),
        new THREE.Mesh(boilerGeo, navy),
        new THREE.Mesh(merge([
          part(band, [0.0, 1.68, 0]),
          part(band, [0.8, 1.68, 0]),
          part(band, [1.45, 1.68, 0]),
          part(new THREE.SphereGeometry(0.28, 14, 10), [0.45, 2.3, 0]),
          part(new THREE.TorusGeometry(0.34, 0.06, 6, 18), [1.3, 3.05, 0], 1, [Math.PI / 2, 0, 0]),
          part(new THREE.ConeGeometry(0.75, 0.8, 4).rotateY(Math.PI / 4), [1.95, 0.62, 0], [1, 1, 1.5], [0, 0, -Math.PI / 2]),
        ]), gold),
        new THREE.Mesh(merge([part(box, [-0.95, 1.85, 0], [1.2, 1.5, 1.4]), part(box, [1.72, WY + 0.27, 0], [0.15, 0.35, 1.35])]), pink),
        new THREE.Mesh(merge([
          part(box, [-0.85, 2.15, 0], [0.55, 0.5, 1.46]),
          part(new THREE.CylinderGeometry(0.17, 0.17, 0.2, 12), [1.85, 2.15, 0], 1, [0, 0, Math.PI / 2]),
        ]), lit),
      );
      const lamp = glowSprite('#ffd9a0', 1.8, 0.5);
      lamp.position.set(2.0, 2.15, 0);
      loco.add(lamp);
      loco.position.y = 0.12;
      cars.push(loco);

      // the chimney has dressed up as well (see update())
      const hatBag = new Bag();
      const bands = [new THREE.Color(PINK), new THREE.Color(CREAM)];
      hatBag.add(cone(0.46, 1.05, 24), (x, y, _z, out) => out.copy(bands[Math.abs(Math.floor((y + x * 0.6) / 0.2)) % 2]), [0, 0.52, 0], [0, 0, 0], 1, 'skin');
      hatBag.add(ball(0.17, 14, 10), GOLD, [0, 1.1, 0]);
      hat.add(...hatBag.build(paints(c.env())));
      loco.add(hat);

      // three wagons: rockets, table bombs with a heap of party hats, and a sign for where it's going
      const sign = std('#ffffff', { map: signTexture(), roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.25 });
      sign.emissiveMap = sign.map;
      const white = std('#ffffff', { roughness: 0.6 });
      [GOLD, '#3ddcff', '#8a4dff'].forEach((color, i) => {
        const w = new THREE.Group();
        w.add(
          new THREE.Mesh(wheels([-0.8, 0.8]), pink),
          new THREE.Mesh(part(box, [0, WY + 0.22, 0], [2.5, 0.25, 1.2]), black),
          new THREE.Mesh(part(box, [0, 1.45, 0], [2.4, 0.85, 1.2]), std(color, { roughness: 0.45, emissive: color, emissiveIntensity: 0.15 })),
          new THREE.Mesh(part(box, [0, 1.9, 0], [2.5, 0.1, 1.3]), gold),
        );
        const load = new Bag();
        if (i === 0) {
          for (let k = 0; k < 6; k++) {
            const [x, z] = [-0.85 + (k % 3) * 0.8 + (k > 2 ? 0.2 : 0), k > 2 ? 0.28 : -0.25];
            const lean = (k - 2.5) * 0.045;
            const y = 2.1 + (k % 2) * 0.28;
            const cc = PARTY[k % PARTY.length];
            load.add(cyl(0.035, 0.035, 2.0, 6), '#e2c08a', [x, y - 0.3, z], [0, 0, -lean]);
            load.add(cyl(0.17, 0.17, 0.85, 16), (_x, yy, _z, out) => out.set(Math.floor((yy - y) / 0.17) % 2 ? cc : CREAM), [x + lean * 0.7, y + 0.6, z], [0, 0, -lean], 1, 'skin');
            load.add(cone(0.23, 0.4, 16), cc, [x + lean * 1.3, y + 1.22, z], [0, 0, -lean], 1, 'skin');
          }
        } else if (i === 1) {
          for (const [x, z, y, cc] of [[-0.75, 0, 2.25, PINK], [0.1, 0.22, 2.2, '#2f49c8']] as const) {
            load.add(cyl(0.34, 0.34, 0.75, 20), cc, [x, y, z], [0, 0, 0], 1, 'skin');
            for (const s of [-1, 1]) load.add(cyl(0.38, 0.38, 0.09, 20), GOLD, [x, y + s * 0.34, z], [0, 0, 0], 1, 'metal');
            load.add(taper([[x, y + 0.37, z], [x + 0.05, y + 0.55, z], [x + 0.18, y + 0.62, z]], [0.03, 0.02], 6, 6), CREAM);
          }
          for (const [x, y, z, r, cc] of [[0.75, 2.25, -0.15, -0.5, GOLD], [0.95, 2.2, 0.3, 0.35, '#8a4dff'], [0.45, 2.2, -0.35, 0.3, '#4ce0a0'], [0.72, 2.75, 0.1, -0.15, PINK]] as const) {
            load.add(cone(0.29, 0.72, 18), cc, [x, y, z], [0.1, 0, r], 1, 'skin');
            load.add(ball(0.1, 10, 8), CREAM, [x - Math.sin(r) * 0.4, y + Math.cos(r) * 0.4, z]);
          }
        } else {
          const board = new THREE.Mesh(box, [white, white, white, white, sign, sign]);
          board.scale.set(2.0, 1.0, 0.1);
          board.position.set(0, 2.6, 0);
          w.add(board, new THREE.Mesh(merge([part(box, [-0.7, 2.0, 0], [0.08, 0.4, 0.08]), part(box, [0.7, 2.0, 0], [0.08, 0.4, 0.08])]), gold));
        }
        if (i < 2) w.add(...load.build(paints(c.env())));
        w.position.y = 0.12;
        cars.push(w);
      });
      g.add(track, ...cars, smoke.group);
      return g;
    },
    update(dt, a, c) {
      track.scale.setScalar(Math.max(0.001, pop(stage(a, 0, 0.4))));
      // it pulls in and gets up to speed once the track is down
      const v = 3.2 * smooth(stage(a, 0.3, 0.7));
      travelled += v * dt;
      cars.forEach((car, i) => {
        const th = (travelled - behind[i]) / TRACK_R;
        car.position.x = Math.cos(th) * TRACK_R;
        car.position.z = Math.sin(th) * TRACK_R;
        car.rotation.y = -th - Math.PI / 2;
        car.rotation.x = Math.sin(travelled * 2.1 + i) * 0.012;
        car.scale.setScalar(Math.max(0.001, pop(stage(a, 0.25 + i * 0.07, 0.3))));
      });
      // puffs of steam from the chimney
      smoke.update(dt);
      // (every puff has to get past the hat first)
      hatV -= 9 * dt;
      hatY += hatV * dt;
      if (hatY < 0) [hatY, hatV] = [0, 0];
      hat.position.set(1.3, 3.08 + hatY, 0);
      hat.rotation.z = -0.12 + hatY * 0.35;
      puffT -= dt * (0.3 + v / 3.2);
      if (puffT <= 0 && a > 0.4) {
        puffT = 0.62;
        hatV = 2.1;
        const loco = cars[0];
        loco.updateMatrix();
        chimney.set(1.05, 3.2, 0).applyMatrix4(loco.matrix);
        smoke.emit(chimney, rise.set(rand(-0.2, 0.2), rand(1.3, 1.8), rand(-0.2, 0.2)), 0.7, 2.4, 0.5);
      }
      if (a <= 0) smoke.clear();
    },
  };
}

