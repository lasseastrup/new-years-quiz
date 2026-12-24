import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { BOARD_CAM, boardSky, glowSprite, lookAt, smooth } from './common.ts';
import type { Effect } from './types.ts';
import { MOON_AT, MOON_R } from './sky.ts';
import { rand } from '../engine/util.ts';

// ───────────────────────────── Rumhvaler ─────────────────────────────

const WHALE_LEN = 60;

function whaleGeometry(): THREE.BufferGeometry {
  const L = WHALE_LEN;
  // profile: [radius, distance from the nose]
  const prof: [number, number][] = [
    [0, 0], [0.07, 0.01], [0.12, 0.04], [0.155, 0.1], [0.17, 0.2], [0.168, 0.32], [0.15, 0.45],
    [0.12, 0.58], [0.085, 0.7], [0.05, 0.82], [0.028, 0.92], [0.018, 1],
  ];
  const body = new THREE.LatheGeometry(prof.map(([r, y]) => new THREE.Vector2(r * L, y * L)), 40);
  body.rotateX(-Math.PI / 2); // nose at z=0, tail at z=-L
  body.scale(1, 0.82, 1);
  // tail flukes
  const fs = new THREE.Shape();
  fs.moveTo(0, 0);
  fs.bezierCurveTo(0.08 * L, -0.02 * L, 0.2 * L, -0.08 * L, 0.24 * L, -0.15 * L);
  fs.bezierCurveTo(0.15 * L, -0.12 * L, 0.06 * L, -0.1 * L, 0, -0.06 * L);
  fs.bezierCurveTo(-0.06 * L, -0.1 * L, -0.15 * L, -0.12 * L, -0.24 * L, -0.15 * L);
  fs.bezierCurveTo(-0.2 * L, -0.08 * L, -0.08 * L, -0.02 * L, 0, 0);
  const fluke = new THREE.ExtrudeGeometry(fs, { depth: 0.012 * L, bevelEnabled: false });
  fluke.rotateX(Math.PI / 2);
  fluke.translate(0, 0, -0.97 * L);
  // flippers
  const flip = (side: number) => {
    const f = new THREE.SphereGeometry(1, 16, 8);
    f.scale(0.13 * L, 0.012 * L, 0.04 * L);
    f.rotateY(side * 0.5);
    f.rotateZ(side * -0.35);
    f.translate(side * 0.2 * L, -0.06 * L, -0.27 * L);
    return f;
  };
  // mergeGeometries wants all indexed or none (the extruded flukes have no index)
  const flat = (g: THREE.BufferGeometry) => (g.index ? g.toNonIndexed() : g);
  const merged = mergeGeometries([body, fluke, flip(1), flip(-1)].map(flat))!;
  merged.translate(0, 0, L * 0.5); // centred, nose forwards (+z)
  merged.computeVertexNormals();
  return merged;
}

const WHALE_VERT = /* glsl */ `
  uniform float uTime;
  uniform float uLen;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  void main() {
    vec3 p = position;
    float k = clamp((uLen * 0.3 - p.z) / uLen, 0.0, 1.0);
    p.y += sin(p.z * 0.09 - uTime * 2.0) * k * k * uLen * 0.09;
    vP = position;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const WHALE_FRAG = /* glsl */ `
  uniform float uAmt;
  uniform float uTime;
  uniform vec3 uBody;
  uniform vec3 uGlow;
  varying vec3 vN;
  varying vec3 vV;
  varying vec3 vP;
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5); }
  void main() {
    float fr = pow(1.0 - abs(dot(normalize(vN), vV)), 2.2);
    // glowing freckles on the back, and stripes on the belly
    vec2 cell = floor(vP.xz * 0.35);
    float spot = step(0.86, h(cell)) * (1.0 - smoothstep(0.0, 0.45, length(fract(vP.xz * 0.35) - 0.5))) * step(0.0, vP.y);
    float stripes = step(vP.y, -3.0) * (1.0 - smoothstep(0.0, 0.3, abs(fract(vP.x * 0.18) - 0.5))) * 0.5;
    float pulse = 0.75 + 0.25 * sin(uTime * 2.0 + vP.z * 0.05);
    vec3 col = uBody * (0.35 + fr * 0.4) + uGlow * (fr * 1.8 + spot * 2.5 * pulse + stripes);
    gl_FragColor = vec4(col, uAmt);
  }
`;

interface Lane {
  scale: number;
  y: number;
  z: number;
  /** Units per second along x (negative: right to left). */
  speed: number;
  /** Where along x it is when the upgrade arrives. */
  start: number;
  ph: number;
  body: string;
  glow: string;
}

/** They swim across the sky above the board (and come back round off-screen). */
const LANES: Lane[] = [
  { scale: 2.3, y: 240, z: -560, speed: 15, start: -230, ph: 0, body: '#0d2a66', glow: '#4ff0ff' }, // mum
  { scale: 1.0, y: 214, z: -540, speed: 15, start: -370, ph: 1.3, body: '#062e4f', glow: '#6dffc8' }, // her calf
  { scale: 1.6, y: 165, z: -430, speed: -11, start: 260, ph: 2.6, body: '#1d1460', glow: '#c58bff' },
];
const SPAN = 1700;
const wrap = (x: number): number => ((((x + SPAN / 2) % SPAN) + SPAN) % SPAN) - SPAN / 2;

export function spaceWhales(): Effect {
  const g = new THREE.Group();
  const whales: { m: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>; lane: Lane }[] = [];
  const p = new THREE.Vector3();
  const ahead = new THREE.Vector3();
  let t0: number | null = null;
  const at = (l: Lane, t: number, out: THREE.Vector3) =>
    out.set(l.start + l.speed * t, l.y + Math.sin(t * 0.35 + l.ph) * 12, l.z + Math.sin(t * 0.23 + l.ph) * 25);
  return {
    id: 'whales',
    look: lookAt(new THREE.Vector3(0, 200, -520), [0, 5, 32]),
    build() {
      const geo = whaleGeometry();
      for (const lane of LANES) {
        const m = new THREE.Mesh(
          geo,
          new THREE.ShaderMaterial({
            vertexShader: WHALE_VERT,
            fragmentShader: WHALE_FRAG,
            uniforms: {
              uTime: { value: 0 },
              uLen: { value: WHALE_LEN },
              uAmt: { value: 0 },
              uBody: { value: new THREE.Color(lane.body) },
              uGlow: { value: new THREE.Color(lane.glow) },
            },
            transparent: true,
          }),
        );
        m.scale.setScalar(lane.scale);
        m.frustumCulled = false;
        whales.push({ m, lane });
        g.add(m);
      }
      return g;
    },
    update(_dt, a, c) {
      if (a <= 0) {
        t0 = null;
        return;
      }
      t0 ??= c.time;
      const t = c.time - t0;
      const e = smooth(Math.min(1, a));
      for (const { m, lane } of whales) {
        at(lane, t, p);
        at(lane, t + 0.5, ahead);
        const shift = wrap(p.x) - p.x;
        p.x += shift;
        ahead.x += shift;
        // they swim in from far away
        p.z -= (1 - e) * 600;
        ahead.z -= (1 - e) * 600;
        m.position.copy(p);
        m.lookAt(ahead);
        m.material.uniforms.uTime.value = c.time + lane.ph * 3;
        m.material.uniforms.uAmt.value = e;
      }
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
        // it comes out from behind the moon's right-hand edge (or is already well on its way, if it was switched on at once)
        th = a >= 1 ? 1.3 : -0.35;
      }
      const e = smooth(Math.min(1, a));
      // it hurries a bit while it arrives
      th += dt * SPEED * (1 + (1 - e) * 2.5);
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
      // now and then it breathes fire, while it's out in front of the moon
      breath -= dt;
      const inFront = Math.sin(th) > 0.35;
      if (breath <= 0 && e > 0.9 && inFront) {
        breath = rand(8, 12);
        const fw = c.world.fireworks;
        dir.set(0, -0.15, 1).applyQuaternion(head.quaternion);
        // a short orange puff (not too many sparks: piled up, they bloom into a white blob)
        for (let k = 0; k < 5; k++) {
          const at = head.position.clone().addScaledVector(dir, (5 + k * 3.5) * DRAGON_SCALE);
          fw.emit(at, {
            count: 22,
            speed: (2.5 + k * 0.8) * DRAGON_SCALE,
            size: 0.5 * DRAGON_SCALE,
            colors: ['#ffb347', '#ff7a1a', '#ff3d00', '#ff9a3c'],
            life: 0.9,
            grav: -0.2 * DRAGON_SCALE,
            drag: 2,
          });
        }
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
    float fr = pow(1.0 - abs(dot(normalize(vN), vV)), 2.0);
    float scan = 0.7 + 0.3 * sin(vW.y * 1.2 - uTime * 2.0);
    float flick = 0.95 + 0.05 * sin(uTime * 37.0) * sin(uTime * 13.0);
    float tex = 0.0;
    if (uHasMap > 0.5) { vec4 t = texture2D(uMap, vUv); tex = dot(t.rgb, vec3(0.3, 0.59, 0.11)) * t.a; }
    vec3 col = uColor * (0.12 + fr * 1.6 + tex * 1.8) * scan * flick;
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
      for (const m of mats) {
        m.uniforms.uTime.value = c.time;
        // a ghost of a Kurt: bright enough to see, not so bright that it outshines the board
        m.uniforms.uAmt.value = e * 0.6;
      }
    },
  };
}
