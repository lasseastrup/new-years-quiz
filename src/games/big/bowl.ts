import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KEGLE, KEGLE_TEKST } from '../../content/spil/kegle.ts';
import type { Why } from '../../engine/album.ts';
import { fair } from '../../engine/fair.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { clamp, ease, el, esc, pick } from '../../engine/util.ts';
import { BTN_COLORS } from '../../engine/input.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import type { Shoot, Subject } from '../arcade/paparazzi.ts';
import { Trail } from '../arcade/trail.ts';
import { Rng } from '../kit.ts';
import { Build } from '../worlds/kit.ts';
import { BigGame } from './big.ts';
import { presentBox } from './court.ts';
import { ballMaterial } from './hazards.ts';
import { BED, buildLane, cross, DECK_END, DECK_Y, DECK_Z, Guide, GUTTER, hurdle, pinGeometry, runX, runY, TOP_Z, warning, type LanePlace } from './lanes.ts';
import { PinField, type Ball } from './pins.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KEGLEKAMPEN – two against two, both lanes at the same time. One partner
//  pushes the giant ball off from a tower (press when the marker is in the
//  green); the other one balances on top of it, steers it down the run, hops
//  over what's in the way – and is thrown through the pins at the end. If any
//  are left, the one who pushed gets a small ball for them: an arrow swings,
//  press at the right moment. Then they swap. The team with the most pins when
//  the time is up has won.
//
//  The racks get sillier: a dance, a circus pyramid, a golden pin, a giant,
//  pins that run away. Presents on the run: a giant ball, three balls, a bomb.
// ─────────────────────────────────────────────────────────────────────────────

type State = 'back' | 'aim' | 'run' | 'crash' | 'spare' | 'count' | 'done';
type Rack = 'plain' | 'sway' | 'tower' | 'gold' | 'giant' | 'run' | 'wall';
type Extra = 'big' | 'three' | 'bomb';

/** What stands on the run for the n'th ball (the same for both teams). */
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

interface Lane {
  team: TeamId;
  side: number;
  /** Camera number. */
  cam: number;
  who: [Player, Player];
  /** Balls thrown so far. */
  n: number;
  state: State;
  t: number;
  field: PinField;
  course: Course;
  rack: Rack;
  shown: number;
  // the ball on the run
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
  // the ones on it, and behind it
  power: number;
  fly: { pos: THREE.Vector3; v: THREE.Vector3; t: number; spin: number; down: boolean } | null;
  steps: number;
  wobble: number;
  wasA: boolean;
  /** Its own time: slow motion when the pins go. */
  slow: number;
  slowT: number;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  fov: number;
  shake: number;
  pins: { calm: THREE.InstancedMesh; scared: THREE.InstancedMesh; goldCalm: THREE.InstancedMesh; goldScared: THREE.InstancedMesh };
  ui: { root: HTMLElement; who: HTMLElement; tip: HTMLElement; mark: HTMLElement; big: HTMLElement; ball: HTMLElement };
  rollT: number;
  botAim: number;
  botAt: number;
  /** How many seconds its finger is off, like anybody's. */
  botSlip: number;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const m4 = new THREE.Matrix4();
const sc = new THREE.Vector3();
const qa = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const R = 1.12;
const SIDE = 6.3;
/** The steepest pull on the run, and how hard the stick steers. */
const PULL = 21;
/** The marker at the top: so many times a second it's back where it started, and so far from the middle it's still green. */
const SWEEP = 0.62;
const GREEN = 0.115;
/** Seconds: the points are shown, and new pins are put up. */
const COUNT = 1.05;
const BACK = 0.55;
/** How far off a finger is (seconds): mostly a little, now and then a lot. */
const slip = (): number => (Math.random() + Math.random() + Math.random() - 1.5) * 0.2;
const STEER = 25;
const RACKS: Rack[] = ['plain', 'sway', 'tower', 'gold', 'wall', 'run', 'giant', 'plain', 'run', 'tower', 'gold', 'giant'];

const SUB: Record<LanePlace, string> = { slik: 'Skumfiduserne ryster af skræk', skov: 'Nisserne har fået hjelm på. Næsten.', maane: 'Kegler i kredsløb' };

export class BowlGame extends BigGame {
  protected readonly kind = 'bowl';
  readonly fixedSides = true;
  private readonly place: LanePlace;
  private lanes: Lane[] = [];
  private closing = false;
  private extraBall = false;
  private courses: Course[] = [];

  constructor(...a: ConstructorParameters<typeof BigGame>) {
    super(...a);
    this.place = this.worldId === 'skov' || this.worldId === 'maane' ? this.worldId : 'slik';
    this.visits = [0.34, 0.7];
    // pictures that turn or shrink don't work with two halves
    this.noTwists.push('dvd', 'spin', 'swap', 'back', 'mirror', 'dark');
  }

  protected cameras(): 1 | 2 | 4 {
    return 2;
  }

  protected describe(): ArcadeSpec {
    const p = this.place;
    return {
      title: 'Keglekampen',
      icon: '🎳',
      sub: SUB[p],
      perTeam: 2,
      howTo: [
        { icon: 'A', text: 'Den ene skubber: tryk i det grønne' },
        { icon: 'stick', text: 'Den anden styrer kuglen' },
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
    const w = this.makeStage({ hx: 12.5, hz: 6.5, shadows: 34 });
    w.shadow.focus(v0.set(0, 3, 22));
    const { scene } = this.view;
    this.cast();
    const rng = new Rng(17 + this.row);
    for (let i = 0; i < 24; i++) this.courses.push(this.course(i, rng));
    TEAM_IDS.forEach((team, i) => this.lanes.push(this.makeLane(team, i)));
    // the whole thing from the top of the towers
    const top = runY(TOP_Z);
    this.setHome(v0.set(0, top + 7.5, TOP_Z + 15).clone(), v1.set(0, 3.2, 14).clone(), 44);
    for (const l of this.lanes) {
      this.nextBall(l, true);
      this.moveCam(l, 1);
      scene.add(l.trail.mesh, l.guide.mesh, l.arrow);
      l.arrow.visible = false;
    }
    this.ownCamera = false;
  }

  /** The n'th ball's obstacles: a little more each time. */
  private course(i: number, rng: Rng): Course {
    const c: Course = { rack: RACKS[i % RACKS.length], rocks: [], boosts: [], gift: null };
    const spots = [43.5, 39, 29.5, 25, 15.5];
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
    if (i % 2 === 1 || i > 5) c.gift = { u: rng.pick([-1.2, 0, 1.2]), z: taken.size < 5 ? take() : 22, kind: (['big', 'three', 'bomb'] as const)[Math.floor(i / 2) % 3] };
    if (i % 3 !== 1 && taken.size < 5) c.boosts.push({ u: rng.pick([-1.2, 0, 1.2]), z: take() });
    return c;
  }

  private makeLane(team: TeamId, cam: number): Lane {
    const { mats } = this.land;
    const side = team === 'kids' ? -1 : 1;
    const color = CONFIG.teams[team].color;
    this.plant(buildLane(this.place, mats, side, color, fair.has('bowlBumpers', team)));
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
    const mesh = (scared: boolean, gold: boolean) => {
      const p = pinGeometry(this.place, mats, scared, gold);
      const im = new THREE.InstancedMesh(p.geo, p.mat, gold ? 2 : 14);
      im.frustumCulled = false;
      im.count = 0;
      this.plant(im);
      return im;
    };
    const root = el('div', `kg-lane ${team}`);
    root.style.setProperty('--team', color);
    root.innerHTML = `<div class="kg-who"></div><div class="kg-bar"><div class="kg-zone"></div><i></i></div><div class="kg-tip"></div><div class="kg-big"></div><div class="kg-ball"></div>`;
    this.layer.appendChild(root);
    const q = (s: string) => root.querySelector<HTMLElement>(s)!;
    const green = GREEN * fair.of('bowlAim', team);
    Object.assign(q('.kg-zone').style, { left: `${(50 - green * 100).toFixed(1)}%`, width: `${(green * 200).toFixed(1)}%` });
    const mates = this.mates(team);
    const field = new PinField({ bed: BED, gutter: GUTTER, end: DECK_END, height: DECK_Y });
    field.gravity = this.gravity;
    const l: Lane = {
      team,
      side,
      cam,
      who: [mates[0], mates[1] ?? mates[0]],
      n: -1,
      state: 'aim',
      t: 0,
      field,
      course: this.courses[0],
      rack: 'plain',
      shown: 0,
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
      arrow: boostPad(color, 1.3, 9),
      shot: -1,
      rocks: [],
      boosts: [],
      gift: null,
      power: 0,
      fly: null,
      steps: 0,
      wobble: 0,
      wasA: false,
      slow: 1,
      slowT: 0,
      camPos: new THREE.Vector3(side * 5, 20, TOP_Z + 14),
      camLook: new THREE.Vector3(side * 5, 8, 20),
      fov: 58,
      shake: 0,
      pins: { calm: mesh(false, false), scared: mesh(true, false), goldCalm: mesh(false, true), goldScared: mesh(true, true) },
      ui: { root, who: q('.kg-who'), tip: q('.kg-tip'), mark: q('.kg-bar i'), big: q('.kg-big'), ball: q('.kg-ball') },
      rollT: 0,
      botAim: 0,
      botAt: 0,
      botSlip: 0,
    };
    field.onHit = (power, at) => this.pinHit(l, power, at);
    field.onDown = () => this.pinDown(l);
    return l;
  }

  private plant<T extends THREE.Object3D>(o: T, parent: THREE.Object3D = this.view.scene): T {
    enableShadows(o);
    parent.add(o);
    return o;
  }

  /** The way in: the whole place first, then each team's own half. */
  protected async arrive(): Promise<void> {
    this.view.solo = 0;
    this.view.split = 0;
    await super.arrive();
    this.view.pipe.dof.amount = 0;
    this.ownCamera = true;
    const cam = this.view.cams[0];
    for (const l of this.lanes) {
      l.camPos.copy(cam.position);
      l.camLook.copy(this.homeShot.look);
      l.fov = cam.fov;
      this.placeCam(l);
    }
    this.sound('whoosh', { pitch: 0.8 });
    await this.tl.tween(0.9, (v) => (this.view.split = v), ease.inOutCubic);
    this.layer.classList.add('two');
  }

  protected begin(): void {
    for (const l of this.lanes) l.ui.root.classList.add('on');
  }

  // ═════════════════════════════ a new ball ═════════════════════════════

  private nextBall(l: Lane, first = false): void {
    l.n++;
    // they take turns
    l.who = l.n % 2 === 0 ? [this.mates(l.team)[0], this.mates(l.team)[1] ?? this.mates(l.team)[0]] : [this.mates(l.team)[1] ?? this.mates(l.team)[0], this.mates(l.team)[0]];
    l.course = this.courses[l.n % this.courses.length];
    l.state = first ? 'aim' : 'back';
    l.t = 0;
    l.u = l.du = l.v = l.vy = 0;
    l.z = TOP_Z + 1.6;
    l.r = R;
    l.y = runY(TOP_Z);
    l.bomb = false;
    l.fuse.visible = false;
    l.main = null;
    l.hitT = -1;
    l.gutter = false;
    l.fly = null;
    l.air = 0;
    l.power = Math.random();
    l.botAim = 0.7 + Math.random() * 1.4;
    l.botAt = (Math.random() - 0.5) * 1.5;
    l.botSlip = slip();
    l.trail.cut();
    l.trail.strength = 0;
    l.shot = -1;
    l.arrow.visible = false;
    l.field.balls.length = 0;
    for (const e of l.extra) e.o.removeFromParent();
    l.extra = [];
    l.skin.quaternion.identity();
    l.ball.visible = true;
    this.layCourse(l);
    this.rackUp(l);
    for (const p of l.who) {
      p.fig.play(null);
      p.fig.pose({});
      p.fig.body.scale.setScalar(1);
      p.fig.body.position.set(0, 0, 0);
    }
    const [push, ride] = l.who;
    l.ui.who.innerHTML = `<b>${esc(push.name)}</b> ${esc(KEGLE_TEKST.push)} <i>·</i> <b>${esc(ride.name)}</b> ${esc(KEGLE_TEKST.steer)}`;
    l.ui.tip.innerHTML = this.tip(push, KEGLE_TEKST.press);
    l.ui.ball.textContent = `Kugle ${l.n + 1}`;
    l.ui.root.classList.toggle('aiming', true);
  }

  private layCourse(l: Lane): void {
    for (const t of [...l.rocks, ...l.boosts, ...(l.gift ? [l.gift] : [])]) t.o.removeFromParent();
    const { mats } = this.land;
    const put = (o: THREE.Object3D, u: number, z: number, lift = 0): Thing => {
      const m = u * -l.side; // mirrored, so both lanes are equally hard
      const slope = Math.atan2(runY(z - 0.4) - runY(z + 0.4), 0.8);
      o.position.set(runX(z, l.side) + m, runY(z) + cross(m) + lift, z);
      o.rotation.x = slope * -1;
      this.plant(o);
      return { o, u: m, z, v: new THREE.Vector3(), t: -1 };
    };
    l.rocks = l.course.rocks.map((r, i) => {
      const t = put(hurdle(this.place, mats, i + l.n), r.u, r.z);
      const w = warning();
      w.position.y = 3;
      t.o.add(w);
      t.o.userData.warn = w;
      return t;
    });
    l.boosts = l.course.boosts.map((r) => {
      const t = put(boostPad(CONFIG.teams[l.team].color), r.u, r.z, 0.06);
      return t;
    });
    const g = l.course.gift;
    l.gift = g ? put(presentBox(mats, { big: ['#c93a46', '#ffd76a'], three: ['#2f8f5b', '#fff3dc'], bomb: ['#2b2f3c', '#ff8a2a'] }[g.kind] as [string, string]), g.u, g.z) : null;
    if (l.gift) l.gift.o.scale.setScalar(0.8);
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
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected tick(dt: number): void {
    for (const l of this.lanes) {
      if (l.slowT > 0) l.slowT -= dt;
      else l.slow += (1 - l.slow) * Math.min(1, dt * 5);
      const h = dt * l.slow;
      l.t += h;
      switch (l.state) {
        case 'back':
          if (l.t > BACK / fair.of('bowlPace', l.team)) this.go(l, 'aim');
          break;
        case 'aim':
          this.aim(l, h);
          break;
        case 'run':
          this.run2(l, h);
          break;
        case 'crash':
          this.crash(l, h);
          break;
        case 'spare':
          this.spare(l, h);
          break;
        case 'count':
          if (l.t > COUNT / fair.of('bowlPace', l.team)) {
            if (this.closing) this.finish(l);
            else this.nextBall(l);
          }
          break;
        case 'done':
          break;
      }
      this.steerPins(l, h);
      l.field.update(h);
      this.flyRider(l, h);
      this.moveThings(l, h);
      this.animate(l, h);
      this.moveCam(l, dt);
    }
    if (this.closing && this.lanes.every((l) => l.state === 'done')) this.decide();
  }

  private go(l: Lane, s: State): void {
    l.state = s;
    l.t = 0;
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
    l.state = 'done';
    l.ui.root.classList.remove('aiming');
    l.ui.root.classList.add('over');
  }
  private decide(): void {
    const { kids, adults } = this.score;
    if (kids !== adults) return this.win(kids > adults ? 'kids' : 'adults');
    if (this.extraBall) return this.win(null);
    // one more each
    this.extraBall = true;
    this.message('OMKAST! ⚔️', 'good', 2, 'Én kugle til hver');
    this.comment(KEGLE.tie, true);
    for (const l of this.lanes) {
      l.ui.root.classList.remove('over');
      this.nextBall(l);
    }
  }

  /** At the top: a marker swings, and the one who pushes presses in the green. */
  private aim(l: Lane, dt: number): void {
    const [push, ride] = l.who;
    l.power += dt * SWEEP;
    const k = Math.abs(((l.power % 1) + 1) % 1 * 2 - 1); // 0 – 1 – 0
    l.ui.mark.style.left = `${(k * 100).toFixed(1)}%`;
    l.u = clamp(l.u + push.move.x * 3 * dt + ride.move.x * 1.5 * dt, -1.4, 1.4);
    l.y = runY(TOP_Z);
    const press = push.a && !l.wasA;
    l.wasA = push.a;
    const auto = l.t > 7;
    if (!(press && l.t > 0.15) && !auto) return;
    // the green zone is in the middle
    const off = Math.abs(k - 0.5);
    const good = off < GREEN * fair.of('bowlAim', l.team);
    l.v = good ? 14.5 : 11.5 - off * 8;
    l.ui.root.classList.remove('aiming');
    this.go(l, 'run');
    l.wasA = ride.a;
    this.big(l, good ? KEGLE_TEKST.perfect : off > 0.36 ? KEGLE_TEKST.weak : '', good ? 'good' : 'dim', 0.8);
    this.sound(good ? 'perfect' : 'whoosh', { vol: 0.6 });
    this.sound('roll', { vol: 0.7, pitch: 0.9 });
    push.fig.mood(good ? 'happy' : 'effort', 1);
    push.fig.play(good ? 'cheer' : null);
    this.show.input.rumble(push.team, 0.4, good ? 0.8 : 0.3, 140, push.slot);
    if (good) {
      this.show.state.count(push.member, 'perfects');
      if (Math.random() < 0.25) this.comment(KEGLE.perfect);
    }
    // what's waiting down there
    const name = KEGLE_TEKST.racks[l.rack];
    if (name && !good) this.big(l, name, 'dim', 1.1);
    const line = ({ tower: KEGLE.tower, giant: KEGLE.giant, gold: KEGLE.gold, run: KEGLE.run } as Partial<Record<Rack, string>>)[l.rack];
    if (line && this.show.state.firstTime(`bowl:${l.rack}`)) this.comment(line);
  }

  /** Down the run. */
  private run2(l: Lane, dt: number): void {
    const [, ride] = l.who;
    const slope = (runY(l.z) - runY(l.z - 0.3)) / 0.3;
    l.v += (slope * PULL - l.v * 0.16) * dt;
    l.v = Math.max(8.5, Math.min(27, l.v));
    const x0 = runX(l.z, l.side);
    l.z -= l.v * dt;
    const ground = l.y <= runY(l.z) + cross(l.u) + 0.05;
    // up and down: over the bumps it takes off by itself
    const g = this.gravity;
    const f = runY(l.z) + cross(l.u);
    l.vy -= g * dt;
    l.y += l.vy * dt;
    if (l.y <= f) {
      if (l.air > 0.25) {
        this.sound('bump', { vol: 0.6, pitch: 0.7 });
        l.shake = Math.max(l.shake, 0.35);
        this.puffAt(l, 6);
        l.wobble = Math.min(1, l.wobble + 0.35);
        this.show.input.rumble(ride.team, 0.4, 0.2, 90, ride.slot);
      }
      l.air = 0;
      l.vy = Math.max(l.vy, (f - l.y) / Math.max(dt, 1e-3) > 0 ? -slope * l.v : l.vy);
      l.vy = Math.max(-slope * l.v, l.vy > 0 ? l.vy : -1e3);
      l.y = f;
    } else l.air += dt;
    // sideways: the stick, the bends and the rim
    const bend = runX(l.z, l.side) - x0;
    const away = Math.sign(l.u) * Math.max(0, Math.abs(l.u) - 1.35) * 32;
    l.du += (ride.move.x * STEER * (ground ? 1 : 0.45) - away) * dt - bend * 0.55;
    l.du *= Math.exp(-dt * 2.4);
    l.u += l.du * dt;
    if (Math.abs(l.u) > 2.15) {
      l.u = Math.sign(l.u) * 2.15;
      if (Math.abs(l.du) > 3) {
        this.sound('bump', { vol: 0.45, pitch: 1.1 });
        l.wobble = Math.min(1, l.wobble + 0.3);
        l.v *= 0.94;
      }
      l.du *= -0.45;
    }
    // hop
    const press = ride.a && !l.wasA;
    l.wasA = ride.a;
    if (press && ground) {
      l.vy = Math.max(l.vy, 0) + (this.place === 'maane' ? 5.6 : 8);
      l.y += 0.06;
      l.air = 0.01;
      this.sound('boing', { vol: 0.5, pitch: 0.95 + Math.random() * 0.1 });
    }
    l.rollT -= dt * l.v;
    if (l.rollT < 0 && ground) {
      l.rollT = 5.5;
      this.sound('roll', { vol: 0.22, pitch: 0.7 + l.v * 0.02 });
    }
    // what stands in the way, and what lies about
    const lift = l.y - f;
    for (const r of l.rocks) {
      if (r.t >= 0 || Math.abs(r.z - l.z) > l.r + 0.4 || Math.abs(r.u - l.u) > l.r * 0.72 + 0.62 || lift > 1) continue;
      r.t = 0;
      r.v.set((r.u - l.u) * 5 + (Math.random() - 0.5) * 4, 8 + Math.random() * 4, -l.v * 0.75);
      const heavy = l.r > R * 1.2;
      if (!heavy) {
        l.v *= 0.6;
        l.du += (l.u > r.u ? 1 : -1) * 4;
        l.wobble = 1;
      }
      l.shake = 0.7;
      this.sound('thud', { vol: 0.8, pitch: 1.1 });
      this.sound(this.place === 'slik' ? 'squish' : this.place === 'skov' ? 'crunch' : 'shatter', { vol: 0.8 });
      this.show.input.rumble(ride.team, 0.8, 0.5, 200, ride.slot);
      this.bits.emit(r.o.position, { count: 26, colors: this.place === 'slik' ? ['#ff4d6d', '#ffffff', '#ffd23f'] : this.place === 'skov' ? ['#ffffff', '#dbe9ff'] : ['#59f0e0', '#c98bff', '#ffffff'], size: [0.14, 0.32], life: [0.5, 1], spread: 8, vel: v1.set(0, 6, -l.v * 0.4), gravity: 18, drag: 0.8 });
    }
    for (const b of l.boosts) {
      if (b.t >= 0 || Math.abs(b.z - l.z) > 1.1 || Math.abs(b.u - l.u) > 1.35 || lift > 0.7) continue;
      b.t = 0;
      l.v = Math.min(27, l.v + 7);
      this.sound('swoosh-up', { vol: 0.5, pitch: 1.4 });
      this.view.own[l.cam].zoom = 0.6;
      this.show.input.rumble(ride.team, 0.2, 0.8, 220, ride.slot);
    }
    const gift = l.gift;
    if (gift && gift.t < 0 && Math.abs(gift.z - l.z) < l.r + 0.5 && Math.abs(gift.u - l.u) < l.r * 0.7 + 0.75 && lift < 1.6) {
      gift.t = 0;
      gift.o.visible = false;
      this.unwrap(l, l.course.gift!.kind, gift.o.position);
    }
    l.trail.add(v0.set(runX(l.z, l.side) + l.u, l.y + 0.25, l.z), 0.75 * l.r);
    if (l.z <= DECK_Z - 1) this.toDeck(l);
  }

  private unwrap(l: Lane, kind: Extra, at: THREE.Vector3): void {
    this.sound('coin');
    this.sound('tada', { vol: 0.35, pitch: 1.3 });
    this.bits.emit(at, { count: 40, colors: ['#ff4d6d', '#ffd23f', '#3ddcff', '#7dff6a', '#ffffff'], size: [0.14, 0.26], life: [0.6, 1.1], spread: 7, vel: v1.set(0, 6, -l.v * 0.6), gravity: 14, drag: 1 });
    this.big(l, KEGLE_TEKST[kind], 'good', 1);
    this.show.state.count(l.who[1].member, 'treasure');
    if (kind === 'big') {
      void this.tl.tween(0.45, (v) => (l.r = R * (1 + 0.62 * v)), ease.outBack);
      this.comment(KEGLE.big);
      this.sound('pump', { vol: 0.8 });
    } else if (kind === 'bomb') {
      l.bomb = true;
      l.fuse.visible = true;
      this.comment(KEGLE.bomb);
    } else {
      this.comment(KEGLE.three);
      for (const s of [-1, 1]) {
        const o = new THREE.Mesh(l.skin.geometry, l.skin.material);
        o.scale.setScalar(0.72);
        this.plant(o);
        l.extra.push({ o, u: clamp(l.u + s * 1.5, -2.1, 2.1), dz: 0.9, b: null });
      }
    }
  }

  /** The ball leaves the run: from here it's physics. */
  private toDeck(l: Lane): void {
    const x = runX(l.z, l.side) + l.u - l.side * SIDE;
    const mass = l.r > R * 1.2 ? 30 : 5.5;
    l.main = { pos: new THREE.Vector3(x, Math.max(l.r, l.y - DECK_Y + l.r), l.z), v: new THREE.Vector3(l.du * 0.8, Math.min(l.vy, 3), -l.v), w: new THREE.Vector3(), r: l.r, mass, on: true };
    l.field.balls.push(l.main);
    for (const e of l.extra) {
      e.b = { pos: new THREE.Vector3(e.u, 0.85, l.z + e.dz), v: new THREE.Vector3((Math.random() - 0.5) * 2 - e.u * 0.3, 0, -l.v * 0.97), w: new THREE.Vector3(), r: 0.72 * R, mass: 4, on: true };
      l.field.balls.push(e.b);
    }
    this.go(l, 'crash');
  }

  private crash(l: Lane, dt: number): void {
    const b = l.main!;
    const [, ride] = l.who;
    // a last bit of steering, until the first pin
    if (l.hitT < 0 && b.pos.z > 3.5 && !l.gutter) b.v.x += ride.move.x * STEER * 0.5 * dt;
    const edge = BED - 0.1;
    if (!l.gutter && Math.abs(b.pos.x) > edge - 0.35 && b.pos.z > DECK_END + 0.4) {
      const s = Math.sign(b.pos.x);
      if (fair.has('bowlBumpers', l.team)) {
        b.pos.x = s * (edge - 0.35);
        if (b.v.x * s > 0) {
          b.v.x *= -0.6;
          this.sound('squeak', { vol: 0.4 });
        }
      } else if (Math.abs(b.pos.x) > edge + 0.1 && b.pos.z > -1) {
        l.gutter = true;
        b.r = Math.min(b.r, 0.95);
        if (l.hitT < 0) {
          this.big(l, KEGLE_TEKST.gutter, 'bad', 1.4);
          this.comment(KEGLE.gutter);
          this.sound('thud', { vol: 0.7, pitch: 0.7 });
        }
      }
    }
    // the one on top is thrown off
    if (!l.fly && (b.pos.z < 5.2 || l.gutter)) {
      const f = ride.fig.root;
      l.fly = { pos: f.position.clone(), v: new THREE.Vector3(b.v.x * 0.4 + (Math.random() - 0.5) * 2, this.place === 'maane' ? 6.5 : 9.5, b.v.z * 0.62), t: 0, spin: 7 + Math.random() * 4, down: false };
      ride.fig.mood('wow', 2);
      this.sound('whistle', { vol: 0.35, pitch: 1.2 });
      this.show.input.rumble(ride.team, 0.8, 0.8, 300, ride.slot);
    }
    if (l.hitT >= 0) l.hitT += dt;
    const over = l.hitT > 1.9 || (l.hitT > 1 && l.field.quiet) || (l.hitT < 0 && l.t > 1.7);
    if (!over) return;
    if (l.field.pins.every((p) => p.down)) this.count(l);
    else this.toSpare(l);
  }

  /** Some are left: the fallen ones are swept away, and the one who pushed gets a small ball. */
  private toSpare(l: Lane): void {
    this.go(l, 'spare');
    const [push] = l.who;
    for (const p of l.field.pins) {
      if (!p.down) continue;
      p.on = false;
      if (p.pos.z < DECK_END - 1.5) continue;
      this.smoke.emit(v0.set(p.pos.x + l.side * SIDE, p.pos.y + DECK_Y, p.pos.z), { count: 5, colors: ['#ffffff'], size: [0.5, 1], life: [0.25, 0.5], spread: 3, drag: 3, grow: 1.8 });
    }
    l.wasA = push.a;
    l.botAim = 0.5 + Math.random() * 1.1;
    l.botSlip = slip();
    l.arrow.visible = true;
    l.ui.tip.innerHTML = this.tip(push, KEGLE_TEKST.spareTip);
    l.ui.who.innerHTML = `<b>${esc(push.name)}</b> ${esc(KEGLE_TEKST.aims)}`;
    l.ui.root.classList.add('sparing');
    this.big(l, KEGLE_TEKST.spareBall, 'dim', 0.9);
    this.sound('join', { vol: 0.5 });
    if (this.show.state.firstTime('bowl:spare')) this.comment(KEGLE.spare);
  }

  /** Where the arrow for the small ball points after t seconds. */
  private swing(l: Lane, t: number): number {
    return l.side * Math.sin(t * 2.2 + 1) * (BED - 0.45);
  }

  private spare(l: Lane, dt: number): void {
    const [push] = l.who;
    const x = this.swing(l, l.t);
    if (l.shot < 0) {
      l.arrow.position.set(l.side * SIDE + x, DECK_Y + 0.05, 4);
      const press = push.a && !l.wasA && l.t > 0.2;
      l.wasA = push.a;
      if (!press && l.t < 3.4) return;
      l.shot = 0;
      l.arrow.visible = false;
      l.ui.root.classList.remove('sparing');
      const o = new THREE.Mesh(l.skin.geometry, l.skin.material);
      this.plant(o);
      const b: Ball = { pos: new THREE.Vector3(x, 1.3, 8.8), v: new THREE.Vector3(0, 1.5, -27), w: new THREE.Vector3(), r: 0.6 * fair.of('bowlAim', l.team), mass: 5, on: true };
      l.extra.push({ o, u: x, dz: 0, b });
      l.field.balls.push(b);
      this.sound('launch', { vol: 0.5, pitch: 1.3 });
      this.sound('boom', { vol: 0.4, pitch: 1.6 });
      l.shake = 0.5;
      this.smoke.emit(v0.set(l.side * SIDE + x, DECK_Y + 1.2, 8.2), { count: 12, colors: ['#ffffff'], size: [0.6, 1.3], life: [0.3, 0.7], spread: 4, vel: v1.set(0, 1, -6), drag: 3, grow: 2 });
      this.show.input.rumble(push.team, 0.6, 0.6, 160, push.slot);
      return;
    }
    l.shot += dt;
    if (l.shot > 1.9 || (l.shot > 0.85 && l.field.quiet)) this.count(l);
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

  /** What to press, with the button as it looks on this player's controller. */
  private tip(p: Player, text: string): string {
    const key = `<em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(p.team, 'A', p.slot))}</em>`;
    return `${key} ${esc(text)}`;
  }

  private pinHit(l: Lane, power: number, at: THREE.Vector3): void {
    if (this.phase !== 'play') return;
    const first = l.hitT < 0 && l.state === 'crash';
    if (first) {
      l.hitT = 0;
      l.slow = 0.34;
      l.slowT = 0.55;
      l.shake = 1;
      this.view.own[l.cam].flash = 0.16;
      this.sound('pin', { vol: 1 });
      this.sound('boom', { vol: 0.35, pitch: 1.3 });
      this.paparazzi.seen(l.who[1].member, 'falls');
      for (const p of l.who) this.show.input.rumble(l.team, 0.9, 0.9, 260, p.slot);
      if (l.bomb) {
        l.bomb = false;
        const w = v0.set(at.x + l.side * SIDE, at.y + DECK_Y, at.z).clone();
        this.boom(w, { size: 1.6 });
        l.shake = 1.5;
        l.field.blast(v1.set(at.x, 0.2, at.z), 7.5, 21);
      }
      this.bits.emit(v0.set(at.x + l.side * SIDE, at.y + DECK_Y + 0.6, at.z), { count: 26, colors: ['#ffffff', CONFIG.teams[l.team].color, '#ffe27a'], size: [0.12, 0.26], life: [0.5, 1], spread: 9, vel: v1.set(0, 5, -4), gravity: 16, drag: 0.8 });
    } else if (power > 2.5 && Math.random() < 0.5) this.sound('pin', { vol: Math.min(0.8, power * 0.09), pitch: 0.8 + Math.random() * 0.5 });
  }

  private pinDown(l: Lane): void {
    if (this.phase !== 'play') return;
    l.shown++;
    this.sound('pop', { vol: 0.3, pitch: 0.8 + l.shown * 0.09 });
    if (l.state === 'crash' || l.state === 'spare') this.big(l, String(l.shown), '', 0.9);
  }

  private count(l: Lane): void {
    const pins = l.field.pins;
    const down = pins.filter((p) => p.down);
    const pts = down.reduce((s, p) => s + p.worth, 0);
    const all = down.length === pins.length;
    this.go(l, 'count');
    const { state } = this.show;
    for (const p of l.who) state.count(p.member, 'hits', down.length);
    const [, ride] = l.who;
    if (all && l.shot >= 0) {
      this.big(l, KEGLE_TEKST.spare, 'strike', 1.3, `${pts} + 3`);
      this.addPoints(l.team, pts + 3);
      this.sound('tada', { vol: 0.6 });
      this.comment(pick([KEGLE.spare1, KEGLE.spare2]), true);
      this.show.stage.fx.confetti(l.cam === 0 ? 480 : 1440, 420, 60, 0.9);
      for (const p of l.who) p.fig.mood('happy', 2);
      state.count(l.who[0].member, 'saves');
    } else if (all) {
      this.big(l, KEGLE_TEKST.strike, 'strike', 1.3, `${pts} + 5`);
      this.addPoints(l.team, pts + 5);
      this.sound('fanfare', { vol: 0.5 });
      this.sound('cheer', { vol: 0.5 });
      this.comment(pick([KEGLE.strike1, KEGLE.strike2, KEGLE.strike3]), true);
      this.show.stage.fx.confetti(l.cam === 0 ? 480 : 1440, 420, 130, 1.1);
      // (whoever comes first is the one in the picture: the one down here among the pins)
      for (const p of [ride, l.who[0]]) {
        p.fig.mood('happy', 2);
        state.count(p.member, 'strikes');
      }
    } else if (!pts) {
      this.big(l, KEGLE_TEKST.none, 'bad', 1.2);
      this.sound('wrong', { vol: 0.5 });
      if (!l.gutter) this.comment(pick([KEGLE.none1, KEGLE.none2]));
      ride.fig.mood('sad', 2);
    } else {
      this.big(l, `+${pts}`, 'good', 1.1);
      this.addPoints(l.team, pts);
      this.sound('coin');
    }
  }

  // ═════════════════════════════ pins with a will of their own ═════════════════════════════

  private steerPins(l: Lane, _dt: number): void {
    const ballZ = l.state === 'run' ? l.z : l.main ? l.main.pos.z : 60;
    const near = clamp((17 - ballZ) / 13, 0, 1);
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
      p.q.premultiply(qa.setFromAxisAngle(v0.set(0, 0, 1), Math.sin(this.time * 2.4 + p.phase) * 0.035 + dx * 0.03));
    }
  }

  private drawPins(l: Lane): void {
    const count = { calm: 0, scared: 0, goldCalm: 0, goldScared: 0 };
    const ballZ = l.state === 'run' ? l.z : l.main ? l.main.pos.z : 60;
    const afraid = ballZ < 21 || l.state === 'crash' || l.state === 'count';
    // a new rack drops into place, one after the other
    const inn = l.state === 'back' ? (l.t * fair.of('bowlPace', l.team)) / BACK : 1;
    l.field.pins.forEach((p, i) => {
      if (!p.on) return;
      const key = p.gold ? (afraid ? 'goldScared' : 'goldCalm') : afraid ? 'scared' : 'calm';
      const im = l.pins[key];
      const k = clamp(inn * 2.2 - i * 0.12, 0, 1);
      v0.set(p.pos.x + l.side * SIDE, p.pos.y + DECK_Y + (1 - ease.outBounce(k)) * 5, p.pos.z);
      sc.setScalar(p.size * (k > 0 ? 1 : 0.0001));
      im.setMatrixAt(count[key]++, m4.compose(v0, p.q, sc));
    });
    for (const k of Object.keys(count) as (keyof typeof count)[]) {
      const im = l.pins[k];
      im.count = count[k];
      im.visible = count[k] > 0;
      im.instanceMatrix.needsUpdate = true;
    }
  }

  // ═════════════════════════════ how it looks ═════════════════════════════

  private animate(l: Lane, dt: number): void {
    const [push, ride] = l.who;
    const solo = push === ride;
    // ── the ball ──
    if (l.main) {
      const b = l.main;
      l.ball.position.set(b.pos.x + l.side * SIDE, b.pos.y + DECK_Y, b.pos.z);
      this.spin(l.skin, b.v.x, b.v.z, b.r, dt);
      if (b.pos.z < -40 || b.pos.y < -20) b.on = l.ball.visible = false;
      if (l.state === 'crash') l.trail.add(v0.set(l.ball.position.x, l.ball.position.y - b.r + 0.25, b.pos.z), 0.75 * b.r);
    } else {
      l.ball.position.set(runX(l.z, l.side) + l.u, l.y + l.r, l.z);
      if (l.state === 'run') this.spin(l.skin, l.du, -l.v, l.r, dt);
    }
    l.ball.scale.setScalar(l.main?.r ?? l.r);
    for (const e of l.extra) {
      if (e.b) {
        e.o.position.set(e.b.pos.x + l.side * SIDE, e.b.pos.y + DECK_Y, e.b.pos.z);
        this.spin(e.o, e.b.v.x, e.b.v.z, e.b.r, dt);
        e.o.scale.setScalar(e.b.r);
      } else {
        const z = l.z + e.dz;
        e.o.position.set(runX(z, l.side) + e.u, runY(z) + cross(e.u) + 0.72 * R, z);
        this.spin(e.o, 0, -l.v, 0.8, dt);
        e.o.scale.setScalar(0.72 * R);
      }
    }
    if (l.bomb) {
      l.fuse.getWorldPosition(v0);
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
      if (hit) w.scale.setScalar(1.7 + Math.sin(this.time * 16) * 0.25);
    }
    l.guide.update(dt, this.time, l.side, l.u, l.z, l.r, danger, l.state === 'run' || l.state === 'aim');
    (l.arrow.userData.time as { value: number }).value = this.time;

    // ── the one who pushes ──
    if (!solo) {
      const f = push.fig;
      const at = f.root;
      const top = runY(TOP_Z);
      if (l.state === 'aim' || l.state === 'back') {
        at.position.set(runX(l.z, l.side) + l.u, top, l.z + l.r + 0.95);
        at.rotation.set(0, Math.PI, 0);
        const w = Math.sin(this.time * 7) * 0.06;
        f.pose({ a0: [-1.5 + w, 0.12], a1: [-1.5 - w, 0.12], rx: 0.24, l0: [0.4, 0], l1: [-0.35, 0] }, 0.3);
      } else if (!f.playing) {
        at.position.z = Math.min(at.position.z, TOP_Z + 3.6);
        f.pose({ a0: [-2.6 + Math.sin(this.time * 11) * 0.3, 0.4], a1: [-2.6 - Math.sin(this.time * 11) * 0.3, 0.4], y: Math.abs(Math.sin(this.time * 7)) * 0.2 }, 0.25);
      }
    }
    // ── the one on top ──
    if (!l.fly) {
      const f = ride.fig;
      const at = f.root;
      const b = l.ball.position;
      const r = l.main?.r ?? l.r;
      at.position.set(b.x, b.y + r - 0.04, b.z);
      const rolling = l.state === 'run' || l.state === 'crash';
      const v = rolling ? (l.main ? -l.main.v.z : l.v) : 0;
      l.steps += dt * (rolling ? 3 + v * 0.95 : 1.2);
      l.wobble = Math.max(0, l.wobble - dt * 1.1);
      const lean = clamp(-l.du * 0.055 - ride.move.x * 0.12, -0.5, 0.5);
      const sway = Math.sin(this.time * (rolling ? 7 : 2.6)) * (0.06 + l.wobble * 0.3);
      const run = rolling ? 0.95 : 0.1;
      const s = Math.sin(l.steps);
      at.rotation.set(0, Math.PI, 0);
      const air = l.air > 0.05 ? 1 : 0;
      f.pose(
        {
          l0: [s * run * (1 - air) - air * 0.8, 0.05],
          l1: [-s * run * (1 - air) + air * 0.5, 0.05],
          a0: [-0.25 + Math.sin(this.time * 8.3) * 0.3 * (rolling ? 1 : 0.3), 1.45 + sway * 1.6 + air * 0.6 - lean],
          a1: [-0.25 - Math.sin(this.time * 7.1) * 0.3 * (rolling ? 1 : 0.3), 1.45 - sway * 1.6 + air * 0.6 + lean],
          rz: -(lean + sway) * 1.0,
          rx: rolling ? 0.12 + (l.v - 12) * 0.006 : 0,
          y: Math.abs(Math.cos(l.steps)) * 0.09 * run,
          hz: (lean + sway) * 0.6,
        },
        1 - Math.exp(-dt * 20),
      );
      f.mood(l.wobble > 0.4 ? 'wow' : l.air > 0.3 ? 'happy' : 'neutral', 0.2);
    }
    this.drawPins(l);
    // the names
    for (const p of l.who) {
      const f = p.fig.root;
      this.nameAt(p, v0.set(f.position.x, f.position.y + 4.4, f.position.z), l.cam);
    }
  }

  private spin(o: THREE.Object3D, vx: number, vz: number, r: number, dt: number): void {
    const v = Math.hypot(vx, vz);
    if (v < 0.01) return;
    o.quaternion.premultiply(qa.setFromAxisAngle(v1.set(vz / v, 0, -vx / v), (v * dt) / r));
  }

  /** Thrown off the ball: through the air, onto the belly, and up again. */
  private flyRider(l: Lane, dt: number): void {
    const fly = l.fly;
    if (!fly) return;
    const f = l.who[1].fig;
    fly.t += dt;
    if (!fly.down) {
      fly.v.y -= this.gravity * 0.85 * dt;
      fly.pos.addScaledVector(fly.v, dt);
      // the one who lives here doesn't want them in the lap
      if (fly.pos.z < -10.5) fly.v.z *= Math.exp(-dt * 9);
      f.root.position.copy(fly.pos);
      f.root.rotation.set(0, Math.PI, 0);
      f.body.rotation.x = -fly.t * fly.spin * -1;
      const k = Math.sin(this.time * 24);
      f.pose({ a0: [-2.4 + k * 0.5, 0.9], a1: [-2.4 - k * 0.5, 0.9], l0: [k * 0.6, 0.35], l1: [-k * 0.6, 0.35], rx: fly.t * fly.spin }, 1);
      const floor = 0.12;
      if (fly.pos.y < floor && fly.v.y < 0) {
        fly.pos.y = floor;
        fly.down = true;
        fly.t = 0;
        this.sound('thud', { vol: 0.5, pitch: 1.2 });
        this.smoke.emit(v0.copy(fly.pos).setY(0.4), { count: 10, colors: ['#ffffff'], size: [0.7, 1.4], life: [0.3, 0.7], spread: 3.5, drag: 3, grow: 1.8 });
      }
      return;
    }
    // flat on the belly, sliding – then a thumb in the air
    fly.v.x *= Math.exp(-dt * 4);
    fly.v.z *= Math.exp(-dt * 4);
    fly.pos.x += fly.v.x * dt;
    fly.pos.z = Math.max(-12, fly.pos.z + fly.v.z * dt);
    f.root.position.copy(fly.pos);
    const up = THREE.MathUtils.smoothstep(fly.t, 0.55, 0.9);
    f.root.rotation.set(0, Math.PI * (1 - up), 0);
    f.pose({ rx: 1.45 * (1 - up), y: 0.3 * (1 - up), a0: [-2.9 * (1 - up) - 0.2 * up, 0.5], a1: [-2.9, 0.4 + 0.2 * Math.sin(this.time * 14) * up], hx: -0.5 * (1 - up) }, 1 - Math.exp(-dt * 18));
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
    for (const b of l.boosts) (b.o.userData.time as { value: number }).value = this.time;
    if (l.gift && l.gift.t < 0) {
      l.gift.o.rotation.y = this.time * 1.7;
      l.gift.o.position.y = runY(l.gift.z) + cross(l.gift.u) + 0.12 + Math.abs(Math.sin(this.time * 3)) * 0.25;
    }
  }

  private puffAt(l: Lane, n: number): void {
    this.smoke.emit(v0.set(l.ball.position.x, l.y + 0.3, l.z), { count: n, colors: [this.place === 'slik' ? '#ffd9e6' : '#ffffff'], size: [0.6, 1.3], life: [0.3, 0.6], spread: 3, drag: 3, grow: 1.8 });
  }

  // ═════════════════════════════ the cameras ═════════════════════════════

  private moveCam(l: Lane, dt: number): void {
    const { side } = l;
    const x = runX(l.z, side);
    const b = l.ball.position;
    let k = 5;
    let fov = 60;
    let rush = 0;
    if (l.state === 'aim' || l.state === 'back' || l.state === 'done') {
      // from the outside, so the one who pushes doesn't hide the ball – and the rivals' tower is in the picture
      v0.set(x + side * 5.4, runY(TOP_Z) + 5.4, TOP_Z + 10.4);
      v1.set(x - side * 1.1, runY(TOP_Z) + 1.1, TOP_Z - 3.2);
      k = l.state === 'back' ? 6.5 : 4;
      fov = 56;
    } else if (l.state === 'run') {
      // over the shoulder: whoever is on top mustn't hide what's coming. It looks where the run goes.
      const far = clamp((l.v - 9) / 16, 0, 1);
      const ahead = l.z - 10;
      // higher where it's steep, or the ball hides the run in front of it
      const steep = clamp((runY(l.z + 3) - runY(l.z - 5)) / 8, 0, 0.5);
      v0.set(b.x + side * 2.9, l.y + 6.5 + steep * 11, l.z + 8.2 + far * 1.4);
      v1.set(runX(ahead, side) + l.u * 0.35 - side * 0.2, runY(Math.max(DECK_Z, ahead)) + 0.6 + (l.y - runY(l.z)) * 0.4, ahead);
      k = 9;
      fov = 58 + far * 14;
      rush = clamp((l.v - 17) / 10, 0, 1) * 0.3;
    } else {
      // in front of the deck, low, with the one who lives here behind it
      const spare = l.state === 'spare';
      v0.set(side * (SIDE + 1.9), DECK_Y + (spare ? 3.9 : 3), spare ? 11.2 : 10);
      v1.set(side * (SIDE - 0.1), DECK_Y + (spare ? 1.6 : 1.9), -0.8);
      k = l.state === 'crash' && l.t < 0.6 ? 7 : 4;
      fov = 54;
    }
    const fx = this.view.own[l.cam];
    fx.zoom += (rush - fx.zoom) * (1 - Math.exp(-dt * 7));
    const s = 1 - Math.exp(-dt * k);
    l.camPos.lerp(v0, s);
    l.camLook.lerp(v1, 1 - Math.exp(-dt * k * 1.25));
    l.fov += (fov - l.fov) * (1 - Math.exp(-dt * 4));
    l.shake *= Math.exp(-dt * 5.5);
    this.placeCam(l);
  }
  private placeCam(l: Lane): void {
    const cam = this.view.cams[l.cam];
    cam.position.copy(l.camPos);
    const q = Math.max(l.shake, this.shaking * 0.8);
    if (q > 0.01) {
      const t = this.time * 37 + l.cam * 9;
      cam.position.x += Math.sin(t) * 0.24 * q;
      cam.position.y += Math.sin(t * 1.31 + 2) * 0.24 * q;
    }
    cam.lookAt(l.camLook);
    if (Math.abs(cam.fov - l.fov) > 0.02) {
      cam.fov = l.fov;
      cam.updateProjectionMatrix();
    }
  }

  protected idle(dt: number): void {
    super.idle(dt);
    const u = this.view.split;
    if (this.phase === 'won' && u > 0) this.view.split = Math.max(0, u - dt * 2.4);
    if (this.phase !== 'play') for (const l of this.lanes) {
      if (this.phase === 'card' || this.phase === 'ready') {
        this.steerPins(l, dt);
        this.moveThings(l, dt);
        this.animate(l, dt);
        if (this.ownCamera) this.moveCam(l, dt);
      }
    }
  }

  protected onWon(): void {
    for (const l of this.lanes) {
      l.ball.visible = false;
      l.trail.mesh.visible = l.guide.mesh.visible = l.arrow.visible = false;
      for (const e of l.extra) e.o.visible = false;
      l.ui.root.classList.remove('on');
      for (const p of l.who) {
        p.fig.body.scale.setScalar(1);
        p.fig.body.position.set(0, 0, 0);
      }
    }
    this.layer.classList.remove('two');
    this.view.solo = 0;
    this.ownCamera = false;
  }
  protected partyAt(): THREE.Vector3 {
    return new THREE.Vector3(0, 0.05, -7.4);
  }

  // ── the one who lives here ──

  protected interest(out: THREE.Vector3): THREE.Vector3 | null {
    if (this.phase !== 'play') return null;
    const l = this.lanes[Math.floor(this.time / 3) % 2];
    return out.copy(l.fly ? l.fly.pos : l.ball.position);
  }
  /** Between the lanes, so all the pins feel it. */
  protected strikeAt(): THREE.Vector3 | null {
    return this.closing ? null : new THREE.Vector3(0, 0.1, 0.6);
  }
  protected onStrike(at: THREE.Vector3): void {
    if (this.phase !== 'play') return;
    let any = 0;
    for (const l of this.lanes) {
      any += l.field.blast(v0.set(at.x - l.side * SIDE, 0, at.z).clone(), 9.5, 9);
      l.shake = 1.2;
    }
    if (any) this.comment(this.place === 'slik' ? KEGLE.help_slik : this.place === 'skov' ? KEGLE.help_skov : KEGLE.help_maane, true);
  }

  // ═════════════════════════════ words ═════════════════════════════

  /** Big words on a team's own half. */
  private big(l: Lane, text: string, cls: string, secs: number, small = ''): void {
    if (!text) return;
    const d = l.ui.big;
    d.innerHTML = `${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}`;
    d.className = `kg-big ${cls}`;
    void d.offsetWidth;
    d.classList.add('show');
    window.clearTimeout(Number(d.dataset.t ?? 0));
    d.dataset.t = String(window.setTimeout(() => d.classList.remove('show'), secs * 1000));
  }

  private nameAt(p: Player, at: THREE.Vector3, cam: number): void {
    const s = this.view.project(at, undefined, cam);
    const r = this.view.frameRect(cam);
    const inside = s.visible && s.x > r.x + 40 && s.x < r.x + r.w - 40;
    p.tag.classList.toggle('hidden', !inside || this.view.split < 0.9 || this.phase !== 'play');
    p.tag.style.transform = `translate(${s.x.toFixed(0)}px, ${s.y.toFixed(0)}px)`;
  }

  // ═════════════════════════════ the computer's players ═════════════════════════════

  protected think(p: Player, _dt: number): void {
    const l = this.lanes.find((x) => x.team === p.team)!;
    p.a = p.b = false;
    p.move.x = p.move.y = 0;
    if (l.state === 'aim' && l.who[0] === p) {
      // (they try to hit the middle, and miss by a blink of an eye: so a wider green helps them as it helps people)
      const f = ((l.power % 1) + 1) % 1;
      const until = ((0.5 - Math.abs(f * 2 - 1)) * (f < 0.5 ? -1 : 1)) / (2 * SWEEP);
      if (l.t > l.botAim && Math.abs(until - l.botSlip) < 0.03) p.a = true;
      return;
    }
    if (l.state === 'spare' && l.who[0] === p && l.shot < 0 && l.t > l.botAim) {
      const left = l.field.pins.filter((q) => !q.down);
      const want = left.reduce((q, r) => q + r.pos.x, 0) / Math.max(1, left.length);
      if (Math.abs(this.swing(l, l.t + l.botSlip) - want) < 0.3) p.a = true;
      return;
    }
    if (l.who[1] !== p || (l.state !== 'run' && l.state !== 'crash')) return;
    // round what's in the way, over the presents, and then for the middle
    let want = l.z < 24 ? l.botAt * 0.7 : l.botAt;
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
    super.exit();
    for (const l of this.lanes) {
      l.trail.dispose();
      l.guide.dispose();
    }
  }
}

/** Arrows on the floor that push. */
function boostPad(color: string, w = 2.1, len = 3): THREE.Group {
  const g = new THREE.Group();
  const time = { value: 0 };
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
  g.userData.time = time;
  return g;
}
