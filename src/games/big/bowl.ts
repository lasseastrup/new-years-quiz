import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KEGLE, KEGLE_TEKST } from '../../content/spil/kegle.ts';
import type { Why } from '../../engine/album.ts';
import type { SfxName } from '../../engine/audio.ts';
import { fair } from '../../engine/fair.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { BTN_COLORS, type Btn, type Slot } from '../../engine/input.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { clamp, ease, el, esc, lerp, pick } from '../../engine/util.ts';
import type { Figure } from '../../figures/figure.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import type { Shoot, Subject } from '../arcade/paparazzi.ts';
import { Trail } from '../arcade/trail.ts';
import { Rng } from '../kit.ts';
import { Build } from '../worlds/kit.ts';
import { BigGame } from './big.ts';
import { LaneCam, type Where } from './bowl-cam.ts';
import { FarShapes } from './bowl-far.ts';
import { Column, together } from './bowl-hud.ts';
import { PAD, Pad, Sign } from './bowl-sign.ts';
import { presentBox } from './court.ts';
import { ballMaterial } from './hazards.ts';
import { BED, buildLane, cross, DECK_END, DECK_Y, DECK_Z, Guide, GUTTER, hurdle, pinGeometry, PIN_Z, runX, runY, shovel, TOP_Z, warning, type LanePlace } from './lanes.ts';
import { PinField, type Ball, type Pin } from './pins.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KEGLEKAMPEN – everybody bowls, all the time and all at once. Each player has
//  a lane, a giant ball and a part of the screen of their own: hold the button
//  while the marker swings, let go in the green, jump onto the ball, steer it
//  down the run by leaning, hop over what's in the way – and be thrown through
//  the pins onto the cushion behind them. If any are left there's a small ball
//  for them: an arrow swings, press at the right moment. New pins, next ball,
//  and nobody ever waits for anybody.
//
//  What the two mates knock over is added together, and a strike lights a lamp in
//  the other one's picture: a strike of their own before it has burnt down
//  counts extra.
//
//  The racks get sillier: a dance, a circus pyramid, a golden pin, a giant,
//  pins that run away. Presents on the run: a giant ball, three balls, a bomb.
// ─────────────────────────────────────────────────────────────────────────────

type State = 'back' | 'aim' | 'run' | 'crash' | 'spare' | 'count' | 'done';
type Rack = 'plain' | 'sway' | 'tower' | 'gold' | 'giant' | 'run' | 'wall';
type Extra = 'big' | 'three' | 'bomb';
/** What a pin looks like. */
type Face = 'calm' | 'scared' | 'goldCalm' | 'goldScared';

/** What stands on the run for the n'th ball (the same for everybody). */
interface Course {
  rack: Rack;
  rocks: { u: number; z: number }[];
  boosts: { u: number; z: number }[];
  gift: { u: number; z: number; kind: Extra } | null;
}

interface Thing {
  o: THREE.Object3D;
  u: number;
  z: number;
  /** Knocked away: how fast, and for how long. */
  v: THREE.Vector3;
  t: number;
}

/** One player's lane, and everything on it. */
interface Lane {
  p: Player;
  /** Which picture from the left it is. */
  col: number;
  /** The middle of the pins (x), and which side of the alley they stand on (−1 = the kids'). */
  mid: number;
  side: number;
  /** Balls thrown so far. */
  n: number;
  state: State;
  t: number;
  // the ten at the end
  field: PinField;
  course: Course;
  rack: Rack;
  shown: number;
  pins: Record<Face, THREE.InstancedMesh>;
  sign: Sign;
  pad: Pad;
  // the push: how long ago the button went down (−1 = not yet), whether it was only tapped, and when it went down again after that
  held: number;
  tapped: boolean;
  again: number;
  /** The buttons have been let go since they were last used. */
  fresh: boolean;
  wasA: boolean;
  wasB: boolean;
  // the ball on the run (from the deck on it's `main`, and physics)
  ball: THREE.Group;
  skin: THREE.Mesh;
  u: number;
  du: number;
  z: number;
  v: number;
  y: number;
  vy: number;
  r: number;
  air: number;
  bomb: boolean;
  fuse: THREE.Object3D;
  extra: { o: THREE.Mesh; u: number; dz: number; b: Ball | null }[];
  main: Ball | null;
  hitT: number;
  gutter: boolean;
  trail: Trail;
  guide: Guide;
  /** The arrow for the small ball, and how long ago it was sent off (−1 = not yet). */
  arrow: THREE.Object3D;
  shot: number;
  rocks: Thing[];
  boosts: Thing[];
  gift: Thing | null;
  // the one on it: jumping on, thrown off
  leap: { from: THREE.Vector3; t: number; flip: boolean } | null;
  fly: Flight | null;
  steps: number;
  wobble: number;
  /** Its own time: slow motion when the pins go. */
  slow: number;
  slowT: number;
  // the picture
  eye: LaneCam;
  where: Where;
  ui: Column;
  /** The rack's name has been on the screen. */
  named: boolean;
  /** Points in all. */
  sum: number;
  rollT: number;
  // the computer's plans: where on the lane, when, and how many seconds its finger is off (like anybody's)
  botAt: number;
  botAim: number;
  botSlip: number;
}

/** Through the air, from the ball to the cushion. */
interface Flight {
  from: THREE.Vector3;
  to: THREE.Vector3;
  vy: number;
  /** Seconds it takes, and seconds since it began (or since the landing). */
  T: number;
  t: number;
  /** How far round on the way: it ends flat on the belly, or flat on the back. */
  turn: number;
  down: boolean;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const sc = new THREE.Vector3();
const qa = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const R = 1.12;
/** The middle of the lanes, from the middle of the alley: the inner ones, and the ones outside them. */
const INNER = 6.3;
const OUTER = 15.9;
/** The steepest pull on the run, and how hard the stick steers. */
const PULL = 21;
const STEER = 25;
/** The marker goes up and down again so many times a second; so far up is the green, and so far to each side it reaches. */
const SWEEP = 0.62;
const SWEET = 0.7;
const GREEN = 0.115;
/** Shorter than this and it was a tap. Those who tap instead of holding are let off: the marker runs on, and their next tap is the one that counts. */
const TAP = 0.25;
/** Seconds: the points are shown, and new pins are put up. */
const COUNT = 0.95;
const BACK = 0.5;
/** Seconds the mate has to follow a strike up with another one (who plays alone follows up their own), and what it gives on top. */
const HOT = 6;
const HOT_ALONE = 12;
const DOUBLE = 5;
/** How high a figure's middle is above its feet. */
const BELLY = 1.62;
/** So many different things stand in the way. */
const HURDLES = 12;
const RACKS: Rack[] = ['plain', 'sway', 'tower', 'gold', 'wall', 'run', 'giant', 'plain', 'run', 'tower', 'gold', 'giant'];
const FACES: Face[] = ['calm', 'scared', 'goldCalm', 'goldScared'];
const PARTY = ['#ff4d6d', '#ffd23f', '#3ddcff', '#7dff6a', '#ffffff'];

/** Where the marker is after the button has been held for `t` seconds: 0 – 1 – 0 … */
const marker = (t: number): number => 1 - Math.abs(((t * SWEEP * 2) % 2) - 1);
/** How far off a finger is (seconds): mostly a little, now and then a lot. */
const slip = (): number => (Math.random() + Math.random() + Math.random() - 1.5) * 0.2;

const SUB: Record<LanePlace, string> = { slik: 'Skumfiduserne ryster af skræk', skov: 'Pingviner i kjole og hvidt', maane: 'Kegler i kredsløb' };

export class BowlGame extends BigGame {
  protected readonly kind = 'bowl';
  readonly fixedSides = true;
  private readonly place: LanePlace;
  /** From the left, as on the screen: the kids' and then the adults'. */
  private lanes: Lane[] = [];
  private courses: Course[] = [];
  /** The pins' shapes, the same on every lane: from close by, and from far away. */
  private shapes!: Record<Face, { near: THREE.BufferGeometry; far: THREE.BufferGeometry; mat: THREE.Material }>;
  /** The place itself, simpler for cameras that are far away from it. */
  private distant: FarShapes | null = null;
  /** Things that stand on the runs: each is only built once, and then copied. */
  private readonly models = new Map<string, THREE.Object3D>();
  /** Arrows on the floors run by this clock. */
  private readonly clock = { value: 0 };
  /** A team's last strike: whose it was, and for how many seconds another one counts extra. */
  private readonly hot: Record<TeamId, { by: Lane | null; t: number }> = { kids: { by: null, t: 0 }, adults: { by: null, t: 0 } };
  /** What Kurt has said in this game, and when. */
  private readonly said = new Map<string, number>();
  /** The one big picture is turning into everybody's own. */
  private entering = false;
  private closing = false;
  private extraBall = false;

  constructor(...a: ConstructorParameters<typeof BigGame>) {
    super(...a);
    this.place = this.worldId === 'skov' || this.worldId === 'maane' ? this.worldId : 'slik';
    this.visits = [0.34, 0.7];
  }

  protected cameras(perTeam: 1 | 2): 1 | 2 | 4 {
    return perTeam === 2 ? 4 : 2;
  }

  protected describe(): ArcadeSpec {
    const p = this.place;
    return {
      title: 'Keglekampen',
      icon: '🎳',
      sub: SUB[p],
      perTeam: 2,
      howTo: [
        { icon: 'A', text: 'Hold nede, og slip i det grønne' },
        { icon: 'stick', text: 'Styr kuglen, når den ruller' },
        { icon: 'A', text: 'Hop over det, der står i vejen' },
      ],
      rules: [KEGLE.rule1, KEGLE.rule2, KEGLE[p]],
      variant: KEGLE[p],
      seconds: CONFIG.games.bowlSeconds,
    };
  }

  private get gravity(): number {
    return this.place === 'maane' ? 11 : 24;
  }

  // ═════════════════════════════ the place ═════════════════════════════

  protected build(): void {
    this.layer.classList.add('bowl');
    // from the left as on the players' card: the kids, then the adults
    const order = TEAM_IDS.flatMap((t) => this.mates(t));
    const four = order.length > 2;
    const w = this.makeStage({
      hx: four ? 22 : 12.5,
      hz: 6.5,
      shadows: four ? 43 : 37,
      // (nothing sticks up through the lanes)
      change: (s) => ({ ...s, ground: (x, z, base) => Math.min(s.ground ? s.ground(x, z, base) : base, Math.abs(x) < 23 && z > 0 && z < 30 ? 0 : 1e3) }),
    });
    w.shadow.focus(v0.set(0, 3, 35));
    shovel(w.root, (four ? OUTER : INNER) + BED + GUTTER + 1);
    this.distant = new FarShapes(w.root, this.show.stage.renderer);
    this.cast();
    const rng = new Rng(17 + this.row);
    for (let i = 0; i < 24; i++) this.courses.push(this.course(i, rng));
    const shape = (scared: boolean, gold: boolean) => {
      const near = pinGeometry(this.place, this.land.mats, scared, gold);
      return { near: near.geo, far: pinGeometry(this.place, this.land.mats, scared, gold, 0.42).geo, mat: near.mat };
    };
    this.shapes = { calm: shape(false, false), scared: shape(true, false), goldCalm: shape(false, true), goldScared: shape(true, true) };

    order.forEach((p, i) => this.lanes.push(this.makeLane(p, i, order.length)));
    this.view.layout = (i) => {
      const j = this.lanes.findIndex((l) => l.p.index === i);
      const k = clamp(this.view.split);
      const edge = (e: number) => (e <= 0 ? 0 : e >= order.length ? 1 : lerp(1, e / order.length, k));
      return { x: edge(j), y: 0, w: edge(j + 1) - edge(j), h: 1 };
    };
    // the lines between the pictures lie under everything else that's written
    for (let j = 1; j < order.length; j++) {
      const cut = el('div', `bw-cut${j * 2 === order.length ? ' mid' : ''}`);
      cut.style.left = `${(j / order.length) * 1920}px`;
      this.layer.prepend(cut);
    }
    // the whole thing from behind the towers: with four players every quarter of this picture has one of them in it
    const top = runY(TOP_Z);
    v0.set(0, top + (four ? 14 : 7.5), TOP_Z + (four ? 27 : 15));
    v1.set(0, 3.2, PIN_Z + 14).sub(v0).setLength(four ? 28 : 17).add(v0); // (sharp on those who stand there)
    this.setHome(v0.clone(), v1.clone(), 44);
    for (const l of this.lanes) this.nextBall(l, true);
    // (hurdles and presents come later on: all of them ready now, or the picture stops when they do)
    for (let k = 0; k < HURDLES; k++) this.inStock(this.aHurdle(k));
    for (const k of ['big', 'three', 'bomb'] as const) this.inStock(this.aPresent(k));
  }

  /** The n'th ball's obstacles: a little more each time. */
  private course(i: number, rng: Rng): Course {
    const c: Course = { rack: RACKS[i % RACKS.length], rocks: [], boosts: [], gift: null };
    const spots = [43.5, 39, 29.5, 25, 15.5].map((z) => z + PIN_Z);
    const n = Math.min(4, i < 1 ? 0 : 1 + Math.floor(i / 2));
    const taken = new Set<number>();
    const take = () => {
      let k = 0;
      do k = Math.floor(rng.next() * spots.length);
      while (taken.has(k));
      taken.add(k);
      return spots[k];
    };
    for (let k = 0; k < n; k++) c.rocks.push({ u: rng.pick([-1.3, 0, 1.3]) + rng.range(-0.25, 0.25), z: take() });
    if (i % 2 === 1 || i > 5) c.gift = { u: rng.pick([-1.2, 0, 1.2]), z: taken.size < 5 ? take() : PIN_Z + 22, kind: (['big', 'three', 'bomb'] as const)[Math.floor(i / 2) % 3] };
    if (i % 3 !== 1 && taken.size < 5) c.boosts.push({ u: rng.pick([-1.2, 0, 1.2]), z: take() });
    return c;
  }

  private makeLane(p: Player, col: number, of: number): Lane {
    const { mats } = this.land;
    const { color, team } = p;
    const side = team === 'kids' ? -1 : 1;
    const inside = of < 4 || col === 1 || col === 2;
    const mid = side * (inside ? INNER : OUTER);
    this.plant(buildLane(this.place, mats, mid, color, fair.has('bowlBumpers', team)));
    const sign = new Sign(this.place, mats, mid, color, p.name);
    this.plant(sign.root);
    const pad = new Pad(this.place, mats, mid, color);
    this.plant(pad.root);

    const ball = new THREE.Group();
    const skin = new THREE.Mesh(new THREE.SphereGeometry(1, 48, 32), ballMaterial(this.place === 'slik' ? 'mint' : this.place === 'skov' ? 'snow' : 'disco', { uTeam: { value: new THREE.Color(color) }, uGlow: { value: this.place === 'maane' ? 0.2 : 0.6 } }));
    ball.add(skin);
    // the fuse, for when it's a bomb
    const fuse = new THREE.Group();
    const b = new Build();
    b.add(mats.get('metal'), new THREE.CylinderGeometry(0.2, 0.24, 0.2, 18), '#6d7382', [0, 1.02, 0]);
    b.add(mats.get('cloth', 0.3), new THREE.CylinderGeometry(0.05, 0.05, 0.5, 8), '#f1e3c2', [0.05, 1.3, 0], [0, 0, -0.3]);
    b.into(fuse);
    fuse.visible = false;
    skin.add(fuse);
    this.plant(ball);

    const pins = {} as Lane['pins'];
    for (const k of FACES) {
      const s = this.shapes[k];
      const im = new THREE.InstancedMesh(s.near, s.mat, k.startsWith('gold') ? 2 : 14);
      // (wherever they fly, they're not further away than this from where they stood)
      im.boundingSphere = new THREE.Sphere(new THREE.Vector3(mid, 4, PIN_Z - 1), 13);
      im.count = 0;
      this.plant(im);
      pins[k] = im;
    }

    const field = new PinField({ bed: BED, gutter: GUTTER, end: DECK_END - PIN_Z, height: DECK_Y, pad: { from: PAD.z + PAD.deep / 2 - PIN_Z, to: PAD.z - PAD.deep / 2 - PIN_Z, half: PAD.wide / 2, y: PAD.high - DECK_Y } });
    field.gravity = this.gravity;
    const green = GREEN * fair.of('bowlAim', team);
    const wide = 1920 / of;
    const l: Lane = {
      p,
      col,
      mid,
      side,
      n: -1,
      state: 'aim',
      t: 0,
      field,
      course: this.courses[0],
      rack: 'plain',
      shown: 0,
      pins,
      sign,
      pad,
      held: -1,
      tapped: false,
      again: -1,
      fresh: true,
      wasA: false,
      wasB: false,
      ball,
      skin,
      u: 0,
      du: 0,
      z: TOP_Z + 1.6,
      v: 0,
      y: 0,
      vy: 0,
      r: R,
      air: 0,
      bomb: false,
      fuse,
      extra: [],
      main: null,
      hitT: -1,
      gutter: false,
      trail: new Trail(26, color),
      guide: new Guide(color),
      arrow: boostPad(color, this.clock, 1.3, 9),
      shot: -1,
      rocks: [],
      boosts: [],
      gift: null,
      leap: null,
      fly: null,
      steps: 0,
      wobble: 0,
      slow: 1,
      slowT: 0,
      eye: new LaneCam(this.view.cams[p.index], this.view.own[p.index], of > 2, col),
      where: 'top',
      ui: new Column(this.show, this.layer, p, { x: col * wide, w: wide, green: [SWEET - green, SWEET + green] }),
      named: false,
      sum: 0,
      rollT: 0,
      botAt: 0,
      botAim: 0,
      botSlip: 0,
    };
    field.onHit = (power, at) => this.pinHit(l, power, at);
    field.onDown = (pin) => this.pinDown(l, pin);
    l.arrow.visible = false;
    this.view.scene.add(l.trail.mesh, l.guide.mesh, l.arrow);
    return l;
  }

  private plant<T extends THREE.Object3D>(o: T): T {
    enableShadows(o);
    this.view.scene.add(o);
    return o;
  }
  /** A copy of something that stands on the runs. */
  private copy(name: string, make: () => THREE.Object3D): THREE.Object3D {
    let m = this.models.get(name);
    if (!m) {
      this.models.set(name, (m = make()));
      enableShadows(m);
    }
    const o = m.clone();
    this.view.scene.add(o);
    return o;
  }

  /** Sharp on the towers, where everybody stands ready. */
  protected settleFocus(amount = 0.35): void {
    const h = this.homeShot;
    Object.assign(this.view.pipe.dof, { amount, focus: h.pos.distanceTo(h.look), range: 15 });
  }

  /**
   * The way in: the whole place first – and then the big picture turns out to be
   * several. It's cut up where nobody can see it: at that moment every camera stands
   * in the same spot and shows its own slice, and only then they fly to their players.
   */
  protected async arrive(): Promise<void> {
    this.view.split = 0;
    await super.arrive();
    const from = this.homeShot;
    const { dof } = this.view.pipe;
    const soft = dof.amount;
    this.ownCamera = this.entering = true;
    this.view.split = 1;
    const mid = (this.lanes.length - 1) / 2;
    const fly = (k: number) => {
      dof.amount = soft * Math.max(0, 1 - k * 3);
      for (const l of this.lanes) l.eye.enter(from, l.col - mid, k, l);
    };
    fly(0);
    this.layer.classList.add('cut');
    this.sound('whoosh', { pitch: 0.8 });
    await this.tl.tween(1.2, fly, ease.inOutCubic);
    this.entering = false;
    for (const l of this.lanes) l.ui.hello(true);
    this.sound('join', { vol: 0.5 });
  }

  protected begin(): void {
    for (const l of this.lanes) {
      l.ui.hello(false);
      this.go(l, 'aim');
    }
  }

  // ═════════════════════════════ a new ball ═════════════════════════════

  private nextBall(l: Lane, first = false): void {
    l.n++;
    l.course = this.courses[l.n % this.courses.length];
    l.where = 'top';
    l.held = l.again = -1;
    l.tapped = l.named = l.gutter = l.bomb = l.fuse.visible = false;
    l.u = l.du = l.v = l.vy = l.air = 0;
    l.z = TOP_Z + 1.6;
    l.r = R;
    l.y = runY(TOP_Z);
    l.main = l.fly = l.leap = null;
    l.hitT = l.shot = -1;
    l.botAim = 0.25 + Math.random() * 0.9;
    l.botAt = (Math.random() - 0.5) * 1.5;
    l.botSlip = slip();
    l.trail.cut();
    l.trail.strength = 0;
    l.arrow.visible = false;
    l.field.balls.length = 0;
    for (const e of l.extra) e.o.removeFromParent();
    l.extra = [];
    l.skin.quaternion.identity();
    l.ball.visible = true;
    l.ui.power(0, false);
    this.layCourse(l);
    this.rackUp(l);
    const { fig } = l.p;
    fig.play(null);
    fig.pose({});
    this.go(l, first ? 'aim' : 'back');
  }

  private aHurdle(kind: number): THREE.Object3D {
    return this.copy(`rock${kind}`, () => {
      const o = hurdle(this.place, this.land.mats, kind);
      const w = warning();
      w.position.y = 3;
      o.add(w);
      return o;
    });
  }
  private aPresent(kind: 'big' | 'three' | 'bomb'): THREE.Object3D {
    const colors = { big: ['#dc3d94', '#ffd76a'], three: ['#2a9fb8', '#fff3dc'], bomb: ['#2b2f3c', '#ff8a2a'] }[kind] as [string, string];
    return this.copy(kind, () => presentBox(this.land.mats, colors));
  }

  private layCourse(l: Lane): void {
    for (const t of [...l.rocks, ...l.boosts, ...(l.gift ? [l.gift] : [])]) t.o.removeFromParent();
    const put = (o: THREE.Object3D, u: number, z: number, lift = 0): Thing => {
      const m = u * -l.side; // mirrored, so both teams have it equally hard
      const slope = Math.atan2(runY(z - 0.4) - runY(z + 0.4), 0.8);
      o.position.set(runX(z, l.mid) + m, runY(z) + cross(m) + lift, z);
      o.rotation.x = -slope;
      return { o, u: m, z, v: new THREE.Vector3(), t: -1 };
    };
    l.rocks = l.course.rocks.map((r, i) => {
      const t = put(this.aHurdle((i + l.n) % HURDLES), r.u, r.z);
      t.o.userData.warn = t.o.children.find((o) => (o as THREE.Sprite).isSprite);
      return t;
    });
    l.boosts = l.course.boosts.map((r) => put(this.copy(`boost ${l.p.team}`, () => boostPad(l.p.color, this.clock)), r.u, r.z, 0.06));
    const g = l.course.gift;
    l.gift = null;
    if (!g) return;
    l.gift = put(this.aPresent(g.kind), g.u, g.z);
    l.gift.o.scale.setScalar(0.8);
  }

  private rackUp(l: Lane): void {
    const rack = l.course.rack;
    l.rack = rack;
    l.shown = 0;
    const list: Parameters<PinField['set']>[0] = [];
    const S = 1.85;
    const row = (k: number) => 3.2 - k * S * 0.87;
    if (rack === 'plain' || rack === 'sway' || rack === 'run') for (let r = 0; r < 4; r++) for (let i = 0; i <= r; i++) list.push({ x: (i - r / 2) * S, z: row(r), turn: (Math.random() - 0.5) * 0.5 });
    else if (rack === 'tower') {
      // standing on each other's heads: 4 – 3 – 2 – 1
      for (let k = 0; k < 4; k++) for (let i = 0; i < 4 - k; i++) list.push({ x: (i - (3 - k) / 2) * 1.12, y: k * 2.2, z: 1.2, rests: k > 0 });
    } else if (rack === 'gold') {
      list.push({ x: 0, z: 0.4, worth: 5, gold: true });
      for (let i = 0; i < 9; i++) list.push({ x: Math.sin((i / 9) * 6.283) * 2.1, z: 0.4 + Math.cos((i / 9) * 6.283) * 2.1, turn: 0 });
    } else if (rack === 'giant') {
      list.push({ x: 0, z: -0.6, size: 1.85, worth: 5 });
      for (const [x, z] of [[-1.9, 2.4], [0, 3], [1.9, 2.4], [-2.5, 0.2], [2.5, 0.2]] as const) list.push({ x, z });
    } else for (let r = 0; r < 2; r++) for (let i = 0; i < 5 - r; i++) list.push({ x: (i - (4 - r) / 2) * 1.36, z: 2.2 - r * 1.5 });
    l.field.set(list);
    l.ui.rack(list.length);
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected tick(dt: number): void {
    this.clock.value += dt;
    for (const team of TEAM_IDS) this.hot[team].t = Math.max(0, this.hot[team].t - dt);
    for (const l of this.lanes) {
      if (l.slowT > 0) l.slowT -= dt;
      else l.slow += (1 - l.slow) * Math.min(1, dt * 5);
      const h = dt * l.slow;
      const pace = fair.of('bowlPace', l.p.team);
      l.t += h;
      if (!l.p.a) l.fresh = true;
      switch (l.state) {
        case 'back':
          if (l.t > BACK / pace) this.go(l, 'aim');
          break;
        case 'aim':
          this.aim(l, h);
          break;
        case 'run':
          this.down(l, h);
          break;
        case 'crash':
          this.crash(l, h);
          break;
        case 'spare':
          this.spare(l, h);
          break;
        case 'count':
          if (l.t > COUNT / pace) {
            if (this.closing) this.finish(l);
            else this.nextBall(l);
          }
          break;
        case 'done':
          break;
      }
      l.wasA = l.p.a;
      l.wasB = l.p.b;
      this.steerPins(l);
      l.field.update(h);
      this.flyRider(l, h);
      this.moveThings(l, h);
      this.animate(l, h);
      l.eye.update(dt, l.where, l, l.t, this.shaking);
      l.ui.double(this.canDouble(l) ? this.hot[l.p.team].t / this.hotTime : 0);
      l.ui.update(dt);
    }
    if (this.closing && this.lanes.every((l) => l.state === 'done')) this.decide();
  }

  /** A strike counts extra for this player now, because the mate has just made one. */
  private canDouble(l: Lane): boolean {
    const { by, t } = this.hot[l.p.team];
    return t > 0 && l.state !== 'done' && (this.perTeam === 1 || by !== l);
  }
  private get hotTime(): number {
    return this.perTeam === 1 ? HOT_ALONE : HOT;
  }

  private go(l: Lane, s: State): void {
    l.state = s;
    l.t = 0;
    if (s === 'aim' && this.phase === 'play') l.ui.mode('aim', this.key(l.p, KEGLE_TEKST.hold));
    else if (s === 'run') l.ui.mode('roll', l.n < 2 ? this.key(l.p, KEGLE_TEKST.steer, true) : '');
    else if (s === 'spare') l.ui.mode('spare', this.key(l.p, KEGLE_TEKST.spareTip));
    else if (s === 'done') l.ui.mode('over');
    else l.ui.mode('wait');
  }

  /** The time is up: balls on their way may finish. */
  protected timeUp(): void {
    if (this.closing) return;
    this.closing = true;
    this.left = Infinity;
    this.sound('bell');
    this.comment(KEGLE.last, true);
    this.message('TIDEN ER GÅET!', 'warn', 1.6);
    for (const l of this.lanes) if (l.state === 'aim' || l.state === 'back') this.finish(l);
  }
  private finish(l: Lane): void {
    this.go(l, 'done');
    l.p.fig.mood('happy', 3);
  }
  private decide(): void {
    const { kids, adults } = this.score;
    if (kids !== adults) return this.win(kids > adults ? 'kids' : 'adults');
    if (this.extraBall) return this.win(null);
    // one more each, and the same one for everybody: ten pins, and nothing in the way
    this.extraBall = true;
    this.message('OMKAST! ⚔️', 'good', 2, 'Én kugle til hver');
    this.comment(KEGLE.tie, true);
    for (const l of this.lanes) {
      l.n = this.courses.length - 1;
      this.nextBall(l);
    }
  }

  /** At the top: hold the button while the marker goes up and down, and let go in the green. */
  private aim(l: Lane, dt: number): void {
    const { p } = l;
    l.u = clamp(l.u + p.move.x * 3 * dt, -1.4, 1.4);
    if (l.held < 0) {
      // (those who fall asleep up there are sent off all the same)
      if (!(p.a && l.fresh) && l.t < 6) return;
      l.held = 0;
      p.fig.play(null);
      l.ui.mode('hold', KEGLE_TEKST.slip);
      this.hear('click', 0.5, 1.3);
      return;
    }
    l.held += dt;
    const green = GREEN * fair.of('bowlAim', p.team);
    l.ui.power(marker(l.held), Math.abs(marker(l.held) - SWEET) < green);
    if (l.tapped && p.a && !l.wasA) l.again = l.held;
    const up = l.wasA && !p.a;
    if (up && !l.tapped && l.held < TAP) {
      l.tapped = true;
      return;
    }
    if (!up && l.held < 4.5) return;
    // (a tap means the moment it went down, and holding means the moment it's let go)
    const off = Math.abs(marker(l.again >= 0 && l.held - l.again < TAP ? l.again : l.held) - SWEET);
    const good = off < green;

    // off it goes, with the player after it
    l.v = good ? 14.5 : 11.5 - off * 6;
    l.fresh = false;
    l.where = 'run';
    l.leap = { from: p.fig.root.position.clone(), t: 0, flip: good };
    this.go(l, 'run');
    l.ui.say(good ? KEGLE_TEKST.perfect : off > 0.36 ? KEGLE_TEKST.weak : '', good ? 'good' : 'dim', 0.75, 'high');
    this.hear(good ? 'perfect' : 'whoosh', 0.6);
    this.hear('roll', 0.7, 0.9);
    p.fig.mood(good ? 'happy' : 'effort', 1);
    this.show.input.rumble(p.team, 0.4, good ? 0.8 : 0.3, 140, p.slot);
    if (good) {
      this.show.state.count(p.member, 'perfects');
      if (Math.random() < 0.15) this.remark(KEGLE.perfect);
    }
    const line = ({ tower: KEGLE.tower, giant: KEGLE.giant, gold: KEGLE.gold, run: KEGLE.run } as Partial<Record<Rack, string>>)[l.rack];
    if (line && this.show.state.firstTime(`bowl:${l.rack}`)) this.comment(line);
  }

  /** Down the run. */
  private down(l: Lane, dt: number): void {
    const { p } = l;
    // what's waiting down there
    if (!l.named && l.t > 0.85) {
      l.named = true;
      l.ui.say(KEGLE_TEKST.racks[l.rack] ?? '', 'dim', 1.1, 'high');
    }
    const slope = (runY(l.z) - runY(l.z - 0.3)) / 0.3;
    l.v += (slope * PULL - l.v * 0.16) * dt;
    l.v = Math.max(8.5, Math.min(27, l.v));
    const x0 = runX(l.z, l.mid);
    l.z -= l.v * dt;
    const ground = l.y <= runY(l.z) + cross(l.u) + 0.05;
    // up and down: over the bumps it takes off by itself
    const f = runY(l.z) + cross(l.u);
    l.vy -= this.gravity * dt;
    l.y += l.vy * dt;
    if (l.y <= f) {
      if (l.air > 0.25) {
        this.hear('bump', 0.6, 0.7);
        l.eye.shake = Math.max(l.eye.shake, 0.3);
        this.puffAt(l, 6);
        l.wobble = Math.min(1, l.wobble + 0.35);
        this.show.input.rumble(p.team, 0.4, 0.2, 90, p.slot);
      }
      l.air = 0;
      l.vy = Math.max(l.vy, (f - l.y) / Math.max(dt, 1e-3) > 0 ? -slope * l.v : l.vy);
      l.vy = Math.max(-slope * l.v, l.vy > 0 ? l.vy : -1e3);
      l.y = f;
    } else l.air += dt;
    // sideways: the stick, the bends and the rim
    const bend = runX(l.z, l.mid) - x0;
    const away = Math.sign(l.u) * Math.max(0, Math.abs(l.u) - 1.35) * 32;
    l.du += (p.move.x * STEER * (ground ? 1 : 0.45) - away) * dt - bend * 0.55;
    l.du *= Math.exp(-dt * 2.4);
    l.u += l.du * dt;
    if (Math.abs(l.u) > 2.15) {
      l.u = Math.sign(l.u) * 2.15;
      if (Math.abs(l.du) > 3) {
        this.hear('bump', 0.45, 1.1);
        l.wobble = Math.min(1, l.wobble + 0.3);
        l.v *= 0.94;
      }
      l.du *= -0.45;
    }
    // hop
    if (((p.a && !l.wasA) || (p.b && !l.wasB)) && ground) {
      l.vy = Math.max(l.vy, 0) + (this.place === 'maane' ? 5.6 : 8);
      l.y += 0.06;
      l.air = 0.01;
      this.hear('boing', 0.5, 0.95 + Math.random() * 0.1);
    }
    l.rollT -= dt * l.v;
    if (l.rollT < 0 && ground) {
      l.rollT = 5.5;
      this.hear('roll', 0.2, 0.7 + l.v * 0.02);
    }
    // what stands in the way, and what lies about
    const lift = l.y - f;
    for (const r of l.rocks) {
      if (r.t >= 0 || Math.abs(r.z - l.z) > l.r + 0.4 || Math.abs(r.u - l.u) > l.r * 0.72 + 0.62 || lift > 1) continue;
      r.t = 0;
      r.v.set((r.u - l.u) * 5 + (Math.random() - 0.5) * 4, 8 + Math.random() * 4, -l.v * 0.75);
      if (l.r <= R * 1.2) {
        l.v *= 0.6;
        l.du += (l.u > r.u ? 1 : -1) * 4;
        l.wobble = 1;
      }
      l.eye.shake = 0.6;
      this.hear('thud', 0.8, 1.1);
      this.hear(this.place === 'slik' ? 'squish' : this.place === 'skov' ? 'crunch' : 'shatter', 0.8);
      this.show.input.rumble(p.team, 0.8, 0.5, 200, p.slot);
      this.bits.emit(r.o.position, { count: 26, colors: this.place === 'slik' ? ['#ff4d6d', '#ffffff', '#ffd23f'] : this.place === 'skov' ? ['#ffffff', '#dbe9ff'] : ['#59f0e0', '#c98bff', '#ffffff'], size: [0.14, 0.32], life: [0.5, 1], spread: 8, vel: v1.set(0, 6, -l.v * 0.4), gravity: 18, drag: 0.8 });
    }
    for (const b of l.boosts) {
      if (b.t >= 0 || Math.abs(b.z - l.z) > 1.1 || Math.abs(b.u - l.u) > 1.35 || lift > 0.7) continue;
      b.t = 0;
      l.v = Math.min(27, l.v + 7);
      this.hear('swoosh-up', 0.5, 1.4);
      this.view.own[p.index].zoom = 0.45;
      this.show.input.rumble(p.team, 0.2, 0.8, 220, p.slot);
    }
    const { gift } = l;
    if (gift && gift.t < 0 && Math.abs(gift.z - l.z) < l.r + 0.5 && Math.abs(gift.u - l.u) < l.r * 0.7 + 0.75 && lift < 1.6) {
      gift.t = 0;
      gift.o.visible = false;
      this.unwrap(l, l.course.gift!.kind, gift.o.position);
    }
    l.trail.add(v0.set(runX(l.z, l.mid) + l.u, l.y + 0.25, l.z), 0.75 * l.r);
    if (l.z <= DECK_Z - 1) this.toDeck(l);
  }

  private unwrap(l: Lane, kind: Extra, at: THREE.Vector3): void {
    this.hear('coin');
    this.hear('tada', 0.35, 1.3);
    this.bits.emit(at, { count: 40, colors: PARTY, size: [0.14, 0.26], life: [0.6, 1.1], spread: 7, vel: v1.set(0, 6, -l.v * 0.6), gravity: 14, drag: 1 });
    l.ui.say(KEGLE_TEKST[kind], 'good', 1, 'high');
    this.show.state.count(l.p.member, 'treasure');
    if (kind === 'big') {
      void this.tl.tween(0.45, (v) => (l.r = R * (1 + 0.62 * v)), ease.outBack);
      this.remark(KEGLE.big, 99);
      this.hear('pump', 0.8);
    } else if (kind === 'bomb') {
      l.bomb = l.fuse.visible = true;
      this.remark(KEGLE.bomb, 99);
    } else {
      this.remark(KEGLE.three, 99);
      for (const s of [-1, 1]) l.extra.push({ o: this.another(l, 0.72), u: clamp(l.u + s * 1.5, -2.1, 2.1), dz: 0.9, b: null });
    }
  }

  /** One more ball of the same kind. */
  private another(l: Lane, r: number): THREE.Mesh {
    const o = new THREE.Mesh(l.skin.geometry, l.skin.material);
    o.scale.setScalar(r);
    return this.plant(o);
  }

  /** The ball leaves the run: from here it's physics (where the middle of the lane and of the pins is 0). */
  private toDeck(l: Lane): void {
    const x = runX(l.z, l.mid) + l.u - l.mid;
    const z = l.z - PIN_Z;
    const mass = l.r > R * 1.2 ? 30 : 5.5;
    l.main = { pos: new THREE.Vector3(x, Math.max(l.r, l.y - DECK_Y + l.r), z), v: new THREE.Vector3(l.du * 0.8, Math.min(l.vy, 3), -l.v), w: new THREE.Vector3(), r: l.r, mass, on: true };
    l.field.balls.push(l.main);
    for (const e of l.extra) {
      e.b = { pos: new THREE.Vector3(e.u, 0.85, z + e.dz), v: new THREE.Vector3((Math.random() - 0.5) * 2 - e.u * 0.3, 0, -l.v * 0.97), w: new THREE.Vector3(), r: 0.72 * R, mass: 4, on: true };
      l.field.balls.push(e.b);
    }
    l.where = 'pins';
    this.go(l, 'crash');
  }

  private crash(l: Lane, dt: number): void {
    const b = l.main!;
    const { p } = l;
    // a last bit of steering, until the first pin
    if (l.hitT < 0 && b.pos.z > 3.5 && !l.gutter) b.v.x += p.move.x * STEER * 0.5 * dt;
    const edge = BED - 0.1;
    if (!l.gutter && Math.abs(b.pos.x) > edge - 0.35 && b.pos.z > DECK_END - PIN_Z + 0.4) {
      const s = Math.sign(b.pos.x);
      if (fair.has('bowlBumpers', p.team)) {
        b.pos.x = s * (edge - 0.35);
        if (b.v.x * s > 0) {
          b.v.x *= -0.6;
          this.hear('squeak', 0.4);
        }
      } else if (Math.abs(b.pos.x) > edge + 0.1 && b.pos.z > -1) {
        l.gutter = true;
        b.r = Math.min(b.r, 0.95);
        if (l.hitT < 0) {
          l.ui.say(KEGLE_TEKST.gutter, 'bad', 1.3, 'low');
          this.remark(KEGLE.gutter);
          this.hear('thud', 0.7, 0.7);
        }
      }
    }
    if (!l.fly && (b.pos.z < 5.2 || l.gutter)) this.throwOff(l, b);
    if (l.hitT >= 0) l.hitT += dt;
    const long = this.place === 'maane' ? 1.9 : 1.6;
    const over = l.hitT > long || (l.hitT > 0.9 && l.field.quiet) || (l.hitT < 0 && l.t > 1.6);
    if (!over) return;
    l.fresh = false;
    if (l.field.pins.every((q) => q.down)) this.count(l);
    else this.toSpare(l);
  }

  /** Balls don't lie down on the cushion: they hop over it, and out of the picture. */
  private overPad(l: Lane): void {
    for (const b of l.field.balls) {
      if (!b.on || b.pos.z > -3.4) continue;
      if (b.pos.z < -9.4) {
        b.on = false;
        this.smoke.emit(v0.set(b.pos.x + l.mid, b.pos.y + DECK_Y, b.pos.z + PIN_Z), { count: 8, colors: ['#ffffff'], size: [0.7, 1.5], life: [0.3, 0.6], spread: 3, drag: 3, grow: 1.8 });
        continue;
      }
      if (b.over) continue;
      b.over = true;
      b.v.y = Math.max(b.v.y, 8.8 * Math.sqrt(this.gravity / 24));
      b.v.z = Math.min(b.v.z, -9);
      l.pad.land(3);
      this.hear('boing', 0.35, 0.7);
    }
  }

  /** The one on top is thrown off, in a high arch that ends on the cushion. */
  private throwOff(l: Lane, b: Ball): void {
    const { p } = l;
    const from = new THREE.Vector3(b.pos.x + l.mid, b.pos.y + DECK_Y + b.r + BELLY, b.pos.z + PIN_Z);
    const to = new THREE.Vector3(l.mid + (Math.random() - 0.5) * 2.6, PAD.high + 0.5, PAD.z);
    const vy = this.place === 'maane' ? 6.5 : 9.5;
    const g = this.gravity * 0.85;
    const T = (vy + Math.sqrt(vy * vy + 2 * g * (from.y - to.y))) / g;
    l.fly = { from, to, vy, T, t: 0, turn: Math.PI * (Math.random() < 0.6 ? 2.5 : 1.5), down: false };
    l.leap = null;
    p.fig.mood('wow', 2);
    this.hear('whistle', 0.35, 1.2);
    this.show.input.rumble(p.team, 0.8, 0.8, 300, p.slot);
  }

  /** Some are left: the fallen ones are swept away, and there's a small ball for the rest. */
  private toSpare(l: Lane): void {
    this.go(l, 'spare');
    l.where = 'spare';
    for (const p of l.field.pins) {
      if (!p.down) continue;
      p.on = false;
      if (p.pos.z < DECK_END - PIN_Z - 1.5) continue;
      this.smoke.emit(v0.set(p.pos.x + l.mid, p.pos.y + DECK_Y, p.pos.z + PIN_Z), { count: 5, colors: ['#ffffff'], size: [0.5, 1], life: [0.25, 0.5], spread: 3, drag: 3, grow: 1.8 });
    }
    l.botAim = 0.35 + Math.random() * 0.9;
    l.botSlip = slip();
    l.arrow.visible = true;
    l.ui.say(KEGLE_TEKST.spareBall, 'dim', 0.9);
    this.hear('join', 0.5);
    if (this.show.state.firstTime('bowl:spare')) this.comment(KEGLE.spare);
  }

  /** Where the arrow for the small ball points after t seconds. */
  private swing(l: Lane, t: number): number {
    return l.side * Math.sin(t * 2.2 + 1) * (BED - 0.45);
  }

  private spare(l: Lane, dt: number): void {
    const { p } = l;
    const x = this.swing(l, l.t);
    if (l.shot < 0) {
      l.arrow.position.set(l.mid + x, DECK_Y + 0.05, PIN_Z + 4);
      if (!(p.a && l.fresh && l.t > 0.12) && l.t < 3) return;
      l.shot = 0;
      l.fresh = false;
      l.arrow.visible = false;
      l.ui.mode('wait');
      const b: Ball = { pos: new THREE.Vector3(x, 1.3, 8.8), v: new THREE.Vector3(0, 1.5, -27), w: new THREE.Vector3(), r: 0.6 * fair.of('bowlAim', p.team), mass: 5, on: true };
      l.extra.push({ o: this.another(l, b.r), u: x, dz: 0, b });
      l.field.balls.push(b);
      this.hear('launch', 0.5, 1.3);
      this.hear('boom', 0.4, 1.6);
      l.eye.shake = 0.4;
      this.smoke.emit(v0.set(l.mid + x, DECK_Y + 1.2, PIN_Z + 8.2), { count: 12, colors: ['#ffffff'], size: [0.6, 1.3], life: [0.3, 0.7], spread: 4, vel: v1.set(0, 1, -6), drag: 3, grow: 2 });
      this.show.input.rumble(p.team, 0.6, 0.6, 160, p.slot);
      return;
    }
    l.shot += dt;
    if (l.shot > (this.place === 'maane' ? 1.9 : 1.5) || (l.shot > 0.8 && l.field.quiet)) this.count(l);
  }

  /**
   * The photographer stands behind the pins and looks up the run: from there he sees
   * the one who comes flying through them, and everything the players have come down.
   */
  protected photograph(_p: Subject, why: Why, s: Shoot): boolean {
    const flying = why === 'falls';
    s.az = Math.PI + (Math.random() - 0.5) * (flying ? 0.7 : 1.1);
    s.up = flying ? -0.06 + Math.random() * 0.16 : 0.04 + Math.random() * 0.1;
    s.dist *= flying ? 1.15 : 1;
    s.fov = 42;
    s.blur = 0.55;
    s.turn = flying ? 0 : 1;
    if (flying) s.worth = 1.5;
    // (whoever lives here sits right behind the pins to see it all, and so does he)
    if (this.land.resident) s.hide.push(this.land.resident.root);
    return true;
  }

  private pinHit(l: Lane, power: number, at: THREE.Vector3): void {
    if (this.phase !== 'play') return;
    if (l.hitT < 0 && l.state === 'crash') {
      l.hitT = 0;
      l.slow = 0.36;
      l.slowT = 0.45;
      l.eye.shake = 0.8;
      l.sign.rock(1.6);
      this.hear('pin');
      this.hear('boom', 0.35, 1.3);
      this.paparazzi.seen(l.p.member, 'falls');
      this.show.input.rumble(l.p.team, 0.9, 0.9, 260, l.p.slot);
      if (l.bomb) {
        l.bomb = l.fuse.visible = false;
        this.boom(v0.set(at.x + l.mid, at.y + DECK_Y, at.z + PIN_Z).clone(), { size: 1.6 });
        l.eye.shake = 1;
        l.field.blast(v1.set(at.x, 0.2, at.z), 7.5, 21);
      }
      this.bits.emit(v0.set(at.x + l.mid, at.y + DECK_Y + 0.6, at.z + PIN_Z), { count: 26, colors: ['#ffffff', l.p.color, '#ffe27a'], size: [0.12, 0.26], life: [0.5, 1], spread: 9, vel: v1.set(0, 5, -4), gravity: 16, drag: 0.8 });
    } else if (power > 2.5 && Math.random() < 0.4) this.hear('pin', Math.min(0.8, power * 0.09), 0.8 + Math.random() * 0.5);
  }

  private pinDown(l: Lane, pin: Pin): void {
    if (this.phase !== 'play') return;
    // (one that took its time to fall, and does it after all when they've been counted)
    if (l.state === 'count') {
      this.give(l, pin.worth);
      this.show.state.count(l.p.member, 'hits');
    }
    l.shown++;
    l.ui.fallen(l.shown);
    this.hear('pop', 0.3, 0.8 + l.shown * 0.09);
    if (l.state === 'crash' || l.state === 'spare') l.ui.say(String(l.shown), '', 0.9, 'low');
  }

  private count(l: Lane): void {
    const { p } = l;
    const { pins } = l.field;
    const down = pins.filter((q) => q.down);
    const pts = down.reduce((s, q) => s + q.worth, 0);
    const all = down.length === pins.length;
    const { state } = this.show;
    this.go(l, 'count');
    state.count(p.member, 'hits', down.length);
    if (all && l.shot >= 0) {
      l.ui.say(KEGLE_TEKST.spare, 'strike', 1.2, 'low', `${pts} + 3`);
      this.give(l, pts + 3);
      this.hear('tada', 0.6);
      this.remark([KEGLE.spare1, KEGLE.spare2]);
      this.confetti(l, 45);
      p.fig.mood('happy', 2);
      state.count(p.member, 'saves');
    } else if (all) {
      const twice = this.canDouble(l);
      this.hot[p.team] = { by: l, t: this.hotTime };
      this.give(l, pts + 5 + (twice ? DOUBLE : 0));
      this.confetti(l, 100);
      l.sign.rock(3);
      p.fig.mood('happy', 2);
      if (twice) this.twice(l);
      else {
        l.ui.say(KEGLE_TEKST.strike, 'strike', 1.2, 'low', `${pts} + 5`);
        this.hear('fanfare', 0.45);
        this.hear('cheer', 0.45);
        this.remark([KEGLE.strike1, KEGLE.strike2, KEGLE.strike3]);
      }
      state.count(p.member, 'strikes');
    } else if (!pts) {
      l.ui.say(KEGLE_TEKST.none, 'bad', 1.1, 'low');
      this.hear('wrong', 0.5);
      if (!l.gutter) this.remark([KEGLE.none1, KEGLE.none2]);
      p.fig.mood('sad', 2);
    } else {
      this.give(l, pts);
      this.hear('coin');
    }
  }

  /** Points for the team; the player's own number counts them, too. */
  private give(l: Lane, pts: number): void {
    l.sum += pts;
    l.ui.points(l.sum, pts);
    l.sign.set(l.sum);
    this.addPoints(l.p.team, pts);
  }

  /** The team's second strike before the lamp had burnt down: that's something they've done together. */
  private twice(l: Lane): void {
    this.message('');
    const lanes = this.lanes.filter((o) => o.p.team === l.p.team);
    const w = 1920 / this.lanes.length;
    together(this.layer, { x: Math.min(...lanes.map((o) => o.col)) * w, w: lanes.length * w, color: l.p.color, text: KEGLE_TEKST.double, small: KEGLE_TEKST.doubleSmall });
    for (const o of lanes) {
      o.ui.hush();
      if (o !== l) this.confetti(o, 60);
      o.sign.rock(3);
      o.p.fig.mood('happy', 2.5);
      this.show.input.rumble(o.p.team, 0.8, 0.8, 420, o.p.slot);
    }
    this.sound('fanfare', { vol: 0.8 });
    this.sound('cheer', { vol: 0.8 });
    // (the first one is about being two)
    this.remark(this.perTeam === 1 ? KEGLE.double2 : [KEGLE.double1, KEGLE.double2], 20, true);
  }

  /** (There's only room for one thing at a time up in the sky.) */
  protected message(...a: Parameters<BigGame['message']>): void {
    if (a[0]) for (const d of this.layer.querySelectorAll('.bw-both')) d.remove();
    super.message(...a);
  }

  private confetti(l: Lane, n: number): void {
    this.show.stage.fx.confetti((l.col + 0.5) * (1920 / this.lanes.length), 470, n, 0.9);
  }

  // ═════════════════════════════ pins with a will of their own ═════════════════════════════

  /** Where the ball is, seen from the pins. */
  private ballZ(l: Lane): number {
    return l.main ? l.main.pos.z : l.state === 'run' ? l.z - PIN_Z : 60;
  }

  private steerPins(l: Lane): void {
    const near = clamp((17 - this.ballZ(l)) / 13);
    for (const p of l.field.pins) {
      if (p.awake || !p.on) continue;
      let dx = 0;
      if (l.rack === 'sway') dx = Math.sin(this.time * 2.1) * 1.05;
      if (l.rack === 'run' && l.state !== 'aim' && l.state !== 'back') {
        // away from the ball, to the side
        const bx = l.main ? l.main.pos.x : l.u;
        dx = Math.sign(p.home.x - bx || 1) * near * 1.35;
      }
      p.pos.x = clamp(p.home.x + dx, -BED + 0.35, BED - 0.35);
      // trembling, and small jumps when it comes close
      const hop = l.rack === 'run' || l.rack === 'sway' ? Math.abs(Math.sin(this.time * 9 + p.phase)) * 0.16 : 0;
      p.pos.y = p.home.y + (l.rack === 'tower' ? 0 : hop);
      p.q.setFromAxisAngle(Y, Math.sin(p.phase * 7) * 0.2);
      p.q.premultiply(qa.setFromAxisAngle(X, -Math.sin(this.time * 31 + p.phase * 3) * 0.035 * near));
      p.q.premultiply(qa.setFromAxisAngle(Z, Math.sin(this.time * 2.4 + p.phase) * 0.035 + dx * 0.03));
    }
  }

  private drawPins(l: Lane): void {
    const count: Record<Face, number> = { calm: 0, scared: 0, goldCalm: 0, goldScared: 0 };
    const afraid = this.ballZ(l) < 21 || l.state === 'crash' || l.state === 'count';
    // a new rack drops into place, one after the other
    const inn = l.state === 'back' ? (l.t * fair.of('bowlPace', l.p.team)) / BACK : 1;
    l.field.pins.forEach((p, i) => {
      if (!p.on) return;
      const key: Face = p.gold ? (afraid ? 'goldScared' : 'goldCalm') : afraid ? 'scared' : 'calm';
      const k = clamp(inn * 2.2 - i * 0.12);
      v0.set(p.pos.x + l.mid, p.pos.y + DECK_Y + (1 - ease.outBounce(k)) * 5, p.pos.z + PIN_Z);
      sc.setScalar(p.size * (k > 0 ? 1 : 0.0001));
      l.pins[key].setMatrixAt(count[key]++, m4.compose(v0, p.q, sc));
    });
    for (const k of FACES) {
      const im = l.pins[k];
      im.count = count[k];
      im.visible = count[k] > 0;
      im.instanceMatrix.needsUpdate = true;
    }
  }

  update(dt: number): void {
    this.distant?.home();
    super.update(dt);
  }

  /** Four pictures of the same place: what stands far away from a camera is drawn with less detail. */
  protected beforeView(cam: THREE.PerspectiveCamera, index: number): void {
    super.beforeView(cam, index);
    // (while there's only one big picture, and in a photo, everything is there)
    const whole = this.view.split < 1 || !this.view.cams.includes(cam);
    this.distant?.before(cam, whole, index === 0);
    for (const l of this.lanes) {
      const far = (!whole && cam !== l.eye.cam) || Math.hypot(cam.position.x - l.mid, cam.position.z - PIN_Z) > 24;
      for (const k of FACES) l.pins[k].geometry = far ? this.shapes[k].far : this.shapes[k].near;
    }
  }

  // ═════════════════════════════ how it looks ═════════════════════════════

  private animate(l: Lane, dt: number): void {
    // ── the ball ──
    if (l.main) {
      const b = l.main;
      l.ball.position.set(b.pos.x + l.mid, b.pos.y + DECK_Y, b.pos.z + PIN_Z);
      this.spin(l.skin, b.v.x, b.v.z, b.r, dt);
      this.overPad(l);
      l.ball.visible = b.on;
      if (l.state === 'crash' && b.on) l.trail.add(v0.set(l.ball.position.x, l.ball.position.y - b.r + 0.25, l.ball.position.z), 0.75 * b.r);
    } else {
      l.ball.position.set(runX(l.z, l.mid) + l.u, l.y + l.r, l.z);
      if (l.state === 'run') this.spin(l.skin, l.du, -l.v, l.r, dt);
    }
    l.ball.scale.setScalar(l.main?.r ?? l.r);
    for (const e of l.extra) {
      if (e.b) {
        e.o.position.set(e.b.pos.x + l.mid, e.b.pos.y + DECK_Y, e.b.pos.z + PIN_Z);
        this.spin(e.o, e.b.v.x, e.b.v.z, e.b.r, dt);
        e.o.scale.setScalar(e.b.r);
        e.o.visible = e.b.on;
      } else {
        const z = l.z + e.dz;
        e.o.position.set(runX(z, l.mid) + e.u, runY(z) + cross(e.u) + 0.72 * R, z);
        this.spin(e.o, 0, -l.v, 0.8, dt);
        e.o.scale.setScalar(0.72 * R);
      }
    }
    if (l.bomb) {
      l.skin.updateMatrixWorld();
      v0.set(0.1, 1.55, 0).applyMatrix4(l.skin.matrixWorld);
      this.glow.emit(v0, { count: 2, colors: ['#fff3a0', '#ff9a2e'], size: [0.2, 0.5], life: [0.15, 0.4], spread: 3, vel: v1.set(0, 2, 0), gravity: 6 });
    }
    l.trail.strength = l.state === 'crash' || l.state === 'run' ? (this.place === 'slik' ? 1 : 0.4) : Math.max(0, l.trail.strength - dt * 2);
    // where it's heading, and whether something is in the way
    let danger = false;
    for (const r of l.rocks) {
      const d = l.z - r.z;
      const hit = l.state === 'run' && r.t < 0 && d > 0 && d < 17 && Math.abs(r.u - l.u) < l.r * 0.72 + 0.62;
      danger ||= hit;
      const w = r.o.userData.warn as THREE.Sprite;
      w.visible = hit;
      if (hit) w.scale.setScalar(1.75 + Math.sin(this.time * 9) * 0.2);
    }
    l.guide.update(dt, this.time, l.mid, l.u, l.z, l.r, danger, l.state === 'run' || l.state === 'aim');

    // ── the one who plays ──
    // (thrown off, it's flyRider that moves them)
    if (!l.fly) {
      if (l.state === 'run' || l.state === 'crash') this.ride(l, dt);
      else this.stand(l);
    }
    this.drawPins(l);
    l.sign.update(dt);
    l.pad.update(dt);
    this.nameAt(l);
  }

  /** At the top, with both hands on the ball. */
  private stand(l: Lane): void {
    const f = l.p.fig;
    const at = f.root;
    // the longer it's held, the more they put their back into it
    const k = l.held >= 0 && l.state === 'aim' ? marker(l.held) : 0;
    at.position.set(runX(l.z, l.mid) + l.u, runY(TOP_Z), l.z + l.r + 0.95 + k * 0.25);
    at.rotation.set(0, Math.PI, 0);
    if (f.playing) return;
    if (l.state === 'done') {
      // no more balls: they watch the others
      at.rotation.y = Math.PI * 0.86;
      f.pose({ a0: [-2.6 + Math.sin(this.time * 8) * 0.25, 0.4], a1: [-0.2, 0.25], y: Math.abs(Math.sin(this.time * 5)) * 0.08 }, 0.2);
      return;
    }
    const w = Math.sin(this.time * 7) * 0.06;
    const run = l.held >= 0 ? Math.sin(l.held * 15) * (0.35 + k * 0.5) : 0;
    f.pose({ a0: [-1.5 + w, 0.12], a1: [-1.5 - w, 0.12], rx: 0.2 + k * 0.32, l0: [0.4 * (1 - k) + run, 0], l1: [-0.35 * (1 - k) - run, 0], y: Math.abs(run) * 0.08 }, 0.35);
    if (k > 0.55 && Math.random() < 0.25) this.smoke.emit(v0.set(at.position.x, at.position.y + 0.2, at.position.z + 0.5), { count: 2, colors: ['#ffffff'], size: [0.4, 0.8], life: [0.25, 0.5], spread: 1.5, vel: v1.set(0, 1, 3), drag: 3, grow: 1.6 });
  }

  /** On top of the rolling ball: jumping onto it, running, leaning and nearly falling off. */
  private ride(l: Lane, dt: number): void {
    const f = l.p.fig;
    const at = f.root;
    const b = l.ball.position;
    const v = l.main ? -l.main.v.z : l.v;
    const x = b.x;
    const y = b.y + (l.main?.r ?? l.r) - 0.04;
    l.steps += dt * (3 + v * 0.95);
    l.wobble = Math.max(0, l.wobble - dt * 1.1);
    const s = Math.sin(l.steps);
    const { leap } = l;
    if (leap) {
      // after it in one leap; those who pushed just right have time for a somersault
      leap.t += dt / 0.52;
      const k = clamp(leap.t);
      const e = 1 - (1 - k) ** 1.6;
      const a = leap.flip ? 6.283 * ease.inOutSine(k) : 0;
      v1.set(lerp(leap.from.x, x, e), lerp(leap.from.y, y, e) + Math.sin(k * Math.PI) * 2.4 + BELLY, lerp(leap.from.z, b.z, e));
      this.tumble(f, v1, a, Math.PI);
      f.pose({ rx: a, a0: [-2.5, 0.7], a1: [-2.5, 0.7], l0: leap.flip ? [-1.3, 0.2] : [0.7, 0.1], l1: leap.flip ? [-1.3, 0.2] : [-0.9, 0.1] }, 1);
      if (k < 1) return;
      l.leap = null;
      f.body.rotation.x = 0;
      l.wobble = leap.flip ? 0.2 : 0.7;
      this.hear('plop', 0.35, 1.2);
    }
    at.position.set(x, y, b.z);
    const lean = clamp(-l.du * 0.055 - l.p.move.x * 0.12, -0.5, 0.5);
    const sway = Math.sin(this.time * 7) * (0.06 + l.wobble * 0.3);
    const air = l.air > 0.05 ? 1 : 0;
    at.rotation.set(0, Math.PI, 0);
    f.pose(
      {
        l0: [s * 0.95 * (1 - air) - air * 0.8, 0.05],
        l1: [-s * 0.95 * (1 - air) + air * 0.5, 0.05],
        a0: [-0.25 + Math.sin(this.time * 8.3) * 0.3, 1.45 + sway * 1.6 + air * 0.6 - lean],
        a1: [-0.25 - Math.sin(this.time * 7.1) * 0.3, 1.45 - sway * 1.6 + air * 0.6 + lean],
        rz: -(lean + sway),
        rx: 0.12 + (v - 12) * 0.006,
        y: Math.abs(Math.cos(l.steps)) * 0.085,
        hz: (lean + sway) * 0.6,
      },
      1 - Math.exp(-dt * 20),
    );
    f.mood(l.wobble > 0.4 ? 'wow' : l.air > 0.3 ? 'happy' : 'neutral', 0.2);
  }

  /** Put a figure somewhere by its middle, tipped `a` forwards: so it turns round its belly and not round its feet. `way`: where it looks (0 = at us). */
  private tumble(f: Figure, at: THREE.Vector3, a: number, way: number): void {
    const s = Math.sin(a) * BELLY;
    f.root.rotation.set(0, way, 0);
    f.root.position.set(at.x - Math.sin(way) * s, at.y - Math.cos(a) * BELLY, at.z - Math.cos(way) * s);
  }

  private spin(o: THREE.Object3D, vx: number, vz: number, r: number, dt: number): void {
    const v = Math.hypot(vx, vz);
    if (v < 0.01) return;
    o.quaternion.premultiply(qa.setFromAxisAngle(v1.set(vz / v, 0, -vx / v), (v * dt) / r));
  }

  /** Thrown off the ball: head over heels through the air, flat onto the cushion, and up again. */
  private flyRider(l: Lane, dt: number): void {
    const { fly } = l;
    if (!fly) return;
    const f = l.p.fig;
    fly.t += dt;
    if (!fly.down) {
      const k = Math.min(1, fly.t / fly.T);
      const t = k * fly.T;
      v0.lerpVectors(fly.from, fly.to, k).setY(fly.from.y + fly.vy * t - 0.5 * this.gravity * 0.85 * t * t);
      const a = fly.turn * k;
      const s = Math.sin(this.time * 24) * (1 - k * 0.7);
      this.tumble(f, v0, a, Math.PI);
      f.pose({ rx: a, a0: [-2.4 + s * 0.5, 0.9], a1: [-2.4 - s * 0.5, 0.9], l0: [s * 0.6, 0.35], l1: [-s * 0.6, 0.35] }, 1);
      if (k < 1) return;
      fly.down = true;
      fly.t = 0;
      l.pad.land(9);
      this.hear('thud', 0.5, 0.8);
      this.hear('boing', 0.45, 0.8);
      this.smoke.emit(v0.setY(PAD.high + 0.2), { count: 10, colors: ['#ffffff'], size: [0.7, 1.4], life: [0.3, 0.7], spread: 3.5, drag: 3, grow: 1.8 });
      return;
    }
    // it gives, throws them up a little, and then they get to their feet
    const g = this.gravity * 0.7;
    const hop = Math.max(0, 3.4 * fly.t - 0.5 * g * fly.t * fly.t);
    const rise = 2 * (3.4 / g) + 0.12;
    const up = THREE.MathUtils.smoothstep(fly.t, rise, rise + 0.32);
    const a = lerp(fly.turn, Math.round(fly.turn / 6.283 - 0.01) * 6.283, up);
    v0.copy(fly.to).setY(l.pad.top + lerp(0.5, BELLY, up) + hop * (1 - up));
    this.tumble(f, v0, a, Math.PI * (1 - up));
    if (up < 1) {
      f.pose({ rx: a, a0: [-2.9 * (1 - up), 0.7], a1: [-2.9 * (1 - up), 0.7], l0: [0.12, 0.25], l1: [-0.12, 0.25], hx: -0.4 * (1 - up) }, 1);
      return;
    }
    f.root.position.y = l.pad.top;
    // look out, small ball: over it with a hop
    const under = l.shot >= 0 && l.field.balls.some((b) => b.on && b.pos.z < 2 && b.pos.z > -8);
    f.root.position.y += under ? Math.sin(clamp((l.shot - 0.2) / 0.5) * Math.PI) * 2.2 : 0;
    const w = Math.sin(this.time * 9);
    const full = l.state === 'count' && l.field.pins.every((q) => q.down);
    f.body.rotation.x = 0;
    if (l.state === 'count' && !l.shown) f.pose({ rx: 0.18, hx: 0.35, a0: [0.1, 0.05], a1: [0.1, 0.05] }, 0.2);
    else if (full || under) f.pose({ a0: [-2.8 + w * 0.25, 0.55], a1: [-2.8 - w * 0.25, 0.55], y: Math.abs(w) * 0.32, l0: [0, 0.12], l1: [0, 0.12] }, 0.3);
    // pointing out the ones that are left
    else f.pose({ a0: [-1.35 + w * 0.22, 0.35], a1: [-0.3, 0.3], rx: 0.1, hx: 0.12 }, 0.25);
  }

  private moveThings(l: Lane, dt: number): void {
    for (const r of l.rocks) {
      if (r.t < 0) continue;
      r.t += dt;
      r.v.y -= this.gravity * dt;
      r.o.position.addScaledVector(r.v, dt);
      r.o.rotation.x -= 9 * dt;
      r.o.rotation.z += 5 * dt;
      if (r.t > 2) r.o.visible = false;
    }
    if (l.gift && l.gift.t < 0) {
      l.gift.o.rotation.y = this.time * 1.7;
      l.gift.o.position.y = runY(l.gift.z) + cross(l.gift.u) + 0.12 + Math.abs(Math.sin(this.time * 3)) * 0.25;
    }
  }

  private puffAt(l: Lane, n: number): void {
    this.smoke.emit(v0.set(l.ball.position.x, l.y + 0.3, l.z), { count: n, colors: [this.place === 'slik' ? '#ffd9e6' : '#ffffff'], size: [0.6, 1.3], life: [0.3, 0.6], spread: 3, drag: 3, grow: 1.8 });
  }

  protected idle(dt: number): void {
    super.idle(dt);
    if (this.phase === 'won') this.view.split = Math.max(0, this.view.split - dt * 2.4);
    if (this.phase !== 'card' && this.phase !== 'ready') return;
    this.clock.value += dt;
    for (const l of this.lanes) {
      this.steerPins(l);
      this.moveThings(l, dt);
      this.animate(l, dt);
      if (this.ownCamera && !this.entering) l.eye.update(dt, 'top', l, 1, this.shaking);
    }
  }

  protected onWon(): void {
    for (const l of this.lanes) {
      l.ball.visible = false;
      l.trail.mesh.visible = l.guide.mesh.visible = l.arrow.visible = false;
      // (the podium stands behind them)
      l.sign.root.visible = l.pad.root.visible = false;
      for (const e of l.extra) e.o.visible = false;
      l.ui.away();
      l.p.tag.classList.add('hidden');
      l.eye.cam.view = null;
    }
    this.layer.classList.remove('cut');
    this.ownCamera = false;
  }
  protected partyAt(): THREE.Vector3 {
    return new THREE.Vector3(0, 0.05, -7.4);
  }

  // ── the one who lives here ──

  protected interest(out: THREE.Vector3): THREE.Vector3 | null {
    if (this.phase !== 'play') return null;
    const l = this.lanes[Math.floor(this.time / 3) % this.lanes.length];
    return l.fly ? l.p.fig.root.getWorldPosition(out) : out.copy(l.ball.position);
  }
  /** In the middle between the lanes, so all the pins feel it. */
  protected strikeAt(): THREE.Vector3 | null {
    return this.closing ? null : new THREE.Vector3(0, 0.1, PIN_Z + 0.6);
  }
  /** The ground heaves, first under the inner lanes and then under the outer ones – but it's the same blow for everybody. */
  protected onStrike(): void {
    if (this.phase !== 'play') return;
    let any = 0;
    const heave = (l: Lane) => {
      if (this.phase !== 'play') return;
      any += l.field.blast(new THREE.Vector3(-l.side * INNER, 0, 0.6), 9.5, 9);
      l.eye.shake = 0.7;
      l.sign.rock(1.4);
      l.pad.land(3);
    };
    for (const l of this.lanes) {
      if (Math.abs(l.mid) < OUTER) heave(l);
      else void this.tl.wait(0.17).then(() => heave(l));
    }
    void this.tl.wait(0.2).then(() => {
      if (any && this.phase === 'play') this.comment(this.place === 'slik' ? KEGLE.help_slik : this.place === 'skov' ? KEGLE.help_skov : KEGLE.help_maane, true);
    });
  }

  // ═════════════════════════════ words and sounds ═════════════════════════════

  /** The same things happen on four lanes at a time: Kurt only says each line again after `gap` seconds. */
  private remark(lines: string | readonly string[], gap = 25, force = false): void {
    const fresh = [lines].flat().filter((s) => this.time - (this.said.get(s) ?? -1e3) > gap);
    if (!fresh.length || (this.show.kurt.speaking && !force)) return;
    const line = pick(fresh);
    this.said.set(line, this.time);
    this.comment(line, force);
  }

  /** With four lanes there's four times as much to hear. */
  private hear(name: SfxName, vol = 1, pitch = 1): void {
    this.sound(name, { vol: vol * (this.lanes.length > 2 ? 0.75 : 1), pitch });
  }

  /** What to press, with the button as it looks on the controller (when mates have swapped, it's the other one's). */
  private key(p: Player, text: string, after = false): string {
    const slot = this.swapped && this.perTeam === 2 ? ((1 - p.slot) as Slot) : p.slot;
    const key = `<em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(p.team, 'A', slot))}</em>`;
    return after ? `${esc(text)} ${key}` : `${key} ${esc(text)}`;
  }

  /** The name over the figure, in the player's own picture. (Down by the pins it's written on the board over them.) */
  private nameAt(l: Lane): void {
    const { p } = l;
    const show = this.phase === 'play' && !l.leap && l.state !== 'back' && l.where !== 'pins' && l.where !== 'spare';
    p.tag.classList.toggle('hidden', !show);
    if (!show) return;
    p.fig.root.getWorldPosition(v0);
    const s = this.view.project(v0.setY(v0.y + 4.3), undefined, p.index);
    const r = this.view.frameRect(p.index);
    p.tag.style.transform = `translate(${clamp(s.x, r.x + 70, r.x + r.w - 70).toFixed(0)}px, ${Math.max(s.y, 190).toFixed(0)}px)`;
  }

  /** A little show-off move while they're up there. */
  protected press(p: Player, btn: Btn): void {
    const l = this.lanes.find((x) => x.p === p);
    if (btn === 'B' && l?.state === 'aim' && l.held < 0) this.taunt(p);
  }

  // ═════════════════════════════ the computer's players ═════════════════════════════

  protected think(p: Player, _dt: number): void {
    const l = this.lanes.find((x) => x.p === p)!;
    p.a = p.b = false;
    p.move.x = p.move.y = 0;
    if (l.state === 'aim') {
      // (they try to hit the middle, and miss by a blink of an eye: so a wider green helps them as it helps people)
      p.a = l.held < 0 ? l.t > l.botAim : l.held < Math.max(TAP + 0.02, SWEET / (2 * SWEEP) + l.botSlip);
      return;
    }
    if (l.state === 'spare' && l.shot < 0 && l.t > l.botAim) {
      const left = l.field.pins.filter((q) => !q.down);
      const want = left.reduce((q, r) => q + r.pos.x, 0) / Math.max(1, left.length);
      p.a = Math.abs(this.swing(l, l.t + l.botSlip) - want) < 0.3;
      return;
    }
    if (l.state !== 'run' && l.state !== 'crash') return;
    // round what's in the way, over the presents, and then for the middle
    let want = l.z < PIN_Z + 24 ? l.botAt * 0.7 : l.botAt;
    const rock = l.rocks.find((r) => r.t < 0 && l.z - r.z > 0.3 && l.z - r.z < 10);
    if (rock) {
      // (the lanes are mirrored, so this has to be as well, or one team's robots are better than the other's)
      if (Math.abs(rock.u - l.u) < 1.7) want = rock.u + (rock.u * l.side > 0 ? -1.9 : 1.9) * l.side;
      if (l.z - rock.z < 3.6 && Math.abs(rock.u - l.u) < 1.3 && l.botAt * l.side > 0) p.a = true;
    } else if (l.gift && l.gift.t < 0 && l.z - l.gift.z > 0 && l.z - l.gift.z < 12) want = l.gift.u;
    const u = l.main ? l.main.pos.x : l.u;
    p.move.x = clamp((want - u) * 1.3 - l.du * 0.25, -1, 1);
  }

  exit(): void {
    this.distant?.dispose();
    super.exit();
    for (const l of this.lanes) {
      l.trail.dispose();
      l.guide.dispose();
      l.sign.dispose();
    }
    if (this.shapes) for (const k of FACES) for (const g of [this.shapes[k].near, this.shapes[k].far]) g.dispose();
  }
}

/** Arrows on the floor that push. */
function boostPad(color: string, time: { value: number }, w = 2.1, len = 3): THREE.Group {
  const g = new THREE.Group();
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(w, len).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -3,
      polygonOffsetUnits: -3,
      uniforms: { uCol: { value: new THREE.Color(color) }, uTime: time, uLen: { value: len } },
      vertexShader: 'varying vec2 vP; void main() { vP = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform vec3 uCol; uniform float uTime, uLen;
        void main() {
          float y = vP.y * uLen - abs(vP.x - 0.5) * 1.5 - uTime * 2.6;
          float a = smoothstep(0.42, 0.5, fract(y)) * (1.0 - smoothstep(0.9, 0.98, fract(y)));
          float edge = smoothstep(0.0, 0.08, vP.x) * (1.0 - smoothstep(0.92, 1.0, vP.x)) * smoothstep(0.0, 0.1, vP.y) * (1.0 - smoothstep(0.9, 1.0, vP.y));
          gl_FragColor = vec4(mix(uCol * 0.12, mix(uCol, vec3(1.0), 0.2) * 1.9, a), (0.55 + 0.45 * a) * edge);
        }`,
    }),
  );
  m.userData.noShadow = true;
  g.add(m);
  return g;
}
