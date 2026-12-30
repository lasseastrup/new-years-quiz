import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { turned } from '../../figures/shapes.ts';
import { canvasTex } from '../../games/kit.ts';
import type { Bite, Cod } from './cod.ts';
import type { Swimmer } from './swimmer.ts';
import { sand, SIDE, TOP, type Big, type Tank } from './tank.ts';
import { BOTTLE_UP, MOUTH, PLANE, sweets, TOWER, type Bottle, type Tower } from './things.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT ONE CAN DO DOWN HERE. Nothing counts, nothing has to be done in time, and
//  nothing can go wrong:
//
//    · pieces of cake sink through the water. Whoever eats them gets rounder
//      (and the cod is there first, if nobody watches it)
//    · five jellyfish that each hold a note
//    · a beach ball that weighs nothing
//    · bubbles big enough to catch somebody in
//    · the cork in the bottle, and the bell in the tower
//
//  Everything exists from the beginning and is used over and over again.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const { clamp, lerp, smoothstep } = THREE.MathUtils;

export type Play = (name: 'pop' | 'plop' | 'chime' | 'bell' | 'gnaw' | 'boing' | 'splash' | 'whoosh' | 'bump' | 'quack', vol: number, pitch?: number, gap?: number) => void;

interface Crumb extends Bite {
  o: THREE.Group;
  /** 'off' = waiting for its turn. */
  mode: 'off' | 'sink' | 'lie' | 'gone';
  t: number;
  k: number;
  sway: number;
}
interface Jelly {
  home: THREE.Vector2;
  pos: THREE.Vector3;
  vel: THREE.Vector2;
  beat: number;
  lit: number;
  /** Nobody can play it so quickly that it gets on one's nerves. */
  rest: number;
  note: number;
}
interface Held {
  b: Big;
  by: Swimmer;
}
interface Free {
  b: Big;
  by: Swimmer;
  age: number;
  vx: number;
  vy: number;
  who: Swimmer | null;
  life: number;
}

/** Five notes that sound well together, whoever touches them. */
const NOTES = [1, 1.2, 1.5, 1.8, 2.4];
const JELLY = ['#ff8ad8', '#ffb45c', '#8dffb0', '#7fd6ff', '#c9a0ff'];
/** Where the beach ball likes to be. */
const BALL = 6.3;

export class Toys {
  private readonly crumbs: Crumb[];
  private next = 14;
  private readonly jellies: Jelly[] = [];
  private readonly bells: THREE.InstancedMesh;
  private readonly glow: THREE.InstancedBufferAttribute;
  private readonly ball: { o: THREE.Mesh; pos: THREE.Vector3; vel: THREE.Vector2; spin: THREE.Vector2; r: number };
  private readonly held: Held[] = [];
  private readonly free: Free[] = [];
  private cork = { k: 0, t: 0, stream: 0 };
  private gate = 0;
  private readonly o = new THREE.Object3D();
  private readonly v = new THREE.Vector3();

  constructor(
    private readonly tank: Tank,
    private readonly bottle: Bottle,
    private readonly tower: Tower,
    private readonly play: Play,
  ) {
    this.crumbs = sweets(tank).map((o) => {
      o.visible = false;
      tank.root.add(o);
      return { o, x: 0, y: 0, z: 0, mode: 'off', t: 0, k: 1, sway: Math.random() * 6 };
    });

    // ── jellyfish: a bell that beats, with thin threads under it ──
    const bell = turned([[0, 0.5], [0.24, 0.46], [0.42, 0.32], [0.5, 0.1], [0.47, -0.02], [0.4, 0.04], [0.3, 0.2], [0, 0.32]], 30).toNonIndexed();
    const threads: number[] = [];
    for (let k = 0; k < 9; k++) {
      const a = (k / 9) * PI * 2;
      const [x, z] = [Math.cos(a) * 0.34, Math.sin(a) * 0.34];
      const [dx, dz] = [-Math.sin(a) * 0.028, Math.cos(a) * 0.028];
      for (let i = 0; i < 8; i++) {
        const [y0, y1] = [0.04 - i * 0.13, 0.04 - (i + 1) * 0.13];
        const [w0, w1] = [1 - i / 8.5, 1 - (i + 1) / 8.5];
        threads.push(x - dx * w0, y0, z - dz * w0, x + dx * w0, y0, z + dz * w0, x - dx * w1, y1, z - dz * w1, x + dx * w0, y0, z + dz * w0, x + dx * w1, y1, z + dz * w1, x - dx * w1, y1, z - dz * w1);
      }
    }
    const pos = new Float32Array([...(bell.attributes.position.array as Float32Array), ...threads]);
    const nor = new Float32Array(pos.length);
    nor.set(bell.attributes.normal.array as Float32Array);
    for (let i = bell.attributes.position.count * 3; i < nor.length; i += 3) nor[i + 2] = 1;
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    g.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
    bell.dispose();
    const n = JELLY.length;
    this.glow = new THREE.InstancedBufferAttribute(new Float32Array(n * 2), 2).setUsage(THREE.DynamicDrawUsage);
    g.setAttribute('state', this.glow);
    const m = new THREE.ShaderMaterial({
      name: 'Jelly',
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      uniforms: { uNight: tank.night },
      vertexShader: /* glsl */ `
        attribute vec2 state; varying vec3 vN; varying vec3 vV; varying vec3 vC; varying float vY; varying float vLit;
        void main() {
          vec3 p = position;
          float beat = state.x;
          float squeeze = 0.13 * sin(beat);
          float low = smoothstep(0.5, 0.0, p.y);
          p.xz *= 1.0 - squeeze * low * 1.5;
          p.y *= 1.0 + squeeze * 0.9;
          if (p.y < -0.03) {
            float d = -p.y;
            p.x += sin(beat - d * 3.4 + position.z * 5.0) * 0.12 * d;
            p.z += cos(beat * 0.8 - d * 3.0 + position.x * 5.0) * 0.1 * d;
          }
          vec4 w = modelMatrix * instanceMatrix * vec4(p, 1.0);
          vN = normalize(mat3(modelMatrix) * mat3(instanceMatrix) * normal);
          vV = normalize(cameraPosition - w.xyz);
          vC = instanceColor; vY = position.y; vLit = state.y;
          gl_Position = projectionMatrix * viewMatrix * w;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uNight; varying vec3 vN; varying vec3 vV; varying vec3 vC; varying float vY; varying float vLit;
        void main() {
          float f = pow(max(0.0, 1.0 - abs(dot(normalize(vN), normalize(vV)))), 1.7);
          float thread = 1.0 - smoothstep(-0.06, 0.0, vY);
          float glow = 0.8 + 0.75 * uNight + 1.3 * vLit;
          vec3 c = mix(vC, vec3(1.0), 0.45 * f * (1.0 - thread)) * (0.55 + 0.75 * f) * glow;
          float a = mix(0.34 + 0.6 * f, 0.6 * (1.0 + vY * 0.8), thread) * (0.86 + 0.14 * vLit);
          gl_FragColor = vec4(c, clamp(a, 0.0, 1.0));
        }`,
    });
    this.bells = new THREE.InstancedMesh(g, m, n);
    this.bells.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.bells.frustumCulled = false;
    this.bells.renderOrder = 5;
    JELLY.forEach((c, i) => {
      this.bells.setColorAt(i, new THREE.Color(c));
      // (above the flags, so that they don't hang in front of anything one wants to read)
      const home = new THREE.Vector2(-5.1 + i * 2.62, 6.25 + [0.15, -0.15, 0.2, -0.15, 0.15][i]);
      this.jellies.push({ home, pos: new THREE.Vector3(home.x, home.y, PLANE - 0.5), vel: new THREE.Vector2(), beat: i * 1.7, lit: 0, rest: 0, note: NOTES[i] });
    });
    tank.root.add(this.bells);

    // ── the beach ball ──
    const skin = canvasTex(512, 256, (c, w, h) => {
      const colors = ['#ff4763', '#fff6e6', '#ffc93a', '#fff6e6', '#25a8ff', '#fff6e6'];
      colors.forEach((k, i) => {
        c.fillStyle = k;
        c.fillRect((i / 6) * w, 0, w / 6 + 1, h);
      });
      c.fillStyle = '#fff6e6';
      c.fillRect(0, 0, w, h * 0.09);
      c.fillRect(0, h * 0.91, w, h * 0.09);
    });
    const r = 0.66;
    const o = new THREE.Mesh(new THREE.SphereGeometry(r, 36, 26), new THREE.MeshPhysicalMaterial({ map: skin, roughness: 0.3, clearcoat: 0.8, clearcoatRoughness: 0.15, emissive: '#ffffff', emissiveMap: skin, emissiveIntensity: 0.1 }));
    o.castShadow = o.receiveShadow = true;
    this.ball = { o, pos: o.position.set(BALL, 1.6, PLANE), vel: new THREE.Vector2(0.1, 0.3), spin: new THREE.Vector2(), r };
    tank.root.add(o);
  }

  // ───────────────────────────── bubbles ─────────────────────────────

  /** Somebody begins to blow (and goes on for as long as the button is held). */
  blow(by: Swimmer): void {
    if (by.caught || by.door > 0.3 || this.held.some((h) => h.by === by)) return;
    const b = this.tank.bubbles.big.find((q) => q.r === 0 && !this.held.some((h) => h.b === q) && !this.free.some((f) => f.b === q));
    if (!b) return;
    b.r = 0.1;
    b.x = by.mouthX();
    b.y = by.mouthY();
    b.z = by.pos.z + 0.3;
    this.held.push({ b, by });
  }
  /** … and lets go of it. */
  release(by: Swimmer): void {
    const i = this.held.findIndex((h) => h.by === by);
    if (i < 0) return;
    const [{ b }] = this.held.splice(i, 1);
    this.free.push({ b, by, age: 0, vx: by.vel.x * 0.35 + by.nose.x * 1.1, vy: by.vel.y * 0.3 + by.nose.y * 0.8 + 0.2, who: null, life: 9 + b.r * 6 });
    this.play('plop', 0.22 + b.r * 0.2, 1.7 - b.r * 0.9);
  }
  /** Burst, and let out whoever is in it. */
  private burst(f: Free): void {
    const { b } = f;
    if (f.who) f.who.caught = null;
    this.tank.bubbles.puff(b.x, b.y, b.z, 5 + Math.round(b.r * 9), b.r, 0.08, 0.7);
    this.play('pop', 0.2 + b.r * 0.12, 1.5 - b.r * 0.6);
    b.r = 0;
    this.free.splice(this.free.indexOf(f), 1);
  }
  /** Whoever dashes gets out at once. */
  escape(who: Swimmer): void {
    const f = this.free.find((q) => q.who === who);
    if (f) this.burst(f);
  }
  /** Somebody is leaving, or changing: nothing may point at them any more. */
  forget(who: Swimmer): void {
    this.release(who);
    for (const f of [...this.free]) if (f.who === who) this.burst(f);
  }

  private bubbles(dt: number, fish: readonly Swimmer[], cod: Cod): void {
    for (const h of this.held) {
      const { b, by } = h;
      b.r = Math.min(0.98, b.r + dt * (0.72 - b.r * 0.42));
      const k = 1 - Math.exp(-dt * 16);
      b.x += (by.mouthX() + by.nose.x * b.r * 0.9 - b.x) * k;
      b.y += (by.mouthY() + by.nose.y * b.r * 0.9 + 0.05 - b.y) * k;
      b.z = by.pos.z + 0.3;
    }
    for (const f of [...this.free]) {
      const { b } = f;
      f.age += dt;
      f.life -= dt;
      const slow = Math.exp(-dt * 1.4);
      f.vx = (f.vx + Math.sin(f.age * 1.7 + b.z * 9) * 0.35 * dt) * slow;
      f.vy += ((f.who ? 0.95 : 0.34 + (1 - b.r) * 0.3) - f.vy) * (1 - Math.exp(-dt * 1.1));
      b.x += f.vx * dt;
      b.y += f.vy * dt;
      if (Math.abs(b.x) > SIDE + 0.6) f.vx *= -0.6;
      if (f.who) {
        // it has to be big enough for the hat as well
        b.r += (1.36 * (0.9 + 0.1 * f.who.fat) - b.r) * (1 - Math.exp(-dt * 6));
        b.z = f.who.pos.z + 0.2;
        // (kicking helps a little)
        f.vx += f.who.vel.x * dt * 1.6;
        if (f.age > 4.6) this.burst(f);
      } else if (b.r > 0.42) {
        for (const w of fish) {
          if (w.caught || w.door > 0.2 || (w === f.by && f.age < 1.1)) continue;
          if (Math.hypot(w.pos.x - b.x, w.pos.y - b.y) > b.r * 0.72 + 0.32) continue;
          if (w.rush > 0.3) this.burst(f);
          else {
            f.who = w;
            f.age = 0;
            w.caught = b;
            w.knock(0, 0.8);
            this.play('plop', 0.35, 0.75);
          }
          break;
        }
      }
      if (b.r > 0 && !f.who && (f.life < 0 || cod.touch(b.x, b.y, b.r * 0.4, this.v) > 0.2)) this.burst(f);
      if (b.r > 0 && b.y > (f.who ? 9.3 : TOP - 2.2)) this.burst(f);
    }
    // two that meet push each other away
    for (const p of this.free) for (const q of this.free) {
      if (p === q) continue;
      const [dx, dy] = [p.b.x - q.b.x, p.b.y - q.b.y];
      const d = Math.hypot(dx, dy);
      const gap = p.b.r + q.b.r;
      if (d < gap && d > 0.01) {
        p.vx += (dx / d) * (gap - d) * dt * 9;
        p.vy += (dy / d) * (gap - d) * dt * 9;
      }
    }
  }

  // ───────────────────────────── cake ─────────────────────────────

  /** A piece of cake falls from above. */
  drop(x = lerp(-6.2, 6.4, Math.random())): void {
    const off = this.crumbs.filter((c) => c.mode === 'off');
    if (!off.length) return;
    const c = off[Math.floor(Math.random() * off.length)];
    Object.assign(c, { mode: 'sink', x, y: TOP + 0.3, z: PLANE - 0.1, t: 0, k: 1 });
    c.o.visible = true;
    this.tank.bubbles.puff(x, TOP - 0.8, PLANE, 8, 0.4, 0.08, 0.1);
    this.play('plop', 0.3, 0.8);
  }
  private cake(dt: number, fish: readonly Swimmer[], cod: Cod): void {
    this.next -= dt;
    if (this.next <= 0) {
      const some = fish.some((f) => f.idle < 20);
      this.next = some ? 8 + Math.random() * 8 : 26 + Math.random() * 24;
      this.drop();
    }
    for (const c of this.crumbs) {
      if (c.mode === 'off') continue;
      c.t += dt;
      const low = sand(c.x, c.z) + 0.24;
      if (c.mode === 'sink') {
        c.y -= dt * (c.y > TOP - 1.4 ? 1.5 : 0.62);
        c.x += Math.sin(c.t * 1.25 + c.sway) * 0.42 * dt;
        if (c.y <= low) {
          c.y = low;
          c.mode = 'lie';
          c.t = 0;
          this.tank.bubbles.puff(c.x, c.y, c.z, 3, 0.2, 0.05, 0.4);
        }
      } else if (c.mode === 'lie') {
        if (c.t > 26) c.mode = 'gone';
      } else {
        c.k -= dt * (c.t < 9 ? 6 : 1.4);
        if (c.k <= 0) {
          c.mode = 'off';
          c.o.visible = false;
          if (cod.wants === c) cod.smell(null);
          continue;
        }
      }
      const roll = c.mode === 'sink' ? c.t : 0;
      c.o.position.set(c.x, c.y, c.z);
      c.o.rotation.set(0.35 * Math.sin(roll * 0.9 + c.sway), c.sway + roll * 0.5, 0.45 * Math.sin(roll * 1.25 + c.sway + 1));
      c.o.scale.setScalar(1.25 * Math.max(0.001, c.k));
      if (c.mode === 'gone') continue;
      for (const f of fish) {
        if (f.door > 0.2 || f.caught) continue;
        if (Math.hypot(f.mouthX() - c.x, f.mouthY() - c.y) > 0.62 && Math.hypot(f.pos.x - c.x, f.pos.y - c.y) > 0.66) continue;
        this.eaten(c);
        f.eat();
        this.play('gnaw', 0.4, 1.2);
        break;
      }
      if (c.mode === 'gone' as Crumb['mode']) continue;
      // the cod has seen it as well
      if (cod.wants === c) {
        if (cod.mouth.distanceTo(this.v.set(c.x, c.y, c.z)) < 0.95) {
          this.eaten(c);
          cod.gulp();
        }
      } else if (!cod.wants && c.mode === 'sink' && c.t > 1.6 && c.y > 5.6 && c.y < 10.4 && Math.random() < dt * (fish.length ? 0.16 : 0.6)) cod.smell(c);
    }
  }
  private eaten(c: Crumb): void {
    c.mode = 'gone';
    c.t = 0;
    this.tank.bubbles.puff(c.x, c.y, c.z + 0.3, 5, 0.3, 0.06, 0.5);
  }

  // ───────────────────────────── jellyfish, the ball, the cork, the bell ─────────────────────────────

  private hang(dt: number, fish: readonly Swimmer[]): void {
    const { o, bells, glow } = this;
    this.jellies.forEach((j, i) => {
      const was = Math.sin(j.beat);
      j.beat = (j.beat + dt * (1.5 + 1.5 * j.lit)) % (PI * 2);
      const now = Math.sin(j.beat);
      // each beat carries it upwards, and then it sinks again
      j.vel.y += (Math.max(0, now - was) * 1.1 - 0.12 * dt * 3) * 0.5 + (j.home.y - j.pos.y) * dt * 0.5;
      j.vel.x += (j.home.x + 0.5 * Math.sin(this.tank.t * 0.13 + i * 2) - j.pos.x) * dt * 0.5;
      j.vel.multiplyScalar(Math.exp(-dt * 0.9));
      j.pos.x += j.vel.x * dt;
      j.pos.y += j.vel.y * dt;
      j.lit = Math.max(0, j.lit - dt * 0.75);
      j.rest = Math.max(0, j.rest - dt);
      for (const f of fish) {
        if (f.door > 0.2 || f.caught) continue;
        const [dx, dy] = [j.pos.x - f.pos.x, j.pos.y - f.pos.y];
        const d = Math.hypot(dx, dy);
        if (d > 1.0 || d < 0.001) continue;
        j.vel.x += (dx / d) * dt * 9;
        j.vel.y += (dy / d) * dt * 9;
        if (j.rest > 0) continue;
        j.rest = 0.7;
        j.lit = 1;
        this.play('chime', 0.5, j.note);
      }
      o.position.copy(j.pos);
      o.rotation.set(0.1 * j.vel.y, i, -0.25 * j.vel.x);
      o.scale.setScalar(0.92);
      o.updateMatrix();
      bells.setMatrixAt(i, o.matrix);
      glow.setXY(i, j.beat, j.lit);
    });
    bells.instanceMatrix.needsUpdate = true;
    glow.needsUpdate = true;
  }

  private bounce(dt: number, fish: readonly Swimmer[], cod: Cod): void {
    const b = this.ball;
    const { pos, vel, r } = b;
    for (const f of fish) {
      if (f.door > 0.2) continue;
      const [dx, dy] = [pos.x - f.pos.x, pos.y - f.pos.y];
      const d = Math.hypot(dx, dy);
      const gap = r + f.radius * 0.86;
      if (d >= gap || d < 0.001) continue;
      const [nx, ny] = [dx / d, dy / d];
      const hit = Math.max(0, (f.vel.x - vel.x) * nx + (f.vel.y - vel.y) * ny);
      vel.x += nx * hit * 1.45;
      vel.y += ny * hit * 1.45;
      f.vel.x -= nx * hit * 0.35;
      f.vel.y -= ny * hit * 0.35;
      pos.x += nx * (gap - d);
      pos.y += ny * (gap - d);
      if (hit > 1.4) this.play('boing', Math.min(0.42, hit * 0.07), 1.25, 0.25);
    }
    const near = cod.touch(pos.x, pos.y, r, this.v);
    if (near > 0) {
      vel.x += this.v.x * near * dt * 24;
      vel.y += this.v.y * near * dt * 24;
      const hard = vel.length();
      if (hard > 4.4) cod.push(-this.v.x, -this.v.y, 0.55);
    }
    this.solid(pos, r, vel, 0.75);
    // it would rather be a little above the ground, and never lies quite still. (When nobody
    // plays with it, it drifts away from the letters again, so that they can be read)
    vel.y += (1.9 + 0.6 * Math.sin(this.tank.t * 0.23) - pos.y) * 0.1 * dt;
    vel.x += clamp((BALL - pos.x) * 0.05 + 0.05 * Math.sin(this.tank.t * 0.17), -0.2, 0.2) * dt;
    vel.multiplyScalar(Math.exp(-dt * 0.62));
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;
    const low = sand(pos.x, pos.z) + r;
    if (pos.x < -SIDE - 0.2 || pos.x > SIDE + 0.2) vel.x *= -0.8;
    if (pos.y < low) vel.y = Math.abs(vel.y) * 0.6;
    if (pos.y > 9.4) vel.y = -Math.abs(vel.y) * 0.7;
    pos.x = clamp(pos.x, -SIDE - 0.2, SIDE + 0.2);
    pos.y = clamp(pos.y, low, 9.4);
    b.spin.lerp(vel, 1 - Math.exp(-dt * 3));
    this.v.set(-b.spin.y, b.spin.x, 0.06);
    const a = this.v.length();
    b.o.quaternion.premultiply(q0.setFromAxisAngle(this.v.divideScalar(a), (a * dt) / r));
  }

  /** The tower is made of bricks: one can only go through under it. */
  private solid(p: { x: number; y: number }, r: number, vel: { x: number; y: number }, back: number): void {
    const [dx, dyLow, dyTop] = [p.x - TOWER.x, p.y + r - TOWER.gate, TOWER.top - (p.y - r)];
    const side = TOWER.half + r - Math.abs(dx);
    if (side <= 0 || dyLow <= 0 || dyTop <= 0) return;
    if (side < dyLow && side < dyTop) {
      p.x += Math.sign(dx || 1) * side;
      if (vel.x * dx < 0) vel.x *= -back;
    } else if (dyLow < dyTop) {
      p.y -= dyLow;
      if (vel.y > 0) vel.y *= -back;
    } else {
      p.y += dyTop;
      if (vel.y < 0) vel.y *= -back;
    }
  }

  private pour(dt: number, fish: readonly Swimmer[]): void {
    const { cork, bottle, tank } = this;
    const c = bottle.cork;
    if (cork.k === 0) {
      for (const f of fish) {
        if (f.door > 0.2 || f.caught) continue;
        if (Math.hypot(f.pos.x - MOUTH.x - BOTTLE_UP.x * 0.25, f.pos.y - MOUTH.y - 0.2) > 0.95) continue;
        cork.k = 1;
        cork.t = 0;
        cork.stream = 5.2;
        bottle.knock(0.5);
        this.play('pop', 0.6, 0.7);
        this.play('splash', 0.25, 1.3);
        f.knock((f.pos.x - MOUTH.x) * 1.5 + BOTTLE_UP.x * 1.6, 5.5);
        break;
      }
    }
    if (cork.k === 0) return;
    cork.t += dt;
    cork.stream = Math.max(0, cork.stream - dt);
    if (cork.stream > 0) {
      const n = cork.stream > 0.6 ? 2 : 1;
      for (let i = 0; i < n; i++) if (Math.random() < dt * 30) {
        const w = Math.random() * 0.16;
        tank.bubbles.blow(MOUTH.x + (Math.random() - 0.5) * 0.3, MOUTH.y, MOUTH.z + 0.4, 0.06 + w, BOTTLE_UP.x * 2.6 + (Math.random() - 0.5), BOTTLE_UP.y * 3.6, 0.5);
      }
      // whoever swims in it goes up with it
      for (const f of fish) {
        const dx = f.pos.x - (MOUTH.x + BOTTLE_UP.x * 1.1 * smoothstep(f.pos.y, 4.6, 8.6));
        if (f.pos.y > MOUTH.y - 0.6 && Math.abs(dx) < 1.5) f.vel.y += dt * 26 * (1 - Math.abs(dx) / 1.5);
      }
    }
    // up it goes, tumbles, and comes sailing down again when it has seen enough
    const t = cork.t;
    const s = 3.35;
    if (t < 26) {
      const up = Math.min(TOP - 0.45 - MOUTH.y, 9 * (1 - Math.exp(-t * 1.6)));
      c.position.set(-(BOTTLE_UP.x * up) / s + (0.5 * Math.sin(t * 0.8)) / s, up / s, 0);
      c.rotation.set(t < 2 ? t * 7 : 14 + 0.3 * Math.sin(t * 1.3), 0, t < 2 ? t * 5 : 10 + 0.3 * Math.sin(t));
    } else {
      const k = smoothstep(t, 26, 33);
      const up = lerp(TOP - 0.45 - MOUTH.y, 0, k);
      c.position.set((-(BOTTLE_UP.x * up) / s) * (1 - k) + ((1 - k) * 0.5 * Math.sin(t * 0.8)) / s, up / s, 0);
      c.rotation.set((1 - k) * 14, 0, (1 - k) * 10);
      if (k >= 1) {
        cork.k = 0;
        c.position.set(0, 0, 0);
        c.rotation.set(0, 0, 0);
        this.play('plop', 0.2, 0.7);
      }
    }
  }

  private dong(dt: number, fish: readonly Swimmer[]): void {
    this.gate = Math.max(0, this.gate - dt);
    for (const f of fish) {
      if (this.gate > 0 || f.pos.y > TOWER.gate || Math.abs(f.pos.x - TOWER.x) > 0.3) continue;
      this.gate = 5;
      this.tower.ring();
      this.play('bell', 0.24, 1.5);
      return;
    }
  }

  // ───────────────────────────── every frame ─────────────────────────────

  update(dt: number, fish: readonly Swimmer[], cod: Cod): void {
    this.bubbles(dt, fish, cod);
    this.cake(dt, fish, cod);
    this.hang(dt, fish);
    this.bounce(dt, fish, cod);
    this.pour(dt, fish);
    this.dong(dt, fish);
    // the fish among themselves
    for (const f of fish) {
      if (f.door > 0.3) continue;
      if (!f.leaving) this.solid(f.pos, f.radius * 0.8, f.vel, 0.3);
      for (const g of fish) {
        if (g === f || g.door > 0.3) continue;
        const [dx, dy] = [g.pos.x - f.pos.x, g.pos.y - f.pos.y];
        const d = Math.hypot(dx, dy);
        const gap = (f.radius + g.radius) * 0.82;
        if (d >= gap || d < 0.001) continue;
        const [nx, ny] = [dx / d, dy / d];
        const soft = (gap - d) * dt * 9;
        g.vel.x += nx * soft * 3;
        g.vel.y += ny * soft * 3;
        if (f.rush > 0.35) {
          // (rounder fish hit harder)
          g.knock(nx * 6.4 * f.fat, ny * 6.4 * f.fat);
          f.rush = 0;
          this.play('bump', 0.4, 1.2, 0.2);
        }
      }
      const near = cod.touch(f.pos.x, f.pos.y, f.radius * 0.7, this.v);
      if (near <= 0 || f.leaving) continue;
      f.vel.x += this.v.x * near * dt * 34;
      f.vel.y += this.v.y * near * dt * 34;
      if (f.rush > 0.35) {
        cod.push(-this.v.x, -this.v.y, 1);
        f.vel.x += this.v.x * 5;
        f.vel.y += this.v.y * 5;
        f.rush = 0;
        this.play('boing', 0.4, 0.6, 0.3);
      } else if (near > 0.3) cod.push(-this.v.x, -this.v.y, dt * 0.8);
    }
  }
}
const q0 = new THREE.Quaternion();

/** A wooden sign over the gate in the cake (swim in, and somebody else swims out). */
export function gateSign(tank: Tank, text: string): void {
  const tex = canvasTex(640, 128, (c, w, h) => {
    c.fillStyle = '#c21f5e';
    c.beginPath();
    c.roundRect(4, 4, w - 8, h - 8, 54);
    c.fill();
    c.strokeStyle = '#fff4e4';
    c.lineWidth = 9;
    c.stroke();
    c.fillStyle = '#fffaf2';
    c.textAlign = 'center';
    c.textBaseline = 'middle';
    c.font = `700 66px ${FONT_FUN}`;
    c.fillText(text, w / 2, h / 2 + 5, w - 70);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(1.9, 0.38), new THREE.MeshStandardMaterial({ map: tex, transparent: true, roughness: 0.6, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.16 }));
  m.position.set(8.55, 1.86, -1.98);
  m.rotation.set(0, -0.24, 0.03);
  tank.root.add(m);
}
