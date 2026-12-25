import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { FARVEL as F, FARVEL_TEKST as T } from '../../content/farvel.ts';
import { pictureDots } from '../../engine/fire/pictures.ts';
import { fontsReady } from '../../engine/fonts.ts';
import type { Btn } from '../../engine/input.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp, ease as E, el, esc, lerp, pick, rand } from '../../engine/util.ts';
import type { Emote } from '../../figures/figure.ts';
import { cyl } from '../../figures/shapes.ts';
import { Build, glow, type Mats, shot, type Shot } from '../../games/worlds/kit.ts';
import { medal } from '../../magi/act-sky.ts';
import type { HostPhoto } from '../../magi/photos.ts';
import { breathe, kurtPicture, namesOf, sheetOf } from '../../magi/print.ts';
import type { Star } from './cast.ts';
import type { Ceremony } from './ceremony.ts';
import { BARS, BEAT, type Face, FireworkShow } from './firework-show.ts';
import { Battery, Fuse } from './fuse.ts';
import { SPARKS } from './hall.ts';
import { Lanterns } from './lanterns.ts';
import { portrait } from './portrait.ts';
import { type Shot as Rocket, Shooters } from './rockets.ts';
import { FLOOR } from './set.ts';
import { print } from './snaps.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE VERY LAST THING: fireworks, and good night. In the same stadium, when
//  they've had enough of the poster.
//
//    1 The fuse: a very long one, laid out as the new year. Everybody has got a
//      sparkler, and the more of them who hold a button down, the faster it burns.
//    2 The box at the other end of it: a minute of fireworks (firework-show.ts).
//    3 The evening's pictures fly away as lanterns, Kurt says good night, and the
//      sky is theirs for as long as they like (rockets.ts).
//
//  Nobody counts anything down: midnight is somewhere else tonight.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** Everything that counts as holding on. */
const ANY: Btn[] = ['A', 'B', 'X', 'Y'];

/** From where one sees the sky, and everybody watching it. */
const SEAT: Shot = shot([0, 6.5, 26], [0, 26.8, -50], 58);
const SEAT2: Shot = shot([1.3, 7.2, 28], [0.6, 27.6, -50], 58);
/** The stage from above: the string, everybody, and the box. */
const ABOVE: Shot = shot([0, 13.4, 21.6], [0, 1.0, 4.3], 42);
const ABOVE2: Shot = shot([0, 12.6, 20.8], [0, 1.0, 4.0], 42);
/** Their faces while it's all going on behind us. */
const FACES: [Shot, Shot] = [shot([-4.4, 3.2, -4.2], [-1.2, 3.1, 6], 46), shot([4.4, 3.0, -4.2], [1.0, 3.1, 6], 46)];
const HOME: [Shot, Shot] = [shot([-1.6, 6.3, 26], [0.6, 26.4, -50], 58), shot([1.6, 7.0, 27.5], [-0.4, 27.4, -50], 58)];
/** Behind us, where it's in nobody's way. */
const MOON_AWAY = new THREE.Vector3(-560, 430, 900);

/** Kurt: at the end of the string, beside the adults, and close to us. */
const KURT_LIGHTS = new THREE.Vector3(-9.5, FLOOR + 1.9, 9.3);
const KURT_STANDS = new THREE.Vector3(10.6, FLOOR + 0.7, 1.4);
const KURT_NEAR = new THREE.Vector3(-4.6, 4.4, 14.4);

/** So fast the spark is (units a second), and what everybody holding on adds to it. */
const SLOW = 3.6;
const HELP = 5.4;
/** Between the digits, and round to the box, nobody needs to be able to read it. */
const HURRY = 1.75;

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);
const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
const v = new THREE.Vector3();

const RAINBOW = ['#ff4d6d', '#ff9f1c', '#ffe14d', '#6ef59a', '#4db8ff'];
const HAPPY: Emote[] = ['cheer', 'point', 'jump', 'arms', 'wave', 'clap'];

// ───────────────────────────── sparklers ─────────────────────────────

class Sparkler {
  readonly root = new THREE.Group();
  private readonly tip: THREE.Sprite;
  private readonly t = rand(0, 9);
  private time = 0;
  /** How well it burns (0–1). */
  k = 0;

  constructor(rod: THREE.Group) {
    this.root.add(rod.clone());
    this.tip = glow('#ffd08a', 1, 0);
    this.tip.position.y = 0.86;
    this.tip.userData.noShadow = true;
    this.root.add(this.tip);
    // in the fist, and straight up when the arm is stretched out
    this.root.position.set(0, -0.6, 0.03);
    this.root.rotation.x = 2.03;
    this.root.visible = false;
  }

  static rod(mats: Mats): THREE.Group {
    const g = new THREE.Group();
    const b = new Build();
    b.add(mats.get('gloss'), cyl(0.016, 0.016, 0.95, 6), '#b9bfce', [0, 0.38, 0]);
    b.add(mats.get('matte'), cyl(0.04, 0.034, 0.56, 8), '#57505e', [0, 0.6, 0]);
    b.into(g);
    g.traverse((o) => (o.userData.shared = true));
    return g;
  }

  /** Where it burns, in the world. */
  at(out: THREE.Vector3): THREE.Vector3 {
    return this.tip.getWorldPosition(out);
  }
  update(dt: number): void {
    this.time += dt;
    this.tip.material.opacity = 0.75 * this.k;
    this.tip.scale.setScalar((1.25 + 0.14 * Math.sin(this.time * 6.1 + this.t)) * (0.4 + 0.6 * this.k));
  }
}

// ───────────────────────────── the family ─────────────────────────────

/** 'burn' = with a sparkler, watching the spark · 'sky' = watching the fireworks · 'us' = towards us. */
type Mood = 'burn' | 'sky' | 'us';

interface Guest {
  star: Star;
  n: number;
  spot: THREE.Vector3;
  stick: Sparkler;
  /** Which way they're turned, and which way they'd like to be. */
  turn: number;
  home: number;
  next: number;
  /** Somebody is holding on for them. */
  held: boolean;
  lit: number;
}

export class Farewell {
  private readonly fuse: Fuse;
  private readonly box: Battery;
  private readonly spark = glow('#ffcf80', 3.2, 0);
  private readonly lamps = new Lanterns(new THREE.Vector3(0, 0.6, 15.2));
  private readonly guests: Guest[];
  private readonly shooters: Shooters;
  private readonly panel: HTMLElement;
  private readonly bar: HTMLElement;
  private readonly hints: HTMLElement;
  private readonly words: HTMLElement;
  private readonly flashWas: number;

  private fire: FireworkShow | null = null;
  private faces: Face[] = [];
  private photos: HTMLCanvasElement[] = [];
  private busy: Promise<void> | null = null;

  private mood: Mood = 'burn';
  private here = false;
  /** How far the spark has come (null = it isn't lit). */
  private u: number | null = null;
  private digit = 0;
  /** They've been told to hold on. */
  private asked = false;
  /** How many of them are holding on (0–1). */
  private share = 0;
  private hiss = 0;
  private rumble = 0;
  /** What they're all looking at in the sky, and for how long. */
  private readonly gaze = new THREE.Vector3(0, 60, -120);
  private gazeFor = 0;
  private readonly kurtTo = KURT_STANDS.clone();
  private kurtTurn = 0;
  private zorp = 0;
  private told = new Set<string>();
  private jokes: string[] = [];
  private quiet = 0;
  /** The evening is over, and Kurt may chat. */
  private free = false;

  constructor(private readonly c: Ceremony) {
    const { hall, show } = c;
    const { mats, root } = hall;
    this.fuse = new Fuse(mats, String(CONFIG.nextYear));
    this.box = new Battery(mats);
    this.spark.userData.noShadow = true;
    root.add(this.fuse.root, this.box.root, this.spark, this.lamps.root);
    this.fuse.root.visible = this.box.root.visible = this.spark.visible = false;
    this.box.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.noShadow) m.castShadow = m.receiveShadow = true;
    });

    // everybody in a row, a little curved, with a gap in the middle to see the box through
    const rod = Sparkler.rod(mats);
    this.guests = hall.stars.map((star, n) => {
      const side = star.team === 'kids' ? -1 : 1;
      const i = star.team === 'kids' ? star.of - 1 - star.seat : star.seat;
      const gap = Math.min(1.65, 5.4 / Math.max(1, star.of - 1));
      const x = side * (2.5 + i * gap);
      const stick = new Sparkler(rod);
      star.fig.arms[1].add(stick.root);
      return { star, n, stick, spot: new THREE.Vector3(x, FLOOR, 3.1 + 0.022 * x * x), turn: 0, home: 0, next: rand(1, 4), held: false, lit: 0 };
    });

    this.panel = c.html('fv-hold', `<b>${esc(T.hold)}</b><span>${esc(T.holdHow)}</span><p><u></u></p>`);
    this.bar = this.panel.querySelector('u')!;
    this.shooters = new Shooters(show, c.root, (x, y, far, out) => show.stage.reach(x, y, c.world.camera, far, out));
    this.shooters.beat = (s) => this.untilBeat(s);
    this.shooters.onShot = (s) => this.shot(s);
    this.hints = c.html('fv-help');
    this.words = c.html('fv-words');
    this.flashWas = c.world.autoFireworksFlash;
  }

  // ───────────────────────────── made ready behind the poster ─────────────────────────────

  /** Faces and pictures to be made into fire: a little at a time, while there's something else to look at. */
  prepare(): Promise<void> {
    return (this.busy ??= this.make().catch((e) => console.warn('Ikke alt blev klar til fyrværkeriet', e)));
  }
  private async make(): Promise<void> {
    const { c } = this;
    const { show, hall } = c;
    const rest = async () => {
      await breathe();
      await breathe();
    };
    for (const { member: m } of hall.stars.map((s) => s.given)) {
      if (!c.here) return;
      const pic = show.photos.photo(m, { crop: 'bust', size: 420, turn: m.team === 'kids' ? 0.22 : -0.22, mood: 'happy' });
      this.faces.push({ team: m.team, name: m.name, pic });
      this.shooters.face(m.team, pic);
      await rest();
    }
    const face = await this.kurtsFace();
    // (what has already been up there on the phone's own rockets is worth seeing once more)
    const sent = show.wand.photos.list.filter((p) => p.sky || p.seen).sort((a, b) => Number(b.sky) - Number(a.sky)).slice(0, 3);
    for (const p of sent) {
      this.photos.push(this.fiery(p));
      await rest();
    }
    if (!c.here) return;
    this.fire = new FireworkShow({
      show,
      seat: SEAT,
      faces: this.faces,
      kurt: face,
      photos: this.photos,
      tube: () => this.tube(),
      look: (at, size) => this.look(at, clamp(size * 0.5, 0.8, 3)),
      sound: (n, vol = 1, pitch = 1) => hall.sound(n, { vol, pitch }),
    });
    await this.fire.prepare(rest);
    // the evening's best pictures, for the lanterns. (There's plenty of time)
    const { album, stage } = show;
    await album.ready;
    for (const s of album.best(24)) {
      await rest();
      if (!c.here) return;
      const p = await print(album, s, 640);
      if (p) this.lamps.add(p);
    }
    await fontsReady(`600 ${FONT_FUN}`);
    for (let i = 0; this.lamps.count < 7; i++) {
      this.lamps.add(portrait(show, i));
      await rest();
      if (!c.here) return;
    }
    this.lamps.ready(stage.renderer);
  }
  private async kurtsFace(): Promise<HTMLCanvasElement | null> {
    try {
      const img = await kurtPicture();
      const [c, g] = sheetOf(440, 520);
      g.drawImage(img, 0, 0, 440, 520);
      return c;
    } catch (e) {
      console.warn(e);
      return null;
    }
  }
  private fiery(photo: HostPhoto): HTMLCanvasElement {
    const pic = medal(photo);
    pictureDots(pic, 10500, 1.75);
    return pic;
  }

  /** One of the tubes goes off. */
  private tube(): THREE.Vector3 {
    const { hall } = this.c;
    const at = this.box.fire();
    hall.puff(at.x, at.y + 0.4, at.z, { n: 2, size: 0.9, up: 2.2, wide: 1 });
    hall.sparks(at.x, at.y + 0.1, at.z, 7, 4);
    return at;
  }

  // ───────────────────────────── the stage is cleared ─────────────────────────────

  /** Out with everything from the prize-giving, in with the string, the box and everybody in a row. */
  private clear(): void {
    if (this.here) return;
    this.here = true;
    const { c } = this;
    const { hall } = c;
    c.clearStage();
    for (const g of this.guests) {
      g.star.stand(hall.root, g.spot.x, g.spot.y, g.spot.z);
      g.star.hold(false);
      g.star.calm = null;
      g.star.fig.play(null);
      g.star.fig.shadow.visible = false;
      g.stick.root.visible = true;
      g.turn = 0;
    }
    this.fuse.root.visible = this.box.root.visible = true;
    hall.pressAt(-13.4, -0.8, -3, 8);
    hall.guests.away();
    c.world.setMoon(MOON_AWAY);
    hall.kurtHome();
    const k = c.show.kurt3d;
    k.puppet(null);
    k.root.position.copy(KURT_LIGHTS).setY(KURT_LIGHTS.y + 1.2);
    this.kurtGo(KURT_LIGHTS, 0.62);
  }

  private kurtGo(to: THREE.Vector3, turn: number): void {
    this.kurtTo.copy(to);
    this.kurtTurn = turn;
  }

  // ───────────────────────────── 1 · the fuse ─────────────────────────────

  async burn(): Promise<void> {
    const { c } = this;
    const { hall, script, show, ui } = c;
    const { audio } = show;
    const { lens, light, stadium, guests } = hall;
    c.pads = 'off';
    ui.clear();
    audio.setMusic(null, 0.7);
    hall.sound('poweroff', { vol: 0.8 });
    stadium.light = 0;
    light.off();
    light.dark = 0.45;
    void this.prepare();
    if (!c.onlyEnd) {
      // the poster flies home with Zorp, and we look after it …
      hall.sound('ooh', { delay: 0.25 });
      guests.fly(5, 46, -40, 3.2);
      lens.follow((s) => {
        s.pos.set(0, 6, 19);
        s.look.copy(guests.saucer).setY(Math.max(5.7, guests.saucer.y - 7));
        s.fov = 46;
      }, 5);
      await script.pause(1.5);
    } else lens.cut(shot([0, 6.5, 24], [0, 40, -40], 48));
    // … and while nobody's looking, somebody tidies up
    this.clear();
    this.mood = 'burn';
    await script.pause(0.5);
    lens.go(ABOVE, 2.1, E.inOutCubic);
    light.both(0, FLOOR, 5.2, 9.5, true);
    light.left.strong = light.right.strong = 0.5;
    light.left.soft = light.right.soft = 0.95;
    stadium.screen.words('🧨', T.holdHow, '#ffd23f', '#1a0f38');
    await script.pause(1.1);
    audio.setMusic('tension', 0.6);
    audio.setIntensity(0.1, 0);
    let said = false;
    script.aside(async () => {
      await c.talk(F.fuse, { hold: 0.1 });
      said = true;
    });
    await script.pause(2.6);
    this.panel.classList.add('on');
    this.asked = true;
    await script.pause(14, () => said);
    show.kurt.hide();

    // Kurt has a flame of his own
    const kurt = show.kurt3d;
    kurt.setMood('brave', 3);
    this.kurtGo(v.copy(KURT_LIGHTS).setY(FLOOR + 0.75), 0.62);
    await script.glide(0.7, (k) => (kurt.thrust = lerp(1, 1.7, k)));
    hall.sound('sizzle', { vol: 0.9 });
    this.u = 0.0005;
    await script.pause(0.35);
    kurt.setMood('happy', 5);
    kurt.thrust = 1;
    this.kurtGo(v.copy(KURT_LIGHTS).setY(KURT_LIGHTS.y + 1.4), 0.9);
    lens.go(ABOVE2, 9, E.inOutSine);
    light.left.strong = 1;
    light.left.soft = 0.5;
    light.left.wide = 2.4;
    script.aside(async () => {
      await script.pause(1.6);
      this.kurtGo(KURT_STANDS, 0);
    });
    await script.pause(40, () => this.u !== null && this.u >= 1);

    // it's gone in. Now what?
    this.panel.classList.remove('on');
    this.box.rattle(1);
    audio.setMusic(null, 0.15);
    hall.sound('thud', { vol: 0.6 });
    light.left.on = 0;
    light.right.soft = 0.3;
    light.right.wide = 3.2;
    light.right.to.set(0, FLOOR + 1, -4.6);
    for (const g of this.guests) g.star.fig.mood('wow', 2);
    kurt.setMood('wow', 2);
    lens.go(shot([0, 8.2, 13.5], [0, 2.4, -5], 42), 0.9, E.outCubic);
    await script.pause(0.95);
    hall.sound('boing', { vol: 0.45, pitch: 0.7 });
    await script.pause(0.55);
  }

  /** How it is when it has burnt down (whoever pressed "next"). */
  burnt(): void {
    this.clear();
    const { hall, show } = this.c;
    this.u = null;
    this.digit = 9;
    this.fuse.set(1);
    this.spark.visible = false;
    this.panel.classList.remove('on');
    this.box.rattle(0);
    show.kurt.hide();
    show.kurt3d.thrust = 1;
    show.audio.setMusic(null, 0.1);
    this.kurtGo(KURT_STANDS, PI);
    hall.light.off();
    hall.light.dark = 0;
    hall.stadium.light = 0;
    hall.kurtHome();
    show.kurt3d.root.position.copy(KURT_STANDS);
  }

  /** The spark runs, and whoever holds a button helps it along. */
  private run(dt: number): void {
    const { c, fuse } = this;
    const { hall, show } = c;
    if (this.u === null || this.u >= 1) return;
    const speed = (SLOW + HELP * this.share) * (fuse.writes(this.u) ? 1 : HURRY);
    this.u = Math.min(1, this.u + (speed * dt) / fuse.long);
    const { u } = this;
    fuse.set(u);
    fuse.at(u, v);
    this.spark.visible = u < 1;
    this.spark.position.copy(v).setY(v.y + 0.12);
    this.spark.material.opacity = 0.9;
    this.spark.scale.setScalar(2.6 + 1.3 * this.share + 0.3 * Math.sin(this.c.time * 7));
    hall.glow.emit(v, { count: Math.max(1, Math.round(dt * (90 + 130 * this.share))), jitter: 0.06, spread: 2.3 + 1.6 * this.share, vel: new THREE.Vector3(0, 2.6 + this.share, 0), colors: SPARKS, size: [0.08, 0.24], life: [0.25, 0.7], gravity: -7, drag: 0.8 });
    if (Math.random() < dt * 9) hall.puff(v.x, v.y, v.z, { n: 1, size: 0.55, up: 0.9, wide: 0.5 });
    hall.light.left.to.copy(v);
    hall.light.left.on = 1;
    hall.eyes.copy(v);
    this.bar.style.width = `${(u * 100).toFixed(1)}%`;
    show.audio.setIntensity(0.12 + 0.88 * u * u, 0.3);
    this.hiss -= dt * (0.7 + 0.6 * this.share);
    if (this.hiss <= 0) {
      this.hiss = 1.35;
      hall.sound('sizzle', { vol: 0.34 + 0.3 * this.share, pitch: 0.95 + 0.2 * u });
    }
    // one more digit for the new year
    const { ends } = fuse;
    if (this.digit < ends.length && u >= ends[this.digit]) {
      const i = this.digit++;
      const last = i === ends.length - 1;
      hall.sound('sparkle', { vol: 0.8, pitch: 0.85 + i * 0.13 });
      hall.sparks(v.x, v.y + 0.2, v.z, 26, 6);
      hall.cheer(i % 2 ? 'adults' : 'kids', 0.5);
      pick(this.guests)?.star.hop(0.8);
      if (last) {
        hall.sound('tada', { vol: 0.5 });
        hall.cheer('all', 0.9);
        hall.stadium.screen.words(String(CONFIG.nextYear), T.happy, '#ffd23f', '#1a0f38');
        for (const g of this.guests) g.star.fig.mood('happy', 1.6);
      }
    }
    if (u > 0.84) this.box.rattle(clamp((u - 0.84) / 0.16) * 0.8);
  }

  /** Who's holding on? (A team without controllers manages by itself.) */
  private hands(dt: number): void {
    const { input } = this.c.show;
    let [held, all] = [0, 0];
    this.rumble -= dt;
    const buzz = this.rumble <= 0 && this.u !== null && this.u < 1;
    if (buzz) this.rumble = 0.22;
    for (const team of TEAM_IDS) {
      const pads = input.padsOf(team).length;
      const on = ([0, 1] as const).map((slot) => ANY.some((b) => input.held(team, b, slot)));
      const hands = pads > 1 ? on : [on[0] || on[1]];
      const there = pads > 0 || hands[0];
      if (there) {
        all += hands.length;
        held += hands.filter(Boolean).length;
      }
      for (const g of this.guests) if (g.star.team === team) g.held = !there || hands[g.star.seat % hands.length];
      if (buzz) hands.forEach((h, slot) => h && pads && input.rumble(team, 0.08, 0.2 + 0.25 * (this.u ?? 0), 120, slot as 0 | 1));
    }
    const want = all ? held / all : 0.6;
    this.share += (want - this.share) * damp(6, dt);
  }

  // ───────────────────────────── 2 · the show ─────────────────────────────

  async show(): Promise<void> {
    const { c } = this;
    const { hall, script, show } = c;
    const { audio } = show;
    const { lens, light, stadium } = hall;
    c.world.autoFireworks = 0;
    this.mood = 'sky';
    void this.prepare();
    lens.go(SEAT, 1.5, E.inOutCubic);
    // (it has had half a minute to get ready. But one never knows)
    await script.pause(12, () => !!this.fire);
    const { fire } = this;
    if (!fire) return;
    fire.start();
    light.off();
    light.dark = 0;
    await script.pause(0.5);
    this.box.rattle(0);
    for (let i = 0; i < 3; i++) this.up(i * 0.3 - 0.3);
    await script.pause(4, () => (fire.t ?? 0) >= 0);
    audio.setMusic('midnat', 0);
    audio.setIntensity(1, 0);
    hall.sound('boom');
    hall.sound('cheer', { delay: 0.1 });
    hall.cheer('all', 1);
    hall.thump(0.5, 400);
    stadium.screen.words(String(CONFIG.nextYear), T.happy, '#ffd23f', '#1a0f38');
    for (const g of this.guests) g.star.hop(1.2);
    show.kurt3d.setMood('wow', 6);
    this.shooters.on = true;
    this.helping(true);

    const bar = (n: number) => script.pause(90, () => fire.bar >= n || !fire.running);
    script.aside(async () => {
      await bar(3);
      lens.go(SEAT2, 9, E.inOutSine);
      await bar(7);
      this.helping(false);
      lens.go(SEAT, 9, E.inOutSine);
      await bar(8.4);
      this.tell(F.face, 'face');
      // while it's quiet: who's standing there?
      await bar(16.5);
      const [a, b] = FACES;
      lens.cut(a, shot([-3.6, 3.1, -3.6], [-0.8, 3.1, 6], 45), 4);
      hall.flash();
      await bar(17.5);
      lens.cut(b, shot([3.6, 2.9, -3.6], [0.8, 3.1, 6], 45), 4);
      await bar(18.3);
      lens.cut(SEAT);
      this.zorp = 6;
      hall.guests.saucer.set(-78, 30, -62);
      hall.guests.fly(210, 52, -74, 5.4);
      await bar(24);
      hall.cheer('all', 1);
      hall.party(10);
      lens.go(SEAT2, 13, E.inOutSine);
      await bar(BARS - 1);
      hall.thump(0.7, 700);
      hall.party(6);
      hall.cheer('all', 1);
      for (const g of this.guests) g.star.hop(1.4);
    });
    await script.pause(90, () => !fire.running);
  }

  /** It's on right now. */
  get showing(): boolean {
    return !!this.fire?.running;
  }

  /** One of the battery's own, straight up into the dark. */
  private up(lean: number): void {
    const from = this.tube();
    this.c.world.fireworks.comet(from, v.set(from.x + lean * 9, rand(26, 32), from.z - 12), { flight: 1.05, thick: 0.6, loud: 0.8 });
  }

  /** How it is after the show. */
  shown(): void {
    const { hall, show } = this.c;
    this.mood = 'us';
    this.fire?.stop();
    this.helping(false);
    this.shooters.on = false;
    this.zorp = 0;
    show.kurt.hide();
    hall.guests.away();
    hall.light.off();
    for (const g of this.guests) {
      g.stick.k = 0;
      g.stick.root.visible = false;
      g.star.fig.play(null);
    }
    // somebody winds up a music box
    show.audio.setMusic('hjem', 1.4);
    show.audio.setIntensity(0.08, 0);
  }

  // ───────────────────────────── 3 · good night ─────────────────────────────

  async night(): Promise<void> {
    const { c, lamps } = this;
    const { hall, script, show, world } = c;
    const { lens, light } = hall;
    const kurt = show.kurt3d;
    // the smoke drifts away, and there they stand, with the new year at their feet
    lens.go(shot([0, 11.5, 24.5], [0, 2.6, 0], 42), 2.6, E.inOutCubic);
    light.both(0, FLOOR, 4.6, 9.5, true);
    light.left.strong = light.right.strong = 0.42;
    light.left.soft = light.right.soft = 0.95;
    for (const g of this.guests) g.star.fig.mood('happy', 0);
    void this.prepare();
    await script.pause(2.9);
    for (const g of this.guests) g.star.act('arms', 2.6);
    lamps.release(this.guests.map((g) => g.spot.clone().add(v.set(0, 3.5, 0.5))));
    hall.sound('whoosh', { vol: 0.4, pitch: 0.6 });
    await script.pause(1.1);
    light.off();
    lens.go(HOME[0], 5.5, E.inOutSine);
    script.aside(() => c.talk(F.lanterns, { hold: 0.3 }).then(() => show.kurt.hide()));
    await script.pause(1.2);
    lamps.keep = KURT_NEAR.x;
    lamps.go();
    show.audio.setIntensity(0.4, 6);
    world.autoFireworks = 0.7;
    world.autoFireworksFlash = 0.15;
    await script.pause(10.5);
    // Kurt comes closer. There's something he wants to say
    this.kurtGo(KURT_NEAR, 0.24);
    kurt.setMood('happy', 9);
    await script.pause(1.7);
    await c.talk(F.night, { hold: 0.4 });
    kurt.wave(4);
    await c.talk(F.last, { hold: 0.5 });
    show.kurt.hide();
    kurt.setMood('happy', 6);
    kurt.twirl();
    this.finale();
    await script.pause(6.5);
  }

  /** The last big one, with words on it. */
  private finale(): void {
    const { c } = this;
    const { hall, ui, world } = c;
    ui.shout(T.end, T.endSub);
    c.show.audio.setIntensity(0.85, 0.6);
    hall.sound('tada');
    hall.cheer('all', 1);
    hall.party(9);
    for (const [i, x] of [560, 1360, 960].entries()) {
      const at = c.show.stage.reach(x, i === 2 ? 190 : 330, world.camera, 240);
      world.fireworks.launch({ from: new THREE.Vector3(at.x * 0.5, 0, -90), to: at, flight: 1.1 + i * 0.35, shape: i === 2 ? 'brocade' : 'chrys', size: i === 2 ? 5 : 3.2, colors: i === 2 ? ['#ffd98a', '#ffb84a', '#fff1c8'] : [i ? '#3d8bff' : '#ff9f1c', '#ffffff'], flash: 0.6 });
    }
    for (const g of this.guests) {
      g.star.act(pick(HAPPY), 4);
      g.star.hop(1.2);
    }
  }

  /** From here on it's only the family, the sky, and as many rockets as they like. */
  over(): void {
    const { c } = this;
    const { hall, script, show, ui, world } = c;
    const { lens } = hall;
    ui.shout(null);
    show.kurt.hide();
    show.audio.setMusic('hjem', 0.8);
    show.audio.setIntensity(0.5, 8);
    this.kurtGo(KURT_STANDS, 0);
    hall.light.off();
    this.mood = 'sky';
    this.lamps.keep = null;
    this.lamps.go();
    world.autoFireworks = 0.7;
    world.autoFireworksFlash = 0.15;
    this.shooters.on = true;
    this.free = true;
    this.quiet = 25;
    lens.go(HOME[0], 3, E.inOutSine);
    script.aside(async () => {
      await script.pause(4);
      for (;;) for (const s of [HOME[1], HOME[0]]) {
        lens.go(s, 30, E.inOutSine);
        await script.pause(30);
      }
    });
    script.aside(async () => {
      this.helping(true);
      await script.pause(40);
      this.helping(false);
    });
    // now and then the sky does something by itself
    script.aside(async () => {
      const words = [...T.words];
      for (let i = 0; ; i++) {
        await script.pause(rand(9, 14));
        const at = show.stage.reach(rand(420, 860), rand(230, 400), world.camera, 250);
        const flight = this.untilBeat(1.4);
        const from = new THREE.Vector3(at.x * 0.5, 0, -90);
        if (i % 3 === 1) world.fireworks.launch({ from, to: at, flight, text: words[Math.floor(i / 3) % words.length], textScale: 30, hold: 3.2, colors: ['#ffffff', '#ffd98a', '#ff8ad0'] });
        else world.fireworks.launch({ from, to: at, flight, shape: i % 3 ? 'willow' : undefined, size: rand(2.4, 3.4), loud: 0.6 });
      }
    });
  }

  // ───────────────────────────── the controllers and the phone ─────────────────────────────

  press(team: TeamId, slot: 0 | 1, btn: Btn): void {
    if (btn === 'X' || btn === 'Y') this.shooters.press(team, slot, 'A');
    else if (btn === 'A' || btn === 'B' || btn === 'UP' || btn === 'DOWN' || btn === 'LEFT' || btn === 'RIGHT') this.shooters.press(team, slot, btn);
  }
  private shot(s: Rocket): void {
    this.look(s.at, s.all ? 2.4 : 1.3);
    this.quiet = Math.min(this.quiet, 45);
    if (s.all) {
      this.word(T.together, 1.6);
      for (const g of this.guests) g.star.hop(1.2);
      if (this.free) this.tell(F.together, 'together');
    } else this.c.mine(s.team, s.slot, 'A')?.hop(0.5 + s.power * 0.5);
  }

  /** A picture from the host's phone: straight up. (Before the show it's saved up for that, too.) */
  photo(photo: HostPhoto): boolean {
    if (this.u !== null || this.mood === 'burn') return false;
    photo.sky = true;
    void this.send(photo).catch((e) => console.warn('Billedet kom ikke op', e));
    return true;
  }
  private async send(photo: HostPhoto): Promise<void> {
    const pic = this.fiery(photo);
    await breathe();
    const { c } = this;
    if (!c.here) return;
    const { hall, world } = c;
    const fw = world.fireworks;
    const at = c.show.stage.reach(rand(560, 1360), 360, world.camera, 250);
    const flight = this.untilBeat(1.5);
    fw.launch({ from: new THREE.Vector3(at.x * 0.5, 0, -90), to: at, flight, picture: pic, height: 128, hold: 4.5, tail: 2.6 });
    const name = namesOf(photo.who);
    if (name) fw.later(flight + 0.6, () => fw.burst(at.clone().add(v.set(0, -84, 0)), { text: name.toLocaleUpperCase('da-DK'), textScale: Math.min(20, 190 / name.length), hold: 3.4, calm: true, loud: 0.2, flash: 0.2 }));
    fw.later(flight, () => {
      this.look(at, 4);
      hall.sound('cheer', { vol: 0.5 });
      hall.cheer('all', 0.6);
    });
    this.tell(F.photo, 'photo');
  }

  // ───────────────────────────── bits and pieces ─────────────────────────────

  /** Something Kurt says while other things go on (`once`: never again). */
  private tell(line: string, once?: string): void {
    const { kurt } = this.c.show;
    if (kurt.speaking || (once && this.told.has(once))) return;
    if (once) this.told.add(once);
    this.quiet = 50;
    void kurt.say(line, { look: 'none', hold: 0.4 }).then(() => {
      if (!kurt.speaking) kurt.hide();
    });
  }
  /** So long until the first beat that's at least so far away. */
  private untilBeat(s: number): number {
    const b = this.c.show.audio.beats();
    if (b === null) return s;
    return Math.ceil((b * BEAT + s) / BEAT) * BEAT - b * BEAT;
  }
  private helping(on: boolean): void {
    if (on) this.hints.innerHTML = this.shooters.help();
    this.hints.classList.toggle('on', on);
  }
  /** A word in the middle. */
  private word(text: string, secs: number): void {
    const n = el('div', 'fv-word', `<b>${esc(text)}</b>`);
    this.words.replaceChildren(n);
    window.setTimeout(() => n.classList.add('out'), secs * 1000);
    window.setTimeout(() => n.remove(), secs * 1000 + 400);
  }
  /** Look at that! */
  private look(at: THREE.Vector3, secs: number): void {
    this.gaze.copy(at);
    this.gazeFor = Math.max(this.gazeFor, secs);
    this.c.hall.eyes.copy(at);
  }

  // ───────────────────────────── every frame ─────────────────────────────

  /** (After the hall: everybody's arms and the northern lights are ours now.) */
  update(dt: number): void {
    if (!this.here) {
      this.lamps.update(dt);
      return;
    }
    const { c } = this;
    this.hands(dt);
    this.run(dt);
    this.fuse.update(dt);
    this.box.update(dt);
    this.gazeFor -= dt;
    // (it glows until the last sparkler is out, and then a little)
    const bars = this.fire?.running ? this.fire.bar : this.mood === 'burn' ? 0 : 99;
    for (const g of this.guests) this.move(g, dt, bars);
    this.kurtNow(dt);
    this.shooters.update(dt);
    this.fire?.update(dt);
    this.lamps.update(dt);
    if (this.zorp > 0) this.rainbow(dt);
    if (this.free && !c.show.kurt.speaking && (this.quiet -= dt) < 0) {
      this.quiet = 55;
      // (as long as somebody is there to hear it)
      if (this.shooters.awake) {
        if (!this.jokes.length) this.jokes = [...F.more].sort(() => Math.random() - 0.5);
        this.tell(this.jokes.pop()!);
      }
    }
  }

  private move(g: Guest, dt: number, bars: number): void {
    const { fig } = g.star;
    const { stick } = g;
    g.next -= dt;
    // the sparkler: lit while somebody holds on, and it lasts a little into the show
    const want = this.mood === 'burn' ? (g.held && this.asked ? 1 : 0) : bars < 7 ? 0.8 : 0;
    g.lit += (want - g.lit) * damp(want > g.lit ? 9 : 2.4, dt);
    stick.k = g.lit;
    stick.root.visible = this.mood === 'burn' || g.lit > 0.02;
    stick.update(dt);
    if (g.lit > 0.2 && stick.root.visible) {
      stick.at(v);
      this.c.hall.glow.emit(v, { count: Math.max(1, Math.round(dt * 62 * g.lit + Math.random() * 0.5)), jitter: 0.03, spread: 2.1, colors: SPARKS, size: [0.04, 0.12], life: [0.14, 0.42], gravity: -3.4, drag: 1.4 });
    }

    const p = fig.root.position;
    let look = 0;
    let head = 0;
    if (this.mood === 'burn') {
      // all the way along with it, and then towards the box
      if (this.u === null) look = this.digit ? PI : -p.x * 0.02;
      else {
        this.fuse.at(this.u, v);
        look = Math.atan2(v.x - p.x, v.z - p.z);
        head = 0.3;
      }
      const w = Math.sin(this.c.time * 5.2 + g.n * 1.7);
      const k = g.lit;
      if (!fig.playing) fig.pose({ a0: [-0.15 - 0.5 * k, 0.2], a1: [lerp(-0.95, -2.35, k) + 0.1 * w * k, lerp(0.2, 0.42, k) + 0.12 * w * k], y: 0.03 * k * Math.abs(w), hx: head }, damp(11, dt));
    } else if (this.mood === 'us') {
      look = -p.x * 0.03;
      if (!fig.playing) fig.pose({ a0: [0, 0.16], a1: [0, 0.16], hx: -0.12 }, damp(8, dt));
    } else {
      if (g.next < 0) {
        g.next = rand(3, 6.5);
        g.star.act(pick(HAPPY), rand(1.3, 2.4));
        // most of the time they look up, now and then at each other or at us
        g.home = Math.random() < (this.free ? 0.6 : 0.85) ? PI + rand(-0.35, 0.35) : rand(-1.2, 1.2);
      }
      look = this.gazeFor > 0 ? Math.atan2(this.gaze.x - p.x, this.gaze.z - p.z) : g.home || PI;
      if (!fig.playing) fig.pose({ a0: [-0.1, 0.2], a1: g.lit > 0.05 ? [-2.35, 0.42] : [-0.1, 0.2], hx: -0.4 }, damp(8, dt));
      const back = Math.abs(wrap(look)) > PI / 2;
      if (back) fig.head.rotation.x = lerp(fig.head.rotation.x, -0.5, 0.8);
    }
    g.turn += wrap(look - g.turn) * damp(5, dt);
    fig.root.rotation.set(0, g.turn, 0);
  }

  /** Kurt flies there, leaning into it, and looks at whatever is worth looking at. */
  private kurtNow(dt: number): void {
    const { root } = this.c.show.kurt3d;
    const p = root.position;
    v.copy(this.kurtTo).sub(p);
    const far = v.length();
    p.addScaledVector(v, damp(clamp(5.5 - far * 0.12, 2.4, 5), dt));
    const talks = this.c.show.kurt.speaking;
    let turn = this.kurtTurn;
    // (at the fireworks he looks like everybody else: up)
    if (this.mood === 'sky' && !talks) turn = PI - 0.25;
    else if (this.mood === 'sky') turn = -0.32;
    else if (this.u !== null && this.kurtTo.distanceTo(KURT_STANDS) < 0.1) {
      this.fuse.at(this.u, v);
      turn = Math.atan2(v.x - p.x, v.z - p.z);
    }
    root.rotation.y += wrap(turn - root.rotation.y) * damp(3.4, dt);
    root.rotation.z += (clamp(-(this.kurtTo.x - p.x) * 0.05, -0.3, 0.3) - root.rotation.z) * damp(6, dt);
  }

  /** Zorp has promised to fly past. */
  private rainbow(dt: number): void {
    this.zorp -= dt;
    const { hall, world } = this.c;
    const at = hall.guests.saucer;
    if (at.x > 95) this.zorp = 0;
    // (a stripe of every colour behind him)
    for (const [i, color] of RAINBOW.entries()) {
      if (Math.random() > dt * 26) continue;
      world.fireworks.emit(v.set(at.x - 3, at.y + 1.6 - i * 0.8, at.z), { count: 3, speed: 0.9, size: 1.0, colors: [color], life: 2.3, grav: 0.05, drag: 1.2, sparkle: true });
    }
  }

  dispose(): void {
    this.fire?.stop();
    this.lamps.dispose();
    this.fuse.dispose();
    this.c.world.autoFireworksFlash = this.flashWas;
  }
}
