import * as THREE from 'three';
import { BOARD_CAM, PARTY, Puffs, blob, boardSky, canvasTexture, faceBoard, glowSprite, lookAt, merge, part, pop, smooth, stage, std } from './common.ts';
import type { Effect } from './types.ts';
import { rand } from '../engine/util.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Round 2's big props further out: a hot-air balloon and a UFO in the sky, a
//  carousel, a Ferris wheel and a clock tower in the distance, and a giant
//  rocket behind the board that takes off at the very end of the round.
// ─────────────────────────────────────────────────────────────────────────────

export const BALLOON_AT = boardSky(-30, 14, 72);
export const CAROUSEL_AT = new THREE.Vector3(34, 0, -38);
export const WHEEL_AT = new THREE.Vector3(74, 0, -112);
export const CLOCK_AT = new THREE.Vector3(-55, 0, -85);
export const UFO_AT = boardSky(23, 17, 46);
export const ROCKET_AT = new THREE.Vector3(0, 0, -64);

const TAU = Math.PI * 2;
const FONT = '"Fredoka", "Baloo 2", system-ui, sans-serif';

/** Vertical stripes round something turned on a lathe (u goes round, v goes up). */
function stripes(colors: string[], n: number, w = 512, h = 64, extra?: (ctx: CanvasRenderingContext2D) => void): THREE.CanvasTexture {
  return canvasTexture(w, h, (ctx) => {
    for (let i = 0; i < n; i++) {
      ctx.fillStyle = colors[i % colors.length];
      ctx.fillRect(Math.floor((i * w) / n), 0, Math.ceil(w / n) + 1, h);
    }
    extra?.(ctx);
  });
}

// ───────────────────────────── Luftballon ─────────────────────────────

export function airBalloon(): Effect {
  const g = new THREE.Group();
  const craft = new THREE.Group();
  const burner = new THREE.Group();
  let envelope: THREE.MeshStandardMaterial | null = null;
  let burn = 3;
  return {
    id: 'airballoon',
    look: lookAt(BALLOON_AT.clone().add(new THREE.Vector3(0, 4, 0)), [BALLOON_AT.x + 14, BALLOON_AT.y - 1, BALLOON_AT.z + 32]),
    build() {
      // the envelope: a teardrop on a lathe, in stripes with 2027 round its belly
      const pts = new THREE.SplineCurve(
        [[0.9, 0], [1.5, 0.9], [2.7, 2.3], [3.9, 3.9], [4.8, 5.5], [5.25, 7.0], [5.35, 8.2], [5.1, 9.4], [4.4, 10.6], [3.3, 11.5], [1.9, 12.15], [0.02, 12.45]].map(([x, y]) => new THREE.Vector2(x, y)),
      ).getPoints(40);
      const tex = stripes(['#ff4d6d', '#ffd23f'], 24, 1024, 512, (ctx) => {
        ctx.fillStyle = '#3d7bff';
        ctx.fillRect(0, 168, 1024, 96);
        ctx.fillStyle = '#ffffff';
        ctx.font = `700 80px ${FONT}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        for (let i = 0; i < 4; i++) ctx.fillText(i % 2 ? '★' : '2027', 128 + i * 256, 218);
      });
      envelope = std('#ffffff', { map: tex, roughness: 0.55, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.18 });
      const env = new THREE.Mesh(new THREE.LatheGeometry(pts, 24), envelope);
      // the basket, its ropes and the burner
      const wicker = std('#9a6a36', { roughness: 0.95, emissive: '#2a1a08', emissiveIntensity: 0.5 });
      const basket = new THREE.Mesh(merge([part(new THREE.BoxGeometry(1.6, 1.1, 1.6), [0, -3.4, 0]), part(new THREE.BoxGeometry(1.75, 0.18, 1.75), [0, -2.85, 0])]), wicker);
      const ropes = new THREE.Mesh(
        merge([-1, 1].flatMap((sx) => [-1, 1].map((sz) => part(new THREE.CylinderGeometry(0.03, 0.03, 2.9, 4), [sx * 0.72, -1.45, sz * 0.72], 1, [sz * 0.05, 0, -sx * 0.05])))),
        std('#3a2c20', { roughness: 0.9 }),
      );
      const flame = new THREE.Mesh(new THREE.ConeGeometry(0.28, 1.3, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.2, 0.35), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      flame.position.y = -1.2;
      burner.add(flame, glowSprite('#ff9a3c', 4, 0.55));
      burner.position.y = -0.9;
      craft.add(env, basket, ropes, burner);
      g.add(craft);
      return g;
    },
    update(dt, a, c) {
      // it rises up from below the horizon, then just drifts
      const e = smooth(stage(a, 0, 1));
      const t = c.time;
      g.position.set(BALLOON_AT.x + Math.sin(t * 0.07) * 4, BALLOON_AT.y - (1 - e) * 45 + Math.sin(t * 0.5) * 0.8, BALLOON_AT.z);
      craft.rotation.y += dt * 0.12;
      craft.rotation.z = Math.sin(t * 0.6) * 0.03;
      // now and then a puff from the burner
      burn -= dt;
      if (burn < -1.3) burn = rand(4, 7);
      const on = burn < 0 ? Math.min(1, -burn * 6) * Math.min(1, (1.3 + burn) * 4) : 0;
      burner.visible = on > 0.01;
      burner.scale.setScalar(0.6 + 0.4 * on + Math.sin(t * 40) * 0.05);
      if (envelope) envelope.emissiveIntensity = 0.18 + 0.25 * on;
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
  const NB = 64;
  const col = new THREE.Color();
  const warm = new THREE.Color(1.25, 1.0, 0.65);
  let spin = 0;
  return {
    id: 'wheel',
    look: lookAt(new THREE.Vector3(WHEEL_AT.x - 4, HUB_Y, WHEEL_AT.z), [WHEEL_AT.x - 40, 14, WHEEL_AT.z + 70]),
    build(c) {
      const white = std('#eef1ff', { metalness: 0.4, roughness: 0.35, envMap: c.env(), emissive: '#2a3058', emissiveIntensity: 0.6 });
      const pink = std('#ff6fb5', { metalness: 0.3, roughness: 0.4, emissive: '#4a0f2c', emissiveIntensity: 0.6 });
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
      wheel.add(new THREE.Mesh(merge(bits), white), new THREE.Mesh(part(new THREE.CylinderGeometry(1.1, 1.1, 3.4, 20), [0, 0, 0], 1, [Math.PI / 2, 0, 0]), pink));
      // little lights all round the rims
      bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), NB);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < NB; i++) {
        const an = ((i % (NB / 2)) / (NB / 2)) * TAU;
        bulbs.setMatrixAt(i, m4.makeTranslation(Math.cos(an) * WHEEL_R, Math.sin(an) * WHEEL_R, i < NB / 2 ? 1.5 : -1.5));
        bulbs.setColorAt(i, col.setRGB(0, 0, 0));
      }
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
      frame.add(new THREE.Mesh(merge(legs), pink), wheel);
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
      g.add(frame, blob(12, 0.45));
      return g;
    },
    update(dt, a, c) {
      const e = pop(stage(a, 0, 0.7));
      frame.scale.set(Math.max(0.001, e), Math.max(0.001, e), Math.max(0.001, e));
      spin += dt * 0.07 * smooth(stage(a, 0.4, 0.6));
      wheel.rotation.z = spin;
      cabins.forEach((cab, i) => {
        const an = spin + (i / N) * TAU;
        cab.position.set(Math.cos(an) * WHEEL_R, HUB_Y + Math.sin(an) * WHEEL_R, 0);
        cab.rotation.z = Math.sin(c.time * 1.1 + i) * 0.05;
      });
      if (bulbs) {
        const on = stage(a, 0.6, 0.4);
        for (let i = 0; i < NB; i++) {
          // a slow wave of light running round
          const k = 0.65 + 0.35 * Math.sin((i % (NB / 2)) * 0.6 - c.time * 1.5);
          bulbs.setColorAt(i, col.copy(warm).multiplyScalar(on * k));
        }
        bulbs.instanceColor!.needsUpdate = true;
      }
    },
  };
}

// ───────────────────────────── Karrusel ─────────────────────────────

function horse(): { white: THREE.BufferGeometry; gold: THREE.BufferGeometry } {
  const cap = (r: number, h: number) => new THREE.CapsuleGeometry(r, h, 4, 10);
  const white = merge([
    part(cap(0.32, 0.85), [0, 0, 0], 1, [0, 0, Math.PI / 2]),
    part(cap(0.16, 0.5), [0.55, 0.38, 0], 1, [0, 0, -0.65]),
    part(cap(0.14, 0.32), [0.86, 0.64, 0], 1, [0, 0, -1.92]),
    part(new THREE.ConeGeometry(0.05, 0.16, 6), [0.72, 0.9, 0.07]),
    part(new THREE.ConeGeometry(0.05, 0.16, 6), [0.72, 0.9, -0.07]),
    part(cap(0.065, 0.5), [0.38, -0.42, 0.14], 1, [0, 0, 0.7]),
    part(cap(0.065, 0.5), [0.38, -0.42, -0.14], 1, [0, 0, 0.7]),
    part(cap(0.065, 0.5), [-0.42, -0.42, 0.14], 1, [0, 0, -0.7]),
    part(cap(0.065, 0.5), [-0.42, -0.42, -0.14], 1, [0, 0, -0.7]),
  ]);
  const gold = merge([
    part(new THREE.BoxGeometry(0.08, 0.5, 0.12), [0.48, 0.56, 0], 1, [0, 0, -0.65]),
    part(cap(0.07, 0.45), [-0.62, 0.1, 0], 1, [0, 0, 0.9]),
  ]);
  return { white, gold };
}

export function carousel(): Effect {
  const g = new THREE.Group();
  g.position.copy(CAROUSEL_AT);
  const ride = new THREE.Group();
  const base = new THREE.Group();
  const horses: THREE.Group[] = [];
  let bulbs: THREE.InstancedMesh<THREE.SphereGeometry, THREE.MeshBasicMaterial> | null = null;
  const NB = 28;
  const col = new THREE.Color();
  const warm = new THREE.Color(1.3, 1.05, 0.7);
  let spin = 0;
  return {
    id: 'carousel',
    look: lookAt(new THREE.Vector3(CAROUSEL_AT.x - 1, 4, CAROUSEL_AT.z), [CAROUSEL_AT.x - 10, 9, CAROUSEL_AT.z + 19]),
    build(c) {
      const red = std('#e23b4f', { roughness: 0.45, emissive: '#4a0a14', emissiveIntensity: 0.6 });
      const cream = std('#fff1d6', { roughness: 0.5, emissive: '#3a2e1c', emissiveIntensity: 0.5 });
      const gold = std('#ffcf4a', { metalness: 0.8, roughness: 0.3, envMap: c.env(), emissive: '#5a3a00', emissiveIntensity: 0.45 });
      base.add(new THREE.Mesh(part(new THREE.CylinderGeometry(5.5, 5.7, 0.3, 40), [0, 0.15, 0]), std('#6f7aa8', { roughness: 0.8 })));
      // the turning part: floor, a striped skirt, the centre column, poles and horses, the roof
      ride.add(
        new THREE.Mesh(part(new THREE.CylinderGeometry(5.0, 5.0, 0.45, 40), [0, 0.75, 0]), cream),
        new THREE.Mesh(part(new THREE.CylinderGeometry(5.05, 5.05, 0.55, 40, 1, true), [0, 0.55, 0]), red),
        new THREE.Mesh(part(new THREE.CylinderGeometry(0.8, 0.8, 5.2, 24), [0, 3.1, 0]), std('#ffffff', { map: stripes(['#ffcf4a', '#3d7bff'], 12), roughness: 0.3, metalness: 0.5, envMap: c.env() })),
      );
      const poles: THREE.BufferGeometry[] = [];
      const { white, gold: goldBits } = horse();
      for (let i = 0; i < 6; i++) {
        const an = (i / 6) * TAU;
        const x = Math.cos(an) * 3.5;
        const z = Math.sin(an) * 3.5;
        poles.push(part(new THREE.CylinderGeometry(0.07, 0.07, 5.0, 8), [x, 3.3, z]));
        const h = new THREE.Group();
        const saddle = PARTY[i % PARTY.length];
        h.add(
          new THREE.Mesh(white, std(i % 2 ? '#fff6ec' : '#f2f0ff', { roughness: 0.45, emissive: '#2e2a3a', emissiveIntensity: 0.5 })),
          new THREE.Mesh(goldBits, gold),
          new THREE.Mesh(part(new THREE.BoxGeometry(0.55, 0.06, 0.62), [-0.05, 0.31, 0]), std(saddle, { roughness: 0.5, emissive: saddle, emissiveIntensity: 0.25 })),
        );
        h.scale.setScalar(1.3);
        h.position.set(x, 2.2, z);
        // they ride round with the floor, nose first
        h.rotation.y = -an - Math.PI / 2;
        horses.push(h);
        ride.add(h);
      }
      ride.add(new THREE.Mesh(merge(poles), gold));
      const roofTex = stripes(['#e23b4f', '#fff1d6'], 16);
      ride.add(
        new THREE.Mesh(part(new THREE.ConeGeometry(5.9, 2.8, 32), [0, 6.9, 0]), std('#ffffff', { map: roofTex, roughness: 0.5, emissive: '#ffffff', emissiveMap: roofTex, emissiveIntensity: 0.12 })),
        new THREE.Mesh(part(new THREE.CylinderGeometry(5.9, 5.9, 0.6, 32, 1, true), [0, 5.3, 0]), std('#ffffff', { map: stripes(['#ffcf4a', '#e23b4f'], 32), roughness: 0.45, side: THREE.DoubleSide })),
        new THREE.Mesh(part(new THREE.SphereGeometry(0.35, 14, 10), [0, 8.45, 0]), gold),
      );
      bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffffff' }), NB);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < NB; i++) {
        const an = (i / NB) * TAU;
        bulbs.setMatrixAt(i, m4.makeTranslation(Math.cos(an) * 5.95, 5.0, Math.sin(an) * 5.95));
        bulbs.setColorAt(i, col.setRGB(0, 0, 0));
      }
      ride.add(bulbs);
      g.add(base, ride, blob(7, 0.45));
      return g;
    },
    update(dt, a, c) {
      // it pops up out of the snow, then starts turning
      const e = pop(stage(a, 0, 0.6));
      const s = Math.max(0.001, e);
      ride.scale.set(s, s, s);
      base.scale.set(s, 1, s);
      spin += dt * 0.38 * smooth(stage(a, 0.4, 0.6));
      ride.rotation.y = -spin;
      horses.forEach((h, i) => (h.position.y = 2.2 + Math.sin(c.time * 2.2 + i * 2.1) * 0.35));
      if (bulbs) {
        const on = stage(a, 0.6, 0.4);
        for (let i = 0; i < NB; i++) bulbs.setColorAt(i, col.copy(warm).multiplyScalar(on * (0.75 + 0.25 * Math.sin(i * 1.6 + c.time * 2))));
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

/** What the clock says instead of the real time: minutes after midnight or noon (null = the truth). */
export const clockLies: { minutes: number | null } = { minutes: null };

export function clockTower(): Effect {
  const g = new THREE.Group();
  g.position.copy(CLOCK_AT);
  faceBoard(g, CLOCK_AT);
  const tower = new THREE.Group();
  const hands: { hour: THREE.Object3D; minute: THREE.Object3D }[] = [];
  const CLOCK_Y = 25.3;
  return {
    id: 'clock',
    look: lookAt(new THREE.Vector3(CLOCK_AT.x + 2, 20, CLOCK_AT.z), [CLOCK_AT.x + 30, 14, CLOCK_AT.z + 62]),
    build(c) {
      const stone = std('#e6dac2', { roughness: 0.85, emissive: '#2c2618', emissiveIntensity: 0.5 });
      const brick = std('#ffffff', { map: brickTexture(false), emissive: '#ffffff', emissiveMap: brickTexture(true), emissiveIntensity: 0.9, roughness: 0.9 });
      const copper = std('#4f9b85', { roughness: 0.55, metalness: 0.3, emissive: '#0c2a22', emissiveIntensity: 0.6 });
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
        new THREE.Mesh(part(new THREE.ConeGeometry(4.4, 7, 4).rotateY(Math.PI / 4), [0, 32.0, 0]), copper),
        new THREE.Mesh(merge([part(new THREE.CylinderGeometry(0.06, 0.14, 3.2, 8), [0, 36.6, 0]), part(new THREE.SphereGeometry(0.38, 12, 8), [0, 35.6, 0])]), gold),
      );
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
      g.add(tower, blob(6, 0.4));
      return g;
    },
    update(_dt, a, c) {
      // it rises out of the ground, rumbling, and the hands spin round to the right time
      const e = smooth(stage(a, 0, 0.75));
      tower.position.set(e < 1 ? Math.sin(c.time * 47) * 0.12 : 0, -40 * (1 - e), 0);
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
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1.1, 0.12, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color(0.5, 1.6, 1.3) }));
      ring.rotation.x = Math.PI / 2;
      ring.position.y = -0.55;
      lights = new THREE.InstancedMesh(new THREE.SphereGeometry(0.17, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), NL);
      const m4 = new THREE.Matrix4();
      for (let i = 0; i < NL; i++) {
        const an = (i / NL) * TAU;
        lights.setMatrixAt(i, m4.makeTranslation(Math.cos(an) * 3.2, 0.05, Math.sin(an) * 3.2));
      }
      saucer.add(disc, ring, lights);
      // a little green pilot under a glass dome, waving
      const green = std('#7be36f', { roughness: 0.5, emissive: '#1d5a18', emissiveIntensity: 0.6 });
      const eye = std('#101018', { roughness: 0.15 });
      const ball = new THREE.SphereGeometry(1, 20, 14);
      cockpit.add(
        new THREE.Mesh(merge([part(ball, [0, 0.95, 0], [0.48, 0.55, 0.46]), part(ball, [0, 0.35, 0], [0.32, 0.4, 0.3])]), green),
        new THREE.Mesh(merge([part(ball, [-0.19, 1.02, 0.36], [0.14, 0.2, 0.08], [0, 0, 0.35]), part(ball, [0.19, 1.02, 0.36], [0.14, 0.2, 0.08], [0, 0, -0.35])]), eye),
        new THREE.Mesh(merge([
          part(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 5), [-0.2, 1.65, 0], 1, [0, 0, 0.3]),
          part(new THREE.CylinderGeometry(0.025, 0.025, 0.5, 5), [0.2, 1.65, 0], 1, [0, 0, -0.3]),
          part(ball, [-0.28, 1.9, 0], 0.08),
          part(ball, [0.28, 1.9, 0], 0.08),
        ]), green),
      );
      alienArm.add(new THREE.Mesh(merge([part(new THREE.CylinderGeometry(0.06, 0.06, 0.5, 6), [0, 0.25, 0]), part(ball, [0, 0.52, 0], 0.1)]), green));
      alienArm.position.set(0.3, 0.55, 0.1);
      cockpit.add(alienArm);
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
      alienArm.rotation.z = -0.5 - Math.max(0, Math.sin(t * 0.8)) * (0.6 + 0.4 * Math.sin(t * 9));
      if (lights) {
        // one bright light running round the rim
        const lead = (t * 5) % NL;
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
    ctx.fillStyle = '#f4f6ff';
    ctx.fillRect(0, 0, 512, 1024);
    ctx.fillStyle = '#e23b4f';
    ctx.fillRect(0, 0, 512, 300);
    ctx.fillRect(0, 870, 512, 40);
    ctx.fillStyle = '#ffcf4a';
    ctx.fillRect(0, 300, 512, 18);
    ctx.fillStyle = '#1f3c88';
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
      const red = std('#e23b4f', { roughness: 0.4, metalness: 0.2, emissive: '#4a0a14', emissiveIntensity: 0.6 });
      const steel = std('#3a3f52', { metalness: 0.7, roughness: 0.35, envMap: c.env() });
      const orange = std('#ff7a2f', { roughness: 0.5, metalness: 0.3, emissive: '#4a1a04', emissiveIntensity: 0.6 });
      pad.add(new THREE.Mesh(part(new THREE.CylinderGeometry(6, 6.6, 1.2, 40), [0, 0.6, 0]), concrete));
      // the rocket: a white body with a red nose, fins and portholes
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
      rocket.add(new THREE.Mesh(merge([0, 1, 2, 3].map((k) => part(finGeo, [0, 0, 0], 1, [0, Math.PI / 4 + (k * Math.PI) / 2, 0]))), red));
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
      g.add(pad, rocket, smoke.group, blob(9, 0.45));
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
