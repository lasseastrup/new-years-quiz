import '../../styles/race.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { LINES } from '../../content/lines.ts';
import type { WorldId } from '../../content/questions.ts';
import { DEFAULT_INTENSITY, type Motor } from '../../engine/audio.ts';
import type { PadEvent } from '../../engine/input.ts';
import { Scene } from '../../engine/scene.ts';
import type { Show } from '../../engine/show.ts';
import { STOPS, type SceneHostInfo } from '../../remote/protocol.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { ease, el, esc } from '../../engine/util.ts';
import { finishGame, pointsFor, type GameCell } from '../common.ts';
import { SplitView } from '../split.ts';
import { buildWorld, type GameWorld } from '../worlds.ts';
import { Particles } from './fx.ts';
import { Kart, angleDiff, type ItemKind } from './kart.ts';
import { TRACKS, Track, buildTrack, type TrackBuild } from './track.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  RACERLØBET – kids against parents in go-karts, split screen, three laps
//  through one of the five worlds. Presents on the track give items: turbo,
//  confetti traps, homing champagne corks and shooting stars.
// ─────────────────────────────────────────────────────────────────────────────

type Phase = 'intro' | 'ready' | 'race' | 'won' | 'outro';

const ITEMS: Record<ItemKind, { icon: string; name: string }> = {
  turbo: { icon: '🚀', name: 'TURBO' },
  triple: { icon: '🚀', name: 'TREDOBBELT TURBO' },
  confetti: { icon: '🎉', name: 'KONFETTIBOMBE' },
  cork: { icon: '🍾', name: 'CHAMPAGNEPROP' },
  star: { icon: '⭐', name: 'STJERNESKUD' },
};

const INTRO: Record<WorldId, string> = {
  slik: LINES.raceIntroSlik,
  stue: LINES.raceIntroStue,
  maane: LINES.raceIntroMaane,
  skov: LINES.raceIntroSkov,
  hav: LINES.raceIntroHav,
};

interface Racer {
  team: TeamId;
  idx: 0 | 1;
  kart: Kart;
  cam: THREE.PerspectiveCamera;
  camPos: THREE.Vector3;
  camLook: THREE.Vector3;
  camYaw: number;
  shake: number;
  hud: HTMLElement;
  lapEl: HTMLElement;
  posEl: HTMLElement;
  itemEl: HTMLElement;
  msgEl: HTMLElement;
  tag: HTMLElement;
  dot: SVGCircleElement;
  motor: Motor | null;
  lap: number;
  place: number;
  msgT: number;
  bot: boolean;
  padCool: number;
  lastItem: ItemKind | null;
  finalLapSaid: boolean;
}

interface Mine {
  root: THREE.Group;
  pos: THREE.Vector3;
  owner: TeamId;
  safe: number;
  life: number;
}

interface Cork {
  root: THREE.Group;
  s: number;
  lat: number;
  pos: THREE.Vector3;
  owner: Racer;
  target: Racer | null;
  life: number;
}

const tmpV = new THREE.Vector3();
const tmpV2 = new THREE.Vector3();

export class RaceGame extends Scene {
  level = 4;
  mode = 'game' as const;
  showScores = false;

  private phase: Phase = 'intro';
  private view!: SplitView;
  private gw!: GameWorld;
  private track!: Track;
  private build!: TrackBuild;
  private racers: Racer[] = [];
  private glow!: Particles;
  private dust!: Particles;
  private confetti!: Particles;
  private mines: Mine[] = [];
  private corks: Cork[] = [];
  private ui!: HTMLElement;
  private timeEl!: HTMLElement;
  private caption!: HTMLElement;
  private captionT = 0;
  private raceTime = 0;
  private laps = CONFIG.games.raceLaps;
  /** How wild the music is (it builds lap by lap). */
  private musicLv = 0;
  private winner: TeamId | null = null;
  private wonAt = 0;
  private resultsShown = false;
  private stopArmed = 0;
  private sayCool = 4;
  private leader: TeamId | null = null;
  private leaderSince = 0;
  private saidLeader: TeamId | null = null;
  private introT = 0;
  private blend = 0;
  private orbit = { pos: new THREE.Vector3(), look: new THREE.Vector3() };
  private exposure0 = 1.05;
  private worldId: WorldId;
  private bots: boolean;

  constructor(
    show: Show,
    private cell: GameCell,
  ) {
    super(show);
    this.worldId = cell.world ?? 'slik';
    // test helpers: ?bots lets both karts drive themselves, ?laps=1 shortens the race
    const q = new URLSearchParams(location.search);
    this.bots = q.has('bots');
    const laps = Number(q.get('laps'));
    if (laps > 0) this.laps = laps;
  }

  // ═════════════════════════════ setup ═════════════════════════════

  enter(): void {
    const st = this.show.stage;
    this.view = new SplitView(st.renderer);
    st.view = this.view;
    this.view.split = 0;
    this.view.solo = 0;

    const id = this.worldId;
    this.track = new Track(TRACKS[id]);
    const track = this.track;
    this.gw = buildWorld(id, {
      seed: 2027 + id.length * 31,
      extent: track.extent + 24,
      free: (x, z, r) => track.free(x, z, r),
      ground: (x, z, b) => track.ground(x, z, b),
      heroes: track.heroes(),
    });
    const theme = this.gw.theme;
    const scene = this.view.scene;
    scene.add(this.gw.root);
    scene.fog = new THREE.FogExp2(theme.fog[0], theme.fog[1]);
    this.view.clearColor.set(theme.fog[0]);
    this.view.bloom.strength = theme.bloom[0];
    this.view.bloom.radius = theme.bloom[1];
    this.view.bloom.threshold = theme.bloom[2];
    this.exposure0 = st.renderer.toneMappingExposure;
    st.renderer.toneMappingExposure = theme.exposure;

    this.build = buildTrack(track);
    scene.add(this.build.root);
    this.build.setLights(0, false);

    this.glow = new Particles(1400, 'glow');
    this.dust = new Particles(900, 'soft', 0.55);
    this.confetti = new Particles(1400, 'confetti');
    scene.add(this.glow.points, this.dust.points, this.confetti.points);

    this.buildHud();
    TEAM_IDS.forEach((team, k) => this.racers.push(this.makeRacer(team, k as 0 | 1)));

    this.view.beforeRender = (_i, cam) => {
      this.gw.beforeRender(cam);
      const h = this.view.pixelHeight;
      for (const p of [this.glow, this.dust, this.confetti]) p.setScale(h, cam.fov);
    };

    // start the orbit where the intro begins, and compile all shaders now (no hitch later)
    this.updateOrbit(0);
    for (const c of this.view.cams) {
      c.position.copy(this.orbit.pos);
      c.lookAt(this.orbit.look);
    }
    try {
      st.renderer.compile(scene, this.view.cams[0]);
    } catch {
      /* not fatal */
    }

    this.show.kurt.setLook('none');
    this.show.audio.setMusic('synthwave');
    void this.run(() => this.intro());
  }

  private makeRacer(team: TeamId, idx: 0 | 1): Racer {
    const kart = new Kart(team, this.track, this.gw.theme.gravity);
    kart.place(-15, idx === 0 ? -3.4 : 3.4);
    kart.assist = CONFIG.fairness.raceAssist[team];
    this.view.scene.add(kart.root, kart.shadow);
    const cfg = CONFIG.teams[team];
    const hud = el('div', `rc-half ${idx === 0 ? 'left' : 'right'}`);
    hud.style.setProperty('--team', cfg.color);
    hud.innerHTML = `
      <div class="rc-lap">OMGANG <b>1</b>/${this.laps}</div>
      <div class="rc-name">${cfg.emoji} ${esc(this.show.state.holderName(team))}</div>
      <div class="rc-item empty"><div class="icon"></div><div class="charges"></div><div class="key">${esc(this.show.input.label(team, 'A'))}</div></div>
      <div class="rc-pos p1">1<small>.</small></div>
      <div class="rc-msg"></div>`;
    this.ui.appendChild(hud);
    const tag = el('div', 'rc-tag hidden', `${cfg.emoji} ${esc(cfg.name)}`);
    tag.style.setProperty('--team', cfg.color);
    this.ui.appendChild(tag);
    const svg = this.ui.querySelector('.rc-map svg')!;
    const dot = document.createElementNS('http://www.w3.org/2000/svg', 'circle');
    dot.setAttribute('r', '7');
    dot.setAttribute('fill', cfg.color);
    dot.setAttribute('stroke', '#ffffff');
    dot.setAttribute('stroke-width', '2.5');
    svg.appendChild(dot);
    const cam = this.view.cams[idx];
    return {
      team,
      idx,
      kart,
      cam,
      camPos: new THREE.Vector3(),
      camLook: new THREE.Vector3(),
      camYaw: kart.yaw,
      shake: 0,
      hud,
      lapEl: hud.querySelector('.rc-lap b')!,
      posEl: hud.querySelector('.rc-pos')!,
      itemEl: hud.querySelector('.rc-item')!,
      msgEl: hud.querySelector('.rc-msg')!,
      tag,
      dot,
      motor: null,
      lap: 1,
      place: 1,
      msgT: 0,
      bot: this.bots,
      padCool: 0,
      lastItem: null,
      finalLapSaid: false,
    };
  }

  private buildHud(): void {
    this.ui = this.html('race');
    this.ui.appendChild(el('div', 'rc-divider'));
    // mini-map
    const tr = this.track;
    let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
    for (let i = 0; i < tr.n; i++) {
      minX = Math.min(minX, tr.px[i]);
      maxX = Math.max(maxX, tr.px[i]);
      minZ = Math.min(minZ, tr.pz[i]);
      maxZ = Math.max(maxZ, tr.pz[i]);
    }
    const size = 200;
    const sc = (size - 24) / Math.max(maxX - minX, maxZ - minZ);
    const ox = (size - (maxX - minX) * sc) / 2;
    const oz = (size - (maxZ - minZ) * sc) / 2;
    this.mapXY = (x: number, z: number) => [ox + (x - minX) * sc, oz + (z - minZ) * sc];
    const pts: string[] = [];
    for (let i = 0; i < tr.n; i += 3) {
      const [x, y] = this.mapXY(tr.px[i], tr.pz[i]);
      pts.push(`${x.toFixed(1)},${y.toFixed(1)}`);
    }
    const [sx, sy] = this.mapXY(tr.px[0], tr.pz[0]);
    const map = el('div', 'rc-map');
    map.innerHTML = `<svg viewBox="0 0 ${size} ${size}" width="${size}" height="${size}">
      <polygon points="${pts.join(' ')}" fill="none" stroke="rgba(0,0,0,.45)" stroke-width="13" stroke-linejoin="round"/>
      <polygon points="${pts.join(' ')}" fill="none" stroke="#ffffff" stroke-width="7" stroke-linejoin="round"/>
      <rect x="${(sx - 6).toFixed(1)}" y="${(sy - 6).toFixed(1)}" width="12" height="12" fill="#111" stroke="#fff" stroke-width="2"/>
    </svg>`;
    this.ui.appendChild(map);
    this.timeEl = el('div', 'rc-time', '0:00');
    this.ui.appendChild(this.timeEl);
    this.caption = el('div', 'rc-caption');
    this.ui.appendChild(this.caption);
  }

  private mapXY: (x: number, z: number) => [number, number] = () => [0, 0];

  // ═════════════════════════════ script ═════════════════════════════

  private async intro(): Promise<void> {
    const theme = this.gw.theme;
    const title = this.html(
      'g-title rc-title',
      `<div class="pop-in">RACERLØBET 🏎️</div><div class="pop-in sub" style="animation-delay:.3s">${esc(theme.name)} · ${this.laps} omgange · ${pointsFor(this.cell)} point</div>`,
    );
    this.show.audio.play('fanfare');
    await this.wait(1.2);
    await this.say(INTRO[this.worldId]);
    title.remove();
    // fly down behind the karts and split the screen in two
    await this.tl.tween(
      2.2,
      (v) => {
        this.blend = v;
        this.view.split = THREE.MathUtils.smoothstep(v, 0.35, 1);
      },
      ease.inOutCubic,
    );
    this.blend = 1;
    this.view.split = 1;
    this.ui.classList.add('on');
    await this.say(LINES.raceIntro2);
    this.show.kurt.hide();
    this.phase = 'ready';
    for (const r of this.racers) {
      r.motor = this.show.audio.motor(r.idx === 0 ? -0.55 : 0.55);
      r.motor?.set(0, 0, 0.8);
    }
    await this.countdown();
    this.phase = 'race';
    this.show.audio.setMusic('chiptune');
    this.raiseMusic(1);
  }

  /** The music builds lap by lap: on the last lap everything plays, with a riser into every phrase. */
  private raiseMusic(lap: number): void {
    const lv = this.laps > 1 ? 0.5 + (0.5 * (lap - 1)) / (this.laps - 1) : 1;
    if (lv <= this.musicLv) return;
    this.musicLv = lv;
    this.show.audio.setIntensity(lv);
  }

  private async countdown(): Promise<void> {
    const box = el('div', 'g-count');
    this.root.appendChild(box);
    const words = ['3', '2', '1', 'KØR!'];
    for (let i = 0; i < words.length; i++) {
      const last = i === words.length - 1;
      this.build.setLights(last ? 0 : i + 1, last);
      box.innerHTML = `<span class="${last ? 'go' : ''}">${esc(words[i])}</span>`;
      this.show.audio.play(last ? 'tada' : 'beep', { vol: last ? 0.8 : 0.6, pitch: last ? 1 : 0.9 + i * 0.12 });
      if (last) break;
      await this.wait(0.85);
    }
    window.setTimeout(() => box.remove(), 1000);
  }

  private async celebrate(team: TeamId, timeUp: boolean): Promise<void> {
    const cfg = CONFIG.teams[team];
    const pts = finishGame(this.show, this.cell, [team]);
    this.show.audio.play('fanfare');
    this.show.audio.play('cheer', { vol: 0.8 });
    this.show.audio.setMusic('groove');
    this.show.audio.setIntensity(0.8, 0);
    const r = this.racer(team);
    this.show.stage.fx.confetti(r.idx === 0 ? 480 : 1440, 300, 260);
    const banner = el('div', 'rc-banner', `🏆 ${cfg.emoji} ${esc(cfg.name.toUpperCase())} VINDER! <b>+${pts}</b>`);
    banner.style.setProperty('--team', cfg.color);
    this.ui.appendChild(banner);
    this.ui.classList.add('won');
    r.msgEl.classList.remove('show');
    if (timeUp) {
      this.captionShow(LINES.raceTimeUp);
      await this.say(LINES.raceTimeUp, { bubble: false });
    }
    const line = team === 'kids' ? LINES.raceWinKids : LINES.raceWinAdults;
    this.captionShow(line, 6);
    await this.say(line, { bubble: false });
  }

  private showResults(): void {
    if (this.resultsShown) return;
    this.resultsShown = true;
    const rows = [...this.racers]
      .sort((a, b) => {
        if (a.kart.finished && b.kart.finished) return a.kart.finishTime - b.kart.finishTime;
        if (a.kart.finished !== b.kart.finished) return a.kart.finished ? -1 : 1;
        return b.kart.prog - a.kart.prog;
      })
      .map((r, k) => {
        const cfg = CONFIG.teams[r.team];
        const t = r.kart.finished ? fmtTime(r.kart.finishTime) : 'ikke i mål';
        return `<div class="rc-row" style="--team:${cfg.color}"><span class="pl">${k + 1}.</span><span class="nm">${cfg.emoji} ${esc(cfg.name)}</span><span class="tm">${t}</span></div>`;
      })
      .join('');
    const box = el('div', 'rc-results', `<div class="hd">🏁 RESULTAT</div>${rows}`);
    this.ui.appendChild(box);
  }

  // ═════════════════════════════ per frame ═════════════════════════════

  update(dt: number): void {
    if (this.stopArmed > 0) this.stopArmed -= dt;
    const racing = this.phase === 'race' || this.phase === 'won' || this.phase === 'outro';
    // the clock runs until everyone is in (or the results are up)
    if (this.phase === 'race' || ((this.phase === 'won' || this.phase === 'outro') && !this.resultsShown)) this.raceTime += dt;
    this.gw.update(dt);
    this.build.update(dt, this.time);
    this.sayCool = Math.max(0, this.sayCool - dt);

    // catch-up: whoever is behind gets a bit more top speed
    const [a, b] = this.racers;
    const gap = Math.abs(a.kart.prog - b.kart.prog);
    for (const r of this.racers) {
      const o = this.other(r);
      const behind = r.kart.prog < o.kart.prog && !r.kart.finished;
      r.kart.catchUp = behind ? CONFIG.fairness.raceCatchUp[r.team] * Math.min(1, gap / 80) : 0;
    }

    for (const r of this.racers) this.driveRacer(r, dt, racing);
    this.collide(a, b);
    this.updateItems(dt);
    this.updatePositions(dt);
    if (this.phase === 'intro' && this.blend < 1) {
      this.introT += dt;
      this.updateOrbit(this.introT);
    }
    for (const r of this.racers) this.updateCamera(r, dt);
    this.updateTags();
    this.glow.update(dt);
    this.dust.update(dt);
    this.confetti.update(dt);

    // timer + time limit
    this.timeEl.textContent = fmtTime(this.raceTime, false);
    if (this.phase === 'race' && this.raceTime >= CONFIG.games.raceSeconds && !this.winner) {
      const lead = a.kart.prog >= b.kart.prog ? a : b;
      this.win(lead, true);
    }
    if (this.phase === 'won' || this.phase === 'outro') {
      const allIn = this.racers.every((r) => r.kart.finished);
      if (!this.resultsShown && (allIn || this.raceTime - this.wonAt > 7)) this.showResults();
    }
    if (this.captionT > 0) {
      this.captionT -= dt;
      if (this.captionT <= 0) this.caption.classList.remove('show');
    }
  }

  private racer(team: TeamId): Racer {
    return this.racers[team === 'kids' ? 0 : 1];
  }

  private other(r: Racer): Racer {
    return this.racers[r.idx === 0 ? 1 : 0];
  }

  private driveRacer(r: Racer, dt: number, racing: boolean): void {
    const k = r.kart;
    const inp = this.show.input;
    let steer = 0;
    let brake = false;
    const auto = r.bot || k.finished;
    if (auto) {
      steer = k.autoSteer(k.finished ? (r.idx === 0 ? -3 : 3) : 0);
    } else {
      const st = inp.stick(r.team);
      steer = Math.abs(st.x) > 0.12 ? st.x : 0;
      brake = inp.held(r.team, 'B') || inp.held(r.team, 'LT') || st.y > 0.85;
    }
    if (r.bot && racing && k.item && k.rolling <= 0 && Math.random() < dt * 0.6) this.useItem(r);
    const ev = k.update(dt, { steer, brake }, racing);
    if (k.finished) k.speed = Math.min(k.speed, k.vmax * 0.6);

    // feedback
    if (ev.wall > 3) {
      this.show.audio.play('thud', { vol: Math.min(0.7, ev.wall / 18), pitch: 1.4 });
      this.show.input.rumble(r.team, 0.5, 0.3, 120);
      tmpV.set(k.x + Math.sin(k.yaw) * 1.2, k.y + 0.6, k.z + Math.cos(k.yaw) * 1.2);
      this.glow.emit(tmpV, { count: 14, spread: 5, colors: ['#ffd23f', '#ff9a2e', '#ffffff'], size: [0.12, 0.25], life: [0.2, 0.45], gravity: 12 });
      r.shake = Math.max(r.shake, Math.min(0.5, ev.wall / 30));
    }
    if (ev.land > 5) {
      this.show.audio.play('thud', { vol: Math.min(0.8, ev.land / 16), pitch: 0.8 });
      this.show.input.rumble(r.team, 0.8, 0.5, 160);
      for (const w of k.rearWheels) this.dust.emit(w, { count: 10, spread: 2.5, vel: tmpV2.set(0, 1.5, 0), colors: this.dustColors(), size: [0.8, 1.6], life: [0.5, 0.9], drag: 2, grow: 2.2 });
      r.shake = Math.max(r.shake, Math.min(0.6, ev.land / 25));
    }
    if (ev.takeoff && k.speed > 18 && this.sayCool <= 0 && Math.random() < 0.3) this.comment(LINES.raceJump);
    if (ev.driftBoost) {
      this.show.audio.play('whoosh', { vol: 0.6, pitch: 1.3 });
      this.flash(r, 'MINI-TURBO!', 'good');
    }

    // particles: drift sparks, boost flames, dust on the verge
    if (k.drifting && !k.air) {
      const col = k.driftCharge > 1.5 ? ['#ff9a2e', '#ffd23f'] : k.driftCharge > 0.7 ? ['#5ad7ff', '#ffffff'] : ['#ffffff'];
      for (const w of k.rearWheels) this.glow.emit(w, { count: 2, spread: 2.2, vel: tmpV2.set(0, 2, 0), colors: col, size: [0.1, 0.22], life: [0.15, 0.35], gravity: 10 });
    }
    if (k.boost > 0 || k.star > 0) {
      for (const e of k.exhaust) this.glow.emit(e, { count: 2, spread: 0.6, vel: tmpV2.set(-Math.sin(k.yaw) * 6, 0.5, -Math.cos(k.yaw) * 6), colors: k.star > 0 ? ['#ff4fd8', '#ffd23f', '#3ddcff'] : ['#ff9a2e', '#ffd23f', '#5ad7ff'], size: [0.25, 0.5], life: [0.15, 0.3], drag: 3 });
    }
    if (k.offroad && Math.abs(k.speed) > 6 && !k.air && Math.random() < dt * 30) {
      this.dust.emit(k.rearWheels[Math.random() < 0.5 ? 0 : 1], { count: 1, spread: 1.2, vel: tmpV2.set(0, 1.2, 0), colors: this.dustColors(), size: [0.6, 1.2], life: [0.5, 0.9], drag: 2, grow: 2 });
    }

    // boost pads
    r.padCool = Math.max(0, r.padCool - dt);
    if (!k.air && r.padCool <= 0) {
      for (const p of this.build.pads) {
        if (Math.abs(this.track.diff(k.s, p.s)) < 3.6 && Math.abs(k.lat - p.lat) < 2.6) {
          k.boost = Math.max(k.boost, 1.15);
          k.boostPower = 1;
          r.padCool = 0.6;
          this.show.audio.play('swoosh-up', { vol: 0.5 });
          this.show.input.rumble(r.team, 0.3, 0.6, 200);
          break;
        }
      }
    }

    // presents
    for (const g of this.build.gifts) {
      if (g.away > 0) continue;
      const dx = g.root.position.x - k.x;
      const dz = g.root.position.z - k.z;
      if (dx * dx + dz * dz < 2.1 * 2.1 && Math.abs(g.root.position.y - 1.2 - k.y) < 2.2) {
        g.away = 3;
        this.glow.emit(g.root.position, { count: 26, spread: 6, colors: ['#ffd23f', '#ffffff', '#ff4d8d', '#3ddcff'], size: [0.15, 0.35], life: [0.3, 0.7], drag: 2 });
        this.show.audio.play('coin', { vol: 0.5 });
        if (!k.item && k.rolling <= 0 && racing) {
          k.rolling = 1.1;
          r.itemEl.classList.remove('empty');
          r.itemEl.classList.add('rolling');
        }
      }
    }
    if (k.rolling > 0) {
      const before = k.rolling;
      k.rolling -= dt;
      const icons = Object.values(ITEMS).map((v) => v.icon);
      if (Math.floor(before * 12) !== Math.floor(k.rolling * 12)) {
        r.itemEl.querySelector('.icon')!.textContent = icons[Math.floor(Math.random() * icons.length)];
        this.show.audio.play('tick', { vol: 0.25 });
      }
      if (k.rolling <= 0) {
        k.rolling = 0;
        k.item = this.rollItem(r);
        k.charges = k.item === 'triple' ? 3 : 1;
        r.itemEl.classList.remove('rolling');
        this.show.audio.play('sparkle', { vol: 0.5 });
        this.renderItem(r);
      }
    }

    // wrong way
    if (k.wrongWay > 1.2 && this.phase === 'race') {
      if (!r.msgEl.classList.contains('warn')) this.flash(r, 'FORKERT VEJ! ↩️', 'warn', 1.6);
      if (this.sayCool <= 0) this.comment(LINES.raceWrongWay);
    }

    // engine
    r.motor?.set(Math.abs(k.speed) / k.vmax, k.boost > 0 ? 1 : 0, 0.8);

    // laps and finish
    const lap = Math.max(1, Math.floor(k.prog / this.track.len) + 1);
    if (lap !== r.lap && !k.finished) {
      if (lap > r.lap) {
        if (lap > this.laps) {
          this.finish(r);
        } else {
          this.show.audio.play('bell', { vol: 0.5 });
          this.raiseMusic(lap);
          if (lap === this.laps) {
            this.flash(r, 'SIDSTE OMGANG!', 'good', 2);
            if (!r.finalLapSaid) {
              r.finalLapSaid = true;
              if (this.racers.every((o) => o === r || o.lap < this.laps)) this.comment(LINES.raceFinalLap, true);
            }
          } else this.flash(r, `OMGANG ${lap}/${this.laps}`, 'info', 1.4);
        }
      }
      r.lap = Math.min(lap, this.laps);
      r.lapEl.textContent = String(r.lap);
    }

    if (r.msgT > 0) {
      r.msgT -= dt;
      if (r.msgT <= 0) r.msgEl.classList.remove('show', 'warn', 'good', 'info');
    }
  }

  private dustColors(): string[] {
    switch (this.worldId) {
      case 'slik':
        return ['#ffffff', '#ffe6f2', '#d9fff0'];
      case 'maane':
        return ['#c9cbd3', '#a9abb4'];
      case 'skov':
        return ['#8f6c45', '#a88a60'];
      case 'hav':
        return ['#f4ddb0', '#e6c48e'];
      default:
        return ['#d8c8b0', '#bfae96'];
    }
  }

  private finish(r: Racer): void {
    const k = r.kart;
    k.finished = true;
    k.finishTime = this.raceTime;
    this.show.audio.play('whistle', { vol: 0.6 });
    this.confetti.emit(tmpV.set(k.x + Math.sin(k.yaw) * 10, k.y + 5, k.z + Math.cos(k.yaw) * 10), { count: 240, spread: 7, vel: tmpV2.set(0, 5, 0), colors: ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff', '#ffffff'], size: [0.25, 0.45], life: [1.6, 2.6], gravity: 5, drag: 1.2 });
    if (!this.winner) {
      this.flash(r, '🏁 I MÅL – 1. PLADS!', 'good', 99);
      this.win(r, false);
    } else {
      this.flash(r, '🏁 I MÅL!', 'info', 99);
    }
  }

  private win(r: Racer, timeUp: boolean): void {
    if (this.winner) return;
    this.winner = r.team;
    this.wonAt = this.raceTime;
    this.phase = 'won';
    void this.run(() => this.celebrate(r.team, timeUp));
  }

  private updatePositions(dt: number): void {
    const [a, b] = this.racers;
    let aFirst: boolean;
    if (a.kart.finished && b.kart.finished) aFirst = a.kart.finishTime <= b.kart.finishTime;
    else if (a.kart.finished !== b.kart.finished) aFirst = a.kart.finished;
    else aFirst = a.kart.prog >= b.kart.prog;
    a.place = aFirst ? 1 : 2;
    b.place = aFirst ? 2 : 1;
    for (const r of this.racers) {
      r.posEl.className = `rc-pos p${r.place}`;
      r.posEl.innerHTML = `${r.place}<small>.</small>`;
      const [x, y] = this.mapXY(r.kart.x, r.kart.z);
      r.dot.setAttribute('cx', x.toFixed(1));
      r.dot.setAttribute('cy', y.toFixed(1));
    }
    // commentary on lead changes (once it has held for a moment)
    if (this.phase !== 'race') return;
    const lead = a.place === 1 ? a : b;
    if (lead.team !== this.leader) {
      this.leader = lead.team;
      this.leaderSince = 0;
    } else this.leaderSince += dt;
    if (this.raceTime > 6 && this.leaderSince > 2 && this.saidLeader !== lead.team && Math.abs(a.kart.prog - b.kart.prog) > 8 && this.sayCool <= 0) {
      this.saidLeader = lead.team;
      this.comment(lead.team === 'kids' ? LINES.raceLeadKids : LINES.raceLeadAdults);
    }
  }

  private collide(a: Racer, b: Racer): void {
    const ka = a.kart;
    const kb = b.kart;
    const dx = kb.x - ka.x;
    const dz = kb.z - ka.z;
    const d = Math.hypot(dx, dz);
    const R = 2.2;
    if (d >= R || d < 1e-4 || Math.abs(ka.y - kb.y) > 1.6) return;
    const nx = dx / d;
    const nz = dz / d;
    const push = (R - d) / 2;
    ka.x -= nx * push;
    ka.z -= nz * push;
    kb.x += nx * push;
    kb.z += nz * push;
    const vel = (k: Kart) => {
      const fx = Math.sin(k.yaw);
      const fz = Math.cos(k.yaw);
      return [fx * k.speed - fz * k.slip, fz * k.speed + fx * k.slip];
    };
    const [vax, vaz] = vel(ka);
    const [vbx, vbz] = vel(kb);
    const rel = (vbx - vax) * nx + (vbz - vaz) * nz;
    if (rel >= 0) return;
    const j = (-(1 + 0.5) * rel) / 2;
    const starA = ka.star > 0 && kb.star <= 0;
    const starB = kb.star > 0 && ka.star <= 0;
    const ja = j * (starA ? 0.3 : starB ? 2.2 : 1);
    const jb = j * (starB ? 0.3 : starA ? 2.2 : 1);
    const apply = (k: Kart, vx: number, vz: number) => {
      const fx = Math.sin(k.yaw);
      const fz = Math.cos(k.yaw);
      k.speed = vx * fx + vz * fz;
      k.slip = vx * -fz + vz * fx;
    };
    apply(ka, vax - nx * ja, vaz - nz * ja);
    apply(kb, vbx + nx * jb, vbz + nz * jb);
    if (starA && kb.hit()) this.onHit(b, 'star');
    if (starB && ka.hit()) this.onHit(a, 'star');
    if (-rel > 2) {
      this.show.audio.play('bump', { vol: Math.min(0.8, -rel / 12) });
      this.show.input.rumble(a.team, 0.6, 0.4, 140);
      this.show.input.rumble(b.team, 0.6, 0.4, 140);
      tmpV.set((ka.x + kb.x) / 2, (ka.y + kb.y) / 2 + 0.8, (ka.z + kb.z) / 2);
      this.glow.emit(tmpV, { count: 16, spread: 6, colors: ['#ffffff', '#ffd23f'], size: [0.12, 0.25], life: [0.2, 0.4], gravity: 10 });
    }
  }

  // ═════════════════════════════ items ═════════════════════════════

  private rollItem(r: Racer): ItemKind {
    const behind = this.other(r).kart.prog - r.kart.prog;
    const x = Math.random();
    let item: ItemKind;
    if (behind <= 4) item = x < 0.45 ? 'turbo' : x < 0.85 ? 'confetti' : 'cork';
    else if (behind < 60) item = x < 0.28 ? 'turbo' : x < 0.52 ? 'triple' : x < 0.84 ? 'cork' : 'star';
    else item = x < 0.32 ? 'triple' : x < 0.58 ? 'cork' : 'star';
    // no two stars in a row
    if (item === r.lastItem && item === 'star') item = 'triple';
    r.lastItem = item;
    return item;
  }

  private renderItem(r: Racer): void {
    const k = r.kart;
    const icon = r.itemEl.querySelector('.icon')!;
    const ch = r.itemEl.querySelector('.charges')!;
    if (!k.item) {
      r.itemEl.classList.add('empty');
      icon.textContent = '';
      ch.textContent = '';
      return;
    }
    r.itemEl.classList.remove('empty');
    icon.textContent = ITEMS[k.item].icon;
    ch.textContent = k.item === 'triple' ? `×${k.charges}` : '';
  }

  private useItem(r: Racer): void {
    const k = r.kart;
    if (!k.item || k.rolling > 0 || this.phase === 'intro' || this.phase === 'ready' || k.finished) return;
    const item = k.item;
    switch (item) {
      case 'turbo':
      case 'triple':
        k.boost = Math.max(k.boost, 1.35);
        k.boostPower = 1;
        this.show.audio.play('whoosh', { vol: 0.8 });
        this.show.input.rumble(r.team, 0.4, 0.9, 400);
        this.flash(r, 'TURBO! 🚀', 'good', 0.9);
        break;
      case 'confetti':
        this.dropMine(r);
        this.show.audio.play('pop', { vol: 0.7 });
        break;
      case 'cork':
        this.fireCork(r);
        this.show.audio.play('pop', { vol: 1 });
        this.show.audio.play('launch', { vol: 0.5 });
        break;
      case 'star':
        k.star = 6;
        k.spin = 0;
        this.show.audio.play('tada', { vol: 0.8 });
        this.show.audio.play('sparkle', { vol: 0.8 });
        this.flash(r, 'STJERNESKUD! ⭐', 'good', 1.4);
        if (this.sayCool <= 0) this.comment(LINES.raceStar);
        break;
    }
    k.charges--;
    if (k.charges <= 0) {
      k.item = null;
      k.charges = 0;
    }
    this.renderItem(r);
  }

  private dropMine(r: Racer): void {
    const k = r.kart;
    const p = this.track.pointAt(k.s - 3.2, k.lat);
    const root = new THREE.Group();
    // a party popper standing on the road, with a glowing ring
    const cone = new THREE.Mesh(new THREE.ConeGeometry(0.55, 1.4, 20, 1, true), new THREE.MeshStandardMaterial({ color: '#ffffff', map: stripeFor(), roughness: 0.4, side: THREE.DoubleSide }));
    cone.position.y = 0.7;
    cone.rotation.x = Math.PI;
    root.add(cone);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.09, 8, 32), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff4fd8').multiplyScalar(2), toneMapped: false }));
    ring.rotation.x = Math.PI / 2;
    ring.position.y = 0.12;
    root.add(ring);
    const burst = new THREE.Mesh(new THREE.IcosahedronGeometry(0.45, 0), new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ff9a00', emissiveIntensity: 1.2, flatShading: true }));
    burst.position.y = 1.55;
    root.add(burst);
    root.position.copy(p);
    this.view.scene.add(root);
    this.mines.push({ root, pos: p.clone(), owner: r.team, safe: 1.4, life: 30 });
  }

  private fireCork(r: Racer): void {
    const k = r.kart;
    const o = this.other(r);
    const ahead = this.track.diff(o.kart.s, k.s);
    const target = !o.kart.finished && o.kart.prog > k.prog && ahead > 0 && ahead < 220 ? o : null;
    const root = new THREE.Group();
    const corkMat = new THREE.MeshStandardMaterial({ color: '#c79a5b', roughness: 0.8 });
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, 0.9, 16), corkMat);
    stem.rotation.x = Math.PI / 2;
    root.add(stem);
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), corkMat);
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 0.45;
    root.add(cap);
    const foil = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.4, 0.25, 16), new THREE.MeshStandardMaterial({ color: '#d4af37', metalness: 0.9, roughness: 0.25 }));
    foil.rotation.x = Math.PI / 2;
    foil.position.z = -0.4;
    root.add(foil);
    root.scale.setScalar(1.5);
    const s = k.s + 3;
    const pos = this.track.pointAt(s, k.lat);
    root.position.copy(pos);
    this.view.scene.add(root);
    this.corks.push({ root, s, lat: k.lat, pos, owner: r, target, life: 5 });
  }

  private updateItems(dt: number): void {
    // confetti traps
    for (let m = this.mines.length - 1; m >= 0; m--) {
      const mine = this.mines[m];
      mine.life -= dt;
      mine.safe -= dt;
      mine.root.rotation.y += dt * 2;
      let hit = false;
      for (const r of this.racers) {
        if (mine.safe > 0 && r.team === mine.owner) continue;
        const dx = r.kart.x - mine.pos.x;
        const dz = r.kart.z - mine.pos.z;
        if (dx * dx + dz * dz < 2.3 * 2.3 && Math.abs(r.kart.y - mine.pos.y) < 2) {
          hit = true;
          this.confetti.emit(tmpV.copy(mine.pos).setY(mine.pos.y + 1.2), { count: 200, spread: 10, vel: tmpV2.set(0, 9, 0), colors: ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff'], size: [0.25, 0.45], life: [1.2, 2.2], gravity: 7, drag: 1.4 });
          this.show.audio.play('pop', { vol: 1 });
          this.show.audio.play('crackle', { vol: 0.7 });
          if (r.kart.hit()) this.onHit(r, 'confetti');
          break;
        }
      }
      if (hit || mine.life <= 0) {
        this.view.scene.remove(mine.root);
        disposeTree(mine.root);
        this.mines.splice(m, 1);
      }
    }
    // champagne corks fly along the track (and home in on the kart ahead)
    for (let c = this.corks.length - 1; c >= 0; c--) {
      const cork = this.corks[c];
      cork.life -= dt;
      cork.s += 58 * dt;
      const t = cork.target;
      if (t) {
        const ahead = this.track.diff(t.kart.s, cork.s);
        const k = Math.min(1, dt * (ahead < 40 ? 6 : 1.5));
        cork.lat += (t.kart.lat - cork.lat) * k;
      }
      cork.lat = Math.max(-this.track.halfW, Math.min(this.track.halfW, cork.lat));
      this.track.pointAt(cork.s, cork.lat, cork.pos);
      cork.pos.y += 1.1 + Math.sin(this.time * 14) * 0.15;
      cork.root.position.copy(cork.pos);
      const d = this.track.dirAt(cork.s);
      cork.root.rotation.y = Math.atan2(d.x, d.z);
      cork.root.rotation.z += dt * 12;
      this.glow.emit(cork.pos, { count: 2, spread: 0.6, vel: tmpV2.set(-d.x * 4, 0.6, -d.z * 4), colors: ['#fff6d0', '#ffe9a0', '#ffffff'], size: [0.15, 0.3], life: [0.25, 0.5], drag: 2 });
      let done = cork.life <= 0;
      for (const r of this.racers) {
        if (r === cork.owner) continue;
        const dx = r.kart.x - cork.pos.x;
        const dz = r.kart.z - cork.pos.z;
        if (dx * dx + dz * dz < 2.0 * 2.0 && Math.abs(r.kart.y + 1 - cork.pos.y) < 2.2) {
          done = true;
          this.glow.emit(cork.pos, { count: 60, spread: 8, colors: ['#fff6d0', '#ffd23f', '#ffffff'], size: [0.2, 0.45], life: [0.3, 0.8], drag: 2 });
          this.show.audio.play('boom', { vol: 0.5, pitch: 1.6 });
          if (r.kart.hit()) this.onHit(r, 'cork');
        }
      }
      if (done) {
        this.view.scene.remove(cork.root);
        disposeTree(cork.root);
        this.corks.splice(c, 1);
      }
    }
  }

  private onHit(r: Racer, by: 'cork' | 'confetti' | 'star'): void {
    this.show.input.rumble(r.team, 1, 1, 500);
    r.shake = 0.7;
    this.flash(r, by === 'cork' ? 'AV! 🍾' : by === 'confetti' ? 'KONFETTI! 🎉' : 'BANK! ⭐', 'warn', 1.2);
    this.show.audio.play('error', { vol: 0.35 });
    if (this.sayCool <= 0 && by !== 'star') this.comment(by === 'cork' ? LINES.raceHit : LINES.raceConfettiHit);
  }

  // ═════════════════════════════ camera + HUD ═════════════════════════════

  private updateOrbit(t: number): void {
    const R = this.track.extent * 1.15 + 30;
    const a = -0.6 + t * 0.55;
    this.orbit.pos.set(Math.cos(a) * R, 62 - Math.min(1, t / 6) * 14, Math.sin(a) * R);
    this.orbit.look.set(0, 0, 0);
  }

  private chase(r: Racer, outPos: THREE.Vector3, outLook: THREE.Vector3): void {
    const k = r.kart;
    const fx = Math.sin(r.camYaw);
    const fz = Math.cos(r.camYaw);
    outPos.set(k.x - fx * 7.6, k.y + 3.2, k.z - fz * 7.6);
    outLook.set(k.x + fx * 4.5, k.y + 1.3, k.z + fz * 4.5);
  }

  private updateCamera(r: Racer, dt: number): void {
    const k = r.kart;
    const target = k.yaw + (k.drifting ? k.driftDir * -0.22 : 0);
    r.camYaw += angleDiff(target, r.camYaw) * Math.min(1, dt * (k.drifting ? 3.5 : 5.5));
    const wantPos = tmpV;
    const wantLook = tmpV2;
    this.chase(r, wantPos, wantLook);
    // never below the road behind the kart
    const q = this.track.nearSample(wantPos.x, wantPos.z, 20);
    if (q.i >= 0) wantPos.y = Math.max(wantPos.y, this.track.by[q.i] + 1.6);
    if (this.phase === 'intro' && this.blend < 1) {
      const b = this.blend;
      r.camPos.copy(this.orbit.pos).lerp(wantPos, b);
      r.camLook.copy(this.orbit.look).lerp(wantLook, b);
    } else {
      const kp = 1 - Math.exp(-dt * 9);
      r.camPos.x += (wantPos.x - r.camPos.x) * kp;
      r.camPos.z += (wantPos.z - r.camPos.z) * kp;
      r.camPos.y += (wantPos.y - r.camPos.y) * (1 - Math.exp(-dt * (k.air ? 3 : 7)));
      r.camLook.lerp(wantLook, 1 - Math.exp(-dt * 12));
    }
    const cam = r.cam;
    cam.position.copy(r.camPos);
    if (r.shake > 0) {
      r.shake = Math.max(0, r.shake - dt * 1.8);
      cam.position.x += (Math.random() - 0.5) * r.shake;
      cam.position.y += (Math.random() - 0.5) * r.shake;
    }
    cam.lookAt(r.camLook);
    const sp = Math.max(0, k.speed) / k.vmax;
    const fov = 62 + Math.min(1.4, sp) * 7 + (k.boost > 0 ? 7 : 0) + (k.star > 0 ? 3 : 0);
    cam.fov += (fov - cam.fov) * Math.min(1, dt * 4);
  }

  private updateTags(): void {
    for (const r of this.racers) {
      const o = this.other(r);
      // r's tag is shown in the other team's half, above r's kart
      const show = this.view.split > 0.9 && this.phase !== 'intro';
      if (!show) {
        r.tag.classList.add('hidden');
        continue;
      }
      tmpV.set(r.kart.x, r.kart.y + 3.1, r.kart.z);
      const p = this.view.project(o.idx, tmpV);
      const dist = Math.hypot(r.kart.x - o.cam.position.x, r.kart.z - o.cam.position.z);
      const fr = this.view.frameRect(o.idx);
      const inside = p.visible && p.x > fr.x + 20 && p.x < fr.x + fr.w - 20 && p.y > 40;
      r.tag.classList.toggle('hidden', !inside || dist > 160 || dist < 13);
      if (inside) {
        r.tag.style.transform = `translate(${p.x.toFixed(0)}px, ${p.y.toFixed(0)}px) scale(${Math.max(0.55, Math.min(1, 30 / dist)).toFixed(2)})`;
      }
    }
  }

  private flash(r: Racer, text: string, kind: 'good' | 'warn' | 'info', secs = 1.2): void {
    r.msgEl.textContent = text;
    r.msgEl.classList.remove('good', 'warn', 'info');
    r.msgEl.classList.add('show', kind);
    r.msgT = secs;
  }

  /** Kurt comments during the race (voice only, plus a small caption). */
  private comment(text: string, force = false): void {
    if (!force && this.sayCool > 0) return;
    this.sayCool = 7;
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
    if (e.btn === 'A' || e.btn === 'X' || e.btn === 'RB' || e.btn === 'RT') {
      const r = this.racer(e.team);
      if (!r.bot) this.useItem(r);
    }
  }

  hostInfo(): SceneHostInfo {
    return { stop: this.phase === 'race' ? STOPS.abort : null };
  }

  next(): boolean {
    switch (this.phase) {
      case 'intro':
        this.skipLine();
        return true;
      case 'ready':
        return true;
      case 'race':
        // aborting needs two presses (no points then)
        if (this.stopArmed > 0) {
          this.phase = 'outro';
          finishGame(this.show, this.cell, []);
          void this.run(() => this.say(LINES.raceOutro));
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast('Tryk igen for at afbryde spillet', 2000);
        return true;
      case 'won':
        if (this.skipLine()) return true;
        this.showResults();
        this.phase = 'outro';
        this.captionShow(LINES.raceOutro, 5);
        void this.run(() => this.say(LINES.raceOutro, { bubble: false }));
        return true;
      case 'outro':
        return this.skipLine();
    }
  }

  exit(): void {
    for (const r of this.racers) r.motor?.stop();
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    this.show.stage.renderer.toneMappingExposure = this.exposure0;
    this.show.stage.fx.clear();
    this.view.dispose();
  }
}

function fmtTime(t: number, tenths = true): string {
  const m = Math.floor(t / 60);
  const s = t - m * 60;
  return tenths ? `${m}:${s.toFixed(1).padStart(4, '0')}` : `${m}:${String(Math.floor(s)).padStart(2, '0')}`;
}

let stripeCache: THREE.CanvasTexture | null = null;
function stripeFor(): THREE.CanvasTexture {
  if (stripeCache) return stripeCache;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 64;
  const g = c.getContext('2d')!;
  const cols = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0'];
  for (let i = 0; i < 8; i++) {
    g.fillStyle = cols[i % cols.length];
    g.fillRect((i * 64) / 8, 0, 64 / 8 + 1, 64);
  }
  stripeCache = new THREE.CanvasTexture(c);
  stripeCache.colorSpace = THREE.SRGBColorSpace;
  return stripeCache;
}

function disposeTree(o: THREE.Object3D): void {
  o.traverse((c) => {
    const m = c as THREE.Mesh;
    if (m.geometry) m.geometry.dispose();
    const mat = m.material as THREE.Material | THREE.Material[] | undefined;
    if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
    else if (mat) mat.dispose();
  });
}
