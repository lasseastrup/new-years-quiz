import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import type { Shoot } from '../arcade/paparazzi.ts';
import type { Cart } from './race-drive.ts';
import { TOP } from './race-rules.ts';
import type { Race } from './race-sim.ts';
import type { Track } from './race-track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Four cameras, one behind each vehicle. They look ahead into the bends, swing
//  out when the vehicle slides, fall back and open up when it gets a kick – and
//  they never go through the barriers or into the ground.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const near = (a: number, b: number) => Math.atan2(Math.sin(a - b), Math.cos(a - b));
const on = { s: 0, lat: 0 };
const v = new THREE.Vector3();
const q = new THREE.Quaternion();

export class Chase {
  readonly pos = new THREE.Vector3();
  readonly look = new THREE.Vector3();
  fov = 64;
  private yaw = 0;
  private y = 0;
  private far = 7.6;
  private high = 3.3;
  /** 1 = down, because there's a board or a roof overhead. */
  private duck = 0;
  /** 1 = high up, because a snowball comes rolling from behind. */
  private over = 0;
  private swing = 0;
  private roll = 0;
  private fresh = true;
  private t = Math.random() * 40;
  /** Small jolts of its own (a wall, a bump). */
  jolt = 0;
  /** 1 = in front of the vehicle, looking at the one who drives it; 0 = behind, as one drives. */
  face = 0;

  /** Be there at once. */
  snap(): void {
    this.fresh = true;
  }

  update(dt: number, cart: Cart, race: Race, cam: THREE.PerspectiveCamera, shake: number): void {
    const k = cart.kart;
    this.t += dt;
    this.jolt *= Math.exp(-dt * 6);
    const giant = race.isGiant(k) || race.rides(k);
    if (k.job) this.fromAir(dt, cart, race);
    else if (k.fly && k.fly.why === 'kanon') this.fromBelow(dt, cart, race.track);
    else this.behind(dt, cart, race, giant);
    // the fast it goes, the wider it sees
    const speed = clamp(k.v / TOP, 0, 1.7);
    const wide = k.job ? 56 : giant ? 70 : 52 + speed * 4 + (k.boost > 0 ? 11 : 0) + (k.fly ? 8 : 0);
    this.fov += (wide - this.fov) * (this.fresh ? 1 : damp(k.boost > 0 ? 7 : 2.6, dt));
    this.fresh = false;
    cam.position.copy(this.pos);
    // (`shake` has been turned down already)
    const s = Math.min(1.4, shake + this.jolt * CONFIG.look.shake) * 0.34 + ((k.offRoad ? 0.05 : 0) + (k.boost > 0 ? 0.035 : 0)) * CONFIG.look.shake;
    if (s > 0.002) {
      const t = this.t * 30;
      cam.position.x += (Math.sin(t) + Math.sin(t * 1.7 + 1)) * 0.5 * s;
      cam.position.y += (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.1)) * 0.5 * s;
    }
    cam.up.set(0, 1, 0);
    cam.lookAt(this.look);
    this.roll += ((k.racing && !k.fly ? -k.steer * 0.016 - k.drift * 0.045 : 0) - this.roll) * damp(5, dt);
    cam.rotateZ(this.roll);
    // (a close-up while they look into the camera)
    cam.fov = lerp(this.fov, 33, smoothstep(this.face, 0, 1));
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  private behind(dt: number, cart: Cart, race: Race, giant: boolean): void {
    const k = cart.kart;
    const T: Track = race.track;
    const s = T.wrap(k.dist);
    // between where the road goes and where the vehicle points; a spin doesn't turn the camera
    const road = T.yawAt(T.wrap(s + 5));
    const want = road + clamp(near(k.yaw, road), -0.9, 0.9) * (k.free ? 0.55 : 0.2);
    const quick = k.fly ? 2.2 : k.drift ? 3.4 : 5.2;
    this.yaw = this.fresh ? want : this.yaw + near(want, this.yaw) * damp(quick, dt);
    const fast = clamp(k.v / TOP, 0, 1.6);
    // (a giant is seen from so high up that the picture has to duck under gates and through the tunnel; and so is one that's being slung)
    const low = T.low(T.wrap(s - this.far));
    this.duck = this.fresh ? Number(low) : lerp(this.duck, Number(low), damp(low ? 5.5 : 2.4, dt));
    let far = giant ? 14.5 : 6.7 + fast * 0.7 + (k.boost > 0 ? 1.1 : 0) + (k.fly ? 5 : 0);
    let high = giant ? 8.2 : 3.5 + (k.fly ? 1.8 : 0) + (k.flat > 0 ? 0.8 : 0);
    // a snowball comes rolling from behind: up, so that one sees it, and the road over the top of it
    let over = 0;
    if (!giant)
      for (const b of race.balls) {
        const d = k.dist - b.dist;
        const by = smoothstep(d, -b.r - 5, -b.r) * (1 - smoothstep(d, 21, 25)) * (1 - smoothstep(Math.abs(b.lat - k.lat) - b.r, 1.5, 4));
        over = Math.max(over, by);
        high = Math.max(high, by * (b.r * 2 + 1.9));
      }
    far += over * 1.4;
    this.over = this.fresh ? over : lerp(this.over, over, damp(3, dt));
    this.far = this.fresh ? far : lerp(this.far, far, damp(k.boost > 0 ? 5 : 2.4, dt));
    this.high = this.fresh ? high : lerp(this.high, high, damp(3, dt));
    this.swing += ((k.drift ? k.drift * 1.5 : 0) - this.swing) * damp(2.6, dt);
    // hops don't shake the picture; hills do
    const h = k.air > 0 && !k.leap ? Math.min(k.pos.y, k.floor + 0.8) : k.pos.y;
    this.y = this.fresh ? h : lerp(this.y, h, damp(k.fly ? 9 : 10, dt));
    if (this.face > 0) {
      // round the outside, so that it doesn't run into the one beside it
      const a = this.yaw + this.face * 2.55 * (k.lat > 0 ? 1 : -1);
      const e = smoothstep(this.face, 0, 1);
      const r = lerp(this.far, 4.5, e);
      // (one sits high in an armchair and low in a clog, but the faces are equally high in the pictures)
      const seat = cart.model.seat[1];
      this.pos.set(k.pos.x - Math.sin(a) * r, this.y + lerp(this.high, seat + 1, e), k.pos.z - Math.cos(a) * r);
      // (it looks down the road only when it's well round behind: before that, one would slip out of one's own picture, if it's a tall one)
      const ahead = 7.5 * Math.max(0, Math.cos(a - this.yaw)) ** 4;
      this.look.set(k.pos.x + Math.sin(this.yaw) * ahead, this.y + lerp(1.45, seat + 0.4, e), k.pos.z + Math.cos(this.yaw) * ahead);
      return;
    }
    const [sn, cs] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    // (to the right = −cos, sin)
    this.pos.set(k.pos.x - sn * this.far - cs * this.swing, this.y + this.high, k.pos.z - cs * this.far + sn * this.swing);
    const ahead = 7.5 - this.over * 3.7;
    this.look.set(k.pos.x + sn * ahead, this.y + (giant ? 3.6 : 1.45) + (k.air > 0 && k.leap ? 0.5 : 0), k.pos.z + cs * ahead);
    let ground = T.height(T.wrap(s - this.far), 0);
    if (this.pos.y > ground + 3.4) this.pos.y = lerp(this.pos.y, ground + 3.4, this.duck);
    if (k.fly) this.look.lerp(v.set(k.pos.x, k.pos.y + 1, k.pos.z), 0.7);
    else {
      // inside the barriers, and over the road
      T.locate(this.pos.x, this.pos.z, T.wrap(s - this.far), on, 16);
      const lim = T.wall - 0.7;
      const lat = clamp(on.lat, -lim, race.bottle.open ? T.sight(s, lim) : lim);
      if (lat !== on.lat) {
        const y = this.pos.y;
        T.point(on.s, lat, 0, this.pos);
        this.pos.y = y;
      }
      ground = T.height(on.s, lat);
      this.pos.y = Math.max(this.pos.y, ground + 1.7);
    }
    // round the bottle that leans across the road on the last lap, or under it
    if (race.bottle.open) T.outOfGlass(this.pos, 0.9, ground + 1.7, 9);
  }

  /** Shot out of the bottle: seen from behind and below, with the land far down. */
  private fromBelow(dt: number, cart: Cart, T: Track): void {
    const k = cart.kart;
    const f = k.fly!;
    const p = clamp(f.t / f.secs, 0, 1);
    if (f.hold > 0) {
      // it waits outside the bottle and sees it swell
      v.subVectors(f.from, k.pos).setY(0).normalize();
      this.pos.lerp(this.look.copy(k.pos).addScaledVector(v, -13).setY(k.pos.y + 6.5), this.fresh ? 1 : damp(5, dt));
      this.look.copy(k.pos).addScaledVector(v, 6).setY(k.pos.y + 4);
      this.y = k.pos.y;
      this.yaw = Math.atan2(v.x, v.z);
      return;
    }
    this.yaw += near(k.yaw, this.yaw) * damp(2.4, dt);
    const far = lerp(10.4, 8.2, smoothstep(p, 0.65, 1));
    v.set(k.pos.x - Math.sin(this.yaw) * far, k.pos.y + lerp(2.6, 3.4, smoothstep(p, 0.5, 1)), k.pos.z - Math.cos(this.yaw) * far);
    this.pos.lerp(v, damp(p > 0.7 ? 8 : 6, dt));
    T.outOfGlass(this.pos, 0.9, T.height(T.at(T.def.cannon.at), 0) + 1.7, 9);
    this.look.lerp(v.set(k.pos.x + Math.sin(this.yaw) * 4 * p, k.pos.y + 0.8 - p * 1.4, k.pos.z + Math.cos(this.yaw) * 4 * p), damp(12, dt));
    this.y = k.pos.y;
    this.far = 8;
    this.high = 3.3;
  }

  /** In goal: under the balloons, over the ones who are still driving. */
  private fromAir(dt: number, cart: Cart, race: Race): void {
    const k = cart.kart;
    const j = k.job!;
    const T = race.track;
    this.yaw += near(j.yaw, this.yaw) * damp(3, dt);
    const [sn, cs] = [Math.sin(this.yaw), Math.cos(this.yaw)];
    // its own vehicle hangs in the outer half of the picture, so that one can see who's down there
    const out = k.index % 2 ? -2.5 : 2.5;
    v.set(k.pos.x - sn * 6 - cs * out, k.pos.y + 3.2, k.pos.z - cs * 6 + sn * out);
    this.pos.lerp(v, this.fresh ? 1 : damp(4.5, dt));
    if (j.target) {
      T.point(T.wrap(j.target.dist + 7 + j.ahead * 0.35), clamp(j.target.lat * 0.5 + j.lat * 0.3, -5, 5), 0.8, v);
      this.look.lerp(v, this.fresh ? 1 : damp(6, dt));
    }
    this.y = k.pos.y;
  }
}

// ───────────────────────────── the wind ─────────────────────────────

/** Fine white streaks that rush past the edges of the picture, the more the faster it goes. */
export class Wind {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** How much of it each camera has now (0–1), and how far its streaks have come. */
  private readonly k: number[] = [];
  private readonly at: number[] = [];

  constructor(cams: readonly THREE.Camera[]) {
    const pos: number[] = [];
    const seed: number[] = [];
    const idx: number[] = [];
    const N = 34;
    for (let i = 0; i < N; i++) {
      const s = [((i * 0.618) % 1) * Math.PI * 2, 0.5 + 0.5 * ((i * 0.37) % 1), (i * 0.731) % 1, (i * 0.219) % 1];
      const from = pos.length / 3;
      for (const [x, z] of [[-1, 0], [1, 0], [-1, 1], [1, 1]]) {
        pos.push(x, 0, z);
        seed.push(...s);
      }
      idx.push(from, from + 1, from + 2, from + 2, from + 1, from + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('seed', new THREE.Float32BufferAttribute(seed, 4));
    g.setIndex(idx);
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uK: { value: 0 }, uAt: { value: 0 }, uWide: { value: 1 } },
      vertexShader: /* glsl */ `
        attribute vec4 seed; uniform float uK, uAt, uWide; varying float vA; varying float vX;
        void main() {
          // round the edge of the picture, from far ahead to behind one's back
          float far = 30.0; float z = mod(seed.z * far + uAt * (0.8 + 0.4 * seed.w), far);
          float r = (3.4 + 3.6 * seed.y); vec2 out2 = vec2(cos(seed.x) * r * 1.7, sin(seed.x) * r);
          float len = (1.2 + 3.4 * seed.w) * (0.5 + uK);
          vec3 p = vec3(out2, z - far + 2.0 + position.z * len);
          p.xy += vec2(-sin(seed.x), cos(seed.x)) * position.x * 0.014 * (0.7 + seed.y);
          vA = uK * smoothstep(0.0, 9.0, z) * (1.0 - smoothstep(far - 5.0, far, z)) * (0.35 + 0.65 * seed.w); vX = position.z;
          gl_Position = projectionMatrix * vec4(p, 1.0);
        }`,
      fragmentShader: /* glsl */ `
        varying float vA, vX; void main() { gl_FragColor = vec4(vec3(1.0), vA * 0.6 * smoothstep(0.0, 0.25, vX) * (1.0 - smoothstep(0.5, 1.0, vX))); }`,
    });
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noShadow = true;
    this.mesh.renderOrder = 6;
    // the same streaks in all four pictures, but each at its own speed
    this.mesh.onBeforeRender = (_r, _s, cam) => {
      const i = cams.indexOf(cam);
      m.uniforms.uK.value = i < 0 ? 0 : (this.k[i] ?? 0);
      m.uniforms.uAt.value = this.at[i] ?? 0;
      m.uniformsNeedUpdate = true;
    };
  }

  update(dt: number, i: number, race: Race): void {
    const k = race.karts[i];
    const fast = k.v / TOP;
    const want = k.racing && !k.job ? clamp((fast - 0.92) * 0.9, 0, 0.55) + (k.boost > 0 ? 0.4 : 0) + (k.fly?.why === 'kanon' && k.fly.hold <= 0 ? 0.6 : 0) : 0;
    this.k[i] = lerp(this.k[i] ?? 0, Math.min(1, want), damp(want > (this.k[i] ?? 0) ? 9 : 3, dt));
    this.at[i] = (this.at[i] ?? 0) + dt * (14 + Math.max(k.v, k.fly ? 34 : 0) * 1.5);
  }
}

// ───────────────────────────── the photographer ─────────────────────────────

/**
 * The evening's secret photographer (arcade/paparazzi.ts) would stand where the
 * viewers are. In a race that's behind everybody, and from there one only sees
 * hats. So he stands on the road ahead of them, low, at the side where he sees
 * the face, where nobody's in the way – and somebody's coming up behind.
 */
export function inFront(s: Shoot, cart: Cart, carts: readonly Cart[], race: Race): void {
  const k = cart.kart;
  const T = race.track;
  const giant = cart.mountTo > 0;
  // (a pancake is best seen from above)
  const low = !giant && (k.flat > 0 || k.rolled > 0);
  // he stands far better than he thinks, for he thinks of the cameras behind them
  s.worth = 1.4;
  s.look.copy(cart.root.position);
  s.look.y += giant ? 3.1 : low ? 0.75 : 1.3;
  s.dist = (giant ? 13 : low ? 5.6 : 6.4) + Math.random() * 0.8;
  s.up = giant ? 0.03 : k.fly ? -0.12 : low ? 0.46 : 0.14 + Math.random() * 0.12;
  s.fov = giant ? 40 : 36;
  clear(s, giant ? 4.6 : 2.4);
  v.set(0, 0, 1).applyQuaternion(cart.fig.root.getWorldQuaternion(q));
  const face = low || giant ? cart.root.rotation.y : Math.atan2(v.x, v.z);
  const road = T.yawAt(T.wrap(k.dist));
  let best = -Infinity;
  for (const turn of [0.4, -0.4, 0.75, -0.75, 1.1, -1.1]) {
    const [x, z] = [Math.sin(face + turn), Math.cos(face + turn)];
    let worth = Math.cos(turn) + Math.random() * 0.1;
    // behind the barrier there are bushes
    const lat = k.lat + (z * Math.sin(road) - x * Math.cos(road)) * s.dist;
    worth -= Math.max(0, Math.abs(lat) - T.half - 1.5) * 0.3;
    for (const o of carts) {
      if (o === cart || !o.root.visible || (giant && o.kart.team === k.team)) continue;
      v.copy(o.root.position).sub(s.look);
      const toward = v.x * x + v.z * z;
      const aside = Math.abs(v.x * z - v.z * x);
      const away = s.dist - toward;
      if (toward > 0.8) worth -= away > -2 && aside < 2.3 ? 1.4 : 0;
      else if (aside > 1.3 && aside < away * 0.36) worth += 0.45 * clamp(1.2 - away / 34, 0, 1);
    }
    if (worth > best) [best, s.az] = [worth, face + turn];
  }
}

/** Only what's closer to him than `m` metres is cut away. (He goes by how big the subject is, and doesn't know it's in a vehicle.) */
const clear = (s: Shoot, m: number): void => void (s.size = Math.max(1, (s.dist - m) / 2.2));

/** Just past the finishing line, with the gate over whoever is crossing it. */
export function atTheLine(s: Shoot, cart: Cart, T: Track): void {
  const { lat } = cart.kart;
  s.look.copy(cart.root.position);
  s.look.y += 1.5;
  T.point(7.6, clamp(lat + (lat > 0 ? -3.4 : 3.4), -T.half, T.half), 1.5, v).sub(s.look);
  s.dist = v.length();
  s.az = Math.atan2(v.x, v.z);
  s.up = Math.asin(v.y / s.dist);
  s.fov = 42;
  s.worth = 1.4;
  clear(s, 2);
}
