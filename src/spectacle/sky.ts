import * as THREE from 'three';
import { NOISE_GLSL, Streaks, boardSky, canvasTexture, glowSprite, lookAt, skyPoint, smooth } from './common.ts';
import { LOOK, type Effect, type SpecCtx } from './types.ts';
import { pick, rand } from '../engine/util.ts';

// ───────────────────────────── Nordlys ─────────────────────────────

const AURORA_VERT = /* glsl */ `
  uniform float uTime;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vec3 p = position;
    float w = sin(uv.x * 9.0 + uTime * 0.35) * 0.5 + sin(uv.x * 23.0 - uTime * 0.5) * 0.25;
    p += normalize(vec3(p.x, 0.0, p.z)) * w * 50.0 * (0.4 + uv.y);
    p.y += sin(uv.x * 5.0 + uTime * 0.2) * 22.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
const AURORA_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAmt;
  uniform vec3 uLow;
  uniform vec3 uHigh;
  varying vec2 vUv;
  ${NOISE_GLSL}
  void main() {
    float x = vUv.x;
    float rays = pow(fbm(vec2(x * 70.0, uTime * 0.22)), 2.0) * 2.0 + 0.2;
    float fold = 0.55 + 0.45 * sin(x * 38.0 + fbm(vec2(x * 7.0, uTime * 0.08)) * 7.0);
    float y = vUv.y;
    float vert = smoothstep(0.0, 0.07, y) * pow(1.0 - y, 1.7);
    float edge = smoothstep(0.0, 0.12, x) * smoothstep(1.0, 0.88, x);
    vec3 col = mix(uLow, uHigh, smoothstep(0.12, 0.8, y));
    gl_FragColor = vec4(col * rays * fold * vert * edge * uAmt * 1.5, 1.0);
  }
`;

function auroraCurtain(r: number, a0: number, a1: number, base: number, height: number, low: string, high: string): THREE.Mesh {
  const g = new THREE.PlaneGeometry(1, 1, 180, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  const uv = g.attributes.uv as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    const a = THREE.MathUtils.degToRad(a0 + (a1 - a0) * u);
    const rr = r + Math.sin(u * 7) * 60;
    p.setXYZ(i, Math.sin(a) * rr, base + v * height, -Math.cos(a) * rr);
  }
  g.computeBoundingSphere();
  return new THREE.Mesh(
    g,
    new THREE.ShaderMaterial({
      vertexShader: AURORA_VERT,
      fragmentShader: AURORA_FRAG,
      uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uLow: { value: new THREE.Color(low) }, uHigh: { value: new THREE.Color(high) } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    }),
  );
}

export function aurora(): Effect {
  const curtains: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  return {
    id: 'aurora',
    look: LOOK.sky,
    build() {
      const g = new THREE.Group();
      const specs: [number, number, number, number, number, string, string][] = [
        [900, -65, 5, 110, 340, '#1dff8c', '#8a3dff'],
        [1050, -20, 50, 150, 320, '#22e6c8', '#ff4dcf'],
        [820, 15, 70, 100, 280, '#4dff6a', '#3d7bff'],
      ];
      for (const s of specs) {
        const m = auroraCurtain(...s) as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
        curtains.push(m);
        g.add(m);
      }
      return g;
    },
    update(_dt, a, c) {
      curtains.forEach((m, i) => {
        m.material.uniforms.uTime.value = c.time * (1 + i * 0.15) + i * 10;
        m.material.uniforms.uAmt.value = a * c.glow * (0.85 + 0.15 * Math.sin(c.time * 0.5 + i));
      });
    },
  };
}

// ───────────────────────────── Stjerneskud og meteorer ─────────────────────────────

interface Flyer {
  t: number;
  dur: number;
  from: THREE.Vector3;
  to: THREE.Vector3;
  color: THREE.Color;
  w: number;
}

interface ShowerOpts {
  id: string;
  look: Effect['look'];
  count: number;
  every: [number, number];
  width: [number, number];
  colors: string[];
  dur: [number, number];
  tail: number;
  spawn: () => { from: THREE.Vector3; to: THREE.Vector3 };
  heads?: boolean;
}

function shower(o: ShowerOpts): Effect {
  const streaks = new Streaks(o.count, 2.2);
  const flyers: (Flyer | null)[] = new Array(o.count).fill(null);
  const heads: THREE.Sprite[] = [];
  let timer = 0;
  const tail = new THREE.Vector3();
  const head = new THREE.Vector3();
  return {
    id: o.id,
    look: o.look,
    build() {
      const g = new THREE.Group();
      g.add(streaks.mesh);
      if (o.heads) {
        for (let i = 0; i < o.count; i++) {
          const s = glowSprite('#ffcf8a', 30);
          s.visible = false;
          heads.push(s);
          g.add(s);
        }
      }
      return g;
    },
    update(dt, a, c) {
      timer -= dt;
      if (timer <= 0 && a > 0.05) {
        timer = rand(...o.every) / (0.3 + a * (1 + c.amount('max')));
        const i = flyers.findIndex((f) => !f);
        if (i >= 0) {
          const { from, to } = o.spawn();
          flyers[i] = { t: 0, dur: rand(...o.dur), from, to, color: new THREE.Color(pick(o.colors)).multiplyScalar(2.2), w: rand(...o.width) };
        }
      }
      const cam = c.camera.position;
      flyers.forEach((f, i) => {
        if (!f) {
          streaks.hide(i);
          if (heads[i]) heads[i].visible = false;
          return;
        }
        f.t += dt;
        const p = Math.min(1, f.t / f.dur);
        const e = 1 - (1 - p) * (1 - p);
        head.lerpVectors(f.from, f.to, e);
        tail.lerpVectors(f.from, f.to, Math.max(0, e - o.tail));
        const alpha = Math.sin(p * Math.PI) * a;
        streaks.set(i, tail, head, f.w, f.color, alpha, cam);
        if (heads[i]) {
          heads[i].visible = true;
          heads[i].position.copy(head);
          heads[i].material.opacity = alpha;
        }
        if (p >= 1) flyers[i] = null;
      });
      streaks.commit();
    },
  };
}

export const shootingStars = (): Effect =>
  shower({
    id: 'shooting',
    look: LOOK.sky,
    count: 8,
    every: [0.5, 1.8],
    width: [2.5, 4],
    colors: ['#ffffff', '#cfe8ff', '#fff2c4'],
    dur: [0.6, 1.0],
    tail: 0.28,
    spawn: () => {
      const from = skyPoint(rand(-70, 70), rand(25, 55), 950);
      const to = from.clone().add(new THREE.Vector3(rand(-1, 1) * 420, -rand(150, 300), rand(-60, 60)));
      return { from, to };
    },
  });

export const meteors = (): Effect =>
  shower({
    id: 'meteors',
    look: LOOK.sky,
    count: 14,
    every: [0.12, 0.5],
    width: [7, 12],
    colors: ['#ffb347', '#ff7a2f', '#ffe08a'],
    dur: [1.1, 1.8],
    tail: 0.35,
    heads: true,
    spawn: () => {
      const from = skyPoint(rand(-60, 60), rand(40, 65), 900);
      const to = skyPoint(rand(-70, 70), rand(4, 9), 700);
      return { from, to };
    },
  });

// ───────────────────────────── Kæmpemåne ─────────────────────────────

function moonTexture(): THREE.CanvasTexture {
  return canvasTexture(1024, 512, (ctx) => {
    ctx.fillStyle = '#c4beb2';
    ctx.fillRect(0, 0, 1024, 512);
    // dark "seas"
    for (let i = 0; i < 16; i++) {
      const x = rand(0, 1024);
      const y = rand(80, 430);
      const r = rand(40, 140);
      const g = ctx.createRadialGradient(x, y, 0, x, y, r);
      g.addColorStop(0, 'rgba(70,68,72,0.55)');
      g.addColorStop(1, 'rgba(70,68,72,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.ellipse(x, y, r * 1.4, r, rand(0, 3), 0, Math.PI * 2);
      ctx.fill();
    }
    // speckles
    for (let i = 0; i < 9000; i++) {
      const v = rand(120, 230);
      ctx.fillStyle = `rgba(${v},${v},${v - 6},0.35)`;
      ctx.fillRect(rand(0, 1024), rand(0, 512), 2, 2);
    }
    // craters: dark bowl, bright rim on one side
    for (let i = 0; i < 320; i++) {
      const r = Math.pow(Math.random(), 2.2) * 34 + 2.5;
      const x = rand(0, 1024);
      const y = rand(r, 512 - r);
      const g = ctx.createRadialGradient(x + r * 0.2, y + r * 0.2, r * 0.1, x, y, r);
      g.addColorStop(0, 'rgba(60,58,62,0.55)');
      g.addColorStop(0.8, 'rgba(90,88,92,0.25)');
      g.addColorStop(1, 'rgba(90,88,92,0)');
      ctx.fillStyle = g;
      ctx.beginPath();
      ctx.arc(x, y, r, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(245,242,235,0.45)';
      ctx.lineWidth = Math.max(1, r * 0.12);
      ctx.beginPath();
      ctx.arc(x, y, r, Math.PI * 0.9, Math.PI * 1.7);
      ctx.stroke();
    }
  });
}

export function giantMoon(): Effect {
  const g = new THREE.Group();
  // to the left of the board, as seen from the board camera
  const HOME = boardSky(-32, 10, 1000);
  let halo: THREE.Sprite | null = null;
  return {
    id: 'moon',
    look: lookAt(HOME, [9, 6, 34]),
    build() {
      const tex = moonTexture();
      const m = new THREE.Mesh(
        new THREE.SphereGeometry(150, 96, 48),
        new THREE.MeshStandardMaterial({ map: tex, emissive: '#fff4e0', emissiveMap: tex, emissiveIntensity: 0.95, roughness: 1, fog: false }),
      );
      m.rotation.set(0.2, -1.2, 0.1);
      halo = glowSprite('#ffe9c4', 1000, 0.26);
      g.add(halo, m);
      return g;
    },
    update(dt, a, c) {
      // it rises from behind the city and inflates (with a little wobble)
      const e = smooth(Math.min(1, a * 1.1));
      g.position.set(HOME.x, HOME.y - (1 - e) * 330, HOME.z);
      const s = 0.25 + 0.75 * e + Math.sin(c.time * 1.3) * 0.006;
      g.scale.setScalar(s);
      g.children[1].rotation.y += dt * 0.01;
      c.world.moon.visible = a < 0.4;
      if (halo) halo.material.opacity = 0.26 * c.glow;
    },
  };
}

// ───────────────────────────── Planeter ─────────────────────────────

const PLANET_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  void main() {
    vUv = uv;
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vV = normalize(-mv.xyz);
    gl_Position = projectionMatrix * mv;
  }
`;
const PLANET_FRAG = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uLight;
  uniform vec3 uAtmo;
  uniform float uAmt;
  varying vec3 vN;
  varying vec3 vV;
  varying vec2 vUv;
  void main() {
    vec3 tex = texture2D(uMap, vUv).rgb;
    float l = max(dot(normalize(vN), uLight), 0.0);
    float rim = pow(1.0 - max(dot(normalize(vN), vV), 0.0), 3.0);
    vec3 col = tex * (0.1 + 1.25 * l) + uAtmo * rim * (0.4 + l);
    gl_FragColor = vec4(col * uAmt, 1.0);
  }
`;
const RING_FRAG = /* glsl */ `
  uniform float uAmt;
  uniform float uIn;
  uniform float uOut;
  varying vec3 vPos;
  ${NOISE_GLSL}
  void main() {
    float r = length(vPos.xy);
    float t = (r - uIn) / (uOut - uIn);
    float bands = 0.55 + 0.45 * sin(t * 70.0) * sin(t * 23.0 + 1.0);
    bands *= smoothstep(0.0, 0.05, t) * smoothstep(1.0, 0.85, t) * (0.6 + 0.4 * vnoise(vec2(t * 160.0, 0.5)));
    bands *= 1.0 - smoothstep(0.42, 0.45, t) * smoothstep(0.5, 0.47, t);
    vec3 col = mix(vec3(0.95, 0.85, 0.65), vec3(0.65, 0.5, 0.35), t);
    gl_FragColor = vec4(col * 1.1, bands * 0.85 * uAmt);
  }
`;

function bandTexture(colors: string[], spot: boolean): THREE.CanvasTexture {
  return canvasTexture(1024, 512, (ctx) => {
    for (let y = 0; y < 512; y++) {
      const k = (Math.sin(y * 0.045) + Math.sin(y * 0.11 + 1) * 0.6 + Math.sin(y * 0.021) * 0.8) * 0.5 + 0.5;
      ctx.fillStyle = colors[Math.min(colors.length - 1, Math.floor(k * colors.length))];
      ctx.fillRect(0, y, 1024, 1);
    }
    // swirls
    for (let i = 0; i < 1400; i++) {
      const y = rand(0, 512);
      ctx.fillStyle = `${pick(colors)}55`;
      ctx.beginPath();
      ctx.ellipse(rand(0, 1024), y, rand(10, 60), rand(1, 4), 0, 0, Math.PI * 2);
      ctx.fill();
    }
    if (spot) {
      ctx.fillStyle = '#b8462e';
      ctx.beginPath();
      ctx.ellipse(640, 330, 58, 30, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#f2c9a0';
      ctx.lineWidth = 6;
      ctx.stroke();
    }
  });
}

function planet(radius: number, tex: THREE.Texture, atmo: string): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius, 64, 32),
    new THREE.ShaderMaterial({
      vertexShader: PLANET_VERT,
      fragmentShader: PLANET_FRAG,
      uniforms: { uMap: { value: tex }, uLight: { value: new THREE.Vector3(0, 0, 1) }, uAtmo: { value: new THREE.Color(atmo) }, uAmt: { value: 0 } },
    }),
  );
}

export function planets(): Effect {
  const g = new THREE.Group();
  const list: { m: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>; home: THREE.Vector3; spin: number }[] = [];
  let ring: THREE.Mesh<THREE.RingGeometry, THREE.ShaderMaterial> | null = null;
  const light = new THREE.Vector3(-0.8, 0.35, 0.5).normalize();
  const lv = new THREE.Vector3();
  return {
    id: 'planets',
    look: lookAt(boardSky(3, 20, 1000), [0, 5, 32]),
    build() {
      const giant = planet(105, bandTexture(['#f3e2c3', '#d9b382', '#b9824e', '#f6ead4', '#c9935f', '#8f5a35'], true), '#ffd9a8');
      const red = planet(36, bandTexture(['#b34724', '#cf6a3a', '#8e3518', '#e08a55'], false), '#ff9a6b');
      const ice = planet(26, bandTexture(['#8fe3ff', '#5cb8e6', '#d9f6ff', '#3f8fc4'], false), '#9be8ff');
      list.push({ m: giant, home: boardSky(-11, 21.5, 1150), spin: 0.03 });
      list.push({ m: red, home: boardSky(14, 23, 1250), spin: 0.06 });
      list.push({ m: ice, home: boardSky(21, 18.5, 1300), spin: 0.08 });
      ring = new THREE.Mesh(
        new THREE.RingGeometry(145, 255, 160, 1),
        new THREE.ShaderMaterial({
          vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
          fragmentShader: RING_FRAG,
          uniforms: { uAmt: { value: 0 }, uIn: { value: 145 }, uOut: { value: 255 } },
          transparent: true,
          depthWrite: false,
          side: THREE.DoubleSide,
        }),
      );
      ring.rotation.set(1.28, 0.2, 0.42);
      giant.add(ring);
      giant.rotation.z = 0.35;
      for (const p of list) g.add(p.m);
      return g;
    },
    update(dt, a, c) {
      const e = smooth(Math.min(1, a));
      lv.copy(light).transformDirection(c.camera.matrixWorldInverse);
      list.forEach((p, i) => {
        const k = smooth(Math.min(1, Math.max(0, e * 1.4 - i * 0.2)));
        p.m.position.copy(p.home).multiplyScalar(1 + (1 - k) * 0.3);
        p.m.scale.setScalar(Math.max(0.001, k));
        p.m.rotation.y += dt * p.spin;
        p.m.material.uniforms.uLight.value.copy(lv);
        p.m.material.uniforms.uAmt.value = k;
      });
      if (ring) ring.material.uniforms.uAmt.value = e;
    },
  };
}

// ───────────────────────────── Galakse ─────────────────────────────

const GALAXY_VERT = /* glsl */ `
  attribute float size;
  attribute vec3 color;
  uniform float uScale;
  varying vec3 vCol;
  void main() {
    vCol = color;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = size * uScale * (1000.0 / -mv.z);
    gl_Position = projectionMatrix * mv;
  }
`;
const GALAXY_FRAG = /* glsl */ `
  uniform float uAmt;
  varying vec3 vCol;
  void main() {
    float d = length(gl_PointCoord - 0.5);
    float a = smoothstep(0.5, 0.0, d);
    gl_FragColor = vec4(vCol * a * a * uAmt * 1.6, 1.0);
  }
`;

const GALAXY_AT = boardSky(-24, 19, 1350);

export function galaxy(): Effect {
  const outer = new THREE.Group();
  const spin = new THREE.Group();
  let mat: THREE.ShaderMaterial | null = null;
  let core: THREE.Sprite | null = null;
  return {
    id: 'galaxy',
    look: lookAt(GALAXY_AT, [6, 5, 30]),
    build() {
      const N = 42000;
      const pos = new Float32Array(N * 3);
      const col = new Float32Array(N * 3);
      const size = new Float32Array(N);
      const inner = new THREE.Color('#ffe2b0');
      const arms = [new THREE.Color('#6f8cff'), new THREE.Color('#ff6fd8'), new THREE.Color('#7ad8ff')];
      const c = new THREE.Color();
      for (let i = 0; i < N; i++) {
        const arm = i % 3;
        const r = Math.pow(Math.random(), 1.6);
        const ang = (arm / 3) * Math.PI * 2 + r * 6.2;
        const spread = 0.28 * (1 - r * 0.55);
        const rx = Math.pow(Math.random(), 3) * (Math.random() < 0.5 ? 1 : -1) * spread;
        const rz = Math.pow(Math.random(), 3) * (Math.random() < 0.5 ? 1 : -1) * spread;
        const ry = (Math.random() - 0.5) * 0.12 * (1 - r);
        pos.set([Math.cos(ang) * r + rx, ry, Math.sin(ang) * r + rz], i * 3);
        c.copy(inner).lerp(arms[arm], Math.min(1, r * 1.3)).multiplyScalar(0.75 + r * 0.5);
        c.toArray(col, i * 3);
        size[i] = rand(0.6, 1.6);
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
      geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
      geo.setAttribute('size', new THREE.BufferAttribute(size, 1));
      mat = new THREE.ShaderMaterial({
        vertexShader: GALAXY_VERT,
        fragmentShader: GALAXY_FRAG,
        uniforms: { uScale: { value: 4.2 }, uAmt: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      });
      const pts = new THREE.Points(geo, mat);
      pts.frustumCulled = false;
      spin.add(pts);
      core = glowSprite('#ffd9a0', 0.28, 0.4);
      outer.add(spin, core);
      outer.position.copy(GALAXY_AT);
      outer.rotation.set(1.05, 0.25, 0.35);
      return outer;
    },
    update(dt, a, c) {
      const e = smooth(Math.min(1, a));
      outer.scale.setScalar(Math.max(0.001, 380 * e));
      spin.rotation.y += dt * (0.04 + (1 - e) * 1.5 + c.amount('max') * 0.05);
      if (mat) {
        mat.uniforms.uAmt.value = e * c.glow;
        mat.uniforms.uScale.value = 4.2 * c.pixelScale;
      }
      if (core) core.material.opacity = 0.4 * e * c.glow;
    },
  };
}

// ───────────────────────────── Sort hul ─────────────────────────────

const DISK_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uAmt;
  uniform float uIn;
  uniform float uOut;
  uniform float uGain;
  varying vec3 vPos;
  ${NOISE_GLSL}
  void main() {
    float r = length(vPos.xy);
    float t = clamp((r - uIn) / (uOut - uIn), 0.0, 1.0);
    float ang = atan(vPos.y, vPos.x);
    float swirl = fbm(vec2(ang * 3.0 + t * 6.0 - uTime * 1.6, t * 7.0 - uTime * 0.4));
    float heat = pow(1.0 - t, 2.2);
    vec3 col = mix(vec3(1.0, 0.25, 0.05), vec3(1.0, 0.75, 0.35), heat);
    col = mix(col, vec3(1.0, 0.97, 0.9), pow(heat, 4.0));
    float doppler = 1.0 + 0.7 * sin(ang + 0.4);
    float a = (0.35 + swirl * 1.2) * heat * 1.5 * doppler * smoothstep(0.0, 0.04, t) * uAmt * uGain;
    gl_FragColor = vec4(col * a, 1.0);
  }
`;

const BLACK_HOLE_AT = boardSky(3, 21.5, 1200);

export function blackHole(): Effect {
  const g = new THREE.Group();
  const mats: THREE.ShaderMaterial[] = [];
  let halo: THREE.Mesh | null = null;
  let photon: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null = null;
  let haze: THREE.Sprite | null = null;
  const diskMat = (inner: number, outer: number, gain = 1) => {
    const m = new THREE.ShaderMaterial({
      vertexShader: `varying vec3 vPos; void main() { vPos = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
      fragmentShader: DISK_FRAG,
      uniforms: { uTime: { value: 0 }, uAmt: { value: 0 }, uIn: { value: inner }, uOut: { value: outer }, uGain: { value: gain } },
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      side: THREE.DoubleSide,
    });
    mats.push(m);
    return m;
  };
  return {
    id: 'blackhole',
    look: lookAt(BLACK_HOLE_AT, [0, 5, 30]),
    build() {
      const hole = new THREE.Mesh(new THREE.SphereGeometry(44, 48, 24), new THREE.MeshBasicMaterial({ color: '#000000', fog: false }));
      const disk = new THREE.Mesh(new THREE.RingGeometry(54, 210, 160, 6), diskMat(54, 210));
      disk.rotation.x = Math.PI / 2 - 0.2;
      // the light bent over and under the hole (the "Interstellar" halo)
      halo = new THREE.Mesh(new THREE.RingGeometry(47, 120, 128, 4), diskMat(47, 120, 0.45));
      photon = new THREE.Mesh(
        new THREE.RingGeometry(44.5, 47.5, 128),
        new THREE.MeshBasicMaterial({ color: new THREE.Color(3, 2.3, 1.6), transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
      );
      haze = glowSprite('#ff8a3d', 420, 0.12);
      g.add(haze, disk, hole, halo, photon);
      g.position.copy(BLACK_HOLE_AT);
      return g;
    },
    update(_dt, a, c) {
      const e = smooth(Math.min(1, a));
      g.scale.setScalar(Math.max(0.001, e * 1.3));
      for (const m of mats) {
        m.uniforms.uTime.value = c.time;
        m.uniforms.uAmt.value = e * c.glow;
      }
      if (haze) haze.material.opacity = 0.12 * e * c.glow;
      // halo and photon ring always face the camera
      halo?.lookAt(c.camera.position);
      photon?.lookAt(c.camera.position);
      if (photon) photon.material.opacity = e;
    },
  };
}

// ───────────────────────────── Lyshastighed ─────────────────────────────

export function warp(): Effect {
  const COUNT = 170;
  const streaks = new Streaks(COUNT, 1.2);
  const VP = new THREE.Vector3(0, 40, -1500);
  const lines = Array.from({ length: COUNT }, () => ({ s: Math.random(), target: new THREE.Vector3(), color: new THREE.Color(), speed: rand(0.25, 0.5) }));
  const reset = (l: (typeof lines)[number]) => {
    const ang = rand(-0.3, Math.PI + 0.3);
    const r = rand(40, 260);
    l.target.set(Math.cos(ang) * r * 1.6, 30 + Math.sin(ang) * r, -70);
    l.color.set(pick(['#ffffff', '#9fe8ff', '#ff9ff0', '#c9b4ff'])).multiplyScalar(1.8);
    l.speed = rand(0.25, 0.5);
  };
  lines.forEach(reset);
  const head = new THREE.Vector3();
  const tail = new THREE.Vector3();
  return {
    id: 'warp',
    look: { pos: [0, 6, 32], target: [0, 40, -400] },
    build() {
      return streaks.mesh;
    },
    update(dt, a, c) {
      const boost = 1 + c.amount('max') * 0.8;
      lines.forEach((l, i) => {
        l.s += dt * l.speed * (0.15 + l.s * 1.8) * boost;
        if (l.s > 1) {
          l.s = 0;
          reset(l);
        }
        head.lerpVectors(VP, l.target, l.s);
        tail.lerpVectors(VP, l.target, Math.max(0, l.s - 0.08 - l.s * 0.12));
        streaks.set(i, tail, head, 1 + l.s * 5, l.color, a * c.glow * Math.min(1, l.s * 4), c.camera.position);
      });
      streaks.commit();
    },
  };
}

// ───────────────────────────── Himlen selv ─────────────────────────────

/** Effects that only turn a dial on the sky shader. */
export function skyDial(id: string, uniform: 'uNebula' | 'uRainbow', look: Effect['look']): Effect {
  return {
    id,
    look,
    build: () => null,
    update(_dt: number, a: number, c: SpecCtx) {
      c.world.sky.material.uniforms[uniform].value = a * (0.4 + 0.6 * c.glow);
    },
  };
}
