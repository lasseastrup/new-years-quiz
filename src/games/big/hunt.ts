import '../../styles/big-hunt.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { SKAT, SKAT_TEKST } from '../../content/spil/skat.ts';
import { fair } from '../../engine/fair.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { quality } from '../../engine/gfx/quality.ts';
import type { Btn } from '../../engine/input.ts';
import { TEAM_IDS, otherTeam, type Stat } from '../../engine/state.ts';
import { ease, el, pick } from '../../engine/util.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import type { Shoot as Frame, Subject } from '../arcade/paparazzi.ts';
import { Rng } from '../kit.ts';
import { Build, Mats, boulder } from '../worlds/kit.ts';
import { BigGame } from './big.ts';
import { HuntBots } from './hunt-bots.ts';
import { Chaser, type Shoot } from './hunt-cams.ts';
import { Hoard, Loot } from './hunt-chests.ts';
import { Beam, Coins, Digs, Ring, Steps, type Diggings } from './hunt-dirt.ts';
import { Saucer, Snowballs, type Guest } from './hunt-events.ts';
import { Crumbs, ThinFur, mendArms } from './hunt-far.ts';
import { HuntField, buildCamp, buildDecks, buildFence, refine } from './hunt-field.ts';
import { Folk, SIZE, limelight, turnTo, type FolkEvents } from './hunt-folk.ts';
import { HuntHud, type Dot, type EyeNow } from './hunt-hud.ts';
import { planOf, type FieldPlan } from './hunt-plans.ts';
import { Lens, type Scoop } from './hunt-press.ts';
import { Nap, Rails, furnish, toll, wrapping } from './hunt-room.ts';
import { HuntSim, type Chest, type SimEvents } from './hunt-sim.ts';
import { marksFor, tipFor, type Scenery } from './hunt-tips.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: "Find skatten, grav den op, og bær den hjem – sammen!"
//  Two against two in a whole landscape, everybody with their own picture. Two
//  treasures are hidden at a time. Alone one staggers under a chest, two run
//  with it; the others may tackle. The rules are in hunt-sim.ts; here is the
//  show: the land, four cameras, sounds, dust, gold, and Kurt.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp, smoothstep } = THREE.MathUtils;
const flat = (a: THREE.Vector3, b: THREE.Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const v2 = new THREE.Vector3();
const UP = new THREE.Vector3(0, 1, 0);

/** The detector's colours, from ice to fire. */
const HEAT = ['#2f62ff', '#25b8ff', '#36e8a0', '#ffd21f', '#ff8a1f', '#ff2a1a'].map((c) => new THREE.Color(c));
const heatColor = (k: number, out: THREE.Color): THREE.Color => {
  const f = clamp(k, 0, 0.999) * (HEAT.length - 1);
  return out.copy(HEAT[Math.floor(f)]).lerp(HEAT[Math.floor(f) + 1], f % 1);
};

/** The golden one comes when this much time is left. */
const GOLD_AT = 20;
/** How long somebody may go on carrying when the time is up, and how long a draw can go on. */
const LAST_RUN = 10;
const TIE_MAX = 45;

const SUB = { stue: 'I Stuen, midt i festpapiret', slik: 'I Slikland', skov: 'I Skoven, hvor Børge bor', hav: 'Ved Havet', maane: 'På Månen, under Zorp' } as const;

export class HuntGame extends BigGame {
  protected readonly kind = 'hunt';
  protected readonly size = SIZE;
  protected visits: number[] = [];

  private plan!: FieldPlan;
  private field!: HuntField;
  private stuffs!: Mats;
  private digs!: Diggings;
  private prints!: Steps;
  private coins!: Coins;
  private clods!: Coins;
  private sim!: HuntSim;
  private brains!: HuntBots;
  private folks: Folk[] = [];
  private loots: Chest[] = [];
  private piles!: Record<TeamId, { hoard: Hoard; root: THREE.Group; world: (p: THREE.Vector3) => THREE.Vector3 }>;
  private chasers: Chaser[] = [];
  private gui!: HuntHud;
  private guest: Guest | null = null;
  /** The same, for whoever writes in the pictures. */
  private known!: Scenery;
  /** The secret photographer's eye, whether the last picture was his, and whose first run together he has already caught. */
  private lens!: Lens;
  private pressed = false;
  private readonly caught = new Set<string>();
  /** The toy train (only in the living room), and the colours of the paper that was torn last. */
  private rails: Rails | null = null;
  private scraps: string[] | undefined;
  /** Seconds of play at which the guest comes. */
  private calls: number[] = [];
  /** 0 = everybody sees the same big picture (`wide`), 1 = their own cameras. */
  private swoop = 0;
  private readonly wide = { pos: new THREE.Vector3(), look: new THREE.Vector3(), fov: 44 };
  /** 1 = everybody's camera looks them in the face (they're finding out which picture is theirs), 0 = from behind, as one plays. */
  private facing = 0;
  /** The golden one comes down: seconds since the four pictures began to melt into one (−1 = not now). */
  private cine = -1;
  private omen!: Ring;
  /** Where it's filmed from (seen from the middle). */
  private goldCam: [number, number] = [-15, 7];
  /** What the clock said when it began to wait. */
  private clock = 0;
  private readonly film: Shoot[] = [];
  /** Clocks for everybody's beeps, and how bright their lamp is just now. */
  private readonly beeps = [0, 0, 0, 0];
  private readonly blink = [0, 0, 0, 0];
  private readonly tint = new THREE.Color();
  /** How many golden ones there have been, and when the last one came. */
  private golds = 0;
  private goldAt = 0;
  /** When the last run began, and when somebody last held the treasure it's about (seconds of play; −1 = there is none). */
  private lastRun = -1;
  private heldAt = 0;
  private tieT = 0;
  private matchPoint = false;
  /** The figures are ordinary figures again (the podium has them now). */
  private tidy = false;
  private winners: Player[] = [];
  /** Seconds left of the look at the pile when a treasure has come home. */
  private readonly party_: Record<TeamId, number> = { kids: 0, adults: 0 };
  private hud_: (EyeNow | null)[] = [];
  /** What's too small to be seen from the other end of the field. */
  private readonly crumbs: Crumbs[] = [];
  private fur!: ThinFur;
  /** The camera whose picture was drawn last (to know when a new frame begins). */
  private lastEye = 9;

  protected cameras(perTeam: 1 | 2): 1 | 2 | 4 {
    return perTeam === 2 ? 4 : 2;
  }

  protected describe(): ArcadeSpec {
    const w = this.worldId;
    return {
      title: 'Skattejagt',
      icon: '🗺️',
      sub: SUB[w],
      perTeam: 2,
      howTo: [
        { icon: '📡', text: 'Find skatten: detektoren gløder' },
        { icon: 'A', text: 'Hamr løs for at grave · tackl!' },
        { icon: '🤝', text: 'Bær den hjem – to er hurtigst' },
        { icon: 'B', text: 'Kast til makkeren · hop' },
      ],
      rules: [SKAT.rule1, SKAT.rule2, SKAT.rule3],
      variant: SKAT[w as 'maane'] ?? SKAT.maane,
      seconds: CONFIG.games.huntSeconds,
    };
  }

  // ═════════════════════════════ the place ═════════════════════════════

  protected build(): void {
    this.view.style.fine = 1.3; // (four small pictures: smaller letters and bricks, when Kurt changes the look)
    const plan = (this.plan = planOf(this.worldId));
    const land = this.makeLand({ extent: plan.extent, shadows: 50, turn: plan.turn, heroes: plan.heroes, tour: plan.tour, free: plan.free, ground: plan.ground });
    this.field = new HuntField(plan, land);
    const room = plan.world === 'stue';
    if (room) furnish(this.field, land.root);
    if (plan.world === 'skov') refine(land.root.getObjectByName('ground') as THREE.Mesh, land, plan.hx + 3, plan.hz + 3, quality.tier.density < 1 ? 2 : 3);
    this.fur = new ThinFur(land.root, 13);
    // (the world's own materials may put snow on everything that faces up; what moves about mustn't have that)
    const mats = (this.stuffs = new Mats(0, '#cfe0ff'));
    // gold is never dark, not even under the sofa
    const gold = mats.get('gold') as THREE.MeshStandardMaterial;
    gold.emissive.set('#ff8f1f');
    gold.emissiveIntensity = 0.2;
    const { scene } = this.view;
    const lamps: THREE.Vector3[] = [];
    const b = new Build();
    buildDecks(b, mats, this.field, lamps);
    buildFence(b, mats, this.field, lamps);
    const set = new THREE.Group();
    b.into(set);
    enableShadows(set);
    scene.add(set);
    this.piles = { kids: this.makeCamp('kids', lamps), adults: this.makeCamp('adults', lamps) };
    this.field.survey();

    // ── what's in and on the ground ──
    const ground = new Set<THREE.Material>();
    land.root.traverse((o) => {
      if (o.name === 'ground' || o.name === 'heaps') ground.add((o as THREE.Mesh).material as THREE.Material);
    });
    const floor = (x: number, z: number) => this.sim.floorAt(x, z);
    if (room) Object.assign(this, wrapping(this.field, mats, floor, this.rustle));
    else {
      this.digs = new Digs(this.field, mats, [...ground]);
      this.clods = new Coins(mats, floor, plan.heavy * 1.1, { n: 130, geo: boulder(new Rng(9), 1, 0.8, 1.4).scale(0.19, 0.19, 0.19), mat: mats.get('stone', 0.5, { bump: 0.35, tint: 0.4 }), colors: plan.style.bits });
    }
    enableShadows(this.digs.root, { cast: room });
    this.prints = new Steps(this.field);
    this.coins = new Coins(mats, floor, plan.heavy);
    this.omen = new Ring(this.field, '#ffc23a');
    this.omen.place(plan.gold[0], plan.gold[1], 5.5);
    scene.add(this.digs.root, this.prints.mesh, this.coins.mesh, this.clods.mesh, this.omen.mesh);

    // ── the treasures ──
    for (const kind of ['chest', 'chest', 'chest', 'legs', 'jack', 'gold'] as const) {
      const l: Chest = new Loot<Folk>(kind, mats);
      l.beam = new Beam(kind === 'gold' ? '#ffdc7a' : '#ffc94a');
      enableShadows(l.model.root);
      scene.add(l.model.root, l.beam.mesh);
      this.loots.push(l);
    }

    // ── the people ──
    this.cast();
    for (const p of this.players) {
      mendArms(p.fig.arms);
      if (plan.style.actors) limelight(p.fig.root, ...plan.style.actors);
      const f = new Folk(p, mats, this.field, (x, z, y) => this.sim.floorAt(x, z, y), this.feet);
      scene.add(f.headache);
      this.folks[p.index] = f;
    }
    this.folks = this.folks.filter(Boolean);
    for (const o of [...this.folks.map((f) => f.p.fig.root), ...this.loots.map((l) => l.model.root)]) this.crumbs.push(new Crumbs(o));
    this.sim = new HuntSim(this.field, this.digs, this.folks, this.loots, { hoards: this.piles, score: this.score }, this.tell);
    this.brains = new HuntBots(this.sim, () => this.guest, (f, btn) => this.sim.act(f, btn), room ? toll : undefined);
    for (const f of this.folks) {
      this.chasers[f.p.index] = new Chaser(this.view.cams[f.p.index], this.field);
      this.film[f.p.index] = { at: new THREE.Vector3(), vel: new THREE.Vector3(), span: new THREE.Vector3(), dist: 9.6, high: 4.3, ahead: 4, fov: 54, steer: 1, turn: null, clear: 2 };
    }
    this.lineUp();

    // ── the one who lives here ──
    const r = land.resident;
    if (r) {
      if (this.worldId === 'maane') this.guest = new Saucer(r, this.field, this.sim, this.visitor);
      else if (this.worldId === 'skov') this.guest = new Snowballs(r, this.field, this.sim, this.visitor);
      // (little feet are quieter, and somebody at the keyboard has no half stick)
      else if (room) this.guest = new Nap(r, this.field, this.sim, this.visitor, (f) => (1 - 0.2 * fair.help(f.team)) * (!f.p.bot && this.show.input.kind(f.team, f.p.slot) === 'keyboard' ? 0.5 : 1));
      if (this.guest) scene.add(this.guest.ring.mesh, ...(this.guest.marks ?? []));
    }
    if (room) this.rails = new Rails(land.root, this.field, this.sim, this.train);
    this.known = { sim: this.sim, loots: this.loots, guest: this.guest };
    this.lens = new Lens(this.field, scene, this.folks, this.guest?.ship?.bind(this.guest));
    this.paparazzi.floor = this.lens.floor;

    this.setHome(plan.home.pos.clone(), plan.home.look.clone(), plan.home.fov);
    this.view.pipe.dof.amount = 0;
    this.gui = new HuntHud(this.show, this.layer, this.view, this.players, this.field, CONFIG.games.huntToWin);
    this.ownCamera = false;
  }

  /** A camp is built in its own directions (z towards the middle of the field) and then put in its place. */
  private makeCamp(team: TeamId, lamps: THREE.Vector3[]): HuntGame['piles'][TeamId] {
    const [x, z] = this.plan.camps[team];
    const root = new THREE.Group();
    root.position.set(x, this.field.ground(x, z), z);
    root.rotation.y = Math.atan2(-x, -z);
    root.updateMatrixWorld(true);
    const world = (p: THREE.Vector3) => p.applyMatrix4(root.matrixWorld);
    const b = new Build();
    buildCamp(b, this.stuffs, team, lamps, (px, pz, r, h) => {
      world(v0.set(px, 0, pz));
      this.field.block({ x: v0.x, z: v0.z, r, y0: v0.y - 2, y1: v0.y + h });
    }, (p) => world(new THREE.Vector3(...p)));
    const hoard = new Hoard(this.stuffs, team, b);
    b.into(root);
    root.add(hoard.root);
    enableShadows(root);
    const light = new THREE.PointLight('#ffb25e', this.plan.style.camp, 16, 1.6);
    light.position.set(0, 3.2, -1.5);
    root.add(light);
    this.view.scene.add(root);
    return { hoard, root, world };
  }

  /** Everybody on their own carpet, nose towards the middle. */
  private lineUp(): void {
    for (const f of this.folks) {
      const camp = this.sim.camps[f.team];
      const yaw = Math.atan2(-camp.x, -camp.z);
      const s = f.p.slot ? 1 : -1;
      const [c, n] = [Math.cos(yaw), Math.sin(yaw)];
      f.stand(camp.x + n * 4.4 + c * 1.7 * s, camp.z + c * 4.4 - n * 1.7 * s, yaw - s * 0.12);
      const o = this.shoot(f);
      // (past the tent, not through it)
      this.chasers[f.p.index].snap(o, yaw - s * 0.32);
    }
  }

  // ═════════════════════════════ the way in ═════════════════════════════

  protected async arrive(): Promise<void> {
    this.view.solo = 0;
    this.view.split = 0;
    this.swoop = 0;
    await super.arrive();
    this.view.pipe.dof.amount = 0;
    this.ownCamera = true;
    this.facing = 1;
    this.sound('whoosh', { pitch: 0.8 });
    this.wide.pos.copy(this.homeShot.pos);
    this.wide.look.copy(this.homeShot.look);
    this.wide.fov = this.homeShot.fov;
    const found = this.findYourself({
      over: (p, out) => out.copy(this.folkOf(p).pos).addScaledVector(UP, 4.4),
      glad: (p) => this.found(this.folkOf(p)),
    });
    await this.tl.tween(1.25, (v) => {
      this.swoop = v;
      this.view.split = smoothstep(v, 0.1, 0.75);
    }, ease.inOutCubic);
    this.swoop = 1;
    this.view.split = 1;
    await found;
    // ready to run: the cameras go round behind them while it counts down
    for (const f of this.folks) f.joy = 0;
    void this.tl.tween(1.5, (v) => (this.facing = 1 - v), ease.inOutSine);
  }

  /** "That's me!" They dance until everybody has found themselves (and keep their heads up, so that one can see who it is). */
  private found(f: Folk): void {
    f.joy = Infinity;
    f.p.fig.play(pick(['cheer', 'arms', 'floss'] as const));
    f.p.fig.mood('happy', 3);
    this.bits.emit(v0.copy(f.pos).addScaledVector(UP, 5), { count: 46, jitter: 0.8, spread: 5, vel: v1.set(0, 4, 0), colors: [f.p.color, '#ffd23f', '#ffffff', '#ff5ad0'], size: [0.12, 0.28], life: [0.9, 2], gravity: 8, drag: 1.4 });
  }

  protected begin(): void {
    this.gui.on = true;
    this.facing = 0;
    this.sim.open();
    this.message(SKAT_TEKST.find, 'good', 1.7);
    this.calls = [18, 46].map((t) => t + Math.random() * 5);
    this.show.audio.setIntensity(0.5, 1);
  }

  // ═════════════════════════════ input ═════════════════════════════

  private folkOf(p: Player): Folk {
    return this.folks.find((f) => f.p === p)!;
  }
  /** Whose camera shows this one: their own, or the team's when both carry the same chest. */
  private eye(f: Folk): Chaser {
    return this.view.join[f.team] > 0.5 ? this.chasers[f.team === 'kids' ? 0 : 1] : this.chasers[f.p.index];
  }

  protected press(p: Player, btn: Btn): void {
    if (this.cine < 0) this.sim.act(this.folkOf(p), btn);
  }

  protected think(p: Player, dt: number): void {
    const f = this.folkOf(p);
    p.a = p.b = false;
    this.brains.think(f, dt, v1);
    this.eye(f).stickFor(v1.x, v1.z, p.move);
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected tick(dt: number): void {
    if (this.cine >= 0) {
      this.comet(dt);
      return;
    }
    for (const f of this.folks) this.eye(f).steer(f.p.move.x, f.p.move.y, f.want);
    // two halves of a step when the computer is slow: a dive mustn't fly through anybody
    const n = dt > 0.024 ? 2 : 1;
    for (let i = 0; i < n; i++) this.sim.step(dt / n);
    if (this.phase !== 'play') return;
    for (const t of TEAM_IDS) this.party_[t] = Math.max(0, this.party_[t] - dt);
    this.rails?.update(dt, true);
    if (this.digs.tread) for (const f of this.folks) if ((f.mode === 'run' || f.mode === 'dive') && f.digging <= 0) this.digs.tread(f.pos, f.speed, dt);
    this.calling(dt);
    this.beeping(dt);
    this.together();
    this.finale(dt);
  }

  /** Paper that somebody runs through, and presents that are unwrapped somewhere up there. */
  private readonly rustle = {
    rustled: (at: THREE.Vector3, bits: string[], speed: number): void => {
      this.clods.burst(v0.copy(at).setY(at.y + 1), 2, 5, 3 + speed * 0.2, undefined, 1.6, bits);
      this.sound('paper', { vol: 0.12, pitch: 0.8 + Math.random() * 0.5 });
    },
    dropped: (at: THREE.Vector3): void => this.puff(at.x, at.z, 8, 1.3),
  };
  /** The toy train: from the front it's a surprise. */
  private readonly train = {
    toot: (at: THREE.Vector3): void => {
      this.sound('choo', { vol: 0.8, pitch: 1.3 });
      this.glow.emit(at, { count: 6, spread: 2, vel: v1.set(0, 3, 0), colors: ['#fff6cf'], size: [0.3, 0.6], life: [0.3, 0.6] });
    },
    ran: (f: Folk): void => {
      this.sound('bump', { vol: 0.8, pitch: 0.9 });
      this.sound('choo', { vol: 0.5, pitch: 1.6 });
      this.jolt(f, 0.8);
      this.buzz(f, 1, 0.8, 260);
      this.popIn(f, f.pos, SKAT_TEKST.hit, 'bad', 3.4);
      const e = this.field.movers[0];
      this.note(f, 'falls', 0.24, { who: [f], and: [{ at: v0.set(e.x, 0, e.z).clone(), up: 2.4, r: 2.6 }], worth: 1.2 });
      this.comment(SKAT.train);
    },
    kicked: (l: Chest): void => {
      this.puff(l.pos.x, l.pos.z, 8, 1);
      this.sound('kick', { vol: 0.7 });
    },
  };

  private calling(dt: number): void {
    const g = this.guest;
    if (!g) return;
    g.update(dt, true);
    const t = this.calls[0];
    if (t === undefined || this.played < t || this.goldOut || this.overtime || this.lastRun >= 0 || this.left < GOLD_AT + 4) return;
    if (g.visit() || this.played > t + 12) this.calls.shift();
  }

  /** The detectors: quicker and higher the closer they are. Only the warm ones can be heard. */
  private beeping(dt: number): void {
    for (const f of this.folks) {
      const i = f.p.index;
      this.blink[i] = Math.max(0, this.blink[i] - dt * 6);
      this.beeps[i] -= dt;
      const on = f.hold === 'none' && f.mode === 'run' && this.sim.nearest(f.pos) !== null;
      if (on && this.beeps[i] <= 0) {
        this.beeps[i] = lerp(1.0, 0.11, Math.pow(f.heat, 0.8));
        this.blink[i] = 1;
        if (f.heat > 0.5 && f.digging <= 0) {
          this.sound('beep', { vol: 0.05 + f.heat * 0.09, pitch: 0.8 + f.heat * 1.1 + (f.team === 'kids' ? 0.12 : 0) });
          this.show.input.rumble(f.team, 0, f.heat * 0.35, 40, f.p.slot);
        }
      }
      heatColor(on ? f.heat : 0.02, this.tint);
      // (it blinks calmly far away. Close by the beeps come so quickly that the lamp glows steadily instead of flickering)
      f.light(this.tint, 0.75 + (on ? f.heat : 0) * 1.1 + this.blink[i] * 1.5 * (1 - smoothstep(f.heat, 0.25, 0.65)));
    }
  }

  /** Is it in the air, on the ground or in somebody's hands? */
  private get goldOut(): boolean {
    return this.loots.some((l) => l.kind === 'gold' && l.state !== 'off' && l.state !== 'home');
  }

  /**
   * The golden one: when somebody has almost won (so there is always a
   * showdown), and in the last half minute anyway.
   */
  private finale(dt: number): void {
    const last = this.left < GOLD_AT;
    const close = this.golds === 0 && Math.max(this.score.kids, this.score.adults) >= CONFIG.games.huntToWin - 2;
    const due = last ? this.golds === 0 || this.played - this.goldAt > 32 : close;
    const can = !this.overtime && this.lastRun < 0 && !this.goldOut && TEAM_IDS.every((t) => this.party_[t] <= 0);
    // (if somebody is just being carried off, that comes first)
    if (due && can && (!this.guest?.busy || (last && this.left < GOLD_AT - 5))) {
      this.golds++;
      this.goldAt = this.played;
      // nothing new is hidden now: everybody shall look at the sky
      this.sim.want = 0;
      this.goldCam = this.freest();
      if (this.sim.dropGold(this.goldCam)) {
        this.cine = 0;
        this.clock = this.left;
        this.gui.on = false;
        this.comment(SKAT.gold1, true);
        this.sound('whistle', { pitch: 0.55, vol: 0.9 });
        this.sound('drumroll', { vol: 0.5 });
        this.show.audio.setIntensity(1, 1);
      }
    }
    // it's in a tent, or nobody gets it home: then there's something to search for again
    if (this.golds > 0 && this.sim.want === 0 && !this.overtime && this.lastRun < 0 && (!this.goldOut || (!last && this.played - this.goldAt > 28))) this.sim.want = this.goldOut ? 1 : 2;
    if (this.overtime) {
      this.tieT += dt;
      if (this.tieT > TIE_MAX) this.win(null);
    }
  }

  /** The first place to film it from where nobody stands in the way. */
  private freest(): [number, number] {
    const [gx, gz] = this.plan.gold;
    const room = ([x, z]: [number, number]) => {
      const l = Math.hypot(x, z);
      let free = 99;
      for (const f of this.folks) {
        // how far beside the line from the camera to the middle?
        const [px, pz] = [f.pos.x - gx, f.pos.z - gz];
        const t = clamp((px * x + pz * z) / (l * l), 0.12, 1.25);
        free = Math.min(free, Math.hypot(px - x * t, pz - z * t));
      }
      return free;
    };
    return this.plan.goldCams.find((c) => room(c) > 5) ?? [...this.plan.goldCams].sort((a, b) => room(b) - room(a))[0];
  }

  /**
   * The golden one: the four pictures melt into one, time almost stands still,
   * and a comet comes down in the middle of them. The clock waits meanwhile.
   */
  private comet(dt: number): void {
    const l = this.loots.find((x) => x.kind === 'gold')!;
    const T = HuntSim.FALL;
    this.cine += dt;
    this.left = this.clock;
    const t = this.cine;
    // slow motion for everybody but the comet – and a little faster again when it blows them over
    const k = lerp(0.05, 1, smoothstep(t, T + 0.1, T + 1.0));
    if (l.state === 'sky') this.sim.sky(dt * (1 - k));
    this.sim.step(dt * k);
    if (this.phase !== 'play') return;
    const out = smoothstep(t, 0, 0.45) * (1 - smoothstep(t, T + 0.5, T + 1.0));
    this.swoop = 1 - out;
    this.view.split = 1 - out;
    this.view.solo = 0;
    // low over the ground: up at the comet first, and down with it
    const w = this.wide;
    const fall = clamp(t / T, 0, 1);
    const [cx, cz] = this.goldCam;
    const near = 1.12 - fall * 0.12;
    w.pos.set(l.aim.x + cx * near, l.aim.y + 2.4 + 2.4 * fall, l.aim.z + cz * near);
    w.pos.y = Math.max(w.pos.y, this.field.ground(w.pos.x, w.pos.z) + 1.7);
    w.look.copy(l.state === 'sky' ? l.pos : l.aim).lerp(v0.copy(l.aim).setY(l.aim.y + 2.6), 0.22 + 0.7 * fall * fall);
    w.fov = lerp(56, 46, fall);
    this.omen.k = l.state === 'sky' ? 0.12 + 0.88 * fall : 0;
    for (const f of this.folks) if (f.mode === 'run') f.p.fig.mood('wow', 0.3);
    if (t > T + 1.0) {
      this.cine = -1;
      this.swoop = this.view.split = 1;
      this.gui.on = true;
    }
  }

  protected win(team: TeamId | null): void {
    if (this.phase === 'play') {
      // the winners' picture fills the screen while the last gold rains down
      this.view.solo = team === 'adults' ? 1 : 0;
      this.gui.on = false;
      const from = this.view.split;
      void this.tl.tween(0.55, (v) => (this.view.split = from * (1 - v)), ease.inOutCubic);
    }
    super.win(team);
  }

  protected timeUp(): void {
    const { kids, adults } = this.score;
    // whoever is carrying something that matters may finish their run (or it's in the air already, on its way to the tent)
    const l = this.loots.find((x) => x.kind !== 'jack' && this.matters(x));
    if (this.lastRun < 0) {
      if (l) {
        this.lastRun = this.heldAt = this.played;
        this.message(SKAT_TEKST.last, 'warn', 1.6);
        this.comment(SKAT.last, true);
        this.sound('bell', { vol: 0.8 });
        return;
      }
    } else {
      if (l) this.heldAt = this.played;
      if (this.played - this.lastRun < LAST_RUN && this.played - this.heldAt < 1.6) return;
    }
    if (kids !== adults) this.win(kids > adults ? 'kids' : 'adults');
    else {
      // a draw: the next treasure decides, and there's a light over it at once
      this.overtime = true;
      this.sim.want = this.loots.some((x) => x.kind === 'gold' && x.state !== 'off' && x.state !== 'home') ? 1 : 2;
      this.message(SKAT_TEKST.tie, 'good', 2.2, SKAT_TEKST.tieSub);
      this.comment(SKAT.tie, true);
      this.sound('gong', { vol: 0.8 });
      this.show.audio.setIntensity(1, 0.5);
    }
  }
  /** Could this chest still change who wins? */
  private matters(l: Chest): boolean {
    const t = (l.state === 'held' ? l.by[0] : l.state === 'air' ? l.from : null)?.team;
    if (!t) return false;
    const [me, they] = [this.score[t], this.score[otherTeam(t)]];
    return me <= they && me + l.worth >= they;
  }

  // ═════════════════════════════ what happens ═════════════════════════════

  /** Shakes and jolts only the picture of the one it happens to. */
  private jolt(f: Folk, shake: number, kick = 0): void {
    const c = this.eye(f);
    c.shake = Math.max(c.shake, shake);
    c.kick += kick;
  }
  /** Something that counts, `n` times. The photographer hears what else belongs in the picture, and after how many seconds it looks its best. */
  private note(f: Folk, stat: Stat, after: number, s: Scoop, n = 1): void {
    this.lens.tell(s, this.time);
    this.paparazzi.later[stat] = after;
    this.show.state.count(f.p.member, stat, n);
  }
  /** … and something he needn't hear about. (Two names under a picture of somebody who was hit mean that the second one did it. It was the cat.) */
  private tally(f: Folk, stat: Stat): void {
    const { state } = this.show;
    const ear = state.onCount;
    state.onCount = null;
    state.count(f.p.member, stat);
    state.onCount = ear;
  }
  protected photograph(who: Subject, _why: string, s: Frame): boolean {
    const f = this.folks.find((x) => x.p.index === who.index);
    if (!f) return false;
    if (this.tidy) this.lens.tell({ who: this.winners.map((p) => this.folkOf(p)), smile: true, from: [0], up: 0.1, blur: 0.5 }, this.time);
    return this.lens.place(f, s, this.time);
  }
  /** Two who run with a chest between them: that's what it's all about, so it's in the album in any case. */
  private together(): void {
    for (const t of TEAM_IDS) {
      const d = this.sim.duos[t];
      if (!d.l || d.t < 0.8 || d.vel.length() < 4) continue;
      const gold = d.l.kind === 'gold';
      const key = gold ? `gold${this.golds}` : t;
      if (this.caught.has(key)) continue;
      this.caught.add(key);
      this.lens.tell({ who: [d.a, d.b], and: [{ at: d.l.pos, up: gold ? 1.7 : 1, r: gold ? 2.2 : 1.3 }], up: 0.1, fov: 38, blur: 0.5, worth: gold ? 1.4 : 1 }, this.time);
      this.paparazzi.take([d.a.p, d.b.p], 'treasure', gold ? 1.7 : 1.3);
    }
  }
  private buzz(f: Folk, strong: number, weak: number, ms: number): void {
    this.show.input.rumble(f.team, strong, weak, ms, f.p.slot);
  }

  /** Feet: prints, dust, landings. */
  private readonly feet: FolkEvents = {
    step: (f, x, z) => {
      this.prints.add(x, z, f.face, f.hold === 'none' ? 1 : 1.15);
      if (f.speed > 7) this.puff(x, z, 1, 0.5);
    },
    land: (f, v) => {
      this.puff(f.pos.x, f.pos.z, Math.min(9, 3 + v * 0.6), 0.9);
      if (v > 6) {
        this.sound('thud', { vol: 0.16 + v * 0.012, pitch: 1.4 });
        this.jolt(f, 0.12);
      }
    },
    skid: (f) => {
      this.puff(f.pos.x, f.pos.z, 6, 1);
      this.sound('squeak', { vol: 0.16, pitch: 1.1 + Math.random() * 0.4 });
    },
    thud: (f, v) => {
      this.puff(f.pos.x, f.pos.z, 9, 1.3);
      this.sound('thud', { vol: 0.35, pitch: 1.1 + Math.random() * 0.2 });
      this.jolt(f, Math.min(0.5, v * 0.04));
    },
  };

  private puff(x: number, z: number, n: number, size: number, up = 1): void {
    const y = this.sim.floorAt(x, z);
    this.smoke.floor = y - 0.1;
    this.smoke.emit(v0.set(x, y + 0.15, z), { count: Math.round(n), jitter: 0.4, vel: v1.set(0, 0.9 * up, 0), spread: 1.6 * size, colors: [this.plan.style.dust], size: [0.45 * size, 0.95 * size], life: [0.35, 0.75], drag: 2.6, grow: 2 });
  }

  private readonly tell: SimEvents = {
    stroke: (f, l, first) => {
      const w = l.site?.work ?? 1;
      const at = l.site?.at ?? l.pos;
      // earth over the shoulder, away from whoever digs
      const a = f.face + Math.PI * (0.75 + Math.random() * 0.5);
      this.scraps = l.site ? this.digs.bits?.(l.site) : undefined;
      const paper = this.scraps !== undefined;
      if (l.site) this.digs.shake?.(l.site);
      // (paper flies high and wide, so that one still sees who's digging)
      const far = paper ? 6 : 3.4;
      this.clods.burst(v0.set(at.x, at.y + (paper ? 1.4 : 0.3), at.z), paper ? 7 : 6, paper ? 13 : 7, paper ? 4.5 : 2, v1.set(Math.sin(a) * far, 0, Math.cos(a) * far), paper ? 1.5 : 0.9, this.scraps);
      if (!paper) this.puff(at.x, at.z, 4, 1, 1.6);
      this.sound(paper ? 'paper' : 'crunch', { vol: paper ? 0.55 : 0.24, pitch: 0.75 + w * 0.7 + Math.random() * 0.15 });
      this.jolt(f, 0.13);
      this.buzz(f, 0.25, 0.45, 60);
      if (first) {
        this.popIn(f, at, SKAT_TEKST.dig, 'good');
        this.sound('perfect', { vol: 0.35 });
        this.comment([SKAT.dig1, SKAT.dig2]);
      }
    },
    unearthed: (l, f, both) => {
      const at = l.pos;
      this.clods.burst(v0.copy(at).setY(at.y + 1), 34, this.scraps ? 17 : 11, this.scraps ? 12 : 5, undefined, this.scraps ? 2.2 : 1.3, this.scraps);
      this.puff(at.x, at.z, 16, 1.7, 2.4);
      this.glow.emit(v0.set(at.x, at.y + 1.4, at.z), { count: 26, spread: 7, vel: v1.set(0, 5, 0), colors: ['#ffe27a', '#fff6cf', '#ffb52e'], size: [0.18, 0.4], life: [0.4, 0.9], gravity: 7, drag: 1.4 });
      this.coins.burst(v0.copy(at).setY(at.y + 1.6), 12, 8, 3.4);
      this.sound('pop', { vol: 0.8, pitch: 0.7 });
      this.sound('sparkle', { vol: 0.6 });
      if (both) this.sound('boing', { vol: 0.6 });
      this.jolt(f, 0.3, 3);
      this.buzz(f, 0.8, 0.8, 200);
      if (l.kind === 'chest' && Math.random() < 0.7) this.comment([SKAT.up1, SKAT.up2, SKAT.up3]);
    },
    taken: (f, l, how) => {
      const held: Scoop = { who: [f], and: [{ at: l.pos, up: 1, r: 1.7 }], smile: true, up: 0.1 };
      this.buzz(f, 0.4, 0.6, 110);
      this.sound('svup', { vol: 0.35, pitch: 0.9 + Math.random() * 0.2 });
      if (how === 'catch') {
        this.popIn(f, f.pos, SKAT_TEKST.got, 'good', 4.6);
        this.note(f, 'catches', 0.3, held);
        this.comment([SKAT.pass1, SKAT.pass2]);
      } else if (how === 'cut') {
        this.popIn(f, f.pos, SKAT_TEKST.cut, 'good', 4.6);
        this.note(f, 'catches', 0.3, held);
        this.sound('perfect', { vol: 0.6 });
        this.comment(SKAT.cut, true);
      } else if (how === 'grab') {
        this.popIn(f, f.pos, SKAT_TEKST.got, 'good', 4.6);
        this.sound('squeak', { vol: 0.7, pitch: 0.7 });
        this.note(f, 'catches', 0.4, { ...held, worth: 1.3 });
        this.comment(SKAT.legs2);
      }
      if (l.kind === 'gold' && this.show.state.firstTime('hunt:gold2')) this.comment(SKAT.gold2);
    },
    paired: (f, mate, l) => {
      this.sound('join', { vol: 0.5, pitch: 1.1 });
      for (const x of [f, mate]) this.buzz(x, 0.5, 0.7, 130);
      this.glow.emit(v0.copy(l.pos).setY(l.pos.y + 1), { count: 10, spread: 4, colors: [f.p.color, '#ffffff'], size: [0.14, 0.3], life: [0.3, 0.6], drag: 2 });
      if (this.show.state.firstTime('hunt:pair')) this.comment(SKAT.pair, true);
    },
    thrown: (f, _l, _to, home) => {
      this.sound('whoosh', { vol: 0.6, pitch: home ? 0.8 : 1.1 });
      this.buzz(f, 0.5, 0.5, 120);
      this.jolt(f, 0.1, 4);
    },
    dived: (f) => {
      this.sound('whoosh', { vol: 0.45, pitch: 1.5 });
      this.puff(f.pos.x, f.pos.z, 7, 1.1);
      this.jolt(f, 0, 7);
    },
    tackled: (f, r, l) => {
      const at = v0.copy(r.pos).setY(r.pos.y + 1.6);
      this.hitStop(0.07);
      this.sound('bump', { vol: 0.9, pitch: 0.8 });
      this.sound('splat', { vol: 0.35, pitch: 1.2 });
      this.glow.emit(at, { count: 18, spread: 9, colors: ['#ffffff', '#ffe27a'], size: [0.18, 0.42], life: [0.18, 0.4], drag: 3 });
      this.puff(r.pos.x, r.pos.z, 12, 1.5);
      this.jolt(f, 0.35, -5);
      this.jolt(r, 0.8);
      this.buzz(f, 0.7, 0.4, 130);
      this.buzz(r, 1, 0.9, 260);
      this.popIn(r, r.pos, SKAT_TEKST.hit, 'bad', 3.4);
      this.note(r, 'falls', 0.24, { who: [r, f], and: l ? [{ at: l.pos, up: 1, r: 1.3 }] : [], from: [f.face - 0.95, f.face + 0.95], fov: 38, worth: l ? 1.25 : 1 });
      this.show.state.count(f.p.member, 'bumps');
      if (l) {
        this.coins.burst(v1.copy(l.pos).setY(l.pos.y + 0.8), 22, 7, 5);
        this.sound('coin', { vol: 0.7 });
        this.sound('coin', { vol: 0.5, delay: 0.09, pitch: 1.2 });
        this.comment([SKAT.steal1, SKAT.steal2, SKAT.steal3]);
      }
    },
    dodged: (f, by) => {
      this.popIn(f, f.pos, SKAT_TEKST.ole, 'good', 4.6);
      this.popIn(by, by.pos, SKAT_TEKST.ole, 'bad', 3);
      this.sound('whip', { vol: 0.5 });
      this.note(f, 'saves', 0.12, { who: [f, by], and: f.loot ? [{ at: f.loot.pos, up: 1, r: 1.4 }] : [], from: [by.face - 0.9, by.face + 0.9], fov: 38, worth: 1.15 });
      f.p.fig.mood('smug', 1);
      this.comment(SKAT.ole);
    },
    shrugged: (f, by) => {
      this.popIn(f, f.pos, SKAT_TEKST.calm, 'good', 4.6);
      this.sound('boing', { vol: 0.5, pitch: 1.3 });
      this.glow.emit(v0.set(f.pos.x, f.pos.y + 2, f.pos.z), { count: 16, spread: 7, colors: ['#ffe27a', '#ffffff', f.p.color], size: [0.16, 0.38], life: [0.25, 0.5], drag: 3 });
      this.buzz(by, 0.4, 0.2, 120);
    },
    aside: (f) => {
      this.sound('whoosh', { vol: 0.35, pitch: 1.8 });
      this.puff(f.pos.x, f.pos.z, 6, 0.9);
    },
    jumped: (f) => {
      this.sound('boing', { vol: 0.16, pitch: 1.5 + Math.random() * 0.2 });
      this.puff(f.pos.x, f.pos.z, 5, 0.8);
    },
    bounced: (l, v) => {
      this.puff(l.pos.x, l.pos.z, Math.min(12, v), 1.2);
      this.sound('thud', { vol: Math.min(0.7, 0.14 + v * 0.05), pitch: 0.9 });
      if (v > 5) {
        this.coins.burst(v0.copy(l.pos).setY(l.pos.y + 1), 5, 5, 3);
        this.sound('coin', { vol: 0.3, pitch: 0.9 + Math.random() * 0.4 });
      }
      for (const f of this.folks) if (flat(f.pos, l.pos) < 9) this.jolt(f, Math.min(0.25, v * 0.02));
    },
    home: (l, team, by, thrown) => this.cameHome(l, team, by, thrown),
    piled: (l, team) => {
      const at = this.piles[team].world(v0.set(0, 1.2, -1)).clone();
      const n = l.worth > 1 ? 90 : 55;
      this.coins.burst(at, n, 13, 4.2, undefined, 2.4);
      this.glow.emit(at, { count: 40, spread: 6, vel: v1.set(0, 9, 0), colors: ['#ffe27a', '#fff6cf', '#ffb52e', CONFIG.teams[team].color], size: [0.2, 0.5], life: [0.5, 1.2], gravity: 8, drag: 0.8 });
      this.sound('shatter', { vol: 0.12, pitch: 1.6 });
      for (let i = 0; i < 6; i++) this.sound('coin', { vol: 0.4, delay: i * 0.07, pitch: 0.9 + i * 0.08 });
    },
    buried: () => {},
    ran: (l) => {
      this.sound('squeak', { vol: 0.9, pitch: 1.5 });
      this.sound('boing', { vol: 0.5, pitch: 1.3 });
      this.message(SKAT_TEKST.legs, 'warn', 1.5, SKAT_TEKST.legsSub);
      this.comment(SKAT.legs, true);
      this.puff(l.pos.x, l.pos.z, 8, 1.2);
    },
    tired: () => this.comment(SKAT.legs3),
    boo: (l, hit) => {
      const at = v0.copy(l.pos).setY(l.pos.y + 2.4).clone();
      this.boom(at, { size: 1.2, color: '#ff4d8d' });
      this.bits.emit(at, { count: 120, spread: 13, vel: v1.set(0, 7, 0), colors: ['#ff4d8d', '#ffd23f', '#3ddcff', '#8b5cd6', '#ffffff'], size: [0.3, 0.6], life: [1.2, 2.4], gravity: 7, drag: 1.4 });
      this.sound('boing', { vol: 1 });
      this.sound('tada', { vol: 0.4, pitch: 0.7 });
      this.message(SKAT_TEKST.jack, 'warn', 1.3);
      this.comment(SKAT.jack, true);
      this.guest?.startle?.(0.5);
      for (const f of this.folks) if (flat(f.pos, l.pos) < 20) this.jolt(f, 0.7);
      for (const f of hit) {
        this.buzz(f, 1, 1, 350);
        this.note(f, 'falls', 0.24, { who: hit, and: [{ at: l.pos, up: 2.6, r: 1.9 }], fov: 44, worth: 1.3 });
      }
    },
    landed: (l, hit) => {
      this.omen.k = 0;
      this.message(SKAT_TEKST.gold, 'good', 2.5, SKAT_TEKST.goldSub);
      this.boom(v0.copy(l.pos).setY(l.pos.y + 0.6).clone(), { size: 1.7, color: '#ffc94a' });
      this.puff(l.pos.x, l.pos.z, 30, 3, 3);
      this.coins.burst(v0.copy(l.pos).setY(l.pos.y + 1.6), 60, 12, 7, undefined, 2.4);
      this.sound('gong', { vol: 0.7 });
      this.guest?.startle?.(0.6);
      for (const f of this.folks) {
        this.jolt(f, 1);
        this.buzz(f, 0.9, 0.7, 380);
      }
      // (time is still almost standing still)
      for (const f of hit) this.note(f, 'falls', 0.6, { who: hit, and: [{ at: l.pos, up: 1.6, r: 2.3 }], fov: 46, blur: 0.4, worth: 1.5 });
    },
    vanished: (l) => {
      this.puff(l.pos.x, l.pos.z, 14, 1.8, 2);
      this.sound('svup', { vol: 0.5, pitch: 0.6 });
      if (l.kind !== 'jack') this.comment(this.worldId === 'stue' ? SKAT.lost2 : SKAT.lost);
    },
  };

  private cameHome(l: Chest, team: TeamId, by: Folk[], thrown: boolean): void {
    this.party_[team] = 1.5;
    this.sound('tada', { vol: 0.6, pitch: 1.1 });
    this.sound('cheer', { vol: 0.4 });
    for (const f of this.sim.folks) {
      if (f.team !== team) continue;
      this.buzz(f, 0.7, 0.9, 300);
      this.popIn(f, this.sim.camps[team], `+${l.worth}`, 'good', 5);
      this.view.own[f.p.index].flash = 0.22;
      this.view.own[f.p.index].flashColor.set('#ffd970');
    }
    // the gold bursts out when the chest has landed on the pile, and that's the picture
    const pile = this.piles[team].world(v0.set(0, 0, -1)).clone();
    by.forEach((f, i) => {
      f.p.fig.mood('happy', 1.6);
      if (i) this.show.state.count(f.p.member, 'treasure', l.worth);
      else this.note(f, 'treasure', 0.82, { who: by, and: [{ at: pile, up: 1.7, r: 1.7 }], smile: true, from: [Math.atan2(-pile.x, -pile.z)], up: 0.12, worth: l.kind === 'gold' ? 1.5 : 1.15 }, l.worth);
    });
    const line = l.kind === 'gold' ? SKAT.gold3 : thrown ? SKAT.far : pick([SKAT.home1, SKAT.home2, SKAT.home3, SKAT.home4]);
    this.addPoints(team, l.worth);
    this.gui.score(team, this.score[team]);
    if (this.phase !== 'play') return;
    const need = CONFIG.games.huntToWin - this.score[team];
    if (need <= 0) {
      this.win(team);
      return;
    }
    if (need === 1 && !this.matchPoint) {
      this.matchPoint = true;
      this.comment(SKAT.match, true);
      this.show.audio.setIntensity(0.85, 1);
    } else this.comment(line, l.kind === 'gold');
  }

  /** What the one who lives here is up to. */
  private readonly visitor = {
    stirred: (at: THREE.Vector3): void => {
      this.sound('meow', { vol: 0.35, pitch: 0.8 });
      for (const f of this.folks) if (flat(f.pos, at) < 18) this.popIn(f, at, SKAT_TEKST.hush, 'bad', 9);
      this.comment(SKAT.cat1);
    },
    coming: (): void => {
      const w = this.worldId;
      const text = w === 'skov' ? SKAT_TEKST.troll : w === 'stue' ? SKAT_TEKST.cat : SKAT_TEKST.zorp;
      this.message(text, 'warn', 1.5);
      if (w === 'stue') {
        this.sound('meow', { vol: 0.9 });
        this.sound('growl', { vol: 0.5, pitch: 1.6 });
        return;
      }
      this.sound('whistle', { pitch: 0.7, vol: 0.5 });
      this.comment(w === 'skov' ? SKAT.troll1 : SKAT.zorp1, true);
    },
    struck: (_g: Guest, at: THREE.Vector3, hit: Folk[], l: Chest | null): void => {
      this.sound('thud', { vol: 0.8, pitch: 0.6 });
      this.puff(at.x, at.z, 18, 2, 2);
      for (const f of this.folks) if (flat(f.pos, at) < 14) this.jolt(f, 0.5);
      const w = this.worldId;
      const home = this.land.resident!.root.position;
      for (const f of hit) {
        this.buzz(f, 1, 0.8, 320);
        // whoever did it looks over their shoulder – but nobody sees that high up what has caught them in its light
        const from = [Math.atan2(at.x - home.x, at.z - home.z)];
        if (w === 'maane') this.note(f, 'falls', 0.85, { who: hit, and: l ? [{ at: l.pos, up: 1, r: 1.4 }] : [], smile: true, up: 0.02, fov: 40, worth: 1.4 });
        else if (f !== hit[0]) this.tally(f, 'taken');
        else this.note(f, 'taken', w === 'skov' ? 0.8 : 0.2, { who: hit, smile: true, from: [from[0] - 0.25, from[0] + 0.25], up: 0.05, fov: 40, blur: 0.4, worth: 1.45 });
      }
      if (w === 'maane' && (hit.length || l)) {
        this.sound('zap', { vol: 0.5, pitch: 0.7 });
        if (hit.length) this.comment(SKAT.zorp2, true);
      } else if (w === 'skov' && hit.length) {
        this.sound('freeze', { vol: 0.6 });
        this.comment(SKAT.troll2, true);
      } else if (w === 'stue') {
        this.sound('slap', { vol: 0.9, pitch: 0.7 });
        if (hit.length) this.comment(SKAT.cat2, true);
        else if (l) this.comment(SKAT.cat3, true);
        for (const f of hit) this.popIn(f, f.pos, SKAT_TEKST.hit, 'bad', 3.4);
      }
    },
    dropped: (hit: Folk[]): void => {
      this.sound('svup', { vol: 0.5, pitch: 0.7 });
      for (const f of hit) this.jolt(f, 0.3);
    },
  };

  // ═════════════════════════════ every frame ═════════════════════════════

  protected idle(dt: number): void {
    super.idle(dt);
    if (!this.sim) return;
    const playing = this.phase === 'play';
    const won = this.phase === 'won' || this.phase === 'outro';
    if (!playing) {
      this.guest?.update(dt, false);
      this.rails?.update(dt, false);
    }
    this.digs.update(dt);
    this.coins.update(dt);
    this.clods.update(dt);
    this.omen.update(dt);
    // the ones who lost stand on the hills and in the hollows round the podium
    if (this.tidy) for (const p of this.players) if (!this.winners.includes(p)) p.fig.root.position.y = this.field.floor(p.fig.root.position.x, p.fig.root.position.z);
    for (const t of TEAM_IDS) this.piles[t].hoard.update(dt);
    for (const l of this.loots) {
      // a chest that flew home when the game ended still lands on the pile
      if (won && l.state === 'home') this.landHome(l, dt);
      l.place(dt, this.time);
      this.shine(l, dt, playing);
    }
    for (const f of this.folks) {
      if (this.tidy) break;
      f.p.fig.root.visible = true;
      this.dance(f);
      f.show(dt, this.time, !playing);
    }
    if (!won) this.melt(dt);
    if (this.ownCamera) this.shootAll(dt);
    if (won) return;
    if (this.view.split > 0.5) this.see(dt);
  }

  private landHome(l: Chest, dt: number): void {
    l.t += dt;
    const k = clamp(l.t / 0.62, 0, 1);
    l.pos.lerpVectors(l.slip, l.aim, k);
    l.pos.y += Math.sin(k * Math.PI) * 3.4;
    if (k < 1) return;
    this.piles[l.last!].hoard.add(l.worth);
    this.tell.piled(l, l.last!);
    l.set('off');
  }

  /** Whoever has just brought one home dances until they want to run again. */
  private dance(f: Folk): void {
    const { fig } = f.p;
    const free = f.joy > 0 && f.mode === 'run' && f.hold === 'none' && f.want.length() < 0.35 && f.digging <= 0;
    if (free && !fig.playing) {
      fig.play(pick(['cheer', 'floss', 'dab', 'arms', 'jump'] as const));
      fig.mood('happy', 1.2);
    } else if (!free && fig.playing) fig.play(null);
    // faces: the tongue out when digging, big eyes when it burns
    if (f.digging > 0) fig.mood('effort', 0.25);
    else if (f.hold === 'solo' || f.hold === 'drag') fig.mood('effort', 0.25);
    else if (f.hold === 'pair') fig.mood('happy', 0.25);
    else if (f.heat > 0.85 && f.mode === 'run') fig.mood('wow', 0.2);
  }

  /** Light over every treasure that can be seen, and over a buried one nobody finds. */
  private shine(l: Chest, dt: number, playing: boolean): void {
    let want = 0;
    if (playing) {
      if (l.state === 'buried') {
        // (in the last seconds nobody has time to search)
        const hurry = this.overtime || (this.golds > 0 && this.left < GOLD_AT);
        const every = hurry ? 0.5 : CONFIG.games.huntHintEvery;
        if (HuntSim.hinted(l, every)) {
          want = 0.62 + 0.2 * Math.sin(this.time * 3);
          if (l.waits - dt <= every && !hurry) {
            this.comment(SKAT.hint);
            this.sound('sparkle', { vol: 0.5 });
          }
        }
      } else if (l.state === 'rest' || l.state === 'run') want = 0.55;
      else if (l.state === 'held') want = 0.42;
    }
    l.beam.want = want;
    const m = l.beam.mesh.position;
    m.set(l.state === 'sky' ? l.aim.x : l.pos.x, l.state === 'buried' ? l.site!.at.y : l.state === 'sky' ? l.aim.y : l.pos.y, l.state === 'sky' ? l.aim.z : l.pos.z);
    l.beam.color = l.state === 'held' && l.by[0] ? CONFIG.teams[l.by[0].team].color : l.kind === 'legs' ? '#ff7ab8' : '#ffc94a';
    l.beam.update(dt);
    if (l.state === 'sky' && playing) {
      // a comet with a tail of gold
      const far = smoothstep(flat(l.pos, l.aim), 0, 30);
      this.glow.emit(l.pos, { count: 9, jitter: 0.8 + far, spread: 2.4, colors: ['#ffe27a', '#ffb52e', '#fff6cf', '#ff7a2a'], size: [0.7 + far * 1.4, 1.6 + far * 2.6], life: [0.35, 1.1], drag: 1, grow: 0.25 });
      this.bits.emit(l.pos, { count: 2, spread: 5, colors: ['#ffd45a', '#fff3b0'], size: [0.2, 0.45], life: [0.8, 1.6], gravity: 5, drag: 0.6 });
    } else if (l.out && l.state !== 'home' && Math.random() < dt * 9) this.glow.emit(v0.set(l.pos.x, l.pos.y + 1.4, l.pos.z), { count: 1, jitter: 1.3, vel: v1.set(0, 0.8, 0), colors: ['#fff3b0', '#ffd45a'], size: [0.12, 0.3], life: [0.4, 0.9] });
  }

  // ═════════════════════════════ four pictures ═════════════════════════════

  /** Two with one chest look at one picture. */
  private melt(dt: number): void {
    for (const t of TEAM_IDS) {
      const d = this.sim.duos[t];
      const want = this.phase === 'play' && d.l && d.t > 0.3 ? 1 : 0;
      const j = this.view.join[t];
      const next = clamp(j + (want ? dt : -dt) / 0.28, 0, 1);
      const [a, b] = [this.chasers[t === 'kids' ? 0 : 1], this.chasers[t === 'kids' ? 2 : 3]];
      if (!b) continue;
      if (j > 0.5 && next <= 0.5) b.from(a);
      this.view.join[t] = next;
    }
  }

  /** What a camera should show of somebody right now. */
  private shoot(f: Folk): Shoot {
    const o = this.film[f.p.index];
    const d = this.sim.duos[f.team];
    o.steer = f.mode === 'knock' || f.mode === 'dive' ? 0 : 1;
    o.turn = null;
    o.clear = f.mode === 'snow' ? 4.4 : 2;
    o.at.copy(f.pos);
    o.vel.copy(f.vel).setY(0);
    o.span.set(0, 0, 0);
    const camp = this.sim.camps[f.team];
    if (this.party_[f.team] > 0 && f.hold === 'none' && f.mode === 'run' && flat(f.pos, camp) < 24) {
      // it's home: over the shoulder to the pile while the gold rains down
      o.steer = 0;
      const d = flat(f.pos, camp);
      const back = Math.atan2(camp.x, camp.z);
      o.turn = d > 6 ? Math.atan2(camp.x - f.pos.x, camp.z - f.pos.z) : back;
      o.at.lerp(v0.copy(camp).setY(f.pos.y), d > 6 ? 0.25 : 0.5);
      return Object.assign(o, { dist: 11.5, high: 4.6, ahead: 3, fov: 56 });
    }
    if (d.l && f.hold === 'pair') {
      const big = d.l.kind === 'gold' ? 1.6 : 0;
      o.at.set(d.at.x, (d.a.pos.y + d.b.pos.y) / 2, d.at.z);
      o.span.subVectors(d.a.pos, d.at).setY(0);
      o.vel.copy(d.vel);
      Object.assign(o, { dist: 12.4 + big, high: 5.6 + big * 0.6, ahead: 5.5, fov: 62 });
    } else if (f.mode === 'lifted') Object.assign(o, { dist: 13, high: 4.5, ahead: 1, fov: 58 });
    else if (f.mode === 'snow') Object.assign(o, { dist: 7.6, high: 3.6, ahead: 0.8, fov: 52 });
    else if (f.digging > 0) {
      // from the side, so the hole isn't hidden behind whoever digs it
      const c = this.chasers[f.p.index];
      const off = turnTo(f.face, c.yaw);
      o.turn = f.face + (off >= 0 ? 1 : -1) * 1.05;
      o.at.x += Math.sin(f.face) * 0.9;
      o.at.z += Math.cos(f.face) * 0.9;
      Object.assign(o, { dist: 7.6, high: 4.7, ahead: 0.6, fov: 52 });
    }
    else if (f.hold === 'solo') Object.assign(o, { dist: 11, high: 5.4, ahead: 4.6, fov: 54 });
    else if (f.hold === 'drag') Object.assign(o, { dist: 11.5, high: 5.6, ahead: 2, fov: 56 });
    else Object.assign(o, { dist: 9.4, high: 4.3, ahead: 4.2, fov: 54 });
    return o;
  }

  private shootAll(dt: number): void {
    for (const f of this.folks) {
      const i = f.p.index;
      const first = this.folks.find((x) => x.team === f.team)!;
      const one = this.view.join[f.team] > 0.5;
      // the first one's camera listens to both sticks when they share a picture
      const c = this.chasers[i];
      if (one && f !== first) continue;
      let [x, y] = [f.p.move.x, f.p.move.y];
      if (one) {
        const m = this.sim.mate(f);
        if (m) [x, y] = [(x + m.p.move.x) / 2, (y + m.p.move.y) / 2];
      }
      const o = this.shoot(f);
      if (this.phase !== 'play') o.steer = 0;
      c.update(dt, o, x, y);
      if (this.swoop >= 1 && this.facing <= 0) continue;
      const pos = v0.copy(c.pos);
      const look = v1.copy(c.look);
      let { fov } = c.cam;
      if (this.facing > 0) fov = this.toFace(f, this.facing, pos, look, fov);
      if (this.swoop < 1) {
        // on the way down from the picture of the whole field
        const h = this.wide;
        const k = this.swoop;
        pos.lerpVectors(h.pos, pos, k);
        look.lerpVectors(h.look, look, k);
        fov = lerp(h.fov, fov, k);
      }
      c.cam.position.copy(pos);
      c.cam.lookAt(look);
      c.cam.fov = fov;
      c.cam.updateProjectionMatrix();
      c.cam.updateMatrixWorld(true);
    }
  }

  /** Move a camera round in front of the one it follows (k = 1: all the way), on the side where the partner isn't. */
  private toFace(f: Folk, k: number, pos: THREE.Vector3, look: THREE.Vector3, fov: number): number {
    const d = pos.sub(f.pos);
    const from = Math.atan2(d.x, d.z);
    const side = f.p.slot ? -1 : 1;
    let turn = turnTo(from, f.face - side * 0.3);
    if (Math.sign(turn) !== side) turn += side * Math.PI * 2;
    const a = from + turn * k;
    const r = lerp(Math.hypot(d.x, d.z), 7.6, k);
    pos.set(f.pos.x + Math.sin(a) * r, f.pos.y + lerp(d.y, 2.9, k), f.pos.z + Math.cos(a) * r);
    // (it looks where they look only when it's well round behind them: before that, one would slip out of one's own picture, if it's a tall one)
    look.lerp(v2.copy(f.pos).addScaledVector(UP, 2), 1 - Math.max(0, Math.cos(Math.min(Math.PI, Math.abs(turn * k)))) ** 4);
    return lerp(fov, 39, k);
  }

  protected beforeView(cam: THREE.PerspectiveCamera, i: number): void {
    super.beforeView(cam, i);
    // (the photographer takes his picture before the others are drawn, and with a camera of his own)
    const press = !this.view.cams.includes(cam);
    this.lens?.pose(press);
    if (this.fur) this.fur.on = this.ownCamera && this.view.split > 0.5;
    if (!this.sim || !this.ownCamera) return;
    this.guest?.before?.(cam, press || (i <= this.lastEye && !this.pressed));
    this.pressed = press;
    if (!press) this.lastEye = i;
    const me = this.folks.find((f) => f.p.index === i);
    if (!me) return;
    const at = me.pos;
    for (const c of this.crumbs) c.before(cam);
    // the cross on the ground can only be seen close by, and a pillar of light doesn't blind whoever stands in it
    this.digs.show((s) => 1 - smoothstep(Math.hypot(s.at.x - at.x, s.at.z - at.z), 9, 14));
    for (const l of this.loots) if (l.beam.mesh.visible) l.beam.dim(l.by.includes(me) ? 0.12 : smoothstep(flat(l.beam.mesh.position, cam.position), 5, 17));
    // nobody stands with their back against the lens
    if (!press) for (const f of this.folks) f.p.fig.root.visible = f === me || Math.hypot(f.pos.x - cam.position.x, f.pos.z - cam.position.z) > 2.6 || Math.abs(f.pos.y - cam.position.y) > 6;
  }

  // ═════════════════════════════ what is written ═════════════════════════════

  /** A word that pops up in one player's picture. */
  private popIn(f: Folk, at: THREE.Vector3, text: string, cls: 'good' | 'bad' | '' = '', up = 2.4): void {
    const i = this.view.join[f.team] > 0.5 ? (f.team === 'kids' ? 0 : 1) : f.p.index;
    const s = this.view.project(v0.set(at.x, at.y + up, at.z), v1, i);
    if (!s.visible) return;
    const r = this.view.frameRect(i);
    const d = el('div', `hn-pop ${cls}`, text);
    d.style.left = `${clamp(s.x, r.x + 130, r.x + r.w - 130).toFixed(0)}px`;
    d.style.top = `${clamp(s.y, r.y + 150, r.y + r.h - 40).toFixed(0)}px`;
    this.layer.appendChild(d);
    window.setTimeout(() => d.remove(), 1100);
  }

  private see(dt: number): void {
    const playing = this.phase === 'play';
    for (const f of this.folks) {
      const i = f.p.index;
      const c = this.eye(f);
      const buried = this.sim.nearest(f.pos) !== null;
      const names: EyeNow['names'] = [];
      for (const g of this.folks) if (g !== f && g.mode !== 'knock') names.push({ player: g.p, at: v0.copy(g.pos).setY(g.pos.y + (g.hold === 'solo' ? 5.9 : 4.4)).clone(), far: g.pos.distanceTo(c.pos) });
      this.hud_[i] = {
        heat: playing && buried && f.hold === 'none' ? f.heat : -1,
        lead: fair.has('huntCompass', f.team) ? turnTo(f.lead, c.facing) : null,
        tip: playing ? tipFor(f, this.known) : null,
        marks: playing ? marksFor(f, this.known) : [],
        names,
      };
    }
    for (const f of this.folks) this.gui.tall(f.p, this.view.join[f.team] > 0.5);
    this.gui.update(dt, this.hud_);
    const dots: Dot[] = [];
    for (const l of this.loots) if (l.out) dots.push({ x: l.state === 'sky' ? l.aim.x : l.pos.x, z: l.state === 'sky' ? l.aim.z : l.pos.z, kind: l.kind === 'gold' ? 'gold' : 'chest', color: '#ffcf3a' });
    if (this.guest && this.guest.k > 0) dots.push({ x: this.guest.at.x, z: this.guest.at.z, kind: 'danger', color: '#ff4030', r: this.guest.reach });
    for (const f of this.folks) dots.push({ x: f.pos.x, z: f.pos.z, kind: 'player', color: f.p.color, yaw: f.face });
    this.gui.draw(dt, dots);
  }

  // ═════════════════════════════ the end ═════════════════════════════

  protected partyAt(): THREE.Vector3 {
    const [x, z] = this.plan.party;
    return new THREE.Vector3(x, this.field.ground(x, z), z);
  }

  protected onWon(team: TeamId | null): void {
    this.tidy = true;
    this.winners = team ? this.mates(team) : this.players;
    this.gui.on = false;
    this.view.join.kids = this.view.join.adults = 0;
    for (const l of this.loots) {
      if (l.state === 'home') continue;
      this.sim.release(l);
      l.set('off');
    }
    for (const f of this.folks) f.calm();
    for (const f of this.folks) f.p.fig.root.visible = true;
    for (const c of this.crumbs) c.all();
    if (this.guest) this.guest.ring.k = 0;
    // the base's camera is number 0
    const c = this.view.cams[this.view.solo];
    if (c !== this.view.cam) {
      this.view.cam.position.copy(c.position);
      this.view.cam.quaternion.copy(c.quaternion);
      this.view.cam.fov = c.fov;
      this.view.cam.updateProjectionMatrix();
    }
    this.view.solo = 0;
    this.view.split = 0;
    this.ownCamera = false;
    const at = this.partyAt();
    for (let i = 0; i < 9; i++) this.coins.burst(v0.set(at.x + Math.sin(i * 0.7) * 4, at.y + 4 + (i % 3) * 2, at.z + Math.cos(i * 0.7) * 3 - 1), 14, 9, 4, undefined, 2.6);
  }

  protected interest(out: THREE.Vector3): THREE.Vector3 | null {
    if (!this.sim || this.phase === 'card' || this.phase === 'ready') return null;
    const l = this.loots.find((x) => x.state === 'held') ?? this.loots.find((x) => x.out);
    if (l) return out.copy(l.pos);
    const f = this.folks[Math.floor(this.time / 3) % this.folks.length];
    return out.copy(f.pos).setY(f.pos.y + 1.5);
  }

  protected floorAt(x: number, z: number): number {
    return this.field.floor(x, z);
  }

  protected lightAt(p: Player, out: THREE.Vector3): number {
    out.copy(this.folkOf(p).pos).addScaledVector(UP, 1.5);
    return 0.2;
  }

  exit(): void {
    for (const f of this.folks) f.strip();
    super.exit();
  }
}
