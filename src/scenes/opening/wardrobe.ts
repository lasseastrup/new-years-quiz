import { CONFIG, type TeamId } from '../../config.ts';
import { HOLD } from '../../content/holdene.ts';
import { BTN_COLORS, type PadEvent, type Slot } from '../../engine/input.ts';
import { allMembers } from '../../engine/state.ts';
import { el, esc } from '../../engine/util.ts';
import { OPTIONS, PARTS, choice, surpriseLook, withChoice, type Look } from '../../figures/looks.ts';
import type { Actor } from './actor.ts';
import { HIGH, type Podium } from './podium.ts';
import type { Room } from './room.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Hvordan vil du se ud?" Up to four at a time stand on podiums, and each has
//  a box with three things to choose: a hat, some clothes and a colour. The
//  stick changes it, A goes on to the next one, and B is a surprise. When the
//  last one is ready, the show goes on.
// ─────────────────────────────────────────────────────────────────────────────

/** One of the (up to four) who are choosing right now. */
export interface Seat {
  team: TeamId;
  /** Who steers it: both of the team's players when there is only one figure left. */
  slots: Slot[];
  who: Actor;
  look: Look;
  /** Which of PARTS is being chosen. */
  row: number;
  state: 'wait' | 'edit' | 'done';
  x: number;
  podium: Podium;
  panel: HTMLElement;
  /** Seconds since anything was pressed, and since the stick was pushed to the side. */
  idle: number;
  held: number;
  /** For the test robots. */
  bot: number;
}

/** Kurt has something to say about some of the choices. */
type Remark = 'bae' | 'raket' | 'kransekage' | 'ens' | 'dino' | 'glimmer' | 'tilfaeldig';

export class Wardrobe {
  seats: Seat[] = [];
  /** They are choosing. */
  busy = false;
  private since = 0;
  private nagged = false;
  private doneFor = 0;
  private readonly told = new Set<Remark>();
  private cool = 0;

  constructor(
    private readonly r: Room,
    /** Where on the screen (in px) the box belongs for somebody who stands at x. */
    private readonly px: (x: number) => number,
    /** Something happens at x: everybody looks that way. */
    private readonly over: (x: number) => void,
  ) {}

  add(who: Actor, x: number, slots: Slot[], podium: Podium): void {
    const { team } = who;
    const panel = el('div', 'mk');
    panel.style.setProperty('--team', CONFIG.teams[team].color);
    panel.style.left = `${this.px(x).toFixed(0)}px`;
    this.r.layer.appendChild(panel);
    const seat: Seat = { team, slots, who, look: { ...this.r.show.state.look(team, who.index) }, row: 0, state: 'wait', x, podium, panel, idle: 0, held: 0, bot: 0.6 + Math.random() };
    who.onSwap = () => this.r.confetti(x, HIGH + 2.6, 1.8, 7);
    this.seats.push(seat);
    this.draw(seat);
    window.setTimeout(() => panel.classList.add('in'), 40 + this.seats.length * 90);
  }

  start(): void {
    this.busy = true;
    this.since = 0;
    this.doneFor = 0;
    this.nagged = false;
  }

  /** Everybody is as they are now. */
  stop(): void {
    this.busy = false;
    for (const s of this.seats) {
      if (s.state !== 'done') this.ready(s, true);
      this.r.show.state.setLook(s.team, s.who.index, s.look);
    }
  }

  /** The boxes go away again. */
  clear(): void {
    for (const s of this.seats) {
      const { panel } = s;
      panel.classList.remove('in');
      window.setTimeout(() => panel.remove(), 600);
      s.who.onSwap = null;
    }
    this.seats = [];
  }

  // ───────────────────────────── the box ─────────────────────────────

  private button(s: Seat, btn: 'A' | 'B'): string {
    const { input } = this.r.show;
    // one figure and two halves of a controller: either button will do
    const all = [...new Set(s.slots.map((k) => input.label(s.team, btn, k)))];
    if (s.slots.length === 2 && input.padsOf(s.team).length !== 1) all.length = 1;
    return all.map((l) => `<span class="btn-dot ${l.length > 1 ? 'sq' : ''}" style="--c:${BTN_COLORS[btn]}">${esc(l)}</span>`).join('');
  }

  private draw(s: Seat, slide: -1 | 0 | 1 = 0): void {
    const p = s.panel;
    p.dataset.state = s.state;
    const name = `<div class="mk-name">${esc(s.who.name)}</div>`;
    if (s.state === 'wait') {
      const { input } = this.r.show;
      const where = input.shared(s.team) && s.slots.length === 1 ? `<small>Du har ${s.slots[0] === 0 ? 'venstre' : 'højre'} side af controlleren</small>` : '';
      p.innerHTML = `${name}<div class="mk-wait"><span>Er du klar?</span><span>Tryk på ${this.button(s, 'A')}</span>${where}</div>`;
      return;
    }
    if (s.state === 'done') {
      p.innerHTML = `${name}<div class="mk-ok">KLAR!</div><small>Skub pinden, hvis du fortryder</small>`;
      return;
    }
    const part = PARTS[s.row];
    const list = OPTIONS[part.id];
    const now = choice(s.look, part.id);
    const items: string[] = [];
    for (let d = -2; d <= 2; d++) {
      const o = list[(now + d + list.length) % list.length];
      items.push(`<span class="d${Math.abs(d)}">${o.color ? `<b style="background:${o.color}"></b>` : esc(o.emoji ?? '')}</span>`);
    }
    p.innerHTML = `${name}
      <div class="mk-steps">${PARTS.map((q, i) => `<i class="${i === s.row ? 'on' : i < s.row ? 'was' : ''}">${esc(q.name)}</i>`).join('')}</div>
      <div class="mk-belt"><em>◀</em><div class="${slide ? (slide > 0 ? 'go-r' : 'go-l') : ''}">${items.join('')}</div><em>▶</em></div>
      <div class="mk-val">${esc(list[now].name) || '&nbsp;'}</div>
      <div class="mk-keys${this.button(s, 'A').includes('sq') ? ' long' : ''}"><span>${this.button(s, 'A')} ${s.row === PARTS.length - 1 ? 'Færdig!' : 'Videre'}</span><span>${this.button(s, 'B')} Overrask mig</span></div>`;
  }

  // ───────────────────────────── the buttons ─────────────────────────────

  press(e: PadEvent): void {
    const s = this.seats.find((x) => x.team === e.team && x.slots.includes(e.slot));
    if (s) this.steer(s, e.btn, e.slot);
  }

  private steer(s: Seat, btn: PadEvent['btn'], slot: Slot = s.slots[0]): void {
    const { audio, input, state } = this.r.show;
    s.idle = 0;
    if (s.state === 'wait') {
      if (btn !== 'A' && btn !== 'B') return;
      s.state = 'edit';
      s.who.hop(7);
      s.who.fig.mood('happy', 1);
      audio.play('join', { pitch: 0.85 + this.seats.indexOf(s) * 0.12 });
      input.rumble(s.team, 0.5, 0.5, 160, slot);
      this.draw(s);
      return;
    }
    if (s.state === 'done') {
      if (btn === 'A') {
        s.who.hop(6);
        audio.play('pop', { pitch: 0.9 + Math.random() * 0.5, vol: 0.5 });
        return;
      }
      s.state = 'edit';
      s.row = btn === 'UP' || btn === 'LEFT' ? PARTS.length - 1 : 0;
      s.who.fig.play('idle');
      this.draw(s);
      audio.play('click');
      return;
    }
    switch (btn) {
      case 'LEFT':
      case 'RIGHT':
        this.change(s, btn === 'LEFT' ? -1 : 1);
        break;
      case 'UP':
      case 'DOWN': {
        const to = s.row + (btn === 'UP' ? -1 : 1);
        if (to < 0) return;
        if (to >= PARTS.length) this.ready(s);
        else {
          s.row = to;
          audio.play('click', { pitch: 0.9 + to * 0.1 });
          this.draw(s);
        }
        break;
      }
      case 'A':
        state.setLook(s.team, s.who.index, s.look);
        if (s.row < PARTS.length - 1) {
          s.row++;
          s.who.hop(4);
          audio.play('pop', { pitch: 0.9 + s.row * 0.16, vol: 0.8 });
          this.draw(s);
        } else this.ready(s);
        break;
      case 'B':
        s.look = surpriseLook(s.look);
        s.who.wear(s.look);
        s.who.twirl();
        audio.play('sparkle');
        this.draw(s, 1);
        this.over(s.x);
        this.remark('tilfaeldig', 0.5);
        break;
    }
  }

  private change(s: Seat, dir: -1 | 1): void {
    const { audio, input } = this.r.show;
    const part = PARTS[s.row].id;
    const n = OPTIONS[part].length;
    s.look = withChoice(s.look, part, (choice(s.look, part) + dir + n) % n);
    s.who.wear(s.look);
    audio.play('swoosh-up', { pitch: 1.5 + Math.random() * 0.3, vol: 0.32 });
    audio.play('pop', { pitch: 1 + Math.random() * 0.3, vol: 0.45, delay: 0.09 });
    input.rumble(s.team, 0.12, 0.2, 40, s.slots[0]);
    this.draw(s, dir);
    this.over(s.x);
    const l = s.look;
    if (part === 'hat' && (l.hat === 'bae' || l.hat === 'raket' || l.hat === 'kransekage')) this.remark(l.hat);
    else if (part === 'hat' && l.hat !== 'none' && this.hatTwin(s)) this.remark('ens');
    else if (part === 'outfit' && (l.outfit === 'dino' || l.outfit === 'glimmer')) this.remark(l.outfit);
  }

  /** Is somebody else wearing the same hat? */
  private hatTwin(s: Seat): boolean {
    return allMembers().some((m) => {
      if (m.team === s.team && m.index === s.who.index) return false;
      const other = this.seats.find((x) => x.team === m.team && x.who.index === m.index);
      return (other?.look ?? this.r.show.state.look(m.team, m.index)).hat === s.look.hat;
    });
  }

  /** A little comment from Kurt – each of them only once, and never on top of something else. */
  private remark(what: Remark, after = 0.35): void {
    const { kurt } = this.r.show;
    if (this.told.has(what) || this.cool > 0 || kurt.speaking) return;
    this.told.add(what);
    this.cool = 7;
    window.setTimeout(() => {
      if (this.busy && !kurt.speaking) void kurt.say(HOLD[what], { bubble: false });
    }, after * 1000);
  }

  private ready(s: Seat, quiet = false): void {
    const { audio, input, state } = this.r.show;
    s.state = 'done';
    state.setLook(s.team, s.who.index, s.look);
    this.draw(s);
    s.who.fig.play(s.team === 'kids' ? 'cheer' : 'flex');
    if (quiet) return;
    s.who.hop(8);
    s.who.twirl(2);
    s.podium.hurray();
    audio.play('correct', { vol: 0.7, pitch: 0.9 + this.seats.indexOf(s) * 0.08 });
    input.rumble(s.team, 0.6, 0.6, 220, s.slots.length === 1 ? s.slots[0] : undefined);
    this.r.confetti(s.x, HIGH + 3.4, 1.6, 30);
    this.over(s.x);
  }

  // ───────────────────────────── every frame ─────────────────────────────

  update(dt: number): void {
    if (!this.busy) return;
    const { input, kurt } = this.r.show;
    this.cool = Math.max(0, this.cool - dt);
    const left = this.seats.filter((s) => s.state !== 'done').length;
    for (const s of this.seats) {
      s.idle += dt;
      // holding the stick runs through the list
      if (s.state === 'edit' && !this.r.bots) {
        const x = s.slots.map((k) => input.stick(s.team, k).x).sort((a, b) => Math.abs(b) - Math.abs(a))[0];
        if (Math.abs(x) > 0.6) {
          s.held += dt;
          if (s.held > 0.62) {
            s.held -= 0.16;
            s.idle = 0;
            this.change(s, x > 0 ? 1 : -1);
          }
        } else s.held = 0;
      }
      if (this.r.bots && s.state !== 'done') {
        s.bot -= dt;
        if (s.bot <= 0) {
          s.bot = 0.24 + Math.random() * 0.3;
          this.steer(s, s.state === 'wait' || Math.random() < 0.35 ? 'A' : Math.random() < 0.15 ? 'B' : 'RIGHT');
        }
      }
      // someone has gone to the loo, and everybody else is waiting
      if (s.state !== 'done' && left === 1 && this.seats.length > 1 && s.idle > 45) this.ready(s);
    }
    this.since += dt;
    if (!this.nagged && this.since > 60 && left > 0 && !kurt.speaking) {
      this.nagged = true;
      void kurt.say(HOLD.rykker, { bubble: false });
    }
    // a moment to admire the last one
    this.doneFor = left === 0 ? this.doneFor + dt : 0;
    if (this.doneFor > 1.3 && !kurt.speaking) this.r.finished();
  }
}
