import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cyl, ring, type Paint } from '../../figures/shapes.ts';
import { canvasTex } from '../kit.ts';
import { Build, box, pillow, stripes, type Mats } from '../worlds/kit.ts';
import { BED, DECK_END, GUTTER, type LanePlace } from './lanes.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Keglekampen: what hangs over the pins, and what lies behind them. A board
//  with a player's name and points, as in a real bowling hall, so nobody has to
//  wonder whose lane it is – and a big soft cushion for the one who has just
//  been thrown off the ball.
// ─────────────────────────────────────────────────────────────────────────────

/** The board (metres), and how high its middle hangs. */
const W = 7;
const H = 2;
const MID = 8.75;
const BEAM = 10.35;
const TEX = [1024, 294] as const;

interface SignLook {
  post: Paint;
  beam: Paint;
  frame: Paint;
  /** The board's own colour, the name's and the number's. */
  back: [string, string];
  name: string;
  points: string;
  /** Small lights on the beam. */
  lamp: string;
}

const LOOK: Record<LanePlace, SignLook> = {
  slik: { post: stripes(['#ffffff', '#e8384f'], 0.55), beam: stripes(['#ffffff', '#e8384f'], 0.55, 'x'), frame: '#d89a55', back: ['#fff3e2', '#ffd9e6'], name: '#6d2440', points: '#e0264a', lamp: '#ffd23f' },
  skov: { post: '#7a5236', beam: '#7a5236', frame: '#8a5f3d', back: ['#5b3a24', '#462b1a'], name: '#fff1d2', points: '#ffcf5a', lamp: '#ffca70' },
  maane: { post: '#c9d1e0', beam: '#aeb7c8', frame: '#2b3246', back: ['#0b1024', '#131a38'], name: '#e8f0ff', points: '#ffe14d', lamp: '#8fd8ff' },
};

export class Sign {
  readonly root = new THREE.Group();
  /** Hangs from the beam, and swings. */
  private readonly board = new THREE.Group();
  private readonly tex: THREE.CanvasTexture;
  private readonly look: SignLook;
  private angle = 0;
  private speed = 0;
  private shown = -1;

  constructor(
    private readonly place: LanePlace,
    mats: Mats,
    mid: number,
    private readonly color: string,
    private readonly name: string,
  ) {
    const L = (this.look = LOOK[place]);
    this.root.position.set(mid, 0, DECK_END - 0.1);
    const wood = place === 'skov' ? mats.get('bark', 0.6) : place === 'maane' ? mats.get('metal') : mats.get('gloss');
    const b = new Build();
    const x = BED + GUTTER + 0.2;
    for (const s of [-1, 1]) {
      b.add(wood, cyl(0.23, 0.27, BEAM + 0.3, 16), L.post, [s * x, BEAM / 2 + 0.1, 0]);
      b.add(mats.get('gloss'), ball(0.42, 20, 16), color, [s * x, BEAM + 0.55, 0]);
    }
    b.add(wood, cyl(0.19, 0.19, x * 2 + 0.9, 14).rotateZ(Math.PI / 2), L.beam, [0, BEAM, 0]);
    // a row of lights
    const lamp = place === 'slik' ? mats.get('jelly') : mats.get('glow');
    for (let i = -4; i <= 4; i++) b.add(lamp, ball(place === 'slik' ? 0.2 : 0.12, 12, 10), place === 'slik' && i % 2 ? color : L.lamp, [i * 0.98, BEAM + 0.24, 0]);
    b.into(this.root);

    const f = new Build();
    const top = MID - BEAM;
    for (const s of [-1, 1]) f.add(mats.get('metal'), cyl(0.04, 0.04, -top - H / 2 + 0.05, 8), '#8a93a5', [s * W * 0.36, (top + H / 2) / 2, 0]);
    f.add(place === 'skov' ? mats.get('wood', 1.2) : mats.get('gloss'), box(W + 0.42, H + 0.42, 0.24, 0.1), L.frame, [0, top, -0.08]);
    f.add(mats.get('gloss'), box(W + 0.12, H + 0.12, 0.3, 0.08), color, [0, top, -0.05]);
    if (place === 'slik') for (let i = 0; i < 26; i++) f.add(mats.get('gloss'), new THREE.CapsuleGeometry(0.05, 0.13, 3, 8), ['#ffd23f', '#4fd1c5', '#ff5d8f', '#ffffff'][i % 4], [((i * 0.618) % 1 - 0.5) * (W + 0.2), top + (i % 2 ? 1 : -1) * (H / 2 + 0.13), 0.06], [0, 0, i * 1.7]);
    f.into(this.board);
    this.tex = canvasTex(TEX[0], TEX[1], () => {});
    const face = new THREE.Mesh(new THREE.PlaneGeometry(W - 0.1, H - 0.1), new THREE.MeshBasicMaterial({ map: this.tex, fog: false }));
    // (paper and wood are lit by the lamps on the beam; the one on the moon shines by itself)
    face.material.color.setScalar(place === 'maane' ? 1.25 : place === 'skov' ? 0.8 : 0.92);
    face.userData.noShadow = true;
    face.position.set(0, top, 0.115);
    this.board.add(face);
    this.board.position.y = BEAM;
    this.root.add(this.board);
    this.set(0);
  }

  /** So many points has this player won. */
  set(points: number): void {
    if (points === this.shown) return;
    this.shown = points;
    const g = (this.tex.image as HTMLCanvasElement).getContext('2d')!;
    const [w, h] = TEX;
    const L = this.look;
    const back = g.createLinearGradient(0, 0, 0, h);
    back.addColorStop(0, L.back[0]);
    back.addColorStop(1, L.back[1]);
    g.fillStyle = back;
    g.fillRect(0, 0, w, h);
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    const text = (s: string, x: number, size: number, max: number, color: string, align: CanvasTextAlign) => {
      g.font = `700 ${size}px ${FONT_FUN}`;
      const k = Math.min(1, max / g.measureText(s).width);
      g.font = `700 ${Math.floor(size * k)}px ${FONT_FUN}`;
      g.textAlign = align;
      if (this.place === 'maane') {
        g.shadowColor = color;
        g.shadowBlur = 24;
      }
      g.fillStyle = color;
      g.fillText(s, x, h / 2 + 8);
      g.shadowBlur = 0;
    };
    // the number lies on a field in the team's colour
    g.fillStyle = this.color;
    g.beginPath();
    g.roundRect(w - 300, 22, 278, h - 44, 44);
    g.fill();
    g.fillStyle = 'rgba(12, 6, 32, 0.78)';
    g.beginPath();
    g.roundRect(w - 288, 34, 254, h - 68, 34);
    g.fill();
    text(this.name, 44, 190, w - 300 - 76, L.name, 'left');
    text(String(points), w - 161, 200, 226, this.place === 'slik' ? '#ffe14d' : L.points, 'center');
    this.tex.needsUpdate = true;
  }

  /** Something flew by, or everything fell: it swings. */
  rock(power: number): void {
    this.speed += power;
  }

  update(dt: number): void {
    this.speed += (-this.angle * 26 - this.speed * 1.3) * dt;
    this.angle = THREE.MathUtils.clamp(this.angle + this.speed * dt, -0.7, 0.7);
    this.board.rotation.x = this.angle;
  }

  dispose(): void {
    this.tex.dispose();
  }
}

/** Where the cushion lies, seen from the middle of the pins (z), and how thick it is. */
export const PAD = { z: DECK_END - 1.75, deep: 3.1, wide: 7.6, high: 1.25 };

/** A big soft cushion behind the pins. It gives when somebody lands on it. */
export class Pad {
  readonly root = new THREE.Group();
  private readonly soft = new THREE.Group();
  private down = 0;
  private speed = 0;

  constructor(place: LanePlace, mats: Mats, mid: number, color: string) {
    this.root.position.set(mid, 0, PAD.z);
    const b = new Build();
    const { wide: w, deep: d, high: h } = PAD;
    const mat = place === 'skov' ? mats.get('knit', 1.1, { snow: 0 }) : place === 'slik' ? mats.get('matte', 1, { rimK: 0.3 }) : mats.get('gloss');
    const cover: Paint = place === 'slik' ? stripes(['#ffe9f0', '#ff9fbd'], 0.95, 'x', 0.475) : place === 'skov' ? stripes(['#f4f1e8', color], 0.95, 'x', 0.475) : stripes(['#f1f4fb', color], 1.9, 'x', 0.95);
    b.add(mat, pillow(w, h * 0.9, d, 0.7, 32), cover, [0, h / 2, 0]);
    // piping round the edges, and a ring to aim for
    for (const y of [0.2, 0.8]) b.add(mats.get('gloss'), box(w + 0.06, 0.13, d + 0.06, 0.06, 5), color, [0, h * y, 0]);
    b.add(mats.get('gloss'), ring(1, 0.1, 40, 8).rotateX(Math.PI / 2), color, [0, h * 1.02, 0], [0, 0, 0], [1.05, 0.6, 1.05]);
    b.into(this.soft);
    this.root.add(this.soft);
  }

  /** How high it is in the middle right now. */
  get top(): number {
    return PAD.high * (1 - this.down);
  }

  land(power: number): void {
    this.speed += power;
  }

  update(dt: number): void {
    this.speed += (-this.down * 190 - this.speed * 9) * dt;
    this.down = THREE.MathUtils.clamp(this.down + this.speed * dt, -0.25, 0.6);
    this.soft.scale.set(1 + this.down * 0.1, 1 - this.down, 1 + this.down * 0.16);
  }
}
