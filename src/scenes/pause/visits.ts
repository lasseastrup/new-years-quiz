import * as THREE from 'three';
import { ball, cyl, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { Build, type Mats } from '../../games/worlds/kit.ts';
import type { Bite, Cod } from './cod.ts';
import type { Swimmer } from './swimmer.ts';
import { sand, TOP, type Tank } from './tank.ts';
import { sweets } from './things.ts';
import type { Play } from './toys.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHO COMES BY. Every few minutes something happens that nobody has asked for,
//  so that there's a reason to look up from the plate:
//
//    · a fork with a piece of cake on it comes down from above. Somebody at the
//      table must have thought that the cod looked hungry
//    · a crab walks past with a cupcake for a house, and says hello to Kurt
//    · a rubber duck paddles across the surface, and wants to know what's
//      going on down here
//
//  All three are made at the beginning and wait out of sight. When they are off,
//  they cost nothing.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const { clamp, lerp, smoothstep } = THREE.MathUtils;

export type Guest = 'fork' | 'crab' | 'duck';

interface Visit {
  readonly root: THREE.Group;
  begin(cod: Cod): void;
  /** false = it has left again. */
  update(dt: number, fish: readonly Swimmer[], cod: Cod): boolean;
}

/** What sticks out of the water can't be seen from down here. */
function under<T extends THREE.Material>(m: T, top: number): T {
  const before = m.onBeforeCompile;
  const own = m.customProgramCacheKey();
  m.onBeforeCompile = (s, r) => {
    before.call(m, s, r);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying float vUpY;').replace('#include <project_vertex>', '#include <project_vertex>\nvUpY = (modelMatrix * vec4(transformed, 1.0)).y;');
    s.fragmentShader = s.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vUpY;')
      .replace('#include <clipping_planes_fragment>', `if (vUpY > ${top.toFixed(2)}) discard;\n#include <clipping_planes_fragment>`);
  };
  m.customProgramCacheKey = () => `under${top.toFixed(2)}|${own}`;
  return m;
}
const wet = (mats: Mats, o: THREE.MeshPhysicalMaterialParameters, top = TOP): THREE.MeshPhysicalMaterial => under(mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, ...o }), { rimK: 0.4, wrap: 0.12 }), top);
const shade = (list: THREE.Object3D[]): void => {
  for (const o of list) o.castShadow = o.receiveShadow = true;
};

// ───────────────────────────── a fork from the dinner table ─────────────────────────────

class Fork implements Visit {
  readonly root = new THREE.Group();
  private readonly cakes: THREE.Group[];
  private readonly bite: Bite = { x: 0, y: 0, z: 0 };
  private t = 0;
  /** When the cake was gone (or they gave up waiting): then it leaves. */
  private off = -1;
  private full = true;
  private nth = 0;
  private jolt = 0;
  private x = 0;

  constructor(
    private readonly tank: Tank,
    private readonly play: Play,
  ) {
    const m = wet(tank.mats, { metalness: 0.85, roughness: 0.24, clearcoat: 0.4 });
    const silver = '#e8eef4';
    const b = new Build();
    for (const k of [-1, 0, 1]) b.add(m, taper([[k * 0.3, 0, 0.02], [k * 0.31, 0.7, -0.09], [k * 0.3, 1.5, -0.04], [k * 0.2, 1.95, 0]], [0.028, 0.072, 0.085, 0.1], 10, 22), silver);
    b.add(m, turned([[0.05, 1.56], [0.4, 1.74], [0.43, 2.05], [0.3, 2.42], [0.13, 2.78], [0.085, 3.3], [0.09, 4.4], [0.16, 6.2], [0.26, 8.2], [0.24, 9], [0, 9.2]], 28), silver, [0, 0, 0], [0, 0, 0], [1, 1, 0.3]);
    shade(b.into(this.root));
    // (only two of them can sit on a fork)
    const all = sweets(tank);
    this.cakes = [all[1], all[2]];
    this.cakes.forEach((c, i) => {
      c.scale.setScalar(1.7);
      c.position.set(0, -0.06, 0.06);
      c.rotation.set(0.25, i ? 0 : -0.5, i ? 0.35 : 0.12);
      this.root.add(c);
    });
    this.root.visible = false;
    tank.root.add(this.root);
  }

  begin(cod: Cod): void {
    this.t = 0;
    this.off = -1;
    this.full = true;
    this.jolt = 0;
    this.nth++;
    this.cakes.forEach((c, i) => (c.visible = i === this.nth % 2));
    // (where the cod can see it, and has to move a little)
    this.x = cod.pos.x > 0 ? -3.1 : 3.1;
  }

  update(dt: number, fish: readonly Swimmer[], cod: Cod): boolean {
    const { tank, root, bite } = this;
    const was = this.t;
    this.t += dt;
    const t = this.t;
    if (was < 0.7 && t >= 0.7) {
      tank.bubbles.puff(this.x, TOP - 1.2, 0.6, 16, 0.6, 0.12, 0.1);
      this.play('plop', 0.4, 0.6);
    }
    this.jolt = Math.max(0, this.jolt - dt * 1.3);
    // down, a little wag (”come on, then”), and up again – quicker than it came
    const down = smoothstep(t, 0, 3.4);
    const up = this.off < 0 ? 0 : smoothstep(t - this.off, 0.5, this.full ? 3.4 : 2.1);
    const wag = down * (1 - up) * smoothstep(Math.sin(t * 0.9), 0.1, 0.7);
    root.position.set(this.x + 0.22 * Math.sin(t * 0.7) + 0.1 * wag * Math.sin(t * 7), lerp(TOP + 1.6, 8.1, down) + up * 8 + 0.12 * Math.sin(t * 1.1) + 0.4 * this.jolt * Math.sin(this.jolt * 14), 0.6);
    root.rotation.set(0.12, 0.3 * Math.sin(t * 0.5), 0.13 * Math.sin(t * 0.8 + 1) + 0.05 * wag * Math.sin(t * 7));
    bite.x = root.position.x;
    bite.y = root.position.y;
    bite.z = root.position.z;

    if (this.full && this.off < 0) {
      if (t > 3 && !cod.wants && cod.mood !== 'sleep') cod.smell(bite);
      if (cod.mood === 'sleep' && t > 5) cod.wake();
      let who: 'cod' | Swimmer | null = cod.wants === bite && Math.hypot(cod.mouth.x - bite.x, cod.mouth.y - bite.y, (cod.mouth.z - bite.z) * 0.6) < 1.05 ? 'cod' : null;
      for (const f of fish) if (!who && f.door < 0.2 && !f.caught && Math.hypot(f.pos.x - bite.x, f.pos.y - bite.y) < 0.85) who = f;
      if (who) {
        this.full = false;
        this.off = t;
        this.jolt = 1;
        for (const c of this.cakes) c.visible = false;
        tank.bubbles.puff(bite.x, bite.y, bite.z + 0.4, 10, 0.5, 0.08, 0.4);
        if (who === 'cod') cod.gulp();
        else {
          if (cod.wants === bite) cod.smell(null);
          who.eat();
          this.play('gnaw', 0.4, 1.2);
        }
      } else if (t > 26) this.off = t;
      if (this.off >= 0 && cod.wants === bite) cod.smell(null);
    }
    return up < 1;
  }
}

// ───────────────────────────── a crab on its way home ─────────────────────────────

class Crab implements Visit {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly house = new THREE.Group();
  private readonly legs: THREE.Mesh[] = [];
  private readonly claws: { arm: THREE.Group; thumb: THREE.Mesh }[] = [];
  private readonly eyes: THREE.Group[] = [];
  private dir = 1;
  private x = 0;
  private step = 0;
  private stop = 0;
  private greeted = false;
  /** 0 = out and about, 1 = nobody at home. */
  private hide = 0;
  private scared = 0;
  private snap = 0;

  constructor(
    private readonly tank: Tank,
    private readonly play: Play,
    private readonly onHello: () => void,
  ) {
    const { mats } = tank;
    const shell = mats.get('gloss', 1, { rimK: 0.35, wrap: 0.12 });
    const matte = mats.get('matte', 1, { wrap: 0.1 });
    const [red, dark, pale] = ['#ff5b34', '#d63c1d', '#ffb08a'];
    const b = new Build();
    b.add(shell, ball(0.46, 30, 20), (_x, y, _z, out) => out.set(red).lerp(new THREE.Color(pale), smoothstep(-y, -0.32, -0.1)), [0, 0.44, 0.14], [0.1, 0, 0], [1.12, 0.62, 0.8]);
    // a mouth that has seen a great deal
    b.add(matte, taper([[-0.13, 0.36, 0.49], [0, 0.31, 0.515], [0.13, 0.36, 0.49]], [0.018, 0.024, 0.018], 6, 12), '#7a1d0c');
    for (const s of [-1, 1]) b.add(shell, ball(0.07, 12, 9), dark, [s * 0.36, 0.55, 0.32], [0, 0, 0], [1, 0.5, 1]);
    shade(b.into(this.body));

    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(s * 0.17, 0.62, 0.34);
      const e = new Build();
      e.add(shell, cyl(0.045, 0.035, 0.34, 10), red, [0, 0.17, 0]);
      e.add(shell, ball(0.125, 20, 16), '#ffffff', [0, 0.4, 0]);
      e.add(shell, ball(0.066, 14, 10), '#14101c', [0, 0.4, 0.078]);
      shade(e.into(eye));
      this.eyes.push(eye);
      this.body.add(eye);
    }

    // six legs, all from the same drawing
    const l = new Build();
    l.add(shell, taper([[0, 0, 0], [0.3, 0.2, 0], [0.52, -0.08, 0], [0.6, -0.4, 0]], [0.075, 0.07, 0.052, 0.018], 8, 18), (x, _y, _z, out) => out.set(red).lerp(new THREE.Color(dark), smoothstep(x, 0.2, 0.6)));
    const first = l.into(this.body)[0];
    for (let i = 0; i < 6; i++) {
      const leg = i ? new THREE.Mesh(first.geometry, first.material) : first;
      const s = i % 2 ? 1 : -1;
      leg.position.set(s * 0.36, 0.42, 0.22 - Math.floor(i / 2) * 0.2);
      leg.rotation.y = s > 0 ? 0 : PI;
      leg.castShadow = leg.receiveShadow = true;
      this.legs.push(leg);
      if (i) this.body.add(leg);
    }

    for (const s of [-1, 1]) {
      const arm = new THREE.Group();
      arm.position.set(s * 0.42, 0.44, 0.34);
      const a = new Build();
      a.add(shell, taper([[0, 0, 0], [s * 0.2, 0.02, 0.1], [s * 0.3, 0.2, 0.14]], [0.075, 0.08, 0.07], 9, 14), red);
      a.add(shell, ball(0.2, 20, 14), red, [s * 0.33, 0.36, 0.14], [0, 0, s * -0.2], [0.8, 1.05, 0.62]);
      a.add(shell, taper([[s * 0.41, 0.46, 0.14], [s * 0.45, 0.62, 0.14], [s * 0.36, 0.78, 0.14]], [0.1, 0.08, 0.018], 9, 14), red);
      shade(a.into(arm));
      const t = new Build();
      t.add(shell, taper([[0, 0, 0], [s * -0.07, 0.14, 0], [s * 0.03, 0.29, 0]], [0.08, 0.065, 0.016], 9, 14), dark);
      const thumb = t.into(arm)[0];
      thumb.position.set(s * 0.25, 0.48, 0.14);
      thumb.castShadow = true;
      this.claws.push({ arm, thumb });
      this.body.add(arm);
    }

    // the house: a cupcake, hardly used
    const h = new Build();
    const paper = mats.get('matte', 1, { wrap: 0.12 });
    const [one, two] = [new THREE.Color('#8f5bff'), new THREE.Color('#fff2dc')];
    h.add(paper, turned([[0, 0], [0.4, 0], [0.58, 0.56], [0.54, 0.56], [0.4, 0.4], [0, 0.4]], 60), (x, y, z, out) => out.copy(Math.sin(Math.atan2(z, x) * 15) > 0 ? one : two).multiplyScalar(0.82 + 0.3 * smoothstep(y, 0, 0.5)));
    h.add(mats.get('sand', 2, { bump: 0.5 }), ball(0.55, 30, 16), '#d99a4e', [0, 0.54, 0], [0, 0, 0], [1, 0.36, 1]);
    const cream = mats.get('gloss', 1, { rimK: 0.25, wrap: 0.18 });
    const curl: V3[] = [];
    for (let i = 0; i <= 60; i++) {
      const k = i / 60;
      const r = 0.4 * (1 - k) ** 0.8 + 0.01;
      curl.push([Math.cos(k * PI * 6.6) * r, 0.7 + k * 0.56, Math.sin(k * PI * 6.6) * r]);
    }
    h.add(cream, taper(curl, [0.2, 0.19, 0.16, 0.12, 0.03], 12, 150), '#ff9fc6');
    h.add(cream, ball(0.12, 18, 14), '#e0203a', [0.02, 1.33, 0]);
    const tones = ['#ffe14a', '#6fe0ff', '#ffffff', '#8ff0a0'];
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const k = (i % 13) / 13;
      const r = 0.56 - 0.38 * k;
      h.add(paper, ring(0.018, 0.016, 8, 6), tones[i % 4], [Math.cos(a) * r, 0.78 + k * 0.4, Math.sin(a) * r], [a, a * 2, 0], [1, 2.4, 1]);
    }
    shade(h.into(this.house));
    this.root.add(this.body, this.house);
    this.root.scale.setScalar(1.24);
    this.root.visible = false;
    tank.root.add(this.root);
  }

  begin(): void {
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.x = -14.5 * this.dir;
    this.stop = 0;
    this.greeted = false;
    this.hide = this.scared = 0;
  }

  update(dt: number, fish: readonly Swimmer[]): boolean {
    const { root, body, house, tank } = this;
    // somebody? then nobody's here
    const z = -1.2 + 0.7 * Math.exp(-(((this.x + 6.6) / 2.2) ** 2));
    for (const f of fish) if (f.door < 0.4 && Math.hypot(f.pos.x - this.x, f.pos.y - 0.9) < 1.7) this.scared = 2.2;
    this.scared = Math.max(0, this.scared - dt);
    const was = this.hide;
    this.hide = clamp(this.hide + dt * (this.scared > 0 ? 6 : -1.6), 0, 1);
    if (was < 1 && this.hide === 1) this.play('bump', 0.12, 1.8);
    // a stop on the way, where there's somebody to say hello to
    if (!this.greeted && Math.abs(this.x + 4.7) < 0.12) {
      this.greeted = true;
      this.stop = 5.4;
      this.onHello();
    }
    const go = this.hide > 0.05 || this.stop > 0 ? 0 : 1;
    if (this.hide < 0.05) this.stop = Math.max(0, this.stop - dt);
    this.x += this.dir * dt * 0.95 * go;
    this.step += dt * go * 9;

    const h = this.hide * this.hide * (3 - 2 * this.hide);
    root.position.set(this.x, sand(this.x, z) + 0.02, z);
    root.rotation.set(0, (this.dir * go * 0.22 + (this.stop > 0 ? -0.5 : 0)) * (1 - h), 0);
    body.scale.setScalar(Math.max(0.02, 1 - h));
    body.position.set(0, 0.03 * Math.abs(Math.sin(this.step)) * go, -0.1 * h);
    house.position.set(0, lerp(0.46, 0, h) + 0.04 * Math.abs(Math.sin(this.step + 0.4)) * go, lerp(-0.2, 0, h));
    house.rotation.set(lerp(-0.3, 0, h), 0, 0.05 * Math.sin(this.step) * go + (h > 0.99 && this.scared < 0.7 ? 0.05 * Math.sin(tank.t * 21) : 0));
    this.legs.forEach((l, i) => {
      const s = i % 2 ? 1 : -1;
      const p = this.step + i * 2.1;
      l.rotation.z = 0.2 * Math.max(0, Math.sin(p)) * go;
      l.rotation.y = (s > 0 ? 0 : PI) + s * (0.3 - Math.floor(i / 2) * 0.35) + 0.26 * Math.cos(p) * go * -this.dir;
    });
    const wave = this.stop > 0 && this.stop < 4.8 && h < 0.1 ? 1 : 0;
    this.claws.forEach((c, i) => {
      const s = i ? 1 : -1;
      const near = i === 0 ? wave : 0;
      c.arm.rotation.z += (s * -0.1 + near * (0.5 + 0.42 * Math.sin(tank.t * 7)) + 0.05 * Math.sin(this.step * 0.5 + i) - c.arm.rotation.z) * (1 - Math.exp(-dt * 12));
      c.arm.position.y = 0.44 + near * 0.14;
      const open = near ? Math.max(0, Math.sin(tank.t * 9)) : 0.35 + 0.3 * Math.sin(tank.t * 1.3 + i * 2);
      c.thumb.rotation.z = s * 0.5 * open;
    });
    this.snap -= dt;
    if (wave && this.snap <= 0) {
      this.snap = 0.7;
      this.play('pop', 0.12, 2.4, 0.3);
    }
    this.eyes.forEach((e, i) => e.rotation.set(0.1 * Math.sin(tank.t * 0.9 + i), this.dir * 0.4 * go, 0.12 * Math.sin(tank.t * 1.1 + i * 2.2)));
    return this.x * this.dir < 14.5;
  }
}

// ───────────────────────────── somebody else's bath ─────────────────────────────

/** Where it swims: so far back that one can see the surface there (and a little lower than the real one, or we'd only see its feet). */
const BATH = { y: TOP - 0.75, z: -9 };

class Duck implements Visit {
  readonly root = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly feet: THREE.Group[] = [];
  private dir = 1;
  private x = 0;
  private look = -1;
  private bubble = 0;
  /** How far its feet have come. */
  private paddle = 0;

  constructor(
    private readonly tank: Tank,
    private readonly play: Play,
  ) {
    const { mats } = tank;
    // (we see it from its shady side, and through a good deal of water: so it's yellower than others)
    const how = { roughness: 0.28, clearcoat: 1, clearcoatRoughness: 0.12, fog: false };
    const rubber = wet(mats, { ...how, emissive: '#ffa800', emissiveIntensity: 0.26 }, BATH.y + 0.05);
    const enamel = wet(mats, how, BATH.y + 0.05);
    const [yellow, orange] = ['#ffcf24', '#ff7a14'];
    const b = new Build();
    // (only what's under water: nobody down here has ever seen the rest)
    b.add(rubber, new THREE.SphereGeometry(1, 44, 14, 0, PI * 2, PI / 2 - 0.1, PI / 2 + 0.1), (_x, y, _z, out) => out.set(yellow).multiplyScalar(0.82 + 0.25 * smoothstep(-y, 0, 1)), [0, 0, 0], [0, 0, 0], [2.5, 1.15, 1.6]);
    b.add(rubber, ring(1, 0.035, 60, 8), '#e9fbff', [0, 0, 0], [PI / 2, 0, 0], [2.52, 1.62, 1.6]);
    shade(b.into(this.root));
    for (const s of [-1, 1]) {
      const foot = new THREE.Group();
      foot.position.set(-0.5, -0.75, s * 0.75);
      const f = new Build();
      f.add(rubber, taper([[0, 0.2, 0], [0, -0.3, 0], [0.02, -0.66, 0]], [0.1, 0.09, 0.09], 10, 10), orange);
      f.add(
        rubber,
        plate((o) => {
          o.moveTo(-0.12, 0);
          o.quadraticCurveTo(0.3, 0.16, 0.66, 0.5);
          o.quadraticCurveTo(0.6, 0.3, 0.86, 0);
          o.quadraticCurveTo(0.6, -0.3, 0.66, -0.5);
          o.quadraticCurveTo(0.3, -0.16, -0.12, 0);
        }, 0.07, 0.03),
        orange,
        [0, -0.68, 0],
        [PI / 2, 0, 0],
      );
      shade(f.into(foot));
      this.feet.push(foot);
      this.root.add(foot);
    }
    const n = new Build();
    n.add(rubber, taper([[0, 0, 0], [0.1, 0.9, 0], [0.16, 1.6, 0]], [0.85, 0.62, 0.6], 26, 16), yellow);
    shade(n.into(this.neck));
    const h = new Build();
    h.add(rubber, ball(0.98, 40, 30), yellow);
    h.add(rubber, ball(0.42, 26, 18), orange, [0.98, 0.0, 0], [0, 0, 0.1], [1.25, 0.34, 1.1]);
    h.add(rubber, ball(0.36, 24, 16), '#e05a08', [0.94, -0.2, 0], [0, 0, -0.16], [1.1, 0.24, 0.95]);
    for (const s of [-1, 1]) {
      h.add(enamel, ball(0.24, 22, 16), '#ffffff', [0.62, 0.36, s * 0.62], [0, s * -0.75, 0], [0.5, 1.1, 0.9]);
      h.add(enamel, ball(0.13, 18, 12), '#0b0a12', [0.73, 0.36, s * 0.69], [0, s * -0.75, 0], [0.5, 1.2, 1]);
    }
    shade(h.into(this.head));
    this.head.position.set(0.3, 2.1, 0);
    this.neck.add(this.head);
    this.neck.position.set(1.35, -0.1, 0);
    this.root.add(this.neck);
    this.root.visible = false;
    tank.root.add(this.root);
  }

  begin(): void {
    this.dir = Math.random() < 0.5 ? 1 : -1;
    this.x = -21 * this.dir;
    this.look = -1;
  }

  update(dt: number): boolean {
    const { tank, root } = this;
    const t = tank.t;
    // in the middle it stops, and puts its head under
    if (this.look < 0 && this.x * this.dir > -1.6) this.look = 0;
    const down = this.look < 0 ? 0 : smoothstep(this.look, 0.6, 1.7) * (1 - smoothstep(this.look, 7.2, 8.2));
    const was = this.look;
    if (this.look >= 0 && this.look < 9) this.look += dt;
    if (was < 1.05 && this.look >= 1.05) {
      this.play('plop', 0.55, 0.55);
      tank.bubbles.puff(this.x + this.dir * 2.6, BATH.y - 1.4, BATH.z + 1.2, 14, 0.9, 0.16, 0.1);
    }
    if (was < 3.2 && this.look >= 3.2) this.play('quack', 0.3, 0.8);
    const go = this.look >= 0 && this.look < 8 ? 0.12 : 1;
    this.x += this.dir * dt * 1.35 * go;
    root.position.set(this.x, BATH.y + 0.06 * Math.sin(t * 1.4), BATH.z);
    root.rotation.set(0.05 * Math.sin(t * 1.1), this.dir > 0 ? 0 : PI, 0.04 * Math.sin(t * 0.9) - 0.1 * down);
    this.neck.rotation.z = -2.75 * down;
    // (it turns to look at whoever is looking)
    const at = down * smoothstep(this.look, 2, 2.8) * (1 - smoothstep(this.look, 6.4, 7));
    this.head.rotation.set(0, -this.dir * (1.1 + 0.28 * Math.sin(t * 1.2)) * at, 0.1 * Math.sin(t * 1.7) * down);
    this.paddle += dt * (go < 1 ? 2.2 : 4.6);
    this.feet.forEach((f, i) => (f.rotation.z = 0.62 * Math.sin(this.paddle + i * PI)));
    this.bubble -= dt;
    if (down > 0.95 && this.bubble <= 0) {
      this.bubble = 0.5 + Math.random() * 0.6;
      this.head.getWorldPosition(v0);
      tank.bubbles.blow(v0.x, v0.y + 0.4, v0.z + 1, 0.1 + Math.random() * 0.12, 0, 0.6, 0);
    }
    return this.x * this.dir < 21;
  }
}
const v0 = new THREE.Vector3();

// ───────────────────────────── whose turn it is ─────────────────────────────

export class Visits {
  private readonly all: Record<Guest, Visit>;
  private queue: Guest[] = [];
  private last: Guest | null = null;
  /** Who's here right now. */
  now: Guest | null = null;
  private wait = 55;

  constructor(tank: Tank, play: Play, onHello: () => void) {
    this.all = { fork: new Fork(tank, play), crab: new Crab(tank, play, onHello), duck: new Duck(tank, play) };
  }

  begin(who: Guest, cod: Cod): void {
    if (this.now) this.all[this.now].root.visible = false;
    this.now = this.last = who;
    this.all[who].begin(cod);
    this.all[who].root.visible = true;
  }

  /** `quiet` = something else is going on: then nobody new comes. */
  update(dt: number, fish: readonly Swimmer[], cod: Cod, quiet: boolean): void {
    if (this.now) {
      if (this.all[this.now].update(dt, fish, cod)) return;
      this.all[this.now].root.visible = false;
      this.now = null;
      this.wait = 95 + Math.random() * 85;
      return;
    }
    if (quiet) return;
    this.wait -= dt;
    if (this.wait > 0) return;
    if (!this.queue.length) {
      this.queue = (Object.keys(this.all) as Guest[]).sort(() => Math.random() - 0.5);
      // (not the same one twice in a row)
      if (this.queue[0] === this.last) this.queue.push(this.queue.shift()!);
    }
    this.begin(this.queue.shift()!, cod);
  }
}
