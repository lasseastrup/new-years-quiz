import '../../styles/arcade.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { ARKADE } from '../../content/spil/arkade.ts';
import type { Why } from '../../engine/album.ts';
import { DEFAULT_INTENSITY, type SfxName, type TrackName } from '../../engine/audio.ts';
import { SLOTS, type Btn, type PadEvent, type Slot } from '../../engine/input.ts';
import { Scene } from '../../engine/scene.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS, otherTeam, type Member } from '../../engine/state.ts';
import { clamp, ease, el, esc, pick } from '../../engine/util.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { Figure } from '../../figures/figure.ts';
import type { Look } from '../../figures/looks.ts';
import { initialOf } from '../../figures/portrait.ts';
import { STOPS, type SceneHostInfo } from '../../remote/protocol.ts';
import { face } from '../../ui/faces.ts';
import { VersusCard, type CardOpts, type HowTo } from '../../ui/versus-card.ts';
import { finishGame, pointsFor, type GameCell } from '../common.ts';
import { Particles } from '../race/fx.ts';
import { Booms, type BoomOpts } from './boom.ts';
import { Flights } from './flight.ts';
import { DRESS, GENS, LAST_GEN, type StyleName } from './gens.ts';
import { Hall, type HallOpts } from './hall.ts';
import { LedFloor, type LedOpts } from './led.ts';
import { Paparazzi, type Shoot, type Subject } from './paparazzi.ts';
import { Podium } from './podium.ts';
import { SoftGround, type SoftOpts } from './soft.ts';
import { nextTwist, type Twist } from './twists.ts';
import { ArcadeView } from './view.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What all the games on the boards have in common: the card with the players,
//  the countdown, scores and clock, Kurt's comments, the graphics that get a
//  generation newer while you play (round 1), the kurvebolde, and the
//  celebration. A game only adds its own world and rules – see pong.ts for a
//  complete one. Round 2's big games build on top of this in big/big.ts.
//
//  Screen directions: x to the right, z towards the viewer. The kids play on
//  the left, the parents on the right.
// ─────────────────────────────────────────────────────────────────────────────

export type ArcadePhase = 'card' | 'ready' | 'play' | 'won' | 'outro';

export interface Player {
  team: TeamId;
  slot: Slot;
  /** 0 = the kids' first, 1 = the parents' first, 2 = the kids' second, 3 = the parents' second. */
  index: number;
  member: Member;
  name: string;
  color: string;
  fig: Figure;
  bot: boolean;
  /** This frame's stick: x to the right, y downwards (−1 … 1), and the buttons held. */
  move: { x: number; y: number };
  a: boolean;
  b: boolean;
  /** The name over the figure's head. Place it with `tagAt` (hidden otherwise). */
  tag: HTMLElement;
}

/** A name on the screen: where it wants to be, and how far up it had to move for the others. */
interface TagSpot {
  x: number;
  y: number;
  /** Where it's going to be, and how much it has moved so far. */
  at: number;
  up: number;
  /** 0 = in front of all the others. */
  rank: number;
  wide: number;
  tall: number;
  text: string;
}

export interface ArcadeSpec {
  title: string;
  icon: string;
  /** This field's variant, in a few words. */
  sub: string;
  perTeam: 1 | 2;
  howTo: HowTo[];
  /** The rules, spoken the first time this kind of game is played. */
  rules: string[];
  /** Said instead when the kind has been played before: what's special about this field. */
  variant: string;
  /** Playing time (0 = until somebody has won). */
  seconds: number;
}

/** How the camera sees the field: straight on, tilted `pitch` degrees down from the horizon. */
export interface Framing {
  /** Half the field that must be visible, in x and z. */
  hx: number;
  hz: number;
  pitch: number;
  fov: number;
  /** Height of the plane that is framed (default 0). */
  y?: number;
  /** Where the far edge ends on the screen (1 = the top; default just under the scoreboard). */
  top?: number;
}

const DEG = Math.PI / 180;
/** The longest a sudden death may take (seconds). After that they're equally good. */
const SUDDEN_MAX = 120;
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

export abstract class ArcadeGame extends Scene {
  level = 3;
  mode = 'game' as const;
  showScores = false;

  // ── for the games ──
  protected phase: ArcadePhase = 'card';
  protected players: Player[] = [];
  readonly score: Record<TeamId, number> = { kids: 0, adults: 0 };
  /** Seconds played, and left (Infinity without a clock). */
  protected played = 0;
  protected left = Infinity;
  protected readonly bots: boolean;
  /** 0–2: how wild this field is (the cheapest, the middle one and the dearest). */
  protected readonly row: number;
  /** Twists that would ruin this game. */
  readonly noTwists: string[] = [];
  /** Left and right mean something in this game that the mirror twist would spoil. */
  readonly fixedSides: boolean = false;
  /** The game follows the music: its time can't be bent. */
  readonly onBeat: boolean = false;
  /** A tune of its own, in place of the one that belongs to the graphics. */
  protected readonly music: TrackName | null = null;
  /** Round 1: the graphics get a generation newer while they play. */
  protected readonly ages: boolean = true;
  /** The game moves the cameras itself (the base leaves them alone while playing). */
  protected ownCamera = false;
  /** A part of the evening itself, not a field on a board: no points are paid out here. */
  protected readonly event: boolean = false;
  /** It takes place in the evening's own winter night instead of a world of its own. */
  protected readonly night: boolean = false;
  /** It begins with a scene of its own (see `opening`): then the world is built at once, in full view. */
  protected readonly opens: boolean = false;
  /** What the countdown ends with: 3 – 2 – 1 … */
  protected readonly goWord: string = 'SPIL!';
  protected spec!: ArcadeSpec;

  // ── for the twists ──
  view!: ArcadeView;
  /** Text and overlays above the picture. */
  layer!: HTMLElement;
  /** The show (public, for the twists). */
  readonly show2D: Show;
  twistSpeed = 1;
  swapped = false;
  reversed = false;
  dvd = { x: 0.5, y: 0.5, vx: 0, vy: 0, hit: false, aim: false };
  adsLeft = 0;
  peek: HTMLElement | null = null;

  protected card!: VersusCard;
  protected glow!: Particles;
  protected bits!: Particles;
  protected smoke!: Particles;
  /** The arcade around the game, and its light floor (made with makeHall and makeFloor). */
  protected hall: Hall | null = null;
  protected floor: LedFloor | null = null;
  /** … or its ground of snow or cream (made with makeSoft). */
  protected soft: SoftGround | null = null;
  /** The music's beat: 1 on the beat, fading to 0 before the next. */
  protected beat = 0;
  private booms!: Booms;
  private flights!: Flights;
  private glassT = 0;
  private podium: Podium | null = null;
  /** Takes pictures of the best moments, in secret (they turn up at the prize-giving). */
  protected paparazzi!: Paparazzi;
  private hud!: { bar: HTMLElement; score: Record<TeamId, HTMLElement>; clock: HTMLElement; gen: HTMLElement; news: HTMLElement; msg: HTMLElement; caption: HTMLElement };
  private msgT = 0;
  private captionT = 0;
  private sayCool = 2;
  private stopArmed = 0;
  private slowT = 0;
  private slowK = 1;
  private hold = 0;
  private shakeAmt = 0;
  private kick = new THREE.Vector3();
  /** The camera leans this way (a game may let it follow the action a little). */
  protected readonly drift = new THREE.Vector3();
  private warned = 0;
  private readyNag = 0;
  private scripts = 0;
  protected gen = 0;
  protected style: StyleName = 'ultra';
  private sweeping = false;
  private eventAt: number[] = [];
  private twist: { def: Twist; t: number; k: number; ending: boolean } | null = null;
  private lastTwist = '';
  private readonly home = { pos: new THREE.Vector3(0, 20, 20), look: new THREE.Vector3(), fov: 35 };
  private readonly shot = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 35, k: 1, speed: 3 };
  private readonly camAt = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 35 };
  private ads: HTMLElement[] = [];

  constructor(
    show: Show,
    protected cell: GameCell,
  ) {
    super(show);
    this.show2D = show;
    const q = new URLSearchParams(location.search);
    this.bots = q.has('bots');
    this.row = Math.max(0, Math.min(2, Number(cell.key.split('-')[1] ?? 0) || 0));
  }

  // ═════════════════════════════ what each game adds ═════════════════════════════

  /** The name of the kind of game ("pong"): what Kurt has explained once isn't explained again. */
  protected abstract readonly kind: string;
  protected abstract describe(): ArcadeSpec;
  /** Build the world into `this.view.scene`, place the players' figures, and call `this.frame(...)`. */
  protected abstract build(): void;
  /** The countdown is over. */
  protected abstract begin(): void;
  /** Every frame while playing. `dt` follows slow motion and turbo. */
  protected abstract tick(dt: number): void;
  /** Every frame, always (also behind the card and during the celebration). */
  protected idle(_dt: number): void {}
  /** A player pressed a button. */
  protected press(_p: Player, _btn: Btn, _spot: Btn): void {}
  /** The computer plays for `p` (tests, or nobody has that controller): fill in p.move, p.a and p.b. */
  protected abstract think(p: Player, dt: number): void;
  /** The clock has run out. The default: most points wins; a draw plays on until someone leads. */
  protected timeUp(): void {
    const { kids, adults } = this.score;
    if (kids !== adults) this.win(kids > adults ? 'kids' : 'adults');
    else if (!this.overtime) {
      this.overtime = true;
      this.message('LIGE! ⚔️', 'good', 1.8, 'Næste point vinder');
      this.comment(ARKADE.overtime, true);
      this.show.audio.setIntensity(1, 0.5);
    }
  }
  protected overtime = false;
  /** Seconds of sudden death. If nobody wants to win, they share the points in the end. */
  private suddenFor = 0;
  /** The celebration begins: put away what's in the way (the figures move to the podium by themselves). */
  protected onWon(_team: TeamId | null): void {}
  /** How many cameras: 1 = everybody looks at the same picture, 2 or 4 = one each. */
  protected cameras(_perTeam: 1 | 2): 1 | 2 | 4 {
    return 1;
  }
  /** What they wear in this game (they look as they've chosen to, unless the game dresses them up). */
  protected costume(look: Look): Look {
    return look;
  }
  /** What happens before the players' card comes up, in a game with `opens` set. */
  protected async opening(): Promise<void> {}
  /** Last chance to change what's on the players' card. */
  protected onCard(o: CardOpts): CardOpts {
    return o;
  }
  /**
   * The photographer takes a picture of somebody: move him if he's in the wrong
   * place (`s` is how he'd do it himself), or say false if there's nothing to see.
   */
  protected photograph(_p: Subject, _why: Why, _s: Shoot): boolean {
    return true;
  }
  /** Right before a camera draws the scene. */
  protected beforeView(_cam: THREE.PerspectiveCamera, _index: number): void {}

  // ═════════════════════════════ setup ═════════════════════════════

  enter(): void {
    const st = this.show.stage;
    const state = this.show.state;
    const q = new URLSearchParams(location.search);
    this.spec = this.describe();
    const n = Math.min(this.spec.perTeam, ...TEAM_IDS.map((t) => Math.max(1, CONFIG.teams[t].members.length))) as 1 | 2;
    this.show.input.perTeam = n;

    const gen = !this.ages ? LAST_GEN : q.has('gen') ? Number(q.get('gen')) : state.get<number>('arcade.gen', 0);
    this.gen = THREE.MathUtils.clamp(Math.round(gen) || 0, 0, LAST_GEN);

    // (Kurt lives in the winter night: he must be there already when the game moves in)
    if (this.night) void this.show.kurt3d;
    this.view = new ArcadeView(st.renderer, this.cameras(n), this.night ? st.world : null);
    this.view.modern = !this.ages;
    st.view = this.view;
    if (this.night) this.adoptCamera(st.world.camera);
    this.glow = new Particles(2200, 'glow', 1, 90);
    this.bits = new Particles(1200, 'confetti', 1, 60);
    this.smoke = new Particles(700, 'soft', 0.55, 190);
    this.booms = new Booms(this.glow, this.bits, this.smoke);
    this.flights = new Flights(this.view.cam);
    this.flights.onGlass = (x, y) => this.hitGlass(x, y);
    this.view.beforeRender = (cam, i) => {
      for (const p of [this.glow, this.bits, this.smoke]) p.setScale(this.view.pixelHeight * this.view.rect(i).h, cam.fov);
      this.beforeView(cam, i);
    };

    this.layer = this.html('ar');
    for (const slot of SLOTS.slice(0, n)) {
      for (const team of TEAM_IDS) {
        if (slot === 0) state.lineUp(team, n);
        const member = state.players(team)[slot];
        if (!member) continue;
        const tag = el('div', 'ar-tag hidden', esc(member.name));
        tag.style.setProperty('--team', CONFIG.teams[team].color);
        this.layer.appendChild(tag);
        this.players.push({
          team,
          slot,
          index: (team === 'kids' ? 0 : 1) + slot * 2,
          member,
          name: member.name,
          color: CONFIG.teams[team].color,
          fig: new Figure(team, this.costume(state.look(team, member.index)), initialOf(member)),
          bot: this.bots,
          move: { x: 0, y: 0 },
          a: false,
          b: false,
          tag,
        });
      }
    }
    this.paparazzi = new Paparazzi(this.show, this.view, { kind: this.kind, title: this.spec.title, icon: this.spec.icon, keep: this.event ? 9 : 4 }, () => this.players);
    this.paparazzi.place = (p, why, s) => this.photograph(p, why, s);
    state.onCount = (m, stat) => {
      if (this.phase === 'play') this.paparazzi.seen(m, stat);
    };
    this.buildHud();
    this.setGen(this.gen);
    this.show.kurt.setLook('none');
    const build = async () => {
      this.build();
      this.built = true;
      this.view.scene.add(this.glow.points, this.bits.points, this.smoke.points, this.booms.root);
      this.dress(this.style);
      this.snapCamera();
      await st.prepare(this.view.scene, this.view.cam);
      this.view.practise();
    };

    void this.run(async () => {
      if (this.opens) {
        await build();
        await this.opening();
        if (!this.alive) return;
        this.dealCard();
        await this.wait(0.75);
      } else {
        // let the card arrive before the heavy work begins
        this.dealCard();
        await this.wait(0.75);
        await build();
      }
      if (this.bots) this.card.readyAll();
      const again = !state.firstTime(`arcade:${this.kind}`);
      if (this.ages && state.firstTime('arcade') && this.gen === 0) await this.say(ARKADE.first, { bubble: false });
      if (again) await this.say(this.spec.variant, { bubble: false });
      else for (const line of this.spec.rules) await this.say(line, { bubble: false });
      if (!this.card.allReady) {
        await this.say(state.firstTime('arcade:ready') ? ARKADE.ready1 : ARKADE.ready2, { bubble: false });
        this.readyNag = 12;
        await this.card.whenReady();
        this.readyNag = 0;
      }
      if (!this.alive) return;
      await this.wait(0.55);
      await this.raiseCurtain();
    });
  }

  private dealCard(): void {
    this.card = new VersusCard(
      this.show,
      this.root,
      this.onCard({
        title: this.spec.title,
        icon: this.spec.icon,
        sub: this.spec.sub,
        points: `${pointsFor(this.cell)} point`,
        joker: this.cell.joker,
        look: this.cell.look,
        players: this.players.map((p) => ({ member: p.member, slot: p.slot, bot: p.bot })),
        howTo: this.spec.howTo,
        colour: this.cardColour(),
      }),
    );
    this.show.audio.play('whoosh');
    this.show.audio.play('thud', { delay: 0.55 });
    this.show.audio.play('swoosh-up', { delay: 0.5, vol: 0.5 });
  }

  /** Round 1's board starts grey; so do the cards until the board has got its colours. */
  private cardColour(): number {
    if (this.cell.boardId !== 'board1') return 1;
    const played = Object.keys(this.show.state.get<Record<string, unknown>>('board1.used', {})).length;
    return played === 0 ? 0 : played === 1 ? 0.6 : 1;
  }

  /** The card flies apart, the camera finds its place, and 3 – 2 – 1. */
  private async raiseCurtain(): Promise<void> {
    this.phase = 'ready';
    this.card.out();
    this.show.audio.play('whoosh', { pitch: 1.2 });
    this.layer.classList.add('on');
    const g = GENS[this.gen];
    this.show.audio.setMusic(this.music ?? g.music);
    this.show.audio.setIntensity(0.45, 0);
    await this.arrive();
    const box = el('div', 'g-count');
    this.root.appendChild(box);
    for (const [i, w] of ['3', '2', '1'].entries()) {
      box.innerHTML = `<span>${w}</span>`;
      this.show.audio.play('beep', { vol: 0.6, pitch: 0.9 + i * 0.12 });
      for (const p of this.players) this.show.input.rumble(p.team, 0.15, 0.25, 70, p.slot);
      await this.wait(0.62);
    }
    box.innerHTML = `<span class="go">${esc(this.goWord)}</span>`;
    this.show.audio.play('tada', { vol: 0.7 });
    window.setTimeout(() => box.remove(), 900);
    this.phase = 'play';
    if (this.spec.seconds > 0) this.left = this.spec.seconds;
    // when something happens: the graphics are upgraded, or Kurt throws a kurvebold
    this.eventAt = this.eventTimes(this.spec.seconds || 60);
    this.begin();
  }

  /** The camera finds its place, before the countdown. */
  protected async arrive(): Promise<void> {
    this.look(tmp.copy(this.home.pos).multiplyScalar(0.62).add(this.home.look), this.home.look, this.home.fov + 8, 0);
    this.release(1.7);
    await this.wait(0.9);
  }
  /** When something happens in a game of `T` seconds: the graphics are upgraded, or Kurt throws a kurvebold. */
  protected eventTimes(T: number): number[] {
    return this.row >= 3 && this.gen >= LAST_GEN ? [T * 0.26, T * 0.64] : [T * 0.36];
  }

  private buildHud(): void {
    const bar = el('div', 'ar-bar');
    const score = {} as Record<TeamId, HTMLElement>;
    for (const t of TEAM_IDS) {
      const cfg = CONFIG.teams[t];
      const box = el('div', `ar-team ${t}`);
      box.style.setProperty('--team', cfg.color);
      const faces = el('div', 'ar-faces');
      for (const p of this.players.filter((x) => x.team === t)) faces.appendChild(face(this.show, p.member));
      const names = this.players.filter((x) => x.team === t).map((p) => esc(p.name)).join(' & ');
      box.append(faces, el('div', 'ar-who', `<b>${esc(cfg.name)}</b><span>${names}</span>`));
      const sc = el('div', 'ar-score', '0');
      box.appendChild(sc);
      score[t] = sc;
      bar.appendChild(box);
      if (t === 'kids') bar.appendChild(el('div', 'ar-clock', ''));
    }
    const gen = el('div', 'ar-gen');
    const news = el('div', 'ar-news');
    const msg = el('div', 'ar-msg');
    const caption = el('div', 'ar-caption');
    this.layer.append(bar, gen, news, msg, caption);
    this.hud = { bar, score, clock: bar.querySelector('.ar-clock')!, gen, news, msg, caption };
  }

  // ═════════════════════════════ graphics generations ═════════════════════════════

  /** The look this game goes back to when a twist is over. */
  get homeStyle(): StyleName {
    return GENS[this.gen].style;
  }
  /** The big games have worlds worth seeing: there a new look (heat camera, pencil …) only lasts a moment. */
  get briefLooks(): boolean {
    return !this.ages;
  }
  get sharedPads(): boolean {
    return TEAM_IDS.some((t) => this.show.input.shared(t));
  }

  private setGen(i: number): void {
    const g = GENS[i];
    this.gen = i;
    this.style = g.style;
    const s = this.view.style;
    s.a = s.b = g.style;
    s.wipe = 0;
    this.view.fps = g.fps;
    this.dress(g.style);
    this.layer.dataset.style = g.style;
    this.root.dataset.style = g.style;
    this.hud.gen.innerHTML = !this.ages ? '' : i < LAST_GEN || this.gen === LAST_GEN ? `<b>GRAFIK ${g.version}</b><span>${g.year} · ${g.name}</span>` : '';
    this.show.audio.setAge(this.ages ? g.crush : 0);
  }

  /** Leave out what a look can't show: glow, backgrounds, light floors. */
  private dress(style: StyleName): void {
    const d = DRESS[style];
    this.view.pipe.bloomK = d.glow;
    const dark = this.isDark(style);
    if (this.hall) {
      this.hall.open = d.hall;
      this.hall.lit = dark ? 0.3 : 1;
    }
    this.view.style.lamps = dark ? 1 : 0;
    for (const p of this.players) p.fig.dim(dark ? 6 : 1);
    this.floor?.dress(d.glow, d.plain);
    this.soft?.dress(d.glow, d.plain);
    if (this.built) this.onDress(style);
  }
  /**
   * In the look with the light tubes everything is only an outline, and one can't
   * find oneself among all the things. So the light over the field goes out, and
   * those who play shine in their own colours.
   */
  protected isDark(style: StyleName): boolean {
    return style === 'vector' && !!this.hall;
  }
  /** The look changed: games may simplify their own things too. */
  protected onDress(_style: StyleName): void {}
  /** How much things may glow in the look on screen (0–1). */
  protected get glowK(): number {
    return DRESS[this.style].glow;
  }

  /** The arcade hall with its light. Call it first in build(). */
  protected makeHall(o?: HallOpts): Hall {
    this.hall = new Hall(this.view, this.show.stage.renderer, o);
    return this.hall;
  }
  /** A floor of light tiles (add `floor.mesh` to your own group). */
  protected makeFloor(o: LedOpts): LedFloor {
    this.floor = new LedFloor(o);
    return this.floor;
  }

  /** A ground of snow or cream that remembers (add `soft.mesh` to your own group). */
  protected makeSoft(o: SoftOpts): SoftGround {
    this.soft = new SoftGround(this.show.stage.renderer, o);
    return this.soft;
  }

  /** Sweep another look across the screen. Resolves when it covers everything. */
  async sweep(to: StyleName, seconds = 1.1): Promise<void> {
    if (this.style === to || this.sweeping) return;
    this.sweeping = true;
    const s = this.view.style;
    s.b = to;
    // both looks have to move smoothly while the line passes, in the new one's world
    this.view.fps = 0;
    this.dress(to);
    this.show.audio.play('swoosh-up', { vol: 0.7, pitch: 0.8 });
    await this.tl.tween(seconds, (v) => (s.wipe = v), ease.inOutSine);
    s.a = to;
    s.wipe = 0;
    this.style = to;
    this.sweeping = false;
    this.layer.dataset.style = to;
    this.view.fps = to === 'ultra' ? 0 : GENS.find((g) => g.style === to)?.fps ?? 0;
  }

  /** Kurt installs the next generation, while they play. */
  private async upgrade(): Promise<void> {
    const next = this.gen + 1;
    if (next > LAST_GEN) return;
    const g = GENS[next];
    const a = this.show.audio;
    a.play('boot', { vol: 0.5 });
    const n = this.hud.news;
    n.innerHTML = `<div class="nb">Kurt-Opdatering</div><div class="np"><i></i></div><div class="nn">GRAFIK ${g.version}</div>`;
    n.className = 'ar-news on';
    this.layer.classList.add('news');
    const line = (ARKADE as Record<string, string>)[`gen${next}`];
    void this.show.kurt.say(line, { bubble: false });
    this.caption(line, 5);
    const fill = n.querySelector<HTMLElement>('.np i')!;
    await this.tl.tween(2.4, (v) => (fill.style.width = `${v * 100}%`), ease.inOutSine);
    a.play('install');
    a.setAge(g.crush, 1);
    a.setMusic(this.music ?? g.music, 0.5);
    a.setIntensity(0.6 + next * 0.05, 1);
    for (const p of this.players) this.show.input.rumble(p.team, 0.4, 0.7, 500, p.slot);
    this.gen = next;
    await this.sweep(g.style, 1.5);
    if (next === LAST_GEN) {
      this.view.fx.flash = 0.8;
      this.view.fx.chroma = 1.6;
      a.play('tada');
      this.show.stage.fx.confetti(960, 900, 260, 1.5);
    }
    this.setGen(next);
    this.show.state.set('arcade.gen', next);
    n.innerHTML = `<div class="nb">${g.year}</div><div class="nn">${g.name}</div><div class="nj">${esc(g.joke)}</div>`;
    n.className = 'ar-news on done';
    await this.wait(4.2);
    n.className = 'ar-news';
    this.layer.classList.remove('news');
  }

  // ═════════════════════════════ kurvebolde ═════════════════════════════

  /** Kurt throws a kurvebold. (The base does it by itself at eventTimes.) */
  protected async curveball(): Promise<void> {
    if (this.twist) return;
    const def = nextTwist(this, this.lastTwist);
    if (!def) return;
    this.lastTwist = def.id;
    const a = this.show.audio;
    // a breath, so everybody sees that something is coming
    this.slowmo(0.25, 1.1);
    const box = el('div', 'ar-curve', `<div class="c1">KURVEBOLD!</div><div class="c2"><i>${def.icon}</i>${esc(def.name)}</div>`);
    this.root.appendChild(box);
    a.play('drumroll', { vol: 0.6 });
    a.play('glitch', { delay: 0.1 });
    for (const p of this.players) this.show.input.rumble(p.team, 0.8, 0.8, 350, p.slot);
    await this.wait(1.15);
    box.classList.add('out');
    window.setTimeout(() => box.remove(), 600);
    if (this.phase !== 'play') return;
    a.play('boom', { vol: 0.6 });
    void this.show.kurt.say(def.line, { bubble: false });
    this.caption(def.line, 5);
    this.twist = { def, t: 0, k: 0, ending: false };
    def.start?.(this);
  }

  private tickTwist(dt: number): void {
    const w = this.twist;
    if (!w) return;
    w.t += dt;
    const secs = w.def.secs || (this.briefLooks ? 13 : 0);
    if (secs > 0 && w.t > secs) w.ending = true;
    w.k = THREE.MathUtils.clamp(w.k + (w.ending ? -dt : dt) / 0.8, 0, 1);
    w.def.tick?.(this, w.t, w.k, dt);
    if (w.ending && w.k <= 0) this.stopTwist();
  }

  /** Let a running kurvebold fade out (the game needs the picture as it is). */
  protected endTwist(): void {
    if (this.twist) this.twist.ending = true;
    this.eventAt = [];
  }

  private stopTwist(): void {
    const w = this.twist;
    this.twist = null;
    w?.def.stop?.(this);
  }

  /** One of those windows that nobody asked for. B closes it. */
  popAd(): void {
    const ads: [string, string, string][] = [
      ['🥮', 'DU HAR VUNDET!', 'En gratis kransekage. Send blot 4.000 kr. i porto.'],
      ['👵', 'BEDSTEMØDRE I DIT OMRÅDE', 'vil gerne give dig hjemmestrikkede sokker!'],
      ['🧦', 'KUN I DAG: ÉN SOK', 'Køb én, få den anden til fuld pris.'],
      ['🐌', 'ER DIN COMPUTER LANGSOM?', 'Prøv at skælde den ud. (Reklame for skældud.)'],
      ['🥔', 'KARTOFFEL PRO MAX', 'Nu med tre øjne. Bedre end sidste års kartoffel.'],
      ['🤖', 'KURT PLUS', 'Få Kurt helt UDEN reklamer. Vises efter denne reklame.'],
      ['🚿', 'DENNE FAR BADEDE I BRUN SOVS', 'Læger er målløse. Mormor er stolt.'],
      ['🎆', 'STØRRE BRAG!', 'Bestil nytår 2027 nu, og få januar med i købet.'],
    ];
    const [icon, head, text] = pick(ads.filter((x) => !this.ads.some((a) => a.dataset.head === x[1])));
    const d = el('div', 'ar-ad', `<div class="ab"><span>Annonce</span><em>✕</em></div><div class="ai">${icon}</div><div class="ah">${esc(head)}</div><div class="at">${esc(text)}</div><div class="ak">Tryk B for at lukke</div>`);
    d.dataset.head = head;
    d.style.left = `${300 + Math.random() * 800}px`;
    d.style.top = `${190 + Math.random() * 380}px`;
    this.layer.appendChild(d);
    this.ads.push(d);
    this.sound('pop');
    this.sound('coin', { vol: 0.4 });
    window.setTimeout(() => this.closeAd(d), 6500);
  }
  private closeAd(d = this.ads[this.ads.length - 1]): boolean {
    if (!d || !this.ads.includes(d)) return false;
    this.ads = this.ads.filter((x) => x !== d);
    d.classList.add('out');
    window.setTimeout(() => d.remove(), 250);
    this.sound('click');
    return true;
  }
  closeAds(): void {
    for (const d of [...this.ads]) this.closeAd(d);
  }

  // ═════════════════════════════ points and the end ═════════════════════════════

  /** Give a team points (negative too), with a bump on the board. */
  protected addPoints(team: TeamId, n: number): void {
    this.setPoints(team, Math.max(0, this.score[team] + n));
    this.settleTie();
  }
  /** Sudden death: is somebody ahead now? */
  protected settleTie(): void {
    if (this.overtime && !this.undecided && this.phase === 'play' && this.score.kids !== this.score.adults) this.win(this.score.kids > this.score.adults ? 'kids' : 'adults');
  }
  /** What's in here happens at the same moment (one bang hits both teams): in sudden death, who's ahead is only settled afterwards. */
  protected atOnce(fn: () => void): void {
    this.undecided = true;
    try {
      fn();
    } finally {
      this.undecided = false;
    }
    this.settleTie();
  }
  private undecided = false;
  protected setPoints(team: TeamId, value: number, quiet = false): void {
    const up = value > this.score[team] && !quiet;
    this.score[team] = value;
    const s = this.hud.score[team];
    s.textContent = this.scoreText(team);
    s.classList.toggle('long', s.textContent.length > 2);
    if (!up) return;
    s.classList.remove('bump');
    void s.offsetWidth;
    s.classList.add('bump');
  }
  protected scoreText(team: TeamId): string {
    return String(this.score[team]);
  }

  /** Somebody has won (null = a draw). */
  protected win(team: TeamId | null): void {
    if (this.phase !== 'play') return;
    this.phase = 'won';
    this.left = Infinity;
    if (this.twist && !this.twist.ending) this.twist.ending = true;
    this.slowmo(0.22, 1.1);
    void this.run(() => this.celebrate(team));
  }

  private async celebrate(team: TeamId | null): Promise<void> {
    const { audio: a, state } = this.show;
    const winners: TeamId[] = team ? [team] : ['kids', 'adults'];
    const pts = finishGame(this.show, this.cell, winners, !team);
    for (const p of this.players) {
      state.count(p.member, 'played');
      if (winners.includes(p.team) && team) state.count(p.member, 'won');
    }
    state.flush();
    a.play('fanfare');
    this.hud.clock.classList.remove('low');
    await this.wait(0.75);
    a.play('cheer', { vol: 0.8 });
    a.setMusic('groove');
    a.setIntensity(0.85, 0);
    this.layer.classList.add('won');
    this.onWon(team);
    this.party(team);
    for (const p of this.players) {
      const won = winners.includes(p.team);
      p.fig.beatFree = true;
      p.fig.play(won ? pick(['cheer', 'floss', 'dab', 'disco', 'arms', 'jump'] as const) : 'sad');
      p.fig.mood(won ? 'happy' : 'sad');
      if (won) this.show.input.rumble(p.team, 1, 1, 600, p.slot);
    }
    const cfg = team ? CONFIG.teams[team] : null;
    const names = team ? this.players.filter((p) => p.team === team).map((p) => p.name).join(' & ') : '';
    const banner = el(
      'div',
      'ar-win',
      cfg
        ? `<div class="w1">${cfg.emoji} ${esc(cfg.name.toUpperCase())} VINDER!</div><div class="w2">${esc(names)}<b>+${pts}</b></div>`
        : `<div class="w1">🤝 UAFGJORT!</div><div class="w2">Lige meget til hver<b>+${pts}</b></div>`,
    );
    banner.style.setProperty('--team', cfg?.color ?? '#7b61ff');
    this.root.appendChild(banner);
    this.show.stage.fx.confetti(team === 'kids' ? 480 : team === 'adults' ? 1440 : 960, 420, 320, 1.4);
    this.show.stage.fx.rain(140);
    const main = this.players.filter((p) => winners.includes(p.team));
    void this.wait(1.6).then(() => this.paparazzi.take(main, 'won', 1.45));
    const line = !team
      ? ARKADE.tie
      : team === 'kids'
        ? pick([ARKADE.winKids1, ARKADE.winKids2, ARKADE.winKids3, ARKADE.winKids4])
        : pick([ARKADE.winAdults1, ARKADE.winAdults2, ARKADE.winAdults3, ARKADE.winAdults4]);
    await this.say(line, { bubble: false });
  }

  /** The winners on a podium in the middle, the others on the floor beside it. */
  private party(team: TeamId | null): void {
    this.flights.clear();
    const list = team ? this.mates(team) : this.players;
    const rest = team ? this.rivals(team) : [];
    const p = new Podium(team ? CONFIG.teams[team].color : '#9b6bff', list.length);
    this.podium = p;
    const at = this.partyAt();
    p.root.position.copy(at);
    this.view.scene.add(p.root);
    const place = (f: Figure, x: number, y: number, z: number, turn: number, size: number) => {
      f.root.removeFromParent();
      this.view.scene.add(f.root);
      f.root.position.set(at.x + x, at.y + y, at.z + z);
      f.root.rotation.set(0, turn, 0);
      f.root.scale.setScalar(size);
      f.root.visible = true;
      f.shadow.visible = false;
      f.pose({});
    };
    const gap = list.length > 2 ? 2.5 : 3;
    list.forEach((x, i) => place(x.fig, (i - (list.length - 1) / 2) * gap, p.top, 0, 0, 1.75));
    const side = team === 'kids' ? 1 : -1;
    rest.forEach((x, i) => place(x.fig, side * (6.1 + i * 2.2), 0, 1.6 + i * 0.5, -side * 0.5, 1.4));
    this.floor?.flash(team ? CONFIG.teams[team].color : '#ffffff', 0.5);
    this.floor?.ring(at.x, at.z, team ? CONFIG.teams[team].color : '#ffffff', 2);
    this.shake(0.4);
    // between the scoreboard at the top and the banner at the bottom
    const look = at.clone().add(tmp.set(side * 0.5, 2.85, 0));
    this.look(look.clone().add(tmp.set(3 * side, 2.4, 21)), look, 34, 0);
    this.look(look.clone().add(tmp.set(-1.4 * side, 1.1, 16.6)), look, 34, 0.55);
  }
  /** Where the podium stands. */
  protected partyAt(): THREE.Vector3 {
    return new THREE.Vector3();
  }

  // ═════════════════════════════ per frame ═════════════════════════════

  update(real: number): void {
    if (!this.view) return;
    if (this.stopArmed > 0) this.stopArmed -= real;
    this.sayCool = Math.max(0, this.sayCool - real);
    // slow motion and little stops: only the game's own time is bent
    if (this.slowT > 0) this.slowT -= real;
    else this.slowK += (1 - this.slowK) * Math.min(1, real * 7);
    let dt = real * this.slowK * this.twistSpeed;
    if (this.hold > 0) {
      this.hold -= real;
      dt *= 0.05;
    }

    if (this.readyNag > 0) {
      this.readyNag -= real;
      this.show.input.settle();
      this.card.refresh();
      if (this.readyNag <= 0) {
        this.readyNag = 22;
        void this.show.kurt.say(ARKADE.readyWait, { bubble: false });
      }
    }

    if (this.phase === 'play') {
      this.played += real;
      if (this.eventAt.length && this.played > this.eventAt[0] && !this.overtime) {
        this.eventAt.shift();
        if (this.ages && this.gen < LAST_GEN) void this.upgrade();
        else void this.curveball();
      }
      this.readPlayers(dt);
      if (this.left !== Infinity) {
        this.left -= real;
        const s = Math.max(0, Math.ceil(this.left));
        this.hud.clock.textContent = this.overtime ? '⚔️' : String(s);
        this.hud.clock.classList.toggle('low', s <= 10 && !this.overtime);
        if (s <= 10 && this.warned < 1) {
          this.warned = 1;
          this.comment(ARKADE.tenLeft);
          this.show.audio.setIntensity(1, 1);
        }
        if (s <= 3 && s > 0 && this.warned < 5 - s) {
          this.warned = 5 - s;
          this.sound('tick', { vol: 2, pitch: 1.2 });
        }
        if (this.left <= 0 && !this.overtime) this.timeUp();
        if (this.overtime && (this.suddenFor += real) > SUDDEN_MAX) this.win(null);
      }
      if (this.phase === 'play') this.tick(dt);
    }
    this.tickTwist(real);
    const b = this.show.audio.beats();
    this.beat = b === null ? 0 : Math.pow(1 - (((b % 1) + 1) % 1), 3);
    this.hall?.update(dt, this.beat);
    this.floor?.update(dt, this.beat);
    if (this.built) this.soft?.update(dt);
    this.podium?.update(dt, this.beat);
    if (this.built) this.idle(dt);
    this.glassT -= real;
    this.flights.update(dt);
    for (const p of this.players) p.fig.update(dt);
    this.booms.update(dt);
    this.glow.update(dt);
    this.bits.update(dt);
    this.smoke.update(dt);
    this.paparazzi.update(dt);
    this.moveCamera(real);
    this.stackTags(real);
    this.lightSpots();
    if (this.msgT > 0 && (this.msgT -= real) <= 0) this.hud.msg.classList.remove('show');
    if (this.captionT > 0) {
      this.captionT -= real;
      // (a long line stays until he has finished it)
      if (this.show.kurt.speaking && this.show.kurt.line === this.captionOf) this.captionT = Math.max(this.captionT, 0.6);
      if (this.captionT <= 0) this.hud.caption.classList.remove('show');
    }
  }

  private readPlayers(dt: number): void {
    const inp = this.show.input;
    const flip = this.reversed ? -1 : 1;
    for (const p of this.players) {
      if (p.bot) {
        this.think(p, dt);
        continue;
      }
      const slot = this.slotOf(p);
      const s = inp.stick(p.team, slot);
      p.move.x = s.x * flip;
      p.move.y = s.y * flip;
      p.a = inp.held(p.team, 'A', slot);
      p.b = inp.held(p.team, 'B', slot);
    }
  }
  override playerOf(team: TeamId, slot: Slot): string | null {
    if (this.phase !== 'ready' && this.phase !== 'play') return null;
    return this.players.find((p) => p.team === team && !p.bot && this.slotOf(p) === slot)?.name ?? null;
  }
  /** Whose controller steers a player (the partners may have swapped). */
  private slotOf(p: Player): Slot {
    return this.swapped && this.perTeam === 2 ? ((1 - p.slot) as Slot) : p.slot;
  }
  get perTeam(): 1 | 2 {
    return this.players.length > 2 ? 2 : 1;
  }

  /** Every player's own torch when the lights go out. */
  private lightSpots(): void {
    const s = this.view.style;
    if (s.dark <= 0) return;
    const many = this.view.count > 1;
    this.players.forEach((p, i) => {
      const r = this.lightAt(p, tmp);
      const at = this.view.inPicture(tmp, tmp2, many ? p.index : 0);
      s.spots[i].set(at.x, at.y, r + Math.sin(this.time * 9 + i * 2) * 0.006);
    });
    this.extraSpots(s.spots.slice(4));
  }
  /** What a player's torch points at, and how wide it is: the figure, unless the game knows better. */
  protected lightAt(p: Player, out: THREE.Vector3): number {
    p.fig.root.getWorldPosition(out);
    out.y += 1;
    return 0.19;
  }
  /** Two more lights in the dark (the ball …): x, y and radius in picture coordinates. */
  protected extraSpots(_free: THREE.Vector3[]): void {}

  // ═════════════════════════════ the camera ═════════════════════════════

  /** Fit a field on the screen, under the scoreboard. */
  protected frame(f: Framing): void {
    const cam = this.view.cam;
    const p = f.pitch * DEG;
    const y = f.y ?? 0;
    cam.fov = f.fov;
    cam.aspect = 16 / 9;
    cam.updateProjectionMatrix();
    const dir = new THREE.Vector3(0, Math.sin(p), Math.cos(p));
    const look = new THREE.Vector3(0, y, 0);
    let dist = 10;
    // the far edge just under the scoreboard, the near edge at the bottom, the sides inside
    const TOP = f.top ?? 0.74;
    const BOTTOM = -0.95;
    const SIDE = 0.965;
    const probe = (x: number, z: number) => tmp.set(x, y, z).project(cam);
    for (let i = 0; i < 60; i++) {
      cam.position.copy(look).addScaledVector(dir, dist);
      cam.lookAt(look);
      cam.updateMatrixWorld(true);
      const far = probe(f.hx, -f.hz);
      const [fx, fy] = [Math.abs(far.x), far.y];
      const near = probe(f.hx, f.hz);
      const [nx, ny] = [Math.abs(near.x), near.y];
      const mid = (fy + ny) / 2 - (TOP + BOTTOM) / 2;
      look.z -= mid * dist * Math.tan((f.fov * DEG) / 2) * 0.8;
      const tight = Math.max((fy - ny) / (TOP - BOTTOM), fx / SIDE, nx / SIDE);
      dist *= 1 + (tight - 1) * 0.7;
      if (Math.abs(tight - 1) < 0.002 && Math.abs(mid) < 0.002) break;
    }
    this.home.pos.copy(look).addScaledVector(dir, dist);
    this.home.look.copy(look);
    this.home.fov = f.fov;
  }

  /** Begin with the picture that's already on the screen. */
  private adoptCamera(from: THREE.PerspectiveCamera): void {
    from.getWorldDirection(tmp);
    this.setHome(from.position, tmp2.copy(from.position).addScaledVector(tmp, 30), from.fov);
    this.snapCamera();
  }
  /** Or place the camera by hand. */
  protected setHome(pos: THREE.Vector3, look: THREE.Vector3, fov: number): void {
    this.home.pos.copy(pos);
    this.home.look.copy(look);
    this.home.fov = fov;
    const cam = this.view.cam;
    cam.fov = fov;
    cam.position.copy(pos);
    cam.lookAt(look);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
  }

  /** Send the camera somewhere else (the winners, a detail). `speed` = how fast it glides; 0 = cut. */
  protected look(pos: THREE.Vector3, look: THREE.Vector3, fov = this.home.fov, speed = 2.5): void {
    this.shot.pos.copy(pos);
    this.shot.look.copy(look);
    this.shot.fov = fov;
    this.shot.speed = speed || 3;
    this.shot.k = 0;
    this.away = true;
    if (speed === 0) Object.assign(this.camAt, { fov }, { pos: this.camAt.pos.copy(pos), look: this.camAt.look.copy(look) });
  }
  /** Fly through a row of places, smoothly, in `seconds`. The camera stays at the last one until release(). */
  protected async fly(shots: { pos: THREE.Vector3; look: THREE.Vector3; fov: number }[], seconds: number, how: (t: number) => number = ease.inOutSine): Promise<void> {
    const P = new THREE.CatmullRomCurve3(shots.map((s) => s.pos), false, 'centripetal');
    const L = new THREE.CatmullRomCurve3(shots.map((s) => s.look), false, 'centripetal');
    this.away = true;
    await this.tl.tween(
      seconds,
      (v) => {
        P.getPoint(v, this.shot.pos);
        L.getPoint(v, this.shot.look);
        const f = v * (shots.length - 1);
        const i = Math.min(shots.length - 2, Math.floor(f));
        this.shot.fov = THREE.MathUtils.lerp(shots[i].fov, shots[i + 1].fov, f - i);
        this.camAt.pos.copy(this.shot.pos);
        this.camAt.look.copy(this.shot.look);
        this.camAt.fov = this.shot.fov;
      },
      how,
    );
  }
  /** Where the camera stands in the game. */
  protected get homeShot(): { pos: THREE.Vector3; look: THREE.Vector3; fov: number } {
    return { pos: this.home.pos.clone(), look: this.home.look.clone(), fov: this.home.fov };
  }
  /** Back to the whole field. */
  protected release(speed = 2.5): void {
    this.away = false;
    this.shot.speed = speed;
  }
  private away = false;
  private built = false;

  private snapCamera(): void {
    this.camAt.pos.copy(this.home.pos);
    this.camAt.look.copy(this.home.look);
    this.camAt.fov = this.home.fov;
    this.moveCamera(0);
  }

  private moveCamera(dt: number): void {
    if (this.ownCamera) {
      this.shakeAmt *= Math.exp(-dt * 6);
      return;
    }
    const to = this.away ? this.shot : this.home;
    const k = 1 - Math.exp(-dt * this.shot.speed);
    this.camAt.pos.lerp(to.pos, k);
    this.camAt.look.lerp(to.look, k);
    this.camAt.fov += (to.fov - this.camAt.fov) * k;
    const cam = this.view.cam;
    this.shakeAmt *= Math.exp(-dt * 6);
    this.kick.multiplyScalar(Math.exp(-dt * 9));
    cam.position.copy(this.camAt.pos).add(this.kick);
    if (!this.away) cam.position.add(this.drift);
    if (this.shakeAmt > 0.002) {
      const d = this.camAt.pos.distanceTo(this.camAt.look) * 0.045;
      const t = this.time * 38;
      cam.position.x += (Math.sin(t) + Math.sin(t * 1.7 + 1)) * 0.5 * this.shakeAmt * d;
      cam.position.y += (Math.sin(t * 1.3 + 2) + Math.sin(t * 2.1)) * 0.5 * this.shakeAmt * d;
    }
    tmp2.copy(this.camAt.look).addScaledVector(this.kick, 0.3);
    if (!this.away) tmp2.addScaledVector(this.drift, 0.55);
    cam.lookAt(tmp2);
    if (Math.abs(cam.fov - this.camAt.fov) > 0.01) {
      cam.fov = this.camAt.fov;
      cam.updateProjectionMatrix();
    }
  }

  /** How much the picture shakes right now (for games that move the cameras themselves). */
  protected get shaking(): number {
    return this.shakeAmt;
  }
  /** Shake the picture (0.1 = a bump, 1 = an explosion). */
  shake(amount: number): void {
    this.shakeAmt = Math.min(1.6, Math.max(this.shakeAmt, amount));
  }
  /** Push the camera a little in a direction (it springs back). */
  protected push(x: number, y: number, z: number): void {
    this.kick.x += x;
    this.kick.y += y;
    this.kick.z += z;
  }
  /** Freeze the action for a moment, so a hit is felt. */
  protected hitStop(seconds: number): void {
    this.hold = Math.max(this.hold, seconds);
  }
  /** Slow motion: `k` times the speed for `seconds`. */
  protected slowmo(k: number, seconds: number): void {
    this.slowK = Math.min(this.slowK, k);
    this.slowT = Math.max(this.slowT, seconds);
  }

  /** Fire without the noise and the shake. */
  protected flames(at: THREE.Vector3, o: BoomOpts = {}): void {
    this.booms.fire(at, o);
  }

  /** Bang! Fire, smoke, sparks, a ring in the floor, a shake and the sound. */
  protected boom(at: THREE.Vector3, o: BoomOpts & { quiet?: boolean } = {}): void {
    const size = o.size ?? 1;
    this.booms.fire(at, o);
    this.floor?.ring(at.x, at.z, o.color ?? '#ff8a2a', 0.9 + size * 0.7);
    this.soft?.ring(at.x, at.z, o.color ?? '#ff8a2a', 0.5 + size * 0.5);
    this.shake(0.25 + size * 0.2);
    if (!o.quiet) this.sound('boom', { vol: 0.45 + size * 0.2, pitch: 1.35 - size * 0.22 + Math.random() * 0.15 });
  }

  /**
   * A figure is blown sky-high; `after` is called when it's gone. Now and then
   * it hits the inside of the screen instead, and slides down.
   */
  protected fling(p: Player, after: () => void): void {
    const r = p.fig.root;
    r.getWorldPosition(tmp);
    r.removeFromParent();
    this.view.scene.add(r);
    r.position.copy(tmp);
    p.fig.shadow.visible = false;
    let glass: THREE.Vector2 | null = null;
    if (this.glassT <= 0 && Math.random() < 0.45) {
      this.glassT = 14;
      const s = this.view.project(tmp).x < 960 ? -1 : 1;
      glass = new THREE.Vector2(s * (0.45 + Math.random() * 0.25), Math.random() * 0.3 - 0.05);
    }
    this.flights.add(p.fig, glass, after);
  }
  private hitGlass(x: number, y: number): void {
    this.sound('thud', { vol: 1.2, pitch: 0.8 });
    this.sound('bump', { vol: 0.8, pitch: 0.6 });
    this.shake(0.5);
    const first = this.show.state.firstTime('arcade:glass');
    if (!first && Math.random() < 0.6) return;
    // the screen cracks (everybody looks at the one who owns the television)
    this.sound('shatter', { vol: 0.6 });
    const d = crackSvg(960 + x * 960, 540 - y * 540);
    this.root.appendChild(d);
    window.setTimeout(() => d.classList.add('out'), first ? 5200 : 2600);
    window.setTimeout(() => d.remove(), first ? 6200 : 3600);
    if (first) window.setTimeout(() => this.alive && this.comment(ARKADE.crack, true), 700);
  }
  /** A little show-off move (B in most games). */
  protected taunt(p: Player, seconds = 0.9): void {
    if (p.fig.playing) return;
    const e = pick(['dab', 'flex', 'floss', 'arms', 'twist', 'clap'] as const);
    p.fig.play(e);
    p.fig.mood('happy', seconds);
    this.sound('pop', { pitch: 1.2 + Math.random() * 0.6, vol: 0.4 });
    void this.tl.wait(seconds).then(() => p.fig.playing === e && this.phase === 'play' && p.fig.play(null));
  }

  /**
   * Let a figure run: it turns to where it's going and swings its legs. `v` is
   * its speed in units per second, `top` its full speed.
   */
  protected walk(p: Player, vx: number, vz: number, dt: number, top = 6): void {
    const f = p.fig;
    const v = Math.hypot(vx, vz);
    const k = Math.min(1, v / top);
    if (v > 0.35) {
      const to = Math.atan2(vx, vz);
      const d = Math.atan2(Math.sin(to - f.root.rotation.y), Math.cos(to - f.root.rotation.y));
      f.root.rotation.y += d * (1 - Math.exp(-dt * 16));
    }
    const s = (this.steps.get(p) ?? p.index) + dt * (2.5 + k * 13);
    this.steps.set(p, s);
    if (!f.playing) f.animate(s, k, false);
  }
  private steps = new Map<Player, number>();

  // ═════════════════════════════ words and sounds ═════════════════════════════

  sound(name: SfxName, o?: { vol?: number; pitch?: number; delay?: number }): void {
    this.show.audio.play(name, o);
  }

  /** Put a player's name over a point in the world. */
  protected tagAt(p: Player, at: THREE.Vector3): void {
    const s = this.view.project(at);
    const off = !s.visible || this.phase === 'card' || this.phase === 'won' || this.phase === 'outro';
    p.tag.classList.toggle('hidden', off);
    if (off) return;
    let t = this.tagSpots.get(p);
    if (!t) this.tagSpots.set(p, (t = { x: 0, y: 0, at: 0, up: 0, rank: p.index, wide: 0, tall: 0, text: '' }));
    t.x = s.x;
    t.y = s.y;
    this.tagsMoved = true;
  }
  private readonly tagSpots = new Map<Player, TagSpot>();
  private tagsMoved = false;

  /**
   * Partners stand close together all the time, and then their names lie on top
   * of each other. So the one in front keeps its place, and the ones behind
   * glide up above it.
   */
  private stackTags(real: number): void {
    if (!this.tagsMoved) return;
    this.tagsMoved = false;
    const size = this.view.style.window.size;
    const look = this.layer.dataset.style ?? '';
    const set: { p: Player; t: TagSpot }[] = [];
    for (const [p, t] of this.tagSpots) {
      if (p.tag.classList.contains('hidden')) {
        t.up = 0;
        continue;
      }
      // (as wide as it really is: pixel letters are wide, and other players may come along)
      const text = look + p.tag.textContent;
      if (t.text !== text) Object.assign(t, { text, wide: p.tag.offsetWidth, tall: p.tag.offsetHeight + 1 });
      set.push({ p, t });
    }
    // in front = furthest down on the screen (the order only changes when it's clear, or the names of two who run side by side would keep changing places)
    set.sort((a, b) => b.t.y - b.t.rank * 30 - (a.t.y - a.t.rank * 30));
    set.forEach((s, i) => (s.t.rank = i));
    const meet = (a: TagSpot, b: TagSpot): boolean => Math.abs(a.x - b.x) < ((a.wide + b.wide) / 2) * size + (a.up > 4 || b.up > 4 ? 30 : 8);
    set.forEach(({ t }, i) => {
      t.at = t.y;
      for (let j = 0; j < i; j++) {
        const o = set[j].t;
        const need = Math.max(t.tall, o.tall) * size;
        if (Math.abs(o.at - t.at) > need - 1 || !meet(o, t)) continue;
        t.at = o.at - need;
        j = -1; // (it may meet another one up there)
      }
    });
    // (not up behind the scoreboard: then the ones in front move down instead)
    for (let i = set.length - 1; i > 0; i--) {
      const t = set[i].t;
      t.at = Math.max(t.at, Math.min(t.y, 184));
      for (let j = 0; j < i; j++) {
        const o = set[j].t;
        const need = Math.max(t.tall, o.tall) * size;
        if (Math.abs(o.at - t.at) < need - 1 && meet(o, t)) o.at = t.at + need;
      }
    }
    for (const { p, t } of set) {
      t.up += (t.y - t.at - t.up) * (1 - Math.exp(-real * 16));
      p.tag.style.transform = `translate(${t.x.toFixed(0)}px, ${(t.y - t.up).toFixed(0)}px) scale(${size.toFixed(2)})`;
    }
  }

  /** Floating text at a point in the world ("+1", "BANG!"). */
  protected popAt(at: THREE.Vector3, text: string, cls: 'good' | 'bad' | 'info' | '' = '', color = ''): void {
    const s = this.view.project(at);
    if (!s.visible) return;
    const d = el('div', `ar-pop ${cls}`, text);
    if (color) d.style.color = color;
    this.layer.appendChild(d);
    // never cut at the edge, and not on top of the scoreboard
    const half = d.offsetWidth / 2 + 16;
    d.style.left = `${clamp(s.x, half, 1920 - half).toFixed(0)}px`;
    d.style.top = `${clamp(s.y, 230, 1060).toFixed(0)}px`;
    window.setTimeout(() => d.remove(), 1200);
  }

  /** A few big words in the middle. */
  protected message(text: string, cls: 'warn' | 'good' | 'info' | '' = '', secs = 1.4, small = ''): void {
    const m = this.hud.msg;
    m.innerHTML = `${esc(text)}${small ? `<small>${esc(small)}</small>` : ''}`;
    m.className = `ar-msg ${cls}`;
    void m.offsetWidth;
    m.classList.add('show');
    this.msgT = secs;
  }

  /** Kurt comments while they play, if he isn't already talking (`force`: he interrupts himself). */
  comment(text: string, force = false): void {
    if (!force && (this.sayCool > 0 || this.show.kurt.speaking)) return;
    this.sayCool = 6;
    this.caption(text);
    void this.show.kurt.say(text, { bubble: false });
  }

  private captionOf = '';
  private caption(text: string, secs = 3.6): void {
    this.captionOf = text;
    this.hud.caption.innerHTML = `<b>KURT:</b> ${esc(text)}`;
    this.hud.caption.classList.add('show');
    this.captionT = secs;
  }

  // ═════════════════════════════ input + host ═════════════════════════════

  /**
   * Two scripts can overlap: only the last one to finish ends "scripting".
   * (Said both ways: when two finish in the same moment, the first one would otherwise
   * switch it on again after the last one switched it off, and nobody could leave the game.)
   */
  run(fn: () => Promise<void>): Promise<void> {
    this.scripts++;
    return super.run(fn).finally(() => {
      this.scripts--;
      if (this.alive) this.scripting = this.scripts > 0;
    });
  }

  onPad(e: PadEvent): void {
    if (this.phase === 'card' && this.card?.move(e)) {
      const to = this.show.input.teamOfPad(e.pad)!;
      this.show.hud.toast(`🎮 Den controller spiller nu for <b>${CONFIG.teams[to].name}</b>`, 2600, 'pad');
      this.sound('whoosh', { pitch: to === 'kids' ? 1.3 : 1, vol: 0.7 });
      this.show.input.rumble(to, 0.4, 0.4, 160);
      return;
    }
    if (!e.team) return;
    if (this.phase === 'card') {
      if (e.btn === 'UP' || e.btn === 'DOWN' || e.btn === 'LEFT' || e.btn === 'RIGHT') return;
      if (this.card?.press(e.team, e.slot)) {
        this.sound('join', { pitch: 0.8 + this.players.findIndex((p) => p.team === e.team && p.slot === e.slot) * 0.13 });
        this.show.input.rumble(e.team, 0.6, 0.6, 200, e.slot);
      }
      return;
    }
    if (this.phase !== 'play') {
      // let them hop about while they wait
      const p = this.players.find((x) => x.team === e.team && x.slot === e.slot);
      if (p && this.phase === 'won' && e.btn === 'A') this.sound('pop', { pitch: 0.8 + Math.random() * 0.7, vol: 0.5 });
      return;
    }
    if (e.btn === 'B' && this.ads.length && this.closeAd()) return;
    const p = this.players.find((x) => x.team === e.team && this.slotOf(x) === e.slot);
    if (p && !p.bot) this.press(p, e.btn, e.spot ?? e.btn);
  }

  /** The opponents of a team. */
  protected rivals(team: TeamId): Player[] {
    return this.players.filter((p) => p.team === otherTeam(team));
  }
  protected mates(team: TeamId): Player[] {
    return this.players.filter((p) => p.team === team);
  }

  hostInfo(): SceneHostInfo {
    return { stop: this.phase === 'play' ? STOPS.abort : null };
  }

  next(): boolean {
    switch (this.phase) {
      case 'card':
        // first Kurt's explanation, then the ones who haven't pressed
        if (this.show.kurt.speaking) this.skipLine();
        else this.card?.readyAll();
        return true;
      case 'ready':
        return true;
      case 'play':
        if (this.stopArmed > 0) {
          this.show.hud.untoast('skip');
          this.phase = 'outro';
          this.stopTwist();
          if (!this.event) finishGame(this.show, this.cell, []);
          void this.run(() => this.say(ARKADE.stopped, { bubble: false }));
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast('Tryk igen for at afbryde spillet', 2000, 'skip');
        return true;
      case 'won':
        if (this.skipLine()) return true;
        return false;
      case 'outro':
        return this.skipLine();
    }
  }

  exit(): void {
    this.show.state.onCount = null;
    this.stopTwist();
    this.show.audio.setAge(0);
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    this.show.stage.fx.clear();
    for (const p of this.players) {
      p.fig.root.removeFromParent();
      p.fig.dispose();
    }
    this.booms?.dispose();
    this.floor?.dispose();
    this.soft?.dispose();
    this.hall?.dispose();
    this.view?.dispose();
    quality.settle();
  }
}

/** A crack in the screen, spreading from a point. */
function crackSvg(x: number, y: number): HTMLElement {
  const lines: string[] = [];
  const rays = 13;
  const reach: [number, number][][] = [];
  for (let i = 0; i < rays; i++) {
    let a = (i / rays) * Math.PI * 2 + (Math.random() - 0.5) * 0.3;
    const L = 170 + Math.random() * 480;
    let [px, py] = [x, y];
    const pts: [number, number][] = [[px, py]];
    for (let k = 0; k < 7; k++) {
      a += (Math.random() - 0.5) * 0.4;
      px += Math.cos(a) * (L / 7);
      py += Math.sin(a) * (L / 7);
      pts.push([px, py]);
    }
    reach.push(pts);
    lines.push(`<polyline points="${pts.map((p) => p.map((n) => n.toFixed(0)).join(',')).join(' ')}"/>`);
  }
  for (const k of [1, 2, 4]) for (let i = 0; i < rays; i++) if (Math.random() < 0.75) lines.push(`<polyline class="thin" points="${reach[i][k].map((n) => n.toFixed(0)).join(',')} ${reach[(i + 1) % rays][k].map((n) => n.toFixed(0)).join(',')}"/>`);
  return el('div', 'ar-crack', `<svg viewBox="0 0 1920 1080">${lines.join('')}</svg>`);
}
