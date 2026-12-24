import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { NYTAAR_TEKST as T } from '../../content/nytaar.ts';
import { FORM, HOT, ink, SPARKLE, TWINKLE } from '../../engine/fire/sheet.ts';
import { pictureDots, wordDots } from '../../engine/fire/pictures.ts';
import type { BurstShape, Fireworks, LaunchOpts } from '../../engine/fireworks.ts';
import type { Show } from '../../engine/show.ts';
import { clamp, lerp, pick, rand } from '../../engine/util.ts';
import type { Shot } from '../../games/worlds/kit.ts';
import type { Barrels } from './barrels.ts';
import type { Place } from './place.ts';
import type { Fountain, Tourist } from './wonders.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE BIG SHOW. Forty bars of music, and every burst has its place in them: a
//  rocket needs a second and a half to climb, so it's lit a second and a half
//  before the beat it has to hit. (That's how the real ones do it, too.)
//
//     0–7   fanfare: gold, comets, and the tower's own spire
//     8–15  the family, one by one, in the sky
//    16–23  the seven barrels: shooting stars, hearts, northern light, a city
//           that dances, a tourist, and a fountain through the ice
//    24–31  quiet: willows of gold, and the evening's pictures. And then …
//    32–39  everything
//
//  Before it, while the bell strikes twelve: a clock face in the sky, with one
//  more number for every stroke.
// ─────────────────────────────────────────────────────────────────────────────

/** The music: 128 beats a minute (see `midnat` in audio.ts). */
export const BEAT = 60 / 128;
const BAR = BEAT * 4;
export const BARS = 40;
/** From one stroke of the bell to the next. */
export const STROKE = 1.25;
const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** How much northern light there is before it all begins. */
export const NORTHERN = 0.56;
const GOLD = ['#ffd98a', '#ffb84a', '#fff1c8'];
/** (Written on the sky it has to be a good deal more yellow, or it looks like silver.) */
const INK = ['#ffb52e', '#ffc94f', '#ffe9a8'];
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export interface Face {
  team: TeamId;
  name: string;
  pic: HTMLCanvasElement;
}
interface Cue {
  at: number;
  fn: () => void;
  /** It has to happen even if it's much too late. */
  must: boolean;
}

/** What's needed from the scene. */
export interface Crew {
  show: Show;
  place: Place;
  barrels: Barrels;
  fountain: Fountain;
  tourist: Tourist;
  /** From where one watches. */
  seat: Shot;
  faces: Face[];
  /** Kurt himself. */
  kurt: HTMLCanvasElement | null;
  /** Pictures from the host's phone. */
  photos: HTMLCanvasElement[];
  /** The family looks up at something (and is lit by it): where, and how big it is. */
  look: (at: THREE.Vector3, size: number) => void;
  /** Little stars around the tower, close by. */
  sound: (name: 'cheer' | 'plop' | 'crickets' | 'whistle' | 'braam' | 'riser' | 'splash' | 'zap' | 'heart' | 'boom' | 'pop' | 'raspberry', vol?: number, pitch?: number) => void;
}

export class FireworkShow {
  /** Seconds since the first beat (null = it hasn't begun). */
  t: number | null = null;
  /** The city: how much it dances (0–1). */
  private city = 0;
  private cityTo = 0;
  private aurora = NORTHERN;
  private auroraTo = NORTHERN;
  private cues: Cue[] = [];
  private readonly eye = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 3000);
  private readonly fw: Fireworks;
  private strokes = 0;
  /** How wild the water is: 0 = it sleeps. */
  private water: 'off' | 'calm' | 'wild' = 'off';

  constructor(private readonly c: Crew) {
    this.fw = c.show.stage.world.fireworks;
    this.eye.position.copy(c.seat.pos);
    this.eye.fov = c.seat.fov;
    this.eye.lookAt(c.seat.look);
    this.eye.updateProjectionMatrix();
    this.eye.updateMatrixWorld();
    c.tourist.onFly = (at, dt) => this.trail(at, dt);
    c.fountain.dance = (i, t) => this.jets(i, t);
    c.fountain.paint = (i, t, out) => void (this.water === 'calm' ? out.setHSL(0.52 + 0.12 * Math.sin(t * 0.4 + i * 0.5), 0.8, 0.6) : out.setHSL((i / 8 + t * 0.12) % 1, 0.95, 0.58));
  }

  /** Pictures take a moment to be turned into dots: do it before it matters. */
  async prepare(breathe: () => Promise<void>): Promise<void> {
    const { faces, kurt } = this.c;
    for (const f of faces) {
      // (a face has to be brighter than the northern lights)
      pictureDots(f.pic, 8200, 1.65);
      wordDots(f.name.toLocaleUpperCase('da-DK'), this.nameInk(f.team));
      await breathe();
    }
    if (kurt) pictureDots(kurt, 8200, 1.5);
    for (const w of [String(CONFIG.nextYear), ...ROMAN]) wordDots(w, INK);
    for (const w of T.words) wordDots(w, INK);
    await breathe();
  }
  private nameInk(team: TeamId): string[] {
    return [CONFIG.teams[team].color, '#ffffff'];
  }

  /** A place in the sky by where one sees it: x and y from −1 to 1, `d` away. */
  sky(x: number, y: number, d = 250): THREE.Vector3 {
    const p = V(x, y, 0.5).unproject(this.eye).sub(this.eye.position).normalize();
    return p.multiplyScalar(d).add(this.eye.position);
  }

  // ───────────────────────────── twelve strokes ─────────────────────────────

  /** `t` = seconds since midnight. Says which stroke has just fallen (1–12), or 0. */
  bell(t: number): number {
    const n = Math.min(12, Math.floor(t / STROKE) + 1);
    if (t < 0 || n <= this.strokes) return 0;
    this.strokes = n;
    if (t > 12.4 * STROKE) return 0;
    const mid = this.sky(-0.43, 0.13, 262);
    const place = (m: number) => mid.clone().add(V(Math.sin((m / 12) * Math.PI * 2) * 82, Math.cos((m / 12) * Math.PI * 2) * 82, 0));
    if (n === 1) {
      // (fire needs a dark sky)
      this.auroraTo = 0.2;
      const from = V(-4, 6, -24);
      this.fw.launch({ from, to: mid, flight: 2.1, text: String(CONFIG.nextYear), textScale: 42, hold: 12 * STROKE - 3.1, colors: INK, calm: true, tail: 3, flash: 1.6 });
      this.fw.later(2.1, () => this.c.look(mid, 4));
    }
    // everything that's already there flares up with the bell
    for (let m = 1; m < n; m++) this.flare(place(m), ROMAN[m - 1], 27);
    if (n > 3) this.flare(mid, String(CONFIG.nextYear), 42);
    // round the year: the first one where it belongs, a little to the right of the top
    const at = place(n);
    this.digit(at, ROMAN[n - 1], 27, 12 * STROKE - t - 1);
    // from each of them a spark back to the middle, like a hand that points
    this.fw.comet(mid.clone().lerp(at, 0.42), at, { flight: 0.5, thick: 1.4, color: '#ffe2a0', loud: 0 });
    this.c.show.audio.play('boom', { vol: 0.28, pitch: 1.4 });
    if (n === 12) {
      // the ring round it closes
      this.fw.later(0.4, () => this.fw.draw(mid, (s) => {
        s.pen(2.6, 2.4, 0.02, 0.2, SPARKLE);
        for (let i = 0; i < 340; i++) {
          const q = (i / 340) * Math.PI * 2;
          s.delay = (i / 340) * 0.8;
          s.life = 2.6 - s.delay * 0.7;
          s.color(ink(i % 3 ? '#ffc65a' : '#ffffff'));
          s.star(0, 0, 0, Math.sin(q) * 106, Math.cos(q) * 106, 0);
        }
      }));
    }
    return n;
  }

  /** Something that's written there already lights up once more. */
  private flare(at: THREE.Vector3, text: string, tall: number): void {
    const right = V(1, 0, 0).applyQuaternion(this.eye.quaternion);
    const up = V(0, 1, 0).applyQuaternion(this.eye.quaternion);
    this.fw.draw(at, (s) => {
      wordDots(text, INK).forEach((d, i) => {
        if (i % 2) return;
        const [x, y] = [d.x * tall, d.y * tall];
        s.pen(rand(0.7, 1.5), d.size * tall * 2, 0.02, 0.03, TWINKLE).color(d.ink);
        s.star(0, 0, 0, right.x * x + up.x * y, right.y * x + up.y * y, right.z * x + up.z * y);
      });
    });
  }

  /** A number that is written in one go, and stays there. */
  private digit(at: THREE.Vector3, text: string, tall: number, hold: number): void {
    const dots = wordDots(text, INK);
    const right = V(1, 0, 0).applyQuaternion(this.eye.quaternion);
    const up = V(0, 1, 0).applyQuaternion(this.eye.quaternion);
    this.fw.draw(at, (s) => {
      s.pen(hold + 2, 2, 0, 0, FORM | HOT | TWINKLE);
      s.change = Math.max(0.1, hold);
      dots.forEach((d, i) => {
        // (they're far away: two dots out of three are enough, if they're a bit bigger)
        if (i % 3 === 2) return;
        const [x, y] = [d.x * tall, d.y * tall];
        s.life = hold + rand(1.4, 2.8);
        s.size = d.size * tall * 1.85;
        s.color(d.ink);
        s.star(right.x * x + up.x * y, right.y * x + up.y * y, right.z * x + up.z * y);
      });
    });
  }

  // ───────────────────────────── what the pieces are made of ─────────────────────────────

  private cue(bar: number, beat: number, before: number, fn: () => void, must = false): void {
    this.cues.push({ at: bar * BAR + beat * BEAT - before, fn, must });
  }

  /** A shell that bursts exactly there and then. */
  private shell(bar: number, beat: number, x: number, y: number, o: LaunchOpts & { d?: number } = {}): void {
    const flight = o.flight ?? rand(1.15, 1.5);
    this.cue(bar, beat, flight, () => {
      const to = this.sky(x, y, o.d ?? 250);
      this.fw.launch({ from: V(to.x * 0.55 + rand(-8, 8), 0, -78 - rand(0, 20)), to, flight, loud: 0.8, ...o });
      if ((o.size ?? 1) > 2) this.fw.later(flight, () => this.c.look(to, o.size ?? 1));
    });
  }
  /** The same on both sides. */
  private pair(bar: number, beat: number, x: number, y: number, o: LaunchOpts = {}): void {
    this.shell(bar, beat, -x, y, o);
    this.shell(bar, beat, x, y, { ...o, loud: 0 });
  }

  /** Comets that spread out from one point on the ground. */
  private fan(bar: number, beat: number, x: number, n: number, wide: number, high: number, color?: string): void {
    this.cue(bar, beat, 0.1, () => {
      const foot = this.sky(x, -0.62, 130).setY(0);
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
        const to = foot.clone().add(V(u * wide, high * (1 - 0.22 * u * u), -12));
        this.fw.comet(foot, to, { flight: rand(1.05, 1.25), thick: 2.1, color, loud: i ? 0 : 0.8 });
      }
    });
  }

  /** One after the other, all the way along the shore. */
  private sweep(bar: number, beat: number, beats: number, n: number, dir: 1 | -1, lean: number, color?: string): void {
    for (let i = 0; i < n; i++) {
      const u = n > 1 ? i / (n - 1) : 0;
      this.cue(bar, beat + u * beats, 0.05, () => {
        const x = dir * (u * 2 - 1) * 0.94;
        const foot = this.sky(x, -0.62, 135).setY(0);
        this.fw.comet(foot, foot.clone().add(V(dir * lean, rand(52, 60), -10)), { flight: 1.1, thick: 2.2, color, loud: i % 2 ? 0 : 0.7 });
      });
    }
  }

  /** Low sprays of sparks from the ground, all at once. */
  private mines(bar: number, beat: number, xs: number[], colors: string[], power = 1): void {
    this.cue(bar, beat, 0.02, () => {
      for (const x of xs) {
        const foot = this.sky(x, -0.6, 105).setY(0.2);
        this.fw.draw(foot, (s) => {
          const n = Math.round(95 * s.plenty);
          for (let i = 0; i < n; i++) {
            const a = rand(0, 6.283);
            const r = Math.sqrt(Math.random()) * 9 * power;
            s.pen(rand(0.9, 1.7), rand(0.55, 0.95), 1.1, 1.7, HOT | SPARKLE).color(ink(pick(colors)), ink('#ff9a3c'));
            s.change = 0.6;
            s.star(Math.cos(a) * r, rand(20, 46) * power, Math.sin(a) * r);
          }
        });
      }
      this.c.sound('pop', 0.5, 0.6);
    });
  }

  /** The tower lets go of what it has. */
  private spire(bar: number, beat: number, shape: BurstShape, size: number, colors: string[]): void {
    this.cue(bar, beat, 0.02, () => {
      const top = this.c.place.tower.topAt.clone();
      this.fw.burst(top, { shape, size, colors, loud: 0.7, flash: 0.8 });
      this.c.place.tower.strike(0.5, true);
    });
  }

  // ───────────────────────────── the programme ─────────────────────────────

  start(): void {
    this.t = 0;
    this.cues = [];
    this.fanfare();
    this.family();
    this.powder();
    this.quiet();
    this.everything();
    this.cues.sort((a, b) => a.at - b.at);
    // (nothing of the first bars gets lost because its rockets should have been lit already)
    this.t = -1.6;
  }
  get running(): boolean {
    return this.t !== null && this.t < BARS * BAR + 1;
  }
  /** Bars since the beginning. */
  get bar(): number {
    return (this.t ?? 0) / BAR;
  }

  private fanfare(): void {
    this.cue(0, 0, 0, () => (this.auroraTo = 0.45), true);
    const looks: [BurstShape, string[]][] = [
      ['chrys', ['#ffd98a', '#ffffff']], ['dahlia', ['#ff4d6d', '#ffd23f']], ['peony', ['#3ddcff', '#ffffff']], ['brocade', GOLD],
      ['chrys', ['#a66bff', '#ff8ad0']], ['dahlia', ['#4ce0a0', '#ffd23f']], ['peony', ['#ff4dd2', '#7df9ff']], ['brocade', GOLD],
    ];
    for (let b = 0; b < 8; b++) {
      const s = b % 2 ? 1 : -1;
      const [shape, colors] = looks[b];
      this.shell(b, 0, s * 0.52, 0.42, { shape, colors, size: b % 4 === 3 ? 4.2 : 3.4 });
      this.shell(b, 2, -s * 0.6, 0.3, { shape: 'peony', colors: [...colors].reverse(), size: 2.5 });
      this.pair(b, 1, 0.82, -0.02, { shape: 'ring', colors: [colors[0]], size: 1.5, flight: 0.9 });
      this.pair(b, 3, 0.72, 0.1, { shape: b % 2 ? 'strobe' : 'crackle', colors, size: 1.6, flight: 0.9 });
      if (b % 2) this.spire(b, 0, 'horsetail', 1.5, GOLD);
      else this.mines(b, 0, [-0.85, -0.55, 0.5, 0.85], ['#ffd98a', '#ffffff']);
    }
    this.fan(0, 0, -0.35, 9, 46, 62);
    this.sweep(1, 0, 4, 12, 1, 14);
    this.fan(2, 0, -0.62, 6, 34, 58, '#7df9ff');
    this.fan(2, 0, 0.68, 6, 34, 58, '#7df9ff');
    this.sweep(3, 0, 4, 12, -1, 14, '#ff9ad8');
    this.fan(4, 0, -0.35, 9, 50, 64);
    this.sweep(5, 0, 2, 8, 1, 20);
    this.sweep(5, 2, 2, 8, -1, 20);
    this.fan(6, 0, -0.75, 5, 26, 56, '#8dff9a');
    this.fan(6, 0, 0.78, 5, 26, 56, '#8dff9a');
    this.sweep(7, 0, 4, 18, 1, 0);
    this.sweep(7, 0, 4, 18, -1, 0, '#ffffff');
  }

  /** Everybody is up there once, with their name under it. */
  private family(): void {
    const { faces, kurt } = this.c;
    const n = faces.length;
    // (a dark sky, so that one can see who it is)
    this.cue(7, 2, 0, () => (this.auroraTo = 0.14), true);
    // seven bars, whoever they are (and however many)
    const step = Math.min(1, 7 / Math.max(1, n));
    faces.forEach((f, i) => {
      const bar = 8 + i * step;
      // (left and right of the tower, so that the one before may stay a little)
      const x = i % 2 ? 0.45 : -0.44;
      const y = 0.32 + (i % 4 > 1 ? 0.06 : 0);
      const tall = 122;
      this.shell(bar, 0, x, y, { picture: f.pic, height: tall, hold: 1.75, flight: 1.5, tail: 2.6, flash: 1 });
      const name = f.name.toLocaleUpperCase('da-DK');
      this.cue(bar, 1, 0, () => this.fw.burst(this.sky(x, y - 0.63, 250), { text: name, textScale: Math.min(27, 150 / Math.max(3, name.length)), hold: 1.2, colors: this.nameInk(f.team), calm: true, loud: 0.25, flash: 0.2 }));
      const c = CONFIG.teams[f.team].color;
      this.shell(bar, 2, -x * 1.25, -0.05, { shape: 'heart', colors: [c], size: 1.4, flight: 0.9, loud: 0.5 });
      this.shell(bar, 3, x > 0 ? 0.95 : -0.95, 0.75, { shape: 'star', colors: [c, '#ffffff'], size: 1.3, flight: 1, loud: 0.5 });
      this.cue(bar, 0.1, 0, () => this.c.sound('cheer', 0.3, 0.95 + i * 0.03));
    });
    if (kurt) {
      this.shell(15, 0, n % 2 ? 0.45 : -0.44, 0.36, { picture: kurt, height: 132, hold: 1.5, flight: 1.5, tail: 3, flash: 1.4 });
      this.pair(15, 1, 0.72, 0.4, { shape: 'smiley', colors: ['#ffd23f'], size: 2 });
      this.pair(15, 2, 0.86, 0, { shape: 'smiley', colors: ['#7dff8a'], size: 1.5 });
    }
    for (let b = 9; b < 16; b += 2) this.mines(b, 2, [-0.9, 0.9], ['#7df9ff', '#ffffff'], 0.8);
  }

  /** What the family has been saving up for all along. */
  private powder(): void {
    const { barrels, fountain, tourist, place, show } = this.c;
    const mouth = new THREE.Vector3();
    /** Off with the lid: something flies up out of it, and arrives at the right time. */
    const open = (i: number, bar: number, beat: number, x: number, y: number, o: LaunchOpts & { d?: number }) => {
      const flight = 1.35;
      this.cue(bar, beat, flight, () => {
        barrels.blow(i, mouth);
        this.c.sound('boom', 0.6, 1.5);
        const to = this.sky(x, y, o.d ?? 250);
        this.fw.launch({ from: mouth.clone(), to, flight, tail: 3.2, ...o });
        this.fw.later(flight, () => this.c.look(to, 4));
      }, true);
    };

    // 🌠
    open(0, 16, 0, -0.3, 0.72, { shape: 'star', colors: ['#ffffff', '#ffe9a8'], size: 3 });
    for (let i = 0; i < 15; i++) this.cue(16, 0.5 + i * 0.36, 0, () => this.shooting(i));

    // ❤️
    open(1, 17, 2, -0.36, 0.36, { shape: 'heart', colors: ['#ff2f5e', '#ff7aa8'], size: 5 });
    this.shell(17, 3, 0.66, 0.4, { shape: 'heart', colors: ['#ff5fa8'], size: 3 });
    const team = this.c.faces.map((f) => CONFIG.teams[f.team].color);
    team.forEach((c, i) => this.shell(18, (i / Math.max(1, team.length)) * 2, lerp(-0.86, 0.86, (i + 0.5) / team.length), 0.02 + 0.1 * (i % 2), { shape: 'heart', colors: ['#ff2f5e', c], size: 1.9, flight: 1, loud: 0.5 }));

    // 🌌
    open(2, 18, 3, -0.2, 0.62, { shape: 'spiral', colors: ['#4ce0a0', '#7df9ff', '#a66bff'], size: 4.4 });
    this.cue(18, 3, 0, () => (this.auroraTo = 1.3), true);
    this.cue(20, 0, 0, () => (this.auroraTo = 0.5), true);
    this.pair(19, 1, 0.66, 0.66, { shape: 'strobe', colors: ['#bfffe0', '#ffffff'], size: 2.6 });

    // 🏙️
    open(3, 19, 2, -0.5, 0.36, { shape: 'crossette', colors: ['#ffd23f', '#ff4dd2', '#3ddcff'], size: 3.4 });
    this.cue(19, 2, 0, () => (this.cityTo = 1), true);
    this.pair(20, 0, 0.4, 0.2, { shape: 'palm', colors: ['#ffb347', '#fff2a8'], size: 2.4 });
    this.pair(20, 2, 0.75, 0.32, { shape: 'palm', colors: ['#4ce0a0', '#ffd23f'], size: 2.4 });

    // 🛸 (he comes from the right, goes round the tower, and waves)
    open(4, 20, 3, -0.62, 0.5, { shape: 'saturn', colors: ['#8dff9a', '#a66bff'], size: 3.4 });
    this.cue(20, 2, 0, () => {
      const top = place.tower.topAt;
      tourist.fly([this.sky(1.35, 0.5, 190), this.sky(0.72, 0.36, 120), V(top.x + 17, top.y - 15, top.z + 12), V(top.x - 6, top.y - 21, top.z + 26), V(top.x - 27, top.y - 19, top.z + 14), this.sky(-0.5, 0.52, 105), this.sky(-1.5, 0.92, 170)], BAR * 2.55);
      this.c.sound('zap', 0.6, 0.8);
      show.audio.play('swoosh-up', { vol: 0.7, pitch: 0.55, delay: 0.7 });
    }, true);
    this.pair(21, 2, 0.8, 0.12, { shape: 'bees', colors: ['#8dff9a', '#ffd23f'], size: 2.4 });

    // ⛲
    open(5, 22, 0, -0.3, 0.42, { shape: 'dahlia', colors: ['#3ddcff', '#ffffff'], size: 4 });
    this.cue(22, 0, 0, () => {
      this.water = 'wild';
      this.c.sound('splash', 0.9, 0.6);
      for (let i = 0; i < 8; i++) this.fw.emit(fountain.spot(i).clone().setY(0.4), { count: 26, speed: 9, size: 0.34, colors: ['#bfe8ff', '#ffffff'], life: 1.1, grav: 1.2, dir: V(0, 10, 0) });
    }, true);
    this.pair(22, 2, 0.7, 0.4, { shape: 'chrys', colors: ['#7df9ff', '#3d8bff'], size: 2.8 });
    this.pair(23, 0, 0.45, 0.55, { shape: 'chrys', colors: ['#ffffff', '#7df9ff'], size: 2.8 });
    this.pair(23, 2, 0.86, 0.2, { shape: 'crackle', colors: ['#7df9ff', '#ffffff'], size: 2.2 });
    this.sweep(23, 0, 4, 14, 1, 10, '#a8e6ff');
  }

  /** Something that falls all the way across the sky. */
  private shooting(i: number): void {
    const x = -0.75 + ((i * 0.37) % 1) * 1.9;
    const y = 0.95 - ((i * 0.61) % 1) * 0.5;
    const a = this.sky(x, y, 270);
    const b = this.sky(x - 0.62, y - 0.52, 250);
    this.fw.comet(a, b, { flight: rand(0.75, 1), thick: 1.9, color: i % 3 ? '#dff2ff' : '#ffe9a8', loud: 0 });
    if (i % 3 === 0) this.c.show.audio.play('sparkle', { vol: 0.32, pitch: 1.2 + i * 0.05 });
  }

  /** Breathe. The pictures from tonight hang between willows of gold. */
  private quiet(): void {
    const { photos } = this.c;
    this.cue(23, 3.4, 0, () => this.c.show.audio.setIntensity(0.3, 0.2), true);
    this.cue(24, 0, 0, () => {
      this.water = 'calm';
      this.auroraTo = 0.62;
      this.cityTo = 0.25;
    }, true);
    for (let b = 24; b < 30; b++) {
      const s = b % 2 ? 1 : -1;
      this.shell(b, 0, s * (0.62 + 0.1 * (b % 3)), 0.44, { shape: 'willow', size: 3.1, flight: 1.5, loud: 0.45, flash: 0.5, tail: 1.6 });
      this.shell(b, 2, -s * 0.86, 0.16, { shape: 'horsetail', size: 1.9, flight: 1.3, loud: 0.35, flash: 0.4 });
    }
    const show = photos.slice(0, 3);
    const words = [T.words[1], T.words[2]];
    for (let i = 0; i < 3; i++) {
      const bar = 24 + i * 2;
      const pic = show[i];
      if (pic) this.shell(bar, 0.5, -0.24, 0.3, { picture: pic, height: 128, hold: 2.7, flight: 1.7, tail: 2.2, flash: 0.8, loud: 0.5 });
      else if (words.length) this.cue(bar, 1, 0, () => {
        const w = words.shift();
        if (!w) return;
        const at = this.sky(-0.28, 0.42, 250);
        // (twice, or one can't read it in front of the northern light)
        for (let k = 0; k < 2; k++) this.fw.burst(at, { text: w, textScale: 44, hold: 2.2, colors: INK, calm: true, loud: k ? 0 : 0.5, flash: 0.4 });
      });
    }
    // ── and now … ──
    this.cue(30, 0, 0, () => {
      this.water = 'off';
      this.auroraTo = 0.25;
      this.cityTo = 0;
    }, true);
    // one small rocket. That was all the money there was left
    this.cue(30, 1, 0, () => {
      this.c.sound('whistle', 0.35, 1.5);
      const to = this.sky(-0.2, 0.3, 160);
      this.fw.comet(V(-10, 0, -62), to, { flight: 1.9, thick: 0.5, loud: 0.3 });
      this.fw.later(1.95, () => {
        this.c.sound('plop', 0.8, 1.2);
        this.fw.emit(to, { count: 7, speed: 7, size: 1.1, colors: ['#ffd98a'], life: 0.9, grav: 0.8 });
        this.c.look(to, 1);
      });
    });
    this.cue(31, 1.6, 0, () => this.c.sound('raspberry', 0.4, 1.3));
  }

  private everything(): void {
    const { barrels, show } = this.c;
    const mouth = new THREE.Vector3();
    this.cue(31, 3.2, 0, () => show.audio.setIntensity(1, 0), true);
    this.cue(32, 0, 0, () => {
      this.water = 'wild';
      this.auroraTo = 0.3;
      this.cityTo = 1;
      this.c.sound('cheer', 0.6);
    }, true);
    const shapes: BurstShape[] = ['peony', 'chrys', 'dahlia', 'crossette', 'palm', 'peony', 'strobe', 'saturn', 'ring', 'chrys', 'crackle', 'spiral'];
    const colors = [['#ff3b3b', '#ffd23f'], ['#3ddcff', '#ffffff'], ['#ff4dd2', '#a66bff'], ['#4ce0a0', '#ffd23f'], ['#ffb347', '#fff2a8'], ['#7df9ff', '#ff4dd2']];
    let n = 0;
    const any = (bar: number, beat: number, size: number, o: LaunchOpts = {}) => {
      const x = [-0.78, 0.5, -0.3, 0.85, -0.55, 0.62, -0.08, 0.36, -0.9, 0.74][n % 10] + rand(-0.06, 0.06);
      const y = [0.42, 0.55, 0.2, 0.3, 0.62, 0.12, 0.5, 0.36, 0.1, 0.66][(n * 3) % 10] + rand(-0.05, 0.05);
      this.shell(bar, beat, x, y, { shape: shapes[n % shapes.length], colors: colors[(n * 5) % colors.length], size: size * rand(0.85, 1.15), flight: rand(0.95, 1.35), loud: n % 2 ? 0.4 : 0.8, ...o });
      n++;
    };
    for (let b = 32; b < 38; b++) {
      const more = b < 34 ? 2 : b < 36 ? 3 : 4;
      for (let q = 0; q < 4; q++) for (let j = 0; j < more; j++) any(b, q + j / more, j ? 2 : 3);
      if (b % 2 === 0) {
        this.fan(b, 0, -0.6, 7, 40, 62);
        this.fan(b, 0, 0.66, 7, 40, 62);
        this.spire(b, 0, 'chrys', 2, GOLD);
      } else {
        this.sweep(b, 0, 4, 16, b % 4 === 1 ? 1 : -1, 12);
        this.mines(b, 0, [-0.92, -0.7, -0.45, 0.42, 0.7, 0.92], ['#ffd98a', '#ff9a3c', '#ffffff'], 1.15);
        this.mines(b, 2, [-0.8, -0.55, 0.55, 0.8], ['#ff8ad0', '#ffffff'], 1.15);
      }
      this.spire(b, 2, 'horsetail', 1.8, GOLD);
    }
    // white light and thunder
    for (let i = 0; i < 12; i++) this.shell(38, i * 0.25, rand(-0.92, 0.92), rand(0.05, 0.7), { shape: 'strobe', colors: ['#ffffff'], size: 2.1, flight: 0.9, loud: 0.75, tail: 0 });
    this.cue(37, 3, 0, () => this.c.sound('riser', 0.8), true);
    // 🎆 the last barrel. Now one sees why he didn't dare to say it
    this.cue(39, 0, 1.75, () => {
      barrels.blow(6, mouth);
      this.c.sound('boom', 1, 0.7);
      const to = this.sky(-0.14, 0.4, 265);
      this.fw.comet(mouth.clone(), to, { flight: 1.75, thick: 5 });
    }, true);
    this.cue(39, 0, 0, () => {
      const at = this.sky(-0.14, 0.4, 265);
      this.fw.burst(at, { shape: 'brocade', size: 7.4, colors: GOLD, flash: 2.4 });
      this.fw.burst(at, { shape: 'chrys', size: 5, colors: ['#ff4dd2', '#3ddcff', '#ffd23f'], loud: 0.2 });
      this.fw.burst(at, { shape: 'ring', size: 9, colors: ['#ffffff'], loud: 0 });
      this.c.look(at, 8);
      this.c.show.audio.play('giant', { vol: 1 });
      this.c.show.audio.play('cymbal', { vol: 0.8 });
      this.c.sound('cheer', 1);
      this.water = 'off';
      this.auroraTo = 0.5;
      this.cityTo = 0;
    }, true);
    // … and it hangs there for a long time
    for (let i = 0; i < 9; i++) this.shell(39, 1.5 + i * 0.22, -0.96 + i * 0.24, 0.52 + 0.14 * Math.sin(i * 2.1), { shape: 'willow', size: 3.8, flight: 1.4, loud: i % 3 ? 0 : 0.5, flash: 0.4, tail: 0.8 });
    this.cue(39, 3.4, 0, () => {
      const at = this.sky(-0.43, 0.42, 235);
      for (let k = 0; k < 2; k++) this.fw.burst(at, { text: T.words[0], textScale: 28, hold: 4.6, colors: INK, calm: true, loud: k ? 0 : 0.5, flash: 0.5 });
    });
  }

  // ───────────────────────────── every frame ─────────────────────────────

  /** How high the water stands. */
  private jets(i: number, t: number): number {
    if (this.water === 'off') return 0;
    const u = Math.abs(i - 3.5) / 3.5;
    if (this.water === 'calm') return 5.5 + 3.5 * Math.sin(t * 1.1 + i * 0.8) + (1 - u) * 3;
    const beat = (this.t ?? 0) / BEAT;
    const b = Math.floor(beat);
    const k = Math.exp(-(beat - b) * 2.2);
    // on one beat those in the middle, on the next those at the ends, and then a wave
    const on = b % 8 < 4 ? (b % 2 ? u > 0.5 : u < 0.5) : (b * 2 + Math.floor((beat - b) * 2)) % 8 === i;
    return on ? 11 + 9 * k + (1 - u) * 4 : 3 + 2 * k;
  }

  private trail(at: THREE.Vector3, dt: number): void {
    if (Math.random() > dt * 40) return;
    this.fw.emit(at, { count: 9, speed: 5, size: 0.95, colors: ['#ff4d6d', '#ffd23f', '#8dff9a', '#3ddcff', '#c58bff'], life: 1.7, grav: 0.25, drag: 1.4, sparkle: true });
  }

  /** `dt` in real seconds. */
  update(dt: number): void {
    const { show } = this.c;
    const { world } = show.stage;
    if (this.t !== null) {
      this.t += dt;
      // (the music has the last word on where we are)
      const b = show.audio.beats();
      if (b !== null && show.audio.tempo === 128 && this.t > 0.5 && this.t < BARS * BAR) {
        const d = b * BEAT - this.t;
        if (Math.abs(d) < 1.5) this.t += clamp(d * 4 * dt, -0.02, 0.02);
      }
      while (this.cues.length && this.cues[0].at <= this.t) {
        const c = this.cues.shift()!;
        if (c.must || this.t - c.at < 0.6) c.fn();
      }
    }
    this.aurora += (this.auroraTo - this.aurora) * (1 - Math.exp(-dt * 0.9));
    world.sky.material.uniforms.uAurora.value = this.aurora;
    this.city += (this.cityTo - this.city) * (1 - Math.exp(-dt * 2.4));
    const k = this.city < 0.01 ? 0 : this.city;
    world.dance(k, (this.t ?? 0) / BEAT);
    world.cityLight = 1 + 0.9 * k;
  }

  /** It's over (or somebody has left). */
  stop(): void {
    this.cues = [];
    this.t = null;
    this.water = 'off';
    this.cityTo = 0;
    this.auroraTo = 0.75;
  }
}
