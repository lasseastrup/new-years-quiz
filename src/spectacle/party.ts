import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { NOISE_GLSL, PARTY, Streaks, glowSprite, smooth } from './common.ts';
import { LOOK, type Effect } from './types.ts';
import { pick, rand } from '../engine/util.ts';

// ───────────────────────────── Lasershow ─────────────────────────────

export function lasers(): Effect {
  const N = 10;
  const streaks = new Streaks(N, 0.9);
  const origins: THREE.Vector3[] = [];
  const emitters: THREE.Sprite[] = [];
  const colors = ['#39ff6a', '#ff3df2', '#3de1ff', '#39ff6a', '#ffe23d'].map((c) => new THREE.Color(c).multiplyScalar(2.4));
  const far = new THREE.Vector3();
  const dir = new THREE.Vector3();
  return {
    id: 'lasers',
    look: LOOK.wide,
    build() {
      const g = new THREE.Group();
      for (let i = 0; i < N; i++) {
        const x = (i / (N - 1) - 0.5) * 900;
        const o = new THREE.Vector3(x, rand(45, 95), -470 - Math.abs(x) * 0.25);
        origins.push(o);
        const s = glowSprite(colors[i % colors.length], 40);
        s.position.copy(o);
        emitters.push(s);
        g.add(s);
      }
      g.add(streaks.mesh);
      return g;
    },
    update(_dt, a, c) {
      const t = c.time * (1 + c.amount('max') * 0.8);
      origins.forEach((o, i) => {
        const az = Math.sin(t * 0.55 + i * 1.3) * 0.75 + (i / (N - 1) - 0.5) * 0.6;
        const el = 0.55 + Math.sin(t * 0.4 + i * 2.1) * 0.35;
        dir.set(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el) * 0.6 + 0.25);
        far.copy(o).addScaledVector(dir.normalize(), 1100);
        const col = colors[(i + Math.floor(t * 0.5)) % colors.length];
        const alpha = a * (0.55 + 0.45 * c.beat);
        streaks.set(i, far, o, 3.4, col, alpha * c.glow, c.camera.position);
        emitters[i].material.opacity = alpha;
      });
      streaks.commit();
    },
  };
}

// ───────────────────────────── Diskokugle ─────────────────────────────

const BEAM_VERT = /* glsl */ `
  varying float vT;
  varying float vEdge;
  void main() {
    vT = uv.y;
    vec3 n = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vEdge = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;
const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uAmt;
  varying float vT;
  varying float vEdge;
  void main() {
    float a = pow(vEdge, 2.0) * smoothstep(0.0, 0.25, vT) * uAmt;
    gl_FragColor = vec4(uColor * a * 0.32, 1.0);
  }
`;

export function discoBall(): Effect {
  const g = new THREE.Group();
  const spinner = new THREE.Group();
  const HOME = new THREE.Vector3(-12.5, 14, -1);
  const beams: THREE.ShaderMaterial[] = [];
  const glints: THREE.Sprite[] = [];
  return {
    id: 'disco',
    look: { pos: [-3, 9, 24], target: [-11, 11, 0] },
    build(c) {
      const ball = new THREE.Mesh(
        new THREE.IcosahedronGeometry(1.75, 3),
        new THREE.MeshStandardMaterial({ color: '#e9ecf5', metalness: 1, roughness: 0.14, flatShading: true, envMap: c.env(), envMapIntensity: 2.2 }),
      );
      spinner.add(ball);
      const string = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 40, 6), new THREE.MeshBasicMaterial({ color: '#888' }));
      string.position.y = 21.7;
      // light beams from the centre of the ball
      for (let i = 0; i < 16; i++) {
        const geo = new THREE.ConeGeometry(1.4, 30, 20, 1, true);
        geo.translate(0, -15, 0);
        geo.rotateX(Math.PI);
        const mat = new THREE.ShaderMaterial({
          vertexShader: BEAM_VERT,
          fragmentShader: BEAM_FRAG,
          uniforms: { uColor: { value: new THREE.Color(PARTY[i % PARTY.length]) }, uAmt: { value: 0 } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        beams.push(mat);
        const beam = new THREE.Mesh(geo, mat);
        // point the beam outwards (cone axis is +Y after the flip): mostly down and sideways, not across the board
        const d = new THREE.Vector3(rand(-1, 0.6), rand(-1, 0.25), rand(-0.9, 0.35)).normalize();
        beam.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), d);
        spinner.add(beam);
      }
      for (let i = 0; i < 26; i++) {
        const s = glowSprite('#ffffff', 0.9);
        s.position.copy(new THREE.Vector3().randomDirection().multiplyScalar(1.8));
        glints.push(s);
        spinner.add(s);
      }
      const light = new THREE.PointLight('#ff9ff0', 30, 30, 1.6);
      g.add(spinner, string, light);
      return g;
    },
    update(dt, a, c) {
      const e = smooth(Math.min(1, a));
      g.position.set(HOME.x, HOME.y + (1 - e) * 22, HOME.z);
      spinner.rotation.y += dt * (0.5 + c.amount('max') * 0.8);
      beams.forEach((m, i) => (m.uniforms.uAmt.value = e * c.glow * (0.55 + 0.45 * Math.sin(c.time * 3 + i))));
      glints.forEach((s, i) => (s.material.opacity = e * Math.max(0, Math.sin(c.time * 7 + i * 2.3))));
    },
  };
}

// ───────────────────────────── Balloner ─────────────────────────────

export function balloons(): Effect {
  const N = 260;
  let mesh: THREE.InstancedMesh | null = null;
  const items: { p: THREE.Vector3; v: number; s: number; ph: number }[] = [];
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const sc = new THREE.Vector3();
  const e = new THREE.Euler();
  const place = (it: { p: THREE.Vector3 }, bottom: boolean) => {
    let x = rand(-170, 170);
    let z = rand(-320, -25);
    if (Math.random() < 0.25) {
      // a few in front, but never in front of the board
      z = rand(-25, 12);
      x = (Math.random() < 0.5 ? -1 : 1) * rand(17, 60);
    }
    it.p.set(x, bottom ? rand(-30, -8) : rand(-10, 140), z);
  };
  return {
    id: 'balloons',
    look: LOOK.wide,
    build(c) {
      const body = new THREE.SphereGeometry(1, 20, 14);
      const pos = body.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const y = pos.getY(i);
        const k = y < 0 ? 1 + y * 0.18 : 1;
        pos.setXYZ(i, pos.getX(i) * k, y * 1.18, pos.getZ(i) * k);
      }
      body.computeVertexNormals();
      const knot = new THREE.ConeGeometry(0.13, 0.28, 8);
      knot.translate(0, -1.3, 0);
      const geo = mergeGeometries([body, knot])!;
      mesh = new THREE.InstancedMesh(
        geo,
        new THREE.MeshStandardMaterial({ roughness: 0.22, metalness: 0.05, envMap: c.env(), envMapIntensity: 0.9 }),
        N,
      );
      const col = new THREE.Color();
      for (let i = 0; i < N; i++) {
        const it = { p: new THREE.Vector3(), v: rand(4, 9), s: rand(1.2, 2.4), ph: rand(0, 6) };
        place(it, false);
        items.push(it);
        mesh.setColorAt(i, col.set(pick(PARTY)));
      }
      mesh.frustumCulled = false;
      return mesh;
    },
    update(dt, a, c) {
      if (!mesh) return;
      mesh.count = Math.floor(N * Math.min(1, a * 1.2));
      const lift = 1 + c.amount('float') * 1.5;
      items.forEach((it, i) => {
        it.p.y += it.v * dt * lift;
        if (it.p.y > 150) place(it, true);
        const sway = Math.sin(c.time * 0.6 + it.ph) * 0.3;
        e.set(Math.sin(c.time * 0.7 + it.ph) * 0.08, 0, sway * 0.4);
        q.setFromEuler(e);
        sc.setScalar(it.s);
        m.compose(new THREE.Vector3(it.p.x + sway * 4, it.p.y, it.p.z), q, sc);
        mesh!.setMatrixAt(i, m);
      });
      mesh.instanceMatrix.needsUpdate = true;
    },
  };
}

// ───────────────────────────── Portaler ─────────────────────────────

const SWIRL_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAmt;
  uniform vec3 uA;
  uniform vec3 uB;
  varying vec2 vUv;
  ${NOISE_GLSL}
  void main() {
    vec2 p = vUv * 2.0 - 1.0;
    float r = length(p);
    float ang = atan(p.y, p.x);
    float spiral = sin(ang * 3.0 + r * 9.0 - uTime * 4.0) * 0.5 + 0.5;
    float n = fbm(vec2(ang * 2.0 + uTime * 0.6, r * 4.0 - uTime * 1.5));
    vec3 col = mix(uA, uB, spiral * 0.6 + n * 0.6);
    float a = smoothstep(1.0, 0.85, r) * (0.35 + spiral * 0.5 + n * 0.5) * (0.5 + 0.8 * r) * uAmt;
    gl_FragColor = vec4(col * a * 0.7, 1.0);
  }
`;

export function portals(): Effect {
  const g = new THREE.Group();
  const items: { root: THREE.Group; ring: THREE.Mesh; disc: THREE.ShaderMaterial; glow: THREE.Sprite; home: THREE.Vector3 }[] = [];
  return {
    id: 'rings',
    look: LOOK.wide,
    build(c) {
      const specs: [THREE.Vector3, string, string][] = [
        [new THREE.Vector3(-16.5, 7.5, -4), '#3de1ff', '#a66bff'],
        [new THREE.Vector3(16.5, 10, -4), '#ff4dcf', '#ffd23f'],
      ];
      for (const [home, ca, cb] of specs) {
        const root = new THREE.Group();
        const ring = new THREE.Mesh(
          new THREE.TorusGeometry(3.4, 0.26, 20, 96),
          new THREE.MeshStandardMaterial({ color: '#20203a', metalness: 0.9, roughness: 0.25, emissive: ca, emissiveIntensity: 1.5, envMap: c.env() }),
        );
        const disc = new THREE.ShaderMaterial({
          vertexShader: `varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: SWIRL_FRAG,
          uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uA: { value: new THREE.Color(ca) }, uB: { value: new THREE.Color(cb) } },
          transparent: true,
          depthWrite: false,
          blending: THREE.AdditiveBlending,
          side: THREE.DoubleSide,
        });
        const glow = glowSprite(ca, 12, 0.22);
        root.add(ring, new THREE.Mesh(new THREE.CircleGeometry(3.3, 64), disc), glow);
        root.position.copy(home);
        root.lookAt(0, 7.4, 21.5);
        items.push({ root, ring, disc, glow, home });
        g.add(root);
      }
      return g;
    },
    update(dt, a, c) {
      items.forEach((it, i) => {
        const k = Math.min(1, a * 1.3);
        // pop open with a little elastic bounce
        const s = k <= 0 ? 0.001 : 1 + Math.sin(k * Math.PI * 2.5) * (1 - k) * 0.4;
        it.root.scale.setScalar(Math.max(0.001, s * smooth(k)));
        it.ring.rotation.z += dt * (i ? -1 : 1) * 0.8;
        it.disc.uniforms.uTime.value = c.time * (i ? -1 : 1);
        it.disc.uniforms.uAmt.value = a * c.glow;
        it.glow.material.opacity = 0.22 * a * c.glow;
        it.root.position.y = it.home.y + Math.sin(c.time * 0.8 + i * 2) * 0.4;
      });
    },
  };
}

// ───────────────────────────── Neongulv ─────────────────────────────

const GRID_VERT = /* glsl */ `
  varying vec3 vW;
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    vW = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const GRID_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAmt;
  uniform float uBeat;
  varying vec3 vW;
  void main() {
    vec2 g = vW.xz / 7.0;
    vec2 d = abs(fract(g - 0.5) - 0.5) / fwidth(g);
    float line = 1.0 - min(min(d.x, d.y), 1.0);
    float dist = length(vW.xz);
    float fade = exp(-dist * 0.0035);
    vec3 col = mix(vec3(1.0, 0.15, 0.85), vec3(0.15, 0.85, 1.0), 0.5 + 0.5 * sin(vW.x * 0.012 + uTime * 0.6));
    float wave = smoothstep(6.0, 0.0, abs(dist - mod(uTime * 60.0, 500.0))) * 1.5;
    float glow = line * (1.2 + uBeat * 0.8) + wave * (0.25 + line);
    gl_FragColor = vec4(col * glow * fade * uAmt * 1.6, 1.0);
  }
`;

export function neonFloor(): Effect {
  let mat: THREE.ShaderMaterial | null = null;
  const snow = new THREE.Color('#7d8cc4');
  const night = new THREE.Color('#150a2e');
  return {
    id: 'grid',
    look: LOOK.ground,
    build(c) {
      mat = new THREE.ShaderMaterial({
        vertexShader: GRID_VERT,
        fragmentShader: GRID_FRAG,
        uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uBeat: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      });
      return new THREE.Mesh(c.world.ground.geometry, mat);
    },
    update(_dt, a, c) {
      if (!mat) return;
      mat.uniforms.uTime.value = c.time;
      mat.uniforms.uAmt.value = a;
      mat.uniforms.uBeat.value = c.beat;
      c.world.ground.material.color.copy(snow).lerp(night, a * 0.9);
    },
  };
}

// ───────────────────────────── Konfetti-sne ─────────────────────────────

const CONFETTI_VERT = /* glsl */ `
  attribute vec4 seed; // phase, fall speed, spin, when it appears (0–1)
  attribute vec3 color;
  uniform float uTime;
  uniform float uFall;
  uniform float uScale;
  varying vec3 vCol;
  varying float vAng;
  varying float vFlip;
  varying float vSeed;
  void main() {
    vec3 p = position;
    // falls (or rises, without gravity) and wraps round inside a box 90 high
    p.y = mod(p.y - uFall * (0.6 + seed.y), 90.0);
    p.x += sin(uTime * (0.6 + seed.x) + seed.x * 30.0) * 1.6;
    p.z += cos(uTime * (0.5 + seed.y) + seed.x * 20.0) * 1.6;
    vCol = color;
    vSeed = seed.w;
    vAng = seed.z * 6.2832 + uTime * (seed.z - 0.5) * 5.0;
    vFlip = cos(uTime * (2.0 + seed.y * 3.0) + seed.x * 10.0);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_PointSize = min(0.55 * uScale / -mv.z, 46.0);
    gl_Position = projectionMatrix * mv;
  }
`;
const CONFETTI_FRAG = /* glsl */ `
  uniform float uAmt;
  varying vec3 vCol;
  varying float vAng;
  varying float vFlip;
  varying float vSeed;
  void main() {
    if (vSeed > uAmt) discard;
    vec2 p = gl_PointCoord - 0.5;
    float c = cos(vAng);
    float s = sin(vAng);
    p = vec2(c * p.x - s * p.y, s * p.x + c * p.y);
    // a strip of paper that flips over as it tumbles
    if (abs(p.x) > 0.36 || abs(p.y) > 0.17 * max(abs(vFlip), 0.12)) discard;
    gl_FragColor = vec4(vCol * (0.55 + 0.45 * abs(vFlip)), 1.0);
  }
`;

/** The snow turns into tumbling paper confetti (and rises when gravity is switched off). */
export function confettiSnow(): Effect {
  let mat: THREE.ShaderMaterial | null = null;
  let fall = 0;
  return {
    id: 'confetti',
    look: LOOK.board,
    build() {
      const N = 2600;
      const pos = new Float32Array(N * 3);
      const col = new Float32Array(N * 3);
      const seed = new Float32Array(N * 4);
      const colors = [...PARTY, '#ffffff', '#ffe08a'].map((c) => new THREE.Color(c));
      for (let i = 0; i < N; i++) {
        pos.set([rand(-75, 75), rand(0, 90), rand(-120, 21)], i * 3);
        colors[i % colors.length].toArray(col, i * 3);
        seed.set([Math.random(), Math.random(), Math.random(), Math.random()], i * 4);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
      mat = new THREE.ShaderMaterial({
        vertexShader: CONFETTI_VERT,
        fragmentShader: CONFETTI_FRAG,
        uniforms: { uTime: { value: 0 }, uFall: { value: 0 }, uScale: { value: 800 }, uAmt: { value: 0 } },
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      return pts;
    },
    update(dt, a, c) {
      // the real snow makes way for the confetti
      c.world.snow.material.opacity = 0.8 * (1 - a);
      c.world.snow.visible = a < 0.99;
      if (!mat) return;
      fall += dt * 4.5 * (1 - 2 * c.amount('float')) * (1 + c.amount('max') * 0.5);
      mat.uniforms.uTime.value = c.time;
      mat.uniforms.uFall.value = fall;
      mat.uniforms.uScale.value = 540 * c.pixelScale;
      mat.uniforms.uAmt.value = a;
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
    float star = max(smoothstep(0.08, 0.0, abs(p.x)) * smoothstep(0.5, 0.0, abs(p.y)), smoothstep(0.08, 0.0, abs(p.y)) * smoothstep(0.5, 0.0, abs(p.x)));
    star += smoothstep(0.18, 0.0, length(p));
    gl_FragColor = vec4(vec3(2.0, 2.0, 2.4) * star * vA * uAmt, 1.0);
  }
`;

/** The crystal cubes themselves are restyled by the board; this adds the glitter around them. */
export function crystalSparkles(): Effect {
  let mat: THREE.ShaderMaterial | null = null;
  return {
    id: 'crystal',
    look: LOOK.board,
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
