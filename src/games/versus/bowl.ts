import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { LINES } from '../../content/lines.ts';
import type { WorldId } from '../../content/questions.ts';
import type { Btn } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { FONT_FUN, textMesh } from '../../engine/textures.ts';
import { clamp, ease, rand } from '../../engine/util.ts';
import type { GameCell } from '../common.ts';
import { at, canvasTex, lathe, merge, speckleTex, stripeTex } from '../kit.ts';
import { VersusGame, type Fighter } from './arena.ts';
import { BALL_R, BED, Deck, FOUL_Z, GUTTER, HEAD_Z, KICKBACK, PIN_H, PIN_R, PIT_Z } from './bowl-physics.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KEGLEKAMPEN – bowling on two lanes side by side (the kids on the left).
//  Both teams bowl at the same time, at a full rack of ten pins every roll;
//  the team with the most pins down after all its rolls wins. Walk along the
//  line with the stick, roll when the swinging arrow points the right way,
//  and put a little spin on the ball with the stick while it rolls. The
//  controller goes on to the next player after every roll.
//  Fair play: the kids' lane has bumpers, and their arrow swings slower.
//
//  Stuen: a wooden lane · Slikland: candy pins and a gumball · Skoven: an ice
//  lane, snowman pins and a snowball · Havet: a boardwalk and a beach ball ·
//  Månen: low gravity – the pins fly high and take their time falling.
//
//  Lane space (bowl-physics.ts): x from the middle of the lane, z as on the
//  court (the pins at negative z, the bowlers near the camera).
// ─────────────────────────────────────────────────────────────────────────────

/** The middle of each lane, left and right of the court's centre. */
const LANE_X = 3.3;
/** Where the bowlers stand, and the near end of the lanes. */
const STAND_Z = 4.7;
const NEAR_Z = 7.4;
/** About where the ball touches the lane (the aim arrows start here). */
const REL_Z = 3.5;
const SCALE = 1.05;
/** The ball's centre in the right shoulder's space (the hand is 0.55 down the arm). */
const GRIP = new THREE.Vector3(0, -0.82, 0);
/** …which puts the ball this far right of the bowler's middle (the shoulder sits at
 *  x 0.47 and leans out 0.12 rad; see Explorer). The bowler stands this far left of the line. */
const HAND_X = SCALE * (0.47 + 0.82 * Math.sin(0.12));
const ROLL_SPEED = 9.5;
/** Sideways pull from the stick while the ball rolls (units/s²). */
const HOOK = 3.2;
/** How far the arrow swings either way (radians). */
const AIM_MAX = 0.24;
const WALK = 2.6;
/** A roll goes by itself after so long at the line. */
const AIM_TIMEOUT = 15;
/** The whole swing, in seconds, and the part of it where the ball leaves the hand. */
const SWING = 0.9;
const RELEASE = 0.65;
/** How far the bowler steps forward during the swing. */
const APPROACH = 0.9;
const STEP = 1 / 240;
const HALF_PI = Math.PI / 2;

type PinStyle = 'classic' | 'candy' | 'snowman' | 'sailor' | 'space';

interface BowlWorld {
  pin: PinStyle;
  /** The lane surface (a canvas, far end at the top). */
  lane: () => THREE.Texture;
  laneMat: THREE.MeshStandardMaterialParameters;
  gutter: string;
  /** The divider, the lane sides and the wall behind the pins. */
  trim: string;
  ball: (team: TeamId) => THREE.MeshPhysicalMaterialParameters;
}

const WORLDS: Record<WorldId, BowlWorld> = {
  stue: {
    pin: 'classic',
    lane: () => laneTex(['#e2b57c', '#d9a86c', '#e8bf89', '#d3a062'], '#7a4a1e', '#8a5a2b'),
    laneMat: { roughness: 0.3 },
    gutter: '#3a3640',
    trim: '#6b3f22',
    ball: (t) => ({ color: CONFIG.teams[t].color, roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.1 }),
  },
  slik: {
    pin: 'candy',
    lane: () => laneTex(['#ffd9ea', '#fff6fb', '#ffd9ea', '#fff6fb'], '#ff4d8d', '#ff8fb8'),
    laneMat: { roughness: 0.25 },
    gutter: '#6b3a24',
    trim: '#8a4b2e',
    ball: (t) => ({ color: CONFIG.teams[t].color, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.05 }),
  },
  skov: {
    pin: 'snowman',
    lane: iceTex,
    laneMat: { roughness: 0.1, metalness: 0.05 },
    gutter: '#e8f1fb',
    trim: '#5a3d2b',
    ball: () => ({ color: '#f4f8ff', roughness: 0.85, map: speckleTex('#f4f8ff', [['#cfe3ff', 400], ['#ffffff', 300]], 128) }),
  },
  hav: {
    pin: 'sailor',
    lane: boardwalkTex,
    laneMat: { roughness: 0.6 },
    gutter: '#e6cf98',
    trim: '#7a5532',
    ball: (t) => ({ map: stripeTex([CONFIG.teams[t].color, '#ffffff', '#ffd23f', '#ffffff'], 2, 'v'), roughness: 0.35, clearcoat: 0.6 }),
  },
  maane: {
    pin: 'space',
    lane: metalTex,
    laneMat: { roughness: 0.42, metalness: 0.45 },
    gutter: '#2c2f3a',
    trim: '#4a4f5e',
    ball: () => ({ color: '#9a9ca8', roughness: 0.95, map: speckleTex('#9a9ca8', [['#6c6e78', 500], ['#c4c6d0', 300]], 128, 1, 8) }),
  },
};

const INTRO: Record<WorldId, string> = {
  stue: LINES.bowlIntroStue,
  slik: LINES.bowlIntroSlik,
  skov: LINES.bowlIntroSkov,
  hav: LINES.bowlIntroHav,
  maane: LINES.bowlIntroMaane,
};

// ───────────────────────────── textures ─────────────────────────────

/** Where the painted arrows sit: a third of the way from the foul line to the pins. */
const ARROW_Z = FOUL_Z - (FOUL_Z - HEAD_Z) * 0.36;
/** Canvas height → lane z (the canvas covers the lane bed from the near end to the pit). */
const laneV = (z: number): number => (NEAR_Z - z) / (NEAR_Z - PIT_Z);

/** Boards running down the lane, the arrows and the foul line. */
function laneTex(boards: string[], marks: string, line: string): THREE.Texture {
  return canvasTex(256, 1024, (c, w, h) => {
    const n = 12;
    for (let i = 0; i < n; i++) {
      c.fillStyle = boards[i % boards.length];
      c.fillRect((i / n) * w, 0, w / n + 1, h);
      c.fillStyle = 'rgba(0,0,0,0.12)';
      c.fillRect((i / n) * w, 0, 1.5, h);
    }
    for (let i = 0; i < 260; i++) {
      c.fillStyle = `rgba(255,255,255,${0.04 + Math.random() * 0.06})`;
      c.fillRect(Math.random() * w, Math.random() * h, 1, 20 + Math.random() * 80);
    }
    paintMarks(c, w, h, marks, line);
  });
}

function iceTex(): THREE.Texture {
  return canvasTex(256, 1024, (c, w, h) => {
    const g = c.createLinearGradient(0, 0, w, 0);
    g.addColorStop(0, '#bfe6fb');
    g.addColorStop(0.5, '#e4f6ff');
    g.addColorStop(1, '#bfe6fb');
    c.fillStyle = g;
    c.fillRect(0, 0, w, h);
    // skate scratches
    c.strokeStyle = 'rgba(255,255,255,0.55)';
    for (let i = 0; i < 70; i++) {
      c.lineWidth = 0.5 + Math.random() * 1.5;
      c.beginPath();
      const x = Math.random() * w;
      const y = Math.random() * h;
      c.moveTo(x, y);
      c.quadraticCurveTo(x + rand(-30, 30), y + rand(40, 120), x + rand(-40, 40), y + rand(120, 260));
      c.stroke();
    }
    paintMarks(c, w, h, '#5f9fd6', '#7fb8e6');
  });
}

function boardwalkTex(): THREE.Texture {
  return canvasTex(256, 1024, (c, w, h) => {
    const planks = 40;
    for (let i = 0; i < planks; i++) {
      const y = (i / planks) * h;
      c.fillStyle = ['#c99a64', '#bf8f59', '#d2a46e', '#c4955f'][i % 4];
      c.fillRect(0, y, w, h / planks);
      c.fillStyle = 'rgba(70,40,15,0.55)';
      c.fillRect(0, y, w, 2.5);
      c.fillStyle = 'rgba(40,30,20,0.6)';
      for (const x of [10, w / 2 - 4, w - 14]) c.fillRect(x, y + 6, 3, 3);
    }
    paintMarks(c, w, h, '#5a3a1e', '#5a3a1e');
  });
}

function metalTex(): THREE.Texture {
  return canvasTex(256, 1024, (c, w, h) => {
    c.fillStyle = '#a9b2c4';
    c.fillRect(0, 0, w, h);
    c.strokeStyle = 'rgba(40,45,60,0.55)';
    c.lineWidth = 2;
    for (let y = 0; y < h; y += 128) c.strokeRect(2, y + 2, w - 4, 124);
    c.fillStyle = 'rgba(40,45,60,0.6)';
    for (let y = 0; y < h; y += 128) for (const [x, yy] of [[8, 8], [w - 12, 8], [8, 118], [w - 12, 118]]) c.fillRect(x, y + yy, 4, 4);
    paintMarks(c, w, h, '#2bb5d8', '#2bb5d8');
  });
}

/** The arrows and dots that help you aim, and the foul line. */
function paintMarks(c: CanvasRenderingContext2D, w: number, h: number, marks: string, line: string): void {
  const yA = laneV(ARROW_Z) * h;
  const yF = laneV(FOUL_Z) * h;
  // faint, so the players' own aim arrows stand out
  c.globalAlpha = 0.45;
  c.fillStyle = marks;
  for (let i = 1; i <= 7; i++) {
    const x = (i / 8) * w;
    const y = yA + Math.abs(i - 4) * 14;
    c.beginPath();
    c.moveTo(x, y - 30);
    c.lineTo(x - 9, y + 6);
    c.lineTo(x + 9, y + 6);
    c.closePath();
    c.fill();
    c.beginPath();
    c.arc(x, yF - 60, 4, 0, Math.PI * 2);
    c.fill();
  }
  c.globalAlpha = 1;
  c.fillStyle = line;
  c.fillRect(0, yF - 3, w, 6);
}

// ───────────────────────────── pins ─────────────────────────────

/** A classic pin, in inches (15 tall): [radius, height]. */
const PROFILE: [number, number][] = [
  [0, 0], [1.0, 0], [1.55, 0.9], [2.1, 2.6], [2.38, 4.5], [2.2, 6.5], [1.6, 8.5], [1.0, 10.0],
  [0.88, 11.0], [1.08, 12.2], [1.28, 13.4], [1.12, 14.4], [0.62, 14.92], [0, 15],
];
const IN = PIN_H / 15;

function radiusAt(y: number): number {
  for (let i = 1; i < PROFILE.length; i++) {
    const [r1, y1] = PROFILE[i];
    const [r0, y0] = PROFILE[i - 1];
    if (y <= y1) return r0 + ((r1 - r0) * (y - y0)) / Math.max(1e-6, y1 - y0);
  }
  return 0;
}

function tint(g: THREE.BufferGeometry, color: string): THREE.BufferGeometry {
  const c = new THREE.Color(color);
  const n = g.attributes.position.count;
  const a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(a, i * 3);
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  return g;
}

/** A band around the pin from y0 to y1 (inches), just outside its surface. */
function band(y0: number, y1: number, color: string, closeTop = false): THREE.BufferGeometry {
  const pts: [number, number][] = [];
  for (let i = 0; i <= 4; i++) {
    const y = y0 + ((y1 - y0) * i) / 4;
    pts.push([radiusAt(y) * 1.025 * IN, y * IN]);
  }
  if (closeTop) pts.push([0, y1 * IN + 0.002]);
  return tint(lathe(pts, 24), color);
}

function pinGeometry(style: PinStyle): THREE.BufferGeometry {
  if (style === 'snowman') {
    const snow = '#f6faff';
    const coal = '#1a1a22';
    return merge(
      tint(at(new THREE.SphereGeometry(0.2, 18, 12), 0, 0.19, 0).scale(1, 0.95, 1), snow),
      tint(at(new THREE.SphereGeometry(0.155, 16, 12), 0, 0.52, 0), snow),
      tint(at(new THREE.SphereGeometry(0.115, 16, 12), 0, 0.81, 0), snow),
      tint(at(new THREE.CylinderGeometry(0.13, 0.13, 0.025, 18), 0, 0.92, 0), coal),
      tint(at(new THREE.CylinderGeometry(0.085, 0.085, 0.17, 18), 0, 1.0, 0), coal),
      tint(at(new THREE.CylinderGeometry(0.088, 0.088, 0.035, 18), 0, 0.95, 0), '#d62828'),
      tint(at(new THREE.ConeGeometry(0.024, 0.13, 10), 0, 0.81, 0.17, HALF_PI), '#ff8c1a'),
      tint(at(new THREE.SphereGeometry(0.018, 8, 6), -0.045, 0.85, 0.1), coal),
      tint(at(new THREE.SphereGeometry(0.018, 8, 6), 0.045, 0.85, 0.1), coal),
      tint(at(new THREE.SphereGeometry(0.02, 8, 6), 0, 0.56, 0.152), coal),
      tint(at(new THREE.SphereGeometry(0.02, 8, 6), 0, 0.47, 0.15), coal),
    );
  }
  const parts = [tint(lathe(PROFILE.map(([r, y]) => [r * IN, y * IN]), 24), style === 'space' ? '#e9eef8' : '#f7f5ef')];
  if (style === 'classic') parts.push(band(10.3, 10.75, '#d62828'), band(11.25, 11.7, '#d62828'));
  if (style === 'sailor') parts.push(band(10.3, 10.8, '#1d4ed8'), band(11.3, 11.8, '#1d4ed8'), band(13.9, 15, '#d62828', true));
  if (style === 'space') parts.push(band(10.3, 10.75, '#3ddcff'), band(11.25, 11.7, '#3ddcff'), band(14.2, 15, '#ff4dd2', true));
  if (style === 'candy') {
    for (const y of [1.6, 4.2, 6.8]) parts.push(band(y, y + 1.1, '#ff3b8d'));
    parts.push(band(9.6, 10.6, '#ff3b8d'), band(12.0, 15, '#4ce0a0', true));
  }
  return merge(...parts);
}

// ───────────────────────────── the game ─────────────────────────────

type LaneState = 'wait' | 'aim' | 'swing' | 'roll' | 'settle' | 'count' | 'reset' | 'done';

interface Lane {
  team: TeamId;
  /** The middle of the lane on the court. */
  x: number;
  f: Fighter;
  deck: Deck;
  state: LaneState;
  t: number;
  /** Where the ball will roll from (lane x). */
  aimX: number;
  aimPhase: number;
  angle: number;
  rolls: number;
  total: number;
  /** The ball has left the hand (the physics runs). */
  released: boolean;
  ball: THREE.Mesh;
  ballShadow: THREE.Mesh;
  pins: THREE.Mesh[];
  shadows: THREE.Mesh[];
  arrows: THREE.Mesh[];
  botX: number;
  botWait: number;
  clack: number;
  acc: number;
  cheer: number;
}

const tmp = new THREE.Vector3();
const qA = new THREE.Quaternion();
const qB = new THREE.Quaternion();
const axis = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

export class BowlGame extends VersusGame {
  protected readonly title = 'KEGLEKAMPEN 🎳';
  private w: BowlWorld;
  private lanes: Lane[] = [];
  private moon: boolean;
  private passSaid = false;
  private lastSaid = false;
  private ending = false;

  constructor(show: Show, cell: GameCell) {
    super(show, cell, {
      hx: LANE_X + KICKBACK + 0.8,
      hz: 10,
      cam: { pitch: 33, dist: 17.2, fov: 40, aim: [0, 0.3, -1.1] },
    });
    this.w = WORLDS[this.worldId];
    this.moon = this.theme.gravity < 15;
  }

  protected subtitle(): string {
    return `${CONFIG.games.bowlRolls} kast hver · flest kegler vinder`;
  }

  protected introLine(): string {
    return INTRO[this.worldId];
  }

  protected rulesLines(): string[] {
    return [LINES.bowlRules];
  }

  protected fairLines(): string[] {
    const b = CONFIG.fairness.bowlBumpers;
    return b.kids && !b.adults ? [LINES.bowlFair] : [];
  }

  protected helpHtml(): string {
    return `🕹️ Gå til siden med pinden · <b>tryk på en knap</b> for at kaste · pinden skruer kuglen`;
  }

  protected results() {
    return { head: '🎳 VÆLTEDE KEGLER', value: { kids: String(this.lane('kids').total), adults: String(this.lane('adults').total) } };
  }

  protected winLine(team: TeamId | null): string {
    return team === 'kids' ? LINES.bowlWinKids : team === 'adults' ? LINES.bowlWinAdults : LINES.bowlTie;
  }

  protected outroLine(): string {
    return LINES.bowlOutro;
  }

  private lane(t: TeamId): Lane {
    return this.lanes.find((l) => l.team === t)!;
  }

  // ═════════════════════════════ the alley ═════════════════════════════

  protected buildCourt(): void {
    const w = this.w;
    const pinGeo = pinGeometry(w.pin);
    const pinMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: w.pin === 'snowman' ? 0.8 : 0.28, metalness: w.pin === 'space' ? 0.25 : 0 });
    const laneMat = new THREE.MeshStandardMaterial({ map: w.lane(), ...w.laneMat });
    const trim = new THREE.MeshStandardMaterial({ color: w.trim, roughness: 0.7 });
    const gutterMat = new THREE.MeshStandardMaterial({ color: w.gutter, roughness: 0.6, side: THREE.DoubleSide });
    const dark = new THREE.MeshStandardMaterial({ color: '#15121b', roughness: 0.9 });
    const shadowGeo = new THREE.CircleGeometry(1, 20);
    const shadowMat = new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.28, depthWrite: false });
    const len = NEAR_Z - PIT_Z;
    const midZ = (NEAR_Z + PIT_Z) / 2;
    const add = <T extends THREE.Object3D>(o: T): T => {
      this.court.add(o);
      return o;
    };

    // the divider between the lanes
    const divW = (LANE_X - KICKBACK - 0.12) * 2;
    add(new THREE.Mesh(new THREE.BoxGeometry(divW, 0.5, len + 1.4), trim)).position.set(0, -0.11, midZ - 0.7);

    for (const team of TEAM_IDS) {
      const x = team === 'kids' ? -LANE_X : LANE_X;
      const cfg = CONFIG.teams[team];
      // the lane bed (and the approach in front of it)
      const bed = add(new THREE.Mesh(new THREE.PlaneGeometry(BED * 2, len), laneMat));
      bed.rotation.x = -HALF_PI;
      bed.position.set(x, 0.002, midZ);
      add(new THREE.Mesh(new THREE.BoxGeometry(BED * 2, 0.36, len), trim)).position.set(x, -0.18, midZ);
      // the gutters, the sides, and the side walls along the pin deck
      const gLen = NEAR_Z - 1 - PIT_Z;
      const gutterGeo = new THREE.CylinderGeometry(GUTTER / 2, GUTTER / 2, gLen, 18, 1, true, 0, Math.PI);
      gutterGeo.rotateX(HALF_PI);
      gutterGeo.rotateZ(-HALF_PI);
      const deckLen = HEAD_Z + 0.9 - (PIT_Z - 1.1);
      for (const s of [-1, 1]) {
        add(new THREE.Mesh(gutterGeo, gutterMat)).position.set(x + s * (BED + GUTTER / 2), 0, (NEAR_Z - 1 + PIT_Z) / 2);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 0.5, len), trim)).position.set(x + s * (KICKBACK + 0.06), -0.11, midZ);
        add(new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.0, deckLen), trim)).position.set(x + s * (KICKBACK + 0.06), 0.36, (HEAD_Z + 0.9 + PIT_Z - 1.1) / 2);
      }
      // the pit, and the wall behind it with the team's name
      add(new THREE.Mesh(new THREE.BoxGeometry(KICKBACK * 2, 0.1, 1.1), dark)).position.set(x, -0.4, PIT_Z - 0.55);
      add(new THREE.Mesh(new THREE.BoxGeometry(KICKBACK * 2 + 0.24, 2.4, 0.3), trim)).position.set(x, 0.85, PIT_Z - 1.25);
      add(new THREE.Mesh(new THREE.PlaneGeometry(KICKBACK * 2 - 0.1, 1.4), dark)).position.set(x, 0.5, PIT_Z - 1.09);
      const sign = add(textMesh(`${cfg.emoji} ${cfg.name.toUpperCase()}`, 0.6, { font: FONT_FUN, size: 90, weight: 700, color: '#ffffff', bg: cfg.color, radius: 40, padding: 22 }));
      sign.position.set(x, 1.62, PIT_Z - 1.08);

      const bumpers = CONFIG.fairness.bowlBumpers[team];
      if (bumpers) {
        const rail = new THREE.MeshStandardMaterial({ color: cfg.color, roughness: 0.45 });
        for (const s of [-1, 1]) {
          const b = add(new THREE.Mesh(new THREE.CapsuleGeometry(0.13, FOUL_Z - HEAD_Z - 0.4, 4, 12), rail));
          b.rotation.x = HALF_PI;
          b.position.set(x + s * (BED + 0.1), 0.2, (FOUL_Z + HEAD_Z) / 2 - 0.4);
        }
      }

      const f = this.makeFighter(team, x - HAND_X, STAND_Z, SCALE);
      f.yaw = Math.PI;
      const ball = add(new THREE.Mesh(new THREE.SphereGeometry(BALL_R, 32, 20), new THREE.MeshPhysicalMaterial(w.ball(team))));
      const ballShadow = add(new THREE.Mesh(shadowGeo, shadowMat));
      ballShadow.rotation.x = -HALF_PI;
      ballShadow.scale.setScalar(BALL_R * 0.95);
      const arrowGeo = new THREE.ShapeGeometry(new THREE.Shape([new THREE.Vector2(-0.3, 0), new THREE.Vector2(0, 0.42), new THREE.Vector2(0.3, 0), new THREE.Vector2(0, 0.15)]));
      arrowGeo.rotateX(-HALF_PI);
      const arrows = [0, 1, 2, 3, 4, 5].map((i) => {
        const m = add(new THREE.Mesh(arrowGeo, new THREE.MeshBasicMaterial({ color: cfg.color, transparent: true, opacity: 1 - i * 0.09, depthWrite: false, toneMapped: false })));
        m.renderOrder = 2;
        m.visible = false;
        return m;
      });
      const pins: THREE.Mesh[] = [];
      const shadows: THREE.Mesh[] = [];
      for (let i = 0; i < 10; i++) {
        pins.push(add(new THREE.Mesh(pinGeo, pinMat)));
        const s = add(new THREE.Mesh(shadowGeo, shadowMat));
        s.renderOrder = 1;
        shadows.push(s);
      }
      let lane: Lane | null = null;
      const deck = new Deck(
        {
          bumpers,
          hook: HOOK,
          gravity: this.moon ? 4.5 : 22,
          lift: this.moon ? 2.4 : 1,
          topple: this.moon ? 0.62 : 1,
        },
        {
          knock: (s) => {
            if (lane) this.clack(lane, s);
          },
          bump: () => this.show.audio.play('bump', { vol: 0.3, pitch: 1.4 }),
          gutter: () => this.show.audio.play('thud', { vol: 0.45, pitch: 0.55 }),
          land: (v) => {
            if (v > 1) this.show.audio.play('thud', { vol: Math.min(0.6, v * 0.12), pitch: 0.7 });
          },
        },
      );
      lane = {
        team, x, f, deck,
        state: 'wait', t: 0,
        aimX: 0, aimPhase: team === 'kids' ? 0 : 1.3, angle: 0,
        rolls: 0, total: 0, released: false,
        ball, ballShadow, pins, shadows, arrows,
        botX: rand(-0.4, 0.4), botWait: rand(0.6, 1.6),
        clack: 0, acc: 0, cheer: 0,
      };
      this.lanes.push(lane);
      this.placePins(lane);
      this.setScore(team, '0', false);
    }
    this.updateHolders();
    this.setMid('🎳');
  }

  // ═════════════════════════════ the game ═════════════════════════════

  protected async play(): Promise<void> {
    await this.countdown('KAST!');
    for (const l of this.lanes) this.toState(l, 'aim');
  }

  private toState(l: Lane, s: LaneState): void {
    l.state = s;
    l.t = 0;
  }

  protected tick(dt: number): void {
    for (const l of this.lanes) {
      l.t += dt;
      l.clack = Math.max(0, l.clack - dt);
      const f = l.f;
      f.pose.hold = 0;
      f.pose.bowl = 0;
      switch (l.state) {
        case 'wait':
          f.pose.hold = 1;
          break;
        case 'aim':
          this.aim(l, dt);
          break;
        case 'swing':
          this.swing(l);
          break;
        case 'roll':
          this.rolling(l);
          break;
        case 'settle':
          if (l.t > (this.moon ? 4 : 2.8) || (l.t > 0.6 && l.deck.quiet())) this.count(l);
          break;
        case 'count':
          this.walkBack(l, dt);
          if (l.t > 1.6) this.nextRoll(l);
          break;
        case 'reset':
          this.walkBack(l, dt);
          this.resetRack(l);
          break;
        case 'done':
          this.walkBack(l, dt);
          break;
      }
      if (l.released) {
        // fixed steps, so the pins behave the same at any frame rate
        l.acc = Math.min(l.acc + dt, 0.1);
        while (l.acc >= STEP) {
          l.acc -= STEP;
          l.deck.step(STEP);
        }
        this.placeBall(l, dt);
      }
      if (l.state !== 'reset') this.placePins(l);
      this.showArrows(l);
      l.cheer = Math.max(0, l.cheer - dt);
      f.pose.cheer = l.cheer > 0 ? this.time : 0;
    }
    if (this.phase === 'won' || this.phase === 'outro') {
      for (const l of this.lanes) if (l.team === this.winner || this.winner === null) l.f.pose.cheer = this.time;
    }
    if (this.phase === 'play' && !this.ending && this.lanes.every((l) => l.state === 'done')) {
      this.ending = true;
      void this.tl.wait(1.0).then(() => {
        const [k, a] = [this.lane('kids').total, this.lane('adults').total];
        this.end(k === a ? null : k > a ? 'kids' : 'adults', LINES.bowlDone);
      });
    }
  }

  /** The held ball follows the bowler's hand (after the avatar has been posed this frame). */
  update(dt: number): void {
    super.update(dt);
    for (const l of this.lanes) {
      if (l.released || l.state === 'done') continue;
      const av = l.f.avatar;
      av.root.updateMatrixWorld(true);
      av.arms[0].localToWorld(tmp.copy(GRIP));
      this.court.worldToLocal(tmp);
      l.ball.visible = true;
      l.ball.position.set(tmp.x, Math.max(BALL_R, tmp.y), tmp.z);
      l.ballShadow.position.set(tmp.x, 0.014, tmp.z);
      const k = clamp(1 - (tmp.y - BALL_R) / 1.4, 0.25, 1);
      l.ballShadow.scale.setScalar(BALL_R * 0.95 * k);
    }
  }

  /** At the line: walk sideways, the arrow swings, a button rolls. */
  private aim(l: Lane, dt: number): void {
    const f = l.f;
    f.pose.hold = 1;
    let ix: number;
    if (f.bot) {
      l.botWait -= dt;
      ix = clamp((l.botX - l.aimX) * 3, -1, 1);
      if (Math.abs(ix) < 0.12) ix = 0;
      if (l.botWait <= 0 && ix === 0 && Math.abs(l.angle) < 0.03) this.roll(l);
    } else ix = this.show.input.stick(l.team).x;
    if (Math.abs(ix) < 0.2) ix = 0;
    const x0 = l.aimX;
    l.aimX = clamp(l.aimX + ix * WALK * dt, -BED + 0.45, BED - 0.45);
    f.vx = (l.aimX - x0) / Math.max(dt, 1e-3);
    f.vz = 0;
    f.x = l.x + l.aimX - HAND_X;
    f.z = STAND_Z;
    f.yaw = Math.PI;
    l.aimPhase += dt * 2.3 * CONFIG.fairness.bowlAimSpeed[l.team];
    l.angle = Math.sin(l.aimPhase) * AIM_MAX;
    if (l.state === 'aim' && l.t > AIM_TIMEOUT) this.roll(l);
  }

  protected press(team: TeamId, btn: Btn): void {
    if (!['A', 'B', 'X', 'Y'].includes(btn)) return;
    const l = this.lane(team);
    if (l.state === 'aim' && this.phase === 'play') this.roll(l);
  }

  private roll(l: Lane): void {
    this.toState(l, 'swing');
    l.f.vx = 0;
    this.show.audio.play('swoosh-up', { vol: 0.3, pitch: 0.8 });
    if (l.rolls === CONFIG.games.bowlRolls - 1 && !this.lastSaid) {
      this.lastSaid = true;
      this.comment(LINES.bowlLast);
    }
  }

  /** Step forward, swing, let go at the bottom of the swing. */
  private swing(l: Lane): void {
    const f = l.f;
    const k = Math.min(1, l.t / SWING);
    f.pose.bowl = k < 1 ? k : 0;
    const step = Math.min(1, k / RELEASE);
    f.z = STAND_Z - APPROACH * ease.inOutCubic(step);
    f.vz = step < 1 ? -APPROACH / (RELEASE * SWING) : 0;
    f.vx = 0;
    if (k >= RELEASE && !l.released) {
      // the ball is where the hand put it last frame
      const p = l.ball.position;
      l.deck.launch(l.aimX, p.y, p.z, l.angle, ROLL_SPEED);
      l.released = true;
      l.acc = 0;
      this.show.audio.play('roll', { vol: 0.55 });
    }
    if (k >= 1) this.toState(l, 'roll');
  }

  /** The stick puts a little spin on the ball while it rolls. */
  private rolling(l: Lane): void {
    const d = l.deck;
    l.f.vz = 0;
    if (d.steerable) {
      let s: number;
      if (l.f.bot) {
        const ahead = d.ball.x + d.ball.vx * 0.35;
        s = clamp((0.18 - ahead) * 1.6, -1, 1);
      } else s = this.show.input.stick(l.team).x;
      d.steer = Math.abs(s) < 0.15 ? 0 : s;
    } else d.steer = 0;
    if (!d.ball.live) this.toState(l, 'settle');
  }

  private walkBack(l: Lane, dt: number): void {
    const f = l.f;
    const gap = STAND_Z - f.z;
    f.vz = gap > 0.02 ? 1.6 : 0;
    f.z = Math.min(STAND_Z, f.z + f.vz * dt);
    f.vx = 0;
  }

  private clack(l: Lane, strength: number): void {
    if (l.clack > 0) return;
    l.clack = 0.028;
    this.show.audio.play('pin', { vol: clamp(0.3 + strength * 0.12, 0.3, 0.85), pitch: rand(0.85, 1.2) });
  }

  // ═════════════════════════════ rolls ═════════════════════════════

  private count(l: Lane): void {
    const down = l.deck.down();
    l.total += down;
    l.rolls++;
    this.toState(l, 'count');
    this.setScore(l.team, String(l.total));
    const cfg = CONFIG.teams[l.team];
    const a = this.show.audio;
    const top = (cls: string, text: string) => this.popAt(l.x, 1.4, HEAD_Z - 0.9, text, cls);
    if (down === 10) {
      top('big good', 'STRIKE! 🎳');
      a.play('tada');
      a.play('cheer', { vol: 0.6 });
      l.cheer = 1.8;
      this.confetti.emit(tmp.set(l.x, 1.6, HEAD_Z - 1.2), {
        count: 90,
        vel: new THREE.Vector3(0, 5, 0),
        spread: 3.5,
        colors: [cfg.color, '#ffffff', '#ffd23f'],
        size: [0.08, 0.14],
        life: [1.2, 2],
        gravity: 7,
        drag: 0.8,
      });
      this.comment(l.team === 'kids' ? LINES.bowlStrikeKids : LINES.bowlStrikeAdults, true);
    } else if (down === 0) {
      top('bad', l.deck.ball.gutter ? 'RENDESTEN!' : '0 kegler');
      a.play('wrong', { vol: 0.4 });
      if (l.deck.ball.gutter) this.comment(LINES.bowlGutter);
    } else {
      top(down === 9 ? 'good' : '', `${down} ${down === 1 ? 'kegle' : 'kegler'}`);
      a.play('coin', { pitch: 0.8 + down * 0.05 });
      if (down === 9) this.comment(LINES.bowlNine);
    }
    this.updateHolders();
  }

  private nextRoll(l: Lane): void {
    if (l.rolls >= CONFIG.games.bowlRolls) {
      // the last rack stays as it fell
      this.toState(l, 'done');
      l.ball.visible = false;
      l.ballShadow.visible = false;
      return;
    }
    this.toState(l, 'reset');
    this.show.state.passController(l.team);
    this.refreshHolders();
    this.updateHolders();
    if (!this.passSaid) {
      this.passSaid = true;
      this.comment(LINES.duelPass, true);
    }
  }

  /** The sweep: the old pins shrink away, a new rack drops in, the next ball is in the hand. */
  private resetRack(l: Lane): void {
    const t = l.t;
    if (t < 0.4) {
      const s = Math.max(0.001, 1 - ease.inCubic(t / 0.4));
      for (const m of l.pins) m.scale.setScalar(s);
      for (const m of l.shadows) m.scale.multiplyScalar(0.9);
      return;
    }
    if (l.released) {
      l.released = false;
      l.deck.setPins();
      l.deck.ball.live = false;
      l.deck.ball.pit = false;
      l.ballShadow.visible = true;
    }
    const k = Math.min(1, (t - 0.4) / 0.6);
    const drop = (1 - ease.outBounce(k)) * 2.2;
    this.placePins(l);
    for (const m of l.pins) {
      m.scale.setScalar(1);
      m.position.y += drop;
    }
    for (const s of l.shadows) s.scale.multiplyScalar(1 - (drop / 2.2) * 0.6);
    if (k >= 1 && l.f.z >= STAND_Z - 0.01) {
      this.toState(l, 'aim');
      l.botX = rand(-0.45, 0.45);
      l.botWait = rand(0.6, 1.8);
    }
  }

  // ═════════════════════════════ drawing ═════════════════════════════

  private placePins(l: Lane): void {
    l.deck.pins.forEach((p, i) => {
      const m = l.pins[i];
      const sh = l.shadows[i];
      m.visible = true;
      let tilt = p.tilt;
      if (p.wobble > 0) tilt += p.wobble * Math.sin(p.wobbleT * 16) * Math.exp(-p.wobbleT * 2.2);
      const s = Math.sin(Math.min(Math.abs(tilt), HALF_PI));
      // lying down it rests on its belly, not on its middle
      m.position.set(l.x + p.x, p.y + s * PIN_R * 0.95, p.z);
      axis.set(p.dz, 0, -p.dx);
      if (axis.lengthSq() < 1e-6) axis.set(1, 0, 0);
      qA.setFromAxisAngle(axis.normalize(), tilt);
      qB.setFromAxisAngle(UP, p.yaw);
      m.quaternion.copy(qA).multiply(qB);
      m.scale.setScalar(1);
      // the shadow stretches out under a pin as it goes down, and fades while it flies
      sh.visible = !p.pit && !p.gutter;
      const reach = s * PIN_H * 0.42;
      sh.position.set(l.x + p.x + p.dx * reach, 0.012, p.z + p.dz * reach);
      sh.rotation.set(-HALF_PI, 0, Math.atan2(-p.dx, -p.dz));
      const air = clamp(1 - p.y / 2, 0.3, 1);
      sh.scale.set(PIN_R * 1.15 * air, PIN_R * (1.15 + s * 2.4) * air, 1);
    });
  }

  private placeBall(l: Lane, dt: number): void {
    const b = l.deck.ball;
    const m = l.ball;
    m.position.set(l.x + b.x, b.y, b.z);
    const sp = Math.hypot(b.vx, b.vz);
    if (b.live && sp > 0.01) {
      axis.set(-b.vz / sp, 0, b.vx / sp);
      qA.setFromAxisAngle(axis, (sp / BALL_R) * dt);
      m.quaternion.premultiply(qA);
    }
    l.ballShadow.visible = !b.pit && !b.gutter;
    l.ballShadow.position.set(l.x + b.x, 0.014, b.z);
    l.ballShadow.scale.setScalar(BALL_R * 0.95);
  }

  private showArrows(l: Lane): void {
    const on = l.state === 'aim' && this.phase === 'play';
    l.arrows.forEach((m, i) => {
      m.visible = on;
      if (!on) return;
      const d = 1.0 + i * 0.8;
      m.position.set(l.x + l.aimX + Math.sin(l.angle) * d, 0.02, REL_Z - Math.cos(l.angle) * d);
      m.rotation.y = -l.angle;
    });
  }

  /** "🎮 Karla · kast 2 af 4" under each team's name. */
  private updateHolders(): void {
    const R = CONFIG.games.bowlRolls;
    for (const l of this.lanes) {
      const el = this.board.team[l.team].holder;
      el.textContent = l.rolls >= R ? `🎮 alle ${R} kast er brugt` : `🎮 ${this.show.state.holderName(l.team)} · kast ${l.rolls + 1} af ${R}`;
    }
  }
}
