import '../../styles/race.css';
import '../../styles/hunt.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { LINES } from '../../content/lines.ts';
import type { WorldId } from '../../content/questions.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import type { PadEvent } from '../../engine/input.ts';
import { Scene } from '../../engine/scene.ts';
import type { Show } from '../../engine/show.ts';
import { STOPS, type SceneHostInfo } from '../../remote/protocol.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { ease, el, esc } from '../../engine/util.ts';
import { finishGame, pointsFor, type GameCell } from '../common.ts';
import { Rng } from '../kit.ts';
import type { Hero } from '../props.ts';
import { Particles } from '../race/fx.ts';
import { angleDiff } from '../race/kart.ts';
import { SplitView } from '../split.ts';
import { THEMES, buildWorld, type GameWorld } from '../worlds.ts';
import { Chest, ChestKit, Explorer, Pillar } from './models.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT – kids against parents, split screen, first person: find the
//  treasure chests hidden behind the scenery of one of the five worlds. The
//  first team to find most of them wins. A hot/cold meter helps everyone, the
//  kids also get a compass, and Kurt points out a chest with a beam of light
//  when nobody has found anything for a while.
// ─────────────────────────────────────────────────────────────────────────────

type Phase = 'intro' | 'ready' | 'hunt' | 'won' | 'outro';

/** Where the hunt happens in each world. */
interface HuntDef {
  /** Half-size of the square you may walk in. */
  extent: number;
  /** Where both teams start, side by side, looking towards +z. */
  start: [number, number];
  heroes: Hero[];
  /** Hand-picked hiding places that are always used (the rest are random): under the table, behind the cake … */
  secrets?: [number, number][];
  /** Havet: radius of the treasure island. */
  island?: number;
  /** More sky light than in the race: at eye height the ground fills half the screen. */
  fill?: number;
  exposure?: number;
}

/** Rotation that makes a hero face the middle of the hunt. */
const facing = (x: number, z: number) => Math.atan2(-x, -z);

const HUNTS: Record<WorldId, HuntDef> = {
  slik: {
    extent: 58,
    start: [0, -38],
    heroes: [
      { kind: 'cake', x: -26, z: 24, r: 14 },
      { kind: 'rainbow', x: 30, z: 6, r: 5, rot: 1.25 },
    ],
    // behind the big cake (as seen from the start), and under the rainbow where it touches the ground
    secrets: [
      [-30.8, 35.3],
      [39, 9],
    ],
  },
  stue: {
    extent: 60,
    start: [0, -26],
    heroes: [
      { kind: 'rug', x: 0, z: 0, r: 0, scale: 72 },
      { kind: 'table', x: 24, z: 30, r: 0, scale: 30, rot: 0.35 },
      { kind: 'sofa', x: 0, z: -88, r: 32, rot: 0 },
      { kind: 'lamp', x: -56, z: -80, r: 7 },
      { kind: 'tv', x: 8, z: 94, r: 26, rot: Math.PI },
      { kind: 'tree', x: -86, z: 28, r: 22, rot: facing(-86, 28) },
      { kind: 'armchair', x: 86, z: -26, r: 17, rot: facing(86, -26) },
    ],
    // under the dining table
    secrets: [[24, 30]],
  },
  maane: {
    extent: 60,
    start: [0, -34],
    heroes: [
      { kind: 'base', x: 0, z: 46, r: 28 },
      { kind: 'rocket', x: -44, z: 16, r: 14 },
      { kind: 'lander', x: 40, z: -8, r: 9, rot: facing(40, -8) },
      { kind: 'flag', x: 48, z: 4, r: 3, rot: facing(48, 4) },
      { kind: 'ufo', x: -30, z: -40, r: 0 },
    ],
    // in the UFO's tractor beam, and behind the rocket
    secrets: [
      [-30, -40],
      [-51.6, 24.6],
    ],
  },
  skov: {
    extent: 56,
    start: [0, -36],
    fill: 1.6,
    exposure: 1.22,
    heroes: [
      { kind: 'cottage', x: -26, z: 26, r: 13, rot: facing(-26, 26) },
      { kind: 'oak', x: 24, z: 16, r: 9 },
      { kind: 'campfire', x: 7, z: -24, r: 6 },
    ],
    // behind the witch's cottage, and between the roots of the big oak
    secrets: [
      [-33.8, 33.8],
      [26.3, 21],
    ],
  },
  hav: {
    extent: 64,
    start: [0, -26],
    island: 58,
    fill: 1.5,
    exposure: 1.08,
    heroes: [
      { kind: 'lighthouse', x: 30, z: 42, r: 9 },
      { kind: 'hut', x: -28, z: -2, r: 9, rot: facing(-28, -2) },
      { kind: 'duck', x: 86, z: -34, r: 12, scale: 1.6, rot: -2.2 },
    ],
    // behind the ice cream bar, and at the foot of the lighthouse
    secrets: [
      [-35.8, -2.6],
      [21.3, 45.8],
    ],
  },
};

const INTRO: Record<WorldId, string> = {
  slik: LINES.huntIntroSlik,
  stue: LINES.huntIntroStue,
  maane: LINES.huntIntroMaane,
  skov: LINES.huntIntroSkov,
  hav: LINES.huntIntroHav,
};

const RADIUS = 0.45; // a hunter's body
const EYE = 1.62;
const WALK = 7; // m/s
const TURN = 2.4; // rad/s
const PICK = 2.0; // walk this close to a chest to open it
const CHEST_R = 0.85; // a chest is solid (it opens long before you touch it)
const CLOSE = 9; // "TÆT PÅ!"

interface Hunter {
  team: TeamId;
  idx: 0 | 1;
  x: number;
  z: number;
  /** Feet height. */
  y: number;
  vy: number;
  air: boolean;
  yaw: number;
  vel: number;
  turnVel: number;
  phase: number;
  moving: number;
  eyeY: number;
  found: number;
  /** Nearest unfound chest: distance and direction. */
  near: Chest | null;
  nearD: number;
  nearA: number;
  closeTo: Set<Chest>;
  avatar: Explorer;
  cam: THREE.PerspectiveCamera;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  compass: boolean;
  hud: HTMLElement;
  slots: HTMLElement[];
  dial: HTMLElement;
  needle: HTMLElement;
  heatBar: HTMLElement;
  heatLbl: HTMLElement;
  msgEl: HTMLElement;
  msgT: number;
  tag: HTMLElement;
  needleA: number;
  bot: boolean;
  botTurn: number;
  botTurnT: number;
  stuckT: number;
  lastX: number;
  lastZ: number;
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();
const GOLD = ['#ffd23f', '#ffe27a', '#fff2b8', '#ffb300', '#ffffff'];

export class HuntGame extends Scene {
  level = 4;
  mode = 'game' as const;
  showScores = false;

  private phase: Phase = 'intro';
  private view!: SplitView;
  private gw!: GameWorld;
  private def: HuntDef;
  private worldId: WorldId;
  private kit!: ChestKit;
  private chests: Chest[] = [];
  private solids: GameWorld['solids'] = [];
  private hunters: Hunter[] = [];
  private pillar!: Pillar;
  private glow!: Particles;
  private confetti!: Particles;
  private ui!: HTMLElement;
  private timeEl!: HTMLElement;
  private caption!: HTMLElement;
  private captionT = 0;
  private huntTime = 0;
  private hintT = 0;
  private hints = 0;
  private lowSaid = false;
  private firstSaid = false;
  private sayCool = 3;
  private stopArmed = 0;
  private winner: TeamId | null = null;
  private resultsShown = false;
  private introT = 0;
  private blend = 0;
  private orbit = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private exposure0 = 1.05;
  private bots: boolean;
  private toWin = Math.min(CONFIG.games.huntToWin, CONFIG.games.huntChests);
  private waterLevel = -Infinity;

  constructor(
    show: Show,
    private cell: GameCell,
  ) {
    super(show);
    this.worldId = cell.world ?? 'skov';
    this.def = HUNTS[this.worldId];
    // test helper: ?bots lets both explorers hunt by themselves
    this.bots = new URLSearchParams(location.search).has('bots');
  }

  // ═════════════════════════════ setup ═════════════════════════════

  enter(): void {
    const st = this.show.stage;
    this.view = new SplitView(st.renderer);
    st.view = this.view;
    this.view.split = 0;
    this.view.solo = 0;

    const id = this.worldId;
    const def = this.def;
    const [sx, sz] = def.start;
    const theme = THEMES[id];
    if (theme.water) this.waterLevel = theme.water.level;
    this.gw = buildWorld(id, {
      seed: 1231 + id.length * 17,
      extent: def.extent,
      // keep the start clear
      free: (x, z, r) => Math.hypot(x - sx, z - sz) > 9 + r,
      ground: def.island ? (x, z, base) => islandHeight(x, z, base, def.island!) : undefined,
      heroes: def.heroes,
    });
    const scene = this.view.scene;
    scene.add(this.gw.root);
    scene.fog = new THREE.FogExp2(theme.fog[0], theme.fog[1] * 1.25);
    this.view.clearColor.set(theme.fog[0]);
    this.view.bloom.strength = theme.bloom[0];
    this.view.bloom.radius = theme.bloom[1];
    this.view.bloom.threshold = theme.bloom[2];
    this.exposure0 = st.renderer.toneMappingExposure;
    st.renderer.toneMappingExposure = theme.exposure * (def.exposure ?? 1);
    if (def.fill) {
      this.gw.root.traverse((o) => {
        if ((o as THREE.HemisphereLight).isHemisphereLight) (o as THREE.HemisphereLight).intensity *= def.fill!;
      });
    }

    // only obstacles near the hunt matter
    const E = def.extent + 4;
    this.solids = this.gw.solids.filter((s) => Math.abs(s.x) < E + s.r && Math.abs(s.z) < E + s.r);

    this.kit = new ChestKit();
    for (const p of this.hidingPlaces()) {
      const c = new Chest(this.kit, p.x, this.groundAt(p.x, p.z), p.z, p.rot);
      c.root.visible = false;
      scene.add(c.root);
      this.chests.push(c);
    }
    this.pillar = new Pillar();
    scene.add(this.pillar.root);

    this.glow = new Particles(1600, 'glow');
    this.confetti = new Particles(900, 'confetti');
    scene.add(this.glow.points, this.confetti.points);

    this.buildHud();
    TEAM_IDS.forEach((team, k) => this.hunters.push(this.makeHunter(team, k as 0 | 1)));

    this.view.beforeRender = (i, cam) => {
      this.gw.beforeRender(cam);
      // you never see yourself, only the other explorer
      const solo = this.blend < 0.6;
      for (const h of this.hunters) {
        const vis = solo || h.idx !== i;
        h.avatar.root.visible = vis;
        h.avatar.shadow.visible = vis;
      }
      this.pillar.setViewer(cam.position);
      const ph = this.view.pixelHeight;
      this.glow.setScale(ph, cam.fov);
      this.confetti.setScale(ph, cam.fov);
    };

    this.updateOrbit(0);
    for (const c of this.view.cams) {
      c.position.copy(this.orbit.pos);
      c.lookAt(this.orbit.look);
      c.fov = 64;
    }
    try {
      st.renderer.compile(scene, this.view.cams[0]);
    } catch {
      /* not fatal */
    }

    this.show.kurt.setLook('none');
    this.show.audio.setMusic('lounge');
    void this.run(() => this.intro());
  }

  /** Spots behind the scenery (as seen from the start), spread over the area. */
  private hidingPlaces(): { x: number; z: number; rot: number }[] {
    const def = this.def;
    const [sx, sz] = def.start;
    const rng = new Rng(4242 + this.worldId.length * 7 + Math.floor(Math.random() * 1000));
    const lim = def.extent - 5;
    const cands: { x: number; z: number }[] = [];
    for (const s of this.gw.spots) {
      if (Math.abs(s.x) > lim || Math.abs(s.z) > lim) continue;
      if (Math.hypot(s.x - sx, s.z - sz) < 16) continue;
      const own = this.solids.find((o) => Math.abs(o.x - s.x) < 0.6 && Math.abs(o.z - s.z) < 0.6);
      const away = Math.atan2(s.x - sx, s.z - sz);
      for (const da of [0, 0.7, -0.7, 1.4, -1.4, 2.2, -2.2]) {
        const a = away + da;
        const d = (own?.r ?? 0) + 1.3;
        const x = s.x + Math.sin(a) * d;
        const z = s.z + Math.cos(a) * d;
        if (Math.abs(x) > lim || Math.abs(z) > lim) continue;
        if (this.blocked(x, z, 0.9) || !this.dryLand(x, z)) continue;
        cands.push({ x, z });
        break;
      }
    }
    const n = CONFIG.games.huntChests;
    const out: { x: number; z: number; rot: number }[] = [];
    // the hand-picked places first: back against the scenery next to it, or facing the start
    for (const [x, z] of def.secrets ?? []) {
      if (out.length >= n) break;
      if (Math.abs(x) > def.extent - 1.5 || Math.abs(z) > def.extent - 1.5 || this.blocked(x, z, 0.8) || !this.dryLand(x, z)) {
        if (import.meta.env.DEV) console.warn(`Skattejagt: the hiding place ${x}, ${z} in ${this.worldId} is blocked`);
        continue;
      }
      const wall = this.solids.find((o) => Math.hypot(x - o.x, z - o.z) < o.r + 3);
      out.push({ x, z, rot: wall ? Math.atan2(x - wall.x, z - wall.z) : Math.atan2(sx - x, sz - z) });
    }
    // the rest random but spread out: shrink the spacing until there are enough
    const order = cands.map((c) => ({ c, k: rng.next() })).sort((a, b) => a.k - b.k).map((o) => o.c);
    for (const spacing of [24, 18, 13, 8, 0]) {
      for (const c of order) {
        if (out.length >= n) break;
        if (out.some((o) => Math.hypot(o.x - c.x, o.z - c.z) < Math.max(spacing, 3))) continue;
        out.push({ x: c.x, z: c.z, rot: rng.range(0, Math.PI * 2) });
      }
      if (out.length >= n) break;
    }
    // not enough scenery: anywhere free
    for (let tries = 0; out.length < n && tries < 400; tries++) {
      const x = rng.range(-lim, lim);
      const z = rng.range(-lim, lim);
      if (Math.hypot(x - sx, z - sz) < 16 || this.blocked(x, z, 1) || !this.dryLand(x, z)) continue;
      if (out.some((o) => Math.hypot(o.x - x, o.z - z) < 8)) continue;
      out.push({ x, z, rot: rng.range(0, Math.PI * 2) });
    }
    return out;
  }

  private makeHunter(team: TeamId, idx: 0 | 1): Hunter {
    const [sx, sz] = this.def.start;
    const x = sx + (idx === 0 ? 2 : -2); // the left half of the screen walks on the left (−x is right when looking at +z)
    const avatar = new Explorer(team);
    this.view.scene.add(avatar.root, avatar.shadow);
    const cfg = CONFIG.teams[team];
    const compass = CONFIG.fairness.huntCompass[team];
    const hud = el('div', `rc-half ${idx === 0 ? 'left' : 'right'}`);
    hud.style.setProperty('--team', cfg.color);
    hud.innerHTML = `
      <div class="hj-count"><span class="lbl">SKATTE</span><div class="slots">${'<i></i>'.repeat(this.toWin)}</div></div>
      <div class="rc-name">${cfg.emoji} ${esc(this.show.state.holderName(team))}</div>
      <div class="hj-compass ${compass ? '' : 'broken'}">
        <div class="dial"><div class="rose">N</div><div class="needle"></div><div class="cap"></div>${compass ? '' : '<div class="crack"></div><div class="sticker">I STYKKER</div>'}</div>
        <div class="heat"><div class="bar"><i></i></div><b>KOLD ❄️</b></div>
      </div>
      <div class="rc-msg"></div>`;
    this.ui.appendChild(hud);
    const tag = el('div', 'rc-tag hidden', `${cfg.emoji} ${esc(cfg.name)}`);
    tag.style.setProperty('--team', cfg.color);
    this.ui.appendChild(tag);
    const y = this.groundAt(x, sz);
    return {
      team,
      idx,
      x,
      z: sz,
      y,
      vy: 0,
      air: false,
      yaw: 0,
      vel: 0,
      turnVel: 0,
      phase: 0,
      moving: 0,
      eyeY: y + EYE,
      found: 0,
      near: null,
      nearD: Infinity,
      nearA: 0,
      closeTo: new Set(),
      avatar,
      cam: this.view.cams[idx],
      camPos: new THREE.Vector3(),
      camLook: new THREE.Vector3(),
      compass,
      hud,
      slots: [...hud.querySelectorAll<HTMLElement>('.hj-count .slots i')],
      dial: hud.querySelector('.hj-compass')!,
      needle: hud.querySelector('.needle')!,
      heatBar: hud.querySelector('.heat .bar i')!,
      heatLbl: hud.querySelector('.heat b')!,
      msgEl: hud.querySelector('.rc-msg')!,
      msgT: 0,
      tag,
      needleA: 0,
      bot: this.bots,
      botTurn: 0,
      botTurnT: 0,
      stuckT: 0,
      lastX: x,
      lastZ: sz,
    };
  }

  private buildHud(): void {
    this.ui = this.html('race hunt');
    this.ui.appendChild(el('div', 'rc-divider'));
    this.timeEl = el('div', 'rc-time', fmtTime(CONFIG.games.huntSeconds));
    this.ui.appendChild(this.timeEl);
    this.caption = el('div', 'rc-caption');
    this.ui.appendChild(this.caption);
  }

  // ═════════════════════════════ script ═════════════════════════════

  private async intro(): Promise<void> {
    const theme = this.gw.theme;
    const title = this.html(
      'g-title rc-title',
      `<div class="pop-in">SKATTEJAGT 🗺️</div><div class="pop-in sub" style="animation-delay:.3s">${esc(theme.name)} · ${this.chests.length} skattekister · ${pointsFor(this.cell)} point</div>`,
    );
    this.show.audio.play('fanfare');
    await this.wait(1.2);
    await this.say(INTRO[this.worldId]);
    title.remove();
    // swoop down to eye height and split the screen
    await this.tl.tween(
      2.4,
      (v) => {
        this.blend = v;
        this.view.split = THREE.MathUtils.smoothstep(v, 0.35, 1);
        if (v > 0.7) for (const c of this.chests) c.root.visible = true;
      },
      ease.inOutCubic,
    );
    this.blend = 1;
    this.view.split = 1;
    for (const c of this.chests) c.root.visible = true;
    this.ui.classList.add('on');
    await this.say(LINES.huntIntro2);
    const kidsOnly = CONFIG.fairness.huntCompass.kids && !CONFIG.fairness.huntCompass.adults;
    const both = CONFIG.fairness.huntCompass.kids && CONFIG.fairness.huntCompass.adults;
    if (kidsOnly || both) await this.say(kidsOnly ? LINES.huntCompassKids : LINES.huntCompassBoth);
    this.show.kurt.hide();
    this.phase = 'ready';
    await this.countdown();
    this.phase = 'hunt';
    this.show.audio.setMusic('chiptune');
    this.show.audio.setIntensity(0.5, 0);
  }

  private async countdown(): Promise<void> {
    const box = el('div', 'g-count');
    this.root.appendChild(box);
    const words = ['3', '2', '1', 'FIND SKATTEN!'];
    for (let i = 0; i < words.length; i++) {
      const last = i === words.length - 1;
      box.innerHTML = `<span class="${last ? 'go' : ''}">${esc(words[i])}</span>`;
      this.show.audio.play(last ? 'tada' : 'beep', { vol: last ? 0.8 : 0.6, pitch: last ? 1 : 0.9 + i * 0.12 });
      if (last) break;
      await this.wait(0.85);
    }
    window.setTimeout(() => box.remove(), 1100);
  }

  private end(team: TeamId | null, timeUp: boolean): void {
    if (this.phase !== 'hunt') return;
    this.phase = 'won';
    this.winner = team;
    this.pillar.hide();
    for (const h of this.hunters) h.vel *= 0.3;
    void this.run(() => this.celebrate(team, timeUp));
  }

  private async celebrate(team: TeamId | null, timeUp: boolean): Promise<void> {
    const a = this.show.audio;
    a.play('fanfare');
    a.play('cheer', { vol: 0.8 });
    a.setMusic('groove');
    a.setIntensity(0.8, 0);
    this.ui.classList.add('won');
    for (const h of this.hunters) h.msgEl.classList.remove('show');
    let banner: HTMLElement;
    let line: string;
    if (team) {
      const cfg = CONFIG.teams[team];
      const pts = finishGame(this.show, this.cell, [team]);
      const h = this.hunter(team);
      this.show.stage.fx.confetti(h.idx === 0 ? 480 : 1440, 300, 260);
      banner = el('div', 'rc-banner', `🏆 ${cfg.emoji} ${esc(cfg.name.toUpperCase())} VINDER! <b>+${pts}</b>`);
      banner.style.setProperty('--team', cfg.color);
      line = team === 'kids' ? LINES.huntWinKids : LINES.huntWinAdults;
    } else {
      const pts = finishGame(this.show, this.cell, ['kids', 'adults'], true);
      this.show.stage.fx.confetti(960, 300, 260);
      banner = el('div', 'rc-banner', `🤝 UAFGJORT! <b>+${pts} til begge</b>`);
      banner.style.setProperty('--team', '#7b61ff');
      line = LINES.huntTie;
    }
    this.ui.appendChild(banner);
    if (timeUp) {
      this.captionShow(LINES.huntTimeUp);
      await this.say(LINES.huntTimeUp, { bubble: false });
    }
    this.captionShow(line, 6);
    await this.say(line, { bubble: false });
    this.showResults();
  }

  private showResults(): void {
    if (this.resultsShown) return;
    this.resultsShown = true;
    const rows = [...this.hunters]
      .sort((a, b) => b.found - a.found)
      .map((h) => {
        const cfg = CONFIG.teams[h.team];
        const coins = h.found > 0 ? '💰'.repeat(h.found) : '–';
        const crown = this.winner === h.team ? '🏆 ' : '';
        return `<div class="rc-row" style="--team:${cfg.color}"><span class="nm">${crown}${cfg.emoji} ${esc(cfg.name)}</span><span class="tm hj-coins">${coins}</span></div>`;
      })
      .join('');
    this.ui.appendChild(el('div', 'rc-results', `<div class="hd">🗺️ SKATTE FUNDET</div>${rows}`));
  }

  // ═════════════════════════════ per frame ═════════════════════════════

  update(dt: number): void {
    if (this.stopArmed > 0) this.stopArmed -= dt;
    this.sayCool = Math.max(0, this.sayCool - dt);
    this.gw.update(dt);
    const hunting = this.phase === 'hunt';
    if (hunting) {
      this.huntTime += dt;
      this.hintT += dt;
    }
    const canWalk = hunting || this.phase === 'won' || this.phase === 'outro';
    for (const h of this.hunters) this.walk(h, dt, canWalk);
    this.separate();
    for (const h of this.hunters) this.sense(h, dt);
    if (hunting) for (const h of this.hunters) this.pickUp(h);
    this.updateChests(dt);
    this.pillar.update(dt);

    if (this.phase === 'intro' && this.blend < 1) {
      this.introT += dt;
      this.updateOrbit(this.introT);
    }
    for (const h of this.hunters) this.updateCamera(h, dt);
    this.updateTags();
    this.glow.update(dt);
    this.confetti.update(dt);

    // clock, hints, time limit
    const left = Math.max(0, CONFIG.games.huntSeconds - this.huntTime);
    this.timeEl.textContent = fmtTime(left);
    if (hunting) {
      if (left <= 20 && !this.lowSaid) {
        this.lowSaid = true;
        this.timeEl.classList.add('low');
        this.show.audio.setMusic('tension');
        this.show.audio.setIntensity(1);
        this.comment(LINES.huntLowTime, true);
      }
      if (this.hintT >= CONFIG.games.huntHintEvery && !this.pillar.active) this.hint();
      if (left <= 0) {
        const [k, p] = this.hunters;
        this.end(k.found === p.found ? null : k.found > p.found ? 'kids' : 'adults', true);
      }
    }
    for (const h of this.hunters) {
      if (h.msgT > 0) {
        h.msgT -= dt;
        if (h.msgT <= 0) h.msgEl.classList.remove('show');
      }
    }
    if (this.captionT > 0) {
      this.captionT -= dt;
      if (this.captionT <= 0) this.caption.classList.remove('show');
    }
  }

  private hunter(team: TeamId): Hunter {
    return this.hunters[team === 'kids' ? 0 : 1];
  }

  private groundAt(x: number, z: number): number {
    const g = this.gw.heightAt(x, z);
    // wading in the shallows: you walk on the sea floor, but never under water
    return Math.max(g, this.waterLevel - 0.25);
  }

  private dryLand(x: number, z: number): boolean {
    return this.gw.heightAt(x, z) > this.waterLevel + 0.35;
  }

  private canStand(x: number, z: number): boolean {
    return this.gw.heightAt(x, z) > this.waterLevel - 0.5;
  }

  private blocked(x: number, z: number, r: number): boolean {
    for (const s of this.solids) {
      if (Math.hypot(x - s.x, z - s.z) < s.r + r) return true;
    }
    return false;
  }

  private walk(h: Hunter, dt: number, active: boolean): void {
    let fwd = 0;
    let turn = 0;
    if (active) {
      if (h.bot) [fwd, turn] = this.botInput(h, dt);
      else {
        const inp = this.show.input;
        const s = inp.stick(h.team);
        const r = inp.stick2(h.team);
        fwd = -s.y;
        turn = THREE.MathUtils.clamp(s.x + r.x, -1, 1);
      }
      if (this.phase !== 'hunt') fwd *= 0.5;
    }
    const top = WALK * CONFIG.fairness.huntSpeed[h.team];
    const want = fwd >= 0 ? fwd * top : fwd * top * 0.55;
    h.vel += (want - h.vel) * (1 - Math.exp(-dt * 9));
    h.turnVel += (turn * TURN - h.turnVel) * (1 - Math.exp(-dt * 12));
    h.yaw -= h.turnVel * dt;
    const px = h.x;
    const pz = h.z;
    h.x += Math.sin(h.yaw) * h.vel * dt;
    h.z += Math.cos(h.yaw) * h.vel * dt;
    this.collide(h, px, pz);

    const gy = this.groundAt(h.x, h.z);
    if (h.air) {
      h.vy -= this.gw.theme.gravity * dt;
      h.y += h.vy * dt;
      if (h.y <= gy) {
        h.y = gy;
        h.air = false;
        h.vy = 0;
        this.show.audio.play('thud', { vol: 0.25, pitch: 1.3 });
      }
    } else {
      h.y = gy;
    }
    const moved = Math.hypot(h.x - px, h.z - pz) / Math.max(dt, 1e-3);
    h.moving += (Math.min(1, moved / top) - h.moving) * Math.min(1, dt * 10);
    h.phase += dt * (5 + 6 * h.moving) * Math.min(1, h.moving * 4);
    // the explorer the other team sees
    h.avatar.root.position.set(h.x, h.y, h.z);
    h.avatar.root.rotation.y = h.yaw;
    h.avatar.animate(h.phase, h.moving, h.air);
    h.avatar.shadow.position.set(h.x, gy + 0.05, h.z);
    const lift = h.y - gy;
    h.avatar.shadow.scale.setScalar(Math.max(0.4, 1 - lift * 0.15));
  }

  private jump(h: Hunter): void {
    if (h.air || !(this.phase === 'hunt' || this.phase === 'won')) return;
    // the same jump height everywhere – except on the Moon, where you float
    const g = this.gw.theme.gravity;
    const height = g < 15 ? 2.6 : 1.3;
    h.vy = Math.sqrt(2 * g * height);
    h.air = true;
    this.show.audio.play('swoosh-up', { vol: 0.3, pitch: 1.6 });
  }

  private collide(h: Hunter, px: number, pz: number): void {
    const feet = h.y - this.groundAt(h.x, h.z);
    for (const s of this.solids) {
      const dx = h.x - s.x;
      const dz = h.z - s.z;
      const min = s.r + RADIUS;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      if (h.air && feet > s.h) continue; // jumped over it
      const d = Math.sqrt(d2) || 1e-3;
      h.x = s.x + (dx / d) * min;
      h.z = s.z + (dz / d) * min;
    }
    // you can't walk through a chest (and get the camera stuck in the gold) until it has sunk into the ground
    for (const c of this.chests) {
      if (c.gone || !c.root.visible || feet > 1) continue;
      const dx = h.x - c.pos.x;
      const dz = h.z - c.pos.z;
      const min = CHEST_R + RADIUS;
      const d2 = dx * dx + dz * dz;
      if (d2 >= min * min) continue;
      const d = Math.sqrt(d2) || 1e-3;
      h.x = c.pos.x + (dx / d) * min;
      h.z = c.pos.z + (dz / d) * min;
    }
    const E = this.def.extent;
    h.x = THREE.MathUtils.clamp(h.x, -E, E);
    h.z = THREE.MathUtils.clamp(h.z, -E, E);
    if (!this.canStand(h.x, h.z)) {
      if (this.canStand(h.x, pz)) h.z = pz;
      else if (this.canStand(px, h.z)) h.x = px;
      else {
        h.x = px;
        h.z = pz;
      }
    }
  }

  /** The two explorers bump into each other. */
  private separate(): void {
    const [a, b] = this.hunters;
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const d = Math.hypot(dx, dz);
    const min = RADIUS * 2.2;
    if (d >= min || Math.abs(a.y - b.y) > 1.8) return;
    const push = (min - d) / 2;
    const nx = d > 1e-3 ? dx / d : 1;
    const nz = d > 1e-3 ? dz / d : 0;
    a.x -= nx * push;
    a.z -= nz * push;
    b.x += nx * push;
    b.z += nz * push;
  }

  /** Nearest chest, the hot/cold meter and the compass. */
  private sense(h: Hunter, dt: number): void {
    let best: Chest | null = null;
    let bd = Infinity;
    for (const c of this.chests) {
      if (c.found) continue;
      const d = Math.hypot(c.pos.x - h.x, c.pos.z - h.z);
      if (d < bd) {
        bd = d;
        best = c;
      }
    }
    h.near = best;
    h.nearD = bd;
    if (best) h.nearA = Math.atan2(best.pos.x - h.x, best.pos.z - h.z);
    const hunting = this.phase === 'hunt';

    // hot / cold
    const heat = best ? THREE.MathUtils.clamp(1 - bd / 70, 0, 1) : 0;
    let lbl = 'KOLD ❄️';
    let col = '#59b8ff';
    if (bd < CLOSE) {
      lbl = 'BRÆNDENDE HED! 🔥';
      col = '#ff4d4d';
    } else if (bd < 20) {
      lbl = 'VARM ☀️';
      col = '#ff9a3c';
    } else if (bd < 38) {
      lbl = 'LUNKEN 🙂';
      col = '#ffd23f';
    }
    if (!best) {
      lbl = 'ALT FUNDET!';
      col = '#4ce0a0';
    }
    if (h.heatLbl.textContent !== lbl) h.heatLbl.textContent = lbl;
    h.dial.style.setProperty('--heat', col);
    h.dial.classList.toggle('hot', bd < CLOSE);
    h.heatBar.style.width = `${(8 + heat * 92).toFixed(1)}%`;

    // the needle: the kids' compass points at the chest, the parents' one just spins
    let target: number;
    if (h.compass && best) target = angleDiff(h.nearA, h.yaw);
    else target = h.needleA + dt * (2.2 + Math.sin(this.time * 1.3) * 3);
    if (h.compass) h.needleA += angleDiff(target, h.needleA) * Math.min(1, dt * 8);
    else h.needleA = target;
    h.needle.style.transform = `rotate(${(-h.needleA * 180) / Math.PI}deg)`;

    // close to a chest for the first time
    if (hunting && best && bd < CLOSE && !h.closeTo.has(best)) {
      h.closeTo.add(best);
      this.flash(h, 'TÆT PÅ! 🔥', 'warn', 1.3);
      this.show.input.rumble(h.team, 0.2, 0.4, 140);
      this.show.audio.play('sparkle', { vol: 0.35, pitch: h.idx === 0 ? 1.1 : 0.9 });
    }
  }

  private pickUp(h: Hunter): void {
    for (const c of this.chests) {
      if (c.found) continue;
      if (Math.hypot(c.pos.x - h.x, c.pos.z - h.z) < PICK && Math.abs(h.y - c.pos.y) < 2.6) this.collect(h, c);
    }
  }

  private collect(h: Hunter, c: Chest): void {
    if (this.phase !== 'hunt') return;
    c.found = h.team;
    c.open();
    h.found++;
    this.hintT = 0;
    // the music builds with every chest the leading team has (the last 20 seconds are flat out anyway)
    if (!this.lowSaid) this.show.audio.setIntensity(0.5 + (0.5 * Math.max(...this.hunters.map((x) => x.found))) / this.toWin);
    if (this.pillar.active) this.pillar.hide();
    const top = c.top;
    this.glow.emit(top, { count: 80, jitter: 0.4, vel: tmpV.set(0, 6, 0), spread: 4.5, colors: GOLD, size: [0.1, 0.24], life: [0.7, 1.4], gravity: 9, drag: 0.6 });
    // small: you are standing right next to it
    this.confetti.emit(top, { count: 60, jitter: 0.3, vel: tmpV.set(0, 7.5, 0), spread: 3, colors: ['#ffd23f', '#ffb300', '#fff2b8'], size: [0.05, 0.1], life: [1.2, 2.0], gravity: 9, drag: 0.8 });
    const a = this.show.audio;
    a.play('coin', { vol: 0.8 });
    a.play('coin', { vol: 0.6, pitch: 1.25, delay: 0.09 });
    a.play('coin', { vol: 0.5, pitch: 1.5, delay: 0.18 });
    a.play('tada', { vol: 0.55, delay: 0.1 });
    this.show.input.rumble(h.team, 0.8, 0.8, 320);
    this.flash(h, 'FUNDET! 💰', 'good', 1.6);
    const slot = h.slots[h.found - 1];
    if (slot) {
      slot.classList.add('on');
      slot.textContent = '💰';
    }
    if (h.found >= this.toWin) {
      this.end(h.team, false);
      return;
    }
    // Kurt keeps score
    if (!this.firstSaid) {
      this.firstSaid = true;
      this.comment(LINES.huntFirst, true);
    } else if (h.found === this.toWin - 1) {
      this.comment(h.team === 'kids' ? LINES.huntOneMoreKids : LINES.huntOneMoreAdults, true);
    } else {
      this.comment(h.team === 'kids' ? LINES.huntFoundKids : LINES.huntFoundAdults);
    }
    if (this.chests.every((x) => x.found)) {
      const [k, p] = this.hunters;
      this.end(k.found === p.found ? null : k.found > p.found ? 'kids' : 'adults', false);
    }
  }

  /** Kurt points out a chest – the one nearest to whoever is behind. */
  private hint(): void {
    const open = this.chests.filter((c) => !c.found);
    if (!open.length) return;
    const [k, p] = this.hunters;
    const helped = k.found === p.found ? (Math.random() < 0.5 ? k : p) : k.found < p.found ? k : p;
    // the nearest chest that nobody is standing next to already (the meter shows those)
    let best = open[0];
    let bd = Infinity;
    for (const c of open) {
      const d = Math.hypot(c.pos.x - helped.x, c.pos.z - helped.z);
      const crowded = this.hunters.some((h) => Math.hypot(c.pos.x - h.x, c.pos.z - h.z) < 12);
      const score = d + (crowded ? 1000 : 0);
      if (score < bd) {
        bd = score;
        best = c;
      }
    }
    this.pillar.show(best.pos, 9);
    this.hintT = 0;
    this.hints++;
    this.show.audio.play('swoosh-up', { vol: 0.5, pitch: 0.8 });
    this.show.audio.play('sparkle', { vol: 0.5, delay: 0.2 });
    this.comment(this.hints % 2 ? LINES.huntHint : LINES.huntHint2, true);
  }

  private updateChests(dt: number): void {
    for (const c of this.chests) {
      c.update(dt, this.time);
      if (c.found || !c.root.visible) continue;
      c.glintT -= dt;
      if (c.glintT <= 0) {
        c.glintT = 0.45 + Math.random() * 0.5;
        const p = c.top;
        p.y -= 0.25;
        this.glow.emit(p, { count: 3, jitter: 0.55, vel: tmpV.set(0, 0.6, 0), spread: 0.3, colors: GOLD, size: [0.12, 0.26], life: [0.5, 0.9], gravity: 0, drag: 1 });
      }
    }
    // the beam fizzes
    if (this.pillar.active) {
      const p = this.pillar.root.position;
      this.glow.emit(tmpV2.set(p.x, p.y + 0.5, p.z), { count: 2, jitter: 1.2, vel: tmpV.set(0, 7, 0), spread: 0.8, colors: GOLD, size: [0.18, 0.32], life: [1.2, 2.2], gravity: -1, drag: 0.2 });
    }
  }

  // ═════════════════════════════ bots (testing) ═════════════════════════════

  private botInput(h: Hunter, dt: number): [number, number] {
    if (!h.near) return [0, 0];
    // stuck behind something? turn away for a moment
    h.stuckT += dt;
    if (h.stuckT > 0.8) {
      const moved = Math.hypot(h.x - h.lastX, h.z - h.lastZ);
      if (moved < 1.2 && h.botTurnT <= 0) {
        h.botTurnT = 0.7;
        h.botTurn = Math.random() < 0.5 ? -1 : 1;
      }
      h.stuckT = 0;
      h.lastX = h.x;
      h.lastZ = h.z;
    }
    if (h.botTurnT > 0) {
      h.botTurnT -= dt;
      return [0.8, h.botTurn];
    }
    const delta = angleDiff(h.nearA, h.yaw);
    const turn = THREE.MathUtils.clamp(-delta * 2.5, -1, 1);
    return [Math.abs(delta) < 1.1 ? 1 : 0.25, turn];
  }

  // ═════════════════════════════ camera + HUD ═════════════════════════════

  private updateOrbit(t: number): void {
    const R = this.def.extent * 1.25 + 18;
    const a = -1.2 + t * 0.32;
    this.orbit.pos.set(Math.sin(a) * R, 52 - Math.min(1, t / 8) * 10, Math.cos(a) * R);
    this.orbit.look.set(0, 0, 0);
  }

  private updateCamera(h: Hunter, dt: number): void {
    // eye height follows the ground softly (steps and slopes), jumps directly
    const want = h.y + EYE;
    h.eyeY = h.air ? want : h.eyeY + (want - h.eyeY) * (1 - Math.exp(-dt * 14));
    const bob = h.air ? 0 : Math.sin(h.phase * 2) * 0.06 * h.moving;
    tmpV.set(h.x, h.eyeY + bob, h.z);
    tmpV2.set(h.x + Math.sin(h.yaw) * 10, h.eyeY - 1.3, h.z + Math.cos(h.yaw) * 10);
    if (this.phase === 'intro' && this.blend < 1) {
      const b = this.blend;
      h.camPos.copy(this.orbit.pos).lerp(tmpV, b);
      h.camLook.copy(this.orbit.look).lerp(tmpV2, b);
    } else {
      h.camPos.copy(tmpV);
      h.camLook.copy(tmpV2);
    }
    const cam = h.cam;
    cam.position.copy(h.camPos);
    cam.lookAt(h.camLook);
    const fov = this.blend < 1 ? 64 + (72 - 64) * this.blend : 72 + Math.max(0, h.vel) * 0.25;
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 6);
  }

  private updateTags(): void {
    for (const h of this.hunters) {
      const o = this.hunters[h.idx === 0 ? 1 : 0];
      // h's tag is shown in the other team's half, above h's head
      const show = this.view.split > 0.9 && this.phase !== 'intro';
      if (!show) {
        h.tag.classList.add('hidden');
        continue;
      }
      tmpV.set(h.x, h.y + 3.1, h.z);
      const p = this.view.project(o.idx, tmpV);
      const dist = Math.hypot(h.x - o.x, h.z - o.z);
      const fr = this.view.frameRect(o.idx);
      const inside = p.visible && p.x > fr.x + 20 && p.x < fr.x + fr.w - 20 && p.y > 40;
      h.tag.classList.toggle('hidden', !inside || dist > 70 || dist < 2.5);
      if (inside) h.tag.style.transform = `translate(${p.x.toFixed(0)}px, ${p.y.toFixed(0)}px) scale(${Math.max(0.55, Math.min(1, 14 / dist)).toFixed(2)})`;
    }
  }

  private flash(h: Hunter, text: string, kind: 'good' | 'warn' | 'info', secs = 1.2): void {
    h.msgEl.textContent = text;
    h.msgEl.classList.remove('good', 'warn', 'info');
    h.msgEl.classList.add('show', kind);
    h.msgT = secs;
  }

  /** Kurt comments during the hunt (voice plus a small caption). */
  private comment(text: string, force = false): void {
    if (!force && this.sayCool > 0) return;
    this.sayCool = 6;
    this.captionShow(text);
    void this.show.kurt.say(text, { bubble: false });
  }

  private captionShow(text: string, secs = 3.5): void {
    this.caption.innerHTML = `<b>KURT:</b> ${esc(text)}`;
    this.caption.classList.add('show');
    this.captionT = secs;
  }

  // ═════════════════════════════ input ═════════════════════════════

  onPad(e: PadEvent): void {
    if (!e.team) return;
    const h = this.hunter(e.team);
    if (h.bot) return;
    if (e.btn === 'B' || e.btn === 'A' || e.btn === 'Y') this.jump(h);
  }

  hostInfo(): SceneHostInfo {
    return { stop: this.phase === 'hunt' ? STOPS.abort : null };
  }

  next(): boolean {
    switch (this.phase) {
      case 'intro':
        this.skipLine();
        return true;
      case 'ready':
        return true;
      case 'hunt':
        // stopping needs two presses (no points then)
        if (this.stopArmed > 0) {
          this.phase = 'outro';
          finishGame(this.show, this.cell, []);
          this.pillar.hide();
          void this.run(() => this.say(LINES.huntOutro));
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast('Tryk igen for at afbryde spillet', 2000);
        return true;
      case 'won':
        if (this.skipLine()) return true;
        this.showResults();
        this.phase = 'outro';
        this.captionShow(LINES.huntOutro, 5);
        void this.run(() => this.say(LINES.huntOutro, { bubble: false }));
        return true;
      case 'outro':
        return this.skipLine();
    }
  }

  exit(): void {
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    this.show.stage.renderer.toneMappingExposure = this.exposure0;
    this.show.stage.fx.clear();
    for (const h of this.hunters) h.avatar.dispose();
    this.pillar.dispose();
    this.view.dispose();
    this.kit.dispose();
  }
}

/** Havet: a round treasure island with a sandy beach, the sea floor around it. */
function islandHeight(x: number, z: number, sea: number, radius: number): number {
  const a = Math.atan2(z, x);
  const R = radius + Math.sin(a * 3 + 0.5) * 6 + Math.sin(a * 5 + 2) * 3;
  const d = Math.hypot(x, z) - R; // negative on the island
  const land = 0.75 + Math.sin(x * 0.08) * Math.cos(z * 0.07) * 0.3 + (d < 0 ? Math.min(-d, 30) * 0.035 : 0);
  if (d < 0) return land;
  const k = THREE.MathUtils.smoothstep(d, 4, 34);
  return land + (sea - land) * k;
}

function fmtTime(t: number): string {
  const s = Math.ceil(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
