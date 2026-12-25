import '../../styles/opening.css';
import '../../styles/teams.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { HOLD, HOLD_TEKST } from '../../content/holdene.ts';
import { LINES } from '../../content/lines.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import { quality } from '../../engine/gfx/quality.ts';
import type { PadEvent, Slot } from '../../engine/input.ts';
import { Kurt3D, type KurtPose } from '../../engine/kurt3d.ts';
import { Scene } from '../../engine/scene.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS, allMembers } from '../../engine/state.ts';
import { clamp, ease, el, esc } from '../../engine/util.ts';
import { Figure, type Emote } from '../../figures/figure.ts';
import { defaultLook, type Look } from '../../figures/looks.ts';
import type { ArcadeView } from '../../games/arcade/view.ts';
import { Particles } from '../../games/race/fx.ts';
import { Mats, shot, type Shot } from '../../games/worlds/kit.ts';
import { Lens } from '../gala/lens.ts';
import { enterHall, leaveHall, type Stay } from '../hall/keep.ts';
import type { GameHall } from '../hall/set.ts';
import { savePhoto, takePhoto } from '../photo.ts';
import { Actor } from './actor.ts';
import { Capsule } from './capsule.ts';
import { LIGHT } from './facade.ts';
import { Gamepad } from './gamepad.ts';
import { PadCorner } from './pads.ts';
import { HIGH, Podium, TeamSign, bench } from './podium.ts';
import { side, spread, type Room } from './room.ts';
import { Wardrobe } from './wardrobe.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Mød holdene", in Kurt's arcade. He finds the light switch, the family drops
//  from the ceiling in capsules (like toys from a machine), everybody finds a
//  controller, chooses three things to wear, and then there's a team photo –
//  which comes back at the prize-giving.
//
//  Whatever the players have to do ends by itself when they're done, or when
//  the host presses "next". How far we got is saved, so a reload goes on from
//  the same place.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

/** From the door; Kurt by himself; everybody in a row; the controllers in the air; the fitting room; the photo. */
const DOOR = shot([0, 4.6, 31], [0, 5.6, -6], 36);
const HELLO = shot([0, 4.0, 19.5], [0, 3.5, 4], 31);
const ROW = shot([0, 4.8, 27], [0, 3.4, 0], 33);
const PADS = shot([0, 5.2, 27], [0, 4.7, 0], 33);
const MAKE = shot([0, 3.7, 25], [0, 2.85, 0], 31);
const half = (s: Shot, z: number) => (s.pos.z - z) * Math.tan(THREE.MathUtils.degToRad(s.fov / 2)) * (16 / 9);

/** How big they are on the floor, and on a podium. */
const SIZE = 1.5;
const PROUD = 1.62;
const STAND_Z = 1.2;
const BACK_Z = -2.1;
const POSES: Emote[] = ['star', 'flex', 'cheer', 'dab', 'wave', 'shock', 'point', 'laugh', 'arms', 'jump', 'disco', 'clap'];
const WATCH: Emote[] = ['clap', 'cheer', 'laugh', 'point', 'wave', 'arms'];
const CONFETTI = ['#ffd23f', '#ff4d8d', '#3ddcff', '#7bd23f', '#ff8a1f', '#a66bff', '#ffffff'];
const NEON = ['#ff4fa3', '#ff8a3d', '#ffd23f', '#5fe07a', '#37cdff', '#a07bff'];
const REST: KurtPose = { armL: [0.35, 0, 1], armR: [0.35, 0, 1], lean: 0, roll: 0, turn: 0, nod: 0 };
const pose = (p: Partial<KurtPose>): KurtPose => ({ ...REST, ...p });
const tmp = new THREE.Vector3();

export class TeamsScene extends Scene implements Room {
  /** (those who help out need it, too) */
  declare readonly show: Show;
  level = 3;
  mode = 'game' as const;
  showScores = false;

  private stay!: Stay;
  view!: ArcadeView;
  layer!: HTMLElement;
  readonly bots = new URLSearchParams(location.search).has('bots');
  private hall!: GameHall;
  private lens!: Lens;
  private readonly mats = new Mats(0);
  private kurt!: Kurt3D;
  private readonly actors: Actor[] = [];
  private capsules: Capsule[] = [];
  private readonly podiums: Podium[] = [];
  private readonly signs = {} as Record<TeamId, TeamSign>;
  private readonly bits = new Particles(1500, 'confetti', 1, 70);
  private readonly dust = new Particles(260, 'soft', 0.6, 300);
  /** Everything that may turn up later, so that the computer has seen it before. */
  private readonly spares: { dispose(): void }[] = [];
  private corner!: PadCorner;
  private room!: Wardrobe;
  private title: HTMLElement | null = null;
  private tags: { who: Actor; box: HTMLElement }[] = [];
  private card: HTMLElement | null = null;

  /** What the players are doing. The gate opens when they have done it. */
  private doing: 'nothing' | 'pads' | 'make' | 'pose' | 'over' | 'gone' = 'nothing';
  private gate: (() => void) | null = null;
  /** The host pressed "next" twice quickly: everything goes fast until somebody has something to do. */
  private rush = false;
  private pressedAt = -9;
  /** Nobody moves a finger (say cheese). */
  private still = false;
  private flight = 0;
  /** Where on the floor something is happening: Kurt looks that way. */
  private eyes = 0;
  private bored = 3;

  // ═════════════════════════════ before the doors open ═════════════════════════════

  enter(): void {
    const { stage: st, audio, input, kurt, state } = this.show;
    this.root.classList.add('wide');
    const light = this.html('op-light');
    light.style.background = LIGHT;
    light.style.opacity = '1';
    st.bars(1, LIGHT);

    this.stay = enterHall(this.show, { covered: true });
    const { view, hall } = this.stay;
    this.view = view;
    this.hall = hall;
    this.lens = new Lens(view.cam, true);
    const { scene } = view;
    const lit = (o: THREE.Object3D) => hall.shadows(o);
    this.kurt = new Kurt3D();
    this.kurt.root.visible = true;
    lit(this.kurt.root);
    scene.add(this.kurt.root, this.bits.points, this.dust.points);
    view.beforeRender = (cam) => {
      this.bits.setScale(view.pixelHeight, cam.fov);
      this.dust.setScale(view.pixelHeight, cam.fov);
    };
    for (const t of TEAM_IDS) {
      const { name, color } = CONFIG.teams[t];
      const s = (this.signs[t] = new TeamSign(name.toUpperCase(), color, this.mats));
      s.root.position.x = side(t) * 6.9;
      s.root.position.z = -1.4;
      scene.add(s.root);
      for (let i = 0; i < 2; i++) {
        const p = new Podium(color, this.mats);
        p.root.visible = false;
        lit(p.root);
        this.podiums.push(p);
        scene.add(p.root);
      }
    }
    for (const m of allMembers()) {
      const a = new Actor(m.team, m.index, m.name, state.look(m.team, m.index), SIZE, lit);
      this.actors.push(a);
      scene.add(a.root);
    }
    this.layer = this.html('tm');
    this.corner = new PadCorner(this, (t, v) => this.signs[t].nudge(v));
    this.room = new Wardrobe(this, (x) => 960 + (x / half(MAKE, STAND_Z)) * 960, (x) => (this.eyes = x));

    // (what somebody may choose or plug in later: nothing should stutter then)
    const odd: Partial<Look>[] = [{ hat: 'astro', outfit: 'ridder' }, { hat: 'krone', outfit: 'helt' }, { hat: 'raket', outfit: 'jetpack' }];
    for (const o of odd) {
      const f = new Figure('kids', { ...defaultLook('kids', 0), ...o }, 'A');
      lit(f.root);
      f.root.visible = false;
      scene.add(f.root);
      this.spares.push(f);
    }
    for (const kind of ['xbox', 'phone', 'keyboard'] as const) {
      const p = new Gamepad(-2, kind, 1);
      scene.add(p.root);
      this.spares.push(p);
    }

    kurt.setLook('none');
    input.perTeam = 2;
    audio.setIntensity(0.3, 0);
    const begun = state.get<number>('teams.step', 0) > 0;
    if (!begun) this.pack();
    this.kurt.root.position.set(4, 7.5, 38);
    this.lens.cut(DOOR);
    this.update(0);
    void this.run(async () => {
      await st.prepare(scene, view.cam);
      void this.tl.tween(1.5, (v) => (light.style.opacity = String(1 - v)), ease.inOutSine).then(() => light.remove());
      st.bars(0, '', 1.5);
      await this.play();
    });
  }

  private async play(): Promise<void> {
    const { state, audio } = this.show;
    const rounds = Math.max(1, ...TEAM_IDS.map((t) => Math.ceil(CONFIG.teams[t].members.length / 2)));
    const last = 2 + rounds;
    let step = state.get<number>('teams.step', 0);
    if (step > last + 1) step = 0;
    const done = () => state.set('teams.step', ++step);
    if (step === 0) {
      await this.welcome();
      done();
    } else {
      this.hall.lit = 1;
      this.lens.cut(ROW);
      audio.setMusic('groove', 0.6);
      this.kurt.root.position.set(0, 0.5, BACK_Z);
      for (const t of TEAM_IDS) {
        const list = this.of(t);
        const xs = spread(list.length, side(t) * 5.4, side(t) * 12);
        list.forEach((a, i) => a.put(xs[i], 0, BACK_Z));
      }
    }
    if (step === 1) {
      await this.findPads();
      done();
    }
    while (step < last) {
      await this.makeFigures(step - 2, rounds);
      done();
    }
    // (loaded again after the picture was taken: there's nothing left to do but go on)
    if (step === last) {
      await this.photograph();
      done();
    }
    this.doing = 'over';
  }

  // ═════════════════════════════ welcome ═════════════════════════════

  private async welcome(): Promise<void> {
    const { audio: a } = this.show;
    const { kurt: k, hall, lens } = this;
    hall.lit = 0;
    hall.lamp(0, V(1.5, 7, 9.5), '#ffd9a8', 46);
    lens.cut(DOOR, shot([0, 4.3, 26], [0, 5, -4], 36), 5, ease.outQuad);
    a.play('clunk', { pitch: 0.6, vol: 0.7 });
    await this.wait(1.1);
    // over our heads and into the dark
    a.play('whoosh', { pitch: 1.1, vol: 0.7 });
    k.root.rotation.y = Math.PI;
    lens.go(HELLO, 2.4, ease.inOutSine);
    const from = k.root.position.clone();
    await this.tl.tween(2.1, (v) => {
      k.root.position.lerpVectors(from, V(0, 0.35, 5), v);
      k.root.position.y += Math.sin(v * Math.PI) * 0.7;
      k.root.position.x += Math.sin(v * Math.PI) * -2.2;
      k.root.rotation.y = Math.PI * (1 - ease.inOutCubic(clamp((v - 0.45) / 0.55)));
      k.root.rotation.z = Math.sin(v * Math.PI * 1.4) * 0.16;
    }, ease.inOutSine);
    k.root.rotation.set(0, 0, 0);
    k.setMood('happy', 2);
    await this.say(HOLD.velkommen);
    // the switch: it takes him three tries to find it
    for (const [arm, p] of [[[1.5, 0.3, 1.2], 0.8], [[2.2, 0.4, 1.25], 1], [[2.9, 0.2, 1.3], 1.25]] as [KurtPose['armR'], number][]) {
      k.puppet(pose({ armR: arm, roll: -0.05 }));
      await this.wait(0.26);
      a.play('clack', { pitch: p, vol: 0.7 });
    }
    a.play('poweron', { vol: 0.8 });
    a.setMusic('groove', 0.4);
    hall.lights = 1;
    hall.lamp(0, V(0, 9, 8), '#fff0dc', 30);
    k.setMood('wow', 1.6);
    lens.go(shot([0, 5.6, 26], [0, 5.4, -4], 34), 2.6);
    await this.wait(1.7);
    k.puppet(pose({ armL: [1.3, 0.2, 1.1], armR: [1.3, 0.2, 1.1], turn: 0 }));
    const talk = this.say(HOLD.lys);
    void this.wait(1.1).then(() => {
      // (no peeping!)
      k.puppet(pose({ armR: [0.5, 1.7, 1.2], roll: 0.07, nod: 0.1 }));
      k.setMood('brave', 2.4);
    });
    await talk;
    k.puppet(null);
    await this.theyFall();
    await this.theyJump('kids');
    await this.theyJump('adults');
    lens.go(ROW, 1.3);
    void this.fly([0, 0.5, BACK_Z], 1.1);
    for (const x of this.actors) x.fig.play('cheer');
    a.play('cheer', { vol: 0.5 });
    await this.wait(1.6);
    for (const x of this.actors) x.fig.play('idle');
  }

  /** Into the capsules with them, up under the ceiling. */
  private pack(): void {
    for (const t of TEAM_IDS) {
      const list = this.of(t);
      const n = list.length;
      const xs = spread(n, side(t) * 2.4, side(t) * (n > 3 ? 12.2 : 11));
      list.forEach((who, i) => {
        // (when there are many of them, every other one lies further back)
        const c = new Capsule(who, V(xs[i], 0, n > 4 ? (i % 2 ? -1.4 : 1.6) : 0.7), CONFIG.teams[t].color);
        this.hall.shadows(c.root);
        this.view.scene.add(c.root);
        this.capsules.push(c);
      });
    }
  }

  private async theyFall(): Promise<void> {
    const { audio: a } = this.show;
    this.hall.lights = 0.6;
    this.setTitle(HOLD_TEKST.titel);
    a.play('tada');
    this.lens.go(ROW, 1.7);
    void this.fly([0, 0.5, BACK_Z], 1.4);
    const fall = [...this.capsules].sort((p, q) => Math.abs(p.at.x) - Math.abs(q.at.x));
    fall.forEach((c, i) => {
      c.onHit = (k) => {
        a.play('thud', { vol: 0.16 + k * 0.4, pitch: 1.3 - k * 0.45 });
        if (k < 0.99) return;
        a.play('boing', { vol: 0.25, pitch: 0.7 + i * 0.07 });
        this.lens.shake(0.5);
        this.puff(V(c.root.position.x, 0.2, c.at.z), 5, '#c9b8ff');
      };
      c.release(1 + i * 0.32);
    });
    await this.wait(1.2);
    await this.say(LINES.teams1);
    this.setTitle(null);
    // (somebody in there doesn't agree)
    const old = this.capsules.filter((c) => c.who.team === 'adults');
    for (const [i, c] of old.entries()) {
      for (const at of [3.4, 4.1, 4.8]) {
        void this.wait(at + i * 0.13).then(() => {
          if (!this.alive || c.opened) return;
          c.knock(at > 4 ? 1.3 : 0.8);
          a.play('clunk', { pitch: 1.2 + i * 0.12, vol: 0.3 });
        });
      }
    }
    await this.say(LINES.teams2);
  }

  private pop(c: Capsule): void {
    const { audio: a } = this.show;
    a.play('pop', { pitch: 0.85 + this.tags.length * 0.07 });
    a.play('swoosh-up', { vol: 0.45, pitch: 1.1 });
    c.open(this.view.scene, SIZE);
    this.confetti(c.at.x, 3, c.at.z + 0.6, 34);
    this.addTag(c.who);
    this.eyes = c.at.x;
  }

  private async theyJump(t: TeamId): Promise<void> {
    const { audio: a } = this.show;
    const { kurt: k } = this;
    const mine = this.capsules.filter((c) => c.who.team === t);
    const mid = mine.reduce((s, c) => s + c.at.x, 0) / Math.max(1, mine.length);
    this.lens.go(shot([mid * 0.8, 4.2, 22], [mid, 2.5, 0], 32), 1.3);
    const talk = this.say(t === 'kids' ? LINES.teamsKids : LINES.teamsAdults);
    await this.wait(0.5);
    this.signs[t].y = 6.5;
    this.signs[t].on = 1;
    a.play('whoosh', { pitch: t === 'kids' ? 1.2 : 0.9, vol: 0.6 });
    // the last of the grown-ups is stuck: the lid is a little rusty
    const stuck = t === 'adults' && mine.length > 1 ? mine[mine.length - 1] : null;
    for (const c of mine) {
      if (c === stuck) break;
      this.pop(c);
      await this.wait(0.85);
    }
    if (stuck) {
      for (const s of [1, -1]) {
        stuck.knock(1.5 * s);
        a.play('squeak', { pitch: 0.6 + s * 0.08, vol: 0.6 });
        await this.wait(0.6);
      }
      void this.fly([stuck.at.x - 3, 0.7, stuck.at.z + 1.4], 0.9);
      await this.wait(1);
      for (let i = 0; i < 2 && !stuck.opened; i++) {
        k.puppet(pose({ armR: [0.4, 1.6, 1.3], turn: 0.9, lean: 0.2 }));
        await this.wait(0.16);
        stuck.knock(i ? 2 : -2);
        a.play('clunk', { pitch: 0.9 + i * 0.1 });
        k.puppet(pose({ armR: [1.1, 0.6, 1], turn: 0.8 }));
        await this.wait(0.3);
      }
      k.puppet(null);
      await talk;
      this.puff(V(stuck.at.x, 1.4, stuck.at.z), 16, '#b9a88f');
      a.play('plop', { pitch: 0.7 });
      this.pop(stuck);
      k.setMood('wow', 1.6);
      await this.wait(1.1);
    }
    await talk;
    for (const x of this.of(t)) x.fig.play('cheer');
    this.confetti(mid, 5, 1, 50);
    await this.wait(0.8);
  }

  // ═════════════════════════════ who has which controller ═════════════════════════════

  private async findPads(): Promise<void> {
    const { input, audio } = this.show;
    this.dropTags();
    // (the less light there is on the sheets, the better one sees what's in front of them)
    this.hall.lights = 0.4;
    for (const t of TEAM_IDS) {
      const list = this.of(t);
      const xs = spread(list.length, side(t) * 5.2, side(t) * 11.8);
      list.forEach((a, i) => void a.go(V(xs[i], 0, BACK_Z), 0.9 + i * 0.08));
      this.signs[t].y = 8.6;
      this.signs[t].on = 1;
    }
    // (in the middle of the gap between the signs, and one name is longer than the other)
    void this.fly([(this.signs.kids.width - this.signs.adults.width) / 4, 5.1, BACK_Z - 0.4], 1.2);
    this.lens.go(PADS, 1.2);
    this.setTitle(HOLD_TEKST.controllere, input.words(HOLD_TEKST.controllereSmaa));
    await this.wait(0.7);
    this.doing = 'pads';
    this.corner.start();
    void this.explainPads();
    await this.players();
    this.doing = 'nothing';
    this.corner.stop();
    audio.play('tada');
    for (const a of this.actors) a.fig.play('clap');
    await this.say(HOLD.styrKlar, { bubble: false });
    this.corner.away();
    this.setTitle(null);
    for (const a of this.actors) a.fig.play('idle');
    await this.wait(0.6);
  }

  /** How it's done. And those with a cross and a circle on their controller are told what A and B are, as soon as we see one. */
  private async explainPads(): Promise<void> {
    const { input } = this.show;
    let told = false;
    const crosses = async () => {
      if (told || !input.crosses || this.doing !== 'pads') return;
      told = true;
      await this.talk([HOLD.styrPS], 'pads');
    };
    if (!input.connectedCount()) await this.talk([HOLD.styrIngen], 'pads');
    await this.talk([HOLD.styr1], 'pads');
    await crosses();
    await this.talk([HOLD.styr2], 'pads');
    while (this.alive && this.doing === 'pads' && !told) {
      await this.wait(0.4);
      await crosses();
    }
  }

  // ═════════════════════════════ what do you want to look like? ═════════════════════════════

  private async makeFigures(round: number, rounds: number): Promise<void> {
    const { audio: a, input } = this.show;
    const { hall } = this;
    for (const t of TEAM_IDS) this.signs[t].y = 17;
    void this.fly([0, 1.5, BACK_Z - 0.5], 1);
    if (round === 0) {
      this.lens.go(ROW, 1);
      await this.say(HOLD.lav1);
    }
    this.setTitle(HOLD_TEKST.lav, rounds > 1 ? `Omgang ${round + 1} af ${rounds}` : undefined);
    this.lens.go(MAKE, 1.2);
    hall.lights = 0.25;
    a.setIntensity(0.55, 1);

    // two from each team step forward, and the others stand where they can see
    const seats: { who: Actor; x: number; slots: Slot[]; podium: Podium }[] = [];
    for (const [j, t] of TEAM_IDS.entries()) {
      const list = this.of(t);
      const mine = list.slice(round * 2, round * 2 + 2);
      mine.forEach((who, i) => {
        const outer = (t === 'kids' ? 1 - i : i) === 1;
        const x = side(t) * (mine.length === 1 ? 6.2 : outer ? 8.85 : 3.15);
        seats.push({ who, x, slots: mine.length === 1 ? [0, 1] : [i as Slot], podium: this.podiums[j * 2 + i] });
      });
      const rest = list.filter((x) => !mine.includes(x));
      const from = mine.length === 1 ? [2.9, 9.6, 11.6, 4.4] : [5.7, 7.5, 11.8, 6.6];
      rest.forEach((x, i) => void x.go(V(side(t) * from[i % 4], 0, BACK_Z), 0.9));
    }
    for (const s of seats) {
      void s.who.go(V(s.x, 0, STAND_Z), 0.85);
      s.podium.root.position.set(s.x, -HIGH * 1.4, STAND_Z);
      s.podium.root.visible = true;
    }
    await this.wait(0.95);
    seats.forEach((s, i) => {
      const { root } = s.podium;
      a.play('swoosh-up', { pitch: 0.7 + i * 0.1, vol: 0.35, delay: i * 0.09 });
      void this.tl.tween(0.6, (v) => {
        root.position.y = -HIGH * 1.4 * (1 - v);
        s.who.root.position.y = Math.max(0, root.position.y + HIGH);
        s.who.size = SIZE + (PROUD - SIZE) * clamp(v);
      }, ease.outBack, i * 0.09).then(() => (s.podium.on = 1));
      this.room.add(s.who, s.x, s.slots, s.podium);
    });
    for (const [j, t] of TEAM_IDS.entries()) hall.lamp(j as 0 | 1, V(side(t) * 6.2, 7.5, 7), CONFIG.teams[t].color, 26);
    await this.wait(0.9);
    this.doing = 'make';
    this.room.start();
    // (half a controller that hasn't shown us its A yet: everybody presses A to begin here, too)
    if (input.connected().some((p) => !input.knows(p.index))) input.asking = (pad) => !input.knows(pad);
    if (round === 0) void this.talk([HOLD.lav2], 'make');
    await this.players();
    this.doing = 'nothing';
    input.asking = null;
    this.room.stop();
    a.play('fanfare', { vol: 0.8 });
    for (const s of seats) {
      this.confetti(s.x, HIGH + 4, 2, 40);
      s.podium.hurray();
      s.who.fig.mood('happy');
      input.rumble(s.who.team, 0.4, 0.4, 160);
    }
    if (round < rounds - 1) await this.say(HOLD.naeste, { bubble: false });
    else await this.wait(1.2);
    this.room.clear();
    this.eyes = 0;
    for (const s of seats) {
      const { root } = s.podium;
      s.podium.on = 0;
      void this.tl.tween(0.5, (v) => {
        root.position.y = -HIGH * 1.4 * v;
        s.who.root.position.y = Math.max(0, root.position.y + HIGH);
        s.who.size = PROUD + (SIZE - PROUD) * v;
      }, ease.inOutCubic, 0.1).then(() => (root.visible = false));
      s.who.fig.play('idle');
      s.who.fig.mood('neutral');
    }
    a.play('whoosh', { pitch: 0.7, vol: 0.5 });
    this.setTitle(null);
    await this.wait(0.65);
  }

  // ═════════════════════════════ say cheese ═════════════════════════════

  private async photograph(): Promise<void> {
    const { audio, input } = this.show;
    const { kurt: k } = this;
    const [kids, adults] = TEAM_IDS.map((t) => this.of(t));
    this.hall.lights = 0.55;
    this.hall.lamp(0, V(-7, 8, 10), '#ffe2bd', 30);
    this.hall.lamp(1, V(7, 8, 10), '#ffe2bd', 30);
    audio.setIntensity(0.4, 1);
    // the grown-ups on a box at the back, the children in front
    const gap = 2.75;
    const wide = (Math.max(kids.length, adults.length) * gap) / 2 + 1.4;
    // (when they'd stand right behind each other, the ones at the back stand higher)
    const up = kids.length % 2 === adults.length % 2 ? 2.7 : 2.15;
    const box = bench(Math.max(2, adults.length) * gap + 0.6, up, this.mats);
    this.hall.shadows(box);
    box.position.set(0, -up - 0.4, -0.4);
    this.view.scene.add(box);
    audio.play('swoosh-up', { vol: 0.6, pitch: 0.7 });
    void this.tl.tween(0.8, (v) => (box.position.y = (-up - 0.4) * (1 - v)), ease.outBack);
    const far = Math.max(21.5, wide / (Math.tan(THREE.MathUtils.degToRad(14)) * (16 / 9)) + 4);
    const all = shot([0, 4.8, far], [0, 3.6, 0], 30);
    // (as far out as he can be and still be in the picture)
    void this.fly([half(all, 3.4) - 1.4, 1.2, 3.4], 1.2);
    this.lens.go(all, 1.5);
    const place = (n: number, i: number) => (i - (n - 1) / 2) * gap;
    const steps = [
      ...kids.map((a, i) => this.wait(i * 0.07).then(() => a.go(V(place(kids.length, i), 0, 2.1), 1.05))),
      ...adults.map((a, i) => this.wait(0.35 + i * 0.12).then(() => a.go(V(place(adults.length, i), up, -0.4), 1, 1.6))),
    ];
    await Promise.all(steps);
    this.actors.forEach((a, i) => {
      a.facing = 0;
      a.fig.play(POSES[(i * 5) % POSES.length]);
      a.hop(5);
    });
    this.setTitle(HOLD_TEKST.foto, input.words(HOLD_TEKST.fotoSmaa));
    this.doing = 'pose';
    k.root.rotation.y = -0.5;
    await this.say(HOLD.foto, { bubble: false });
    await this.wait(this.bots ? 0.4 : 1.6);
    const count = el('div', 'tm-count');
    this.layer.appendChild(count);
    // (they fill the left of the picture. He takes what's left of it, and nobody is hidden behind him: it comes back at the prize-giving)
    const crowd = ((Math.max(kids.length, adults.length) - 1) / 2) * gap + 1.3;
    const room = Math.max(7.6, crowd / 0.61);
    const near = shot([room * 0.35, 4.5, 2.1 + room / (Math.tan(THREE.MathUtils.degToRad(14)) * (16 / 9))], [room * 0.35, 3.7, 0], 28);
    for (const n of ['3', '2', '1']) {
      count.innerHTML = `<span>${n}</span>`;
      audio.play('beep', { pitch: n === '1' ? 1.2 : 0.9 });
      // another picture – with a bit of room on the right, for some reason
      if (n === '1') {
        this.setTitle(null);
        this.lens.go(near, 0.75);
        const from = k.root.position.clone();
        audio.play('whoosh', { pitch: 1.3, vol: 0.6 });
        const w = half(near, near.pos.z - 9);
        void this.tl.tween(0.62, (v) => {
          k.root.position.lerpVectors(from, V(near.pos.x + w * 0.79, 0.45, near.pos.z - 9), v);
          k.root.rotation.set(0, -0.5 * (1 - v) - 0.22 * v, 0.2 * v);
        }, ease.inOutCubic);
        k.puppet(pose({ armL: [2.5, 0.2, 1.1], armR: [1.2, 0.2, 1] }));
        k.setMood('happy', 60);
      }
      await this.wait(0.8);
    }
    this.doing = 'nothing';
    count.innerHTML = `<span class="s">${esc(HOLD_TEKST.stille)}</span>`;
    // frozen: not a finger moves
    this.still = true;
    k.frozen = true;
    await this.wait(0.5);
    count.remove();
    const picture = takePhoto(this.show, false);
    savePhoto(picture);
    audio.play('shutter');
    const flash = el('div', 'op-flash');
    flash.style.setProperty('--k', String(0.9 * CONFIG.look.flash + 0.1));
    this.layer.appendChild(flash);
    for (const t of TEAM_IDS) input.rumble(t, 0.7, 0.7, 180);
    await this.wait(0.35);
    const card = (this.card = el('div', 'tm-photo'));
    card.append(picture, el('div', 'cap', `${esc(HOLD_TEKST.fotoTitel)} ${new Date().getFullYear()}`));
    this.layer.appendChild(card);
    this.still = false;
    k.frozen = false;
    for (const a of this.actors) a.fig.play('cheer');
    await this.wait(0.8);
    k.puppet(null);
    k.root.rotation.set(0, -0.15, 0);
    flash.remove();
    this.box = box;
    await this.say(HOLD.fotoKlar);
  }
  private box: THREE.Object3D | null = null;

  /** The floor is cleared for what comes next (the hall stays where it is). */
  private async leave(): Promise<void> {
    const { audio } = this.show;
    this.doing = 'gone';
    audio.play('whoosh', { pitch: 0.9 });
    this.card?.classList.add('out');
    this.kurt.setMood('normal');
    void this.fly([0, 0.4, 4.5], 1.1);
    this.lens.go(HELLO, 1.3);
    // (he holds still for a moment: the next scene goes on from exactly here)
    const { kurt: k, lens } = this;
    const sway = lens.sway;
    void this.tl.tween(1.3, (v) => {
      k.calm = v;
      lens.sway = sway * (1 - v);
    }, ease.inOutSine);
    // (off to each their own side; those on the box jump down behind it)
    for (const a of this.actors) void a.go(V(side(a.team) * (15 + a.index * 1.6), 0, a.team === 'kids' ? 2 : -2.4), 1.1, a.team === 'adults' ? 1 : 0);
    const { box } = this;
    if (box) void this.tl.tween(0.7, (v) => (box.position.y = -3.2 * v), ease.inCubic, 0.25);
    await this.wait(1.35);
    this.show.next();
  }

  /** Up to four players, and perhaps seven figures: everybody poses for two. */
  private strike(e: PadEvent): void {
    if (!e.team || (e.btn !== 'A' && e.btn !== 'B' && e.btn !== 'X' && e.btn !== 'Y')) return;
    const { input, audio } = this.show;
    const all = this.of(e.team);
    const alone = !input.shared(e.team) && input.padsOf(e.team).length < 2;
    for (const a of alone || all.length === 1 ? all : all.filter((x) => x.index % 2 === e.slot)) {
      const now = POSES.indexOf(a.fig.playing ?? 'star');
      a.fig.play(POSES[(now + 1 + Math.floor(Math.random() * (POSES.length - 2))) % POSES.length]);
      a.fig.mood((['happy', 'wow', 'dizzy', 'effort', 'happy'] as const)[Math.floor(Math.random() * 5)]);
      a.hop(5);
    }
    audio.play('pop', { pitch: 0.8 + Math.random() * 0.7, vol: 0.6 });
  }

  // ═════════════════════════════ stage hands ═════════════════════════════

  private of(t: TeamId): Actor[] {
    return this.actors.filter((a) => a.team === t);
  }

  /** Kurt flies somewhere, and leans into it. A new flight takes over from the old one. */
  private async fly(to: [number, number, number], secs: number, arc = 0.7): Promise<void> {
    const { root } = this.kurt;
    const id = ++this.flight;
    const from = root.position.clone();
    const goal = V(...to);
    const lean = clamp((goal.x - from.x) * -0.06, -0.4, 0.4);
    const [y, z] = [root.rotation.y, root.rotation.z];
    await this.tl.tween(secs, (v) => {
      if (id !== this.flight) return;
      const s = Math.sin(v * Math.PI);
      root.position.lerpVectors(from, goal, v);
      root.position.y += s * arc;
      root.rotation.z = z * (1 - v) + lean * s;
      root.rotation.y = y * (1 - v) - lean * 1.6 * s;
    }, ease.inOutCubic);
  }

  private addTag(who: Actor): void {
    if (this.tags.some((t) => t.who === who)) return;
    const box = el('div', 'tm-tag', `<b>${esc(who.name)}</b>`);
    box.style.setProperty('--team', CONFIG.teams[who.team].color);
    this.layer.appendChild(box);
    this.tags.push({ who, box });
  }
  private dropTags(): void {
    for (const t of this.tags) t.box.remove();
    this.tags = [];
  }

  /** Neon letters. */
  private setTitle(text: string | null, small?: string): void {
    const old = this.title;
    this.title = null;
    if (old) {
      old.classList.add('out');
      window.setTimeout(() => old.remove(), 400);
    }
    if (text === null) return;
    let n = 0;
    const words = text.split(' ').map((w) => `<span>${[...w].map((c) => `<i style="--c:${NEON[n % NEON.length]};--d:${(n++ * 0.035).toFixed(2)}s">${esc(c)}</i>`).join('')}</span>`);
    this.title = el('div', 'tm-title', `<div>${words.join(' ')}</div>${small ? `<small>${esc(small)}</small>` : ''}`);
    this.layer.appendChild(this.title);
  }

  confetti(x: number, y: number, z: number, count: number): void {
    this.bits.emit(tmp.set(x, y, z), { count, jitter: 0.5, vel: V(0, 5, 1.5), spread: 6, colors: CONFETTI, size: [0.18, 0.34], life: [1.6, 3], gravity: 8, drag: 1.4 });
  }
  private puff(at: THREE.Vector3, count: number, color: string): void {
    this.dust.emit(at, { count, jitter: 0.5, vel: V(0, 1.1, 0), spread: 2.6, colors: [color], size: [1, 2], life: [0.8, 1.7], gravity: -0.4, drag: 2, grow: 1.6 });
  }

  /** The players are at it. Resolves when they're done, or when the host says so. */
  private players(): Promise<void> {
    return new Promise((r) => {
      this.gate = () => {
        this.gate = null;
        this.show.kurt.skip();
        r();
      };
    });
  }
  finished(): void {
    this.gate?.();
  }

  /** Kurt talks while the players are busy with something. He stops if they finish first. */
  private async talk(lines: string[], what: 'pads' | 'make'): Promise<void> {
    for (const l of lines) {
      if (!this.alive || this.doing !== what) return;
      await this.show.kurt.say(l, { bubble: false });
    }
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    if (!this.lens) return;
    const { audio, input, kurt } = this.show;
    if (this.rush) this.hurry();
    const beat = audio.beats() ?? this.time * 1.9;
    this.corner.update(dt);
    this.room.update(dt);
    if (this.doing === 'pads') {
      // (the button's own name, when all of them call it the same)
      const small = this.title?.querySelector('small');
      const how = input.words(HOLD_TEKST.controllereSmaa);
      if (small && small.textContent !== how) small.textContent = how;
    }
    // those who watch don't just stand there
    this.bored -= dt;
    if (this.doing === 'make' && this.bored < 0) {
      this.bored = 1.6 + Math.random() * 2.4;
      const idle = this.actors.filter((a) => !this.room.seats.some((s) => s.who === a));
      const a = idle[Math.floor(Math.random() * idle.length)];
      if (a) a.fig.play(a.fig.playing === 'idle' || !a.fig.playing ? WATCH[Math.floor(Math.random() * WATCH.length)] : 'idle');
    }

    Actor.budget = 1;
    if (!this.still) for (const a of this.actors) a.update(dt, beat);
    // (up and down with the podium, whatever else they are doing: the host may have hurried us on while they were still walking up to it)
    for (const s of this.room.seats) s.who.root.position.y = Math.max(0, s.podium.root.position.y + HIGH);
    this.capsules = this.capsules.filter((c) => {
      if (c.update(dt)) return true;
      c.dispose();
      return false;
    });
    for (const p of this.podiums) if (p.root.visible) p.update(dt);
    for (const t of TEAM_IDS) this.signs[t].update(dt);
    const k = this.kurt;
    const look = clamp((this.eyes - k.root.position.x) / 9, -1, 1);
    k.eyeLook.x += (look - k.eyeLook.x) * (1 - Math.exp(-dt * 7));
    k.update(dt, kurt.mouth, kurt.speaking);
    this.hall.update(this.still ? 0 : dt);
    this.bits.update(dt);
    this.dust.update(dt);
    this.lens.update(this.still ? 0 : dt);
    this.view.fx.decay(dt);
    for (const t of this.tags) {
      const p = this.view.project(tmp.copy(t.who.root.position).add(V(0, 0.1, 1.2)));
      t.box.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  }

  /** (In the picture he says himself what the phone wants said.) */
  override get hasKurt(): boolean {
    return !!this.kurt && this.view.project(this.kurt.head.getWorldPosition(tmp)).visible;
  }

  onPad(e: PadEvent): void {
    if (this.doing === 'pads') this.corner.press(e);
    else if (this.doing === 'make' && e.team) this.room.press(e);
    else if (this.doing === 'pose') this.strike(e);
  }

  private hurry(): void {
    if (this.gate || this.doing === 'over' || this.doing === 'gone') {
      this.rush = false;
      return;
    }
    this.show.kurt.skip();
    this.tl.update(0.4);
  }

  next(): boolean {
    const { kurt } = this.show;
    if (this.doing === 'gone') return false;
    const twice = this.time - this.pressedAt < 0.7;
    this.pressedAt = this.time;
    if (twice && this.gate) {
      // (whatever he's still explaining)
      this.gate();
      return true;
    }
    if (twice) this.rush = true;
    // skip what he's saying, open the gate for the players, or hurry what's going on along
    if (kurt.speaking) kurt.skip();
    else if (this.gate) this.gate();
    else if (this.doing === 'over') void this.leave();
    else this.tl.update(1.5);
    return true;
  }

  exit(): void {
    const { input, audio, state } = this.show;
    // (whoever comes back here later wants to do it all over again)
    if (this.doing === 'over' || this.doing === 'gone') state.set('teams.step', 0);
    input.autoBind = true;
    input.asking = null;
    audio.setIntensity(DEFAULT_INTENSITY, 0);
    if (!this.stay) return;
    this.corner.dispose();
    leaveHall(this.stay, () => {
      for (const x of [...this.actors, ...this.capsules, ...this.podiums, ...this.spares]) x.dispose();
    });
    quality.settle();
  }
}
