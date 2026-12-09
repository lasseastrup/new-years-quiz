import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG, type TeamId } from '../../config.ts';
import { LINES } from '../../content/lines.ts';
import type { WorldId } from '../../content/questions.ts';
import type { Btn } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import type { GameCell } from '../common.ts';
import { canvasTex, lathe, stripeTex } from '../kit.ts';
import { VersusGame, turnTo, type Fighter } from './arena.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KASTEKAMPEN – the court is split down the middle, kids on the left, parents
//  on the right. Run around and press a button to throw: the throw aims by
//  itself at where the other player is heading, so keep changing direction
//  and hide behind the cover. First team to 7 hits wins.
//
//  Stuen: huge pillows · Slikland: marshmallows make you sticky and slow ·
//  Skoven: snowballs, and the snow walls break · Havet: water balloons splash
//  · Månen: rocks fly high over the cover – watch the red rings.
// ─────────────────────────────────────────────────────────────────────────────

const HX = 12;
const HZ = 6.5;
const BODY = 0.6;
const RUN = 7;
const SCALE = 1.3;
/** Where the shot is aimed: at the target's chest. */
const AIM_Y = 1.15;
const HAND_Y = 2.2;

interface ThrowWorld {
  /** Flight time multiplier (pillows are slow). */
  slow: number;
  arc: number;
  /** Extra hit radius (a pillow is big). */
  bonus: number;
  /** Månen: high lobs over the cover, hit where they land. */
  lob: boolean;
  /** Havet: water balloons splash where they land. */
  splash: number;
  /** Slikland: a hit makes you sticky and slow. */
  sticky: boolean;
  /** Skoven: snow walls break after three hits. */
  crumble: boolean;
  run: number;
}

const WORLDS: Record<WorldId, ThrowWorld> = {
  stue: { slow: 1.25, arc: 1.4, bonus: 0.3, lob: false, splash: 0, sticky: false, crumble: false, run: 1 },
  slik: { slow: 1, arc: 1, bonus: 0, lob: false, splash: 0, sticky: true, crumble: false, run: 1 },
  skov: { slow: 1, arc: 1, bonus: 0, lob: false, splash: 0, sticky: false, crumble: true, run: 1 },
  hav: { slow: 1.15, arc: 1.1, bonus: 0, lob: false, splash: 1.8, sticky: false, crumble: false, run: 1 },
  maane: { slow: 1, arc: 1, bonus: 0.75, lob: true, splash: 0, sticky: false, crumble: false, run: 0.92 },
};

const INTRO: Record<WorldId, string> = {
  stue: LINES.throwIntroStue,
  slik: LINES.throwIntroSlik,
  skov: LINES.throwIntroSkov,
  hav: LINES.throwIntroHav,
  maane: LINES.throwIntroMaane,
};

/** Cover on the kids' half (mirrored for the parents, so it's fair). */
const COVER: [number, number][] = [
  [-3.7, -3.1],
  [-7.6, 1.2],
  [-3.9, 3.5],
];

interface Thrower extends Fighter {
  hits: number;
  reload: number;
  /** Stunned after a hit: can't move or throw. */
  stun: number;
  /** Can't be hit again yet. */
  safe: number;
  /** Slikland: sticky and slow. */
  slow: number;
  throwT: number;
  /** A throw on its way out of the hand. */
  release: number;
  botGoal: [number, number];
  botGoalT: number;
  botThrowT: number;
}

interface Cover {
  x: number;
  z: number;
  r: number;
  h: number;
  hp: number;
  root: THREE.Object3D;
  shake: number;
  gone: boolean;
  /** Skoven: the wall gets lower with every hit. */
  sink: number;
}

interface Shot {
  team: TeamId;
  mesh: THREE.Object3D;
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  T: number;
  peak: number;
  spin: THREE.Vector3;
  pos: THREE.Vector3;
  marker: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial> | null;
}

interface Ring {
  mesh: THREE.Mesh<THREE.RingGeometry, THREE.MeshBasicMaterial>;
  t: number;
  r: number;
}

const tmp = new THREE.Vector3();

export class ThrowGame extends VersusGame {
  protected readonly title = 'KASTEKAMPEN 🎯';
  private w: ThrowWorld;
  private throwers: Thrower[] = [];
  private covers: Cover[] = [];
  private shots: Shot[] = [];
  private rings: Ring[] = [];
  private shotGeo!: THREE.BufferGeometry;
  private shotMat!: Record<TeamId, THREE.Material>;
  private ringGeo = new THREE.RingGeometry(0.82, 1, 40);
  private toWin = CONFIG.games.throwToWin;
  private sudden = false;
  private suddenT = 0;
  private lowSaid = false;
  private firstSaid = false;
  private stars = 0;

  constructor(show: Show, cell: GameCell) {
    super(show, cell, { hx: HX, hz: HZ, cam: { pitch: 40, dist: 29, fov: 36, aim: [0, 0.6, 0.4] } });
    this.w = WORLDS[this.worldId];
    this.ringGeo.rotateX(-Math.PI / 2);
  }

  protected subtitle(): string {
    return `først til ${this.toWin} træffere`;
  }

  protected introLine(): string {
    return INTRO[this.worldId];
  }

  protected rulesLines(): string[] {
    return [LINES.throwRules];
  }

  protected fairLines(): string[] {
    return [LINES.throwFair];
  }

  protected helpHtml(): string {
    return `🕹️ Løb med pinden · <b>tryk på en knap</b> for at kaste`;
  }

  protected results() {
    const [k, a] = this.throwers;
    return { head: '🎯 TRÆFFERE', value: { kids: String(k.hits), adults: String(a.hits) } };
  }

  protected winLine(team: TeamId | null): string {
    return team === 'kids' ? LINES.throwWinKids : team === 'adults' ? LINES.throwWinAdults : LINES.throwTie;
  }

  protected outroLine(): string {
    return LINES.throwOutro;
  }

  // ═════════════════════════════ the court ═════════════════════════════

  protected buildCourt(): void {
    const id = this.worldId;
    const W = HX * 2 + 1;
    const D = HZ * 2 + 1;
    const floor = new THREE.Mesh(new THREE.BoxGeometry(W, 0.14, D), new THREE.MeshStandardMaterial({ map: floorTex(id, W, D), roughness: id === 'maane' ? 0.55 : 0.9, metalness: id === 'maane' ? 0.3 : 0 }));
    floor.position.y = -0.05;
    this.court.add(floor);
    this.lines();
    this.divider();
    for (const [x, z] of COVER) {
      this.addCover(x, z);
      this.addCover(-x, z);
    }
    if (id === 'skov') {
      // two old pine trees at the back: they never break
      for (const s of [-1, 1]) this.addTree(s * 10.2, -4.9);
    }
    this.shotKit();
    const kids = this.makeFighter('kids', -9.5, 0.8, SCALE) as Thrower;
    const adults = this.makeFighter('adults', 9.5, 0.8, SCALE) as Thrower;
    for (const f of [kids, adults]) {
      Object.assign(f, { hits: 0, reload: 0, stun: 0, safe: 0, slow: 0, throwT: 0, release: 0, botGoal: [f.x, f.z], botGoalT: 0, botThrowT: 1 });
      this.throwers.push(f);
    }
    for (const t of TEAM_IDS) this.setScore(t, '0', false);
    this.setMid(fmt(CONFIG.games.throwSeconds));
  }

  /** White lines round the court and down the middle (glowing on the Moon). */
  private lines(): void {
    const moon = this.worldId === 'maane';
    const mat = moon ? new THREE.MeshBasicMaterial({ color: new THREE.Color('#46e8ff').multiplyScalar(2.2) }) : new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 });
    const add = (w: number, d: number, x: number, z: number) => {
      const m = new THREE.Mesh(new THREE.BoxGeometry(w, 0.04, d), mat);
      m.position.set(x, 0.035, z);
      this.court.add(m);
    };
    const t = 0.16;
    add(HX * 2 + t, t, 0, -HZ);
    add(HX * 2 + t, t, 0, HZ);
    add(t, HZ * 2, -HX, 0);
    add(t, HZ * 2, HX, 0);
  }

  /** The low line down the middle that nobody may cross. */
  private divider(): void {
    const id = this.worldId;
    const g = new THREE.Group();
    this.court.add(g);
    const len = HZ * 2;
    if (id === 'stue') {
      // a long row of dominoes
      const geo = new RoundedBoxGeometry(0.18, 0.62, 0.36, 2, 0.05);
      const n = Math.floor(len / 0.62);
      const im = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 }), n);
      const m = new THREE.Matrix4();
      const cols = ['#ff4d6d', '#ffd23f', '#3d8bff', '#2fd15a', '#a66bff'];
      const c = new THREE.Color();
      for (let i = 0; i < n; i++) {
        m.makeTranslation(0, 0.31, -len / 2 + 0.31 + i * 0.62);
        im.setMatrixAt(i, m);
        im.setColorAt(i, c.set(cols[i % cols.length]));
      }
      g.add(im);
    } else if (id === 'slik') {
      // candy-cane posts with a licorice rope
      const tex = stripeTex(['#ff2d55', '#ffffff'], 8, 'd');
      tex.repeat.set(1, 2);
      const post = new THREE.CylinderGeometry(0.1, 0.1, 0.9, 12);
      const mat = new THREE.MeshStandardMaterial({ map: tex, roughness: 0.35 });
      for (let z = -len / 2; z <= len / 2 + 0.01; z += 1.625) {
        const p = new THREE.Mesh(post, mat);
        p.position.set(0, 0.45, z);
        g.add(p);
      }
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, len, 8), new THREE.MeshStandardMaterial({ color: '#1a0f14', roughness: 0.3 }));
      rope.rotation.x = Math.PI / 2;
      rope.position.y = 0.72;
      g.add(rope);
    } else if (id === 'skov') {
      // a fallen log
      const bark = canvasTex(256, 64, (c, w, h) => {
        c.fillStyle = '#8a6038';
        c.fillRect(0, 0, w, h);
        for (let i = 0; i < 70; i++) {
          c.fillStyle = Math.random() < 0.5 ? '#5e3d20' : '#b08456';
          c.fillRect(Math.random() * w, Math.random() * h, 20 + Math.random() * 60, 2 + Math.random() * 3);
        }
      });
      const log = new THREE.Mesh(new THREE.CylinderGeometry(0.32, 0.36, len + 0.6, 14), new THREE.MeshStandardMaterial({ map: bark, roughness: 0.95 }));
      log.rotation.x = Math.PI / 2;
      log.position.y = 0.3;
      g.add(log);
      const snow = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.22, len + 0.4, 10, 1, false, -Math.PI / 2, Math.PI), new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 }));
      snow.rotation.x = -Math.PI / 2; // the half-cylinder on top
      snow.position.y = 0.5;
      g.add(snow);
    } else if (id === 'hav') {
      // a rope with buoys
      const rope = new THREE.Mesh(new THREE.CylinderGeometry(0.045, 0.045, len, 8), new THREE.MeshStandardMaterial({ color: '#d8c49a', roughness: 0.9 }));
      rope.rotation.x = Math.PI / 2;
      rope.position.y = 0.3;
      g.add(rope);
      const ball = new THREE.SphereGeometry(0.2, 14, 10);
      const red = new THREE.MeshStandardMaterial({ color: '#ff3b3b', roughness: 0.4 });
      const white = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.4 });
      let k = 0;
      for (let z = -len / 2; z <= len / 2 + 0.01; z += 1.3) {
        const b = new THREE.Mesh(ball, k++ % 2 ? white : red);
        b.position.set(0, 0.3, z);
        g.add(b);
      }
    } else {
      // a laser fence
      const beam = new THREE.Mesh(new THREE.BoxGeometry(0.07, 0.07, len), new THREE.MeshBasicMaterial({ color: new THREE.Color('#ff3df0').multiplyScalar(2.4) }));
      beam.position.y = 0.32;
      g.add(beam);
      const post = new THREE.CylinderGeometry(0.14, 0.18, 0.5, 12);
      const grey = new THREE.MeshStandardMaterial({ color: '#9aa0b4', metalness: 0.6, roughness: 0.35 });
      for (const z of [-len / 2 - 0.2, len / 2 + 0.2]) {
        const p = new THREE.Mesh(post, grey);
        p.position.set(0, 0.25, z);
        g.add(p);
      }
    }
  }

  private addCover(x: number, z: number): void {
    const id = this.worldId;
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const r = 0.95;
    let h = 1.6;
    if (id === 'stue') {
      // a pile of toy blocks
      const geo = new RoundedBoxGeometry(0.8, 0.8, 0.8, 2, 0.08);
      const cols = ['#ff4d6d', '#ffd23f', '#3d8bff', '#2fd15a', '#ff9f1c', '#a66bff'];
      const spots: [number, number, number][] = [
        [-0.42, 0.4, -0.25],
        [0.42, 0.4, -0.25],
        [0, 0.4, 0.45],
        [0, 1.2, 0],
      ];
      spots.forEach(([bx, by, bz], i) => {
        const b = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: cols[(i + Math.abs(Math.round(x * 3 + z))) % cols.length], roughness: 0.45 }));
        b.position.set(bx, by, bz);
        b.rotation.y = (i * 0.7 + x) % 1;
        root.add(b);
      });
    } else if (id === 'slik') {
      // a big gumdrop
      const col = ['#ff3b6b', '#2fd15a', '#a66bff', '#ff9f1c', '#ffd23f'][Math.abs(Math.round(x * 2 + z * 3)) % 5];
      const prof: [number, number][] = [];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        prof.push([1.0 * Math.cos(t * Math.PI * 0.5) ** 0.55, t * 1.5]);
      }
      const gd = new THREE.Mesh(lathe(prof, 28), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.5, clearcoat: 0.6, sheen: 1, sheenColor: new THREE.Color('#ffffff') }));
      root.add(gd);
      h = 1.5;
    } else if (id === 'skov') {
      // a snow wall, long side towards the other team
      const wall = new THREE.Mesh(new RoundedBoxGeometry(0.8, 1.55, 2.0, 3, 0.28), new THREE.MeshStandardMaterial({ color: '#f4f9ff', roughness: 0.85 }));
      wall.position.y = 0.72;
      root.add(wall);
      h = 1.5;
    } else if (id === 'hav') {
      // a sandcastle
      const sand = new THREE.MeshStandardMaterial({ map: sandTex(), roughness: 1 });
      const base = new THREE.Mesh(new THREE.CylinderGeometry(0.82, 0.95, 0.8, 18), sand);
      base.position.y = 0.4;
      root.add(base);
      const tower = new THREE.CylinderGeometry(0.2, 0.24, 0.55, 10);
      for (let i = 0; i < 4; i++) {
        const a = (i / 4) * Math.PI * 2 + 0.4;
        const t = new THREE.Mesh(tower, sand);
        t.position.set(Math.cos(a) * 0.58, 1.05, Math.sin(a) * 0.58);
        root.add(t);
      }
      const keep = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.36, 0.9, 12), sand);
      keep.position.y = 1.2;
      root.add(keep);
      const flag = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.22), new THREE.MeshStandardMaterial({ color: '#ff3b3b', side: THREE.DoubleSide }));
      flag.position.set(0.17, 2.0, 0);
      root.add(flag);
      const pole = new THREE.Mesh(new THREE.CylinderGeometry(0.015, 0.015, 0.6, 5), new THREE.MeshStandardMaterial({ color: '#ffffff' }));
      pole.position.y = 1.85;
      root.add(pole);
      h = 1.6;
    } else {
      // a moon boulder
      const geo = new THREE.IcosahedronGeometry(1, 1);
      const p = geo.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < p.count; i++) {
        const k = 0.82 + (Math.sin(p.getX(i) * 7.1 + x) * Math.cos(p.getZ(i) * 5.3 + z) * 0.5 + 0.5) * 0.3;
        p.setXYZ(i, p.getX(i) * k, p.getY(i) * k * 0.8, p.getZ(i) * k);
      }
      geo.computeVertexNormals();
      const rock = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#9a9ca6', roughness: 0.95, flatShading: true }));
      rock.position.y = 0.55;
      root.add(rock);
      h = 1.4;
    }
    this.court.add(root);
    this.covers.push({ x, z, r, h, hp: this.w.crumble ? 3 : Infinity, root, shake: 0, gone: false, sink: 0 });
  }

  private addTree(x: number, z: number): void {
    const root = new THREE.Group();
    root.position.set(x, 0, z);
    const trunk = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.28, 1.2, 10), new THREE.MeshStandardMaterial({ color: '#5b3a1e', roughness: 0.95 }));
    trunk.position.y = 0.6;
    root.add(trunk);
    const green = new THREE.MeshStandardMaterial({ color: '#2e6b3d', roughness: 0.85 });
    const snow = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8 });
    [1.0, 0.8, 0.58].forEach((s, i) => {
      const cone = new THREE.Mesh(new THREE.ConeGeometry(1.2 * s, 1.6 * s, 14), green);
      cone.position.y = 1.4 + i * 0.95;
      root.add(cone);
      const cap = new THREE.Mesh(new THREE.ConeGeometry(0.7 * s, 0.6 * s, 14), snow);
      cap.position.y = 1.4 + i * 0.95 + 0.55 * s;
      root.add(cap);
    });
    this.court.add(root);
    this.covers.push({ x, z, r: 0.75, h: 4, hp: Infinity, root, shake: 0, gone: false, sink: 0 });
  }

  /** What they throw. */
  private shotKit(): void {
    const id = this.worldId;
    const col = (t: TeamId) => CONFIG.teams[t].color;
    if (id === 'stue') {
      this.shotGeo = new RoundedBoxGeometry(0.9, 0.34, 0.68, 2, 0.15);
      this.shotMat = { kids: new THREE.MeshStandardMaterial({ color: new THREE.Color(col('kids')).lerp(new THREE.Color('#ffffff'), 0.3), roughness: 0.9 }), adults: new THREE.MeshStandardMaterial({ color: new THREE.Color(col('adults')).lerp(new THREE.Color('#ffffff'), 0.3), roughness: 0.9 }) };
    } else if (id === 'slik') {
      this.shotGeo = new THREE.CylinderGeometry(0.27, 0.27, 0.42, 16);
      this.shotMat = { kids: new THREE.MeshStandardMaterial({ color: '#fff4f8', roughness: 0.95 }), adults: new THREE.MeshStandardMaterial({ color: '#ffc2dc', roughness: 0.95 }) };
    } else if (id === 'skov') {
      this.shotGeo = new THREE.IcosahedronGeometry(0.28, 2);
      const m = new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.8, emissive: '#5a6a80', emissiveIntensity: 0.25 });
      this.shotMat = { kids: m, adults: m };
    } else if (id === 'hav') {
      this.shotGeo = new THREE.SphereGeometry(0.3, 16, 12);
      this.shotGeo.scale(1, 1.2, 1);
      this.shotMat = {
        kids: new THREE.MeshPhysicalMaterial({ color: col('kids'), roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.88 }),
        adults: new THREE.MeshPhysicalMaterial({ color: col('adults'), roughness: 0.15, clearcoat: 1, transparent: true, opacity: 0.88 }),
      };
    } else {
      this.shotGeo = new THREE.DodecahedronGeometry(0.32);
      this.shotMat = {
        kids: new THREE.MeshStandardMaterial({ color: '#d9dbe3', emissive: col('kids'), emissiveIntensity: 1.6, roughness: 0.6, flatShading: true }),
        adults: new THREE.MeshStandardMaterial({ color: '#d9dbe3', emissive: col('adults'), emissiveIntensity: 1.6, roughness: 0.6, flatShading: true }),
      };
    }
  }

  // ═════════════════════════════ the game ═════════════════════════════

  protected async play(): Promise<void> {
    await this.countdown('KAST!');
  }

  protected tick(dt: number): void {
    const playing = this.phase === 'play';
    for (const f of this.throwers) this.moveThrower(f, dt);
    this.updateShots(dt);
    this.updateCovers(dt);
    this.updateRings(dt);
    if (this.worldId === 'skov') this.snowfall(dt);

    if (playing) {
      const left = CONFIG.games.throwSeconds - this.playTime;
      if (this.sudden) {
        this.suddenT += dt;
        this.setMid('⚡', 'sudden');
        if (this.suddenT > 20) this.end(null, LINES.throwTimeUp);
      } else {
        this.setMid(fmt(Math.max(0, left)), left <= 10 ? 'low' : '');
        if (left <= 10 && !this.lowSaid) {
          this.lowSaid = true;
          this.show.audio.setMusic('tension');
          this.show.audio.setIntensity(1);
          this.comment(LINES.vsLowTime, true);
        }
        if (left <= 0) {
          const [k, a] = this.throwers;
          if (k.hits === a.hits) {
            this.sudden = true;
            this.message('NÆSTE TRÆFFER VINDER! ⚡', 'good', 2.4);
            this.comment(LINES.throwSudden, true);
            this.show.audio.play('drumroll', { vol: 0.6 });
          } else this.end(k.hits > a.hits ? 'kids' : 'adults', LINES.throwTimeUp);
        }
      }
    }
    if (this.phase === 'won' || this.phase === 'outro') {
      for (const f of this.throwers) {
        if (f.team === this.winner || this.winner === null) f.pose.cheer = this.time;
      }
    }
  }

  private other(f: Thrower): Thrower {
    return this.throwers[f.team === 'kids' ? 1 : 0];
  }

  private moveThrower(f: Thrower, dt: number): void {
    const playing = this.phase === 'play';
    f.reload = Math.max(0, f.reload - dt);
    f.safe = Math.max(0, f.safe - dt);
    f.slow = Math.max(0, f.slow - dt);
    let ix = 0;
    let iz = 0;
    if (f.stun > 0) {
      f.stun -= dt;
      f.pose.dizzy = 1 + (0.9 - f.stun);
      if (this.stars++ % 3 === 0) {
        const a = this.time * 9;
        this.glow.emit(tmp.set(f.x + Math.cos(a) * 0.6, f.y + 3.9, f.z + Math.sin(a) * 0.6), { count: 1, colors: ['#ffd23f', '#ffffff'], size: [0.25, 0.4], life: [0.3, 0.5], gravity: 0 });
      }
    } else {
      f.pose.dizzy = 0;
      if (playing || this.phase === 'won' || this.phase === 'outro') {
        if (f.bot) [ix, iz] = this.botInput(f, dt);
        else {
          const s = this.show.input.stick(f.team);
          ix = s.x;
          iz = s.y;
        }
        const m = Math.hypot(ix, iz);
        if (m > 1) [ix, iz] = [ix / m, iz / m];
      }
    }
    if (this.phase === 'won' || this.phase === 'outro') [ix, iz] = [ix * 0.4, iz * 0.4];
    const top = RUN * this.w.run * (f.slow > 0 ? 0.5 : 1);
    this.steer(f, ix, iz, top, dt);
    if (Math.hypot(f.vx, f.vz) < 0.6 && f.stun <= 0) {
      // standing still: face the other player
      const o = this.other(f);
      f.yaw = turnTo(f.yaw, Math.atan2(o.x - f.x, o.z - f.z), dt * 8);
    }
    const side = f.team === 'kids' ? -1 : 1;
    this.pushOut(f, this.covers.filter((c) => !c.gone), BODY);
    if (side < 0) this.clampTo(f, -HX + 0.7, -0.9, -HZ + 0.7, HZ - 0.7);
    else this.clampTo(f, 0.9, HX - 0.7, -HZ + 0.7, HZ - 0.7);
    // on the Moon you bounce along
    f.y = this.worldId === 'maane' ? Math.abs(Math.sin(f.phase * 0.5)) * 0.55 * f.moving : 0;
    // the throw animation, and the shot leaving the hand
    if (f.throwT > 0) {
      f.throwT += dt / 0.34;
      f.pose.throw = f.throwT;
      if (f.throwT >= 1) {
        f.throwT = 0;
        f.pose.throw = 0;
      }
    }
    if (f.release > 0) {
      f.release -= dt;
      if (f.release <= 0) this.launch(f);
    }
    f.hidden = f.safe > 0 && f.stun <= 0 && Math.floor(this.time * 12) % 2 === 0;
    // sticky goo
    if (f.slow > 0 && Math.random() < dt * 14) {
      this.soft.emit(tmp.set(f.x, 0.3, f.z), { count: 1, jitter: 0.4, vel: tmp.clone().set(0, 0.4, 0), colors: ['#ff8fc8', '#ffd0ec'], size: [0.25, 0.4], life: [0.4, 0.7] });
    }
  }

  protected press(team: TeamId, btn: Btn): void {
    if (!['A', 'B', 'X', 'Y', 'RB', 'RT', 'LB', 'LT'].includes(btn)) return;
    this.tryThrow(this.throwers[team === 'kids' ? 0 : 1]);
  }

  private tryThrow(f: Thrower): void {
    if (this.phase !== 'play' || f.reload > 0 || f.stun > 0 || f.release > 0) return;
    f.reload = CONFIG.fairness.throwReload[f.team];
    f.throwT = 0.001;
    f.release = 0.13;
    const o = this.other(f);
    f.yaw = Math.atan2(o.x - f.x, o.z - f.z);
    this.show.audio.play('whoosh', { vol: 0.35, pitch: 1.5 + Math.random() * 0.3 });
  }

  /** The shot leaves the hand, aimed at where the other player is heading. */
  private launch(f: Thrower): void {
    if (this.phase !== 'play' && this.phase !== 'won') return;
    const o = this.other(f);
    const w = this.w;
    const from = new THREE.Vector3(f.x + Math.sin(f.yaw) * 0.5, HAND_Y + f.y, f.z + Math.cos(f.yaw) * 0.5);
    const d0 = Math.hypot(o.x - f.x, o.z - f.z);
    let T: number;
    let peak: number;
    if (w.lob) {
      T = 0.9 + d0 * 0.025;
      peak = 3.6 + d0 * 0.18;
    } else {
      T = (0.42 + d0 * 0.03) * w.slow;
      peak = (0.35 + d0 * 0.025) * w.arc;
    }
    const lead = w.lob ? 0.8 : 1;
    const side = o.team === 'kids' ? -1 : 1;
    const tx = THREE.MathUtils.clamp(o.x + o.vx * T * lead, side < 0 ? -HX : 0.6, side < 0 ? -0.6 : HX);
    const tz = THREE.MathUtils.clamp(o.z + o.vz * T * lead, -HZ, HZ);
    const to = new THREE.Vector3(tx, w.lob ? 0 : AIM_Y, tz);
    const mesh = new THREE.Mesh(this.shotGeo, this.shotMat[f.team]);
    mesh.position.copy(from);
    this.court.add(mesh);
    let marker: Shot['marker'] = null;
    if (w.lob) {
      marker = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color: '#ff3b3b', transparent: true, opacity: 0, depthWrite: false }));
      const r = CONFIG.fairness.throwHitbox[o.team] + w.bonus;
      marker.scale.setScalar(r);
      marker.position.set(tx, 0.06, tz);
      this.court.add(marker);
    }
    this.shots.push({
      team: f.team,
      mesh,
      from,
      to,
      t: 0,
      T,
      peak,
      spin: new THREE.Vector3(Math.random() * 10 - 5, Math.random() * 10 - 5, Math.random() * 10 - 5),
      pos: from.clone(),
      marker,
    });
  }

  private updateShots(dt: number): void {
    const w = this.w;
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i];
      s.t += dt;
      const u = s.t / s.T;
      // straight line plus an arc (keeps going past the target and drops to the floor if it misses)
      s.pos.lerpVectors(s.from, s.to, u);
      s.pos.y += 4 * s.peak * u * (1 - u);
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      if (Math.random() < 0.7) this.glow.emit(s.pos, { count: 1, colors: [CONFIG.teams[s.team].color], size: [0.16, 0.26], life: [0.2, 0.35] });
      if (s.marker) {
        s.marker.material.opacity = Math.min(0.9, 0.25 + u * 0.75) * (0.75 + 0.25 * Math.sin(this.time * 18));
      }
      const target = this.throwers[s.team === 'kids' ? 1 : 0];
      const hitR = CONFIG.fairness.throwHitbox[target.team] + w.bonus;
      let done = false;
      if (!w.lob) {
        // into cover?
        for (const c of this.covers) {
          if (c.gone) continue;
          if (s.pos.y < c.h * (1 - c.sink * 0.28) && Math.hypot(s.pos.x - c.x, s.pos.z - c.z) < c.r + 0.15) {
            this.hitCover(c, s);
            done = true;
            break;
          }
        }
        // the target?
        if (!done && target.safe <= 0 && s.pos.y < target.y + 2.9 && Math.hypot(s.pos.x - target.x, s.pos.z - target.z) < hitR) {
          this.splat(s);
          this.hit(target, s.team);
          done = true;
        }
      }
      // the floor
      if (!done && s.pos.y <= 0.12 && u > 0.5) {
        this.splat(s);
        if (w.lob && target.safe <= 0 && Math.hypot(s.pos.x - target.x, s.pos.z - target.z) < hitR) this.hit(target, s.team);
        if (w.splash && target.safe <= 0 && Math.hypot(s.pos.x - target.x, s.pos.z - target.z) < w.splash) this.hit(target, s.team);
        done = true;
      }
      if (!done && (u > 3 || Math.abs(s.pos.x) > HX + 6)) done = true;
      if (done) {
        this.court.remove(s.mesh);
        if (s.marker) {
          this.court.remove(s.marker);
          s.marker.material.dispose();
        }
        this.shots.splice(i, 1);
      }
    }
  }

  /** A shot bursts: feathers, sugar, snow, water or moon dust. */
  private splat(s: Shot): void {
    const id = this.worldId;
    const p = s.pos;
    const a = this.show.audio;
    const team = CONFIG.teams[s.team].color;
    if (id === 'stue') {
      this.soft.emit(p, { count: 26, jitter: 0.25, vel: tmp.set(0, 2.5, 0), spread: 3.2, colors: ['#ffffff', '#fff6e8', team], size: [0.14, 0.26], life: [0.8, 1.6], gravity: 1.2, drag: 2.2 });
      a.play('bump', { vol: 0.55, pitch: 0.8 });
    } else if (id === 'slik') {
      this.soft.emit(p, { count: 22, jitter: 0.2, vel: tmp.set(0, 2, 0), spread: 3, colors: ['#ffffff', '#ffd0ec', '#ff8fc8'], size: [0.16, 0.3], life: [0.4, 0.8], gravity: 6, drag: 1.5 });
      a.play('pop', { vol: 0.6, pitch: 0.8 });
    } else if (id === 'skov') {
      this.soft.emit(p, { count: 30, jitter: 0.2, vel: tmp.set(0, 2.2, 0), spread: 3.4, colors: ['#ffffff', '#eaf3ff'], size: [0.12, 0.26], life: [0.4, 0.9], gravity: 7, drag: 1.2 });
      a.play('thud', { vol: 0.55, pitch: 1.6 });
    } else if (id === 'hav') {
      this.soft.emit(p, { count: 34, jitter: 0.2, vel: tmp.set(0, 3.5, 0), spread: 3.8, colors: ['#bff4ff', '#7fd7ff', '#ffffff', team], size: [0.12, 0.24], life: [0.4, 0.8], gravity: 12, drag: 0.8 });
      a.play('pop', { vol: 0.7, pitch: 0.55 });
      a.play('whoosh', { vol: 0.35, pitch: 0.6 });
      if (p.y < 0.5) this.ring(p.x, p.z, this.w.splash, '#bff4ff');
    } else {
      this.soft.emit(p, { count: 26, jitter: 0.3, vel: tmp.set(0, 1.5, 0), spread: 2.6, colors: ['#9a9ca6', '#c9cbd3'], size: [0.25, 0.45], life: [0.8, 1.5], gravity: 1.5, drag: 1.4 });
      this.glow.emit(p, { count: 18, vel: tmp.set(0, 2, 0), spread: 3, colors: [team, '#ffffff'], size: [0.14, 0.24], life: [0.3, 0.6], gravity: 2 });
      a.play('thud', { vol: 0.7, pitch: 0.7 });
      this.ring(p.x, p.z, 1.6, team);
    }
  }

  private hitCover(c: Cover, s: Shot): void {
    this.splat(s);
    c.shake = 0.3;
    if (!this.w.crumble || c.hp === Infinity) return;
    c.hp--;
    c.sink = 3 - c.hp;
    if (c.hp <= 0) {
      c.gone = true;
      this.soft.emit(tmp.set(c.x, 0.8, c.z), { count: 70, jitter: 0.7, vel: tmp.clone().set(0, 3, 0), spread: 3.5, colors: ['#ffffff', '#eaf3ff', '#d6e6ff'], size: [0.18, 0.36], life: [0.6, 1.2], gravity: 8, drag: 1 });
      this.show.audio.play('shatter', { vol: 0.5, pitch: 0.7 });
      this.popAt(c.x, 2, c.z, 'BUM!', 'info');
    }
  }

  private hit(target: Thrower, by: TeamId): void {
    if (this.phase !== 'play' || target.safe > 0) return;
    const thrower = this.throwers[by === 'kids' ? 0 : 1];
    thrower.hits++;
    target.stun = 0.9;
    target.safe = 1.9;
    target.vx *= 0.2;
    target.vz *= 0.2;
    target.throwT = 0;
    target.release = 0;
    if (this.w.sticky) target.slow = 2.6;
    this.setScore(by, String(thrower.hits));
    this.popAt(target.x, 3.6, target.z, 'TRÆF!', 'good');
    this.shake(0.25);
    const a = this.show.audio;
    a.play('kick', { vol: 0.7 });
    a.play('coin', { vol: 0.45, delay: 0.05 });
    this.show.input.rumble(target.team, 0.9, 0.9, 300);
    this.show.input.rumble(by, 0.3, 0.5, 120);
    if (!this.lowSaid && !this.sudden) this.show.audio.setIntensity(0.5 + (0.5 * Math.max(...this.throwers.map((t) => t.hits))) / this.toWin);
    if (this.sudden || thrower.hits >= this.toWin) {
      this.end(by);
      return;
    }
    if (!this.firstSaid) {
      this.firstSaid = true;
      this.comment(LINES.throwFirst, true);
    } else if (thrower.hits === this.toWin - 1) {
      this.comment(by === 'kids' ? LINES.throwOneMoreKids : LINES.throwOneMoreAdults, true);
    } else {
      this.comment(by === 'kids' ? LINES.throwHitKids : LINES.throwHitAdults);
    }
  }

  private updateCovers(dt: number): void {
    for (const c of this.covers) {
      if (c.gone) {
        if (c.root.visible) {
          c.root.scale.y = Math.max(0.01, c.root.scale.y - dt * 4);
          if (c.root.scale.y <= 0.02) c.root.visible = false;
        }
        continue;
      }
      if (c.shake > 0) c.shake = Math.max(0, c.shake - dt);
      const k = c.shake / 0.3;
      c.root.rotation.z = Math.sin(this.time * 50) * 0.06 * k;
      if (c.sink) c.root.scale.y += (1 - c.sink * 0.28 - c.root.scale.y) * Math.min(1, dt * 10);
    }
  }

  private ring(x: number, z: number, r: number, color: string): void {
    const mesh = new THREE.Mesh(this.ringGeo, new THREE.MeshBasicMaterial({ color, transparent: true, opacity: 0.8, depthWrite: false }));
    mesh.position.set(x, 0.07, z);
    this.court.add(mesh);
    this.rings.push({ mesh, t: 0, r });
  }

  private updateRings(dt: number): void {
    for (let i = this.rings.length - 1; i >= 0; i--) {
      const g = this.rings[i];
      g.t += dt / 0.45;
      g.mesh.scale.setScalar(0.3 + (g.r - 0.3) * Math.min(1, g.t * 1.4));
      g.mesh.material.opacity = 0.8 * (1 - g.t);
      if (g.t >= 1) {
        this.court.remove(g.mesh);
        g.mesh.material.dispose();
        this.rings.splice(i, 1);
      }
    }
  }

  private snowfall(dt: number): void {
    const n = Math.random() < dt * 60 ? 2 : 1;
    for (let i = 0; i < n; i++) {
      this.soft.emit(tmp.set(Math.random() * 44 - 22, 13, Math.random() * 30 - 20), { count: 1, vel: new THREE.Vector3(0.4, -1.7, 0), spread: 0.35, colors: ['#ffffff', '#eef5ff'], size: [0.1, 0.2], life: [7, 9] });
    }
  }

  // ═════════════════════════════ bots (testing) ═════════════════════════════

  private botInput(f: Thrower, dt: number): [number, number] {
    const side = f.team === 'kids' ? -1 : 1;
    f.botGoalT -= dt;
    const [gx, gz] = f.botGoal;
    if (f.botGoalT <= 0 || Math.hypot(gx - f.x, gz - f.z) < 0.5) {
      f.botGoalT = 0.6 + Math.random() * 1.6;
      const mine = this.covers.filter((c) => !c.gone && Math.sign(c.x) === side && c.h < 3);
      if (mine.length && Math.random() < 0.45) {
        const c = mine[Math.floor(Math.random() * mine.length)];
        f.botGoal = [c.x + side * (c.r + 1), c.z + (Math.random() - 0.5)];
      } else {
        f.botGoal = [side * (1.5 + Math.random() * (HX - 2.5)), (Math.random() * 2 - 1) * (HZ - 1)];
      }
    }
    f.botThrowT -= dt;
    if (f.botThrowT <= 0 && f.reload <= 0) {
      this.tryThrow(f);
      f.botThrowT = 0.35 + Math.random() * 1.1;
    }
    const dx = f.botGoal[0] - f.x;
    const dz = f.botGoal[1] - f.z;
    const d = Math.hypot(dx, dz);
    return d > 0.3 ? [dx / d, dz / d] : [0, 0];
  }

  exit(): void {
    super.exit();
    this.shotGeo.dispose();
    for (const t of TEAM_IDS) this.shotMat[t].dispose();
    this.ringGeo.dispose();
  }
}

// ───────────────────────────── textures ─────────────────────────────

function fmt(t: number): string {
  const s = Math.ceil(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

function sandTex(): THREE.CanvasTexture {
  return canvasTex(128, 128, (c, w, h) => {
    c.fillStyle = '#e6c88e';
    c.fillRect(0, 0, w, h);
    for (let i = 0; i < 900; i++) {
      c.fillStyle = ['#d4b06f', '#f2dcaa', '#c9a463'][i % 3];
      c.fillRect(Math.random() * w, Math.random() * h, 2, 2);
    }
  });
}

/** The court floor of each world. */
function floorTex(id: WorldId, W: number, D: number): THREE.CanvasTexture {
  const px = 40;
  return canvasTex(Math.round(W * px), Math.round(D * px), (c, w, h) => {
    const u = px;
    if (id === 'stue') {
      // soft foam puzzle mats
      const cols = ['#ff8fa3', '#ffd166', '#8fd3ff', '#9ef0b0', '#c3a6ff', '#ffb38a'];
      const s = 2.5 * u;
      for (let y = 0, j = 0; y < h; y += s, j++) {
        for (let x = 0, i = 0; x < w; x += s, i++) {
          c.fillStyle = cols[(i + j * 2) % cols.length];
          c.fillRect(x, y, s, s);
          c.fillStyle = 'rgba(255,255,255,.18)';
          c.fillRect(x + 6, y + 6, s - 12, s - 12);
          c.fillStyle = cols[(i + 1 + j * 2) % cols.length];
          c.beginPath();
          c.arc(x + s, y + s / 2, s * 0.12, 0, Math.PI * 2);
          c.fill();
        }
      }
      c.strokeStyle = 'rgba(60, 30, 50, .25)';
      c.lineWidth = 3;
      for (let x = 0; x < w; x += s) c.strokeRect(x, -2, s, h + 4);
      for (let y = 0; y < h; y += s) c.strokeRect(-2, y, w + 4, s);
    } else if (id === 'slik') {
      // a giant chocolate bar
      c.fillStyle = '#4a2716';
      c.fillRect(0, 0, w, h);
      const s = 1.8 * u;
      for (let y = 0; y < h; y += s) {
        for (let x = 0; x < w; x += s) {
          c.fillStyle = '#6b3b22';
          c.fillRect(x + 8, y + 8, s - 16, s - 16);
          c.fillStyle = '#82502f';
          c.fillRect(x + 14, y + 14, s - 28, s - 28);
          c.fillStyle = 'rgba(255, 220, 190, .18)';
          c.fillRect(x + 14, y + 14, s - 28, 6);
        }
      }
    } else if (id === 'skov') {
      c.fillStyle = '#f2f7ff';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 2600; i++) {
        c.fillStyle = Math.random() < 0.5 ? 'rgba(200, 216, 240, .55)' : 'rgba(255,255,255,.9)';
        c.beginPath();
        c.arc(Math.random() * w, Math.random() * h, 1 + Math.random() * 4, 0, Math.PI * 2);
        c.fill();
      }
    } else if (id === 'hav') {
      c.fillStyle = '#ecd29b';
      c.fillRect(0, 0, w, h);
      for (let i = 0; i < 9000; i++) {
        c.fillStyle = ['#dcbd80', '#f7e6c0', '#d2b070', '#fff3d6'][i % 4];
        c.fillRect(Math.random() * w, Math.random() * h, 2, 2);
      }
      // a few shells
      for (let i = 0; i < 26; i++) {
        c.fillStyle = ['#ffffff', '#ffd6c9', '#fff0d0'][i % 3];
        c.beginPath();
        c.ellipse(Math.random() * w, Math.random() * h, 5, 4, Math.random() * 3, 0, Math.PI * 2);
        c.fill();
      }
    } else {
      // metal floor plates of a moon base
      c.fillStyle = '#5b606e';
      c.fillRect(0, 0, w, h);
      const s = 2 * u;
      for (let y = 0; y < h; y += s) {
        for (let x = 0; x < w; x += s) {
          const g = c.createLinearGradient(x, y, x + s, y + s);
          g.addColorStop(0, '#6c7180');
          g.addColorStop(1, '#4f5462');
          c.fillStyle = g;
          c.fillRect(x + 3, y + 3, s - 6, s - 6);
          c.fillStyle = '#3a3e49';
          for (const [rx, ry] of [[10, 10], [s - 10, 10], [10, s - 10], [s - 10, s - 10]]) {
            c.beginPath();
            c.arc(x + rx, y + ry, 3, 0, Math.PI * 2);
            c.fill();
          }
        }
      }
    }
    // the middle line
    c.fillStyle = id === 'maane' ? 'rgba(255, 61, 240, .5)' : 'rgba(255,255,255,.75)';
    c.fillRect(w / 2 - 3, 0, 6, h);
  });
}
