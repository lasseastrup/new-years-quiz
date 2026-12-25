import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { FARVEL_TEKST as T } from '../../content/farvel.ts';
import { HOT, ink, SPARKLE } from '../../engine/fire/sheet.ts';
import { pictureDots, wordDots } from '../../engine/fire/pictures.ts';
import type { BurstShape, Fireworks, LaunchOpts } from '../../engine/fireworks.ts';
import type { Show } from '../../engine/show.ts';
import { clamp, pick, rand } from '../../engine/util.ts';
import type { Shot } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE BIG SHOW. Thirty-two bars of music (one minute), and every burst has its
//  place in them: a rocket needs a second and a half to climb, so it's lit a
//  second and a half before the beat it has to hit. (That's how the real ones do
//  it, too.)
//
//     0–7   fanfare: gold, comets, and everything the box on the stage has got
//     8–15  the family, one by one, in the sky
//    16–23  quiet: willows of gold, and pictures from the host's phone. And then …
//    24–31  everything
// ─────────────────────────────────────────────────────────────────────────────

/** The music: 128 beats a minute (see `midnat` in audio.ts). */
export const BEAT = 60 / 128;
const BAR = BEAT * 4;
export const BARS = 32;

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
  /** One of the tubes in the box on the stage goes off: where that is. */
  tube: () => THREE.Vector3;
  /** From where one watches. */
  seat: Shot;
  faces: Face[];
  /** Kurt himself. */
  kurt: HTMLCanvasElement | null;
  /** Pictures from the host's phone. */
  photos: HTMLCanvasElement[];
  /** The family looks up at something (and is lit by it): where, and how big it is. */
  look: (at: THREE.Vector3, size: number) => void;
  sound: (name: 'cheer' | 'plop' | 'whistle' | 'riser' | 'boom' | 'pop' | 'raspberry', vol?: number, pitch?: number) => void;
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

  constructor(private readonly c: Crew) {
    this.fw = c.show.stage.world.fireworks;
    this.eye.position.copy(c.seat.pos);
    this.eye.fov = c.seat.fov;
    this.eye.lookAt(c.seat.look);
    this.eye.updateProjectionMatrix();
    this.eye.updateMatrixWorld();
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

  // ───────────────────────────── what the pieces are made of ─────────────────────────────

  private cue(bar: number, beat: number, before: number, fn: () => void, must = false): void {
    this.cues.push({ at: bar * BAR + beat * BEAT - before, fn, must });
  }

  /** A shell that bursts exactly there and then. */
  private shell(bar: number, beat: number, x: number, y: number, o: LaunchOpts & { d?: number } = {}): void {
    const flight = o.flight ?? rand(1.15, 1.5);
    this.cue(bar, beat, flight, () => {
      const to = this.sky(x, y, o.d ?? 250);
      this.fw.launch({ from: V(to.x * 0.55 + rand(-8, 8), 0, -78 - rand(0, 20)), to, flight, loud: 0.8, seat: this.eye, ...o });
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

  /** The box on the stage: a fan of comets, right there in front of everybody. */
  private volley(bar: number, beat: number, n: number, wide: number, high: number, color?: string): void {
    this.cue(bar, beat, 0.05, () => {
      for (let i = 0; i < n; i++) {
        const u = n > 1 ? (i / (n - 1)) * 2 - 1 : 0;
        const from = this.c.tube();
        this.fw.comet(from, V(from.x + u * wide, high * (1 - 0.24 * u * u), from.z - 14), { flight: rand(0.85, 1.05), thick: 0.55, color, loud: i ? 0 : 0.7 });
      }
    });
  }

  // ───────────────────────────── the programme ─────────────────────────────

  start(): void {
    this.t = 0;
    this.cues = [];
    this.fanfare();
    this.family();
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
      this.pair(b, 3, 0.72, 0.1, { shape: b % 2 ? 'horsetail' : 'crackle', colors, size: 1.6, flight: 0.9 });
      if (b % 2) this.volley(b, 0, 5, 13, 30);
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
      // (left and right of the big screen, so that the one before may stay a little)
      const x = i % 2 ? 0.45 : -0.44;
      const y = 0.38 + (i % 4 > 1 ? 0.05 : 0);
      const tall = 122;
      this.shell(bar, 0, x, y, { picture: f.pic, height: tall, hold: 1.75, flight: 1.5, tail: 2.6, flash: 1 });
      const name = f.name.toLocaleUpperCase('da-DK');
      this.cue(bar, 1, 0, () => this.fw.burst(this.sky(x, y - 0.57, 250), { text: name, textScale: Math.min(27, 150 / Math.max(3, name.length)), hold: 1.2, colors: this.nameInk(f.team), calm: true, loud: 0.25, flash: 0.2, seat: this.eye }));
      const c = CONFIG.teams[f.team].color;
      this.shell(bar, 2, -x * 1.25, -0.05, { shape: 'heart', colors: [c], size: 1.4, flight: 0.9, loud: 0.5 });
      this.shell(bar, 3, x > 0 ? 0.95 : -0.95, 0.75, { shape: 'star', colors: [c, '#ffffff'], size: 1.3, flight: 1, loud: 0.5 });
      this.cue(bar, 0.1, 0, () => this.c.sound('cheer', 0.3, 0.95 + i * 0.03));
    });
    if (kurt) {
      this.shell(15, 0, n % 2 ? 0.45 : -0.44, 0.4, { picture: kurt, height: 132, hold: 1.5, flight: 1.5, tail: 3, flash: 1.4 });
      this.pair(15, 1, 0.72, 0.4, { shape: 'smiley', colors: ['#ffd23f'], size: 2 });
      this.pair(15, 2, 0.86, 0, { shape: 'smiley', colors: ['#7dff8a'], size: 1.5 });
    }
    for (let b = 9; b < 16; b += 2) this.mines(b, 2, [-0.9, 0.9], ['#7df9ff', '#ffffff'], 0.8);
  }

  /** Breathe. The pictures from tonight hang between willows of gold. */
  private quiet(): void {
    const { photos } = this.c;
    this.cue(15, 3.4, 0, () => this.c.show.audio.setIntensity(0.3, 0.2), true);
    this.cue(16, 0, 0, () => {
      this.auroraTo = 0.62;
      this.cityTo = 0.25;
    }, true);
    for (let b = 16; b < 22; b++) {
      const s = b % 2 ? 1 : -1;
      this.shell(b, 0, s * (0.62 + 0.1 * (b % 3)), 0.44, { shape: 'willow', size: 3.1, flight: 1.5, loud: 0.45, flash: 0.5, tail: 1.6 });
      this.shell(b, 2, -s * 0.86, 0.16, { shape: 'horsetail', size: 1.9, flight: 1.3, loud: 0.35, flash: 0.4 });
    }
    // (first we look at who's watching: see farewell.ts. So there's nothing to read up there until bar 18.5)
    const show = photos.slice(0, 3);
    const words = [T.words[1], T.words[2]];
    for (const [i, bar] of [18.6, 19.8, 21].entries()) {
      const pic = show[i];
      const x = i % 2 ? 0.42 : -0.42;
      if (pic) this.shell(bar, 0, x, 0.38, { picture: pic, height: 128, hold: 2.3, flight: 1.5, tail: 2.2, flash: 0.8, loud: 0.5 });
      else if (words.length) this.cue(bar, 0, 0, () => {
        const w = words.shift();
        if (!w) return;
        const at = this.sky(x, 0.46, 250);
        // (twice, or one can't read it in front of the northern light)
        for (let k = 0; k < 2; k++) this.fw.burst(at, { text: w, textScale: 44, hold: 2.0, colors: INK, calm: true, loud: k ? 0 : 0.5, flash: 0.4, seat: this.eye });
      });
    }
    // ── and now … ──
    this.cue(22, 0, 0, () => {
      this.auroraTo = 0.25;
      this.cityTo = 0;
    }, true);
    // one small rocket. That was all the money there was left
    this.cue(22, 1, 0, () => {
      this.c.sound('whistle', 0.35, 1.5);
      const to = this.sky(-0.2, 0.3, 160);
      this.fw.comet(this.c.tube(), to, { flight: 1.9, thick: 0.4, loud: 0.3 });
      this.fw.later(1.95, () => {
        this.c.sound('plop', 0.8, 1.2);
        this.fw.emit(to, { count: 7, speed: 7, size: 1.1, colors: ['#ffd98a'], life: 0.9, grav: 0.8 });
        this.c.look(to, 1);
      });
    });
    this.cue(23, 1.6, 0, () => this.c.sound('raspberry', 0.4, 1.3));
  }

  private everything(): void {
    const { show } = this.c;
    this.cue(23, 3.2, 0, () => show.audio.setIntensity(1, 0), true);
    this.cue(24, 0, 0, () => {
      this.auroraTo = 0.3;
      this.cityTo = 1;
      this.c.sound('cheer', 0.6);
    }, true);
    const shapes: BurstShape[] = ['peony', 'chrys', 'dahlia', 'crossette', 'palm', 'peony', 'brocade', 'saturn', 'ring', 'chrys', 'crackle', 'spiral'];
    const colors = [['#ff3b3b', '#ffd23f'], ['#3ddcff', '#ffffff'], ['#ff4dd2', '#a66bff'], ['#4ce0a0', '#ffd23f'], ['#ffb347', '#fff2a8'], ['#7df9ff', '#ff4dd2']];
    let n = 0;
    const any = (bar: number, beat: number, size: number, o: LaunchOpts = {}) => {
      const x = [-0.78, 0.5, -0.3, 0.85, -0.55, 0.62, -0.08, 0.36, -0.9, 0.74][n % 10] + rand(-0.06, 0.06);
      const y = [0.42, 0.55, 0.2, 0.3, 0.62, 0.12, 0.5, 0.36, 0.1, 0.66][(n * 3) % 10] + rand(-0.05, 0.05);
      this.shell(bar, beat, x, y, { shape: shapes[n % shapes.length], colors: colors[(n * 5) % colors.length], size: size * rand(0.85, 1.15), flight: rand(0.95, 1.35), loud: n % 2 ? 0.4 : 0.8, plenty: bar < 26 ? 0.85 : 0.6, ...o });
      n++;
    };
    for (let b = 24; b < 30; b++) {
      const more = b < 26 ? 2 : b < 28 ? 3 : 4;
      for (let q = 0; q < 4; q++) for (let j = 0; j < more; j++) any(b, q + j / more, j ? 2 : 3);
      if (b % 2 === 0) {
        this.fan(b, 0, -0.6, 7, 40, 62);
        this.fan(b, 0, 0.66, 7, 40, 62);
        this.volley(b, 0, 7, 17, 32, '#ffe2a0');
      } else {
        this.sweep(b, 0, 4, 16, b % 4 === 1 ? 1 : -1, 12);
        this.mines(b, 0, [-0.92, -0.7, -0.45, 0.42, 0.7, 0.92], ['#ffd98a', '#ff9a3c', '#ffffff'], 1.15);
        this.mines(b, 2, [-0.8, -0.55, 0.55, 0.8], ['#ff8ad0', '#ffffff'], 1.15);
      }
      this.volley(b, 2, 5, 11, 27, b % 2 ? '#ff9ad8' : '#8fe0ff');
    }
    // a wall of gold, from the middle and outwards
    for (let i = 0; i < 6; i++) this.pair(30, i * 0.5, 0.16 + i * 0.155, 0.5 - i * 0.05, { shape: i % 2 ? 'crackle' : 'chrys', colors: GOLD, size: 2.6, flight: 1, loud: 0.8, flash: 0.35, plenty: 0.6 });
    this.cue(29, 3, 0, () => this.c.sound('riser', 0.8), true);
    // the biggest of them all comes last
    this.cue(31, 0, 1.75, () => {
      const mouth = this.c.tube();
      this.c.sound('boom', 1, 0.7);
      const to = this.sky(-0.14, 0.4, 265);
      this.fw.comet(mouth, to, { flight: 1.75, thick: 3.2 });
    }, true);
    this.cue(31, 0, 0, () => {
      const at = this.sky(-0.14, 0.4, 265);
      this.fw.burst(at, { shape: 'brocade', size: 7.4, colors: GOLD, flash: 2.4 });
      this.fw.burst(at, { shape: 'chrys', size: 5, colors: ['#ff4dd2', '#3ddcff', '#ffd23f'], loud: 0.2 });
      this.fw.burst(at, { shape: 'ring', size: 9, colors: ['#ffffff'], loud: 0 });
      this.c.look(at, 8);
      this.c.show.audio.play('giant', { vol: 1 });
      this.c.show.audio.play('cymbal', { vol: 0.8 });
      this.c.sound('cheer', 1);
      this.auroraTo = 0.5;
      this.cityTo = 0;
    }, true);
    // … and it hangs there for a long time
    for (let i = 0; i < 9; i++) this.shell(31, 1.5 + i * 0.22, -0.96 + i * 0.24, 0.52 + 0.14 * Math.sin(i * 2.1), { shape: 'willow', size: 3.8, flight: 1.4, loud: i % 3 ? 0 : 0.5, flash: 0.4, tail: 0.8, plenty: 0.42 });
    this.cue(31, 3.4, 0, () => {
      const at = this.sky(0, 0.34, 235);
      for (let k = 0; k < 2; k++) this.fw.burst(at, { text: T.words[0], textScale: 30, hold: 4.6, colors: INK, calm: true, loud: k ? 0 : 0.5, flash: 0.5, seat: this.eye });
    });
  }

  // ───────────────────────────── every frame ─────────────────────────────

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
    this.cityTo = 0;
    this.auroraTo = 0.75;
  }
}
