import '../styles/act5.css';
import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CONFIG, type TeamId } from '../config.ts';
import { CREDITS, LINES } from '../content/lines.ts';
import { DEFAULT_INTENSITY } from '../engine/audio.ts';
import { Scene } from '../engine/scene.ts';
import { CamRig } from '../engine/camrig.ts';
import { TEAM_IDS } from '../engine/state.ts';
import type { BurstShape } from '../engine/fireworks.ts';
import { FONT_FUN, canvasTexture } from '../engine/textures.ts';
import { clamp, el, esc, ease, formatPoints, lerp, pick, rand } from '../engine/util.ts';

const DOWN = new THREE.Vector3(0, -1, 0);

// ═══════════════════════════════════════════════════════════════════════════
//  Shared bits: shiny reflections, light beams, the trophy
// ═══════════════════════════════════════════════════════════════════════════

/** Reflections for shiny gold: a small photo studio, blurred by PMREM. */
function studioEnv(renderer: THREE.WebGLRenderer): THREE.WebGLRenderTarget {
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  const rt = pmrem.fromScene(room, 0.04);
  room.dispose();
  pmrem.dispose();
  return rt;
}

const BEAM_VERT = /* glsl */ `
  varying float vK;
  varying float vFace;
  void main() {
    vK = uv.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFace = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;
const BEAM_FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vK;
  varying float vFace;
  void main() {
    float a = uOpacity * pow(vFace, 1.5) * (0.25 + 0.75 * vK);
    gl_FragColor = vec4(uColor, a);
  }
`;

/** A visible cone of light (a fake volumetric spotlight beam). */
class Beam {
  readonly mesh: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>;

  constructor(color: THREE.ColorRepresentation, radius: number) {
    const geo = new THREE.ConeGeometry(radius, 1, 40, 1, true);
    geo.translate(0, -0.5, 0); // apex at the origin, opening downwards
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: BEAM_VERT,
        fragmentShader: BEAM_FRAG,
        uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  get opacity(): number {
    return this.mesh.material.uniforms.uOpacity.value as number;
  }
  set opacity(v: number) {
    this.mesh.material.uniforms.uOpacity.value = v;
    this.mesh.visible = v > 0.002;
  }

  aim(from: THREE.Vector3, to: THREE.Vector3): void {
    const d = to.clone().sub(from);
    this.mesh.position.copy(from);
    this.mesh.scale.y = d.length();
    this.mesh.quaternion.setFromUnitVectors(DOWN, d.normalize());
  }
}

/** Cross-section of the trophy's cup (x = radius). Counter-clockwise, so the normals point outwards. */
const CUP: [number, number][] = [
  [0, 1.58], [0.2, 1.6], [0.42, 1.72], [0.64, 1.96], [0.82, 2.32], [0.95, 2.76], [1.02, 3.16], [1.1, 3.3],
  [1.06, 3.36], [0.98, 3.3], [0.92, 2.9], [0.8, 2.48], [0.6, 2.1], [0.34, 1.86], [0, 1.78],
];
const STEM: [number, number][] = [
  [0, 0.6], [0.56, 0.6], [0.6, 0.66], [0.48, 0.74], [0.22, 0.86], [0.15, 1.04], [0.3, 1.14], [0.32, 1.2],
  [0.18, 1.3], [0.13, 1.48], [0.26, 1.58], [0, 1.6],
];
/** Height of the trophy including the star on top. */
const TROPHY_H = 4.5;

function plaqueTexture(team: TeamId): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 640;
  c.height = 190;
  const g = c.getContext('2d')!;
  const grad = g.createLinearGradient(0, 0, 0, 190);
  grad.addColorStop(0, '#fff3c0');
  grad.addColorStop(0.5, '#e9b84c');
  grad.addColorStop(1, '#b37d1e');
  g.fillStyle = grad;
  g.fillRect(0, 0, 640, 190);
  g.strokeStyle = '#6e4508';
  g.lineWidth = 8;
  g.strokeRect(12, 12, 616, 166);
  g.fillStyle = '#3b2200';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 70px ${FONT_FUN}`;
  g.fillText(CONFIG.teams[team].name.toUpperCase(), 320, 78);
  g.font = `600 36px ${FONT_FUN}`;
  g.fillText(`Nytårsquizzen ${CONFIG.year}`, 320, 140);
  return canvasTexture(c);
}

function starShape(outer: number, inner: number): THREE.Shape {
  const s = new THREE.Shape();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 ? inner : outer;
    const a = (i / 10) * Math.PI * 2;
    const x = Math.sin(a) * r;
    const y = Math.cos(a) * r;
    if (i === 0) s.moveTo(x, y);
    else s.lineTo(x, y);
  }
  s.closePath();
  return s;
}

/** The winners' trophy: a gold cup on a plinth with the team's name on a plaque. Foot at y = 0. */
class Trophy {
  readonly root = new THREE.Group();
  readonly star: THREE.Mesh;

  constructor(env: THREE.Texture, team: TeamId) {
    const gold = new THREE.MeshStandardMaterial({
      color: '#ffc94d',
      metalness: 1,
      roughness: 0.2,
      envMap: env,
      envMapIntensity: 1.5,
      emissive: '#7a4c00',
      emissiveIntensity: 0.3,
    });
    const v2 = (p: [number, number][]) => p.map(([x, y]) => new THREE.Vector2(x, y));
    this.root.add(new THREE.Mesh(new THREE.LatheGeometry(v2(CUP), 56), gold));
    this.root.add(new THREE.Mesh(new THREE.LatheGeometry(v2(STEM), 40), gold));

    // handles: two loops on the sides of the cup
    const arc = Math.PI * 1.15;
    for (const turn of [0, Math.PI]) {
      const pivot = new THREE.Group();
      const h = new THREE.Mesh(new THREE.TorusGeometry(0.44, 0.075, 10, 28, arc), gold);
      h.rotation.z = -arc / 2;
      h.position.set(0.96, 2.66, 0);
      pivot.add(h);
      pivot.rotation.y = turn;
      this.root.add(pivot);
    }

    // plinth with a gold band and a plaque
    const lacquer = new THREE.MeshStandardMaterial({ color: '#24124d', roughness: 0.3, metalness: 0.3, envMap: env, envMapIntensity: 0.8 });
    const plinth = new THREE.Mesh(new THREE.CylinderGeometry(1, 1, 0.5, 48), lacquer);
    plinth.position.y = 0.25;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.74, 0.8, 0.12, 48), gold);
    band.position.y = 0.56;
    const tex = plaqueTexture(team);
    const plaque = new THREE.Mesh(
      new THREE.CylinderGeometry(1.012, 1.012, 0.34, 24, 1, true, -0.62, 1.24),
      new THREE.MeshStandardMaterial({ map: tex, metalness: 0.5, roughness: 0.35, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.3 }),
    );
    plaque.position.y = 0.25;
    this.root.add(plinth, band, plaque);

    // a star floating above the cup
    const starGeo = new THREE.ExtrudeGeometry(starShape(0.42, 0.18), { depth: 0.1, bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.03, bevelSegments: 2 });
    starGeo.center();
    this.star = new THREE.Mesh(
      starGeo,
      new THREE.MeshStandardMaterial({ color: '#fff0a0', metalness: 0.8, roughness: 0.25, envMap: env, emissive: '#ffcc33', emissiveIntensity: 1.4 }),
    );
    this.star.position.y = 4.0;
    this.root.add(this.star);

    const glow = new THREE.PointLight('#ffd27a', 5, 9, 1.2);
    glow.position.set(0, 2.6, 1.6);
    this.root.add(glow);
  }

  update(dt: number, time: number): void {
    this.root.rotation.y += dt * 0.5;
    this.star.rotation.y = time * 2.2;
    this.star.position.y = 4.0 + Math.sin(time * 2.4) * 0.08;
  }
}

/** Big text in the middle of the screen. */
function title(parent: HTMLElement, cls: string, html: string): HTMLElement {
  const t = el('div', cls, html);
  parent.appendChild(t);
  return t;
}

// ═══════════════════════════════════════════════════════════════════════════
//  FINALEN – the scores rain down as stacks of blocks. Then a spotlight
//  sweeps back and forth, stops, and a gold trophy comes down from the sky.
// ═══════════════════════════════════════════════════════════════════════════

const COL_X: Record<TeamId, number> = { kids: -4.2, adults: 4.2 };
/** Top of the team pads the columns stand on. */
const PAD_Y = 0.72;
const BLOCK_W = 2.2;
/** The tallest column is about this high (blocks get flatter when there are many). */
const MAX_COL_H = 10;
/** Brightness of the stage spotlights. */
const SPOT_I = 24;
/** Pause after each block, by how many blocks are left until the next column stops. */
const PACE = [1.15, 0.8, 0.58, 0.44, 0.33, 0.25];

interface Column {
  team: TeamId;
  x: number;
  score: number;
  /** Points in each block – the last one may be a partial block. */
  parts: number[];
  top: number;
  /** Extra height for the label once the trophy stands on the column. */
  lift: number;
  liftShown: number;
  shown: number;
  disp: number;
  text: string;
  mats: THREE.MeshStandardMaterial[];
  label: HTMLElement;
  num: HTMLElement;
  spot: THREE.SpotLight;
  beam: Beam;
}

export class FinaleScene extends Scene {
  level = 5;
  mode = 'world' as const;
  showScores = false;
  private rig!: CamRig;
  private envRT!: THREE.WebGLRenderTarget;
  private cols: Column[] = [];
  private ui!: HTMLElement;
  private legend!: HTMLElement;
  private bulbs!: THREE.InstancedMesh;
  private bulbOn = new THREE.Color(3, 2.3, 1.1);
  private bulbOff = new THREE.Color(0.35, 0.22, 0.12);
  private reveal!: { spot: THREE.SpotLight; beam: Beam; x: number; wide: number };
  private trophies: Trophy[] = [];
  private winners: readonly TeamId[] = TEAM_IDS;
  private unit = 100;
  private blockH = 0.6;
  private framing = false;
  private revealed = false;
  private focus = 4.5;
  private dist = 19;
  private tmp = new THREE.Vector3();

  enter(): void {
    const st = this.show.stage;
    st.warmUp();
    const w = this.world;
    w.autoFireworks = 0.1;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set([0, 64, 95], [0, 4, 0]);
    this.rig.sway = 0.12;
    this.show.kurt.setLook('none');
    this.envRT = studioEnv(st.renderer);

    // who has how many points (the finale only shows them – nothing is awarded here)
    const scores = TEAM_IDS.map((t) => this.show.state.teams[t].score);
    const max = Math.max(1, ...scores);
    this.unit = max <= 4000 ? 100 : max <= 8000 ? 200 : 500;
    this.blockH = clamp(MAX_COL_H / (max / this.unit), 0.3, 0.85);
    const leader = this.show.state.leader();
    this.winners = leader ? [leader] : TEAM_IDS;

    this.ui = this.html('fin');
    this.legend = title(this.ui, 'fin-legend hidden', `<i></i> 1 klods = ${this.unit} point`);
    this.buildStage();
    for (const team of TEAM_IDS) this.cols.push(this.buildColumn(team));

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(0, 1.2, 2);

    void this.run(() => this.script());
  }

  exit(): void {
    this.envRT.dispose();
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }

  private col(team: TeamId): Column {
    return this.cols.find((c) => c.team === team)!;
  }

  // ── building ──

  private buildStage(): void {
    const env = this.envRT.texture;
    const disc = new THREE.Mesh(
      new THREE.CylinderGeometry(10, 10.6, 0.6, 72),
      new THREE.MeshStandardMaterial({ color: '#150d40', roughness: 0.3, metalness: 0.5, envMap: env, envMapIntensity: 0.18 }),
    );
    disc.position.y = 0.3;
    const rim = new THREE.Mesh(new THREE.TorusGeometry(10.02, 0.09, 8, 160), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 1.7, 0.7) }));
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 0.6;
    this.add3D(disc);
    this.add3D(rim);

    // marquee bulbs around the edge (they chase each other in update())
    const n = 64;
    this.bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.13, 10, 8), new THREE.MeshBasicMaterial({ color: '#ffffff' }), n);
    const m = new THREE.Matrix4();
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      m.makeTranslation(Math.sin(a) * 10.4, 0.32, Math.cos(a) * 10.4);
      this.bulbs.setMatrixAt(i, m);
      this.bulbs.setColorAt(i, this.bulbOff);
    }
    this.add3D(this.bulbs);

    const fill = new THREE.PointLight('#8f7bff', 6, 50, 1.2);
    fill.position.set(0, 6, 14);
    this.add3D(fill);

    // the gold spotlight that sweeps back and forth before the winner is revealed
    const spot = new THREE.SpotLight('#ffe2a0', 0, 70, 0.3, 0.45, 1.2);
    spot.position.set(0, 24, 4);
    this.add3D(spot);
    this.add3D(spot.target);
    const beam = new Beam('#ffd98a', 2.6);
    this.add3D(beam.mesh);
    this.reveal = { spot, beam, x: 0, wide: 1 };
  }

  private buildColumn(team: TeamId): Column {
    const cfg = CONFIG.teams[team];
    const x = COL_X[team];
    const env = this.envRT.texture;
    const base = new THREE.Color(cfg.color);
    const mats = [base, base.clone().lerp(new THREE.Color('#ffffff'), 0.28)].map(
      (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.38, metalness: 0.1, envMap: env, envMapIntensity: 0.25, emissive: c, emissiveIntensity: 0.1 }),
    );

    // a glowing pad for the column to stand on
    const pad = new THREE.Mesh(
      new THREE.CylinderGeometry(1.75, 1.85, 0.12, 48),
      new THREE.MeshStandardMaterial({ color: '#160d3a', roughness: 0.4, emissive: base, emissiveIntensity: 0.35 }),
    );
    pad.position.set(x, 0.66, 0);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(1.86, 0.06, 8, 80), new THREE.MeshBasicMaterial({ color: base.clone().multiplyScalar(2.2) }));
    ring.rotation.x = Math.PI / 2;
    ring.position.set(x, 0.7, 0);
    this.add3D(pad);
    this.add3D(ring);

    const tint = base.clone().lerp(new THREE.Color('#ffffff'), 0.55);
    const spot = new THREE.SpotLight(tint, 0, 60, 0.3, 0.5, 1.2);
    spot.position.set(x * 1.6, 22, 7);
    spot.target.position.set(x, 0, 0);
    this.add3D(spot);
    this.add3D(spot.target);
    const beam = new Beam(tint, 2.4);
    beam.aim(spot.position, new THREE.Vector3(x, 0.6, 0));
    this.add3D(beam.mesh);

    const label = el('div', `fin-label ${team} hidden`);
    label.style.setProperty('--team', cfg.color);
    label.innerHTML = `<div class="fin-name">${cfg.emoji} ${esc(cfg.name.toUpperCase())}</div><div class="fin-num">0</div>`;
    this.ui.appendChild(label);

    const score = this.show.state.teams[team].score;
    const parts: number[] = [];
    for (let p = score; p > 0; p -= this.unit) parts.push(Math.min(this.unit, p));
    return {
      team, x, score, parts, top: PAD_Y, lift: 0, liftShown: 0, shown: 0, disp: 0, text: '0',
      mats, label, num: label.querySelector('.fin-num')!, spot, beam,
    };
  }

  // ── the show ──

  private async script(): Promise<void> {
    const a = this.show.audio;
    a.setMusic(null);
    a.play('whoosh', { vol: 0.7, pitch: 0.6 });
    const head = title(this.ui, 'g-title fin-title hidden', `FINALEN 🏆<div class="sub">Hvem vinder Nytårsquizzen ${CONFIG.year}?</div>`);
    await this.rig.path([[26, 30, 60], [10, 11, 30]], [0, 4.2, 0], 4.6);
    await this.rig.to([0, 7, 21], [0, 4.6, 0], 1.4);

    // lights on – one spotlight at a time
    for (const c of this.cols) {
      a.play('thud', { vol: 0.9, pitch: 0.55 });
      void this.tl.tween(0.25, (v) => {
        c.spot.intensity = v * SPOT_I;
        c.beam.opacity = v * 0.12;
      });
      await this.wait(0.5);
    }
    head.classList.remove('hidden');
    a.play('tada');
    await this.wait(0.4);
    await this.say(LINES.finale1);
    head.classList.add('hidden');
    for (const c of this.cols) c.label.classList.remove('hidden');
    this.legend.classList.remove('hidden');
    const k = this.show.kurt3d;
    await this.say(LINES.finale2);
    this.show.kurt.hide();
    const k0 = k.root.position.clone();
    void this.tl.tween(1.2, (v) => k.root.position.lerpVectors(k0, this.tmp.set(0, 1.4, -2.6), v), ease.inOutCubic);
    a.play('drumroll');
    await this.wait(2.3);
    a.setMusic('tension');
    a.setIntensity(0.25, 0);
    this.framing = true;
    await this.countUp();
    a.setMusic(null);
    k.setMood('wow', 4);
    await this.wait(0.9);
    await this.sweep();
    await this.crown();
  }

  /** Drop all blocks. Both columns grow at the same pace and slow down near the end. */
  private async countUp(): Promise<void> {
    const lens = this.cols.map((c) => c.parts.length);
    const n = Math.max(0, ...lens);
    for (let i = 0; i < n; i++) {
      for (const c of this.cols) if (i < c.parts.length) this.dropBlock(c, i);
      // the music builds with the towers
      this.show.audio.setIntensity(0.25 + (0.75 * (i + 1)) / n, 0.5);
      let left = Infinity;
      for (const L of lens) if (i < L) left = Math.min(left, L - 1 - i);
      await this.wait(left >= PACE.length ? 0.16 : PACE[left]);
    }
    await this.wait(0.4);
    for (const c of this.cols) c.shown = c.score;
  }

  private dropBlock(c: Column, i: number): void {
    const pts = c.parts[i];
    const h = this.blockH * (pts / this.unit);
    const gap = Math.min(0.05, h * 0.15);
    const bh = Math.max(0.04, h - gap);
    const geo = new RoundedBoxGeometry(BLOCK_W, bh, BLOCK_W, 2, Math.min(0.12, bh * 0.45));
    const block = new THREE.Mesh(geo, c.mats[i % 2]);
    const bottom = PAD_Y + i * this.blockH;
    const rest = bottom + h / 2;
    const from = rest + 12;
    const spin = rand(-0.7, 0.7);
    block.position.set(c.x, from, 0);
    this.add3D(block);
    let landed = false;
    void this.tl.tween(
      0.55,
      (v) => {
        block.position.y = lerp(from, rest, v);
        block.rotation.y = spin * Math.max(0, 1 - v);
        if (!landed && v >= 0.96) {
          landed = true;
          this.land(c, i, bottom + h);
        }
      },
      ease.outBounce,
    );
  }

  private land(c: Column, i: number, top: number): void {
    c.shown += c.parts[i];
    c.top = Math.max(c.top, top);
    const pitch = (c.team === 'kids' ? 1.05 : 0.95) * (0.8 + Math.min(0.8, i * 0.022));
    this.show.audio.play('coin', { vol: 0.35, pitch });
    this.world.fireworks.emit(this.tmp.set(c.x, top, 0), {
      count: 24,
      speed: 2.6,
      size: 0.07,
      colors: [CONFIG.teams[c.team].color, '#ffffff'],
      life: 0.5,
      grav: 0.3,
    });
    c.num.classList.remove('bump');
    void c.num.offsetWidth;
    c.num.classList.add('bump');
  }

  /** The gold spotlight swings between the columns, faster and faster … then stops. */
  private async sweep(): Promise<void> {
    const a = this.show.audio;
    const r = this.reveal;
    a.play('drumroll');
    const K = COL_X.kids;
    const A = COL_X.adults;
    const end = this.winners.length === 1 ? COL_X[this.winners[0]] : 0;
    const xs = this.winners.length === 1 ? [-end, end, -end, end, -end, end] : [K, A, K, A, K, 0];
    r.x = xs[0] < 0 ? A : K;
    void this.tl.tween(0.3, (v) => {
      r.spot.intensity = v * SPOT_I * 1.3;
      r.beam.opacity = v * 0.2;
    });
    const durs = [0.22, 0.25, 0.29, 0.34, 0.4, 0.5];
    for (let i = 0; i < xs.length; i++) {
      const x0 = r.x;
      const x1 = xs[i];
      await this.tl.tween(durs[i], (v) => (r.x = lerp(x0, x1, v)), ease.inOutSine);
    }
    if (this.winners.length > 1) await this.tl.tween(0.4, (v) => (r.wide = 1 + v * 1.9), ease.outBack);
  }

  /** The trophy comes down, fireworks, confetti and Kurt goes wild. */
  private async crown(): Promise<void> {
    const a = this.show.audio;
    const fw = this.world.fireworks;
    const tie = this.winners.length > 1;
    this.revealed = true;
    this.legend.classList.add('hidden');
    for (const c of this.cols) {
      const win = this.winners.includes(c.team);
      c.label.classList.add(win ? 'win' : 'lose');
      if (win && !tie) c.label.classList.add('solo');
      if (win) c.label.querySelector('.fin-name')!.innerHTML = `🏆 ${esc(CONFIG.teams[c.team].name.toUpperCase())}${tie ? '' : ' VINDER!'}`;
      if (!win) {
        void this.tl.tween(0.8, (v) => {
          c.spot.intensity = SPOT_I * (1 - v * 0.7);
          c.beam.opacity = 0.12 * (1 - v);
        });
      }
    }
    a.play('whoosh', { vol: 0.6, pitch: 0.5 });
    for (const t of this.winners) this.dropTrophy(this.col(t));
    await this.wait(2.0);

    a.play('stamp', { vol: 0.8 });
    a.play('fanfare');
    a.setMusic('finale');
    a.setIntensity(1, 0);
    this.world.autoFireworks = 1.5;
    const winCol = tie ? null : this.col(this.winners[0]);
    const colors = tie ? ['#ff9f1c', '#3d8bff', '#ffd23f'] : [CONFIG.teams[this.winners[0]].color, '#ffd23f', '#ffffff'];
    for (const t of this.winners) {
      const c = this.col(t);
      const p = this.show.stage.project(this.tmp.set(c.x, c.top + 2, 0), this.world.camera);
      this.show.stage.fx.confetti(p.x, Math.max(120, p.y - 200), 220);
      this.show.input.rumble(t, 1, 1, 700);
      const top = new THREE.Vector3(c.x, c.top + TROPHY_H, 0);
      fw.emit(top, { count: 500, speed: 8, size: 0.1, colors: [CONFIG.teams[t].color, '#ffffff', '#ffd23f'], life: 1.8, grav: 0.4, sparkle: true });
      for (let i = 0; i < 8; i++) {
        window.setTimeout(() => {
          if (!this.alive) return;
          fw.launch({
            from: new THREE.Vector3(c.x + rand(-3, 3), 0, rand(-6, -3)),
            to: new THREE.Vector3(c.x + rand(-8, 8), top.y + rand(4, 10), rand(-9, -4)),
            colors: [CONFIG.teams[t].color, '#ffd23f', '#ffffff'],
            size: 0.4,
            flash: 0.05,
          });
        }, 200 + i * 330);
      }
    }

    const k = this.show.kurt3d;
    if (winCol) {
      const side = winCol.x < 0 ? -1 : 1;
      const from = k.root.position.clone();
      const to = new THREE.Vector3(winCol.x + side * 3.4, Math.max(1.6, winCol.top * 0.55), 1.8);
      void this.tl.tween(1.6, (v) => k.root.position.lerpVectors(from, to, v), ease.inOutCubic);
      k.eyeLook.set(-side * 0.6, 0.4);
    }
    k.twirl();
    k.setMood('happy', 8);
    await this.wait(1.4);
    await this.say(tie ? LINES.finaleTie : this.winners[0] === 'kids' ? LINES.finaleKids : LINES.finaleAdults);
    k.wave(3);

    // look up: TILLYKKE! written across the sky in fireworks – then back to the trophy
    this.framing = false;
    this.show.kurt.hide();
    for (const c of this.cols) c.label.classList.add('away');
    const p0 = this.rig.pos.clone();
    fw.launch({ from: new THREE.Vector3(0, 0, -240), to: new THREE.Vector3(0, 95, -300), text: 'TILLYKKE!', hold: 4, colors });
    await this.rig.to([p0.x, p0.y - 2, p0.z + 4], [0, 52, -150], 2.4);
    await this.wait(4.5);
    await this.rig.to([0, this.focus + 2, this.dist], [0, this.focus, 0], 2.6);
    for (const c of this.cols) c.label.classList.remove('away');
    this.framing = true;
  }

  private dropTrophy(c: Column): void {
    const t = new Trophy(this.envRT.texture, c.team);
    const rest = c.top;
    const from = rest + 18;
    t.root.position.set(c.x, from, 0);
    this.add3D(t.root);
    this.trophies.push(t);
    void this.tl.tween(
      2.0,
      (v) => {
        t.root.position.y = lerp(from, rest, v);
        t.root.rotation.y = (1 - v) * Math.PI * 5;
      },
      ease.outCubic,
    );
    c.lift = TROPHY_H + 0.2;
  }

  // ── per frame ──

  update(dt: number): void {
    // marquee bulbs chase each other around the stage
    const step = Math.floor(this.time * 9);
    for (let i = 0; i < this.bulbs.count; i++) this.bulbs.setColorAt(i, (i + step) % 4 === 0 ? this.bulbOn : this.bulbOff);
    this.bulbs.instanceColor!.needsUpdate = true;

    const r = this.reveal;
    r.spot.target.position.set(r.x, 0, 0);
    r.spot.angle = 0.3 * r.wide;
    r.beam.aim(r.spot.position, this.tmp.set(r.x, 0.6, 0));
    r.beam.mesh.scale.x = r.beam.mesh.scale.z = r.wide;

    for (const t of this.trophies) t.update(dt, this.time);
    this.frameCamera(dt);
    this.rig.update(dt);
    this.placeLabels(dt);
  }

  /** Keep the labels on top of the columns, and the foot of the columns, inside the picture. */
  private frameCamera(dt: number): void {
    if (!this.framing) return;
    let anchor = 4;
    for (const c of this.cols) anchor = Math.max(anchor, c.top + c.liftShown + 0.5);
    const tan = Math.tan(THREE.MathUtils.degToRad(this.world.camera.fov / 2));
    // highest/lowest allowed screen position (1080p frame) for the labels and for the columns' foot
    const a = ((540 - (this.revealed ? 330 : 270)) / 540) * tan;
    const b = ((870 - 540) / 540) * tan;
    const dist = Math.max(19, (anchor - PAD_Y) / (a + b));
    const focus = Math.max(4.5, anchor - a * dist);
    const k = 1 - Math.exp(-dt * 1.5);
    this.focus += (focus - this.focus) * k;
    this.dist += (dist - this.dist) * k;
    this.rig.pos.set(0, this.focus + 2, this.dist);
    this.rig.target.set(0, this.focus, 0);
  }

  private placeLabels(dt: number): void {
    const cam = this.world.camera;
    for (const c of this.cols) {
      c.liftShown += (c.lift - c.liftShown) * (1 - Math.exp(-dt * 2.5));
      const p = this.show.stage.project(this.tmp.set(c.x, c.top + c.liftShown + 0.5, 0), cam);
      c.label.style.transform = `translate(${p.x.toFixed(1)}px, ${p.y.toFixed(1)}px) translate(-50%, -100%)`;
      c.disp += (c.shown - c.disp) * (1 - Math.exp(-dt * 12));
      if (Math.abs(c.shown - c.disp) < 1) c.disp = c.shown;
      const txt = formatPoints(c.disp);
      if (txt !== c.text) {
        c.text = txt;
        c.num.textContent = txt;
      }
    }
  }

  next(): boolean {
    return this.skipLine();
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  RULLETEKSTER – movie-style end credits, very honest about the AI.
// ═══════════════════════════════════════════════════════════════════════════

/** Rolling speed in pixels per second. */
const ROLL_SPEED = 72;

export class CreditsScene extends Scene {
  level = 5;
  mode = 'world' as const;
  showScores = false;
  private rig!: CamRig;
  private roll!: HTMLElement;
  private end!: HTMLElement;
  private y = 1080;
  private stopY = -Infinity;
  private rolling = false;
  private fwTimer = 3;

  enter(): void {
    const st = this.show.stage;
    st.warmUp();
    const w = this.world;
    w.autoFireworks = 0.9;
    w.camera.fov = 55;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set([0, 5, 40], [0, 40, -220]);
    this.rig.sway = 0.4;
    this.show.kurt.setLook('none');

    const box = this.html('cr');
    const items = CREDITS.map((it) => {
      if (Array.isArray(it)) return `<div class="cr-row"><span>${esc(it[0])}</span><b>${esc(it[1])}</b></div>`;
      if (it === '') return '<div class="cr-gap"></div>';
      if (it.startsWith('# ')) return `<h2>${esc(it.slice(2))}</h2>`;
      return `<p>${esc(it)}</p>`;
    }).join('');
    this.roll = el('div', 'cr-roll', `${items}<div class="cr-gap"></div><div class="cr-end">GODT NYTÅR!<small>🎆 ${CONFIG.nextYear} 🎆</small></div>`);
    box.appendChild(this.roll);
    this.end = this.roll.querySelector('.cr-end')!;
    this.roll.style.transform = `translateY(${this.y}px)`;

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(7.5, 5.2, 24);
    k.root.rotation.y = -0.45;
    k.wave(4);

    this.show.audio.setMusic('lounge');
    void this.run(() => this.script());
  }

  private async script(): Promise<void> {
    await this.wait(0.8);
    await this.say(LINES.outro1);
    await this.say(LINES.outro2);
    this.show.kurt.hide();
    this.show.audio.setMusic('finale');
    this.show.audio.play('tada');
    this.world.fireworks.launch({
      from: new THREE.Vector3(0, 0, -150),
      to: new THREE.Vector3(0, 60, -170),
      text: 'TAK!',
      size: 1.5,
      hold: 4,
      colors: ['#ffd23f', '#ff4d8d', '#ffffff'],
    });
    const k = this.show.kurt3d;
    k.twirl();
    k.setMood('happy', 6);
    await this.wait(1.6);
    // Kurt floats out of the way, so the credits have the stage
    const from = k.root.position.clone();
    const to = new THREE.Vector3(13, 3.2, 20);
    void this.tl.tween(2.5, (v) => k.root.position.lerpVectors(from, to, v), ease.inOutCubic);
    this.stopY = 540 - (this.end.offsetTop + this.end.offsetHeight / 2);
    this.rolling = true;
  }

  update(dt: number): void {
    if (this.rolling && this.y > this.stopY) {
      this.y = Math.max(this.stopY, this.y - ROLL_SPEED * dt);
      this.roll.style.transform = `translateY(${this.y.toFixed(1)}px)`;
      if (this.y === this.stopY) {
        this.show.audio.play('tada');
        this.show.stage.fx.confetti(960, 300, 260);
        this.show.kurt3d.twirl();
      }
    }
    // now and then a shaped firework: hearts, smileys and Danish flags
    this.fwTimer -= dt;
    if (this.fwTimer <= 0) {
      this.fwTimer = rand(2.2, 4);
      this.world.fireworks.launch({
        from: new THREE.Vector3(rand(-120, 120), 0, rand(-300, -200)),
        to: new THREE.Vector3(rand(-150, 150), rand(70, 130), rand(-330, -240)),
        shape: pick<BurstShape>(['heart', 'smiley', 'flag', 'ring', 'palm']),
        size: rand(1.6, 2.4),
      });
    }
    this.rig.update(dt);
  }

  next(): boolean {
    return this.skipLine();
  }
}

// ═══════════════════════════════════════════════════════════════════════════
//  NEDTÆLLING TIL MIDNAT – a real-time countdown with a clock tower whose
//  hands follow the actual time. At midnight: bells, "2027" and fireworks.
// ═══════════════════════════════════════════════════════════════════════════

/** Set by the S key: restart the scene with midnight this many seconds away. */
let pendingSim: number | null = null;
const TOWER_POS = new THREE.Vector3(17, 0, -16);
/** Centre of the clock face (world space). */
const FACE = new THREE.Vector3(17, 34, -12.4);
const FAR_CAM: [number, number, number] = [0, 15, 36];
const FAR_TARGET: [number, number, number] = [0, 31, -16];

function brickTextures(): { map: THREE.CanvasTexture; glow: THREE.CanvasTexture } {
  const W = 256;
  const H = 512;
  const c = document.createElement('canvas');
  c.width = W;
  c.height = H;
  const g = c.getContext('2d')!;
  g.fillStyle = '#4a1c14';
  g.fillRect(0, 0, W, H);
  const bw = 32;
  const bh = 14;
  for (let row = 0, y = 0; y < H; row++, y += bh) {
    for (let x = row % 2 ? -bw / 2 : 0; x < W; x += bw) {
      g.fillStyle = `hsl(${rand(5, 14)}, ${rand(42, 58)}%, ${rand(24, 34)}%)`;
      g.fillRect(x + 1.5, y + 1.5, bw - 3, bh - 3);
    }
  }
  const gc = document.createElement('canvas');
  gc.width = W;
  gc.height = H;
  const gg = gc.getContext('2d')!;
  gg.fillStyle = '#000';
  gg.fillRect(0, 0, W, H);
  // two arched windows per tile; most of them are lit
  for (const wy of [60, 316]) {
    const lit = Math.random() < 0.75;
    for (const ctx of [g, gg]) {
      ctx.beginPath();
      ctx.moveTo(100, wy + 150);
      ctx.lineTo(100, wy + 28);
      ctx.arc(128, wy + 28, 28, Math.PI, 0);
      ctx.lineTo(156, wy + 150);
      ctx.closePath();
    }
    g.fillStyle = '#e2c89a';
    g.beginPath();
    g.rect(94, wy + 150, 68, 10);
    g.fill();
    g.fillStyle = '#20122a';
    g.beginPath();
    g.moveTo(100, wy + 150);
    g.lineTo(100, wy + 28);
    g.arc(128, wy + 28, 28, Math.PI, 0);
    g.lineTo(156, wy + 150);
    g.closePath();
    g.fill();
    if (lit) {
      gg.fillStyle = '#ffc56a';
      gg.fill();
      gg.fillStyle = '#000';
      gg.fillRect(126, wy, 4, 150);
      gg.fillRect(100, wy + 70, 56, 4);
    }
  }
  const map = canvasTexture(c);
  const glow = canvasTexture(gc);
  for (const t of [map, glow]) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  return { map, glow };
}

function clockFaceTexture(): THREE.CanvasTexture {
  const S = 1024;
  const C = S / 2;
  const c = document.createElement('canvas');
  c.width = c.height = S;
  const g = c.getContext('2d')!;
  const disc = (r: number, fill: string | CanvasGradient) => {
    g.beginPath();
    g.arc(C, C, r, 0, Math.PI * 2);
    g.fillStyle = fill;
    g.fill();
  };
  disc(512, '#d9a93c');
  disc(492, '#7a5410');
  disc(478, '#f2c85a');
  const face = g.createRadialGradient(C, C, 40, C, C, 470);
  face.addColorStop(0, '#fffaf0');
  face.addColorStop(1, '#f0dcae');
  disc(462, face);
  g.strokeStyle = '#1d1a3a';
  for (let i = 0; i < 60; i++) {
    const a = (i / 60) * Math.PI * 2;
    const big = i % 5 === 0;
    const r0 = 446;
    const r1 = big ? 396 : 422;
    g.lineWidth = big ? 12 : 4;
    g.beginPath();
    g.moveTo(C + Math.sin(a) * r0, C - Math.cos(a) * r0);
    g.lineTo(C + Math.sin(a) * r1, C - Math.cos(a) * r1);
    g.stroke();
  }
  const roman = ['XII', 'I', 'II', 'III', 'IIII', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
  g.fillStyle = '#1d1a3a';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `700 82px Georgia, "Times New Roman", serif`;
  roman.forEach((txt, i) => {
    const a = (i / 12) * Math.PI * 2;
    g.fillText(txt, C + Math.sin(a) * 322, C - Math.cos(a) * 322 + 4);
  });
  g.font = `600 40px ${FONT_FUN}`;
  g.fillStyle = '#a33a2a';
  g.fillText('KURT-UR', C, C + 170);
  g.font = `500 26px ${FONT_FUN}`;
  g.fillText('100 % AI-tid', C, C + 212);
  return canvasTexture(c);
}

/** A clock hand pointing up (+y) from its pivot. */
function hand(width: number, length: number, tail: number, color: THREE.ColorRepresentation): THREE.Mesh {
  const geo = new THREE.BoxGeometry(width, length + tail, 0.06);
  geo.translate(0, (length - tail) / 2, 0);
  return new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ color }));
}

type MidnightPhase = 'count' | 'final' | 'party';

export class MidnightScene extends Scene {
  level = 5;
  mode = 'world' as const;
  showScores = false;
  private rig!: CamRig;
  private target = 0;
  private simulated = false;
  private phase: MidnightPhase = 'count';
  private lastSec = -1;
  private saidLast = false;
  /** How wild the music is: it builds towards midnight. */
  private musicLv = -1;
  private hands!: { h: THREE.Object3D; m: THREE.Object3D; s: THREE.Object3D };
  private panel!: HTMLElement;
  private timeEl!: HTMLElement;
  private nowEl!: HTMLElement;
  private hintEl!: HTMLElement;
  private bigEl!: HTMLElement;
  private ui!: HTMLElement;
  private partyTimer = 0;
  private partyN = 0;

  exit(): void {
    this.show.audio.setIntensity(DEFAULT_INTENSITY, 0);
  }

  enter(): void {
    const st = this.show.stage;
    st.warmUp();
    const w = this.world;
    w.autoFireworks = 0.25;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set(FAR_CAM, FAR_TARGET);
    this.rig.sway = 0.15;
    this.show.kurt.setLook('none');
    this.buildTower();

    const ui = (this.ui = this.html('mn'));
    this.panel = el(
      'div',
      'mn-panel',
      `<div class="mn-title">Nedtælling til ${CONFIG.nextYear}</div><div class="mn-time"></div><div class="mn-now"></div><div class="mn-hint hidden">🪑 Find en stol · 🥂 Find glasset</div>`,
    );
    ui.appendChild(this.panel);
    this.timeEl = this.panel.querySelector('.mn-time')!;
    this.nowEl = this.panel.querySelector('.mn-now')!;
    this.hintEl = this.panel.querySelector('.mn-hint')!;
    this.bigEl = el('div', 'mn-big');
    ui.appendChild(this.bigEl);

    // when is midnight? (?midnight=SECONDS or the S key fake it for rehearsals)
    const param = new URLSearchParams(location.search).get('midnight');
    const sim = pendingSim ?? (param !== null ? Number(param) : NaN);
    pendingSim = null;
    const now = new Date();
    if (Number.isFinite(sim)) {
      this.target = Date.now() + sim * 1000;
      this.simulated = true;
      ui.appendChild(el('div', 'mn-sim', `PRØVE: midnat om ${Math.round(sim)} sek.`));
    } else {
      const t = new Date(now);
      t.setHours(24, 0, 0, 0);
      this.target = t.getTime();
    }

    const k = this.show.kurt3d;
    k.reset();
    k.root.visible = true;
    k.root.position.set(2.5, 16.5, 17);
    k.root.rotation.y = -0.3;
    k.eyeLook.set(0.5, 0.5);

    if (!this.simulated && now.getHours() === 0) {
      // the show ran late – it is already the new year!
      this.target = Date.now();
      this.show.hud.toast('Det ER allerede nytår! 🎉', 3000);
      void this.run(() => this.celebrate());
      return;
    }
    this.show.audio.setMusic('lounge');
    this.tick();
    // (a short rehearsal countdown skips the intro line, so it can't collide with the ten-second line)
    if (this.left > 30_000) void this.run(() => this.say(LINES.midnight1, { hold: 2, stay: false }));
  }

  private buildTower(): void {
    const g = new THREE.Group();
    g.position.copy(TOWER_POS);
    this.add3D(g);
    const { map, glow } = brickTextures();
    const brick = (rx: number, ry: number) => {
      const m = map.clone();
      const e = glow.clone();
      m.repeat.set(rx, ry);
      e.repeat.set(rx, ry);
      m.needsUpdate = e.needsUpdate = true;
      return new THREE.MeshStandardMaterial({ map: m, roughness: 0.9, emissive: '#ffffff', emissiveMap: e, emissiveIntensity: 1.1 });
    };
    const stone = new THREE.MeshStandardMaterial({ color: '#d9c9a3', roughness: 0.8 });
    const copper = new THREE.MeshStandardMaterial({ color: '#4fae8f', roughness: 0.55, metalness: 0.35, emissive: '#0f3d30', emissiveIntensity: 0.6 });
    const goldM = new THREE.MeshStandardMaterial({ color: '#ffcf5a', metalness: 0.9, roughness: 0.3, emissive: '#7a5200', emissiveIntensity: 0.8 });

    const shaft = new THREE.Mesh(new THREE.BoxGeometry(6, 30, 6), brick(1, 3));
    shaft.position.y = 15;
    const clockBox = new THREE.Mesh(new THREE.BoxGeometry(7, 8, 7), brick(1.1, 0.8));
    clockBox.position.y = 34;
    g.add(shaft, clockBox);
    for (const [y, s] of [[0.3, 7], [30, 7.6], [38.2, 7.8]] as const) {
      const slab = new THREE.Mesh(new THREE.BoxGeometry(s, 0.6, s), stone);
      slab.position.y = y;
      g.add(slab);
    }
    // little copper turrets on the corners and a tall copper spire
    for (const [x, z] of [[-3.5, -3.5], [3.5, -3.5], [-3.5, 3.5], [3.5, 3.5]]) {
      const t = new THREE.Mesh(new THREE.ConeGeometry(0.62, 3.4, 8), copper);
      t.position.set(x, 40.2, z);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.16, 10, 8), goldM);
      ball.position.set(x, 42, z);
      g.add(t, ball);
    }
    const spire = new THREE.Mesh(new THREE.ConeGeometry(4.9, 16, 4), copper);
    spire.rotation.y = Math.PI / 4;
    spire.position.y = 38.5 + 8;
    const spike = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 3, 8), goldM);
    spike.position.y = 55.6;
    const knob = new THREE.Mesh(new THREE.SphereGeometry(0.42, 16, 12), goldM);
    knob.position.y = 54.6;
    g.add(spire, spike, knob);

    // the clock face, glowing, with real-time hands
    const faceMesh = new THREE.Mesh(
      new THREE.CircleGeometry(2.75, 64),
      new THREE.MeshBasicMaterial({ map: clockFaceTexture(), color: new THREE.Color(0.78, 0.76, 0.72) }),
    );
    const facePos = FACE.clone().sub(TOWER_POS);
    faceMesh.position.copy(facePos);
    g.add(faceMesh);
    const pivot = new THREE.Group();
    pivot.position.copy(facePos).add(new THREE.Vector3(0, 0, 0.05));
    const h = hand(0.24, 1.45, 0.3, '#1a1838');
    const m = hand(0.15, 2.15, 0.35, '#1a1838');
    const s = hand(0.05, 2.3, 0.5, '#c8102e');
    h.position.z = 0.01;
    m.position.z = 0.04;
    s.position.z = 0.07;
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.14, 0.1, 16), new THREE.MeshBasicMaterial({ color: '#c9a03a' }));
    cap.rotation.x = Math.PI / 2;
    cap.position.z = 0.1;
    pivot.add(h, m, s, cap);
    g.add(pivot);
    this.hands = { h, m, s };

    // floodlights from the ground and a warm glow around the clock
    for (const side of [-1, 1]) {
      const fl = new THREE.SpotLight('#ffb070', 160, 80, 0.42, 0.6, 1.2);
      fl.position.set(TOWER_POS.x + side * 9, 0.5, TOWER_POS.z + 14);
      fl.target.position.set(TOWER_POS.x, 24, TOWER_POS.z);
      this.add3D(fl);
      this.add3D(fl.target);
    }
    const clockGlow = new THREE.PointLight('#ffe2a8', 10, 14, 1.2);
    clockGlow.position.copy(FACE).add(new THREE.Vector3(0, 0, 3));
    this.add3D(clockGlow);
  }

  /** Milliseconds left until midnight (negative after). */
  private get left(): number {
    return this.target - Date.now();
  }

  /** The time the clock shows: the real time, or the pretend time in rehearsal mode. */
  private clockTime(): Date {
    if (!this.simulated) return new Date();
    const mid = new Date();
    mid.setHours(24, 0, 0, 0);
    return new Date(mid.getTime() - this.left);
  }

  /** Once per second: update the numbers, tick, and say the last-ten-seconds line. */
  private tick(): void {
    const ms = this.left;
    const sec = Math.ceil(ms / 1000);
    if (sec === this.lastSec) return;
    this.lastSec = sec;
    const now = this.clockTime();
    const two = (n: number) => String(n).padStart(2, '0');
    this.nowEl.textContent = `Klokken er ${two(now.getHours())}:${two(now.getMinutes())}:${two(now.getSeconds())}`;
    if (this.phase === 'party') return;

    const hh = Math.floor(sec / 3600);
    const mm = Math.floor((sec % 3600) / 60);
    const ss = sec % 60;
    const txt = hh > 0 ? `${hh}:${two(mm)}:${two(ss)}` : `${two(mm)}:${two(ss)}`;
    this.timeEl.innerHTML = [...txt].map((ch) => (ch === ':' ? '<i>:</i>' : `<span>${ch}</span>`)).join('');
    this.hintEl.classList.toggle('hidden', sec > 60);
    const a = this.show.audio;
    if (sec <= 60 && sec > 10) a.play('tick', { vol: 0.6 });
    // calm while we wait, more three minutes before, more again in the last minute (the last ten seconds: everything)
    const lv = this.phase !== 'count' ? 1 : sec <= 60 ? 0.75 : sec <= 180 ? 0.5 : 0.25;
    if (lv !== this.musicLv) {
      this.musicLv = lv;
      a.setIntensity(lv);
    }

    if (!this.saidLast && sec <= 12 && sec > 3) {
      this.saidLast = true;
      void this.say(LINES.midnightLast, { stay: false }).catch(() => {});
    }
    if (sec <= 10 && sec > 0) {
      if (this.phase === 'count') this.enterFinal();
      this.bigEl.innerHTML = `<span>${sec}</span>`;
      a.play('beep', { vol: 0.9, pitch: sec <= 3 ? 1.5 : 1 });
      this.show.input.rumble('kids', 0.2, 0.4, 120);
      this.show.input.rumble('adults', 0.2, 0.4, 120);
    }
    if (sec <= 0) void this.run(() => this.celebrate());
  }

  /** The last ten seconds: the camera moves in on the clock. */
  private enterFinal(): void {
    this.phase = 'final';
    this.panel.classList.add('small');
    this.show.audio.setMusic('tension');
    this.musicLv = 1;
    this.show.audio.setIntensity(1, 0);
    void this.rig.to([FACE.x - 1.5, FACE.y - 3.8, 4], [FACE.x - 0.4, FACE.y - 2.9, FACE.z], 9, ease.inOutSine);
    const k = this.show.kurt3d;
    k.setMood('wow', 12);
  }

  private async celebrate(): Promise<void> {
    if (this.phase === 'party') return;
    this.phase = 'party';
    const a = this.show.audio;
    const fw = this.world.fireworks;
    this.panel.classList.add('hidden');
    this.bigEl.innerHTML = '<span class="hop">HOP! 🎉</span>';
    a.setMusic(null);
    a.play('boom', { vol: 1 });
    this.show.kurt.hide();
    for (const t of TEAM_IDS) this.show.input.rumble(t, 1, 1, 1200);
    // twelve strokes of the bell, like the town hall clock on TV
    void (async () => {
      for (let i = 0; i < 12; i++) {
        a.play('bell', { vol: 0.9 });
        await this.wait(1.25);
      }
    })().catch(() => {});

    void this.rig.to([0, 7, 44], [0, 52, -150], 3.2, ease.inOutCubic);
    // first "2027" on its own in a calm sky – then everything else
    fw.launch({ from: new THREE.Vector3(-20, 0, -200), to: new THREE.Vector3(-25, 72, -230), text: String(CONFIG.nextYear), hold: 5, size: 1.4, colors: ['#ffd23f', '#ff4d8d', '#3ddcff'] });
    this.world.autoFireworks = 0.4;
    void this.wait(2.6).then(() => {
      fw.salvo(26, 2.6);
      this.world.autoFireworks = 3;
    });
    const k = this.show.kurt3d;
    k.twirl();
    k.setMood('happy', 30);
    const kp = k.root.position.clone();
    void this.tl.tween(2.4, (v) => k.root.position.lerpVectors(kp, new THREE.Vector3(8.5, 8.5, 26), v), ease.inOutCubic);
    this.show.stage.fx.confetti(300, 200, 260);
    this.show.stage.fx.confetti(1620, 200, 260);
    await this.wait(1.8);
    this.bigEl.innerHTML = '';
    a.setMusic('finale');
    title(this.ui, 'mn-banner', `GODT NYTÅR!<small>Velkommen til ${CONFIG.nextYear} 🥂</small>`);
    await this.say(LINES.midnightGo, { stay: false });
    await this.wait(1.2);
    fw.launch({ from: new THREE.Vector3(-30, 0, -210), to: new THREE.Vector3(-35, 70, -240), text: 'GODT NYTÅR', hold: 4, size: 0.8, colors: ['#3ddcff', '#ffffff', '#ffd23f'] });
    this.partyTimer = 7;
  }

  update(dt: number): void {
    this.tick();
    // the hands follow the (real or pretend) time
    const now = this.clockTime();
    const s = now.getSeconds() + now.getMilliseconds() / 1000;
    const m = now.getMinutes() + s / 60;
    const h = (now.getHours() % 12) + m / 60;
    const TAU = Math.PI * 2;
    this.hands.s.rotation.z = -(Math.floor(s) / 60) * TAU;
    this.hands.m.rotation.z = -(m / 60) * TAU;
    this.hands.h.rotation.z = -(h / 12) * TAU;

    if (this.phase === 'party') {
      // the party goes on: more shaped fireworks and a twirling Kurt
      this.partyTimer -= dt;
      if (this.partyTimer <= 0) {
        this.partyTimer = rand(6, 9);
        const fw = this.world.fireworks;
        const words = [String(CONFIG.nextYear), 'GODT NYTÅR', 'SKÅL!', 'HURRA!'];
        if (this.partyN++ % 2 === 0) {
          fw.launch({
            from: new THREE.Vector3(rand(-60, 20), 0, -210),
            to: new THREE.Vector3(rand(-45, -15), rand(66, 78), -230),
            text: words[Math.floor(this.partyN / 2) % words.length],
            hold: 3.5,
            size: 0.9,
          });
        } else {
          for (let i = 0; i < 3; i++) {
            fw.launch({
              from: new THREE.Vector3(rand(-150, 150), 0, rand(-300, -200)),
              to: new THREE.Vector3(-90 + i * 90 + rand(-15, 15), rand(80, 120), rand(-330, -260)),
              shape: pick<BurstShape>(['heart', 'flag', 'smiley', 'ring']),
              size: 2,
            });
          }
        }
        this.show.kurt3d.twirl();
      }
    }
    this.rig.update(dt);
  }

  onKey(e: KeyboardEvent): boolean {
    if (e.code !== 'KeyS' || e.repeat) return false;
    // rehearsal: midnight in 15 seconds
    pendingSim = 15;
    this.show.goto(this.show.index);
    return true;
  }

  next(): boolean {
    return this.skipLine();
  }
}
