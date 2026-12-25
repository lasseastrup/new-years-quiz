import * as THREE from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { CONFIG, type TeamId } from '../../config.ts';
import { PONG, PONG_BOX } from '../../content/spil/pong.ts';
import { fair } from '../../engine/fair.ts';
import type { Btn } from '../../engine/input.ts';
import { Kurt3D } from '../../engine/kurt3d.ts';
import { TEAM_IDS, otherTeam } from '../../engine/state.ts';
import { pick } from '../../engine/util.ts';
import { canvasTex } from '../kit.ts';
import { ArcadeGame, type ArcadeSpec, type Player } from './arcade.ts';
import { DRESS, type StyleName } from './gens.ts';
import { Trail } from './trail.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  PONG-KRIGEN. The very first computer game, with the family's own figures
//  behind the bats. In 2 v 2 one of each team guards the goal, and the other
//  plays in front; the ball flies through your partner on its way out.
// ─────────────────────────────────────────────────────────────────────────────

/** Half the table: the goal lines are at ±W, the walls at ±H. */
const W = 12.6;
const H = 6.5;
/** The figures are a bit bigger than life, so everybody can see themselves. */
const SIZE = 1.62;
const BALL_Y = 0.62;

interface Bat {
  p: Player;
  /** −1 = the kids' side, 1 = the parents'. */
  side: 1 | -1;
  x: number;
  z: number;
  vx: number;
  vz: number;
  /** Where it may run in x. */
  x0: number;
  x1: number;
  /** Half its length now, and normally. */
  len: number;
  base: number;
  group: THREE.Group;
  bar: THREE.Mesh;
  cap: THREE.MeshStandardMaterial;
  mat: THREE.MeshStandardMaterial;
  /** Seconds left of the swing, and until the next one. */
  swing: number;
  cool: number;
  /** 1 right after a hit (the bat bends). */
  hit: number;
  frozen: number;
  ice: THREE.Mesh;
  phase: number;
  /** 0–1: how quickly the legs go just now. */
  pace: number;
  /** For the computer: how far off it aims, and when it thinks again. */
  err: number;
  thinkT: number;
}

interface Ball {
  mesh: THREE.Mesh;
  trail: Trail;
  x: number;
  z: number;
  vx: number;
  vz: number;
  r: number;
  /** Smashed: burns for this many seconds. */
  fire: number;
  /** The one who hit it last. */
  by: Player | null;
  /** The one who hit it before that, on the same team. */
  rally: number;
  gold: boolean;
  curl: number;
  /** Waiting to be served (seconds). */
  wait: number;
  dead: boolean;
  spin: number;
}

type BoxKind = keyof typeof PONG_BOX;
const BOX_LOOK: Record<BoxKind, { icon: string; color: string }> = {
  big: { icon: '🍄', color: '#ff5d5d' },
  wall: { icon: '🧱', color: '#ff8a3d' },
  triple: { icon: '✨', color: '#ffd23f' },
  ice: { icon: '❄️', color: '#5fd4ff' },
  curl: { icon: '🌀', color: '#b66bff' },
};

export class PongGame extends ArcadeGame {
  protected readonly kind = 'pong';
  readonly fixedSides = true;
  protected readonly music = 'synthwave' as const;
  private bats: Bat[] = [];
  private balls: Ball[] = [];
  private walls: { mesh: THREE.Mesh; mat: THREE.MeshBasicMaterial; base: THREE.Color; hit: number }[] = [];
  private goals = {} as Record<TeamId, { mat: THREE.MeshBasicMaterial; base: THREE.Color; hit: number }>;
  private guard = {} as Record<TeamId, { mesh: THREE.Group; hits: number; t: number }>;
  private kurt: Kurt3D | null = null;
  private kurtHit = 0;
  private stormT = 9;
  private boxes: { group: THREE.Group; kind: BoxKind; x: number; z: number; t: number }[] = [];
  private boxT = 5;
  private boxTex = new Map<BoxKind, THREE.Texture>();
  private serveTo: TeamId = Math.random() < 0.5 ? 'kids' : 'adults';
  private maxRally = 0;

  protected describe(): ArcadeSpec {
    const r = this.row;
    return {
      title: 'PONG-KRIGEN',
      icon: '🏓',
      sub: ['Kurt går en tur', 'Boldstorm!', 'Vanvids-pong uden vægge'][r],
      perTeam: 2,
      howTo: [
        { icon: 'stick', text: 'Løb' },
        { icon: 'A', text: 'Smash, lige når den rammer' },
        { icon: r === 2 ? '📦' : '🥅', text: r === 2 ? 'Skyd på kasserne' : 'Flest mål vinder' },
      ],
      rules: [PONG.rule1, PONG.rule2, [PONG.row1, PONG.row2, PONG.row3][r]],
      variant: [PONG.row1, PONG.row2, PONG.row3][r],
      seconds: 48,
    };
  }

  // ═════════════════════════════ the table ═════════════════════════════

  protected build(): void {
    const { scene } = this.view;
    const hall = this.makeHall({ a: '#ff3d9a', b: '#2bd4ff', hx: W + 2, hz: H + 2, shadows: W + 4 });

    const floor = this.makeFloor({
      w: W * 2,
      h: H * 2,
      tile: 0.9,
      base: '#17122e',
      idle: '#3c2f8a',
      idleK: 0.07,
      halves: 0.13,
      left: '#ff6a00',
      right: '#1f6bff',
      roughness: 0.2,
      marks: (g, w, h) => {
        g.lineWidth = 11;
        g.globalAlpha = 0.85;
        g.setLineDash([46, 34]);
        g.beginPath();
        g.moveTo(w / 2, 0);
        g.lineTo(w / 2, h);
        g.stroke();
        g.setLineDash([]);
        g.beginPath();
        g.arc(w / 2, h / 2, h * 0.17, 0, 7);
        g.stroke();
      },
    });
    const field = new THREE.Group();
    field.add(floor.mesh);

    // the table's edge and its feet
    const frame = new THREE.MeshStandardMaterial({ color: '#2b2350', roughness: 0.22, metalness: 0.55 });
    const under = new THREE.Mesh(new RoundedBoxGeometry(W * 2 + 2.4, 0.9, H * 2 + 2.4, 4, 0.4), frame);
    under.position.y = -0.52;
    field.add(under);
    const pillar = new THREE.Mesh(new THREE.CylinderGeometry(2.2, 3.4, 8, 40), new THREE.MeshStandardMaterial({ color: '#2a2050', roughness: 0.4, metalness: 0.4 }));
    pillar.position.y = -5;
    field.add(pillar);

    // the long walls: light tubes that flash when the ball hits (portals on the last field)
    const portal = this.row === 2;
    for (const s of [-1, 1]) {
      const base = new THREE.Color(portal ? (s < 0 ? '#37a7ff' : '#ff8a1f') : '#8d5cff').multiplyScalar(1.25);
      const mat = new THREE.MeshBasicMaterial({ color: base.clone() });
      const tube = new THREE.Mesh(new THREE.CapsuleGeometry(0.15, W * 2 + 0.6, 6, 14).rotateZ(Math.PI / 2), mat);
      tube.position.set(0, 0.42, s * (H + 0.35));
      tube.userData.noShadow = true;
      field.add(tube);
      this.walls.push({ mesh: tube, mat, base, hit: 0 });
      if (portal) field.add(this.portalVeil(s, base));
    }
    // the goal lines
    for (const t of TEAM_IDS) {
      const s = t === 'kids' ? -1 : 1;
      const base = new THREE.Color(CONFIG.teams[t].color).multiplyScalar(1.5);
      const mat = new THREE.MeshBasicMaterial({ color: base.clone() });
      const line = new THREE.Mesh(new THREE.BoxGeometry(0.24, 0.1, H * 2), mat);
      line.position.set(s * (W - 0.12), 0.04, 0);
      line.userData.noShadow = true;
      field.add(line);
      this.goals[t] = { mat, base, hit: 0 };
      this.guard[t] = { mesh: this.brickWall(t), hits: 0, t: 0 };
      this.guard[t].mesh.position.x = s * (W - 0.5);
      this.guard[t].mesh.visible = false;
      field.add(this.guard[t].mesh);
    }

    // the players
    for (const p of this.players) {
      const two = this.perTeam === 2;
      const side = p.team === 'kids' ? -1 : 1;
      const front = two && p.slot === 1;
      const base = (two ? (front ? 1.25 : 1.6) : 1.75) * (1 + 0.12 * fair.help(p.team));
      const near = side * (front ? 2.8 : two ? 9.2 : 7.6);
      const far = side * (front ? 6.8 : 11.2);
      const group = new THREE.Group();
      const mat = new THREE.MeshStandardMaterial({ color: p.color, emissive: p.color, emissiveIntensity: 0.5, roughness: 0.3 });
      const bar = new THREE.Mesh(new RoundedBoxGeometry(0.5, 1.15, 2, 4, 0.22), mat);
      bar.position.y = 0.66;
      const cap = new THREE.Mesh(new RoundedBoxGeometry(0.62, 0.2, 2.06, 3, 0.1), new THREE.MeshStandardMaterial({ color: '#c9cfe6', roughness: 0.3, emissive: p.color, emissiveIntensity: 0 }));
      cap.position.y = 1.22;
      bar.add(cap);
      cap.position.y = 0.56;
      group.add(bar);
      const ice = new THREE.Mesh(new RoundedBoxGeometry(2.4, 4.2, 2.4, 3, 0.2), new THREE.MeshStandardMaterial({ color: '#bfeaff', transparent: true, opacity: 0.5, roughness: 0.05, emissive: '#3aa8ff', emissiveIntensity: 0.25 }));
      ice.position.set(side * 1.4, 2, 0);
      ice.visible = false;
      ice.userData.noShadow = true;
      group.add(ice);
      p.fig.root.scale.setScalar(SIZE);
      p.fig.root.position.set(side * 1.3, 0, 0);
      p.fig.root.rotation.y = -side * (Math.PI / 2);
      p.fig.shadow.visible = false;
      group.add(p.fig.root);
      field.add(group);
      const b: Bat = { p, side, x: far - side * 0.4, z: 0, vx: 0, vz: 0, x0: Math.min(near, far), x1: Math.max(near, far), len: base, base, group, bar, cap: cap.material, mat, swing: 0, cool: 0, hit: 0, frozen: 0, ice, phase: Math.random() * 6, pace: 0, err: 0, thinkT: 0 };
      this.bats.push(b);
      this.placeBat(b);
    }

    if (this.row === 0) {
      this.kurt = new Kurt3D();
      this.kurt.root.visible = true;
      this.kurt.root.scale.setScalar(0.72);
      field.add(this.kurt.root);
    }
    scene.add(field);
    hall.shadows(field);
    if (portal) this.inStock(this.crate('big'));
    this.addBall(0);
    this.balls[0].mesh.visible = false;
    this.frame({ hx: W + 1.7, hz: H + 0.9, pitch: 50, fov: 28, y: 0.5 });
  }

  private portalVeil(s: number, color: THREE.Color): THREE.Mesh {
    const m = new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: color }, uTime: { value: 0 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
      fragmentShader: `uniform vec3 uCol; uniform float uTime; varying vec2 vUv;
        void main() {
          float w = sin(vUv.x * 60.0 + uTime * 3.0 + sin(vUv.y * 9.0 - uTime * 4.0) * 2.0) * 0.5 + 0.5;
          gl_FragColor = vec4(uCol, (0.16 + 0.34 * w) * pow(1.0 - vUv.y, 1.6));
        }`,
    });
    const v = new THREE.Mesh(new THREE.PlaneGeometry(W * 2, 1.9), m);
    v.position.set(0, 1.2, s * (H + 0.35));
    v.userData.noShadow = true;
    v.onBeforeRender = () => void (m.uniforms.uTime.value = this.time);
    return v;
  }

  private brickWall(t: TeamId): THREE.Group {
    const g = new THREE.Group();
    const n = 12;
    const geo = new RoundedBoxGeometry(0.5, 0.62, (H * 2) / n - 0.08, 3, 0.1);
    const m = new THREE.InstancedMesh(geo, new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.6 }), n * 2);
    const mx = new THREE.Matrix4();
    const c = new THREE.Color();
    for (let i = 0; i < n * 2; i++) {
      const row = Math.floor(i / n);
      mx.makeTranslation(0, 0.34 + row * 0.66, -H + ((i % n) + 0.5 + (row ? 0.24 : -0.0)) * ((H * 2) / n));
      m.setMatrixAt(i, mx);
      m.setColorAt(i, c.set(CONFIG.teams[t].color).lerp(new THREE.Color('#ff6a3d'), 0.5).multiplyScalar(0.75 + (i % 3) * 0.13));
    }
    m.computeBoundingSphere();
    g.add(m);
    return g;
  }

  private addBall(wait: number, gold = false): Ball {
    const r = 0.46;
    const mesh = new THREE.Mesh(
      new THREE.SphereGeometry(1, 32, 20),
      new THREE.MeshStandardMaterial({ color: gold ? '#ffcf3a' : '#ffffff', emissive: gold ? '#ffab00' : '#dfe8ff', emissiveIntensity: gold ? 1.3 : 1.15, roughness: 0.25, metalness: gold ? 0.6 : 0 }),
    );
    mesh.castShadow = true;
    mesh.scale.setScalar(gold ? r * 1.25 : r);
    const trail = new Trail(26, gold ? '#ffc21f' : '#bcd0ff');
    this.view.scene.add(mesh, trail.mesh);
    const b: Ball = { mesh, trail, x: 0, z: 0, vx: 0, vz: 0, r: gold ? r * 1.25 : r, fire: 0, by: null, rally: 0, gold, curl: 0, wait, dead: false, spin: 0 };
    this.balls.push(b);
    this.onDress(this.style);
    return b;
  }

  private serve(b: Ball): void {
    const dir = this.serveTo === 'kids' ? -1 : 1;
    this.serveTo = otherTeam(this.serveTo);
    const a = (Math.random() * 2 - 1) * 0.6;
    const v = 10.5;
    b.x = 0;
    b.z = (Math.random() * 2 - 1) * 2.5;
    b.vx = Math.cos(a) * v * dir;
    b.vz = Math.sin(a) * v;
    b.by = null;
    b.rally = 0;
    b.fire = b.curl = 0;
    b.trail.cut();
    b.mesh.visible = true;
    this.sound('beep', { pitch: 0.7, vol: 0.5 });
    this.floor?.ring(b.x, b.z, '#ffffff', 0.9);
  }

  /** On the oldest computers the table is light, so the ball has to be dark. */
  protected onDress(style: StyleName): void {
    const plain = DRESS[style].plain;
    const dark = !!plain && new THREE.Color(plain).getHSL({ h: 0, s: 0, l: 0 }).l > 0.4;
    for (const b of this.balls) {
      const m = b.mesh.material as THREE.MeshStandardMaterial;
      m.color.set(dark ? '#0a0a10' : b.gold ? '#ffcf3a' : '#ffffff');
      m.emissiveIntensity = dark ? 0 : (b.gold ? 1.3 : 1.15) * Math.max(0.5, this.glowK);
      b.trail.mesh.visible = !dark;
    }
    const tubes = this.isDark(style);
    for (const b of this.bats) {
      b.mat.color.set(dark ? '#15131f' : b.p.color);
      // (the cap is what one sees from above)
      b.cap.color.set(tubes ? '#000000' : '#c9cfe6');
      b.cap.emissiveIntensity = tubes ? 1.6 : 0;
    }
  }

  protected begin(): void {
    this.balls[0].wait = 0.4;
    if (this.row === 1) this.addBall(2.2);
  }

  // ═════════════════════════════ playing ═════════════════════════════

  protected press(p: Player, btn: Btn): void {
    if (btn !== 'A' && btn !== 'B' && btn !== 'X' && btn !== 'Y') return;
    const b = this.bats.find((x) => x.p === p);
    if (!b || b.cool > 0 || b.frozen > 0) return;
    b.swing = 0.2;
    b.cool = 0.5;
    this.sound('whoosh', { pitch: 1.7, vol: 0.35 });
  }

  protected tick(dt: number): void {
    for (const b of this.bats) this.moveBat(b, dt);
    for (const b of this.balls) this.moveBall(b, dt);
    if (this.balls.some((b) => b.dead)) {
      for (const b of this.balls.filter((x) => x.dead)) this.dropBall(b);
      this.balls = this.balls.filter((b) => !b.dead);
    }
    if (this.kurt) this.walkKurt(dt);
    if (this.row === 1) this.storm(dt);
    if (this.row === 2) this.surprises(dt);
    // the tension rises with the rally
    const r = Math.max(0, ...this.balls.map((b) => b.rally));
    if (r > this.maxRally) {
      this.maxRally = r;
      if (r === 14) this.comment(PONG.rally);
    }
  }

  private moveBat(b: Bat, dt: number): void {
    const { p } = b;
    b.swing = Math.max(0, b.swing - dt);
    b.cool = Math.max(0, b.cool - dt);
    if (b.frozen > 0) {
      b.frozen -= dt;
      b.vx = b.vz = 0;
      if (b.frozen <= 0) {
        this.sound('shatter', { vol: 0.5 });
        this.bits.emit(this.batPos(b, 1.4), { count: 26, jitter: 0.8, spread: 5, vel: new THREE.Vector3(0, 4, 0), gravity: 16, colors: ['#dff6ff', '#8fdcff'], size: [0.2, 0.42], life: [0.5, 0.9] });
      }
    } else {
      const top = 15;
      const k = 1 - Math.exp(-dt * 16);
      b.vx += (p.move.x * top * 0.7 - b.vx) * k;
      b.vz += (p.move.y * top - b.vz) * k;
      b.x = THREE.MathUtils.clamp(b.x + b.vx * dt, b.x0, b.x1);
      const lim = H - b.len;
      const z = b.z + b.vz * dt;
      b.z = THREE.MathUtils.clamp(z, -lim, lim);
      if (z !== b.z) b.vz = 0;
    }
    b.len += (b.base * (this.big[p.team] > 0 ? 1.75 : 1) - b.len) * (1 - Math.exp(-dt * 8));
  }

  private batPos(b: Bat, y = 0.8): THREE.Vector3 {
    return new THREE.Vector3(b.x, y, b.z);
  }

  private moveBall(b: Ball, dt: number): void {
    if (b.wait > 0) {
      b.wait -= dt;
      if (b.wait <= 0) this.serve(b);
      return;
    }
    b.fire = Math.max(0, b.fire - dt);
    if (b.curl > 0) {
      b.curl -= dt;
      const a = Math.sin(this.time * 7) * 3.2 * dt;
      [b.vx, b.vz] = [b.vx * Math.cos(a) - b.vz * Math.sin(a), b.vx * Math.sin(a) + b.vz * Math.cos(a)];
      // it must keep going somewhere
      if (Math.abs(b.vx) < 5) b.vx = Math.sign(b.vx || 1) * 5;
    }
    const v = Math.hypot(b.vx, b.vz);
    const steps = Math.max(1, Math.ceil((v * dt) / 0.24));
    for (let i = 0; i < steps && !b.dead && b.wait <= 0; i++) this.stepBall(b, dt / steps);
  }

  private stepBall(b: Ball, dt: number): void {
    b.x += b.vx * dt;
    b.z += b.vz * dt;
    // walls – or the way round
    const edge = H - b.r;
    if (this.row === 2) {
      if (Math.abs(b.z) > H + 0.2) {
        const s = Math.sign(b.z);
        this.wallHit(b, s);
        this.floor?.ring(b.x, s * H, s < 0 ? '#37a7ff' : '#ff8a1f', 1.1);
        b.z = -s * (H + 0.15);
        b.trail.cut();
        this.floor?.ring(b.x, -s * H, s < 0 ? '#ff8a1f' : '#37a7ff', 1.1);
        this.sound('whoosh', { pitch: 1.4, vol: 0.4 });
      }
    } else if (Math.abs(b.z) > edge) {
      const s = Math.sign(b.z);
      b.z = s * edge;
      if (Math.sign(b.vz) === s) {
        b.vz = -b.vz;
        this.wallHit(b, s);
        this.sound('tick', { pitch: 0.8 + b.rally * 0.02, vol: 1.6 });
      }
    }
    // the bats
    for (const t of this.bats) if (this.batHit(b, t)) return;
    // Kurt
    if (this.kurt) {
      const k = this.kurt.root.position;
      const dx = b.x - k.x;
      const dz = b.z - k.z;
      const d = Math.hypot(dx, dz);
      const R = 0.95 + b.r;
      if (d < R && d > 0.001) {
        const nx = dx / d;
        const nz = dz / d;
        const dot = b.vx * nx + b.vz * nz;
        if (dot < 0) {
          b.vx -= 2 * dot * nx;
          b.vz -= 2 * dot * nz;
          if (Math.abs(b.vx) < 5) b.vx = (Math.sign(b.vx) || 1) * 5;
          b.x = k.x + nx * R;
          b.z = k.z + nz * R;
          this.bumpKurt();
        }
      }
    }
    // a box
    for (const q of this.boxes) {
      if (Math.hypot(b.x - q.x, b.z - q.z) < 1.05 + b.r) {
        this.openBox(q, b);
        break;
      }
    }
    // a wall of bricks in front of a goal
    for (const t of TEAM_IDS) {
      const g = this.guard[t];
      const s = t === 'kids' ? -1 : 1;
      if (g.t > 0 && s * b.x > W - 0.8 - b.r && s * b.vx > 0) {
        b.x = s * (W - 0.8 - b.r);
        b.vx = -b.vx;
        g.hits--;
        this.sound('thud');
        this.shake(0.25);
        this.bits.emit(new THREE.Vector3(s * (W - 0.8), 0.8, b.z), { count: 16, jitter: 0.3, spread: 4, vel: new THREE.Vector3(-s * 3, 3, 0), gravity: 15, colors: ['#ff8a3d', '#c9572b', '#ffd2a8'], size: [0.18, 0.34], life: [0.4, 0.8] });
        if (g.hits <= 0) this.dropWall(t);
      }
    }
    if (Math.abs(b.x) > W + 0.3) this.goal(b);
  }

  private wallHit(b: Ball, s: number): void {
    this.walls[s < 0 ? 0 : 1].hit = 1;
    if (this.row !== 2) this.floor?.ring(b.x, s * H, '#a88bff', 0.75);
    this.glow.emit(new THREE.Vector3(b.x, BALL_Y, s * (H - 0.1)), { count: 7, spread: 3, vel: new THREE.Vector3(b.vx * 0.2, 2, -s * 3), gravity: 9, colors: ['#c9b4ff', '#ffffff'], size: [0.16, 0.3], life: [0.2, 0.45] });
  }

  private batHit(b: Ball, t: Bat): boolean {
    // only a ball on its way to your own goal can be hit
    if (Math.sign(b.vx) !== t.side) return false;
    const lunge = t.swing > 0 ? 0.55 : 0;
    const face = t.x - t.side * (0.25 + lunge);
    const depth = (b.x - face) * t.side;
    if (depth < -b.r || depth > 0.9 + b.r) return false;
    const off = (b.z - t.z) / (t.len + b.r * 0.7);
    if (Math.abs(off) > 1) return false;

    const smash = t.swing > 0;
    const same = b.by && b.by.team === t.p.team;
    b.rally = same ? b.rally : b.rally + 1;
    b.by = t.p;
    const old = Math.min(30, Math.hypot(b.vx, b.vz));
    let v = Math.min(24, (b.fire > 0 ? old / 1.35 : old) * 1.045 + 0.25);
    if (smash) v = Math.min(31, v * 1.42);
    const angle = THREE.MathUtils.clamp(off * 0.95 + t.vz * 0.016, -1.05, 1.05);
    b.vx = -t.side * Math.cos(angle) * v;
    b.vz = Math.sin(angle) * v;
    b.x = face - t.side * b.r;
    b.fire = smash ? 1.4 : 0;
    t.hit = 1;
    b.spin = off * 12;

    const at = new THREE.Vector3(face, BALL_Y, b.z);
    this.floor?.ring(face, b.z, t.p.color, smash ? 1.9 : 1);
    this.show.input.rumble(t.p.team, smash ? 0.9 : 0.3, smash ? 0.9 : 0.4, smash ? 160 : 70, t.p.slot);
    this.glow.emit(at, { count: smash ? 40 : 14, spread: smash ? 8 : 4, vel: new THREE.Vector3(-t.side * 5, 3, 0), gravity: 12, colors: smash ? ['#ffe14d', '#ff8a1f', '#ffffff'] : [t.p.color, '#ffffff'], size: [0.18, smash ? 0.5 : 0.34], life: [0.25, 0.6] });
    if (smash) {
      this.sound('kick', { vol: 0.8 });
      this.sound('crackle', { vol: 0.5, pitch: 1.3 });
      this.hitStop(0.07);
      this.shake(0.35);
      this.push(-t.side * 0.35, 0, 0);
      this.view.fx.chroma = 0.6;
      this.popAt(at.setY(2.4), 'SMASH!', 'good');
      this.show.state.count(t.p.member, 'perfects');
      if (Math.random() < 0.3) this.comment(PONG.smash);
    } else this.sound('bump', { pitch: 1.05 + Math.min(0.8, b.rally * 0.045), vol: 0.75 });
    return true;
  }

  private goal(b: Ball): void {
    const loser: TeamId = b.x < 0 ? 'kids' : 'adults';
    const scorer = otherTeam(loser);
    const s = b.x < 0 ? -1 : 1;
    const n = b.gold ? 3 : 1;
    const at = new THREE.Vector3(s * W, 1, b.z);
    const color = CONFIG.teams[scorer].color;
    this.goals[loser].hit = 1;
    this.sound('boom', { vol: 0.7 });
    this.sound(b.gold ? 'fanfare' : 'bell', { vol: 0.8 });
    this.shake(0.7);
    this.push(s * 0.9, 0, 0);
    this.hitStop(0.1);
    this.view.fx.chroma = 0.9;
    this.view.fx.edgeColor.set(color);
    this.view.fx.edge = 0.7;
    this.floor?.ring(at.x, at.z, color, 2.6);
    this.floor?.flash(color, 0.22);
    this.glow.emit(at, { count: 130, jitter: 0.4, spread: 9, vel: new THREE.Vector3(-s * 7, 6, 0), gravity: 12, drag: 0.6, colors: [color, '#ffffff', '#ffe14d'], size: [0.2, 0.6], life: [0.5, 1.3] });
    this.bits.emit(at, { count: 60, jitter: 0.5, spread: 6, vel: new THREE.Vector3(-s * 6, 9, 0), gravity: 11, drag: 0.7, colors: [color, '#ffffff', '#ff4d8d', '#57e3ff', '#ffe14d'], size: [0.2, 0.42], life: [0.9, 1.7] });
    this.popAt(at.clone().setY(2), n > 1 ? '+3 GULD!' : 'MÅL!', 'good', color);
    for (const p of this.players) {
      if (p.team === scorer) p.fig.mood('happy', 1.6);
      else p.fig.mood(pick(['sad', 'wow', 'dizzy'] as const), 1.4);
      this.show.input.rumble(p.team, p.team === loser ? 0.8 : 0.2, 0.3, 220, p.slot);
    }
    const who = b.by && b.by.team === scorer ? b.by : this.mates(scorer)[0];
    if (who) this.show.state.count(who.member, 'goals', n);
    if (b.gold) this.comment(PONG.goldGoal, true);
    else if (Math.random() < 0.45) this.comment(pick([PONG.goal1, PONG.goal2, PONG.goal3, PONG.goal4]));

    // the ball comes back in the middle – unless there are plenty
    this.serveTo = scorer;
    const others = this.balls.filter((x) => x !== b && !x.dead && !x.gold).length;
    if (b.gold || (this.row !== 1 && others >= 1)) b.dead = true;
    else {
      b.wait = 1.1;
      b.mesh.visible = false;
      b.x = b.z = 0;
      b.trail.cut();
    }
    this.addPoints(scorer, n);
  }

  private dropBall(b: Ball): void {
    b.trail.dispose();
    b.trail.mesh.removeFromParent();
    b.mesh.removeFromParent();
    b.mesh.geometry.dispose();
    (b.mesh.material as THREE.Material).dispose();
  }

  // ── 200 points: Kurt goes for a walk ──

  private walkKurt(dt: number): void {
    const k = this.kurt!;
    const t = this.played;
    const x = Math.sin(t * 0.43) * 2.2;
    const z = Math.sin(t * 0.71 + 1) * (H - 1.7);
    k.root.rotation.y = Math.atan2(x - k.root.position.x, z - k.root.position.z + 0.02) * 0.5;
    k.root.position.set(x, 0.1, z);
    this.kurtHit = Math.max(0, this.kurtHit - dt);
  }

  private bumpKurt(): void {
    const k = this.kurt!;
    this.sound('boot', { pitch: 1.6, vol: 0.5 });
    this.sound('bump', { pitch: 0.7 });
    this.floor?.ring(k.root.position.x, k.root.position.z, '#3df5ff', 1.4);
    this.shake(0.2);
    if (this.kurtHit > 0) return;
    this.kurtHit = 2;
    k.twirl();
    k.setMood('wow', 1.6);
    this.popAt(k.root.position.clone().setY(3.4), 'AV!', 'info');
    this.comment(pick([PONG.kurtHit1, PONG.kurtHit2, PONG.kurtHit3]));
  }

  // ── 300 points: more and more balls ──

  private storm(dt: number): void {
    this.stormT -= dt;
    if (this.stormT > 0) return;
    this.stormT = 9;
    const n = this.balls.length;
    const gold = !this.balls.some((b) => b.gold) && this.played > 14;
    if (n < 5 || gold) {
      this.addBall(0.8, gold);
      this.comment(PONG.storm);
      this.sound('sparkle');
    }
  }

  // ── 400 points: boxes with surprises ──

  private big: Record<TeamId, number> = { kids: 0, adults: 0 };

  private surprises(dt: number): void {
    for (const t of TEAM_IDS) {
      this.big[t] = Math.max(0, this.big[t] - dt);
      const g = this.guard[t];
      if (g.t > 0 && (g.t -= dt) <= 0) this.dropWall(t);
    }
    this.boxT -= dt;
    if (this.boxT <= 0 && this.boxes.length < 3) {
      this.boxT = 4.5;
      this.addBox();
    }
    for (const q of this.boxes) {
      q.t += dt;
      const s = Math.min(1, q.t * 3);
      q.group.scale.setScalar(s * (1 + Math.sin(q.t * 4) * 0.04));
      q.group.rotation.y += dt * 1.1;
      q.group.position.y = 1.0 + Math.sin(q.t * 2.4) * 0.16;
    }
  }

  /** A box with its sign on every side. */
  private crate(kind: BoxKind): THREE.Group {
    const look = BOX_LOOK[kind];
    let tex = this.boxTex.get(kind);
    if (!tex) {
      tex = canvasTex(256, 256, (g) => {
        g.fillStyle = look.color;
        g.fillRect(0, 0, 256, 256);
        g.strokeStyle = 'rgba(255,255,255,.9)';
        g.lineWidth = 22;
        g.strokeRect(11, 11, 234, 234);
        g.font = '150px "Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.fillText(look.icon, 128, 140);
      });
      this.boxTex.set(kind, tex);
    }
    const group = new THREE.Group();
    const box = new THREE.Mesh(new RoundedBoxGeometry(1.5, 1.5, 1.5, 4, 0.2), new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.6, roughness: 0.35 }));
    box.castShadow = true;
    group.add(box);
    return group;
  }

  private addBox(): void {
    const kinds = Object.keys(BOX_LOOK) as BoxKind[];
    const kind = pick(kinds.filter((k) => !this.boxes.some((b) => b.kind === k)));
    const group = this.crate(kind);
    let x = 0;
    let z = 0;
    for (let i = 0; i < 20; i++) {
      x = (Math.random() * 2 - 1) * 2;
      z = (Math.random() * 2 - 1) * (H - 1.6);
      if (this.boxes.every((b) => Math.hypot(b.x - x, b.z - z) > 3)) break;
    }
    group.position.set(x, 1, z);
    group.scale.setScalar(0.01);
    this.view.scene.add(group);
    this.boxes.push({ group, kind, x, z, t: 0 });
    this.sound('pop', { pitch: 1.3 });
    this.floor?.ring(x, z, BOX_LOOK[kind].color, 1);
  }

  private openBox(q: PongGame['boxes'][number], b: Ball): void {
    const look = BOX_LOOK[q.kind];
    this.boxes = this.boxes.filter((x) => x !== q);
    q.group.removeFromParent();
    const at = new THREE.Vector3(q.x, 1, q.z);
    this.sound('coin');
    this.sound('tada', { vol: 0.5 });
    this.floor?.ring(q.x, q.z, look.color, 2);
    this.shake(0.3);
    this.glow.emit(at, { count: 70, jitter: 0.5, spread: 7, vel: new THREE.Vector3(0, 5, 0), gravity: 11, colors: [look.color, '#ffffff'], size: [0.2, 0.5], life: [0.4, 1] });
    this.popAt(at.clone().setY(2.4), PONG_BOX[q.kind], 'good', look.color);
    const team: TeamId = b.by?.team ?? (b.vx > 0 ? 'kids' : 'adults');
    if (b.by) this.show.state.count(b.by.member, 'treasure');
    switch (q.kind) {
      case 'big':
        this.big[team] = 11;
        this.comment(PONG.big);
        break;
      case 'wall': {
        const g = this.guard[team];
        g.t = 14;
        g.hits = 3;
        g.mesh.visible = true;
        this.comment(PONG.wall);
        break;
      }
      case 'triple':
        for (const s of [-1, 1]) {
          const n = this.addBall(0);
          Object.assign(n, { x: b.x, z: b.z, by: b.by, rally: b.rally });
          const a = s * 0.42;
          n.vx = b.vx * Math.cos(a) - b.vz * Math.sin(a);
          n.vz = b.vx * Math.sin(a) + b.vz * Math.cos(a);
        }
        this.comment(PONG.triple);
        break;
      case 'ice':
        for (const x of this.bats) if (x.p.team !== team) x.frozen = 2.4;
        for (const p of this.rivals(team)) p.fig.mood('wow', 2.4);
        this.sound('freeze');
        this.comment(PONG.ice);
        break;
      case 'curl':
        b.curl = 6;
        this.comment(PONG.curl);
        break;
    }
  }

  private dropWall(t: TeamId): void {
    const g = this.guard[t];
    g.t = 0;
    g.mesh.visible = false;
    this.sound('shatter', { vol: 0.6 });
    const s = t === 'kids' ? -1 : 1;
    for (let i = 0; i < 9; i++)
      this.bits.emit(new THREE.Vector3(s * (W - 0.5), 0.8, -H + 0.8 + i * 1.6), { count: 7, jitter: 0.4, spread: 3, vel: new THREE.Vector3(-s * 2, 4, 0), gravity: 15, colors: ['#ff8a3d', '#c9572b'], size: [0.2, 0.42], life: [0.5, 1] });
  }

  // ═════════════════════════════ always ═════════════════════════════

  protected idle(dt: number): void {
    const { beat, floor } = this;
    if (!floor) return;
    this.kurt?.update(dt, this.show.kurt.mouth, this.show.kurt.speaking);
    for (const w of this.walls) {
      w.hit = Math.max(0, w.hit - dt * 4);
      w.mat.color.copy(w.base).multiplyScalar(0.88 + beat * 0.06 + w.hit * 1.5);
    }
    for (const t of TEAM_IDS) {
      const g = this.goals[t];
      g.hit = Math.max(0, g.hit - dt * 1.6);
      g.mat.color.copy(g.base).multiplyScalar(0.8 + g.hit * 1.8);
    }
    if (this.phase !== 'won' && this.phase !== 'outro') for (const b of this.bats) this.placeBat(b, dt);
    this.balls.forEach((b, i) => {
      b.mesh.position.set(b.x, BALL_Y, b.z);
      if (!b.mesh.visible) {
        floor.lamp(4 + i, 0, 0, '#fff', 1, 0);
        return;
      }
      const v = Math.hypot(b.vx, b.vz);
      const s = b.gold ? b.r * (1 + Math.sin(this.time * 8) * 0.08) : b.r;
      // stretched along its path when it's fast
      const k = Math.min(0.4, v * 0.012);
      b.mesh.rotation.y = -Math.atan2(b.vz, b.vx);
      b.mesh.scale.set(s * (1 + k), s * (1 - k * 0.3), s * (1 - k * 0.3));
      const hot = b.fire > 0;
      b.trail.color(hot ? '#ff7a1f' : b.curl > 0 ? '#b66bff' : b.gold ? '#ffc21f' : (b.by?.color ?? '#bcd0ff'));
      if (this.phase === 'play') b.trail.add(b.mesh.position, b.r * (hot ? 1.5 : 0.85));
      if (i < 6) floor.lamp(4 + i, b.x, b.z, hot ? '#ff8a2d' : b.gold ? '#ffb81f' : '#aebcff', 1.5, 0.42);
      if (hot && dt > 0) this.glow.emit(b.mesh.position, { count: 2, jitter: 0.25, spread: 1.4, vel: new THREE.Vector3(0, 1.5, 0), colors: ['#ff8a1f', '#ffd23f', '#ff4d2d'], size: [0.35, 0.7], life: [0.2, 0.45], grow: 0.2 });
    });
  }

  private placeBat(b: Bat, dt = 0): void {
    const sw = b.swing > 0 ? Math.sin((b.swing / 0.2) * Math.PI) : 0;
    b.hit = Math.max(0, b.hit - dt * 5);
    b.group.position.set(b.x - b.side * sw * 0.55, 0, b.z);
    b.bar.scale.set(1 + b.hit * 0.45, 1 - b.hit * 0.12, b.len * (1 - b.hit * 0.07));
    b.mat.emissiveIntensity = (0.45 + b.hit * 2 + sw * 1) * Math.max(0.12, this.glowK);
    b.ice.visible = b.frozen > 0;
    this.floor?.lamp(b.p.index, b.x, b.z, b.p.color, 2, 0.28 + b.hit * 0.6);
    const f = b.p.fig;
    if (f.playing) return;
    // side steps behind the bat, both hands on it
    b.pace += (Math.min(1, Math.hypot(b.vx, b.vz) / 11) - b.pace) * (1 - Math.exp(-dt * 16));
    const speed = b.pace;
    b.phase += dt * (3 + speed * 13);
    f.animate(b.phase, speed, false);
    f.arms[0].rotation.set(-1.45 - sw * 0.3, 0, -0.18);
    f.arms[1].rotation.set(-1.45 - sw * 0.3, 0, 0.18);
    f.body.rotation.z = THREE.MathUtils.clamp(b.vz * b.side * 0.012, -0.22, 0.22);
    f.body.rotation.x = 0.1 + sw * 0.25;
    this.tagAt(b.p, new THREE.Vector3(b.x + b.side * 1.3, 4.25, b.z));
  }

  protected extraSpots(free: THREE.Vector3[]): void {
    this.balls.slice(0, 2).forEach((b, i) => {
      const at = this.view.inPicture(new THREE.Vector3(b.x, BALL_Y, b.z));
      free[i].set(at.x, at.y, b.mesh.visible ? 0.1 : 0);
    });
  }

  protected think(p: Player, dt: number): void {
    const b = this.bats.find((x) => x.p === p);
    if (!b) return;
    b.thinkT -= dt;
    if (b.thinkT <= 0) {
      b.thinkT = 0.35 + Math.random() * 0.4;
      b.err = (Math.random() * 2 - 1) * b.len * 1.25;
    }
    // the ball that reaches this bat first
    let best: Ball | null = null;
    let eta = 9;
    for (const q of this.balls) {
      if (q.wait > 0 || Math.sign(q.vx) !== b.side) continue;
      const t = (b.x - q.x) / q.vx;
      if (t > 0 && t < eta) {
        eta = t;
        best = q;
      }
    }
    let goal = 0;
    if (best) {
      goal = best.z + best.vz * eta;
      // bounces on the way
      const L = H * 2;
      if (this.row === 2) goal = ((((goal + H) % L) + L) % L) - H;
      else {
        goal = ((((goal + H) % (2 * L)) + 2 * L) % (2 * L)) - H;
        if (goal > H) goal = 2 * H - goal;
      }
      goal += b.err;
      if (eta < 0.09 && Math.random() < 0.25) this.press(p, 'A');
    }
    const d = goal - b.z;
    p.move.y = Math.abs(d) < 0.3 ? 0 : THREE.MathUtils.clamp(d * 0.9, -0.85, 0.85);
    p.move.x = 0;
  }

  protected onWon(): void {
    for (const b of this.balls) b.mesh.visible = b.trail.mesh.visible = false;
    for (const b of this.bats) b.group.visible = false;
    for (const q of this.boxes) q.group.visible = false;
    for (const t of TEAM_IDS) this.guard[t].mesh.visible = false;
    if (this.kurt) this.kurt.root.position.set(-7.5, 0.1, -4.6);
  }

  exit(): void {
    for (const t of this.boxTex.values()) t.dispose();
    for (const b of this.balls) b.trail.dispose();
    super.exit();
  }
}
