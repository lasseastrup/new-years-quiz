import { CONFIG, type TeamId } from '../../config.ts';
import { HOLD_TEKST } from '../../content/holdene.ts';
import { BTN_COLORS, type PadEvent } from '../../engine/input.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { el, esc } from '../../engine/util.ts';
import { Gamepad, type PadShape } from './gamepad.ts';
import { side, type Room } from './room.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Who has which controller? Every controller in the room floats in the air as
//  a big one. Push the stick towards your own team, and it flies over there;
//  press A, and it's ready. When both teams have one, and nobody has touched
//  anything for a moment, the show goes on.
// ─────────────────────────────────────────────────────────────────────────────

export class PadCorner {
  readonly pads: Gamepad[] = [];
  private readonly keys = new Set<TeamId>();
  private box: HTMLElement | null = null;
  private quiet = 0;
  /** The question is being asked right now. */
  asking = false;

  constructor(
    private readonly r: Room,
    /** A controller has just come flying to that team. */
    private readonly welcome: (t: TeamId, speed: number) => void,
  ) {}

  start(): void {
    const { input } = this.r.show;
    input.autoBind = false;
    // a controller the browser doesn't know shows us which button is A: the one they press for their own team
    // (two may share it, and the one on the left has said hello with a shoulder button: then we still don't know)
    input.asking = (pad) => !!input.teamOfPad(pad) && this.pads.some((p) => p.pad === pad && !p.gone && (!p.ready || !input.knows(pad)));
    this.box = el('div', 'tm-pads');
    this.r.layer.appendChild(this.box);
    this.text = '';
    this.quiet = 0;
    this.asking = true;
    this.update(0);
  }

  /** Everybody has one. */
  stop(): void {
    const { input } = this.r.show;
    this.asking = false;
    input.autoBind = true;
    input.asking = null;
    input.shaken = false;
    for (const p of this.pads) p.jump();
  }

  /** Up under the ceiling with them. */
  away(): void {
    for (const p of this.pads) p.gone = true;
    const { box } = this;
    this.box = null;
    box?.classList.add('out');
    window.setTimeout(() => box?.remove(), 700);
  }

  update(dt: number): void {
    const { show } = this.r;
    const here = show.input.connected();
    if (this.asking) {
      this.quiet += dt;
      for (const gp of here) this.floating(gp.index);
      for (const p of this.pads) if (p.pad >= 0 && !here.some((gp) => gp.index === p.pad)) p.gone = true;
      this.hang();
      this.draw();
      const mine = this.pads.filter((p) => p.team && !p.gone);
      const ready = mine.length > 0 && mine.every((p) => p.ready);
      const both = TEAM_IDS.every((t) => mine.some((p) => p.team === t));
      // two teams with a controller each: on we go. Just one controller in the house: give it a while
      if (this.r.bots ? this.quiet > 2 : ready && this.quiet > (both ? 1.6 : 9)) this.r.finished();
    }
    for (const p of this.pads) p.update(dt, here.find((g) => g.index === p.pad));
    for (const p of this.pads.filter((x) => x.away)) {
      p.dispose();
      this.pads.splice(this.pads.indexOf(p), 1);
    }
  }

  /** Where they hang: in the middle until they belong to somebody. */
  private hang(): void {
    for (const p of this.pads) if (p.pad >= 0) p.team = this.r.show.input.teamOfPad(p.pad);
    const of = (t: TeamId | null) => this.pads.filter((p) => p.team === t && !p.gone);
    for (const t of TEAM_IDS) of(t).forEach((p, i, all) => p.to.set(side(t) * 6.7 + (i - (all.length - 1) / 2) * 4.7, 5.5));
    of(null).forEach((p, i, all) => p.to.set((i - (all.length - 1) / 2) * 3, all.length > 2 ? 3.4 - (i % 2) * 1.9 : 2.6));
  }

  /** The one that floats there for a controller. A new one drops in. */
  private floating(pad: number): Gamepad | null {
    const { input, audio } = this.r.show;
    const old = this.pads.find((p) => p.pad === pad && !p.gone);
    const gp = input.connected().find((g) => g.index === pad);
    if (old || !gp) return old ?? null;
    audio.play('pop', { pitch: 1.2 });
    return this.add(pad, pad >= 100 ? 'phone' : input.kindOf(gp));
  }

  private add(pad: number, kind: PadShape, team: TeamId | null = null): Gamepad {
    const p = new Gamepad(pad, kind, this.pads.length);
    p.team = team;
    this.pads.push(p);
    this.r.view.scene.add(p.root);
    return p;
  }

  press(e: PadEvent): void {
    const { input, audio } = this.r.show;
    if (e.pad < 0) {
      // the keyboard: a team's keys count as a controller when they are used
      if (!e.team || e.btn !== 'A' || this.keys.has(e.team)) return;
      this.keys.add(e.team);
      this.add(-1, 'keyboard', e.team).ready = true;
      this.quiet = 0;
      audio.play('join', { pitch: e.team === 'kids' ? 1.1 : 0.85 });
      return;
    }
    // (the very first thing somebody does with it can be to push it over to their team)
    const p = this.floating(e.pad);
    if (!p) return;
    this.listenForCopies(e);
    this.quiet = 0;
    if (e.btn === 'LEFT' || e.btn === 'RIGHT') {
      const to: TeamId = e.btn === 'LEFT' ? 'kids' : 'adults';
      if (input.teamOfPad(e.pad) === to) return;
      p.ready = false;
      if (input.padsOf(to).length >= 2) {
        p.refuse(side(to));
        audio.play('wrong', { vol: 0.5 });
        return;
      }
      input.bind(e.pad, to);
      this.welcome(to, side(to));
      audio.play('whoosh', { pitch: to === 'kids' ? 1.3 : 1, vol: 0.7 });
      input.rumble(to, 0.3, 0.3, 90);
    } else if (e.btn === 'A') {
      const t = input.teamOfPad(e.pad);
      p.jump();
      if (!t) {
        audio.play('error', { vol: 0.4 });
        return;
      }
      if (!p.ready) {
        p.ready = true;
        audio.play('join', { pitch: (t === 'kids' ? 1.1 : 0.85) + this.pads.indexOf(p) * 0.06 });
        input.rumble(t, 0.8, 0.8, 260);
        this.r.confetti(p.to.x, p.to.y, 3, 26);
      } else audio.play('click', { pitch: 0.8 + Math.random() * 0.8 });
    } else p.jump();
  }

  /** The last press, whether another controller did the same at once, and how many times in a row that has happened. */
  private readonly echo = { btn: '', pad: -1, at: 0, heard: true, n: 0, kinds: new Set<string>(), twin: new Map<number, number>(), told: false };
  /**
   * Two controllers that do exactly the same every time are one controller, and a
   * program that makes a copy of it. When two children hammer on A, they often hit
   * it at the same time too. But a copy does it with the stick as well as with the
   * buttons, and it always copies the same one.
   */
  private listenForCopies(e: PadEvent): void {
    const o = this.echo;
    const now = performance.now();
    const again = () => {
      o.n = 0;
      o.kinds.clear();
      o.twin.clear();
    };
    if (!o.heard && o.btn === e.btn && o.pad !== e.pad && now - o.at < 40) {
      o.heard = true;
      if ((o.twin.get(o.pad) ?? e.pad) !== e.pad || (o.twin.get(e.pad) ?? o.pad) !== o.pad) again();
      o.twin.set(o.pad, e.pad).set(e.pad, o.pad);
      o.kinds.add(e.btn);
      if (++o.n >= 3 && o.kinds.size > 1 && !o.told) {
        o.told = true;
        this.r.show.hud.toast(HOLD_TEKST.kopi, 12000, 'kopi');
      }
      return;
    }
    if (!o.heard) again();
    Object.assign(o, { btn: e.btn, pad: e.pad, at: now, heard: false });
  }

  private text = '';
  private draw(): void {
    const { input } = this.r.show;
    const html = TEAM_IDS.map((t) => {
      const list = this.pads.filter((p) => p.team === t && !p.gone);
      const n = list.length;
      const name = n && list[0].pad >= 100 ? 'telefon' : 'controller';
      const dot = (b: 'A' | 'B', slot: 0 | 1) => `<span class="btn-dot" style="--c:${BTN_COLORS[b]}">${esc(input.label(t, b, slot))}</span>`;
      let text = '<b class="no">Ingen controller endnu</b>';
      if (n === 1 && list[0].pad < 0) text = `<b>I spiller på tastaturet</b><small>${t === 'kids' ? 'W A S D og 1' : 'I J K L og 7'}</small>`;
      else if (n === 1 && CONFIG.teams[t].members.length < 2) text = `<b>1 ${name}, og den er din!</b><small>Pind + ${dot('A', 0)} ${dot('B', 0)}</small>`;
      else if (n === 1)
        text = `<b>1 ${name}: I deler den!</b><div class="tm-halves"><div><u>◀ Venstre side</u>pind + ${dot('A', 0)} ${dot('B', 0)}</div><div><u>Højre side ▶</u>pind + ${dot('A', 1)} ${dot('B', 1)}</div></div>`;
      else if (n > 1) text = `<b>${n} ${name === 'telefon' ? 'telefoner' : 'controllere'}: én hver!</b>`;
      return `<div class="tm-pad ${n && list.every((p) => p.ready) ? 'ok' : ''}" style="--team:${CONFIG.teams[t].color}">${text}</div>`;
    }).join('') + (this.pads.some((p) => !p.gone) ? '' : `<div class="tm-none">${esc(HOLD_TEKST.ingen)}</div>`) + (input.crosses ? `<div class="tm-cross">${this.crossNote()}</div>` : '');
    if (html === this.text || !this.box) return;
    this.text = html;
    this.box.innerHTML = html;
  }

  private crossNote(): string {
    const colour: Record<string, string> = { A: BTN_COLORS.A!, '✕': BTN_COLORS.A!, B: BTN_COLORS.B!, '○': BTN_COLORS.B! };
    return esc(HOLD_TEKST.kryds).replace(/\{(.)\}/g, (_, b: string) => `<span class="btn-dot" style="--c:${colour[b]}">${b}</span>`);
  }

  dispose(): void {
    for (const p of this.pads) p.dispose();
    this.pads.length = 0;
  }
}
