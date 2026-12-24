import * as THREE from 'three';
import { ball, cone, cyl, plate, ring, star, taper, turned, type V3 } from '../../figures/shapes.ts';
import { box, fade, stripes, type Hero } from './kit.ts';
import { flag, gift, kransekage } from './stue-land-bits.ts';
import { block, fit, font, lot, type Glows, type Room, type Spot } from './stue-land-kit.ts';
import { TRACK } from './stue-land-plan.ts';
import type { Shine } from './stue-land-floor.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What moves in the living room all by itself: the train on its long way
//  round (under the sofa, behind the camps, under the table), the television
//  with the countdown, a fly that can't leave the lamp alone, and a mouse who
//  has been to the kitchen.
// ─────────────────────────────────────────────────────────────────────────────

const HALF = Math.PI / 2;
const TAU = Math.PI * 2;
type Tick = (dt: number, t: number) => void;

// ───────────────────────────── the railway ─────────────────────────────

const { hx: TX, hz: TZ, r: TR } = TRACK;
const ALONG_X = 2 * (TX - TR);
const ALONG_Z = 2 * (TZ - TR);
const BEND = HALF * TR;
/** Once round. */
export const TRACK_LENGTH = 2 * (ALONG_X + ALONG_Z) + 4 * BEND;

/** A point on the track, `s` units from its start (the west end of the north side), and which way it goes there. */
export function trackAt(s: number, out: { x: number; z: number; rot: number }): void {
  let d = ((s % TRACK_LENGTH) + TRACK_LENGTH) % TRACK_LENGTH;
  for (let k = 0; ; k = (k + 1) % 4) {
    // four times the same: a straight piece, then a bend to the right
    const a = -k * HALF;
    const [ax, az] = [k % 2 ? TX : TZ, k % 2 ? TZ : TX];
    const len = k % 2 ? ALONG_Z : ALONG_X;
    let lx: number;
    let lz: number;
    let turn = 0;
    if (d < len) [lx, lz] = [-(az - TR) + d, -ax];
    else {
      d -= len;
      if (d >= BEND) {
        d -= BEND;
        continue;
      }
      turn = d / TR;
      [lx, lz] = [az - TR + Math.sin(turn) * TR, -(ax - TR) - Math.cos(turn) * TR];
    }
    const [c, n] = [Math.cos(a), Math.sin(a)];
    out.x = lx * c + lz * n;
    out.z = -lx * n + lz * c;
    // (rot like a hero's: 0 = towards +z)
    out.rot = HALF + a - turn;
    return;
  }
}

function rails(room: Room): void {
  const { m } = room;
  const s = room.zone('rails', true);
  const p = { x: 0, z: 0, rot: 0 };
  const n = Math.round(TRACK_LENGTH / 2.05);
  for (let i = 0; i < n; i++) {
    trackAt((i / n) * TRACK_LENGTH, p);
    s.add(m.wood, block(3.3 + lot(i) * 0.24, 0.12, 0.74, 0.04), ['#8a6238', '#7a5430', '#966c40'][i % 3], [p.x, 0.07, p.z], [0, p.rot + (lot(i + 400) - 0.5) * 0.06, 0]);
  }
  // two rails with a real profile, drawn along the way
  const PROFILE = [[-0.1, 0.12], [-0.1, 0.26], [0.1, 0.26], [0.1, 0.12]];
  const N = 360;
  for (const k of [-1, 1]) {
    const pos: number[] = [];
    const idx: number[] = [];
    for (let i = 0; i <= N; i++) {
      trackAt((i / N) * TRACK_LENGTH, p);
      const [rx, rz] = [Math.cos(p.rot), -Math.sin(p.rot)];
      for (const [q, y] of PROFILE) pos.push(p.x + rx * (k * 1.05 + q), y, p.z + rz * (k * 1.05 + q));
      if (i < N) for (let j = 0; j < 3; j++) {
        const a = i * 4 + j;
        idx.push(a, a + 4, a + 1, a + 1, a + 4, a + 5);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setIndex(idx);
    g.computeVertexNormals();
    s.add(m.metal, g, '#b9b4aa');
  }
}

/** Two axles, a frame and buffers: every car stands on this. It drives towards +z. */
function chassis(s: Spot, half: number, color: string): void {
  const { m } = s.room;
  s.add(m.wood, block(2, 0.5, half * 2, 0.12), color, [0, 1.05, 0]);
  for (const x of [-1.05, 1.05]) for (const z of [-half * 0.58, half * 0.58]) {
    s.add(m.gloss, cyl(0.66, 0.66, 0.3, 20), '#b3262e', [x, 0.92, z], [0, 0, HALF]);
    s.add(m.metal, ring(0.66, 0.1, 20, 6), '#c9ccd2', [x, 0.92, z], [0, HALF, 0]);
    s.add(m.gold, ball(0.16, 8, 6), '#d9a441', [x * 1.16, 0.92, z]);
  }
  for (const k of [-1, 1]) {
    s.add(m.metal, cyl(0.1, 0.1, 0.5, 7), '#8a8f98', [0, 1.05, k * (half + 0.2)], [HALF, 0, 0]);
    for (const x of [-0.65, 0.65]) s.add(m.metal, cyl(0.2, 0.2, 0.14, 10), '#c9ccd2', [x, 1.1, k * (half + 0.1)], [HALF, 0, 0]);
  }
}

function engine(s: Spot): void {
  const { m } = s.room;
  const G = '#1f6a4e';
  chassis(s, 3, '#1c1c22');
  s.add(m.gloss, cyl(1.16, 1.16, 3.7, 24), fade('#164a38', G, 1.4, 3.4), [0, 2.46, 0.9], [HALF, 0, 0]);
  for (const z of [-0.6, 0.6, 1.8]) s.add(m.gold, ring(1.17, 0.09, 26, 6), '#d9a441', [0, 2.46, z]);
  s.add(m.gloss, cyl(1.2, 1.2, 0.3, 24), '#17171c', [0, 2.46, 2.8], [HALF, 0, 0]);
  s.add(m.gold, plate((q) => star(q, 0.72), 0.14, 0.03), '#e8b84a', [0, 2.46, 2.98]);
  s.add(m.gloss, turned([[0.34, 0], [0.32, 0.9], [0.6, 1.5], [0.66, 1.9], [0.44, 1.9], [0.4, 1.4]], 18), '#17171c', [0, 3.4, 2]);
  s.add(m.gold, ring(0.62, 0.07, 18, 6), '#d9a441', [0, 5.3, 2], [HALF, 0, 0]);
  s.add(m.gold, turned([[0.5, 0], [0.52, 0.4], [0.36, 0.8], [0, 0.95]], 16), '#d9a441', [0, 3.5, 0.5]);
  // the driver's cab
  s.add(m.gloss, block(2.7, 1.5, 2.4, 0.14), G, [0, 2.1, -1.8]);
  for (const x of [-1.2, 1.2]) for (const z of [-2.85, -0.75]) s.add(m.gloss, block(0.24, 1.8, 0.24, 0.05), G, [x, 3.6, z]);
  s.add(m.gloss, block(3.2, 0.3, 3, 0.12), '#b3262e', [0, 4.6, -1.8]);
  // the driver: a gnome with goggles
  s.add(m.cloth, ball(0.62, 12, 9), '#2b5c96', [0, 3, -1.9], [0, 0, 0], [1, 1.1, 0.9]);
  s.add(m.soft, ball(0.46, 12, 9), '#e8b48c', [0, 3.85, -1.8]);
  s.add(m.cloth, turned([[0.5, 0], [0.4, 0.4], [0, 1.5]], 12), '#c4232f', [0, 4.05, -1.9], [-0.5, 0, 0]);
  s.add(m.matte, ball(0.42, 10, 8), '#f0eadc', [0, 3.6, -1.6], [0, 0, 0], [1, 1, 0.6]);
  // the lamp in front, and a wreath for the season
  s.add(m.gold, cyl(0.4, 0.44, 0.4, 16), '#d9a441', [0, 3.9, 2.7], [HALF, 0, 0]);
  s.add(m.glow, cyl(0.34, 0.34, 0.08, 16), (_x, _y, _z, out) => out.setRGB(6, 4.6, 2.4), [0, 3.9, 2.92], [HALF, 0, 0]);
  for (let i = 0; i < 16; i++) s.add(m.matte, ball(0.26, 7, 5), i % 2 ? '#2f6a42' : '#24583a', [Math.cos((i / 16) * TAU) * 1.02, 2.46 + Math.sin((i / 16) * TAU) * 1.02, 3.02]);
  for (const k of [-1, 1]) s.add(m.gloss, cone(0.24, 0.5, 8), '#c4232f', [k * 0.26, 1.5, 3.16], [0, 0, k * HALF], [1, 1, 0.5]);
  // cow-catcher
  for (let i = -3; i <= 3; i++) s.add(m.gloss, cyl(0.07, 0.07, 1, 5), '#b3262e', [i * 0.3, 0.62, 3.5 - Math.abs(i) * 0.06], [0.7, 0, 0]);
}

function wagon(s: Spot, k: number): void {
  const { m } = s.room;
  const half = 2.7;
  chassis(s, half, '#1c1c22');
  const c = ['#b3262e', '#2b5c96', '#d99a26', '#7a3f96'][k % 4];
  const load = s.at([0, 1.3, 0]);
  if (k === 0) {
    // presents that didn't get there in time
    s.add(m.wood, block(2.6, 0.9, half * 2 - 0.2, 0.12), c, [0, 1.75, 0]);
    gift(load.at([0, 0.8, -1.3], [0, 0.2, 0]), 1.8, 1.5, 1.8, 1);
    gift(load.at([0.1, 0.8, 1], [0, -0.3, 0]), 2, 1.1, 2.2, 2);
    gift(load.at([0, 1.9, 1], [0, 0.4, 0]), 1.2, 0.9, 1.2, 0);
  } else if (k === 1) {
    // the cake has a wagon of its own
    s.add(m.wood, block(2.7, 0.3, half * 2, 0.1), c, [0, 1.45, 0]);
    for (const x of [-1.25, 1.25]) for (let i = 0; i < 5; i++) s.add(m.gold, cyl(0.06, 0.06, 0.9, 5), '#d9a441', [x, 2, -2.3 + i * 1.15]);
    for (const x of [-1.25, 1.25]) s.add(m.gold, block(0.12, 0.12, half * 2 - 0.4, 0.03), '#d9a441', [x, 2.45, 0]);
    const g = load.at([0, 0.3, 0], [0, 0, 0], 0.4);
    const top = kransekage(g, 6, 2.9);
    flag(g.at([0, top - 0.5, 0]), 4.4, 3.2);
  } else {
    // open coach with guests: a die, a chess pawn, and somebody from the ludo box
    s.add(m.wood, block(2.6, 1.1, half * 2 - 0.2, 0.12), c, [0, 1.85, 0]);
    s.add(m.wood, block(2.2, 0.1, half * 2 - 0.7, 0.03), '#3a2418', [0, 2.42, 0]);
    s.add(m.gloss, box(1.3, 1.3, 1.3, 0.24, 2), '#ece4d2', [0, 3, -1.6], [0, 0.4, 0]);
    for (const [x, y] of [[-0.3, 0.3], [0.3, -0.3], [0, 0]]) s.add(m.matte, cyl(0.13, 0.13, 0.03, 8), '#1c1a20', [x * 0.92 + 0.26, 3 + y, -0.98], [HALF, 0, 0]);
    for (const [z, col] of [[0, '#2f7a4a'], [1.5, '#c49a2a']] as const) {
      s.add(m.gloss, turned([[0, 0], [0.6, 0], [0.3, 1.1], [0.26, 1.4], [0, 1.4]], 14), col, [0, 2.4, z]);
      s.add(m.gloss, ball(0.46, 12, 9), col, [0, 4.1, z]);
      s.add(m.gloss, cone(0.36, 0.9, 12), stripes(['#b3262e', '#e8c25a'], 0.2, 'y'), [0.06, 4.9, z], [0, 0, -0.1]);
      for (const x of [-0.16, 0.16]) s.add(m.gloss, ball(0.07, 6, 5), '#15100c', [x, 4.2, z + 0.42]);
    }
    s.add(m.cloth, block(2.8, 0.24, 0.24, 0.06), '#e6dcc4', [0, 2.4, 2.4]);
  }
}

/** The track, and the train on it. Where its cars are is written to `room.info.train` in every frame. */
export function train(room: Room, _h: Hero): { tick: Tick; light: THREE.Vector3 } {
  const { ctx, info } = room;
  rails(room);
  const kinds = [engine, (s: Spot) => wagon(s, 0), (s: Spot) => wagon(s, 1), (s: Spot) => wagon(s, 2)];
  const half = [3.3, 2.9, 2.9, 2.9];
  const cars = kinds.map((make, i) => {
    const g = room.thing(make);
    g.name = `train-${i}`;
    ctx.add(g);
    info.train.push({ x: 0, z: 0, rot: 0, hx: 1.45, hz: half[i], h: i ? 3.4 : 4.6 });
    return g;
  });
  const back = [0, 6.5, 12.6, 18.7];
  const steam = new Steam(room.glows);
  const light = new THREE.Vector3();
  const [a, b] = [{ x: 0, z: 0, rot: 0 }, { x: 0, z: 0, rot: 0 }];
  let s = 60;
  let puff = 0;
  return {
    light,
    tick(dt, t) {
      s += TRACK.speed * dt;
      cars.forEach((c, i) => {
        // each car hangs between its two axles, so it cuts the corners like a real one
        trackAt(s - back[i] + 1.7, a);
        trackAt(s - back[i] - 1.7, b);
        const car = info.train[i];
        car.x = (a.x + b.x) / 2;
        car.z = (a.z + b.z) / 2;
        car.rot = Math.atan2(a.x - b.x, a.z - b.z);
        c.position.set(car.x, 0.02 + Math.abs(Math.sin(t * 9 + i * 2)) * 0.03, car.z);
        c.rotation.set(0, car.rot, Math.sin(t * 6.3 + i * 1.7) * 0.012);
      });
      const e = info.train[0];
      const [fx, fz] = [Math.sin(e.rot), Math.cos(e.rot)];
      light.set(e.x + fx * 3.6, 3.9, e.z + fz * 3.6);
      puff -= dt;
      if (puff < 0) {
        puff = 0.34;
        steam.puff(e.x + fx * 2, 5.5, e.z + fz * 2);
      }
      steam.update(dt);
    },
  };
}

/** The engine's puffs: a ring of twelve, blown again and again. */
class Steam {
  private readonly puffs: { i: number; p: THREE.Vector3; age: number }[] = [];
  private next = 0;

  constructor(private readonly glows: Glows) {
    for (let k = 0; k < 12; k++) this.puffs.push({ i: glows.puff(1.3, 4.6), p: new THREE.Vector3(), age: 9 });
  }

  puff(x: number, y: number, z: number): void {
    const q = this.puffs[this.next];
    this.next = (this.next + 1) % this.puffs.length;
    q.p.set(x, y, z);
    q.age = 0;
  }

  update(dt: number): void {
    for (const q of this.puffs) {
      if (q.age > 3.2) continue;
      q.p.y += dt * (2.1 - q.age * 0.4);
      q.age += dt;
      this.glows.move(q.i, q.p, Math.min(1, q.age / 3.2));
    }
  }
}

// ───────────────────────────── the television ─────────────────────────────

/** Three pictures take turns, and each throws its own light into the room. */
export function television(room: Room, at: THREE.Vector3, turn: number, shine: Shine): Tick {
  const [W, H] = [448, 256];
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const c = canvas.getContext('2d')!;
  const map = new THREE.CanvasTexture(canvas);
  map.colorSpace = THREE.SRGBColorSpace;
  const screen = new THREE.Mesh(new THREE.PlaneGeometry(53.6, 30.6), new THREE.MeshBasicMaterial({ map, toneMapped: false, color: new THREE.Color(1.5, 1.5, 1.6) }));
  screen.position.copy(at);
  screen.rotation.y = turn;
  screen.userData.noShadow = true;
  screen.name = 'tv';
  room.ctx.add(screen);
  const glows = [new THREE.Color(0.3, 0.42, 0.95), new THREE.Color(0.5, 0.78, 0.95), new THREE.Color(0.95, 0.55, 0.25)];
  // it's 22.47 when the game begins; midnight is an hour and thirteen minutes away
  let left = 73 * 60;
  let clock = 1;
  let scene = 0;
  let stay = 7;
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  const two = (v: number) => String(Math.floor(v)).padStart(2, '0');
  const NEWS = 'Høne stadig på fri fod  ★  Kransekage-forbund: »Der er plads til én ring til«  ★  Onkel sover på sofaen  ★  Kurt: »Jeg har aldrig taget fejl«  ★  Mus set med ost  ★  ';
  const square = () => {
    const g = c.createLinearGradient(0, 0, 0, H);
    g.addColorStop(0, '#0a1440');
    g.addColorStop(1, '#3a4a9a');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // rockets behind the town hall, new ones every second
    for (let i = 0; i < 5; i++) {
      const [x, y, r] = [40 + lot(i + left * 3) * (W - 80), 24 + lot(i * 7 + left) * 82, 14 + lot(i + left * 5) * 26];
      c.strokeStyle = ['#ffd24a', '#ff6a8a', '#7ae0ff', '#a8ff8a', '#ffffff'][i];
      c.lineWidth = 2.4;
      for (let k = 0; k < 14; k++) {
        const a = (k / 14) * TAU;
        c.beginPath();
        c.moveTo(x + Math.cos(a) * r * 0.35, y + Math.sin(a) * r * 0.35);
        c.lineTo(x + Math.cos(a) * r, y + Math.sin(a) * r);
        c.stroke();
      }
    }
    c.fillStyle = '#6a2f28';
    c.fillRect(20, 142, 250, 90);
    c.fillStyle = '#7a3a30';
    c.fillRect(176, 52, 54, 160);
    c.fillStyle = '#2f5a52';
    c.beginPath();
    c.moveTo(170, 54);
    c.lineTo(203, 2);
    c.lineTo(236, 54);
    c.fill();
    c.fillStyle = '#ffd98a';
    for (let i = 0; i < 9; i++) for (let j = 0; j < 2; j++) if (i < 5 || i > 7) c.fillRect(32 + i * 27, 156 + j * 34, 13, 21);
    c.fillStyle = '#fff0c0';
    c.beginPath();
    c.arc(203, 84, 21, 0, TAU);
    c.fill();
    c.strokeStyle = '#2a1a10';
    c.lineCap = 'round';
    const now = 24 * 60 - left / 60;
    for (const [a, l, w] of [[(now / 720) * TAU, 11, 4.4], [(now / 60) * TAU, 17, 3]]) {
      c.lineWidth = w;
      c.beginPath();
      c.moveTo(203, 84);
      c.lineTo(203 + Math.sin(a) * l, 84 - Math.cos(a) * l);
      c.stroke();
    }
    c.fillStyle = 'rgba(6,10,34,0.72)';
    c.beginPath();
    c.roundRect(278, 128, 158, 72, 12);
    c.fill();
    c.fillStyle = '#ffffff';
    fit(c, `${Math.floor(left / 3600)}:${two((left / 60) % 60)}:${two(left % 60)}`, 357, 170, 140, 44, 800);
    c.fillStyle = '#ffd24a';
    fit(c, 'TIL MIDNAT', 357, 142, 120, 16);
  };
  const weather = () => {
    c.fillStyle = '#7ac0e0';
    c.fillRect(0, 0, W, H);
    c.fillStyle = '#dff0e0';
    const blob = (pts: number[][]) => {
      c.beginPath();
      pts.forEach(([x, y], i) => (i ? c.lineTo(x, y) : c.moveTo(x, y)));
      c.closePath();
      c.fill();
    };
    blob([[84, 40], [122, 24], [140, 52], [128, 92], [150, 118], [134, 176], [116, 214], [88, 206], [84, 150], [70, 104]]);
    blob([[166, 158], [196, 150], [202, 184], [176, 194]]);
    blob([[218, 122], [256, 112], [272, 146], [256, 190], [232, 204], [214, 166]]);
    c.fillStyle = '#ffffff';
    for (let i = 0; i < 34; i++) {
      const [x, y] = [lot(i) * W, (lot(i + 60) * H + left * -9 * (0.5 + lot(i + 9)) + 1e5) % H];
      c.beginPath();
      c.arc(x, y, 3 + lot(i + 20) * 3, 0, TAU);
      c.fill();
    }
    c.fillStyle = '#1a3a6a';
    fit(c, 'VEJRET I NAT', 352, 44, 160, 26, 800);
    fit(c, 'Ude: sne\nInde: konfetti', 352, 96, 160, 56);
    fit(c, 'Under sofaen:\ntørt og støvet', 352, 166, 160, 44, 600);
  };
  const advert = () => {
    const g = c.createRadialGradient(W * 0.32, H * 0.45, 10, W * 0.32, H * 0.45, 300);
    g.addColorStop(0, '#ffc45a');
    g.addColorStop(1, '#a8321e');
    c.fillStyle = g;
    c.fillRect(0, 0, W, H);
    // the cake that everybody's talking about
    const q = 1 + (left % 2) * 0.05;
    for (let i = 0; i < 8; i++) {
      const w = (92 - i * 10.6) * q;
      c.fillStyle = '#a8621e';
      c.beginPath();
      c.ellipse(140, 206 - i * 19, w, 15, 0, 0, TAU);
      c.fill();
      c.fillStyle = '#e09a42';
      c.beginPath();
      c.ellipse(140, 202 - i * 19, w, 13, 0, 0, TAU);
      c.fill();
      c.strokeStyle = '#fff4e0';
      c.lineWidth = 3;
      c.beginPath();
      for (let k = 0; k <= 16; k++) c.lineTo(140 - w + (k / 16) * w * 2, 203 - i * 19 + (k % 2 ? 7 : -4));
      c.stroke();
    }
    c.fillStyle = '#fff0cc';
    fit(c, 'KRANSEKAGE', 330, 64, 200, 40, 800);
    fit(c, 'nu med\nhul i midten!', 330, 126, 180, 66, 700);
  };
  const draw = () => {
    [square, weather, advert][scene]();
    c.fillStyle = '#b3202a';
    c.fillRect(0, H - 25, W, 25);
    c.fillStyle = '#ffffff';
    c.font = font(16, 600);
    c.textAlign = 'left';
    const w = c.measureText(NEWS).width;
    c.fillText(NEWS + NEWS, -((left * -34 + 1e6) % w), H - 12);
    c.textAlign = 'center';
    c.fillRect(W - 84, 9, 74, 19);
    c.fillStyle = '#b3202a';
    c.font = font(13, 800);
    c.fillText('DIREKTE', W - 47, 19);
    map.needsUpdate = true;
  };
  draw();
  const glow = shine.uTv.value;
  return (dt, t) => {
    clock -= dt;
    stay -= dt;
    if (clock < 0) {
      clock += 1;
      left = Math.max(0, left - 1);
      if (stay < 0) {
        scene = (scene + 1) % 3;
        stay = scene ? 5 : 9;
      }
      draw();
    }
    const f = 0.82 + 0.18 * Math.sin(t * 5.1) * Math.sin(t * 2.3);
    const g = glows[scene];
    const k = 1 - Math.exp(-dt * 14);
    glow.r += (g.r * f - glow.r) * k;
    glow.g += (g.g * f - glow.g) * k;
    glow.b += (g.b * f - glow.b) * k;
  };
}

// ───────────────────────────── small animals ─────────────────────────────

/** Round and round the lamp. It has been doing this since October. */
export function fly(room: Room, at: THREE.Vector3): Tick {
  const { m } = room;
  const g = room.thing((s) => {
    s.add(m.gloss, ball(0.5, 10, 8), '#1a1c26', [0, 0, 0], [0, 0, 0], [0.8, 0.75, 1.3]);
    s.add(m.gloss, ball(0.36, 10, 8), '#2a2c38', [0, 0.05, 0.75]);
    for (const k of [-1, 1]) {
      s.add(m.gloss, ball(0.2, 8, 6), '#a83a2a', [k * 0.22, 0.14, 0.96]);
      s.add(m.leaflet, new THREE.CircleGeometry(0.62, 10).rotateX(-HALF), '#cfd6e0', [k * 0.6, 0.34, -0.3], [0.1, k * 0.7, k * 0.3], [0.6, 1, 1.3]);
    }
  });
  g.traverse((o) => (o.userData.noCast = true));
  room.ctx.add(g);
  const p = new THREE.Vector3();
  return (_dt, t) => {
    const a = t * 1.9 + Math.sin(t * 0.7) * 2.4;
    const r = 15 + Math.sin(t * 1.31) * 4;
    p.set(at.x + Math.cos(a) * r, at.y + Math.sin(t * 2.7) * 4.5 + Math.sin(t * 11) * 0.5, at.z + Math.sin(a) * r);
    g.lookAt(p.x * 2 - g.position.x, p.y * 2 - g.position.y, p.z * 2 - g.position.z);
    g.position.copy(p);
  };
}

/** The mouse's way home from the kitchen: dashes, and stops to listen. Behind her in the skirting board the family is waiting. */
export function mouse(room: Room, way: V3[]): Tick {
  const { m } = room;
  const G = '#8d8078';
  const g = room.thing((s) => {
    s.add(m.cloth, ball(0.85, 16, 12), fade('#a89c92', G, 0, 1), [0, 0.8, -0.2], [0, 0, 0], [0.82, 0.86, 1.2]);
    s.add(m.cloth, ball(0.55, 14, 10), G, [0, 1.12, 0.85], [0.2, 0, 0], [0.9, 0.86, 1.15]);
    s.add(m.gloss, ball(0.11, 8, 6), '#d98a8a', [0, 1.08, 1.5]);
    for (const k of [-1, 1]) {
      s.add(m.gloss, ball(0.1, 8, 6), '#120c0a', [k * 0.3, 1.32, 1.12]);
      s.add(m.cloth, ball(0.42, 12, 8), G, [k * 0.44, 1.62, 0.52], [0, k * 0.4, 0], [1, 1, 0.3]);
      s.add(m.soft, ball(0.3, 10, 8), '#d9a0a0', [k * 0.45, 1.62, 0.62], [0, k * 0.4, 0], [1, 1, 0.3]);
      for (const z of [-0.8, 0.5]) s.add(m.soft, ball(0.2, 8, 6), '#d9a0a0', [k * 0.46, 0.14, z], [0, 0, 0], [0.8, 0.6, 1.3]);
    }
    s.add(m.soft, taper([[0, 0.6, -1.1], [0.2, 0.3, -1.9], [-0.2, 0.22, -2.7], [0.3, 0.4, -3.3]], [0.13, 0.03], 6, 14), '#d9a0a0');
    // the cheese is nearly as big as she is
    s.add(m.wax, plate((q) => {
      q.moveTo(0, 0);
      q.lineTo(1.6, 0);
      q.lineTo(0, 1.05);
    }, 0.8, 0.05), '#e0a82c', [-0.3, 1.5, -0.2], [0, HALF, 0.1]);
    for (const [y, z, r] of [[1.75, -0.6, 0.15], [1.7, -1.2, 0.12], [2.1, -0.5, 0.11]] as const) for (const k of [-1, 1]) s.add(m.wax, ball(r, 8, 6), '#b87a18', [k * 0.42 - 0.02, y, z], [0, 0, 0], [0.3, 1, 1]);
  });
  room.ctx.add(g);
  const curve = new THREE.CatmullRomCurve3(way.map((p) => new THREE.Vector3(...p)), false, 'centripetal');
  const L = curve.getLength();
  const [p, d] = [new THREE.Vector3(), new THREE.Vector3()];
  let at = 0;
  let wait = 3;
  let dash = 0;
  let n = 0;
  return (dt, t) => {
    if (wait > 0) {
      wait -= dt;
      // she sits up and sniffs
      g.rotation.x += (-0.42 - g.rotation.x) * Math.min(1, dt * 8);
      g.position.y = 0.05;
      if (wait <= 0) dash = 5 + lot(++n) * 9;
    } else {
      const v = 13 * dt;
      at += v;
      dash -= v;
      g.rotation.x += (0 - g.rotation.x) * Math.min(1, dt * 14);
      g.position.y = Math.abs(Math.sin(t * 24)) * 0.14;
      if (dash <= 0) wait = 0.7 + lot(++n) * 1.6;
      if (at >= L) {
        // gone; the next trip begins after a while
        at = 0;
        wait = 14;
      }
    }
    const u = Math.min(1, at / L);
    curve.getPointAt(u, p);
    curve.getTangentAt(u, d);
    g.position.x = p.x;
    g.position.z = p.z;
    g.rotation.order = 'YXZ';
    g.rotation.y = Math.atan2(d.x, d.z);
    g.visible = at > 0;
  };
}
