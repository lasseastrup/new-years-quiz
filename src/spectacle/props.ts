import * as THREE from 'three';
import { PARTY, Puffs, blob, canvasTexture, faceBoard, glowSprite, lookAt, merge, part, pop, smooth, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { ease, rand } from '../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Round 2's props on the ground round the board: a snowman and penguins to the
//  left, a big tree with a train going round it behind them, a mountain of
//  presents and a giant bottle by Kurt on the right. They glide in when they're
//  installed and then just potter about, calmly.
//  The board stands at z = 0 (about x ±9.3); Kurt hovers at x = 12, z = 1.8.
// ─────────────────────────────────────────────────────────────────────────────

export const SNOWMAN_AT = new THREE.Vector3(-15.5, 0, -4);
export const TREE_AT = new THREE.Vector3(-29, 0, -21);
export const PENGUINS_AT = new THREE.Vector3(-13.5, 0, 3);
export const PRESENTS_AT = new THREE.Vector3(16.5, 0, -1.5);
export const BOTTLE_AT = new THREE.Vector3(21, 0, -8);

const TAU = Math.PI * 2;

// ───────────────────────────── Kæmpesnemand ─────────────────────────────

export function snowman(): Effect {
  const g = new THREE.Group();
  const body = new THREE.Group();
  const head = new THREE.Group();
  const hat = new THREE.Group();
  const armR = new THREE.Group();
  const armL = new THREE.Group();
  const shadow = blob(3.6, 0.55);
  const SIZE = 0.9;
  const HAT_Y = 1.0;
  g.position.copy(SNOWMAN_AT);
  faceBoard(g, SNOWMAN_AT);
  return {
    id: 'snowman',
    look: lookAt(new THREE.Vector3(SNOWMAN_AT.x + 1.5, 4.4, SNOWMAN_AT.z), [SNOWMAN_AT.x + 8, 5.5, SNOWMAN_AT.z + 16]),
    build() {
      const snow = std('#f2f6ff', { roughness: 0.95, emissive: '#2b3766', emissiveIntensity: 0.55 });
      const coal = std('#17171f', { roughness: 0.4 });
      const red = std('#e3263b', { roughness: 0.65, emissive: '#43060f', emissiveIntensity: 0.6 });
      const ball = new THREE.SphereGeometry(1, 36, 24);
      const lump = (r: number, y: number) => {
        const m = new THREE.Mesh(ball, snow);
        m.scale.set(r, r * 0.9, r);
        m.position.y = y;
        return m;
      };
      body.add(lump(2.4, 2.16), lump(1.75, 5.35));
      // coal buttons down the front of the middle ball
      for (const y of [0.75, 0.15, -0.45]) {
        const b = new THREE.Mesh(ball, coal);
        b.scale.setScalar(0.17);
        b.position.set(0, 5.35 + y, 1.75 * Math.sqrt(1 - (y / 1.575) ** 2));
        body.add(b);
      }
      // a red scarf with a loose end
      const scarf = new THREE.Mesh(new THREE.TorusGeometry(1.12, 0.3, 12, 32), red);
      scarf.rotation.x = Math.PI / 2;
      scarf.position.y = 6.8;
      const end = new THREE.Mesh(new THREE.BoxGeometry(0.55, 1.6, 0.16), red);
      end.position.set(0.75, 6.0, 1.08);
      end.rotation.set(0.28, 0, 0.18);
      body.add(scarf, end);

      // the head: coal eyes and smile, a carrot nose, a top hat
      const onHead = (x: number, y: number, out = 0) => new THREE.Vector3(x, y, Math.sqrt(1.44 - x * x - y * y) + out);
      const skull = new THREE.Mesh(ball, snow);
      skull.scale.setScalar(1.2);
      head.add(skull);
      for (const s of [-1, 1]) {
        const e = new THREE.Mesh(ball, coal);
        e.scale.setScalar(0.14);
        e.position.copy(onHead(s * 0.42, 0.3));
        head.add(e);
      }
      for (let i = 0; i < 5; i++) {
        const x = (i / 4 - 0.5) * 1.1;
        const m = new THREE.Mesh(ball, coal);
        m.scale.setScalar(0.085);
        m.position.copy(onHead(x, -0.45 + 0.15 * (x / 0.55) ** 2));
        head.add(m);
      }
      const nose = new THREE.Mesh(new THREE.ConeGeometry(0.17, 1.15, 14), std('#ff7b1c', { roughness: 0.6, emissive: '#5a1d00', emissiveIntensity: 0.6 }));
      nose.rotation.x = Math.PI / 2; // the tip points forward
      nose.position.set(0, 0.02, 1.7);
      head.add(nose);
      const felt = std('#1b1b26', { roughness: 0.45, metalness: 0.15, emissive: '#0b0b18', emissiveIntensity: 0.5 });
      const brim = new THREE.Mesh(new THREE.CylinderGeometry(1.3, 1.3, 0.12, 32), felt);
      const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.88, 1.5, 32), felt);
      crown.position.y = 0.8;
      const band = new THREE.Mesh(new THREE.CylinderGeometry(0.9, 0.9, 0.3, 32), red);
      band.position.y = 0.22;
      hat.add(brim, crown, band);
      hat.rotation.z = -0.16;
      head.add(hat);
      head.position.y = 7.75;
      body.add(head);

      // stick arms, with twigs
      const wood = std('#5e3b1e', { roughness: 0.9, emissive: '#1a0d04', emissiveIntensity: 0.5 });
      const stick = merge([
        part(new THREE.CylinderGeometry(0.06, 0.1, 2.8, 6), [0, 1.4, 0]),
        part(new THREE.CylinderGeometry(0.035, 0.05, 0.8, 5), [0.26, 2.3, 0], 1, [0, 0, -0.7]),
        part(new THREE.CylinderGeometry(0.035, 0.05, 0.7, 5), [-0.21, 2.62, 0], 1, [0, 0, 0.65]),
      ]);
      for (const [arm, s] of [[armR, 1], [armL, -1]] as const) {
        arm.add(new THREE.Mesh(stick, wood));
        arm.position.set(s * 1.55, 5.75, 0);
        body.add(arm);
      }
      g.add(shadow, body);
      return g;
    },
    update(_dt, a, c) {
      // it grows up out of the snow, then the hat lands on top
      const e = pop(stage(a, 0, 0.7));
      const wide = SIZE * (0.55 + 0.45 * e);
      body.scale.set(wide, Math.max(0.001, SIZE * e), wide);
      shadow.material.opacity = 0.55 * stage(a, 0, 0.4);
      const h = stage(a, 0.5, 0.5);
      hat.visible = h > 0;
      hat.position.y = HAT_Y + (1 - ease.outBounce(h)) * 5 + c.beat * 0.08 * h;
      const t = c.time;
      body.rotation.z = Math.sin(t * 0.9) * 0.02;
      head.rotation.set(Math.sin(t * 0.7) * 0.04, Math.sin(t * 0.45) * 0.18, Math.sin(t * 1.2 + 1) * 0.05);
      // waves at the board now and then
      const wave = Math.max(0, Math.sin(t * 0.55));
      armR.rotation.z = -0.75 - wave * (0.25 + 0.3 * Math.sin(t * 7));
      armL.rotation.z = 1.85 + Math.sin(t * 0.8) * 0.06;
    },
  };
}

// ───────────────────────────── Nytårstræ ─────────────────────────────

/** The tiers of branches: radius, height, base height. */
const TIERS: [number, number, number][] = [
  [6.2, 5.0, 1.7],
  [5.2, 4.5, 4.3],
  [4.2, 4.0, 6.9],
  [3.1, 3.5, 9.3],
  [2.0, 3.0, 11.5],
];
const TREE_TOP = 14.5;

/** The tree's outline: its radius at height `y`. */
function treeRadius(y: number): number {
  let r = 0;
  for (const [R, h, b] of TIERS) if (y >= b && y <= b + h) r = Math.max(r, R * (1 - (y - b) / h));
  return r;
}

export function tree(): Effect {
  const g = new THREE.Group();
  g.position.copy(TREE_AT);
  const tiers: THREE.Mesh[] = [];
  const star = new THREE.Group();
  const trunk = new THREE.Group();
  const shadow = blob(7.5, 0.5);
  let baubles: THREE.InstancedMesh | null = null;
  const spots: THREE.Vector3[] = [];
  let bulbs: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  const bulbCol: THREE.Color[] = [];
  const seeds: number[] = [];
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const col = new THREE.Color();
  return {
    id: 'tree',
    look: lookAt(new THREE.Vector3(TREE_AT.x + 1, 7.5, TREE_AT.z), [TREE_AT.x + 13, 7, TREE_AT.z + 30]),
    build(c) {
      const green = std('#1f7a43', { roughness: 0.85, flatShading: true, emissive: '#06331b', emissiveIntensity: 0.7, side: THREE.DoubleSide });
      for (const [r, h, b] of TIERS) {
        const geo = new THREE.ConeGeometry(r, h, 16, 3, true);
        geo.translate(0, h / 2, 0); // the base at 0, so it grows from there
        // a ragged lower edge: every other point droops and sticks out, the rest tucks in
        const p = geo.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          const x = p.getX(i);
          const z = p.getZ(i);
          const y = p.getY(i);
          if (y > h - 0.01) continue;
          const odd = Math.abs(Math.round(Math.atan2(z, x) / (Math.PI / 8))) % 2 === 1;
          if (y < 0.01) {
            const k = odd ? 1.1 : 0.9;
            p.setXYZ(i, x * k, odd ? -0.35 : 0.12, z * k);
          } else {
            const k = 1 + (odd ? 0.05 : -0.03);
            p.setXYZ(i, x * k, y, z * k);
          }
        }
        geo.computeVertexNormals();
        const m = new THREE.Mesh(geo, green);
        m.position.y = b;
        tiers.push(m);
        g.add(m);
      }
      trunk.add(new THREE.Mesh(new THREE.CylinderGeometry(0.75, 0.95, 2.2, 10), std('#5a3a20', { roughness: 0.95, emissive: '#1a0d04', emissiveIntensity: 0.5 })));
      trunk.children[0].position.y = 1.1;
      // a gold star on top
      const shape = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const r = i % 2 ? 0.5 : 1.15;
        const an = Math.PI / 2 + (i * Math.PI) / 5;
        if (i === 0) shape.moveTo(Math.cos(an) * r, Math.sin(an) * r);
        else shape.lineTo(Math.cos(an) * r, Math.sin(an) * r);
      }
      shape.closePath();
      const sg = new THREE.ExtrudeGeometry(shape, { depth: 0.3, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 2 });
      sg.center();
      star.add(
        new THREE.Mesh(sg, std('#ffd23f', { metalness: 0.6, roughness: 0.3, emissive: '#ffb300', emissiveIntensity: 1.0, envMap: c.env() })),
        glowSprite('#ffd98a', 5, 0.3),
      );
      star.position.y = TREE_TOP + 0.9;
      // shiny baubles along the tiers
      TIERS.forEach(([r, h, b], k) => {
        const n = [9, 8, 7, 5, 4][k];
        for (let i = 0; i < n; i++) {
          const an = (i / n) * TAU + k * 0.7;
          const y = b + 0.7;
          const rr = r * (1 - 0.7 / h) + 0.2;
          spots.push(new THREE.Vector3(Math.cos(an) * rr, y, Math.sin(an) * rr));
        }
      });
      baubles = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.38, 18, 12),
        std('#ffffff', { metalness: 0.55, roughness: 0.22, envMap: c.env(), envMapIntensity: 1.2 }),
        spots.length,
      );
      spots.forEach((_, i) => baubles!.setColorAt(i, col.set(PARTY[i % PARTY.length])));
      // a string of little lights winding up to the top
      const N = 110;
      bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.12, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), N);
      const warm = ['#ffd27a', '#ff8a5c', '#fff1c9', '#9be8ff'];
      for (let i = 0; i < N; i++) {
        const s = i / (N - 1);
        const y = 2.0 + s * (TREE_TOP - 2.6);
        const an = s * TAU * 5.5;
        const r = treeRadius(y) + 0.12;
        bulbs.setMatrixAt(i, m4.makeTranslation(Math.cos(an) * r, y, Math.sin(an) * r));
        bulbs.setColorAt(i, col.set(0, 0, 0));
        bulbCol.push(new THREE.Color(warm[i % warm.length]));
        seeds.push(Math.random());
      }
      g.add(shadow, trunk, star, baubles, bulbs);
      return g;
    },
    update(_dt, a, c) {
      const t = c.time;
      // it grows tier by tier, then the star pops out on top
      shadow.material.opacity = 0.5 * stage(a, 0, 0.3);
      trunk.scale.setScalar(Math.max(0.001, stage(a, 0, 0.25)));
      tiers.forEach((m, k) => {
        const s = pop(stage(a, 0.05 + 0.08 * k, 0.4));
        m.scale.set(s, Math.max(0.001, s), s);
      });
      star.scale.setScalar(Math.max(0.001, pop(stage(a, 0.55, 0.35))));
      star.rotation.y = t * 0.6;
      if (baubles && a < 1.001) {
        const s = pop(stage(a, 0.45, 0.35));
        baubles.visible = s > 0;
        spots.forEach((p, i) => baubles!.setMatrixAt(i, m4.compose(p, q, sc.setScalar(Math.max(0.001, s)))));
        baubles.instanceMatrix.needsUpdate = true;
      }
      // the lights come on last and twinkle softly
      if (bulbs) {
        const on = stage(a, 0.7, 0.3);
        for (let i = 0; i < bulbCol.length; i++) {
          const k = 0.5 + 0.5 * Math.sin(t * (0.7 + seeds[i] * 1.1) + seeds[i] * 20);
          bulbs.setColorAt(i, col.copy(bulbCol[i]).multiplyScalar(on * (0.45 + 0.75 * k)));
        }
        bulbs.instanceColor!.needsUpdate = true;
      }
    },
  };
}

// ───────────────────────────── Nytårstoget ─────────────────────────────

const TRACK_R = 8.8;
/** Wheel centre height (they sit on the rails). */
const WY = 0.66;

function signTexture(): THREE.CanvasTexture {
  return canvasTexture(512, 256, (ctx) => {
    ctx.fillStyle = '#fff6df';
    ctx.fillRect(0, 0, 512, 256);
    ctx.strokeStyle = '#d62839';
    ctx.lineWidth = 18;
    ctx.strokeRect(9, 9, 494, 238);
    ctx.fillStyle = '#1f3c88';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = '700 46px "Fredoka", "Baloo 2", system-ui, sans-serif';
    ctx.fillText('NÆSTE STOP', 256, 70);
    ctx.fillStyle = '#d62839';
    ctx.font = '700 120px "Fredoka", "Baloo 2", system-ui, sans-serif';
    ctx.fillText('2027', 256, 168);
  });
}

export function train(): Effect {
  const g = new THREE.Group();
  g.position.copy(TREE_AT);
  const track = new THREE.Group();
  const cars: THREE.Group[] = [];
  /** How far behind the engine each car rides (along the track). */
  const behind = [0, 3.35, 6.3, 9.25];
  const smoke = new Puffs(22, '#e9eeff', 0.6);
  const chimney = new THREE.Vector3();
  const rise = new THREE.Vector3();
  let travelled = -6;
  let puffT = 0;
  return {
    id: 'train',
    look: lookAt(new THREE.Vector3(TREE_AT.x + 1, 2.5, TREE_AT.z + 3), [TREE_AT.x + 9, 8.5, TREE_AT.z + 21]),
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

      const red = std('#d62839', { roughness: 0.45, metalness: 0.2, emissive: '#3a0610', emissiveIntensity: 0.5 });
      const navy = std('#2348a8', { roughness: 0.35, metalness: 0.35, envMap: c.env(), emissive: '#0a1430', emissiveIntensity: 0.5 });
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
        new THREE.Mesh(wheels([-1.0, 0.05, 1.05]), red),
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
        new THREE.Mesh(merge([part(box, [-0.95, 1.85, 0], [1.2, 1.5, 1.4]), part(box, [1.72, WY + 0.27, 0], [0.15, 0.35, 1.35])]), red),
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

      // three wagons: presents, snowballs and a sign for where it's going
      const sign = std('#ffffff', { map: signTexture(), roughness: 0.6, emissive: '#ffffff', emissiveIntensity: 0.25 });
      sign.emissiveMap = sign.map;
      const white = std('#ffffff', { roughness: 0.6 });
      const snow = std('#f2f6ff', { roughness: 0.95, emissive: '#2b3766', emissiveIntensity: 0.5 });
      ['#ffd23f', '#4ce0a0', '#a66bff'].forEach((color, i) => {
        const w = new THREE.Group();
        w.add(
          new THREE.Mesh(wheels([-0.8, 0.8]), red),
          new THREE.Mesh(part(box, [0, WY + 0.22, 0], [2.5, 0.25, 1.2]), black),
          new THREE.Mesh(part(box, [0, 1.45, 0], [2.4, 0.85, 1.2]), std(color, { roughness: 0.45, emissive: color, emissiveIntensity: 0.15 })),
          new THREE.Mesh(part(box, [0, 1.9, 0], [2.5, 0.1, 1.3]), gold),
        );
        if (i === 0) {
          [['#e23b4f', -0.55, 0.55], ['#3d7bff', 0.45, 0.6], ['#ff7ac8', 0.0, 0.45]].forEach(([cc, x, s], k) => {
            const p = new THREE.Mesh(box, std(cc as string, { roughness: 0.5, emissive: cc as string, emissiveIntensity: 0.15 }));
            p.scale.setScalar(s as number);
            p.position.set(x as number, 2.0 + (s as number) / 2 + (k === 2 ? 0.55 : 0), k === 2 ? 0 : 0.1);
            p.rotation.y = k * 0.5;
            w.add(p);
          });
        } else if (i === 1) {
          const balls = [[-0.6, 0.2], [0.0, -0.25], [0.6, 0.15], [-0.25, 0.1], [0.3, 0.0]];
          w.add(new THREE.Mesh(merge(balls.map(([x, z], k) => part(new THREE.SphereGeometry(0.36, 14, 10), [x, 2.15 + (k > 2 ? 0.45 : 0), z]))), snow));
        } else {
          const board = new THREE.Mesh(box, [white, white, white, white, sign, sign]);
          board.scale.set(2.0, 1.0, 0.1);
          board.position.set(0, 2.6, 0);
          w.add(board, new THREE.Mesh(merge([part(box, [-0.7, 2.0, 0], [0.08, 0.4, 0.08]), part(box, [0.7, 2.0, 0], [0.08, 0.4, 0.08])]), gold));
        }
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
      puffT -= dt * (0.3 + v / 3.2);
      if (puffT <= 0 && a > 0.4) {
        puffT = 0.32;
        const loco = cars[0];
        loco.updateMatrix();
        chimney.set(1.3, 3.15, 0).applyMatrix4(loco.matrix);
        smoke.emit(chimney, rise.set(rand(-0.2, 0.2), rand(1.3, 1.8), rand(-0.2, 0.2)), 0.7, 2.4, 0.5);
      }
      if (a <= 0) smoke.clear();
    },
  };
}

// ───────────────────────────── Pingviner ─────────────────────────────

export function penguins(): Effect {
  const g = new THREE.Group();
  g.position.copy(PENGUINS_AT);
  const birds: { root: THREE.Group; body: THREE.Group; fl: THREE.Mesh; fr: THREE.Mesh; size: number }[] = [];
  const RX = 3.2;
  const RZ = 1.6;
  let lap = 0;
  return {
    id: 'penguins',
    look: lookAt(new THREE.Vector3(PENGUINS_AT.x + 0.5, 1.2, PENGUINS_AT.z), [PENGUINS_AT.x + 4, 4.2, PENGUINS_AT.z + 10]),
    build() {
      const black = std('#1b2033', { roughness: 0.45, emissive: '#0c1024', emissiveIntensity: 0.6 });
      const white = std('#f4f6ff', { roughness: 0.6, emissive: '#2b3460', emissiveIntensity: 0.45 });
      const orange = std('#ff9a1f', { roughness: 0.5, emissive: '#5a2a00', emissiveIntensity: 0.5 });
      const eyeMat = std('#0c0c10', { roughness: 0.2 });
      const ball = new THREE.SphereGeometry(1, 24, 16);
      const dark = merge([part(ball, [0, 0.72, 0], [0.55, 0.72, 0.5]), part(ball, [0, 1.52, 0.02], 0.4)]);
      const light = merge([
        part(ball, [0, 0.68, 0.2], [0.44, 0.6, 0.36]),
        part(ball, [-0.14, 1.56, 0.3], [0.15, 0.18, 0.12]),
        part(ball, [0.14, 1.56, 0.3], [0.15, 0.18, 0.12]),
      ]);
      const eyes = merge([part(ball, [-0.13, 1.6, 0.4], 0.055), part(ball, [0.13, 1.6, 0.4], 0.055)]);
      const beak = merge([
        part(new THREE.ConeGeometry(0.1, 0.32, 10), [0, 1.47, 0.5], 1, [Math.PI / 2, 0, 0]),
        part(ball, [-0.2, 0.05, 0.22], [0.16, 0.06, 0.26]),
        part(ball, [0.2, 0.05, 0.22], [0.16, 0.06, 0.26]),
      ]);
      const flipper = part(ball, [0, -0.35, 0], [0.09, 0.4, 0.22]);
      const hatGeo = new THREE.ConeGeometry(0.2, 0.55, 14);
      hatGeo.translate(0, 0.27, 0);
      [1.15, 0.8, 1.0, 0.75, 0.95].forEach((size, i) => {
        const root = new THREE.Group();
        const body = new THREE.Group();
        body.add(new THREE.Mesh(dark, black), new THREE.Mesh(light, white), new THREE.Mesh(eyes, eyeMat), new THREE.Mesh(beak, orange));
        const fl = new THREE.Mesh(flipper, black);
        fl.position.set(-0.5, 1.05, 0);
        const fr = new THREE.Mesh(flipper, black);
        fr.position.set(0.5, 1.05, 0);
        // party hats, of course
        const color = PARTY[(i * 2) % PARTY.length];
        const hat = new THREE.Mesh(hatGeo, std(color, { roughness: 0.5, emissive: color, emissiveIntensity: 0.25 }));
        hat.position.set(0.05, 1.86, 0);
        hat.rotation.z = -0.2;
        const pom = new THREE.Mesh(ball, white);
        pom.scale.setScalar(0.09);
        pom.position.y = 0.57;
        hat.add(pom);
        body.add(fl, fr, hat);
        root.add(blob(0.7, 0.45), body);
        g.add(root);
        birds.push({ root, body, fl, fr, size });
      });
      return g;
    },
    update(dt, a, c) {
      // a conga line round and round, waddling
      lap += dt * 0.32 * smooth(stage(a, 0.3, 0.5));
      birds.forEach((b, i) => {
        const th = lap - i * 0.62;
        b.root.position.set(Math.cos(th) * RX, 0, Math.sin(th) * RZ);
        b.root.rotation.y = Math.atan2(-RX * Math.sin(th), RZ * Math.cos(th));
        b.root.scale.setScalar(Math.max(0.001, b.size * pop(stage(a, i * 0.1, 0.35))));
        const w = c.time * 7 + i * 1.3;
        b.body.rotation.z = Math.sin(w) * 0.13;
        b.body.position.y = Math.abs(Math.cos(w)) * 0.06;
        const flap = Math.abs(Math.sin(w));
        b.fl.rotation.z = -0.25 - 0.15 * flap;
        b.fr.rotation.z = 0.25 + 0.15 * flap;
      });
    },
  };
}

// ───────────────────────────── Gavebjerg ─────────────────────────────

/** [width, height, depth, x, z, bottom, turn, colour, ribbon] – a pile, bottom up. */
type Gift = [number, number, number, number, number, number, number, string, string];
const GIFTS: Gift[] = [
  [1.9, 1.5, 1.7, 0.0, 0.0, 0, 0.15, '#e23b4f', '#ffd23f'],
  [1.4, 1.1, 1.3, 1.75, 0.35, 0, -0.35, '#2f9e5b', '#ffffff'],
  [1.6, 1.7, 1.5, -1.75, 0.1, 0, 0.45, '#3d7bff', '#ffd23f'],
  [1.1, 0.9, 1.1, 0.75, 1.55, 0, 0.6, '#ffd23f', '#e23b4f'],
  [1.0, 0.8, 1.0, -0.8, 1.6, 0, -0.3, '#a66bff', '#ffffff'],
  [1.3, 1.2, 1.2, 0.3, -1.6, 0, 0.8, '#ff7ac8', '#ffffff'],
  [0.9, 0.7, 0.9, 2.55, 1.45, 0, 0.2, '#ff9f1c', '#3d7bff'],
  [1.2, 1.0, 1.1, -2.7, 1.3, 0, 0.1, '#4ce0a0', '#e23b4f'],
  [1.35, 1.1, 1.25, 0.15, 0.05, 1.5, -0.25, '#3ddcff', '#e23b4f'],
  [1.0, 0.85, 0.95, 1.7, 0.35, 1.1, 0.55, '#e23b4f', '#ffffff'],
  [1.1, 1.0, 1.0, -1.7, 0.15, 1.7, -0.6, '#ffd23f', '#2f9e5b'],
  [0.95, 0.85, 0.9, 0.25, 0.1, 2.6, 0.35, '#a66bff', '#ffd23f'],
  [0.7, 0.7, 0.7, -1.6, 0.2, 2.7, 0.9, '#ff7ac8', '#ffffff'],
  [0.6, 0.6, 0.6, 0.3, 0.15, 3.45, 0.2, '#e23b4f', '#ffd23f'],
];

export function presents(): Effect {
  const g = new THREE.Group();
  g.position.copy(PRESENTS_AT);
  faceBoard(g, PRESENTS_AT);
  const boxes: { m: THREE.Group; y: number; turn: number; at: number }[] = [];
  const shadow = blob(4.4, 0.5);
  return {
    id: 'presents',
    look: lookAt(new THREE.Vector3(PRESENTS_AT.x - 0.5, 1.9, PRESENTS_AT.z), [PRESENTS_AT.x - 5, 5, PRESENTS_AT.z + 11]),
    build() {
      const box = new THREE.BoxGeometry(1, 1, 1);
      const loop = new THREE.TorusGeometry(0.26, 0.08, 8, 20);
      const bow = merge([part(loop, [-0.2, 0.14, 0], 1, [0, 0, 0.5]), part(loop, [0.2, 0.14, 0], 1, [0, 0, -0.5]), part(new THREE.SphereGeometry(0.12, 10, 8), [0, 0.06, 0])]);
      const ribbons = new Map<string, THREE.MeshStandardMaterial>();
      const ribbon = (cc: string) => {
        let m = ribbons.get(cc);
        if (!m) {
          m = std(cc, { metalness: 0.5, roughness: 0.3, emissive: cc, emissiveIntensity: 0.15 });
          ribbons.set(cc, m);
        }
        return m;
      };
      GIFTS.forEach(([w, h, d, x, z, y, turn, color, rib], i) => {
        const p = new THREE.Group();
        const body = new THREE.Mesh(box, std(color, { roughness: 0.55, emissive: color, emissiveIntensity: 0.12 }));
        body.scale.set(w, h, d);
        body.position.y = h / 2;
        const bands = merge([
          part(box, [0, h / 2, 0], [w + 0.03, h + 0.03, 0.16]),
          part(box, [0, h / 2, 0], [0.16, h + 0.03, d + 0.03]),
          part(bow, [0, h, 0], Math.min(w, d) * 0.75),
        ]);
        p.add(body, new THREE.Mesh(bands, ribbon(rib)));
        p.position.set(x, y, z);
        p.rotation.y = turn;
        g.add(p);
        boxes.push({ m: p, y, turn, at: (i / GIFTS.length) * 0.6 });
      });
      g.add(shadow);
      return g;
    },
    update(_dt, a, c) {
      // they drop out of the sky one after the other and bounce into a pile
      shadow.material.opacity = 0.5 * stage(a, 0, 0.3);
      for (const b of boxes) {
        const k = stage(a, b.at, 0.35);
        b.m.visible = k > 0;
        b.m.position.y = b.y + (1 - ease.outBounce(k)) * 9;
        b.m.rotation.y = b.turn;
      }
      // now and then the little one on top can't sit still
      const top = boxes[boxes.length - 1];
      const ph = (c.time % 4.5) / 0.6;
      if (a >= 1 && ph < 1) {
        top.m.position.y = top.y + Math.sin(ph * Math.PI) * 0.6;
        top.m.rotation.y = top.turn + ease.inOutCubic(ph) * Math.PI * 0.5;
      }
    },
  };
}

// ───────────────────────────── Børnebobler ─────────────────────────────

function labelTexture(): THREE.CanvasTexture {
  // wraps round the bottle; the middle of the canvas faces the board
  return canvasTexture(1024, 224, (ctx) => {
    ctx.fillStyle = '#fff3d6';
    ctx.fillRect(0, 0, 1024, 224);
    ctx.fillStyle = '#d4a531';
    ctx.fillRect(0, 10, 1024, 10);
    ctx.fillRect(0, 204, 1024, 10);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillStyle = '#c8102e';
    ctx.font = '700 64px "Fredoka", "Baloo 2", system-ui, sans-serif';
    ctx.fillText('BØRNEBOBLER', 512, 96);
    ctx.fillStyle = '#8a6a1c';
    ctx.font = '600 30px "Fredoka", "Baloo 2", system-ui, sans-serif';
    ctx.fillText('★ ÅRGANG 2027 ★', 512, 160);
  });
}

export function champagne(): Effect {
  const g = new THREE.Group();
  g.position.copy(BOTTLE_AT);
  faceBoard(g, BOTTLE_AT);
  const bottle = new THREE.Group();
  const cork = new THREE.Group();
  const shadow = blob(2.4, 0.5);
  let bubbles: THREE.InstancedMesh | null = null;
  const BUB = 70;
  const bub = Array.from({ length: BUB }, () => ({ p: new THREE.Vector3(), v: new THREE.Vector3(), t: 0, life: 0, s: 0 }));
  let nextBub = 0;
  let fizz = 0;
  /** -1: in the bottle; then seconds since it popped. */
  let corkT = -1;
  const corkV = new THREE.Vector3();
  const mouth = new THREE.Vector3();
  const m4 = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const MOUTH_Y = 8.05;
  let lastA = 0;
  /** The cork comes down and lies in the snow. */
  const land = () => {
    corkT = 9;
    cork.position.y = 0.45;
    cork.rotation.set(0.3, 0.6, Math.PI / 2);
  };
  const restCork = () => {
    cork.position.set(-4.7, 0, 3.3);
    cork.scale.setScalar(1);
    land();
  };
  const spawn = (v: THREE.Vector3, life: number, s: number) => {
    const b = bub[nextBub];
    nextBub = (nextBub + 1) % BUB;
    b.p.copy(mouth);
    b.v.copy(v);
    b.t = 0;
    b.life = life;
    b.s = s;
  };
  return {
    id: 'champagne',
    look: lookAt(new THREE.Vector3(BOTTLE_AT.x - 0.5, 5, BOTTLE_AT.z), [BOTTLE_AT.x - 8, 6.5, BOTTLE_AT.z + 15]),
    build(c) {
      const v2 = (r: number, y: number) => new THREE.Vector2(r, y);
      const glass = new THREE.MeshPhysicalMaterial({
        color: '#1f6e3a', roughness: 0.12, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.1, envMap: c.env(), envMapIntensity: 1.4, emissive: '#06240f', emissiveIntensity: 0.7,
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
      // a mushroom of a cork, with a wire cage
      cork.add(new THREE.Mesh(merge([
        part(new THREE.CylinderGeometry(0.42, 0.38, 0.5, 18), [0, 0.25, 0]),
        part(new THREE.SphereGeometry(0.55, 18, 10, 0, TAU, 0, Math.PI / 2), [0, 0.48, 0], [1, 0.7, 1]),
      ]), std('#c8935a', { roughness: 0.9, emissive: '#3a2410', emissiveIntensity: 0.4 })));
      cork.position.y = MOUTH_Y - 0.1;
      bottle.add(new THREE.Mesh(new THREE.LatheGeometry(shape, 40), glass), new THREE.Mesh(new THREE.LatheGeometry(foil, 40), gold), label);
      bottle.rotation.set(0.05, 0, 0.1);
      bubbles = new THREE.InstancedMesh(
        new THREE.SphereGeometry(0.16, 12, 8),
        new THREE.MeshStandardMaterial({ color: '#fff3c4', transparent: true, opacity: 0.8, roughness: 0.05, metalness: 0.2, envMap: c.env(), emissive: '#ffe9a0', emissiveIntensity: 0.45, depthWrite: false }),
        BUB,
      );
      bubbles.frustumCulled = false;
      for (let i = 0; i < BUB; i++) bubbles.setMatrixAt(i, m4.makeScale(0, 0, 0));
      g.add(shadow, bottle, cork, bubbles);
      return g;
    },
    update(dt, a, c) {
      // it rises out of the snow …
      const e = pop(stage(a, 0, 0.55));
      bottle.scale.set(0.6 + 0.4 * e, Math.max(0.001, e), 0.6 + 0.4 * e);
      shadow.material.opacity = 0.5 * stage(a, 0, 0.3);
      bottle.updateMatrix();
      mouth.set(0, MOUTH_Y, 0).applyMatrix4(bottle.matrix);
      // … and pops its cork (or, back from a game, the cork is already lying in the snow)
      if (corkT < 0) {
        if (lastA <= 0 && a >= 1) restCork();
        else if (a > 0.6) {
          corkT = 0;
          corkV.set(-2.2, 12, 1.6);
          for (let i = 0; i < 40; i++) spawn(new THREE.Vector3(rand(-1.6, 1.6), rand(5, 10), rand(-1.6, 1.6)), rand(1.2, 1.9), rand(0.7, 1.3));
        } else {
          cork.position.copy(mouth);
          cork.rotation.copy(bottle.rotation);
          cork.scale.setScalar(Math.max(0.001, e));
        }
      }
      if (corkT >= 0 && corkT < 9) {
        corkT += dt;
        corkV.y -= 18 * dt;
        cork.position.addScaledVector(corkV, dt);
        cork.rotation.x += dt * 9;
        cork.rotation.z += dt * 4;
        if (cork.position.y < 0.45) land();
      }
      lastA = a;
      if (bubbles) bubbles.visible = a > 0;
      if (!bubbles || a <= 0) return;
      // a gentle fizz from the open bottle
      fizz -= dt;
      if (corkT >= 0 && fizz <= 0) {
        fizz = rand(0.25, 0.45);
        spawn(new THREE.Vector3(rand(-0.25, 0.25), rand(1.0, 1.6), rand(-0.25, 0.25)), rand(2.5, 3.5), rand(0.45, 0.8));
      }
      bub.forEach((b, i) => {
        if (b.t >= b.life) {
          bubbles!.setMatrixAt(i, m4.makeScale(0, 0, 0));
          return;
        }
        b.t += dt;
        b.v.y -= (b.v.y > 2.5 ? 7 : 0) * dt;
        b.p.addScaledVector(b.v, dt);
        b.p.x += Math.sin(c.time * 3 + i) * dt * 0.3;
        const k = b.t / b.life;
        const s = b.s * Math.min(1, k * 8) * (1 - k * k) * a;
        bubbles!.setMatrixAt(i, m4.compose(b.p, q, sc.setScalar(Math.max(0, s))));
      });
      bubbles.instanceMatrix.needsUpdate = true;
    },
  };
}

// ───────────────────────────── Krystal-glimmer om kuberne ─────────────────────────────

const SPARK_VERT = /* glsl */ `
  attribute float seed;
  uniform float uTime;
  uniform float uRes;
  varying float vA;
  void main() {
    vA = pow(max(0.0, sin(uTime * (1.5 + seed * 3.0) + seed * 40.0)), 8.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (8.0 + seed * 10.0) * (20.0 / -mv.z) * uRes;
    gl_Position = projectionMatrix * mv;
  }
`;
const SPARK_FRAG = /* glsl */ `
  uniform float uAmt;
  varying float vA;
  void main() {
    vec2 p = gl_PointCoord - 0.5;
    float star = max((1.0 - smoothstep(0.0, 0.08, abs(p.x))) * (1.0 - smoothstep(0.0, 0.5, abs(p.y))), (1.0 - smoothstep(0.0, 0.08, abs(p.y))) * (1.0 - smoothstep(0.0, 0.5, abs(p.x))));
    star += (1.0 - smoothstep(0.0, 0.18, length(p)));
    gl_FragColor = vec4(vec3(2.0, 2.0, 2.4) * star * vA * uAmt, 1.0);
  }
`;

/** The crystal cubes themselves are restyled by the board; this adds the glitter around them. */
export function crystalSparkles(): Effect {
  let mat: THREE.ShaderMaterial | null = null;
  return {
    id: 'crystal',
    look: { pos: [0, 8.2, 17.5], target: [0, 7.4, 0] },
    build() {
      const N = 260;
      const pos = new Float32Array(N * 3);
      const seed = new Float32Array(N);
      for (let i = 0; i < N; i++) {
        pos.set([rand(-8, 8), rand(0.5, 13), rand(-1.5, 2)], i * 3);
        seed[i] = Math.random();
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
      mat = new THREE.ShaderMaterial({
        vertexShader: SPARK_VERT,
        fragmentShader: SPARK_FRAG,
        uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uRes: { value: 1 } },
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
      mat.uniforms.uRes.value = c.pixelScale;
    },
  };
}
