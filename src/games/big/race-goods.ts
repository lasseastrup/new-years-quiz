import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { turned } from '../../figures/shapes.ts';
import { Stuff } from '../worlds/slik-stuff.ts';
import { strikeMark } from './big.ts';
import type { Cart } from './race-drive.ts';
import { balloonsGeometry, corkGeometry, crackerGeometry, drumGeometry, parcelGeometry, pelletGeometry, snowballGeometry, starGeometry, tinselGeometry } from './race-items.ts';
import type { Site } from './race-road.ts';
import { BOMB_FALL, JOB } from './race-rules.ts';
import type { Race } from './race-sim.ts';
import { tangleGeometry } from './race-string.ts';
import { toyMaterial } from './race-toy.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Everything that flies, lies and rolls on the road, as one sees it. The logic
//  (race-sim.ts) has the lists; here each of them is drawn, one draw call per
//  kind of thing.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const TAU = Math.PI * 2;
const m0 = new THREE.Matrix4();
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const q0 = new THREE.Quaternion();
const q1 = new THREE.Quaternion();
const e0 = new THREE.Euler();
const X = new THREE.Vector3(1, 0, 0);
const Z = new THREE.Vector3(0, 0, 1);

/** Many of the same thing. `begin`, `put` for each of them, `end`. */
class Flock {
  readonly mesh: THREE.InstancedMesh;
  private n = 0;

  constructor(geo: THREE.BufferGeometry, mat: THREE.Material, max: number, parent: THREE.Object3D, cast = true) {
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = cast;
    this.mesh.receiveShadow = true;
    if (!cast) this.mesh.userData.noCast = true;
    this.mesh.setMatrixAt(0, m0.makeScale(0, 0, 0));
    parent.add(this.mesh);
  }
  begin(): void {
    this.n = 0;
  }
  put(p: THREE.Vector3, q: THREE.Quaternion, s: THREE.Vector3): void {
    if (this.n < this.mesh.instanceMatrix.count) this.mesh.setMatrixAt(this.n++, m0.compose(p, q, s));
  }
  end(): void {
    this.mesh.count = this.n;
    this.mesh.visible = this.n > 0;
    if (this.n) this.mesh.instanceMatrix.needsUpdate = true;
  }
}

/** A row of flashing rings on the road that say: something comes down here. */
interface Mark {
  mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  used: boolean;
}

export class Goods {
  private readonly corks: Flock;
  private readonly traps: Flock;
  private readonly bombs: Flock;
  private readonly shots: Flock;
  private readonly balls: Flock;
  private readonly jelly: Flock;
  private readonly water: Flock;
  private readonly shields: Flock;
  private readonly stars: Flock;
  private readonly parcels: Flock;
  private readonly tangles: THREE.Mesh[];
  private readonly balloons: THREE.Mesh[];
  private readonly marks: Mark[] = [];
  private readonly posts: { from: Cart; to: Cart; t: number }[] = [];
  private readonly rolled = new Map<number, { q: THREE.Quaternion; at: number }>();
  private readonly born = new Map<number, number>();
  private t = 0;
  /** Where the corks and the balls are right now, for their trails. */
  onCork: ((p: THREE.Vector3, id: number) => void) | null = null;
  onBall: ((p: THREE.Vector3, r: number) => void) | null = null;
  /** The snowballs that are rolling right now. */
  readonly rolling: { at: THREE.Vector3; r: number }[] = [];

  constructor(
    private readonly site: Site,
    private readonly carts: readonly Cart[],
    parent: THREE.Object3D,
  ) {
    const toy = toyMaterial();
    this.corks = new Flock(corkGeometry(), toy, 8, parent);
    this.traps = new Flock(crackerGeometry(), toy, 12, parent);
    this.bombs = new Flock(drumGeometry(), toy, 6, parent);
    this.shots = new Flock(pelletGeometry(site.world === 'skov'), toy, 14, parent, false);
    this.balls = new Flock(snowballGeometry(), toy, 3, parent);
    this.parcels = new Flock(parcelGeometry(), toy, 4, parent, false);
    this.shields = new Flock(tinselGeometry(1, 0.155, 1100, false, 0.018, 0.015).rotateX(Math.PI / 2), toy, 4, parent, false);
    this.stars = new Flock(starGeometry(), toy, 12, parent, false);
    // jelly: a wobbling pancake; water: a mirror
    const pancake = turned([[1, 0], [1.02, 0.05], [0.97, 0.15], [0.8, 0.3], [0.5, 0.4], [0, 0.44]], 36);
    const p = pancake.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const a = Math.atan2(p.getZ(i), p.getX(i));
      const k = 1 + 0.07 * Math.sin(a * 5) + 0.04 * Math.sin(a * 9 + 1);
      p.setXYZ(i, p.getX(i) * k, p.getY(i), p.getZ(i) * k);
    }
    pancake.setAttribute('color', new THREE.Float32BufferAttribute(new Float32Array(p.count * 3).map((_, i) => [0.85, 0.05, 0.08][i % 3]), 3));
    this.jelly = new Flock(pancake, site.world === 'slik' ? Stuff.of(site.ctx).jelly('race', { blobs: [[[0, 0.05, 0], [1.04, 0.42, 1.04]]], deep: 0.95, milk: 1, rough: 0.12, bubbles: 1.6 }) : toy, 7, parent, false);
    const disc = new THREE.CircleGeometry(1, 34).rotateX(-Math.PI / 2);
    const d = disc.attributes.position;
    for (let i = 1; i < d.count; i++) {
      const a = Math.atan2(d.getZ(i), d.getX(i));
      const k = 1 + 0.12 * Math.sin(a * 3 + 1) + 0.08 * Math.sin(a * 7);
      d.setXYZ(i, d.getX(i) * k, 0, d.getZ(i) * k);
    }
    this.water = new Flock(disc, new THREE.MeshPhysicalMaterial({ color: '#2f6f7c', roughness: 0.04, metalness: 0, clearcoat: 1, transparent: true, opacity: 0.72, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -3, polygonOffsetUnits: -3 }), 5, parent, false);
    const tangle = tangleGeometry();
    this.tangles = carts.map((c) => {
      const m = new THREE.Mesh(tangle, toy);
      m.visible = false;
      m.userData.noCast = true;
      c.body.add(m);
      return m;
    });
    const air = { kids: balloonsGeometry(CONFIG.teams.kids.color), adults: balloonsGeometry(CONFIG.teams.adults.color) };
    this.balloons = carts.map((c) => {
      const m = new THREE.Mesh(air[c.kart.team], toy);
      m.visible = false;
      m.userData.noCast = true;
      c.lean.add(m);
      return m;
    });
    for (let i = 0; i < 4; i++) {
      const mesh = strikeMark(1);
      mesh.visible = false;
      mesh.userData.noShadow = true;
      parent.add(mesh);
      this.marks.push({ mesh, used: false });
    }
  }

  /** A present grows wings and flies to the partner. */
  pass(from: Cart, to: Cart): void {
    this.posts.push({ from, to, t: 0 });
  }

  /** How something lies on the road there. */
  private lie(s: number, lat: number, up: number, turn: number, pos: THREE.Vector3, q: THREE.Quaternion): void {
    const T = this.site.track;
    T.point(s, lat, 0, pos);
    pos.y = T.height(T.wrap(s), lat) + up;
    const f = (T.height(T.wrap(s + 1), lat) - T.height(T.wrap(s - 1), lat)) / 2;
    const r = (T.height(T.wrap(s), lat + 1) - T.height(T.wrap(s), lat - 1)) / 2;
    q.setFromEuler(e0.set(-Math.atan(f), T.yawAt(T.wrap(s)), -Math.atan(r), 'YXZ'));
    if (turn) q.multiply(q1.setFromAxisAngle(v2.set(0, 1, 0), turn));
  }

  /** A ring where something is about to land. `k` = 0–1, how soon. */
  mark(s: number, lat: number, reach: number, k: number): void {
    const m = this.marks.find((x) => !x.used);
    if (!m) return;
    m.used = true;
    m.mesh.visible = true;
    this.lie(s, lat, 0.07, 0, m.mesh.position, m.mesh.quaternion);
    m.mesh.scale.setScalar(reach);
    m.mesh.material.uniforms.uK.value = clamp(k, 0.01, 1);
    m.mesh.material.uniforms.uTime.value = this.t;
  }
  /** Call this before the first `mark` of a frame. */
  clearMarks(): void {
    for (const m of this.marks) {
      m.used = false;
      m.mesh.visible = false;
    }
  }

  update(dt: number, race: Race): void {
    this.t += dt;
    const { t } = this;
    const T = this.site.track;

    this.corks.begin();
    for (const c of race.corks) {
      this.lie(c.dist, c.lat, 1.0 + Math.sin(t * 9 + c.id) * 0.1, 0, v0, q0);
      const to = c.target ? clamp((c.target.lat - c.lat) * 0.2, -0.5, 0.5) : 0;
      q0.multiply(q1.setFromEuler(e0.set(0, -to, Math.sin(t * 13 + c.id) * 0.35 - to)));
      const s = 1.25 * smoothstep(7 - c.life, 0, 0.12) + 0.05 * Math.sin(t * 40);
      this.corks.put(v0, q0, v1.set(s * 0.95, s * 0.95, s * 1.12));
      this.onCork?.(v0, c.id);
    }
    this.corks.end();

    this.traps.begin();
    for (const c of race.traps) {
      const k = clamp(c.t / 0.4, 0, 1);
      this.lie(c.dist + (1 - k) * 2.4, c.lat, Math.sin(k * Math.PI) * 1.7 + (1 - k) * 1.2, c.id * 1.7 + (1 - k) * 5, v0, q0);
      // it can hardly keep it in
      const w = Math.max(0, Math.sin(t * 2.6 + c.id)) ** 6;
      if (k >= 1) q0.multiply(q1.setFromAxisAngle(Z, Math.sin(t * 44) * 0.09 * w));
      const s = 1.15 + 0.07 * Math.sin(t * 5 + c.id);
      this.traps.put(v0, q0, v1.set(s, s * (1 + 0.1 * w), s));
    }
    this.traps.end();

    this.bombs.begin();
    for (const b of race.bombs) {
      const k = clamp(b.t / BOMB_FALL, 0, 1);
      this.lie(b.dist, b.lat, 0.7, 0, v1, q0);
      v0.lerpVectors(b.from, v1, k);
      v0.y += Math.sin(k * Math.PI) * 11 * (1 - k * 0.25);
      q0.setFromEuler(e0.set(k * 11, b.id, k * 7));
      this.bombs.put(v0, q0, v1.setScalar(1.15 + 0.2 * k));
      this.mark(b.dist, b.lat, 4.3, k);
    }
    this.bombs.end();

    this.shots.begin();
    for (const s of race.shots) {
      const k = clamp(s.t / JOB.fall, 0, 1);
      this.lie(s.dist, s.lat, 0.3, 0, v1, q0);
      v0.lerpVectors(s.from, v1, k);
      v0.y += Math.sin(k * Math.PI) * 1.6 - 0.6 * (1 - k);
      q0.setFromUnitVectors(Z, v2.subVectors(v1, s.from).normalize());
      q0.multiply(q1.setFromAxisAngle(Z, k * 9));
      this.shots.put(v0, q0, v1.setScalar(1.3));
    }
    this.shots.end();

    this.balls.begin();
    this.rolling.length = 0;
    for (const b of race.balls) {
      let o = this.rolled.get(b.id);
      if (!o) this.rolled.set(b.id, (o = { q: new THREE.Quaternion(), at: b.dist }));
      this.lie(b.dist, b.lat, b.r * 0.94, 0, v0, q0);
      const yaw = T.yawAt(T.wrap(b.dist));
      const by = (b.dist - o.at) / b.r;
      o.at = b.dist;
      o.q.premultiply(q1.setFromAxisAngle(v2.set(Math.cos(yaw), 0, -Math.sin(yaw)), by));
      const bump = Math.abs(Math.sin(b.dist * 0.35)) * 0.12;
      v0.y += bump;
      this.balls.put(v0, o.q, v1.setScalar(b.r));
      this.onBall?.(v0, b.r);
      this.rolling.push({ at: v0.clone(), r: b.r });
    }
    this.balls.end();
    if (!race.balls.length) this.rolled.clear();

    this.jelly.begin();
    this.water.begin();
    for (const p of race.puddles) {
      const born = this.born.get(p.id) ?? t;
      if (born === t) this.born.set(p.id, t);
      const age = t - born;
      const k = smoothstep(age, 0, 0.3) * smoothstep(p.life, 0, 0.6);
      this.lie(p.dist, p.lat, p.what === 'gele' ? -0.02 : 0.03, p.id * 1.3, v0, q0);
      if (p.what === 'gele') {
        const w = Math.sin(age * 15) * Math.exp(-age * 1.6) * 0.5 + 0.05 * Math.sin(t * 4 + p.id);
        for (const c of this.carts) if (c.kart.racing && Math.abs(T.gap(c.kart.dist, p.dist)) < p.r + 1 && Math.abs(c.kart.lat - p.lat) < p.r + 1 && c.kart.jellyT > 0.4) this.born.set(p.id, t - 0.35);
        this.jelly.put(v0, q0, v1.set(p.r * k * (1 - w * 0.25), p.r * 0.75 * k * (1 + w), p.r * k * (1 - w * 0.2)));
      } else this.water.put(v0, q0, v1.set(p.r * k, 1, p.r * k * 1.15));
    }
    this.jelly.end();
    this.water.end();

    this.shields.begin();
    this.stars.begin();
    for (const [i, c] of this.carts.entries()) {
      const k = c.kart;
      this.tangles[i].visible = k.tangled > 0;
      if (k.tangled > 0) {
        this.tangles[i].rotation.y = Math.sin(t * 7) * 0.25;
        const q = smoothstep(k.tangled, 0, 0.35);
        this.tangles[i].scale.set(lerp(1.7, 1, q), q, lerp(1.7, 1, q));
      }
      this.balloons[i].visible = c.aloft;
      if (c.aloft) this.balloons[i].rotation.set(Math.sin(t * 1.3 + i) * 0.07, Math.sin(t * 0.5) * 0.3, Math.sin(t * 1.1 + i) * 0.08);
      if (!k.racing) continue;
      if (k.shield > 0) {
        const s = smoothstep(k.shield, 0, 0.25) * (k.shield < 2 ? 0.94 + 0.06 * Math.cos(t * 13) : 1);
        q0.setFromEuler(e0.set(0.1 * Math.sin(t * 3 + i), t * 2.4, 0.1 * Math.cos(t * 2.6)));
        c.root.getWorldPosition(v0);
        v0.y += 1.05 + 0.12 * Math.sin(t * 4 + i);
        this.shields.put(v0, q0, v1.set(2.35 * s, 2.6 * s, 2.35 * s));
      }
      if (k.star > 0)
        for (let j = 0; j < 3; j++) {
          const a = t * 5.2 + (j / 3) * TAU;
          c.root.getWorldPosition(v0);
          v0.add(v2.set(Math.cos(a) * 2.2, 1.5 + 0.5 * Math.sin(t * 6 + j * 2), Math.sin(a) * 2.2));
          q0.setFromEuler(e0.set(0, -a + Math.PI / 2, t * 6 + j));
          this.stars.put(v0, q0, v1.setScalar(0.42 * smoothstep(k.star, 0, 0.3)));
        }
    }
    this.shields.end();
    this.stars.end();

    this.parcels.begin();
    for (let i = this.posts.length - 1; i >= 0; i--) {
      const p = this.posts[i];
      p.t += dt / 1.15;
      if (p.t >= 1) {
        this.posts.splice(i, 1);
        continue;
      }
      p.from.top(v1);
      p.to.top(v2);
      const e = smoothstep(p.t, 0, 1);
      v0.lerpVectors(v1, v2, e);
      v0.y += Math.sin(p.t * Math.PI) * 3.6 - 0.4;
      q0.setFromEuler(e0.set(0, Math.atan2(v2.x - v1.x, v2.z - v1.z), 0.35 * Math.sin(t * 18), 'YXZ'));
      q0.multiply(q1.setFromAxisAngle(X, 0.25));
      this.parcels.put(v0, q0, v1.set(1.05 + 0.12 * Math.sin(t * 30), 1.05, 1.05));
    }
    this.parcels.end();
  }

  /** Everything once, for the graphics card: what is hidden while the scene is prepared stutters later. */
  show(on: boolean): void {
    for (const f of [this.corks, this.traps, this.bombs, this.shots, this.balls, this.jelly, this.water, this.shields, this.stars, this.parcels]) f.mesh.visible = on;
    for (const m of [...this.tangles, ...this.balloons]) m.visible = on;
  }
}
