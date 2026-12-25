import * as THREE from 'three';
import { MAT_NOISE, snowMaterial } from '../../engine/gfx/materials.ts';
import { Mirror } from '../../engine/gfx/mirror.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { lettering, rims } from '../../engine/gfx/letters.ts';
import { FONT_FILM } from '../../engine/fonts.ts';
import { ball, cyl, turned } from '../../figures/shapes.ts';
import { feather, Flutter } from '../../games/big/flutter.ts';
import { Drops } from '../../games/big/drops.ts';
import { rubberDuck, street, town, yarn } from '../../games/big/duel-set.ts';
import { coinGeometry, Coins } from '../../games/big/hunt-dirt.ts';
import { CHEST_H, Loot } from '../../games/big/hunt-chests.ts';
import { pinGeometry } from '../../games/big/lanes.ts';
import { PIN_MID } from '../../games/big/pins.ts';
import { bulbs, shaft } from '../../games/final/bulbs.ts';
import { canvasTex, Rng } from '../../games/kit.ts';
import { box, Build, type Mats, stripes } from '../../games/worlds/kit.ts';
import { lumpGeo } from '../../games/worlds/skov-snow.ts';
import { TRAILER_TEKST as T } from '../../content/trailer.ts';
import { cushionOf, puddle, Ride } from './props.ts';
import type { FilmSet } from './studio.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE SETS. As in any film studio they're only built where the camera looks:
//  one hill, one hole, one bit of road. The light and the sky come from the
//  studio (studio.ts), and what happens in them is in film.ts.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const flat = (g: THREE.BufferGeometry) => g.rotateX(-PI / 2);

/** Jagged mountains far away: just a silhouette. `gap` = how wide it's open in the middle. */
function mountains(z: number, wide: number, high: number, color: string, seed: number, gap = 0): THREE.Mesh {
  const n = 220;
  const g = new THREE.PlaneGeometry(wide * 2, 1, n, 1);
  const p = g.attributes.position as THREE.BufferAttribute;
  const rng = new Rng(seed);
  const waves = Array.from({ length: 9 }, (_, i) => ({ f: (0.02 + 0.021 * i * i) * (60 / Math.abs(z)) * 2, a: 1 / (1 + i * 0.9), p: rng.range(0, 6.3) }));
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    let y = -12;
    if (i <= n) {
      const s = waves.reduce((q, w) => q + w.a * (1 - Math.abs(Math.sin(x * w.f + w.p)) * 1.6), 0);
      y = Math.max(-2, high * (0.42 + 0.3 * s) * (gap ? THREE.MathUtils.smoothstep(Math.abs(x), gap * 0.4, gap * 1.8) : 1));
    }
    p.setXYZ(i, x, y, 0);
  }
  const m = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, fog: false }));
  m.position.z = z;
  m.userData.noShadow = true;
  return m;
}

// ───────────────────────────── the ridge ─────────────────────────────

/** A snowy hill with nothing behind it but the moon. */
export class Ridge implements FilmSet {
  readonly root = new THREE.Group();

  constructor() {
    const g = flat(new THREE.PlaneGeometry(240, 190, 170, 130)).translate(0, 0, 10);
    const p = g.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setY(i, this.height(p.getX(i), p.getZ(i)));
    g.computeVertexNormals();
    const snow = new THREE.Mesh(g, snowMaterial({ color: '#8495cc', drift: 0.4, sparkle: 1.6 }));
    snow.castShadow = snow.receiveShadow = true;
    this.root.add(snow, mountains(-260, 420, 62, '#16204a', 5, 90), mountains(-190, 360, 44, '#0e1536', 9, 130));
  }

  height(x: number, z: number): number {
    const top = 5.4 * Math.exp(-((x / 30) ** 2)) + 0.12 * Math.sin(x * 0.7 + 1);
    const side = Math.exp(-((z / (z > 0 ? 17 : 9)) ** 2));
    return top * side + (1 - side) * (0.7 * Math.sin(x * 0.11 + z * 0.16) * Math.sin(z * 0.13 - x * 0.06 + 1) + 0.25 * Math.sin(x * 0.31 + 2) * Math.sin(z * 0.27));
  }
}

// ───────────────────────────── a wet, black floor ─────────────────────────────

/** Puddles on asphalt: some of it shines, and some of it doesn't. */
const WET = /* glsl */ `
  float w = mNoise(vMw.xz * 0.23) * 0.6 + mNoise(vMw.xz * 0.71 + 7.0) * 0.4;
  float g = mNoise(vMw.xz * 14.0);
  mShine = mix(0.28, 1.0, smoothstep(0.38, 0.6, w));
  diffuseColor.rgb *= mix(1.5 + 0.7 * g, 0.7, mShine);
  mBend = (vec2(mNoise(vMw.xz * 1.7), mNoise(vMw.xz * 1.7 + 9.0)) - 0.5) * 0.012;
`;

/** For heroes: nothing but a floor, smoke, and a light behind them. */
export class Asphalt implements FilmSet {
  readonly root = new THREE.Group();
  readonly floor: Mirror;
  /** Beams from high above, behind them. */
  readonly beams: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>[] = [];
  /** What the explosion throws about. */
  readonly debris: { o: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3 }[] = [];
  private turn = 0;

  constructor(mats: Mats) {
    this.floor = new Mirror(new THREE.PlaneGeometry(170, 150), new THREE.MeshStandardMaterial({ color: '#15161f', roughness: 0.42, metalness: 0 }), { straight: 0.12, along: 0.85, blur: 7, paint: WET, head: MAT_NOISE, key: 'wet' });
    this.floor.mesh.rotation.x = -PI / 2;
    this.floor.mesh.position.z = -30;
    this.root.add(this.floor.mesh);
    for (let i = 0; i < 6; i++) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 2.1, 22, 30, 1, true).translate(0, -11, 0), shaft('#ffffff', 0.5));
      s.position.set((i - 2.5) * 4.2, 19, -15);
      s.renderOrder = 3;
      s.userData.noShadow = true;
      this.beams.push(s);
      this.root.add(s);
    }
    const pin = pinGeometry('slik', mats, true, false);
    const one = (o: THREE.Object3D, size: number) => {
      o.scale.setScalar(size);
      o.visible = false;
      this.debris.push({ o, v: new THREE.Vector3(), spin: new THREE.Vector3() });
      this.root.add(o);
    };
    one(rubberDuck(mats), 1.25);
    for (const c of ['#ff9f1c', '#3d8bff']) one(cushionOf(mats, c), 1.4);
    for (let i = 0; i < 4; i++) one(new THREE.Mesh(pin.geo, pin.mat), 1.1);
    one(yarn(mats), 1);
    enableShadows(this.root);
  }

  /** The colour of the beams, and how strong they are. */
  shine(color: THREE.ColorRepresentation, k: number): void {
    for (const b of this.beams) {
      b.material.uniforms.uC.value.set(color);
      b.material.uniforms.uK.value = k;
      b.visible = k > 0;
    }
  }

  /** Everything flies up. */
  blow(at: THREE.Vector3): void {
    for (const d of this.debris) {
      const a = Math.random() * PI * 2;
      d.o.visible = true;
      d.o.position.copy(at).add(new THREE.Vector3(Math.cos(a) * 2, 1, Math.sin(a) * 1.5));
      d.v.set(Math.cos(a) * (4 + Math.random() * 7), 9 + Math.random() * 7, -1 + Math.random() * 4.5);
      d.spin.set(Math.random() * 8 - 4, Math.random() * 8 - 4, Math.random() * 8 - 4);
    }
  }
  tidy(): void {
    for (const d of this.debris) d.o.visible = false;
  }

  update(dt: number): void {
    this.turn += dt;
    this.beams.forEach((b, i) => b.rotation.set(-0.12 + 0.1 * Math.sin(this.turn * 0.35 + i), 0, (i - 2.5) * 0.1 + 0.16 * Math.sin(this.turn * 0.42 + i * 1.7)));
    for (const { o, v, spin } of this.debris) {
      if (!o.visible) continue;
      v.y -= 9 * dt;
      o.position.addScaledVector(v, dt);
      o.rotation.x += spin.x * dt;
      o.rotation.y += spin.y * dt;
      o.rotation.z += spin.z * dt;
      if (o.position.y < 0.5 && v.y < 0) {
        o.position.y = 0.5;
        v.set(v.x * 0.6, -v.y * 0.4, v.z * 0.6);
      }
    }
  }
}

// ───────────────────────────── the hole ─────────────────────────────

export const HOLE = 1.9;
/** How far down the treasure is. */
export const DEEP = 4.6;

/** A shape seen from the inside. */
function inside(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const i = g.index!;
  for (let k = 0; k < i.count; k += 3) {
    const a = i.getX(k);
    i.setX(k, i.getX(k + 2));
    i.setX(k + 2, a);
  }
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let k = 0; k < n.count; k++) n.setXYZ(k, -n.getX(k), -n.getY(k), -n.getZ(k));
  return g;
}

export class Hole implements FilmSet {
  readonly root = new THREE.Group();
  readonly loot: Loot;
  readonly coins: Coins;
  readonly clods: Coins;
  /** The lid of the chest, for whoever lies in it: 0 = shut, 1 = open. */
  readonly lid = new THREE.Group();
  readonly box = new THREE.Group();
  /** Light that comes up out of the hole. */
  readonly beam: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

  constructor(mats: Mats) {
    const b = new Build();
    const rng = new Rng(3);
    const [grass, earth, dark] = [new THREE.Color('#2c3b28'), new THREE.Color('#5a3a22'), new THREE.Color('#24160d')];
    const ground = flat(new THREE.RingGeometry(HOLE, 70, 90, 46, 0, PI * 2));
    const p = ground.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      // (many rings near the hole, few far away)
      const [x, z] = [p.getX(i), p.getZ(i)];
      const r = Math.hypot(x, z);
      const k = HOLE + (r - HOLE) ** 2 / (70 - HOLE);
      const [u, v] = [(x / r) * k, (z / r) * k];
      p.setXYZ(i, u, this.height(u, v), v);
    }
    ground.computeVertexNormals();
    b.add(mats.get('sand', 1.3, { bump: 1.6 }), ground, (x, _y, z, c) => {
      const r = Math.hypot(x, z) + Math.sin(Math.atan2(z, x) * 5) * 0.35;
      c.copy(earth).lerp(grass, THREE.MathUtils.smoothstep(r, 3.1, 5));
    });
    b.add(mats.get('stone', 1.1, { bump: 1.2 }), inside(new THREE.CylinderGeometry(HOLE, HOLE * 0.94, DEEP + 0.4, 56, 14, true)), (_x, y, _z, c) => c.copy(dark).lerp(earth, THREE.MathUtils.smoothstep(y, -4, 0.2)), [0, -(DEEP + 0.4) / 2 + 0.05, 0]);
    b.add(mats.get('stone', 1), flat(new THREE.CircleGeometry(HOLE, 40)), '#1c110a', [0, -DEEP, 0]);
    // what has come up out of it already
    for (let i = 0; i < 46; i++) {
      const a = rng.range(0.5, 2.7) + (i % 2 ? PI : 0);
      const r = rng.range(2.9, 4.6);
      const s = rng.range(0.22, 0.75) * (r > 4.1 ? 0.6 : 1);
      b.add(mats.get('stone', 0.9, { bump: 1.2 }), lumpGeo(2, 0.28), rng.pick(['#5a3a22', '#4c301b', '#664529']), [Math.cos(a) * r, s * 0.3, Math.sin(a) * r * 0.8], [rng.range(0, 3), rng.range(0, 6), 0], [s, s * 0.8, s]);
    }
    b.into(this.root);
    enableShadows(this.root);

    // the chest one lies in: four boards, and a lid with a hinge
    const c = new Build();
    const [w, d] = [1.5, 1.15];
    const boards = (_x: number, y: number, _z: number, o: THREE.Color) => void o.set('#7a4724').multiplyScalar(0.75 + 0.5 * THREE.MathUtils.smoothstep(y, -0.6, 0.4));
    for (const s of [-1, 1]) {
      c.add(mats.get('varnish', 0.7), box(0.16, 1.3, d * 2 + 0.3, 0.04), boards, [s * (w + 0.08), -0.65, 0]);
      c.add(mats.get('varnish', 0.7), box(w * 2, 1.3, 0.16, 0.04), boards, [0, -0.65, s * (d + 0.08)]);
      for (const x of [-0.8, 0.8]) c.add(mats.get('gold'), box(0.2, 1.3, 0.05, 0.02), '#ffcb4d', [x, -0.65, s * d]);
    }
    c.into(this.box);
    const l = new Build();
    for (let i = 0; i < 5; i++) l.add(mats.get('varnish', 0.7), box(w * 2 + 0.3, 0.16, 0.46, 0.04), i % 2 ? '#7a4724' : '#8a5229', [0, 0, 0.27 + i * 0.47]);
    for (const x of [-0.8, 0.8]) l.add(mats.get('gold'), box(0.22, 0.06, 2.4, 0.02), '#ffcb4d', [x, -0.1, 1.2]);
    l.into(this.lid);
    this.lid.position.set(0, 0.1, -d - 0.05);
    this.box.add(this.lid);
    this.box.position.y = -2.3;
    this.box.visible = false;
    this.root.add(this.box);

    this.loot = new Loot('legs', mats);
    this.root.add(this.loot.model.root);
    enableShadows(this.loot.model.root);
    this.coins = new Coins(mats, (x, z) => (Math.hypot(x, z) < HOLE ? -DEEP : this.height(x, z)), 17, { n: 220, geo: coinGeometry(0.23, 0.07, 22, 'flying') });
    this.clods = new Coins(mats, (x, z) => (Math.hypot(x, z) < HOLE ? -DEEP : this.height(x, z)), 22, { n: 160, geo: lumpGeo(1, 0.3).scale(0.13, 0.11, 0.13), mat: mats.get('stone', 0.9), colors: ['#6a4527', '#553419', '#7a5330', '#3d2614'] });
    this.beam = new THREE.Mesh(new THREE.CylinderGeometry(3.4, HOLE * 0.8, 15, 44, 1, true).translate(0, 7.5, 0), shaft('#ffb83d', 0));
    // (bright below: the shaft's own light comes from above)
    const uv = this.beam.geometry.attributes.uv as THREE.BufferAttribute;
    for (let i = 0; i < uv.count; i++) uv.setY(i, 1 - uv.getY(i));
    this.beam.position.y = -2.5;
    this.beam.renderOrder = 4;
    this.root.add(this.coins.mesh, this.clods.mesh, this.beam);
  }

  height(x: number, z: number): number {
    const r = Math.hypot(x, z);
    return 0.16 * THREE.MathUtils.smoothstep(r, HOLE, HOLE + 0.5) * (1 - THREE.MathUtils.smoothstep(r, 2.6, 4.4)) + THREE.MathUtils.smoothstep(r, 7, 40) * (1.5 * Math.sin(x * 0.12 + 1) + 1.4 * Math.cos(z * 0.1));
  }
  open(k: number): void {
    this.lid.rotation.x = -k * 1.95;
  }
  glow(k: number): void {
    this.beam.material.uniforms.uK.value = k;
    this.beam.visible = k > 0.001;
  }

  update(dt: number, t: number): void {
    this.coins.update(dt);
    this.clods.update(dt);
    this.loot.t += dt;
    if (dt > 0) this.loot.place(dt, t);
  }
}
export { CHEST_H };

// ───────────────────────────── the road ─────────────────────────────

/** A dead straight road in the desert, and a ramp somebody has built out of toy blocks. */
export class Road implements FilmSet {
  readonly root = new THREE.Group();
  readonly tub: Ride;
  readonly chair: Ride;
  readonly duck: THREE.Group;
  readonly ramp = new THREE.Group();

  constructor(mats: Mats) {
    const b = new Build();
    const rng = new Rng(8);
    b.add(mats.get('sand', 2.4, { bump: 1.2 }), flat(new THREE.PlaneGeometry(700, 260, 1, 1)), '#a8653a', [0, -0.03, 0]);
    // the road, with lines that run past
    b.add(mats.get('stone', 0.8, { tint: 0.25, bump: 0.25 }), flat(new THREE.PlaneGeometry(700, 11, 1, 1)), '#4a4048', [0, 0, 0]);
    for (let i = -60; i < 60; i++) b.add(mats.get('matte'), flat(new THREE.PlaneGeometry(2.6, 0.24)), '#f4dca8', [i * 5.4, 0.012, 0]);
    for (const s of [-1, 1]) b.add(mats.get('matte'), flat(new THREE.PlaneGeometry(700, 0.18)), '#f4dca8', [0, 0.012, s * 5.1]);
    // posts along it, and cactuses further out: they show how fast it goes
    for (let i = -34; i < 34; i++)
      for (const s of [-1, 1]) b.add(mats.get('gloss'), cyl(0.1, 0.1, 1.2, 10), (_x, y, _z, c) => c.set(Math.floor(y * 3.4) % 2 ? '#ffffff' : '#e5344f'), [i * 7.5 + (s > 0 ? 3 : 0), 0.6, s * 6.4]);
    for (let i = 0; i < 26; i++) {
      const [x, z, s] = [rng.range(-150, 150), -rng.range(12, 60), rng.range(1, 2)];
      b.add(mats.get('stone', 1.4), lumpGeo(2, 0.24), rng.pick(['#8d5030', '#7b4329']), [x, s * 0.2, z], [0, rng.range(0, 6), 0], [s * 1.6, s, s * 1.3]);
    }
    b.into(this.root);
    const r = new Build();
    const cols = ['#e5344f', '#ffd23f', '#2f9bff', '#3fbf6a'];
    for (let i = 0; i < 6; i++) for (let k = 0; k < 4; k++) {
      const h = 0.45 * (i + 1);
      r.add(mats.get('gloss'), box(1.35, h, 1.9, 0.08), cols[(i + k) % 4], [i * 1.4, h / 2, (k - 1.5) * 2]);
    }
    r.add(mats.get('wood', 1), box(9.3, 0.16, 8.2, 0.05), (_x, _y, z, c) => c.set(Math.floor(z * 1.6 + 40) % 2 ? '#d49a5c' : '#c08546'), [3.45, 1.5, 0], [0, 0, 0.312]);
    r.into(this.ramp);
    this.root.add(this.ramp);
    this.root.add(mountains(-150, 330, 17, '#7b3426', 21, 40), mountains(-120, 330, 9, '#5a2420', 33, 60));
    enableShadows(this.root);
    this.tub = new Ride('badekar', 'kids');
    this.chair = new Ride('laenestol', 'adults');
    this.duck = rubberDuck(mats);
    this.duck.scale.setScalar(0.55);
    enableShadows(this.duck);
    this.root.add(this.tub.root, this.chair.root, this.duck);
  }

  /** Metres a second, for the wheels. */
  speed = 0;
  update(dt: number): void {
    this.tub.update(dt, this.speed);
    this.chair.update(dt, this.speed);
  }
}

// ───────────────────────────── the ballroom ─────────────────────────────

const CHECK = /* glsl */ `
  vec2 q = vMw.xz * 0.5;
  vec2 e = fwidth(q) + 0.002;
  vec2 f = abs(fract(q * 0.5) - 0.5) * 2.0;
  vec2 s = smoothstep(0.5 - e, 0.5 + e, f);
  float k = abs(s.x - s.y);
  float vein = mNoise(vMw.xz * 2.3 + mNoise(vMw.xz * 5.0) * 2.0);
  diffuseColor.rgb = mix(vec3(0.02, 0.022, 0.035), vec3(0.42, 0.42, 0.46), k) * (0.8 + 0.4 * vein);
  mShine = 0.9;
`;

/** Round, so that the camera can fly all the way round somebody. */
export class Ballroom implements FilmSet {
  readonly root = new THREE.Group();
  readonly floor: Mirror;
  readonly down: Flutter;
  /** The one that hits. */
  readonly pillow: THREE.Group;

  constructor(mats: Mats) {
    this.floor = new Mirror(new THREE.CircleGeometry(19, 64), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 }), { straight: 0.1, along: 0.7, blur: 5, paint: CHECK, head: MAT_NOISE, key: 'check' });
    this.floor.mesh.rotation.x = -PI / 2;
    this.root.add(this.floor.mesh);
    const n = 14;
    const [R, W] = [12.6, 17.6];
    const b = new Build();
    const stone = mats.get('plaster', 1.6, { bump: 0.2 });
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      const [x, z] = [Math.sin(a) * R, Math.cos(a) * R];
      b.add(stone, turned([[0, 0], [1.05, 0], [1.05, 0.3], [0.9, 0.34], [0.94, 0.52], [0.78, 0.6], [0.72, 0.72], [0.66, 5], [0.6, 9.2], [0.7, 9.3], [0.68, 9.45], [0.95, 9.9], [1.05, 10], [1.05, 10.4], [0, 10.4]], 36), '#8b86a4', [x, 0, z]);
      // the wall between the windows, and the arch above them
      const m = a + PI / n;
      b.add(stone, box(2.4, 15, 0.7, 0.06, 1), '#5c5878', [Math.sin(m) * W, 7.5, Math.cos(m) * W], [0, m, 0]);
      b.add(stone, box(9, 4, 0.6, 0.06, 1), '#5c5878', [Math.sin(a) * W, 13.6, Math.cos(a) * W], [0, a, 0]);
      b.add(stone, box(9, 1.1, 0.8, 0.06, 1), '#5c5878', [Math.sin(a) * W, 0.55, Math.cos(a) * W], [0, a, 0]);
    }
    b.add(stone, new THREE.TorusGeometry(R, 0.55, 10, 90).rotateX(PI / 2), '#8b86a4', [0, 10.9, 0]);
    b.into(this.root);
    // moonlight in the windows
    const pane = canvasTex(256, 512, (g, w, h) => {
      const l = g.createLinearGradient(0, 0, 0, h);
      l.addColorStop(0, '#5f7fd8');
      l.addColorStop(0.45, '#a9c4ff');
      l.addColorStop(1, '#6f8ee0');
      g.fillStyle = l;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#14162a';
      g.lineWidth = 13;
      for (const x of [0.02, 0.35, 0.65, 0.98]) { g.beginPath(); g.moveTo(x * w, 0); g.lineTo(x * w, h); g.stroke(); }
      for (let y = 0; y < 6; y++) { g.beginPath(); g.moveTo(0, (y / 5) * h); g.lineTo(w, (y / 5) * h); g.stroke(); }
    });
    const glass = new THREE.MeshBasicMaterial({ map: pane, color: new THREE.Color(0.72, 0.8, 1.05) });
    const windows = new THREE.InstancedMesh(new THREE.PlaneGeometry(5.6, 11), glass, n);
    const beams = shaft('#8fb0ff', 0.34);
    const m4 = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * PI * 2;
      windows.setMatrixAt(i, m4.makeRotationY(a + PI).setPosition(Math.sin(a) * (W + 0.1), 6.3, Math.cos(a) * (W + 0.1)));
      if (i % 2) continue;
      // … and it falls in slanting stripes
      const s = new THREE.Mesh(new THREE.CylinderGeometry(1.1, 2.2, 15, 4, 1, true).rotateY(PI / 4).translate(0, -7.5, 0), beams);
      s.position.set(Math.sin(a) * 16.4, 10.6, Math.cos(a) * 16.4);
      s.rotation.set(0, a, 0);
      s.rotateX(0.82);
      s.renderOrder = 3;
      s.userData.noShadow = true;
      this.root.add(s);
    }
    windows.frustumCulled = false;
    windows.userData.noShadow = true;
    this.root.add(windows);
    enableShadows(this.root);
    this.floor.mesh.castShadow = false;
    this.down = new Flutter(quality.tier.density < 0.5 ? 150 : 320, feather(), new THREE.MeshStandardMaterial({ side: THREE.DoubleSide, roughness: 0.85, emissive: '#5a6480', emissiveIntensity: 0.5 }), () => 0.02, 9);
    this.pillow = cushionOf(mats, '#ff9f1c', 0.86);
    enableShadows(this.pillow);
    this.root.add(this.down.mesh, this.pillow);
  }

  update(dt: number): void {
    if (dt > 0) this.down.update(dt);
  }
}

// ───────────────────────────── the white room ─────────────────────────────

export const PAINT = ['#ff3355', '#ffb800', '#18b7ff', '#28d17c', '#a24bff', '#ff6a1a', '#ff4fb0'];

/** So white and so clean that one gets nervous. */
export class WhiteRoom implements FilmSet {
  readonly root = new THREE.Group();
  readonly drops: Drops;
  /** One drop. One. */
  readonly drip: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>;
  private readonly spots: THREE.InstancedMesh;
  private n = 0;
  private readonly grow: { i: number; k: number; r: number; m: [number, number, number, number]; h: number }[] = [];
  private readonly m4 = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  /** Paint on the camera's own lens (it belongs to the camera). */
  readonly lens = new THREE.Group();
  private readonly blobs: { o: THREE.Mesh; x: number; y: number; size: number; r: number; k: number; wait: number; run: number }[] = [];

  constructor(cam: THREE.Camera) {
    const floor = new THREE.Mesh(flat(new THREE.CircleGeometry(120, 48)), new THREE.MeshStandardMaterial({ color: '#f4f4f8', roughness: 0.38 }));
    floor.receiveShadow = true;
    this.root.add(floor);
    const wet = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.16, clearcoat: 1, clearcoatRoughness: 0.04 });
    // (flat things in a white room mirror it until they're white themselves: these mirror less)
    const flatWet = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.34, specularIntensity: 0.3, clearcoat: 0.22, clearcoatRoughness: 0.08 });
    this.drip = new THREE.Mesh(turned([[0, -1], [0.5, -0.86], [0.82, -0.55], [0.9, -0.12], [0.74, 0.34], [0.44, 0.84], [0.18, 1.38], [0, 1.9]], 30), wet.clone());
    this.drip.castShadow = true;
    this.drip.visible = false;
    this.root.add(this.drip);
    this.spots = new THREE.InstancedMesh(puddle(2.3), flatWet, 130);
    this.spots.frustumCulled = false;
    this.spots.receiveShadow = true;
    this.m4.makeScale(0, 0, 0);
    for (let i = 0; i < 130; i++) {
      this.spots.setMatrixAt(i, this.m4);
      this.spots.setColorAt(i, new THREE.Color('#ffffff'));
    }
    // (what a drop is thrown with is the number of its colour; −1 = it leaves no trace)
    this.drops = new Drops(quality.tier.density < 0.5 ? 320 : 760, wet, () => 0.02, (x, z, size, tag) => {
      if (tag >= 0 && (Math.random() < 0.3 || size > 0.15)) this.spill(x, z, size * (1.8 + Math.random() * 2.4), PAINT[tag]);
    });
    this.drops.gravity = 15;
    this.root.add(this.spots, this.drops.mesh);
    const shapes = [0.4, 2.1, 3.8, 5.5, 7.2, 8.9].map((k) => puddle(k, 54).rotateX(PI / 2));
    const inks = PAINT.map((color) => new THREE.MeshPhysicalMaterial({ color, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.03, fog: false }));
    const rng = new Rng(4);
    for (let i = 0; i < 34; i++) {
      const o = new THREE.Mesh(shapes[i % shapes.length], inks[(i * 3 + (i >> 2)) % inks.length]);
      o.visible = false;
      this.lens.add(o);
      // the first three hit where one looks, the others fill what's left (a grid, shaken)
      const [x, y] = i < 3 ? [[-0.27, 0.1], [0.3, -0.07], [0.04, 0.13]][i] : [(((i * 5) % 31) / 30 - 0.5) * 1.12 + rng.range(-0.03, 0.03), (((i * 7) % 5) / 4 - 0.5) * 0.44 + rng.range(-0.04, 0.04)];
      this.blobs.push({ o, x, y, size: i < 3 ? 0.13 : rng.range(0.14, 0.23), r: 1, k: -1, wait: 0, run: 0 });
    }
    cam.add(this.lens);
  }

  /** A tongue of paint: one thick drop, and smaller and smaller ones after it. */
  strand(at: THREE.Vector3, vel: THREE.Vector3, size: number, ink: number): void {
    const p = new THREE.Vector3();
    const v = new THREE.Vector3();
    for (let i = 0; i < 9; i++) {
      const k = i / 8;
      v.copy(vel).multiplyScalar(1 - k * 0.15);
      p.copy(at).addScaledVector(vel, -k * 0.05);
      p.x += (Math.random() - 0.5) * 0.06 * k;
      p.y += (Math.random() - 0.5) * 0.06 * k;
      this.drops.throw(p, v, size * (1 - 0.74 * k ** 0.7), PAINT[ink], ink);
    }
  }
  /** A puddle that spreads. */
  spill(x: number, z: number, r: number, color: string): void {
    const i = this.n++ % this.spots.count;
    this.spots.setColorAt(i, new THREE.Color(color));
    this.spots.instanceColor!.needsUpdate = true;
    this.grow.push({ i, k: 0, r, m: [x, z, Math.random() * 6.3, 0.8 + Math.random() * 0.4], h: 0.05 + (this.n % 17) * 0.004 });
  }
  /** Splat, right in the face of whoever watches: `all` = until nothing can be seen. */
  hit(all = false): void {
    this.blobs.forEach((b, i) => {
      if (all === i < 3) return;
      b.o.position.set(b.x, b.y, -1 + i * 0.003);
      b.o.rotation.z = Math.random() * 6;
      b.r = b.size;
      b.k = 0;
      b.wait = all ? (i - 3) * 0.026 : i * 0.16;
      b.run = 0;
    });
  }
  clean(): void {
    this.drip.visible = false;
    for (const b of this.blobs) {
      b.k = -1;
      b.o.visible = false;
    }
    this.m4.makeScale(0, 0, 0);
    for (let i = 0; i < this.spots.count; i++) this.spots.setMatrixAt(i, this.m4);
    this.spots.instanceMatrix.needsUpdate = true;
    this.grow.length = 0;
    this.n = 0;
  }

  update(dt: number): void {
    this.drops.update(dt);
    for (const g of [...this.grow]) {
      g.k = Math.min(1, g.k + dt * 3.4);
      const r = g.r * (1 - (1 - g.k) ** 3);
      this.m4.compose(new THREE.Vector3(g.m[0], 0.004, g.m[1]), this.q.setFromAxisAngle(new THREE.Vector3(0, 1, 0), g.m[2]), new THREE.Vector3(r * g.m[3], g.h, r));
      this.spots.setMatrixAt(g.i, this.m4);
      if (g.k >= 1) this.grow.splice(this.grow.indexOf(g), 1);
      this.spots.instanceMatrix.needsUpdate = true;
    }
    for (const b of this.blobs) {
      if (b.k < 0) continue;
      b.wait -= dt;
      if (b.wait > 0) continue;
      b.k = Math.min(1, b.k + dt * 6);
      b.run += dt;
      const s = b.r * (b.k < 1 ? b.k * (2.4 - 1.4 * b.k) : 1);
      b.o.visible = true;
      b.o.scale.set(s, s * (1 + b.run * 0.08), s * 0.16);
      b.o.position.y -= dt * 0.02 * b.run;
    }
  }
}

// ───────────────────────────── the western town ─────────────────────────────

export class West implements FilmSet {
  readonly root = new THREE.Group();
  readonly yarn: THREE.Group;

  constructor(mats: Mats) {
    const b = new Build();
    b.add(mats.get('sand', 2.2, { bump: 1.2 }), flat(new THREE.PlaneGeometry(300, 200)), '#b9783f', [0, -0.05, 0]);
    b.into(this.root);
    // two streets after each other: it's a long way to the other one
    for (const z of [0, -8.4, 8.4]) {
      const s = street(z ? 0 : 2);
      s.rotation.y = 0;
      s.position.z += z;
      this.root.add(s);
    }
    const t = town(mats);
    t.position.z = -3.4;
    this.root.add(t, mountains(-120, 300, 13, '#7a2f2a', 14, 36), mountains(-95, 300, 7, '#56202a', 27, 60));
    this.yarn = yarn(mats);
    this.root.add(this.yarn);
    enableShadows(this.root);
  }
}

// ───────────────────────────── the bowling alley ─────────────────────────────

const PLANKS = /* glsl */ `
  float u = vMw.x * 2.6;
  float id = floor(u);
  float e = fwidth(u) * 1.2 + 0.02;
  float edge = smoothstep(0.5 - e, 0.5, abs(fract(u) - 0.5));
  float grain = mNoise(vec2(vMw.x * 26.0 + id * 7.0, vMw.z * 1.3 + id * 3.0));
  float tone = 0.75 + 0.4 * mHash(vec2(id, floor(vMw.z / 5.0 + mHash(vec2(id, 3.0)) * 5.0)));
  diffuseColor.rgb = vec3(0.34, 0.17, 0.075) * tone * (0.8 + 0.35 * grain) * (1.0 - edge * 0.75);
  mShine = 1.0 - edge * 0.6;
`;

export class Alley implements FilmSet {
  readonly root = new THREE.Group();
  readonly floor: Mirror;
  /** The pins, and how far they have got up (0 = they lie there, 1 = they stand). */
  readonly pins: { o: THREE.Group; x: number; z: number; up: number; to: number; way: number; hop: number }[] = [];
  private readonly sign: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly red = new THREE.Color('#ff2338').multiplyScalar(2.6);
  private t = 0;
  /** The sign has a loose connection. */
  flicker = 1;

  constructor(mats: Mats) {
    this.floor = new Mirror(new THREE.PlaneGeometry(70, 60), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.26 }), { straight: 0.1, along: 0.8, blur: 7, paint: PLANKS, head: MAT_NOISE, key: 'planks' });
    this.floor.mesh.rotation.x = -PI / 2;
    this.floor.mesh.position.z = -8;
    this.root.add(this.floor.mesh);
    const b = new Build();
    b.add(mats.get('plaster', 2, { bump: 0.25 }), box(70, 16, 0.5, 0.05, 1), '#2b2436', [0, 8, -17]);
    b.add(mats.get('gloss'), box(24, 5.4, 0.8, 0.2), stripes(['#6d1c3f', '#48133a'], 1.3), [0, 9.4, -15.6]);
    for (const s of [-1, 1]) {
      b.add(mats.get('varnish', 1), box(0.8, 9, 6, 0.12), '#4a2416', [s * 11.6, 4.5, -13.4]);
      for (let i = 0; i < 5; i++) b.add(mats.get('gloss'), box(1.3, 0.5, 40, 0.18), i % 2 ? '#1a1524' : '#30203a', [s * (7.5 + i * 3.2), 0.12, 0]);
    }
    b.into(this.root);
    enableShadows(this.root);
    this.floor.mesh.castShadow = false;
    // KEGLER, in red glass tubes
    this.sign = new THREE.Mesh(lettering('KEGLER', { height: 2.3, depth: 0.12, bevel: 0.05, gap: 0.16, weight: 600 }), new THREE.MeshBasicMaterial({ color: this.red, fog: true }));
    this.sign.position.set(0, 8.4, -14.9);
    this.sign.userData.noShadow = true;
    const lamps = bulbs(rims('KEGLER', 0.8, { height: 2.3, gap: 0.16, weight: 600 }).map(([x, y], n) => ({ x, y: y + 8.4, z: -14.6, n, color: '#ffb0a0' })), 0.05);
    this.root.add(this.sign, lamps);
    const pin = pinGeometry('slik', mats, false, false);
    const row = [[0, 0], [-0.75, -1.3], [0.75, -1.3], [-1.5, -2.6], [0, -2.6], [1.5, -2.6], [-2.25, -3.9], [-0.75, -3.9], [0.75, -3.9], [2.25, -3.9]];
    const rng = new Rng(12);
    for (const [x, z] of row) {
      const o = new THREE.Group();
      const m = new THREE.Mesh(pin.geo, pin.mat);
      m.position.y = PIN_MID;
      m.castShadow = m.receiveShadow = true;
      o.add(m);
      this.root.add(o);
      this.pins.push({ o, x: x * 1.25, z: z * 1.05 - 4, up: 0, to: 0, way: rng.range(0, 6.3), hop: 0 });
    }
    this.pins[0].way = 1.2;
  }

  /** Nobody has moved yet. */
  lie(): void {
    for (const p of this.pins) p.up = p.to = p.hop = 0;
  }

  update(dt: number): void {
    this.t += dt;
    const { t } = this;
    // (an old neon sign that is getting tired: it sinks and comes back, it doesn't blink)
    const on = (0.78 + 0.22 * Math.sin(t * 2.1)) * this.flicker;
    this.sign.material.color.copy(this.red).multiplyScalar(on);
    for (const p of this.pins) {
      p.up += Math.sign(p.to - p.up) * Math.min(Math.abs(p.to - p.up), dt * 1.5);
      const k = p.up;
      // it pulls itself up jerkily, a bit too far, and stands there trembling
      const e = k <= 0 ? 0 : k >= 1 ? 1 : k + 0.09 * Math.sin(k * 21) * (1 - k);
      const lie = (1 - e) * (PI / 2 - 0.08);
      p.hop = Math.max(0, p.hop - dt * 3.2);
      p.o.position.set(p.x, 0.48 * (1 - e) + Math.sin(p.hop * PI) * 0.5, p.z);
      p.o.rotation.set(0, 0, 0);
      p.o.rotateY(p.way * (1 - e));
      p.o.rotateX(-lie);
      p.o.rotateY(p.way * 0.6 * (1 - e));
      p.o.rotation.z += k > 0.02 && k < 1 ? Math.sin(t * 34 + p.way) * 0.03 : 0;
    }
  }
}

// ───────────────────────────── gold on black ─────────────────────────────

/** One title card: two lines in solid gold. */
export interface Card {
  root: THREE.Group;
  lines: THREE.Mesh[];
  /** How wide the widest line is. */
  wide: number;
}

/** Nothing. In the middle of it: gold letters. */
export class Darkness implements FilmSet {
  readonly root = new THREE.Group();
  readonly cards = new Map<string, Card>();
  readonly gold: THREE.MeshStandardMaterial;
  /** The film company's mark. */
  readonly logo = new THREE.Group();
  readonly ring: THREE.Mesh;
  private t = 0;

  constructor(shine: THREE.Texture) {
    this.gold = new THREE.MeshStandardMaterial({ color: '#f7a836', metalness: 1, roughness: 0.2, envMap: shine, envMapIntensity: 1.02 });
    this.ring = new THREE.Mesh(gear(), this.gold);
    this.logo.add(this.ring);
    this.root.add(this.logo);
    this.logo.visible = false;
  }

  /** Cast a card in gold. (Once, before the film starts.) */
  cast(key: string, lines: string[], size = [1, 1], gap = 0.55): Card {
    const root = new THREE.Group();
    let y = 0;
    let wide = 0;
    const heights = lines.map((_, i) => size[i] ?? 1);
    const all = heights.reduce((a, h) => a + h, 0) + gap * (lines.length - 1);
    y = all / 2;
    const meshes = lines.map((text, i) => {
      const geo = lettering(text, { height: heights[i], depth: 0.26, bevel: 0.05, gap: 0.07, font: FONT_FILM });
      geo.computeBoundingBox();
      wide = Math.max(wide, geo.boundingBox!.max.x - geo.boundingBox!.min.x);
      const m = new THREE.Mesh(geo, this.gold);
      y -= heights[i];
      m.position.y = y;
      y -= gap;
      root.add(m);
      return m;
    });
    root.visible = false;
    this.root.add(root);
    const card = { root, lines: meshes, wide };
    this.cards.set(key, card);
    return card;
  }

  /** Only this one (null = none), scaled so that it's as wide as it should be. */
  show(key: string | null, wide = 13): Card | null {
    let out: Card | null = null;
    for (const [k, c] of this.cards) {
      c.root.visible = k === key;
      if (k !== key) continue;
      out = c;
      c.root.scale.setScalar(Math.min(1.7, wide / c.wide));
      for (const l of c.lines) {
        l.visible = true;
        l.scale.setScalar(1);
        l.position.z = 0;
      }
    }
    this.logo.visible = key === 'logo';
    return out;
  }

  update(dt: number): void {
    this.t += dt;
    // the studio's lamps go past, and the light runs along every edge
    this.gold.envMapRotation.set(0.12 * Math.sin(this.t * 0.7), this.t * 0.62, 0);
    if (this.logo.visible) this.ring.rotation.z -= dt * 0.35;
  }
}

/** A cogwheel with holes in it like those of a film reel. */
function gear(): THREE.BufferGeometry {
  const s = new THREE.Shape();
  const n = 18;
  const step = (PI * 2) / n;
  for (let i = 0; i < n; i++) {
    const a = i * step;
    for (const [u, r] of [[0, 3.05], [0.22, 3.05], [0.3, 3.42], [0.68, 3.42], [0.76, 3.05]]) {
      const [x, y] = [Math.cos(a + u * step) * r, Math.sin(a + u * step) * r];
      if (i === 0 && u === 0) s.moveTo(x, y);
      else s.lineTo(x, y);
    }
  }
  s.closePath();
  const hole = new THREE.Path();
  hole.absarc(0, 0, 2.35, 0, PI * 2, true);
  s.holes.push(hole);
  for (let i = 0; i < 9; i++) {
    const h = new THREE.Path();
    const a = (i / 9) * PI * 2;
    h.absarc(Math.cos(a) * 2.7, Math.sin(a) * 2.7, 0.17, 0, PI * 2, true);
    s.holes.push(h);
  }
  return new THREE.ExtrudeGeometry(s, { depth: 0.34, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.06, bevelSegments: 3, curveSegments: 40 }).translate(0, 0, -0.17);
}

/** A cat's collar, more or less: stars that turn round the mark. */
export function starRing(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * PI * 2;
    b.add(mats.get('glow'), ball(0.045, 8, 6), (_x, _y, _z, c) => c.set('#ffd98a').multiplyScalar(2.4), [Math.cos(a) * 3.9, Math.sin(a) * 3.9, 0]);
  }
  b.into(g);
  return g;
}

/** What is written, and how big the two lines are. */
export function castAll(d: Darkness): (() => void)[] {
  const jobs = Object.entries(T.cards).map(([k, lines]) => () => void d.cast(k, lines));
  jobs.push(() => {
    const c = d.cast('logo', [T.company, T.motto], [1, 0.4], 0.5);
    c.root.position.y = -4.75;
  });
  jobs.push(() => void d.cast('name', T.name, [1, 1.9], 0.5));
  jobs.push(() => void d.cast('tonight', [T.tonight], [1]));
  jobs.push(() => void d.cast('after', T.after, [1.7, 1], 0.6));
  return jobs;
}
