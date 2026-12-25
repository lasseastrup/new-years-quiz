import { GRAFIK } from '../content/kaos.ts';
import type { Show } from '../engine/show.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { el, esc } from '../engine/util.ts';
import { machine } from '../games/arcade/gens.ts';
import type { LookId } from '../remote/protocol.ts';
import '../styles/looks.css';

// ─────────────────────────────────────────────────────────────────────────────
//  THE GRAPHICS. The show begins with everything tonight's computer can do. From
//  the phone the host can let another one draw the picture: from 2008, from 1980,
//  or somebody with a pencil. It stays that way through games and boards until the
//  host chooses something else – or the next part of the show begins, so nobody is
//  stuck in 1980 because a phone has run flat.
// ─────────────────────────────────────────────────────────────────────────────

/** Seconds the sign with the new look's name is there. */
const SIGN = 5.2;
/** In the middle of a game (where somebody may be standing behind it). */
const SIGN_IN_GAME = 3.4;

/** What the pages' own things (text, cards, buttons) look like: 0–1 for red, green and blue, from dark to light. */
type Steps = [r: number[], g: number[], b: number[]];
/** … counted from how light a thing is, or (`own`) from each of its own colours. */
const INKS: Partial<Record<LookId, { steps: Steps; own?: boolean; how?: 'discrete' | 'table' }>> = {
  powerpoint: { steps: [[0.2, 0.36, 0.5, 0.66, 0.95], [0.2, 0.36, 0.5, 0.66, 0.95], [0.2, 0.36, 0.5, 0.66, 0.95]] },
  onebit: { steps: [[0.02, 0.02, 0.9, 0.9], [0.03, 0.03, 1, 1], [0.03, 0.03, 0.92, 0.92]] },
  gameboy: { steps: [[0.06, 0.19, 0.55, 0.66], [0.22, 0.38, 0.67, 0.78], [0.06, 0.19, 0.06, 0.12]] },
  eightbit: { own: true, steps: [[0.05, 0.35, 0.7, 1], [0.05, 0.35, 0.7, 1], [0.1, 0.4, 0.7, 1]] },
  comic: { own: true, steps: [[0.04, 0.3, 0.62, 0.95, 1], [0.04, 0.3, 0.62, 0.95, 1], [0.08, 0.3, 0.6, 0.9, 1]] },
  bricks: { own: true, steps: [[0.08, 0.3, 0.55, 0.8, 0.97], [0.08, 0.3, 0.55, 0.8, 0.97], [0.08, 0.3, 0.55, 0.8, 0.97]] },
  heat: { how: 'table', steps: [[0.02, 0.2, 0.62, 0.95, 1, 1], [0.01, 0.02, 0.08, 0.38, 0.8, 1], [0.12, 0.5, 0.5, 0.1, 0.12, 0.85]] },
};

function filters(): string {
  const one = ([id, ink]: [string, NonNullable<(typeof INKS)[LookId]>]): string => {
    const fn = (c: string, v: number[]) => `<feFunc${c} type="${ink.how ?? 'discrete'}" tableValues="${v.join(' ')}"/>`;
    const grey = ink.own ? '' : '<feColorMatrix type="matrix" values=".3 .59 .11 0 0 .3 .59 .11 0 0 .3 .59 .11 0 0 0 0 0 1 0"/>';
    // (a little larger than the page: on a TV that isn't 16:9 there's something outside it)
    return `<filter id="look-${id}" color-interpolation-filters="sRGB" x="-20%" y="-20%" width="140%" height="140%">${grey}<feComponentTransfer>${fn('R', ink.steps[0])}${fn('G', ink.steps[1])}${fn('B', ink.steps[2])}</feComponentTransfer></filter>`;
  };
  return `<svg class="look-inks" width="0" height="0" aria-hidden="true">${(Object.entries(INKS) as [string, NonNullable<(typeof INKS)[LookId]>][]).map(one).join('')}</svg>`;
}

export class Looks {
  now: LookId = 'ultra';
  private sign: HTMLElement | null = null;
  private signT = 0;

  /** `say`: Kurt pops up and says something (where he isn't in the scene himself). */
  constructor(
    private readonly show: Show,
    private readonly dom: HTMLElement,
    private readonly say: (line: string) => void,
  ) {
    document.body.insertAdjacentHTML('beforeend', filters());
    // (?look=gameboy: begin with it, for tests)
    const first = new URLSearchParams(location.search).get('look');
    if (first && first in GRAFIK) this.now = first as LookId;
  }

  /** How old the loudspeaker is: 0 = as new, 1 = a beeping calculator. */
  get crush(): number {
    return machine(this.now).crush;
  }

  /** The host has chosen on the phone. */
  choose(id: LookId): void {
    if (!(id in GRAFIK) || id === this.now) return;
    this.now = id;
    const { audio, input, state, kurt, current } = this.show;
    audio.play('boot', { vol: 0.5 });
    audio.play('swoosh-up', { vol: 0.7, pitch: 0.8 });
    audio.play(id === 'ultra' ? 'tada' : 'install', { vol: 0.6, delay: 0.9 });
    audio.setAge(this.crush, 1);
    for (const t of TEAM_IDS) input.rumble(t, 0.25, 0.4, 320);
    this.put(false);
    this.show1(id);
    // what he thinks of it, once – if he isn't in the middle of something more important
    if (kurt.speaking || !state.firstTime(`look:${id}`)) return;
    const line = GRAFIK[id].say;
    if (!current?.letKurtSay(line)) this.say(line);
  }

  /** A scene has just begun (a game that has been started from the board, or the board itself). */
  mounted(): void {
    if (this.now === 'ultra') return;
    this.put(true);
    this.show.audio.setAge(this.crush, 0);
  }

  /** The next part of the show: with everything the computer can do. */
  reset(): void {
    this.now = 'ultra';
    this.signT = 0;
    this.put(true);
  }

  /** Give the look to whoever draws the picture right now. */
  private put(atOnce: boolean): void {
    const own = this.show.current?.wear(this.now, atOnce) ?? false;
    // (the stage has to know as well, for what is shown in between)
    this.show.stage.wear(this.now, own || atOnce);
    if (own || this.now === 'ultra') delete document.body.dataset.look;
    else document.body.dataset.look = this.now;
  }

  private show1(id: LookId): void {
    const g = GRAFIK[id];
    this.sign?.remove();
    this.sign = el('div', 'look-sign', `<b>${esc(g.tag)}</b><em>${esc(g.label.toUpperCase())}</em><span>${esc(g.joke)}</span>`);
    // (at the bottom of the boards Kurt is talking, and in the dance the arrows are there)
    this.sign.classList.toggle('high', !this.show.subId || this.show.subId.startsWith('dance'));
    this.dom.appendChild(this.sign);
    this.signT = this.show.subId ? SIGN_IN_GAME : SIGN;
  }

  tick(dt: number): void {
    if (!this.sign || (this.signT -= dt) > 0) return;
    const s = this.sign;
    this.sign = null;
    s.classList.add('out');
    window.setTimeout(() => s.remove(), 500);
  }
}
