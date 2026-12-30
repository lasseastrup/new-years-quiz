import '../../styles/big-cells.css';
import * as THREE from 'three';
import { ARKADE, FELT_TEKST as T } from '../../content/spil/arkade.ts';
import { BTN_COLORS } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { el, esc } from '../../engine/util.ts';
import type { Player } from '../arcade/arcade.ts';
import type { ArcadeView } from '../arcade/view.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Which of the four pictures is mine?" When the screen has split, everybody
//  meets their own figure, their name in huge letters and "press A" – and the
//  light goes on in the picture when they do. The names stay big over the
//  figures while it counts down, and then they shrink to a little tag in the
//  corner, where they stay for the whole game.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp } = THREE.MathUtils;
const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

/** Seconds until somebody is missed, and until they're missed again (as on the rules card). */
const NAG = { first: 12, again: 22 };
/** The robots press one after the other. Whoever can't press gets time to see where they are. */
const ROBOT = { first: 0.9, next: 0.3 };
const UNABLE = 3;
/** The pictures light up one after the other. */
const NEXT = 0.14;
/** The height of a name in full size, and of the arrow under it (see .me-name). */
const TALL = 150;
const ARROW = 60;
/** In the game it hangs in the outer corner at the top: this far from the edges, this big, and never wider than this. */
const TAG = { x: 20, y: 18, k: 0.28, wide: 330 };

/** The corner is taken as far in as this, and down to here. */
export const tagRoom = (name: string): number => Math.min(TAG.x * 2 + TAG.wide, TAG.x * 2 + 4 + name.length * 22);
export const TAG_LOW = 64;

interface Cell {
  readonly p: Player;
  readonly root: HTMLElement;
  readonly line: HTMLElement;
  readonly name: HTMLElement;
  ready: boolean;
  /** Seconds until the picture answers by itself (Infinity = somebody has to press). */
  alone: number;
  /** Whether it has been seen, and what it says. */
  met: boolean;
  text: string;
  /** How wide the name is in full size, and in which look (pixel letters are wide). */
  wide: number;
  look: string;
  /** In the countdown: it has gone up over the figure's head. */
  up: boolean;
  /** Where the middle of the name is in the picture, and how big it is (null = put it right in its place). */
  at: { x: number; y: number; k: number } | null;
  /** The styles as they are now. */
  box: string;
  spot: string;
}

export interface CellsOpts {
  /** Right above somebody's head, in the world. */
  over: (p: Player, out: THREE.Vector3) => THREE.Vector3;
  /** Somebody has found themselves: their figure is glad. */
  glad: (p: Player) => void;
  /** Can this one press at all? Nobody waits for those who can't. */
  able: (p: Player) => boolean;
}

export class Cells {
  private readonly cells: Cell[];
  private readonly sign = el('div', 'me-sign', T.find);
  private stage: 'ask' | 'count' | 'play' = 'ask';
  private t = 0;
  private nag = NAG.first;
  /** Somebody has been waited for so long that it says who it is. */
  private late = false;
  private missed = '';
  private done: (() => void) | null = null;

  constructor(
    private readonly show: Show,
    private readonly layer: HTMLElement,
    private readonly view: ArcadeView,
    players: readonly Player[],
    private readonly o: CellsOpts,
  ) {
    this.cells = [...players]
      .sort((a, b) => a.index - b.index)
      .map((p, i) => {
        const root = el('div', `me ask ${p.team}`);
        const line = el('div', 'me-line');
        const name = el('div', 'me-name', `<b>${esc(p.name)}</b>`);
        root.append(el('div', 'me-veil'), el('div', 'me-frame'), el('div', 'me-band'), line, name, el('div', 'me-tick', '✔'));
        layer.appendChild(root);
        const alone = p.bot ? ROBOT.first + i * ROBOT.next : o.able(p) ? Infinity : UNABLE;
        return { p, root, line, name, ready: false, alone, met: false, text: '', wide: 0, look: '', up: false, at: null, box: '', spot: '' };
      });
    this.sign.classList.toggle('two', view.count === 2);
    layer.appendChild(this.sign);
    layer.classList.add('asking');
    this.refresh();
  }

  /** Resolves when everybody has pressed (or the host has said go). */
  whenReady(): Promise<void> {
    return new Promise((r) => (this.done = r));
  }

  press(p: Player): void {
    const c = this.cells.find((x) => x.p === p);
    // (not before they can see what they're pressing for)
    if (!c?.met || this.stage !== 'ask') return;
    if (c.ready) {
      c.name.firstElementChild!.animate([{ transform: 'none' }, { transform: 'translateY(-26px) rotate(-3deg)' }, { transform: 'none' }], { duration: 320, easing: 'ease-out' });
      return;
    }
    this.answer(c);
    this.show.input.rumble(p.team, 0.6, 0.6, 200, p.slot);
  }

  /** The host doesn't wait for anybody. */
  readyAll(): void {
    for (const c of this.cells) if (!c.ready) this.answer(c);
  }

  private answer(c: Cell): void {
    c.ready = true;
    c.root.classList.add('ready');
    this.show.audio.play('join', { pitch: 0.8 + this.cells.indexOf(c) * 0.13 });
    this.o.glad(c.p);
    this.refresh();
    if (!this.cells.every((x) => x.ready)) return;
    this.sign.classList.remove('on');
    this.done?.();
  }

  /** The countdown begins: the names go up over the figures. */
  count(): void {
    this.go('count');
    this.layer.classList.replace('asking', 'counting');
  }

  /** The game begins: only the names stay. */
  private play(): void {
    this.go('play');
    this.layer.classList.remove('asking', 'counting');
    for (const c of this.cells) c.root.replaceChildren(c.name);
    this.sign.remove();
  }

  private go(stage: 'count' | 'play'): void {
    for (const c of this.cells) c.root.classList.replace(this.stage, stage);
    this.stage = stage;
  }

  /** What the pictures say (a controller may be plugged in while they wait). */
  private refresh(): void {
    for (const c of this.cells) {
      const { p } = c;
      const press = `${T.press}<em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(p.team, 'A', p.slot))}</em>`;
      const text = c.ready ? T.ready : p.bot ? T.robot : `${T.you} ${press}`;
      if (text !== c.text) c.line.innerHTML = c.text = text;
    }
    const gone = this.cells.filter((c) => !c.ready).map((c) => `<b style="--team:${c.p.color}">${esc(c.p.name)}</b>`);
    const last = gone.pop();
    if (!this.late || !last) return;
    const text = `${T.missing} ${gone.length ? `${gone.join(', ')} ${T.and} ` : ''}${last}`;
    if (text !== this.missed) this.sign.innerHTML = this.missed = text;
  }

  /** Every frame, when the cameras have found their places. */
  update(dt: number, playing: boolean): void {
    if (playing && this.stage !== 'play') this.play();
    if (this.cells.some((c) => c.met)) this.t += dt;
    this.cells.forEach((c, i) => this.place(c, i, dt));
    if (this.stage !== 'ask' || !this.cells.every((c) => c.met)) return;
    this.show.input.settle();
    this.refresh();
    for (const c of this.cells) if (!c.ready && (c.alone -= dt) <= 0) this.answer(c);
    if (this.cells.every((c) => c.ready) || (this.nag -= dt) > 0) return;
    this.nag = NAG.again;
    this.late = true;
    this.sign.classList.add('late');
    void this.show.kurt.say(ARKADE.readyWait, { bubble: false });
  }

  private place(c: Cell, i: number, dt: number): void {
    const { p, root, name } = c;
    const r = this.view.frameRect(p.index);
    // (a picture that opens, closes or melts into its neighbour has no name in it)
    const whole = r.w > 860 && r.w < 1060 && r.h > 480;
    const seen = whole && (c.met || this.t >= i * NEXT);
    root.classList.toggle('in', seen);
    if (!seen) {
      c.at = null;
      return;
    }
    if (!c.met) this.meet(c);
    const tall = r.h > 800;
    root.classList.toggle('tall', tall);
    // two who share a picture have both their names in it
    const pair = this.view.join[p.team] > 0.5 ? this.cells.filter((x) => x.p.team === p.team) : [c];
    const look = `${this.layer.dataset.style ?? ''}|${pair.length}`;
    if (look !== c.look) {
      c.look = look;
      name.firstElementChild!.textContent = pair.map((x) => x.p.name).join(' & ');
      c.wide = name.offsetWidth;
      // (right in its new place: a longer one would slide in from outside the picture)
      c.at = null;
    }
    const to = this.spot(c, r, tall);
    const at = (c.at ??= { ...to });
    const k = 1 - Math.exp(-dt * (this.stage === 'count' ? 11 : 7));
    at.x += (to.x - at.x) * k;
    at.y += (to.y - at.y) * k;
    at.k += (to.k - at.k) * k;
    // (the page only changes when it must)
    const box = `--team:${p.color};--mid:${this.middle(r.h, tall).toFixed(0)}px;transform:translate(${r.x.toFixed(1)}px,${r.y.toFixed(1)}px);width:${r.w.toFixed(1)}px;height:${r.h.toFixed(1)}px`;
    if (box !== c.box) root.style.cssText = c.box = box;
    const spot = `translate(${at.x.toFixed(1)}px, ${at.y.toFixed(1)}px) translate(-50%, -50%) scale(${at.k.toFixed(3)})`;
    if (spot !== c.spot) name.style.transform = c.spot = spot;
  }

  /** The first time a picture is seen: the controller in its owner's hands says hello. */
  private meet(c: Cell): void {
    c.met = true;
    if (!c.ready) this.sign.classList.add('on');
    this.show.audio.play('pop', { vol: 0.7, pitch: 0.8 + this.cells.indexOf(c) * 0.13 });
    if (!c.p.bot) this.show.input.rumble(c.p.team, 0.25, 0.5, 130, c.p.slot);
  }

  /** How far down in the picture the name lies while it asks. */
  private middle(h: number, tall: boolean): number {
    return h * (tall ? 0.735 : 0.64);
  }

  /** Where a name belongs, and how big it is there. */
  private spot(c: Cell, r: { x: number; y: number; w: number; h: number }, tall: boolean): { x: number; y: number; k: number } {
    const big = tall ? 1.2 : 1;
    if (this.stage === 'ask') return { x: r.w / 2, y: this.middle(r.h, tall), k: Math.min(big, (r.w - 150) / c.wide) };
    if (this.stage === 'play') {
      const k = Math.min(TAG.k, TAG.wide / c.wide);
      const x = TAG.x + (c.wide * k) / 2;
      return { x: c.p.index % 2 ? r.w - x : x, y: TAG.y + (TALL * k) / 2, k };
    }
    // over the head – as soon as the camera has backed off so far that there's room for it up there
    const k = Math.min(0.58 * big, 560 / c.wide);
    const s = this.view.project(this.o.over(c.p, v0), v1, c.p.index);
    const [half, side] = [(TALL * k) / 2, (c.wide * k) / 2 + 24];
    const y = s.y - r.y - half - ARROW * k;
    c.up ||= s.visible && y > half - 20;
    c.root.classList.toggle('up', c.up);
    return c.up ? { x: clamp(s.x - r.x, side, r.w - side), y: clamp(y, half + 8, r.h * 0.7), k } : { x: r.w / 2, y: this.middle(r.h, tall), k };
  }
}
