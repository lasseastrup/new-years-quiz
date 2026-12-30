import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KURVE, KURVE_TEKST, UDFORDRINGER } from '../../content/spil/kurve.ts';
import { BTN_COLORS, type PadEvent } from '../../engine/input.ts';
import { TEAM_IDS, otherTeam } from '../../engine/state.ts';
import { clamp, ease, esc, formatPoints, lerp, rand, shuffle } from '../../engine/util.ts';
import type { Figure } from '../../figures/figure.ts';
import { figureOf } from '../../figures/portrait.ts';
import { Disco } from './disco.ts';
import { FortuneWheel, HUB_Y, R, fields, underpants, type Field } from './fortune.ts';
import { BOX } from '../tivoli/boxes.ts';
import { putSkates, SKATE_LIFT } from '../tivoli/skates.ts';
import type { Cube } from './homes.ts';
import { Stage3D, V } from './stage3d.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The wheel of fortune falls out of the sky, and all the boxes jump out of the
//  attractions and land in a heap.
//  Each team pulls it back and lets go, and it stops where it stops
//  (see spin.ts). When both have had a go, it runs away.
// ─────────────────────────────────────────────────────────────────────────────

const AT = V(0, 0, 6.5);
/** How far to each side the family stands. */
const SIDE: Record<TeamId, number> = { kids: -6.1, adults: 6.1 };
const WIDE = { pos: V(0, 6.7, 23.2), look: V(0, 6.35, 6.5) };
const CLOSE = { pos: V(1.5, 10.1, 14.2), look: V(0.05, 9.05, 6.8) };
/** So long the wheel waits for somebody to touch it. */
const PATIENCE = 15;
/** How big the two of them are, and so how high up their skates lift them. */
const SIZE = 1.55;
const FEET = SKATE_LIFT * SIZE;

/** A box in the heap: where it lies, how it's turned, and how high it jumps when there's a dance. */
interface Fallen {
  at: THREE.Vector3;
  turn: THREE.Vector3;
  leap: number;
}
/** Where a box lands. Five at the bottom and five on top of them, as they came; those from the top row end up all over the place. */
function heap(c: Cube): Fallen {
  /** How high the middle of a box is when it's tilted so much. */
  const half = (tilt: number) => Math.abs(Math.sin(tilt)) * (BOX.w / 2) + Math.abs(Math.cos(tilt)) * (BOX.h / 2);
  const some = (k: number) => rand(-k, k);
  if (c.row > 0) {
    const low = c.row === 2;
    // (now and then one is upside down)
    const tilt = Math.random() < 0.3 ? Math.PI : 0;
    return { at: V((c.col - 2) * 4.36 + some(0.22) - 0.15, BOX.h * (low ? 0.5 : 1.5), 3.05 + some(low ? 0.2 : 0.35)), turn: V(0, some(0.13), tilt), leap: low ? 0.35 : 0.8 };
  }
  const tilt = [-0.12, 0.3, 0.5, -Math.PI / 2 + 0.07, -0.3][c.col];
  // (one of them gets caught in the flag of the tent)
  if (c.col === 2) return { at: V(0.5, 14.5, 1.9), turn: V(0.1, 0.15, tilt), leap: 0.25 };
  const x = [-9.5, -5.2, 0, 1.4, 6.3][c.col];
  return { at: V(x, BOX.h * 2 + half(tilt), 3.1), turn: V(0, some(0.2), tilt), leap: 1.3 };
}

export class Wheel extends Stage3D {
  private wheel = new FortuneWheel(fields(KURVE_TEKST.wheelFields));
  private figs = {} as Record<TeamId, Figure>;
  private disco = new Disco(AT);
  private pants: THREE.Group | null = null;
  private dares = shuffle([...UDFORDRINGER]);
  /** Whose turn it is, and how far they've got. */
  private team: TeamId = 'kids';
  private mode: 'none' | 'wait' | 'pull' | 'spin' = 'none';
  private pull = 0;
  private strength = 0;
  private from = 0;
  private lastTick = 0;
  private near = false;
  private waited = 0;
  private hosted: (() => void) | null = null;
  private dancing = false;
  private danced = false;
  private readonly fallen = new Map<string, Fallen>();
  private bots = new URLSearchParams(location.search).has('bots');

  protected async script(): Promise<void> {
    const { show, wheel } = this;
    const kurt = show.kurt3d;
    const cubes = this.home.cubes();
    wheel.sign(KURVE_TEKST.wheelTitle);
    wheel.root.position.copy(AT).setY(70);
    this.set.add(wheel.root, this.disco.root);
    for (const t of TEAM_IDS) {
      const f = (this.figs[t] = figureOf(show.state, { team: t, index: show.state.teams[t].lineup[0] ?? 0 }));
      f.root.scale.setScalar(SIZE);
      putSkates(f);
      f.root.position.set(SIDE[t] * 3.1, FEET, 8);
      f.ring.visible = f.shadow.visible = false;
      this.set.add(f.root);
    }
    this.ready();
    this.home.meter(false);
    show.audio.setIntensity(0.1, 1);
    // the rest of the family gets out of the way, and watches
    const { crew } = this.home.fair;
    crew.watch(8.1, 5.6, [0, 6, 7], TEAM_IDS.map((team) => ({ team, index: show.state.teams[team].lineup[0] ?? 0 })));

    // ── out of the sky ──
    kurt.setMood('happy', 4);
    kurt.eyeLook.set(-0.3, 0);
    const line = this.say(KURVE.wheel0, { bubble: false });
    line.catch(() => {});
    void this.cam(V(1.5, 4.6, 23), V(-0.5, 8.6, 2), 3);
    await line;
    this.say(KURVE.wheel1, { bubble: false }).catch(() => {});
    kurt.puppet({ armL: [0.6, 0.2, 1.2], armR: [2.7, 0.2, 1.2], lean: -0.1, roll: 0, turn: 0, nod: -0.4 });
    kurt.eyeLook.set(-0.5, 0.9);
    void this.cam(V(1, 3.4, 24), V(0, 14.5, 2), 0.7);
    this.sound('whistle', { pitch: 0.55, vol: 0.9 });
    await this.wait(0.55);
    void this.cam(WIDE.pos, WIDE.look, 0.95, ease.inCubic);
    await this.tl.tween(0.95, (k) => (wheel.root.position.y = 70 * (1 - k)), ease.inQuad);
    this.land(cubes);
    kurt.puppet(null);
    kurt.setMood('wow', 2.5);
    await this.tl.tween(0.9, (k) => {
      const s = 1 - 0.24 * Math.exp(-k * 5) * Math.cos(k * 19);
      wheel.root.scale.set(2 - s, s, 1);
    }, ease.linear);
    wheel.root.scale.setScalar(1);
    this.sound('tada');
    show.audio.setMusic('disko', 0.2);
    show.audio.setIntensity(0.45, 0);

    // ── the family ──
    for (const t of TEAM_IDS) void this.hop(this.figs[t], V(SIDE[t], FEET, 8), t === 'kids' ? 0 : 0.25);
    await this.wait(1.2);
    const first = show.state.trailing(1) ?? 'kids';
    this.say(KURVE.wheel2, { bubble: false }).catch(() => {});
    await this.go(first);
    this.say(KURVE.wheelNext, { bubble: false }).catch(() => {});
    await this.go(otherTeam(first));

    await this.escape(cubes);
  }

  // ── the landing ──

  private land(cubes: Cube[]): void {
    this.thump(AT.clone().add(V(0, 0.4, 0.8)), 2.6);
    for (const x of [-4, 4]) this.thump(AT.clone().add(V(x, 0.3, 0.6)), 1.3);
    this.sound('gong', { pitch: 1.2 });
    this.rumble(1, 1, 500);
    this.home.fair.crowd.cheer('all', 1);
    this.home.fair.crew.react('shock', 1.6, 'wow');
    for (const c of cubes) {
      this.home.hold(c, true);
      const m = c.mesh;
      const p0 = m.position.clone();
      const r0 = m.rotation.clone();
      const spot = heap(c);
      this.fallen.set(c.key, spot);
      const { at: to, turn } = spot;
      const secs = rand(1.0, 1.3);
      // (the lowest ones first: the others land on top of them)
      const delay = (2 - c.row) * 0.17 + Math.abs(c.col - 2) * 0.03;
      const hung = to.y > p0.y;
      void this.tl.tween(secs, (k) => {
        const air = clamp(k / 0.3636);
        // out of the shelf first, and then down
        const out = clamp(k * 2.6);
        const high = hung ? ease.outBack(k) : ease.outBounce(clamp((k - 0.08) / 0.92));
        m.position.set(lerp(p0.x, to.x, ease.outQuad(k)), lerp(p0.y, to.y, high) + (hung ? 0 : Math.sin(air * Math.PI) * 0.9), lerp(p0.z, to.z, ease.outQuad(out)) + Math.sin(k * Math.PI) * 1.6);
        const r = ease.outCubic(k);
        m.rotation.set(lerp(r0.x, turn.x - (hung ? 0 : Math.PI * 2), r), lerp(r0.y, turn.y, r), lerp(r0.z, turn.z, r));
        m.scale.setScalar(1);
      }, ease.linear, delay);
      void this.wait(delay + secs * 0.3636).then(() => {
        this.sound('crunch', { pitch: rand(0.7, 1.1), vol: 0.35 });
        if (to.y < 3) this.snow.emit(V(to.x, 0.3, to.z + 1.2), { count: 6, jitter: 0.8, spread: 1.6, vel: V(0, 0.9, 0), colors: ['#cfdcff', '#aebfef'], size: [0.6, 1.2], life: [0.5, 1.1], gravity: -1, drag: 2, grow: 1.4 });
      });
    }
  }

  private async hop(f: Figure, to: THREE.Vector3, delay = 0): Promise<void> {
    const a = f.root.position.clone();
    const n = 3;
    f.play(null);
    await this.tl.tween(1.05, (k) => {
      const s = (k * n) % 1;
      f.root.position.lerpVectors(a, to, k);
      f.root.position.y = k >= 1 ? to.y : Math.sin(s * Math.PI) * 1.3;
      f.root.rotation.y = lerp(Math.sign(to.x - a.x) * 1.2, -Math.sign(to.x) * 0.45, ease.inCubic(k));
      f.animate(0, 0, k < 1 && s > 0.12 && s < 0.88);
    }, ease.linear, delay);
    f.play('idle');
  }

  // ── a turn ──

  private async go(team: TeamId): Promise<void> {
    const { wheel, show } = this;
    const col = CONFIG.teams[team].color;
    const f = this.figs[team];
    this.team = team;
    wheel.color.set(col);
    wheel.lights = 'idle';
    this.figs[otherTeam(team)].play('idle');
    show.audio.setIntensity(0.45, 0.6);
    void this.cam(V(SIDE[team] * 0.13, 6.7, 22), V(SIDE[team] * 0.1, 6.35, 6.5), 1.2, ease.inOutSine);
    // up to the wheel
    f.play(null);
    void this.hop(f, V(SIDE[team] * 0.85, FEET, 8.2));
    const name = esc(show.state.players(team)[0].name);
    const p = this.html(`fw-ask ${team}`, `<b>${name}</b><span><em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(show.input.label(team, 'A'))}</em> ${esc(KURVE_TEKST.wheelHold)}</span>`);
    p.style.setProperty('--team', col);
    await this.wait(0.5);
    this.waited = 0;
    this.pull = 0;
    this.mode = 'wait';
    if (this.bots) void this.wait(rand(0.8, 1.6)).then(() => this.grab()).then(() => this.wait(rand(0.8, 1.7))).then(() => this.letGo());
    await this.until(() => this.mode === 'spin', 60);
    p.classList.add('gone');
    void this.wait(0.4).then(() => p.remove());

    await this.until(() => wheel.spin.resting, 25);
    this.mode = 'none';
    show.hud.setVisible(true);
    const field = wheel.field;
    wheel.lights = 'win';
    wheel.color.set(field.color);
    this.sound('bell');
    show.input.rumble(team, 0.8, 0.8, 300);
    await this.wait(0.35);
    // (those who watch are glad for them, or not)
    this.home.fair.crew.react('cheer', 2.4, 'happy', team);
    this.home.fair.crew.react(field.id === 'steal' ? 'shock' : 'clap', 2.2, field.id === 'steal' ? 'wow' : 'happy', otherTeam(team));
    this.home.fair.crowd.cheer(team === 'kids' ? 0 : 1, 0.8);
    await this.win(team, field);
    f.play('idle');
    await this.wait(0.3);
  }

  private grab(): void {
    if (this.mode !== 'wait') return;
    const w = this.wheel;
    this.mode = 'pull';
    this.pull = 0;
    this.from = w.spin.angle;
    w.spin.held = true;
    w.lights = 'charge';
    this.figs[this.team].mood('effort');
    this.sound('squeak', { pitch: 0.6 });
  }
  private letGo(): void {
    if (this.mode !== 'pull') return;
    const w = this.wheel;
    this.mode = 'spin';
    this.near = false;
    w.spin.held = false;
    w.spin.speed = 4.3 + 6.4 * this.strength;
    w.lights = 'chase';
    this.sound('whoosh', { pitch: 0.8 + this.strength * 0.4, vol: 1.2 });
    this.show.input.rumble(this.team, 0.5, 0.7, 180);
    this.show.audio.setIntensity(1, 0.2);
    const f = this.figs[this.team];
    f.mood('wow');
    f.play('arms');
    const r0 = f.root.rotation.y;
    void this.tl.tween(0.4, (k) => (f.root.rotation.y = lerp(r0, this.team === 'kids' ? 0.5 : -0.5, k)));
    this.show.kurt3d.eyeLook.set(-0.8, 0.3);
    void this.cam(V(0, 6.6, 19.4), V(0, 6.0, 6.5), 1.6, ease.outCubic);
  }

  press(e: PadEvent): void {
    if (e.team === this.team && e.btn === 'A') this.grab();
  }
  onNext(): boolean {
    if (!this.hosted) return false;
    this.hosted();
    this.hosted = null;
    return true;
  }

  // ── what they win ──

  private async win(team: TeamId, field: Field): Promise<void> {
    const { show } = this;
    const f = this.figs[team];
    const o = this.figs[otherTeam(team)];
    const kurt = show.kurt3d;
    const big = field.id === 'jackpot';
    const plate = this.html(`fw-win${big ? ' gold' : ''}`, `${field.icon ? `<i>${field.icon}</i>` : ''}<b>${esc(field.id === 'points' ? `+${field.label}` : field.label)}</b>`);
    plate.style.setProperty('--c', field.color);
    const away = () => {
      plate.classList.add('gone');
      void this.wait(0.4).then(() => plate.remove());
    };
    const top = V(AT.x, HUB_Y + R, AT.z + 1);
    show.audio.setIntensity(0.5, 0.3);

    if (big) {
      // nobody believes it at first
      show.audio.setMusic(null, 0.05);
      f.play('shock');
      o.play('shock');
      kurt.setMood('wow', 8);
      this.sound('scratch');
      await this.wait(1.4);
      show.audio.setMusic('disko', 0);
      show.audio.setIntensity(1, 0);
      this.sound('tada');
      this.sound('cheer');
      this.rumble(1, 1, 1200);
      void this.cam(WIDE.pos, WIDE.look, 0.8);
      this.award(team, field.points, 960, 430);
      this.home.world.fireworks.salvo(14);
      this.disco.only = '#ffc21f';
      void this.tl.tween(0.5, (k) => (this.disco.k = k));
      f.play('jump');
      o.play('clap');
      for (let i = 0; i < 26; i++) {
        void this.wait(i * 0.11).then(() => {
          this.bits.emit(V(rand(-10, 10), 15, rand(4, 10)), { count: 16, jitter: 1.4, spread: 2, vel: V(0, -2, 0), colors: ['#ffd23f', '#ffb01c', '#fff3b0'], size: [0.16, 0.34], life: [1.6, 2.6], gravity: -7, drag: 0.6 });
          if (i % 3 === 0) this.sound('coin', { pitch: rand(0.9, 1.5), vol: 0.7 });
        });
      }
      await this.say(KURVE.wheelJackpot, { bubble: false });
      await this.wait(1.6);
      void this.tl.tween(0.8, (k) => (this.disco.k = 1 - k));
      away();
      return;
    }

    await this.wait(0.75);
    void this.cam(WIDE.pos, WIDE.look, 0.9);
    // (where they are when the camera is back)
    const px: Record<TeamId, number> = { kids: 480, adults: 1440 };
    const x = px[team];
    switch (field.id) {
      case 'points':
        f.mood('star', 4);
        f.play('jump');
        o.play('clap');
        this.gold(top, f);
        await this.wait(0.5);
        this.award(team, field.points, x, 440);
        await this.say(KURVE.wheelPoints, { bubble: false });
        break;

      case 'all':
        for (const t of TEAM_IDS) this.figs[t].play('jump');
        for (const t of TEAM_IDS) {
          this.gold(top, this.figs[t]);
          this.award(t, field.points, px[t], 440);
        }
        await this.say(KURVE.wheelAll, { bubble: false });
        break;

      case 'joker': {
        const card = this.html('fw-card', '<b>🃏</b>');
        this.sound('swoosh-up');
        const a = this.on2D(top);
        const b = team === 'kids' ? { x: 110, y: 130 } : { x: 1810, y: 130 };
        f.play('cheer');
        await this.tl.tween(0.9, (k) => (card.style.transform = `translate(${a.x}px, ${lerp(a.y, 520, k)}px) translate(-50%, -50%) rotateY(${(1 - k) * 720}deg) scale(${lerp(0.1, 1, k)})`), ease.outBack);
        const line = this.say(KURVE.wheelJoker, { bubble: false });
        line.catch(() => {});
        await this.wait(1.1);
        await this.tl.tween(0.6, (k) => (card.style.transform = `translate(${lerp(a.x, b.x, k)}px, ${lerp(520, b.y, k)}px) translate(-50%, -50%) rotate(${k * 360}deg) scale(${lerp(1, 0.12, k)})`), ease.inCubic);
        card.remove();
        show.state.teams[team].jokers++;
        show.state.save();
        show.hud.pulse(team);
        this.sound('sparkle');
        await line;
        break;
      }

      case 'steal': {
        f.mood('scream', 5);
        f.play('laugh');
        o.play('shock');
        const other = otherTeam(team);
        const n = Math.min(field.points, Math.max(0, show.state.teams[other].score));
        const from = o.root.position.clone().add(V(0, 3.4, 0.6));
        const to = f.root.position.clone().add(V(0, 3.4, 0.6));
        const say = this.say(KURVE.wheelSteal, { bubble: false });
        say.catch(() => {});
        for (let i = 0; i < 9; i++) {
          void this.wait(i * 0.12).then(() => this.coin(from, to, 0.9));
        }
        show.state.addScore(other, -n);
        show.hud.pulse(other);
        this.pop(`−${formatPoints(n)}`, px[other], 440, CONFIG.teams[other].color);
        await this.wait(1);
        this.award(team, n, x, 440);
        o.mood('angry', 4);
        o.play('sad');
        await say;
        break;
      }

      case 'pants': {
        const p = (this.pants = underpants());
        this.home.world.shadows(p);
        this.set.add(p);
        f.play(null);
        f.pose({ hx: -0.6 }, 1);
        f.mood('wow', 3);
        this.sound('whistle', { pitch: 0.8 });
        const head = f.head.getWorldPosition(V());
        const r = V(rand(4, 7), 2, rand(2, 4));
        await this.tl.tween(1.05, (k) => {
          p.position.set(head.x, lerp(30, head.y + 1.0, k), head.z);
          p.rotation.set(r.x * (1 - k), r.y * (1 - k), r.z * (1 - k));
        }, ease.inQuad);
        // on the head, with both ears out of the leg holes
        f.head.add(p);
        p.position.set(0, 0.74, 0.04);
        p.rotation.set(0.1, 0, 0.12);
        p.scale.set(0.64, 0.62, 1.12);
        this.sound('gong', { pitch: 1.9 });
        this.sound('bump');
        show.input.rumble(team, 1, 0.6, 350);
        this.home.rig.shake(0.5);
        f.mood('dizzy', 5);
        f.play('dizzy');
        o.play('laugh');
        void this.tl.tween(0.5, (k) => (f.body.scale.y = 1 - 0.35 * Math.exp(-k * 6) * Math.cos(k * 22)), ease.linear);
        const say = this.say(KURVE.wheelPants, { bubble: false });
        say.catch(() => {});
        await this.wait(1.1);
        this.award(team, field.points, x, 440);
        await say;
        break;
      }

      case 'dare':
        await this.dare(team, field, away);
        this.award(team, field.points, 960, 470);
        f.play('jump');
        o.play('clap');
        await this.wait(1.6);
        return;

      case 'dance':
        await this.dance(team, away);
        this.award(team, field.points, x, 440);
        f.play('cheer');
        await this.wait(1.6);
        return;
    }
    await this.wait(0.5);
    away();
  }

  /** Something the whole team has to do in the living room. The host decides when it's done. */
  private async dare(team: TeamId, field: Field, away: () => void): Promise<void> {
    this.show.audio.setIntensity(0.25, 0.6);
    this.figs[team].mood('wow', 3);
    this.figs[team].play('shock');
    const line = this.say(KURVE.wheelDare, { bubble: false });
    line.catch(() => {});
    await this.wait(0.5);
    away();
    const text = this.dares.pop()!;
    const card = this.html('fw-dare', `<small>${esc(KURVE_TEKST.wheelDare)}</small><b>${esc(text)}</b><i>+${field.points}</i><u>${esc(KURVE_TEKST.wheelDone)}</u>`);
    card.style.setProperty('--team', CONFIG.teams[team].color);
    this.sound('paper');
    await line;
    this.show.audio.setIntensity(0.6, 1);
    this.figs[team].play('idle');
    this.figs[otherTeam(team)].play('laugh');
    await new Promise<void>((done) => {
      this.hosted = done;
      if (this.bots) void this.wait(3).then(() => this.onNext());
    });
    this.sound('stamp');
    card.classList.add('done');
    await this.wait(0.5);
    card.remove();
  }

  private async dance(team: TeamId, away: () => void): Promise<void> {
    const { show, wheel } = this;
    const f = this.figs[team];
    const o = this.figs[otherTeam(team)];
    const line = this.say(KURVE.wheelDance, { bubble: false });
    line.catch(() => {});
    f.play('jump');
    await line;
    away();
    show.audio.setMusic('disko', 0);
    show.audio.setIntensity(1, 0);
    this.dancing = true;
    this.dusk(0.6, 0.5);
    this.disco.only = null;
    void this.tl.tween(1.1, (k) => (this.disco.k = k), ease.outBack);
    const moves = ['disco', 'floss', 'twist', 'dab', 'arms'] as const;
    // off the wheel and onto the dance floor
    void this.hop(f, V(SIDE[team] * 0.42, FEET, 11.4)).then(() => f.play('disco'));
    void this.hop(o, V(-SIDE[team] * 0.42, FEET, 11.4), 0.1).then(() => o.play('twist'));
    void this.cam(V(-5.2, 3.1, 20.6), V(0, 4.6, 8), 3.6, ease.inOutSine).then(() => this.cam(V(5.2, 4.6, 21.4), V(0, 4.9, 8), 7.5, ease.inOutSine));
    for (let i = 0; i < 6; i++) {
      if (i) {
        f.play(moves[i % moves.length]);
        o.play(moves[(i + 2) % moves.length]);
      }
      if (i % 2) show.kurt3d.twirl();
      this.bits.emit(V(rand(-5, 5), 11, 8), { count: 60, jitter: 2, spread: 5, vel: V(0, 3, 0), colors: ['#ff3d7a', '#ffd23f', '#3df5ff', '#8dff57', '#c18bff'], size: [0.12, 0.26], life: [1.6, 3], gravity: -5, drag: 1.4 });
      await this.wait(1.95);
    }
    // and stop!
    show.audio.setMusic(null, 0.02);
    this.sound('scratch');
    this.dancing = false;
    this.disco.k = 0;
    this.dusk(1, 0.1);
    f.play('dab');
    f.beatFree = o.beatFree = false;
    wheel.lights = 'idle';
    void this.cam(WIDE.pos, WIDE.look, 1);
    await this.wait(1.1);
    f.beatFree = o.beatFree = true;
    void this.hop(f, V(SIDE[team], FEET, 8));
    void this.hop(o, V(-SIDE[team], FEET, 8), 0.12);
    show.audio.setMusic('disko', 0.3);
    show.audio.setIntensity(0.5, 0);
  }

  /** Gold jumps out of the wheel and over to somebody. */
  private gold(from: THREE.Vector3, f: Figure): void {
    const to = f.root.position.clone().add(V(0, 3.6, 0.5));
    for (let i = 0; i < 11; i++) void this.wait(i * 0.07).then(() => this.coin(from, to, 0.75));
  }
  private coin(from: THREE.Vector3, to: THREE.Vector3, secs: number): void {
    const at = V();
    const side = rand(-0.8, 0.8);
    const high = rand(1.6, 3.4);
    this.sound('coin', { pitch: rand(0.9, 1.4), vol: 0.45 });
    void this.tl.tween(secs, (k) => {
      at.lerpVectors(from, to, k);
      at.y += Math.sin(k * Math.PI) * high;
      at.z += Math.sin(k * Math.PI) * side;
      this.glow.emit(at, { count: 3, jitter: 0.08, spread: 0.3, colors: ['#ffd23f', '#ffb01c', '#fff3b0'], size: [0.25, 0.55], life: [0.15, 0.4], gravity: -2, drag: 1 });
    }, ease.linear).then(() => this.glow.emit(to, { count: 6, jitter: 0.2, spread: 2.4, colors: ['#ffd23f', '#ffffff'], size: [0.15, 0.4], life: [0.2, 0.5], gravity: -4, drag: 1 }));
  }

  // ── the wheel has had enough ──

  private async escape(cubes: Cube[]): Promise<void> {
    const { show, wheel } = this;
    show.audio.setMusic(null, 0.6);
    await this.wait(0.5);
    // it wriggles itself loose …
    this.sound('squeak', { pitch: 0.7 });
    this.sound('crackle', { delay: 0.25 });
    for (const t of TEAM_IDS) this.figs[t].mood('wow', 4);
    await this.tl.tween(0.6, (k) => wheel.disc.rotation.set(0, Math.sin(k * 26) * 0.09 * k, wheel.disc.rotation.z + Math.sin(k * 30) * 0.02), ease.linear);
    this.sound('boing', { pitch: 0.8 });
    const y0 = HUB_Y;
    await this.tl.tween(0.55, (k) => {
      wheel.disc.position.z = lerp(0, 2.4, k);
      wheel.disc.position.y = lerp(y0, R + 0.35, k) + Math.sin(k * Math.PI) * 1.3;
    }, ease.inOutSine);
    this.thump(V(0, 0.3, AT.z + 3.2), 1);
    // … and rolls off, right across the picture
    show.kurt3d.setMood('wow', 4);
    show.kurt3d.eyeLook.set(0.9, 0);
    this.sound('roll', { vol: 1.2 });
    wheel.lights = 'idle';
    const a0 = wheel.disc.rotation.z;
    const rolling = this.tl.tween(2.3, (k) => {
      const x = k * 34;
      wheel.disc.position.x = x;
      wheel.disc.position.y = R + 0.35 + Math.abs(Math.sin(k * 9)) * 0.35 * (1 - k);
      wheel.disc.position.z = 2.4 + k * 5;
      wheel.disc.rotation.set(0, -k * 0.5, a0 - x / R);
      if (Math.random() < 0.6) this.snow.emit(V(x, 0.2, AT.z + 2.4 + k * 5), { count: 2, jitter: 0.4, spread: 1.4, vel: V(-2, 1.4, 0), colors: ['#cfdcff', '#e6edff'], size: [0.5, 1.2], life: [0.4, 0.9], gravity: -1, drag: 2, grow: 1.5 });
    }, ease.inQuad);
    for (const t of TEAM_IDS) {
      const f = this.figs[t];
      void this.wait(t === 'kids' ? 0.4 : 0.95).then(() => {
        f.play('point');
        return this.tl.tween(0.5, (k) => (f.root.rotation.y = lerp(f.root.rotation.y, 0.9, k)));
      });
    }
    // the stand can't stay up by itself: it comes down right between the two of them
    await this.wait(1.15);
    this.sound('squeak', { pitch: 0.4 });
    void this.wait(0.35).then(() => TEAM_IDS.forEach((t) => this.figs[t].play('shock')));
    await this.tl.tween(0.75, (k) => (wheel.stand.rotation.x = 1.42 * k), ease.inCubic);
    this.thump(V(0, 0.3, AT.z + 7), 2);
    void this.tl.tween(0.4, (k) => (wheel.stand.rotation.x = 1.42 - Math.sin(k * Math.PI) * 0.07), ease.linear);
    await rolling;
    await this.wait(0.35);

    // ── the board gets up again ──
    void this.camHome(1.8);
    wheel.disc.visible = false;
    for (const t of TEAM_IDS) void this.hop(this.figs[t], V(SIDE[t] * 3.4, FEET, 8), 0.1);
    void this.tl.tween(0.9, (k) => (wheel.stand.position.y = -6 * k), ease.inCubic, 0.4);
    show.kurt3d.twirl();
    for (const c of cubes) {
      const m = c.mesh;
      const p = m.position.clone();
      const r = m.rotation.clone();
      const delay = c.col * 0.09 + (2 - c.row) * 0.05;
      void this.wait(delay + 0.1).then(() => this.sound('plop', { pitch: 0.7 + c.col * 0.12 + (2 - c.row) * 0.06, vol: 0.5 }));
      void this.tl.tween(0.95, (k) => {
        m.position.lerpVectors(p, c.home, k);
        m.position.y += Math.sin(clamp(k) * Math.PI) * 1.6;
        m.position.z += Math.sin(clamp(k) * Math.PI) * 1.6;
        m.rotation.set(lerp(r.x, -Math.PI * 2 * Math.round(-r.x / (Math.PI * 2)), k), lerp(r.y, c.yaw, k), lerp(r.z, 0, k));
      }, ease.outBack, delay).then(() => {
        m.rotation.set(0, c.yaw, 0);
        this.home.hold(c, false);
      });
    }
    this.home.fair.crowd.cheer('all', 0.7);
    await this.wait(0.7);
    await this.wait(1.3);
  }

  // ── every frame ──

  protected update(dt: number): void {
    const { wheel, show } = this;
    const spin = wheel.spin;
    const f = this.figs[this.team];
    if (this.mode === 'wait') {
      this.waited += dt;
      // nobody touches it: Kurt gives it a push
      if (this.waited > PATIENCE) {
        this.grab();
        void this.wait(1.2).then(() => this.letGo());
      }
    }
    if (this.mode === 'pull') {
      this.pull += dt;
      // up and down: letting go at the right moment gives a longer trip
      this.strength = 0.5 - 0.5 * Math.cos(this.pull * 2.3);
      wheel.charge = this.strength;
      spin.angle = this.from - this.strength * 0.95;
      const k = this.strength;
      const side = this.team === 'kids' ? 1 : -1;
      const near = { a0: [-2.75 + k * 1.4, 0.1], a1: [-2.75 + k * 1.4, 0.1], l0: [0.25 * k, 0.12], l1: [-0.35 * k, 0.16], rx: 0.1 + k * 0.42, y: -0.06 * k, hx: -0.5 + k * 0.2 } as const;
      f?.root.rotation.set(0, side * 1.25, 0);
      f?.pose({ ...near, a0: [...near.a0], a1: [...near.a1], l0: [...near.l0], l1: [...near.l1] }, 1 - Math.exp(-dt * 18));
      show.input.rumble(this.team, 0.05 + k * 0.2, 0.1 + k * 0.4, 60);
      if (!this.bots && this.waited <= PATIENCE && this.pull > 0.12 && !show.input.held(this.team, 'A')) this.letGo();
      if (this.pull > 9) this.letGo();
    }
    if (this.mode === 'spin') {
      const v = Math.abs(spin.speed);
      if (!this.near && v < 2.7) {
        // it's getting exciting: everybody quiet, and up to the flapper
        this.near = true;
        show.audio.setIntensity(0, 1);
        show.hud.setVisible(false);
        void this.cam(CLOSE.pos, CLOSE.look, 2.1, ease.inOutSine);
        for (const t of TEAM_IDS) this.figs[t].mood('effort', 6);
      }
    }
    wheel.update(dt);
    const beats = show.audio.beats();
    for (const t of TEAM_IDS) {
      const g = this.figs[t];
      if (!g) continue;
      if (beats !== null && g.beatFree) g.beat = beats;
      g.update(dt);
    }
    const beat = beats ?? this.time * 2;
    this.disco.update(dt, beat);
    if (this.dancing) {
      wheel.lights = 'win';
      // everybody dances: the whole heap of boxes, and Kurt (those on top jump higher, so nobody jumps into anybody)
      const k = Math.abs(Math.sin(beat * Math.PI));
      for (const c of this.home.cubes()) {
        const f = this.fallen.get(c.key);
        if (!f) continue;
        c.mesh.position.y = f.at.y + k * f.leap;
        c.mesh.rotation.z = f.turn.z + Math.sin(beat * Math.PI) * (c.col % 2 ? 0.07 : -0.07);
      }
      const s = Math.sin(beat * Math.PI);
      show.kurt3d.puppet({ armL: [1.5 + s, 0.4, 1.1], armR: [1.5 - s, 0.4, 1.1], lean: 0.05, roll: s * 0.22, turn: Math.sin(beat * Math.PI * 0.5) * 0.4, nod: Math.abs(s) * 0.2 });
    } else if (this.danced) {
      show.kurt3d.puppet(null);
      for (const c of this.home.cubes()) {
        const f = this.fallen.get(c.key);
        if (f) c.mesh.position.y = f.at.y;
        if (f) c.mesh.rotation.z = f.turn.z;
      }
    }
    this.danced = this.dancing;
  }

  /** The sound of a peg (called by the wheel's physics). */
  private peg = (speed: number): void => {
    if (this.time - this.lastTick < 0.034) return;
    this.lastTick = this.time;
    const held = this.wheel.spin.held;
    this.sound('tick', { pitch: held ? 0.6 : 0.85 + Math.min(0.5, speed * 0.05), vol: held ? 0.5 : this.near ? 1.25 : 0.7 });
    if (this.near) this.show.input.rumble(this.team, 0.15, 0.5, 45);
  };

  constructor(...a: ConstructorParameters<typeof Stage3D>) {
    super(...a);
    this.wheel.spin.onPeg = this.peg;
  }

  protected tidy(): void {
    for (const c of this.home.cubes()) {
      c.mesh.position.copy(c.home);
      c.mesh.rotation.set(0, c.yaw, 0);
    }
    const k = this.show.kurt3d;
    if (k.pose) k.puppet(null);
    this.pants?.removeFromParent();
    this.show.hud.setVisible(true);
    super.tidy();
    for (const t of TEAM_IDS) this.figs[t]?.dispose();
  }
}
