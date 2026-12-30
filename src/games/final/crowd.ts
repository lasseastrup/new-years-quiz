import * as THREE from 'three';
import { quality } from '../../engine/gfx/quality.ts';
import { ball, cone, cyl, pill, ring } from '../../figures/shapes.ts';
import { merge } from '../kit.ts';
import { ADULTS, KIDS } from './ice.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE AUDIENCE. Hundreds of snowmen, kransekager, penguins, small Kurts,
//  rockets and hares, each with a scarf in its team's colour. They bob to
//  the music, turn their heads after the ball, throw their arms up when it goes
//  in, and do the wave. All of it happens on the graphics card: one drawing
//  per kind, however many there are.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
export interface Seat {
  x: number;
  y: number;
  z: number;
  /** Looks this way (0 = towards +z). */
  turn: number;
  team: 0 | 1;
}

interface Part {
  geo: THREE.BufferGeometry;
  color: string;
  /** −1/1 = an arm on that side. */
  arm?: number;
  /** Takes the team's colour. */
  tint?: boolean;
  /** Shines (screens, eyes). */
  glow?: number;
}
const at = (g: THREE.BufferGeometry, x: number, y: number, z: number, rx = 0, ry = 0, rz = 0, s: number | [number, number, number] = 1) => {
  const m = new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), Array.isArray(s) ? new THREE.Vector3(...s) : new THREE.Vector3(s, s, s));
  return g.applyMatrix4(m);
};

/** Colours and "what is this" go into the corners themselves. */
function model(parts: Part[]): THREE.BufferGeometry {
  const c = new THREE.Color();
  return merge(
    ...parts.map((p) => {
      const g = p.geo.index ? p.geo.toNonIndexed() : p.geo;
      const n = g.attributes.position.count;
      const col = new Float32Array(n * 3);
      const info = new Float32Array(n * 3);
      c.set(p.color);
      for (let i = 0; i < n; i++) {
        col.set([c.r, c.g, c.b], i * 3);
        info.set([p.arm ?? 0, p.tint ? 1 : 0, p.glow ?? 0], i * 3);
      }
      const out = new THREE.BufferGeometry();
      out.setAttribute('position', g.attributes.position);
      out.setAttribute('normal', g.attributes.normal);
      out.setAttribute('color', new THREE.BufferAttribute(col, 3));
      out.setAttribute('aInfo', new THREE.BufferAttribute(info, 3));
      return out;
    }),
  );
}

const scarf = (y: number, r: number, wide = 1): Part[] => [
  { geo: at(ring(r, 0.075, 12, 5), 0, y, 0, PI / 2, 0, 0, [wide, 1, 1]), color: '#ffffff', tint: true },
  { geo: at(new THREE.BoxGeometry(0.13, 0.36, 0.05), 0.15, y - 0.2, r * 0.86, -0.1, 0, 0.12), color: '#ffffff', tint: true },
];
const eyes = (y: number, z: number, gap: number, r = 0.045, color = '#1a1d2b'): Part[] => [-1, 1].map((s) => ({ geo: at(ball(r, 6, 5), s * gap, y, z), color }));

const KINDS: (() => THREE.BufferGeometry)[] = [
  // a snowman
  () =>
    model([
      { geo: at(ball(0.44, 12, 9), 0, 0.36, 0, 0, 0, 0, [1, 0.88, 1]), color: '#f3f7ff' },
      { geo: at(ball(0.32, 11, 8), 0, 0.86, 0), color: '#ffffff' },
      { geo: at(ball(0.24, 11, 8), 0, 1.26, 0), color: '#ffffff' },
      { geo: at(cone(0.05, 0.26, 6), 0, 1.25, 0.3, PI / 2, 0, 0), color: '#ff8a2a' },
      ...eyes(1.33, 0.21, 0.09, 0.034),
      ...scarf(1.05, 0.2),
      { geo: at(cyl(0.16, 0.18, 0.24, 9), 0, 1.56, 0, 0, 0, 0.1), color: '#2a2f45' },
      { geo: at(cyl(0.27, 0.27, 0.035, 11), 0, 1.45, 0, 0, 0, 0.1), color: '#2a2f45' },
      ...[-1, 1].map((s) => ({ geo: at(cyl(0.03, 0.022, 0.55, 5), s * 0.52, 0.98, 0, 0, 0, s * -1.25), color: '#6b4730', arm: s })),
      ...[-1, 1].map((s) => ({ geo: at(ball(0.09, 7, 5), s * 0.8, 1.07, 0), color: '#ffffff', arm: s, tint: true })),
    ]),
  // a kransekage: the almond ring tower one eats on New Year's Eve, with a flag on top
  () =>
    model([
      ...[0, 1, 2, 3, 4].map((i) => ({ geo: at(ring(0.38 - i * 0.065, 0.13, 11, 6), 0, 0.13 + i * 0.225, 0, PI / 2), color: i % 2 ? '#dc9d52' : '#cf8f45' })),
      ...[0, 1, 2].map((i) => ({ geo: at(ring(0.4 - i * 0.065, 0.03, 11, 3), 0, 0.235 + i * 0.225, 0, PI / 2), color: '#fffaf0' })),
      { geo: at(ball(0.17, 9, 7), 0, 1.2, 0), color: '#dc9d52' },
      ...eyes(1.0, 0.24, 0.11, 0.095, '#ffffff'),
      ...eyes(1.0, 0.32, 0.105, 0.045),
      { geo: at(new THREE.TorusGeometry(0.09, 0.022, 4, 8, PI), 0, 0.83, 0.33, 0, 0, PI), color: '#6b3a1a' },
      ...scarf(0.62, 0.4),
      { geo: at(cyl(0.014, 0.014, 0.5, 4), 0, 1.55, 0), color: '#fff8ec' },
      { geo: at(new THREE.BoxGeometry(0.36, 0.24, 0.03), 0.19, 1.67, 0), color: '#ffffff', tint: true },
      ...[-1, 1].map((s) => ({ geo: at(pill(0.075, 0.3, 6), s * 0.46, 0.86, 0, 0, 0, s * 0.6), color: '#cf8f45', arm: s })),
      ...[-1, 1].map((s) => ({ geo: at(ball(0.095, 7, 5), s * 0.6, 0.68, 0), color: '#fffaf0', arm: s })),
    ]),
  // a penguin
  () =>
    model([
      { geo: at(ball(0.42, 13, 10), 0, 0.58, 0, 0, 0, 0, [0.95, 1.3, 0.9]), color: '#262d47' },
      { geo: at(ball(0.34, 11, 8), 0, 0.52, 0.14, 0, 0, 0, [0.88, 1.28, 0.85]), color: '#fbfaf5' },
      { geo: at(ball(0.29, 12, 9), 0, 1.24, 0), color: '#262d47' },
      ...[-1, 1].map((s) => ({ geo: at(ball(0.13, 8, 6), s * 0.11, 1.22, 0.19, 0, 0, 0, [1, 1.2, 0.6]), color: '#fbfaf5' })),
      ...eyes(1.29, 0.27, 0.1, 0.036),
      { geo: at(cone(0.09, 0.22, 7), 0, 1.17, 0.35, PI / 2, 0, 0, [1.2, 1, 0.8]), color: '#ffb02e' },
      ...scarf(0.99, 0.27),
      ...[-1, 1].map((s) => ({ geo: at(ball(0.14, 8, 6), s * 0.46, 0.76, 0, 0, 0, s * 0.42, [0.45, 2.2, 0.95]), color: '#262d47', arm: s })),
      ...[-1, 1].map((s) => ({ geo: at(ball(0.13, 7, 5), s * 0.16, 0.05, 0.13, 0, 0, 0, [1, 0.45, 1.4]), color: '#ffb02e' })),
    ]),
  // a small Kurt
  () =>
    model([
      { geo: at(ball(0.36, 12, 9), 0, 0.62, 0, 0, 0, 0, [1, 0.95, 0.85]), color: '#f4f6ff' },
      { geo: at(cone(0.2, 0.3, 10), 0, 0.16, 0, PI, 0, 0), color: '#8b93c9' },
      { geo: at(new THREE.CapsuleGeometry(0.27, 0.22, 3, 11), 0, 1.24, 0, 0, 0, PI / 2, [1, 1, 0.85]), color: '#f4f6ff' },
      { geo: at(new THREE.CapsuleGeometry(0.2, 0.2, 3, 10), 0, 1.24, 0.09, 0, 0, PI / 2, [1, 1, 0.85]), color: '#131a3a' },
      ...[-1, 1].map((s) => ({ geo: at(new THREE.TorusGeometry(0.055, 0.02, 4, 8, PI), s * 0.12, 1.26, 0.265), color: '#57e3ff', glow: 1 })),
      { geo: at(cyl(0.014, 0.014, 0.22, 4), 0, 1.6, 0), color: '#8b93c9' },
      { geo: at(ball(0.055, 7, 5), 0, 1.73, 0), color: '#ff5a6a', glow: 0.8 },
      ...scarf(0.95, 0.2),
      ...[-1, 1].map((s) => ({ geo: at(pill(0.08, 0.26, 6), s * 0.46, 0.72, 0, 0, 0, s * 0.5), color: '#c9d0f2', arm: s })),
    ]),
  // a rocket, and it wears its safety goggles all evening
  () =>
    model([
      { geo: at(cyl(0.26, 0.26, 0.9, 12), 0, 0.8, 0), color: '#3a2f86' },
      ...[0.42, 0.66].map((y) => ({ geo: at(cyl(0.272, 0.272, 0.1, 12), 0, y, 0), color: '#ffcf4a' })),
      { geo: at(cone(0.36, 0.56, 12), 0, 1.52, 0), color: '#ffffff', tint: true },
      { geo: at(ball(0.07, 7, 5), 0, 1.82, 0), color: '#ffcf4a' },
      ...[0, 1, 2, 3].map((i) => ({ geo: at(new THREE.BoxGeometry(0.05, 0.34, 0.24), Math.sin((i + 0.5) * PI / 2) * 0.33, 0.32, Math.cos((i + 0.5) * PI / 2) * 0.33, 0, (i + 0.5) * PI / 2, 0), color: '#e0489a' })),
      { geo: at(cyl(0.035, 0.035, 0.5, 5), 0, 0.12, 0), color: '#d8b27a' },
      { geo: at(cyl(0.272, 0.272, 0.07, 12), 0, 1.06, 0), color: '#1a1d2b' },
      ...[-1, 1].map((s) => ({ geo: at(ring(0.115, 0.034, 10, 4), s * 0.125, 1.06, 0.26, 0, s * 0.3, 0), color: '#ff8a2a' })),
      ...eyes(1.06, 0.215, 0.125, 0.1, '#ffffff'),
      ...eyes(1.06, 0.3, 0.12, 0.045),
      { geo: at(new THREE.TorusGeometry(0.08, 0.022, 4, 8, PI), 0, 0.86, 0.265, 0, 0, PI), color: '#ffffff' },
      ...[-1, 1].map((s) => ({ geo: at(pill(0.075, 0.3, 6), s * 0.4, 0.78, 0, 0, 0, s * 0.55), color: '#3a2f86', arm: s })),
      ...[-1, 1].map((s) => ({ geo: at(ball(0.1, 7, 5), s * 0.53, 0.58, 0), color: '#ffffff', arm: s, tint: true })),
    ]),
  // a hare
  () =>
    model([
      { geo: at(ball(0.36, 12, 9), 0, 0.46, 0, 0, 0, 0, [0.95, 1.25, 0.9]), color: '#d9c3a5' },
      { geo: at(ball(0.27, 11, 8), 0, 0.46, 0.13, 0, 0, 0, [0.9, 1.25, 0.8]), color: '#fff6e6' },
      { geo: at(ball(0.27, 12, 9), 0, 1.12, 0.02), color: '#d9c3a5' },
      ...[-1, 1].map((s) => ({ geo: at(ball(0.09, 8, 7), s * 0.13, 1.56, -0.04, 0, 0, s * -0.14, [0.9, 3, 0.55]), color: '#d9c3a5' })),
      ...[-1, 1].map((s) => ({ geo: at(ball(0.055, 7, 6), s * 0.13, 1.56, 0.0, 0, 0, s * -0.14, [0.9, 3.4, 0.5]), color: '#f3a7a0' })),
      ...eyes(1.17, 0.24, 0.11, 0.04),
      { geo: at(ball(0.05, 6, 5), 0, 1.09, 0.29), color: '#e0707a' },
      { geo: at(new THREE.BoxGeometry(0.1, 0.1, 0.03), 0, 0.98, 0.26), color: '#ffffff' },
      ...scarf(0.88, 0.24),
      ...[-1, 1].map((s) => ({ geo: at(pill(0.085, 0.26, 6), s * 0.38, 0.62, 0.05, 0, 0, s * 0.45), color: '#d9c3a5', arm: s })),
    ]),
];
let cache: THREE.BufferGeometry[] | null = null;

export class Crowd {
  readonly root = new THREE.Group();
  private readonly u = {
    uTime: { value: 0 },
    uBeat: { value: 0 },
    /** How happy each side is (0–1), and how sad. */
    uCheer: { value: new THREE.Vector2() },
    uSad: { value: new THREE.Vector2() },
    /** Where the wave is (x). */
    uWave: { value: -999 },
    uLook: { value: new THREE.Vector2() },
    uLit: { value: 0.22 },
    uTeams: { value: [new THREE.Color(KIDS), new THREE.Color(ADULTS)] },
  };
  private readonly material: THREE.MeshStandardMaterial;
  private readonly want = [0, 0];
  private readonly gloom = [0, 0];
  /** How much fun they have when nothing happens. */
  base = 0.08;
  private wave = -999;
  private waveV = 0;
  readonly count: number;

  constructor(seats: Seat[]) {
    const m = (this.material = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          attribute vec3 aInfo; attribute vec4 aSeat;
          uniform float uTime; uniform float uBeat; uniform vec2 uCheer; uniform vec2 uSad; uniform float uWave; uniform vec2 uLook; uniform vec3 uTeams[2];
          varying float vGlowK;`,
        )
        .replace('#include <color_vertex>', `#include <color_vertex>\nvColor.rgb = mix(vColor.rgb, uTeams[int(aSeat.y + 0.5)] * (0.82 + 0.36 * aSeat.w), aInfo.y); vGlowK = aInfo.z;`)
        .replace(
          '#include <begin_vertex>',
          `#include <begin_vertex>
          {
            float side = aSeat.y;
            float ph = aSeat.x * 6.2832;
            vec4 seat = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
            float wd = (seat.x - uWave) * 0.36; float wv = exp(-wd * wd);
            // (not everybody is equally easy to please)
            float up = clamp(mix(uCheer.x, uCheer.y, side) * (0.55 + 0.75 * aSeat.w) + wv, 0.0, 1.15);
            float sad = mix(uSad.x, uSad.y, side) * (1.0 - min(1.0, up));
            if (abs(aInfo.x) > 0.5) {
              float s = aInfo.x;
              vec3 hub = vec3(s * 0.3, 0.92, 0.0);
              float a = mix(0.12 + 0.1 * sin(uTime * 2.3 + ph), 1.55 + 0.38 * sin(uTime * (9.0 + aSeat.z * 4.0) + ph + s), min(1.0, up)) * s;
              vec3 d = transformed - hub;
              transformed = hub + vec3(d.x * cos(a) - d.y * sin(a), d.x * sin(a) + d.y * cos(a), d.z - sad * 0.15);
            }
            float h = transformed.y;
            transformed.x += h * (0.05 * sin(uTime * 1.6 + ph) + 0.1 * up * sin(uTime * 6.0 + ph));
            transformed.z += h * h * 0.16 * sad;
            transformed.y *= 1.0 - 0.1 * sad + 0.03 * sin(uTime * 3.0 + ph);
            transformed.y += abs(sin(uTime * (5.4 + aSeat.z * 1.6) + ph)) * 0.5 * up + uBeat * 0.07 * (0.4 + aSeat.w) + wv * 0.25;
            // heads follow the ball
            float to = atan(uLook.x - seat.x, uLook.y - seat.z);
            vec3 f = (instanceMatrix * vec4(0.0, 0.0, 1.0, 0.0)).xyz;
            float t = clamp(sin(to - atan(f.x, f.z)), -0.7, 0.7) * smoothstep(0.7, 1.1, h);
            transformed.xz = mat2(cos(t), -sin(t), sin(t), cos(t)) * transformed.xz;
          }`,
        );
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying float vGlowK; uniform float uLit;')
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * (uLit + vGlowK * 1.6);\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => 'finale-crowd';
    cache ??= KINDS.map((k) => k());
    // (deal them out so that nobody sits next to themselves too often)
    const rows: Seat[][] = cache.map(() => []);
    const keep = Math.min(1, quality.tier.density);
    let n = 0;
    seats.forEach((s, i) => {
      if (((i * 0.618034) % 1) > keep) return;
      rows[Math.floor(((i * 0.754877) % 1) * rows.length)].push(s);
      n++;
    });
    this.count = n;
    const mat = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    rows.forEach((list, k) => {
      if (!list.length) return;
      const g = cache![k].clone();
      const seat = new Float32Array(list.length * 4);
      const im = new THREE.InstancedMesh(g, m, list.length);
      list.forEach((s, i) => {
        const r = (a: number) => (Math.sin(s.x * 12.9 + s.z * 78.2 + s.y * 3.7 + a * 37.7) * 43758.5) % 1;
        const f = (a: number) => Math.abs(r(a));
        const size = 0.92 + f(1) * 0.3;
        im.setMatrixAt(i, mat.compose(new THREE.Vector3(s.x + r(2) * 0.12, s.y, s.z), q.setFromAxisAngle(up, s.turn + r(3) * 0.2), new THREE.Vector3(size, size * (0.94 + f(4) * 0.14), size)));
        seat.set([f(5), s.team, f(6), f(7)], i * 4);
      });
      g.setAttribute('aSeat', new THREE.InstancedBufferAttribute(seat, 4));
      im.frustumCulled = false;
      im.userData.noShadow = true;
      im.name = `crowd ${k}`;
      this.root.add(im);
    });
  }

  /** A side is happy (0–1), the other isn't. */
  cheer(team: 0 | 1 | 'all', k: number): void {
    for (const t of [0, 1]) if (team === 'all' || team === t) this.want[t] = Math.max(this.want[t], k);
  }
  sad(team: 0 | 1, k: number): void {
    this.gloom[team] = Math.max(this.gloom[team], k);
  }
  /** The wave runs through the stand, from one side to the other. */
  startWave(from: -1 | 1 = -1): void {
    if (Math.abs(this.wave) < 60) return;
    this.wave = from * 38;
    this.waveV = -from * 17;
  }
  /** What they shine with when it's dark. */
  set lit(k: number) {
    this.u.uLit.value = k;
  }

  update(dt: number, beat: number, lookX: number, lookZ: number): void {
    const u = this.u;
    u.uTime.value += dt;
    u.uBeat.value = beat;
    u.uLook.value.set(lookX, lookZ);
    const go = 1 - Math.exp(-dt * 9);
    this.want.forEach((w, t) => {
      const key = t ? 'y' : 'x';
      u.uCheer.value[key] += (Math.max(this.base, w) - u.uCheer.value[key]) * go;
      u.uSad.value[key] += (this.gloom[t] - u.uSad.value[key]) * go;
      this.want[t] = Math.max(0, w - dt * 0.34);
      this.gloom[t] = Math.max(0, this.gloom[t] - dt * 0.3);
    });
    if (Math.abs(this.wave) < 60) this.wave += this.waveV * dt;
    if (Math.abs(this.wave) > 45) this.wave = -999;
    u.uWave.value = this.wave;
  }

  dispose(): void {
    this.material.dispose();
    this.root.traverse((o) => {
      if (o instanceof THREE.InstancedMesh) {
        o.geometry.dispose();
        o.dispose();
      }
    });
  }
}
