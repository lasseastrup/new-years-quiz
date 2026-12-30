import * as THREE from 'three';
import { canvasTex } from '../kit.ts';
import { DANGER, FAR, HALF, MID, NEAR, type Attack, type Runner, type Struck } from './field.ts';
import type { Marks } from './marks.ts';
import { VIVID } from './scales.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KEDEZILLA fights the only way it knows: with things from a slide show.
//
//    Bullets   punktopstilling – numbered bullet points that roll over you
//    Letters   (Disclaimer) – the small print falls from the sky
//    Bars      søjlediagram – columns shoot up from the ground
//    Pie       lagkagediagram – only one slice of it is safe
//    Stomp     a wave through the snow that must be jumped
//    Beam      the projector: whoever stands in its light falls asleep
//
//  They're all built once, and hide when they're over. Everything red is about
//  to hurt.
// ─────────────────────────────────────────────────────────────────────────────

const ARIAL = 'Arial, Helvetica, "Liberation Sans", sans-serif';
const v = new THREE.Vector3();
const { clamp, lerp, smoothstep } = THREE.MathUtils;
const rand = (a: number, b: number) => a + Math.random() * (b - a);

/** What the attacks ask the scene for: noise, dust and a shaking picture. */
export interface Noise {
  thud(at: THREE.Vector3, size: number): void;
  sound(name: 'whoosh' | 'thud' | 'pop' | 'roll' | 'svup' | 'tick' | 'slap' | 'hum', o?: { vol?: number; pitch?: number; delay?: number }): void;
}

// ═════════════════════════════ • Punktopstilling ═════════════════════════════

const LANES = [-14.4, -8.6, -2.9, 2.9, 8.6, 14.4];
const POINTS = ['Punkt 1', 'Punkt 2', 'Punkt 3', 'Eventuelt', 'Referat', 'Bilag 14', 'Se næste side', 'Spørgsmål?'];
const BALL = 1.95;

interface Ball {
  mesh: THREE.Mesh;
  text: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  lane: number;
  /** < 0: waiting. Then the flight from the mouth, then it rolls. */
  t: number;
  z: number;
  y: number;
  vy: number;
  on: boolean;
}

export class Bullets implements Attack {
  readonly root = new THREE.Group();
  on = false;
  private balls: Ball[] = [];
  private from = new THREE.Vector3();
  private readonly fly = 0.72;
  speed = 17;

  constructor(
    private marks: Marks,
    private noise: Noise,
  ) {
    const geo = new THREE.SphereGeometry(BALL, 36, 24);
    POINTS.forEach((label, i) => {
      // like a ball from a pool table: that way you can see it roll
      const map = canvasTex(512, 256, (g, w, h) => {
        g.fillStyle = '#141416';
        g.fillRect(0, 0, w, h);
        for (const x of [0.25, 0.75]) {
          g.fillStyle = '#f2f2f2';
          g.beginPath();
          g.ellipse(w * x, h / 2, w * 0.085, h * 0.17, 0, 0, 7);
          g.fill();
          g.fillStyle = '#141416';
          g.font = `700 ${h * 0.25}px ${ARIAL}`;
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(i + 1), w * x, h / 2 + 4);
        }
      });
      const mesh = new THREE.Mesh(geo, new THREE.MeshPhysicalMaterial({ map, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 }));
      mesh.castShadow = mesh.receiveShadow = true;
      const word = canvasTex(1024, 170, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#fff';
        g.font = `700 ${h * 0.86}px ${ARIAL}`;
        g.textBaseline = 'middle';
        g.fillText(label, 6, h / 2 + 6);
      });
      const text = new THREE.Mesh(new THREE.PlaneGeometry(12, 2), new THREE.MeshBasicMaterial({ map: word, alphaTest: 0.4, side: THREE.DoubleSide }));
      text.rotation.set(-0.5, 0, 0);
      text.userData.noShadow = true;
      mesh.visible = text.visible = false;
      this.root.add(mesh, text);
      this.balls.push({ mesh, text, lane: 0, t: 0, z: 0, y: 0, vy: 0, on: false });
    });
  }

  /** One volley down these lanes (numbers in LANES). They leave the mouth after `delay`. */
  fire(from: THREE.Vector3, lanes: number[], delay = 0.9): void {
    this.on = true;
    this.from.copy(from);
    for (const [k, lane] of lanes.entries()) {
      const b = this.balls.find((x) => !x.on);
      if (!b) return;
      Object.assign(b, { on: true, lane, t: -delay - k * 0.09, z: 0, y: 0, vy: 0 });
    }
  }
  static lanes(n: number): number[] {
    return LANES.map((_, i) => i).sort(() => Math.random() - 0.5).slice(0, n);
  }

  update(dt: number, runners: Runner[], struck: Struck): void {
    if (!this.on) return;
    let any = false;
    for (const b of this.balls) {
      if (!b.on) continue;
      any = true;
      const before = b.t;
      b.t += dt;
      const x = LANES[b.lane];
      const away = b.z > NEAR + 1;
      if (!away) this.marks.rect(x, (FAR + NEAR) / 2, 2.1, (NEAR - FAR) / 2 + 0.6, clamp((b.t + 1) / 1.6, 0.05, 1), DANGER);
      if (b.t < 0) continue;
      if (before < 0) {
        b.mesh.visible = true;
        this.noise.sound('pop', { pitch: 0.55, vol: 1 });
      }
      if (b.t < this.fly) {
        // out of the mouth in an arc, down to the far edge
        const k = b.t / this.fly;
        b.mesh.position.set(lerp(this.from.x, x, k), lerp(this.from.y, BALL, k * k) + Math.sin(k * Math.PI) * 5, lerp(this.from.z, FAR - 4, k));
        b.mesh.scale.setScalar(0.3 + 0.7 * k);
        b.mesh.rotation.x += dt * 9;
        b.z = FAR - 4;
        b.y = BALL;
        continue;
      }
      if (before < this.fly) {
        b.vy = 9;
        this.noise.thud(v.set(x, 0, b.z), 1);
        this.noise.sound('roll', { vol: 0.5, pitch: 0.8 });
        b.text.visible = true;
      }
      b.vy -= 38 * dt;
      b.y += b.vy * dt;
      if (b.y < BALL) {
        b.y = BALL;
        if (b.vy < -5) this.noise.thud(v.set(x, 0, b.z), 0.5);
        b.vy = b.vy < -5 ? -b.vy * 0.42 : 0;
      }
      b.z += this.speed * dt;
      b.mesh.position.set(x, b.y, b.z);
      b.mesh.scale.setScalar(1);
      b.mesh.rotation.x += (this.speed / BALL) * dt;
      b.text.position.set(x + 4.4, 1.05, b.z - BALL - 0.6);
      for (const r of runners) {
        if (Math.abs(r.pos.x - x) < BALL + 0.35 && Math.abs(r.pos.z - b.z) < BALL + 0.3 && r.pos.y < b.y + BALL * 0.72) struck(r, b.mesh.position, 1.2);
      }
      if (b.z > 52) {
        b.on = b.mesh.visible = b.text.visible = false;
      }
    }
    this.on = any;
  }

  danger(x: number, z: number): number {
    let d = 0;
    for (const b of this.balls) {
      if (!b.on || b.z > z + 2) continue;
      d = Math.max(d, clamp(1.25 - Math.max(0, Math.abs(x - LANES[b.lane]) - BALL) / 1.5, 0, 1));
    }
    return d;
  }
  jump(r: Runner): boolean {
    return this.balls.some((b) => b.on && b.t > this.fly && Math.abs(r.pos.x - LANES[b.lane]) < BALL + 0.6 && r.pos.z - b.z > 0 && r.pos.z - b.z < this.speed * 0.34);
  }
  clear(): void {
    this.on = false;
    for (const b of this.balls) b.on = b.mesh.visible = b.text.visible = false;
  }
}

// ═════════════════════════════ (Disclaimer) ═════════════════════════════

const SMALL_PRINT = '(DISCLAIMER:ALTERLAVETMEDAI!)';
const GLYPHS = [...new Set(SMALL_PRINT)];
const LAYERS = 11;
const DROP = 0.95;

interface Glyph {
  x: number;
  z: number;
  t: number;
  life: number;
  turn: number;
  tilt: number;
  glyph: number;
  on: boolean;
  down: boolean;
}

export class Letters implements Attack {
  readonly root = new THREE.Group();
  on = false;
  private mesh: THREE.InstancedMesh;
  private list: Glyph[] = [];
  private ids: THREE.InstancedBufferAttribute;
  private left = 0;
  private wait = 0;
  private every = 0.2;
  private count = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private e = new THREE.Euler();
  private s = new THREE.Vector3();

  constructor(
    private marks: Marks,
    private noise: Noise,
    max = 30,
  ) {
    const cols = 6;
    const rows = Math.ceil(GLYPHS.length / cols);
    const map = canvasTex(cols * 160, rows * 160, (g) => {
      g.fillStyle = '#fff';
      g.font = `700 150px ${ARIAL}`;
      g.textAlign = 'center';
      g.textBaseline = 'alphabetic';
      GLYPHS.forEach((c, i) => g.fillText(c, (i % cols) * 160 + 80, Math.floor(i / cols) * 160 + 134));
    }, { srgb: false });
    // a letter with thickness: the same cut-out, eleven times behind each other
    const quads: number[] = [];
    const uvs: number[] = [];
    const layer: number[] = [];
    const idx: number[] = [];
    for (let l = 0; l < LAYERS; l++) {
      const z = (l / (LAYERS - 1) - 0.5) * 0.34;
      const o = quads.length / 3;
      quads.push(-0.5, 0, z, 0.5, 0, z, 0.5, 1, z, -0.5, 1, z);
      uvs.push(0, 0, 1, 0, 1, 1, 0, 1);
      const k = l === 0 || l === LAYERS - 1 ? 1 : 0;
      layer.push(k, k, k, k);
      idx.push(o, o + 1, o + 2, o, o + 2, o + 3);
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.Float32BufferAttribute(quads, 3));
    geo.setAttribute('normal', new THREE.Float32BufferAttribute(quads.map((_, i) => (i % 3 === 2 ? 1 : 0)), 3));
    geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
    geo.setAttribute('aLayer', new THREE.Float32BufferAttribute(layer, 1));
    geo.setIndex(idx);
    this.ids = new THREE.InstancedBufferAttribute(new Float32Array(max), 1);
    geo.setAttribute('aGlyph', this.ids);
    const mat = new THREE.MeshStandardMaterial({ color: '#f0f0f0', roughness: 0.5, side: THREE.DoubleSide });
    const glsl = /* glsl */ `
      vec2 at = vec2(mod(vGlyph, ${cols}.0), floor(vGlyph / ${cols}.0));
      vec2 guv = vec2((at.x + vGuv.x) / ${cols}.0, 1.0 - (at.y + 1.0 - vGuv.y) / ${rows}.0);
      if (texture2D(tGlyph, guv).a < 0.5) discard;`;
    const patch = (s: { uniforms: Record<string, THREE.IUniform>; vertexShader: string; fragmentShader: string }, lit: boolean) => {
      s.uniforms.tGlyph = { value: map };
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\n attribute float aGlyph;\n attribute float aLayer;\n varying float vGlyph;\n varying float vLayer;\n varying vec2 vGuv;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vGlyph = aGlyph;\n vLayer = aLayer;\n vGuv = uv;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n uniform sampler2D tGlyph;\n varying float vGlyph;\n varying float vLayer;\n varying vec2 vGuv;');
      s.fragmentShader = lit
        ? s.fragmentShader
            .replace('#include <color_fragment>', `#include <color_fragment>\n { ${glsl} }\n diffuseColor.rgb *= mix(0.3, 1.0, vLayer);`)
            .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += vec3(0.3) * vLayer;')
        : s.fragmentShader.replace('#include <alphatest_fragment>', `{ ${glsl} }`);
    };
    mat.onBeforeCompile = (s) => patch(s, true);
    const depth = new THREE.MeshDepthMaterial({ depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide });
    depth.onBeforeCompile = (s) => patch(s, false);
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.customDepthMaterial = depth;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    for (let i = 0; i < max; i++) {
      this.list.push({ x: 0, z: 0, t: 0, life: 0, turn: 0, tilt: 0, glyph: 0, on: false, down: false });
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    }
    this.root.add(this.mesh);
    this.mesh.visible = false;
  }

  /** Small print for `seconds`, `rate` letters a second. */
  rain(seconds: number, rate: number): void {
    this.on = this.mesh.visible = true;
    this.left = seconds;
    this.every = 1 / rate;
    this.wait = 0;
    this.count = 0;
  }

  update(dt: number, runners: Runner[], struck: Struck): void {
    if (!this.on) return;
    if (this.left > 0) {
      this.left -= dt;
      this.wait -= dt;
      if (this.wait <= 0) {
        this.wait = this.every * rand(0.8, 1.2);
        this.drop(runners);
      }
    }
    let any = this.left > 0;
    this.list.forEach((l, i) => {
      if (!l.on) return;
      any = true;
      l.t += dt;
      const k = l.t / DROP;
      if (k < 1) {
        this.marks.circle(l.x, l.z, 1.75, Math.max(0.06, k), DANGER);
        this.place(i, l, 34 * (1 - k * k), 3.9, l.turn + (1 - k) * 5);
        return;
      }
      if (!l.down) {
        l.down = true;
        this.noise.thud(v.set(l.x, 0, l.z), 0.8);
        for (const r of runners) if (Math.hypot(r.pos.x - l.x, r.pos.z - l.z) < 2 && r.pos.y < 3) struck(r, v.set(l.x, 0, l.z), 0.9);
      }
      const old = l.t - DROP;
      if (old > l.life) {
        // it tips over and sinks into the snow
        const e = (old - l.life) / 0.6;
        if (e >= 1) {
          l.on = false;
          this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
          return;
        }
        this.place(i, l, -e * e * 4, 3.9, l.turn, l.tilt + e * 0.7);
        return;
      }
      this.place(i, l, -0.25, 3.9 * (1 - 0.35 * Math.exp(-old * 13) * Math.cos(old * 34)), l.turn, l.tilt);
      // they stand there and are in the way
      for (const r of runners) {
        const [dx, dz] = [r.pos.x - l.x, r.pos.z - l.z];
        const d = Math.hypot(dx, dz);
        if (d < 1.7 && d > 0.01 && r.pos.y < 2.6) {
          r.pos.x = l.x + (dx / d) * 1.7;
          r.pos.z = l.z + (dz / d) * 1.7;
        }
      }
    });
    this.mesh.instanceMatrix.needsUpdate = true;
    if (!any) this.clear();
  }

  private drop(runners: Runner[]): void {
    const i = this.list.findIndex((l) => !l.on);
    if (i < 0) return;
    const l = this.list[i];
    // every other one is meant for somebody
    const r = this.count % 2 ? runners[Math.floor(Math.random() * runners.length)] : null;
    l.x = r ? r.pos.x + r.vel.x * 0.55 + rand(-1.4, 1.4) : rand(-HALF + 1, HALF - 1);
    l.z = r ? r.pos.z + r.vel.z * 0.55 + rand(-1.4, 1.4) : rand(FAR + 1, NEAR - 1);
    l.x = clamp(l.x, -HALF + 1, HALF - 1);
    l.z = clamp(l.z, FAR + 1, NEAR - 1);
    l.t = 0;
    l.life = rand(1.6, 2.8);
    l.turn = rand(-0.5, 0.5);
    l.tilt = rand(-0.16, 0.16);
    l.on = true;
    l.down = false;
    l.glyph = GLYPHS.indexOf(SMALL_PRINT[this.count++ % SMALL_PRINT.length]);
    this.ids.setX(i, l.glyph);
    this.ids.needsUpdate = true;
    this.noise.sound('svup', { vol: 0.22, pitch: rand(0.8, 1.2) });
  }
  private place(i: number, l: Glyph, y: number, size: number, turn: number, tilt = 0): void {
    this.q.setFromEuler(this.e.set(tilt * 0.6, turn, tilt));
    this.mesh.setMatrixAt(i, this.m.compose(v.set(l.x, y, l.z), this.q, this.s.set(3.9, size, 3.9)));
  }

  danger(x: number, z: number): number {
    let d = 0;
    for (const l of this.list) if (l.on && l.t < DROP) d = Math.max(d, clamp(1.6 - Math.hypot(x - l.x, z - l.z) / 2.4, 0, 1));
    return d;
  }
  clear(): void {
    this.on = this.mesh.visible = false;
    this.left = 0;
    this.list.forEach((l, i) => {
      l.on = false;
      this.mesh.setMatrixAt(i, this.m.makeScale(0, 0, 0));
    });
    this.mesh.instanceMatrix.needsUpdate = true;
  }
}

// ═════════════════════════════ Søjlediagram ═════════════════════════════

const COLS = 8;
const STEP = (HALF * 2) / COLS;
const WARN = 1.15;

interface Bar {
  x: number;
  z: number;
  h: number;
  t: number;
  on: boolean;
  up: boolean;
  label: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  box: THREE.Mesh<THREE.BoxGeometry, THREE.MeshStandardMaterial>;
}

export class Bars implements Attack {
  readonly root = new THREE.Group();
  on = false;
  private bars: Bar[] = [];

  constructor(
    private marks: Marks,
    private noise: Noise,
  ) {
    const geo = new THREE.BoxGeometry(STEP - 1.1, 1, 4.4).translate(0, 0.5, 0);
    for (let i = 0; i < COLS * 2; i++) {
      const box = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: ['#e4e4e4', '#8c8c8c', '#4c4c4c'][i % 3], roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0.06 }));
      box.castShadow = box.receiveShadow = true;
      const map = canvasTex(256, 128, (g, w, h) => {
        g.clearRect(0, 0, w, h);
        g.fillStyle = '#fff';
        g.strokeStyle = '#212121';
        g.lineWidth = 14;
        g.font = `700 ${h * 0.74}px ${ARIAL}`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const t = `${[42, 87, 98, 12, 66, 73, 99, 31][i % 8]} %`;
        g.strokeText(t, w / 2, h / 2 + 4);
        g.fillText(t, w / 2, h / 2 + 4);
      });
      const label = new THREE.Mesh(new THREE.PlaneGeometry(3.6, 1.8), new THREE.MeshBasicMaterial({ map, alphaTest: 0.35 }));
      label.userData.noShadow = true;
      box.visible = label.visible = false;
      this.root.add(box, label);
      this.bars.push({ x: 0, z: 0, h: 0, t: 0, on: false, up: false, label, box });
    }
  }

  /** A row of columns at `z`; the ones in `gaps` (0 … 7) stay down. */
  row(z: number, gaps: number[], delay = 0): void {
    this.on = true;
    for (let c = 0; c < COLS; c++) {
      if (gaps.includes(c)) continue;
      const b = this.bars.find((x) => !x.on);
      if (!b) return;
      b.on = true;
      b.up = false;
      b.t = -delay - c * 0.05;
      b.x = -HALF + STEP * (c + 0.5);
      b.z = z;
      b.h = rand(3.4, 9.5);
      b.box.scale.y = 0.01;
    }
  }

  update(dt: number, runners: Runner[], struck: Struck): void {
    if (!this.on) return;
    let any = false;
    for (const b of this.bars) {
      if (!b.on) continue;
      any = true;
      b.t += dt;
      if (b.t < 0) continue;
      const [hx, hz] = [(STEP - 1.1) / 2, 2.2];
      if (b.t < WARN) {
        this.marks.rect(b.x, b.z, hx, hz, Math.max(0.06, b.t / WARN), DANGER);
        continue;
      }
      const t = b.t - WARN;
      const inside = (r: Runner, m: number) => Math.abs(r.pos.x - b.x) < hx + m && Math.abs(r.pos.z - b.z) < hz + m;
      if (!b.up) {
        b.up = true;
        b.box.visible = b.label.visible = true;
        this.noise.thud(v.set(b.x, 0, b.z + 2), 1);
        this.noise.sound('svup', { vol: 0.5, pitch: 0.55 + b.h * 0.05 });
        for (const r of runners) if (inside(r, 0.25) && r.pos.y < 2) struck(r, v.set(b.x, -3, b.z), 1.9);
      }
      const h = t < 1.15 ? b.h * (1 - Math.exp(-t * 17) * Math.cos(t * 26)) : b.h * (1 - smoothstep(t, 1.15, 1.55));
      if (t > 1.55) {
        b.on = b.box.visible = b.label.visible = false;
        continue;
      }
      b.box.position.set(b.x, -0.05, b.z);
      b.box.scale.y = Math.max(0.01, h);
      b.label.position.set(b.x, h + 1.15, b.z + 2.2);
      for (const r of runners) {
        // round the sides, not through
        if (!inside(r, 0.6) || r.pos.y > h) continue;
        const dx = r.pos.x - b.x;
        const dz = r.pos.z - b.z;
        if (hx + 0.6 - Math.abs(dx) < hz + 0.6 - Math.abs(dz)) r.pos.x = b.x + Math.sign(dx || 1) * (hx + 0.6);
        else r.pos.z = b.z + Math.sign(dz || 1) * (hz + 0.6);
      }
    }
    this.on = any;
  }

  danger(x: number, z: number): number {
    let d = 0;
    for (const b of this.bars) {
      if (!b.on || b.t > WARN + 0.2 || b.t < 0) continue;
      const out = Math.max(Math.abs(x - b.x) - (STEP - 1.1) / 2, Math.abs(z - b.z) - 2.2);
      d = Math.max(d, clamp(1 - (out - 0.4) / 1.4, 0, 1));
    }
    return d;
  }
  clear(): void {
    this.on = false;
    for (const b of this.bars) b.on = b.box.visible = b.label.visible = false;
  }
}

// ═════════════════════════════ Lagkagediagram ═════════════════════════════

const PIE_R = 27;
/** The slices meet at the far edge, so everybody can see which one they stand in. */
const PIE_Z = -3;

export class Pie implements Attack {
  readonly root = new THREE.Group();
  on = false;
  /** How long you have, and how long it's been. */
  private secs = 3;
  private t = 0;
  private hit = false;
  /** Where the slices begin (angles from straight at the camera, left to right), and which one is safe. */
  private cuts: number[] = [];
  private safe = 0;
  readonly u = { uCuts: { value: new Float32Array(6) }, uSafe: { value: 0 }, uShow: { value: 0 }, uWarn: { value: 0 }, uSlam: { value: 0 }, uTime: { value: 0 } };
  /** What's written over the slices: angle, words, safe. */
  labels: { at: THREE.Vector3; text: string; safe: boolean }[] = [];
  /** The half of the circle in front of the monster is all that's used. */
  static readonly SPREAD = 1.36;

  constructor(private noise: Noise) {
    const g = new THREE.CircleGeometry(PIE_R, 96, -Math.PI / 2 - Pie.SPREAD - 0.06, (Pie.SPREAD + 0.06) * 2).rotateX(-Math.PI / 2);
    // (rotated flat, the circle's own "down" is towards the camera)
    const mat = new THREE.ShaderMaterial({
      uniforms: this.u,
      polygonOffset: true,
      polygonOffsetFactor: -6,
      polygonOffsetUnits: -6,
      vertexShader: 'varying vec2 vP; void main() { vP = position.xz; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        uniform float uCuts[6]; uniform float uSafe, uShow, uWarn, uSlam, uTime;
        varying vec2 vP;
        void main() {
          float r = length(vP);
          float a = atan(vP.x, vP.y);
          // it comes in like the hand of a clock
          if (a > -${Pie.SPREAD.toFixed(3)} + uShow * ${(Pie.SPREAD * 2).toFixed(3)} || r > ${(PIE_R - 0.2).toFixed(2)}) discard;
          float slice = 0.0;
          float line = 9.0;
          for (int i = 1; i < 6; i++) {
            if (a > uCuts[i]) slice = float(i);
            line = min(line, abs(a - uCuts[i]) * r);
          }
          bool ok = abs(slice - uSafe) < 0.5;
          vec3 grey = vec3(mod(slice, 2.0) < 0.5 ? 0.13 : 0.24);
          // the last second everything else blinks red
          float blink = uWarn * (0.62 + 0.38 * sin(uTime * 11.0));
          vec3 bad = mix(grey, vec3(1.0, 0.02, 0.05), blink * 0.55 * step(0.42, fract((vP.x + vP.y) * 0.3 + uTime * 0.4)));
          bad = mix(bad, vec3(0.62), uSlam);
          float glow = 0.5 + 0.5 * sin(r * 0.9 - uTime * 7.0);
          vec3 good = mix(vec3(0.0, 0.3, 0.1), vec3(0.04, 0.56, 0.16), glow);
          vec3 c = ok ? good : bad;
          if (line < 0.16 || r > ${(PIE_R - 0.55).toFixed(2)}) c = vec3(0.72);
          bool vivid = ok || (uWarn > 0.3 && uSlam < 0.1);
          gl_FragColor = vec4(c, vivid ? ${VIVID}.0 : 1.0);
        }`,
    });
    const disc = new THREE.Mesh(g, mat);
    disc.position.set(0, 0.05, PIE_Z);
    disc.userData.noShadow = true;
    this.root.add(disc);
    this.root.visible = false;
  }

  /** Serve it: the safe slice is `share` of the cake (0–1). */
  serve(share: number, secs: number, words: string[]): void {
    this.on = this.root.visible = true;
    this.t = 0;
    this.secs = secs;
    this.hit = false;
    const S = Pie.SPREAD;
    const wide = share * 2 * S;
    // not at the very edge, and never where it was
    let mid = 0;
    for (let i = 0; i < 9; i++) {
      mid = rand(-S * 0.62 + wide / 2, S * 0.62 - wide / 2);
      if (Math.abs(mid - this.last) > 0.5) break;
    }
    this.last = mid;
    const cuts = [-S - 1];
    const lo = mid - wide / 2;
    const hi = mid + wide / 2;
    cuts.push(-S + (lo + S) * rand(0.4, 0.6), lo, hi, hi + (S - hi) * rand(0.4, 0.6), 9);
    this.cuts = cuts;
    this.safe = 2;
    this.u.uCuts.value.set(cuts);
    this.u.uSafe.value = this.safe;
    const mids = [-S, cuts[1], lo, hi, cuts[4], S];
    this.labels = [0, 1, 2, 3, 4].map((i) => {
      const a = (mids[i] + mids[i + 1]) / 2;
      return { at: new THREE.Vector3(Math.sin(a) * 17, 0.3, PIE_Z + Math.cos(a) * 17), text: i === 2 ? words[0] : words[1 + (i > 2 ? i - 1 : i)] ?? '', safe: i === 2 };
    });
    this.noise.sound('whoosh', { vol: 0.8, pitch: 0.7 });
  }
  private last = 9;

  angle(x: number, z: number): number {
    return Math.atan2(x, z - PIE_Z);
  }
  inside(x: number, z: number, margin = 0): boolean {
    const a = this.angle(x, z);
    const m = margin / Math.max(2, Math.hypot(x, z - PIE_Z));
    return a > this.cuts[this.safe] - m && a < this.cuts[this.safe + 1] + m;
  }
  /** Somewhere in the good slice, at this distance from the tip. */
  spot(k: number, out: THREE.Vector3): THREE.Vector3 {
    const a = (this.cuts[this.safe] + this.cuts[this.safe + 1]) / 2;
    const r = 8 + k * 12;
    return out.set(Math.sin(a) * r, 0, PIE_Z + Math.cos(a) * r);
  }
  /** 0–1: how little time there is left. */
  get urgency(): number {
    return this.on ? clamp(this.t / this.secs, 0, 1) : 0;
  }

  update(dt: number, runners: Runner[], struck: Struck): void {
    if (!this.on) return;
    this.t += dt;
    this.u.uTime.value += dt;
    this.u.uShow.value = smoothstep(this.t, 0, 0.5);
    this.u.uWarn.value = smoothstep(this.t, this.secs - 1.2, this.secs - 0.5);
    if (this.t >= this.secs && !this.hit) {
      this.hit = true;
      this.noise.sound('slap', { vol: 1.2, pitch: 0.5 });
      for (let i = 0; i < 14; i++) {
        const a = rand(-Pie.SPREAD, Pie.SPREAD);
        const d = rand(6, 23);
        const at = new THREE.Vector3(Math.sin(a) * d, 0, PIE_Z + Math.cos(a) * d);
        if (!this.inside(at.x, at.z)) this.noise.thud(at, 0.9);
      }
      for (const r of runners) if (!this.inside(r.pos.x, r.pos.z, 0.7)) struck(r, v.set(r.pos.x, -3, r.pos.z), 1.7);
    }
    const after = this.t - this.secs;
    this.u.uSlam.value = after > 0 ? Math.exp(-after * 5) : 0;
    if (after > 0.35) this.labels = [];
    if (after > 0.75) this.clear();
    else if (after > 0.35) this.u.uShow.value = 1 - smoothstep(after, 0.35, 0.72);
  }

  danger(x: number, z: number): number {
    return this.on && !this.hit && !this.inside(x, z, -0.7) ? 0.9 : 0;
  }
  clear(): void {
    this.on = this.root.visible = false;
    this.labels = [];
  }
}

// ═════════════════════════════ STAMP ═════════════════════════════

const WAVE = 15;

export class Stomp implements Attack {
  readonly root = new THREE.Group();
  on = false;
  private r = 0;
  private at = new THREE.Vector3();
  private u = { uR: { value: 0 }, uAt: { value: this.at }, uK: { value: 1 } };
  private hit = new Set<Runner>();

  constructor(private noise: Noise) {
    // a ridge in the snow that travels outwards: angle along, height across
    const A = 90;
    const D = 7;
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= A; i++) for (let j = 0; j <= D; j++) pos.push((i / A - 0.5) * 2, j / D, 0);
    for (let i = 0; i < A; i++) for (let j = 0; j < D; j++) {
      const a = i * (D + 1) + j;
      idx.push(a, a + 1, a + D + 1, a + 1, a + D + 2, a + D + 1);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(pos.map((_, i) => (i % 3 === 1 ? 1 : 0)), 3));
    g.setIndex(idx);
    const mat = new THREE.MeshStandardMaterial({ color: '#dfe6f5', roughness: 0.75, side: THREE.DoubleSide });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      const shape = /* glsl */ `
        uniform float uR; uniform vec3 uAt; uniform float uK;
        varying float vTop;
        vec3 ridge(vec2 q) {
          float a = q.x * 1.25;
          // steep in front, long behind
          float h = pow(max(0.0, sin(q.y * 3.14159)), 0.8) * smoothstep(0.0, 0.35, 1.0 - q.y * 0.4);
          float bumps = 0.86 + 0.14 * sin(a * uR * 2.3) + 0.1 * sin(a * uR * 5.1 + 2.0);
          float r = uR - 3.4 + q.y * 3.6 + h * 0.5;
          return vec3(uAt.x + sin(a) * r, h * 1.9 * uK * bumps - 0.02, uAt.z + cos(a) * r);
        }`;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', `#include <common>\n ${shape}`)
        .replace('#include <beginnormal_vertex>', /* glsl */ `
          vec3 r0 = ridge(position.xy);
          vec3 rA = ridge(position.xy + vec2(0.004, 0.0)) - r0;
          vec3 rB = ridge(position.xy + vec2(0.0, 0.03)) - r0;
          vec3 objectNormal = normalize(cross(rB, rA) + vec3(0.0, 1e-5, 0.0));`)
        .replace('#include <begin_vertex>', 'vec3 transformed = r0;\n vTop = position.y;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\n varying float vTop;')
        .replace('#include <dithering_fragment>', /* glsl */ `#include <dithering_fragment>
          // a red crest: jump!
          if (vTop > 0.42 && vTop < 0.68) gl_FragColor = vec4(1.0, 0.02, 0.05, ${VIVID}.0);`);
    };
    const mesh = new THREE.Mesh(g, mat);
    mesh.frustumCulled = false;
    mesh.userData.noCast = true;
    this.root.add(mesh);
    this.root.visible = false;
  }

  /** A foot has landed here. */
  start(at: THREE.Vector3): void {
    this.on = this.root.visible = true;
    this.at.copy(at);
    this.r = 6;
    this.hit.clear();
    this.noise.sound('thud', { vol: 1.6, pitch: 0.5 });
  }

  private reach(x: number, z: number): number {
    return Math.hypot(x - this.at.x, z - this.at.z) - this.r;
  }

  update(dt: number, runners: Runner[], struck: Struck): void {
    if (!this.on) return;
    this.r += WAVE * dt;
    const end = Math.hypot(HALF, NEAR - this.at.z) + 8;
    this.u.uR.value = this.r;
    this.u.uK.value = smoothstep(this.r, 6, 12) * (1 - smoothstep(this.r, end - 8, end));
    for (const r of runners) {
      if (Math.abs(this.reach(r.pos.x, r.pos.z) + 1.4) < 1 && r.pos.y < 0.75 && !this.hit.has(r)) {
        this.hit.add(r);
        struck(r, v.set(r.pos.x, 0, r.pos.z - 2), 1);
      }
    }
    if (this.r > end) this.clear();
  }

  danger(): number {
    return 0;
  }
  jump(r: Runner): boolean {
    const d = this.on ? this.reach(r.pos.x, r.pos.z) : 99;
    return d > 1 && d < 3.6;
  }
  clear(): void {
    this.on = this.root.visible = false;
  }
}

// ═════════════════════════════ PROJEKTOR ═════════════════════════════

const PATCH = new THREE.Vector2(5.4, 3.3);

export class Beam implements Attack {
  readonly root = new THREE.Group();
  on = false;
  readonly at = new THREE.Vector3(0, 0, MID);
  private from = new THREE.Vector3();
  private left = 0;
  private k = 0;
  private pick = 0;
  private target: Runner | null = null;
  private u: Record<string, THREE.IUniform>;
  private cone: THREE.BufferAttribute;
  private patch: THREE.Mesh;

  constructor(private noise: Noise) {
    const map = canvasTex(1024, 626, (g, w, h) => {
      g.fillStyle = '#cfcfcf';
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#6a6a6a';
      g.fillStyle = '#4a4a4a';
      g.lineWidth = 6;
      g.setLineDash([22, 16]);
      g.strokeRect(50, 60, w - 100, 190);
      g.strokeRect(50, 300, w - 100, 270);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.font = `400 72px ${ARIAL}`;
      g.fillText('Klik for at tilføje en titel', w / 2, 158);
      g.font = `400 54px ${ARIAL}`;
      g.fillText('• Klik for at falde i søvn', w / 2, 435);
    });
    this.u = { uK: { value: 0 }, tMap: { value: map }, uTime: { value: 0 } };
    this.patch = new THREE.Mesh(
      new THREE.PlaneGeometry(PATCH.x * 2, PATCH.y * 2).rotateX(-Math.PI / 2),
      new THREE.ShaderMaterial({
        uniforms: this.u,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -8,
        polygonOffsetUnits: -8,
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform sampler2D tMap; uniform float uK; varying vec2 vUv; void main() { vec2 e = min(vUv, 1.0 - vUv); gl_FragColor = vec4(texture2D(tMap, vUv).rgb * 1.35, uK * 0.92 * smoothstep(0.0, 0.02, min(e.x, e.y))); }',
      }),
    );
    this.patch.userData.noShadow = true;
    // the light on its way: a pyramid from the screen to the four corners
    const g = new THREE.BufferGeometry();
    this.cone = new THREE.BufferAttribute(new Float32Array(8 * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.BufferAttribute;
    g.setAttribute('position', this.cone);
    g.setAttribute('aK', new THREE.Float32BufferAttribute([0, 0, 0, 0, 1, 1, 1, 1], 1));
    g.setIndex([0, 1, 5, 0, 5, 4, 1, 2, 6, 1, 6, 5, 2, 3, 7, 2, 7, 6, 3, 0, 4, 3, 4, 7]);
    const light = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        vertexShader: 'attribute float aK; varying float vK; varying vec3 vP; void main() { vK = aK; vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform float uK, uTime; varying float vK; varying vec3 vP;
          float h(vec3 p) { return fract(sin(dot(p, vec3(12.98, 78.23, 37.7))) * 43758.5); }
          float n(vec3 p) { vec3 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f);
            return mix(mix(mix(h(i), h(i + vec3(1, 0, 0)), f.x), mix(h(i + vec3(0, 1, 0)), h(i + vec3(1, 1, 0)), f.x), f.y), mix(mix(h(i + vec3(0, 0, 1)), h(i + vec3(1, 0, 1)), f.x), mix(h(i + vec3(0, 1, 1)), h(i + vec3(1, 1, 1)), f.x), f.y), f.z); }
          void main() {
            // dust in the light
            float d = n(vP * 0.55 + vec3(0.0, uTime * 0.7, uTime * 0.3)) * 0.6 + n(vP * 1.7 - vec3(uTime * 0.5, 0.0, 0.0)) * 0.4;
            gl_FragColor = vec4(vec3(0.95, 0.97, 1.0), uK * (0.05 + 0.2 * d) * (1.0 - 0.55 * vK));
          }`,
      }),
    );
    light.frustumCulled = false;
    light.renderOrder = 6;
    light.userData.noShadow = true;
    this.root.add(this.patch, light);
    this.root.visible = false;
  }

  start(seconds: number): void {
    this.on = this.root.visible = true;
    this.left = seconds;
    this.k = 0;
    this.pick = 0;
    this.at.set(0, 0, FAR - 3);
    this.noise.sound('hum', { vol: 0.7, pitch: 0.7 });
  }
  stop(): void {
    this.left = Math.min(this.left, 0);
  }
  /** Where the light comes from (the monster's screen: it moves). */
  aim(from: THREE.Vector3): void {
    this.from.copy(from);
  }
  covers(x: number, z: number, m = 0): boolean {
    return Math.abs(x - this.at.x) < PATCH.x + m && Math.abs(z - this.at.z) < PATCH.y + m;
  }

  update(dt: number, runners: Runner[], struck: Struck): void {
    if (!this.on) return;
    this.left -= dt;
    this.k = clamp(this.k + (this.left > 0 ? dt / 0.4 : -dt / 0.35), 0, 1);
    if (this.k <= 0 && this.left <= 0) return this.clear();
    this.u.uTime.value += dt;
    this.u.uK.value = this.k * (0.97 + 0.03 * Math.sin(this.u.uTime.value * 9));
    // it wanders after one of them at a time, a little slower than they can run
    this.pick -= dt;
    if (this.pick <= 0 || !this.target || this.target.asleep > 0) {
      const awake = runners.filter((r) => r.asleep <= 0);
      const list = awake.length ? awake : runners;
      this.target = list[Math.floor(Math.random() * list.length)] ?? null;
      this.pick = rand(1.8, 2.8);
    }
    if (this.target) {
      const [dx, dz] = [this.target.pos.x - this.at.x, this.target.pos.z - this.at.z];
      const d = Math.hypot(dx, dz);
      const s = Math.min(d, 7.2 * dt);
      if (d > 0.01) {
        this.at.x += (dx / d) * s;
        this.at.z += (dz / d) * s;
      }
      this.at.x = clamp(this.at.x, -HALF + 3, HALF - 3);
      this.at.z = clamp(this.at.z, FAR - 3, NEAR - 1);
    }
    this.patch.position.set(this.at.x, 0.09, this.at.z);
    const p = this.cone;
    [[-1, 1], [1, 1], [1, -1], [-1, -1]].forEach(([sx, sy], i) => {
      p.setXYZ(i, this.from.x + sx * 3.4, this.from.y + sy * 2.5, this.from.z);
      p.setXYZ(i + 4, this.at.x + sx * PATCH.x, 0.05, this.at.z - sy * PATCH.y);
    });
    p.needsUpdate = true;
    if (this.k < 0.8) return;
    for (const r of runners) {
      const lit = r.asleep <= 0 && r.safe <= 0 && this.covers(r.pos.x, r.pos.z);
      r.drowsy = clamp(r.drowsy + (lit ? dt / 0.75 : -dt / 0.9), 0, 1);
      if (r.drowsy >= 1) {
        r.drowsy = 0;
        struck(r, r.pos, 0);
      }
    }
  }

  danger(x: number, z: number): number {
    if (!this.on) return 0;
    const out = Math.max(Math.abs(x - this.at.x) - PATCH.x, Math.abs(z - this.at.z) - PATCH.y);
    return clamp(1 - (out - 0.5) / 2.5, 0, 1);
  }
  clear(): void {
    this.on = this.root.visible = false;
    this.k = 0;
    this.left = 0;
    this.target = null;
  }
}
