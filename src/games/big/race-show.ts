import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { LOEB, LOEB_TEKST } from '../../content/spil/loeb.ts';
import type { Motor, SfxName } from '../../engine/audio.ts';
import type { Stat } from '../../engine/state.ts';
import { pick } from '../../engine/util.ts';
import type { ArcadeView } from '../arcade/view.ts';
import type { Particles } from '../race/fx.ts';
import type { Chase } from './race-cam.ts';
import { SIZE, fireColor, type Cart, type Monster } from './race-drive.ts';
import type { Goods } from './race-goods.ts';
import type { RaceHud } from './race-hud.ts';
import type { Road } from './race-road.ts';
import { TOP, type Blow, type Kart, type RaceEvent } from './race-rules.ts';
import type { Race } from './race-sim.ts';
import type { RaceWorld, Track } from './race-track.ts';
import { LAMPS, type Fairy } from './race-string.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What one sees, hears and feels when something happens. The logic tells
//  (race-sim.ts); this gives it sparks, sounds, a jolt in the controller, a
//  shake of one's own picture – and now and then a remark from Kurt.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp } = THREE.MathUtils;
const T = LOEB_TEKST;
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const up = new THREE.Vector3(0, 1, 0);

/** Everything the effects may play on. */
export interface Booth {
  race: Race;
  track: Track;
  world: RaceWorld;
  carts: readonly Cart[];
  chases: readonly Chase[];
  monsters: Record<TeamId, Monster>;
  fairies: Record<TeamId, Fairy>;
  goods: Goods;
  road: Road;
  hud: RaceHud;
  view: ArcadeView;
  glow: Particles;
  bits: Particles;
  smoke: Particles;
  sound(name: SfxName, o?: { vol?: number; pitch?: number; delay?: number }): void;
  comment(text: string, force?: boolean): void;
  message(text: string, cls: 'warn' | 'good' | 'info' | '', secs: number, small?: string): void;
  boom(at: THREE.Vector3, o: { size?: number; color?: string; bits?: number; life?: number; quiet?: boolean }): void;
  rumble(k: Kart, strong: number, weak: number, ms: number): void;
  count(k: Kart, stat: Stat, n?: number): void;
  /** Hasn't happened before this evening. */
  first(key: string): boolean;
  /** The bottle goes off. */
  pop(): void;
  motor(pan: number): Motor | null;
}

/** What the tyres throw up, and the colour of the tracks they leave. */
const GROUND: Record<RaceWorld, { dust: string[]; edge: string[]; skid: string; skidA: number; track: string; trackA: number }> = {
  slik: { dust: ['#d9b48f', '#b98660', '#f0d9bd'], edge: ['#ffffff', '#ffd9ea', '#fbeef2'], skid: '#24100a', skidA: 0.62, track: '#2f170d', trackA: 0 },
  hav: { dust: ['#f0d6a4', '#e4c186', '#fbe9c8'], edge: ['#f6dfb0', '#e9c98f', '#fff1d0'], skid: '#6b4a24', skidA: 0.6, track: '#8a6538', trackA: 0.2 },
  skov: { dust: ['#ffffff', '#dfe9ff', '#c4d6ff'], edge: ['#ffffff', '#e6efff', '#cfdfff'], skid: '#4c6aa8', skidA: 0.6, track: '#6f8cc4', trackA: 0.3 },
};
/** Sparks of a drift: none yet, blue, orange, pink. */
const SPARKS = [['#fff4d0', '#ffd27a'], ['#4fc3ff', '#c4f0ff', '#2a8bff'], ['#ff9a1f', '#ffe08a', '#ff6a00'], ['#ff5ad0', '#ffd0f4', '#b05cff']] as const;
const PARTY = ['#ff4d6d', '#ffd23f', '#3ddcff', '#7dff6a', '#c77dff', '#ff9e3d', '#ffffff'];
const GOLD = ['#ffd23f', '#fff3c4', '#ffb01f'];
const RAINBOW = ['#ff3b4e', '#ff9b2e', '#ffe13d', '#4fd86a', '#3da9ff', '#a45cff'];
const SNOW = ['#ffffff', '#e6efff', '#cfe0ff'];
const JELLY = ['#ff2a3a', '#ff6a70', '#c40f20'];

/** Something that is thrown up a certain number of times per second, however fast the pictures come. */
class Drip {
  private at = 0;
  take(rate: number, dt: number): number {
    this.at += rate * dt;
    const n = Math.floor(this.at);
    this.at -= n;
    return Math.min(n, 5);
  }
}

export class RaceShow {
  private readonly motors: (Motor | null)[] = [];
  private readonly drips: { sparks: Drip; dust: Drip; fire: Drip; bits: Drip }[];
  private readonly prints: { s: number; lat: number }[][];
  private readonly bows: { s: number; lat: number }[];
  private readonly said = new Set<string>();
  /** Seconds until Kurt may talk about who's in front again. */
  private leadT = 25;
  private lead: TeamId | null = null;
  private quietT = 0;
  private readonly corkDrip = new Drip();
  private readonly ballDrip = new Drip();
  private t = 0;
  /** Seconds since each player last heard a sound of this kind. */
  private readonly heard = new Map<string, number>();

  constructor(private readonly b: Booth) {
    this.drips = b.carts.map(() => ({ sparks: new Drip(), dust: new Drip(), fire: new Drip(), bits: new Drip() }));
    this.prints = b.carts.map(() => [{ s: NaN, lat: 0 }, { s: NaN, lat: 0 }]);
    this.bows = b.carts.map(() => ({ s: NaN, lat: 0 }));
    for (const c of b.carts) this.motors.push(b.motor((c.kart.team === 'kids' ? -0.55 : 0.55) + (c.kart.slot ? 0.15 : -0.15)));
    for (const t of ['kids', 'adults'] as const) if (b.fairies[t]) b.fairies[t].onLamp = (n) => this.b.sound('bell', { vol: 0.16, pitch: 0.8 + n * 1.1 });
    b.goods.onCork = (p) => {
      const n = this.corkDrip.take(90, this.dt);
      if (n) this.b.glow.emit(v0.copy(p).addScaledVector(up, -0.1), { count: n, jitter: 0.25, spread: 1.2, colors: ['#ffe9a8', '#ffffff', '#ffc94d'], size: [0.16, 0.42], life: [0.3, 0.7], gravity: 3, drag: 2 });
    };
    b.goods.onBall = (p, r) => {
      const n = this.ballDrip.take(40, this.dt);
      if (n) this.b.smoke.emit(v0.copy(p).addScaledVector(up, -r * 0.8), { count: n, jitter: r * 0.6, vel: v1.set(0, 2.2, 0), spread: 2, colors: SNOW, size: [0.7, 1.5], life: [0.4, 0.8], grow: 2, drag: 2 });
    };
  }
  private dt = 0;

  /** Not the same sound twenty times a second. */
  private once(key: string, gap: number): boolean {
    if (this.t - (this.heard.get(key) ?? -99) < gap) return false;
    this.heard.set(key, this.t);
    return true;
  }

  /** Kurt says each line at most once in a race. `loud`: he interrupts himself. */
  private say(key: keyof typeof LOEB, loud = false): void {
    if (this.said.has(key)) return;
    if (!loud && this.quietT > 0) return;
    this.said.add(key);
    this.quietT = 5;
    this.b.comment(LOEB[key], loud);
  }

  /** The player's own picture. */
  private fx(k: Kart) {
    return this.b.view.own[k.index];
  }
  private jolt(k: Kart, n: number): void {
    const c = this.b.chases[k.index];
    c.jolt = Math.max(c.jolt, n);
  }
  /** Everybody near a place feels it. */
  private near(at: THREE.Vector3, r: number, n: number): void {
    for (const c of this.b.carts) {
      const d = c.kart.pos.distanceTo(at);
      if (d < r) this.jolt(c.kart, n * (1 - d / r));
    }
  }

  // ───────────────────────────── something happened ─────────────────────────────

  tell(e: RaceEvent): void {
    const { b } = this;
    const { carts } = b;
    switch (e.t) {
      case 'hop':
        carts[e.k.index].hopped();
        b.sound('svup', { vol: 0.22, pitch: 1.25 });
        break;
      case 'drift':
        if (this.once(`drift${e.k.index}`, 0.3)) b.sound('squeak', { vol: 0.14, pitch: 0.55 + Math.random() * 0.1 });
        b.rumble(e.k, 0, 0.25, 120);
        break;
      case 'tier': {
        b.sound('zap', { vol: 0.16 + e.n * 0.05, pitch: 0.9 + e.n * 0.3 });
        b.rumble(e.k, 0.15 * e.n, 0.35, 110);
        for (const side of [1, -1] as const) b.glow.emit(carts[e.k.index].tyre(side, v0), { count: 12, spread: 3.4, vel: v1.set(0, 2.4, 0), colors: [...SPARKS[e.n]], size: [0.14, 0.34], life: [0.2, 0.5], gravity: 9 });
        break;
      }
      case 'boost':
        this.boost(e.k, e.why, e.secs);
        break;
      case 'jump':
        b.sound('swoosh-up', { vol: 0.3, pitch: 1.2 });
        break;
      case 'spurt':
        // the front one runs for home, to help from there
        this.boost(e.k, 'spurt', 1);
        b.sound('launch', { vol: 0.4, pitch: 1.4 });
        b.hud.word(e.k.index, T.spurt, 'good', 1.4);
        carts[e.k.index].glad(1.2);
        break;
      case 'trick':
        carts[e.k.index].tricked();
        b.sound('perfect', { vol: 0.4, pitch: 1.1 });
        b.hud.word(e.k.index, T.trick, 'good', 0.8);
        carts[e.k.index].top(v0);
        b.glow.emit(v0, { count: 22, spread: 4, colors: [...GOLD, '#ff5ad0', '#4fc3ff'], size: [0.2, 0.5], life: [0.4, 0.9], drag: 1.5 });
        break;
      case 'land': {
        const c = carts[e.k.index];
        c.landed(e.v);
        if (e.v > 5) {
          b.sound('thud', { vol: clamp(e.v * 0.035, 0.12, 0.6), pitch: 1.15 });
          this.puff(e.k, Math.round(clamp(e.v, 4, 14)), 2.6);
          if (e.v > 7.5) this.jolt(e.k, clamp(e.v * 0.05, 0, 0.6));
          b.rumble(e.k, clamp(e.v * 0.05, 0, 0.8), 0.2, 110);
        }
        break;
      }
      case 'wall': {
        const c = carts[e.k.index];
        c.bumped(-e.side, e.v);
        if (this.once(`wall${e.k.index}`, 0.25)) b.sound(b.world === 'slik' ? 'boing' : 'bump', { vol: clamp(e.v * 0.05, 0.1, 0.5), pitch: 0.9 + Math.random() * 0.2 });
        this.jolt(e.k, clamp(e.v * 0.06, 0.1, 0.7));
        b.rumble(e.k, 0.5, 0.4, 130);
        b.track.point(b.track.wrap(e.k.dist), e.k.lat + e.side * 0.9, 0.7, v0);
        v0.y = e.k.pos.y + 0.7;
        b.smoke.emit(v0, { count: 7, jitter: 0.4, spread: 2.2, vel: v1.set(0, 1.5, 0), colors: GROUND[b.world].edge, size: [0.5, 1], life: [0.35, 0.7], grow: 2 });
        if (e.v > 5) b.count(e.k, 'crashes');
        break;
      }
      case 'bump': {
        const s = Math.sign(e.a.lat - e.b.lat) || 1;
        carts[e.a.index].bumped(s, e.v);
        carts[e.b.index].bumped(-s, e.v);
        b.sound('bump', { vol: clamp(0.2 + e.v * 0.06, 0.2, 0.7), pitch: 1.1 + Math.random() * 0.2 });
        v0.lerpVectors(e.a.pos, e.b.pos, 0.5).y += 0.8;
        b.glow.emit(v0, { count: 10, spread: 4, colors: GOLD, size: [0.15, 0.35], life: [0.15, 0.4], gravity: 9 });
        for (const k of [e.a, e.b]) {
          b.rumble(k, 0.5, 0.6, 140);
          this.jolt(k, 0.22);
          b.count(k, 'bumps');
        }
        break;
      }
      case 'gift': {
        b.track.point(b.track.at(b.track.def.gifts[e.row]), e.k.lat, 1.1, v0);
        b.sound('crunch', { vol: 0.45, pitch: 1.3 });
        b.sound('pop', { vol: 0.35, pitch: 0.9 });
        v1.set(Math.sin(e.k.yaw) * e.k.v * 0.6, 4, Math.cos(e.k.yaw) * e.k.v * 0.6);
        b.bits.emit(v0, { count: 34, jitter: 0.6, vel: v1, spread: 5, colors: PARTY, size: [0.14, 0.3], life: [0.5, 1.3], gravity: 11, drag: 1.2 });
        b.rumble(e.k, 0.1, 0.5, 120);
        break;
      }
      case 'pass':
        b.goods.pass(carts[e.from.index], carts[e.to.index]);
        b.sound('whoosh', { vol: 0.4, pitch: 1.4 });
        b.sound('cluck', { vol: 0.25, pitch: 1.3, delay: 0.1 });
        this.say('post');
        break;
      case 'item':
        b.sound('coin', { vol: 0.3, pitch: 1.1 });
        b.rumble(e.k, 0, 0.4, 80);
        break;
      case 'sweet':
        b.sound('sparkle', { vol: 0.25 });
        break;
      case 'dodge':
        b.hud.word(e.k.index, T.undveg, 'good', 0.8);
        carts[e.k.index].glad(0.9);
        b.sound('perfect', { vol: 0.4 });
        b.count(e.k, 'saves');
        break;
      case 'block':
        carts[e.k.index].root.getWorldPosition(v0).y += 1;
        b.sound('sparkle', { vol: 0.6 });
        b.sound('slap', { vol: 0.4, pitch: 1.3 });
        b.bits.emit(v0, { count: 60, jitter: 1.4, spread: 7, vel: v1.set(0, 3, 0), colors: [CONFIG.teams[e.k.team].color, '#ffffff', '#ffe08a'], size: [0.12, 0.3], life: [0.6, 1.3], gravity: 7, drag: 1.6 });
        b.count(e.k, 'saves');
        break;
      case 'use':
        this.use(e.k, e.item);
        break;
      case 'cream':
        b.hud.splash(e.to.index);
        b.hud.word(e.to.index, T.vrik, 'bad', 2);
        b.sound('splat', { vol: 0.8, pitch: 0.9 });
        carts[e.to.index].scared(1);
        b.rumble(e.to, 0.5, 0.5, 300);
        b.count(e.from, 'hits');
        b.count(e.to, 'taken');
        this.say('floede');
        break;
      case 'gone':
        if (e.what === 'cork' && !e.hit) b.sound('pop', { vol: 0.2, pitch: 0.7 });
        break;
      case 'bang': {
        b.track.point(b.track.wrap(e.bomb.dist), e.bomb.lat, 0.4, v0);
        const at = v0.clone();
        b.boom(at, { size: 1.5, color: '#ffc23d' });
        b.bits.emit(at, { count: 130, jitter: 0.8, spread: 10, vel: v1.set(0, 11, 0), colors: PARTY, size: [0.16, 0.36], life: [1.2, 2.6], gravity: 9, drag: 1.1 });
        b.sound('tada', { vol: 0.25, pitch: 1.3 });
        this.near(at, 26, 0.8);
        b.road.marks.blot(e.bomb.dist, e.bomb.lat, 2.6, '#20120c', 0.55);
        break;
      }
      case 'hit':
        this.hit(e.k, e.how, e.by);
        break;
      case 'link':
        b.sound('bell', { vol: 0.35, pitch: 0.7 });
        for (const k of b.race.team(e.team)) {
          b.rumble(k, 0, 0.35, 160);
          carts[k.index].glad(0.6);
        }
        this.say('lys');
        break;
      case 'sling': {
        b.fairies[e.team].sling();
        b.sound('launch', { vol: 0.5, pitch: 1.25 });
        b.sound('sparkle', { vol: 0.6 });
        b.sound('whip', { vol: 0.5, pitch: 0.9 });
        b.hud.word(e.rear.index, T.slyng, 'good', 1.1);
        for (const k of [e.rear, e.front]) {
          carts[k.index].glad(1.2);
          b.rumble(k, 0.7, 0.8, 380);
          b.count(k, 'boosts');
          carts[k.index].root.getWorldPosition(v0).y += 1;
          b.glow.emit(v0, { count: 40, jitter: 1, spread: 6, colors: [...LAMPS], size: [0.25, 0.6], life: [0.4, 1], drag: 1.4 });
        }
        this.say(pick(['slyng1', 'slyng2', 'slyng3'] as const));
        break;
      }
      case 'snap':
        b.fairies[e.team].snap();
        if (e.who) {
          b.sound('whip', { vol: 0.6, pitch: 0.7 });
          b.sound('shatter', { vol: 0.3, pitch: 1.4 });
        }
        break;
      case 'giant':
        this.giant(e.team, e.phase);
        break;
      case 'stomp': {
        const at = e.k.pos.clone();
        b.monsters[e.team].bump(7);
        b.sound('boom', { vol: 0.7, pitch: 0.55 });
        b.sound('thud', { vol: 1, pitch: 0.5 });
        this.near(at, 34, 1.1);
        this.ring(at, 5);
        for (const k of b.race.team(e.team)) b.rumble(k, 1, 0.6, 260);
        break;
      }
      case 'jelly':
        b.sound('boing', { vol: 0.7, pitch: 0.8 + Math.random() * 0.2 });
        b.sound('squish', { vol: 0.5 });
        carts[e.k.index].hopped();
        carts[e.k.index].glad(0.9);
        b.bits.emit(v0.copy(e.k.pos), { count: 20, jitter: 0.8, spread: 4, vel: v1.set(0, 6, 0), colors: JELLY, size: [0.16, 0.36], life: [0.4, 0.9], gravity: 14 });
        break;
      case 'wet':
        b.sound('splash', { vol: 0.6, pitch: 1.1 });
        b.bits.emit(v0.copy(e.k.pos), { count: 26, jitter: 1, spread: 4, vel: v1.set(0, 6, 0), colors: ['#c9f1ff', '#ffffff', '#7fd0e6'], size: [0.12, 0.28], life: [0.4, 0.8], gravity: 14 });
        break;
      case 'loaded':
        b.sound('svup', { vol: 0.9, pitch: 0.6 });
        b.sound('drumroll', { vol: 0.5, pitch: 1.3 });
        carts[e.k.index].scared(0.9);
        b.rumble(e.k, 0.4, 0.8, 560);
        break;
      case 'lap':
        // (the gate and the top of the screen say which one; here it's just a hooray)
        b.sound('bell', { vol: 0.5, pitch: 1.2 });
        b.rumble(e.k, 0.2, 0.4, 120);
        carts[e.k.index].glad(0.8);
        for (const x of [-6.6, 6.6]) b.bits.emit(b.track.point(0.8, x, 2.6, v0), { count: 34, jitter: 0.5, spread: 4.5, vel: v1.set(Math.sin(e.k.yaw) * 7, 5, Math.cos(e.k.yaw) * 7), colors: [CONFIG.teams[e.k.team].color, '#ffffff', '#ffd23f'], size: [0.16, 0.34], life: [0.7, 1.6], gravity: 9, drag: 1.2 });
        break;
      case 'ball':
        b.sound('roll', { vol: 0.9, pitch: 0.6 });
        break;
      case 'burst': {
        b.track.point(b.track.wrap(e.ball.dist), e.ball.lat, e.ball.r, v0);
        b.sound('crunch', { vol: 0.8, pitch: 0.7 });
        b.smoke.emit(v0, { count: 34, jitter: e.ball.r, spread: 6, vel: v1.set(0, 3, 0), colors: SNOW, size: [1, 2.4], life: [0.6, 1.4], grow: 2, drag: 2 });
        b.bits.emit(v0, { count: 40, jitter: e.ball.r, spread: 9, vel: v1.set(0, 5, 0), colors: SNOW, size: [0.2, 0.5], life: [0.6, 1.2], gravity: 14 });
        break;
      }
      case 'shoot':
        b.sound(b.world === 'skov' ? 'whoosh' : 'pop', { vol: 0.4, pitch: 1.2 });
        b.rumble(e.k, 0.3, 0.3, 90);
        break;
      case 'splash': {
        b.track.point(b.track.wrap(e.shot.dist), e.shot.lat, 0.3, v0);
        const colors = b.world === 'skov' ? SNOW : ['#ffe9a8', '#ffffff', '#ffd23f'];
        b.bits.emit(v0, { count: 22, jitter: 0.4, spread: 5, vel: v1.set(0, 5, 0), colors, size: [0.14, 0.32], life: [0.4, 0.9], gravity: 14 });
        b.smoke.emit(v0, { count: 5, jitter: 0.4, spread: 2, colors, size: [0.7, 1.3], life: [0.3, 0.6], grow: 2 });
        b.sound('splat', { vol: 0.35, pitch: 1.3 });
        break;
      }
      case 'unstick':
        this.puff(e.k, 8, 2);
        break;
      default:
        break;
    }
  }

  private boost(k: Kart, why: string, secs: number): void {
    const { b } = this;
    const c = b.carts[k.index];
    if (this.once(`boost${k.index}`, 0.12)) {
      c.kicked(clamp(secs, 0.5, 1.4));
      b.sound('whoosh', { vol: 0.28 + secs * 0.12, pitch: 0.95 + Math.random() * 0.25 });
      b.rumble(k, 0.35, 0.5, 120 + secs * 110);
    }
    const tier = why === 'drift' ? SPARKS[clamp(k.tier, 1, 3)] : null;
    fireColor(c, tier ? tier[0] : why === 'slik' ? '#ff5ad0' : '#ff5a1a', tier ? tier[1] : '#ffe9a0');
    for (let i = 0; i < c.model.exhaust.length; i++) b.glow.emit(c.pipe(i, v0), { count: 7, spread: 2.6, vel: v1.set(-Math.sin(k.yaw) * 5, 1, -Math.cos(k.yaw) * 5), colors: tier ? [...tier] : ['#ffb03a', '#ff6a1a', '#ffe9a0'], size: [0.25, 0.6], life: [0.2, 0.5], drag: 1 });
    this.puff(k, 5, 2);
    if (why === 'pad') b.sound('perfect', { vol: 0.16, pitch: 1.4 });
    if (why === 'raket') {
      b.sound('launch', { vol: 0.5, pitch: 1.3 });
      this.say('raket');
    }
    if (why === 'start') {
      b.hud.word(k.index, T.turbo_start, 'good', 1.2);
      c.glad(1.2);
      this.say('start_god');
    }
    if (why === 'makker') {
      b.sound('perfect', { vol: 0.5, pitch: 1.2 });
      c.glad(0.8);
      const m = b.race.mate(k);
      if (m) {
        b.count(m, 'boosts');
        b.goods.pass(b.carts[m.index], c);
      }
    }
    if (why === 'kanon') {
      b.pop();
      b.sound('boom', { vol: 0.8, pitch: 0.9 });
      b.sound('pop', { vol: 1.2, pitch: 0.5 });
      b.track.cannon().mouth.toArray().forEach((q, i) => v0.setComponent(i, q));
      const { aim } = b.track.cannon();
      b.smoke.emit(v0, { count: 26, jitter: 0.9, spread: 3.4, vel: v1.copy(aim).multiplyScalar(13), colors: ['#fff6da', '#ffffff', '#ffe7a8'], size: [0.8, 1.8], life: [0.5, 1.2], grow: 2.4, drag: 1.8 });
      b.glow.emit(v0, { count: 80, jitter: 0.7, spread: 5, vel: v1.copy(aim).multiplyScalar(16), colors: ['#ffe9a8', '#ffffff', '#ffc94d'], size: [0.15, 0.45], life: [0.6, 1.5], gravity: 6, drag: 0.8 });
      this.jolt(k, 1);
      this.near(v0, 30, 0.5);
      this.say('flaske_ud', true);
    }
    if (why === 'drift' || why === 'pad' || why === 'raket' || why === 'ramp') b.count(k, 'boosts');
  }

  private use(k: Kart, item: string): void {
    const { b } = this;
    if (item === 'prop') {
      b.sound('pop', { vol: 0.9, pitch: 0.8 });
      b.sound('swoosh-up', { vol: 0.3, pitch: 1.4 });
      this.say('prop');
    } else if (item === 'bonbon') b.sound('svup', { vol: 0.5, pitch: 0.8 });
    else if (item === 'stjerne') {
      b.sound('sparkle', { vol: 0.8 });
      b.sound('tada', { vol: 0.35, pitch: 1.2 });
      b.carts[k.index].glad(1.5);
      b.carts[k.index].fig.mood('star', 6);
      this.say('stjerne');
    } else if (item === 'floede') b.sound('squish', { vol: 0.8, pitch: 0.8 });
    else if (item === 'skjold') {
      b.sound('sparkle', { vol: 0.6, pitch: 0.8 });
      b.sound('bell', { vol: 0.3, pitch: 1.3 });
      this.say('skjold');
    } else if (item === 'bombe') {
      b.sound('launch', { vol: 0.5, pitch: 0.8 });
      this.say('bombe');
    }
    b.rumble(k, 0.4, 0.4, 130);
  }

  private hit(k: Kart, how: Blow, by: Kart | null): void {
    const { b } = this;
    const c = b.carts[k.index];
    c.hit(how);
    c.root.getWorldPosition(v0).y += 1;
    const f = this.fx(k);
    f.chroma = Math.max(f.chroma, 0.9);
    this.jolt(k, 0.9);
    b.rumble(k, 1, 0.8, 380);
    b.count(k, 'taken');
    if (by) this.scored(how, by);
    b.glow.emit(v0, { count: 26, spread: 7, colors: GOLD, size: [0.2, 0.5], life: [0.25, 0.7], drag: 2 });
    this.puff(k, 9, 3);
    switch (how) {
      case 'prop':
        b.sound('bump', { vol: 1, pitch: 0.7 });
        b.sound('pop', { vol: 0.9, pitch: 0.6 });
        b.bits.emit(v0, { count: 30, spread: 6, vel: v1.set(0, 5, 0), colors: ['#ffe9a8', '#ffffff', '#ffc94d'], size: [0.12, 0.3], life: [0.5, 1], gravity: 11 });
        break;
      case 'bonbon':
        b.sound('boom', { vol: 0.6, pitch: 1.5 });
        b.bits.emit(v0, { count: 90, jitter: 0.6, spread: 8, vel: v1.set(0, 8, 0), colors: PARTY, size: [0.16, 0.36], life: [0.8, 1.9], gravity: 9, drag: 1.2 });
        this.say('bonbon');
        break;
      case 'kaede':
        b.sound('squeak', { vol: 0.6, pitch: 0.8 });
        b.glow.emit(v0, { count: 40, jitter: 1, spread: 5, colors: [...LAMPS], size: [0.25, 0.55], life: [0.4, 1.1] });
        this.say(this.said.has('snubl1') ? 'snubl2' : 'snubl1');
        break;
      case 'flad':
        b.sound('squish', { vol: 1, pitch: 0.7 });
        b.sound('splat', { vol: 0.8, pitch: 0.7 });
        b.count(k, 'flat');
        this.say(this.said.has('flad1') ? 'flad2' : 'flad1');
        break;
      case 'arm':
        b.sound('slap', { vol: 1, pitch: 0.7 });
        b.sound('splash', { vol: 0.7 });
        b.count(k, 'flat');
        break;
      case 'sne':
        b.sound('crunch', { vol: 1, pitch: 0.8 });
        b.smoke.emit(v0, { count: 14, jitter: 1, spread: 3, colors: SNOW, size: [0.8, 1.8], life: [0.5, 1], grow: 2 });
        break;
      case 'skud':
        b.sound('splat', { vol: 0.6 });
        break;
      case 'stjerne':
        b.sound('zap', { vol: 0.6 });
        b.sound('bump', { vol: 0.8 });
        break;
      case 'tramp':
      case 'viggo':
      case 'bombe':
        b.sound('boing', { vol: 0.6, pitch: 0.7 });
        break;
    }
    if (how !== 'skud' && k.hits > 2) this.say('uheld');
  }

  /** Whoever hit somebody hears about it in their own picture, even if it happened round the next bend. */
  private scored(how: Blow, by: Kart): void {
    const { b } = this;
    b.count(by, 'hits');
    const together = how === 'flad' || how === 'tramp' || how === 'kaede';
    for (const k of together ? b.race.team(by.team) : [by]) {
      b.hud.word(k.index, how === 'flad' ? T.pandekage : T.traeffer, 'good', 0.9);
      b.rumble(k, 0.35, 0.7, 170);
      b.carts[k.index].glad(0.9);
    }
    b.sound('perfect', { vol: 0.35, pitch: 0.9 });
    if (how === 'flad') b.monsters[by.team].bump(5);
  }

  private giant(team: TeamId, phase: 'call' | 'ride' | 'pop'): void {
    const { b } = this;
    const g = b.race.giants[team];
    const mine = b.race.team(team);
    if (phase === 'call') {
      b.message(T.kaempe, 'good', 1.7, T.kaempe_lille);
      b.sound('gong', { vol: 0.6 });
      b.sound('swoosh-up', { vol: 0.8, pitch: 0.7 });
      for (const k of mine) b.rumble(k, 0.5, 0.7, 700);
      if (g) b.carts[g.rider.index].glad(1.4);
      this.say(b.race.giantCount > 1 ? 'kaempe2' : 'kaempe1', true);
    } else if (phase === 'ride' && g) {
      b.monsters[team].start(b.carts[g.lead.index], b.carts[g.rider.index]);
      const at = g.lead.pos.clone();
      b.sound('boom', { vol: 0.8, pitch: 0.7 });
      b.sound('growl', { vol: 0.8, pitch: 0.8 });
      b.sound('tada', { vol: 0.5, pitch: 0.8 });
      b.view.own[mine[0].index].flash = 0.9;
      b.view.own[mine[0].index].flashColor.set(CONFIG.teams[team].color);
      this.ring(at, 4);
      b.bits.emit(at.setY(at.y + 2), { count: 120, jitter: 1.6, spread: 10, vel: v1.set(0, 7, 0), colors: [CONFIG.teams[team].color, ...PARTY], size: [0.18, 0.4], life: [0.9, 2], gravity: 9, drag: 1.2 });
      this.near(at, 30, 1);
      for (const k of mine) {
        b.rumble(k, 1, 1, 500);
        b.carts[k.index].glad(1.6);
        b.carts[k.index].fig.mood('stern', 8);
      }
    } else if (phase === 'pop') {
      const m = b.monsters[team];
      const at = (m.lead?.kart.pos ?? mine[0].pos).clone();
      m.stop();
      at.y += 1.6;
      b.sound('pop', { vol: 1.2, pitch: 0.5 });
      b.sound('shatter', { vol: 0.4, pitch: 0.8 });
      b.sound('cheer', { vol: 0.4 });
      b.bits.emit(at, { count: 160, jitter: 2, spread: 11, vel: v1.set(0, 8, 0), colors: [CONFIG.teams[team].color, ...PARTY], size: [0.18, 0.42], life: [0.9, 2.2], gravity: 9, drag: 1.2 });
      b.smoke.emit(at, { count: 22, jitter: 2, spread: 5, colors: ['#ffffff', '#f2e9ff'], size: [1.2, 2.4], life: [0.5, 1], grow: 2.2, drag: 2 });
      for (const k of mine) {
        b.rumble(k, 0.8, 0.8, 300);
        b.carts[k.index].glad(1.3);
      }
    }
  }

  /** A ring of dust along the ground. */
  ring(at: THREE.Vector3, r: number, colors = GROUND[this.b.world].dust): void {
    for (let i = 0; i < 26; i++) {
      const a = (i / 26) * Math.PI * 2;
      const q = 5 + Math.random() * 5;
      this.b.smoke.emit(v0.set(at.x + Math.cos(a) * r * 0.5, at.y + 0.3, at.z + Math.sin(a) * r * 0.5), { vel: v1.set(Math.cos(a) * q, 0.8 + Math.random() * 1.6, Math.sin(a) * q), colors, life: [0.6, 1.1], size: [1.1, 2], grow: 2.6, drag: 2.6 });
    }
  }

  /** Dust from under a vehicle. */
  private puff(k: Kart, n: number, v: number): void {
    v0.copy(k.pos).y = k.floor + 0.25;
    this.b.smoke.emit(v0, { count: n, jitter: 0.9, spread: v, vel: v1.set(-Math.sin(k.yaw) * 2, 1, -Math.cos(k.yaw) * 2), colors: GROUND[this.b.world].dust, size: [0.6, 1.3], life: [0.35, 0.8], grow: 2.2, drag: 2 });
  }

  // ───────────────────────────── all the time ─────────────────────────────

  update(dt: number, running: boolean): void {
    this.dt = dt;
    this.t += dt;
    this.quietT = Math.max(0, this.quietT - dt);
    const { b } = this;
    const G = GROUND[b.world];
    for (const c of b.carts) {
      const k = c.kart;
      const i = k.index;
      const d = this.drips[i];
      const speed = clamp(k.v / TOP, 0, 1.6);
      const [sn, cs] = [Math.sin(k.yaw), Math.cos(k.yaw)];
      const hidden = b.race.rides(k) || !c.root.visible;
      const on = k.air <= 0 && !k.fly && !k.job && !hidden && k.racing;
      // ── motors ──
      const m = this.motors[i];
      const rev = running ? speed * 0.85 : 0.18 + 0.14 * Math.max(0, Math.sin(this.t * 5 + i * 1.7));
      m?.set(k.job ? 0 : rev, k.boost > 0 ? 1 : 0, hidden || k.job ? 0 : 0.16);
      // ── his own picture ──
      const f = this.fx(k);
      const giant = b.race.isGiant(k) || b.race.rides(k);
      const zoom = running && k.racing ? (k.boost > 0 ? 0.24 : 0) + (k.fly?.why === 'kanon' && k.fly.hold <= 0 ? 0.35 : 0) + clamp(speed - 1.05, 0, 0.4) * 0.2 : 0;
      f.zoom += (clamp(zoom, 0, 0.5) - f.zoom) * (1 - Math.exp(-dt * (zoom > f.zoom ? 12 : 4)));
      f.wobble += ((k.spin > 0 && k.racing ? 0.3 : 0) - f.wobble) * (1 - Math.exp(-dt * 6));
      const star = k.star > 0 ? Math.min(1, k.star) * (0.5 + 0.12 * Math.sin(this.t * 9)) : 0;
      f.edge += (star - f.edge) * (1 - Math.exp(-dt * 6));
      if (star > 0) f.edgeColor.setHSL((this.t * 0.45) % 1, 1, 0.6);
      if (!on) {
        for (const p of this.prints[i]) p.s = NaN;
        this.bows[i].s = NaN;
        if (k.star > 0 || k.fly) this.sparkle(c, d, dt);
        continue;
      }
      // ── sparks and dust ──
      const rel = k.rel - (c.root.rotation.y - k.yaw);
      const [rc, rq] = [Math.cos(rel), Math.sin(rel)];
      const [az, ax] = c.model.axles[1];
      ([1, -1] as const).forEach((side, n) => {
        // where this wheel touches, along the road and across it (+x in the vehicle's own space is to the left)
        const R = -side * ax * SIZE;
        const F = az * SIZE;
        const s = k.dist + F * rc - R * rq;
        const lat = k.lat + F * rq + R * rc;
        const p = this.prints[i][n];
        const skid = k.drift !== 0 || k.spin > 0 || (k.boost > 0 && k.v < 12);
        const a = giant ? 0.6 : skid ? G.skidA : G.trackA;
        if (a > 0 && !Number.isNaN(p.s) && Math.abs(s - p.s) < 4) b.road.marks.line(p.s, p.lat, s, lat, giant ? 0.75 : skid ? 0.27 : 0.17, skid || giant ? G.skid : G.track, a);
        p.s = s;
        p.lat = lat;
      });
      // whoever holds a star paints a rainbow on the road
      const bow = this.bows[i];
      if (k.star > 0.15 && k.free) {
        const s = k.dist - 0.9;
        if (!Number.isNaN(bow.s) && Math.abs(s - bow.s) < 4) RAINBOW.forEach((color, n) => b.road.marks.line(bow.s, bow.lat + (n - 2.5) * 0.23, s, k.lat + (n - 2.5) * 0.23, 0.17, color, 0.92));
        bow.s = s;
        bow.lat = k.lat;
      } else bow.s = NaN;
      if (k.drift) {
        const n = d.sparks.take(k.tier ? 58 : 26, dt);
        for (let j = 0; j < n; j++) {
          const side = Math.random() < 0.5 ? 1 : -1;
          c.tyre(side, v0);
          v1.set(-sn * 5 + cs * k.drift * 3.4, 2.2 + Math.random() * 2.4, -cs * 5 - sn * k.drift * 3.4);
          b.glow.emit(v0, { count: 1, spread: 1.6, vel: v1, colors: [...SPARKS[k.tier]], size: k.tier ? [0.16, 0.42] : [0.1, 0.22], life: [0.18, 0.46], gravity: 13 });
        }
        const q = d.dust.take(26, dt);
        for (let j = 0; j < q; j++) b.smoke.emit(c.tyre(j % 2 ? 1 : -1, v0), { count: 1, jitter: 0.2, spread: 0.9, vel: v1.set(-sn * 2, 1, -cs * 2), colors: G.dust, size: [0.5, 1], life: [0.35, 0.75], grow: 2.4, drag: 2 });
      } else {
        const rate = k.offRoad ? 44 : k.tangled > 0 ? 6 : (b.world === 'slik' ? 2.5 : 12) * clamp(speed - 0.2, 0, 1);
        const q = d.dust.take(rate, dt);
        for (let j = 0; j < q; j++) b.smoke.emit(c.tyre(Math.random() < 0.5 ? 1 : -1, v0), { count: 1, jitter: 0.25, spread: k.offRoad ? 1.9 : 0.8, vel: v1.set(-sn * 3, k.offRoad ? 2.2 : 0.8, -cs * 3), colors: k.offRoad ? G.edge : G.dust, size: k.offRoad ? [0.55, 1.2] : [0.35, 0.75], life: [0.3, 0.7], grow: 2.4, drag: 2 });
      }
      if (k.offRoad && speed > 0.4 && this.once(`edge${i}`, 0.22)) b.sound(b.world === 'slik' ? 'squish' : 'crunch', { vol: 0.07, pitch: 1.4 + Math.random() * 0.3 });
      // ── a tail of fire ──
      if (k.boost > 0 || k.spurt > 0.2) {
        const n = d.fire.take(k.boost > 0 ? 46 : 24 * k.spurt, dt);
        for (let j = 0; j < n; j++) b.glow.emit(c.pipe(j % c.model.exhaust.length, v0), { count: 1, jitter: 0.12, spread: 1, vel: v1.set(-sn * 3, 0.8, -cs * 3), colors: ['#ff9a2a', '#ffd27a', '#ff5a1a'], size: [0.22, 0.55], life: [0.15, 0.4], drag: 1 });
      } else if (!running) {
        // coughing a little at the start
        const n = d.fire.take(5, dt);
        if (n) b.smoke.emit(c.pipe(Math.floor(Math.random() * c.model.exhaust.length), v0), { count: 1, jitter: 0.05, spread: 0.3, vel: v1.set(-sn * 1.6, 0.9, -cs * 1.6), colors: ['#ffffff', '#e8e2f4'], size: [0.25, 0.5], life: [0.5, 1], grow: 2.6, drag: 1.4 });
      }
      this.sparkle(c, d, dt);
    }
    if (running) this.whoLeads(dt);
  }

  /** Stars round the untouchable, and round the one who sees them. */
  private sparkle(c: Cart, d: { bits: Drip }, dt: number): void {
    const k = c.kart;
    const { b } = this;
    if (k.star > 0) {
      const n = d.bits.take(40, dt);
      if (n) b.glow.emit(v0.copy(k.pos).addScaledVector(up, 1.1), { count: n, jitter: 1.3, spread: 0.8, colors: ['#ffe14d', '#ffffff', '#ff8ae0', '#8ae8ff'], size: [0.2, 0.5], life: [0.4, 0.9], drag: 1 });
    } else if (k.spin > 0 || k.flat > 0) {
      const n = d.bits.take(16, dt);
      if (n) {
        const a = this.t * 9;
        c.top(v0).add(v1.set(Math.cos(a) * 0.7, 0.35, Math.sin(a) * 0.7));
        b.glow.emit(v0, { count: n, colors: GOLD, size: [0.24, 0.42], life: [0.3, 0.55] });
      }
    } else if (k.fly) {
      const n = d.bits.take(50, dt);
      if (n) b.glow.emit(v0.copy(k.pos).addScaledVector(up, 0.8), { count: n, jitter: 0.8, spread: 0.8, colors: k.fly.why === 'melt' ? [CONFIG.teams[k.team].color, '#ffffff'] : ['#ffe9a8', '#ffffff', '#ffc94d'], size: [0.2, 0.6], life: [0.4, 1], drag: 1 });
    }
  }

  /** Kurt keeps an eye on who's in front (by the rule that counts). */
  private whoLeads(dt: number): void {
    this.leadT -= dt;
    const { race } = this.b;
    const now = race.ahead;
    if (this.lead === null) this.lead = now;
    if (now === this.lead) return;
    this.lead = now;
    if (this.leadT > 0) return;
    this.leadT = 30;
    this.say(this.said.has('foering1') ? 'foering2' : 'foering1');
  }

  /** The other lines, by whoever runs the race. */
  line(key: keyof typeof LOEB, loud = false): void {
    this.say(key, loud);
  }

  /** What the bottle is for – unless somebody has found out already. */
  flask(): void {
    if (!this.said.has('flaske_ud')) this.say('flaske', true);
  }

  /** The motors go quiet. */
  hush(): void {
    for (const m of this.motors) m?.stop();
    this.motors.length = 0;
  }

  /** How loud a thing far away is (0–1), for the ones who live here. */
  loud(at: THREE.Vector3): number {
    let d = 1e9;
    for (const c of this.b.carts) d = Math.min(d, c.kart.pos.distanceTo(at));
    return lerp(1, 0.25, clamp(d / 90, 0, 1));
  }
}
