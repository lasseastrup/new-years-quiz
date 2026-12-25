import * as THREE from 'three';
import type { TeamId } from '../config.ts';
import type { PadLike } from '../engine/input.ts';
import { canvasTexture, textCanvas } from '../engine/textures.ts';
import { clamp, ease, el, esc } from '../engine/util.ts';
import { Figure } from '../figures/figure.ts';
import type { Look } from '../figures/looks.ts';
import { star } from '../figures/shapes.ts';
import { canvasTex, lathe, merge } from '../games/kit.ts';
import type { Theatre } from './theatre.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What moves about on the paper stage: the family as paper dolls that can be
//  pumped full of air, controllers cut out of card that copy the real ones,
//  signs, the pumps with their hoses, and the gramophone.
// ─────────────────────────────────────────────────────────────────────────────

/** A headline of letters cut out of card (needs styles/teams.css). Give it the class "out" when it should leave. */
export function cutLetters(text: string, small?: string): HTMLElement {
  const colors = ['#ff4d8d', '#ff8a1f', '#f2b600', '#3fbf5f', '#22b8d8', '#7a52f4'];
  let n = 0;
  const letters = text.split(' ').map((w) => `<span class="w">${[...w].map((c) => `<i style="--c:${colors[n % colors.length]};--r:${((n * 37) % 11) - 5}deg;--y:${((n * 53) % 13) - 6}px;--d:${(n++ * 0.028).toFixed(3)}s">${esc(c)}</i>`).join('')}</span>`).join(' ');
  return el('div', `tm-title${text.length > 20 ? ' long' : ''}`, `<div>${letters}</div>${small ? `<small>${esc(small)}</small>` : ''}`);
}

/** How thick a paper doll is, compared to a real figure. */
const FLAT = 0.035;
/** Paper moves like a puppet film: this many pictures a second. */
const FILM = 12;
const HALF_PI = Math.PI / 2;

// ───────────────────────────── the family ─────────────────────────────

export class Doll {
  readonly root = new THREE.Group();
  /** Turns round when the doll gets new clothes. */
  private readonly card = new THREE.Group();
  private readonly squash = new THREE.Group();
  private readonly stand: THREE.Mesh;
  fig!: Figure;
  size = 2;
  /** 0 = lies on its back like a page in a pop-up book, 1 = stands. */
  up = 0;
  private upK = 0;
  private upV = 0;
  /** 0 = paper, 1 = as round as a figure can be. */
  air = 0;
  private airK = 0;
  private airV = 0;
  /** Hops: set `hopV` to jump. */
  hopV = 0;
  private hopY = 0;
  private wanted: Look | null = null;
  private flip = -1;
  private swapped = true;
  private film = Math.random() / FILM;
  /** Making a figure takes a moment, so only one doll may change in each frame. */
  static budget = 1;
  onSwap: (() => void) | null = null;

  constructor(
    theatre: Theatre,
    readonly team: TeamId,
    readonly index: number,
    readonly name: string,
    public look: Look,
  ) {
    this.root.add(this.card);
    this.stand = theatre.sheet((s) => { s.moveTo(-0.3, 0); s.lineTo(0.3, 0); s.lineTo(0.12, 1.15); s.lineTo(-0.12, 1.15); s.closePath(); }, '#c99a62', 0.03);
    this.stand.position.set(0, 0, -0.62);
    this.stand.rotation.x = 0.5;
    this.card.add(this.squash, this.stand);
    this.dress(look);
    this.root.visible = false;
  }

  private dress(look: Look): void {
    const old = this.fig as Figure | undefined;
    this.look = look;
    const f = new Figure(this.team, look, this.name.slice(0, 1));
    f.beatFree = false;
    if (old) {
      f.beat = old.beat;
      f.play(old.playing);
      old.root.removeFromParent();
      old.shadow.removeFromParent();
      old.dispose();
    }
    this.fig = f;
    this.squash.add(f.root);
    this.edge();
  }

  /** The white edge where it was cut out. */
  private edge(): void {
    const k = clamp(1 - this.airK, 0, 1);
    if (k > 0.02) this.fig.outline('#ffffff', 0.062 * k, 0.86, true);
    else this.fig.outline(null);
    this.fig.dim(1 - 0.34 * k);
  }

  /** New clothes: the card is turned, and there it is. */
  wear(look: Look): void {
    this.wanted = look;
  }

  get flat(): boolean {
    return this.airK < 0.5;
  }

  hop(v = 5): void {
    if (this.hopY <= 0.01) this.hopV = v;
  }

  /** Stand up (or lie down) at once, without the swing. */
  snap(up: number): void {
    this.up = this.upK = up;
    this.upV = 0;
  }

  /** Round at once (for a scene where nobody has to pump any more). */
  fill(air = 1): void {
    this.air = this.airK = air;
    this.airV = 0;
    this.edge();
  }

  /** A blow of air: the jelly shakes. */
  jolt(v: number): void {
    this.airV += v;
  }

  update(dt: number, beat: number): void {
    const h = Math.min(dt, 1 / 30);
    this.upV += ((this.up - this.upK) * 130 - this.upV * 12) * h;
    this.upK += this.upV * h;
    this.root.visible = this.upK > 0.03;
    this.root.rotation.x = -(1 - Math.min(1.25, this.upK)) * HALF_PI;
    if (this.hopV !== 0 || this.hopY > 0) {
      this.hopV -= 22 * h;
      this.hopY += this.hopV * h;
      if (this.hopY <= 0) {
        this.hopY = 0;
        this.hopV = 0;
      }
    }
    this.card.position.y = this.hopY;

    // the air inside: a rubber skin that wobbles
    this.airV += ((this.air - this.airK) * 190 - this.airV * 9) * h;
    this.airK += this.airV * h;
    const a = Math.max(0, this.airK);
    this.squash.scale.set(this.size * (1.05 - 0.05 * Math.min(1.4, a)), this.size * (1 + (a - this.air) * 0.05), this.size * (FLAT + (1 - FLAT) * a));
    this.stand.scale.set(this.size, this.size * clamp(1 - a * 6, 0.001, 1), this.size);
    this.stand.position.z = -0.62 * this.size * clamp(1 - a * 6, 0.02, 1);
    this.stand.visible = a < 0.16;

    // the card is turned round
    if (this.wanted && this.flip < 0) {
      this.flip = 0;
      this.swapped = false;
    }
    if (this.flip >= 0) {
      this.flip += dt / 0.23;
      if (!this.swapped && this.flip >= 0.5) {
        if (Doll.budget > 0 && this.wanted) {
          Doll.budget--;
          this.dress(this.wanted);
          this.wanted = null;
          this.swapped = true;
          this.onSwap?.();
        } else this.flip = 0.5;
      }
      const k = this.flip;
      this.card.rotation.y = k < 0.5 ? ease.inCubic(k * 2) * HALF_PI : -HALF_PI * (1 - ease.outBack(clamp(k * 2 - 1, 0, 1)));
      if (k >= 1) {
        this.flip = -1;
        this.card.rotation.y = 0;
      }
    }

    if (this.flat) {
      this.film += dt;
      if (this.film >= 1 / FILM) {
        this.fig.beat = beat;
        this.fig.update(this.film);
        this.film = 0;
        this.card.rotation.z = (Math.random() - 0.5) * 0.02;
      }
    } else {
      this.fig.beat = beat;
      this.fig.update(dt);
      this.card.rotation.z = 0;
    }
    if (this.airK < 1.5 && (this.air > 0 || this.airK > 0.01)) this.edge();
  }

  dispose(): void {
    this.root.removeFromParent();
    this.fig.dispose();
  }
}

// ───────────────────────────── controllers ─────────────────────────────

const PAD_COLORS = ['#f4f1ff', '#33305a', '#ff6fa8', '#8fe05a'];

const padShape = (k: number) => (s: THREE.Shape): void => {
  const p = (x: number, y: number): [number, number] => [x * k, y * k + (k - 1) * 0.3];
  s.moveTo(...p(-0.95, 0.72));
  s.lineTo(...p(0.95, 0.72));
  s.bezierCurveTo(...p(1.45, 0.84), ...p(1.72, 0.42), ...p(1.86, -0.25));
  s.bezierCurveTo(...p(2.02, -1.08), ...p(1.76, -1.46), ...p(1.38, -1.3));
  s.bezierCurveTo(...p(1.02, -1.14), ...p(0.98, -0.62), ...p(0.62, -0.58));
  s.lineTo(...p(-0.62, -0.58));
  s.bezierCurveTo(...p(-0.98, -0.62), ...p(-1.02, -1.14), ...p(-1.38, -1.3));
  s.bezierCurveTo(...p(-1.76, -1.46), ...p(-2.02, -1.08), ...p(-1.86, -0.25));
  s.bezierCurveTo(...p(-1.72, 0.42), ...p(-1.45, 0.84), ...p(-0.95, 0.72));
};
export const box = (w: number, h: number, r: number) => (s: THREE.Shape): void => {
  const x = w / 2;
  const y = h / 2;
  s.moveTo(-x + r, -y);
  s.lineTo(x - r, -y);
  s.absarc(x - r, -y + r, r, -HALF_PI, 0, false);
  s.lineTo(x, y - r);
  s.absarc(x - r, y - r, r, 0, HALF_PI, false);
  s.lineTo(-x + r, y);
  s.absarc(-x + r, y - r, r, HALF_PI, Math.PI, false);
  s.lineTo(-x, -y + r);
  s.absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5, false);
};
const disc = (r: number) => (s: THREE.Shape): void => void s.absarc(0, 0, r, 0, Math.PI * 2, false);

/** What stands for a controller: a pad, a phone, or a team's keys on the keyboard. */
export type PadLook = 'pad' | 'nintendo' | 'phone' | 'keys';

/** A controller cut out of card. It hangs on a string and does whatever the real one does. */
export class PaperPad {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private sticks: { o: THREE.Object3D; x: number; y: number; k: number }[] = [];
  private buttons: { o: THREE.Object3D; i: number[]; v: number }[] = [];
  private readonly tick: THREE.Mesh;
  team: TeamId | null = null;
  ready = false;
  /** Where it should hang. */
  readonly to = new THREE.Vector2(0, 4);
  private readonly at = new THREE.Vector2(0, 14);
  private readonly v = new THREE.Vector2();
  private swing = 0;
  private swingV = 0;
  private hop = 0;
  private tickK = 0;
  gone = false;

  constructor(
    theatre: Theatre,
    readonly pad: number,
    look: PadLook,
    n: number,
  ) {
    const put = (o: THREE.Object3D, x: number, y: number, z: number) => {
      o.position.set(x, y, z);
      this.body.add(o);
      return o;
    };
    const col = PAD_COLORS[n % PAD_COLORS.length];
    const dark = col === '#33305a';
    if (look === 'pad' || look === 'nintendo') {
      put(theatre.sheet(padShape(1.09), '#ffffff', 0.07), 0, 0, -0.08);
      put(theatre.sheet(padShape(1), col, 0.1), 0, 0, 0);
      const well = dark ? '#4a4678' : '#cfc8ea';
      for (const [k, x, y] of [[0, -1.06, 0.2], [1, 0.48, -0.2]] as const) {
        put(theatre.sheet(disc(0.36), well, 0.03), x, y, 0.1);
        const o = put(theatre.sheet(disc(0.25), dark ? '#fbf7ff' : '#4a4470', 0.12), x, y, 0.14);
        this.sticks.push({ o, x, y, k });
      }
      const cross = theatre.sheet((s) => {
        const a = 0.1;
        const b = 0.29;
        s.moveTo(-a, -b); s.lineTo(a, -b); s.lineTo(a, -a); s.lineTo(b, -a); s.lineTo(b, a); s.lineTo(a, a); s.lineTo(a, b); s.lineTo(-a, b); s.lineTo(-a, a); s.lineTo(-b, a); s.lineTo(-b, -a); s.lineTo(-a, -a); s.closePath();
      }, dark ? '#fbf7ff' : '#4a4470', 0.08);
      put(cross, -0.48, -0.2, 0.1);
      this.buttons.push({ o: cross, i: [12, 13, 14, 15], v: 0 });
      // (the green one is A, and on a Nintendo controller it's the one on the right)
      const at = look === 'nintendo' ? [1, 0, 3, 2] : [0, 1, 2, 3];
      const colours = ['#2fd15a', '#ff4b4b', '#2f9bff', '#ffc928'];
      for (const [i, x, y] of [[0, 1.06, -0.06], [1, 1.32, 0.2], [2, 0.8, 0.2], [3, 1.06, 0.46]] as const) {
        const c = colours[at[i]];
        const b = put(theatre.sheet(disc(0.14), c, 0.09, { emissive: c, k: 0.25 }), x, y, 0.1);
        this.buttons.push({ o: b, i: [i], v: 0 });
      }
      for (const [i, j, x] of [[4, 6, -1.18], [5, 7, 1.18]] as const) {
        const b = put(theatre.sheet(box(0.8, 0.24, 0.1), dark ? '#5a55a0' : '#a79bd8', 0.08), x, 0.82, -0.05);
        this.buttons.push({ o: b, i: [i, j], v: 0 });
      }
    } else if (look === 'phone') {
      put(theatre.sheet(box(3.0, 1.62, 0.3), '#ffffff', 0.07), 0, 0, -0.08);
      put(theatre.sheet(box(2.8, 1.42, 0.24), '#24223c', 0.1), 0, 0, 0);
      put(theatre.sheet(box(2.36, 1.2, 0.1), '#7fd6ff', 0.02, { emissive: '#3aa8ff', k: 0.4 }), 0, 0, 0.1);
      const o = put(theatre.sheet(disc(0.26), '#ffffff', 0.08), -0.7, 0, 0.13);
      this.sticks.push({ o, x: -0.7, y: 0, k: 0 });
      this.buttons.push({ o: put(theatre.sheet(disc(0.26), '#2fd15a', 0.08), 0.72, -0.1, 0.13), i: [0], v: 0 });
    } else {
      put(theatre.sheet(box(3.6, 1.7, 0.2), '#ffffff', 0.07), 0, 0, -0.08);
      put(theatre.sheet(box(3.4, 1.5, 0.16), '#55507f', 0.1), 0, 0, 0);
      for (let r = 0; r < 3; r++) {
        for (let c = 0; c < 7; c++) {
          const b = put(theatre.sheet(box(0.38, 0.36, 0.06), (r + c) % 5 === 0 ? '#ffd23f' : '#f6f2ff', 0.07), (c - 3) * 0.45, (1 - r) * 0.44, 0.1);
          this.buttons.push({ o: b, i: [], v: 0 });
        }
      }
    }
    this.tick = theatre.sheet((s) => {
      s.moveTo(-0.62, 0.02); s.lineTo(-0.32, 0.32); s.lineTo(-0.1, 0.08); s.lineTo(0.5, 0.7); s.lineTo(0.8, 0.4); s.lineTo(-0.1, -0.52); s.closePath();
    }, '#38d667', 0.1, { emissive: '#1fae4a', k: 0.35 });
    put(this.tick, 1.5, 0.95, 0.24);
    this.tick.scale.setScalar(0.001);
    for (const x of [-0.9, 0.9]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 16, 5).translate(0, 8, 0), theatre.string);
      put(s, x, 0.8, -0.04);
    }
    this.root.add(this.body);
    this.root.traverse((o) => void (o.castShadow = o.receiveShadow = true));
  }

  jump(): void {
    this.hop = 1;
    this.swingV += (Math.random() - 0.5) * 3;
  }
  /** No, not there. */
  refuse(dir: number): void {
    this.v.x += dir * 14;
    this.swingV -= dir * 3;
  }

  update(dt: number, gp: PadLike | undefined): void {
    const h = Math.min(dt, 1 / 30);
    const k = this.gone ? 14 : this.to.y;
    this.v.x += ((this.to.x - this.at.x) * 60 - this.v.x * 9) * h;
    this.v.y += ((k - this.at.y) * 60 - this.v.y * 9) * h;
    this.at.addScaledVector(this.v, h);
    this.swingV += (-this.swing * 40 - this.swingV * 2.6 - this.v.x * 0.55) * h;
    this.swing += this.swingV * h;
    this.hop = Math.max(0, this.hop - dt * 2.4);
    const ax = gp?.axes ?? [];
    this.root.position.set(this.at.x, this.at.y + Math.sin(this.hop * Math.PI) * 0.8, 2.2);
    this.body.rotation.set((ax[1] ?? 0) * 0.16, (ax[0] ?? 0) * 0.3, this.swing + Math.sin(this.hop * Math.PI * 2) * 0.16);
    for (const s of this.sticks) {
      s.o.position.x = s.x + (ax[s.k * 2] ?? 0) * 0.15;
      s.o.position.y = s.y - (ax[s.k * 2 + 1] ?? 0) * 0.15;
    }
    for (const b of this.buttons) {
      const on = b.i.some((i) => gp?.buttons[i]?.pressed);
      b.v += ((on ? 1 : 0) - b.v) * Math.min(1, dt * 30);
      b.o.scale.set(1 + b.v * 0.35, 1 + b.v * 0.35, 1 - b.v * 0.5);
    }
    const t = this.ready ? 1 : 0;
    this.tickK = t ? Math.min(1, this.tickK + dt * 3) : Math.max(0, this.tickK - dt * 6);
    this.tick.scale.setScalar(Math.max(0.001, t ? ease.outBack(this.tickK) : this.tickK));
  }

  get away(): boolean {
    return this.gone && this.at.y > 12.5;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}

// ───────────────────────────── signs ─────────────────────────────

/** A painted sign on two strings. `y` = how far down it hangs (its middle). */
export class Sign {
  readonly root = new THREE.Group();
  y = 13;
  x = 0;
  private yK = 13;
  private v = 0;
  private swing = 0;
  private swingV = 0;
  private xK = 0;
  readonly width: number;

  constructor(theatre: Theatre, text: string, color: string, height = 1.7) {
    const c = textCanvas(text, { size: 150, color: '#ffffff', padding: 30 });
    const w = (this.width = Math.max(3.6, (height * 0.86 * c.width) / c.height + 0.9));
    const back = theatre.sheet(box(w + 0.34, height + 0.34, 0.4), '#ffffff', 0.08);
    back.position.z = -0.1;
    const front = theatre.sheet(box(w, height, 0.3), color, 0.1);
    const tw = (height * 0.86 * c.width) / c.height;
    const label = new THREE.Mesh(new THREE.PlaneGeometry(tw, height * 0.86), new THREE.MeshStandardMaterial({ map: canvasTexture(c), transparent: true, roughness: 0.9, depthWrite: false }));
    label.position.z = 0.12;
    label.userData.noShadow = true;
    for (const x of [-w * 0.36, w * 0.36]) {
      const s = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 14, 5).translate(0, 7, 0), theatre.string);
      s.position.set(x, height / 2, 0);
      this.root.add(s);
    }
    this.root.add(back, front, label);
    for (const o of [back, front]) o.castShadow = o.receiveShadow = true;
    this.root.position.set(0, this.yK, 1.2);
  }

  update(dt: number): void {
    const h = Math.min(dt, 1 / 30);
    this.v += ((this.y - this.yK) * 70 - this.v * 9) * h;
    this.yK += this.v * h;
    const dx = this.x - this.xK;
    this.xK += dx * Math.min(1, dt * 5);
    this.swingV += (-this.swing * 30 - this.swingV * 1.8 + dx * 0.6 + this.v * 0.02) * h;
    this.swing += this.swingV * h;
    this.root.position.x = this.xK;
    this.root.position.y = this.yK;
    this.root.rotation.z = this.swing * 0.35;
    this.root.visible = this.yK < 12.4;
  }
  nudge(v = 1.4): void {
    this.swingV += v;
  }
}

// ───────────────────────────── the pumps ─────────────────────────────

/** A foot pump with a handle and a gauge – the first thing on the stage that isn't made of paper. */
export class AirPump {
  readonly root = new THREE.Group();
  private readonly handle = new THREE.Group();
  private readonly needle: THREE.Object3D;
  private push = 0;
  /** 0–1, for the gauge. */
  level = 0;
  private shown = 0;
  /** 0 = under the floor, 1 = up. */
  rise = 0;
  private riseK = 0;
  private t = 0;

  constructor(color: string) {
    const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.28, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12 });
    const steel = new THREE.MeshStandardMaterial({ color: '#dfe5f2', metalness: 0.95, roughness: 0.2, envMapIntensity: 1.6 });
    const gold = new THREE.MeshStandardMaterial({ color: '#ffc94a', metalness: 0.9, roughness: 0.25, envMapIntensity: 1.5 });
    const rubber = new THREE.MeshStandardMaterial({ color: '#26222f', roughness: 0.7 });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.root) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    add(lathe([[0, 0], [1.12, 0], [1.16, 0.05], [1.12, 0.14], [0.62, 0.24], [0.5, 0.34], [0, 0.34]], 40), paint);
    add(lathe([[0.4, 0.3], [0.42, 0.34], [0.42, 2.2], [0.4, 2.26], [0, 2.26]], 36), paint);
    for (const y of [0.5, 1.2, 2.1]) add(new THREE.TorusGeometry(0.43, 0.05, 10, 40).rotateX(HALF_PI).translate(0, y, 0), gold);
    add(lathe([[0.46, 2.2], [0.5, 2.26], [0.5, 2.42], [0.3, 2.54], [0.12, 2.56]], 36), gold);
    // the handle
    add(new THREE.CylinderGeometry(0.085, 0.085, 2.1, 16).translate(0, -1.05, 0), steel, this.handle);
    add(new THREE.CapsuleGeometry(0.1, 1.3, 6, 14).rotateZ(HALF_PI), steel, this.handle);
    for (const s of [-1, 1]) add(new THREE.CapsuleGeometry(0.17, 0.42, 6, 16).rotateZ(HALF_PI).translate(s * 0.62, 0, 0), rubber, this.handle);
    this.root.add(this.handle);
    // the gauge
    const face = canvasTex(256, 256, (g, w) => {
      const c = w / 2;
      g.fillStyle = '#fffdf6';
      g.fillRect(0, 0, w, w);
      const arc = (a: number, b: number, col: string) => {
        g.strokeStyle = col;
        g.lineWidth = 26;
        g.beginPath();
        g.arc(c, c, 92, a, b);
        g.stroke();
      };
      const A = Math.PI * 0.75;
      const L = Math.PI * 1.5;
      arc(A, A + L * 0.4, '#4aa8ff');
      arc(A + L * 0.4, A + L * 0.75, '#39d16a');
      arc(A + L * 0.75, A + L, '#ff4b5c');
      g.fillStyle = '#2b2540';
      g.font = '700 38px Fredoka, sans-serif';
      g.textAlign = 'center';
      g.fillText('LUFT', c, c + 78);
    });
    const rim = add(new THREE.CylinderGeometry(0.74, 0.74, 0.2, 44).rotateX(HALF_PI).translate(0, 1.32, 0.52), gold);
    rim.castShadow = true;
    const dial = new THREE.Mesh(new THREE.CircleGeometry(0.66, 44), new THREE.MeshStandardMaterial({ map: face, roughness: 0.4 }));
    dial.position.set(0, 1.32, 0.625);
    this.root.add(dial);
    this.needle = new THREE.Group();
    this.needle.position.set(0, 1.32, 0.66);
    add(new THREE.BoxGeometry(0.06, 0.5, 0.03).translate(0, 0.2, 0), new THREE.MeshStandardMaterial({ color: '#e0203a', roughness: 0.4 }), this.needle);
    add(new THREE.SphereGeometry(0.08, 14, 10), gold, this.needle);
    this.root.add(this.needle);
    this.root.position.y = -5;
  }

  stroke(): void {
    this.push = 1;
  }

  update(dt: number): void {
    this.t += dt;
    this.riseK += (this.rise - this.riseK) * Math.min(1, dt * 7);
    this.root.position.y = -5 * (1 - this.riseK);
    this.root.visible = this.riseK > 0.02;
    this.push = Math.max(0, this.push - dt * 6);
    const down = Math.sin(this.push * Math.PI);
    this.handle.position.y = 4.3 - down * 1.5;
    this.shown += (this.level - this.shown) * Math.min(1, dt * 8);
    const shake = this.shown > 0.75 ? Math.sin(this.t * 60) * 0.05 : 0;
    this.needle.rotation.z = Math.PI * 0.75 - clamp(this.shown, 0, 1.06) * Math.PI * 1.5 + shake;
    this.root.scale.set(1 + down * 0.03, 1 - down * 0.02, 1 + down * 0.03);
    this.root.rotation.z = shake * 0.12;
  }
}

/** A rubber hose with lumps of air running through it. */
export class Hose {
  readonly mesh: THREE.Mesh;
  private readonly pulses = { value: [-1, -1, -1, -1] };
  private next = 0;
  /** Called when a lump of air gets there. */
  onAir: (() => void) | null = null;

  constructor(points: THREE.Vector3[], color: string) {
    const m = new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.62), roughness: 0.42 });
    m.onBeforeCompile = (s) => {
      s.uniforms.uPulse = this.pulses;
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\nuniform float uPulse[4];')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nfor (int i = 0; i < 4; i++) { float q = (uv.x - uPulse[i]) * 13.0; transformed += normal * 0.2 * exp(-q * q); }');
    };
    m.defines = { USE_UV: '' };
    const g = new THREE.TubeGeometry(new THREE.CatmullRomCurve3(points, false, 'catmullrom', 0.6), 90, 0.105, 12, false);
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.castShadow = this.mesh.receiveShadow = true;
  }

  blow(): void {
    this.pulses.value[this.next] = 0;
    this.next = (this.next + 1) % 4;
  }

  update(dt: number): void {
    const p = this.pulses.value;
    for (let i = 0; i < 4; i++) {
      if (p[i] < 0) continue;
      p[i] += dt * 2.7;
      if (p[i] >= 1) {
        p[i] = -1;
        this.onAir?.();
      }
    }
  }
}

// ───────────────────────────── the gramophone ─────────────────────────────

/** Plays the music. As flat as everything else, until it gets some air. */
export class Gramophone {
  readonly root = new THREE.Group();
  private readonly squash = new THREE.Group();
  private readonly horn = new THREE.Group();
  private readonly plate: THREE.Object3D;
  air = 0;
  private airK = 0;
  private airV = 0;
  private film = 0;

  constructor(theatre: Theatre) {
    const wood = new THREE.MeshStandardMaterial({ color: '#8a4b2a', roughness: 0.55 });
    const gold = new THREE.MeshStandardMaterial({ color: '#ffbf3a', metalness: 0.55, roughness: 0.34, side: THREE.DoubleSide });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, to: THREE.Object3D = this.squash) => {
      const o = new THREE.Mesh(g, m);
      o.castShadow = o.receiveShadow = true;
      to.add(o);
      return o;
    };
    add(new THREE.BoxGeometry(2.2, 0.8, 1.9).translate(0, 0.4, 0), wood);
    add(merge(new THREE.BoxGeometry(2.42, 0.13, 2.1).translate(0, 0.06, 0), new THREE.BoxGeometry(2.42, 0.13, 2.1).translate(0, 0.8, 0)), new THREE.MeshStandardMaterial({ color: '#b36a3c', roughness: 0.5 }));
    const badge = theatre.sheet((s) => star(s, 0.26), '#ffd23f', 0.04);
    badge.position.set(0, 0.42, 0.96);
    this.squash.add(badge);
    this.plate = new THREE.Group();
    add(new THREE.CylinderGeometry(0.82, 0.82, 0.05, 40), new THREE.MeshStandardMaterial({ color: '#1d1826', roughness: 0.25 }), this.plate);
    add(new THREE.CylinderGeometry(0.28, 0.28, 0.06, 28), new THREE.MeshStandardMaterial({ color: '#ff5a6a', roughness: 0.6 }), this.plate);
    add(new THREE.BoxGeometry(0.12, 0.07, 0.3).translate(0, 0, 0.12), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), this.plate);
    this.plate.position.y = 0.9;
    this.squash.add(this.plate);
    add(lathe([[0.07, 0], [0.09, 0.5], [0.15, 1.0], [0.3, 1.45], [0.62, 1.8], [1.12, 2.02], [1.2, 2.02]], 40), gold, this.horn);
    this.horn.position.set(-0.75, 0.95, -0.5);
    this.horn.rotation.set(0.75, 0, -0.42);
    this.squash.add(this.horn);
    this.root.add(this.squash);
  }

  update(dt: number, beat: number): void {
    const h = Math.min(dt, 1 / 30);
    this.airV += ((this.air - this.airK) * 150 - this.airV * 8) * h;
    this.airK += this.airV * h;
    this.squash.scale.z = FLAT + (1 - FLAT) * Math.max(0, this.airK);
    this.film += dt;
    if (this.airK < 0.5 && this.film < 1 / FILM) return;
    this.plate.rotation.y -= this.film * 4.2;
    this.film = 0;
    this.horn.scale.setScalar(1 + beat * 0.07);
    this.horn.rotation.z = -0.42 + beat * 0.05;
  }
}
