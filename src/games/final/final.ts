import '../../styles/finale.css';
import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { getPurchases } from '../../content/shop.ts';
import { SKIFT_TEKST } from '../../content/spil/arkade.ts';
import { FINALE as F, FINALE_LEGS, FINALE_TEKST as T } from '../../content/spil/finale.ts';
import { AWARDED } from '../../engine/fair.ts';
import type { Btn } from '../../engine/input.ts';
import { allMembers, TEAM_IDS } from '../../engine/state.ts';
import { clamp, ease, formatPoints, pick } from '../../engine/util.ts';
import type { HostPhoto } from '../../magi/photos.ts';
import { type PhotoUse, type SceneHostInfo, STOPS } from '../../remote/protocol.ts';
import { buttonOf, nextTurns } from '../../ui/handover.ts';
import type { CardOpts } from '../../ui/versus-card.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import { upTo, wholePicture } from './fancam.ts';
import { BLOOM, type Cue, type Goal, type LegKind, Match, SKIP, STOP, wrap } from './match.ts';
import { skyFace, skyWord } from './oldyear.ts';
import { DECK } from './rink.ts';
import { type Angle, angle, ARRIVAL, carousel, FAMILY, farewell, FRONT_ROW, GIANTS, HERO, hero, lastShove, PIT, pit, podiumRide, SKYWARDS, SLEEPER, SWOOP, takeOff } from './shots.ts';
import type { Mate } from './squad.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  BUMPERBOLD, the finale: two against two in bumper cars on ice, in a stadium
//  full of life. The ball is the old year, and a goal is an exit: whoever
//  scores shoots it out over the city.
//
//  The whole family plays: after every round the next pair drives, and those
//  who don't cheer from their bench. Every round has a story of its own (other
//  old years join in, two giants lift the rink, somebody turns off the light),
//  and if nobody is in front at the end, the goals grow until somebody scores.
//
//  This file is the evening: who drives when, what happens next, who has won,
//  and what the host can skip. The match itself is in match.ts. Points stay
//  secret until the ceremony – only goals are shown.
// ─────────────────────────────────────────────────────────────────────────────

/** Where Zorp waits with his saucer while the match is on. */
const PARKED = new THREE.Vector3(-13, 21, -23);
const v3 = new THREE.Vector3();
const eye = new THREE.Vector3();
/** Over the roofs of the city: that's where the old year says goodbye. (To the right, because the moon has the left side.) */
const HEAVEN = new THREE.Vector3(150, 180, -300);
const GOLD = ['#ffc62e', '#ffdc6a', '#fff3cf'];

export class FinaleGame extends Match {
  protected lastReplay = -99;
  protected replays = 0;
  /** Goals in this round that stopped the game: from the fourth on the party is shorter. */
  protected parties = 0;
  protected replaysAll = 0;
  protected swaps: { p: Player; from: Mate; to: Mate; stays: boolean }[] = [];
  /** The cards are up: who has which half of which controller? */
  protected asking = false;
  /** (Bots answer after a moment.) */
  protected readonly botFound = new Map<number, number>();
  /** The last thing of all: how hard everybody pushes (0–1), or −1. */
  protected shove = -1;
  protected armed = 0;
  protected hammer = 0;
  /** The old year's last greeting. */
  protected oldFace!: HTMLCanvasElement;
  protected oldWords: HTMLCanvasElement[] = [];

  // ═════════════════════════════ what it is ═════════════════════════════

  protected describe(): ArcadeSpec {
    const bought = getPurchases(this.show.state);
    const gear = (['cannon', 'freeze', 'magnet'] as const).filter((id) => TEAM_IDS.some((t) => bought[t].some((x) => x.id === id)));
    return {
      title: T.title,
      icon: T.icon,
      sub: T.sub,
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: T.howStick },
        { icon: 'A', text: T.howA },
        { icon: 'B', text: gear.length ? `${T.howBGear} ${gear.map((id) => T.gear[id][0]).join(' ')}` : T.howB },
        { icon: '🔥', text: T.howFire },
      ],
      rules: [F.rule1, F.rule2, F.rule3, F.rule4],
      variant: F.rule1,
      seconds: 0,
    };
  }

  protected onCard(o: CardOpts): CardOpts {
    this.tv.go(carousel, 999, 1.4);
    return { ...o, points: `${formatPoints(this.worth)} ${T.reward}`, together: T.mid };
  }

  /** What a goal is worth tonight (see goalWorth in engine/fair.ts). */
  protected get worth(): number {
    return this.cell.value;
  }

  /** (One that's on may well be there for the goal and its replay.) */
  protected get catching(): boolean {
    return !this.inPart;
  }
  enter(): void {
    super.enter();
    this.oldFace = skyFace();
    this.oldWords = T.thanks.map(skyWord);
  }

  // ═════════════════════════════ in the beginning: a dark stadium ═════════════════════════════

  protected async opening(): Promise<void> {
    const { stadium: s, tv } = this;
    const a = this.show.audio;
    await this.script(() =>
      this.part(async () => {
        s.light = 0;
        this.gloom = this.wantGloom = 0.55;
        // (nothing rolls yet: the old year is asleep on the centre spot)
        this.sim.serve(0, 0, 0, 0);
        this.screenText.film(true);
        a.setMusic('lounge');
        a.setIntensity(0.2, 0);
        tv.fly(ARRIVAL, 9.5);
        await this.pause(1.6);
        this.kurtSays.line(F.open1, 3);
        await this.pause(3.1);
        // one mast after the other
        this.sound('clunk', { vol: 0.9 });
        s.light = 0.4;
        this.shake(0.1);
        await this.pause(0.55);
        this.sound('clunk', { vol: 1, pitch: 0.92 });
        s.light = 0.75;
        await this.pause(0.55);
        this.sound('clunk', { vol: 1.1, pitch: 0.84 });
        s.light = 1;
        this.wantGloom = 0;
        a.setMusic('finale');
        a.setIntensity(0.5, 0);
        this.sound('cheer', { vol: 1 });
        s.cheer('all', 1);
        s.screen.words(T.title, T.sub);
        this.guests.cheer(-1);
        this.guests.cheer(1, 0.7);
        for (const x of [-70, 70]) this.world.fireworks.burst(v3.set(x, 95, -210).clone(), { size: 2, shape: 'peony', colors: [CONFIG.teams[x < 0 ? 'kids' : 'adults'].color, '#ffffff'], flash: 0.4 });
        await this.pause(4, () => tv.done);
        s.crowd.startWave(-1);
        tv.fly(FRONT_ROW, 5.4);
        await this.tell(F.open2, 0.2);
        this.show.kurt3d.wave(1.2);
        await this.pause(1.4, () => tv.done);
        tv.fly(SLEEPER, 6);
        await this.tell(F.secret, 0.5);
        if (this.worth > CONFIG.finale.goalPoints) await this.dearer();
      }),
    );
    // (the same picture, whether somebody was in a hurry or not)
    if (this.worth > CONFIG.finale.goalPoints) this.price(this.worth);
    s.light = 1;
    this.wantGloom = 0;
    this.rolling = false;
    this.screenText.film(false);
    this.skipLine();
    if (this.over) return;
    a.setMusic('finale');
    a.setIntensity(0.45, 0.5);
    tv.go(carousel, 999, 0);
  }

  /** There's a long way between the teams, so the goals are worth more tonight. That's a rule, so everybody gets to know. */
  private async dearer(): Promise<void> {
    const { tv, stadium: s } = this;
    this.price(CONFIG.finale.goalPoints);
    this.sound('whoosh', { vol: 0.8, pitch: 0.7 });
    tv.fly(upTo(s.screen.root.position), 2.2, 0.4);
    await this.pause(1.7);
    this.kurtSays.line(F.dear, 3);
    await this.pause(1.1);
    // up it goes, note by note
    const steps = Math.ceil((this.worth - CONFIG.finale.goalPoints) / 100);
    for (let i = 1; i <= steps; i++) {
      this.price(Math.min(this.worth, CONFIG.finale.goalPoints + i * 100));
      this.sound('tick', { vol: 0.8, pitch: 0.8 + i * 0.09 });
      await this.pause(Math.max(0.09, 1.5 / steps));
    }
    this.sound('tada', { vol: 0.8 });
    this.sound('cheer', { vol: 1.1 });
    s.cheer('all', 1);
    s.flash(1);
    s.crowd.startWave(1);
    for (const x of [240, 1680]) this.show.stage.fx.confetti(x, 420, 90, 1.1);
    await this.pause(1.6);
    await this.pause(8, () => !this.show.kurt.speaking);
    await this.pause(0.5);
  }
  private price(n: number): void {
    this.stadium.screen.words(formatPoints(n), T.reward, '#ffe14d', '#7a2fd0');
  }

  /** Before 3 – 2 – 1: Zorp comes with the ball. */
  protected async arrive(): Promise<void> {
    this.screenText.round(`${T.round} 1`);
    this.screenText.clock(CONFIG.finale.legSeconds, true);
    this.noise.start();
    this.stadium.screen.score(0, 0, T.board[0]);
    this.kurtSays.on('ready', 3);
    this.setUp(false);
    await this.wait(1.1);
  }

  protected begin(): void {
    void this.run(async () => {
      try {
        for (let i = 0; i < FINALE_LEGS; i++) await this.round(i);
        if (this.goals[0] === this.goals[1] && CONFIG.finale.goldenGoalSeconds > 0) await this.golden();
        await this.finish();
      } catch (e) {
        if (e !== STOP) throw e;
      }
    });
  }

  // ═════════════════════════════ a round ═════════════════════════════

  protected async round(i: number): Promise<void> {
    const kinds: LegKind[] = ['plain', 'years', 'tilt'];
    this.leg = i;
    this.legKind = i === FINALE_LEGS - 1 && i > 0 ? 'last' : (kinds[i] ?? 'more');
    this.replays = this.parties = 0;
    if (i > 0) {
      if (this.fancam.waiting) await this.part(() => this.fans());
      await this.part(() => this.change(i));
      this.changed();
      await this.part(() => this.banner());
      this.presented();
    }
    const T_ = CONFIG.finale.legSeconds;
    this.clock = T_;
    this.spent = this.dry = 0;
    this.cues = this.plan(T_).sort((a, b) => a.at - b.at);
    this.handicap();
    this.show.audio.setIntensity(0.62 + 0.1 * Math.min(2, i), 1.5);
    this.screenText.round(this.legKind === 'last' ? T.legs.last[0] : `${T.round} ${i + 1}`, this.legKind === 'last');
    await this.kickOff(false);
    if (i === 0) this.kurtSays.line(F.leg1, 1);
    while (this.clock > 0) {
      await this.pause(999, () => !!this.wentIn || this.clock <= 0);
      if (!this.wentIn && this.clock <= 0) {
        // it's on its way in: that's worth waiting for
        this.ticking = false;
        await this.pause(1.7, () => !!this.wentIn || !this.nearly());
      }
      const g = this.wentIn;
      this.wentIn = null;
      if (!g) break;
      await this.part(() => this.celebrateGoal(g));
      this.celebrated();
      if (this.clock <= 0) break;
      // (nobody comes all this way for two seconds)
      this.clock = Math.max(this.clock, 6);
      this.handicap();
      await this.kickOff(true);
    }
    await this.whistle();
  }

  /** The ball is about to go in. */
  protected nearly(): boolean {
    return ([-1, 1] as const).some((s) => this.sim.threat(this.sim.main, s) < 1.3);
  }

  /** Those who are far behind get a hand (they don't notice). */
  protected handicap(): void {
    const d = this.goals[0] - this.goals[1];
    this.sim.behind[0] = clamp((-d - 1) / 2, 0, 2);
    this.sim.behind[1] = clamp((d - 1) / 2, 0, 2);
  }

  /** Time's up. */
  protected async whistle(): Promise<void> {
    this.ticking = this.driving = false;
    this.layer.classList.add('cut');
    this.cues = [];
    this.wantLift[0] = this.wantLift[1] = 0;
    this.screenText.count(-1);
    this.sound('whistle');
    this.sound('whistle', { delay: 0.45, pitch: 0.94 });
    this.sound('cheer', { vol: 0.8, delay: 0.3 });
    this.stadium.cheer('all', 0.6);
    this.stadium.flash(0.6);
    this.guests.grip[0] = this.guests.grip[1] = 0;
    this.bank();
    if (this.leg < FINALE_LEGS - 1) this.kurtSays.on('legEnd', 2);
    if (this.wantGloom > 0) {
      this.wantGloom = 0;
      this.stadium.light = 1;
      this.sound('poweron');
    }
    await this.pause(1.5);
  }

  /** What this round is about. */
  protected plan(len: number): Cue[] {
    const kind = this.legKind;
    const cues: Cue[] = [];
    const add = (k: number, fn: () => void) => cues.push({ at: k * len, fn });
    if (kind === 'years' || (kind === 'more' && this.leg % 2 === 1)) {
      add(0.12, () => {
        this.kurtSays.line(F.years, 2);
        this.message(T.yearsIn, 'warn', 1.6);
        this.sound('svup', { pitch: 0.6 });
        this.stadium.crowd.startWave(1);
      });
      add(0.21, () => this.dropYear(1, F.year1));
      add(0.42, () => this.dropYear(2, F.year2));
      add(0.63, () => this.dropYear(3, F.year3));
    }
    if (kind === 'tilt' || (kind === 'more' && this.leg % 2 === 0)) {
      const hold = (from: number, to: number, side: 0 | 1, line: string) => {
        add(from - 0.03, () => {
          this.guests.grip[side] = 1;
          this.sound('growl', { vol: 0.5, pitch: side ? 1.7 : 0.8 });
        });
        add(from, () => {
          this.wantLift[side] = 1;
          this.kurtSays.line(line, 2);
          this.message(T.tilt, 'warn', 1.6);
          this.sound('roll', { vol: 0.9, pitch: 0.6 });
          this.stadium.cheer('all', 0.4);
        });
        add(to, () => {
          this.wantLift[side] = 0;
          this.guests.grip[side] = 0;
          this.sound('thud', { vol: 0.8, pitch: 0.6, delay: 0.3 });
        });
      };
      hold(0.16, 0.34, 0, F.tilt1);
      hold(0.43, 0.6, 1, F.tilt2);
      add(0.67, () => {
        this.guests.grip[0] = this.guests.grip[1] = 1;
        this.kurtSays.line(F.shake, 2);
        this.message(T.shake, 'warn', 1.8);
      });
      for (const k of [0.7, 0.725, 0.75]) add(k, () => this.rattleRink());
      add(0.77, () => void (this.guests.grip[0] = this.guests.grip[1] = 0));
      hold(0.85, 0.975, 0, F.tilt4);
    }
    if (kind === 'last') {
      cues.push({
        at: len - 17.5,
        fn: () => {
          this.sound('clunk', { pitch: 0.8 });
          this.sound('poweroff');
          this.stadium.light = 0;
          this.wantGloom = 1;
          this.message(T.dark, 'warn', 1.8);
          this.kurtSays.line(F.dark, 2);
          this.sound('ooh', { delay: 0.2 });
          this.show.audio.setIntensity(0.85, 1);
        },
      });
      cues.push({ at: len - 10.4, fn: () => (this.kurtSays.line(F.ten, 2), this.show.audio.setIntensity(1, 2)) });
    }
    return cues;
  }

  /** Another old year falls down from the sky. */
  protected dropYear(n: 1 | 2 | 3, line: string): void {
    const b = this.sim.balls[n];
    let best = v3.set(0, 0, 0);
    let far = -1;
    // (not on anybody's head)
    for (let i = 0; i < 10; i++) {
      const [x, z] = [(Math.random() * 2 - 1) * 8, (Math.random() * 2 - 1) * 5.5];
      const d = Math.min(...this.sim.cars.map((c) => Math.hypot(c.x - x, c.z - z)), ...this.sim.balls.filter((o) => o.on).map((o) => Math.hypot(o.x - x, o.z - z)));
      if (d > far) [far, best] = [d, v3.set(x, 0, z).clone()];
    }
    b.r = 1.15;
    b.life = n === 3 ? 0.6 : 1;
    b.leap = n === 2 && (CONFIG.year - n) % 4 === 0 ? 1 : 0;
    this.pitch.balls[n].free = false;
    this.pitch.balls[n].feeling = 'awake';
    this.sim.serve(n, best.x, best.z, 26);
    this.pitch.ring(best.x, best.z, 3.4, '#ffe14d', 1.1);
    this.sound('whoosh', { pitch: 0.5, vol: 0.8 });
    if (line) this.kurtSays.line(line, 1);
  }

  /** Both of them at once: the snow globe. */
  protected rattleRink(): void {
    this.sim.shake(5.2);
    this.jolt = 1;
    this.shake(0.7);
    this.sound('thud', { vol: 1, pitch: 0.7 });
    this.sound('rattle', { vol: 0.8 });
    this.stadium.cheer('all', 0.3);
    for (const p of this.players) this.show.input.rumble(p.team, 0.8, 0.8, 220, p.slot);
  }

  // ═════════════════════════════ kick-off ═════════════════════════════

  /** The cars in their places, and the saucer over the middle with the ball. */
  protected setUp(cut: boolean): void {
    const { sim } = this;
    this.rolling = this.driving = this.ticking = false;
    this.aims.fill(null);
    this.offAir();
    this.hammer = 0;
    this.trips.length = 0;
    for (const b of this.pitch.balls) {
      b.free = false;
      b.root.scale.setScalar(1);
    }
    sim.main.on = false;
    sim.lineUp();
    // the other years wait along the middle
    sim.balls.forEach((b, n) => {
      if (n && b.on) b.put(0, [0, -6.6, 6.6, -3.4][n], 0);
    });
    this.pitch.cut();
    this.read();
    this.carried = true;
    const ball = this.pitch.balls[0];
    ball.free = true;
    ball.feeling = 'awake';
    this.guests.fly(0, 9.4, 0, 0.85);
    this.tv.match(cut ? 0 : 1);
    this.tv.slant = 0;
    if (cut) this.tv.snap(this.live);
  }

  protected async kickOff(cut: boolean): Promise<void> {
    if (cut) {
      this.screenText.wipe();
      this.sound('whoosh', { vol: 0.8, pitch: 0.8 });
      await this.pause(0.3);
      this.setUp(true);
    } else if (!this.carried) this.setUp(false);
    await this.pause(1.6, () => this.guests.saucer.distanceTo(v3.set(0, 9.4, 0)) < 1.4);
    // let go!
    this.release4();
    await this.pause(1.6, () => this.landed);
    this.sound('whistle', { vol: 0.8 });
    this.ticking = true;
  }

  /** The ball falls, and the race for it is on. */
  protected release4(): void {
    const { sim } = this;
    const at = this.guests.saucer;
    this.carried = this.landed = false;
    this.pitch.balls[0].free = false;
    this.pitch.balls[0].root.visible = false;
    sim.serve(0, clamp(at.x, -3, 3), clamp(at.z, -3, 3), Math.max(3, at.y - DECK - 3.95));
    this.rolling = this.driving = true;
    this.layer.classList.remove('cut');
    this.sound('plop', { vol: 0.8, pitch: 0.8 });
    this.guests.fly(PARKED.x, PARKED.y, PARKED.z, 1.3);
  }

  // ═════════════════════════════ a goal ═════════════════════════════

  /** (It mustn't be called `celebrate`: that's the arcade's own way to end a game.) */
  protected async celebrateGoal(g: Goal): Promise<void> {
    const { tv, screenText: hud } = this;
    const team = CONFIG.teams[TEAM_IDS[g.team]];
    this.ticking = this.driving = false;
    this.hitStop(0.1);
    this.slowmo(0.3, 0.42);
    this.shake(0.5);
    tv.punch = 1;
    this.layer.classList.add('cut');
    const golden = this.legKind === 'golden';
    const quick = ++this.parties > 3 && !golden;
    const word = golden ? T.goalGold : g.own ? T.own : g.hot ? T.goalFire : g.worth > 1 ? T.goalTwo : T.goal;
    const sign = hud.goal(word, team.color, g.who?.member ?? null, g.helper?.member ?? null, g.own ? T.ownNote : '');
    this.kurtSays.on(golden ? 'goal' : g.own ? 'goalOwn' : g.hot ? 'goalFire' : g.even ? 'goalEven' : g.worth > 1 ? 'goalDouble' : Math.abs(this.goals[0] - this.goals[1]) === g.worth ? 'goalLead' : 'goal', 3);
    this.show.kurt3d.bounce();
    this.show.kurt3d.setMood('wow', 2);
    if (g.who) this.stadium.screen.hero(hud.album.get(g.who.member, 'star'), g.who.name, team.color, word);
    for (const c of this.sim.cars) this.pitch.cars[c.index].mood(c.team === g.team ? 'cheer' : 'sad', 3.4);
    try {
      await this.pause(0.44);
      const trip = this.trips.find((o) => o.n === g.n);
      if (trip) {
        const at = new THREE.Vector3();
        tv.go((k, t, o) => {
          if (!trip.gone) this.pitch.rink.deck.localToWorld(at.copy(trip.p));
          ride(k, t, o);
        }, 9, 0.12);
        const ride = farewell(tv.now, at);
      }
      const again = this.worthSeeing(g);
      await this.pause(again ? 1.35 : quick ? 1.3 : 1.55);
      this.stadium.cheer(g.team, 0.8);
      // (Zorp is already on his way with the next one)
      this.guests.fly(-5, 15, -12, 1.2);
      // … and who did it? (If it's shown again, the picture says so.)
      if (g.who && !again && !quick) {
        const i = g.who.index;
        this.turnRound(i);
        tv.go(hero(() => this.live.cars[i], this.pitch.cars[i].grow, this.freeSide(i), this.onIce), 9);
        this.sound('whoosh', { vol: 0.5 });
        await this.pause(1.5);
      }
      if (again) {
        hud.out(sign, 250);
        await this.replay(g);
      }
    } finally {
      hud.out(sign, 300);
    }
  }

  /** (Also when the host was in a hurry.) */
  protected celebrated(): void {
    // (if the game goes on, the frame stays until the logo covers the picture)
    if (this.clock <= 0 || this.legKind === 'golden') this.offAir();
  }
  protected offAir(): void {
    this.playback = null;
    this.screenText.replay(false);
  }

  /** One round on the spot, and then the nose towards the camera. */
  protected turnRound(i: number): void {
    const c = this.sim.cars[i];
    this.aims[i] = { x: c.x, z: c.z, yaw: 0, t: 1 };
    c.spin = 11;
  }

  /** From which side can they be filmed? Best from the middle of the rink (no goal posts there), unless somebody is in the way. */
  protected freeSide(i: number): 1 | -1 {
    const me = this.live.cars[i];
    const best = me.x > 0 ? -1 : 1;
    if (Math.abs(me.x) > HERO.room) return best;
    const others = [...this.live.cars.filter((_, j) => j !== i), ...this.sim.guards.map((g) => ({ x: g.x, z: g.z }))];
    const free = (side: 1 | -1) =>
      others.every((o) => {
        const k = clamp(((o.x - me.x) * side * HERO.x + (o.z - me.z) * HERO.z) / (HERO.x ** 2 + HERO.z ** 2));
        return k < 0.2 || Math.hypot(me.x + side * HERO.x * k - o.x, me.z + HERO.z * k - o.z) > 2;
      });
    return !free(best) && free(best > 0 ? -1 : 1) ? (best > 0 ? -1 : 1) : best;
  }

  /** Not every goal is shown again: the first, the special ones, and never too often. */
  protected worthSeeing(g: Goal): boolean {
    if (this.legKind === 'golden') return true;
    if (this.replays >= 2) return false;
    const since = this.simT - this.lastReplay;
    const first = this.lastReplay < 0;
    return first || (since > 24 && (g.hot || g.own || g.even || Math.random() < 0.45));
  }

  protected async replay(g: Goal): Promise<void> {
    const { tv, tape, screenText: hud } = this;
    this.replays++;
    this.lastReplay = this.simT;
    hud.wipe();
    this.sound('whoosh', { vol: 0.8, pitch: 0.7 });
    await this.pause(0.3);
    // (behind the logo:) back in time
    const from = Math.max(tape.from, g.t - 1.65);
    this.playback = { t: from, slow: g.t - 0.95, to: g.t - 0.012 };
    this.rolling = false;
    this.pitch.cut();
    this.trips.length = 0;
    for (const b of this.pitch.balls) {
      b.free = false;
      b.root.scale.setScalar(1);
    }
    tape.play(from, this.past);
    // (somebody's standing in the goal? Then a camera in there would only see a back)
    const manned = this.sim.guards.some((x) => x.end === g.end);
    const kinds: Angle[] = manned ? ['side', 'crane', 'chase'] : g.hot ? ['chase', 'goal'] : ['goal', 'side', 'crane', 'chase'];
    tv.go(angle(kinds[this.replaysAll++ % kinds.length], this.past, g.end, g.n, this.onIce), 99);
    const skip = this.players.some((p) => !p.bot) ? `<span>3 × ${this.dot('A')} ${T.skip}</span>` : '';
    hud.replay(true, g.who ? `${T.scorer} ${g.who.name}` : '', skip);
    this.hammer = 0;
    this.kurtSays.on('replay', 2);
    this.stadium.screen.words(T.tv, T.replay, '#ffffff', '#e0233a');
    this.pitch.rink.goalOf(g.end).calmDown();
    await this.pause(7, () => this.hammer >= 3 || (!!this.playback && this.playback.t >= this.playback.to));
    this.pitch.rink.goalOf(g.end).goal();
    this.sound('boom', { vol: 0.6 });
    this.shake(0.4);
    await this.pause(0.2);
  }

  protected dot(btn: 'A' | 'B'): string {
    const p = this.players.find((x) => !x.bot) ?? this.players[0];
    return buttonOf(this.show.input, p, btn);
  }

  // ═════════════════════════════ the fan camera ═════════════════════════════

  /** The host has sent a picture from the living room. */
  onPhoto(photo: HostPhoto, as: PhotoUse): boolean {
    if (as !== 'fan' || !this.fancam) return false;
    this.fancam.add(photo);
    this.sound('sparkle', { vol: 0.8 });
    this.sound('cheer', { vol: 0.7, delay: 0.15 });
    this.stadium.cheer('all', 0.7);
    this.stadium.flash(0.6);
    this.stadium.crowd.startWave(Math.random() < 0.5 ? -1 : 1);
    this.kurtSays.on('fan', 2);
    return true;
  }

  /** Between two rounds: the camera flies up to the big screen, and there they are, as big as a house. */
  protected async fans(): Promise<void> {
    const { tv, stadium, screenText: hud } = this;
    const { fx } = this.show.stage;
    this.layer.classList.add('cut');
    this.fancam.clear();
    this.wantGloom = 0;
    const pics = this.fancam.take();
    this.sound('whoosh', { vol: 0.8, pitch: 0.7 });
    // (without the score: it hangs right in front of the picture)
    hud.film(true);
    tv.fly(upTo(stadium.screen.root.position), 2.6, 0.5);
    try {
      for (const [i, pic] of pics.entries()) {
        this.fancam.put(pic, 9);
        if (i) this.sound('whoosh', { vol: 0.7, pitch: 1.1 });
        await this.pause(i ? 0.2 : 1.5);
        if (!i) this.kurtSays.on('fan', 3);
        this.sound('cheer', { vol: 1.1 });
        this.sound('tada', { vol: 0.6 });
        stadium.cheer('all', 1);
        stadium.flash(1);
        stadium.crowd.startWave(i % 2 ? 1 : -1);
        for (const x of [240, 1680]) fx.confetti(x, 420, 110, 1.1);
        await this.pause(i ? 2.6 : 3.4);
      }
      await this.pause(3, () => !this.show.kurt.speaking);
    } finally {
      hud.film(false);
    }
  }

  // ═════════════════════════════ somebody else's turn ═════════════════════════════

  protected async change(i: number): Promise<void> {
    const { squad, tv, screenText: hud } = this;
    this.kurtSays.on('change', 2);
    this.nextCrew();
    this.rolling = true;
    this.driving = this.ticking = false;
    this.wantGloom = 0;
    this.layer.classList.add('cut');
    this.stadium.screen.words(SKIFT_TEKST.title, '', '#ffffff', '#7a2fd0');
    // to the benches …
    for (const c of this.sim.cars) {
      const [x, z] = pit(c.team, c.slot);
      this.aims[c.index] = { x, z, yaw: 0, t: 0 };
    }
    this.sim.main.on = false;
    tv.go((_k, t, o) => {
      const s = ease.inOutSine(clamp(t / 9));
      o.pos.copy(PIT.pos).setX(PIT.pos.x + (s - 0.5) * 1.6);
      o.look.copy(PIT.look);
      o.fov = PIT.fov;
    }, 9, 1.2);
    await this.pause(1.15);
    hud.swap(this.swaps.map((s) => ({ p: s.p, to: s.to.member, stays: s.stays })));
    this.asking = true;
    this.sound('swoosh-up');
    // … out …
    const leaving = this.swaps.filter((s) => !s.stays);
    leaving.forEach((s, k) => squad.jumpOut(this.pitch.cars[s.p.index], s.from, k * 0.12));
    this.sound('boing', { delay: 0.05 });
    this.sound('boing', { delay: 0.2, pitch: 1.2 });
    await this.pause(0.75);
    // … and in
    leaving.forEach((s, k) => {
      squad.jumpIn(s.to, this.pitch.cars[s.p.index], k * 0.14, () => this.sound('plop', { pitch: 0.8 + k * 0.1 }));
    });
    this.sound('swoosh-up', { vol: 0.6, pitch: 1.3 });
    await this.pause(1.35);
    // everybody shows that they've found the right half of the right controller
    for (const s of this.swaps) if (s.p.bot) this.botFound.set(s.p.index, 0.5 + Math.random() * 1.5);
    await this.pause(i === 1 ? 9 : 7.5, () => hud.allFound);
    await this.pause(0.45);
  }

  /** Who drives next: those who have driven the least. Whoever goes on keeps their controller. */
  protected nextCrew(): void {
    this.swaps = nextTurns(this.show.state, this.players).map(({ p, to, stays }) => ({ p, from: this.squad.of(p.member), to: this.squad.of(to), stays }));
  }

  /** Whatever happened on the way there: from now on it's like this. */
  protected changed(): void {
    this.squad.finish();
    for (const { p, to } of this.swaps) {
      p.member = to.member;
      p.name = to.member.name;
      p.fig = to.fig;
    }
    this.swaps = [];
    this.asking = false;
    this.botFound.clear();
    this.takeSeats();
    for (const t of TEAM_IDS) this.screenText.crew(t, this.players.filter((p) => p.team === t));
    this.screenText.swapped();
    this.show.state.flush();
  }

  /** The next round has a name and a picture of its own. */
  protected async banner(): Promise<void> {
    const kind = this.legKind;
    const { tv, screenText: hud } = this;
    this.sim.cars.forEach((c, i) => {
      this.aims[i] = { x: c.end * 8.2, z: (c.slot ? 1 : -1) * 4.4, yaw: c.end < 0 ? Math.PI / 2 : -Math.PI / 2, t: 0 };
    });
    const [title, sub] = T.legs[kind];
    const sign = hud.banner(`${T.round} ${this.leg + 1}`, title, sub, kind === 'last');
    this.stadium.screen.words(title, sub);
    this.sound('tada', { vol: 0.8 });
    this.sound('whoosh');
    this.kurtSays.line(kind === 'years' ? F.leg2 : kind === 'tilt' ? F.leg3 : kind === 'last' ? F.legLast : F.legMore, 3);
    tv.fly(kind === 'years' ? SKYWARDS : kind === 'tilt' ? GIANTS : SWOOP, kind === 'tilt' ? 3.4 : 2.9, kind === 'tilt' ? 0 : 0.4);
    if (kind === 'years') this.guests.fly(3, 17, -12, 1.2);
    if (kind === 'tilt') {
      this.guests.cheer(-1, 0.6);
      this.guests.cheer(1, 0.6);
    }
    if (kind === 'last') {
      this.stadium.cheer('all', 1);
      this.sound('cheer');
      this.show.audio.play('drumroll', { vol: 0.5 });
    }
    try {
      await this.pause(kind === 'tilt' ? 3.2 : 2.6);
    } finally {
      hud.out(sign);
    }
  }

  protected presented(): void {
    this.carried = false;
    this.stadium.screen.score(this.goals[0], this.goals[1], pick(T.board));
  }

  protected press(p: Player, btn: Btn): void {
    // (it says B, so that everybody knows where it is; but whoever presses A holds the right one too)
    if (this.asking && (btn === 'B' || btn === 'A')) this.honk(p);
    if (this.playback && btn === 'A') this.hammer++;
  }

  /** "It's me!" */
  protected honk(p: Player): void {
    this.sound('horn', { pitch: (p.index % 2 ? 0.86 : 1.12) * (p.slot ? 1.12 : 1) });
    this.pitch.cars[p.index].bump(0, 1, 0.6);
    const c = this.sim.cars[p.index];
    this.pitch.ring(c.x, c.z, 3.2, p.color, 0.5);
    this.show.input.rumble(p.team, 0.5, 0.7, 160, p.slot);
    if (this.screenText.found(p)) this.sound('correct', { vol: 0.4, pitch: 0.9 + p.index * 0.08 });
  }

  // ═════════════════════════════ golden goal ═════════════════════════════

  protected async golden(): Promise<void> {
    const { tv, screenText: hud } = this;
    this.leg = FINALE_LEGS;
    this.legKind = 'golden';
    this.sound('gong', { vol: 1 });
    this.show.audio.setIntensity(1, 1);
    await this.part(async () => {
      this.kurtSays.line(F.golden, 3);
      const sign = hud.banner(`${this.goals[0]} – ${this.goals[1]}`, T.legs.golden[0], T.legs.golden[1], true);
      this.stadium.screen.words(T.legs.golden[0], T.legs.golden[1]);
      this.stadium.cheer('all', 1);
      this.sound('cheer');
      tv.fly(SWOOP, 3.6, 0.3);
      try {
        await this.pause(3.6);
      } finally {
        hud.out(sign);
      }
    });
    this.presented();
    hud.round(T.legs.golden[0], true);
    this.clock = Infinity;
    this.spent = this.dry = this.walkHome = 0;
    this.sim.behind[0] = this.sim.behind[1] = 0;
    const k = this.slow;
    this.cues = [
      { at: 14 * k, fn: () => (this.kurtSays.line(F.goldenGrow, 2), this.message(T.impatient, 'warn', 1.6)) },
      {
        at: 32 * k,
        fn: () => {
          this.kurtSays.line(F.goldenAll, 2);
          this.message(T.yearsIn, 'warn', 1.6);
          this.dropYear(1, '');
        },
      },
      { at: 32 * k + 1.5, fn: () => this.dropYear(2, '') },
      { at: 32 * k + 3, fn: () => this.dropYear(3, '') },
      // nobody? Then the ball decides
      { at: 58 * k, fn: () => ((this.walkHome = this.sim.main.x < 0 ? -1 : 1), this.kurtSays.line(F.goldenWalk, 2)) },
    ];
    await this.kickOff(false);
    await this.pause(999, () => !!this.wentIn || this.clock <= 0);
    const g = this.wentIn;
    this.wentIn = null;
    if (g) {
      await this.part(() => this.celebrateGoal(g));
      this.celebrated();
    }
    this.ticking = this.driving = false;
    this.bank();
  }

  // ═════════════════════════════ the end ═════════════════════════════

  /** Goals are worth points – but nobody gets to see how many there are now. */
  protected award(winner: 0 | 1 | null): void {
    const { state } = this.show;
    // Played before (the page was reloaded while they were cheering, say)? Then the new match counts instead of the old one –
    // if they did play it. Without a goal the host has only hurried through it, and nobody would notice that the points are gone.
    const before = state.get<Record<string, number> | null>(AWARDED, null);
    if (before && !this.goals[0] && !this.goals[1]) return;
    if (before) for (const t of TEAM_IDS) if (before[t]) state.addScore(t, -before[t], 'silent');
    const paid: Record<string, number> = {};
    // (dearer goals: then winning is worth more, too)
    const bonus = CONFIG.finale.winBonus * (this.worth / Math.max(1, CONFIG.finale.goalPoints));
    TEAM_IDS.forEach((t, i) => {
      const n = Math.round(this.goals[i] * this.worth + (winner === null ? bonus / 2 : winner === i ? bonus : 0));
      paid[t] = n;
      if (n) state.addScore(t, n, 'silent');
    });
    state.set(AWARDED, paid);
    for (const m of allMembers()) {
      state.count(m, 'played');
      if (winner !== null && m.team === TEAM_IDS[winner]) state.count(m, 'won');
    }
    state.flush();
  }

  protected async finish(): Promise<void> {
    const [a, b] = this.goals;
    const winner = a === b ? null : a > b ? 0 : 1;
    this.award(winner);
    this.phase = 'won';
    const { tv, stadium, screenText: hud } = this;
    const { fx } = this.show.stage;
    // ('cut' as well: if the host ends a golden goal, nobody else has taken the name tags away)
    this.layer.classList.add('won', 'cut');
    this.noise.stop();
    this.stadium.light = 1;
    this.wantGloom = 0;
    this.show.audio.setIntensity(0.95, 0.5);
    const color = winner === null ? '#ffd23f' : CONFIG.teams[TEAM_IDS[winner]].color;

    // ── the winners in the middle, everybody else round them ──
    await this.part(async () => {
      hud.wipe();
      this.sound('whoosh', { vol: 0.9 });
      await this.pause(0.32);
      this.gather(winner);
      tv.go(podiumRide, 99);
      this.sound('fanfare', { vol: 1 });
      this.sound('cheer', { vol: 1.2, delay: 0.1 });
      const sign = winner === null ? hud.allWin(a, b) : hud.winner(TEAM_IDS[winner], a, b);
      stadium.screen.words(winner === null ? T.allWin : CONFIG.teams[TEAM_IDS[winner]].name.toUpperCase(), winner === null ? T.allWin2 : T.champions, '#ffffff', winner === null ? '#7a2fd0' : color);
      for (const x of [300, 960, 1620]) fx.confetti(x, 260, 90, 1.2);
      fx.rain(5);
      this.salute(color, 5);
      try {
        this.kurtSays.line(winner === null ? F.winBoth : winner ? F.winAdults : F.winKids, 3);
        await this.pause(2);
        stadium.cheer('all', 1);
        this.sound('cheer', { vol: 1 });
        // (one for the album)
        this.paparazzi.take(this.players.filter((p) => winner === null || p.index % 2 === winner), 'won', 1.7);
        await this.pause(9, () => !this.show.kurt.speaking);
        await this.pause(1);
      } finally {
        hud.out(sign, 500);
      }
    });

    // ── everybody together: the old year gets its last push ──
    await this.part(async () => {
      this.lastStand();
      tv.go(lastShove, 99, 0.9);
      const sign = hud.together(this.players.find((p) => !p.bot) ?? this.players[0]);
      stadium.screen.words(T.lastPush, 'A !', '#ffe14d', '#7a2fd0');
      try {
        this.kurtSays.line(F.lastPush, 3);
        await this.pause(1.1);
        this.shove = 0;
        await this.pause(9, () => this.shove >= 1);
      } finally {
        hud.out(sign, 250);
      }
      this.ram();
      await this.pause(0.2);
      this.farewellToAll();
      await this.pause(6.4);
    });
    if (this.pinned) this.farewellToAll();

    // ── the whole family, and then somebody switches the lights off ──
    await this.part(async () => {
      this.familyPicture();
      hud.film(true);
      tv.fly(FAMILY, 13, 0);
      this.salute('#ffd23f', 9);
      this.stadium.cheer('all', 1);
      this.sound('tada', { vol: 0.9 });
      this.kurtSays.line(F.end1, 3);
      await this.pause(1);
      this.paparazzi.take([...this.players, ...this.squad.all.filter((m) => m.where !== 'car').map(({ member, fig }) => ({ index: 0, member, fig }))], 'group', 1.9);
      await this.pause(2);
      await this.pause(6, () => !this.show.kurt.speaking);
      await this.pause(0.6);
      this.kurtSays.line(F.end2, 3);
      // (the ceremony begins in this darkness: he's still talking when the first ones go)
      await this.pause(3.4, () => !this.show.kurt.speaking);
      await this.lightsOut();
      await this.pause(6, () => !this.show.kurt.speaking);
      await this.pause(0.5);
    });
    this.allOff();
  }

  /** Mast by mast: first those behind the camera, then the two in the picture. */
  protected async lightsOut(): Promise<void> {
    const { stadium, show } = this;
    for (const [i, [from, to]] of [[0, 2], [1, 2], [0, 0]].entries()) {
      stadium.burn(from, to);
      this.sound('clunk', { vol: 1.5, pitch: 0.82 - i * 0.07 });
      this.sound('thud', { vol: 0.5, pitch: 0.6 });
      this.shake(0.12);
      show.audio.setIntensity(0.5 - i * 0.22, 0.8);
      if (i === 1) this.sound('ooh', { vol: 0.9 });
      if (i < 2) await this.pause(0.62);
    }
    this.allOff();
    this.sound('poweroff', { vol: 0.6, pitch: 0.7 });
  }
  /** Only the bulbs and the flashes on the stand are left. */
  protected allOff(): void {
    this.stadium.burn(0, 0);
    this.wantBlack = 1;
    this.stadium.screen.draw((c, w, h) => {
      c.fillStyle = '#04050f';
      c.fillRect(0, 0, w, h);
    });
    this.show.audio.setIntensity(0.06, 1.2);
  }

  /** A row of rockets over the city, one after another. */
  protected salute(color: string, n: number): void {
    const fw = this.world.fireworks;
    for (let i = 0; i < n; i++) {
      const x = (Math.random() * 2 - 1) * 150;
      const to = new THREE.Vector3(x, 95 + Math.random() * 60, -250 - Math.random() * 60);
      window.setTimeout(() => this.alive && fw.launch({ from: new THREE.Vector3(x * 0.8, 6, -240), to, size: 1.6 + Math.random(), colors: [i % 2 ? color : '#ffffff', '#ffd23f'], flash: 0.3 }), i * 420);
    }
  }

  /** The winners' cars in front, the others behind them; the benches are empty. */
  protected gather(winner: 0 | 1 | null): void {
    this.rolling = false;
    this.playback = null;
    this.trips.length = 0;
    for (const v of this.pitch.balls) v.free = false;
    for (const b of this.sim.balls) b.on = false;
    this.squad.finish();
    this.pitch.cut();
    this.guests.fly(-8, 15, -13, 1);
    const w = winner ?? 0;
    for (const c of this.sim.cars) {
      const mine = winner === null || c.team === w;
      const s = c.slot ? 1 : -1;
      if (winner === null) c.put(c.end * (2.3 + (c.slot ? 3.6 : 0)), c.slot ? -1.6 : 1.4, c.end * -0.12 * (c.slot ? 2 : 1));
      else c.put(s * (mine ? 2.4 : 8.2), mine ? 1.2 : -4.2, -s * (mine ? 0.16 : 0.5));
      this.pitch.cars[c.index].mood(mine ? 'cheer' : 'sad', mine ? 60 : 4);
    }
    // the rest of the family runs out on the ice
    const free = this.squad.all.filter((m) => m.where === 'bench');
    const seats: [number, number][] = [[0, 2.6], [-5.4, 0.4], [5.4, 0.4], [-2.6, -3.2], [2.6, -3.2], [0, -3.4], [-7.6, 2.4], [7.6, 2.4]];
    free.sort((p, q) => Number(q.team === w) - Number(p.team === w));
    free.forEach((m, i) => {
      const [x, z] = seats[i % seats.length];
      this.squad.placeOnIce(m, x, DECK, z, winner === null || m.team === w ? pick(['cheer', 'jump', 'star', 'arms'] as const) : 'clap');
    });
    this.read();
  }

  /** The four cars round the old year, the noses towards it. */
  protected lastStand(): void {
    for (const c of this.sim.cars) {
      const a = [-0.62, 0.62, -2.35, 2.35][c.index];
      this.aims[c.index] = { x: Math.sin(a) * 6.2, z: Math.cos(a) * 6.2 - 0.6, yaw: wrap(a + Math.PI), t: 0.6 };
    }
    this.squad.all.filter((m) => m.where === 'ice').forEach((m, i) => {
      const s = m.team ? 1 : -1;
      this.squad.placeOnIce(m, s * (8.4 + (i % 2) * 1.6), DECK, 1.6 - (i % 3) * 2.6, 'clap', -s * 1.1);
    });
    this.sim.serve(0, 0, 0, 9);
    this.pinned = true;
    this.pitch.balls[0].free = false;
    this.pitch.balls[0].feeling = 'awake';
    this.rolling = true;
    this.driving = this.ticking = false;
  }

  /** Now! All four of them at once. */
  protected ram(): void {
    this.shove = -1;
    for (const c of this.sim.cars) {
      const d = Math.hypot(c.x, c.z) || 1;
      this.aims[c.index] = null;
      c.charge = -1;
      c.vx = (-c.x / d) * 24;
      c.vz = (-c.z / d) * 24;
      c.dash = 0.3;
      c.power = 1;
      this.pitch.ring(c.x, c.z, 4, this.byCar[c.index]?.color ?? '#ffffff', 0.45);
    }
    this.sound('kick', { vol: 1.2 });
    this.sound('whoosh', { vol: 1 });
  }

  /** Straight up. */
  protected farewellToAll(): void {
    this.shove = -1;
    this.pinned = false;
    this.sim.main.on = false;
    this.rolling = false;
    const ball = this.pitch.balls[0];
    ball.free = true;
    ball.feeling = 'out';
    ball.root.visible = true;
    const p = new THREE.Vector3(0, 1.4, 0);
    this.trips.push({ n: 0, t: 0, end: 1, p, v: new THREE.Vector3(), from: p.clone(), to: HEAVEN.clone(), gone: false, rest: 0.02, secs: 1.9, colors: [], bang: (at) => this.goodbye(at) });
    for (const c of this.sim.cars) this.pitch.cars[c.index].mood('cheer', 60);
    this.boom(this.pitch.rink.toWorld(0, 1.2, 0, v3).clone(), { color: '#ffd23f', size: 2.4, bits: 1.6 });
    this.shake(1);
    this.slowmo(0.45, 0.5);
    this.stadium.cheer('all', 1);
    this.sound('cheer', { vol: 1.2 });
    this.sound('hooter', { vol: 0.8 });
    const at = new THREE.Vector3();
    const trip = this.trips[this.trips.length - 1];
    const ride = takeOff(this.tv.now, at);
    this.tv.go((k, t, o) => {
      if (!trip.gone) this.pitch.rink.deck.localToWorld(at.copy(trip.p));
      ride(k, t, o);
    }, 99, 0.15);
    this.stadium.screen.words(T.farewell, T.yearOut, '#ffffff', '#e0233a');
    this.screenText.film(true);
    // (the ice isn't in the picture any more: everything that burns up there may glow)
    this.world.pipe.setBloom([0.75, 0.55, 0.95]);
    this.sound('whoosh', { vol: 1, pitch: 0.6, delay: 0.25 });
  }

  /** For a moment he's all over the sky, and for the first time this evening he smiles. */
  protected goodbye(at: THREE.Vector3): void {
    const fw = this.world.fireworks;
    fw.burst(at, { picture: this.oldFace, height: 134, hold: 3.1, size: 2, flash: 0.7 });
    fw.burst(at, { shape: 'ring', size: 5.4, colors: GOLD, flash: 0 });
    // … and says thank you: a word on either side of him
    this.oldWords.forEach((picture, i) => fw.later(0.45 + i * 0.4, () => {
      if (!this.alive) return;
      const side = eye.setFromMatrixColumn(this.world.camera.matrixWorld, 0).multiplyScalar(i ? 146 : -186);
      // (twice in the same place, so that they can be read with the northern lights behind them)
      for (const loud of [1, 0]) fw.burst(v3.copy(at).add(side), { picture, height: 74, hold: 2.8 - i * 0.4, colors: GOLD, flash: loud * 0.2, loud });
    }));
    fw.later(0.7, () => {
      if (!this.alive) return;
      this.sound('ooh', { vol: 1 });
      this.stadium.cheer('all', 1);
    });
    this.sound('boom', { vol: 1, pitch: 0.7 });
    this.sound('crackle', { vol: 0.9, delay: 0.3 });
  }

  /** Everybody looks at the camera. */
  protected familyPicture(): void {
    this.rolling = false;
    this.world.pipe.setBloom(BLOOM);
    this.aims.fill(null);
    this.sim.main.on = false;
    for (const c of this.sim.cars) {
      const s = c.end;
      c.put(s * (2.5 + (c.slot ? 4.2 : 0)), c.slot ? 1.1 : 1.8, -s * (c.slot ? 0.3 : 0.12));
      this.pitch.cars[c.index].mood('cheer', 90);
    }
    // whoever isn't driving hangs on to the side of a teammate's car, like at the funfair: that way nobody hides anybody
    const riders = [0, 0];
    for (const m of this.squad.all.filter((o) => o.where !== 'car')) {
      const k = riders[m.team]++;
      const c = this.sim.cars.find((o) => o.team === m.team && o.slot === k % 2)!;
      const g = this.pitch.cars[c.index].grow;
      const side = k < 2 ? -c.end : c.end;
      this.squad.placeOnIce(m, c.x + side * 0.86 * g, DECK + 0.74 * g, c.z - 0.3, pick(['cheer', 'wave', 'arms'] as const), side * -0.12);
    }
    this.pitch.cut();
    this.read();
    // (and behind them, on the big screen: the real ones – if the host has taken a picture they've all seen)
    const real = this.show.wand.photos.list.filter((p) => p.seen).pop();
    if (real) {
      const pic = wholePicture(real);
      this.stadium.screen.draw((c, w, h) => c.drawImage(pic, 0, 0, w, h));
    }
  }

  /** Everybody holds A (and if they don't, it gets there anyway – just slower). */
  protected pushTogether(dt: number): void {
    let k = 0;
    for (const p of this.players) {
      const on = p.bot || this.show.input.held(p.team, 'A', p.slot);
      const c = this.sim.cars[p.index];
      if (on) k += 1 / this.players.length;
      c.charge = on ? this.shove : this.shove * 0.5;
      if (on && !p.bot) this.show.input.rumble(p.team, this.shove * 0.6, 0.5, 60, p.slot);
    }
    const was = this.shove;
    // (the very last bit has to wait until Kurt has said what it's all about)
    this.shove = Math.max(was, Math.min(this.show.kurt.speaking ? 0.88 : 1, was + dt * (0.16 + 0.3 * k)));
    if (Math.floor(was * 8) !== Math.floor(this.shove * 8)) this.sound('pump', { pitch: 0.7 + this.shove, vol: 0.6 });
    this.shake(0.02 + this.shove * 0.03);
  }

  // ═════════════════════════════ the host ═════════════════════════════

  hostInfo(): SceneHostInfo {
    const playing = this.phase === 'play';
    return { ...super.hostInfo(), stop: playing && !this.inPart ? STOPS.round : null, newBall: playing, fans: true, secret: true };
  }

  next(): boolean {
    if (this.phase === 'ready' || this.phase === 'outro' || (this.phase === 'card' && !this.inPart)) return super.next();
    if (this.inPart) {
      this.skipLine();
      this.skipping = true;
      this.breakOff(SKIP);
      return true;
    }
    if (this.phase === 'won') return false;
    if (this.armed > 0) {
      this.armed = 0;
      this.clock = 0;
      return true;
    }
    this.armed = 2;
    this.show.hud.toast(this.legKind === 'golden' ? T.skipEnd : T.skipRound, 2000);
    return true;
  }

  protected idle(dt: number): void {
    if (this.armed > 0) this.armed -= this.real;
    if (this.shove >= 0) this.pushTogether(this.real);
    super.idle(dt);
    for (const [i, t] of this.botFound) {
      if (t < 0) continue;
      this.botFound.set(i, t - this.real);
      const p = this.byCar[i];
      if (t - this.real < 0 && p) this.honk(p);
    }
  }
}
