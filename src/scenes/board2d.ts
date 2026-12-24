import '../styles/board.css';
import { CONFIG } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { BOARD1 } from '../content/boards.ts';
import { BOARD1_UPGRADES as UPS, upgradeLine, type Upgrade } from '../content/upgrades.ts';
import type { Show } from '../engine/show.ts';
import { DEFAULT_INTENSITY } from '../engine/audio.ts';
import { Fx2D } from '../engine/fx2d.ts';
import { clamp, ease, el, esc, rand, shuffle } from '../engine/util.ts';
import { BTN_COLORS } from '../engine/input.ts';
import { resultTeams, type CellResult } from '../games/common.ts';
import { cloneWithPictures, faces } from '../ui/faces.ts';
import { BoardScene, catchUpJoker, type Cell, type Pending } from './board.ts';
import type { FlatHome } from './surprises/homes.ts';
import { BoardMouse } from './surprises/mouse.ts';

const idx = (id: string): number => UPS.findIndex((u) => u.id === id);
/** Upgrades that change the background: the board steps aside for a moment to show them off. */
const SHOWCASE = new Set(['bg', 'stars', 'beams', 'synth', 'fireworks']);
const RES_TEXT: Record<CellResult, string> = { kids: 'BØRN', adults: 'VOKSNE', both: 'BEGGE', none: '–' };

/**
 * Round 1: a 2D board (5 arcade games × 100–400 points) that starts out as a
 * plain grey 2023 slide. Every field that is played installs one upgrade
 * (content/upgrades.ts) – by the last field it is a glowing, tilting,
 * firework-filled 3D-ish monster. Picking a tile zooms it up to fill the
 * screen, and then the game behind it takes over.
 */
export class Board2D extends BoardScene {
  level = 2;
  mode = 'backdrop' as const;
  private jb!: HTMLElement;
  private grid!: HTMLElement;
  private tiles = new Map<string, HTMLElement>();
  private turnEl!: HTMLElement;
  private meter!: HTMLElement;
  private slots: HTMLElement[] = [];
  private pctEl!: HTMLElement;
  private zoom: HTMLElement | null = null;
  private news: HTMLElement | null = null;
  private lastSel = '';
  /** Number of upgrades installed. */
  private ups = 0;
  private backFx!: Fx2D;
  private fxScale = 0;
  private fwTimer = 1.5;
  private tilt = { x: 0, y: 0 };
  private mouse: BoardMouse | null = null;
  /** The backdrop's uniforms glide towards these. */
  private target = { energy: 0, stars: 0, beams: 0, synth: 0, grey: 1, shade: 1 };

  constructor(show: Show) {
    super(show, BOARD1);
  }

  private has(id: string): boolean {
    const i = idx(id);
    return i >= 0 && i < this.ups;
  }

  protected get plain(): boolean {
    return !this.has('fill');
  }

  enter(): void {
    this.loadState();
    const from_ = this.takePending();
    // the field we come back from hasn't given its upgrade yet
    const played = Object.keys(this.used).length - (from_ && this.used[from_.key] ? 1 : 0);
    this.ups = Math.min(UPS.length, played);
    this.show.stage.backdrop.setColors('#ff4d8d', '#3ddcff', '#a66bff', '#1a0b3d');
    this.show.kurt.setLook('svg');

    const jb = this.html('jb');
    this.jb = jb;
    const back = document.createElement('canvas');
    back.className = 'jb-fxback';
    this.backFx = new Fx2D(back);
    this.turnEl = el('div', 'jb-turn hidden');
    this.grid = el('div', 'jb-grid');
    this.meter = this.buildMeter();
    jb.append(back, this.grid, this.turnEl, this.meter);
    this.buildGrid(from_);
    this.applyAll(true);
    this.moveIn();
    if (from_) {
      this.fillScreen(this.cellOf(from_.key));
      void this.run(() => this.backFromGame(from_));
      return;
    }

    const fresh = this.fresh;
    void this.run(async () => {
      if (fresh) {
        this.grid.classList.add('empty');
        this.meter.classList.add('hidden');
        const title = el('div', 'jb-title', `<div>RUNDE 1</div><div class="sub">${this.cols} kategorier · ${this.cols * this.rows} felter</div>`);
        jb.appendChild(title);
        this.show.audio.play('click');
        await this.say(LINES.b1intro1);
        title.classList.add('out');
        await this.fillBoard();
        title.remove();
        await this.say(LINES.b1games);
        await this.installerIntro();
        await this.say(LINES.b1intro2);
        await this.say(LINES.b1intro3);
        await this.say(LINES.b1intro4);
        await catchUpJoker(this, this.show);
        this.show.kurt.hide();
        this.markIntroDone();
      } else {
        await this.fillBoard(true);
        if (this.testing) await this.surpriseThem();
      }
      this.startTurn();
    });
  }

  // ───────────────────────────── building ─────────────────────────────

  /** `back`: the field we come back from (it gets its result when we're out of it). */
  private buildGrid(back: Pending | null): void {
    this.grid.style.setProperty('--cols', String(this.cols));
    this.grid.style.setProperty('--rows', String(this.rows));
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
        const t = el('div', 'jb-tile', `<span class="jb-val">${this.def.values[r]}</span>`);
        // one-shot animations must not replay when the cursor class comes and goes
        t.addEventListener('animationend', (e) => {
          if (e.animationName === 'flip-in' || e.animationName === 'land') t.classList.remove('flip-in', 'land');
        });
        t.style.setProperty('--cat', cell.cat.color);
        t.style.setProperty('--d', `${rand(0, 6).toFixed(2)}s`);
        t.style.setProperty('--wave', `${(0.12 + c * 0.17 + r * 0.03).toFixed(2)}s`);
        const res = this.used[cell.key];
        if (res && cell.key !== back?.key) this.styleUsed(t, res, cell.key);
        this.grid.appendChild(t);
        this.tiles.set(cell.key, t);
      }
    }
  }

  private buildMeter(): HTMLElement {
    const m = el('div', 'jb-meter', `<span class="jm-label">Kurt-Opdatering 2 af 4</span><span class="jm-slots"></span><span class="jm-pct">0 %</span>`);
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
          <div class="inst-sub">${UPS.length} opgraderinger til en meget grå spilleplade</div>
          <div class="inst-progress"><div class="inst-fill"></div><div class="inst-pct">0 %</div></div>
          <div class="inst-log"></div>
        </div>
      </div>`,
    );
    this.root.appendChild(box);
    this.dim(true);
    const win = box.querySelector<HTMLElement>('.inst-win')!;
    const fill = box.querySelector<HTMLElement>('.inst-fill')!;
    const pct = box.querySelector<HTMLElement>('.inst-pct')!;
    const log = box.querySelector<HTMLElement>('.inst-log')!;
    const setPct = (p: number) => {
      fill.style.width = `${p}%`;
      pct.textContent = `${Math.round(p)} %`;
    };
    const line = (html: string, cls = '') => log.appendChild(el('div', cls, html));
    const a = this.show.audio;
    a.play('boot', { vol: 0.6 });
    await this.tl.tween(0.45, (v) => (win.style.transform = `scale(${0.6 + 0.4 * v})`));
    line(`Pakker ${UPS.length} opgraderinger ud …`);
    await this.tl.tween(1.0, (v) => setPct(v * 4));
    line(`Måler spillepladen … ${this.cols} × ${this.rows} felter, 100 % grå`);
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
    this.dim(false);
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
      grey: this.has('bg') ? 0 : 1,
      shade: this.target.shade,
    };
    if (instant) this.glideBackdrop(1);
    this.slots.forEach((s, i) => {
      s.classList.toggle('on', i < this.ups);
      s.textContent = i < this.ups ? UPS[i].icon : '';
    });
    this.pctEl.textContent = `${Math.round((this.ups / UPS.length) * 100)} %`;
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
    u.uGrey.value += (t.grey - u.uGrey.value) * Math.min(1, k * 1.7);
    u.uShade.value += (t.shade - u.uShade.value) * Math.min(1, k * 5);
  }

  /** Darker behind the installer's window – all the way to the edges, also on a screen that isn't 16:9. */
  private dim(on: boolean): void {
    this.jb.classList.toggle('dim', on);
    this.target.shade = on ? 0.55 : 1;
  }

  protected async afterCell(): Promise<void> {
    if (this.ups >= UPS.length) return;
    // the last upgrade gets Kurt's full line before the round ends
    await this.install(this.ups, this.over || this.surpriseNext ? 'last' : 'normal');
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

  // ───────────────────────────── surprises ─────────────────────────────

  protected home(): FlatHome {
    return {
      hide: (on) => {
        this.jb.style.visibility = on ? 'hidden' : '';
        this.show.stage.setMode(on ? 'off' : this.mode);
        if (!on) this.applyAll(true);
        this.moveIn();
      },
      rects: () => {
        const heads = [...this.grid.querySelectorAll<HTMLElement>('.jb-head')].map((h, c) => ({ ...this.rectOf(h), row: 0, col: c }));
        const fields = [...this.tiles].map(([key, t]) => {
          const [c, r] = key.split('-').map(Number);
          return { ...this.rectOf(t), row: r + 1, col: c };
        });
        return [...heads, ...fields];
      },
      used: (s) => !!this.used[`${s.col}-${s.row - 1}`],
      dim: (on) => this.grid.classList.toggle('dim', on),
      bite: (s) => {
        this.show.state.set('board1.bite', `${s.col}-${s.row - 1}`);
        this.moveIn();
      },
      fields: (on) => this.jb.classList.toggle('empty', !on),
      face: (s) => {
        const c = cloneWithPictures(this.tiles.get(`${s.col}-${s.row - 1}`)!);
        c.classList.remove('sel', 'flip-in');
        c.style.animation = 'none';
        return c;
      },
      look: () => [...this.jb.classList].filter((c) => c !== 'up-deep' && c !== 'empty').join(' '),
      jolt: (x, y) => (this.jb.style.transform = x || y ? `translate(${x}px, ${y}px)` : ''),
    };
  }

  /** What the surprises have left behind: the mouse from the power cut, and the mark of a bite. */
  private moveIn(): void {
    this.tiles.get(this.show.state.get<string>('board1.bite', ''))?.classList.add('bitten');
    if (this.mouse || !this.show.state.get<boolean>('board1.mouse', false)) return;
    const heads = [...this.grid.querySelectorAll<HTMLElement>('.jb-head')];
    this.mouse = new BoardMouse(heads.length, (i) => {
      const r = this.rectOf(heads[i]);
      return { x: r.x + r.w / 2, y: r.y + 6 };
    });
    this.jb.appendChild(this.mouse.canvas);
  }

  // ───────────────────────────── board hooks ─────────────────────────────

  private styleUsed(t: HTMLElement, res: CellResult, key: string): void {
    const teams = resultTeams(res);
    t.classList.add('used', `res-${res}`);
    t.classList.remove('sel');
    if (teams.length === 1) t.style.setProperty('--team', CONFIG.teams[teams[0]].color);
    const emo = teams.length ? teams.map((x) => CONFIG.teams[x].emoji).join('') : '✖';
    t.innerHTML = `<span class="jb-res"><b>${RES_TEXT[res]}</b><i>${emo}</i></span>`;
    const who = this.winnersOf(key);
    if (!who.length) return;
    t.querySelector('i')!.before(faces(this.show, who));
    t.querySelector('.jb-res')!.classList.add('heads');
  }

  protected onTurn(): void {
    const t = this.turn;
    const team = CONFIG.teams[t];
    this.grid.style.setProperty('--team', team.color);
    this.turnEl.className = `jb-turn ${t}`;
    this.turnEl.style.setProperty('--team', team.color);
    this.turnEl.innerHTML = `<b>${team.emoji} ${esc(team.name.toUpperCase())}S TUR</b>
      <div class="turn-row"><span>🎮 ${esc(this.show.state.holderName(t))} vælger med ✛ og
      <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t, 'A'))}</span></span>${this.hints()}</div>`;
    if (this.lastSel) this.tiles.get(this.lastSel)?.classList.remove('sel');
    this.lastSel = '';
    for (const e of this.tiles.values()) e.classList.toggle('joker', this.joker);
  }

  protected async openCell(cell: Cell): Promise<void> {
    const tile = this.tiles.get(cell.key)!;
    tile.classList.remove('sel');
    this.turnEl.classList.add('hidden');
    this.news?.remove();
    const a = this.show.audio;
    a.play('swoosh-up', { pitch: 1.2 });
    // a copy of the tile grows until it fills the whole screen
    const from = this.rectOf(tile);
    const z = this.zoomTile(cell);
    Object.assign(z.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${from.w}px`, height: `${from.h}px` });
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
    if (this.has('fill')) void this.tl.tween(0.75, (v) => this.show.stage.bars(clamp(v * 3 - 2)), ease.linear);
    await anim.finished.catch(() => {});
    if (!this.alive) return;
    z.classList.add('open');
    a.play('whoosh', { vol: 0.6 });
    await this.wait(0.25);
  }

  private zoomTile(cell: Cell): HTMLElement {
    const z = el('div', 'jb-zoom', `<span class="jb-val">${this.def.values[cell.r]}</span>`);
    z.style.setProperty('--cat', cell.cat.color);
    this.jb.appendChild(z);
    this.zoom = z;
    return z;
  }

  /** Back from a game: we begin with the field filling the screen, as it did when we left. */
  private fillScreen(cell: Cell): void {
    const z = this.zoomTile(cell);
    z.classList.add('open');
    Object.assign(z.style, { left: '0px', top: '0px', width: '1920px', height: '1080px', borderRadius: '0px' });
    this.tiles.get(cell.key)!.classList.add('picked');
    this.grid.classList.add('dim');
    if (this.has('fill')) this.show.stage.bars(1);
  }

  protected async closeCell(cell: Cell, result: CellResult | undefined): Promise<void> {
    const tile = this.tiles.get(cell.key)!;
    const z = this.zoom;
    if (result) this.styleUsed(tile, result, cell.key);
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
      if (this.has('fill')) void this.tl.tween(0.3, (v) => this.show.stage.bars(1 - v));
      await anim.finished.catch(() => {});
      z.remove();
      this.zoom = null;
    }
    tile.classList.add('land');
    this.show.audio.play('thud', { vol: 0.4 });
    if (result && resultTeams(result).length) {
      const r = this.rectOf(tile);
      this.show.stage.fx.confetti(r.x + r.w / 2, r.y + r.h / 2, 60);
    }
    await this.wait(0.35);
  }

  protected async outro(): Promise<void> {
    this.turnEl.classList.add('hidden');
    this.news?.remove();
    if (this.lastSel) this.tiles.get(this.lastSel)?.classList.remove('sel');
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
    await this.say(this.allUsed ? LINES.b1outro : LINES.b1short);
  }

  /** A field's rectangle in 1920×1080 frame pixels (works with the 3D tilt too). */
  private rectOf(t: HTMLElement): { x: number; y: number; w: number; h: number } {
    const s = this.show.stage.scale;
    const f = this.show.stage.frame.getBoundingClientRect();
    const r = t.getBoundingClientRect();
    return { x: (r.left - f.left) / s, y: (r.top - f.top) / s, w: r.width / s, h: r.height / s };
  }

  update(dt: number): void {
    super.update(dt);
    const key = this.phase === 'board' ? `${this.cur.c}-${this.cur.r}` : '';
    if (key !== this.lastSel) {
      const from = this.lastSel ? this.tiles.get(this.lastSel) : undefined;
      const to = key ? this.tiles.get(key) : undefined;
      from?.classList.remove('sel');
      to?.classList.add('sel');
      this.lastSel = key;
      if (key) this.turnEl.classList.remove('hidden');
    }

    this.glideBackdrop(Math.min(1, dt * 0.9));
    this.mouse?.update(dt);

    // the board leans towards the cursor
    if (this.has('tilt')) {
      const on = this.phase === 'board';
      const ry = on ? (this.cur.c - (this.cols - 1) / 2) * -2.6 : 0;
      const rx = on ? (this.cur.r - (this.rows - 1) / 2) * 1.8 : 0;
      const k = Math.min(1, dt * 3.2);
      this.tilt.x += (rx - this.tilt.x) * k;
      this.tilt.y += (ry - this.tilt.y) * k;
      this.grid.style.setProperty('--rx', `${this.tilt.x.toFixed(2)}deg`);
      this.grid.style.setProperty('--ry', `${this.tilt.y.toFixed(2)}deg`);
    }

    // fireworks behind the fields
    if (this.has('fireworks') && this.phase !== 'opening') {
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

  exit(): void {
    super.exit();
    const bc = document.body.classList;
    bc.remove('jb-nofont', 'jb-noround', 'jb-nocolor', 'jb-noshadow');
    this.show.stage.fx.enabled = true;
    // the games (and whatever comes next) get the everyday music, not the board's
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }
}
