import * as THREE from 'three';
import type { TeamId } from '../../config.ts';
import { realShadows } from '../../engine/gfx/light.ts';
import { allMembers, otherTeam, TEAM_IDS, type GameState } from '../../engine/state.ts';
import { clamp, lerp, pick, rand } from '../../engine/util.ts';
import type { Mood } from '../../figures/face.ts';
import type { Emote, Figure } from '../../figures/figure.ts';
import { figureOf } from '../../figures/portrait.ts';
import type { Who } from '../../ui/faces.ts';
import { putSkates, SKATE_LIFT } from '../tivoli/skates.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The family in the arcade – and at the fair, where they're on skates. The
//  team whose turn it is runs to the machine the cursor is on, and whoever has
//  the controller points at the plate. The other team waits a bit nearer to us,
//  where it's out of the way, and keeps an eye on them.
//
//  From where the camera is while they choose, everybody's head stays below the
//  lowest plate: nobody ever covers one.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const S = Math.sin;

/** What one can stand in front of: a machine, or an attraction. */
export interface Stand {
  readonly index: number;
  readonly root: THREE.Object3D;
  /** A place in it, in the world. */
  point(x: number, y: number, z: number, out?: THREE.Vector3): THREE.Vector3;
}

/** The floor they have. */
export interface Floor {
  /** How tall they are here (1 = about 2.3 units, without a hat). */
  size: number;
  /** Where the team whose turn it is stands. */
  front: number;
  /** Where the others wait: at the left, in the middle, at the right. */
  near: number;
  places: readonly [number, number, number];
  /** On the floor they stand nearer to the middle than the machine does: then it looks as if they're right in front of it. */
  pull: number;
  /** Those who have won stand so far in front of the machine, and the rest of the family there. */
  won: number;
  rest: number;
  /** Where they gather when nothing's going on (the grown-ups; the kids are at the other side). */
  home: readonly [number, number];
  /** Out of the picture. */
  out: number;
  /** It's ice. */
  skates: boolean;
}

const HALL: Floor = { size: 1, front: -0.5, near: 2.75, places: [-7.1, 0, 7.1], pull: 0.81, won: 7, rest: 5, home: [4, 1.5], out: 15.5, skates: false };

/** The shortest way round from one direction to another. */
const turnBy = (from: number, to: number): number => {
  const d = (to - from) % (PI * 2);
  return d > PI ? d - PI * 2 : d < -PI ? d + PI * 2 : d;
};
const spread = (n: number, gap: number): number[] => [...Array(n).keys()].map((i) => (i - (n - 1) / 2) * gap);
/** The kids are at the left, the grown-ups at the right. */
const side = (t: TeamId): number => (t === 'kids' ? -1 : 1);

/** What those who watch get up to, and the face they make. */
const BORED: [Emote, Mood][] = [['wave', 'happy'], ['laugh', 'happy'], ['clap', 'happy'], ['flex', 'effort'], ['dab', 'smug'], ['arms', 'happy'], ['floss', 'smug'], ['shock', 'wow']];
/** … and the team whose turn it is. */
const EAGER: [Emote, Mood][] = [['clap', 'happy'], ['wave', 'happy'], ['arms', 'happy'], ['laugh', 'happy'], ['flex', 'smug']];
const JOY: Emote[] = ['cheer', 'jump', 'clap', 'cheer', 'arms', 'star'];
const DANCES: Emote[] = ['disco', 'twist', 'arms', 'floss', 'clap', 'robot'];

/** One of them. */
export class Runner {
  readonly at = new THREE.Vector3();
  private readonly to = new THREE.Vector3();
  private vx = 0;
  private vz = 0;
  /** What it looks at when it stands still … */
  readonly eye = new THREE.Vector3(0, 4, -6);
  /** … and points at. */
  points = false;
  private aim = 0;
  /** Turned so much to the side, so we can see something of its face. */
  aside = 0;
  /** Seconds before it sets off. */
  private pause = 0;
  private yaw = PI;
  private phase = 0;
  private act: { emote: Emote; left: number; yaw: number | null } | null = null;
  /** How its arms were a moment ago: they mustn't jump when it begins to run. */
  private readonly arms = [new THREE.Vector2(), new THREE.Vector2()];
  private y = 0;
  private vy = 0;
  private t = rand(0, 20);
  private readonly fast = rand(9, 11);
  /** Which way round it brakes. */
  private readonly hand = Math.random() < 0.5 ? -1 : 1;
  private braking = 0;
  /** It has just braked hard: this is where the ice flies. */
  spray: ((at: THREE.Vector3, vx: number, vz: number) => void) | null = null;

  constructor(
    readonly who: Who,
    readonly fig: Figure,
    private readonly floor: Floor,
  ) {
    fig.beatFree = false;
    fig.root.scale.setScalar(floor.size);
    // (so it can look up and to the side at the same time)
    fig.head.rotation.order = 'YXZ';
    fig.shadow.scale.setScalar(floor.size);
    fig.shadow.visible = !realShadows();
    if (floor.skates) putSkates(fig);
  }

  /** Off it goes. */
  go(x: number, z: number, after = 0): void {
    if (Math.hypot(x - this.to.x, z - this.to.z) < 0.02) return;
    this.to.set(x, 0, z);
    this.pause = after;
  }
  /** What it does when it gets there. */
  then: (() => void) | null = null;
  /** There at once, looking that way (0 = at us). */
  put(x: number, z: number, yaw = this.yaw): void {
    this.at.set(x, 0, z);
    this.to.copy(this.at);
    this.vx = this.vz = this.y = this.vy = 0;
    this.yaw = yaw;
    this.act = null;
    this.then = null;
    this.fig.play(null);
  }
  /** A move, for a while. `yaw`: which way it turns meanwhile (null = as it was). */
  play(emote: Emote, secs: number, yaw: number | null = null, mood?: Mood): void {
    this.act = { emote, left: secs, yaw };
    if (mood) this.fig.mood(mood, secs);
  }
  stop(): void {
    this.act = null;
  }
  hop(v = 3.2): void {
    if (this.y <= 0) this.vy = v;
  }
  /** It's there, and has nothing to do. */
  get idle(): boolean {
    return !this.act && this.there;
  }
  get there(): boolean {
    return this.pause <= 0 && Math.hypot(this.to.x - this.at.x, this.to.z - this.at.z) < 0.12;
  }

  update(dt: number, beat: number): void {
    const { fig } = this;
    this.t += dt;
    if (this.pause > 0) this.pause -= dt;
    const dx = this.to.x - this.at.x;
    const dz = this.to.z - this.at.z;
    const far = Math.hypot(dx, dz);
    // (on ice it takes a little longer to get going, and to stop)
    const ice = this.floor.skates;
    const want = this.pause > 0 || far < 1e-3 ? 0 : Math.min(this.fast, far * (ice ? 4.6 : 6.5)) / far;
    const k = 1 - Math.exp(-dt * (ice ? 7 : 11));
    this.vx += (dx * want - this.vx) * k;
    this.vz += (dz * want - this.vz) * k;
    this.at.x += this.vx * dt;
    this.at.z += this.vz * dt;
    const v = Math.hypot(this.vx, this.vz);
    if (this.vy || this.y > 0) {
      this.vy -= 22 * dt;
      this.y = Math.max(0, this.y + this.vy * dt);
      if (this.y === 0) this.vy = 0;
    }

    // (slower than what counts as moving, or it would be forgotten again at once)
    if (this.then && this.there && v < 0.5) {
      const { then } = this;
      this.then = null;
      then();
    }
    const gaze = Math.atan2(this.eye.x - this.at.x, this.eye.z - this.at.z);
    let turn = gaze + this.aside;
    if (v > 0.6) {
      turn = Math.atan2(this.vx, this.vz);
      if (ice) {
        const stop = far < 1.5 && v > 1.2;
        if (stop && !this.braking && v > 4) this.spray?.(this.at, this.vx, this.vz);
        this.braking = stop ? Math.min(1, this.braking + dt * 7) : 0;
        turn += this.hand * 1.25 * this.braking;
        this.skate(dt, v);
      } else this.run(dt, v);
    } else if (this.act) {
      this.act.left -= dt;
      if (this.act.yaw !== null) turn = this.act.yaw;
      fig.play(this.act.emote);
      if (this.act.left <= 0) this.act = null;
    } else this.stand(dt, gaze);
    fig.arms.forEach((a, i) => this.arms[i].set(a.rotation.x, a.rotation.z));

    this.yaw += turnBy(this.yaw, turn) * (1 - Math.exp(-dt * (v > 0.6 ? 15 : 8)));
    fig.root.rotation.y = this.yaw;
    fig.root.position.set(this.at.x, this.y + (ice ? SKATE_LIFT * this.floor.size : 0), this.at.z);
    fig.shadow.position.set(this.at.x, 0.03, this.at.z);
    fig.beat = beat;
    fig.update(dt);
  }

  private run(dt: number, v: number): void {
    const { fig } = this;
    this.act = null;
    this.aim = 0;
    fig.play(null);
    this.phase += dt * Math.min(20, v * 2.7);
    fig.animate(this.phase, clamp(v / 5), this.y > 0.2);
    const k = 1 - Math.exp(-dt * 16);
    fig.arms.forEach((a, i) => {
      a.rotation.x = lerp(this.arms[i].x, a.rotation.x, k);
      a.rotation.z = lerp(this.arms[i].y, a.rotation.z, k);
    });
    const h = fig.head.rotation;
    h.set(h.x * (1 - k), h.y * (1 - k), h.z * (1 - k), 'YXZ');
  }

  /** Long strokes, one leg at a time – and then sideways on, leaning back, until it stands still. */
  private skate(dt: number, v: number): void {
    const { fig } = this;
    this.act = null;
    this.aim = 0;
    fig.play(null);
    this.phase += dt * (1.8 + v * 0.62);
    const s = S(this.phase);
    const b = this.braking;
    const go = clamp(v / 6) * (1 - b);
    const [r, l] = [Math.max(0, s) * go, Math.max(0, -s) * go];
    const lean = this.hand * 0.3 * b;
    fig.pose({
      a0: [s * 0.95 * go - 0.35 * b, 0.32 + 0.3 * go + 0.85 * b],
      a1: [-s * 0.95 * go - 0.35 * b, 0.32 + 0.3 * go + 0.85 * b],
      l0: [0.62 * r - 0.3 * l - 0.12 * go - 0.18 * b, 0.4 * r + 0.16 * b],
      l1: [0.62 * l - 0.3 * r - 0.12 * go - 0.18 * b, 0.4 * l + 0.16 * b],
      k0: 0.24 * r + 0.62 * l + 0.2 * go + 0.4 * b,
      k1: 0.24 * l + 0.62 * r + 0.2 * go + 0.4 * b,
      rx: 0.3 * go - 0.1 * b,
      rz: s * 0.12 * go + lean,
      sx: s * 0.07 * go,
      y: -0.05 * go - 0.06 * b,
      hx: -0.26 * go + 0.05 * b,
      hz: -s * 0.06 * go - lean * 0.6,
    }, 1 - Math.exp(-dt * 15));
  }

  private stand(dt: number, gaze: number): void {
    const { fig, eye, t } = this;
    fig.play(null);
    this.aim += ((this.points ? 1 : 0) - this.aim) * (1 - Math.exp(-dt * 8));
    const dist = Math.hypot(eye.x - this.at.x, eye.z - this.at.z);
    this.braking = 0;
    const up = Math.atan2(eye.y - 1.36 * this.floor.size, dist);
    const p = this.aim;
    const jab = S(t * 2.4) * 0.06;
    // (higher and further out than the plate is: we see them from behind, and the arm mustn't disappear behind the head)
    fig.pose({
      a0: [lerp(S(t * 1.3) * 0.05, -PI / 2 - up * 0.8 - 0.5 + jab, p), lerp(0.14, 0.5, p)],
      a1: [lerp(-S(t * 1.3) * 0.05, 0.12, p), lerp(0.14, 0.34, p)],
      hx: -up * 0.8,
      hy: clamp(turnBy(this.yaw, gaze), -1.15, 1.15),
      hz: S(t * 0.7) * 0.04,
      y: 0.012 * S(t * 2.1),
      rz: S(t * 0.9) * 0.02,
    }, 1 - Math.exp(-dt * 10));
  }

  dispose(): void {
    this.fig.root.removeFromParent();
    this.fig.shadow.removeFromParent();
    this.fig.dispose();
  }
}

export class Crew {
  readonly root = new THREE.Group();
  readonly all: Runner[] = [];
  /** Where the team that waits is, and the place that's left over for Kurt (0–2). */
  private place = -1;
  private kurt = -1;
  private bored = 3;
  /** They don't get up to anything by themselves. */
  calm = false;
  /** Those who haven't been made yet. */
  private readonly left = allMembers();

  constructor(
    private readonly state: GameState,
    private readonly light: (o: THREE.Object3D) => void,
    private readonly floor: Floor = HALL,
  ) {}

  /** What happens when one of them brakes hard on the ice. */
  set spray(fn: Runner['spray']) {
    for (const r of this.all) r.spray = fn;
  }

  /** One more of them (false = everybody is here). It takes a moment, so whoever is showing something else at the same time can do it bit by bit. */
  grow(): boolean {
    const m = this.left.shift();
    if (!m) return false;
    const r = new Runner({ team: m.team, index: m.index }, figureOf(this.state, m), this.floor);
    this.all.push(r);
    this.root.add(r.fig.root, r.fig.shadow);
    this.light(r.fig.root);
    this.out(r);
    return true;
  }

  of(team: TeamId): Runner[] {
    return this.all.filter((r) => r.who.team === team);
  }
  private get(who: Who): Runner | undefined {
    return this.all.find((r) => r.who.team === who.team && r.who.index === who.index);
  }
  set visible(on: boolean) {
    this.root.visible = on;
  }

  /** Out at the side, where nobody can see them. */
  private out(r: Runner): void {
    const s = side(r.who.team);
    r.put(s * (this.floor.out + r.who.index * 1.2), this.floor.home[1] + (r.who.index % 2), (s * -PI) / 2);
  }

  /** Where Kurt can be without being in anybody's way (and beside what he says, not behind it). */
  get free(): number {
    return this.kurt < 0 ? -7.9 : this.floor.places[this.kurt];
  }

  /**
   * `team` is choosing, and the cursor is on this machine, `high` up. The
   * others wait. `atOnce`: they're there already.
   */
  choose(team: TeamId, m: Stand, high: number, columns: number, atOnce = false): void {
    const { size, front, near, places, pull } = this.floor;
    // the place right in front of the machine must be free
    const part = columns > 1 ? m.index / (columns - 1) : 0.5;
    const taken = part < 0.38 ? 0 : part > 0.62 ? 2 : 1;
    const others = otherTeam(team);
    const own = others === 'kids' ? 0 : 2;
    if (this.place < 0 || this.place === taken || atOnce) this.place = own === taken ? 1 : own;
    if (this.kurt < 0 || this.kurt === taken || this.kurt === this.place || atOnce) this.kurt = [2 - own, 1, own].find((p) => p !== taken && p !== this.place)!;

    const eye = m.point(0, high, 0.4);
    const { index } = this.state.chooser(team);
    const list = this.of(team);
    const holds = (r: Runner) => r.who.index === index;
    // whoever is choosing stands in the middle
    list.sort((a, b) => Number(holds(b)) - Number(holds(a)) || a.who.index - b.who.index);
    const slots = spread(list.length, 1.24 * size).sort((a, b) => Math.abs(a) - Math.abs(b) || a - b);
    list.forEach((r, i) => {
      const x = m.root.position.x * pull + slots[i];
      const z = front + Math.abs(slots[i]) * 0.12;
      r.eye.copy(eye);
      r.then = null;
      r.points = holds(r);
      r.aside = r.points ? 0 : Math.sign(slots[i] || 1) * 0.8;
      if (atOnce) r.put(x, z, PI);
      else r.go(x, z, i * 0.05);
      r.stop();
    });
    const wait = this.of(others);
    // (four of them only just fit at the side)
    const mid = places[this.place] * (wait.length > 3 ? 0.93 : 1);
    spread(wait.length, 1.2 * size).forEach((s, i) => {
      const r = wait[i];
      r.eye.copy(eye).setY(3);
      r.points = false;
      r.aside = 0;
      const x = mid + s;
      const z = near - Math.abs(s) * 0.12;
      if (atOnce) r.put(x, z, Math.atan2(eye.x - x, eye.z - z));
      else r.go(x, z, 0.12 + i * 0.07);
    });
  }

  /** A little hop from the one who has just moved the cursor. */
  nudge(team: TeamId): void {
    for (const r of this.of(team)) if (r.points && r.there) r.hop(2.4);
  }

  /**
   * In front of the machine (at once): those who won it are over the moon, and
   * the others take it as they are. `teams` = who got the points. `glide`: the
   * winners aren't there yet, they come in from the side in a moment.
   */
  celebrate(m: Stand, winners: readonly Who[], teams: readonly TeamId[], glide?: number): void {
    const { size, won: front, rest: back } = this.floor;
    const won = winners.map((w) => this.get(w)).filter((r) => r !== undefined);
    const rest = this.all.filter((r) => !won.includes(r));
    const at = (r: Runner, x: number, z: number, yaw: number) => {
      const p = m.point(x, 0, z);
      r.put(p.x, p.z, m.root.rotation.y + yaw);
      r.points = false;
      r.aside = 0;
      m.point(0, 5, 0, r.eye);
    };
    spread(won.length, 1.45 * size).forEach((x, i) => {
      const r = won[i];
      // (so near to us that not even a tall hat covers the lowest plate)
      at(r, x, front - Math.abs(x) * 0.15, -x * 0.12);
      const joy = () => r.play(JOY[(i + r.who.index) % JOY.length], 9, m.root.rotation.y - x * 0.12, 'happy');
      if (glide === undefined) joy();
      else {
        const { x: tx, z: tz } = r.at;
        const s = side(r.who.team);
        const p = m.point(s * 13.5 + x, 0, front + 0.6);
        r.put(p.x, p.z, (s * -PI) / 2);
        // (whoever's going furthest sets off first)
        r.go(tx, tz, glide + (s * x + 3) * 0.06);
        r.fig.mood('happy', 9);
        r.then = joy;
      }
    });
    // the rest of the family is behind them, half on each side
    const ends = TEAM_IDS.map((team) => {
      const s = side(team);
      const list = rest.filter((r) => r.who.team === team);
      const glad = teams.includes(team);
      list.forEach((r, i) => {
        at(r, s * (won.length * 0.72 + 1.5 + i * 1.15) * size, back - (i % 2) * 0.7, -s * 0.75);
        const emote = glad ? pick(['cheer', 'clap'] as const) : i % 2 ? 'sad' : 'clap';
        r.play(teams.length ? emote : 'idle', 9, m.root.rotation.y - s * 0.7, glad ? 'happy' : i % 2 ? 'sad' : 'neutral');
      });
      return s * (won.length * 0.72 + 1.75 + list.length * 1.15) * size;
    });
    this.edge = Math.abs(ends[0]) < Math.abs(ends[1]) ? ends[0] : ends[1];
    this.place = this.kurt = -1;
  }
  /** Where there's room for Kurt beside them then (from the middle of the machine). */
  edge = 5;

  /** That was that: everybody back to their own side. (`atOnce`: they're there already.) */
  scatter(atOnce = false): void {
    for (const r of this.all) r.stop();
    this.line(...this.floor.home, [0, 6, -6], atOnce);
  }

  /** Out of the picture, to the sides. */
  leave(): void {
    this.dances.clear();
    for (const r of this.all) {
      r.stop();
      r.then = null;
      r.points = false;
      const s = side(r.who.team);
      r.go(s * (this.floor.out + r.who.index * 1.2), this.floor.home[1] + (r.who.index % 2) * 1.4, r.who.index * 0.07);
    }
    this.place = this.kurt = -1;
  }
  /**
   * Something is going on in the middle: the family stands at the sides and
   * watches (`from` = how far out the first of them is). `but`: those who're
   * in the middle of it themselves.
   */
  watch(from: number, z: number, eye: [number, number, number], but: readonly Who[] = []): void {
    this.dances.clear();
    for (const t of TEAM_IDS) {
      const s = side(t);
      let n = 0;
      for (const r of this.of(t)) {
        r.stop();
        r.then = null;
        r.points = false;
        r.aside = 0;
        r.eye.set(...eye);
        if (but.some((w) => w.team === t && w.index === r.who.index)) r.go(s * (this.floor.out + 2), z);
        else {
          r.go(s * (from + n * 1.3 * this.floor.size), z + (n % 2) * 1.1, n * 0.08);
          n++;
        }
      }
    }
    this.place = this.kurt = -1;
  }
  /** Those who aren't busy with something else all do the same. */
  react(emote: Emote, secs: number, mood?: Mood, team?: TeamId): void {
    for (const r of this.all) if (r.there && (!team || r.who.team === team)) r.play(emote, secs, null, mood);
  }
  /** Out there at once. */
  gone(): void {
    for (const r of this.all) this.out(r);
  }

  /** In they come from both sides, and say hello to those on the sofa. */
  arrive(): void {
    const [x, z] = this.floor.home;
    this.line(x * 1.05, z - 1.3, [0, 3, z + 14.5]);
  }

  private line(x: number, z: number, eye: [number, number, number], atOnce = false): void {
    for (const t of TEAM_IDS) {
      const s = side(t);
      const list = this.of(t);
      spread(list.length, 1.35 * this.floor.size).forEach((k, i) => {
        const r = list[i];
        r.points = false;
        r.aside = 0;
        r.then = null;
        r.eye.set(...eye);
        if (atOnce) r.put(s * x + k, z + (i % 2) * 0.5, PI);
        else r.go(s * x + k, z + (i % 2) * 0.5, 0.05 + i * 0.12);
      });
    }
  }

  /** Everybody dances (calmly: it's been a long round). */
  party(): void {
    this.arrive();
    this.all.forEach((r, i) => (this.dances.set(r, DANCES[(i * 5 + r.who.index) % DANCES.length])));
  }
  private readonly dances = new Map<Runner, Emote>();

  update(dt: number, beat: number): void {
    for (const [r, e] of this.dances) if (r.idle) r.play(e, rand(5, 9), rand(-0.4, 0.4), 'happy');
    this.bored -= dt;
    if (this.bored < 0 && !this.calm && !this.dances.size) {
      this.bored = rand(1.8, 4);
      const list = this.all.filter((r) => r.idle && !r.points);
      if (list.length) {
        const r = pick(list);
        const near = r.at.z > (this.floor.front + this.floor.near) / 2;
        const [emote, mood] = pick(near ? BORED : EAGER);
        // (they turn round to us now and then)
        r.play(emote, rand(1.4, 2.4), near || Math.random() < 0.6 ? clamp(-r.at.x * 0.06, -0.5, 0.5) + rand(-0.25, 0.25) : null, mood);
      }
    }
    for (const r of this.all) r.update(dt, beat);
  }

  dispose(): void {
    for (const r of this.all) r.dispose();
    this.root.removeFromParent();
  }
}
