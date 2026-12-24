import * as THREE from 'three';
import { mergeVertices } from 'three/addons/utils/BufferGeometryUtils.js';
import type { SfxName } from '../engine/audio.ts';
import { clamp, ease, pick, rand } from '../engine/util.ts';
import { Bag, ball, cyl, pill, ring, taper, turned, type Paint } from '../figures/shapes.ts';
import type { ThrowId } from '../remote/protocol.ts';
import { FAR, Glass, HIGH, WIDE } from './glass.ts';
import type { Goo } from './goo.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THINGS THAT ARE THROWN AT THE TV. They come from the sofa, over the family's
//  heads, and hit the glass: the snowball breaks, the balloon bursts, the pie
//  sits there for a moment before its tin slides off, the egg runs, the sock
//  smells, and the duck bounces and joins the other ducks on the edge.
// ─────────────────────────────────────────────────────────────────────────────

const FLIGHT = 0.5;
const GRAVITY = 26;
/** The lower edge of the picture: something can stand on it. */
const EDGE = -HIGH / 2;
const CHERRY = 0.26;
const BALLOONS = ['#ff3b6b', '#2f9bff', '#ffd21f', '#35d07f', '#a66bff', '#ff8a1f'];

/** Something in the air, on the glass, or on its way down. False = it's gone. */
type Step = (dt: number) => boolean;
interface Duck {
  root: THREE.Group;
  x: number;
  age: number;
  /** Seconds till it hops (when another one has said quack). */
  hop: number;
  leave: number;
}

/** Something that sits on the glass: the wiper takes it. */
interface Stuck {
  thing: THREE.Object3D;
  off: boolean;
}

export interface Ears {
  play(name: SfxName, o?: { vol?: number; pitch?: number; delay?: number }): void;
  shake(amount: number): void;
}

const wet = (o: THREE.MeshPhysicalMaterialParameters = {}) => new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.18, ...o });
const dry = (o: THREE.MeshStandardMaterialParameters = {}) => new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, ...o });

export class Throws {
  readonly root = new THREE.Group();
  private readonly steps = new Set<Step>();
  private readonly models: Record<ThrowId, () => THREE.Group>;
  private readonly ducks: Duck[] = [];
  private readonly stuck = new Set<Stuck>();
  private readonly lump: THREE.BufferGeometry;
  private readonly snow = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 1, emissive: '#6a86c4', emissiveIntensity: 0.5 });
  private readonly gloss = wet();
  private readonly cloth = dry();
  private readonly tin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.34, metalness: 0.55, envMapIntensity: 1.6 });
  private readonly shell: THREE.BufferGeometry;
  private readonly scrap: THREE.BufferGeometry;
  private readonly drop = new THREE.SphereGeometry(1, 20, 14);
  private readonly water = dropMaterial();
  private readonly yolk = new THREE.MeshPhysicalMaterial({ color: '#ff9a08', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.06, sheen: 0.4 });
  private readonly berry = new THREE.MeshPhysicalMaterial({ color: '#c40a22', roughness: 0.12, clearcoat: 1 });

  constructor(
    private readonly glass: Glass,
    private readonly goo: Goo,
    private readonly ears: Ears,
  ) {
    this.lump = snowball();
    this.shell = new THREE.SphereGeometry(0.62, 14, 7, 0, 2.4, 0, 1.35);
    this.scrap = new THREE.PlaneGeometry(0.5, 0.34, 3, 2);
    const meshes = (bag: Bag) => {
      const list = bag.build((k) => (k === 'cloth' ? this.cloth : k === 'metal' ? this.tin : this.gloss));
      return () => {
        const g = new THREE.Group();
        for (const m of list) {
          const c = new THREE.Mesh(m.geometry, m.material);
          c.castShadow = true;
          g.add(c);
        }
        return g;
      };
    };
    const sock = meshes(sockShape());
    const duck = meshes(duckShape());
    const pie = meshes(pieShape());
    const egg = meshes(new Bag().add(ball(0.62, 26, 20), '#ecc9a2', [0, 0, 0], [0, 0, 0], [1, 1.32, 1], 'skin'));
    this.models = {
      sne: () => {
        const g = new THREE.Group();
        const m = new THREE.Mesh(this.lump, this.snow);
        m.scale.setScalar(0.78);
        m.castShadow = true;
        g.add(m);
        return g;
      },
      ballon: () => {
        const color = pick(BALLOONS);
        const g = new THREE.Group();
        const m = new THREE.Mesh(balloonShape(), new THREE.MeshPhysicalMaterial({ color, roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.05, transparent: true, opacity: 0.93 }));
        m.castShadow = true;
        g.add(m);
        g.userData.color = color;
        return g;
      },
      kage: pie,
      æg: egg,
      sok: sock,
      and: duck,
    };
    glass.scene.add(this.root);
  }

  get busy(): boolean {
    return this.steps.size > 0 || this.ducks.length > 0;
  }

  /** Something else has hit the glass. */
  jolt(amount: number): void {
    this.ears.shake(amount);
  }

  /** Compile everything, so the first snowball doesn't make the picture stutter. */
  async prepare(): Promise<void> {
    const all = new THREE.Group();
    for (const make of Object.values(this.models)) all.add(make());
    all.add(new THREE.Mesh(this.drop, this.water), new THREE.Mesh(this.drop, this.yolk), new THREE.Mesh(this.drop, this.berry));
    await this.glass.prepare(all);
  }

  /** Throw something at a place on the screen (0–1 from the top left). */
  throw(what: ThrowId, u: number, v: number): void {
    if (this.steps.size > 90) return;
    const to = Glass.at(clamp(u), clamp(v), 0.35);
    const from = new THREE.Vector3(to.x * 0.25 + rand(-3, 3), -4.6, FAR - 1.6);
    const thing = this.models[what]();
    const spin = new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9));
    if (what === 'kage') spin.set(0, 0, rand(-5, 5));
    if (what === 'ballon') spin.set(rand(-4, 4), rand(-3, 3), rand(-3, 3));
    this.root.add(thing);
    this.ears.play('whoosh', { pitch: rand(1.2, 1.5), vol: 0.45 });
    let t = 0;
    this.steps.add((dt) => {
      t += dt;
      const k = Math.min(1, t / FLIGHT);
      thing.position.lerpVectors(from, to, k);
      thing.position.y += Math.sin(k * Math.PI) * 1.5;
      thing.rotation.set(thing.rotation.x + spin.x * dt, thing.rotation.y + spin.y * dt, thing.rotation.z + spin.z * dt);
      if (what === 'ballon') {
        const w = Math.sin(t * 34) * 0.08;
        thing.scale.set(1 + w, 1 - w, 1 + w);
      }
      if (k < 1) return true;
      this.hit(what, thing, to);
      return false;
    });
  }

  private hit(what: ThrowId, thing: THREE.Group, at: THREE.Vector3): void {
    const { x, y } = at;
    const { ears, goo } = this;
    switch (what) {
      case 'sne':
        this.root.remove(thing);
        goo.splash('snow', x, y, rand(0.95, 1.15));
        ears.play('slap', { pitch: 0.75, vol: 0.9 });
        ears.play('crunch', { pitch: 1.1, vol: 0.5 });
        ears.shake(0.5);
        for (let i = 0; i < 12; i++) {
          const m = this.bit(this.lump, this.snow, at, 7, 1.6);
          m.scale.setScalar(rand(0.05, 0.2));
        }
        break;
      case 'ballon': {
        this.root.remove(thing);
        goo.splash('water', x, y, rand(1.05, 1.25));
        ears.play('pop', { pitch: 0.8 });
        ears.play('splash', { pitch: 1.15 });
        ears.shake(0.35);
        const skin = new THREE.MeshPhysicalMaterial({ color: thing.userData.color as string, roughness: 0.3, clearcoat: 0.6, side: THREE.DoubleSide });
        for (let i = 0; i < 8; i++) this.bit(this.scrap, skin, at, 9, 2.4).scale.setScalar(rand(0.5, 1.2));
        for (let i = 0; i < 22; i++) this.bit(this.drop, this.water, at, 9, 3.4).scale.setScalar(rand(0.04, 0.13));
        break;
      }
      case 'kage':
        this.pie(thing, at);
        break;
      case 'æg':
        this.egg(thing, at);
        break;
      case 'sok':
        this.sock(thing, at);
        break;
      case 'and':
        this.duck(thing, at);
        break;
    }
  }

  /** A small piece that flies off and falls. */
  private bit(geo: THREE.BufferGeometry, mat: THREE.Material, at: THREE.Vector3, speed: number, towards: number): THREE.Mesh {
    const m = new THREE.Mesh(geo, mat);
    m.position.copy(at);
    m.castShadow = true;
    const a = rand(0, Math.PI * 2);
    const v = new THREE.Vector3(Math.cos(a) * rand(0.2, 1) * speed, Math.sin(a) * rand(0.1, 0.9) * speed + 2, rand(0.3, 1) * towards);
    this.fall(m, v, new THREE.Vector3(rand(-9, 9), rand(-9, 9), rand(-9, 9)));
    return m;
  }
  private fall(m: THREE.Object3D, v: THREE.Vector3, spin: THREE.Vector3): void {
    this.root.add(m);
    this.steps.add((dt) => {
      v.y -= GRAVITY * dt;
      m.position.addScaledVector(v, dt);
      if (m.position.z < 0.1) {
        m.position.z = 0.1;
        v.z = Math.abs(v.z) * 0.3;
      }
      m.rotation.x += spin.x * dt;
      m.rotation.y += spin.y * dt;
      m.rotation.z += spin.z * dt;
      if (m.position.y > EDGE - 3) return true;
      this.root.remove(m);
      return false;
    });
  }

  private pie(thing: THREE.Group, at: THREE.Vector3): void {
    const { goo, ears } = this;
    const cherry = new THREE.Mesh(this.drop, this.berry);
    cherry.scale.setScalar(CHERRY);
    cherry.castShadow = true;
    cherry.visible = false;
    this.root.add(cherry);
    const berry = this.stick(cherry);
    const tin = this.stick(thing);
    const [cx, cy] = [rand(-0.4, 0.4), rand(0.1, 0.5)];
    goo.splash('cream', at.x, at.y, 1.12, (x, y) => cherry.position.set(x + cx, y + cy, 0.3));
    cherry.position.set(at.x + cx, at.y + cy, 0.3);
    ears.play('splat', { pitch: 0.85 });
    ears.play('squish', { pitch: 0.8, vol: 0.7 });
    ears.shake(0.8);
    let t = 0;
    let vy = 0;
    let gone = false;
    const turn = rand(-0.5, 0.5);
    thing.rotation.set(0, 0, thing.rotation.z % 6.28);
    this.steps.add((dt) => {
      t += dt;
      if (tin.off) gone = true;
      if (gone && berry.off) return false;
      // flat against the glass, then it lets go at the top and slides off
      const hit = Math.min(1, t / 0.12);
      if (!gone) {
        thing.scale.set(1 + Math.sin(hit * Math.PI) * 0.18, 1 + Math.sin(hit * Math.PI) * 0.18, 1 - 0.3 * Math.sin(hit * Math.PI));
        thing.position.z = 0.55;
      }
      const loose = clamp((t - 1.0) / 0.7);
      if (loose > 0) cherry.visible = true;
      if (loose > 0 && !gone) {
        vy += GRAVITY * dt * (0.16 + 0.9 * loose * loose);
        thing.position.y -= vy * dt;
        thing.position.z += loose * 0.9;
        thing.rotation.x = -loose * 0.9;
        thing.rotation.z += turn * dt * 2;
        if (loose < 0.1) ears.play('squeak', { pitch: 0.7, vol: 0.12 });
        if (thing.position.y < EDGE - 2.5) {
          gone = true;
          this.stuck.delete(tin);
          this.root.remove(thing);
          ears.play('clunk', { pitch: 1.5, vol: 0.4 });
        }
      }
      if (berry.off || (t < 13 && cherry.position.y > EDGE - 1)) return true;
      cherry.scale.multiplyScalar(Math.exp(-dt * 3));
      if (cherry.scale.x > 0.05) return true;
      this.root.remove(cherry, thing);
      this.stuck.delete(berry);
      this.stuck.delete(tin);
      return false;
    });
  }

  private egg(thing: THREE.Group, at: THREE.Vector3): void {
    const { goo, ears } = this;
    this.root.remove(thing);
    const yolk = new THREE.Mesh(this.drop, this.yolk);
    yolk.castShadow = true;
    this.root.add(yolk);
    const hold = this.stick(yolk);
    let [x, y, vy] = [at.x, at.y, 0];
    let low = at.y;
    goo.splash('egg', at.x, at.y, 1.15, (bx, by, b) => {
      x = bx;
      low = by;
      vy = b.vy;
    });
    ears.play('crunch', { pitch: 1.7, vol: 0.7 });
    ears.play('splat', { pitch: 1.25, vol: 0.8 });
    ears.shake(0.3);
    const skin = new THREE.MeshStandardMaterial({ color: '#ecc9a2', roughness: 0.7, side: THREE.DoubleSide });
    for (let i = 0; i < 6; i++) this.bit(this.shell, skin, at, 5, 2.2).scale.setScalar(rand(0.35, 1));
    let t = 0;
    this.steps.add((dt) => {
      if (hold.off) return false;
      t += dt;
      // the yolk is heavier than the white: it's always a little ahead, and hangs like a drop
      y += (low - 0.12 - vy * 0.5 - y) * (1 - Math.exp(-dt * 5));
      const pop = ease.outBack(clamp(t / 0.25));
      const sag = clamp(vy * 0.35) * 0.35;
      const end = clamp((9 - t) / 1.4);
      yolk.position.set(x, y, 0.12);
      yolk.scale.set(0.46 * (1 - sag * 0.4), 0.46 * (1 + sag), 0.24).multiplyScalar(Math.max(0.001, pop * end));
      if (t < 9 && y > EDGE - 1) return true;
      this.stuck.delete(hold);
      this.root.remove(yolk);
      return false;
    });
  }

  private sock(thing: THREE.Group, at: THREE.Vector3): void {
    const { ears } = this;
    ears.play('flap', { pitch: 0.7 });
    ears.play('slap', { pitch: 0.6, vol: 0.7 });
    ears.shake(0.25);
    const turn = rand(-0.7, 0.7);
    thing.rotation.set(0, 0, turn);
    const stink = this.stink(at.x, at.y);
    const hold = this.stick(thing);
    let t = 0;
    let vy = 0;
    this.steps.add((dt) => {
      if (hold.off) return stink(dt * 3);
      t += dt;
      const hit = Math.sin(clamp(t / 0.16) * Math.PI);
      thing.scale.set(1 + hit * 0.25, 1 + hit * 0.25, 0.55 - hit * 0.3 + clamp((t - 2) / 0.5) * 0.45);
      thing.position.z = 0.3;
      if (t > 1.7) {
        // it lets go at the top, hangs by the toe, and falls
        const loose = clamp((t - 1.7) / 0.9);
        thing.rotation.x = loose * 1.9;
        thing.position.z += Math.sin(loose * 1.6) * 0.9;
        thing.position.y -= loose < 1 ? dt * 0.35 : 0;
        if (loose >= 1) {
          vy += GRAVITY * dt;
          thing.position.y -= vy * dt;
          thing.rotation.z += dt * 2.4;
        }
      }
      const still = thing.position.y > EDGE - 3;
      if (!still) {
        this.root.remove(thing);
        this.stuck.delete(hold);
      }
      const smells = stink(dt);
      return still || smells;
    });
  }

  /** Green waves in the air, and two flies who like it. */
  private stink(x: number, y: number): (dt: number) => boolean {
    const group = new THREE.Group();
    group.position.set(x, y, 0.5);
    this.root.add(group);
    const waves = [-0.75, 0, 0.75].map((dx, i) => {
      const mat = new THREE.MeshBasicMaterial({ color: '#7ed321', transparent: true, opacity: 0, side: THREE.DoubleSide, depthWrite: false, toneMapped: false });
      const g = new THREE.PlaneGeometry(0.17, 2.1, 1, 22);
      const m = new THREE.Mesh(g, mat);
      m.position.set(dx, 0.7, 0);
      group.add(m);
      return { m, g, mat, base: Float32Array.from(g.attributes.position.array), phase: i * 1.7 };
    });
    const fly = new THREE.MeshStandardMaterial({ color: '#16181c', roughness: 0.4 });
    const wing = new THREE.MeshBasicMaterial({ color: '#cfe6ff', transparent: true, opacity: 0.55, side: THREE.DoubleSide });
    const flies = [0, 1].map((i) => {
      const f = new THREE.Group();
      const body = new THREE.Mesh(this.drop, fly);
      body.scale.set(0.09, 0.09, 0.13);
      body.castShadow = true;
      const wings = [-1, 1].map((s) => {
        const w = new THREE.Mesh(this.scrap, wing);
        w.scale.set(0.34, 0.4, 1);
        w.position.set(s * 0.12, 0.06, 0);
        f.add(w);
        return w;
      });
      f.add(body);
      group.add(f);
      return { f, wings, phase: i * 2.6 };
    });
    let t = 0;
    return (dt) => {
      t += dt;
      const k = clamp((t - 0.3) / 0.5) * clamp((7.5 - t) / 1.2);
      for (const w of waves) {
        const p = w.g.attributes.position;
        for (let i = 0; i < p.count; i++) {
          const h = w.base[i * 3 + 1];
          p.setX(i, w.base[i * 3] * (1 - Math.abs(h) * 0.5) + Math.sin(h * 3.4 - t * 5 + w.phase) * 0.17);
        }
        p.needsUpdate = true;
        w.mat.opacity = k * (0.55 + 0.2 * Math.sin(t * 3 + w.phase));
        w.m.position.y = 0.9 + ((t * 0.35 + w.phase * 0.2) % 0.7);
      }
      flies.forEach(({ f, wings, phase }, i) => {
        const a = t * (2.6 + i * 0.7) + phase;
        const far = 1.4 + 6 * (1 - k);
        f.position.set(Math.cos(a) * far + Math.sin(a * 2.3) * 0.3, 0.7 + Math.sin(a * 1.4) * 0.8 * far * 0.7, 0.7 + Math.sin(a * 1.9) * 0.4);
        f.rotation.z = Math.sin(a * 3) * 0.5;
        for (const [s, w] of wings.entries()) w.rotation.y = (s ? -1 : 1) * (0.5 + 0.7 * Math.sin(t * 90));
      });
      if (t < 7.5) return true;
      this.root.remove(group);
      for (const w of waves) {
        w.g.dispose();
        w.mat.dispose();
      }
      fly.dispose();
      wing.dispose();
      return false;
    };
  }

  private duck(thing: THREE.Group, at: THREE.Vector3): void {
    const { ears } = this;
    ears.play('squeak', { pitch: 1.3 });
    ears.play('boing', { pitch: 1.4, vol: 0.6 });
    ears.shake(0.2);
    // a free place on the edge, as near as possible
    const want = THREE.MathUtils.clamp(at.x, -WIDE / 2 + 1, WIDE / 2 - 1);
    let x = want;
    for (let i = 1; i < 26 && this.ducks.some((d) => Math.abs(d.x - x) < 1.35); i++) x = want + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * 0.7;
    x = THREE.MathUtils.clamp(x, -WIDE / 2 + 0.9, WIDE / 2 - 0.9);
    const spot: Duck = { root: thing, x, age: 0, hop: 0, leave: rand(22, 30) };
    this.ducks.push(spot);
    const land = EDGE + 0.62;
    const [y0, z0] = [at.y, at.z];
    const up = 5;
    // off the glass, over, and down on the edge
    const T = (up + Math.sqrt(up * up + 2 * GRAVITY * Math.max(0.5, y0 - land))) / GRAVITY;
    const spin = rand(-1, 1) > 0 ? 1 : -1;
    let t = 0;
    this.steps.add((dt) => {
      t += dt;
      const k = Math.min(1, t / T);
      thing.position.set(THREE.MathUtils.lerp(at.x, x, k), Math.max(land, y0 + up * t - (GRAVITY * t * t) / 2), z0 + Math.sin(k * Math.PI) * 2.6 + 0.6 * k);
      thing.rotation.set((1 - k) * spin * 7, (1 - k) * 3, 0);
      const flat = 1 - 0.35 * Math.max(0, 1 - t / 0.1);
      thing.scale.set(2 - flat, 2 - flat, flat);
      if (k < 1) return true;
      thing.rotation.set(0, rand(-0.35, 0.35), 0);
      thing.scale.setScalar(1);
      ears.play('quack', { pitch: rand(1.15, 1.5) });
      // all the others say hello
      for (const d of this.ducks) if (d !== spot) d.hop = 0.12 + Math.abs(d.x - x) * 0.05;
      spot.age = 0.001;
      return false;
    });
  }

  private rows(dt: number): void {
    for (const d of [...this.ducks]) {
      if (!d.age) continue; // (still in the air)
      d.age += dt;
      const { root } = d;
      if (d.hop > 0) {
        d.hop -= dt;
        if (d.hop <= 0) {
          root.userData.jump = 0.0001;
          this.ears.play('quack', { pitch: rand(1.3, 1.8), vol: 0.35 });
        }
      }
      let y = EDGE + 0.62;
      let squash = Math.exp(-d.age * 7) * 0.4 * Math.cos(d.age * 26);
      if (root.userData.jump) {
        root.userData.jump += dt;
        const j = clamp((root.userData.jump as number) / 0.34);
        y += Math.sin(j * Math.PI) * 0.7;
        if (j >= 1) root.userData.jump = 0;
      }
      if (d.age > d.leave) {
        // enough for today
        const k = (d.age - d.leave) / 0.8;
        y += Math.sin(Math.min(1, k * 1.4) * Math.PI) * 0.8 - Math.max(0, k - 0.5) ** 2 * 22;
        root.position.z += dt * 2.2;
        root.rotation.x += dt * 2.2;
        squash = 0;
        if (y < EDGE - 3) {
          this.root.remove(root);
          this.ducks.splice(this.ducks.indexOf(d), 1);
          continue;
        }
      } else root.rotation.z = Math.sin(d.age * 2.1 + d.x) * 0.05;
      root.position.y = y - squash * 0.3;
      root.scale.set(1 + squash * 0.5, 1 - squash, 1 + squash * 0.5);
    }
  }

  /** This is stuck to the glass until the wiper reaches it (then `off` is true, and it's on its way down by itself). */
  private stick(thing: THREE.Object3D): Stuck {
    const s: Stuck = { thing, off: false };
    this.stuck.add(s);
    return s;
  }

  /** The window wiper comes past: whoever stands on the edge jumps for their life. */
  wipe(x: number): void {
    for (const s of [...this.stuck]) {
      if (s.thing.position.x > x) continue;
      this.stuck.delete(s);
      s.off = true;
      s.thing.visible = true;
      this.fall(s.thing, new THREE.Vector3(rand(3, 7), rand(1, 4), rand(2, 4)), new THREE.Vector3(rand(-6, 6), rand(-6, 6), rand(-9, -3)));
      this.ears.play('plop', { pitch: rand(0.8, 1.3), vol: 0.5 });
    }
    for (const d of this.ducks) if (d.age && d.root.position.x < x && d.age < d.leave) {
      d.age = d.leave;
      this.ears.play('quack', { pitch: rand(1.6, 2), vol: 0.5 });
    }
  }
  clear(): void {
    this.steps.clear();
    this.stuck.clear();
    this.ducks.length = 0;
    this.root.clear();
  }

  update(dt: number): void {
    for (const s of [...this.steps]) if (!s(dt)) this.steps.delete(s);
    this.rows(dt);
  }
}

// ── the models ──

/** Pressed snow: lumps, crumbs, and blue shade in the hollows. */
function snowball(): THREE.BufferGeometry {
  const raw = new THREE.IcosahedronGeometry(1, 26);
  raw.deleteAttribute('uv');
  raw.deleteAttribute('normal');
  const g = mergeVertices(raw, 1e-4);
  const p = g.attributes.position as THREE.BufferAttribute;
  const v = new THREE.Vector3();
  const c = new THREE.Color();
  const [shade, white] = [new THREE.Color('#7f9fe0'), new THREE.Color('#ffffff')];
  const colors = new Float32Array(p.count * 3);
  // lumps of all sizes, the way hands have pressed them
  const lumps = [[30, 5, 18, 0.13], [90, 30, 90, 0.055], [260, 160, 420, 0.026]].flatMap(([n, w0, w1, h]) =>
    [...Array(n)].map(() => ({ d: new THREE.Vector3().randomDirection(), w: rand(w0, w1), h: rand(-1, 1) * h })),
  );
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).normalize();
    let h = 0;
    for (const b of lumps) {
      const near = (v.dot(b.d) - 1) * b.w;
      if (near > -6) h += b.h * Math.exp(near);
    }
    h += rand(-0.007, 0.007);
    c.copy(shade).lerp(white, clamp(0.86 + h * 4.2));
    colors.set([c.r, c.g, c.b], i * 3);
    v.multiplyScalar(1 + h);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  return g;
}

/** A drop in the air: dark at the top, light at the bottom, and a glint (it turns the room upside down). */
function dropMaterial(): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    name: 'Drop', transparent: true, depthWrite: false,
    vertexShader: /* glsl */ `
      varying vec3 vN;
      void main() {
        vN = normalize(mat3(modelViewMatrix) * normal);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      varying vec3 vN;
      void main() {
        vec3 n = normalize(vN);
        float rim = 1.0 - max(n.z, 0.0);
        vec3 c = mix(vec3(0.9, 0.96, 1.0), vec3(0.04, 0.08, 0.16), smoothstep(-0.35, 0.45, n.y));
        float a = 0.06 + 0.72 * smoothstep(0.25, 0.95, rim);
        float glint = smoothstep(0.93, 0.965, dot(n, normalize(vec3(-0.45, 0.62, 0.66))));
        gl_FragColor = vec4(mix(c, vec3(1.0), glint), max(a, glint));
      }`,
  });
}

function balloonShape(): THREE.BufferGeometry {
  return (balloon ??= turned([[0, 0.8], [0.3, 0.74], [0.56, 0.5], [0.66, 0.16], [0.6, -0.2], [0.4, -0.55], [0.17, -0.8], [0.07, -0.88], [0.13, -0.97], [0.0, -0.98]], 30));
}
let balloon: THREE.BufferGeometry | null = null;

function pieShape(): Bag {
  const bag = new Bag();
  const crust: Paint = (_x, _y, z, c) => c.set(Math.sin(z * 40) > 0 ? '#c98a4a' : '#d9a05c');
  // lies with its back to the family (+z is the bottom of the tin)
  bag.add(turned([[1.32, -0.02], [1.42, 0.0], [1.15, 0.36], [1.1, 0.4], [0.0, 0.42]], 44), '#eef2f8', [0, 0, 0], [Math.PI / 2, 0, 0], 1, 'metal');
  for (let i = 0; i < 22; i++) {
    const a = (i / 22) * Math.PI * 2;
    bag.add(ball(0.17, 10, 8), crust, [Math.cos(a) * 1.25, Math.sin(a) * 1.25, -0.05]);
  }
  bag.add(ball(1.1, 26, 16), '#fff8ec', [0, 0, -0.2], [0, 0, 0], [1, 1, 0.45], 'skin');
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    bag.add(ball(0.3, 12, 9), '#fffaf0', [Math.cos(a) * 0.75, Math.sin(a) * 0.75, -0.4], [0, 0, 0], [1, 1, 0.8], 'skin');
  }
  return bag;
}

function sockShape(): Bag {
  const bag = new Bag();
  const [a, b] = pick([['#e8474c', '#fff4e0'], ['#2f7de0', '#ffe27a'], ['#6b4fd8', '#9df0c8']]);
  const paint: Paint = (x, y, _z, c) => {
    if (x > 1.05 || (x > -0.55 && x < 0.18 && y < -0.32)) c.set('#4a4f63');
    else c.set(Math.floor((y > -0.25 ? y : -0.25 - x) * 3.6 + 40) % 2 ? a : b);
  };
  bag.add(taper([[0, 1.55, 0], [0, 0.9, 0], [0, 0.25, 0], [0.12, -0.3, 0], [0.62, -0.5, 0], [1.15, -0.5, 0], [1.5, -0.47, 0]], [0.44, 0.42, 0.43, 0.47, 0.42, 0.38, 0.16], 18, 44), paint);
  bag.add(ring(0.43, 0.075, 26, 10), '#4a4f63', [0, 1.52, 0], [Math.PI / 2, 0, 0]);
  // the hole, and the toe that wonders what's going on outside
  bag.add(pill(0.12, 0.12), '#f2b48c', [1.42, -0.3, 0.2], [0.5, 0, -0.9], 1, 'skin');
  return bag;
}

/** A rubber duck, looking at you (+z). About 2 units tall. */
export function duckShape(): Bag {
  const bag = new Bag();
  const yellow: Paint = (_x, y, _z, c) => c.set('#ffcf1a').lerp(new THREE.Color('#ff9d0a'), clamp(-y * 0.8 + 0.1) * 0.6);
  bag.add(ball(0.72, 28, 20), yellow, [0, 0, -0.08], [0, 0, 0], [0.95, 0.8, 1.15], 'skin');
  bag.add(ball(0.26, 16, 12), yellow, [0, 0.36, -0.82], [0.7, 0, 0], [0.8, 0.6, 1.4], 'skin');
  bag.add(ball(0.48, 26, 20), yellow, [0, 0.86, 0.22], [0, 0, 0], 1, 'skin');
  for (const s of [-1, 1]) {
    bag.add(ball(0.36, 18, 12), yellow, [s * 0.6, 0.06, -0.1], [0.25, 0, s * 0.2], [0.35, 0.65, 1.1], 'skin');
    bag.add(ball(0.1, 14, 10), '#101218', [s * 0.21, 0.98, 0.6], [0, 0, 0], [0.8, 1.1, 0.7], 'skin');
    bag.add(ball(0.035, 8, 6), '#ffffff', [s * 0.21 + 0.03, 1.03, 0.68], [0, 0, 0], 1, 'skin');
  }
  bag.add(ball(0.22, 18, 12), '#ff7a12', [0, 0.82, 0.68], [0.1, 0, 0], [1.15, 0.34, 1.2], 'skin');
  bag.add(ball(0.18, 16, 10), '#e8590c', [0, 0.74, 0.66], [0.25, 0, 0], [1.05, 0.25, 1.05], 'skin');
  // a small captain's cap would be too much. A curl isn't
  bag.add(cyl(0.05, 0.02, 0.28, 8), yellow, [0, 1.4, 0.16], [-0.5, 0, 0.2], 1, 'skin');
  return bag;
}
