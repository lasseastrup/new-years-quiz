import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG } from '../../config.ts';
import { KANON, KANON_BOX } from '../../content/spil/kanonslag.ts';
import { fair } from '../../engine/fair.ts';
import type { Btn } from '../../engine/input.ts';
import { Kurt3D } from '../../engine/kurt3d.ts';
import { otherTeam } from '../../engine/state.ts';
import { pick } from '../../engine/util.ts';
import { Bubble } from '../bubble.ts';
import { Rng, canvasTex, merge } from '../kit.ts';
import { ArcadeGame, type ArcadeSpec, type Player } from './arcade.ts';
import { DRESS, type StyleName } from './gens.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KANONSLAG. The classic with bombs in a maze, on a snowy square on New
//  Year's Eve. The snow melts where it burns; the ground glows where it's
//  about to. The pillars are kransekage from 2023, now as hard as stone.
//  Nobody is ever out: you come back, and the others get a point.
// ─────────────────────────────────────────────────────────────────────────────

/** Size of a square. */
const T = 2;
const SIZE = 1.24;
const FUSE = 2.5;
/** Where Kurt waits until it's his turn: far below everything. */
const AWAY = -200;
const FLAME = 0.5;

const FREE = 0;
const TOWER = 1;
const GIFT = 2;

interface Man {
  p: Player;
  x: number;
  z: number;
  vx: number;
  vz: number;
  alive: boolean;
  /** Seconds before it comes back. */
  gone: number;
  /** Seconds nothing can hurt it. */
  safe: number;
  max: number;
  range: number;
  speed: number;
  kick: boolean;
  shield: boolean;
  mega: boolean;
  hiccup: number;
  bubble: Bubble;
  /** Footprints: how far since the last one, and which foot. */
  step: number;
  foot: 1 | -1;
  /** For the computer. */
  path: number[];
  thinkT: number;
  home: number;
  /** Falling from the sky (0–1). */
  drop: number;
}

interface Bomb {
  c: number;
  r: number;
  x: number;
  z: number;
  y: number;
  t: number;
  fuse: number;
  range: number;
  mega: boolean;
  by: Player | null;
  group: THREE.Group;
  body: THREE.Group;
  eyes: THREE.Object3D[];
  spark: THREE.Object3D;
  /** Rolling after a kick. */
  dx: number;
  dz: number;
  /** Those who stood here when it was laid may walk off. */
  off: Set<Man>;
  dead: boolean;
}

type ItemKind = keyof typeof KANON_BOX;
const ITEM: Record<ItemKind, { icon: string; color: string }> = {
  fire: { icon: '🔥', color: '#ff6a2a' },
  more: { icon: '🧨', color: '#ff3d5a' },
  shoe: { icon: '👢', color: '#3ddc7a' },
  kick: { icon: '🦵', color: '#ffc21f' },
  shield: { icon: '🛡️', color: '#4db4ff' },
  mega: { icon: '💥', color: '#c05cff' },
  hiccup: { icon: '🥴', color: '#9bbf3a' },
};
interface Item {
  kind: ItemKind;
  c: number;
  r: number;
  group: THREE.Group;
  t: number;
}

export class BombGame extends ArcadeGame {
  protected readonly kind = 'bomb';
  private C = 13;
  private R = 9;
  private cells!: Uint8Array;
  /** Seconds of fire left in a square, and whose it is. */
  private flame!: Float32Array;
  private flameBy: (Player | null)[] = [];
  /** 0–1: how soon a square burns. */
  private danger!: Float32Array;
  private men: Man[] = [];
  private bombs: Bomb[] = [];
  private items: Item[] = [];
  private field = new THREE.Group();

  private gifts!: { box: THREE.InstancedMesh; band: THREE.InstancedMesh; y: Float32Array; v: Float32Array; tint: string[]; dirty: boolean };
  private giftT = 4;
  private giftGoal = 0;
  private grid!: THREE.DataTexture;
  private gridData!: Uint8Array;
  private giant: { group: THREE.Group; t: number; land: number; said: number; face: THREE.Object3D } | null = null;
  private giantAt: number[] = [];
  private ug = { value: new THREE.Vector4(0, 0, 0, 0) };
  private kurt!: Kurt3D;
  /** He's on his way across the square, throwing bombs. */
  private flight: { t: number; row: number; next: number } | null = null;
  private kurtT = 11;
  private bulbs: { im: THREE.InstancedMesh; cols: THREE.Color[] } | null = null;
  private snow: THREE.Points | null = null;
  /** A look with only two or four tones: every kind of thing gets one of its own. */
  private stark = false;
  private cakes: THREE.MeshStandardMaterial[] = [];
  private iconTex = new Map<ItemKind, THREE.Texture>();
  /** What lies about to be picked up: the same coin for all, and an edge and a face for each kind. */
  private readonly coin = new THREE.CylinderGeometry(0.66, 0.66, 0.2, 36);
  private coinMats = new Map<ItemKind, THREE.MeshStandardMaterial[]>();
  private lastHit = { t: -9, team: '' };
  private bombParts: { geo: THREE.BufferGeometry[]; mat: THREE.Material[] } = { geo: [], mat: [] };
  private spots: { x: number; z: number }[] = [];

  protected describe(): ArcadeSpec {
    const r = this.row;
    return {
      title: 'KANONSLAG',
      icon: '🧨',
      sub: ['Med ekstra krudt', 'Nu med KÆMPEKANONSLAG', 'Det store nytårskaos'][r],
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: 'Løb' },
        { icon: 'A', text: 'Læg et kanonslag' },
        r >= 1 ? { icon: '🥮', text: 'Søg dækning bag kransekagerne' } : { icon: '💥', text: 'Spræng de andre' },
      ],
      rules: [KANON.rule1, KANON.rule2, [KANON.row1, KANON.row2, KANON.row3][r]],
      variant: [KANON.row1, KANON.row2, KANON.row3][r],
      seconds: 60,
    };
  }

  // ───────────────────────────── the grid ─────────────────────────────

  private xOf(c: number): number {
    return (c - (this.C - 1) / 2) * T;
  }
  private zOf(r: number): number {
    return (r - (this.R - 1) / 2) * T;
  }
  private col(x: number): number {
    return THREE.MathUtils.clamp(Math.round(x / T + (this.C - 1) / 2), 0, this.C - 1);
  }
  private rowOf(z: number): number {
    return THREE.MathUtils.clamp(Math.round(z / T + (this.R - 1) / 2), 0, this.R - 1);
  }
  private inside(c: number, r: number): boolean {
    return c >= 0 && r >= 0 && c < this.C && r < this.R;
  }
  private at(c: number, r: number): number {
    return this.inside(c, r) ? this.cells[r * this.C + c] : TOWER;
  }
  private bombAt(c: number, r: number): Bomb | undefined {
    return this.bombs.find((b) => !b.dead && b.c === c && b.r === r);
  }
  private get giantHere(): boolean {
    return !!this.giant && this.giant.land >= 1;
  }
  private blocked(c: number, r: number, m?: Man): boolean {
    if (this.at(c, r) !== FREE) return true;
    if (this.giantHere && c === (this.C - 1) / 2 && r === (this.R - 1) / 2) return true;
    const b = this.bombAt(c, r);
    return !!b && !(m && b.off.has(m));
  }

  // ═════════════════════════════ the square ═════════════════════════════

  protected build(): void {
    const { C, R } = this;
    const W = (C * T) / 2;
    const H = (R * T) / 2;
    const hall = this.makeHall({ a: '#ff7a2f', b: '#3d9bff', hx: W + 3, hz: H + 3, shadows: W + 3.5, light: 0.78 });
    this.cells = new Uint8Array(C * R);
    this.flame = new Float32Array(C * R);
    this.danger = new Float32Array(C * R);
    this.flameBy = Array.from({ length: C * R }, () => null);
    this.gridData = new Uint8Array(C * R * 4);
    this.grid = new THREE.DataTexture(this.gridData, C, R);
    this.grid.magFilter = this.grid.minFilter = THREE.NearestFilter;
    this.grid.needsUpdate = true;

    // the ground: snow on cobbles, with the coming fire shown in it
    const towers: THREE.Vector2[] = [];
    for (let r = 1; r < R; r += 2) for (let c = 1; c < C; c += 2) {
      this.cells[r * C + c] = TOWER;
      towers.push(new THREE.Vector2(this.xOf(c), this.zOf(r)));
    }
    this.spots = towers.map((t) => ({ x: t.x, z: t.y }));
    const soft = this.makeSoft({
      w: W * 2 + 0.6,
      h: H * 2 + 0.6,
      kind: 'snow',
      color: '#8fa4d2',
      depth: 0.3,
      heal: 22,
      underMap: cobbles(W * 2 + 0.6, H * 2 + 0.6),
      extra: {
        uniforms: { tGrid: { value: this.grid }, uCells: { value: new THREE.Vector2(C, R) }, uGiant: this.ug, uTowers: { value: towers }, uClock: { value: 0 } },
        pars: `uniform sampler2D tGrid; uniform vec2 uCells; uniform vec4 uGiant; uniform vec2 uTowers[${towers.length}]; uniform float uClock;`,
        code: /* glsl */ `
          vec2 gp = p / ${T.toFixed(1)} + uCells * 0.5;
          vec4 cell = texture2D(tGrid, gp / uCells);
          vec2 cf = abs(fract(gp) - 0.5) * 2.0;
          float pad = (1.0 - smoothstep(0.8, 0.98, max(cf.x, cf.y)));
          float edge = pad * smoothstep(0.62, 0.9, max(cf.x, cf.y));
          float danger = cell.r * step(0.0, gp.x) * step(gp.x, uCells.x) * step(0.0, gp.y) * step(gp.y, uCells.y);
          // (always the same calm pulse: what says "soon!" is the colour. A pulse that got quicker and quicker would only flicker)
          float blink = 0.82 + 0.18 * sin(uClock * 7.0);
          vec3 hot = mix(vec3(1.0, 0.55, 0.12), vec3(1.0, 0.1, 0.05), danger);
          diffuseColor.rgb = mix(diffuseColor.rgb, hot * 0.8, pad * min(1.0, danger * 1.5) * 0.62 * blink);
          glow += hot * (pad * 0.22 + edge * 0.75) * danger * danger * blink;
          if (uGiant.w > 0.0) {
            // where the kransekager give shelter from the giant one in the middle
            float safe = 0.0;
            vec2 dir = p;
            float L = max(length(dir), 0.001);
            dir /= L;
            for (int i = 0; i < ${towers.length}; i++) {
              vec2 t = uTowers[i];
              float along = dot(t, dir);
              float back = L - along;
              if (along < 0.5 || back < 0.4 || back > 3.2) continue;
              float side = length(t - dir * along);
              safe = max(safe, (1.0 - smoothstep(0.86, 1.0, side)) * (1.0 - smoothstep(3.0, 3.2, back)));
            }
            float pulse = 0.6 + 0.4 * sin(uClock * 5.0 - L * 0.7);
            vec3 no = vec3(1.0, 0.08, 0.05);
            vec3 yes = vec3(0.1, 0.95, 0.5);
            diffuseColor.rgb = mix(diffuseColor.rgb, mix(no * 0.55, yes * 0.5, safe), 0.75);
            glow += mix(no * (0.12 + 0.5 * pulse * uGiant.w), yes * 0.55, safe) * (0.35 + 0.65 * uGiant.w);
          }`,
      },
    });
    this.field.add(soft.mesh);

    // the table it all stands on, with a low wall of snow round the edge
    const wood = new THREE.MeshStandardMaterial({ color: '#5a3320', roughness: 0.6 });
    const slab = new THREE.Mesh(new RoundedBoxGeometry(W * 2 + 3, 1.2, H * 2 + 3, 4, 0.4), wood);
    slab.position.y = -0.98;
    this.field.add(slab);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(2.6, 3.8, 8, 40), new THREE.MeshStandardMaterial({ color: '#3a2348', roughness: 0.4, metalness: 0.3 }));
    pillar.position.y = -5.4;
    this.field.add(pillar);
    this.field.add(this.hedge(W + 0.62, H + 0.62));

    this.buildTowers(towers);
    this.buildGifts();
    this.snow = snowfall(W + 7, H + 7, 130);
    this.field.add(this.snow);

    // the players in the corners
    const homes = [
      [0, 0],
      [C - 1, R - 1],
      [0, R - 1],
      [C - 1, 0],
    ];
    for (const p of this.players) {
      const [c, r] = homes[p.index];
      const bubble = new Bubble(1.75);
      const m: Man = { p, x: this.xOf(c), z: this.zOf(r), vx: 0, vz: 0, alive: true, gone: 0, safe: 0, max: 1, range: 2, speed: 5.5 + 0.4 * fair.help(p.team), kick: this.row === 2, shield: false, mega: false, hiccup: 0, bubble, step: 0, foot: 1, path: [], thinkT: 0, home: r * C + c, drop: 1 };
      p.fig.root.scale.setScalar(SIZE);
      p.fig.shadow.visible = false;
      this.field.add(p.fig.root, bubble.mesh);
      this.men.push(m);
      this.place(m);
      p.fig.root.rotation.y = p.team === 'kids' ? 0.6 : -0.6;
    }
    // Kurt may drop in with bombs. He's here from the start, far below the table: he brings his own lamps,
    // and another number of lamps means new shaders for everything, so the picture would stand still for a moment.
    this.kurt = new Kurt3D();
    this.kurt.root.visible = true;
    this.kurt.root.scale.setScalar(0.85);
    this.kurt.root.position.set(0, AWAY, 0);
    this.field.add(this.kurt.root);
    // (and one of everything that turns up along the way, so that it's all been drawn before)
    const spare = new THREE.Group();
    spare.add(new THREE.Mesh(this.coin, this.coinOf('fire')), this.cracker('#ffffff', false).group);
    spare.visible = false;
    this.field.add(spare);
    this.view.scene.add(this.field);
    this.layer.classList.add('kanonslag');
    hall.shadows(this.field);
    this.view.pipe.setBloom([0.42, 0.5, 1.6]);
    if (this.row >= 1) this.giantAt = this.row === 1 ? [11, 28, 45] : [17, 41];
    // (so far down that whoever stands in the top row has their head and their name below the scoreboard)
    this.frame({ hx: W + 0.9, hz: H + 0.8, pitch: 57, fov: 26, y: 0.4, top: 0.6 });
  }

  /** Kransekage from 2023: rings of marzipan with icing, and a little flag on top. */
  private buildTowers(at: THREE.Vector2[]): void {
    const cake: THREE.BufferGeometry[] = [];
    const icing: THREE.BufferGeometry[] = [];
    const n = 6;
    for (let i = 0; i < n; i++) {
      const rr = 0.78 - i * 0.115;
      const y = 0.15 + i * 0.255;
      const ring = new THREE.TorusGeometry(rr - 0.04, 0.165, 12, 30);
      ring.rotateX(Math.PI / 2);
      ring.scale(1, 0.95, 1);
      ring.translate(0, y, 0);
      cake.push(ring);
      // icing piped in a zigzag down the side
      const pts: THREE.Vector3[] = [];
      const waves = 11 - i;
      for (let k = 0; k <= waves * 4; k++) {
        const a = (k / (waves * 4)) * Math.PI * 2;
        const up = Math.sin(a * waves);
        const out = rr - 0.04 + Math.cos(up * 0.95) * 0.17;
        pts.push(new THREE.Vector3(Math.cos(a) * out, y + Math.sin(up * 0.95) * 0.155, Math.sin(a) * out));
      }
      icing.push(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true), waves * 8, 0.028, 5, true));
    }
    const top = new THREE.SphereGeometry(0.16, 16, 12).translate(0, 0.15 + n * 0.255 - 0.02, 0);
    cake.push(top);
    const cakeMat = new THREE.MeshStandardMaterial({ color: '#c98a3f', roughness: 0.72 });
    const iceMat = new THREE.MeshStandardMaterial({ color: '#fffaf0', roughness: 0.35, emissive: '#fff2dd', emissiveIntensity: 0.08 });
    const pole = new THREE.CylinderGeometry(0.018, 0.018, 0.62, 6).translate(0, 1.98, 0);
    const flag = new THREE.PlaneGeometry(0.52, 0.36, 8, 1).translate(0.27, 2.1, 0);
    const p = flag.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) p.setZ(i, Math.sin(p.getX(i) * 9) * 0.04);
    const flagTex = canvasTex(74, 56, (g, w, h) => {
      g.fillStyle = '#d5001c';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#fff';
      g.fillRect(24, 0, 8, h);
      g.fillRect(0, 24, w, 8);
    });
    this.cakes = [cakeMat, iceMat];
    const parts: [THREE.BufferGeometry, THREE.Material][] = [
      [merge(...cake), cakeMat],
      [merge(...icing), iceMat],
      [pole, new THREE.MeshStandardMaterial({ color: '#f3e3c0', roughness: 0.6 })],
      [flag, new THREE.MeshStandardMaterial({ map: flagTex, side: THREE.DoubleSide, roughness: 0.8 })],
    ];
    const rng = new Rng(5);
    const mx = new THREE.Matrix4();
    const turns = at.map(() => rng.range(-0.5, 0.5));
    for (const [geo, mat] of parts) {
      const im = new THREE.InstancedMesh(geo, mat, at.length);
      at.forEach((t, i) => im.setMatrixAt(i, mx.makeRotationY(turns[i]).setPosition(t.x, 0, t.y)));
      im.computeBoundingSphere();
      this.field.add(im);
    }
  }

  /** A low wall of snow, with coloured bulbs on a string along it. */
  private hedge(hx: number, hz: number): THREE.Group {
    const g = new THREE.Group();
    const wall = new THREE.MeshStandardMaterial({ color: '#8b9fd2', roughness: 0.92 });
    for (const [w, d, x, z] of [
      [hx * 2 + 0.9, 0.8, 0, -hz],
      [hx * 2 + 0.9, 0.8, 0, hz],
      [0.8, hz * 2 + 0.9, -hx, 0],
      [0.8, hz * 2 + 0.9, hx, 0],
    ]) {
      const m = new THREE.Mesh(new RoundedBoxGeometry(w, 0.8, d, 5, 0.36), wall);
      m.position.set(x, 0.08, z);
      g.add(m);
    }
    const spots: THREE.Vector3[] = [];
    const round = (x0: number, z0: number, x1: number, z1: number, n: number) => {
      for (let i = 0; i < n; i++) {
        const k = i / n;
        spots.push(new THREE.Vector3(x0 + (x1 - x0) * k, 0.56 + Math.abs(Math.sin(k * n * 0.8)) * 0.07, z0 + (z1 - z0) * k));
      }
    };
    const nx = Math.round(hx * 1.5);
    const nz = Math.round(hz * 1.5);
    round(-hx, -hz, hx, -hz, nx);
    round(hx, -hz, hx, hz, nz);
    round(hx, hz, -hx, hz, nx);
    round(-hx, hz, -hx, -hz, nz);
    const im = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 12, 10), new THREE.MeshBasicMaterial({ color: '#ffffff' }), spots.length);
    const cols = ['#ff4a5e', '#ffc93d', '#3fd67a', '#4aa8ff', '#c56bff'].map((c) => new THREE.Color(c));
    const mx = new THREE.Matrix4();
    spots.forEach((s, i) => {
      im.setMatrixAt(i, mx.makeTranslation(s.x, s.y, s.z));
      im.setColorAt(i, cols[i % cols.length]);
    });
    im.computeBoundingSphere();
    im.userData.noShadow = true;
    this.bulbs = { im, cols };
    g.add(im);
    return g;
  }

  /** Boxes of fireworks: a fuse on top, and a star on every side. */
  private buildGifts(): void {
    const n = this.C * this.R;
    const s = T * 0.8;
    const top = 1.16;
    const box = new THREE.InstancedMesh(new RoundedBoxGeometry(s, top, s, 3, 0.1).translate(0, top / 2, 0), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.42 }), n);
    // (all of this has the box's second colour, times these)
    const tint = (geo: THREE.BufferGeometry, r: number, g = r, b = r) => {
      const rgb = new Float32Array(geo.attributes.position.count * 3);
      for (let i = 0; i < rgb.length; i += 3) rgb.set([r, g, b], i);
      return geo.setAttribute('color', new THREE.BufferAttribute(rgb, 3));
    };
    const star = (size: number) => {
      const o = new THREE.Shape();
      for (let i = 0; i < 10; i++) {
        const [a, r] = [Math.PI / 2 + (i * Math.PI) / 5, i % 2 ? size * 0.46 : size];
        o[i ? 'lineTo' : 'moveTo'](Math.cos(a) * r, Math.sin(a) * r);
      }
      return new THREE.ExtrudeGeometry(o, { depth: 0.05, bevelEnabled: false });
    };
    const fuse = new THREE.CatmullRomCurve3([[0, 0, 0], [0.02, 0.2, 0.02], [0.13, 0.36, 0], [0.3, 0.4, -0.06]].map(([x, y, z]) => new THREE.Vector3(x, top + y, z)));
    const parts: THREE.BufferGeometry[] = [
      tint(star(0.62).rotateX(-Math.PI / 2).translate(0, top - 0.012, 0.03), 1),
      tint(new THREE.TubeGeometry(fuse, 12, 0.05, 8), 0.34, 0.3, 0.4),
      tint(new THREE.SphereGeometry(0.095, 12, 10).translate(0.3, top + 0.4, -0.06), 1, 0.34, 0.2),
    ];
    // (a strip along the upper edges, so that one box doesn't run into the next)
    for (let i = 0; i < 4; i++) {
      parts.push(tint(new THREE.BoxGeometry(s - 0.1, 0.13, 0.05).translate(0, top - 0.17, s / 2), 1).rotateY((i * Math.PI) / 2));
      parts.push(tint(star(0.34).translate(0, top * 0.4, s / 2 - 0.02), 1).rotateY((i * Math.PI) / 2));
    }
    const band = new THREE.InstancedMesh(merge(...parts), new THREE.MeshStandardMaterial({ color: '#ffffff', vertexColors: true, roughness: 0.3, metalness: 0.1 }), n);
    for (const im of [box, band]) {
      im.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      im.frustumCulled = false;
      this.field.add(im);
    }
    this.gifts = { box, band, y: new Float32Array(n), v: new Float32Array(n), tint: [], dirty: true };
    const { C, R } = this;
    const homes = [0, C - 1, (R - 1) * C, R * C - 1];
    const near = (i: number) => homes.some((h) => Math.abs((h % C) - (i % C)) + Math.abs(Math.floor(h / C) - Math.floor(i / C)) <= 2);
    const mid = ((R - 1) / 2) * C + (C - 1) / 2;
    const rng = new Rng(Math.floor(Math.random() * 1e9));
    for (let i = 0; i < n; i++) {
      this.paintGift(i);
      if (this.cells[i] === FREE && !near(i) && i !== mid && rng.chance(0.68)) {
        this.cells[i] = GIFT;
        this.giftGoal++;
      }
    }
    this.giftGoal = Math.round(this.giftGoal * 0.5);
  }

  private paintGift(i: number): void {
    const [a, b] = pick([
      ['#2f6bff', '#ffe14d'],
      ['#9b4dff', '#ffd1f0'],
      ['#ff5fa8', '#ffffff'],
      ['#12b7c9', '#fff0c2'],
      ['#ffb01f', '#ffffff'],
      ['#2b2f7a', '#ffcf4d'],
      ['#ff7a2f', '#fff0c2'],
    ] as const);
    const c = new THREE.Color();
    this.gifts.box.setColorAt(i, c.set(a));
    this.gifts.band.setColorAt(i, c.set(b));
    this.gifts.tint[i] = a;
    for (const im of [this.gifts.box, this.gifts.band]) if (im.instanceColor) im.instanceColor.needsUpdate = true;
    this.gifts.dirty = true;
  }

  private drawGifts(dt: number): void {
    const g = this.gifts;
    let busy = g.dirty;
    for (let i = 0; i < g.y.length; i++) {
      if (g.y[i] <= 0) continue;
      busy = true;
      g.v[i] -= 30 * dt;
      g.y[i] += g.v[i] * dt;
      if (g.y[i] <= 0) {
        g.y[i] = 0;
        g.v[i] = 0;
        this.sound('thud', { vol: 0.35, pitch: 1.3 });
        const x = this.xOf(i % this.C);
        const z = this.zOf(Math.floor(i / this.C));
        this.smoke.emit(new THREE.Vector3(x, 0.2, z), { count: 7, jitter: 0.6, spread: 2.4, colors: ['#eef3ff', '#cfdcff'], size: [0.5, 0.9], life: [0.3, 0.7], drag: 3 });
      }
    }
    if (!busy) return;
    g.dirty = false;
    const mx = new THREE.Matrix4();
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < g.y.length; i++) {
      const on = this.cells[i] === GIFT;
      if (on) mx.makeRotationY(((i * 37) % 7) * 0.03 - 0.09).setPosition(this.xOf(i % this.C), g.y[i], this.zOf(Math.floor(i / this.C)));
      g.box.setMatrixAt(i, on ? mx : zero);
      g.band.setMatrixAt(i, on ? mx : zero);
    }
    g.box.instanceMatrix.needsUpdate = g.band.instanceMatrix.needsUpdate = true;
  }

  protected onDress(style: StyleName): void {
    const old = !!DRESS[style].plain;
    if (this.snow) this.snow.visible = !old;
    // ("But why is everything brown?" The snow has become slush.)
    this.soft!.mesh.material.color.set(style === 'brown' ? '#6b5a48' : '#8fa4d2');
    // With so few tones there's no telling a child from a box: the boxes become
    // plain blocks (light ones on the black floor, dark ones on the light floor),
    // the cakes a calm middle tone, and everybody who moves light, with a dark
    // edge all around.
    this.stark = style === 'onebit' || style === 'gameboy';
    const night = style === 'onebit';
    this.tone(this.gifts.box.material as THREE.MeshStandardMaterial, night ? '#ffffff' : '#101010');
    this.tone(this.gifts.band.material as THREE.MeshStandardMaterial, night ? '#000000' : '#c8c8c8');
    this.tone(this.cakes[0], night ? '#4a4a4a' : '#5c5c5c');
    this.tone(this.cakes[1], night ? '#8a8a8a' : '#a0a0a0');
    for (const { fig } of this.players) {
      if (this.stark) fig.dim(7);
      fig.outline(this.stark ? '#000000' : null, night ? 0.075 : 0.05);
    }
  }
  /** One flat tone, whatever the light does (or its own colours again). */
  private tone(m: THREE.MeshStandardMaterial, css: string): void {
    m.userData.was ??= { color: m.color.clone(), emissive: m.emissive.clone(), k: m.emissiveIntensity };
    const was = m.userData.was as { color: THREE.Color; emissive: THREE.Color; k: number };
    m.color.copy(was.color);
    m.emissive.copy(was.emissive);
    m.emissiveIntensity = was.k;
    if (!this.stark) return;
    m.color.setScalar(0.02);
    m.emissive.set(css);
    // (white has to be so bright that nothing is left of the dots)
    m.emissiveIntensity = css === '#ffffff' ? 6 : 1;
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected begin(): void {
    for (const m of this.men) m.safe = 1.5;
  }

  protected press(p: Player, btn: Btn): void {
    const m = this.men.find((x) => x.p === p);
    if (!m) return;
    if (btn === 'A' || btn === 'X') this.lay(m);
    else if (btn === 'B' || btn === 'Y') this.taunt(p);
  }

  private lay(m: Man, free = false): void {
    if (!m.alive || m.drop < 1) return;
    const c = this.col(m.x);
    const r = this.rowOf(m.z);
    if (this.bombAt(c, r) || this.at(c, r) !== FREE) return;
    if (!free && this.bombs.filter((b) => b.by === m.p).length >= m.max) return;
    const b = this.addBomb(c, r, m.p, m.mega ? 20 : m.range, m.mega);
    m.mega = false;
    for (const o of this.men) if (this.col(o.x) === c && this.rowOf(o.z) === r) b.off.add(o);
    this.show.state.count(m.p.member, 'bombs');
    this.sound('pop', { pitch: 0.6, vol: 0.7 });
    this.sound('crackle', { vol: 0.25 });
  }

  private addBomb(c: number, r: number, by: Player | null, range: number, mega = false): Bomb {
    const { group, body, eyes, spark } = this.cracker(by ? by.color : '#c9d2e6', mega);
    const b: Bomb = { c, r, x: this.xOf(c), z: this.zOf(r), y: 0, t: 0, fuse: FUSE, range, mega, by, group, body, eyes, spark, dx: 0, dz: 0, off: new Set(), dead: false };
    group.position.set(b.x, 0, b.z);
    this.field.add(group);
    this.bombs.push(b);
    return b;
  }

  /** A firecracker with a face. It knows what's coming. */
  private cracker(color: string, mega: boolean): { group: THREE.Group; body: THREE.Group; eyes: THREE.Object3D[]; spark: THREE.Object3D } {
    if (!this.bombParts.geo.length) {
      const pts = [
        [0, 0],
        [0.5, 0],
        [0.6, 0.08],
        [0.6, 1.0],
        [0.5, 1.1],
        [0, 1.1],
      ].map(([x, y]) => new THREE.Vector2(x, y));
      this.bombParts.geo = [
        new THREE.LatheGeometry(pts, 28),
        new THREE.TorusGeometry(0.6, 0.055, 8, 32).rotateX(Math.PI / 2),
        new THREE.SphereGeometry(0.2, 16, 12),
        new THREE.SphereGeometry(0.1, 12, 10),
        new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 1.08, 0), new THREE.Vector3(0.05, 1.28, 0), new THREE.Vector3(0.2, 1.42, 0.02), new THREE.Vector3(0.28, 1.6, 0.05)]), 12, 0.04, 6),
        new THREE.IcosahedronGeometry(0.13, 1),
        new THREE.TorusGeometry(0.09, 0.03, 6, 14),
      ];
      this.bombParts.mat = [
        new THREE.MeshStandardMaterial({ color: '#ffcf4a', roughness: 0.3, metalness: 0.6 }),
        new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.25 }),
        new THREE.MeshStandardMaterial({ color: '#15101f', roughness: 0.3 }),
        new THREE.MeshStandardMaterial({ color: '#efe3c8', roughness: 0.8 }),
        new THREE.MeshBasicMaterial({ color: new THREE.Color('#ffd98a').multiplyScalar(4) }),
      ];
    }
    const [tube, band, eye, pupil, fuse, dot, mouth] = this.bombParts.geo;
    const [gold, white, black, rope, fire] = this.bombParts.mat;
    const group = new THREE.Group();
    const body = new THREE.Group();
    group.add(body);
    const main = this.stark
      ? new THREE.MeshStandardMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0 })
      : new THREE.MeshStandardMaterial({ color: mega ? '#8a2be2' : '#d81e3a', roughness: 0.4, emissive: '#ff5a1f', emissiveIntensity: 0 });
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = body) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(x, y, z);
      m.castShadow = true;
      m.userData.shared = true;
      parent.add(m);
      return m;
    };
    add(tube, main, 0, 0, 0);
    if (this.stark) add(tube, EDGE, 0, -0.1, 0).scale.set(1.24, 1.18, 1.24);
    add(band, this.stark ? black : gold, 0, 0.14, 0);
    const team = add(band, this.stark ? black : new THREE.MeshStandardMaterial({ color, roughness: 0.4, emissive: color, emissiveIntensity: 0.35 }), 0, 0.95, 0);
    team.scale.set(1.03, 1.9, 1.03);
    const eyes = [-1, 1].map((s) => {
      const e = new THREE.Group();
      e.position.set(s * 0.21, 0.68, 0.52);
      add(eye, white, 0, 0, 0, e);
      add(pupil, black, 0, 0, 0.12, e);
      body.add(e);
      return e;
    });
    add(mouth, black, 0, 0.38, 0.585);
    add(fuse, rope, 0, 0, 0);
    const spark = add(dot, fire, 0.28, 1.6, 0.05);
    spark.castShadow = false;
    // it leans back a little, so its face can be seen from above
    const lean = new THREE.Group();
    lean.rotation.x = -0.5;
    group.add(lean);
    lean.add(body);
    return { group, body, eyes, spark };
  }

  private removeBomb(b: Bomb): void {
    b.dead = true;
    b.group.removeFromParent();
    this.bombs = this.bombs.filter((x) => x !== b);
  }

  protected tick(dt: number): void {
    for (const m of this.men) this.moveMan(m, dt);
    this.moveBombs(dt);
    this.markDanger();
    this.burn(dt);
    this.collect();
    this.newGifts(dt);
    this.runGiant(dt);
    this.runKurt(dt);
  }

  // ───────────────────────────── moving about ─────────────────────────────

  private moveMan(m: Man, dt: number): void {
    const { p } = m;
    if (!m.alive) {
      m.gone -= dt;
      if (m.gone <= 0) this.comeBack(m);
      return;
    }
    if (m.drop < 1) {
      const was = m.drop;
      m.drop = Math.min(1, m.drop + dt * 2.4);
      if (m.drop >= 1 && was < 1) {
        this.sound('thud', { vol: 0.5, pitch: 1.1 });
        this.soft?.press(m.x, m.z, m.x, m.z, 0.95, 0.75);
        this.smoke.emit(new THREE.Vector3(m.x, 0.2, m.z), { count: 12, jitter: 0.5, spread: 3.4, colors: ['#eef3ff', '#cfdcff'], size: [0.5, 1], life: [0.3, 0.8], drag: 3 });
        this.show.input.rumble(p.team, 0.4, 0.4, 120, p.slot);
      }
      return;
    }
    m.safe -= dt;
    const x0 = m.x;
    const z0 = m.z;
    const { x: sx, y: sz } = p.move;
    const mag = Math.min(1, Math.hypot(sx, sz));
    if (mag > 0.2) {
      const step = m.speed * (0.5 + 0.5 * mag) * dt;
      const alongX = Math.abs(sx) >= Math.abs(sz);
      if (!this.go(m, alongX, Math.sign(alongX ? sx : sz), step)) {
        const other = alongX ? sz : sx;
        if (Math.abs(other) > 0.3) this.go(m, !alongX, Math.sign(other), step);
      }
    }
    m.vx = (m.x - x0) / Math.max(dt, 1e-4);
    m.vz = (m.z - z0) / Math.max(dt, 1e-4);
    // bombs you have walked away from close behind you
    for (const b of this.bombs) if (b.off.has(m) && (Math.abs(m.x - b.x) > T * 0.72 || Math.abs(m.z - b.z) > T * 0.72)) b.off.delete(m);
    // footprints
    const v = Math.hypot(m.x - x0, m.z - z0);
    m.step += v;
    if (m.step > 0.62 && v > 0) {
      m.step = 0;
      m.foot = m.foot === 1 ? -1 : 1;
      const nx = -(m.z - z0) / v;
      const nz = (m.x - x0) / v;
      const fx = m.x + nx * 0.22 * m.foot;
      const fz = m.z + nz * 0.22 * m.foot;
      const dx = ((m.x - x0) / v) * 0.14;
      const dz = ((m.z - z0) / v) * 0.14;
      this.soft?.press(fx - dx, fz - dz, fx + dx, fz + dz, 0.2, 0.52);
    }
    // hiccups: a bomb falls out every time
    if (m.hiccup > 0) {
      const n = Math.ceil(m.hiccup / 1.1);
      m.hiccup -= dt;
      if (Math.ceil(m.hiccup / 1.1) < n) {
        this.popAt(new THREE.Vector3(m.x, 2.9, m.z), 'HIK!', 'info', '#c9f06a');
        this.sound('boot', { pitch: 2, vol: 0.4 });
        p.fig.mood('wow', 0.6);
        this.lay(m, true);
      }
    }
  }

  /** One step along an axis, round corners by itself. False if something is in the way. */
  private go(m: Man, alongX: boolean, dir: number, step: number): boolean {
    const c = this.col(m.x);
    const r = this.rowOf(m.z);
    const off = alongX ? m.z - this.zOf(r) : m.x - this.xOf(c);
    const past = (alongX ? m.x - this.xOf(c) : m.z - this.zOf(r)) * dir;
    const [nc, nr] = alongX ? [c + dir, r] : [c, r + dir];
    const shift = (d: number) => {
      if (alongX) m.z += d;
      else m.x += d;
    };
    if (this.blocked(nc, nr, m) && past >= -0.001) {
      this.kickAt(m, nc, nr, alongX ? dir : 0, alongX ? 0 : dir);
      // standing mostly past the corner: slide the last bit round it
      const s = Math.sign(off);
      if (Math.abs(off) < 0.28) return false;
      const [sc, sr] = alongX ? [c, r + s] : [c + s, r];
      const [dc, dr] = alongX ? [nc, r + s] : [c + s, nr];
      if (this.blocked(sc, sr, m) || this.blocked(dc, dr, m)) return false;
      shift(s * step);
      return true;
    }
    const room = this.blocked(nc, nr, m) ? -past : Infinity;
    const d = Math.min(step, room);
    if (alongX) m.x += dir * d;
    else m.z += dir * d;
    // drift to the middle of the lane
    shift(-Math.sign(off) * Math.min(Math.abs(off), step));
    return true;
  }

  private kickAt(m: Man, c: number, r: number, dx: number, dz: number): void {
    const b = this.bombAt(c, r);
    if (!b || !m.kick || b.dx || b.dz || b.y > 0) return;
    if (this.blocked(c + dx, r + dz)) return;
    b.dx = dx;
    b.dz = dz;
    this.sound('kick', { vol: 0.8 });
    m.p.fig.legs[0].rotation.x = -1.5;
  }

  private place(m: Man): void {
    const y = m.drop < 1 ? (1 - m.drop) * (1 - m.drop) * 17 : 0;
    const f = m.p.fig;
    f.root.position.set(m.x, y, m.z);
    f.root.scale.setScalar(SIZE);
    m.bubble.mesh.position.set(m.x, y + 1.5, m.z);
    m.bubble.show(m.alive ? (m.shield ? 1 : Math.min(1, m.safe / 0.6) * 0.8) : 0, this.time, m.shield ? '#4db4ff' : '#ffffff');
  }

  // ───────────────────────────── bombs and fire ─────────────────────────────

  private moveBombs(dt: number): void {
    for (const b of [...this.bombs]) {
      if (b.y > 0) {
        // falling from Kurt
        b.y = Math.max(0, b.y - 13 * dt);
        if (b.y === 0) {
          this.sound('thud', { vol: 0.4, pitch: 1.5 });
          this.soft?.press(b.x, b.z, b.x, b.z, 0.8, 0.6);
        }
      } else b.t += dt;
      if (b.dx || b.dz) {
        const v = 10.5 * dt;
        b.x += b.dx * v;
        b.z += b.dz * v;
        this.soft?.press(b.x - b.dx * v, b.z - b.dz * v, b.x, b.z, 0.55, 0.45);
        const c = this.col(b.x);
        const r = this.rowOf(b.z);
        const past = (b.x - this.xOf(c)) * b.dx + (b.z - this.zOf(r)) * b.dz;
        b.c = c;
        b.r = r;
        const [nc, nr] = [c + b.dx, r + b.dz];
        const someone = this.men.some((m) => m.alive && this.col(m.x) === nc && this.rowOf(m.z) === nr);
        if (past >= 0 && (this.blocked(nc, nr) || someone)) {
          b.x = this.xOf(c);
          b.z = this.zOf(r);
          b.dx = b.dz = 0;
          this.sound('bump', { vol: 0.5 });
        }
      }
      if (b.t >= b.fuse) this.explode(b);
    }
  }

  /** The squares a bomb reaches, as four arms from the middle. */
  private arms(b: Bomb): [number, number][][] {
    return (
      [
        [1, 0],
        [-1, 0],
        [0, 1],
        [0, -1],
      ] as const
    ).map(([dx, dz]) => {
      const out: [number, number][] = [];
      for (let i = 1; i <= b.range; i++) {
        const c = b.c + dx * i;
        const r = b.r + dz * i;
        const what = this.at(c, r);
        if (what === TOWER) break;
        out.push([c, r]);
        if (what === GIFT && !b.mega) break;
      }
      return out;
    });
  }

  private markDanger(): void {
    this.danger.fill(0);
    for (const b of this.bombs) {
      if (b.y > 0) continue;
      const k = 0.25 + 0.75 * Math.pow(b.t / b.fuse, 1.6);
      const mark = (c: number, r: number) => {
        const i = r * this.C + c;
        this.danger[i] = Math.max(this.danger[i], k);
      };
      mark(b.c, b.r);
      for (const arm of this.arms(b)) for (const [c, r] of arm) if (this.at(c, r) === FREE) mark(c, r);
    }
    for (let r = 0; r < this.R; r++)
      for (let c = 0; c < this.C; c++) {
        const i = r * this.C + c;
        this.gridData[i * 4] = Math.round(this.danger[i] * 255);
      }
    this.grid.needsUpdate = true;
  }

  private explode(b: Bomb): void {
    if (b.dead) return;
    this.removeBomb(b);
    const color = b.mega ? '#b44dff' : '#ff7a1a';
    const at = new THREE.Vector3(b.x, 0.8, b.z);
    this.boom(at, { size: b.mega ? 1.9 : 1.45, color });
    for (const p of this.players) this.show.input.rumble(p.team, 0.25, 0.3, 90, p.slot);
    this.ignite(b.c, b.r, b.by);
    for (const arm of this.arms(b)) {
      if (!arm.length) continue;
      arm.forEach(([c, r], i) => {
        const x = this.xOf(c);
        const z = this.zOf(r);
        const wait = 0.028 * (i + 1);
        this.boomless(new THREE.Vector3(x, 0.7, z), color, 1.12, wait);
        if (this.at(c, r) === GIFT) this.openGift(c, r);
        this.ignite(c, r, b.by);
      });
      const [c, r] = arm[arm.length - 1];
      this.soft?.melt(b.x, b.z, this.xOf(c), this.zOf(r), 0.92, 1);
    }
    this.soft?.melt(b.x, b.z, b.x, b.z, 1.25, 1);
  }
  /** Fire in a square, without the big bang. */
  private boomless(at: THREE.Vector3, color: string, size: number, delay: number): void {
    this.flames(at, { color, size, delay, bits: 0.16, life: 0.62, noRing: true });
  }

  private ignite(c: number, r: number, by: Player | null): void {
    const i = r * this.C + c;
    this.flame[i] = FLAME;
    this.flameBy[i] = by;
    const o = this.bombAt(c, r);
    if (o && o.y <= 0) o.t = Math.max(o.t, o.fuse - 0.09);
  }

  private burn(dt: number): void {
    for (let i = 0; i < this.flame.length; i++) if (this.flame[i] > 0) this.flame[i] -= dt;
    this.atOnce(() => this.scorch());
  }
  /** Whoever stands in the fire. */
  private scorch(): void {
    for (const m of this.men) {
      if (!m.alive || m.safe > 0 || m.drop < 1) continue;
      const c = this.col(m.x);
      const r = this.rowOf(m.z);
      const i = r * this.C + c;
      if (this.flame[i] <= 0) continue;
      // a small mercy at the edges, a bit bigger for whoever is being helped
      const near = 0.86 - 0.1 * fair.help(m.p.team);
      if (Math.abs(m.x - this.xOf(c)) > near || Math.abs(m.z - this.zOf(r)) > near) continue;
      this.hit(m, this.flameBy[i], false);
    }
  }

  private hit(m: Man, by: Player | null, giant: boolean): void {
    const at = new THREE.Vector3(m.x, 2.4, m.z);
    if (m.shield) {
      m.shield = false;
      m.safe = 1.3;
      this.popAt(at, 'SKJOLD!', 'info');
      this.sound('shatter', { vol: 0.5, pitch: 1.4 });
      return;
    }
    m.alive = false;
    m.gone = 1.9;
    m.hiccup = 0;
    m.bubble.show(0, 0);
    m.path = [];
    // you keep most of what you have found
    m.range = Math.max(2, m.range - 1);
    m.mega = false;
    const { p } = m;
    p.tag.classList.add('hidden');
    this.show.input.rumble(p.team, 1, 1, 450, p.slot);
    this.fling(p, () => void (p.fig.root.visible = false));
    this.sound('whistle', { pitch: 1.5, vol: 0.35 });
    const to = otherTeam(p.team);
    this.addPoints(to, 1);
    this.popAt(at, '+1', 'good', CONFIG.teams[to].color);
    const state = this.show.state;
    state.count(p.member, 'taken');
    if (by && by.team !== p.team) state.count(by.member, 'hits');
    // words
    const quick = this.time - this.lastHit.t < 0.5 && this.lastHit.team === p.team;
    this.lastHit = { t: this.time, team: p.team };
    if (giant) return;
    if (by === p) this.comment(pick([KANON.self1, KANON.self2]));
    else if (by && by.team === p.team) this.comment(KANON.mate);
    else if (quick) this.comment(KANON.two, true);
    else this.comment(pick([KANON.hit1, KANON.hit2, KANON.hit3, KANON.hit4]));
  }

  private comeBack(m: Man): void {
    // the corner farthest from trouble
    const { C, R } = this;
    const corners = [0, C - 1, (R - 1) * C, R * C - 1];
    let best = m.home;
    let score = -1e9;
    for (const i of corners) {
      const c = i % C;
      const r = Math.floor(i / C);
      let s = i === m.home ? 4 : 0;
      if (this.blocked(c, r) || this.danger[i] > 0) s -= 40;
      for (const o of this.men) if (o !== m && o.alive) s += Math.min(12, Math.hypot(o.x - this.xOf(c), o.z - this.zOf(r))) * (o.p.team === m.p.team ? 0.4 : 1);
      if (s > score) {
        score = s;
        best = i;
      }
    }
    const c = best % C;
    const r = Math.floor(best / C);
    m.x = this.xOf(c);
    m.z = this.zOf(r);
    m.alive = true;
    m.drop = 0;
    m.safe = 2.3 + 0.5 * fair.help(m.p.team);
    const f = m.p.fig;
    this.field.add(f.root);
    f.root.visible = true;
    f.root.rotation.set(0, m.x < 0 ? 0.6 : -0.6, 0);
    f.play(null);
    f.pose({});
    f.mood('happy', 1.2);
  }

  // ───────────────────────────── the boxes ─────────────────────────────

  private openGift(c: number, r: number): void {
    const i = r * this.C + c;
    this.cells[i] = FREE;
    this.gifts.dirty = true;
    this.gifts.y[i] = this.gifts.v[i] = 0;
    const at = new THREE.Vector3(this.xOf(c), 0.9, this.zOf(r));
    this.bits.emit(at, { count: 26, jitter: 0.5, spread: 6, vel: new THREE.Vector3(0, 7, 0), gravity: 15, drag: 0.6, colors: [this.gifts.tint[i], '#ffffff', '#ffe14d'], size: [0.16, 0.36], life: [0.7, 1.5] });
    if (Math.random() > 0.5) return;
    const kinds: ItemKind[] = ['fire', 'fire', 'more', 'more', 'shoe', 'kick', 'shield', 'mega', 'hiccup'];
    this.addItem(pick(kinds), c, r);
  }

  private icon(kind: ItemKind): THREE.Texture {
    let t = this.iconTex.get(kind);
    if (!t) {
      const { icon, color } = ITEM[kind];
      t = canvasTex(256, 256, (g, w) => {
        g.fillStyle = color;
        g.beginPath();
        g.arc(w / 2, w / 2, w / 2, 0, 7);
        g.fill();
        g.strokeStyle = '#ffffff';
        g.lineWidth = 16;
        g.beginPath();
        g.arc(w / 2, w / 2, w / 2 - 12, 0, 7);
        g.stroke();
        g.font = '140px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(icon, w / 2, w / 2 + 10);
      });
      this.iconTex.set(kind, t);
    }
    return t;
  }

  private coinOf(kind: ItemKind): THREE.MeshStandardMaterial[] {
    let mats = this.coinMats.get(kind);
    if (!mats) {
      const map = this.icon(kind);
      const face = new THREE.MeshStandardMaterial({ map, emissiveMap: map, emissive: '#ffffff', emissiveIntensity: 0.1, roughness: 0.45 });
      const edge = new THREE.MeshStandardMaterial({ color: ITEM[kind].color, roughness: 0.35, metalness: 0.2 });
      this.coinMats.set(kind, (mats = [edge, face, face]));
    }
    return mats;
  }

  private addItem(kind: ItemKind, c: number, r: number): void {
    const group = new THREE.Group();
    const coin = new THREE.Mesh(this.coin, this.coinOf(kind));
    coin.rotation.set(0.62, 0, 0);
    coin.castShadow = true;
    group.add(coin);
    group.position.set(this.xOf(c), 0.95, this.zOf(r));
    this.field.add(group);
    this.items.push({ kind, c, r, group, t: 0 });
  }

  private removeItem(it: Item): void {
    it.group.removeFromParent();
    this.items = this.items.filter((x) => x !== it);
  }

  private collect(): void {
    for (const it of [...this.items]) {
      const i = it.r * this.C + it.c;
      // left lying in the fire (not right away: it was inside the box)
      if (it.t > 0.7 && this.flame[i] > 0) {
        this.smoke.emit(it.group.position, { count: 6, jitter: 0.3, spread: 1.5, colors: ['#3a3346'], size: [0.5, 0.9], life: [0.4, 0.8] });
        this.removeItem(it);
        continue;
      }
      const m = this.men.find((x) => x.alive && x.drop >= 1 && this.col(x.x) === it.c && this.rowOf(x.z) === it.r);
      if (!m) continue;
      this.removeItem(it);
      this.take(m, it.kind);
    }
  }

  private take(m: Man, kind: ItemKind): void {
    const at = new THREE.Vector3(m.x, 2.9, m.z);
    this.popAt(at, KANON_BOX[kind], kind === 'hiccup' ? 'bad' : 'good', ITEM[kind].color);
    this.sound(kind === 'hiccup' ? 'wrong' : 'coin', { vol: 0.7 });
    this.show.input.rumble(m.p.team, 0.3, 0.5, 120, m.p.slot);
    this.glow.emit(at, { count: 18, jitter: 0.3, spread: 3.4, colors: [ITEM[kind].color, '#ffffff'], size: [0.12, 0.3], life: [0.3, 0.7], drag: 2 });
    if (kind !== 'hiccup') m.p.fig.mood('happy', 1.2);
    switch (kind) {
      case 'fire':
        m.range = Math.min(7, m.range + 1);
        break;
      case 'more':
        m.max = Math.min(5, m.max + 1);
        break;
      case 'shoe':
        m.speed = Math.min(8.6, m.speed + 0.75);
        break;
      case 'kick':
        m.kick = true;
        break;
      case 'shield':
        m.shield = true;
        break;
      case 'mega':
        m.mega = true;
        this.comment(KANON.mega);
        break;
      case 'hiccup':
        m.hiccup = 6.6;
        this.comment(KANON.hiccup, true);
        break;
    }
  }

  private newGifts(dt: number): void {
    this.giftT -= dt;
    if (this.giftT > 0) return;
    this.giftT = 1.6;
    let n = 0;
    for (const x of this.cells) if (x === GIFT) n++;
    if (n >= this.giftGoal) return;
    const { C, R } = this;
    for (let k = 0; k < 12; k++) {
      const c = Math.floor(Math.random() * C);
      const r = Math.floor(Math.random() * R);
      const i = r * C + c;
      if (this.cells[i] !== FREE || this.bombAt(c, r) || this.danger[i] > 0 || this.items.some((t) => t.c === c && t.r === r)) continue;
      if (c === (C - 1) / 2 && r === (R - 1) / 2) continue;
      if (this.men.some((m) => Math.hypot(m.x - this.xOf(c), m.z - this.zOf(r)) < T * 2.2)) continue;
      this.cells[i] = GIFT;
      this.paintGift(i);
      this.gifts.y[i] = 15;
      this.gifts.v[i] = 0;
      return;
    }
  }

  // ───────────────────────────── the giant one ─────────────────────────────

  /** Can the giant one in the middle not see this spot? (The same sum as in the ground's shader.) */
  private sheltered(x: number, z: number): boolean {
    const L = Math.hypot(x, z);
    if (L < 0.5) return false;
    const dx = x / L;
    const dz = z / L;
    return this.spots.some((t) => {
      const along = t.x * dx + t.z * dz;
      const back = L - along;
      if (along < 0.5 || back < 0.4 || back > 3.2) return false;
      return Math.hypot(t.x - dx * along, t.z - dz * along) < 0.98;
    });
  }

  private runGiant(dt: number): void {
    if (!this.giant) {
      if (!this.giantAt.length || this.played < this.giantAt[0] || this.left < 7) return;
      this.giantAt.shift();
      const { group, eyes } = this.cracker('#ffd23f', false);
      group.scale.setScalar(2.35);
      group.position.set(0, 26, 0);
      this.field.add(group);
      this.giant = { group, t: 0, land: 0, said: 0, face: eyes[0] };
      this.message('KÆMPEKANONSLAG!', 'warn', 2.6, 'Gem jer bag en kransekage!');
      this.comment(KANON.giant, true);
      this.sound('whistle', { pitch: 0.6, vol: 0.8 });
      return;
    }
    const g = this.giant;
    if (g.land < 1) {
      g.land = Math.min(1, g.land + dt / 0.8);
      g.group.position.y = 26 * (1 - g.land * g.land);
      if (g.land >= 1) {
        const c = (this.C - 1) / 2;
        const r = (this.R - 1) / 2;
        for (const [a, b] of [[c, r], [c + 1, r], [c - 1, r], [c, r + 1], [c, r - 1]]) if (this.at(a, b) === GIFT) this.openGift(a, b);
        const b = this.bombAt(c, r);
        if (b) this.removeBomb(b);
        this.shake(0.9);
        this.sound('thud', { vol: 1.4, pitch: 0.5 });
        this.soft?.press(0, 0, 0, 0, 2.6, 0.8);
        this.soft?.ring(0, 0, '#ffffff', 1.4);
        this.smoke.emit(new THREE.Vector3(0, 0.3, 0), { count: 36, jitter: 1.4, spread: 8, colors: ['#eef3ff', '#cfdcff'], size: [0.8, 1.6], life: [0.5, 1.1], drag: 3 });
        // whoever stood there is pushed aside
        for (const m of this.men) if (Math.hypot(m.x, m.z) < T * 0.9) {
          m.x = this.xOf(c) + (m.x < 0 ? -T : T);
          m.z = this.zOf(r);
        }
      }
      return;
    }
    g.t += dt;
    const T_ = 5.2;
    const k = g.t / T_;
    this.ug.value.set(0, 0, 0, Math.min(1, 0.25 + k * 0.75));
    const beat = Math.abs(Math.sin(g.t * (3 + k * 4)));
    g.group.scale.setScalar(2.35 * (1 + beat * 0.07 * (0.4 + k)));
    const left = Math.ceil(T_ - g.t);
    if (left <= 3 && left > 0 && g.said !== left) {
      g.said = left;
      this.message(String(left), 'warn', 0.8);
      this.sound('beep', { pitch: 1.5 - left * 0.18, vol: 0.8 });
    }
    if (g.t < T_) return;
    // bang
    this.giant = null;
    this.ug.value.w = 0;
    g.group.removeFromParent();
    this.view.fx.flash = 1;
    this.view.fx.chroma = 1.4;
    this.shake(1.5);
    this.slowmo(0.35, 0.7);
    this.sound('boom', { vol: 1.5, pitch: 0.55 });
    this.sound('boom', { vol: 1, pitch: 0.8, delay: 0.08 });
    this.boom(new THREE.Vector3(0, 2, 0), { size: 2.6, color: '#ff8a2a', bits: 2.4, life: 1.1, quiet: true });
    for (let i = 0; i < 16; i++) this.boomless(new THREE.Vector3((Math.random() - 0.5) * 5.5, 1 + Math.random() * 3.4, (Math.random() - 0.5) * 5), i % 3 ? '#ff7a1a' : '#ffb02a', 1.5 + Math.random() * 1.1, Math.random() * 0.22);
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const d = 5 + (i % 3) * 3.4;
      const [x, z] = [Math.cos(a) * d, Math.sin(a) * d * 0.75];
      if (!this.sheltered(x, z)) this.boomless(new THREE.Vector3(x, 1, z), '#ff8a2a', 1.7, 0.05 + d * 0.018);
    }
    this.soft?.melt(0, 0, 0, 0, 5.4, 1);
    for (let i = 0; i < 12; i++) {
      const a = (i / 12) * Math.PI * 2 + 0.13;
      this.soft?.melt(Math.cos(a) * 4, Math.sin(a) * 4, Math.cos(a) * 9, Math.sin(a) * 7.4, 0.9, 0.8);
    }
    for (let r = 0; r < this.R; r++) for (let c = 0; c < this.C; c++) if (this.at(c, r) === GIFT && !this.sheltered(this.xOf(c), this.zOf(r)) && Math.random() < 0.7) this.openGift(c, r);
    for (const b of [...this.bombs]) if (!this.sheltered(b.x, b.z)) b.t = Math.max(b.t, b.fuse - 0.15 - Math.random() * 0.3);
    let n = 0;
    this.atOnce(() => {
      for (const m of this.men) {
        if (!m.alive || m.safe > 0 || m.drop < 1 || this.sheltered(m.x, m.z)) continue;
        this.hit(m, null, true);
        n++;
      }
    });
    window.setTimeout(() => this.alive && this.phase === 'play' && this.comment(n ? KANON.giantHit : KANON.giantAll, true), 900);
  }

  // ───────────────────────────── Kurt flies past ─────────────────────────────

  /** Sudden death: if nobody dares to do anything, Kurt soon comes to get it over with. */
  protected timeUp(): void {
    super.timeUp();
    this.kurtT = 14;
  }

  private runKurt(dt: number): void {
    if (this.row < 2 && !this.overtime) return;
    if (!this.flight) {
      this.kurtT -= dt;
      if (this.kurtT > 0 || this.giant || (this.left < 8 && !this.overtime)) return;
      this.kurtT = 13;
      this.flight = { t: 0, row: 1 + Math.floor(Math.random() * (this.R - 2)), next: 2 };
      this.comment(pick([KANON.kurt1, KANON.kurt2]), true);
      this.sound('launch', { vol: 0.5, pitch: 0.8 });
      return;
    }
    const w = this.flight;
    w.t += dt;
    const half = (this.C * T) / 2 + 9;
    const x = -half + w.t * 7.5;
    const z = this.zOf(w.row);
    this.kurt.root.position.set(x, 4.6 + Math.sin(w.t * 3) * 0.4, z);
    this.kurt.root.rotation.set(0, 0.9, -0.22);
    const c = Math.round(x / T + (this.C - 1) / 2);
    if (c >= w.next && c < this.C - 1) {
      w.next = c + 2;
      const r = THREE.MathUtils.clamp(w.row + pick([-1, 0, 0, 1]), 0, this.R - 1);
      if (this.at(c, r) === FREE && !this.bombAt(c, r)) {
        const b = this.addBomb(c, r, null, 3);
        b.y = 4.4;
        b.fuse = 2.1;
        this.sound('whoosh', { pitch: 0.8, vol: 0.4 });
      }
    }
    if (x > half) {
      this.kurt.root.position.set(0, AWAY, 0);
      this.flight = null;
    }
  }

  // ───────────────────────────── every frame ─────────────────────────────

  protected idle(dt: number): void {
    const t = this.time;
    if (this.phase !== 'won' && this.phase !== 'outro') {
      for (const m of this.men) {
        if (!m.alive) continue;
        this.place(m);
        if (m.drop < 1) m.p.fig.animate(t * 9, 0.6, true);
        else this.walk(m.p, m.vx, m.vz, dt, m.speed);
        this.tagAt(m.p, new THREE.Vector3(m.x, 3.75, m.z));
        if (this.danger[this.rowOf(m.z) * this.C + this.col(m.x)] > 0.55 && m.p.fig.playing === null) m.p.fig.mood('wow', 0.3);
      }
      this.drawGifts(dt);
    }
    for (const b of this.bombs) {
      const k = Math.min(1, b.t / b.fuse);
      b.group.position.set(b.x, b.y, b.z);
      // (it throbs quicker and quicker, but never so quickly that it flickers)
      const pulse = Math.sin(b.t * (4 + k * 6));
      const s = 1 + pulse * 0.07 * (0.4 + k) + Math.pow(k, 8) * 0.35;
      const big = b.mega ? 1.34 : 1.14;
      b.body.scale.set(s * big, ((2 - s) * 0.35 + s * 0.65) * big, s * big);
      if (b.dx || b.dz) b.body.rotation.x += dt * 12;
      else b.body.rotation.x *= 0.8;
      for (const e of b.eyes) e.scale.setScalar(1 + k * 0.55);
      // (alive, but not flickering)
      b.spark.scale.setScalar(1.2 + 0.28 * Math.sin(t * 9 + b.x * 3) + 0.16 * Math.sin(t * 13.7 + b.z * 5));
      const main = (b.body.children[0] as THREE.Mesh).material as THREE.MeshStandardMaterial;
      if (this.stark) {
        // (it can't turn red here: it blinks)
        const dark = pulse > 0.2 && k > 0.3;
        main.color.setScalar(dark ? 0.01 : 1);
        main.emissiveIntensity = dark ? 0 : 6;
      } else main.emissiveIntensity = (0.75 + 0.25 * pulse) * k * k * 1.3;
      if (Math.random() < dt * 34) {
        b.spark.getWorldPosition(SPARK);
        this.glow.emit(SPARK, { count: 1, spread: 1.6, vel: UP, gravity: 5, colors: ['#ffd98a', '#ff9a3d'], size: [0.08, 0.18], life: [0.2, 0.5] });
      }
    }
    if (this.giant) {
      const g = this.giant.group;
      g.rotation.y = Math.sin(t * 2) * 0.25;
      if (Math.random() < dt * 60) this.glow.emit(SPARK.set(0.66, g.position.y + 3.8 * (g.scale.x / 2.35), 0.1), { count: 2, spread: 4, vel: UP, gravity: 7, colors: ['#ffd98a', '#ff9a3d', '#ffffff'], size: [0.14, 0.34], life: [0.3, 0.8] });
    }
    for (const it of this.items) {
      it.t += dt;
      it.group.position.y = 0.95 + Math.sin(t * 3 + it.c) * 0.12;
      it.group.children[0].rotation.z = Math.sin(t * 2.2 + it.r) * 0.3;
      it.group.scale.setScalar(Math.min(1, it.t * 5));
    }
    if (this.bulbs) {
      const { im, cols } = this.bulbs;
      const c = new THREE.Color();
      for (let i = 0; i < im.count; i++) im.setColorAt(i, c.copy(cols[i % cols.length]).multiplyScalar(1.35 + 0.65 * Math.sin(t * 1.6 - i * 0.7)));
      im.instanceColor!.needsUpdate = true;
    }
    if (this.soft) {
      const m = this.soft.uniform('uClock');
      if (m) m.value = t;
    }
    if (this.snow) (this.snow.material as THREE.ShaderMaterial).uniforms.uTime.value = t;
    if (this.flight) this.kurt.update(dt, this.show.kurt.mouth, this.show.kurt.speaking);
  }

  protected extraSpots(free: THREE.Vector3[]): void {
    this.bombs.slice(0, 2).forEach((b, i) => {
      const at = this.view.inPicture(SPARK.set(b.x, 1, b.z));
      free[i].set(at.x, at.y, 0.1 + 0.015 * Math.sin(this.time * 8 + i));
    });
  }

  protected onWon(): void {
    for (const b of [...this.bombs]) this.removeBomb(b);
    if (this.giant) this.giant.group.removeFromParent();
    this.giant = null;
    this.flight = null;
    this.kurt.root.position.set(0, AWAY, 0);
    this.ug.value.w = 0;
    this.danger.fill(0);
    this.markDanger();
    for (const m of this.men) m.bubble.show(0, 0);
    // room for the podium
    const c0 = (this.C - 1) / 2;
    const r0 = (this.R - 1) / 2;
    for (let r = 0; r < this.R; r++) for (let c = 0; c < this.C; c++) if (this.at(c, r) === GIFT && (Math.abs(c - c0) <= 3 || r > r0) && r >= r0 - 2) this.cells[r * this.C + c] = FREE;
    this.gifts.dirty = true;
    this.drawGifts(0);
    for (const it of [...this.items]) this.removeItem(it);
    const mx = new THREE.Matrix4();
    this.field.traverse((o) => {
      const im = o as THREE.InstancedMesh;
      if (!im.isInstancedMesh || im.count !== this.spots.length) return;
      this.spots.forEach((s, i) => {
        if (Math.abs(s.x) < 7 && s.z > -3.5) im.setMatrixAt(i, mx.makeScale(0, 0, 0));
        else if (s.z > 3) im.setMatrixAt(i, mx.makeScale(0, 0, 0));
      });
      im.instanceMatrix.needsUpdate = true;
    });
  }

  exit(): void {
    for (const t of this.iconTex.values()) t.dispose();
    this.grid?.dispose();
    super.exit();
    for (const g of [...this.bombParts.geo, this.coin]) g.dispose();
    for (const m of [...this.bombParts.mat, ...[...this.coinMats.values()].flat()]) m.dispose();
  }

  // ═════════════════════════════ the computer ═════════════════════════════

  protected think(p: Player, dt: number): void {
    const m = this.men.find((x) => x.p === p);
    p.move.x = p.move.y = 0;
    if (!m || !m.alive || m.drop < 1) return;
    m.thinkT -= dt;
    const { C } = this;
    const here = this.rowOf(m.z) * C + this.col(m.x);
    const hot = (i: number) => this.danger[i] > 0 || this.flame[i] > 0 || (this.giantHere && !this.sheltered(this.xOf(i % C), this.zOf(Math.floor(i / C))));
    if (m.thinkT <= 0 || !m.path.length) {
      m.thinkT = 0.18 + Math.random() * 0.16;
      if (hot(here)) m.path = this.route(m, here, (i) => !hot(i), true) ?? [];
      else {
        const foes = this.rivals(p.team).map((q) => this.men.find((x) => x.p === q)!).filter((x) => x.alive);
        const c = here % C;
        const r = Math.floor(here / C);
        const nextTo = (i: number, what: (c: number, r: number) => boolean) => [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([a, b]) => what((i % C) + a, Math.floor(i / C) + b));
        const gift = (i: number) => nextTo(i, (a, b) => this.at(a, b) === GIFT);
        const foe = foes.some((f) => (this.col(f.x) === c && Math.abs(this.rowOf(f.z) - r) <= m.range) || (this.rowOf(f.z) === r && Math.abs(this.col(f.x) - c) <= m.range));
        if ((gift(here) || foe) && Math.random() < 0.85 && this.canEscape(m, here)) {
          this.lay(m);
          m.thinkT = 0;
          m.path = [];
          return;
        }
        const goals: ((i: number) => boolean)[] = [(i) => this.items.some((t) => t.kind !== 'hiccup' && t.r * C + t.c === i), (i) => i !== here && gift(i), (i) => foes.some((f) => this.rowOf(f.z) * C + this.col(f.x) === i)];
        m.path = [];
        for (const g of goals) {
          const way = this.route(m, here, (i) => g(i) && !hot(i), false);
          if (way?.length) {
            m.path = way;
            break;
          }
        }
      }
    }
    const next = m.path[0];
    if (next === undefined) return;
    const dx = this.xOf(next % C) - m.x;
    const dz = this.zOf(Math.floor(next / C)) - m.z;
    if (Math.hypot(dx, dz) < 0.16) {
      m.path.shift();
      return;
    }
    if (Math.abs(dx) > Math.abs(dz)) p.move.x = Math.sign(dx);
    else p.move.y = Math.sign(dz);
  }

  /** Shortest way to a square that fits (without the first square). */
  private route(m: Man, from: number, goal: (i: number) => boolean, flee: boolean): number[] | null {
    const { C, R } = this;
    const prev = new Int16Array(C * R).fill(-1);
    prev[from] = from;
    const line = [from];
    for (let h = 0; h < line.length; h++) {
      const i = line[h];
      if (i !== from && goal(i)) {
        const out = [i];
        while (prev[out[0]] !== from) out.unshift(prev[out[0]]);
        return out;
      }
      const c = i % C;
      const r = Math.floor(i / C);
      for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const j = (r + b) * C + c + a;
        if (!this.inside(c + a, r + b) || prev[j] !== -1 || this.blocked(c + a, r + b, m)) continue;
        if (this.flame[j] > 0 || (!flee && this.danger[j] > 0)) continue;
        prev[j] = i;
        line.push(j);
      }
    }
    return null;
  }

  private canEscape(m: Man, here: number): boolean {
    const { C } = this;
    const reach = new Set<number>([here]);
    const fake = { c: here % C, r: Math.floor(here / C), range: m.range, mega: m.mega } as Bomb;
    for (const arm of this.arms(fake)) for (const [c, r] of arm) reach.add(r * C + c);
    const way = this.route(m, here, (i) => !reach.has(i) && this.danger[i] <= 0, true);
    return !!way && way.length <= 7;
  }
}

const SPARK = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1.4, 0);

/** A dark edge around a bomb: its own shape, a little bigger, seen from the inside. */
const EDGE = new THREE.MeshBasicMaterial({ color: '#000000', side: THREE.BackSide });

/** Snowflakes that fall for ever (all of it on the graphics card). */
export function snowfall(hx: number, hz: number, count: number, high = 14): THREE.Points {
  const pos = new Float32Array(count * 3);
  const rnd = new Float32Array(count * 2);
  for (let i = 0; i < count; i++) {
    pos.set([(Math.random() * 2 - 1) * hx, Math.random() * high, (Math.random() * 2 - 1) * hz], i * 3);
    rnd.set([Math.random(), Math.random()], i * 2);
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  geo.setAttribute('rnd', new THREE.BufferAttribute(rnd, 2));
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { uTime: { value: 0 }, uHigh: { value: high } },
    vertexShader: /* glsl */ `
      attribute vec2 rnd; uniform float uTime; uniform float uHigh; varying float vA;
      void main() {
        vec3 p = position;
        p.y = mod(p.y - uTime * (0.9 + rnd.x * 1.1), uHigh);
        p.x += sin(uTime * (0.5 + rnd.y) + rnd.x * 40.0) * 0.6;
        p.z += cos(uTime * (0.4 + rnd.x) + rnd.y * 40.0) * 0.5;
        vec4 mv = modelViewMatrix * vec4(p, 1.0);
        vA = smoothstep(0.0, 1.0, p.y) * (1.0 - smoothstep(uHigh - 2.0, uHigh, p.y));
        gl_PointSize = (1.2 + rnd.x * 1.4) * 95.0 / -mv.z * projectionMatrix[1][1] * 0.32;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: 'varying float vA; void main() { float r = length(gl_PointCoord - 0.5); gl_FragColor = vec4(0.95, 0.97, 1.0, vA * 0.75 * (1.0 - smoothstep(0.15, 0.5, r))); }',
  });
  const s = new THREE.Points(geo, mat);
  s.frustumCulled = false;
  return s;
}

/** Cobblestones in arcs, seen from above, covering a ground of w × h units. */
function cobbles(w: number, h: number): THREE.CanvasTexture {
  const k = 48;
  return canvasTex(Math.round(w * k), Math.round(h * k), (g, W, H) => {
    g.fillStyle = '#241c22';
    g.fillRect(0, 0, W, H);
    const rng = new Rng(12);
    const s = k * 0.42;
    for (let y = -1; y < H / s + 1; y++)
      for (let x = -1; x < W / s + 2; x++) {
        const px = (x + (y % 2 ? 0.5 : 0)) * s + rng.range(-1.5, 1.5);
        const py = y * s + Math.sin(x * 0.42) * s * 0.55;
        const v = rng.range(0.55, 1);
        const warm = rng.range(-8, 14);
        g.fillStyle = `rgb(${Math.round(104 * v + warm)},${Math.round(92 * v)},${Math.round(96 * v - warm * 0.4)})`;
        g.beginPath();
        g.roundRect(px - s * 0.43, py - s * 0.41, s * 0.86, s * 0.82, s * 0.24);
        g.fill();
        g.fillStyle = 'rgba(255,240,225,.13)';
        g.beginPath();
        g.ellipse(px - s * 0.08, py - s * 0.12, s * 0.24, s * 0.16, 0, 0, 7);
        g.fill();
      }
  });
}
