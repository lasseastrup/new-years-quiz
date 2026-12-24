import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { cyl, ring } from '../../figures/shapes.ts';
import { Build, boulder, fade, type Mats } from '../worlds/kit.ts';
import { Rng } from '../kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Things that come across a court: a wave from the sea, a rolling pin, and a
//  huge ball that belongs to whoever pushed it last.
// ─────────────────────────────────────────────────────────────────────────────

/** A wave that runs up over the court from the back, and out again. */
export class Wave {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshPhysicalMaterial>;
  /** Seconds since it began (−1 = calm sea). */
  t = -1;
  readonly seconds = 5.4;
  private u = { uFront: { value: 0 }, uBack: { value: 0 }, uPow: { value: 0 }, uWT: { value: 0 }, uThin: { value: 0 } };

  constructor(
    private hz: number,
    width: number,
    floor: number,
    /** How far it comes (z). */
    private reach = 1.6,
  ) {
    const g = new THREE.PlaneGeometry(1, 1, 130, 60);
    const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.09, transparent: true, clearcoat: 0.6, clearcoatRoughness: 0.1 });
    this.u.uBack.value = -this.hz - 9;
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u);
      s.vertexShader = s.vertexShader
        .replace(
          '#include <common>',
          `#include <common>
          uniform float uFront; uniform float uBack; uniform float uPow; uniform float uWT; uniform float uThin;
          varying vec2 vWv; varying float vCrest; varying vec2 vAt;
          float edge(float x) { return uFront + sin(x * 0.42 + 1.3) * 0.75 + sin(x * 1.07 + uWT * 0.8) * 0.32 + sin(x * 2.3 - uWT * 0.5) * 0.12; }
          vec3 wv(vec2 q) {
            float x = (q.x - 0.5) * ${width.toFixed(1)};
            float v = q.y;
            float z = mix(edge(x), uBack, pow(v, 1.7));
            float d = edge(x) - z;                       // how far behind the front line
            float c = (d - 0.75 - uPow * 0.35) / (0.55 + uPow * 0.35);
            float crest = exp(-c * c);
            float body = smoothstep(0.0, 0.5, d) * (0.1 + 0.5 * uPow * smoothstep(0.0, 6.0, d));
            float y = crest * uPow * (1.15 + 0.25 * sin(x * 0.9 + uWT * 2.0)) + body + 0.05 * uThin * sin(x * 1.7 + z * 2.1 + uWT * 3.0) * smoothstep(0.4, 1.4, d);
            // the crest leans forward
            z += crest * uPow * 0.55;
            return vec3(x, y * (0.25 + 0.75 * uThin), z);
          }`,
        )
        .replace(
          '#include <beginnormal_vertex>',
          `vec2 q0 = position.xy + 0.5;
          vec3 pA = wv(q0);
          vec3 dx_ = wv(q0 + vec2(0.004, 0.0)) - wv(q0 - vec2(0.004, 0.0));
          vec3 dv_ = wv(q0 + vec2(0.0, 0.006)) - wv(max(q0 - vec2(0.0, 0.006), 0.0));
          vec3 objectNormal = normalize(cross(dx_, dv_) + vec3(0.0, 1e-5, 0.0));
          if (objectNormal.y < 0.0) objectNormal = -objectNormal;`,
        )
        .replace('#include <begin_vertex>', 'vec3 transformed = pA; vWv = q0; vAt = pA.xz; vCrest = clamp(pA.y * 0.8, 0.0, 1.0);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', `#include <common>\nuniform float uPow; uniform float uWT; uniform float uThin; uniform float uFront;\nvarying vec2 vWv; varying float vCrest; varying vec2 vAt;\n${MAT_NOISE}`)
        .replace(
          '#include <color_fragment>',
          `#include <color_fragment>
          {
            float d = pow(vWv.y, 1.7);
            vec2 q = vAt * vec2(0.9, 1.0);
            float n = mNoise(q * 1.5 + vec2(0.0, uWT * 0.7)) * 0.6 + mNoise(q * 3.7 - vec2(uWT * 0.4, 0.0)) * 0.4;
            float lace = (1.0 - smoothstep(0.0, 0.075, abs(n - 0.5))) * (1.0 - smoothstep(0.02, 0.6, d));
            float rim = (1.0 - smoothstep(0.0, 0.028, d - 0.008 * n));
            float top = smoothstep(0.55, 0.95, vCrest + n * 0.28);
            float foam = clamp(rim + top + lace * 0.75, 0.0, 1.0);
            vec3 deep = vec3(0.02, 0.24, 0.32); vec3 shallow = vec3(0.12, 0.62, 0.62);
            vec3 water = mix(shallow, deep, smoothstep(0.05, 0.9, d));
            diffuseColor.rgb = mix(water, vec3(0.95, 0.99, 1.0), foam);
            diffuseColor.a = clamp(mix(0.42 + 0.4 * uPow + 0.25 * d, 0.97, foam), 0.0, 1.0) * smoothstep(0.0, 0.16, uThin) * (1.0 - smoothstep(0.72, 1.0, vWv.y));
          }`,
        )
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(0.09, 0.8, smoothstep(0.5, 0.95, diffuseColor.r));');
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.position.y = floor + 0.03;
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.receiveShadow = true;
    this.mesh.renderOrder = 3;
    this.mesh.userData.noCast = true;
  }

  /** Begin (after a warning). */
  roll(): void {
    this.t = 0;
  }
  /** Where the front line is at x. */
  front(x: number): number {
    return this.u.uFront.value + Math.sin(x * 0.42 + 1.3) * 0.75;
  }
  /** Is it on its way in? */
  get rising(): boolean {
    return this.t >= 0 && this.t < 2.1;
  }

  update(dt: number): void {
    this.u.uWT.value += dt;
    this.mesh.visible = this.t >= 0;
    if (this.t < 0) return;
    this.t += dt;
    const { t, seconds, hz, reach } = this;
    const start = -hz - 5;
    const inn = THREE.MathUtils.smootherstep(t, 0, 2.2);
    const out = THREE.MathUtils.smoothstep(t, 2.7, seconds);
    this.u.uFront.value = start + (reach - start) * inn * (1 - out);
    this.u.uPow.value = Math.min(1, t / 0.4) * (1 - THREE.MathUtils.smoothstep(t, 1.5, 2.6));
    this.u.uThin.value = Math.min(1, t / 0.3) * (1 - THREE.MathUtils.smoothstep(t, seconds - 1.1, seconds));
    if (t >= seconds) this.t = -1;
  }
}

/** A giant rolling pin that crosses the court from one side to the other. */
export class RollingPin {
  readonly root = new THREE.Group();
  private pin = new THREE.Group();
  readonly r = 1.2;
  /** Half its length (across the way it rolls). */
  readonly half: number;
  on = false;
  dir = 1;
  readonly speed = 6.4;

  constructor(mats: Mats, half: number) {
    this.half = half;
    const b = new Build();
    const wood = mats.get('varnish', 2.4);
    const pts: [number, number][] = [[0, -half], [this.r * 0.86, -half], [this.r, -half + 0.22], [this.r, half - 0.22], [this.r * 0.86, half], [0, half]];
    b.add(wood, new THREE.LatheGeometry(pts.map(([x, y]) => new THREE.Vector2(x, y)), 48), (_x, y, _z, c) => c.set(Math.abs(Math.abs(y) - half + 0.62) < 0.07 ? '#8a4d22' : '#e2b478'), [0, 0, 0], [Math.PI / 2, 0, 0]);
    // flour on it
    for (const s of [-1, 1]) {
      b.add(mats.get('metal'), cyl(0.16, 0.16, 0.7, 14), '#c5ccd8', [0, 0, s * (half + 0.3)], [Math.PI / 2, 0, 0]);
      b.add(mats.get('gloss'), new THREE.CapsuleGeometry(0.36, 1.1, 8, 20), fade('#c8323c', '#ee5a55', -0.4, 0.4), [0, 0, s * (half + 1.2)], [Math.PI / 2, 0, 0]);
      b.add(mats.get('gold'), ring(0.34, 0.06, 22, 8), '#ffd98a', [0, 0, s * (half + 0.6)]);
    }
    b.into(this.pin);
    this.root.add(this.pin);
    this.root.visible = false;
  }

  start(dir: number, x0: number, z: number, y: number): void {
    this.dir = dir;
    this.on = true;
    this.root.visible = true;
    this.root.position.set(-dir * x0, y + this.r, z);
  }
  /** Is a point (with a radius) under it? */
  over(x: number, z: number, radius: number): boolean {
    const p = this.root.position;
    return this.on && Math.abs(x - p.x) < this.r * 0.85 + radius && Math.abs(z - p.z) < this.half + radius * 0.5;
  }
  update(dt: number, end: number): void {
    if (!this.on) return;
    const d = this.dir * this.speed * dt;
    this.root.position.x += d;
    this.pin.rotation.z -= d / this.r;
    if (this.root.position.x * this.dir > end) {
      this.on = false;
      this.root.visible = false;
    }
  }
}

/** A glowing lump of rock. */
export function meteor(mats: Mats, seed: number): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const rng = new Rng(seed);
  b.add(mats.get('stone', 0.6), boulder(rng, 3, 0.9), fade('#3a2a2c', '#6d4a40', -0.8, 0.8), [0, 0, 0], [0, 0, 0], 0.72);
  b.add(mats.get('glow'), boulder(rng, 2, 0.9), '#ff7a1a', [0, -0.12, 0], [0, 0, 0], 0.69);
  b.into(g);
  return g;
}

export type BallLook = 'beach' | 'mint' | 'disco' | 'snow';

/** A ball's skin: a pattern in white and the team's colour (`uTeam`). */
export function ballMaterial(look: BallLook, u: { uTeam: { value: THREE.Color }; uGlow: { value: number } }): THREE.MeshPhysicalMaterial {
  const m = new THREE.MeshPhysicalMaterial({ roughness: look === 'disco' ? 0.12 : look === 'snow' ? 0.85 : 0.24, metalness: look === 'disco' ? 0.75 : 0, clearcoat: look === 'disco' ? 0.2 : look === 'snow' ? 0 : 1, clearcoatRoughness: 0.08 });
  const pattern =
    look === 'beach'
      ? `float an = atan(vB.z, vB.x) / 6.2832 * 8.0;
         float seg = smoothstep(-0.03, 0.03, sin(an * 3.14159) / (0.4 + 3.0 * length(vB.xz)));
         col = mix(vec3(0.96, 0.95, 0.92), uTeam, seg);
         float cap = smoothstep(0.955, 0.965, abs(vB.y)); col = mix(col, mix(uTeam, vec3(1.0), 0.25), cap);`
      : look === 'snow'
        ? `float band = (1.0 - smoothstep(0.44, 0.46, abs(vB.y)));
           float zig = (1.0 - smoothstep(-0.03, 0.03, abs(vB.y) - 0.16 - 0.16 * abs(fract(atan(vB.z, vB.x) / 6.2832 * 14.0) * 2.0 - 1.0)));
           col = mix(vec3(0.9, 0.94, 1.0) * (0.9 + 0.14 * mNoise(vB.xy * 9.0 + vB.z * 7.0)), mix(uTeam, vec3(0.97), zig), band);`
      : look === 'mint'
        ? `float an = atan(vB.z, vB.x) / 6.2832 * 7.0 + vB.y * 1.1;
           float seg = smoothstep(-0.12, 0.12, sin(an * 6.2832));
           col = mix(vec3(0.98, 0.96, 0.94), uTeam, seg);`
        : `vec2 g = vec2(atan(vB.z, vB.x) / 6.2832 * 26.0, asin(clamp(vB.y, -1.0, 1.0)) * 8.5);
           vec2 id = floor(g); vec2 f = fract(g);
           float line = smoothstep(0.0, 0.08, min(min(f.x, 1.0 - f.x), min(f.y, 1.0 - f.y)));
           col = mix(vec3(0.02), mix(uTeam, vec3(1.0), 0.25 + 0.5 * mHash(id)), line);
           facet = (vec3(mHash(id), mHash(id + 7.0), mHash(id + 13.0)) - 0.5) * 0.35 * line;`;
  m.onBeforeCompile = (s) => {
    Object.assign(s.uniforms, u);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vB;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvB = normalize(position);');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', `#include <common>\nvarying vec3 vB; uniform vec3 uTeam; uniform float uGlow; vec3 facet = vec3(0.0);\n${MAT_NOISE}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n{ vec3 col = vec3(1.0); ${pattern} diffuseColor.rgb = col; }`)
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\nnormal = normalize(normal + facet);')
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\ntotalEmissiveRadiance += uTeam * uGlow * ${look === 'disco' ? '0.5' : '0.12'};`);
  };
  m.customProgramCacheKey = () => `bigball-${look}`;
  return m;
}

/** The big ball. White until somebody pushes it; then it carries their colour. */
export class BigBall {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.MeshPhysicalMaterial>;
  readonly pos = this.root.position;
  readonly vel = new THREE.Vector3();
  /** Height above the floor. */
  y = 0;
  on = false;
  /** Who it belongs to now. */
  owner: 'kids' | 'adults' | null = null;
  private u = { uTeam: { value: new THREE.Color('#e9e9ef') }, uGlow: { value: 0 } };
  private goal = new THREE.Color('#e9e9ef');
  private axis = new THREE.Vector3();
  private q = new THREE.Quaternion();
  private squash = 0;
  private squashV = 0;

  constructor(
    readonly r: number,
    look: BallLook,
    private colors: Record<'kids' | 'adults', string>,
  ) {
    const m = ballMaterial(look, this.u);
    this.mesh = new THREE.Mesh(new THREE.SphereGeometry(r, 48, 32), m);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
    this.root.add(this.mesh);
    this.root.visible = false;
  }

  /** It falls from the sky. */
  drop(x: number, z: number, from: number): void {
    this.on = true;
    this.root.visible = true;
    this.pos.set(x, 0, z);
    this.y = from;
    this.vel.set(0, 0, 0);
  }

  give(team: 'kids' | 'adults'): boolean {
    const is = this.owner !== team;
    this.owner = team;
    this.goal.set(this.colors[team]);
    return is;
  }

  /** Rolls, bounces off the edges (half sizes). Returns how hard it hit the floor or an edge in this frame. */
  update(dt: number, floor: number, hx: number, hz: number, gravity: number): number {
    if (!this.on) return 0;
    let hit = 0;
    this.u.uTeam.value.lerp(this.goal, 1 - Math.exp(-dt * 10));
    this.u.uGlow.value += ((this.owner ? 1 : 0) - this.u.uGlow.value) * Math.min(1, dt * 5);
    this.vel.y -= gravity * dt;
    this.y += this.vel.y * dt;
    if (this.y <= 0) {
      this.y = 0;
      if (this.vel.y < -3) {
        hit = -this.vel.y;
        this.squashV += Math.min(9, hit * 0.6);
        this.vel.y *= -0.52;
      } else this.vel.y = 0;
    }
    const drag = Math.exp(-dt * (this.y > 0 ? 0.1 : 0.34));
    this.vel.x *= drag;
    this.vel.z *= drag;
    this.pos.x += this.vel.x * dt;
    this.pos.z += this.vel.z * dt;
    for (const [k, h] of [['x', hx], ['z', hz]] as const) {
      const lim = h - this.r;
      if (Math.abs(this.pos[k]) <= lim) continue;
      this.pos[k] = Math.sign(this.pos[k]) * lim;
      if (Math.abs(this.vel[k]) > 1) hit = Math.max(hit, Math.abs(this.vel[k]));
      this.vel[k] *= -0.82;
    }
    // it rolls the way it moves
    const v = Math.hypot(this.vel.x, this.vel.z);
    if (v > 0.02) {
      this.axis.set(this.vel.z / v, 0, -this.vel.x / v);
      this.mesh.quaternion.premultiply(this.q.setFromAxisAngle(this.axis, (v * dt) / this.r));
    }
    this.squashV += (-this.squash * 260 - this.squashV * 11) * dt;
    this.squash = THREE.MathUtils.clamp(this.squash + this.squashV * dt, -0.25, 0.4);
    this.root.scale.set(1 + this.squash * 0.35, 1 - this.squash, 1 + this.squash * 0.35);
    this.pos.y = floor + this.y + this.r * (1 - this.squash);
    return hit;
  }
}

