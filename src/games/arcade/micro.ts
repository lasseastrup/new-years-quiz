import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { HURLUM, LYNSPIL, TALE_TITEL } from '../../content/spil/hurlumhej.ts';
import type { SfxName } from '../../engine/audio.ts';
import { fair } from '../../engine/fair.ts';
import type { Btn } from '../../engine/input.ts';
import { Kurt3D } from '../../engine/kurt3d.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { disposeObject } from '../../engine/textures.ts';
import { el, esc, pick } from '../../engine/util.ts';
import { canvasTex } from '../kit.ts';
import { ArcadeGame, type ArcadeSpec, type Player } from './arcade.ts';
import type { StyleName } from './gens.ts';
import { DANCE_POSES, MICROS, SIZE, TOP, kurtFace, type Ctx, type FxOpts, type Micro, type Run, type Stand } from './micro-games.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  HURLUMHEJ. A storm of tiny games: a word, five seconds, next! Everybody
//  stands right up close, so this is where you really see your own figure.
//  The tiny games themselves are in micro-games.ts.
// ─────────────────────────────────────────────────────────────────────────────

type Step = 'wait' | 'word' | 'play' | 'result' | 'boss' | 'over';

export class MicroGame extends ArcadeGame implements Ctx {
  protected readonly kind = 'micro';
  readonly fixedSides = true;
  readonly noTwists = ['tiles', 'back', 'dvd', 'ads', 'flip'];
  stands: Stand[] = [];
  t = 0;
  T = 5;
  speed = 1;
  private field = new THREE.Group();
  private now: Micro | null = null;
  private act: Run = {};
  private step: Step = 'wait';
  private stepT = 0;
  private round = 0;
  private bag: Micro[] = [];
  private double = false;
  private finishing = false;
  private back!: THREE.ShaderMaterial;
  private tv!: THREE.CanvasTexture;
  private tvG!: CanvasRenderingContext2D;
  private tvUsed = false;
  private stark = false;
  private glass!: THREE.MeshBasicMaterial;
  private bulbs!: THREE.InstancedMesh;
  private kurt!: Kurt3D;
  private bar!: HTMLElement;
  private wordBox!: HTMLElement;
  private marks!: { ok: THREE.Texture; no: THREE.Texture };
  private mats = new Map<string, THREE.Material>();
  private boss = { i: -1, t: 0, D: 2.3, dir: 0, real: true, n: 10, said: 0 };
  private said = new Set<string>();
  /** Kurt is busy with a remark until then. */
  private busy = 0;

  protected describe(): ArcadeSpec {
    const r = this.row;
    return {
      title: 'HURLUMHEJ',
      icon: '🤪',
      sub: ['Fem sekunder ad gangen', 'To mod to i fuld fart', 'Læs nu rigtigt!', 'Kurt holder nytårstale'][r],
      perTeam: r === 0 ? 1 : 2,
      howTo: [
        { icon: '👀', text: 'Læs ordet på skærmen' },
        { icon: 'stick', text: 'Brug pinden …' },
        { icon: 'A', text: '… eller A. Skynd dig!' },
      ],
      rules: [HURLUM.rule1, HURLUM.rule2, r > 1 ? [HURLUM.row3, HURLUM.row4][r - 2] : HURLUM.rule3],
      variant: [HURLUM.row1, HURLUM.row2, HURLUM.row3, HURLUM.row4][r],
      seconds: [72, 78, 78, 72][r],
    };
  }

  // ═════════════════════════════ the studio ═════════════════════════════

  protected build(): void {
    const two = this.perTeam === 2;
    const hall = this.makeHall({ a: '#ff4fa0', b: '#3fd0ff', empty: true, floor: 30, light: 1.05, ambient: 0.5, shadows: 14 });
    this.view.pipe.setBloom([0.75, 0.5, 1.35]);

    // the wild wallpaper behind everything
    this.back = new THREE.ShaderMaterial({
      depthWrite: false,
      uniforms: { uT: { value: 0 }, uA1: { value: new THREE.Color('#ff4fa0') }, uA2: { value: new THREE.Color('#c81f78') }, uB1: { value: new THREE.Color('#ff4fa0') }, uB2: { value: new THREE.Color('#c81f78') }, uPA: { value: 0 }, uPB: { value: 0 }, uK: { value: 1 }, uBeat: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: BACK_FRAG,
    });
    const wall = new THREE.Mesh(new THREE.PlaneGeometry(90, 50), this.back);
    wall.position.set(0, 6, -24);
    wall.userData.noShadow = true;
    wall.renderOrder = -5;
    this.field.add(wall);

    const floor = this.makeFloor({ w: 60, h: 26, tile: 1.5, base: '#15102e', gap: '#07050f', idle: '#6a3bff', idleK: 0.05, roughness: 0.2 });
    floor.mesh.position.set(0, 0, -5);
    this.field.add(floor.mesh);

    const order = [...this.players].sort((a, b) => (a.team === b.team ? a.slot - b.slot : a.team === 'kids' ? -1 : 1));
    const xs = two ? [-8.75, -3.1, 3.1, 8.75] : [-5.2, 5.2];
    this.marks = { ok: markTex(true), no: markTex(false) };
    order.forEach((p, i) => {
      const x = xs[i];
      const base = new THREE.Mesh(new THREE.CylinderGeometry(2.5, 2.65, TOP, 56), [this.mat('#221a48', 0.25, 0.5), this.mat(p.color, 0.35, 0, p.color, 0.12), this.mat('#111111')]);
      base.position.set(x, TOP / 2, 0);
      const rim = new THREE.Mesh(new THREE.TorusGeometry(2.55, 0.07, 10, 80).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(p.color).multiplyScalar(1.7) }));
      rim.position.set(x, TOP - 0.03, 0);
      rim.userData.noShadow = true;
      const prop = new THREE.Group();
      prop.position.x = x;
      const mark = new THREE.Sprite(new THREE.SpriteMaterial({ color: new THREE.Color().setScalar(0.72), transparent: true, depthTest: false }));
      mark.visible = false;
      mark.renderOrder = 9;
      this.field.add(base, rim, prop, mark, p.fig.root);
      p.fig.ring.visible = false;
      this.stands.push({ p, i, x, prop, ok: 0, n: 0, t: -9, v: 0, w: 0, flag: false, flick: -1, stick: -1, mark, markT: 0, bot: 0 });
    });
    this.reset();

    // the big screen, framed by bulbs
    const S = { w: 11.8, h: 5.33, y: 7.72, z: -6 };
    const c = document.createElement('canvas');
    c.width = 1240;
    c.height = 560;
    this.tvG = c.getContext('2d')!;
    this.tv = new THREE.CanvasTexture(c);
    this.tv.colorSpace = THREE.SRGBColorSpace;
    this.tv.anisotropy = 8;
    const frame = new THREE.Mesh(new THREE.BoxGeometry(S.w + 1, S.h + 1, 0.6), this.mat('#d8203f', 0.35));
    frame.position.set(0, S.y, S.z - 0.35);
    this.glass = new THREE.MeshBasicMaterial({ map: this.tv, color: new THREE.Color().setScalar(0.66) });
    const screen = new THREE.Mesh(new THREE.PlaneGeometry(S.w, S.h), this.glass);
    screen.position.set(0, S.y, S.z);
    screen.userData.noShadow = true;
    this.field.add(frame, screen);
    const spots: [number, number][] = [];
    for (let i = 0; i <= 16; i++) spots.push([-S.w / 2 - 0.25 + ((S.w + 0.5) * i) / 16, S.h / 2 + 0.25], [-S.w / 2 - 0.25 + ((S.w + 0.5) * i) / 16, -S.h / 2 - 0.25]);
    for (let i = 1; i < 7; i++) spots.push([-S.w / 2 - 0.25, -S.h / 2 - 0.25 + ((S.h + 0.5) * i) / 7], [S.w / 2 + 0.25, -S.h / 2 - 0.25 + ((S.h + 0.5) * i) / 7]);
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.15, 14, 10), new THREE.MeshBasicMaterial({ color: '#ffffff' }), spots.length);
    const m = new THREE.Matrix4();
    spots.forEach(([x, y], i) => {
      this.bulbs.setMatrixAt(i, m.makeTranslation(x, S.y + y, S.z + 0.05));
      this.bulbs.setColorAt(i, new THREE.Color('#ffd76a'));
    });
    this.bulbs.userData.noShadow = true;
    this.field.add(this.bulbs);

    this.kurt = new Kurt3D();
    this.kurt.root.visible = true;
    this.kurt.root.scale.setScalar(0.95);
    this.field.add(this.kurt.root);
    this.view.scene.add(this.field);
    hall.shadows(this.field);
    this.studio(two ? 25.5 : 24.6);

    this.wordBox = el('div', 'mi-word');
    this.bar = el('div', 'mi-bar', '<span class="mi-ico"></span><span class="mi-hint"></span><div class="mi-fuse"><i></i><b></b></div>');
    this.layer.classList.add('micro');
    this.layer.append(this.wordBox, this.bar);
    this.idleScreen();
  }

  protected onDress(style: StyleName): void {
    this.stark = style === 'onebit' || style === 'gameboy';
    this.glass.color.setScalar(this.stark ? 0.95 : 0.66);
    this.view.style.fine = 1.7;
    if (this.step === 'wait') this.idleScreen();
  }

  /** The camera stands low, in front of them. */
  private studio(dist: number): void {
    this.setHome(new THREE.Vector3(0, 5.6, dist), new THREE.Vector3(0, 4.55, 0), 30);
  }

  // ───────────────────────────── for the tiny games ─────────────────────────────

  kid(s: Stand): boolean {
    return s.p.team === 'kids';
  }
  help(s: Stand): number {
    return fair.help(s.p.team);
  }
  sfx(name: SfxName, o?: { vol?: number; pitch?: number; delay?: number }): void {
    this.sound(name, o);
  }
  get hard(): number {
    return this.row;
  }
  put<T extends THREE.Object3D>(s: Stand, o: T, x = 0, y = 0, z = 0): T {
    o.position.set(x, y, z);
    s.prop.add(o);
    enableShadows(o);
    return o;
  }
  skin<T extends THREE.Material>(key: string, make: () => T): T {
    let m = this.mats.get(key);
    if (!m) {
      m = make();
      m.userData.shared = true;
      this.mats.set(key, m);
    }
    return m as T;
  }
  mat(color: string, rough = 0.5, metal = 0, emissive = '', k = 0): THREE.MeshStandardMaterial {
    return this.skin([color, rough, metal, emissive, k].join('|'), () => {
      const m = new THREE.MeshStandardMaterial({ color, roughness: rough, metalness: metal });
      if (emissive) {
        m.emissive.set(emissive);
        m.emissiveIntensity = k;
      }
      return m;
    });
  }
  fx(kind: 'glow' | 'bits' | 'smoke', x: number, y: number, z: number, o: FxOpts): void {
    this[kind].emit(V2.set(x, y, z), { ...o, vel: o.vel ? V.set(...o.vel) : undefined });
  }
  pop(s: Stand, text: string, cls: 'good' | 'bad' | 'info' = 'info'): void {
    this.popAt(V.set(s.x, 6.4, 0.6), text, cls);
  }
  bang(at: THREE.Vector3, color: string, size = 1): void {
    this.boom(at, { size, color, bits: 1 });
  }
  rumble(s: Stand, k = 0.5, ms = 120): void {
    if (!s.p.bot) this.show.input.rumble(s.p.team, k, k, ms, s.p.slot);
  }
  jolt(k: number): void {
    this.shake(k);
  }
  quip(key: string, line: string): void {
    if (this.said.has(key)) return;
    this.said.add(key);
    this.busy = this.time + 2.6;
    this.comment(line, true);
  }
  blow(s: Stand): void {
    s.flag = true;
    this.fling(s.p, () => this.home1(s));
  }
  screen(draw: (g: CanvasRenderingContext2D, w: number, h: number) => void): void {
    const { width: w, height: h } = this.tvG.canvas;
    this.tvG.save();
    draw(this.tvG, w, h);
    this.tvG.restore();
    if (this.stark) {
      // two or four shades: only the strongest contrasts can be read
      this.tvG.save();
      this.tvG.globalCompositeOperation = 'copy';
      this.tvG.filter = 'grayscale(1) contrast(2.8) brightness(1.15)';
      this.tvG.drawImage(this.tvG.canvas, 0, 0);
      this.tvG.restore();
    }
    this.tv.needsUpdate = true;
    this.tvUsed = true;
  }

  yes(s: Stand): void {
    if (s.ok) return;
    s.ok = 1;
    this.mark(s, true);
    this.sound('correct', { vol: 0.4, pitch: 1 + s.i * 0.07 });
    s.p.fig.mood('happy', 3);
    this.rumble(s, 0.35, 110);
    this.floor?.ring(s.x, 0, '#3dff8f', 1.6);
    this.fx('glow', s.x, 4.4, 0.6, { count: 18, jitter: 0.5, spread: 4.5, vel: [0, 6, 0], gravity: 8, colors: ['#3dff8f', '#ffffff', '#ffe14d'], size: [0.16, 0.45], life: [0.35, 0.85], drag: 1 });
    this.show.state.count(s.p.member, 'micro');
    // points at once: that's half the fun
    const mates = this.stands.filter((q) => q.p.team === s.p.team);
    const both = mates.length > 1 && mates.every((q) => q.ok === 1);
    this.addPoints(s.p.team, (both ? 2 : 1) * (this.double ? 2 : 1));
  }
  no(s: Stand): void {
    if (s.ok) return;
    s.ok = -1;
    this.mark(s, false);
    this.sound('wrong', { vol: 0.3, pitch: 1 - s.i * 0.05 });
    s.p.fig.mood(pick(['sad', 'dizzy', 'angry'] as const), 3);
    this.rumble(s, 0.8, 200);
    this.floor?.ring(s.x, 0, '#ff3d5a', 1.4);
  }
  private mark(s: Stand, ok: boolean): void {
    s.mark.material.map = ok ? this.marks.ok : this.marks.no;
    s.mark.material.needsUpdate = true;
    s.mark.visible = true;
    s.markT = 0;
  }

  // ───────────────────────────── the rounds ─────────────────────────────

  /** Back on your feet, in your place. */
  private home1(s: Stand): void {
    const f = s.p.fig;
    this.field.add(f.root);
    f.root.visible = true;
    f.root.position.set(s.x, TOP, 0);
    f.root.rotation.set(0, 0, 0);
    f.root.scale.setScalar(SIZE);
    f.shadow.visible = false;
    f.hat.visible = true;
    f.body.scale.set(1, 1, 1);
    f.pose({});
    f.play('idle');
  }
  private reset(): void {
    for (const s of this.stands) {
      this.home1(s);
      s.ok = 0;
      s.n = s.v = s.w = 0;
      s.t = -9;
      s.flag = false;
      s.bot = Math.random();
      s.mark.visible = false;
      s.p.fig.mood('neutral');
      this.clear(s);
    }
  }
  /** Away with this round's things (the shared materials stay). */
  private clear(s: Stand): void {
    for (const o of [...s.prop.children]) {
      o.removeFromParent();
      o.traverse((q) => {
        const m = q as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        for (const x of Array.isArray(m.material) ? m.material : [m.material]) if (!x.userData.shared) x.dispose();
      });
    }
  }

  protected begin(): void {
    this.next1();
  }

  private next1(): void {
    if (this.finishing) {
      this.stop();
      return;
    }
    if (this.row === 3 && this.left < 36 && this.boss.i < 0) {
      this.startBoss();
      return;
    }
    this.play1();
  }

  private play1(): void {
    if (!this.bag.length) {
      const seen = this.now;
      const list = MICROS.filter((m) => (m.min ?? 0) <= this.row && m !== seen);
      for (let i = list.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [list[i], list[j]] = [list[j], list[i]];
      }
      // nobody is asked to press before they've been told not to
      const a = list.findIndex((m) => m.id === 'tryk');
      const b = list.findIndex((m) => m.id === 'trykikke');
      if (a >= 0 && a < b) [list[a], list[b]] = [list[b], list[a]];
      this.bag = list;
    }
    this.now = this.bag.shift()!;
    this.round++;
    const was = this.speed;
    this.speed = Math.min(1.85, 1 + this.row * 0.1 + Math.floor((this.round - 1) / 3) * [0.11, 0.12, 0.15, 0.17][this.row]);
    if (this.round > 1 && this.speed > was) this.quip(this.speed > 1.35 ? 'faster2' : 'faster1', this.speed > 1.35 ? HURLUM.faster2 : HURLUM.faster1);
    this.double = this.row >= 2 && this.round % 4 === 0;
    this.reset();
    this.t = 0;
    const m = this.now;
    this.T = m.secs / Math.pow(this.speed, 0.75);
    this.paint(m.colors);
    const w = LYNSPIL[m.id];
    this.wordBox.innerHTML = `<div class="mi-w"><span>${w.ikon}</span>${esc(w.ord)}</div>${this.double ? '<div class="mi-x2">DOBBELT OP!</div>' : ''}`;
    this.wordBox.className = `mi-word on${w.ord.length > 10 ? ' long' : ''}`;
    this.push(0, 0, -1.6);
    this.bar.querySelector('.mi-ico')!.textContent = w.ikon;
    this.bar.querySelector('.mi-hint')!.textContent = this.show.input.words(w.hjaelp || w.ord);
    this.sound('thud', { vol: 0.7, pitch: 1.2 });
    this.sound('swoosh-up', { vol: 0.35 });
    if (this.time > this.busy) void this.show.kurt.say(w.sig, { bubble: false });
    this.tvUsed = false;
    this.act = m.make(this);
    if (!this.tvUsed) this.idleScreen();
    this.go('word');
  }

  private go(step: Step): void {
    this.step = step;
    this.stepT = 0;
    this.bar.classList.toggle('on', step === 'word' || step === 'play');
  }

  private paint([c1, c2, pattern]: [string, string, number]): void {
    const u = this.back.uniforms;
    u.uA1.value.copy(u.uB1.value);
    u.uA2.value.copy(u.uB2.value);
    u.uPA.value = u.uPB.value;
    u.uB1.value.set(c1);
    u.uB2.value.set(c2);
    u.uPB.value = pattern;
    u.uK.value = 0;
  }

  protected press(p: Player, btn: Btn, spot: Btn): void {
    if (this.phase !== 'play') return;
    const s = this.stands.find((q) => q.p === p);
    if (!s) return;
    // the round buttons are directions too, for those who hold that half
    if (btn !== 'A') {
      if (spot === 'X') s.flick = 0;
      else if (spot === 'Y') s.flick = 2;
    } else {
      if (this.step === 'play' && s.ok === 0) this.act.press?.(s);
      else if (this.step === 'word') s.p.fig.mood('wow', 0.4);
    }
  }

  protected tick(dt: number): void {
    this.stepT += dt;
    for (const s of this.stands) this.readStick(s);
    if (this.step === 'word') {
      if (this.stepT > 1.35 / Math.sqrt(this.speed)) {
        this.wordBox.className = 'mi-word off';
        this.go('play');
      }
    } else if (this.step === 'play' && this.now) {
      this.t += dt;
      this.act.tick?.(dt);
      if (this.t >= this.T || this.stands.every((s) => s.ok !== 0)) this.judge();
    } else if (this.step === 'result') {
      this.t += dt;
      this.act.tick?.(dt);
      if (this.stepT > (this.stands.length > 2 ? 1.25 : 1.1) / Math.sqrt(this.speed)) this.next1();
    } else if (this.step === 'boss') this.runBoss(dt);
    for (const s of this.stands) s.flick = -1;
  }

  /** Everybody plays the same round: in sudden death it's played to the end before anybody has won (see stop). */
  protected addPoints(team: TeamId, n: number): void {
    this.setPoints(team, Math.max(0, this.score[team] + n));
  }

  private judge(): void {
    const all = this.now!.end ?? 'lose';
    for (const s of this.stands) if (s.ok === 0) (all === 'win' ? this.yes(s) : this.no(s));
    this.sound('whoosh', { vol: 0.3 });
    if (this.stands.every((s) => s.ok === 1)) {
      this.quip('allGood', HURLUM.allGood);
      this.floor?.flash('#3dff8f', 0.6);
    } else if (this.stands.every((s) => s.ok === -1)) this.quip('allBad', HURLUM.allBad);
    for (const s of this.stands) if (!s.flag && !this.now!.keepPose) s.p.fig.play(s.ok === 1 ? pick(['cheer', 'jump', 'arms', 'floss', 'flex'] as const) : pick(['sad', 'shock'] as const));
    this.go('result');
  }

  /** The clock has run out: this round is played to the end first. */
  protected timeUp(): void {
    this.finishing = true;
    if (this.step === 'wait') this.stop();
  }
  private stop(): void {
    const { kids, adults } = this.score;
    if (kids !== adults) {
      this.go('over');
      this.win(kids > adults ? 'kids' : 'adults');
      return;
    }
    // level: one round at a time until somebody is ahead
    if (!this.overtime) super.timeUp();
    this.play1();
  }

  private readStick(s: Stand): void {
    if (s.p.bot) return;
    const { x, y } = s.p.move;
    const [ax, ay] = [Math.abs(x), Math.abs(y)];
    let dir = -1;
    if (Math.max(ax, ay) > 0.55 && Math.max(ax, ay) > 1.3 * Math.min(ax, ay)) dir = ax > ay ? (x < 0 ? 0 : 3) : y > 0 ? 1 : 2;
    else if (Math.max(ax, ay) > 0.32) dir = s.stick;
    if (dir !== s.stick) {
      s.stick = dir;
      if (dir >= 0) s.flick = dir;
    }
  }

  protected think(p: Player, dt: number): void {
    const s = this.stands.find((q) => q.p === p);
    if (!s || s.ok) return;
    p.a = false;
    p.move.x = p.move.y = 0;
    if (this.step === 'play') this.act.bot?.(s, dt);
    else if (this.step === 'boss') this.bossBot(s);
  }

  // ═════════════════════════════ the boss: Kurt's speech ═════════════════════════════

  private startBoss(): void {
    this.reset();
    this.double = false;
    this.now = null;
    this.act = {};
    this.boss.i = -1;
    this.boss.t = -11;
    this.boss.said = -1;
    this.go('boss');
    this.paint(['#7a2bd8', '#5a16b0', 0]);
    this.show.audio.setIntensity(0.8, 1);
    this.wordBox.innerHTML = `<div class="mi-w"><span>🎙️</span>KURT SIGER</div><div class="mi-x2">${esc(TALE_TITEL)}</div>`;
    this.wordBox.className = 'mi-word on';
    this.sound('fanfare', { vol: 0.5 });
    void this.show.kurt.say(HURLUM.speech, { bubble: false }).then(() => {
      // the first order comes when he has finished (or been skipped)
      if (this.boss.i === 0) this.boss.t = Math.max(this.boss.t, -0.7);
    });
    void this.tl.wait(2.2).then(() => (this.wordBox.className = 'mi-word off'));
    this.boss.i = 0;
    this.drawBoss('');
  }

  private runBoss(dt: number): void {
    const b = this.boss;
    b.t += dt;
    if (b.t < 0) return;
    if (b.said < b.i) {
      // the next order
      b.said = b.i;
      b.dir = Math.floor(Math.random() * 4);
      b.real = b.i === 0 || Math.random() < 0.68;
      b.D = Math.max(1.35, 2.35 - b.i * 0.1);
      const line = (b.real ? [HURLUM.left, HURLUM.down, HURLUM.up, HURLUM.right] : [HURLUM.trapLeft, HURLUM.trapDown, HURLUM.trapUp, HURLUM.trapRight])[b.dir];
      void this.show.kurt.say(line, { bubble: false });
      for (const s of this.stands) {
        s.ok = 0;
        s.mark.visible = false;
        s.bot = Math.random();
        s.p.fig.mood('neutral');
      }
      this.sound('tick', { vol: 0.8 });
      this.drawBoss(line);
    }
    for (const s of this.stands) {
      if (s.flick >= 0 && s.ok === 0 && b.t > 0.12) {
        s.n = s.flick;
        s.t = this.time;
        if (b.real && s.flick === b.dir) this.yes(s);
        else {
          this.no(s);
          if (!b.real) this.quip('gotcha', HURLUM.gotcha);
        }
      }
      const held = this.time - s.t < 0.55;
      s.p.fig.play(null);
      s.p.fig.pose(held ? DANCE_POSES[s.n] : { hy: Math.sin(this.time * 1.3 + s.i) * 0.2, y: this.beat * 0.05 }, 1 - Math.exp(-dt * 22));
    }
    if (b.t >= b.D) {
      for (const s of this.stands) {
        if (s.ok === 0) (b.real ? this.no(s) : this.yes(s));
      }
      b.t = -0.32;
      b.i++;
      if (b.i >= b.n) {
        this.show.kurt.say(HURLUM.thanks, { bubble: false }).catch(() => {});
        this.finishing = true;
        this.step = 'result';
        this.stepT = -1.6;
      }
    }
  }
  private bossBot(s: Stand): void {
    const b = this.boss;
    if (b.t < 0.45 + s.bot * 0.7 || b.t > b.D) return;
    const good = s.bot > 0.14;
    if (b.real) s.flick = good ? b.dir : (b.dir + 1) % 4;
    else if (!good) s.flick = b.dir;
  }

  private drawBoss(line: string): void {
    const real = this.boss.real;
    const dir = this.boss.dir;
    this.screen((g, w, h) => {
      // the speech, as it looks on television
      const gr = g.createLinearGradient(0, 0, 0, h);
      gr.addColorStop(0, '#5a2233');
      gr.addColorStop(1, '#2a0d18');
      g.fillStyle = gr;
      g.fillRect(0, 0, w, h);
      g.fillStyle = 'rgba(255,220,160,.12)';
      for (let i = 0; i < 9; i++) g.fillRect(i * 150 + 30, 0, 64, h);
      kurtFace(g, 230, 250, 1.25, '#7ff6ff', 0);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = '#ffffff';
      if (!line) {
        g.font = '700 74px Fredoka, sans-serif';
        g.fillText('Kære danskere …', 800, 250);
      } else {
        g.fillStyle = '#ffe14d';
        g.font = '600 58px Fredoka, sans-serif';
        if (real) g.fillText('KURT SIGER:', 800, 120);
        g.fillStyle = '#ffffff';
        g.font = '700 150px Fredoka, sans-serif';
        g.fillText(['VENSTRE!', 'NED!', 'OP!', 'HØJRE!'][dir], 800, 270);
      }
      g.fillStyle = '#12061f';
      g.fillRect(0, h - 92, w, 92);
      g.fillStyle = '#e01b3c';
      g.fillRect(0, h - 92, 236, 92);
      g.fillStyle = '#ffffff';
      g.font = '700 44px Fredoka, sans-serif';
      g.textAlign = 'left';
      g.fillText('DIREKTE', 28, h - 43);
      g.fillText('Kurts nytårstale', 268, h - 43);
    });
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  /** Kurt's face while nothing else is on. */
  private idleScreen(): void {
    this.screen((g, w, h) => {
      g.fillStyle = '#1a1240';
      g.fillRect(0, 0, w, h);
      kurtFace(g, w / 2, h / 2, 1.6, '#7ff6ff', 0);
    });
    this.tvUsed = false;
  }

  protected idle(dt: number): void {
    const t = this.time;
    const u = this.back.uniforms;
    u.uT.value = t;
    u.uBeat.value = this.beat;
    u.uK.value = Math.min(1, u.uK.value + dt * 1.9);
    this.kurt.update(dt, this.show.kurt.mouth, this.show.kurt.speaking);
    const two = this.stands.length > 2;
    this.kurt.root.position.set((two ? -9.4 : -8.6) + Math.sin(t * 0.8) * 0.3, 6.1 + Math.sin(t * 1.6) * 0.25, -4.5);
    this.kurt.root.rotation.y = 0.42;
    const c = new THREE.Color();
    for (let i = 0; i < this.bulbs.count; i++) this.bulbs.setColorAt(i, c.set((i + Math.floor(t * 5)) % 3 ? '#7a4a12' : '#ffd76a').multiplyScalar((i + Math.floor(t * 5)) % 3 ? 0.8 : 2.1));
    if (this.bulbs.instanceColor) this.bulbs.instanceColor.needsUpdate = true;
    if (this.phase === 'won' || this.phase === 'outro') return;
    for (const s of this.stands) {
      if (s.mark.visible) {
        s.markT += dt;
        const k = Math.min(1, s.markT * 5);
        s.mark.scale.setScalar(1.75 * (k < 1 ? k * 1.25 : 1 + Math.exp(-s.markT * 9) * 0.6));
        s.mark.position.set(s.x + (s.x > 8 ? -1.9 : 1.9), 5.6 + Math.sin(t * 4 + s.i) * 0.08, 1);
      }
      // (in front of the platform, but right under the middle of it, as the camera sees it)
      if (this.phase === 'play') this.tagAt(s.p, V.set(s.x * (1 - 2.8 / this.view.cam.position.z), 0.02, 2.8));
    }
    if (this.step === 'play' || this.step === 'word') {
      const k = this.step === 'word' ? 0 : Math.min(1, this.t / this.T);
      const f = this.bar.querySelector<HTMLElement>('.mi-fuse')!;
      f.style.setProperty('--k', `${((1 - k) * 100).toFixed(1)}%`);
      f.classList.toggle('low', k > 0.7);
    }
    if (this.step === 'result' && !this.tvUsed) this.idleScreen();
  }

  protected lightAt(p: Player, out: THREE.Vector3): number {
    const s = this.stands.find((q) => q.p === p);
    out.set(s?.x ?? 0, 3, 0);
    return this.stands.length > 2 ? 0.26 : 0.34;
  }
  protected extraSpots(free: THREE.Vector3[]): void {
    const at = this.view.inPicture(V.set(0, 7.72, -6));
    free[0].set(at.x, at.y, 0.3);
  }

  protected onWon(): void {
    this.bar.remove();
    this.wordBox.remove();
    for (const s of this.stands) {
      this.clear(s);
      s.mark.visible = false;
    }
    this.kurt.root.visible = false;
    this.idleScreen();
  }
  protected partyAt(): THREE.Vector3 {
    return new THREE.Vector3(0, 0, 1);
  }

  exit(): void {
    for (const m of this.mats.values()) {
      (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
    this.marks?.ok.dispose();
    this.marks?.no.dispose();
    disposeObject(this.field);
    super.exit();
  }
}

const V = new THREE.Vector3();
const V2 = new THREE.Vector3();

/** A green tick or a red cross in a disc. */
function markTex(ok: boolean): THREE.Texture {
  return canvasTex(256, 256, (g, w) => {
    g.fillStyle = '#ffffff';
    g.beginPath();
    g.arc(w / 2, w / 2, 122, 0, 7);
    g.fill();
    g.fillStyle = ok ? '#17c964' : '#f31260';
    g.beginPath();
    g.arc(w / 2, w / 2, 106, 0, 7);
    g.fill();
    g.strokeStyle = '#ffffff';
    g.lineWidth = 34;
    g.lineCap = g.lineJoin = 'round';
    g.beginPath();
    if (ok) {
      g.moveTo(78, 134);
      g.lineTo(114, 170);
      g.lineTo(182, 92);
    } else {
      g.moveTo(88, 88);
      g.lineTo(168, 168);
      g.moveTo(168, 88);
      g.lineTo(88, 168);
    }
    g.stroke();
  });
}

const BACK_FRAG = /* glsl */ `
  uniform float uT, uK, uBeat, uPA, uPB; uniform vec3 uA1, uA2, uB1, uB2; varying vec2 vUv;
  float pat(float id, vec2 p) {
    float r = length(p), a = atan(p.y, p.x);
    if (id < 0.5) return step(0.5, fract(a / 6.2832 * 14.0 + uT * 0.07 + r * 0.02));                    // sun
    if (id < 1.5) return step(0.5, fract((p.x + p.y) * 0.16 - uT * 0.5));                                // stripes
    if (id < 2.5) { vec2 q = p * 0.42 + vec2(uT * 0.5, uT * 0.3); q.x += 0.5 * mod(floor(q.y), 2.0); return (1.0 - smoothstep(0.29, 0.31, length(fract(q) - 0.5))); }   // dots
    if (id < 3.5) { vec2 q = p * 0.26 + vec2(uT * 0.24, -uT * 0.2); return mod(floor(q.x) + floor(q.y), 2.0); }  // checks
    if (id < 4.5) return step(0.5, fract(p.y * 0.22 + abs(fract(p.x * 0.12) - 0.5) * 1.1 - uT * 0.42));  // zigzag
    if (id < 5.5) return step(0.5, fract(r * 0.2 - uT * 0.55));                                          // rings
    return step(0.5, fract(a / 6.2832 * 4.0 + r * 0.09 - uT * 0.3));                                     // swirl
  }
  void main() {
    vec2 p = (vUv - 0.5) * vec2(90.0, 50.0) - vec2(0.0, 0.4);
    float in_ = step(length(p), uK * uK * 52.0);
    vec3 a = mix(uA1, uA2, pat(uPA, p));
    vec3 b = mix(uB1, uB2, pat(uPB, p));
    vec3 c = mix(a, b, in_);
    // a bright line where the new paint runs out
    c += (1.0 - smoothstep(0.0, 1.6, abs(length(p) - uK * uK * 52.0))) * (1.0 - uK) * 1.6;
    c *= 0.62 + 0.09 * uBeat;
    c *= (1.0 - smoothstep(8.0, 46.0, length(p))) * 0.55 + 0.45;
    gl_FragColor = vec4(c, 1.0);
  }`;
