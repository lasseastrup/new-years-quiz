import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { CONFIG, type TeamId } from '../../config.ts';
import type { GameState, Member } from '../../engine/state.ts';
import type { Figure } from '../../figures/figure.ts';
import { COLORS } from '../../figures/looks.ts';
import { figureOf } from '../../figures/portrait.ts';
import { ring } from '../../figures/shapes.ts';
import { Build } from '../../games/worlds/kit.ts';
import { body, fin, paint, Shape, Swim, type Slice } from './fishes.ts';
import { sand, SIDE, type Big, type Tank } from './tank.ts';
import { PLANE } from './things.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHOEVER PICKS UP A CONTROLLER IS A FISH. A fat little one, in the colour of
//  one's own clothes, with fins and a scarf in the team's colour – and with one's
//  own head: the face, the hair, the hat and all.
//
//  There's nothing to win here. One can swim, dash, blow bubbles, eat cake (and
//  get rounder), and leave it again whenever dessert is on the table: then the
//  fish potters about by itself for a while and goes home into the castle.
//
//  Everybody's fish is made once, while the tank fills, and waits in the castle:
//  so nothing is made while anybody is watching, however often they change.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const { clamp, lerp } = THREE.MathUtils;

const SLICES: Slice[] = [[-0.14, 0.2, -0.3, 0.24], [-0.36, 0.31, -0.42, 0.33], [-0.66, 0.41, -0.52, 0.41], [-1.0, 0.36, -0.47, 0.36], [-1.32, 0.23, -0.31, 0.23], [-1.56, 0.12, -0.17, 0.12], [-1.72, 0.08, -0.1, 0.06]];
const SCALES = /* glsl */ `
  vec2 q = vec2(-b.x * 6.4, atan(b.y + 0.06, abs(b.z)) * 3.3);
  q.y += mod(floor(q.x), 2.0) * 0.5;
  vec2 c = vec2(fract(q.x), fract(q.y) - 0.5);
  float d = length(vec2(c.x, c.y * 1.35));
  diffuseColor.rgb *= 0.84 + 0.3 * smoothstep(0.25, 0.75, d) * (1.0 - smoothstep(0.86, 1.0, d));
`;
/** Its gate at the bottom of the castle, where they come from and go to. */
export const GATE = new THREE.Vector3(8.55, 0.75, -1.9);
/** How big they are. */
const SIZE = 1.12;

export class Swimmer {
  readonly root = new THREE.Group();
  readonly pos = this.root.position;
  readonly vel = new THREE.Vector2();
  /** The way it looks: a unit vector (x to the right, y up). */
  readonly nose = new THREE.Vector2(-1, 0);
  readonly name: string;
  readonly color: string;
  /** How long nobody has touched its controller. */
  idle = 0;
  /** 1 = as usual; cake makes it rounder. */
  fat = 1;
  /** The bubble it's caught in. */
  caught: Big | null = null;
  /** It's on its way out of the castle (1 → 0), or into it (0 → 1). */
  door = 1;
  leaving = false;
  /** Just dashed: how hard it hits (1 → 0). */
  rush = 0;
  private rest = 0;
  private readonly want = new THREE.Vector2();
  private readonly swim = new Swim(-0.42, -2.4, 3);
  private readonly turn = new THREE.Group();
  private readonly trunk = new THREE.Group();
  private readonly neck = new THREE.Group();
  private readonly hands: THREE.Mesh[] = [];
  private readonly figure: Figure;
  private readonly junk: { dispose(): void }[] = [];
  private dir = -1;
  private pitch = 0;
  private spin = 0;
  /** How far the hands have come in their flapping. (Not "time × speed": the speed changes all the time, and then they'd only tremble.) */
  private flap = Math.random() * 6;
  private aimless = new THREE.Vector2();
  private aimlessT = 0;
  private bubbleT = 0;
  /** Which half of the controller, or which controller. */
  slot = 0;
  private depth = PLANE;

  constructor(
    private readonly tank: Tank,
    state: GameState,
    readonly who: Pick<Member, 'team' | 'index' | 'name'>,
  ) {
    const team: TeamId = who.team;
    this.name = who.name;
    this.color = CONFIG.teams[team].color;
    const look = state.look(team, who.index);
    const fig = (this.figure = figureOf(state, who));
    const main = new THREE.Color(COLORS[look.color % COLORS.length]);
    const [belly, back] = [main.clone().lerp(new THREE.Color('#ffffff'), 0.62), main.clone().multiplyScalar(0.72)];

    const skin = this.swim.dress(tank.mats.dress(new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.3, clearcoat: 1, clearcoatRoughness: 0.12 }), { rimK: 0.5, wrap: 0.14 }), SCALES, 'fish');
    const g = paint(body(new Shape(SLICES), 30, 26), (_x, y, _z, out) => out.copy(belly).lerp(main, THREE.MathUtils.smoothstep(y, -0.42, -0.08)).lerp(back, THREE.MathUtils.smoothstep(y, 0.12, 0.42)));
    this.trunk.add(this.swim.shade(new THREE.Mesh(g, skin)));
    const teamC = new THREE.Color(this.color);
    const f = { color: teamC.clone().multiplyScalar(0.8).getStyle(), edge: teamC.clone().lerp(new THREE.Color('#ffffff'), 0.45).getStyle(), rays: 7, jag: 0.1 };
    const fins = mergeGeometries([
      fin({ ...f, from: [-1.64, 0.08], to: [-1.64, -0.1], tall: (u) => 0.62 + 0.26 * Math.abs(u * 2 - 1) ** 1.4, lean: [[-0.7, 0.8], [-0.7, -0.8]], rays: 9, loose: 0.9 }),
      fin({ ...f, from: [-0.5, 0.33], to: [-1.24, 0.24], tall: (u) => 0.12 + 0.3 * Math.sin(Math.min(1, u * 0.85 + 0.25) * PI), lean: [[-0.4, 1], [-1.1, 0.7]] }),
      fin({ ...f, from: [-1.0, -0.42], to: [-1.36, -0.27], tall: (u) => 0.1 + 0.18 * Math.sin(u * PI), lean: [[-0.5, -1], [-1, -0.8]], rays: 5 }),
    ]);
    const web = new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.45, emissive: teamC, emissiveIntensity: 0.18 });
    this.trunk.add(this.swim.shade(new THREE.Mesh(fins, this.swim.dress(tank.mats.dress(web, { rimK: 0.3 }), '', 'fins'))));
    const palm = tank.mats.dress(new THREE.MeshStandardMaterial({ vertexColors: true, side: THREE.DoubleSide, roughness: 0.45, emissive: teamC, emissiveIntensity: 0.18 }), { rimK: 0.3 });
    for (const s of [1, -1]) {
      const h = fin({ ...f, from: [0, 0.09], to: [0, -0.1], tall: (u) => 0.36 + 0.14 * Math.sin(u * PI), lean: [[-1, 0.5], [-1, -0.6]], rays: 6 });
      const hand = new THREE.Mesh(h, palm);
      hand.position.set(-0.58, -0.2, s * 0.37);
      hand.castShadow = hand.receiveShadow = true;
      this.hands.push(hand);
      this.trunk.add(hand);
    }
    this.junk.push(skin, web, palm);

    // the head from the figure itself, and a scarf round the place where the two meet
    const b = new Build();
    b.add(tank.mats.get('knit', 0.5), ring(0.33, 0.1, 30, 12), this.color, [-0.33, -0.09, 0], [0, PI / 2, 0], [1, 1.05, 1]);
    for (const m of b.into(this.trunk)) m.castShadow = m.receiveShadow = true;
    fig.head.position.set(0, -0.42, 0);
    this.neck.add(fig.head);
    this.turn.add(this.trunk);
    this.root.add(this.turn, this.neck);
    this.pos.copy(GATE);
    this.end();
    tank.root.add(this.root);
  }

  /** Out it comes. `order` = whose it is of the (at most) four. */
  begin(slot: number, order: number): void {
    this.slot = slot;
    // (each a little in front of the next, so that two of them never melt into one)
    this.depth = PLANE + order * 0.32;
    this.pos.copy(GATE);
    this.vel.set(0, 0);
    this.nose.set(-1, 0);
    this.want.set(0, 0);
    this.idle = this.rush = this.rest = this.spin = this.pitch = this.aimlessT = this.bubbleT = 0;
    this.dir = -1;
    this.fat = this.door = 1;
    this.leaving = false;
    this.caught = null;
    this.figure.mood('happy');
  }
  /** It's in the castle again (and costs nothing). */
  end(): void {
    this.root.visible = false;
    this.root.scale.setScalar(0.001);
  }

  /** Where its mouth is (for bubbles and cake). */
  mouthX(): number {
    return this.pos.x + this.nose.x * 0.5 * SIZE;
  }
  mouthY(): number {
    return this.pos.y + this.nose.y * 0.5 * SIZE - 0.12;
  }
  get radius(): number {
    return 0.62 * SIZE * (0.8 + 0.2 * this.fat);
  }

  /** The stick, −1 … 1 (y up). (An old one that never quite stands in the middle isn't somebody.) */
  steer(x: number, y: number): void {
    this.want.set(x, y);
    if (Math.hypot(x, y) > 0.45) this.wake();
  }
  wake(): void {
    this.idle = 0;
    this.leaving = false;
  }

  /** Off it goes. */
  dash(): boolean {
    this.wake();
    if (this.rest > 0 || this.door > 0.4) return false;
    this.rest = 0.5;
    this.rush = 1;
    this.vel.addScaledVector(this.nose, 8.2);
    this.spin = 1;
    this.figure.mood('effort');
    this.tank.bubbles.puff(this.pos.x - this.nose.x, this.pos.y - this.nose.y, this.depth, 7, 0.4, 0.09);
    return true;
  }

  /** Thrown by something. */
  knock(vx: number, vy: number): void {
    this.vel.x += vx;
    this.vel.y += vy;
    if (Math.hypot(vx, vy) > 3) this.figure.mood('wow');
  }

  eat(): void {
    this.fat = Math.min(1.7, this.fat + 0.2);
    this.figure.mood('star');
  }

  update(dt: number): void {
    this.idle += dt;
    const { pos, vel, want, nose } = this;
    this.rest = Math.max(0, this.rest - dt);
    this.rush = Math.max(0, this.rush - dt * 2.4);
    this.spin = Math.max(0, this.spin - dt * 1.7);
    this.fat += (1 - this.fat) * (1 - Math.exp(-dt * 0.035));

    // out of the door, or in again
    const inside = this.leaving && Math.hypot(pos.x - GATE.x, pos.y - GATE.y) < 0.8;
    this.door = clamp(this.door + dt * (inside ? 1.25 : -1.1), 0, 1);

    let [wx, wy] = [want.x, want.y];
    if (this.leaving) {
      const [dx, dy] = [GATE.x - pos.x, GATE.y - pos.y];
      const d = Math.max(0.3, Math.hypot(dx, dy));
      [wx, wy] = [(dx / d) * 0.7, (dy / d) * 0.7];
    } else if (this.door > 0.25) [wx, wy] = [-0.35, 0.5];
    else if (this.idle > 6 && Math.hypot(wx, wy) < 0.2) {
      // nobody at the wheel: it potters about
      this.aimlessT -= dt;
      if (this.aimlessT <= 0 || Math.hypot(this.aimless.x - pos.x, this.aimless.y - pos.y) < 0.8) {
        this.aimlessT = 6 + Math.random() * 7;
        this.aimless.set(lerp(-5.5, 6, Math.random()), lerp(1.6, 5.4, Math.random()));
      }
      const [dx, dy] = [this.aimless.x - pos.x, this.aimless.y - pos.y];
      const d = Math.max(0.5, Math.hypot(dx, dy));
      [wx, wy] = [(dx / d) * 0.24, (dy / d) * 0.24];
    }
    const l = Math.hypot(wx, wy);
    if (l > 1) {
      wx /= l;
      wy /= l;
    }
    // (a full stomach isn't as quick)
    const top = 4.9 / (0.75 + 0.25 * this.fat);
    const hold = this.caught ? 0.16 : 1;
    vel.x += wx * top * 3.4 * hold * dt;
    vel.y += wy * top * 3.4 * hold * dt;
    const drag = Math.exp(-dt * 3.4);
    vel.multiplyScalar(drag);
    if (this.caught) {
      const b = this.caught;
      const k = 1 - Math.exp(-dt * 8);
      pos.x += (b.x - pos.x) * k;
      pos.y += (b.y - 0.12 - pos.y) * k;
    }
    pos.x += vel.x * dt;
    pos.y += vel.y * dt;
    const low = sand(pos.x, this.depth) + 0.62;
    if (pos.x < -SIDE || pos.x > SIDE) vel.x *= -0.3;
    if (pos.y < low || pos.y > 9.7) vel.y *= -0.3;
    pos.x = clamp(pos.x, -SIDE, SIDE);
    pos.y = clamp(pos.y, low, 9.7);
    const e = this.door * this.door * (3 - 2 * this.door);
    pos.z = lerp(this.depth, GATE.z, e);
    this.root.scale.setScalar(SIZE * lerp(1, 0.16, e));
    this.root.visible = this.door < 0.98;

    // which way does it look?
    const s = Math.hypot(vel.x, vel.y);
    if (s > 0.35) {
      const k = 1 - Math.exp(-dt * 9);
      nose.x += (vel.x / s - nose.x) * k;
      nose.y += (vel.y / s - nose.y) * k;
      nose.normalize();
    }
    const face = nose.x > 0.12 ? 1 : nose.x < -0.12 ? -1 : Math.sign(this.dir) || 1;
    this.dir += (face - this.dir) * (1 - Math.exp(-dt * 8));
    const up = clamp(Math.atan2(nose.y, Math.max(0.35, Math.abs(nose.x))), -1.15, 1.15) * clamp(s / 1.4, 0.15, 1);
    this.pitch += (up - this.pitch) * (1 - Math.exp(-dt * 8));
    // the body goes round behind the head, the head only from one side to the other
    this.turn.rotation.set(0, -((1 - this.dir) * PI) / 2, 0);
    this.trunk.rotation.set(this.spin > 0 ? PI * 2 * (1 - (1 - this.spin) ** 2) * -1 : 0, 0, this.pitch);
    const t = this.tank.t;
    this.neck.rotation.set(-this.pitch * 0.25 * Math.abs(this.dir), this.dir * 0.86 + 0.05 * Math.sin(t * 1.3 + this.depth * 9), this.pitch * 0.55 * this.dir);
    this.trunk.scale.set(1 + 0.05 * (this.fat - 1), this.fat, this.fat);
    this.swim.update(dt, 0.9 + s * 0.62, 0.13 + Math.min(0.26, s * 0.05), 0);
    this.flap += dt * (5 + s);
    this.hands.forEach((h, i) => h.rotation.set(0, (i ? -1 : 1) * (0.75 + 0.42 * Math.sin(this.flap + i * 0.8)), 0.25 * Math.sin(t * 4.1 + i * 2)));

    // (a figure without legs still thinks it's a figure: this is where it is)
    const fig = this.figure;
    fig.root.position.copy(pos);
    fig.root.rotation.y = this.neck.rotation.y;
    fig.root.scale.setScalar(SIZE);
    fig.update(dt);

    this.bubbleT -= dt;
    if (this.bubbleT < 0 && this.door < 0.3) {
      this.bubbleT = s > 2 ? 0.35 + Math.random() * 0.3 : 2.4 + Math.random() * 3;
      this.tank.bubbles.blow(this.mouthX(), this.mouthY(), this.depth + 0.4, 0.04 + Math.random() * 0.05, nose.x * 0.5);
    }
  }

  /** It has gone in, and the door is shut. */
  get gone(): boolean {
    return this.leaving && this.door >= 1;
  }

  dispose(): void {
    this.root.removeFromParent();
    // (the figure throws its head away itself, if it gets it back)
    this.figure.body.add(this.figure.head);
    this.figure.dispose();
    this.turn.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
    for (const j of this.junk) j.dispose();
    this.swim.dispose();
  }
}
