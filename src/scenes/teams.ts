import '../styles/teams.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { HOLD, HOLD_TEKST } from '../content/holdene.ts';
import { LINES } from '../content/lines.ts';
import { DEFAULT_INTENSITY } from '../engine/audio.ts';
import { quality } from '../engine/gfx/quality.ts';
import { BTN_COLORS, SLOTS, type PadEvent, type Slot } from '../engine/input.ts';
import { Scene } from '../engine/scene.ts';
import { TEAM_IDS, allMembers, type Member } from '../engine/state.ts';
import { clamp, ease, el, esc, type Ease } from '../engine/util.ts';
import type { Emote } from '../figures/figure.ts';
import { OPTIONS, PARTS, choice, randomLook, withChoice, type Look } from '../figures/looks.ts';
import { ArcadeView } from '../games/arcade/view.ts';
import { Particles } from '../games/race/fx.ts';
import { AirPump, Doll, Gramophone, Hose, PaperPad, Sign, cutLetters, type PadLook } from './paper.ts';
import { savePhoto, takePhoto, wakeKurt } from './photo.ts';
import { Theatre } from './theatre.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Mød holdene": Kurt's paper theatre. The family pops up as flat paper dolls.
//  Everybody finds a controller, chooses what they want to look like, and then
//  they all pump like mad until the figures are round. At the end: a team photo,
//  which comes back at the prize-giving.
//
//  Whatever the players have to do ends by itself when they're done, or when
//  the host presses "next". How far we got is saved, so a reload goes on from
//  the same place.
// ─────────────────────────────────────────────────────────────────────────────

interface Shot {
  pos: THREE.Vector3;
  look: THREE.Vector3;
  fov: number;
}
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const shot = (pos: THREE.Vector3, look: THREE.Vector3, fov: number): Shot => ({ pos, look, fov });
const CLOSED = shot(V(0, 4.5, 27), V(0, 4.3, 0), 23);
const ALL = shot(V(0, 4.3, 34), V(0, 3.9, 0), 24);
/** The family in a row, with room for their names above Kurt's speech bubble. */
const ROW = shot(V(0, 3.9, 34), V(0, 3.0, 0), 24);
const side = (t: TeamId) => (t === 'kids' ? -1 : 1);

/** One of the (up to four) who are making their figure right now. */
interface Seat {
  team: TeamId;
  /** Who steers it: both of the team's players when there is only one figure left. */
  slots: Slot[];
  member: Member;
  doll: Doll;
  look: Look;
  /** Which of PARTS is being chosen. */
  row: number;
  state: 'wait' | 'edit' | 'done';
  x: number;
  panel: HTMLElement;
  podium: THREE.Object3D;
  /** Seconds since anything was pressed, and since the stick was pushed to the side. */
  idle: number;
  held: number;
  /** For the test robots. */
  bot: number;
}

/** A team at the pump. */
interface Crew {
  team: TeamId;
  dolls: Doll[];
  hoses: Hose[];
  pump: AirPump;
  /** Air on its way or already there, for each figure. */
  sent: number[];
  done: boolean;
  quiet: number;
  mash: HTMLElement;
}

const PODIUM = 1.9;
const POSES: Emote[] = ['star', 'flex', 'cheer', 'dab', 'wave', 'shock', 'point', 'laugh', 'arms', 'jump', 'disco', 'clap'];
const CONFETTI = ['#ffd23f', '#ff4d8d', '#3ddcff', '#7bd23f', '#ff8a1f', '#a66bff', '#ffffff'];
const tmp = new THREE.Vector3();

export class TeamsScene extends Scene {
  level = 1;
  mode = 'game' as const;
  showScores = false;

  private view!: ArcadeView;
  private stage3d!: Theatre;
  private bits!: Particles;
  private music!: Gramophone;
  private readonly dolls: Doll[] = [];
  private readonly signs = {} as Record<TeamId, Sign>;
  private layer!: HTMLElement;
  private title: HTMLElement | null = null;
  private tags: { doll: Doll; box: HTMLElement }[] = [];
  private readonly bots = new URLSearchParams(location.search).has('bots');

  /** What the players are doing. The gate opens when they have done it. */
  private doing: 'nothing' | 'pads' | 'make' | 'pump' | 'pose' | 'over' = 'nothing';
  private gate: (() => void) | null = null;
  private since = 0;

  private pads: PaperPad[] = [];
  private keys = new Set<TeamId>();
  private padBox: HTMLElement | null = null;
  private padsQuiet = 0;
  private seats: Seat[] = [];
  private nagged = false;
  private readonly told = new Set<string>();
  private remarkCool = 0;
  private crews: Crew[] = [];

  private from: Shot = CLOSED;
  private to: Shot = CLOSED;
  private camT = 1;
  private camSecs = 1;
  private camEase: Ease = ease.inOutCubic;
  private sway = 1;

  // ═════════════════════════════ setting the stage ═════════════════════════════

  enter(): void {
    const { stage: st, audio, input, kurt, state } = this.show;
    this.view = new ArcadeView(st.renderer);
    this.view.cam.near = 1.5;
    this.view.cam.far = 90;
    st.view = this.view;
    const scene = this.view.scene;
    this.stage3d = new Theatre(this.view, st.renderer);
    this.bits = new Particles(1500, 'confetti', 1, 70);
    scene.add(this.bits.points);
    this.view.beforeRender = (cam) => this.bits.setScale(this.view.pixelHeight, cam.fov);
    this.music = new Gramophone(this.stage3d);
    this.music.root.position.set(0, 0, -3.2);
    this.music.root.scale.setScalar(1.15);
    scene.add(this.music.root);
    for (const t of TEAM_IDS) {
      const s = (this.signs[t] = new Sign(this.stage3d, CONFIG.teams[t].name.toUpperCase(), CONFIG.teams[t].color));
      s.x = side(t) * 6.4;
      scene.add(s.root);
    }
    for (const m of allMembers()) {
      const d = new Doll(this.stage3d, m.team, m.index, m.name, state.look(m.team, m.index));
      this.dolls.push(d);
      scene.add(d.root);
    }
    this.layer = this.html('tm');
    this.cut(CLOSED);
    kurt.setLook('svg');
    wakeKurt();
    input.perTeam = 2;
    // the only music there is: a gramophone from the attic
    audio.setMusic('lounge', 0.6);
    audio.setAge(0.42, 0);
    audio.setIntensity(0.35, 0);
    void this.run(async () => {
      await st.prepare(scene, this.view.cam);
      await this.play();
    });
  }

  private async play(): Promise<void> {
    const { state } = this.show;
    const rounds = Math.max(1, ...TEAM_IDS.map((t) => Math.ceil(CONFIG.teams[t].members.length / 2)));
    const last = 2 + rounds;
    let step = state.get<number>('teams.step', 0);
    if (step > last) step = 0;
    const done = () => state.set('teams.step', ++step);
    if (step === 0) {
      await this.welcome();
      done();
    } else {
      this.stage3d.open = 1;
      this.cut(ALL);
    }
    if (step === 1) {
      await this.findPads();
      done();
    }
    while (step < last) {
      await this.makeFigures(step - 2, rounds);
      done();
    }
    await this.pumpUp();
    await this.photograph();
    state.set('teams.step', 0);
    this.doing = 'over';
  }

  private async welcome(): Promise<void> {
    const { audio } = this.show;
    await this.wait(0.3);
    await this.say(LINES.update1Done);
    await this.say(HOLD.velkommen);
    audio.play('drumroll', { vol: 0.5 });
    this.show.kurt.hide();
    this.move(ROW, 2.6);
    void this.tl.tween(2.1, (v) => (this.stage3d.open = v), ease.linear, 0.3);
    await this.wait(1.2);
    this.setTitle(HOLD_TEKST.titel);
    audio.play('tada');
    await this.wait(2.6);
    this.setTitle(null);
    for (const t of TEAM_IDS) {
      this.signs[t].y = 6.9;
      audio.play('whoosh', { pitch: t === 'kids' ? 1.2 : 0.9, vol: 0.6 });
      await this.wait(0.25);
    }
    await this.say(LINES.teams1);
    await this.say(LINES.teams2);
    for (const t of TEAM_IDS) {
      this.move(shot(V(side(t) * 5.0, 3.2, 27), V(side(t) * 6.4, 2.3, 0), 25), 1.1);
      const talk = this.show.kurt.say(t === 'kids' ? LINES.teamsKids : LINES.teamsAdults);
      await this.wait(0.45);
      await this.popUp(this.of(t), this.spread(this.of(t).length, side(t) * 2.6, side(t) * 10.6));
      await talk;
      this.confetti(side(t) * 6.4, 5, 0, 60);
      this.of(t).forEach((d) => d.fig.play('cheer'));
      await this.wait(0.7);
    }
    this.move(ROW, 1.2);
    await this.wait(0.9);
  }

  // ═════════════════════════════ who has which controller ═════════════════════════════

  private async findPads(): Promise<void> {
    const { input, audio, kurt } = this.show;
    this.dropTags();
    for (const d of this.dolls) d.up = 0;
    audio.play('paper', { pitch: 0.7 });
    this.move(ALL, 0.9);
    for (const t of TEAM_IDS) this.signs[t].y = 6.25;
    this.setTitle(HOLD_TEKST.controllere, input.words(HOLD_TEKST.controllereSmaa));
    kurt.hide();
    input.autoBind = false;
    // a controller the browser doesn't know shows us which button is A: the one they press for their own team
    // (two may share it, and the one on the left has said hello with a shoulder button: then we still don't know)
    input.asking = (pad) => !!input.teamOfPad(pad) && this.pads.some((p) => p.pad === pad && !p.gone && (!p.ready || !input.knows(pad)));
    this.padBox = el('div', 'tm-pads');
    this.layer.appendChild(this.padBox);
    await this.wait(0.5);
    this.doing = 'pads';
    this.padsQuiet = 0;
    void this.explainPads();
    await this.players();
    this.doing = 'nothing';
    input.autoBind = true;
    input.asking = null;
    input.shaken = false;
    audio.play('tada');
    for (const p of this.pads) p.jump();
    await this.say(HOLD.styrKlar, { bubble: false });
    this.padBox.classList.add('out');
    for (const p of this.pads) p.gone = true;
    this.setTitle(null);
    await this.wait(0.7);
    this.padBox.remove();
    this.padBox = null;
  }

  /** How it's done. And those with a cross and a circle on their controller are told what A and B are, as soon as we see one. */
  private async explainPads(): Promise<void> {
    const { input } = this.show;
    let told = false;
    const crosses = async () => {
      if (told || !input.crosses || this.doing !== 'pads') return;
      told = true;
      await this.talk([HOLD.styrPS], 'pads');
    };
    if (!input.connectedCount()) await this.talk([HOLD.styrIngen], 'pads');
    await this.talk([HOLD.styr1], 'pads');
    await crosses();
    await this.talk([HOLD.styr2], 'pads');
    while (this.alive && this.doing === 'pads' && !told) {
      await this.wait(0.4);
      await crosses();
    }
  }

  /** Where a team's controllers hang. */
  private hangPads(): void {
    for (const p of this.pads) if (p.pad >= 0) p.team = this.show.input.teamOfPad(p.pad);
    const rows = { kids: this.pads.filter((p) => p.team === 'kids'), adults: this.pads.filter((p) => p.team === 'adults'), free: this.pads.filter((p) => !p.team) };
    for (const t of TEAM_IDS) rows[t].forEach((p, i) => p.to.set(side(t) * 6.4 + (i - (rows[t].length - 1) / 2) * 4.5, 3.6));
    rows.free.forEach((p, i) => p.to.set((i - (rows.free.length - 1) / 2) * 2.6, 2.7 - (i % 2) * 1.4));
  }

  /** The one that hangs there for a controller. A new one pops up. */
  private paperPad(pad: number): PaperPad | null {
    const { input, audio } = this.show;
    const old = this.pads.find((p) => p.pad === pad && !p.gone);
    const gp = input.connected().find((g) => g.index === pad);
    if (old || !gp) return old ?? null;
    audio.play('pop', { pitch: 1.2 });
    return this.addPad(pad, pad >= 100 ? 'phone' : input.kindOf(gp) === 'nintendo' ? 'nintendo' : 'pad');
  }

  private updatePads(dt: number): void {
    const { input } = this.show;
    this.padsQuiet += dt;
    const here = input.connected();
    for (const gp of here) this.paperPad(gp.index);
    for (const p of this.pads) if (p.pad >= 0 && !here.some((gp) => gp.index === p.pad)) p.gone = true;
    this.hangPads();
    this.drawPadBox();
    // (the button's own name, when all of them call it the same)
    const small = this.title?.querySelector('small');
    const how = input.words(HOLD_TEKST.controllereSmaa);
    if (small && small.textContent !== how) small.textContent = how;
    const mine = this.pads.filter((p) => p.team && !p.gone);
    const ready = mine.length > 0 && mine.every((p) => p.ready);
    const both = TEAM_IDS.every((t) => mine.some((p) => p.team === t));
    // two teams with a controller each: on we go. Just one controller in the house: give it a while
    if (this.bots ? this.padsQuiet > 2 : ready && this.padsQuiet > (both ? 1.6 : 9)) this.gate?.();
  }

  private addPad(pad: number, look: PadLook, team: TeamId | null = null): PaperPad {
    const p = new PaperPad(this.stage3d, pad, look, this.pads.length);
    p.team = team;
    this.pads.push(p);
    this.view.scene.add(p.root);
    return p;
  }

  private padPress(e: PadEvent): void {
    const { input, audio } = this.show;
    if (e.pad < 0) {
      // the keyboard: a team's keys count as a controller when they are used
      if (!e.team || e.btn !== 'A') return;
      if (this.keys.has(e.team)) return;
      this.keys.add(e.team);
      this.addPad(-1, 'keys', e.team).ready = true;
      this.padsQuiet = 0;
      audio.play('join', { pitch: e.team === 'kids' ? 1.1 : 0.85 });
      return;
    }
    // (the very first thing somebody does with it can be to push it over to their team)
    const p = this.paperPad(e.pad);
    if (!p) return;
    this.listenForCopies(e);
    this.padsQuiet = 0;
    if (e.btn === 'LEFT' || e.btn === 'RIGHT') {
      const to: TeamId = e.btn === 'LEFT' ? 'kids' : 'adults';
      const now = input.teamOfPad(e.pad);
      if (now === to) return;
      p.ready = false;
      if (input.padsOf(to).length >= 2) {
        p.refuse(side(to));
        audio.play('wrong', { vol: 0.5 });
        return;
      }
      input.bind(e.pad, to);
      this.signs[to].nudge(side(to) * 1.6);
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
        this.confetti(p.to.x, p.to.y, 2.4, 26);
      } else audio.play('click', { pitch: 0.8 + Math.random() * 0.8 });
    } else p.jump();
  }

  /** The last press, whether another controller did the same at once, and how many times in a row that has happened. */
  private echo = { btn: '', pad: -1, at: 0, heard: true, n: 0, kinds: new Set<string>(), twin: new Map<number, number>(), told: false };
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
        this.show.hud.toast(HOLD_TEKST.kopi, 12000, 'kopi');
      }
      return;
    }
    if (!o.heard) again();
    Object.assign(o, { btn: e.btn, pad: e.pad, at: now, heard: false });
  }

  private padText = '';
  private drawPadBox(): void {
    const { input } = this.show;
    const html = TEAM_IDS.map((t) => {
      const list = this.pads.filter((p) => p.team === t && !p.gone);
      const n = list.length;
      const name = n && list[0].pad >= 100 ? 'telefon' : 'controller';
      const dot = (b: 'A' | 'B', slot: 0 | 1) => `<span class="btn-dot" style="--c:${BTN_COLORS[b]}">${esc(input.label(t, b, slot))}</span>`;
      let text = '<b>Ingen controller endnu</b>';
      if (n === 1 && list[0].pad < 0) text = `<b>I spiller på tastaturet</b><small>${t === 'kids' ? 'W A S D og 1' : 'I J K L og 7'}</small>`;
      else if (n === 1)
        text = `<b>1 ${name}: I deler den!</b><div class="tm-halves"><div><u>◀ Venstre side</u>pind + ${dot('A', 0)} ${dot('B', 0)}</div><div><u>Højre side ▶</u>pind + ${dot('A', 1)} ${dot('B', 1)}</div></div>`;
      else if (n > 1) text = `<b>${n} ${name === 'telefon' ? 'telefoner' : 'controllere'}: én hver!</b>`;
      return `<div class="tm-pad ${n && list.every((p) => p.ready) ? 'ok' : ''}" style="--team:${CONFIG.teams[t].color}">${text}</div>`;
    }).join('') + (this.pads.some((p) => !p.gone) ? '' : `<div class="tm-none">${esc(HOLD_TEKST.ingen)}</div>`) + (input.crosses ? `<div class="tm-cross">${this.crossNote()}</div>` : '');
    if (html === this.padText) return;
    this.padText = html;
    this.padBox!.innerHTML = html;
  }

  private crossNote(): string {
    const colour: Record<string, string> = { A: BTN_COLORS.A!, '✕': BTN_COLORS.A!, B: BTN_COLORS.B!, '○': BTN_COLORS.B! };
    return esc(HOLD_TEKST.kryds).replace(/\{(.)\}/g, (_, b: string) => `<span class="btn-dot" style="--c:${colour[b]}">${b}</span>`);
  }

  // ═════════════════════════════ what do you want to look like? ═════════════════════════════

  private async makeFigures(round: number, rounds: number): Promise<void> {
    const { audio, kurt, state, input } = this.show;
    if (round === 0) {
      // the whole family once more, before the scissors come out
      this.move(ROW, 0.9);
      for (const t of TEAM_IDS) {
        const list = this.of(t);
        void this.popUp(list, this.spread(list.length, side(t) * 2.6, side(t) * 10.6));
        this.signs[t].y = 6.9;
      }
      await this.say(HOLD.lav1);
      kurt.hide();
    }
    this.dropTags();
    for (const d of this.dolls) d.up = 0;
    for (const t of TEAM_IDS) this.signs[t].y = 13;
    audio.play('paper', { pitch: 0.7 });
    this.setTitle(HOLD_TEKST.lav, rounds > 1 ? `Omgang ${round + 1} af ${rounds}` : undefined);
    this.move(ALL, 0.8);
    this.sway = 0.25;
    await this.wait(0.45);

    this.seats = [];
    this.nagged = false;
    for (const t of TEAM_IDS) {
      const list = this.of(t).slice(round * 2, round * 2 + 2);
      list.forEach((doll, i) => this.addSeat(t, doll, list.length === 1 ? 6.4 : (t === 'kids' ? 1 - i : i) ? 9.6 : 3.2, list.length === 1 ? [0, 1] : [i as Slot]));
    }
    for (const [i, s] of this.seats.entries()) {
      const at = s.podium.position;
      void this.tl.tween(0.5, (v) => {
        at.y = -PODIUM * (1 - v);
        s.doll.root.position.y = PODIUM * v;
      }, ease.outBack, i * 0.09);
      window.setTimeout(() => s.panel.classList.add('in'), 60 + i * 90);
      void this.tl.wait(0.4 + i * 0.1).then(() => {
        s.doll.up = 1;
        audio.play('paper', { pitch: 0.9 + i * 0.1 });
      });
    }
    await this.wait(0.8);
    this.doing = 'make';
    this.since = 0;
    // (half a controller that hasn't shown us its A yet: everybody presses A to begin here, too)
    if (input.connected().some((p) => !input.knows(p.index))) input.asking = (pad) => !input.knows(pad);
    if (round === 0) void this.talk([HOLD.lav2]);
    await this.players();
    this.doing = 'nothing';
    input.asking = null;
    for (const s of this.seats) {
      if (s.state !== 'done') this.finishSeat(s, true);
      state.setLook(s.team, s.member.index, s.look);
    }
    audio.play('fanfare', { vol: 0.8 });
    for (const s of this.seats) {
      this.confetti(s.x, PODIUM + 4, 1, 40);
      s.doll.fig.mood('happy');
      input.rumble(s.team, 0.4, 0.4, 160);
    }
    if (round < rounds - 1) await this.say(HOLD.naeste, { bubble: false });
    else await this.wait(1.1);
    for (const s of this.seats) {
      s.panel.classList.remove('in');
      s.doll.up = 0;
      void this.tl.tween(0.45, (v) => (s.podium.position.y = -PODIUM * 1.3 * v), ease.inCubic, 0.15);
    }
    audio.play('paper', { pitch: 0.7 });
    await this.wait(0.65);
    for (const s of this.seats) {
      s.panel.remove();
      s.podium.removeFromParent();
      s.doll.root.position.y = 0;
      s.doll.fig.mood('neutral');
    }
    this.seats = [];
    this.sway = 1;
    this.setTitle(null);
  }

  private addSeat(team: TeamId, doll: Doll, x: number, slots: Slot[]): void {
    const at = side(team) * x;
    doll.root.position.set(at, 0, 0);
    doll.snap(0);
    doll.fig.play('idle');
    const podium = this.stage3d.podium(CONFIG.teams[team].color, PODIUM);
    podium.position.set(at, -PODIUM * 1.3, 0);
    this.view.scene.add(podium);
    const panel = el('div', 'mk');
    panel.style.setProperty('--team', CONFIG.teams[team].color);
    panel.style.left = `${this.view.project(tmp.set(at, PODIUM, 1)).x}px`;
    panel.style.setProperty('--r', `${[-0.7, 0.5, -0.4, 0.8][this.seats.length % 4]}deg`);
    this.layer.appendChild(panel);
    const seat: Seat = {
      team,
      slots,
      member: { team, index: doll.index, name: doll.name },
      doll,
      look: { ...this.show.state.look(team, doll.index) },
      row: 0,
      state: 'wait',
      x: at,
      panel,
      podium,
      idle: 0,
      held: 0,
      bot: 0.6 + Math.random(),
    };
    this.seats.push(seat);
    this.drawPanel(seat);
  }

  private button(s: Seat, btn: 'A' | 'B'): string {
    const { input } = this.show;
    // one figure and two halves of a controller: either button will do
    const all = [...new Set(s.slots.map((k) => input.label(s.team, btn, k)))];
    const pads = input.padsOf(s.team).length;
    if (s.slots.length === 2 && pads !== 1) all.length = 1;
    return all.map((l) => `<span class="btn-dot ${l.length > 1 ? 'sq' : ''}" style="--c:${BTN_COLORS[btn]}">${esc(l)}</span>`).join('');
  }

  private drawPanel(s: Seat, slide: -1 | 0 | 1 = 0): void {
    const p = s.panel;
    p.dataset.state = s.state;
    const name = `<div class="mk-name">${esc(s.member.name)}</div>`;
    if (s.state === 'wait') {
      const { input } = this.show;
      const where = input.shared(s.team) && s.slots.length === 1 ? `<small>Du har ${s.slots[0] === 0 ? 'venstre' : 'højre'} side af controlleren</small>` : '';
      p.innerHTML = `${name}<div class="mk-wait">Er du klar?<br>Tryk på ${this.button(s, 'A')}${where}</div>`;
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
      const hidden = list.length < 5 && Math.abs(d) > 1;
      items.push(`<span class="d${Math.abs(d)}">${hidden ? '' : o.color ? `<b style="background:${o.color}"></b>` : esc(o.emoji ?? '')}</span>`);
    }
    p.innerHTML = `${name}
      <div class="mk-rail">${PARTS.map((q, i) => `<i class="${i === s.row ? 'on' : i < s.row ? 'was' : ''}">${q.icon}</i>`).join('')}</div>
      <div class="mk-main">
        <div class="mk-part">${esc(part.name)}</div>
        <div class="mk-belt"><em>◀</em><div class="${slide ? (slide > 0 ? 'go-r' : 'go-l') : ''}">${items.join('')}</div><em>▶</em></div>
        <div class="mk-val">${esc(list[now].name) || '&nbsp;'}</div>
      </div>
      <div class="mk-keys"><span>${this.button(s, 'A')} ${s.row === PARTS.length - 1 ? 'Færdig!' : 'Videre'}</span><span>${this.button(s, 'B')} Overrask mig</span></div>`;
  }

  private seatPress(e: PadEvent): void {
    const s = this.seats.find((x) => x.team === e.team && x.slots.includes(e.slot));
    if (s) this.steer(s, e.btn, e.slot);
  }

  private steer(s: Seat, btn: PadEvent['btn'], slot: Slot = s.slots[0]): void {
    const { audio, input, state } = this.show;
    s.idle = 0;
    if (s.state === 'wait') {
      if (btn !== 'A' && btn !== 'B') return;
      s.state = 'edit';
      s.doll.hop(6);
      s.doll.fig.mood('happy', 1);
      audio.play('join', { pitch: 0.85 + this.seats.indexOf(s) * 0.12 });
      input.rumble(s.team, 0.5, 0.5, 160, slot);
      this.drawPanel(s);
      return;
    }
    if (s.state === 'done') {
      if (btn === 'A') {
        s.doll.hop(5);
        audio.play('pop', { pitch: 0.9 + Math.random() * 0.5, vol: 0.5 });
        return;
      }
      s.state = 'edit';
      s.row = btn === 'UP' || btn === 'LEFT' ? PARTS.length - 1 : 0;
      s.doll.fig.play('idle');
      this.drawPanel(s);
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
        if (to >= PARTS.length) this.finishSeat(s);
        else {
          s.row = to;
          audio.play('click', { pitch: 0.9 + to * 0.06 });
          this.drawPanel(s);
        }
        break;
      }
      case 'A':
        state.setLook(s.team, s.member.index, s.look);
        if (s.row < PARTS.length - 1) {
          s.row++;
          audio.play('pop', { pitch: 0.8 + s.row * 0.09, vol: 0.8 });
          this.drawPanel(s);
        } else this.finishSeat(s);
        break;
      case 'B':
        s.look = randomLook();
        s.doll.wear(s.look);
        s.doll.fig.mood('wow', 0.7);
        audio.play('sparkle');
        audio.play('paper', { delay: 0.1 });
        this.drawPanel(s, 1);
        this.remark('tilfaeldig', 0.5);
        break;
    }
  }

  private change(s: Seat, dir: -1 | 1): void {
    const part = PARTS[s.row].id;
    const n = OPTIONS[part].length;
    s.look = withChoice(s.look, part, (choice(s.look, part) + dir + n) % n);
    s.doll.wear(s.look);
    this.show.audio.play('paper', { pitch: 0.92 + Math.random() * 0.22, vol: 0.8 });
    this.show.input.rumble(s.team, 0.12, 0.2, 40, s.slots[0]);
    this.drawPanel(s, dir);
    const l = s.look;
    if (part === 'hat' && l.hat === 'bae') this.remark('bae');
    else if (part === 'hat' && l.hat !== 'none' && this.hatTwin(s)) this.remark('ens');
    else if (part === 'face' && l.face === 'robot') this.remark('robot');
    else if (part === 'hair' && l.hair === 'skaldet') this.remark('skaldet');
    else if (part === 'skin' && l.skin === 6) this.remark('marsmand');
    else if (part === 'extra' && (l.extra === 'skaeg' || l.extra === 'moustache')) this.remark('skaeg');
    else if (part === 'outfit' && l.outfit === 'dino') this.remark('dino');
  }

  /** Is somebody else wearing the same hat? */
  private hatTwin(s: Seat): boolean {
    return allMembers().some((m) => {
      if (m.team === s.team && m.index === s.member.index) return false;
      const other = this.seats.find((x) => x.team === m.team && x.member.index === m.index);
      return (other?.look ?? this.show.state.look(m.team, m.index)).hat === s.look.hat;
    });
  }

  /** A little comment from Kurt – each of them only once, and never on top of something else. */
  private remark(what: keyof typeof HOLD, after = 0.35): void {
    if (this.told.has(what) || this.remarkCool > 0 || this.show.kurt.speaking) return;
    this.told.add(what);
    this.remarkCool = 7;
    void this.tl.wait(after).then(() => {
      if (this.alive && this.doing === 'make') void this.show.kurt.say(HOLD[what], { bubble: false });
    });
  }

  private finishSeat(s: Seat, quiet = false): void {
    s.state = 'done';
    this.show.state.setLook(s.team, s.member.index, s.look);
    this.drawPanel(s);
    s.doll.fig.play(s.team === 'kids' ? 'cheer' : 'flex');
    if (quiet) return;
    s.doll.hop(7);
    this.show.audio.play('correct', { vol: 0.7, pitch: 0.9 + this.seats.indexOf(s) * 0.08 });
    this.show.input.rumble(s.team, 0.6, 0.6, 220, s.slots.length === 1 ? s.slots[0] : undefined);
    this.confetti(s.x, PODIUM + 3.4, 1, 24);
  }

  private updateSeats(dt: number): void {
    const { input, kurt } = this.show;
    this.remarkCool = Math.max(0, this.remarkCool - dt);
    const busy = this.seats.filter((s) => s.state !== 'done').length;
    for (const s of this.seats) {
      s.idle += dt;
      // holding the stick runs through the list
      if (s.state === 'edit' && !this.bots) {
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
      if (this.bots && s.state !== 'done') {
        s.bot -= dt;
        if (s.bot <= 0) {
          s.bot = 0.24 + Math.random() * 0.3;
          this.steer(s, s.state === 'wait' || Math.random() < 0.5 ? 'A' : Math.random() < 0.15 ? 'B' : 'RIGHT');
        }
      }
      // someone has gone to the loo, and everybody else is waiting
      if (s.state !== 'done' && busy === 1 && this.seats.length > 1 && s.idle > 45) this.finishSeat(s);
    }
    this.since += dt;
    if (!this.nagged && this.since > 85 && busy > 0 && !kurt.speaking) {
      this.nagged = true;
      void kurt.say(HOLD.rykker, { bubble: false });
    }
    // a moment to admire the last one
    this.doneFor = busy === 0 ? this.doneFor + dt : 0;
    if (this.doneFor > 1.3 && !kurt.speaking) this.gate?.();
  }
  private doneFor = 0;

  // ═════════════════════════════ air! ═════════════════════════════

  private async pumpUp(): Promise<void> {
    const { audio, kurt, input } = this.show;
    this.move(ROW, 1);
    const places = new Map<Doll, number>();
    for (const t of TEAM_IDS) {
      const list = this.of(t);
      const xs = this.spread(list.length, side(t) * 3.7, side(t) * 11.1);
      list.forEach((d, i) => {
        places.set(d, xs[i]);
        d.size = 1.85;
      });
      void this.popUp(list, xs, false);
    }
    await this.wait(0.8);
    for (const d of this.dolls) d.fig.play('wave');
    await this.say(HOLD.flade1);
    kurt.hide();
    // round to the side … oh
    this.sway = 0;
    audio.play('swoosh-up', { pitch: 0.7, vol: 0.7 });
    this.move(shot(V(12.6, 3.3, 5.6), V(-3.5, 2.3, -0.4), 33), 1.7);
    for (const d of this.dolls) d.fig.play('idle');
    await this.wait(1.9);
    audio.play('squeak', { pitch: 0.6 });
    await this.wait(0.5);
    await this.say(HOLD.flade2);
    this.move(ALL, 1.3);
    void kurt.say(HOLD.pumpe, { bubble: false });

    // the pumps come up through the floor
    for (const t of TEAM_IDS) {
      const pump = new AirPump(CONFIG.teams[t].color);
      pump.root.position.set(side(t) * 1.55, -5, 1.9);
      pump.rise = 1;
      this.view.scene.add(pump.root);
      const dolls = this.of(t);
      const hoses = dolls.map((d, i) => {
        const s = side(t);
        const x = places.get(d)!;
        const back = -1.15 - i * 0.24;
        const h = new Hose([V(s * 2.2, 0.32, 1.7), V(s * 2.75, 0.13, 0.9), V(s * 2.9, 0.12, back + 0.4), V(s * (Math.abs(x) > 5 ? 3.9 : 3.3), 0.12, back), V(x - s * 0.5, 0.12, back), V(x + s * 0.15, 0.2, -0.95), V(x, 0.95, -0.2)], CONFIG.teams[t].color);
        h.onAir = () => this.airArrives(t, i);
        h.mesh.visible = false;
        this.view.scene.add(h.mesh);
        return h;
      });
      const mash = el('div', 'tm-mash');
      mash.style.setProperty('--team', CONFIG.teams[t].color);
      const slots = input.shared(t) || input.padsOf(t).length === 2 ? SLOTS : [0 as Slot];
      mash.innerHTML = slots.map((k) => `<span class="btn-dot ${input.label(t, 'A', k).length > 1 ? 'sq' : ''}" style="--c:${BTN_COLORS.A}">${esc(input.label(t, 'A', k))}</span>`).join('');
      this.layer.appendChild(mash);
      this.crews.push({ team: t, dolls, hoses, pump, sent: dolls.map(() => 0), done: false, quiet: 0, mash });
      audio.play('thud', { delay: t === 'kids' ? 0.1 : 0.25 });
    }
    await this.wait(0.55);
    for (const c of this.crews) for (const h of c.hoses) h.mesh.visible = true;
    this.setTitle(HOLD_TEKST.pumpe, this.show.input.words(HOLD_TEKST.pumpeSmaa));
    for (const c of this.crews) c.mash.classList.add('in');
    // whoever can't wait may begin while he talks
    this.doing = 'pump';
    this.since = 0;
    await this.players();
    this.doing = 'nothing';
    kurt.hide();
    for (const c of this.crews) {
      c.mash.classList.remove('in');
      for (const d of c.dolls) d.air = 1;
      c.pump.level = 1;
    }
    // everything gets air: the figures, the gramophone and the music
    audio.play('boom', { vol: 0.8 });
    audio.play('tada');
    audio.play('cheer');
    audio.setAge(0, 0.9);
    audio.setIntensity(1, 1);
    this.music.air = 1;
    this.view.fx.flash = 0.8;
    this.stage3d.glow = 0.9;
    for (const d of this.dolls) {
      d.jolt(5 + Math.random() * 3);
      d.hop(8 + Math.random() * 2);
      d.fig.mood('happy');
      d.fig.play('cheer');
      this.confetti(d.root.position.x, 5, 1, 34);
    }
    for (const t of TEAM_IDS) input.rumble(t, 1, 1, 500);
    this.setTitle(HOLD_TEKST.pumpet[0], HOLD_TEKST.pumpet[1]);
    this.stage3d.party();
    void this.tl.tween(0.8, (k) => (this.stage3d.aside = k), ease.outCubic);
    // now it's worth walking round them
    this.move(shot(V(-10.5, 4.4, 28.6), V(-1.9, 2.7, 0), 26.5), 1.8);
    await this.wait(1.5);
    const dance: Emote[] = ['floss', 'disco', 'twist', 'robot', 'arms', 'dab', 'jump', 'clap'];
    this.dolls.forEach((d, i) => d.fig.play(dance[i % dance.length]));
    this.move(shot(V(10.5, 4.4, 28.6), V(1.9, 2.7, 0), 26.5), 4.6, ease.inOutSine);
    await this.say(HOLD.pumpet);
    await this.wait(1.4);
    kurt.hide();
    for (const c of this.crews) {
      c.pump.rise = 0;
      for (const h of c.hoses) h.mesh.visible = false;
      c.mash.remove();
    }
    this.setTitle(null);
    this.sway = 1;
    await this.wait(0.3);
  }

  /** Somebody pushed the handle down. */
  private pump(team: TeamId, share: number): void {
    const c = this.crews.find((x) => x.team === team);
    if (!c) return;
    c.quiet = 0;
    c.pump.stroke();
    this.show.audio.play('pump', { pitch: (team === 'kids' ? 1.15 : 0.92) + c.pump.level * 0.35, vol: 0.55 });
    // the flattest of them gets it
    const i = c.sent.indexOf(Math.min(...c.sent));
    c.sent[i] += share;
    c.hoses[i].blow();
  }

  private airArrives(team: TeamId, i: number): void {
    const c = this.crews.find((x) => x.team === team)!;
    const d = c.dolls[i];
    d.air = Math.min(1.3, c.sent[i]);
    d.jolt(1.6);
    d.fig.mood(d.air > 0.7 ? 'effort' : 'wow', 0.5);
    this.show.audio.play('squeak', { pitch: 0.7 + d.air * 0.7, vol: 0.4 });
  }

  private updatePumps(dt: number): void {
    const { input } = this.show;
    this.since += dt;
    for (const c of this.crews) {
      const n = c.dolls.length;
      const total = c.sent.reduce((a, b) => a + Math.min(1, b), 0) / n;
      c.pump.level = total;
      c.quiet += dt;
      const p = this.view.project(tmp.set(side(c.team) * 1.55, -0.55, 3));
      c.mash.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
      // if nobody pumps, it leaks the right way: nobody stays flat for long
      const wait = this.bots ? 0.14 : this.since > 13 ? 0.16 : this.since > 5 ? 0.5 : 9;
      if (c.quiet > wait && (this.bots || this.since > 5)) this.pump(c.team, n / 42);
      if (!c.done && c.dolls.every((d) => d.air >= 0.99)) {
        c.done = true;
        this.show.audio.play('correct', { pitch: c.team === 'kids' ? 1.1 : 0.9 });
        for (const d of c.dolls) {
          d.hop(6);
          d.fig.mood('happy');
          d.fig.play('cheer');
        }
        input.rumble(c.team, 0.8, 0.8, 300);
        this.confetti(side(c.team) * 7, 6, 1, 60);
      }
    }
    if (this.crews.every((c) => c.done)) this.gate?.();
  }

  // ═════════════════════════════ say cheese ═════════════════════════════

  private async photograph(): Promise<void> {
    const { audio, kurt, input, stage: st } = this.show;
    const [kids, adults] = TEAM_IDS.map((t) => this.of(t));
    // the grown-ups on a box at the back, the children in front
    const box = this.stage3d.bench(Math.max(2, adults.length) * 2.75 + 0.8, 2.35);
    box.position.set(0, -2.6, -1.5);
    this.view.scene.add(box);
    void this.tl.tween(0.7, (v) => (box.position.y = -2.6 * (1 - v)), ease.outBack);
    const walk = (list: Doll[], z: number, y: number, gap: number) =>
      list.map((d, i) => {
        const a = d.root.position.clone();
        const b = V((i - (list.length - 1) / 2) * gap, y, z);
        d.fig.play(null);
        return this.tl.tween(0.95, (v) => {
          d.root.position.lerpVectors(a, b, v);
          d.root.position.y += Math.sin(v * Math.PI) * (1.2 + y * 0.8);
          d.fig.animate(v * 14, Math.sin(Math.min(1, v * 1.2) * Math.PI) * 0.9, y > 0 && v > 0.1 && v < 0.9);
        }, ease.inOutSine, i * 0.06);
      });
    audio.play('swoosh-up', { vol: 0.6 });
    void this.tl.tween(1.2, (k) => (this.stage3d.aside = 1 - k), ease.inOutSine);
    const steps = [...walk(kids, 1.3, 0, 2.85), ...walk(adults, -1.5, 2.35, 2.85)];
    this.move(shot(V(0, 5.2, 27), V(0, 5.0, 0), 25), 1.4);
    for (const d of this.dolls) void this.tl.tween(0.9, (v) => (d.size = 1.85 + 0.15 * v));
    await Promise.all(steps);
    this.dolls.forEach((d, i) => {
      d.root.rotation.y = 0;
      d.fig.play(POSES[(i * 5) % POSES.length]);
      d.hop(4);
    });
    this.setTitle(HOLD_TEKST.foto, this.show.input.words(HOLD_TEKST.fotoSmaa));
    this.doing = 'pose';
    await this.say(HOLD.foto, { bubble: false });
    kurt.hide();
    await this.wait(this.bots ? 0.4 : 1.6);
    const count = el('div', 'tm-count');
    this.layer.appendChild(count);
    for (const n of ['3', '2', '1']) {
      count.innerHTML = `<span>${n}</span>`;
      audio.play('beep', { pitch: n === '1' ? 1.2 : 0.9 });
      // closer – and with a bit of room on the right, for some reason
      if (n === '1') {
        this.setTitle(null);
        this.move(shot(V(1.6, 4.5, 26), V(1.6, 3.95, 0), 22.5), 0.75);
      }
      await this.wait(0.8);
    }
    this.doing = 'nothing';
    count.innerHTML = `<span class="s">${esc(HOLD_TEKST.stille)}</span>`;
    // frozen: not a finger moves
    this.still = true;
    await this.wait(0.45);
    count.remove();
    this.sway = 0;
    const picture = takePhoto(this.show);
    savePhoto(picture);
    audio.play('shutter');
    const flash = el('div', 'tm-flash');
    this.layer.appendChild(flash);
    st.fx.confetti(960, 200, 160);
    for (const t of TEAM_IDS) input.rumble(t, 0.7, 0.7, 180);
    await this.wait(0.35);
    const card = el('div', 'tm-photo');
    card.append(picture, el('div', 'cap', `${esc(HOLD_TEKST.fotoTitel)} ${new Date().getFullYear()}`));
    this.layer.appendChild(card);
    this.still = false;
    this.dolls.forEach((d) => d.fig.play('cheer'));
    this.sway = 1;
    await this.wait(0.9);
    await this.say(HOLD.fotoKlar);
    await this.say(HOLD.flad);
  }
  private still = false;

  /** Up to four players, and perhaps seven figures: everybody poses for two. */
  private strike(e: PadEvent): void {
    if (!e.team || (e.btn !== 'A' && e.btn !== 'B' && e.btn !== 'X' && e.btn !== 'Y')) return;
    const list = this.of(e.team).filter((d) => d.index % 2 === e.slot || CONFIG.teams[e.team!].members.length === 1);
    const { input } = this.show;
    const alone = !input.shared(e.team) && input.padsOf(e.team).length < 2;
    for (const d of alone ? this.of(e.team) : list) {
      const now = POSES.indexOf(d.fig.playing ?? 'star');
      d.fig.play(POSES[(now + 1 + Math.floor(Math.random() * (POSES.length - 2))) % POSES.length]);
      d.fig.mood((['happy', 'wow', 'dizzy', 'effort', 'happy'] as const)[Math.floor(Math.random() * 5)]);
      d.hop(4);
    }
    this.show.audio.play('pop', { pitch: 0.8 + Math.random() * 0.7, vol: 0.6 });
  }

  // ═════════════════════════════ stage hands ═════════════════════════════

  private of(t: TeamId): Doll[] {
    return this.dolls.filter((d) => d.team === t);
  }

  /** n places from a to b, or the middle if there is only one. */
  private spread(n: number, a: number, b: number): number[] {
    if (n === 1) return [(a + b) / 2];
    const list = [...Array(n)].map((_, i) => a + ((b - a) * i) / (n - 1));
    // the first member stands on the far left of the team's side
    return list.sort((p, q) => p - q);
  }

  /** Up from the floor like pages in a pop-up book, one by one. */
  private async popUp(list: Doll[], xs: number[], tags = true): Promise<void> {
    for (const [i, d] of list.entries()) {
      d.root.position.set(xs[i], 0, 0);
      d.fig.play('idle');
      d.up = 1;
      this.show.audio.play('paper', { pitch: 0.85 + i * 0.12 });
      this.show.audio.play('pop', { pitch: 0.8 + i * 0.12, vol: 0.5, delay: 0.12 });
      if (tags) this.addTag(d);
      await this.wait(0.24);
    }
  }

  private addTag(doll: Doll): void {
    if (this.tags.some((t) => t.doll === doll)) return;
    const box = el('div', 'tm-tag', esc(doll.name));
    box.style.setProperty('--team', CONFIG.teams[doll.team].color);
    this.layer.appendChild(box);
    this.tags.push({ doll, box });
  }
  private dropTags(): void {
    for (const t of this.tags) t.box.remove();
    this.tags = [];
  }

  /** Letters cut out of card. */
  private setTitle(text: string | null, small?: string): void {
    const old = this.title;
    this.title = null;
    if (old) {
      old.classList.add('out');
      window.setTimeout(() => old.remove(), 350);
    }
    if (text === null) return;
    this.title = cutLetters(text, small);
    this.layer.appendChild(this.title);
  }

  private confetti(x: number, y: number, z: number, count: number): void {
    this.bits.emit(tmp.set(x, y, z), { count, jitter: 0.5, vel: V(0, 5, 1.5), spread: 6, colors: CONFETTI, size: [0.22, 0.42], life: [1.8, 3.4], gravity: 7, drag: 1.4 });
  }

  private cut(s: Shot): void {
    this.from = this.to = s;
    this.camT = 1;
  }
  private move(s: Shot, secs: number, e: Ease = ease.inOutCubic): void {
    this.from = this.where();
    this.to = s;
    this.camT = 0;
    this.camSecs = secs;
    this.camEase = e;
  }
  private where(): Shot {
    const k = this.camEase(clamp(this.camT, 0, 1));
    if (k >= 1) return this.to;
    // swing round the thing we look at instead of cutting straight through
    const a = tmp.copy(this.from.pos).sub(this.from.look);
    const b = this.to.pos.clone().sub(this.to.look);
    const look = this.from.look.clone().lerp(this.to.look, k);
    const turn = (p: THREE.Vector3) => Math.atan2(p.x, p.z);
    const flat = (p: THREE.Vector3) => Math.hypot(p.x, p.z);
    const t = turn(a) + (turn(b) - turn(a)) * k;
    const r = flat(a) + (flat(b) - flat(a)) * k;
    return { pos: V(Math.sin(t) * r, a.y + (b.y - a.y) * k, Math.cos(t) * r).add(look), look, fov: this.from.fov + (this.to.fov - this.from.fov) * k };
  }

  /** The players are at it. Resolves when they're done, or when the host says so. */
  private players(): Promise<void> {
    return new Promise((r) => {
      this.gate = () => {
        this.gate = null;
        this.show.kurt.skip();
        r();
      };
    });
  }

  /** Kurt talks while the players are busy with something. He stops if they finish first. */
  private async talk(lines: string[], what = this.doing): Promise<void> {
    for (const l of lines) {
      if (!this.alive || this.doing !== what) return;
      await this.show.kurt.say(l, { bubble: false });
    }
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    if (!this.view) return;
    const { audio } = this.show;
    const pulse = audio.pulse();
    const beat = this.still ? 1.35 : (audio.beats() ?? this.time * 1.9);
    if (this.doing === 'pads') this.updatePads(dt);
    else if (this.doing === 'make') this.updateSeats(dt);
    else if (this.doing === 'pump') this.updatePumps(dt);

    Doll.budget = 1;
    if (!this.still) for (const d of this.dolls) d.update(dt, beat);
    for (const p of this.pads) p.update(dt, this.show.input.connected().find((g) => g.index === p.pad));
    for (const p of this.pads.filter((x) => x.away)) {
      p.dispose();
      this.pads.splice(this.pads.indexOf(p), 1);
    }
    for (const t of TEAM_IDS) this.signs[t].update(dt);
    for (const c of this.crews) {
      c.pump.update(dt);
      for (const h of c.hoses) h.update(dt);
    }
    this.music.update(dt, pulse);
    this.stage3d.update(this.still ? 0 : dt, pulse);
    this.bits.update(dt);

    this.camT = Math.min(1, this.camT + dt / this.camSecs);
    const s = this.where();
    const cam = this.view.cam;
    const w = this.still ? 0 : this.sway;
    cam.position.copy(s.pos).add(tmp.set(Math.sin(this.time * 0.31) * 0.55 * w, Math.sin(this.time * 0.23 + 1) * 0.2 * w, 0));
    cam.lookAt(s.look);
    if (cam.fov !== s.fov) {
      cam.fov = s.fov;
      cam.updateProjectionMatrix();
    }
    cam.updateMatrixWorld();
    for (const t of this.tags) {
      const p = this.view.project(tmp.set(t.doll.root.position.x, 0.28, 1.4));
      t.box.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px)`;
    }
  }

  onPad(e: PadEvent): void {
    if (this.doing === 'pads') this.padPress(e);
    else if (this.doing === 'make' && e.team) this.seatPress(e);
    else if (this.doing === 'pump' && e.team && ['A', 'B', 'X', 'Y'].includes(e.btn)) {
      const { input } = this.show;
      const two = input.shared(e.team) || input.padsOf(e.team).length === 2;
      this.pump(e.team, this.of(e.team).length / (two ? 78 : 42));
      input.rumble(e.team, 0.25, 0.15, 60, e.slot);
    } else if (this.doing === 'pose') this.strike(e);
  }

  next(): boolean {
    const { kurt } = this.show;
    if (kurt.speaking) {
      kurt.skip();
      return true;
    }
    if (this.gate) {
      this.gate();
      return true;
    }
    return this.doing !== 'over';
  }

  exit(): void {
    const { input, audio } = this.show;
    input.autoBind = true;
    input.asking = null;
    audio.setIntensity(DEFAULT_INTENSITY, 0);
    for (const p of this.pads) p.dispose();
    for (const d of this.dolls) d.dispose();
    this.stage3d?.dispose();
    this.view?.dispose();
    quality.settle();
  }
}
