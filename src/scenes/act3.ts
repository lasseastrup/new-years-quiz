import '../styles/act3.css';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { BOARD2 } from '../content/boards.ts';
import { BOARD2_UPGRADES as KAOS, upgradeLine, type Upgrade } from '../content/upgrades.ts';
import { DEFAULT_INTENSITY } from '../engine/audio.ts';
import { CamRig } from '../engine/camrig.ts';
import { BTN_COLORS } from '../engine/input.ts';
import { FONT_FUN, disposeObject, textMesh } from '../engine/textures.ts';
import { el, esc, ease, pick, rand, shuffle } from '../engine/util.ts';
import type { Show } from '../engine/show.ts';
import { resultTeams, type CellResult } from '../games/common.ts';
import { face } from '../ui/faces.ts';
import { BoardScene, catchUpJoker, type Cell } from './board.ts';
import { KURVE, KURVE_TEKST } from '../content/spil/kurve.ts';
import { plate } from '../figures/shapes.ts';
import type { Cube, CubeHome } from './surprises/homes.ts';
import { ROCKET_FLIGHT } from '../spectacle/landmarks.ts';

type V3 = [number, number, number];
const FONT_EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

// ═══════════════════════════════════════════════════════════════════════════
//  Runde 2 – the 3D board: 6 game categories × 3 cubes (600–1000 points).
//  Questions hover next to the chosen cube; game fields dive *into* the cube
//  and start a split-screen game, which returns here when it's over.
// ═══════════════════════════════════════════════════════════════════════════

interface Block {
  cell: Cell;
  mesh: THREE.Mesh<RoundedBoxGeometry, THREE.MeshPhysicalMaterial>;
  home: THREE.Vector3;
  phase: number;
  hl: number;
  /** true while the board's idle animation controls the cube */
  free: boolean;
}

const CUBE = 2.3;
const SPACING_X = 3.25;
const SPACING_Y = 2.8;
/** The top row (the board is centred a little above the camera's aim, clear of the turn banner). */
const ROW0_Y = 8.7;
const CAM_POS: V3 = [0, 7.4, 21.5];
const CAM_TARGET: V3 = [0, 6.7, 0];
const KURT_BOARD: V3 = [12, 0.3, 1.8];
/** Far enough back to see the whole KAOS. */
const WIDE_POS: V3 = [0, 13, 58];
const WIDE_TARGET: V3 = [0, 30, -60];
/** Up over the board, to see the giant rocket go. */
const LAUNCH_POS: V3 = [0, 30, 70];
const LAUNCH_TARGET: V3 = [0, 40, -64];
const WHITE = new THREE.Color(1, 1, 1);

function faceCanvas(draw: (g: CanvasRenderingContext2D) => void, bg: string): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  g.fillStyle = bg;
  g.fillRect(0, 0, 256, 256);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  draw(g);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

/**
 * A cube's plastic colour, no brighter than a mid red: on light yellow plastic
 * under the key light the white numbers had nothing to stand out against.
 */
function cubeColor(out: THREE.Color): THREE.Color {
  const lum = 0.2126 * out.r + 0.7152 * out.g + 0.0722 * out.b;
  return lum > 0.32 ? out.multiplyScalar(0.32 / lum) : out;
}

function valueTexture(value: number, color: string): THREE.CanvasTexture {
  const bg = new THREE.Color(color).multiplyScalar(0.2).getStyle();
  return faceCanvas((g) => {
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 7;
    g.beginPath();
    g.roundRect(20, 20, 216, 216, 38);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = `700 ${value >= 1000 ? 84 : 100}px ${FONT_FUN}`;
    g.fillText(String(value), 128, 138);
  }, bg);
}

/** Who won the cube: their heads along its bottom edge. (`emoji` = when there are none.) */
function usedTexture(emoji: string, color: string, heads: HTMLCanvasElement[] = []): THREE.CanvasTexture {
  const bg = new THREE.Color(color).multiplyScalar(0.25).getStyle();
  return faceCanvas((g) => {
    if (!heads.length) {
      g.font = `${emoji.length > 2 ? 96 : 140}px ${FONT_EMOJI}`;
      g.fillText(emoji, 128, 140);
      return;
    }
    const sky = g.createRadialGradient(128, 150, 20, 128, 150, 190);
    sky.addColorStop(0, new THREE.Color(color).multiplyScalar(0.85).getStyle());
    sky.addColorStop(1, new THREE.Color(color).multiplyScalar(0.3).getStyle());
    g.fillStyle = sky;
    g.fillRect(0, 0, 256, 256);
    // (the shoulders may go over the edge, the faces may not)
    const n = heads.length;
    const size = [0, 280, 236, 190, 168][n] ?? 150;
    const step = [0, 0, 108, 70, 52][n] ?? 190 / (n - 1);
    heads.forEach((h, i) => g.drawImage(h, 128 + (i - (n - 1) / 2) * step - size / 2, 250 - size * 0.86, size, size));
  }, bg);
}

/** What Kurt's mother gives to those who win her favourite field (scenes/surprises/momcall.ts). */
const MOM_POINTS = 200;

export class Board3D extends BoardScene {
  level = 3;
  mode = 'world' as const;
  private rig!: CamRig;
  private blocks = new Map<string, Block>();
  private board = new THREE.Group();
  /** The names and pictures over the columns. */
  private heads: THREE.Object3D[] = [];
  private ring!: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private ringLight = new THREE.PointLight('#ffffff', 0, 10, 1.5);
  private dim = 0;
  private ui!: HTMLElement;
  private turnEl!: HTMLElement;
  private flash!: HTMLElement;
  /** KAOS upgrades installed – one per played field (content/upgrades.ts). */
  private ups = 0;
  private meter!: HTMLElement;
  private slots: HTMLElement[] = [];
  private news: HTMLElement | null = null;
  private crystalOn = false;
  /** The heart on his mother's favourite field. */
  private heart: { key: string; root: THREE.Group; beat: THREE.Object3D } | null = null;

  constructor(show: Show) {
    super(show, BOARD2);
  }

  enter(): void {
    const st = this.show.stage;
    st.warmUp();
    const w = this.world;
    // a few fireworks far off, without the flash that lights up the whole board each time
    w.autoFireworks = 0.15;
    w.autoFireworksFlash = 0.25;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set([0, 11, 36], CAM_TARGET);
    this.rig.sway = 0.12;
    this.show.kurt.setLook('none');
    this.show.audio.setMusic('synthwave');
    this.loadState();
    this.ups = Math.min(KAOS.length, Object.keys(this.used).length, this.show.state.get<number>(this.k('ups'), 0));
    // the music gets wilder with every KAOS upgrade, too
    this.show.audio.setIntensity(this.ups / KAOS.length, 0);
    this.buildBoard();
    this.ui = this.html('r3');
    this.turnEl = el('div', 'b3-turn hidden');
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
    k.root.position.set(...KURT_BOARD);
    k.root.rotation.y = -0.5;

    const back = this.takePending();
    if (back) {
      void this.run(() => this.backFromGame(back));
      return;
    }
    const fresh = this.fresh;
    void this.run(async () => {
      let title: HTMLElement | null = null;
      if (fresh) {
        const v = this.def.values;
        title = this.html('r3-title', `<div class="pop-in">RUNDE 2</div><div class="pop-in" style="animation-delay:.3s">${v[0]}–${v[v.length - 1]} POINT! 🧊</div>`);
        this.show.audio.play('fanfare');
        this.meter.classList.add('hidden');
      }
      void this.rig.to(CAM_POS, CAM_TARGET, 3, ease.inOutCubic);
      await this.assembleBoard();
      if (fresh) {
        await this.say(LINES.b2intro1);
        title?.remove();
        await this.say(LINES.b2intro2);
        await this.say(LINES.b2intro3);
        await this.kaosIntro();
        await catchUpJoker(this, this.show);
        this.show.kurt.hide();
        this.markIntroDone();
      } else if (this.testing) await this.surpriseThem();
      this.startTurn();
    });
  }

  private buildBoard(): void {
    const geo = new RoundedBoxGeometry(CUBE, CUBE, CUBE, 5, 0.28);
    const cats = this.def.categories;
    cats.forEach((cat, c) => {
      const x = (c - (cats.length - 1) / 2) * SPACING_X;
      const icon = textMesh(cat.icon, 1.3, { font: FONT_EMOJI, size: 140, padding: 10 });
      icon.position.set(x, ROW0_Y + CUBE / 2 + 2.0, 0);
      const name = textMesh(cat.name, 0.68, { size: 84, color: '#1b1240', bg: cat.color, radius: 40, padding: 22 });
      name.position.set(x, ROW0_Y + CUBE / 2 + 0.8, 0);
      this.board.add(icon, name);
      this.heads.push(icon, name);
      for (let r = 0; r < this.rows; r++) {
        const cell = this.cell(c, r);
        const mat = new THREE.MeshPhysicalMaterial({
          color: cubeColor(new THREE.Color(cat.color)),
          roughness: 0.3,
          metalness: 0.05,
          clearcoat: 1,
          clearcoatRoughness: 0.4,
          emissive: '#ffffff',
          emissiveMap: valueTexture(this.def.values[r], cat.color),
          emissiveIntensity: 1,
        });
        const mesh = new THREE.Mesh(geo, mat);
        const home = new THREE.Vector3(x, ROW0_Y - r * SPACING_Y, 0);
        mesh.position.copy(home);
        this.board.add(mesh);
        const b: Block = { cell, mesh, home, phase: rand(0, 6), hl: 0, free: true };
        const res = this.used[cell.key];
        if (res) this.styleUsed(b, res);
        this.blocks.set(cell.key, b);
      }
    });
    const keyLight = new THREE.PointLight('#ffffff', 26, 55, 1.2);
    // high and to the side: from straight ahead its gloss whited out the numbers on the front faces
    keyLight.position.set(-11, 19, 9);
    const fill = new THREE.PointLight('#a66bff', 15, 45, 1.2);
    fill.position.set(9, 2, 10);
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(CUBE * 0.82, 0.08, 12, 80),
      // The top of the ring passes the column name over a top-row cube. Drawn after the solid
      // things but before the names (renderOrder 10), and without writing depth, so the name
      // stays readable on top of the ring instead of being cut in half by it.
      new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false, transparent: true, depthWrite: false }),
    );
    this.ring.renderOrder = 5;
    this.ring.visible = false;
    this.board.add(keyLight, fill, this.ring, this.ringLight);
    this.add3D(this.board);
    const mom = this.show.state.get<string | null>(this.k('mor'), null);
    // (also when it has just been won: it's paid out when the board comes back, see momPays)
    if (mom) this.putHeart(mom);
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
    beat.position.set(0.98, 0.98, 1.12);
    beat.rotation.z = -0.22;
    const tag = textMesh(KURVE_TEKST.momField, 0.46, { size: 72, color: '#ffffff', bg: '#ff2f78', radius: 30, padding: 18 });
    tag.position.set(0, -1.12, 1.3);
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

  private async assembleBoard(quick = false): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const b of this.blocks.values()) {
      b.free = false;
      const from = b.home.clone().add(new THREE.Vector3(rand(-5, 5), -20, -10));
      b.mesh.position.copy(from);
      const delay = quick ? 0 : (b.cell.c * this.rows + b.cell.r) * 0.05;
      if (!quick && b.cell.r === 0) this.show.audio.play('whoosh', { delay, vol: 0.3, pitch: rand(0.8, 1.4) });
      tasks.push(
        this.tl
          .tween(
            quick ? 0.01 : 1.2,
            (v) => {
              b.mesh.position.lerpVectors(from, b.home, v);
              b.mesh.rotation.x = (1 - v) * Math.PI * 2;
            },
            ease.outBack,
            delay,
          )
          .then(() => {
            b.free = true;
          }),
      );
    }
    await Promise.all(tasks);
  }

  private styleUsed(b: Block, res: CellResult): void {
    const teams = resultTeams(res);
    const heads = this.winnersOf(b.cell.key).map((m) => face(this.show, m));
    const m = b.mesh.material;
    m.emissiveMap?.dispose();
    if (teams.length === 1) {
      const t = CONFIG.teams[teams[0]];
      m.color.set(t.color);
      m.emissiveMap = usedTexture(t.emoji, t.color, heads);
      m.emissiveIntensity = 0.9;
    } else if (teams.length === 2) {
      m.color.set('#ffd23f');
      m.emissiveMap = usedTexture(`${CONFIG.teams.kids.emoji}${CONFIG.teams.adults.emoji}`, '#ffd23f', heads);
      m.emissiveIntensity = 0.9;
    } else {
      m.color.set('#2a2f4a');
      m.emissiveMap = usedTexture('✖️', '#2a2f4a');
      m.emissiveIntensity = 0.45;
    }
    if (heads.length) {
      // a picture, not a lamp: the plastic's own colour would wash it out
      m.color.multiplyScalar(0.07);
      m.emissiveIntensity = 0.72;
    }
    m.roughness = 0.55;
    m.clearcoat = 0.4;
    m.needsUpdate = true;
  }

  protected onTurn(): void {
    const t = this.turn;
    const team = CONFIG.teams[t];
    this.turnEl.className = `b3-turn ${t}`;
    this.turnEl.style.setProperty('--team', team.color);
    this.turnEl.innerHTML = `<b>${team.emoji} ${esc(team.name.toUpperCase())}S TUR</b>
      <div class="turn-row"><span>🎮 ${esc(this.show.state.holderName(t))} vælger med ✛ og
      <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t, 'A'))}</span></span>${this.hints()}</div>`;
    this.show.kurt3d.eyeLook.set(t === 'kids' ? -0.7 : 0, -0.2);
  }

  /** A point in front of the camera: `right`/`up` offsets at `dist` units away. */
  private camPoint(right: number, up: number, dist: number): THREE.Vector3 {
    const pos = new THREE.Vector3(...CAM_POS);
    const dir = new THREE.Vector3(...CAM_TARGET).sub(pos).normalize();
    const r = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const u = new THREE.Vector3().crossVectors(r, dir);
    return pos.addScaledVector(dir, dist).addScaledVector(r, right).addScaledVector(u, up);
  }

  /** The cube flies up to us, and we fly into it. */
  protected async openCell(cell: Cell): Promise<void> {
    const b = this.blocks.get(cell.key)!;
    this.turnEl.classList.add('hidden');
    const a = this.show.audio;
    a.play('swoosh-up', { pitch: 1.3 });
    b.free = false;
    b.mesh.material.emissiveIntensity = 0.9;
    this.world.content.attach(b.mesh);
    const from = b.mesh.position.clone();
    const to = this.camPoint(0, 0.4, 9);
    const s0 = b.mesh.scale.x;
    const rx0 = b.mesh.rotation.x;
    const ry0 = b.mesh.rotation.y;
    await this.tl.tween(
      1.0,
      (v) => {
        b.mesh.position.lerpVectors(from, to, v);
        b.mesh.position.y += Math.sin(v * Math.PI) * 1.4;
        b.mesh.rotation.y = ry0 * (1 - v) + v * Math.PI * 2;
        b.mesh.rotation.x = rx0 * (1 - v) + Math.sin(v * Math.PI) * 0.5;
        b.mesh.scale.setScalar(s0 + (1 - s0) * v);
        this.dim = v;
        this.board.position.set(0, -0.4 * v, -6 * v);
      },
      ease.inOutCubic,
    );
    a.play('swoosh-up', { pitch: 0.7 });
    a.play('whoosh', { delay: 0.5 });
    const cam0 = this.rig.pos.clone();
    const tgt0 = this.rig.target.clone();
    const center = b.mesh.position.clone();
    this.flash.classList.remove('hidden');
    this.flash.style.setProperty('--cat', cell.cat.color);
    this.flash.style.opacity = '0';
    await this.tl.tween(
      1.3,
      (v) => {
        b.mesh.rotation.y += 0.02 + v * 0.25;
        b.mesh.scale.setScalar(1 + v * v * 1.5);
        this.rig.pos.lerpVectors(cam0, center, v * 0.96);
        this.rig.target.lerpVectors(tgt0, center.clone().add(new THREE.Vector3(0, 0, -5)), v);
        this.flash.style.opacity = String(Math.max(0, (v - 0.55) / 0.45));
      },
      ease.inCubic,
    );
  }

  /** Back from a game: we pull out of the cube, and it shows who won. */
  protected async closeCell(cell: Cell, res: CellResult | undefined): Promise<void> {
    const b = this.blocks.get(cell.key)!;
    this.flash.classList.remove('hidden');
    this.flash.style.setProperty('--cat', cell.cat.color);
    this.flash.style.opacity = '1';
    for (const x of this.blocks.values()) x.free = true;
    // start inside the cube
    const center = b.home.clone();
    this.rig.set(center.clone().add(new THREE.Vector3(0, 0, 0.6)), center.clone().add(new THREE.Vector3(0, 0, -5)));
    b.free = false;
    b.mesh.scale.setScalar(2.4);
    const a = this.show.audio;
    a.play('whoosh', { pitch: 0.7 });
    void this.tl.tween(0.9, (v) => (this.flash.style.opacity = String(1 - v)));
    await this.rig.to(CAM_POS, CAM_TARGET, 1.8, ease.inOutCubic);
    this.flash.classList.add('hidden');
    await this.tl.tween(
      0.6,
      (v) => {
        b.mesh.scale.setScalar(2.4 + (1 - 2.4) * v);
        b.mesh.rotation.y = v * Math.PI * 2;
      },
      ease.outBack,
    );
    if (res) {
      this.styleUsed(b, res);
      const teams = resultTeams(res);
      if (teams.length) {
        this.explode(b, teams[0]);
        this.show.kurt3d.setMood('happy', 2);
        this.show.kurt3d.twirl();
      } else a.play('thud', { vol: 0.5 });
    }
    b.free = true;
    if (res) await this.wait(0.8);
  }

  private explode(b: Block, t: TeamId): void {
    const pos = b.mesh.getWorldPosition(new THREE.Vector3());
    const fw = this.world.fireworks;
    const col = CONFIG.teams[t].color;
    fw.emit(pos, { count: 800, speed: 9, size: 0.1, colors: [col, '#ffffff', b.cell.cat.color], life: 1.6, grav: 0.35, drag: 1.3, sparkle: true });
    fw.launch({
      to: new THREE.Vector3(rand(-90, 90), rand(90, 130), rand(-380, -300)),
      colors: [col, '#ffffff'],
      shape: pick(['peony', 'ring', 'crackle'] as const),
      size: 3,
    });
    this.rig.shake(0.2);
    this.show.audio.play('boom', { vol: 0.5, pitch: 1.6 });
  }

  protected async outro(): Promise<void> {
    this.turnEl.classList.add('hidden');
    this.news?.remove();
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
    this.rig.shake(0.3);
    await this.say(LINES.b2done);
    await this.rig.to(CAM_POS, CAM_TARGET, 1.8, ease.inOutCubic);
    this.world.autoFireworks = 1;
    // every cube becomes a rocket
    for (const b of shuffle([...this.blocks.values()])) {
      b.free = false;
      const from = b.mesh.getWorldPosition(new THREE.Vector3());
      this.world.content.attach(b.mesh);
      const to = new THREE.Vector3(from.x * 14, rand(80, 120), rand(-300, -220));
      a.play('launch', { vol: 0.4 });
      const teams = resultTeams(this.used[b.cell.key] ?? 'none');
      void this.tl
        .tween(1.1, (v) => {
          b.mesh.position.lerpVectors(from, to, v);
          b.mesh.rotation.x += 0.2;
        }, ease.inQuad)
        .then(() => {
          b.mesh.visible = false;
          fw.burst(to, { size: 2.6, colors: teams.length ? [CONFIG.teams[teams[0]].color, '#ffffff'] : [b.cell.cat.color, '#ffffff'] });
        });
      await this.wait(0.11);
    }
    await this.wait(1.2);
    await this.launchRocket();
    // everything glides out again while Kurt talks
    void this.rig.to(CAM_POS, CAM_TARGET, 2, ease.inOutCubic);
    this.world.spectacle.setActive([]);
    this.meter.classList.add('hidden');
    await this.say(LINES.b2outro);
  }

  /** The KAOS-PAKKE's last trick: everyone counts down and the giant rocket behind the board takes off. */
  private async launchRocket(): Promise<void> {
    const sp = this.world.spectacle;
    if (sp.amount('rocket') < 0.5) return;
    const a = this.show.audio;
    await this.rig.to(LAUNCH_POS, LAUNCH_TARGET, 2.2, ease.inOutCubic);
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
    await this.wait(ROCKET_FLIGHT - 1.2);
    a.play('boom', { vol: 1.2 });
    a.play('tada', { delay: 0.3 });
    this.world.fireworks.salvo(6, 1.4);
    this.rig.shake(0.35);
    await this.wait(2.6);
  }

  // ───────────────────────────── KAOS-PAKKEN ─────────────────────────────

  private buildMeter(): HTMLElement {
    const m = el('div', 'k3-meter', `<div class="k3-label"><span>🤯 KAOS-PAKKEN</span><b>Opdatering 5 af 4</b></div><div class="k3-slots"></div>`);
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

  /** "Opdatering 5 af 4": a surprise update that's too big, so it installs one piece per field. */
  private async kaosIntro(): Promise<void> {
    const a = this.show.audio;
    a.play('glitch');
    this.show.kurt3d.setMood('wow', 3);
    await this.say(LINES.b2kaos1);
    const box = el(
      'div',
      'k3-inst',
      `<div class="inst-win">
        <div class="inst-bar"><div class="inst-dots"><i></i><i></i><i></i></div>Kurt-Opdatering 5 af 4 ⚠️</div>
        <div class="inst-body">
          <div class="inst-title">KAOS-PAKKEN 🤯</div>
          <div class="inst-sub">${KAOS.length} vanvittige opgraderinger · ikke testet · ingen garanti</div>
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
    line('⚠️ FEJL: For stor igen! Det er ved at blive en vane.', 'err');
    await this.say(LINES.b2kaos2);
    line('Plan B igen: Én opgradering, hver gang et felt er spillet ✔', 'ok');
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
    return {
      world: this.world,
      rig: this.rig,
      eye: new THREE.Vector3(...CAM_POS),
      aim: new THREE.Vector3(...CAM_TARGET),
      kurt,
      hide: (on) => {
        this.ui.style.visibility = on ? 'hidden' : '';
        this.show.stage.setMode(on ? 'off' : this.mode);
        if (on) return;
        this.show.audio.setMusic('synthwave', 0.5);
        this.show.audio.setIntensity(this.ups / KAOS.length, 0.5);
        // everybody back to where they were (it may have been cut short)
        for (const h of this.heads) h.scale.setScalar(1);
        const k = this.show.kurt3d;
        k.root.visible = true;
        k.root.position.copy(kurt);
        k.root.rotation.set(0, -0.5, 0);
        k.root.scale.setScalar(1);
        void this.rig.to(CAM_POS, CAM_TARGET, this.rig.pos.distanceTo(new THREE.Vector3(...CAM_POS)) < 0.1 ? 0 : 1.1);
      },
      cubes: () => [...this.blocks.values()].map((b) => ({ key: b.cell.key, col: b.cell.c, row: b.cell.r, mesh: b.mesh, home: b.home, color: b.cell.cat.color, used: !!this.used[b.cell.key] })),
      heads: () => this.heads,
      hold: (c, on) => (block(c).free = !on),
      meter: (on) => this.meter.classList.toggle('hidden', !on),
      favourite: (c) => {
        this.show.state.set(this.k('mor'), c.key);
        this.putHeart(c.key);
      },
    };
  }

  protected async afterCell(cell: Cell): Promise<void> {
    await this.momPays(cell);
    if (this.ups >= KAOS.length) return;
    // the last upgrade gets Kurt's full line before the round ends
    await this.install(this.ups, this.over || this.surpriseNext ? 'last' : 'normal');
  }

  /**
   * Install KAOS upgrade `i`: the camera flies off to where it appears, it
   * fades in, a slot in the meter lights up and Kurt says what it is.
   */
  private async install(i: number, how: 'normal' | 'last' | 'fast'): Promise<void> {
    const u = KAOS[i];
    const sp = this.world.spectacle;
    const a = this.show.audio;
    const fast = how === 'fast';
    const look = sp.look(u.id);
    if (!fast) {
      a.play('swoosh-up', { vol: 0.5 });
      this.turnEl.classList.add('hidden');
      if (look) await this.rig.to(look.pos, look.target, 1.4, ease.inOutCubic);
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
    if (how === 'normal') await this.rig.to(CAM_POS, CAM_TARGET, 1.3, ease.inOutCubic);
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

  /**
   * The board's own share of the KAOS: the crystal cubes. Returns how much
   * brighter their numbers glow (glass lets the dark sky through).
   */
  private kaosBoard(): number {
    const sp = this.world.spectacle;
    const crystal = sp.amount('crystal');
    const crystalOn = crystal > 0.01;
    if (!crystalOn && !this.crystalOn) return 1;
    for (const b of this.blocks.values()) {
      const m = b.mesh.material;
      if (crystalOn !== this.crystalOn) m.needsUpdate = true;
      if (crystalOn) {
        m.transmission = crystal;
        m.thickness = 1.6;
        m.ior = 1.5;
        m.iridescence = crystal;
        m.iridescenceIOR = 1.45;
        // a light tint of the cube's colour, so the glass stays bright
        m.attenuationColor.copy(m.color).lerp(WHITE, 0.45);
        m.attenuationDistance = 4;
        if (!m.envMap) m.envMap = sp.env();
        m.envMapIntensity = 1.3 * crystal;
      } else {
        m.transmission = 0;
        m.iridescence = 0;
      }
    }
    this.crystalOn = crystalOn;
    return 1 + 0.3 * sp.crowd * crystal;
  }

  update(dt: number): void {
    super.update(dt);
    const shine = this.kaosBoard();
    if (this.heart) this.heart.beat.scale.setScalar(0.44 * (1 + 0.16 * Math.exp(-((this.time * 1.25) % 1) * 4)));
    const cursor = this.phase === 'board' ? this.blocks.get(`${this.cur.c}-${this.cur.r}`) : undefined;
    for (const b of this.blocks.values()) {
      if (!b.free) continue;
      const sel = b === cursor;
      b.hl += ((sel ? 1 : 0) - b.hl) * (1 - Math.exp(-dt * 10));
      const bob = Math.sin(this.time * 1.4 + b.phase) * 0.07;
      const used = !!this.used[b.cell.key];
      b.mesh.position.set(b.home.x, b.home.y + bob, b.home.z + b.hl * 1.1);
      b.mesh.scale.setScalar((used ? 0.78 : 1) * (1 + b.hl * 0.14));
      b.mesh.rotation.set(
        Math.sin(this.time * 0.9 + b.phase) * 0.06 + b.hl * Math.sin(this.time * 3) * 0.08,
        Math.sin(this.time * 0.7 + b.phase) * 0.16 + b.hl * Math.sin(this.time * 2.2) * 0.22,
        0,
      );
      if (!used) b.mesh.material.emissiveIntensity = (0.9 + b.hl * 0.4) * (1 - this.dim * 0.55) * shine;
    }
    if (cursor) {
      const col = CONFIG.teams[this.turn].color;
      this.ring.visible = true;
      this.ring.material.color.set(this.joker ? '#ffe14d' : col).multiplyScalar(this.joker ? 3 : 2.2);
      this.ring.position.copy(cursor.mesh.position);
      this.ring.position.z += 0.2;
      this.ring.rotation.z += dt * (this.joker ? 5 : 1.5);
      this.ring.rotation.x = Math.sin(this.time * 2) * 0.25;
      this.ring.scale.setScalar(1 + Math.sin(this.time * 6) * 0.04);
      this.ringLight.color.set(col);
      this.ringLight.intensity = 3;
      this.ringLight.position.copy(cursor.mesh.position).add(new THREE.Vector3(0, 0, 2.6));
      if (this.turnEl.classList.contains('hidden')) this.turnEl.classList.remove('hidden');
    } else {
      this.ring.visible = false;
      this.ringLight.intensity = 0;
    }
    this.rig.update(dt);
  }

  exit(): void {
    super.exit();
    this.world.autoFireworksFlash = 1;
    this.show.audio.setMusic('synthwave');
    // the games (and whatever comes next) get the everyday music, not the board's
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }
}
