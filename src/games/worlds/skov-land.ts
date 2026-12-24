import * as THREE from 'three';
import { hills } from './skov-snow.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The lie of the land in Skoven: rolling hills for a race or a treasure hunt,
//  and around a court a hilltop with a view: the ground falls away behind it
//  into a little valley with a pond and a cottage, and rises again on the other
//  side as a dark, wooded slope.
// ─────────────────────────────────────────────────────────────────────────────

const sm = THREE.MathUtils.smoothstep;

/** The hills (a landscape). */
export function landHeight(x: number, z: number): number {
  const n1 = Math.sin(x * 0.021 + 1.3) * Math.cos(z * 0.017 - 0.4);
  const n2 = Math.sin(x * 0.053 + z * 0.041) * 0.5 + Math.cos(x * 0.031 - z * 0.067) * 0.5;
  return n1 * 4 + n2 * 1.8;
}

/** The pond in the valley behind the court. */
export const POND = { x: -13.5, z: -37, rx: 11.5, rz: 8.2, y: -4.7 };

/** Where the ground around a court is trodden flat: at the campfire, the cottage and the oak. */
export const CAMP = { x: -19, z: -14, r: 6.2, y: 0 };
export const HOUSE = { x: 21, z: -31, r: 7, y: -2.6 };
export const TREE = { x: -31, z: -28, r: 6, y: -2.6 };
const FLAT = [CAMP, HOUSE, TREE];

/** How far a point is from the flat hilltop with the court (and the place where Børge sits). */
function off(x: number, z: number): number {
  const ax = Math.max(0, Math.abs(x) - 17);
  const az = Math.max(0, -10.5 - z, z - 24);
  const court = Math.hypot(ax, az);
  const seat = Math.hypot(Math.max(0, Math.abs(x) - 6), Math.max(0, -20 - z, z));
  return Math.min(court, seat);
}

/** The land around a court. */
export function stageGround(x: number, z: number, base: number): number {
  const d = off(x, z);
  if (d <= 0) return 0;
  const behind = sm(-z, -10, 14);
  let y = base * 0.55 * sm(d, 0, 26);
  y -= 5 * sm(d, 0, 13) * behind;
  // the wooded slope on the other side, and shoulders to the left and right
  y += 19 * sm(-z, 46, 118);
  y += 9 * sm(Math.abs(x), 30, 78) * (0.4 + 0.6 * behind);
  y += 3 * sm(z, 26, 60);
  for (const f of FLAT) y = THREE.MathUtils.lerp(f.y, y, sm(Math.hypot(x - f.x, z - f.z), f.r, f.r * 1.9));
  // the pond lies flat
  const p = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
  return THREE.MathUtils.lerp(POND.y - 0.12, y, sm(p, 0.92, 1.75));
}

/** What the wind and the shovels have left around a court: a bank along its edge, drifts further out. Nothing on the court itself. */
export function stageDrift(x: number, z: number): number {
  const out = Math.hypot(Math.max(0, Math.abs(x) - 13.6), Math.max(0, -7.9 - z, z - 9));
  // right in front of the court only a breath of a ripple: that's the caption's place, but nobody likes a bare floor
  if (out <= 0) return z > 7 ? 0.1 * hills(x * 0.5, z * 0.9 + 3) * sm(z, 7, 8.2) : 0;
  const p = Math.hypot((x - POND.x) / POND.rx, (z - POND.z) / POND.rz);
  // shovelled aside: a lumpy bank; Børge has sat down in the middle of it
  const seat = sm(Math.hypot(x / 7.6, (z + 14) / 8.5), 0.86, 1.12);
  const bank = Math.exp(-(((out - 1.75) / 0.95) ** 2)) * (0.42 + 0.5 * hills(x * 0.42 + 7, z * 0.42)) * seat * sm(9 - z, 0, 5);
  const wide = (hills(x * 0.16 + 2, z * 0.2 + 5) * 0.9 + hills(x * 0.43, z * 0.5) * 0.3) * sm(out, 1, 7);
  // press marks round Børge: the snow bulges out beside him
  const rim = Math.exp(-(((Math.hypot(x / 7.6, (z + 14) / 8.5) - 1.12) / 0.16) ** 2)) * 0.75 * sm(-z, 9, 12);
  let y = (bank + wide * (0.35 + 0.65 * seat) + rim) * sm(p, 0.95, 1.3);
  for (const f of FLAT) y *= 0.12 + 0.88 * sm(Math.hypot(x - f.x, z - f.z), f.r * 0.75, f.r * 1.25);
  return y;
}
