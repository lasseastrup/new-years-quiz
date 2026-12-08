import '../styles/showdown.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { FINALE_LEGS, LINES, SAY } from '../content/lines.ts';
import {
  SHOP,
  freeTicketTeam,
  getPurchases,
  itemById,
  savePurchases,
  upgradesOf,
  type Purchases,
  type UpgradeId,
} from '../content/shop.ts';
import { DEFAULT_INTENSITY } from '../engine/audio.ts';
import { Scene } from '../engine/scene.ts';
import { CamRig } from '../engine/camrig.ts';
import { TEAM_IDS, otherTeam } from '../engine/state.ts';
import { BTN_COLORS, type Btn, type PadEvent } from '../engine/input.ts';
import { clamp, el, esc, ease, formatPoints, pick, rand } from '../engine/util.ts';
import type { Show } from '../engine/show.ts';
import { STOPS, type SceneHostInfo } from '../remote/protocol.ts';
import { Arena, HL, HW, SIDE, type Controls, type HitKind } from './arena.ts';
import { countdown, popText } from './act4.ts';

const btn = (show: Show, team: TeamId, b: Btn) =>
  `<span class="btn-dot" style="--c:${BTN_COLORS[b] ?? '#888'}">${esc(show.input.label(team, b))}</span>`;

/** Points the finale has paid out so far (so a replay can take them back first). */
const AWARDED = 'finale.awarded';

function teamUpgrades(show: Show): Record<TeamId, Set<UpgradeId>> {
  return { kids: upgradesOf(show.state, 'kids'), adults: upgradesOf(show.state, 'adults') };
}

// ═══════════════════════════════════════════════════════════════════════════
//  KURTS OPGRADERINGS-BUTIK – both teams shop at the same time, each with its
//  own controller. The rink of the finale is the showroom behind them.
// ═══════════════════════════════════════════════════════════════════════════

interface ShopPanel {
  root: HTMLElement;
  points: HTMLElement;
  slots: HTMLElement[];
  items: HTMLElement[];
  desc: HTMLElement;
  ticket: HTMLElement;
}

type ShopPhase = 'intro' | 'shop' | 'outro' | 'done';

export class ShopScene extends Scene {
  level = 5;
  mode = 'world' as const;
  showScores = true;
  private arena!: Arena;
  private rig!: CamRig;
  private phase: ShopPhase = 'intro';
  private bought!: Purchases;
  private free: TeamId | null = null;
  private cursor: Record<TeamId, number> = { kids: 0, adults: 0 };
  private ready: Record<TeamId, boolean> = { kids: false, adults: false };
  private panels = {} as Record<TeamId, ShopPanel>;
  private ui!: HTMLElement;
  private stopArmed = 0;

  enter(): void {
    const st = this.show.stage;
    const w = this.world;
    w.autoFireworks = 0.12;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set([0, 40, 50], [0, 0, 0]);
    this.rig.sway = 0.08;
    this.show.kurt.setLook('none');

    this.bought = getPurchases(this.show.state);
    this.free = freeTicketTeam(this.show.state);
    this.arena = new Arena(w, this.tl);
    this.arena.showroom = true;
    this.arena.setUpgrades(teamUpgrades(this.show), false);
    this.add3D(this.arena.root);
    st.warmUp();

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(0, 0.5, -2.8);

    this.ui = this.html('shop');
    for (const t of TEAM_IDS) this.panels[t] = this.buildPanel(t);
    this.show.audio.setMusic('lounge');
    void this.run(() => this.intro());
  }

  private buildPanel(team: TeamId): ShopPanel {
    const cfg = CONFIG.teams[team];
    const root = el('div', `shop-panel ${team} off`);
    root.style.setProperty('--team', cfg.color);
    root.innerHTML = `
      <div class="sp-head">
        <div class="sp-name">${cfg.emoji} ${esc(cfg.name.toUpperCase())}</div>
        <div class="sp-slots"></div>
        <div class="sp-points"><b></b><span>point</span></div>
      </div>
      <div class="sp-ticket hidden">🎟️ Første opgradering er GRATIS!</div>
      <div class="sp-grid"></div>
      <div class="sp-desc"></div>
      <div class="sp-hint">${btn(this.show, team, 'A')} køb &nbsp; ${btn(this.show, team, 'B')} fortryd &nbsp; ${btn(this.show, team, 'Y')} færdig</div>
      <div class="sp-ready">KLAR! ✔<small>Tryk ${btn(this.show, team, 'Y')} for at ændre</small></div>`;
    const slotBox = root.querySelector('.sp-slots')!;
    const slots = Array.from({ length: CONFIG.finale.slots }, () => slotBox.appendChild(el('i')));
    const grid = root.querySelector('.sp-grid')!;
    const items = SHOP.map((it) =>
      grid.appendChild(
        el('div', 'sp-item', `<div class="si-icon">${it.icon}</div><div class="si-name">${esc(it.name)}</div><div class="si-price"></div>`),
      ),
    );
    this.ui.appendChild(root);
    const p: ShopPanel = {
      root,
      points: root.querySelector('.sp-points b')!,
      slots,
      items,
      desc: root.querySelector('.sp-desc')!,
      ticket: root.querySelector('.sp-ticket')!,
    };
    return p;
  }

  private async intro(): Promise<void> {
    const title = this.html('shop-title', `<div class="pop-in">🛒 KURTS OPGRADERINGS-BUTIK 🛒</div>`);
    this.show.audio.play('bell', { vol: 0.5, pitch: 2.2 });
    await this.rig.path([[0, 22, 34], [0, 15.5, 27]], [0, -4.6, 0], 3.6, ease.inOutCubic);
    await this.say(LINES.shop1);
    await this.say(LINES.shop2);
    await this.say(LINES.shop3);
    if (this.free) {
      this.renderPanel(this.free);
      await this.say(SAY.shopFree(CONFIG.teams[this.free].name));
    }
    this.show.kurt.hide();
    title.classList.add('small');
    this.openShop();
  }

  private openShop(): void {
    this.phase = 'shop';
    for (const t of TEAM_IDS) {
      this.renderPanel(t);
      this.panels[t].root.classList.remove('off');
    }
    this.show.audio.play('swoosh-up', { vol: 0.5 });
  }

  private freeLeft(t: TeamId): boolean {
    return this.free === t && !this.bought[t].some((p) => p.free);
  }

  private renderPanel(t: TeamId): void {
    const p = this.panels[t];
    const score = this.show.state.teams[t].score;
    const mine = this.bought[t];
    const full = mine.length >= CONFIG.finale.slots;
    const free = this.freeLeft(t);
    p.points.textContent = formatPoints(score);
    p.ticket.classList.toggle('hidden', !free);
    p.slots.forEach((s, i) => {
      const it = mine[i] ? itemById(mine[i].id) : null;
      s.textContent = it ? it.icon : '';
      s.classList.toggle('on', !!it);
    });
    SHOP.forEach((it, i) => {
      const e = p.items[i];
      const owned = mine.some((m) => m.id === it.id);
      const price = free ? 0 : it.price;
      e.classList.toggle('sel', i === this.cursor[t]);
      e.classList.toggle('owned', owned);
      e.classList.toggle('cant', !owned && (full || price > score));
      e.querySelector('.si-price')!.innerHTML = owned
        ? 'KØBT ✔'
        : free
          ? `<s>${formatPoints(it.price)}</s> GRATIS`
          : `${formatPoints(it.price)}`;
    });
    const it = SHOP[this.cursor[t]];
    p.desc.innerHTML = `<b>${it.icon} ${esc(it.name)}:</b> ${esc(it.desc)}`;
    p.root.classList.toggle('ready', this.ready[t]);
  }

  private flashMsg(t: TeamId, html: string, kind = 'miss'): void {
    popText(this.panels[t].items[this.cursor[t]], html, kind);
  }

  private buy(t: TeamId): void {
    const it = SHOP[this.cursor[t]];
    const mine = this.bought[t];
    const a = this.show.audio;
    if (mine.some((m) => m.id === it.id)) {
      a.play('error', { vol: 0.3 });
      this.flashMsg(t, 'Den har I allerede!');
      return;
    }
    if (mine.length >= CONFIG.finale.slots) {
      a.play('error', { vol: 0.3 });
      this.flashMsg(t, 'Ingen plads! (B = fortryd)');
      return;
    }
    const free = this.freeLeft(t);
    const price = free ? 0 : it.price;
    if (price > this.show.state.teams[t].score) {
      a.play('error', { vol: 0.3 });
      this.flashMsg(t, 'Ikke nok point 😢');
      return;
    }
    mine.push(free ? { id: it.id, paid: 0, free: true } : { id: it.id, paid: price });
    savePurchases(this.show.state, this.bought);
    if (price) this.show.state.addScore(t, -price, 'butik');
    this.arena.setUpgrades(teamUpgrades(this.show));
    a.play('coin', { vol: 0.6 });
    a.play('install', { vol: 0.4, delay: 0.15 });
    this.flashMsg(t, `${it.icon} KØBT!`, 'perfect');
    const k = this.show.kurt3d;
    k.bounce();
    k.setMood('happy', 1.5);
    k.eyeLook.set(t === 'kids' ? -0.8 : 0.8, 0);
    const slot = this.panels[t].slots[mine.length - 1];
    slot?.classList.remove('pop');
    void slot?.offsetWidth;
    slot?.classList.add('pop');
    this.show.input.rumble(t, 0.4, 0.4, 150);
  }

  private undo(t: TeamId): void {
    const last = this.bought[t].pop();
    if (!last) {
      this.show.audio.play('error', { vol: 0.2 });
      return;
    }
    savePurchases(this.show.state, this.bought);
    if (last.paid) this.show.state.addScore(t, last.paid, 'butik');
    this.arena.setUpgrades(teamUpgrades(this.show));
    this.show.audio.play('pop', { vol: 0.5 });
  }

  onPad(e: PadEvent): void {
    if (this.phase !== 'shop' || !e.team) return;
    const t = e.team;
    const a = this.show.audio;
    if (e.btn === 'Y' || e.btn === 'START') {
      this.ready[t] = !this.ready[t];
      a.play(this.ready[t] ? 'lock' : 'click', { vol: 0.6 });
      this.renderPanel(t);
      if (TEAM_IDS.every((x) => this.ready[x])) void this.run(() => this.close());
      return;
    }
    if (this.ready[t]) return;
    const n = SHOP.length;
    const cols = 4;
    let c = this.cursor[t];
    switch (e.btn) {
      case 'LEFT':
        c = c % cols === 0 ? c + cols - 1 : c - 1;
        break;
      case 'RIGHT':
        c = c % cols === cols - 1 ? c - cols + 1 : c + 1;
        break;
      case 'UP':
      case 'DOWN':
        c = (c + cols) % n;
        break;
      case 'A':
        this.buy(t);
        break;
      case 'B':
        this.undo(t);
        break;
      default:
        return;
    }
    if (c !== this.cursor[t]) {
      this.cursor[t] = c;
      a.play('click', { vol: 0.4 });
    }
    for (const x of TEAM_IDS) this.renderPanel(x);
  }

  private async close(): Promise<void> {
    if (this.phase !== 'shop') return;
    this.phase = 'outro';
    for (const t of TEAM_IDS) this.panels[t].root.classList.add('off');
    this.show.audio.play('tada', { vol: 0.6 });
    const k = this.show.kurt3d;
    k.twirl();
    await this.wait(0.6);
    await this.say(LINES.shopDone);
    if (TEAM_IDS.some((t) => this.bought[t].some((p) => p.id === 'hat'))) await this.say(LINES.shopHat);
    if (TEAM_IDS.some((t) => this.bought[t].length === 0)) await this.say(LINES.shopNone);
    this.phase = 'done';
  }

  update(dt: number): void {
    if (this.stopArmed > 0) this.stopArmed -= dt;
    this.arena.update(dt);
    this.rig.update(dt);
    const k = this.show.kurt3d;
    k.eyeLook.multiplyScalar(Math.exp(-dt * 1.5));
  }

  hostInfo(): SceneHostInfo {
    return { stop: this.phase === 'shop' ? STOPS.shop : null };
  }

  next(): boolean {
    switch (this.phase) {
      case 'intro':
      case 'outro':
        this.skipLine();
        return true;
      case 'shop':
        if (this.stopArmed > 0) {
          for (const t of TEAM_IDS) this.ready[t] = true;
          void this.run(() => this.close());
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast('Tryk igen for at lukke butikken', 2000);
        return true;
      case 'done':
        return this.skipLine();
    }
  }

  exit(): void {
    this.arena.dispose();
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  BUMPERBOLD – the finale. Both teams drive a bumper car on the ice and push
//  the old year (a giant "2026" ball) into the other team's goal. A relay:
//  after every round the controllers go to the next person on the team.
// ═══════════════════════════════════════════════════════════════════════════

type BBPhase = 'intro' | 'card' | 'count' | 'play' | 'goal' | 'whistle' | 'results' | 'done';

const DASH_BTNS: Btn[] = ['A', 'B', 'RB', 'RT'];
const FREEZE_BTNS: Btn[] = ['X'];

export class BumperScene extends Scene {
  level = 5;
  mode = 'world' as const;
  showScores = true;
  /** Let the computer drive a team (used for testing). */
  autopilot: Record<TeamId, boolean> = { kids: false, adults: false };
  private botMem: Record<TeamId, { t: number; aim: number }> = { kids: { t: 0, aim: 0 }, adults: { t: 0, aim: 0 } };
  /** Kurt explains the no-parking rule the first time it happens. */
  private zapSaid = false;
  private arena!: Arena;
  private rig!: CamRig;
  private phase: BBPhase = 'intro';
  private leg = 0;
  private golden = false;
  private timeLeft = 0;
  private lastSec = -1;
  private goals: Record<TeamId, number> = { kids: 0, adults: 0 };
  private ready: Record<TeamId, boolean> = { kids: false, adults: false };
  private dashQ: Record<TeamId, boolean> = { kids: false, adults: false };
  private freezeUsed: Record<TeamId, boolean> = { kids: false, adults: false };
  private awarded: Record<TeamId, number> = { kids: 0, adults: 0 };
  private stopArmed = 0;
  private camX = 0;
  private framing = false;
  private ui!: HTMLElement;
  private board!: HTMLElement;
  private timerEl!: HTMLElement;
  private legEl!: HTMLElement;
  private goalEls = {} as Record<TeamId, HTMLElement>;
  private tags = {} as Record<TeamId, HTMLElement>;
  private ups = {} as Record<TeamId, HTMLElement>;
  private card: HTMLElement | null = null;
  private tmp = new THREE.Vector3();
  private none: Controls = { x: 0, y: 0, dash: false };

  enter(): void {
    const st = this.show.stage;
    const w = this.world;
    const state = this.show.state;
    w.autoFireworks = 0.15;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set([0, 15.5, 27], [0, -4.6, 0]);
    this.rig.sway = 0.06;
    this.show.kurt.setLook('none');

    // a replay starts from the scores before the finale
    const prev = state.get<Partial<Record<TeamId, number>> | undefined>(AWARDED, undefined) ?? {};
    for (const t of TEAM_IDS) if (prev[t]) state.addScore(t, -(prev[t] ?? 0), 'silent');
    state.set(AWARDED, this.awarded);

    this.arena = new Arena(w, this.tl);
    this.arena.setUpgrades(teamUpgrades(this.show), false);
    this.arena.events = { goal: (t) => this.onGoal(t), hit: (k, s, t) => this.onHit(k, s, t) };
    this.add3D(this.arena.root);
    st.warmUp();

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(0, 1.4, -HW - 1.8);

    this.buildUi();
    this.show.audio.setMusic('groove');
    void this.run(() => this.intro());
  }

  private buildUi(): void {
    this.ui = this.html('bb');
    const kc = CONFIG.teams.kids;
    const ac = CONFIG.teams.adults;
    this.board = el(
      'div',
      'bb-board hidden',
      `<div class="bbb-team kids" style="--team:${kc.color}"><span>${kc.emoji}</span><b>0</b></div>
       <div class="bbb-mid"><div class="bbb-time">0:00</div><div class="bbb-leg"></div></div>
       <div class="bbb-team adults" style="--team:${ac.color}"><b>0</b><span>${ac.emoji}</span></div>`,
    );
    this.ui.appendChild(this.board);
    this.timerEl = this.board.querySelector('.bbb-time')!;
    this.legEl = this.board.querySelector('.bbb-leg')!;
    for (const t of TEAM_IDS) {
      this.goalEls[t] = this.board.querySelector(`.bbb-team.${t} b`)!;
      const tag = el('div', `bb-tag ${t} hidden`);
      tag.style.setProperty('--team', CONFIG.teams[t].color);
      this.ui.appendChild(tag);
      this.tags[t] = tag;
      const up = el('div', `bb-ups ${t} hidden`);
      up.style.setProperty('--team', CONFIG.teams[t].color);
      this.ui.appendChild(up);
      this.ups[t] = up;
    }
    this.renderUps();
  }

  /** The upgrade icons under each team's score (the freeze ray lights up while it can be used). */
  private renderUps(): void {
    const owned = teamUpgrades(this.show);
    for (const t of TEAM_IDS) {
      const icons = SHOP.filter((s) => owned[t].has(s.id)).map((s) => {
        if (s.id !== 'freeze') return `<i>${s.icon}</i>`;
        const live = !this.freezeUsed[t];
        return `<i class="frz ${live ? 'live' : 'used'}">${s.icon}${live ? btn(this.show, t, 'X') : ''}</i>`;
      });
      this.ups[t].innerHTML = icons.join('');
      this.ups[t].classList.toggle('empty', icons.length === 0);
    }
  }

  // ───────────────────────────── script ─────────────────────────────

  private async intro(): Promise<void> {
    const title = this.html(
      'g-title bb-title',
      `<div class="pop-in">FINALEN</div><div class="pop-in sub" style="animation-delay:.3s">🏒 BUMPERBOLD 🏒</div>`,
    );
    this.show.audio.play('fanfare');
    this.arena.crowd.cheer.kids = this.arena.crowd.cheer.adults = 0.8;
    this.show.audio.play('cheer', { vol: 0.5, delay: 0.4 });
    const path = this.rig.path([[-14, 9, 20], [0, 19, 23.5]], [0, -0.6, 0.9], 4.2, ease.inOutCubic);
    this.arena.dropBall();
    await path;
    this.framing = true;
    await this.say(LINES.bb1);
    title.remove();
    await this.say(LINES.bb2);
    await this.say(LINES.bb3);
    const owned = teamUpgrades(this.show);
    for (const t of TEAM_IDS) this.ups[t].classList.remove('hidden');
    await this.say(LINES.bb4);
    if (TEAM_IDS.some((t) => owned[t].has('freeze'))) await this.say(LINES.bbFreeze);
    this.show.kurt.hide();
    this.board.classList.remove('hidden');
    this.showCard();
  }

  /** "Karla mod Simon" – who plays the next round. Both press A when they're ready. */
  private showCard(): void {
    this.phase = 'card';
    this.ready = { kids: false, adults: false };
    this.arena.kickoff();
    this.arena.ball.mesh.visible = false;
    this.renderBoard();
    const s = this.show.state;
    const names = { kids: s.holderName('kids'), adults: s.holderName('adults') };
    const last = !this.golden && this.leg === FINALE_LEGS - 1;
    const head = this.golden ? 'GYLDENT MÅL ⭐' : `RUNDE ${this.leg + 1} AF ${FINALE_LEGS}${last ? ' · SIDSTE!' : ''}`;
    const side = (t: TeamId) => `
      <div class="bbc-p ${t}" style="--team:${CONFIG.teams[t].color}">
        <div class="bbc-emoji">${CONFIG.teams[t].emoji}</div>
        <div class="bbc-name">${esc(names[t])}</div>
        <div class="bbc-ready">Tryk ${btn(this.show, t, 'A')} når du er klar</div>
      </div>`;
    this.card?.remove();
    this.card = this.html(
      'bb-card',
      `<div class="bbc-leg">${head}</div>
       <div class="bbc-vs">${side('kids')}<div class="bbc-x">MOD</div>${side('adults')}</div>
       <div class="bbc-sub">${this.leg === 0 && !this.golden ? 'Find controllerne frem!' : '🎮 Giv controlleren videre!'}</div>`,
    );
    this.show.audio.setMusic('tension');
    this.show.audio.play('whoosh', { vol: 0.4 });
    for (const t of TEAM_IDS) this.tags[t].classList.add('hidden');
    void this.show.kurt.say(this.golden ? LINES.bbGolden : last ? `${LINES.bbLast} ${SAY.matchup(names.kids, names.adults)}` : SAY.matchup(names.kids, names.adults), {
      stay: false,
    });
    for (const t of TEAM_IDS) if (this.autopilot[t]) this.setReady(t);
  }

  private setReady(t: TeamId): void {
    if (this.phase !== 'card' || this.ready[t]) return;
    this.ready[t] = true;
    this.card?.querySelector(`.bbc-p.${t}`)?.classList.add('ok');
    const r = this.card?.querySelector(`.bbc-p.${t} .bbc-ready`);
    if (r) r.innerHTML = 'KLAR! ✔';
    this.show.audio.play('lock', { vol: 0.6 });
    this.show.input.rumble(t, 0.5, 0.5, 200);
    if (TEAM_IDS.every((x) => this.ready[x])) void this.run(() => this.go());
  }

  private async go(): Promise<void> {
    this.phase = 'count';
    this.show.kurt.hide();
    const card = this.card;
    this.card = null;
    card?.classList.add('out');
    window.setTimeout(() => card?.remove(), 600);
    for (const t of TEAM_IDS) {
      this.tags[t].textContent = this.show.state.holderName(t);
      this.tags[t].classList.remove('hidden');
    }
    this.arena.dropBall();
    await countdown(this, this.show, ['3', '2', '1', 'KØR! 🏒'], 0.75);
    this.startPlay();
  }

  private startPlay(): void {
    this.phase = 'play';
    this.timeLeft = this.golden ? CONFIG.finale.goldenGoalSeconds : CONFIG.finale.legSeconds;
    this.lastSec = -1;
    this.freezeUsed = { kids: false, adults: false };
    this.dashQ = { kids: false, adults: false };
    this.renderUps();
    const intense = this.golden || this.leg === FINALE_LEGS - 1;
    this.show.audio.setMusic(intense ? 'chiptune' : 'synthwave');
    // every round a little wilder; the golden goal gets everything
    this.show.audio.setIntensity(this.golden ? 1 : 0.4 + (0.6 * this.leg) / Math.max(1, FINALE_LEGS - 1));
    this.show.audio.play('whistle', { vol: 0.8 });
  }

  private onGoal(scorer: TeamId): void {
    if (this.phase !== 'play') return;
    this.phase = 'goal';
    const st = this.show.state;
    const a = this.show.audio;
    const defender = otherTeam(scorer);
    this.goals[scorer]++;
    this.renderBoard(scorer);
    const pts = CONFIG.finale.goalPoints;
    st.addScore(scorer, pts, 'mål');
    this.awarded[scorer] += pts;
    st.set(AWARDED, this.awarded);

    // fireworks out of the goal, and the old year flies up into the sky
    const ar = this.arena;
    ar.goalFlash(defender, scorer);
    const col = CONFIG.teams[scorer].color;
    const fw = this.world.fireworks;
    // low bursts over the goal: high ones would be above the picture and only show up as a smear in the ice
    const inward = -SIDE[defender];
    ar.goalMortars(defender).forEach((p, i) => {
      window.setTimeout(() => {
        if (!this.alive) return;
        fw.launch({ from: p, to: p.clone().add(new THREE.Vector3(inward * rand(1, 5), rand(6, 9.5), rand(-4, 0))), colors: [col, '#ffffff'], size: 0.36, flash: 0.12 });
      }, i * 140);
    });
    const b = ar.ball;
    const from = new THREE.Vector3(b.pos.x, b.y, b.pos.y);
    b.mesh.visible = false;
    fw.emit(from, { count: 260, speed: 6, size: 0.11, colors: [col, '#ffd23f', '#ffffff'], life: 1.2, grav: 0.5, sparkle: true });
    window.setTimeout(() => {
      if (!this.alive) return;
      fw.launch({ from, to: new THREE.Vector3(SIDE[defender] * 9, 10, -5), colors: [col, '#ffd23f', '#ffffff'], shape: 'ring', size: 0.55, flash: 0.25 });
    }, 300);
    this.rig.shake(0.6);
    a.play('boom', { vol: 0.7 });
    a.play('cheer', { vol: 0.8 });
    a.play('fanfare', { vol: 0.5, delay: 0.25 });
    this.show.input.rumble(scorer, 1, 1, 600);
    const banner = this.html(
      'bb-banner',
      `<div class="bbn-big" style="--team:${col}">MÅÅÅL!</div>
       <div class="bbn-sub" style="--team:${col}">${CONFIG.teams[scorer].emoji} ${esc(st.holderName(scorer))} · +${formatPoints(pts)}</div>`,
    );
    window.setTimeout(() => banner.remove(), 2600);
    void this.show.kurt.say(pick([LINES.bbGoal1, LINES.bbGoal2, LINES.bbGoal3, LINES.bbGoal4]), { stay: false });
    const k = this.show.kurt3d;
    k.twirl();
    k.setMood('wow', 2.5);
    void this.run(async () => {
      await this.wait(3.1);
      if (this.golden) {
        await this.results();
        return;
      }
      // new kick-off: cars back to their halves, a new ball from the sky
      this.poof();
      this.arena.kickoff();
      this.poof();
      this.arena.dropBall();
      await this.wait(0.5);
      if (this.phase === 'goal') this.phase = 'play';
    });
  }

  /** A puff of snow where the cars are (hides the jump back to kick-off). */
  private poof(): void {
    for (const t of TEAM_IDS) {
      const p = this.arena.pods[t];
      this.world.fireworks.emit(new THREE.Vector3(p.pos.x, 0.8, p.pos.y), {
        count: 70, speed: 2.5, size: 0.1, colors: ['#ffffff', '#cfe6ff'], life: 0.7, grav: 0.2,
      });
    }
  }

  private async endLeg(): Promise<void> {
    this.phase = 'whistle';
    const a = this.show.audio;
    const lastLeg = this.golden || this.leg >= FINALE_LEGS - 1;
    const tied = this.goals.kids === this.goals.adults;
    const over = lastLeg && !(tied && !this.golden && CONFIG.finale.goldenGoalSeconds > 0);
    a.play('whistle', { vol: 0.9 });
    if (over) {
      a.play('whistle', { vol: 0.9, delay: 0.6 });
      a.play('whistle', { vol: 0.9, delay: 1.2 });
    }
    a.setMusic(null);
    this.arena.ball.live = false;
    const banner = this.html('bb-banner', `<div class="bbn-big swap">${over ? 'SLUT! <i>🏁</i>' : 'BYT! <i>🎮</i>'}</div>`);
    await this.wait(2.0);
    banner.remove();
    if (over) {
      await this.results();
      return;
    }
    if (lastLeg) this.golden = true;
    else this.leg++;
    for (const t of TEAM_IDS) this.show.state.passController(t);
    this.showCard();
  }

  private async results(): Promise<void> {
    this.phase = 'results';
    const a = this.show.audio;
    const st = this.show.state;
    const { kids, adults } = this.goals;
    const winner: TeamId | null = kids > adults ? 'kids' : adults > kids ? 'adults' : null;
    for (const t of TEAM_IDS) this.tags[t].classList.add('hidden');
    a.play('drumroll', { vol: 0.7 });
    // tilt up so the sky (and the fireworks in it) is in the picture, with the rink mirroring it all
    this.framing = false;
    void this.rig.to([0, 7.5, 31], [0, 7, -12], 2.6, ease.inOutCubic);
    await this.wait(2.3);
    const bonus = CONFIG.finale.winBonus;
    const winners: TeamId[] = winner ? [winner] : [...TEAM_IDS];
    const each = winner ? bonus : Math.round(bonus / 2 / 50) * 50;
    for (const t of winners) {
      st.addScore(t, each, 'finale');
      this.awarded[t] += each;
    }
    st.set(AWARDED, this.awarded);
    a.play('fanfare');
    a.play('cheer', { vol: 0.9 });
    a.setMusic('finale');
    this.world.autoFireworks = 1.5;
    this.show.stage.fx.confetti(winner === 'adults' ? 1440 : winner === 'kids' ? 480 : 960, 300, 260);
    const fw = this.world.fireworks;
    for (const t of winners) {
      const col = CONFIG.teams[t].color;
      this.arena.crowd.cheer[t] = 1.5;
      for (let i = 0; i < 8; i++) {
        window.setTimeout(() => {
          if (!this.alive) return;
          // spread over the whole sky (the camera looks up now), a little more on the winner's side
          fw.launch({
            from: new THREE.Vector3(SIDE[t] * rand(-6, 22), 0, rand(-16, -12)),
            to: new THREE.Vector3(SIDE[t] * rand(-12, 34), rand(13, 25), rand(-26, -16)),
            colors: [col, '#ffffff', '#ffd23f'],
            size: 0.7,
            flash: 0.2,
          });
        }, i * 280);
      }
    }
    const banner = this.html(
      'bb-banner final',
      winner
        ? `<div class="bbn-big" style="--team:${CONFIG.teams[winner].color}"><i>${CONFIG.teams[winner].emoji}</i> ${esc(CONFIG.teams[winner].name.toUpperCase())} VINDER!</div>
           <div class="bbn-sub" style="--team:${CONFIG.teams[winner].color}">${kids} – ${adults} · +${formatPoints(each)} bonuspoint</div>`
        : `<div class="bbn-big" style="--team:#a66bff">UAFGJORT!</div>
           <div class="bbn-sub" style="--team:#a66bff">${kids} – ${adults} · +${formatPoints(each)} til hvert hold</div>`,
    );
    const k = this.show.kurt3d;
    k.twirl();
    k.setMood('happy', 8);
    if (winner) {
      this.show.input.rumble(winner, 1, 1, 800);
      k.eyeLook.set(winner === 'kids' ? -0.8 : 0.8, 0.2);
    }
    await this.wait(1.2);
    await this.say(winner === 'kids' ? LINES.bbWinKids : winner === 'adults' ? LINES.bbWinAdults : LINES.bbTie);
    banner.classList.add('settle');
    this.phase = 'done';
  }

  private showTime(sec: number): void {
    this.timerEl.textContent = `${Math.floor(sec / 60)}:${String(sec % 60).padStart(2, '0')}`;
    this.timerEl.classList.toggle('hurry', sec <= 5);
  }

  private renderBoard(bump?: TeamId): void {
    for (const t of TEAM_IDS) this.goalEls[t].textContent = String(this.goals[t]);
    this.legEl.textContent = this.golden ? 'GYLDENT MÅL ⭐' : `RUNDE ${this.leg + 1}/${FINALE_LEGS}`;
    // before the whistle the clock shows the length of the coming round
    if (this.phase === 'card') this.showTime(this.golden ? CONFIG.finale.goldenGoalSeconds : CONFIG.finale.legSeconds);
    if (bump) {
      const e = this.goalEls[bump];
      e.classList.remove('bump');
      void e.offsetWidth;
      e.classList.add('bump');
    }
  }

  // ───────────────────────────── per frame ─────────────────────────────

  update(dt: number): void {
    if (this.stopArmed > 0) this.stopArmed -= dt;
    const ar = this.arena;
    if (this.phase === 'play') {
      this.timeLeft -= dt;
      const sec = Math.max(0, Math.ceil(this.timeLeft));
      if (sec !== this.lastSec) {
        this.lastSec = sec;
        this.showTime(sec);
        if (sec <= 5 && sec > 0) this.show.audio.play('tick', { vol: 0.6 });
      }
      if (this.timeLeft <= 0) void this.run(() => this.endLeg());
    }
    if (this.phase === 'play' || this.phase === 'goal' || this.phase === 'whistle') {
      const c = this.phase === 'whistle' ? { kids: this.none, adults: this.none } : this.controls(dt);
      ar.step(dt, c);
    }
    ar.update(dt);
    this.frameCamera(dt);
    this.rig.update(dt);
    this.placeTags();
    const k = this.show.kurt3d;
    if (this.phase !== 'results' && this.phase !== 'done') {
      const tx = clamp(ar.ball.pos.x / HL, -1, 1);
      k.eyeLook.x += (tx - k.eyeLook.x) * (1 - Math.exp(-dt * 4));
      k.root.position.x += (ar.ball.pos.x * 0.35 - k.root.position.x) * (1 - Math.exp(-dt * 1.2));
    }
  }

  private controls(dt = 1 / 60): Record<TeamId, Controls> {
    const out = {} as Record<TeamId, Controls>;
    for (const t of TEAM_IDS) {
      if (this.autopilot[t]) {
        out[t] = this.bot(t, dt);
        continue;
      }
      const s = this.show.input.stick(t);
      out[t] = { x: s.x, y: s.y, dash: this.dashQ[t] };
      this.dashQ[t] = false;
    }
    return out;
  }

  /**
   * A computer player (for tests): line up behind the ball towards a spot in the goal, then drive
   * through it. If the car is on the wrong side of the ball, it goes around it first.
   */
  private bot(t: TeamId, dt: number): Controls {
    const ar = this.arena;
    const p = ar.pods[t];
    const b = ar.ball.pos;
    const mem = this.botMem[t];
    mem.t -= dt;
    if (mem.t <= 0) {
      mem.t = rand(1.5, 3);
      mem.aim = rand(-0.3, 0.3) * ar.mods[otherTeam(t)].goalW;
    }
    let dx = -SIDE[t] * (HL + 1) - b.x;
    let dz = mem.aim - b.y;
    const dl = Math.hypot(dx, dz) || 1;
    dx /= dl;
    dz /= dl;
    const bx = b.x - p.pos.x;
    const bz = b.y - p.pos.y;
    const bl = Math.hypot(bx, bz) || 1;
    const aligned = (bx * dx + bz * dz) / bl;
    let tx = b.x - dx * 2.6 - p.pos.x;
    let tz = b.y - dz * 2.6 - p.pos.y;
    if (aligned > 0.8) {
      tx = bx;
      tz = bz;
    } else if (aligned < -0.2) {
      const side = dz * bx - dx * bz > 0 ? 1 : -1;
      tx = b.x - dz * side * 3 - dx - p.pos.x;
      tz = b.y + dx * side * 3 - dz - p.pos.y;
    }
    const l = Math.hypot(tx, tz) || 1;
    const w = Math.sin(this.time * 1.3 + (t === 'kids' ? 0 : 2)) * 0.25;
    return { x: (tx - w * tz) / l, y: (tz + w * tx) / l, dash: aligned > 0.9 && bl < 5 && Math.random() < 0.05 };
  }

  private frameCamera(dt: number): void {
    if (!this.framing) return;
    const ar = this.arena;
    const k = 1 - Math.exp(-dt * 1.6);
    this.camX += (clamp(ar.ball.pos.x, -HL, HL) * 0.2 - this.camX) * k;
    this.rig.target.set(this.camX, -0.6, 0.9);
    this.rig.pos.set(this.camX * 0.8, 19, 23.5);
  }

  private placeTags(): void {
    const cam = this.world.camera;
    for (const t of TEAM_IDS) {
      const tag = this.tags[t];
      if (tag.classList.contains('hidden')) continue;
      const p = this.arena.pods[t];
      const s = p.view.scale;
      const v = this.show.stage.project(this.tmp.set(p.pos.x, 1.7 * s + 0.4, p.pos.y), cam);
      tag.style.transform = `translate(${v.x.toFixed(1)}px, ${v.y.toFixed(1)}px) translate(-50%, -100%)`;
      tag.classList.toggle('frozen', p.frozen > 0);
    }
  }

  // ───────────────────────────── events ─────────────────────────────

  private onHit(kind: HitKind, s: number, team: TeamId | null): void {
    const a = this.show.audio;
    const inp = this.show.input;
    switch (kind) {
      case 'dash':
        a.play('whoosh', { vol: 0.35, pitch: 1.4 });
        if (team) inp.rumble(team, 0.3, 0.6, 120);
        break;
      case 'kick':
        a.play('kick', { vol: 0.3 + s * 0.6, pitch: 0.9 + s * 0.3 });
        if (team) inp.rumble(team, 0.2 + s * 0.5, 0.4, 100);
        break;
      case 'cannon':
        a.play('boom', { vol: 0.45, pitch: 1.6 });
        a.play('kick', { vol: 0.9 });
        this.rig.shake(0.35);
        if (team) inp.rumble(team, 1, 1, 300);
        break;
      case 'bump': {
        a.play('bump', { vol: 0.35 + s * 0.6, pitch: rand(0.9, 1.15) });
        for (const t of TEAM_IDS) inp.rumble(t, 0.3 + s * 0.7, 0.5, 160);
        const pk = this.arena.pods.kids.pos;
        const pa = this.arena.pods.adults.pos;
        this.world.fireworks.emit(new THREE.Vector3((pk.x + pa.x) / 2, 0.7, (pk.y + pa.y) / 2), {
          count: Math.round(20 + s * 70), speed: 3 + s * 4, size: 0.08,
          colors: [CONFIG.teams.kids.color, CONFIG.teams.adults.color, '#ffffff'], life: 0.5, grav: 0.4,
        });
        if (s > 0.6) this.rig.shake(0.2);
        break;
      }
      case 'wall':
        a.play('thud', { vol: 0.15 + s * 0.4, pitch: rand(1.1, 1.4) });
        break;
      case 'post':
        a.play('bell', { vol: 0.25, pitch: 2.8 });
        break;
      case 'save':
        a.play('stamp', { vol: 0.4 });
        a.play('cheer', { vol: 0.25 });
        if (team) this.arena.crowd.cheer[team] = 0.6;
        break;
      case 'land':
        a.play('thud', { vol: 0.25 + s * 0.4 });
        break;
      case 'zap':
        // parked in front of their own goal for too long
        if (!team) break;
        a.play('error', { vol: 0.5 });
        a.play('bump', { vol: 0.6, pitch: 0.7 });
        inp.rumble(team, 0.8, 0.8, 300);
        popText(this.tags[team], 'INGEN PARKERING! 🚫', 'miss');
        if (!this.zapSaid) {
          this.zapSaid = true;
          void this.show.kurt.say(LINES.bbZap, { stay: false });
        }
        break;
    }
  }

  onPad(e: PadEvent): void {
    if (!e.team) return;
    const t = e.team;
    if (this.phase === 'card') {
      if (e.btn === 'A') this.setReady(t);
      return;
    }
    if (this.phase !== 'play' && this.phase !== 'goal') return;
    if (DASH_BTNS.includes(e.btn)) this.dashQ[t] = true;
    if (FREEZE_BTNS.includes(e.btn) && this.phase === 'play' && this.arena.mods[t].freeze && !this.freezeUsed[t]) {
      this.freezeUsed[t] = true;
      this.arena.freeze(t);
      const target = otherTeam(t);
      this.show.audio.play('freeze', { vol: 0.8 });
      this.show.input.rumble(target, 0.9, 0.2, 500);
      popText(this.tags[target], 'FROSSET! 🥶', 'pass');
      this.renderUps();
    }
  }

  hostInfo(): SceneHostInfo {
    return { stop: this.phase === 'play' ? STOPS.round : null, newBall: this.phase === 'play' || this.phase === 'goal' };
  }

  onKey(e: KeyboardEvent): boolean {
    // B = new ball (if it gets stuck somewhere)
    if (e.code === 'KeyB' && (this.phase === 'play' || this.phase === 'goal')) {
      this.arena.dropBall();
      this.show.hud.toast('Ny bold! ⚽', 1200);
      return true;
    }
    return false;
  }

  next(): boolean {
    switch (this.phase) {
      case 'intro':
      case 'results':
        this.skipLine();
        return true;
      case 'card':
        for (const t of TEAM_IDS) this.setReady(t);
        return true;
      case 'count':
      case 'goal':
      case 'whistle':
        return true;
      case 'play':
        // ending a round early needs two presses
        if (this.stopArmed > 0) {
          this.timeLeft = 0;
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast('Tryk igen for at stoppe runden nu', 2000);
        return true;
      case 'done':
        return this.skipLine();
    }
  }

  exit(): void {
    this.arena.dispose();
    this.show.stage.fx.clear();
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }
}
