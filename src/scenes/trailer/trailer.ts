import '../../styles/trailer.css';
import { TRAILER as V, TRAILER_TEKST as T } from '../../content/trailer.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import { Scene } from '../../engine/scene.ts';
import { Script } from '../../engine/script.ts';
import type { StageMode } from '../../engine/stage.ts';
import { ease as E, el, esc, rand } from '../../engine/util.ts';
import type { SayOpts } from '../../ui/kurt.ts';
import { Film } from './film.ts';
import { Screen } from './screen.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  UPDATE 4: the games are being installed, and it stops at 99 %. "While we
//  wait," says Kurt, "I happen to have made a film."
//
//  The joke is also the truth: while the window hangs, the film's sets are being
//  built behind it. If that takes longer on a slow computer it simply hangs a
//  little longer, and if it should go wrong altogether, there's no film, and
//  the update gets to 100 % as updates do.
//
//  "Next" jumps over one piece, and twice in a row over the rest of the film.
// ─────────────────────────────────────────────────────────────────────────────

export class Trailer extends Scene {
  override mode: StageMode = 'world';
  override level = 3;
  override showScores = false;

  readonly script = new Script();
  film: Film | null = null;
  private screen!: Screen;
  private box!: HTMLElement;
  private win!: HTMLElement;
  private fill!: HTMLElement;
  private pct!: HTMLElement;
  private log!: HTMLElement;
  /** The film is ready (or never will be). */
  private built: 'not yet' | 'yes' | 'failed' = 'not yet';
  private rolling = false;
  private over = false;
  private lastNext = -9;

  // ───────────────────────────── in and out ─────────────────────────────

  override enter(): void {
    const { show, world } = this;
    world.camera.position.set(0, 9, 44);
    world.camera.lookAt(0, 26, -300);
    world.autoFireworks = 0.9;
    const k = show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(8.6, 6.4, 31);
    k.root.rotation.y = -0.5;
    k.wave(2.5);
    show.kurt.setLook('none');

    const root = this.html('trailer');
    this.box = root.appendChild(
      el(
        'div',
        'installer lvl1 arcade',
        `<div class="inst-win">
          <div class="inst-bar"><div class="inst-dots"><i></i><i></i><i></i></div>${esc(T.bar)}</div>
          <div class="inst-body">
            <div class="inst-title">${esc(T.title)}</div>
            <div class="inst-sub">${esc(T.sub)}</div>
            <div class="inst-progress"><div class="inst-fill"></div><div class="inst-pct">0 %</div></div>
            <div class="inst-log"></div>
          </div>
        </div>`,
      ),
    );
    const q = (s: string) => this.box.querySelector<HTMLElement>(s)!;
    this.win = q('.inst-win');
    this.fill = q('.inst-fill');
    this.pct = q('.inst-pct');
    this.log = q('.inst-log');
    this.screen = new Screen(root, (k) => this.show.stage.bars(k));
    this.screen.black(0);
    void this.script.run(() => this.evening());
    void this.build();
  }

  override exit(): void {
    this.script.stop();
    this.film?.dispose();
    this.film = null;
    this.show.kurt3d.puppet(null);
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }

  private async build(): Promise<void> {
    try {
      // (the window gets to fold out before anything heavy begins)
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
    const { script } = this;
    await script.part(() => this.install(), () => this.stuck());
    // (however impatient somebody is: the projector can't show what isn't there)
    if (this.built === 'not yet') await script.pause(40, () => this.built !== 'not yet');
    const { film } = this;
    if (this.built === 'yes' && film) {
      await script.part(() => this.lightsOut(), () => this.approved());
      this.roll(true);
      for (const reel of film.reels) {
        if (film.enough) break;
        await script.part(reel, () => film.tidy());
      }
      this.roll(false);
    }
    await script.part(() => this.ready(), () => this.done());
    this.over = true;
  }

  private async talk(line: string, o: SayOpts = {}): Promise<void> {
    let done = false;
    void this.show.kurt.say(line, { look: 'none', ...o }).then(() => (done = true));
    await this.script.pause(30, () => done);
  }

  private setPct(p: number): void {
    this.fill.style.width = `${p}%`;
    this.pct.textContent = `${Math.floor(p)} %`;
  }
  private row(text: string, ok = false): HTMLElement {
    const r = el('div', '', `${esc(text)} ${ok ? '<span class="ok">✔</span>' : ''}`);
    this.log.appendChild(r);
    while (this.log.children.length > 6) this.log.firstElementChild?.remove();
    return r;
  }

  /** As fast as lightning, up to 99 %. */
  private async install(): Promise<void> {
    const { script, show } = this;
    const { audio } = show;
    const k3 = show.kurt3d;
    audio.play('boot', { vol: 0.6 });
    await script.glide(0.5, (k) => (this.win.style.transform = `scale(${0.6 + 0.4 * k})`));
    const { steps } = T;
    for (const [i, s] of steps.entries()) {
      const r = this.row(s);
      const [a, b] = [(i / steps.length) * 99, ((i + 1) / steps.length) * 99];
      await script.glide(rand(0.45, 0.75), (k) => this.setPct(a + (b - a) * k));
      if (i === steps.length - 1) break;
      r.insertAdjacentHTML('beforeend', '<span class="ok">✔</span>');
      audio.play('install', { vol: 0.5, pitch: 1 + i * 0.05 });
    }
    k3.setMood('happy', 2.5);
    await this.talk(V.hang1);
    await script.pause(0.9);
    // … nothing
    audio.setMusic(null, 1.5);
    this.row(T.stuck[0]);
    this.setPct(98);
    audio.play('error', { vol: 0.4 });
    await script.pause(0.8);
    this.setPct(99);
    audio.play('click', { vol: 0.5 });
    await script.pause(0.7);
    k3.setMood('peek');
    await this.talk(V.hang2);
    k3.setMood('normal');
    this.row(T.stuck[1]);
    audio.play('crickets', { vol: 0.5 });
    await script.pause(1.7);
    this.row(T.stuck[2]);
    audio.play('error', { vol: 0.3, pitch: 0.8 });
    await script.pause(1.1);
    k3.setMood('happy', 4);
    k3.twirl();
    await this.talk(V.hang3);
  }
  /** That's how it is while the film is shown. */
  private stuck(): void {
    this.win.style.transform = '';
    this.log.replaceChildren();
    for (const s of T.steps.slice(0, 4)) this.row(s, true);
    this.row(T.stuck[2]);
    this.setPct(99);
    this.show.audio.setMusic(null, 0.6);
  }

  // ── the lights go out ──

  private async lightsOut(): Promise<void> {
    const { script, show, screen, world } = this;
    const { audio } = show;
    const { pipe } = world;
    audio.play('poweroff', { vol: 0.5 });
    world.autoFireworks = 0;
    void script.glide(1.6, (k) => {
      pipe.exposure = 1.05 * (1 - 0.86 * k);
      world.cityLight = 1 - k;
    }, E.inOutSine);
    await this.talk(V.hush);
    // (that goes for himself as well)
    this.show.kurt.hide();
    // the window creeps up into the corner, where it can hang on
    audio.play('svup', { vol: 0.5 });
    await script.glide(0.7, (k) => {
      this.win.style.transform = `translate(${760 * k}px, ${-470 * k}px) scale(${1 - 0.9 * k})`;
      this.win.style.opacity = String(1 - Math.max(0, k - 0.7) * 3.3);
      screen.black(k);
    }, E.inOutCubic);
    this.box.style.visibility = 'hidden';
    await script.pause(0.35);
    // the sign without which there's no film
    for (let i = 0; i < 4; i++) audio.play('projector', { vol: 0.7, delay: i * 1.0 });
    screen.approved(true);
    await script.pause(3.9);
    screen.approved(false);
    audio.play('click', { vol: 0.6 });
    await script.pause(0.45);
  }
  private approved(): void {
    this.screen.approved(false);
    this.screen.black(1);
    this.box.style.visibility = 'hidden';
    this.show.kurt.hide();
  }

  /** The projector runs, or it doesn't. */
  private roll(on: boolean): void {
    const { stage, kurt } = this.show;
    this.rolling = on;
    kurt.skip();
    stage.view = on ? this.film!.s.view : null;
    stage.setMode(on ? 'game' : 'world');
    this.screen.roll(on);
    if (on) return;
    this.show.audio.setMusic(null, 0.4);
  }

  // ── a hundred per cent ──

  private async ready(): Promise<void> {
    const { script, show, screen, world } = this;
    const { audio } = show;
    const k3 = show.kurt3d;
    this.home();
    world.cityLight = 0;
    world.pipe.exposure = 0.2;
    k3.setMood('normal');
    this.win.style.transform = 'scale(.94)';
    await script.glide(0.7, (k) => {
      screen.black(1 - k);
      world.pipe.exposure = 0.2 + 0.85 * k;
      world.cityLight = k;
    });
    await script.pause(0.35);
    // Ping!
    this.setPct(100);
    this.log.replaceChildren();
    for (const s of T.steps) this.row(s, true);
    audio.play('bell', { vol: 0.8, pitch: 1.888 });
    audio.play('install', { vol: 0.5, pitch: 1.3, delay: 0.15 });
    void script.glide(0.35, (k) => (this.win.style.transform = `scale(${1.06 - 0.06 * k})`));
    k3.setMood('wow', 1.4);
    k3.bounce();
    await script.pause(0.6);
    await this.talk(V.back);
    this.log.appendChild(el('div', 'inst-done', esc(T.done)));
    while (this.log.children.length > 5) this.log.firstElementChild?.remove();
    audio.play('tada');
    show.stage.fx.confetti(960, 520, 90, 1);
    k3.setMood('happy', 3);
    k3.twirl();
    world.autoFireworks = 0.9;
    await this.talk(V.ready);
  }
  /** The window is back in the middle. */
  private home(): void {
    this.box.style.visibility = '';
    this.win.style.opacity = '';
    this.win.style.transform = '';
    this.show.kurt.hide();
  }
  private done(): void {
    const { world } = this;
    this.home();
    this.screen.black(0);
    world.cityLight = 1;
    world.pipe.exposure = 1.05;
    world.autoFireworks = 0.9;
    this.setPct(100);
    if (!this.log.querySelector('.inst-done')) {
      this.log.replaceChildren();
      for (const s of T.steps.slice(0, 4)) this.row(s, true);
      this.log.appendChild(el('div', 'inst-done', esc(T.done)));
    }
  }

  // ───────────────────────────── the host and the clock ─────────────────────────────

  override next(): boolean {
    if (this.over) {
      // (he may finish his sentence, or not)
      this.show.kurt.skip();
      return false;
    }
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
  }
}
