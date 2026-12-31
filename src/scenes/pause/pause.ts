import '../../styles/pause.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { PAUSE as V, PAUSE_TEKST as T, PAUSE_TID } from '../../content/pause.ts';
import { DEFAULT_INTENSITY, type SfxName } from '../../engine/audio.ts';
import { fontsReady } from '../../engine/fonts.ts';
import type { PadEvent, Slot } from '../../engine/input.ts';
import { Scene } from '../../engine/scene.ts';
import { Script } from '../../engine/script.ts';
import type { StageMode } from '../../engine/stage.ts';
import { TEAM_IDS, type Member } from '../../engine/state.ts';
import { forgetBulbs } from '../../games/final/bulbs.ts';
import { rehearse } from '../../games/final/rehearse.ts';
import { breathe } from '../../magi/print.ts';
import type { SceneHostInfo } from '../../remote/protocol.ts';
import type { SayOpts } from '../../ui/kurt.ts';
import { buildFair, rehearseFair, warmKaos } from '../tivoli/fair.ts';
import { Cod } from './cod.ts';
import { Diver } from './diver.ts';
import { Panel } from './panel.ts';
import { School } from './school.ts';
import { GATE, Swimmer } from './swimmer.ts';
import { Tank } from './tank.ts';
import { bigWord, bottle, castle, garden, garland, tower } from './things.ts';
import { gateSign, Toys, type Play } from './toys.ts';
import { Visits } from './visits.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE BREAK. Nobody knows how long a dessert lasts. So this isn't a scene that
//  waits: it's a place that's there. When there was a hole in the programme,
//  Danish television used to show an aquarium, and on New Year's Eve one eats
//  cod. That's how it came to be about a cod who doesn't want to be looked at.
//
//    · nobody has to do anything, and nothing is ever over
//    · whoever takes a controller is a fish (swimmer.ts), and may play with
//      everything there is (toys.ts)
//    · round two is being fetched, and has been at 99 % for a long time
//    · the host may start a countdown on the phone. It ends with a gong, not
//      with a round: only the host ends the break
//
//  What time it is counts, not what has been on the screen: `state.pause` knows
//  when it began, so the break goes on after a reload as if nothing had happened.
// ─────────────────────────────────────────────────────────────────────────────

/** What a reload has to know (in the show's state, under 'pause'). */
interface Saved {
  /** When the break began (ms). */
  began: number;
  /** When the countdown is over (ms); 0 = nobody has started one. */
  until: number;
  /** He has said hello, and so many of the lines in PAUSE.rare. */
  hello: boolean;
  said: number;
  /** The gong has sounded. */
  rung: boolean;
}
/** A break that is this old (ms) was another evening's. */
const STALE = 4 * 3600_000;
/** Seconds without a hand on the controller before a fish goes home (and the next in the family may have a go). */
const HOME = 80;
/** How long the fish tells what the buttons do. */
const TAG = 8;
/** Two presses end the break. They must be two (seconds between them, at least and at most). */
const TWICE: [number, number] = [0.6, 6];

/** One controller, and the fish that belongs to it. */
interface Seat {
  team: TeamId;
  slot: Slot;
  fish: Swimmer | null;
  /** Who in the family is the next one to swim. */
  next: number;
  /** How long it has been in the gate, and whether it has been away from it at all. */
  gate: number;
  out: boolean;
  /** Going in to change. */
  change: boolean;
  /** How long somebody has pushed the stick (a controller that leans against a cushion isn't somebody). */
  push: number;
}

/** What the toys' sounds are called in the sound engine, how loud they are here, and how deep. */
const SOUND: Record<Parameters<Play>[0], [SfxName, number, number]> = {
  pop: ['pop', 0.6, 0.8],
  plop: ['plop', 0.7, 0.8],
  chime: ['glass', 0.8, 1],
  bell: ['bell', 0.8, 1],
  gnaw: ['gnaw', 0.8, 0.8],
  boing: ['boing', 0.6, 0.8],
  splash: ['splash', 0.7, 0.7],
  whoosh: ['whoosh', 0.45, 0.6],
  bump: ['bump', 0.7, 0.7],
  quack: ['quack', 0.7, 0.8],
};

/** Everybody on a team, whoever has just played: here there's no turn to wait for. */
const family = (team: TeamId): Member[] => {
  const { name, members } = CONFIG.teams[team];
  return members.length ? members.map((m, index) => ({ team, index, name: m })) : [{ team, index: 0, name }];
};

export class BreakScene extends Scene {
  override mode: StageMode = 'game';
  override level = 3;
  override showScores = true;

  private readonly script = new Script(() => this.show.scriptBroke());
  private saved!: Saved;
  private panel!: Panel;
  /** The aquarium is ready (or never will be). */
  private built: 'not yet' | 'yes' | 'failed' = 'not yet';
  private open = false;
  private tank: Tank | null = null;
  private cod!: Cod;
  private school!: School;
  private diver!: Diver;
  private toys!: Toys;
  private visits!: Visits;
  private readonly seats: Seat[] = [];
  /** Everybody's fish, and those that are out swimming. */
  private readonly shoal: Swimmer[] = [];
  private readonly fish: Swimmer[] = [];
  private readonly heard = new Map<string, number>();
  /** Which of the texts have been used, so that it takes a long time before one comes again. */
  private readonly used = new Map<string, number[]>();
  private lonely = 0;
  private hintAt = 24;
  private wordAt = 75;
  /** What was left of the countdown a moment ago, and whether it's the last minute. */
  private before = 0;
  private soon = false;
  private armed = -9;
  private ending = false;
  private endAt = 0;
  private readonly v = new THREE.Vector3();

  // ───────────────────────────── in and out ─────────────────────────────

  override enter(): void {
    const { show } = this;
    const old = show.state.get<Saved | null>('pause', null);
    const age = old ? Date.now() - old.began : -1;
    this.saved = old && age >= 0 && age < STALE ? { ...old } : { began: Date.now(), until: 0, hello: false, said: 0, rung: false };
    this.save();

    const all = TEAM_IDS.map((t) => family(t).length);
    // (a team of one has no use for half a controller)
    show.input.perTeam = Math.max(...all) > 1 ? 2 : 1;
    TEAM_IDS.forEach((team, i) => {
      for (const slot of [0, 1] as const) if (slot < all[i]) this.seats.push({ team, slot, fish: null, next: slot, gate: 0, out: false, change: false, push: 0 });
    });
    show.kurt.setLook('none');
    this.panel = new Panel(this.html('br'), Math.floor(this.saved.began / 1000) % 1e6);
    show.audio.setMusic('aquarium', 3);
    show.audio.setIntensity(0.5, 0);
    void this.script.run(() => this.begin());
    void this.build();
  }

  override exit(): void {
    this.script.stop();
    this.show.kurt.hide();
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    // (a quick game in the middle of dessert isn't the end of the break)
    if (!this.backSoon) this.show.state.set('pause', null);
    for (const f of this.shoal) f.dispose();
    if (this.tank) {
      this.cod?.dispose();
      this.diver?.dispose();
      this.tank.dispose();
      this.tank = null;
      forgetBulbs();
    }
  }

  private save(): void {
    this.show.state.set('pause', { ...this.saved });
  }
  /** How long the break has lasted (minutes), and what's left of the countdown (seconds). */
  get minutes(): number {
    return Math.max(0, Date.now() - this.saved.began) / 60_000;
  }
  get left(): number | null {
    return this.saved.until ? Math.max(0, this.saved.until - Date.now()) / 1000 : null;
  }

  // ───────────────────────────── the tank ─────────────────────────────

  /** Piece by piece, while the water rises and Kurt talks. */
  private async build(): Promise<void> {
    const { show } = this;
    try {
      await fontsReady('700 Fredoka', '600 Fredoka');
      await new Promise((ok) => window.setTimeout(ok, this.saved.hello ? 60 : 1400));
      if (!this.alive) return;
      const tank = (this.tank = new Tank(show));
      this.aim(0);
      let [bell, cork]: [ReturnType<typeof tower> | null, ReturnType<typeof bottle> | null] = [null, null];
      const steps: (() => void)[] = [
        () => garden(tank),
        () => bigWord(tank, T.word),
        () => garland(tank, T.sweet),
        () => void (bell = tower(tank, T.tower)),
        () => castle(tank),
        () => void (cork = bottle(tank, T.bottle)),
        () => gateSign(tank, T.gate),
        () => void (this.cod = new Cod(tank)),
        () => void (this.school = new School(tank)),
        () => void (this.diver = new Diver(tank)),
        () => void (this.toys = new Toys(tank, cork!, bell!, this.play)),
        () => void (this.visits = new Visits(tank, this.play, () => this.diver.greet())),
        ...TEAM_IDS.flatMap(family).map((who) => () => void this.shoal.push(new Swimmer(tank, show.state, who))),
      ];
      for (const step of steps) {
        await breathe();
        if (!this.alive) return;
        step();
      }
      this.wire();
      // (one round of everything before anybody looks: what stands wrong in the first picture stands right in the second)
      this.live(0.02);
      await show.stage.prepare(tank.scene, tank.view.cam);
      if (!this.alive) return;
      rehearse(show.stage.renderer, tank.scene, tank.root, tank.view.cam);
      this.built = 'yes';
    } catch (e) {
      console.error(e);
      this.built = 'failed';
    }
  }

  /**
   * It says 99 %, and it's true: round two's fairground is being built in there,
   * a small piece at a time, so that nobody has to wait for it when the dessert
   * has been eaten. (What there wasn't time for is built when it's needed.)
   */
  private async fetchRound2(): Promise<void> {
    const nap = (ms: number) => new Promise((ok) => window.setTimeout(ok, ms));
    try {
      await nap(5000);
      while (this.alive && !this.ending && buildFair(this.show)) await nap(260);
      await nap(600);
      if (this.alive && !this.ending) await rehearseFair(this.show, () => this.alive && !this.ending);
      while (this.alive && !this.ending && warmKaos(this.show)) await nap(260);
    } catch (e) {
      console.error(e);
    }
  }

  private wire(): void {
    const { cod, panel, school } = this;
    const { audio } = this.show;
    cod.onThink = (kind, secs) => {
      if (this.ending) return;
      panel.think(this.pick(kind, T[kind]), secs);
    };
    cod.onSound = (name) => {
      if (name === 'gulp') {
        audio.play('plop', { vol: 0.5, pitch: 0.5 });
        audio.play('gnaw', { vol: 0.3, pitch: 0.6, delay: 0.12 });
      } else if (name === 'huff') audio.play('raspberry', { vol: 0.2, pitch: 0.6 });
      else if (name === 'snore') this.play('plop', 0.16, 0.5, 3);
      else audio.play('whoosh', { vol: 0.5, pitch: 0.5 });
    };
    cod.onBlow = () => {
      for (const f of this.fish) {
        const [dx, dy] = [f.pos.x - cod.pos.x, f.pos.y - cod.pos.y];
        const d = Math.max(1, Math.hypot(dx, dy));
        if (d < 6) f.knock((dx / d) * 9, (dy / d) * 9);
      }
    };
    for (let i = 0; i < 5; i++) school.scares.push({ x: 0, y: -99, z: 0, r: 0 });
  }

  /** A text that hasn't been used for a long time. */
  private pick(kind: string, all: readonly string[]): string {
    const old = this.used.get(kind) ?? [];
    const fresh = all.map((_, i) => i).filter((i) => !old.includes(i));
    const i = fresh[Math.floor(Math.random() * fresh.length)] ?? 0;
    this.used.set(kind, [...old, i].slice(-Math.floor(all.length * 0.7)));
    return all[i];
  }

  /** The toys' sounds: quiet, and never the same one ten times a second. */
  private readonly play: Play = (name, vol, pitch = 1, gap = 0.08) => {
    const last = this.heard.get(name) ?? -9;
    if (this.time - last < gap || !this.open) return;
    this.heard.set(name, this.time);
    const [sound, k, deep] = SOUND[name];
    this.show.audio.play(sound, { vol: vol * k, pitch: pitch * deep });
  };

  /** A little like floating. On a narrower screen it stands farther back, so that everything is still in the picture. */
  private aim(t: number): void {
    const { cam } = this.tank!.view;
    cam.position.set(0.55 * Math.sin(t * 0.052), 7 + 0.22 * Math.sin(t * 0.071 + 1), 21 + 0.35 * Math.sin(t * 0.037));
    // (a little down, so that the ground is above the strip with the bar)
    cam.lookAt(0.2 * Math.sin(t * 0.052), 4.92, -3);
    const wide = window.innerWidth / Math.max(1, window.innerHeight);
    const fov = 2 * Math.atan(Math.tan((17.5 * Math.PI) / 180) * Math.max(1, 16 / 9 / wide)) * (180 / Math.PI);
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  // ───────────────────────────── the evening ─────────────────────────────

  private async talk(line: string, o: SayOpts = {}): Promise<void> {
    let done = false;
    void this.show.kurt.say(line, { look: 'none', hold: 0.8, stay: false, ...o }).then(() => (done = true));
    await this.script.pause(30, () => done);
  }

  private async begin(): Promise<void> {
    const { script, panel, show, saved } = this;
    if (saved.hello) panel.rise(true);
    else {
      await script.pause(0.35);
      panel.rise(false);
      show.audio.play('wave', { vol: 0.7, pitch: 0.7 });
      for (let i = 0; i < 9; i++) show.audio.play('plop', { vol: 0.2, pitch: 0.5 + (i % 4) * 0.18, delay: 0.9 + i * 0.47 });
      await script.pause(1.5);
      if (this.ending) return;
      await this.talk(V.hello);
      await script.pause(0.3);
    }
    // (a slow computer simply has water a little longer)
    await script.pause(90, () => this.built !== 'not yet');
    if (this.built === 'yes') {
      show.stage.view = this.tank!.view;
      // (a picture or two under the water, so that the first one we see isn't the one that jolts)
      await script.pause(0.25);
      this.open = true;
      panel.clear();
    } else panel.plain();
    void this.fetchRound2();
    if (saved.hello || this.ending) return;
    saved.hello = true;
    this.save();
    await script.pause(2.6);
    if (this.ending) return;
    this.diver?.greet();
    await this.talk(V.fish);
    if (!this.fish.length && !this.ending) panel.remind(14);
  }

  /** The host has said so. */
  over(): void {
    if (this.ending) return;
    this.ending = true;
    this.endAt = this.time;
    this.show.hud.untoast('pause');
    this.show.kurt.skip();
    void this.script.run(() => this.goodbye());
  }
  private async goodbye(): Promise<void> {
    const { script, show, panel } = this;
    const { audio } = show;
    panel.remind(0);
    panel.complete();
    audio.play('tada', { vol: 0.6 });
    if (this.open) {
      this.cod.wake();
      this.cod.bye();
      this.diver.dance(12);
      this.spell(T.round, 14);
    }
    await this.talk(V.back);
    await this.talk(V.ready, { stay: true });
    audio.setMusic(null, 1.6);
    // and somebody pulls the plug
    panel.empty();
    audio.play('wave', { vol: 0.6, pitch: 0.6 });
    for (let i = 0; i < 7; i++) audio.play('plop', { vol: 0.24, pitch: 0.9 - i * 0.08, delay: 0.2 + i * 0.22 });
    await script.pause(2.15);
    show.kurt.hide();
    if (show.index < show.scenes.length - 1) show.goto(show.index + 1);
  }

  /** The herrings write it, where the cod isn't. */
  private spell(word: string, secs: number): void {
    if (!this.open) return;
    const half = this.cod.pos.x > 0 ? -1 : 1;
    this.cod.give(half);
    this.school.write(word, half, 7.8, word.length > 6 ? 1.9 : word.length > 5 ? 2.1 : 2.5, secs);
  }

  // ───────────────────────────── the host ─────────────────────────────

  /** Runde 2 om … (null = never mind). */
  countdown(minutes: number | null): void {
    if (this.ending) return;
    const { saved, show } = this;
    saved.until = minutes === null ? 0 : Date.now() + minutes * 60_000;
    saved.rung = false;
    this.save();
    this.before = minutes === null ? 0 : minutes * 60;
    // (never mind: then the herrings needn't stand there with yesterday's news)
    if (minutes === null) return void (this.open && this.school.free());
    show.audio.play('bell', { vol: 0.4, pitch: 1.5 });
    void this.script.run(() => this.talk(V.soon));
    this.spell(`${minutes} MIN`, 16);
  }

  override next(): boolean {
    // (somebody who's in a hurry may also skip the goodbye – but not by pressing three times instead of two)
    if (this.ending) return this.time - this.endAt < 1.2;
    const since = this.time - this.armed;
    if (since >= TWICE[0] && since < TWICE[1]) this.over();
    else if (since >= TWICE[1]) {
      this.armed = this.time;
      this.show.hud.toast(`🐟 ${T.again}`, TWICE[1] * 1000 - 400, 'pause');
    }
    return true;
  }

  override hostInfo(): SceneHostInfo {
    const { left } = this;
    return { dessert: { minutes: Math.floor(this.minutes), left: left === null ? null : Math.ceil(left), over: this.ending } };
  }
  override dessert(what: number | null | 'over'): void {
    if (what === 'over') this.over();
    else this.countdown(what);
  }

  /** What the phone makes him say, he says himself: he's right there in his glass ball. */
  override get hasKurt(): boolean {
    return this.open && !this.ending;
  }
  override letKurtSay(line: string): boolean {
    if (!this.open || this.ending) return false;
    void this.script.run(() => this.talk(line));
    return true;
  }

  // ───────────────────────────── controllers ─────────────────────────────

  private seat(team: TeamId, slot: Slot): Seat | undefined {
    // (if there's only one on the team, both controllers are theirs)
    return this.seats.find((s) => s.team === team && s.slot === slot) ?? this.seats.find((s) => s.team === team);
  }

  override onPad(e: PadEvent): void {
    if (!e.team || !this.open || this.ending) return;
    const s = this.seat(e.team, e.slot);
    if (!s) return;
    if (!s.fish) this.hatch(s);
    else if (s.change) return;
    const f = s.fish!;
    f.wake();
    if (e.btn === 'A') {
      this.toys.escape(f);
      if (f.dash()) this.play('whoosh', 0.42, 1.5 + Math.random() * 0.2);
    } else if (e.btn === 'B') this.toys.blow(f);
  }

  /** Out of the castle comes the next one in the family. */
  private hatch(s: Seat): void {
    const { input } = this.show;
    const all = this.shoal.filter((f) => f.who.team === s.team);
    const i = all.findIndex((_, k) => !this.seats.some((q) => q !== s && q.fish === all[(s.next + k) % all.length]));
    const fish = (s.fish = all[(s.next + Math.max(0, i)) % all.length]);
    s.next = (all.indexOf(fish) + 1) % all.length;
    const order = this.seats.indexOf(s);
    fish.begin(s.slot, order);
    Object.assign(s, { gate: 0, out: false, change: false });
    this.panel.tags[order]?.show(fish.name, fish.color, input.label(s.team, 'A', s.slot), input.label(s.team, 'B', s.slot), TAG);
    this.panel.remind(0);
    this.play('plop', 0.5, 1.1);
    this.tank!.bubbles.puff(GATE.x, GATE.y, GATE.z + 0.6, 9, 0.5, 0.1);
    this.cod.wake();
  }

  private steer(s: Seat, dt: number): void {
    const { input } = this.show;
    // both of them, when both are theirs
    const mine = this.seats.filter((q) => q.team === s.team).length === 1 ? ([0, 1] as const) : [s.slot];
    let [x, y, blow] = [0, 0, false];
    for (const k of mine) {
      const v = input.stick(s.team, k);
      if (Math.hypot(v.x, v.y) > Math.hypot(x, y)) [x, y] = [v.x, v.y];
      blow ||= input.held(s.team, 'B', k);
    }
    const f = s.fish;
    if (!f) {
      s.push = Math.hypot(x, y) > 0.6 ? s.push + dt : 0;
      if (s.push > 0.2) this.hatch(s);
      return;
    }
    if (!s.change) f.steer(x, -y);
    if (!blow) this.toys.release(f);
    // home for the night, or in to change?
    const d = Math.hypot(f.pos.x - GATE.x, f.pos.y - GATE.y);
    if (d > 1.9) s.out = true;
    s.gate = s.out && d < 0.85 && !f.leaving && f.idle < 2 ? s.gate + dt : 0;
    if (s.gate > 0.45) s.change = f.leaving = true;
    if (f.idle > HOME && !f.leaving) f.leaving = true;
    if (f.leaving) this.toys.forget(f);
    f.update(dt);
    if (!f.gone) return void this.fish.push(f);
    f.end();
    s.fish = null;
    this.play('plop', 0.4, 0.8);
    this.panel.tags[this.seats.indexOf(s)]?.hide();
    if (s.change) this.hatch(s);
  }

  // ───────────────────────────── every frame ─────────────────────────────

  override update(dt: number): void {
    const { panel, saved, show, script } = this;
    script.update(dt);
    const [min, left] = [this.minutes, this.left];
    panel.update(dt, min, left);
    if (this.built === 'yes' && this.tank) this.live(dt);
    if (this.ending || !saved.hello) return;

    // the gong: dinner's over, and then nothing else happens
    if (left === 0 && !saved.rung) {
      saved.rung = true;
      this.save();
      for (let i = 0; i < 3; i++) show.audio.play('gong', { vol: 0.62 - i * 0.12, delay: i * 1.7 });
      void script.run(async () => {
        await script.pause(3.2);
        await this.talk(V.now);
      });
      this.spell(T.come, 25);
    }
    if (left !== null) {
      for (const m of [5, 1]) if (left > 0 && this.before > m * 60 && left <= m * 60) this.spell(`${m} MIN`, 16);
      this.before = left;
    }
    // (in the last minute the music begins to pack up as well)
    const soon = left !== null && left > 0 && left < 60;
    if (soon !== this.soon) {
      this.soon = soon;
      show.audio.setIntensity(soon ? 0.8 : 0.5, 3);
    }
    // now and then he can't help it
    if (saved.said < V.rare.length && min >= PAUSE_TID[saved.said] && !show.kurt.speaking && (left === null || left > 45)) {
      const line = V.rare[saved.said];
      // (if the computer has been asleep, what he would have said meanwhile isn't worth saying any more)
      const late = min > PAUSE_TID[saved.said] + 2;
      saved.said++;
      this.save();
      if (!late) void script.run(() => this.talk(line));
    }
  }

  private live(dt: number): void {
    const { tank, cod, diver, school, toys, panel, fish, seats, show } = this;
    if (!tank) return;
    tank.age = this.minutes * 60;
    tank.update(dt);
    fish.length = 0;
    if (this.open) for (const s of seats) this.steer(s, dt);
    const some = fish.some((f) => f.idle < 20);
    this.lonely = fish.length ? 0 : this.lonely + dt;
    // full speed for those who steer; for those who eat, thirty pictures a second are plenty.
    // (32: on a screen with sixty, every second one then comes in time)
    tank.view.fps = some ? 0 : 32;

    // everybody looks at whoever is nearest
    let near: Swimmer | null = null;
    let best = 7;
    for (const f of fish) {
      const d = Math.hypot(f.pos.x - cod.pos.x, f.pos.y - cod.pos.y);
      if (f.door < 0.3 && d < best) [near, best] = [f, d];
    }
    cod.look = near?.pos ?? null;
    if (this.lonely > 240 && cod.mood === 'swim' && Math.random() < dt / 60) cod.nap();
    if (cod.mood === 'sleep' && cod.since > 100) cod.wake();
    cod.update(dt);

    const { kurt } = diver;
    diver.look = fish.find((f) => f.door < 0.3 && f.idle < 20)?.pos ?? cod.pos;
    for (const f of fish) if (f.door < 0.2 && Math.hypot(f.pos.x - kurt.root.position.x, f.pos.y - kurt.root.position.y - 1.6) < 2.5) diver.greet();
    const voice = show.kurt;
    diver.update(dt, voice.guest ? 0 : voice.mouth, voice.speaking && !voice.guest);

    school.scares.forEach((s, i) => {
      const f = fish[i];
      if (i === 4) Object.assign(s, { x: cod.mouth.x, y: cod.mouth.y, z: cod.mouth.z, r: school.word ? 1 : 1.7 });
      else if (f) Object.assign(s, { x: f.pos.x, y: f.pos.y, z: f.pos.z, r: 1.5 + f.rush * 1.4 });
      else s.r = 0;
    });
    school.update(dt);
    if (!school.word) cod.give(0);
    toys.update(dt, fish, cod);
    this.visits.update(dt, fish, cod, !this.open || this.ending || !!school.word || panel.reminding);

    // what can be read
    const { stage } = show;
    this.aim(tank.t);
    for (const f of fish) {
      const p = stage.project(this.v.set(f.pos.x, f.pos.y + 1.55, f.pos.z), tank.view.cam);
      panel.tags[seats.findIndex((s) => s.fish === f)]?.at(p.x, p.y);
    }
    panel.settle(dt);
    if (panel.thinking) {
      const p = stage.project(cod.crown(this.v), tank.view.cam);
      panel.mind(p.x, p.y);
    }
    if (!this.open || this.ending) return;
    this.hintAt -= dt;
    if (this.hintAt <= 0 && !this.visits.now && !panel.thinking) {
      this.hintAt = 230 + Math.random() * 80;
      if (!fish.length) panel.remind(13);
    }
    this.wordAt -= dt;
    if (this.wordAt <= 0 && !school.word) {
      this.wordAt = 110 + Math.random() * 80;
      const { left } = this;
      if (left === null || left > 60) this.spell(this.pick('herrings', [...T.herrings, String(CONFIG.nextYear)]), 13);
    }
  }
}
