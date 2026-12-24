import { NYTAAR_TEKST as T } from '../content/nytaar.ts';
import { newYear } from '../engine/newyear.ts';
import type { Show } from '../engine/show.ts';
import { el, esc } from '../engine/util.ts';
import '../styles/alarm.css';

// ─────────────────────────────────────────────────────────────────────────────
//  THE ALARM. A quiz with this many games in it never ends when one thinks it
//  will, and midnight waits for nobody. So on New Year's Eve something keeps an
//  eye on the clock, whatever is going on:
//
//    10 minutes   only the host is told, on the phone
//     3 minutes   a sign on the TV: N goes to the countdown
//     90 seconds  the show goes there by itself (Esc = no, we're staying)
//
//  Afterwards "next" takes them back to where they were. And whoever insists on
//  finishing the game gets the last ten seconds on top of it.
// ─────────────────────────────────────────────────────────────────────────────

const TELL = 600;
const SIGN = 180;
/** It goes there by itself with so many seconds left … */
const GO = 90;
/** … and says so this long before. */
const NOTICE = 20;

const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s) % 60).padStart(2, '0')}`;

export class Alarm {
  private sign: HTMLElement | null = null;
  private digits: HTMLElement | null = null;
  private shown = '';
  private told = false;
  private rung = false;
  /** The host doesn't want to go. */
  private staying = false;
  private was = Infinity;

  constructor(private readonly show: Show) {}

  /** Where the countdown is in the running order (−1 = there isn't one). */
  private get target(): number {
    return this.show.scenes.findIndex((s) => s.id === 'midnight');
  }
  /** Is it any of our business right now? */
  private get due(): number | null {
    if (document.body.dataset.boot || newYear.rehearsal || !this.show.current) return null;
    const d = new Date();
    if (d.getMonth() !== 11 || d.getDate() !== 31) {
      // (a clock that's a little behind the bells is already in January when it's twelve)
      if (d.getMonth() !== 0 || d.getDate() !== 1 || newYear.left < -8) return null;
    }
    if (this.target < 0) return null;
    // (the countdown counts for itself – unless the graphics card has given up right now: then the numbers come from here)
    if (this.show.index === this.target && !(this.show.faint.still && newYear.left < 11)) return null;
    return newYear.left;
  }

  /** For the phone: how long there is, and when the show goes there by itself. */
  info(): { left: number; jump: number | null } | null {
    const left = this.due;
    if (left === null || left > TELL || left < 0) return null;
    return { left: Math.ceil(left), jump: this.staying || left > GO + NOTICE ? null : Math.max(0, Math.ceil(left - GO)) };
  }

  /** Off we go. */
  go(): void {
    const { show } = this;
    // (whoever has seen the whole show needn't go back to anything)
    if (!show.state.get('credits.done', false)) show.state.set('midnight.back', show.index);
    this.clear();
    show.closePanel();
    show.goto(this.target);
  }
  stay(): void {
    this.staying = true;
  }

  onKey(e: KeyboardEvent): boolean {
    if (!this.sign || e.repeat) return false;
    if (e.code === 'KeyN') this.go();
    else if (e.code === 'Escape' && !this.staying) this.stay();
    else return false;
    return true;
  }

  update(): void {
    const left = this.due;
    if (left === null) return this.clear();
    const { show } = this;
    if (left > TELL) this.told = this.rung = this.staying = false;
    if (left <= TELL && left > SIGN && !this.told) {
      this.told = true;
      show.hud.whisper(T.alarm10, 12000);
    }
    if (left > SIGN) return this.clear();
    if (left <= 10.99) return this.count(left);
    if (!this.staying && left <= GO && !show.changing) return this.go();
    this.sign ??= this.make();
    const jump = this.staying || left > GO + NOTICE ? null : Math.ceil(left - GO);
    const html = `<i>🕛</i><b>${mmss(Math.ceil(left))}</b><span>${esc(jump === null ? T.alarmSoon : T.alarmGo.replace('{N}', String(jump)))}</span><small><kbd>N</kbd>${esc(T.alarmNow)}${jump === null ? '' : `<kbd>Esc</kbd>${esc(T.alarmStay)}`}</small>`;
    if (html === this.shown) return;
    this.shown = html;
    this.sign.innerHTML = html;
    this.sign.classList.toggle('now', jump !== null);
    if (!this.rung) {
      this.rung = true;
      show.audio.play('bell', { vol: 0.7 });
    }
    if (jump === NOTICE) show.audio.play('bell', { vol: 0.9 });
    else if (jump !== null && jump <= 3) show.audio.play('tick', { vol: 0.6 });
  }

  /** They stayed: then the numbers come to them. */
  private count(left: number): void {
    this.sign?.remove();
    this.sign = null;
    this.shown = '';
    this.digits ??= this.show.stage.hostLayer.appendChild(el('div', 'alarm-count'));
    const n = left > 0 ? Math.ceil(left) : 0;
    const text = left < -5 || n > 10 ? '' : n ? String(n) : T.happy;
    if (this.digits.textContent === text) return;
    this.digits.innerHTML = text ? `<b class="${n ? '' : 'word'}">${esc(text)}</b>` : '';
    const { audio, stage } = this.show;
    if (n) audio.play('beep', { vol: 0.9, pitch: n <= 3 ? 1.5 : 1 });
    else if (text && this.was > 0) {
      audio.play('cheer');
      audio.play('boom', { vol: 0.8 });
      for (let i = 0; i < 6; i++) audio.play('bell', { vol: 0.7, pitch: 0.749, delay: i * 1.25 });
      for (const x of [300, 960, 1620]) stage.fx.confetti(x, 260, 200);
    }
    this.was = left;
  }

  private make(): HTMLElement {
    return this.show.stage.hostLayer.appendChild(el('div', 'alarm'));
  }
  private clear(): void {
    this.sign?.remove();
    this.digits?.remove();
    this.sign = this.digits = null;
    this.shown = '';
    this.was = Infinity;
  }
}
