import * as THREE from 'three';
import { lerp } from '../../engine/util.ts';

/**
 * A flight over the fair from `a` to `b`. Straight ahead isn't always a good
 * idea: the houses are in the way of what's outside the square, and the signs on
 * top of the attractions in the way of what's behind them. Then it goes over all
 * of it, past the point that comes back. (null = there's nothing in the way.)
 */
export function over(a: THREE.Vector3, b: THREE.Vector3): THREE.Vector3 | null {
  const outside = (p: THREE.Vector3) => Math.hypot(p.x, p.z - 5) > 40;
  // (the attractions stand at z = 0)
  const k = a.z / (a.z - b.z);
  const through = k > 0 && k < 1 && Math.abs(lerp(a.x, b.x, k)) < 13;
  if (!through && !outside(a) && !outside(b)) return null;
  const mid = a.clone().lerp(b, 0.52);
  // (the lightning over Lynduellen reaches 14.6, and from close by there's only a little way to climb)
  mid.y = Math.max(mid.y, 32);
  return mid;
}
