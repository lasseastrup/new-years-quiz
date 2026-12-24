import '../styles/teams.css';
import '../styles/fairplay.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { RET, RET_TEKST as T } from '../content/holdene.ts';
import { LINES } from '../content/lines.ts';
import { DEFAULT_INTENSITY } from '../engine/audio.ts';
import { quality } from '../engine/gfx/quality.ts';
import { Scene } from '../engine/scene.ts';
import { Script, calm } from '../engine/script.ts';
import { TEAM_IDS, allMembers } from '../engine/state.ts';
import { ease as E, el, esc, lerp } from '../engine/util.ts';
import type { Emote } from '../figures/figure.ts';
import type { Mood } from '../figures/face.ts';
import { ArcadeView } from '../games/arcade/view.ts';
import { rehearse } from '../games/final/rehearse.ts';
import { Particles } from '../games/race/fx.ts';
import { shot } from '../games/worlds/kit.ts';
import { Lens } from './gala/lens.ts';
import { Doll, cutLetters } from './paper.ts';
import { Theatre } from './theatre.ts';
import { ARM, Balance, DESK, FRONT, GAVEL, Hanging, Judge, Ledger, Lever, Sea, WEIGHT, feather, field, joker, pulpit, weight, type Rider } from './trial.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurt's fair-play rules, as a trial: he has put on a wig, and the family
//  stands in the two pans of a balance. Every rule is shown – and none of them
//  goes quite as it should. The last one shows what's behind the desk.
//
//  It runs by itself. "Next" jumps to the next rule.
// ─────────────────────────────────────────────────────────────────────────────

const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
const CONFETTI = ['#ffd23f', '#ff4d8d', '#3ddcff', '#7bd23f', '#ff8a1f', '#a66bff', '#ffffff'];

const CLOSED = shot([0, 4.9, 26], [0, 4.7, 0], 23);
const ALL = shot([0, 4.6, 34], [0, 4.25, 0], 24.6);
const NEAR = shot([0, 5.2, 33], [0, 4.7, 0], 22.6);
const JUDGE = shot([0.5, 7.7, 18], [0.2, 7.5, 0], 27);
const JUDGE2 = shot([-0.3, 8.0, 14.2], [0.2, 7.95, 0], 25);
/** The book of accounts, and then up to whoever keeps it. */
const BOOK = shot([0, 3.7, 23], [0, 3.4, 0], 19.5);
const KEEPER = shot([0.4, 6.0, 27], [0, 5.7, 0], 23.5);
/** How high the life ring hangs. */
const RING = 7.3;
/** What one wasn't meant to see. */
const BEHIND = shot([-1.4, 9.3, -10.4], [1.5, 6.7, -1], 38);
const BEHIND2 = shot([1.4, 8.9, -9.3], [2.75, 7.05, -1.6], 34);

const side = (t: TeamId) => (t === 'kids' ? -1 : 1);

export class FairPlay extends Scene {
  level = 1;
  mode = 'game' as const;
  showScores = false;

  private view!: ArcadeView;
  private theatre!: Theatre;
  private bits!: Particles;
  private lens!: Lens;
  private balance!: Balance;
  private judge!: Judge;
  private ledger!: Ledger;
  private lever!: Lever;
  private sea!: Sea;
  private feather!: THREE.Group;
  private weight!: THREE.Group;
  private board!: Hanging;
  private field!: Hanging;
  private readonly cards = {} as Record<TeamId, Hanging>;
  /** The card that is laid on a field, and the one that comes with the life ring. */
  private played!: THREE.Group;
  private extra!: THREE.Group;
  private readonly dolls: Doll[] = [];
  private readonly s = new Script();
  /** The weight: on its way down, or in a pan. */
  private falling: { v: number; there: boolean } | null = null;
  private over = false;

  private layer!: HTMLElement;
  private title: HTMLElement | null = null;
  private card: HTMLElement | null = null;
  private words: HTMLElement | null = null;
  private readonly notes = new Set<HTMLElement>();

  enter(): void {
    const { stage: st, audio, kurt, state } = this.show;
    const view = (this.view = new ArcadeView(st.renderer));
    view.cam.near = 1.5;
    view.cam.far = 90;
    st.view = view;
    const { scene } = view;
    const th = (this.theatre = new Theatre(view, st.renderer));
    // (a judge with a hat on his wig is tall)
    th.valance.position.y = 2.5;
    this.lens = new Lens(view.cam);
    this.lens.cut(CLOSED);
    this.bits = new Particles(1800, 'confetti', 1, 70);
    scene.add(this.bits.points);
    view.beforeRender = (cam) => this.bits.setScale(view.pixelHeight, cam.fov);

    for (const m of allMembers()) {
      const d = new Doll(th, m.team, m.index, m.name, state.look(m.team, m.index));
      d.size = 1.36;
      d.snap(1);
      d.fill();
      this.dolls.push(d);
      scene.add(d.root);
    }
    const set = new THREE.Group();
    scene.add(set);
    set.add(pulpit(th));
    this.judge = new Judge(th);
    this.judge.root.position.set(0, DESK - 0.1, -0.75);
    this.balance = new Balance(th, this.dolls);
    this.lever = new Lever(th);
    this.lever.root.position.set(3.6, 6.2, -2.6);
    this.lever.root.rotation.y = Math.PI - 0.14;
    this.sea = new Sea(th);
    this.feather = feather(th);
    this.weight = weight(th);
    this.ledger = new Ledger(th, allMembers().map((m) => ({ name: m.name, color: CONFIG.teams[m.team].color })));
    this.board = new Hanging(th, this.ledger.root, 2.2, 2.6);
    this.board.root.position.z = 2.3;
    this.field = new Hanging(th, field(th), 1.6, 1.3);
    this.field.root.position.z = 2.2;
    for (const t of TEAM_IDS) {
      const c = (this.cards[t] = new Hanging(th, joker(th), 0.7, 1.5));
      c.root.position.set(side(t) * 4.35, 15, 1.7);
      set.add(c.root);
    }
    this.played = joker(th);
    this.played.visible = false;
    this.extra = joker(th);
    this.extra.scale.setScalar(0.62);
    this.extra.rotation.y = Math.PI;
    this.extra.position.z = 0.16;
    this.sea.ring.add(this.extra);
    set.add(this.judge.root, this.balance.root, this.lever.root, this.lever.sleeve, this.sea.root, this.feather, this.weight, this.board.root, this.field.root, this.played);

    this.judge.onBang = () => {
      audio.play('gavel', { vol: 0.9 });
      this.lens.shake(0.22);
      this.puff(GAVEL.x, GAVEL.y + 0.2, GAVEL.z, 6);
    };
    this.balance.onFloor = (pan, hard) => {
      audio.play('clunk', { pitch: 0.7, vol: Math.min(1, hard / 6) });
      this.lens.shake(Math.min(0.9, hard * 0.08));
      this.puff(pan.side * ARM, 0.2, FRONT + 1, 14);
    };
    this.balance.onLand = (r, hard) => {
      audio.play(Math.random() < 0.5 ? 'bump' : 'squeak', { pitch: 0.9 + Math.random() * 0.5, vol: Math.min(0.8, hard / 14) });
      r.doll.jolt(Math.min(11, hard * 0.7));
      if (hard > 9) this.feel(r.doll, 'dizzy', 'dizzy');
    };
    this.balance.settle(15);

    this.layer = this.html('fp');
    kurt.setLook('none');
    audio.setAge(0.18, 0);
    audio.setIntensity(0.1, 0);
    audio.setMusic('ret', 0.4);
    void this.s.run(async () => {
      this.lens.update(0);
      await st.prepare(scene, view.cam);
      if (!this.alive) return;
      rehearse(st.renderer, scene, set, view.cam);
      await this.trial();
    });
  }

  // ═════════════════════════════ the trial ═════════════════════════════

  private async trial(): Promise<void> {
    const { s } = this;
    const parts = [this.opening, this.whose, this.help, this.shouting, this.jokers, this.sinking, this.judging, this.lifted];
    for (const p of parts) {
      if (await s.part(() => p.call(this))) this.clear(p);
    }
    this.over = true;
  }

  /** The host has jumped over something: everything is where it would have been. */
  private clear(after: () => Promise<void>): void {
    const { balance, sea, judge } = this;
    this.show.kurt.skip();
    this.setTitle(null);
    this.write(null);
    for (const n of this.notes) this.away(n, 0);
    for (const h of [this.board, this.field, this.cards.kids, this.cards.adults]) h.snap(15);
    this.falling = null;
    this.weight.visible = this.feather.visible = this.played.visible = false;
    this.lever.show(false);
    this.theatre.hung.visible = true;
    sea.level = 0;
    sea.ring.visible = false;
    sea.finT = 9;
    balance.carried = false;
    balance.stiff = 26;
    balance.damp = 2.6;
    judge.rise = 1;
    judge.turn = 0;
    judge.mood = 'normal';
    for (const d of this.dolls) this.feel(d, 'neutral');
    if (after === this.lifted) {
      balance.settle(16);
      judge.rise = 0;
      this.theatre.open = 0;
      this.lens.cut(CLOSED);
      this.setCard(null);
      this.setTitle(T.hævet);
      return;
    }
    balance.settle();
    this.theatre.open = 1;
    this.lens.cut(ALL, NEAR, 14, E.outCubic);
  }

  private async opening(): Promise<void> {
    const { s, lens, theatre, balance, judge } = this;
    const { audio } = this.show;
    await s.pause(0.35);
    const talk = this.talk(LINES.fair1);
    await s.pause(0.4);
    audio.play('drumroll', { vol: 0.4 });
    void s.glide(1.8, (k) => (theatre.open = k), E.linear);
    lens.go(ALL, 3.4);
    await s.pause(1.25);
    // here they come
    audio.play('roll', { vol: 0.5, pitch: 0.8 });
    balance.carried = true;
    for (const d of this.dolls) this.feel(d, 'wow', 'arms');
    await s.glide(1.7, (k) => (balance.up = 15 * (1 - k)), E.inOutCubic);
    balance.carried = false;
    audio.play('clunk', { pitch: 0.8 });
    lens.shake(0.3);
    balance.slam(Math.random() < 0.5 ? 'kids' : 'adults', 1.5);
    for (const d of this.dolls) {
      d.jolt(5);
      this.feel(d, 'neutral');
    }
    judge.rise = 0;
    audio.play('pop', { pitch: 0.7 });
    await s.glide(0.5, (k) => (judge.rise = k), E.linear);
    judge.rise = 1;
    await talk;
    for (let i = 0; i < 3; i++) {
      judge.bang();
      await s.pause(0.27);
      for (const r of balance.riders) balance.hop(r, 2.4);
      await s.pause(0.14);
    }
    await s.pause(0.2);
    this.setTitle(T.sat);
    audio.play('fanfare', { vol: 0.6 });
    audio.setIntensity(0.35, 1);
    const called = this.talk(RET.sat);
    judge.mood = 'stern';
    for (const d of this.dolls) this.feel(d, 'stern');
    lens.go(NEAR, 2.4);
    await s.pause(1.9);
    await called;
    this.setTitle(null);
    judge.mood = 'normal';
    for (const d of this.dolls) this.feel(d, 'neutral');
    await s.pause(0.3);
  }

  /** 1. Kurt decides who plays, and he keeps accounts. */
  private async whose(): Promise<void> {
    const { s, lens, judge, ledger, board, balance } = this;
    const { audio } = this.show;
    ledger.clear();
    this.setCard(0);
    const talk = this.talk(RET.regel1);
    await s.pause(0.9);
    lens.go(NEAR, 2.6);
    board.y = 3.35;
    audio.play('whoosh', { pitch: 0.8, vol: 0.6 });
    await s.pause(1.1);
    // everybody gets as many as everybody else
    const riders = balance.riders;
    for (let round = 0; round < 3; round++) {
      for (let i = 0; i < ledger.count; i++) {
        ledger.mark(i);
        audio.play('scratch', { pitch: 1.1 + i * 0.05, vol: 0.35 });
        balance.hop(riders[i], 5.5);
        if (!round) this.feel(riders[i].doll, 'happy');
        await s.pause(0.15);
      }
      await s.pause(0.12);
    }
    await talk;
    this.setCard(null);
    lens.go(BOOK, 1.1, E.inOutCubic);
    await s.pause(0.75);
    // … or nearly everybody
    audio.setIntensity(0, 0.2);
    for (let k = 0; k < 23; k++) {
      ledger.mark(ledger.count);
      audio.play('scratch', { pitch: 1 + k * 0.03, vol: 0.4 });
      if (k === 4) this.stare('wow');
      await s.pause(k < 4 ? 0.13 : 0.055);
    }
    for (const r of riders) this.feel(r.doll, 'stern');
    audio.play('crickets', { vol: 0.5 });
    await s.pause(0.55);
    lens.go(KEEPER, 0.8, E.inOutCubic);
    await s.pause(1.05);
    judge.mood = 'wow';
    await this.talk(RET.regel1kurt, true);
    judge.mood = 'away';
    judge.bang();
    await s.pause(0.24);
    board.y = 16;
    audio.play('svup', { pitch: 0.8 });
    audio.play('boo', { vol: 0.35 });
    await s.pause(0.7);
    this.stare(null);
    audio.setIntensity(0.35, 0.5);
  }

  /** 2. A little bit of help. */
  private async help(): Promise<void> {
    const { s, lens, judge, balance } = this;
    const { audio } = this.show;
    const { kids, adults } = balance.pans;
    judge.mood = 'normal';
    lens.go(ALL, 1.2);
    this.setCard(1);
    const talk = this.talk(RET.regel2);
    // as light as …
    const f = this.feather;
    const x0 = kids.root.position.x;
    f.visible = true;
    f.scale.setScalar(0.8);
    audio.play('sparkle', { vol: 0.4, pitch: 1.3 });
    for (const r of kids.riders) this.feel(r.doll, 'happy', 'arms');
    await s.glide(4.2, (k) => {
      const w = Math.sin(k * Math.PI * 4.5) * (1 - k * 0.6);
      f.position.set(x0 + w * 1.7, lerp(13.4, kids.y + 3.55, k) + Math.abs(w) * 0.5, FRONT + 1.5);
      f.rotation.z = -Math.cos(k * Math.PI * 4.5) * 0.35 * (1 - k * 0.7);
    }, E.linear);
    audio.play('plop', { pitch: 1.9, vol: 0.4 });
    balance.slam('kids', 0.05);
    await talk;
    // is that all?
    audio.setIntensity(0, 0.1);
    for (const r of adults.riders) this.feel(r.doll, 'happy', 'laugh');
    audio.play('laugh', { vol: 0.35 });
    await s.pause(1.25);
    // … no
    audio.play('slide', { vol: 0.9 });
    for (const r of balance.riders) this.feel(r.doll, 'scream', 'shock');
    judge.mood = 'sly';
    void s.glide(0.3, (k) => f.scale.setScalar(0.8 * (1 - k) + 0.001)).then(() => (f.visible = false));
    this.weight.position.set(x0, 26, FRONT - 0.05);
    this.weight.visible = true;
    await s.pause(0.3);
    this.falling = { v: 0, there: false };
    await s.pause(3, () => this.weight.position.y < kids.y + 7.5);
    for (const r of kids.riders) balance.hop(r, 13);
    await s.pause(2, () => !!this.falling?.there);
    // (what goes up …)
    await s.pause(0.75);
    audio.play('slide', { vol: 0.5, pitch: 1.4 });
    await s.pause(2.5, () => adults.riders.every((r) => r.y <= adults.y + 0.01));
    await s.pause(0.35);
    judge.mood = 'happy';
    const not = this.talk(RET.regel2ikke);
    for (const r of kids.riders) this.feel(r.doll, 'happy', 'cheer');
    await s.pause(1.9);
    for (const r of adults.riders) this.feel(r.doll, 'stern');
    this.stamp(T.stempel);
    audio.setIntensity(0.35, 0.4);
    await not;
    await s.pause(1.3);
    this.setCard(null);
  }

  /** 3. Two who play together have to work together. */
  private async shouting(): Promise<void> {
    const { s, lens, balance } = this;
    const { audio } = this.show;
    const pair = (t: TeamId): Rider[] => {
      const all = balance.pans[t].riders;
      const i = Math.max(0, Math.floor((all.length - 2) / 2));
      return all.slice(i, i + 2);
    };
    // (while nobody looks, the weight is taken away)
    this.falling = null;
    this.weight.visible = false;
    balance.settle();
    for (const r of balance.riders) this.feel(r.doll, 'neutral');
    const close = (t: TeamId) => {
      const x = side(t) * ARM + pair(t).reduce((a, r) => a + r.x, 0) / pair(t).length;
      lens.cut(shot([x + side(t) * -0.9, 4.9, 16.4], [x, 4.75, 1], 25.5), shot([x + side(t) * 0.4, 4.9, 15], [x, 4.8, 1], 25), 9, E.outCubic);
    };
    close('kids');
    this.setCard(2);
    /** Nose to nose. */
    const face = (t: TeamId, on: boolean) => {
      const p = pair(t);
      if (p.length < 2) return;
      p[0].turn = on ? 1.05 : 0;
      p[1].turn = on ? -1.05 : 0;
    };
    const shout = async (t: TeamId, i: number, text: string, secs: number): Promise<void> => {
      const r = pair(t)[i];
      if (!r) return;
      this.feel(r.doll, 'angry', i ? 'point' : 'arms');
      balance.hop(r, 4.6);
      r.doll.jolt(6);
      audio.play('shout', { pitch: (t === 'kids' ? 1.6 : 0.85) * (i ? 0.88 : 1.08), vol: 0.8 });
      lens.shake(0.16);
      const p = this.view.project(r.doll.root.position.clone().add(V((i ? 1 : -1) * 0.3, r.doll.size * 1.62, 0.6)));
      const box = this.shout(text, i, p.x, p.y);
      await s.pause(secs);
      this.away(box, 180);
      r.doll.fig.play('idle');
    };
    const talk = this.talk(RET.regel3);
    await s.pause(2.7);
    for (const r of pair('kids')) {
      balance.hop(r, 5);
      this.feel(r.doll, 'happy', 'clap');
    }
    await talk;
    face('kids', true);
    audio.setIntensity(0.1, 0.2);
    await shout('kids', 0, T.råb[0][0], 1.15);
    await shout('kids', 1, T.råb[0][1], 0.8);
    this.judge.bang();
    await s.pause(0.25);
    lens.shake(0.7);
    for (const r of balance.riders) {
      balance.hop(r, 4);
      this.feel(r.doll, 'wow');
    }
    face('kids', false);
    await s.pause(0.25);
    await this.talk(RET.regel3pænt, true);
    // all right, then
    face('kids', true);
    await s.pause(0.25);
    audio.setIntensity(0.6, 0.3);
    await shout('kids', 0, T.råb[1][0], 1.7);
    await shout('kids', 1, T.råb[1][1], 1.8);
    close('adults');
    face('adults', true);
    await s.pause(0.25);
    await shout('adults', 0, T.råb[2][0], 1.8);
    await shout('adults', 1, T.råb[2][1], 2.1);
    face('kids', false);
    face('adults', false);
    for (const r of balance.riders) this.feel(r.doll, 'happy', 'cheer');
    audio.play('cheer', { vol: 0.35 });
    audio.setIntensity(0.35, 1);
    this.setCard(null);
    await s.pause(0.7);
  }

  /** 4. The joker. */
  private async jokers(): Promise<void> {
    const { s, lens, cards, field: f, played, balance, judge } = this;
    const { audio } = this.show;
    for (const r of balance.riders) this.feel(r.doll, 'neutral');
    judge.mood = 'normal';
    lens.cut(ALL, NEAR, 9, E.outCubic);
    this.setCard(3);
    const talk = this.talk(RET.regel4);
    await s.pause(0.9);
    for (const t of TEAM_IDS) {
      cards[t].thing.rotation.set(0, 0, 0);
      cards[t].y = 7.75;
      audio.play('whoosh', { pitch: 1.2, vol: 0.4 });
      await s.pause(0.16);
    }
    await s.pause(0.75);
    audio.play('paper', { vol: 0.8 });
    void s.glide(0.55, (k) => TEAM_IDS.forEach((t) => (cards[t].thing.rotation.y = k * Math.PI)), E.inOutCubic);
    await s.pause(0.5);
    audio.play('sparkle', { vol: 0.6 });
    for (const t of TEAM_IDS) this.puff(cards[t].root.position.x, 7.8, 2.2, 14, CONFETTI);
    for (const r of balance.riders) this.feel(r.doll, 'happy', 'cheer');
    await s.pause(0.7);
    f.thing.rotation.set(0, 0, 0);
    f.y = 3.3;
    audio.play('whoosh', { pitch: 0.8, vol: 0.5 });
    await talk;
    // the children lay theirs on it
    const from = cards.kids.root.position;
    played.position.set(from.x, from.y, from.z);
    played.visible = true;
    cards.kids.snap(15);
    const to = V(1.35, f.root.position.y - 0.62, 2.62);
    const a = played.position.clone();
    audio.play('swoosh-up', { pitch: 1.3, vol: 0.5 });
    await s.glide(0.5, (k) => {
      played.position.lerpVectors(a, to, k);
      played.position.y += Math.sin(k * Math.PI) * 1.4;
      played.position.z += Math.sin(k * Math.PI) * 1.6;
      played.rotation.set(0, Math.PI * (1 + k * 2), -0.22 * k);
      played.scale.setScalar(lerp(1, 0.66, k));
    }, E.inQuad);
    audio.play('slap', { vol: 0.9 });
    lens.shake(0.35);
    this.puff(1.35, 2.6, 2.8, 10);
    // (it's glued to the field from here on)
    f.thing.attach(played);
    await s.pause(0.25);
    const twice = this.talk(RET.regel4dobbelt);
    await s.pause(0.75);
    audio.play('swoosh-up', { vol: 0.6 });
    await s.glide(1.05, (k) => (f.thing.rotation.x = -k * Math.PI * 5), E.outBack);
    audio.play('coin', { vol: 0.8 });
    audio.play('tada', { vol: 0.6 });
    this.puff(0, 3.6, 3, 46, CONFETTI);
    for (const r of balance.pans.kids.riders) {
      balance.hop(r, 6);
      this.feel(r.doll, 'star', 'cheer');
    }
    for (const r of balance.pans.adults.riders) this.feel(r.doll, 'wow', 'clap');
    await twice;
    await s.pause(0.8);
    this.setCard(null);
    for (const h of [f, cards.adults]) h.y = 17;
    audio.play('svup', { pitch: 0.9, vol: 0.5 });
    await s.pause(0.35);
  }

  /** 5. Far behind. */
  private async sinking(): Promise<void> {
    const { s, lens, sea, balance, judge } = this;
    const { audio } = this.show;
    const { adults, kids } = balance.pans;
    for (const r of balance.riders) this.feel(r.doll, 'neutral');
    audio.setMusic(null, 0.3);
    this.setCard(4);
    const talk = this.talk(RET.regel5);
    lens.go(shot([1.6, 4.4, 33], [0.9, 4.0, 0], 23.6), 2.4);
    sea.level = 1;
    audio.play('wave', { vol: 0.8 });
    balance.stiff = 7;
    balance.damp = 3.4;
    balance.to = -1;
    for (const r of adults.riders) this.feel(r.doll, 'scream', 'arms');
    for (const r of kids.riders) this.feel(r.doll, 'happy', 'laugh');
    await s.pause(1.5);
    // who's that?
    sea.finT = 0;
    judge.mood = 'wow';
    s.aside(async () => {
      for (const gap of [0.62, 0.58, 0.5, 0.42, 0.34, 0.28, 0.24, 0.2]) {
        audio.play('drum', { pitch: 0.62, vol: 0.85 });
        await s.pause(gap * 0.36);
        audio.play('drum', { pitch: 0.55, vol: 0.55 });
        await s.pause(gap * 0.64);
      }
    });
    await talk;
    await s.pause(1.2, () => sea.finT > 2.7);
    for (const r of adults.riders) balance.hop(r, 7.5);
    audio.play('ooh', { vol: 0.5 });
    await s.pause(0.5);
    // help from above
    const { ring } = sea;
    ring.visible = true;
    ring.position.set(ARM - 0.4, 17, 2.15);
    audio.play('slide', { pitch: 0.8, vol: 0.5 });
    const joker5 = this.talk(RET.regel5joker);
    await s.glide(1.25, (k) => {
      ring.position.y = lerp(17, RING, k);
      ring.rotation.z = Math.sin(k * 9) * 0.14 * (1 - k * 0.5);
    }, E.outBounce);
    audio.play('tada', { vol: 0.7 });
    audio.setMusic('ret', 0.1);
    audio.setIntensity(0.85, 0);
    this.puff(ARM - 0.4, RING, 3, 40, CONFETTI);
    for (const r of adults.riders) {
      balance.hop(r, 6);
      this.feel(r.doll, 'star', 'cheer');
    }
    for (const r of kids.riders) this.feel(r.doll, 'wow');
    judge.mood = 'happy';
    await joker5;
    // and up they come
    balance.to = 0;
    sea.level = 0;
    audio.play('splash', { vol: 0.5 });
    lens.go(ALL, 1.6);
    await s.pause(0.8);
    void s.glide(0.8, (k) => (ring.position.y = lerp(RING, 18, k)), E.inCubic);
    this.setCard(null);
    await s.pause(0.85);
    ring.visible = false;
    balance.stiff = 26;
    balance.damp = 2.6;
  }

  /** 6. And who's the judge? */
  private async judging(): Promise<void> {
    const { s, lens, judge, lever, balance, theatre } = this;
    const { audio } = this.show;
    audio.setIntensity(0.35, 0.5);
    for (const r of balance.riders) this.feel(r.doll, 'neutral');
    this.setCard(5);
    judge.mood = 'happy';
    lens.cut(JUDGE, JUDGE2, 13, E.outCubic);
    await this.talk(LINES.fairRule6);
    judge.bang();
    await s.pause(0.35);
    let at = 0;
    const clock = s.each((dt) => (at += dt));
    const oath = this.talk(LINES.fair2);
    const until = (t: number) => s.pause(12, () => at >= t || !this.show.kurt.speaking);
    await until(3.1);
    // … round the corner
    audio.setIntensity(0.1, 0.2);
    lever.snap(0);
    lever.show(true);
    this.setCard(null);
    theatre.hung.visible = false;
    lens.cut(BEHIND, BEHIND2, 5.5, E.inOutCubic);
    audio.play('squeak', { pitch: 0.7, vol: 0.35 });
    judge.mood = 'sly';
    await until(4.7);
    lever.to = 1;
    audio.play('clack', { pitch: 1.2, vol: 0.7 });
    balance.slam('kids', 0.7);
    await until(6.3);
    // (somebody has noticed something)
    this.stare('stern', Math.PI);
    await oath;
    clock();
    await s.pause(0.45);
    judge.turn = 0.5;
    judge.mood = 'wow';
    lever.to = 2;
    audio.play('clunk', { pitch: 1.1 });
    audio.play('crickets', { vol: 0.4 });
    await s.pause(1.05);
  }

  /** The court is adjourned. In Danish it's "lifted". */
  private async lifted(): Promise<void> {
    const { s, lens, judge, lever, balance, theatre } = this;
    const { audio } = this.show;
    lens.cut(ALL, NEAR, 6, E.outCubic);
    this.stare(null);
    lever.show(false);
    theatre.hung.visible = true;
    judge.turn = 0;
    theatre.party(6);
    audio.setIntensity(1, 0);
    audio.play('hooter', { vol: 0.5 });
    // everybody up and down
    balance.stiff = 90;
    balance.damp = 1.6;
    for (const r of balance.riders) this.feel(r.doll, 'scream', 'shock');
    for (let i = 0; i < 5; i++) {
      balance.to = i % 2 ? -1 : 1;
      const p = balance.pans[i % 2 ? 'kids' : 'adults'];
      await s.pause(0.17);
      for (const r of p.riders) balance.toss(r, 9 + Math.random() * 3 + i * 0.6, Math.random() < 0.5 ? 1 : -1);
      audio.play('boing', { pitch: 0.8 + i * 0.12, vol: 0.5 });
      await s.pause(0.33);
    }
    balance.to = 0;
    balance.stiff = 26;
    balance.damp = 4;
    const talk = this.talk(RET.hævet);
    await s.pause(1.5, () => balance.riders.every((r) => r.y <= balance.pans[r.doll.team].y + 0.01));
    judge.bang();
    await s.pause(0.3);
    this.setTitle(T.hævet);
    audio.play('fanfare', { vol: 0.7 });
    this.bits.emit(V(0, 11.5, 2), { count: 260, jitter: 9, vel: V(0, -1, 0.5), spread: 2.4, colors: CONFETTI, size: [0.22, 0.42], life: [3, 5], gravity: 2.4, drag: 1.2 });
    // … and it's true
    await s.pause(0.35);
    for (const r of balance.riders) this.feel(r.doll, 'happy', 'wave');
    balance.carried = true;
    audio.play('roll', { vol: 0.6, pitch: 1.1 });
    void s.glide(2.6, (k) => (balance.up = k * 16), E.inCubic);
    await s.pause(1.5);
    judge.mood = 'away';
    await talk;
    audio.play('pop', { pitch: 0.6 });
    void s.glide(0.35, (k) => (judge.rise = 1 - k), E.linear);
    await s.pause(0.5);
    lens.go(CLOSED, 2);
    await s.glide(1.6, (k) => (theatre.open = 1 - k), E.linear);
    audio.setIntensity(0.35, 1);
    await s.pause(0.3);
  }

  // ═════════════════════════════ helpers ═════════════════════════════

  private feel(d: Doll, mood: Mood, play: Emote = 'idle'): void {
    d.fig.mood(mood);
    d.fig.play(play);
  }

  /** Everybody turns to the judge (`turn`: right round) and looks at him like that – or back to the front. */
  private stare(mood: Mood | null, turn = 1.9): void {
    for (const r of this.balance.riders) {
      r.turn = mood ? -side(r.doll.team) * (turn > 3 ? Math.PI - 0.35 : turn) : 0;
      this.feel(r.doll, mood ?? 'neutral');
      this.balance.hop(r, 2.2);
    }
  }

  /** Kurt says something. `words`: it's also written beside him (what stands on the rule's card isn't). */
  private talk(line: string, words = false): Promise<void> {
    let done = false;
    if (words) this.write(line);
    void this.show.kurt.say(line, { look: 'none', bubble: false }).then(() => (done = true));
    return calm(
      this.s.pause(60, () => done).then(() => {
        if (words) this.write(null);
      }),
    );
  }
  private write(text: string | null): void {
    this.words?.remove();
    this.words = null;
    if (!text) return;
    // (in a close-up of somebody else he's up in the corner)
    const near = this.lens.shot.pos.z < 20;
    this.words = el('div', `fp-say${near ? ' near' : ''}`, esc(text));
    this.layer.appendChild(this.words);
  }

  private setTitle(text: string | null): void {
    this.title = this.swap(this.title, 350);
    if (text) this.layer.appendChild((this.title = cutLetters(text)));
  }
  private setCard(i: number | null): void {
    this.card = this.swap(this.card, 350);
    if (i === null) return;
    const [icon, rule, small] = T.regler[i];
    this.card = el('div', `fp-card${i % 2 ? ' odd' : ''}`, `<u>${esc(T.regel)} ${i + 1}</u><div class="ic">${icon}</div><div><b>${esc(rule)}</b>${small ? `<small>${esc(small)}</small>` : ''}</div>`);
    this.layer.appendChild(this.card);
    this.show.audio.play('paper', { vol: 0.6 });
  }
  private swap(old: HTMLElement | null, ms: number): null {
    if (old) {
      old.classList.add('out');
      window.setTimeout(() => old.remove(), ms);
    }
    return null;
  }
  /** Something that lies on top of the picture for a moment. */
  private note(box: HTMLElement): HTMLElement {
    this.notes.add(box);
    this.layer.appendChild(box);
    return box;
  }
  private away(box: HTMLElement, ms: number): void {
    this.notes.delete(box);
    if (ms) this.swap(box, ms);
    else box.remove();
  }

  /** A bubble with a temper. Its tail points at a mouth, at x, y on the screen. */
  private shout(text: string, i: number, x: number, y: number): HTMLElement {
    const [w, h, top] = [760, 330, 56];
    const left = i ? 1920 - 150 - w : 150;
    // (the bubble's own measure: its half width and half height are 1)
    const [tx, ty] = [(x - left - w / 2) / (w / 2), (y - top - h / 2) / (h / 2)];
    const tail = Math.atan2(ty, tx);
    const far = Math.max(1.15, Math.hypot(tx, ty) * 0.9);
    const n = 15;
    const pts = [...Array(n * 2)].map((_, k) => {
      const a = tail + (k / (n * 2)) * Math.PI * 2;
      const r = k === 0 ? far : k % 2 ? 0.8 : 0.94 + ((k * 7) % 5) * 0.03;
      return `${(50 + Math.cos(a) * 50 * r).toFixed(1)},${(50 + Math.sin(a) * 50 * r).toFixed(1)}`;
    });
    return this.note(el('div', `fp-shout ${i ? 'r' : 'l'}`, `<svg viewBox="0 0 100 100" preserveAspectRatio="none"><polygon points="${pts.join(' ')}" fill="#fff" stroke="#3a2168" stroke-width="1.6" stroke-linejoin="round" vector-effect="non-scaling-stroke"/></svg><span>${esc(text)}</span>`));
  }

  /** Bang! */
  private stamp(text: string): void {
    const box = this.note(el('div', 'fp-stamp', esc(text)));
    window.setTimeout(() => {
      this.show.audio.play('stamp', { vol: 1 });
      this.lens.shake(0.55);
    }, 130);
    window.setTimeout(() => this.away(box, 320), 1900);
  }

  private puff(x: number, y: number, z: number, count: number, colors: string[] = ['#fffaf0', '#e9dcc4', '#d9c7a4']): void {
    this.bits.emit(V(x, y, z), { count, jitter: 0.5, vel: V(0, 3.4, 1.2), spread: 5, colors, size: [0.16, 0.34], life: [0.9, 2], gravity: 8, drag: 1.6 });
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    if (!this.lens) return;
    const { kurt, audio } = this.show;
    const { balance, weight: w } = this;
    const pulse = audio.pulse();
    const beat = audio.beats() ?? this.time * 1.9;
    this.s.update(dt);
    this.dropWeight(dt);
    balance.update(dt);
    if (this.falling?.there) w.position.set(balance.pans.kids.root.position.x, balance.pans.kids.y, FRONT - 0.05);
    Doll.budget = 1;
    for (const d of this.dolls) d.update(dt, beat);
    this.judge.update(dt, kurt.speaking, kurt.mouth);
    for (const h of [this.board, this.field, this.cards.kids, this.cards.adults]) h.update(dt);
    this.sea.update(dt);
    this.lever.update(dt, V(0.9, DESK - 0.45, -1.35));
    this.theatre.update(dt, pulse);
    this.bits.update(dt);
    this.lens.update(dt);
  }

  private dropWeight(dt: number): void {
    const f = this.falling;
    if (!f || f.there) return;
    const { balance, weight: w } = this;
    const { kids, adults } = balance.pans;
    f.v += 74 * dt;
    w.position.y -= f.v * dt;
    if (w.position.y > kids.y) return;
    f.there = true;
    const { audio } = this.show;
    audio.play('boom', { vol: 0.8 });
    audio.play('clunk', { pitch: 0.55 });
    this.lens.shake(1.2);
    this.puff(kids.root.position.x, kids.y + 0.4, FRONT + 1.6, 60);
    balance.to = 1;
    balance.slam('kids', 12);
    for (const r of kids.riders) r.base = WEIGHT;
    adults.riders.forEach((r, i) => {
      balance.toss(r, 20 + i * 1.7, (i % 2 ? -1 : 1) * (1 + (i % 3 ? 1 : 0)));
      this.feel(r.doll, 'scream', 'arms');
    });
  }

  next(): boolean {
    if (this.over) return false;
    this.show.kurt.skip();
    this.s.skip();
    return true;
  }

  exit(): void {
    const { audio } = this.show;
    this.s.stop();
    audio.setIntensity(DEFAULT_INTENSITY, 0);
    for (const d of this.dolls) d.dispose();
    this.theatre?.dispose();
    this.view?.dispose();
    quality.settle();
  }
}
