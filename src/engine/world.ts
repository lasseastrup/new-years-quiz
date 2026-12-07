import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { Fireworks } from './fireworks.ts';
import { disposeObject } from './textures.ts';
import { rand } from './util.ts';
import { NOISE_GLSL } from '../spectacle/common.ts';
import { Spectacle } from '../spectacle/spectacle.ts';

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
  uniform float uNebula;
  uniform float uRainbow;
  uniform vec3 uTop;
  uniform vec3 uMid;
  uniform vec3 uHorizon;
  ${NOISE_GLSL}
  void main() {
    float h = vDir.y;
    vec3 col = mix(uHorizon, uMid, smoothstep(-0.05, 0.25, h));
    col = mix(col, uTop, smoothstep(0.2, 0.9, h));
    // faint aurora ribbons
    float a = sin(vDir.x * 6.0 + uTime * 0.15) * 0.5 + sin(vDir.z * 9.0 - uTime * 0.1) * 0.5;
    float band = smoothstep(0.18, 0.0, abs(h - 0.48 - a * 0.06));
    col += vec3(0.05, 0.35, 0.25) * band * 0.22;
    // KAOS: a colourful nebula …
    if (uNebula > 0.0) {
      vec2 q = vec2(atan(vDir.x, -vDir.z) * 1.7, h * 3.2);
      float n = fbm(q * 1.2 + vec2(uTime * 0.012, 0.0));
      float n2 = fbm(q * 2.6 - vec2(0.0, uTime * 0.016) + n * 1.5);
      vec3 neb = mix(vec3(1.0, 0.18, 0.55), vec3(0.2, 0.45, 1.0), n2) * smoothstep(0.4, 0.85, n) * 0.85;
      neb += vec3(0.75, 0.45, 1.0) * pow(n2, 5.0) * 1.4;
      col += neb * uNebula * smoothstep(-0.02, 0.3, h);
    }
    // … and a sky that has eaten far too much candy
    if (uRainbow > 0.0) {
      float ang = atan(vDir.x, -vDir.z);
      float hue = fract(ang / 6.2832 * 2.0 + h * 0.9 + uTime * 0.05 + 0.08 * sin(h * 9.0 + uTime * 0.4));
      vec3 rb = clamp(abs(mod(hue * 6.0 + vec3(0.0, 4.0, 2.0), 6.0) - 3.0) - 1.0, 0.0, 1.0);
      col = mix(col, rb * 0.42 + col * 0.5, uRainbow * 0.8 * smoothstep(-0.1, 0.35, h));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

const STAR_VERT = /* glsl */ `
  attribute float seed;
  uniform float uTime;
  varying float vA;
  void main() {
    vA = 0.55 + 0.45 * sin(uTime * (1.0 + seed * 3.0) + seed * 40.0);
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    gl_PointSize = (1.5 + seed * 2.5);
    gl_Position = projectionMatrix * mv;
  }
`;
const STAR_FRAG = /* glsl */ `
  varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5);
    if (r > 0.5) discard;
    gl_FragColor = vec4(vec3(1.0), vA * smoothstep(0.5, 0.0, r));
  }
`;

/**
 * The persistent 3D world used from act 3 onwards: night sky, stars, snowy
 * hills, a city skyline, falling snow and fireworks. Scenes add their own
 * objects to `content` and move the camera.
 */
export class World3D {
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 3000);
  readonly composer: EffectComposer;
  readonly bloom: UnrealBloomPass;
  readonly fireworks = new Fireworks();
  /** Scene-specific objects – cleared when a scene exits. */
  readonly content = new THREE.Group();
  readonly sky: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;
  readonly ambience = new THREE.Group();
  /** Rockets per second launched automatically in the background. */
  autoFireworks = 0.25;
  /** Extra rockets per second (the KAOS upgrades). */
  extraFireworks = 0;
  /** Snow falls with this factor (negative = it rises). */
  snowGravity = 1;
  private fwTimer = 0;
  readonly snow: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private snowVel: Float32Array;
  private starMat: THREE.ShaderMaterial;
  private time = 0;
  readonly moon: THREE.Mesh;
  readonly ground: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  readonly city: { mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>; base: THREE.Matrix4[] };
  /** The KAOS upgrades of round 2 (aurora, planets, a dragon …). */
  readonly spectacle: Spectacle;

  constructor(readonly renderer: THREE.WebGLRenderer) {
    this.scene.fog = new THREE.FogExp2('#0b1030', 0.0022);
    this.camera.position.set(0, 6, 30);
    this.camera.lookAt(0, 6, 0);

    // sky
    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(1500, 48, 24),
      new THREE.ShaderMaterial({
        vertexShader: SKY_VERT,
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        fog: false,
        uniforms: {
          uTime: { value: 0 },
          uNebula: { value: 0 },
          uRainbow: { value: 0 },
          uTop: { value: new THREE.Color('#050824') },
          uMid: { value: new THREE.Color('#1a1150') },
          uHorizon: { value: new THREE.Color('#4a2a6e') },
        },
      }),
    );
    // drawn first, so nothing far away (planets, a galaxy …) is ever painted over by the sky
    this.sky.renderOrder = -10;
    this.ambience.add(this.sky);

    // stars
    const starCount = 2500;
    const sp = new Float32Array(starCount * 3);
    const seeds = new Float32Array(starCount);
    for (let i = 0; i < starCount; i++) {
      const v = new THREE.Vector3().randomDirection();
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
      uniforms: { uTime: { value: 0 } },
    });
    this.ambience.add(new THREE.Points(sg, this.starMat));

    // moon
    const moon = new THREE.Mesh(
      new THREE.SphereGeometry(28, 32, 16),
      new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 2.1, 1.8), fog: false }),
    );
    moon.position.set(-420, 380, -900);
    this.ambience.add(moon);
    this.moon = moon;

    // snowy hills
    const groundGeo = new THREE.PlaneGeometry(2400, 2400, 160, 160);
    groundGeo.rotateX(-Math.PI / 2);
    const gp = groundGeo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < gp.count; i++) {
      const x = gp.getX(i);
      const z = gp.getZ(i);
      const d = Math.hypot(x, z);
      const hills = Math.sin(x * 0.012) * Math.cos(z * 0.015) * 10 + Math.sin(x * 0.031 + z * 0.02) * 4;
      gp.setY(i, hills * THREE.MathUtils.smoothstep(d, 60, 400) - 0.01);
    }
    groundGeo.computeVertexNormals();
    const ground = new THREE.Mesh(
      groundGeo,
      new THREE.MeshStandardMaterial({ color: '#7d8cc4', roughness: 0.95, metalness: 0 }),
    );
    ground.receiveShadow = true;
    this.ambience.add(ground);
    this.ground = ground;

    const city = this.makeCity();
    this.city = city;
    this.ambience.add(city.mesh);

    // lights
    this.ambience.add(new THREE.HemisphereLight('#8fa8ff', '#1a1030', 0.7));
    const moonLight = new THREE.DirectionalLight('#c8d4ff', 0.9);
    moonLight.position.set(-40, 60, 20);
    this.ambience.add(moonLight);
    this.ambience.add(this.fireworks.flash);

    // snow
    const n = 3000;
    const snowPos = new Float32Array(n * 3);
    this.snowVel = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      snowPos.set([rand(-120, 120), rand(0, 80), rand(-120, 60)], i * 3);
      this.snowVel[i] = rand(1.5, 4);
    }
    const snowGeo = new THREE.BufferGeometry();
    snowGeo.setAttribute('position', new THREE.BufferAttribute(snowPos, 3));
    this.snow = new THREE.Points(
      snowGeo,
      new THREE.PointsMaterial({ color: '#ffffff', size: 0.35, transparent: true, opacity: 0.8, depthWrite: false }),
    );
    this.snow.frustumCulled = false;
    this.ambience.add(this.snow);

    this.scene.add(this.ambience);
    this.scene.add(this.fireworks.points);
    this.scene.add(this.content);
    this.fireworks.camera = this.camera;

    this.spectacle = new Spectacle(this);

    this.composer = new EffectComposer(renderer);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    this.bloom = new UnrealBloomPass(new THREE.Vector2(1920, 1080), 0.75, 0.5, 0.72);
    this.composer.addPass(this.bloom);
    this.composer.addPass(new OutputPass());
  }

  private makeCity(): { mesh: THREE.InstancedMesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>; base: THREE.Matrix4[] } {
    // window texture
    const c = document.createElement('canvas');
    c.width = 64;
    c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#05060f';
    ctx.fillRect(0, 0, 64, 128);
    for (let y = 4; y < 128; y += 8) {
      for (let x = 4; x < 64; x += 8) {
        if (Math.random() < 0.45) {
          ctx.fillStyle = Math.random() < 0.8 ? '#ffd27a' : '#8fd3ff';
          ctx.fillRect(x, y, 4, 5);
        }
      }
    }
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    tex.magFilter = THREE.NearestFilter;
    const mat = new THREE.MeshStandardMaterial({
      color: '#0a0d1c',
      emissive: '#ffffff',
      emissiveMap: tex,
      emissiveIntensity: 1.3,
      roughness: 0.9,
    });
    const box = new THREE.BoxGeometry(1, 1, 1);
    box.translate(0, 0.5, 0);
    const count = 140;
    const mesh = new THREE.InstancedMesh(box, mat, count);
    const base: THREE.Matrix4[] = [];
    for (let i = 0; i < count; i++) {
      const angle = rand(-1.25, 1.25);
      const dist = rand(420, 620);
      const x = Math.sin(angle) * dist;
      const z = -Math.cos(angle) * dist;
      const w = rand(14, 34);
      const h = rand(20, 110) * (1 - Math.abs(angle) * 0.35);
      const m = new THREE.Matrix4().compose(
        new THREE.Vector3(x, -2, z),
        new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), -angle),
        new THREE.Vector3(w, h, rand(14, 30)),
      );
      mesh.setMatrixAt(i, m);
      base.push(m);
    }
    return { mesh, base };
  }

  setSize(w: number, h: number): void {
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.composer.setSize(w, h);
    // the bloom blurs a fixed number of pixels: give it the same inner size on
    // every screen (as if it were 1080p), so the glow spreads equally far everywhere
    this.bloom.setSize(Math.round((1080 * w) / h), 1080);
    this.fireworks.setViewportHeight(h * this.renderer.getPixelRatio());
  }

  update(dt: number): void {
    this.time += dt;
    this.sky.material.uniforms.uTime.value = this.time;
    this.starMat.uniforms.uTime.value = this.time;
    // snow follows the camera
    const sp = this.snow.geometry.attributes.position as THREE.BufferAttribute;
    const cx = this.camera.position.x;
    const cz = this.camera.position.z;
    for (let i = 0; i < sp.count; i++) {
      let y = sp.getY(i) - this.snowVel[i] * dt * this.snowGravity;
      let x = sp.getX(i) + Math.sin(this.time + i) * 0.4 * dt;
      let z = sp.getZ(i);
      if (y < 0 || y > 80) {
        y = y < 0 ? 80 : 0;
        x = cx + rand(-120, 120);
        z = cz + rand(-150, 30);
      }
      sp.setXYZ(i, x, y, z);
    }
    sp.needsUpdate = true;

    const rate = this.autoFireworks + this.extraFireworks;
    if (rate > 0) {
      this.fwTimer -= dt;
      if (this.fwTimer <= 0) {
        this.fwTimer = rand(0.4, 1.6) / rate;
        this.fireworks.launch({
          from: new THREE.Vector3(cx + rand(-250, 250), 0, cz - rand(250, 450)),
          to: new THREE.Vector3(cx + rand(-260, 260), rand(90, 190), cz - rand(260, 460)),
          size: rand(2.2, 3.5),
        });
      }
    }
    this.fireworks.update(dt);
    this.spectacle.update(dt);
  }

  render(): void {
    this.composer.render();
  }

  /** Remove and dispose everything a scene added. */
  clearContent(): void {
    for (const child of [...this.content.children]) {
      this.content.remove(child);
      disposeObject(child);
    }
  }
}
