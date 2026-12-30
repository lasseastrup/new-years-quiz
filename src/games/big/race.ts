import '../../styles/big-race.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { LOEB, LOEB_TEKST } from '../../content/spil/loeb.ts';
import type { Why } from '../../engine/album.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { BTN_COLORS } from '../../engine/input.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { ease, el, esc, shuffle } from '../../engine/util.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import type { Shoot, Subject } from '../arcade/paparazzi.ts';
import type { Inset } from '../arcade/view.ts';
import { BigGame } from './big.ts';
import { RaceBot } from './race-bots.ts';
import { Chase, Wind, atTheLine, inFront } from './race-cam.ts';
import { Beams, Cart, Monster, Wheels } from './race-drive.ts';
import { Nightfall, Thrift, dusk } from './race-events.ts';
import { Bottle, StartGate, buildArches, buildTunnel, type Hanging } from './race-gates.ts';
import { Goods } from './race-goods.ts';
import { RaceHud } from './race-hud.ts';
import { photograph } from './race-items.ts';
import { MAKES } from './race-karts.ts';
import { buildRoad, fuse, makeSite, type Road, type Site } from './race-road.ts';
import { buildSide, patch, type Side } from './race-side.ts';
import { RaceShow } from './race-show.ts';
import { JOB, type Kart, type RaceEvent } from './race-rules.ts';
import { Race } from './race-sim.ts';
import { Fairy } from './race-string.ts';
import { toyClock, toyFill, toyGild, toyRim } from './race-toy.ts';
import { TRACKS, Track, type RaceWorld } from './race-track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  RACERLØBET: four vehicles made of furniture, two against two, and one rule:
//  the first team with BOTH vehicles in goal wins.
//
//  race-sim.ts knows what happens, and the other race files know how things
//  look; here they're put together: the way in, the lights at the start, the
//  four cameras, the world that changes from lap to lap, and the finish.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp, lerp } = THREE.MathUtils;
const T = LOEB_TEKST;
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const q0 = new THREE.Quaternion();

/** The light in the edges of the vehicles, from each world's sky. */
const RIM: Record<RaceWorld, [string, number]> = { slik: ['#ffe2f0', 0.35], hav: ['#ffb27a', 0.6], skov: ['#a9c8ff', 0.7] };
/** Light on the vehicles from the camera's side, and their headlamps: by day, and on the last lap. */
const LIGHT: Record<RaceWorld, { fill: [string, number, number]; lamps: [number, number] }> = {
  slik: { fill: ['#fff1e0', 0.03, 0.12], lamps: [0, 2.2] },
  hav: { fill: ['#ffe9d6', 0.05, 0.2], lamps: [0, 3.6] },
  skov: { fill: ['#fff0dc', 0.26, 0.24], lamps: [5.5, 4.5] },
};
/** The one who lives here: seconds from the call to the blow, how wide it hits, and where one stands to look at them. */
const LOCAL: Record<RaceWorld, { secs: number; reach: number; view: [far: number, up: number, look: number, fov: number] }> = {
  slik: { secs: 1.2, reach: 4.4, view: [15, 6, 4.2, 40] },
  hav: { secs: 1.13, reach: 3.6, view: [19, 7, 4.6, 42] },
  skov: { secs: 2.0, reach: 3, view: [19, 6, 6, 42] },
};
/** How long 3 – 2 – 1 takes. */
const COUNT = 0.62;
/** Metres before the goal where the pictures become one, if it's close. */
const FINAL = { at: 21, gap: 13 };

export class RaceGame extends BigGame {
  protected readonly kind = 'race';
  /** (Whoever lives here comes when race-sim.ts says so.) */
  protected visits: number[] = [];

  private track!: Track;
  private site!: Site;
  private road!: Road;
  private side!: Side;
  private gate!: StartGate;
  /** The signs one drives under. */
  private signs: Hanging[] = [];
  private bottle!: Bottle;
  private race!: Race;
  private carts: Cart[] = [];
  private chases: Chase[] = [];
  private wind!: Wind;
  private wheels!: Wheels;
  private beams!: Beams;
  private monsters!: Record<TeamId, Monster>;
  private fairies!: Record<TeamId, Fairy>;
  private goods!: Goods;
  private rhud!: RaceHud;
  private show2!: RaceShow;
  private evening!: Nightfall;
  private thrift!: Thrift;
  private brains: RaceBot[] = [];
  /** A small picture of whoever is about to join in. */
  private peep!: Inset;
  private peepBox!: HTMLElement;
  private peepT = 0;

  // ── the start ──
  /** Seconds since the first red lamp, −1 = not yet. */
  private count = -1;
  private pressed: number[] = [];
  private wasA: boolean[] = [];
  /** 0–1: from the one big picture to everybody's own. */
  private blend = 0;
  private readonly from = { pos: new THREE.Vector3(), quat: new THREE.Quaternion(), fov: 50 };

  // ── the world changes ──
  private duskT = -1;
  private blows: { dist: number; lat: number; t: number; secs: number }[] = [];
  private signT = 0;

  // ── the finish ──
  private final = 0;
  private finalOn = false;
  private photo = false;
  private closed = false;

  protected cameras(perTeam: 1 | 2): 1 | 2 | 4 {
    return perTeam === 2 ? 4 : 2;
  }

  private get place(): RaceWorld {
    return this.worldId === 'hav' || this.worldId === 'skov' ? this.worldId : 'slik';
  }

  protected describe(): ArcadeSpec {
    return {
      title: T.titel,
      icon: '🏎️',
      sub: T.under,
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: T.hjaelp[0] },
        { icon: 'B', text: T.hjaelp[1] },
        { icon: 'A', text: T.hjaelp[2] },
        { icon: '💡', text: T.hjaelp[3] },
      ],
      rules: [LOEB.regel1, LOEB.regel2, LOEB.regel3],
      variant: LOEB[this.place],
      seconds: CONFIG.games.raceSeconds,
    };
  }

  // ═════════════════════════════ the place ═════════════════════════════

  protected build(): void {
    this.view.style.fine = 1.3; // (four small pictures: smaller letters and bricks, when Kurt changes the look)
    const world = this.place;
    const { renderer } = this.show.stage;
    const { scene, pipe } = this.view;
    const track = (this.track = new Track(TRACKS[world]));
    pipe.shadowPerView = true;
    const land = this.makeLand({
      extent: track.def.extent,
      heroes: track.heroes(world),
      tour: track.def.tour(),
      free: (x, z, r) => track.free(x, z, r),
      ground: (x, z, base) => track.ground(x, z, base),
      shadows: 34,
    });
    const site = (this.site = makeSite(world, track, land, 5 + this.row));
    this.road = buildRoad(site, renderer);
    const flat = new Set<THREE.Object3D>(site.parts.flatMap((g) => g.children));
    this.side = buildSide(site);
    this.gate = new StartGate(site, T.start);
    this.signs = buildArches(site, T.skilte[world]);
    buildTunnel(site);
    const c = track.def.cannon;
    const s = track.at(c.at);
    this.bottle = new Bottle(site, T.genvej, patch(track, s - 17, s - 0.5, c.lat - 2.3, c.lat + 2.3, 0.06, 4, 14));
    land.root.add(site.root);
    enableShadows(site.root);

    // ── the race ──
    const laps = Math.max(1, Number(new URLSearchParams(location.search).get('laps')) || CONFIG.games.raceLaps);
    this.race = new Race(track, { world, laps, perTeam: this.perTeam, strikeSecs: LOCAL[world].secs, tell: (e) => this.tell(e) });
    this.brains = this.race.karts.map(() => new RaceBot(Math.random, 0.74 + Math.random() * 0.2));
    toyRim(...RIM[world]);
    const makes = shuffle([...MAKES]);
    // gold and silver mirror what's around them, and in the evening that turns a crown black
    for (const p of this.players)
      p.fig.root.traverse((o) => {
        const m = (o as THREE.Mesh).material as THREE.MeshStandardMaterial | undefined;
        if (m && m.metalness > 0.6) m.metalness = world === 'skov' ? 0.22 : 0.45;
      });
    this.carts = this.race.karts.map((k, i) => new Cart(k, this.players.find((p) => p.index === i)!.fig, makes[i % makes.length]));
    this.wheels = new Wheels(this.carts);
    this.beams = new Beams(this.carts.length);
    this.lights(0);
    this.monsters = { kids: new Monster('kids'), adults: new Monster('adults') };
    this.fairies = { kids: new Fairy(), adults: new Fairy() };
    for (const x of this.carts) scene.add(x.root);
    scene.add(this.wheels.mesh, this.wheels.spots, this.beams.mesh, this.monsters.kids.root, this.monsters.adults.root, this.fairies.kids.root, this.fairies.adults.root);
    this.goods = new Goods(site, this.carts, scene);
    this.chases = this.carts.map(() => new Chase());
    this.wind = new Wind(this.view.cams);
    scene.add(this.wind.mesh);
    this.evening = new Nightfall(land, this.view, world, track.def.extent);
    // (while things still are where the worlds have put them)
    this.findView();
    fuse(site, flat);
    this.thrift = new Thrift(renderer, land, site);
    this.thrift.balls = this.goods.rolling;
    if (world === 'slik' && land.resident) this.leaper = { root: land.resident.root, body: land.resident.root.children[0] };

    // the evening's photographer: a blow has to unfold first, and he mustn't stand in the snow up to his neck
    Object.assign(this.paparazzi.later, { taken: 0.26, flat: 0.32, crashes: 0.16 });
    this.paparazzi.floor = (x, z) => {
      const on = track.locate(x, z, this.pressAt, { s: 0, lat: 0 }, 40);
      return Math.abs(on.lat) < track.wall ? track.deck(on.s, on.lat) : land.heightAt(x, z);
    };

    // ── the picture ──
    this.layer.classList.add('race');
    const label = (p: Player, b: 'A' | 'B') => this.show.input.label(p.team, b, p.slot);
    this.rhud = new RaceHud(
      this.layer,
      this.view,
      track,
      [...this.players].sort((a, b) => a.index - b.index).map((p) => ({ index: p.index, team: p.team, name: p.name, color: p.color, a: label(p, 'A'), b: label(p, 'B'), face: () => this.show.photos.photo(p.member, { crop: 'bust', size: 128 }) })),
      photograph(renderer, scene.environment),
    );
    this.peep = this.view.addInset(18);
    this.peepBox = el('div', 'rc-peep');
    this.layer.appendChild(this.peepBox);
    this.show2 = new RaceShow({
      race: this.race,
      track,
      world,
      carts: this.carts,
      chases: this.chases,
      monsters: this.monsters,
      fairies: this.fairies,
      goods: this.goods,
      road: this.road,
      hud: this.rhud,
      view: this.view,
      glow: this.glow,
      bits: this.bits,
      smoke: this.smoke,
      sound: (n, o) => this.sound(n, o),
      comment: (t, force) => this.comment(t, force),
      message: (t, cls, secs, small) => this.message(t, cls, secs, small && this.show.input.words(small)),
      boom: (at, o) => this.boom(at, o),
      rumble: (k, strong, weak, ms) => {
        const p = this.players.find((x) => x.index === k.index);
        if (p && !p.bot) this.show.input.rumble(p.team, strong, weak, ms, p.slot);
      },
      count: (k, stat, n) => {
        const p = this.players.find((x) => x.index === k.index);
        if (p) this.show.state.count(p.member, stat, n);
      },
      first: (key) => this.show.state.firstTime(`race:${key}`),
      pop: () => this.bottle.pop(),
      motor: (pan) => this.show.audio.motor(pan),
    });

    // from behind the grid, over their heads, to the gate
    const from = track.point(track.wrap(-29), 3.2, 7.4);
    const to = track.point(track.wrap(-2), 0, 2.4);
    this.setHome(from, to, 50);
  }

  /** Before the four pictures: the flight in, and a look at everybody's face. */
  protected async arrive(): Promise<void> {
    this.view.split = 0;
    this.view.solo = 0;
    await super.arrive();
    if (this.phase !== 'ready') return;
    this.view.pipe.dof.amount = 0;
    const cam = this.view.cam;
    this.from.pos.copy(cam.position);
    this.from.quat.copy(cam.quaternion);
    this.from.fov = cam.fov;
    for (const c of this.chases) {
      c.face = 1;
      c.snap();
    }
    this.ownCamera = true;
    this.layer.classList.add('lined');
    this.sound('whoosh', { vol: 0.6 });
    // (they look into their own camera)
    for (const c of this.carts) c.gaze = c.kart.lat > 0 ? -0.6 : 0.6;
    const found = this.findYourself({
      over: (p, out) => this.carts[p.index].top(out),
      glad: (p) => this.found(this.carts[p.index]),
    });
    await this.tl.tween(0.85, (v) => (this.view.split = this.blend = v), ease.inOutCubic);
    this.view.split = this.blend = 1;
    await found;
    for (const p of this.players) this.rhud.word(p.index, esc(T.tryk).replace(/\bA\b/, `<em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(p.team, 'A', p.slot))}</em>`), 'small', COUNT * 3);
    for (const c of this.carts) c.gaze = null;
    this.count = 0;
    void this.tl.tween(1.5, (v) => this.chases.forEach((c) => (c.face = 1 - v)), ease.inOutSine);
  }

  /** "That's me!" */
  private found(c: Cart): void {
    c.glad(2.2);
    c.top(v0);
    this.bits.emit(v0, { count: 46, jitter: 0.5, spread: 3.4, vel: v1.set(0, 3, 0), colors: [CONFIG.teams[c.kart.team].color, '#ffd23f', '#ffffff', '#ff5ad0'], size: [0.08, 0.18], life: [0.9, 1.9], gravity: 6, drag: 1.4 });
  }

  protected begin(): void {
    this.layer.classList.add('go');
    this.gate.light(4);
    this.show.audio.setIntensity(0.62, 0.5);
    for (const c of this.chases) c.face = 0;
    // who pressed at the right moment?
    for (const p of this.players) {
      const k = this.race.karts[p.index];
      const since = p.bot ? (Math.random() < 0.5 ? 0.2 : 9) : this.count - (this.pressed[p.index] ?? -9);
      if (since <= 0.5) this.race.push(k, 'start', 1.15, 1.5);
      else if (!p.bot && this.wasA[p.index]) {
        // it was held down all the time: the motor coughs
        this.rhud.word(p.index, T.for_tidligt, 'bad', 1.2);
        this.sound('choo', { vol: 0.5, pitch: 0.8 });
        this.carts[p.index].hopped();
        this.show2.line('start_skidt');
        this.smoke.emit(this.carts[p.index].pipe(0, v0), { count: 14, jitter: 0.3, spread: 1.6, colors: ['#4a4452', '#8a8494'], size: [0.7, 1.4], life: [0.6, 1.3], grow: 2.4, drag: 2 });
      }
      this.wasA[p.index] = true;
    }
    if (!this.show.state.firstTime('race:known')) this.show2.line('igen');
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected think(p: Player, dt: number): void {
    const k = this.race.karts[p.index];
    this.brains[p.index].think(this.race, k, dt);
    p.move.x = k.stick.x;
    p.move.y = k.stick.y;
    p.a = k.a;
    p.b = k.b;
  }

  protected tick(dt: number): void {
    const { race } = this;
    for (const p of this.players) {
      const k = race.karts[p.index];
      if (!p.bot) {
        k.stick.x = p.move.x;
        k.stick.y = p.move.y;
        k.a = p.a;
        k.b = p.b;
        // a quarter of a second late is still at the right moment
        if (this.played < 0.28 && p.a && this.count - (this.pressed[p.index] ?? -9) > 0.5 && !this.wasA[p.index]) race.push(k, 'start', 1, 1.46);
        if (!p.a) this.wasA[p.index] = false;
      }
      // the last metres are the same for everybody: straight ahead
      if (this.finalOn && !k.job) k.stick.y = 0;
    }
    let left = Math.min(dt, 0.14);
    while (left > 1e-4 && !race.winner) {
      const h = Math.min(left, 1 / 58);
      race.step(h);
      left -= h;
    }
    this.toTheLine();
  }

  protected timeUp(): void {
    if (this.race.winner) return;
    this.message(T.tid, 'warn', 2.4, T.tid_lille);
    this.sound('gong', { vol: 0.8 });
    this.show2.line('tiden', true);
    this.race.timeUp();
  }

  /** The last metres: if it's close, everybody watches the same picture. */
  private toTheLine(): void {
    const { race } = this;
    if (this.finalOn && !race.winner) this.slowmo(0.42, 0.1);
    if (this.finalOn || race.winner || this.perTeam === 1) return;
    const [a, b] = TEAM_IDS.map((t) => race.rear(t));
    const lead = race.reach(a) > race.reach(b) ? a : b;
    const to = race.goal - lead.dist;
    if (to > FINAL.at || to < 4 || !lead.racing || lead.fly || Math.abs(a.dist - b.dist) > FINAL.gap || a.job || b.job) return;
    if (!race.mate(lead)?.finished) return;
    this.finalOn = this.photo = true;
    this.layer.classList.add('final');
    this.show.audio.setIntensity(1, 0.2);
    this.sound('swoosh-up', { vol: 0.8, pitch: 0.6 });
    this.sound('heart', { vol: 1 });
  }

  // ═════════════════════════════ something happens ═════════════════════════════

  private tell(e: RaceEvent): void {
    this.show2.tell(e);
    switch (e.t) {
      case 'world':
        this.newLap(e.lap);
        break;
      case 'strike':
        this.strikes(e.dist, e.lat, e.secs);
        break;
      case 'boost':
        // the arrows it drove over flash
        if (e.why === 'pad') {
          const { track } = this;
          const far = track.def.pads.map(([at, lat]) => Math.abs(track.gap(track.wrap(e.k.dist), track.at(at))) + Math.abs(e.k.lat - lat));
          this.side.pads.hit(far.indexOf(Math.min(...far)));
        }
        break;
      case 'finish': {
        const k = e.k;
        this.sound('tada', { vol: 0.8, pitch: e.place === 1 ? 1 : 1.12 });
        this.track.point(0.5, k.lat, 2, v0);
        for (const x of [-6, 6]) this.bits.emit(this.track.point(1.2, x, 5, v1), { count: 70, jitter: 0.6, spread: 7, vel: new THREE.Vector3(0, 5, 0), colors: [CONFIG.teams[k.team].color, '#ffd23f', '#ffffff', '#ff5ad0'], size: [0.18, 0.4], life: [1, 2.4], gravity: 7, drag: 1.2 });
        this.carts[k.index].glad(2.5);
        break;
      }
      case 'job': {
        const c = this.carts[e.k.index];
        c.aloft = true;
        c.tucked = 0;
        this.rhud.word(e.k.index, T.i_maal, 'good', 1.6);
        // (the first one gets the job explained, and nobody interrupts that)
        if (this.race.karts.filter((k) => k.finished).length > 1) this.show2.line('halv', false);
        else this.show2.line('ene', true);
        break;
      }
      case 'giant':
        // (the photographer steps aside in time)
        if (e.phase === 'ride') void this.tl.wait(0.8).then(() => this.alive && this.race.giants[e.team] && this.snap([this.race.giants[e.team]!.rider, this.race.giants[e.team]!.lead], 'boosts', 1.7));
        break;
      case 'win':
        if (!e.late) {
          const crew = [...this.race.team(e.team)].sort((p, q) => q.finished - p.finished);
          if (e.gap < 12) crew.splice(1, 0, this.race.rear(e.team === 'kids' ? 'adults' : 'kids'));
          this.snap(crew, 'won', 1.75);
        }
        this.won(e.team, e.gap, e.late);
        break;
      default:
        break;
    }
  }

  /** A picture for the evening's album, now. The first one is whom it's about. */
  private snap(who: readonly Kart[], why: Why, worth: number): void {
    // (the last camera may have been too far away to see who's in them)
    for (const k of who) this.carts[k.index].detail(true);
    const people = who.map((k) => this.players.find((p) => p.index === k.index)).filter((p) => !!p);
    this.paparazzi.take(people, why, worth);
  }
  /** Where on the road the photographer is at work. */
  private pressAt = 0;
  protected photograph(p: Subject, why: Why, s: Shoot): boolean {
    const c = this.carts[p.index];
    this.pressAt = this.track.wrap(this.parked || !c ? RaceGame.PARTY : c.kart.dist);
    if (this.parked || !c) return true;
    if (why === 'won') atTheLine(s, c, this.track);
    else inFront(s, c, this.carts, this.race);
    return true;
  }

  /** The one in front has begun a new lap: the world changes. */
  private newLap(lap: number): void {
    const { race } = this;
    if (lap === 0) {
      this.signT = 9;
      return;
    }
    const last = lap === race.laps - 1;
    this.gate.say(last ? T.sidste : T.omgang[lap]);
    if (last) {
      this.duskT = 0;
      this.show.audio.setIntensity(1, 2);
      this.sound('gong', { vol: 0.7, pitch: 1.1 });
      this.message(T.sidste_stor, 'good', 2.4, T.sidste_lille);
      this.show2.line('sidste', true);
      this.bottle.drop(() => {
        this.sound('thud', { vol: 1.2, pitch: 0.5 });
        this.sound('boom', { vol: 0.5, pitch: 0.6 });
        this.shake(0.35);
        this.show2.ring(this.track.cannon().home, 6);
      });
      this.sound('whistle', { vol: 0.5, pitch: 0.6 });
      void this.tl.wait(6.4).then(() => this.alive && this.phase === 'play' && !this.finalOn && this.show2.flask());
      // so that everybody sees where it is
      const c = this.track.cannon();
      const at = c.home.clone();
      const eye = this.track.point(this.track.wrap(this.track.at(this.track.def.cannon.at) - 20), -2.5, 5.4);
      this.lookIn(eye, at.setY(at.y + 5), 46, 3);
      return;
    }
    this.show.audio.setIntensity(0.8, 2);
    // (if there's one lap more in the middle, everybody knows by now)
    if (lap > 1) return;
    this.message(T.advarsel[this.place], 'warn', 2.6);
    this.sound('whistle', { vol: 0.7, pitch: 0.7 });
    this.sound('gong', { vol: 0.5, pitch: 0.7 });
    this.show2.line(`${this.place}_to` as 'slik_to', true);
    if (this.best) this.lookIn(this.best.eye, this.best.at, this.best.fov, 2.9);
  }

  /** Where one sees the one who lives here best: from in front, with no tree in the way. */
  private findView(): void {
    const r = this.land.resident;
    if (!r) return;
    const [far, up, look, fov] = LOCAL[this.place].view;
    this.land.root.updateMatrixWorld(true);
    r.root.getWorldQuaternion(q0);
    const at = r.root.getWorldPosition(new THREE.Vector3());
    // (grass and the like doesn't hide anybody, and takes a long time to ask)
    const solid: THREE.Object3D[] = [];
    const collect = (o: THREE.Object3D) => {
      if (o === r.root || !o.visible) return;
      const m = o as THREE.InstancedMesh;
      if (m.isMesh && !(m.isInstancedMesh && m.count > 500)) solid.push(o);
      for (const c of o.children) collect(c);
    };
    collect(this.land.root);
    const ray = new THREE.Raycaster();
    const cam = new THREE.PerspectiveCamera(fov, 16 / 9, 0.1, 200);
    let least = 1e9;
    for (const a of [0.22, -0.22, 0.45, -0.45, 0.75, -0.75, 0, 1.1, -1.1]) {
      const eye = new THREE.Vector3(a, 0, 1).normalize().multiplyScalar(far).applyQuaternion(q0).add(at);
      eye.y = Math.max(at.y, this.land.heightAt(eye.x, eye.z)) + up;
      // (the forest only sets up the trees that a camera asks for)
      cam.position.copy(eye);
      cam.lookAt(at.x, at.y + look, at.z);
      cam.updateMatrixWorld(true);
      this.land.root.traverse((o) => {
        const l = o as THREE.LOD;
        if (!l.isLOD) return;
        l.update(cam);
        for (const c of l.children) (c as THREE.InstancedMesh).boundingSphere = null;
      });
      const side = new THREE.Vector3(eye.z - at.z, 0, at.x - eye.x).normalize();
      let bad = Math.abs(a);
      for (const [x, y] of [[0, 0], [-2.4, 0], [2.4, 0], [0, 2.2], [0, -2], [-1.4, 1.4], [1.4, 1.4]]) {
        const to = at.clone().addScaledVector(side, x);
        to.y += look + y;
        ray.far = Math.max(1, eye.distanceTo(to) - 5);
        ray.set(eye, to.sub(eye).normalize());
        if (ray.intersectObjects(solid, false).length) bad += 1;
        if (bad >= least) break;
      }
      if (bad >= least) continue;
      least = bad;
      this.best = { eye, at: at.clone().setY(at.y + look), fov };
    }
  }
  private best: { eye: THREE.Vector3; at: THREE.Vector3; fov: number } | null = null;

  /** A small picture in the middle, for a moment. */
  private lookIn(eye: THREE.Vector3, at: THREE.Vector3, fov: number, secs: number): void {
    const { cam } = this.peep;
    cam.position.copy(eye);
    cam.fov = fov;
    cam.lookAt(at);
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld(true);
    this.peepT = secs;
  }

  /** Whoever lives here hits the road, `secs` from now. */
  private strikes(dist: number, lat: number, secs: number): void {
    const r = this.land.resident;
    const at = this.track.point(this.track.wrap(dist), lat, 0);
    at.y = this.track.height(this.track.wrap(dist), lat);
    const blow = { dist, lat, t: 0, secs };
    this.blows.push(blow);
    const { reach } = LOCAL[this.place];
    const loud = this.show2.loud(at);
    this.sound('whistle', { vol: 0.6 * loud, pitch: 0.8 });
    // the small picture closes when there's nothing more to see in it: Viggo has left his biscuit
    this.peepT = Math.min(this.peepT, this.place === 'slik' ? secs - 0.2 : secs + 0.4);
    let done = false;
    const land = () => {
      if (done) return;
      done = true;
      this.blows = this.blows.filter((b) => b !== blow);
      if (!this.alive || this.phase !== 'play') return;
      this.sound('thud', { vol: 1.4 * loud, pitch: 0.55 });
      this.sound(this.place === 'slik' ? 'squish' : this.place === 'hav' ? 'splash' : 'crunch', { vol: loud, pitch: 0.7 });
      this.shake(0.25);
      for (const c of this.carts) {
        const d = c.kart.pos.distanceTo(at);
        if (d < 34) this.chases[c.kart.index].jolt = Math.max(this.chases[c.kart.index].jolt, 1.1 * (1 - d / 34));
      }
      this.show2.ring(at, reach);
      if (this.place === 'slik') {
        this.bits.emit(at.clone().setY(at.y + 0.8), { count: 90, jitter: 1.6, spread: 8, vel: new THREE.Vector3(0, 8, 0), colors: ['#ff2a3a', '#ff6a70', '#c40f20'], size: [0.2, 0.5], life: [0.6, 1.5], gravity: 14 });
        this.road.marks.blot(dist, lat, 3.4, '#a10c18', 0.7);
      } else if (this.place === 'hav') this.bits.emit(at.clone().setY(at.y + 0.6), { count: 110, jitter: 1.8, spread: 8, vel: new THREE.Vector3(0, 9, 0), colors: ['#c9f1ff', '#ffffff', '#7fd0e6'], size: [0.16, 0.4], life: [0.6, 1.4], gravity: 14 });
      this.race.struck(dist, lat, reach);
    };
    if (!r) {
      void this.tl.wait(secs).then(land);
      return;
    }
    r.awake = 1;
    void r.strike(at.clone(), land);
    // if they're busy, it comes all the same
    void this.tl.wait(secs + 0.5).then(land);
  }

  private won(team: TeamId, gap: number, late: boolean): void {
    if (this.closed) return;
    this.closed = true;
    if (late) {
      // first the rule, so that everybody knows why, and then who has won by it
      this.slowmo(0.25, 4.4);
      void this.wait(4.4).then(() => this.over(team));
      return;
    }
    const photo = this.perTeam === 2 && (this.photo || gap < 7);
    if (photo && !this.finalOn) this.final = 1;
    this.finalOn = true;
    this.photo = photo;
    this.after = photo ? 'taet' : 'hjemme';
    this.layer.classList.add('final');
    this.sound('cheer', { vol: 0.7 });
    if (!photo) {
      this.over(team);
      return;
    }
    // everything stands still for a moment, with a white edge round it: a picture for the album
    this.hush();
    const far = Math.max(0.1, gap).toFixed(1).replace('.', ',');
    const frame = el('div', 'rc-album', `<div class="rc-print"><b>${T.foto}</b><i>${T.forskel} ${far} m</i></div>`);
    this.layer.append(frame, el('div', 'rc-flash'));
    this.show.stage.flash(0.5, 0.8);
    this.sound('shutter', { vol: 1.2 });
    this.slowmo(0.03, 1.7);
    void this.wait(1.7).then(() => {
      frame.remove();
      this.over(team);
    });
  }

  private over(team: TeamId): void {
    if (!this.alive) return;
    this.hush();
    this.win(team);
  }

  /** Whatever Kurt was saying is old news now. */
  private hush(): void {
    this.show.kurt.skip();
    this.layer.classList.add('hushed');
  }
  /** What he has to say about it himself, once the winners have been announced. */
  private after: 'taet' | 'hjemme' | null = null;
  private wonT = 0;

  // ═════════════════════════════ every frame ═════════════════════════════

  update(real: number): void {
    this.real = real;
    this.undrawn += real;
    super.update(real);
  }
  /** How long this step takes, whatever the slow motion says, and how long ago the last picture was drawn. */
  private real = 0;
  private undrawn = 0;

  protected idle(dt: number): void {
    this.thrift.tidy();
    super.idle(dt);
    const { race, track, site, land } = this;
    const running = this.phase === 'play';
    const over = this.phase === 'won' || this.phase === 'outro';
    if ((over || race.winner) && !this.parked) race.coast(dt);
    if (this.phase === 'won' && this.after && (this.wonT += this.real) > 3.4 && !this.show.kurt.speaking) {
      this.layer.classList.remove('hushed');
      this.show2.line(this.after, true);
      this.after = null;
    }
    this.beforeStart(dt);
    const r = land.resident;
    if (r && running) r.awake = race.lapNow >= 1 || race.laps === 1 ? 0.9 : 0.55;

    // ── the light of the last lap ──
    if (this.duskT >= 0 && this.duskT < 9) {
      const k = dusk((this.duskT += dt));
      this.evening.set(k);
      this.lights(k);
    }
    if (this.parked) this.evening.party(clamp((this.partyT += dt) / 1.2, 0, 1));
    this.evening.update(dt);

    // ── along the road ──
    for (const f of site.live) f(dt, this.time);
    this.side.pads.update(dt);
    this.side.gifts.update(dt, (row, i) => race.gifts[row][i] <= race.time);
    this.gate.update(dt);
    this.bottle.update(dt, Math.max(0, race.bottle.load));
    if (this.signT > 0 && running && (this.signT -= dt) <= 0) this.gate.light(0);
    if (race.lapNow === race.laps - 1 && !this.goalSign && Math.min(...race.karts.map((k) => (k.finished ? 99 : k.lap))) >= race.laps - 1) {
      this.goalSign = true;
      this.signT = 0;
      window.setTimeout(() => this.alive && this.gate.say(T.maal), 3200);
    }

    // ── the vehicles ──
    toyClock(this.time);
    for (const c of this.carts) {
      c.detail(true);
      c.update(dt, race, running || over);
      c.root.updateMatrixWorld(true);
      // (a star that's about to go out breathes)
      const { star } = c.kart;
      toyGild(c.kart.index, star > 1.3 ? Math.min(1, (6 - star) * 6 + 0.2) : star > 0 ? 0.5 + 0.35 * Math.sin(star * 11) : 0);
    }
    for (const t of TEAM_IDS) this.monsters[t].update(dt);
    const giant = this.monsters.kids.on ? this.monsters.kids : this.monsters.adults.on ? this.monsters.adults : null;
    this.wheels.update(race, giant);
    this.beams.update(dt, race, this.carts);
    for (const s of this.signs) s.update(dt);
    if (giant?.lead && running)
      for (const s of [...this.signs, this.gate.hanging]) {
        const d = track.gap(track.wrap(giant.lead.kart.dist), s.s);
        if (!s.still || d < -0.6 || d > 1.4) continue;
        s.knock();
        const loud = this.show2.loud(giant.lead.kart.pos);
        this.sound('clack', { vol: loud, pitch: 0.6 });
        this.sound('bell', { vol: 0.5 * loud, pitch: 0.7 });
      }
    if (this.perTeam === 2)
      for (const t of TEAM_IDS) {
        const [a, b] = race.team(t);
        const [front, back] = a.dist > b.dist ? [a, b] : [b, a];
        this.fairies[t].update(dt, race.links[t], this.carts[back.index], this.carts[front.index], running && !!a.racing && !!b.racing && !race.giants[t] && race.time > 1);
      }

    // ── things on the road ──
    this.goods.clearMarks();
    for (const b of this.blows) {
      b.t += dt;
      if (!this.finalOn) this.goods.mark(track.wrap(b.dist), b.lat, LOCAL[this.place].reach, clamp(b.t / b.secs, 0.02, 1));
    }
    for (const k of race.karts) if (k.job?.target && running && !this.finalOn) this.goods.mark(track.wrap(k.job.target.dist + k.job.ahead), k.job.lat, JOB.reach, 0.9);
    this.goods.update(dt, race);
    if (!over) this.show2.update(dt, running);
    this.road.marks.flush();

    this.cameras4(dt);
    this.rhud.update(dt, race, this.carts, this.left, running);
    this.peeping(dt);
  }
  private goalSign = false;
  private parked = false;
  private partyT = 0;

  /** `k` = 0–1: how far the evening of the last lap has come. */
  private lights(k: number): void {
    const { fill, lamps } = LIGHT[this.place];
    toyFill(fill[0], lerp(fill[1], fill[2], k));
    this.beams.k = lerp(lamps[0], lamps[1], k);
  }

  /** The lamps at the start, and who presses when. */
  private beforeStart(dt: number): void {
    if (this.count < 0) return;
    const n = Math.min(3, 1 + Math.floor(this.count / COUNT));
    this.count += dt;
    if (this.phase === 'ready') this.gate.light(n);
    if (this.phase === 'card' || this.count > COUNT * 3 + 1) return;
    for (const p of this.players) {
      if (p.bot) continue;
      const a = this.show.input.held(p.team, 'A', p.slot);
      if (a && !this.wasA[p.index]) this.pressed[p.index] = this.count;
      if (this.phase === 'ready') this.wasA[p.index] = a;
    }
  }

  private cameras4(dt: number): void {
    if (!this.ownCamera) return;
    const { race, view } = this;
    // a giant has one picture, twice as high
    for (const t of TEAM_IDS) {
      const want = race.giants[t] ? 1 : 0;
      const now = view.join[t];
      view.join[t] = clamp(now + Math.sign(want - now) * Math.min(Math.abs(want - now), dt * 2.4), 0, 1);
    }
    for (const c of this.carts) {
      this.chases[c.kart.index].update(dt, c, race, view.cams[c.kart.index], this.shaking);
      this.wind.update(dt, c.kart.index, race);
    }
    this.wind.mesh.visible = !this.finalOn;
    if (this.blend < 1) {
      const cam = view.cam;
      cam.position.lerpVectors(this.from.pos, v0.copy(cam.position), this.blend);
      cam.quaternion.slerpQuaternions(this.from.quat, q0.copy(cam.quaternion), this.blend);
      cam.fov = lerp(this.from.fov, cam.fov, this.blend);
      cam.updateProjectionMatrix();
      cam.updateMatrixWorld();
    }
    if (!this.finalOn) return;
    // at the line, low, looking back at them as they come
    this.final = Math.min(1, this.final + this.real * 2.6);
    const e = ease.inOutCubic(this.final);
    view.split = 1 - e;
    for (const t of TEAM_IDS) view.join[t] = Math.max(0, view.join[t] - this.real * 4);
    const last = race.karts.filter((k) => !k.job && !k.fly).sort((a, b) => b.dist - a.dist);
    const T0 = this.track;
    const eye = T0.point(6.6, 6.9, 1.7, v0);
    const at = T0.point(T0.wrap(-3), 0, 1.3, v1);
    if (last.length) at.lerp(last[0].pos, 0.55).setY(lerp(at.y, last[0].pos.y + 1.2, 0.5));
    const cam = view.cam;
    if (e >= 0.5 || view.split < 0.02) {
      cam.position.copy(eye);
      cam.up.set(0, 1, 0);
      cam.lookAt(at);
      cam.fov = 50;
    }
    cam.updateProjectionMatrix();
    cam.updateMatrixWorld();
  }

  /** The small picture opens and closes. */
  private peeping(dt: number): void {
    const p = this.peep;
    if (this.peepT <= 0 && !p.on) return;
    this.peepT -= dt;
    const want = this.peepT > 0.3 && this.phase === 'play' ? 1 : 0;
    this.peepK = clamp(this.peepK + (want ? dt * 4 : -dt * 5), 0, 1);
    const k = ease.outBack(this.peepK);
    p.on = this.peepK > 0.01;
    const [w, h] = [0.34 * k, 0.36 * k];
    Object.assign(p.rect, { x: 0.5 - w / 2, y: 0.5 - h / 2, w, h });
    this.layer.classList.toggle('peep', p.on);
    this.peepBox.style.cssText = `width:${(w * 1920).toFixed(0)}px;height:${(h * 1080).toFixed(0)}px;opacity:${p.on ? 1 : 0}`;
    p.cam.position.addScaledVector(v0.setFromMatrixColumn(p.cam.matrixWorld, 0), dt * 0.9);
  }
  private peepK = 0;

  /** Every camera draws only what its player can see, and has its shadows round them. */
  protected beforeView(cam: THREE.PerspectiveCamera, i: number): void {
    super.beforeView(cam, i);
    if (!this.thrift) return;
    const own = i < this.view.count && this.ownCamera && this.view.split > 0.5 && !this.parked;
    // (the photographer has a camera of his own; `i` is the one he takes a picture of, and nobody fades away for him)
    const press = i < this.view.count && !this.view.cams.includes(cam);
    // (in the forest at night he uses a flash)
    this.view.pipe.exposure = this.view.exposure * (press && this.place === 'skov' && !this.parked ? 1.4 : 1);
    if (i === 0 && !press) {
      this.thrift.frame(
        own
          ? this.race.karts.map((k) => {
              // a little ahead of each of them, where they look
              const at = (k.job?.target?.pos ?? k.pos).clone();
              return at.add(v1.set(Math.sin(k.yaw), 0, Math.cos(k.yaw)).multiplyScalar(k.fly ? 6 : 13));
            })
          : [],
        this.undrawn,
      );
      this.undrawn = 0;
    }
    cam.getWorldDirection(v1);
    v0.copy(cam.position).addScaledVector(v1.setY(Math.min(v1.y, 0)).normalize(), 22);
    v0.y = this.land.heightAt(v0.x, v0.z);
    this.thrift.before(cam, v0, own ? i : -1, this.carts, own && !press ? i : -1, this.peep.on && !press, i >= this.view.count, i, this.view.rect(i).h);
    if (press) this.thrift.without(this.carts.filter((c) => !c.fig.root.visible));
    // a camera that ends up inside Viggo would see nothing but red
    if (this.leaper) this.leaper.root.visible = cam.position.distanceTo(this.leaper.body.getWorldPosition(v0).setY(v0.y + 3.4)) > 5.3;
  }

  /** Viggo comes down on the road himself (the other two reach it from where they are). */
  private leaper: { root: THREE.Object3D; body: THREE.Object3D } | null = null;

  /** What the one who lives here looks at: whoever is in front. */
  protected interest(out: THREE.Vector3): THREE.Vector3 | null {
    if (this.phase === 'card' || !this.race) return null;
    return out.copy(this.race.standing[0].pos).setY(this.race.standing[0].pos.y + 1);
  }

  // ═════════════════════════════ the winners ═════════════════════════════

  /** The winners stand this far before the line, with the gate behind them. */
  private static readonly PARTY = -13.5;

  protected partyAt(): THREE.Vector3 {
    return this.track.point(this.track.wrap(RaceGame.PARTY), 0, 0.02);
  }

  protected onWon(team: TeamId | null): void {
    this.show2.hush();
    this.view.solo = 0;
    this.view.split = 0;
    this.view.join.kids = this.view.join.adults = 0;
    this.ownCamera = false;
    this.parked = true;
    this.race.sweep();
    for (const f of this.view.own) f.reset();
    for (const t of TEAM_IDS) {
      this.monsters[t].stop();
      this.fairies[t].root.visible = false;
    }
    if (this.duskT < 0) this.duskT = 0;
    this.evening.fireworks.rate = 4;
    this.gate.say(T.maal);
    for (const c of this.carts) {
      c.aloft = false;
      c.release();
    }
    // the winners' vehicles stand beside them, with nobody in them; the others have been towed away
    for (const c of this.carts) {
      Object.assign(c.kart, { shield: 0, star: 0, tangled: 0, cream: 0 });
      c.root.visible = c.kart.team === team;
    }
    const winners = this.carts.filter((c) => c.kart.team === team);
    winners.forEach((c, i) => {
      const side = i ? 1 : -1;
      this.race.park(c.kart, RaceGame.PARTY + 0.8, side * 5.3, Math.PI - side * 0.62);
      c.root.visible = true;
    });
    // the base builds its podium straight; it belongs across the road
    queueMicrotask(() => this.turnParty(team));
  }

  /** Everything the base has put up turns round, so that the gate stands behind the winners. */
  private turnParty(team: TeamId | null): void {
    if (!this.alive) return;
    const at = this.partyAt();
    const yaw = this.track.yawAt(this.track.wrap(RaceGame.PARTY)) + Math.PI;
    const g = new THREE.Group();
    g.position.copy(at);
    g.rotation.y = yaw;
    const { scene } = this.view;
    for (const o of [...scene.children]) {
      const mine = this.players.some((p) => p.fig.root === o) || (o.position.distanceToSquared(at) < 0.01 && o !== g);
      if (!mine) continue;
      o.position.sub(at);
      g.add(o);
    }
    scene.add(g);
    enableShadows(g);
    const side = team === 'kids' ? 1 : -1;
    const turn = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z).applyAxisAngle(new THREE.Vector3(0, 1, 0), yaw).add(at);
    const look = turn(side * 0.5, 2.85, 0);
    this.look(turn(3 * side, 5.25, 21), look, 34, 0);
    this.look(turn(-1.4 * side, 3.95, 16.6), look, 34, 0.55);
    this.view.pipe.dof.amount = 0;
  }

  exit(): void {
    this.show2?.hush();
    this.rhud?.dispose();
    for (const c of this.carts) c.dispose();
    this.fairies?.kids.dispose();
    this.fairies?.adults.dispose();
    this.evening?.dispose();
    this.thrift?.dispose();
    this.beams?.dispose();
    this.road?.marks.dispose();
    super.exit();
  }
}
