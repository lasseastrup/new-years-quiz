import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG, type TeamId } from '../../config.ts';
import { LINES } from '../../content/lines.ts';
import type { WorldId } from '../../content/questions.ts';
import type { Btn } from '../../engine/input.ts';
import type { Show } from '../../engine/show.ts';
import { el } from '../../engine/util.ts';
import type { GameCell } from '../common.ts';
import { at, canvasTex, lathe, merge } from '../kit.ts';
import { VersusGame, type Fighter } from './arena.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  FARVEKAMPEN – everything you walk on turns your team's colour. The team
//  with the most of the court painted when time runs out wins. Paint bombs
//  splash a big circle, lightning gives turbo.
//
//  Stuen: a plain floor · Slikland: icing on a cookie, gumdrops in the way ·
//  Skoven: flowers grow where you paint, mud slows you down · Havet: waves
//  wash the paint off the back rows · Månen: press a button to jump – the
//  landing splashes paint all around.
// ─────────────────────────────────────────────────────────────────────────────

const NX = 22;
const NZ = 12;
const S = 1.1;
const HX = (NX * S) / 2;
const HZ = (NZ * S) / 2;
const BODY = 0.6;
const RUN = 6.8;
const BRUSH = 0.95;
const BOMB_R = 2.7;
const SCALE = 1.3;

interface PaintWorld {
  tile: string;
  grout: string;
  /** Colour variation of the unpainted tiles. */
  vary: number;
}

const WORLDS: Record<WorldId, PaintWorld> = {
  stue: { tile: '#efe4d2', grout: '#a88e6c', vary: 0.03 },
  slik: { tile: '#fff4fa', grout: '#c88a4c', vary: 0.02 },
  skov: { tile: '#86c35c', grout: '#4b7a33', vary: 0.08 },
  hav: { tile: '#f1dcaa', grout: '#c9ad74', vary: 0.04 },
  maane: { tile: '#a9abb6', grout: '#555865', vary: 0.06 },
};

const INTRO: Record<WorldId, string> = {
  stue: LINES.paintIntroStue,
  slik: LINES.paintIntroSlik,
  skov: LINES.paintIntroSkov,
  hav: LINES.paintIntroHav,
  maane: LINES.paintIntroMaane,
};

const MUD = '#6b4a2b';

interface Painter extends Fighter {
  code: 1 | 2;
  turbo: number;
  jumpCd: number;
  botGoal: [number, number];
  botGoalT: number;
  botJumpT: number;
  splashT: number;
}

interface Pickup {
  kind: 'bomb' | 'turbo';
  x: number;
  z: number;
  root: THREE.Group;
  t: number;
}

const tmp = new THREE.Vector3();
const tmpM = new THREE.Matrix4();
const tmpQ = new THREE.Quaternion();
const tmpS = new THREE.Vector3();
const tmpC = new THREE.Color();
const ONE = new THREE.Vector3(1, 1, 1);
const scaleM = new THREE.Matrix4();

export class PaintGame extends VersusGame {
  protected readonly title = 'FARVEKAMPEN 🎨';
  private w: PaintWorld;
  private painters: Painter[] = [];
  private tiles!: THREE.InstancedMesh;
  /** 0 = unpainted, 1 = kids, 2 = parents, −1 = blocked. */
  private owner = new Int8Array(NX * NZ);
  private mud = new Uint8Array(NX * NZ);
  private pop = new Float32Array(NX * NZ);
  private animating = new Set<number>();
  private base: THREE.Color[] = [];
  private count = [0, 0, 0];
  private paintable = NX * NZ;
  private solids: { x: number; z: number; r: number }[] = [];
  private pickups: Pickup[] = [];
  private pickupT = 5;
  private flowers: THREE.InstancedMesh | null = null;
  private flowerAt: (THREE.Matrix4 | null)[] = [];
  private flowerGrow = new Float32Array(NX * NZ);
  private wave: { mesh: THREE.Mesh; t: number; warned: boolean; next: number; washed: boolean; sea: number } | null = null;
  private bar!: { k: HTMLElement; a: HTMLElement };
  private lowSaid = false;
  private tickSound = 0;
  private pickupKit!: { bomb: THREE.Group; turbo: THREE.Group };

  constructor(show: Show, cell: GameCell) {
    super(show, cell, { hx: HX, hz: HZ, cam: { pitch: 52, dist: 25, fov: 38, aim: [0, 0, -0.2] } });
    this.w = WORLDS[this.worldId];
  }

  protected subtitle(): string {
    return `mal mest på ${CONFIG.games.paintSeconds} sekunder`;
  }

  protected introLine(): string {
    return INTRO[this.worldId];
  }

  protected rulesLines(): string[] {
    return [LINES.paintRules];
  }

  protected fairLines(): string[] {
    return [LINES.paintFair];
  }

  protected helpHtml(): string {
    return this.worldId === 'maane' ? `🕹️ Løb med pinden · <b>tryk på en knap</b> for at hoppe` : `🕹️ Løb med pinden – <b>alt, hvad I rører, bliver jeres farve</b>`;
  }

  protected results() {
    return { head: '🎨 MALET', value: { kids: `${this.pct(1)} %`, adults: `${this.pct(2)} %` } };
  }

  protected winLine(team: TeamId | null): string {
    return team === 'kids' ? LINES.paintWinKids : team === 'adults' ? LINES.paintWinAdults : LINES.paintTie;
  }

  protected outroLine(): string {
    return LINES.paintOutro;
  }

  private pct(code: 1 | 2): number {
    return Math.round((this.count[code] / this.paintable) * 100);
  }

  // ═════════════════════════════ the court ═════════════════════════════

  protected buildCourt(): void {
    const id = this.worldId;
    const w = this.w;
    const slab = new THREE.Mesh(new THREE.BoxGeometry(NX * S + 0.7, 0.2, NZ * S + 0.7), new THREE.MeshStandardMaterial({ color: w.grout, roughness: 0.9 }));
    slab.position.y = -0.14;
    this.court.add(slab);

    // where the mud is (Skoven) and what's in the way (Slikland) – the same for both teams, turned round
    if (id === 'skov') {
      for (const [x0, x1, z0, z1] of [[4, 6, 2, 5]]) {
        for (let ix = x0; ix <= x1; ix++)
          for (let iz = z0; iz <= z1; iz++) {
            this.mud[this.idx(ix, iz)] = 1;
            this.mud[this.idx(NX - 1 - ix, NZ - 1 - iz)] = 1;
          }
      }
    }
    if (id === 'slik') {
      for (const [ix, iz] of [
        [6, 3],
        [8, 8],
      ]) {
        this.addGumdrop(ix, iz);
        this.addGumdrop(NX - 1 - ix, NZ - 1 - iz);
      }
    }

    const geo = new RoundedBoxGeometry(S * 0.93, 0.16, S * 0.93, 2, 0.045);
    this.tiles = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: id === 'slik' ? 0.35 : 0.7 }), NX * NZ);
    const c = new THREE.Color();
    for (let iz = 0; iz < NZ; iz++) {
      for (let ix = 0; ix < NX; ix++) {
        const i = this.idx(ix, iz);
        c.set(this.mud[i] ? MUD : w.tile).offsetHSL(0, 0, (Math.random() * 2 - 1) * w.vary);
        this.base[i] = c.clone();
        this.tiles.setColorAt(i, c);
        this.setTile(i, 0);
      }
    }
    this.court.add(this.tiles);
    if (id === 'skov') this.buildFlowers();
    if (id === 'hav') this.buildWave();
    this.paintable = this.owner.reduce((n, o) => n + (o === -1 ? 0 : 1), 0);
    this.buildPickups();

    const kids = this.makeFighter('kids', -HX + 2.2, 0, SCALE) as Painter;
    const adults = this.makeFighter('adults', HX - 2.2, 0, SCALE) as Painter;
    for (const f of [kids, adults]) {
      Object.assign(f, { code: f.team === 'kids' ? 1 : 2, turbo: 0, jumpCd: 0, botGoal: [f.x, f.z], botGoalT: 0, botJumpT: 2 + Math.random() * 2, splashT: 0 });
      this.painters.push(f);
    }
    // the bar under the scoreboard: how much each team has
    const bar = el('div', 'vs-bar', '<i class="k"></i><i class="a"></i><b></b>');
    bar.style.setProperty('--kids', CONFIG.teams.kids.color);
    bar.style.setProperty('--adults', CONFIG.teams.adults.color);
    this.ui.appendChild(bar);
    this.caption.classList.add('paint');
    this.bar = { k: bar.querySelector('.k')!, a: bar.querySelector('.a')! };
    this.updateScore();
    this.setMid(fmt(CONFIG.games.paintSeconds));
  }

  private idx(ix: number, iz: number): number {
    return iz * NX + ix;
  }

  private tileX(ix: number): number {
    return (ix - (NX - 1) / 2) * S;
  }

  private tileZ(iz: number): number {
    return (iz - (NZ - 1) / 2) * S;
  }

  /** Position and squash of one tile (pop = 0..1 bounce after being painted). */
  private setTile(i: number, pop: number): void {
    const ix = i % NX;
    const iz = Math.floor(i / NX);
    const hidden = this.owner[i] === -1;
    const sy = hidden ? 0.001 : 1 + Math.sin(pop * Math.PI) * 1.6;
    const sxz = hidden ? 0.001 : 1 + Math.sin(pop * Math.PI) * 0.06;
    tmpS.set(sxz, sy, sxz);
    tmpM.compose(tmp.set(this.tileX(ix), -0.02 + (sy - 1) * 0.08, this.tileZ(iz)), tmpQ.identity(), tmpS);
    this.tiles.setMatrixAt(i, tmpM);
    this.tiles.instanceMatrix.needsUpdate = true;
  }

  private addGumdrop(ix: number, iz: number): void {
    const x = this.tileX(ix);
    const z = this.tileZ(iz);
    const col = ['#ff3b6b', '#2fd15a', '#a66bff', '#ffd23f'][(ix + iz) % 4];
    const prof: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const t = i / 12;
      prof.push([0.95 * Math.cos(t * Math.PI * 0.5) ** 0.55, t * 1.45]);
    }
    const g = new THREE.Mesh(lathe(prof, 26), new THREE.MeshPhysicalMaterial({ color: col, roughness: 0.5, clearcoat: 0.6, sheen: 1, sheenColor: new THREE.Color('#ffffff') }));
    g.position.set(x, 0, z);
    this.court.add(g);
    this.solids.push({ x, z, r: 0.9 });
    this.owner[this.idx(ix, iz)] = -1;
  }

  /** Skoven: a flower may grow on every other tile once it's painted. */
  private buildFlowers(): void {
    const stem = at(new THREE.CylinderGeometry(0.025, 0.03, 0.42, 5), 0, 0.21, 0);
    const petals: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * Math.PI * 2;
      petals.push(new THREE.SphereGeometry(0.1, 8, 6).scale(1, 0.45, 1).translate(Math.cos(a) * 0.11, 0.44, Math.sin(a) * 0.11));
    }
    const head = merge(stem, ...petals, at(new THREE.SphereGeometry(0.07, 8, 6), 0, 0.46, 0));
    this.flowers = new THREE.InstancedMesh(head, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), NX * NZ);
    const zero = new THREE.Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < NX * NZ; i++) {
      this.flowers.setMatrixAt(i, zero);
      this.flowers.setColorAt(i, tmpC.set('#ffffff'));
      if (Math.random() < 0.55 && !this.mud[i]) {
        const ix = i % NX;
        const iz = Math.floor(i / NX);
        const m = new THREE.Matrix4().compose(
          new THREE.Vector3(this.tileX(ix) + (Math.random() - 0.5) * 0.5, 0.06, this.tileZ(iz) + (Math.random() - 0.5) * 0.5),
          new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(0, 1, 0), Math.random() * 6),
          ONE,
        );
        this.flowerAt[i] = m;
      } else this.flowerAt[i] = null;
    }
    this.court.add(this.flowers);
  }

  /** Havet: a wave rolls in over the back of the court now and then. */
  private buildWave(): void {
    // a sheet of water with a foamy front edge (canvas top = the sea end, bottom = the front)
    const foam = canvasTex(512, 256, (c, w, h) => {
      const g = c.createLinearGradient(0, 0, 0, h);
      g.addColorStop(0, 'rgba(30, 140, 190, 0)');
      g.addColorStop(0.25, 'rgba(40, 165, 205, .5)');
      g.addColorStop(0.72, 'rgba(100, 210, 232, .78)');
      g.addColorStop(0.86, 'rgba(225, 250, 255, .95)');
      g.addColorStop(1, 'rgba(255, 255, 255, 1)');
      c.fillStyle = g;
      c.fillRect(0, 0, w, h);
      // ripples
      for (let i = 0; i < 70; i++) {
        c.fillStyle = `rgba(255, 255, 255, ${0.12 + Math.random() * 0.2})`;
        c.beginPath();
        c.ellipse(Math.random() * w, h * (0.2 + Math.random() * 0.6), 20 + Math.random() * 70, 1.5 + Math.random() * 2, 0, 0, Math.PI * 2);
        c.fill();
      }
      // foam along the front
      for (let i = 0; i < 700; i++) {
        c.fillStyle = `rgba(255, 255, 255, ${0.5 + Math.random() * 0.5})`;
        c.beginPath();
        c.arc(Math.random() * w, h * (1 - Math.pow(Math.random(), 2.5) * 0.3), 1 + Math.random() * 3.5, 0, Math.PI * 2);
        c.fill();
      }
      // a ragged front edge, and soft ends
      c.globalCompositeOperation = 'destination-out';
      for (let x = 0; x < w; x += 6 + Math.random() * 10) {
        c.beginPath();
        c.arc(x, h + 2, 3 + Math.random() * 9, 0, Math.PI * 2);
        c.fill();
      }
      c.globalCompositeOperation = 'destination-in';
      const side = c.createLinearGradient(0, 0, w, 0);
      side.addColorStop(0, 'rgba(0,0,0,0)');
      side.addColorStop(0.12, 'rgba(0,0,0,1)');
      side.addColorStop(0.88, 'rgba(0,0,0,1)');
      side.addColorStop(1, 'rgba(0,0,0,0)');
      c.fillStyle = side;
      c.fillRect(0, 0, w, h);
    });
    // 1 deep, from z = -1 (the sea end) to 0 (the front): stretched as the water runs up
    const geo = new THREE.PlaneGeometry(NX * S + 16, 1);
    geo.rotateX(-Math.PI / 2);
    geo.translate(0, 0, -0.5);
    const mesh = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: foam, transparent: true, depthWrite: false }));
    mesh.position.y = 0.26;
    mesh.renderOrder = 2;
    mesh.visible = false;
    this.court.add(mesh);
    this.wave = { mesh, t: -1, warned: false, next: 10, washed: false, sea: this.gw.water?.position.y ?? 0 };
  }

  private buildPickups(): void {
    const bomb = new THREE.Group();
    const ball = new THREE.Mesh(new THREE.SphereGeometry(0.42, 20, 14), new THREE.MeshStandardMaterial({ color: '#1d1a26', roughness: 0.25, metalness: 0.3 }));
    ball.position.y = 0.42;
    bomb.add(ball);
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.42, 0.05, 8, 24), new THREE.MeshStandardMaterial({ color: '#ff4dd2', emissive: '#ff4dd2', emissiveIntensity: 0.8 }));
    band.position.y = 0.42;
    band.rotation.x = Math.PI / 2;
    bomb.add(band);
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.12, 0.14, 0.14, 10), new THREE.MeshStandardMaterial({ color: '#8d8a99', metalness: 0.6, roughness: 0.4 }));
    cap.position.y = 0.88;
    bomb.add(cap);
    const fuse = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.3, 6), new THREE.MeshStandardMaterial({ color: '#c9a46b' }));
    fuse.position.set(0.06, 1.06, 0);
    fuse.rotation.z = -0.4;
    bomb.add(fuse);

    const turbo = new THREE.Group();
    const s = new THREE.Shape();
    const pts: [number, number][] = [
      [0.12, 0.7],
      [-0.32, 0.02],
      [-0.02, 0.02],
      [-0.16, -0.7],
      [0.34, 0.08],
      [0.04, 0.08],
      [0.22, 0.7],
    ];
    s.moveTo(...pts[0]);
    for (const p of pts.slice(1)) s.lineTo(...p);
    const bolt = new THREE.Mesh(
      new THREE.ExtrudeGeometry(s, { depth: 0.16, bevelEnabled: true, bevelSize: 0.03, bevelThickness: 0.03, bevelSegments: 2 }),
      new THREE.MeshStandardMaterial({ color: '#ffd23f', emissive: '#ffb300', emissiveIntensity: 1.1, roughness: 0.3 }),
    );
    bolt.geometry.center();
    bolt.position.y = 0.75;
    bolt.scale.setScalar(1.15);
    turbo.add(bolt);
    this.pickupKit = { bomb, turbo };
  }

  // ═════════════════════════════ the game ═════════════════════════════

  protected async play(): Promise<void> {
    await this.countdown('MAL!');
  }

  protected tick(dt: number): void {
    const playing = this.phase === 'play';
    for (const f of this.painters) this.movePainter(f, dt);
    this.separate(BODY);
    if (playing) for (const f of this.painters) if (!f.air) this.brush(f, dt);
    this.updateTiles(dt);
    this.updatePickups(dt, playing);
    if (this.wave) this.updateWave(dt, playing);
    if (playing) {
      const left = CONFIG.games.paintSeconds - this.playTime;
      this.setMid(fmt(Math.max(0, left)), left <= 10 ? 'low' : '');
      if (left <= 10 && !this.lowSaid) {
        this.lowSaid = true;
        this.show.audio.setMusic('tension');
        this.show.audio.setIntensity(1);
        this.comment(LINES.vsLowTime, true);
      }
      if (left <= 0) {
        const [k, a] = [this.count[1], this.count[2]];
        this.end(k === a ? null : k > a ? 'kids' : 'adults', LINES.paintTimeUp);
      }
    }
    if (this.phase === 'won' || this.phase === 'outro') {
      for (const f of this.painters) if (f.team === this.winner || this.winner === null) f.pose.cheer = this.time;
    }
  }

  private movePainter(f: Painter, dt: number): void {
    const active = this.phase === 'play' || this.phase === 'won' || this.phase === 'outro';
    f.turbo = Math.max(0, f.turbo - dt);
    f.jumpCd = Math.max(0, f.jumpCd - dt);
    let ix = 0;
    let iz = 0;
    if (active) {
      if (f.bot) [ix, iz] = this.botInput(f, dt);
      else {
        const s = this.show.input.stick(f.team);
        ix = s.x;
        iz = s.y;
      }
      const m = Math.hypot(ix, iz);
      if (m > 1) [ix, iz] = [ix / m, iz / m];
      if (this.phase !== 'play') [ix, iz] = [ix * 0.4, iz * 0.4];
    }
    const t = this.tileAt(f.x, f.z);
    const inMud = !f.air && t >= 0 && this.mud[t] === 1;
    const top = RUN * CONFIG.fairness.paintSpeed[f.team] * (f.turbo > 0 ? 1.5 : 1) * (inMud ? 0.55 : 1);
    this.steer(f, ix, iz, top, dt, f.air ? 4 : 10);
    this.pushOut(f, this.solids, BODY);
    this.clampTo(f, -HX + 0.5, HX - 0.5, -HZ + 0.5, HZ - 0.5);
    // jumping (Månen)
    if (f.air) {
      f.vy -= this.theme.gravity * dt;
      f.y += f.vy * dt;
      if (f.y <= 0) {
        f.y = 0;
        f.air = false;
        f.vy = 0;
        f.jumpCd = 0.25;
        if (this.phase === 'play') this.splash(f, 2.3);
      }
    }
    if (f.turbo > 0 && Math.random() < dt * 30) {
      this.glow.emit(tmp.set(f.x, f.y + 0.6, f.z), { count: 1, jitter: 0.3, colors: ['#ffd23f', '#ffffff', CONFIG.teams[f.team].color], size: [0.2, 0.32], life: [0.3, 0.5] });
    }
    if (inMud && f.moving > 0.2 && Math.random() < dt * 12) {
      this.soft.emit(tmp.set(f.x, 0.2, f.z), { count: 1, jitter: 0.3, vel: tmp.clone().set(0, 1.5, 0), spread: 1, colors: ['#5a3d22', '#7a5532'], size: [0.18, 0.3], life: [0.3, 0.6], gravity: 6 });
    }
  }

  private tileAt(x: number, z: number): number {
    const ix = Math.floor(x / S + NX / 2);
    const iz = Math.floor(z / S + NZ / 2);
    if (ix < 0 || ix >= NX || iz < 0 || iz >= NZ) return -1;
    return this.idx(ix, iz);
  }

  private brush(f: Painter, dt: number): void {
    const n = this.paintAround(f.x, f.z, BRUSH * CONFIG.fairness.paintBrush[f.team], f.code);
    if (n > 0) {
      f.splashT -= dt;
      if (f.splashT <= 0) {
        f.splashT = 0.08;
        this.soft.emit(tmp.set(f.x, 0.15, f.z), { count: 2, jitter: 0.4, vel: tmp.clone().set(0, 1.6, 0), spread: 1.2, colors: [CONFIG.teams[f.team].color], size: [0.14, 0.24], life: [0.25, 0.45], gravity: 8 });
      }
      this.tickSound -= dt;
      if (this.tickSound <= 0) {
        this.tickSound = 0.09;
        this.show.audio.play('pop', { vol: 0.1, pitch: 1.6 + Math.random() * 0.6 });
      }
    }
  }

  /** Paint every tile whose centre is within r. Returns how many changed colour. */
  private paintAround(x: number, z: number, r: number, code: 1 | 2): number {
    const ix0 = Math.max(0, Math.floor((x - r) / S + NX / 2));
    const ix1 = Math.min(NX - 1, Math.floor((x + r) / S + NX / 2));
    const iz0 = Math.max(0, Math.floor((z - r) / S + NZ / 2));
    const iz1 = Math.min(NZ - 1, Math.floor((z + r) / S + NZ / 2));
    let n = 0;
    for (let iz = iz0; iz <= iz1; iz++) {
      for (let ix = ix0; ix <= ix1; ix++) {
        if (Math.hypot(this.tileX(ix) - x, this.tileZ(iz) - z) > r) continue;
        if (this.paint(this.idx(ix, iz), code)) n++;
      }
    }
    if (n) this.updateScore();
    return n;
  }

  private paint(i: number, code: 0 | 1 | 2): boolean {
    const o = this.owner[i];
    if (o === -1 || o === code) return false;
    this.count[o]--;
    this.count[code]++;
    this.owner[i] = code;
    if (code === 0) tmpC.copy(this.base[i]);
    else {
      tmpC.set(CONFIG.teams[code === 1 ? 'kids' : 'adults'].color).offsetHSL(0, 0, (Math.random() * 2 - 1) * 0.05);
      if (this.mud[i]) tmpC.lerp(new THREE.Color('#5a3d22'), 0.45);
    }
    this.tiles.setColorAt(i, tmpC);
    this.tiles.instanceColor!.needsUpdate = true;
    if (code !== 0) {
      this.pop[i] = 0.001;
      this.animating.add(i);
    } else this.setTile(i, 0);
    if (this.flowers) this.flower(i, code);
    return true;
  }

  private flower(i: number, code: 0 | 1 | 2): void {
    const m = this.flowerAt[i];
    if (!m || !this.flowers) return;
    if (code === 0) {
      this.flowers.setMatrixAt(i, tmpM.makeScale(0, 0, 0));
      this.flowerGrow[i] = 0;
    } else {
      this.flowers.setColorAt(i, tmpC.set(CONFIG.teams[code === 1 ? 'kids' : 'adults'].color).lerp(new THREE.Color('#ffffff'), 0.25));
      this.flowers.instanceColor!.needsUpdate = true;
      if (this.flowerGrow[i] === 0) this.flowerGrow[i] = 0.001;
    }
    this.flowers.instanceMatrix.needsUpdate = true;
  }

  private updateTiles(dt: number): void {
    for (const i of this.animating) {
      this.pop[i] += dt / 0.32;
      if (this.pop[i] >= 1) {
        this.pop[i] = 0;
        this.animating.delete(i);
        this.setTile(i, 0);
      } else this.setTile(i, this.pop[i]);
    }
    if (this.flowers) {
      let dirty = false;
      for (let i = 0; i < NX * NZ; i++) {
        const g = this.flowerGrow[i];
        if (g <= 0 || g >= 1) continue;
        const k = Math.min(1, g + dt / 0.45);
        this.flowerGrow[i] = k;
        const s = ease(k);
        tmpM.copy(this.flowerAt[i]!).multiply(scaleM.makeScale(s, s, s));
        this.flowers.setMatrixAt(i, tmpM);
        dirty = true;
      }
      if (dirty) this.flowers.instanceMatrix.needsUpdate = true;
    }
  }

  private updateScore(): void {
    const k = this.pct(1);
    const a = this.pct(2);
    this.setScore('kids', `${k}<small>%</small>`, false);
    this.setScore('adults', `${a}<small>%</small>`, false);
    this.bar.k.style.width = `${((this.count[1] / this.paintable) * 100).toFixed(1)}%`;
    this.bar.a.style.width = `${((this.count[2] / this.paintable) * 100).toFixed(1)}%`;
  }

  /** A big splat of paint (landing on the Moon, paint bombs). */
  private splash(f: Painter, r: number): void {
    this.paintAround(f.x, f.z, r, f.code);
    const col = CONFIG.teams[f.team].color;
    this.soft.emit(tmp.set(f.x, 0.3, f.z), { count: 40, jitter: 0.4, vel: tmp.clone().set(0, 3, 0), spread: r * 2, colors: [col, '#ffffff'], size: [0.2, 0.4], life: [0.4, 0.8], gravity: 10, drag: 1 });
    this.show.audio.play('thud', { vol: 0.6, pitch: 0.9 });
    this.show.input.rumble(f.team, 0.5, 0.6, 160);
  }

  // ═════════════════════════════ pickups ═════════════════════════════

  private updatePickups(dt: number, playing: boolean): void {
    if (playing) {
      this.pickupT -= dt;
      if (this.pickupT <= 0 && this.pickups.length < 2) {
        this.pickupT = 6 + Math.random() * 2;
        this.spawnPickup();
      }
    }
    for (let i = this.pickups.length - 1; i >= 0; i--) {
      const p = this.pickups[i];
      p.t += dt;
      const s = Math.min(1, p.t * 3);
      p.root.scale.setScalar(ease(s));
      p.root.position.y = 0.25 + Math.sin(p.t * 3) * 0.18;
      p.root.rotation.y = p.t * 2;
      if (p.kind === 'bomb' && Math.random() < dt * 20) this.glow.emit(tmp.set(p.x + 0.1, p.root.position.y + 1.25, p.z), { count: 1, vel: tmp.clone().set(0, 1.2, 0), spread: 1.2, colors: ['#ffd23f', '#ff7a1c', '#ffffff'], size: [0.1, 0.2], life: [0.2, 0.4] });
      if (!playing) continue;
      const f = this.painters.find((q) => Math.hypot(q.x - p.x, q.z - p.z) < 1.15 && q.y < 1.6);
      if (!f) continue;
      this.court.remove(p.root);
      this.pickups.splice(i, 1);
      if (p.kind === 'bomb') {
        this.paintAround(p.x, p.z, BOMB_R, f.code);
        const col = CONFIG.teams[f.team].color;
        this.soft.emit(tmp.set(p.x, 0.6, p.z), { count: 90, jitter: 0.5, vel: tmp.clone().set(0, 5, 0), spread: 6, colors: [col, '#ffffff', col], size: [0.25, 0.5], life: [0.5, 1.1], gravity: 12, drag: 0.8 });
        this.show.audio.play('boom', { vol: 0.7 });
        this.show.audio.play('pop', { vol: 0.5, pitch: 0.6 });
        this.shake(0.35);
        this.popAt(p.x, 2.6, p.z, 'SPLAT! 💣', 'good');
        this.show.input.rumble(f.team, 0.9, 0.9, 300);
        this.comment(LINES.paintBomb);
      } else {
        f.turbo = 4;
        this.show.audio.play('swoosh-up', { vol: 0.6, pitch: 1.3 });
        this.show.audio.play('sparkle', { vol: 0.5 });
        this.popAt(p.x, 2.6, p.z, 'TURBO! ⚡', 'info');
        this.show.input.rumble(f.team, 0.4, 0.7, 200);
        this.comment(LINES.paintTurbo);
      }
    }
  }

  private spawnPickup(): void {
    for (let tries = 0; tries < 40; tries++) {
      const ix = 2 + Math.floor(Math.random() * (NX - 4));
      const iz = 1 + Math.floor(Math.random() * (NZ - 2));
      const i = this.idx(ix, iz);
      if (this.owner[i] === -1) continue;
      const x = this.tileX(ix);
      const z = this.tileZ(iz);
      if (this.painters.some((f) => Math.hypot(f.x - x, f.z - z) < 3.5)) continue;
      if (this.pickups.some((p) => Math.hypot(p.x - x, p.z - z) < 4)) continue;
      const kind = Math.random() < 0.55 ? 'bomb' : 'turbo';
      const root = this.pickupKit[kind].clone();
      root.position.set(x, 0.25, z);
      root.scale.setScalar(0.01);
      this.court.add(root);
      this.pickups.push({ kind, x, z, root, t: 0 });
      this.show.audio.play('pop', { vol: 0.4, pitch: 1.2 });
      return;
    }
  }

  // ═════════════════════════════ the wave (Havet) ═════════════════════════════

  private updateWave(dt: number, playing: boolean): void {
    const wv = this.wave!;
    if (wv.t < 0) {
      if (!playing) return;
      const until = wv.next - this.playTime;
      if (until <= 2 && !wv.warned) {
        wv.warned = true;
        this.message('BØLGEN KOMMER! 🌊', 'warn', 1.8);
        this.comment(LINES.paintWave, true);
        this.show.audio.play('whoosh', { vol: 0.6, pitch: 0.5 });
      }
      if (until <= 0) {
        wv.t = 0;
        wv.washed = false;
        wv.mesh.visible = true;
        this.show.audio.play('whoosh', { vol: 0.9, pitch: 0.35 });
      }
      return;
    }
    wv.t += dt / 2.4;
    // in, wait, out: the sea rises and the foam runs up the beach, 4 rows into the court
    const reach = -HZ + 4 * S;
    const back = -HZ - 4.5;
    const k = wv.t < 0.4 ? ease(wv.t / 0.4) : wv.t < 0.6 ? 1 : 1 - ease((wv.t - 0.6) / 0.4);
    const front = THREE.MathUtils.lerp(back + 0.5, reach + 0.35, k);
    wv.mesh.position.z = front;
    wv.mesh.scale.z = front - back;
    if (this.gw.water) this.gw.water.position.y = wv.sea + k * 1.2;
    if (!wv.washed && wv.t >= 0.4) {
      wv.washed = true;
      let n = 0;
      for (let iz = 0; iz < 4; iz++) for (let ix = 0; ix < NX; ix++) if (this.paint(this.idx(ix, iz), 0)) n++;
      if (n) this.updateScore();
      for (const f of this.painters) if (f.z < reach) f.vz += 6;
      this.soft.emit(tmp.set(0, 0.5, reach), { count: 80, jitter: 0, vel: tmp.clone().set(0, 2.5, 1), spread: 2, colors: ['#ffffff', '#bff4ff'], size: [0.2, 0.4], life: [0.5, 1], gravity: 6 });
      for (let x = -HX; x <= HX; x += 2) this.soft.emit(tmp.set(x, 0.4, reach), { count: 6, jitter: 0.6, vel: tmp.clone().set(0, 2, 0.8), spread: 1.5, colors: ['#ffffff', '#bff4ff'], size: [0.2, 0.4], life: [0.5, 1], gravity: 6 });
    }
    if (wv.t >= 1) {
      wv.t = -1;
      wv.mesh.visible = false;
      if (this.gw.water) this.gw.water.position.y = wv.sea;
      wv.warned = false;
      wv.next = this.playTime + 10;
    }
  }

  // ═════════════════════════════ input + bots ═════════════════════════════

  protected press(team: TeamId, btn: Btn): void {
    if (!['A', 'B', 'X', 'Y'].includes(btn)) return;
    this.jump(this.painters[team === 'kids' ? 0 : 1]);
  }

  private jump(f: Painter): void {
    if (this.worldId !== 'maane' || this.phase !== 'play' || f.air || f.jumpCd > 0) return;
    f.air = true;
    f.vy = 4.7;
    this.show.audio.play('swoosh-up', { vol: 0.35, pitch: 1.4 });
  }

  private botInput(f: Painter, dt: number): [number, number] {
    f.botGoalT -= dt;
    if (f.botGoalT <= 0) {
      f.botGoalT = 0.5 + Math.random() * 0.5;
      const near = this.pickups.find((p) => Math.hypot(p.x - f.x, p.z - f.z) < 7);
      if (near) f.botGoal = [near.x, near.z];
      else {
        // the nearest tile that isn't ours yet (from a random sample)
        let best = Infinity;
        for (let k = 0; k < 36; k++) {
          const i = Math.floor(Math.random() * NX * NZ);
          if (this.owner[i] === -1 || this.owner[i] === f.code) continue;
          const x = this.tileX(i % NX);
          const z = this.tileZ(Math.floor(i / NX));
          const d = Math.hypot(x - f.x, z - f.z) + Math.random() * 3;
          if (d < best && d > 1) {
            best = d;
            f.botGoal = [x, z];
          }
        }
      }
    }
    if (this.worldId === 'maane') {
      f.botJumpT -= dt;
      if (f.botJumpT <= 0) {
        f.botJumpT = 2.5 + Math.random() * 3;
        this.jump(f);
      }
    }
    const dx = f.botGoal[0] - f.x;
    const dz = f.botGoal[1] - f.z;
    const d = Math.hypot(dx, dz);
    return d > 0.25 ? [dx / d, dz / d] : [0, 0];
  }

  exit(): void {
    super.exit();
    // the originals of the pickups were never in the scene
    for (const g of [this.pickupKit.bomb, this.pickupKit.turbo]) {
      g.traverse((o) => {
        const m = o as THREE.Mesh;
        if (!m.isMesh) return;
        m.geometry.dispose();
        (m.material as THREE.Material).dispose();
      });
    }
  }
}

function ease(t: number): number {
  return 1 - Math.pow(1 - t, 3);
}

function fmt(t: number): string {
  const s = Math.ceil(t);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}
