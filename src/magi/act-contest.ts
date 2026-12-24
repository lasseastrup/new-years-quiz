import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { MAGI, MAGI_TEKST as T, SKALA, STATUE_POINT, STATUE_TID, STATUER } from '../content/magi.ts';
import { enableShadows, SunShadow } from '../engine/gfx/light.ts';
import { studio } from '../engine/gfx/studio.ts';
import { Kurt3D } from '../engine/kurt3d.ts';
import type { Show } from '../engine/show.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { ease, el, esc, formatPoints, lerp, pick, rand, randInt, shuffle } from '../engine/util.ts';
import { ball, cyl, dome, plate, star } from '../figures/shapes.ts';
import { LIGHT } from '../games/final/bulbs.ts';
import { box, Build, type Shot, shot } from '../games/worlds/kit.ts';
import { Press } from '../scenes/gala/press.ts';
import type { WandInfo } from '../remote/protocol.ts';
import { type Exhibit, HANG, Museum, NICHE, PLINTH } from './museum.ts';
import type { HostPhoto } from './photos.ts';
import { breathe } from './print.ts';
import { Statues } from './statues.ts';
import { SetAct } from './tv-act.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE STATUE CONTEST. Both teams build the same thing out of themselves, the
//  host takes a picture of each with the phone, and a moment later they hang in
//  golden frames in Kurt's museum. His art scanner can't decide, so the host has
//  to: the winner is a masterpiece for ever.
//
//  Everything waits for the host, and nothing has to happen: with one picture
//  only that one is shown, and "next" always gets on with it.
// ─────────────────────────────────────────────────────────────────────────────

type Phase = 'hello' | 'clock' | 'wait' | 'show' | 'judge' | 'end';
type Winner = TeamId | 'both';

const PI = Math.PI;
const SIDE: Record<TeamId, -1 | 1> = { kids: -1, adults: 1 };

const SHOTS = {
  sign: shot([1.6, 6.4, 8.6], [0, 8.2, 0], 40),
  signTo: shot([0, 4.9, 19], [0, 6.1, 0], 40),
  all: shot([0, 4.1, 28.6], [0, 4.35, 4], 34),
  allTo: shot([0, 3.7, 26.9], [0, 4.1, 4], 34),
  round: shot([-5.5, 4.2, 27.2], [0.5, 3.8, 6], 34),
  roundTo: shot([5.5, 3.8, 27.2], [-0.5, 3.9, 6], 34),
  both: shot([0, 7.7, 21.8], [0, 4.35, 0], 36),
  bothTo: shot([0, 7.3, 20.6], [0, 4.45, 0], 36),
};
/** Close to one of the pictures, with room for its card beside it. */
const close = (s: number): Shot => shot([s * 4.2, 4.95, 11.2], [s * 4.3, 4.95, 0], 36);
const closeTo = (s: number): Shot => shot([s * 4.5, 4.95, 10.6], [s * 4.45, 4.97, 0], 36);
/** Only the picture. */
const near = (s: number): Shot => shot([s * 5.6, 4.3, 12.8], [s * 6.6, 4.1, 0], 36);
const nearTo = (s: number): Shot => shot([s * 6.1, 4.4, 11.6], [s * 6.75, 4.2, 0], 36);
const plinth = (s: number): Shot => shot([s * 3.2, 2.3, 22.4], [s * PLINTH.x, 2.5, PLINTH.z], 32);
const plinthTo = (s: number): Shot => shot([s * 3.7, 2.0, 21.2], [s * PLINTH.x, 2.6, PLINTH.z], 32);
const party = (s: number): Shot => shot([s * 4.6, 3.3, 17.0], [s * 5.9, 3.3, 0], 36);
const partyTo = (s: number): Shot => shot([s * 5.2, 3.0, 15.8], [s * 6.1, 3.2, 0], 36);

/** The lamp over the plinths. */
const TOP = 95;
/** Themes that have been used this evening. */
const used = new Set<string>();

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

export class Contest extends SetAct {
  readonly title = '🏛️ Statueleg';
  readonly theme: string;
  private readonly icon: string;
  private readonly name: string;
  private phase: Phase = 'hello';
  /** Seconds left on the clock. */
  private secs = STATUE_TID;
  private pics: Record<TeamId, HostPhoto | null> = { kids: null, adults: null };
  /** Show what's there; one of them isn't coming. */
  private enough = false;
  private winner: Winner | null = null;

  private museum!: Museum;
  private kurt!: Kurt3D;
  private penguin!: Press;
  private readonly statues: Record<TeamId, Statues> = { kids: new Statues('kids'), adults: new Statues('adults') };
  private sun!: THREE.DirectionalLight;
  private sky!: THREE.HemisphereLight;
  private top!: THREE.SpotLight;
  /** The whole hall's light (0–1). */
  private hall = 1;
  private readonly scanner = new THREE.Group();
  private readonly fan: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private scanning: Exhibit | null = null;
  private readonly duster = new THREE.Group();
  /** Where Kurt is on his way to. */
  private readonly place = { pos: new THREE.Vector3(0, 0, 3.4), turn: 0 };
  private readonly ribbons: { root: THREE.Object3D; k: number }[] = [];
  private beat = 0;
  /** Something has gone wrong in the scanner: how much it smokes. */
  private smoke = 0;

  private readonly card = el('div', 'mu-card');
  private readonly clock = el('div', 'mu-clock', '<svg viewBox="0 0 200 200"><circle cx="100" cy="100" r="86"/><circle cx="100" cy="100" r="86" pathLength="100"/></svg><b></b>');
  private readonly teams = el('div', 'mu-teams');

  constructor(show: Show, theme: string) {
    super(show, 'contest');
    const fresh = STATUER.filter((t) => !used.has(t));
    this.theme = theme || pick(fresh.length ? fresh : STATUER);
    used.add(this.theme);
    // (first a picture, then the words; what the host writes may have none)
    const m = /^(\p{Extended_Pictographic}\S*)\s+(.+)$/u.exec(this.theme);
    this.icon = m?.[1] ?? '🗿';
    this.name = m?.[2] ?? this.theme;
    this.card.innerHTML = `<small>${esc(T.statue)}</small><i>${this.icon}</i><b>${esc(this.name)}</b><span>${esc(T.statueWho)}</span>`;
    // (what the host writes may be long: two lines, if necessary)
    const n = this.name.length;
    if (n > 14) this.card.querySelector('b')!.style.fontSize = `${Math.round(Math.max(n > 28 ? 74 : 62, 1750 / n))}px`;
    this.teams.innerHTML = `<p>${esc(T.statueSmile)}</p>${TEAM_IDS.map((t) => `<div style="--c:${CONFIG.teams[t].color}" data-t="${t}"><b>${CONFIG.teams[t].emoji} ${esc(CONFIG.teams[t].name)}</b><i>📷</i></div>`).join('')}`;
    this.layer.append(this.card, this.clock, this.teams);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array(9), 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('aK', new THREE.Float32BufferAttribute([1, 0, 0], 1));
    this.fan = new THREE.Mesh(g, new THREE.ShaderMaterial({
      name: 'ScanFan',
      vertexShader: 'attribute float aK; varying float vK; void main() { vK = aK; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: 'uniform float uOn; varying float vK; void main() { gl_FragColor = vec4(vec3(0.32, 1.0, 0.58) * (0.05 + 0.5 * vK * vK) * uOn, 1.0); }',
      uniforms: { uOn: { value: 0 } },
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      ...LIGHT,
    }));
    this.fan.frustumCulled = false;
    this.fan.visible = false;
  }

  // ── what the phone sees and does ──

  get state(): WandInfo['contest'] {
    return { theme: this.theme, kids: !!this.pics.kids, adults: !!this.pics.adults, judging: this.phase === 'judge' };
  }

  /** A picture has come: hang it up behind the curtain. */
  got(team: TeamId, photo: HostPhoto): void {
    if (this.done || this.phase === 'end') return;
    this.pics[team] = photo;
    const chip = this.teams.querySelector(`[data-t="${team}"]`)!;
    chip.classList.add('ok');
    chip.querySelector('i')!.textContent = '✔';
    this.sound('shutter');
    this.sound('correct', { vol: 0.5, delay: 0.25 });
    // (it may be here before the museum is)
    if (this.museum && this.hang(team, photo).open < 0.5) {
      this.exhibit(team).stir = 1;
      this.sound('scratch', { vol: 0.35, delay: 0.5 });
      this.sound('clunk', { vol: 0.35, delay: 0.9 });
    }
    this.menu();
  }
  private hang(team: TeamId, photo: HostPhoto): Exhibit {
    const ex = this.exhibit(team);
    photo.seen = true;
    ex.hangUp(photo.pic);
    ex.label(this.name, T.statueBy.replace('{HOLD}', CONFIG.teams[team].name).replace('{ÅR}', String(CONFIG.year)));
    return ex;
  }
  choose(w: Winner): void {
    if (this.phase === 'judge') this.winner ??= w;
  }

  private menu(): void {
    const b: typeof this.buttons = [];
    const { kids, adults } = this.pics;
    if (this.phase === 'clock') b.push({ cmd: 'mere', label: '⏱️ 20 sekunder mere' }, { cmd: 'frys', label: '🥶 FRYS nu!', kind: 'big' });
    if ((this.phase === 'clock' || this.phase === 'wait') && kids && !adults) b.push({ cmd: 'vis', label: '🖼️ Vis bare det ene billede' });
    if ((this.phase === 'clock' || this.phase === 'wait') && adults && !kids) b.push({ cmd: 'vis', label: '🖼️ Vis bare det ene billede' });
    if (this.phase === 'judge') b.push(...TEAM_IDS.map((t) => ({ cmd: `win:${t}`, label: `${CONFIG.teams[t].emoji} ${CONFIG.teams[t].name}`, kind: 'big' as const })), { cmd: 'win:both', label: '🤝 Begge to!' });
    this.buttons = b;
    this.note = {
      hello: 'Kurt forklarer, hvad de skal',
      clock: '📸 Tag et billede af hvert hold under Kamera, når de er klar',
      wait: '📸 Tag et billede af hvert hold under Kamera',
      show: 'Kurt viser billederne på sit museum',
      judge: 'Du er dommeren! Hvem har lavet det bedste kunstværk?',
      end: '',
    }[this.phase];
  }
  private go(p: Phase): void {
    this.phase = p;
    this.menu();
  }

  override cmd(name: string): void {
    if (name === 'mere' && this.phase === 'clock') {
      this.secs = Math.min(180, this.secs + 20);
      this.sound('coin');
    } else if (name === 'frys') this.secs = 0;
    else if (name === 'vis') {
      this.enough = true;
      this.secs = Math.min(this.secs, 0.01);
    } else if (name.startsWith('win:')) this.choose(name.slice(4) as Winner);
  }

  /** The host's "next" always gets on with it. */
  override onNext(): boolean {
    if (this.inStep) {
      this.show.kurt.skip();
      return this.s.skip();
    }
    if (this.phase === 'clock' && this.secs > 0) this.secs = 0;
    else if (this.phase === 'wait' && !this.enough && (this.pics.kids || this.pics.adults)) this.enough = true;
    else if (this.phase === 'wait' && !this.enough && this.time > this.sure) {
      // (perhaps the picture is only on its way)
      this.sure = this.time + 4;
      this.show.hud.whisper(T.statueNone, 3600);
    } else if (this.phase === 'judge' && !this.winner) this.winner = 'both';
    else return super.onNext();
    return true;
  }
  protected override onClose(): boolean {
    return super.onNext();
  }
  /** A part that "next" jumps over. `after` puts things where it would have left them. True = it was jumped over. */
  private step(fn: () => Promise<void>, after: () => void): Promise<boolean> {
    this.inStep = true;
    return this.s.part(fn, () => {
      this.inStep = false;
      after();
    });
  }
  private inStep = false;
  /** Until when "next" means that there won't be any pictures (see onNext). */
  private sure = 0;

  // ── the place ──

  private exhibit(team: TeamId): Exhibit {
    return team === 'kids' ? this.museum.left : this.museum.right;
  }

  protected async build(): Promise<void> {
    const { scene, view, mats, show, waste } = this;
    view.pipe.clearColor.set('#120b10');
    view.pipe.setBloom([0.3, 0.55, 1.45]);
    view.pipe.setGrade({ saturation: 1.1, contrast: 0.12, vignette: 0.34 });
    const room = studio(show.stage.renderer);
    waste.push(room);
    scene.environment = room.texture;
    scene.environmentIntensity = 0.3;
    const gold = mats.get('gold') as THREE.MeshStandardMaterial;
    gold.envMap = room.texture;
    gold.envMapIntensity = 1.05;
    this.sky = new THREE.HemisphereLight('#ffeeda', '#5a3018', 0.62);
    const sun = (this.sun = new THREE.DirectionalLight('#fff2de', 1.5));
    const top = (this.top = new THREE.SpotLight('#fff0d8', TOP, 40, 0.62, 0.7, 1.4));
    top.position.set(0, 11, 20);
    top.target.position.set(0, 1, PLINTH.z - 1);
    scene.add(this.sky, sun, sun.target, top, top.target);
    const shadow = new SunShadow(sun, new THREE.Vector3(-0.35, 0.8, 0.75), { range: 13, softness: 4.5, strength: 0.72, depth: 60 });
    shadow.focus(new THREE.Vector3(0, 3, 8));
    waste.push(shadow);
    await breathe();

    const museum = new Museum(mats);
    waste.push(museum);
    await museum.build();
    scene.add(museum.root);
    for (const t of TEAM_IDS) {
      const s = this.statues[t];
      waste.push(s);
      s.root.position.set(SIDE[t] * PLINTH.x, PLINTH.y, PLINTH.z);
      s.root.rotation.y = -SIDE[t] * 0.14;
      await s.build(show.state, breathe);
      scene.add(s.root);
    }
    this.penguin = new Press(mats);
    this.penguin.camera.visible = true;
    this.penguin.broom.visible = false;
    this.penguin.root.scale.setScalar(0.82);
    this.penguin.place(-1.95, 9.4, 0.12);
    scene.add(this.penguin.root);

    const kurt = (this.kurt = new Kurt3D());
    kurt.root.visible = true;
    kurt.root.position.copy(this.place.pos);
    scene.add(kurt.root);
    this.dress(kurt);
    await breathe();
    this.tools();
    scene.add(this.fan);
    enableShadows(scene);
    scene.traverse((o) => {
      if (o.userData.noShadow) o.castShadow = o.receiveShadow = false;
    });
    this.museum = museum;
    // (what has come in the meantime)
    for (const t of TEAM_IDS) {
      const p = this.pics[t];
      if (p) this.hang(t, p);
    }
  }

  /** An artist wears a beret. On top of the party hat, if necessary. */
  private dress(kurt: Kurt3D): void {
    const { mats } = this;
    const b = new Build();
    const cloth = mats.get('cloth', 0.35);
    b.add(cloth, dome(0.36, PI * 0.52), '#23202c', [0.03, 0, 0], [0, 0, 0], [1.15, 0.5, 1.1]);
    b.add(cloth, cyl(0.24, 0.24, 0.08, 26), '#c22a3c', [0, -0.03, 0]);
    b.add(cloth, cyl(0.022, 0.03, 0.12, 8), '#23202c', [0.03, 0.22, 0], [0, 0, -0.3]);
    const beret = new THREE.Group();
    b.into(beret);
    beret.position.set(0.44, 1.8, 0);
    beret.rotation.z = -0.36;
    kurt.head.add(beret);
  }

  /** What he has in his hand: the scanner, or a feather duster. The nose points down along the arm. */
  private tools(): void {
    const { mats, scanner, duster, kurt } = this;
    const gloss = mats.get('gloss');
    const b = new Build();
    b.add(gloss, box(0.42, 0.72, 0.34, 0.09), '#2fb6a4', [0, -0.42, 0]);
    b.add(gloss, box(0.45, 0.16, 0.37, 0.06), '#fff2dc', [0, -0.2, 0]);
    b.add(gloss, box(0.3, 0.26, 0.05, 0.03), '#0a1f18', [0, -0.5, 0.17]);
    b.add(mats.get('glow'), box(0.22, 0.03, 0.02, 0.008, 1), '#3dff9a', [0, -0.46, 0.2]).add(mats.get('glow'), box(0.14, 0.03, 0.02, 0.008, 1), '#3dff9a', [-0.04, -0.54, 0.2]);
    b.add(mats.get('gold'), cyl(0.24, 0.1, 0.2, 26), '#ffc04a', [0, -0.86, 0]);
    b.add(mats.get('glow'), ball(0.1, 16, 10), '#a8ffcf', [0, -0.95, 0], [0, 0, 0], [1, 0.5, 1]);
    for (const s of [-1, 1]) b.add(gloss, cyl(0.018, 0.018, 0.5, 8), '#fff2dc', [s * 0.24, -0.1, 0], [0, 0, -s * 0.5]).add(gloss, ball(0.06, 12, 8), '#ff5a5a', [s * 0.36, 0.12, 0]);
    b.into(scanner);
    scanner.visible = false;
    kurt.handR.add(scanner);
    const f = new Build();
    f.add(mats.get('wood'), cyl(0.045, 0.06, 0.8, 10), '#6a3d1c', [0, -0.4, 0]);
    for (let i = 0; i < 26; i++) {
      const a = i * 2.4;
      const q = Math.sqrt(i / 26);
      f.add(mats.get('cloth', 0.3), ball(0.13, 8, 6), i % 3 ? '#ff8fc0' : '#ffc2de', [Math.sin(a) * q * 0.26, -1.0 - Math.cos(q * 1.4) * 0.3, Math.cos(a) * q * 0.26], [Math.cos(a) * q * 0.9, 0, -Math.sin(a) * q * 0.9], [0.55, 2.0, 0.55]);
    }
    f.into(duster);
    duster.visible = false;
    kurt.handR.add(duster);
  }

  /** A rosette for the winner. */
  private ribbon(ex: Exhibit): THREE.Group {
    const { mats } = this;
    const b = new Build();
    const cloth = mats.get('cloth', 0.3);
    for (const s of [-1, 1]) {
      b.add(cloth, plate((q) => {
        q.moveTo(-0.24, 0);
        q.lineTo(0.24, 0);
        q.lineTo(0.3, -1.75);
        q.lineTo(0.02, -1.45);
        q.lineTo(-0.26, -1.75);
        q.closePath();
      }, 0.05, 0.01), s < 0 ? '#c8142e' : '#e8203c', [s * 0.24, -0.3, -0.06 + s * 0.03], [0, 0, s * 0.22]);
    }
    b.add(cloth, plate((q) => star(q, 0.92, 0.82, 26), 0.1, 0.03), '#d8182f');
    b.add(cloth, plate((q) => star(q, 0.74, 0.86, 22), 0.1, 0.03), '#fff2dc', [0, 0, 0.09]);
    b.add(mats.get('gold'), cyl(0.54, 0.54, 0.12, 44).rotateX(PI / 2), '#ffc04a', [0, 0, 0.17]);
    b.add(mats.get('gold'), plate((q) => star(q, 0.38, 0.45), 0.08, 0.03), '#ffe9a8', [0, 0, 0.28]);
    const g = new THREE.Group();
    b.into(g);
    enableShadows(g);
    g.position.set(ex.root.position.x + ex.side * -1 * (ex.w / 2 + 0.18), HANG.y - ex.h / 2 + 0.35, 0.72);
    g.rotation.z = ex.side * 0.1;
    this.scene.add(g);
    return g;
  }

  // ── what happens ──

  protected async play3D(): Promise<void> {
    const { s, lens, show, museum, statues, card, clock } = this;
    lens.sway = 0.06;
    this.menu();
    for (const e of [museum.left, museum.right]) e.lit = 0.35;
    lens.cut(SHOTS.sign, SHOTS.signTo, 5.2, ease.inOutSine);
    await this.enter(T.museum);
    show.audio.setMusic('museum', 0.3, true);
    show.audio.setIntensity(0.5, 0);
    const early = await this.step(() => this.hello(), () => {
      card.classList.add('on', 'small');
      clock.classList.add('on');
    });
    if (this.bye) return;
    if (early && this.phase === 'hello') lens.cut(SHOTS.all, SHOTS.allTo, 24, ease.linear);
    this.go('clock');

    // both pictures in: then there's no reason to stand on one leg any longer
    await s.pause(900, () => {
      if (this.pics.kids && this.pics.adults) this.secs = Math.min(this.secs, 3.2);
      return this.secs <= 0;
    });
    await this.freeze();
    if (!this.ready) await this.waiting();
    this.teams.classList.remove('on');
    card.classList.remove('on');

    this.go('show');
    statues.kids.tickled = statues.adults.tickled = -1;
    const list = TEAM_IDS.filter((t) => this.pics[t]);
    if (!list.length) return;
    for (const [i, t] of list.entries()) {
      await this.step(() => this.reveal(t, i), () => this.revealed(t));
      if (this.bye) return;
    }
    if (list.length > 1) await this.judge();
    else this.winner = list[0];
    if (this.bye) return;
    await this.crown(this.winner ?? 'both');
  }

  /** What it's all about. */
  private async hello(): Promise<void> {
    const { s, lens, show, card, clock } = this;
    const { wand } = show;
    s.aside(async () => {
      await s.pause(0.7);
      this.flash();
      await s.pause(0.45);
      this.flash();
    });
    this.kurt.wave(2.4);
    const said = this.say(wand.line(MAGI.contestStart));
    await s.pause(3.6);
    lens.go(SHOTS.all, 2.2);
    await s.pause(1.1);
    card.classList.add('on');
    this.sound('swoosh-up');
    this.sound('sparkle', { delay: 0.25 });
    await said;
    await s.pause(0.5);
    const go = this.say(wand.line(MAGI.contestGo));
    await s.pause(2.2);
    card.classList.add('small');
    this.sound('whoosh', { vol: 0.5 });
    await s.pause(0.5);
    clock.classList.add('on');
    this.sound('bell');
    lens.go(SHOTS.allTo, 24, ease.linear);
    // (the time runs from here; he may finish what he's saying)
    this.go('clock');
    await go;
  }
  private get ready(): boolean {
    return this.enough || !!(this.pics.kids && this.pics.adults);
  }

  /** "FREEZE!" */
  private async freeze(): Promise<void> {
    const { s, statues, view, show } = this;
    this.go(this.ready ? 'show' : 'wait');
    this.clock.classList.remove('on');
    const word = this.html('mu-freeze', esc(T.statueFreeze));
    show.audio.setIntensity(0.2, 0.2);
    this.sound('whistle');
    this.sound('freeze', { delay: 0.05 });
    show.wand.rumble(0.8, 0.8, 300);
    view.fx.flash = 0.75;
    this.lens.shake(0.5);
    for (const t of TEAM_IDS) statues[t].freeze();
    await s.pause(0.75);
    word.classList.add('out');
    s.aside(async () => {
      await s.pause(0.6);
      word.remove();
    });
    this.sound('scratch', { vol: 0.5, pitch: 0.5 });
    await s.glide(1.7, (k) => {
      statues.kids.hard = statues.adults.hard = k;
      if (Math.random() < 0.5) {
        const o = statues[pick([...TEAM_IDS])].root.position;
        this.dust.emit(v0.set(o.x + rand(-2, 2), o.y + k * 4, o.z + rand(-0.6, 1)), { count: 1, jitter: 0.3, spread: 0.6, colors: ['#e8e0d0'], size: [0.5, 1.1], life: [0.5, 1.1], drag: 2 });
      }
    }, ease.inOutSine);
  }

  /** The host is on the way round with the phone. Kurt does the dusting in the meantime. */
  private async waiting(): Promise<void> {
    const { s, lens, statues, kurt, duster, place } = this;
    this.teams.classList.add('on');
    this.sound('pop', { vol: 0.5 });
    let t = 0;
    let said = false;
    let side = pick([-1, 1]);
    lens.go(SHOTS.round, 6, ease.inOutSine);
    // (round and round, slowly)
    const stop = s.each((dt) => {
      t += dt;
      if (t < 6.5) return;
      const k = 0.5 - 0.5 * Math.cos((t - 6.5) * 0.16);
      const [a, b] = [SHOTS.round, SHOTS.roundTo];
      lens.cut({ pos: a.pos.clone().lerp(b.pos, k), look: a.look.clone().lerp(b.look, k), fov: a.fov });
    });
    while (!this.ready) {
      await s.pause(said ? 5 : 2.6, () => this.ready);
      if (this.ready) break;
      side = -side;
      const st = statues[side < 0 ? 'kids' : 'adults'];
      if (!st.people.length) continue;
      const i = randInt(0, st.people.length - 1);
      // (from the middle, so that he doesn't stand in front of anybody)
      place.pos.set(side * (PLINTH.x - 3.35), 0.1, PLINTH.z + 0.2);
      place.turn = side * 1.2;
      duster.visible = true;
      this.sound('whoosh', { vol: 0.3, pitch: 1.3 });
      await s.pause(1.1);
      if (!said) s.aside(() => this.say(this.show.wand.line(MAGI.contestWait)));
      said = true;
      // tickle, tickle
      const from = this.time;
      st.tickled = i;
      st.people[i].fig.mood('effort', 60);
      st.people[i].fig.update(0.05);
      const end = s.each(() => {
        const q = this.time - from;
        st.belly(i, v0).add(v1.set(Math.sin(q * 17) * 0.34, Math.cos(q * 11) * 0.22, 0.3));
        kurt.puppet({ armL: [0.4, 0.2, 1], armR: kurt.reachFor(1, v0), lean: 0.16, roll: 0, turn: 0, nod: 0.12 });
        if (Math.random() < 0.3) this.dust.emit(v0, { count: 1, jitter: 0.2, spread: 0.9, colors: ['#d8ccb8'], size: [0.25, 0.6], life: [0.4, 0.9], drag: 2 });
      });
      for (let n = 0; n < 5 && !this.ready; n++) {
        this.sound('scratch', { vol: 0.16, pitch: 1.7 });
        await s.pause(0.34, () => this.ready);
        if (n === 2) {
          st.people[i].fig.mood('scream', 60);
          st.people[i].fig.update(0.05);
          this.sound('squeak', { vol: 0.3, pitch: 1.5 });
        }
      }
      end();
      st.tickled = -1;
      st.people[i].fig.mood(st.people[i].to.mood, 60);
      st.people[i].fig.update(0.05);
      kurt.puppet(null);
      place.pos.set(0, 0, 9.5);
      place.turn = 0;
      duster.visible = false;
    }
    stop();
    this.sound('correct');
    await s.pause(0.8);
  }

  /** The curtain goes, and there they hang. Then it's measured how much art there is in it. */
  private async reveal(team: TeamId, n: number): Promise<void> {
    const { s, lens, show, kurt, place, museum } = this;
    const { wand, audio } = show;
    const ex = this.exhibit(team);
    const side = ex.side;
    audio.setIntensity(0.35, 0.3);
    lens.go(close(side), n ? 1.7 : 2.3);
    this.sound('whoosh', { pitch: 0.7, vol: 0.4 });
    // he goes and stands at the foot of it, with his back half turned
    place.pos.set(side * 3.6, -0.18, 3.3);
    place.turn = side * 0.95;
    this.scanner.visible = false;
    (side < 0 ? museum.right : museum.left).lit = 0.2;
    s.aside(() => this.say(wand.line(n ? MAGI.contestNext : MAGI.contestSee)));
    await s.pause(n ? 1.7 : 2.3);
    lens.cut(close(side), closeTo(side), 16, ease.linear);
    this.penguin.place(side * 1.6, 8.4, PI + side * 0.35);
    this.sound('drumroll', { vol: 0.7 });
    ex.stir = 0.6;
    await s.pause(0.9);
    this.sound('whoosh', { pitch: 0.6 });
    this.sound('whoosh', { pitch: 0.8, delay: 0.3, vol: 0.6 });
    s.aside(() => s.glide(1.5, (k) => (ex.open = k), ease.inOutCubic));
    await s.pause(0.5);
    s.aside(() => s.glide(0.7, (k) => (ex.lit = lerp(0.35, 1, k))));
    audio.setIntensity(0.7, 0.3);
    this.sound('tada');
    this.sound('ooh', { vol: 0.6, delay: 0.3 });
    await s.pause(0.5);
    kurt.setMood('wow', 2.5);
    this.flash();
    this.sparkle(ex, 40);
    const who = CONFIG.teams[team].name;
    const label = this.html(`mu-label ${side < 0 ? 'right' : 'left'}`, `
      <h3>${esc(this.name)}</h3><p>${esc(T.statueBy.replace('{HOLD}', who).replace('{ÅR}', String(CONFIG.year)))}</p><em>${esc(this.stuff[n % this.stuff.length])}</em>
      <div class="mu-scan"><header>${esc(T.scanner)}</header>${SKALA.map((k) => `<div><span>${esc(k)}</span><i><u></u></i><b></b></div>`).join('')}<footer></footer></div>`);
    label.style.setProperty('--c', CONFIG.teams[team].color);
    await s.pause(0.35);
    this.flash();
    await s.pause(1.6);
    await this.scan(ex, label, n === 0);
    await s.pause(1.7);
  }
  /** … and what it looks like afterwards, also when the host was in a hurry. */
  private revealed(team: TeamId): void {
    const ex = this.exhibit(team);
    ex.open = ex.lit = ex.line = 1;
    ex.scanning = 0;
    this.scanning = null;
    this.scanner.visible = false;
    this.kurt.puppet(null);
    for (const label of this.layer.querySelectorAll<HTMLElement>('.mu-label')) {
      label.classList.add('out');
      window.setTimeout(() => label.remove(), 700);
    }
  }
  private readonly stuff = shuffle([...T.statueOf]);

  private async scan(ex: Exhibit, label: HTMLElement, first: boolean): Promise<void> {
    const { s, show, kurt } = this;
    this.scanner.visible = true;
    this.sound('boot', { vol: 0.5 });
    this.scanning = ex;
    label.classList.add('scan');
    if (first) s.aside(() => this.say(show.wand.line(MAGI.contestScan)));
    kurt.setMood('brave', 6);
    const rows = [...label.querySelectorAll<HTMLElement>('.mu-scan > div')];
    // (nobody gets less than eighty-something, and art itself can't be kept within a hundred)
    const marks = rows.map((_, i) => (i === rows.length - 1 ? randInt(104, 148) : randInt(83, 100)));
    await s.glide(0.4, (k) => (ex.scanning = k));
    const secs = 0.72;
    s.aside(async () => {
      await s.glide((rows.length * secs) / 2, (k) => (ex.line = 1 - k * 0.98), ease.inOutSine);
      await s.glide((rows.length * secs) / 2, (k) => (ex.line = 0.02 + k * 0.98), ease.inOutSine);
    });
    for (const [i, row] of rows.entries()) {
      row.classList.add('on');
      const [bar, num] = [row.querySelector('u')!, row.querySelector('b')!];
      let was = -1;
      await s.glide(secs, (k) => {
        const v = Math.round(marks[i] * k);
        bar.style.width = `${Math.min(108, v)}%`;
        num.textContent = `${v} %`;
        const step = Math.floor(k * 7);
        if (step !== was) this.sound('beep', { vol: 0.16, pitch: 0.8 + i * 0.09 + k * 0.5 });
        was = step;
      }, ease.outCubic);
      if (marks[i] > 100) {
        row.classList.add('over');
        this.sound('perfect', { vol: 0.7 });
        this.lens.shake(0.3);
        this.sparkle(ex, 26);
      }
    }
    label.querySelector('footer')!.textContent = T.scannerWorth.replace('{TAL}', formatPoints(randInt(2100, 9800) * 10 + randInt(0, 9)));
    label.classList.add('sum');
    this.sound('stamp');
    this.sound('coin', { delay: 0.15 });
    s.aside(async () => {
      await s.glide(0.5, (k) => (ex.scanning = 1 - k));
      this.scanning = null;
    });
  }

  /** Both at once is too much for the scanner. Now it's up to the host. */
  private async judge(): Promise<void> {
    const { s, lens, kurt, museum } = this;
    await this.step(() => this.overload(), () => {
      museum.left.lit = museum.right.lit = 1;
      this.scanner.visible = false;
      this.smoke = 0;
      kurt.puppet(null);
      for (const b of this.layer.querySelectorAll('.mu-broke')) {
        b.classList.add('out');
        window.setTimeout(() => b.remove(), 400);
      }
    });
    if (this.bye) return;
    this.go('judge');
    if (!this.winner) this.html('mu-judge', `<b>${esc(T.judge)}</b>`);
    lens.go(SHOTS.bothTo, 26, ease.linear);
    // the light can't make up its mind
    let side = 1;
    for (let i = 0; !this.winner && i < 900; i++) {
      side = -side;
      const [a, b] = side < 0 ? [museum.left, museum.right] : [museum.right, museum.left];
      this.sound('tick', { vol: 0.35, pitch: side < 0 ? 0.9 : 1.1 });
      kurt.eyeLook.x = side * 0.9;
      s.aside(() => s.glide(0.35, (k) => {
        a.lit = lerp(0.35, 1, k);
        b.lit = lerp(1, 0.35, k);
      }));
      await s.pause(1.15, () => this.winner !== null);
    }
    kurt.eyeLook.x = 0;
    this.layer.querySelector('.mu-judge')?.remove();
  }
  private async overload(): Promise<void> {
    const { s, lens, show, kurt, place, museum, scanner, penguin } = this;
    lens.go(SHOTS.both, 2.0);
    penguin.place(-1.9, 6.4, PI - 0.3);
    place.pos.set(0, 0, 4.6);
    place.turn = 0;
    museum.left.lit = museum.right.lit = 1;
    await s.pause(1.7);
    scanner.visible = true;
    kurt.puppet({ armL: [0.5, 0.3, 1], armR: [0.5, 1.5, 1], lean: 0, roll: 0, turn: 0, nod: 0.1 });
    // it tries to look at both of them
    s.aside(async () => {
      for (let i = 0; i < 9; i++) {
        this.sound('beep', { vol: 0.35, pitch: 0.8 + i * 0.14 });
        await s.pause(0.2 - i * 0.012);
      }
    });
    await s.pause(1.35);
    this.smoke = 1;
    this.sound('zap');
    this.sound('boom', { vol: 0.8, delay: 0.1 });
    this.sound('poweroff', { delay: 0.5 });
    lens.shake(1.1);
    show.wand.rumble(1, 0.6, 350);
    scanner.getWorldPosition(v0);
    this.glow.emit(v0, { count: 60, jitter: 0.2, spread: 7, colors: ['#3dff9a', '#ffe27a', '#ffffff'], size: [0.1, 0.3], life: [0.3, 1], gravity: 9, drag: 1.4 });
    kurt.setMood('wow', 2);
    this.html('mu-broke', esc(T.scannerBroke));
    s.aside(() => this.say(show.wand.line(MAGI.contestBroke)));
    await s.pause(0.8);
    kurt.setMood('sad', 5);
    // (whoever has made up their mind already needn't wait)
    this.go('judge');
    await s.pause(2.4, () => this.winner !== null);
  }

  /** Lights out – and there it is: a masterpiece. */
  private async crown(w: Winner): Promise<void> {
    const { s, lens, show, kurt, place, museum, statues } = this;
    const { wand, audio } = show;
    this.go('end');
    const won = this.won(w);
    const exs = won.map((t) => this.exhibit(t));
    const both = won.length > 1;
    const side = both ? 0 : exs[0].side;
    // the hall goes dark
    audio.setIntensity(0, 0.3);
    this.sound('poweroff', { vol: 0.5 });
    this.sound('drumroll');
    await s.glide(0.6, (k) => {
      this.hall = 1 - k * 0.93;
      for (const e of [museum.left, museum.right]) e.lit = Math.min(e.lit, 1 - k);
    });
    lens.cut(both ? SHOTS.both : near(side), both ? SHOTS.bothTo : nearTo(side), 5, ease.linear);
    place.pos.set(side ? side * 2.3 : 0, 0, 4.4);
    place.turn = side * 0.3;
    kurt.root.position.copy(place.pos);
    await s.pause(0.9);
    // … and there
    kurt.setMood('wow', 2.2);
    this.sound('fanfare');
    this.sound('cheer', { delay: 0.2 });
    wand.rumble(0.8, 0.8, 500);
    this.view.fx.flash = 0.6;
    s.aside(() => s.glide(0.35, (k) => {
      for (const e of exs) e.lit = k * 1.15;
      this.hall = 0.07 + k * 0.4;
    }));
    audio.setIntensity(1, 0.1);
    for (const e of exs) {
      this.sparkle(e, 60);
      this.rain(e.root.position.x, 9.5, 2.4, 70);
    }
    await s.pause(0.55);
    for (const e of exs) {
      const g = this.ribbon(e);
      const r = { root: g, k: 0 };
      this.ribbons.push(r);
      s.aside(async () => {
        await s.glide(0.28, (k) => g.scale.setScalar(lerp(4.2, 1, k)), ease.inQuad);
        this.sound('stamp');
        lens.shake(0.55);
        v0.copy(g.position).z += 0.3;
        this.glow.emit(v0, { count: 30, jitter: 0.5, spread: 5, colors: ['#ffe27a', '#fff6d8'], size: [0.1, 0.24], life: [0.3, 0.9], drag: 2.6 });
      });
    }
    await s.pause(0.45);
    const names = both ? '' : esc(CONFIG.teams[won[0]].name);
    const points = this.counts ? esc(T.winnerPoints.replace('{POINT}', formatPoints(STATUE_POINT))) : '';
    const word = this.html('mu-win', `<b>${esc(T.winner)}</b>${names || points ? `<span>${[names, points].filter(Boolean).join(' · ')}</span>` : ''}`);
    word.style.setProperty('--c', both ? '#c8142e' : CONFIG.teams[won[0]].color);
    s.aside(async () => {
      await this.say(wand.line(both ? MAGI.contestBoth : MAGI.contestWin));
      word.classList.add('full');
    });
    await s.pause(1.6);
    kurt.setMood('happy', 12);
    await s.pause(1);

    // the statues wake up
    lens.cut(both ? SHOTS.allTo : plinth(side), both ? SHOTS.all : plinthTo(side), 3.4, ease.linear);
    this.penguin.place(side ? side * 0.6 : 0, 19.5, PI + side * -0.6);
    s.aside(() => s.glide(0.5, (k) => (this.hall = 0.47 + 0.53 * k)));
    this.sound('crackle');
    await s.pause(0.3);
    await s.glide(0.9, (k) => {
      for (const t of won) {
        statues[t].hard = 1 - k;
        const o = statues[t].root.position;
        for (let i = 0; i < 2; i++) this.dust.emit(v0.set(o.x + rand(-1.9, 1.9), o.y + (1 - k) * 4.4, o.z + rand(-0.4, 1.2)), { count: 1, jitter: 0.3, spread: 1.4, colors: ['#efe8da', '#d8ccb8'], size: [0.4, 1.0], life: [0.4, 1.0], gravity: 3, drag: 1.5 });
      }
    }, ease.inOutSine);
    for (const t of won) {
      statues[t].wake();
      statues[t].party(1.24);
      const o = statues[t].root.position;
      for (let i = 0; i < 26; i++) this.bits.emit(v0.set(o.x + rand(-1.8, 1.8), o.y + rand(0.4, 3), o.z + rand(-0.5, 0.8)), { count: 1, spread: 3.4, vel: v1.set(0, 3, 1), colors: ['#f4eee2', '#d9d0c0'], size: [0.08, 0.2], life: [0.8, 1.6], gravity: 12, drag: 0.8 });
    }
    this.sound('shatter', { vol: 0.7 });
    this.sound('cheer');
    this.view.fx.flash = 0.35;
    await s.pause(1.3);
    if (!both) {
      // … and go and look at themselves
      const st = statues[won[0]];
      st.root.position.set(side * HANG.x, 0, 5.0);
      st.root.rotation.y = 0;
      place.pos.set(side * 2.5, 0, 4.4);
      kurt.root.position.copy(place.pos);
      kurt.twirl();
      this.penguin.place(side * 11.2, 6.2, PI * (side < 0 ? 0.72 : 1.28));
      lens.cut(party(side), partyTo(side), 6, ease.linear);
    }
    word.classList.add('small');
    this.flash();
    for (let i = 0; i < 4; i++) {
      this.rain(both ? rand(-7, 7) : side * HANG.x, 9.5, both ? 9 : 3.5, 40);
      await s.pause(0.8);
      if (i % 2) this.flash();
    }
    await s.pause(1.2);
  }
  /** Whether it's worth anything: until the shop, where the points are spent. */
  private get counts(): boolean {
    const { show } = this;
    return STATUE_POINT > 0 && show.index < show.scenes.findIndex((x) => x.id === 'shop');
  }
  private won(w: Winner): TeamId[] {
    return w === 'both' ? TEAM_IDS.filter((t) => this.pics[t]) : [w];
  }

  protected override tidy(): void {
    super.tidy();
    // now one can see the numbers move (and it's theirs, also if the host didn't want to see the rest)
    if (this.winner && this.counts) for (const t of this.won(this.winner)) this.show.state.addScore(t, STATUE_POINT);
    this.winner = null;
  }

  // ── little things ──

  /** The press takes a picture. */
  private flash(): void {
    this.sound('shutter');
    this.penguin.click();
    this.view.fx.flash = Math.max(this.view.fx.flash, 0.3);
    this.glow.emit(this.penguin.flash, { count: 5, colors: ['#ffffff'], size: [0.7, 1.3], life: [0.06, 0.14] });
  }
  private sparkle(ex: Exhibit, n: number): void {
    for (let i = 0; i < n; i++) {
      const edge = Math.random() < 0.5;
      const x = edge ? pick([-1, 1]) * (ex.w / 2 + 0.3) : rand(-0.5, 0.5) * ex.w;
      const y = edge ? rand(-0.5, 0.5) * ex.h : pick([-1, 1]) * (ex.h / 2 + 0.3);
      this.glow.emit(v0.set(ex.root.position.x + x, HANG.y + y, 0.6), { count: 1, spread: 1.6, colors: ['#ffe27a', '#fff6d8', '#ffc04a'], size: [0.06, 0.2], life: [0.4, 1.3], gravity: 1.2, drag: 1.4 });
    }
  }
  private rain(x: number, y: number, wide: number, n: number): void {
    const colors = ['#ff9f1c', '#3d8bff', '#ff4d8d', '#ffd23f', '#3ddc84', '#ffffff'];
    for (let i = 0; i < n; i++) this.bits.emit(v0.set(x + rand(-wide, wide), y + rand(-1, 1), rand(1.5, 7)), { count: 1, spread: 1.6, vel: v1.set(0, -2, 0), colors, size: [0.1, 0.22], life: [2.4, 4], gravity: 3, drag: 1.2 });
  }

  protected move(dt: number): void {
    const { museum, statues, kurt, place, penguin, fan, view, show } = this;
    this.beat = show.audio.beats() ?? this.beat + (dt * 80) / 60;
    view.fx.decay(dt, 7);
    if (this.phase === 'clock') this.tickClock(dt);
    museum.update(dt);
    for (const t of TEAM_IDS) statues[t].update(dt, this.beat, this.phase === 'hello' || this.phase === 'clock' ? 4 : 0);

    // Kurt glides about
    const k = 1 - Math.exp(-dt * 3.6);
    kurt.root.position.lerp(place.pos, k);
    kurt.root.rotation.y += (place.turn - kurt.root.rotation.y) * k;
    if (this.scanning) {
      this.scanning.onLine(0, v0);
      kurt.puppet({ armL: [0.4, 0.3, 1], armR: kurt.reachFor(1, v0).map((v, i) => (i === 2 ? 1 : v)) as [number, number, number], lean: 0, roll: 0, turn: 0, nod: -0.1 });
    }
    kurt.update(dt, show.kurt.mouth, show.kurt.speaking);
    penguin.eyes.set(place.pos.x, 0, place.pos.z);
    penguin.update(dt);

    // the light from the scanner's nose out to the line it's reading
    const on = this.scanning?.scanning ?? 0;
    fan.visible = on > 0.02;
    if (fan.visible) {
      kurt.root.updateWorldMatrix(true, true);
      const p = fan.geometry.attributes.position as THREE.BufferAttribute;
      this.scanner.localToWorld(v0.set(0, -0.98, 0));
      p.setXYZ(0, v0.x, v0.y, v0.z);
      this.scanning!.onLine(-1, v0);
      p.setXYZ(1, v0.x, v0.y, v0.z);
      this.scanning!.onLine(1, v0);
      p.setXYZ(2, v0.x, v0.y, v0.z);
      p.needsUpdate = true;
      fan.material.uniforms.uOn.value = on * (0.85 + 0.15 * Math.sin(this.time * 50));
    }
    if (this.smoke > 0 && Math.random() < dt * 16) {
      this.scanner.getWorldPosition(v0);
      this.dust.emit(v0, { count: 1, jitter: 0.1, spread: 0.3, vel: v1.set(0, 1.5, 0), colors: ['#8a8f8c', '#b5bab6'], size: [0.4, 0.8], life: [0.9, 1.8], grow: 1.6, drag: 0.8 });
    }
    // how light it is in here
    const h = this.hall;
    this.sky.intensity = 0.62 * h;
    this.sun.intensity = 1.5 * h;
    this.top.intensity = TOP * h;
    this.scene.environmentIntensity = 0.3 * (0.25 + 0.75 * h);
    museum.spot.intensity = NICHE * (0.3 + 0.7 * h);
  }

  private tickClock(dt: number): void {
    const was = Math.ceil(this.secs);
    this.secs = Math.max(0, this.secs - dt);
    const now = Math.ceil(this.secs);
    if (now === was && this.clock.dataset.on) return;
    this.clock.dataset.on = '1';
    const b = this.clock.querySelector('b')!;
    b.textContent = String(now);
    this.clock.style.setProperty('--k', String(Math.max(0, 100 - (Math.min(this.secs, STATUE_TID) / STATUE_TID) * 100)));
    const hot = now <= 5 && now > 0;
    this.clock.classList.toggle('hot', hot);
    if (hot) {
      this.sound('tick', { pitch: 1 + (5 - now) * 0.09 });
      b.animate([{ transform: 'scale(1.35)' }, { transform: 'scale(1)' }], { duration: 380, easing: 'cubic-bezier(.2, 1.4, .4, 1)' });
    } else if (now === 10) this.sound('bell', { vol: 0.5 });
  }
}
