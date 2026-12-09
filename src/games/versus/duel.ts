import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { LINES } from '../../content/lines.ts';
import type { WorldId } from '../../content/questions.ts';
import { BTN_COLORS, type Btn } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { el, esc } from '../../engine/util.ts';
import type { GameCell } from '../common.ts';
import { canvasTex, lathe, stripeTex, tube } from '../kit.ts';
import { VersusGame, type Fighter } from './arena.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  LYNDUELLEN – one player from each team at a buzzer. Wait for the signal …
//  and press! Fastest wins the round; pressing too early gives the round to
//  the others. The controller goes to the next player after every round, so
//  the whole family gets a duel. First to 3 rounds wins.
//
//  Stuen: the lamp turns on · Slikland: only press for the lollipop ·
//  Skoven: the owl's eyes light up – press the button of the same colour ·
//  Havet: the fish bites (after a few teasing nibbles) · Månen: the countdown
//  goes dark at 4 – press when you think it hits zero; closest wins.
// ─────────────────────────────────────────────────────────────────────────────

const FACE: Btn[] = ['A', 'B', 'X', 'Y'];
const SCALE = 1.45;
const STAND_X = 3.4;
const BUZZ_X = 2.35;
const Z = 0.5;
/** Where the signal stands (between the two players, a little behind them). */
const SIG_Z = -1.9;
/** Månen: the countdown starts here and goes dark at DARK. */
const COUNT_FROM = 8;
const DARK = 4;

const INTRO: Record<WorldId, string> = {
  stue: LINES.duelIntroStue,
  slik: LINES.duelIntroSlik,
  skov: LINES.duelIntroSkov,
  hav: LINES.duelIntroHav,
  maane: LINES.duelIntroMaane,
};

const HELP: Record<WorldId, string> = {
  stue: 'Tryk på en knap, når <b>lampen tænder</b> 💡',
  slik: 'Tryk kun, når der kommer en <b>slikkepind</b> 🍭',
  skov: 'Tryk på knappen med <b>samme farve som uglens øjne</b> 🦉',
  hav: 'Tryk, når <b>proppen ryger under vandet</b> 🎣',
  maane: 'Tryk præcis, når raketten <b>når nul</b> 🚀',
};

type Stage = 'ready' | 'set' | 'steady' | 'go' | 'count' | 'done';
type Sweet = 'gumdrop' | 'bonbon' | 'cupcake' | 'donut' | 'cane' | 'lollipop';
const DECOYS: Sweet[] = ['gumdrop', 'bonbon', 'cupcake', 'donut', 'cane'];

interface Result {
  winner: TeamId;
  line?: string;
}

interface Round {
  stage: Stage;
  ready: Record<TeamId, boolean>;
  readyT: number;
  setT: number;
  /** Scene time of the signal (Månen: of zero). */
  signalAt: number;
  want: Btn | null;
  pressed: Partial<Record<TeamId, number>>;
  bot: Record<TeamId, { ready: number; react: number; btn: Btn; early: number }>;
  sweets: Sweet[];
  sweetT: number;
  sweet: Sweet | null;
  nibbles: number[];
  lastNibble: number;
  turns: number[];
  count: number;
  launched: boolean;
  doneT: number;
  result: Result | null;
  resolve: (r: Result | null) => void;
}

const tmp = new THREE.Vector3();

export class DuelGame extends VersusGame {
  protected readonly title = 'LYNDUELLEN ⚡';
  private toWin = CONFIG.games.duelToWin;
  private score: Record<TeamId, number> = { kids: 0, adults: 0 };
  private duelists: Fighter[] = [];
  private buzzers = {} as Record<TeamId, { root: THREE.Group; cap: THREE.Mesh<THREE.CylinderGeometry, THREE.MeshStandardMaterial>; t: number }>;
  private rs: Round | null = null;
  private roundNo = 0;
  private matchup: HTMLElement | null = null;
  private countEl!: HTMLElement;
  private pads: HTMLElement[] = [];
  private poseT: Record<TeamId, { slam: number; fall: number; cheer: number; dizzy: number }> = {
    kids: { slam: 0, fall: 0, cheer: 0, dizzy: 0 },
    adults: { slam: 0, fall: 0, cheer: 0, dizzy: 0 },
  };
  // the signals
  private lamp: { bulb: THREE.MeshStandardMaterial; shade: THREE.MeshStandardMaterial; light: THREE.PointLight; cone: THREE.Mesh<THREE.ConeGeometry, THREE.MeshBasicMaterial>; on: number; want: number } | null = null;
  private plate: { root: THREE.Group; sweets: Record<Sweet, THREE.Group>; popT: number } | null = null;
  private owl: { head: THREE.Group; eyes: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>[]; open: number; wantOpen: number; turn: number; turnT: number; color: THREE.Color } | null = null;
  private fish: { bobber: THREE.Group; line: THREE.Mesh; rod: THREE.Group; tip: THREE.Vector3; dip: number; dipT: number; bite: number } | null = null;
  private rocket: { root: THREE.Group; ship: THREE.Group; y: number; vy: number; on: boolean } | null = null;

  constructor(show: Show, cell: GameCell) {
    const id = cell.world ?? 'stue';
    super(show, cell, {
      hx: 6,
      hz: 3.6,
      cam: { pitch: 9, dist: 12.6, fov: 42, aim: [0, 1.95, -0.3] },
      sunAhead: id === 'skov' || id === 'hav',
      skipHeroes: id === 'maane' ? ['rocket', 'flag'] : id === 'stue' ? ['lamp'] : id === 'skov' ? ['campfire'] : [],
    });
  }

  protected boardKind(): 'score' | 'pips' {
    return 'pips';
  }

  protected pipCount(): number {
    return this.toWin;
  }

  protected subtitle(): string {
    return `først til ${this.toWin} runder`;
  }

  protected introLine(): string {
    return INTRO[this.worldId];
  }

  protected rulesLines(): string[] {
    return [this.worldId === 'maane' ? LINES.duelRulesMaane : LINES.duelRules];
  }

  protected fairLines(): string[] {
    return CONFIG.fairness.duelHandicap.adults > CONFIG.fairness.duelHandicap.kids ? [LINES.duelFair] : [];
  }

  protected helpHtml(): string {
    return HELP[this.worldId];
  }

  protected results() {
    const v = (t: TeamId) => `${this.score[t]} ${this.score[t] === 1 ? 'runde' : 'runder'}`;
    return { head: '⚡ VUNDNE RUNDER', value: { kids: v('kids'), adults: v('adults') } };
  }

  protected winLine(team: TeamId | null): string {
    return team === 'kids' ? LINES.duelWinKids : LINES.duelWinAdults;
  }

  protected outroLine(): string {
    return LINES.duelOutro;
  }

  // ═════════════════════════════ the stage ═════════════════════════════

  protected buildCourt(): void {
    for (const t of TEAM_IDS) {
      const s = t === 'kids' ? -1 : 1;
      // a round mat in the team colour to stand on, and a buzzer
      const mat = new THREE.Mesh(new THREE.CylinderGeometry(1.0, 1.05, 0.1, 32), new THREE.MeshStandardMaterial({ color: CONFIG.teams[t].color, roughness: 0.5 }));
      mat.position.set(s * STAND_X, 0.05, Z);
      this.court.add(mat);
      const root = new THREE.Group();
      root.position.set(s * BUZZ_X, 0, Z);
      const post = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 1.0, 20), new THREE.MeshStandardMaterial({ color: '#2a2440', roughness: 0.4, metalness: 0.3 }));
      post.position.y = 0.5;
      root.add(post);
      const ring = new THREE.Mesh(new THREE.CylinderGeometry(0.36, 0.36, 0.08, 24), new THREE.MeshStandardMaterial({ color: '#c9c4d6', metalness: 0.7, roughness: 0.3 }));
      ring.position.y = 1.03;
      root.add(ring);
      const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.29, 0.16, 24), new THREE.MeshStandardMaterial({ color: CONFIG.teams[t].color, emissive: CONFIG.teams[t].color, emissiveIntensity: 0.25, roughness: 0.3 }));
      cap.position.y = 1.13;
      root.add(cap);
      this.court.add(root);
      this.buzzers[t] = { root, cap, t: 0 };
      const f = this.makeFighter(t, s * STAND_X, Z, SCALE);
      f.yaw = s < 0 ? Math.PI / 2 : -Math.PI / 2;
      this.duelists.push(f);
    }
    switch (this.worldId) {
      case 'stue':
        this.buildLamp();
        break;
      case 'slik':
        this.buildPlate();
        break;
      case 'skov':
        this.buildOwl();
        break;
      case 'hav':
        this.buildFish();
        break;
      case 'maane':
        this.buildRocket();
        break;
    }
    this.countEl = el('div', 'vs-count');
    this.ui.appendChild(this.countEl);
    if (this.worldId === 'skov') {
      // which button has which colour – for each team's own controller
      for (const t of TEAM_IDS) {
        const pad = el('div', 'vs-pad', FACE.map((b) => `<span class="${b}" style="--c:${BTN_COLORS[b]}">${esc(this.show.input.label(t, b))}</span>`).join(''));
        pad.style.cssText = `bottom: 90px; ${t === 'kids' ? 'left: 60px' : 'right: 60px'}`;
        this.ui.appendChild(pad);
        this.pads.push(pad);
      }
    }
    this.setMid('RUNDE 1');
  }

  private buildLamp(): void {
    const g = new THREE.Group();
    g.position.set(0, 0, SIG_Z);
    const brass = new THREE.MeshStandardMaterial({ color: '#c9a050', metalness: 0.8, roughness: 0.3 });
    const base = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.55, 0.12, 24), brass);
    base.position.y = 0.06;
    g.add(base);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.7, 10), brass);
    pole.position.y = 1.4;
    g.add(pole);
    const shade = new THREE.MeshStandardMaterial({ color: '#f3e2c0', emissive: '#ffcf7a', emissiveIntensity: 0, roughness: 0.8, side: THREE.DoubleSide });
    const sh = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.9, 0.8, 28, 1, true), shade);
    sh.position.y = 2.95;
    g.add(sh);
    const bulb = new THREE.MeshStandardMaterial({ color: '#fff6dc', emissive: '#fff0b0', emissiveIntensity: 0, roughness: 0.2 });
    const b = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 12), bulb);
    b.position.y = 2.75;
    g.add(b);
    const light = new THREE.PointLight('#ffd58a', 0, 16, 1.6);
    light.position.y = 2.6;
    g.add(light);
    // a soft cone of light under the shade
    const cone = new THREE.Mesh(new THREE.ConeGeometry(2.2, 2.6, 32, 1, true), new THREE.MeshBasicMaterial({ color: '#ffe3a0', transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    cone.position.y = 1.3;
    g.add(cone);
    this.court.add(g);
    this.lamp = { bulb, shade, light, cone, on: 0, want: 0 };
  }

  private buildPlate(): void {
    const root = new THREE.Group();
    root.position.set(0, 0, SIG_Z);
    const pink = new THREE.MeshStandardMaterial({ color: '#ffb3d9', roughness: 0.35 });
    const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.3 });
    const foot = new THREE.Mesh(new THREE.CylinderGeometry(0.55, 0.65, 0.1, 28), pink);
    foot.position.y = 0.05;
    root.add(foot);
    const stem = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.2, 1.2, 16), pink);
    stem.position.y = 0.65;
    root.add(stem);
    const top = new THREE.Mesh(new THREE.CylinderGeometry(1.05, 0.95, 0.1, 36), white);
    top.position.y = 1.28;
    root.add(top);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(1.03, 0.05, 8, 40), pink);
    rim.rotation.x = Math.PI / 2;
    rim.position.y = 1.34;
    root.add(rim);
    const sweets = {} as Record<Sweet, THREE.Group>;
    const mk = (s: Sweet, build: (g: THREE.Group) => void) => {
      const g = new THREE.Group();
      build(g);
      g.position.y = 1.34;
      g.visible = false;
      root.add(g);
      sweets[s] = g;
    };
    mk('gumdrop', (g) => {
      const prof: [number, number][] = [];
      for (let i = 0; i <= 10; i++) prof.push([0.55 * Math.cos((i / 10) * Math.PI * 0.5) ** 0.55, (i / 10) * 0.8]);
      g.add(new THREE.Mesh(lathe(prof, 24), new THREE.MeshPhysicalMaterial({ color: '#2fd15a', roughness: 0.5, clearcoat: 0.6, sheen: 1 })));
    });
    mk('bonbon', (g) => {
      const m = new THREE.MeshStandardMaterial({ color: '#a66bff', roughness: 0.25, metalness: 0.2 });
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.38, 20, 14), m);
      ball.position.y = 0.4;
      g.add(ball);
      for (const s of [-1, 1]) {
        const c = new THREE.Mesh(new THREE.ConeGeometry(0.26, 0.42, 14), m);
        c.rotation.z = (s * Math.PI) / 2;
        c.position.set(s * 0.52, 0.4, 0);
        g.add(c);
      }
    });
    mk('cupcake', (g) => {
      const cup = new THREE.Mesh(new THREE.CylinderGeometry(0.4, 0.3, 0.5, 18), new THREE.MeshStandardMaterial({ map: stripeTex(['#ff7aa8', '#ffd1e1'], 12, 'v'), roughness: 0.6 }));
      cup.position.y = 0.25;
      g.add(cup);
      const top = new THREE.Mesh(new THREE.SphereGeometry(0.46, 20, 14), new THREE.MeshStandardMaterial({ color: '#fff0f6', roughness: 0.7 }));
      top.scale.set(1, 0.75, 1);
      top.position.y = 0.6;
      g.add(top);
      const cherry = new THREE.Mesh(new THREE.SphereGeometry(0.12, 12, 10), new THREE.MeshStandardMaterial({ color: '#e0002a', roughness: 0.2 }));
      cherry.position.y = 1.0;
      g.add(cherry);
    });
    mk('donut', (g) => {
      const dough = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.17, 14, 28), new THREE.MeshStandardMaterial({ color: '#d99a57', roughness: 0.8 }));
      dough.rotation.x = Math.PI / 2 - 0.5;
      dough.position.y = 0.3;
      g.add(dough);
      const icing = new THREE.Mesh(new THREE.TorusGeometry(0.36, 0.13, 10, 28, Math.PI * 2), new THREE.MeshStandardMaterial({ color: '#ff5fa2', roughness: 0.4 }));
      icing.rotation.x = Math.PI / 2 - 0.5;
      icing.position.set(0, 0.36, 0.03);
      g.add(icing);
    });
    mk('cane', (g) => {
      const tex = stripeTex(['#ff2d55', '#ffffff'], 10, 'd');
      tex.repeat.set(1, 3);
      const pts = [new THREE.Vector3(0, 0.05, 0), new THREE.Vector3(0, 0.9, 0), new THREE.Vector3(0.12, 1.2, 0), new THREE.Vector3(0.38, 1.24, 0), new THREE.Vector3(0.5, 1.05, 0)];
      g.add(new THREE.Mesh(tube(pts, 0.09, 40, 10), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.3 })));
    });
    mk('lollipop', (g) => {
      const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 8), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.5 }));
      stick.position.y = 0.55;
      g.add(stick);
      const swirl = canvasTex(256, 256, (c, w, h) => {
        const cols = ['#ff2d55', '#ffd23f', '#2fd15a', '#2f9bff', '#a66bff'];
        c.fillStyle = '#ffffff';
        c.fillRect(0, 0, w, h);
        c.translate(w / 2, h / 2);
        for (let k = 0; k < 5; k++) {
          c.strokeStyle = cols[k];
          c.lineWidth = 14;
          c.beginPath();
          for (let a = 0; a < Math.PI * 7; a += 0.05) {
            const r = 4 + a * 5.6;
            const x = Math.cos(a + (k * Math.PI * 2) / 5) * r;
            const y = Math.sin(a + (k * Math.PI * 2) / 5) * r;
            if (a === 0) c.moveTo(x, y);
            else c.lineTo(x, y);
          }
          c.stroke();
        }
      });
      const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.7, 0.7, 0.16, 40), new THREE.MeshStandardMaterial({ map: swirl, roughness: 0.25, emissive: '#ffffff', emissiveMap: swirl, emissiveIntensity: 0.35 }));
      disc.rotation.x = Math.PI / 2;
      disc.position.y = 1.65;
      g.add(disc);
    });
    this.court.add(root);
    this.plate = { root, sweets, popT: 0 };
  }

  private buildOwl(): void {
    const g = new THREE.Group();
    g.position.set(0, 0, SIG_Z);
    const bark = canvasTex(128, 64, (c, w, h) => {
      c.fillStyle = '#5b3a1e';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 40; i++) {
        c.fillStyle = i % 2 ? '#3f2713' : '#7a5230';
        c.fillRect(Math.random() * w, 0, 2 + Math.random() * 4, h);
      }
    });
    const stump = new THREE.Mesh(new THREE.CylinderGeometry(0.62, 0.8, 1.3, 18), new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 }));
    stump.position.y = 0.65;
    g.add(stump);
    const rings = new THREE.Mesh(new THREE.CircleGeometry(0.6, 24), new THREE.MeshStandardMaterial({ color: '#c49a6c', roughness: 0.9 }));
    rings.rotation.x = -Math.PI / 2;
    rings.position.y = 1.301;
    g.add(rings);
    const brown = new THREE.MeshStandardMaterial({ color: '#8a5a35', roughness: 0.85 });
    const light = new THREE.MeshStandardMaterial({ color: '#e0c094', roughness: 0.85 });
    const body = new THREE.Mesh(new THREE.SphereGeometry(0.62, 22, 16), brown);
    body.scale.set(1, 1.15, 0.9);
    body.position.y = 1.95;
    g.add(body);
    const belly = new THREE.Mesh(new THREE.SphereGeometry(0.48, 20, 14), light);
    belly.scale.set(1, 1.1, 0.6);
    belly.position.set(0, 1.85, 0.3);
    g.add(belly);
    for (const s of [-1, 1]) {
      const wing = new THREE.Mesh(new THREE.SphereGeometry(0.3, 14, 10), brown);
      wing.scale.set(0.45, 1.25, 0.9);
      wing.position.set(s * 0.6, 1.95, 0);
      g.add(wing);
    }
    const head = new THREE.Group();
    head.position.y = 2.75;
    g.add(head);
    const skull = new THREE.Mesh(new THREE.SphereGeometry(0.5, 22, 16), brown);
    skull.scale.set(1.08, 0.92, 0.95);
    head.add(skull);
    const face = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), light);
    face.scale.set(1.1, 0.85, 0.5);
    face.position.z = 0.28;
    head.add(face);
    for (const s of [-1, 1]) {
      const tuft = new THREE.Mesh(new THREE.ConeGeometry(0.13, 0.42, 10), brown);
      tuft.position.set(s * 0.3, 0.48, 0);
      tuft.rotation.z = -s * 0.35;
      head.add(tuft);
    }
    const beak = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.22, 10), new THREE.MeshStandardMaterial({ color: '#ffb02e', roughness: 0.5 }));
    beak.rotation.x = Math.PI + 0.4;
    beak.position.set(0, -0.1, 0.52);
    head.add(beak);
    // closed eyes are thin slits; they open wide and glow in a button colour
    const eyes: THREE.Mesh<THREE.SphereGeometry, THREE.MeshStandardMaterial>[] = [];
    for (const s of [-1, 1]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.17, 18, 12), new THREE.MeshStandardMaterial({ color: '#2a1a0e', emissive: '#000000', roughness: 0.2 }));
      eye.position.set(s * 0.19, 0.06, 0.42);
      eye.scale.y = 0.08;
      head.add(eye);
      eyes.push(eye);
    }
    this.court.add(g);
    this.owl = { head, eyes, open: 0, wantOpen: 0, turn: 0, turnT: 0, color: new THREE.Color('#ffffff') };
  }

  private buildFish(): void {
    const g = new THREE.Group();
    g.position.set(0, 0, SIG_Z + 0.2);
    const rock = new THREE.Mesh(new THREE.TorusGeometry(1.45, 0.22, 10, 36), new THREE.MeshStandardMaterial({ color: '#b9a27c', roughness: 0.95 }));
    rock.rotation.x = Math.PI / 2;
    rock.position.y = 0.08;
    g.add(rock);
    const water = new THREE.Mesh(new THREE.CircleGeometry(1.4, 40), new THREE.MeshStandardMaterial({ color: '#1f8fbf', roughness: 0.08, metalness: 0.3, emissive: '#0b3550', emissiveIntensity: 0.4 }));
    water.rotation.x = -Math.PI / 2;
    water.position.y = 0.12;
    g.add(water);
    const bobber = new THREE.Group();
    const red = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, 0, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ff2b2b', roughness: 0.35 }));
    const white = new THREE.Mesh(new THREE.SphereGeometry(0.2, 16, 10, 0, Math.PI * 2, Math.PI / 2, Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.35 }));
    const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.4, 6), new THREE.MeshStandardMaterial({ color: '#ffd23f' }));
    stick.position.y = 0.32;
    bobber.add(red, white, stick);
    bobber.position.set(0, 0.14, 0);
    bobber.scale.setScalar(1.3);
    g.add(bobber);
    // the rod in a forked stick behind the pool
    const rod = new THREE.Group();
    rod.position.set(0.0, 1.0, -1.9);
    const wood = new THREE.MeshStandardMaterial({ color: '#7a5230', roughness: 0.9 });
    const fork = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.06, 1.0, 8), wood);
    fork.position.set(0, 0.5, -1.9);
    g.add(fork);
    const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.05, 2.6, 8), new THREE.MeshStandardMaterial({ color: '#2b2d42', roughness: 0.5 }));
    pole.position.y = 1.3;
    rod.add(pole);
    rod.rotation.x = 0.62;
    g.add(rod);
    const line = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.008, 1, 4), new THREE.MeshBasicMaterial({ color: '#f4f4f4' }));
    g.add(line);
    this.court.add(g);
    this.fish = { bobber, line, rod, tip: new THREE.Vector3(), dip: 0, dipT: 0, bite: 0 };
  }

  private buildRocket(): void {
    const root = new THREE.Group();
    root.position.set(0, 0, SIG_Z - 0.4);
    const grey = new THREE.MeshStandardMaterial({ color: '#8c90a0', metalness: 0.6, roughness: 0.4 });
    const pad = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.35, 0.3, 28), grey);
    pad.position.y = 0.15;
    root.add(pad);
    const ship = new THREE.Group();
    const white = new THREE.MeshStandardMaterial({ color: '#f4f6fb', roughness: 0.35, metalness: 0.2 });
    const red = new THREE.MeshStandardMaterial({ color: '#ff3b3b', roughness: 0.4 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.42, 0.48, 2.3, 24), white);
    body.position.y = 1.55;
    ship.add(body);
    const nose = new THREE.Mesh(new THREE.ConeGeometry(0.42, 0.9, 24), red);
    nose.position.y = 3.15;
    ship.add(nose);
    for (let i = 0; i < 3; i++) {
      const fin = new THREE.Mesh(new THREE.BoxGeometry(0.08, 0.8, 0.6), red);
      const a = (i / 3) * Math.PI * 2 + Math.PI / 2;
      fin.position.set(Math.cos(a) * 0.5, 0.75, Math.sin(a) * 0.5);
      fin.rotation.y = -a;
      ship.add(fin);
    }
    const win = new THREE.Mesh(new THREE.CircleGeometry(0.18, 20), new THREE.MeshStandardMaterial({ color: '#46e8ff', emissive: '#46e8ff', emissiveIntensity: 1.2 }));
    win.position.set(0, 2.0, 0.425);
    ship.add(win);
    const nozzle = new THREE.Mesh(new THREE.CylinderGeometry(0.26, 0.34, 0.3, 16), new THREE.MeshStandardMaterial({ color: '#3a3d48', metalness: 0.7, roughness: 0.4 }));
    nozzle.position.y = 0.38;
    ship.add(nozzle);
    root.add(ship);
    this.court.add(root);
    this.rocket = { root, ship, y: 0, vy: 0, on: false };
  }

  // ═════════════════════════════ the rounds ═════════════════════════════

  protected async play(): Promise<void> {
    this.phase = 'play';
    this.show.audio.setMusic('tension');
    this.show.audio.setIntensity(0.35, 0);
    while (this.phase === 'play') {
      this.roundNo++;
      if (this.roundNo > 1) {
        for (const t of TEAM_IDS) this.show.state.passController(t);
        this.refreshHolders();
        if (this.roundNo === 2) {
          this.captionShow(LINES.duelPass);
          await this.say(LINES.duelPass, { bubble: false });
          if (this.phase !== 'play') return;
        }
      }
      this.setMid(`RUNDE ${this.roundNo}`);
      const res = await this.round();
      if (this.phase !== 'play') return;
      if (!res) continue;
      this.score[res.winner]++;
      this.setPips(res.winner, this.score[res.winner]);
      if (this.score[res.winner] >= this.toWin) {
        this.end(res.winner, res.line);
        return;
      }
      const point = this.score[res.winner] === this.toWin - 1 ? (res.winner === 'kids' ? LINES.duelPointKids : LINES.duelPointAdults) : null;
      for (const line of [res.line, point]) {
        if (!line) continue;
        this.captionShow(line);
        await this.say(line, { bubble: false });
        if (this.phase !== 'play') return;
      }
      await this.wait(0.6);
    }
  }

  private round(): Promise<Result | null> {
    return new Promise((resolve) => {
      const bot = {} as Round['bot'];
      for (const t of TEAM_IDS) {
        bot[t] = {
          ready: 0.5 + Math.random() * 0.9,
          react: (t === 'kids' ? 0.26 : 0.24) + Math.random() * 0.17,
          btn: FACE[Math.floor(Math.random() * 4)],
          early: Math.random() < 0.05 ? 0.4 + Math.random() * 1.2 : -1,
        };
      }
      this.rs = {
        stage: 'ready',
        ready: { kids: false, adults: false },
        readyT: 0,
        setT: 0,
        signalAt: Infinity,
        want: null,
        pressed: {},
        bot,
        sweets: [],
        sweetT: 0,
        sweet: null,
        nibbles: [],
        lastNibble: -9,
        turns: [],
        count: 0,
        launched: false,
        doneT: 0,
        result: null,
        resolve,
      };
      this.resetSignal();
      for (const t of TEAM_IDS) {
        const r = this.board.team[t].ready;
        r.textContent = 'TRYK FOR KLAR';
        r.classList.add('show');
        r.classList.remove('ok');
        Object.assign(this.poseT[t], { slam: 0, fall: 0, cheer: 0, dizzy: 0 });
      }
      const k = CONFIG.teams.kids;
      const a = CONFIG.teams.adults;
      this.matchup?.remove();
      this.matchup = el(
        'div',
        'vs-matchup',
        `<div class="rd">RUNDE ${this.roundNo}</div><span class="p" style="--team:${k.color}">${k.emoji} ${esc(this.show.state.holderName('kids'))}</span><span class="vs">⚡</span><span class="p" style="--team:${a.color}">${esc(this.show.state.holderName('adults'))} ${a.emoji}</span>`,
      );
      this.ui.appendChild(this.matchup);
      this.show.audio.play('whoosh', { vol: 0.5 });
    });
  }

  private setReady(t: TeamId): void {
    const rs = this.rs;
    if (!rs || rs.stage !== 'ready' || rs.ready[t]) return;
    rs.ready[t] = true;
    const r = this.board.team[t].ready;
    r.textContent = 'KLAR ✓';
    r.classList.add('ok');
    this.show.audio.play('join', { vol: 0.5, pitch: t === 'kids' ? 1.1 : 0.9 });
    this.show.input.rumble(t, 0.3, 0.3, 90);
  }

  private startSet(): void {
    const rs = this.rs!;
    rs.stage = 'set';
    rs.setT = 0.9;
    for (const t of TEAM_IDS) this.board.team[t].ready.classList.remove('show');
    if (this.matchup) {
      const m = this.matchup;
      m.classList.add('out');
      window.setTimeout(() => m.remove(), 400);
      this.matchup = null;
    }
    if (this.worldId !== 'maane') this.message('KLAR …', 'info', 1.0);
    this.show.audio.play('tick', { vol: 0.6 });
  }

  private startSteady(): void {
    const rs = this.rs!;
    const now = this.time;
    if (this.worldId === 'maane') {
      rs.stage = 'count';
      rs.signalAt = now + COUNT_FROM;
      rs.count = COUNT_FROM + 1;
      return;
    }
    rs.stage = 'steady';
    switch (this.worldId) {
      case 'slik': {
        // a few other sweets first – then the lollipop
        const n = 1 + Math.floor(Math.random() * 5);
        let last: Sweet | null = null;
        for (let i = 0; i < n; i++) {
          let s: Sweet;
          do s = DECOYS[Math.floor(Math.random() * DECOYS.length)];
          while (s === last);
          rs.sweets.push(s);
          last = s;
        }
        rs.sweets.push('lollipop');
        rs.sweetT = 0.9 + Math.random() * 0.9;
        break;
      }
      case 'hav': {
        rs.signalAt = now + 2.6 + Math.random() * 3.2;
        const n = Math.floor(Math.random() * 4);
        let t = now + 0.8;
        for (let i = 0; i < n; i++) {
          t += 0.4 + Math.random() * 1.0;
          if (t > rs.signalAt - 0.6) break;
          rs.nibbles.push(t);
        }
        break;
      }
      case 'skov': {
        rs.signalAt = now + 1.6 + Math.random() * 2.8;
        rs.want = FACE[Math.floor(Math.random() * 4)];
        for (let t = now + 0.5; t < rs.signalAt - 0.5; t += 0.9 + Math.random() * 1.4) rs.turns.push(t);
        break;
      }
      default:
        rs.signalAt = now + 1.6 + Math.random() * 2.8;
    }
    // a bot that can't wait
    for (const t of TEAM_IDS) {
      const b = rs.bot[t];
      if (b.early > 0) b.early = now + b.early;
    }
  }

  /** The real signal. */
  private fire(): void {
    const rs = this.rs!;
    rs.stage = 'go';
    rs.signalAt = this.time;
    const a = this.show.audio;
    switch (this.worldId) {
      case 'stue':
        this.lamp!.want = 1;
        a.play('click', { vol: 0.9 });
        a.play('bell', { vol: 0.35, pitch: 1.6 });
        break;
      case 'slik':
        a.play('tada', { vol: 0.6, pitch: 1.3 });
        this.glow.emit(tmp.set(0, 3, SIG_Z), { count: 40, vel: tmp.clone().set(0, 1.5, 0), spread: 3, colors: ['#ff2d55', '#ffd23f', '#2fd15a', '#2f9bff', '#ffffff'], size: [0.15, 0.3], life: [0.4, 0.8] });
        break;
      case 'skov': {
        const o = this.owl!;
        o.wantOpen = 1;
        o.color.set(BTN_COLORS[rs.want!] ?? '#ffffff');
        for (const e of o.eyes) {
          e.material.emissive.copy(o.color);
          e.material.color.copy(o.color);
        }
        a.play('sparkle', { vol: 0.8 });
        a.play('beep', { vol: 0.5, pitch: 1.5 });
        break;
      }
      case 'hav':
        this.fish!.bite = 0.001;
        a.play('pop', { vol: 0.9, pitch: 0.5 });
        a.play('whoosh', { vol: 0.7, pitch: 0.6 });
        this.soft.emit(tmp.set(0, 0.3, SIG_Z + 0.2), { count: 40, vel: tmp.clone().set(0, 3.2, 0), spread: 2.2, colors: ['#ffffff', '#bff4ff', '#7fd7ff'], size: [0.12, 0.24], life: [0.4, 0.8], gravity: 10 });
        break;
    }
  }

  protected press(team: TeamId, btn: Btn): void {
    if (!FACE.includes(btn) || this.phase !== 'play') return;
    const rs = this.rs;
    if (!rs) return;
    switch (rs.stage) {
      case 'ready':
        this.setReady(team);
        return;
      case 'set':
      case 'steady':
        this.falseStart(team);
        return;
      case 'go':
        this.goPress(team, btn);
        return;
      case 'count':
        this.moonPress(team);
        return;
    }
  }

  /** The stage of the current round (it changes inside a frame when someone presses). */
  private stage(): Stage | null {
    return this.rs?.stage ?? null;
  }

  private other(t: TeamId): TeamId {
    return t === 'kids' ? 'adults' : 'kids';
  }

  private slam(t: TeamId, good: boolean): void {
    this.poseT[t].slam = 0.001;
    const b = this.buzzers[t];
    b.t = 1;
    b.cap.material.emissive.set(good ? CONFIG.teams[t].color : '#ff2b2b');
    this.show.audio.play('buzz', { vol: 0.5, pitch: t === 'kids' ? 1.15 : 0.9 });
    this.show.input.rumble(t, 0.6, 0.6, 140);
  }

  private falseStart(t: TeamId): void {
    const rs = this.rs!;
    this.slam(t, false);
    const f = this.fighter(t);
    this.popAt(f.x, -0.3, f.z + 1.6, 'TYVSTART!', 'bad');
    this.poseT[t].dizzy = 0.001;
    let line: string = LINES.duelFalseStart;
    if (this.worldId === 'slik' && rs.sweet) line = LINES.duelWrongSweet;
    if (this.worldId === 'hav' && this.time - rs.lastNibble < 0.8) line = LINES.duelTease;
    this.show.audio.play('error', { vol: 0.6 });
    this.finish({ winner: this.other(t), line });
  }

  private goPress(t: TeamId, btn: Btn): void {
    const rs = this.rs!;
    if (rs.pressed[t] !== undefined) return;
    if (rs.want && btn !== rs.want) {
      this.slam(t, false);
      const f = this.fighter(t);
      this.popAt(f.x, -0.3, f.z + 1.6, 'FORKERT FARVE!', 'bad');
      this.poseT[t].dizzy = 0.001;
      this.show.audio.play('error', { vol: 0.6 });
      this.finish({ winner: this.other(t), line: LINES.duelWrongColor });
      return;
    }
    rs.pressed[t] = this.time - rs.signalAt;
    this.slam(t, true);
  }

  private moonPress(t: TeamId): void {
    const rs = this.rs!;
    if (rs.pressed[t] !== undefined) return;
    rs.pressed[t] = this.time - rs.signalAt;
    this.slam(t, true);
  }

  /** The round is decided: show it, then hand the result to the round loop. */
  private finish(r: Result | null, retry?: string): void {
    const rs = this.rs!;
    rs.stage = 'done';
    rs.doneT = 2.0;
    rs.result = r;
    if (!r) {
      rs.doneT = 1.6;
      this.message(retry === LINES.duelDraw ? 'HELT LIGE! 🤝' : 'FOR LANGSOMT! 🐢', 'info', 1.5);
      this.captionShow(retry ?? LINES.duelSlow);
      void this.show.kurt.say(retry ?? LINES.duelSlow, { bubble: false });
      return;
    }
    const w = r.winner;
    this.poseT[w].cheer = 0.001;
    const l = this.other(w);
    if (!this.poseT[l].dizzy) this.poseT[l].fall = 0.001;
    const f = this.fighter(w);
    const a = this.show.audio;
    a.play('perfect', { vol: 0.7 });
    a.play('cheer', { vol: 0.35, delay: 0.1 });
    this.shake(0.15);
    this.confetti.emit(tmp.set(f.x, 3.2, f.z), { count: 70, vel: tmp.clone().set(0, 5, 0), spread: 3.5, colors: [CONFIG.teams[w].color, '#ffffff', '#ffd23f'], size: [0.08, 0.14], life: [1.2, 2], gravity: 7, drag: 0.8 });
    this.glow.emit(tmp.set(this.buzzers[w].root.position.x, 1.2, Z), { count: 40, vel: tmp.clone().set(0, 2, 0), spread: 3, colors: [CONFIG.teams[w].color, '#ffffff'], size: [0.15, 0.3], life: [0.3, 0.7] });
  }

  /** Reaction-time rounds: the fastest correct press, once nobody can beat it any more. */
  private checkGo(): void {
    const rs = this.rs!;
    const T = this.time - rs.signalAt;
    let best: TeamId | null = null;
    let bestEff = Infinity;
    for (const t of TEAM_IDS) {
      const p = rs.pressed[t];
      if (p === undefined) continue;
      const eff = p + CONFIG.fairness.duelHandicap[t];
      if (eff < bestEff) {
        bestEff = eff;
        best = t;
      }
    }
    if (best && T >= bestEff) {
      for (const t of TEAM_IDS) {
        const p = rs.pressed[t];
        if (p === undefined) continue;
        const f = this.fighter(t);
        const h = CONFIG.fairness.duelHandicap[t];
        const txt = `${secs(p)}${h > 0 ? ` <small>+${secs(h, 2)}</small>` : ''}`;
        this.popAt(f.x, -0.3, f.z + 1.6, t === best ? `⚡ ${txt}` : txt, t === best ? 'good big' : 'info');
      }
      this.finish({ winner: best });
    } else if (!best && T > 3) this.finish(null, LINES.duelSlow);
  }

  /** Månen: closest to zero wins (early or late). */
  private checkCount(): void {
    const rs = this.rs!;
    const T = this.time - rs.signalAt;
    const both = TEAM_IDS.every((t) => rs.pressed[t] !== undefined);
    if (!(T >= 1.5 || (both && T >= 0.35))) return;
    const err: Partial<Record<TeamId, number>> = {};
    for (const t of TEAM_IDS) {
      const p = rs.pressed[t];
      if (p === undefined) continue;
      err[t] = Math.abs(p) + CONFIG.fairness.duelHandicap[t] * 0.5;
      const f = this.fighter(t);
      const txt = Math.abs(p) < 0.05 ? 'PERFEKT! 🎯' : `${secs(Math.abs(p))} ${p < 0 ? 'for tidligt' : 'for sent'}`;
      this.popAt(f.x, -0.3, f.z + 1.6, txt, 'info');
    }
    const k = err.kids;
    const a = err.adults;
    if (k === undefined && a === undefined) this.finish(null, LINES.duelSlow);
    else if (k !== undefined && a !== undefined && Math.abs(k - a) < 0.005) this.finish(null, LINES.duelDraw);
    else if (a === undefined || (k !== undefined && k < a)) this.finish({ winner: 'kids' });
    else this.finish({ winner: 'adults' });
  }

  // ═════════════════════════════ per frame ═════════════════════════════

  protected tick(dt: number): void {
    const rs = this.rs;
    if (rs && this.phase === 'play') {
      switch (rs.stage) {
        case 'ready':
          rs.readyT += dt;
          for (const t of TEAM_IDS) if (this.fighter(t).bot && rs.readyT > rs.bot[t].ready) this.setReady(t);
          if ((rs.ready.kids && rs.ready.adults) || rs.readyT > 12) this.startSet();
          break;
        case 'set':
          rs.setT -= dt;
          if (rs.setT <= 0) this.startSteady();
          break;
        case 'steady':
          this.steady(dt);
          break;
        case 'go':
          for (const t of TEAM_IDS) {
            const b = rs.bot[t];
            if (this.stage() === 'go' && this.fighter(t).bot && rs.pressed[t] === undefined && this.time - rs.signalAt >= b.react) {
              this.goPress(t, rs.want ? (Math.random() < 0.92 ? rs.want : b.btn) : 'A');
            }
          }
          if (this.stage() === 'go') this.checkGo();
          break;
        case 'count':
          this.countdown3d();
          for (const t of TEAM_IDS) {
            if (!this.fighter(t).bot || rs.pressed[t] !== undefined) continue;
            const b = rs.bot[t];
            const at = rs.signalAt + (b.react - 0.33) * 2.2;
            if (this.time >= at) this.moonPress(t);
          }
          this.checkCount();
          break;
        case 'done':
          rs.doneT -= dt;
          if (rs.doneT <= 0) {
            this.rs = null;
            rs.resolve(rs.result);
          }
          break;
      }
    }
    this.animateSignal(dt);
    this.animateDuelists(dt);
  }

  private steady(dt: number): void {
    const rs = this.rs!;
    // a bot that jumps the gun
    for (const t of TEAM_IDS) {
      const b = rs.bot[t];
      if (this.fighter(t).bot && b.early > 0 && this.time >= b.early) {
        this.falseStart(t);
        return;
      }
    }
    switch (this.worldId) {
      case 'slik': {
        rs.sweetT -= dt;
        if (rs.sweetT <= 0 && rs.sweets.length) {
          const s = rs.sweets.shift()!;
          this.showSweet(s);
          rs.sweet = s === 'lollipop' ? null : s;
          rs.sweetT = 0.75 + Math.random() * 0.35;
          if (s === 'lollipop') this.fire();
        }
        break;
      }
      case 'hav': {
        while (rs.nibbles.length && this.time >= rs.nibbles[0]) {
          rs.nibbles.shift();
          rs.lastNibble = this.time;
          this.fish!.dipT = 0.001;
          this.show.audio.play('tick', { vol: 0.4, pitch: 0.7 });
          this.soft.emit(tmp.set(0, 0.2, SIG_Z + 0.2), { count: 8, vel: tmp.clone().set(0, 0.8, 0), spread: 0.8, colors: ['#ffffff', '#bff4ff'], size: [0.08, 0.14], life: [0.3, 0.5], gravity: 4 });
        }
        if (this.time >= rs.signalAt) this.fire();
        break;
      }
      case 'skov': {
        while (rs.turns.length && this.time >= rs.turns[0]) {
          rs.turns.shift();
          const o = this.owl!;
          o.turn = (Math.random() < 0.5 ? -1 : 1) * (0.6 + Math.random() * 0.6);
          o.turnT = 0.6;
        }
        if (this.time >= rs.signalAt) this.fire();
        break;
      }
      default:
        if (this.time >= rs.signalAt) this.fire();
    }
  }

  /** Månen: the numbers count down … and go dark. */
  private countdown3d(): void {
    const rs = this.rs!;
    const left = rs.signalAt - this.time;
    const n = Math.ceil(left);
    if (n !== rs.count && n >= 0) {
      rs.count = n;
      const c = this.countEl;
      if (n > DARK) {
        c.innerHTML = `${n}<small>NEDTÆLLING</small>`;
        c.classList.add('show');
        c.classList.remove('dark');
        this.show.audio.play('beep', { vol: 0.55, pitch: 0.8 + (COUNT_FROM - n) * 0.06 });
      } else if (n > 0) {
        c.innerHTML = `?<small>TÆL SELV!</small>`;
        c.classList.add('show', 'dark');
      }
    }
    if (left <= 0 && !rs.launched) {
      rs.launched = true;
      this.countEl.classList.remove('show', 'dark');
      const r = this.rocket!;
      r.on = true;
      r.vy = 0.5;
      this.show.audio.play('launch', { vol: 0.9 });
      this.show.audio.play('boom', { vol: 0.5, delay: 0.1 });
      this.shake(0.3);
    }
  }

  private resetSignal(): void {
    this.countEl.classList.remove('show', 'dark');
    for (const t of TEAM_IDS) this.buzzers[t].cap.material.emissive.set(CONFIG.teams[t].color);
    if (this.lamp) this.lamp.want = 0;
    if (this.plate) {
      for (const g of Object.values(this.plate.sweets)) g.visible = false;
    }
    if (this.owl) {
      this.owl.wantOpen = 0;
      for (const e of this.owl.eyes) {
        e.material.color.set('#2a1a0e');
        e.material.emissive.set('#000000');
      }
    }
    if (this.fish) {
      this.fish.bite = 0;
      this.fish.dipT = 0;
    }
    if (this.rocket) {
      const r = this.rocket;
      r.on = false;
      r.y = 0;
      r.vy = 0;
      r.ship.position.y = 0;
      r.ship.visible = true;
    }
  }

  private showSweet(s: Sweet): void {
    const p = this.plate!;
    for (const [k, g] of Object.entries(p.sweets)) g.visible = k === s;
    p.popT = 0.001;
    this.show.audio.play('pop', { vol: 0.5, pitch: s === 'lollipop' ? 1.4 : 0.9 + Math.random() * 0.3 });
  }

  private animateSignal(dt: number): void {
    const t = this.time;
    if (this.lamp) {
      const l = this.lamp;
      l.on += (l.want - l.on) * Math.min(1, dt * (l.want ? 30 : 6));
      l.bulb.emissiveIntensity = l.on * 7;
      l.shade.emissiveIntensity = l.on * 0.9;
      l.light.intensity = l.on * 24;
      l.cone.material.opacity = l.on * 0.09;
    }
    if (this.plate) {
      const p = this.plate;
      if (p.popT > 0) {
        p.popT = Math.min(1, p.popT + dt / 0.3);
        const s = 1 + Math.sin(p.popT * Math.PI) * 0.35;
        for (const g of Object.values(p.sweets)) g.scale.setScalar(s * (p.popT < 0.15 ? p.popT / 0.15 : 1));
        if (p.popT >= 1) p.popT = 0;
      }
      p.root.rotation.y = Math.sin(t * 0.7) * 0.15;
    }
    if (this.owl) {
      const o = this.owl;
      o.open += (o.wantOpen - o.open) * Math.min(1, dt * 22);
      for (const e of o.eyes) {
        e.scale.y = 0.08 + o.open * 0.92;
        e.material.emissiveIntensity = o.open * 2.6;
      }
      if (o.turnT > 0) {
        o.turnT -= dt;
        o.head.rotation.y = o.turn * Math.sin(Math.max(0, o.turnT / 0.6) * Math.PI);
      } else o.head.rotation.y *= 0.9;
      o.head.position.y = 2.75 + Math.sin(t * 2) * 0.02;
    }
    if (this.fish) {
      const f = this.fish;
      let y = 0.14 + Math.sin(t * 2.2) * 0.025;
      if (f.dipT > 0) {
        f.dipT = Math.min(1, f.dipT + dt / 0.45);
        y -= Math.sin(f.dipT * Math.PI * 2) ** 2 * 0.12;
        if (f.dipT >= 1) f.dipT = 0;
      }
      if (f.bite > 0) {
        f.bite = Math.min(1, f.bite + dt / 0.15);
        y -= f.bite * 0.75;
      }
      f.bobber.position.y = y;
      f.rod.rotation.x = 0.62 + (f.bite > 0 ? 0.28 * f.bite : 0) + Math.sin(t * 1.3) * 0.01;
      // the line from the tip of the rod to the bobber
      f.tip.set(0, 2.6, 0).applyEuler(f.rod.rotation).add(f.rod.position);
      const b = f.bobber.position;
      const mid = tmp.copy(f.tip).add(b).multiplyScalar(0.5);
      f.line.position.copy(mid);
      const d = f.tip.distanceTo(b);
      f.line.scale.set(1, d, 1);
      f.line.lookAt(f.line.parent!.localToWorld(b.clone()));
      f.line.rotateX(Math.PI / 2);
    }
    if (this.rocket) {
      const r = this.rocket;
      if (r.on) {
        r.vy += dt * 9;
        r.y += r.vy * dt;
        r.ship.position.y = r.y;
        const base = tmp.set(0, r.y + 0.2, SIG_Z - 0.4);
        this.glow.emit(base, { count: 4, jitter: 0.15, vel: tmp.clone().set(0, -6, 0), spread: 1.6, colors: ['#fff2b8', '#ffb300', '#ff6a00'], size: [0.25, 0.45], life: [0.25, 0.5] });
        if (r.y < 4) this.soft.emit(tmp.set(0, 0.3, SIG_Z - 0.4), { count: 3, jitter: 0.4, vel: tmp.clone().set(0, 0.6, 0), spread: 2.5, colors: ['#c9cbd3', '#9a9ca6', '#e6e7ec'], size: [0.5, 0.9], life: [1, 2], drag: 1.5, grow: 2.2 });
        if (r.y > 60) r.ship.visible = false;
      }
    }
    for (const t of TEAM_IDS) {
      const b = this.buzzers[t];
      if (b.t > 0) b.t = Math.max(0, b.t - dt * 2.5);
      b.cap.position.y = 1.13 - (b.t > 0.6 ? 0.07 : b.t * 0.1);
      b.cap.material.emissiveIntensity = 0.25 + b.t * 2.4;
    }
  }

  private animateDuelists(dt: number): void {
    const rs = this.rs;
    for (const f of this.duelists) {
      const p = this.poseT[f.team];
      const tense = rs && (rs.stage === 'set' || rs.stage === 'steady' || rs.stage === 'go' || rs.stage === 'count');
      f.pose.ready = tense || (rs?.stage === 'ready' && rs.ready[f.team]) ? 1 : 0;
      if (p.slam > 0) p.slam = Math.min(0.999, p.slam + dt / 0.5);
      f.pose.slam = p.slam > 0 && p.slam < 0.999 ? p.slam : 0;
      if (p.fall > 0) p.fall = Math.min(1, p.fall + dt / 0.6);
      f.pose.fall = p.fall;
      if (p.dizzy > 0) {
        p.dizzy += dt;
        f.pose.dizzy = p.dizzy < 1.6 ? p.dizzy : 0;
      } else f.pose.dizzy = 0;
      const won = (this.phase === 'won' || this.phase === 'outro') && f.team === this.winner;
      if (p.cheer > 0 || won) {
        p.cheer += dt;
        f.pose.cheer = won || p.cheer < 1.8 ? p.cheer : 0;
      } else f.pose.cheer = 0;
      if (f.pose.cheer || f.pose.dizzy || f.pose.fall) f.pose.ready = 0;
      // stand still, facing the other player
      f.vx = 0;
      f.vz = 0;
    }
  }

  protected onAbort(): void {
    const rs = this.rs;
    this.rs = null;
    this.matchup?.remove();
    this.countEl.classList.remove('show');
    rs?.resolve(null);
  }
}

/** 0.312 → "0,312 s" */
function secs(s: number, digits = 3): string {
  return `${s.toFixed(digits).replace('.', ',')} s`;
}
