import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import type { SfxName } from '../../engine/audio.ts';
import { Beam } from '../../engine/gfx/beam.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { studio } from '../../engine/gfx/studio.ts';
import type { Script } from '../../engine/script.ts';
import type { Show } from '../../engine/show.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { pick, rand } from '../../engine/util.ts';
import type { World3D } from '../../engine/world.ts';
import { forgetBulbs, LIGHT, onlyLight } from '../../games/final/bulbs.ts';
import { Guests } from '../../games/final/guests.ts';
import type { Rink } from '../../games/final/rink.ts';
import { Stadium } from '../../games/final/stadium.ts';
import { Particles } from '../../games/race/fx.ts';
import { Mats } from '../../games/worlds/kit.ts';
import { OldTown } from '../tivoli/oldtown.ts';
import type { Given } from './awards.ts';
import { Star } from './cast.ts';
import { Drummer } from './drummer.ts';
import { Lens } from './lens.ts';
import { GalaLight } from './lights.ts';
import { Press } from './press.ts';
import { bowTie, carpet, cloth, cup, DESK, desk, Fan, FLOOR, Podium, PODIUM, title } from './set.ts';
import { Tower } from './towers.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE HALL: the stadium after the match, dressed up for a party, with everybody
//  who's there. It keeps all of it going, frame by frame, and knows nothing
//  about what is supposed to happen (ceremony.ts does).
// ─────────────────────────────────────────────────────────────────────────────

const v = new THREE.Vector3();
export const CONFETTI = ['#ff9f1c', '#3d8bff', '#ffd23f', '#ff5a8a', '#7fe0a0', '#ffffff'];
export const SPARKS = ['#ffd36a', '#ff9a2a', '#fff2c0'];
/** (Dark blue: in the night anything brighter looks like cotton.) */
export const SNOW = ['#7a8fd0', '#8fa4e0', '#a4b5ea'];

export class Hall {
  readonly root = new THREE.Group();
  readonly mats = new Mats(0, '#cfe0ff');
  readonly world: World3D;
  readonly stadium: Stadium;
  /** Behind the stands. */
  readonly town: OldTown;
  readonly guests: Guests;
  readonly light: GalaLight;
  readonly lens: Lens;
  readonly podium: Podium;
  readonly fan: Fan;
  readonly towers: Record<TeamId, Tower>;
  readonly press: Press;
  readonly drummer: Drummer;
  readonly title: THREE.Group;
  readonly cup: THREE.Group;
  readonly cloth: THREE.Mesh;
  private readonly carpet: THREE.Object3D;
  private readonly desk: THREE.Object3D;
  readonly stars: Star[];
  readonly glow = new Particles(1600, 'glow', 1, 90);
  readonly bits = new Particles(1800, 'confetti', 1, 60);
  readonly smoke = new Particles(340, 'soft', 0.8, 340);
  /** The light under Zorp's saucer, for whatever has to be fetched (see shine). */
  readonly beam = new Beam('#ffe9a0', 1.7);
  /** What the guests, the crowd and Kurt look at. */
  readonly eyes = new THREE.Vector3(0, 4, -2);
  private readonly tie: THREE.Group;
  private readonly fireworks: number;
  /** What the gold reflects (there's nothing to reflect in a winter night). */
  private readonly studio: THREE.WebGLRenderTarget;
  private readonly gold: THREE.MeshStandardMaterial;
  private t = 0;
  /** Confetti that keeps coming down for a while (pieces per second), and where. */
  private rain = 0;

  constructor(
    readonly show: Show,
    readonly script: Script,
    given: Given[],
  ) {
    const w = (this.world = show.stage.world);
    const { mats, root } = this;
    this.fireworks = w.autoFireworks;
    w.autoFireworks = 0;
    w.shadow.setRange(24);
    w.shadow.focus(new THREE.Vector3(0, 2, -2));
    w.content.add(root);
    this.studio = studio(show.stage.renderer);
    this.gold = mats.get('gold') as THREE.MeshStandardMaterial;
    this.gold.envMap = this.studio.texture;
    this.gold.roughness = 0.3;

    this.stadium = new Stadium(mats, { floor: true });
    this.town = new OldTown(w, false);
    root.add(this.stadium.root, this.town.root);
    // (the rink isn't there tonight, and nobody is going to lift it)
    const noRink = { toWorld: (x: number, y: number, z: number, out: THREE.Vector3) => out.set(x, y, z) } as unknown as Rink;
    this.guests = new Guests(root, mats, noRink, false);
    this.drummer = new Drummer(root, mats, show.state.get('boss.done', false));
    this.light = new GalaLight(w, this.stadium);
    this.lens = new Lens(w.camera, true);
    this.podium = new Podium(mats);
    this.fan = new Fan(mats);
    this.press = new Press(mats);
    this.press.root.position.set(6, FLOOR, 7);
    this.towers = { kids: new Tower(mats, 'kids'), adults: new Tower(mats, 'adults') };
    this.title = title(mats);
    this.title.position.set(0, FLOOR - 4, 8.6);
    this.cup = cup(mats, 4.5);
    this.cloth = cloth(mats, 2.6, 6.6);
    this.cup.visible = this.cloth.visible = false;
    this.podium.lift.add(this.cup, this.cloth);
    root.add(this.podium.root, this.fan.root, this.press.root, this.towers.kids.root, this.towers.adults.root, this.title, (this.carpet = carpet(mats)), (this.desk = desk(mats)));
    this.stars = given.map((g) => new Star(show.state, mats, g, root));
    for (const t of TEAM_IDS) {
      const team = this.stars.filter((s) => s.team === t);
      for (const s of team) s.of = team.length;
    }
    Object.assign(this.beam.mesh.material, LIGHT);
    this.beam.mesh.userData.noShadow = true;
    this.beam.mesh.frustumCulled = false;
    this.beam.opacity = 0;
    root.add(this.beam.mesh, this.glow.points, this.bits.points, this.smoke.points);
    this.smoke.floor = this.bits.floor = FLOOR;
    enableShadows(root);

    const k = show.kurt3d;
    k.reset();
    k.root.visible = true;
    this.tie = bowTie(mats);
    this.tie.position.set(0, 1.33, 0.44);
    this.tie.scale.setScalar(1.35);
    k.body.add(this.tie);
    this.kurtHome();
    onlyLight(w.content);
  }

  /** Behind his desk. */
  kurtHome(turn = 0): void {
    const k = this.show.kurt3d.root;
    k.position.set(DESK.x - Math.sin(0.42) * 0.55, FLOOR + 0.5, DESK.z - Math.cos(0.42) * 0.55);
    k.rotation.set(0, 0.42 + turn, 0);
  }

  /** Everything that has been put on the stage for the prizes is carried off it. */
  strip(): void {
    for (const o of [this.podium.root, this.fan.root, this.towers.kids.root, this.towers.adults.root, this.title, this.carpet, this.desk]) o.visible = false;
    this.beam.opacity = 0;
    this.stadium.openSky();
  }

  sound(n: SfxName, o: { vol?: number; pitch?: number; delay?: number } = {}): void {
    this.show.audio.play(n, o);
  }
  /** Everything shakes: the picture and the controllers. */
  thump(k: number, ms = 220): void {
    this.lens.shake(k);
    for (const t of TEAM_IDS) for (const s of [0, 1] as const) this.show.input.rumble(t, Math.min(1, k * 1.2), Math.min(1, k), ms, s);
  }

  // ── things that fly about ──

  /** A shower of paper from a place. */
  confetti(x: number, y: number, z: number, n = 90, colors = CONFETTI, up = 9): void {
    this.bits.emit(v.set(x, y, z), { count: Math.round(n * Math.min(1, quality.tier.density + 0.2)), jitter: 0.4, spread: 5.5, vel: new THREE.Vector3(0, up, 0), colors, size: [0.16, 0.34], life: [2.6, 4.8], gravity: -4.2, drag: 1.5 });
  }
  /** Two fountains of sparks, one on each side of the podium. */
  fountains(dt: number, k = 1): void {
    for (const s of [-1, 1]) {
      const n = Math.max(1, Math.round(dt * 150 * k));
      this.glow.emit(v.set(s * 5.3, FLOOR + 0.5, PODIUM.z + 1.5), { count: n, jitter: 0.12, spread: 1.7, vel: new THREE.Vector3(0, 9.5 * (0.7 + 0.3 * k), 0), colors: SPARKS, size: [0.1, 0.26], life: [0.5, 1.15], gravity: -9, drag: 0.4 });
    }
  }
  puff(x: number, y: number, z: number, o: { n?: number; size?: number; colors?: string[]; up?: number; wide?: number } = {}): void {
    const { n = 14, size = 1.6, colors = ['#8f8ab4', '#a9a4cc', '#6f6b98'], up = 1.4, wide = 2.4 } = o;
    this.smoke.emit(v.set(x, y, z), { count: n, jitter: 0.5, spread: wide, vel: new THREE.Vector3(0, up, 0), colors, size: [size * 0.6, size * 1.3], life: [0.9, 2.0], gravity: 0.2, drag: 1.8, grow: 1.9 });
  }
  sparks(x: number, y: number, z: number, n = 40, k = 7, colors = SPARKS): void {
    this.glow.emit(v.set(x, y, z), { count: n, jitter: 0.2, spread: k, colors, size: [0.12, 0.34], life: [0.35, 0.95], gravity: -6, drag: 1.6 });
  }
  /** It rains paper over the whole stage for so many seconds. */
  party(secs: number): void {
    this.rain = Math.max(this.rain, secs);
  }
  /** Fireworks over the stadium. */
  rockets(n: number, over = 2.4, colors?: string[]): void {
    for (let i = 0; i < n; i++) {
      const at = (i / Math.max(1, n)) * over;
      this.script.aside(async () => {
        await this.script.pause(at);
        const x = rand(-70, 70);
        this.world.fireworks.launch({ from: new THREE.Vector3(x * 0.7, 0, -70), to: new THREE.Vector3(x, rand(34, 74), rand(-120, -80)), shape: pick(['peony', 'ring', 'willow', 'heart', 'crackle', 'palm'] as const), size: rand(1.5, 2.4), colors: colors ?? [pick(CONFETTI), pick(CONFETTI)], flash: 0.35 });
      });
    }
  }

  /** The crowd likes it. */
  cheer(team: TeamId | 'all', k = 1): void {
    this.stadium.cheer(team === 'all' ? 'all' : team === 'kids' ? 0 : 1, k);
    if (team !== 'adults') this.guests.cheer(-1, k);
    if (team !== 'kids') this.guests.cheer(1, k);
    this.drummer.cheer();
  }

  /** The press is there, with its camera, and looks at something. */
  pressAt(x: number, z: number, lookX: number, lookZ: number): void {
    const { press } = this;
    press.root.visible = press.camera.visible = true;
    press.broom.visible = false;
    press.sweeping = 0;
    press.root.position.y = FLOOR;
    press.place(x, z, Math.atan2(lookX - x, lookZ - z));
  }
  /** Click! */
  flash(): void {
    const { press } = this;
    this.sound('shutter', { vol: 0.8 });
    press.click();
    this.glow.emit(press.flash, { count: 5, jitter: 0.05, spread: 0.1, colors: ['#ffffff', '#fff2c8'], size: [1.6, 3.2], life: [0.1, 0.22], drag: 4, grow: 0.3 });
    this.stadium.flash(0.35);
  }

  /** Zorp's light, from the saucer down to a place (`k` = 0: off). */
  shine(at: THREE.Vector3, k = 1): void {
    this.beam.opacity = 0.24 * k;
    if (k > 0) this.beam.aim(v.copy(this.guests.saucer).setY(this.guests.saucer.y - 1), at);
  }

  star(team: TeamId, seat: number): Star | undefined {
    return this.stars.find((s) => s.team === team && s.seat === seat);
  }
  /** At once in the place on their team's tower. */
  onTower(s: Star): void {
    const t = this.towers[s.team];
    const p = t.spot(s.seat, s.of);
    s.stand(t.deck, p.x, p.y, p.z, -t.side * 0.16);
  }

  update(dt: number): void {
    if (dt <= 0) return;
    this.t += dt;
    const { show, world, lens, stadium, eyes } = this;
    const beats = show.audio.beats();
    const beat = beats === null ? 0.5 + 0.5 * Math.sin(this.t * 3) : Math.pow(1 - (beats % 1), 3);
    if (this.rain > 0) {
      this.rain -= dt;
      const n = dt * 70 * Math.min(1, this.rain);
      if (Math.random() < n % 1 || n >= 1) this.bits.emit(v.set(rand(-20, 20), rand(17, 23), rand(-9, 9)), { count: Math.ceil(n), jitter: 2.5, spread: 1.2, colors: CONFETTI, size: [0.18, 0.38], life: [5, 8.5], gravity: -2.2, drag: 1.1 });
    }
    this.podium.update();
    this.fan.update();
    for (const t of TEAM_IDS) this.towers[t].update(dt);
    for (const s of this.stars) s.update(dt);
    this.press.update(dt);
    this.guests.update(dt, beats, eyes);
    this.drummer.update(dt, beats);
    stadium.update(dt, beat, eyes.x, eyes.z, show.stage.renderer.domElement.height);
    this.town.update(dt);
    this.light.update(dt);
    // (gold is only as bright as the light that falls on it)
    this.gold.envMapIntensity = 0.92 * (1 - 0.82 * this.light.night) * (0.55 + 0.45 * stadium.light);
    lens.update(dt);
    const px = show.stage.renderer.domElement.height;
    for (const p of [this.glow, this.bits, this.smoke]) {
      p.update(dt);
      p.setScale(px, world.camera.fov);
    }
  }

  exit(): void {
    this.tie.removeFromParent();
    this.light.restore();
    this.world.autoFireworks = this.fireworks;
    this.world.camera.fov = 50;
    this.world.camera.updateProjectionMatrix();
    for (const s of this.stars) s.dispose();
    this.guests.dispose();
    this.drummer.dispose();
    this.stadium.dispose();
    this.town.dispose();
    this.studio.dispose();
    forgetBulbs();
  }
}
