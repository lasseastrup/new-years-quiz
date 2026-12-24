import * as THREE from 'three';
import { clamp } from '../../engine/util.ts';
import { LIGHT } from '../../games/final/bulbs.ts';
import { ufo, UFO_AT } from '../../spectacle/landmarks.ts';
import type { SpecCtx } from '../../spectacle/types.ts';
import { ICE } from './chairs.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  TWO THINGS IN THE GREAT SHOW THAT ARE NO FIREWORKS: eight jets of water
//  through the ice (Birthe is lying underneath, blowing), and Zorp, who promised
//  to fly past.
// ─────────────────────────────────────────────────────────────────────────────

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

const JETS = 8;
/** Drops in each. */
const DROPS = 230;

const VERT = /* glsl */ `
  attribute vec3 aSeed; attribute float aJet;
  uniform float uTime; uniform float uScale; uniform float uH[${JETS}]; uniform vec3 uC[${JETS}]; uniform vec3 uAt[${JETS}]; uniform vec2 uLean[${JETS}];
  varying vec3 vC; varying float vA;
  void main() {
    int j = int(aJet + 0.5);
    float h = uH[j]; vec3 c = uC[j]; vec3 at = uAt[j]; vec2 lean = uLean[j];
    // up and down again: the time it takes follows from how high it has to go
    float v0 = sqrt(2.0 * 14.0 * max(h, 0.02));
    float life = 2.0 * v0 / 14.0;
    float t = fract(aSeed.x + uTime / max(life, 0.3)) * life;
    vec3 p = at;
    float wide = 0.035 + 0.05 * t;
    p.x += (aSeed.y - 0.5) * wide * v0 * 0.9 * t + lean.x * t;
    p.z += (aSeed.z - 0.5) * wide * v0 * 0.9 * t + lean.y * t;
    p.y += v0 * t - 7.0 * t * t;
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    gl_Position = projectionMatrix * mv;
    float down = t / life;
    float size = mix(0.34, 0.85, down) * (0.6 + 0.8 * aSeed.y);
    gl_PointSize = clamp(size * uScale / max(-mv.z, 0.1), 1.0, 90.0);
    vA = step(0.03, h) * mix(0.62, 0.16, down) * smoothstep(0.0, 0.06, down);
    vC = mix(vec3(0.85, 0.93, 1.0), c, 0.35 + 0.65 * down);
  }`;
const FRAG = /* glsl */ `
  varying vec3 vC; varying float vA;
  void main() {
    float r = length(gl_PointCoord - 0.5) * 2.0;
    if (r > 1.0) discard;
    float k = (1.0 - r) * (1.0 - r);
    gl_FragColor = vec4(vC * 1.25, vA * k);
  }`;

export class Fountain {
  readonly root = new THREE.Group();
  /** What it does: how high (units) each jet should be right now. */
  dance: ((i: number, t: number) => number) | null = null;
  /** Which colour each of them has. */
  paint: (i: number, t: number, out: THREE.Color) => void = (_i, _t, out) => out.set('#7fd0ff');
  private readonly h: number[] = Array(JETS).fill(0);
  private readonly c = [...Array(JETS)].map(() => new THREE.Color('#7fd0ff'));
  private readonly at: THREE.Vector3[];
  private readonly holes: THREE.InstancedMesh;
  private readonly mat: THREE.ShaderMaterial;
  private t = 0;

  constructor() {
    // an arc behind everybody's backs, open towards us
    this.at = [...Array(JETS)].map((_, i) => {
      const u = (i / (JETS - 1)) * 2 - 1;
      return new THREE.Vector3(u * 21, ICE, -30 + u * u * 5);
    });
    const n = JETS * DROPS;
    const seed = new Float32Array(n * 3).map(() => Math.random());
    const jet = new Float32Array(n).map((_, i) => i % JETS);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(n * 3), 3));
    g.setAttribute('aSeed', new THREE.BufferAttribute(seed, 3));
    g.setAttribute('aJet', new THREE.BufferAttribute(jet, 1));
    this.mat = new THREE.ShaderMaterial({
      name: 'Fountain', vertexShader: VERT, fragmentShader: FRAG, transparent: true, depthWrite: false, ...LIGHT,
      uniforms: {
        uTime: { value: 0 }, uScale: { value: 900 }, uH: { value: this.h }, uC: { value: this.c }, uAt: { value: this.at },
        uLean: { value: this.at.map((p) => new THREE.Vector2(-p.x * 0.02, 0.15)) },
      },
    });
    const drops = new THREE.Points(g, this.mat);
    drops.frustumCulled = false;
    drops.renderOrder = 4;
    this.holes = new THREE.InstancedMesh(new THREE.CircleGeometry(1, 26).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#060a1c', transparent: true, opacity: 0.85, depthWrite: false }), JETS);
    this.holes.frustumCulled = false;
    this.root.add(drops, this.holes);
    this.root.visible = false;
    this.root.name = 'fountain';
    this.lids();
  }

  private lids(): void {
    const m = new THREE.Matrix4();
    this.at.forEach((p, i) => this.holes.setMatrixAt(i, m.makeScale(1, 1, 1).scale(new THREE.Vector3().setScalar(0.001 + Math.min(1, this.h[i] / 3) * 0.95)).setPosition(p.x, ICE + 0.02, p.z)));
    this.holes.instanceMatrix.needsUpdate = true;
  }

  /** Where nº i comes out. */
  spot(i: number): THREE.Vector3 {
    return this.at[i];
  }

  setScale(pixels: number, fov: number): void {
    this.mat.uniforms.uScale.value = pixels / (2 * Math.tan((fov * Math.PI) / 360));
  }

  update(dt: number): void {
    this.t += dt;
    let any = false;
    for (let i = 0; i < JETS; i++) {
      const want = this.dance?.(i, this.t) ?? 0;
      this.h[i] += (want - this.h[i]) * damp(want > this.h[i] ? 7 : 3.2, dt);
      if (this.h[i] > 0.05) any = true;
      this.paint(i, this.t, this.c[i]);
    }
    this.root.visible = any;
    if (!any) return;
    this.mat.uniforms.uTime.value = this.t;
    this.lids();
  }
}

// ───────────────────────────── the tourist ─────────────────────────────

export class Tourist {
  readonly root = new THREE.Group();
  /** Where he is, and where he was a moment ago. */
  readonly pos = new THREE.Vector3();
  private readonly tilt = new THREE.Group();
  private readonly ship = ufo();
  private readonly ctx: SpecCtx;
  private path: THREE.CatmullRomCurve3 | null = null;
  private t = 0;
  private secs = 1;
  private time = 0;
  private readonly was = new THREE.Vector3();
  /** Something for his trail (called while he flies). */
  onFly: ((at: THREE.Vector3, dt: number) => void) | null = null;

  constructor(shiny: THREE.Texture) {
    this.ctx = { env: () => shiny, time: 0, beat: 0 } as unknown as SpecCtx;
    const g = this.ship.build(this.ctx)!;
    // (the saucer believes it's hanging over the board: here it's put in the middle of this group)
    const back = new THREE.Group();
    back.add(g);
    back.position.copy(UFO_AT).negate();
    this.tilt.add(back);
    this.root.add(this.tilt);
    this.root.scale.setScalar(3.6);
    this.root.visible = false;
    this.root.name = 'tourist';
    this.ship.update(0, 1, this.ctx);
  }

  get flying(): boolean {
    return this.path !== null;
  }

  /** Past us, through these points, in so many seconds. */
  fly(points: THREE.Vector3[], secs: number): void {
    this.path = new THREE.CatmullRomCurve3(points);
    this.t = 0;
    this.secs = secs;
    this.root.visible = true;
    this.pos.copy(points[0]);
  }

  update(dt: number): void {
    const { path } = this;
    if (!path) return;
    this.time += dt;
    this.t += dt;
    const k = clamp(this.t / this.secs);
    this.was.copy(this.pos);
    path.getPoint(k, this.pos);
    this.root.position.copy(this.pos);
    this.ctx.time = this.time;
    this.ship.update(dt, 1, this.ctx);
    if (dt > 0) {
      const vx = (this.pos.x - this.was.x) / dt;
      this.tilt.rotation.z += (clamp(-vx * 0.006, -0.55, 0.55) - this.tilt.rotation.z) * damp(5, dt);
      this.tilt.rotation.x = 0.16 + Math.sin(this.time * 2.1) * 0.05;
      this.onFly?.(this.pos, dt);
    }
    if (k < 1) return;
    this.path = null;
    this.root.visible = false;
  }
}
