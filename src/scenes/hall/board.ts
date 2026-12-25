import '../../styles/hall.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { BOARD1 } from '../../content/boards.ts';
import { LINES } from '../../content/lines.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { BTN_COLORS } from '../../engine/input.ts';
import { Kurt3D, type KurtPose } from '../../engine/kurt3d.ts';
import type { Show } from '../../engine/show.ts';
import { clamp, ease, el, esc } from '../../engine/util.ts';
import type { ArcadeView } from '../../games/arcade/view.ts';
import { resultTeams, type CellResult } from '../../games/common.ts';
import { Particles } from '../../games/race/fx.ts';
import { shot, type Shot } from '../../games/worlds/kit.ts';
import { face } from '../../ui/faces.ts';
import { BoardScene, catchUpJoker, type Cell, type Pending } from '../board.ts';
import { Lens } from '../gala/lens.ts';
import type { HallHome, Spot } from '../surprises/homes.ts';
import { Crew } from './crew.ts';
import { Frame, HallMouse, JokerCard, Tickets } from './extras.ts';
import { enterHall, leaveHall, type Stay } from './keep.ts';
import { CAB, type Machine } from './machine.ts';
import { bitePlate, goldPlate, playedPlate } from './plates.ts';
import type { GameHall } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Round 1: the board is an arcade. Five giant machines, one for each kind of
//  game, with three plates of light on each: 200, 300 and 400 points.
//
//  The team whose turn it is runs about on the floor in front of them. Whoever
//  has the controller chooses a plate, the camera flies into the machine's
//  screen, and there the game begins. When it's over we come out of the same
//  screen, the winners' heads are on the plate, and the machine gives tickets.
//
//  The hall itself is set.ts (the scenes before this one are in it as well, see
//  keep.ts), the family is crew.ts, and the small things are extras.ts.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const tmp = V();

/** Where the camera is while they choose. (The surprises count on it: see rects.) */
const BOARD = shot([0, 7, 19], [0, 5.37, -6], 36);
/** Kurt in front of five things under white sheets. */
const SHEETS = shot([0, 4.3, 20], [0, 5.1, -6], 37);
/** He begins at one end, and we follow him along to the other. */
const FIRST = shot([-3.4, 4.6, 14.5], [-5.6, 5.5, -6], 40);
const LAST = shot([3.6, 4.6, 14.5], [5.6, 5.5, -6], 40);
/** The three plates on each of them, with room for what he says underneath – and the family, when they come in. */
const PLATES = shot([0, 5.6, 17.5], [0, 3.4, -6], 36);
const FAMILY = shot([0, 3.5, 16.5], [0, 2, -6], 37);
/** Where he hovers when the scene before this one lets go of the hall (opening/fairplay.ts). */
const STOOD = V(0, 0.4, 4.5);
/** Goodbye: the sign, all the machines, and everybody dancing in front of them. */
const BYE = shot([0, 5, 25], [0, 5.2, -6], 50);

/** How big Kurt is when he's the one we're looking at, and when he only keeps an eye on them. */
const BIG = 1;
const SMALL = 0.62;
/** How much light there is before the machines are on. */
const DIM = 0.5;
const GOLD = '#ffd23f';
const REST: KurtPose = { armL: [0.35, 0, 1], armR: [0.35, 0, 1], lean: 0, roll: 0, turn: 0, nod: 0 };
const CONFETTI = ['#ffd23f', '#ff4d8d', '#3ddcff', '#4ce0a0', '#a66bff', '#ffffff'];

export class BoardHall extends BoardScene {
  level = 2;
  mode = 'game' as const;

  private stay!: Stay;
  private view!: ArcadeView;
  private hall!: GameHall;
  private lens!: Lens;
  private crew!: Crew;
  private kurt!: Kurt3D;
  /** Everything here that isn't the hall's own. */
  private readonly things = new THREE.Group();
  private readonly frame = new Frame();
  private readonly tickets = new Tickets();
  private readonly card = new JokerCard();
  private readonly bits = new Particles(700, 'confetti', 1, 60);
  private mouse: HallMouse | null = null;
  private turnEl!: HTMLElement;
  /** Covers everything: the colour one flies through on the way in and out, or the dark before the lights come on. */
  private fill!: HTMLElement;
  /** The hall can be shown without a hitch. */
  private ready: Promise<void> = Promise.resolve();

  /** The camera stays where they choose (and leans a little towards the cursor). */
  private atBoard = false;
  private lastSel = '';
  /** Everybody's there already the first time (not when they come running in). */
  private settled = false;
  /** The field we come back from: it has its number until we're out of the machine. */
  private unpaid: string | null = null;
  /** Something runs across all the plates: how much brighter this one is right now, and how golden. */
  private ripple: ((c: number, r: number) => { more: number; gold?: number }) | null = null;
  /** Kurt goes there by himself. */
  private readonly goal = V(0, 0.4, 4.5);
  private readonly speed = V();
  private size = BIG;
  private big = BIG;
  private seen = 1;
  private readonly knock = new THREE.Vector2();
  /** There's no power. */
  private dark = false;
  /** Nothing of the hall can be seen. */
  private covered = false;

  constructor(show: Show) {
    super(show, BOARD1);
  }

  // ═════════════════════════════ in, and what happens then ═════════════════════════════

  enter(): void {
    const { stage: st, kurt } = this.show;
    this.loadState();
    const back = this.takePending();
    const fresh = this.fresh && !back;
    if (back && this.used[back.key]) this.unpaid = back.key;

    this.root.classList.add('wide');
    this.fill = this.html('ha-fill');
    this.turnEl = this.html('ha-turn away');
    if (back) this.colour(back.key);

    this.stay = enterHall(this.show, { covered: fresh });
    const { view, hall } = this.stay;
    const { kept } = this.stay as Stay & { kept: boolean };
    this.view = view;
    this.hall = hall;
    this.lens = new Lens(view.cam);
    if (kept) this.lens.cut(this.asItIs());
    else {
      // nothing is drawn until everything has been made ready
      st.view = null;
      if (!back) this.fill.classList.add('dark');
      this.cover(1);
    }
    // the last scene goes straight over into this one, and nobody may notice
    const on = kept && fresh;
    this.build(on);
    kurt.setLook('none');

    this.ready = this.prepare(on);
    if (back) {
      this.fromInside(back);
      void this.run(async () => {
        await this.ready;
        await this.backFromGame(back);
      });
      return;
    }
    void this.run(async () => {
      if (fresh) {
        await this.opening(on);
        await catchUpJoker(this, this.show);
        kurt.hide();
        this.markIntroDone();
      } else {
        this.settle();
        this.music(0.6);
        await this.ready;
        void this.tl.tween(0.7, (v) => this.cover(1 - v), ease.inOutSine);
        if (this.testing) {
          await this.wait(0.8);
          await this.surpriseThem();
        }
      }
      this.startTurn();
    });
  }

  private build(on: boolean): void {
    const { hall, view, things, show } = this;
    const lit = (o: THREE.Object3D) => hall.shadows(o);
    this.kurt = new Kurt3D();
    const { root } = this.kurt;
    root.visible = true;
    lit(root);
    if (on) {
      // (where he was when the last scene stopped, lying just as still)
      root.position.copy(STOOD);
      this.kurt.calm = 1;
      this.lens.sway = 0;
    } else root.position.set(-19, 4, 6);
    this.crew = new Crew(show.state, lit);
    this.crew.visible = false;
    things.add(root, this.crew.root, this.frame.mesh, this.tickets.root, this.card.root, this.bits.points);
    view.scene.add(things);
    view.beforeRender = (cam) => this.bits.setScale(view.pixelHeight, cam.fov);
    // the films are about them
    const heads = (t: TeamId) => CONFIG.teams[t].members.map((_, index) => face(show, { team: t, index }));
    const cast = { kids: heads('kids'), adults: heads('adults') };
    for (const m of hall.machines) m.cast = cast;
    for (const key of Object.keys(this.used)) this.pay(key, false);
    this.moveIn();
  }

  /** The shaders, and one picture behind the curtain (that's when everything is sent to the graphics card). */
  private async prepare(on: boolean): Promise<void> {
    const { stage: st } = this.show;
    // (while the last scene's picture is still there, they're made one by one)
    while (this.crew.grow()) if (on) await this.wait(0.12);
    this.update(0);
    await st.prepare(this.view.scene, this.view.cam);
    if (!this.alive) return;
    st.view = this.view;
    if (!on) await this.wait(0.1);
  }

  /** What the camera sees right now, whoever put it there. */
  private asItIs(): Shot {
    const { cam } = this.view;
    const at = cam.position.clone();
    return { pos: at, look: cam.getWorldDirection(V()).multiplyScalar(26).add(at), fov: cam.fov };
  }

  /** 1 = nothing can be seen but one colour, also outside the 16:9 picture. */
  private cover(k: number): void {
    this.covered = k > 0.5;
    this.fill.style.opacity = k.toFixed(3);
    this.show.stage.bars(k);
  }
  private colour(key: string): void {
    this.fill.classList.remove('dark');
    this.fill.style.setProperty('--cat', this.cellOf(key).cat.color);
  }

  /** Everybody and everything is where it is while they choose. */
  private settle(): void {
    this.crew.visible = true;
    this.crew.scatter(true);
    this.lens.cut(shot([0, 7.2, 21], [0, 5.5, -6], 37), BOARD, 1.6, ease.outCubic);
    this.atBoard = true;
    this.size = this.big = SMALL;
    this.goal.set(this.crew.free, 0.12, 2.9);
    this.kurt.root.position.copy(this.goal);
  }

  private music(secs: number): void {
    const a = this.show.audio;
    a.setMusic('tivoli', secs);
    a.setIntensity(this.heat, secs * 2);
  }
  /** Every field that's been played adds a little to the music. */
  private get heat(): number {
    return 0.3 + (0.6 * Object.keys(this.used).length) / (this.cols * this.rows);
  }

  // ═════════════════════════════ the first time ═════════════════════════════

  private async opening(on: boolean): Promise<void> {
    const { hall, lens, kurt } = this;
    const { audio: a } = this.show;
    a.setMusic('tivoli', 1.4);
    a.setIntensity(0.15, 1);
    if (on) lens.go(SHEETS, 2.6, ease.inOutSine);
    else {
      hall.lit = 0;
      await this.ready;
      lens.cut(shot([0, 4.1, 23.5], [0, 4.9, -6], 37), SHEETS, 5, ease.outQuad);
      void this.tl.tween(1.4, (v) => this.cover(1 - v), ease.inOutSine);
    }
    hall.lights = DIM;
    this.size = BIG;
    // (so high up that his words don't cover him)
    this.goal.set(-2.7, 1.9, 5.2);
    a.play('swoosh-up', { pitch: 0.8, vol: 0.4 });
    const title = this.html('ha-title', 'RUNDE 1');
    a.play('sparkle', { delay: 0.2, vol: 0.7 });
    void this.wait(1.2).then(() => kurt.wave(2));
    await this.say(LINES.b1intro1);
    title.classList.add('out');
    void this.wait(0.8).then(() => title.remove());
    await this.unveil();

    lens.go(PLATES, 1.5, ease.inOutCubic);
    this.goal.set(-7.1, 0.12, 2.9);
    this.size = SMALL;
    // the more points …
    const talk = this.say(LINES.b1intro2);
    await this.wait(2);
    for (let r = 0; r < this.rows; r++) {
      let k = 0;
      this.ripple = (_c, row) => ({ more: row === r ? 0.75 * k : -0.25 * Math.max(k, r ? 1 : 0) });
      a.play('bell', { pitch: 0.84 + r * 0.17, vol: 0.55 });
      await this.tl.tween(0.75, (v) => (k = Math.sin(v * Math.PI) ** 0.7), ease.linear);
    }
    this.ripple = null;
    await talk;

    await this.ready;
    lens.go(FAMILY, 1.3, ease.inOutCubic);
    this.crew.visible = true;
    this.crew.arrive();
    this.settled = true;
    a.play('cheer', { vol: 0.35 });
    await this.say(LINES.b1intro3);

    // somewhere …
    lens.go(BOARD, 1.2, ease.inOutCubic);
    kurt.setMood('brave', 3);
    const hint = this.say(LINES.b1intro4);
    await this.wait(0.9);
    this.atBoard = true;
    a.play('sparkle');
    let x = -1;
    this.ripple = (c, r) => {
      const near = clamp(1 - Math.abs(c + (r - 1) * 0.4 - x) / 1.3);
      return { more: near * 0.5, gold: near };
    };
    await this.tl.tween(2.1, (v) => (x = -1.6 + v * (this.cols + 2.2)), ease.inOutSine);
    this.ripple = null;
    await hint;
  }

  /** From one end to the other: off with the sheets, and on with the machines. */
  private async unveil(): Promise<void> {
    const { hall, lens, kurt } = this;
    const { audio: a } = this.show;
    const list = hall.machines;
    const pose = (p: Partial<KurtPose>): void => {
      kurt.puppet({ ...REST, ...p });
      kurt.poseSpeed = 13;
    };
    /** In front of a machine, at the edge that's nearest to the next one. */
    const beside = (m: Machine): THREE.Vector3 => m.point(2.5, 0, 3.1).setY(2.2);
    this.goal.copy(beside(list[0]));
    lens.go(FIRST, 1.2, ease.inOutCubic);
    await this.wait(0.75);
    let talk: Promise<void> | null = null;
    for (const m of list) {
      const last = m.index === list.length - 1;
      this.goal.copy(beside(m));
      if (m.index === 1) lens.go(LAST, 1.05 * (list.length - 1), ease.inOutSine);
      await this.wait(m.index ? 0.42 : 0.2);
      // he takes hold of it …
      pose({ armL: [0.4, 1.9, 1.5], armR: [0.4, 1.7, 1.2], lean: 0.1, turn: 0.55 });
      if (last) a.play('drumroll', { vol: 0.5 });
      await this.wait(last ? 0.75 : 0.24);
      // … and off it goes
      pose({ armL: [1.2, 2.9, 1.7], armR: [1.5, 2.2, 1.1], lean: -0.2, roll: -0.12, turn: 0.2 });
      a.play('whoosh', { pitch: 0.8 + m.index * 0.05, vol: 0.9 });
      a.play('paper', { pitch: 0.55, vol: 0.8 });
      a.play('poweron', { delay: 0.55, pitch: 0.9 + m.index * 0.06, vol: 0.55 });
      void hall.unveil(m.index);
      hall.lights = DIM + (1 - DIM) * ((m.index + 1) / list.length);
      a.setIntensity(0.2 + (0.2 * (m.index + 1)) / list.length, 0.8);
      if (m.index === 0) {
        await this.wait(0.9);
        kurt.setMood('wow', 1);
        talk = this.say(LINES.b1games);
        talk.catch(() => {});
      } else await this.wait(0.36);
    }
    kurt.puppet(null);
    kurt.setMood('happy', 2.4);
    a.play('tada', { delay: 0.5, vol: 0.8 });
    this.burst(V(0, 9.5, -2), 160, 9);
    await this.wait(1.1);
    await talk;
  }

  // ═════════════════════════════ every turn ═════════════════════════════

  protected onTurn(): void {
    const t = this.turn;
    const team = CONFIG.teams[t];
    const { state, input } = this.show;
    this.turnEl.style.setProperty('--team', team.color);
    this.turnEl.innerHTML = `<b>${team.emoji} ${esc(team.name.toUpperCase())}S TUR</b>
      <div class="turn-row"><span>🎮 ${esc(state.holderName(t))} vælger med ✛ og
      <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(input.label(t, 'A'))}</span></span>${this.hints()}</div>`;
    this.turnEl.classList.remove('away');
    // (long names, or everything at once: it still has to fit in between the two scores)
    this.turnEl.style.scale = String(Math.min(1, 900 / this.turnEl.offsetWidth));
    this.frame.color.set(this.joker ? GOLD : team.color);
    this.card.on = this.joker;
    this.lastSel = '';
    this.atBoard = true;
    this.music(1);
  }

  /** The cursor is somewhere else (or gone: ''). */
  private select(key: string): void {
    const before = this.lastSel;
    this.lastSel = key;
    this.frame.on = !!key;
    if (!key) return;
    const { c, r } = this.cellOf(key);
    const m = this.hall.machines[c];
    this.frame.put(m, r);
    // (from the hand of the one who plays it)
    this.card.hand(tmp.set(this.turn === 'kids' ? -7 : 7, 7.5, 9));
    this.card.put(m, r);
    this.crew.visible = true;
    this.crew.choose(this.turn, m, r, this.cols, !this.settled);
    this.settled = true;
    if (before) this.crew.nudge(this.turn);
  }

  protected async openCell(cell: Cell): Promise<void> {
    const { audio: a } = this.show;
    const m = this.hall.machines[cell.c];
    this.turnEl.classList.add('away');
    this.colour(cell.key);
    this.atBoard = false;
    a.play('swoosh-up', { pitch: 1.1 });
    a.play('boot', { vol: 0.35, pitch: 1.3, delay: 0.1 });
    for (const r of this.crew.of(this.turn)) r.play('cheer', 2, null, 'happy');
    void this.tl.tween(0.45, (v) => this.alone(cell.c, v), ease.outQuad);
    // over their heads and into the screen
    this.lens.go(this.inside(m), 1.2, ease.inCubic);
    void this.tl.tween(0.6, (v) => (m.fill = v), ease.inOutSine, 0.52);
    await this.wait(0.98);
    a.play('whoosh', { vol: 0.7 });
    await this.tl.tween(0.24, (v) => this.cover(v), ease.linear);
  }

  /**
   * It's about this machine: the others hold back (0 = all alike … 1 = quite). Otherwise four machines full of
   * neon rush past in under a second, and that's as hard on the eyes as a light that flashes.
   */
  private alone(c: number, k: number): void {
    this.hall.machines.forEach((m, i) => (m.dim = i === c ? 1 : 1 - 0.78 * k));
  }

  /** So near the screen that there's nothing else. */
  private inside(m: Machine): Shot {
    const s = CAB.screen;
    return { pos: m.point(0, s.y + 0.03, s.z + 3.2), look: m.point(0, s.y, s.z), fov: 36 };
  }
  /** Those who won, in front of the machine they won on. */
  private before(m: Machine): Shot {
    return { pos: m.point(0, 5.6, 16), look: m.point(0, 1.35, 0), fov: 40 };
  }

  /** We come back from a game: the picture begins in the machine's screen, where it went in. */
  private fromInside(p: Pending): void {
    const { c } = this.cellOf(p.key);
    const m = this.hall.machines[c];
    m.fill = 1;
    this.alone(c, 1);
    this.cover(1);
    this.lens.cut(this.inside(m));
    this.settled = true;
    this.music(0.8);
    this.size = this.big = SMALL;
  }

  protected async closeCell(cell: Cell, result: CellResult | undefined): Promise<void> {
    const { audio: a } = this.show;
    const { hall, crew, lens, kurt } = this;
    const m = hall.machines[cell.c];
    const plate = m.plates[cell.r];
    const teams = result ? resultTeams(result) : [];
    crew.visible = true;
    crew.celebrate(m, this.winnersOf(cell.key), teams);
    this.goal.copy(m.point(crew.edge * 1.0, 0.5, 3.4));
    kurt.root.position.copy(this.goal);
    this.speed.set(0, 0, 0);
    if (teams.length) kurt.setMood('happy', 5);
    a.play('whoosh', { pitch: 0.8 });
    void this.tl.tween(0.42, (v) => this.cover(1 - v), ease.inOutSine);
    void this.tl.tween(0.85, (v) => (m.fill = 1 - v), ease.inOutSine);
    if (!result) {
      // it wasn't finished: out again, and that's that
      this.unpaid = null;
      crew.scatter();
      void this.tl.tween(1.1, (v) => this.alone(cell.c, 1 - v), ease.inOutSine);
      lens.go(BOARD, 1.3, ease.inOutCubic);
      await this.wait(1.2);
      this.atBoard = true;
      return;
    }
    lens.go(this.before(m), 1.15, ease.outCubic);
    await this.wait(0.95);

    // the plate turns round, and there they are
    a.play('swoosh-up', { pitch: 1.4, vol: 0.5 });
    this.flip(m, cell.r, () => this.pay(cell.key, true));
    await this.wait(0.45);
    a.play('stamp', { vol: 0.7 });
    if (teams.length) {
      a.play('cheer', { vol: 0.5 });
      this.burst(m.point(0, 6.9, 2.4, tmp), 90, 5);
      for (let i = 0; i < 6; i++) a.play('coin', { delay: 0.12 + i * 0.13, pitch: 1 + i * 0.05, vol: 0.35 });
    }
    await this.wait(teams.length ? 1.75 : 0.7);
    plate.out = 0;
    crew.scatter();
    void this.tl.tween(1.1, (v) => this.alone(cell.c, 1 - v), ease.inOutSine);
    lens.go(BOARD, 1.1, ease.inOutCubic);
    await this.wait(0.85);
    this.atBoard = true;
  }

  /** The heads of those who won it, instead of the number – and their tickets. `now`: we're looking at it. */
  private pay(key: string, now: boolean): void {
    if (key === this.unpaid && !now) return;
    if (now) this.unpaid = null;
    const { c, r } = this.cellOf(key);
    const m = this.hall.machines[c];
    const res = this.used[key];
    if (!m || !res) return;
    const teams = resultTeams(res);
    playedPlate(m.plates[r], teams, this.winnersOf(key).map((w) => ({ color: CONFIG.teams[w.team].color, pic: face(this.show, w) })));
    if (this.show.state.get<string>('board1.bite', '') === key) bitePlate(m.plates[r]);
    this.tickets.add(m, r, teams, now);
  }

  /** Once round, and it's another picture that comes up. */
  private flip(m: Machine, r: number, change: () => void): void {
    const p = m.plates[r];
    p.out = 3.2;
    let changed = false;
    void this.tl.tween(0.75, (v) => {
      p.root.rotation.x = v * Math.PI * 2;
      if (v > 0.5 && !changed) {
        changed = true;
        change();
      }
      if (v >= 1) {
        p.root.rotation.x = 0;
        p.out = 1;
      }
    }, ease.inOutCubic, 0.12);
  }

  protected async revealDouble(): Promise<void> {
    const cell = this.cell(this.cur.c, this.cur.r);
    const m = this.hall.machines[cell.c];
    this.frame.color.set(GOLD);
    this.flip(m, cell.r, () => goldPlate(m.plates[cell.r], cell.value));
    this.hall.lamp(0, m.point(0, 8, 6.4, tmp), GOLD, 44, true);
    for (const r of this.crew.of(this.turn)) r.play('jump', 4, 0, 'star');
    this.kurt.setMood('wow', 3);
    await this.wait(0.75);
    await super.revealDouble();
  }

  protected async outro(): Promise<void> {
    const { audio: a } = this.show;
    const { hall, lens, crew, kurt } = this;
    this.turnEl.classList.add('away');
    this.frame.on = false;
    this.card.on = false;
    this.atBoard = false;
    lens.go(BYE, 3, ease.inOutSine);
    crew.party();
    this.goal.set(0, 0.7, 2.4);
    this.size = 0.8;
    for (const m of hall.machines) {
      m.finished = true;
      a.play('bell', { pitch: 0.8 + m.index * 0.1, vol: 0.5 });
      await this.wait(0.28);
    }
    a.setIntensity(0.5, 2);
    a.play('tada', { vol: 0.8 });
    this.burst(V(0, 13, -1), 240, 11);
    this.show.stage.fx.rain(110);
    kurt.setMood('happy', 3);
    await this.say(this.allUsed ? LINES.b1outro : LINES.b1short);
  }

  // ═════════════════════════════ what the surprises borrow ═════════════════════════════

  protected home(): HallHome {
    const { stage: st, kurt } = this.show;
    const { machines } = this.hall;
    this.atBoard = true;
    this.turnEl.classList.add('away');
    return {
      hide: (on) => {
        st.setMode(on ? 'off' : this.mode);
        this.dim(false);
        if (on) return;
        st.view = this.view;
        for (const m of machines) for (const p of m.plates) p.root.visible = true;
        this.power(true);
        kurt.setLook('none');
        this.music(0.4);
        this.moveIn();
      },
      rects: () => this.rects(),
      used: (s) => !!this.used[`${s.col}-${s.row - 1}`],
      dim: (on) => this.dim(on),
      bite: (s) => {
        this.show.state.set('board1.bite', `${s.col}-${s.row - 1}`);
        this.moveIn();
      },
      fields: (on) => {
        for (const m of machines) for (const p of m.plates) p.root.visible = on;
      },
      face: (s) => {
        const from = machines[s.col].plates[s.row - 1].canvas;
        const copy = el('canvas');
        copy.width = from.width;
        copy.height = from.height;
        copy.getContext('2d')!.drawImage(from, 0, 0);
        const tile = el('div', 'ha-tile');
        tile.style.setProperty('--cat', machines[s.col].cat.color);
        tile.appendChild(copy);
        return tile;
      },
      jolt: (x, y) => void this.knock.set(x, y),
      power: (on) => this.power(on),
    };
  }

  /** Where the names and the plates are in the picture, when the camera is where it is while they choose. */
  private rects(): Spot[] {
    const { stage: st } = this.show;
    const cam = new THREE.PerspectiveCamera(BOARD.fov, window.innerWidth / window.innerHeight, 0.1, 600);
    cam.position.copy(BOARD.pos);
    cam.lookAt(BOARD.look);
    this.widen(cam);
    cam.updateMatrixWorld();
    const spot = (m: Machine, y: number, z: number, w: number, h: number, row: number): Spot => {
      const pts = [[-w, -h], [w, -h], [w, h], [-w, h]].map(([x, q]) => st.project(m.point(x / 2, y + q / 2, z, tmp), cam));
      const [x0, x1] = [Math.min(...pts.map((p) => p.x)), Math.max(...pts.map((p) => p.x))];
      const [y0, y1] = [Math.min(...pts.map((p) => p.y)), Math.max(...pts.map((p) => p.y))];
      return { x: x0, y: y0, w: x1 - x0, h: y1 - y0, row, col: m.index };
    };
    return this.hall.machines.flatMap((m) => [
      spot(m, CAB.sign.y, CAB.sign.z, CAB.sign.w, CAB.sign.h, 0),
      ...m.plates.map((p, r) => spot(m, p.root.position.y, CAB.plate.out, CAB.plate.w, CAB.plate.h, r + 1)),
    ]);
  }

  /** Everything behind whatever is in front is dark and out of focus. */
  private dim(on: boolean): void {
    const s = this.show.stage.renderer.domElement.style;
    s.transition = 'filter .5s';
    s.filter = on ? 'blur(7px) brightness(.4)' : '';
  }

  /** One machine after the other goes out (or comes on again). */
  private power(on: boolean): void {
    this.dark = !on;
    // (not all the way down: there'd be nothing to see in the light of a torch)
    this.hall.lights = on ? 1 : 0.7;
    this.hall.machines.forEach((m, i) => void this.wait(i * 0.09).then(() => (m.on = on)));
  }

  /** What the surprises have left behind: the mouse from the power cut, and the mark of a bite. */
  private moveIn(): void {
    const { state } = this.show;
    const bitten = state.get<string>('board1.bite', '');
    if (bitten) {
      const { c, r } = this.cellOf(bitten);
      const plate = this.hall.machines[c]?.plates[r];
      if (plate) bitePlate(plate);
    }
    if (this.mouse || !state.get<boolean>('board1.mouse', false)) return;
    // it lives between their feet
    const places = this.hall.machines.flatMap((m) => [m.point(-1.5, 0, 2.6), m.point(1.6, 0, 3.4)]);
    this.mouse = new HallMouse(places);
    this.things.add(this.mouse.root);
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    super.update(dt);
    if (!this.lens) return;
    const { audio, kurt } = this.show;
    const key = this.phase === 'board' ? `${this.cur.c}-${this.cur.r}` : this.phase === 'opening' ? this.lastSel : '';
    if (key !== this.lastSel) this.select(key);
    this.shine(key);
    this.crew.update(dt, audio.beats() ?? this.time * 2.1);
    this.flyKurt(dt);
    this.kurt.update(dt, kurt.guest ? 0 : kurt.mouth, kurt.speaking && !kurt.guest);
    this.frame.update(dt);
    this.tickets.update(dt);
    this.card.update(dt);
    this.mouse?.update(dt);
    this.bits.update(dt);
    this.hall.update(dt);
    this.film(dt);
    this.view.fx.decay(dt);
  }

  private film(dt: number): void {
    const { lens, view, knock } = this;
    if (this.atBoard) {
      lens.follow((s) => {
        // (it leans a little to where the cursor is)
        const k = this.phase === 'board' && this.cols > 1 ? (this.cur.c / (this.cols - 1)) * 2 - 1 : 0;
        s.pos.copy(BOARD.pos).setX(k * 0.6);
        s.look.copy(BOARD.look).setX(k * 0.35);
        s.fov = BOARD.fov;
      }, 3.4);
    }
    lens.sway += ((this.phase === 'surprise' ? 0 : 0.03) - lens.sway) * (1 - Math.exp(-dt * 1.5));
    lens.update(dt);
    if (knock.x || knock.y) {
      // (pixels at the machines)
      view.cam.translateX(-knock.x / 66);
      view.cam.translateY(knock.y / 66);
    }
    this.widen(view.cam);
  }

  /** A window that's narrower than 16:9 shows just as much of the hall from side to side, and more above and below. */
  private widen(cam: THREE.PerspectiveCamera): void {
    // (the camera itself isn't told how wide the window is until it draws its first picture)
    const wide = (16 / 9) * (window.innerHeight / window.innerWidth);
    if (wide < 1.004) return;
    cam.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(cam.fov) / 2) * wide));
    cam.updateProjectionMatrix();
  }

  /** How bright each plate is. The one they point at comes forward; the others wait. */
  private shine(sel: string): void {
    const { hall } = this;
    const team = CONFIG.teams[this.turn].color;
    for (const m of hall.machines) {
      m.plates.forEach((p, r) => {
        const key = `${m.index}-${r}`;
        const used = !!this.used[key] && key !== this.unpaid;
        const on = key === sel;
        const extra = this.ripple?.(m.index, r);
        p.glow = (used ? 0.8 : on ? 1.25 : sel ? 0.86 : 1) + (extra?.more ?? 0);
        if (this.phase !== 'closing' && this.phase !== 'opening') p.out = on ? 1 : 0;
        if (used) p.edge.set('#3a3358');
        else p.edge.copy(m.color).multiplyScalar(on ? 0.4 : 1.1);
        if (extra?.gold) p.edge.lerp(GOLDEN, extra.gold);
      });
    }
    if (!sel) {
      if (this.phase === 'opening') return;
      const power = this.dark ? 16 : 30;
      hall.lamp(0, tmp.set(-6, 9, 9), '#ffe2bd', power, true);
      hall.lamp(1, tmp.set(6, 9, 9), '#ffe2bd', power, true);
      return;
    }
    if (this.phase === 'opening') return;
    // (so high up that they're reflected in the screens, which don't show it, and not in the plates)
    const m = hall.machines[this.cellOf(sel).c];
    hall.lamp(0, m.point(0, 8, 6.4, tmp), team, 34, true);
    hall.lamp(1, tmp.set(m.root.position.x * 0.6, 9, 8), '#ffe8cf', 34, true);
  }

  /** He floats to where he's needed, and leans into it. */
  private flyKurt(dt: number): void {
    const { root } = this.kurt;
    const { goal, speed, crew } = this;
    this.kurt.calm *= Math.exp(-dt * 1.4);
    if (this.phase === 'board' || this.phase === 'surprise') goal.set(crew.free, 0.12, 2.9);
    let left = Math.min(dt, 0.1);
    while (left > 0) {
      const h = Math.min(left, 1 / 90);
      left -= h;
      // a spring that doesn't swing
      const w = 3.6;
      tmp.copy(goal).sub(root.position).multiplyScalar(w * w).addScaledVector(speed, -2 * w);
      speed.addScaledVector(tmp, h);
      root.position.addScaledVector(speed, h);
    }
    this.big += (this.size - this.big) * (1 - Math.exp(-dt * 3));
    // (Somebody else may be playing him: flat with a bite taken out of him, or as two eyes in the dark. Then
    // this one is nearly nothing – not hidden, because every shader would have to be made anew without his two lamps.)
    this.seen += ((this.show.kurt.look === 'none' && !this.dark ? 1 : 0) - this.seen) * (1 - Math.exp(-dt * 12));
    root.scale.setScalar(Math.max(0.001, this.big * this.seen));
    root.rotation.z = clamp(speed.x * -0.045, -0.35, 0.35);
    const facing = clamp(root.position.x * -0.045, -0.5, 0.5) + clamp(speed.x * 0.05, -0.6, 0.6);
    root.rotation.y += (facing - root.rotation.y) * (1 - Math.exp(-dt * 6));
    // he watches what they point at
    const m = this.lastSel ? this.hall.machines[this.cellOf(this.lastSel).c] : null;
    const look = m && !this.show.kurt.speaking ? clamp((m.root.position.x - root.position.x) / 9, -1, 1) : 0;
    this.kurt.eyeLook.x += (look - this.kurt.eyeLook.x) * (1 - Math.exp(-dt * 6));
  }

  private burst(at: THREE.Vector3, count: number, wide: number): void {
    this.bits.emit(at, { count, jitter: wide * 0.25, vel: V(0, 3.4, 1.4), spread: wide * 0.62, colors: CONFETTI, size: [0.12, 0.24], life: [1.6, 3], gravity: 6, drag: 1.3 });
  }

  override get hasKurt(): boolean {
    return this.seen > 0.5 && !this.covered && this.phase !== 'surprise';
  }
  /** (The host's phone asks him something: he's here, so he answers himself.) */
  override letKurtSay(line: string): boolean {
    if (this.phase !== 'board' || this.seen < 0.5) return false;
    void this.run(() => this.say(line, { bubble: false }));
    return true;
  }

  // ═════════════════════════════ and out ═════════════════════════════

  exit(): void {
    super.exit();
    const { audio, stage: st } = this.show;
    audio.setIntensity(DEFAULT_INTENSITY, 0);
    const s = st.renderer.domElement.style;
    s.filter = s.transition = '';
    if (!this.stay) return;
    for (const m of this.hall.machines) {
      m.fill = 0;
      m.finished = false;
    }
    this.kurt.puppet(null);
    leaveHall(this.stay, () => {
      this.crew.dispose();
      this.frame.dispose();
      this.tickets.dispose();
      this.card.dispose();
      this.mouse?.dispose();
      this.bits.points.geometry.dispose();
      this.bits.points.material.dispose();
    });
    quality.settle();
  }
}
const GOLDEN = new THREE.Color(GOLD).multiplyScalar(2);
