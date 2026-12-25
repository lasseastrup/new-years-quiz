import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { letters } from '../../engine/gfx/letters.ts';
import { clearGlass, snowMaterial } from '../../engine/gfx/materials.ts';
import { ease } from '../../engine/util.ts';
import { Rng, canvasTex } from '../../games/kit.ts';
import { Build, Mats, box } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurts spillehal from the outside: an old picture house on the edge of the
//  forest, with neon on the roof, a canopy full of lamps and snow on top. It's
//  dark until Kurt snaps his fingers; then everything comes on, one thing after
//  the other, and the doors slide open.
//
//  Its front faces +z, the middle of the doorstep is (0, 0, 0), and Kurt (who
//  is four units tall) can get in without taking his hat off.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

const PINK = '#ff3d9a';
const BLUE = '#2bd4ff';
const GOLD = '#ffc24d';
const WARM = '#ffd9a0';

/** Half the width of the house, its height, and half the width and the height of the doorway. */
const HX = 17;
const H = 11.5;
const DOOR = { x: 3.3, y: 6.6 };

/** Something that can be switched on. */
interface Lamp {
  m: THREE.MeshBasicMaterial;
  off: THREE.Color;
  on: THREE.Color;
  /** Seconds after the switch. */
  at: number;
}

/** What one sees at the end of the corridor – and nothing else, once one is in it. */
export const LIGHT = '#ffe3f1';
/** When everything is on, and the doors begin to open. */
export const ALL_ON = 2.7;

export class Facade {
  readonly root = new THREE.Group();
  /** Seconds since somebody turned the lights on (< 0: nobody has). */
  private clock = -1;
  private readonly lamps: Lamp[] = [];
  private readonly lights: { l: THREE.PointLight; power: number; at: number }[] = [];
  private readonly doors: THREE.Group[] = [];
  private bulbs!: THREE.InstancedMesh;
  private bulbCount = 0;
  private open = 0;
  private opening = false;
  private t = 0;
  /** The light at the end of the corridor. */
  private glow!: THREE.MeshBasicMaterial;

  constructor() {
    const mats = new Mats(1.1);
    const plain = new Mats(0);
    this.house(mats);
    this.sign(plain);
    this.canopy(mats, plain);
    this.doorway(plain);
    this.windows(mats);
    this.grounds(mats);
    for (const [x, y, z, c, power, at] of [[0, 5.4, 6.5, WARM, 34, 1.9], [-11, 6, 6, PINK, 90, 1.6], [11, 6, 6, BLUE, 90, 1.7]] as const) {
      const l = new THREE.PointLight(c, 0, 46, 1.6);
      l.position.set(x, y, z);
      this.lights.push({ l, power, at });
      this.root.add(l);
    }
  }

  private lamp(color: THREE.ColorRepresentation, at: number, power = 2.2, map: THREE.Texture | null = null, off = 0.05): THREE.MeshBasicMaterial {
    const c = new THREE.Color(color);
    const m = new THREE.MeshBasicMaterial({ map, color: c.clone().multiplyScalar(off) });
    this.lamps.push({ m, off: c.clone().multiplyScalar(off), on: c.multiplyScalar(power), at });
    return m;
  }

  // ───────────────────────────── the house ─────────────────────────────

  private house(mats: Mats): void {
    const b = new Build();
    const wall = mats.get('plaster', 2);
    const stone = mats.get('stone', 2);
    const wide = HX - DOOR.x;
    const D = 11;
    for (const s of [-1, 1]) {
      b.add(wall, box(wide, H, D, 0.15), '#3b2a6b', [s * (DOOR.x + wide / 2), H / 2, -D / 2]);
      // ribs, all the way up
      for (let i = 0; i < 5; i++) b.add(wall, box(0.42, H + 0.5, 0.5, 0.14), '#5a3f9a', [s * (DOOR.x + 0.4 + i * 3.18), H / 2 + 0.2, 0.1]);
      b.add(stone, box(wide + 0.2, 1.1, 0.7, 0.12), '#231a44', [s * (DOOR.x + wide / 2), 0.5, 0.15]);
      b.add(wall, box(wide + 0.5, 0.5, 0.8, 0.14), '#7a58c8', [s * (DOOR.x + wide / 2), H - 0.3, 0.12]);
      // the round corners
      b.add(wall, new THREE.CylinderGeometry(2.1, 2.1, H + 2.2, 40), '#4a3486', [s * HX, (H + 2.2) / 2, -1.6]);
      b.add(stone, new THREE.CylinderGeometry(2.25, 2.35, 1.1, 40), '#231a44', [s * HX, 0.5, -1.6]);
      b.add(wall, new THREE.CylinderGeometry(2.3, 2.3, 0.5, 40), '#7a58c8', [s * HX, H + 2.1, -1.6]);
      b.add(wall, new THREE.SphereGeometry(1.95, 32, 16, 0, 7, 0, Math.PI / 2), '#cfdaf6', [s * HX, H + 2.3, -1.6], [0, 0, 0], [1, 0.55, 1]);
    }
    b.add(wall, box(DOOR.x * 2 + 0.3, H - DOOR.y, D, 0.12), '#3b2a6b', [0, (H + DOOR.y) / 2, -D / 2]);
    // steps towards the sky, like the old picture houses have
    b.add(wall, box(27, 1.5, 4.4, 0.2), '#4a3486', [0, H + 0.6, -2.9]);
    b.add(wall, box(25.4, 5, 0.7, 0.3), '#2a1e52', [0, H + 3.4, -2.6]);
    b.add(wall, box(13.4, 3.6, 0.6, 0.3), '#2a1e52', [0, H + 7, -2.7]);
    b.into(this.root);
    for (const s of [-1, 1]) {
      [2.6, 5.4, 8.2, 11].forEach((y, i) => {
        const ring = new THREE.Mesh(new THREE.TorusGeometry(2.2, 0.1, 10, 56), this.lamp(i % 2 ? BLUE : PINK, 1.6 + i * 0.09));
        ring.rotation.x = Math.PI / 2;
        ring.position.set(s * HX, y, -1.6);
        this.root.add(ring);
      });
    }
  }

  // ───────────────────────────── the sign ─────────────────────────────

  private sign(mats: Mats): void {
    const word = (text: string, height: number, y: number, z: number, colors: string[], from: number, tilt: number) => {
      const g = new THREE.Group();
      g.position.set(0, y, z);
      g.rotation.z = tilt;
      const o = { height, depth: 0.2, gap: 0.09 };
      const b = new Build();
      const body = letters(text, o);
      const front = letters(text, { ...o, depth: 0.03, bevel: 0 });
      body.forEach((l, i) => {
        b.add(mats.get('gloss'), l.geo, '#1b1236', [l.x, 0, 0]);
        const tube = new THREE.Mesh(front[i].geo, this.lamp(colors[i % colors.length], from + i * 0.1, 1.9, null, 0.13));
        // (right in front of the letter: with its rounded edges that is 0.145 of the height deep)
        tube.position.set(front[i].x, 0, height * 0.15);
        g.add(tube);
      });
      b.into(g);
      this.root.add(g);
    };
    word('KURTS', 2.1, H + 6.1, -2.05, ['#ffe08a'], 0, 0.035);
    word('SPILLEHAL', 2.9, H + 1.9, -1.9, [PINK, '#ff7a3d', GOLD, '#6fe07a', BLUE, '#a07bff', PINK, '#ff7a3d', GOLD], 0.55, 0);

    // a frame of light bulbs around it: the light wanders slowly round
    const spots: THREE.Vector3[] = [];
    const frame = (hx: number, y0: number, y1: number, z: number, every: number) => {
      const path = new THREE.Path();
      const r = 0.5;
      path.moveTo(-hx + r, y0);
      path.lineTo(hx - r, y0);
      path.quadraticCurveTo(hx, y0, hx, y0 + r);
      path.lineTo(hx, y1 - r);
      path.quadraticCurveTo(hx, y1, hx - r, y1);
      path.lineTo(-hx + r, y1);
      path.quadraticCurveTo(-hx, y1, -hx, y1 - r);
      path.lineTo(-hx, y0 + r);
      path.quadraticCurveTo(-hx, y0, -hx + r, y0);
      const n = Math.round(path.getLength() / every);
      for (const p of path.getSpacedPoints(n).slice(0, n)) spots.push(V(p.x, p.y, z));
    };
    frame(12.4, H + 1.2, H + 5.6, -2.2, 0.62);
    frame(6.4, H + 5.7, H + 8.55, -2.35, 0.62);
    this.bulbCount = spots.length;
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), spots.length);
    const m = new THREE.Matrix4();
    const dark = new THREE.Color('#2a2016');
    spots.forEach((p, i) => {
      this.bulbs.setMatrixAt(i, m.makeTranslation(p.x, p.y, p.z));
      this.bulbs.setColorAt(i, dark);
    });
    this.bulbs.computeBoundingSphere();
    this.root.add(this.bulbs);
  }

  // ───────────────────────────── the canopy over the doors ─────────────────────────────

  private canopy(mats: Mats, plain: Mats): void {
    const b = new Build();
    const [w, d, y] = [15.4, 5.4, 8.15];
    b.add(mats.get('gloss'), box(w, 1.7, d, 0.3), '#5b1746', [0, y, d / 2]);
    b.add(plain.get('gold'), box(w + 0.2, 0.16, d + 0.2, 0.07), '#ffc65a', [0, y - 0.86, d / 2]);
    b.add(plain.get('gold'), box(w + 0.2, 0.16, d + 0.2, 0.07), '#ffc65a', [0, y + 0.86, d / 2]);
    for (const s of [-1, 1]) {
      b.add(plain.get('gold'), new THREE.CylinderGeometry(0.2, 0.2, y - 0.8, 20), '#ffc65a', [s * 7, (y - 0.8) / 2, d - 0.7]);
      b.add(plain.get('gold'), new THREE.CylinderGeometry(0.42, 0.5, 0.5, 20), '#ffc65a', [s * 7, 0.25, d - 0.7]);
    }
    b.into(this.root);
    // a good winter's worth of snow on top
    const snow = snowMaterial({ color: '#b9c6ea' });
    const heap = new THREE.Mesh(drift(w + 0.1, d + 0.1, 0.75, 5), snow);
    heap.position.set(0, y + 0.86, d / 2);
    this.root.add(heap);
    const roof = new THREE.Mesh(drift(27, 4.4, 0.6, 9), snow);
    roof.position.set(0, H + 1.3, -2.9);
    this.root.add(roof);
    const far = new THREE.Mesh(drift(HX * 2 - 3, 9, 0.7, 13), snow);
    far.position.set(0, H - 0.05, -7);
    this.root.add(far);
    // icicles along the edge
    const rng = new Rng(12);
    const ice = new THREE.InstancedMesh(new THREE.ConeGeometry(0.09, 1, 7).translate(0, -0.5, 0), new THREE.MeshStandardMaterial({ color: '#cfe6ff', roughness: 0.08, metalness: 0.1, envMapIntensity: 1.6 }), 46);
    const m = new THREE.Matrix4();
    for (let i = 0; i < ice.count; i++) {
      const long = 0.25 + rng.next() ** 2.2 * 1.15;
      m.makeScale(0.7 + long * 0.5, long, 0.7 + long * 0.5).setPosition(-w / 2 + 0.2 + (i / (ice.count - 1)) * (w - 0.4) + rng.range(-0.1, 0.1), y - 0.9, d + 0.05);
      ice.setMatrixAt(i, m);
    }
    this.root.add(ice);

    // what's on tonight, in loose letters
    const text = (g: CanvasRenderingContext2D, W: number, Hh: number, words: [string, string][]) => {
      const light = g.createLinearGradient(0, 0, 0, Hh);
      light.addColorStop(0, '#fff6e2');
      light.addColorStop(0.5, '#ffffff');
      light.addColorStop(1, '#ffeccb');
      g.fillStyle = light;
      g.fillRect(0, 0, W, Hh);
      g.fillStyle = 'rgba(90,60,40,.28)';
      for (const k of [0.1, 0.9]) g.fillRect(0, Hh * k - 2, W, 4);
      g.font = `700 ${Hh * 0.66}px ${FONT_FUN}`;
      g.textBaseline = 'middle';
      const gap = Hh * 0.3;
      const full = words.reduce((s, [t]) => s + g.measureText(t).width + gap, -gap);
      let x = (W - full) / 2;
      for (const [t, c] of words) {
        g.fillStyle = c;
        g.fillText(t, x, Hh * 0.54);
        x += g.measureText(t).width + gap;
      }
    };
    const front = canvasTex(2048, 200, (g, W, Hh) => text(g, W, Hh, [['I AFTEN:', '#2b2140'], [`NYTÅRSQUIZ ${CONFIG.year}`, '#d4144f']]));
    const board = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.6, 1.36), this.lamp('#ffffff', 1.9, 0.7, front, 0.16));
    board.position.set(0, y, d + 0.02);
    this.root.add(board);
    const side = canvasTex(700, 200, (g, W, Hh) => text(g, W, Hh, [['★', '#d4144f'], ['★', '#2b2140'], ['★', '#d4144f']]));
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(d - 0.6, 1.36), this.lamp('#ffffff', 1.95, 0.7, side, 0.16));
      p.position.set(s * (w / 2 + 0.02), y, d / 2);
      p.rotation.y = (s * Math.PI) / 2;
      this.root.add(p);
    }
    // … and the lamps on its underside
    const under = this.lamp(WARM, 2, 2.4, null, 0.08);
    const spots = new THREE.InstancedMesh(new THREE.CircleGeometry(0.26, 24).rotateX(Math.PI / 2), under, 27);
    for (let i = 0; i < 27; i++) spots.setMatrixAt(i, m.makeTranslation(((i % 9) - 4) * 1.6, y - 0.95, 0.95 + Math.floor(i / 9) * 1.7));
    this.root.add(spots);
  }

  // ───────────────────────────── the way in ─────────────────────────────

  private doorway(mats: Mats): void {
    const { x, y } = DOOR;
    const b = new Build();
    const gold = mats.get('gold');
    for (const s of [-1, 1]) b.add(gold, box(0.24, y + 0.2, 0.5, 0.08), '#ffc65a', [s * x, y / 2, 0.1]);
    b.add(gold, box(x * 2 + 0.24, 0.24, 0.5, 0.08), '#ffc65a', [0, y + 0.05, 0.1]);
    b.into(this.root);
    // the corridor behind: a carpet, stripes of neon, and so much light at the end that one can't see any further
    const far = -10;
    const sides = canvasTex(1024, 512, (g, W, Hh) => {
      const l = g.createLinearGradient(0, 0, W, 0);
      l.addColorStop(0, '#ffc7e2');
      l.addColorStop(0.35, '#b02a86');
      l.addColorStop(1, '#3a1560');
      g.fillStyle = l;
      g.fillRect(0, 0, W, Hh);
      [[0.18, '#ffe08a'], [0.3, '#ff5fae'], [0.42, '#49dcff']].forEach(([k, c]) => {
        g.shadowColor = g.fillStyle = c as string;
        g.shadowBlur = 26;
        g.fillRect(0, Hh * (k as number), W, 9);
        g.fillRect(0, Hh * (k as number), W, 9);
      });
    });
    const wall = this.lamp('#ffffff', 2.1, 0.8, sides, 0.02);
    for (const s of [-1, 1]) {
      const p = new THREE.Mesh(new THREE.PlaneGeometry(-far, y), wall);
      p.position.set(s * (x - 0.04), y / 2, far / 2);
      p.rotation.y = (-s * Math.PI) / 2;
      // (the bright end is the far one on both sides)
      if (s < 0) p.scale.x = -1;
      wall.side = THREE.DoubleSide;
      this.root.add(p);
    }
    const ceiling = new THREE.Mesh(new THREE.PlaneGeometry(x * 2, -far), this.lamp('#7a2f9a', 2.1, 0.5, null, 0.02));
    ceiling.rotation.x = Math.PI / 2;
    ceiling.position.set(0, y - 0.02, far / 2);
    const floor = new THREE.Mesh(new THREE.PlaneGeometry(x * 2, -far), this.lamp('#8a1f5c', 2.1, 0.5, null, 0.02));
    floor.rotation.x = -Math.PI / 2;
    floor.position.set(0, 0.03, far / 2);
    this.glow = this.lamp(LIGHT, 2.2, 0.55, null, 0.01);
    const end = new THREE.Mesh(new THREE.PlaneGeometry(x * 2, y), this.glow);
    end.position.set(0, y / 2, far);
    this.root.add(ceiling, floor, end);

    const glass = clearGlass('#ffd6ec', 0.4);
    for (const s of [-1, 1]) {
      const leaf = new THREE.Group();
      const f = new Build();
      const [w, h] = [x - 0.12, y - 0.1];
      f.add(gold, box(w, 0.2, 0.14, 0.05), '#ffc65a', [0, 0.1, 0]);
      f.add(gold, box(w, 0.16, 0.14, 0.05), '#ffc65a', [0, h - 0.08, 0]);
      f.add(gold, box(w, 0.12, 0.12, 0.05), '#ffc65a', [0, 2.6, 0]);
      for (const q of [-1, 1]) f.add(gold, box(0.14, h, 0.14, 0.05), '#ffc65a', [(q * (w - 0.14)) / 2, h / 2, 0]);
      f.add(gold, new THREE.CapsuleGeometry(0.07, 1.5, 6, 12), '#ffe2a0', [-s * (w / 2 - 0.36), 2.7, 0.22]);
      f.into(leaf);
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w - 0.2, h - 0.3), glass);
      pane.position.set(0, h / 2, 0);
      leaf.add(pane);
      leaf.userData.side = s;
      leaf.position.set((s * x) / 2, 0, -0.12);
      this.doors.push(leaf);
      this.root.add(leaf);
    }
  }

  // ───────────────────────────── windows and posters ─────────────────────────────

  private windows(mats: Mats): void {
    const b = new Build();
    const gold = mats.get('gold');
    for (const s of [-1, 1]) {
      const x = s * 11.1;
      const [w, h, y] = [7.4, 4.7, 4.2];
      const inside = canvasTex(1024, 650, (g, W, Hh) => arcade(g, W, Hh, s < 0 ? 5 : 8));
      const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), this.lamp('#ffffff', 2.1 + (s > 0 ? 0.14 : 0), 1.1, inside, 0.03));
      pane.position.set(x, y, 0.32);
      this.root.add(pane);
      const shine = new THREE.Mesh(new THREE.PlaneGeometry(w, h), clearGlass('#cfe4ff', 0.25));
      shine.position.set(x, y, 0.36);
      this.root.add(shine);
      for (const q of [-1, 1]) {
        b.add(gold, box(0.2, h + 0.4, 0.35, 0.08), '#ffc65a', [x + (q * (w + 0.2)) / 2, y, 0.34]);
        b.add(gold, box(w + 0.4, 0.2, 0.35, 0.08), '#ffc65a', [x, y + (q * (h + 0.2)) / 2, 0.34]);
      }
      b.add(gold, box(0.1, h, 0.2, 0.04), '#ffc65a', [x, y, 0.4]);
      const sill = new THREE.Mesh(drift(w + 0.5, 0.7, 0.32, 40 + s), snowMaterial({ color: '#b9c6ea' }));
      sill.position.set(x, y - h / 2 - 0.02, 0.62);
      this.root.add(sill);

      // a poster beside the door
      const [px, py] = [s * 5.35, 3.9];
      const art = canvasTex(420, 620, (g, W, Hh) => poster(g, W, Hh, s < 0));
      const p = new THREE.Mesh(new THREE.PlaneGeometry(2.15, 3.2), this.lamp('#ffffff', 2.25, 1.05, art, 0.12));
      p.position.set(px, py, 0.34);
      this.root.add(p);
      b.add(gold, box(2.45, 3.5, 0.2, 0.08), '#ffc65a', [px, py, 0.2]);
    }
    b.into(this.root);
  }

  // ───────────────────────────── in front of it ─────────────────────────────

  private grounds(mats: Mats): void {
    const b = new Build();
    const metal = mats.get('metal');
    const wood = mats.get('wood');
    // a runner, trodden into the snow
    const cloth = canvasTex(256, 1024, (g, W, Hh) => {
      g.clearRect(0, 0, W, Hh);
      g.fillStyle = '#8c1238';
      g.fillRect(8, 0, W - 16, Hh);
      g.fillStyle = '#e0a83c';
      for (const x of [20, W - 30]) g.fillRect(x, 0, 10, Hh);
      const rng = new Rng(4);
      // (the snow is on its way in from both sides, and it wins in the end)
      g.globalCompositeOperation = 'destination-out';
      for (let i = 0; i < 420; i++) {
        const y = rng.next();
        const side = rng.next() < 0.5 ? 0 : 1;
        const r = 8 + rng.next() * 26 * (0.3 + (1 - y));
        const x = side * W + (side ? -1 : 1) * rng.next() ** 2.5 * W * 0.5 * (0.25 + (1 - y) * 0.9);
        const s = g.createRadialGradient(x, y * Hh, 0, x, y * Hh, r);
        s.addColorStop(0, 'rgba(0,0,0,1)');
        s.addColorStop(1, 'rgba(0,0,0,0)');
        g.fillStyle = s;
        g.fillRect(x - r, y * Hh - r, r * 2, r * 2);
      }
    });
    const runner = new THREE.Mesh(new THREE.PlaneGeometry(4.4, 17), new THREE.MeshStandardMaterial({ map: cloth, transparent: true, roughness: 0.95, polygonOffset: true, polygonOffsetFactor: -2 }));
    runner.rotation.x = -Math.PI / 2;
    runner.position.set(0, 0.05, 8.6);
    runner.renderOrder = 1;
    this.root.add(runner);

    // lamps along the way, and the snow that has been shovelled off it
    const globe = new THREE.SphereGeometry(0.42, 24, 16);
    for (const [i, z] of [6.5, 13.5, 20.5].entries()) {
      for (const s of [-1, 1]) {
        const x = s * (4.5 + i * 0.25);
        b.add(metal, new THREE.CylinderGeometry(0.09, 0.13, 3.3, 12), '#2c2a44', [x, 1.65, z]);
        b.add(metal, new THREE.CylinderGeometry(0.34, 0.4, 0.3, 16), '#2c2a44', [x, 0.12, z]);
        b.add(metal, new THREE.CylinderGeometry(0.3, 0.2, 0.18, 16), '#2c2a44', [x, 3.3, z]);
        const l = new THREE.Mesh(globe, this.lamp('#ffd08a', 2.35 + (2 - i) * 0.12, 2.6, null, 0.16));
        l.position.set(x, 3.72, z);
        this.root.add(l);
        const cap = new THREE.Mesh(new THREE.SphereGeometry(0.44, 20, 8, 0, 7, 0, 1.05), snowMaterial({ color: '#c4d0f0' }));
        cap.position.set(x, 3.76, z);
        this.root.add(cap);
      }
    }
    // somebody has come on a sledge
    b.at([8.6, 0.12, 4.2], [0, -0.5, 0]);
    for (const s of [-1, 1]) {
      const run = new THREE.CatmullRomCurve3([V(-1.3, 0.05, s * 0.42), V(0.7, 0.05, s * 0.42), V(1.25, 0.2, s * 0.42), V(1.45, 0.6, s * 0.42)]);
      b.add(metal, new THREE.TubeGeometry(run, 24, 0.045, 8), '#c03a3a', [0, 0, 0]);
      for (const x of [-0.8, 0.5]) b.add(wood, box(0.08, 0.4, 0.08, 0.03), '#a9743f', [x, 0.25, s * 0.42]);
    }
    for (let i = 0; i < 5; i++) b.add(wood, box(2.3, 0.07, 0.18, 0.03), '#c78a4c', [-0.1, 0.48, (i - 2) * 0.22]);
    // … and there's the shovel
    b.at([-8.2, 0, 1], [0.24, 0.3, 0.1]);
    b.add(wood, new THREE.CylinderGeometry(0.05, 0.05, 2.6, 10), '#b98248', [0, 1.75, 0]);
    b.add(metal, box(0.85, 0.95, 0.06, 0.03), '#3f6fd0', [0, 0.45, 0]);
    b.at();
    b.into(this.root);
    const rng = new Rng(8);
    const bank: THREE.BufferGeometry[] = [];
    for (let i = 0; i < 46; i++) {
      const s = i % 2 ? 1 : -1;
      const z = 1.5 + rng.next() * 23;
      const r = rng.range(0.5, 1.15);
      bank.push(new THREE.SphereGeometry(r, 14, 10).scale(1.25, 0.5, 1).translate(s * rng.range(3.1, 4.2), -0.08, z));
    }
    for (let i = 0; i < 18; i++) {
      const s = i % 2 ? 1 : -1;
      bank.push(new THREE.SphereGeometry(rng.range(0.7, 1.5), 14, 10).scale(1.5, 0.55, 1).translate(s * rng.range(8, 17), -0.1, rng.range(0.4, 1.4)));
    }
    const snow = snowMaterial({ color: '#97a5cf' });
    for (const g of bank) this.root.add(new THREE.Mesh(g, snow));
  }

  // ───────────────────────────── time ─────────────────────────────

  /** Click! It takes ALL_ON seconds, until everything is on. */
  lightUp(): void {
    this.clock = Math.max(this.clock, 0);
  }
  openDoors(): void {
    this.opening = true;
  }
  /** The nearer one gets to the light at the end of the corridor, the more it blinds (0–1). */
  glare = 0;

  update(dt: number): void {
    this.t += dt;
    if (this.clock >= 0) this.clock += dt;
    const on = (at: number) => ease.outCubic(THREE.MathUtils.clamp((this.clock - at) / 0.35, 0, 1));
    for (const l of this.lamps) l.m.color.lerpColors(l.off, l.on, this.clock < 0 ? 0 : on(l.at));
    if (this.glare > 0) this.glow.color.multiplyScalar(1 + this.glare * 4);
    for (const l of this.lights) l.l.intensity = this.clock < 0 ? 0 : l.power * on(l.at);
    if (this.clock > 1.2) {
      // the light wanders round and round, and never hurries
      const c = new THREE.Color();
      for (let i = 0; i < this.bulbCount; i++) {
        const k = THREE.MathUtils.clamp((this.clock - 1.2) * 1.6 - (i / this.bulbCount) * 0.8, 0, 1);
        const w = 0.62 + 0.38 * Math.sin(i * 0.52 - this.t * 1.9);
        this.bulbs.setColorAt(i, c.set(WARM).multiplyScalar(0.12 + 2.3 * w * k));
      }
      this.bulbs.instanceColor!.needsUpdate = true;
    }
    if (this.opening) this.open = Math.min(1, this.open + dt / 1.1);
    for (const d of this.doors) d.position.x = (d.userData.side as number) * (DOOR.x / 2 + ease.inOutCubic(this.open) * (DOOR.x - 0.1));
  }
}

/** A soft blanket of snow with uneven edges, lying on its underside. */
function drift(w: number, d: number, h: number, seed: number): THREE.BufferGeometry {
  const rng = new Rng(seed);
  const [a, b, c] = [rng.range(0, 9), rng.range(0, 9), rng.range(0, 9)];
  const g = new THREE.BoxGeometry(w, 1, d, Math.max(8, Math.round(w * 2.2)), 3, Math.max(4, Math.round(d * 2.2)));
  const p = g.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, z] = [p.getX(i), p.getZ(i)];
    const u = p.getY(i) + 0.5;
    // (rounded towards the edges, and it hangs over a little)
    const ex = Math.min(1, (w / 2 - Math.abs(x)) / (h * 1.1));
    const ez = Math.min(1, (d / 2 - Math.abs(z)) / (h * 1.1));
    const edge = Math.sqrt(Math.max(0, 1 - (1 - ex) ** 2)) * Math.sqrt(Math.max(0, 1 - (1 - ez) ** 2));
    const lump = 0.78 + 0.16 * Math.sin(x * 0.9 + a) + 0.1 * Math.sin(x * 2.3 + z * 1.4 + b) + 0.07 * Math.sin(z * 2.9 + c);
    p.setXYZ(i, x * (1 + 0.012 * (1 - u)), u * h * lump * (0.3 + 0.7 * edge) - (1 - u) * 0.04, z * (1 + 0.02 * (1 - u)));
  }
  g.computeVertexNormals();
  return g;
}

/** What one sees through the windows: rows of machines, and nobody at them yet. */
function arcade(g: CanvasRenderingContext2D, W: number, H0: number, seed: number): void {
  const rng = new Rng(seed);
  const back = g.createLinearGradient(0, 0, 0, H0);
  back.addColorStop(0, '#2a1160');
  back.addColorStop(0.6, '#8a2a86');
  back.addColorStop(1, '#1a0b36');
  g.fillStyle = back;
  g.fillRect(0, 0, W, H0);
  for (const [y, c] of [[70, '#ff5fae'], [100, '#49dcff']] as const) {
    g.shadowColor = g.fillStyle = c;
    g.shadowBlur = 30;
    g.fillRect(0, y, W, 8);
  }
  g.shadowBlur = 0;
  const cols = ['#ff4b6e', '#2f8bff', '#ffc21f', '#22c77a', '#a05cff', '#ff7a1f'];
  const cabinet = (x: number, s: number, dark: number) => {
    const c = rng.pick(cols);
    const [w, h] = [150 * s, 360 * s];
    const y = H0 - 30 - h;
    g.fillStyle = '#120a26';
    g.beginPath();
    g.roundRect(x - w / 2, y, w, h + 60, 14 * s);
    g.fill();
    g.globalAlpha = 1 - dark;
    g.fillStyle = c;
    g.fillRect(x - w / 2, y + 10 * s, w, 46 * s);
    g.fillStyle = '#fff';
    g.globalAlpha = (1 - dark) * 0.75;
    g.fillRect(x - w * 0.32, y + 24 * s, w * 0.64, 16 * s);
    g.globalAlpha = 1 - dark;
    const scr = g.createLinearGradient(0, y + 80 * s, 0, y + 190 * s);
    scr.addColorStop(0, rng.pick(cols));
    scr.addColorStop(1, '#fff3c9');
    g.fillStyle = scr;
    g.fillRect(x - w * 0.38, y + 78 * s, w * 0.76, 112 * s);
    g.fillStyle = '#12061f';
    for (let i = 0; i < 7; i++) g.fillRect(x - w * 0.34 + rng.next() * w * 0.6, y + 84 * s + rng.next() * 90 * s, rng.range(8, 30) * s, 9 * s);
    g.fillStyle = c;
    g.beginPath();
    g.moveTo(x - w / 2, y + 206 * s);
    g.lineTo(x + w / 2, y + 206 * s);
    g.lineTo(x + w * 0.56, y + 240 * s);
    g.lineTo(x - w * 0.56, y + 240 * s);
    g.fill();
    g.globalAlpha = 1;
  };
  for (let i = 0; i < 8; i++) cabinet(60 + i * 130, 0.8, 0.45);
  for (let i = 0; i < 5; i++) cabinet(110 + i * 205, 1.15, 0);
  // balloons under the ceiling
  for (let i = 0; i < 9; i++) {
    const [x, y, r] = [rng.next() * W, 40 + rng.next() * 110, 22 + rng.next() * 16];
    g.fillStyle = rng.pick(cols);
    g.beginPath();
    g.ellipse(x, y, r * 0.86, r, 0, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.5)';
    g.beginPath();
    g.ellipse(x - r * 0.3, y - r * 0.38, r * 0.16, r * 0.24, 0.5, 0, 7);
    g.fill();
    g.strokeStyle = 'rgba(255,255,255,.4)';
    g.lineWidth = 2;
    g.beginPath();
    g.moveTo(x, y + r);
    g.quadraticCurveTo(x + 10, y + r + 40, x - 4, y + r + 80);
    g.stroke();
  }
}

function poster(g: CanvasRenderingContext2D, W: number, H0: number, first: boolean): void {
  const c = g.createLinearGradient(0, 0, 0, H0);
  c.addColorStop(0, first ? '#241056' : '#0c2a5a');
  c.addColorStop(1, first ? '#d4246e' : '#1fa2b8');
  g.fillStyle = c;
  g.fillRect(0, 0, W, H0);
  g.save();
  g.translate(W / 2, H0 * 0.44);
  if (first) {
    // a rocket on its way
    g.rotate(0.35);
    g.fillStyle = '#ffd23f';
    for (let i = 0; i < 12; i++) {
      g.rotate(Math.PI / 6);
      g.fillRect(-3, 150, 6, 34 + (i % 2) * 26);
    }
    g.fillStyle = '#ff9a3d';
    g.beginPath();
    g.moveTo(-26, 96);
    g.quadraticCurveTo(0, 190, 26, 96);
    g.fill();
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.roundRect(-34, -80, 68, 180, 16);
    g.fill();
    g.fillStyle = '#ff3b6b';
    g.beginPath();
    g.moveTo(-44, -76);
    g.lineTo(0, -160);
    g.lineTo(44, -76);
    g.fill();
    for (const y of [-40, 10, 60]) g.fillRect(-34, y, 68, 20);
  } else {
    // a joystick
    g.fillStyle = '#0b1230';
    g.beginPath();
    g.roundRect(-120, 60, 240, 90, 24);
    g.fill();
    g.strokeStyle = '#dfe7ff';
    g.lineWidth = 22;
    g.beginPath();
    g.moveTo(-34, 70);
    g.lineTo(-64, -70);
    g.stroke();
    g.fillStyle = '#ff3b5c';
    g.beginPath();
    g.arc(-68, -92, 52, 0, 7);
    g.fill();
    g.fillStyle = 'rgba(255,255,255,.7)';
    g.beginPath();
    g.arc(-86, -112, 13, 0, 7);
    g.fill();
    for (const [x, q] of [[36, '#ffd23f'], [88, '#4ce0a0']] as const) {
      g.fillStyle = q;
      g.beginPath();
      g.ellipse(x, 74, 22, 13, 0, 0, 7);
      g.fill();
    }
  }
  g.restore();
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.font = `700 62px ${FONT_FUN}`;
  g.fillText(first ? 'NYTÅR!' : 'SPIL!', W / 2, 78);
  g.font = `600 34px ${FONT_FUN}`;
  g.fillText(first ? 'kun i aften' : 'fem maskiner', W / 2, H0 - 70);
  g.fillText(first ? 'børn og voksne' : '0 kr. pr. spil', W / 2, H0 - 28);
}
