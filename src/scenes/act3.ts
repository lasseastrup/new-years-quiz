import '../styles/act3.css';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES, SAY } from '../content/lines.ts';
import { ROUND3, type Category, type Cube, type MCQ } from '../content/questions.ts';
import { Scene } from '../engine/scene.ts';
import { CamRig } from '../engine/camrig.ts';
import { ShatterWall } from '../engine/shatter.ts';
import { TEAM_IDS, otherTeam } from '../engine/state.ts';
import { BTN_COLORS, type PadEvent } from '../engine/input.ts';
import { FONT_FUN, disposeObject, textMesh } from '../engine/textures.ts';
import { el, esc, ease, pick, rand, shuffle } from '../engine/util.ts';
import type { Show } from '../engine/show.ts';
import { catchUpJoker } from './act1.ts';

type V3 = [number, number, number];
const FONT_EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';

/** The camera of the "picture" on the 2023 slides (see act0). */
const PICTURE_CAM: V3 = [0, 14, 60];
const PICTURE_TARGET: V3 = [0, 60, -400];
/** Where Kurt knocks on the flat screen (frame px). */
const IMPACT = { x: 1110, y: 430 };

/** Frame (1920×1080) coordinates → window CSS px. */
function frameToWindow(show: Show, x: number, y: number): [number, number] {
  const s = show.stage.scale;
  return [(innerWidth - 1920 * s) / 2 + x * s, (innerHeight - 1080 * s) / 2 + y * s];
}

// ═══════════════════════════════════════════════════════════════════════════
//  "Velkommen til 3D" – the flat screen cracks, shatters and we fall into 3D.
// ═══════════════════════════════════════════════════════════════════════════

export class Enter3D extends Scene {
  level = 2;
  mode = 'backdrop' as const;
  private rig!: CamRig;
  private flat!: HTMLCanvasElement;
  private fctx!: CanvasRenderingContext2D;
  private dpr = 1;
  private wall!: ShatterWall;
  private crack = 0;
  private fist!: HTMLElement;
  private shardsLeft = 0;
  private follow: THREE.Object3D | null = null;
  private followPos = new THREE.Vector3();
  private trail = false;

  enter(): void {
    const st = this.show.stage;
    st.backdrop.mat.uniforms.uEnergy.value = 1;
    st.backdrop.setColors('#ff4d8d', '#3ddcff', '#a66bff', '#1a0b3d');
    this.show.audio.setMusic('groove');
    this.show.kurt.setLook('svg');
    st.warmUp();
    const w = this.world;
    w.autoFireworks = 0.5;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set(PICTURE_CAM, PICTURE_TARGET);

    // The flat "2D" slide is drawn on a full-window canvas so it can crack.
    this.flat = document.createElement('canvas');
    this.flat.className = 'flat-canvas';
    document.body.insertBefore(this.flat, st.frame);
    this.dpr = Math.min(window.devicePixelRatio || 1, 1.5);
    this.flat.width = Math.round(innerWidth * this.dpr);
    this.flat.height = Math.round(innerHeight * this.dpr);
    this.fctx = this.flat.getContext('2d')!;
    const [ix, iy] = frameToWindow(this.show, IMPACT.x, IMPACT.y);
    this.wall = new ShatterWall(innerWidth, innerHeight, [ix, iy], 150);
    this.drawFlat(0);
    this.fist = this.html('knock');
    this.fist.style.left = `${IMPACT.x}px`;
    this.fist.style.top = `${IMPACT.y}px`;

    this.run(async () => {
      await this.say(LINES.flat1);
      await this.say(LINES.flat2);
      await this.knock('👊', 0.1);
      await this.wait(0.35);
      await this.knock('👊', 0.22);
      await this.say(LINES.flat3);
      await this.knock('🔨', 1);
      this.show.audio.setMusic(null, 0.2);
      await this.say(LINES.flat4, { hold: 0.5 });
      await this.shatter();
      await this.wait(0.8);
      await this.oldPicture();
      await this.kurtArrives();
      const k = this.show.kurt3d;
      k.wave(3.5);
      await this.say(LINES.update3b);
      k.twirl();
      k.setMood('happy', 2.5);
      this.show.audio.play('tada');
      this.world.fireworks.launch({ to: new THREE.Vector3(-45, 62, -300), shape: 'smiley', size: 2.6, colors: ['#ffd23f'] });
      await this.wait(1.2);
      this.rig.orbit = 0.05;
      this.world.autoFireworks = 1.4;
      await this.say(LINES.update3c);
      this.world.fireworks.launch({
        to: new THREE.Vector3(25, 66, -280),
        text: '3D',
        hold: 3.5,
        colors: ['#3ddcff', '#ff4dd2', '#ffffff'],
      });
    });
  }

  /** Draw the flat 2D slide (and its cracks) on the overlay canvas. */
  private drawFlat(crack: number): void {
    const c = this.fctx;
    const d = this.dpr;
    const s = this.show.stage.scale;
    const ox = (innerWidth - 1920 * s) / 2;
    const oy = (innerHeight - 1080 * s) / 2;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.clearRect(0, 0, this.flat.width, this.flat.height);
    c.setTransform(d * s, 0, 0, d * s, d * ox, d * oy);
    c.textAlign = 'center';
    c.textBaseline = 'alphabetic';
    c.font = `700 430px ${FONT_FUN}`;
    const layers: [number, string][] = [
      [66, 'rgba(0,0,0,0.3)'],
      [44, '#6a3df5'],
      [22, '#ff4d8d'],
      [0, '#ffffff'],
    ];
    for (const [dy, col] of layers) {
      c.fillStyle = col;
      c.fillText('2D', 960, 600 + dy);
    }
    c.font = `600 64px ${FONT_FUN}`;
    c.fillStyle = '#ffffff';
    c.fillText('Bredde ✔     Højde ✔     Dybde ✘', 960, 780);
    c.font = `500 44px ${FONT_FUN}`;
    c.globalAlpha = 0.8;
    c.fillText('(flad som en pandekage)', 960, 850);
    c.globalAlpha = 1;
    if (crack > 0) {
      c.setTransform(d, 0, 0, d, 0, 0);
      this.wall.drawCracks(c, crack);
    }
  }

  private async knock(tool: string, radius: number): Promise<void> {
    const f = this.fist;
    f.textContent = tool;
    f.classList.remove('hit');
    void f.offsetWidth;
    f.classList.add('hit');
    await this.wait(0.21);
    const a = this.show.audio;
    const big = tool === '🔨';
    a.play('thud', { pitch: big ? 0.55 : 1.1, vol: big ? 1.6 : 1 });
    a.play('shatter', { vol: 0.12 + radius * 0.35 });
    if (big) a.play('glitch', { vol: 0.6 });
    this.flat.classList.remove('thump');
    void this.flat.offsetWidth;
    this.flat.classList.add('thump');
    for (const t of TEAM_IDS) this.show.input.rumble(t, radius, radius, 160);
    const from = this.crack;
    await this.tl.tween(0.2 + radius * 0.35, (v) => this.drawFlat(from + (radius - from) * v), ease.outCubic);
    this.crack = radius;
  }

  /** Picture of what is on screen right now: backdrop shader + the flat canvas. */
  private snapshot(): THREE.CanvasTexture {
    const st = this.show.stage;
    const r = st.renderer;
    const W = innerWidth;
    const H = innerHeight;
    const rt = new THREE.WebGLRenderTarget(W, H);
    r.setRenderTarget(rt);
    r.render(st.backdrop.scene, st.backdrop.camera);
    r.setRenderTarget(null);
    const buf = new Uint8Array(W * H * 4);
    r.readRenderTargetPixels(rt, 0, 0, W, H, buf);
    rt.dispose();
    const img = new ImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    const back = document.createElement('canvas');
    back.width = W;
    back.height = H;
    back.getContext('2d')!.putImageData(img, 0, 0);
    const c = document.createElement('canvas');
    c.width = this.flat.width;
    c.height = this.flat.height;
    const g = c.getContext('2d')!;
    g.drawImage(back, 0, 0, c.width, c.height);
    g.drawImage(this.flat, 0, 0);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private async shatter(): Promise<void> {
    const st = this.show.stage;
    const w = this.world;
    const cam = w.camera;
    const tex = this.snapshot();
    // Start a bit behind the old "picture" camera, so we dive right into that view.
    const P = new THREE.Vector3(...PICTURE_CAM);
    const dir = new THREE.Vector3(...PICTURE_TARGET).sub(P).normalize();
    this.rig.set(P.clone().addScaledVector(dir, -14), PICTURE_TARGET);
    cam.updateMatrixWorld();
    const D = 5;
    const wallH = 2 * D * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    this.wall.build(tex, wallH * cam.aspect, wallH, 0.06);
    const camDir = cam.getWorldDirection(new THREE.Vector3());
    this.wall.group.position.copy(cam.position).addScaledVector(camDir, D);
    this.wall.group.quaternion.copy(cam.quaternion);
    this.add3D(this.wall.group);
    this.shardsLeft = 6;

    st.setMode('world');
    document.body.dataset.level = '3';
    this.flat.remove();
    this.fist.remove();
    this.show.kurt.setLook('none');
    this.show.kurt.hide();
    const flash = this.html('white-flash');
    void this.wait(1.4).then(() => flash.remove());
    const a = this.show.audio;
    a.play('shatter', { vol: 1.3 });
    a.play('boom', { vol: 1.1 });
    a.play('glitch', { vol: 0.5 });
    for (const t of TEAM_IDS) this.show.input.rumble(t, 1, 1, 700);
    this.rig.shake(0.3);
    await this.wait(0.25);
    a.play('whoosh', { vol: 0.9, pitch: 0.6 });
    await this.rig.to(PICTURE_CAM, PICTURE_TARGET, 2.8, ease.inOutCubic);
    this.rig.sway = 0.4;
    a.setMusic('synthwave');
  }

  /** Show the grey 2023 slide around the view: the picture was a window all along! */
  private async oldPicture(): Promise<void> {
    const cam = this.world.camera;
    const hud = this.show.hud;
    hud.setVisible(false);
    const old = el('div', 's23 old-window');
    old.innerHTML = `<div class="img hole"></div>
      <div class="line title" style="font-size:106px">Hvor jeg igen har lavet ALT med AI</div>
      <div class="caption">For eksempel det her billede</div>
      <div class="prompt">*Make an image of fireworks over a snowy city on New Year’s Eve</div>`;
    old.style.opacity = '0';
    this.root.appendChild(old);
    const hole = old.querySelector<HTMLElement>('.hole')!;
    // the old picture showed the camera's full height in 806 px → widen the lens to match
    const fov0 = cam.fov;
    const fov1 = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(25)) * (1080 / 806)));
    this.rig.sway = 0.15;
    await this.tl.tween(1.2, (v) => {
      old.style.opacity = String(v);
      cam.fov = fov0 + (fov1 - fov0) * v;
      cam.updateProjectionMatrix();
    });
    await this.say(LINES.window1);
    const line2 = this.say(LINES.window2);
    await this.wait(1.6);
    this.show.audio.play('swoosh-up');
    const texts = old.querySelectorAll<HTMLElement>('.line, .caption, .prompt');
    await this.tl.tween(
      2.2,
      (v) => {
        hole.style.left = `${518 - 560 * v}px`;
        hole.style.top = `${192 - 232 * v}px`;
        hole.style.width = `${806 + 1194 * v}px`;
        hole.style.height = `${806 + 354 * v}px`;
        texts.forEach((t) => (t.style.opacity = String(1 - v)));
      },
      ease.inOutCubic,
    );
    old.remove();
    hud.setVisible(true);
    this.world.fireworks.salvo(12);
    await line2;
    await this.say(LINES.window3);
  }

  /** Kurt v3 flies in from the sky and lands in front of the camera. */
  private async kurtArrives(): Promise<void> {
    const k = this.show.kurt3d;
    const cam = this.world.camera;
    k.reset();
    k.root.visible = true;
    const path = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-90, 110, -220),
      new THREE.Vector3(-34, 48, -70),
      new THREE.Vector3(16, 18, -16),
      new THREE.Vector3(5, 4, 3),
      new THREE.Vector3(0, 0, 0),
    ]);
    path.getPoint(0, k.root.position);
    this.followPos.copy(k.root.position).y += 3;
    this.follow = k.root;
    this.trail = true;
    const a = this.show.audio;
    a.play('swoosh-up', { pitch: 0.5, vol: 1.2 });
    const fov0 = cam.fov;
    this.rig.sway = 0.1;
    void this.rig.path([[10, 10, 34], [0, 3.6, 10]], [0, 2.5, 0], 3.6, ease.inOutCubic);
    const tan = new THREE.Vector3();
    await this.tl.tween(
      3.3,
      (v) => {
        path.getPoint(v, k.root.position);
        path.getTangent(v, tan);
        k.root.rotation.y = Math.atan2(tan.x, tan.z) * (1 - v);
        cam.fov = fov0 + (50 - fov0) * v;
        cam.updateProjectionMatrix();
      },
      ease.inOutSine,
    );
    this.trail = false;
    this.follow = null;
    k.root.rotation.y = 0;
    k.bounce();
    a.play('thud', { vol: 1.2 });
    a.play('sparkle');
    this.world.fireworks.emit(new THREE.Vector3(0, 0.4, 0), {
      count: 260,
      speed: 5,
      colors: ['#3df5ff', '#ffffff', '#ff9f1c'],
      size: 0.12,
      grav: 0.15,
      life: 1.1,
    });
    await this.rig.to([0, 3.6, 10], [0, 2.5, 0], 0.5);
  }

  update(dt: number): void {
    if (this.shardsLeft > 0) {
      this.shardsLeft -= dt;
      this.wall.update(dt, 10);
      if (this.shardsLeft <= 0) {
        this.world.content.remove(this.wall.group);
        disposeObject(this.wall.group);
      }
    }
    if (this.follow) {
      const p = this.follow.position;
      this.followPos.lerp(new THREE.Vector3(p.x, p.y + 3, p.z), 1 - Math.exp(-dt * 4));
      this.rig.target.copy(this.followPos);
    }
    if (this.trail) {
      const p = this.show.kurt3d.root.position;
      const size = 0.1 + p.distanceTo(this.world.camera.position) * 0.004;
      this.world.fireworks.emit(new THREE.Vector3(p.x, p.y + 0.3, p.z), {
        count: 10,
        speed: 1.2,
        colors: ['#3df5ff', '#ffffff', '#ff9f1c'],
        size,
        life: 1.3,
        grav: 0.05,
        drag: 2,
      });
    }
    if (this.show.stage.mode === 'world') this.rig.update(dt);
  }

  next(): boolean {
    return this.skipLine();
  }

  exit(): void {
    this.flat.remove();
    const cam = this.world.camera;
    cam.fov = 50;
    cam.updateProjectionMatrix();
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  Runde 3 – Kube-quizzen: a 3D board of cubes, teams take turns.
// ═══════════════════════════════════════════════════════════════════════════

type FaceBtn = 'A' | 'B' | 'X' | 'Y';
const FACE_BTNS: FaceBtn[] = ['A', 'B', 'X', 'Y'];
type R3Phase = 'intro' | 'board' | 'flying' | 'question' | 'locked' | 'reveal' | 'outro' | 'done';

interface Block {
  c: number;
  r: number;
  key: string;
  cat: Category;
  cube: Cube;
  mesh: THREE.Mesh<RoundedBoxGeometry, THREE.MeshPhysicalMaterial>;
  home: THREE.Vector3;
  phase: number;
  hl: number;
  /** null = still on the board, otherwise "team:1" (right) / "team:0" (wrong) */
  result: string | null;
  /** true while the board's idle animation controls the cube */
  free: boolean;
}

const SPACING_X = 3.4;
const SPACING_Y = 2.8;
const BOARD_Y = 6.2;
const CAM_POS: V3 = [0, 6.9, 19.5];
const CAM_TARGET: V3 = [0, 6.6, 0];
const KURT_BOARD: V3 = [10.2, 0.3, 1.0];
const KURT_QUESTION: V3 = [5.6, 3.6, 10.2];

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

function valueTexture(value: number, color: string): THREE.CanvasTexture {
  const bg = new THREE.Color(color).multiplyScalar(0.2).getStyle();
  return faceCanvas((g) => {
    g.strokeStyle = 'rgba(255,255,255,0.75)';
    g.lineWidth = 7;
    g.beginPath();
    g.roundRect(20, 20, 216, 216, 38);
    g.stroke();
    g.fillStyle = '#ffffff';
    g.font = `700 104px ${FONT_FUN}`;
    g.fillText(String(value), 128, 138);
  }, bg);
}

function usedTexture(emoji: string, color: string): THREE.CanvasTexture {
  const bg = new THREE.Color(color).multiplyScalar(0.25).getStyle();
  return faceCanvas((g) => {
    g.font = `140px ${FONT_EMOJI}`;
    g.fillText(emoji, 128, 140);
  }, bg);
}

export class Round3 extends Scene {
  level = 3;
  mode = 'world' as const;
  private rig!: CamRig;
  private blocks: Block[] = [];
  private board = new THREE.Group();
  private ring!: THREE.Mesh<THREE.TorusGeometry, THREE.MeshBasicMaterial>;
  private ringLight = new THREE.PointLight('#ffffff', 0, 10, 1.5);
  private phase: R3Phase = 'intro';
  private turn: TeamId = 'kids';
  private cur = { c: 0, r: 0 };
  private nav = { dx: 0, dy: 0, t: 0 };
  private active: Block | null = null;
  private q: MCQ | null = null;
  private removed = new Set<number>();
  private jokerUsed = false;
  private timerOn = false;
  private timerStart = 0;
  private timerLen = 1;
  private lastSec = 0;
  private qToken = 0;
  private dim = 0;
  private ui!: HTMLElement;
  private turnEl!: HTMLElement;
  private hintEl!: HTMLElement;
  private panel: HTMLElement | null = null;
  private used: Record<string, string> = {};

  enter(): void {
    const st = this.show.stage;
    st.warmUp();
    const w = this.world;
    w.autoFireworks = 0.3;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set([0, 11, 34], CAM_TARGET);
    this.rig.sway = 0.12;
    this.show.kurt.setLook('none');
    this.show.audio.setMusic('synthwave');
    this.used = { ...this.show.state.get<Record<string, string>>('r3.used', {}) };
    this.turn = this.show.state.get<TeamId>('r3.turn', this.firstTeam());
    this.buildBoard();
    this.ui = this.html('r3');
    this.turnEl = el('div', 'r3-turn hidden');
    this.hintEl = el('div', 'r3-hint hidden');
    this.ui.append(this.turnEl, this.hintEl);

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(...KURT_BOARD);
    k.root.rotation.y = -0.5;

    const fresh = Object.keys(this.used).length === 0;
    this.run(async () => {
      let title: HTMLElement | null = null;
      if (fresh) {
        title = this.html('r3-title', `<div class="pop-in">RUNDE 3</div><div class="pop-in" style="animation-delay:.3s">KUBE-QUIZZEN 🧊</div>`);
        this.show.audio.play('fanfare');
      }
      void this.rig.to(CAM_POS, CAM_TARGET, 3, ease.inOutCubic);
      await this.assembleBoard();
      if (fresh) {
        await this.say(LINES.r3intro1);
        title?.remove();
        await this.say(LINES.r3intro2);
        await this.say(LINES.r3intro3);
        await catchUpJoker(this, this.show);
        this.show.kurt.hide();
      }
      this.startTurn();
    });
  }

  /** The team that is behind starts (the kids if it's a tie). */
  private firstTeam(): TeamId {
    const t = this.show.state.teams;
    return t.adults.score < t.kids.score ? 'adults' : 'kids';
  }

  private buildBoard(): void {
    const geo = new RoundedBoxGeometry(2.2, 2.2, 2.2, 5, 0.32);
    const top = BOARD_Y + SPACING_Y;
    ROUND3.forEach((cat, c) => {
      const x = (c - (ROUND3.length - 1) / 2) * SPACING_X;
      const icon = textMesh(cat.icon, 1.25, { font: FONT_EMOJI, size: 140, padding: 10 });
      icon.position.set(x, top + 3.15, 0);
      const name = textMesh(cat.name, 0.72, { size: 84, color: '#1b1240', bg: cat.color, radius: 40, padding: 22 });
      name.position.set(x, top + 1.95, 0);
      this.board.add(icon, name);
      cat.cubes.forEach((cube, r) => {
        const key = `${c}-${r}`;
        const mat = new THREE.MeshPhysicalMaterial({
          color: cat.color,
          roughness: 0.3,
          metalness: 0.05,
          clearcoat: 1,
          clearcoatRoughness: 0.25,
          emissive: '#ffffff',
          emissiveMap: valueTexture(cube.value, cat.color),
          emissiveIntensity: 1,
        });
        const mesh = new THREE.Mesh(geo, mat);
        const home = new THREE.Vector3(x, BOARD_Y + (1 - r) * SPACING_Y, 0);
        mesh.position.copy(home);
        this.board.add(mesh);
        const b: Block = { c, r, key, cat, cube, mesh, home, phase: rand(0, 6), hl: 0, result: this.used[key] ?? null, free: true };
        if (b.result) this.styleUsed(b);
        this.blocks.push(b);
      });
    });
    const keyLight = new THREE.PointLight('#ffffff', 24, 50, 1.2);
    keyLight.position.set(-5, 14, 14);
    const fill = new THREE.PointLight('#a66bff', 14, 40, 1.2);
    fill.position.set(9, 2, 9);
    this.ring = new THREE.Mesh(
      new THREE.TorusGeometry(1.78, 0.075, 12, 80),
      new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }),
    );
    this.ring.visible = false;
    this.board.add(keyLight, fill, this.ring, this.ringLight);
    this.add3D(this.board);
  }

  private async assembleBoard(): Promise<void> {
    const tasks: Promise<void>[] = [];
    for (const b of this.blocks) {
      b.free = false;
      const from = b.home.clone().add(new THREE.Vector3(rand(-5, 5), -18, -10));
      b.mesh.position.copy(from);
      const delay = (b.c * 3 + b.r) * 0.08;
      this.show.audio.play('whoosh', { delay, vol: 0.25, pitch: rand(0.8, 1.4) });
      tasks.push(
        this.tl
          .tween(
            1.2,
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

  private block(c: number, r: number): Block | undefined {
    return this.blocks.find((b) => b.c === c && b.r === r);
  }

  private startTurn(): void {
    if (this.blocks.every((b) => b.result)) {
      this.outro();
      return;
    }
    this.phase = 'board';
    this.show.state.set('r3.turn', this.turn);
    const here = this.block(this.cur.c, this.cur.r);
    if (!here || here.result) {
      const f = this.blocks.find((b) => !b.result)!;
      this.cur = { c: f.c, r: f.r };
    }
    const t = this.turn;
    const team = CONFIG.teams[t];
    this.turnEl.className = `r3-turn ${t}`;
    this.turnEl.style.setProperty('--team', team.color);
    this.turnEl.innerHTML = `<b>${team.emoji} ${esc(team.name.toUpperCase())}S TUR</b><span>🎮 ${esc(this.show.state.holderName(t))} styrer</span>`;
    this.hintEl.innerHTML = `Vælg en kube med <b>✛</b> og tryk <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t, 'A'))}</span>`;
    this.hintEl.classList.remove('hidden');
    this.show.audio.play('join');
    this.show.hud.pulse(t);
    const k = this.show.kurt3d;
    k.eyeLook.set(t === 'kids' ? -0.7 : 0.7, 0);
    void this.run(() => this.say(t === 'kids' ? LINES.r3turnKids : LINES.r3turnAdults, { bubble: false }));
  }

  private move(dx: number, dy: number): void {
    let best: Block | null = null;
    let bestScore = Infinity;
    for (const b of this.blocks) {
      if (b.result) continue;
      const ddx = b.c - this.cur.c;
      const ddy = b.r - this.cur.r;
      if (dx && Math.sign(ddx) !== dx) continue;
      if (dy && Math.sign(ddy) !== dy) continue;
      const score = dx ? Math.abs(ddx) + Math.abs(ddy) * 2.5 : Math.abs(ddy) + Math.abs(ddx) * 2.5;
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
    if (best) {
      this.cur = { c: best.c, r: best.r };
      this.show.audio.play('click', { pitch: 0.8 + best.r * 0.15 });
      this.show.input.rumble(this.turn, 0.15, 0.3, 60);
    } else this.show.audio.play('tick', { vol: 2 });
  }

  private pick(): void {
    const b = this.block(this.cur.c, this.cur.r);
    if (!b || b.result || this.phase !== 'board') return;
    this.phase = 'flying';
    this.active = b;
    const t = this.turn;
    this.q = t === 'kids' ? b.cube.kids : b.cube.adults;
    this.removed.clear();
    this.jokerUsed = false;
    this.turnEl.classList.add('hidden');
    this.hintEl.classList.add('hidden');
    this.show.kurt.skip();
    const a = this.show.audio;
    a.play('lock');
    a.play('swoosh-up', { pitch: 1.3 });
    this.show.input.rumble(t, 0.6, 0.6, 200);
    a.setMusic('tension', 0.6);
    const k = this.show.kurt3d;
    this.run(async () => {
      b.free = false;
      b.mesh.material.emissiveIntensity = 0.9;
      this.world.content.attach(b.mesh);
      const from = b.mesh.position.clone();
      const hero = this.heroPos();
      const s0 = b.mesh.scale.x;
      const rx0 = b.mesh.rotation.x;
      const ry0 = b.mesh.rotation.y;
      const k0 = k.root.position.clone();
      const k1 = new THREE.Vector3(...KURT_QUESTION);
      const kr0 = k.root.rotation.y;
      void this.tl.tween(1.2, (v) => {
        k.root.position.lerpVectors(k0, k1, v);
        k.root.rotation.y = kr0 + (Math.atan2(CAM_POS[0] - k1.x, CAM_POS[2] - k1.z) - kr0) * v;
      }, ease.inOutCubic);
      await this.tl.tween(
        1.0,
        (v) => {
          b.mesh.position.lerpVectors(from, hero, v);
          b.mesh.position.y += Math.sin(v * Math.PI) * 1.4;
          b.mesh.rotation.y = ry0 * (1 - v) + v * Math.PI * 2;
          b.mesh.rotation.x = rx0 * (1 - v) + Math.sin(v * Math.PI) * 0.5;
          b.mesh.scale.setScalar(s0 + (0.62 - s0) * v);
          this.dim = v;
          this.board.position.set(0, -0.4 * v, -6 * v);
        },
        ease.inOutCubic,
      );
      this.showQuestion();
    });
  }

  /** Where the chosen cube hovers while its question is shown (upper left-centre of the screen). */
  private heroPos(): THREE.Vector3 {
    const pos = new THREE.Vector3(...CAM_POS);
    const dir = new THREE.Vector3(...CAM_TARGET).sub(pos).normalize();
    const right = new THREE.Vector3().crossVectors(dir, new THREE.Vector3(0, 1, 0)).normalize();
    const up = new THREE.Vector3().crossVectors(right, dir);
    return pos.addScaledVector(dir, 7.5).addScaledVector(right, -1.68).addScaledVector(up, 2.1);
  }

  private showQuestion(): void {
    const q = this.q!;
    const b = this.active!;
    const t = this.turn;
    const team = CONFIG.teams[t];
    this.phase = 'question';
    const token = ++this.qToken;
    const p = el('div', 'cq-panel');
    p.style.setProperty('--team', team.color);
    p.style.setProperty('--cat', b.cat.color);
    const opt = (i: number) => {
      const btn = FACE_BTNS[i];
      return `<div class="cq-opt pos-${btn}" data-i="${i}">
        <span class="btn-dot" style="--c:${BTN_COLORS[btn]}">${esc(this.show.input.label(t, btn))}</span>
        <span class="cq-txt">${esc(q.options[i])}</span></div>`;
    };
    p.innerHTML = `
      <div class="cq-head">
        <span class="cq-cat">${b.cat.icon} ${esc(b.cat.name)}</span>
        <span class="cq-who">${team.emoji} ${esc(team.name)}s spørgsmål</span>
        <span class="cq-val">${b.cube.value} point</span>
      </div>
      <div class="cq-q">${esc(q.q)}</div>
      <div class="cq-opts">${[0, 1, 2, 3].map(opt).join('')}</div>
      <div class="cq-foot">
        <div class="cq-timer"><div class="cq-fill"></div></div>
        <span class="cq-secs">⏳</span>
        <span class="cq-joker"></span>
      </div>`;
    this.ui.appendChild(p);
    this.panel = p;
    this.updateJokerHint();
    this.timerOn = false;
    this.run(async () => {
      await this.say(q.q, { bubble: false });
      if (token !== this.qToken || this.phase !== 'question') return;
      if (t === 'kids') await this.say(SAY.options(q.options), { bubble: false });
      if (token === this.qToken && this.phase === 'question') this.startTimer();
    });
  }

  private startTimer(): void {
    this.timerOn = true;
    this.timerStart = this.time;
    this.timerLen = CONFIG.fairness.answerSeconds + (this.turn === 'kids' ? CONFIG.fairness.kidsExtraSeconds : 0);
    this.lastSec = Math.ceil(this.timerLen);
    this.show.audio.play('beep');
  }

  private updateJokerHint(): void {
    const j = this.panel?.querySelector('.cq-joker');
    if (!j) return;
    const n = this.show.state.teams[this.turn].jokers;
    j.innerHTML =
      n > 0 && !this.jokerUsed
        ? `🃏 <span class="btn-dot small" style="--c:#5b5f7a">${esc(this.show.input.label(this.turn, 'LB'))}</span> = joker`
        : '';
  }

  private useJoker(): void {
    const t = this.turn;
    const st = this.show.state;
    const q = this.q;
    if (!q || this.jokerUsed || st.teams[t].jokers <= 0) {
      this.show.audio.play('error', { vol: 0.4 });
      return;
    }
    st.teams[t].jokers--;
    st.save();
    this.jokerUsed = true;
    const wrong = shuffle([0, 1, 2, 3].filter((i) => i !== q.correct)).slice(0, 2);
    for (const i of wrong) {
      this.removed.add(i);
      this.panel?.querySelector(`[data-i="${i}"]`)?.classList.add('gone');
    }
    this.show.audio.play('sparkle');
    this.show.audio.play('swoosh-up', { pitch: 1.6, vol: 0.5 });
    this.show.hud.pulse(t);
    this.show.kurt3d.setMood('wow', 1.5);
    this.updateJokerHint();
    if (this.timerOn) void this.run(() => this.say(LINES.r3joker, { bubble: false }));
  }

  private answer(btn: FaceBtn | null): void {
    if (this.phase !== 'question' || !this.q || !this.active || !this.panel) return;
    const i = btn ? FACE_BTNS.indexOf(btn) : -1;
    if (i >= 0 && this.removed.has(i)) {
      this.show.audio.play('error', { vol: 0.4 });
      return;
    }
    this.phase = 'locked';
    this.timerOn = false;
    this.show.kurt.skip();
    const q = this.q;
    const b = this.active;
    const t = this.turn;
    const p = this.panel;
    const ok = i === q.correct;
    const a = this.show.audio;
    const token = ++this.qToken;
    if (i >= 0) {
      p.querySelector(`[data-i="${i}"]`)?.classList.add('locked');
      a.play('lock');
      this.show.input.rumble(t, 0.5, 0.5, 150);
    } else {
      a.play('error');
      p.classList.add('timeout');
    }
    this.run(async () => {
      a.play('drumroll', { vol: 0.7 });
      await this.wait(1.7);
      a.setMusic('synthwave', 0.8);
      p.querySelector(`[data-i="${q.correct}"]`)?.classList.add('right');
      if (!ok && i >= 0) p.querySelector(`[data-i="${i}"]`)?.classList.add('wrong');
      const result = `${t}:${ok ? 1 : 0}`;
      b.result = result;
      this.used[b.key] = result;
      this.show.state.set('r3.used', { ...this.used });
      p.appendChild(el('div', `cq-stamp ${ok ? 'ok' : 'no'}`, ok ? `RIGTIGT! +${b.cube.value}` : i >= 0 ? 'ØV – FORKERT' : 'TIDEN ER GÅET'));
      const k = this.show.kurt3d;
      this.phase = 'reveal';
      if (ok) {
        this.show.state.addScore(t, b.cube.value, 'r3');
        a.play('correct');
        this.explode(b, t);
        k.setMood('happy', 3);
        k.twirl();
        this.show.stage.fx.confetti(700, 260, 160);
        this.show.input.rumble(t, 1, 1, 400);
        await this.say(pick([LINES.r3right1, LINES.r3right2, LINES.r3right3, LINES.r3right4]), { bubble: false });
      } else {
        a.play('wrong');
        k.setMood('sad', 3);
        this.tl.tween(0.5, (v) => (b.mesh.rotation.z = Math.sin(v * Math.PI * 6) * 0.25 * (1 - v)));
        await this.say(i >= 0 ? pick([LINES.r3wrong1, LINES.r3wrong2, LINES.r3wrong3]) : LINES.r3timeUp, { bubble: false });
        if (token !== this.qToken) return;
        await this.say(SAY.rightAnswer(q.options[q.correct]), { bubble: false });
      }
      if (token !== this.qToken || !q.fact) return;
      const foot = p.querySelector('.cq-foot');
      if (foot) foot.outerHTML = `<div class="cq-fact">💡 ${esc(q.fact)}</div>`;
      await this.say(q.fact, { bubble: false });
    });
  }

  private explode(b: Block, t: TeamId): void {
    const pos = b.mesh.getWorldPosition(new THREE.Vector3());
    b.mesh.visible = false;
    const fw = this.world.fireworks;
    const col = CONFIG.teams[t].color;
    fw.emit(pos, { count: 800, speed: 9, size: 0.1, colors: [col, '#ffffff', b.cat.color], life: 1.6, grav: 0.35, drag: 1.3, sparkle: true });
    fw.launch({
      to: new THREE.Vector3(rand(-90, 90), rand(90, 130), rand(-380, -300)),
      colors: [col, '#ffffff'],
      shape: pick(['peony', 'ring', 'crackle'] as const),
      size: 3,
    });
    this.rig.shake(0.2);
    this.show.audio.play('boom', { vol: 0.5, pitch: 1.6 });
  }

  private styleUsed(b: Block): void {
    const [team, ok] = (b.result ?? 'kids:0').split(':') as [TeamId, string];
    const m = b.mesh.material;
    m.emissiveMap?.dispose();
    if (ok === '1') {
      m.color.set(CONFIG.teams[team].color);
      m.emissiveMap = usedTexture(CONFIG.teams[team].emoji, CONFIG.teams[team].color);
      m.emissiveIntensity = 0.9;
    } else {
      m.color.set('#2a2f4a');
      m.emissiveMap = usedTexture('✖️', '#2a2f4a');
      m.emissiveIntensity = 0.45;
    }
    m.roughness = 0.55;
    m.clearcoat = 0.4;
    m.needsUpdate = true;
  }

  private backToBoard(): void {
    const b = this.active;
    if (!b || this.phase !== 'reveal') return;
    this.qToken++;
    this.show.kurt.skip();
    this.phase = 'flying';
    const p = this.panel;
    this.panel = null;
    p?.classList.add('out');
    void this.wait(0.4).then(() => p?.remove());
    const t = this.turn;
    const k = this.show.kurt3d;
    k.setMood('normal');
    this.run(async () => {
      this.styleUsed(b);
      this.board.attach(b.mesh);
      const exploded = !b.mesh.visible;
      b.mesh.visible = true;
      const from = b.mesh.position.clone();
      const s0 = exploded ? 0.01 : b.mesh.scale.x;
      const k0 = k.root.position.clone();
      const k1 = new THREE.Vector3(...KURT_BOARD);
      const kr0 = k.root.rotation.y;
      this.show.audio.play('whoosh', { pitch: 0.8 });
      await this.tl.tween(
        0.9,
        (v) => {
          this.board.position.set(0, -0.4 * (1 - v), -6 * (1 - v));
          this.dim = 1 - v;
          if (!exploded) b.mesh.position.lerpVectors(from, b.home, v);
          else b.mesh.position.copy(b.home);
          b.mesh.scale.setScalar(s0 + (0.78 - s0) * v);
          b.mesh.rotation.set(0, (1 - v) * Math.PI, 0);
          k.root.position.lerpVectors(k0, k1, v);
          k.root.rotation.y = kr0 + (-0.5 - kr0) * v;
        },
        ease.inOutCubic,
      );
      b.free = true;
      this.active = null;
      this.show.state.passController(t);
      this.turn = otherTeam(t);
      this.startTurn();
    });
  }

  private outro(): void {
    this.phase = 'outro';
    this.turnEl.classList.add('hidden');
    this.hintEl.classList.add('hidden');
    const fw = this.world.fireworks;
    const a = this.show.audio;
    a.setMusic('synthwave');
    this.world.autoFireworks = 1;
    this.run(async () => {
      // every cube becomes a rocket
      for (const b of shuffle([...this.blocks])) {
        b.free = false;
        const from = b.mesh.getWorldPosition(new THREE.Vector3());
        this.world.content.attach(b.mesh);
        const to = new THREE.Vector3(from.x * 14, rand(80, 120), rand(-300, -220));
        a.play('launch', { vol: 0.5 });
        void this.tl
          .tween(1.1, (v) => {
            b.mesh.position.lerpVectors(from, to, v);
            b.mesh.rotation.x += 0.2;
          }, ease.inQuad)
          .then(() => {
            b.mesh.visible = false;
            const [team, ok] = (b.result ?? 'kids:0').split(':') as [TeamId, string];
            fw.burst(to, { size: 2.6, colors: ok === '1' ? [CONFIG.teams[team].color, '#ffffff'] : [b.cat.color, '#ffffff'] });
          });
        await this.wait(0.16);
      }
      await this.wait(1.2);
      await this.say(LINES.r3outro);
    });
  }

  update(dt: number): void {
    // board idle animation
    const cursor = this.phase === 'board' ? this.block(this.cur.c, this.cur.r) : undefined;
    for (const b of this.blocks) {
      if (!b.free) continue;
      const sel = b === cursor;
      b.hl += ((sel ? 1 : 0) - b.hl) * (1 - Math.exp(-dt * 10));
      const bob = Math.sin(this.time * 1.4 + b.phase) * 0.08;
      b.mesh.position.set(b.home.x, b.home.y + bob, b.home.z + b.hl * 1.2);
      b.mesh.scale.setScalar((b.result ? 0.78 : 1) * (1 + b.hl * 0.14));
      b.mesh.rotation.set(
        Math.sin(this.time * 0.9 + b.phase) * 0.06 + b.hl * Math.sin(this.time * 3) * 0.08,
        Math.sin(this.time * 0.7 + b.phase) * 0.16 + b.hl * Math.sin(this.time * 2.2) * 0.22,
        0,
      );
      if (!b.result) b.mesh.material.emissiveIntensity = (0.9 + b.hl * 0.4) * (1 - this.dim * 0.55);
    }
    // cursor ring
    if (cursor) {
      const col = CONFIG.teams[this.turn].color;
      this.ring.visible = true;
      this.ring.material.color.set(col).multiplyScalar(2.2);
      this.ring.position.copy(cursor.mesh.position);
      this.ring.position.z += 0.2;
      this.ring.rotation.z += dt * 1.5;
      this.ring.rotation.x = Math.sin(this.time * 2) * 0.25;
      this.ring.scale.setScalar(1 + Math.sin(this.time * 6) * 0.04);
      this.ringLight.color.set(col);
      this.ringLight.intensity = 3;
      this.ringLight.position.copy(cursor.mesh.position).add(new THREE.Vector3(0, 0, 2.6));
      // steer with stick / d-pad (with auto-repeat)
      const s = this.show.input.stick(this.turn);
      let dx = 0;
      let dy = 0;
      if (Math.abs(s.x) > 0.55 || Math.abs(s.y) > 0.55) {
        if (Math.abs(s.x) > Math.abs(s.y)) dx = Math.sign(s.x);
        else dy = Math.sign(s.y);
      }
      const n = this.nav;
      if (dx !== n.dx || dy !== n.dy) {
        n.dx = dx;
        n.dy = dy;
        n.t = 0.38;
        if (dx || dy) this.move(dx, dy);
      } else if (dx || dy) {
        n.t -= dt;
        if (n.t <= 0) {
          n.t = 0.17;
          this.move(dx, dy);
        }
      }
    } else {
      this.ring.visible = false;
      this.ringLight.intensity = 0;
    }
    // hero cube spins gently
    if (this.active && (this.phase === 'question' || this.phase === 'locked' || this.phase === 'reveal')) {
      const m = this.active.mesh;
      m.rotation.y = Math.sin(this.time * 1.1) * 0.35;
      m.rotation.x = Math.sin(this.time * 0.8) * 0.12;
    }
    // timer
    if (this.timerOn && this.phase === 'question' && this.panel) {
      const left = Math.max(0, this.timerLen - (this.time - this.timerStart));
      const fill = this.panel.querySelector<HTMLElement>('.cq-fill');
      const secs = this.panel.querySelector<HTMLElement>('.cq-secs');
      if (fill) fill.style.width = `${(left / this.timerLen) * 100}%`;
      const s = Math.ceil(left);
      if (secs) secs.textContent = String(s);
      if (s !== this.lastSec) {
        this.lastSec = s;
        if (s <= 5 && s > 0) this.show.audio.play('tick', { vol: 3, pitch: 0.8 });
        this.panel.classList.toggle('hurry', s <= 5);
      }
      if (left <= 0) this.answer(null);
    }
    this.rig.update(dt);
  }

  onPad(e: PadEvent): void {
    if (e.team !== this.turn) return;
    if (this.phase === 'board' && e.btn === 'A') this.pick();
    else if (this.phase === 'question') {
      if (e.btn === 'LB') this.useJoker();
      else if ((FACE_BTNS as string[]).includes(e.btn)) this.answer(e.btn as FaceBtn);
    }
  }

  onKey(e: KeyboardEvent): boolean {
    if (this.phase !== 'board') return false;
    const dirs: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    };
    const d = dirs[e.code];
    if (!d) return false;
    this.move(d[0], d[1]);
    return true;
  }

  next(): boolean {
    switch (this.phase) {
      case 'board':
        this.pick();
        return true;
      case 'reveal':
        this.backToBoard();
        return true;
      case 'outro':
        if (this.skipLine()) return true;
        this.phase = 'done';
        return false;
      case 'done':
        return false;
      default:
        this.skipLine();
        return true;
    }
  }

  prev(): boolean {
    // don't fall out of the round by accident – use G (menu) to jump around
    return this.phase !== 'intro';
  }

  exit(): void {
    this.show.audio.setMusic('synthwave');
  }
}
