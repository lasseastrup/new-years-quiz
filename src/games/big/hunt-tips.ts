import * as THREE from 'three';
import { CONFIG } from '../../config.ts';
import { SKAT_TEKST as T } from '../../content/spil/skat.ts';
import { wayOut, type Guest } from './hunt-events.ts';
import type { Folk } from './hunt-folk.ts';
import type { Mark, Tip } from './hunt-hud.ts';
import { DIG_R, type Chest, type HuntSim } from './hunt-sim.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKATTEJAGT: what's written in somebody's picture: the one thing they should
//  do right now, and what the arrows at the edge point at.
// ─────────────────────────────────────────────────────────────────────────────

const flat = (a: THREE.Vector3, b: THREE.Vector3): number => Math.hypot(a.x - b.x, a.z - b.z);
const v0 = new THREE.Vector3();

/** What there is to know about the game. */
export interface Scenery {
  sim: HuntSim;
  loots: readonly Chest[];
  guest: Guest | null;
}

/** What this player should do right now. */
export function tipFor(f: Folk, { sim, loots, guest }: Scenery): Tip | null {
  if (f.mode === 'lifted') return { text: T.steer, hot: true };
  if (f.mode === 'snow') return { text: T.shake, btn: 'A', hot: true };
  if (f.mode !== 'run') return null;
  if (guest && guest.k > 0.15 && wayOut(guest, f.pos, v0)) return { text: T.run, hot: true };
  const hush = f.hold === 'drag' || f.digging > 0 ? 0 : (guest?.hushed?.(f.pos) ?? 0);
  if (hush > 0.3) return { text: T.tiptoe, hot: hush > 0.9 };
  if (f.hold === 'drag') return { text: T.two, hot: true };
  const mate = sim.mate(f);
  if (f.hold === 'solo') return mate && flat(mate.pos, f.pos) > 4.5 && mate.mode === 'run' ? { text: T.pass, btn: 'B' } : { text: T.runHome };
  if (f.hold === 'pair') return { text: T.runHome };
  const site = sim.nearest(f.pos, DIG_R + 1);
  if (site?.site) return { text: site.site.work > 0.35 ? T.digMore : T.dig, btn: 'A', fill: site.site.work, hot: false };
  if (mate?.loot && mate.hold !== 'pair' && mate.loot.kind !== 'jack') return { text: T.help };
  let foe = 1e6;
  let near: Chest | null = null;
  for (const l of loots) {
    if (!l.out) continue;
    if (l.state === 'air' && l.from?.team === f.team) {
      // it's on its way to somebody, or all the way home
      if (l.to === f) return { text: T.grab };
      continue;
    }
    const d = flat(l.pos, f.pos);
    if (d > 11 || d > foe) continue;
    if (l.state === 'run' || l.free || (l.state === 'held' && l.by[0].team !== f.team)) {
      foe = d;
      near = l;
    }
  }
  if (near) return near.state === 'held' ? (foe < 8.5 ? { text: T.tackle, btn: 'A', hot: foe < 6 } : null) : near.state === 'run' ? { text: T.catch, btn: 'A' } : { text: T.loose };
  return null;
}

/** The treasure that matters most, the partner, and – with something in one's hands – the way home. */
export function marksFor(f: Folk, { sim, loots }: Scenery): Mark[] {
  const out: Mark[] = [];
  let best: Chest | null = null;
  let near = 1e6;
  for (const l of loots) {
    if (!l.out || l.by.includes(f) || l.state === 'box' || l.state === 'up') continue;
    const d = flat(l.pos, f.pos) - (l.kind === 'gold' ? 60 : 0);
    if (d < near) {
      near = d;
      best = l;
    }
  }
  const over = (p: THREE.Vector3, up: number) => p.clone().setY(p.y + up);
  if (best) out.push({ kind: 'gold', at: over(best.state === 'sky' ? best.aim : best.pos, 1), color: best.by[0] ? CONFIG.teams[best.by[0].team].color : '#ffcf3a' });
  const m = sim.mate(f);
  if (m && f.hold !== 'pair') out.push({ kind: 'mate', at: over(m.pos, 2), color: f.p.color });
  if (f.loot) out.push({ kind: 'home', at: over(sim.camps[f.team], 3), color: f.p.color });
  return out;
}
