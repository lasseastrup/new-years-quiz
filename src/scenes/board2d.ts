import '../styles/board.css';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { BOARD1 } from '../content/questions.ts';
import { BOARD1_UPGRADES as UPS, upgradeLine, type Upgrade } from '../content/upgrades.ts';
import type { Show } from '../engine/show.ts';
import { DEFAULT_INTENSITY } from '../engine/audio.ts';
import { Fx2D } from '../engine/fx2d.ts';
import { el, esc, pick, rand, shuffle } from '../engine/util.ts';
import { BTN_COLORS } from '../engine/input.ts';
import { BoardScene, catchUpJoker, resultTeams, type Cell, type CellResult } from './board.ts';

const idx = (id: string): number => UPS.findIndex((u) => u.id === id);
/** Upgrades that change the background: the board steps aside for a moment to show them off. */
const SHOWCASE = new Set(['bg', 'stars', 'beams', 'synth', 'fireworks']);
const RES_TEXT: Record<CellResult, string> = { kids: 'BØRN', adults: 'VOKSNE', both: 'BEGGE', none: '–' };

/**
 * Round 1: a 2D board (5 categories × 100–500 points) that starts out as a
 * plain grey 2023 slide. Every field that is played installs one upgrade
 * (content/upgrades.ts) – by the last field it is a glowing, tilting,
 * firework-filled 3D-ish monster. Picking a tile zooms it up to fill the screen.
 */
export class Board2D extends BoardScene {
  level = 2;
  mode = 'backdrop' as const;
  protected readonly layout = 'full' as const;
  private jb!: HTMLElement;
  private grid!: HTMLElement;
  private tiles = new Map<string, HTMLElement>();
  private turnEl!: HTMLElement;
  private meter!: HTMLElement;
  private slots: HTMLElement[] = [];
  private pctEl!: HTMLElement;
  private zoom: HTMLElement | null = null;
  private clueBox!: HTMLElement;
  private news: HTMLElement | null = null;
  private lastSel = '';
  /** Number of upgrades installed. */
  private ups = 0;
  private backFx!: Fx2D;
  private fxScale = 0;
  private fwTimer = 1.5;
  private tilt = { x: 0, y: 0 };
  /** The backdrop's uniforms glide towards these. */
  private target = { energy: 0, stars: 0, beams: 0, synth: 0 };

  constructor(show: Show) {
    super(show, BOARD1);
  }

  private has(id: string): boolean {
    return idx(id) < this.ups;
  }

  enter(): void {
    this.loadState();
    this.ups = Math.min(UPS.length, Object.keys(this.used).length);
    this.show.stage.backdrop.setColors('#ff4d8d', '#3ddcff', '#a66bff', '#1a0b3d');
    this.show.kurt.setLook('svg');

    const jb = this.html('jb');
    this.jb = jb;
    const back = document.createElement('canvas');
    back.className = 'jb-fxback';
    this.backFx = new Fx2D(back);
    this.turnEl = el('div', 'jb-turn hidden');
    this.grid = el('div', 'jb-grid');
    this.clueBox = el('div', 'jb-clue');
    this.meter = this.buildMeter();
    jb.append(el('div', 'jb-bg'), back, this.grid, this.turnEl, this.meter, this.clueBox);
    this.buildGrid();
    this.applyAll(true);

    const fresh = this.fresh;
    void this.run(async () => {
      if (fresh) {
        this.grid.classList.add('empty');
        this.meter.classList.add('hidden');
        const title = el('div', 'jb-title', `<div>RUNDE 1</div><div class="sub">5 kategorier · 25 felter</div>`);
        jb.appendChild(title);
        this.show.audio.play('click');
        await this.say(LINES.b1intro1);
        title.classList.add('out');
        await this.fillBoard();
        title.remove();
        await this.installerIntro();
        await this.say(LINES.b1intro2);
        await this.say(LINES.b1intro3);
        await this.say(LINES.b1intro4);
        await catchUpJoker(this, this.show);
        this.show.kurt.hide();
        this.markIntroDone();
      } else {
        await this.fillBoard(true);
      }
      this.startTurn();
    });
  }

  // ───────────────────────────── building ─────────────────────────────

  private buildGrid(): void {
    this.def.categories.forEach((cat, c) => {
      const h = el('div', 'jb-head', `<i>${cat.icon}</i><span>${esc(cat.name)}</span>`);
      h.style.setProperty('--cat', cat.color);
      h.style.setProperty('--d', `${rand(0, 6).toFixed(2)}s`);
      h.style.setProperty('--wave', `${(0.12 + c * 0.17).toFixed(2)}s`);
      this.grid.appendChild(h);
    });
    for (let r = 0; r < this.rows; r++) {
      for (let c = 0; c < this.cols; c++) {
        const cell = this.cell(c, r);
        const t = el('div', 'jb-tile', `<span class="jb-holo"></span><span class="jb-val">${this.def.values[r]}</span>`);
        // one-shot animations must not replay when the cursor class comes and goes
        t.addEventListener('animationend', (e) => {
          if (e.animationName === 'flip-in' || e.animationName === 'land') t.classList.remove('flip-in', 'land');
        });
        t.style.setProperty('--cat', cell.cat.color);
        t.style.setProperty('--d', `${rand(0, 6).toFixed(2)}s`);
        t.style.setProperty('--wave', `${(0.12 + c * 0.17 + r * 0.03).toFixed(2)}s`);
        const res = this.used[cell.key];
        if (res) this.styleUsed(t, res);
        this.grid.appendChild(t);
        this.tiles.set(cell.key, t);
      }
    }
  }

  private buildMeter(): HTMLElement {
    const m = el('div', 'jb-meter', `<span class="jm-label">Kurt-Opdatering 2 af 4</span><span class="jm-slots"></span><span class="jm-pct">0%</span>`);
    const box = m.querySelector('.jm-slots')!;
    this.slots = UPS.map(() => {
      const s = el('i');
      box.appendChild(s);
      return s;
    });
    this.pctEl = m.querySelector('.jm-pct')!;
    return m;
  }

  /** Tiles appear – like a slide while the board is boring, flipping in once it can move. */
  private async fillBoard(quick = false): Promise<void> {
    this.grid.classList.remove('empty');
    if (quick) return;
    if (!this.has('cursor')) {
      await this.tl.tween(0.6, (v) => (this.grid.style.opacity = String(v)));
      this.grid.style.opacity = '';
      return;
    }
    const heads = [...this.grid.querySelectorAll<HTMLElement>('.jb-head')];
    heads.forEach((h, i) => {
      h.style.animationDelay = `${i * 0.12}s`;
      h.classList.add('drop');
    });
    const order = shuffle([...this.tiles.values()]);
    order.forEach((t, i) => {
      t.style.animationDelay = `${0.5 + i * 0.045}s`;
      t.classList.add('flip-in');
      this.show.audio.play('click', { delay: 0.5 + i * 0.045, pitch: rand(0.9, 1.6), vol: 0.6 });
    });
    await this.wait(0.5 + order.length * 0.045 + 0.5);
  }

  /** Kurt's installer window: the update is too big, so it installs one piece per field. */
  private async installerIntro(): Promise<void> {
    const box = el(
      'div',
      'jb-inst',
      `<div class="inst-win">
        <div class="inst-bar"><div class="inst-dots"><i></i><i></i><i></i></div>Kurt-Opdatering 2 af 4</div>
        <div class="inst-body">
          <div class="inst-title">SPILLEPLADE-PAKKEN 🎲</div>
          <div class="inst-sub">25 opgraderinger til en meget grå spilleplade</div>
          <div class="inst-progress"><div class="inst-fill"></div><div class="inst-pct">0%</div></div>
          <div class="inst-log"></div>
        </div>
      </div>`,
    );
    this.root.appendChild(box);
    const win = box.querySelector<HTMLElement>('.inst-win')!;
    const fill = box.querySelector<HTMLElement>('.inst-fill')!;
    const pct = box.querySelector<HTMLElement>('.inst-pct')!;
    const log = box.querySelector<HTMLElement>('.inst-log')!;
    const setPct = (p: number) => {
      fill.style.width = `${p}%`;
      pct.textContent = `${Math.round(p)}%`;
    };
    const line = (html: string, cls = '') => log.appendChild(el('div', cls, html));
    const a = this.show.audio;
    a.play('boot', { vol: 0.6 });
    await this.tl.tween(0.45, (v) => (win.style.transform = `scale(${0.6 + 0.4 * v})`));
    line('Pakker 25 opgraderinger ud …');
    await this.tl.tween(1.0, (v) => setPct(v * 4));
    line('Måler spillepladen … 5 × 5 felter, 100 % grå');
    await this.wait(0.8);
    a.play('error');
    line('⚠️ FEJL: Opdateringen er for stor til at installere på én gang!', 'err');
    await this.say(LINES.b1update1);
    line('Plan B: Én opgradering, hver gang et felt er spillet ✔');
    a.play('install');
    await this.say(LINES.b1update2);

    // the window shrinks into the meter at the bottom
    this.meter.classList.remove('hidden');
    const s = this.show.stage.scale;
    const m = this.meter.getBoundingClientRect();
    const w = win.getBoundingClientRect();
    const dx = (m.left + m.width / 2 - (w.left + w.width / 2)) / s;
    const dy = (m.top + m.height / 2 - (w.top + w.height / 2)) / s;
    a.play('whoosh', { pitch: 1.3 });
    const anim = win.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${(m.width / w.width).toFixed(3)}, ${(m.height / w.height).toFixed(3)})`, opacity: 0.2 },
      ],
      { duration: 700, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' },
    );
    box.animate([{ backgroundColor: 'rgba(0,0,0,.45)' }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: 700, fill: 'forwards' });
    await anim.finished.catch(() => {});
    box.remove();
    this.meter.animate([{ scale: '1' }, { scale: '1.15' }, { scale: '1' }], { duration: 420, easing: 'ease-out' });
    a.play('pop');
  }

  // ───────────────────────────── upgrades ─────────────────────────────

  /** Make everything match the number of installed upgrades. */
  private applyAll(instant = false): void {
    UPS.forEach((u, i) => this.jb.classList.toggle(`up-${u.id}`, i < this.ups));
    const bc = document.body.classList;
    bc.toggle('jb-nofont', !this.has('font'));
    bc.toggle('jb-noround', !this.has('round'));
    bc.toggle('jb-nocolor', !this.has('color'));
    bc.toggle('jb-noshadow', !this.has('shadow'));
    this.show.stage.fx.enabled = this.has('confetti');
    this.target = {
      energy: this.has('bg') ? 1 : 0,
      stars: this.has('stars') ? 1 : 0,
      beams: this.has('beams') ? 1 : 0,
      synth: this.has('synth') ? 1 : 0,
    };
    if (instant) this.glideBackdrop(1);
    this.slots.forEach((s, i) => {
      s.classList.toggle('on', i < this.ups);
      s.textContent = i < this.ups ? UPS[i].icon : '';
    });
    this.pctEl.textContent = `${Math.round((this.ups / UPS.length) * 100)}%`;
    const a = this.show.audio;
    a.setMusic(this.has('synth') ? 'synthwave' : this.has('bass') ? 'groove' : this.has('music') ? 'lounge' : null, instant ? 0.3 : 1.2);
    // and every upgrade adds a little more to the music
    a.setIntensity(this.ups / UPS.length, instant ? 0 : 2);
  }

  private glideBackdrop(k: number): void {
    const u = this.show.stage.backdrop.mat.uniforms;
    const t = this.target;
    u.uEnergy.value += (t.energy - u.uEnergy.value) * k;
    u.uStars.value += (t.stars - u.uStars.value) * k;
    u.uBeams.value += (t.beams - u.uBeams.value) * k;
    u.uSynth.value += (t.synth - u.uSynth.value) * k;
  }

  protected async afterCell(): Promise<void> {
    if (this.ups >= UPS.length) return;
    // the last upgrade gets Kurt's full line before the round ends
    await this.install(this.ups, this.allUsed ? 'last' : 'normal');
  }

  /**
   * Install upgrade `i`: a bright sweep crosses the board, the board changes,
   * a slot in the meter lights up and Kurt says what he just learned.
   */
  private async install(i: number, how: 'normal' | 'last' | 'fast'): Promise<void> {
    const u = UPS[i];
    const jb = this.jb;
    const a = this.show.audio;
    const fast = how === 'fast';
    const showcase = SHOWCASE.has(u.id) && !fast;
    jb.querySelectorAll('.jb-sweep').forEach((e) => e.remove());
    const sweep = el('div', 'jb-sweep');
    jb.appendChild(sweep);
    a.play('swoosh-up', { vol: 0.45, pitch: fast ? 1.4 : 1 });
    if (showcase) jb.classList.add('showcase');
    await this.wait(fast ? 0.12 : 0.25);
    this.ups = Math.max(this.ups, i + 1);
    jb.classList.add('upgrading', `just-${u.id}`);
    this.applyAll();
    a.play('install', { pitch: 1 + i * 0.03 });
    a.play('sparkle', { delay: 0.2, vol: 0.7 });
    const slot = this.slots[i];
    slot.classList.remove('pop');
    void slot.offsetWidth;
    slot.classList.add('pop');
    this.special(u);
    if (!fast) this.showNews(u);
    void this.tl.wait(fast ? 0.7 : 1.4).then(() => {
      jb.classList.remove('upgrading', `just-${u.id}`);
      sweep.remove();
    });
    if (showcase) void this.tl.wait(2.6).then(() => jb.classList.remove('showcase'));
    if (how === 'normal') {
      this.quietTurn = true;
      void this.run(() => this.say(upgradeLine(u), { bubble: false }));
      await this.wait(0.6);
    } else if (how === 'last') {
      if (showcase) await this.wait(0.4);
      await this.say(upgradeLine(u), { bubble: false });
    }
  }

  /** Extra fun for some upgrades, the moment they arrive. */
  private special(u: Upgrade): void {
    const fx = this.show.stage.fx;
    const a = this.show.audio;
    switch (u.id) {
      case 'confetti':
        fx.confetti(960, 560, 320, 1.5);
        a.play('pop');
        break;
      case 'bass':
        a.play('boom', { vol: 0.8 });
        break;
      case 'fireworks':
        for (let k = 0; k < 5; k++) void this.tl.wait(k * 0.35).then(() => this.backFx.firework(rand(250, 1670), rand(120, 420)));
        break;
      case 'deep':
        a.play('whoosh', { pitch: 0.6 });
        a.play('thud', { delay: 0.5 });
        break;
      case 'neon':
        a.play('buzz', { vol: 0.3 });
        break;
    }
  }

  private showNews(u: Upgrade): void {
    this.news?.remove();
    const n = el('div', 'jm-news', `<b>KURT LÆRTE:</b><big><i>${u.icon}</i>${esc(u.name)}</big><em>${esc(u.joke)}</em>`);
    this.jb.appendChild(n);
    this.news = n;
    void this.tl
      .wait(4.6)
      .then(() => {
        n.classList.add('out');
        return this.tl.wait(0.45);
      })
      .then(() => n.remove());
  }

  // ───────────────────────────── board hooks ─────────────────────────────

  private styleUsed(t: HTMLElement, res: CellResult): void {
    const teams = resultTeams(res);
    t.classList.add('used', `res-${res}`);
    t.classList.remove('sel');
    if (teams.length === 1) t.style.setProperty('--team', CONFIG.teams[teams[0]].color);
    const emo = teams.length ? teams.map((x) => CONFIG.teams[x].emoji).join('') : '✖';
    t.innerHTML = `<span class="jb-res"><b>${RES_TEXT[res]}</b><i>${emo}</i></span>`;
  }

  protected clueRoot(): HTMLElement {
    return this.clueBox;
  }

  protected onTurn(): void {
    const t = this.turn;
    const team = CONFIG.teams[t];
    this.grid.style.setProperty('--team', team.color);
    this.turnEl.className = `jb-turn ${t}`;
    this.turnEl.style.setProperty('--team', team.color);
    this.turnEl.innerHTML = `<b>${team.emoji} ${esc(team.name.toUpperCase())}S TUR</b>
      <span>🎮 ${esc(this.show.state.holderName(t))} vælger med ✛ og
      <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t, 'A'))}</span></span>`;
    this.lastSel = '';
  }

  protected async openCell(cell: Cell): Promise<void> {
    const tile = this.tiles.get(cell.key)!;
    tile.classList.remove('sel');
    this.turnEl.classList.add('hidden');
    this.news?.remove();
    const a = this.show.audio;
    a.play('swoosh-up', { pitch: 1.2 });
    // a copy of the tile grows until it fills the whole screen
    const z = el('div', 'jb-zoom', `<span class="jb-val">${this.def.values[cell.r]}</span>`);
    z.style.setProperty('--cat', cell.cat.color);
    const from = this.rectOf(tile);
    Object.assign(z.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${from.w}px`, height: `${from.h}px` });
    this.jb.insertBefore(z, this.clueBox);
    this.zoom = z;
    tile.classList.add('picked');
    this.grid.classList.add('dim');
    const anim = z.animate(
      [
        { left: `${from.x}px`, top: `${from.y}px`, width: `${from.w}px`, height: `${from.h}px`, borderRadius: '26px', offset: 0 },
        { left: `${from.x - 30}px`, top: `${from.y - 20}px`, width: `${from.w + 60}px`, height: `${from.h + 40}px`, borderRadius: '30px', offset: 0.25 },
        { left: '0px', top: '0px', width: '1920px', height: '1080px', borderRadius: '0px', offset: 1 },
      ],
      { duration: 750, easing: 'cubic-bezier(.6,0,.2,1)', fill: 'forwards' },
    );
    await anim.finished.catch(() => {});
    if (!this.alive) return;
    z.classList.add('open');
    a.play('whoosh', { vol: 0.6 });
    await this.wait(0.25);
  }

  protected async closeCell(cell: Cell, result: CellResult): Promise<void> {
    const tile = this.tiles.get(cell.key)!;
    const z = this.zoom;
    this.styleUsed(tile, result);
    tile.classList.remove('picked');
    this.grid.classList.remove('dim');
    if (z) {
      z.classList.remove('open');
      const to = this.rectOf(tile);
      this.show.audio.play('whoosh', { pitch: 0.8 });
      const anim = z.animate(
        [
          { left: '0px', top: '0px', width: '1920px', height: '1080px', borderRadius: '0px', opacity: 1 },
          { left: `${to.x}px`, top: `${to.y}px`, width: `${to.w}px`, height: `${to.h}px`, borderRadius: '26px', opacity: 0.2 },
        ],
        { duration: 600, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' },
      );
      await anim.finished.catch(() => {});
      z.remove();
      this.zoom = null;
    }
    tile.classList.add('land');
    this.show.audio.play('thud', { vol: 0.4 });
    if (resultTeams(result).length) {
      const r = this.rectOf(tile);
      this.show.stage.fx.confetti(r.x + r.w / 2, r.y + r.h / 2, 60);
    }
    await this.wait(0.35);
  }

  protected async outro(): Promise<void> {
    this.turnEl.classList.add('hidden');
    this.clueBox.innerHTML = '';
    this.news?.remove();
    if (this.lastSel) this.tiles.get(this.lastSel)?.classList.remove('sel');
    // the host ended the round in the middle of a clue
    if (this.zoom) {
      this.zoom.remove();
      this.zoom = null;
      this.grid.classList.remove('dim');
      this.tiles.forEach((t) => t.classList.remove('picked'));
    }
    const a = this.show.audio;
    if (this.ups < UPS.length) {
      // fields were skipped – install the rest, fast
      void this.run(() => this.say(LINES.b1rest, { bubble: false }));
      await this.wait(1.2);
      while (this.ups < UPS.length) {
        await this.install(this.ups, 'fast');
        await this.wait(0.32);
      }
      await this.wait(1.5);
    } else {
      await this.wait(1.2);
    }
    this.meter.classList.add('done');
    this.pctEl.textContent = 'FÆRDIG ✔';
    a.play('tada');
    this.show.stage.fx.confetti(960, 1000, 260, 1.6);
    for (let k = 0; k < 6; k++) void this.tl.wait(k * 0.3).then(() => this.backFx.firework(rand(200, 1720), rand(100, 400)));
    await this.say(LINES.b1done);

    const order = shuffle([...this.tiles.values()]);
    order.forEach((t, i) => {
      t.style.animationDelay = `${i * 0.04}s`;
      t.classList.add('fly-out');
    });
    this.grid.querySelectorAll<HTMLElement>('.jb-head').forEach((h) => h.classList.add('fly-out'));
    a.play('swoosh-up');
    await this.wait(1.2);
    this.jb.appendChild(el('div', 'jb-title', `<div class="pop-in">RUNDE 1</div><div class="pop-in sub" style="animation-delay:.2s">SLUT! 🎉</div>`));
    a.play('tada');
    this.show.stage.fx.rain(240);
    await this.say(LINES.b1outro);
  }

  /** A field's rectangle in 1920×1080 frame pixels (works with the 3D tilt too). */
  private rectOf(t: HTMLElement): { x: number; y: number; w: number; h: number } {
    const s = this.show.stage.scale;
    const f = this.show.stage.frame.getBoundingClientRect();
    const r = t.getBoundingClientRect();
    return { x: (r.left - f.left) / s, y: (r.top - f.top) / s, w: r.width / s, h: r.height / s };
  }

  /** The comet cursor leaves a trail of glitter between two fields. */
  private comet(from: HTMLElement, to: HTMLElement): void {
    const a = this.rectOf(from);
    const b = this.rectOf(to);
    const ax = a.x + a.w / 2;
    const ay = a.y + a.h / 2;
    const bx = b.x + b.w / 2;
    const by = b.y + b.h / 2;
    const colors = ['#ffffff', '#ffd23f', CONFIG.teams[this.turn].color];
    for (let k = 0; k <= 18; k++) {
      const t = k / 18;
      this.show.stage.fx.twinkle(ax + (bx - ax) * t + rand(-16, 16), ay + (by - ay) * t + rand(-16, 16), pick(colors));
    }
  }

  update(dt: number): void {
    super.update(dt);
    const key = this.phase === 'board' ? `${this.cur.c}-${this.cur.r}` : '';
    if (key !== this.lastSel) {
      const from = this.lastSel ? this.tiles.get(this.lastSel) : undefined;
      const to = key ? this.tiles.get(key) : undefined;
      from?.classList.remove('sel');
      to?.classList.add('sel');
      if (from && to && this.has('trail')) this.comet(from, to);
      this.lastSel = key;
      if (key) this.turnEl.classList.remove('hidden');
    }

    this.glideBackdrop(Math.min(1, dt * 0.9));

    // the board leans towards the cursor
    if (this.has('tilt')) {
      const on = this.phase === 'board';
      const ry = on ? (this.cur.c - 2) * -2.6 : 0;
      const rx = on ? (this.cur.r - 2) * 1.8 : 0;
      const k = Math.min(1, dt * 3.2);
      this.tilt.x += (rx - this.tilt.x) * k;
      this.tilt.y += (ry - this.tilt.y) * k;
      this.grid.style.setProperty('--rx', `${this.tilt.x.toFixed(2)}deg`);
      this.grid.style.setProperty('--ry', `${this.tilt.y.toFixed(2)}deg`);
    }

    // fireworks behind the fields
    if (this.has('fireworks') && this.phase !== 'clue' && this.phase !== 'opening') {
      this.fwTimer -= dt;
      if (this.fwTimer <= 0) {
        this.fwTimer = rand(0.6, 1.7);
        this.backFx.firework(rand(120, 1800), rand(70, 520));
      }
    }
    const s = this.show.stage.scale * Math.min(window.devicePixelRatio, 2);
    if (Math.abs(s - this.fxScale) > 1e-3) {
      this.fxScale = s;
      this.backFx.resize(s);
    }
    this.backFx.update(dt);
  }

  protected onRight(_cell: Cell, team: TeamId): void {
    this.show.hud.pulse(team);
  }

  exit(): void {
    super.exit();
    const bc = document.body.classList;
    bc.remove('jb-nofont', 'jb-noround', 'jb-nocolor', 'jb-noshadow');
    this.show.stage.fx.enabled = true;
    // the games (and whatever comes next) get the everyday music, not the board's
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }
}
