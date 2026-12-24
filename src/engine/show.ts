import { CONFIG, type TeamId } from '../config.ts';
import { Album } from './album.ts';
import { AudioEngine } from './audio.ts';
import { Input } from './input.ts';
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
import { Alarm } from '../ui/alarm.ts';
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
  /** Sees to it that nobody misses midnight. */
  readonly alarm: Alarm;
  /** Knows when they'll be finished. */
  readonly plan: TimePlan;
  index = -1;
  current: Scene | null = null;
  private last = performance.now();
  private panel: HTMLElement | null = null;
  private panelTeam: TeamId = 'kids';
  private menuIndex = 0;

  private _kurt3d: Kurt3D | null = null;
  private readonly curtain: Curtain;
  private sub: { returnTo: number; id: string; title: string; look?: FieldLook } | null = null;
  /** Longest frame step. `?fast` raises it so slow test machines keep real-time pacing. */
  private maxDt = new URLSearchParams(location.search).has('fast') ? 0.15 : 0.05;
  /** Draw every frame (the test scripts switch it off to play a whole game in seconds). */
  drawing = true;
  /** How many frames in a row the scene has failed: it must never take the whole show down. */
  private failures = 0;

  constructor(readonly scenes: SceneDef[]) {
    this.hud = new Hud(this);
    this.curtain = new Curtain(this.stage.frame);
    this.kurt = new Kurt(this);
    this.wand = new Wand(this);
    this.alarm = new Alarm(this);
    this.plan = new TimePlan(this);
    this.remote = new Remote(this);
    this.stage.onFireworkSound = (name, vol, delay) =>
      this.audio.play(name, { vol: vol * CONFIG.audio.fireworksVolume, delay, pitch: rand(0.85, 1.15) });
    this.stage.onWorld = (w) => {
      w.spectacle.beatSource = () => this.audio.pulse();
      w.spectacle.kurtSource = () => this.kurt3d.root;
    };
    window.addEventListener('keydown', (e) => this.onKey(e));
    this.input.on((e) => {
      if (!this.guard('tryllestaven', () => this.wand.onPad(e))) this.current?.onPad(e);
    });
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
    return (!!this._kurt3d?.root.visible && this.stage.mode === 'world' && !this.stage.covered) || this.kurt.visible;
  }

  /** Start screen for the host (needed anyway: browsers only allow sound after a key press). */
  boot(): void {
    const params = new URLSearchParams(location.search);
    if (params.has('reset')) this.state.reset();
    const jump = params.get('scene');
    if (jump !== null) {
      const i = this.scenes.findIndex((s) => s.id === jump);
      this.goto(i >= 0 ? i : Number(jump) || 0);
      return;
    }
    const saved = this.state.hadSave && this.state.sceneIndex > 0 ? this.state.sceneIndex : 0;
    const box = el('div', 'host-start');
    box.innerHTML = `
      <div class="host-start-title">${esc(CONFIG.botName)} · Nytårsquiz ${CONFIG.year}</div>
      <div class="host-start-keys">
        ${saved
          ? `<b>Mellemrum</b> = fortsæt ved “${esc(this.scenes[saved]?.title ?? '')}”
             <br><b>N</b> = start helt forfra (nulstil point)`
          : `<b>Mellemrum</b> = start (fuld skærm)`}
        <br><b>H</b> = hjælp til værten
      </div>
      <div class="host-start-time">⏱️ ${this.plan.forecast(saved)}</div>
      <div class="host-start-pads">Controllere fundet: <span id="pad-count">0</span></div>`;
    this.stage.hostLayer.appendChild(box);
    void this.remote.addQr(box);
    document.body.dataset.boot = '1';
    const count = window.setInterval(() => {
      const n = (navigator.getGamepads?.() ?? []).filter((g) => g && g.connected).length;
      const span = document.getElementById('pad-count');
      if (span) span.textContent = String(n);
    }, 300);
    const go = (fresh: boolean) => {
      window.clearInterval(count);
      window.removeEventListener('keydown', handler, true);
      box.remove();
      delete document.body.dataset.boot;
      this.audio.unlock();
      if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
      if (fresh) this.state.reset();
      this.goto(fresh ? 0 : saved);
    };
    const handler = (e: KeyboardEvent) => {
      if (e.code === 'Space' || e.code === 'Enter') go(false);
      else if (e.code === 'KeyN') go(true);
      else return;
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
    this.state.flush();
    this.current = null;
  }

  private mount(def: SceneDef): void {
    quality.enter(def.id);
    const scene = def.create(this);
    this.current = scene;
    this.failures = 0;
    scene.root.dataset.scene = def.id;
    this.stage.sceneLayer.appendChild(scene.root);
    this.stage.setMode(scene.mode);
    this.stage.backdrop.resetExtras();
    this.stage.fx.enabled = true;
    if (this.stage.hasWorld && !scene.keepSpectacle) this.stage.world.spectacle.clear();
    document.body.dataset.level = String(scene.level);
    this.hud.setVisible(scene.showScores);
    try {
      scene.enter();
    } catch (err) {
      console.error(err);
    }
  }

  goto(i: number): void {
    i = Math.max(0, Math.min(this.scenes.length - 1, i));
    this.teardown();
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
   * Play a scene that is not in the running order – a game started from a
   * board. When it is over ("next" returns false) the show goes back to the
   * scene that started it, behind a curtain in the field's colour. A reload also
   * lands on that scene.
   */
  playSub(def: SceneDef, look?: FieldLook): void {
    const returnTo = this.sub?.returnTo ?? this.index;
    this.teardown();
    this.sub = { returnTo, id: def.id, title: def.title, look };
    this.mount(def);
    console.info(`▶ [spil] ${def.id} – ${def.title}`);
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

  next(): void {
    if (!this.current || this.curtain.busy) return;
    // whatever the phone has put in front of the show is dealt with first
    if (this.guard('tryllestaven', () => this.wand.next())) return;
    // a scene that has broken down is left at once, whatever it was doing
    const broken = this.failures >= 30;
    if (!broken && this.guard('next', () => this.current!.next()) === true) return;
    if (this.sub) {
      const { returnTo, look } = this.sub;
      if (look && !broken) void this.back(returnTo, look);
      else this.goto(returnTo);
    } else if (this.index < this.scenes.length - 1) this.goto(this.index + 1);
  }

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
    if (this.current.prev() || this.sub) return;
    if (this.index > 0) this.goto(this.index - 1);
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
    // (nothing moves behind something that has made the show stand still)
    const still = this.wand.frozen;
    if (!still) this.guard('billedet', () => this.stage.render());
    this.guard('tryllestaven', () => this.wand.draw());
    if (still) return;
    if (this.stage.mode === 'world' || this.stage.mode === 'game') quality.frame(ms);
    else if (this.stage.mode === 'off' && !this.stage.covered) quality.idle(ms);
  }

  /** Everything that happens in a frame, except drawing it. */
  step(dt: number): void {
    this.guard('controllerne', () => this.input.poll());
    this.guard('tryllestaven', () => this.wand.tick(dt));
    // the phone can make the show stand still, or go slower or faster
    const pace = this.wand.pace;
    const parts = pace > 1 ? 2 : pace > 0 ? 1 : 0;
    for (let i = 0; i < parts; i++) this.advance((dt * pace) / parts);
    this.guard('Kurt', () => this.kurt.update(dt));
    this.guard('pointtavlen', () => this.hud.update(dt));
    this.guard('tæppet', () => this.curtain.update(dt));
    this.guard('vækkeuret', () => this.alarm.update());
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
    if (this.panel) {
      this.onPanelKey(e);
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if (this.alarm.onKey(e)) {
      e.preventDefault();
      return;
    }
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
          else void document.documentElement.requestFullscreen?.();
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
        this.state.passController(this.panelTeam);
      }
      this.renderScorePanel();
    } else if (kind === 'menu') {
      if (e.code === 'ArrowDown') this.menuIndex = Math.min(this.scenes.length - 1, this.menuIndex + 1);
      if (e.code === 'ArrowUp') this.menuIndex = Math.max(0, this.menuIndex - 1);
      if (e.code === 'Enter') {
        this.closePanel();
        this.goto(this.menuIndex);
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
    const rows = TEAM_IDS.map((t) => {
      const s = this.state.teams[t];
      const pad = this.input.hasPad(t) ? `🎮 ${this.input.kind(t)}` : '⌨️ tastatur';
      return `<div class="hp-row ${t === this.panelTeam ? 'sel' : ''}">
        <span>${esc(CONFIG.teams[t].name)}</span><b>${s.score}</b>
        <span>🃏 ${s.jokers}</span><span>${pad}</span><span>controller: ${esc(this.state.holderName(t))}</span></div>`;
    }).join('');
    this.panel.innerHTML = `<h2>Point (værtspanel)</h2>${rows}
      <p>↑↓ vælg hold · ←→ −/+100 point · J = +1 joker · C = send controlleren videre · Esc = luk</p>`;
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
        <tr><td>S</td><td>Prøv midnat om 15 sekunder (i nedtællingen)</td></tr>
        <tr><td>− og +</td><td>Flyt midnat et sekund (i nedtællingen)</td></tr>
        <tr><td>N eller Esc</td><td>Gå til nedtællingen, eller bliv (når vækkeuret ringer før midnat)</td></tr>
        <tr><td>P</td><td>Pointpanel (ret point, jokere, controller-holder)</td></tr>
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
