import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { getPurchases } from '../../content/shop.ts';
import { FINALE as F, FINALE_TEKST as T } from '../../content/spil/finale.ts';
import type { Why } from '../../engine/album.ts';
import { fair, goalWorth } from '../../engine/fair.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { quality } from '../../engine/gfx/quality.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers, TEAM_IDS } from '../../engine/state.ts';
import { clamp, pick } from '../../engine/util.ts';
import type { World3D } from '../../engine/world.ts';
import type { Figure } from '../../figures/figure.ts';
import { ArcadeGame, type Player } from '../arcade/arcade.ts';
import type { Shoot, Subject } from '../arcade/paparazzi.ts';
import { OldTown } from '../../scenes/tivoli/oldtown.ts';
import { Mats } from '../worlds/kit.ts';
import { Bot } from './bots.ts';
import { forgetBulbs, onlyLight } from './bulbs.ts';
import { Director } from './camera.ts';
import { Guests } from './guests.ts';
import { FanCam } from './fancam.ts';
import { Album, FinaleHud } from './hud.ts';
import { Pitch } from './pitch.ts';
import { type Bulk, Press } from './press.ts';
import { DECK } from './rink.ts';
import type { Place } from './shots.ts';
import { bareKit, type Car, FEEL, type Gear, type Kit, RINK, Sim, type SimEvent } from './sim.ts';
import { type Mate, Squad } from './squad.ts';
import { BOOTH, Stadium } from './stadium.ts';
import { Commentator, Noise } from './talk.ts';
import { Tally } from './tally.ts';
import { blowOf, Frame, Tape } from './tape.ts';
import { fewShadows, tiny } from './thrift.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE MATCH ITSELF: puts the ice, the stadium, the guests and the family
//  together, and keeps them going frame by frame. sim.ts knows the rules,
//  pitch.ts draws the ice, stadium.ts everything round it; here they're told
//  about each other: what a bump sounds like, how it feels in the controller,
//  who gets the goal, what Kurt says about it.
//
//  The evening round it – rounds, changes of drivers, goals on television, the
//  end – is written in final.ts, which builds on this.
// ─────────────────────────────────────────────────────────────────────────────

export const STOP = Symbol('stop');
export const SKIP = Symbol('skip');
const { HL, DEPTH } = RINK;
/** How far the rink leans when a giant lifts it, and how fast things slide then. */
const LEAN = 0.125;
const SLIDE = 5.2;

export type LegKind = 'plain' | 'years' | 'tilt' | 'more' | 'last' | 'golden';
interface Wait {
  t: number;
  done?: () => boolean;
  ok: () => void;
  no: (why: unknown) => void;
}
/** Something that happens at a time in the round (seconds of play). */
export interface Cue {
  at: number;
  fn: () => void;
}
export interface Goal {
  team: 0 | 1;
  who: Player | null;
  helper: Player | null;
  own: boolean;
  hot: boolean;
  /** Which year it was (0 = this one). */
  n: number;
  /** When, on the tape; and in which end. */
  t: number;
  end: 1 | -1;
  worth: number;
  even: boolean;
}
/** An old year on its way out of the stadium. */
export interface Trip {
  n: number;
  t: number;
  end: number;
  p: THREE.Vector3;
  v: THREE.Vector3;
  from: THREE.Vector3;
  to: THREE.Vector3;
  gone: boolean;
  /** How long it lies in the net first. */
  rest: number;
  secs: number;
  colors: string[];
  /** What happens up there, if it isn't the usual bang. */
  bang?: (at: THREE.Vector3) => void;
}
/** So many seconds without a goal, and the goals begin to grow. */
const DRY = 16;
/** A lot of white in a lot of light: only the lamps themselves may glow. */
export const BLOOM: [number, number, number] = [0.5, 0.5, 1.25];
/** Where a car drives by itself. */
export interface Aim {
  x: number;
  z: number;
  yaw: number;
  t: number;
}

const v3 = new THREE.Vector3();
const eye = new THREE.Vector3();
const WARM = new THREE.Color('#fff0d6');
export const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const aurora = (w: World3D) => (w.sky.material as THREE.ShaderMaterial).uniforms.uAurora;

export abstract class Match extends ArcadeGame {
  level = 5;
  /** From now on the points are a secret (until the ceremony). */
  showScores = false;
  protected readonly kind = 'finale';
  protected readonly event = true;
  protected readonly night = true;
  protected readonly opens = true;
  protected readonly music = 'finale' as const;
  protected readonly goWord = T.go;

  protected sim!: Sim;
  protected pitch!: Pitch;
  protected stadium!: Stadium;
  protected guests!: Guests;
  protected squad!: Squad;
  protected tv!: Director;
  protected screenText!: FinaleHud;
  protected fancam!: FanCam;
  protected kurtSays!: Commentator;
  protected noise!: Noise;
  /** The evening's secret photographer; and how many pictures until he tries his equipment. */
  protected readonly reporter = new Press();
  private untried = 3;
  protected readonly tally = new Tally();
  protected readonly tape = new Tape();
  protected readonly live = new Frame();
  protected readonly past = new Frame();
  /** A replay: where the tape is, where it slows down and where it ends. */
  protected playback: { t: number; slow: number; to: number } | null = null;
  protected minds: Bot[] = [];
  protected byCar: (Player | null)[] = [null, null, null, null];
  protected driving4: ReadonlySet<Figure> = new Set();
  /** What the ice doesn't mirror. */
  private dull: THREE.Object3D[] = [];
  protected readonly told = { moon: 0, moonColor: new THREE.Color(), fireworks: 0, aurora: 0 };
  /** The cabins in the woods: behind the stands nobody sees them, so they aren't drawn. */
  /** Behind the stands. */
  private town!: OldTown;

  // ── the match ──
  protected goals: [number, number] = [0, 0];
  protected leg = 0;
  /** When there last was a big word about a save. */
  private savedAt = -99;
  protected legKind: LegKind = 'plain';
  /** Seconds left of the round, and seconds played of it. */
  protected clock = 0;
  protected spent = 0;
  protected dry = 0;
  /** Things move / the players steer / time runs. */
  protected rolling = false;
  protected driving = false;
  protected ticking = false;
  protected simT = 0;
  protected real = 0;
  protected cues: Cue[] = [];
  protected wentIn: Goal | null = null;
  protected landed = false;
  protected counting = -1;
  protected readonly told1 = new Set<string>();
  protected readonly aims: (Aim | null)[] = [null, null, null, null];
  protected readonly trips: Trip[] = [];
  /** The saucer has the ball under it. */
  protected carried = false;
  /** How high Børge and Misser hold their end (0–1), and how high they want it. */
  protected readonly lift = [0, 0];
  protected readonly wantLift = [0, 0];
  protected jolt = 0;
  /** The ball stays on the centre spot, whatever drives into it. */
  protected pinned = false;
  protected gloom = 0;
  protected wantGloom = 0;
  /** … and when even that isn't there: 0–1. */
  protected black = 0;
  protected wantBlack = 0;
  protected walkHome = 0;
  /** How patient everybody is in the golden goal (1 = the goals are wide open after half a minute). */
  protected readonly slow = (CONFIG.finale.goldenGoalSeconds || 30) / 30;

  // ── the script ──
  protected waits: Wait[] = [];
  protected skipping = false;
  /** A part that one press by the host ends. */
  protected inPart = false;
  protected over = false;

  constructor(show: Show) {
    super(show, { boardId: 'finale', key: '0-0', value: goalWorth(show.state) });
    this.ownCamera = true;
  }

  // ═════════════════════════════ the ice, the stadium and everybody in it ═════════════════════════════

  protected build(): void {
    const w = this.world;
    const sun = w.shadow.light;
    this.told.moon = sun.intensity;
    this.told.moonColor.copy(sun.color);
    this.told.fireworks = w.autoFireworks;
    this.told.aurora = aurora(w).value;
    w.autoFireworks = 0;
    w.pipe.setBloom(BLOOM);
    w.shadow.setRange(27);
    w.shadow.focus(new THREE.Vector3(0, 0, -2));

    const both = (key: 'podSpeed' | 'shotAim' | 'goalWidth'): [number, number] => [fair.of(key, 'kids'), fair.of(key, 'adults')];
    this.sim = new Sim({ speed: both('podSpeed'), aim: both('shotAim'), goal: both('goalWidth') });
    const bought = getPurchases(this.show.state);
    const ids = TEAM_IDS.map((t) => bought[t].map((p) => p.id as string));
    const kits = ids.map((l) => this.kitOf(l)) as [Kit, Kit];
    this.sim.equip(kits);

    const mats = new Mats(0, '#cfe0ff');
    const { scene } = this.view;
    this.stadium = new Stadium(mats);
    // (everybody who lives there is in here)
    this.town = new OldTown(w, false);
    scene.add(this.stadium.root, this.town.root);
    this.pitch = new Pitch(scene, mats, { glow: this.glow, bits: this.bits, smoke: this.smoke, boom: (at, o) => this.boom(at, { ...o, quiet: true }), flames: (at, o) => this.flames(at, o) }, this.sim.guards);
    this.sim.cars.forEach((c, i) => this.pitch.dress(i, this.pitch.trimOf(kits[c.team], c.slot, ids[c.team].includes('hat'))));
    this.guests = new Guests(scene, mats, this.pitch.rink, this.show.state.get('boss.done', false) && !kits.some((k) => k.kede));
    this.squad = new Squad(this.show.state, this.players, scene);
    this.minds = this.sim.cars.map((c) => new Bot(c, this.sim, 0.57));
    this.takeSeats();
    enableShadows(this.pitch.rink.deck);
    enableShadows(this.stadium.root);
    for (const o of [this.guests.borge.root, this.guests.misser.root, this.guests.zorp.root]) enableShadows(o);
    for (const m of this.squad.all) enableShadows(m.fig.root);

    // Kurt has a desk, a microphone and an opinion
    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.copy(BOOTH);
    k.root.rotation.set(0, 0, 0);

    // what the ice never shows: it's too dear, or too far away (the lamps are long streaks in it instead)
    this.dull = [this.guests.misser.root, this.guests.borge.root, this.stadium.crowd.root, this.stadium.lamps, this.stadium.screen.face, this.stadium.screen.sign];
    // (… nor the town behind the stands, nor noses and buttons)
    this.dull.push(this.town.root, ...this.world.ambience.children.filter((o) => (o as THREE.Mesh).isMesh && o !== this.world.sky));
    const people = [...this.pitch.cars, ...this.pitch.guards, ...this.squad.all.map((m) => m.fig)].map((o) => o.root);
    // (on a slower computer only the big pieces throw a shadow)
    const less = quality.tier.density < 1 ? 2 : 1;
    for (const o of people) {
      fewShadows(o, 0.3 * less);
      this.dull.push(...tiny(o, 0.45 * less));
    }
    if (this.guests.little) {
      fewShadows(this.guests.little.root, 1);
      this.dull.push(...tiny(this.guests.little.root, 1));
    }
    // (Kurt piece by piece: with him go two lamps, and a picture with fewer lamps needs all its shaders once more)
    k.root.traverse((o) => void ((o as THREE.Mesh).isMesh && this.dull.push(o)));
    // (hundreds of tiny bulbs in rough ice are only noise)
    this.stadium.root.traverse((o) => void (o.name === 'bulbs' && this.dull.push(o)));
    this.pitch.rink.ice.onlyMirrored.push(this.stadium.streaks, this.stadium.screen.haze);

    this.sim.lineUp();
    this.read();
    this.tv = new Director(this.view.cam);
    this.tv.snap(this.live);
    this.screenText = new FinaleHud(this.show, this.layer, this.root, new Album(this.show));
    this.kurtSays = new Commentator((l) => this.comment(l, true), () => this.show.kurt.speaking);
    this.noise = new Noise(this.show.audio, (n, o) => this.sound(n, o));
    this.smoke.floor = this.bits.floor = 0;
    this.stadium.screen.smile();
    this.fancam = new FanCam(this.stadium.screen, this.root);
    onlyLight(this.world.content);
    // (a goal or a save has to unfold before it's worth a picture)
    Object.assign(this.paparazzi.later, { goals: 0.75, saves: 0.75 });
    this.paparazzi.floor = (x, z) => this.pitch.rink.toWorld(x, 0, z, v3).y;
  }

  /** What a team has bought, as the rules see it. */
  protected kitOf(ids: string[]): Kit {
    const k = bareKit();
    for (const id of ids) {
      if (id === 'cannon' || id === 'freeze' || id === 'magnet') k.gear.push(id satisfies Gear);
      else if (id === 'turbo' || id === 'big' || id === 'plough' || id === 'snowman' || id === 'keeper' || id === 'kede' || id === 'biggoal') k[id] = true;
    }
    return k;
  }

  /** Whoever should be driving is in their car, everybody else at the bench. At once. */
  protected takeSeats(): void {
    this.byCar = [0, 1, 2, 3].map((i) => this.players.find((p) => p.index === i) ?? null);
    const seated = new Set<Mate>();
    for (const [i, p] of this.byCar.entries()) {
      if (!p) continue;
      const m = this.squad.of(p.member);
      seated.add(m);
      const car = this.pitch.cars[i];
      if (m.where === 'car' && car.fig === m.fig) continue;
      if (car.fig) car.leave();
      this.squad.sit(m, car);
    }
    for (const m of this.squad.all) if (!seated.has(m) && (m.where !== 'bench' || m.leap)) this.squad.stand(m);
    this.driving4 = new Set(this.players.map((p) => p.fig));
  }

  // ═════════════════════════════ the script's clock ═════════════════════════════

  /** Time that passes in the script (real seconds; slow motion doesn't make it longer). */
  protected pause(sec: number, done?: () => boolean): Promise<void> {
    if (this.over) return Promise.reject(STOP);
    if (this.skipping) return Promise.reject(SKIP);
    return new Promise((ok, no) => this.waits.push({ t: sec, done, ok, no }));
  }

  protected runClock(dt: number): void {
    if (!this.waits.length) return;
    const due = this.waits.filter((w) => (w.t -= dt) <= 0 || w.done?.());
    if (!due.length) return;
    this.waits = this.waits.filter((w) => !due.includes(w));
    for (const w of due) w.ok();
  }

  protected breakOff(why: symbol): void {
    const all = this.waits;
    this.waits = [];
    for (const w of all) w.no(why);
  }

  /** Something between the playing: one press by the host, and it's over. */
  protected async part(fn: () => Promise<void>): Promise<void> {
    this.inPart = true;
    this.skipping = false;
    try {
      await fn();
    } catch (e) {
      if (e !== SKIP) throw e;
    } finally {
      this.inPart = false;
      this.skipping = false;
    }
  }

  protected script(fn: () => Promise<void>): Promise<void> {
    return fn().catch((e) => {
      if (e !== STOP && e !== SKIP) throw e;
    });
  }

  /** Kurt says something, and the script waits until he's finished. */
  protected async tell(line: string, after = 0.25): Promise<void> {
    this.kurtSays.line(line, 3);
    await this.pause(0.4);
    await this.pause(12, () => !this.show.kurt.speaking);
    await this.pause(after);
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected think(p: Player, dt: number): void {
    const c = this.sim.cars[p.index];
    if (!this.driving) {
      p.move.x = p.move.y = 0;
      p.a = p.b = false;
      return;
    }
    this.minds[p.index].think(dt, c.input);
    p.move.x = c.input.x;
    p.move.y = c.input.z;
    p.a = c.input.a;
    p.b = c.input.b;
  }

  protected tick(): void {}
  /** The rules of the ice, for as long as something is going on there. */
  protected play(dt: number): void {
    const { sim } = this;
    if (this.ticking) {
      this.clock -= dt;
      this.spent += dt;
      this.dry += dt;
      while (this.cues.length && this.cues[0].at <= this.spent) this.cues.shift()!.fn();
      sim.widen(this.width());
      if (this.legKind !== 'golden' && this.dry > DRY && this.dry - dt <= DRY) {
        this.kurtSays.on('impatient', 1);
        this.message(T.impatient, 'info', 1.5);
      }
      this.lastSeconds();
    }
    for (const c of sim.cars) {
      const p = this.byCar[c.index];
      const a = this.aims[c.index];
      if (a) this.autopilot(c, a, dt);
      else {
        const on = this.driving && !!p;
        c.input.x = on ? p.move.x : 0;
        c.input.z = on ? p.move.y : 0;
        c.input.a = on && p.a;
        c.input.b = on && p.b;
      }
      if (p && this.ticking) this.tally.add(p.member, 'metres', c.speed * dt * 0.5);
    }
    sim.slopeX = SLIDE * (this.lift[0] - this.lift[1]);
    if (this.walkHome) this.goHome(dt);
    sim.step(dt);
    if (this.pinned) Object.assign(sim.main, { x: 0, z: 0, vx: 0, vz: 0 });
    this.simT += dt;
    this.read();
    this.tape.record().blend(this.live, this.live, 0);
    for (const e of sim.events) this.happened(e);
    sim.events.length = 0;
  }

  /** Drives there by itself, and turns the way it should. */
  protected autopilot(c: Car, a: Aim, dt: number): void {
    a.t += dt;
    const [dx, dz] = [a.x - c.x, a.z - c.z];
    const d = Math.hypot(dx, dz);
    c.input.a = c.input.b = false;
    c.input.x = c.input.z = 0;
    c.stun = c.frozen = 0;
    if (d > 1.4 && a.t < 1.9) {
      const k = Math.min(1, d / 4.5);
      c.input.x = (dx / d) * k;
      c.input.z = (dz / d) * k;
      return;
    }
    const k = 1 - Math.exp(-dt * 6);
    c.vx *= 1 - k;
    c.vz *= 1 - k;
    c.x += dx * k;
    c.z += dz * k;
    c.yaw += wrap(a.yaw - c.yaw) * k;
  }

  /** The crowd counts down. */
  protected lastSeconds(): void {
    const s = Math.ceil(this.clock);
    if (s > 10 || s < 1 || s === this.counting) return;
    this.counting = s;
    const loud = this.legKind === 'last';
    if (loud) {
      this.screenText.count(s);
      this.stadium.screen.words(String(s), '', '#ffe14d', '#0b0e2c');
      this.stadium.cheer('all', 0.25);
      this.sound('thud', { vol: 0.8, pitch: 0.9 });
    } else if (s > 5) return;
    else this.screenText.count(s);
    this.sound('tick', { vol: 1.6, pitch: s <= 3 ? 1.3 : 1 });
  }

  /** How wide the goals are now: they grow for as long as nobody scores. */
  protected width(): number {
    return this.legKind === 'golden' ? 1 + clamp(this.spent / (26 * this.slow)) * 1.1 : 1 + clamp((this.dry - DRY) / 14) * 0.5;
  }

  /** After a minute the ball has had enough, and walks out by itself. In the end nothing can stop it. */
  protected goHome(dt: number): void {
    const b = this.sim.main;
    if (!this.walkHome || !b.on) return;
    const late = this.spent > 58 * this.slow + 8;
    if (late) {
      b.fire = Math.max(b.fire, 0.5);
      b.vx = this.walkHome * 24;
      b.vz = (0 - b.z) * 4;
      b.y = 0;
      return;
    }
    b.vx += this.walkHome * 11 * dt;
    b.vz += -b.z * 5 * dt;
  }

  protected read(): void {
    const { rink } = this.pitch;
    this.live.read(this.sim, this.simT, rink.wantX, rink.wantZ, FEEL.PARKING);
  }

  // ── what the rules say has happened ──

  protected happened(e: SimEvent): void {
    const b = blowOf(e, this.sim, this.simT);
    this.tape.note(b);
    this.pitch.blow(b);
    this.noise.blow(b);
    const me = this.byCar[b.car] ?? null;
    const you = this.byCar[b.other] ?? null;
    const p = e.power;
    const { tally, kurtSays: say } = this;
    if (!this.ticking && this.phase !== 'play') return;
    switch (e.kind) {
      case 'balldrop':
        if (e.ball?.n === 0) this.landed = true;
        this.shake(0.12 + p * 0.2);
        break;
      case 'dash':
        this.feelIt(me, 0.15 + p * 0.5, 0.3, 60 + p * 120);
        if (p > 0.75 && me) {
          tally.add(me.member, 'supers');
          this.tv.punch = Math.max(this.tv.punch, 0.35);
        }
        break;
      case 'touch':
        if (me) tally.add(me.member, 'touches');
        break;
      case 'shot':
        if (me) tally.add(me.member, 'touches');
        this.feelIt(me, 0.3 + p * 0.6, 0.4, 90 + p * 130);
        this.tv.punch = Math.max(this.tv.punch, p * 0.9);
        if (p > 0.55) {
          this.hitStop(0.02 + p * 0.05);
          this.shake(0.12 + p * 0.22);
        }
        break;
      case 'bump':
        this.feelIt(me, 0.3 + p * 0.5, 0.3, 90);
        this.feelIt(you, 0.3 + p * 0.7, 0.5, 90 + p * 160);
        if (me && p > 0.3) tally.add(me.member, 'bumps');
        if (p > 0.5) {
          this.shake(p * 0.32);
          this.hitStop(p * 0.05);
          if (Math.random() < 0.5) say.on('bump', 0);
        }
        break;
      case 'mate':
        if (me) tally.add(me.member, 'mates');
        this.feelIt(you, 0.7, 0.7, 200);
        this.popAt(this.over_(e.x, e.z), T.mate, 'info', me?.color ?? '');
        say.on('mate', 0);
        break;
      case 'post':
        if (me) tally.add(me.member, 'posts');
        this.shake(0.25);
        this.hitStop(0.05);
        this.message(T.post, 'info', 1.1);
        say.on('post', 1);
        this.stadium.cheer('all', 0.35);
        break;
      case 'save':
        this.saved(e, me);
        break;
      case 'fire': {
        if (me) tally.add(me.member, 'fires');
        const mate = me && this.players.find((x) => x.team === me.team && x !== me);
        if (mate) tally.add(mate.member, 'fires');
        this.hitStop(0.08);
        this.shake(0.4);
        this.message(T.fire, 'good', 1.2);
        say.on('fire', 1);
        this.stadium.cheer('all', 0.5);
        break;
      }
      case 'doused':
        // (at full strength it's a save as well, and that's counted there)
        if (me && p < 1) tally.add(me.member, 'saves');
        say.on('doused', 1);
        this.shake(0.3);
        break;
      case 'cannon':
      case 'freeze':
      case 'magnet':
      case 'horn':
        if (me) tally.add(me.member, 'specials');
        this.feelIt(me, 0.5, 0.5, 130);
        if (e.kind !== 'freeze' && Math.random() < 0.4) say.on(e.kind, 0);
        break;
      case 'blast':
        this.shake(p * 0.25);
        this.feelIt(you, 0.7, 0.6, 180);
        break;
      case 'frozen':
        this.popAt(this.over_(e.x, e.z), T.frozen, 'info', '#8fe6ff');
        say.on('freeze', 1);
        this.feelIt(me, 0.2, 0.9, 400);
        break;
      case 'parkwarn':
        if (me) this.popAt(this.over_(e.x, e.z), T.parkingWarn, 'bad');
        break;
      case 'parking':
        if (me) tally.add(me.member, 'parked');
        this.popAt(this.over_(e.x, e.z), T.parking, 'info', '#ffd23f');
        this.feelIt(me, 1, 1, 300);
        this.stadium.cheer('all', 0.5);
        say.on('park', 1);
        break;
      case 'burst':
        this.popAt(this.over_(e.x, e.z), T.burst, 'bad');
        this.shake(0.25);
        say.on('burst', 1);
        break;
      case 'bored':
        say.on('bored', 0);
        break;
      case 'crumble':
        if (me) tally.add(me.member, 'bumps');
        say.on('snowDown', 1);
        break;
      case 'asleep':
        this.popAt(this.over_(e.x, e.z), T.asleep, 'info', '#c9b4ff');
        say.on('kede', 1);
        break;
      case 'goal':
        // (the ice goes on for a moment after the whistle: what goes in then doesn't count)
        if (this.wentIn || !this.driving) break;
        this.scored(e);
        break;
      default:
    }
  }

  protected saved(e: SimEvent, me: Player | null): void {
    // somebody stops the ball every few seconds: the big word is for when it was nearly in
    const close = (e.power ?? 0) > 0.5;
    this.stadium.cheer(e.x < 0 ? 0 : 1, close ? 0.7 : 0.25);
    if (close) {
      this.shake(0.3);
      this.hitStop(0.06);
      if (this.simT - this.savedAt > 5) {
        this.savedAt = this.simT;
        this.message(T.save, 'good', 1.1, me ? me.name : '');
      } else this.popAt(this.over_(e.x, e.z), T.save, 'good');
    }
    if (me && close) {
      this.pitch.cars[me.index].mood('cheer', 1.1);
      this.tally.add(me.member, 'saves');
      this.show.state.count(me.member, 'saves');
      this.kurtSays.on('save', 1);
    } else if (e.guard) {
      this.kurtSays.on(e.guard.kind === 'snowman' ? 'snowSave' : e.guard.kind === 'keeper' ? 'penguin' : 'kede', 1);
      if (e.guard.kind === 'keeper' && !this.told1.has('bow')) {
        this.told1.add('bow');
        this.message(T.bow[0], 'info', 2.2, T.bow[1]);
      }
    }
  }

  /** Big words: above the action, or below it if that's where the ball isn't. */
  protected message(text: string, cls: 'warn' | 'good' | 'info' | '' = '', secs = 1.4, small = ''): void {
    this.layer.classList.toggle('low', this.view.project(this.pitch.balls[0].root.position).y < 500);
    super.message(text, cls, secs, small);
  }

  /** Over somebody's head, in the world. */
  protected over_(x: number, z: number): THREE.Vector3 {
    return this.pitch.rink.toWorld(x, 3.6, z, new THREE.Vector3());
  }
  /** Whatever is filmed from close up is filmed from the ice, also while it tilts. */
  protected readonly onIce: Place = (v) => this.pitch.rink.deck.localToWorld(v);

  protected feelIt(p: Player | null, strong: number, weak: number, ms: number): void {
    if (p && !p.bot) this.show.input.rumble(p.team, strong, weak, ms, p.slot);
  }
  /** The numbers of a round go into the evening's statistics. */
  protected banked = new Map<string, number>();
  protected bank(): void {
    const { state } = this.show;
    // (it's only arithmetic: nothing to photograph)
    const ear = state.onCount;
    state.onCount = null;
    for (const m of allMembers()) {
      for (const [deed, stat] of [['bumps', 'bumps'], ['supers', 'boosts']] as const) {
        const k = `${m.team}${m.index}${deed}`;
        const now = this.tally.get(m, deed);
        const n = now - (this.banked.get(k) ?? 0);
        if (n > 0) state.count(m, stat, n);
        this.banked.set(k, now);
      }
    }
    state.onCount = ear;
    // (what everybody did, for the ceremony afterwards)
    state.set('finale.deeds', this.tally.deeds());
    state.flush();
  }

  // ═════════════════════════════ a goal ═════════════════════════════

  /** What counts is counted at once, whatever is shown afterwards. */
  protected scored(e: SimEvent): void {
    const team = e.team ?? 0;
    const worth = this.legKind === 'last' ? 2 : 1;
    const who = e.car ? this.byCar[e.car.index] : null;
    const helper = e.assist ? this.byCar[e.assist.index] : null;
    const { state } = this.show;
    this.goals[team] += worth;
    this.setPoints(TEAM_IDS[team], this.goals[team]);
    if (who && !e.own) {
      this.tally.add(who.member, 'goals');
      state.count(who.member, 'goals');
    }
    if (helper) this.tally.add(helper.member, 'assists');
    this.dry = 0;
    this.sim.widen(this.legKind === 'golden' ? this.width() : 1);
    const n = e.ball?.n ?? 0;
    const end = e.x < 0 ? -1 : 1;
    const g: Goal = { team, who, helper, own: e.own ?? false, hot: e.hot ?? false, n, t: this.simT, end, worth, even: this.goals[0] === this.goals[1] };
    const { rink } = this.pitch;
    rink.goalOf(end).goal();
    rink.goals[end < 0 ? 0 : 1].hit(end < 0 ? -e.z : e.z, 1.4, 1);
    this.sendOff(n, e, n === 0);
    this.stadium.screen.score(this.goals[0], this.goals[1], pick(T.board));
    this.stadium.cheer(team, 1);
    this.stadium.crowd.sad((1 - team) as 0 | 1, 0.8);
    this.stadium.flash(1);
    this.guests.cheer(team ? 1 : -1);
    this.squad.feel(team, true);
    this.squad.feel((1 - team) as 0 | 1, false);
    this.noise.excite = 1;
    this.sound('cheer', { vol: 1.1 });
    this.sound('hooter', { vol: n ? 0.5 : 1, pitch: team ? 0.92 : 1.06 });
    this.sound('boom', { vol: 0.8 });
    for (const p of this.players) if (p.index % 2 === team) this.show.input.rumble(p.team, 1, 1, 420, p.slot);
    if (n === 0 || this.legKind === 'golden') this.wentIn = g;
    else {
      // one of the old ones: the game goes on
      this.hitStop(0.07);
      this.message(T.year, 'good', 1.5, who ? who.name : '');
      if (!this.kurtSays.line(n === 3 ? F.yearBore : pick([F.yearOut1, F.yearOut2, F.yearOut3]), 2)) return;
    }
  }

  /** Into the net – and out over the city. */
  protected sendOff(n: number, e: SimEvent, big: boolean): void {
    const end = e.x < 0 ? -1 : 1;
    const b = this.live.balls[n];
    const ball = this.pitch.balls[n];
    ball.free = true;
    ball.feeling = 'out';
    ball.root.visible = true;
    const p = new THREE.Vector3(clamp(e.x, -HL - 1.2, HL + 1.2), 1.4, clamp(e.z, -4, 4));
    this.trips.push({
      n,
      t: 0,
      end,
      p,
      v: new THREE.Vector3(end * Math.max(10, Math.abs(b.vx)), 1.5, b.vz * 0.4),
      from: p.clone(),
      to: new THREE.Vector3(end * (big ? 34 : 52) + (Math.random() - 0.5) * 12, big ? 84 : 66, -250),
      gone: false,
      rest: big ? 0.44 : 0.3,
      secs: big ? 1.25 : 1.4,
      colors: [CONFIG.teams[TEAM_IDS[e.team ?? 0]].color, '#ffffff', '#ffd23f'],
    });
  }

  protected flyAway(dt: number, real: number): void {
    for (const o of [...this.trips]) {
      const view = this.pitch.balls[o.n];
      const was = o.t;
      o.t += o.t < o.rest ? dt : real;
      if (o.t < o.rest) {
        // caught by the net
        o.p.addScaledVector(o.v, dt);
        const back = HL + DEPTH - 1.2;
        if (Math.abs(o.p.x) > back) {
          o.p.x = o.end * back;
          o.v.x *= -0.25;
        }
        o.v.multiplyScalar(Math.exp(-dt * 5));
        view.roll.rotateZ(-o.end * dt * 9);
        o.from.copy(o.p);
      } else {
        const k = clamp((o.t - o.rest) / o.secs);
        if (was < o.rest) {
          // the goal is a cannon, really
          this.pitch.rink.toWorld(o.p.x, 1.6, o.p.z, v3);
          this.flames(v3, { color: '#ffb52e', size: 1.6, bits: 1.2, life: 0.6 });
          this.sound('launch', { vol: 1, pitch: 0.8 });
          this.sound('boom', { vol: 0.8, pitch: 1.2 });
          this.shake(0.35);
        }
        const h = 1 - (1 - k) ** 1.7;
        o.p.lerpVectors(o.from, o.to, h);
        o.p.y += Math.sin(h * Math.PI) * 26;
        view.roll.rotateX(-real * 13);
        view.roll.rotateZ(real * 5);
        // (it would be a dot otherwise)
        const big = 1 + h * 4.2;
        view.root.scale.setScalar(big);
        this.pitch.rink.deck.localToWorld(v3.copy(o.p));
        this.glow.emit(v3, { count: 5, jitter: 0.6 * big, spread: 1.4 * big, vel: eye.set(0, -2, 0), colors: ['#ffd36a', '#ff9a2a', '#ff5a1a', '#ffffff'], size: [0.35 * big, 0.95 * big], life: [0.3, 0.8], drag: 1, grow: 0.3 });
        if (k >= 1 && !o.gone) {
          o.gone = true;
          view.root.visible = false;
          this.pop(v3.clone(), o);
        }
      }
      view.root.position.copy(o.p);
      if (o.gone) {
        this.trips.splice(this.trips.indexOf(o), 1);
        view.root.scale.setScalar(1);
        if (o.n) view.free = false;
      }
    }
  }

  /** What's left of an old year. */
  protected pop(at: THREE.Vector3, o: Trip): void {
    if (o.bang) return o.bang(at);
    const fw = this.world.fireworks;
    const big = o.n === 0;
    fw.burst(at, { size: big ? 2.7 : 1.7, shape: big ? pick(['peony', 'willow', 'crackle', 'palm']) : 'ring', colors: o.colors, flash: 0.45 });
    if (big) {
      fw.burst(at.clone().add(eye.set(-34, 12, 10)), { size: 1.5, shape: 'ring', colors: ['#ffffff', o.colors[0]], flash: 0 });
      fw.burst(at.clone().add(eye.set(36, 4, 0)), { size: 1.4, shape: pick(['heart', 'smiley', 'peony']), colors: ['#ffd23f', o.colors[0]], flash: 0 });
    }
    this.sound('boom', { vol: big ? 1 : 0.6, pitch: big ? 0.8 : 1.1 });
    this.sound('crackle', { vol: 0.8, delay: 0.25 });
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(real: number): void {
    this.real = Math.min(real, 0.05);
    if (this.view) this.runClock(this.real);
    super.update(real);
    // (somebody is having their picture taken in the next frame: whatever is in front of them steps aside)
    if (this.view?.photo) this.view.photo.gone.push(...this.reporter.away.splice(0));
  }

  /** Where the evening's secret photographer stands. */
  protected photograph(p: Subject, why: Why, s: Shoot): boolean {
    // (not in a replay: it's an old picture already)
    if (this.playback) return false;
    if (why === 'won' || why === 'group') {
      this.reporter.group(s, why === 'won' && this.goals[0] !== this.goals[1] ? 6.2 : 8.3);
      return true;
    }
    const { cars, balls, guards } = this.pitch;
    const things: Bulk[] = [...cars.filter((c) => c.index !== p.index).map((c) => ({ root: c.root, r: 1.75 * c.grow })), ...balls.map((b) => ({ root: b.root, r: 1.4 })), ...guards.map((g) => ({ root: g.root, r: 1.6 }))];
    return this.reporter.stand(p.fig.root, s, things);
  }

  protected idle(dt: number): void {
    const { real, pitch, sim, tv, guests, stadium, view } = this;
    // (not the very first one: the shadows' shaders go by the lamps in the picture before)
    if (this.untried > 0 && --this.untried === 0) this.reporter.rehearse(view, pitch.waiting(), () => this.squad.settle());
    // ── the giants, the light ──
    for (const i of [0, 1]) this.lift[i] += (this.wantLift[i] - this.lift[i]) * (1 - Math.exp(-dt * 2.2));
    this.jolt = Math.max(0, this.jolt - dt * 2.4);
    const j = this.jolt * this.jolt * (0.25 + 0.75 * CONFIG.look.shake);
    pitch.rink.wantZ = LEAN * (this.lift[1] - this.lift[0]) + Math.sin(this.time * 41) * 0.03 * j;
    pitch.rink.wantX = Math.sin(this.time * 33) * 0.022 * j;
    this.gloom += (this.wantGloom - this.gloom) * (1 - Math.exp(-real * (this.wantGloom > this.gloom ? 7 : 4)));
    this.black += (this.wantBlack - this.black) * (1 - Math.exp(-real * 5));
    this.mood();

    // ── the ice ──
    if (this.rolling && !this.playback) this.play(dt);
    else if (!this.playback) this.read();
    let f = this.live;
    let step = dt;
    if (this.playback) {
      const p = this.playback;
      const was = p.t;
      step = real * (p.t < p.slow ? 1 : 0.42);
      p.t = Math.min(p.to, p.t + step);
      this.tape.play(p.t, this.past);
      for (const b of this.tape.between(was, p.t)) {
        pitch.blow(b);
        this.noise.blow(b);
      }
      f = this.past;
    }
    this.flyAway(dt, real);
    pitch.danger = this.playback ? 1 : Math.max(...([-1, 1] as const).map((s) => clamp(1.25 - sim.threat(sim.main, s))));
    pitch.dark = this.gloom;
    pitch.show(step, f, view.cam);
    pitch.settle(dt);
    if (this.carried) this.carry();

    // ── round it ──
    const b = f.balls[0];
    const flying = this.trips.find((o) => o.n === 0);
    if (flying) pitch.rink.deck.localToWorld(eye.copy(flying.p));
    else if (b.on) pitch.rink.toWorld(b.x, 1.5 + b.y, b.z, eye);
    else eye.set(0, 4, 2);
    const beat = this.show.audio.beats() === null ? Math.pow(1 - ((this.time * 2.1) % 1), 3) : this.beat;
    guests.update(dt, beat, eye);
    this.squad.update(dt, eye, this.driving4);
    stadium.update(dt, beat, eye.x, eye.z, this.show.stage.renderer.domElement.height);
    this.town.update(dt);
    this.fancam.update(real);
    this.show.kurt3d.eyeLook.set(clamp(eye.x / 22, -1, 1), clamp((eye.y - 8) / 30, -0.6, 0.8));

    // ── the pictures ──
    tv.also = this.carried && guests.saucer.y < 13 ? guests.saucer : null;
    tv.slant = tv.matching ? pitch.rink.tilted : 0;
    const riding = !tv.matching;
    tv.update(riding ? real : dt, f, this.shaking, real);

    // ── words and sounds ──
    this.kurtSays.update(real);
    this.noise.update(real, this.live, this.playback || this.phase !== 'play' ? 0 : this.driving ? 1 : 0.35, pitch.balls[0].feeling === 'snore' && this.rolling && b.on);
    const mood0 = pitch.balls[0].feeling;
    if (this.ticking && mood0 === 'snore') this.kurtSays.on('snore', 0);
    if (this.ticking && mood0 === 'dizzy') this.kurtSays.on('dizzy', 0);
    this.names();
    if (this.phase === 'play') {
      if (this.legKind === 'golden') this.screenText.sudden();
      else this.screenText.clock(this.clock, !this.ticking);
    }
  }

  /** Names over the cars, and whether B is ready. */
  protected names(): void {
    if (this.phase !== 'play') return;
    for (const p of this.players) {
      const c = this.live.cars[p.index];
      this.screenText.tag(p, this.sim.cars[p.index].gear, c.load);
      this.tagAt(p, this.pitch.rink.toWorld(c.x, c.y + 3.1 * this.pitch.cars[p.index].grow, c.z, v3));
    }
  }

  /** The ball hangs in the saucer's light, and isn't happy about it. */
  protected carry(): void {
    const at = this.guests.saucer;
    const ball = this.pitch.balls[0];
    ball.root.visible = at.y < 32;
    ball.root.position.set(at.x + Math.sin(this.time * 3.1) * 0.25, at.y - DECK - 2.55 + Math.sin(this.time * 2.1) * 0.22, at.z);
    ball.root.scale.setScalar(1);
    ball.roll.scale.setScalar(1.4);
    ball.roll.rotation.set(0.25, Math.sin(this.time * 1.4) * 0.5, Math.sin(this.time * 2.6) * 0.16);
  }

  /** What the light is like. */
  protected mood(): void {
    const w = this.world;
    const g = this.gloom;
    const lit = this.stadium.light;
    const sun = w.shadow.light;
    sun.intensity = THREE.MathUtils.lerp(0.55, 1.45, lit) * (1 - Math.max(g * 0.6, this.black * 0.72));
    sun.color.set('#c4d4ff').lerp(WARM, lit * 0.8);
    this.pitch.rink.ice.neon = g;
    aurora(w).value = this.told.aurora * (1 + g * 0.6);
  }

  protected beforeView(): void {
    const { ice } = this.pitch.rink;
    ice.tracks.render(this.show.stage.renderer, this.real);
    // from high up nobody misses the reflections of those who sit in the cars; close to the ice everybody is in it
    ice.unmirrored.length = 0;
    ice.unmirrored.push(...this.dull);
    if (this.view.cam.position.y > 8) for (const m of this.squad.all) ice.unmirrored.push(m.fig.root);
    const { root } = this.guests.zorp;
    if (root.position.y > 15) ice.unmirrored.push(root);
  }
  // ═════════════════════════════ the host ═════════════════════════════

  onKey(e: KeyboardEvent): boolean {
    if (e.code !== 'KeyB' || this.phase !== 'play') return false;
    if (this.rolling && this.ticking && !this.wentIn) {
      this.sim.serve(0, 0, 0, 12);
      this.pitch.balls[0].free = false;
      this.show.hud.toast(T.newBall, 1600);
      this.kurtSays.line(F.newBall, 1);
    }
    return true;
  }

  exit(): void {
    this.over = true;
    this.breakOff(STOP);
    if (this.pitch) {
      const w = this.world;
      w.shadow.light.intensity = this.told.moon;
      w.shadow.light.color.copy(this.told.moonColor);
      w.autoFireworks = this.told.fireworks;
      w.pipe.setBloom([0.8, 0.55, 1.0]);
      aurora(w).value = this.told.aurora;
      this.town.dispose();
      this.noise?.stop();
      this.screenText?.dispose();
      this.squad?.dispose(new Set(this.players.map((p) => p.fig)));
      this.guests?.dispose();
      this.pitch.dispose();
      this.stadium.dispose();
      forgetBulbs();
    }
    super.exit();
  }
}
