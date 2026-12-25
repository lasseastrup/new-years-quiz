import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { FARVE, FARVE_TEKST } from '../../content/spil/farve.ts';
import { fair } from '../../engine/fair.ts';
import { ease, el, esc, pick } from '../../engine/util.ts';
import { TEAM_IDS, otherTeam } from '../../engine/state.ts';
import type { ArcadeSpec, Player } from '../arcade/arcade.ts';
import { Trail } from '../arcade/trail.ts';
import { biscuitTexture, brush, easel, numbersTexture, padTexture, roller } from './canvases.ts';
import { CourtGame, type Runner } from './court.ts';
import { Drops } from './drops.ts';
import { BigBall, meteor, RollingPin, Wave } from './hazards.ts';
import { PaintFloor } from './paintfloor.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  FARVEKAMPEN – two against two. What they run on gets their colour. A throws
//  a blob of paint (hold it for a bigger one), B rolls. Fast on their own
//  colour, slow on the others'. A huge ball paints for whoever pushed it last.
//
//  Havet:    a "paint by numbers" canvas. Waves wash it clean, the octopus inks.
//  Slikland: icing on a giant biscuit, and a rolling pin that flattens it all.
//  Månen:    paint that glows. B jumps, and the landing splashes. Meteors, and
//            a beam that swaps the colours.
//
//  In the last seconds the score is hidden; then the picture is judged.
// ─────────────────────────────────────────────────────────────────────────────

type Place = 'hav' | 'slik' | 'maane';

interface Brush {
  reload: number;
  /** How long A has been held (−1 = not). */
  charge: number;
  swing: number;
  mega: boolean;
  /** Seconds left with the roller, and with the fast shoes. */
  wide: number;
  shoes: number;
  brush: THREE.Object3D;
  roller: THREE.Object3D;
  /** The arm's own angles (the walking swings the arm in every frame, and gliding from there would make the brush shake). */
  ax: number;
  az: number;
  turn: number;
  /** Where the trail got its last blot. */
  lastX: number;
  lastZ: number;
  /** Paint in the face: seconds left. */
  wet: number;
  blobs: THREE.Mesh[];
  /** It jumped (the landing splashes). */
  jumped: boolean;
  botA: number;
  botB: number;
}

interface Blob {
  mesh: THREE.Mesh;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  by: Runner;
  size: number;
  r: number;
  drip: number;
  live: boolean;
}

interface Rock {
  mesh: THREE.Object3D;
  trail: Trail;
  at: THREE.Vector3;
  t: number;
  mark: THREE.Mesh;
}

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();
const G = 22;
/** The score is hidden for the last seconds. */
const SECRET = 9;

const SUB: Record<Place, string> = { hav: 'Mal lærredet, før bølgen kommer', slik: 'Glasur på verdens største småkage', maane: 'Lysende maling på Månen' };

export class PaintGame extends CourtGame {
  protected readonly kind = 'paint';
  protected readonly topSpeed = 7.4;
  private readonly place: Place;
  private floor2!: PaintFloor;
  private brushes = new Map<Runner, Brush>();
  private blobs: Blob[] = [];
  private spare: THREE.Mesh[] = [];
  private drops!: Drops;
  private paintMat: Record<TeamId | 'ink', THREE.MeshPhysicalMaterial> | null = null;
  private ball!: BigBall;
  private ballT = 6;
  private ballHits = 0;
  private wave: Wave | null = null;
  private pin: RollingPin | null = null;
  private rocks: Rock[] = [];
  private rockT = -1;
  private rocksLeft = 0;
  /** When the place itself joins in (seconds played). */
  private events: number[] = [];
  private eventNo = 0;
  private warnT = -1;
  private pinZ = 0;
  private counting = false;
  private secret = false;
  private scoreT = 0;
  private hits = 0;
  private readonly floorY = 0.42;
  private squelch = 0;

  protected readonly giftKinds: Record<string, [string, string]> = { mega: ['#dc3d94', '#ffd76a'], wide: ['#7a4fc0', '#ffe27a'], shoes: ['#3468c0', '#ffd0dc'] };

  constructor(...a: ConstructorParameters<typeof CourtGame>) {
    super(...a);
    this.place = this.worldId === 'slik' || this.worldId === 'maane' ? this.worldId : 'hav';
    this.visits = [0.24, 0.52, 0.72];
  }

  protected describe(): ArcadeSpec {
    const p = this.place;
    return {
      title: 'Farvekampen',
      icon: '🎨',
      sub: SUB[p],
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: 'Løb, og gulvet bliver jeres' },
        { icon: 'A', text: 'Kast maling! Hold nede for en stor klat' },
        { icon: 'B', text: p === 'maane' ? 'Hop, og land med et splat' : 'Rul en bred stribe' },
      ],
      rules: [FARVE.rule1, FARVE.rule2, FARVE[p]],
      variant: FARVE[p],
      seconds: CONFIG.games.paintSeconds,
    };
  }

  protected groundAt(): number {
    return this.floorY;
  }
  private color(t: TeamId): string {
    return CONFIG.teams[t].color;
  }

  // ═════════════════════════════ the place ═════════════════════════════

  protected build(): void {
    this.hx = 12.4;
    this.hz = 6.7;
    const { hx, hz, floorY } = this;
    const w = this.makeStage({ hx: hx + 1, hz: hz + 1, shadows: hx + 9 });
    const { scene } = this.view;
    const place = this.place;
    const [W, H] = [hx * 2, hz * 2];
    const map = place === 'hav' ? numbersTexture(W, H) : place === 'slik' ? biscuitTexture(W, H) : padTexture(W, H);
    this.floor2 = new PaintFloor(this.show.stage.renderer, {
      w: W,
      h: H,
      y: floorY,
      colors: { kids: this.color('kids'), adults: this.color('adults') },
      kind: place === 'slik' ? 'icing' : place === 'maane' ? 'neon' : 'paint',
      base: place === 'maane' ? { map, roughness: 0.42, metalness: 0.35 } : { map, roughness: 0.9 },
      grain: place === 'hav' ? { grain: 'cloth', size: 0.7, tint: 0.2, bump: 0.7 } : place === 'slik' ? { grain: 'stone', size: 0.7, tint: 0.2, bump: 0.35 } : { grain: 'metal', size: 1.2, tint: 0.12, bump: 0.08 },
    });
    scene.add(this.floor2.mesh);
    this.plant(easel(place, w.mats, hx, hz, floorY));

    const paint = (c: string, glow = 0) => new THREE.MeshPhysicalMaterial({ color: c, roughness: 0.12, clearcoat: 1, clearcoatRoughness: 0.05, emissive: c, emissiveIntensity: glow });
    const glow = place === 'maane' ? 0.45 : 0.06;
    this.paintMat = { kids: paint(this.color('kids'), glow), adults: paint(this.color('adults'), glow), ink: paint('#0c0918') };
    // (the first blob in the air, and the first meteor, mustn't make the picture stop)
    const blob = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3), this.paintMat.kids);
    blob.castShadow = true;
    this.inStock(blob, ...(place === 'maane' ? [meteor(w.mats, 0)] : []));
    const wet = paint('#ffffff');
    if (place === 'maane') {
      // the drops shine in their own colour too
      wet.onBeforeCompile = (s) => {
        s.fragmentShader = s.fragmentShader.replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance = diffuseColor.rgb * 0.45;');
      };
    } else wet.emissiveIntensity = 0;
    this.drops = new Drops(320, wet, (x, z) => (this.onCanvas(x, z) ? floorY : 0.05), (x, z, size, tag) => {
      if (tag && this.onCanvas(x, z)) this.floor2.splat(x, z, size * 2.1, tag === 1 ? 'kids' : tag === 2 ? 'adults' : 'ink', 0.4);
    });
    this.drops.gravity = place === 'maane' ? 9 : 24;
    scene.add(this.drops.mesh);

    const sx = hx - 2.6;
    this.line([[-sx, -1.6], [sx, -1.6], [-sx + 0.6, 2.8], [sx - 0.6, 2.8]]);
    for (const r of this.runners) {
      const b = brush(w.mats, r.p.color);
      const o = roller(w.mats, r.p.color);
      for (const t of [b, o]) {
        t.position.set(0, -0.6, 0);
        this.plant(t, r.p.fig.arms[1]);
      }
      o.visible = false;
      this.brushes.set(r, { reload: 0, charge: -1, swing: 0, mega: false, wide: 0, shoes: 0, brush: b, roller: o, ax: 0.32, az: 0.5, turn: 0, lastX: r.pos.x, lastZ: r.pos.z, wet: 0, blobs: [], jumped: false, botA: 0.5, botB: 3 });
      this.floor2.splat(r.pos.x, r.pos.z, 1.5, r.p.team, 1);
    }
    this.ball = new BigBall(1.35, place === 'hav' ? 'beach' : place === 'slik' ? 'mint' : 'disco', { kids: this.color('kids'), adults: this.color('adults') });
    scene.add(this.ball.root);

    if (place === 'hav') {
      this.wave = new Wave(hz, hx * 2 + 22, floorY);
      scene.add(this.wave.mesh);
    } else if (place === 'slik') {
      this.pin = new RollingPin(w.mats, hz * 0.62);
      this.plant(this.pin.root);
    }
    const T = CONFIG.games.paintSeconds;
    this.events = [T * 0.36, T * 0.62];
    this.frame({ hx: hx + 0.9, hz: hz + 0.8, pitch: 34, fov: 39, y: floorY, top: 0.4 });
    this.floor2.update(0);
  }

  private onCanvas(x: number, z: number): boolean {
    return Math.abs(x) < this.hx && Math.abs(z) < this.hz;
  }

  protected begin(): void {
    this.showScore();
  }

  protected scoreText(team: TeamId): string {
    return this.secret ? '?' : `${this.score[team]}%`;
  }
  private showScore(): void {
    for (const t of TEAM_IDS) this.setPoints(t, Math.round(this.floor2.share[t] * 100), true);
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected speedOf(r: Runner): number {
    const b = this.brushes.get(r)!;
    const on = this.floor2.at(r.pos.x, r.pos.z);
    const k = r.y > 0.05 ? 1 : on === r.p.team ? 1.2 : on === null ? 1 : on === 'ink' ? 0.55 : 0.64;
    return this.topSpeed * fair.of('paintSpeed', r.p.team) * k * (b.charge >= 0 ? 0.7 : 1) * (b.shoes > 0 ? 1.45 : 1);
  }

  protected tick(dt: number): void {
    if (this.counting) {
      for (const p of this.players) p.move.x = p.move.y = 0;
      for (const p of this.players) p.a = p.b = false;
    }
    this.moveRunners(dt);
    if (!this.counting) {
      for (const r of this.runners) this.paint(r, dt);
      this.moveGifts(dt);
      this.moveBall(dt);
      this.happen(dt);
      this.scoreT -= dt;
      if (this.scoreT <= 0) {
        this.scoreT = 0.2;
        this.showScore();
      }
      if (!this.secret && this.left < SECRET) {
        this.secret = true;
        this.showScore();
        this.message(FARVE_TEKST.hidden, 'info', 1.8);
        this.comment(FARVE.hidden, true);
        this.sound('glitch', { vol: 0.5 });
      }
    }
  }

  protected idle(dt: number): void {
    super.idle(dt);
    if (!this.floor2) return;
    this.moveBlobs(dt);
    this.drops.update(dt);
    this.moveRocks(dt);
    this.wave?.update(dt);
    this.floor2.update(dt);
    for (const b of this.brushes.values()) {
      b.wet = Math.max(0, b.wet - dt);
      b.blobs.forEach((m, i) => m.scale.setScalar(Math.max(0.001, Math.min(1, b.wet * 1.4 - i * 0.12))));
    }
  }

  private paint(r: Runner, dt: number): void {
    const b = this.brushes.get(r)!;
    const team = r.p.team;
    const size = fair.of('paintBrush', team);
    b.reload = Math.max(0, b.reload - dt);
    b.swing = Math.max(0, b.swing - dt / 0.28);
    b.wide = Math.max(0, b.wide - dt);
    b.shoes = Math.max(0, b.shoes - dt);
    if (r.bDown) {
      b.charge = -1;
      if (this.place === 'maane') this.jump(r, b);
      else if (this.tumble(r)) this.sound('squish', { vol: 0.5, pitch: 0.8 });
    }
    // landed after a jump
    if (b.jumped && r.y <= 0) {
      b.jumped = false;
      this.floor2.splat(r.pos.x, r.pos.z, 2.35 * size, team, 1);
      this.drops.crown(v0.set(r.pos.x, this.floorY + 0.3, r.pos.z), 16, 5, 0.2, r.p.color, team === 'kids' ? 1 : 2);
      this.sound('splash', { vol: 0.6, pitch: 1 + Math.random() * 0.2 });
      this.shake(0.12);
      this.bump(r, 2.4);
    }
    // the feet (and the brush) paint
    if (r.y <= 0.1 && r.flat <= 0) {
      const dx = r.pos.x - b.lastX;
      const dz = r.pos.z - b.lastZ;
      const d = Math.hypot(dx, dz);
      if (d > 0.36) {
        const R = (this.rolling(r) ? 1.25 : b.wide > 0 ? 1.75 : r.down > 0 ? 1 : 0.86) * size;
        this.floor2.splat(r.pos.x, r.pos.z, R, team, 0.12, 1 + Math.min(0.5, d * 0.5), Math.atan2(dz, dx));
        b.lastX = r.pos.x;
        b.lastZ = r.pos.z;
        this.squelch -= d;
        if (this.squelch < 0) {
          this.squelch = 3 + Math.random() * 2;
          this.sound('squish', { vol: 0.1, pitch: 1.3 + Math.random() * 0.6 });
        }
        if (Math.random() < 0.35) this.drops.throw(v0.set(r.pos.x, this.floorY + 0.2, r.pos.z), v1.set(-dx * 3 + (Math.random() - 0.5) * 3, 2.5 + Math.random() * 2.5, -dz * 3 + (Math.random() - 0.5) * 3), 0.07 + Math.random() * 0.08, r.p.color);
      }
    } else {
      b.lastX = r.pos.x;
      b.lastZ = r.pos.z;
    }
    if (!this.able(r) || this.rolling(r)) {
      b.charge = -1;
      // (from here the arm goes on when it's back on its feet)
      const arm = r.p.fig.arms[1].rotation;
      b.ax = arm.x;
      b.az = arm.z;
      b.turn = 0;
      return;
    }
    if (r.p.a && b.reload <= 0) b.charge = Math.min(1, Math.max(0, b.charge) + dt / 0.85);
    else if (b.charge >= 0) this.throwPaint(r, b);
  }

  private jump(r: Runner, b: Brush): void {
    if (!this.able(r) || r.y > 0.02 || r.rollCool > 0) return;
    r.vy = 6.4;
    r.y = 0.01;
    r.rollCool = 0.35;
    b.jumped = true;
    r.squashV -= 7;
    this.sound('boing', { vol: 0.35, pitch: 1.2 + Math.random() * 0.2 });
    this.puff(r.pos, 5, '#aab4d8');
  }

  /** Whoever stands close is pushed. */
  private bump(by: Runner, reach: number): void {
    for (const o of this.runners) {
      if (o.p.team === by.p.team || o.safe > 0 || o.flat > 0 || o.y > 1.2) continue;
      const dx = o.pos.x - by.pos.x;
      const dz = o.pos.z - by.pos.z;
      if (Math.hypot(dx, dz) > reach) continue;
      this.knock(o, dx, dz, 9, 0.8);
      this.stain(o, by.p.team);
    }
  }

  /** A blob in the direction the figure looks – and rather at an opponent than past them. */
  private throwPaint(r: Runner, b: Brush): void {
    const k = Math.max(0, b.charge);
    b.charge = -1;
    b.swing = 1;
    b.reload = 0.4 + k * 0.35;
    const mega = b.mega;
    b.mega = false;
    let dist = mega ? 8 : 4.6 + k * 5;
    let face = r.face;
    let best = 0.75;
    for (const o of this.runners) {
      if (o.p.team === r.p.team || o.flat > 0) continue;
      const dx = o.pos.x + o.vel.x * 0.4 - r.pos.x;
      const dz = o.pos.z + o.vel.z * 0.4 - r.pos.z;
      const d = Math.hypot(dx, dz);
      const to = Math.atan2(dx, dz);
      const turn = Math.abs(Math.atan2(Math.sin(to - r.face), Math.cos(to - r.face)));
      if (turn > best || d > dist + 3 || d < 1.5) continue;
      best = turn;
      face = to;
      dist = Math.min(dist + 2, d);
    }
    r.face = face;
    r.p.fig.root.rotation.y = face;
    const from = v0.set(r.pos.x + Math.sin(face) * 0.9, r.pos.y + r.y + 2.3, r.pos.z + Math.cos(face) * 0.9);
    const T = 0.36 + dist * 0.045;
    const drop = from.y - this.floorY;
    const g = this.blobG;
    const size = mega ? 1.05 : 0.34 + k * 0.34;
    const mesh = this.spare.pop() ?? new THREE.Mesh(new THREE.IcosahedronGeometry(1, 3));
    mesh.material = this.paintMat![r.p.team];
    mesh.castShadow = true;
    this.view.scene.add(mesh);
    this.blobs.push({
      mesh,
      pos: from.clone(),
      vel: new THREE.Vector3((Math.sin(face) * dist) / T, 0.5 * g * T - drop / T, (Math.cos(face) * dist) / T),
      by: r,
      size,
      r: (mega ? 4.4 : 1.45 + k * 1.45) * fair.of('paintBrush', r.p.team),
      drip: 0,
      live: true,
    });
    r.squashV -= 3;
    this.sound('whoosh', { vol: 0.25 + k * 0.25, pitch: 1.2 - k * 0.3 });
    this.sound('squish', { vol: 0.3, pitch: 1 - k * 0.2 });
    this.show.input.rumble(r.p.team, 0.1, 0.2 + k * 0.4, 60, r.p.slot);
  }
  private get blobG(): number {
    return this.place === 'maane' ? G * 0.6 : G;
  }

  private moveBlobs(dt: number): void {
    for (const b of this.blobs) {
      b.vel.y -= this.blobG * dt;
      b.pos.addScaledVector(b.vel, dt);
      const v = b.vel.length();
      const long = 1 + Math.min(0.7, v * 0.03);
      const w = Math.sin(this.time * 34) * 0.12;
      b.mesh.position.copy(b.pos);
      b.mesh.quaternion.setFromUnitVectors(UP, v0.copy(b.vel).divideScalar(v || 1));
      b.mesh.scale.set((b.size * (1 + w)) / Math.sqrt(long), b.size * long, (b.size * (1 - w)) / Math.sqrt(long));
      b.drip -= dt;
      const team = b.by.p.team;
      if (b.drip <= 0) {
        b.drip = 0.045;
        this.drops.throw(b.pos, v1.set(b.vel.x * 0.35 + (Math.random() - 0.5) * 2, b.vel.y * 0.3, b.vel.z * 0.35 + (Math.random() - 0.5) * 2), 0.09 + b.size * 0.12 * Math.random(), b.by.p.color, team === 'kids' ? 1 : 2);
      }
      if (this.phase === 'play' && !this.counting) {
        for (const o of this.runners) {
          if (o.p.team === team || o.safe > 0 || o.flat > 0 || this.rolling(o)) continue;
          if (Math.hypot(o.pos.x - b.pos.x, o.pos.z - b.pos.z) > 0.75 + b.size || b.pos.y - b.size > o.pos.y + o.y + 3.2) continue;
          this.hit(o, b);
          b.live = false;
          break;
        }
        const ball = this.ball;
        if (b.live && ball.on && b.pos.distanceTo(ball.pos) < ball.r + b.size) {
          this.pushBall(b.vel.x * (0.35 + b.size * 0.5), b.vel.z * (0.35 + b.size * 0.5), team);
          this.floor2.splat(ball.pos.x, ball.pos.z, b.r * 0.8, team, 1);
          this.drops.crown(b.pos, 14, 5, 0.18, b.by.p.color);
          this.sound('splash', { vol: 0.6 });
          b.live = false;
        }
      }
      if (b.live && b.pos.y < (this.onCanvas(b.pos.x, b.pos.z) ? this.floorY : 0) + b.size * 0.3) {
        b.live = false;
        this.splash(b);
      }
      if (!b.live) {
        b.mesh.removeFromParent();
        this.spare.push(b.mesh);
      }
    }
    if (this.blobs.some((b) => !b.live)) this.blobs = this.blobs.filter((b) => b.live);
  }

  private splash(b: Blob): void {
    const team = b.by.p.team;
    const big = b.r > 3.6;
    const slide = Math.atan2(b.vel.z, b.vel.x);
    this.floor2.splat(b.pos.x, b.pos.z, b.r, team, 1, 1.15, slide);
    const from = v0.set(b.pos.x, this.floorY + 0.2, b.pos.z);
    this.drops.crown(from, big ? 44 : 10 + Math.round(b.r * 5), big ? 10 : 4 + b.r * 1.3, 0.1 + b.r * 0.055, b.by.p.color, team === 'kids' ? 1 : 2);
    this.sound('splash', { vol: 0.3 + b.r * 0.14, pitch: 1.5 - b.r * 0.2 + Math.random() * 0.2 });
    if (big) {
      this.shake(0.7);
      this.sound('boom', { vol: 0.4, pitch: 1.1 });
      this.show.stage.fx.confetti(this.view.project(from).x, this.view.project(from).y, 40, 0.7);
      for (const o of this.runners) {
        const dx = o.pos.x - from.x;
        const dz = o.pos.z - from.z;
        if (o.p.team === team || o.safe > 0 || o.flat > 0 || Math.hypot(dx, dz) > b.r * 0.85) continue;
        this.knock(o, dx, dz, 11, 1.1);
        this.stain(o, team);
      }
    }
  }

  private hit(o: Runner, b: Blob): void {
    const by = b.by.p;
    this.hits++;
    this.knock(o, b.vel.x, b.vel.z, 6 + b.size * 6, 0.75 + b.size * 0.4);
    this.stain(o, by.team);
    this.floor2.splat(o.pos.x, o.pos.z, Math.max(1.7, b.r), by.team, 1);
    this.drops.crown(v0.copy(b.pos), 22, 6, 0.2, by.color, by.team === 'kids' ? 1 : 2);
    this.popAt(v0.set(o.pos.x, o.pos.y + 3.6, o.pos.z), pick(FARVE_TEKST.splat), '', by.color);
    this.sound('splash', { vol: 0.9, pitch: 1.1 });
    this.sound('slap', { vol: 0.6 });
    this.hitStop(0.05);
    this.shake(0.3);
    this.show.input.rumble(o.p.team, 0.8, 0.6, 240, o.p.slot);
    this.show.input.rumble(by.team, 0.2, 0.5, 90, by.slot);
    by.fig.mood('happy', 1);
    this.show.state.count(by.member, 'hits');
    this.show.state.count(o.p.member, 'taken');
    if (Math.random() < 0.5 || this.hits === 1) this.comment(pick([FARVE.hit1, FARVE.hit2, FARVE.hit3]));
  }

  /** The other team's paint sticks to the figure for a while. */
  private stain(o: Runner, by: TeamId | 'ink'): void {
    const b = this.brushes.get(o)!;
    b.wet = 5.5;
    const mat = this.paintMat![by];
    if (!b.blobs.length) {
      const f = o.p.fig;
      const spots: [THREE.Object3D, number, number, number, number, number, number][] = [
        [f.head, 0.2, 0.34, 0.42, 0.25, 0.2, 0.12],
        [f.head, -0.3, 0.5, 0.26, 0.2, 0.17, 0.12],
        [f.head, 0.02, 0.08, 0.5, 0.13, 0.2, 0.08],
        [f.body, 0.16, 1.05, 0.4, 0.22, 0.26, 0.1],
        [f.body, -0.24, 0.82, 0.36, 0.17, 0.2, 0.1],
      ];
      for (const [parent, x, y, z, sx, sy, sz] of spots) {
        const m = new THREE.Mesh(new THREE.SphereGeometry(1, 16, 12).scale(sx, sy, sz), mat);
        m.position.set(x, y, z);
        m.castShadow = true;
        parent.add(m);
        b.blobs.push(m);
      }
    }
    for (const m of b.blobs) m.material = mat;
  }

  // ═════════════════════════════ the ball ═════════════════════════════

  private moveBall(dt: number): void {
    const b = this.ball;
    if (!b.on) {
      this.ballT -= dt;
      if (this.ballT > 0) return;
      b.drop(0, 0, 15);
      this.message(FARVE_TEKST.ball, 'info', 1.5);
      this.comment(this.show.state.firstTime('paint:ball') ? FARVE.ball1 : FARVE.ball2, true);
      this.sound('whistle', { vol: 0.5 });
      return;
    }
    const wasX = b.pos.x;
    const wasZ = b.pos.z;
    const hit = b.update(dt, this.floorY, this.hx, this.hz, this.place === 'maane' ? 11 : 24);
    if (hit > 3) {
      this.sound('bump', { vol: Math.min(0.9, hit * 0.06), pitch: 0.7 });
      if (hit > 7) this.shake(0.25);
      if (b.owner && hit > 5) this.floor2.splat(b.pos.x, b.pos.z, 1.8, b.owner, 1);
    }
    if (b.owner && b.y < 0.2) {
      const d = Math.hypot(b.pos.x - wasX, b.pos.z - wasZ);
      if (d > 0.005) this.floor2.splat(b.pos.x, b.pos.z, 0.98, b.owner, 0.05, 1 + d, Math.atan2(b.pos.z - wasZ, b.pos.x - wasX));
    }
    if (b.y > 2.5) return;
    for (const r of this.runners) {
      if (r.flat > 0 || r.y > 2.4) continue;
      const dx = b.pos.x - r.pos.x;
      const dz = b.pos.z - r.pos.z;
      const d = Math.hypot(dx, dz) || 0.01;
      const need = b.r + 0.62;
      if (d > need) continue;
      const nx = dx / d;
      const nz = dz / d;
      const into = r.vel.x * nx + r.vel.z * nz - (b.vel.x * nx + b.vel.z * nz);
      const fast = Math.hypot(b.vel.x, b.vel.z);
      // it runs over an opponent
      if (b.owner && b.owner !== r.p.team && fast > 7.5 && -(b.vel.x * nx + b.vel.z * nz) > 3 && r.safe <= 0 && r.down <= 0) {
        this.knock(r, b.vel.x, b.vel.z, 8, 1);
        this.stain(r, b.owner);
        this.popAt(v0.set(r.pos.x, r.pos.y + 3.4, r.pos.z), 'BONK!', 'bad');
        this.sound('thud', { vol: 0.8 });
        this.shake(0.3);
        continue;
      }
      const push = need - d;
      b.pos.x += nx * push;
      b.pos.z += nz * push;
      if (into > 0 && r.down <= 0) this.pushBall(nx * into * (this.rolling(r) ? 1.75 : 1.45) + nx * 1.5, nz * into * (this.rolling(r) ? 1.75 : 1.45) + nz * 1.5, r.p.team, r);
    }
  }

  private pushBall(vx: number, vz: number, team: TeamId, by?: Runner): void {
    const b = this.ball;
    b.vel.x += vx;
    b.vel.z += vz;
    const v = Math.hypot(b.vel.x, b.vel.z);
    const top = 17;
    if (v > top) {
      b.vel.x *= top / v;
      b.vel.z *= top / v;
    }
    const power = Math.hypot(vx, vz);
    if (b.give(team)) {
      this.drops.crown(b.pos, 14, 5, 0.16, this.color(team), team === 'kids' ? 1 : 2);
      this.sound('squish', { vol: 0.6, pitch: 0.8 });
      this.ballHits++;
    }
    if (power > 6) {
      this.sound('kick', { vol: Math.min(1, power * 0.06) });
      if (by) this.show.input.rumble(by.p.team, 0.3, 0.6, 100, by.p.slot);
      if (power > 12) this.hitStop(0.04);
    }
  }

  // ═════════════════════════════ the place joins in ═════════════════════════════

  private happen(dt: number): void {
    if (this.events.length && this.played > this.events[0]) {
      this.events.shift();
      this.eventNo++;
      this.warnT = 1.5;
      const first = this.eventNo === 1;
      if (this.wave) {
        this.message(FARVE_TEKST.wave, 'warn', 1.6);
        this.comment(first ? FARVE.wave1 : FARVE.wave2, true);
        this.sound('wave', { vol: 1.1 });
      } else if (this.pin) {
        this.message(FARVE_TEKST.pin, 'warn', 1.6);
        this.comment(first ? FARVE.pin1 : FARVE.pin2, true);
        this.sound('roll', { vol: 1 });
        this.pinZ = (first ? -1 : 1) * this.hz * 0.42;
        this.pin.start(first ? 1 : -1, this.hx + 13, this.pinZ, this.floorY);
        this.warnT = 0;
      } else {
        this.message(FARVE_TEKST.meteor, 'warn', 1.6);
        this.comment(first ? FARVE.meteor1 : FARVE.meteor2, true);
        this.sound('drumroll', { vol: 0.5 });
      }
    }
    if (this.warnT > 0 && (this.warnT -= dt) <= 0) {
      if (this.wave) this.wave.roll();
      else if (!this.pin) {
        this.rocksLeft = 13;
        this.rockT = 0;
      }
    }
    if (this.wave && this.wave.t >= 0) this.washed(dt);
    if (this.pin?.on) this.rolled(dt);
    if (this.rocksLeft > 0 && (this.rockT -= dt) <= 0) {
      this.rockT = 0.2 + Math.random() * 0.22;
      this.rocksLeft--;
      this.dropRock();
    }
  }

  private washT = 0;
  private washed(dt: number): void {
    const w = this.wave!;
    this.washT -= dt;
    if (this.washT <= 0 && w.rising) {
      this.washT = 0.05;
      for (let x = -this.hx; x <= this.hx; x += 1.25) {
        const z = w.front(x) - 0.9;
        if (z > -this.hz - 1) this.floor2.splat(x + Math.random() * 0.6, z, 1.15, null, 0.5);
      }
    }
    if (!w.rising) return;
    for (const r of this.runners) {
      const f = w.front(r.pos.x);
      if (r.pos.z > f + 0.3 || r.safe > 0 || r.y > 1.6) continue;
      this.knock(r, (Math.random() - 0.5) * 2, 3, 10, 1.1);
      this.brushes.get(r)!.wet = 0;
      this.splashWater(r.pos);
      this.popAt(v0.set(r.pos.x, r.pos.y + 3.4, r.pos.z), 'PLASK!', 'info');
      this.sound('splash', { vol: 1, pitch: 0.7 });
      this.show.input.rumble(r.p.team, 0.8, 0.8, 300, r.p.slot);
      this.show.state.count(r.p.member, 'falls');
    }
    const b = this.ball;
    if (b.on && b.pos.z < w.front(b.pos.x) + b.r) b.vel.z += 40 * dt;
  }
  private splashWater(at: THREE.Vector3): void {
    this.drops.crown(v0.set(at.x, at.y + 0.6, at.z), 24, 7, 0.17, '#bfeef2');
  }

  private wipeX = 0;
  private rolled(dt: number): void {
    const p = this.pin!;
    p.update(dt, this.hx + 13);
    const { x, z } = p.root.position;
    if (Math.abs(x) < this.hx + 2) this.shake(0.12);
    if (Math.abs(x - this.wipeX) > 0.45 && Math.abs(x) < this.hx + 0.8) {
      this.wipeX = x;
      for (let k = -p.half + 0.5; k <= p.half - 0.4; k += 0.95) this.floor2.splat(x, z + k, 0.95, null, 0.1);
      if (Math.random() < 0.6) this.puff(v1.set(x - p.dir, this.floorY, z + (Math.random() * 2 - 1) * p.half), 2, '#fff6e8');
    }
    for (const r of this.runners) {
      if (r.flat > 0 || r.y > 2 || !p.over(r.pos.x, r.pos.z, 0.5)) continue;
      this.flatten(r, 1.7);
      this.popAt(v0.set(r.pos.x, r.pos.y + 2.6, r.pos.z), 'MOS!', 'bad');
      this.sound('squish', { vol: 1, pitch: 0.6 });
      this.sound('squeak', { vol: 0.5, pitch: 0.7 });
      this.show.input.rumble(r.p.team, 1, 1, 400, r.p.slot);
      this.show.state.count(r.p.member, 'flat');
      this.comment(FARVE.flat);
    }
    const b = this.ball;
    if (b.on && Math.abs(b.pos.x - x) < p.r + b.r && Math.abs(b.pos.z - z) < p.half + 0.4 && b.vel.x * p.dir < p.speed * 1.5) b.vel.x = p.dir * p.speed * 1.9;
  }

  private dropRock(): void {
    const near = Math.random() < 0.4 ? pick(this.runners).pos : null;
    const x = THREE.MathUtils.clamp(near ? near.x + (Math.random() - 0.5) * 3 : (Math.random() * 2 - 1) * this.hx, -this.hx + 1, this.hx - 1);
    const z = THREE.MathUtils.clamp(near ? near.z + (Math.random() - 0.5) * 3 : (Math.random() * 2 - 1) * this.hz, -this.hz + 1, this.hz - 1);
    const mesh = meteor(this.land.mats, this.rocksLeft + this.eventNo * 40);
    const trail = new Trail(18, '#ff8a2a');
    const mark = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.5, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(2.2, 0.35, 0.1), transparent: true, opacity: 0, depthWrite: false }));
    mark.position.set(x, this.floorY + 0.05, z);
    this.view.scene.add(mesh, trail.mesh, mark);
    this.rocks.push({ mesh, trail, at: new THREE.Vector3(x, this.floorY, z), t: 0, mark });
  }

  private moveRocks(dt: number): void {
    const T = 1.15;
    for (const r of this.rocks) {
      r.t += dt;
      const k = r.t / T;
      if (k < 1) {
        const up = (1 - k) * T * 26;
        r.mesh.position.set(r.at.x + up * 0.42, r.at.y + up, r.at.z - up * 0.3);
        r.mesh.rotation.set(r.t * 5, r.t * 3, 0);
        r.trail.add(r.mesh.position, 0.75);
        r.mark.scale.setScalar(1.9 - k * 0.9);
        (r.mark.material as THREE.MeshBasicMaterial).opacity = Math.min(1, k * 3) * (0.8 + 0.2 * Math.sin(r.t * 11));
      } else if (r.mesh.visible) {
        r.mesh.visible = false;
        r.mark.visible = false;
        this.floor2.splat(r.at.x, r.at.z, 1.75, null, 0.8);
        this.boom(v0.copy(r.at).setY(r.at.y + 0.3), { size: 0.7, color: '#ff8a2a' });
        this.dust(r.at, 1.6, '#8f95aa', 12);
        if (this.phase === 'play' && !this.counting)
          for (const o of this.runners) {
            const dx = o.pos.x - r.at.x;
            const dz = o.pos.z - r.at.z;
            if (Math.hypot(dx, dz) > 1.95 || o.safe > 0 || o.flat > 0 || o.y > 2.5) continue;
            this.knock(o, dx, dz, 9, 1);
            this.show.input.rumble(o.p.team, 0.9, 0.9, 300, o.p.slot);
            this.show.state.count(o.p.member, 'falls');
          }
      } else r.trail.strength = Math.max(0, 1 - (r.t - T) * 3);
    }
    if (this.rocks.some((r) => r.t > T + 0.5))
      this.rocks = this.rocks.filter((r) => {
        if (r.t <= T + 0.5) return true;
        r.mesh.removeFromParent();
        r.mark.removeFromParent();
        r.trail.mesh.removeFromParent();
        r.trail.dispose();
        return false;
      });
  }

  // ── the one who lives here ──

  protected strikeAt(): THREE.Vector3 | null {
    return this.counting ? null : super.strikeAt();
  }

  protected onStrike(at: THREE.Vector3, reach: number): void {
    if (this.counting) return;
    if (this.place === 'hav') {
      this.floor2.splat(at.x, at.z, reach * 1.35, 'ink', 1);
      this.drops.crown(v0.copy(at).setY(at.y + 0.4), 40, 9, 0.28, '#0c0918', 3);
      this.sound('splash', { vol: 1.1, pitch: 0.6 });
      this.comment(FARVE.ink);
    } else if (this.place === 'slik') {
      // squeezed out to all sides
      this.floor2.splat(at.x, at.z, reach * 1.05, null, 0.3);
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        const t: TeamId = i % 2 ? 'kids' : 'adults';
        this.floor2.splat(at.x + Math.cos(a) * reach * 1.25, at.z + Math.sin(a) * reach * 1.25, 0.9, t, 1, 1.5, a);
      }
      for (const t of TEAM_IDS) this.drops.crown(v0.copy(at).setY(at.y + 0.4), 20, 9, 0.26, this.color(t), t === 'kids' ? 1 : 2);
      this.sound('squish', { vol: 1.2, pitch: 0.5 });
      this.comment(FARVE.viggo);
    } else {
      this.swapColours(at, reach * 1.7);
      this.message(FARVE_TEKST.swap, 'info', 1.4);
      this.sound('zap', { vol: 0.9 });
      this.comment(FARVE.beam);
    }
  }

  /** What was theirs is now the others'. */
  private swapColours(at: THREE.Vector3, reach: number): void {
    const c = 0.5;
    const list: [number, number, TeamId][] = [];
    for (let x = -reach; x <= reach; x += c) {
      for (let z = -reach; z <= reach; z += c) {
        if (x * x + z * z > reach * reach) continue;
        const on = this.floor2.at(at.x + x, at.z + z);
        if (on === 'kids' || on === 'adults') list.push([at.x + x, at.z + z, otherTeam(on)]);
      }
    }
    for (const [x, z, t] of list) this.floor2.splat(x, z, c * 0.92, t, 0);
    this.floor2.ripple(at.x, at.z);
  }

  protected onStruck(p: Player, at: THREE.Vector3): void {
    super.onStruck(p, at);
    if (this.place === 'hav') this.stain(this.of(p), 'ink');
  }

  protected onGift(kind: string, r: Runner): string {
    const b = this.brushes.get(r)!;
    if (kind === 'mega') {
      b.mega = true;
      b.reload = 0;
      return FARVE_TEKST.mega;
    }
    if (kind === 'wide') {
      b.wide = 9;
      return FARVE_TEKST.wide;
    }
    b.shoes = 9;
    return FARVE_TEKST.shoes;
  }

  // ═════════════════════════════ the end: the picture is judged ═════════════════════════════

  /** (While the picture is being judged there's nothing left to stop, only a line that can be cut short.) */
  next(): boolean {
    if (this.phase !== 'play' || !this.counting) return super.next();
    this.skipLine();
    return true;
  }

  protected timeUp(): void {
    if (this.counting) return;
    this.counting = true;
    this.left = Infinity;
    void this.run(() => this.judge());
  }

  private async judge(): Promise<void> {
    const { audio } = this.show;
    this.endTwist();
    audio.play('bell');
    audio.play('freeze', { vol: 0.5 });
    audio.setIntensity(0.25, 0);
    this.message('PENSLERNE NED!', 'good', 1.8);
    for (const g of this.gifts) g.root.removeFromParent();
    this.gifts = [];
    if (this.ball.on) {
      // the ball bursts, so the whole picture can be seen
      this.drops.crown(this.ball.pos, 26, 8, 0.2, this.ball.owner ? this.color(this.ball.owner) : '#ffffff');
      this.ball.on = this.ball.root.visible = false;
      this.sound('pop', { pitch: 0.6 });
    }
    for (const r of this.runners) this.brushes.get(r)!.charge = -1;
    this.comment(FARVE.stop, true);
    await this.wait(1.25);
    // everybody off the canvas, so it can be seen
    const from = this.runners.map((r) => r.pos.clone());
    const y = 0.06;
    const spot = this.runners.map((r) => new THREE.Vector3((r.p.team === 'kids' ? -1 : 1) * (this.hx + 2.4), 0, (r.p.slot ? 2.6 : -1.4)));
    this.runners.forEach((r) => this.sound('boing', { vol: 0.3, pitch: 0.9 + r.p.index * 0.15, delay: r.p.index * 0.07 }));
    const leave = this.onFrame(() => {
      this.runners.forEach((r, i) => {
        r.p.fig.root.position.set(r.pos.x, r.pos.y + r.y, r.pos.z);
        r.p.fig.root.rotation.y += (0 - r.p.fig.root.rotation.y) * 0.1;
        void i;
      });
    });
    const top = new THREE.Vector3(0, 33.5, 5.4);
    this.look(top, new THREE.Vector3(0, 0, 1.5), 38, 1.9);
    const { dof } = this.view.pipe;
    const blur = dof.amount;
    await this.tl.tween(
      0.9,
      (v) => {
        dof.amount = blur * (1 - v);
        this.floor2.dry = v * 0.55;
        this.runners.forEach((r, i) => {
          r.pos.lerpVectors(from[i], spot[i], v);
          r.pos.y = THREE.MathUtils.lerp(this.floorY, y, v);
          r.y = Math.sin(v * Math.PI) * 3.4;
        });
      },
      ease.inOutSine,
    );
    const s = this.floor2.share;
    const pct: Record<TeamId, number> = { kids: Math.round(s.kids * 1000) / 10, adults: Math.round(s.adults * 1000) / 10 };
    const bar = el('div', 'fa-judge', TEAM_IDS.map((t) => `<div class="fa-side ${t}" style="--team:${this.color(t)}"><i></i><b>0 %</b></div>`).join(''));
    this.root.appendChild(bar);
    const sides = TEAM_IDS.map((t) => bar.querySelector<HTMLElement>(`.${t}`)!);
    audio.play('drumroll', { vol: 0.8 });
    const max = Math.max(pct.kids, pct.adults);
    // both grow together, until only one is left
    await this.tl.tween(
      2.5,
      (v) => {
        TEAM_IDS.forEach((t, i) => {
          const k = Math.min(pct[t], v * max);
          sides[i].style.width = `${(k / Math.max(100, pct.kids + pct.adults)) * 100}%`;
          sides[i].querySelector('b')!.textContent = `${k.toFixed(1).replace('.', ',')} %`;
        });
      },
      ease.inOutSine,
    );
    this.secret = false;
    for (const t of TEAM_IDS) this.setPoints(t, Math.round(pct[t]));
    const team: TeamId | null = pct.kids === pct.adults ? null : pct.kids > pct.adults ? 'kids' : 'adults';
    if (team) sides[TEAM_IDS.indexOf(team)].classList.add('best');
    audio.play('tada');
    this.shake(0.3);
    const plate = el('div', 'fa-plate', `<b>»${esc(pick(FARVE_TEKST.titler))}«</b><span>Olie og sved på gulv, ${new Date().getFullYear()}</span><em>${esc(pick(FARVE_TEKST.priser))}</em>`);
    this.root.appendChild(plate);
    await this.say(pick([FARVE.art1, FARVE.art2, FARVE.art3, FARVE.art4]), { bubble: false });
    await this.wait(0.5);
    bar.classList.add('out');
    plate.classList.add('out');
    window.setTimeout(() => {
      bar.remove();
      plate.remove();
    }, 600);
    leave();
    this.counting = false;
    dof.amount = blur;
    this.win(team);
  }

  protected onWon(): void {
    super.onWon();
    this.ball.root.visible = false;
    if (this.pin) this.pin.root.visible = false;
    for (const r of this.runners) {
      const b = this.brushes.get(r)!;
      b.brush.visible = b.roller.visible = false;
      b.wet = 0;
    }
  }
  protected partyAt(): THREE.Vector3 {
    return new THREE.Vector3(0, this.floorY, 0);
  }

  // ═════════════════════════════ how it looks ═════════════════════════════

  protected limbs(r: Runner, dt: number): void {
    const b = this.brushes.get(r)!;
    const f = r.p.fig;
    const arm = f.arms[1];
    const k = 1 - Math.exp(-dt * 24);
    const wide = b.wide > 0 && b.charge < 0 && b.swing <= 0;
    b.roller.visible = wide;
    b.brush.visible = !wide;
    const v = Math.hypot(r.vel.x, r.vel.z);
    // the brush is dragged along behind, or pushed in front (the roller)
    let x = wide ? -0.85 : 0.32 + Math.sin(this.time * 9) * 0.1 * Math.min(1, v / 5);
    let z = wide ? -0.35 : 0.5;
    let turn = 0;
    if (b.charge >= 0) {
      x = -3.3 - b.charge * 0.4;
      z = 0.3;
      turn = -0.5 * (0.5 + b.charge * 0.5);
    } else if (b.swing > 0) {
      const t = 1 - b.swing;
      x = -3.4 + t * 3.1;
      z = 0.2;
      turn = -0.45 + t * 0.9;
    }
    b.ax += (x - b.ax) * k;
    b.az += (z - b.az) * k;
    b.turn += (turn - b.turn) * k;
    arm.rotation.x = b.ax;
    arm.rotation.z = b.az;
    f.body.rotation.y += b.turn;
    b.brush.rotation.x = b.charge >= 0 || b.swing > 0 ? 0 : -0.15;
    const s = b.mega ? 1.5 + Math.sin(this.time * 12) * 0.08 : 1 + Math.max(0, b.charge) * 0.45;
    b.brush.scale.setScalar(b.brush.scale.x + (s - b.brush.scale.x) * k);
    if (b.charge > 0.3 && Math.random() < dt * 30) {
      b.brush.getWorldPosition(v0);
      this.drops.throw(v0.add(v1.set((Math.random() - 0.5) * 0.6, 0.4, (Math.random() - 0.5) * 0.6)), v1.set((Math.random() - 0.5) * 2, 1, (Math.random() - 0.5) * 2), 0.09, r.p.color);
    }
    if (b.shoes > 0 && v > 4 && Math.random() < dt * 30) this.glow.emit(v0.set(r.pos.x, r.pos.y + 0.3, r.pos.z), { count: 1, colors: ['#fff3a0', '#ffffff'], size: [0.3, 0.6], life: [0.25, 0.45], spread: 0.6, drag: 2 });
  }

  // ═════════════════════════════ the computer's players ═════════════════════════════

  protected think(p: Player, dt: number): void {
    const r = this.of(p);
    const b = this.brushes.get(r)!;
    p.a = p.b = false;
    if (!this.able(r) || this.counting) return;
    r.goalT -= dt;
    // away from the wave and the pin
    if (this.wave && (this.warnT > 0 || this.wave.rising) && r.pos.z < 2.6) {
      this.headFor(r, r.pos.x, 5.4);
      return;
    }
    if (this.pin?.on) {
      const d = (r.pos.x - this.pin.root.position.x) * this.pin.dir;
      if (d > -1 && d < 9 && Math.abs(r.pos.z - this.pinZ) < this.pin.half + 1) {
        this.headFor(r, r.pos.x + this.pin.dir * 2, -Math.sign(this.pinZ) * 5.4);
        return;
      }
    }
    const gift = this.gifts.find((g) => g.y < 4 && Math.hypot(g.root.position.x - r.pos.x, g.root.position.z - r.pos.z) < 7);
    if (gift) r.goal.copy(gift.root.position);
    else if (r.goalT <= 0 || Math.hypot(r.goal.x - r.pos.x, r.goal.z - r.pos.z) < 0.7) {
      // where there's most left to paint, and not too far away
      r.goalT = 1.6 + Math.random();
      let best = -1e9;
      for (let i = 0; i < 14; i++) {
        const x = (Math.random() * 2 - 1) * (this.hx - 1);
        const z = (Math.random() * 2 - 1) * (this.hz - 0.8);
        const s = this.floor2.lack(p.team, x, z, 1.8, 1.8) * 9 - Math.hypot(x - r.pos.x, z - r.pos.z) * 0.45 + Math.random() * 2;
        if (s > best) {
          best = s;
          r.goal.set(x, 0, z);
        }
      }
    }
    this.headFor(r, r.goal.x, r.goal.z);
    b.botA -= dt;
    if (b.botA < 0) {
      p.a = true;
      if (b.charge > 0.15 + p.slot * 0.55 || (b.charge < 0 && b.reload > 0)) {
        p.a = false;
        b.botA = 0.7 + Math.random() * 1.4;
      }
    }
    b.botB -= dt;
    if (b.botB < 0) {
      b.botB = 2.5 + Math.random() * 3;
      p.b = true;
    }
  }

  exit(): void {
    super.exit();
    this.floor2?.dispose();
  }
}

const UP = new THREE.Vector3(0, 1, 0);
