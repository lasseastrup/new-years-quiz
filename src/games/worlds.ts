import * as THREE from 'three';
import type { WorldId } from '../content/questions.ts';
import { NOISE_GLSL } from '../spectacle/common.ts';
import { Rng, Scatter, type Placement } from './kit.ts';
import { PROPS, type Hero } from './props.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The five worlds of round 2 – Stuen, Slikland, Skoven, Havet and Månen –
//  built from code: sky, ground, light, water and scenery. Racerløbet drives
//  through them and Skattejagt walks around in them.
// ─────────────────────────────────────────────────────────────────────────────

export interface Theme {
  id: WorldId;
  /** "Slikland" */
  name: string;
  /** Sky gradient: top, middle, horizon. */
  sky: [string, string, string];
  sun: { az: number; el: number; color: string; size: number; glow: number };
  stars: number;
  fog: [string, number];
  hemi: [string, string, number];
  key: [string, number];
  exposure: number;
  /** strength, radius, threshold */
  bloom: [number, number, number];
  gravity: number;
  /** Rolling ground colours: low, high (multiplied with the texture). */
  ground: [string, string];
  water?: { level: number; deep: string; shallow: string };
}

export const THEMES: Record<WorldId, Theme> = {
  slik: {
    id: 'slik',
    name: 'Slikland',
    sky: ['#3fb6ff', '#9fe2ff', '#ffd0ec'],
    sun: { az: 40, el: 52, color: '#fff6e0', size: 0.035, glow: 0.5 },
    stars: 0,
    fog: ['#ffd8ef', 0.0032],
    hemi: ['#d9f3ff', '#ffb6d9', 1.25],
    key: ['#fff1dc', 1.6],
    exposure: 1.0,
    bloom: [0.32, 0.4, 0.92],
    gravity: 26,
    ground: ['#e3fff2', '#ffffff'],
  },
  stue: {
    id: 'stue',
    name: 'Stuen',
    sky: ['#140c08', '#24160f', '#3a2418'],
    sun: { az: -30, el: 30, color: '#9fb6ff', size: 0, glow: 0 },
    stars: 0,
    fog: ['#2a1a12', 0.0018],
    hemi: ['#ffd9b0', '#3a2414', 0.75],
    key: ['#a9bcff', 0.55],
    exposure: 1.05,
    bloom: [0.6, 0.45, 0.82],
    gravity: 26,
    ground: ['#ffffff', '#ffffff'],
  },
  maane: {
    id: 'maane',
    name: 'Månen',
    sky: ['#000003', '#02030a', '#0b0d1c'],
    sun: { az: -55, el: 34, color: '#fffaf0', size: 0.018, glow: 0.9 },
    stars: 1,
    fog: ['#05060e', 0.0011],
    hemi: ['#9aa6c8', '#1a1b24', 0.45],
    key: ['#fffaf0', 2.3],
    exposure: 1.0,
    bloom: [0.7, 0.5, 0.78],
    gravity: 7,
    ground: ['#8b8e99', '#d5d7de'],
  },
  skov: {
    id: 'skov',
    name: 'Skoven',
    sky: ['#121a44', '#4a4f96', '#ff9a5c'],
    sun: { az: 150, el: 4, color: '#ffb36b', size: 0.05, glow: 1.2 },
    stars: 0.35,
    fog: ['#4b4d86', 0.0052],
    hemi: ['#9fb0ff', '#2c4a2a', 0.85],
    key: ['#ffb070', 1.35],
    exposure: 1.05,
    bloom: [0.75, 0.5, 0.75],
    gravity: 26,
    ground: ['#7fa07a', '#e6ffd6'],
  },
  hav: {
    id: 'hav',
    name: 'Havet',
    sky: ['#2b4a9a', '#c773a6', '#ffbd6e'],
    sun: { az: 200, el: 9, color: '#ffcf86', size: 0.06, glow: 1.0 },
    stars: 0,
    fog: ['#f0a789', 0.0026],
    hemi: ['#ffd2b0', '#6a5a7a', 1.0],
    key: ['#ffc48a', 1.7],
    exposure: 1.0,
    bloom: [0.5, 0.45, 0.85],
    gravity: 26,
    ground: ['#e6cfa0', '#fff8e6'],
    water: { level: -0.9, deep: '#1d4f86', shallow: '#3fc4c8' },
  },
};

export function sunDir(t: Theme): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(t.sun.az);
  const el = THREE.MathUtils.degToRad(t.sun.el);
  return new THREE.Vector3(Math.sin(az) * Math.cos(el), Math.sin(el), -Math.cos(az) * Math.cos(el));
}

// ───────────────────────────── sky ─────────────────────────────

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    vec4 p = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    gl_Position = p.xyww;
  }
`;
const SKY_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uHorizon;
  uniform vec3 uSunDir; uniform vec3 uSunCol; uniform float uSunSize; uniform float uGlow;
  uniform float uTime;
  ${NOISE_GLSL}
  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    vec3 col = mix(uHorizon, uMid, smoothstep(-0.02, 0.22, h));
    col = mix(col, uTop, smoothstep(0.18, 0.85, h));
    // soft clouds near the horizon
    vec2 q = d.xz / max(0.08, h + 0.12) * 1.6;
    float c = fbm(q * 0.6 + vec2(uTime * 0.01, 0.0));
    col = mix(col, mix(uHorizon, vec3(1.0), 0.35), smoothstep(0.55, 0.85, c) * smoothstep(0.45, 0.05, h) * 0.35 * step(0.001, uGlow));
    // sun
    float s = dot(d, uSunDir);
    if (uSunSize > 0.0) {
      float disc = smoothstep(cos(uSunSize), cos(uSunSize * 0.85), s);
      col += uSunCol * disc * 3.0;
    }
    col += uSunCol * pow(max(s, 0.0), 12.0) * 0.35 * uGlow;
    col += uSunCol * pow(max(s, 0.0), 160.0) * 0.8 * uGlow;
    gl_FragColor = vec4(col, 1.0);
  }
`;

function buildSky(t: Theme): THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial> {
  const mat = new THREE.ShaderMaterial({
    vertexShader: SKY_VERT,
    fragmentShader: SKY_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    fog: false,
    uniforms: {
      uTop: { value: new THREE.Color(t.sky[0]) },
      uMid: { value: new THREE.Color(t.sky[1]) },
      uHorizon: { value: new THREE.Color(t.sky[2]) },
      uSunDir: { value: sunDir(t) },
      uSunCol: { value: new THREE.Color(t.sun.color) },
      uSunSize: { value: t.sun.size },
      uGlow: { value: t.sun.glow },
      uTime: { value: 0 },
    },
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(1600, 48, 24), mat);
  sky.renderOrder = -10;
  sky.frustumCulled = false;
  return sky;
}

const STAR_VERT = /* glsl */ `
  attribute float seed;
  uniform float uTime;
  uniform float uScale;
  varying float vA;
  void main() {
    vA = 0.55 + 0.45 * sin(uTime * (0.7 + seed * 2.5) + seed * 40.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (1.2 + seed * seed * 3.2) * uScale;
    gl_Position = projectionMatrix * mv;
  }
`;
const STAR_FRAG = /* glsl */ `
  varying float vA;
  uniform float uAmount;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    gl_FragColor = vec4(vec3(1.0, 0.97, 0.92) * 1.6, vA * uAmount * smoothstep(0.5, 0.0, r));
  }
`;

function buildStars(amount: number): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const n = 4500;
  const pos = new Float32Array(n * 3);
  const seed = new Float32Array(n);
  const v = new THREE.Vector3();
  for (let i = 0; i < n; i++) {
    v.randomDirection();
    v.y = Math.abs(v.y) * 0.98 + 0.02;
    v.normalize().multiplyScalar(1500);
    pos.set([v.x, v.y, v.z], i * 3);
    seed[i] = Math.random();
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('seed', new THREE.BufferAttribute(seed, 1));
  const mat = new THREE.ShaderMaterial({
    vertexShader: STAR_VERT,
    fragmentShader: STAR_FRAG,
    transparent: true,
    depthWrite: false,
    fog: false,
    uniforms: { uTime: { value: 0 }, uAmount: { value: amount }, uScale: { value: 1 } },
  });
  const p = new THREE.Points(g, mat);
  p.frustumCulled = false;
  p.renderOrder = -9;
  return p;
}

// ───────────────────────────── water ─────────────────────────────

const WATER_VERT = /* glsl */ `
  uniform float uTime;
  varying vec3 vWorld;
  float wave(vec2 p) {
    return sin(p.x * 0.09 + uTime * 1.1) * 0.22 + sin(p.y * 0.07 - uTime * 0.9) * 0.2
      + sin((p.x + p.y) * 0.21 + uTime * 1.9) * 0.08;
  }
  void main() {
    vec4 w = modelMatrix * vec4(position, 1.0);
    w.y += wave(w.xz);
    vWorld = w.xyz;
    gl_Position = projectionMatrix * viewMatrix * w;
  }
`;
const WATER_FRAG = /* glsl */ `
  uniform float uTime;
  uniform vec3 uDeep; uniform vec3 uShallow; uniform vec3 uSky; uniform vec3 uSunCol; uniform vec3 uSunDir;
  uniform vec3 uFogCol; uniform float uFogDensity;
  varying vec3 vWorld;
  ${NOISE_GLSL}
  void main() {
    vec2 p = vWorld.xz;
    // normal from a few moving noise layers
    float e = 0.6;
    float n0 = fbm(p * 0.08 + uTime * 0.05) + fbm(p * 0.21 - uTime * 0.08) * 0.5;
    float nx = fbm((p + vec2(e, 0.0)) * 0.08 + uTime * 0.05) + fbm((p + vec2(e, 0.0)) * 0.21 - uTime * 0.08) * 0.5;
    float nz = fbm((p + vec2(0.0, e)) * 0.08 + uTime * 0.05) + fbm((p + vec2(0.0, e)) * 0.21 - uTime * 0.08) * 0.5;
    vec3 n = normalize(vec3((n0 - nx) * 2.2, 1.0, (n0 - nz) * 2.2));
    vec3 v = normalize(cameraPosition - vWorld);
    float fres = pow(1.0 - max(dot(n, v), 0.0), 4.0);
    float dist = length(p);
    vec3 col = mix(uShallow, uDeep, smoothstep(60.0, 260.0, dist));
    col = mix(col, uSky, 0.15 + fres * 0.65);
    vec3 r = reflect(-v, n);
    float spec = pow(max(dot(r, uSunDir), 0.0), 220.0);
    col += uSunCol * spec * 6.0;
    col += uSunCol * pow(max(dot(r, uSunDir), 0.0), 18.0) * 0.18;
    float fog = 1.0 - exp(-pow(uFogDensity * length(cameraPosition - vWorld), 2.0));
    gl_FragColor = vec4(mix(col, uFogCol, fog), 1.0);
  }
`;

function buildWater(t: Theme): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const w = t.water!;
  const geo = new THREE.PlaneGeometry(3200, 3200, 160, 160);
  geo.rotateX(-Math.PI / 2);
  const mat = new THREE.ShaderMaterial({
    vertexShader: WATER_VERT,
    fragmentShader: WATER_FRAG,
    uniforms: {
      uTime: { value: 0 },
      uDeep: { value: new THREE.Color(w.deep) },
      uShallow: { value: new THREE.Color(w.shallow) },
      uSky: { value: new THREE.Color(t.sky[2]).lerp(new THREE.Color(t.sky[1]), 0.4) },
      uSunCol: { value: new THREE.Color(t.sun.color) },
      uSunDir: { value: sunDir(t) },
      uFogCol: { value: new THREE.Color(t.fog[0]) },
      uFogDensity: { value: t.fog[1] },
    },
  });
  const m = new THREE.Mesh(geo, mat);
  m.position.y = w.level;
  return m;
}

// ───────────────────────────── ground ─────────────────────────────

/** Each world's own rolling landscape (before the game flattens it where needed). */
function baseHeight(id: WorldId, x: number, z: number, craters: { x: number; z: number; r: number }[]): number {
  const n1 = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4);
  const n2 = Math.sin(x * 0.053 + z * 0.041) * 0.5 + Math.cos(x * 0.031 - z * 0.067) * 0.5;
  switch (id) {
    case 'slik':
      return n1 * 3.2 + n2 * 1.4;
    case 'stue':
      return 0;
    case 'skov':
      return n1 * 4 + n2 * 1.8;
    case 'hav':
      // sea floor – the game raises an island where it needs land
      return -4 + n2 * 0.7;
    case 'maane': {
      let h = n1 * 2.2 + n2 * 1.2;
      for (const c of craters) {
        const d = Math.hypot(x - c.x, z - c.z) / c.r;
        if (d < 1.6) {
          // bowl with a raised rim
          const bowl = d < 1 ? (d * d - 1) * 0.55 : 0;
          const rim = Math.exp(-Math.pow((d - 1) * 3.2, 2)) * 0.32;
          h += (bowl + rim) * c.r * 0.45;
        }
      }
      return h;
    }
  }
}

export interface WorldOpts {
  seed: number;
  /** Half-size of the playable/decorated area. */
  extent: number;
  /** May a prop of radius r stand at (x, z)? */
  free: (x: number, z: number, r: number) => boolean;
  /** Final ground height, given the world's own `base` height (the race flattens it under the track). */
  ground?: (x: number, z: number, base: number) => number;
  /** Special landmarks at fixed places (sofa, lighthouse, rocket …). */
  heroes?: Hero[];
  /** Keep scenery out of a zone (on top of `free`). */
  scenery?: number;
}

export interface GameWorld {
  theme: Theme;
  root: THREE.Group;
  heightAt(x: number, z: number): number;
  update(dt: number): void;
  /** Call before rendering with each camera (the sky follows the camera). */
  beforeRender(cam: THREE.Camera): void;
  /** Solid round obstacles (x, z, r) – for walking around. */
  solids: { x: number; z: number; r: number; h: number }[];
  /** Interesting places next to scenery (hiding spots). */
  spots: THREE.Vector3[];
  /** Point lights etc. that the game may want to dim. */
  lights: THREE.Light[];
  /** The sea, if the world has one (Farvekampen's waves raise it). */
  water: THREE.Mesh | null;
}

/** Build a whole world. Nothing is added to a scene – add `root` yourself. */
export function buildWorld(id: WorldId, o: WorldOpts): GameWorld {
  const theme = THEMES[id];
  const rng = new Rng(o.seed);
  const root = new THREE.Group();
  root.name = `world-${id}`;
  const animators: ((dt: number, t: number) => void)[] = [];
  const solids: GameWorld['solids'] = [];
  const spots: THREE.Vector3[] = [];
  const lights: THREE.Light[] = [];

  // craters for the moon (also used by its ground texture placement)
  const craters: { x: number; z: number; r: number }[] = [];
  if (id === 'maane') {
    for (let i = 0; i < 46; i++) {
      const c = { x: rng.range(-o.extent * 1.6, o.extent * 1.6), z: rng.range(-o.extent * 1.6, o.extent * 1.6), r: rng.range(6, 26) };
      // never under a landmark (the rocket's launch pad would float over the hole): push the crater out of its space
      for (const h of o.heroes ?? []) {
        const need = c.r * 1.3 + (h.r ?? 10) * 0.8;
        const dx = c.x - h.x;
        const dz = c.z - h.z;
        const d = Math.hypot(dx, dz);
        if (d >= need) continue;
        c.x = h.x + (d > 0.01 ? dx / d : 1) * need;
        c.z = h.z + (d > 0.01 ? dz / d : 0) * need;
      }
      craters.push(c);
    }
  }
  const heightAt = (x: number, z: number): number => {
    const b = baseHeight(id, x, z, craters);
    return o.ground ? o.ground(x, z, b) : b;
  };

  // sky, stars, light
  const sky = buildSky(theme);
  root.add(sky);
  let stars: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  if (theme.stars > 0) {
    stars = buildStars(theme.stars);
    root.add(stars);
  }
  const hemi = new THREE.HemisphereLight(theme.hemi[0], theme.hemi[1], theme.hemi[2]);
  root.add(hemi);
  const key = new THREE.DirectionalLight(theme.key[0], theme.key[1]);
  key.position.copy(sunDir(theme)).multiplyScalar(200);
  root.add(key);

  // ground
  const size = o.extent * 2 + 520;
  const seg = 220;
  const gGeo = new THREE.PlaneGeometry(size, size, seg, seg);
  gGeo.rotateX(-Math.PI / 2);
  const gp = gGeo.attributes.position as THREE.BufferAttribute;
  const colors = new Float32Array(gp.count * 3);
  const lo = new THREE.Color(theme.ground[0]);
  const hi = new THREE.Color(theme.ground[1]);
  const c = new THREE.Color();
  const wet = new THREE.Color('#a88552');
  const under = new THREE.Color('#5d7f86');
  for (let i = 0; i < gp.count; i++) {
    const x = gp.getX(i);
    const z = gp.getZ(i);
    let y = heightAt(x, z);
    // the far edge rises into hills (and hides the end of the world)
    const edge = Math.max(Math.abs(x), Math.abs(z));
    if (id !== 'stue' && id !== 'hav') y += Math.pow(THREE.MathUtils.smoothstep(edge, o.extent + 60, size / 2), 2) * 70;
    gp.setY(i, y);
    const k = THREE.MathUtils.clamp((y + 3) / 9 + Math.sin(x * 0.07) * Math.cos(z * 0.05) * 0.2, 0, 1);
    c.copy(lo).lerp(hi, k);
    if (theme.water) {
      const wl = theme.water.level;
      // (THREE's smoothstep needs its edges in order, unlike GLSL's: hence 1 − …)
      c.lerp(wet, (1 - THREE.MathUtils.smoothstep(y, wl + 0.2, wl + 1.4)) * 0.75);
      c.lerp(under, (1 - THREE.MathUtils.smoothstep(y, wl - 2.5, wl - 0.1)) * 0.8);
    }
    colors.set([c.r, c.g, c.b], i * 3);
  }
  gGeo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  gGeo.computeVertexNormals();
  const gMat = PROPS[id].groundMaterial();
  gMat.vertexColors = true;
  const ground = new THREE.Mesh(gGeo, gMat);
  ground.name = 'ground';
  root.add(ground);

  let water: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  if (theme.water) {
    water = buildWater(theme);
    root.add(water);
  }

  // scenery
  const scatter = new Scatter(rng, o.extent + 40, o.free);
  for (const h of o.heroes ?? []) scatter.block(h.x, h.z, h.r ?? 10);
  PROPS[id].build({
    root,
    rng,
    scatter,
    extent: o.extent,
    heightAt,
    heroes: o.heroes ?? [],
    craters,
    theme,
    place(n, r, opt = {}) {
      const spotsXZ = scatter.take(n, r * (opt.scale?.[1] ?? 1), opt.gap ?? 1, opt.zone);
      return spotsXZ.map(({ x, z }) => {
        const s = rng.range(opt.scale?.[0] ?? 1, opt.scale?.[1] ?? 1);
        const y = typeof opt.y === 'function' ? opt.y(x, z) : (opt.y ?? heightAt(x, z)) + (opt.lift ?? 0);
        const pl: Placement = { x, y, z, rot: rng.range(0, Math.PI * 2), scale: s, tilt: opt.tilt ? rng.range(0, opt.tilt) : 0 };
        if (opt.solid !== false) solids.push({ x, z, r: r * s, h: (opt.height ?? 4) * s });
        if (opt.spot) spots.push(new THREE.Vector3(x, y, z));
        return pl;
      });
    },
    add(obj) {
      root.add(obj);
    },
    animate(fn) {
      animators.push(fn);
    },
    solid(x, z, r, h = 6) {
      solids.push({ x, z, r, h });
    },
    spot(x, y, z) {
      spots.push(new THREE.Vector3(x, y, z));
    },
    light(l) {
      lights.push(l);
      root.add(l);
    },
  });

  let time = 0;
  return {
    theme,
    root,
    heightAt,
    solids,
    spots,
    lights,
    water,
    update(dt) {
      time += dt;
      sky.material.uniforms.uTime.value = time;
      if (stars) stars.material.uniforms.uTime.value = time;
      if (water) water.material.uniforms.uTime.value = time;
      for (const fn of animators) fn(dt, time);
    },
    beforeRender(cam) {
      // the sky and stars travel with the camera, so they never come closer
      sky.position.copy(cam.position);
      stars?.position.copy(cam.position);
    },
  };
}
