import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { fair } from '../../engine/fair.ts';
import type { Btn } from '../../engine/input.ts';
import { otherTeam } from '../../engine/state.ts';
import { wayOut, type Guest } from './hunt-events.ts';
import { turnTo, type Folk } from './hunt-folk.ts';
import { Paths } from './hunt-path.ts';
import { DIG_R, type Chest, type HuntSim } from './hunt-sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: the computer's players (tests, or nobody has that controller).
//  They only know what people know: how warm it is, what they can see, and
//  where home is. They search, dig, take the other end, pass, tackle and block
//  – and hesitate and miss like people do.
// ─────────────────────────────────────────────────────────────────────────────

const { clamp } = THREE.MathUtils;
const flat = (a: THREE.Vector3, b: THREE.Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);

const v0 = new THREE.Vector3();
const v1 = new THREE.Vector3();

/** One player's mind. */
class Mind {
  /** Where to, and how fast (0–1). */
  readonly goal = new THREE.Vector3();
  push = 1;
  /** Seconds until it thinks again, until the next stroke, and before it dares to dive. */
  rest = Math.random() * 0.3;
  tap = 0;
  nerve = 0;
  /** What it's after, and where it believes a buried treasure is. */
  loot: Chest | null = null;
  readonly guess = new THREE.Vector3();
  guessT = 0;
  /** Not getting anywhere: for how long, and the way round it. */
  stuck = 0;
  side = 0;
  sideT = 0;
  readonly was = new THREE.Vector3();
  /** The next corner on the way there. */
  readonly via = new THREE.Vector3();
  viaT = 0;
  /** Has decided about the danger that is coming. */
  scare = 0;
  runs = false;
  /** Has decided whether to walk on tiptoe past the one who sleeps. */
  near = false;
  careful = false;
  plan = '';
}

export class HuntBots {
  private readonly minds = new Map<Folk, Mind>();
  private readonly paths: Paths;

  constructor(
    private readonly sim: HuntSim,
    private readonly guest: () => Guest | null,
    private readonly act: (f: Folk, b: Btn) => void,
    toll?: (x: number, z: number) => number,
  ) {
    for (const f of sim.folks) this.minds.set(f, new Mind());
    this.paths = new Paths(sim.field, toll);
  }

  /** What it's doing (for tests). */
  plan(f: Folk): string {
    return this.minds.get(f)!.plan;
  }

  /** Which way does this one want to go in the world? (length 0–1) */
  think(f: Folk, dt: number, out: THREE.Vector3): void {
    const m = this.minds.get(f)!;
    m.tap -= dt;
    m.nerve -= dt;
    m.rest -= dt;
    out.set(0, 0, 0);
    if (f.mode === 'snow') {
      if (m.tap <= 0) {
        m.tap = 0.16 + Math.random() * 0.08;
        this.act(f, 'A');
      }
      return;
    }
    if (f.mode === 'lifted') {
      // steer towards home up there
      const c = this.sim.camps[f.team];
      out.set(c.x - f.pos.x, 0, c.z - f.pos.z).normalize();
      return;
    }
    if (f.mode !== 'run') return;
    if (m.rest <= 0) {
      m.rest = 0.18 + Math.random() * 0.16;
      this.decide(f, m);
    }
    this.moves(f, m);
    this.go(f, m, dt, out);
    this.creep(f, m, out);
    this.dodge(f, m, out);
  }

  /** On tiptoe where somebody sleeps – unless they forget, or are after somebody. */
  private creep(f: Folk, m: Mind, out: THREE.Vector3): void {
    const h = this.guest()?.hushed?.(f.pos) ?? 0;
    if (h > 0.2 !== m.near) {
      m.near = !m.near;
      m.careful = Math.random() < 0.72;
    }
    if (m.near && m.careful && m.plan !== 'steal' && m.plan !== 'fetch') out.multiplyScalar(f.hold === 'solo' ? 0.62 : 0.55);
  }

  // ───────────────────────────── what to do ─────────────────────────────

  private decide(f: Folk, m: Mind): void {
    const { sim } = this;
    const mate = sim.mate(f);
    const home = sim.camps[f.team];
    m.push = 1;
    // ── something in the hands: home ──
    if (f.loot) {
      m.plan = 'home';
      m.goal.copy(home);
      if (f.hold === 'drag' && mate) {
        // wait for the other one, but pull
        m.push = 0.8;
      } else if (f.hold === 'solo' && mate && mate.hold === 'none' && mate.mode === 'run') {
        // meet the partner halfway, if they aren't far behind
        const d = flat(mate.pos, f.pos);
        if (d < 12 && flat(mate.pos, home) < flat(f.pos, home) + 4) m.goal.copy(mate.pos).lerp(home, 0.45);
      }
      return;
    }
    const gold = sim.loots.find((l) => l.kind === 'gold' && (l.free || l.state === 'held' || l.state === 'sky'));
    // ── the partner has one ──
    if (mate?.loot && mate.loot.kind !== 'jack') {
      const l = mate.loot;
      const foe = this.closest(f, l.pos, 11);
      if (mate.hold !== 'pair') {
        // run ahead of them, or stop the one who is about to jump on them
        if (foe && flat(foe.pos, mate.pos) < 7 && flat(f.pos, foe.pos) < flat(f.pos, mate.pos) && foe.safe <= 0 && Math.random() < 0.5) {
          m.plan = 'block';
          m.goal.copy(foe.pos);
          return;
        }
        m.plan = 'help';
        m.goal.copy(mate.pos).addScaledVector(mate.vel, 0.35);
        return;
      }
    }
    // ── the golden one ──
    if (gold && (gold.state !== 'held' || gold.by[0].team !== f.team)) {
      m.loot = gold;
      m.plan = gold.state === 'held' ? 'steal' : 'gold';
      m.goal.copy(gold.state === 'sky' ? gold.aim : gold.pos);
      if (gold.state === 'sky' && flat(f.pos, gold.aim) < 8) m.push = 0;
      return;
    }
    if (gold && gold.state === 'held') {
      m.plan = 'help';
      m.goal.copy(gold.pos);
      return;
    }
    // ── something lies about, runs about or is in the wrong hands ──
    let best: Chest | null = null;
    let top = 0;
    for (const l of sim.loots) {
      if (!l.out || l.state === 'box' || l.state === 'beam' || l.state === 'up') continue;
      const d = flat(l.pos, f.pos);
      let v = 0;
      if (l.free) v = 34 - d;
      else if (l.state === 'run') v = 24 - d * 0.7;
      else if (l.state === 'held' && l.by[0].team !== f.team) {
        // can they still be caught?
        const camp = sim.camps[l.by[0].team];
        const left = flat(l.pos, camp) - 4;
        const fast = l.by.length === 2 ? 10 : 5.5;
        const late = d / 11 - left / fast;
        v = late > 0.6 ? 4 - late * 3 : 30 - d * 0.8 + (30 - left) * 0.2;
        if (mate && this.minds.get(mate)?.loot === l && flat(mate.pos, l.pos) < d - 3) v -= 9;
      }
      if (v > top) {
        top = v;
        best = l;
      }
    }
    const dig = this.search(f, m);
    const worth = dig ? 17 - flat(dig.pos, f.pos) * 0.35 + (dig.site?.work ?? 0) * 12 : 0;
    if (best && top > worth) {
      m.loot = best;
      if (best.state === 'held') {
        m.plan = 'steal';
        // cut them off: between where they are and where they're going
        const b = best.by[0];
        const camp = sim.camps[b.team];
        const d = flat(f.pos, best.pos);
        v0.subVectors(camp, best.pos).setY(0).normalize();
        m.goal.copy(best.pos).addScaledVector(v0, clamp(d * 0.55, 0, flat(best.pos, camp) - 4));
      } else {
        m.plan = 'fetch';
        const t = best.state === 'air' ? 0.4 : best.state === 'run' ? clamp(flat(best.pos, f.pos) / 14, 0, 0.9) : 0;
        m.goal.copy(best.pos).addScaledVector(best.vel, t);
      }
      return;
    }
    if (dig) {
      m.loot = dig;
      m.plan = 'search';
      m.goal.copy(m.guess);
      return;
    }
    // ── nothing at all: towards the middle ──
    m.plan = 'wait';
    m.goal.set(home.x * 0.2, 0, (f.p.slot ? 9 : -9) * (f.team === 'kids' ? 1 : -1));
  }

  /** The buried one that seems nearest, and a guess at where it lies: vague far away, exact close by. */
  private search(f: Folk, m: Mind): Chest | null {
    let best: Chest | null = null;
    let near = 1e6;
    const mate = this.sim.mate(f);
    for (const l of this.sim.loots) {
      if (l.state !== 'buried') continue;
      let d = flat(l.pos, f.pos);
      if (l === m.loot) d -= 6;
      // two spades are better than one
      if (mate && this.minds.get(mate)?.loot === l) d -= 7;
      if (l.waits > CONFIG.games.huntHintEvery) d -= 6;
      if (d < near) {
        near = d;
        best = l;
      }
    }
    if (!best) return null;
    m.guessT -= 1;
    const d = flat(best.pos, f.pos);
    if (best !== m.loot || m.guessT <= 0) {
      m.guessT = 3 + Math.random() * 4;
      const sure = fair.has('huntCompass', f.team) ? 0.24 : 0.42;
      const off = d < 6 || best.waits > CONFIG.games.huntHintEvery ? 0 : d * sure;
      const a = Math.random() * Math.PI * 2;
      m.guess.set(best.pos.x + Math.cos(a) * off, 0, best.pos.z + Math.sin(a) * off);
      this.sim.field.keepIn(m.guess, 3);
    } else if (d < 6) m.guess.copy(best.pos);
    return best;
  }

  private closest(f: Folk, at: THREE.Vector3, reach: number): Folk | null {
    let best: Folk | null = null;
    for (const r of this.sim.folks) {
      if (r.team !== otherTeam(f.team) || r.mode !== 'run') continue;
      const d = flat(r.pos, at);
      if (d < reach) {
        reach = d;
        best = r;
      }
    }
    return best;
  }

  // ───────────────────────────── the buttons ─────────────────────────────

  private moves(f: Folk, m: Mind): void {
    const { sim } = this;
    const mate = sim.mate(f);
    // ── digging ──
    if (f.hold === 'none') {
      const l = sim.nearest(f.pos, DIG_R - 0.2);
      if (l && (m.plan === 'search' || m.plan === 'wait')) {
        m.push = 0;
        if (m.tap <= 0) {
          m.tap = 0.17 + Math.random() * 0.07;
          this.act(f, 'A');
        }
        return;
      }
    }
    // ── somebody comes flying ──
    const foe = this.closest(f, f.pos, 9);
    const diver = sim.folks.find((r) => r.team !== f.team && r.mode === 'dive' && !r.spent && flat(r.pos, f.pos) < 6.5 && Math.abs(turnTo(r.face, Math.atan2(f.pos.x - r.pos.x, f.pos.z - r.pos.z))) < 0.5);
    if (f.hold === 'solo' && m.nerve <= 0) {
      if (diver) {
        m.nerve = 0.5;
        if (Math.random() < 0.45) this.act(f, 'A');
        return;
      }
      const home = sim.camps[f.team];
      const dHome = flat(f.pos, home);
      const nose = Math.abs(turnTo(f.face, Math.atan2(home.x - f.pos.x, home.z - f.pos.z)));
      if (dHome < 15 && nose < 0.6 && foe && Math.random() < 0.5) {
        m.nerve = 1;
        this.act(f, 'B');
        return;
      }
      if (foe && flat(foe.pos, f.pos) < 6 && mate && mate.mode === 'run' && !mate.air) {
        m.nerve = 0.5;
        const d = flat(mate.pos, f.pos);
        const covered = this.closest(f, mate.pos, 4.5);
        if (d > 5 && d < 25 && !covered && Math.random() < 0.55) this.act(f, 'B');
      }
      return;
    }
    if (f.hold === 'pair' && m.nerve <= 0) {
      const duo = sim.duos[f.team];
      m.nerve = 0.5;
      const home = sim.camps[f.team];
      const d = flat(duo.at, home);
      const nose = Math.abs(turnTo(duo.yaw, Math.atan2(home.x - duo.at.x, home.z - duo.at.z)));
      const l = f.loot!;
      if (d > 9 && d < 26 && nose < 0.5 && f === l.by[0]) {
        // a throw into the camp: tempting when somebody is close behind
        if (Math.random() < (foe ? 0.5 : 0.12)) this.act(f, 'B');
      } else if (foe && f === l.by[1] && flat(foe.pos, l.pos) < 6 && Math.random() < 0.16) this.act(f, 'A');
      return;
    }
    if (f.hold !== 'none' || f.air) return;
    // ── tackling ──
    if ((m.plan === 'steal' || m.plan === 'block') && f.diveCool <= 0 && m.nerve <= 0) {
      const r = m.plan === 'block' ? this.closest(f, f.pos, 7) : m.loot?.by.length ? m.loot.by.reduce((a, b) => (flat(a.pos, f.pos) < flat(b.pos, f.pos) ? a : b)) : null;
      if (r && r.team !== f.team) {
        const d = flat(r.pos, f.pos);
        const a = Math.atan2(r.pos.x + r.vel.x * 0.3 - f.pos.x, r.pos.z + r.vel.z * 0.3 - f.pos.z);
        if (d < 6.6 && r.safe < 0.2 && !r.loot?.by.some((q) => q.grace > 0.25) && Math.abs(turnTo(f.face, a)) < 0.5) {
          m.nerve = 0.55 + Math.random() * 0.5;
          if (Math.random() < 0.62) this.act(f, 'A');
        }
      }
    }
    if (m.plan === 'fetch' && m.loot?.state === 'run' && f.diveCool <= 0 && m.nerve <= 0) {
      const d = flat(m.loot.pos, f.pos);
      if (d < 6 && Math.abs(turnTo(f.face, Math.atan2(m.loot.pos.x - f.pos.x, m.loot.pos.z - f.pos.z))) < 0.35) {
        m.nerve = 0.8 + Math.random() * 0.6;
        if (Math.random() < 0.5) this.act(f, 'A');
      }
    }
    // ── jump for a chest that flies past ──
    const up = sim.loots.find((l) => l.state === 'air' && l.pos.y > f.pos.y + 3 && flat(l.pos, f.pos) < 4.5);
    if (up && m.nerve <= 0) {
      m.nerve = 0.7;
      if (Math.random() < 0.4) this.act(f, 'B');
    }
  }

  // ───────────────────────────── the feet ─────────────────────────────

  private go(f: Folk, m: Mind, dt: number, out: THREE.Vector3): void {
    const { field } = this.sim;
    // (two with a chest look at the way from the middle of it, or they'd disagree)
    const pair = f.hold === 'pair';
    const at = pair ? this.sim.duos[f.team].at : f.pos;
    if ((m.viaT -= dt) <= 0) {
      m.viaT = 0.22 + Math.random() * 0.1;
      this.paths.next(at, m.goal, m.via, pair);
    }
    out.set(m.via.x - at.x, 0, m.via.z - at.z);
    const d = out.length();
    if (m.push <= 0 || flat(f.pos, m.goal) < 0.5 || d < 0.05) {
      out.set(0, 0, 0);
      m.stuck = 0;
      return;
    }
    out.multiplyScalar(1 / d);
    // round what's in the way
    const b = field.ahead(at.x, at.z, f.pos.y, out.x, out.z, Math.min(pair ? 5 : 8, d), pair ? 2.7 : 1.1);
    if (b) {
      const s = (b.x - at.x) * out.z - (b.z - at.z) * out.x > 0 ? -1 : 1;
      const k = clamp(1.7 - (Math.hypot(b.x - at.x, b.z - at.z) - b.r) / 6, 0.4, 1.7);
      v0.set(out.z * s, 0, -out.x * s);
      out.addScaledVector(v0, k).normalize();
    }
    // two with a chest agree on the way
    if (pair) {
      const foe = this.closest(f, f.pos, 8);
      if (foe && f.loot) {
        v1.subVectors(f.loot.pos, foe.pos).setY(0).normalize();
        out.addScaledVector(v1, 0.45).normalize();
      }
    }
    // not getting anywhere?
    m.stuck += dt;
    if (m.stuck > (pair ? 1.6 : 0.8)) {
      if (flat(m.was, f.pos) < 0.7 && f.digging <= 0) {
        m.side = Math.random() < 0.5 ? -1 : 1;
        m.sideT = 0.7;
        if (f.hold === 'none' && !f.air) this.act(f, 'B');
      }
      m.was.copy(f.pos);
      m.stuck = 0;
    }
    if (m.sideT > 0) {
      m.sideT -= dt;
      v0.set(out.z * m.side, 0, -out.x * m.side);
      out.addScaledVector(v0, 2).normalize();
    }
    out.multiplyScalar(m.push);
  }

  /** Out of the ring – if they have seen it. */
  private dodge(f: Folk, m: Mind, out: THREE.Vector3): void {
    const g = this.guest();
    if (!g || g.k <= 0) {
      m.scare = 0;
      return;
    }
    if (g.k > 0.5 && m.scare === 0) {
      m.scare = 1;
      m.runs = Math.random() < 0.55;
    }
    if (m.scare && m.runs && wayOut(g, f.pos, v1)) out.copy(v1);
  }
}
