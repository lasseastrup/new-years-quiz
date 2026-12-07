import '../styles/board.css';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { BOARD1 } from '../content/questions.ts';
import type { Show } from '../engine/show.ts';
import { el, esc, rand, shuffle } from '../engine/util.ts';
import { BTN_COLORS } from '../engine/input.ts';
import { BoardScene, catchUpJoker, resultTeams, type Cell, type CellResult } from './board.ts';
import { applyLook } from './act1.ts';

/**
 * Round 1: a colourful 2D board (5 categories × 100–500 points).
 * Picking a tile zooms it up to fill the screen – just like on TV.
 */
export class Board2D extends BoardScene {
  level = 2;
  mode = 'backdrop' as const;
  protected readonly layout = 'full' as const;
  private grid!: HTMLElement;
  private tiles = new Map<string, HTMLElement>();
  private turnEl!: HTMLElement;
  private zoom: HTMLElement | null = null;
  private clueBox!: HTMLElement;
  private lastSel = '';

  constructor(show: Show) {
    super(show, BOARD1);
  }

  enter(): void {
    applyLook(this, this.show, 2, 'groove');
    this.loadState();
    const root = this.html('jb');
    this.turnEl = el('div', 'jb-turn hidden');
    this.grid = el('div', 'jb-grid');
    this.clueBox = el('div', 'jb-clue');
    root.append(this.grid, this.turnEl, this.clueBox);
    this.buildGrid();

    const fresh = this.fresh;
    void this.run(async () => {
      if (fresh) {
        this.grid.classList.add('empty');
        const title = this.html('jb-title', `<div class="pop-in">RUNDE 1</div><div class="pop-in sub" style="animation-delay:.25s">5 kategorier · 25 felter</div>`);
        this.show.audio.play('fanfare');
        this.show.stage.fx.confetti(960, 300, 200, 1.2);
        await this.say(LINES.b1intro1);
        title.classList.add('out');
        await this.fillBoard();
        title.remove();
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

  private buildGrid(): void {
    const cats = this.def.categories;
    cats.forEach((cat) => {
      const h = el('div', 'jb-head', `<i>${cat.icon}</i><span>${esc(cat.name)}</span>`);
      h.style.setProperty('--cat', cat.color);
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
        const res = this.used[cell.key];
        if (res) this.styleUsed(t, res);
        this.grid.appendChild(t);
        this.tiles.set(cell.key, t);
      }
    }
  }

  /** Tiles pop in one by one (fast when resuming). */
  private async fillBoard(quick = false): Promise<void> {
    this.grid.classList.remove('empty');
    const heads = [...this.grid.querySelectorAll<HTMLElement>('.jb-head')];
    heads.forEach((h, i) => {
      h.style.animationDelay = `${quick ? 0 : i * 0.12}s`;
      h.classList.add('drop');
    });
    if (quick) return;
    const order = shuffle([...this.tiles.values()]);
    order.forEach((t, i) => {
      t.style.animationDelay = `${0.5 + i * 0.045}s`;
      t.classList.add('flip-in');
      this.show.audio.play('click', { delay: 0.5 + i * 0.045, pitch: rand(0.9, 1.6), vol: 0.6 });
    });
    await this.wait(0.5 + order.length * 0.045 + 0.5);
  }

  private styleUsed(t: HTMLElement, res: CellResult): void {
    const teams = resultTeams(res);
    t.classList.add('used', `res-${res}`);
    t.classList.remove('sel');
    if (teams.length === 1) t.style.setProperty('--team', CONFIG.teams[teams[0]].color);
    t.innerHTML = `<span class="jb-res">${teams.length ? teams.map((x) => CONFIG.teams[x].emoji).join('') : '✖'}</span>`;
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
    const a = this.show.audio;
    a.play('swoosh-up', { pitch: 1.2 });
    // a copy of the tile grows until it fills the whole screen
    const z = el('div', 'jb-zoom', `<span class="jb-val">${this.def.values[cell.r]}</span>`);
    z.style.setProperty('--cat', cell.cat.color);
    const from = this.rectOf(tile);
    Object.assign(z.style, { left: `${from.x}px`, top: `${from.y}px`, width: `${from.w}px`, height: `${from.h}px` });
    this.root.querySelector('.jb')!.insertBefore(z, this.clueBox);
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
    const teams = resultTeams(result);
    if (teams.length) {
      const r = this.rectOf(tile);
      this.show.stage.fx.confetti(r.x + r.w / 2, r.y + r.h / 2, 60);
    }
    await this.wait(0.35);
  }

  protected async outro(): Promise<void> {
    this.turnEl.classList.add('hidden');
    this.clueBox.innerHTML = '';
    const a = this.show.audio;
    const order = shuffle([...this.tiles.values()]);
    order.forEach((t, i) => {
      t.style.animationDelay = `${i * 0.04}s`;
      t.classList.add('fly-out');
    });
    this.grid.querySelectorAll<HTMLElement>('.jb-head').forEach((h) => h.classList.add('fly-out'));
    a.play('swoosh-up');
    await this.wait(1.2);
    this.html('jb-title', `<div class="pop-in">RUNDE 1</div><div class="pop-in sub" style="animation-delay:.2s">SLUT! 🎉</div>`);
    a.play('tada');
    this.show.stage.fx.rain(240);
    await this.say(LINES.b1outro);
  }

  private rectOf(t: HTMLElement): { x: number; y: number; w: number; h: number } {
    // offsetLeft/Top are in frame pixels (the frame is scaled with a transform)
    return { x: this.grid.offsetLeft + t.offsetLeft, y: this.grid.offsetTop + t.offsetTop, w: t.offsetWidth, h: t.offsetHeight };
  }

  update(dt: number): void {
    super.update(dt);
    const key = this.phase === 'board' ? `${this.cur.c}-${this.cur.r}` : '';
    if (key !== this.lastSel) {
      if (this.lastSel) this.tiles.get(this.lastSel)?.classList.remove('sel');
      if (key) this.tiles.get(key)?.classList.add('sel');
      this.lastSel = key;
      if (key) this.turnEl.classList.remove('hidden');
    }
  }

  protected onRight(_cell: Cell, team: TeamId): void {
    this.show.hud.pulse(team);
  }
}
