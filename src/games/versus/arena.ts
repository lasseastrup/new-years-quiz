import '../../styles/race.css';
import '../../styles/act4.css';
import '../../styles/versus.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import type { WorldId } from '../../content/questions.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import type { Btn, PadEvent } from '../../engine/input.ts';
import { Scene } from '../../engine/scene.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { ease, el, esc } from '../../engine/util.ts';
import { STOPS, type SceneHostInfo } from '../../remote/protocol.ts';
import { finishGame, pointsFor, type GameCell } from '../common.ts';
import { Explorer } from '../hunt/models.ts';
import type { Hero } from '../props.ts';
import { Particles } from '../race/fx.ts';
import { SplitView } from '../split.ts';
import { THEMES, buildWorld, type GameWorld, type Theme } from '../worlds.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Shared stage for the versus games of round 2 (Kastekampen, Farvekampen,
//  Lynduellen, Keglekampen): both teams on one court in one of the five worlds, seen by a
//  single TV camera. This file builds the world around the court, flies the
//  camera in, runs the scoreboard and handles the end of the game; each game
//  adds its own court, rules and controls.
//
//  Court space: origin on the floor in the middle of the court, x to the
//  right on screen (the kids play on the left), z towards the camera.
// ─────────────────────────────────────────────────────────────────────────────

export type VsPhase = 'intro' | 'ready' | 'play' | 'won' | 'outro';

export interface CourtCam {
  /** Degrees down from the horizon. */
  pitch: number;
  /** Distance from the camera to the aim point. */
  dist: number;
  /** Vertical field of view. */
  fov: number;
  /** Where the camera looks, in court space. */
  aim: [number, number, number];
}

/** One player on the court (an explorer like in Skattejagt). */
export interface Fighter {
  team: TeamId;
  avatar: Explorer;
  x: number;
  z: number;
  /** Height of the feet above the floor. */
  y: number;
  vy: number;
  air: boolean;
  vx: number;
  vz: number;
  yaw: number;
  phase: number;
  moving: number;
  scale: number;
  tag: HTMLElement;
  bot: boolean;
  /** Poses on top of the walk cycle, set every frame by the game (0 = off). */
  pose: { throw?: number; slam?: number; bowl?: number; hold?: number; cheer?: number; dizzy?: number; fall?: number; ready?: number };
  /** Blink (invulnerable after a hit). */
  hidden?: boolean;
}

interface Stadium {
  /** Landmarks around the court, in court space. */
  heroes: Hero[];
  /** Extra sky light, as in Skattejagt (the camera looks down at the ground). */
  fill: number;
  exposure: number;
  /** Bloom (strength, radius, threshold): weaker than in Skattejagt, where the camera
   *  is down among things; seen from above, the whole sunlit ground would glow. */
  bloom?: [number, number, number];
}

const STADIUMS: Record<WorldId, Stadium> = {
  stue: {
    heroes: [
      { kind: 'rug', x: 0, z: 0, r: 0, scale: 66 },
      { kind: 'sofa', x: 0, z: -66, r: 32, rot: 0 },
      { kind: 'tree', x: -56, z: -40, r: 22, rot: 0.9 },
      { kind: 'lamp', x: 44, z: -48, r: 7 },
      { kind: 'armchair', x: 62, z: -12, r: 17, rot: -1.4 },
    ],
    fill: 1.25,
    exposure: 1.05,
  },
  slik: {
    heroes: [
      { kind: 'cake', x: -34, z: -46, r: 14 },
      { kind: 'rainbow', x: 30, z: -40, r: 5, rot: 1.25 },
    ],
    fill: 1,
    exposure: 1,
  },
  skov: {
    heroes: [
      { kind: 'cottage', x: -34, z: -38, r: 13, rot: 0.7 },
      { kind: 'oak', x: 30, z: -34, r: 9 },
      { kind: 'campfire', x: 22, z: -15, r: 4 },
    ],
    fill: 1.5,
    exposure: 1.2,
    bloom: [0.4, 0.4, 1.0],
  },
  hav: {
    heroes: [
      { kind: 'lighthouse', x: 44, z: -6, r: 9 },
      { kind: 'hut', x: -40, z: 0, r: 9, rot: 1.3 },
      { kind: 'duck', x: 46, z: -64, r: 12, scale: 1.6, rot: -2.2 },
    ],
    fill: 1.4,
    exposure: 1.06,
  },
  maane: {
    heroes: [
      { kind: 'base', x: 0, z: -62, r: 28 },
      { kind: 'rocket', x: -44, z: -34, r: 14 },
      { kind: 'lander', x: 42, z: -28, r: 9, rot: -0.8 },
      { kind: 'flag', x: 21, z: -15, r: 3, rot: 0.3 },
    ],
    fill: 1.35,
    exposure: 1.05,
    bloom: [0.45, 0.4, 1.0],
  },
};

/** Havet: the court is on the beach, the sea starts a little behind it. */
function shoreZ(x: number, hz: number): number {
  return -hz - 2.6 + Math.sin(x * 0.13) * 1.2 + Math.max(0, Math.abs(x) - 34) ** 2 * 0.02;
}

export interface VersusOpts {
  /** Half-size of the court (the ground is flattened there and kept free of scenery). */
  hx: number;
  hz: number;
  cam: CourtCam;
  /** Look towards the sun instead of away from it (sunsets behind the duel). */
  sunAhead?: boolean;
  /** Landmarks the game doesn't want (e.g. a rocket next to its own rocket). */
  skipHeroes?: string[];
}

const DEG = Math.PI / 180;
/** The right arm while holding a bowling ball (see Fighter.pose.hold). */
export const HOLD_ARM = -1.0;
const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

export abstract class VersusGame extends Scene {
  level = 4;
  mode = 'game' as const;
  showScores = false;

  protected phase: VsPhase = 'intro';
  protected view!: SplitView;
  protected gw!: GameWorld;
  protected theme: Theme;
  protected readonly worldId: WorldId;
  /** Everything on the court lives in here (court space). */
  protected readonly court = new THREE.Group();
  protected fighters: Fighter[] = [];
  protected glow!: Particles;
  protected confetti!: Particles;
  protected soft!: Particles;
  protected ui!: HTMLElement;
  protected caption!: HTMLElement;
  protected readonly bots: boolean;
  protected winner: TeamId | null = null;
  protected playTime = 0;
  protected board!: {
    team: Record<TeamId, { box: HTMLElement; holder: HTMLElement; sc: HTMLElement | null; pips: HTMLElement[]; ready: HTMLElement }>;
    mid: HTMLElement;
  };
  private captionT = 0;
  private sayCool = 3;
  private stopArmed = 0;
  private resultsShown = false;
  private exposure0 = 1;
  private camBlend = 0;
  private introT = 0;
  private shakeAmt = 0;
  private scripts = 0;
  private msgEl!: HTMLElement;
  private msgT = 0;
  private help!: HTMLElement;
  private camPos = new THREE.Vector3();
  private camLook = new THREE.Vector3();

  constructor(
    show: Show,
    protected cell: GameCell,
    protected opts: VersusOpts,
  ) {
    super(show);
    this.worldId = cell.world ?? 'stue';
    this.theme = THEMES[this.worldId];
    // test helper: ?bots lets the computer play both teams
    this.bots = new URLSearchParams(location.search).has('bots');
  }

  // ═════════════════════════════ what each game adds ═════════════════════════════

  /** "KASTEKAMPEN 🎯" */
  protected abstract readonly title: string;
  /** Under the title: what it takes to win. */
  protected abstract subtitle(): string;
  /** Build the court (floor, cover, props …) into `this.court`. */
  protected abstract buildCourt(): void;
  /** Kurt's first line (about this world). */
  protected abstract introLine(): string;
  /** The rules, said once the camera is down at the court. */
  protected abstract rulesLines(): string[];
  /** Kurt's fair-play rule for this game, after the rules – only the first time the game is played. */
  protected fairLines(): string[] {
    return [];
  }
  /** Controls reminder at the bottom of the screen. */
  protected abstract helpHtml(): string;
  /** The game itself, after the rules (countdown, rounds …). Call end() when someone wins. */
  protected abstract play(): Promise<void>;
  /** Every frame. */
  protected abstract tick(dt: number): void;
  /** A button pressed by a (human) team. */
  protected abstract press(team: TeamId, btn: Btn): void;
  protected abstract winLine(team: TeamId | null): string;
  protected abstract outroLine(): string;
  /** The results table: header and one value per team. */
  protected abstract results(): { head: string; value: Record<TeamId, string> };
  /** Scoreboard style. */
  protected boardKind(): 'score' | 'pips' {
    return 'score';
  }
  protected pipCount(): number {
    return 3;
  }
  /** The game was stopped by the host (before anyone won). */
  protected onAbort(): void {}

  // ═════════════════════════════ setup ═════════════════════════════

  enter(): void {
    const st = this.show.stage;
    this.view = new SplitView(st.renderer);
    st.view = this.view;
    this.view.split = 0;
    this.view.solo = 0;

    const id = this.worldId;
    const theme = this.theme;
    const stadium = STADIUMS[id];
    const { hx, hz } = this.opts;
    // turn the court so the sun comes from behind the camera (or from behind the court, for sunsets)
    const az = theme.sun.az * DEG;
    const yaw = (this.opts.sunAhead ? -az : Math.PI - az) + 0.55;
    const cos = Math.cos(yaw);
    const sin = Math.sin(yaw);
    const toCourt = (x: number, z: number): [number, number] => [x * cos - z * sin, x * sin + z * cos];
    const toWorld = (x: number, z: number): [number, number] => [x * cos + z * sin, -x * sin + z * cos];

    const flatY = id === 'hav' ? 0.75 : 0;
    const heroes = stadium.heroes
      .filter((h) => !this.opts.skipHeroes?.includes(h.kind))
      .map((h) => {
        const [x, z] = toWorld(h.x, h.z);
        return { ...h, x, z, rot: (h.rot ?? 0) + yaw };
      });
    this.gw = buildWorld(id, {
      seed: 777 + id.length * 31,
      extent: 46,
      free: (x, z, r) => {
        const [cx, cz] = toCourt(x, z);
        // the court and a margin around it
        if (Math.abs(cx) < hx + 4 + r && Math.abs(cz) < hz + 4 + r) return false;
        // nothing between the camera and the court
        if (cz > -hz - 3 - r && Math.abs(cx) < 74) return false;
        // Havet: palms on the beach, not in the sea
        if (id === 'hav' && cz < shoreZ(cx, hz) - 2) return false;
        return true;
      },
      ground: (x, z, base) => {
        const [cx, cz] = toCourt(x, z);
        if (id === 'hav') return beachHeight(cx, cz, hx, hz);
        const dx = Math.max(0, Math.abs(cx) - hx - 3);
        const dz = Math.max(0, Math.abs(cz) - hz - 3);
        const k = THREE.MathUtils.smoothstep(Math.hypot(dx, dz), 0, 16);
        return flatY + (base - flatY) * k;
      },
      heroes,
    });
    const scene = this.view.scene;
    scene.add(this.gw.root);
    scene.fog = new THREE.FogExp2(theme.fog[0], theme.fog[1] * 1.1);
    this.view.clearColor.set(theme.fog[0]);
    this.view.setBloom(stadium.bloom ?? [0.25, 0.35, 1.2]);
    this.exposure0 = st.renderer.toneMappingExposure;
    st.renderer.toneMappingExposure = theme.exposure * stadium.exposure;
    if (stadium.fill !== 1) {
      this.gw.root.traverse((o) => {
        if ((o as THREE.HemisphereLight).isHemisphereLight) (o as THREE.HemisphereLight).intensity *= stadium.fill;
      });
    }

    // Stuen: the court lies on top of the big rug (its top is at 0.12)
    this.court.position.set(0, flatY + (id === 'stue' ? 0.15 : 0), 0);
    this.court.rotation.y = yaw;
    scene.add(this.court);
    this.court.updateMatrixWorld(true);

    this.glow = new Particles(1400, 'glow');
    this.confetti = new Particles(900, 'confetti');
    this.soft = new Particles(1600, 'soft');
    this.court.add(this.glow.points, this.confetti.points, this.soft.points);

    this.buildHud();
    this.buildCourt();

    this.view.beforeRender = (_i, cam) => {
      this.gw.beforeRender(cam);
      const ph = this.view.pixelHeight;
      this.glow.setScale(ph, cam.fov);
      this.confetti.setScale(ph, cam.fov);
      this.soft.setScale(ph, cam.fov);
    };

    this.updateCamera(0);
    const cam = this.view.cams[0];
    cam.position.copy(this.camPos);
    cam.lookAt(this.camLook);
    cam.fov = 55;
    try {
      st.renderer.compile(scene, cam);
    } catch {
      /* not fatal */
    }

    this.show.kurt.setLook('none');
    this.show.audio.setMusic('lounge');
    void this.run(async () => {
      await this.introShow();
      await this.play();
    });
  }

  /** Two scripts can overlap (the host stops a game mid-script): only the last one to finish ends "scripting". */
  run(fn: () => Promise<void>): Promise<void> {
    this.scripts++;
    return super.run(fn).finally(() => {
      this.scripts--;
      if (this.scripts > 0 && this.alive) this.scripting = true;
    });
  }

  protected makeFighter(team: TeamId, x: number, z: number, scale = 1.3): Fighter {
    const avatar = new Explorer(team);
    avatar.root.scale.setScalar(scale);
    avatar.shadow.scale.setScalar(scale);
    this.court.add(avatar.root, avatar.shadow);
    const cfg = CONFIG.teams[team];
    const tag = el('div', 'rc-tag hidden', `${cfg.emoji} ${esc(this.show.state.holderName(team))}`);
    tag.style.setProperty('--team', cfg.color);
    this.ui.appendChild(tag);
    const f: Fighter = {
      team,
      avatar,
      x,
      z,
      y: 0,
      vy: 0,
      air: false,
      vx: 0,
      vz: 0,
      yaw: team === 'kids' ? Math.PI / 2 : -Math.PI / 2,
      phase: Math.random() * 6,
      moving: 0,
      scale,
      tag,
      bot: this.bots,
      pose: {},
    };
    this.fighters.push(f);
    return f;
  }

  protected fighter(team: TeamId): Fighter {
    return this.fighters.find((f) => f.team === team)!;
  }

  private buildHud(): void {
    this.ui = this.html('versus');
    const team = {} as VersusGame['board']['team'];
    const row = el('div', 'vs-board');
    const mid = el('div', 'vs-mid', '');
    for (const t of TEAM_IDS) {
      const cfg = CONFIG.teams[t];
      const box = el('div', `vs-team ${t}`);
      box.style.setProperty('--team', cfg.color);
      const pips = this.boardKind() === 'pips' ? `<div class="pips">${'<i></i>'.repeat(this.pipCount())}</div>` : '<div class="sc">0</div>';
      box.innerHTML = `${pips}<div class="who"><div class="nm">${cfg.emoji} ${esc(cfg.name)}</div><div class="holder"></div></div><div class="ready">KLAR?</div>`;
      team[t] = {
        box,
        holder: box.querySelector('.holder')!,
        sc: box.querySelector('.sc'),
        pips: [...box.querySelectorAll<HTMLElement>('.pips i')],
        ready: box.querySelector('.ready')!,
      };
      team[t].holder.textContent = `🎮 ${this.show.state.holderName(t)}`;
      if (t === 'kids') row.append(box, mid);
      else row.append(box);
    }
    this.ui.appendChild(row);
    this.board = { team, mid };
    this.help = el('div', 'vs-help');
    this.ui.appendChild(this.help);
    this.msgEl = el('div', 'vs-msg');
    this.ui.appendChild(this.msgEl);
    this.caption = el('div', 'rc-caption');
    this.ui.appendChild(this.caption);
  }

  /** The controller holders' names (after passing the controller on). */
  protected refreshHolders(): void {
    for (const t of TEAM_IDS) {
      const name = this.show.state.holderName(t);
      this.board.team[t].holder.textContent = `🎮 ${name}`;
      const f = this.fighters.find((x) => x.team === t);
      if (f) f.tag.textContent = `${CONFIG.teams[t].emoji} ${name}`;
    }
  }

  protected setScore(team: TeamId, text: string, bump = true): void {
    const sc = this.board.team[team].sc;
    if (!sc) return;
    sc.innerHTML = text;
    if (bump) {
      sc.classList.remove('bump');
      void sc.offsetWidth;
      sc.classList.add('bump');
    }
  }

  protected setPips(team: TeamId, n: number): void {
    this.board.team[team].pips.forEach((p, i) => p.classList.toggle('on', i < n));
  }

  protected setMid(html: string, cls = ''): void {
    const m = this.board.mid;
    if (m.innerHTML !== html) m.innerHTML = html;
    m.classList.toggle('low', cls === 'low');
    m.classList.toggle('sudden', cls === 'sudden');
  }

  // ═════════════════════════════ script ═════════════════════════════

  private async introShow(): Promise<void> {
    const title = this.html(
      'g-title rc-title',
      `<div class="pop-in">${this.title}</div><div class="pop-in sub" style="animation-delay:.3s">${esc(this.theme.name)} · ${esc(this.subtitle())} · ${pointsFor(this.cell)} point</div>`,
    );
    this.show.audio.play('fanfare');
    await this.wait(1.2);
    await this.say(this.introLine());
    title.remove();
    // fly down to the court
    await this.tl.tween(2.2, (v) => (this.camBlend = v), ease.inOutCubic);
    this.camBlend = 1;
    this.help.innerHTML = this.helpHtml();
    this.ui.classList.add('on');
    for (const line of this.rulesLines()) await this.say(line);
    const fair = this.fairLines();
    if (fair.length && this.show.state.firstTime(`fair:${this.title}`)) for (const line of fair) await this.say(line);
    this.show.kurt.hide();
  }

  /** 3, 2, 1 … GO! */
  protected async countdown(go: string): Promise<void> {
    this.phase = 'ready';
    const box = el('div', 'g-count');
    this.root.appendChild(box);
    const words = ['3', '2', '1', go];
    for (let i = 0; i < words.length; i++) {
      const last = i === words.length - 1;
      box.innerHTML = `<span class="${last ? 'go' : ''}">${esc(words[i])}</span>`;
      this.show.audio.play(last ? 'tada' : 'beep', { vol: last ? 0.8 : 0.6, pitch: last ? 1 : 0.9 + i * 0.12 });
      if (last) break;
      await this.wait(0.85);
    }
    window.setTimeout(() => box.remove(), 1100);
    this.phase = 'play';
    this.show.audio.setMusic('chiptune');
    this.show.audio.setIntensity(0.5, 0);
  }

  /** Someone won (team) or it's a draw (null). */
  protected end(team: TeamId | null, before?: string): void {
    if (this.phase !== 'play') return;
    this.phase = 'won';
    this.winner = team;
    void this.run(() => this.celebrate(team, before));
  }

  private async celebrate(team: TeamId | null, before?: string): Promise<void> {
    const a = this.show.audio;
    a.play('fanfare');
    a.play('cheer', { vol: 0.8 });
    a.setMusic('groove');
    a.setIntensity(0.8, 0);
    this.ui.classList.add('won');
    this.msgEl.classList.remove('show');
    let banner: HTMLElement;
    if (team) {
      const cfg = CONFIG.teams[team];
      const pts = finishGame(this.show, this.cell, [team]);
      this.show.stage.fx.confetti(team === 'kids' ? 560 : 1360, 300, 260);
      banner = el('div', 'rc-banner', `🏆 ${cfg.emoji} ${esc(cfg.name.toUpperCase())} VINDER! <b>+${pts}</b>`);
      banner.style.setProperty('--team', cfg.color);
    } else {
      const pts = finishGame(this.show, this.cell, ['kids', 'adults'], true);
      this.show.stage.fx.confetti(960, 300, 260);
      banner = el('div', 'rc-banner', `🤝 UAFGJORT! <b>+${pts} til begge</b>`);
      banner.style.setProperty('--team', '#7b61ff');
    }
    this.ui.appendChild(banner);
    if (before) {
      this.captionShow(before);
      await this.say(before, { bubble: false });
    }
    const line = this.winLine(team);
    this.captionShow(line, 6);
    await this.say(line, { bubble: false });
    this.showResults();
  }

  private showResults(): void {
    if (this.resultsShown) return;
    this.resultsShown = true;
    const r = this.results();
    const rows = TEAM_IDS.map((t) => {
      const cfg = CONFIG.teams[t];
      const crown = this.winner === t ? '🏆 ' : '';
      return `<div class="rc-row" style="--team:${cfg.color}"><span class="nm">${crown}${cfg.emoji} ${esc(cfg.name)}</span><span class="tm">${r.value[t]}</span></div>`;
    }).join('');
    this.ui.appendChild(el('div', 'rc-results', `<div class="hd">${r.head}</div>${rows}`));
  }

  // ═════════════════════════════ per frame ═════════════════════════════

  update(dt: number): void {
    if (this.stopArmed > 0) this.stopArmed -= dt;
    this.sayCool = Math.max(0, this.sayCool - dt);
    this.gw.update(dt);
    if (this.phase === 'play') this.playTime += dt;
    this.tick(dt);
    for (const f of this.fighters) this.animateFighter(f, dt);
    if (this.camBlend < 1) this.introT += dt;
    this.updateCamera(dt);
    this.updateTags();
    this.glow.update(dt);
    this.confetti.update(dt);
    this.soft.update(dt);
    if (this.captionT > 0) {
      this.captionT -= dt;
      if (this.captionT <= 0) this.caption.classList.remove('show');
    }
    if (this.msgT > 0) {
      this.msgT -= dt;
      if (this.msgT <= 0) this.msgEl.classList.remove('show');
    }
  }

  private gameCam(pos: THREE.Vector3, look: THREE.Vector3): void {
    const c = this.opts.cam;
    const p = c.pitch * DEG;
    look.set(c.aim[0], c.aim[1], c.aim[2]);
    pos.set(look.x + Math.sin(this.time * 0.23) * 0.35, look.y + Math.sin(p) * c.dist, look.z + Math.cos(p) * c.dist);
  }

  private updateCamera(dt: number): void {
    const cam = this.view.cams[0];
    this.gameCam(tmpV, tmpV2);
    if (this.camBlend < 1) {
      // the intro: a slow circle high over the world, then down to the court
      const t = this.introT;
      const a = -0.95 + t * 0.2;
      const R = 54;
      const ox = Math.sin(a) * R;
      const oz = Math.cos(a) * R;
      const oy = 30 - Math.min(1, t / 8) * 7;
      const b = this.camBlend;
      this.camPos.set(ox, oy, oz).lerp(tmpV, b);
      this.camLook.set(0, 2, 0).lerp(tmpV2, b);
    } else {
      this.camPos.copy(tmpV);
      this.camLook.copy(tmpV2);
    }
    if (this.shakeAmt > 0.001) {
      const s = this.shakeAmt;
      this.camPos.x += (Math.random() * 2 - 1) * s;
      this.camPos.y += (Math.random() * 2 - 1) * s;
      this.shakeAmt *= Math.exp(-dt * 7);
    }
    cam.position.copy(this.court.localToWorld(tmpV.copy(this.camPos)));
    cam.lookAt(this.court.localToWorld(tmpV2.copy(this.camLook)));
    const fov = 55 + (this.opts.cam.fov - 55) * this.camBlend;
    if (Math.abs(cam.fov - fov) > 0.01) {
      cam.fov = fov;
      cam.updateProjectionMatrix();
    }
  }

  protected shake(amount: number): void {
    this.shakeAmt = Math.max(this.shakeAmt, amount);
  }

  /** Court space → 1920×1080 screen position. */
  protected toScreen(x: number, y: number, z: number): { x: number; y: number; visible: boolean } {
    return this.view.project(0, this.court.localToWorld(tmpV.set(x, y, z)));
  }

  private updateTags(): void {
    const show = this.camBlend > 0.95 && this.phase !== 'intro' && this.phase !== 'won' && this.phase !== 'outro';
    for (const f of this.fighters) {
      if (!show) {
        f.tag.classList.add('hidden');
        continue;
      }
      const p = this.toScreen(f.x, f.y + 2.85 * f.scale + 0.3, f.z);
      f.tag.classList.toggle('hidden', !p.visible);
      if (p.visible) f.tag.style.transform = `translate(${p.x.toFixed(0)}px, ${p.y.toFixed(0)}px)`;
    }
  }

  // ═════════════════════════════ fighters ═════════════════════════════

  /** Accelerate towards a wanted velocity and move. */
  protected steer(f: Fighter, ix: number, iz: number, top: number, dt: number, sharp = 10): void {
    const k = 1 - Math.exp(-dt * sharp);
    f.vx += (ix * top - f.vx) * k;
    f.vz += (iz * top - f.vz) * k;
    f.x += f.vx * dt;
    f.z += f.vz * dt;
    const sp = Math.hypot(f.vx, f.vz);
    if (sp > 0.6) f.yaw = turnTo(f.yaw, Math.atan2(f.vx, f.vz), dt * 12);
  }

  /** Keep a fighter out of round obstacles. */
  protected pushOut(f: Fighter, solids: readonly { x: number; z: number; r: number }[], radius: number): void {
    for (const s of solids) {
      const dx = f.x - s.x;
      const dz = f.z - s.z;
      const min = s.r + radius;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-3;
      f.x = s.x + (dx / d) * min;
      f.z = s.z + (dz / d) * min;
    }
  }

  protected clampTo(f: Fighter, x0: number, x1: number, z0: number, z1: number): void {
    if (f.x < x0) [f.x, f.vx] = [x0, Math.max(0, f.vx)];
    if (f.x > x1) [f.x, f.vx] = [x1, Math.min(0, f.vx)];
    if (f.z < z0) [f.z, f.vz] = [z0, Math.max(0, f.vz)];
    if (f.z > z1) [f.z, f.vz] = [z1, Math.min(0, f.vz)];
  }

  /** The two players bump into each other. */
  protected separate(radius: number): void {
    const [a, b] = this.fighters;
    if (!a || !b) return;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const min = radius * 2;
    if (d >= min || Math.abs(a.y - b.y) > 1.5) return;
    const push = (min - d) / 2;
    const nx = d > 1e-3 ? dx / d : 1;
    const nz = d > 1e-3 ? dz / d : 0;
    a.x -= nx * push;
    a.z -= nz * push;
    b.x += nx * push;
    b.z += nz * push;
  }

  private animateFighter(f: Fighter, dt: number): void {
    const sp = Math.hypot(f.vx, f.vz);
    f.moving += (Math.min(1, sp / 6) - f.moving) * Math.min(1, dt * 10);
    f.phase += dt * (5 + 7 * f.moving) * Math.min(1, f.moving * 4);
    const av = f.avatar;
    av.animate(f.phase, f.moving, f.air);
    const p = f.pose;
    av.root.rotation.set(0, f.yaw, 0);
    av.body.rotation.set(0, 0, 0);
    if (p.ready) {
      // crouched and ready, hands up
      const k = p.ready;
      av.body.position.y -= 0.12 * k;
      av.arms[0].rotation.x = -1.1 * k;
      av.arms[1].rotation.x = -1.1 * k;
    }
    if (p.throw !== undefined && p.throw > 0 && p.throw < 1) {
      // arms[0] is the right arm: wind up behind the head, then whip forward
      const k = p.throw;
      const a = k < 0.35 ? THREE.MathUtils.lerp(0, 2.7, ease.outCubic(k / 0.35)) : k < 0.6 ? THREE.MathUtils.lerp(2.7, -1.3, (k - 0.35) / 0.25) : THREE.MathUtils.lerp(-1.3, 0, (k - 0.6) / 0.4);
      av.arms[0].rotation.x = a;
      av.body.rotation.y = k < 0.35 ? -0.35 * (k / 0.35) : -0.35 + 0.7 * Math.min(1, (k - 0.35) / 0.25);
    }
    if (p.hold) {
      // a bowling ball held out in front (right hand), the other hand ready to help
      av.arms[0].rotation.x = HOLD_ARM * p.hold;
      av.arms[1].rotation.x = -0.45 * p.hold;
    }
    if (p.bowl !== undefined && p.bowl > 0 && p.bowl < 1) {
      // bowling: from the hold the arm swings down and back, then low and forward past the
      // ankle (the ball leaves the hand at the bottom, k ≈ 0.65), with a bend at the knees
      const k = p.bowl;
      const L = THREE.MathUtils.lerp;
      const a =
        k < 0.12 ? L(HOLD_ARM, -1.25, ease.outCubic(k / 0.12))
        : k < 0.45 ? L(-1.25, 1.45, ease.inOutCubic((k - 0.12) / 0.33))
        : k < 0.7 ? L(1.45, -1.7, ease.inCubic((k - 0.45) / 0.25))
        : L(-1.7, -0.15, ease.inOutCubic((k - 0.7) / 0.3));
      av.arms[0].rotation.x = a;
      av.arms[1].rotation.x = k < 0.45 ? L(-0.45, 0.5, k / 0.45) : L(0.5, 0, (k - 0.45) / 0.55);
      const bend = Math.sin(Math.min(1, k / 0.66) * Math.PI * 0.5) * (k < 0.66 ? 1 : 1 - (k - 0.66) / 0.34);
      av.body.rotation.x = 0.4 * bend;
      av.body.position.y -= 0.22 * bend;
    }
    if (p.slam !== undefined && p.slam > 0 && p.slam < 1) {
      // both hands up … and down on the buzzer
      const k = p.slam;
      const a = k < 0.4 ? THREE.MathUtils.lerp(0, -2.6, ease.outCubic(k / 0.4)) : THREE.MathUtils.lerp(-2.6, -0.95, Math.min(1, (k - 0.4) / 0.15));
      av.arms[0].rotation.x = a;
      av.arms[1].rotation.x = a;
      av.body.rotation.x = k > 0.4 ? 0.22 : -0.08 * (k / 0.4);
    }
    if (p.cheer) {
      const t = p.cheer;
      av.arms[0].rotation.x = 2.9 + Math.sin(t * 13) * 0.25;
      av.arms[1].rotation.x = 2.9 + Math.sin(t * 13 + 1.5) * 0.25;
      av.body.position.y = Math.abs(Math.sin(t * 7.5)) * 0.45;
    }
    if (p.dizzy) {
      const t = p.dizzy;
      av.root.rotation.z = Math.sin(t * 9) * 0.22;
      av.root.rotation.y = f.yaw + t * 9;
      av.arms[0].rotation.x = -1.6 + Math.sin(t * 15) * 0.6;
      av.arms[1].rotation.x = -1.6 + Math.cos(t * 15) * 0.6;
    }
    if (p.fall) {
      av.root.rotation.x = -1.4 * ease.outBounce(Math.min(1, p.fall));
    }
    av.root.position.set(f.x, f.y, f.z);
    av.root.visible = !f.hidden;
    av.shadow.position.set(f.x, 0.04, f.z);
    av.shadow.scale.setScalar(f.scale * Math.max(0.45, 1 - f.y * 0.12));
  }

  // ═════════════════════════════ text on screen ═════════════════════════════

  /** Floating text over a point on the court. */
  protected popAt(x: number, y: number, z: number, text: string, cls = ''): void {
    const p = this.toScreen(x, y, z);
    if (!p.visible) return;
    const d = el('div', `vs-pop ${cls}`, text);
    d.style.left = `${p.x.toFixed(0)}px`;
    d.style.top = `${p.y.toFixed(0)}px`;
    this.ui.appendChild(d);
    window.setTimeout(() => d.remove(), 1300);
  }

  /** A big message in the middle of the screen. */
  protected message(html: string, cls: 'warn' | 'good' | 'info' | '' = '', secs = 1.4): void {
    this.msgEl.innerHTML = html;
    this.msgEl.classList.remove('warn', 'good', 'info');
    if (cls) this.msgEl.classList.add(cls);
    this.msgEl.classList.add('show');
    this.msgT = secs;
  }

  protected hideMessage(): void {
    this.msgEl.classList.remove('show');
    this.msgT = 0;
  }

  /** Kurt comments while they play (voice plus a small caption). */
  protected comment(text: string, force = false): void {
    if (!force && this.sayCool > 0) return;
    this.sayCool = 5;
    this.captionShow(text);
    void this.show.kurt.say(text, { bubble: false });
  }

  protected captionShow(text: string, secs = 3.5): void {
    this.caption.innerHTML = `<b>KURT:</b> ${esc(text)}`;
    this.caption.classList.add('show');
    this.captionT = secs;
  }

  // ═════════════════════════════ input + host ═════════════════════════════

  onPad(e: PadEvent): void {
    if (!e.team) return;
    const f = this.fighters.find((x) => x.team === e.team);
    if (f?.bot) return;
    this.press(e.team, e.btn);
  }

  hostInfo(): SceneHostInfo {
    return { stop: this.phase === 'play' ? STOPS.abort : null };
  }

  next(): boolean {
    switch (this.phase) {
      case 'intro':
        this.skipLine();
        return true;
      case 'ready':
        return true;
      case 'play':
        // stopping needs two presses (no points then)
        if (this.stopArmed > 0) {
          this.phase = 'outro';
          finishGame(this.show, this.cell, []);
          this.hideMessage();
          this.onAbort();
          void this.run(() => this.say(this.outroLine()));
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast('Tryk igen for at afbryde spillet', 2000);
        return true;
      case 'won':
        if (this.skipLine()) return true;
        this.showResults();
        this.phase = 'outro';
        this.captionShow(this.outroLine(), 5);
        void this.run(() => this.say(this.outroLine(), { bubble: false }));
        return true;
      case 'outro':
        return this.skipLine();
    }
  }

  exit(): void {
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    this.show.stage.renderer.toneMappingExposure = this.exposure0;
    this.show.stage.fx.clear();
    for (const f of this.fighters) f.avatar.dispose();
    this.view.dispose();
  }
}

// ───────────────────────────── helpers ─────────────────────────────

/** Turn an angle towards another by at most `step` (shortest way round). */
export function turnTo(a: number, b: number, step: number): number {
  let d = b - a;
  while (d > Math.PI) d -= Math.PI * 2;
  while (d < -Math.PI) d += Math.PI * 2;
  return a + THREE.MathUtils.clamp(d, -step, step);
}

/** Havet: sand around the court, the sea floor falling away behind it. */
function beachHeight(x: number, z: number, hx: number, hz: number): number {
  const land = 0.75;
  // small dunes, but none on the court
  const away = Math.max(0, Math.abs(x) - hx - 4) + Math.max(0, Math.abs(z) - hz - 4);
  const dunes = Math.sin(x * 0.11 + 0.7) * Math.cos(z * 0.09) * 1.4 * THREE.MathUtils.smoothstep(away, 0, 14);
  const shore = shoreZ(x, hz);
  if (z >= shore) return land + Math.max(0, dunes);
  return Math.max(-4, land - (shore - z) * 0.5);
}

/** Seeded "random" that is the same for both halves of the court (fair cover). */
export function mirrorPairs<T>(list: T[], mirror: (t: T) => T): T[] {
  return [...list, ...list.map(mirror)];
}

/** A plain team colour material. */
export function teamMat(team: TeamId, opts: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color: CONFIG.teams[team].color, roughness: 0.6, ...opts });
}
