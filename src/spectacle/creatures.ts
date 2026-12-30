import * as THREE from 'three';
import { BOARD_CAM, CREAM, GOLD, PARTY, PINK, Sparks, boardSky, glowSprite, lookAt, smooth, stage } from './common.ts';
import type { Effect } from './types.ts';
import { MOON_AT, MOON_R } from './sky.ts';
import { withRim } from '../engine/gfx/materials.ts';
import { pick, rand } from '../engine/util.ts';
import { ball, Bag, cone, plate, ring, taper } from '../figures/shapes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Round 2's creatures: the New Year's cod that flew off instead of being
//  dinner, the dragon that lives on fireworks, and Kurt himself, as a giant.
// ─────────────────────────────────────────────────────────────────────────────

// ───────────────────────────── Nytårstorsk ─────────────────────────────

/** Cod is what one eats on New Year's Eve. (These have heard about it.) A cod is about 8 long, its nose is +z. */
function codBody(): Bag {
  const b = new Bag();
  // rings from the nose to the tail: how far back, how wide, how high, and how the middle rises and falls
  const R: [number, number, number, number][] = [
    [0, 0.05, 0.05, 0.02], [0.03, 0.3, 0.26, 0.04], [0.09, 0.52, 0.52, 0.02], [0.17, 0.68, 0.76, -0.03], [0.27, 0.78, 0.95, -0.06], [0.38, 0.76, 0.96, -0.05],
    [0.5, 0.64, 0.8, 0], [0.62, 0.47, 0.58, 0.03], [0.74, 0.3, 0.38, 0.05], [0.86, 0.17, 0.25, 0.06], [0.95, 0.1, 0.24, 0.06], [1, 0.03, 0.24, 0.06],
  ];
  const L = 8;
  const SIDES = 16;
  const FINE = 3;
  const pos: number[] = [];
  const idx: number[] = [];
  const curves = [1, 2, 3].map((k) => new THREE.CatmullRomCurve3(R.map((r) => new THREE.Vector3(r[0], r[k], 0))));
  const N = (R.length - 1) * FINE;
  for (let i = 0; i <= N; i++) {
    const [w, h, y] = curves.map((c) => c.getPoint(i / N));
    for (let j = 0; j <= SIDES; j++) {
      const an = (j / SIDES) * Math.PI * 2;
      pos.push(Math.sin(an) * w.y, Math.cos(an) * h.y + y.y, L * (0.5 - w.x));
      if (i < N && j < SIDES) {
        const p = i * (SIDES + 1) + j;
        idx.push(p, p + 1, p + SIDES + 1, p + 1, p + SIDES + 2, p + SIDES + 1);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  const back = new THREE.Color('#8f8436');
  const spot = new THREE.Color('#5d5524');
  const gold = new THREE.Color('#d9b955');
  const belly = new THREE.Color('#fff6e2');
  b.add(g, (x, y, z, out) => {
    const n = Math.sin(x * 4.1 + z * 3.3) * Math.sin(y * 5.3 - z * 2.1) + Math.sin(z * 7.1 + y * 3) * 0.4;
    out.copy(back).lerp(gold, THREE.MathUtils.smoothstep(-y, -0.35, 0.3));
    if (n > 0.55 && y > -0.2) out.lerp(spot, 0.75);
    out.lerp(belly, THREE.MathUtils.smoothstep(-y, 0.12, 0.42));
    // the pale line along the side that every cod has
    const line = 0.22 + 0.2 * Math.max(0, Math.sin((z + 3.6) * 0.55));
    if (Math.abs(y - line) < 0.05 && z < 2.1) out.copy(belly);
  }, [0, 0, 0], [0, 0, 0], 1, 'skin');
  // fins: three on the back, two underneath, a broad tail, and a pair to steer with
  const fin = (len: number, h: number) => plate((s) => { s.moveTo(0, 0); s.quadraticCurveTo(len * 0.12, h * 1.05, len * 0.42, h); s.quadraticCurveTo(len * 0.8, h * 0.62, len, 0); s.closePath(); }, 0.06, 0);
  const finPaint = (_x: number, y: number, z: number, out: THREE.Color) => out.copy(back).lerp(gold, 0.4 + 0.4 * Math.sin(z * 14 + y * 2));
  // (drawn along +x, so they're turned to run backwards along the fish)
  for (const [z, y, len, h] of [[1.75, 0.72, 1.35, 0.85], [0.3, 0.66, 1.5, 0.72], [-1.3, 0.38, 1.35, 0.55]] as const) b.add(fin(len, h), finPaint, [0, y, z], [0, Math.PI / 2, 0]);
  for (const [z, y, len, h] of [[-0.1, -0.62, 1.4, 0.62], [-1.55, -0.32, 1.2, 0.48]] as const) b.add(fin(len, h), finPaint, [0, y, z], [0, Math.PI / 2, 0], [1, -1, 1]);
  b.add(plate((s) => { s.moveTo(0, 0.2); s.quadraticCurveTo(0.5, 0.5, 1.15, 0.92); s.quadraticCurveTo(1.0, 0, 1.15, -0.92); s.quadraticCurveTo(0.5, -0.5, 0, -0.2); s.closePath(); }, 0.07, 0), finPaint, [0, 0.06, -3.75], [0, Math.PI / 2, 0]);
  for (const s of [-1, 1]) {
    b.add(fin(1.15, 0.5), finPaint, [s * 0.7, -0.1, 1.5], [0.2, Math.PI / 2 - s * 0.75, 0], [1, -1, 1]);
    // big eyes, a mouth that looks surprised, and the beard under the chin
    b.add(ball(0.23, 14, 9), '#ffffff', [s * 0.42, 0.34, 3.0], [0, 0, 0], [0.7, 1, 1], 'skin');
    b.add(ball(0.13, 10, 7), '#14121c', [s * 0.55, 0.35, 3.07], [0, 0, 0], [0.55, 1, 1], 'skin');
    b.add(ball(0.04, 6, 4), '#ffffff', [s * 0.62, 0.42, 3.13], [0, 0, 0], 1, 'skin');
  }
  b.add(ring(0.2, 0.075, 14, 6), '#c98a5a', [0, -0.03, 3.86], [0.25, 0, 0], [1.2, 0.9, 1], 'skin');
  b.add(ball(0.17, 8, 6), '#4a2030', [0, -0.03, 3.8], [0, 0, 0], [1.2, 0.9, 0.6]);
  b.add(taper([[0, -0.3, 3.45], [0.02, -0.55, 3.4], [-0.02, -0.72, 3.2]], [0.045, 0.03, 0.02], 6, 8), '#c98a5a');
  return b;
}

/** The way they swim: in from the left, over the board (behind the meter) and out to the right. */
const SWIM = new THREE.CatmullRomCurve3([boardSky(-56, -3, 120), boardSky(-40, 5, 104), boardSky(-27, 15, 90), boardSky(-12, 20, 88), boardSky(3, 21, 90), boardSky(17, 18.5, 86), boardSky(30, 11, 78), boardSky(43, 4, 72), boardSky(60, -2, 70)]);
/** The school: how far behind the first one each swims, how much out of line, its size and its hat. */
const SCHOOL: { back: number; up: number; out: number; size: number; hat: string }[] = [
  { back: 0, up: 0, out: 0, size: 1.5, hat: PINK },
  { back: 11, up: 3.4, out: 6, size: 1.0, hat: '#3ddcff' },
  { back: 17, up: -2.6, out: -4, size: 1.16, hat: GOLD },
  { back: 26, up: 1.6, out: 3, size: 0.9, hat: '#a66bff' },
  { back: 34, up: -1.2, out: -5, size: 1.05, hat: '#4ce0a0' },
];

export function flyingCod(): Effect {
  const g = new THREE.Group();
  const LEN = SWIM.getLength();
  /** Everything between two of the same fish: the way across, and a bit for being out of sight. */
  const LAP = LEN + 26;
  const u = { uSwim: { value: 0 } };
  const parts: THREE.InstancedMesh[] = [];
  let far = 0;
  let live = false;
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const look = new THREE.Matrix4();
  const roll = new THREE.Quaternion();
  const p = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const side = new THREE.Vector3();
  const sc = new THREE.Vector3();
  const UP = new THREE.Vector3(0, 1, 0);
  const Z = new THREE.Vector3(0, 0, 1);
  /** A material that wags: the tail most, the nose hardly. */
  const wag = <T extends THREE.MeshStandardMaterial>(mat: T): T => {
    const old = mat.onBeforeCompile;
    mat.onBeforeCompile = (s, r) => {
      old.call(mat, s, r);
      s.uniforms.uSwim = u.uSwim;
      s.vertexShader = `attribute float aPh;\nuniform float uSwim;\n${s.vertexShader}`.replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        {
          float k = clamp((2.6 - transformed.z) / 6.6, 0.0, 1.0);
          transformed.x += sin(uSwim * 5.2 + aPh + transformed.z * 0.62) * (0.07 + 0.95 * k * k);
        }`,
      );
    };
    const key = mat.customProgramCacheKey();
    mat.customProgramCacheKey = () => `${key}|cod`;
    return mat;
  };
  return {
    id: 'cod',
    // (they swim right past this camera)
    look: lookAt(new THREE.Vector3(-31, 31.5, -57), [-28, 21, -29]),
    build(c) {
      const skin = (o: THREE.MeshStandardMaterialParameters) => wag(withRim(new THREE.MeshStandardMaterial({ vertexColors: true, fog: false, ...o }), { wrap: 0.75, strength: 0.4 }));
      const wet = skin({ roughness: 0.32, envMap: c.env(), envMapIntensity: 1.1 });
      const dry = skin({ roughness: 0.7, side: THREE.DoubleSide });
      const hat = new Bag();
      // (white and grey: every fish's own colour is put on top)
      hat.add(cone(0.58, 1.6, 16), (x, y, z, out) => out.set(Math.floor((y + x * 0.5 + z * 0.3) / 0.33) % 2 ? '#ffffff' : '#8f8f8f'), [0.1, 1.42, 2.2], [0.1, 0, -0.14], 1, 'skin');
      hat.add(ball(0.22, 10, 7), '#ffffff', [0.22, 2.24, 2.28], [0, 0, 0], 1, 'skin');
      const col = new THREE.Color();
      const put = (mesh: THREE.Mesh, tinted: boolean) => {
        const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, SCHOOL.length);
        im.geometry.setAttribute('aPh', new THREE.InstancedBufferAttribute(Float32Array.from(SCHOOL, (_, i) => i * 1.7), 1));
        if (tinted) SCHOOL.forEach((f, i) => im.setColorAt(i, col.set(f.hat)));
        im.frustumCulled = false;
        parts.push(im);
        g.add(im);
      };
      for (const mesh of codBody().build((k) => (k === 'cloth' ? dry : wet))) put(mesh, false);
      for (const mesh of hat.build(() => wet)) put(mesh, true);
      return g;
    },
    update(dt, a, c) {
      if (a <= 0) {
        live = false;
        return;
      }
      if (!live) {
        // the first of them is just coming up over the roofs (or they've been at it for a while)
        live = true;
        far = a >= 1 ? LEN * 0.55 : LEN * 0.21;
      }
      // they're in a hurry to begin with
      far = (far + dt * (8.5 + 24 * (1 - smooth(stage(a, 0.45, 0.55))))) % (LAP * 1000);
      u.uSwim.value = c.time;
      SCHOOL.forEach((f, i) => {
        const s = (((far - f.back) % LAP) + LAP) % LAP;
        const k = Math.min(1, s / LEN);
        // (those that haven't set off yet when it begins are kept waiting)
        const on = far - f.back > 0 && s < LEN;
        SWIM.getPointAt(k, p);
        SWIM.getTangentAt(k, tan);
        side.crossVectors(UP, tan).normalize();
        p.addScaledVector(side, f.out);
        p.y += f.up + Math.sin(c.time * 0.9 + i * 2.1) * 0.9;
        look.lookAt(tan, sc.set(0, 0, 0), UP);
        q.setFromRotationMatrix(look).multiply(roll.setFromAxisAngle(Z, Math.sin(c.time * 0.7 + i * 1.3) * 0.14));
        m.compose(p, q, sc.setScalar(on ? f.size * 1.18 : 0));
        for (const im of parts) im.setMatrixAt(i, m);
      });
      for (const im of parts) im.instanceMatrix.needsUpdate = true;
    },
  };
}

// ───────────────────────────── Nytårsdrage ─────────────────────────────

const SEGMENTS = 64;
/** Out by the moon everything is far away, so the dragon is built this much bigger than it would be close up. */
const DRAGON_SCALE = 6.5;
const ORBIT_R = MOON_R + 30;
/** How far back round the orbit each body segment trails the one before (radians). */
const SPACING = 0.036;
/** Radians per second round the moon (about half a minute a lap). */
const SPEED = 0.2;

/**
 * The dragon chases the moon. Its orbit is tilted towards the board camera, so it swoops across the top of the moon
 * and loops away behind it (where the moon, the tree and the clock tower hide it), and it never comes near the board.
 */
export function dragon(): Effect {
  const g = new THREE.Group();
  let body: THREE.InstancedMesh | null = null;
  let spikes: THREE.InstancedMesh | null = null;
  let halo: THREE.Sprite | null = null;
  const head = new THREE.Group();
  const m = new THREE.Matrix4();
  const look = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const pos = new THREE.Vector3();
  const nxt = new THREE.Vector3();
  const tan = new THREE.Vector3();
  const top = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const up = new THREE.Vector3(0, 1, 0);
  // the orbit's axes: `across` runs left–right on screen (rolled a little), `round` goes up and towards the camera
  const fwd = MOON_AT.clone().sub(BOARD_CAM).normalize();
  const side = new THREE.Vector3().crossVectors(fwd, up).normalize();
  const lift = new THREE.Vector3().crossVectors(side, fwd);
  const ROLL = 0.17;
  const TILT = 1.05;
  const across = side.clone().multiplyScalar(Math.cos(ROLL)).addScaledVector(lift, Math.sin(ROLL));
  const round = lift.clone().multiplyScalar(Math.cos(ROLL)).addScaledVector(side, -Math.sin(ROLL));
  round.multiplyScalar(Math.cos(TILT)).addScaledVector(fwd, -Math.sin(TILT));
  // 0 is the right-hand end, π/2 in front of the top of the moon, π the left-hand end, 3π/2 behind it
  const path = (th: number, out: THREE.Vector3) => {
    const r = ORBIT_R + Math.sin(th * 7) * 8;
    return out.copy(MOON_AT).addScaledVector(across, Math.cos(th) * r).addScaledVector(round, Math.sin(th) * r);
  };
  const radius = (i: number) => (3.0 * (1 - i / SEGMENTS) ** 0.7 + 0.45) * DRAGON_SCALE;
  let th = 0;
  let live = false;
  let breath = 3;
  return {
    id: 'dragon',
    look: lookAt(MOON_AT, [-8, 14, 36]),
    build(c) {
      const scaleMat = new THREE.MeshStandardMaterial({
        color: '#d81e1e', emissive: '#ff2200', emissiveIntensity: 0.55, roughness: 0.35, metalness: 0.35, envMap: c.env(), flatShading: true, fog: false,
      });
      const gold = new THREE.MeshStandardMaterial({ color: '#ffcc33', emissive: '#ffaa00', emissiveIntensity: 0.9, roughness: 0.3, metalness: 0.8, envMap: c.env(), fog: false });
      body = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(1, 1), scaleMat, SEGMENTS);
      const spikeGeo = new THREE.ConeGeometry(0.32, 1.5, 5);
      spikeGeo.translate(0, 0.75, 0);
      spikes = new THREE.InstancedMesh(spikeGeo, gold, SEGMENTS);
      body.frustumCulled = false;
      spikes.frustumCulled = false;
      // the head (built facing +z)
      const skull = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), scaleMat);
      skull.scale.set(2.3, 1.9, 2.5);
      const snout = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 2), scaleMat);
      snout.scale.set(1.5, 1.0, 2.2);
      snout.position.set(0, -0.2, 2.6);
      const jaw = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 1), scaleMat);
      jaw.scale.set(1.3, 0.55, 2.0);
      jaw.position.set(0, -1.25, 2.2);
      jaw.rotation.x = 0.25;
      head.add(skull, snout, jaw);
      for (const s of [-1, 1]) {
        const horn = new THREE.Mesh(new THREE.ConeGeometry(0.35, 3.2, 8), gold);
        horn.position.set(s * 1.1, 1.8, -1.0);
        horn.rotation.set(-1.0, 0, s * -0.35);
        const eye = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 10), new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.6, 0.4), fog: false }));
        eye.position.set(s * 1.25, 0.65, 1.55);
        const curve = new THREE.CatmullRomCurve3([
          new THREE.Vector3(s * 0.9, -0.3, 4.4),
          new THREE.Vector3(s * 3.2, 0.2, 5.0),
          new THREE.Vector3(s * 5.2, -1.2, 3.6),
          new THREE.Vector3(s * 6.6, -0.4, 1.8),
        ]);
        const whisker = new THREE.Mesh(new THREE.TubeGeometry(curve, 24, 0.09, 6), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.4, 1.8, 0.4), fog: false }));
        head.add(horn, eye, whisker);
      }
      for (let k = 0; k < 7; k++) {
        const mane = new THREE.Mesh(new THREE.ConeGeometry(0.4, 2.4, 6), gold);
        const a = (k / 6 - 0.5) * 2.2;
        mane.position.set(Math.sin(a) * 1.9, Math.cos(a) * 1.4, -1.8);
        mane.rotation.set(-1.9, 0, -a * 0.9);
        head.add(mane);
      }
      // it eats fireworks for a living, so of course it wears safety goggles (and a party hat)
      const far = (o: THREE.MeshStandardMaterialParameters) => withRim(new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, fog: false, ...o }), { wrap: 1.1, strength: 0.3 });
      const dress = new Bag();
      for (const s of [-1, 1]) dress.add(ring(0.72, 0.2, 26, 8), '#3ddcff', [s * 1.42, 0.65, 1.62], [0, s * 0.62, 0]);
      dress.add(taper([[-0.8, 0.85, 2.15], [0, 1.0, 2.35], [0.8, 0.85, 2.15]], [0.2, 0.2], 8, 10), '#3ddcff');
      dress.add(ring(2.2, 0.17, 40, 8), '#3ddcff', [0, 0.65, 0], [Math.PI / 2, 0, 0], [1, 1.12, 1]);
      const [one, two] = [new THREE.Color(PINK), new THREE.Color(CREAM)];
      dress.add(cone(0.95, 2.7, 24), (x, y, _z, out) => out.copy(Math.floor((y + x * 0.6) / 0.55) % 2 ? one : two), [0, 3.0, 0.15], [0.12, 0, 0]);
      dress.add(ball(0.36, 14, 10), GOLD, [0, 4.4, 0.3]);
      head.add(...dress.build(() => far({})));
      halo = glowSprite('#ff6a00', 9, 0.25);
      head.add(halo);
      g.add(body, spikes, head);
      return g;
    },
    update(dt, a, c) {
      if (!body || !spikes) return;
      if (a <= 0) {
        live = false;
        g.visible = false;
        return;
      }
      if (!live) {
        live = true;
        // it comes round the moon's right-hand edge (or is already well on its way, if it was switched on at once)
        th = a >= 1 ? 1.3 : 0.1;
        breath = a >= 1 ? 3 : 1.3;
      }
      const e = smooth(Math.min(1, a));
      // it hurries a bit while it arrives
      th += dt * SPEED * (1 + (1 - e) * 3.4);
      const grow = smooth(Math.min(1, a * 2));
      for (let i = 0; i < SEGMENTS; i++) {
        const u = th - (i + 1.5) * SPACING;
        path(u, pos);
        path(u + 0.01, nxt);
        tan.subVectors(nxt, pos).normalize();
        look.lookAt(pos, nxt.copy(pos).sub(tan), up);
        q.setFromRotationMatrix(look);
        const r = radius(i) * Math.max(0.001, grow);
        sc.set(r, r * 0.9, r * 1.35);
        m.compose(pos, q, sc);
        body.setMatrixAt(i, m);
        sc.setScalar(r * 0.75);
        top.set(0, r * 0.75, 0).applyQuaternion(q).add(pos);
        m.compose(top, q, sc);
        spikes.setMatrixAt(i, m);
      }
      body.instanceMatrix.needsUpdate = true;
      spikes.instanceMatrix.needsUpdate = true;
      path(th, pos);
      path(th + 0.01, nxt);
      head.position.copy(pos);
      head.lookAt(nxt);
      head.scale.setScalar(Math.max(0.001, grow * 1.4 * DRAGON_SCALE));
      g.visible = grow > 0.01;
      if (halo) halo.material.opacity = 0.25 * c.glow;
      // now and then it burps fireworks, while it's out in front of the moon
      breath -= dt;
      const inFront = Math.sin(th) > 0.35;
      if (breath <= 0 && inFront) {
        breath = rand(8, 12);
        const fw = c.world.fireworks;
        dir.set(0, -0.15, 1).applyQuaternion(head.quaternion);
        // a short puff, and at the end of it a small rocket's worth of stars (not too many: piled up, they bloom into a white blob)
        for (let k = 0; k < 4; k++) {
          const at = head.position.clone().addScaledVector(dir, (5 + k * 3.5) * DRAGON_SCALE);
          fw.emit(at, { count: 16, speed: (2.5 + k * 0.8) * DRAGON_SCALE, size: 0.5 * DRAGON_SCALE, colors: ['#ffb347', '#ff7a1a', '#ff9a3c'], life: 0.9, grav: -0.2 * DRAGON_SCALE, drag: 2 });
        }
        const [one, two] = [pick(PARTY), pick(PARTY)];
        fw.emit(head.position.clone().addScaledVector(dir, 22 * DRAGON_SCALE), { count: 70, speed: 9 * DRAGON_SCALE, size: 0.62 * DRAGON_SCALE, colors: [one, two], life: 1.7, grav: 0.35 * DRAGON_SCALE, drag: 1.5 });
      }
    },
  };
}

// ───────────────────────────── Kæmpe-Kurt ─────────────────────────────

const HOLO_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vN = normalize(normalMatrix * normal);
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    vec4 mv = viewMatrix * w;
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const HOLO_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAmt;
  uniform vec3 uColor;
  uniform sampler2D uMap;
  uniform float uHasMap;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vW;
  varying vec2 vUv;
  void main() {
    float fr = pow(max(0.0, 1.0 - abs(dot(normalize(vN), vV))), 2.0);
    float scan = 0.7 + 0.3 * sin(vW.y * 1.2 - uTime * 2.0);
    float tex = 0.0;
    if (uHasMap > 0.5) { vec4 t = texture2D(uMap, vUv); tex = dot(t.rgb, vec3(0.3, 0.59, 0.11)) * t.a; }
    vec3 col = uColor * (0.12 + fr * 1.6 + tex * 1.8) * scan;
    gl_FragColor = vec4(col * uAmt, 1.0);
  }
`;

/** Off to the right of the board, standing behind the city (and the Ferris wheel). */
const GIANT_AT = boardSky(34, 0, 720);
const GIANT_H = 290;

export function giantKurt(): Effect {
  const g = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];
  let model: THREE.Object3D | null = null;
  let arm: THREE.Object3D | null = null;
  /** The sparkler in his hand. */
  let sparks: Sparks | null = null;
  let size = 1;
  return {
    id: 'giant',
    look: lookAt(new THREE.Vector3(GIANT_AT.x, 115, GIANT_AT.z), [-6, 6, 32]),
    build(c) {
      const src = c.kurt();
      if (!src) return g;
      model = src.clone(true);
      model.visible = true;
      model.position.set(0, 0, 0);
      model.rotation.set(0, 0, 0);
      const drop: THREE.Object3D[] = [];
      model.traverse((o) => {
        if ((o as THREE.Light).isLight) drop.push(o);
        const mesh = o as THREE.Mesh;
        if (mesh.isMesh) {
          const old = mesh.material as THREE.MeshBasicMaterial;
          const mat = new THREE.ShaderMaterial({
            vertexShader: HOLO_VERT,
            fragmentShader: HOLO_FRAG,
            uniforms: {
              uTime: { value: 0 },
              uAmt: { value: 0 },
              uColor: { value: new THREE.Color('#5cf2ff') },
              uMap: { value: old.map ?? null },
              uHasMap: { value: old.map ? 1 : 0 },
            },
            transparent: true,
            depthWrite: false,
            blending: THREE.AdditiveBlending,
            side: THREE.DoubleSide,
          });
          mats.push(mat);
          mesh.material = mat;
        }
      });
      for (const o of drop) o.removeFromParent();
      // the right arm (the second group of upper arm + hand) waves
      const hover = model.children.find((o) => o.children.length > 4);
      arm = hover?.children.filter((o) => !(o as THREE.Mesh).isMesh && o.children.length === 2)[1] ?? null;
      const box = new THREE.Box3().setFromObject(model);
      size = GIANT_H / Math.max(0.001, box.max.y - box.min.y);
      model.position.y = -box.min.y;
      if (arm) {
        const hand = arm.children[1];
        const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.9, 6), new THREE.MeshBasicMaterial({ color: '#7fe9ff', fog: false, transparent: true, opacity: 0.6 }));
        stick.position.copy(hand.position).add(new THREE.Vector3(0, -0.42, 0));
        // (its points are measured out in the world, not in Kurt)
        sparks = new Sparks(70, { reach: 0.62, life: 0.8, fall: 0.2, size: 0.055 * size });
        sparks.points.position.copy(hand.position).add(new THREE.Vector3(0, -0.88, 0));
        arm.add(stick, sparks.points);
      }
      g.add(model, glowSprite('#3de1ff', 4, 0.25));
      return g;
    },
    update(_dt, a, c) {
      const e = smooth(Math.min(1, a));
      g.scale.setScalar(size);
      g.position.set(GIANT_AT.x, -28 - (1 - e) * 330 + Math.sin(c.time * 0.7) * 5, GIANT_AT.z);
      g.rotation.y = Math.atan2(BOARD_CAM.x - GIANT_AT.x, BOARD_CAM.z - GIANT_AT.z) + Math.sin(c.time * 0.3) * 0.1;
      if (arm) {
        arm.rotation.z = 2.5 + Math.sin(c.time * 1.1) * 0.12;
        arm.rotation.x = Math.sin(c.time * 2.2) * 0.45;
      }
      sparks?.burn(stage(a, 0.75, 0.2) * 0.9, c);
      for (const m of mats) {
        m.uniforms.uTime.value = c.time;
        // a ghost of a Kurt: bright enough to see, not so bright that it outshines the board
        m.uniforms.uAmt.value = e * 0.6;
      }
    },
  };
}
