import { FINALE as F } from '../../content/spil/finale.ts';
import type { AudioEngine, Motor, SfxName } from '../../engine/audio.ts';
import { clamp } from '../../engine/util.ts';
import type { Blow, Frame } from './tape.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Everything one hears: Kurt, who comments on it all (he's excited, wrong, and
//  very pleased with himself), and the ice, the engines and the crowd.
// ─────────────────────────────────────────────────────────────────────────────

/** Things he has more than one line for. */
export const LINES = {
  goal: [F.goal1, F.goal2, F.goal3, F.goal4, F.goal5, F.goal6],
  goalFire: [F.goalFire1, F.goalFire2],
  goalOwn: [F.goalOwn1, F.goalOwn2],
  goalEven: [F.goalEven1, F.goalEven2],
  goalLead: [F.goalLead],
  goalDouble: [F.goalDouble],
  save: [F.save1, F.save2, F.save3, F.save4],
  post: [F.post1, F.post2],
  fire: [F.fire1, F.fire2, F.fire3],
  doused: [F.doused1, F.doused2],
  bump: [F.bump1, F.bump2, F.bump3],
  mate: [F.mate1, F.mate2],
  park: [F.park1, F.park2],
  snore: [F.snore1, F.snore2],
  burst: [F.burst],
  bored: [F.bored],
  dizzy: [F.dizzy],
  impatient: [F.impatient],
  cannon: [F.cannon],
  freeze: [F.freeze1, F.freeze2],
  magnet: [F.magnet],
  horn: [F.horn],
  snowSave: [F.snowSave],
  snowDown: [F.snowDown],
  penguin: [F.penguin1, F.penguin2],
  kede: [F.kede1, F.kede2],
  yearOut: [F.yearOut1, F.yearOut2, F.yearOut3],
  legEnd: [F.legEnd1, F.legEnd2, F.legEnd3],
  change: [F.change1, F.change2, F.change3],
  replay: [F.replay1, F.replay2, F.replay3],
  ready: [F.ready1, F.ready2],
  fan: [F.fan1, F.fan2, F.fan3, F.fan4, F.fan5],
} as const;
export type Topic = keyof typeof LINES;
/** How soon he may talk about the same thing again (seconds). */
const AGAIN: Partial<Record<Topic, number>> = { bump: 38, mate: 45, save: 14, post: 14, snore: 26, horn: 90, cannon: 60, magnet: 50, freeze: 22, dizzy: 70, impatient: 60, burst: 40, bored: 40, doused: 25, snowSave: 25, snowDown: 30, penguin: 20, kede: 25, park: 22, fire: 9 };

export class Commentator {
  private readonly used = new Map<string, number>();
  private readonly spoke = new Map<Topic, number>();
  private t = 0;
  private rank = 0;
  /** Nothing small is said for this long. */
  private calm = 0;

  constructor(
    private readonly say: (line: string) => void,
    private readonly speaking: () => boolean,
  ) {}

  update(dt: number): void {
    this.t += dt;
    this.calm = Math.max(0, this.calm - dt);
  }

  /**
   * He says one of his lines about it: the one he hasn't used for the longest
   * time. `rank`: 0 = just chat, 1 = something happened, 2 = everybody must hear
   * it. (He never interrupts himself for something less important.)
   */
  on(topic: Topic, rank = 1): boolean {
    const last = this.spoke.get(topic) ?? -1e9;
    if (rank < 2 && this.t - last < (AGAIN[topic] ?? 0)) return false;
    const list = LINES[topic];
    let line: string = list[0];
    for (const l of list) if ((this.used.get(l) ?? -1) < (this.used.get(line) ?? -1)) line = l;
    if (!this.line(line, rank)) return false;
    this.spoke.set(topic, this.t);
    return true;
  }
  /** Exactly this line. */
  line(line: string, rank = 2): boolean {
    if (this.speaking() && rank <= this.rank && rank < 3) return false;
    if (rank === 0 && this.calm > 0) return false;
    this.rank = Math.min(2, rank);
    this.calm = 7;
    this.used.set(line, this.t);
    this.say(line);
    return true;
  }
}

type Play = (name: SfxName, o?: { vol?: number; pitch?: number; delay?: number }) => void;

export class Noise {
  private motors: (Motor | null)[] = [];
  private murmur = 0;
  private snore = 0;
  /** 0–1: how wild the crowd is. It calms down by itself. */
  excite = 0;

  constructor(
    private readonly audio: AudioEngine,
    private readonly play: Play,
  ) {}

  start(): void {
    this.stop();
    this.motors = [-0.55, 0.55, -0.25, 0.25].map((p) => this.audio.motor(p));
  }
  stop(): void {
    for (const m of this.motors) m?.stop();
    this.motors = [];
  }

  /** `loud` 0–1: how much one hears of the engines now. */
  update(dt: number, f: Frame, loud: number, snoring: boolean): void {
    this.excite = Math.max(0, this.excite - dt * 0.22);
    f.cars.forEach((c, i) => {
      const s = Math.hypot(c.vx, c.vz) / 11.6;
      this.motors[i]?.set(c.frozen > 0 ? 0 : 0.12 + Math.min(1.25, s), clamp(c.charge) * 0.9 + (c.dash > 0 ? c.power : 0), loud * (c.frozen > 0 ? 0 : 0.42));
    });
    this.murmur -= dt;
    if (this.murmur <= 0) {
      this.murmur = 2.3 + Math.random() * 0.5;
      this.play('crowd', { vol: 0.75 + this.excite * 0.9, pitch: 0.94 + Math.random() * 0.14 + this.excite * 0.12 });
    }
    this.snore -= dt;
    if (snoring && this.snore <= 0) {
      this.snore = 2.5;
      this.play('snore', { vol: 0.9 });
    }
  }

  /** Every blow has its sound. */
  blow(e: Blow): void {
    const { play } = this;
    const p = e.power;
    const v = 0.9 + Math.random() * 0.2;
    // the kids' cars have small engines, the parents' have a bit of a cold
    const who = e.car % 2 ? 0.86 : 1.12;
    switch (e.kind) {
      case 'charge':
        return play('pump', { vol: 0.35, pitch: who });
      case 'full':
        return play('perfect', { vol: 0.32, pitch: who });
      case 'dash':
        play('whoosh', { vol: 0.25 + p * 0.5, pitch: who * (1.45 - p * 0.4) });
        if (p > 0.75) play('launch', { vol: 0.3 + p * 0.25, pitch: who * 1.2 });
        return;
      case 'touch':
        return play('kick', { vol: 0.2 + p * 0.5, pitch: 1.25 * v });
      case 'shot':
        play('kick', { vol: 0.55 + p * 0.5, pitch: 1.1 - p * 0.3 });
        if (p > 0.55) play('thud', { vol: p * 0.7, pitch: 1.2 });
        if (p > 0.8) play('crackle', { vol: 0.35 });
        return;
      case 'bump':
        play('bump', { vol: 0.3 + p * 0.7, pitch: 1.35 - p * 0.55 });
        if (p > 0.5) play('crunch', { vol: p * 0.5, pitch: 0.9 * v });
        if (p > 0.7) play('rattle', { vol: 0.35, delay: 0.12 });
        return;
      case 'mate':
        play('boing', { vol: 0.6, pitch: 1.25 });
        return play('swoosh-up', { vol: 0.5, pitch: 1.2 });
      case 'wall':
        return play('thud', { vol: 0.2 + p * 0.6, pitch: 1.35 - p * 0.4 });
      case 'ballwall':
        return play('bump', { vol: 0.2 + p * 0.55, pitch: 0.8 * v });
      case 'balldrop':
        return play('thud', { vol: 0.35 + p * 0.6, pitch: 0.85 });
      case 'post':
        play('bell', { vol: 0.5 + p * 0.3, pitch: 2.6 });
        return play('ooh', { vol: 0.9, delay: 0.12 });
      case 'save':
        play('slap', { vol: 0.8 });
        this.excite = Math.min(1, this.excite + 0.35);
        return play('ooh', { vol: 0.8, delay: 0.1, pitch: 1.15 });
      case 'fire':
        play('launch', { vol: 0.8, pitch: 0.9 });
        play('crackle', { vol: 0.8 });
        this.excite = Math.min(1, this.excite + 0.4);
        return play('boom', { vol: 0.5, pitch: 1.4 });
      case 'doused':
        play('psst', { vol: 0.9 });
        return play('slap', { vol: 0.7 });
      case 'horn':
        return play('horn', { vol: 0.95, pitch: who * v });
      case 'cannon':
        play('boom', { vol: 0.65, pitch: 1.5 });
        return play('whoosh', { vol: 0.5, pitch: 0.8 });
      case 'blast':
        play('splat', { vol: 0.4 + p * 0.5 });
        return play('thud', { vol: 0.3 + p * 0.5 });
      case 'freeze':
        return play('freeze', { vol: 0.8 });
      case 'frozen':
        return play('shatter', { vol: 0.35, pitch: 1.6 });
      case 'thaw':
        return play('shatter', { vol: 0.55, pitch: 1.15 });
      case 'magnet':
        play('hum', { vol: 0.7, pitch: 1.2 });
        return play('zap', { vol: 0.35 });
      case 'dropped':
        return play('plop', { vol: 0.5 });
      case 'parkwarn':
        return play('error', { vol: 0.45, pitch: 1.3 });
      case 'parking':
        play('boing', { vol: 1, pitch: 0.75 });
        return play('whip', { vol: 0.5, delay: 0.05 });
      case 'land':
        return play('thud', { vol: 0.2 + p * 0.5, pitch: 1.1 });
      case 'burst':
        play('growl', { vol: 0.8, pitch: 1.4 });
        return play('pop', { vol: 0.8, pitch: 0.7 });
      case 'bored':
        return play('squeak', { vol: 0.5, pitch: 0.7 });
      case 'crumble':
        play('crunch', { vol: 0.9, pitch: 0.8 });
        return play('splat', { vol: 0.7 });
      case 'rebuilt':
        return play('squish', { vol: 0.5 });
      case 'asleep':
        return play('snore', { vol: 1 });
      case 'awake':
        return play('pop', { vol: 0.5, pitch: 1.4 });
      case 'denied':
        return play('clack', { vol: 0.25, pitch: 0.7 });
      default:
    }
  }
}
