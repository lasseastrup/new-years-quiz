import { CONFIG, type TeamId } from '../config.ts';
import { BOARDS, type BoardId } from '../content/boards.ts';
import type { gameScene } from '../games/registry.ts';
import { Album } from './album.ts';
import { AudioEngine } from './audio.ts';
import { fair } from './fair.ts';
import { Input, type PadNews, type Slot } from './input.ts';
import { Stage } from './stage.ts';
import { GameState, TEAM_IDS } from './state.ts';
import { Hud } from '../ui/hud.ts';
import { Kurt } from '../ui/kurt.ts';
import { Kurt3D } from './kurt3d.ts';
import { Remote } from './remote.ts';
import type { Scene, SceneDef } from './scene.ts';
import { el, esc, rand } from './util.ts';
import { quality } from './gfx/quality.ts';
import { Photographer } from '../figures/portrait.ts';
import { Curtain, type FieldLook } from '../ui/curtain.ts';
import { Wand } from '../magi/wand.ts';
import { Faint } from '../ui/faint.ts';
import { TimePlan } from './timeplan.ts';

/**
 * The show: owns the running order, routes host keys and controller presses
 * to the active scene, and keeps everything saved so a reload can resume.
 */
export class Show {
  readonly stage = new Stage();
  readonly input = new Input();
  readonly audio = new AudioEngine();
  readonly state = new GameState();
  /** Takes the pictures of the family's figures. */
  readonly photos = new Photographer(this.stage.renderer, this.state);
  /** Pictures of what has happened this evening (taken in secret). */
  readonly album = new Album();
  readonly hud: Hud;
  readonly kurt: Kurt;
  /** The host's phone (only when the show runs from the local server). */
  readonly remote: Remote;
  /** What the phone can conjure up in front of the show. */
  readonly wand: Wand;
  /** Knows when they'll be finished. */
  readonly plan: TimePlan;
  /** What happens when the graphics card gives up. */
  readonly faint: Faint;
  index = -1;
  current: Scene | null = null;
  private last = performance.now();
  private panel: HTMLElement | null = null;
  private panelTeam: TeamId = 'kids';
  private menuIndex = 0;

  private _kurt3d: Kurt3D | null = null;
  private readonly curtain: Curtain;
  private sub: { returnTo: number; id: string; title: string; look?: FieldLook; fun: boolean } | null = null;
  /** Longest frame step. `?fast` raises it so slow test machines keep real-time pacing. */
  private maxDt = new URLSearchParams(location.search).has('fast') ? 0.15 : 0.05;
  /** Draw every frame (the test scripts switch it off to play a whole game in seconds). */
  drawing = true;
  /** When somebody last asked to go back. */
  private backAt = -Infinity;
  /** How many frames in a row the scene has failed: it must never take the whole show down. */
  private failures = 0;
  /** A script has broken off: how often the host has pressed "next" since, without getting anywhere. */
  private snapped: number | null = null;

  /** `game` makes the scene for a field on a board (the engine itself doesn't know any games). */
  constructor(readonly scenes: SceneDef[], private readonly game: typeof gameScene) {
    this.hud = new Hud(this);
    this.curtain = new Curtain(this.stage.frame);
    this.kurt = new Kurt(this);
    this.wand = new Wand(this);
    this.plan = new TimePlan(this);
    this.faint = new Faint(this);
    this.remote = new Remote(this);
    this.stage.onFireworkSound = (name, vol, delay) =>
      this.audio.play(name, { vol: vol * CONFIG.audio.fireworksVolume, delay, pitch: rand(0.85, 1.15) });
    // (the TV has been switched off, or the loudspeaker has run out of battery: see AudioEngine.lookAfter)
    this.audio.onSound = (there) =>
      this.hud.toast(there ? '🔊 Der er lyd igen!' : '🔇 Jeg kan ikke høre mig selv! Er der tændt for højttaleren?', there ? 2600 : 7000, 'lyd');
    this.stage.onWorld = (w) => {
      w.spectacle.beatSource = () => this.audio.pulse();
      w.spectacle.kurtSource = () => this.kurt3d.root;
    };
    window.addEventListener('keydown', (e) => this.onKey(e));
    this.input.on((e) => {
      if (!this.guard('tryllestaven', () => this.wand.onPad(e))) this.current?.onPad(e);
    });
    this.input.onNews = (team, slot, news) => this.padNews(team, slot, news);
    this.input.typist.onFound = () =>
      this.hud.toast('⌨️ Controllerne trykker på computerens taster! Det er nok Steam. Luk det helt, når I kan', 12000, 'steam');
    // a new evening, a new album
    this.state.onScore((e) => e.reason === 'reset' && this.album.clear());
    requestAnimationFrame(() => this.loop());
  }

  /** Kurt v3 – the 3D robot. Created on first use; hidden on every scene change. */
  get kurt3d(): Kurt3D {
    if (!this._kurt3d) {
      this._kurt3d = new Kurt3D();
      this.stage.world.scene.add(this._kurt3d.root);
    }
    return this._kurt3d;
  }

  /** Is Kurt himself to be seen on the TV right now (round, or in his flat box)? */
  get kurtHere(): boolean {
    return (!!this._kurt3d?.root.visible && this.stage.mode === 'world' && !this.stage.covered) || this.kurt.visible || !!this.current?.hasKurt;
  }

  /** Start screen for the host (needed anyway: browsers only allow sound after a key press). */
  boot(): void {
    keepAwake();
    const params = new URLSearchParams(location.search);
    if (params.has('reset')) {
      this.state.reset();
      // (only this once: whoever reloads the page at ten o'clock wants their points back)
      params.delete('reset');
      const rest = String(params);
      history.replaceState(null, '', location.pathname + (rest && `?${rest}`) + location.hash);
    }
    const { state } = this;
    const jump = params.get('scene');
    if (jump !== null) {
      // (whoever only wants to have a look at a part doesn't lose any pictures by it)
      if (state.outdated) state.reset(false, true);
      const i = this.scenes.findIndex((s) => s.id === jump);
      this.goto(i >= 0 ? i : Number(jump) || 0);
      return;
    }
    // (somebody may have moved the parts about in running-order.ts since the last time)
    const at = this.scenes.findIndex((s) => s.id === state.part);
    const saved = state.hadSave ? Math.min(at < 0 ? state.sceneIndex : at, this.scenes.length - 1) : 0;
    // (whoever has rehearsed and then jumped back to the first part has points and played fields lying here, too)
    const going = saved > 0 || (state.hadSave && state.begun);
    const old = state.outdated && TEAM_IDS.some((t) => state.teams[t].score > 0);
    const box = el('div', 'host-start');
    box.innerHTML = `
      <div class="host-start-title">${esc(CONFIG.botName)} · Nytårsquiz ${CONFIG.year}</div>
      <div class="host-start-keys">
        ${going
          ? `<b>Mellemrum</b> = fortsæt ved ”${esc(this.scenes[saved]?.title ?? '')}”
             <br><span class="host-start-new"><b>N</b> = start helt forfra (nulstil point)</span>`
          : `<b>Mellemrum</b> = start (fuld skærm)`}
        <br><b>H</b> = hjælp til værten
      </div>
      ${old ? '<div class="host-start-old">Her ligger en aften fra den forrige udgave af showet. Den kan ikke fortsætte i den nye.<br>Når I starter, forsvinder dens point og billeder. Figurerne beholder I. (<b>D</b> = gem billederne først)</div>' : ''}
      <div class="host-start-time">⏱️ ${this.plan.forecast(saved)}</div>
      <div class="host-start-pads">Controllere fundet: <span id="pad-count">0</span></div>
      ${this.stage.software ? '<div class="host-start-pads sure">⚠️ Chrome bruger ikke grafikkortet, så showet bliver meget langsomt.<br>Slå grafikacceleration til i Chromes indstillinger under System, og genstart Chrome.</div>' : ''}`;
    this.stage.hostLayer.appendChild(box);
    void this.remote.addQr(box);
    document.body.dataset.boot = '1';
    const count = window.setInterval(() => {
      const span = document.getElementById('pad-count');
      if (span) span.textContent = String(this.input.connectedCount());
    }, 300);
    const go = (fresh: boolean) => {
      window.clearInterval(count);
      window.removeEventListener('keydown', handler, true);
      box.remove();
      delete document.body.dataset.boot;
      this.audio.unlock();
      if (!document.fullscreenElement) fillScreen();
      if (fresh || state.outdated) state.reset();
      this.goto(fresh ? 0 : saved);
    };
    let sure = !going;
    const handler = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') go(false);
      else if (e.code === 'KeyD' && old && !e.repeat) void import('../scenes/keepsakes.ts').then((m) => m.Keepsakes.rescue(this));
      else if (e.code === 'KeyN' && sure && !e.repeat) go(true);
      else if (e.code === 'KeyN') {
        // (it may be ten o'clock, and somebody has just reloaded the page: one wrong key mustn't cost the family their points)
        if (e.repeat) return;
        sure = true;
        const line = box.querySelector<HTMLElement>('.host-start-new')!;
        line.classList.add('sure');
        line.innerHTML = '<b>N</b> igen = ja, slet aftenens point og billeder (figurerne beholder I)';
      } else return;
      e.preventDefault();
      e.stopImmediatePropagation();
    };
    window.addEventListener('keydown', handler, true);
  }

  /** Remove the current scene and everything it added. */
  private teardown(): void {
    if (!this.current) return;
    this.guard('tryllestaven', () => this.wand.sceneChange());
    this.current.tl.kill();
    try {
      this.current.exit();
    } catch (err) {
      console.error(err);
    }
    this.current.root.remove();
    if (this.stage.hasWorld) this.stage.world.clearContent();
    this.stage.view = null;
    this.stage.fx.clear();
    this.audio.stopVoice();
    this.audio.setAge(0);
    this.kurt.hide();
    this.kurt.voice = 1;
    this._kurt3d?.reset();
    // the games may have two players on each team; everywhere else a team is one
    this.input.perTeam = 1;
    this.input.asking = null;
    this.state.flush();
    this.current = null;
  }

  private mount(def: SceneDef): void {
    quality.enter(def.id);
    fair.weigh(this.state);
    const scene = def.create(this);
    this.current = scene;
    this.failures = 0;
    this.snapped = null;
    scene.root.dataset.scene = def.id;
    this.stage.sceneLayer.appendChild(scene.root);
    this.stage.setMode(scene.mode);
    this.stage.bars(0);
    this.stage.fx.enabled = true;
    if (this.stage.hasWorld && !scene.keepSpectacle) this.stage.world.spectacle.clear();
    document.body.dataset.level = String(scene.level);
    this.hud.setVisible(scene.showScores);
    try {
      scene.enter();
    } catch (err) {
      // (it may never get as far as to a script that could break: "next" must lead on from here, too)
      console.error(err);
      this.scriptBroke();
    }
    this.guard('grafikken', () => this.wand.looks.mounted());
  }

  goto(i: number): void {
    i = Math.max(0, Math.min(this.scenes.length - 1, i));
    this.teardown();
    // (from a game back to its board isn't something new)
    if (i !== this.index) this.wand.looks.reset();
    this.sub = null;
    this.index = i;
    this.state.sceneIndex = i;
    const def = this.scenes[i];
    this.state.part = def.id;
    this.plan.part(def.id);
    this.state.save();
    this.mount(def);
    console.info(`▶ [${i}] ${def.id} – ${def.title}`);
  }

  /**
   * The scene has turned into the next one in the running order by itself, without
   * a cut: it goes on, but a reload (and "back") now belongs to that part.
   */
  become(id: string): void {
    const i = this.scenes.findIndex((s) => s.id === id);
    if (i < 0 || this.sub || !this.current) return;
    this.index = i;
    this.state.sceneIndex = i;
    this.state.part = id;
    this.plan.part(id);
    this.state.save();
    this.current.root.dataset.scene = id;
    console.info(`▶ [${i}] ${id} – ${this.scenes[i].title}`);
  }

  /**
   * Play a scene that is not in the running order – a game started from a
   * board. When it is over ("next" returns false) the show goes back to the
   * scene that started it, behind a curtain in the field's colour. A reload also
   * lands on that scene. (`fun`: it isn't a part of the evening's plan, see openGame.)
   */
  playSub(def: SceneDef, look?: FieldLook, fun = false): void {
    const returnTo = this.sub?.returnTo ?? this.index;
    // (the board works, then: if it breaks down later in the evening, it may start over once more)
    this.mended = -1;
    this.teardown();
    this.sub = { returnTo, id: def.id, title: def.title, look, fun };
    this.mount(def);
    console.info(`▶ [spil] ${def.id} – ${def.title}`);
  }

  /**
   * The host opens a certain game from the phone. `real`: they're choosing a field on
   * that board right now, and this one is played as if they had chosen it themselves.
   * Otherwise it's just for fun: nobody gets any points, the board doesn't hear about
   * it, and afterwards the show is back at the part it came from.
   * False = that can't be done right now, and nothing happens.
   */
  openGame(board: BoardId, key: string, real: boolean): boolean {
    const [c, r] = key.split('-').map(Number);
    const cat = BOARDS[board].categories[c];
    const field = cat?.fields[r];
    if (!field || !this.current || this.curtain.busy) return false;
    if (real) {
      if (!this.current.openField(board, key)) return false;
      // (if the phone has put a break in front of the show, it's over now)
      if (this.wand.still) this.wand.sceneChange();
      return true;
    }
    const look: FieldLook = { color: cat.color };
    void this.forFun(this.game(field, { boardId: board, key, value: BOARDS[board].values[r], world: field.world, look, fun: true }), look);
    return true;
  }

  private async forFun(def: SceneDef, look: FieldLook): Promise<void> {
    const from = this.current;
    this.audio.play('whoosh', { pitch: 0.75, vol: 0.7 });
    await this.curtain.close(look);
    // (unless the host has gone somewhere else in the meantime)
    if (from && this.current === from) {
      from.backSoon = true;
      this.playSub(def, look, true);
    }
    this.curtain.open();
  }

  /** What's being played is just for fun: the time it takes isn't held against anybody (see timeplan.ts). */
  get playingForFun(): boolean {
    return this.sub?.fun ?? false;
  }

  /** On its way from one scene to another behind the curtain. */
  get changing(): boolean {
    return this.curtain.busy;
  }

  /** The id of the running sub-scene (a game), if any. */
  get subId(): string | null {
    return this.sub?.id ?? null;
  }

  /** The running sub-scene (a game), if any. */
  get subInfo(): { id: string; title: string } | null {
    return this.sub ? { id: this.sub.id, title: this.sub.title } : null;
  }

  /** On a board only one of a team's players has anything to do: the one who chooses. */
  private get choosing(): boolean {
    return !this.sub && this.current?.hostInfo()?.chooser !== undefined;
  }
  /** Who has the team's controllers right now (or that one). */
  holder(team: TeamId): string {
    return this.choosing ? this.state.chooser(team).name : this.state.holderName(team);
  }
  /**
   * The host sends a team's controller on. On a board, somebody else chooses then.
   * (During a game it does nothing: those who play are on the screen already.)
   */
  passOn(team: TeamId): void {
    if (this.sub) return;
    if (this.choosing) this.state.passChoice(team);
    else this.state.passController(team);
  }

  next(): void {
    if (this.faint.next()) return;
    if (!this.current || this.curtain.busy) return;
    // whatever the phone has put in front of the show is dealt with first
    if (this.guard('tryllestaven', () => this.wand.next())) return;
    // a scene that has broken down is left at once, whatever it was doing
    let broken = this.failures >= 30;
    if (!broken && this.guard('next', () => this.current!.next()) === true) {
      if (this.snapped === null) return;
      // (its script has broken off. That may have been something small, so the scene gets the first try – but "next" must lead somewhere)
      if (++this.snapped < 2) {
        this.hud.toast('⚠️ Noget gik i stykker. <b>Én gang til</b> = videre', 5000, 'knas');
        return;
      }
      broken = true;
    }
    if (broken && !this.sub && this.current?.resumes && this.mended !== this.index) {
      // a board remembers which fields have been played: from the top of it, once
      this.mended = this.index;
      this.goto(this.index);
      return;
    }
    if (this.sub) {
      const { returnTo, look } = this.sub;
      if (look && !broken) void this.back(returnTo, look);
      else this.goto(returnTo);
    } else if (this.index < this.scenes.length - 1) this.goto(this.index + 1);
  }

  /** The running scene's script has broken down (see Scene.run and Script). */
  scriptBroke(): void {
    this.snapped ??= 0;
  }
  private mended = -1;

  /** From a game back to the board, with a curtain in between. */
  private async back(to: number, look: FieldLook): Promise<void> {
    this.audio.play('whoosh', { pitch: 0.75, vol: 0.7 });
    await this.curtain.close(look);
    this.goto(to);
    this.curtain.open();
  }

  prev(): void {
    if (!this.current) return;
    if (this.guard('tryllestaven', () => this.wand.prev())) return;
    if (this.current.prev() || this.sub || this.index <= 0) return;
    // (on the phone, "back" is right under "next": one wrong tap mustn't cost them the final)
    const now = performance.now();
    if (now - this.backAt > 2600) {
      this.backAt = now;
      this.hud.toast(`◀ Én gang til = tilbage til ”${esc(this.scenes[this.index - 1].title)}”`, 2600, 'tilbage');
      return;
    }
    this.backAt = -Infinity;
    this.goto(this.index - 1);
  }

  private loop(): void {
    // first of all: whatever goes wrong below, there will be a next frame
    requestAnimationFrame(() => this.loop());
    const now = performance.now();
    const ms = now - this.last;
    this.last = now;
    this.step(Math.min(this.maxDt, ms / 1000));
    if (this.drawing) this.draw(ms);
  }

  /** The picture. (`ms` = since the last one.) */
  draw(ms = 16): void {
    if (this.faint.blind) return;
    // (nothing moves behind something that has made the show stand still)
    const still = this.wand.frozen;
    if (!still) this.guard('billedet', () => this.stage.render());
    this.guard('tryllestaven', () => this.wand.draw());
    this.faint.drawn();
    if (still) return;
    if (this.stage.mode === 'world' || this.stage.mode === 'game') quality.frame(ms);
    else if (this.stage.mode === 'off' && !this.stage.covered) quality.idle(ms);
  }

  /** Everything that happens in a frame, except drawing it. */
  step(dt: number): void {
    this.guard('controllerne', () => this.input.poll());
    this.guard('tryllestaven', () => this.wand.tick(dt));
    // the phone can make the show stand still, or go slower or faster
    this.guard('grafikkortet', () => this.faint.update());
    const pace = this.faint.still ? 0 : this.wand.pace;
    const parts = pace > 1 ? 2 : pace > 0 ? 1 : 0;
    for (let i = 0; i < parts; i++) this.advance((dt * pace) / parts);
    this.guard('Kurt', () => this.kurt.update(dt));
    this.guard('pointtavlen', () => this.hud.update(dt));
    this.guard('tæppet', () => this.curtain.update(dt));
    this.guard('tidsplanen', () => this.plan.update());
  }

  /** The scene and its world, a little further. */
  private advance(dt: number): void {
    const scene = this.current;
    if (scene) {
      const ok = this.guard('scenen', () => {
        scene._tick(dt);
        return true;
      });
      this.failures = ok ? 0 : this.failures + 1;
      if (this.failures === 30) {
        this.hud.toast(`⚠️ Noget gik i stykker. <b>Mellemrum</b> = ${this.sub ? 'tilbage til pladen' : 'videre'}`, 9000);
      }
    }
    this.guard('Kurt', () => {
      if (this._kurt3d?.root.visible) this._kurt3d.update(dt, this.kurt.guest ? 0 : this.kurt.mouth, this.kurt.speaking && !this.kurt.guest);
    });
    this.guard('scenens verden', () => this.stage.update(dt));
  }

  private lastError = '';
  /** Run something that must not stop the show: an error is written to the console (once), and we go on. */
  private guard<T>(what: string, fn: () => T): T | undefined {
    try {
      return fn();
    } catch (err) {
      const text = `${what}: ${err instanceof Error ? err.message : String(err)}`;
      if (text !== this.lastError) console.error(`Fejl i ${what}`, err);
      this.lastError = text;
      return undefined;
    }
  }

  // ───────────────────────── host keyboard ─────────────────────────

  private onKey(e: KeyboardEvent): void {
    if (document.body.dataset.boot) return;
    this.audio.unlock();
    if (this.faint.still) {
      if (['Space', 'Enter', 'ArrowRight', 'PageDown'].includes(e.code)) this.faint.next();
      return;
    }
    if (this.panel) {
      this.onPanelKey(e);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    // (while something from the phone fills the picture, only the host's own keys below work)
    if (!this.wand.still && this.current?.onKey(e)) {
      e.preventDefault();
      return;
    }
    switch (e.code) {
      case 'ArrowRight':
      case 'PageDown':
      case 'Space':
      case 'Enter':
        e.preventDefault();
        if (!e.repeat) this.next();
        break;
      case 'ArrowLeft':
      case 'PageUp':
      case 'Backspace':
        e.preventDefault();
        if (!e.repeat) this.prev();
        break;
      case 'KeyF':
        if (e.shiftKey) {
          if (document.fullscreenElement) void document.exitFullscreen();
          else fillScreen();
        }
        break;
      case 'KeyM':
        this.audio.setMuted(!this.audio.muted);
        this.hud.toast(this.audio.muted ? '🔇 Lyd slukket' : '🔊 Lyd tændt');
        break;
      case 'KeyP':
        this.openScorePanel();
        break;
      case 'KeyG':
        this.openMenu();
        break;
      case 'KeyH':
        this.openHelp();
        break;
      case 'KeyT':
        // skip whatever Kurt is saying
        this.audio.stopVoice();
        this.kurt.skip();
        break;
    }
  }

  /** A host panel (P / G / H) is open on the TV. */
  get panelOpen(): boolean {
    return this.panel !== null;
  }

  /** Redraw the score panel, if it is open (the phone changed the points). */
  refreshPanel(): void {
    if (this.panel?.dataset.kind === 'score') this.renderScorePanel();
  }

  closePanel(): void {
    this.panel?.remove();
    this.panel = null;
    delete document.body.dataset.panel;
  }

  private mountPanel(panel: HTMLElement, kind: string): void {
    this.panel = panel;
    panel.dataset.kind = kind;
    document.body.dataset.panel = kind;
    this.stage.hostLayer.appendChild(panel);
  }

  private onPanelKey(e: KeyboardEvent): void {
    e.preventDefault();
    e.stopPropagation();
    const kind = this.panel?.dataset.kind;
    if (e.code === 'Escape' || (kind === 'score' && e.code === 'KeyP') || (kind === 'help' && e.code === 'KeyH') || (kind === 'menu' && e.code === 'KeyG')) {
      this.closePanel();
      return;
    }
    if (kind === 'score') {
      if (e.code === 'ArrowUp' || e.code === 'ArrowDown' || e.code === 'Tab') {
        this.panelTeam = this.panelTeam === 'kids' ? 'adults' : 'kids';
      } else if (e.code === 'ArrowRight') this.state.addScore(this.panelTeam, 100, 'host');
      else if (e.code === 'ArrowLeft') this.state.addScore(this.panelTeam, -100, 'host');
      else if (e.code === 'KeyJ') {
        this.state.teams[this.panelTeam].jokers++;
        this.state.save();
      } else if (e.code === 'KeyC') {
        this.passOn(this.panelTeam);
      } else if (e.code === 'KeyB') {
        this.closePanel();
        this.mixPads();
        return;
      }
      this.renderScorePanel();
    } else if (kind === 'menu') {
      if (e.code === 'ArrowDown') this.menuIndex = Math.min(this.scenes.length - 1, this.menuIndex + 1);
      if (e.code === 'ArrowUp') this.menuIndex = Math.max(0, this.menuIndex - 1);
      if (e.code === 'Enter') {
        this.closePanel();
        // (one opens it to look at the time as well, and gets away from it with Enter: that mustn't begin the game all over again)
        if (this.menuIndex !== this.index) this.goto(this.menuIndex);
        return;
      }
      this.renderMenu();
    }
  }

  private openScorePanel(): void {
    this.mountPanel(el('div', 'host-panel'), 'score');
    this.renderScorePanel();
  }

  private renderScorePanel(): void {
    if (!this.panel) return;
    // (from the finale on, nobody is to know the score, and this panel is on the TV)
    const secret = this.current?.hostInfo()?.secret;
    const rows = TEAM_IDS.map((t) => {
      const s = this.state.teams[t];
      const pad = this.input.hasPad(t) ? `🎮 ${this.input.kind(t)}` : '⌨️ tastatur';
      return `<div class="hp-row ${t === this.panelTeam ? 'sel' : ''}">
        <span>${esc(CONFIG.teams[t].name)}</span><b>${secret ? '🤫' : s.score}</b>
        <span>🃏 ${s.jokers}</span><span>${pad}</span><span>controller: ${esc(this.holder(t))}</span></div>`;
    }).join('');
    this.panel.innerHTML = `<h2>Point (værtspanel)</h2>${rows}
      <p>↑↓ vælg hold · ←→ −/+100 point · J = +1 joker · C = send controlleren videre · B = controllerne er byttet om · Esc = luk</p>`;
  }

  /** A battery runs flat in the middle of a game: who is it, and what do they do now? */
  private padNews(team: TeamId, slot: Slot, news: PadNews): void {
    const [left, right] = ([0, 1] as const).map((s) => `<b>${esc(this.current?.playerOf(team, s) ?? '')}</b>`);
    // (only the games need them all the time. Anywhere else it's nobody's business that one has fallen asleep)
    if (!this.current?.playerOf(team, slot)) return;
    const who = this.input.hasPad(team) ? (slot ? right : left) : `<b>${esc(CONFIG.teams[team].name)}</b>`;
    if (news === 'lost') this.hud.toast(`🎮 ${who} mangler ${this.input.hasPad(team) ? 'sin' : 'deres'} controller! Tryk på en knap på den`, 9000, `pad-${team}`);
    else if (news === 'back') this.hud.toast(`🎮 ${this.input.shared(team) ? `<b>${esc(CONFIG.teams[team].name)}</b>` : who} er med igen!`, 2200, `pad-${team}`);
    else this.hud.toast(`🎮 I deler controlleren nu: ${left} har venstre side, ${right} har højre`, 9000, `pad-${team}`);
  }

  /** The controllers have ended up on the wrong teams: they can be moved on the rule card (see VersusCard.move). */
  mixPads(): void {
    this.input.shaken = true;
    this.input.forget();
    this.hud.toast(`🎮 Byttet om? På det næste regelkort: <b>${this.input.words('Skub pinden mod jeres egen side, og tryk på A')}</b>`, 5600, 'pad');
  }

  private openMenu(): void {
    this.menuIndex = Math.max(0, this.index);
    this.mountPanel(el('div', 'host-panel host-menu'), 'menu');
    this.renderMenu();
  }

  private renderMenu(): void {
    if (!this.panel) return;
    const plan = this.plan.info();
    const items = this.scenes
      .map((s, i) => `<div class="hm-item ${i === this.menuIndex ? 'sel' : ''} ${i === this.index ? 'cur' : ''}"><span>${i + 1}. ${esc(s.title)}</span><i>${plan?.starts[i] ?? ''}</i></div>`)
      .join('');
    this.panel.innerHTML = `<h2>Gå til …</h2><div class="hm-list">${items}</div>
      ${plan ? `<p class="hm-plan">⏱️ Færdig ca. kl. <b>${plan.end}</b>. ${esc(plan.advice)}</p>` : ''}<p>↑↓ vælg · Enter = gå dertil · Esc = luk</p>`;
    this.panel.querySelector('.sel')?.scrollIntoView({ block: 'nearest' });
  }

  private openHelp(): void {
    const panel = el('div', 'host-panel host-help');
    panel.innerHTML = `<h2>Værtens taster</h2>
      <div class="help-cols"><table class="help-keys">
        <tr><td>Mellemrum / → / Enter / PageDown</td><td>Næste</td></tr>
        <tr><td>← / Backspace / PageUp</td><td>Tilbage</td></tr>
        <tr><td>T</td><td>Spring Kurts replik over</td></tr>
        <tr><td>Næste to gange hurtigt</td><td>Stop et spil før tid (i spillene)</td></tr>
        <tr><td>Piletaster</td><td>Flyt markøren på spillepladen (Mellemrum = vælg)</td></tr>
        <tr><td>− og +</td><td>Gør runden et felt kortere eller længere (på spillepladen)</td></tr>
        <tr><td>E to gange</td><td>Afslut runden nu (på spillepladen)</td></tr>
        <tr><td>B</td><td>Ny bold (i Bumperbold, hvis bolden sidder fast)</td></tr>
        <tr><td>D</td><td>Gem plakaten – og én gang til: alle aftenens billeder (fra Kurt-Prisen og frem)</td></tr>
        <tr><td>P</td><td>Pointpanel (ret point og jokere, controllere på forkert hold)</td></tr>
        <tr><td>G</td><td>Tidsplan, og gå til en bestemt del af showet</td></tr>
        <tr><td>M</td><td>Lyd til/fra</td></tr>
        <tr><td>Shift+F</td><td>Fuld skærm</td></tr>
      </table>
      <div class="help-side">${this.remote.qrHtml()}
        <h3>Uden controllere (test)</h3>
        <table>
          <tr><td>${esc(CONFIG.teams.kids.name)}</td><td>1 2 3 4 = A B X Y · WASD = styr · Q = joker</td></tr>
          <tr><td>${esc(CONFIG.teams.adults.name)}</td><td>7 8 9 0 = A B X Y · IJKL = styr · U = joker</td></tr>
        </table>
        <p>Grafik: ${esc(quality.report)}</p>
        <p>Esc = luk</p></div></div>`;
    this.mountPanel(panel, 'help');
  }
}

/**
 * Full screen. Chrome uses the first Esc to leave it again, and the show never
 * hears about that one – when the host only wanted to close a panel. So Esc is
 * ours, and one holds it down for a moment to get out.
 */
function fillScreen(): void {
  const { keyboard } = navigator as { keyboard?: { lock?: (keys: string[]) => Promise<void> } };
  document.documentElement
    .requestFullscreen?.()
    .then(() => keyboard?.lock?.(['Escape']))
    .catch(() => {});
}

/**
 * Keep the screen on. The computer doesn't count controllers as somebody being
 * there: it would fall asleep in the middle of a long game.
 */
function keepAwake(): void {
  // (missing if the page is opened from another computer without https)
  const { wakeLock } = navigator as { wakeLock?: WakeLock };
  if (!wakeLock) return;
  const ask = () => {
    if (document.visibilityState !== 'visible') return;
    wakeLock.request('screen').then(
      // (it's taken back when the page is hidden, or when the battery is low)
      (lock) => lock.addEventListener('release', () => window.setTimeout(ask, 5000), { once: true }),
      () => window.setTimeout(ask, 30000),
    );
  };
  document.addEventListener('visibilitychange', ask);
  ask();
}
