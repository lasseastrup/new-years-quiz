import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { RET_TEKST as T } from '../../content/holdene.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { textMesh } from '../../engine/textures.ts';
import { clamp } from '../../engine/util.ts';
import { plate, star } from '../../figures/shapes.ts';
import { canvasTex } from '../../games/kit.ts';
import { Build, box, type Mats } from '../../games/worlds/kit.ts';
import type { Actor } from './actor.ts';
import { side, spread } from './room.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What it takes to explain what's fair (fairplay.ts): a seesaw for the whole
//  family, a feather, a joker, a life ring, a judge's wig – and the lever on the
//  back that nobody was meant to see.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const glowing = (color: THREE.ColorRepresentation, power: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });
/** Text painted on something: it's lit like the rest of the hall is, but always readable. */
function sign(text: string, height: number, color: string): THREE.Mesh {
  const m = textMesh(text, height, { color, size: 120, weight: 700, padding: 6 });
  m.userData.noShadow = true;
  return m;
}

/** How high the plank lies, and how far it is from the middle to an end. */
const HUB = 2.25;
export const ARM = 11;
const THICK = 0.32;
/** How far it can tip before an end is on the floor. */
const MOST = Math.asin((HUB - THICK) / ARM);
const GRAVITY = 24;

export interface Rider {
  who: Actor;
  /** Where on the plank. */
  x: number;
  z: number;
  /** Where the feet are, and how fast they move. */
  y: number;
  v: number;
  /** Head over heels. */
  spin: number;
  spinV: number;
  /** On the plank, or in the air above it. (Otherwise the actor walks about by itself.) */
  on: boolean;
}

export class Seesaw {
  readonly root = new THREE.Group();
  readonly riders: Record<TeamId, Rider[]>;
  readonly lever: Lever;
  /** What it leans towards: 1 = the children's end is on the floor, −1 = the grown-ups' … */
  to = 0;
  lean = 0;
  stiff = 26;
  damp = 2.6;
  /** 0 = under the floor, 1 = up. */
  rise = 0;
  private v = 0;
  private readonly plank = new THREE.Group();
  /** An end hits the floor, or somebody lands. */
  onFloor: ((t: TeamId, hard: number) => void) | null = null;
  onLand: ((r: Rider, hard: number) => void) | null = null;

  constructor(actors: Actor[], mats: Mats) {
    const b = new Build();
    const { root, plank } = this;
    // ── what it stands on ──
    const leg = (s: THREE.Shape) => {
      s.moveTo(-2.7, 0);
      s.lineTo(2.7, 0);
      s.lineTo(0.75, HUB + 0.1);
      s.quadraticCurveTo(0, HUB + 0.62, -0.75, HUB + 0.1);
      s.closePath();
    };
    for (const z of [-1.55, 1.55]) b.add(mats.get('gloss'), plate(leg, 0.24, 0.05), '#241a4d', [0, 0, z]);
    b.add(mats.get('gloss'), box(4.6, 0.36, 2.9, 0.1), '#3a2c74', [0, 0.26, 0]);
    b.add(mats.get('metal'), new THREE.CylinderGeometry(0.2, 0.2, 3.6, 24).rotateX(PI / 2), '#cfd4ff', [0, HUB, 0]);
    for (const z of [-1.76, 1.76]) {
      b.add(mats.get('gold'), new THREE.CylinderGeometry(0.44, 0.44, 0.12, 36).rotateX(PI / 2), '#ffc24d', [0, HUB, z]);
      b.add(mats.get('gloss'), plate((s) => star(s, 0.3), 0.06, 0.02), '#ff4d8d', [0, HUB, z + Math.sign(z) * 0.08], [0, z < 0 ? PI : 0, 0]);
    }
    // (it says so itself)
    b.add(mats.get('gloss'), box(4.5, 1.12, 0.14, 0.06), '#fff3dc', [0, 0.92, 1.78]);
    b.into(root);
    const fair = sign(T.skilt, 0.86, '#2a1d52');
    fair.position.set(0, 0.92, 1.86);
    root.add(fair);
    this.lever = new Lever(mats);
    this.lever.root.position.set(0, 1.02, -1.8);
    this.lever.root.rotation.y = PI;
    root.add(this.lever.root);

    // ── the plank ──
    const p = new Build();
    for (const t of TEAM_IDS) {
      const s = side(t);
      const { color } = CONFIG.teams[t];
      const light = `#${new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.35).getHexString()}`;
      const dark = `#${new THREE.Color(color).multiplyScalar(0.5).getHexString()}`;
      p.add(mats.get('gloss'), box(ARM - 0.02, THICK, 2.5, 0.1), color, [(s * ARM) / 2, 0, 0]);
      // strips, so that nobody slips
      for (let x = 1.2; x < ARM - 1.4; x += 1.1) p.add(mats.get('matte'), box(0.5, 0.03, 2.1, 0.012), light, [s * x, THICK / 2 + 0.01, 0]);
      p.add(mats.get('matte'), box(0.9, THICK + 0.1, 2.6, 0.12), dark, [s * (ARM - 0.42), 0, 0]);
      const m = glowing(color, 1.5);
      for (const z of [-1.27, 1.27]) {
        const o = new THREE.Mesh(box(ARM - 1.5, 0.08, 0.05, 0.02), m);
        o.position.set((s * ARM) / 2 - s * 0.35, 0, z);
        plank.add(o);
      }
    }
    p.add(mats.get('metal'), box(1.3, THICK + 0.12, 2.62, 0.1), '#cfd4ff', [0, 0, 0]);
    p.into(plank);
    plank.position.y = HUB;
    root.add(plank);

    const mine = (t: TeamId): Rider[] => {
      const list = actors.filter((a) => a.team === t);
      const xs = list.length > 2 ? spread(list.length, side(t) * 3.4, side(t) * 8.9) : spread(list.length, side(t) * 4.8, side(t) * 7.6);
      return list.map((who, i) => ({ who, x: xs[i], z: list.length > 3 ? (i % 2 ? -0.3 : 0.35) : 0, y: 0, v: 0, spin: 0, spinV: 0, on: false }));
    };
    this.riders = { kids: mine('kids'), adults: mine('adults') };
    this.update(0);
  }

  get all(): Rider[] {
    return [...this.riders.kids, ...this.riders.adults];
  }
  private get angle(): number {
    return this.lean * MOST;
  }
  /** Where the feet are of whoever stands at x. */
  height(x: number): number {
    return this.root.position.y + HUB + THICK / 2 + x * Math.sin(this.angle);
  }

  /** Everybody stands on it, and nothing moves. */
  settle(): void {
    this.rise = 1;
    this.lean = this.to = this.v = 0;
    this.stiff = 26;
    this.damp = 2.6;
    this.update(0);
    for (const r of this.all) {
      r.who.put(r.x, this.height(r.x), r.z);
      Object.assign(r, { y: this.height(r.x), v: 0, spin: 0, spinV: 0, on: true });
    }
    this.update(0);
  }
  /** Somebody has jumped up on it. */
  board(r: Rider): void {
    Object.assign(r, { on: true, y: Math.max(r.who.root.position.y, this.height(r.x)), v: -5, spin: 0, spinV: 0 });
  }
  /** … and down again. */
  leave(r: Rider): void {
    r.on = false;
    r.who.flip = 0;
    r.who.root.rotation.z = 0;
  }

  /** Something heavy lands on an end (`k` = how fast it goes down). */
  slam(t: TeamId, k: number): void {
    this.v = -side(t) * k;
  }
  hop(r: Rider, v = 7): void {
    const foot = this.height(r.x);
    if (!r.on || r.y > foot + 0.05) return;
    r.v = v;
    r.y = foot + 0.03;
  }
  /** Into the air, `turns` times round, and down again. */
  toss(r: Rider, v: number, turns: number): void {
    if (!r.on) return;
    r.v = v;
    r.y += 0.05;
    r.spinV = (turns * PI * 2) / ((2 * v) / GRAVITY);
  }
  get landed(): boolean {
    return this.all.every((r) => !r.on || r.y <= this.height(r.x) + 0.02);
  }

  update(dt: number): void {
    const steps = Math.max(1, Math.ceil(dt * 90));
    const h = dt / steps;
    this.root.position.y = -(HUB + 1.7) * (1 - this.rise);
    const all = this.all;
    for (let i = 0; i < steps && h > 0; i++) {
      this.v += ((this.to - this.lean) * this.stiff - this.v * this.damp) * h;
      this.lean += this.v * h;
      if (Math.abs(this.lean) >= 1) {
        const hard = Math.abs(this.v);
        this.lean = Math.sign(this.lean);
        if (hard > 1.2) this.onFloor?.(this.lean > 0 ? 'kids' : 'adults', hard);
        this.v *= -0.2;
      }
      const cos = Math.cos(this.angle);
      for (const r of all) {
        if (!r.on) continue;
        const foot = this.height(r.x);
        const fast = r.x * cos * this.v * MOST;
        r.v -= GRAVITY * h;
        r.y += r.v * h;
        r.spin += r.spinV * h;
        if (r.y > foot) continue;
        // (whoever stands there goes where the plank goes, and leaves it when it stops too suddenly)
        const hard = fast - r.v;
        if (hard > 3.5) {
          this.v += (r.x < 0 ? 1 : -1) * Math.min(1.5, hard * 0.05);
          this.onLand?.(r, hard);
        }
        r.y = foot;
        r.v = fast;
        // (a somersault that didn't quite come round is finished on the feet)
        r.spinV = 0;
        r.spin = Math.atan2(Math.sin(r.spin), Math.cos(r.spin)) * Math.exp(-h * 22);
      }
    }
    const a = this.angle;
    this.plank.rotation.z = a;
    for (const r of all) {
      if (!r.on) continue;
      r.who.root.position.set(r.x * Math.cos(a), r.y, r.z);
      r.who.root.rotation.z = a * (1 - clamp((r.y - this.height(r.x)) / 0.7));
      r.who.flip = Math.abs(r.spin) < 0.001 ? 0 : r.spin;
    }
    this.lever.update(dt);
  }
}

/** On the back: how much Kurt cheats. Built as if one looked at it from the front. */
export class Lever {
  readonly root = new THREE.Group();
  /** 0 = nothing, 1 = a little, 2 = a lot. */
  to = 0;
  private k = 0;
  readonly knob = new THREE.Group();

  constructor(mats: Mats) {
    const b = new Build();
    b.add(mats.get('gloss'), box(4.7, 1.86, 0.16, 0.07), '#ffc928', [0, 0, 0]);
    b.add(mats.get('matte'), box(4.4, 1.58, 0.1, 0.045), '#1c1238', [0, 0, 0.06]);
    b.add(mats.get('metal'), box(3.5, 0.1, 0.05, 0.02), '#cfd4ff', [0, -0.52, 0.12]);
    b.into(this.root);
    const put = (o: THREE.Object3D, x: number, y: number) => {
      o.position.set(x, y, 0.125);
      this.root.add(o);
    };
    put(sign(T.snyd[0], 0.92, '#ff5a5a'), 0, 0.42);
    T.snyd.slice(1).forEach((s, i) => put(sign(s, 0.42, '#ffffff'), (i - 1) * 1.45, -0.14));
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.2, 24, 18), new THREE.MeshStandardMaterial({ color: '#ff3b4e', emissive: '#ff2030', emissiveIntensity: 0.5, roughness: 0.3 }));
    ball.position.z = 0.42;
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.36, 12).rotateX(PI / 2), mats.get('metal'));
    stick.position.z = 0.2;
    this.knob.add(ball, stick);
    this.knob.position.set(-1.45, -0.52, 0.1);
    this.root.add(this.knob);
  }

  update(dt: number): void {
    this.k += (this.to - this.k) * (1 - Math.exp(-dt * 13));
    this.knob.position.x = (this.k - 1) * 1.45;
  }
}

/** Kurt keeps accounts: small lamps over everybody's head, one for each time they've played. */
export class Tally {
  readonly root = new THREE.Group();
  private readonly lamps: { o: THREE.Mesh; r: Rider; i: number; k: number; on: boolean }[] = [];
  private readonly saw: Seesaw;

  constructor(saw: Seesaw, most: number) {
    this.saw = saw;
    const geo = new THREE.SphereGeometry(0.25, 20, 16);
    for (const t of TEAM_IDS) {
      const m = glowing(CONFIG.teams[t].color, 1.35);
      for (const r of saw.riders[t]) for (let i = 0; i < most; i++) {
        const o = new THREE.Mesh(geo, m);
        o.userData.noShadow = true;
        o.visible = false;
        this.root.add(o);
        this.lamps.push({ o, r, i: i - (most - 1) / 2, k: 0, on: false });
      }
    }
  }

  /** One more for this one. */
  add(r: Rider): void {
    const l = this.lamps.find((x) => x.r === r && !x.on);
    if (l) Object.assign(l, { on: true, k: 0 });
  }
  clear(): void {
    for (const l of this.lamps) l.on = false;
  }

  update(dt: number): void {
    for (const l of this.lamps) {
      l.k = clamp(l.k + (l.on ? dt * 3.4 : -dt * 5));
      l.o.visible = l.k > 0.01;
      if (!l.o.visible) continue;
      const pop = l.on ? 1 + Math.sin(l.k * PI) * 0.7 : l.k;
      l.o.scale.setScalar(Math.max(0.01, Math.min(1, l.k * 3) * pop));
      const { position: p } = l.r.who.root;
      // (over the hats, too)
      l.o.position.set(p.x + l.i * 0.6, this.saw.height(l.r.x) + 4.5, p.z);
    }
  }
}

/** As light as it looks. A tag says how much it is. */
export function feather(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const map = canvasTex(512, 192, (c, w, h) => {
    c.clearRect(0, 0, w, h);
    const vane = new Path2D();
    vane.moveTo(96, h / 2);
    vane.bezierCurveTo(150, 4, 380, 2, w - 8, h / 2 - 14);
    vane.bezierCurveTo(400, h - 4, 170, h - 2, 96, h / 2);
    const fill = c.createLinearGradient(90, 0, w, 0);
    fill.addColorStop(0, '#ffe3f0');
    fill.addColorStop(0.5, '#ff8fc0');
    fill.addColorStop(1, '#ff5fa8');
    c.fillStyle = fill;
    c.fill(vane);
    c.save();
    c.clip(vane);
    c.strokeStyle = 'rgba(170, 30, 110, .28)';
    c.lineWidth = 2;
    for (let x = 60; x < w; x += 9) for (const s of [-1, 1]) {
      c.beginPath();
      c.moveTo(x, h / 2);
      c.quadraticCurveTo(x + 40, h / 2 + s * 40, x + 74, h / 2 + s * 96);
      c.stroke();
    }
    // a few places where it has been ruffled
    c.globalCompositeOperation = 'destination-out';
    for (const [x, s] of [[210, -1], [330, 1], [402, -1]] as const) {
      c.beginPath();
      c.moveTo(x, h / 2 + s * 18);
      c.lineTo(x + 62, h / 2 + s * 100);
      c.lineTo(x + 42, h / 2 + s * 104);
      c.fill();
    }
    c.restore();
    c.strokeStyle = '#fff6e6';
    c.lineCap = 'round';
    c.lineWidth = 7;
    c.beginPath();
    c.moveTo(6, h / 2 + 10);
    c.quadraticCurveTo(230, h / 2 - 8, w - 24, h / 2 - 12);
    c.stroke();
  });
  const geo = new THREE.PlaneGeometry(3.6, 1.35, 28, 6);
  const p = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < p.count; i++) {
    const [x, y] = [p.getX(i), p.getY(i)];
    p.setZ(i, -y * y * 0.5 - x * x * 0.05);
    p.setY(i, y + x * x * 0.06);
  }
  geo.computeVertexNormals();
  const vane = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8, emissive: '#ff8fc0', emissiveMap: map, emissiveIntensity: 0.25 }));
  vane.name = 'feather';
  g.add(vane);
  const tag = new THREE.Group();
  const b = new Build();
  b.add(mats.get('matte'), box(4.1, 0.96, 0.08, 0.035), '#fff3dc', [0, 0, 0]);
  for (const x of [-0.8, 0.8]) b.add(mats.get('metal'), new THREE.CylinderGeometry(0.012, 0.012, 0.9, 6), '#ffffff', [x, 0.85, 0]);
  b.into(tag);
  const text = sign(T.fjer, 0.84, '#2a1d52');
  text.position.z = 0.05;
  tag.add(text);
  tag.position.y = -1.32;
  g.add(tag);
  return g;
}

let face: HTMLCanvasElement | null = null;
/** Kurt in a hat with three bells. */
function jokerFace(): HTMLCanvasElement {
  if (face) return face;
  const c = document.createElement('canvas');
  [c.width, c.height] = [440, 620];
  const g = c.getContext('2d')!;
  g.fillStyle = '#ffffff';
  g.fillRect(0, 0, 440, 620);
  g.strokeStyle = '#7a52f4';
  g.lineWidth = 8;
  g.beginPath();
  g.roundRect(26, 26, 388, 568, 30);
  g.stroke();
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#e23b57';
  g.font = '700 58px Fredoka';
  g.fillText('J', 66, 78);
  g.save();
  g.translate(374, 542);
  g.rotate(PI);
  g.fillText('J', 0, 0);
  g.restore();
  for (const [col, pts, bell] of [
    ['#3d8bff', [150, 250, 58, 120, 225, 190], [58, 120]],
    ['#43c46a', [290, 250, 382, 120, 215, 190], [382, 120]],
    ['#e23b57', [150, 255, 220, 66, 290, 255], [220, 66]],
  ] as const) {
    g.fillStyle = col;
    g.beginPath();
    g.moveTo(pts[0], pts[1]);
    g.lineTo(pts[2], pts[3]);
    g.lineTo(pts[4], pts[5]);
    g.closePath();
    g.fill();
    g.fillStyle = '#ffc928';
    g.beginPath();
    g.arc(bell[0], bell[1], 19, 0, PI * 2);
    g.fill();
  }
  g.fillStyle = '#e8edf9';
  g.strokeStyle = '#9aa6c0';
  g.lineWidth = 5;
  g.beginPath();
  g.roundRect(108, 236, 224, 172, 52);
  g.fill();
  g.stroke();
  g.fillStyle = '#0b1530';
  g.beginPath();
  g.roundRect(134, 262, 172, 120, 34);
  g.fill();
  g.strokeStyle = '#3df5ff';
  g.lineWidth = 9;
  g.lineCap = 'round';
  for (const x of [184, 256]) {
    g.beginPath();
    g.arc(x, 318, 16, PI * 1.1, PI * 1.9);
    g.stroke();
  }
  g.beginPath();
  g.arc(220, 322, 34, PI * 0.2, PI * 0.8);
  g.stroke();
  g.fillStyle = '#3a2168';
  g.font = '700 82px Fredoka';
  g.fillText('JOKER', 220, 478);
  g.fillStyle = '#e23b57';
  g.font = '700 56px Fredoka';
  g.fillText('DOBBELT OP', 200, 546, 250);
  return (face = c);
}

/** A playing card, as high as somebody's armchair. One sees its back first; the joker is on the other side. */
export function jokerCard(): THREE.Group {
  const g = new THREE.Group();
  const [w, h] = [2.4, 3.38];
  const shape = new THREE.Shape();
  const r = 0.24;
  shape.moveTo(-w / 2 + r, -h / 2);
  shape.lineTo(w / 2 - r, -h / 2);
  shape.quadraticCurveTo(w / 2, -h / 2, w / 2, -h / 2 + r);
  shape.lineTo(w / 2, h / 2 - r);
  shape.quadraticCurveTo(w / 2, h / 2, w / 2 - r, h / 2);
  shape.lineTo(-w / 2 + r, h / 2);
  shape.quadraticCurveTo(-w / 2, h / 2, -w / 2, h / 2 - r);
  shape.lineTo(-w / 2, -h / 2 + r);
  shape.quadraticCurveTo(-w / 2, -h / 2, -w / 2 + r, -h / 2);
  g.add(new THREE.Mesh(new THREE.ExtrudeGeometry(shape, { depth: 0.06, bevelEnabled: false, curveSegments: 10 }).translate(0, 0, -0.03), new THREE.MeshStandardMaterial({ color: '#c9c4da', roughness: 0.5 })));
  const back = canvasTex(330, 465, (b, W, H) => {
    b.fillStyle = '#ffffff';
    b.fillRect(0, 0, W, H);
    b.fillStyle = '#6a3fd0';
    b.beginPath();
    b.roundRect(18, 18, W - 36, H - 36, 26);
    b.fill();
    b.clip();
    b.fillStyle = '#ffd23f';
    for (let i = 0; i < 9; i++) for (let k = 0; k < 13; k++) {
      if ((i + k) % 2) continue;
      b.save();
      b.translate(18 + i * 37, 18 + k * 36);
      b.rotate(PI / 4);
      b.fillRect(-7, -7, 14, 14);
      b.restore();
    }
  });
  const front = new THREE.CanvasTexture(jokerFace());
  front.colorSpace = THREE.SRGBColorSpace;
  front.anisotropy = 8;
  for (const [i, map] of [back, front].entries()) {
    const geo = new THREE.ShapeGeometry(shape, 10);
    const [p, uv] = [geo.attributes.position, geo.attributes.uv] as THREE.BufferAttribute[];
    for (let k = 0; k < p.count; k++) uv.setXY(k, p.getX(k) / w + 0.5, p.getY(k) / h + 0.5);
    const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map, color: '#cdc8dd', roughness: 0.42, emissive: '#ffffff', emissiveMap: map, emissiveIntensity: 0.06 }));
    m.position.z = i ? -0.032 : 0.032;
    m.rotation.y = i ? PI : 0;
    g.add(m);
  }
  return g;
}

/** Help from above, on a rope. */
export function lifeRing(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  for (let i = 0; i < 8; i++) {
    b.add(mats.get('gloss'), new THREE.TorusGeometry(1.5, 0.4, 16, 12, PI / 4 + 0.004), i % 2 ? '#e4e0ee' : '#e0243f', [0, 0, 0], [0, 0, (i * PI) / 4 + PI / 8]);
  }
  for (let i = 0; i < 4; i++) {
    const a = (i * PI) / 2;
    b.add(mats.get('matte'), new THREE.TorusGeometry(0.43, 0.05, 8, 24).rotateY(PI / 2), '#ffc928', [Math.cos(a) * 1.5, Math.sin(a) * 1.5, 0], [0, 0, a + PI / 2]);
  }
  b.add(mats.get('matte'), new THREE.CylinderGeometry(0.06, 0.06, 20, 10), '#f3e4c2', [0, 11.9, 0]);
  b.into(g);
  return g;
}

/** For whoever is a judge. Measured for Kurt's head: goes into `kurt.head`. */
export function wig(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const hair = mats.get('matte');
  const [white, line] = ['#f6f1e4', '#c9bfa9'];
  // a curl is a roll, with a snail at each end
  const curl = (r: number, len: number, pos: [number, number, number], along: 'z' | 'x', hand = 1) => {
    const rot: [number, number, number] = along === 'z' ? [PI / 2, 0, 0] : [0, 0, PI / 2];
    b.add(hair, new THREE.CapsuleGeometry(r, Math.max(0.01, len - r), 6, 18).scale(1, 1, 1), white, pos, rot);
    if (along === 'x') return;
    const pts = Array.from({ length: 34 }, (_, i) => {
      const a = (i / 33) * PI * 4.2 * hand;
      const q = r * (0.9 - (i / 33) * 0.8);
      return V(Math.cos(a) * q, Math.sin(a) * q, Math.sqrt(Math.max(0, r * r - q * q)) * 0.98);
    });
    b.add(hair, new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, r * 0.07, 5), line, [pos[0], pos[1], pos[2] + (len - r) / 2]);
  };
  b.add(hair, box(2.24, 0.62, 1.46, 0.28), white, [0, 0.7, -0.05]);
  for (let i = 0; i < 5; i++) curl(0.27, 1.5, [(i - 2) * 0.47, 1.0 - Math.abs(i - 2) * 0.05, 0.02], 'z', i < 2 ? 1 : -1);
  for (const s of [-1, 1]) for (let i = 0; i < 4; i++) curl(0.29 - i * 0.012, 1.25 - i * 0.1, [s * (1.3 + (i === 3 ? -0.02 : 0.02)), 0.58 - i * 0.54, 0.02], 'z', s);
  for (let i = 0; i < 4; i++) curl(0.25, 2.1, [0, 0.62 - i * 0.44, -0.78], 'x');
  // … and a little tail with a bow
  b.add(hair, new THREE.CapsuleGeometry(0.17, 0.5, 6, 14), white, [0, -1.12, -0.92], [0.25, 0, 0]);
  for (const s of [-1, 1]) b.add(mats.get('gloss'), new THREE.SphereGeometry(0.17, 14, 10), '#1c1238', [s * 0.2, -0.86, -1.0], [0, 0, s * 0.4], [1.35, 0.8, 0.5]);
  b.into(g);
  return g;
}

/** Goes into a hand. */
export function gavel(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('gloss'), new THREE.CylinderGeometry(0.07, 0.09, 1.25, 14).rotateX(PI / 2), '#a4582c', [0, 0, 0.5]);
  b.add(mats.get('gloss'), new THREE.CylinderGeometry(0.31, 0.31, 0.86, 28), '#7c3a1c', [0, 0, 1.12]);
  for (const s of [-1, 1]) b.add(mats.get('gold'), new THREE.CylinderGeometry(0.33, 0.33, 0.1, 28), '#ffc24d', [0, s * 0.26, 1.12]);
  b.into(g);
  return g;
}
