import * as THREE from 'three';
import { FINALE_TEKST as T } from '../../content/spil/finale.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cyl, ring, turned } from '../../figures/shapes.ts';
import { canvasTex, merge } from '../kit.ts';
import { box, Build, Mats } from '../worlds/kit.ts';
import { BULBS, bulbs, type Lamp, LIGHT, shaft, string } from './bulbs.ts';
import { Crowd, type Seat } from './crowd.ts';
import { ADULTS, KIDS, rinkShape } from './ice.ts';
import { path, type Step, sweep } from './rink.ts';
import { RINK } from './sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURTS ISSTADION. A stand full of life along the far side, floodlights on
//  striped masts, fairy lights from one to the other, a big screen on top, two
//  benches for the teams and a desk for the commentator in the middle.
//
//  It knows nothing about the match, so it can be used for other things (the
//  ceremony): `cheer`, `light`, `screen`, and with `floor` a wooden stage lies
//  where the rink would have been.
//
//  World units: the ground is y = 0, the viewers look from +z.
// ─────────────────────────────────────────────────────────────────────────────

const { HL, HW, R } = RINK;
const ROWS = 8;
const FIRST = 5.5;
const DEEP = 1.42;
const RISE = 0.94;
const FOOT = 2.75;
const NIGHT = '#27306a';
/** Where the benches stand, where one sits on them, and where the commentator is. */
export const BENCH = { x: 8.9, y: 1.3, z: -13.95, gap: 1.72 } as const;
export const BOOTH = new THREE.Vector3(0, 1.62, -14.6);
export const MASTS: readonly [number, number][] = [[-27, -26], [27, -26], [-31, 19], [31, 19]];
const MAST = 25;

/** The part of the far side where people can sit: the straight, and most of the corners. */
const curve = (): Step[] => path(-1, 0.6).filter((s) => s.nz < -0.55);

// ───────────────────────────── the big screen ─────────────────────────────

export class BigScreen {
  readonly root = new THREE.Group();
  readonly canvas: HTMLCanvasElement;
  private readonly tex: THREE.CanvasTexture;
  private readonly mat: THREE.MeshBasicMaterial;
  /** The picture itself, and what the ice shows of it: only its colours. (For whoever has a mirror.) */
  readonly face: THREE.Mesh;
  readonly sign: THREE.Mesh;
  readonly haze: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly soft: THREE.CanvasTexture;
  static readonly W = 1024;
  static readonly H = 512;
  /** Half its width and half its height, with the frame of lamps. */
  static readonly FRAME = [8.05, 4.3] as const;

  constructor(mats: Mats) {
    this.tex = canvasTex(BigScreen.W, BigScreen.H, (c, w, h) => {
      c.fillStyle = '#0b1030';
      c.fillRect(0, 0, w, h);
    });
    this.tex.generateMipmaps = true;
    this.canvas = this.tex.image as HTMLCanvasElement;
    this.mat = new THREE.MeshBasicMaterial({ map: this.tex });
    this.mat.color.setScalar(0.95);
    const face = (this.face = new THREE.Mesh(new THREE.PlaneGeometry(15, 7.5), this.mat));
    face.position.z = 0.47;
    face.userData.noShadow = true;
    this.soft = canvasTex(48, 30, () => {});
    this.soft.generateMipmaps = false;
    this.soft.minFilter = THREE.LinearFilter;
    this.haze = new THREE.Mesh(
      new THREE.PlaneGeometry(22.5, 14),
      new THREE.MeshBasicMaterial({ map: this.soft, transparent: true, depthWrite: false, ...LIGHT, fog: false }),
    );
    this.haze.position.set(0, -0.6, 0.6);
    this.haze.visible = false;
    this.haze.userData.noShadow = true;
    const b = new Build();
    const gloss = mats.get('gloss');
    b.add(gloss, box(16.2, 8.7, 0.8, 0.35), '#232a5c');
    b.add(gloss, box(15.5, 8.0, 0.2, 0.08), '#0b0e26', [0, 0, 0.33]);
    for (const x of [-1, 1]) b.add(gloss, cyl(0.42, 0.42, 8.6, 16), (_x, y, z, c) => c.set(Math.floor((y + z * 0.6 + x * 0.6) * 1.1) % 2 ? '#fff1d6' : '#d63f8c'), [x * 5.4, -8, -0.2]);
    b.into(this.root);
    this.root.add(face, this.haze);
    const [W, H] = BigScreen.FRAME;
    this.root.add(bulbs(string([[-W, -H, 0.4], [W, -H, 0.4], [W, H, 0.4], [-W, H, 0.4], [-W, -H, 0.4]], 0.66), 0.16));
    // the name of the place, over it
    const name = canvasTex(1536, 224, (c, w, h) => {
      c.clearRect(0, 0, w, h);
      c.font = `700 176px ${FONT_FUN}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.lineWidth = 34;
      c.strokeStyle = '#a3142c';
      c.strokeText(T.arena, w / 2, h / 2 + 8);
      c.lineWidth = 12;
      c.strokeStyle = '#ffd36a';
      c.strokeText(T.arena, w / 2, h / 2 + 8);
      c.fillStyle = '#fff8e2';
      c.fillText(T.arena, w / 2, h / 2 + 8);
    });
    const lamps = new THREE.MeshBasicMaterial({ map: name, transparent: true, depthWrite: false });
    lamps.color.setScalar(1.05);
    this.sign = new THREE.Mesh(new THREE.PlaneGeometry(17, 2.48), lamps);
    this.sign.position.set(0, 5.7, 0.2);
    this.sign.userData.noShadow = true;
    this.root.add(this.sign);
  }

  /** How many times something new has been drawn. */
  drawn = 0;

  /** Draw something. It stays until the next time. (`lamps` = false: it's a picture of the screen itself.) */
  draw(fn: (c: CanvasRenderingContext2D, w: number, h: number) => void, lamps = true): void {
    const c = this.canvas.getContext('2d')!;
    this.drawn++;
    c.save();
    fn(c, BigScreen.W, BigScreen.H);
    c.restore();
    if (lamps) {
      c.fillStyle = 'rgba(4,6,30,.16)';
      for (let y = 0; y < BigScreen.H; y += 8) c.fillRect(0, y, BigScreen.W, 2);
      for (let x = 0; x < BigScreen.W; x += 8) c.fillRect(x, 0, 2, BigScreen.H);
    }
    this.tex.needsUpdate = true;
    const s = (this.soft.image as HTMLCanvasElement).getContext('2d')!;
    s.clearRect(0, 0, 48, 30);
    s.filter = 'blur(2.6px)';
    s.drawImage(this.canvas, 8, 7, 32, 16);
    s.filter = 'none';
    this.soft.needsUpdate = true;
  }
  /** A few big words. */
  words(text: string, sub = '', color = '#ffe14d', back = '#131a4a'): void {
    this.draw((c, w, h) => {
      c.fillStyle = back;
      c.fillRect(0, 0, w, h);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillStyle = color;
      let z = 230;
      do c.font = `700 ${z}px ${FONT_FUN}`;
      while (c.measureText(text).width > w - 70 && (z -= 6) > 40);
      c.fillText(text, w / 2, sub ? h * 0.42 : h * 0.53);
      if (!sub) return;
      c.fillStyle = '#ffffff';
      let s = 92;
      do c.font = `700 ${s}px ${FONT_FUN}`;
      while (c.measureText(sub).width > w - 70 && (s -= 4) > 30);
      c.fillText(sub, w / 2, h * 0.8);
    });
  }
  /** Both teams' goals. */
  score(kids: number, adults: number, foot: string): void {
    this.draw((c, w, h) => {
      const half = (x: number, color: string, dark: string, n: number, name: string) => {
        const g = c.createLinearGradient(0, 0, 0, h);
        g.addColorStop(0, color);
        g.addColorStop(1, dark);
        c.fillStyle = g;
        c.fillRect(x, 0, w / 2, h);
        c.fillStyle = '#ffffff';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.font = `700 300px ${FONT_FUN}`;
        c.lineWidth = 34;
        c.lineJoin = 'round';
        c.strokeStyle = '#1b0f3d';
        c.strokeText(String(n), x + w / 4, h * 0.55);
        c.fillText(String(n), x + w / 4, h * 0.55);
        c.font = `700 62px ${FONT_FUN}`;
        c.fillText(name, x + w / 4, h * 0.13);
      };
      half(0, KIDS, '#a8480a', kids, T.teams[0]);
      half(w / 2, ADULTS, '#12337e', adults, T.teams[1]);
      c.fillStyle = '#1b0f3d';
      c.fillRect(0, h - 74, w, 74);
      c.fillRect(w / 2 - 5, 0, 10, h);
      c.fillStyle = '#ffe14d';
      c.font = `700 56px ${FONT_FUN}`;
      c.fillText(foot, w / 2, h - 36);
    });
  }
  /** Somebody's face, as big as a house. */
  hero(pic: HTMLCanvasElement, name: string, color: string, word: string): void {
    this.draw((c, w, h) => {
      c.fillStyle = color;
      c.fillRect(0, 0, w, h);
      c.fillStyle = 'rgba(255,255,255,.2)';
      for (let i = 0; i < 16; i++) {
        c.beginPath();
        c.moveTo(w * 0.27, h * 0.55);
        c.arc(w * 0.27, h * 0.55, w, (i / 16) * Math.PI * 2, ((i + 0.5) / 16) * Math.PI * 2);
        c.fill();
      }
      const s = h * 1.04;
      c.drawImage(pic, w * 0.27 - s / 2, h - s * 0.99, s, s);
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.lineJoin = 'round';
      c.strokeStyle = '#1b0f3d';
      c.lineWidth = 30;
      const line = (text: string, y: number, size: number, ink: string) => {
        let z = size;
        do c.font = `700 ${z}px ${FONT_FUN}`;
        while (c.measureText(text).width > w * 0.44 && (z -= 4) > 40);
        c.strokeText(text, w * 0.73, y);
        c.fillStyle = ink;
        c.fillText(text, w * 0.73, y);
      };
      line(word, h * 0.36, 210, '#ffe14d');
      line(name, h * 0.72, 130, '#ffffff');
    });
  }
  /** Kurt's own face. */
  smile(): void {
    this.draw((c, w, h) => {
      c.fillStyle = '#101642';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#57e3ff';
      c.lineCap = 'round';
      c.lineWidth = 40;
      for (const x of [-1, 1]) {
        c.beginPath();
        c.arc(w / 2 + x * 190, h * 0.42, 74, Math.PI * 1.12, Math.PI * 1.88);
        c.stroke();
      }
      c.beginPath();
      c.arc(w / 2, h * 0.4, 190, Math.PI * 0.2, Math.PI * 0.8);
      c.stroke();
    });
  }
  dispose(): void {
    this.tex.dispose();
  }
}

// ───────────────────────────── the place ─────────────────────────────

export interface StadiumOpts {
  /** There's no rink: lay a wooden stage where it would have been. */
  floor?: boolean;
  /** How many of the seats are taken (1 = all of them). */
  full?: number;
}

export class Stadium {
  readonly root = new THREE.Group();
  readonly screen: BigScreen;
  readonly crowd: Crowd;
  /** The commentator's desk. */
  readonly booth = new THREE.Group();
  private readonly spots: THREE.SpotLight[] = [];
  private readonly shafts: THREE.Mesh;
  /** The lamps themselves, and what they look like in the ice: long soft streaks. (For whoever has a mirror.) */
  readonly lamps: THREE.Mesh;
  readonly streaks: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly shaftM: THREE.ShaderMaterial;
  private readonly lampM: THREE.MeshBasicMaterial;
  /** Everything that stands or hangs between us and the sky. */
  private readonly high: THREE.Object3D[] = [];
  private readonly flashes: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly textures: THREE.Texture[] = [];
  private power = 1;
  private now = 1;
  /** How big a part of the lamps isn't switched off at the mast. */
  private share = 1;
  private snap = 0;
  private t = 0;
  /** How strong the floodlights are at full power. */
  static readonly FLOOD = 0.62;

  constructor(mats: Mats, o: StadiumOpts = {}) {
    this.screen = new BigScreen(mats);
    this.screen.root.position.set(0, 16.4, -(HW + FIRST + ROWS * DEEP + 2.6));
    this.root.add(this.screen.root);
    const way = curve();
    this.stand(mats, way);
    this.masts(mats);
    this.benches(mats);
    this.desk(mats);
    if (o.floor) this.stage(mats);

    // ── the audience ──
    const seats = this.seats(way);
    const full = o.full ?? 1;
    this.crowd = new Crowd(full < 1 ? seats.filter((_, i) => ((i * 0.41421) % 1) < full) : seats);
    this.root.add(this.crowd.root);

    // ── light ──
    for (const s of [-1, 1]) {
      const l = new THREE.SpotLight('#fff0d4', Stadium.FLOOD, 0, 0.66, 0.75, 0);
      l.position.set(s * 26, 27, 21);
      l.target.position.set(s * -2, 0, -3.5);
      this.spots.push(l);
      this.root.add(l, l.target);
    }
    this.lampM = new THREE.MeshBasicMaterial({ color: '#fff3d8' });
    const heads: THREE.BufferGeometry[] = [];
    const cones: THREE.BufferGeometry[] = [];
    const to = new THREE.Vector3();
    const from = new THREE.Vector3();
    const q = new THREE.Quaternion();
    for (const [x, z] of MASTS) {
      from.set(x * 0.985, MAST, z * 0.985);
      to.set(x * 0.16, 0, z > 0 ? 2 : -3);
      const m = new THREE.Matrix4().lookAt(to, from, new THREE.Vector3(0, 1, 0));
      q.setFromRotationMatrix(m);
      for (let i = 0; i < 6; i++) {
        const g = new THREE.CircleGeometry(0.62, 18).translate(((i % 3) - 1) * 1.6, i < 3 ? 0.82 : -0.82, 0.42);
        heads.push(g.applyQuaternion(q).translate(from.x, from.y, from.z));
      }
      const len = from.distanceTo(to) * 0.8;
      const c = new THREE.CylinderGeometry(1.9, 9.5, len, 30, 1, true).translate(0, -len / 2, 0).rotateX(-Math.PI / 2);
      cones.push(c.applyQuaternion(q).translate(from.x, from.y, from.z));
    }
    this.lamps = new THREE.Mesh(merge(...heads), this.lampM);
    this.lamps.userData.noShadow = true;
    this.high.push(this.lamps);
    this.root.add(this.lamps);
    const soft = canvasTex(64, 256, (c, w, h) => {
      const img = c.createImageData(w, h);
      for (let y = 0; y < h; y++)
        for (let x = 0; x < w; x++) {
          const [p, q] = [(x + 0.5) / w - 0.5, (y + 0.5) / h];
          // (brightest where the lamp is, and a long tail down)
          const v = Math.exp(-(((q - 0.3) / (q < 0.3 ? 0.11 : 0.26)) ** 2)) * Math.max(0, 1 - Math.abs(q - 0.5) * 2) ** 0.5;
          const k = (y * w + x) * 4;
          img.data.set([255, 255, 255, 255 * Math.exp(-((p / 0.16) ** 2)) * v], k);
        }
      c.putImageData(img, 0, 0);
    });
    this.textures.push(soft);
    this.streaks = new THREE.Mesh(
      merge(...MASTS.filter(([, z]) => z < 0).map(([x, z]) => new THREE.PlaneGeometry(9, 34).translate(x * 0.985, MAST - 7, z))),
      new THREE.MeshBasicMaterial({ map: soft, transparent: true, depthWrite: false, ...LIGHT, fog: false }),
    );
    this.streaks.visible = false;
    this.streaks.userData.noShadow = true;
    this.root.add(this.streaks);
    this.shaftM = shaft('#ffe6ad');
    this.shafts = new THREE.Mesh(merge(...cones), this.shaftM);
    this.shafts.frustumCulled = false;
    this.shafts.renderOrder = 6;
    this.shafts.userData.noShadow = true;
    this.root.add(this.shafts);

    // ── somebody is always taking pictures ──
    const n = Math.round(150 * Math.min(1, quality.tier.density));
    const pos = new Float32Array(n * 3);
    const id = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const s = seats[Math.floor((i * 0.618034 * seats.length) % seats.length)];
      pos.set([s.x + 0.2, s.y + 1.25, s.z + 0.35], i * 3);
      id[i] = (i * 0.754877) % 1;
    }
    const fg = new THREE.BufferGeometry();
    fg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    fg.setAttribute('id', new THREE.BufferAttribute(id, 1));
    this.flashes = new THREE.Points(
      fg,
      new THREE.ShaderMaterial({
        name: 'Flashes',
        transparent: true,
        depthWrite: false,
        ...LIGHT,
        uniforms: { uTime: { value: 0 }, uRate: { value: 0.02 }, uPx: { value: 900 } },
        vertexShader: /* glsl */ `
          attribute float id; uniform float uTime; uniform float uRate; uniform float uPx; varying float vA;
          float h(float n) { return fract(sin(n * 127.1) * 43758.5453); }
          void main() {
            float t = uTime * 2.6 + id * 17.0;
            float on = step(1.0 - uRate, h(floor(t) + id * 91.7));
            float f = fract(t);
            vA = on * smoothstep(0.0, 0.06, f) * (1.0 - smoothstep(0.1, 0.42, f));
            vec4 mv = modelViewMatrix * vec4(position, 1.0);
            gl_Position = projectionMatrix * mv;
            gl_PointSize = vA > 0.0 ? uPx * 1.9 / -mv.z : 0.0;
          }`,
        fragmentShader: /* glsl */ `
          varying float vA;
          void main() {
            vec2 p = gl_PointCoord * 2.0 - 1.0;
            float r = length(p);
            float star = max(0.0, 1.0 - abs(p.x) * 14.0) * (1.0 - abs(p.y)) + max(0.0, 1.0 - abs(p.y) * 14.0) * (1.0 - abs(p.x));
            float a = ((1.0 - smoothstep(0.0, 0.32, r)) + star * 0.7 + (1.0 - smoothstep(0.0, 1.0, r)) * 0.18) * vA;
            gl_FragColor = vec4(vec3(0.86, 0.93, 1.0) * a * 1.7, 1.0);
          }`,
      }),
    );
    this.flashes.frustumCulled = false;
    this.flashes.renderOrder = 7;
    this.flashes.userData.noShadow = true;
    this.root.add(this.flashes);
  }

  // ── carpentry ──

  private stand(mats: Mats, way: Step[]): void {
    const wood = mats.get('wood', 1.6);
    const gloss = mats.get('gloss');
    const treads: [number, number][] = [];
    const back = FIRST + ROWS * DEEP;
    const top = FOOT + (ROWS - 1) * RISE;
    for (let i = 0; i < ROWS; i++) treads.push([FIRST + i * DEEP, FOOT + i * RISE], [FIRST + (i + 1) * DEEP, FOOT + i * RISE]);
    const b = new Build();
    // steps: light on top (somebody has swept the snow to the edge), dark in front
    b.add(wood, sweep(way, treads, { flip: true }), (x, y, _z, c) => {
      const row = (y - FOOT) / RISE;
      const aisle = Math.abs(Math.abs(x) - 9.2) < 0.75 || Math.abs(x) < 0.75;
      c.set(aisle ? '#c6b18c' : '#5d6a9e').multiplyScalar(0.86 + 0.02 * row);
    });
    // the wall in front, in the colours of those who sit there
    b.add(gloss, sweep(way, [[FIRST - 0.35, FOOT + 0.18], [FIRST - 0.35, FOOT + 0.75], [FIRST - 0.05, FOOT + 0.75], [FIRST - 0.05, FOOT]], { flip: true }), '#f2e9d8');
    // (every panel is a piece of its own, so the colours meet in a sharp line)
    for (let i = 1; i < way.length; i++) {
      const two = [way[i - 1], way[i]];
      const x = (two[0].x + two[1].x) / 2;
      const tone = Math.floor((i - 1) / 2) % 2;
      b.add(gloss, sweep(two, [[FIRST - 0.35, 0], [FIRST - 0.35, FOOT + 0.18]], { flip: true }), x < 0 ? (tone ? '#e07f14' : '#a84e0c') : tone ? '#2f6bd0' : '#1e4596');
    }
    // the back
    b.add(wood, sweep(way, [[back, top - 0.3], [back, top + 1.5], [back + 0.3, top + 1.5], [back + 0.3, 0]], { flip: true }), NIGHT);
    // both ends are closed
    for (const s of [way[0], way[way.length - 1]]) {
      const shape = new THREE.Shape();
      shape.moveTo(FIRST - 0.35, 0);
      shape.lineTo(FIRST - 0.35, FOOT + 0.75);
      treads.forEach(([d, y]) => shape.lineTo(d, y));
      shape.lineTo(back, top + 1.5);
      shape.lineTo(back + 0.3, top + 1.5);
      shape.lineTo(back + 0.3, 0);
      const g = new THREE.ExtrudeGeometry(shape, { depth: 0.24, bevelEnabled: false }).translate(0, 0, -0.12);
      b.add(wood, g, NIGHT, [s.x, 0, s.z], [0, Math.atan2(-s.nz, s.nx), 0]);
    }
    for (const m of b.into(this.root)) m.name = 'stand';
    // the railing
    const g = mats.get('gold');
    const r = new Build();
    r.add(g, sweep(way, [[FIRST - 0.26, FOOT + 1.02], [FIRST - 0.2, FOOT + 1.08], [FIRST - 0.14, FOOT + 1.02], [FIRST - 0.2, FOOT + 0.96], [FIRST - 0.26, FOOT + 1.02]], { flip: true }), '#ffd98a');
    r.into(this.root);
    // lamps: garlands on the wall, a row along the back
    const lamps: Lamp[] = [];
    const hang: THREE.Vector3Tuple[] = [];
    const along: THREE.Vector3Tuple[] = [];
    way.forEach((s, i) => {
      if (i % 4 === 0 || i === way.length - 1) hang.push([s.x + s.nx * (FIRST - 0.45), FOOT + 0.62, s.z + s.nz * (FIRST - 0.45)]);
      along.push([s.x + s.nx * (back + 0.15), top + 1.62, s.z + s.nz * (back + 0.15)]);
    });
    lamps.push(...string(hang, 0.42, 0.5, 0, ['#ffd27a', '#ff6a5a', '#7fe0a0', '#6ab8ff']));
    lamps.push(...string(along, 0.85, 0, 400));
    this.root.add(bulbs(lamps, 0.12));
  }

  private seats(way: Step[]): Seat[] {
    const out: Seat[] = [];
    for (let row = 0; row < ROWS; row++) {
      const d = FIRST + (row + 0.56) * DEEP;
      let next = 0.5 + (row % 2) * 0.45;
      let s = 0;
      for (let i = 1; i < way.length; i++) {
        const [a, b] = [way[i - 1], way[i]];
        const [ax, az, bx, bz] = [a.x + a.nx * d, a.z + a.nz * d, b.x + b.nx * d, b.z + b.nz * d];
        const l = Math.hypot(bx - ax, bz - az);
        while (next < s + l) {
          const k = (next - s) / l;
          const x = ax + (bx - ax) * k;
          next += 1.02;
          if (Math.abs(Math.abs(x) - 9.2) < 0.95 || Math.abs(x) < 0.95) continue;
          const nx = a.nx + (b.nx - a.nx) * k;
          const nz = a.nz + (b.nz - a.nz) * k;
          out.push({ x, y: FOOT + row * RISE, z: az + (bz - az) * k, turn: Math.atan2(-nx, -nz), team: x < 0 ? 0 : 1 });
        }
        s += l;
      }
    }
    // a few stand down in front, with their backs to us
    for (let i = 0; i < 15; i++) {
      const x = -23 + i * 3.3 + Math.sin(i * 7.1) * 0.8;
      out.push({ x, y: 0.05, z: 16.6 + Math.sin(i * 4.3) * 1.1, turn: Math.PI, team: x < 0 ? 0 : 1 });
    }
    return out;
  }

  private masts(mats: Mats): void {
    const gloss = mats.get('gloss');
    const b = new Build();
    for (const [x, z] of MASTS) {
      b.add(gloss, turned([[0.75, 0], [0.8, 0.5], [0.5, 0.9], [0.4, 10], [0.32, MAST - 1], [0.3, MAST]], 14), (px, y, pz, c) => c.set(y < 0.9 ? NIGHT : Math.floor(y * 0.72 + Math.atan2(pz - z, px - x) * 0.32 + 20) % 2 ? '#fff1d6' : '#d63f8c'), [x, 0, z]);
      const m = new THREE.Matrix4().lookAt(new THREE.Vector3(x * 0.16, 0, z > 0 ? 2 : -3), new THREE.Vector3(x, MAST, z), new THREE.Vector3(0, 1, 0));
      const e = new THREE.Euler().setFromRotationMatrix(m);
      b.add(gloss, box(5.4, 3.9, 0.7, 0.28), '#2c3570', [x, MAST, z], [e.x, e.y, e.z]);
    }
    for (const o of b.into(this.root)) {
      o.name = 'masts';
      this.high.push(o);
      // (the shadow of a lamp on the ice would only be in the way)
      o.userData.noCast = true;
    }
    // fairy lights right across the place
    const [a, c, d, e] = MASTS.map(([x, z]): THREE.Vector3Tuple => [x, MAST - 3.5, z]);
    const tones = ['#ffd27a', '#ffd27a', '#ff7a6a', '#ffd27a', '#8fd0ff'];
    // (those at the back are hooked on to the big screen's corners: right across it nobody could read what it says)
    const at = this.screen.root.position;
    const hook = (side: number): THREE.Vector3Tuple => [side * (BigScreen.FRAME[0] + 0.35), at.y + BigScreen.FRAME[1] + 0.1, at.z + 0.6];
    const hung = bulbs([...string([a, hook(-1)], 1.5, 3.4, 0, tones), ...string([hook(1), c], 1.5, 3.4, 14, tones), ...string([d, a], 1.5, 5.5, 40, tones), ...string([c, e], 1.5, 5.5, 80, tones), ...string([d, c], 1.7, 6, 120, tones), ...string([a, e], 1.7, 6, 170, tones)], 0.22);
    this.high.push(hung);
    this.root.add(hung);
  }

  private benches(mats: Mats): void {
    const wood = mats.get('wood', 1.6);
    const gloss = mats.get('gloss');
    const b = new Build();
    for (const s of [-1, 1]) {
      const tone = s < 0 ? KIDS : ADULTS;
      const x = s * BENCH.x;
      b.add(wood, box(8.4, BENCH.y, 2.7, 0.12), (px, y, _z, c) => c.set(Math.floor((px + 40) * 1.6) % 2 ? '#8a5a3c' : '#7b4e33').multiplyScalar(y > BENCH.y - 0.1 ? 1.1 : 0.7), [x, BENCH.y / 2, BENCH.z]);
      b.add(gloss, box(7.6, 0.16, 0.72, 0.07), tone, [x, BENCH.y + 0.72, BENCH.z - 0.72]);
      b.add(gloss, box(7.6, 0.62, 0.14, 0.06), tone, [x, BENCH.y + 1.36, BENCH.z - 1.08], [-0.12, 0, 0]);
      for (const k of [-3.3, 0, 3.3]) b.add(gloss, box(0.16, 0.7, 0.6, 0.05), '#ffffff', [x + k, BENCH.y + 0.36, BENCH.z - 0.72]);
      // a post at each end with a big knob
      for (const k of [-4.05, 4.05]) {
        b.add(gloss, cyl(0.09, 0.09, 2.5, 10), '#ffffff', [x + k, BENCH.y + 1.25, BENCH.z - 1.1]);
        b.add(gloss, ball(0.24, 16, 12), tone, [x + k, BENCH.y + 2.6, BENCH.z - 1.1]);
      }
    }
    for (const o of b.into(this.root)) o.name = 'benches';
  }

  /** A desk with a microphone, and a sign so nobody can be in doubt. */
  private desk(mats: Mats): void {
    const b = new Build();
    const gloss = mats.get('gloss');
    const wood = mats.get('wood', 1.6);
    b.add(wood, box(6.4, 1.3, 2.7, 0.12), '#6f4830', [0, 0.65, -13.95]);
    b.add(gloss, box(5.2, 1.36, 0.5, 0.16), '#7a1530', [0, 1.95, -13.05]);
    b.add(gloss, box(5.6, 0.2, 1.0, 0.09), '#ffcb5e', [0, 2.7, -13.15]);
    // the microphone, on a spring
    b.add(gloss, cyl(0.05, 0.05, 0.9, 8), '#c9d2ea', [1.35, 3.2, -13.2], [0.3, 0, 0.5]);
    b.add(gloss, ball(0.27, 18, 14), '#2a2f45', [1.12, 3.68, -13.05]);
    b.add(gloss, ring(0.27, 0.035, 20, 8), '#e8eefc', [1.12, 3.68, -13.05], [0.4, 0, 0.5]);
    // a cup of something hot
    b.add(gloss, turned([[0, 0], [0.17, 0], [0.2, 0.34], [0.17, 0.34], [0.14, 0.05], [0, 0.05]], 18), '#ffffff', [-1.7, 2.8, -13.1]);
    b.into(this.booth);
    const sign = canvasTex(1024, 220, (c, w, h) => {
      c.fillStyle = '#e0233a';
      c.fillRect(0, 0, w, h);
      c.strokeStyle = '#ffffff';
      c.lineWidth = 16;
      c.strokeRect(14, 14, w - 28, h - 28);
      c.fillStyle = '#ffffff';
      c.beginPath();
      c.arc(150, h / 2, 38, 0, 7);
      c.fill();
      c.font = `700 150px ${FONT_FUN}`;
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(T.tv, w * 0.56, h * 0.55);
    });
    this.textures.push(sign);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(4.6, 0.99), new THREE.MeshBasicMaterial({ map: sign }));
    m.position.set(0, 1.94, -12.78);
    m.userData.noShadow = true;
    this.booth.add(m);
    this.booth.add(bulbs(string([[-2.5, 2.62, -12.62], [2.5, 2.62, -12.62]], 0.36), 0.08));
    this.root.add(this.booth);
  }

  private stage(mats: Mats): void {
    const b = new Build();
    const wood = mats.get('wood', 1.6);
    const floor = new THREE.ExtrudeGeometry(rinkShape(2.1), { depth: 1, bevelEnabled: true, bevelSize: 0.08, bevelThickness: 0.08, bevelSegments: 2, curveSegments: 14 });
    b.add(wood, floor, (x, y, _z, c) => c.set(Math.floor((x + 60) * 0.62) % 2 ? '#8a5a3c' : '#7b4e33').multiplyScalar(y > 1 ? 1.12 : 0.7), [0, 0.07, 0], [-Math.PI / 2, 0, 0]);
    b.into(this.root)[0].name = 'stage';
    const lamps: THREE.Vector3Tuple[] = [...path(-1, 0.6), ...path(1, 0.6).reverse()].map((s) => [s.x + s.nx * 2.2, 0.8, s.z + s.nz * 2.2]);
    this.root.add(bulbs(string(lamps, 0.9), 0.13));
  }

  // ── what one can do with it ──

  /** A side is happy (0–1). */
  cheer(team: 0 | 1 | 'all', k = 1): void {
    this.crowd.cheer(team, k);
    this.snap = Math.max(this.snap, k);
  }
  /** Everybody takes a picture at once. */
  flash(k: number): void {
    this.snap = Math.max(this.snap, k);
  }
  /** The floodlights (0–1). They take a moment. */
  set light(k: number) {
    this.power = k;
  }
  get light(): number {
    return this.now * this.share;
  }
  /** Switch them off one mast at a time: only number `from` up to (not with) `to` of MASTS go on burning. */
  burn(from = 0, to = MASTS.length): void {
    const part = (g: THREE.BufferGeometry, of: number) => {
      const n = (g.index?.count ?? g.attributes.position.count) / of;
      const [a, b] = [Math.min(from, of), Math.min(to, of)];
      g.setDrawRange(a * n, Math.max(0, b - a) * n);
    };
    part(this.lamps.geometry, MASTS.length);
    part(this.shafts.geometry, MASTS.length);
    part(this.streaks.geometry, MASTS.filter(([, z]) => z < 0).length);
    this.share = Math.max(0, to - from) / MASTS.length;
  }
  /** Away with the masts and what hangs between them: something is going to happen in the sky. */
  openSky(): void {
    for (const o of this.high) o.visible = false;
  }
  /** Point the floodlights somewhere (x, z on the ground). */
  aim(x: number, z: number, wide = 0.66): void {
    for (const l of this.spots) {
      l.target.position.set(x, 0, z);
      l.angle = wide;
    }
  }

  update(dt: number, beat: number, lookX = 0, lookZ = 0, pixels = 1080): void {
    this.t += dt;
    this.now += (this.power - this.now) * (1 - Math.exp(-dt * (this.power > this.now ? 3.5 : 7)));
    const k = this.now;
    for (const l of this.spots) l.intensity = Stadium.FLOOD * k * this.share;
    this.lampM.color.set('#ffefcc').multiplyScalar(0.12 + 1.5 * k);
    this.streaks.material.color.set('#ffdfa8').multiplyScalar(0.85 * k);
    this.shaftM.uniforms.uK.value = 0.034 * k;
    this.shafts.visible = k > 0.02;
    this.snap = Math.max(0, this.snap - dt * 0.4);
    const u = this.flashes.material.uniforms;
    u.uTime.value = this.t;
    u.uRate.value = 0.012 + this.snap * 0.3;
    u.uPx.value = pixels;
    // (lights down: one still sees them all. Lights off at the masts: hardly)
    this.crowd.lit = (0.2 + 0.14 * (1 - k)) * (0.22 + 0.78 * this.share);
    this.crowd.update(dt, beat, lookX, lookZ);
    BULBS.uParty.value = Math.max(0, Math.min(1, this.snap * 1.6 - 0.35));
  }

  dispose(): void {
    this.crowd.dispose();
    this.screen.dispose();
    for (const t of this.textures) t.dispose();
  }
}

/** The far side's shape (for things that want to stand along it). */
export const STAND = { first: FIRST, deep: DEEP, rows: ROWS, rise: RISE, foot: FOOT, corner: R, half: HL } as const;
