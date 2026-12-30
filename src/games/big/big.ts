import '../../styles/big.css';
import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import type { WorldId } from '../../content/boards.ts';
import { VERDEN, VERDEN_TEKST } from '../../content/spil/verdener.ts';
import type { TrackName } from '../../engine/audio.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import type { Show } from '../../engine/show.ts';
import { otherTeam } from '../../engine/state.ts';
import { ease, el, esc, pick } from '../../engine/util.ts';
import { ArcadeGame, type Player } from '../arcade/arcade.ts';
import type { GameCell } from '../common.ts';
import type { Hero, Shot, Stage } from '../worlds/kit.ts';
import { WORLDS, makeWorld, type World } from '../worlds/world.ts';
import { Cells, type CellsOpts } from './cells.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What round 2's big games add to the arcade games' base: a world to play in,
//  a flight through it before the game, and the one who lives there – who
//  watches the game and joins in when it suits them.
// ─────────────────────────────────────────────────────────────────────────────

const MUSIC: Record<WorldId, TrackName> = { stue: 'groove', slik: 'disko', skov: 'tension', hav: 'groove', maane: 'synthwave' };

const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();

/** Which world a big game is played in (`?world=` in the address wins, for tests). */
export const worldOf = (cell: GameCell): WorldId => (new URLSearchParams(location.search).get('world') as WorldId | null) ?? cell.world ?? 'stue';

export abstract class BigGame extends ArcadeGame {
  protected readonly music: TrackName | null;
  readonly worldId: WorldId;
  protected land!: World;
  /** How big the figures are on a court. */
  protected readonly size: number = 1.45;
  /** The one who lives here joins in (at these shares of the playing time). */
  protected visits: number[] = [0.2, 0.5, 0.78];
  private visiting = false;
  private mark: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> | null = null;
  private tour: Shot[] = [];

  constructor(show: Show, cell: GameCell) {
    super(show, cell);
    this.worldId = worldOf(cell);
    this.music = MUSIC[this.worldId];
  }

  enter(): void {
    super.enter();
    this.layer.classList.add('big');
  }

  // ═════════════════════════════ the world ═════════════════════════════

  /** Build the world around a court of half sizes hx × hz (call it first in build()). `change`: another set than the world's own. */
  protected makeStage(o: { hx: number; hz: number; shadows?: number; change?: (s: Stage) => Stage }): World {
    const own = WORLDS[this.worldId].stage;
    const stage = o.change ? o.change(own) : own;
    const w = makeWorld(this.worldId, {
      renderer: this.show.stage.renderer,
      seed: 7 + this.row,
      extent: 46,
      stage: true,
      turn: stage.turn,
      shadows: o.shadows ?? Math.max(o.hx, o.hz) + 9,
      heroes: stage.heroes,
      // nothing on the court, and nothing between it and the camera
      free: (x, z, r) => Math.abs(x) > o.hx + 1.5 + r || z < -o.hz - 1.5 - r,
      ground: stage.ground,
    });
    return this.settle(w, stage.tour);
  }

  /** Build the world as a landscape to travel in (the race, the treasure hunt). `tour` = the flight in; the game's own camera comes last. */
  protected makeLand(o: { extent: number; shadows?: number; turn?: number; seed?: number; heroes: Hero[]; tour: Shot[]; free: (x: number, z: number, r: number) => boolean; ground?: (x: number, z: number, base: number) => number }): World {
    const { tour, ...rest } = o;
    return this.settle(makeWorld(this.worldId, { renderer: this.show.stage.renderer, seed: 11 + this.row, stage: false, ...rest }), tour);
  }

  private settle(w: World, tour: Shot[]): World {
    this.land = w;
    this.tour = tour;
    this.view.scene.add(w.root);
    w.shine(this.view.scene, this.view.pipe);
    this.view.exposure = w.theme.exposure;
    for (const c of this.view.cams) c.far = 3200;
    if (w.resident) this.mark = strikeMark(w.resident.reach);
    if (this.mark) this.view.scene.add(this.mark);
    return w;
  }

  /** Put the players' figures into the world (each game places them itself). */
  protected cast(parent: THREE.Object3D = this.view.scene): void {
    for (const p of this.players) {
      p.fig.root.scale.setScalar(this.size);
      p.fig.shadow.visible = false;
      p.fig.beatFree = false;
      parent.add(p.fig.root);
      enableShadows(p.fig.root);
    }
  }

  protected beforeView(cam: THREE.PerspectiveCamera, _index: number): void {
    this.land?.beforeRender(cam);
  }

  protected idle(dt: number): void {
    if (!this.land) return;
    this.land.update(dt);
    const r = this.land.resident;
    if (!r) return;
    const target = this.interest(tmp);
    if (target) r.watch(target);
    if (!this.visiting) r.awake = this.phase === 'play' ? 0.55 : this.phase === 'won' ? 0.8 : 0.3;
    if (this.mark) this.mark.material.uniforms.uTime.value += dt;
    if (this.phase === 'play' && this.visits.length && this.spec.seconds > 0 && this.played > this.visits[0] * this.spec.seconds) {
      this.visits.shift();
      void this.visit();
    }
  }

  /** What the one who lives here looks at: something in the middle of the action. */
  protected interest(out: THREE.Vector3): THREE.Vector3 | null {
    if (this.phase === 'card' || this.phase === 'ready') return null;
    const p = this.players[Math.floor(this.time / 2.5) % this.players.length];
    p.fig.root.getWorldPosition(out);
    out.y += 1.5;
    return out;
  }

  // ═════════════════════════════ the one who lives here ═════════════════════════════

  /** Where a strike comes down: by a player – most often on the team that leads. */
  protected strikeAt(): THREE.Vector3 | null {
    const lead: TeamId = this.score.kids > this.score.adults ? 'kids' : this.score.adults > this.score.kids ? 'adults' : Math.random() < 0.5 ? 'kids' : 'adults';
    const p = pick(this.mates(Math.random() < 0.65 ? lead : otherTeam(lead)));
    const at = new THREE.Vector3();
    p.fig.root.getWorldPosition(at);
    at.y = this.floorAt(at.x, at.z);
    return at;
  }
  /** The height of the floor. */
  protected floorAt(_x: number, _z: number): number {
    return 0;
  }
  /** Somebody stood under it. */
  protected onStruck(_p: Player, _at: THREE.Vector3): void {}
  /** It has landed (before onStruck). */
  protected onStrike(_at: THREE.Vector3, _reach: number): void {}

  private async visit(): Promise<void> {
    const r = this.land.resident;
    if (!r || this.visiting) return;
    const at = this.strikeAt();
    if (!at) return;
    this.visiting = true;
    r.awake = 1;
    const T = VERDEN_TEKST[this.worldId];
    if (this.show.state.firstTime(`world:${this.worldId}:op`)) this.comment(VERDEN[`${this.worldId}_op`], true);
    this.message(T.advarsel, 'warn', 1.5);
    this.sound('whistle', { pitch: 0.7, vol: 0.6 });
    const m = this.mark;
    if (m) m.position.set(at.x, at.y + 0.06, at.z);
    const u = m?.material.uniforms;
    const off = this.onFrame(() => {
      if (u) u.uK.value = r.threat;
    });
    await r.strike(at, () => {
      if (u) u.uK.value = 0;
      if (!this.alive) return;
      this.shake(0.75);
      this.sound('thud', { vol: 1.4, pitch: 0.55 });
      this.sound('boom', { vol: 0.35, pitch: 0.6 });
      this.dust(at, r.reach);
      this.onStrike(at, r.reach);
      if (this.phase !== 'play') return;
      for (const p of this.players) {
        p.fig.root.getWorldPosition(tmp);
        if (Math.hypot(tmp.x - at.x, tmp.z - at.z) < r.reach && tmp.y < at.y + 3) this.onStruck(p, at);
      }
    });
    off();
    this.visiting = false;
  }

  private frames = new Set<() => void>();
  /** Run something every frame until the returned function is called. */
  protected onFrame(fn: () => void): () => void {
    this.frames.add(fn);
    return () => this.frames.delete(fn);
  }

  update(real: number): void {
    super.update(real);
    for (const f of this.frames) f();
    this.cells?.update(real, this.phase === 'play');
  }

  /** A ring of dust along the ground. */
  protected dust(at: THREE.Vector3, r: number, color = '#e9d9c4', n = 34): void {
    this.smoke.floor = at.y;
    for (let i = 0; i < n; i++) {
      const a = (i / n) * Math.PI * 2;
      const v = 3 + Math.random() * 4;
      this.smoke.emit(tmp2.set(at.x + Math.cos(a) * r * 0.5, at.y + 0.3, at.z + Math.sin(a) * r * 0.5), {
        vel: new THREE.Vector3(Math.cos(a) * v, 0.6 + Math.random() * 1.4, Math.sin(a) * v),
        colors: [color],
        life: [0.7, 1.2],
        size: [1.2, 2],
        grow: 2.6,
        drag: 2.4,
      });
    }
  }

  // ═════════════════════════════ the way in ═════════════════════════════

  protected async arrive(): Promise<void> {
    const { audio, state } = this.show;
    const first = state.firstTime(`world:${this.worldId}`);
    const T = VERDEN_TEKST[this.worldId];
    const sign = el('div', 'bg-place', `<div class="n">${[...T.navn].map((c, i) => `<i style="--i:${i}">${esc(c)}</i>`).join('')}</div><div class="u">${esc(T.under)}</div>`);
    this.root.appendChild(sign);
    audio.play('swoosh-up', { vol: 0.6, pitch: 0.7 });
    const { dof } = this.view.pipe;
    const home = this.homeShot;
    const path = first ? this.tour : this.tour.slice(-2);
    const focus = this.onFrame(() => {
      const cam = this.view.cam;
      dof.focus = cam.position.distanceTo(home.look) * 0.98;
      dof.range = 15;
    });
    dof.amount = 0.35;
    if (first) void this.show.kurt.say(VERDEN[this.worldId], { bubble: false });
    await this.fly([...path, home], first ? 6.4 : 2.6, ease.inOutSine);
    focus();
    this.settleFocus();
    this.release(3);
    sign.classList.add('out');
    window.setTimeout(() => sign.remove(), 700);
  }

  /** Everybody's own part of the screen, in the games that split it. */
  private cells: Cells | null = null;

  /** The screen splits: everybody finds their own picture and presses A in it (see cells.ts), and then it can count down. */
  protected async findYourself(o: Omit<CellsOpts, 'able'>): Promise<void> {
    const { input } = this.show;
    // (whoever the host had to go on without at the rules card can't press here either)
    const able = (p: Player): boolean => this.card.pressed(p.team, p.slot) ?? input.kind(p.team, p.slot) !== 'keyboard';
    const cells = (this.cells = new Cells(this.show, this.layer, this.view, this.players, { ...o, able }));
    await cells.whenReady();
    // the last one wants to see their figure cheer as well
    await this.wait(0.8);
    cells.count();
  }
  protected early(p: Player): void {
    this.cells?.press(p);
  }
  protected hurry(): void {
    this.cells?.readyAll();
  }

  /** Sharp on the court, softer far behind it: it looks like a small model. */
  protected settleFocus(amount = 0.4): void {
    const { dof } = this.view.pipe;
    const h = this.homeShot;
    dof.focus = h.pos.length();
    dof.range = 17;
    dof.amount = amount;
  }

  exit(): void {
    this.frames.clear();
    super.exit();
    this.land?.dispose();
  }
}

/** The spot where something is about to come down: a shadow that grows darker, with a red ring closing in. */
export function strikeMark(reach: number): THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial> {
  const m = new THREE.Mesh(
    new THREE.PlaneGeometry(reach * 3.4, reach * 3.4).rotateX(-Math.PI / 2),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -4,
      polygonOffsetUnits: -4,
      uniforms: { uK: { value: 0 }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vP; void main() { vP = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: /* glsl */ `
        varying vec2 vP; uniform float uK; uniform float uTime;
        void main() {
          if (uK <= 0.001) discard;
          float r = length(vP) * 1.7;
          float dark = (1.0 - smoothstep(0.55, 1.05, r)) * 0.55 * uK;
          float R = mix(1.65, 1.0, smoothstep(0.0, 1.0, uK));
          float ring = (1.0 - smoothstep(0.03, 0.075, abs(r - R)));
          float dash = step(0.35, fract(atan(vP.y, vP.x) / 6.2832 * 14.0 + uTime * 0.7));
          float edge = (1.0 - smoothstep(0.02, 0.06, abs(r - 1.0))) * 0.9;
          float a = max(ring * dash, edge) * (0.82 + 0.18 * sin(uTime * 10.0)) * smoothstep(0.0, 0.12, uK);
          vec3 c = mix(vec3(0.0), vec3(2.4, 0.12, 0.1), clamp(a * 1.4, 0.0, 1.0));
          gl_FragColor = vec4(c, max(dark, a));
        }`,
    }),
  );
  m.renderOrder = 2;
  m.frustumCulled = false;
  return m;
}
