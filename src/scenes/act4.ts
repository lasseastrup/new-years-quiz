import '../styles/act4.css';
import * as THREE from 'three';
import { CONFIG, type TeamId } from '../config.ts';
import { LINES } from '../content/lines.ts';
import { Scene } from '../engine/scene.ts';
import { CamRig } from '../engine/camrig.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { BTN_COLORS, type Btn, type PadEvent } from '../engine/input.ts';
import { FONT_FUN, canvasTexture } from '../engine/textures.ts';
import { clamp, el, esc, ease, lerp, rand } from '../engine/util.ts';
import type { Show } from '../engine/show.ts';

type V3 = [number, number, number];
const FONT_EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const UP = new THREE.Vector3(0, 1, 0);
const FACE_BUTTONS: Btn[] = ['A', 'B', 'X', 'Y'];

// ═══════════════════════════════════════════════════════════════════════════
//  Shared bits: Dannebrog, flag garland, countdown
// ═══════════════════════════════════════════════════════════════════════════

/** Dannebrog – the Danish flag (proportions 12:4:21 × 12:4:12). */
function flagTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 370;
  c.height = 280;
  const g = c.getContext('2d')!;
  g.fillStyle = '#c8102e';
  g.fillRect(0, 0, 370, 280);
  g.fillStyle = '#ffffff';
  g.fillRect(120, 0, 40, 280);
  g.fillRect(0, 120, 370, 40);
  return canvasTexture(c);
}

/** A waving flag on a pole. Its foot is at y = 0. */
class Flag {
  readonly root = new THREE.Group();
  private cloth: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private base: Float32Array;
  private w: number;
  private t = rand(0, 10);

  constructor(height: number, tex: THREE.Texture) {
    const pole = new THREE.Mesh(
      new THREE.CylinderGeometry(height * 0.016, height * 0.016, height, 8),
      new THREE.MeshStandardMaterial({ color: '#f4efe2', roughness: 0.5 }),
    );
    pole.position.y = height / 2;
    const knob = new THREE.Mesh(
      new THREE.SphereGeometry(height * 0.035, 12, 8),
      new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.8, roughness: 0.3, emissive: '#6a4a00' }),
    );
    knob.position.y = height;
    this.w = height * 0.62;
    const h = (this.w * 28) / 37;
    const geo = new THREE.PlaneGeometry(this.w, h, 14, 5);
    geo.translate(this.w / 2, 0, 0);
    this.cloth = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({
        map: tex,
        side: THREE.DoubleSide,
        roughness: 0.75,
        emissive: '#ffffff',
        emissiveMap: tex,
        emissiveIntensity: 0.3,
      }),
    );
    this.cloth.position.set(height * 0.016, height - h / 2 - height * 0.05, 0);
    this.base = Float32Array.from(geo.attributes.position.array as Float32Array);
    this.root.add(pole, knob, this.cloth);
  }

  update(dt: number): void {
    this.t += dt;
    const pos = this.cloth.geometry.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) {
      const x = this.base[i * 3];
      const y = this.base[i * 3 + 1];
      const k = x / this.w;
      pos.setZ(i, Math.sin(k * 6 - this.t * 7 + (y / this.w) * 1.5) * 0.12 * this.w * k);
      pos.setY(i, y - k * k * 0.06 * this.w);
    }
    pos.needsUpdate = true;
    this.cloth.geometry.computeVertexNormals();
  }
}

/** A spiral garland of little Danish flags (a "flagranke"), revealed from the bottom up. */
class Garland {
  readonly root = new THREE.Group();
  private flags: THREE.InstancedMesh;
  private line: THREE.Mesh<THREE.TubeGeometry, THREE.MeshStandardMaterial>;
  private n: number;

  constructor(points: THREE.Vector3[], tex: THREE.Texture) {
    const curve = new THREE.CatmullRomCurve3(points, false, 'centripetal');
    this.n = Math.max(4, Math.floor(curve.getLength() / 0.42));
    const geo = new THREE.PlaneGeometry(0.3, 0.22);
    geo.translate(0, -0.12, 0);
    const mat = new THREE.MeshStandardMaterial({
      map: tex,
      side: THREE.DoubleSide,
      roughness: 0.7,
      emissive: '#ffffff',
      emissiveMap: tex,
      emissiveIntensity: 0.35,
    });
    this.flags = new THREE.InstancedMesh(geo, mat, this.n);
    const m = new THREE.Matrix4();
    const x = new THREE.Vector3();
    const y = new THREE.Vector3();
    const z = new THREE.Vector3();
    for (let i = 0; i < this.n; i++) {
      const u = (i + 0.5) / this.n;
      x.copy(curve.getTangentAt(u)).normalize();
      z.copy(x).cross(UP).normalize();
      y.copy(z).cross(x);
      m.makeBasis(x, y, z).setPosition(curve.getPointAt(u));
      this.flags.setMatrixAt(i, m);
    }
    this.flags.count = 0;
    this.line = new THREE.Mesh(
      new THREE.TubeGeometry(curve, this.n * 3, 0.014, 4, false),
      new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }),
    );
    this.line.geometry.setDrawRange(0, 0);
    this.root.add(this.line, this.flags);
  }

  /** 0 = hidden, 1 = fully wound around the tower. */
  reveal(v: number): void {
    this.flags.count = Math.floor(clamp(v) * this.n);
    const idx = this.line.geometry.index;
    if (idx) this.line.geometry.setDrawRange(0, Math.floor((clamp(v) * idx.count) / 6) * 6);
  }
}

/** Big "KLAR – PARAT – START" style countdown in the middle of the screen. */
async function countdown(sc: Scene, show: Show, words: string[], beat = 0.85): Promise<void> {
  const box = el('div', 'g-count');
  sc.root.appendChild(box);
  for (let i = 0; i < words.length; i++) {
    const last = i === words.length - 1;
    box.innerHTML = `<span class="${last ? 'go' : ''}">${esc(words[i])}</span>`;
    show.audio.play(last ? 'tada' : 'beep', { vol: last ? 0.8 : 0.6, pitch: last ? 1 : 0.9 + i * 0.12 });
    if (last) break;
    await sc.wait(beat);
  }
  window.setTimeout(() => box.remove(), 1000);
}

/** Small "+1"-style message that floats up from a DOM element. */
function popText(parent: HTMLElement, html: string, kind: string): void {
  const p = el('div', `g-pop ${kind}`, html);
  parent.appendChild(p);
  window.setTimeout(() => p.remove(), 1500);
}

// ═══════════════════════════════════════════════════════════════════════════
//  KRANSEKAGE-KAMPEN – both teams stack marzipan rings at the same time.
//  Whatever hangs over the edge breaks off, so sloppy towers get thin fast.
// ═══════════════════════════════════════════════════════════════════════════

/** Height of one ring in the tower. */
const RING_H = 0.5;
/** Radius of the bottom ring. */
const R0 = 2.45;
/** Every new ring is a little smaller – that's what makes it a kransekage. */
const TAPER = 0.015;
/** Ring growth after two perfect drops in a row. */
const GROW = 0.08;
/** Thinner than this and the ring breaks completely. */
const MIN_R = 0.32;
/** Drops this close to the centre snap into place ("PERFEKT!"). */
const PERFECT = 0.2;
/** Share of the overhang that sticks (soft dough) instead of breaking off. */
const KEEP = 0.4;
/** Slide speed (units/second) at the bottom of the tower. */
const V0 = 2.2;
/** How far the ring slides to each side. */
const AMP = 3.1;
/** A new ring reaches the middle after this many seconds (same for both teams). */
const T0 = 1.0;
const HOVER = 1.15;
const DROP_TIME = 0.16;
/** Top of the cake stand's plate. */
const BASE_Y = 1.0;
/** Pass the controller on after this many rings. */
const PASS_EVERY = 6;
const TOWER_X: Record<TeamId, number> = { kids: -5.8, adults: 5.8 };

/** Cross-section of a ring: a rounded triangle. Counter-clockwise, so LatheGeometry's normals point out. */
const PROFILE: [number, number][] = (
  [
    [0, 0], [0.2, 0], [0.245, 0.02], [0.26, 0.065], [0.245, 0.13], [0.2, 0.215], [0.14, 0.3], [0.08, 0.36],
    [0.03, 0.395], [0, 0.4], [-0.03, 0.395], [-0.08, 0.36], [-0.14, 0.3], [-0.2, 0.215], [-0.245, 0.13],
    [-0.26, 0.065], [-0.245, 0.02], [-0.2, 0], [0, 0],
  ] as [number, number][]
).map(([x, y]) => [x * 1.15, y * 1.32]);
/** The outer-upper half of the profile (top → widest point) – where the icing zigzags. */
const OUTER = [9, 8, 7, 6, 5, 4, 3].map((i) => PROFILE[i]);

function outerSurface(s: number): [number, number] {
  const f = clamp(s) * (OUTER.length - 1);
  const i = Math.min(OUTER.length - 2, Math.floor(f));
  const k = f - i;
  const [ax, ay] = OUTER[i];
  const [bx, by] = OUTER[i + 1];
  let nx = ay - by;
  let ny = bx - ax;
  const len = Math.hypot(nx, ny) || 1;
  nx /= len;
  ny /= len;
  return [ax + (bx - ax) * k + nx * 0.024, ay + (by - ay) * k + ny * 0.024];
}

/** White icing zigzagging over the outside of a ring. */
function icingGeometry(r: number, phiStart: number, phiLength: number, closed: boolean): THREE.TubeGeometry {
  const zig = Math.max(3, Math.round((phiLength * r) / 0.72));
  const halfs = zig * 2;
  const sub = 3;
  const total = halfs * sub + (closed ? 0 : 1);
  const pts: THREE.Vector3[] = [];
  for (let j = 0; j < total; j++) {
    const u = j / sub;
    const frac = u % 2;
    const s = 0.06 + 0.94 * (frac < 1 ? frac : 2 - frac);
    const [dx, y] = outerSurface(s);
    const a = phiStart + (j / (halfs * sub)) * phiLength;
    pts.push(new THREE.Vector3(Math.sin(a) * (r + dx), y, Math.cos(a) * (r + dx)));
  }
  const curve = new THREE.CatmullRomCurve3(pts, closed, 'centripetal');
  return new THREE.TubeGeometry(curve, pts.length * 2, 0.028, 5, closed);
}

/** Golden-brown baked dough with darker edges and almond speckles. */
function bakedTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0, '#7a3f15');
  grad.addColorStop(0.3, '#c98a45');
  grad.addColorStop(0.5, '#ecc07a');
  grad.addColorStop(0.7, '#c98a45');
  grad.addColorStop(1, '#7a3f15');
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 900; i++) {
    g.fillStyle = Math.random() < 0.5 ? 'rgba(90,40,10,0.25)' : 'rgba(255,230,170,0.28)';
    g.beginPath();
    g.arc(rand(0, 128), rand(0, 256), rand(0.6, 2.2), 0, Math.PI * 2);
    g.fill();
  }
  const t = canvasTexture(c);
  t.wrapS = THREE.RepeatWrapping;
  t.repeat.set(8, 1);
  return t;
}

/** White porcelain cake stand with a gold rim. The plate's top is at y = BASE_Y. */
function cakeStand(): THREE.Group {
  const g = new THREE.Group();
  const porcelain = new THREE.MeshPhysicalMaterial({ color: '#f7f4ee', roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.1 });
  const prof: [number, number][] = [
    [0, 0], [1.45, 0], [1.45, 0.07], [1.15, 0.13], [0.42, 0.2], [0.3, 0.5], [0.38, 0.8], [2.9, 0.86], [3.15, 0.95], [3.12, 1.0], [0, 1.0],
  ];
  const stand = new THREE.Mesh(new THREE.LatheGeometry(prof.map(([x, y]) => new THREE.Vector2(x, y)), 72), porcelain);
  const gold = new THREE.MeshStandardMaterial({ color: '#e0b04a', metalness: 0.9, roughness: 0.28, emissive: '#3a2800' });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(3.13, 0.045, 8, 120), gold);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 0.97;
  const foot = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.03, 8, 80), gold);
  foot.rotation.x = Math.PI / 2;
  foot.position.y = 0.07;
  g.add(stand, rim, foot);
  return g;
}

interface TowerRing {
  r: number;
  x: number;
  obj: THREE.Group;
}

interface Tower {
  team: TeamId;
  x0: number;
  group: THREE.Group;
  rings: TowerRing[];
  slider: THREE.Group | null;
  /** Radius of the sliding ring. */
  sr: number;
  /** Sliding ring's offset from the top ring's centre. */
  sx: number;
  dir: number;
  state: 'wait' | 'slide' | 'drop' | 'top' | 'stopped';
  timer: number;
  dropT: number;
  pop: number;
  streak: number;
  sincePass: number;
  light: THREE.PointLight;
  flag: Flag | null;
  label: HTMLElement;
  count: HTMLElement;
  hint: HTMLElement;
}

interface Piece {
  obj: THREE.Group;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  rest: number;
}

interface SavedStack {
  /** Per team: [radius, x offset from the tower's axis] for every ring. */
  rings: Record<TeamId, [number, number][]>;
  winner: TeamId | 'tie';
}

type StackPhase = 'intro' | 'ready' | 'play' | 'results' | 'done';

export class StackGame extends Scene {
  level = 4;
  mode = 'world' as const;
  private rig!: CamRig;
  private phase: StackPhase = 'intro';
  private framing: 'none' | 'tops' | 'full' = 'none';
  private towers: Tower[] = [];
  private pieces: Piece[] = [];
  private flags: Flag[] = [];
  private garlands: { g: Garland; t: number }[] = [];
  private doughMat!: THREE.MeshStandardMaterial;
  private capMat!: THREE.MeshStandardMaterial;
  private icingMat!: THREE.MeshStandardMaterial;
  private capGeo!: THREE.ShapeGeometry;
  private flagTex!: THREE.CanvasTexture;
  private keyLight = new THREE.PointLight('#fff3e0', 12, 90, 1.2);
  private ui!: HTMLElement;
  private timerEl!: HTMLElement;
  private timeLeft: number = CONFIG.games.stackSeconds;
  private lastSec = -1;
  private focus = 4.2;
  private dist = 16.5;
  private stopArmed = 0;
  private tmp = new THREE.Vector3();

  enter(): void {
    const st = this.show.stage;
    st.warmUp();
    const w = this.world;
    w.autoFireworks = 0.2;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set([0, 34, 46], [0, 4, 0]);
    this.rig.sway = 0.1;
    this.show.kurt.setLook('none');
    this.makeMaterials();

    this.ui = this.html('st');
    this.timerEl = el('div', 'st-timer hidden');
    this.ui.appendChild(this.timerEl);
    for (const team of TEAM_IDS) this.towers.push(this.buildTower(team));
    this.keyLight.position.set(0, 14, 14);
    const fill = new THREE.PointLight('#a66bff', 5, 50, 1.2);
    fill.position.set(0, 3, 10);
    this.add3D(this.keyLight);
    this.add3D(fill);

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(0, 3, -4.5);

    const saved = this.show.state.get<SavedStack | null>('stack.result', null);
    if (saved) {
      this.restore(saved);
      return;
    }
    this.show.audio.setMusic('groove');
    for (const t of this.towers) t.rings[0].obj.visible = false;
    void this.run(() => this.intro());
  }

  private makeMaterials(): void {
    const baked = bakedTexture();
    this.doughMat = new THREE.MeshStandardMaterial({
      map: baked,
      roughness: 0.72,
      metalness: 0,
      emissive: '#ffffff',
      emissiveMap: baked,
      emissiveIntensity: 0.3,
    });
    this.capMat = this.doughMat.clone();
    this.capMat.side = THREE.DoubleSide;
    this.icingMat = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.55, emissive: '#ffffff', emissiveIntensity: 0.04 });
    this.capGeo = new THREE.ShapeGeometry(new THREE.Shape(PROFILE.map(([x, y]) => new THREE.Vector2(x, y))));
    this.flagTex = flagTexture();
  }

  /** One kransekage ring (or a broken-off arc of one) centred on the y axis. */
  private ringObject(r: number, phiStart = 0, phiLength = Math.PI * 2): THREE.Group {
    const g = new THREE.Group();
    const full = phiLength >= Math.PI * 2 - 1e-6;
    const segs = Math.max(6, Math.round((40 + r * 14) * (phiLength / (Math.PI * 2))));
    const lathe = new THREE.LatheGeometry(
      PROFILE.map(([dx, y]) => new THREE.Vector2(r + dx, y)),
      segs,
      phiStart,
      phiLength,
    );
    g.add(new THREE.Mesh(lathe, this.doughMat));
    if (!full) {
      for (const phi of [phiStart, phiStart + phiLength]) {
        const cap = new THREE.Mesh(this.capGeo, this.capMat);
        cap.position.set(Math.sin(phi) * r, 0, Math.cos(phi) * r);
        cap.rotation.y = phi - Math.PI / 2;
        g.add(cap);
      }
    }
    g.add(new THREE.Mesh(icingGeometry(r, phiStart, phiLength, full), this.icingMat));
    return g;
  }

  /** Free a ring's own geometry (materials and the cap shape are shared). */
  private dropRing(g: THREE.Object3D): void {
    g.parent?.remove(g);
    g.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.geometry && m.geometry !== this.capGeo) m.geometry.dispose();
    });
  }

  private buildTower(team: TeamId): Tower {
    const x0 = TOWER_X[team];
    const stand = cakeStand();
    stand.position.x = x0;
    this.add3D(stand);
    const group = new THREE.Group();
    this.add3D(group);
    const base = this.ringObject(R0);
    base.position.set(x0, BASE_Y, 0);
    group.add(base);
    const light = new THREE.PointLight('#ffd9a0', 6, 24, 1.2);
    this.add3D(light);

    const cfg = CONFIG.teams[team];
    const label = el('div', `st-label ${team} hidden`);
    label.style.setProperty('--team', cfg.color);
    label.innerHTML = `<div class="st-name">${cfg.emoji} ${esc(cfg.name.toUpperCase())}</div><div class="st-count"></div>`;
    const hint = el('div', `st-hint ${team} hidden`);
    hint.style.setProperty('--team', cfg.color);
    this.ui.append(label, hint);
    const t: Tower = {
      team,
      x0,
      group,
      rings: [{ r: R0, x: x0, obj: base }],
      slider: null,
      sr: R0,
      sx: 0,
      dir: team === 'kids' ? -1 : 1,
      state: 'wait',
      timer: 0,
      dropT: 0,
      pop: 0,
      streak: 0,
      sincePass: 0,
      light,
      flag: null,
      label,
      count: label.querySelector('.st-count')!,
      hint,
    };
    this.updateCount(t, false);
    return t;
  }

  private tower(team: TeamId): Tower {
    return this.towers.find((t) => t.team === team)!;
  }

  /** Where the next ring's bottom goes. */
  private topY(t: Tower): number {
    return BASE_Y + t.rings.length * RING_H;
  }

  private speed(t: Tower): number {
    return V0 * Math.min(1.8, 1 + 0.02 * (t.rings.length - 1)) * CONFIG.fairness.stackSpeed[t.team];
  }

  // ── intro ──

  private async intro(): Promise<void> {
    const title = this.html(
      'g-title',
      `<div class="pop-in">KRANSEKAGE-KAMPEN</div><div class="pop-in sub" style="animation-delay:.3s">🇩🇰 Byg det højeste tårn! 🇩🇰</div>`,
    );
    this.show.audio.play('fanfare');
    await this.rig.path([[0, 16, 30], [0, this.focus + 1.4, this.dist]], [0, this.focus, 0], 3.4, ease.inOutCubic);
    this.framing = 'tops';
    for (const t of this.towers) void this.dropIn(t.rings[0].obj);
    await this.wait(0.9);
    await this.say(LINES.stackIntro1);
    title.remove();
    for (const t of this.towers) t.label.classList.remove('hidden');
    await this.say(LINES.stackIntro2);
    await this.say(LINES.stackIntro3);
    this.show.kurt.hide();
    this.phase = 'ready';
    for (const t of this.towers) {
      this.renderHint(t);
      t.hint.classList.remove('hidden');
    }
    await countdown(this, this.show, ['KLAR?', 'PARAT?', 'BAG! 🎂']);
    this.startPlay();
  }

  private async dropIn(obj: THREE.Object3D): Promise<void> {
    const y1 = obj.position.y;
    obj.visible = true;
    await this.tl.tween(0.7, (v) => (obj.position.y = y1 + (1 - v) * 7), ease.outBounce);
    this.show.audio.play('thud', { vol: 0.5 });
  }

  private renderHint(t: Tower): void {
    t.hint.innerHTML = `<span class="st-who">🎮 ${esc(this.show.state.holderName(t.team))}</span> tryk <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(t.team, 'A'))}</span>`;
  }

  private updateCount(t: Tower, bump = true): void {
    const n = t.rings.length;
    t.count.innerHTML = `<b>${n}</b><span>${n === 1 ? 'ring' : 'ringe'}</span>`;
    if (bump) {
      t.count.classList.remove('bump');
      void t.count.offsetWidth;
      t.count.classList.add('bump');
    }
  }

  // ── play ──

  private startPlay(): void {
    this.phase = 'play';
    this.timeLeft = CONFIG.games.stackSeconds;
    this.timerEl.classList.remove('hidden');
    this.show.audio.setMusic('chiptune');
    for (const t of this.towers) this.spawn(t);
  }

  private spawn(t: Tower): void {
    const top = t.rings[t.rings.length - 1];
    const r = t.streak >= 2 ? Math.min(R0, top.r + GROW) : top.r - TAPER;
    if (r < MIN_R + 0.02) {
      this.reachTop(t);
      return;
    }
    t.sr = r;
    t.dir = -t.dir;
    t.sx = -t.dir * Math.min(AMP, this.speed(t) * T0);
    t.slider = this.ringObject(r);
    t.slider.scale.setScalar(0.001);
    t.slider.position.set(top.x + t.sx, this.topY(t) + HOVER, 0);
    this.add3D(t.slider);
    t.pop = 0;
    t.state = 'slide';
  }

  private drop(t: Tower): void {
    if (t.state !== 'slide' || !t.slider || t.pop < 0.6) return;
    t.state = 'drop';
    t.dropT = 0;
    this.show.audio.play('whoosh', { vol: 0.2, pitch: 1.8 });
  }

  private land(t: Tower): void {
    const top = t.rings[t.rings.length - 1];
    const y = this.topY(t);
    if (t.slider) this.dropRing(t.slider);
    t.slider = null;
    let x = top.x + t.sx;
    const r = t.sr;
    let d = x - top.x;
    const perfect = Math.abs(d) <= PERFECT;
    if (perfect) {
      x = top.x;
      d = 0;
    }
    const side = d >= 0 ? 1 : -1;
    const over = perfect ? 0 : Math.max(0, Math.abs(d) + r - top.r);
    const cut = over * (1 - KEEP);
    const nr = r - cut / 2;
    const nx = x - (side * cut) / 2;
    const fw = this.world.fireworks;
    const audio = this.show.audio;
    const kurt = this.show.kurt3d;
    kurt.eyeLook.set(t.team === 'kids' ? -0.8 : 0.8, -0.2);

    if (nr < MIN_R) {
      // complete miss – the whole ring tumbles off
      const whole = this.ringObject(r);
      whole.position.set(x, y, 0);
      this.add3D(whole);
      this.fall(whole, new THREE.Vector3(side * rand(3, 4.5), rand(1, 2), rand(-1, 1)), new THREE.Vector3(rand(-2, 2), 0, -side * rand(3, 5)));
      t.streak = 0;
      audio.play('wrong', { vol: 0.3 });
      popText(t.label, 'BOM! 😱', 'miss');
      kurt.setMood('sad', 1.2);
      t.state = 'wait';
      t.timer = 0.35;
      return;
    }

    const ring = this.ringObject(nr);
    ring.position.set(nx, y, 0);
    t.group.add(ring);
    t.rings.push({ r: nr, x: nx, obj: ring });
    void this.tl.tween(0.25, (v) => ring.scale.set(1 + (1 - v) * 0.08, 0.6 + 0.4 * v, 1 + (1 - v) * 0.08), ease.outBack);

    if (cut > 0.01) {
      // the overhang breaks off and tumbles down
      const alpha = Math.max(0.3, Math.acos(clamp(1 - cut / r, -1, 1)));
      const mid = side > 0 ? Math.PI / 2 : -Math.PI / 2;
      const piece = this.ringObject(r, mid - alpha, alpha * 2);
      const sinc = Math.sin(alpha) / alpha;
      const c = new THREE.Vector3(Math.sin(mid) * r * sinc, 0.15, Math.cos(mid) * r * sinc);
      for (const ch of piece.children) ch.position.sub(c);
      piece.position.set(x + c.x, y + c.y, c.z);
      this.add3D(piece);
      this.fall(piece, new THREE.Vector3(side * rand(1.5, 2.5), rand(0.5, 2), rand(-0.6, 0.8)), new THREE.Vector3(rand(-1.5, 1.5), rand(-1, 1), -side * rand(3, 6)));
      fw.emit(this.tmp.set(x + side * r, y + 0.25, 0), {
        count: Math.round(40 + cut * 120),
        speed: 2.5,
        size: 0.06,
        colors: ['#c98a45', '#ecc07a', '#fff6df'],
        life: 0.9,
        grav: 1.6,
        drag: 0.8,
      });
      audio.play('crackle', { vol: 0.35, pitch: 1.4 });
      audio.play('thud', { vol: 0.45 });
      if (cut > 0.45) {
        popText(t.label, 'AV! 💥', 'miss');
        kurt.setMood('wow', 0.8);
      }
      t.streak = 0;
    } else if (perfect) {
      t.streak++;
      audio.play('perfect', { vol: 0.55, pitch: 1 + Math.min(8, t.streak) * 0.06 });
      fw.emit(this.tmp.set(nx, y + 0.3, 0), {
        count: 70,
        speed: 3.2,
        size: 0.07,
        colors: [CONFIG.teams[t.team].color, '#ffffff', '#ffd23f'],
        life: 0.7,
        grav: 0.1,
        drag: 2.5,
        sparkle: true,
      });
      popText(t.label, t.streak >= 2 ? `PERFEKT ×${t.streak} 🔥` : 'PERFEKT! ✨', 'perfect');
      if (t.streak >= 3) kurt.setMood('happy', 1);
    } else {
      audio.play('thud', { vol: 0.45, pitch: 1.2 });
      t.streak = 0;
    }
    this.rig.shake(0.04);
    this.show.input.rumble(t.team, 0.25, 0.25, 70);
    this.updateCount(t);
    t.sincePass++;
    if (t.sincePass >= PASS_EVERY) {
      t.sincePass = 0;
      const name = this.show.state.passController(t.team);
      popText(t.label, `🎮 → ${esc(name)}`, 'pass');
      audio.play('join', { vol: 0.45 });
      this.renderHint(t);
    }
    t.state = 'wait';
    t.timer = 0.12;
  }

  /** The rings got too thin: this kransekage is finished. */
  private reachTop(t: Tower): void {
    t.state = 'top';
    this.plantFlag(t, 1.5);
    popText(t.label, 'TOPPEN ER NÅET! 🇩🇰', 'perfect');
    this.show.audio.play('tada', { vol: 0.7 });
  }

  private plantFlag(t: Tower, height: number, quiet = false): void {
    if (t.flag) return;
    const top = t.rings[t.rings.length - 1];
    const f = new Flag(height, this.flagTex);
    f.root.position.set(top.x, this.topY(t) - 0.04, 0);
    this.add3D(f.root);
    this.flags.push(f);
    t.flag = f;
    if (quiet) return;
    f.root.scale.setScalar(0.001);
    void this.tl.tween(0.6, (v) => f.root.scale.setScalar(Math.max(0.001, v)), ease.outBack);
  }

  private fall(obj: THREE.Group, vel: THREE.Vector3, spin: THREE.Vector3): void {
    this.pieces.push({ obj, vel, spin, rest: -1 });
    while (this.pieces.length > 50) this.dropRing(this.pieces.shift()!.obj);
  }

  private floorAt(p: THREE.Vector3): number {
    for (const t of this.towers) if (Math.hypot(p.x - t.x0, p.z) < 3.1) return BASE_Y;
    return 0;
  }

  // ── results ──

  private async finish(): Promise<void> {
    this.phase = 'results';
    const a = this.show.audio;
    const fw = this.world.fireworks;
    for (const t of this.towers) {
      if (t.slider) {
        fw.emit(t.slider.position, { count: 90, speed: 3, size: 0.08, colors: ['#ffffff', '#ecc07a'], life: 0.8, grav: 0.2 });
        this.dropRing(t.slider);
        t.slider = null;
      }
      t.state = 'stopped';
      t.hint.classList.add('hidden');
    }
    this.timerEl.textContent = 'STOP! ✋';
    this.timerEl.classList.add('stop');
    a.setMusic(null);
    a.play('buzz', { vol: 0.8 });
    await this.wait(1.4);
    this.timerEl.classList.add('hidden');

    const nK = this.tower('kids').rings.length;
    const nA = this.tower('adults').rings.length;
    const winner: TeamId | 'tie' = nK > nA ? 'kids' : nA > nK ? 'adults' : 'tie';
    // save before celebrating, so a reload never pays out twice
    const rings = {} as Record<TeamId, [number, number][]>;
    for (const t of this.towers) rings[t.team] = t.rings.map((g) => [+g.r.toFixed(3), +(g.x - t.x0).toFixed(3)]);
    this.show.state.set('stack.result', { rings, winner } satisfies SavedStack);

    this.framing = 'full';
    a.play('drumroll');
    await this.wait(2.2);
    const winners: readonly TeamId[] = winner === 'tie' ? TEAM_IDS : [winner];
    for (const t of this.towers) this.celebrate(t, winners.includes(t.team));
    const pts = winner === 'tie' ? CONFIG.games.stackPoints / 2 : CONFIG.games.stackPoints;
    for (const team of winners) this.show.state.addScore(team, pts, 'Kransekage-kampen');
    a.play('fanfare');
    a.setMusic('groove');
    this.world.autoFireworks = 1.2;
    this.show.stage.fx.confetti(winner === 'adults' ? 1440 : winner === 'kids' ? 480 : 960, 300, 220);

    const k = this.show.kurt3d;
    if (winner !== 'tie') {
      const t = this.tower(winner);
      const side = t.team === 'kids' ? 1 : -1;
      const from = k.root.position.clone();
      const to = new THREE.Vector3(t.x0 + side * 3.6, this.topY(t) - 1.2, 1.5);
      void this.tl.tween(1.6, (v) => k.root.position.lerpVectors(from, to, v), ease.inOutCubic);
      k.eyeLook.set(-side * 0.7, 0.3);
    }
    k.twirl();
    k.setMood('happy', 6);
    await this.wait(0.8);
    await this.say(winner === 'tie' ? LINES.stackTie : winner === 'kids' ? LINES.stackWinKids : LINES.stackWinAdults);
    this.phase = 'done';
  }

  private celebrate(t: Tower, big: boolean, quiet = false): void {
    if (big) {
      if (t.flag) {
        const f = t.flag.root;
        void this.tl.tween(0.6, (v) => f.scale.setScalar(1 + v * 0.5), ease.outBack);
      } else this.plantFlag(t, 2.3, quiet);
      const g = new Garland(this.helix(t), this.flagTex);
      this.add3D(g.root);
      this.garlands.push({ g, t: quiet ? 99 : 0 });
      if (quiet) return;
      const col = CONFIG.teams[t.team].color;
      const top = new THREE.Vector3(t.rings[t.rings.length - 1].x, this.topY(t) + 1.5, 0);
      const fw = this.world.fireworks;
      fw.emit(top, { count: 450, speed: 7, size: 0.1, colors: [col, '#ffffff', '#ffd23f'], life: 1.6, grav: 0.4, sparkle: true });
      for (let i = 0; i < 6; i++) {
        window.setTimeout(() => {
          if (!this.alive) return;
          fw.launch({
            from: new THREE.Vector3(t.x0 + rand(-2, 2), 0, rand(-3, -1)),
            to: new THREE.Vector3(t.x0 + rand(-7, 7), top.y + rand(5, 11), rand(-6, -2)),
            colors: [col, '#ffffff'],
            size: 0.35,
            flash: 0.05,
          });
        }, 300 + i * 380);
      }
      this.show.input.rumble(t.team, 0.8, 0.8, 500);
    } else this.plantFlag(t, 1.3, quiet);
  }

  /** Points on a spiral wound around a tower (follows its taper). */
  private helix(t: Tower): THREE.Vector3[] {
    const pts: THREE.Vector3[] = [];
    const n = t.rings.length;
    const turns = Math.max(1.5, n / 5);
    const steps = Math.ceil(turns * 28);
    for (let i = 0; i <= steps; i++) {
      const s = i / steps;
      const fi = s * (n - 1);
      const i0 = Math.floor(fi);
      const i1 = Math.min(n - 1, i0 + 1);
      const k = fi - i0;
      const r = lerp(t.rings[i0].r, t.rings[i1].r, k) + 0.34;
      const cx = lerp(t.rings[i0].x, t.rings[i1].x, k);
      const ang = s * turns * Math.PI * 2;
      pts.push(new THREE.Vector3(cx + Math.sin(ang) * r, BASE_Y + fi * RING_H + 0.32, Math.cos(ang) * r));
    }
    return pts;
  }

  /** Coming back to an already played game: rebuild the towers as they were. */
  private restore(s: SavedStack): void {
    for (const t of this.towers) {
      const list = s.rings[t.team] ?? [];
      for (let i = 1; i < list.length; i++) {
        const [r, dx] = list[i];
        const ring = this.ringObject(r);
        ring.position.set(t.x0 + dx, BASE_Y + i * RING_H, 0);
        t.group.add(ring);
        t.rings.push({ r, x: t.x0 + dx, obj: ring });
      }
      t.state = 'stopped';
      t.label.classList.remove('hidden');
      this.updateCount(t, false);
    }
    const winners: readonly TeamId[] = s.winner === 'tie' ? TEAM_IDS : [s.winner];
    for (const t of this.towers) this.celebrate(t, winners.includes(t.team), true);
    this.framing = 'full';
    this.frameCamera(10);
    this.phase = 'done';
    this.show.audio.setMusic('groove');
    this.show.hud.toast('Kransekage-kampen er allerede spillet 🎂', 3000);
  }

  // ── per frame ──

  update(dt: number): void {
    if (this.phase === 'play') {
      this.timeLeft -= dt;
      const sec = Math.max(0, Math.ceil(this.timeLeft));
      if (sec !== this.lastSec) {
        this.lastSec = sec;
        this.timerEl.innerHTML = `⏱ ${sec}`;
        this.timerEl.classList.toggle('hurry', sec <= 10);
        if (sec <= 10 && sec > 0) this.show.audio.play('tick', { vol: 0.5 });
      }
      if (this.timeLeft <= 0 || this.towers.every((t) => t.state === 'top')) void this.run(() => this.finish());
    }
    if (this.stopArmed > 0) this.stopArmed -= dt;

    for (const t of this.towers) this.updateTower(t, dt);
    this.updatePieces(dt);
    for (const f of this.flags) f.update(dt);
    for (const g of this.garlands) {
      g.t += dt;
      g.g.reveal(g.t / 2.6);
    }
    this.frameCamera(dt);
    this.rig.update(dt);
    if (this.phase !== 'results' && this.phase !== 'done') {
      const k = this.show.kurt3d;
      k.root.position.y += (this.focus - 1.8 - k.root.position.y) * (1 - Math.exp(-dt * 2));
    }
    this.placeLabels();
  }

  private updateTower(t: Tower, dt: number): void {
    const top = t.rings[t.rings.length - 1];
    const y = this.topY(t);
    if (t.state === 'wait') {
      t.timer -= dt;
      if (t.timer <= 0 && this.phase === 'play') this.spawn(t);
    } else if (t.state === 'slide' && t.slider) {
      t.sx += t.dir * this.speed(t) * dt;
      if (t.sx > AMP) {
        t.sx = 2 * AMP - t.sx;
        t.dir = -1;
      } else if (t.sx < -AMP) {
        t.sx = -2 * AMP - t.sx;
        t.dir = 1;
      }
      t.pop = Math.min(1, t.pop + dt * 6);
      t.slider.scale.setScalar(Math.max(0.001, ease.outBack(t.pop)));
      t.slider.position.set(top.x + t.sx, y + HOVER + Math.sin(this.time * 4) * 0.04, 0);
    } else if (t.state === 'drop' && t.slider) {
      t.dropT += dt;
      const k = Math.min(1, t.dropT / DROP_TIME);
      t.slider.position.y = y + HOVER * (1 - k * k);
      if (k >= 1) this.land(t);
    }
    t.light.position.set(t.x0, y + 3.5, 4.5);
  }

  private updatePieces(dt: number): void {
    for (const p of this.pieces) {
      const o = p.obj;
      if (p.rest < 0) {
        p.vel.y -= 18 * dt;
        o.position.addScaledVector(p.vel, dt);
        o.rotation.x += p.spin.x * dt;
        o.rotation.y += p.spin.y * dt;
        o.rotation.z += p.spin.z * dt;
        const floor = this.floorAt(o.position);
        if (o.position.y < floor + 0.12 && p.vel.y < 0) {
          o.position.y = floor + 0.12;
          p.rest = 0;
          this.show.audio.play('thud', { vol: 0.12, pitch: rand(1.4, 1.8) });
        }
      } else {
        p.rest += dt;
        const k = 1 - Math.exp(-dt * 10);
        o.rotation.x += (Math.round(o.rotation.x / Math.PI) * Math.PI - o.rotation.x) * k;
        o.rotation.z += (Math.round(o.rotation.z / Math.PI) * Math.PI - o.rotation.z) * k;
        if (p.rest > 3) o.scale.setScalar(Math.max(0.001, 1 - (p.rest - 3) * 2));
      }
    }
    const gone = this.pieces.filter((p) => p.rest > 3.5);
    if (gone.length) {
      for (const p of gone) this.dropRing(p.obj);
      this.pieces = this.pieces.filter((p) => p.rest <= 3.5);
    }
  }

  private frameCamera(dt: number): void {
    if (this.framing === 'none') return;
    const tops = this.towers.map((t) => this.topY(t));
    let hi = Math.max(...tops);
    let lo = Math.min(...tops);
    const full = this.framing === 'full';
    if (full) {
      lo = 0;
      hi += 2.6;
    }
    const focus = Math.max(4.2, (hi + lo) / 2 + (full ? 0 : 1.0));
    const dist = Math.max(16.5, (hi - lo + (full ? 4 : 8)) / 0.93 + 2);
    const k = 1 - Math.exp(-dt * (full ? 1.2 : 2.2));
    this.focus += (focus - this.focus) * k;
    this.dist += (dist - this.dist) * k;
    this.rig.target.set(0, this.focus, 0);
    this.rig.pos.set(0, this.focus + 1.4, this.dist);
    this.keyLight.position.set(0, this.focus + 9, 14);
  }

  private placeLabels(): void {
    const cam = this.world.camera;
    for (const t of this.towers) {
      const top = t.rings[t.rings.length - 1];
      const extra = t.flag ? 2.6 * t.flag.root.scale.y + 0.4 : 2.3;
      const p = this.show.stage.project(this.tmp.set(top.x, this.topY(t) + extra, 0), cam);
      t.label.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
    }
  }

  // ── host & controllers ──

  onPad(e: PadEvent): void {
    if (!e.team || !FACE_BUTTONS.includes(e.btn)) return;
    if (this.phase === 'play') this.drop(this.tower(e.team));
  }

  next(): boolean {
    switch (this.phase) {
      case 'intro':
      case 'results':
        this.skipLine();
        return true;
      case 'ready':
        return true;
      case 'play':
        // ending a game early needs two presses
        if (this.stopArmed > 0) {
          this.timeLeft = 0;
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast('Tryk igen for at stoppe spillet nu', 2000);
        return true;
      case 'done':
        return this.skipLine();
    }
  }

  exit(): void {
    this.show.stage.fx.clear();
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  CHAMPAGNE-PROPPEN – mash A until the cork flies. First pop wins.
// ═══════════════════════════════════════════════════════════════════════════

const BOTTLE_X: Record<TeamId, number> = { kids: -3.1, adults: 3.1 };
const TABLE_Y = 2.4;
const MASH_CAM: V3 = [0, 5.7, 11.8];
const MASH_TARGET: V3 = [0, 4.7, 0];
const CORK_Y = 5.0;

/** A champagne bottle, counter-clockwise from the punt in the bottom up to the lip. */
const BOTTLE_PROFILE: [number, number][] = [
  [0, 0.14], [0.5, 0.03], [0.84, 0], [0.92, 0.08], [0.94, 0.3], [0.94, 2.9], [0.9, 3.15], [0.72, 3.5],
  [0.48, 3.85], [0.34, 4.15], [0.3, 4.5], [0.3, 5.0], [0.345, 5.04], [0.345, 5.16], [0.3, 5.2], [0.27, 5.2],
];
const FOIL_PROFILE: [number, number][] = [
  [0.52, 3.86], [0.38, 4.15], [0.33, 4.5], [0.33, 4.98], [0.37, 5.03], [0.37, 5.2], [0.33, 5.27],
];
const CORK_PROFILE: [number, number][] = [
  [0, 0], [0.26, 0], [0.27, 0.3], [0.33, 0.33], [0.37, 0.42], [0.35, 0.52], [0.24, 0.58], [0, 0.6],
];
const LIQUID_PROFILE: [number, number][] = [[0, 0.16], [0.84, 0.08], [0.88, 0.3], [0.88, 2.95], [0, 2.95]];
const FLUTE_PROFILE: [number, number][] = [
  [0, 0], [0.42, 0], [0.42, 0.03], [0.07, 0.07], [0.04, 0.12], [0.04, 1.1], [0.1, 1.2], [0.24, 1.6],
  [0.27, 2.2], [0.27, 2.25], [0.25, 2.25], [0.25, 2.2], [0.22, 1.62], [0.09, 1.27], [0, 1.24],
];
const FLUTE_LIQUID: [number, number][] = [[0, 1.26], [0.09, 1.29], [0.21, 1.62], [0.235, 1.95], [0, 1.95]];

const lathe = (p: [number, number][], segs = 48) => new THREE.LatheGeometry(p.map(([x, y]) => new THREE.Vector2(x, y)), segs);

/** The bottle label – the kids get "børnechampagne", of course. */
function bottleLabel(team: TeamId): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 1024;
  c.height = 720;
  const g = c.getContext('2d')!;
  const cfg = CONFIG.teams[team];
  g.fillStyle = '#fff6df';
  g.fillRect(0, 0, 1024, 720);
  g.strokeStyle = '#c9a03c';
  g.lineWidth = 16;
  g.strokeRect(26, 26, 972, 668);
  g.strokeStyle = cfg.color;
  g.lineWidth = 7;
  g.strokeRect(52, 52, 920, 616);
  g.fillStyle = cfg.color;
  g.fillRect(52, 300, 920, 150);
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.fillStyle = '#5a4520';
  g.font = `600 46px ${FONT_FUN}`;
  g.fillText(`${CONFIG.botName.toUpperCase()}S`, 512, 120);
  g.font = `110px ${FONT_EMOJI}`;
  g.fillText(cfg.emoji, 512, 222);
  g.fillStyle = '#ffffff';
  g.font = `700 ${team === 'kids' ? 100 : 128}px ${FONT_FUN}`;
  g.fillText(team === 'kids' ? 'BØRNECHAMPAGNE' : 'CHAMPAGNE', 512, 380, 880);
  g.fillStyle = '#5a4520';
  g.font = `600 44px ${FONT_FUN}`;
  g.fillText(`Årgang ${CONFIG.year} · 100 % AI-bobler`, 512, 530);
  g.font = `500 36px ${FONT_FUN}`;
  g.fillText(`Tappet til ${cfg.name.toLowerCase()}`, 512, 610);
  return canvasTexture(c);
}

interface Bottle {
  team: TeamId;
  x0: number;
  root: THREE.Group;
  glassMat: THREE.MeshPhysicalMaterial;
  cork: THREE.Group;
  bubbles: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  bubbleSpeed: Float32Array;
  presses: number;
  p: number;
  shown: number;
  kick: number;
  popped: boolean;
  corkVel: THREE.Vector3 | null;
  corkSpin: THREE.Vector3;
  burst: boolean;
  foam: number;
  falseStart: boolean;
  side: HTMLElement;
  fill: HTMLElement;
  pct: HTMLElement;
  msg: HTMLElement;
}

type MashPhase = 'intro' | 'ready' | 'go' | 'won' | 'outro';

export class MashGame extends Scene {
  level = 4;
  mode = 'world' as const;
  private rig!: CamRig;
  private phase: MashPhase = 'intro';
  private bottles: Bottle[] = [];
  private winner: TeamId | null = null;
  private follow: THREE.Vector3 | null = null;
  private saidFalse = false;
  private stopArmed = 0;
  private ui!: HTMLElement;
  private banner!: HTMLElement;
  private tmp = new THREE.Vector3();

  enter(): void {
    const st = this.show.stage;
    st.warmUp();
    const w = this.world;
    w.autoFireworks = 0.25;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set([0, 30, 40], MASH_TARGET);
    this.rig.sway = 0.08;
    this.show.kurt.setLook('none');
    this.ui = this.html('mash');
    this.banner = el('div', 'mash-banner hidden');
    this.ui.appendChild(this.banner);
    this.buildTable();
    for (const team of TEAM_IDS) this.bottles.push(this.buildBottle(team));
    const key = new THREE.PointLight('#fff3e0', 36, 60, 1.2);
    key.position.set(0, 12, 12);
    this.add3D(key);

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(0, 3.0, -3.3);

    const saved = this.show.state.get<TeamId | null>('mash.result', null);
    if (saved) {
      this.winner = saved;
      for (const b of this.bottles) {
        b.popped = true;
        b.p = b.shown = 1;
        b.cork.visible = false;
      }
      this.rig.set(MASH_CAM, MASH_TARGET);
      this.showBanner(saved);
      this.showSides();
      this.phase = 'won';
      this.show.audio.setMusic('groove');
      this.show.hud.toast('Champagne-proppen er allerede spillet 🍾', 3000);
      return;
    }
    this.show.audio.setMusic('groove');
    void this.run(() => this.intro());
  }

  private buildTable(): void {
    const cloth = new THREE.MeshStandardMaterial({ color: '#f4f1ea', roughness: 0.85 });
    const top = new THREE.Mesh(new THREE.BoxGeometry(14, 0.12, 4.6), cloth);
    top.position.y = TABLE_Y - 0.06;
    const skirt = new THREE.Mesh(new THREE.BoxGeometry(14.1, TABLE_Y - 0.1, 4.7), new THREE.MeshStandardMaterial({ color: '#e4e0d6', roughness: 0.9 }));
    skirt.position.y = (TABLE_Y - 0.1) / 2;
    const gold = new THREE.MeshStandardMaterial({ color: '#e0b04a', metalness: 0.85, roughness: 0.3, emissive: '#3a2800' });
    const trim = new THREE.Mesh(new THREE.BoxGeometry(14.14, 0.08, 0.04), gold);
    trim.position.set(0, TABLE_Y - 0.16, 2.36);
    this.add3D(top);
    this.add3D(skirt);
    this.add3D(trim);

    // swags of little Danish flags along the front of the table
    const tex = flagTexture();
    for (let k = 0; k < 4; k++) {
      const x0 = -7 + k * 3.5;
      const pts: THREE.Vector3[] = [];
      for (let i = 0; i <= 12; i++) {
        const u = i / 12;
        pts.push(new THREE.Vector3(x0 + u * 3.5, TABLE_Y - 0.2 - Math.sin(u * Math.PI) * 0.55, 2.42));
      }
      const g = new Garland(pts, tex);
      g.reveal(1);
      this.add3D(g.root);
    }

    // party confetti scattered on the tablecloth
    const n = 320;
    const conf = new THREE.InstancedMesh(
      new THREE.BoxGeometry(0.13, 0.012, 0.08),
      new THREE.MeshStandardMaterial({ roughness: 0.6, emissive: '#222222' }),
      n,
    );
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const colors = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff', '#ff9f1c'];
    const col = new THREE.Color();
    for (let i = 0; i < n; i++) {
      let x = rand(-6.8, 6.8);
      if (Math.abs(Math.abs(x) - 3.1) < 1.0) x += x > 0 ? 1.1 : -1.1;
      q.setFromAxisAngle(UP, rand(0, Math.PI * 2));
      m.compose(new THREE.Vector3(x, TABLE_Y + 0.01, rand(-2.2, 2.2)), q, new THREE.Vector3(1, 1, 1));
      conf.setMatrixAt(i, m);
      conf.setColorAt(i, col.set(colors[i % colors.length]));
    }
    this.add3D(conf);

    // champagne flutes
    const glass = new THREE.MeshPhysicalMaterial({
      color: '#ffffff',
      roughness: 0.05,
      transparent: true,
      opacity: 0.28,
      side: THREE.DoubleSide,
      depthWrite: false,
      clearcoat: 1,
    });
    const fizz = new THREE.MeshStandardMaterial({
      color: '#f6d36a',
      emissive: '#f6c94a',
      emissiveIntensity: 0.35,
      transparent: true,
      opacity: 0.8,
      depthWrite: false,
    });
    for (const [x, z] of [[-5.6, 0.8], [-6.2, -0.8], [5.6, 0.8], [6.2, -0.8]] as const) {
      const f = new THREE.Mesh(lathe(FLUTE_PROFILE, 40), glass);
      const liq = new THREE.Mesh(lathe(FLUTE_LIQUID, 32), fizz);
      f.renderOrder = 5;
      liq.renderOrder = 4;
      f.position.set(x, TABLE_Y, z);
      liq.position.set(x, TABLE_Y, z);
      this.add3D(f);
      this.add3D(liq);
    }
  }

  private buildBottle(team: TeamId): Bottle {
    const cfg = CONFIG.teams[team];
    const x0 = BOTTLE_X[team];
    const root = new THREE.Group();
    root.position.set(x0, TABLE_Y, 0);
    this.add3D(root);

    const glassMat = new THREE.MeshPhysicalMaterial({
      color: '#0f5a2e',
      roughness: 0.06,
      metalness: 0,
      clearcoat: 1,
      clearcoatRoughness: 0.05,
      transparent: true,
      opacity: 0.55,
      side: THREE.DoubleSide,
      depthWrite: false,
      emissive: cfg.color,
      emissiveIntensity: 0,
    });
    const glass = new THREE.Mesh(lathe(BOTTLE_PROFILE, 56), glassMat);
    glass.renderOrder = 3;
    const liquidCol = team === 'kids' ? '#ffe58a' : '#f3cf5c';
    const liquid = new THREE.Mesh(
      lathe(LIQUID_PROFILE, 40),
      new THREE.MeshStandardMaterial({
        color: liquidCol,
        emissive: liquidCol,
        emissiveIntensity: 0.4,
        roughness: 0.3,
        transparent: true,
        opacity: 0.8,
        depthWrite: false,
      }),
    );
    liquid.renderOrder = 1;
    const foil = new THREE.Mesh(
      lathe(FOIL_PROFILE, 48),
      new THREE.MeshStandardMaterial({ color: cfg.color, metalness: 0.75, roughness: 0.32, side: THREE.DoubleSide }),
    );
    const labelTex = bottleLabel(team);
    const label = new THREE.Mesh(
      new THREE.CylinderGeometry(0.955, 0.955, 1.62, 48, 1, true, -1.15, 2.3),
      new THREE.MeshStandardMaterial({ map: labelTex, roughness: 0.6, emissive: '#ffffff', emissiveMap: labelTex, emissiveIntensity: 0.3 }),
    );
    label.position.y = 1.62;

    // bubbles rising inside
    const n = 140;
    const pos = new Float32Array(n * 3);
    const bubbleSpeed = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const r = Math.sqrt(Math.random()) * 0.7;
      const a = rand(0, Math.PI * 2);
      pos.set([Math.sin(a) * r, rand(0.25, 2.9), Math.cos(a) * r], i * 3);
      bubbleSpeed[i] = rand(0.6, 1.4);
    }
    const bg = new THREE.BufferGeometry();
    bg.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const bubbles = new THREE.Points(
      bg,
      new THREE.PointsMaterial({
        color: '#fffbe6',
        size: 0.07,
        transparent: true,
        opacity: 0.85,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
      }),
    );
    bubbles.renderOrder = 2;

    // cork + wire cage
    const cork = new THREE.Group();
    const corkMesh = new THREE.Mesh(lathe(CORK_PROFILE, 32), new THREE.MeshStandardMaterial({ color: '#c9a27a', roughness: 0.9 }));
    const cageMat = new THREE.MeshStandardMaterial({ color: '#d9d9e0', metalness: 0.9, roughness: 0.3 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.04, 24), cageMat);
    cap.position.y = 0.61;
    const loop = new THREE.Mesh(new THREE.TorusGeometry(0.34, 0.018, 6, 32), cageMat);
    loop.rotation.x = Math.PI / 2;
    loop.position.y = 0.3;
    cork.add(corkMesh, cap, loop);
    for (let i = 0; i < 4; i++) {
      const a = (i / 4) * Math.PI * 2 + Math.PI / 4;
      const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.42, 4), cageMat);
      wire.position.set(Math.sin(a) * 0.28, 0.45, Math.cos(a) * 0.28);
      wire.rotation.set(Math.cos(a) * 0.35, 0, -Math.sin(a) * 0.35);
      cork.add(wire);
    }
    cork.position.y = CORK_Y;

    const rim = new THREE.PointLight(cfg.color, 14, 14, 1.5);
    rim.position.set(0, 4, -2.4);
    root.add(liquid, bubbles, glass, foil, label, cork, rim);

    const side = el('div', `mash-side ${team} hidden`);
    side.style.setProperty('--team', cfg.color);
    side.innerHTML = `
      <div class="ms-name">${cfg.emoji} ${esc(cfg.name.toUpperCase())}</div>
      <div class="ms-who"></div>
      <div class="ms-meter"><div class="ms-fill"></div><div class="ms-pct">0%</div></div>
      <div class="ms-hint">Hamr løs på <span class="btn-dot" style="--c:${BTN_COLORS.A}">${esc(this.show.input.label(team, 'A'))}</span></div>
      <div class="ms-msg"></div>`;
    this.ui.appendChild(side);

    return {
      team,
      x0,
      root,
      glassMat,
      cork,
      bubbles,
      bubbleSpeed,
      presses: 0,
      p: 0,
      shown: 0,
      kick: 0,
      popped: false,
      corkVel: null,
      corkSpin: new THREE.Vector3(),
      burst: false,
      foam: 0,
      falseStart: false,
      side,
      fill: side.querySelector('.ms-fill')!,
      pct: side.querySelector('.ms-pct')!,
      msg: side.querySelector('.ms-msg')!,
    };
  }

  private bottle(team: TeamId): Bottle {
    return this.bottles.find((b) => b.team === team)!;
  }

  private showSides(): void {
    for (const b of this.bottles) {
      b.side.querySelector('.ms-who')!.innerHTML = `🎮 ${esc(this.show.state.holderName(b.team))}`;
      b.side.classList.remove('hidden');
    }
  }

  private showBanner(team: TeamId): void {
    const cfg = CONFIG.teams[team];
    this.banner.style.setProperty('--team', cfg.color);
    this.banner.innerHTML = `🍾 ${cfg.emoji} ${esc(cfg.name.toUpperCase())} POPPEDE FØRST! <b>+${CONFIG.games.mashPoints}</b>`;
    this.banner.classList.remove('hidden');
  }

  private async intro(): Promise<void> {
    const title = this.html(
      'g-title',
      `<div class="pop-in">CHAMPAGNE-PROPPEN 🍾</div><div class="pop-in sub" style="animation-delay:.3s">Hamr løs – og få proppen til at flyve!</div>`,
    );
    this.show.audio.play('fanfare');
    await this.rig.path([[0, 14, 30], MASH_CAM], MASH_TARGET, 3.2, ease.inOutCubic);
    await this.say(LINES.mashIntro1);
    title.remove();
    this.showSides();
    await this.say(LINES.mashIntro2);
    this.show.kurt.hide();
    this.phase = 'ready';
    await countdown(this, this.show, ['3', '2', '1', 'NU! 🍾'], 0.8);
    this.phase = 'go';
    this.show.audio.setMusic('chiptune');
  }

  private press(b: Bottle): void {
    if (this.phase === 'ready') {
      if (b.falseStart) return;
      b.falseStart = true;
      b.kick = 1;
      b.msg.innerHTML = 'TYVSTART! ⛔';
      b.msg.classList.add('show', 'bad');
      window.setTimeout(() => b.msg.classList.remove('show', 'bad'), 1300);
      this.show.audio.play('error', { vol: 0.4 });
      if (!this.saidFalse) {
        this.saidFalse = true;
        void this.show.kurt.say(LINES.mashFalse, { bubble: false });
      }
      return;
    }
    if ((this.phase !== 'go' && this.phase !== 'won') || b.popped) return;
    b.presses++;
    b.p = Math.min(1, b.presses / CONFIG.fairness.mashTarget[b.team]);
    b.kick = 1;
    this.show.audio.play('pop', { vol: 0.22, pitch: 0.7 + b.p * 1.1 });
    this.show.input.rumble(b.team, 0.15 + b.p * 0.6, 0.15 + b.p * 0.5, 70);
    if (b.p >= 1) this.pop(b);
  }

  private pop(b: Bottle): void {
    b.popped = true;
    const first = this.winner === null;
    const cfg = CONFIG.teams[b.team];
    const neck = b.cork.getWorldPosition(new THREE.Vector3()).add(this.tmp.set(0, 0.4, 0));
    this.world.content.attach(b.cork);
    void this.tl.tween(0.5, (v) => b.cork.scale.setScalar(1 + v * 0.9));
    b.corkVel = new THREE.Vector3(rand(-0.6, 0.6) + (b.team === 'kids' ? -0.4 : 0.4), first ? 21 : 16, rand(-0.6, 0.2));
    b.corkSpin.set(rand(4, 9), rand(-3, 3), rand(4, 9));
    b.foam = 3.6;
    const a = this.show.audio;
    a.play('pop', { vol: 1 });
    a.play('boom', { vol: 0.35, pitch: 2.2 });
    this.world.fireworks.emit(neck, {
      count: 260,
      speed: 4,
      size: 0.12,
      colors: ['#ffffff', '#fff4c9', cfg.color],
      life: 1.2,
      grav: 0.8,
      dir: new THREE.Vector3(0, 6, 0),
    });
    this.show.input.rumble(b.team, 1, 1, 600);
    this.rig.shake(0.35);
    b.msg.innerHTML = 'POP! 🍾';
    b.msg.classList.add('show');
    if (first) {
      this.winner = b.team;
      this.phase = 'won';
      this.show.state.set('mash.result', b.team);
      void this.run(() => this.celebrate(b));
    }
  }

  private async celebrate(b: Bottle): Promise<void> {
    const cfg = CONFIG.teams[b.team];
    const k = this.show.kurt3d;
    k.setMood('wow', 3);
    k.eyeLook.set(b.team === 'kids' ? -0.6 : 0.6, 0.8);
    this.follow = b.cork.position;
    while (!b.burst) await this.wait(0.1);
    this.world.fireworks.launch({
      from: new THREE.Vector3(0, 0, -250),
      to: new THREE.Vector3(0, 70, -290),
      text: 'SKÅL!',
      hold: 3,
      colors: [cfg.color, '#ffffff', '#ffd23f'],
    });
    this.world.autoFireworks = 1.2;
    this.show.state.addScore(b.team, CONFIG.games.mashPoints, 'Champagne-proppen');
    this.show.audio.play('fanfare');
    await this.wait(1.9);
    this.follow = null;
    void this.rig.to(MASH_CAM, MASH_TARGET, 2.4);
    this.showBanner(b.team);
    this.show.stage.fx.confetti(b.team === 'kids' ? 480 : 1440, 260, 200);
    this.show.audio.setMusic('groove');
    k.twirl();
    k.setMood('happy', 5);
    await this.wait(1.2);
    await this.say(b.team === 'kids' ? LINES.mashWinKids : LINES.mashWinAdults);
  }

  // ── per frame ──

  update(dt: number): void {
    if (this.stopArmed > 0) this.stopArmed -= dt;
    const fw = this.world.fireworks;
    let lead: Bottle | null = null;
    for (const b of this.bottles) {
      b.shown += (b.p - b.shown) * (1 - Math.exp(-dt * 12));
      b.kick = Math.max(0, b.kick - dt * 6);
      const p = b.shown;
      if (!b.popped) {
        const sh = p * p * 0.07 + b.kick * 0.035;
        b.root.position.x = b.x0 + rand(-1, 1) * sh;
        b.root.position.z = rand(-1, 1) * sh * 0.5;
        b.root.rotation.z = rand(-1, 1) * sh * 0.6;
        b.cork.position.y = CORK_Y + p * p * p * 0.3 + rand(0, 1) * p * p * 0.03;
        b.glassMat.emissiveIntensity = p * 0.45 * (0.6 + 0.4 * Math.sin(this.time * 20));
        if (p > 0.8 && Math.random() < dt * 30 * (p - 0.8)) {
          fw.emit(b.cork.getWorldPosition(this.tmp), { count: 6, speed: 1.2, size: 0.08, colors: ['#ffffff', '#fff4c9'], life: 0.6, grav: 0.8, dir: new THREE.Vector3(0, 1.5, 0) });
        }
      } else {
        b.root.position.x += (b.x0 - b.root.position.x) * 0.2;
        b.root.rotation.z *= 0.8;
        b.glassMat.emissiveIntensity *= Math.exp(-dt * 2);
      }
      if (!lead || b.p > lead.p) lead = b;

      // bubbles
      const pos = b.bubbles.geometry.attributes.position as THREE.BufferAttribute;
      const sp = 0.35 + p * 4.5;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) + b.bubbleSpeed[i] * sp * dt;
        if (y > 2.9) y = 0.25;
        pos.setY(i, y);
      }
      pos.needsUpdate = true;

      // the flying cork
      if (b.corkVel) {
        b.corkVel.y -= 9.8 * dt;
        b.cork.position.addScaledVector(b.corkVel, dt);
        b.cork.rotation.x += b.corkSpin.x * dt;
        b.cork.rotation.y += b.corkSpin.y * dt;
        b.cork.rotation.z += b.corkSpin.z * dt;
        fw.emit(b.cork.position, { count: 9, speed: 0.8, size: 0.2, colors: ['#ffd23f', '#ffffff', CONFIG.teams[b.team].color], life: 1.1, grav: 0.1, drag: 2, sparkle: true });
        if (b.corkVel.y < 0) {
          b.burst = true;
          b.corkVel = null;
          b.cork.visible = false;
          fw.emit(b.cork.position, {
            count: b.team === this.winner ? 900 : 500,
            speed: b.team === this.winner ? 11 : 8,
            size: 0.16,
            colors: [CONFIG.teams[b.team].color, '#ffffff', '#ffd23f'],
            life: 1.8,
            grav: 0.3,
            sparkle: true,
          });
          this.show.audio.play('boom', { vol: 0.7 });
          this.show.audio.play('crackle', { vol: 0.5, delay: 0.3 });
        }
      }
      // foam fountain
      if (b.foam > 0) {
        b.foam -= dt;
        const neck = this.tmp.set(b.root.position.x, TABLE_Y + 5.3, 0);
        fw.emit(neck, {
          count: 12,
          speed: 2.2,
          size: 0.13,
          colors: ['#ffffff', '#fff4c9', '#ffe08a'],
          life: 1.3,
          grav: 1,
          drag: 0.6,
          dir: new THREE.Vector3(rand(-0.6, 0.6), 6 + b.foam * 2, rand(-0.4, 0.6)),
        });
      }

      // meter
      b.fill.style.height = `${(p * 100).toFixed(1)}%`;
      b.pct.textContent = `${Math.round(b.p * 100)}%`;
      b.side.classList.toggle('hot', !b.popped && p > 0.75);
    }

    const k = this.show.kurt3d;
    if (this.phase === 'go' && lead && lead.p > 0) k.eyeLook.x += ((lead.team === 'kids' ? -0.7 : 0.7) - k.eyeLook.x) * (1 - Math.exp(-dt * 4));

    if (this.follow) {
      const c = this.follow;
      const kk = 1 - Math.exp(-dt * 5);
      this.rig.target.lerp(c, kk);
      this.rig.pos.lerp(this.tmp.set(c.x * 0.3, Math.max(MASH_CAM[1], c.y - 1.5), MASH_CAM[2] + 2), kk);
    }
    this.rig.update(dt);
  }

  onPad(e: PadEvent): void {
    if (!e.team || e.btn !== 'A') return;
    this.press(this.bottle(e.team));
  }

  next(): boolean {
    switch (this.phase) {
      case 'intro':
        this.skipLine();
        return true;
      case 'ready':
        return true;
      case 'go':
        // aborting the game needs two presses (no points then)
        if (this.stopArmed > 0) {
          this.phase = 'outro';
          void this.run(() => this.say(LINES.mashOutro));
          return true;
        }
        this.stopArmed = 2;
        this.show.hud.toast('Tryk igen for at afbryde spillet', 2000);
        return true;
      case 'won':
        if (this.skipLine()) return true;
        this.phase = 'outro';
        this.follow = null;
        void this.run(() => this.say(LINES.mashOutro));
        return true;
      case 'outro':
        return this.skipLine();
    }
  }

  exit(): void {
    this.show.stage.fx.clear();
  }
}
