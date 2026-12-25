import * as THREE from 'three';
import { SunShadow, enableShadows, skyEnvironment } from '../../engine/gfx/light.ts';
import { disposeObject } from '../../engine/textures.ts';
import { Rng, canvasTex, merge } from '../kit.ts';
import type { ArcadeView } from './view.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurts spillehal: where all of round 1's games take place. A dark arcade
//  with neon lamps, a carpet like the ones from the nineties and rows of
//  machines around the game – plus the light: soft shadows from a big lamp
//  above the field, and the hall's neon reflected in everything shiny.
// ─────────────────────────────────────────────────────────────────────────────

export interface HallOpts {
  /** Two neon colours. */
  a?: string;
  b?: string;
  /** How far down the floor is, below the field. */
  floor?: number;
  /** Half the size of the field: the machines stand around it. */
  hx?: number;
  hz?: number;
  /** Half the width that gets shadows. */
  shadows?: number;
  /** The big lamp's strength. */
  light?: number;
  /** Light from all around (reflections and soft light): less = more contrast. */
  ambient?: number;
  /** Leave out the machines. */
  empty?: boolean;
}

export class Hall {
  readonly root = new THREE.Group();
  /** Carpet, lamps and machines. */
  private readonly set = new THREE.Group();
  readonly sun: THREE.DirectionalLight;
  private readonly sky: THREE.HemisphereLight;
  readonly shadow: SunShadow;
  private env: { dispose(): void };
  private screens: THREE.InstancedMesh | null = null;
  private screenMat: THREE.ShaderMaterial | null = null;
  private lamps: { m: THREE.MeshBasicMaterial; base: THREE.Color; p: number }[] = [];
  private t = 0;

  constructor(
    private view: ArcadeView,
    renderer: THREE.WebGLRenderer,
    private o: HallOpts = {},
  ) {
    const a = o.a ?? '#ff3d9a';
    const b = o.b ?? '#2bd4ff';
    const scene = view.scene;
    scene.add(this.root);
    this.root.add(this.set);
    view.pipe.clearColor.set('#07040f');
    view.pipe.bloom.strict = 1;
    view.pipe.setBloom([0.85, 0.5, 1.15]);
    view.pipe.setGrade({ saturation: 1.08, vignette: 0.34 });
    scene.fog = new THREE.Fog('#0a0518', 60, 150);

    const env = skyEnvironment(renderer, {
      top: '#1b1440',
      horizon: '#3a1d5e',
      ground: '#0c0818',
      lamps: [
        { dir: [0.1, 1, 0.25], color: '#fff4e4', strength: 9, size: 0.42 },
        { dir: [-1, 0.35, 0.1], color: a, strength: 7, size: 0.4 },
        { dir: [1, 0.35, 0.1], color: b, strength: 7, size: 0.4 },
        { dir: [0, 0.3, -1], color: '#8a5cff', strength: 5, size: 0.5 },
      ],
    });
    this.env = env;
    scene.environment = env.texture;

    const sun = new THREE.DirectionalLight('#fff3e0');
    this.sun = sun;
    this.sky = new THREE.HemisphereLight('#cfd6ff', '#5a3a78');
    this.lit = 1;
    this.root.add(this.sky, sun, sun.target);
    this.shadow = new SunShadow(sun, new THREE.Vector3(-0.35, 1, 0.42), { range: o.shadows ?? (o.hx ?? 16) + 3, softness: 3, strength: 0.8, depth: 60 });
    this.shadow.focus(new THREE.Vector3());

    this.build(a, b);
  }

  private build(a: string, b: string): void {
    const y = -(this.o.floor ?? 9);
    // the carpet
    const carpet = carpetTexture(a, b);
    carpet.wrapS = carpet.wrapT = THREE.RepeatWrapping;
    carpet.repeat.set(14, 14);
    const floor = new THREE.Mesh(
      new THREE.PlaneGeometry(320, 320),
      new THREE.MeshStandardMaterial({ map: carpet, emissiveMap: carpet, emissive: '#ffffff', emissiveIntensity: 0.34, roughness: 0.95 }),
    );
    floor.rotation.x = -Math.PI / 2;
    floor.position.y = y;
    this.set.add(floor);

    // neon tubes under the ceiling, far behind the field
    const tube = new THREE.CapsuleGeometry(0.16, 26, 4, 10).rotateZ(Math.PI / 2);
    for (let i = 0; i < 5; i++) {
      const base = new THREE.Color(i % 2 ? a : b).multiplyScalar(2.6);
      const m = new THREE.MeshBasicMaterial({ color: base });
      const l = new THREE.Mesh(tube, m);
      l.position.set((i - 2) * 30, y + 21 + (i % 2) * 3, -62 - (i % 2) * 8);
      this.set.add(l);
      this.lamps.push({ m, base, p: i * 1.7 });
    }
    if (this.o.empty) return;

    // the machines, in a horseshoe around the field
    const hx = (this.o.hx ?? 16) + 9;
    const hz = (this.o.hz ?? 9) + 10;
    const spots: { x: number; z: number; r: number }[] = [];
    for (let row = 0; row < 2; row++) {
      const z = -hz - 5 - row * 13;
      for (let i = -5; i <= 5; i++) spots.push({ x: i * 7.6 + row * 3.8, z, r: 0 });
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) spots.push({ x: s * (hx + 5), z: -hz + 6 + i * 7.6, r: -s * (Math.PI / 2) });
    const { body, screen, sign } = cabinet();
    const rng = new Rng(77);
    const bodies = new THREE.InstancedMesh(body, new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.42, metalness: 0.15 }), spots.length);
    this.screenMat = new THREE.ShaderMaterial({ vertexShader: SCREEN_VERT, fragmentShader: SCREEN_FRAG, uniforms: { uTime: { value: 0 }, uOn: { value: 1 } } });
    const screens = new THREE.InstancedMesh(screen, this.screenMat, spots.length);
    const signs = new THREE.InstancedMesh(sign, new THREE.MeshBasicMaterial({ color: '#ffffff' }), spots.length);
    const seeds = new Float32Array(spots.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const cols = ['#ff3d6e', '#2f7bff', '#ffc21f', '#22c77a', '#8d4dff', '#ff7a1f', '#1fc7d8'];
    spots.forEach((s, i) => {
      q.setFromAxisAngle(up, s.r + rng.range(-0.05, 0.05));
      m.compose(new THREE.Vector3(s.x, y, s.z), q, new THREE.Vector3(1.5, 1.5, 1.5));
      for (const im of [bodies, screens, signs]) im.setMatrixAt(i, m);
      const c = new THREE.Color(cols[(i * 3 + Math.floor(i / 11)) % cols.length]);
      bodies.setColorAt(i, c);
      signs.setColorAt(i, c.clone().lerp(new THREE.Color('#ffffff'), 0.35).multiplyScalar(1.9));
      seeds[i] = rng.next() * 100;
    });
    screen.setAttribute('seed', new THREE.InstancedBufferAttribute(seeds, 1));
    this.screens = screens;
    for (const im of [bodies, screens, signs]) {
      im.computeBoundingSphere();
      this.set.add(im);
    }
  }

  /** How much light there is on the field (1 = as it was built). */
  set lit(k: number) {
    const all = (this.o.light ?? 1) * k;
    this.sun.intensity = 2.1 * all;
    this.sky.intensity = 0.6 * all;
    this.view.scene.environmentIntensity = (this.o.ambient ?? 0.55) * k;
  }

  /** The arcade around the game: not there yet on the oldest computers. */
  set open(on: boolean) {
    this.set.visible = on;
  }

  /** Everything in the field throws and catches shadows (call it when the field is built). */
  shadows(field: THREE.Object3D): void {
    enableShadows(field);
  }

  update(dt: number, pulse = 0): void {
    this.t += dt;
    if (this.screenMat) this.screenMat.uniforms.uTime.value = this.t;
    for (const l of this.lamps) {
      l.m.color.copy(l.base).multiplyScalar(0.85 + 0.15 * Math.sin(this.t * 0.9 + l.p) + pulse * 0.08);
    }
  }

  dispose(): void {
    this.shadow.dispose();
    this.env.dispose();
    this.root.removeFromParent();
    this.screens?.dispose();
    disposeObject(this.root);
  }
}

export const SCREEN_VERT = /* glsl */ `
  attribute float seed;
  varying vec2 vUv;
  varying float vSeed;
  void main() {
    vUv = uv;
    vSeed = seed;
    gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4(position, 1.0);
  }
`;
/** Every machine plays its own little game. (`uOn`: 0 = nobody has switched them on.) */
export const SCREEN_FRAG = /* glsl */ `
  uniform float uTime;
  uniform float uOn;
  varying vec2 vUv;
  varying float vSeed;
  float h(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1)) + vSeed) * 43758.5453); }
  void main() {
    float t = uTime + vSeed;
    vec2 g = floor(vUv * vec2(16.0, 20.0));
    vec3 a = 0.5 + 0.5 * cos(vSeed + vec3(0.0, 2.1, 4.2));
    vec3 col = a * 0.12;
    float kind = mod(floor(vSeed), 3.0);
    if (kind < 1.0) {
      float row = step(0.45, h(vec2(g.x, floor(g.y + t * 3.0))));
      col += a * row * 0.6 * step(6.0, g.y);
      col += vec3(1.0) * step(abs(g.x - 8.0 - floor(5.0 * sin(t))), 1.0) * step(g.y, 1.0);
    } else if (kind < 2.0) {
      vec2 b = vec2(8.0 + 6.0 * sin(t * 1.3), 10.0 + 8.0 * sin(t * 1.9));
      col += vec3(1.0, 0.9, 0.5) * step(length(g - floor(b)), 1.1);
      col += a * (step(g.x, 0.5) + step(14.5, g.x));
    } else {
      float r = length(vUv - 0.5);
      col += a * (1.0 - smoothstep(0.0, 0.08, abs(fract(r * 4.0 - t * 0.6) - 0.5))) * 0.9;
    }
    col *= 0.8 + 0.2 * sin(vUv.y * 160.0);
    gl_FragColor = vec4(col * 1.5 * uOn, 1.0);
  }
`;

/** One arcade machine, about 6 high, its front towards +z. */
export function cabinet(): { body: THREE.BufferGeometry; screen: THREE.BufferGeometry; sign: THREE.BufferGeometry } {
  const paint = (g: THREE.BufferGeometry, c: [number, number, number]): THREE.BufferGeometry => {
    const n = g.attributes.position.count;
    const col = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) col.set(c, i * 3);
    g.setAttribute('color', new THREE.BufferAttribute(col, 3));
    return g.index ? g.toNonIndexed() : g;
  };
  const side = new THREE.Shape();
  side.moveTo(-1.3, 0);
  side.lineTo(1.1, 0);
  side.lineTo(1.1, 2.1);
  side.lineTo(1.75, 2.5);
  side.lineTo(1.7, 2.8);
  side.lineTo(0.75, 3.1);
  side.lineTo(0.35, 4.7);
  side.lineTo(1.05, 5.0);
  side.lineTo(1.05, 5.9);
  side.lineTo(-1.3, 5.9);
  side.closePath();
  const plate = (x: number) => {
    const g = new THREE.ExtrudeGeometry(side, { depth: 0.16, bevelEnabled: false });
    g.rotateY(-Math.PI / 2);
    g.translate(x, 0, 0);
    return paint(g, [1, 1, 1]);
  };
  const dark: [number, number, number] = [0.07, 0.07, 0.1];
  const box = (w: number, h: number, d: number, x: number, yy: number, z: number, rx = 0) => {
    const g = new THREE.BoxGeometry(w, h, d);
    g.rotateX(rx);
    g.translate(x, yy, z);
    return paint(g, dark);
  };
  const body = merge(
    plate(-1.35),
    plate(1.51),
    box(2.8, 2.2, 0.1, 0, 1.1, 1.0),
    box(2.8, 0.12, 1.1, 0, 2.72, 1.15, 0.28),
    box(2.8, 0.12, 2.2, 0, 5.86, -0.15),
    box(2.8, 5.8, 0.1, 0, 2.95, -1.2),
    box(2.8, 1.0, 0.1, 0, 5.4, 0.92),
  );
  const screen = new THREE.PlaneGeometry(2.5, 1.62);
  screen.rotateX(-0.245);
  screen.translate(0, 3.9, 0.6);
  const sign = new THREE.PlaneGeometry(2.7, 0.78);
  sign.translate(0, 5.42, 1.0);
  return { body, screen, sign };
}

/** You know the one. */
export function carpetTexture(a: string, b: string): THREE.CanvasTexture {
  const rng = new Rng(1994);
  return canvasTex(1024, 1024, (g, w, h) => {
    g.fillStyle = '#140a30';
    g.fillRect(0, 0, w, h);
    const cols = [a, b, '#ffd23f', '#8d5cff', '#36e08a', '#ff7a2f'];
    g.lineCap = 'round';
    g.lineJoin = 'round';
    const everywhere = (x: number, y: number, r: number, draw: () => void) => {
      // the pattern repeats: whatever sticks out on one side comes in on the other
      for (const dx of [-w, 0, w]) for (const dy of [-h, 0, h]) {
        if (x + dx < -r || x + dx > w + r || y + dy < -r || y + dy > h + r) continue;
        g.save();
        g.translate(x + dx, y + dy);
        draw();
        g.restore();
      }
    };
    for (let i = 0; i < 150; i++) {
      const [x, y] = [rng.next() * w, rng.next() * h];
      const r = rng.range(1, 3.4);
      g.fillStyle = rng.pick(cols);
      g.globalAlpha = 0.8;
      g.fillRect(x, y, r, r);
    }
    g.globalAlpha = 1;
    for (let i = 0; i < 46; i++) {
      const [x, y] = [rng.next() * w, rng.next() * h];
      const rot = rng.next() * 7;
      const s = rng.range(30, 74);
      const c = rng.pick(cols);
      const kind = i % 6;
      everywhere(x, y, s * 1.6, () => {
        g.rotate(rot);
        g.strokeStyle = g.fillStyle = c;
        g.lineWidth = s * 0.13;
        g.beginPath();
        if (kind === 0) {
          for (let k = 0; k <= 40; k++) g.lineTo((k / 40 - 0.5) * s * 2.6, Math.sin((k / 40) * Math.PI * 5) * s * 0.34);
          g.stroke();
        } else if (kind === 1) {
          g.moveTo(0, -s * 0.6);
          g.lineTo(s * 0.55, s * 0.4);
          g.lineTo(-s * 0.55, s * 0.4);
          g.closePath();
          g.stroke();
        } else if (kind === 2) {
          g.arc(0, 0, s * 0.34, 0, 7);
          g.fill();
          g.beginPath();
          g.ellipse(0, 0, s * 0.72, s * 0.18, 0.3, 0, 7);
          g.stroke();
        } else if (kind === 3) {
          for (let k = 0; k <= 60; k++) {
            const q = (k / 60) * Math.PI * 4.4;
            g.lineTo(Math.cos(q) * q * s * 0.05, Math.sin(q) * q * s * 0.05);
          }
          g.stroke();
        } else if (kind === 4) {
          for (let k = 0; k < 5; k++) g.lineTo((k - 2) * s * 0.4, (k % 2 ? -1 : 1) * s * 0.3);
          g.stroke();
        } else {
          g.moveTo(-s * 0.4, 0);
          g.lineTo(s * 0.4, 0);
          g.moveTo(0, -s * 0.4);
          g.lineTo(0, s * 0.4);
          g.stroke();
        }
      });
    }
  });
}
