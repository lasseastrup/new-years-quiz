import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { KURVE, KURVE_TEKST as T, VOKSENSNAK } from '../../content/spil/kurve.ts';
import { fair } from '../../engine/fair.ts';
import { BTN_COLORS, type PadEvent } from '../../engine/input.ts';
import { TEAM_IDS, type Member } from '../../engine/state.ts';
import { clamp, ease, el, esc, rand, shuffle } from '../../engine/util.ts';
import type { Figure } from '../../figures/figure.ts';
import { figureOf } from '../../figures/portrait.ts';
import type { V3 } from '../../figures/shapes.ts';
import { AdStudio, dummy, lollipop, sprayCan, strawberry } from './studio.ts';
import { Surprise } from './surprise.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Reklamepause": Kurt needs money for batteries. The advert is for a spray
//  that makes grown-ups quiet, and the actors are the family's own figures.
//  Then the audience may skip it – if they can hit the button.
// ─────────────────────────────────────────────────────────────────────────────

/** Points for each time a team hits "skip". */
const HIT = 50;
const HITS = 5;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);

export class Advert extends Surprise {
  private studio: AdStudio | null = null;
  private big!: Figure;
  private kid!: Figure;
  private can!: THREE.Group;
  private small!: THREE.Group;
  private sucker!: THREE.Group;
  private berries: THREE.Group[] = [];
  private pops: THREE.Group[] = [];
  private cap!: HTMLElement;
  private cam = { a: V(0, 2, 10), b: V(0, 2, 9), la: V(0, 1.5, 0), lb: V(0, 1.5, 0), t: 0, secs: 5, fov: 30 };
  private talking = false;
  private talkT = 0;
  private words: string[] = [];
  private bubbles: HTMLElement[] = [];
  private spraying = false;
  private covered = false;
  // the button nobody can hit
  private btn: HTMLElement | null = null;
  private live: 'none' | 'go' | 'dont' = 'none';
  private first: TeamId | null = null;
  private out: Record<TeamId, number> = { kids: 0, adults: 0 };
  private late: { team: TeamId; t: number } | null = null;
  private playing = false;

  protected async script(): Promise<void> {
    const show = this.show;
    this.sound('glitch', { vol: 0.6 });
    this.build();
    await this.say(KURVE.adIntro);
    show.kurt.hide();
    await this.ident();
    this.open();
    await this.before();
    await this.product();
    await this.spray();
    await this.price();
    await this.smallPrint();
    await this.skipIt();
    show.stage.fx.enabled = true;
    this.live = 'none';
    this.cap.textContent = '';
    this.sound('glitch', { vol: 0.8 });
    this.close();
    await this.say(KURVE.adDone);
    show.kurt.hide();
  }

  // ───────────────────────────── the set ─────────────────────────────

  private build(): void {
    const st = this.show.stage;
    const state = this.show.state;
    const s = (this.studio = new AdStudio(st.renderer));
    // whoever has played the least on each team becomes a star tonight
    const star = (t: TeamId): Member => {
      const n = CONFIG.teams[t].members.length;
      const i = Math.floor(rand(0, Math.max(1, n)));
      return { team: t, index: i, name: CONFIG.teams[t].members[i] ?? CONFIG.teams[t].name };
    };
    this.big = figureOf(state, star('adults'));
    this.kid = figureOf(state, star('kids'));
    this.kid.root.scale.setScalar(0.8);
    this.can = sprayCan(T.adProduct, T.adSmall);
    this.small = sprayCan(T.adProduct, T.adSmall);
    this.small.scale.setScalar(0.26);
    this.sucker = dummy();
    this.sucker.position.set(0, 0.24, 0.42);
    this.sucker.visible = false;
    this.big.head.add(this.sucker);
    for (let i = 0; i < 5; i++) {
      const b = strawberry();
      this.berries.push(b);
      s.scene.add(b);
    }
    for (const [a, b] of [['#ff4f9a', '#ffffff'], ['#36c6ff', '#ffe14d'], ['#7ddc4a', '#ffffff']]) {
      const l = lollipop(a, b);
      this.pops.push(l);
      s.scene.add(l);
    }
    s.plate.add(this.can);
    s.scene.add(this.big.root, this.kid.root, this.small);
    s.scene.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh && !m.userData.noShadow && !(m.material as THREE.Material).transparent) m.castShadow = m.receiveShadow = true;
    });
    this.look(V(0, 3, 14), V(0, 3, 13), V(0, 2, 0), V(0, 2, 0), 1);
    s.view.setSize();
    this.aim();
    void st.prepare(s.scene, s.view.cam);
    this.cap = this.html('ad-cap');
  }

  /** The studio takes over the whole picture. */
  private open(): void {
    const st = this.show.stage;
    if (!this.studio) return;
    this.covered = true;
    this.home.hide(true);
    this.show.hud.setVisible(false);
    st.view = this.studio.view;
    st.setMode('game');
    this.html('ad-tag', esc(T.adTag));
  }

  private close(): void {
    if (!this.covered) return;
    this.covered = false;
    const st = this.show.stage;
    if (st.view === this.studio?.view) st.view = null;
    this.show.hud.setVisible(true);
    this.layer.querySelectorAll('.ad-tag, .ad-name, .ad-new, .ad-price, .ad-small, .ad-bub, .ad-skip, .ad-rule').forEach((e) => e.remove());
    this.home.hide(false);
  }

  protected tidy(): void {
    this.close();
    this.home.hide(false);
    this.big?.dispose();
    this.kid?.dispose();
    this.studio?.dispose();
    this.studio = null;
  }

  private look(a: THREE.Vector3, b: THREE.Vector3, la: THREE.Vector3, lb: THREE.Vector3, secs: number, fov = 30): void {
    Object.assign(this.cam, { a, b, la, lb, secs, fov, t: 0 });
  }

  private aim(): void {
    const c = this.studio!.view.cam;
    const q = this.cam;
    const k = ease.outQuad(clamp(q.t / q.secs));
    c.position.lerpVectors(q.a, q.b, k);
    c.lookAt(q.la.clone().lerp(q.lb, k));
    if (c.fov !== q.fov) {
      c.fov = q.fov;
      c.updateProjectionMatrix();
    }
  }

  /** Clear the set for the next shot. */
  private set(o: { table?: boolean; big?: V3 | null; kid?: V3 | null; small?: boolean; berries?: boolean; pops?: boolean }): void {
    const s = this.studio!;
    s.table.visible = !!o.table;
    this.big.root.visible = !!o.big;
    this.kid.root.visible = !!o.kid;
    if (o.big) this.big.root.position.set(...o.big);
    if (o.kid) this.kid.root.position.set(...o.kid);
    this.small.visible = !!o.small;
    this.berries.forEach((b) => (b.visible = !!o.berries));
    this.pops.forEach((b) => (b.visible = !!o.pops));
  }

  private flash(k = 0.9): void {
    const fx = this.studio!.view.fx;
    fx.flashColor.set('#ffffff');
    fx.flash = Math.max(fx.flash, k);
  }

  // ───────────────────────────── the film ─────────────────────────────

  private async ident(): Promise<void> {
    const a = this.show.audio;
    a.setMusic(null, 0.2);
    const d = this.html('ad-ident', `<div class="ai-word">${[...T.adTag].map((c, i) => `<i style="--i:${i}">${c}</i>`).join('')}</div>`);
    [0, 0.13, 0.26, 0.42].forEach((t, i) => a.play('bell', { delay: t, pitch: [1, 1.26, 1.5, 2][i], vol: 0.55 }));
    a.play('swoosh-up', { vol: 0.5 });
    await this.wait(1.7);
    d.classList.add('out');
    a.play('whoosh', { vol: 0.6 });
    void this.wait(0.5).then(() => d.remove());
  }

  /** In black and white: life without the product. */
  private async before(): Promise<void> {
    const s = this.studio!;
    s.paint('#8f8f98');
    s.view.fx.gray = 1;
    this.set({ big: [-1.15, 0, 0], kid: [1.35, 0, 0.5] });
    this.big.root.rotation.y = 0.55;
    this.kid.root.rotation.y = -0.2;
    this.big.play('point');
    this.big.mood('smug');
    this.kid.play('sad');
    this.kid.mood('dizzy');
    this.look(V(0.3, 1.7, 10.6), V(0.5, 1.6, 8.6), V(0, 1.75, 0), V(0.25, 1.6, 0), 6.5);
    this.show.audio.setMusic('lounge', 0.4);
    this.show.audio.setIntensity(0.05, 0);
    this.words = shuffle([...VOKSENSNAK]);
    this.talking = true;
    await this.line(KURVE.ad1);
    await this.wait(1.1);
    this.talking = false;
  }

  private async product(): Promise<void> {
    const s = this.studio!;
    for (const b of this.bubbles) b.remove();
    this.bubbles = [];
    s.view.fx.gray = 0;
    this.flash(1);
    s.paint('#ff5fa2', '#ff8fbf');
    this.set({ table: true, berries: true });
    s.spin = 1.5;
    s.plate.rotation.y = -2.4;
    this.look(V(0.4, 1.3, 11.2), V(-1.2, 1.8, 9.8), V(-1.75, 2.25, 0), V(-1.75, 2.2, 0), 5.5);
    this.show.audio.setMusic('disko', 0.05);
    this.show.audio.setIntensity(0.7, 0);
    this.sound('tada');
    s.bits.emit(V(0, 4, 0), { count: 120, jitter: 1.2, spread: 5, vel: V(0, 3, 0), colors: ['#ffffff', '#ffe14d', '#36c6ff', '#ff2f6a'], size: [0.1, 0.2], life: [1.6, 3], gravity: 5, drag: 0.8 });
    this.html('ad-name', `<span>${esc(T.adProduct[0])}</span><span>${esc(T.adProduct[1])}</span>`);
    this.html('ad-new', `<b>${esc(T.adNew)}</b>`);
    await this.line(KURVE.ad2);
    await this.wait(0.35);
    this.layer.querySelectorAll('.ad-name, .ad-new').forEach((e) => e.remove());
  }

  private async spray(): Promise<void> {
    const s = this.studio!;
    s.paint('#37cdb0', '#5fe0c6');
    this.flash(0.6);
    this.set({ big: [1.2, 0, 0], kid: [-1.35, 0, 0.3], small: true });
    this.big.root.rotation.y = -0.35;
    this.kid.root.rotation.y = 0.75;
    this.big.play('point');
    this.big.mood('smug');
    this.kid.play(null);
    this.kid.mood('smug');
    this.look(V(-0.6, 1.9, 9.4), V(0.35, 1.8, 8), V(0, 1.6, 0), V(0.35, 1.7, 0), 5);
    this.talking = true;
    void this.wait(1.5).then(async () => {
      this.spraying = true;
      this.sound('psst', { vol: 1.1 });
      await this.wait(0.45);
      this.talking = false;
      this.bubbles.forEach((b, i) => {
        b.classList.add('burst');
        this.sound('pop', { delay: i * 0.05, pitch: 1.3, vol: 0.6 });
      });
      this.show.audio.setMusic(null, 0.05);
      this.big.play(null);
      this.big.mood('wow');
      this.sucker.visible = true;
      this.sound('plop', { vol: 1.2 });
      void this.tl.tween(0.45, (v) => this.sucker.scale.setScalar(Math.max(0.01, v)), ease.outBack);
      await this.wait(0.55);
      this.spraying = false;
      this.big.mood('happy');
      this.kid.play('cheer');
      this.kid.mood('star');
      this.speak(T.adQuiet, true);
      this.sound('sparkle');
    });
    await this.line(KURVE.ad3);
    await this.wait(1);
    this.layer.querySelectorAll('.ad-bub').forEach((e) => e.remove());
    this.bubbles = [];
  }

  private async price(): Promise<void> {
    const s = this.studio!;
    this.flash(0.8);
    s.paint('#ffb516', '#ffd65c');
    this.set({ table: true, pops: true });
    s.spin = 2.4;
    this.look(V(-0.5, 1.4, 12), V(-0.5, 1.7, 10.4), V(-0.5, 1.95, 0), V(-0.5, 1.95, 0), 5);
    this.show.audio.setMusic('disko', 0.05);
    this.show.audio.setIntensity(0.9, 0);
    const p = this.html('ad-price', `<div class="ap-old">${esc(T.adBefore)}</div><div class="ap-now">${esc(T.adNow)}</div>`);
    void this.wait(1.5).then(() => {
      p.classList.add('cut');
      this.sound('whip', { vol: 0.9 });
      return this.wait(0.5);
    }).then(() => {
      p.classList.add('now');
      this.sound('stamp');
      this.show.stage.fx.enabled = true;
      this.show.stage.fx.confetti(560, 640, 120, 1);
    });
    await this.line(KURVE.ad4);
    await this.wait(0.7);
    p.remove();
  }

  /** What has to be said, as fast as possible. */
  private async smallPrint(): Promise<void> {
    const s = this.studio!;
    s.paint('#4aa8ff', '#74bfff');
    this.flash(0.5);
    this.set({ big: [-1.1, 0, 0], kid: [1.1, 0, 0.2] });
    this.big.root.rotation.y = 0.2;
    this.kid.root.rotation.y = -0.2;
    this.big.beatFree = this.kid.beatFree = false;
    this.big.play('disco');
    this.kid.play('floss');
    this.big.mood('happy');
    this.kid.mood('happy');
    this.look(V(0, 1.5, 9.8), V(0, 1.7, 8.8), V(0, 1.55, 0), V(0, 1.55, 0), 8);
    const words = KURVE.ad5;
    const small = this.html('ad-small', `<div>${esc(words)} ${esc(words)}</div>`);
    void this.tl.tween(8, (v) => ((small.firstElementChild as HTMLElement).style.transform = `translateX(${-v * 55}%)`), ease.linear);
    await this.line(words, 1.42);
    await this.wait(0.3);
    small.remove();
  }

  /** Kurt's voice, with the words on the screen like a television advert has them. */
  private async line(text: string, rate?: number): Promise<void> {
    this.cap.textContent = rate ? '' : text;
    await this.say(text, { bubble: false, guest: rate });
    this.cap.textContent = '';
  }

  // ───────────────────────────── chatter ─────────────────────────────

  /** `alone` = the only thing said for a while: right above the head. */
  private speak(text: string, alone = false): void {
    const s = this.studio;
    if (!s) return;
    const at = this.show.stage.project(this.big.head.getWorldPosition(V(0, 0, 0)).add(V(0, 0.9, 0)), s.view.cam);
    const n = alone ? 0 : this.bubbles.length;
    const b = el('div', 'ad-bub');
    b.textContent = text;
    // they fill the room above the head first, then everything else
    const a = n * 2.4;
    const r = Math.sqrt(n) * 190;
    const x = clamp(at.x + Math.cos(a) * r * 1.5, 220, 1700);
    const y = clamp(at.y - (alone ? 120 : 60) + Math.sin(a) * r * 0.75, 110, 800);
    b.style.cssText = `left:${x}px;top:${y}px;--r:${rand(-7, 7).toFixed(1)}deg;font-size:${Math.round(rand(40, 58))}px`;
    this.layer.insertBefore(b, this.cap);
    this.bubbles.push(b);
  }

  private chatter(dt: number): void {
    this.talkT -= dt;
    if (!this.talking) return;
    this.big.mood(Math.sin(this.time * 13) > 0 ? 'scream' : 'smug');
    if (this.talkT > 0) return;
    // faster and faster
    this.talkT = Math.max(0.15, 0.55 - this.bubbles.length * 0.035);
    this.speak(this.words[this.bubbles.length % this.words.length] ?? '…');
    this.sound('quack', { vol: 0.5, pitch: rand(0.7, 1.35) });
  }

  // ───────────────────────────── "skip in 5 …" ─────────────────────────────

  private async skipIt(): Promise<void> {
    const wait = this.html('ad-skip', '');
    for (const n of ['5', '4', '3', '2', '2', '2½', '3', '1']) {
      wait.innerHTML = `${esc(T.adWait)} <b>${n}</b>`;
      this.sound('tick', { vol: 1.4, pitch: n === '2½' || n === '3' ? 0.7 : 1 });
      await this.wait(n === '2½' ? 0.7 : 0.42);
    }
    wait.remove();
    this.playing = true;
    this.show.hud.setVisible(true);
    this.layer.querySelector('.ad-tag')?.remove();
    const label = (t: TeamId) => `<span>${CONFIG.teams[t].emoji} <em class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t, 'A'))}</em></span>`;
    const rule = this.html('ad-rule', `${label('kids')}<b>${esc(T.adRule)}</b>${label('adults')}`);
    void this.say(KURVE.adSkip, { bubble: false }).catch(() => {});
    await this.wait(1.2);
    let hits = 0;
    let last = { x: 960, y: 540 };
    const bots = new URLSearchParams(location.search).has('bots');
    for (let n = 0; hits < HITS && n < HITS + 4; n++) {
      // twice it says the opposite
      const trap = n === 2 || n === 5;
      let x = 0;
      let y = 0;
      do {
        x = rand(480, 1440);
        y = rand(190, 850);
      } while (Math.hypot(x - last.x, y - last.y) < 520);
      last = { x, y };
      await this.wait(rand(0.35, 1.1));
      const b = (this.btn = this.html(`ad-btn ${trap ? 'dont' : ''}`, `${esc(trap ? T.adDont : T.adButton)} <i>${trap ? '✋' : '▶▶'}</i>`));
      b.style.left = `${x}px`;
      b.style.top = `${y}px`;
      this.first = null;
      this.late = null;
      this.live = trap ? 'dont' : 'go';
      this.sound('pop', { pitch: trap ? 0.7 : 1.2 });
      if (bots) void this.wait(rand(0.35, 0.8)).then(() => this.hit(Math.random() < 0.5 ? 'kids' : 'adults', trap && Math.random() < 0.7));
      await this.until(() => this.first !== null, trap ? 1.25 : 3.2);
      this.live = 'none';
      this.btn = null;
      // (whoever pressed just before it went is still in time, also if the press was being held back)
      const by = (this.first as TeamId | null) ?? (this.late as { team: TeamId } | null)?.team ?? null;
      this.late = null;
      if (by) {
        hits++;
        b.classList.add('hit');
        b.style.setProperty('--team', CONFIG.teams[by].color);
        this.show.state.addScore(by, HIT);
        this.pop(`${CONFIG.teams[by].emoji} +${HIT}`, x, y - 30, CONFIG.teams[by].color, 110);
        this.sound('coin', { pitch: 1 + hits * 0.08 });
        this.show.input.rumble(by, 0.6, 0.8, 200);
      } else b.classList.add('gone');
      void this.wait(0.35).then(() => b.remove());
    }
    this.playing = false;
    await this.wait(0.9);
    rule.remove();
  }

  /** `skip` = a bot that has seen it was a trap. */
  private hit(team: TeamId, skip = false): void {
    if (skip || !this.playing || this.out[team] > 0) return;
    if (this.live === 'go') {
      if (this.first || this.late?.team === team) return;
      // whoever is used to controllers gives the others a blink of an eye
      const slow = fair.slow(team);
      if (slow > 0 && !this.late) this.late = { team, t: slow };
      else this.first = team;
      return;
    }
    if (this.live === 'none' && !this.btn) {
      // too early (but not if it was just hit)
      return;
    }
    this.out[team] = 1.6;
    this.sound('wrong', { vol: 0.7 });
    this.show.input.rumble(team, 1, 0.3, 350);
    this.btn?.classList.add('no');
    this.pop(`${CONFIG.teams[team].emoji} 🙈`, team === 'kids' ? 330 : 1590, 880, CONFIG.teams[team].color, 90);
  }

  press(e: PadEvent): void {
    if (e.team && e.btn === 'A') this.hit(e.team);
  }

  // ───────────────────────────── every frame ─────────────────────────────

  protected update(dt: number): void {
    for (const t of TEAM_IDS) this.out[t] = Math.max(0, this.out[t] - dt);
    if (this.late && !this.first) {
      this.late.t -= dt;
      if (this.late.t <= 0) {
        this.first = this.late.team;
        this.late = null;
      }
    }
    const s = this.studio;
    if (!s) return;
    this.cam.t += dt;
    this.aim();
    if (this.covered) this.chatter(dt);
    const beat = this.show.audio.beats() ?? this.time * 2;
    for (const f of [this.big, this.kid]) {
      f.beat = f.beatFree ? f.beat : beat;
      f.update(dt);
    }
    if (this.small.visible) this.aimCan(dt);
    this.berries.forEach((b, i) => {
      if (!b.visible) return;
      const a = this.time * 0.7 + (i / this.berries.length) * Math.PI * 2;
      b.position.set(Math.sin(a) * 3.1, 2.2 + Math.sin(this.time * 1.7 + i * 2) * 0.55, Math.cos(a) * 2.1);
      b.rotation.set(0.4, a * 2, Math.sin(this.time + i) * 0.4);
    });
    this.pops.forEach((b, i) => {
      if (!b.visible) return;
      const k = ease.outBack(clamp((this.cam.t - 1.9 - i * 0.12) * 2.4));
      b.position.set(-4.9 + i * 1.3, 0.35 + Math.abs(Math.sin(this.time * 3 + i)) * 0.35, 1.6);
      b.scale.setScalar(Math.max(0.001, k * 0.95));
      b.rotation.set(0, Math.sin(this.time * 2 + i) * 0.5, Math.sin(this.time * 2.4 + i * 1.4) * 0.16);
    });
    s.update(dt);
  }

  /** The child holds the can in both hands, and aims. */
  private aimCan(dt: number): void {
    const f = this.kid;
    if (!f.playing) f.pose({ a0: [-1.42, -0.12], a1: [-1.42, -0.12], rx: -0.05, hx: -0.08 }, Math.min(1, dt * 9));
    f.root.updateMatrixWorld(true);
    this.big.root.updateMatrixWorld(true);
    const hand = V(0, -0.62, 0.12).applyMatrix4(f.arms[0].matrixWorld).add(V(0, -0.62, 0.12).applyMatrix4(f.arms[1].matrixWorld)).multiplyScalar(0.5);
    this.small.position.copy(hand).add(V(0, f.playing ? 0.25 : -0.38, 0));
    this.small.rotation.y = f.root.rotation.y;
    if (!this.spraying) return;
    const from = this.small.localToWorld(V(0, 3.2, 0.25));
    const to = this.big.head.getWorldPosition(V(0, 0, 0)).add(V(0, 0.25, 0.35));
    const d = to.sub(from);
    this.studio!.smoke.emit(from, { count: 5, jitter: 0.04, spread: 0.55, vel: d.multiplyScalar(2.7), colors: ['#ffd3e6', '#ffb0d2', '#ffffff'], size: [0.35, 0.7], life: [0.5, 1.1], drag: 1.5, gravity: -0.2, grow: 3.4 });
    this.studio!.glow.emit(from, { count: 2, jitter: 0.04, spread: 0.7, vel: d, colors: ['#ff9ecb', '#fff0a8'], size: [0.05, 0.12], life: [0.4, 0.9], drag: 1.4 });
  }
}

