import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { KAST, KAST_TEKST } from '../../content/spil/kast.ts';
import { pick } from '../../engine/util.ts';
import { surface } from '../../engine/gfx/surface.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import { Trail } from '../arcade/trail.ts';
import { ball, ring, cyl } from '../../figures/shapes.ts';
import { Build, box, pillow } from '../worlds/kit.ts';
import { tigerRug } from '../worlds/stue.ts';
import { shot, type Stage } from './big.ts';
import { CourtGame, type Runner, type Solid } from './court.ts';
import { cushion, letterBlock, quilt } from './courts.ts';
import { Flutter, feather } from './flutter.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KASTEKAMPEN – two against two. A throws (hold it for a harder throw, the aim
//  finds the nearest opponent by itself), B rolls away. A roll that begins
//  right before the hit CATCHES the thing, and then it comes back twice as big.
//
//  Stuen:  a pillow fight on a quilt, with a tiger to trip over and a cat.
//  Havet:  water balloons that splash, a thieving gull and an octopus.
//  Skoven: snowballs. Whoever is hit becomes a snowman until the partner comes.
// ─────────────────────────────────────────────────────────────────────────────

type Place = 'stue' | 'hav' | 'skov';

interface Shot {
  mesh: THREE.Object3D;
  trail: Trail;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  by: Runner;
  size: number;
  mega: boolean;
  /** Lying on the floor (seconds). */
  rest: number;
  live: boolean;
  feathers: number;
}

interface Arm {
  /** Seconds until the next thing is in the hand. */
  reload: number;
  /** How long A has been held (−1 = not). */
  charge: number;
  /** The arm swings: 1 → 0. */
  swing: number;
  /** Next throw is a giant (caught, or found in a present). */
  mega: boolean;
  triple: number;
  shoes: number;
  held: THREE.Object3D;
  aim: Runner | null;
  /** Skoven: seconds left as a snowman. */
  frozen: number;
  snow: THREE.Group | null;
  /** For the computer: when it lets go, and when it may dodge again. */
  botHold: number;
  botRoll: number;
}

interface Gift {
  root: THREE.Object3D;
  kind: 'mega' | 'triple' | 'shoes';
  y: number;
  vy: number;
  t: number;
  taken: boolean;
}

interface Tower {
  solid: Solid;
  blocks: THREE.Object3D[];
  size: number;
  wobble: number;
}
interface Loose {
  o: THREE.Object3D;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  t: number;
  r: number;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const G = 17;

const SUB: Record<Place, string> = { stue: 'Pudekamp i stuen', hav: 'Vandballoner på stranden', skov: 'Sneboldkamp i skoven' };
const ICON: Record<Place, string> = { stue: '🪶', hav: '🎈', skov: '☃️' };

const STAGE: Partial<Record<Place, Stage>> = {
  stue: {
    heroes: [
      { kind: 'cat', x: 0, z: -15.6, scale: 0.84 },
      { kind: 'sofa', x: 4, z: -62 },
      { kind: 'tree', x: -50, z: -48 },
      { kind: 'train', x: -50, z: -48, scale: 25 },
      { kind: 'presents', x: -30, z: -24, rot: 0.3 },
      { kind: 'fireplace', x: 74, z: -46, rot: -0.75 },
      { kind: 'blocks', x: 25, z: -21, rot: -0.25 },
      { kind: 'nutcracker', x: -18.5, z: -13, rot: 0.35 },
      { kind: 'nutcracker', x: 37, z: -30, rot: -0.4 },
      { kind: 'lamp', x: 52, z: -72 },
      { kind: 'window', x: 0, z: -104 },
      { kind: 'tv', x: -112, z: -20, rot: 1.35 },
      { kind: 'rug', x: 0, z: -2, scale: 40 },
    ],
    tour: [
      shot([-86, 34, 26], [-40, 28, -60], 52),
      shot([-34, 26, 34], [-20, 20, -60], 50),
      shot([16, 15, 24], [16, 12, -46], 48),
      shot([15, 7, 6], [0, 6, -18], 42),
    ],
  },
};

export class ThrowGame extends CourtGame {
  protected readonly kind = 'throw';
  private readonly place: Place;
  private arms = new Map<Runner, Arm>();
  private shots: Shot[] = [];
  private gifts: Gift[] = [];
  private towers: Tower[] = [];
  private loose: Loose[] = [];
  private flutter: Flutter | null = null;
  private tiger: { head: THREE.Group; x: number; z: number; r: number; jolt: number; cool: number; trips: number } | null = null;
  private giftT = 7;
  private hits = 0;
  private court!: (x: number, z: number) => number;
  private cushions: { o: THREE.Object3D; jolt: number; solid: Solid }[] = [];

  constructor(...a: ConstructorParameters<typeof CourtGame>) {
    super(...a);
    this.place = this.worldId === 'hav' || this.worldId === 'skov' ? this.worldId : 'stue';
  }

  protected describe(): ArcadeSpec {
    const p = this.place;
    return {
      title: 'Kastekampen',
      icon: ICON[p],
      sub: SUB[p],
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: 'Løb rundt' },
        { icon: 'A', text: 'Kast! Hold nede for et hårdt kast' },
        { icon: 'B', text: 'Rul væk – eller grib kastet' },
      ],
      rules: [KAST.rule1, KAST.rule2, KAST[p]],
      variant: KAST[p],
      seconds: CONFIG.games.throwSeconds,
    };
  }

  protected groundAt(x: number, z: number): number {
    return this.court ? this.court(x, z) : 0;
  }

  // ═════════════════════════════ the place ═════════════════════════════

  protected build(): void {
    const Q = 1.9;
    this.hx = (13 * Q) / 2;
    this.hz = (7 * Q) / 2;
    const w = this.makeStage(STAGE[this.place] ?? STAGE.stue!, { hx: this.hx, hz: this.hz });
    const { scene } = this.view;
    if (this.place === 'stue') {
      const q = quilt(13, 7, Q);
      this.court = q.height;
      this.plant(q.root);
      this.flutter = new Flutter(420, feather(), surface(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9, side: THREE.DoubleSide }), { rim: '#ffe8c8', rimK: 0.4, wrap: 0.2 }), (x, z) => (Math.abs(x) < this.hx && Math.abs(z) < this.hz ? this.court(x, z) : 0.06));
      scene.add(this.flutter.mesh);
      // the tiger: somebody always trips over it
      const t = tigerRug();
      const [tx, tz, s] = [0.4, 1.2, 0.72];
      t.root.position.set(tx, this.court(tx, tz) - 0.05, tz);
      t.root.rotation.y = 0.32;
      t.root.scale.setScalar(s);
      this.plant(t.root);
      this.tiger = { head: t.head, x: tx, z: tz, r: 1.55 * s, jolt: 0, cool: 0, trips: 0 };
      // two big cushions at the back, two towers of blocks in front
      const pillows: [number, number, number, string, string][] = [
        [-6.6, -2.6, 0.5, '#e0a63e', '#fff2d8'],
        [6.6, -2.6, -0.5, '#3f7f86', '#e9f4ee'],
      ];
      for (const [x, z, rot, c, p] of pillows) {
        const o = cushion(w.mats, 4.4, 3.5, 1.15, c, p);
        o.position.set(x, this.court(x, z) - 0.12, z);
        o.rotation.set(-0.1, rot, 0, 'YXZ');
        this.plant(o);
        const solid: Solid = { x, z, r: 0.45, hx: 1.75, hz: 0.12, rot, h: 3.5 };
        this.solids.push(solid);
        this.cushions.push({ o, jolt: 0, solid });
      }
      const letters: [number, number, string, string][] = [
        [-5.6, 2.9, 'NY', '#d8433b'],
        [5.6, 2.9, 'ÅR', '#2f74c0'],
      ];
      for (const [x, z, text, c] of letters) this.tower(x, z, [...text], c, 1.55);
    }
    const sx = this.hx - 3;
    this.line([[-sx, -0.6], [sx, -0.6], [-sx + 1.6, 3.6], [sx - 1.6, 3.6]]);
    for (const r of this.runners) {
      const held = this.ammo(r, 0.8);
      held.position.set(0, -0.72, -0.05);
      r.p.fig.arms[1].add(held);
      this.plantOnly(held);
      this.arms.set(r, { reload: 0, charge: -1, swing: 0, mega: false, triple: 0, shoes: 0, held, aim: null, frozen: 0, snow: null, botHold: -1, botRoll: 0 });
    }
    this.frame({ hx: this.hx + 0.3, hz: this.hz + 0.3, pitch: 23.5, fov: 41, y: 0.4, top: 0.13 });
  }

  private plantOnly(o: THREE.Object3D): void {
    o.traverse((m) => {
      if ((m as THREE.Mesh).isMesh) m.castShadow = m.receiveShadow = true;
    });
  }

  /** What is thrown here, in the team's colour. */
  private ammo(r: Runner, size: number): THREE.Object3D {
    const { mats } = this.land;
    const g = new THREE.Group();
    const b = new Build();
    const c = r.p.color;
    // a ticking of stripes in the team's colour
    b.add(mats.get('cloth', 0.45, { tint: 0.15 }), pillow(1.9, 0.95, 1.35, 0.8, 22), (x, _y, _z, out) => out.set(Math.abs(((x + 4) % 0.42) - 0.21) < 0.095 ? c : '#f3e9da'));
    for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(mats.get('cloth', 0.5), ball(0.11, 10, 8), '#ffd76a', [x * 0.93, 0, z * 0.66]);
    b.into(g);
    g.scale.setScalar(size);
    return g;
  }

  private tower(x: number, z: number, letters: string[], color: string, size: number): void {
    const solid: Solid = { x, z, r: 0.25, hx: size / 2 - 0.1, hz: size / 2 - 0.1, h: size * letters.length + 0.3 };
    this.solids.push(solid);
    const y = this.court(x, z) - 0.06;
    const t: Tower = { solid, blocks: [], size, wobble: 0 };
    letters.reverse().forEach((l, i) => {
      const b = letterBlock(this.land.mats, size, color, l);
      b.position.set(x + (i % 2 ? 0.08 : -0.05), y + size * (i + 0.5), z);
      b.rotation.y = (i % 2 ? 0.12 : -0.08) + (x < 0 ? 0.12 : -0.12);
      this.plant(b);
      t.blocks.push(b);
    });
    this.towers.push(t);
  }

  protected begin(): void {
    this.giftT = 6;
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected speedOf(r: Runner): number {
    const a = this.arms.get(r)!;
    if (a.frozen > 0) return 0;
    return this.topSpeed * (a.charge >= 0 ? 0.62 : 1) * (a.shoes > 0 ? 1.4 : 1);
  }

  protected able(r: Runner): boolean {
    return super.able(r) && (this.arms.get(r)?.frozen ?? 0) <= 0;
  }

  protected tick(dt: number): void {
    this.moveRunners(dt);
    for (const r of this.runners) this.fight(r, dt);
    this.moveShots(dt);
    this.moveGifts(dt);
    this.moveLoose(dt);
    if (this.tiger) this.tigerTrips(dt);
  }

  protected idle(dt: number): void {
    super.idle(dt);
    this.flutter?.update(dt);
    if (this.phase === 'won') {
      this.moveShots(dt);
      this.moveLoose(dt);
    }
  }

  private fight(r: Runner, dt: number): void {
    const a = this.arms.get(r)!;
    a.reload = Math.max(0, a.reload - dt);
    a.swing = Math.max(0, a.swing - dt / 0.3);
    a.shoes = Math.max(0, a.shoes - dt);
    if (r.bDown) {
      a.charge = -1;
      this.tumble(r);
    }
    if (!this.able(r) || this.rolling(r)) {
      a.charge = -1;
      return;
    }
    a.aim = this.target(r);
    if (r.p.a && a.reload <= 0) a.charge = Math.min(1, Math.max(0, a.charge) + dt / 0.8);
    else if (a.charge >= 0) this.throwIt(r, a);
    // look at the one it's going to hit
    if ((a.charge >= 0 || a.swing > 0.2) && a.aim) {
      const to = Math.atan2(a.aim.pos.x - r.pos.x, a.aim.pos.z - r.pos.z);
      const d = Math.atan2(Math.sin(to - r.face), Math.cos(to - r.face));
      r.face += d * (1 - Math.exp(-dt * 22));
      r.p.fig.root.rotation.y = r.face;
    }
  }

  /** The nearest opponent, and rather the one it's looking at than the one behind its back. */
  private target(r: Runner): Runner | null {
    let best: Runner | null = null;
    let low = 1e9;
    for (const o of this.runners) {
      if (o.p.team === r.p.team || o.flat > 0 || o.down > 0.5 || this.arms.get(o)!.frozen > 0) continue;
      const dx = o.pos.x - r.pos.x;
      const dz = o.pos.z - r.pos.z;
      const d = Math.hypot(dx, dz);
      const turn = Math.abs(Math.atan2(Math.sin(Math.atan2(dx, dz) - r.face), Math.cos(Math.atan2(dx, dz) - r.face)));
      const s = d * (1 + turn * 0.5) + (o.safe > 0.3 ? 5 : 0);
      if (s < low) {
        low = s;
        best = o;
      }
    }
    return best;
  }

  private throwIt(r: Runner, a: Arm): void {
    const k = Math.max(0, a.charge);
    a.charge = -1;
    a.swing = 1;
    a.reload = CONFIG.fairness.throwReload[r.p.team];
    const mega = a.mega;
    a.mega = false;
    const n = a.triple > 0 ? 3 : 1;
    if (a.triple > 0) a.triple--;
    const from = v0.set(r.pos.x + Math.sin(r.face) * 0.9, r.pos.y + 2.5, r.pos.z + Math.cos(r.face) * 0.9);
    const speed = (mega ? 15 : 16.5) + k * 9;
    const size = mega ? 2.1 : 0.85 + k * 0.4;
    for (let i = 0; i < n; i++) {
      const to = v1.set(r.pos.x + Math.sin(r.face) * 9, r.pos.y + 1.4, r.pos.z + Math.cos(r.face) * 9);
      if (a.aim) {
        const d = Math.hypot(a.aim.pos.x - from.x, a.aim.pos.z - from.z);
        const T = d / speed;
        to.set(a.aim.pos.x + a.aim.vel.x * T * 0.8, a.aim.pos.y + 1.5, a.aim.pos.z + a.aim.vel.z * T * 0.8);
      }
      const fan = (i - (n - 1) / 2) * 0.24;
      const dx = to.x - from.x;
      const dz = to.z - from.z;
      const d = Math.max(1, Math.hypot(dx, dz));
      const T = d / speed;
      const c = Math.cos(fan);
      const s = Math.sin(fan);
      const mesh = this.ammo(r, size);
      this.plant(mesh);
      mesh.position.copy(from);
      const trail = new Trail(16, r.p.color);
      this.view.scene.add(trail.mesh);
      this.shots.push({
        mesh,
        trail,
        pos: from.clone(),
        vel: new THREE.Vector3(((dx * c + dz * s) / d) * speed, (to.y - from.y) / T + 0.5 * G * T, ((-dx * s + dz * c) / d) * speed),
        spin: new THREE.Vector3(8 + Math.random() * 5, Math.random() * 6 - 3, Math.random() * 6 - 3),
        by: r,
        size,
        mega,
        rest: 0,
        live: true,
        feathers: 0,
      });
    }
    r.squashV -= 4;
    this.sound('whoosh', { vol: 0.35 + k * 0.3, pitch: (mega ? 0.7 : 1.15) - k * 0.2 + Math.random() * 0.1 });
    this.show.input.rumble(r.p.team, 0.15, 0.3 + k * 0.4, 70, r.p.slot);
  }

  private moveShots(dt: number): void {
    for (const s of this.shots) {
      if (!s.live) {
        s.rest += dt;
        const k = Math.min(1, (9 - s.rest) * 1.5);
        if (k <= 0) {
          this.removeShot(s);
          continue;
        }
        s.mesh.scale.setScalar(s.size * Math.max(0.001, k));
        s.trail.strength = Math.max(0, 1 - s.rest * 4);
        continue;
      }
      s.vel.y -= G * dt;
      s.pos.addScaledVector(s.vel, dt);
      s.mesh.position.copy(s.pos);
      s.mesh.rotation.x += s.spin.x * dt;
      s.mesh.rotation.y += s.spin.y * dt;
      s.mesh.rotation.z += s.spin.z * dt;
      s.trail.add(s.pos, 0.42 * s.size);
      s.feathers -= dt;
      if (this.flutter && s.feathers <= 0) {
        s.feathers = s.mega ? 0.04 : 0.11;
        this.flutter.burst(s.pos, 1, 1.5, 0.5);
      }
      if (this.phase !== 'play') {
        if (s.pos.y < this.floorY(s.pos) + 0.3) this.landShot(s);
        continue;
      }
      // a tower or a cushion in the way
      const wall = this.solidAt(s.pos.x, s.pos.y, s.pos.z, 0.35 * s.size);
      if (wall) {
        this.hitCover(s, wall);
        continue;
      }
      let done = false;
      for (const o of this.runners) {
        if (o.p.team === s.by.p.team || this.arms.get(o)!.frozen > 0) continue;
        const reach = (0.62 * CONFIG.fairness.throwHitbox[o.p.team] + 0.5 * s.size) * (o.down > 0 ? 0.6 : 1);
        const d = Math.hypot(o.pos.x - s.pos.x, o.pos.z - s.pos.z);
        const top = o.pos.y + o.y + (o.flat > 0 ? 0.3 : o.down > 0 ? 1 : this.rolling(o) ? 2.2 : 3.3);
        if (d > reach || s.pos.y - 0.4 * s.size > top) continue;
        if (this.rolling(o)) {
          // just in time: caught! A little too early: it flies over
          if (o.roll < 0.62) {
            this.catchIt(o, s);
            done = true;
            break;
          }
          continue;
        }
        if (o.safe > 0 || o.flat > 0) continue;
        this.hit(o, s);
        done = true;
        break;
      }
      if (done) continue;
      const far = Math.abs(s.pos.x) > this.hx + 7 || Math.abs(s.pos.z) > this.hz + 6;
      if (s.pos.y < this.floorY(s.pos) + 0.3 * s.size || far) {
        if (s.mega && !far) this.burst(s, null);
        else this.landShot(s);
      }
    }
    this.shots = this.shots.filter((s) => s.rest < 1e5);
  }

  private floorY(p: THREE.Vector3): number {
    return Math.abs(p.x) < this.hx && Math.abs(p.z) < this.hz ? this.groundAt(p.x, p.z) : 0.05;
  }

  private removeShot(s: Shot): void {
    s.rest = 1e6;
    s.mesh.removeFromParent();
    s.mesh.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    s.trail.mesh.removeFromParent();
    s.trail.dispose();
  }

  /** It lands on the floor and stays there for a while. */
  private landShot(s: Shot): void {
    s.live = false;
    s.pos.y = this.floorY(s.pos) + 0.3 * s.size;
    s.mesh.position.copy(s.pos);
    s.mesh.rotation.set((Math.random() - 0.5) * 0.3, s.mesh.rotation.y, (Math.random() - 0.5) * 0.3);
    this.flutter?.burst(s.pos, 4, 2.5, 0.6);
    this.sound('stamp', { vol: 0.25, pitch: 0.8 + Math.random() * 0.3 });
    this.puff(s.pos, 3);
    // not too many of them
    const lying = this.shots.filter((x) => !x.live && x.rest < 8);
    if (lying.length > 9) lying[0].rest = 8;
  }

  private hit(o: Runner, s: Shot): void {
    const { state } = this.show;
    const by = s.by.p;
    const both = this.rivals(by.team).every((q) => q === o.p || this.of(q).down > 0.15 || this.of(q).flat > 0);
    this.hits++;
    const pts = s.mega ? 2 : 1;
    this.knock(o, s.vel.x, s.vel.z, 8 + s.size * 3, 1 + s.size * 0.12);
    this.burst(s, o);
    this.popAt(v0.set(o.pos.x, o.pos.y + 3.4, o.pos.z), pick(KAST_TEKST.bang), '', o.p.color);
    this.popAt(v0.set(s.by.pos.x, s.by.pos.y + 4.2, s.by.pos.z), `+${pts}`, 'good');
    this.sound('thud', { vol: 1, pitch: 0.95 + Math.random() * 0.2 });
    this.sound('pop', { vol: 0.8, pitch: 0.7 });
    this.hitStop(0.07);
    this.shake(0.3 + s.size * 0.12);
    this.push(s.vel.x * 0.012, 0, s.vel.z * 0.012);
    this.show.input.rumble(o.p.team, 0.9, 0.7, 260, o.p.slot);
    this.show.input.rumble(by.team, 0.2, 0.5, 90, by.slot);
    by.fig.mood('happy', 1);
    state.count(by.member, 'hits');
    state.count(o.p.member, 'taken');
    if (both && this.mates(o.p.team).length > 1) {
      this.message('BEGGE TO! +1', 'good', 1.2);
      this.comment(KAST.both);
      this.slowmo(0.35, 0.6);
      this.addPoints(by.team, pts + 1);
    } else {
      this.addPoints(by.team, pts);
      if (this.hits === 1) this.comment(KAST.first);
      else if (Math.random() < 0.4) this.comment(pick([KAST.hit1, KAST.hit2, KAST.hit3, KAST.hit4]));
    }
  }

  /** The pillow bursts: feathers everywhere. A giant one also takes those who stand close. */
  private burst(s: Shot, first: Runner | null): void {
    this.flutter?.burst(s.pos, s.mega ? 90 : 34, s.mega ? 11 : 7, 0.8, ['#ffffff', '#fff4e0', '#f4ecff'], s.vel);
    this.smoke.emit(s.pos, { count: s.mega ? 14 : 6, colors: ['#ffffff', '#fff1dd'], size: [0.8, 1.5 * s.size], life: [0.3, 0.6], spread: 3 + s.size * 2, drag: 4, grow: 1.8 });
    if (s.mega) {
      this.shake(0.8);
      this.sound('boom', { vol: 0.4, pitch: 1.2 });
      for (const o of this.runners) {
        if (o === first || o.p.team === s.by.p.team || o.safe > 0 || o.flat > 0) continue;
        const dx = o.pos.x - s.pos.x;
        const dz = o.pos.z - s.pos.z;
        if (Math.hypot(dx, dz) > 3.4) continue;
        this.knock(o, dx, dz, 9, 1.1);
        this.addPoints(s.by.p.team, 1);
        this.show.state.count(s.by.p.member, 'hits');
        this.popAt(v0.set(o.pos.x, o.pos.y + 3.4, o.pos.z), '+1', 'good');
      }
    }
    this.removeShot(s);
  }

  private catchIt(o: Runner, s: Shot): void {
    const a = this.arms.get(o)!;
    a.mega = true;
    a.reload = 0;
    o.safe = Math.max(o.safe, 0.5);
    this.removeShot(s);
    this.popAt(v0.set(o.pos.x, o.pos.y + 3.6, o.pos.z), KAST_TEKST.catch, 'good');
    this.sound('perfect', { vol: 0.8 });
    this.glow.emit(v0.set(o.pos.x, o.pos.y + 1.6, o.pos.z), { count: 26, colors: ['#ffffff', o.p.color, '#ffe27a'], size: [0.25, 0.6], life: [0.3, 0.7], spread: 7, drag: 3 });
    this.slowmo(0.3, 0.35);
    this.show.input.rumble(o.p.team, 0.5, 1, 220, o.p.slot);
    this.show.state.count(o.p.member, 'catches');
    this.comment(pick([KAST.catch1, KAST.catch2]));
    o.p.fig.mood('happy', 1.5);
  }

  // ═════════════════════════════ what stands in the way ═════════════════════════════

  private hitCover(s: Shot, solid: Solid): void {
    const t = this.towers.find((x) => x.solid === solid);
    const c = this.cushions.find((x) => x.solid === solid);
    if (c) {
      // straight back where it came from, tired
      c.jolt = 1;
      s.vel.multiplyScalar(-0.28);
      s.vel.y = 3;
      s.pos.addScaledVector(s.vel, 0.06);
      this.sound('stamp', { vol: 0.5, pitch: 0.7 });
      if (s.mega) this.burst(s, null);
      else if (Math.hypot(s.vel.x, s.vel.z) < 3) this.landShot(s);
      return;
    }
    if (t) {
      const top = t.blocks.pop();
      if (top) {
        this.loose.push({ o: top, vel: new THREE.Vector3(s.vel.x * 0.35, 6 + Math.random() * 3, s.vel.z * 0.35), spin: new THREE.Vector3(Math.random() * 8 - 4, Math.random() * 6 - 3, Math.random() * 8 - 4), t: 0, r: t.size / 2 });
        solid.h -= t.size;
        if (!t.blocks.length) solid.off = true;
      }
      t.wobble = 1;
      this.sound('pin', { vol: 0.7, pitch: 0.8 });
    }
    this.flutter?.burst(s.pos, 8, 4, 0.6);
    this.shake(0.15);
    if (s.mega) this.burst(s, null);
    else {
      s.vel.multiplyScalar(-0.2);
      s.vel.y = 2;
      this.landShot(s);
    }
  }

  private moveLoose(dt: number): void {
    for (const c of this.cushions) {
      c.jolt = Math.max(0, c.jolt - dt * 2.2);
      c.o.rotation.x = -0.1 + Math.sin(c.jolt * 18) * 0.12 * c.jolt;
    }
    for (const l of this.loose) {
      l.t += dt;
      l.vel.y -= 26 * dt;
      l.o.position.addScaledVector(l.vel, dt);
      l.o.rotation.x += l.spin.x * dt;
      l.o.rotation.y += l.spin.y * dt;
      l.o.rotation.z += l.spin.z * dt;
      const g = this.floorY(l.o.position) + l.r;
      if (l.o.position.y < g) {
        l.o.position.y = g;
        if (l.vel.y < -3) this.sound('pin', { vol: 0.3, pitch: 0.7 + Math.random() * 0.4 });
        l.vel.y = Math.abs(l.vel.y) > 3 ? -l.vel.y * 0.4 : 0;
        l.vel.x *= 0.7;
        l.vel.z *= 0.7;
        l.spin.multiplyScalar(0.55);
        if (l.vel.lengthSq() < 0.5) {
          // it comes to rest on a side
          for (const k of ['x', 'z'] as const) {
            const to = Math.round(l.o.rotation[k] / (Math.PI / 2)) * (Math.PI / 2);
            l.o.rotation[k] += (to - l.o.rotation[k]) * Math.min(1, dt * 12);
          }
          l.spin.set(0, 0, 0);
        }
      }
      if (l.t > 4) l.o.scale.setScalar(Math.max(0.001, 1 - (l.t - 4) * 2));
      if (l.t > 4.5) l.o.removeFromParent();
    }
    this.loose = this.loose.filter((l) => l.t <= 4.5);
  }

  private tigerTrips(dt: number): void {
    const t = this.tiger!;
    t.jolt = Math.max(0, t.jolt - dt * 2);
    t.cool = Math.max(0, t.cool - dt);
    t.head.rotation.x = Math.sin(t.jolt * 16) * 0.25 * t.jolt;
    t.head.rotation.y = Math.sin(t.jolt * 13) * 0.2 * t.jolt;
    for (const r of this.runners) {
      if (!this.able(r) || this.rolling(r) || r.y > 0.4) continue;
      const v = Math.hypot(r.vel.x, r.vel.z);
      if (Math.hypot(r.pos.x - t.x, r.pos.z - t.z) > t.r + 0.35 || v < 3.2 || r.safe > 0) continue;
      this.trip(r);
      r.safe = Math.max(r.safe, 0.35);
      t.jolt = 1;
      t.trips++;
      this.sound('bump', { vol: 0.8, pitch: 0.7 });
      this.sound('squeak', { vol: 0.5, pitch: 0.8 });
      this.popAt(v0.set(r.pos.x, r.pos.y + 3.2, r.pos.z), KAST_TEKST.trip, 'bad');
      this.show.state.count(r.p.member, 'falls');
      this.show.input.rumble(r.p.team, 0.6, 0.4, 180, r.p.slot);
      if (t.cool <= 0) {
        t.cool = 14;
        this.comment(t.trips === 1 ? KAST.tiger1 : pick([KAST.tiger2, KAST.tiger3]), t.trips === 1);
      }
    }
  }

  // ═════════════════════════════ presents from above ═════════════════════════════

  private moveGifts(dt: number): void {
    this.giftT -= dt;
    if (this.giftT <= 0) {
      this.giftT = 8.5 + Math.random() * 3;
      this.dropGift();
    }
    for (const g of this.gifts) {
      g.t += dt;
      const p = g.root.position;
      const floor = this.groundAt(p.x, p.z);
      g.vy = Math.max(g.vy - 20 * dt, -7);
      g.y += g.vy * dt;
      if (g.y <= 0) {
        g.y = 0;
        if (g.vy < -2.5) {
          this.sound('bump', { vol: 0.5, pitch: 1.2 });
          this.puff(p, 5);
        }
        g.vy = g.vy < -2.5 ? -g.vy * 0.45 : 0;
      }
      p.y = floor + g.y + (g.y <= 0 ? Math.abs(Math.sin(g.t * 3.4)) * 0.28 : 0);
      g.root.rotation.y += dt * 1.6;
      const left = 13 - g.t;
      g.root.scale.setScalar(left < 0.4 ? Math.max(0.01, left / 0.4) : 1);
      g.root.visible = left > 3 || Math.sin(g.t * 20) > -0.3;
      if (g.y < 1.5)
        for (const r of this.runners) {
          if (g.taken || !this.able(r) || Math.hypot(r.pos.x - p.x, r.pos.z - p.z) > 1.65) continue;
          g.taken = true;
          this.open(g, r);
        }
      if (g.taken || left <= 0) g.root.removeFromParent();
    }
    this.gifts = this.gifts.filter((g) => !g.taken && g.t < 13);
  }

  private dropGift(): void {
    const kind = pick(['mega', 'triple', 'shoes'] as const);
    const { mats } = this.land;
    const C = { mega: ['#c93a46', '#ffd76a'], triple: ['#2f8f5b', '#fff3dc'], shoes: ['#3468c0', '#ffd0dc'] }[kind];
    const root = new THREE.Group();
    const b = new Build();
    b.add(mats.get('gloss'), box(1.5, 1.2, 1.5, 0.12), C[0], [0, 0.75, 0]);
    b.add(mats.get('gloss'), box(1.62, 0.3, 1.62, 0.1), C[0], [0, 1.4, 0]);
    for (const r of [0, Math.PI / 2]) b.add(mats.get('gloss'), box(0.34, 1.52, 1.66, 0.04), C[1], [0, 0.82, 0], [0, r, 0]);
    for (const s of [-1, 1]) b.add(mats.get('gloss'), ring(0.32, 0.1, 22, 10), C[1], [s * 0.32, 1.82, 0], [0.3, 0, s * 0.6]);
    b.add(mats.get('gloss'), ball(0.16, 12, 10), C[1], [0, 1.65, 0]);
    b.into(root);
    const halo = new THREE.Mesh(
      cyl(1.15, 1.15, 2.6, 28, true),
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uCol: { value: new THREE.Color(C[1]) } },
        vertexShader: 'varying float vY; void main() { vY = uv.y; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: 'uniform vec3 uCol; varying float vY; void main() { gl_FragColor = vec4(uCol * 0.55, pow(1.0 - vY, 2.0) * 0.6); }',
      }),
    );
    halo.position.y = 1.2;
    halo.userData.noShadow = true;
    root.add(halo);
    let x = 0;
    let z = 0;
    for (let i = 0; i < 20; i++) {
      x = (Math.random() * 2 - 1) * (this.hx - 3);
      z = (Math.random() * 2 - 1) * (this.hz - 1.6);
      if (this.solidAt(x, 0, z, 1.2)) continue;
      if (this.tiger && Math.hypot(x - this.tiger.x, z - this.tiger.z) < 2.6) continue;
      break;
    }
    root.position.set(x, 14, z);
    this.plant(root);
    this.gifts.push({ root, kind, y: 13, vy: 0, t: 0, taken: false });
    this.sound('swoosh-up', { vol: 0.3, pitch: 0.7 });
  }

  private open(g: Gift, r: Runner): void {
    const a = this.arms.get(r)!;
    const T = KAST_TEKST;
    if (g.kind === 'mega') a.mega = true;
    if (g.kind === 'triple') a.triple = 3;
    if (g.kind === 'shoes') a.shoes = 9;
    a.reload = 0;
    this.popAt(v0.set(r.pos.x, r.pos.y + 4, r.pos.z), g.kind === 'triple' ? T.triple : T[g.kind][this.place], 'info');
    this.sound('coin');
    this.sound('tada', { vol: 0.35, pitch: 1.3 });
    this.bits.emit(v0.set(r.pos.x, r.pos.y + 1.4, r.pos.z), { count: 40, colors: ['#ff4d6d', '#ffd23f', '#3ddcff', '#7dff6a', '#ffffff'], size: [0.14, 0.26], life: [0.7, 1.3], spread: 6, vel: new THREE.Vector3(0, 6, 0), gravity: 14, drag: 1.2 });
    this.show.input.rumble(r.p.team, 0.4, 0.8, 160, r.p.slot);
    this.show.state.count(r.p.member, 'treasure');
    r.squashV -= 6;
  }

  // ═════════════════════════════ how it looks ═════════════════════════════

  protected limbs(r: Runner, dt: number): void {
    const a = this.arms.get(r)!;
    const f = r.p.fig;
    const arm = f.arms[1];
    const k = 1 - Math.exp(-dt * 26);
    let x = -0.35;
    let z = 0.25;
    let turn = 0;
    if (a.charge >= 0) {
      // winding up, over the shoulder
      x = -3.35 - a.charge * 0.35 + Math.sin(this.time * 40) * 0.05 * a.charge;
      z = 0.35;
      turn = -0.55 * (0.5 + a.charge * 0.5);
    } else if (a.swing > 0) {
      const t = 1 - a.swing;
      x = -3.3 + t * 2.9;
      z = 0.2;
      turn = -0.5 + t * 1.1;
    } else if (a.reload <= 0) {
      // ready: carried on the shoulder
      x = -2.75;
      z = 0.42;
    }
    arm.rotation.x += (x - arm.rotation.x) * k;
    arm.rotation.z += (z - arm.rotation.z) * k;
    f.body.rotation.y += turn;
    if (a.charge > 0) f.body.rotation.x -= a.charge * 0.18;
    const show = a.reload <= 0 && a.swing < 0.5;
    const size = (a.mega ? 1.5 : 0.6 + Math.max(0, a.charge) * 0.4) * (a.mega ? 1 + Math.sin(this.time * 12) * 0.05 : 1);
    const s = a.held.scale.x + ((show ? size : 0.001) - a.held.scale.x) * (1 - Math.exp(-dt * 18));
    a.held.scale.setScalar(s);
    a.held.visible = s > 0.02;
    a.held.position.set(0, -0.62 - s * 0.42, -0.05);
    a.held.rotation.set(1.3, 0, 0.2);
    if (a.shoes > 0 && Math.hypot(r.vel.x, r.vel.z) > 4 && Math.random() < dt * 30) this.glow.emit(v0.set(r.pos.x, r.pos.y + 0.3, r.pos.z), { count: 1, colors: ['#9fe0ff', '#ffffff'], size: [0.3, 0.6], life: [0.25, 0.45], spread: 0.6, drag: 2 });
    if (a.mega && Math.random() < dt * 24) {
      a.held.getWorldPosition(v1);
      this.glow.emit(v1, { count: 1, colors: ['#ffe27a', r.p.color], size: [0.25, 0.5], life: [0.3, 0.6], spread: 1.5, drag: 1 });
    }
    // whirl up what lies on the floor
    if (this.flutter && Math.random() < dt * 14) this.flutter.stir(r.pos.x, r.pos.z, 1.2, r.vel.x, r.vel.z);
  }

  protected onStruck(p: Player, at: THREE.Vector3): void {
    super.onStruck(p, at);
    if (this.place === 'stue') this.comment(pick([KAST.paw1, KAST.paw2]));
    if (this.place === 'hav') this.comment(KAST.arm);
  }
  protected onStrike(at: THREE.Vector3, reach: number): void {
    this.flutter?.stir(at.x, at.z, reach * 1.8, 0, 0);
    // what stood there is swept away
    for (const t of this.towers) {
      if (t.solid.off || Math.hypot(t.solid.x - at.x, t.solid.z - at.z) > reach + 0.6) continue;
      for (const b of t.blocks.splice(0)) this.loose.push({ o: b, vel: new THREE.Vector3((t.solid.x - at.x) * 3 + Math.random() * 6 - 3, 8 + Math.random() * 4, (t.solid.z - at.z) * 3 + Math.random() * 6 - 3), spin: new THREE.Vector3(Math.random() * 10 - 5, Math.random() * 8 - 4, Math.random() * 10 - 5), t: 0, r: t.size / 2 });
      t.solid.off = true;
      this.sound('shatter', { vol: 0.3, pitch: 0.6 });
    }
  }

  protected onWon(): void {
    super.onWon();
    for (const [, a] of this.arms) a.held.visible = false;
    for (const g of this.gifts) g.root.removeFromParent();
    this.gifts = [];
    for (const c of this.cushions) c.o.visible = false;
    if (this.tiger) this.tiger.head.parent!.visible = false;
    for (const t of this.towers) for (const b of t.blocks) b.visible = false;
    for (const s of this.shots) if (!s.live) this.removeShot(s);
    this.shots = this.shots.filter((s) => s.live);
    this.flutter?.burst(new THREE.Vector3(0, 9, 0), 160, 14, 0.9);
  }

  // ═════════════════════════════ the computer plays ═════════════════════════════

  protected think(p: Player, dt: number): void {
    const r = this.of(p);
    const a = this.arms.get(r)!;
    p.a = false;
    p.b = false;
    p.move.x = p.move.y = 0;
    a.botRoll = Math.max(0, a.botRoll - dt);
    if (!this.able(r)) return;
    // something is coming: roll
    for (const s of this.shots) {
      if (!s.live || s.by.p.team === p.team || a.botRoll > 0) continue;
      const dx = r.pos.x - s.pos.x;
      const dz = r.pos.z - s.pos.z;
      const v = Math.hypot(s.vel.x, s.vel.z);
      const ahead = (dx * s.vel.x + dz * s.vel.z) / v;
      const off = Math.abs(dx * s.vel.z - dz * s.vel.x) / v;
      if (ahead < 0 || ahead / v > 0.24 || off > 1.4) continue;
      a.botRoll = 1.2;
      if (Math.random() < 0.33) {
        p.move.x = -s.vel.z / v;
        p.move.y = s.vel.x / v;
        p.b = true;
        return;
      }
    }
    const foe = a.aim ?? this.target(r);
    r.goalT -= dt;
    const gift = this.gifts.find((g) => g.y < 4 && Math.hypot(g.root.position.x - r.pos.x, g.root.position.z - r.pos.z) < 9);
    if (gift) r.goal.copy(gift.root.position);
    else if (r.goalT <= 0 || Math.hypot(r.goal.x - r.pos.x, r.goal.z - r.pos.z) < 0.6) {
      r.goalT = 0.8 + Math.random() * 1.4;
      const side = foe ? Math.atan2(r.pos.x - foe.pos.x, r.pos.z - foe.pos.z) + (Math.random() - 0.5) * 1.9 : Math.random() * 6;
      const d = 6 + Math.random() * 4;
      const c = foe ? foe.pos : r.pos;
      r.goal.set(THREE.MathUtils.clamp(c.x + Math.sin(side) * d, -this.hx + 1.2, this.hx - 1.2), 0, THREE.MathUtils.clamp(c.z + Math.cos(side) * d, -this.hz + 1, this.hz - 1));
    }
    this.headFor(r, r.goal.x, r.goal.z);
    if (!foe) return;
    if (a.reload <= 0) {
      if (a.botHold < 0) a.botHold = 0.15 + Math.random() * 1.1;
      a.botHold -= dt;
      if (a.botHold > 0) p.a = true;
      else a.botHold = -1;
    }
  }
}
