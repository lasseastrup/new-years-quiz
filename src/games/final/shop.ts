import '../../styles/finale.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { freeTicketTeam, getPurchases, itemById, type Purchases, savePurchases, SHOP, SHOP_NEWS, type UpgradeId, USES_B } from '../../content/shop.ts';
import { FINALE as F, FINALE_TEKST } from '../../content/spil/finale.ts';
import { DEFAULT_INTENSITY } from '../../engine/audio.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { BTN_COLORS, type Btn, type PadEvent, SLOTS } from '../../engine/input.ts';
import { Scene } from '../../engine/scene.ts';
import { allMembers, TEAM_IDS } from '../../engine/state.ts';
import { clamp, ease, el, esc, formatPoints, pick, rand } from '../../engine/util.ts';
import { type Emote, Figure } from '../../figures/figure.ts';
import { initialOf } from '../../figures/portrait.ts';
import { STOPS, type SceneHostInfo } from '../../remote/protocol.ts';
import { OldTown } from '../../scenes/tivoli/oldtown.ts';
import { LittleKede } from '../boss/friend.ts';
import { Particles } from '../race/fx.ts';
import { Mats } from '../worlds/kit.ts';
import { forgetBulbs } from './bulbs.ts';
import { Director, type Shot, shot } from './camera.ts';
import { byeKede, PenguinView, SnowmanView } from './guards.ts';
import { ADULTS, KIDS } from './ice.ts';
import { type Bought, GARAGE, Market, type Place, TILL } from './market.ts';
import { Commentator } from './talk.ts';
import type { Frame } from './tape.ts';
import { rehearse } from './rehearse.ts';
import { fewShadows } from './thrift.ts';
import { ware } from './wares.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURTS BUTIK. The last stop before the final: both teams shop at the same
//  time, from the same shelves, with the points they've won all evening. What
//  they buy flies through the air and is screwed on to their cars at once.
//
//  One arrow per team, and everybody on the team can move it. Whoever has had
//  enough rings the bell on the counter – so stick + A + B is all it takes.
// ─────────────────────────────────────────────────────────────────────────────

const T = FINALE_TEKST.shop;
const V = (x: number, y: number, z: number) => new THREE.Vector3(x, y, z);
/** The picture while they shop: everything on the shelves, and both garages. */
const COUNTER = shot(0, 5.7, 24.9, 0, 2.13, 0, 30.1);
/** Closer, while Kurt explains. */
const TALK = shot(0, 4.7, 18, 0, 3.35, 0, 31);
/** The name of the place, before anybody has seen it … */
const SIGN: Shot[] = [shot(-13, 12.5, 14, -3, 13, -16, 40), shot(-6, 11.4, 21, -0.6, 11, -14, 38), shot(-1, 7.2, 23.5, 0, 5, -3, 34), TALK];
/** … and once more, when the gates are open. */
const GOODBYE: Shot[] = [COUNTER, shot(0, 7.4, 30, 0, 4.6, -4, 34), shot(0, 9.6, 30, 0, 6.6, -10, 39), shot(0, 12.2, 21.5, 0, 10.6, -16, 42)];
/** Those who aren't in a car stand here (seen from their garage). */
const SPOTS: readonly [number, number, number][] = [[-3.25, 2.75, 0.5], [3.3, -2.5, -0.5], [-3.0, -3.0, 0.4], [3.6, 1.6, -0.6], [-1.2, -3.4, 0.1]];
const PRAISE = [F.buy1, F.buy2, F.buy3, F.buy4];
const ABOUT: Record<UpgradeId, string> = {
  turbo: F.buyTurbo, big: F.buyBig, plough: F.buyPlough, cannon: F.buyCannon, freeze: F.buyFreeze, magnet: F.buyMagnet,
  snowman: F.buySnowman, keeper: F.buyKeeper, kede: F.buyKede, biggoal: F.buyBiggoal, hat: F.buyHat,
};
const ON_CARS: readonly UpgradeId[] = ['turbo', 'big', 'plough', 'cannon', 'freeze', 'magnet', 'hat'];
/** The order on the shelves: cars first, then what B does, then the goal. */
const ORDER: readonly UpgradeId[] = ['turbo', 'big', 'plough', 'cannon', 'freeze', 'magnet', 'snowman', 'keeper', 'kede', 'biggoal', 'hat'];
/** Seconds without a touch before the clock on the wall stands still. */
const ASLEEP = 7;
const NOBODY = { cars: [], balls: [], tiltX: 0, tiltZ: 0 } as unknown as Frame;

type Phase = 'intro' | 'shop' | 'outro' | 'done';

interface Panel {
  root: HTMLElement;
  points: HTMLElement;
  slots: HTMLElement[];
  pic: HTMLElement;
  name: HTMLElement;
  desc: HTMLElement;
  price: HTMLElement;
  note: HTMLElement;
  noteT: number;
  shown: number;
}
interface Fan {
  fig: Figure;
  team: 0 | 1;
  drives: boolean;
  t: number;
}
interface Drive {
  car: 0 | 1;
  team: 0 | 1;
  path: THREE.CatmullRomCurve3;
  t: number;
  secs: number;
}

export class ShopScene extends Scene {
  level = 5;
  mode = 'world' as const;
  /** (Their points stand on their own signs here, where they're being spent.) */
  showScores = false;
  private phase: Phase = 'intro';
  private market!: Market;
  private town!: OldTown;
  private tv!: Director;
  private bought!: Purchases;
  private free: TeamId | null = null;
  private readonly at: [Place | null, Place | null] = [null, null];
  private readonly ready: [boolean, boolean] = [false, false];
  private panels!: [Panel, Panel];
  private ui!: HTMLElement;
  private words!: HTMLElement;
  private wordsT = 0;
  private closing!: HTMLElement;
  private readonly pics = new Map<string, HTMLCanvasElement>();
  private fans: Fan[] = [];
  private drives: Drive[] = [];
  private glow!: Particles;
  private bits!: Particles;
  private smoke!: Particles;
  private talk!: Commentator;
  private readonly bots = new URLSearchParams(location.search).has('bots');
  private readonly bot = [{ t: 2.2, want: '' as string }, { t: 2.9, want: '' as string }];
  private readonly held = [0, 0];
  private stopArmed = 0;
  private quiet = 0;
  private left = 0;
  private warned = false;
  private shook = 0;
  private joy = 0.12;
  private murmur = 0;
  private told = { fireworks: 0.25 };
  private skip: (() => void) | null = null;
  private readonly said = new Set<string>();
  /** What Kurt still wants to explain, when nobody buys anything. */
  private explain: string[] = [];
  private hush = 0;

  // ═════════════════════════════ in and out ═════════════════════════════

  enter(): void {
    const { show, world: w } = this;
    // (two on a team: each with a controller, or half of one – all of them move the team's arrow)
    show.input.perTeam = 2;
    this.told.fireworks = w.autoFireworks;
    w.autoFireworks = 0.1;
    w.pipe.setBloom([0.55, 0.5, 1.15]);
    w.shadow.setRange(19);
    w.shadow.focus(V(0, 0, -1));
    show.kurt.setLook('none');

    const goods = [...SHOP, ...SHOP_NEWS].map((i) => i.id).filter((id) => id !== 'kede' || show.state.get('boss.done', false));
    this.bought = getPurchases(show.state);
    this.free = freeTicketTeam(show.state);
    this.photograph(goods);
    const mats = new Mats(0, '#cfe0ff');
    this.market = new Market(mats, w.content, ORDER.filter((id) => goods.includes(id)));
    this.add3D(this.market.root);
    this.town = new OldTown(w);
    this.add3D(this.town.root);
    this.market.bolts.onIn = (at) => {
      this.sound('tick', { vol: 0.5, pitch: 0.7 + Math.random() * 0.7 });
      this.glow.emit(at, { count: 5, jitter: 0.08, spread: 2.6, colors: ['#ffe9a8', '#ffb43c'], size: [0.1, 0.24], life: [0.14, 0.3], gravity: 8 });
    };
    enableShadows(this.market.root);
    this.people();
    this.thin();

    this.glow = new Particles(1400, 'glow', 1, 80);
    this.bits = new Particles(900, 'confetti', 1, 60);
    this.smoke = new Particles(420, 'soft', 0.6, 220);
    this.smoke.floor = 0;
    this.glow.vivid();
    for (const p of [this.smoke, this.bits, this.glow]) this.add3D(p.points);

    const k = show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.copy(TILL);
    k.root.rotation.set(0, 0, 0);

    this.tv = new Director(w.camera);
    this.tv.hold(SIGN[0]);
    this.tv.update(0, NOBODY, 0, 0);

    this.buildUi();
    for (const t of [0, 1] as const) this.fit(t, true);
    this.talk = new Commentator((l) => this.comment(l), () => show.kurt.speaking);
    this.market.update(0.016, 0, 0);
    // (the door is still closed, but what's behind it is ready)
    rehearse(show.stage.renderer, w.scene, w.content, w.camera);
    show.audio.setMusic('lounge');
    show.audio.setIntensity(0.4, 0);
    void this.run(() => this.opening());
  }

  exit(): void {
    const w = this.world;
    w.autoFireworks = this.told.fireworks;
    w.pipe.setBloom([0.8, 0.55, 1.0]);
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
    for (const f of this.fans) {
      f.fig.root.removeFromParent();
      f.fig.dispose();
    }
    this.market?.dispose();
    this.town?.dispose();
    forgetBulbs();
  }

  /** The whole family is here. Those who have the controllers sit in the cars already. */
  private people(): void {
    for (const [t, id] of TEAM_IDS.entries()) {
      const g = this.market.garages[t];
      const now = this.show.state.players(id).map((m) => m.index);
      const all = allMembers().filter((m) => m.team === id).sort((a, b) => Number(now.includes(b.index)) - Number(now.includes(a.index)));
      all.forEach((m, i) => {
        const fig = new Figure(id, this.show.state.look(id, m.index), initialOf(m));
        fig.ring.visible = false;
        const drives = i < 2;
        if (drives) g.cars[i].seat(fig);
        else {
          const [x, z, turn] = SPOTS[(i - 2) % SPOTS.length];
          const s = t ? -1 : 1;
          // (their places are mirrored on the other side)
          fig.root.position.set(g.root.position.x - x * s, 0, z);
          fig.root.rotation.y = -turn * s;
          fig.play('idle');
          fig.mood('happy');
          this.market.root.add(fig.root);
        }
        enableShadows(fig.root);
        this.fans.push({ fig, team: t as 0 | 1, drives, t: 1 + i });
      });
    }
  }

  /** What stands on a shelf, under a roof, needs no shadow of its own. */
  private thin(): void {
    const none = new Set<THREE.Object3D>();
    for (const p of this.market.places) p.root.traverse((o) => none.add(o));
    for (const g of this.market.garages) for (const v of g.guards.values()) v.view.root.traverse((o) => none.add(o));
    fewShadows(this.market.root, quality.tier.density < 1 ? 0.6 : 0.3, none);
  }

  /** A picture of everything that's for sale, taken in the same studio as the family's portraits. */
  private photograph(goods: UpgradeId[]): void {
    const { photos } = this.show;
    // (materials of their own, thrown away afterwards: in another light they'd keep two sets of shaders)
    const mats = new Mats(0, '#cfe0ff');
    const used = new Set<THREE.Material>();
    const empty = (o: THREE.Object3D) =>
      o.traverse((x) => {
        const m = x as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        used.add(m.material as THREE.Material);
      });
    const scene = photos['studio']();
    const cam = new THREE.PerspectiveCamera(20, 1, 0.1, 80);
    const box = new THREE.Box3();
    const size = new THREE.Vector3();
    const mid = new THREE.Vector3();
    const take = (key: string, o: THREE.Object3D, turn: number, tip = 0.16, close = 1) => {
      const g = new THREE.Group();
      g.add(o);
      g.rotation.set(tip, turn, 0);
      scene.add(g);
      box.setFromObject(g).getSize(size);
      box.getCenter(mid);
      const d = ((Math.max(size.x, size.y) / 2) * 1.08) / close / Math.tan((cam.fov * Math.PI) / 360) + size.z / 2;
      cam.position.set(mid.x, mid.y, mid.z + d);
      cam.lookAt(mid);
      try {
        this.pics.set(key, photos['develop'](300, 300, () => this.show.stage.renderer.render(scene, cam)));
      } catch (err) {
        console.warn('Varen ville ikke fotograferes', err);
      }
      scene.remove(g);
      empty(g);
    };
    const pose = (id: UpgradeId, o: THREE.Object3D): void => {
      if (id === 'turbo') o.rotation.set(-0.35, 0, -0.65);
      if (id === 'cannon' || id === 'freeze') o.rotation.set(-0.3, 0, 0);
      if (id === 'magnet') o.rotation.set(-1.0, 0, 0.3);
      if (id === 'hat') o.rotation.set(0, 0, 0.16);
    };
    const as = { turbo: 'rocket', big: 'pump', plough: 'plough', cannon: 'cannon', freeze: 'freeze', magnet: 'magnet', biggoal: 'minigoal', hat: 'hat' } as const;
    const look = { x: 0, z: 0, vz: 0, down: 0, tired: 0, act: 0.5 };
    for (const id of goods) {
      if (id === 'snowman' || id === 'keeper') {
        const v = id === 'snowman' ? new SnowmanView(mats, 0) : new PenguinView(mats, 1);
        v.root.rotation.y = 0;
        for (let i = 0; i < 20; i++) v.update(0.05, look, 2, 20);
        take(id, v.root, 0.35, 0.1);
      } else if (id === 'kede') {
        const k = new LittleKede(scene, 0.1);
        k.cheer();
        for (let i = 0; i < 12; i++) k.update(0.05, null);
        // (it can't be put into anything: it's photographed where it stands)
        cam.position.set(0, 3.3, 17.5);
        cam.lookAt(0, 2.75, 0);
        try {
          this.pics.set(id, photos['develop'](300, 300, () => this.show.stage.renderer.render(scene, cam)));
        } catch (err) {
          console.warn('Lille Kede ville ikke fotograferes', err);
        }
        k.root.removeFromParent();
        byeKede(k);
      } else {
        const o = ware(as[id], mats);
        pose(id, o);
        take(id, o, id === 'plough' || id === 'biggoal' || id === 'hat' ? 0.3 : 0.75);
      }
    }
    for (const m of used) m.dispose();
  }
  private pic(id: string): HTMLCanvasElement {
    const from = this.pics.get(id);
    const c = el('canvas', '');
    c.width = c.height = 300;
    if (from) c.getContext('2d')!.drawImage(from, 0, 0);
    return c;
  }

  // ═════════════════════════════ on the screen ═════════════════════════════

  /** The name of a button on this team's controller (or on the half that has it). */
  private dot(team: TeamId, b: Btn): string {
    const { input } = this.show;
    return `<em class="btn-dot" style="--c:${BTN_COLORS[b]}">${esc(input.label(team, b, input.shared(team) ? 1 : 0))}</em>`;
  }

  private buildUi(): void {
    this.ui = this.html('shop2');
    this.root.classList.add('shop-shut');
    this.panels = TEAM_IDS.map((id): Panel => {
      const cfg = CONFIG.teams[id];
      const root = el('div', `sh-panel ${id} off`);
      root.style.setProperty('--team', cfg.color);
      root.innerHTML = `
        <div class="sh-head"><b>${esc(cfg.name)}</b><span class="sh-pts"></span><i>${esc(T.points)}</i></div>
        <div class="sh-slots">${'<div class="sh-slot"></div>'.repeat(CONFIG.finale.slots)}</div>
        <div class="sh-pic"></div>
        <div class="sh-text"><div class="sh-name"></div><div class="sh-desc"></div></div>
        <div class="sh-foot"><div class="sh-keys"></div><div class="sh-price"></div></div>
        <div class="sh-note"></div>`;
      this.ui.appendChild(root);
      const q = (s: string) => root.querySelector<HTMLElement>(s)!;
      return { root, points: q('.sh-pts'), slots: [...root.querySelectorAll<HTMLElement>('.sh-slot')], pic: q('.sh-pic'), name: q('.sh-name'), desc: q('.sh-desc'), price: q('.sh-price'), note: q('.sh-note'), noteT: 0, shown: this.show.state.teams[id].score };
    }) as [Panel, Panel];
    this.words = this.html('sh-words');
    this.closing = this.html('sh-closing');
  }

  private freeLeft(t: 0 | 1): boolean {
    const id = TEAM_IDS[t];
    return this.free === id && !this.bought[id].some((p) => p.free);
  }

  /** Everything on a team's sign as it is now. */
  private draw(t: 0 | 1): void {
    const p = this.panels[t];
    const id = TEAM_IDS[t];
    const mine = this.bought[id];
    const place = this.at[t];
    p.root.classList.toggle('ready', this.ready[t]);
    const want = mine.map((m) => m.id).join();
    if (p.root.dataset.has !== want) {
      p.root.dataset.has = want;
      p.slots.forEach((s, i) => {
        const m = mine[i];
        if (s.dataset.id === (m?.id ?? '')) return;
        s.dataset.id = m?.id ?? '';
        s.replaceChildren(...(m ? [this.pic(m.id)] : []));
        s.classList.toggle('on', !!m);
      });
    }
    const what = this.ready[t] ? 'ready' : (place?.id ?? 'turbo');
    const keys = p.root.querySelector<HTMLElement>('.sh-keys')!;
    const item = what === 'ready' || what === 'bell' ? null : itemById(what);
    const owned = !!item && mine.some((m) => m.id === item.id);
    const free = this.freeLeft(t);
    const poor = !!item && !owned && !free && item.price > this.show.state.teams[id].score;
    if (p.root.dataset.what !== what) {
      p.root.dataset.what = what;
      p.pic.replaceChildren(...(item ? [this.pic(item.id)] : [el('b', '', what === 'ready' ? '✅' : '🛎️')]));
      p.pic.classList.remove('new');
      void p.pic.offsetWidth;
      p.pic.classList.add('new');
      p.name.textContent = item ? item.name : what === 'ready' ? T.ready : T.done;
      p.desc.innerHTML = item ? `${USES_B.includes(item.id) ? `${this.dot(id, 'B')} <b>${esc(T.whileB)}:</b> ` : ''}${esc(item.desc)}` : esc(what === 'ready' ? T.readyNote : T.doneNote);
      p.name.classList.toggle('long', (item?.name.length ?? 0) > 15);
    }
    const undo = mine.length ? `<span>${this.dot(id, 'B')} ${esc(T.undo)}</span>` : '';
    keys.innerHTML = this.ready[t]
      ? `<span>${this.dot(id, 'B')} ${esc(T.wait)}</span>`
      : `<span class="${owned || poor ? 'no' : ''}">${this.dot(id, 'A')} ${esc(item ? T.buy : T.ring)}</span>${undo}`;
    p.price.className = `sh-price ${owned ? 'got' : poor ? 'poor' : free ? 'free' : ''}`;
    p.price.innerHTML = !item ? '' : owned ? esc(T.owned) : free ? `<s>${formatPoints(item.price)}</s> ${esc(T.free)}` : formatPoints(item.price);
  }

  private note(t: 0 | 1, text: string, good = false): void {
    const p = this.panels[t];
    p.note.textContent = text;
    p.note.className = `sh-note ${good ? 'good' : ''}`;
    void p.note.offsetWidth;
    p.note.classList.add('on');
    p.noteT = 1.5;
    if (!good) {
      p.root.classList.remove('shake');
      void p.root.offsetWidth;
      p.root.classList.add('shake');
    }
  }

  /** Kurt's words, like subtitles, at the top (his customers' signs are at the bottom). */
  private comment(text: string): void {
    this.words.innerHTML = `<b>KURT:</b> ${esc(text)}`;
    this.words.classList.add('show');
    this.wordsT = 3.6;
    void this.show.kurt.say(text, { bubble: false });
  }
  /**
   * Somebody always buys the hats, regrets it, and buys them again. So for the small things he
   * takes something he hasn't said yet, and otherwise not the same thing for half a minute.
   */
  private chat(lines: readonly string[], rank: number): void {
    const open = lines.filter((l) => this.time - (this.chatted.get(l) ?? -1e3) > 30);
    const fresh = open.filter((l) => !this.chatted.has(l));
    if (!open.length) return;
    const line = pick(fresh.length ? fresh : open);
    if (this.talk.line(line, rank)) this.chatted.set(line, this.time);
  }
  private readonly chatted = new Map<string, number>();
  /** … and wait until he has said it (or somebody can't wait any longer). */
  private async tell(text: string): Promise<void> {
    this.words.innerHTML = `<b>KURT:</b> ${esc(text)}`;
    this.words.classList.add('show');
    this.wordsT = 3.6;
    await this.say(text, { bubble: false });
  }
  /** Seconds that one press by the host ends. */
  private pause(sec: number): Promise<void> {
    return Promise.race([this.wait(sec), new Promise<void>((ok) => (this.skip = ok))]);
  }

  private sound(...a: Parameters<typeof this.show.audio.play>): void {
    this.show.audio.play(...a);
  }

  // ═════════════════════════════ it opens ═════════════════════════════

  private async opening(): Promise<void> {
    const { market, show } = this;
    const k = show.kurt3d;
    this.sound('crowd', { vol: 0.6, pitch: 0.7 });
    this.tv.fly(SIGN, 5.4);
    await this.pause(3.3);
    // it did open last time, too. For about four seconds.
    for (let i = 0; i < 3; i++) this.sound('rattle', { vol: 0.5, pitch: 0.8 + i * 0.1, delay: i * 0.14 });
    this.shook = 0.12;
    await this.pause(0.55);
    void this.lift(1, 1.0);
    await this.pause(0.75);
    k.wave(2.4);
    k.setMood('happy', 6);
    this.sound('tada', { vol: 0.7 });
    this.sound('bell', { vol: 0.4, pitch: 1.6 });
    this.puff(V(0, 5.6, 1.6), 12, 2.4, 1.2);
    this.bits.emit(V(0, 6.4, 2.4), { count: 90, jitter: 3.6, spread: 4.5, vel: V(0, 3, 3), colors: ['#ff5a6a', '#ffe14d', '#57e3ff', '#7dff8a', '#ffffff'], size: [0.16, 0.34], life: [1.4, 2.6], gravity: 7, drag: 1.2 });
    // the goods show themselves, from one end to the other
    market.places.forEach((p, i) => {
      p.restock();
      void this.tl.wait(0.05 * i).then(() => this.sound('pop', { vol: 0.25, pitch: 0.9 + i * 0.06 }));
    });
    await this.tell(F.shop1);
    this.party([0, 1], 'jump');
    await this.tell(F.shop2);
    this.open();
  }

  private lift(to: number, secs: number): Promise<void> {
    const from = this.market.door;
    this.sound('choo', { vol: 0.35, pitch: 1.7 });
    return this.tl.tween(secs, (v) => (this.market.door = from + (to - from) * v), to ? ease.outBack : ease.outBounce);
  }

  /** From now on they can shop. (What's left to explain, Kurt says meanwhile.) */
  private open(): void {
    if (this.phase !== 'intro') return;
    this.phase = 'shop';
    this.root.classList.remove('shop-shut');
    this.market.door = 1;
    this.tv.hold(COUNTER, 0.8);
    this.left = CONFIG.finale.shopSeconds;
    const first = this.market.places;
    this.choose(0, first.find((p) => p.id === 'turbo') ?? first[0]);
    this.choose(1, first.find((p) => p.id === 'magnet') ?? first[1]);
    for (const t of [0, 1] as const) {
      this.draw(t);
      this.panels[t].root.classList.remove('off');
    }
    this.sound('swoosh-up', { vol: 0.5 });
    this.show.audio.setIntensity(0.7, 2);
    // (what he explains gives way to what he has to say about their taste)
    this.explain = [F.shop3, ...(this.free ? [F.shopFree] : []), F.shop4, ...(this.market.places.some((p) => p.id === 'kede') ? [F.shopKede] : [])];
  }

  // ═════════════════════════════ shopping ═════════════════════════════

  private choose(t: 0 | 1, p: Place): void {
    this.at[t] = p;
    this.market.look(t, p);
    this.draw(t);
  }

  onPad(e: PadEvent): void {
    if (this.phase !== 'shop' || !e.team) return;
    this.press(TEAM_IDS.indexOf(e.team) as 0 | 1, e.btn);
  }

  private press(t: 0 | 1, btn: Btn): void {
    this.quiet = 0;
    if (btn === 'B') {
      if (this.ready[t]) this.wake(t);
      else this.undo(t);
      return;
    }
    if (this.ready[t]) {
      // (they've rung the bell: a horn is all that's left)
      if (btn === 'A') this.honk(t);
      return;
    }
    if (btn === 'A') {
      const p = this.at[t];
      if (p?.id === 'bell') this.ring(t);
      else if (p) this.buy(t, p);
      return;
    }
    this.move(t, btn);
  }

  /** The bell stands in the middle of the upper shelf. */
  private move(t: 0 | 1, btn: Btn): void {
    const p = this.at[t];
    const { places } = this.market;
    if (!p) return;
    let to: Place | undefined;
    if (btn === 'LEFT' || btn === 'RIGHT') {
      const row = places.filter((o) => o.row === p.row).sort((a, b) => a.x - b.x);
      to = row[(row.indexOf(p) + (btn === 'LEFT' ? row.length - 1 : 1)) % row.length];
    } else if (btn === 'UP' || btn === 'DOWN') {
      const row = places.filter((o) => o.row !== p.row);
      to = row.sort((a, b) => Math.abs(a.x - p.x) - Math.abs(b.x - p.x))[0];
    }
    if (!to || to === p) return;
    this.choose(t, to);
    this.sound('click', { vol: 0.35, pitch: t ? 0.85 : 1.1 });
    this.sound('svup', { vol: 0.16, pitch: 1.3 });
    this.show.kurt3d.eyeLook.set(clamp(to.x / 5, -0.8, 0.8), -0.4);
  }

  private kit(id: TeamId): Bought {
    const has = new Set(this.bought[id].map((p) => p.id));
    return { turbo: has.has('turbo'), big: has.has('big'), plough: has.has('plough'), hat: has.has('hat'), gear: this.bought[id].map((p) => p.id).filter((i): i is 'cannon' | 'freeze' | 'magnet' => i === 'cannon' || i === 'freeze' || i === 'magnet') };
  }
  /** The garage as it should be with what the team has. */
  private fit(t: 0 | 1, now = false): void {
    const id = TEAM_IDS[t];
    const g = this.market.garages[t];
    g.dress(this.kit(id), now);
    const has = this.bought[id].map((p) => p.id);
    if (now) for (const k of ['snowman', 'keeper', 'kede'] as const) g.hire(k, has.includes(k));
    this.market.garages[1 - t].half = has.includes('biggoal') ? 5.2 : 3.3;
    for (const p of this.market.places) if (p.id !== 'bell') p.badges[t].visible = has.includes(p.id);
  }

  private buy(t: 0 | 1, p: Place): void {
    if (p.id === 'bell') return;
    const id = TEAM_IDS[t];
    const mine = this.bought[id];
    const item = itemById(p.id);
    const no = (text: string, line?: string) => {
      this.sound('error', { vol: 0.35 });
      this.note(t, text);
      this.show.input.rumble(id, 0.1, 0.5, 120);
      if (line) this.chat([line], 1);
    };
    if (mine.some((m) => m.id === p.id)) return no(T.mine);
    if (mine.length >= CONFIG.finale.slots) return no(T.full, F.full);
    const free = this.freeLeft(t);
    const price = free ? 0 : item.price;
    if (price > this.show.state.teams[id].score) return no(T.poor, F.poor);
    mine.push(free ? { id: p.id, paid: 0, free: true } : { id: p.id, paid: price });
    savePurchases(this.show.state, this.bought);
    if (price) this.show.state.addScore(id, -price, 'silent');
    this.sound('coin', { vol: 0.7 });
    this.sound('coin', { vol: 0.5, pitch: 1.3, delay: 0.09 });
    this.show.input.rumble(id, 0.4, 0.4, 160);
    this.note(t, free ? T.free : `−${formatPoints(price)}`, true);
    p.badges[t].visible = true;
    this.draw(t);
    this.deliver(t, p, p.id);
    const k = this.show.kurt3d;
    k.bounce();
    k.setMood('happy', 1.6);
    // the first who buys a thing hear all about it
    if (this.said.has(p.id)) this.chat(PRAISE, 2);
    else {
      this.said.add(p.id);
      this.talk.line(ABOUT[p.id], 2);
    }
  }

  /** It flies through the air, and is screwed on. */
  private deliver(t: 0 | 1, p: Place, id: UpgradeId): void {
    const { market } = this;
    const g = market.garages[id === 'biggoal' ? 1 - t : t];
    const from = p.root.position.clone();
    from.y += 0.5;
    const cars = ON_CARS.includes(id);
    this.sound('whoosh', { vol: 0.6, pitch: 1.2 });
    p.restock();
    if (id === 'snowman' || id === 'keeper' || id === 'kede') {
      g.hire(id, true, p.root.position);
      void this.tl.wait(0.76).then(() => {
        if (!this.bought[TEAM_IDS[t]].some((m) => m.id === id)) return;
        const at = g.target('goal', V(0, 0, 0));
        this.sound('thud', { vol: 0.7 });
        this.sound('tada', { vol: 0.45, pitch: 1.2 });
        this.puff(at.clone().setY(1.8), 22, 3.4, 1.7);
        this.stars(at, t, 34);
        g.goal.ring(0.6);
        g.cheer(id);
        this.shook = Math.max(this.shook, 0.16);
        this.party([t], 'cheer');
      });
      return;
    }
    const thing = p.thing.clone(true);
    thing.scale.setScalar(1);
    market.root.add(thing);
    const to = g.target(cars ? 'cars' : 'goal', V(0, 0, 0));
    const s = to.x < 0 ? -1 : 1;
    let trail = 0;
    void this.tl
      .tween(
        0.74,
        (k) => {
          thing.position.lerpVectors(from, to, k);
          thing.position.y += Math.sin(k * Math.PI) * 3.1;
          thing.rotation.set(k * 5, k * 9 * s, 0);
          thing.scale.setScalar(1 + Math.sin(k * Math.PI) * 0.9);
          if ((trail += 1) % 2 === 0) this.glow.emit(thing.position, { count: 2, jitter: 0.25, spread: 0.8, colors: ['#ffe14d', '#ffffff', t ? ADULTS : KIDS], size: [0.16, 0.4], life: [0.25, 0.55], gravity: 1.5 });
        },
        ease.inOutSine,
      )
      .then(() => {
        thing.removeFromParent();
        // (they may have regretted it while it was in the air)
        if (this.bought[TEAM_IDS[t]].some((m) => m.id === id)) this.fitted(t, id, to);
      });
  }

  private fitted(t: 0 | 1, id: UpgradeId, at: THREE.Vector3): void {
    const { market } = this;
    this.shook = Math.max(this.shook, 0.2);
    if (id === 'biggoal') {
      const g = market.garages[1 - t];
      this.fit(t);
      g.goal.ring(1);
      g.goal.hit(0, 1.4, 0.9);
      this.sound('boing', { vol: 0.8, pitch: 0.7 });
      this.sound('rattle', { vol: 0.5 });
      this.puff(at, 24, 4, 1.8);
      this.stars(at, t, 26);
      // that's not what the others had in mind
      this.party([1 - t], 'shock');
      this.party([t], 'laugh');
      return;
    }
    const g = market.garages[t];
    this.sound('clunk', { vol: 0.8 });
    this.sound('thud', { vol: 0.5, pitch: 1.2 });
    this.puff(at.clone().setY(1.3), 26, 4.2, 2.1);
    this.party([t], 'cheer');
    market.crowd.cheer(t, 0.9);
    if (id === 'big') {
      // pump … pump … pump!
      const { cars } = g;
      for (let i = 1; i <= 3; i++) {
        void this.tl.wait((i - 1) * 0.3).then(() => {
          if (!this.kit(TEAM_IDS[t]).big) return;
          for (const c of cars) c.grow = 1 + (0.32 * i) / 3 + 0.05;
          this.sound('pump', { vol: 0.8, pitch: 1.1 - i * 0.12 });
          this.sound('squeak', { vol: 0.35, pitch: 0.7 + i * 0.2 });
          if (i === 3) this.fit(t);
        });
      }
    } else {
      this.fit(t);
      for (const c of g.cars) c.bump(0, 1, 0.9);
      const y = id === 'hat' ? 3 : 1.7;
      for (const s of [-1.35, 1.35]) market.bolts.fly(V(g.root.position.x + s, y, 0.3), 1.6, id === 'hat' ? 4 : 11);
      this.sound('scratch', { vol: 0.4, pitch: 1.6, delay: 0.25 });
      this.sound('rattle', { vol: 0.4, pitch: 1.3, delay: 0.4 });
    }
    void this.tl.wait(0.85).then(() => {
      this.sound('perfect', { vol: 0.5 });
      this.stars(at, t, 30);
    });
  }

  private undo(t: 0 | 1): void {
    const id = TEAM_IDS[t];
    const last = this.bought[id].pop();
    if (!last) {
      this.sound('error', { vol: 0.2 });
      return;
    }
    savePurchases(this.show.state, this.bought);
    if (last.paid) this.show.state.addScore(id, last.paid, 'silent');
    const g = this.market.garages[last.id === 'biggoal' ? 1 - t : t];
    const what = ON_CARS.includes(last.id) ? 'cars' : 'goal';
    this.puff(g.target(what, V(0, 0, 0)), 18, 3.2, 1.7);
    g.hire(last.id, false);
    this.fit(t);
    this.sound('svup', { vol: 0.6, pitch: 0.8 });
    this.sound('pop', { vol: 0.5, delay: 0.15 });
    const p = this.market.places.find((o) => o.id === last.id);
    p?.nudge();
    this.note(t, last.free ? T.undo : `+${formatPoints(last.paid)}`, true);
    if (p) this.choose(t, p);
    this.chat([F.undo1, F.undo2], 1);
  }

  /** Ding! They've finished. */
  private ring(t: 0 | 1): void {
    this.ready[t] = true;
    this.market.places.find((p) => p.id === 'bell')!.nudge(1.6);
    this.sound('bell', { vol: 0.8, pitch: t ? 1.5 : 1.8 });
    this.sound('bell', { vol: 0.5, pitch: t ? 1.5 : 1.8, delay: 0.16 });
    this.market.look(t, null);
    this.at[t] = null;
    this.draw(t);
    this.party([t], 'arms');
    this.honk(t);
    if (this.ready.every(Boolean)) void this.run(() => this.close());
    else this.quiet = 0;
  }
  private wake(t: 0 | 1): void {
    this.ready[t] = false;
    this.choose(t, this.market.places.find((p) => p.id === 'bell')!);
    this.sound('click', { vol: 0.5 });
  }
  private honk(t: 0 | 1): void {
    this.sound('horn', { vol: 0.5, pitch: t ? 0.85 : 1.15 });
    for (const c of this.market.garages[t].cars) c.bump(0, 1, 0.5);
  }

  // ═════════════════════════════ it closes ═════════════════════════════

  private async close(): Promise<void> {
    if (this.phase !== 'shop') return;
    this.phase = 'outro';
    const { market, show } = this;
    for (const t of [0, 1] as const) {
      market.look(t, null);
      this.at[t] = null;
      this.panels[t].root.classList.add('off');
    }
    this.closing.classList.remove('on');
    this.root.classList.add('shop-shut');
    show.kurt.skip();
    show.kurt3d.wave(2);
    show.kurt3d.setMood('wow', 2);
    show.audio.setMusic(null, 1.2);
    this.sound('drumroll', { vol: 0.5 });
    // the gates open, and there's nothing but light and noise behind them
    this.sound('clunk', { vol: 0.9 });
    this.sound('rattle', { vol: 0.6, pitch: 0.6, delay: 0.1 });
    this.joy = 1;
    market.crowd.base = 0.75;
    void this.tl.tween(1.6, (v) => (market.gate = v), ease.outBack);
    this.tv.fly(GOODBYE, 5.4);
    this.party([0, 1], 'cheer');
    const talking = this.tell(F.shopDone);
    talking.catch(() => {}); // (the host may have gone somewhere else before anybody waits for it)
    await this.pause(1.1);
    this.sound('crowd', { vol: 1.6, pitch: 0.95 });
    this.sound('cheer', { vol: 0.8, pitch: 0.9 });
    this.driveIn();
    await this.pause(2.7);
    void this.lift(0, 0.9);
    await talking;
    if (TEAM_IDS.some((id) => !this.bought[id].length)) await this.tell(F.shopNone);
    this.settle();
    this.phase = 'done';
  }

  /** All four cars leave for the final. */
  private driveIn(): void {
    const { market } = this;
    const a = V(0, 0, 0);
    for (const t of [0, 1] as const) {
      const g = market.garages[t];
      g.gone = true;
      const s = t ? 1 : -1;
      g.plate.updateWorldMatrix(true, true);
      for (const slot of [0, 1] as const) {
        const car = g.cars[slot];
        car.root.getWorldPosition(a);
        const yaw = g.plate.rotation.y + g.looks[slot].yaw;
        market.root.add(car.root);
        const in1 = market.gateAt(t, -6, V(0, 0, 0));
        const in2 = market.gateAt(t, 2.6, V(0, 0, 0));
        const go = V(Math.sin(yaw), 0, Math.cos(yaw));
        const path = new THREE.CatmullRomCurve3([a.clone(), a.clone().addScaledVector(go, 2.2).setY(0), V(s * (GARAGE.x + 5.4), 0, 1.6), V(s * (GARAGE.x + 5.6), 0, -5), in1, in2], false, 'centripetal');
        // (the outer one first: it's nearest to the way out)
        const outer = (slot ? 1 : -1) === s;
        this.drives.push({ car: slot, team: t, path, t: outer ? -0.05 : -0.55, secs: 2.35 });
        Object.assign(g.looks[slot], { x: a.x, y: a.y, z: a.z, yaw });
        car.mood('cheer', 4);
      }
      this.sound('launch', { vol: 0.4, pitch: t ? 0.8 : 1 });
    }
  }
  private drive(dt: number): void {
    const p = V(0, 0, 0);
    const q = V(0, 0, 0);
    for (const d of this.drives) {
      const was = d.t;
      d.t += dt;
      if (d.t < 0) continue;
      const g = this.market.garages[d.team];
      const car = g.cars[d.car];
      const l = g.looks[d.car];
      if (was < 0) {
        this.sound('swoosh-up', { vol: 0.5, pitch: 0.8 + d.car * 0.2 });
        this.puff(V(l.x, 0.6, l.z - 1), 12, 2.6, 1.6);
      }
      const k = Math.min(1, d.t / d.secs);
      const e = k * k * (1.6 - 0.6 * k);
      d.path.getPointAt(Math.min(1, e), p);
      d.path.getTangentAt(Math.min(1, e), q);
      const inv = dt > 1e-4 ? 1 / dt : 0;
      l.vx = (p.x - l.x) * inv;
      l.vz = (p.z - l.z) * inv;
      l.x = p.x;
      l.y = p.y;
      l.z = p.z;
      l.yaw = Math.atan2(q.x, q.z);
      l.dash = 0.2;
      l.power = 0.8;
      car.root.visible = k < 1;
      if (k < 1) {
        car.nozzle(Math.random() < 0.5 ? -1 : 1, q);
        car.body.localToWorld(q);
        this.glow.emit(q, { count: 3, jitter: 0.14, spread: 1.2, colors: ['#fff2b0', '#ffb02e', '#ff5a1e'], size: [0.3, 0.75], life: [0.15, 0.4], grow: 0.3 });
        if (Math.random() < 0.5) this.puff(V(p.x, 0.25, p.z), 1, 1.2, 1.1);
      }
    }
  }

  /** The last picture: an empty square, open gates, and a lot of noise. (Also when the host couldn't wait.) */
  private settle(): void {
    const { market } = this;
    market.door = 0;
    market.gate = 1;
    this.joy = 1;
    market.crowd.base = 0.75;
    for (const g of market.garages) {
      if (!g.gone) continue;
      for (const c of g.cars) c.root.visible = false;
    }
    this.world.autoFireworks = 0.9;
    this.tv.hold(GOODBYE[GOODBYE.length - 1], 0.6);
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    const { market, show } = this;
    if (!market) return;
    this.stopArmed = Math.max(0, this.stopArmed - dt);
    const b = show.audio.beats();
    const beat = b === null ? 0 : Math.pow(1 - (((b % 1) + 1) % 1), 3);
    this.talk.update(dt);
    if (this.phase === 'shop') this.shopping(dt);
    this.drive(dt);
    market.update(dt, beat, this.joy);
    this.town.update(dt, beat);
    for (const f of this.fans) this.live(f, dt);
    for (const p of [this.glow, this.bits, this.smoke]) {
      p.update(dt);
      p.setScale(show.stage.renderer.domElement.height, this.world.camera.fov);
    }
    this.shook = Math.max(0, this.shook - dt * 0.55);
    this.tv.update(dt, NOBODY, this.shook * CONFIG.look.shake, dt);
    // it breathes a little, even when it stands still
    const cam = this.world.camera;
    cam.position.x += Math.sin(this.time * 0.31) * 0.12;
    cam.position.y += Math.sin(this.time * 0.23 + 1) * 0.06;

    const k = show.kurt3d;
    k.eyeLook.multiplyScalar(Math.exp(-dt * 1.3));
    if (this.wordsT > 0) {
      this.wordsT = show.kurt.speaking ? Math.max(this.wordsT - dt, 0.6) : this.wordsT - dt;
      if (this.wordsT <= 0) this.words.classList.remove('show');
    }
    for (const [i, p] of this.panels.entries()) {
      const score = show.state.teams[TEAM_IDS[i]].score;
      if (Math.abs(score - p.shown) > 0.5) p.shown += (score - p.shown) * (1 - Math.exp(-dt * 7));
      else p.shown = score;
      const text = formatPoints(Math.round(p.shown));
      if (p.points.textContent !== text) p.points.textContent = text;
      if (p.noteT > 0 && (p.noteT -= dt) <= 0) p.note.classList.remove('on');
    }
    // the crowd behind the wall
    this.murmur -= dt;
    if (this.murmur <= 0) {
      this.murmur = 2.4 + Math.random() * 0.8;
      this.sound('crowd', { vol: 0.28 + this.joy * 0.9, pitch: 0.66 + this.joy * 0.3 });
    }
  }

  private shopping(dt: number): void {
    const { input } = this.show;
    this.quiet += dt;
    this.hush = this.show.kurt.speaking ? 0.7 : this.hush - dt;
    // (no need to talk about a gift that has been unwrapped)
    if (this.explain[0] === F.shopFree && !this.freeLeft(this.free === 'kids' ? 0 : 1)) this.explain.shift();
    if (this.explain.length && this.hush <= 0 && this.talk.line(this.explain[0], 1)) {
      if (this.explain.shift() === F.shopKede) this.market.places.find((p) => p.id === 'kede')!.nudge(1.4);
    }
    if (this.bots) for (const t of [0, 1] as const) this.think(t, dt);
    // whoever holds the stick runs along the shelf
    for (const t of [0, 1] as const) {
      const id = TEAM_IDS[t];
      let [x, y] = [0, 0];
      for (const s of SLOTS) {
        const v = input.stick(id, s);
        if (Math.abs(v.x) > Math.abs(x)) x = v.x;
        if (Math.abs(v.y) > Math.abs(y)) y = v.y;
      }
      if (Math.max(Math.abs(x), Math.abs(y)) < 0.6 || this.ready[t]) {
        this.held[t] = 0;
        continue;
      }
      this.quiet = 0;
      this.held[t] += dt;
      if (this.held[t] < 0.42) continue;
      this.held[t] -= 0.17;
      if (Math.abs(x) >= Math.abs(y)) this.move(t, x < 0 ? 'LEFT' : 'RIGHT');
    }
    // one half of the family has been ready for a while
    if (this.ready.some(Boolean) && !this.ready.every(Boolean) && this.quiet > 5 && !this.said.has(F.waiting) && this.talk.line(F.waiting, 1)) this.said.add(F.waiting);
    if (!CONFIG.finale.shopSeconds) return;
    // the clock only runs while somebody is shopping: a fetched drink costs nothing
    if (this.quiet < ASLEEP || this.warned) this.left -= dt;
    if (this.left <= 25 && !this.warned) {
      this.warned = true;
      this.talk.line(F.hurry, 3);
      this.show.audio.setIntensity(1, 1);
      this.sound('bell', { vol: 0.5, pitch: 0.9 });
      this.closing.classList.add('on');
    }
    if (this.warned) {
      const s = Math.max(0, Math.ceil(this.left));
      const text = `${T.closing} ${s}`;
      if (this.closing.textContent !== text) {
        this.closing.textContent = text;
        if (s <= 5 && s > 0) this.sound('tick', { vol: 1.4 });
      }
      if (this.left <= 0) {
        for (const t of [0, 1] as const) this.ready[t] = true;
        this.sound('hooter', { vol: 0.5 });
        void this.run(() => this.close());
      }
    }
  }

  /** Those who aren't driving can't stand still either. */
  private live(f: Fan, dt: number): void {
    const { fig } = f;
    if (!f.drives) {
      f.t -= dt;
      if (f.t <= 0) {
        const wild = Math.random() < 0.55;
        f.t = wild ? 1.1 + Math.random() : 1.6 + Math.random() * 2.4;
        fig.play(wild ? pick<Emote>(['point', 'clap', 'jump', 'wave', 'arms']) : 'idle');
        fig.mood('happy');
      }
    }
    fig.update(dt);
  }
  private party(teams: number[], does: Emote): void {
    for (const f of this.fans) {
      if (!teams.includes(f.team)) continue;
      const sad = does === 'shock' || does === 'sad';
      if (f.drives) {
        const g = this.market.garages[f.team];
        g.cars.find((c) => c.fig === f.fig)?.mood(sad ? 'sad' : 'cheer', 1.7);
        continue;
      }
      f.fig.play(does);
      f.fig.mood(sad ? 'wow' : 'star', 1.8);
      f.t = 1.7 + Math.random() * 0.5;
    }
  }

  private puff(at: THREE.Vector3, count: number, spread: number, size: number): void {
    const n = Math.max(1, Math.round(count * Math.min(1, 0.4 + quality.tier.density)));
    this.smoke.emit(at, { count: n, jitter: spread * 0.22, spread, vel: V(0, 0.8, 0.6), colors: ['#c3cde4', '#a9b6d4', '#8f9fc4'], size: [size * 0.45, size * 1.05], life: [0.3, 0.75], gravity: -0.4, drag: 2.8, grow: 1.6 });
  }
  private stars(at: THREE.Vector3, t: 0 | 1, count: number): void {
    this.glow.emit(at, { count, jitter: 0.8, spread: 7, vel: V(0, 2.6, 1), colors: ['#ffe14d', '#ffffff', t ? ADULTS : KIDS], size: [0.2, 0.55], life: [0.35, 0.85], gravity: 9, drag: 1.4 });
    this.bits.emit(at, { count: Math.round(count * 0.7), jitter: 0.8, spread: 5, vel: V(0, 4, 1.5), colors: ['#ffe14d', '#ff5a6a', '#57e3ff', '#ffffff', t ? ADULTS : KIDS], size: [0.16, 0.32], life: [0.9, 1.8], gravity: 9, drag: 1.1 });
  }

  /** The computer goes shopping (for rehearsals with `?bots`): two or three things it can afford, and then the bell. */
  private think(t: 0 | 1, dt: number): void {
    const b = this.bot[t];
    b.t -= dt;
    if (b.t > 0 || this.ready[t]) return;
    b.t = rand(0.25, 0.55);
    const here = this.at[t];
    const id = TEAM_IDS[t];
    if (!here) return;
    if (!b.want) {
      const mine = this.bought[id];
      const money = this.show.state.teams[id].score;
      const can = this.market.places.filter((p) => p.id !== 'bell' && !mine.some((m) => m.id === p.id) && (this.freeLeft(t) || itemById(p.id).price <= money));
      b.want = mine.length < CONFIG.finale.slots && can.length && Math.random() < 0.9 ? pick(can).id : 'bell';
    }
    if (here.id === b.want) {
      b.want = '';
      b.t = rand(1.2, 2.4);
      this.press(t, 'A');
      return;
    }
    const to = this.market.places.find((p) => p.id === b.want)!;
    this.press(t, to.row !== here.row ? 'DOWN' : to.x < here.x ? 'LEFT' : 'RIGHT');
  }

  // ═════════════════════════════ the host ═════════════════════════════

  hostInfo(): SceneHostInfo {
    return { stop: this.phase === 'shop' ? STOPS.shop : null };
  }

  next(): boolean {
    switch (this.phase) {
      case 'intro':
      case 'outro':
        this.show.kurt.skip();
        this.skip?.();
        this.skip = null;
        return true;
      case 'shop':
        if (this.stopArmed > 0) {
          for (const t of [0, 1] as const) this.ready[t] = true;
          void this.run(() => this.close());
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast(T.again, 2000);
        return true;
      default:
        return false;
    }
  }
}
