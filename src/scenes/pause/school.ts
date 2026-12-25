import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { quality } from '../../engine/gfx/quality.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { body, fin, paint, Shape, type Slice } from './fishes.ts';
import { sand, SIDE, type Tank } from './tank.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE HERRINGS. A few hundred of them, and they do everything together: drift
//  past behind the letters, turn as one, and scatter when somebody comes too
//  close. Now and then they have something to say, and then they line up and
//  spell it. (Herrings are the only fish that can.)
//
//  One thing to draw, a little arithmetic for each of them, and nothing new is
//  made while they swim.
// ─────────────────────────────────────────────────────────────────────────────

/** Half a herring, from the nose to the tail. */
const HALF = 0.25;
const SLICES: Slice[] = [[0.27, 0.012, -0.012, 0.01], [0.21, 0.045, -0.04, 0.028], [0.1, 0.072, -0.068, 0.04], [-0.04, 0.066, -0.062, 0.034], [-0.16, 0.032, -0.03, 0.016], [-0.21, 0.016, -0.015, 0.008]];

/** Something they'd rather not be near. */
export interface Scare {
  x: number;
  y: number;
  z: number;
  /** How far away they want to be. */
  r: number;
}

export class School {
  readonly mesh: THREE.InstancedMesh;
  readonly n: number;
  /** What they are spelling, or ''. */
  word = '';
  private left = 0;
  private readonly p: Float32Array;
  private readonly v: Float32Array;
  /** Where in the shoal each of them belongs: a place, and how far behind the first ones it is. */
  private readonly home: Float32Array;
  private readonly goal: Float32Array;
  /** Which way it points (a unit vector), so that it turns instead of jumping round. */
  private readonly nose: Float32Array;
  private t = Math.random() * 60;
  private readonly clock = { value: 0 };
  /** How much they turn their bright side to us (0–1): they do when they have something to say. */
  private readonly say = { value: 0 };
  /** One can't spell with everybody shouting: nobody is scared as easily then. */
  readonly scares: Scare[] = [];

  constructor(tank: Tank) {
    const n = (this.n = Math.round(300 * THREE.MathUtils.clamp(quality.tier.density, 0.5, 1)));
    const [blue, silver, white, dark] = ['#27557f', '#b9d3e6', '#ffffff', '#101820'].map((c) => new THREE.Color(c));
    const trunk = paint(body(new Shape(SLICES), 10, 7), (x, y, z, out) => {
      if (Math.hypot(x - 0.2, y - 0.012) < 0.017 && Math.abs(z) > 0.018) return void out.copy(dark);
      out.copy(silver).lerp(blue, THREE.MathUtils.smoothstep(y, 0.004, 0.04)).lerp(white, THREE.MathUtils.smoothstep(-y, 0.01, 0.05) * 0.7);
    });
    const f = { color: '#4f7a9c', edge: '#8fb4cc', rays: 4 };
    const geo = mergeGeometries([
      trunk,
      fin({ ...f, from: [-0.2, 0.014], to: [-0.2, -0.014], tall: (u) => 0.1 + 0.05 * Math.abs(u * 2 - 1), lean: [[-0.8, 0.8], [-0.8, -0.8]] }),
      fin({ ...f, from: [0.05, 0.068], to: [-0.05, 0.064], tall: () => 0.05, lean: [[-0.3, 1], [-0.8, 0.6]] }),
    ]);
    geo.deleteAttribute('loose');
    const m = tank.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.3, metalness: 0.42 }), { rimK: 0.4, wrap: 0.1 });
    const before = m.onBeforeCompile;
    const own = m.customProgramCacheKey();
    m.onBeforeCompile = (s, r) => {
      before.call(m, s, r);
      s.uniforms.uT = this.clock;
      s.uniforms.uSay = this.say;
      s.uniforms.uNight = tank.night;
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nuniform float uT;').replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        { float tail = clamp(0.2 - position.x, 0.0, 0.6); transformed.z += sin(uT * 11.0 + float(gl_InstanceID) * 2.4 + position.x * 9.0) * tail * tail * 0.34; }`,
      );
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uSay; uniform float uNight;').replace(
        '#include <emissivemap_fragment>',
        `#include <emissivemap_fragment>
        diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.94, 0.98, 1.0), uSay * 0.5);
        metalnessFactor *= 1.0 - uSay;
        totalEmissiveRadiance += diffuseColor.rgb * vec3(0.7, 0.88, 1.0) * uSay * (0.14 + 0.2 * uNight);`,
      );
    };
    m.customProgramCacheKey = () => `herring|${own}`;
    this.mesh = new THREE.InstancedMesh(geo, m, n);
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    // (no shadows: three hundred fish drawn once more, for something nobody would miss)
    this.mesh.frustumCulled = false;
    this.p = new Float32Array(n * 3);
    this.v = new Float32Array(n * 3);
    this.home = new Float32Array(n * 4);
    this.goal = new Float32Array(n * 3);
    this.nose = new Float32Array(n * 3);
    const { rng } = tank;
    for (let i = 0; i < n; i++) {
      // a long drop of fish: thick in front, thin behind
      const k = i / n;
      const a = rng.range(0, 6.283);
      const r = Math.sqrt(rng.next()) * (0.4 + 1.1 * Math.sin(Math.min(1, k * 1.5 + 0.12) * Math.PI) ** 0.8);
      this.home.set([Math.cos(a) * r * 0.8, Math.sin(a) * r * 0.72, rng.range(-0.5, 0.5), k * 5.2], i * 4);
      this.p.set([-14 - k * 9, 5 + Math.sin(a) * r, -5], i * 3);
      this.nose.set([1, 0, 0], i * 3);
    }
    tank.root.add(this.mesh);
  }

  /** The way they always swim: a long loop, round the letters and over the cake. */
  private way(t: number, out: THREE.Vector3): THREE.Vector3 {
    const a = t * 0.115;
    return out.set(Math.sin(a) * 9.6 + Math.sin(a * 2.3 + 1) * 1.6, 5.1 + 2.5 * Math.sin(a * 1.37 + 0.6) + 0.7 * Math.sin(a * 3.1), -5.4 + 2.4 * Math.cos(a) + 0.8 * Math.sin(a * 1.9));
  }

  /** Spell something, for `secs` seconds, in one half of the tank (−1 or 1), `tall` high and with its middle at y. */
  write(word: string, half: number, y: number, tall: number, secs: number): void {
    const c = document.createElement('canvas');
    const [w, h] = [640, 200];
    c.width = w;
    c.height = h;
    const g = c.getContext('2d', { willReadFrequently: true })!;
    g.font = `700 170px ${FONT_FUN}`;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.letterSpacing = '9px';
    g.fillText(word, w / 2 + 4, h / 2 + 8, w - 10);
    const px = g.getImageData(0, 0, w, h).data;
    c.width = 0;
    const on = (i: number, j: number) => px[(j * w + i) * 4 + 3] > 140;
    let [x0, x1, y0, y1] = [w, 0, h, 0];
    for (let j = 0; j < h; j++) {
      for (let i = 0; i < w; i++) {
        if (!on(i, j)) continue;
        x0 = Math.min(x0, i);
        x1 = Math.max(x1, i);
        y0 = Math.min(y0, j);
        y1 = j;
      }
    }
    if (x1 < x0) return;
    // (a single sign may be as large as there's room for; letters are all measured by the same capital)
    const k = tall / (word.length === 1 ? y1 - y0 : 128);
    const mid = word.length === 1 ? (y0 + y1) / 2 : h / 2;
    const x = half * Math.min(4.6, 8.2 - ((x1 - x0) / 2) * k);

    // A fish is long, and lies across the strokes: so its middle keeps to the middle of them,
    // or the holes in the letters would be full of fish.
    const e = HALF / k;
    const ink: number[] = [];
    for (let j = y0; j <= y1; j += 3) {
      for (let i = x0; i <= x1; i++) {
        if (!on(i, j)) continue;
        const from = i;
        while (i <= x1 && on(i, j)) i++;
        if (i - from <= e * 2) ink.push((from + i) / 2, j);
        else for (let q = from + e; q <= i - e; q += 3) ink.push(q, j);
      }
    }
    // spread out evenly: the next one always goes where there's most room (and it needs more of it lengthwise)
    const n = ink.length / 2;
    const near = new Float32Array(n).fill(1e9);
    const spots: [number, number][] = [];
    for (let q = Math.floor(Math.random() * n); spots.length < this.n; ) {
      const [px0, py0] = [ink[q * 2], ink[q * 2 + 1]];
      spots.push([px0, py0]);
      let best = -1;
      for (let i = 0; i < n; i++) {
        const d = ((ink[i * 2] - px0) * 0.42) ** 2 + (ink[i * 2 + 1] - py0) ** 2;
        if (d < near[i]) near[i] = d;
        if (near[i] > best) {
          best = near[i];
          q = i;
        }
      }
    }
    // whoever is farthest to the left gets the leftmost place, so that few have to cross
    spots.sort((a, b) => a[0] - b[0]);
    const who = Array.from({ length: this.n }, (_, i) => i).sort((a, b) => this.p[a * 3] - this.p[b * 3]);
    who.forEach((i, j) => this.goal.set([x + (spots[j][0] - (x0 + x1) / 2) * k, y - (spots[j][1] - mid) * k, -1.1 + Math.random() * 0.2], i * 3));
    this.word = word;
    this.left = secs;
  }
  free(): void {
    this.word = '';
  }

  update(dt: number): void {
    const { p, v, home, goal, nose, scares } = this;
    this.t += dt;
    this.clock.value = this.t % 1000;
    if (this.word) {
      this.left -= dt;
      if (this.left <= 0) this.free();
    }
    const word = !!this.word;
    this.say.value += ((word ? 1 : 0) - this.say.value) * (1 - Math.exp(-dt * 1.1));
    const m = this.mesh.instanceMatrix.array as Float32Array;
    const [k, slow] = word ? [5.2, Math.exp(-dt * 3.6)] : [2.1, Math.exp(-dt * 1.9)];
    const turn = 1 - Math.exp(-dt * (word ? 3 : 5));
    for (let i = 0; i < this.n; i++) {
      const [a, b] = [i * 3, i * 4];
      let gx: number;
      let gy: number;
      let gz: number;
      if (word) {
        gx = goal[a] + 0.05 * Math.sin(this.t * 1.3 + i);
        gy = goal[a + 1] + 0.05 * Math.sin(this.t * 1.7 + i * 2.1);
        gz = goal[a + 2];
      } else {
        this.way(this.t - home[b + 3], w0);
        gx = w0.x + home[b] + 0.3 * Math.sin(this.t * 0.7 + i);
        gy = Math.max(sand(w0.x, w0.z) + 0.7, w0.y + home[b + 1] + 0.25 * Math.sin(this.t * 0.9 + i * 1.7));
        gz = Math.min(-1.4, w0.z + home[b + 2]);
      }
      let [ax, ay, az] = [(gx - p[a]) * k, (gy - p[a + 1]) * k, (gz - p[a + 2]) * k];
      // (nobody swims faster than a herring)
      const far = Math.hypot(ax, ay, az);
      const most = word ? 26 : 9;
      if (far > most) {
        ax *= most / far;
        ay *= most / far;
        az *= most / far;
      }
      for (const s of scares) {
        const [dx, dy] = [p[a] - s.x, p[a + 1] - s.y];
        const d = Math.hypot(dx, dy, (p[a + 2] - s.z) * 0.45);
        if (d > s.r || d < 0.001) continue;
        const f = ((1 - d / s.r) * 46) / d;
        ax += dx * f;
        ay += dy * f;
        az -= 6 * (1 - d / s.r);
      }
      v[a] = (v[a] + ax * dt) * slow;
      v[a + 1] = (v[a + 1] + ay * dt) * slow;
      v[a + 2] = (v[a + 2] + az * dt) * slow;
      p[a] += v[a] * dt;
      p[a + 1] = Math.max(sand(p[a], p[a + 2]) + 0.2, p[a + 1] + v[a + 1] * dt);
      p[a + 2] += v[a + 2] * dt;

      // it looks where it's going; in a word they all look to the right
      const [vx, vy, vz] = word && far < 3 ? [1, 0, 0] : [v[a], v[a + 1] * 0.7, v[a + 2]];
      const l = Math.hypot(vx, vy, vz);
      if (l > 0.12) {
        nose[a] += (vx / l - nose[a]) * turn;
        nose[a + 1] += (vy / l - nose[a + 1]) * turn;
        nose[a + 2] += (vz / l - nose[a + 2]) * turn;
      }
      let [fx, fy, fz] = [nose[a], nose[a + 1], nose[a + 2]];
      const q = Math.hypot(fx, fy, fz) || 1;
      fx /= q;
      fy /= q;
      fz /= q;
      // up, as far as it can be: side = nose × up
      let [sx, sz] = [-fz, fx];
      const e = Math.hypot(sx, sz) || 1;
      sx /= e;
      sz /= e;
      const [ux, uy, uz] = [-sz * fy, sz * fx - sx * fz, sx * fy];
      const size = 1 + 0.22 * Math.sin(i * 7.7);
      const o = i * 16;
      m[o] = fx * size;
      m[o + 1] = fy * size;
      m[o + 2] = fz * size;
      m[o + 4] = ux * size;
      m[o + 5] = uy * size;
      m[o + 6] = uz * size;
      m[o + 8] = sx * size;
      m[o + 9] = 0;
      m[o + 10] = sz * size;
      m[o + 12] = p[a];
      m[o + 13] = p[a + 1];
      m[o + 14] = p[a + 2];
      m[o + 15] = 1;
    }
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  /** Where the first of them is (for whoever wants to look at them). */
  get front(): THREE.Vector3 {
    return this.way(this.t, w0).setX(THREE.MathUtils.clamp(w0.x, -SIDE, SIDE));
  }
}
const w0 = new THREE.Vector3();
