import '../../styles/boss.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KEDE, KEDE_TEKST as T } from '../../content/spil/kede.ts';
import type { Why } from '../../engine/album.ts';
import type { Btn } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers, type Member, memberKey, TEAM_IDS } from '../../engine/state.ts';
import { ease, el, esc, formatPoints } from '../../engine/util.ts';
import { plate, star } from '../../figures/shapes.ts';
import { Stall } from '../../scenes/stall.ts';
import { OldTown } from '../../scenes/tivoli/oldtown.ts';
import { cardPhoto, Handover, nextTurns, type Turn } from '../../ui/handover.ts';
import type { CardOpts } from '../../ui/versus-card.ts';
import { ArcadeGame, type ArcadeSpec, type Player } from '../arcade/arcade.ts';
import type { Shoot, Subject } from '../arcade/paparazzi.ts';
import { canvasTex } from '../kit.ts';
import { Bars, Beam, Bullets, Letters, Pie, Stomp, type Noise } from './attacks.ts';
import { Balls, type Thrown } from './balls.ts';
import { Bots } from './bots.ts';
import { Buckets } from './buckets.ts';
import { biscuit, mug } from './coffee.ts';
import { BIG, Crew, PAINTS } from './crew.ts';
import { Family, type Mate } from './family.ts';
import type { Attack, Runner } from './field.ts';
import { face } from '../../ui/faces.ts';
import { BossHud } from './hud.ts';
import { Kedezilla } from './kedezilla.ts';
import { Blots, Marks } from './marks.ts';
import { FlatShow, sticker, type FlatSlide } from './flat.ts';
import { COLOURS, HAT_Y, SMALL, dance, hatOn } from './friend.ts';
import { Giant, HOME, HOME_TURN, PARTS, RING, RING_TURN, type Part } from './giant.ts';
import { ICONS, ringPhoto, Rings } from './rings.ts';
import { VIVID } from './scales.ts';
import { FakeShop } from './trick.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KEDEZILLA. Between round 2 and the shop, the evening's boring slides come
//  back: 2,023 of them, as one monster. For once the kids and the parents are
//  on the same team.
//
//    opening   it looks like the shop …
//    part 1    paint it! (boss.ts, attacks.ts, crew.ts)
//    part 2    sucked into the slide show (flat.ts)
//    part 3    Kurt grows as big as the monster (giant.ts)
//
//  Between the parts somebody else gets the controllers (it has a coffee break,
//  or sees stars), so everybody in the family gets a turn (family.ts).
//
//  Nobody can lose: a hit puts you to sleep until a friend wakes you up. The
//  whole thing takes about six minutes, however well they do.
// ─────────────────────────────────────────────────────────────────────────────

/** Thrown through the script when the host stops the fight, or jumps to its next part. */
const STOP = Symbol('stop');
const SKIP = Symbol('skip');

const SLIDES = 2023;
const DEN = -30;
const { clamp, damp, lerp } = THREE.MathUtils;
const TAU = Math.PI * 2;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const v = new THREE.Vector3();
const CAMERA = new THREE.Vector3(0, 5, 60);

// ── the slides from the evening's very beginning ──
const FLAT: FlatSlide[] = [
  { lines: [{ text: T.slide1[0], size: 200, top: 470 }, { text: T.slide1[1], size: 200, top: 735 }], mouse: 0 },
  { lines: T.slide2.map((text, i) => ({ text, size: 172, top: 312 + i * 236 })), mouse: 2.2, grab: true },
  { lines: T.slide3.map((text, i) => ({ text, size: i ? 92 : 118, top: [296, 478, 648, 820][i], sway: i ? [170 + i * 25, 0.85 + i * 0.12] : undefined })), mouse: 1.5, tilt: 0.075 },
];

// ── Kurt, as tall as a house: who steers what, and after the wires have been swapped ──
//    (kids 1, parents 1, kids 2, parents 2)
const FIRST: Part[] = ['fist', 'shield', 'rocket', 'laser'];
const THEN: Part[] = ['laser', 'rocket', 'shield', 'fist'];
/** Where everybody runs to when it's their turn. */
const MARKS: [number, number][] = [[-9, 12.5], [9, 12.5], [-3.4, 15], [3.4, 15]];
/** The last slides are for the last beam. */
const LEFT_OVER = 140;

/** Somebody on the way through the air (into the screen, or out of it). */
interface Flight {
  r: Runner;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  secs: number;
  out: boolean;
}

interface Wait {
  t: number;
  done?: () => boolean;
  ok: () => void;
  no: (why: unknown) => void;
}

export class BossGame extends ArcadeGame {
  level = 5;
  protected readonly kind = 'kede';
  protected readonly event = true;
  protected readonly night = true;
  protected readonly opens = true;
  protected readonly music = 'boss' as const;
  protected readonly goWord = T.go;

  private kede!: Kedezilla;
  private town!: OldTown;
  private crew!: Crew;
  private board!: BossHud;
  private stall!: Stall;
  private den = new THREE.Group();
  private marks = new Marks(80);
  private blots = new Blots(150);
  private balls!: Balls;
  private buckets = new Buckets();
  private bullets!: Bullets;
  private letters!: Letters;
  private bars!: Bars;
  private pie!: Pie;
  private stomp!: Stomp;
  private beam!: Beam;
  private attacks: Attack[] = [];
  private brains = new Bots();
  private pieTags: HTMLElement[] = [];
  private pools: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>[] = [];

  /** Which part of the fight is on. */
  private now: 'none' | 'paint' | 'flat' | 'giant' | 'end' = 'none';
  private giant!: Giant;
  private rings!: Rings;
  /** Where the four run to by themselves (a scene is playing). */
  private places: [x: number, z: number][] | null = null;
  private glides: { t: number; secs: number; fn: (k: number) => void; how: (k: number) => number }[] = [];
  private blowKind: 'cards' | 'lunge' = 'cards';
  /** Everybody presses at once: how well they did it, one by one. */
  private four: number[] | null = null;
  private combo = 0;
  /** Everybody hammers: how many times, and how hard right now. */
  private hammer: { n: number; heat: number } | null = null;
  private kurtIsle = 0;
  /** The little monster's party hat. */
  private hat!: THREE.Group;
  private dancing = false;
  /** Its yawn pulls everybody towards it (units a second). */
  private wind = 0;
  private fliers: Flight[] = [];
  /** Everybody as a sticker, for part 2. */
  private films = new Map<string, HTMLCanvasElement>();
  /** Everybody, also those whose turn it isn't. */
  private family!: Family;
  /** Somebody else is getting the controllers: a card for each of them. */
  private handover: Handover | null = null;
  private changing = false;
  /** On their way past each other: they clap hands. */
  private passing: { r: Runner; m: Mate }[] = [];
  private mug!: THREE.Group;
  private biscuit!: THREE.Group;
  /** They go round its head. */
  private stars = new THREE.Group();
  private flat: FlatShow | null = null;
  /** Slides left, where this part ends, and how long it's meant to last. */
  private count = SLIDES;
  private goal = SLIDES;
  private from = SLIDES;
  private partSecs = 80;
  private partT = 0;
  private owed = 0;
  private hitTimes: number[] = [];
  private blind = 0;
  private bucketT = 9;
  /** The monster can be seen. */
  private risen = false;
  private onStage = false;
  private isle = [0, 0, 0, 0];
  private isleOn = false;
  private waits: Wait[] = [];
  private skipping = false;
  private skipArmed = 0;
  private thuds = 0;
  private splatT = 0;
  private said = new Set<string>();

  constructor(show: Show) {
    super(show, { boardId: 'boss', key: '0-0', value: 1000 });
  }

  protected describe(): ArcadeSpec {
    return {
      title: T.title,
      icon: T.icon,
      sub: T.sub,
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: T.howStick },
        { icon: 'A', text: T.howA },
        { icon: 'B', text: T.howB },
        { icon: '🟥', text: T.howRed },
        { icon: '💤', text: T.howWake },
      ],
      rules: [KEDE.rule1, KEDE.rule2, KEDE.rule3],
      variant: KEDE.rule1,
      seconds: 0,
    };
  }
  protected onCard(o: CardOpts): CardOpts {
    return { ...o, points: `${formatPoints(CONFIG.games.bossPoints)} ${T.reward}`, together: T.mid };
  }
  /** (Inside the slide show there's no picture of ours to turn upside down.) */
  protected get showing(): boolean {
    return this.changing || !!this.places || this.filming || !(this.now === 'paint' || this.now === 'giant');
  }

  /** Nobody would believe it without the monster in the picture. */
  protected photograph(p: Subject, why: Why, s: Shoot): boolean {
    if (this.now === 'giant') s.worth = 1.3;
    if (!this.risen || why === 'won' || (this.now === 'giant' && Math.random() < 0.45)) return true;
    const beast = this.kede.head.getWorldPosition(V(0, 0, 0));
    const at = p.fig.root.getWorldPosition(V(0, 0, 0));
    // from below, with the monster looking over their shoulder: from their feet to the top of its head
    s.az = Math.atan2(at.x - beast.x, at.z - beast.z) + (Math.random() < 0.5 ? -0.27 : 0.27);
    s.dist = 3.9 * s.size;
    const eye = at.y + 0.75 * s.size;
    const high = Math.atan2(beast.y + 14 - eye, Math.hypot(at.x - beast.x, at.z - beast.z) + s.dist);
    const low = -0.22;
    s.fov = THREE.MathUtils.clamp(THREE.MathUtils.radToDeg(high - low), 44, 84);
    s.up = -Math.max(0, low + THREE.MathUtils.degToRad(s.fov / 2));
    s.look.y = eye + Math.sin(-s.up) * s.dist;
    s.blur = 0.2;
    s.turn = 1;
    return true;
  }

  // ═════════════════════════════ what's there ═════════════════════════════

  protected build(): void {
    const w = this.world;
    w.autoFireworks = 0;
    w.shadow.setRange(30);
    w.shadow.focus(V(0, 0, 2));
    // Kurt is behind his counter from the very start: he brings two lamps of his own, and the shaders
    // that are made ready now go by how many lamps there are.
    const kurt = this.show.kurt3d;
    kurt.reset();
    kurt.root.visible = true;
    kurt.root.position.set(0, 0.6, -1.7);
    kurt.root.rotation.set(0, 0, 0);
    this.glow.vivid();
    this.bits.vivid(true);
    this.smoke.floor = 0;

    this.town = new OldTown(w);
    this.view.scene.add(this.town.root);

    this.stall = new Stall();
    this.kede = new Kedezilla(this.den);
    this.kede.root.position.set(0, 0, DEN);
    this.kede.scales.eye.set(0, 0, DEN);
    this.kede.settle();
    this.kede.scales.findFront(V(0, 0, 1));
    this.kede.scales.makeLitter(420);
    this.kede.gather = 0;
    this.kede.bare = true;
    this.kede.head.visible = false;
    this.hat = hatOn(this.kede);
    this.hat.visible = false;
    this.kede.onStep = (at) => {
      this.shake(0.35);
      this.sound('thud', { vol: 1.2, pitch: 0.55 });
      this.puff(at, 26, 7, 3.2);
      // (and there's snow on all the roofs)
      for (const p of this.town.gutters(6, at, 78)) this.smoke.emit(p, { count: 7, jitter: 2.2, spread: 2.4, vel: V(0, -2, 0), colors: ['#ffffff', '#dfe7f7'], size: [0.8, 2], life: [0.9, 1.5], gravity: 13, drag: 0.8, grow: 1.2 });
    };

    const noise: Noise = {
      thud: (at, size) => {
        if (this.thuds++ > 5) return;
        this.puff(at, Math.round(9 * size), 4.5 * size, 1.7 * size);
        this.shake(0.13 * size);
        this.sound('thud', { vol: 0.55 * size, pitch: 0.8 + Math.random() * 0.35 });
      },
      sound: (n, o) => this.sound(n, o),
    };
    this.bullets = new Bullets(this.marks, noise);
    this.letters = new Letters(this.marks, noise);
    this.bars = new Bars(this.marks, noise);
    this.pie = new Pie(noise);
    this.stomp = new Stomp(noise);
    this.beam = new Beam(noise);
    this.attacks = [this.bullets, this.letters, this.bars, this.pie, this.stomp, this.beam];

    this.crew = new Crew(this.players, {
      onThrow: (r, from, big) => this.throwPaint(r, from, big),
      onAsleep: (r) => this.fellAsleep(r),
      onAwake: (r, by) => this.wokeUp(r, by),
      onJump: (r) => this.sound('boing', { vol: 0.25, pitch: 1.5 + r.p.index * 0.1 }),
      onLand: (r) => this.puff(r.pos, 6, 2.5, 0.8),
      onAllAsleep: () => void this.aside(() => this.wakeEverybody()),
    });
    this.balls = new Balls(64, (b, at, dir) => this.landed(b, at, dir), (b) => {
      if (Math.random() < 0.35) this.glow.emit(b.pos, { count: 1, jitter: 0.2, spread: 0.6, colors: [b.by.css], size: [0.25, 0.5], life: [0.2, 0.4], gravity: 6 });
    });
    this.family = new Family(this.show.state, this.players);
    for (const m of this.family.all) this.den.add(m.fig.root);
    // (a photographer in the middle of the fight would make everything stop for a moment)
    for (const m of allMembers()) {
      this.films.set(memberKey(m.team, m.index), sticker(this.show, m));
      cardPhoto(this.show, m, 'card');
      cardPhoto(this.show, m, 'yes');
      face(this.show, m);
      ringPhoto(this.show, m);
    }
    this.props();
    this.giant = new Giant(this.show.kurt3d, this.kede, this.stall.light, {
      sound: (n, o) => this.sound(n, o),
      shake: (k) => this.shake(k),
      hitStop: (s) => this.hitStop(s),
      bits: (at, n, speed, colors, size = 0.6) => this.bits.emit(at, { count: n, jitter: 1.5, spread: speed, vel: v.set(0, speed * 0.4, 0).clone(), colors, size: [size * 0.6, size * 1.5], life: [0.9, 2.1], gravity: 26, drag: 0.9 }),
      sparks: (at, n, speed, colors, size = 1.4) => this.glow.emit(at, { count: n, jitter: 0.6, spread: speed, colors, size: [size * 0.5, size * 1.3], life: [0.25, 0.6], gravity: 12, drag: 2.2 }),
      puff: (at, n, spread, size) => this.puff(at, n, spread, size),
      hit: (move, at, quality) => this.struck(move, at, quality),
      blocked: (at) => this.popAt(at.clone(), T.blocked, 'info'),
      hurt: () => this.kurtHurt(),
      zoom: (k) => this.push(0, -0.6 * k, -7 * k),
      seated: (r) => {
        this.sound('thud', { vol: 0.6, pitch: 1.3 });
        this.sound('pop', { vol: 0.5, pitch: 0.9 + r.p.index * 0.15 });
        this.show.input.rumble(r.p.team, 0.5, 0.2, 130, r.p.slot);
      },
    });
    this.den.add(this.giant.root);
    this.den.add(this.marks.mesh, this.blots.mesh, this.balls.mesh, this.buckets.root, ...this.attacks.map((a) => a.root));
    this.view.scene.add(this.den, this.stall.root);
    this.board = new BossHud(this.show, this.layer, this.crew.list, SLIDES);
    this.rings = new Rings(this.show, this.layer, this.crew.list, {
      shown: (part, r, secs) => {
        this.giant.prepare(part, secs);
        if (part === 'shield' && !this.four) this.giant.threaten(secs + 0.42, this.blowKind);
        this.board.turn(r);
        this.show.input.rumble(r.p.team, 0.15, 0.6, 120, r.p.slot);
        this.sound('beep', { vol: 0.35, pitch: { shield: 0.8, fist: 1, laser: 1.5, rocket: 0.65 }[part] });
      },
      judged: (part, r, quality) => this.judged(part, r, quality),
    });
    // everybody carries a pool of light in their own colour
    const soft = canvasTex(128, 128, (g, w) => {
      const f = g.createRadialGradient(w / 2, w / 2, 0, w / 2, w / 2, w / 2);
      f.addColorStop(0, 'rgba(255,255,255,1)');
      f.addColorStop(0.6, 'rgba(255,255,255,.75)');
      f.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = f;
      g.fillRect(0, 0, w, w);
    });
    const disc = new THREE.PlaneGeometry(10.4, 10.4).rotateX(-Math.PI / 2);
    this.pools = this.crew.list.map((r) => {
      const m = new THREE.Mesh(disc, new THREE.MeshBasicMaterial({ color: r.color, map: soft, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
      m.userData.noShadow = true;
      m.visible = false;
      r.p.tag.style.setProperty('--team', r.css);
      this.den.add(m);
      return m;
    });

    // the camera begins close, at the counter
    this.setHome(V(0.6, 4.4, 15.5), V(0, 4.1, 0), 38);
  }

  /** What it has in its break, and what it sees when it's been hit on the head. */
  private props(): void {
    this.mug = mug(T.mug);
    this.biscuit = biscuit(T.biscuit);
    const gold = new THREE.MeshStandardMaterial({ color: '#ffcf2e', emissive: '#ff9d00', emissiveIntensity: 0.55, roughness: 0.4 });
    gold.onBeforeCompile = (s) => {
      s.fragmentShader = s.fragmentShader.replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a = ${VIVID}.0; // (stars keep their colours)`);
    };
    const shape = plate((s) => star(s, 1.75, 0.5), 0.5, 0.14).center();
    for (let i = 0; i < 6; i++) this.stars.add(new THREE.Mesh(shape, gold));
    this.den.add(this.mug, this.biscuit, this.stars);
    this.putAway();
  }
  private putAway(): void {
    this.mug.visible = this.biscuit.visible = this.stars.visible = false;
    this.kede.face.slide = null;
  }

  /** Snow flies up. */
  private puff(at: THREE.Vector3, count: number, spread: number, size: number): void {
    this.smoke.emit(v.set(at.x, at.y + 0.3, at.z), { count, jitter: spread * 0.25, spread, colors: ['#ffffff', '#e4eaf6', '#cfd8ea'], size: [size * 0.6, size * 1.4], life: [0.5, 1.2], gravity: 2, drag: 2.4, grow: 1.6 });
  }

  // ═════════════════════════════ the script's clock ═════════════════════════════

  /** Wait in the fight's own time. */
  private pause(sec: number, done?: () => boolean): Promise<void> {
    if (this.phase !== 'play') return Promise.reject(STOP);
    if (this.skipping) return Promise.reject(SKIP);
    return new Promise((ok, no) => this.waits.push({ t: sec, done, ok, no }));
  }
  private runClock(dt: number): void {
    const due = this.waits.filter((w) => (w.t -= dt) <= 0 || w.done?.());
    if (!due.length) return;
    this.waits = this.waits.filter((w) => !due.includes(w));
    for (const w of due) w.ok();
  }
  private breakOff(why: symbol): void {
    const all = this.waits;
    this.waits = [];
    for (const w of all) w.no(why);
  }
  /** Something that happens beside the script. */
  private aside(fn: () => Promise<void>): Promise<void> {
    return fn().catch((e) => {
      if (e !== STOP && e !== SKIP) throw e;
    });
  }
  /** One part of the fight. The host can jump to the next. */
  private async part(fn: () => Promise<void>): Promise<void> {
    this.skipping = false;
    this.partT = 0;
    try {
      await fn();
    } catch (e) {
      if (e !== SKIP) throw e;
    }
    this.skipping = false;
    this.breakOff(SKIP);
    this.glides = [];
    this.film(false);
    this.layer.classList.remove('low');
    this.calm();
  }
  /** Like at the cinema: black bars, no numbers and no names. */
  private film(on: boolean): void {
    const was = this.filming;
    this.filming = on;
    this.layer.classList.toggle('film', on);
    if (on !== was) this.show.stage.bars(on ? 1 : 0, on ? '#000' : '', 0.6);
  }
  private filming = false;
  /** Something that takes a while, in the fight's own time (`fn` gets 0 → 1). */
  private glide(secs: number, fn: (k: number) => void, how: (k: number) => number = ease.inOutSine): Promise<void> {
    this.glides.push({ t: 0, secs, fn, how });
    return this.pause(secs);
  }
  private runGlides(dt: number): void {
    for (const g of this.glides) {
      g.t = Math.min(g.secs, g.t + dt);
      g.fn(g.how(g.t / g.secs));
    }
    this.glides = this.glides.filter((g) => g.t < g.secs);
  }
  /** Put all the attacks away. */
  private calm(): void {
    for (const a of this.attacks) a.clear();
    this.buckets.clear();
    this.board.clearSlide();
    this.tagPie();
  }

  // ═════════════════════════════ words ═════════════════════════════

  /** The monster says something, slowly. */
  private mutter(line: string, secs = 4): void {
    this.board.mumble(line, secs);
    void this.show.kurt.say(line, { bubble: false, guest: 0.72 });
  }
  /** … in the opening, where everybody waits for it. */
  private async drone(line: string): Promise<void> {
    this.board.mumble(line, 60);
    await this.say(line, { bubble: false, guest: 0.72 });
    this.board.hush();
  }
  /** (Only one of them talks at a time.) */
  comment(line: string | readonly string[], force = false): void {
    if (force) this.board?.hush();
    super.comment(line, force);
  }
  /** Kurt says something in the fight, and everything waits for it. */
  private async tell(line: string, after = 0.2): Promise<void> {
    this.comment(line, true);
    await this.pause(0.5);
    await this.pause(10, () => !this.show.kurt.speaking);
    await this.pause(after);
  }
  /** Kurt explains something, the first time only. */
  private once(key: string, line: string): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.comment(line, true);
  }

  // ═════════════════════════════ it looks like the shop … ═════════════════════════════

  protected async opening(): Promise<void> {
    const a = this.show.audio;
    const k = this.show.kurt3d;
    const pipe = this.view.pipe;
    this.den.visible = false;
    a.setMusic('lounge');
    a.setIntensity(0.5, 0);
    const shop = new FakeShop(this.root, this.show);
    a.play('bell', { vol: 0.5, pitch: 2.2 });
    void this.fly([{ pos: V(-3.4, 7.5, 23), look: V(0, 4.2, 0), fov: 40 }, { pos: V(-1.5, 5, 18), look: V(0, 4.2, 0), fov: 38 }, { pos: V(0, 4.3, 15), look: V(0, 4.15, 0), fov: 38 }], 3.4, ease.outCubic);
    await this.wait(1.4);
    k.wave(2);
    await this.say(KEDE.shop);
    shop.dialog();
    k.setMood('wow', 2);
    await this.wait(1.1);
    await this.say(KEDE.trash1);
    k.setMood('sad');
    await this.say(KEDE.trash2);
    await shop.answer((s) => this.wait(s));
    this.shake(0.7);

    // the colours leave the world
    shop.grey();
    this.show.stage.hudLayer.classList.add('drained');
    this.stall.bore();
    const d = pipe.drain;
    d.at.set(0, 3, 0);
    a.play('swoosh-up', { pitch: 0.4, vol: 0.9 });
    a.play('glitch');
    void this.tl.tween(3.8, (x) => {
      d.radius = 2.5 * Math.pow(2800, x);
      d.width = 1.6 + d.radius * 0.09;
    }, ease.linear);
    a.setAge(0.6, 2.6);
    void this.tl.tween(2.8, (x) => a.setTempo(92 - 58 * x), ease.inQuad);
    for (const p of this.players) this.show.input.rumble(p.team, 0.5, 0.2, 900, p.slot);
    await this.wait(2.4);
    a.setMusic(null, 0.9);
    // (he's still complaining when the wind comes)
    const grey = this.say(KEDE.grey).catch(() => {});
    await this.wait(2.6);
    a.setAge(0);

    // … and a whirlwind of paper takes the shop
    this.den.visible = true;
    this.risen = true;
    this.world.shadow.setRange(48);
    this.world.shadow.focus(V(0, 0, -12));
    this.stall.blow(V(0, 26, DEN), 2.4);
    shop.fly();
    a.play('wave', { pitch: 0.5, vol: 1.1 });
    k.setMood('wow');
    void this.tl.tween(1.2, (x) => (k.root.rotation.y = Math.PI * 0.86 * x), ease.inOutSine);
    void this.fly([{ pos: V(0, 4.3, 15), look: V(0, 4.15, 0), fov: 38 }, { pos: V(5, 5, 24), look: V(0, 10, -14), fov: 48 }, { pos: V(2, 5.5, 36), look: V(0, 20, DEN), fov: 58 }], 4.6);
    void this.tl.tween(5.8, (x) => (this.kede.gather = x), ease.inOutSine);
    for (let i = 0; i < 18; i++) {
      a.play(i % 3 ? 'paper' : 'svup', { pitch: 0.6 + i * 0.03, vol: 0.35 + i * 0.012 });
      if (i % 4 === 0) this.shake(0.18 + i * 0.012);
      if (i % 5 === 0) for (const p of this.players) this.show.input.rumble(p.team, 0.1 + i * 0.02, 0.2, 260, p.slot);
      await this.wait(0.32);
    }
    await grey;
    this.show.kurt.hide();
    this.kede.gather = 1;
    this.kede.bare = false;
    this.shake(0.8);
    a.play('thud', { pitch: 0.5, vol: 1.4 });
    this.puff(V(0, 0, DEN + 6), 60, 12, 5);
    await this.wait(1.1);
    // the head is late
    const h = this.kede.head;
    const y = h.position.y;
    h.visible = true;
    a.play('whistle', { pitch: 0.7, vol: 0.4 });
    await this.tl.tween(0.75, (x) => (h.position.y = y + 60 * (1 - x)), ease.inQuad);
    h.position.y = y;
    this.kede.shove(1);
    this.shake(1.2);
    a.play('clack', { pitch: 0.5, vol: 1.4 });
    a.play('thud', { pitch: 0.7, vol: 1.4 });
    a.play('gong', { pitch: 0.6, vol: 0.5 });
    for (const p of this.players) this.show.input.rumble(p.team, 1, 0.6, 400, p.slot);
    await this.wait(0.9);
    a.play('boot', { vol: 0.9 });
    this.kede.face.set('bored');
    a.setMusic('boss', 0.4);
    a.setIntensity(0.1, 0);
    await this.wait(0.8);

    // it introduces itself
    void this.fly([{ pos: V(2, 5.5, 36), look: V(0, 20, DEN), fov: 58 }, { pos: V(8, 17, 16), look: V(1, 33, DEN), fov: 46 }], 2.6);
    await this.wait(1.6);
    const card = this.html('kb-card', `<div class="t">${esc(T.cardName)}</div><ul>${T.cardFacts.map((x) => `<li>${esc(x)}</li>`).join('')}</ul><div class="n">1</div>`);
    void this.aside(async () => {
      for (const [i, li] of [...card.querySelectorAll('li')].entries()) {
        await this.wait(i ? 1.1 : 1.8);
        li.classList.add('on');
        a.play('click', { vol: 0.9 });
      }
    });
    await this.drone(KEDE.m_hello);
    await this.wait(0.5);
    await this.drone(KEDE.m_name);
    card.classList.add('out');
    a.play('whoosh', { vol: 0.5, pitch: 0.6 });

    // the last ones with colours
    void this.fly([{ pos: V(8, 17, 16), look: V(1, 33, DEN), fov: 46 }, { pos: V(9, 8, 26), look: V(-1, 6, 0), fov: 44 }, { pos: V(0, 5.2, 34), look: V(0, 5.5, 6), fov: 46 }], 2.8);
    void this.tl.tween(1.4, (x) => {
      k.root.rotation.y = lerp(Math.PI * 0.86, 0.25, x);
      k.root.position.set(lerp(0, -2.4, x), 0.6, lerp(-1.7, 3, x));
    }, ease.inOutSine);
    k.setMood('wow');
    await this.say(KEDE.never);
    this.show.kurt.hide();
    for (const r of this.crew.list) {
      r.pos.set(r.p.team === 'kids' ? -25 - r.p.slot * 3 : 25 + r.p.slot * 3, 0, 15 + r.p.slot * 2);
      r.p.fig.root.visible = true;
      r.p.fig.root.position.copy(r.pos);
      r.p.fig.root.rotation.y = r.p.team === 'kids' ? Math.PI / 2 : -Math.PI / 2;
    }
    // (and those whose turn it is later)
    this.family.gather([[-9.4, 9], [-13.4, 7.4]], [[9.4, 9], [13.4, 7.4]]);
    this.family.enter(27);
    this.onStage = true;
    this.isleOn = true;
    a.play('sparkle', { vol: 0.8 });
    a.play('join', { vol: 0.7 });
    void this.tl.tween(1.8, () => {}, ease.linear);
    this.runIn = true;
    k.setMood('happy');
    await this.say(KEDE.only);
    this.show.kurt.hide();
    this.kede.face.set('huh');
    this.kede.gaze = V(0, 2, 12);
    await this.wait(0.7);
    this.runIn = false;
    this.family.aside();
    shop.remove();
    // Kurt finds himself a place at the side
    void this.tl.tween(1.6, (x) => {
      k.root.position.set(lerp(-2.4, 23.5, x), 0.4, lerp(3, 5, x));
      k.root.rotation.y = lerp(0.25, -1.6, x);
    }, ease.inOutSine);
    this.setHome(V(0, 11, 50), V(0, 20.4, DEN), 57);
  }
  private runIn = false;

  protected async arrive(): Promise<void> {
    this.kede.face.set('bored');
    this.kede.gaze = null;
    this.look(V(-7, 7, -2), V(0, 34, DEN), 62, 0);
    this.release(1.5);
    await this.wait(1.3);
  }

  // ═════════════════════════════ the fight ═════════════════════════════

  protected begin(): void {
    void this.run(async () => {
      try {
        await this.part(() => this.paintPart());
        await this.change(1);
        await this.part(() => this.flatPart());
        await this.change(2);
        await this.part(() => this.giantPart());
      } catch (e) {
        if (e !== STOP) throw e;
        return;
      }
      this.phase = 'won';
      await this.ending();
    });
  }

  private target(goal: number, secs: number): void {
    this.from = this.count;
    this.goal = goal;
    this.partSecs = secs;
    this.partT = 0;
    this.owed = 0;
  }

  /** Part 1: paint it! */
  private async paintPart(): Promise<void> {
    const a = this.show.audio;
    this.now = 'paint';
    this.target(1350, 50);
    a.setIntensity(0.5, 0.5);
    this.kede.gaze = V(0, 2, 10);
    await this.pause(4.5);
    this.once('first', KEDE.first);
    this.kede.face.set('huh');
    await this.pause(1.5);
    await this.doStomp(2, 2);
    await this.doBullets([3, 3, 4]);
    await this.doLetters(4, 4.2);
    a.setIntensity(0.7, 1);
    await this.doPie();
    await this.shakeOff();
    a.setIntensity(0.85, 1);
    await this.doBars(2);
    await this.doBeam(6.5);
    // everything at once, until it's had enough
    for (let i = 0; i < 4 && this.count > this.goal; i++) {
      if (i % 2 === 0) {
        this.letters.rain(4, 2.6);
        await this.doBullets([2, 3]);
      } else await this.doStomp(3, 1.5);
    }
    await this.pause(20, () => this.count <= this.goal);
  }

  // ═════════════════════════════ somebody else's turn ═════════════════════════════

  /** Between two parts: those who have waited get the controllers. */
  private async change(n: 1 | 2): Promise<void> {
    const turns = nextTurns(this.show.state, this.players);
    this.clearUp();
    this.changing = true;
    if (n === 2) {
      // (somebody may have jumped out of the slide show with its muffled music still on)
      this.show.audio.setAge(0);
      this.show.audio.setMusic('boss', 0.3);
    }
    try {
      await this.part(async () => {
        if (n === 2) await this.cameOut();
        // (in a very small family it's always the same ones)
        if (turns.every((t) => t.stays)) return;
        await (n === 1 ? this.coffee() : this.dazed());
        await this.swap(turns, n === 1 ? KEDE.change1 : KEDE.change2, n === 1 ? 10 : 8);
        if (n === 1) await this.breakOver();
      });
    } finally {
      this.changing = false;
    }
    // (whatever happened on the way there: from now on it's like this)
    for (const t of turns) this.take(t.p, t.to);
    this.putAway();
    if (n === 1) this.show.audio.setMusic('boss', 0.3);
    this.show.state.flush();
  }

  /** Whatever the last part left behind: everybody's on their feet in the snow, wide awake. */
  private clearUp(): void {
    const k = this.kede;
    this.fliers = [];
    this.wind = this.family.wind = 0;
    this.crew.peace = true;
    this.crew.wakeAll();
    this.buckets.clear();
    for (const r of this.crew.list) {
      const f = r.p.fig.root;
      r.vel.set(0, 0, 0);
      r.pos.set(r.pos.x, 0, clamp(r.pos.z, 8, 19));
      r.down = r.spin = 0;
      f.visible = true;
      f.rotation.set(0, Math.PI, 0);
      f.scale.setScalar(BIG);
    }
    Object.assign(k.to, { lean: 0, side: 0, twist: 0, crouch: 0, jaw: 0, nod: 0, turn: 0, tilt: 0, flutter: 0, charge: 0 });
    k.speed = 3.5;
    k.gaze = null;
    k.face.wipe();
  }

  private async cameOut(): Promise<void> {
    this.kede.face.set('hurt');
    this.release(1.4);
    // (they can run about while he's pleased with them)
    this.now = 'paint';
    this.show.kurt3d.setMood('happy', 5);
    await this.tell(KEDE.out);
  }

  /** The best part of a boring meeting. */
  private async coffee(): Promise<void> {
    const k = this.kede;
    const a = this.show.audio;
    this.now = 'paint';
    a.setMusic('lounge', 0.5);
    a.setIntensity(0.35, 0);
    this.sound('bell', { vol: 0.7 });
    k.face.set('bored');
    k.face.slide = [T.break[0], T.break[1]];
    this.mug.visible = this.biscuit.visible = true;
    k.hands[0].set(-8.5, 34, 10);
    k.hands[1].set(8.5, 34, 10);
    this.look(V(9, 31, 16), V(0, 42.5, DEN + 6), 46, 0);
    this.look(V(5, 32, 11), V(0, 42.5, DEN + 6), 45, 0.35);
    this.mutter(KEDE.m_pause, 6);
    await this.pause(2.1);
    // a sip …
    k.hands[1].set(3.4, 38.5, 13);
    k.to.nod = -0.22;
    k.to.jaw = 0.45;
    await this.pause(0.55);
    this.sound('svup', { vol: 0.8, pitch: 0.45 });
    await this.pause(0.75);
    k.hands[1].set(8.5, 34, 10);
    k.to.nod = k.to.jaw = 0;
    // … and a bite
    await this.pause(0.35);
    k.hands[0].set(-3.4, 38.5, 13);
    k.to.jaw = 0.5;
    await this.pause(0.5);
    this.sound('crunch', { vol: 1.1, pitch: 0.7 });
    this.crumbs();
    k.to.jaw = 0;
    await this.pause(0.35);
    k.hands[0].set(-8.5, 34, 10);
    await this.pause(4, () => !this.show.kurt.speaking);
    await this.pause(0.3);
  }
  private crumbs(): void {
    this.biscuit.getWorldPosition(v);
    this.bits.emit(v.clone(), { count: 34, jitter: 0.8, spread: 6, vel: V(0, 4, 3), colors: ['#c9a06a', '#a87c45', '#e3c797'], size: [0.25, 0.6], life: [0.8, 1.6], gravity: 22, drag: 0.6 });
  }

  /** It's been hit on the head from inside. */
  private async dazed(): Promise<void> {
    const k = this.kede;
    k.face.set('beaten');
    this.stars.visible = true;
    this.sound('sparkle', { vol: 0.6, pitch: 0.8 });
    this.sound('gong', { vol: 0.35, pitch: 1.3 });
    this.look(V(-7, 30, 16), V(0, 43, DEN + 6), 48, 0);
    this.look(V(-3, 31, 12), V(0, 43, DEN + 6), 47, 0.35);
    await this.pause(1.9);
  }

  /** Out with the ones, in with the others. */
  private async swap(turns: Turn[], line: string, secs: number): Promise<void> {
    const { crew, family, layer } = this;
    this.now = 'none';
    // from above: there's no room for more than the field over the cards
    this.look(V(-1.8, 13, 41), V(0, -3.5, 13), 50, 0);
    this.look(V(1.8, 13, 41), V(0, -3.5, 13), 50, 0.12);
    layer.classList.add('pit');
    const cards = (this.handover = new Handover(this.show, this.root, turns, { press: T.check, stick: T.checkStick }, (m, face) => cardPhoto(this.show, m, face)));
    this.sound('swoosh-up');
    this.comment(line, true);
    try {
      for (const t of turns) {
        if (t.stays) continue;
        this.passing.push({ r: crew.of(t.p), m: family.of(t.p.member) });
        this.take(t.p, t.to);
      }
      this.places = MARKS;
      for (const r of crew.list) if (r.p.bot) void this.aside(async () => {
        await this.pause(1.9 + Math.random() * 1.8);
        crew.press(r, 'B');
        this.found(r);
      });
      await this.pause(1.7);
      this.places = null;
      crew.list.forEach((r, i) => (r.goal = MARKS[i]));
      this.now = 'paint';
      // everybody shows that they've got the right half of the right controller
      await this.pause(secs, () => cards.allFound);
      await this.pause(3, () => !this.show.kurt.speaking);
      await this.pause(0.5);
    } finally {
      cards.close();
      this.handover = null;
      this.passing = [];
      this.places = null;
      for (const r of crew.list) r.goal = null;
      layer.classList.remove('pit');
    }
  }
  /** Somebody else gets this place: from now on it's their figure, their name and their face. */
  private take(p: Player, to: Member): void {
    if (p.member.index === to.index) return;
    const r = this.crew.of(p);
    const [out, next] = [this.family.of(p.member), this.family.of(to)];
    this.family.swap(out, next, r.pos);
    p.member = next.member;
    p.name = next.member.name;
    p.fig = next.fig;
    p.tag.textContent = p.name;
    this.crew.seat(r, next.pos);
    this.board.seat(r);
    this.rings.seat(r);
  }
  /** "It's me!" */
  private found(r: Runner): void {
    if (!this.handover?.found(r.p)) return;
    this.sound('correct', { vol: 0.4, pitch: 0.9 + r.p.index * 0.08 });
    this.show.input.rumble(r.p.team, 0.5, 0.7, 160, r.p.slot);
    r.p.fig.mood('star', 1.2);
    this.glow.emit(v.copy(r.pos).setY(r.pos.y + 3), { count: 26, jitter: 0.8, spread: 9, colors: [r.css, '#ffffff'], size: [0.4, 0.9], life: [0.3, 0.7], gravity: 8, drag: 2 });
  }

  /** One gulp, and over the shoulder with the rest. */
  private async breakOver(): Promise<void> {
    const k = this.kede;
    k.face.slide = [T.breakOver[0], T.breakOver[1]];
    this.look(V(4, 32, 12), V(0, 42.5, DEN + 6), 46, 0);
    this.look(V(1, 32, 11), V(0, 42.5, DEN + 6), 45, 0.3);
    this.mutter(KEDE.m_over, 3);
    await this.pause(0.5);
    const things = [[this.mug, 1], [this.biscuit, -1]] as const;
    const from = things.map(([o]) => o.position.clone());
    k.hands[0].set(-9, 41, 1);
    k.hands[1].set(9, 41, 1);
    this.tossed = true;
    this.sound('whoosh', { vol: 0.6, pitch: 0.8 });
    try {
      await this.glide(0.85, (x) => {
        things.forEach(([o, s], i) => {
          o.position.set(from[i].x + s * x * 13, from[i].y + Math.sin(x * 2.4) * 17 - x * x * 12, from[i].z - x * 32);
          o.rotation.set(-x * 9, x * 3 * s, x * 4 * s);
        });
      }, ease.linear);
    } finally {
      this.tossed = false;
      this.mug.visible = this.biscuit.visible = false;
    }
    this.sound('shatter', { vol: 0.7, delay: 0.35 });
    this.sound('meow', { vol: 0.35, delay: 0.75 });
    k.hands[0].set(-8, 22, 9);
    k.hands[1].set(8, 22, 9);
    await this.pause(1.35);
    this.release(1.2);
  }
  /** The mug and the biscuit are flying by themselves. */
  private tossed = false;

  /** What it holds follows its hands; what it sees goes round its head. */
  private carry(): void {
    const k = this.kede;
    if (this.mug.visible && !this.tossed) {
      const sip = clamp((k.handPos(1, v).y - 33.5) / 3, 0, 1);
      this.mug.position.set(v.x - 0.6, v.y - 0.6, v.z + 2.6);
      this.mug.rotation.set(-0.95 * sip, -0.12, 0);
      if (Math.random() < 0.3) this.smoke.emit(this.mug.position.clone().setY(this.mug.position.y + 5.2), { count: 1, jitter: 1.2, spread: 0.6, vel: V(0, 3, 0), colors: ['#ffffff', '#e8edf7'], size: [0.8, 1.7], life: [0.9, 1.7], gravity: -1.5, drag: 0.6, grow: 1.5 });
      k.handPos(0, v);
      this.biscuit.position.set(v.x + 0.5, v.y + 3, v.z + 3.2);
      this.biscuit.rotation.set(0.05, 0.2, 0.2);
    }
    if (this.stars.visible) {
      k.eye(v);
      this.stars.children.forEach((s, i) => {
        const a = this.time * 2.6 + (i / this.stars.children.length) * TAU;
        s.position.set(v.x + Math.cos(a) * 10.5, v.y + 7.6 + Math.sin(a * 2) * 0.7, v.z - 7 + Math.sin(a) * 9);
        s.rotation.set(0.15, this.time * 3 + i, 0);
      });
    }
  }

  // ═════════════════════════════ part 2: inside the slide show ═════════════════════════════

  private async flatPart(): Promise<void> {
    this.target(700, 48);
    try {
      await this.suckIn();
      await this.insideOut();
    } finally {
      this.closeFlat();
      this.count = this.goal;
    }
    await this.spitOut();
  }

  /** It yawns – and there's nothing to hold on to. */
  private async suckIn(): Promise<void> {
    const k = this.kede;
    const a = this.show.audio;
    this.calm();
    this.crew.peace = true;
    this.crew.wakeAll();
    this.now = 'paint';
    k.gaze = null;
    a.setIntensity(0.1, 0.6);
    k.face.wipe();
    k.face.set('tired');
    k.to.lean = -0.1;
    this.mutter(KEDE.m_yawn, 3);
    await this.pause(2.3);
    k.face.set('yawn');
    k.speed = 2.2;
    k.to.jaw = 1;
    k.to.lean = -0.22;
    k.to.nod = -0.25;
    k.hands[0].set(-15, 34, 5);
    k.hands[1].set(15, 34, 5);
    this.sound('wave', { pitch: 0.45, vol: 1.2 });
    this.sound('growl', { pitch: 0.4, vol: 0.7 });
    await this.pause(0.9);
    this.comment(KEDE.suck, true);
    k.to.lean = 0.24;
    k.to.nod = 0.15;
    this.look(V(0, 13, 44), V(0, 16.5, DEN), 56, 1.4);
    for (const m of this.family.waiting) m.fig.mood('scream', 7);
    for (let i = 0; i < 26; i++) {
      this.wind = i * 0.75;
      this.family.wind = this.wind;
      this.shake(0.1 + i * 0.012);
      if (i % 6 === 0) {
        this.sound('svup', { pitch: 0.5 + i * 0.02, vol: 0.6 });
        this.rumbleAll(0.1 + i * 0.02, 420);
      }
      await this.pause(0.11);
    }
    // off they go
    const at = k.eye(V(0, 0, 0));
    this.fliers = this.crew.list.map((r, i) => ({ r, from: r.pos.clone(), to: at, t: -i * 0.22, secs: 1.35, out: false }));
    for (const r of this.crew.list) r.p.fig.mood('scream', 5);
    this.now = 'none';
    this.wind = 0;
    void this.fly([{ pos: V(0, 13, 44), look: V(0, 16.5, DEN), fov: 56 }, { pos: V(3, at.y - 5, 12), look: at, fov: 46 }, { pos: V(0, at.y, at.z + 5), look: at, fov: 30 }], 2.3, ease.inCubic);
    for (let i = 0; i < 4; i++) {
      this.sound('swoosh-up', { pitch: 0.9 + i * 0.18, vol: 0.6 });
      await this.pause(0.3);
    }
    await this.pause(1.05);
    this.sound('zap', { vol: 0.8, pitch: 0.7 });
    this.sound('glitch', { vol: 0.8 });
    this.view.own[0].flash = 1;
    await this.pause(0.12);
  }

  private async insideOut(): Promise<void> {
    const a = this.show.audio;
    const state = this.show.state;
    this.family.wind = 0;
    const f = new FlatShow(this.root, this.crew.list, this.crew.list.map((r) => this.films.get(memberKey(r.p.team, r.p.member.index))!), {
      onFree: (r) => {
        if (r) state.count(r.p.member, 'boss');
        this.count = Math.max(this.goal, this.count - 5);
        a.setAge(0.72 * (1 - f.colour), 0.3);
        a.setIntensity(0.35 + 0.6 * f.colour, 0.3);
      },
      onClear: () => {},
      onStun: (r) => {
        this.show.input.rumble(r.p.team, 0.4, 0.9, 200, r.p.slot);
        this.sound('perfect', { vol: 0.8 });
      },
      onCopy: () => this.once('copy', KEDE.copy),
      onGrab: () => this.once('grab', KEDE.grab),
      onLand: (r, hard) => {
        if (hard > 1000) this.show.input.rumble(r.p.team, 0.25, 0.1, 90, r.p.slot);
      },
      onCaught: (r) => {
        state.count(r.p.member, 'boss', 10);
        this.rumbleAll(0.8, 300);
      },
      sound: (n, o) => this.sound(n, o),
    });
    this.flat = f;
    this.view.off = true;
    this.view.after = () => f.draw();
    this.show.stage.bars(1);
    this.layer.classList.add('flat');
    this.fliers = [];
    this.now = 'flat';
    a.setMusic('lounge', 0.2);
    a.setAge(0.72, 0.05);
    // (once the new music is on)
    void this.tl.wait(0.3).then(() => {
      if (this.flat === f && f.colour < 0.5) a.setTempo(112);
    });
    // ── HEJ OG VELKOMMEN ──
    f.show(FLAT[0], 'zoom');
    await this.pause(1.6);
    this.comment(KEDE.inside1, true);
    await this.pause(4, () => f.colour > 0.35);
    f.goal = T.goal;
    this.comment(KEDE.inside2, true);
    await this.solve(11);
    // ── TIL DEN STORE NYTÅRS QUIZ 2023! ──
    this.mutter(KEDE.m_next, 2);
    f.show(FLAT[1], 'spin');
    a.setTempo(124);
    await this.pause(4);
    this.once('mouse', KEDE.mouse);
    await this.solve(14, () => f.rewrite(2, `${CONFIG.year}!`));
    // ── (Disclaimer) ──
    this.mutter(KEDE.m_next, 2);
    f.show(FLAT[2], 'cube');
    a.setTempo(134);
    await this.solve(16);
    // ── the way out ──
    f.goal = T.goalYes;
    f.question();
    await this.pause(0.7);
    this.comment(KEDE.close, true);
    await this.pause(6, () => f.knap.loose);
    await this.pause(0.9);
    this.comment(KEDE.runaway, true);
    await this.pause(13, () => f.knap.caught);
    f.giveUp();
    await this.pause(6, () => f.knap.caught);
    await this.pause(0.75);
    a.setMusic(null, 0.05);
    this.sound('click', { vol: 1.2 });
    f.goal = '';
    f.finish();
    await this.pause(1.9);
    f.goal = T.goalSmash;
    this.comment(KEDE.smash, true);
    await this.pause(7, () => f.cracked >= 1);
    while (f.cracked < 1) {
      f.crackMore(0.12);
      this.sound('crackle', { vol: 0.8 });
      await this.pause(0.16);
    }
  }
  /** Until every letter is alive. After a while Kurt helps. */
  private async solve(secs: number, then?: () => void): Promise<void> {
    const f = this.flat!;
    await this.pause(secs, () => !f.left);
    while (f.left) {
      f.help();
      await this.pause(0.4, () => !f.left);
    }
    f.party(1.5);
    this.sound('tada', { vol: 0.9 });
    this.rumbleAll(0.5, 260);
    if (then) await this.pause(0.6).then(then);
    await this.pause(1.75);
  }

  /** Crash! Back in the snow. */
  private async spitOut(): Promise<void> {
    const k = this.kede;
    const a = this.show.audio;
    const at = k.eye(V(0, 0, 0));
    this.view.own[0].flash = 0.7;
    this.shake(1.3);
    this.rumbleAll(1, 420);
    this.sound('shatter', { vol: 1.3 });
    this.sound('boom', { vol: 1.1 });
    k.face.set('hurt');
    k.shove(1);
    k.speed = 6;
    k.to.jaw = 0.6;
    k.to.lean = -0.3;
    k.to.nod = -0.4;
    k.hands[0].set(-11, 27, 8);
    k.hands[1].set(11, 27, 8);
    this.fliers = this.crew.list.map((r, i) => ({ r, from: at, to: V([-10, 10, -3.6, 3.6][i], 0, 13 + (i > 1 ? 4 : 0)), t: -i * 0.09, secs: 1.5 + i * 0.06, out: true }));
    this.look(V(0, at.y + 1, at.z + 17), at, 46, 0);
    this.release(1.1);
    this.bits.emit(at, { count: 160, jitter: 2, spread: 24, vel: V(0, 6, 22), colors: this.crew.list.map((r) => r.css), size: [0.3, 0.8], life: [1, 2.4], gravity: 16, drag: 0.6 });
    a.setAge(0);
    a.setMusic('boss', 0.3);
    a.setIntensity(0.3, 0);
    for (let i = 0; i < 4; i++) this.sound('whoosh', { delay: i * 0.09, pitch: 1 + i * 0.1, vol: 0.5 });
    await this.pause(1.9);
    this.fliers = [];
    k.to.jaw = k.to.lean = k.to.nod = 0;
    k.speed = 3.5;
    this.now = 'paint';
    this.crew.peace = true;
  }

  /** The 3D picture is back. */
  private closeFlat(): void {
    const f = this.flat;
    if (!f) return;
    this.view.off = false;
    this.show.stage.bars(0, '', 0.25);
    this.layer.classList.remove('flat');
    f.goal = '';
    f.burst();
    this.flat = null;
    this.now = 'none';
    this.view.after = () => {
      if (f.gone) {
        this.view.after = null;
        f.dispose();
      } else f.draw();
    };
    this.falling = f;
  }
  /** The pieces of the slide are still falling. */
  private falling: FlatShow | null = null;

  /** Through the air. */
  private airborne(dt: number): void {
    for (const f of this.fliers) {
      f.t += dt;
      const k = clamp(f.t / f.secs, 0, 1);
      const fig = f.r.p.fig;
      const pos = f.r.pos;
      fig.root.visible = f.out ? k > 0 : k < 1;
      if (f.t <= 0 && !f.out) continue;
      if (f.out) {
        pos.lerpVectors(f.from, f.to, ease.outQuad(k));
        pos.y = lerp(f.from.y, 0, k * k) + Math.sin(k * Math.PI) * 5;
        fig.root.rotation.set(-k * TAU * 2, Math.PI, 0);
        fig.root.scale.setScalar(BIG * lerp(0.3, 1, Math.min(1, k * 2)));
        fig.pose({ a0: [-2.6, 1], a1: [-2.6, 1], l0: [-0.5, 0.4], l1: [0.6, 0.4] }, 0.4);
        if (k >= 1 && f.t - dt < f.secs) {
          f.r.vel.set(0, 0, 0);
          f.r.land = 0.22;
          this.puff(pos, 16, 6, 1.8);
          this.sound('thud', { vol: 0.8, pitch: 1.1 });
        }
      } else {
        // round and round, faster and smaller
        const e = k * k;
        const a = f.r.p.index * 1.6 + e * 13;
        const wide = Math.sin(k * Math.PI) * 7;
        pos.lerpVectors(f.from, f.to, e);
        pos.x += Math.cos(a) * wide;
        pos.y += Math.sin(a) * wide * 0.7 + Math.sin(k * Math.PI) * 5;
        fig.root.rotation.set(a, a * 0.7, 0);
        fig.root.scale.setScalar(BIG * lerp(1, 0.16, e));
        fig.pose({ a0: [-2.9, 0.8], a1: [-2.5, 0.9], l0: [-0.7, 0.4], l1: [0.7, 0.4] }, 0.4);
      }
      fig.root.position.copy(pos);
    }
  }

  // ═════════════════════════════ part 3: Kurt, as tall as a house ═════════════════════════════

  private async giantPart(): Promise<void> {
    const a = this.show.audio;
    this.target(LEFT_OVER, 55);
    try {
      await this.enough();
      await this.climb();
      // ── one at a time: first the shield, so that everybody sees what a ring is ──
      await this.cues([['shield', 0]], 2.5);
      await this.cues([['fist', 0], ['laser', 4], ['rocket', 8]]);
      // ── faster ──
      a.setTempo(108);
      a.setIntensity(0.9, 1);
      await this.cues([['laser', 0], ['shield', 2], ['fist', 4], ['rocket', 6]], 1.9, 'lunge');
      await this.together();
      await this.hangUp();
      // ── everybody somewhere else, and faster ──
      a.setTempo(118);
      a.setIntensity(1, 0.5);
      await this.cues([['fist', 0], ['shield', 2], ['laser', 4], ['shield', 6], ['fist', 8], ['rocket', 10]], 2, 'lunge');
      await this.beams();
    } finally {
      this.rings.clear();
      this.hammer = this.four = null;
      this.places = null;
      this.show.kurt.voice = 1;
    }
  }

  /** One step towards them. The foot on the ground stays where it is. */
  private stride(side: 0 | 1, by: number, secs: number, high: number): Promise<void> {
    const k = this.kede;
    const stand = k.feet[1 - side];
    const [z0, f0] = [k.root.position.z, stand.z];
    void k.step(side, V(side ? 6.4 : -6.4, 0, 1 + by / 2), secs, high);
    return this.glide(secs, (x) => {
      k.root.position.z = z0 + by * x;
      stand.z = f0 - by * x;
    });
  }

  /** It goes too far. */
  private async enough(): Promise<void> {
    const k = this.kede;
    const g = this.giant;
    const a = this.show.audio;
    const k3 = this.show.kurt3d;
    this.clearUp();

    // ── next slide, please ──
    this.now = 'giant';
    this.film(true);
    a.setIntensity(0.12, 0.5);
    k.gaze = V(0, 2, 14);
    k.face.set('angry');
    this.places = [[-4.6, 16.5], [4.6, 16.5], [-1.6, 15], [1.6, 15]];
    // (the others come as well: nobody treads on this family)
    this.family.gather([[-7.8, 18], [-10.8, 18.8]], [[7.8, 18], [10.8, 18.8]]);
    this.look(V(-6, 2.3, 32), V(1, 17, -20), 62, 0);
    this.look(V(-4, 1.9, 30), V(0, 21, -16), 62, 0.4);
    this.mutter(KEDE.m_next, 3.5);
    await this.stride(0, 9, 1, 8);
    await this.stride(1, 9, 1, 8);
    k.face.set('roar');
    k.speed = 2.6;
    k.to.lean = 0.3;
    k.to.jaw = 0.7;
    this.sound('growl', { pitch: 0.45, vol: 1.2 });
    // (it never gets further down than this: somebody is in the way)
    void k.step(0, V(0.8, 7.4, 15.4), 2.4, 13);
    for (const r of this.crew.list) {
      r.p.fig.mood('scream', 14);
      this.show.input.rumble(r.p.team, 0.3, 0.6, 900, r.p.slot);
    }
    await this.pause(1.5);

    // ── that's enough ──
    a.setMusic(null, 0.15);
    this.sound('whip', { vol: 0.8 });
    this.sound('swoosh-up', { vol: 0.8, pitch: 1.2 });
    g.start();
    g.stance = 'brave';
    g.turn = Math.PI;
    const from = V(22, 0.6, 5);
    g.base.copy(from);
    g.snap();
    k3.setMood('brave', 90);
    this.kurtIsle = 2.5;
    // (seen from under the monster: him, the family behind him, and the foot over all of them)
    this.look(V(-6.8, 1.3, -10), V(-0.6, 4.4, 7), 52, 0);
    this.look(V(-5.2, 1.1, -6.6), V(-0.3, 4.1, 7), 48, 0.3);
    void this.aside(() => this.glide(0.5, (x) => g.base.lerpVectors(from, v.set(1.9, 0.5, 4), x), ease.outBack));
    await this.pause(0.85);
    this.sound('thud', { vol: 1.2, pitch: 0.7 });
    this.sound('squeak', { vol: 0.5, pitch: 0.5 });
    this.shake(0.5);
    this.puff(V(0, 0.4, 5), 22, 9, 2.4);
    // it pushes, and gets nowhere
    let push = true;
    void this.aside(async () => {
      while (push) {
        k.feet[0].y = 7.4 + Math.sin(this.partT * 47) * 0.07;
        await this.pause(0);
      }
    });
    await this.tell(KEDE.enough, 0.35);
    push = false;

    // ── and he grows ──
    void k.step(0, V(-6.4, 0, 1), 0.7, 4);
    k.to.lean = k.to.jaw = 0;
    k.speed = 4;
    k.face.set('huh');
    g.stance = 'grow';
    this.look(V(54, 6, -7), V(0, 24, -9), 62, 0);
    this.look(V(50, 4, -5), V(0, 25, -9), 63, 0.25);
    a.setMusic('boss', 0.1);
    a.setIntensity(0.25, 0);
    const jerk = async (line: string, size: number, voice: number, back: number) => {
      const [s0, z0] = [g.size, k.root.position.z];
      this.show.kurt.voice = voice;
      this.comment(line, true);
      this.sound('pump', { vol: 1, pitch: 1.5 - size });
      this.sound('swoosh-up', { vol: 0.9, pitch: 1.3 - size * 0.8 });
      this.sound('install', { vol: 0.5, pitch: 1.2 - size * 0.4 });
      this.shake(0.4 + size * 0.8);
      this.rumbleAll(0.4 + size * 0.5, 420);
      this.puff(g.base, 30 + size * 60, 8 + size * 14, 2 + size * 4);
      this.glow.emit(g.middle(v).clone(), { count: 60, jitter: 1 + size * 6, spread: 8 + size * 26, colors: [...PAINTS, '#ffffff'], size: [0.4, 1 + size * 2], life: [0.4, 0.9], gravity: 0, drag: 2 });
      void this.aside(() => this.glide(0.5, (x) => (g.size = lerp(s0, size, x)), ease.outBack));
      void this.aside(() => this.glide(0.7, (x) => (k.root.position.z = z0 - back * x), ease.outCubic));
      k.shove(0.8);
      await this.pause(0.6);
      await this.pause(3, () => !this.show.kurt.speaking);
      await this.pause(0.22);
    };
    await jerk(KEDE.grow1, 0.12, 0.96, 3);
    k.face.set('look');
    await jerk(KEDE.grow2, 0.4, 0.9, 6);
    k.face.set('scared');
    await jerk(KEDE.grow3, 1, 0.82, 9);
  }

  /** The two of them face to face. */
  private arena(): void {
    const k = this.kede;
    const g = this.giant;
    this.now = 'giant';
    this.film(false);
    this.view.own[0].flash = 1;
    g.start();
    g.size = 1;
    g.stance = 'guard';
    g.base.copy(HOME);
    g.turn = HOME_TURN;
    g.fighting = true;
    g.snap();
    this.show.kurt3d.setMood('brave', 999);
    k.root.position.copy(RING);
    k.root.rotation.y = RING_TURN;
    k.feet[0].set(-6.4, 0, 1);
    k.feet[1].set(6.4, 0, 1);
    k.hands[0].set(-8, 22, 10);
    k.hands[1].set(8, 22, 10);
    k.to.core = 0.7;
    k.settle();
    k.scales.findFront(V(-0.6, 0, 0.8));
    this.world.shadow.setRange(56);
    this.world.shadow.focus(V(0, 0, -10));
    this.setHome(V(0, 12.5, 64), V(0, 26.6, -18), 48);
    const h = this.homeShot;
    this.look(h.pos.clone().add(V(-7, -6, -14)), h.look.clone().add(V(-5, 2, 0)), 50, 0);
    this.release(1.1);
  }
  private steer(parts: Part[], secs: number): void {
    this.crew.list.forEach((r, i) => this.giant.take(parts[i], r, secs));
    this.board.roles(new Map(this.crew.list.map((r, i) => [r, ICONS[parts[i]]])));
  }

  /** Who steers this part. (A small family has to be in two places at once.) */
  private helm(part: Part): Runner {
    return this.giant.crewOf[part] ?? this.crew.list[PARTS.indexOf(part) % this.crew.list.length];
  }

  private async climb(): Promise<void> {
    const a = this.show.audio;
    this.arena();
    this.kede.face.set('scared');
    for (const r of this.crew.list) r.p.fig.mood('star', 4);
    this.places = [[-9, 9], [5, 11], [-4, 12], [1, 13]];
    this.family.gather([[-15.5, 14], [-19.5, 12.5]], [[14.5, 14.5], [18.5, 13]]);
    this.message(T.big, 'good', 2.3);
    this.layer.classList.add('low');
    this.sound('gong', { vol: 1.2, pitch: 0.8 });
    this.sound('tada', { vol: 0.9 });
    this.sound('cheer', { vol: 0.7 });
    this.rumbleAll(1, 500);
    a.setIntensity(0.75, 0.3);
    await this.pause(2.2);
    // ── all aboard ──
    this.layer.classList.remove('low');
    this.comment(KEDE.crew, true);
    await this.pause(0.7);
    const icons = new Map<Runner, string>();
    for (const [i, r] of this.crew.list.entries()) {
      this.giant.take(FIRST[i], r);
      this.sound('boing', { vol: 0.7, pitch: 0.9 + i * 0.12 });
      icons.set(r, ICONS[FIRST[i]]);
      this.board.roles(icons);
      this.board.turn(r);
      await this.pause(0.55);
    }
    this.places = null;
    this.kede.face.set('angry');
    await this.pause(0.8);
    await this.pause(6, () => !this.show.kurt.speaking);
  }

  /** The next beat of the music that's at least so far away (seconds from now). */
  private beatIn(secs: number): number {
    const b = this.show.audio.beats();
    if (b === null) return secs;
    const per = 60 / this.show.audio.tempo;
    return (Math.ceil(b + secs / per) - b) * per;
  }
  /** A row of rings: who, and how many beats after the first. */
  private async cues(list: [part: Part, beat: number][], lead = 1.9, blow: 'cards' | 'lunge' = 'cards'): Promise<void> {
    const per = 60 / this.show.audio.tempo;
    const due = this.time + this.beatIn(lead);
    this.blowKind = blow;
    for (const [part, beat] of list) this.rings.plan(part, this.helm(part), due + beat * per);
    await this.pause(30, () => !this.rings.left);
    await this.pause(4, () => !this.giant.busy);
    await this.pause(0.2);
  }

  private judged(part: Part, r: Runner, quality: number): void {
    this.combo = quality ? this.combo + 1 : 0;
    this.giant.power = Math.min(1, this.combo / 12);
    this.board.combo(this.combo);
    this.show.input.rumble(r.p.team, quality === 3 ? 0.9 : 0.4, 0.5, quality ? 160 : 60, r.p.slot);
    if (quality) {
      this.show.state.count(r.p.member, 'boss', quality * 5);
      this.sound(quality === 3 ? 'perfect' : 'pop', { vol: 0.8, pitch: 1 + Math.min(12, this.combo) * 0.03 });
      r.p.fig.mood(quality === 3 ? 'star' : 'happy', 1);
    } else {
      this.sound('error', { vol: 0.35, pitch: 0.7 });
      r.p.fig.mood('dizzy', 1.2);
    }
    if (this.four) this.four.push(quality);
    else this.giant.go(part, quality);
  }
  /** One of Kurt's blows has landed. */
  private struck(move: Part | 'all', at: THREE.Vector3, quality: number): void {
    const n = move === 'all' ? 34 + quality * 12 : 10 + quality * 7 + Math.min(10, this.combo);
    const took = Math.min(n, this.count - this.goal);
    this.count -= took;
    this.rumbleAll(move === 'all' ? 1 : 0.35, move === 'all' ? 500 : 140);
    this.kede.ink.value = Math.min(1, this.kede.ink.value + n * 0.0016);
    // (not up behind the numbers)
    if (took > 0) this.popAt(v.copy(at).setY(Math.min(at.y, 31)), `−${took}`, '', '#fff');
    if (move === 'fist') this.once('hit1', KEDE.hit1);
    if (move === 'laser') this.once('hit3', KEDE.hit3);
    if (move === 'rocket') this.once('hit2', KEDE.hit2);
  }
  /** The shield came up too late. */
  private kurtHurt(): void {
    this.rumbleAll(0.9, 350);
    this.once('miss1', KEDE.miss1);
    if (this.said.has('miss1b')) this.once('miss2', KEDE.miss2);
    this.said.add('miss1b');
  }

  /** All four of them at the same time. */
  private async together(): Promise<void> {
    this.message(T.everyone, 'good', 1.5);
    this.sound('drumroll', { vol: 0.8 });
    this.four = [];
    const due = this.time + this.beatIn(2.3);
    for (const p of PARTS) this.rings.plan(p, this.helm(p), due);
    await this.pause(12, () => this.four!.length === 4);
    const sum = this.four.reduce((x, y) => x + y, 0);
    this.four = null;
    if (sum) {
      this.slowmo(0.45, 0.55);
      this.giant.go('all', clamp(Math.round(sum / 4), 1, 3));
    }
    await this.pause(5, () => !this.giant.busy);
    await this.pause(0.3);
  }

  /** "Kurt svarer ikke." */
  private async hangUp(): Promise<void> {
    const a = this.show.audio;
    const k3 = this.show.kurt3d;
    const g = this.giant;
    const k = this.kede;
    k3.setMood('happy', 9);
    await this.tell(KEDE.perfect);
    a.setAge(0.75, 0.2);
    a.setIntensity(0.08, 0.2);
    this.sound('glitch', { vol: 1 });
    this.comment(KEDE.hang, true);
    k3.setMood('hang', 999);
    k3.frozen = true;
    k.face.set('huh');
    await this.pause(1.3);
    this.sound('error', { vol: 0.9 });
    const box = el('div', 'kg-hang', `<div class="kd-bar"><span>${esc(T.hangTitle)}</span><em>✕</em></div><div class="in"><i></i><div><b>${esc(T.hangTitle)}</b><p>${esc(this.show.input.words(T.hangText))}</p><div class="pr"><u></u></div></div></div>`);
    this.layer.appendChild(box);
    const fill = box.querySelector<HTMLElement>('.pr u')!;
    const h = (this.hammer = { n: 0, heat: 0 });
    this.rings.mash(true);
    const NEED = 50;
    let got = 0;
    let t = 0;
    let last = this.partT;
    let prods = 0;
    try {
      while (got < NEED) {
        await this.pause(0);
        t += this.partT - last;
        last = this.partT;
        got = h.n + Math.max(0, t - 5) * 14;
        fill.style.width = `${Math.min(100, (got / NEED) * 100)}%`;
        // the monster would like to know if he's broken
        g.nosy = clamp((t - 0.6) / 1.6, 0, 1);
        if (t > 2.4 + prods * 1.9) {
          prods++;
          g.poke();
        }
      }
    } finally {
      this.hammer = null;
      this.rings.mash(false);
      box.classList.add('out');
      window.setTimeout(() => box.remove(), 350);
      k3.frozen = false;
      a.setAge(0, 0.2);
    }
    k3.setMood('brave', 999);
    this.sound('boot', { vol: 1 });
    this.sound('correct', { vol: 0.8 });
    a.setIntensity(0.8, 0.2);
    k.face.set('scared');
    await this.pause(0.25);
    g.go('fist', 3);
    await this.pause(0.4);
    g.nosy = 0;
    await this.tell(KEDE.restart);
    // ── but the wires … ──
    this.message(T.swapped, 'warn', 2.4);
    this.sound('glitch');
    this.sound('swoosh-up', { pitch: 1.1 });
    this.steer(THEN, 1.25);
    for (let i = 0; i < 4; i++) this.sound('boing', { vol: 0.5, pitch: 0.9 + i * 0.15, delay: i * 0.08 });
    await this.tell(KEDE.swap);
    k.face.set('angry');
  }

  /** The last beam: everybody hammers. */
  private async beams(): Promise<void> {
    const a = this.show.audio;
    const k = this.kede;
    const g = this.giant;
    a.setIntensity(0.25, 0.5);
    k.face.set('angry');
    k.speed = 2.4;
    k.to.lean = -0.28;
    k.to.nod = -0.35;
    k.to.charge = 1;
    this.sound('growl', { vol: 1.2, pitch: 0.5 });
    this.sound('swoosh-up', { vol: 0.9, pitch: 0.4 });
    this.comment(KEDE.final, true);
    // (the beams meet up at their heads: those have to be well below the numbers)
    this.look(V(0, 12, 60), V(0, 33.5, -14), 51, 0.7);
    for (let i = 0; i < 20; i++) {
      this.shake(0.05 + i * 0.012);
      await this.pause(0.12);
    }
    k.face.set('beam');
    k.speed = 9;
    k.to.lean = 0.25;
    k.to.nod = 0.1;
    this.view.own[0].flash = 0.8;
    this.sound('zap', { vol: 1.2, pitch: 0.5 });
    this.sound('boom', { vol: 1, pitch: 0.7 });
    a.setIntensity(1, 0.1);
    a.setTempo(126);
    const h = (this.hammer = { n: 0, heat: 0 });
    this.rings.mash(true);
    const meter = el('div', 'kg-shout', `<b>${esc(T.shout)}</b><div>${'<i></i>'.repeat(14)}</div><span>${esc(T.shoutFake)}</span>`);
    this.layer.appendChild(meter);
    const lamps = [...meter.querySelectorAll('i')].reverse();
    const from = this.count;
    let u = 0.5;
    let t = 0;
    let last = this.partT;
    let hummed = 0;
    try {
      while (u < 1) {
        await this.pause(0);
        const dt = this.partT - last;
        last = this.partT;
        t += dt;
        const push = clamp(h.heat / 16, 0, 1.6);
        // first it's the stronger one, whatever they do. Then it's up to them (and it can't go wrong)
        if (t < 2.8) u = damp(u, 0.08 + 0.08 * push, 1.5, dt);
        else u += dt * (0.07 + 0.13 * push + Math.max(0, t - 8) * 0.04);
        g.clash = u + Math.sin(t * 3.4) * 0.018;
        this.count = Math.min(this.count, Math.max(1, Math.round(from * (1 - clamp((u - 0.15) / 0.85, 0, 1)))));
        if (t > 2.6 && !this.said.has('more')) {
          this.once('more', KEDE.more);
          meter.classList.add('on');
        }
        const loud = clamp(0.3 + push * 0.6 + Math.sin(t * 5.1) * 0.07 + Math.sin(t * 8.3) * 0.05, 0, 1) * lamps.length;
        lamps.forEach((l, i) => l.classList.toggle('on', i < loud));
        k.to.flutter = u;
        if (Math.random() < dt * 9 * u) k.scales.tear(k.heart(v).clone(), 40, 20, 0.03);
        this.shake(0.12 + u * 0.32);
        if ((hummed -= dt) <= 0) {
          hummed = 0.24;
          this.sound('hum', { vol: 0.5, pitch: 0.7 + u * 0.9 });
          this.rumbleAll(0.2 + u * 0.6, 200);
        }
      }
    } finally {
      this.hammer = null;
      this.rings.mash(false);
      meter.classList.add('done');
      window.setTimeout(() => meter.remove(), 5200);
    }
    this.count = 0;
  }

  // ═════════════════════════════ its attacks ═════════════════════════════

  private announce(title: string, hint: string, good = false): void {
    this.board.slide(title, hint, good);
    this.sound('click', { vol: 0.8, pitch: 0.8 });
    this.sound('whoosh', { vol: 0.35, pitch: 0.6 });
  }
  private rumbleAll(strong: number, ms: number): void {
    for (const p of this.players) this.show.input.rumble(p.team, strong, strong * 0.7, ms, p.slot);
  }

  private async doStomp(times: number, gap = 2.5): Promise<void> {
    const k = this.kede;
    this.announce(T.stomp, 'HOP!');
    this.mutter(KEDE.m_stomp, 2.5);
    await this.pause(0.5);
    for (let i = 0; i < times; i++) {
      const side = (i % 2) as 0 | 1;
      const x = side ? 6.4 : -6.4;
      k.to.side = side ? -0.12 : 0.12;
      k.to.lean = -0.1;
      k.speed = 5;
      this.sound('swoosh-up', { pitch: 0.45, vol: 0.6 });
      void k.step(side, V(x, 0, 1), 1.1, 11);
      if (i === 0) this.once('jump', KEDE.jump);
      await this.pause(1.1);
      k.to.side = 0;
      k.to.lean = 0.14;
      k.shove(1);
      this.shake(0.95);
      this.rumbleAll(0.8, 260);
      this.sound('boom', { vol: 0.9, pitch: 0.55 });
      this.stomp.start(V(x * 0.5, 0, DEN + 6));
      this.puff(V(x, 0, DEN + 4), 40, 10, 4);
      await this.pause(gap);
    }
    k.to.lean = 0;
    k.speed = 3.5;
    await this.pause(0.8);
  }

  private async doBullets(volleys: number[]): Promise<void> {
    const k = this.kede;
    this.announce(T.bullets, 'LØB VÆK!');
    if (volleys.length > 2) this.mutter(KEDE.m_bullets);
    k.face.set('roar');
    k.to.lean = 0.2;
    for (const n of volleys) {
      k.to.jaw = 1;
      k.to.flutter = 0.35;
      this.bullets.fire(k.mouth(v).clone(), Bullets.lanes(n), 0.95);
      await this.pause(1.1);
      k.to.jaw = 0.25;
      k.to.flutter = 0;
      await this.pause(1);
    }
    k.to.jaw = k.to.lean = 0;
    k.face.set('look');
    await this.pause(1.2);
  }

  private async doLetters(secs: number, rate: number): Promise<void> {
    this.announce(T.letters, 'KIG OP!');
    this.mutter(KEDE.m_letters);
    this.kede.to.nod = -0.5;
    this.letters.rain(secs, rate);
    await this.pause(secs + 1.6);
    this.kede.to.nod = 0;
  }

  private async doBars(rows: number): Promise<void> {
    this.announce(T.bars, 'STÅ MELLEM DE RØDE!');
    this.mutter(KEDE.m_bars);
    const k = this.kede;
    for (let i = 0; i < rows; i++) {
      const gaps = [0, 1, 2, 3, 4, 5, 6, 7].sort(() => Math.random() - 0.5).slice(0, 4 - Math.min(1, i));
      k.hands[0].set(-10, 31, 9);
      k.hands[1].set(10, 31, 9);
      this.bars.row([5, 16, 10.5][i % 3], gaps);
      if (i === rows - 1) this.bars.row([10.5, 5, 16][i % 3], gaps.map((g) => (g + 3) % 8), 0.7);
      await this.pause(1.15);
      this.shake(0.4);
      this.rumbleAll(0.4, 160);
      k.hands[0].set(-8, 18, 10);
      k.hands[1].set(8, 18, 10);
      await this.pause(1.15);
    }
    k.hands[0].set(-8, 22, 9);
    k.hands[1].set(8, 22, 9);
    await this.pause(0.6);
  }

  private async doPie(): Promise<void> {
    const k = this.kede;
    this.announce(T.pie, 'STÅ I DET GRØNNE!', true);
    this.mutter(KEDE.m_pie);
    // from above, so everybody can see the whole cake
    this.look(V(0, 27, 41), V(0, 3.5, 3.5), 50, 2.2);
    await this.pause(1.6);
    for (const [i, [share, secs, words]] of ([[0.3, 3.3, T.pie1], [0.085, 3, T.pie2]] as const).entries()) {
      k.to.charge = 1;
      this.pie.serve(share, secs, [...words]);
      this.tagPie(this.pie.labels);
      if (i === 0) this.once('pie', KEDE.pie);
      if (i === 1) this.comment(KEDE.pie2, true);
      await this.pause(secs);
      k.to.charge = 0;
      this.tagPie();
      this.shake(0.8);
      this.rumbleAll(0.6, 220);
      await this.pause(0.85);
    }
    this.release(2);
    await this.pause(1);
  }
  /** The words on the slices. */
  private tagPie(labels: Pie['labels'] = []): void {
    for (const e of this.pieTags) e.remove();
    this.pieTags = labels.map((l) => {
      const e = el('div', `kb-pie ${l.safe ? 'safe' : ''}`, esc(l.text));
      this.layer.appendChild(e);
      return e;
    });
    this.placePie();
  }
  private placePie(): void {
    this.pie.labels.forEach((l, i) => {
      const e = this.pieTags[i];
      if (!e) return;
      const s = this.view.project(l.at);
      e.style.transform = `translate(${s.x.toFixed(0)}px, ${s.y.toFixed(0)}px)`;
    });
  }

  private async doBeam(secs: number): Promise<void> {
    const k = this.kede;
    this.announce(T.beam, 'KAST PÅ DENS SKÆRM!');
    this.mutter(KEDE.m_beam);
    k.face.set('look');
    k.to.nod = 0.35;
    await this.pause(1.2);
    this.once('light', KEDE.light);
    k.face.set('beam');
    k.face.wipe();
    this.blind = 0;
    this.beam.aim(k.eye(v));
    this.beam.start(secs);
    await this.pause(secs + 0.6, () => this.blind >= 16);
    if (this.blind >= 16) {
      this.beam.stop();
      k.face.set('hurt');
      k.shove(1);
      k.to.twist = 0.5;
      k.to.tilt = 0.4;
      this.sound('growl', { vol: 1, pitch: 0.7 });
      this.sound('perfect');
      this.shake(0.7);
      this.comment(KEDE.blind, true);
      this.hurt(26);
      await this.pause(1.6);
    }
    k.face.set('bored');
    k.to.twist = k.to.tilt = k.to.nod = 0;
    await this.pause(0.8);
  }

  /** It shakes like a wet dog, and new grey slides grow out where the paint was. */
  private async shakeOff(): Promise<void> {
    const k = this.kede;
    k.face.set('angry');
    this.board.clearSlide();
    this.sound('growl', { pitch: 0.55, vol: 1.2 });
    k.speed = 10;
    k.to.flutter = 1;
    for (let i = 0; i < 9; i++) {
      const s = i % 2 ? 1 : -1;
      k.to.twist = 0.5 * s;
      k.to.side = -0.1 * s;
      k.to.turn = 0.35 * s;
      this.sound('paper', { vol: 0.7, pitch: 0.7 + i * 0.04 });
      this.shake(0.3);
      if (i === 3) {
        const n = k.scales.tear(V(0, 20, DEN - 3), 90, 17, 1, true);
        k.face.wipe();
        if (n > 40) this.comment(KEDE.shake, true);
        this.count = Math.max(this.goal, this.count - Math.round(Math.min(60, n * 0.2)));
        this.rumbleAll(0.5, 700);
      }
      await this.pause(0.14);
    }
    k.to.twist = k.to.side = k.to.turn = k.to.flutter = 0;
    void this.tl.tween(1, (x) => (k.ink.value = Math.min(k.ink.value, 1 - x)));
    await this.pause(1.2);
    k.speed = 3.5;
    await this.pause(1);
    // it gets thinner every time, and something shines through
    k.scales.heal(1, 0.9);
    k.to.core = Math.min(1, k.to.core + 0.35);
    k.face.set('bored');
    await this.pause(0.8);
  }

  // ═════════════════════════════ paint ═════════════════════════════

  private throwPaint(r: Runner, from: THREE.Vector3, big: boolean): void {
    this.sound('svup', { vol: 0.18, pitch: 1.1 + Math.random() * 0.4 });
    if (this.beam.on) {
      const [ox, oy] = [rand(-3.4, 3.4), rand(-2.4, 2.4)];
      this.balls.throw(from, (o) => {
        this.kede.eye(o);
        o.x += ox;
        o.y += oy;
      }, r, big, true);
      return;
    }
    const t = this.kede.scales.target(r.pos.x * 1.15, 13);
    if (t) this.balls.throw(from, (o) => void this.kede.scales.where(t.index, o), r, big);
  }

  private landed(b: Thrown, at: THREE.Vector3, dir: THREE.Vector3): void {
    const r = b.by;
    const k = this.kede;
    if (this.phase === 'play') this.show.state.count(r.p.member, 'boss');
    if (b.screen) {
      k.face.splat(0.2 + Math.random() * 0.6, 0.2 + Math.random() * 0.55, b.big ? 0.24 : 0.1, r.css);
      this.blind += b.big ? 4 : 1;
    } else k.scales.splash(at, b.big ? 6.6 : 2.6, r.color);
    k.ink.value = Math.min(1, k.ink.value + (b.big ? 0.03 : 0.007));
    const back = v.copy(dir).multiplyScalar(-6).setY(3).clone();
    this.glow.emit(at, { count: b.big ? 40 : 9, jitter: b.big ? 2 : 0.6, spread: b.big ? 13 : 7, vel: back, colors: [r.css], size: [0.4, b.big ? 1.6 : 0.9], life: [0.3, 0.7], gravity: 20, drag: 1 });
    if (this.splatT <= 0 || b.big) {
      this.splatT = 0.055;
      this.sound('splat', { vol: b.big ? 1 : 0.3, pitch: b.big ? 0.65 : 0.95 + Math.random() * 0.5 });
    }
    // drops land in the snow
    if (Math.random() < 0.3) this.blots.add(at.x * 0.8 + rand(-4, 4), DEN + rand(7, 16), rand(0.5, b.big ? 2.4 : 1.1), r.color);
    if (b.big) {
      k.shove(0.7);
      this.shake(0.45);
      this.popAt(at, 'SPLAT!', '', r.css);
    }
    this.hurt(b.big ? 5 : 1);
  }

  /** A hit takes slides off it: more when few of them land, so the fight lasts as long as it should. */
  private hurt(weight: number): void {
    if (this.phase !== 'play') return;
    for (let i = 0; i < weight; i++) this.hitTimes.push(this.played);
    const rate = Math.max(2, this.hitTimes.length / 4);
    const want = lerp(this.from, this.goal, clamp((this.partT + 3) / this.partSecs, 0, 1));
    this.owed += clamp((this.count - want) / (rate * 3), 0.2, 12) * weight;
    const n = Math.floor(this.owed);
    this.owed -= n;
    this.count = Math.max(this.goal, this.count - n);
  }

  private gotBucket(r: Runner, at: THREE.Vector3): void {
    r.supers = 3;
    this.sound('join', { vol: 0.8, pitch: 1.2 });
    this.sound('splash', { vol: 0.5 });
    this.popAt(at.clone().setY(5), '🎈🎈🎈', '', r.css);
    this.bits.emit(at, { count: 40, spread: 9, vel: V(0, 9, 0), colors: ['#ff3d5a', '#ffe14d', '#2fd073', '#2f9bff', '#a45bff'], size: [0.2, 0.45], life: [0.7, 1.4], gravity: 16, drag: 1 });
    r.p.fig.mood('star', 1.5);
    this.once('bucket', KEDE.bucket);
  }

  // ═════════════════════════════ asleep and awake ═════════════════════════════

  private fellAsleep(r: Runner): void {
    this.sound('bump', { vol: 0.8, pitch: 0.7 });
    this.sound('error', { vol: 0.25, pitch: 0.6 });
    this.show.input.rumble(r.p.team, 0.9, 0.5, 320, r.p.slot);
    this.hitStop(0.05);
    this.shake(0.3);
    this.bits.emit(v.copy(r.pos).setY(2), { count: 26, spread: 8, vel: V(0, 7, 0), colors: ['#d8d8d8', '#9a9a9a', '#ffffff'], size: [0.18, 0.4], life: [0.5, 1.1], gravity: 16, drag: 1 });
    if (!this.said.has('asleep')) {
      this.said.add('asleep');
      this.comment(KEDE.rule3, true);
    }
  }
  private wokeUp(r: Runner, by: Runner | null): void {
    this.sound('sparkle', { vol: 0.6 });
    this.sound('pop', { pitch: 1.4 });
    this.show.input.rumble(r.p.team, 0.2, 0.7, 160, r.p.slot);
    this.bits.emit(v.copy(r.pos).setY(2), { count: 34, spread: 9, vel: V(0, 9, 0), colors: [r.css, '#ffffff', by?.css ?? r.css], size: [0.18, 0.42], life: [0.6, 1.3], gravity: 16, drag: 1 });
    if (by) this.popAt(v.copy(r.pos).setY(5.6), 'VÅGEN!', '', r.css);
  }
  private async wakeEverybody(): Promise<void> {
    if (this.now !== 'paint') return;
    this.crew.peace = true;
    this.message(T.allAsleep, 'info', 2.2);
    this.show.audio.setIntensity(0.1, 0.4);
    await this.pause(1.7);
    this.show.kurt3d.bounce();
    this.sound('whistle', { vol: 1.2, pitch: 0.8 });
    this.sound('beep', { vol: 1, pitch: 0.4 });
    this.comment(KEDE.all, true);
    this.shake(0.6);
    this.crew.wakeAll();
    this.show.audio.setIntensity(0.7, 0.5);
    await this.pause(1.2);
    this.crew.peace = false;
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  protected think(p: Player, dt: number): void {
    if (this.now === 'giant' && this.hammer && Math.random() < dt * 6) this.press(p, 'A');
    if (this.now === 'flat') this.flat?.think(this.crew.of(p), dt);
    if (this.now === 'paint') this.brains.think(this.crew.of(p), dt, { attacks: this.attacks, crew: this.crew, pie: this.pie, bucket: this.buckets.ready });
  }
  protected press(p: Player, btn: Btn): void {
    // (it says B, so that everybody knows where it is; but whoever presses A holds the right one too)
    if (this.handover && (btn === 'A' || btn === 'B')) this.found(this.crew.of(p));
    if (this.now === 'flat') this.flat?.press(this.crew.of(p), btn);
    if (this.now === 'paint') this.crew.press(this.crew.of(p), btn);
    if (this.now !== 'giant' || btn === 'START' || btn === 'SELECT' || btn === 'HOME') return;
    if (['UP', 'DOWN', 'LEFT', 'RIGHT'].includes(btn)) return;
    const r = this.crew.of(p);
    if (this.hammer) {
      this.hammer.n++;
      this.hammer.heat += 1.6;
      this.rings.bump(r);
      this.show.state.count(p.member, 'boss');
    } else this.rings.press(r, this.time);
  }

  protected tick(dt: number): void {
    this.partT += dt;
    this.thuds = 0;
    this.runClock(dt);
    this.runGlides(dt);
    if (this.hammer) this.hammer.heat *= Math.exp(-dt * 1.6);
    if (this.now === 'giant') this.rings.update(this.time, (q) => this.view.project(this.giant.anchor(q, v)));
    this.flat?.update(dt, this.show.audio.beats() ?? this.time * 1.8);
    this.airborne(dt);
    if (this.now !== 'paint') return;
    this.marks.begin(dt);
    if (this.beam.on) this.beam.aim(this.kede.eye(v));
    for (const a of this.attacks) a.update(dt, this.crew.list, this.crew.strike);
    this.marks.end();
    this.crew.update(dt, true);
    if (this.wind > 0) for (const r of this.crew.list) {
      // the snow and everybody on it: towards the mouth
      r.pos.z -= this.wind * dt;
      r.pos.x -= Math.sign(r.pos.x) * Math.min(Math.abs(r.pos.x), this.wind * 0.18 * dt);
      if (Math.random() < 0.25) this.smoke.emit(v.set(rand(-22, 22), rand(0, 8), rand(6, 26)), { count: 1, spread: 1, vel: V(0, 5 + this.wind * 0.6, -this.wind * 2.6), colors: ['#ffffff', '#dfe6f4'], size: [0.5, 1.5], life: [0.6, 1.1], gravity: -6, drag: 0, grow: 0.6 });
    }
    if (!this.changing) this.bucketT -= dt;
    if (this.bucketT <= 0 && !this.pie.on) {
      this.bucketT = 13;
      if (this.buckets.drop()) this.sound('whistle', { vol: 0.25, pitch: 1.4 });
    }
    this.buckets.update(dt, this.crew.list, (r, at) => this.gotBucket(r, at));
    while (this.hitTimes.length && this.hitTimes[0] < this.played - 4) this.hitTimes.shift();
  }

  protected idle(dt: number): void {
    if (this.phase !== 'play' && this.waits.length) this.breakOff(STOP);
    this.skipArmed -= dt;
    this.splatT -= dt;
    this.falling?.update(dt, 0);
    if (this.falling?.gone) this.falling = null;
    // (its lamp is needed for something else at the end)
    if (this.now !== 'giant' && this.now !== 'end') this.stall.update(dt);
    const d = this.view.pipe.drain;
    this.town.update(dt, this.beat, d.radius < 40 || d.back > 25, this.risen ? this.kede.root.position : v.set(0, 0, 0));
    if (!this.risen) return;
    this.giant.update(dt);
    this.family.update(dt, this.dancing ? CAMERA : v.set(this.kede.root.position.x, 20, this.kede.root.position.z));
    for (const { r, m } of this.passing) {
      if (r.pos.distanceToSquared(m.pos) > 14) continue;
      this.passing = this.passing.filter((x) => x.r !== r);
      this.crew.five(r);
      m.five = 0.3;
      this.sound('slap', { vol: 0.7, pitch: 1.2 + r.p.index * 0.08 });
      this.glow.emit(v.addVectors(r.pos, m.pos).multiplyScalar(0.5).setY(4.4), { count: 18, jitter: 0.3, spread: 8, colors: [r.css, '#fff3b0'], size: [0.4, 1], life: [0.2, 0.5], gravity: 0, drag: 3 });
    }
    if (this.dancing) dance(this.kede, this.show.audio.beats() ?? this.time * 2);
    if (this.show.kurt.guest) this.kede.face.talk = this.show.kurt.mouth;
    else this.kede.face.talk = damp(this.kede.face.talk, 0, 12, dt);
    this.kede.update(dt);
    this.carry();
    this.balls.update(dt);
    this.blots.update(dt);
    this.board.update(dt, this.count);
    const head = this.view.project(this.kede.eye(v));
    // (beside the screen, also from close by)
    v.x += 7.4 * this.kede.root.scale.x;
    this.board.mouthAt(Math.max(head.x + 150 * (45 / this.view.cam.fov), this.view.project(v).x), head.y);
    if (this.places) for (const [i, r] of this.crew.list.entries()) if (!this.giant.rides(r)) this.crew.goTo(r, this.places[i][0], this.places[i][1], dt);
    if (this.phase !== 'play' && this.onStage && this.now === 'none') {
      for (const r of this.crew.list) {
        const at = [-9, 9, -3.6, 3.6][r.p.index];
        if (this.runIn) this.crew.goTo(r, at * 0.55, 14 + r.p.slot * 2.2, dt);
        else this.crew.goTo(r, at, 14 + r.p.slot * 2.5, dt);
      }
    }
    const keep = this.view.pipe.drain.keep;
    this.crew.list.forEach((r, i) => {
      this.isle[i] = damp(this.isle[i], this.isleOn && r.asleep <= 0 && !this.giant.rides(r) ? 4.7 + Math.sin(this.time * 2.2 + i) * 0.22 : 0, 6, dt);
      keep[i].set(r.pos.x, r.pos.y + 1.9, r.pos.z, this.isle[i] < 0.1 ? 0 : this.isle[i]);
      const pool = this.pools[i];
      pool.visible = this.onStage && this.isle[i] > 0.1;
      pool.position.set(r.pos.x, 0.02, r.pos.z);
      pool.scale.setScalar(this.isle[i] / 4.7);
      this.tagAt(r.p, v.copy(r.pos).setY(r.pos.y + 3 * r.p.fig.root.scale.x));
    });
    // (those who wait are in colour as well: as many as there's room for)
    this.family.all.slice(0, keep.length - 7).forEach((m, i) => keep[7 + i].set(m.pos.x, m.pos.y + 2.3, m.pos.z, this.isleOn && !m.plays && m.fig.root.visible ? 3.6 : 0));
    // Kurt's own colours come back as he grows
    this.kurtIsle = damp(this.kurtIsle, this.giant.size > 0.01 ? 2.75 * this.show.kurt3d.root.scale.x : this.now === 'giant' && this.giant.stance !== 'calm' ? 2.5 : 0, 9, dt);
    this.giant.middle(v);
    keep[6].set(v.x, v.y, v.z, this.kurtIsle < 0.2 ? 0 : this.kurtIsle);
    this.buckets.list.forEach((b, i) => keep[4 + i].set(b.root.position.x, b.root.position.y + 3, b.root.position.z, b.state ? 5.6 : 0));
    this.placePie();
  }

  // ═════════════════════════════ the end ═════════════════════════════

  private async ending(): Promise<void> {
    const a = this.show.audio;
    const k = this.kede;
    const g = this.giant;
    const k3 = this.show.kurt3d;
    const pipe = this.view.pipe;
    const hues = COLOURS.map((c) => new THREE.Color(c));
    // (the host may have skipped: then everybody still has to be where they'd have been)
    if (!g.fighting) {
      this.crew.wakeAll();
      this.fliers = [];
      for (const r of this.crew.list) r.p.fig.root.visible = true;
      this.arena();
      this.steer(THEN, 0.05);
      this.family.gather([[-15.5, 14], [-19.5, 12.5]], [[14.5, 14.5], [18.5, 13]]);
      this.family.settle();
    }
    this.now = 'end';
    this.places = null;
    this.count = 0;
    this.board.hush();
    a.setMusic(null, 0.08);

    // ── too much fun for one monster ──
    const own = this.view.own[0];
    own.flash = 1;
    g.stop();
    g.power = 1;
    g.stance = 'guard';
    k.speed = 5;
    Object.assign(k.to, { lean: -0.2, twist: 0, side: 0, crouch: 0, jaw: 0.6, nod: -0.3, turn: 0, tilt: 0.2, charge: 0, core: 1, flutter: 1 });
    k.face.set('beaten');
    // (every slide is back, and every one of them has a colour)
    k.scales.heal(0.25);
    k.scales.paintAll(hues);
    k.ink.value = 1;
    this.shake(1.2);
    this.rumbleAll(0.8, 1100);
    this.sound('growl', { vol: 1, pitch: 0.4 });
    this.sound('drumroll', { vol: 0.9 });
    const h = this.homeShot;
    this.look(V(2, 9, 44), V(12, 29.5, -15), 53, 0);
    this.look(V(4, 10, 38), V(14, 29.5, -15), 52, 0.8);
    void this.tl.tween(1.5, (x) => {
      k.root.scale.setScalar(1 + x * 0.16 + Math.sin(x * 40) * 0.012 * x);
      this.shake(0.15 + x * 0.5);
    }, ease.inQuad);
    for (let i = 0; i < 6; i++) {
      this.sound('crackle', { vol: 0.5 + i * 0.1, pitch: 0.8 + i * 0.1 });
      this.glow.emit(k.heart(v).clone(), { count: 26, jitter: 9, spread: 16 + i * 5, colors: COLOURS, size: [1, 2.6], life: [0.3, 0.7], gravity: 0, drag: 1.5 });
      await this.wait(0.25);
    }
    // bang!
    const heart = k.heart(V(0, 0, 0));
    own.flash = 1;
    own.chroma = 1.5;
    this.slowmo(0.3, 0.9);
    this.shake(1.6);
    this.rumbleAll(1, 900);
    this.sound('boom', { vol: 1.5, pitch: 0.6 });
    this.sound('boom', { vol: 1, pitch: 1, delay: 0.12 });
    this.sound('shatter', { vol: 1 });
    this.sound('fanfare', { vol: 0.9, delay: 0.35 });
    this.look(h.pos, h.look, h.fov, 2.2);
    k.scales.tear(heart, Infinity, 44);
    k.bare = true;
    k.head.visible = false;
    k.face.set('off');
    this.bits.emit(heart, { count: 420, jitter: 8, spread: 46, vel: V(0, 26, 8), colors: COLOURS, size: [0.5, 1.5], life: [2, 4.5], gravity: 15, drag: 0.7 });
    this.glow.emit(heart, { count: 160, jitter: 5, spread: 80, colors: COLOURS, size: [2, 5], life: [0.4, 1.1], gravity: 0, drag: 2 });
    this.puff(V(RING.x, 1, RING.z), 90, 26, 8);
    g.stance = 'cheer';
    k3.setMood('happy', 999);
    for (const r of this.crew.list) r.p.fig.mood('happy', 60);

    // ── and all the colours it had eaten roll out over the world ──
    pipe.drain.at.copy(heart);
    this.show.stage.hudLayer.classList.remove('drained');
    a.play('swoosh-up', { pitch: 0.7, vol: 1 });
    void this.tl.tween(4.6, (x) => (pipe.drain.back = 3 * Math.pow(2600, x)), ease.linear).then(() => pipe.drain.reset());
    this.isleOn = false;
    this.town.celebrate();
    this.world.autoFireworks = 1.5;
    for (let i = 0; i < 5; i++) this.show.stage.fx.confetti(240 + i * 360, 1000, 130, 1.5);
    await this.wait(0.7);
    a.setMusic('disko', 0.1);
    a.setIntensity(0.95, 0);
    this.layer.classList.add('won');
    const sign = this.html('kb-won', `<div class="t">${esc(T.won)}</div>`);
    this.sound('cheer', { vol: 1 });
    for (let i = 0; i < 9; i++) {
      this.sound(i % 2 ? 'boom' : 'launch', { vol: 0.35, pitch: 1.2 + Math.random() * 0.4 });
      if (i === 3) this.show.stage.fx.rain(160);
      await this.wait(0.4);
    }
    sign.classList.add('out');
    window.setTimeout(() => sign.remove(), 500);

    // ── somebody small sits in the snow ──
    await this.after();
  }

  /** What was left of the monster, when all the boring had gone out of it. */
  private async after(): Promise<void> {
    const a = this.show.audio;
    const k = this.kede;
    const g = this.giant;
    const k3 = this.show.kurt3d;
    const hues = COLOURS.map((c) => new THREE.Color(c));
    a.setIntensity(0.3, 0.6);
    this.world.autoFireworks = 0.35;
    this.view.own[0].flash = 0.5;
    k.scales.heal(0.05);
    k.scales.paintAll(hues);
    k.root.position.set(0, 0, -1);
    k.root.rotation.y = 0;
    k.root.scale.setScalar(SMALL);
    Object.assign(k.to, { lean: 0.1, twist: 0, side: 0, crouch: 5, jaw: 0, nod: 0.25, turn: 0, tilt: 0, charge: 0, core: 0, flutter: 0 });
    k.hands[0].set(-9, 12, 9);
    k.hands[1].set(9, 12, 9);
    k.bare = false;
    k.head.visible = true;
    k.face.wipe();
    k.settle();
    this.world.shadow.setRange(24);
    this.world.shadow.focus(V(0, 0, 0));
    // Kurt lets the air out
    this.sound('squeak', { vol: 0.9, pitch: 0.7 });
    this.sound('whoosh', { vol: 0.7, pitch: 0.6 });
    const spots: [number, number][] = [[-9.6, 2.6], [6.6, 1.2], [-10.6, 5], [9.8, 3]];
    g.size = 0.45;
    g.base.set(-6.2, 0.5, -2);
    g.turn = 0.55;
    g.snap();
    this.crew.list.forEach((r, i) => {
      r.pos.set(spots[i][0], 0, spots[i][1]);
      g.drop(r, V(spots[i][0], 0, spots[i][1]), 0.7);
    });
    this.family.gather([[-14.9, 1.4], [-8.2, -0.2]], [[13.9, 0.4], [8.4, -1.8]]);
    this.family.settle();
    // (it's as light as day again)
    this.family.light = 1;
    void this.tl.tween(1.3, (x) => (g.size = 0.45 * (1 - x)), ease.outBounce);
    this.look(V(1.5, 4.6, 32), V(-0.4, 5.2, 0), 40, 0);
    this.look(V(0, 5, 27), V(-0.6, 5.1, 0), 39, 0.7);
    k3.setMood('wow', 4);
    k3.twirl();
    await this.wait(1.3);
    g.stance = 'calm';
    this.places = spots;
    this.show.kurt.voice = 1;
    k.speed = 3;
    k.face.set('huh');
    this.sound('pop', { pitch: 0.7 });
    await this.wait(0.5);
    k.to.crouch = 1;
    k.to.nod = 0;
    await this.drone(KEDE.m_what);
    k.face.set('look');
    // … something tickles
    for (let i = 0; i < 3; i++) {
      k.to.crouch = 3.5;
      this.sound('boing', { vol: 0.4, pitch: 1.3 + i * 0.15 });
      await this.wait(0.16);
      k.to.crouch = 0;
      await this.wait(0.2);
    }
    k.face.set('happy');
    await this.drone(KEDE.m_fun);
    k3.setMood('happy', 9);
    await this.say(KEDE.yes);
    this.show.kurt.hide();
    k.face.set('sorry');
    k.to.nod = 0.3;
    await this.drone(KEDE.m_join);
    k.to.nod = 0;
    void this.say(KEDE.hat).catch(() => {});
    await this.wait(1.5);
    // a hat for everybody
    this.sound('whistle', { vol: 0.4, pitch: 1.2 });
    this.hat.visible = true;
    await this.tl.tween(0.6, (x) => (this.hat.position.y = HAT_Y + 40 * (1 - x)), ease.inQuad);
    k.shove(1);
    k.face.set('happy');
    this.sound('squeak', { vol: 0.7, pitch: 1.5 });
    this.sound('tada', { vol: 0.9 });
    this.show.stage.fx.confetti(960, 620, 220, 1.3);
    for (const r of this.crew.list) r.p.fig.play('jump');
    while (this.show.kurt.speaking) await this.wait(0.1);

    // ── everybody won ──
    a.setIntensity(0.95, 0.2);
    this.dancing = true;
    k3.twirl();
    // (everybody turns around, to be seen)
    this.crew.facing = 0;
    this.family.same = 'disco';
    this.look(V(0, 4.8, 29), V(-0.5, 3.4, 0), 41, 0.9);
    for (const [i, r] of this.crew.list.entries()) {
      r.p.fig.beatFree = true;
      r.p.fig.play((['floss', 'disco', 'arms', 'twist'] as const)[i]);
    }
    for (const t of TEAM_IDS) this.show.state.addScore(t, CONFIG.games.bossPoints);
    this.show.state.set('boss.done', true);
    this.show.state.flush();
    const plate = (t: TeamId) => `<span style="--t:${CONFIG.teams[t].color}">${CONFIG.teams[t].emoji} ${esc(CONFIG.teams[t].name)} <b>+${formatPoints(CONFIG.games.bossPoints)}</b></span>`;
    const sign = this.html('kb-won low', `<div class="t">${esc(T.together)}</div><div class="p">${TEAM_IDS.map(plate).join('')}</div>`);
    this.sound('fanfare');
    this.sound('cheer', { vol: 0.8 });
    this.show.stage.fx.rain(200);
    await this.say(KEDE.points, { bubble: false });
    await this.wait(1.4);
    sign.classList.add('out');
    a.setIntensity(0.6, 1);
    await this.say(KEDE.back);
  }

  // ═════════════════════════════ the host ═════════════════════════════

  next(): boolean {
    if (this.phase !== 'play') return super.next();
    if (this.changing) {
      // (nothing is lost by jumping over this)
      this.skipLine();
      this.skipping = true;
      this.breakOff(SKIP);
      return true;
    }
    if (this.skipArmed > 0) {
      this.show.hud.untoast('skip');
      this.skipArmed = 0;
      this.skipping = true;
      this.breakOff(SKIP);
      return true;
    }
    this.skipArmed = 2;
    this.show.hud.toast('Tryk igen for at springe til næste del af kampen', 2000, 'skip');
    return true;
  }

  exit(): void {
    this.flat?.dispose();
    this.falling?.dispose();
    if (this.view) this.view.after = null;
    this.handover?.close();
    // (the four who play are the game's own business)
    this.family?.dispose(new Set(this.players.map((p) => p.fig)));
    this.giant?.dispose();
    this.kede?.dispose();
    this.town?.dispose();
    this.show.stage.hudLayer.classList.remove('drained');
    super.exit();
  }
}
