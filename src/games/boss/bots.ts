import * as THREE from 'three';
import type { Attack, Runner } from './field.ts';
import { FAR, HALF, MID, NEAR } from './field.ts';
import type { Pie } from './attacks.ts';
import type { Crew } from './crew.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The computer plays for somebody in front of KEDEZILLA (tests, and rehearsals
//  without the family). It runs from what's red, wakes its friends, fetches the
//  buckets, and throws nearly as often as an eight-year-old.
// ─────────────────────────────────────────────────────────────────────────────

interface Mind {
  goal: THREE.Vector2;
  goalFor: number;
  dir: { x: number; y: number };
  look: number;
  shot: number;
  /** How quickly it notices things. */
  wit: number;
  jumped: number;
}

export class Bots {
  private minds = new Map<Runner, Mind>();

  think(r: Runner, dt: number, c: { attacks: Attack[]; crew: Crew; pie: Pie; bucket: THREE.Vector3 | null }): void {
    let m = this.minds.get(r);
    if (!m) this.minds.set(r, (m = { goal: new THREE.Vector2(r.pos.x, r.pos.z), goalFor: 0, dir: { x: 0, y: 0 }, look: 0, shot: 1, wit: 0.12 + r.p.index * 0.05, jumped: 0 }));
    const others = c.crew.list;
    m.goalFor -= dt;
    m.look -= dt;
    m.shot -= dt;
    m.jumped -= dt;
    if (m.shot <= 0) {
      m.shot = r.asleep > 0 ? 0.3 : 0.24 + Math.random() * 0.34;
      c.crew.press(r, 'A');
    }
    if (m.jumped <= 0 && r.asleep <= 0 && c.attacks.some((a) => a.on && a.jump?.(r))) {
      m.jumped = 0.5;
      if (Math.random() < 0.88) c.crew.press(r, 'B');
    }
    if (m.goalFor <= 0) {
      m.goalFor = 1.4 + Math.random() * 1.6;
      m.goal.set((Math.random() * 2 - 1) * (HALF - 3), THREE.MathUtils.lerp(FAR + 2, NEAR - 2, Math.random()));
    }
    if (m.look <= 0) {
      m.look = m.wit;
      const goal = m.goal.clone();
      const friend = others.filter((o) => o !== r && o.asleep > 0).sort((a, b) => a.pos.distanceTo(r.pos) - b.pos.distanceTo(r.pos))[0];
      if (c.pie.on) {
        const s = c.pie.spot([0.35, 0.65, 0.2, 0.85][r.p.index], new THREE.Vector3());
        goal.set(s.x, s.z);
      } else if (friend) goal.set(friend.pos.x, friend.pos.z);
      else if (c.bucket && r.p.index === Math.floor(Math.abs(c.bucket.x * 7)) % 4) goal.set(c.bucket.x, c.bucket.z);
      let best = Infinity;
      for (let i = 0; i <= 12; i++) {
        const a = (i / 12) * Math.PI * 2;
        const [dx, dy] = i === 12 ? [0, 0] : [Math.cos(a), Math.sin(a)];
        let cost = 0;
        for (const [far, k] of [[1.6, 9], [4, 5]]) {
          const x = r.pos.x + dx * far;
          const z = r.pos.z + dy * far;
          for (const t of c.attacks) if (t.on) cost += t.danger(x, z) * k;
          cost += Math.max(0, Math.abs(x) - HALF + 1) * 3 + Math.max(0, FAR + 1 - z, z - NEAR + 1) * 3;
          cost += Math.hypot(x - goal.x, z - goal.y) * 0.09;
          for (const o of others) if (o !== r && o.asleep <= 0) cost += Math.max(0, 2.4 - Math.hypot(x - o.pos.x, z - o.pos.z)) * 0.4;
        }
        if (cost < best) {
          best = cost;
          m.dir.x = dx;
          m.dir.y = dy;
        }
      }
      const near = Math.hypot(goal.x - r.pos.x, goal.y - r.pos.z);
      if (near < 0.8) m.dir.x = m.dir.y = 0;
    }
    r.p.move.x = m.dir.x;
    r.p.move.y = m.dir.y;
    r.p.a = false;
  }
  static readonly MID = MID;
}
