import '../../styles/gala.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KAARING as K, KAARING_TEKST as T } from '../../content/kaaring.ts';
import type { Snap, Why } from '../../engine/album.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import type { Btn, PadEvent } from '../../engine/input.ts';
import { Scene } from '../../engine/scene.ts';
import { Script } from '../../engine/script.ts';
import type { Show } from '../../engine/show.ts';
import { clamp, ease as E, lerp } from '../../engine/util.ts';
import { FanCam } from '../../games/final/fancam.ts';
import { box, Build, shot, type Shot } from '../../games/worlds/kit.ts';
import type { HostPhoto } from '../../magi/photos.ts';
import type { PhotoUse, SceneHostInfo } from '../../remote/protocol.ts';
import type { SayOpts } from '../../ui/kurt.ts';
import { Keepsakes } from '../keepsakes.ts';
import { prizes } from './awards.ts';
import { HOLD, type Star } from './cast.ts';
import { type Entrance, entrances } from './entrances.ts';
import { Family } from './family.ts';
import { Farewell } from './farewell.ts';
import { Hall } from './hall.ts';
import { Roses } from './roses.ts';
import { Score } from './score.ts';
import { DESK, FLOOR, SPOT } from './set.ts';
import { Line, print, thumb } from './snaps.ts';
import { Ui } from './ui.ts';
import { Unroll } from './unroll.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT-PRISEN. The match is over, the floodlights have gone out one after the
//  other, and it's dark. Then somebody clears his throat.
//
//    1 The light: who's still here, and what are they hiding?
//    2 The secret: there has been a photographer all evening.
//    3 Seven prizes, seven ways of coming in – and one for Kurt.
//    4 The big one: the points of the whole evening (score.ts).
//    5 A family picture, before and after (family.ts), and a poster (unroll.ts).
//    6 Fireworks, and good night (farewell.ts). In the running order that's a
//      part of its own, so that the host can jump to it.
//
//  "Next" cuts Kurt short; pressed again right after it jumps to the next part.
//  Whoever has a controller is never just looking on: the buttons beat the drum,
//  throw roses, make people jump and choose the poses.
// ─────────────────────────────────────────────────────────────────────────────

/** What the buttons are good for. */
export type Pads = 'off' | 'drum' | 'throw' | 'snap' | 'hop' | 'pose' | 'sky';

const PI = Math.PI;
const ABXY = ['A', 'B', 'X', 'Y'] as const;
/** Kurt at his desk, from two sides. */
const KURT: [Shot, Shot][] = [
  [shot([-4.2, 4.8, 10.6], [-8.4, 3.75, 1.8], 36), shot([-4.7, 4.7, 9.9], [-8.5, 3.75, 1.8], 35)],
  [shot([-6.4, 4.5, 11.6], [-7.9, 4.0, 1.5], 37), shot([-6.7, 4.5, 11.0], [-7.8, 4.0, 1.5], 36)],
  [shot([-5.4, 3.5, 7.6], [-7.8, 3.9, 1.3], 37), shot([-5.7, 3.6, 7.1], [-7.8, 3.9, 1.3], 36)],
];
const MAX_PICS = 44;

export class Ceremony extends Scene {
  override mode = 'world' as const;
  override level = 5;
  override showScores = false;

  declare readonly show: Show;
  readonly script = new Script(() => this.show.scriptBroke());
  hall!: Hall;
  ui!: Ui;
  pads: Pads = 'off';
  /** How far the drum roll has come. */
  private roll = 0;
  private ways: Entrance[] = [];
  private roses!: Roses;
  private score!: Score;
  family!: Family;
  poster!: Unroll;
  private farewell!: Farewell;
  private keep!: Keepsakes;
  private lastNext = -9;
  /** There's something to look at, and one press on "next" is enough. */
  private lingering = false;
  /** The host may go on to the next scene. */
  over = false;
  /** Everybody has seen who won the evening. */
  private told = false;
  /** The evening's pictures as prints, best first. */
  private prints: { canvas: HTMLCanvasElement; snap: Snap | null }[] = [];
  private developed = false;
  /** The washing lines still need pictures (not once that part is over). */
  private wanted = true;
  private lines: Line[] = [];
  /** Everybody's own two pictures. */
  private readonly proof = new Map<string, HTMLCanvasElement[]>();
  private envelope!: THREE.Group;
  private white!: HTMLElement;
  private fancam!: FanCam;

  /** (The farewell in the running order is this scene without everything that comes before it.) */
  constructor(
    show: Show,
    readonly onlyEnd = false,
  ) {
    super(show);
  }

  /** The big show follows the music: nothing from the phone may stop it. */
  override get urgent(): boolean {
    return this.farewell?.showing ?? false;
  }
  /** Still on. (Things that are made ready in the background ask before they go on.) */
  get here(): boolean {
    return this.alive;
  }

  override enter(): void {
    const { show } = this;
    show.audio.setMusic(null, 0.8);
    show.input.perTeam = 2;
    show.kurt.setLook('none');
    this.hall = new Hall(show, this.script, prizes(show.state));
    const { hall } = this;
    this.ways = entrances(hall);
    this.roses = new Roses(hall.mats);
    hall.root.add(this.roses.root);
    this.ui = new Ui(this.html('ga-root'), show.audio);
    this.white = this.html('ga-flash');
    this.score = new Score(this);
    this.family = new Family(this);
    this.poster = new Unroll(this);
    this.farewell = new Farewell(this);
    this.keep = new Keepsakes(show, this.ui.root);
    this.envelope = this.makeEnvelope();
    show.kurt3d.handR.add(this.envelope);
    hall.light.dark = 1;
    hall.stadium.light = 0;
    hall.light.settle();
    hall.lens.cut(shot([-1, 5.4, 23], [0.5, 3.2, 0], 40));
    hall.update(1 / 60);
    show.stage.prepare(show.stage.world.scene, show.stage.world.camera);
    this.fancam = new FanCam(hall.stadium.screen, this.root);
    if (this.onlyEnd) {
      this.told = true;
      this.clearStage();
      void this.script.run(() => this.goodNight());
      return;
    }
    void this.develop();
    void this.script.run(() => this.evening());
  }

  /** The host takes a picture of somebody in the living room: there they are, on the big screen. */
  override onPhoto(photo: HostPhoto, as: PhotoUse): boolean {
    if (as === 'himmel') return this.farewell.photo(photo);
    if (as !== 'fan') return false;
    this.fancam.add(photo);
    this.show.audio.play('sparkle', { vol: 0.8 });
    this.show.audio.play('cheer', { vol: 0.6, delay: 0.15 });
    this.hall.stadium.cheer('all', 0.8);
    this.hall.stadium.crowd.startWave(Math.random() < 0.5 ? -1 : 1);
    return true;
  }
  override hostInfo(): SceneHostInfo {
    return { fans: true, secret: !this.told };
  }

  override exit(): void {
    this.script.stop();
    this.envelope.removeFromParent();
    for (const l of this.lines) for (const t of l.textures) t.dispose();
    this.poster.dispose();
    this.farewell.dispose();
    this.hall.exit();
    this.show.kurt3d.puppet(null);
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }

  // ───────────────────────────── the evening ─────────────────────────────

  private async evening(): Promise<void> {
    const { script } = this;
    await script.part(() => this.lightUp(), () => this.lit());
    await script.part(() => this.secret(), () => this.noLines());
    const { stars } = this.hall;
    for (let i = 0; i < stars.length; i++) {
      await script.part(() => this.onePrize(i), () => this.prizeDone(i));
      if (i === 2) await script.part(() => this.kurtWins(), () => this.kurtLost());
    }
    const { score } = this;
    await script.part(async () => {
      await score.open();
      await score.count();
    }, () => score.counted());
    await script.part(() => score.dark(), () => score.settled());
    await script.part(() => score.winner(), () => score.done());
    this.told = true;
    const { family } = this;
    await script.part(() => family.pose(), () => family.posed());
    await script.part(() => family.compare(), () => family.compared());
    const { poster } = this;
    await script.part(() => poster.play(), () => poster.done());
    this.keep.offer();
    void this.farewell.prepare();
    // it hangs there for as long as they want to look at it
    await script.part(async () => {
      script.aside(async () => {
        await script.pause(14);
        this.ui.help(null);
      });
      await this.linger(3600);
    });
    this.show.become('farewell');
    await this.goodNight();
  }

  // ───────────────────────────── 6 · fireworks, and good night ─────────────────────────────

  private async goodNight(): Promise<void> {
    const { farewell, script } = this;
    this.keep.hush();
    await script.part(() => farewell.burn(), () => farewell.burnt());
    this.pads = 'sky';
    await script.part(() => farewell.show(), () => farewell.shown());
    await script.part(() => farewell.night(), () => farewell.over());
    this.keep.offer();
    this.over = true;
  }
  /** The prizes have been given: away with everything that was only there for them. */
  clearStage(): void {
    const { hall } = this;
    this.ui.clear();
    this.poster.root.visible = false;
    hall.strip();
    hall.light.air = 1;
  }

  /** Kurt says something; it's over when he has said it. */
  async talk(line: string, o: SayOpts = {}): Promise<void> {
    let done = false;
    void this.show.kurt.say(line, { look: 'none', ...o }).then(() => (done = true));
    await this.script.pause(90, () => done);
  }

  /** Something to look at, until they've seen enough: the host presses once, or it takes that long. */
  async linger(secs: number): Promise<void> {
    this.lingering = true;
    await this.script.pause(secs, () => !this.lingering);
    this.lingering = false;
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

  // ───────────────────────────── the audience ─────────────────────────────

  override onPad(e: PadEvent): void {
    if (e.team === null || e.btn === 'HOME') return;
    const { team, slot, btn } = e;
    const { hall } = this;
    if (this.pads === 'drum') {
      this.roll = Math.min(1, this.roll + 0.034);
      this.ui.roll(this.roll, true);
      hall.drummer.hit(1);
      hall.sound('drum', { vol: 0.5 + this.roll * 0.4, pitch: (team === 'kids' ? 1.15 : 0.85) + slot * 0.1 + this.roll * 0.25 });
      this.show.input.rumble(team, 0.25 + this.roll * 0.5, 0.4, 60, slot);
    } else if (this.pads === 'throw') {
      this.roses.toss(team === 'kids' ? -1 : 1);
      hall.sound('whoosh', { vol: 0.22, pitch: 1.5 + Math.random() * 0.4 });
    } else if (this.pads === 'snap') {
      // (now everybody has got a camera)
      hall.stadium.flash(0.5);
      hall.sound('shutter', { vol: 0.25, pitch: 0.9 + Math.random() * 0.4 });
    } else if (this.pads === 'hop') {
      this.mine(team, slot, btn)?.hop();
      if (this.lingering && Math.random() < 0.2) hall.flash();
    } else if (this.pads === 'sky') {
      this.farewell.press(team, slot, btn);
    } else if (this.pads === 'pose') this.onPose(team, slot, btn);
  }
  /** (family.ts) */
  onPose: (team: TeamId, slot: 0 | 1, btn: Btn) => void = () => {};

  /** Whose button that is: everybody on the team has one. */
  mine(team: TeamId, slot: 0 | 1, btn: Btn): Star | undefined {
    const n = CONFIG.teams[team].members.length;
    const alone = this.show.input.padsOf(team).length < 2;
    const i = Math.max(0, ABXY.indexOf(btn as 'A'));
    if (alone) return this.hall.star(team, i % n);
    // (two on each controller; X and Y are for number five to eight, if there are that many)
    const two = slot * 2 + (i % 2);
    const more = two + 4;
    return this.hall.star(team, i > 1 && more < n ? more : two % n);
  }
  /** … and the other way round: which button is it that's theirs? */
  keyOf(s: Star): { slot: 0 | 1; btn: (typeof ABXY)[number] } {
    const { input } = this.show;
    if (input.padsOf(s.team).length < 2) return { slot: input.shared(s.team) ? 1 : 0, btn: ABXY[s.seat % 4] };
    return { slot: ((s.seat >> 1) % 2) as 0 | 1, btn: ABXY[(s.seat % 2) + ((s.seat >> 2) % 2) * 2] };
  }

  // ───────────────────────────── 1 · the light ─────────────────────────────

  private async lightUp(): Promise<void> {
    const { hall, script, show } = this;
    const { lens, light, press } = hall;
    const kurt = show.kurt3d;
    // there's somebody at the desk, with his back to us
    hall.kurtHome(PI);
    press.place(4.6, 7.4, -0.35);
    press.camera.visible = true;
    press.broom.visible = false;
    press.eyes.set(0, 0, 10);
    lens.cut(shot([-1, 5.4, 23], [0.5, 3.2, 0], 40), shot([-0.4, 5.2, 21], [0.5, 3.2, 0], 39), 9);
    await script.pause(1.6);
    // a lamp is looking for somebody
    const { left, right } = light;
    hall.sound('clunk', { vol: 0.9 });
    left.on = 1;
    left.wide = 2.2;
    left.quick = 3.4;
    left.jump(-6.5, FLOOR, 9);
    await script.pause(0.7);
    left.to.set(0.4, FLOOR, 9.4);
    await script.pause(0.75);
    left.to.set(4.6, FLOOR + 1.6, 7.4);
    await script.pause(0.8);
    // … and there is somebody. With a camera
    hall.sound('squeak');
    lens.cut(shot([2.6, 3.7, 13.6], [4.4, 2.9, 7.2], 34), shot([3.0, 3.6, 13.0], [4.4, 2.9, 7.2], 33), 5);
    await script.pause(0.75);
    hall.sound('swoosh-up', { vol: 0.8, pitch: 1.3 });
    hall.puff(4.6, FLOOR + 1.2, 8.2, { n: 7, size: 0.8 });
    press.camera.visible = false;
    press.broom.visible = true;
    press.sweeping = 1;
    press.eyes.set(6, 0, 3);
    await script.pause(0.35);
    hall.sound('whistle', { vol: 0.35, pitch: 0.8 });
    await script.pause(1.5);
    left.on = 0;
    // and somebody else, who thinks he's alone
    hall.sound('clunk', { vol: 0.9, pitch: 0.9 });
    right.on = 1;
    right.wide = 3;
    right.quick = 6;
    right.jump(DESK.x, FLOOR + 2.6, DESK.z);
    lens.cut(shot([-2.6, 4.9, 10.6], [-7.2, 3.7, 1.2], 37), shot([-3.2, 4.7, 9.6], [-7.3, 3.8, 1.2], 35), 8);
    await script.pause(0.5);
    kurt.wave(3);
    await this.talk(K.practise, { hold: 0 });
    hall.sound('scratch');
    kurt.setMood('wow', 2.6);
    await script.pause(0.35);
    await script.glide(0.3, (k) => hall.kurtHome(PI * (1 - k)), E.outBack);
    await script.pause(0.55);
    await this.talk(K.caught, { hold: 0.2 });
    show.kurt.hide();
    await script.pause(0.35);

    // ── LIGHT ──
    this.flash(0.9);
    hall.sound('poweron');
    hall.sound('boom', { vol: 0.7, pitch: 0.7 });
    light.off();
    light.dark = 0;
    hall.stadium.light = 0.8;
    show.audio.setMusic('gala', 0.05);
    show.audio.setIntensity(1, 0);
    hall.stadium.screen.words(T.name, T.year);
    hall.title.visible = true;
    lens.cut(shot([0, 3.0, 18.6], [0, 4.6, 0], 48), shot([0, 10.5, 33], [0, 6.6, -6], 47), 6.5, E.outCubic);
    hall.sound('fanfare');
    hall.cheer('all', 1);
    hall.sound('cheer', { vol: 0.9 });
    script.aside(() => script.glide(1.7, (k) => (hall.fan.open = k), E.outBack, 0.35));
    script.aside(async () => {
      await script.glide(1.15, (k) => (hall.title.position.y = lerp(FLOOR - 4, FLOOR + 0.35, k)), E.outBack);
      hall.thump(0.4);
    });
    const jets = script.each((dt) => hall.fountains(dt));
    hall.confetti(-9, FLOOR + 1, 5, 120, undefined, 15);
    hall.confetti(9, FLOOR + 1, 5, 120, undefined, 15);
    hall.party(5);
    hall.rockets(9, 4);
    await script.pause(3.6);
    jets();
    await script.pause(1.6);

    // ── welcome ──
    show.audio.setIntensity(0.45, 1);
    this.atDesk(0);
    script.aside(() => script.glide(1.4, (k) => (hall.title.position.y = lerp(FLOOR + 0.35, FLOOR - 4, k)), E.inCubic));
    await this.talk(K.welcome);
    kurt.setMood('happy', 3);
    await this.talk(K.all, { hold: 0.3 });
    show.kurt.hide();
  }

  private lit(): void {
    const { hall } = this;
    hall.kurtHome();
    hall.light.off();
    hall.light.dark = 0;
    hall.fan.open = 1;
    hall.title.visible = false;
    hall.press.camera.visible = false;
    hall.press.broom.visible = true;
    hall.press.sweeping = 1;
    if (hall.stadium.light < 0.5) hall.stadium.light = 0.8;
    hall.stadium.screen.words(T.name, T.year);
    this.music(0.45);
    this.envelope.visible = false;
  }

  /** The gala's music (it may have been jumped over). */
  music(level: number, secs = 0.8): void {
    this.show.audio.setMusic('gala', 0.3);
    this.show.audio.setIntensity(level, secs);
  }

  /** Kurt at his desk, seen from one of three places. */
  atDesk(i: number): void {
    const [a, b] = KURT[i % KURT.length];
    this.hall.lens.cut(a, b, 9);
    this.hall.eyes.set(DESK.x, 3.6, DESK.z);
  }

  flash(k = 1): void {
    const soft = k * CONFIG.look.flash;
    this.white.animate([{ opacity: soft }, { opacity: 0 }], { duration: 600, easing: 'ease-out' });
    this.show.stage.flash(soft, 0.6);
  }

  // ───────────────────────────── 2 · the secret ─────────────────────────────

  /** The pictures are developed while the others are busy looking at the lights. */
  private async develop(): Promise<void> {
    const { album } = this.show;
    try {
      await album.ready;
      const used = new Set<number>();
      // everybody's own evidence first
      for (const s of this.hall.stars) {
        const photos = s.given.prize.photos;
        const fit = photos ? album.best(2, { who: s.key, not: used, ok: (p) => photos.includes(p.why as Why) }) : [];
        const more = fit.length < 2 ? album.best(2 - fit.length, { who: s.key, not: new Set([...used, ...fit.map((f) => f.id)]) }) : [];
        const list: HTMLCanvasElement[] = [];
        for (const p of [...fit, ...more]) {
          used.add(p.id);
          const c = await print(album, p, 640);
          if (!this.alive) return;
          if (c) list.push(c);
        }
        this.proof.set(s.key, list);
      }
      let n = 0;
      // (not the family picture, in case somebody watches all of this twice)
      for (const p of album.best(MAX_PICS, { ok: (s) => s.kind !== 'familie' })) {
        if (!this.wanted) break;
        const c = await print(album, p, n < 9 ? 720 : 420);
        if (!this.alive) return;
        if (c) {
          this.prints.push({ canvas: c, snap: p });
          n++;
        }
        // (one at a time: nobody should notice that anything's going on)
        await new Promise((ok) => requestAnimationFrame(ok));
      }
    } catch (e) {
      console.warn('Billederne kunne ikke fremkaldes', e);
    }
    this.developed = true;
  }

  private async secret(): Promise<void> {
    const { hall, script, show } = this;
    const { lens, light, press } = hall;
    await script.pause(3, () => this.developed);
    // (no pictures, no secret: that happens if the browser may not keep anything)
    if (this.prints.length < 3) return;
    this.hangUp();
    show.audio.setIntensity(0.15, 1.5);
    this.atDesk(1);
    await this.talk(K.secret1);
    // the lamp knows who
    light.dark = 0.9;
    hall.stadium.light = 0.12;
    hall.sound('clunk');
    press.place(3.4, 6.6, 0.1);
    press.sweeping = 1;
    press.eyes.set(5, 0, 6);
    light.both(3.4, FLOOR + 1.6, 6.6, 2.3, true);
    lens.cut(shot([1.4, 3.6, 13.8], [3.3, 2.8, 6.6], 36), shot([2.0, 3.4, 12.2], [3.3, 2.8, 6.6], 33), 6);
    script.aside(async () => {
      await script.pause(1.4);
      press.sweeping = 0;
      hall.sound('squeak', { vol: 0.6 });
      press.eyes.set(-0.6, 0, 9);
    });
    await this.talk(K.secret2, { hold: 0 });
    show.kurt.hide();
    // nothing for it: out with the camera
    press.broom.visible = false;
    press.camera.visible = true;
    hall.sound('plop');
    await script.pause(0.6);
    hall.flash();
    this.flash(1);

    // ── the first line: one at a time ──
    const [first, ...others] = this.lines;
    first.up = 0;
    const at = first.hung;
    light.off();
    light.dark = 0.94;
    hall.stadium.light = 0.05;
    const dof = this.world.pipe.dof;
    dof.amount = 1;
    dof.range = 2.6;
    const n = at.length;
    const secs = Math.max(6, n * 2.15);
    let k = 0;
    let seen = -1;
    // the camera walks along, stops a little at each, and hurries more and more
    const place = (u: number) => {
      const i = clamp(Math.floor(u), 0, n - 1);
      const f = u - i;
      const s = i + E.inOutCubic(clamp((f - 0.55) / 0.45));
      const a = at[Math.min(n - 1, Math.floor(s))].at;
      const b = at[Math.min(n - 1, Math.floor(s) + 1)].at;
      return a.clone().lerp(b, s % 1);
    };
    lens.sway = 0.03;
    light.air = 0;
    const start = place(0);
    light.both(start.x, start.y, start.z, 3.2, true);
    lens.cut(shot([start.x - 6, start.y + 0.5, start.z + 7], [start.x, start.y, start.z], 40));
    lens.follow((q) => {
      const p = place(k * n);
      // (the lower edge is Kurt's: that's where his bubble is)
      q.pos.set(p.x + 0.5, p.y - 0.1, p.z + 6.5);
      q.look.set(p.x, p.y - 0.36, p.z);
      q.fov = 36;
      dof.focus = q.pos.distanceTo(q.look);
      light.both(p.x, p.y, p.z, 3.2);
    }, 9);
    script.aside(async () => {
      const said = [K.photo1, K.photo2, K.photo3, K.photo4, K.photo5].slice(0, Math.max(1, Math.floor(n / 2)));
      for (const line of said) {
        await script.pause(1.0);
        await this.talk(line, { hold: 0.2 });
        show.kurt.hide();
      }
    });
    await script.glide(secs, (u) => {
      k = u;
      const i = Math.floor(u * n);
      if (i !== seen && i < n) {
        seen = i;
        hall.sound('shutter', { vol: 0.5, pitch: 0.9 + (i / n) * 0.4 });
      }
    }, (u) => u * 0.8 + u * u * 0.2);
    await script.pause(0.5, () => false);
    if (at[n - 1].snap === null) await this.talk(K.photoThumb, { hold: 0.2 });
    show.kurt.hide();

    // ── and then one sees how many there are ──
    if (others.length) {
      show.audio.setIntensity(0.8, 1.5);
      for (const l of others) l.up = 0;
      light.off();
      lens.go(shot([0, 9.5, 36], [0, others.length > 2 ? 10.6 : 9.2, 4], 45), 2.6, E.inOutCubic);
      script.aside(() => script.glide(2.4, (u) => {
        dof.focus = lerp(6.5, 30, u);
        dof.range = lerp(2.6, 26, u);
        dof.amount = 1 - u;
      }));
      for (let i = 0; i < 12; i++) hall.sound('shutter', { vol: 0.34, pitch: 0.9 + Math.random() * 0.5, delay: 0.9 + i * 0.11 });
      hall.stadium.light = 0.3;
      await script.pause(2.9);
      hall.sound('ooh', { vol: 0.8 });
      hall.cheer('all', 0.7);
      this.pads = 'snap';
      await this.talk(K.photoEnd, { hold: 0.7 });
    } else await this.talk(K.photoEnd, { hold: 0.2 });
    show.kurt.hide();
    hall.sound('swoosh-up');
    await script.glide(0.9, (u) => {
      for (const l of this.lines) l.up = u * 26;
    }, E.inCubic);
  }

  /** The washing lines, above the picture until they're needed. */
  private hangUp(): void {
    if (this.lines.length) return;
    const { hall } = this;
    const all = [...this.prints];
    const first = all.splice(0, 9);
    first.splice(Math.min(first.length, 6), 0, { canvas: thumb(720), snap: null });
    // (his thumb comes last: one has to have seen the others first)
    const t = first.findIndex((p) => !p.snap);
    first.push(...first.splice(t, 1));
    const spec = [{ y: 9.6, z: 7.5, w: 3.3, gap: 3.75 }];
    const rows = [first];
    const PER = 12;
    for (let i = 0; i < 3 && all.length > 3; i++) {
      rows.push(all.splice(0, PER));
      spec.push({ y: 13.0 + i * 3.0, z: 6.4 - i * 1.4, w: 2.5, gap: 2.95 });
    }
    this.lines = rows.map((r, i) => new Line(hall.mats, r, spec[i]));
    for (const l of this.lines) {
      l.up = 25;
      hall.root.add(l.root);
      // the pictures go to the graphics card now, not when they come into view
      for (const x of l.textures) this.show.stage.renderer.initTexture(x);
    }
  }
  private noLines(): void {
    const { hall } = this;
    const dof = this.world.pipe.dof;
    dof.amount = 0;
    hall.lens.sway = 0.05;
    for (const l of this.lines) {
      l.up = 30;
      for (const t of l.textures) t.dispose();
      l.root.removeFromParent();
    }
    this.lines = [];
    this.prints = [];
    this.wanted = false;
    this.pads = 'off';
    hall.light.off();
    hall.light.air = 1;
    hall.light.dark = 0;
    hall.stadium.light = 0.6;
    hall.press.broom.visible = false;
    hall.press.camera.visible = true;
    hall.press.sweeping = 0;
    this.show.kurt.hide();
    this.music(0.45);
  }

  // ───────────────────────────── 3 · the prizes ─────────────────────────────

  private async onePrize(i: number): Promise<void> {
    const { hall, show, ui } = this;
    const star = hall.stars[i];
    const { prize } = star.given;
    const kurt = show.kurt3d;
    const last = i === hall.stars.length - 1;
    hall.stadium.light = 0.55;
    hall.light.off();
    this.show.audio.setIntensity(0.4, 0.8);
    // what it is …
    this.atDesk(i);
    hall.light.left.on = 1;
    hall.light.left.wide = 3;
    hall.light.left.to.set(DESK.x, FLOOR + 2.6, DESK.z);
    hall.pressAt(3.8, 5.6, 0, -3);
    hall.stadium.screen.words(prize.icon, prize.title);
    ui.sign(prize.title, prize.icon);
    hall.sound('coin', { pitch: 0.7 });
    kurt.setMood('happy', 4);
    await this.talk(prize.say, { hold: 0.1 });
    // … and who
    this.envelope.visible = true;
    kurt.puppet({ armL: [0.2, 0.2, 1], armR: [0.25, 1.35, 1], lean: 0.04, roll: 0, turn: 0, nod: 0.16 });
    hall.sound('paper');
    await this.talk(last ? K.toLast : [K.to1, K.to2, K.to3, K.to4, K.to5, K.to6][i % 6], { hold: 0 });
    show.kurt.hide();
    await this.drums(i === 0);
    ui.sign(null);
    kurt.puppet(null);
    this.envelope.visible = false;
    // … comes like this
    hall.eyes.copy(SPOT).setY(4);
    await this.ways[i % this.ways.length].play(star);
    await this.award(star, i);
  }

  /** Everybody beats the drum. It gets there by itself too, if nobody feels like it. */
  private async drums(first: boolean): Promise<void> {
    const { hall, script, ui } = this;
    this.roll = 0;
    this.pads = 'drum';
    ui.roll(0);
    hall.stadium.light = 0.2;
    this.show.audio.setIntensity(0, 0.3);
    hall.eyes.copy(SPOT).setY(3);
    hall.light.both(SPOT.x, SPOT.y + 0.6, SPOT.z, 2.6);
    // (one has to have seen once who's drumming)
    const podium = () => hall.lens.go(shot([0, 4.8, 12.5], [0, 3.6, -3], 40), 2.6);
    if (first && hall.drummer.little) {
      hall.lens.cut(shot([-8.4, 3.7, 8.4], [-10.7, 2.9, 2.6], 34), shot([-8.7, 3.6, 7.8], [-10.7, 2.9, 2.6], 33), 3);
      hall.light.left.jump(-10.8, FLOOR + 1.4, 2.6);
      hall.light.left.wide = 2.6;
      script.aside(async () => {
        await script.pause(1.35);
        hall.lens.cut(shot([-2.4, 5.0, 14], [0, 3.6, -3], 42));
        hall.light.left.to.set(SPOT.x, SPOT.y + 0.6, SPOT.z);
        podium();
      });
    } else podium();
    let t = 0;
    let beat = 0;
    const own = script.each((dt) => {
      t += dt;
      this.roll = Math.min(1, this.roll + dt * (0.1 + t * 0.07));
      ui.roll(this.roll);
      if ((beat -= dt) <= 0) {
        beat = 0.085;
        hall.drummer.hit(this.roll);
        hall.sound('drum', { vol: 0.12 + this.roll * 0.3, pitch: 1.35 });
      }
      hall.lens.shake(this.roll * 0.07);
    });
    await script.pause(4.6, () => this.roll >= 1);
    own();
    this.pads = 'off';
    ui.roll(null);
    hall.sound('cymbal');
    hall.stadium.light = 0.55;
    this.show.audio.setIntensity(0.75, 0.1);
  }

  /** A golden Kurt falls from the sky. */
  private async award(star: Star, i: number): Promise<void> {
    const { hall, script, ui } = this;
    const { lens } = hall;
    const { fig, prize } = star;
    const g = star.given;
    lens.go(i % 2 ? shot([1.7, 4.5, 4.6], [0, 4.05, -3], 37) : shot([-1.7, 4.3, 4.6], [0, 4.05, -3], 37), 0.75);
    hall.light.both(SPOT.x, SPOT.y + 1.5, SPOT.z, 2.8);
    hall.root.add(prize);
    prize.visible = true;
    prize.scale.setScalar(1);
    star.busy = true;
    fig.play(null);
    fig.mood('wow', 1.4);
    hall.sound('whistle', { vol: 0.5, pitch: 0.9 });
    const bonk = i % 3 === 1;
    const hand = new THREE.Vector3();
    const head = SPOT.y + 2.2;
    await script.glide(0.62, (k) => {
      if (!bonk) fig.pose(HOLD, 0.25);
      else fig.pose({ a0: [-0.4, 0.4], a1: [-0.4, 0.4], l0: [0, 0.05], l1: [0, 0.05], hx: -0.3 }, 0.3);
      star.grip(hand).add(SPOT);
      if (bonk) hand.set(SPOT.x, head, SPOT.z + 0.1);
      prize.position.set(hand.x, lerp(SPOT.y + 15, hand.y, k), hand.z);
      prize.rotation.set(0, k * 9, 0);
    }, E.inQuad);
    if (bonk) {
      // (they're heavier than they look)
      hall.sound('bump');
      hall.thump(0.4);
      hall.sparks(SPOT.x, SPOT.y + 2.3, SPOT.z + 0.4, 24, 5);
      fig.mood('dizzy', 0.9);
      await script.glide(0.55, (k) => {
        const y = 0.72 + 0.28 * E.outElastic(k);
        fig.root.scale.set(1 + (1 - y) * 0.5, y, 1 + (1 - y) * 0.5);
        fig.pose(HOLD, 0.2);
        star.grip(hand).add(SPOT);
        prize.position.set(lerp(SPOT.x, hand.x, k), lerp(head, hand.y, k) + Math.sin(k * PI) * 1.9, lerp(SPOT.z + 0.1, hand.z, k));
        prize.rotation.set(k * PI * 2, k * 4, 0);
      }, E.linear);
      fig.root.scale.setScalar(1);
    }
    star.busy = false;
    star.hold(true);
    hall.sound('tada');
    hall.sound('cheer', { vol: 0.7 });
    hall.cheer(star.team, 1);
    fig.mood('star', 3.5);
    hall.confetti(SPOT.x - 3, SPOT.y + 0.4, SPOT.z + 0.5, 70, undefined, 9);
    hall.confetti(SPOT.x + 3, SPOT.y + 0.4, SPOT.z + 0.5, 70, undefined, 9);
    hall.party(3);
    const jets = script.each((dt) => hall.fountains(dt, 0.8));
    const [one, many] = g.prize.unit ?? ['', ''];
    ui.who({ team: star.team, name: star.name, title: g.prize.title, icon: g.prize.icon, n: g.n || undefined, unit: g.n === 1 ? one : many, note: g.n ? undefined : g.prize.note });
    ui.proof(this.proof.get(star.key) ?? []);
    ui.help(i < 3 ? T.roses : null);
    this.pads = 'throw';
    script.aside(async () => {
      for (const s of [0.45, 0.8, 1.7]) {
        await script.pause(s);
        hall.flash();
      }
    });
    await script.pause(1.3);
    jets();
    await script.pause(3.1);
    ui.who(null);
    ui.noProof();
    ui.help(null);
    this.pads = 'off';
    // … and up to the others
    const tower = hall.towers[star.team];
    const seat = tower.spot(star.seat, star.of);
    hall.eyes.set(tower.side * 12, 3, -4);
    hall.sound('swoosh-up');
    lens.go(shot([tower.side * -1.5, 5.4, 12.5], [tower.side * 7.4, 3.6, -3.6], 42), 0.95);
    hall.light.both(tower.side * 12.4, FLOOR + 1.6, -4, 3.6);
    await star.leap(script, tower.deck, seat, { secs: 1.0, high: 4.2, turns: 2, turn: -tower.side * 0.16 });
    hall.sound('thud', { vol: 0.5 });
    star.act('jump', 1.2);
    for (const s of hall.stars) if (s !== star && s.team === star.team && s.fig.root.visible) s.act('clap', 1.6);
    await script.pause(0.85);
  }

  private prizeDone(i: number): void {
    const { hall, ui } = this;
    const star = hall.stars[i];
    this.ways[i % this.ways.length].tidy();
    ui.clear();
    this.pads = 'off';
    this.envelope.visible = false;
    this.show.kurt3d.puppet(null);
    this.show.kurt.hide();
    star.hold(false);
    star.fig.root.scale.setScalar(1);
    star.fig.root.rotation.set(0, 0, 0);
    hall.onTower(star);
    this.park(star);
    hall.light.off();
    hall.light.dark = 0;
    hall.stadium.light = 0.6;
  }
  /** The prize stands at their feet for the rest of the evening. */
  private park(star: Star): void {
    const p = hallSeat(this.hall, star);
    star.prize.visible = true;
    p.deck.add(star.prize);
    star.prize.position.set(p.at.x + 0.42, 0, p.at.z + 0.62);
    star.prize.rotation.set(0, -p.side * 0.16, 0);
    star.prize.scale.setScalar(0.62);
  }

  /** … and the winner is … him. Of course. (He's holding it upside down.) */
  private async kurtWins(): Promise<void> {
    const { hall, script, show, ui } = this;
    const { lens, press } = hall;
    const k = show.kurt3d;
    const from = k.root.position.clone();
    this.atDesk(2);
    hall.light.left.on = 1;
    hall.light.left.wide = 3;
    hall.light.left.jump(DESK.x, FLOOR + 2.6, DESK.z);
    this.envelope.visible = true;
    this.envelope.rotation.z = PI;
    k.puppet({ armL: [0.2, 0.2, 1], armR: [0.25, 1.35, 1], lean: 0.04, roll: 0, turn: 0, nod: 0.16 });
    hall.sound('paper');
    ui.sign(T.kurtWins, '🤖');
    hall.stadium.screen.words(T.kurtWins, T.kurtNote);
    k.setMood('wow', 9);
    script.aside(async () => {
      // he's on the podium before he has finished the sentence
      await script.pause(1.5);
      k.puppet(null);
      k.setMood('happy', 9);
      show.audio.setIntensity(1, 0.1);
      hall.sound('fanfare');
      hall.sound('swoosh-up');
      hall.light.both(SPOT.x, SPOT.y + 2, SPOT.z, 3.2);
      lens.go(shot([-1.4, 4.9, 7.6], [0, 4.5, -3], 40), 1.0);
      await script.glide(1.0, (q) => {
        k.root.position.set(lerp(from.x, SPOT.x, q), lerp(from.y, SPOT.y, q) + Math.sin(q * PI) * 4, lerp(from.z, SPOT.z, q));
        k.root.rotation.y = lerp(0.42, PI * 2, q);
      }, E.inOutSine);
      hall.thump(0.4);
      hall.confetti(SPOT.x - 3, SPOT.y + 0.4, SPOT.z, 60, undefined, 9);
      hall.confetti(SPOT.x + 3, SPOT.y + 0.4, SPOT.z, 60, undefined, 9);
      hall.sound('cheer', { vol: 0.6 });
      k.wave(4);
    });
    await this.talk(K.kurt1, { bubble: true, hold: 0 });
    // somebody has read it
    hall.sound('scratch');
    show.audio.setIntensity(0, 0);
    ui.sign(null);
    hall.pressAt(2.6, 1.2, 0, -3);
    press.camera.visible = false;
    k.setMood('wow', 1.2);
    lens.cut(shot([3.6, 4.2, 6.2], [0.6, 3.8, -2.4], 40), shot([3.2, 4.2, 5.6], [0.5, 3.9, -2.4], 39), 4);
    k.puppet({ armL: [0.2, 0.2, 1], armR: [0.25, 1.35, 1], lean: 0, roll: 0, turn: 0.25, nod: 0.2 });
    await script.pause(0.7);
    hall.sound('squeak');
    press.thank();
    await script.pause(0.5);
    hall.sound('paper');
    await script.glide(0.45, (q) => (this.envelope.rotation.z = PI * (1 - q)));
    await script.pause(0.35);
    k.setMood('sad', 4);
    await this.talk(K.kurt2, { hold: 0.5 });
    show.kurt.hide();
    hall.sound('whistle', { pitch: 0.5, vol: 0.5 });
    k.puppet(null);
    await script.glide(0.9, (q) => {
      k.root.position.set(lerp(SPOT.x, from.x, q), lerp(SPOT.y, from.y, q) + Math.sin(q * PI) * 1.2, lerp(SPOT.z, from.z, q));
      k.root.rotation.y = lerp(0, 0.42, q);
    }, E.inOutSine);
  }
  private kurtLost(): void {
    this.hall.kurtHome();
    this.envelope.visible = false;
    this.envelope.rotation.z = 0;
    this.ui.clear();
    this.hall.light.off();
    const k = this.show.kurt3d;
    k.puppet(null);
    k.setMood('normal');
    this.show.kurt.hide();
    this.music(0.45);
  }

  private makeEnvelope(): THREE.Group {
    const g = new THREE.Group();
    const b = new Build();
    const { mats } = this.hall;
    b.add(mats.get('matte'), box(0.74, 0.48, 0.05, 0.02), '#fff6e6');
    for (const s of [-1, 1]) b.add(mats.get('matte'), box(0.44, 0.03, 0.02, 0.01), '#d8c8a8', [s * 0.17, 0.08, 0.03], [0, 0, s * 0.62]);
    b.add(mats.get('gloss'), new THREE.CylinderGeometry(0.09, 0.09, 0.04, 20).rotateX(PI / 2), '#d42a3c', [0, -0.02, 0.035]);
    b.into(g);
    g.position.set(0, -0.12, 0.3);
    g.rotation.set(-1.2, 0, 0, 'ZXY');
    g.visible = false;
    return g;
  }

  // ───────────────────────────── every frame ─────────────────────────────

  override update(dt: number): void {
    this.script.update(dt);
    this.roses.update(dt);
    for (const l of this.lines) if (l.root.visible) l.update(dt);
    this.ui.update(dt);
    this.hall.update(dt);
    this.fancam.update(dt);
    this.family.update();
    this.poster.update(dt);
    this.farewell.update(dt);
  }
}

function hallSeat(hall: Hall, s: Star): { deck: THREE.Object3D; at: THREE.Vector3; side: number } {
  const t = hall.towers[s.team];
  return { deck: t.deck, at: t.spot(s.seat, s.of), side: t.side };
}
