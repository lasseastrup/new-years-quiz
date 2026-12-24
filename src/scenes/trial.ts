import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { RET_TEKST as T } from '../content/holdene.ts';
import { canvasTexture, textCanvas } from '../engine/textures.ts';
import { clamp, ease as E, lerp } from '../engine/util.ts';
import { star } from '../figures/shapes.ts';
import { merge } from '../games/kit.ts';
import { box, type Doll } from './paper.ts';
import type { Draw, Theatre } from './theatre.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What it takes to hold a trial in a paper theatre (scenes/fairplay.ts): a
//  balance big enough for two teams, a pulpit with a judge in a wig, a book of
//  accounts, a sea on rails, and a lever nobody should know about.
//
//  The balance is a real one, more or less: the beam swings, the pans follow,
//  and whoever stands in a pan that stops too suddenly goes on alone.
// ─────────────────────────────────────────────────────────────────────────────

const GOLD = '#f2b632';
const GOLD_DARK = '#c98a1c';
const CREAM = '#fffaf0';
/** Paper moves like a puppet film: this many pictures a second. */
const FILM = 12;
const S = Math.sin;

const rect = (w: number, h: number, y = 0): Draw => (s) => {
  s.moveTo(-w / 2, y);
  s.lineTo(w / 2, y);
  s.lineTo(w / 2, y + h);
  s.lineTo(-w / 2, y + h);
  s.closePath();
};
const poly = (...pts: [number, number][]): Draw => (s) => {
  pts.forEach(([x, y], i) => (i ? s.lineTo(x, y) : s.moveTo(x, y)));
  s.closePath();
};
const disc = (r: number): Draw => (s) => void s.absarc(0, 0, r, 0, Math.PI * 2, false);

/** Everything that is made of card throws a shadow. */
const solid = <O extends THREE.Object3D>(o: O): O => {
  o.traverse((c) => {
    if ((c as THREE.Mesh).isMesh && !c.userData.noShadow) c.castShadow = c.receiveShadow = true;
  });
  return o;
};
const put = <O extends THREE.Object3D>(o: O, x: number, y: number, z: number, to: THREE.Object3D): O => {
  o.position.set(x, y, z);
  to.add(o);
  return o;
};

/** Printed on card. */
function print(c: HTMLCanvasElement, w: number, h: number): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial> {
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: canvasTexture(c), transparent: true, roughness: 0.9, depthWrite: false }));
  m.userData.noShadow = true;
  return m;
}
/** A word, `h` high (and never wider than `most`). */
function label(text: string, h: number, color: string, most = 99): THREE.Mesh {
  const c = textCanvas(text, { size: 150, color, padding: 30 });
  const w = (h * c.width) / c.height;
  const k = Math.min(1, most / w);
  return print(c, w * k, h * k);
}
/** Something straight from one place to another. */
function rod(a: THREE.Vector3, b: THREE.Vector3, r: number): THREE.BufferGeometry {
  const d = b.clone().sub(a);
  const g = new THREE.CylinderGeometry(r, r, d.length(), 6);
  g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.normalize()));
  return g.translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const sheet2d = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d')!];
};

// ───────────────────────────── the balance ─────────────────────────────

/** How high the beam turns, from there to where a pan hangs, and from there down to it. */
const HUB = 6.3;
export const ARM = 6.5;
const DROP = 3.95;
/** How deep a pan is. */
const DEEP = 0.7;
/** The angle at which one pan stands on the floor. */
const MOST = Math.asin((HUB - DROP - DEEP) / ARM);
/** Half the width of a pan. */
const HALF = 3.05;
/** How far in front of the pulpit's middle all of it hangs. */
export const FRONT = 0.95;

/** Somebody in a pan. */
export interface Rider {
  doll: Doll;
  /** Place in the pan (`base`: on top of something that's in it). */
  x: number;
  z: number;
  base: number;
  y: number;
  v: number;
  spin: number;
  spinV: number;
  /** Which way they face. */
  turn: number;
}
export interface Pan {
  team: TeamId;
  /** −1 = to the left. */
  side: -1 | 1;
  root: THREE.Group;
  y: number;
  v: number;
  riders: Rider[];
}

export class Balance {
  readonly root = new THREE.Group();
  readonly pans: Record<TeamId, Pan>;
  /** What it leans towards: 1 = the children's side is on the floor, −1 = the grown-ups' … */
  to = 0;
  lean = 0;
  /** How high above its place it hangs. */
  up = 0;
  /** It's being carried: nobody can fall behind. */
  carried = false;
  stiff = 26;
  damp = 2.6;
  private v = 0;
  private t = 0;
  private readonly beam = new THREE.Group();
  /** A pan hits the floor, or somebody lands. */
  onFloor: ((pan: Pan, hard: number) => void) | null = null;
  onLand: ((r: Rider, hard: number) => void) | null = null;

  constructor(private readonly theatre: Theatre, dolls: Doll[]) {
    const { root, beam } = this;
    root.position.z = FRONT;
    // it hangs from the ceiling, so it can be taken up again
    const yoke = theatre.sheet(rect(6.3, 0.24, -0.12), GOLD_DARK, 0.1);
    put(yoke, 0, HUB, -0.16, root);
    root.add(new THREE.Mesh(merge(rod(V(-3.0, HUB, -0.1), V(-3.0, HUB + 26, -0.1), 0.045), rod(V(3.0, HUB, -0.1), V(3.0, HUB + 26, -0.1), 0.045)), theatre.string));

    // (everything about it is behind the figures: nothing hangs in front of a face)
    beam.position.set(0, HUB, -0.36);
    root.add(beam);
    beam.add(
      theatre.sheet((s) => {
        s.moveTo(-ARM - 0.4, -0.14);
        s.quadraticCurveTo(-ARM * 0.5, -0.28, 0, -0.38);
        s.quadraticCurveTo(ARM * 0.5, -0.28, ARM + 0.4, -0.14);
        s.lineTo(ARM + 0.4, 0.14);
        s.quadraticCurveTo(ARM * 0.5, 0.18, 0, 0.36);
        s.quadraticCurveTo(-ARM * 0.5, 0.18, -ARM - 0.4, 0.14);
        s.closePath();
      }, GOLD, 0.16),
    );
    // the needle shows how fair it is
    put(theatre.sheet(poly([-0.17, -0.3], [0.17, -0.3], [0, -2.25]), '#e23b57', 0.08), 0, 0, 0.2, beam);
    put(theatre.sheet(disc(0.62), CREAM, 0.1), 0, 0, 0.3, beam);
    put(theatre.sheet((s) => star(s, 0.52, 0.5, 5), '#ff5a4a', 0.1), 0, 0, 0.42, beam);
    for (const s of [-1, 1]) {
      put(theatre.sheet(disc(0.34), CREAM, 0.08), s * ARM, 0, 0.18, beam);
      put(theatre.sheet(disc(0.2), '#ff5a4a', 0.08), s * ARM, 0, 0.28, beam);
    }
    solid(root);
    const pan = (team: TeamId): Pan => {
      const mine = dolls.filter((d) => d.team === team);
      const gap = Math.min(1.52, (HALF * 2 - 1.6) / Math.max(1, mine.length - 1));
      const g = this.dish(team);
      root.add(g);
      return {
        team,
        side: team === 'kids' ? -1 : 1,
        root: g,
        y: 0,
        v: 0,
        riders: mine.map((doll, i) => ({ doll, x: (i - (mine.length - 1) / 2) * gap, z: i % 2 ? 0.02 : 0.36, base: 0, y: 0, v: 0, spin: 0, spinV: 0, turn: 0 })),
      };
    };
    this.pans = { kids: pan('kids'), adults: pan('adults') };
    this.settle();
  }

  private dish(team: TeamId): THREE.Group {
    const { theatre } = this;
    const g = new THREE.Group();
    const col = CONFIG.teams[team].color;
    const dark = `#${new THREE.Color(col).multiplyScalar(0.55).getHexString()}`;
    const bowl: Draw = (s) => {
      s.moveTo(-HALF, 0.4);
      s.lineTo(HALF, 0.4);
      s.bezierCurveTo(HALF * 0.92, -DEEP * 0.6, HALF * 0.5, -DEEP, 0, -DEEP);
      s.bezierCurveTo(-HALF * 0.5, -DEEP, -HALF * 0.92, -DEEP * 0.6, -HALF, 0.4);
    };
    put(theatre.sheet(bowl, dark, 0.09), 0, 0, -1.2, g);
    put(theatre.sheet(bowl, col, 0.12), 0, 0, 1.0, g);
    put(theatre.sheet(rect(HALF * 2 + 0.3, 0.24, 0.3), GOLD, 0.1), 0, 0, 1.1, g);
    put(new THREE.Mesh(new THREE.BoxGeometry(HALF * 2 - 0.35, 0.1, 2.2), theatre.mat(dark)), 0, -0.05, -0.05, g);
    put(label(CONFIG.teams[team].name.toUpperCase(), 0.76, '#ffffff', 4.4), 0, -0.17, 1.135, g);
    const top = V(0, DROP, -0.3);
    g.add(new THREE.Mesh(merge(...[-1, 1].map((x) => rod(V(x * (HALF - 0.1), 0.45, -1.12), top, 0.045))), theatre.string));
    return solid(g);
  }

  /** Everybody, in both pans. */
  get riders(): Rider[] {
    return [...this.pans.kids.riders, ...this.pans.adults.riders];
  }

  /** Hangs still (`up`: that high above its place), with everybody in it. */
  settle(up = 0): void {
    this.up = up;
    this.lean = this.to = this.v = 0;
    this.update(0);
    for (const p of [this.pans.kids, this.pans.adults]) for (const r of p.riders) Object.assign(r, { y: p.y, v: 0, spin: 0, spinV: 0, turn: 0, base: 0 });
    this.update(0);
  }

  /** Something heavy lands on a side (`k` = how fast it swings from now on). */
  slam(team: TeamId, k: number): void {
    this.v = this.pans[team].side * -k;
  }
  /** Somebody comes down in their pan. */
  private push(p: Pan, k: number): void {
    this.v -= p.side * k;
  }

  hop(r: Rider, v = 8): boolean {
    const p = this.pans[r.doll.team];
    if (r.y > p.y + r.base + 0.05) return false;
    r.v = Math.max(0, p.v) + v;
    r.y += 0.06;
    return true;
  }

  /** Out of the pan with them, `turns` times round, and down again. */
  toss(r: Rider, v: number, turns: number): void {
    r.v = v;
    r.y += 0.06;
    r.spinV = (turns * Math.PI * 2) / ((2 * v) / 24);
  }

  update(dt: number): void {
    const { pans } = this;
    this.t += dt;
    const steps = Math.max(1, Math.ceil(dt / (1 / 90)));
    const h = dt / steps;
    for (let i = 0; i < steps; i++) {
      this.v += ((this.to - this.lean) * this.stiff - this.v * this.damp) * h;
      this.lean += this.v * h;
      if (Math.abs(this.lean) >= 1) {
        const hard = Math.abs(this.v);
        this.lean = Math.sign(this.lean);
        if (hard > 1.2) this.onFloor?.(this.lean > 0 ? pans.kids : pans.adults, hard);
        this.v *= -0.2;
      }
      const a = this.lean * MOST;
      for (const p of [pans.kids, pans.adults]) {
        const y = this.up + HUB - DROP + p.side * ARM * S(a);
        p.v = h > 0 ? (y - p.y) / h : 0;
        p.y = y;
        for (const r of p.riders) {
          const foot = y + r.base;
          if (this.carried) {
            r.y = foot;
            r.v = p.v;
            continue;
          }
          r.v -= 24 * h;
          r.y += r.v * h;
          r.spin += r.spinV * h;
          if (r.y > foot) continue;
          // (whoever stands there goes where the pan goes, and leaves it when it stops too suddenly)
          const hard = p.v - r.v;
          if (hard > 3.5 && h > 0) {
            this.push(p, Math.min(1.5, hard * 0.05));
            this.onLand?.(r, hard);
          }
          r.y = foot;
          r.v = p.v;
          // (a somersault that didn't quite come round is finished on the feet)
          r.spinV = 0;
          r.spin = Math.atan2(S(r.spin), Math.cos(r.spin)) * Math.exp(-h * 22);
        }
      }
    }
    const a = this.lean * MOST;
    this.root.position.y = this.up;
    this.beam.rotation.z = a;
    for (const p of [pans.kids, pans.adults]) {
      const x = p.side * ARM * Math.cos(a);
      p.root.position.set(x, p.y - this.up, 0);
      p.root.rotation.z = -a * 0.12 + S(this.t * 1.7 + p.side) * 0.006;
      for (const r of p.riders) {
        // (a somersault goes round the belly, not the feet)
        const c = r.doll.size * 1.05;
        r.doll.root.position.set(x + r.x + S(r.spin) * c, r.y + c - Math.cos(r.spin) * c, FRONT + r.z);
        r.doll.root.rotation.y = r.turn;
        r.doll.root.rotation.z = r.spin;
      }
    }
  }
}

// ───────────────────────────── the judge ─────────────────────────────

export type JudgeMood = 'normal' | 'stern' | 'happy' | 'wow' | 'sly' | 'away';

/** How far down the gavel goes. */
const HIT = -0.78;

/** How high the desk is. */
export const DESK = 6.6;

/** Kurt, cut out of card, with a wig. The face is a small drawing that is made again whenever it changes. */
export class Judge {
  readonly root = new THREE.Group();
  mood: JudgeMood = 'normal';
  /** 0 = under the desk, 1 = there he is. */
  rise = 0;
  /** Which way the card is turned. */
  turn = 0;
  private turnK = 0;
  private readonly body = new THREE.Group();
  private readonly head = new THREE.Group();
  private readonly arm = new THREE.Group();
  private readonly face: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private drawn = '';
  private strike = 9;
  private hit = true;
  private film = 0;
  private open = 0;
  private lost = 0;
  private t = 0;
  onBang: (() => void) | null = null;

  constructor(theatre: Theatre) {
    const { root, body, head, arm } = this;
    root.add(body);
    // the robe
    put(theatre.sheet(poly([-1.75, -1.6], [1.75, -1.6], [1.2, 0.95], [0.5, 1.2], [-0.5, 1.2], [-1.2, 0.95]), '#33255c', 0.1), 0, 0, 0, body);
    put(theatre.sheet(poly([-0.5, 1.15], [0.5, 1.15], [0.26, 0.1], [0, -0.1], [-0.26, 0.1]), CREAM, 0.05), 0, 0, 0.11, body);
    put(label('AI', 0.62, '#ff4d8d'), 0, 0.62, 0.17, body);
    // the head
    head.position.set(0, 1.95, 0.06);
    body.add(head);
    put(theatre.sheet(box(2.52, 1.92, 0.58), '#8f9bb8', 0.05), 0, 0, -0.03, head);
    for (const s of [-1, 1]) put(theatre.sheet(box(0.3, 0.74, 0.12), '#9aa6c0', 0.08), s * 1.34, -0.05, -0.02, head);
    put(theatre.sheet(box(2.4, 1.8, 0.54), '#eef2fb', 0.08), 0, 0, 0.02, head);
    const [c, g] = sheet2d(256, 180);
    this.face = g;
    this.tex = canvasTexture(c);
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(1.92, 1.35), new THREE.MeshStandardMaterial({ map: this.tex, emissive: '#ffffff', emissiveMap: this.tex, emissiveIntensity: 1.1, transparent: true, roughness: 0.5, depthWrite: false }));
    screen.userData.noShadow = true;
    put(screen, 0, 0, 0.115, head);
    // the wig: rows of curls
    const curls = new THREE.Group();
    const curl = (x: number, y: number, r: number): void => {
      put(theatre.sheet(disc(r), CREAM, 0.09), x, y, 0.13, curls);
      put(theatre.sheet((s) => {
        s.absarc(0, 0, r * 0.62, 0, Math.PI * 2, false);
        const hole = new THREE.Path();
        hole.absarc(0, 0, r * 0.4, 0, Math.PI * 2, true);
        s.holes.push(hole);
      }, '#e2d6c0', 0.03), x, y, 0.225, curls);
    };
    for (const [i, x] of [-1.02, -0.52, 0, 0.52, 1.02].entries()) curl(x, 0.98 + [0, 0.14, 0.2, 0.14, 0][i], 0.36);
    for (const s of [-1, 1]) for (let k = 0; k < 4; k++) curl(s * (1.4 + (k % 2) * 0.05), 0.6 - k * 0.56, 0.35);
    head.add(curls);
    // … and the hat on top of it. There are limits
    const hat = new THREE.Group();
    hat.add(theatre.sheet(poly([-0.42, 0], [0.42, 0], [0, 0.98]), '#ff5a4a', 0.08));
    put(theatre.sheet(poly([-0.3, 0.3], [0.3, 0.3], [0.2, 0.52], [-0.2, 0.52]), '#ffd23f', 0.03), 0, 0, 0.08, hat);
    put(theatre.sheet(disc(0.14), '#ffd23f', 0.06), 0, 1.0, 0.03, hat);
    hat.rotation.z = -0.16;
    put(hat, 0.12, 1.36, 0.1, head);

    // an arm with a gavel
    arm.position.set(1.05, 0.62, 0.44);
    put(theatre.sheet(poly([-0.25, -0.3], [0.86, -0.24], [0.86, 0.24], [-0.25, 0.34]), '#4a3a86', 0.08), 0, 0, 0, arm);
    put(theatre.sheet(rect(0.2, 0.56, -0.28), CREAM, 0.1), 0.92, 0, 0, arm);
    put(theatre.sheet(rect(0.15, 1.75), '#8a5a3a', 0.08), 1.14, -0.25, 0.02, arm);
    put(theatre.sheet(disc(0.27), '#eef2fb', 0.1), 1.16, 0.04, 0.06, arm);
    put(theatre.sheet(box(1.25, 0.66, 0.12), '#a96a3c', 0.14), 1.14, 1.62, 0, arm);
    for (const s of [-1, 1]) put(theatre.sheet(rect(0.12, 0.7, -0.35), GOLD, 0.16), 1.14 + s * 0.42, 1.62, 0.01, arm);
    body.add(arm);
    solid(root);
    root.scale.setScalar(0.94);
    this.draw();
  }

  /** Knock! */
  bang(): void {
    this.strike = 0;
    this.hit = false;
  }

  private draw(): void {
    const { mood } = this;
    const look = mood === 'away' || mood === 'sly' ? 1 : 0;
    const lid = S(this.t * 1.1) > 0.985 ? 1 : 0;
    const key = [mood, this.open.toFixed(1), lid].join();
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.face;
    g.clearRect(0, 0, 256, 180);
    g.shadowBlur = 0;
    g.fillStyle = '#0b1530';
    g.beginPath();
    g.roundRect(4, 4, 248, 172, 46);
    g.fill();
    g.fillStyle = g.strokeStyle = '#3df5ff';
    g.shadowColor = '#3df5ff';
    g.shadowBlur = 12;
    g.lineWidth = 11;
    g.lineCap = 'round';
    for (const s of [-1, 1]) {
      const x = 128 + s * 40 + look * 20;
      g.beginPath();
      if (mood === 'happy') {
        g.arc(x, 84, 20, Math.PI * 1.12, Math.PI * 1.88);
        g.stroke();
      } else {
        g.ellipse(x, 74 - look * 6, mood === 'wow' ? 21 : 17, lid ? 3 : mood === 'wow' ? 29 : mood === 'sly' ? 11 : 22, 0, 0, Math.PI * 2);
        g.fill();
      }
      if (mood === 'stern') {
        g.beginPath();
        g.moveTo(x + s * 26, 34);
        g.lineTo(x - s * 20, 48);
        g.stroke();
      }
    }
    g.beginPath();
    if (this.open > 0.05 || mood === 'wow') {
      g.ellipse(128 + look * 14, 134, mood === 'wow' ? 14 : 24, 4 + 17 * Math.max(this.open, mood === 'wow' ? 0.7 : 0), 0, 0, Math.PI * 2);
      g.fill();
    } else if (mood === 'away') {
      // (whistling)
      g.arc(146, 136, 7, 0, Math.PI * 2);
      g.stroke();
    } else if (mood === 'stern') {
      g.moveTo(106, 138);
      g.lineTo(150, 138);
      g.stroke();
    } else {
      g.arc(128 + look * 14, 112, 32, Math.PI * (mood === 'sly' ? 0.12 : 0.2), Math.PI * (mood === 'sly' ? 0.55 : 0.8));
      g.stroke();
    }
    this.tex.needsUpdate = true;
  }

  /** `mouth` 0–1 as one hears it, or nothing at all (then he just moves it while he speaks). */
  update(dt: number, speaking: boolean, mouth: number): void {
    this.t += dt;
    this.strike += dt;
    // up, and down on the block
    const t = this.strike;
    const a = t < 0.16 ? lerp(0, 0.62, E.outCubic(t / 0.16)) : t < 0.25 ? lerp(0.62, HIT, E.inQuad((t - 0.16) / 0.09)) : lerp(HIT, 0, E.inOutCubic(clamp((t - 0.34) / 0.3, 0, 1)));
    this.arm.rotation.z = a;
    if (!this.hit && t >= 0.25) {
      this.hit = true;
      this.onBang?.();
    }
    this.film += dt;
    if (this.film < 1 / FILM) return;
    this.film %= 1 / FILM;
    this.open = !speaking ? 0 : mouth > 0.02 ? clamp(mouth * 1.5, 0, 1) : Math.random() < 0.25 ? 0 : 0.3 + Math.random() * 0.7;
    this.lost = speaking ? 1 : this.lost * 0.7;
    this.turnK += (this.turn - this.turnK) * 0.42;
    this.root.rotation.y = this.turnK;
    this.body.position.y = -3.6 * (1 - E.outBack(clamp(this.rise, 0, 1)));
    this.body.visible = this.rise > 0.01;
    this.body.rotation.z = S(this.t * 2.1) * 0.012 + (Math.random() - 0.5) * 0.012;
    this.head.rotation.z = S(this.t * 5.3) * 0.045 * this.lost + (Math.random() - 0.5) * 0.02;
    this.head.position.y = 1.95 + Math.abs(S(this.t * 6.1)) * 0.06 * this.lost;
    this.draw();
  }
}

/** Where the gavel lands. */
export const GAVEL = new THREE.Vector3(2.72, DESK + 0.08, -0.1);

/** The pulpit he stands behind, with a scale for the needle. */
export function pulpit(theatre: Theatre): THREE.Group {
  const g = new THREE.Group();
  put(new THREE.Mesh(new THREE.BoxGeometry(3.7, DESK - 0.2, 1.4), theatre.mat('#46278f')), 0, (DESK - 0.2) / 2, -0.4, g);
  put(theatre.sheet(poly([-2.35, 0], [2.35, 0], [1.95, DESK - 0.2], [-1.95, DESK - 0.2]), '#5a35b0', 0.12), 0, 0, 0.3, g);
  put(theatre.sheet(poly([-1.95, 0.3], [1.95, 0.3], [1.74, 2.35], [-1.74, 2.35]), '#7a52d6', 0.06), 0, 0, 0.42, g);
  put(label('§', 2.1, GOLD), 0, 1.3, 0.5, g);
  put(theatre.sheet(rect(6.5, 0.34), '#8a5a3a', 1.8), 0, DESK - 0.34, -1.3, g);
  put(theatre.sheet(rect(6.6, 0.14), GOLD, 0.06), 0, DESK - 0.38, 0.52, g);
  // fair in the middle
  const r = 2.62;
  put(theatre.sheet((s) => {
    s.absarc(0, 0, r, -Math.PI / 2 - 0.5, -Math.PI / 2 + 0.5, false);
    s.absarc(0, 0, r - 0.62, -Math.PI / 2 + 0.5, -Math.PI / 2 - 0.5, true);
    s.closePath();
  }, CREAM, 0.05), 0, HUB, 0.5, g);
  put(theatre.sheet((s) => {
    s.absarc(0, 0, r - 0.06, -Math.PI / 2 - 0.1, -Math.PI / 2 + 0.1, false);
    s.absarc(0, 0, r - 0.56, -Math.PI / 2 + 0.1, -Math.PI / 2 - 0.1, true);
    s.closePath();
  }, '#43c46a', 0.03), 0, HUB, 0.555, g);
  put(new THREE.Mesh(new THREE.CylinderGeometry(0.46, 0.52, 0.16, 28), theatre.mat('#a96a3c')), GAVEL.x, GAVEL.y, GAVEL.z, g);
  return solid(g);
}

// ───────────────────────────── what's brought in ─────────────────────────────

/** Hangs on strings, comes down with a bounce and goes up again. */
export class Hanging {
  readonly root = new THREE.Group();
  y = 15;
  private yK = 15;
  private v = 0;
  private t = Math.random() * 9;
  constructor(private readonly theatre: Theatre, readonly thing: THREE.Object3D, half: number, top: number) {
    thing.visible = true;
    this.root.add(thing);
    this.root.add(new THREE.Mesh(merge(rod(V(-half, top, 0.02), V(-half, top + 22, 0.02), 0.028), rod(V(half, top, 0.02), V(half, top + 22, 0.02), 0.028)), this.theatre.string));
    solid(this.root);
    this.root.visible = false;
  }
  /** There at once. */
  snap(y: number): void {
    this.y = this.yK = y;
    this.v = 0;
    this.root.position.y = y;
  }
  update(dt: number): void {
    const h = Math.min(dt, 1 / 30);
    this.t += dt;
    this.v += ((this.y - this.yK) * 62 - this.v * 9.5) * h;
    this.yK += this.v * h;
    this.root.position.y = this.yK;
    this.root.rotation.z = S(this.t * 1.4) * 0.012 + clamp(this.v * 0.002, -0.05, 0.05);
    this.root.visible = this.yK < 14;
  }
}

/** Who has played how many times. */
export class Ledger {
  readonly root = new THREE.Group();
  private readonly g: CanvasRenderingContext2D;
  private readonly tex: THREE.CanvasTexture;
  private readonly marks: number[];
  private readonly rows: { name: string; color: string }[];
  private readonly step: number;

  constructor(theatre: Theatre, rows: { name: string; color: string }[]) {
    this.rows = [...rows, { name: 'KURT', color: '#7a52f4' }];
    this.marks = this.rows.map(() => 0);
    const [c, g] = sheet2d(900, 860);
    this.g = g;
    this.step = Math.min(92, 700 / this.rows.length);
    this.tex = canvasTexture(c);
    put(theatre.sheet(box(5.7, 5.46, 0.18), '#8a5a3a', 0.1), 0, 0, -0.1, this.root);
    this.root.add(theatre.sheet(box(5.4, 5.16, 0.1), '#e9d8b4', 0.05));
    const page = new THREE.Mesh(new THREE.PlaneGeometry(5.4, 5.16), new THREE.MeshStandardMaterial({ map: this.tex, transparent: true, roughness: 0.95, depthWrite: false }));
    page.userData.noShadow = true;
    put(page, 0, 0, 0.06, this.root);
    this.draw();
  }

  /** How many there are of them, without Kurt. */
  get count(): number {
    return this.rows.length - 1;
  }

  mark(row: number): void {
    this.marks[row]++;
    this.draw();
  }
  clear(): void {
    this.marks.fill(0);
    this.draw();
  }

  private draw(): void {
    const { g, step } = this;
    g.clearRect(0, 0, 900, 860);
    g.fillStyle = '#1c0f45';
    g.font = '700 84px Fredoka';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(T.regnskab, 450, 70);
    g.textAlign = 'left';
    this.rows.forEach((r, i) => {
      const y = 158 + i * step;
      // (his own row isn't written before it's needed)
      if (i === this.rows.length - 1 && !this.marks[i]) return;
      g.strokeStyle = 'rgba(70,40,120,.4)';
      g.lineWidth = 3;
      g.beginPath();
      g.moveTo(40, y + step * 0.46);
      g.lineTo(860, y + step * 0.46);
      g.stroke();
      g.fillStyle = r.color;
      g.beginPath();
      g.arc(66, y, step * 0.24, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = '#1c0f45';
      g.font = `700 ${Math.round(step * 0.68)}px Fredoka`;
      g.fillText(r.name, 104, y + 2, 274);
      // four strokes and one across
      g.strokeStyle = i === this.rows.length - 1 ? '#c2183a' : '#1c0f45';
      g.lineWidth = 11;
      g.lineCap = 'round';
      const [a, b] = [y - step * 0.3, y + step * 0.3];
      for (let k = 0; k < this.marks[i]; k++) {
        const from = 404 + Math.floor(k / 5) * 96;
        const x = from + (k % 5) * 19;
        g.beginPath();
        if (k % 5 === 4) {
          g.moveTo(from - 11, b - 4);
          g.lineTo(from + 67, a + 4);
        } else {
          g.moveTo(x + 3, a);
          g.lineTo(x - 2, b);
        }
        g.stroke();
      }
    });
    this.tex.needsUpdate = true;
  }
}

/** A little bit of help. */
export function feather(theatre: Theatre): THREE.Group {
  const g = new THREE.Group();
  const f = new THREE.Group();
  f.add(theatre.sheet((s) => {
    s.moveTo(-1.5, -0.1);
    s.bezierCurveTo(-0.9, 0.62, 0.7, 0.72, 1.5, 0.3);
    s.bezierCurveTo(1.0, -0.3, -0.6, -0.55, -1.5, -0.1);
  }, '#ff7fb2', 0.04));
  put(theatre.sheet(poly([-2.1, -0.24], [-1.4, -0.12], [1.4, 0.26], [1.4, 0.31], [-1.4, -0.04], [-2.1, -0.18]), '#f0a35a', 0.03), 0, 0, 0.045, f);
  for (const x of [-0.7, 0.1, 0.8]) {
    const cut = put(theatre.sheet(poly([0, 0], [0.16, 0.34], [0.05, 0.4]), '#d94f8a', 0.02), x, 0.06, 0.045, f);
    cut.rotation.z = 0.3;
  }
  f.name = 'feather';
  g.add(f);
  // (it says how little on a tag)
  const tag = put(theatre.sheet(box(5.0, 1.0, 0.16), '#f3e4c2', 0.05), 0, -1.2, 0.1, g);
  put(label(T.fjer, 0.98, '#1c0f45', 4.9), 0, 0, 0.06, tag);
  g.add(new THREE.Mesh(merge(rod(V(-0.9, 0, 0.05), V(-0.9, -0.75, 0.12), 0.018), rod(V(0.9, 0.1, 0.05), V(0.9, -0.75, 0.12), 0.018)), theatre.string));
  g.visible = false;
  return solid(g);
}

/** So high that one can stand on it and be seen. */
export const WEIGHT = 2.35;
/** … and what else there was. Its foot is at y = 0. */
export function weight(theatre: Theatre): THREE.Group {
  const g = new THREE.Group();
  put(theatre.sheet(poly([-2.8, 0], [2.8, 0], [2.45, WEIGHT], [-2.45, WEIGHT]), '#3a4160', 1.5), 0, 0, -0.75, g);
  put(theatre.sheet(poly([-2.55, 0.16], [2.55, 0.16], [2.26, WEIGHT - 0.16], [-2.26, WEIGHT - 0.16]), '#525b80', 0.05), 0, 0, 0.75, g);
  put(label(T.lod[0], 1.45, '#ffffff', 4), 0, 1.72, 0.82, g);
  put(label(T.lod[1], 0.86, '#ffd23f', 3.4), 0, 0.93, 0.82, g);
  put(theatre.sheet((s) => {
    s.absarc(0, 0, 0.55, 0, Math.PI * 2, false);
    const hole = new THREE.Path();
    hole.absarc(0, 0, 0.32, 0, Math.PI * 2, true);
    s.holes.push(hole);
  }, '#8f98b8', 0.18), 0, WEIGHT + 0.35, -0.7, g);
  g.add(new THREE.Mesh(rod(V(0, WEIGHT + 0.8, -0.6), V(0, 26, -0.6), 0.05), theatre.string));
  g.visible = false;
  return solid(g);
}

/** Kurt's own playing card, 2.2 wide. Its back is turned at first (+z is the back). */
export function joker(theatre: Theatre): THREE.Group {
  const g = new THREE.Group();
  const [w, h] = [2.2, 3.1];
  put(theatre.sheet(box(w, h, 0.22), '#ffffff', 0.06), 0, 0, -0.03, g);
  const [bc, b] = sheet2d(330, 465);
  b.fillStyle = '#6a3fd0';
  b.beginPath();
  b.roundRect(18, 18, 294, 429, 26);
  b.fill();
  b.save();
  b.clip();
  b.fillStyle = '#ffd23f';
  for (let i = 0; i < 9; i++) for (let k = 0; k < 13; k++) {
    if ((i + k) % 2) continue;
    b.save();
    b.translate(18 + i * 37, 18 + k * 36);
    b.rotate(Math.PI / 4);
    b.fillRect(-7, -7, 14, 14);
    b.restore();
  }
  b.restore();
  put(print(bc, w, h), 0, 0, 0.035, g);
  const front = put(print(jokerFace(), w, h), 0, 0, -0.035, g);
  front.rotation.y = Math.PI;
  return solid(g);
}

let face: HTMLCanvasElement | null = null;
function jokerFace(): HTMLCanvasElement {
  if (face) return face;
  const [c, g] = sheet2d(440, 620);
  face = c;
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
  g.rotate(Math.PI);
  g.fillText('J', 0, 0);
  g.restore();
  // a hat with three bells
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
    g.fillStyle = '#ffd23f';
    g.beginPath();
    g.arc(bell[0], bell[1], 19, 0, Math.PI * 2);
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
    g.arc(x, 318, 16, Math.PI * 1.1, Math.PI * 1.9);
    g.stroke();
  }
  g.beginPath();
  g.arc(220, 322, 34, Math.PI * 0.2, Math.PI * 0.8);
  g.stroke();
  g.fillStyle = '#3a2168';
  g.font = '700 82px Fredoka';
  g.fillText('JOKER', 220, 478);
  g.fillStyle = '#e23b57';
  g.font = '700 56px Fredoka';
  g.fillText('DOBBELT OP', 220, 546, 270);
  return c;
}

/** A field from the board that is worth twice as much on the other side. */
export function field(theatre: Theatre): THREE.Group {
  const g = new THREE.Group();
  put(theatre.sheet(box(4.3, 2.7, 0.4), '#ffffff', 0.08), 0, 0, -0.04, g);
  for (const [i, back] of [false, true].entries()) {
    const side = new THREE.Group();
    put(theatre.sheet(box(4.0, 2.4, 0.32), back ? '#ff4d8d' : '#22a7d8', 0.05), 0, 0, 0.03, side);
    put(label(T.felt[i], back ? 2.2 : 1.9, '#ffffff', 3.7), 0, 0, 0.09, side);
    if (back) side.rotation.x = Math.PI;
    g.add(side);
  }
  g.visible = false;
  return solid(g);
}

/** Three rows of waves on rails, a fin, and something to hold on to. */
export class Sea {
  readonly root = new THREE.Group();
  /** 0 = under the floor, 1 = up to the waist. */
  level = 0;
  private levelK = 0;
  private readonly rows: THREE.Group[] = [];
  private readonly fin: THREE.Object3D;
  readonly ring = new THREE.Group();
  /** Where the fin is, from the right to the left. */
  finT = 9;
  private t = 0;

  constructor(theatre: Theatre) {
    const wave = (k: number, up: number): Draw => (s) => {
      s.moveTo(-18, -4);
      for (let i = 0; i <= 288; i++) {
        const x = -18 + i / 8;
        s.lineTo(x, 1.5 + up - 0.5 * Math.pow(Math.abs(S(x * 1.25 + k)), 0.75));
      }
      s.lineTo(18, -4);
      s.closePath();
    };
    for (const [i, col] of ['#2a6fd0', '#3b93ea', '#63bcf7'].entries()) {
      const g = new THREE.Group();
      put(theatre.sheet(wave(i * 1.1, 0.13), '#ffffff', 0.05), 0, 0, -0.06, g);
      g.add(theatre.sheet(wave(i * 1.1, 0), col, 0.09));
      put(g, 0, -4, 2.35 + i * 0.5, this.root);
      this.rows.push(g);
    }
    this.fin = put(theatre.sheet((s) => {
      s.moveTo(-0.9, -1.2);
      s.lineTo(0.95, -1.2);
      s.lineTo(0.95, 0);
      s.bezierCurveTo(0.6, 0.35, 0.55, 0.95, 0.8, 1.35);
      s.bezierCurveTo(-0.1, 1.2, -0.7, 0.6, -0.9, 0);
      s.closePath();
    }, '#5d6a88', 0.08), 14, -4, 2.6, this.root);
    // a life ring
    const part = (a: number, b: number, col: string): THREE.Mesh => theatre.sheet((s) => {
      s.absarc(0, 0, 1.75, a, b, false);
      s.absarc(0, 0, 1.05, b, a, true);
      s.closePath();
    }, col, 0.22);
    for (let i = 0; i < 8; i++) this.ring.add(part((i * Math.PI) / 4 + 0.39, ((i + 1) * Math.PI) / 4 + 0.39, i % 2 ? '#ffffff' : '#ff5a4a'));
    this.ring.add(new THREE.Mesh(rod(V(0, 1.7, 0.1), V(0, 26, 0.1), 0.05), theatre.string));
    this.ring.position.set(6.4, 16, 2.1);
    this.ring.visible = false;
    this.root.add(this.ring);
    solid(this.root);
    this.root.visible = false;
  }

  /** How high the water stands. */
  get top(): number {
    return this.rows[0].position.y + 1.1;
  }

  update(dt: number): void {
    this.t += dt;
    this.finT += dt;
    this.levelK += (this.level - this.levelK) * (1 - Math.exp(-dt * 2.6));
    this.root.visible = this.levelK > 0.01;
    this.rows.forEach((g, i) => g.position.set(S(this.t * (0.8 + i * 0.13) + i * 2) * 1.1, lerp(-3.2, 0.62 - i * 0.42, this.levelK) + S(this.t * 1.9 + i * 1.7) * 0.1, 2.35 + i * 0.5));
    this.fin.position.x = 13 - this.finT * 5.2;
    this.fin.position.y = this.top + 0.55 + S(this.finT * 5) * 0.12;
    this.fin.rotation.z = S(this.finT * 5 + 1) * 0.06;
    this.fin.visible = this.finT < 5.4;
  }
}

/** From one word to the next. */
const STEP = 1.45;

/** What he has behind the desk. */
export class Lever {
  readonly root = new THREE.Group();
  /** 0 = nothing, 1 = a little, 2 = a lot. */
  to = 0;
  private k = 0;
  private readonly handle = new THREE.Group();
  /** From somebody's shoulder to the handle (it isn't a part of `root`). */
  readonly sleeve: THREE.Mesh;

  constructor(theatre: Theatre) {
    const g = this.root;
    put(theatre.sheet(rect(0.5, 5.6), '#5d6a88', 0.3), 0, -5.4, -0.45, g);
    put(theatre.sheet(box(4.9, 3.5, 0.24), '#ffd23f', 0.14, { emissive: '#ffb020', k: 0.35 }), 0, 1.15, -0.3, g);
    put(theatre.sheet(box(4.6, 3.2, 0.18), '#33255c', 0.05), 0, 1.15, -0.15, g);
    const lit = (text: string, h: number, color: string, most: number): THREE.Mesh => {
      const m = label(text, h, color, most) as THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
      m.material.emissive.set('#ffffff');
      m.material.emissiveMap = m.material.map;
      m.material.emissiveIntensity = 0.75;
      return m;
    };
    put(lit(T.snyd[0], 1.9, '#ff4b4b', 4), 0, 2.02, -0.09, g);
    T.snyd.slice(1).forEach((s, i) => put(lit(s, 0.86, '#ffffff', 1.6), (i - 1) * STEP, 0.98, -0.09, g));
    put(theatre.sheet(rect(3.9, 0.14, -0.07), CREAM, 0.04), 0, 0.16, -0.1, g);
    const h = this.handle;
    put(theatre.sheet(rect(0.2, 0.9, -0.9), '#cfd6ea', 0.12), 0, 0, 0, h);
    put(theatre.sheet(disc(0.36), '#ff3b4e', 0.2, { emissive: '#ff2030', k: 0.5 }), 0, 0, -0.03, h);
    // whose hand is that?
    put(theatre.sheet(disc(0.33), '#eef2fb', 0.1), 0.12, -0.12, 0.18, h);
    put(h, 0, 0.16, 0, g);
    this.sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.26, 1, 10), theatre.mat('#33255c'));
    solid(g);
    solid(this.sleeve);
    g.visible = this.sleeve.visible = false;
  }
  show(on: boolean): void {
    this.root.visible = this.sleeve.visible = on;
  }
  snap(k: number): void {
    this.to = this.k = k;
  }
  update(dt: number, shoulder: THREE.Vector3): void {
    this.k += (this.to - this.k) * (1 - Math.exp(-dt * 14));
    this.handle.position.x = (this.k - 1) * STEP;
    if (!this.root.visible) return;
    this.root.updateWorldMatrix(false, true);
    const hand = this.handle.localToWorld(V(0.12, -0.12, 0.3));
    const way = shoulder.clone().sub(hand);
    this.sleeve.position.copy(hand).addScaledVector(way, 0.5);
    this.sleeve.scale.y = way.length();
    this.sleeve.quaternion.setFromUnitVectors(V(0, 1, 0), way.normalize());
  }
}
