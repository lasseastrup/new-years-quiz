import * as THREE from 'three';
import { CONFIG } from '../config.ts';
import { Fireworks } from './fireworks.ts';
import { disposeObject } from './textures.ts';
import { rand } from './util.ts';
import { spruce } from '../games/worlds/skov-trees.ts';
import { Spectacle } from '../spectacle/spectacle.ts';
import { MAT_NOISE, snowMaterial } from './gfx/materials.ts';
import { Pipeline, ViewFx, type PartRect, type PipeView } from './gfx/pipeline.ts';
import { SunShadow, enableShadows, skyEnvironment } from './gfx/light.ts';
import { quality } from './gfx/quality.ts';

const SKY_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = normalize(position);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const SKY_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform float uTime;
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  uniform vec3 uMoon;
  uniform float uAurora;
  ${MAT_NOISE}
  float fb(vec2 p) { return mNoise(p) * 0.55 + mNoise(p * 2.1 + 3.7) * 0.28 + mNoise(p * 4.3 + 9.1) * 0.17; }

  // one curtain of northern light: a sharp, wavy lower edge and rays going up
  vec3 curtain(float a, float h, float base, float seed, vec3 low, vec3 high) {
    float t = uTime;
    float edge = base + 0.055 * sin(a * 3.1 + t * 0.11 + seed) + 0.03 * sin(a * 7.7 - t * 0.17 + seed * 2.0) + 0.05 * (mNoise(vec2(a * 5.0 + seed, t * 0.05)) - 0.5);
    float up = h - edge;
    float rays = 0.35 + 0.65 * mNoise(vec2(a * 46.0 + seed * 7.0, t * 0.35)) * (0.5 + mNoise(vec2(a * 9.0 - t * 0.12, seed)));
    float along = smoothstep(0.25, 0.75, mNoise(vec2(a * 1.7 + seed * 3.0, t * 0.03)));
    float body = smoothstep(-0.012, 0.012, up) * exp(-max(up, 0.0) * (6.5 - 2.5 * rays));
    return mix(low, high, clamp(up * 5.0, 0.0, 1.0)) * body * rays * along;
  }

  void main() {
    vec3 d = normalize(vDir);
    float h = d.y;
    float a = atan(d.x, -d.z);
    vec3 col = mix(uHorizon, uMid, smoothstep(-0.04, 0.22, h));
    col = mix(col, uTop, smoothstep(0.16, 0.8, h));
    // the city lights up the haze above it
    float city = exp(-a * a * 0.9);
    col += vec3(0.42, 0.19, 0.12) * city * exp(-max(h, 0.0) * 13.0) * 0.55;

    // the Milky Way
    vec3 axis = normalize(vec3(0.62, 0.42, 0.55));
    float band = dot(d, axis);
    vec2 mp = vec2(atan(dot(d, vec3(0.0, 1.0, 0.0)), dot(d, vec3(1.0, 0.0, 0.0))), band) * vec2(5.0, 9.0);
    float dust = fb(mp * 1.3);
    float milky = exp(-band * band * 16.0) * (0.35 + 0.9 * dust) * smoothstep(0.02, 0.35, h);
    milky *= 1.0 - 0.75 * (1.0 - smoothstep(0.0, 0.05, abs(band + 0.03 * (dust - 0.5) * 4.0))) * smoothstep(0.35, 0.65, fb(mp * 2.7));
    col += vec3(0.16, 0.17, 0.3) * milky * 0.55;

    // northern light
    if (uAurora > 0.0 && h > 0.02) {
      vec3 au = curtain(a, h, 0.3, 0.0, vec3(0.1, 0.95, 0.5), vec3(0.45, 0.2, 0.95));
      au += curtain(a * 1.15 + 1.4, h, 0.4, 4.2, vec3(0.08, 0.7, 0.65), vec3(0.75, 0.2, 0.75)) * 0.65;
      // (straight behind the city the angle starts over: there it has faded out)
      col += au * uAurora * smoothstep(0.02, 0.12, h) * (1.0 - smoothstep(2.3, 3.05, abs(a)));
    }

    // thin clouds, lit by the moon
    if (h > 0.0) {
      vec2 cp = d.xz / (h + 0.16) * 1.1 + vec2(uTime * 0.012, 0.0);
      float cl = smoothstep(0.55, 0.9, fb(cp)) * smoothstep(0.02, 0.16, h) * (1.0 - smoothstep(0.3, 0.75, h));
      float m = max(dot(d, uMoon), 0.0);
      col = mix(col, vec3(0.05, 0.055, 0.12) + vec3(0.5, 0.52, 0.7) * pow(m, 14.0) * 0.6, cl * 0.5);
    }
    // the glow around the moon
    float mm = max(dot(d, uMoon), 0.0);
    col += vec3(0.75, 0.78, 1.0) * (pow(mm, 420.0) * 0.55 + pow(mm, 40.0) * 0.1);
    gl_FragColor = vec4(col, 1.0);
  }
`;

const STAR_VERT = /* glsl */ `
  attribute float seed;
  uniform float uTime;
  uniform float uScale;
  varying float vA;
  varying vec3 vTint;
  void main() {
    vA = 0.55 + 0.45 * sin(uTime * (0.8 + seed * 3.0) + seed * 140.0);
    float t = fract(seed * 57.31);
    vTint = t < 0.2 ? vec3(1.0, 0.82, 0.65) : (t < 0.5 ? vec3(0.72, 0.83, 1.0) : vec3(1.0));
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (1.1 + pow(fract(seed * 91.7), 6.0) * 4.2) * uScale;
    gl_Position = projectionMatrix * mv;
  }
`;
const STAR_FRAG = /* glsl */ `
  varying float vA;
  varying vec3 vTint;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    gl_FragColor = vec4(vTint * 1.35, vA * (1.0 - smoothstep(0.0, 0.5, r)));
  }
`;

/** Snowfall: the flakes live in a box that travels with the camera; the graphics card moves them. */
const SNOW_VERT = /* glsl */ `
  attribute vec4 seed;
  uniform float uTime;
  uniform float uScale;
  uniform vec3 uCam;
  uniform vec3 uBox;
  varying float vA;
  void main() {
    vec3 p = seed.xyz * uBox;
    p.y -= uTime * (1.5 + seed.w * 2.5);
    p.x += sin(uTime * 0.7 + seed.w * 40.0) * 0.8 + uTime * 0.35;
    p.z += cos(uTime * 0.5 + seed.w * 31.0) * 0.6;
    vec3 c = uCam - vec3(0.0, uBox.y * 0.3, 0.0);
    p = mod(p - c, uBox) + c - vec3(uBox.x * 0.5, 0.0, uBox.z * 0.5);
    vec4 mv = viewMatrix * vec4(p, 1.0);
    float z = -mv.z;
    float s = (0.09 + seed.w * 0.11) * uScale / max(z, 0.1);
    gl_PointSize = clamp(s, 1.0, 34.0 * uScale / 1080.0);
    // flakes right in front of the lens are big and faint
    vA = smoothstep(0.6, 4.0, z) * (1.0 - smoothstep(uBox.z * 0.36, uBox.z * 0.5, z)) * mix(0.35, 0.9, smoothstep(2.0, 14.0, z)) * step(-0.02, p.y);
    gl_Position = projectionMatrix * mv;
  }
`;
const SNOW_FRAG = /* glsl */ `
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    float a = (1.0 - smoothstep(0.12, 0.5, r)) * vA;
    if (a < 0.01) discard;
    gl_FragColor = vec4(vec3(0.86, 0.92, 1.0), a);
  }
`;

/** Which way the moon is (it stands at MOON_POS). */
const MOON_POS = new THREE.Vector3(-420, 380, -900);
const MOON_DIR = MOON_POS.clone().normalize();
/** How much of its light hangs in the air. */
const RAYS = 0.5;
/** The moonlight comes from more behind the camera than the moon you see, or everything would be a silhouette. */
const LIGHT_DIR = new THREE.Vector3(-40, 62, 26).normalize();

/**
 * The persistent 3D world used from act 3 onwards: a winter's night with
 * northern light, snowy hills, a forest, a city skyline, falling snow and
 * fireworks. Scenes add their own objects to `content` and move the camera.
 */
export class World3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 3000);
  readonly pipe: Pipeline;
  readonly fx = new ViewFx();
  readonly fireworks = new Fireworks();
  /** Scene-specific objects – cleared when a scene exits. */
  readonly content = new THREE.Group();
  readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  readonly ambience = new THREE.Group();
  /** How fast time goes out there: 0 = everything stands still, −1 = backwards. */
  speed = 1;
  /** Rockets per second launched automatically in the background. */
  autoFireworks = 0.25;
  /** How much those fireworks light up the scene when they burst (1 = full flash). */
  autoFireworksFlash = 1;
  private fwTimer = 0;
  readonly snow: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private starMat: THREE.ShaderMaterial;
  private time = 0;
  readonly moon: THREE.Mesh;
  readonly ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly city: { mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>; base: THREE.Matrix4[] };
  readonly forest: THREE.Group;
  readonly cabins: THREE.Group;
  /** Hang the moon somewhere else in the sky (null = back where it belongs). The light it gives stays as it is. */
  setMoon(at: THREE.Vector3 | null): void {
    this.moon.position.copy(at ?? MOON_POS);
    MOON_DIR.copy(this.moon.position).normalize();
    this.pipe.rays.dir?.copy(MOON_DIR);
  }

  /** The moonlight's shadows. Scenes far from the middle move it with shadow.focus(). */
  readonly shadow: SunShadow;
  /** The KAOS upgrades of round 2 (a table bomb, a Ferris wheel, a dragon …). */
  readonly spectacle: Spectacle;
  private readonly view: PipeView;
  private windows: THREE.MeshStandardMaterial;
  /** How much light there is in the city's windows (1 = as on any other evening). */
  cityLight = 1;
  /** The houses hop to the music: how much, and which beat we've come to. */
  private hop = 0;

  constructor(readonly renderer: THREE.WebGLRenderer) {
    this.scene.fog = new THREE.FogExp2('#0d1236', 0.0021);
    this.camera.position.set(0, 6, 30);
    this.camera.lookAt(0, 6, 0);

    // sky
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 64, 32),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uTop: { value: new THREE.Color('#03051c') },
          uMid: { value: new THREE.Color('#151150') },
          uHorizon: { value: new THREE.Color('#43286c') },
          uMoon: { value: MOON_DIR },
          uAurora: { value: 0.42 },
        },
      }),
    );
    // drawn first, so nothing far away (planets, a galaxy …) is ever painted over by the sky
    this.sky.renderOrder = -10;
    this.ambience.add(this.sky);

    // stars
    const starCount = 4200;
    const sp = new Float32Array(starCount * 3);
    const seeds = new Float32Array(starCount);
    const v = new THREE.Vector3();
    for (let i = 0; i < starCount; i++) {
      v.randomDirection();
      v.y = Math.abs(v.y) * 0.95 + 0.05;
      v.normalize().multiplyScalar(1300);
      sp.set([v.x, v.y, v.z], i * 3);
      seeds[i] = Math.random();
    }
    const sg = new THREE.BufferGeometry();
    sg.setAttribute('position', new THREE.BufferAttribute(sp, 3));
    sg.setAttribute('seed', new THREE.BufferAttribute(seeds, 1));
    this.starMat = new THREE.ShaderMaterial({
      vertexShader: STAR_VERT,
      fragmentShader: STAR_FRAG,
      transparent: true,
      depthWrite: false,
      fog: false,
      uniforms: { uTime: { value: 0 }, uScale: { value: 1 } },
    });
    const stars = new THREE.Points(sg, this.starMat);
    stars.frustumCulled = false;
    stars.renderOrder = -9;
    this.ambience.add(stars);

    // moon
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(28, 48, 24),
      new THREE.MeshBasicMaterial({ map: moonTexture(), color: new THREE.Color(1.9, 1.85, 1.7), fog: false }),
    );
    moon.position.copy(MOON_POS);
    moon.rotation.set(0.3, 1.1, 0.2);
    this.ambience.add(moon);
    this.moon = moon;

    // snowy hills
    const groundGeo = new THREE.PlaneGeometry(2400, 2400, 220, 220);
    groundGeo.rotateX(-Math.PI / 2);
    const gp = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gp.count; i++) gp.setY(i, hillHeight(gp.getX(i), gp.getZ(i)));
    groundGeo.computeVertexNormals();
    const ground = new THREE.Mesh(groundGeo, snowMaterial({ color: '#8b96bd' }));
    ground.receiveShadow = true;
    this.ambience.add(ground);
    this.ground = ground;

    const city = this.makeCity();
    this.city = city;
    this.windows = city.mesh.material;
    this.ambience.add(city.mesh);
    this.forest = this.makeForest();
    this.ambience.add(this.forest);
    this.cabins = this.makeCabins();
    this.ambience.add(this.cabins);

    // lights
    this.ambience.add(new THREE.HemisphereLight('#8d9ef2', '#2a2650', 0.42));
    const moonLight = new THREE.DirectionalLight('#c4d4ff', 1.05);
    this.ambience.add(moonLight, moonLight.target);
    this.shadow = new SunShadow(moonLight, LIGHT_DIR, { range: 34, depth: 140, softness: 2.6, strength: 0.85 });
    this.shadow.focus(new THREE.Vector3(0, 0, 0));
    this.ambience.add(this.fireworks.flash);
    this.scene.environment = skyEnvironment(renderer, {
      top: '#0a0f34',
      horizon: '#33276a',
      ground: '#1d2447',
      sun: { dir: LIGHT_DIR, color: '#dfe8ff', strength: 9, size: 0.13 },
      lamps: [
        { dir: [0, 0.1, -1], color: '#ffae66', strength: 0.9, size: 0.42 },
        { dir: [0.7, 0.5, -0.5], color: '#39f0a0', strength: 0.4, size: 0.5 },
        { dir: [0.8, 0.6, 0.6], color: '#ffd9c0', strength: 4, size: 0.12 },
      ],
    }).texture;
    this.scene.environmentIntensity = 0.55;

    // snow
    this.snow = this.makeSnow();
    this.ambience.add(this.snow);

    this.scene.add(this.ambience);
    this.scene.add(this.fireworks.points);
    this.scene.add(this.content);
    this.fireworks.camera = this.camera;

    this.pipe = new Pipeline(renderer);
    this.pipe.setBloom([0.8, 0.55, 1.0]);
    this.pipe.setGrade({ contrast: 0.16, saturation: 1.12, shadows: [0, 0.002, 0.014], vignette: 0.34 });
    this.pipe.rays.dir = MOON_DIR.clone();
    this.pipe.rays.color.set('#9fb4ff');
    this.pipe.rays.strength = RAYS;
    this.view = { camera: this.camera, rect: { x: 0, y: 0, w: 1, h: 1 }, fx: this.fx };

    this.spectacle = new Spectacle(this);
  }

  /** The glow settings (the KAOS spectacle turns them down as the night fills up). */
  get bloom(): { strength: number; radius: number; threshold: number } {
    return this.pipe.bloom;
  }

  private makeSnow(): THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> {
    const n = Math.round(9000 * Math.min(1.2, quality.tier.density));
    const seed = new Float32Array(n * 4);
    for (let i = 0; i < n * 4; i++) seed[i] = Math.random();
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    geo.setAttribute('seed', new THREE.BufferAttribute(seed, 4));
    const points = new THREE.Points(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: SNOW_VERT,
        fragmentShader: SNOW_FRAG,
        transparent: true,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uScale: { value: 1080 },
          uCam: { value: new THREE.Vector3() },
          uBox: { value: new THREE.Vector3(150, 60, 150) },
        },
      }),
    );
    points.frustumCulled = false;
    points.renderOrder = 4;
    return points;
  }

  private makeCity(): { mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>; base: THREE.Matrix4[] } {
    // window texture: warm rooms, a few cold screens, dark floors in between
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 512;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#04050d';
    ctx.fillRect(0, 0, 256, 512);
    for (let y = 8; y < 500; y += 16) {
      const busy = Math.random() < 0.2 ? 0.12 : rand(0.3, 0.75);
      for (let x = 8; x < 248; x += 16) {
        if (Math.random() > busy) continue;
        const warm = Math.random();
        ctx.fillStyle = warm < 0.62 ? '#ffcf78' : warm < 0.82 ? '#ffe9bd' : warm < 0.94 ? '#8fd3ff' : '#ff8fb0';
        ctx.globalAlpha = rand(0.45, 1);
        ctx.fillRect(x, y, 8, 10);
      }
    }
    ctx.globalAlpha = 1;
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.anisotropy = 8;
    const mat = new THREE.MeshStandardMaterial({
      color: '#1a2140',
      emissive: '#ffffff',
      emissiveMap: tex,
      emissiveIntensity: 2.6,
      roughness: 0.55,
      metalness: 0.3,
      fog: true,
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const count = 230;
    const mesh = new THREE.InstancedMesh(box, mat, count);
    const base: THREE.Matrix4[] = [];
    for (let i = 0; i < count; i++) {
      const angle = rand(-1.35, 1.35);
      const far = i % 3 === 0;
      const dist = far ? rand(600, 760) : rand(420, 600);
      const x = Math.sin(angle) * dist;
      const z = -Math.cos(angle) * dist;
      // the middle of town is where the towers are
      const centre = Math.exp(-angle * angle * 2.2);
      const h = rand(16, 48) + centre * Math.pow(Math.random(), 2.2) * 120 + (far ? 18 : 0);
      const w = rand(14, 32) * (h > 90 ? 0.8 : 1);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, hillHeight(x, z) - 6, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle + rand(-0.12, 0.12)),
        new THREE.Vector3(w, h, rand(14, 30)),
      );
      mesh.setMatrixAt(i, m);
      base.push(m);
    }
    return { mesh, base };
  }

  /** Snowed-up spruces (Skoven's own): a finer kind for the front rows, two simpler ones behind them. */
  private makeForest(): THREE.Group {
    const group = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide });
    const n = quality.tier.name === 'lav' ? 380 : 620;
    const kinds = [1, 0, 0].map((lod, i) => {
      const geo = spruce({ h: [7.6, 7.4, 8][i], r: [2.45, 2.5, 2.3][i], tiers: 7, paws: 7, droop: 0.55, snow: 1.05, seed: 31 + i, lod: lod as 0 | 1 });
      return { mesh: new THREE.InstancedMesh(geo, mat, n), used: 0 };
    });
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const col = new THREE.Color();
    for (let tries = 0, i = 0; tries < 9000 && i < n; tries++) {
      const a = rand(-Math.PI, Math.PI);
      const r = 62 + Math.pow(Math.random(), 1.4) * 300;
      const x = Math.sin(a) * r;
      const z = -Math.cos(a) * r;
      // keep the stage, the way to it and the view of the city open
      if (z > -48 && Math.abs(x) < 52) continue;
      if (z <= -48 && Math.abs(x) < 34 + (-z - 48) * 0.16) continue;
      if (Math.sin(x * 0.03 + 1.7) * Math.cos(z * 0.026) + rand(-0.6, 0.6) < -0.15) continue;
      const s = rand(0.75, 1.75) * (1 + r / 900);
      m.compose(new THREE.Vector3(x, hillHeight(x, z) - 0.3, z), q.setFromAxisAngle(up, rand(0, 6.28)), new THREE.Vector3(s * rand(0.85, 1.1), s * rand(0.9, 1.25), s));
      const kind = kinds[r < 96 ? 0 : 1 + (i % 2)];
      kind.mesh.setMatrixAt(kind.used, m);
      kind.mesh.setColorAt(kind.used++, col.setScalar(rand(0.5, 0.78)));
      i++;
    }
    for (const { mesh, used } of kinds) {
      mesh.count = used;
      mesh.castShadow = false;
      group.add(mesh);
    }
    return group;
  }

  /** A few cabins between the trees, with light in the windows and smoke-free chimneys. */
  private makeCabins(): THREE.Group {
    const g = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: '#3a2418', roughness: 0.9 });
    const snow = new THREE.MeshStandardMaterial({ color: '#c3d0f2', roughness: 0.95 });
    const glow = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb45a').multiplyScalar(2.4), fog: true });
    const walls = new THREE.BoxGeometry(6, 3, 5);
    const roof = new THREE.ConeGeometry(5.1, 2.8, 4);
    roof.rotateY(Math.PI / 4);
    roof.scale(1.05, 1, 0.9);
    const win = new THREE.PlaneGeometry(0.9, 0.9);
    const spots: [number, number, number][] = [[-74, -66, 0.6], [82, -74, -0.7], [-118, -128, 0.5], [66, -138, -0.4], [128, -34, -1.2], [-126, -22, 1.2], [-52, -176, 0.2]];
    for (const [x, z, rot] of spots) {
      const c = new THREE.Group();
      const a = new THREE.Mesh(walls, wood);
      a.position.y = 1.5;
      const r = new THREE.Mesh(roof, snow);
      r.position.y = 4.3;
      c.add(a, r);
      for (const wx of [-1.6, 1.6]) {
        const w = new THREE.Mesh(win, glow);
        w.position.set(wx, 1.6, 2.52);
        c.add(w);
      }
      const side = new THREE.Mesh(win, glow);
      side.position.set(x > 0 ? -3.02 : 3.02, 1.6, 0);
      side.rotation.y = x > 0 ? -Math.PI / 2 : Math.PI / 2;
      c.add(side);
      c.position.set(x, hillHeight(x, z), z);
      c.rotation.y = rot;
      g.add(c);
    }
    return g;
  }

  setSize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.pipe.resize();
    const px = h * this.renderer.getPixelRatio();
    this.snow.material.uniforms.uScale.value = px;
    this.starMat.uniforms.uScale.value = Math.max(1, px / 1080);
    this.fireworks.setViewportHeight(px);
  }

  update(real: number): void {
    const dt = real * this.speed;
    this.time += dt;
    this.sky.material.uniforms.uTime.value = this.time;
    this.starMat.uniforms.uTime.value = this.time;
    const su = this.snow.material.uniforms;
    su.uTime.value = this.time;
    su.uCam.value.copy(this.camera.position);
    // a few windows' worth of life in the city
    this.windows.emissiveIntensity = (2.6 + Math.sin(this.time * 0.7) * 0.08) * this.cityLight;

    const rate = this.autoFireworks;
    if (rate > 0 && dt > 0) {
      this.fwTimer -= dt;
      if (this.fwTimer <= 0) {
        this.fwTimer = rand(0.4, 1.6) / rate;
        const cx = this.camera.position.x;
        const cz = this.camera.position.z;
        this.fireworks.launch({
          from: new THREE.Vector3(cx + rand(-250, 250), 0, cz - rand(250, 450)),
          to: new THREE.Vector3(cx + rand(-260, 260), rand(90, 190), cz - rand(260, 460)),
          size: rand(2.2, 3.5),
          flash: this.autoFireworksFlash,
        });
      }
    }
    this.fireworks.update(dt);
    this.spectacle.update(Math.max(0, dt), Math.max(0, -dt));
    this.fx.decay(real);
  }

  /** The whole city dances: `k` = how much (0 = it stands still again), `beat` = the music's. */
  dance(k: number, beat: number): void {
    if (!k && !this.hop) return;
    this.hop = k;
    const { mesh, base } = this.city;
    const m = new THREE.Matrix4();
    const step = new THREE.Matrix4();
    base.forEach((b, i) => {
      // (every other house on every other beat, and nobody is quite in time)
      const on = Math.abs(Math.sin(Math.PI * (beat / 2 + (i % 2) * 0.5 + (i % 5) * 0.03)));
      const [thin, tall] = [1 - k * 0.12 * on, 1 + k * 0.62 * on * on];
      // (their feet stay where they are: it's only the roofs that sway)
      const sway = k * 0.42 * Math.sin((Math.PI / 2) * beat + i * 1.7);
      step.set(thin, sway, 0, 0, 0, tall, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1);
      mesh.setMatrixAt(i, m.multiplyMatrices(b, step));
    });
    mesh.instanceMatrix.needsUpdate = true;
    this.windows.emissive.setHSL((beat * 0.0625) % 1, 0.55 * k, 1 - 0.32 * k);
    if (!k) this.windows.emissive.set('#ffffff');
  }

  /** Draw it: on the whole screen, or only in a part of it (the picture on a slide). */
  render(window: PartRect | null = null): void {
    this.pipe.render(this.scene, [this.view], null, window);
  }

  /** Let what a scene has put in `content` throw and catch shadows. */
  shadows(root: THREE.Object3D = this.content): void {
    enableShadows(root);
  }

  /** Remove and dispose everything a scene added, and undo its camera effects. */
  clearContent(): void {
    for (const child of [...this.content.children]) {
      this.content.remove(child);
      disposeObject(child);
    }
    this.fx.reset();
    this.speed = 1;
    this.pipe.dof.amount = 0;
    this.pipe.exposure = 1.05;
    this.pipe.drain.reset();
    this.shadow.setRange(34);
    this.shadow.focus(new THREE.Vector3(0, 0, 0));
    this.sky.material.uniforms.uAurora.value = 0.42;
    this.setMoon(null);
    this.pipe.rays.strength = RAYS;
    this.cityLight = 1;
    this.dance(0, 0);
  }

  /** CONFIG.look.bloom as the scenes know it. */
  static get bloomScale(): number {
    return CONFIG.look.bloom;
  }
}

/** The hills: flat around the stage, rolling further out. */
export function hillHeight(x: number, z: number): number {
  const d = Math.hypot(x, z);
  const hills = Math.sin(x * 0.012) * Math.cos(z * 0.015) * 10 + Math.sin(x * 0.031 + z * 0.02) * 4;
  return hills * THREE.MathUtils.smoothstep(d, 60, 400) - 0.01;
}

/** The moon's face: seas and craters. */
function moonTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 512;
  c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = '#efeadb';
  g.fillRect(0, 0, 512, 256);
  for (let i = 0; i < 26; i++) {
    const r = rand(14, 56);
    const x = rand(0, 512);
    const y = rand(40, 216);
    const s = g.createRadialGradient(x, y, 0, x, y, r);
    s.addColorStop(0, 'rgba(120,120,135,0.55)');
    s.addColorStop(0.7, 'rgba(130,130,145,0.3)');
    s.addColorStop(1, 'rgba(130,130,145,0)');
    g.fillStyle = s;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }
  for (let i = 0; i < 160; i++) {
    const r = Math.pow(Math.random(), 3) * 11 + 1.5;
    const x = rand(0, 512);
    const y = rand(10, 246);
    g.fillStyle = 'rgba(90,90,105,0.35)';
    g.beginPath();
    g.arc(x, y, r, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(255,255,250,0.5)';
    g.lineWidth = Math.max(0.6, r * 0.18);
    g.beginPath();
    g.arc(x - r * 0.12, y - r * 0.12, r, 2.4, 5.4);
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}
