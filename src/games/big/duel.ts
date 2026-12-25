import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { DUEL, DUEL_TEKST as T } from '../../content/spil/duel.ts';
import type { SfxName, TrackName } from '../../engine/audio.ts';
import { fair } from '../../engine/fair.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { BTN_COLORS, type Btn } from '../../engine/input.ts';
import { TEAM_IDS, otherTeam } from '../../engine/state.ts';
import { clamp, ease, el, esc, pick } from '../../engine/util.ts';
import type { Emote } from '../../figures/figure.ts';
import type { HatId, Look } from '../../figures/looks.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import type { Inset } from '../arcade/view.ts';
import { Spray } from '../worlds/hav-sea.ts';
import { Build, box } from '../worlds/kit.ts';
import { BigGame } from './big.ts';
import { Drops } from './drops.ts';
import { Sign, dish, geyser, jetty, pad, rubberDuck, springboard, sputnik, stain, street, thing, town, yarn, type DuelPlace, type SignText, type Stain, type Thing } from './duel-set.ts';
import { Stunt } from './stunt.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  LYNDUELLEN – two against two. One from each team steps forward, and a big
//  sign hangs between them. When it says NU, the first to press throws – and in
//  slow motion a pie, a cod or a plunger flies towards the other one's face.
//  Their partner can still save them: press when the ring is green, and they
//  dive in front of it.
//
//  Everything else on the sign (and everything Kurt, the phone, the cat and the
//  partners do in the meantime) is there to make somebody press too early. Then
//  you get your own pie in the face. There are six kinds of rounds: see Kind.
// ─────────────────────────────────────────────────────────────────────────────

/**
 * nu = press when it says NU · pil = push the stick the way the arrow points
 * (red: the opposite way) · alle = everybody presses, the slowest one counts ·
 * moerke = lights out, press after five seconds · musik = press when the music
 * stops · hoens = press at the fifth hen.
 */
type Kind = 'nu' | 'pil' | 'alle' | 'moerke' | 'musik' | 'hoens';
const SPECIAL: Kind[] = ['pil', 'moerke', 'musik', 'hoens', 'alle'];

type Verdict = { how: 'hit'; winner: TeamId } | { how: 'early' | 'wrong'; who: Fighter[] } | { how: 'tie' } | { how: 'slow' };

interface Fighter {
  p: Player;
  /** −1 = the kids' side (left), 1 = the parents'. */
  side: -1 | 1;
  /** The hand it throws with: the one towards the camera. */
  hand: 0 | 1;
  stunt: Stunt;
  small: Thing;
  big: Thing;
  /** What it's holding. */
  held: Thing | null;
  /** Seconds since the arm began to move (−1 = it hasn't). */
  arm: number;
  /** It ends in its own face. */
  self: boolean;
  act: 'stand' | 'ready' | 'watch' | 'dance' | 'joy';
  yaw: number;
  spot: THREE.Vector3;
  run: { from: THREE.Vector3; bulge: number; t: number; secs: number } | null;
  steps: number;
  /** How far the cod in the hand has got with its wriggling. */
  wriggle: number;
  /** Flies towards its partner like a bowling ball. */
  bowls: Fighter | null;
  /** A bead of sweat on its way down the forehead (−1 = none). */
  sweat: number;
  bead: THREE.Mesh;
  /** Everything that has hit it, on the face and the clothes. */
  hits: number;
  stains: Stain[];
  /** Still tumbling about. */
  busy: boolean;
  /** Moves in real time, also when the rest is in slow motion. */
  quick: boolean;
  teased: number;
  cool: number;
  shout: number;
  flinch: number;
  bot: { early: number; react: number; wrong: boolean; dark: number; tease: number; save: number };
}

interface Round {
  n: number;
  kind: Kind;
  /** Somebody can win the whole thing now. */
  last: boolean;
  front: Record<TeamId, Fighter>;
  back: Record<TeamId, Fighter | null>;
  /** The ones who have to press. */
  duel: Fighter[];
  stage: 'intro' | 'wait' | 'early' | 'go' | 'done';
  goAt: number;
  /** Seconds after the signal, for each who has pressed. */
  press: Map<Fighter, number>;
  early: Fighter[];
  earlyAt: number;
  wrong: boolean;
  want: Btn | null;
  /** The last thing on the sign was a word that wasn't NU. */
  word: boolean;
  out: Verdict | null;
  /** The children are behind (> 0) or ahead (< 0): so much more help for them, or less. */
  tilt: number;
  /** Seconds put on top of each team's reaction. */
  slow: Record<TeamId, number>;
}

interface Flight {
  th: Thing;
  from: THREE.Vector3;
  target: Fighter;
  dir: number;
  z: number;
  spin: number;
  lift: number;
}

interface Rescue {
  diver: Fighter;
  target: Fighter;
  t: number;
  /** When it hits. */
  T: number;
  green: number;
  state: 'open' | 'good' | 'early' | 'late';
  root: HTMLElement;
}

const SIZE = 1.5;
const FRONT = 4.7;
const BACK = 7.55;
/** How long a dive takes, and from when it's possible. */
const DIVE = 0.42;
const HAT: Record<DuelPlace, HatId> = { stue: 'cowboy', hav: 'pirat', maane: 'astro' };
const SUB: Record<DuelPlace, string> = { stue: 'Med lagkage i hovedet', hav: 'Med torsk i hovedet', maane: 'Med svupper på hjelmen' };
const DIRS: Btn[] = ['UP', 'RIGHT', 'DOWN', 'LEFT'];
const ANIMALS: [string, SfxName][] = [['🦆', 'quack'], ['🐷', 'oink'], ['🐸', 'croak']];
const DANCES: Emote[] = ['floss', 'disco', 'twist', 'arms', 'robot', 'dab'];

/** Something falling: the drop on somebody's forehead. */
const BEAD = new THREE.SphereGeometry(0.026, 14, 12).scale(1, 1.45, 0.7);

const rand = (a: number, b: number) => a + Math.random() * (b - a);
const smooth = THREE.MathUtils.smoothstep;
const lerp = THREE.MathUtils.lerp;
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const v3 = new THREE.Vector3();
const q0 = new THREE.Quaternion();
const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);

export class DuelGame extends BigGame {
  protected readonly kind = 'duel';
  protected readonly music: TrackName | null = 'duel';
  protected readonly size = SIZE;
  readonly fixedSides = true;
  private readonly place: DuelPlace;
  /** How high the two stand. */
  private deck = 0;
  private sea = -100;
  private fighters: Fighter[] = [];
  private r: Round | null = null;
  private sign!: Sign;
  private flying: Flight[] = [];
  private loose: { th: Thing; v: THREE.Vector3; w: number; t: number; gone: boolean }[] = [];
  private save: Rescue | null = null;
  private saves: Record<TeamId, number> = { kids: 0, adults: 0 };
  private eyes: Inset[] = [];
  private eyeK = 0;
  private focusAt: THREE.Vector3 | null = null;
  private lastTime = 0;
  private heartT = 0;
  private hadLast = false;
  private lastKind: Kind = 'nu';
  private forced: Kind[];
  private bag: string[] = [];
  private struck = false;
  // what's on the set
  private boards: { o: THREE.Object3D; a: number; v: number }[] = [];
  private stageOnly: THREE.Object3D[] = [];
  private raft: THREE.Object3D | null = null;
  private wander!: THREE.Group;
  private wanderT = -1;
  private wanderDir = 1;
  private cream: Drops | null = null;
  private spray: Spray | null = null;
  private jets: { o: THREE.Mesh; h: number; to: number }[] = [];
  private ripples: { m: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; t: number }[] = [];
  private dishes: { o: THREE.Object3D; v: THREE.Vector3; t: number; on: Fighter | null }[] = [];
  private ui!: { eye: Record<TeamId, HTMLElement>; tip: Record<TeamId, HTMLElement>; time: Record<TeamId, HTMLElement>; saves: Record<TeamId, HTMLElement>; vs: HTMLElement; dark: HTMLElement; lens: HTMLElement };
  private darkK = 0;

  constructor(...a: ConstructorParameters<typeof BigGame>) {
    super(...a);
    this.place = this.worldId === 'hav' || this.worldId === 'maane' ? this.worldId : 'stue';
    this.visits = [];
    // the sign must be the right way round, and Kurt keeps his hands off the time
    this.noTwists.push('swap', 'back', 'turbo', 'slow', 'dark', 'mirror', 'flip', 'spin', 'dvd', 'tiles');
    this.forced = (new URLSearchParams(location.search).get('duel') ?? '').split(',').filter(Boolean) as Kind[];
  }

  /** (A curveball from the phone has to wait until the round is over: see match) */
  protected get catching(): boolean {
    return false;
  }

  protected costume(look: Look): Look {
    return { ...look, hat: HAT[this.place] };
  }

  protected describe(): ArcadeSpec {
    const p = this.place;
    return {
      title: 'Lynduellen',
      icon: '⚡',
      sub: SUB[p],
      perTeam: 2,
      howTo: [
        { icon: 'A', text: 'Tryk først, når der står NU!' },
        { icon: '🤫', text: 'Alt andet end NU er fup' },
        { icon: 'A', text: 'Makkeren: dril – og red din ven' },
      ],
      rules: [DUEL.rule1, DUEL.rule2, DUEL[p]],
      variant: DUEL[p],
      seconds: 0,
    };
  }

  // ═════════════════════════════ the place ═════════════════════════════

  protected build(): void {
    const P = this.place;
    this.deck = P === 'hav' ? 1.25 : 0;
    const w = this.makeStage({ hx: 11.5, hz: 5.5, shadows: 18, change: (s) => (P === 'hav' ? { ...s, ground: canal(s.ground!) } : s) });
    const { mats } = w;
    // (Birthe sits higher in the water here: she wants to be able to see over the sign)
    if (P === 'hav' && w.resident) w.resident.root.position.y += 2.3;
    this.sea = w.theme.water?.level ?? -100;
    this.sign = new Sign(P, mats);
    this.sign.root.position.set(0, P === 'hav' ? this.sea + 0.28 : 0, -4.3);
    this.plant(this.sign.root);

    if (P === 'stue') {
      const road = street(FRONT);
      this.stageOnly.push(this.plant(town(mats)), road);
      this.view.scene.add(road);
      this.wander = yarn(mats);
      const cream = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.38, clearcoat: 0.6, clearcoatRoughness: 0.3, emissive: '#fff1dc', emissiveIntensity: 0.12 });
      this.cream = new Drops(320, cream, (x, z) => this.ground(x, z));
      this.view.scene.add(this.cream.mesh);
      for (let i = 0; i < 4; i++) {
        const o = dish(mats);
        o.visible = false;
        this.plant(o);
        this.dishes.push({ o, v: new THREE.Vector3(), t: 0, on: null });
      }
    } else if (P === 'hav') {
      TEAM_IDS.forEach((t, i) => {
        const s = i ? 1 : -1;
        const j = jetty(mats, s, 5.55, this.deck - this.sea + 2.2);
        j.position.y = this.deck;
        const b = springboard(mats, s, CONFIG.teams[t].color);
        b.position.set(s * 5.9, this.deck + 0.02, 0);
        this.plant(j);
        this.plant(b);
        this.boards.push({ o: b, a: 0, v: 0 });
      });
      for (let i = 0; i < 4; i++) {
        const g = geyser();
        this.jets.push({ o: g, h: 0, to: 0 });
        this.view.scene.add(g);
      }
      this.raft = this.plant(raft(mats));
      this.raft.position.y = this.deck - 0.02;
      this.raft.visible = false;
      this.wander = rubberDuck(mats);
      this.spray = new Spray(170, () => this.sea);
      this.view.scene.add(this.spray.mesh);
      for (let i = 0; i < 4; i++) {
        const m = new THREE.Mesh(new THREE.RingGeometry(0.82, 1, 64).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, depthWrite: false }));
        m.visible = false;
        m.userData.noShadow = true;
        this.ripples.push({ m, t: 9 });
        this.view.scene.add(m);
      }
    } else {
      TEAM_IDS.forEach((t, i) => {
        const o = pad(mats, CONFIG.teams[t].color);
        o.position.set(i ? FRONT : -FRONT, 0, 0);
        this.stageOnly.push(this.plant(o));
      });
      this.wander = sputnik(mats);
    }
    this.wander.visible = false;
    this.plant(this.wander);

    this.cast();
    for (const p of this.players) this.fighters.push(this.fighter(p));
    this.eyes = [this.view.addInset(3), this.view.addInset(3)];
    this.buildUi();
    for (const t of TEAM_IDS) {
      this.saves[t] = CONFIG.games.duelRescues;
      this.showSaves(t);
    }
    const D = this.deck;
    this.setHome(new THREE.Vector3(0, D + 2.95, 16.9), new THREE.Vector3(0, D + 2.78, -0.5), 33);
    this.sign.show({ text: 'LYNDUEL', sub: `${T.first} ${CONFIG.games.duelToWin}` });
  }

  private plant<O extends THREE.Object3D>(o: O): O {
    this.view.scene.add(o);
    enableShadows(o);
    return o;
  }

  private fighter(p: Player): Fighter {
    const { mats } = this.land;
    const side = p.team === 'kids' ? -1 : 1;
    const first = p.slot === 0;
    const mk = (big: boolean) => {
      const t = thing(this.place, mats, p.color, big);
      t.root.visible = false;
      this.plant(t.root);
      return t;
    };
    const f: Fighter = {
      p,
      side,
      hand: side < 0 ? 0 : 1,
      stunt: new Stunt(p.fig, SIZE, (x, z) => this.ground(x, z)),
      small: mk(false),
      big: mk(true),
      held: null,
      arm: -1,
      self: false,
      act: 'stand',
      yaw: -side * 0.5,
      spot: new THREE.Vector3(side * (first ? FRONT : BACK), 0, first ? 0 : 0.5),
      run: null,
      steps: p.index,
      wriggle: p.index * 0.1,
      hits: 0,
      stains: [0, 1, 2].map((n) => stain(this.place, mats, n, p.team === 'kids' ? CONFIG.teams.adults.color : CONFIG.teams.kids.color)),
      busy: false,
      quick: false,
      bowls: null,
      sweat: -1,
      bead: new THREE.Mesh(BEAD, new THREE.MeshPhysicalMaterial({ color: '#d5f1ff', roughness: 0.06, clearcoat: 1, transparent: true, opacity: 0.78, emissive: '#9fdcff', emissiveIntensity: 0.12 })),
      teased: 0,
      cool: 0,
      shout: 0,
      flinch: 0,
      bot: { early: Infinity, react: 0.3, wrong: false, dark: 5, tease: Infinity, save: 0 },
    };
    f.stunt.gravity = this.land.theme.gravity;
    // everything they'll ever be hit with hangs there already, so nothing has to be made in the middle of the game
    for (const s of f.stains) {
      s.root.visible = false;
      if (s.on === 'head') {
        const at = new THREE.Group();
        at.position.y = 0.42;
        at.add(s.root);
        p.fig.head.add(at);
      } else p.fig.body.add(s.root);
      enableShadows(s.root);
    }
    f.bead.visible = false;
    f.bead.userData.noShadow = true;
    p.fig.head.add(f.bead);
    f.stunt.stand(f.spot.x, this.ground(f.spot.x, f.spot.z), f.spot.z, f.yaw);
    return f;
  }

  /** How high the floor is where somebody stands. */
  private ground(x: number, z: number): number {
    const a = Math.abs(x);
    if (this.place === 'hav') {
      if (a >= 5.5 && a < 15.4 && Math.abs(z) < 2.05) return this.deck;
      if (a > 2.9 && a < 5.5 && Math.abs(z) < 0.7) return this.deck + 0.15 - Math.sin(this.boards[x < 0 ? 0 : 1]?.a ?? 0) * (5.9 - a);
      return this.sea;
    }
    return this.place === 'maane' && Math.hypot(a - FRONT, z) < 1.6 && this.phase !== 'won' ? 0.19 : 0;
  }
  protected floorAt(x: number, z: number): number {
    return this.ground(x, z);
  }

  private buildUi(): void {
    const mk = (cls: string, t: TeamId) => {
      const d = el('div', `${cls} ${t}`);
      d.style.setProperty('--team', CONFIG.teams[t].color);
      this.layer.appendChild(d);
      return d;
    };
    const both = (cls: string) => ({ kids: mk(cls, 'kids'), adults: mk(cls, 'adults') });
    const add = (cls: string) => {
      const d = el('div', cls);
      this.layer.appendChild(d);
      return d;
    };
    const saves = {} as Record<TeamId, HTMLElement>;
    for (const t of TEAM_IDS) {
      saves[t] = el('div', 'du-saves');
      const card = this.layer.querySelector(`.ar-team.${t}`)!;
      card.insertBefore(saves[t], card.querySelector('.ar-score'));
    }
    this.ui = { eye: both('du-eye'), tip: both('du-tip'), time: both('du-time'), saves, vs: add('du-vs'), dark: add('du-dark'), lens: add('du-lens') };
  }

  private showSaves(t: TeamId, used = false): void {
    const n = CONFIG.games.duelRescues;
    this.ui.saves[t].innerHTML = Array.from({ length: n }, (_, i) => `<i class="${i < this.saves[t] ? '' : 'gone'}${used && i === this.saves[t] ? ' now' : ''}">🛟</i>`).join('');
  }

  // ═════════════════════════════ the match ═════════════════════════════

  protected begin(): void {
    void this.run(() => this.match());
  }

  private async match(): Promise<void> {
    for (let n = 0; this.phase === 'play'; n++) {
      // (whoever has to watch for the signal can't have anything thrown at them)
      if (this.pitched) {
        this.release(3);
        await this.curveball();
        await this.rest(1.2);
      }
      if (this.phase === 'play') await this.round(n);
    }
  }

  /**
   * Wait for something – or until the game has been stopped.
   * There's no clock in this game, so if we ever wait for something that never
   * comes, everybody just sits there: after `most` seconds it goes on anyway.
   */
  private until(ok: () => boolean, most = 20): Promise<void> {
    const end = this.time + most;
    return new Promise((done) => {
      const off = this.onFrame(() => {
        const late = this.time >= end;
        if (this.phase === 'play' && !late && !ok()) return;
        if (late) console.warn('Lynduellen har ventet for længe på noget, og går videre');
        off();
        done();
      });
    });
  }
  private rest(secs: number): Promise<void> {
    const end = this.time + secs;
    return this.until(() => this.time >= end);
  }
  /** Wait, as long as nobody presses. False = somebody has. */
  private async still(r: Round, secs: number): Promise<boolean> {
    const end = this.time + secs;
    await this.until(() => r.stage !== 'wait' || this.time >= end);
    return r.stage === 'wait' && this.phase === 'play';
  }

  private nextKind(n: number, last: boolean): Kind {
    const f = this.forced.shift();
    if (f) return f;
    if (n === 0) return 'nu';
    if (last && !this.hadLast) return 'nu';
    // the ones they haven't met tonight come first
    const { state } = this.show;
    let used = state.get<Kind[]>('duel.kinds', []);
    let left = SPECIAL.filter((k) => !used.includes(k) && k !== this.lastKind);
    if (!left.length) {
      used = [];
      left = SPECIAL.filter((k) => k !== this.lastKind);
    }
    const k = pick(left);
    state.set('duel.kinds', [...used, k]);
    return k;
  }

  private async round(n: number): Promise<void> {
    const most = CONFIG.games.duelToWin - 1;
    const last = TEAM_IDS.some((t) => this.score[t] >= most);
    const kind = this.nextKind(n, last);
    this.lastKind = kind;
    // everybody meets everybody
    const [a, b] = [[0, 0], [1, 1], [0, 1], [1, 0]][n % 4];
    const of = (t: TeamId, i: number) => {
      const l = this.fighters.filter((f) => f.p.team === t);
      return { front: l[Math.min(i, l.length - 1)], back: l.length > 1 ? l[1 - i] : null };
    };
    const [k, g] = [of('kids', a), of('adults', b)];
    // (slow fingers aren't slow once, but every time: without this it ends 0–4)
    const tilt = (this.score.adults - this.score.kids) * 0.4;
    const r: Round = {
      n,
      kind,
      last,
      front: { kids: k.front, adults: g.front },
      back: { kids: k.back, adults: g.back },
      duel: kind === 'alle' ? this.fighters : [k.front, g.front],
      stage: 'intro',
      goAt: 0,
      press: new Map(),
      early: [],
      earlyAt: 0,
      wrong: false,
      want: null,
      word: false,
      out: null,
      tilt,
      slow: { kids: fair.slow('kids', tilt), adults: fair.slow('adults', tilt) },
    };
    this.r = r;
    this.lens(null);
    await this.intro(r);
    if (this.phase !== 'play') return;
    r.stage = 'wait';
    for (const f of this.fighters) {
      f.teased = 0;
      f.bot = { early: Math.random() < 0.09 ? this.time + rand(1, 4) : Infinity, react: rand(0.2, 0.44), wrong: Math.random() < 0.14, dark: 5 + (Math.random() + Math.random() - 1) * 1.5, tease: this.time + rand(1, 4), save: 0 };
    }
    void this.run(() => this.tension(r));
    // (before NU it can take half a minute with all the tricks)
    await this.until(() => r.out !== null, 60);
    r.stage = 'done';
    if (r.out && this.phase === 'play') await this.finish(r, r.out);
    this.save?.root.remove();
    this.save = null;
    this.showEyes(null);
    this.showTimes(null);
    this.focusAt = null;
  }

  // ───────────────────────────── stepping forward ─────────────────────────────

  private async intro(r: Round): Promise<void> {
    const a = this.show.audio;
    const { state } = this.show;
    a.setMusic('duel', 0.4);
    a.setIntensity(r.last ? 0.62 : 0.32, 0.6);
    this.release(4);
    this.setDark(false);
    this.sign.mode = r.last ? 'alarm' : 'calm';
    this.sign.show(r.last ? { text: T.last } : { text: `${T.round} ${r.n + 1}`, sub: `${this.score.kids} – ${this.score.adults}` });
    this.sound('clack', { vol: 0.7 });
    for (const l of this.loose) l.th.root.visible = false;
    this.loose = [];
    for (const f of this.fighters) {
      const front = r.duel.includes(f);
      const main = f === r.front[f.p.team];
      f.act = 'stand';
      f.self = false;
      f.quick = false;
      f.flinch = 0;
      f.p.fig.play(null);
      f.p.fig.mood(front ? 'stern' : 'happy');
      f.sweat = -1;
      this.send(f, main ? FRONT : r.kind === 'alle' ? 6.7 : BACK, main ? 0 : r.kind === 'alle' ? 0.95 : 0.5);
      if (front) this.give(f, r.last ? f.big : f.small);
    }
    this.sound('whoosh', { vol: 0.5, pitch: 0.9 });
    const [k, g] = [r.front.kids, r.front.adults];
    const who = (t: TeamId, f: Fighter) => (r.kind === 'alle' ? esc(CONFIG.teams[t].name.toUpperCase()) : esc(f.p.name.toUpperCase()));
    this.ui.vs.innerHTML = `<b style="--team:${k.p.color}">${who('kids', k)}</b><i>${T.against}</i><b style="--team:${g.p.color}">${who('adults', g)}</b>`;
    this.ui.vs.classList.add('on');
    const text = T.rounds[r.kind];
    this.message(r.last ? T.last : text.name, r.last ? 'warn' : 'info', 2.3, text.help);
    let line = '';
    if (state.firstTime(`duel:${r.kind}`)) line = r.kind === 'nu' ? '' : DUEL[r.kind];
    else if (r.n === 0) line = DUEL.nu;
    if (r.last && !this.hadLast) {
      line = DUEL.last;
      this.hadLast = true;
    }
    const talk = line ? this.show.kurt.say(line, { bubble: false }) : null;
    await this.rest(1.15);
    if (this.phase !== 'play') return;
    // the oldest picture in all westerns: past one's hip, at the other
    const s = r.n % 2 ? 1 : -1;
    const D = this.deck;
    const eyeTo = new THREE.Vector3(-s * 3.5, D + 2.2, 0);
    this.look(v1.set(s * (FRONT + 3.1), D + 1.5, 4.15), eyeTo, 35, 0);
    this.look(v1.set(s * (FRONT + 2.3), D + 1.65, 3.85), eyeTo, 32, 0.8);
    this.focusAt = new THREE.Vector3(-s * FRONT, D + 2.1, 0);
    this.sound('heart', { vol: 0.8 });
    this.sound('heart', { vol: 0.8, delay: 0.85 });
    await this.rest(1.35);
    // whoever is new to this kind of round hears Kurt out first
    if (talk) {
      let done = false;
      void talk.then(() => (done = true));
      await this.until(() => done);
    }
    this.ui.vs.classList.remove('on');
    if (this.phase !== 'play') return;
    this.focusAt = null;
    this.look(this.homeShot.pos, this.homeShot.look, this.homeShot.fov, 0);
    this.release(5);
    this.sign.mode = 'calm';
    if (r.kind !== 'moerke') this.showEyes(r);
    for (const f of this.fighters) {
      f.act = r.duel.includes(f) ? 'ready' : 'watch';
      if (f.act === 'watch') f.p.fig.mood('smug');
    }
    this.tips(r);
    a.setIntensity(0.12, 1.2);
    await this.until(() => this.fighters.every((f) => !f.busy && !f.run));
  }

  /** Run to a place on their own side (x is how far out). */
  private send(f: Fighter, x: number, z: number): void {
    f.spot.set(f.side * x, 0, z);
    f.yaw = f.side * -(Math.PI / 2 - (Math.abs(x - FRONT) < 0.1 ? 0.36 : 0.62));
    const at = f.p.fig.root.position;
    const far = Math.hypot(at.x - f.spot.x, at.z - f.spot.z);
    if (far < 0.25 || f.stunt.on) return;
    f.run = { from: at.clone(), bulge: x < Math.abs(at.x) ? 0.95 : -0.95, t: 0, secs: clamp(far / 4.4, 0.35, 0.85) };
  }

  private give(f: Fighter, th: Thing): void {
    f.held = th;
    f.arm = -1;
    th.root.visible = true;
    th.root.scale.setScalar(0.001);
    void this.tl.tween(0.35, (v) => th.root.scale.setScalar(Math.max(0.001, v)), ease.outBack, 0.15);
    this.sound('pop', { vol: 0.4, pitch: f.side < 0 ? 1.1 : 0.9, delay: 0.15 });
  }

  /** Who can do what, down in the corners. */
  private tips(r: Round | null): void {
    for (const t of TEAM_IDS) {
      const d = this.ui.tip[t];
      const b = r?.back[t];
      const on = !!r && !!b && r.kind !== 'alle';
      d.classList.toggle('on', on);
      if (on) d.innerHTML = `<b>${esc(b.p.name)}</b> ${this.button(b)} ${T.tease}`;
    }
  }
  private button(f: Fighter, btn: Btn = 'A'): string {
    const text = this.show.input.label(f.p.team, btn, f.p.slot);
    return `<em class="btn-dot${text.length > 2 ? ' long' : ''}" style="--c:${BTN_COLORS[btn] ?? '#7b61ff'}">${esc(text)}</em>`;
  }

  // ───────────────────────────── the waiting ─────────────────────────────

  private put(r: Round, o: SignText, word = false): void {
    r.word = word;
    this.sign.show(o);
    this.sound('clack', { vol: 1, pitch: rand(0.95, 1.05) });
  }

  private go(r: Round, o: SignText | null): void {
    if (o) this.put(r, o);
    r.stage = 'go';
    r.goAt = this.time;
  }

  private async tension(r: Round): Promise<void> {
    switch (r.kind) {
      case 'nu':
      case 'alle': {
        const n = r.last ? 4 : r.n === 0 ? 2 : 1 + Math.floor(Math.random() * 3);
        if (!(await this.still(r, rand(0.9, 1.6)))) return;
        for (let i = 0; i < n; i++) {
          if (!(await this.fool(r, i === 0))) return;
          if (!(await this.still(r, rand(0.5, 1.3)))) return;
        }
        // sometimes it comes right away, and sometimes it takes for ever
        if (!(await this.still(r, Math.pow(Math.random(), 1.6) * 2.2))) return;
        this.go(r, { text: T.now });
        return;
      }
      case 'pil': {
        this.put(r, { emoji: '🕹️' });
        if (!(await this.still(r, rand(1.3, 3.4)))) return;
        const d = Math.floor(Math.random() * 4);
        const red = Math.random() < 0.5;
        r.want = DIRS[red ? (d + 2) % 4 : d];
        this.go(r, red ? { arrow: d, ink: '#ff2b3c', sub: T.opposite } : { arrow: d, ink: '#1fae55' });
        return;
      }
      case 'musik': {
        const a = this.show.audio;
        this.put(r, { emoji: '🎵' });
        this.sign.mode = 'beat';
        a.setIntensity(0.9, 0);
        a.setTempo(116);
        for (const f of this.fighters) {
          f.act = 'dance';
          f.p.fig.play(pick(DANCES));
          f.p.fig.mood('happy');
          if (f.held) f.held.root.visible = false;
        }
        if (!(await this.still(r, rand(2, 3.4)))) return this.calmDown();
        const tricks = ['scratch', 'fast', 'slow', 'word'].sort(() => Math.random() - 0.5).slice(0, r.last ? 3 : 2);
        for (const t of tricks) {
          if (t === 'scratch') {
            this.sound('glitch');
            this.view.fx.chroma = 1.2;
          } else if (t === 'word') this.put(r, { text: pick(['STO…', 'STØV!', 'STOL!']) }, true);
          else {
            a.setTempo(t === 'fast' ? 168 : 74);
            this.sound(t === 'fast' ? 'swoosh-up' : 'freeze', { vol: 0.5 });
          }
          if (!(await this.still(r, rand(1.1, 2.4)))) return this.calmDown();
        }
        a.setMusic(null, 0.02);
        this.sign.mode = 'off';
        this.go(r, null);
        return this.calmDown();
      }
      case 'hoens': {
        // five hens, with others in between – never more than two of the same in a row
        const list: [string, SfxName][] = [];
        for (let i = 0; i < 5; i++) {
          if (i > 0) for (let k = Math.floor(Math.random() * (r.last ? 3 : 2.4)); k > 0; k--) list.push(pick(ANIMALS));
          list.push(['🐔', 'cluck']);
        }
        if (Math.random() < 0.5) list.unshift(pick(ANIMALS));
        for (const [i, [emoji, sound]] of list.entries()) {
          this.put(r, { emoji });
          this.sound(sound, { vol: 0.9, pitch: rand(0.92, 1.1) });
          if (i === list.length - 1) return this.go(r, null);
          if (!(await this.still(r, Math.max(0.5, 0.95 - i * 0.03)))) return;
        }
        return;
      }
      case 'moerke': {
        this.put(r, { text: T.seconds });
        if (!(await this.still(r, 1.5))) return;
        this.show.audio.setMusic(null, 0.05);
        this.sound('clack', { pitch: 0.5, vol: 1.2 });
        this.sound('freeze', { pitch: 0.4, vol: 0.5 });
        this.setDark(true);
        this.go(r, null);
        // a clock helps a lot – when it isn't wrong
        const beat = pick([0.71, 1.34]);
        for (let t = beat; t < 3.2 && r.stage === 'go'; t += beat) {
          await this.rest(beat);
          if (r.stage === 'go') this.sound('tick', { vol: 1.4, pitch: 0.8 });
        }
        if (r.stage === 'go' && Math.random() < 0.6) this.mail();
        return;
      }
    }
  }

  private calmDown(): void {
    for (const f of this.fighters) {
      if (f.act !== 'dance') continue;
      f.act = this.r?.duel.includes(f) ? 'ready' : 'watch';
      f.p.fig.play(null);
      f.p.fig.mood(f.act === 'ready' ? 'stern' : 'smug');
      if (f.held) f.held.root.visible = true;
    }
  }

  /** Something that isn't NU. False = somebody pressed. */
  private async fool(r: Round, first: boolean): Promise<boolean> {
    if (!this.bag.length) this.bag = ['word', 'kurt', 'word', 'mail', 'word', 'guest', 'word', 'roll', 'bang'].sort(() => Math.random() - 0.5);
    const what = first ? 'word' : this.bag.shift()!;
    switch (what) {
      case 'word':
        if (Math.random() < 0.45) {
          this.put(r, { text: pick(T.wait) });
          if (!(await this.still(r, rand(0.5, 1.1)))) return false;
        }
        this.put(r, { text: this.fakeWord() }, true);
        return this.still(r, rand(0.5, 0.9));
      case 'kurt':
        this.comment(pick([DUEL.fup1, DUEL.fup2, DUEL.fup3, DUEL.fup4, DUEL.fup5, DUEL.fup6]), true);
        return this.still(r, rand(1.6, 2.6));
      case 'mail':
        this.mail();
        return this.still(r, 1);
      case 'guest': {
        const who = this.land.resident;
        if (!who || who.threat > 0) return true;
        const s = Math.random() < 0.5 ? -1 : 1;
        const at = new THREE.Vector3(s * 6.4, this.place === 'hav' ? this.deck : 0, -2.7);
        who.awake = 1;
        let hit = false;
        void who.strike(at, () => {
          hit = true;
          if (!this.alive) return;
          this.shake(0.8);
          this.sign.bump(1.4);
          this.sound('thud', { vol: 1.5, pitch: 0.5 });
          this.sound('boom', { vol: 0.4, pitch: 0.6 });
          this.dust(at, 2.2);
          if (this.phase === 'play' && !this.struck) {
            this.struck = true;
            this.comment(DUEL[`${this.place}_op`], true);
          }
        });
        const end = this.time + 4.5;
        await this.until(() => hit || r.stage !== 'wait' || this.time > end);
        return this.still(r, 0.7);
      }
      case 'roll':
        this.wanderT = 0;
        this.wanderDir = Math.random() < 0.5 ? -1 : 1;
        this.sound(this.place === 'hav' ? 'quack' : this.place === 'maane' ? 'beep' : 'wave', { vol: 0.5, pitch: this.place === 'stue' ? 1.7 : 1 });
        return this.still(r, 1.7);
      default:
        // a rocket went off a little early
        this.view.fx.flash = 0.75;
        this.sound('boom', { vol: 0.9, pitch: 0.8 });
        this.shake(0.5);
        this.show.stage.fx.confetti(Math.random() < 0.5 ? 300 : 1620, 330, 90, 1);
        return this.still(r, 0.8);
    }
  }
  private lastWord = '';
  private fakeWord(): string {
    const w = pick(T.fake.filter((x) => x !== this.lastWord));
    this.lastWord = w;
    return w;
  }

  /** Somebody writes at the worst possible time. */
  private mail(): void {
    const [icon, name, text] = pick(T.mail);
    const d = el('div', `du-mail${Math.random() < 0.5 ? ' left' : ''}`, `<i>${icon}</i><div><b>${esc(name)}</b><span>${esc(text)}</span></div>`);
    this.layer.appendChild(d);
    this.sound('phone', { vol: 1.2 });
    window.setTimeout(() => d.classList.add('out'), 2300);
    window.setTimeout(() => d.remove(), 2900);
  }

  /** A partner shouts something. */
  private heckle(f: Fighter): void {
    const r = this.r;
    const dark = r?.kind === 'moerke' && r.stage === 'go';
    if (!r || !(r.stage === 'wait' || dark) || f.cool > 0 || f.teased >= 3) return;
    f.teased++;
    f.cool = 1.2;
    f.shout = 0.7;
    f.p.fig.mood('happy', 0.9);
    const text = pick(dark || r.kind === 'hoens' ? T.numbers : T.heckle);
    f.p.fig.head.getWorldPosition(v0);
    const at = this.view.project(v0); // (under the face: over it are the names and the buttons)
    const d = el('div', `du-say ${f.p.team}${dark ? ' dark' : ''}`, esc(text));
    d.style.setProperty('--team', f.p.color);
    d.style.left = `${clamp(at.x, 170, 1750).toFixed(0)}px`;
    d.style.top = `${clamp(at.y + 24, 440, 800).toFixed(0)}px`;
    this.layer.appendChild(d);
    window.setTimeout(() => d.remove(), 1100);
    this.sound(pick(['quack', 'boing', 'zap', 'slap', 'whip', 'cluck', 'oink'] as const), { vol: dark ? 0.5 : 0.85, pitch: rand(0.8, 1.35) });
  }

  // ───────────────────────────── who was first? ─────────────────────────────

  protected press(p: Player, btn: Btn): void {
    const f = this.fighters.find((x) => x.p === p);
    if (f) this.act(f, btn);
  }

  private act(f: Fighter, btn: Btn): void {
    const r = this.r;
    if (!r) return;
    const way = DIRS.includes(btn);
    if (this.save && this.save.diver === f) {
      if (!way) this.dive();
      return;
    }
    if (!r.duel.includes(f)) {
      if (!way) this.heckle(f);
      return;
    }
    if (r.kind === 'pil') {
      if (r.stage !== 'go' || !way || r.press.has(f)) return;
      if (btn !== r.want) {
        r.stage = 'early';
        r.wrong = true;
        r.early = [f];
        r.earlyAt = this.time - 0.15;
        return;
      }
    } else if (way || btn === 'START' || btn === 'SELECT') return;
    if (r.stage === 'wait' || r.stage === 'early') {
      if (r.wrong || r.early.includes(f)) return;
      // too early! (the other one may well make the same mistake)
      r.stage = 'early';
      if (!r.early.length) r.earlyAt = this.time;
      r.early.push(f);
      return;
    }
    if (r.stage === 'done' && r.press.size && !r.press.has(f) && this.time - r.goAt < 2 && r.kind !== 'moerke') {
      // too late to win, but they'd like to know how close it was
      r.press.set(f, this.time - r.goAt);
      if (this.shownTimes) this.showTimes(r, this.shownTimes);
    }
    if (r.stage !== 'go' || r.press.has(f)) return;
    r.press.set(f, this.time - r.goAt);
    this.show.input.rumble(f.p.team, 0.3, 0.5, 90, f.p.slot);
    if (r.kind === 'moerke') this.sound('click', { vol: 1.2, pitch: f.side < 0 ? 1.2 : 0.8 });
    else {
      if (r.press.size === 1) {
        this.sound('gong', { vol: 0.8 });
        this.view.fx.flash = 0.3;
        this.shake(0.3);
        this.sign.bump(0.5);
      }
      f.arm = 0;
      f.act = 'ready';
      f.p.fig.play(null);
    }
  }

  /** How far a team is from perfect, in seconds: its reaction, or how wrong it guessed. (Infinity = hasn't pressed.) */
  private result(r: Round, t: TeamId): number {
    const list = r.duel.filter((f) => f.p.team === t);
    if (!list.every((f) => r.press.has(f))) return Infinity;
    const worst = Math.max(...list.map((f) => (r.kind === 'moerke' ? Math.abs(r.press.get(f)! - 5) : r.press.get(f)!)));
    return worst + r.slow[t];
  }

  private judge(r: Round): Verdict | null {
    const now = this.time - r.goAt;
    const [a, b] = [this.result(r, 'kids'), this.result(r, 'adults')];
    if (r.kind === 'moerke') {
      if ((a === Infinity || b === Infinity) && now < 9.5) return null;
    } else {
      if (a === Infinity && b === Infinity) return now > 4 ? { how: 'slow' } : null;
      // the slower team may still get there, if it has less to be added
      if (a === Infinity && now + r.slow.kids <= b) return null;
      if (b === Infinity && now + r.slow.adults <= a) return null;
    }
    if (a === b || Math.abs(a - b) < 0.013) return a === Infinity ? { how: 'slow' } : { how: 'tie' };
    return { how: 'hit', winner: a < b ? 'kids' : 'adults' };
  }

  protected tick(): void {
    const r = this.r;
    if (!r || r.out) return;
    if (r.stage === 'early' && this.time - r.earlyAt > 0.22) r.out = { how: r.wrong ? 'wrong' : 'early', who: r.early };
    else if (r.stage === 'go') r.out = this.judge(r);
  }

  protected think(p: Player): void {
    const r = this.r;
    const f = this.fighters.find((x) => x.p === p);
    if (!r || !f) return;
    const b = f.bot;
    if (!r.duel.includes(f)) {
      if (this.save?.diver === f) {
        if (this.save.state === 'open' && this.save.t >= b.save) this.act(f, 'A');
      } else if (r.stage === 'wait' && this.time > b.tease) {
        b.tease = this.time + rand(1.5, 5);
        this.act(f, 'A');
      }
    } else if (r.stage === 'wait') {
      if (this.time < b.early) return;
      b.early = Infinity;
      this.act(f, 'A');
    } else if (r.stage === 'go' && !r.press.has(f)) {
      const t = this.time - r.goAt;
      if (r.kind === 'moerke') {
        if (t >= b.dark) this.act(f, 'A');
      } else if (t >= b.react) this.act(f, !r.want ? 'A' : b.wrong ? DIRS[(DIRS.indexOf(r.want) + 1) % 4] : r.want);
    }
  }

  // ═════════════════════════════ what comes of it ═════════════════════════════

  /** Rounds in a row in which nobody has pressed. */
  private asleep = 0;

  private async finish(r: Round, out: Verdict): Promise<void> {
    const a = this.show.audio;
    this.tips(null);
    if (r.kind === 'musik' || r.kind === 'moerke') a.setMusic('duel', 0.2);
    if (r.kind === 'moerke') {
      this.setDark(false);
      this.sound('clack', { pitch: 1.3 });
    }
    a.setIntensity(0.55, 0.2);
    this.sign.mode = 'alarm';
    this.asleep = out.how === 'slow' ? this.asleep + 1 : 0;
    if (this.asleep > 4) {
      // (nobody has pressed anything for five rounds: they've gone to fetch more cake)
      const { kids, adults } = this.score;
      this.win(kids === adults ? null : kids > adults ? 'kids' : 'adults');
      return;
    }
    switch (out.how) {
      case 'slow':
        this.message(T.slow, 'warn', 1.6);
        this.comment(DUEL.slow, true);
        this.showEyes(null);
        for (const f of this.fighters) {
          f.p.fig.play('sad');
          this.take(f);
        }
        await this.rest(2.2);
        return;
      case 'early':
      case 'wrong':
        await this.ownFace(r, out.who, out.how);
        break;
      case 'tie':
        await this.tie(r);
        break;
      case 'hit':
        await this.strike(r, out.winner);
        break;
    }
    if (this.phase !== 'play') return;
    const won = TEAM_IDS.find((t) => this.score[t] >= CONFIG.games.duelToWin);
    if (won) {
      await this.rest(1.1);
      this.win(won);
      return;
    }
    // back to the whole picture, while they get on their feet again
    const end = this.time + 5;
    await this.until(() => this.fighters.every((f) => !f.busy) || this.time > end);
    for (const f of this.fighters) f.p.fig.play(null);
  }

  private take(f: Fighter): void {
    if (f.held) f.held.root.visible = false;
    f.held = null;
  }

  /** Too early, or the wrong way: then you get it yourself. */
  private async ownFace(r: Round, who: Fighter[], how: 'early' | 'wrong'): Promise<void> {
    this.showEyes(null);
    const both = who.some((f) => f.p.team === 'kids') && who.some((f) => f.p.team === 'adults');
    this.sound('buzz', { vol: 0.8 });
    this.message(how === 'wrong' ? T.wrong : T.early, 'warn', 1.7, both ? '' : who.map((f) => f.p.name).join(' & '));
    this.sound('glitch', { vol: 0.4 });
    const f = who[0];
    const D = this.deck;
    const x = both ? 0 : f.side * FRONT;
    if (!both) {
      const s = f.side;
      this.focusAt = new THREE.Vector3(x, D + 2.4, 0);
      this.look(v0.set(x - s * 2.6, D + 2.9, 8.8), v1.set(x - s * 0.7, D + 2.5, 0), 34, 0);
      this.look(v0.set(x - s * 1.9, D + 2.8, 7.4), v1.set(x - s * 0.4, D + 2.45, 0), 34, 1.2);
    }
    for (const w of who) {
      w.self = true;
      w.arm = 0;
      w.p.fig.mood('wow');
    }
    for (const o of this.fighters) if (!who.includes(o)) this.enjoy(o, 0.5);
    // it takes a moment before they understand what they've done
    await this.until(() => who.every((w) => w.arm > 0.62));
    if (this.phase !== 'play') return;
    for (const w of who) this.hit(w, w.held!, r.last);
    if (!both) this.addPoints(otherTeam(f.p.team), 1);
    this.comment(both ? DUEL.both : how === 'wrong' ? DUEL.wrong : r.word ? DUEL.early2 : pick([DUEL.early1, DUEL.early3, DUEL.early4]), true);
    await this.rest(both ? 0.9 : 1.25);
    this.focusAt = null;
    this.release(2.6);
  }

  private enjoy(f: Fighter, delay = 0): void {
    void this.tl.wait(delay).then(() => {
      if (f.stunt.on || this.phase !== 'play') return;
      f.act = 'joy';
      this.take(f);
      f.p.fig.play(pick(['laugh', 'cheer', 'clap', 'point'] as const));
      f.p.fig.mood(Math.random() < 0.3 ? 'star' : 'happy', 2.5);
    });
  }

  /** Both at the very same time: what they throw meets in the middle. */
  private async tie(r: Round): Promise<void> {
    this.showEyes(null);
    this.showTimes(r);
    const two = [r.front.kids, r.front.adults];
    await this.letGo(two);
    if (this.phase !== 'play') return;
    const D = this.deck;
    this.look(v0.set(0, D + 2.9, 10.5), v1.set(0, D + 2.9, 0), 38, 0);
    this.look(v0.set(0, D + 2.9, 7.6), v1.set(0, D + 3, 0), 38, 1.6);
    this.focusAt = new THREE.Vector3(0, D + 3, 0);
    const shots = two.map((f, i) => this.launch(f, two[1 - i], 0));
    this.flying = shots;
    this.slowmo(0.25, 0.9);
    this.sound('whoosh', { pitch: 0.45, vol: 0.9 });
    await this.tl.tween(0.95, (v) => shots.forEach((s) => this.glide(s, v * 0.5)), ease.linear);
    this.flying = [];
    if (this.phase !== 'play') return;
    v2.copy(shots[0].th.root.position).add(shots[1].th.root.position).multiplyScalar(0.5);
    for (const s of shots) s.th.root.visible = false;
    this.view.fx.flash = 0.8;
    this.view.fx.chroma = 1.6;
    this.shake(0.9);
    this.bang(v2.clone(), T.tie);
    this.splatter(v2, 1.8);
    this.sound('boom', { vol: 0.8, pitch: 1.2 });
    this.comment(DUEL.tie, true);
    await this.rest(0.25);
    for (const f of this.fighters) this.smear(f, 1);
    this.sound(this.place === 'maane' ? 'svup' : 'splat');
    for (const f of this.fighters) f.p.fig.mood('dizzy', 2);
    this.release(2);
    this.focusAt = null;
    await this.rest(1.8);
  }

  /** It flies! */
  private async strike(r: Round, winner: TeamId): Promise<void> {
    const lose = otherTeam(winner);
    const from = r.kind === 'alle' ? r.duel.filter((f) => f.p.team === winner) : [r.front[winner]];
    const at = r.kind === 'alle' ? r.duel.filter((f) => f.p.team === lose) : [r.front[lose]];
    let quick: string | null = null;
    if (r.kind === 'moerke') {
      // first everybody sees how wrong they were
      this.showTimes(r, winner);
      this.sound('drumroll', { vol: 0.5 });
      await this.rest(1.1);
      if (this.phase !== 'play') return;
      const best = this.result(r, winner) - r.slow[winner];
      quick = best < 0.3 ? DUEL.dark1 : best > 2 ? DUEL.dark2 : null;
      this.sound('gong', { vol: 0.8 });
    } else {
      const best = Math.max(...from.map((f) => r.press.get(f)!));
      void this.tl.wait(0.35).then(() => this.showTimes(r, winner));
      if (best < 0.24) quick = DUEL.fast;
    }
    await this.letGo(from);
    if (this.phase !== 'play') return;
    this.showEyes(null);
    for (const f of from) this.show.state.count(f.p.member, 'hits');

    // how it flies: the same speed all the way, hanging in the air, or like a rocket
    const how = r.n === 0 ? 'plain' : pick(['plain', 'hang', 'fast'] as const);
    const diver = r.kind !== 'alle' && this.saves[lose] > 0 ? r.back[lose] : null;
    const secs = r.last ? 2 : (how === 'hang' ? 1.95 : how === 'fast' ? 1.3 : 1.65) - (diver ? 0 : 0.25);
    const u = (v: number) => (how === 'hang' ? v + 0.115 * Math.sin(v * Math.PI * 2) : how === 'fast' ? v * v * 0.55 + v * 0.45 : v);
    const shots = from.map((f, i) => this.launch(f, at[i % at.length], i));
    this.flying = shots;
    const lead = shots[0];
    if (diver) this.openRescue(diver, at[0], secs);
    this.slowmo(0.2, secs);
    this.show.audio.setIntensity(0.05, 0.2);
    this.sound('whip');
    this.sound('whoosh', { pitch: 0.4, vol: 1 });
    for (let t = 0.25; t < secs - 0.2; t += 0.42) this.sound('heart', { delay: t, vol: 0.9 });
    for (const t of at) t.p.fig.mood('wow');
    for (const f of from) f.p.fig.mood('smug');
    const chase = r.last || how === 'fast' || (r.n > 1 && Math.random() < 0.3);
    this.focusAt = new THREE.Vector3();
    let cut = false;
    await this.tl.tween(
      secs,
      (v) => {
        const k = clamp(u(v), 0, 1);
        shots.forEach((s, i) => this.glide(s, clamp(k * (1 + i * 0.04) - i * 0.04, 0, 1)));
        for (const t of at) {
          t.flinch = smooth(v, 0.15, 0.9);
          if (v > 0.55 && !t.stunt.on) t.p.fig.mood('scream');
        }
        if (this.save) this.save.t = v * secs;
        this.follow(lead, k, chase && v < 0.62, !cut);
        cut = true;
        // and then the last bit from the side, so everybody sees what happens
        if (chase && v >= 0.62 && v < 0.62 + 0.05) cut = false;
      },
      ease.linear,
    );
    this.flying = [];
    if (this.phase !== 'play') return;
    const s = this.save;
    s?.root.classList.add('out');
    const saved = s?.state === 'good';
    this.view.fx.chroma = 1.4;
    if (s && saved) {
      this.saves[lose]--;
      this.showSaves(lose, true);
      this.show.state.count(s.diver.p.member, 'saves');
      this.hit(s.diver, lead.th, r.last, true);
      this.message(T.save, 'good', 1.6, s.diver.p.name);
      this.sound('tada', { delay: 0.15 });
      this.comment(pick([DUEL.save1, DUEL.save2, DUEL.save3]), true);
      const friend = at[0];
      friend.flinch = 0;
      this.enjoy(friend, 0.7);
      for (const f of this.fighters) if (f.p.team === winner) f.p.fig.play('shock');
    } else {
      shots.forEach((x) => this.hit(x.target, x.th, r.last));
      this.addPoints(winner, 1);
      for (const f of this.fighters) if (f.p.team === winner) this.enjoy(f, 0.35);
      if (s?.state === 'early') this.comment(DUEL.dive1);
      else if (s?.state === 'late') this.comment(DUEL.dive2);
      else if (quick) this.comment(quick, r.kind === 'moerke');
      else {
        const [a, b] = [this.result(r, 'kids'), this.result(r, 'adults')];
        if (Math.abs(a - b) < 0.05) this.comment(DUEL.close);
      }
    }
    const x = lead.dir * FRONT;
    const D = this.deck;
    this.focusAt = new THREE.Vector3(x, D + 2, 0);
    this.look(v0.set(x - lead.dir * 1.2, D + 3.1, 10.5), v1.set(x + lead.dir * 0.4, D + 2.3, 0), 37, 5);
    await this.rest(1.2);
    this.focusAt = null;
    this.release(2.4);
    s?.root.remove();
    this.save = null;
  }

  // ───────────────────────────── through the air ─────────────────────────────

  private launch(f: Fighter, target: Fighter, i: number): Flight {
    const th = f.held!;
    f.held = null;
    return { th, from: th.root.position.clone(), target, dir: -f.side, z: i * 0.55, spin: this.place === 'hav' ? -f.side * (th === f.big ? 1 : 2) * Math.PI * 2 : 0, lift: 0.55 };
  }

  /** The middle of somebody's face, and which way it looks. */
  private face(f: Fighter, out: THREE.Vector3, ahead = 0): THREE.Vector3 {
    f.p.fig.head.updateWorldMatrix(true, false);
    return f.p.fig.head.localToWorld(out.set(0, 0.42, 0.43 + ahead));
  }

  /** `k` = how far it has come. */
  private glide(s: Flight, k: number): void {
    const { root } = s.th;
    this.face(s.target, v0, 0.1);
    // somebody has thrown themselves in front: then it's their face it meets
    if (this.save?.state === 'good') {
      this.face(this.save.diver, v1);
      v0.lerp(v1, smooth(k, 0.45, 0.95));
    }
    v0.x -= s.dir * s.th.r * 0.8;
    const x = lerp(s.from.x, v0.x, k);
    const y = lerp(s.from.y, v0.y, k) + 4 * s.lift * k * (1 - k);
    const z = lerp(s.from.z, v0.z, k) + Math.sin(k * Math.PI) * s.z;
    v1.set(x, y, z).sub(root.position);
    root.position.set(x, y, z);
    root.scale.setScalar(1);
    const slope = (v0.y - s.from.y + 4 * s.lift * (1 - 2 * k)) / Math.max(1, Math.abs(v0.x - s.from.x));
    if (s.th.noseFirst) {
      v1.set(s.dir, slope, 0).normalize();
      root.quaternion.setFromUnitVectors(Y, v1).multiply(q0.setFromAxisAngle(Y, k * 9));
    } else {
      // a cod turns over in the air, and arrives with the broad side first
      root.quaternion.setFromAxisAngle(Z, (s.dir > 0 ? 0 : Math.PI) + s.spin * k + s.dir * Math.PI * 0.42 * k);
      if (s.dir < 0) root.quaternion.multiply(q0.setFromAxisAngle(X, Math.PI));
    }
    s.th.update(this.time * 0.55);
    if (Math.random() < 0.7 && this.place !== 'maane') {
      if (this.cream) this.cream.throw(root.position, v2.set(-s.dir * rand(0, 2), rand(0.5, 2.5), rand(-1, 1)), rand(0.03, 0.08), '#fff7e8');
      this.spray?.drop(x, y, z, -s.dir * rand(0, 3), rand(0, 3), rand(-1.5, 1.5), rand(0.04, 0.09));
    } else if (this.place === 'maane') this.glow.emit(root.position, { count: 1, jitter: 0.2, vel: v2.set(-s.dir * 2, 0, 0), colors: ['#7df6ff', '#ff7be0', '#ffffff'], size: [0.12, 0.3], life: [0.5, 1.1], drag: 1.5 });
  }

  /** The camera flies along: beside it, or right behind it towards the face. */
  private follow(s: Flight, k: number, chase: boolean, cut: boolean): void {
    const p = s.th.root.position;
    const D = this.deck;
    this.focusAt!.copy(p);
    if (chase) {
      const r = s.th.r;
      this.face(s.target, v2);
      this.look(v0.set(p.x - s.dir * (3 + r * 1.5), p.y + 1.15 + r * 0.7, p.z + 2.7 + r * 0.8), v1.set(lerp(p.x, v2.x, 0.62), lerp(p.y, v2.y, 0.6) - 0.35, lerp(p.z, v2.z, 0.62)), 44, cut ? 0 : 16);
      this.focusAt!.lerp(v2, 0.55);
      this.view.fx.zoom = 0.1;
    } else {
      this.view.fx.zoom = 0;
      this.look(v0.set(p.x + s.dir * 0.5, D + 2.75, 8.5 - k * 1.3), v1.set(p.x + s.dir * (1.5 - k * 0.4), lerp(p.y, D + 2.6, 0.55), 0), 37, cut ? 0 : 13);
    }
  }

  // ───────────────────────────── the rescue ─────────────────────────────

  private openRescue(diver: Fighter, target: Fighter, secs: number): void {
    const green = fair.of('duelRescue', diver.p.team, this.r?.tilt);
    const root = el('div', `du-ring ${diver.p.team}`, `<svg viewBox="-100 -100 200 200"><circle class="goal" r="58"/><circle class="close" r="58"/></svg>${this.button(diver)}<b>${T.rescue} ${esc(target.p.name.toUpperCase())}!</b><span>${esc(diver.p.name)}</span>`);
    root.style.setProperty('--team', diver.p.color);
    this.layer.appendChild(root);
    this.save = { diver, target, t: 0, T: secs, green, state: 'open', root };
    diver.bot.save = secs - DIVE + (Math.random() < 0.6 ? rand(-0.18, 0.18) : rand(-0.6, 0.5));
    diver.act = 'ready';
  }

  private dive(): void {
    const s = this.save!;
    if (s.state !== 'open' || s.t < 0.35 || s.t > s.T) return;
    const off = s.t - (s.T - DIVE);
    s.state = Math.abs(off) <= s.green / 2 ? 'good' : off < 0 ? 'early' : 'late';
    s.root.classList.add(s.state);
    const f = s.diver;
    const S = f.side;
    this.sound('swoosh-up', { pitch: 1.3 });
    this.show.input.rumble(f.p.team, 0.5, 0.8, 160, f.p.slot);
    f.p.fig.mood('effort');
    f.quick = true;
    f.busy = true;
    f.stunt.grab();
    // flying like a superhero: head first, arms ahead
    const aim = new THREE.Quaternion().setFromAxisAngle(Y, -S * (Math.PI / 2 - 0.2)).multiply(q0.setFromAxisAngle(X, 1.36));
    f.p.fig.pose({ a0: [-2.85, 0.2], a1: [-2.85, 0.2], l0: [0.25, 0.12], l1: [-0.1, 0.12], hx: -1.05 });
    if (s.state === 'good') {
      const from = f.stunt.at.clone();
      const turn = f.stunt.turn.clone();
      const to = new THREE.Vector3(S * (FRONT - 0.25), this.deck + 2.62, 1.15);
      const over = new THREE.Vector3((from.x + to.x) / 2, to.y + 1.5, 0.9);
      void this.tl.tween(Math.max(0.1, s.T - s.t), (v) => {
        if (f.stunt.mode !== 'held') return;
        const a = 1 - v;
        f.stunt.at.set(0, 0, 0).addScaledVector(from, a * a).addScaledVector(over, 2 * a * v).addScaledVector(to, v * v);
        f.stunt.turn.slerpQuaternions(turn, aim, Math.min(1, v * 1.8));
      }, ease.linear);
      return;
    }
    // too early or too late: a very fine belly flop
    f.stunt.flail = 0;
    f.stunt.launch(v0.set(-S * 8.6, 6.4, 1.6), v1.set(0, 0, 0));
    f.stunt.aim = aim;
    f.stunt.gravity = 26;
    void this.run(() => this.recover(f));
  }

  private drawRing(): void {
    const s = this.save;
    if (!s) return;
    const best = s.T - DIVE;
    const c = s.root.querySelector<SVGCircleElement>('.close')!;
    if (s.state === 'open') {
      const k = (best - s.t) / best;
      c.setAttribute('r', (58 * Math.max(0.3, 1 + k * 1.9)).toFixed(1));
      const on = Math.abs(s.t - best) <= s.green / 2;
      s.root.classList.toggle('green', on);
      if (s.t > best + s.green / 2 + 0.1) s.root.classList.add('gone');
    }
  }

  // ───────────────────────────── bull's eye ─────────────────────────────

  /** It lands in somebody's face. */
  private hit(f: Fighter, th: Thing, big: boolean, diving = false): void {
    const at = this.face(f, v3).clone();
    th.root.visible = false;
    if (f.held === th) f.held = null;
    this.drop(f);
    f.flinch = 0;
    f.quick = false;
    this.show.state.count(f.p.member, 'taken');
    this.smear(f, big ? 3 : 1);
    this.bang(at, pick(T.bang[this.place]));
    this.splatter(at, big ? 2.2 : 1);
    this.hitStop(0.09);
    this.slowmo(0.3, 0.55);
    this.shake(big ? 1.2 : 0.6);
    this.view.fx.flash = big ? 0.7 : 0.25;
    this.sign.bump(big ? 1.5 : 0.7);
    this.show.input.rumble(f.p.team, 1, 1, big ? 700 : 350, f.p.slot);
    if (this.place === 'stue') {
      this.sound('splat', { vol: 1.3, pitch: big ? 0.7 : 1 });
      const d = this.dishes.find((x) => !x.on && x.t <= 0);
      if (d && !big) {
        d.on = f;
        d.t = 0.42;
      }
      if (big || Math.random() < 0.5) this.lens('cream');
    } else if (this.place === 'hav') {
      this.sound('slap', { vol: 1.3, pitch: big ? 0.6 : 0.9 });
      this.sound('splat', { vol: 0.7, pitch: 1.2 });
    } else this.sound('svup', { vol: 1.4, pitch: big ? 0.6 : 1 });
    if (big) this.sound('boom', { vol: 0.8, pitch: 0.7 });
    const s = f.side;
    const k = big ? 1.4 : 1;
    const mate = this.fighters.find((x) => x !== f && x.p.team === f.p.team);
    f.bowls = mate && !mate.busy && !diving && this.r?.kind !== 'alle' && (big || Math.random() < 0.3) ? mate : null;
    const v = v0;
    if (this.place === 'stue') f.bowls ? v.set(s * 5.4, 4.6, 0.8) : v.set(s * 0.9, 5.9 * k, diving ? 2.2 : 3.3);
    else if (this.place === 'hav') {
      this.boards[s < 0 ? 0 : 1].v -= 6;
      f.bowls ? v.set(s * 5.2, 4.8, 0.7) : v.set(-s * 0.5, 6.4 * k, diving ? 2.4 : 4.4);
    } else f.bowls ? v.set(s * 5.6, 2.2, 0.4) : v.set(s * 5.2 * k, 5.2, 0.7);
    this.tumble(f, v);
  }

  /** Head over heels – and up again by itself (see recover). */
  private tumble(f: Fighter, vel: THREE.Vector3): void {
    const s = f.side;
    f.p.fig.play(null);
    f.p.fig.mood(this.place === 'stue' ? 'dizzy' : 'scream');
    f.busy = true;
    f.run = null;
    f.sweat = -1;
    f.stunt.flail = 1;
    f.stunt.gravity = this.place === 'maane' ? 1.1 : this.land.theme.gravity;
    f.stunt.grab();
    f.stunt.launch(vel, this.place === 'stue' ? v1.set(vel.z * 0.8, 0, -s * 3.2) : this.place === 'hav' ? v1.set(3.2, 1.5 * s, -s * 2.4) : v1.set(0.7, 1.2 * s, -s * 2.5));
    void this.run(() => this.recover(f));
  }

  /** They fly into their own partner. */
  private bowlOver(f: Fighter, mate: Fighter): void {
    f.bowls = null;
    if (mate.busy || mate.stunt.on) return;
    const s = f.side;
    mate.p.fig.head.getWorldPosition(v3);
    this.sound('pin', { vol: 1.1 });
    this.sound('bump', { vol: 1.2 });
    this.shake(0.7);
    this.hitStop(0.06);
    this.bang(v3, 'BONK!');
    this.bits.emit(v3, { count: 14, spread: 6, colors: ['#ffe14d', '#ffffff'], size: [0.2, 0.45], life: [0.5, 1], gravity: 9, drag: 1.4 });
    f.stunt.vel.x *= 0.3;
    this.tumble(mate, this.place === 'stue' ? v0.set(s * 2.8, 5.2, 2.4) : this.place === 'hav' ? v0.set(s * 0.9, 5.2, 4.8) : v0.set(s * 5.8, 3.4, 0.5));
  }

  /** What they were about to throw themselves lands on the ground. */
  private drop(f: Fighter): void {
    const th = f.held;
    f.held = null;
    if (th?.root.visible) this.loose.push({ th, v: new THREE.Vector3(-f.side * rand(0.5, 2), rand(2, 4), rand(1.5, 3)), w: f.side * rand(1.5, 4), t: 0, gone: false });
  }

  private moveLoose(dt: number): void {
    for (const l of this.loose) {
      const { root, r } = l.th;
      const p = root.position;
      l.t += dt;
      l.v.y -= (this.place === 'maane' ? 0.7 : 24) * dt;
      p.addScaledVector(l.v, dt);
      root.quaternion.premultiply(q0.setFromAxisAngle(Z, l.w * dt));
      l.th.update(this.time);
      if (this.place === 'maane') {
        root.scale.setScalar(clamp(4 - l.t, 0.001, 1));
        l.gone = l.t > 4;
        continue;
      }
      const g = this.ground(p.x, p.z);
      if (p.y > g + r * 0.35) continue;
      if (this.place === 'hav' && g > this.sea) {
        // the cod knows the way home
        p.y = g + r * 0.35;
        l.v.set(rand(-1, 1), 5.5, 4.6);
        this.sound('slap', { vol: 0.6, pitch: 1.3 });
        continue;
      }
      l.gone = true;
      if (this.place === 'hav') {
        this.splash(p.x, p.z, 0.6);
        this.sound('splash', { vol: 0.6, pitch: 1.4 });
      } else {
        this.splatter(p, 0.55);
        this.sound('splat', { vol: 0.6, pitch: 1.3 });
      }
    }
    for (const l of this.loose) if (l.gone) l.th.root.visible = false;
    this.loose = this.loose.filter((l) => !l.gone);
  }

  /** Down, and up again – in the way that belongs to the place. */
  private async recover(f: Fighter): Promise<void> {
    const { stunt } = f;
    const { fig } = f.p;
    const home = f.side * -(Math.PI / 2 - 0.5);
    if (this.place === 'maane' && f.stunt.gravity < 5) {
      const s = f.side;
      let end = this.time + 1.9;
      await this.until(() => Math.abs(stunt.at.x) > 12.5 || this.time > end);
      if (this.phase !== 'play') return;
      // all the way round: past the Earth, far away and small …
      stunt.grab();
      const spin = new THREE.Vector3(0.4, 0.3, -s).normalize();
      const trip = (secs: number, path: (v: number) => void) =>
        this.tl.tween(secs, (v) => {
          if (stunt.mode !== 'held') return;
          path(v);
          stunt.turn.premultiply(q0.setFromAxisAngle(spin, 0.09)).normalize();
          fig.pose({ a0: [-0.2, 1.9 + Math.sin(this.time * 14) * 0.6], a1: [-0.2, 1.4], l0: [0.4, 0.2], l1: [-0.3, 0.2] }, 0.3);
        }, ease.linear);
      if (!this.wentRound) {
        this.sound('whistle', { pitch: 0.5, vol: 0.5 });
        await trip(1.3, (v) => stunt.at.set(s * 40 * (1 - v * 2), 24 + Math.sin(v * Math.PI) * 5, -58));
      }
      // … and home from the other side
      const land = new THREE.Vector3(s * BACK, this.ground(s * BACK, 0.6) + 1.02 * SIZE, 0.6);
      await trip(1.25, (v) => stunt.at.set(lerp(-s * 15, land.x, v), lerp(8, land.y, v * v), lerp(3, land.z, v)));
      if (!this.wentRound && this.phase === 'play') this.comment(DUEL.round);
      this.wentRound = true;
      if (stunt.mode !== 'held') return;
      this.sound('thud', { vol: 0.8 });
      this.dust(v0.set(land.x, 0, land.z), 1.4, '#d9d4e6', 18);
      stunt.rise(home);
      end = this.time + 1;
      await this.until(() => !stunt.on || this.time > end);
    } else {
      let wet = false;
      let down = false;
      stunt.onLand = (hard) => {
        if (this.place === 'hav' && this.ground(stunt.at.x, stunt.at.z) <= this.sea + 0.01) {
          wet = true;
          stunt.grab();
          return true;
        }
        if (!down) {
          down = true;
          fig.mood('dizzy');
          this.sound('thud', { vol: Math.min(1.4, hard * 0.14) });
          this.dust(v0.set(stunt.at.x, this.ground(stunt.at.x, stunt.at.z), stunt.at.z), 1.1, this.place === 'maane' ? '#d9d4e6' : '#e9d9c4', 16);
          this.shake(0.3);
        }
        return false;
      };
      const end = this.time + 4;
      await this.until(() => wet || stunt.mode === 'lie' || !stunt.on || this.time > end);
      stunt.onLand = null;
      if (this.phase !== 'play') return;
      if (wet) await this.outOfTheSea(f, home);
      else {
        await this.rest(0.8);
        if (this.phase !== 'play' || stunt.mode !== 'lie') return;
        stunt.rise(home);
        this.sound('boing', { vol: 0.5, pitch: 1.2 });
        const by = this.time + 1.2;
        await this.until(() => !stunt.on || this.time > by);
      }
    }
    if (this.phase !== 'play') return;
    fig.mood('dizzy', 0.8);
    f.quick = false;
    f.busy = false;
  }
  private wentRound = false;

  /** Splash! … and a geyser throws them back on the jetty. */
  private async outOfTheSea(f: Fighter, home: number): Promise<void> {
    const { stunt } = f;
    const { fig } = f.p;
    const at = stunt.at.clone();
    this.splash(at.x, at.z, 1.3);
    this.sound('splash', { vol: 1.3 });
    if (Math.random() < 0.6) this.lens('water');
    if (Math.random() < 0.35) this.comment(DUEL.wet);
    await this.tl.tween(0.28, (v) => stunt.mode === 'held' && (stunt.at.y = at.y - v * 3.4), ease.linear);
    fig.root.visible = false;
    await this.rest(0.35);
    fig.root.visible = true;
    if (this.phase !== 'play' || stunt.mode !== 'held') return;
    const jet = this.jets[f.p.index];
    jet.o.position.set(at.x, this.sea - 0.2, at.z);
    jet.to = 4.6;
    this.sound('launch', { vol: 0.5, pitch: 1.3 });
    this.splash(at.x, at.z, 0.9);
    fig.mood('wow');
    const up = new THREE.Quaternion().setFromAxisAngle(Y, 0);
    const from = stunt.turn.clone();
    await this.tl.tween(0.95, (v) => {
      if (stunt.mode !== 'held') return;
      stunt.at.y = this.sea + jet.h + 1.05;
      stunt.turn.slerpQuaternions(from, up, Math.min(1, v * 2.5)).premultiply(q0.setFromAxisAngle(Y, v * 5));
      fig.pose({ a0: [-0.3, 2.2 + Math.sin(this.time * 20) * 0.35], a1: [-0.3, 2.2 - Math.sin(this.time * 20) * 0.35], l0: [-1.45, 0.25], l1: [-1.45, 0.25], hx: -0.15 }, 0.3);
    }, ease.linear);
    jet.to = 0;
    const a = stunt.at.clone();
    const t0 = stunt.turn.clone();
    const t1 = new THREE.Quaternion().setFromAxisAngle(Y, home);
    const land = new THREE.Vector3(f.side * BACK, this.deck + 1.02 * SIZE, 0.6);
    await this.tl.tween(0.55, (v) => {
      if (stunt.mode !== 'held') return;
      stunt.at.lerpVectors(a, land, v);
      stunt.at.y += Math.sin(v * Math.PI) * 1.3;
      stunt.turn.slerpQuaternions(t0, t1, v);
      fig.pose({ a0: [-0.4, 1.7], a1: [-0.4, 1.7], l0: [-0.4, 0.2], l1: [0.3, 0.2] }, 0.25);
    }, ease.linear);
    if (this.phase !== 'play') return;
    stunt.stand(land.x, this.deck, land.z, home);
    this.sound('thud', { vol: 0.6 });
    this.spray?.crown(v0.set(land.x, this.deck, land.z), 16, 2.6, 3.4, 0.07);
  }

  private splash(x: number, z: number, k: number): void {
    v0.set(x, this.sea, z);
    this.spray?.crown(v0, Math.round(46 * k), 4.6 * k, 9.5 * k, 0.15, 0.7);
    this.spray?.crown(v0, Math.round(24 * k), 1.8, 13 * k, 0.12, 0.3);
    const r = this.ripples.reduce((a, b) => (a.t > b.t ? a : b));
    r.t = 0;
    r.m.position.set(x, this.sea + 0.12, z);
  }

  /** It stays on them: the more they've been hit, the worse they look. */
  private smear(f: Fighter, n: number): void {
    for (let i = 0; i < n && f.hits < f.stains.length; i++) f.stains[f.hits++].root.visible = true;
  }

  private splatter(at: THREE.Vector3, k: number): void {
    if (this.place === 'stue') {
      this.cream!.crown(at, Math.round(52 * k), 6.5 * Math.sqrt(k), 0.085, '#fff7e8');
      this.cream!.crown(at, Math.round(9 * k), 4.5, 0.17 * Math.sqrt(k), '#fff7e8');
      this.cream!.crown(at, Math.round(4 * k), 6, 0.13, '#e01f35');
    } else if (this.place === 'hav') this.spray!.crown(at, Math.round(38 * k), 4, 5, 0.1);
    this.bits.emit(at, { count: Math.round(16 * k), spread: 7, colors: ['#ffe14d', '#ffffff', '#ff7ab8', '#7df6ff'], size: [0.2, 0.4], life: [0.6, 1.2], gravity: this.place === 'maane' ? 2 : 14, drag: 1.2 });
    if (this.place === 'maane') this.glow.emit(at, { count: 30, spread: 6, colors: ['#7df6ff', '#ff7be0', '#ffffff'], size: [0.15, 0.4], life: [0.4, 0.9], drag: 2.5 });
  }

  /** A word as big as the sound. */
  private bang(at: THREE.Vector3, text: string): void {
    const s = this.view.project(at);
    const d = el('div', 'du-bang', `<b>${esc(text)}</b>`);
    d.style.left = `${clamp(s.x, 380, 1540).toFixed(0)}px`;
    d.style.top = `${clamp(s.y - 60, 300, 760).toFixed(0)}px`;
    d.style.setProperty('--r', `${rand(-14, 14).toFixed(0)}deg`);
    this.layer.appendChild(d);
    window.setTimeout(() => d.remove(), 1300);
  }

  /** Some of it lands on the camera. */
  private lens(what: 'cream' | 'water' | null): void {
    if (!what) return;
    for (let i = 0; i < (what === 'cream' ? 7 : 16); i++) {
      const big = what === 'cream' ? rand(70, 230) : rand(18, 70);
      const d = el('i', what);
      const side = Math.random() < 0.5 ? rand(-40, 560) : rand(1300, 1880);
      d.style.cssText = `left:${side.toFixed(0)}px;top:${rand(-20, 760).toFixed(0)}px;width:${big.toFixed(0)}px;height:${(big * rand(0.8, 1.25)).toFixed(0)}px;border-radius:${rand(38, 62).toFixed(0)}% ${rand(38, 62).toFixed(0)}% ${rand(38, 62).toFixed(0)}% ${rand(38, 62).toFixed(0)}% / ${rand(38, 62).toFixed(0)}%;--fall:${rand(120, 520).toFixed(0)}px;animation-delay:${rand(0, 0.12).toFixed(2)}s`;
      this.ui.lens.appendChild(d);
      window.setTimeout(() => d.remove(), 3300);
    }
  }

  // ═════════════════════════════ pictures on top ═════════════════════════════

  /** Two close-ups of their eyes, like in the films. */
  private showEyes(r: Round | null): void {
    const on = !!r;
    if (r) {
      TEAM_IDS.forEach((t, i) => {
        const f = r.front[t];
        this.eyes[i].on = true;
        const e = this.ui.eye[t];
        e.classList.add('on');
        const who = r.kind === 'alle' ? r.duel.filter((x) => x.p.team === t) : [f];
        e.innerHTML = `<div>${who.map((x) => `<b>${esc(x.p.name)}</b>${r.kind === 'pil' ? '<em class="btn-dot stick">🕹️</em>' : this.button(x)}`).join(' ')}</div>`;
      });
      this.eyeWho = [r.front.kids, r.front.adults];
    }
    const from = this.eyeK;
    if (from === (on ? 1 : 0)) return;
    void this.tl.tween(on ? 0.4 : 0.16, (v) => (this.eyeK = lerp(from, on ? 1 : 0, v)), on ? ease.outBack : ease.inQuad).then(() => {
      if (this.eyeK > 0.01) return;
      for (const o of this.eyes) o.on = false;
      for (const t of TEAM_IDS) this.ui.eye[t].classList.remove('on');
    });
  }
  private eyeWho: Fighter[] = [];

  private placeEyes(): void {
    if (!this.eyes.some((o) => o.on)) return;
    const h = 0.2 * Math.max(0, this.eyeK);
    TEAM_IDS.forEach((t, i) => {
      const o = this.eyes[i];
      const f = this.eyeWho[i];
      if (!f) return;
      // (on the Moon the sun is right in the parents' faces)
      o.fx.dark = this.place === 'maane' && i ? 0.36 : 0;
      o.fx.spot.set(-5, -5, 0.0001);
      o.rect.x = i ? 0.7 : 0.03;
      o.rect.w = 0.27;
      o.rect.y = 0.735 - h / 2;
      o.rect.h = h;
      f.p.fig.head.updateWorldMatrix(true, false);
      f.p.fig.head.localToWorld(v0.set(0, 0.45, 0.2));
      f.p.fig.head.getWorldQuaternion(q0);
      v1.set(0, 0, 1).applyQuaternion(q0);
      v1.y = 0;
      v1.normalize();
      o.cam.fov = 13.2 * Math.max(0.05, h / 0.2);
      o.cam.position.copy(v0).addScaledVector(v1, 3.2);
      o.cam.position.y -= 0.12;
      o.cam.lookAt(v0);
      const r = this.view.frameRect(this.view.count + i);
      const e = this.ui.eye[t];
      e.style.left = `${r.x.toFixed(1)}px`;
      e.style.top = `${r.y.toFixed(1)}px`;
      e.style.width = `${r.w.toFixed(1)}px`;
      e.style.height = `${r.h.toFixed(1)}px`;
    });
  }

  private shownTimes: TeamId | null = null;
  /** How fast they were. */
  private showTimes(r: Round | null, winner?: TeamId): void {
    this.shownTimes = r && winner ? winner : null;
    for (const t of TEAM_IDS) {
      const d = this.ui.time[t];
      d.classList.toggle('on', !!r);
      if (!r) continue;
      const list = r.duel.filter((f) => f.p.team === t);
      const n = (x: number) => x.toFixed(2).replace('.', ',');
      const extra = r.slow[t];
      d.classList.toggle('best', t === winner);
      d.innerHTML = list
        .map((f) => {
          const x = r.press.get(f);
          return `<div><span>${esc(f.p.name)}</span><b>${x === undefined ? '–' : n(x)}</b><i>${x === undefined ? '' : 's'}</i></div>`;
        })
        .join('') + (extra > 0 ? `<small>+${n(extra)} ${T.bonus}</small>` : '');
    }
  }

  private setDark(on: boolean): void {
    this.ui.dark.classList.toggle('on', on);
    const to = on ? 1 : 0;
    if (this.darkK === to) return;
    this.darkK = to;
    this.view.fx.dark = on ? 0.985 : 0;
    this.view.fx.spot.set(-5, -5, 0.0001);
    this.ui.dark.innerHTML = '';
    if (!on) return;
    // four pairs of eyes – and one more that nobody has asked
    const pairs: [THREE.Vector3, number, string][] = this.fighters.map((f) => [this.face(f, new THREE.Vector3()), 1, '']);
    if (this.land.resident) {
      const p = this.land.resident.root.position;
      pairs.push([new THREE.Vector3(p.x, this.place === 'hav' ? 5 : 6.6, p.z + 2), 2.6, 'big']);
    }
    for (const [at, k, cls] of pairs) {
      const s = this.view.project(at);
      const d = el('div', `eyes ${cls}`, '<i></i><i></i>');
      d.style.cssText = `left:${s.x.toFixed(0)}px;top:${s.y.toFixed(0)}px;--k:${k};--d:${rand(0, 2).toFixed(2)}s`;
      this.ui.dark.appendChild(d);
    }
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  protected interest(out: THREE.Vector3): THREE.Vector3 | null {
    if (this.wanderT >= 0) return out.copy(this.wander.position);
    if (this.flying.length) return out.copy(this.flying[0].th.root.position);
    const fallen = this.fighters.find((f) => f.stunt.on);
    if (fallen) return out.copy(fallen.stunt.at);
    if (!this.fighters.length) return null;
    const f = this.fighters[Math.floor(this.time / 2.2) % this.fighters.length];
    return f.p.fig.root.getWorldPosition(out).setY(this.deck + 2.4);
  }

  protected idle(dt: number): void {
    super.idle(dt);
    if (!this.fighters.length) return;
    const real = clamp(this.time - this.lastTime, 0, 0.1);
    this.lastTime = this.time;
    this.sign.update(real, this.beat);
    this.moveSet(dt);
    if (this.phase === 'won') {
      // the others stay on the jetty
      for (const f of this.fighters) {
        for (const s of f.stains) s.update(this.time);
        if (this.place === 'hav' && Math.abs(f.p.fig.root.position.x) > 5) f.p.fig.root.position.z = Math.min(f.p.fig.root.position.z, 0.9);
      }
      return;
    }
    for (const f of this.fighters) this.moveFighter(f, f.quick ? real : dt);
    for (const f of this.fighters) this.carry(f, dt);
    this.drawRing();
    this.placeEyes();
    // the heart beats faster the longer it takes
    const r = this.r;
    const wait = this.phase === 'play' && r?.stage === 'wait' && r.kind !== 'musik';
    this.drift.z += ((wait ? -1.5 : 0) - this.drift.z) * (1 - Math.exp(-real * (wait ? 0.35 : 4)));
    if (wait && (this.heartT -= real) <= 0) {
      this.heartT = Math.max(0.5, 1.05 - Math.abs(this.drift.z) * 0.35);
      this.sound('heart', { vol: 0.65 });
      const f = pick(r.duel);
      if (this.drift.z < -0.35 && f.sweat < 0) f.sweat = 0;
    }
    const { dof } = this.view.pipe;
    if (this.phase === 'play') {
      const cam = this.view.cam;
      const want = this.focusAt ? cam.position.distanceTo(this.focusAt) : cam.position.length();
      dof.focus += (want - dof.focus) * (1 - Math.exp(-real * 14));
      dof.range = this.focusAt ? 9 : 17;
    }
  }

  private moveFighter(f: Fighter, dt: number): void {
    f.cool -= dt;
    f.shout = Math.max(0, f.shout - dt);
    for (const s of f.stains) if (s.root.visible) s.update(this.time);
    if (f.stunt.on) {
      f.stunt.update(dt);
      f.bead.visible = false;
      if (f.bowls && Math.abs(f.stunt.at.x - f.bowls.p.fig.root.position.x) < 1.5) this.bowlOver(f, f.bowls);
      return;
    }
    const { fig } = f.p;
    // it runs down the forehead when it gets really exciting
    if (f.sweat >= 0) {
      f.sweat += dt / 2.6;
      const a = f.side * 0.72;
      const y = lerp(0.25, -0.2, smooth(f.sweat, 0.15, 1));
      const rad = Math.sqrt(0.1849 - y * y) + 0.004;
      f.bead.position.set(Math.sin(a) * rad, 0.42 + y, Math.cos(a) * rad);
      f.bead.rotation.y = a;
      f.bead.scale.setScalar(Math.min(1, f.sweat * 6));
      if (f.sweat > 1) f.sweat = -1;
    }
    f.bead.visible = f.sweat >= 0;
    const { root } = fig;
    const run = f.run;
    if (run) {
      run.t += dt;
      const k = Math.min(1, run.t / run.secs);
      const e = k < 0.5 ? 2 * k * k : 1 - 2 * (1 - k) * (1 - k);
      const x = lerp(run.from.x, f.spot.x, e);
      const z = lerp(run.from.z, f.spot.z, e) + Math.sin(k * Math.PI) * run.bulge;
      const to = Math.atan2(x - root.position.x, z - root.position.z);
      if (Math.hypot(x - root.position.x, z - root.position.z) > 1e-3) root.rotation.y += turnBy(root.rotation.y, to) * (1 - Math.exp(-dt * 18));
      root.position.set(x, this.ground(x, z), z);
      f.steps += dt * 16;
      fig.animate(f.steps, Math.sin(k * Math.PI) * 0.6 + 0.4, false);
      if (k >= 1) {
        f.run = null;
        const b = this.boards[f.side < 0 ? 0 : 1];
        if (b && Math.abs(f.spot.x) < 5.5) b.v -= 1.6;
      }
    } else {
      root.rotation.y += turnBy(root.rotation.y, f.yaw) * (1 - Math.exp(-dt * 11));
      root.position.y = this.ground(root.position.x, root.position.z);
      const t = this.time + f.p.index * 1.7;
      const S = Math.sin;
      const k = 1 - Math.exp(-dt * 11);
      if (f.act === 'dance') {
        fig.beatFree = false;
        fig.beat = this.show.audio.beats() ?? fig.beat;
      } else if (!fig.playing) {
        if (f.act === 'ready') {
          // legs apart, eyes narrow, and fingers that can't keep still
          const nerves = this.r?.stage === 'wait' ? 1 : 0.3;
          const free: [number, number] = [-0.35 + S(t * 21) * 0.05 * nerves, 0.5 + S(t * 17) * 0.05 * nerves];
          const c = f.flinch;
          const other: [number, number] = [lerp(free[0], -2.15, c), lerp(free[1], -0.15, c)];
          fig.pose({ a0: f.hand ? other : undefined, a1: f.hand ? undefined : other, l0: [0.1, 0.27], l1: [-0.1, 0.27], y: -0.05 + S(t * 2.1) * 0.012, rx: 0.1 - c * 0.42, hx: -0.04 + c * 0.1, hy: f.side * 0.3 * (1 - c), hz: S(t * 1.3) * 0.03 }, k);
          if (f.held === null) fig.arms[f.hand].rotation.set(lerp(-0.2, -2.15, c), 0, (f.hand ? 1 : -1) * lerp(0.3, -0.15, c));
        } else if (f.act === 'watch') {
          const c = f.shout > 0 ? 1 : 0;
          const hop = Math.abs(S(t * (c ? 9 : 3.1))) * (c ? 0.16 : 0.03);
          fig.pose({ a0: c ? [-2.25, -0.12] : [-0.95 + S(t * 3) * 0.06, -0.12], a1: c ? [-2.25, -0.12] : [-0.95 - S(t * 3) * 0.06, -0.12], l0: [0, 0.1], l1: [0, 0.1], y: hop, rx: c ? 0.24 : 0.12, hy: f.side * 0.25, hx: c ? -0.3 : 0 }, k);
        } else fig.pose({ a0: [S(t * 1.6) * 0.05, 0.16], a1: [-S(t * 1.6) * 0.05, 0.16], y: 0, hy: f.side * 0.3 + S(t * 0.7) * 0.15 }, k);
      }
    }
  }

  /** Has it left the hand? */
  private thrown(f: Fighter): boolean {
    return f.arm >= (f.held === f.big ? 0.46 : 0.21);
  }
  /** All of them throw. (An arm that has come to rest again starts over: otherwise we'd wait for it for ever.) */
  private letGo(who: Fighter[]): Promise<void> {
    return this.until(() => {
      for (const f of who) if (f.arm < 0) f.arm = 0;
      return who.every((f) => this.thrown(f));
    });
  }

  /** The arm with the thing in it: held ready, swung back, thrown – or into one's own face. */
  private carry(f: Fighter, dt: number): void {
    const { fig } = f.p;
    const arm = fig.arms[f.hand];
    const th = f.held;
    const big = !!th && th === f.big;
    const wind = big ? 0.32 : 0.13;
    if (f.arm >= 0) f.arm += dt;
    // until it's decided they stand with the arm swung back. (In a round for all four the first one
    // waits for the partner, and then they throw together.)
    if (this.r?.stage === 'go') f.arm = Math.min(f.arm, wind);
    if (f.stunt.on || (!th && f.arm < 0)) return;
    const P = this.place;
    const inn = -f.side;
    const out = f.hand ? 1 : -1;
    // at rest: the pie on a flat hand, the cod by its tail, the plunger from the hip
    const [ax, az] = big ? [-0.4, 0.5] : P === 'stue' ? [-0.42, 0.82] : P === 'hav' ? [-2.25, 0.2] : [-0.32, 0.42];
    const let_ = big ? 0.46 : 0.21;
    let [rx, rz] = [ax, az];
    let k = 0; // 0 = at rest, 1 = over the shoulder, 2 = let go
    if (f.arm >= 0 && !f.self) {
      if (f.arm < wind) k = smooth(f.arm, 0, wind);
      else k = 1 + clamp((f.arm - wind) / (let_ - wind), 0, 1);
      const after = smooth(f.arm, let_, let_ + 0.14);
      rx = k <= 1 ? lerp(ax, -3.65, k) : lerp(-3.65, -1.95, k - 1) + after * 1.15;
      rz = lerp(az, 0.12, Math.min(1, k));
      fig.body.rotation.x += ((k <= 1 ? -0.22 * k : lerp(-0.22, 0.34, k - 1)) * (1 - smooth(f.arm, let_ + 0.25, let_ + 0.7)) - fig.body.rotation.x) * (1 - Math.exp(-dt * 40));
      if (f.arm > let_ + 0.9) {
        f.arm = -1;
        if (!th) return;
      }
    }
    if (f.self) {
      // it dawns on them … and then it comes
      const c = smooth(f.arm, 0.42, 0.62);
      rx = lerp(ax, -2.35, c);
      rz = lerp(az, -0.42, c);
    }
    arm.rotation.set(rx, 0, out * rz);
    if (big) fig.arms[1 - f.hand].rotation.set(rx, 0, -out * rz);
    if (!th || !th.root.visible) return;

    arm.updateWorldMatrix(true, false);
    const hand = arm.localToWorld(v0.set(0, -0.6, 0));
    // the way from the hand to the middle of the thing
    const rest = v1.set(inn * (P === 'maane' ? 0.85 : 0.1), P === 'stue' ? 1 : P === 'hav' ? -1 : -0.5, 0.05).normalize();
    if (k > 0) {
      const over = v2.set(-inn * (P === 'stue' ? 0.2 : 0.9), P === 'stue' ? 1 : 0.45, 0).normalize();
      rest.lerp(over, Math.min(1, k)).normalize();
      if (k > 1) rest.lerp(v2.set(inn, 0.25, 0), k - 1).normalize();
    }
    const len = P === 'hav' ? 1.36 : P === 'stue' ? 0.3 : 0.28;
    const at = th.root.position;
    if (big) {
      // too heavy to hold: it stands beside them until they really need it
      const g = this.ground(f.spot.x + f.side * 1.7, 0.95);
      const low = v2.set(f.spot.x + f.side * 1.55, g + (P === 'stue' ? 0.76 : P === 'hav' ? 0.62 : th.r), 1.25);
      const top = v3.set(f.spot.x + inn * (k > 1 ? (k - 1) * 1.7 : 0), this.deck + 5.3 - (k > 1 ? (k - 1) * 1.6 : 0), 0.2);
      at.lerpVectors(low, top, Math.min(1, k));
      const stand = P === 'stue' ? v1.set(0, 1, 0) : P === 'hav' ? v1.set(inn, 0.02, 0) : v1.set(0, -1, 0);
      stand.lerp(v2.set(inn, 0.12, 0), clamp(k * 0.9, 0, 1)).normalize();
    } else at.copy(hand).addScaledVector(rest, len);
    if (f.self) {
      const c = smooth(f.arm, 0.42, 0.62);
      this.face(f, v2, 0.28);
      this.face(f, v3).sub(v2).normalize();
      at.lerp(v2, c);
      rest.lerp(v3, c).normalize();
    }
    const nose = th.noseFirst ? Y : X;
    if (rest.dot(nose) < -0.999) rest.x += 0.05;
    th.root.quaternion.setFromUnitVectors(nose, rest);
    if (!th.noseFirst) {
      // it hangs there, and now and then it has had enough
      const angry = Math.max(0, Math.sin(this.time * 0.9 + f.p.index * 2) - 0.72) * 3.4;
      th.root.quaternion.multiply(q0.setFromAxisAngle(X, inn * 1.2));
      // (its own clock: the time multiplied by something that changes would make it thrash about)
      f.wriggle += dt * (0.12 + angry * 0.2);
      th.update(f.wriggle);
      if (!big && k === 0) at.x += Math.sin(this.time * 2.2 + f.p.index) * 0.07;
    }
  }

  private moveSet(dt: number): void {
    const t = this.time;
    this.cream?.update(dt);
    this.spray?.update(dt);
    this.moveLoose(dt);
    // what drifts through the picture
    if (this.wanderT >= 0) {
      this.wanderT += dt;
      const k = this.wanderT / 4.2;
      const o = this.wander;
      o.visible = k < 1;
      const x = lerp(-13, 13, k) * this.wanderDir;
      if (this.place === 'stue') {
        const hop = Math.abs(Math.sin(this.wanderT * 4.4)) * 0.85;
        o.position.set(x, 0.86 + hop, -2.5);
        o.rotation.set(0, 0.4, (-x / 0.86) * 0.9);
      } else if (this.place === 'hav') {
        o.position.set(x * 0.62, this.sea + 0.1 + Math.sin(t * 3) * 0.08, -1.9);
        o.rotation.set(Math.sin(t * 2.3) * 0.12, this.wanderDir > 0 ? 0 : Math.PI, Math.sin(t * 2.9) * 0.1);
      } else {
        const hop = Math.abs(Math.sin(this.wanderT * 1.5));
        o.position.set(x, 1.1 + hop * 2.3, -2.5);
        o.rotation.set(t * 0.8, t * 0.5, t * 0.7);
      }
      if (k >= 1) this.wanderT = -1;
    }
    const h = Math.min(dt, 0.033);
    this.boards.forEach((b) => {
      b.v += (-b.a * 210 - b.v * 3.4) * h;
      b.a += b.v * h;
      b.o.rotation.z = (b === this.boards[0] ? 1 : -1) * clamp(b.a, -0.4, 0.4);
    });
    if (this.place === 'hav') {
      this.sign.root.position.y = this.sea + 0.28 + Math.sin(t * 1.3) * 0.07;
      this.sign.root.rotation.set(Math.sin(t * 0.9) * 0.012, 0, Math.sin(t * 1.1 + 1) * 0.014);
    }
    for (const j of this.jets) {
      j.h += (j.to - j.h) * (1 - Math.exp(-dt * (j.to > 0 ? 9 : 6)));
      j.o.visible = j.h > 0.1;
      j.o.scale.set(1 + Math.sin(t * 31) * 0.05, j.h, 1 + Math.cos(t * 27) * 0.05);
      j.o.rotation.y = t * 3;
      if (j.to > 0 && Math.random() < 0.6) this.spray?.crown(v0.copy(j.o.position).setY(this.sea + j.h), 3, 2.6, 2.5, 0.09, 0.6);
    }
    for (const r of this.ripples) {
      r.t += dt;
      const k = r.t / 1.5;
      r.m.visible = k < 1;
      r.m.scale.setScalar(0.6 + k * 5.5);
      r.m.material.opacity = 0.55 * (1 - k) * (1 - k);
    }
    // the dish sits on their face for a moment, and slides off
    for (const d of this.dishes) {
      if (d.t <= 0) continue;
      d.t -= dt;
      if (d.on) {
        const { head } = d.on.p.fig;
        head.updateWorldMatrix(true, false);
        head.getWorldQuaternion(q0);
        head.localToWorld(d.o.position.set(0, 0.38 - (0.42 - d.t) * 0.25, 0.72));
        d.o.quaternion.copy(q0).multiply(q0.setFromAxisAngle(X, -Math.PI / 2).clone());
        d.o.scale.setScalar(0.98);
        d.o.visible = true;
        if (d.t <= 0) {
          d.on = null;
          d.t = 1.6;
          d.v.set(rand(-1, 1), 3, 2.2);
        }
      } else {
        d.v.y -= 22 * dt;
        d.o.position.addScaledVector(d.v, dt);
        d.o.rotateX(dt * 7);
        const g = this.ground(d.o.position.x, d.o.position.z) + 0.08;
        if (d.o.position.y < g) {
          d.o.position.y = g;
          if (d.v.y < -4) this.sound('bell', { vol: 0.3, pitch: 1.6 });
          d.v.set(d.v.x * 0.5, -d.v.y * 0.3, d.v.z * 0.5);
        }
        if (d.t <= 0) d.o.visible = false;
      }
    }
  }

  // ═════════════════════════════ the winners ═════════════════════════════

  protected partyAt(): THREE.Vector3 {
    return new THREE.Vector3(0, this.place === 'hav' ? this.deck - 0.05 : 0, 0.6);
  }

  protected onWon(team: TeamId | null): void {
    this.r = null;
    this.save?.root.remove();
    this.save = null;
    this.flying = [];
    this.setDark(false);
    this.tips(null);
    this.showTimes(null);
    this.ui.vs.classList.remove('on');
    this.focusAt = null;
    this.eyeK = 0;
    for (const o of this.eyes) o.on = false;
    for (const t of TEAM_IDS) this.ui.eye[t].classList.remove('on');
    for (const f of this.fighters) {
      f.stunt.stand(0, 0, 0, 0);
      f.small.root.visible = f.big.root.visible = false;
      f.held = null;
    }
    for (const o of [...this.stageOnly.filter(() => this.place === 'maane'), ...this.boards.map((b) => b.o)]) o.visible = false;
    if (this.raft) this.raft.visible = true;
    for (const j of this.jets) j.to = 0;
    this.sign.mode = 'chase';
    if (team) this.sign.show({ text: CONFIG.teams[team].name.toUpperCase(), sub: `${this.score.kids} – ${this.score.adults}`, ink: this.place === 'maane' ? '#ffe14d' : CONFIG.teams[team].color });
    this.sound('clack');
  }
}

/** The shortest way round from one direction to another. */
const turnBy = (from: number, to: number) => Math.atan2(Math.sin(to - from), Math.cos(to - from));

/** Havet: a canal between the two jetties, open towards the camera. */
function canal(bay: (x: number, z: number, base: number) => number): (x: number, z: number, base: number) => number {
  return (x, z, base) => {
    const y = bay(x, z, base);
    const w = 9.4 + Math.sin(z * 0.32) * 0.7 + smooth(z, 8, 30) * 6;
    const k = smooth(Math.abs(x) + Math.sin(z * 0.9 + x) * 0.25, w - 3.6, w + 1.6);
    return Math.min(y, lerp(-4.2, 0.35, k) + (k >= 1 ? 50 : 0));
  };
}

/** Havet: the round raft that the winners' podium stands on. */
function raft(mats: ConstructorParameters<typeof Sign>[1]): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  const R = 5.6;
  for (let i = -6; i <= 6; i++) {
    const x = i * 0.86;
    const h = Math.sqrt(Math.max(0, R * R - x * x));
    b.add(mats.get('wood', 1.1), box(0.8, 0.18, h * 2, 0.05), (_x, _y, _z, o) => void o.set('#c09a6a').multiplyScalar(0.82 + 0.28 * Math.abs(Math.sin(i * 5.7))), [x, -0.09, 0.6]);
  }
  for (const z of [-2.8, 0.6, 4]) b.add(mats.get('wood', 1.1), box(10, 0.24, 0.3, 0.05), '#8f6b43', [0, -0.3, z]);
  b.into(g);
  return g;
}
