import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import type { TeamId } from '../../config.ts';
import { ORME, ORME_BOX } from '../../content/spil/orme.ts';
import { fair } from '../../engine/fair.ts';
import type { Btn } from '../../engine/input.ts';
import { Kurt3D } from '../../engine/kurt3d.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { pick } from '../../engine/util.ts';
import { Rng, canvasTex, merge } from '../kit.ts';
import { ArcadeGame, type ArcadeSpec, type Player } from './arcade.ts';
import { DRESS, type StyleName } from './gens.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  ORMEFESTEN. Worms with the family's own heads eat their way through a
//  layer cake. The cream keeps their tracks. Run your head into another worm
//  and you turn into sweets for everybody else.
// ─────────────────────────────────────────────────────────────────────────────

/** Half the top of the cake. */
const W = 13.4;
const H = 7.7;
/** Between two balls of a worm, and between two points of its path. */
const GAP = 0.44;
const STEP = 0.1;
const MAX_BALLS = 92;
const START = 10;
const SWEETS = 260;

type BoxKind = keyof typeof ORME_BOX;

interface Worm {
  /** null = the Kurt worm. */
  p: Player | null;
  team: TeamId | null;
  x: number;
  z: number;
  /** Heading: 0 = towards the viewer, turning left. */
  a: number;
  /** Where it has been, newest first: x, z, x, z … one point per STEP. */
  path: number[];
  /** How far it has come since the last point. */
  since: number;
  /** What counts: sweets eaten, plus the ones it began with. */
  len: number;
  /** The length you see grows a little slower. */
  shown: number;
  alive: boolean;
  gone: number;
  safe: number;
  boost: boolean;
  burn: number;
  /** Swallowed sweets on their way through: how far down. */
  lumps: number[];
  balls: THREE.InstancedMesh;
  head: THREE.Group;
  colors: THREE.Color[];
  chili: number;
  magnet: number;
  ghost: number;
  saks: boolean;
  dizzy: number;
  /** For so long after a bounce it can only slide along the edge. */
  rimT: number;
  aim: number;
  /** Where the face points. */
  look: number;
  thinkT: number;
  bubble: THREE.Mesh<THREE.SphereGeometry, THREE.MeshBasicMaterial>;
  mark: THREE.Sprite;
}

interface Sweet {
  x: number;
  z: number;
  y: number;
  vx: number;
  vz: number;
  vy: number;
  kind: number;
  value: number;
  t: number;
  spin: number;
  on: boolean;
}

export class WormGame extends ArcadeGame {
  protected readonly kind = 'worm';
  protected readonly music = 'groove' as const;
  private field = new THREE.Group();
  private worms: Worm[] = [];
  private sweets: Sweet[] = [];
  private sweetMesh: THREE.InstancedMesh[] = [];
  private boxes: { kind: BoxKind; x: number; z: number; t: number; group: THREE.Group; y: number; vy: number }[] = [];
  private boxT = 6;
  private bollT = 9;
  private feedT = 0;
  private scoreT = 0;
  private fork: { root: THREE.Group; cake: THREE.Group; shade: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>; t: number; x: number; z: number; who?: Worm; hit: boolean } | null = null;
  private forkT = 9;
  private kurt: Kurt3D | null = null;
  private tex = new Map<string, THREE.Texture>();
  private wicks: { m: THREE.Mesh; p: number }[] = [];
  private saidLong = false;

  protected describe(): ArcadeSpec {
    const r = this.row;
    return {
      title: 'ORMEFESTEN',
      icon: '🐍',
      sub: ['Med chili og sakse', 'Pas på gaflen!', 'Kurt-ormen er sulten'][r],
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: 'Styr ormen' },
        { icon: 'A', text: 'Hold nede: sus afsted' },
        { icon: '📏', text: 'Længste orme vinder' },
      ],
      rules: [ORME.rule1, ORME.rule2, r > 0 ? [ORME.row2, ORME.row3][r - 1] : ORME.rule3],
      variant: [ORME.row1, ORME.row2, ORME.row3][r],
      seconds: 52,
    };
  }

  // ═════════════════════════════ the cake ═════════════════════════════

  protected build(): void {
    const hall = this.makeHall({ a: '#ff5fa8', b: '#5fd4ff', hx: W + 4, hz: H + 4, shadows: W + 4, light: 1.02, ambient: 0.3 });
    const soft = this.makeSoft({ w: W * 2 + 1, h: H * 2 + 1, kind: 'cream', color: '#e08aa4', underMap: jam(W * 2 + 1, H * 2 + 1), depth: 0.5, heal: 15 });
    this.field.add(soft.mesh);
    this.buildCake();
    this.buildSweets();
    for (const p of this.players) this.worms.push(this.makeWorm(p));
    if (this.row === 2) this.worms.push(this.makeWorm(null));
    for (const w of this.worms) this.spawn(w, true);
    for (let i = 0; i < 90; i++) this.dropSweet((Math.random() * 2 - 1) * (W - 1.2), (Math.random() * 2 - 1) * (H - 1.2), 1, 0);
    this.view.scene.add(this.field);
    this.inStock(this.crate('boll'), this.crate('chili'));
    if (this.row) {
      const { root, shade } = this.makeFork();
      this.inStock(root, shade);
    }
    // a ghost is something one sees through, and that takes another shader
    for (const w of [this.worms[0], this.worms.find((x) => !x.p)]) {
      if (!w) continue;
      const pale = w.balls.clone();
      pale.material = (w.balls.material as THREE.Material).clone();
      (pale.material as THREE.Material).transparent = true;
      this.inStock(pale);
    }
    hall.shadows(this.field);
    this.view.pipe.setBloom([0.7, 0.5, 1.5]);
    this.frame({ hx: W + 1.5, hz: H + 1.35, pitch: 53, fov: 27, y: 0.4 });
    this.layer.classList.add('ormefest');
    this.drawAll(0);
  }

  private readonly glaze = new THREE.MeshStandardMaterial({ color: '#e08aa4', roughness: 0.4 });
  private buildCake(): void {
    // the glaze stands round the edge; inside it is the soft ground
    const glaze = this.glaze;
    for (const s of [-1, 1]) {
      const long = new THREE.Mesh(new RoundedBoxGeometry(W * 2 + 2.3, 0.75, 0.95, 4, 0.24), glaze);
      long.position.set(0, -0.44, s * (H + 0.68));
      const short = new THREE.Mesh(new RoundedBoxGeometry(0.95, 0.75, H * 2 + 2.3, 4, 0.24), glaze);
      short.position.set(s * (W + 0.68), -0.44, 0);
      this.field.add(long, short);
    }
    // the layers you see from the side
    const layers: [string, number, number][] = [
      ['#e2ab5a', 0.95, -0.12],
      ['#c81f3f', 0.28, -0.05],
      ['#fff3e2', 0.4, 0.04],
      ['#e2ab5a', 0.95, -0.12],
      ['#fff3e2', 0.5, 0.06],
    ];
    let y = -0.66;
    for (const [color, h, out] of layers) {
      const m = new THREE.Mesh(new RoundedBoxGeometry(W * 2 + 2.3 + out, h, H * 2 + 2.3 + out, 4, Math.min(0.24, h * 0.45)), new THREE.MeshStandardMaterial({ color, roughness: color === '#e2ab5a' ? 0.95 : 0.45 }));
      m.position.y = y - h / 2;
      this.field.add(m);
      y -= h * 0.96;
    }
    const plate = new THREE.Mesh(
      new THREE.LatheGeometry([[0, 0], [16.5, 0], [18.6, 0.55], [18.9, 0.5], [16.8, -0.25], [6, -0.4], [5, -1.4], [3, -5], [0, -5]].map(([a, b]) => new THREE.Vector2(a, b)), 96),
      new THREE.MeshStandardMaterial({ color: '#dfe6f5', roughness: 0.16, metalness: 0.75, side: THREE.DoubleSide }),
    );
    plate.scale.set(1, 1, 0.68);
    plate.position.y = y;
    this.field.add(plate);
    const lace = new THREE.Mesh(new THREE.PlaneGeometry(35.6, 24.4).rotateX(-Math.PI / 2), new THREE.MeshStandardMaterial({ map: doily(), transparent: true, alphaTest: 0.3, roughness: 0.9 }));
    lace.position.y = y + 0.1;
    this.field.add(lace);

    // whipped cream piped round the edge, every third with a berry on top
    const spots: [number, number][] = [];
    const [ex, ez] = [W + 0.55, H + 0.55];
    const nx = 18;
    const nz = 10;
    for (let i = 0; i < nx; i++) spots.push([-ex + (i / nx) * ex * 2, -ez], [ex - (i / nx) * ex * 2, ez]);
    for (let i = 0; i < nz; i++) spots.push([ex, -ez + (i / nz) * ez * 2], [-ex, ez - (i / nz) * ez * 2]);
    const puffs = new THREE.InstancedMesh(rosette(), new THREE.MeshStandardMaterial({ color: '#fff4e6', roughness: 0.42 }), spots.length);
    const mx = new THREE.Matrix4();
    const berries: [number, number, number][] = [];
    const blue: [number, number, number][] = [];
    const rng = new Rng(3);
    spots.forEach(([x, z], i) => {
      const s = rng.range(0.92, 1.08);
      puffs.setMatrixAt(i, mx.makeRotationY(rng.next() * 6).scale(new THREE.Vector3(s, s, s)).setPosition(x, 0, z));
      if (i % 4 === 0) berries.push([x, 0.72 * s, z]);
      else if (i % 4 === 2) blue.push([x, 0.86 * s, z]);
    });
    puffs.computeBoundingSphere();
    this.field.add(puffs);
    // strawberries and blueberries
    const straw = new THREE.LatheGeometry([[0, -0.5], [0.13, -0.42], [0.33, -0.1], [0.38, 0.14], [0.28, 0.34], [0, 0.38]].map(([a, b]) => new THREE.Vector2(a, b)), 20);
    const seeds = canvasTex(128, 128, (g) => {
      g.fillStyle = '#d3122f';
      g.fillRect(0, 0, 128, 128);
      g.fillStyle = '#ffd66b';
      for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) g.fillRect(c * 16 + (r % 2) * 8 + 5, r * 16 + 5, 3, 6);
    });
    const red = new THREE.InstancedMesh(straw, new THREE.MeshStandardMaterial({ map: seeds, roughness: 0.28 }), berries.length);
    const leaf = new THREE.InstancedMesh(new THREE.ConeGeometry(0.3, 0.16, 6), new THREE.MeshStandardMaterial({ color: '#3f9d3a', roughness: 0.6 }), berries.length);
    berries.forEach(([x, yy, z], i) => {
      const e = new THREE.Euler(rng.range(-0.4, 0.4) + Math.PI, rng.next() * 6, rng.range(-0.4, 0.4));
      mx.makeRotationFromEuler(e).setPosition(x, yy + 0.38, z);
      red.setMatrixAt(i, mx);
      leaf.setMatrixAt(i, mx.multiply(new THREE.Matrix4().makeTranslation(0, 0.4, 0)));
    });
    const bb = new THREE.InstancedMesh(new THREE.SphereGeometry(0.26, 18, 14), new THREE.MeshStandardMaterial({ color: '#3a3f9e', roughness: 0.45 }), blue.length * 3);
    blue.forEach(([x, yy, z], i) => {
      for (let k = 0; k < 3; k++) bb.setMatrixAt(i * 3 + k, mx.makeTranslation(x + Math.cos(k * 2.1 + i) * 0.24, yy + 0.05 + (k === 2 ? 0.12 : 0), z + Math.sin(k * 2.1 + i) * 0.24));
    });
    for (const im of [red, leaf, bb]) {
      im.computeBoundingSphere();
      this.field.add(im);
    }

    // birthday candles in the corners and along the back
    const wax = canvasTex(64, 64, (g) => {
      g.fillStyle = '#ffffff';
      g.fillRect(0, 0, 64, 64);
      g.strokeStyle = '#ff5fa8';
      g.lineWidth = 11;
      for (let i = -2; i < 5; i++) {
        g.beginPath();
        g.moveTo(i * 32 - 10, 74);
        g.lineTo(i * 32 + 54, -10);
        g.stroke();
      }
    }, { repeat: [2, 4] });
    const waxM = new THREE.MeshStandardMaterial({ map: wax, roughness: 0.35 });
    const fire = new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffb648').multiplyScalar(2.4) });
    const drop = new THREE.LatheGeometry([[0, -0.3], [0.13, -0.16], [0.15, 0], [0.08, 0.24], [0, 0.46]].map(([a, b]) => new THREE.Vector2(a, b)), 14);
    for (const [x, z] of [[-W - 0.5, -H - 0.5], [W + 0.5, -H - 0.5], [-W * 0.5, -H - 0.75], [0, -H - 0.75], [W * 0.5, -H - 0.75]]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.21, 0.21, 2.6, 20), waxM);
      c.position.set(x, 1.5, z);
      const f = new THREE.Mesh(drop, fire);
      f.position.set(x, 3.2, z);
      f.userData.noShadow = true;
      this.field.add(c, f);
      this.wicks.push({ m: f, p: x * 3 });
    }
  }

  private buildSweets(): void {
    const twist = merge(new THREE.SphereGeometry(0.3, 18, 14), new THREE.ConeGeometry(0.2, 0.26, 10, 1, true).rotateZ(Math.PI / 2).translate(0.42, 0, 0), new THREE.ConeGeometry(0.2, 0.26, 10, 1, true).rotateZ(-Math.PI / 2).translate(-0.42, 0, 0));
    const star = new THREE.Shape();
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const r = i % 2 ? 0.2 : 0.4;
      if (i) star.lineTo(Math.sin(a) * r, Math.cos(a) * r);
      else star.moveTo(Math.sin(a) * r, Math.cos(a) * r);
    }
    star.closePath();
    const geos: THREE.BufferGeometry[] = [
      twist,
      new THREE.TorusGeometry(0.25, 0.13, 12, 22),
      new RoundedBoxGeometry(0.5, 0.5, 0.5, 3, 0.13),
      new THREE.ExtrudeGeometry(star, { depth: 0.16, bevelEnabled: true, bevelSize: 0.05, bevelThickness: 0.05, bevelSegments: 3 }).translate(0, 0, -0.08),
    ];
    const cols = ['#ff3d6e', '#ffc21f', '#36d67a', '#38a8ff', '#b65cff', '#ff7a2f', '#ff8ad0', '#2fe0d0'];
    const c = new THREE.Color();
    for (const g of geos) {
      const im = new THREE.InstancedMesh(g, new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.16, clearcoat: 0.7, clearcoatRoughness: 0.12 }), SWEETS / 4);
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      for (let i = 0; i < im.count; i++) im.setColorAt(i, c.set(cols[(i * 5 + (i >> 3)) % cols.length]));
      this.field.add(im);
      this.sweetMesh.push(im);
    }
    for (let i = 0; i < SWEETS; i++) this.sweets.push({ x: 0, z: 0, y: 0, vx: 0, vz: 0, vy: 0, kind: i % 4, value: 1, t: 0, spin: Math.random() * 7, on: false });
  }

  private makeWorm(p: Player | null): Worm {
    const team = p ? new THREE.Color(p.color) : new THREE.Color('#c8d2e6');
    const second = p ? (p.slot === 0 ? '#ffffff' : '#2a1f45') : '#4a5670';
    const mat = p ? new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.32, clearcoat: 0.55, clearcoatRoughness: 0.2 }) : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.18, metalness: 0.9 });
    const balls = new THREE.InstancedMesh(new THREE.SphereGeometry(1, 22, 16), mat, MAX_BALLS);
    balls.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    balls.frustumCulled = false;
    balls.count = 0;
    const colors = [team, new THREE.Color(second)];
    this.rings(balls, colors);
    const head = new THREE.Group();
    this.field.add(balls, head);
    if (p) {
      // only the head of the figure: the rest has become a worm
      for (const c of p.fig.body.children) c.visible = c === p.fig.head;
      p.fig.ring.visible = p.fig.shadow.visible = false;
      p.fig.root.position.set(0, -1.86, 0);
      p.fig.root.rotation.set(0, 0, 0);
      p.fig.root.scale.setScalar(1);
      head.add(p.fig.root);
    } else {
      this.kurt = new Kurt3D();
      this.kurt.root.visible = true;
      this.kurt.root.scale.setScalar(0.62);
      this.kurt.root.position.y = -1.1;
      head.add(this.kurt.root);
    }
    const bubble = new THREE.Mesh(new THREE.SphereGeometry(1, 28, 18), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.22, depthWrite: false, blending: THREE.AdditiveBlending }));
    bubble.userData.noShadow = true;
    bubble.visible = false;
    const mark = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.emoji('✂️', null), transparent: true, depthTest: false }));
    mark.scale.setScalar(1.3);
    mark.visible = false;
    mark.renderOrder = 8;
    this.field.add(bubble, mark);
    return { p, team: p?.team ?? null, x: 0, z: 0, a: 0, path: [], since: 0, len: START, shown: START, alive: true, gone: 0, safe: 0, boost: false, burn: 0, lumps: [], balls, head, colors, chili: 0, magnet: 0, ghost: 0, saks: false, dizzy: 0, rimT: 0, aim: 0, look: 0, thinkT: 0, bubble, mark };
  }

  private spawn(w: Worm, first = false): void {
    if (w.p) {
      const s = w.team === 'kids' ? -1 : 1;
      w.x = s * (W - 3.2);
      w.z = this.perTeam === 1 ? 0 : w.p.slot === 0 ? -H * 0.45 : H * 0.45;
      w.a = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      w.len = START;
    } else {
      w.x = 0;
      w.z = -H + 1.5;
      w.a = Math.PI / 2;
      w.len = 46;
    }
    if (!first) {
      // somewhere quiet
      let best = -1;
      const [x0, z0] = [w.x, w.z];
      for (let i = 0; i < 9; i++) {
        const x = i ? (Math.random() * 2 - 1) * (W - 3) : x0;
        const z = i ? (Math.random() * 2 - 1) * (H - 2) : z0;
        let near = 99;
        for (const o of this.worms) if (o !== w && o.alive) for (let k = 0; k < o.path.length; k += 10) near = Math.min(near, Math.hypot(o.path[k] - x, o.path[k + 1] - z));
        if (near > best) {
          best = near;
          w.x = x;
          w.z = z;
        }
      }
      w.a = Math.atan2(-w.x, -w.z);
    }
    w.path = [];
    for (let i = 0; i < 60; i++) w.path.push(w.x - Math.sin(w.a) * i * STEP * 0.35, w.z - Math.cos(w.a) * i * STEP * 0.35);
    w.since = 0;
    w.shown = first ? w.len : 2;
    w.alive = true;
    w.safe = first ? 1.5 : 2.6;
    w.chili = w.magnet = w.ghost = w.dizzy = 0;
    w.saks = false;
    w.lumps = [];
    w.head.visible = true;
    w.head.scale.setScalar(0.01);
    w.p?.fig.mood('happy', 1);
  }

  /** How long a worm is in the world, and how thick. */
  private long(w: Worm): number {
    return Math.min((MAX_BALLS - 1) * GAP, 1.6 + w.shown * 0.17 + Math.sqrt(w.shown) * 0.35);
  }
  private fat(w: Worm): number {
    return 0.5 + Math.min(0.3, w.shown * 0.0032) + (w.p ? 0 : 0.14);
  }

  /** Three balls of one colour, three of the other, and so on. */
  private rings(balls: THREE.InstancedMesh, [a, b]: THREE.Color[]): void {
    for (let i = 0; i < MAX_BALLS; i++) balls.setColorAt(i, Math.floor(i / 3) % 2 ? b : a);
    balls.instanceColor!.needsUpdate = true;
  }

  protected onDress(style: StyleName): void {
    const old = !!DRESS[style].plain;
    // Where there are no colours the teams get patterns, like the balls in pool: the
    // children's worms are plain, the parents' are striped (and nothing is black on black).
    // ("But why is everything brown?" It's a chocolate cake now.)
    for (const m of [this.glaze, this.soft!.mesh.material]) m.color.set(style === 'brown' ? '#6a3d22' : '#e08aa4');
    const night = style === 'onebit' || style === 'ascii';
    const day = style === 'gameboy';
    const tone = (k: number) => new THREE.Color().setScalar(k);
    for (const w of this.worms) {
      const main = tone(night ? 1 : 0.015);
      const other = w.team === 'kids' ? main : tone(night ? 0.045 : 0.9);
      this.rings(w.balls, night || day ? [w.team ? main : tone(0.3), other] : w.colors);
      const m = w.balls.material as THREE.MeshStandardMaterial;
      m.roughness = old ? 0.9 : w.p ? 0.32 : 0.18;
      m.color.setScalar(this.isDark(style) ? 7 : night ? 3 : 1);
      if (night) w.p?.fig.dim(2.5);
    }
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected begin(): void {
    this.syncScore();
  }

  protected press(p: Player, btn: Btn): void {
    const w = this.worms.find((x) => x.p === p);
    if (!w?.alive) return;
    if (btn === 'A') this.sound('whoosh', { pitch: 1.4, vol: 0.35 });
    else if (btn === 'B') {
      p.fig.mood(pick(['happy', 'wow', 'dizzy'] as const), 0.8);
      this.sound('pop', { pitch: 1.4 + Math.random() * 0.5, vol: 0.4 });
    }
  }

  protected tick(dt: number): void {
    for (const w of this.worms) this.move(w, dt);
    this.crashes();
    this.eat(dt);
    this.feed(dt);
    this.runFork(dt);
    this.scoreT -= dt;
    if (this.scoreT <= 0) {
      this.scoreT = 0.2;
      this.syncScore();
    }
  }

  private syncScore(): void {
    for (const t of TEAM_IDS) {
      let n = 0;
      for (const w of this.worms) if (w.team === t && w.alive) n += Math.round(w.len);
      if (n !== this.score[t]) this.setPoints(t, n);
    }
    this.settleTie();
  }
  protected scoreText(team: TeamId): string {
    return `${this.score[team]}`;
  }

  /** Only crumbs against a giant: then what one needs against giants lands a bit closer to them, and a bit more often. */
  private get tiny(): TeamId | null {
    const { kids, adults } = this.score;
    if (Math.abs(kids - adults) < 40) return null;
    return kids * 2 < adults ? 'kids' : adults * 2 < kids ? 'adults' : null;
  }

  private move(w: Worm, dt: number): void {
    if (!w.alive) {
      w.gone -= dt;
      if (w.gone <= 0) this.spawn(w);
      return;
    }
    const help = w.team ? fair.help(w.team) : 0;
    w.safe -= dt;
    w.chili -= dt;
    w.magnet -= dt;
    w.ghost -= dt;
    w.dizzy -= dt;
    w.rimT -= dt;
    let boost = false;
    if (w.p) {
      const { x, y } = w.p.move;
      if (Math.hypot(x, y) > 0.3 && w.dizzy <= 0) w.aim = Math.atan2(x, y);
      boost = w.p.a && w.len > START - 4;
    } else this.steerKurt(w, dt);
    const hot = w.chili > 0;
    w.boost = boost || hot;
    const turn = (w.p ? 4.7 + 0.7 * help : 2.6) * (w.boost ? 0.82 : 1);
    const d = Math.atan2(Math.sin(w.aim - w.a), Math.cos(w.aim - w.a));
    w.a += THREE.MathUtils.clamp(d, -turn * dt, turn * dt);
    const v = (w.p ? (w.boost ? (hot ? 12.4 : 10.6) : 6 + 0.3 * help) : 5) * dt;
    const [x0, z0] = [w.x, w.z];
    w.x += Math.sin(w.a) * v;
    w.z += Math.cos(w.a) * v;
    // boing: the cream round the edge is soft
    const r = this.fat(w) + 0.15;
    if (Math.abs(w.x) > W - r) {
      w.x = Math.sign(w.x) * (W - r);
      this.rim(w, -Math.sign(w.x), 0);
    }
    if (Math.abs(w.z) > H - r) {
      w.z = Math.sign(w.z) * (H - r);
      this.rim(w, 0, -Math.sign(w.z));
    }
    this.soft?.press(x0, z0, w.x, w.z, this.fat(w) * 1.08, 0.97);
    // remember the way
    w.since += Math.hypot(w.x - x0, w.z - z0);
    while (w.since >= STEP) {
      w.since -= STEP;
      w.path.unshift(w.x - Math.sin(w.a) * w.since, w.z - Math.cos(w.a) * w.since);
    }
    const keep = Math.ceil(this.long(w) / STEP) * 2 + 30;
    if (w.path.length > keep) w.path.length = keep;
    w.shown += (w.len - w.shown) * Math.min(1, dt * 3);
    w.lumps = w.lumps.map((l) => l + dt * 15).filter((l) => l < this.long(w));
    // rushing costs a bit of the tail
    if (boost && !hot) {
      w.burn += dt * 2.6;
      if (w.burn >= 1) {
        w.burn = 0;
        w.len = Math.max(START - 5, w.len - 1);
        const [tx, tz] = this.point(w, this.long(w));
        this.dropSweet(tx, tz, 1, 0.4);
      }
    }
    if (w.boost) {
      const back = this.point(w, 0.9);
      this.glow.emit(V.set(back[0], 0.6, back[1]), { count: hot ? 3 : 1, jitter: 0.3, spread: 1.4, vel: UP, colors: hot ? ['#ff5a1f', '#ffd23f', '#ff2a00'] : ['#ffffff', '#ffe9c0'], size: [0.16, 0.42], life: [0.2, 0.5], drag: 2 });
    }
    if (hot && w.p) {
      // fire out of the mouth
      const f = V.set(w.x + Math.sin(w.a) * 1.1, 0.75, w.z + Math.cos(w.a) * 1.1);
      this.glow.emit(f, { count: 4, jitter: 0.12, spread: 1.6, vel: V2.set(Math.sin(w.a) * 11, 1, Math.cos(w.a) * 11), colors: ['#ff3d00', '#ffb300', '#ffe97a'], size: [0.2, 0.55], life: [0.14, 0.34], drag: 2 });
    }
    if (!this.saidLong && w.p && w.len >= 90) {
      this.saidLong = true;
      this.comment(ORME.long);
    }
  }

  /**
   * Straight into the edge, and it throws you back; anybody who only leans on it
   * slides along it. (nx, nz) is the way from the edge into the field.
   */
  private rim(w: Worm, nx: number, nz: number): void {
    const [hx, hz] = [Math.sin(w.a), Math.cos(w.a)];
    const into = -(hx * nx + hz * nz);
    const side = hx * nz - hz * nx >= 0 ? 1 : -1;
    const [tx, tz] = [nz * side, -nx * side];
    // (the stick says the other way, and the shortest way round is through the edge: help it round)
    const round = Math.sin(w.aim) * tx + Math.cos(w.aim) * tz < -0.2;
    if (w.rimT > 0 || (into < 0.4 && !round)) {
      w.a = Math.atan2(tx, tz);
      return;
    }
    w.rimT = 0.5;
    w.a = round ? Math.atan2(nx * 0.5 - tx, nz * 0.5 - tz) : Math.atan2(hx + 2 * into * nx, hz + 2 * into * nz);
    w.aim = w.a;
    this.boing(w);
  }

  private boing(w: Worm): void {
    this.sound('bump', { pitch: 1.7, vol: 0.35 });
    this.bits.emit(V.set(w.x, 0.7, w.z), { count: 8, jitter: 0.3, spread: 3, vel: UP, gravity: 9, colors: ['#fff6ea', '#ffe3c8'], size: [0.16, 0.34], life: [0.3, 0.7] });
    if (w.p) this.show.input.rumble(w.p.team, 0.2, 0.2, 70, w.p.slot);
  }

  /** The place `d` units behind the nose. */
  private point(w: Worm, d: number): [number, number] {
    const f = Math.max(0, (d - w.since) / STEP);
    const i = Math.min(Math.floor(f), w.path.length / 2 - 2);
    if (i < 0) return [w.x, w.z];
    const k = Math.min(1, f - i);
    const p = w.path;
    return [p[i * 2] + (p[i * 2 + 2] - p[i * 2]) * k, p[i * 2 + 1] + (p[i * 2 + 3] - p[i * 2 + 1]) * k];
  }

  private crashes(): void {
    for (const w of this.worms) {
      if (!w.alive || w.safe > 0) continue;
      const nose: [number, number] = [w.x + Math.sin(w.a) * 0.3, w.z + Math.cos(w.a) * 0.3];
      for (const o of this.worms) {
        if (o === w || !o.alive || o.safe > 0 || (w.team && o.team === w.team)) continue;
        if (w.ghost > 0 || o.ghost > 0) continue;
        const r = this.fat(o) * 0.86 + 0.46;
        // head against head: the smaller one loses
        const hh = Math.hypot(w.x - o.x, w.z - o.z);
        if (hh < r + 0.1) {
          const strong = (x: Worm) => x.len + (x.chili > 0 ? 1000 : 0);
          // (both before anybody pops: that makes a worm short)
          const [a, b] = [strong(w), strong(o)];
          if (a <= b) this.pop(w, o);
          if (b <= a) this.pop(o, w);
          break;
        }
        const n = Math.floor(this.long(o) / GAP);
        for (let i = 2; i < n; i++) {
          const [x, z] = this.point(o, i * GAP);
          if (Math.hypot(nose[0] - x, nose[1] - z) > r * (1 - (i / n) * 0.35)) continue;
          if (w.saks || w.chili > 0) this.cut(o, i * GAP, w);
          else this.pop(w, o);
          break;
        }
        if (!w.alive) break;
      }
    }
  }

  /** The end of a worm: it becomes sweets, from the head to the tail. */
  private pop(w: Worm, by: Worm | null): void {
    if (!w.alive) return;
    w.alive = false;
    w.gone = w.p ? 1.7 : 11;
    // (Kurt has two lamps on him. Without them everything on the cake would need new shaders, so he only goes far away)
    if (w.p) w.head.visible = false;
    else w.head.position.y = -60;
    w.mark.visible = w.bubble.visible = false;
    const L = this.long(w);
    const n = Math.floor(L / GAP);
    const each = Math.max(1, Math.round((w.len * (w.p ? 0.62 : 1.2)) / n));
    const base = w.colors[0].getStyle();
    for (let i = 0; i < n; i++) {
      const [x, z] = this.point(w, i * GAP);
      if (i % 2 === 0) this.dropSweet(x, z, each * 2, 1);
      this.bits.emit(V.set(x, 0.6, z), { count: 4, jitter: 0.3, spread: 4.5, vel: UP, gravity: 11, colors: [base, '#ffffff', '#ffe14d'], size: [0.14, 0.3], life: [0.4, 1] });
      if (i < 9) this.sound('pop', { delay: i * 0.035, pitch: 0.8 + i * 0.11, vol: 0.55 });
    }
    this.boom(new THREE.Vector3(w.x, 0.8, w.z), { size: w.p ? 0.9 : 2, color: '#ff8ad0', bits: 0.6 });
    this.hitStop(0.06);
    this.push(Math.sin(w.a) * 0.3, 0, Math.cos(w.a) * 0.3);
    this.popAt(new THREE.Vector3(w.x, 2.2, w.z), 'POP!', 'bad');
    const state = this.show.state;
    if (w.p) {
      this.show.input.rumble(w.p.team, 1, 0.8, 380, w.p.slot);
      state.count(w.p.member, 'taken');
      if (by?.p) {
        state.count(by.p.member, 'hits');
        by.p.fig.mood('happy', 1.4);
        this.show.input.rumble(by.p.team, 0.4, 0.6, 160, by.p.slot);
      }
      this.comment(w.len > 45 ? ORME.popBig : [ORME.pop1, ORME.pop2, ORME.pop3]);
    } else this.comment(ORME.kurtPop, true);
    w.len = START;
  }

  /** Snip: everything behind this point falls off. */
  private cut(o: Worm, at: number, by: Worm): void {
    const L = this.long(o);
    if (at < 1.6) {
      this.pop(o, by);
      by.saks = false;
      return;
    }
    const share = 1 - at / L;
    const lost = Math.round(o.len * share);
    const n = Math.floor((L - at) / GAP);
    if (lost < 1 || n < 1) return;
    for (let i = 0; i < n; i += 2) {
      const [x, z] = this.point(o, at + i * GAP);
      this.dropSweet(x, z, Math.max(1, Math.round((lost * 0.85 * 2) / n)), 0.8);
    }
    o.len = Math.max(4, o.len - lost);
    o.shown = Math.min(o.shown, o.len);
    by.saks = false;
    by.safe = Math.max(by.safe, 0.35);
    const [x, z] = this.point(o, at);
    this.popAt(new THREE.Vector3(x, 1.8, z), 'KLIP!', 'good');
    this.sound('shatter', { pitch: 1.8, vol: 0.4 });
    this.comment(ORME.cut, true);
    if (by.p) this.show.state.count(by.p.member, 'hits');
    if (o.p) this.show.input.rumble(o.p.team, 0.7, 0.4, 200, o.p.slot);
  }

  // ───────────────────────────── sweets ─────────────────────────────

  private dropSweet(x: number, z: number, value: number, fly: number): void {
    const s = this.sweets.find((q) => !q.on);
    if (!s) return;
    s.on = true;
    s.x = THREE.MathUtils.clamp(x, -W + 0.7, W - 0.7);
    s.z = THREE.MathUtils.clamp(z, -H + 0.7, H - 0.7);
    s.value = value;
    s.t = fly ? 0 : -Math.random() * 0.4;
    const a = Math.random() * 7;
    s.vx = Math.cos(a) * fly * 3.4;
    s.vz = Math.sin(a) * fly * 3.4;
    s.vy = fly * 6;
    s.y = fly ? 0.8 : 0.42;
  }

  private eat(dt: number): void {
    for (const s of this.sweets) {
      if (!s.on) continue;
      s.t += dt;
      if (s.vy || s.y > 0.42) {
        s.vy -= 22 * dt;
        s.y += s.vy * dt;
        s.x += s.vx * dt;
        s.z += s.vz * dt;
        if (s.y <= 0.42) {
          s.y = 0.42;
          s.vy = s.vx = s.vz = 0;
        }
        if (Math.abs(s.x) > W - 0.6) s.vx = -s.vx;
        if (Math.abs(s.z) > H - 0.6) s.vz = -s.vz;
      }
      if (s.t < 0.22) continue;
      for (const w of this.worms) {
        if (!w.alive) continue;
        const d = Math.hypot(s.x - w.x, s.z - w.z);
        const reach = w.magnet > 0 ? 5.2 : 1.7;
        if (d > reach) continue;
        const pull = Math.min(1, dt * (w.magnet > 0 ? 6 : 11) * (1.4 - d / reach));
        s.x += (w.x - s.x) * pull;
        s.z += (w.z - s.z) * pull;
        if (d < 0.75) {
          s.on = false;
          w.len += s.value;
          w.lumps.push(0.6);
          if (w.p) {
            this.show.state.count(w.p.member, 'sweets', s.value);
            this.sound('coin', { vol: 0.16 + Math.min(0.3, s.value * 0.03), pitch: 0.9 + (w.lumps.length % 7) * 0.09 });
            if (Math.random() < 0.12) w.p.fig.mood('happy', 0.7);
          }
          this.glow.emit(V.set(w.x, 0.9, w.z), { count: 3, jitter: 0.2, spread: 2, colors: ['#ffffff', '#ffe14d', '#ff8ad0'], size: [0.1, 0.22], life: [0.2, 0.45], drag: 2 });
          break;
        }
      }
    }
    for (const b of [...this.boxes]) {
      b.t += dt;
      if (b.y > 0) {
        b.vy -= 26 * dt;
        b.y = Math.max(0, b.y + b.vy * dt);
        if (b.y === 0) {
          this.sound('thud', { vol: 0.5, pitch: 1.2 });
          this.soft?.press(b.x, b.z, b.x, b.z, 1, 0.7);
        }
        continue;
      }
      const w = this.worms.find((q) => q.alive && q.p && Math.hypot(q.x - b.x, q.z - b.z) < 1.25);
      if (w) {
        b.group.removeFromParent();
        this.boxes = this.boxes.filter((q) => q !== b);
        this.take(w, b.kind);
      }
    }
  }

  private take(w: Worm, kind: BoxKind): void {
    this.popAt(new THREE.Vector3(w.x, 2.6, w.z), ORME_BOX[kind], 'good');
    this.sound('sparkle', { vol: 0.6 });
    if (w.p) this.show.input.rumble(w.p.team, 0.3, 0.6, 140, w.p.slot);
    w.p?.fig.mood('wow', 1);
    if (kind === 'chili') {
      w.chili = 3.8;
      this.comment(ORME.chili, true);
      this.sound('launch', { vol: 0.5, pitch: 1.3 });
    } else if (kind === 'magnet') w.magnet = 7;
    else if (kind === 'ghost') w.ghost = 6;
    else if (kind === 'saks') w.saks = true;
    else {
      w.len += 10;
      w.lumps.push(0.6, 0.2, 0);
      if (w.p) this.show.state.count(w.p.member, 'sweets', 10);
    }
  }

  private feed(dt: number): void {
    this.feedT -= dt;
    if (this.feedT <= 0) {
      this.feedT = 0.34;
      let n = 0;
      for (const s of this.sweets) if (s.on) n++;
      if (n < 80) this.dropSweet((Math.random() * 2 - 1) * (W - 1), (Math.random() * 2 - 1) * (H - 1), 1, 0);
    }
    const { tiny } = this;
    this.bollT -= dt;
    if (this.bollT <= 0) {
      this.bollT = 12 + Math.random() * 5;
      this.addBox('boll', tiny);
      this.comment(ORME.boll);
    }
    this.boxT -= dt;
    if (this.boxT <= 0 && this.boxes.length < 4) {
      this.boxT = (tiny ? 4 : 5.5) + Math.random() * 2;
      this.addBox(pick(tiny ? (['chili', 'saks', 'saks'] as const) : (['chili', 'magnet', 'saks', 'ghost', 'saks', 'chili'] as const)), tiny);
    }
  }

  private emoji(icon: string, color: string | null): THREE.Texture {
    const key = icon + color;
    let t = this.tex.get(key);
    if (!t) {
      t = canvasTex(256, 256, (g, w) => {
        if (color) {
          g.fillStyle = color;
          g.beginPath();
          g.arc(w / 2, w / 2, w / 2, 0, 7);
          g.fill();
          g.strokeStyle = '#ffffff';
          g.lineWidth = 16;
          g.beginPath();
          g.arc(w / 2, w / 2, w / 2 - 12, 0, 7);
          g.stroke();
        }
        g.font = `${color ? 140 : 200}px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif`;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(icon, w / 2, w / 2 + 10);
      });
      this.tex.set(key, t);
    }
    return t;
  }

  /** What can land on the cake. */
  private crate(kind: BoxKind): THREE.Group {
    const group = new THREE.Group();
    if (kind === 'boll') {
      // flødebolle: a foot of marzipan, a dome of chocolate, a sprinkle of coconut
      const choc = new THREE.Mesh(new THREE.LatheGeometry([[0, 1.5], [0.35, 1.46], [0.62, 1.28], [0.78, 0.95], [0.84, 0.5], [0.86, 0.2], [0.8, 0.12]].map(([a, b]) => new THREE.Vector2(a, b)), 32), new THREE.MeshPhysicalMaterial({ color: '#4a2413', roughness: 0.22, clearcoat: 0.8, side: THREE.DoubleSide }));
      const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.8, 0.84, 0.18, 28), new THREE.MeshStandardMaterial({ color: '#d9a45c', roughness: 0.9 }));
      foot.position.y = 0.09;
      const coco = new THREE.InstancedMesh(new THREE.BoxGeometry(0.1, 0.03, 0.03), new THREE.MeshStandardMaterial({ color: '#ffffff' }), 34);
      const m = new THREE.Matrix4();
      for (let i = 0; i < 34; i++) {
        const a = Math.random() * 7;
        const r = Math.sqrt(Math.random()) * 0.62;
        m.makeRotationY(Math.random() * 7).setPosition(Math.cos(a) * r, 1.52 - r * r * 0.6, Math.sin(a) * r);
        coco.setMatrixAt(i, m);
      }
      group.add(choc, foot, coco);
    } else {
      const [icon, color] = { chili: ['🌶️', '#ff5a3c'], magnet: ['🧲', '#4a7dff'], saks: ['✂️', '#36c98a'], ghost: ['👻', '#a77bff'], boll: ['', ''] }[kind];
      const map = this.emoji(icon, color);
      const face = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.12, roughness: 0.4 });
      const coin = new THREE.Mesh(new THREE.CylinderGeometry(0.85, 0.85, 0.24, 40), [new THREE.MeshStandardMaterial({ color, roughness: 0.35 }), face, face]);
      coin.rotation.x = 0.7;
      coin.position.y = 1.05;
      group.add(coin);
    }
    group.traverse((o) => {
      o.castShadow = o.receiveShadow = true;
    });
    return group;
  }

  private addBox(kind: BoxKind, to: TeamId | null): void {
    let x = 0;
    let z = 0;
    let best = -Infinity;
    for (let i = 0; i < 12; i++) {
      const a = (Math.random() * 2 - 1) * (W - 3);
      const b = (Math.random() * 2 - 1) * (H - 2.4);
      const near = (list: Worm[]) => Math.min(30, ...list.filter((w) => w.alive).map((w) => Math.hypot(w.x - a, w.z - b)));
      // not on top of anybody – and nearer to those who need it than to the others
      const room = Math.min(4, near(this.worms));
      const good = room * 10 + (to ? near(this.worms.filter((w) => w.team && w.team !== to)) - near(this.worms.filter((w) => w.team === to)) : 0);
      if (good > best) [best, x, z] = [good, a, b];
      if (!to && room >= 4) break;
    }
    const group = this.crate(kind);
    group.position.set(x, 14, z);
    this.field.add(group);
    this.boxes.push({ kind, x, z, t: 0, group, y: 14, vy: 0 });
  }

  // ───────────────────────────── the fork ─────────────────────────────

  private runFork(dt: number): void {
    if (this.row < 1) return;
    if (!this.fork) {
      this.forkT -= dt;
      if (this.forkT > 0 || this.left < 4) return;
      this.forkT = this.row === 2 ? 13 : 7.5;
      this.fork = this.makeFork();
      if (Math.random() < 0.6 || this.played < 15) this.comment([ORME.fork1, ORME.fork2]);
    }
    const f = this.fork;
    f.t += dt;
    const AIM = 2.1;
    if (f.t < AIM) {
      // the shadow follows somebody for a while (the longest one looks the tastiest), then it stands still
      if (!f.who?.alive) {
        const live = this.worms.filter((w) => w.alive && w.p).sort((a, b) => b.len - a.len);
        f.who = Math.random() < 0.65 ? live[0] : pick(live);
      }
      const to = f.who;
      if (to && f.t < AIM - 0.75) {
        f.x += (to.x + Math.sin(to.a) * 2.5 - f.x) * Math.min(1, dt * 2.6);
        f.z += (to.z + Math.cos(to.a) * 2.5 - f.z) * Math.min(1, dt * 2.6);
        f.x = THREE.MathUtils.clamp(f.x, -W + 2, W - 2);
        f.z = THREE.MathUtils.clamp(f.z, -H + 2, H - 2);
      }
      const k = f.t / AIM;
      f.shade.position.set(f.x, 0.12, f.z);
      f.shade.scale.setScalar(3.4 - k * 1.3);
      f.shade.material.opacity = 0.2 + k * 0.42;
      f.root.position.set(f.x, 26 - k * 9, f.z);
      return;
    }
    const s = f.t - AIM;
    const down = Math.min(1, s / 0.16);
    f.root.position.set(f.x, s < 0.95 ? 17 * (1 - down * down) - 0.55 : -0.55 + Math.pow(s - 0.95, 2) * 34, f.z);
    if (down >= 1 && !f.hit) {
      f.hit = true;
      f.cake.visible = true;
      f.shade.visible = false;
      this.shake(0.9);
      this.sound('thud', { vol: 1.2, pitch: 0.7 });
      this.sound('bell', { vol: 0.35, pitch: 1.6 });
      this.soft?.press(f.x, f.z, f.x, f.z, 2.3, 1);
      this.bits.emit(V.set(f.x, 0.8, f.z), { count: 60, jitter: 1.2, spread: 8, vel: V2.set(0, 8, 0), gravity: 16, colors: ['#fff6ea', '#ffe3c8', '#e2ab5a', '#c81f3f'], size: [0.2, 0.5], life: [0.6, 1.3] });
      let any = false;
      for (const w of this.worms) {
        if (!w.alive || w.safe > 0) continue;
        if (Math.hypot(w.x - f.x, w.z - f.z) < 1.9) {
          this.pop(w, null);
          any = true;
          continue;
        }
        const n = Math.floor(this.long(w) / GAP);
        for (let i = 2; i < n; i++) {
          const [x, z] = this.point(w, i * GAP);
          if (Math.hypot(x - f.x, z - f.z) < 1.7) {
            this.cut(w, i * GAP, w);
            any = true;
            break;
          }
        }
      }
      if (any) window.setTimeout(() => this.alive && this.phase === 'play' && this.comment(ORME.forkHit, true), 700);
    }
    if (s > 1.9) {
      f.root.removeFromParent();
      f.shade.removeFromParent();
      this.fork = null;
    }
  }

  private makeFork(): NonNullable<WormGame['fork']> {
    const steel = new THREE.MeshStandardMaterial({ color: '#dfe7f7', roughness: 0.24, metalness: 0.55, emissive: '#8fa6d8', emissiveIntensity: 0.12 });
    const root = new THREE.Group();
    const parts: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.72;
      parts.push(new THREE.CapsuleGeometry(0.17, 3.2, 6, 14).translate(x, 1.8, 0), new THREE.ConeGeometry(0.17, 0.6, 14).rotateX(Math.PI).translate(x, 0.05, 0));
    }
    parts.push(new RoundedBoxGeometry(2.7, 1.3, 0.36, 4, 0.17).translate(0, 3.9, 0), new THREE.CylinderGeometry(0.3, 0.95, 1.5, 20).scale(1, 1, 0.42).translate(0, 5.1, 0), new THREE.CapsuleGeometry(0.34, 13, 8, 18).scale(1, 1, 0.6).translate(0, 12, 0));
    const m = new THREE.Mesh(merge(...parts.map((g) => (g.index ? g.toNonIndexed() : g))), steel);
    m.castShadow = true;
    m.rotation.y = 0.35;
    root.add(m);
    // the mouthful that sticks to it on the way up
    const cake = new THREE.Group();
    for (const [c, h, y] of [['#fff3e2', 0.5, 0.9], ['#e2ab5a', 0.8, 0.25], ['#c81f3f', 0.2, -0.25]] as const) {
      const b = new THREE.Mesh(new RoundedBoxGeometry(2.5, h, 2.1, 3, 0.1), new THREE.MeshStandardMaterial({ color: c, roughness: 0.7 }));
      b.position.y = y;
      b.castShadow = true;
      cake.add(b);
    }
    cake.visible = false;
    root.add(cake);
    const shade = new THREE.Mesh(new THREE.CircleGeometry(1, 40).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#3a0f1f', transparent: true, opacity: 0.2, depthWrite: false }));
    shade.userData.noShadow = true;
    const x = (Math.random() * 2 - 1) * (W - 4);
    const z = (Math.random() * 2 - 1) * (H - 3);
    root.position.set(x, 26, z);
    this.field.add(root, shade);
    return { root, cake, shade, t: 0, x, z, hit: false };
  }

  // ───────────────────────────── every frame ─────────────────────────────

  protected idle(dt: number): void {
    const t = this.time;
    for (const f of this.wicks) {
      f.m.scale.set(1 + Math.sin(t * 13 + f.p) * 0.12, 1 + Math.sin(t * 17 + f.p * 2) * 0.2, 1);
      f.m.rotation.z = Math.sin(t * 5 + f.p) * 0.16;
    }
    this.kurt?.update(dt, this.show.kurt.mouth, this.show.kurt.speaking);
    if (this.phase === 'won' || this.phase === 'outro') return;
    this.drawAll(dt);
  }

  private drawAll(dt: number): void {
    const t = this.time;
    const m = new THREE.Matrix4();
    for (const w of this.worms) {
      if (!w.alive) {
        w.balls.count = 0;
        w.p?.tag.classList.add('hidden');
        continue;
      }
      const L = this.long(w);
      const r = this.fat(w);
      const n = Math.min(MAX_BALLS, Math.max(2, Math.floor(L / GAP) + 1));
      const ghost = w.ghost > 0 ? (w.ghost < 1.2 ? 0.55 + 0.25 * Math.sin(t * 9) : 0.35) : 1;
      const mat = w.balls.material as THREE.MeshStandardMaterial;
      mat.transparent = ghost < 1;
      mat.opacity = ghost;
      for (let i = 0; i < n; i++) {
        const d = i * GAP + 0.25;
        const [x, z] = this.point(w, d);
        // thinner towards the tail, with lumps where a sweet is on its way through
        let s = r * (0.86 + 0.14 * Math.sin(d * 1.2)) * Math.pow(1 - i / (n + 1.5), 0.42);
        for (const l of w.lumps) {
          const q = (l - d) / 0.55;
          s += 0.2 * Math.exp(-q * q);
        }
        const wave = Math.sin(d * 1.5 - t * 9) * 0.05;
        m.makeScale(s, s * 0.94, s).setPosition(x, s * 0.62 + wave, z);
        w.balls.setMatrixAt(i, m);
      }
      w.balls.count = n;
      w.balls.instanceMatrix.needsUpdate = true;
      // the head
      const big = w.p ? 1.32 + Math.min(0.42, w.shown * 0.0042) : 1.5;
      const near = this.sweets.some((s) => s.on && Math.hypot(s.x - w.x, s.z - w.z) < 2);
      if (near && w.p && this.phase === 'play' && Math.random() < dt * 6) w.p.fig.mood('wow', 0.35);
      w.head.scale.setScalar(THREE.MathUtils.lerp(w.head.scale.x, big, Math.min(1, (dt || 1) * 7)));
      w.head.position.set(w.x, 0.82 * big * 0.72 + Math.abs(Math.sin(t * 7)) * 0.06, w.z);
      // it looks over its shoulder, so you can always see who it is
      const face = Math.atan2(Math.sin(w.a), Math.cos(w.a)) * 0.62;
      const turn = Math.atan2(Math.sin(face - w.look), Math.cos(face - w.look));
      w.look += turn * Math.min(1, (dt || 1) * 9);
      w.head.rotation.set(-0.5, w.look, w.dizzy > 0 ? Math.sin(t * 20) * 0.3 : Math.sin(t * 8 + w.x) * 0.05, 'YXZ');
      w.bubble.visible = w.safe > 0 || w.magnet > 0;
      if (w.bubble.visible) {
        w.bubble.position.copy(w.head.position);
        w.bubble.scale.setScalar(w.magnet > 0 ? 2.2 + Math.sin(t * 10) * 0.9 : 1.75);
        w.bubble.material.color.set(w.magnet > 0 ? '#5a8bff' : '#ffffff');
        w.bubble.material.opacity = w.magnet > 0 ? 0.16 : 0.16 + 0.05 * Math.sin(t * 6);
      }
      w.mark.visible = w.saks;
      w.mark.position.set(w.x, 3.5 + Math.sin(t * 6) * 0.15, w.z);
      if (w.p) this.tagAt(w.p, V.set(w.x, w.saks ? 4.2 : 3.05, w.z));
    }
    // sweets
    const e = new THREE.Euler();
    const q = new THREE.Quaternion();
    const p = new THREE.Vector3();
    const sc = new THREE.Vector3();
    const used = [0, 0, 0, 0];
    for (const s of this.sweets) {
      if (!s.on) continue;
      const pop = Math.min(1, Math.max(0, s.t + 0.05) * 5);
      const big = (0.86 + Math.min(0.75, (s.value - 1) * 0.09)) * pop;
      e.set(0.5 + Math.sin(t * 2 + s.spin) * 0.25, t * 1.4 + s.spin, 0);
      m.compose(p.set(s.x, s.y + Math.sin(t * 3 + s.spin) * 0.07, s.z), q.setFromEuler(e), sc.setScalar(big));
      this.sweetMesh[s.kind].setMatrixAt(used[s.kind]++, m);
    }
    this.sweetMesh.forEach((im, i) => {
      im.count = used[i];
      im.instanceMatrix.needsUpdate = true;
    });
    for (const b of this.boxes) {
      b.group.position.set(b.x, b.y + (b.kind === 'boll' ? 0 : Math.sin(t * 3 + b.x) * 0.12), b.z);
      const squash = b.y === 0 ? 1 + Math.exp(-Math.max(0, b.t - 1) * 6) * Math.sin(b.t * 26) * 0.12 : 1;
      b.group.scale.set(1 / squash, squash, 1 / squash);
      if (b.kind !== 'boll') b.group.rotation.y = Math.sin(t * 1.7 + b.z) * 0.4;
    }
  }

  protected extraSpots(free: THREE.Vector3[]): void {
    this.boxes.slice(0, 2).forEach((b, i) => {
      const at = this.view.inPicture(V.set(b.x, 1, b.z));
      free[i].set(at.x, at.y, 0.09);
    });
  }

  protected onWon(): void {
    for (const w of this.worms) {
      w.balls.count = 0;
      w.bubble.visible = w.mark.visible = false;
      if (w.p) for (const c of w.p.fig.body.children) c.visible = true;
      else w.head.position.set(-8, 1.5, -4);
      w.head.scale.setScalar(1);
    }
    for (const s of this.sweets) if (Math.hypot(s.x, s.z * 1.2) < 7 || s.z > 2) s.on = false;
    for (const b of this.boxes) b.group.removeFromParent();
    this.boxes = [];
    this.fork?.root.removeFromParent();
    this.fork?.shade.removeFromParent();
    this.fork = null;
  }

  exit(): void {
    for (const t of this.tex.values()) t.dispose();
    super.exit();
  }

  // ═════════════════════════════ the computer ═════════════════════════════

  /** Look along a few directions: sweets are good, bodies and edges are bad. */
  private bestWay(w: Worm): number {
    let best = w.a;
    let top = -1e9;
    for (let i = -4; i <= 4; i++) {
      const a = w.a + i * 0.34;
      const [sx, sz] = [Math.sin(a), Math.cos(a)];
      let v = -Math.abs(i) * 0.12;
      for (const d of [1.4, 2.6, 4]) {
        const [x, z] = [w.x + sx * d, w.z + sz * d];
        if (Math.abs(x) > W - 1 || Math.abs(z) > H - 1) v -= 5 / d;
        for (const o of this.worms) {
          if (o === w || !o.alive || (w.team && o.team === w.team)) continue;
          for (let k = 0; k < this.long(o); k += 0.9) {
            const [bx, bz] = this.point(o, k);
            if (Math.hypot(bx - x, bz - z) < 1.5) {
              v -= (w.saks || w.chili > 0 ? -6 : 16) / d;
              break;
            }
          }
        }
      }
      for (const s of this.sweets) {
        if (!s.on) continue;
        const [dx, dz] = [s.x - w.x, s.z - w.z];
        const d = Math.hypot(dx, dz);
        if (d > 7 || d < 0.1) continue;
        const c = (dx * sx + dz * sz) / d;
        if (c > 0.92) v += (s.value * 1.5) / (d + 0.6);
      }
      for (const b of this.boxes) {
        const [dx, dz] = [b.x - w.x, b.z - w.z];
        const d = Math.hypot(dx, dz);
        if ((dx * sx + dz * sz) / d > 0.92) v += 9 / (d + 1);
      }
      if (v > top) {
        top = v;
        best = a;
      }
    }
    return best;
  }

  private steerKurt(w: Worm, dt: number): void {
    w.thinkT -= dt;
    if (w.thinkT > 0) return;
    w.thinkT = 0.25;
    w.aim = this.bestWay(w);
  }

  protected think(p: Player, dt: number): void {
    const w = this.worms.find((x) => x.p === p);
    if (!w) return;
    w.thinkT -= dt;
    if (w.thinkT <= 0) {
      w.thinkT = 0.14 + Math.random() * 0.12;
      const a = this.bestWay(w);
      p.move.x = Math.sin(a);
      p.move.y = Math.cos(a);
      p.a = w.len > 26 && Math.random() < 0.18;
    }
  }
}

const V = new THREE.Vector3();
const V2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 2.4, 0);

/** Whipped cream from a piping bag. */
function rosette(): THREE.BufferGeometry {
  const rows = 22;
  const cols = 42;
  const g = new THREE.PlaneGeometry(1, 1, cols, rows);
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const c = i % (cols + 1);
    const r = Math.floor(i / (cols + 1));
    const v = 1 - r / rows;
    const a = -(c / cols) * Math.PI * 2;
    // rings that get smaller, with six soft ridges twisting upwards
    const ring = Math.pow(1 - v, 0.62) * (0.92 + 0.08 * Math.cos(v * 20));
    const ridge = 1 + 0.12 * Math.cos(a * 7 + v * 5.5) * (1 - v * 0.6);
    const rad = 0.86 * ring * ridge;
    p.setXYZ(i, Math.cos(a) * rad, v * 1.02 - 0.05, Math.sin(a) * rad);
  }
  g.computeVertexNormals();
  // the seam where the plane meets itself
  const n = g.attributes.normal as THREE.BufferAttribute;
  for (let r = 0; r <= rows; r++) {
    const a = r * (cols + 1);
    const b = a + cols;
    V.set(n.getX(a) + n.getX(b), n.getY(a) + n.getY(b), n.getZ(a) + n.getZ(b)).normalize();
    n.setXYZ(a, V.x, V.y, V.z);
    n.setXYZ(b, V.x, V.y, V.z);
  }
  return g;
}

/** What's under the cream: strawberry jam with sponge peeping through. */
function jam(w: number, h: number): THREE.CanvasTexture {
  const k = 38;
  return canvasTex(Math.round(w * k), Math.round(h * k), (g, W_, H_) => {
    g.fillStyle = '#b3173a';
    g.fillRect(0, 0, W_, H_);
    const rng = new Rng(21);
    for (let i = 0; i < 900; i++) {
      g.fillStyle = rng.pick(['rgba(225,60,95,.5)', 'rgba(140,8,38,.5)', 'rgba(255,120,140,.28)', 'rgba(200,25,60,.6)']);
      g.beginPath();
      g.ellipse(rng.next() * W_, rng.next() * H_, rng.range(8, 46), rng.range(6, 28), rng.next() * 3, 0, 7);
      g.fill();
    }
    for (let i = 0; i < 700; i++) {
      g.fillStyle = '#ffd98a';
      g.fillRect(rng.next() * W_, rng.next() * H_, 3, 5);
    }
  });
}

/** A paper doily under the cake. */
function doily(): THREE.CanvasTexture {
  return canvasTex(1536, 1052, (g, w, h) => {
    g.clearRect(0, 0, w, h);
    g.translate(w / 2, h / 2);
    g.scale(1, h / w);
    const R = w / 2 - 6;
    g.fillStyle = '#ffffff';
    const n = 44;
    g.beginPath();
    g.arc(0, 0, R * 0.93, 0, 7);
    g.fill();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      g.beginPath();
      g.arc(Math.cos(a) * R * 0.925, Math.sin(a) * R * 0.925, R * 0.072, 0, 7);
      g.fill();
    }
    g.globalCompositeOperation = 'destination-out';
    const hole = (r: number, count: number, size: number, shift = 0) => {
      for (let i = 0; i < count; i++) {
        const a = ((i + shift) / count) * Math.PI * 2;
        g.beginPath();
        g.arc(Math.cos(a) * R * r, Math.sin(a) * R * r, R * size, 0, 7);
        g.fill();
      }
    };
    hole(0.95, n, 0.02);
    hole(0.895, n, 0.026, 0.5);
    hole(0.845, n * 2, 0.011);
    hole(0.8, n, 0.024);
    hole(0.755, n * 2, 0.011, 0.5);
    hole(0.71, n, 0.02, 0.5);
  });
}
