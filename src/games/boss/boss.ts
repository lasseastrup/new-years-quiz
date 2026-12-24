import '../../styles/boss.css';
import * as THREE from 'three';
import { KEDE, KEDE_TEKST as T } from '../../content/spil/kede.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import type { Btn } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { ease, el, esc } from '../../engine/util.ts';
import { Stall } from '../../scenes/stall.ts';
import type { CardOpts } from '../../ui/versus-card.ts';
import { ArcadeGame, type ArcadeSpec, type Player } from '../arcade/arcade.ts';
import { canvasTex } from '../kit.ts';
import { Bars, Beam, Bullets, Letters, Pie, Stomp, type Noise } from './attacks.ts';
import { Balls, type Thrown } from './balls.ts';
import { Bots } from './bots.ts';
import { Buckets } from './buckets.ts';
import { Crew } from './crew.ts';
import type { Attack, Runner } from './field.ts';
import { BossHud } from './hud.ts';
import { Kedezilla } from './kedezilla.ts';
import { Blots, Marks } from './marks.ts';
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
//  Nobody can lose: a hit puts you to sleep until a friend wakes you up. The
//  whole thing takes about seven minutes, however well they do.
// ─────────────────────────────────────────────────────────────────────────────

/** Thrown through the script when the host stops the fight, or jumps to its next part. */
const STOP = Symbol('stop');
const SKIP = Symbol('skip');

const SLIDES = 2023;
const DEN = -30;
const { clamp, damp, lerp } = THREE.MathUtils;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const rand = (a: number, b: number) => a + Math.random() * (b - a);
const v = new THREE.Vector3();

interface Wait {
  t: number;
  done?: () => boolean;
  ok: () => void;
  no: (why: unknown) => void;
}

export class BossGame extends ArcadeGame {
  level = 5;
  protected readonly kind = 'kede';
  protected readonly ages = false;
  protected readonly event = true;
  protected readonly night = true;
  protected readonly opens = true;
  protected readonly music = 'boss' as const;
  protected readonly goWord = T.go;

  private kede!: Kedezilla;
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
  private now: 'none' | 'paint' | 'flat' | 'giant' = 'none';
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
    return { ...o, points: T.reward, together: T.mid };
  }
  protected eventTimes(): number[] {
    return [];
  }

  // ═════════════════════════════ what's there ═════════════════════════════

  protected build(): void {
    const w = this.world;
    w.autoFireworks = 0;
    w.shadow.setRange(30);
    w.shadow.focus(V(0, 0, 2));
    this.glow.vivid();
    this.bits.vivid(true);
    this.smoke.floor = 0;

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
    this.kede.onStep = (at) => {
      this.shake(0.35);
      this.sound('thud', { vol: 1.2, pitch: 0.55 });
      this.puff(at, 26, 7, 3.2);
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
    for (const r of this.crew.list) {
      r.p.fig.root.visible = false;
      this.den.add(r.p.fig.root);
      enableShadows(r.p.fig.root);
    }
    this.den.add(this.marks.mesh, this.blots.mesh, this.balls.mesh, this.buckets.root, ...this.attacks.map((a) => a.root));
    this.view.scene.add(this.den, this.stall.root);
    this.board = new BossHud(this.show, this.layer, this.crew.list, SLIDES);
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
    this.calm();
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
  comment(text: string, force = false): void {
    if (force) this.board?.hush();
    super.comment(text, force);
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
    k.reset();
    k.root.visible = true;
    k.root.position.set(0, 0.6, -1.7);
    k.root.rotation.set(0, 0, 0);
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
    await this.say(KEDE.grey);
    this.show.kurt.hide();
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
    void this.tl.tween(7.2, (x) => (this.kede.gather = x), ease.inOutSine);
    for (let i = 0; i < 22; i++) {
      a.play(i % 3 ? 'paper' : 'svup', { pitch: 0.6 + i * 0.03, vol: 0.35 + i * 0.012 });
      if (i % 4 === 0) this.shake(0.18 + i * 0.012);
      if (i % 5 === 0) for (const p of this.players) this.show.input.rumble(p.team, 0.1 + i * 0.02, 0.2, 260, p.slot);
      await this.wait(0.32);
    }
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
      r.p.fig.root.rotation.y = r.p.team === 'kids' ? Math.PI / 2 : -Math.PI / 2;
    }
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
    this.target(1350, 78);
    a.setIntensity(0.5, 0.5);
    this.kede.gaze = V(0, 2, 10);
    await this.pause(5.5);
    this.once('first', KEDE.first);
    this.kede.face.set('huh');
    await this.pause(2);
    await this.doStomp(2);
    await this.doBullets([3, 3, 4]);
    await this.doLetters(5.5, 4.2);
    await this.shakeOff();
    a.setIntensity(0.7, 1);
    await this.doPie();
    await this.doBars(3);
    await this.doBeam(8);
    await this.shakeOff();
    a.setIntensity(0.85, 1);
    // everything at once, until it's had enough
    for (let i = 0; i < 5 && this.count > this.goal; i++) {
      if (i % 2 === 0) {
        this.letters.rain(4, 2.6);
        await this.doBullets([2, 3]);
      } else await this.doStomp(3, 1.5);
    }
    await this.pause(30, () => this.count <= this.goal);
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
      await this.pause(1.15);
      k.to.jaw = 0.25;
      k.to.flutter = 0;
      await this.pause(1.25);
    }
    k.to.jaw = k.to.lean = 0;
    k.face.set('look');
    await this.pause(1.4);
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
    for (const [i, [share, secs, words]] of ([[0.3, 3.3, T.pie1], [0.16, 2.8, T.pie2], [0.085, 2.7, T.pie3]] as const).entries()) {
      k.to.charge = 1;
      this.pie.serve(share, secs, [...words]);
      this.tagPie(this.pie.labels);
      if (i === 0) this.once('pie', KEDE.pie);
      if (i === 2) this.comment(KEDE.pie2, true);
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
  }

  private async doBeam(secs: number): Promise<void> {
    const k = this.kede;
    this.announce(T.beam, 'KAST PÅ SKÆRMEN!');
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
    if (this.now === 'paint') this.brains.think(this.crew.of(p), dt, { attacks: this.attacks, crew: this.crew, pie: this.pie, bucket: this.buckets.ready });
  }
  protected press(p: Player, btn: Btn): void {
    if (this.now === 'paint') this.crew.press(this.crew.of(p), btn);
  }

  protected tick(dt: number): void {
    this.partT += dt;
    this.thuds = 0;
    this.runClock(dt);
    if (this.now !== 'paint') return;
    this.marks.begin(dt);
    if (this.beam.on) this.beam.aim(this.kede.eye(v));
    for (const a of this.attacks) a.update(dt, this.crew.list, this.crew.strike);
    this.marks.end();
    this.crew.update(dt, true);
    this.bucketT -= dt;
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
    this.stall.update(dt);
    if (!this.risen) return;
    if (this.show.kurt.guest) this.kede.face.talk = this.show.kurt.mouth;
    else this.kede.face.talk = damp(this.kede.face.talk, 0, 12, dt);
    this.kede.update(dt);
    this.balls.update(dt);
    this.blots.update(dt);
    this.board.update(dt, this.count);
    const head = this.view.project(this.kede.eye(v));
    this.board.mouthAt(head.x + 150 * (45 / this.view.cam.fov), head.y);
    if (this.phase !== 'play' && this.onStage) {
      for (const r of this.crew.list) {
        const at = [-9, 9, -3.6, 3.6][r.p.index];
        if (this.runIn) this.crew.goTo(r, at * 0.55, 14 + r.p.slot * 2.2, dt);
        else this.crew.goTo(r, at, 14 + r.p.slot * 2.5, dt);
      }
    }
    const keep = this.view.pipe.drain.keep;
    this.crew.list.forEach((r, i) => {
      this.isle[i] = damp(this.isle[i], this.isleOn && r.asleep <= 0 ? 4.7 + Math.sin(this.time * 2.2 + i) * 0.22 : 0, 6, dt);
      keep[i].set(r.pos.x, r.pos.y + 1.9, r.pos.z, this.isle[i] < 0.1 ? 0 : this.isle[i]);
      const pool = this.pools[i];
      pool.visible = this.onStage && this.isle[i] > 0.1;
      pool.position.set(r.pos.x, 0.02, r.pos.z);
      pool.scale.setScalar(this.isle[i] / 4.7);
      this.tagAt(r.p, v.copy(r.pos).setY(r.pos.y + 5.2));
    });
    this.buckets.list.forEach((b, i) => keep[4 + i].set(b.root.position.x, b.root.position.y + 3, b.root.position.z, b.state ? 5.6 : 0));
    this.pie.labels.forEach((l, i) => {
      const e = this.pieTags[i];
      if (!e) return;
      const s = this.view.project(l.at);
      e.style.transform = `translate(${s.x.toFixed(0)}px, ${s.y.toFixed(0)}px)`;
    });
  }

  // ═════════════════════════════ the end ═════════════════════════════

  private async ending(): Promise<void> {
    await this.wait(1);
  }

  // ═════════════════════════════ the host ═════════════════════════════

  next(): boolean {
    if (this.phase !== 'play') return super.next();
    if (this.skipArmed > 0) {
      this.skipArmed = 0;
      this.skipping = true;
      this.breakOff(SKIP);
      return true;
    }
    this.skipArmed = 2;
    this.show.hud.toast('Tryk igen for at springe til næste del af kampen', 2000);
    return true;
  }

  exit(): void {
    this.kede?.dispose();
    this.show.stage.hudLayer.classList.remove('drained');
    super.exit();
  }
}
