import * as THREE from 'three';
import { ball, cyl, taper, type V3 } from '../../figures/shapes.ts';
import { LINK } from './race-rules.ts';
import type { Cart } from './race-drive.ts';
import { Toy } from './race-toy.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The string of lights. When two partners are close to each other it jumps
//  from the one vehicle to the other, hangs and sways between them, and its
//  bulbs light up one by one – until all of them burn and it slings the rear
//  one forward. Before that one sees it as a ghost: it would like to.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp } = THREE.MathUtils;
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const BULBS = 13;
export const LAMPS = ['#ffc21a', '#ff4fc3', '#2fc8ff', '#ffe9b0', '#a06bff'] as const;

/** The same curve for cable, bulbs, halos and the light on the road. */
const HANG = /* glsl */ `
  uniform vec3 uA, uB; uniform float uTime, uSag, uOn, uDrop, uGhost, uK, uFlash;
  vec3 hang(float u) {
    float e = min(u, uOn);
    vec3 p = mix(uA, uB, e);
    float b = 4.0 * e * (1.0 - e);
    vec3 side = normalize(cross(uB - uA, vec3(0.0, 1.0, 0.0)) + vec3(1e-4, 0.0, 0.0));
    p.y -= uSag * b + uDrop * (0.5 + 0.9 * b);
    p += side * sin(e * 9.0 + uTime * 6.0) * 0.1 * b;
    p.y += sin(e * 7.0 - uTime * 8.0) * 0.06 * b + (1.0 - uOn) * sin(e * 3.1416) * 1.6;
    return p;
  }
  // 0–1: does this bulb burn?
  float lit(float u) { return smoothstep(-0.02, 0.05, uK * 1.06 - u); }
`;

export class Fairy {
  readonly root = new THREE.Group();
  private readonly u: Record<string, THREE.IUniform>;
  private readonly cable: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly shine: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private on = false;
  private grown = 0;
  private falling = 0;
  /** How many bulbs burned a moment ago (each new one clicks). */
  private lamps = 0;
  onLamp: ((n: number) => void) | null = null;

  constructor() {
    this.u = {
      uA: { value: new THREE.Vector3() },
      uB: { value: new THREE.Vector3(0, 0, 1) },
      uTime: { value: 0 },
      uSag: { value: 0.4 },
      uOn: { value: 0 },
      uDrop: { value: 0 },
      uGhost: { value: 0 },
      uK: { value: 0 },
      uFlash: { value: 0 },
    };
    const uAt: number[] = [];
    const off: number[] = [];
    const nor: number[] = [];
    const col: number[] = [];
    const what: number[] = [];
    const idx: number[] = [];
    const N = 38;
    const M = 6;
    for (let i = 0; i <= N; i++)
      for (let j = 0; j < M; j++) {
        const a = (j / M) * Math.PI * 2;
        uAt.push(i / N);
        off.push(Math.cos(a) * 0.045, Math.sin(a) * 0.045, 0);
        nor.push(Math.cos(a), Math.sin(a), 0);
        col.push(0.02, 0.09, 0.05);
        what.push(0);
        if (i < N) {
          const [p, q] = [i * M + j, i * M + ((j + 1) % M)];
          idx.push(p, q, p + M, q, q + M, p + M);
        }
      }
    const c = new THREE.Color();
    const add = (g: THREE.BufferGeometry, u: number, y: number, color: THREE.ColorRepresentation, w: number) => {
      const from = uAt.length;
      const [p, n] = [g.attributes.position, g.attributes.normal];
      c.set(color);
      for (let i = 0; i < p.count; i++) {
        uAt.push(u);
        off.push(p.getX(i), p.getY(i) + y, p.getZ(i));
        nor.push(n.getX(i), n.getY(i), n.getZ(i));
        col.push(c.r, c.g, c.b);
        what.push(w);
      }
      for (let i = 0; i < g.index!.count; i++) idx.push(from + g.index!.getX(i));
    };
    const bulb = ball(0.17, 10, 8).scale(1, 1.3, 1);
    const cap = cyl(0.08, 0.07, 0.13, 8, false);
    const halo: { u: number[]; at: number[]; col: number[]; flat: number[]; idx: number[] } = { u: [], at: [], col: [], flat: [], idx: [] };
    for (let i = 0; i < BULBS; i++) {
      const u = (i + 0.5) / BULBS;
      add(cap, u, -0.05, '#1f6b3c', 0);
      add(bulb, u, -0.3, LAMPS[i % LAMPS.length], 1);
      c.set(LAMPS[i % LAMPS.length]);
      for (const flat of [0, 1]) {
        const from = halo.u.length;
        for (const [x, y] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) {
          halo.u.push(u);
          halo.at.push(x, y);
          halo.col.push(c.r, c.g, c.b);
          halo.flat.push(flat);
        }
        halo.idx.push(from, from + 1, from + 2, from + 2, from + 1, from + 3);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(off, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    g.setAttribute('u', new THREE.Float32BufferAttribute(uAt, 1));
    g.setAttribute('what', new THREE.Float32BufferAttribute(what, 1));
    g.setIndex(idx);
    this.cable = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        uniforms: this.u,
        vertexShader: /* glsl */ `
          attribute vec3 color; attribute float u, what; varying vec3 vC, vN; varying float vLit, vWhat, vRun; varying vec3 vV; ${HANG}
          void main() {
            vec3 p = hang(u); vec3 d = normalize(hang(min(1.0, u + 0.02)) - hang(max(0.0, u - 0.02)) + vec3(0.0, 0.0, 1e-5));
            vec3 s = normalize(cross(d, vec3(0.0, 1.0, 0.0))); vec3 n = cross(s, d);
            float grow = uGhost > 0.5 ? (what > 0.5 ? 0.3 + 0.45 * exp(-abs(uK - u) * 9.0) : 0.0) : 1.0;
            float k = u <= uOn + 0.01 ? 1.0 : 0.0;
            // bulbs swing a little, and jump when they catch fire
            float pop = what > 0.5 ? 1.0 + 0.55 * exp(-abs(uK * 1.06 - u) * 26.0) * (1.0 - uGhost) + uFlash * 0.5 : 1.0;
            vec3 o = position * grow * k * pop * clamp(1.0 - uDrop * 0.6, 0.0, 1.0);
            p += s * o.x + n * o.y + d * o.z;
            vN = normalize(mat3(viewMatrix) * (s * normal.x + n * normal.y + d * normal.z));
            vC = color; vLit = lit(u); vWhat = what; vRun = exp(-abs(uK - u) * 9.0);
            vec4 mv = viewMatrix * vec4(p, 1.0); vV = -mv.xyz; gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform float uGhost, uFlash, uTime; varying vec3 vC, vN, vV; varying float vLit, vWhat, vRun;
          void main() {
            vec3 n = normalize(vN); float up = 0.55 + 0.45 * n.y; float f = pow(1.0 - clamp(dot(n, normalize(vV)), 0.0, 1.0), 2.5);
            float spec = pow(max(0.0, dot(n, normalize(vec3(0.3, 0.8, 0.5)))), 40.0);
            vec3 cold = vC * (0.3 + 0.35 * up) + spec * 0.8 + f * 0.25;
            vec3 hot = vC * (1.15 + 0.35 * up) + vec3(0.9) * spec + mix(vC, vec3(1.0), 0.55) * pow(1.0 - f, 5.0) * 0.34 + uFlash * (vC * 0.8 + 0.25);
            vec3 c = vWhat > 0.5 ? mix(cold, hot, vLit) : vC * (0.7 + up) + spec * 0.3;
            // (it would like to: small lights that run over to the partner)
            if (uGhost > 0.5) c = vC * (0.45 + 1.5 * vRun);
            gl_FragColor = vec4(c, 1.0);
          }`,
      }),
    );
    const hg = new THREE.BufferGeometry();
    hg.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(halo.u.length * 3), 3));
    hg.setAttribute('u', new THREE.Float32BufferAttribute(halo.u, 1));
    hg.setAttribute('at', new THREE.Float32BufferAttribute(halo.at, 2));
    hg.setAttribute('color', new THREE.Float32BufferAttribute(halo.col, 3));
    hg.setAttribute('flatly', new THREE.Float32BufferAttribute(halo.flat, 1));
    hg.setIndex(halo.idx);
    this.shine = new THREE.Mesh(
      hg,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        polygonOffset: true,
        polygonOffsetFactor: -4,
        polygonOffsetUnits: -4,
        uniforms: this.u,
        vertexShader: /* glsl */ `
          attribute vec3 color; attribute float u, flatly; attribute vec2 at; varying vec3 vC; varying vec2 vP; varying float vK; ${HANG}
          void main() {
            vec3 p = hang(u); vP = at; vC = color; vK = lit(u) * (1.0 - uGhost) * clamp(1.0 - uDrop, 0.0, 1.0) * (0.85 + 0.15 * sin(uTime * 13.0 + u * 40.0)) + uFlash * 0.7;
            if (u > uOn) vK = 0.0;
            vec4 mv;
            if (flatly > 0.5) {
              // the light it throws on the road
              vec3 q = mix(uA, uB, u); q.y -= 1.18; vec3 d = normalize(uB - uA + vec3(0.0, 0.0, 1e-4)); vec3 s = normalize(cross(d, vec3(0.0, 1.0, 0.0)));
              mv = viewMatrix * vec4(q + d * at.y * 1.25 + s * at.x * 1.9, 1.0); vK *= 0.4;
            } else { p.y -= 0.3; mv = viewMatrix * vec4(p, 1.0); mv.xy += at * (0.8 + uFlash * 0.7); mv.z += 0.3; }
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          varying vec3 vC; varying vec2 vP; varying float vK;
          void main() { float r = length(vP); float a = pow(max(0.0, 1.0 - r), 2.4); gl_FragColor = vec4(vC * 1.1, a * vK * 0.5); }`,
      }),
    );
    for (const m of [this.cable, this.shine]) {
      m.frustumCulled = false;
      m.userData.noShadow = true;
      this.root.add(m);
    }
    this.shine.renderOrder = 4;
    this.root.visible = false;
  }

  /** All the bulbs flash, and it lets go. */
  sling(): void {
    this.u.uFlash.value = 1;
    this.falling = 1e-3;
    this.on = false;
  }
  /** It breaks. */
  snap(): void {
    if (this.on) this.falling = 1e-3;
    this.on = false;
  }

  update(dt: number, link: { on: boolean; k: number; rest: number }, back: Cart, front: Cart, may: boolean): void {
    const { u } = this;
    u.uTime.value += dt;
    u.uFlash.value *= Math.exp(-dt * 5);
    if (link.on && !this.on) {
      this.on = true;
      this.grown = 0;
      this.falling = 0;
      this.lamps = 0;
    }
    const d = front.root.position.distanceTo(back.root.position);
    const ghost = !this.on && this.falling <= 0 && may && link.rest <= 0 && d < LINK.near + 13;
    if (this.falling > 0) {
      this.falling += dt * 2.6;
      if (this.falling > 1.5) this.falling = 0;
    }
    this.root.visible = this.on || this.falling > 0 || ghost;
    if (!this.root.visible) return;
    this.grown = Math.min(1, this.grown + dt * 4.5);
    u.uOn.value = ghost ? 1 : this.grown;
    u.uDrop.value = this.falling;
    u.uGhost.value = ghost ? 1 : 0;
    u.uK.value = this.on ? link.k : ghost ? (u.uTime.value * 0.9) % 1.4 : this.falling > 0 ? u.uK.value : 0;
    if (this.falling <= 0 || this.falling < 0.2) {
      back.hook(false, u.uA.value);
      front.hook(true, u.uB.value);
    }
    // the tighter it's pulled, the straighter it hangs
    u.uSag.value += (lerp(0.85, 0.12, clamp((d - 4) / 9, 0, 1)) - (u.uSag.value as number)) * damp(8, dt);
    if (!this.on) return;
    const n = Math.floor(clamp(link.k * 1.06, 0, 1) * BULBS);
    if (n > this.lamps) this.onLamp?.(n / BULBS);
    this.lamps = n;
  }

  dispose(): void {
    for (const m of [this.cable, this.shine]) {
      m.geometry.dispose();
      m.material.dispose();
    }
  }
}

/** The string wound round somebody who drove into it. */
export function tangleGeometry(): THREE.BufferGeometry {
  const t = new Toy();
  const line: V3[] = [];
  const at = (k: number): V3 => {
    const a = k * Math.PI * 2 * 3.3;
    return [Math.cos(a) * (1.32 + 0.12 * Math.sin(k * 23)), 0.75 + k * 1.75 + 0.14 * Math.sin(a * 2.3), Math.sin(a) * (1.6 - k * 0.45)];
  };
  for (let i = 0; i <= 60; i++) line.push(at(i / 60));
  t.add('rubber', taper(line, [0.045, 0.045], 5, 120), '#145232');
  for (let i = 0; i < 26; i++) {
    const p = at((i + 0.5) / 26);
    t.add('lamp', ball(0.14, 8, 6), new THREE.Color(LAMPS[i % 5]).multiplyScalar(0.72), [p[0], p[1] - 0.17, p[2]], [0, 0, 0], [1, 1.3, 1]);
  }
  // the plug
  const [x, y, z] = at(0);
  t.add('rubber', cyl(0.12, 0.09, 0.3, 9), '#145232', [x + 0.2, y - 0.1, z], [0, 0, -1.2]);
  return t.done();
}
