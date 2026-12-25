import '../styles/lake.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { NABOER, NYTAAR_TEKST as T, RULLE as R, TAVLER } from '../content/nytaar.ts';
import type { Snap } from '../engine/album.ts';
import { DEFAULT_INTENSITY, type SfxName } from '../engine/audio.ts';
import { FONT_BOOK, fontsReady } from '../engine/fonts.ts';
import type { PadEvent } from '../engine/input.ts';
import { newYear } from '../engine/newyear.ts';
import { Scene } from '../engine/scene.ts';
import { Script } from '../engine/script.ts';
import { clamp, ease as E, esc, lerp, pick } from '../engine/util.ts';
import { rehearse } from '../games/final/rehearse.ts';
import { UP } from '../games/kit.ts';
import { Particles } from '../games/race/fx.ts';
import { Build, shot, type Shot } from '../games/worlds/kit.ts';
import { breathe } from '../magi/print.ts';
import type { SayOpts } from '../ui/kurt.ts';
import { Lens } from './gala/lens.ts';
import { CONFETTI } from './gala/hall.ts';
import { print, thumb } from './gala/snaps.ts';
import { Keepsakes } from './keepsakes.ts';
import { banner, bannerFonts, hooks, nameTag, portrait, Sheet } from './lake/hang.ts';
import { Hearts } from './lake/hearts.ts';
import { at, LAMPS, SPAN } from './lake/lake.ts';
import { Leader } from './lake/leader.ts';
import { Mum } from './lake/mum.ts';
import { Neighbours, PLACES, placeOf, type Who } from './lake/neighbours.ts';
import { Parade } from './lake/parade.ts';
import { leavePlace, type Place, takePlace } from './lake/place.ts';
import { Pride } from './lake/pride.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE CREDITS. Nobody reads credits, so these have to be walked past: Kurt has
//  hung them round a frozen lake, between the pictures of the evening, and the
//  family goes round it with torches and sparklers.
//
//    1 An old film counts down (and hides that a lake is being built).
//    2 "Everything this evening was made by an AI" – and the lamps go on.
//    3 The walk. Every button is a heart for the picture one likes best.
//    4 The picture of the year.
//    5 The end. Or so one thinks.
//
//  "Next" cuts Kurt short; pressed again right after it jumps to the next part.
// ─────────────────────────────────────────────────────────────────────────────

/** What hangs in each span, from the tower and round to the right: T = a sign, P = a picture. */
const PLAN: Record<number, 'T' | 'P'> = {
  3: 'T', 4: 'P', 5: 'T', 6: 'P', 8: 'T', 9: 'P', 10: 'T', 11: 'P', 13: 'T', 14: 'P', 15: 'T', 17: 'P', 18: 'T', 19: 'T', 20: 'P', 22: 'T', 23: 'P', 24: 'T', 26: 'P', 27: 'T', 28: 'T',
};
const PHOTOS = Object.values(PLAN).filter((k) => k === 'P').length;
/** The walk: where the camera looks at first and last, and how fast it gets on (radians a second). */
const ROUND = { from: 0.46, to: 5.99, speed: 0.045 };
/** Where the first one in the procession starts, and how many units a second they walk. */
const START = 0.21 * 42.2;
const PACE = 2.43;
/** How far off the middle of the screen a picture still gets the hearts (radians). */
const REACH = 0.3;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));
/** What one sees from out on the ice at an angle. */
const view = (a: number): Shot => {
  const pos = at(a, 23, 2.8);
  return { pos, look: pos.clone().add(at(a, 20, 1.22)), fov: 42 };
};

const HEAD: Shot = shot([4.4, 2.3, -31.2], [8.6, 3.5, -43], 40);
const WIDE: Shot = shot([-4, 5.5, 24], [6, 12, -50], 50);
const CRANE: Shot = shot([-3, 14, 34], [1.5, 3, -30], 46);
/** The last place: the frame to the left, the tower to the right of it, and everybody around. */
const FAMILY: Shot = shot([0.4, 3, 9.5], [0.6, 7.5, -20], 43);
/** … and from a bit further away, when somebody very big has come along. */
const FINAL: [Shot, Shot] = [shot([-0.4, 3, 11.6], [-0.7, 8.8, -20], 46), shot([-0.8, 3.3, 14.2], [-0.8, 9.6, -20], 45)];
const FRAME = { x: -3.6, z: -12, turn: 0.12 };
/** Somebody behind the wood, with the little one in front of it. */
const WOOD: [Shot, Shot] = [shot([-5, 2.5, 1.5], [-19.5, 5.4, -12], 42), shot([-5.8, 2.6, 0.7], [-20.3, 6.7, -12.8], 41)];
/** The torches' light when everybody stands on the ice (not too near the velvet: it's red enough). */
const OUT = new THREE.Vector3(2, 7, -2.5);
const MUM_AT = { a: -0.9, r: 104, deep: -46, high: -4 };

const v = new THREE.Vector3();

interface Pic {
  sheet: Sheet;
  snap: Snap | null;
}

export class Credits extends Scene {
  // (while the film runs there's nothing behind it: the lake appears when all of it is ready)
  override mode: 'off' | 'world' = 'off';
  override level = 5;
  override showScores = false;

  readonly script = new Script();
  /** The host may go on. */
  over = false;
  private place: Place | null = null;
  private parade!: Parade;
  private neighbours!: Neighbours;
  private pride!: Pride;
  private hearts!: Hearts;
  private mum: Mum | null = null;
  private lens!: Lens;
  private leader: Leader | null = null;
  private keep!: Keepsakes;
  private bits!: Particles;
  private confetti!: Particles;
  private sheets: Sheet[] = [];
  private pics: Pic[] = [];
  private built = false;
  /** The angle the camera looks at on the walk (null = it's somewhere else). */
  private ca: number | null = null;
  /** … and then it's this way that one sees some neighbours. */
  private around: number | null = null;
  /** Where the torches' light goes, and what everybody looks at. */
  private readonly lamp = new THREE.Vector3(9, 4, -40);
  private readonly eyes = new THREE.Vector3();
  /** How much light there is on what hangs on the ropes. */
  private lit = 0.24;
  private lastNext = -9;
  private lingering = false;
  /** What the buttons are good for. */
  private pads: 'off' | 'hearts' | 'drum' | 'hop' = 'off';
  private roll = 0;
  private readonly pressed = new Map<string, number>();
  private hint!: HTMLElement;
  private iris!: HTMLElement;
  private end!: HTMLElement;
  private bubble!: HTMLElement;
  private clock!: HTMLElement;
  private flashK = 0;
  private white!: HTMLElement;
  private t = 0;

  // ───────────────────────────── in and out ─────────────────────────────

  override enter(): void {
    const { show } = this;
    show.audio.setMusic(null, 0.6);
    show.input.perTeam = 2;
    show.kurt.setLook('none');
    this.lens = new Lens(this.world.camera);
    this.lens.sway = 0.04;
    this.iris = this.html('cr-iris');
    this.end = this.html('cr-end', `<b>${esc(T.end)}</b>`);
    this.white = this.html('cr-flash');
    this.hint = this.html('cr-hint', `<i>❤️</i><span>${esc(T.vote)}</span>`);
    this.bubble = this.html('cr-bubble');
    this.clock = this.html('cr-clock');
    this.leader = new Leader(this.root);
    this.keep = new Keepsakes(show, this.html('cr-keep'));
    void this.script.run(() => this.evening());
    void this.build().catch((e) => {
      console.error(e);
      // (no lake: the film stays stuck, but "Next" goes on to midnight)
      this.over = true;
    });
  }

  override exit(): void {
    const { show } = this;
    this.script.stop();
    if (this.place) leavePlace(this.place);
    if (this.built) {
      this.parade.dispose();
      this.pride.dispose();
      this.hearts.dispose();
    }
    for (const s of this.sheets) s.dispose();
    show.kurt3d.puppet(null);
    show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    LAMPS.uLampOn.value = 1;
    this.world.camera.fov = 50;
    this.world.camera.updateProjectionMatrix();
  }

  /** All of it, a piece at a time: the film goes on running in between. */
  private async build(): Promise<void> {
    const { show, world } = this;
    const gone = () => !this.alive;
    await Promise.all([bannerFonts(), fontsReady(`700 ${FONT_BOOK}`, `400 ${FONT_BOOK}`)]);
    await this.breathe();
    if (gone()) return;
    world.spectacle.clear();
    const place = (this.place = takePlace(show));
    place.clock = () => newYear.now();
    LAMPS.uLampOn.value = 0;
    const mats = place.lake.mats;
    await this.breathe();
    if (gone()) return;
    this.neighbours = new Neighbours();
    for (const step of this.neighbours.build()) {
      step();
      await this.breathe();
      if (gone()) return;
    }
    const kurt = show.kurt3d;
    kurt.reset();
    kurt.root.visible = true;
    const met = !!show.state.get('boss.done', false);
    this.parade = new Parade(show, mats, met);
    this.parade.head = START;
    await this.breathe();
    if (gone()) return;
    this.pride = new Pride(mats, place.tower.gold, FRAME.x, FRAME.z, FRAME.turn);
    this.hearts = new Hearts();
    this.hearts.onHit = (s, p, c) => this.heartHit(s, p, c);
    this.bits = new Particles(700, 'glow', 1, 26);
    this.confetti = new Particles(900, 'confetti', 1, 22);
    this.confetti.vivid(true);
    this.confetti.floor = 0.09;
    await this.breathe();
    if (gone()) return;

    // ── what hangs on the ropes ──
    const prints = await this.prints();
    if (gone()) return;
    let [t, p] = [0, 0];
    for (const [span, kind] of Object.entries(PLAN)) {
      const a = Number(span) * SPAN;
      if (kind === 'T') {
        const text = TAVLER[t++];
        if (text) this.sheets.push(new Sheet(banner(show, text), 'banner', a));
      } else {
        const { canvas, snap } = prints[p++ % prints.length];
        const sheet = new Sheet(canvas, 'photo', a);
        this.sheets.push(sheet);
        this.pics.push({ sheet, snap });
      }
      await this.breathe();
      if (gone()) return;
    }
    for (const who of Object.keys(PLACES) as Who[]) this.sheets.push(new Sheet(nameTag(NABOER[who][0], NABOER[who][1]), 'tag', placeOf(who)));
    const b = new Build();
    hooks(b, mats, this.sheets);
    const rope = new THREE.Group();
    b.into(rope);
    rope.add(...this.sheets.map((s) => s.mesh));
    if (met) this.mum = place.mother();
    await this.breathe();
    if (gone()) return;

    this.add3D(this.neighbours.root);
    this.add3D(this.parade.root);
    this.add3D(this.pride.root);
    this.add3D(rope);
    this.add3D(this.hearts.mesh);
    this.add3D(this.bits.points);
    this.add3D(this.confetti.points);
    if (this.mum) {
      this.mum.stand(MUM_AT.a, MUM_AT.r, MUM_AT.deep);
      this.mum.root.visible = true;
      this.mum.update(0);
    }
    place.thrift(this.parade.root, this.neighbours.root, kurt.root, ...(this.parade.kede ? [this.parade.kede.little.root] : []));
    this.lens.cut(HEAD);
    this.lens.update(0);
    for (const s of this.sheets) show.stage.renderer.initTexture(s.mesh.material.uniforms.tPic.value as THREE.Texture);
    await show.stage.prepare(world.scene, world.camera);
    if (gone()) return;
    rehearse(show.stage.renderer, world.scene, world.content, world.camera);
    if (this.mum) this.mum.root.visible = false;
    this.built = true;
  }

  /** Let the film have a turn. (Two, or a slow computer would only paint half of it.) */
  private async breathe(): Promise<void> {
    await breathe();
    await breathe();
  }

  /** The evening's best pictures; if there weren't enough, Kurt has taken some himself. */
  private async prints(): Promise<{ canvas: HTMLCanvasElement; snap: Snap | null }[]> {
    const { album } = this.show;
    const out: { canvas: HTMLCanvasElement; snap: Snap | null }[] = [];
    try {
      await album.ready;
      for (const s of album.best(PHOTOS)) {
        const canvas = await print(album, s, 880);
        await this.breathe();
        if (!this.alive) return out;
        if (canvas) out.push({ canvas, snap: s });
      }
    } catch (e) {
      console.warn('Billederne kunne ikke hentes', e);
    }
    // (the best ones shouldn't all hang next to each other)
    const [first, ...rest] = out;
    const list = first ? [rest[3] ?? first, ...out.filter((x) => x !== (rest[3] ?? first))] : [];
    for (let i = 0; list.length < PHOTOS; i++) {
      list.push({ canvas: i === 1 ? thumb(880) : portrait(this.show, i), snap: null });
      await this.breathe();
      if (!this.alive) return list;
    }
    return list;
  }

  // ───────────────────────────── the evening ─────────────────────────────

  private async evening(): Promise<void> {
    const { script } = this;
    await this.film();
    await script.part(() => this.thanks(), () => this.thanked());
    await script.part(() => this.round(), () => this.rounded());
    await script.part(() => this.together(), () => this.assembled());
    await script.part(() => this.photoOfTheYear(), () => this.chosen());
    await script.part(() => this.theEnd(), () => this.ended());
    if (this.mum) await script.part(() => this.mother(), () => this.motherStays());
    this.keep.offer();
    this.pads = 'hop';
    this.over = true;
    this.show.state.set('credits.done', true);
    this.clock.classList.add('on');
    this.lens.go(FINAL[1], 18, E.inOutSine);
  }

  sound(name: SfxName, o: { vol?: number; pitch?: number; delay?: number } = {}): void {
    this.show.audio.play(name, o);
  }
  async talk(line: string, o: SayOpts = {}): Promise<void> {
    let done = false;
    void this.show.kurt.say(line, { look: 'none', ...o }).then(() => (done = true));
    await this.script.pause(90, () => done);
  }
  /** Once: Kurt stops talking. Again: on to the next part. */
  override next(): boolean {
    if (this.over) return false;
    const { kurt } = this.show;
    if (this.lingering && !kurt.speaking) {
      this.lingering = false;
      return true;
    }
    const again = this.time - this.lastNext < 2;
    this.lastNext = again ? -9 : this.time;
    kurt.skip();
    if (again) {
      this.lingering = false;
      kurt.hide();
      this.script.skip();
    }
    return true;
  }
  override onKey(e: KeyboardEvent): boolean {
    return this.keep.onKey(e);
  }

  // ───────────────────────────── 1 · the film ─────────────────────────────

  private async film(): Promise<void> {
    const { script } = this;
    const film = this.leader!;
    this.show.stage.bars(1, '#140c04');
    const rattle = script.each(this.every(1, () => this.sound('projector', { vol: 0.8 })));
    this.sound('clunk', { vol: 0.6 });
    for (const n of [5, 4, 3, 2]) {
      film.n = n;
      if (n === 3) script.aside(() => script.glide(1.75, (k) => (film.shadow = k), E.linear, 0.1).then(() => void (film.shadow = -1)));
      if (n === 3) this.sound('squeak', { vol: 0.35, delay: 0.5 });
      if (n === 2) this.sound('beep', { vol: 0.35, pitch: 1.1 });
      await script.glide(n === 2 && !this.built ? 0.5 : 1, (k) => (film.sweep = k), E.linear);
    }
    // the lake isn't quite finished: then the film has got stuck, that's all
    for (let i = 0; !this.built; i++) {
      film.stuck = true;
      film.sweep = 0.5;
      await script.pause(i ? 1.5 : 0.8, () => this.built);
      if (this.built) break;
      film.jolt = 1;
      this.sound('clunk', { vol: 0.9, pitch: 0.8 + (i % 3) * 0.1 });
      this.sound('rattle', { vol: 0.5, delay: 0.08 });
    }
    film.stuck = true;
    film.n = 2;
    rattle();
    this.world.update(1 / 60);
    this.mode = 'world';
    this.show.stage.setMode('world');
    this.pose();
    this.lens.cut(HEAD, shot([5.2, 2.5, -32.6], [8.8, 3.6, -43], 39), 14);
    this.sound('sizzle', { vol: 0.8 });
    this.sound('crackle', { vol: 0.35, delay: 0.5 });
    await script.pause(0.35);
    // (outside the picture it's still dark in the cinema, but not when it's gone)
    let light = false;
    await script.glide(1.5, (k) => {
      film.burn = k;
      if (k < 0.4 || light) return;
      light = true;
      this.show.stage.bars(0, '', 0.35);
    }, E.inQuad);
    film.remove();
    this.leader = null;
  }

  /** Something that is done again every so many seconds. */
  private every(secs: number, fn: () => void): (dt: number) => void {
    let t = 0;
    return (dt) => {
      if (t <= 0) {
        fn();
        t += secs;
      }
      t -= dt;
    };
  }

  // ───────────────────────────── 2 · thank you ─────────────────────────────

  /** Everybody stands in a row and waits. */
  private pose(): void {
    this.parade.head = START;
    this.lamp.set(7, 5.5, -33.5);
    this.parade.moving = 0;
    this.lit = 0.24;
    const { kurt } = this.parade;
    kurt.to.copy(HEAD.pos);
    kurt.talk = 1;
  }

  private async thanks(): Promise<void> {
    const { script, show, parade } = this;
    const { kurt } = parade;
    show.audio.setMusic('hjem', 0.1);
    show.audio.setIntensity(0.05, 0);
    await script.pause(0.9);
    kurt.wave = 2.6;
    show.kurt3d.setMood('happy', 4);
    await this.talk(LINES.outro1);
    this.lens.cut(WIDE, shot([-2.5, 5, 21], [6.5, 12.5, -50], 48), 14);
    kurt.to.copy(WIDE.pos);
    this.lamp.copy(at(0.05, 40, 5));
    await this.talk(LINES.outro2, { hold: 0.3 });
    show.kurt.hide();

    // ── light: from the tower, and both ways round ──
    await script.pause(0.35);
    this.sound('clunk', { vol: 1 });
    this.sound('poweron', { vol: 0.8 });
    let last = 0;
    script.aside(() => script.glide(3.4, (k) => (this.lit = lerp(0.24, 1, k)), E.inOutSine, 0.5));
    script.aside(() => script.glide(3.6, (k) => {
      LAMPS.uLampOn.value = k;
      const n = Math.floor(k * 15);
      if (n === last) return;
      last = n;
      this.sound('sparkle', { vol: 0.24, pitch: 0.7 + n * 0.055 });
      this.sound('click', { vol: 0.4, pitch: 0.8 + n * 0.03 });
    }, E.inOutSine));
    this.lens.go(shot([0, 7.5, 26], [3, 9, -40], 54), 4.2);
    show.audio.setIntensity(0.3, 3);
    await script.pause(2.6);
    for (const f of parade.family) f.fig.mood('wow', 3);
    parade.kurt.talk = 0;
    parade.walk(true);
    this.sound('whistle', { vol: 0.35 });
    await this.talk(R.walk, { hold: 0.2 });
    show.kurt.hide();
  }
  private thanked(): void {
    LAMPS.uLampOn.value = 1;
    this.lit = 1;
    this.parade.kurt.talk = 0;
    this.parade.walk(true);
    if (this.show.audio.beats() === null) this.show.audio.setMusic('hjem', 0.2);
    this.show.audio.setIntensity(0.35, 1);
  }

  // ───────────────────────────── 3 · the walk ─────────────────────────────

  private async round(): Promise<void> {
    const { script, lens, show, parade } = this;
    const { audio } = show;
    // (from wherever it is to the first sign: the procession has a head start)
    parade.head = Math.max(parade.head, START);
    lens.go(view(ROUND.from), 5.2, E.inOutCubic);
    this.lamp.copy(at(ROUND.from, 41, 4));
    this.pads = 'hearts';
    await script.pause(5.2);
    let ca = ROUND.from;
    script.each((dt) => {
      ca = Math.min(ROUND.to, ca + ROUND.speed * dt);
      this.ca = ca;
      lens.cut(view(ca));
      this.lamp.copy(at(ca, 41, 4));
    });
    this.ca = ca;
    const until = (a: number) => script.pause(300, () => ca >= a);
    const hello = async (who: Who, line: string) => {
      await until(placeOf(who) - 0.15);
      this.neighbours.list.find((n) => n.who === who)?.greet();
      this.sound(who === 'misser' ? 'meow' : who === 'borge' ? 'growl' : who === 'zorp' ? 'zap' : who === 'viggo' ? 'boing' : 'splash', { vol: 0.4 });
      await this.talk(line, { hold: 0.4 });
      show.kurt.hide();
    };
    await until(4 * SPAN - 0.12);
    this.hint.classList.add('on');
    await this.talk(R.vote, { hold: 0.2 });
    show.kurt.hide();
    await until(5 * SPAN);
    this.hint.classList.remove('on');
    audio.setIntensity(0.42, 4);
    await hello('borge', R.borge);
    await until(9 * SPAN);
    audio.setIntensity(0.58, 4);
    await hello('misser', R.misser);
    await hello('zorp', R.zorp);
    audio.setIntensity(0.66, 4);
    this.hint.classList.add('on');
    await until(18 * SPAN);
    this.hint.classList.remove('on');
    await hello('viggo', R.viggo);
    audio.setIntensity(0.8, 4);
    await hello('birthe', R.birthe);
    await until(ROUND.to - 0.02);
  }
  private rounded(): void {
    this.ca = null;
    this.hint.classList.remove('on');
    this.show.kurt.hide();
    this.show.audio.setIntensity(0.8, 0.5);
  }

  /** They come out on the ice, and something is already standing there. */
  private async together(): Promise<void> {
    const { script, lens, parade } = this;
    this.pads = 'hearts';
    lens.cut(CRANE, FAMILY, 12.5, E.inOutSine);
    this.lamp.copy(OUT);
    // (they've been walking faster than we have: so that one sees them arrive, they're put where they'd have to be)
    parade.head = parade.whole - 34;
    parade.walk(true);
    await script.pause(20, () => parade.there);
    await script.pause(0.8);
  }
  private assembled(): void {
    this.parade.head = this.parade.whole;
    this.parade.walk(false);
    this.parade.moving = 0;
    this.lamp.copy(OUT);
    this.lens.go(FAMILY, 1.6);
    this.pads = 'off';
  }

  // ───────────────────────────── 4 · the picture of the year ─────────────────────────────

  /** The one with the most hearts; the album's own favourite if nobody has voted. */
  private get winner(): Pic {
    return this.pics.reduce((a, b) => (b.sheet.hearts > a.sheet.hearts ? b : a), this.pics[Math.min(1, this.pics.length - 1)]);
  }

  private async photoOfTheYear(): Promise<void> {
    const { script, show, parade, pride, lens } = this;
    const { audio } = show;
    const kurt = show.kurt3d;
    const best = this.winner;
    const votes = best.sheet.hearts;
    audio.setIntensity(0.05, 0.8);
    await script.pause(0.7);
    parade.kurt.wave = 1.6;
    await this.talk(votes ? R.photo1 : R.photoNone, { hold: 0.1 });
    show.kurt.hide();

    // ── whoever has a controller plays the drum ──
    audio.setMusic(null, 0.4);
    this.pads = 'drum';
    this.roll = 0;
    lens.go(shot([-1.2, 3.4, 5.6], [-1.9, 6.4, -14], 43), 3.4, E.inOutSine);
    const beat = script.each(this.every(0.085, () => {
      const k = clamp(this.roll);
      this.sound('drum', { vol: 0.2 + k * 0.45, pitch: 0.9 + k * 0.4 + Math.random() * 0.06 });
      parade.kede?.hit();
      lens.shake(0.02 + k * 0.05);
    }));
    // (he flies up to the corner of the cloth meanwhile)
    parade.kurt.free = true;
    const from = kurt.root.position.clone();
    const corner = new THREE.Vector3(1.75, 5.1, -10.2);
    kurt.puppet({ armL: [0.4, 0.3, 1], armR: [0.35, 2.75, 1.15], lean: -0.05, roll: 0, turn: -0.5, nod: -0.2 });
    script.aside(() => script.glide(1.7, (k) => {
      kurt.root.position.lerpVectors(from, corner, k);
      kurt.root.position.y += Math.sin(k * Math.PI) * 0.7;
      kurt.root.rotation.y = lerp(-0.2, -0.75, k);
    }, E.inOutCubic, 0.4));
    let t = 0;
    script.each((dt) => {
      t += dt;
      this.roll = Math.min(1, this.roll + dt * 0.17);
    });
    await script.pause(5.4, () => t > 2.8 && this.roll >= 1);
    beat();
    this.pads = 'hearts';
    this.sound('cymbal', { vol: 0.8 });

    // ── away with it ──
    const { drape } = pride;
    const hand = new THREE.Vector3();
    drape.grab(0.94);
    kurt.setMood('brave', 1.4);
    script.each(() => {
      if (!drape.mesh.visible || !holding) return;
      kurt.handR.getWorldPosition(hand);
      drape.pull(drape.mesh.worldToLocal(hand));
    });
    let holding = true;
    this.sound('whoosh', { vol: 1, pitch: 0.7 });
    this.sound('flap', { vol: 0.8, delay: 0.12 });
    const rest = new THREE.Vector3(6.4, 0.9, -8.2);
    const a = kurt.root.position.clone();
    await script.glide(0.95, (k) => {
      kurt.root.position.lerpVectors(a, rest, k);
      kurt.root.position.y += Math.sin(k * Math.PI) * 2.6;
      kurt.root.rotation.y = lerp(-0.75, -0.35, k);
    }, E.inOutCubic);
    holding = false;
    drape.letGo();
    kurt.puppet({ armL: [0.6, 1.9, 1], armR: [0.6, 1.9, 1], lean: 0, roll: 0, turn: 0, nod: 0 });
    // … and there's nothing in it
    this.sound('scratch', { vol: 0.9 });
    kurt.setMood('wow', 2.4);
    for (const f of parade.family) f.fig.mood(pick(['wow', 'neutral', 'wow'] as const), 2.2);
    await script.pause(0.7);
    this.sound('crickets', { vol: 0.6 });
    await script.pause(1.5);

    // ── it comes from behind us ──
    await this.fly(best);
    pride.write(votes || null);
    await script.pause(0.25);
    audio.setMusic('hjem', 0.05);
    audio.setIntensity(1, 0);
    parade.kurt.wave = 3;
    kurt.puppet(null);
    parade.kurt.free = false;
    kurt.root.position.copy(parade.kurt.p);
    await script.pause(1.1);
    await this.talk(R.photo2, { hold: 0.4 });
    show.kurt.hide();
    const rain = script.each((dt) => {
      if (Math.random() < dt * 9) this.shower(1);
    });
    await this.linger(9);
    rain();
  }

  /** The winning picture leaves its pegs, flies in over everybody's heads, and hits the frame. */
  private async fly(best: Pic): Promise<void> {
    const { script, pride, lens, parade } = this;
    const { mesh } = best.sheet;
    const u = mesh.material.uniforms;
    const to = new THREE.Vector3();
    const size = pride.place(best.sheet, to);
    const cam = lens.shot.pos;
    const from = new THREE.Vector3(cam.x + 7, cam.y + 5.5, cam.z + 9);
    const via = new THREE.Vector3(3.5, 17, -4);
    this.sound('swoosh-up', { vol: 0.8, pitch: 0.7 });
    for (const f of parade.family) {
      f.fig.play('cheer');
      f.fig.mood('happy', 6);
    }
    mesh.rotation.set(0, 0, 0);
    await script.glide(1.55, (k) => {
      const [x, y, z] = [(1 - k) * (1 - k), 2 * k * (1 - k), k * k];
      mesh.position.set(from.x * x + via.x * y + to.x * z, from.y * x + via.y * y + to.y * z, from.z * x + via.z * y + to.z * z);
      mesh.rotation.set((1 - k) * 1.1 * Math.sin(k * 9), FRAME.turn + (1 - k) * (1 - k) * Math.PI * 3, (1 - k) * 0.9 * Math.sin(k * 7 + 1));
      mesh.scale.setScalar(size * (0.72 + 0.28 * k));
      u.uWind.value = 2.6 * (1 - k);
    }, E.inOutSine);
    this.inFrame(best);
    // ── bang ──
    pride.bang(1);
    lens.shake(0.75);
    this.sound('slap', { vol: 1, pitch: 0.7 });
    this.sound('boom', { vol: 0.8 });
    this.sound('tada', { vol: 0.8, delay: 0.1 });
    this.sound('cheer', { vol: 0.8, delay: 0.15 });
    this.flash(0.55);
    pride.shine = 1;
    for (let i = 0; i < 4; i++) this.shower(1);
    const { middle } = pride;
    this.confetti.emit(middle, { count: 260, jitter: 2.4, spread: 9, vel: v.set(0, 7, 5), colors: [...CONFETTI], size: [0.14, 0.32], life: [2.4, 5], gravity: -6, drag: 1.4 });
    this.bits.emit(middle, { count: 90, jitter: 3, spread: 8, vel: v.set(0, 3, 4), colors: ['#ffd98a', '#ffb04a', '#fff3d0'], size: [0.12, 0.4], life: [0.4, 1.2], gravity: -3, drag: 2 });
  }

  /** Where it stays. */
  private inFrame({ sheet }: Pic): void {
    const { pride } = this;
    const { mesh } = sheet;
    if (mesh.parent === pride.root) return;
    sheet.still = true;
    const size = pride.place(sheet, mesh.position);
    pride.root.add(mesh);
    pride.root.worldToLocal(mesh.position);
    mesh.rotation.set(0, 0, 0);
    mesh.scale.setScalar(size);
    mesh.material.uniforms.uWind.value = 0;
    mesh.material.uniforms.uSwing.value = 0;
    // (the number is on the plaque now)
    for (const o of mesh.children) o.visible = false;
  }

  private chosen(): void {
    const { pride, parade, show } = this;
    const best = this.winner;
    this.inFrame(best);
    pride.write(best.sheet.hearts || null);
    pride.shine = 1;
    pride.drape.mesh.visible = !pride.drape.held;
    parade.kurt.free = false;
    show.kurt3d.puppet(null);
    show.kurt.hide();
    if (show.audio.beats() === null) show.audio.setMusic('hjem', 0.1);
    show.audio.setIntensity(0.7, 0.5);
    this.lens.go(FAMILY, 1.4);
    this.pads = 'hearts';
    if (best.snap) show.state.set('credits.photo', best.snap.id);
  }

  // ───────────────────────────── 5 · the end ─────────────────────────────

  /** Something to look at, until they've seen enough: the host presses once, or it takes that long. */
  private async linger(secs: number): Promise<void> {
    this.lingering = true;
    await this.script.pause(secs, () => !this.lingering);
    this.lingering = false;
  }

  private async theEnd(): Promise<void> {
    const { script, show, parade } = this;
    show.audio.setIntensity(0.2, 2);
    parade.kurt.wave = 3;
    await this.talk(R.bye, { hold: 0.2 });
    show.kurt.hide();
    show.audio.setMusic(null, 1.8);
    this.sound('swoosh-up', { vol: 0.5, pitch: 0.6 });
    await this.close(1.5);
    this.end.classList.add('on');
    this.sound('bell', { vol: 0.5, pitch: 0.75 });
    await script.pause(2.6);
    if (!this.mum) return;
    // (that was what we thought)
    for (let i = 0; i < 3; i++) {
      this.sound('giant', { vol: 0.45 + i * 0.25 });
      this.jump(0.4 + i * 0.35);
      await script.pause(i === 2 ? 0.9 : 1.25);
    }
  }
  private ended(): void {
    this.end.classList.remove('on', 'jump');
    this.show.kurt.hide();
    if (!this.mum) {
      this.wide(1);
      this.show.audio.setMusic('hjem', 1);
      this.show.audio.setIntensity(0.3, 0);
    } else this.wide(0);
  }

  /** The card jumps on the table. */
  private jump(k: number): void {
    this.end.style.setProperty('--k', String(k));
    this.end.classList.remove('jump');
    void this.end.offsetWidth;
    this.end.classList.add('jump');
  }

  /** The iris of an old film: 1 = open, 0 = shut. */
  private wide(k: number, x = 960, y = 560): void {
    this.iris.style.display = k >= 1 ? 'none' : 'block';
    // (its darkness goes on outside the 16:9 picture)
    this.root.classList.toggle('wide', k < 1);
    this.iris.style.setProperty('--r', `${Math.max(0, k) * 1250}px`);
    this.iris.style.setProperty('--x', `${x}px`);
    this.iris.style.setProperty('--y', `${y}px`);
  }
  private async close(secs: number): Promise<void> {
    const { show, script } = this;
    const p = show.stage.project(show.kurt3d.root.getWorldPosition(v).add(new THREE.Vector3(0, 2.4, 0)), this.world.camera);
    // (it stops for a moment, so that he can wave through the hole)
    await script.glide(secs * 0.62, (k) => this.wide(lerp(1, 0.11, k), p.x, p.y), E.inOutCubic);
    await script.pause(0.55);
    await script.glide(secs * 0.25, (k) => this.wide(lerp(0.11, 0, k), p.x, p.y), E.inQuad);
  }

  // ───────────────────────────── somebody has come to fetch the little one ─────────────────────────────

  private async mother(): Promise<void> {
    const { script, show, lens, parade } = this;
    const mum = this.mum!;
    const kede = parade.kede!;
    const kurt = show.kurt3d;
    mum.root.visible = true;
    lens.cut(...WOOD, 20);
    this.lamp.set(-3, 8, 3);
    this.around = MUM_AT.a;
    // everybody looks that way
    for (const f of parade.family) {
      f.spot.turn = Math.atan2(mum.root.position.x - f.p.x, mum.root.position.z - f.p.z) + 0.5;
      f.fig.mood('wow', 12);
    }
    kede.spot.turn = -1.5;
    kede.free = true;
    kede.little.mood('look');
    await script.glide(0.8, (k) => this.wide(k, 700, 430), E.outCubic);
    this.wide(1);
    // ── thud. Thud. THUD ──
    const foot = async (y: number) => {
      const y0 = mum.root.position.y;
      this.sound('giant', { vol: 1 });
      lens.shake(0.6);
      show.input.rumble('kids', 0.9, 0.5, 220);
      show.input.rumble('adults', 0.9, 0.5, 220);
      this.snowfall();
      parade.jump(0.7);
      await script.glide(0.42, (k) => (mum.root.position.y = lerp(y0, y, k)), E.outBack);
      await script.pause(0.42);
    };
    await foot(-34);
    script.aside(async () => {
      await this.talk(R.quake, { hold: 0.1 });
      show.kurt.hide();
    });
    await foot(-26);
    await foot(-18);
    await script.pause(8, () => !show.kurt.speaking);
    this.sound('braam', { vol: 0.8 });
    mum.kede.face.set('look');
    await foot(MUM_AT.high);
    await script.pause(0.5);
    // ── "nååå, der er du!" ──
    mum.kede.face.set('happy');
    mum.wave(0);
    kurt.setMood('wow', 4);
    kede.little.mood('scared');
    await this.speak(R.mum1);
    mum.pose();
    mum.kede.face.set('look');
    mum.point();
    mum.eyes.copy(this.place!.tower.dialAt);
    script.aside(async () => {
      await script.pause(1.4);
      mum.eyes.set(-6, 3, -6);
      mum.pose();
      kede.little.mood('sorry');
    });
    await this.speak(R.mum2);
    // ── it has been well brought up ──
    lens.go(shot([-6.6, 2.6, -0.4], [-13.4, 4.9, -7.9], 40), 1.3);
    await script.pause(0.7);
    kede.little.mood('happy');
    kede.little.cheer();
    this.sound('pop', { vol: 0.7 });
    this.says(T.thanks, 1.15);
    await script.pause(2.1);
    kede.spot.turn = -1.75;
    kede.little.mood('sorry');
    kede.little.kede.hands[0].set(-4, 15, 9);
    kede.little.kede.hands[1].set(4, 15, 9);
    this.sound('squeak', { vol: 0.5, pitch: 1.3 });
    this.says(T.please);
    await script.pause(2.3);
    this.says(null);
    // ── hm ──
    lens.go(WOOD[1], 1.2);
    mum.kede.face.set('huh');
    await script.pause(0.7);
    mum.eyes.set(2, 4, 6);
    let party = false;
    script.aside(async () => {
      await script.pause(60, () => this.show.kurt.mouth > 0.02);
      await script.pause(3.4);
      mum.kede.face.set('happy');
      mum.party();
      this.sound('pop', { vol: 0.9, pitch: 0.7 });
      this.sound('hooter', { vol: 0.7, delay: 0.12 });
      party = true;
    });
    await this.speak(R.mum3);
    if (!party) mum.party();
    mum.kede.face.set('happy');
    kede.little.mood('happy');
    kede.little.cheer();
    parade.jump(1.2);
    this.sound('cheer', { vol: 0.5 });
    await script.pause(0.7);

    // ── and then she stands in the middle of the picture. She doesn't fit in at the edge ──
    this.settle();
    lens.cut(FINAL[0], FINAL[1], 14);
    this.lamp.copy(OUT);
    // (nearer to the town she stands in much more light)
    mum.light.value = 0.4;
    const from = 0.98;
    mum.stand(-from, Mum.HOME.r);
    for (let i = 0; i < 3; i++) {
      void mum.tramp(0.5);
      await script.glide(0.5, (k) => mum.stand(-lerp(from, -Mum.HOME.a, (i + k) / 3), Mum.HOME.r, Math.sin(k * Math.PI) * 2.4), E.inOutSine);
      this.sound('giant', { vol: 1 });
      lens.shake(0.55);
      show.input.rumble('kids', 0.8, 0.5, 200);
      show.input.rumble('adults', 0.8, 0.5, 200);
      parade.jump(0.6 + i * 0.2);
      await script.pause(0.12);
    }
    mum.wave(0);
    for (const f of parade.family) f.fig.play('cheer');
    this.sound('cheer', { vol: 0.8 });
    show.audio.setMusic('hjem', 0.3);
    show.audio.setIntensity(0.9, 0);
    for (let i = 0; i < 6; i++) this.shower(1);
    let t = 0;
    script.each((dt) => mum.wave((t += dt)));
    await script.pause(3);
  }

  /** Everybody turns back to us, and the little one gets on with its drum. */
  private settle(): void {
    this.around = null;
    const { kede, family } = this.parade;
    if (kede) {
      kede.free = false;
      kede.spot.turn = 0.5;
      kede.little.mood('happy');
    }
    family.forEach((f) => (f.spot.turn = f.p.x < 0 ? 0.3 : -0.28));
  }

  private motherStays(): void {
    const mum = this.mum!;
    const { parade, show } = this;
    this.wide(1);
    mum.root.visible = true;
    mum.stand(Mum.HOME.a, Mum.HOME.r);
    mum.light.value = 0.4;
    mum.party(1);
    mum.pose();
    mum.kede.face.set('happy');
    mum.eyes.set(0, 3, 0);
    mum.talk = 0;
    this.says(null);
    show.kurt.hide();
    this.settle();
    parade.update(0, PACE, 0, this.eyes);
    if (show.audio.beats() === null) show.audio.setMusic('hjem', 0.3);
    show.audio.setIntensity(0.5, 2);
    this.lamp.copy(OUT);
    this.lens.cut(FINAL[0]);
    // (the show remembers that she's here: midnight wants to know)
    show.state.set('mum', true);
  }

  /** She says it: slow, deep, and with a mouth that is a keyboard. */
  private async speak(line: string): Promise<void> {
    await this.talk(line, { guest: 0.8, who: T.mum, hold: 0.25 });
    this.show.kurt.hide();
  }

  /** What the little one says (it has only learned to write). */
  private says(text: string | null, size = 1): void {
    this.bubble.classList.toggle('on', !!text);
    if (!text) return;
    this.bubble.innerHTML = `<span style="font-size:${size}em">${esc(text)}</span>`;
    this.bubble.classList.remove('new');
    void this.bubble.offsetWidth;
    this.bubble.classList.add('new');
  }

  // ───────────────────────────── whoever has a controller ─────────────────────────────

  override onPad(e: PadEvent): void {
    if (e.team === null || e.btn === 'HOME') return;
    const { team, slot } = e;
    const key = `${team}${slot}`;
    if (this.time - (this.pressed.get(key) ?? -9) < 0.22) return;
    this.pressed.set(key, this.time);
    if (this.pads === 'off') return;
    if (this.pads === 'drum') {
      this.roll = Math.min(1, this.roll + 0.05);
      this.parade.kede?.hit();
      this.show.input.rumble(team, 0.3 + this.roll * 0.5, 0.4, 60, slot);
      return;
    }
    if (!this.built || this.leader) return;
    const x = (team === 'kids' ? -1 : 1) * (0.62 - slot * 0.34) + (Math.random() - 0.5) * 0.16;
    this.hearts.send(this.world.camera, x, CONFIG.teams[team].color, this.near);
    this.sound('heart', { vol: 0.16, pitch: 1.5 + slot * 0.2 + (team === 'kids' ? 0.3 : 0) });
    if (this.pads === 'hop') this.hop(team);
  }

  /** The picture right in front of us. */
  private get near(): Sheet | null {
    const { ca } = this;
    if (ca === null || this.pads !== 'hearts') return null;
    let best: Sheet | null = null;
    let d = REACH;
    for (const { sheet } of this.pics) {
      const k = Math.abs(wrap(sheet.a - ca));
      if (k < d) [best, d] = [sheet, k];
    }
    return best;
  }

  private heartHit(sheet: Sheet | null, p: THREE.Vector3, color: string): void {
    this.confetti.emit(p, { count: sheet ? 9 : 7, jitter: 0.3, spread: sheet ? 5 : 3, vel: v.set(0, 2, 0), colors: [color, color, '#ff3d63', '#ffb3c4'], size: [0.1, 0.24], life: [0.6, 1.3], gravity: -9, drag: 1.6 });
    if (sheet) this.sound('heart', { vol: 0.4, pitch: 0.9 + Math.min(1, sheet.hearts * 0.03) });
    else this.sound('pop', { vol: 0.25, pitch: 1.4 });
  }

  private hop(team: TeamId): void {
    const mine = this.parade.family.filter((f) => f.key.team === team);
    pick(mine)?.leap();
  }

  // ───────────────────────────── bits and pieces ─────────────────────────────

  /** Hearts and paper from above. */
  private shower(k: number): void {
    v.set((Math.random() - 0.5) * 20, 13 + Math.random() * 3, -8 - Math.random() * 7);
    this.confetti.emit(v, { count: Math.round(16 * k), jitter: 1.6, spread: 1.6, vel: new THREE.Vector3(0, -1, 0), colors: [...CONFETTI], size: [0.13, 0.28], life: [3, 6], gravity: -2.2, drag: 1.5 });
  }
  /** Snow falls off the trees when somebody very big walks by. */
  private snowfall(): void {
    for (let i = 0; i < 9; i++) {
      const p = at(MUM_AT.a + (i - 4) * 0.12, 56 + Math.random() * 6, 9 + Math.random() * 5, v);
      this.confetti.emit(p, { count: 9, jitter: 2, spread: 1.4, vel: UP.clone().multiplyScalar(-2), colors: ['#a4b5ea', '#8fa4e0', '#c6d2f6'], size: [0.2, 0.5], life: [0.8, 1.8], gravity: -8, drag: 0.8 });
    }
  }
  private flash(k: number): void {
    this.flashK = Math.max(this.flashK, k);
    this.show.stage.flash(this.flashK, 0.6);
  }

  override update(dt: number): void {
    this.script.update(dt);
    this.leader?.update(dt);
    this.flashK *= Math.exp(-dt * 5);
    this.white.style.opacity = this.flashK > 0.01 ? this.flashK.toFixed(3) : '0';
    if (!this.built || !this.place) return;
    this.t += dt;
    const { lens, parade, show, world, place } = this;
    const beat = show.audio.beats() ?? this.t * 1.6;
    lens.update(dt);
    const eye = lens.shot;
    this.eyes.copy(eye.pos);
    parade.update(dt, PACE, beat, this.lamp);
    place.update(dt);
    if (this.mum) this.mum.talk = this.speaking ? show.kurt.mouth || 0.35 + 0.35 * Math.sin(this.t * 17) * Math.sin(this.t * 7.3) : 0;
    this.neighbours.update(dt, this.ca ?? this.around, this.eyes);
    for (const s of this.sheets) s.update(dt, this.t, this.lit);
    this.pride.update(dt);
    this.hearts.update(dt);
    this.bits.update(dt);
    this.confetti.update(dt);
    // (the shadows go where one looks)
    world.shadow.focus(this.ca === null ? v.set(this.lamp.x, 0, this.lamp.z) : at(this.ca, 45, 0, v));
    world.shadow.setRange(this.ca === null ? 26 : 24);
    const pixels = show.stage.renderer.domElement.height;
    for (const p of [this.bits, this.confetti]) p.setScale(pixels, eye.fov);
    parade.setScale(pixels, eye.fov);
    if (this.bubble.classList.contains('on') && parade.kede) {
      const p = show.stage.project(parade.kede.little.root.getWorldPosition(v).add(new THREE.Vector3(0, 4.1, 0)), world.camera);
      this.bubble.style.left = `${p.x}px`;
      this.bubble.style.top = `${p.y}px`;
    }
    if (this.over) this.ticking();
  }

  /** It's her who is talking (and not Kurt). */
  private get speaking(): boolean {
    const { kurt } = this.show;
    return kurt.speaking && [R.mum1, R.mum2, R.mum3].includes(kurt.line);
  }

  private shown = '';
  private ticking(): void {
    const s = Math.max(0, Math.ceil(newYear.left));
    const two = (n: number) => String(n).padStart(2, '0');
    const text = newYear.left <= 0 ? '' : `${Math.floor(s / 3600)}.${two(Math.floor(s / 60) % 60)}.${two(s % 60)}`;
    if (text === this.shown) return;
    this.shown = text;
    this.clock.innerHTML = text ? `<i>🕛</i><b>${text}</b><span>${esc(T.left)}</span>` : '';
  }
}
