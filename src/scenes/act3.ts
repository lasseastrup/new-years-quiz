import '../styles/act3.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { BOARD2 } from '../content/boards.ts';
import { BOARD2_UPGRADES as KAOS, upgradeLine, type Upgrade } from '../content/upgrades.ts';
import { DEFAULT_INTENSITY } from '../engine/audio.ts';
import { CamRig } from '../engine/camrig.ts';
import { disposeObject, textMesh } from '../engine/textures.ts';
import { clamp, el, esc, ease, lerp, pick, rand, shuffle } from '../engine/util.ts';
import type { Show } from '../engine/show.ts';
import { resultTeams, type CellResult } from '../games/common.ts';
import { face } from '../ui/faces.ts';
import { BoardScene, catchUpJoker, type Cell } from './board.ts';
import { KURVE, KURVE_TEKST } from '../content/spil/kurve.ts';
import { plate } from '../figures/shapes.ts';
import type { Cube, CubeHome } from './surprises/homes.ts';
import { ROCKET_FLIGHT } from '../spectacle/rocket.ts';
import { BOX, type FieldBox } from './tivoli/boxes.ts';
import { dropFair, hideFair, takeFair, type Fair } from './tivoli/fair.ts';

type V3 = [number, number, number];

// ═══════════════════════════════════════════════════════════════════════════
//  Runde 2 – NYTÅRSTIVOLI: five attractions on the ice in the middle of town
//  (tivoli/), each with three glass boxes to play for (600–1000 points), and
//  in each box the little world its game takes place in. A game dives *into*
//  its box, and comes back out of it when it's over.
//
//  For every field that's played the KAOS-PAKKE puts up something more round
//  the fair (content/upgrades.ts, spectacle/).
// ═══════════════════════════════════════════════════════════════════════════

interface Block {
  cell: Cell;
  box: FieldBox;
  /** (the box's own: everything else hangs on it) */
  mesh: FieldBox['mesh'];
  home: THREE.Vector3;
  /** Which way it looks when it hangs where it belongs. */
  yaw: number;
  phase: number;
  hl: number;
  /** true while the board's idle animation controls the box */
  free: boolean;
}

const CAM_POS: V3 = [0, 7.4, 21.5];
const CAM_TARGET: V3 = [0, 6.7, 0];
const FOV = 50;
const KURT_BOARD: V3 = [12.6, 0.3, 3.4];
const KURT_YAW = -0.5;
/** Far enough back to see the whole KAOS. */
const WIDE_POS: V3 = [0, 10.5, 39];
const WIDE_TARGET: V3 = [0, 23, -60];
/** Up over the board, to see the giant rocket go. */
const LAUNCH_POS: V3 = [-13, 23, -10];
const LAUNCH_TARGET: V3 = [1, 19, -64];
/** Outside the gate. */
const GATE_POS: V3 = [0, 4.8, 67];
const GATE_TARGET: V3 = [0, 8.6, 41.5];
/** Along the tops of the attractions, from one end to the other. */
const DOLLY: readonly [V3, V3] = [[-9.5, 11.9, 12.6], [9.5, 11.9, 12.6]];
/** When Kurt says the name of each of them (seconds into LINES.b2intro3). */
const NAMED = [0.05, 1.22, 2.38, 3.5, 4.62] as const;
const GOLD = '#ffe14d';

/** What Kurt's mother gives to those who win her favourite field (scenes/surprises/momcall.ts). */
const MOM_POINTS = 200;

/**
 * How much of the KAOS-PAKKE is in when `n` of `fields` have been played. There
 * are more things than fields, so now and then two come at once.
 */
const due = (n: number, fields: number): number => (n <= 0 ? 0 : Math.min(KAOS.length, Math.floor((n * KAOS.length) / fields + 0.6 + 1e-6)));

const tmp = new THREE.Vector3();

export class Board3D extends BoardScene {
  level = 3;
  mode = 'world' as const;
  private rig!: CamRig;
  private fair!: Fair;
  private blocks = new Map<string, Block>();
  private ui!: HTMLElement;
  private turnEl!: HTMLElement;
  private flash!: HTMLElement;
  /** KAOS upgrades installed (content/upgrades.ts). */
  private ups = 0;
  private meter!: HTMLElement;
  private slots: HTMLElement[] = [];
  private news: HTMLElement | null = null;
  /** The heart on his mother's favourite field. */
  private heart: { key: string; root: THREE.Group; beat: THREE.Object3D } | null = null;
  /** The camera is at home, and leans a little to where the cursor is. */
  private atBoard = false;
  private lean = 0;
  private lastSel = '';
  /** The family have found their places (the first time they're just there). */
  private settled = false;
  /** Those who have won it haven't been shown yet. */
  private unpaid = '';
  /** Kurt: where he's going, if he's going somewhere. */
  private readonly goal = new THREE.Vector3(...KURT_BOARD);
  private readonly speed = new THREE.Vector3();
  private kurtFree = true;
  /** The world's own glow, for whoever comes after us. */
  private glow = { strength: 0, threshold: 0 };
  private kurtYaw = KURT_YAW;

  constructor(show: Show) {
    super(show, BOARD2);
  }

  enter(): void {
    const st = this.show.stage;
    this.fair = takeFair(this.show);
    st.warmUp();
    const w = this.world;
    // a few fireworks far off, without the flash that lights up the whole board each time
    w.autoFireworks = 0.15;
    w.autoFireworksFlash = 0.25;
    // hundreds of lamps: with the everyday glow they'd fog the whole picture
    this.glow = { ...w.bloom };
    w.bloom.strength *= 0.62;
    w.bloom.threshold = 1.2;
    w.pipe.exposure = 0.96;
    w.pipe.rays.strength = 0.12;
    this.rig = new CamRig(w.camera, this.tl).set([0, 11, 36], CAM_TARGET);
    this.rig.sway = 0.1;
    this.widen();
    this.show.kurt.setLook('none');
    this.show.audio.setMusic('synthwave');
    this.loadState();
    this.ups = Math.min(KAOS.length, due(Object.keys(this.used).length, this.cols * this.rows), this.show.state.get<number>(this.k('ups'), 0));
    // the music gets wilder with every KAOS upgrade, too
    this.show.audio.setIntensity(this.ups / KAOS.length, 0);
    this.ui = this.html('r3');
    this.turnEl = el('div', 'b3-turn away');
    this.flash = el('div', 'b3-flash hidden');
    this.meter = this.buildMeter();
    this.ui.append(this.turnEl, this.meter, this.flash);
    w.spectacle.setActive(KAOS.slice(0, this.ups).map((u) => u.id), true);
    // build the rest bit by bit in the background, so the installs later don't stutter
    w.spectacle.prewarm();
    this.updateMeter();

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.scale.setScalar(1);
    k.root.position.set(...KURT_BOARD);
    k.root.rotation.set(0, KURT_YAW, 0);

    const back = this.takePending();
    if (back) this.unpaid = back.key;
    this.setUp();
    if (back) {
      void this.run(() => this.backFromGame(back));
      return;
    }
    const fresh = this.fresh;
    void this.run(async () => {
      if (fresh) {
        await this.opening();
        await this.kaosIntro();
        await catchUpJoker(this, this.show);
        this.show.kurt.hide();
        this.markIntroDone();
      } else {
        void this.rig.to(CAM_POS, CAM_TARGET, 2.2, ease.inOutCubic);
        this.fair.crew.gone();
        this.fair.crew.scatter();
        await this.wait(2.1);
        if (this.testing) await this.surpriseThem();
      }
      this.startTurn();
    });
  }

  /** The board as it is right now: which boxes have been won, and by whom. */
  private setUp(): void {
    const { fair } = this;
    for (const [key, box] of fair.boxes) {
      const cell = this.cellOf(key);
      const home = fair.homes.get(key)!;
      const b: Block = { cell, box, mesh: box.mesh, home, yaw: fair.spot(cell.c).yaw, phase: rand(0, 6), hl: 0, free: true };
      this.blocks.set(key, b);
      box.mesh.visible = true;
      box.power = 1;
      this.put(b);
      this.showWinners(b);
    }
    for (const r of fair.rides) {
      r.on = true;
      r.hot = 0;
      r.power = 1;
    }
    fair.gate.root.visible = false;
    fair.strings = fair.lights = 1;
    fair.crew.visible = true;
    fair.crew.gone();
    const mom = this.show.state.get<string | null>(this.k('mor'), null);
    // (also when it has just been won: it's paid out when the board comes back, see momPays)
    if (mom) this.putHeart(mom);
  }

  /** A box is where it belongs. */
  private put(b: Block): void {
    b.mesh.position.copy(b.home);
    b.mesh.rotation.set(0, b.yaw, 0);
    b.mesh.scale.setScalar(1);
  }

  /** Those who won it stand in the box, as figures cut out of cardboard. */
  private showWinners(b: Block): void {
    const { key } = b.cell;
    const res = this.used[key];
    if (!res || key === this.unpaid) {
      b.box.use(null);
      return;
    }
    b.box.use({ colors: resultTeams(res).map((t) => CONFIG.teams[t].color), faces: this.winnersOf(key).map((m) => face(this.show, m)) });
    b.box.rise(1);
  }

  private putHeart(key: string): void {
    this.dropHeart();
    const b = this.blocks.get(key);
    if (!b) return;
    const root = new THREE.Group();
    const beat = new THREE.Mesh(
      plate((s) => {
        s.moveTo(0, -0.95);
        s.bezierCurveTo(-1.7, 0.2, -0.95, 1.35, 0, 0.55);
        s.bezierCurveTo(0.95, 1.35, 1.7, 0.2, 0, -0.95);
      }, 0.3, 0.16),
      new THREE.MeshStandardMaterial({ color: '#ff2f78', roughness: 0.2, emissive: '#ff1a60', emissiveIntensity: 0.6, envMapIntensity: 2 }),
    );
    beat.position.set(BOX.w / 2 - 0.12, BOX.h / 2 - 0.05, BOX.d / 2 + 0.2);
    beat.rotation.z = -0.22;
    const tag = textMesh(KURVE_TEKST.momField, 0.46, { size: 72, color: '#ffffff', bg: '#ff2f78', radius: 30, padding: 18 });
    tag.position.set(0, -BOX.h / 2 - 0.02, BOX.d / 2 + 0.3);
    (tag.material as THREE.MeshBasicMaterial).color.setScalar(0.6);
    root.add(beat, tag);
    b.mesh.add(root);
    this.heart = { key, root, beat };
  }
  private dropHeart(): void {
    if (!this.heart) return;
    this.heart.root.removeFromParent();
    disposeObject(this.heart.root);
    this.heart = null;
  }
  /** Somebody has played his mother's favourite field. */
  private async momPays(cell: Cell): Promise<void> {
    if (this.heart?.key !== cell.key) return;
    const at = this.heart.beat.getWorldPosition(new THREE.Vector3());
    this.dropHeart();
    this.show.state.set(this.k('mor'), null);
    const res = this.used[cell.key];
    const teams = res ? resultTeams(res) : [];
    if (!teams.length) return;
    this.world.fireworks.emit(at, { count: 260, speed: 7, size: 0.16, colors: ['#ff2f78', '#ff9ac4', '#ffffff'], life: 1.5, grav: 0.2, drag: 1.6 });
    this.show.audio.play('heart');
    this.show.audio.play('sparkle', { delay: 0.1 });
    for (const t of teams) {
      this.show.state.addScore(t, MOM_POINTS);
      this.show.hud.pulse(t);
    }
    await this.say(KURVE.momWin, { bubble: false });
  }

  // ═════════════════════════════ the opening ═════════════════════════════

  /**
   * In through the gate. The lamps come on as we go, the boxes come down with
   * their little worlds in them, and each attraction lights up when Kurt says
   * its name.
   */
  private async opening(): Promise<void> {
    const { fair, rig } = this;
    const { audio: a, kurt3d: k } = this.show;
    this.meter.classList.add('hidden');
    for (const r of fair.rides) {
      r.on = false;
      r.power = 0;
    }
    for (const b of this.blocks.values()) {
      b.box.power = 0;
      b.free = false;
      b.mesh.visible = false;
    }
    fair.strings = 0.06;
    fair.crew.visible = false;
    const { gate } = fair;
    gate.root.visible = true;
    gate.glow(0);
    rig.set(GATE_POS, GATE_TARGET);
    // he goes in front, and looks back to see if we're coming
    this.kurtFree = false;
    k.root.position.set(4.6, 3.4, 53);
    k.root.rotation.set(0, -0.2, 0);

    await this.wait(0.35);
    const n = gate.signs.length;
    a.play('poweron', { vol: 0.8 });
    void this.tl.tween(1.9, (v) => gate.glow(v * (n + 1.5)), ease.linear);
    for (let i = 0; i < n; i++) a.play('bell', { delay: 0.12 + i * 0.14, pitch: 0.8 + i * 0.07, vol: 0.22 });
    await this.wait(1.7);
    a.play('fanfare');
    this.world.fireworks.salvo(4, 0.8);
    const v = this.def.values;
    const title = this.html('r3-title', `<div class="pop-in">RUNDE 2</div>`);
    const one = this.say(LINES.b2intro1);
    one.catch(() => {});
    void this.wait(2.1).then(() => title.append(el('div', 'pop-in', `${v[0]}–${v[v.length - 1]} POINT!`)));
    await this.wait(0.5);
    // through it
    const from = k.root.position.clone();
    void this.tl.tween(3.9, (q) => {
      k.root.position.lerpVectors(from, tmp.set(...KURT_BOARD), q);
      k.root.position.y += Math.sin(q * Math.PI) * 1.6;
      k.root.rotation.y = -0.2 + (KURT_YAW + 0.2) * q + Math.sin(q * Math.PI) * 0.5;
      k.root.rotation.z = Math.sin(q * Math.PI * 2) * -0.16;
    }, ease.inOutSine);
    void this.tl.tween(2.4, (q) => (fair.strings = 0.06 + 0.94 * q), ease.inOutSine, 1.2);
    a.play('whoosh', { pitch: 0.6, delay: 0.9, vol: 0.6 });
    await rig.path([[0, 4.7, 54], [0, 5.4, 41], [0, 6.6, 30], CAM_POS], CAM_TARGET, 4.3, ease.inOutSine);
    gate.root.visible = false;
    await one;
    title.classList.add('out');
    void this.wait(0.5).then(() => title.remove());

    const two = this.say(LINES.b2intro2);
    two.catch(() => {});
    await this.wait(1.5);
    await this.lower();
    // … and there's a world in each of them
    for (const [i, b] of [...this.blocks.values()].sort((p, q) => p.cell.c + p.cell.r * 0.8 - q.cell.c - q.cell.r * 0.8).entries()) {
      void this.tl.tween(0.55, (q) => (b.box.power = q), ease.outQuad, i * 0.1);
      a.play('tok', { delay: i * 0.1, pitch: 0.75 + i * 0.05, vol: 0.5 });
    }
    await two;

    // the attractions, one at a time
    const [p0, p1] = DOLLY;
    await rig.to(p0, [p0[0] * 0.86, 11.9, 0], 1.0, ease.inOutCubic);
    const three = this.say(LINES.b2intro3);
    three.catch(() => {});
    let t = 0;
    void rig.to(p1, [p1[0] * 0.86, 11.9, 0], 5.3, ease.inOutSine);
    for (const r of fair.rides) {
      const at = NAMED[Math.min(r.index, NAMED.length - 1)];
      await this.wait(Math.max(0, at - t));
      t = Math.max(t, at);
      r.on = true;
      r.cheer(0.8);
      a.play('poweron', { pitch: 0.8 + r.index * 0.09, vol: 0.8 });
      a.play('sparkle', { delay: 0.15, vol: 0.4 });
    }
    await three;
    await this.wait(0.35);
    // and here's the family
    fair.crew.visible = true;
    fair.crew.gone();
    fair.crew.arrive();
    a.play('cheer', { vol: 0.5 });
    fair.crowd.cheer('all', 1);
    fair.crowd.startWave();
    await rig.to(CAM_POS, CAM_TARGET, 1.7, ease.inOutCubic);
    this.kurtFree = true;
    // (they say hello before something goes wrong)
    await this.wait(1.3);
  }

  /** The boxes come down on their wires, one column after the other. */
  private async lower(): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const b of this.blocks.values()) {
      const { c, r } = b.cell;
      b.free = false;
      b.mesh.visible = true;
      const from = b.home.clone().add(new THREE.Vector3(0, 13 + (this.rows - r) * 1.4, 2.4));
      b.mesh.position.copy(from);
      const delay = c * 0.12 + (this.rows - 1 - r) * 0.09;
      if (r === 0) this.show.audio.play('whoosh', { delay, vol: 0.32, pitch: 0.8 + c * 0.12 });
      this.show.audio.play('thud', { delay: delay + 0.62, vol: 0.2, pitch: 1.1 + c * 0.08 });
      tasks.push(
        this.tl.tween(1.05, (v) => {
          b.mesh.position.lerpVectors(from, b.home, v);
          b.mesh.rotation.set(Math.sin(v * 9) * 0.1 * (1 - v), b.yaw, Math.sin(v * 7 + c) * 0.06 * (1 - v));
        }, ease.outBack, delay).then(() => {
          b.free = true;
        }),
      );
    }
    await Promise.all(tasks);
  }

  // ═════════════════════════════ every turn ═════════════════════════════

  protected onTurn(): void {
    const t = this.turn;
    const team = CONFIG.teams[t];
    this.turnEl.style.setProperty('--team', team.color);
    this.turnEl.innerHTML = `<b>${team.emoji} ${esc(team.name.toUpperCase())}S TUR</b>
      <div class="turn-row">${this.asks()}${this.hints()}</div>`;
    this.turnEl.classList.remove('away');
    // (long names, or everything at once: it still has to fit in between the two scores)
    this.turnEl.style.scale = String(Math.min(1, 900 / this.turnEl.offsetWidth));
    const { cursor } = this.fair;
    cursor.color.set(this.joker ? GOLD : team.color);
    cursor.joker = this.joker ? 1 : 0;
    this.lastSel = '';
    this.atBoard = true;
  }

  /** The cursor is somewhere else (or gone: ''). */
  private select(key: string): void {
    const before = this.lastSel;
    this.lastSel = key;
    if (!key) return;
    const { c } = this.cellOf(key);
    const { crew, rides, homes } = this.fair;
    crew.visible = true;
    crew.choose(this.turn, rides[c], homes.get(key)!.y, this.cols, !this.settled);
    this.settled = true;
    if (before) crew.nudge(this.turn);
  }

  /** A point in front of the camera: `right`/`up` offsets at `dist` units away. */
  private camPoint(right: number, up: number, dist: number): THREE.Vector3 {
    const pos = new THREE.Vector3(...CAM_POS);
    const dir = new THREE.Vector3(...CAM_TARGET).sub(pos).normalize();
    const r = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const u = new THREE.Vector3().crossVectors(r, dir);
    return pos.addScaledVector(dir, dist).addScaledVector(r, right).addScaledVector(u, up);
  }

  /** It's about this one: the lights go down on the others (0 = all alike … 1 = quite). */
  private alone(cell: Cell, k: number): void {
    for (const b of this.blocks.values()) if (b.cell.key !== cell.key) b.box.power = 1 - 0.82 * k;
    for (const r of this.fair.rides) r.on = k < 0.5 || r.index === cell.c;
    this.fair.strings = 1 - 0.7 * k;
  }

  /** The box floats out to us over everybody's heads, and we fly into it. */
  protected async openCell(cell: Cell): Promise<void> {
    const b = this.blocks.get(cell.key)!;
    const { audio: a } = this.show;
    this.turnEl.classList.add('away');
    this.atBoard = false;
    a.play('swoosh-up', { pitch: 1.3 });
    a.play('boot', { vol: 0.3, pitch: 1.3, delay: 0.1 });
    for (const r of this.fair.crew.of(this.turn)) r.play('cheer', 2, null, 'happy');
    b.free = false;
    const from = b.mesh.position.clone();
    const to = this.camPoint(0, -0.1, 6.4);
    const s0 = b.mesh.scale.x;
    const ry = b.mesh.rotation.y;
    await this.tl.tween(
      1.0,
      (v) => {
        const up = Math.sin(v * Math.PI);
        b.mesh.position.lerpVectors(from, to, v);
        b.mesh.position.y += up * 1.1;
        b.mesh.rotation.set(up * 0.22, ry * (1 - v) - up * 0.4 * Math.sign(from.x || 1), up * 0.08);
        b.mesh.scale.setScalar(s0 + (1 - s0) * v);
        b.box.power = 1 + 0.25 * v;
        this.alone(cell, v);
      },
      ease.inOutCubic,
    );
    a.play('swoosh-up', { pitch: 0.7 });
    a.play('whoosh', { delay: 0.35 });
    const cam0 = this.rig.pos.clone();
    const tgt0 = this.rig.target.clone();
    const center = b.mesh.position.clone();
    const inside = center.clone().add(new THREE.Vector3(0, 0.3, 0.95));
    this.flash.classList.remove('hidden');
    this.flash.style.setProperty('--cat', cell.cat.color);
    this.flash.style.opacity = '0';
    await this.tl.tween(
      1.15,
      (v) => {
        this.rig.pos.lerpVectors(cam0, inside, v);
        this.rig.target.lerpVectors(tgt0, center.clone().add(new THREE.Vector3(0, 0.1, -2)), Math.min(1, v * 1.4));
        this.flash.style.opacity = String(clamp((v - 0.66) / 0.34));
      },
      ease.inCubic,
    );
  }

  /** Those who won, in front of the attraction. */
  private before(c: number): { pos: THREE.Vector3; look: THREE.Vector3 } {
    const r = this.fair.rides[c];
    return { pos: r.point(0, 4.9, 17.2, new THREE.Vector3()), look: r.point(0, 4.7, 0, new THREE.Vector3()) };
  }

  /** Back from a game: we pull out of the box, the winners come gliding in, and then they're in it. */
  protected async closeCell(cell: Cell, res: CellResult | undefined): Promise<void> {
    const b = this.blocks.get(cell.key)!;
    const { fair, rig } = this;
    const { audio: a, kurt3d } = this.show;
    const ride = fair.rides[cell.c];
    const teams = res ? resultTeams(res) : [];
    this.flash.classList.remove('hidden');
    this.flash.style.setProperty('--cat', cell.cat.color);
    this.flash.style.opacity = '1';
    b.free = false;
    this.put(b);
    this.alone(cell, 1);
    for (const r of fair.rides) r.power = r.on ? 1 : 0;
    this.settled = true;
    const out = (z: number, y = 0) => ride.point(0, b.home.y + y, z, new THREE.Vector3());
    rig.set(out(1.35, 0.12), out(-2, 0.05));
    if (res) fair.crew.celebrate(ride, this.winnersOf(cell.key), teams, 0.4);
    else fair.crew.scatter(true);
    a.play('whoosh', { pitch: 0.7 });
    void this.tl.tween(0.6, (v) => (this.flash.style.opacity = String(1 - v))).then(() => this.flash.classList.add('hidden'));
    if (!res) {
      // it wasn't finished: out again, and that's that
      this.unpaid = '';
      void this.tl.tween(1.4, (v) => this.alone(cell, 1 - v), ease.inOutSine);
      await rig.path([out(3), CAM_POS], CAM_TARGET, 1.7, ease.inOutCubic);
      b.free = true;
      this.atBoard = true;
      return;
    }
    const { pos, look } = this.before(cell.c);
    await rig.path([out(3.2, 0.4), ride.point(0, 6.4, 8.5, new THREE.Vector3()), pos], look, 1.45, ease.inOutSine);

    // it comes forward and turns round, and there they are
    a.play('swoosh-up', { pitch: 1.4, vol: 0.5 });
    const from = b.mesh.position.clone();
    const show = ride.point(0, 7.2, 3.4, new THREE.Vector3());
    let turned = false;
    await this.tl.tween(0.85, (v) => {
      b.mesh.position.lerpVectors(from, show, v);
      b.mesh.rotation.y = b.yaw + v * Math.PI * 2;
      b.mesh.scale.setScalar(1 + 0.12 * v);
      if (v < 0.5 || turned) return;
      turned = true;
      this.unpaid = '';
      this.showWinners(b);
      b.box.rise(0);
    }, ease.inOutCubic);
    a.play('stamp', { vol: 0.7 });
    void this.tl.tween(0.55, (v) => b.box.rise(v), ease.outBack);
    if (teams.length) {
      this.explode(b, teams[0]);
      a.play('cheer', { vol: 0.6 });
      kurt3d.setMood('happy', 2.6);
      kurt3d.twirl();
      ride.cheer(1);
      for (const t of teams) fair.crowd.cheer(t === 'kids' ? 0 : 1, 1);
      if (teams.length === 1) fair.crowd.sad(teams[0] === 'kids' ? 1 : 0, 0.7);
    } else {
      a.play('thud', { vol: 0.5 });
      fair.crowd.sad(0, 0.8);
      fair.crowd.sad(1, 0.8);
    }
    await this.wait(teams.length ? 1.6 : 0.8);
    // home again, and the lights come up on the rest
    void this.tl.tween(0.9, (v) => {
      b.mesh.position.lerpVectors(show, b.home, v);
      b.mesh.scale.setScalar(1.12 - 0.12 * v);
      this.alone(cell, 1 - v);
    }, ease.inOutCubic).then(() => {
      b.free = true;
    });
    if (this.ups >= this.due && this.heart?.key !== cell.key) {
      fair.crew.scatter();
      await rig.to(CAM_POS, CAM_TARGET, 1.1, ease.inOutCubic);
    }
  }

  /** How much of the KAOS-PAKKE should be here by now. */
  private get due(): number {
    return due(Object.keys(this.used).length, this.cols * this.rows);
  }

  private explode(b: Block, t: TeamId): void {
    const pos = b.mesh.getWorldPosition(new THREE.Vector3());
    const fw = this.world.fireworks;
    const col = CONFIG.teams[t].color;
    fw.emit(pos, { count: 700, speed: 9, size: 0.1, colors: [col, '#ffffff', b.cell.cat.color], life: 1.6, grav: 0.35, drag: 1.3, sparkle: true });
    fw.launch({
      to: new THREE.Vector3(rand(-90, 90), rand(90, 130), rand(-380, -300)),
      colors: [col, '#ffffff'],
      shape: pick(['peony', 'ring', 'crackle'] as const),
      size: 3,
    });
    this.rig.shake(0.15);
    this.show.audio.play('boom', { vol: 0.5, pitch: 1.6 });
  }

  protected async revealDouble(): Promise<void> {
    const cell = this.cell(this.cur.c, this.cur.r);
    const { fair } = this;
    fair.cursor.color.set(GOLD);
    fair.cursor.joker = 1;
    fair.rides[cell.c].cheer(1);
    for (const r of fair.crew.of(this.turn)) r.play('jump', 4, 0, 'star');
    this.show.kurt3d.setMood('wow', 3);
    await this.wait(0.35);
    await super.revealDouble();
  }

  // ═════════════════════════════ and the end ═════════════════════════════

  protected async outro(): Promise<void> {
    this.turnEl.classList.add('away');
    this.atBoard = false;
    this.news?.remove();
    const { fair } = this;
    const fw = this.world.fireworks;
    const a = this.show.audio;
    a.setMusic('synthwave');
    if (this.ups < KAOS.length) {
      // ended early: the rest of the KAOS-PAKKE goes in all at once
      await this.say(LINES.b2rest);
      void this.rig.to(WIDE_POS, WIDE_TARGET, 2.6, ease.inOutCubic);
      for (let i = this.ups; i < KAOS.length; i++) {
        void this.install(i, 'fast');
        await this.wait(0.36);
      }
      await this.wait(1.6);
    } else {
      await this.rig.to(WIDE_POS, WIDE_TARGET, 2.6, ease.inOutCubic);
    }
    this.meter.classList.add('done');
    this.meter.querySelector('.k3-label')!.innerHTML = '<span>🤯 KAOS-PAKKEN</span><b>FÆRDIG ✔</b>';
    a.play('tada');
    fw.salvo(10, 1.4);
    fair.crowd.cheer('all', 1);
    fair.crowd.startWave();
    fair.crew.party();
    this.rig.shake(0.3);
    await this.say(LINES.b2done);
    // (nothing he says may stand in front of what comes now)
    this.show.kurt.hide();
    await this.rig.to(CAM_POS, CAM_TARGET, 1.8, ease.inOutCubic);
    this.world.autoFireworks = 1;
    // every box becomes a rocket
    for (const b of shuffle([...this.blocks.values()])) {
      b.free = false;
      const from = b.mesh.position.clone();
      const to = new THREE.Vector3(from.x * 14, rand(80, 120), rand(-300, -220));
      a.play('launch', { vol: 0.4 });
      const teams = resultTeams(this.used[b.cell.key] ?? 'none');
      void this.tl
        .tween(1.1, (v) => {
          b.mesh.position.lerpVectors(from, to, v);
          b.mesh.position.z += Math.sin(Math.min(1, v * 9) * Math.PI) * 3;
          b.mesh.rotation.x += 0.2;
        }, ease.inQuad)
        .then(() => {
          b.mesh.visible = false;
          fw.burst(to, { size: 2.6, colors: teams.length ? [CONFIG.teams[teams[0]].color, '#ffffff'] : [b.cell.cat.color, '#ffffff'] });
        });
      await this.wait(0.13);
    }
    await this.wait(1.2);
    await this.launchRocket();
    // everything glides out again while Kurt talks
    void this.rig.to(CAM_POS, CAM_TARGET, 2, ease.inOutCubic);
    this.world.spectacle.setActive([]);
    this.meter.classList.add('hidden');
    fair.crowd.cheer('all', 1);
    await this.say(LINES.b2outro);
  }

  /** The KAOS-PAKKE's last trick: everyone counts down and the giant rocket behind the board takes off. */
  private async launchRocket(): Promise<void> {
    const sp = this.world.spectacle;
    if (sp.amount('rocket') < 0.5) return;
    const a = this.show.audio;
    await this.rig.path([[-5, 20, 8], LAUNCH_POS], LAUNCH_TARGET, 2.6, ease.inOutCubic);
    const count = this.html('r3-title');
    for (const n of ['3', '2', '1']) {
      count.innerHTML = `<div class="pop-in">${n}</div>`;
      a.play('beep', { pitch: 0.9 });
      await this.wait(0.85);
    }
    count.innerHTML = '<div class="pop-in">AFFYR! 🚀</div>';
    sp.act('rocket', 'launch');
    a.play('launch', { pitch: 0.45, vol: 1.2 });
    a.play('boom', { pitch: 0.35, vol: 0.8 });
    this.rig.shake(0.5);
    await this.wait(1.2);
    count.remove();
    // back as it climbs, so that there's room for what comes next
    void this.rig.to([0, 20, 34], [0, 62, -64], ROCKET_FLIGHT - 1.2, ease.inOutSine);
    await this.wait(ROCKET_FLIGHT - 1.2);
    a.play('boom', { vol: 1.2 });
    a.play('tada', { delay: 0.3 });
    this.world.fireworks.salvo(6, 1.4);
    this.rig.shake(0.35);
    await this.wait(2.6);
  }

  // ───────────────────────────── KAOS-PAKKEN ─────────────────────────────

  private buildMeter(): HTMLElement {
    const m = el('div', 'k3-meter', `<div class="k3-label"><span>🤯 KAOS-PAKKEN</span><b>${KAOS.length} nytårsløjer</b></div><div class="k3-slots"></div>`);
    const box = m.querySelector('.k3-slots')!;
    this.slots = KAOS.map(() => box.appendChild(el('i')));
    return m;
  }

  private updateMeter(): void {
    this.slots.forEach((s, i) => {
      s.classList.toggle('on', i < this.ups);
      s.textContent = i < this.ups ? KAOS[i].icon : '';
    });
  }

  /** Kurt has fetched a package that's far too big, so it installs one piece per field. */
  private async kaosIntro(): Promise<void> {
    const a = this.show.audio;
    a.play('glitch');
    this.show.kurt3d.setMood('wow', 3);
    await this.say(LINES.b2kaos1);
    const box = el(
      'div',
      'k3-inst',
      `<div class="inst-win">
        <div class="inst-bar"><div class="inst-dots"><i></i><i></i><i></i></div>nytaarskaos.exe ⚠️</div>
        <div class="inst-body">
          <div class="inst-title">KAOS-PAKKEN 🤯</div>
          <div class="inst-sub">${KAOS.length} vanvittige nytårsløjer · ikke testet · ingen garanti</div>
          <div class="inst-progress"><div class="inst-fill"></div><div class="inst-pct">0 %</div></div>
          <div class="inst-log"></div>
        </div>
      </div>`,
    );
    this.ui.appendChild(box);
    this.show.stage.bars(1, 'rgba(0, 0, 0, .35)');
    const win = box.querySelector<HTMLElement>('.inst-win')!;
    const fill = box.querySelector<HTMLElement>('.inst-fill')!;
    const pct = box.querySelector<HTMLElement>('.inst-pct')!;
    const log = box.querySelector<HTMLElement>('.inst-log')!;
    const setPct = (p: number) => {
      fill.style.width = `${p}%`;
      pct.textContent = `${Math.round(p)} %`;
    };
    const line = (html: string, cls = '') => log.appendChild(el('div', cls, html));
    a.play('boot', { vol: 0.6 });
    await this.tl.tween(0.45, (v) => (win.style.transform = `scale(${0.6 + 0.4 * v})`), ease.outBack);
    line('Henter KAOS-PAKKEN fra internettet …');
    await this.tl.tween(1.0, (v) => setPct(v * 4));
    line('Tjekker, om computeren kan klare det … nej.');
    await this.wait(0.8);
    a.play('error');
    line('⚠️ FEJL: Pakken er for stor. Den kan ikke komme ind ad døren.', 'err');
    await this.say(LINES.b2kaos2);
    line('Plan B: Én ting, hver gang et felt er spillet ✔', 'ok');
    a.play('install');
    await this.wait(0.9);

    // the window shrinks into the meter at the top
    this.meter.classList.remove('hidden');
    const sc = this.show.stage.scale;
    const m = this.meter.getBoundingClientRect();
    const r = win.getBoundingClientRect();
    const dx = (m.left + m.width / 2 - (r.left + r.width / 2)) / sc;
    const dy = (m.top + m.height / 2 - (r.top + r.height / 2)) / sc;
    a.play('whoosh', { pitch: 1.3 });
    const anim = win.animate(
      [
        { transform: 'none', opacity: 1 },
        { transform: `translate(${dx}px, ${dy}px) scale(${(m.width / r.width).toFixed(3)}, ${(m.height / r.height).toFixed(3)})`, opacity: 0.2 },
      ],
      { duration: 700, easing: 'cubic-bezier(.6,0,.3,1)', fill: 'forwards' },
    );
    box.animate([{ backgroundColor: 'rgba(0,0,0,.35)' }, { backgroundColor: 'rgba(0,0,0,0)' }], { duration: 700, fill: 'forwards' });
    this.show.stage.bars(0, '', 0.7);
    await anim.finished.catch(() => {});
    box.remove();
    this.meter.animate([{ scale: '1' }, { scale: '1.15' }, { scale: '1' }], { duration: 420, easing: 'ease-out' });
    a.play('pop');
  }

  protected home(): CubeHome {
    const block = (c: Cube) => this.blocks.get(c.key)!;
    const kurt = new THREE.Vector3(...KURT_BOARD);
    const { fair } = this;
    return {
      world: this.world,
      rig: this.rig,
      eye: new THREE.Vector3(...CAM_POS),
      aim: new THREE.Vector3(...CAM_TARGET),
      kurt,
      hide: (on) => {
        this.ui.style.visibility = on ? 'hidden' : '';
        this.show.stage.setMode(on ? 'off' : this.mode);
        this.atBoard = !on;
        if (on) {
          fair.crew.leave();
          return;
        }
        fair.crew.scatter();
        this.show.audio.setMusic('synthwave', 0.5);
        this.show.audio.setIntensity(this.ups / KAOS.length, 0.5);
        // everybody back to where they were (it may have been cut short)
        const k = this.show.kurt3d;
        k.root.visible = true;
        k.root.position.copy(kurt);
        k.root.rotation.set(0, KURT_YAW, 0);
        k.root.scale.setScalar(1);
        void this.rig.to(CAM_POS, CAM_TARGET, this.rig.pos.distanceTo(new THREE.Vector3(...CAM_POS)) < 0.1 ? 0 : 1.1);
      },
      cubes: () => [...this.blocks.values()].map((b) => ({ key: b.cell.key, col: b.cell.c, row: b.cell.r, box: b.box, mesh: b.mesh, home: b.home, yaw: b.yaw, color: b.cell.cat.color, used: !!this.used[b.cell.key] })),
      fair,
      hold: (c, on) => (block(c).free = !on),
      meter: (on) => this.meter.classList.toggle('hidden', !on),
      favourite: (c) => {
        this.show.state.set(this.k('mor'), c.key);
        this.putHeart(c.key);
      },
    };
  }

  protected async afterCell(cell: Cell): Promise<void> {
    const paid = this.heart?.key === cell.key;
    await this.momPays(cell);
    if (this.ups >= this.due) {
      if (paid) {
        this.fair.crew.scatter();
        await this.rig.to(CAM_POS, CAM_TARGET, 1.1, ease.inOutCubic);
      }
      return;
    }
    // the last thing before something else happens gets Kurt's whole line, and so does the first one of two
    while (this.ups < this.due) await this.install(this.ups, this.ups + 1 < this.due ? 'more' : this.over || this.surpriseNext ? 'last' : 'normal');
  }

  /**
   * Install KAOS upgrade `i`: the camera flies off to where it appears, it
   * fades in, a slot in the meter lights up and Kurt says what it is.
   */
  private async install(i: number, how: 'normal' | 'more' | 'last' | 'fast'): Promise<void> {
    const u = KAOS[i];
    const sp = this.world.spectacle;
    const a = this.show.audio;
    const fast = how === 'fast';
    const look = sp.look(u.id);
    if (!fast) {
      a.play('swoosh-up', { vol: 0.5 });
      this.turnEl.classList.add('away');
      this.atBoard = false;
      if (look) await this.fly(look.pos, look.target, 1.4);
    }
    this.ups = Math.max(this.ups, i + 1);
    this.show.state.set(this.k('ups'), this.ups);
    a.setIntensity(this.ups / KAOS.length);
    sp.install(u.id);
    this.updateMeter();
    a.play('install', { pitch: 1 + i * 0.03, vol: fast ? 0.5 : 1 });
    if (!fast) a.play('sparkle', { delay: 0.2, vol: 0.7 });
    const slot = this.slots[i];
    slot.classList.remove('pop');
    void slot.offsetWidth;
    slot.classList.add('pop');
    if (fast) return;
    this.special(u);
    this.showNews(u);
    if (how === 'normal') {
      this.quietTurn = true;
      void this.run(() => this.say(upgradeLine(u), { bubble: false }));
      await this.wait(2.3);
    } else {
      await this.say(upgradeLine(u), { bubble: false });
    }
    if (how !== 'normal') return;
    this.fair.crew.scatter();
    await this.fly(CAM_POS, CAM_TARGET, 1.3);
  }

  /** To something, or home again: over the roofs, if it's on the other side of the houses or the board is in the way. */
  private fly(pos: THREE.Vector3Tuple, target: THREE.Vector3Tuple, secs: number): Promise<void> {
    const to = new THREE.Vector3(...pos);
    const { rig } = this;
    const beyond = (p: THREE.Vector3) => Math.hypot(p.x, p.z - 5) > 40;
    // (the board stands at z = 0)
    const k = rig.pos.z / (rig.pos.z - to.z);
    const through = k > 0 && k < 1 && Math.abs(lerp(rig.pos.x, to.x, k)) < 12;
    if (!through && !beyond(to) && !beyond(rig.pos)) return rig.to(pos, target, secs, ease.inOutCubic);
    const mid = rig.pos.clone().lerp(to, 0.52);
    mid.y = Math.max(mid.y, 26);
    return rig.path([mid, to], target, secs * 1.3, ease.inOutCubic);
  }

  /** Extra fun the moment some upgrades arrive (the delays match their fade-ins in the spectacle). */
  private special(u: Upgrade): void {
    const a = this.show.audio;
    const k = this.show.kurt3d;
    switch (u.id) {
      case 'bomb':
        // the fuse, the bang, and everything that was in it
        a.play('sizzle', { delay: 0.35, vol: 0.6 });
        a.play('boom', { delay: 1.16, vol: 0.6, pitch: 1.35 });
        a.play('crackle', { delay: 1.2, vol: 0.6 });
        a.play('horn', { delay: 1.75, vol: 0.5, pitch: 1.3 });
        break;
      case 'kransekage':
        for (let i = 0; i < 15; i++) a.play('thud', { delay: 0.42 + i * 0.08, vol: 0.28, pitch: 0.8 + i * 0.07 });
        a.play('sparkle', { delay: 1.9 });
        break;
      case 'chairs':
        for (let i = 0; i < 5; i++) {
          a.play('boing', { delay: 0.5 + i * 0.167, vol: 0.4, pitch: 0.85 + i * 0.12 });
          a.play('thud', { delay: 0.53 + i * 0.167, vol: 0.3, pitch: 1.2 });
        }
        break;
      case 'glasses':
        // clink, clink, clink … and then it wobbles
        for (let i = 0; i < 8; i++) a.play('bell', { delay: 0.45 + i * 0.15, vol: 0.13, pitch: 2.5 + (i % 4) * 0.2 + i * 0.06 });
        a.play('rattle', { delay: 1.6, vol: 0.4, pitch: 1.6 });
        a.play('bell', { delay: 2.15, vol: 0.2, pitch: 3 });
        break;
      case 'airballoon':
        for (let i = 0; i < 4; i++) {
          a.play('pump', { delay: 0.12 + i * 0.38, vol: 0.7, pitch: 0.95 + i * 0.08 });
          a.play('squeak', { delay: 0.42 + i * 0.38, vol: 0.5, pitch: 0.8 + i * 0.12 });
        }
        break;
      case 'moon':
        a.play('whoosh', { pitch: 0.55 });
        a.play('boing', { delay: 1.37, vol: 0.7, pitch: 0.7 });
        break;
      case 'cod':
        a.play('splash', { delay: 0.1, vol: 0.6 });
        a.play('whoosh', { delay: 0.3, pitch: 0.6 });
        a.play('splash', { delay: 0.7, vol: 0.4, pitch: 1.3 });
        break;
      case 'butler':
        // he never sees that tiger
        for (let i = 0; i < 2; i++) a.play('step', { delay: 0.25 + i * 0.3, vol: 0.5 });
        a.play('thud', { delay: 0.9, vol: 0.6, pitch: 1.2 });
        a.play('boing', { delay: 0.95, vol: 0.5, pitch: 1.3 });
        a.play('rattle', { delay: 1.05, vol: 0.5, pitch: 1.3 });
        a.play('bell', { delay: 2.05, vol: 0.2, pitch: 2.6 });
        break;
      case 'disco':
        a.play('squeak', { vol: 0.4, pitch: 0.5 });
        a.play('sparkle', { delay: 1.1 });
        a.play('tada', { delay: 1.3, vol: 0.4 });
        k.twirl();
        break;
      case 'wheel':
        a.play('tada', { delay: 1.2, vol: 0.5 });
        k.twirl();
        break;
      case 'train':
        a.play('choo', { delay: 0.9 });
        a.play('choo', { delay: 1.85 });
        break;
      case 'champagne':
        a.play('pop', { delay: 1.1, pitch: 0.75, vol: 1.3 });
        a.play('sparkle', { delay: 1.2 });
        break;
      case 'crystal':
        a.play('freeze', { vol: 0.6 });
        a.play('sizzle', { delay: 0.5, vol: 0.35, pitch: 1.4 });
        break;
      case 'clock':
        a.play('boom', { vol: 0.4, pitch: 0.5 });
        // somebody rings a bicycle bell up there
        a.play('bell', { delay: 1.6, vol: 0.3, pitch: 2.2 });
        a.play('bell', { delay: 1.74, vol: 0.3, pitch: 2.2 });
        a.play('bell', { delay: 2.4, vol: 0.7 });
        break;
      case 'ufo':
        a.play('freeze', { pitch: 0.6 });
        a.play('swoosh-up', { pitch: 1.4, delay: 0.6 });
        break;
      case 'giant':
        a.play('boot', { vol: 0.5, pitch: 0.8 });
        a.play('sizzle', { delay: 1.8, vol: 0.4, pitch: 1.2 });
        break;
      case 'dragon':
      case 'rocket':
        a.play('boom', { vol: 0.7, pitch: 0.5 });
        a.play('whoosh', { pitch: 0.4, delay: 0.2 });
        break;
    }
  }

  private showNews(u: Upgrade): void {
    this.news?.remove();
    const n = el('div', 'k3-news', `<big><i>${u.icon}</i>${esc(u.name)}</big><div><small>KAOS-PAKKEN · ${KAOS.indexOf(u) + 1} af ${KAOS.length}</small><em>${esc(u.joke)}</em></div>`);
    this.ui.appendChild(n);
    this.news = n;
    void this.tl
      .wait(4.4)
      .then(() => {
        n.classList.add('out');
        return this.tl.wait(0.45);
      })
      .then(() => n.remove());
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    super.update(dt);
    if (!this.fair) return;
    const { fair, time } = this;
    const { audio } = this.show;
    const pulse = this.world.spectacle.beatSource();
    const key = this.phase === 'board' ? `${this.cur.c}-${this.cur.r}` : this.phase === 'opening' ? this.lastSel : '';
    if (key !== this.lastSel) this.select(key);
    if (this.heart) this.heart.beat.scale.setScalar(0.44 * (1 + 0.16 * Math.exp(-((time * 1.25) % 1) * 4)));
    // the KAOS-PAKKE turns them to ice at some point
    const ice = this.world.spectacle.amount('crystal');
    const cursor = this.phase === 'board' ? this.blocks.get(key) : undefined;
    for (const b of this.blocks.values()) {
      const sel = b === cursor;
      b.hl += ((sel ? 1 : 0) - b.hl) * (1 - Math.exp(-dt * 10));
      b.box.freeze(ice, () => this.world.scene.environment!);
      b.box.update(dt, b.hl, pulse);
      if (!b.free) continue;
      // (they hang on wires, and there's a little wind)
      const sway = Math.sin(time * 0.9 + b.phase) * 0.018;
      // (those at the top come out less, and a little lower, or they'd cover the name above them)
      const top = b.cell.r === 0;
      const out = b.hl * (top ? 0.7 : 1.15);
      b.mesh.position.set(b.home.x + Math.sin(b.yaw) * out, b.home.y + Math.sin(time * 1.4 + b.phase) * 0.035 + b.hl * (top ? -0.34 : 0.06), b.home.z + Math.cos(b.yaw) * out);
      b.mesh.scale.setScalar(1 + b.hl * (top ? 0.02 : 0.12));
      b.mesh.rotation.set(sway * 0.6 + b.hl * Math.sin(time * 1.9) * 0.035, b.yaw + sway + b.hl * Math.sin(time * 1.4) * 0.1, sway * 0.5);
    }
    for (const r of fair.rides) r.hot += ((cursor?.cell.c === r.index ? 1 : 0) - r.hot) * (1 - Math.exp(-dt * 7));
    const { root } = fair.cursor;
    if (cursor) {
      root.position.copy(cursor.mesh.position).addScaledVector(tmp.set(Math.sin(cursor.yaw), 0, Math.cos(cursor.yaw)), BOX.d / 2 - 0.1);
      root.rotation.copy(cursor.mesh.rotation);
      root.scale.copy(cursor.mesh.scale);
      fair.beam.color.set(CONFIG.teams[this.turn].color);
      fair.beam.position.copy(root.position).addScaledVector(tmp, 2.4);
      fair.look.set(cursor.home.x, cursor.home.z);
    }
    fair.cursor.update(dt, !!cursor, time);
    fair.beam.intensity += ((cursor ? 2.4 : 0) - fair.beam.intensity) * (1 - Math.exp(-dt * 10));
    // a soft light from the front on the family, and more of it when they've won something
    const party = this.phase === 'closing' ? fair.rides[this.cur.c].root.position.x : null;
    const glide = 1 - Math.exp(-dt * 3);
    fair.warm.position.x += ((party ?? this.lean * 5) - fair.warm.position.x) * glide;
    fair.warm.intensity += ((party === null ? 7 : 13) - fair.warm.intensity) * glide;
    fair.crew.update(dt, audio.beats() ?? time * 2.1);
    this.flyKurt(dt);
    if (this.atBoard && this.phase === 'board') {
      // (it leans a little to where the cursor is)
      const k = this.cols > 1 ? (this.cur.c / (this.cols - 1)) * 2 - 1 : 0;
      this.lean += (k - this.lean) * (1 - Math.exp(-dt * 2.6));
      this.rig.pos.set(...CAM_POS).x += this.lean * 0.55;
      this.rig.target.set(...CAM_TARGET).x += this.lean * 0.3;
    } else this.lean *= Math.exp(-dt * 3);
    fair.update(dt, pulse);
    this.rig.update(dt);
    this.widen();
  }

  /** He's where he belongs, unless he's needed somewhere else. */
  private flyKurt(dt: number): void {
    if (!this.kurtFree || this.phase === 'surprise') {
      this.speed.set(0, 0, 0);
      return;
    }
    const { root, eyeLook } = this.show.kurt3d;
    this.goal.set(...KURT_BOARD);
    let left = Math.min(dt, 0.1);
    while (left > 0) {
      const h = Math.min(left, 1 / 90);
      left -= h;
      // a spring that doesn't swing
      const w = 3.6;
      tmp.copy(this.goal).sub(root.position).multiplyScalar(w * w).addScaledVector(this.speed, -2 * w);
      this.speed.addScaledVector(tmp, h);
      root.position.addScaledVector(this.speed, h);
    }
    // he watches what they point at
    const at = this.lastSel ? this.fair.homes.get(this.lastSel) : null;
    const look = at && !this.show.kurt.speaking ? clamp((at.x - root.position.x) / 14, -1, 1) : 0;
    eyeLook.x += (look - eyeLook.x) * (1 - Math.exp(-dt * 6));
    this.kurtYaw += (KURT_YAW + look * 0.35 - this.kurtYaw) * (1 - Math.exp(-dt * 4));
    root.rotation.y = this.kurtYaw;
  }

  /** A window that's narrower than 16:9 shows just as much of the fair from side to side, and more above and below. */
  private widen(): void {
    // (a surprise has a camera of its own)
    if (this.phase === 'surprise') return;
    const cam = this.world.camera;
    const wide = Math.max(1, (16 / 9) * (window.innerHeight / window.innerWidth));
    const fov = wide < 1.004 ? FOV : THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(FOV) / 2) * wide));
    if (Math.abs(cam.fov - fov) < 0.01) return;
    cam.fov = fov;
    cam.updateProjectionMatrix();
  }

  exit(): void {
    super.exit();
    this.dropHeart();
    for (const b of this.blocks.values()) b.box.freeze(0, () => this.world.scene.environment!);
    // it stands there, out of sight, until the game is over; and when there are no more games it's taken down
    if (this.phase === 'done' || this.phase === 'outro') dropFair();
    else hideFair();
    // (it has to let go of the glow first)
    this.world.spectacle.clear();
    Object.assign(this.world.bloom, { strength: this.glow.strength, threshold: this.glow.threshold });
    this.world.camera.fov = FOV;
    this.world.camera.updateProjectionMatrix();
    this.world.autoFireworksFlash = 1;
    this.show.audio.setMusic('synthwave');
    // the games (and whatever comes next) get the everyday music, not the board's
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }
}
