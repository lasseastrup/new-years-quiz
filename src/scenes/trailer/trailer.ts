import '../../styles/trailer.css';
import { TRAILER as V, TRAILER_TEKST as T } from '../../content/trailer.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import { Scene } from '../../engine/scene.ts';
import { Script } from '../../engine/script.ts';
import type { StageMode } from '../../engine/stage.ts';
import { clamp, ease as E, el, esc, lerp } from '../../engine/util.ts';
import type { SayOpts } from '../../ui/kurt.ts';
import { OldTown } from '../tivoli/oldtown.ts';
import { Film } from './film.ts';
import { Screen } from './screen.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE TRAILER. Round one is over, and there's dessert. "Nearly," says Kurt:
//  first they're going to see his film about what comes after it. Then the
//  lights go out in the whole town, and when the film is over the break begins
//  by itself, so that nobody has to press anything with a spoon in their hand.
//
//  The film's sets are built behind the talking. If that takes longer on a slow
//  computer the green sign simply stays a little longer, and if it should go
//  wrong altogether there's no film, and the break comes at once.
//
//  "Next" jumps over one piece, and twice in a row over the rest of the film.
// ─────────────────────────────────────────────────────────────────────────────

/** How long the green sign is up, at least. */
const SIGN = 3.9;
/** How long we're on our way over the square. */
const WALK = 10;

export class Trailer extends Scene {
  override mode: StageMode = 'world';
  override level = 3;
  override showScores = false;

  readonly script = new Script(() => this.show.scriptBroke());
  film: Film | null = null;
  private screen!: Screen;
  private sweet!: HTMLElement;
  private town!: OldTown;
  /** There's light in the windows, and in the strings of lamps. */
  private lit = true;
  /** How far over the square we are (0–1). */
  private way = 0;
  /** The film is ready (or never will be). */
  private built: 'not yet' | 'yes' | 'failed' = 'not yet';
  private rolling = false;
  private over = false;
  private lastNext = -9;

  // ───────────────────────────── in and out ─────────────────────────────

  override enter(): void {
    const { show, world } = this;
    this.town = new OldTown(world);
    this.add3D(this.town.root);
    world.autoFireworks = 0.9;
    const k = show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.rotation.y = -0.5;
    this.walk(0);
    show.kurt.setLook('none');

    const root = this.html('trailer');
    const letters = [...T.sweet].map((c, i) => `<b style="--i:${i}">${esc(c)}</b>`).join('');
    this.sweet = root.appendChild(el('div', 'tr-sweet', `<div class="word">${letters}</div><div class="stamp">${esc(T.soon)}</div>`));
    this.screen = new Screen(root, (k) => this.show.stage.bars(k));
    // (dark until the graphics card knows its way about the town)
    this.screen.black(1);
    show.stage.setMode('off');
    void this.script.run(() => this.evening());
  }

  override exit(): void {
    this.script.stop();
    this.film?.dispose();
    this.film = null;
    this.town?.dispose();
    this.show.kurt3d.puppet(null);
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }

  private async build(): Promise<void> {
    try {
      // (he gets to say hello before anything heavy begins)
      await new Promise((ok) => window.setTimeout(ok, 900));
      if (!this.alive) return;
      const film = (this.film = new Film(this.show, this.script, this.screen));
      if (await film.build(() => this.alive)) this.built = 'yes';
    } catch (e) {
      console.error(e);
      this.built = 'failed';
    }
  }

  // ───────────────────────────── the evening ─────────────────────────────

  private async evening(): Promise<void> {
    const { script, screen } = this;
    await script.part(() => this.outside(), () => this.seen());
    void this.build();
    await script.part(() => this.nearly(), () => this.sweetWord(false));
    await script.part(() => this.lightsOut(), () => this.dark());
    // the sign without which there's no film
    screen.approved(true);
    await script.part(() => this.sign());
    // (however impatient somebody is: the projector can't show what isn't there)
    if (this.built === 'not yet') {
      const since = this.time;
      const late = script.each(() => {
        if (this.time - since > 2.5) screen.note(T.wait);
      });
      await script.pause(40, () => this.built !== 'not yet');
      late();
    }
    const { film } = this;
    if (this.built === 'yes' && film) {
      screen.approved(false);
      this.show.audio.play('click', { vol: 0.6 });
      await script.pause(0.45);
      this.roll(true);
      for (const reel of film.reels) {
        if (film.enough) break;
        await script.part(reel, () => film.tidy());
      }
      this.roll(false);
    } else {
      screen.note(T.broken);
      this.show.audio.play('rattle', { vol: 0.5 });
      await script.part(() => script.pause(3.5));
    }
    screen.approved(false);
    screen.black(1);
    this.over = true;
    // … and the break begins (nobody has to do anything, least of all those who are fetching plates)
    const { show } = this;
    if (show.index < show.scenes.length - 1) show.goto(show.index + 1);
  }

  private async talk(line: string, o: SayOpts = {}): Promise<void> {
    let done = false;
    void this.show.kurt.say(line, { look: 'none', ...o }).then(() => (done = true));
    await this.script.pause(30, () => done);
  }

  /** Out of the arcade, and there's the town. */
  private async outside(): Promise<void> {
    const { script, screen, show, world } = this;
    let ready = false;
    void show.stage.prepare(world.scene, world.camera).then(() => (ready = true));
    await script.pause(4, () => ready);
    show.stage.setMode('world');
    await script.glide(0.7, (k) => screen.black(1 - k), E.inOutSine);
  }
  private seen(): void {
    this.show.stage.setMode('world');
    this.screen.black(0);
  }
  /** Slowly closer to the houses and everybody on the pavement, and he flies along beside us. */
  private walk(dt: number): void {
    const { camera } = this.world;
    this.way = clamp(this.way + dt / WALK, 0, 1);
    const k = E.outCubic(this.way);
    const y = lerp(9, 6.4, k);
    const z = lerp(46, 10, k);
    camera.position.set(0, y, z);
    camera.lookAt(0, y + lerp(17, 30, k), z - 344);
    this.show.kurt3d.root.position.set(8.6, y - 2.6, z - 13);
  }

  /** The big, sweet word over the town. */
  private sweetWord(on: boolean): void {
    this.sweet.className = `tr-sweet${on ? ' on' : ''}`;
  }

  /** "And now … there's dessert!" */
  private async nearly(): Promise<void> {
    const { script, show } = this;
    const { audio } = show;
    const k3 = show.kurt3d;
    k3.wave(1.6);
    k3.setMood('happy');
    await script.pause(0.4);
    void script.pause(1.25).then(
      () => {
        this.sweetWord(true);
        audio.play('tada', { vol: 0.8 });
        for (let i = 0; i < T.sweet.length; i++) audio.play('pop', { vol: 0.4, pitch: 1 + i * 0.09, delay: i * 0.06 });
        show.stage.fx.confetti(960, 420, 110, 1);
        this.town.cheer();
        audio.play('cheer', { vol: 0.5, delay: 0.3 });
        k3.twirl();
      },
      () => {},
    );
    await this.talk(V.soon);
    await script.pause(0.5);
    // … nearly
    this.sweet.classList.add('soon');
    audio.play('stamp', { vol: 0.8 });
    this.town.groan();
    // (right after his "nearly")
    audio.play('ooh', { vol: 0.55, delay: 0.5 });
    k3.setMood('peek', 1.2);
    await this.talk(V.almost);
  }

  // ── the lights go out ──

  private async lightsOut(): Promise<void> {
    const { script, show, screen, world } = this;
    const { audio } = show;
    const { pipe } = world;
    world.autoFireworks = 0;
    show.kurt3d.setMood('normal');
    // (when he has said so, and not before)
    void script.pause(0.95).then(
      () => {
        audio.play('clunk', { vol: 0.6 });
        audio.play('poweroff', { vol: 0.5, delay: 0.12 });
        audio.setMusic(null, 1);
        this.lit = false;
        void script.glide(1.4, (k) => {
          pipe.exposure = 1.05 * (1 - 0.86 * k);
          world.cityLight = 1 - k;
        }, E.outCubic);
      },
      () => {},
    );
    await this.talk(V.hush);
    // (that goes for himself as well)
    show.kurt.hide();
    await script.glide(0.7, (k) => screen.black(k), E.inOutCubic);
    await script.pause(0.35);
  }
  private dark(): void {
    this.screen.black(1);
    this.show.kurt.hide();
    this.show.audio.setMusic(null, 0.6);
  }
  private async sign(): Promise<void> {
    for (let i = 0; i < 4; i++) this.show.audio.play('projector', { vol: 0.7, delay: i * 1.0 });
    await this.script.pause(SIGN);
  }

  /** The projector runs, or it doesn't. */
  private roll(on: boolean): void {
    const { stage, kurt } = this.show;
    this.rolling = on;
    kurt.skip();
    stage.view = on ? this.film!.s.view : null;
    stage.setMode(on ? 'game' : 'world');
    this.screen.roll(on);
    if (!on) this.show.audio.setMusic(null, 0.4);
  }

  // ───────────────────────────── the host and the clock ─────────────────────────────

  override next(): boolean {
    if (this.over) return false;
    const again = this.time - this.lastNext < 2;
    this.lastNext = again ? -9 : this.time;
    if (again && this.rolling && this.film) this.film.enough = true;
    this.show.kurt.skip();
    this.script.skip();
    return true;
  }

  override update(dt: number): void {
    this.script.update(dt);
    if (this.rolling) this.film?.update(dt);
    else {
      if (this.show.stage.mode === 'world') this.walk(dt);
      const b = this.show.audio.beats();
      this.town.update(dt, b === null ? 0 : (1 - (((b % 1) + 1) % 1)) ** 3, this.lit, this.show.kurt3d.root.position);
    }
  }
}
