import * as THREE from 'three';
import { ease } from '../../engine/util.ts';
import { type Shot, shot } from './camera.ts';
import { DECK } from './rink.ts';
import { RINK } from './sim.ts';
import { BENCH } from './stadium.ts';
import type { BallPose, CarPose, Frame } from './tape.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The camera moves of the finale (everything but the match camera itself,
//  which is in camera.ts). A ride is a function of 0–1 and the seconds.
// ─────────────────────────────────────────────────────────────────────────────

export type Ride = (k: number, t: number, out: Shot) => void;
/**
 * From the rink's own measures (y = how high over the ice) into the world. In
 * the third round somebody lifts one end of it: whoever films from close up
 * has to come along, or they end up underneath the ice.
 */
export type Place = (v: THREE.Vector3) => THREE.Vector3;
const { HL, HW } = RINK;
const lerp = THREE.MathUtils.lerp;
const clamp = THREE.MathUtils.clamp;
const v = new THREE.Vector3();

/** Over the forest and in over the stadium, with the city and the northern lights behind it. */
export const ARRIVAL: Shot[] = [
  shot(-86, 40, 104, -6, 16, -60, 38),
  shot(-52, 30, 78, -3, 11, -30, 38),
  shot(-14, 19, 55, 0, 8.5, -14, 38),
  shot(4, 13, 41, 0, 7, -14, 38),
];
/** Along the front row, close to all the faces, until there's somebody with a microphone. */
export const FRONT_ROW: Shot[] = [shot(-21, 7.4, -7.5, -17, 5.6, -20, 42), shot(-11.5, 6.2, -5.2, -8.4, 5.1, -19, 42), shot(-3.4, 5.2, -5.2, -0.4, 4.3, -14.6, 40), shot(-0.6, 4.9, -6.0, 0, 4.1, -14.6, 38)];
/** The old year is asleep on the centre spot. */
export const SLEEPER: Shot[] = [shot(-7, 5.4, 11, 0, 2.6, 0, 34), shot(-2.6, 3.4, 8.6, 0, 2.7, 0, 32)];
/** While everybody reads the card: round and round, slowly. */
export const carousel: Ride = (_k, t, o) => {
  const a = Math.sin(t * 0.16) * 0.5;
  o.pos.set(Math.sin(a) * 36, 12.5 + Math.sin(t * 0.23) * 1.5, Math.cos(a) * 36);
  o.look.set(Math.sin(a) * 3, 3.4, -4);
  o.fov = 38;
};

/** The ball leaves the stadium: the camera looks up after it. */
export function farewell(from: Shot, ball: THREE.Vector3): Ride {
  const [p, l, f] = [from.pos.clone(), from.look.clone(), from.fov];
  return (_k, t, o) => {
    const k = ease.inOutSine(clamp(t / 0.55, 0, 1));
    // (down to look up – but not down through the ice)
    o.pos.set(p.x * (1 - 0.12 * k), Math.max(Math.min(p.y, DECK + 2.4), p.y - 5 * k), p.z - 4 * k);
    o.look.copy(l).lerp(v.copy(ball), k);
    // (a little of the stand stays in the picture for as long as it can)
    o.look.y = Math.min(o.look.y, o.pos.y + 42);
    o.fov = lerp(f, 44, k);
  };
}
/** The last time the camera goes with it: up through the lamps and out over the roof, until there's nothing but the city and the sky. */
export function takeOff(from: Shot, ball: THREE.Vector3): Ride {
  const [p, l, f] = [from.pos.clone(), from.look.clone(), from.fov];
  return (_k, t, o) => {
    const up = ease.inOutCubic(clamp(t / 2.1, 0, 1));
    o.pos.set(p.x * (1 - up), lerp(p.y, 37 + t * 0.35, up), lerp(p.z, 46, up));
    o.look.copy(l).lerp(v.copy(ball), ease.inOutSine(clamp(t / 0.5, 0, 1)));
    // (in the end the roofs are at the bottom of the picture)
    o.look.y = Math.min(o.look.y, o.pos.y + lerp(230, 66, up));
    o.fov = lerp(f, 50, up);
  };
}

/** Where the camera stands when it's all about one of them (seen from there); this far out it can still choose its side. */
export const HERO = { x: 3, z: 8, room: 12.5 };
/** Whoever it was, right in front of the camera, with the stand behind. */
export function hero(pose: () => CarPose, tall: number, side: 1 | -1, place: Place): Ride {
  const at = new THREE.Vector3();
  let first = true;
  return (_k, t, o) => {
    const c = pose();
    // (it follows a car that's still sliding, a little late)
    v.set(clamp(c.x, -HL + 2.5, HL - 2.5), 0, clamp(c.z, -HW + 2, HW - 1));
    if (first) at.copy(v);
    first = false;
    at.lerp(v, 0.16);
    const d = 8.6 - 1.1 * ease.outCubic(Math.min(1, t / 1.6));
    place(o.pos.set(at.x + side * (3.4 - t * 0.9), 2.5 * tall, at.z + d));
    place(o.look.set(at.x, 2.35 * tall, at.z));
    o.fov = 36;
  };
}

export type Angle = 'goal' | 'chase' | 'side' | 'crane';
/** A replay, from an angle nobody could have paid for. `end` = which goal. */
export function angle(kind: Angle, f: Frame, end: number, n: number, place: Place): Ride {
  const ball = f.balls[n];
  const at = new THREE.Vector3(ball.x, 1.6, ball.z);
  const dir = new THREE.Vector3(end, 0, 0);
  let first = true;
  const follow = (b: BallPose, k: number) => {
    // when it's in, the camera stays where it was
    if (!b.on) return;
    v.set(clamp(b.x, -HL - 1.5, HL + 1.5), 1.5 + b.y * 0.6, b.z);
    at.lerp(v, first ? 1 : k);
    const s = Math.hypot(b.vx, b.vz);
    if (s > 4) dir.lerp(v.set(b.vx / s, 0, b.vz / s), first ? 1 : 0.07);
    first = false;
  };
  const film = (o: Shot, fov: number) => {
    place(o.pos);
    place(o.look);
    o.fov = fov;
  };
  // (all of them keep their distance: a ball that fills the whole picture is only a blot)
  if (kind === 'goal') {
    // a camera down in the net: here comes a very grumpy old man
    const s = ball.z > 0 ? -1 : 1;
    return (_k, t, o) => {
      follow(ball, 0.5);
      const near = ball.on ? Math.max(0, ball.x * end + ball.r * 2.6 - (HL + 1.9)) : 0;
      o.pos.set(end * (HL + 1.9 + near), 0.92 + t * 0.05 + near * 0.35, clamp(at.z * 0.3, -1.4, 1.4) + s * 0.55);
      o.look.set(lerp(end * (HL - 6), at.x, 0.55), 1.75, lerp(0, at.z, 0.8));
      film(o, 62);
    };
  }
  if (kind === 'chase')
    return (_k, _t, o) => {
      follow(ball, 0.45);
      o.pos.set(clamp(at.x - dir.x * 8.4, -HL + 1, HL - 1), 0, clamp(at.z - dir.z * 8.4 + 0.8, -HW + 0.8, HW + 1.5));
      // (no room behind it? Then up)
      o.pos.y = 3.3 + Math.max(0, 8.4 - Math.hypot(o.pos.x - at.x, o.pos.z - at.z)) * 0.95;
      o.look.set(at.x + dir.x * 4, 1.5, at.z + dir.z * 3);
      film(o, 46);
    };
  if (kind === 'crane')
    return (_k, t, o) => {
      follow(ball, 0.3);
      o.pos.set(end * (HL - 1.5) - end * t * 0.8, 11.5 - t * 0.7, 6.5);
      o.look.set(lerp(end * (HL - 5), at.x, 0.7), 0, at.z * 0.6);
      film(o, 44);
    };
  return (_k, _t, o) => {
    follow(ball, 0.3);
    // (right at the boards in front of him he steps back, and looks over them)
    const back = Math.max(0, at.z + 6.6 - (HW + 1.4));
    o.pos.set(clamp(at.x * 0.9 - dir.x * 2.5, -HL + 2, HL - 2), 1.9 + back * 0.45, HW + 1.4 + back);
    o.look.set(at.x, 1.6, at.z);
    film(o, clamp(30 + (at.z + HW) * 1.1, 30, 52));
  };
}

/** Both benches, with the cars in front of them; the lower half of the picture belongs to the cards. */
export const PIT: Shot = shot(0, 5, 13, 0, -1.9, -12, 42);
/** … where the cars stop: in front of their bench, the nose towards us. */
export const pit = (team: number, slot: number): [number, number] => [(team ? 1 : -1) * (BENCH.x - 1.9 + slot * 3.8), -7.4];

/** Somebody big behind each end, and whoever has the loudest voice. */
// (the sign with the name of the round lies across the lower half: whatever it's about has to be over it)
export const GIANTS: Shot[] = [shot(-6, 5.5, 13.5, -27, 3.2, -2, 40), shot(-1, 6.5, 15, -25, 3, -2, 42), shot(3, 6.5, 15, 25, 2.4, -2, 42), shot(7, 5.5, 13.5, 27, 2.6, -2, 40)];
/** The sky over the stadium. */
export const SKYWARDS: Shot[] = [shot(-3, 4, 20, 0, 5, -14, 42), shot(0, 3.4, 21, 0, 14.5, -18, 46), shot(0, 6, 24, 0, 9, -14, 44)];
/** Over the ice, low and fast. */
export const SWOOP: Shot[] = [shot(-24, 13, 26, 0, -1.5, -4, 42), shot(-6, 3.6, 13, 6, 0.4, -4, 46), shot(12, 4.4, 14, 0, 0.6, -8, 44), shot(9, 15, 31, 0, -1.5, -4, 38)];

/** The winners in the middle of it all. */
export const podiumRide: Ride = (_k, t, o) => {
  const a = -0.62 + t * 0.105;
  const r = lerp(9.5, 15.5, ease.inOutSine(clamp(t / 6, 0, 1)));
  o.pos.set(Math.sin(a) * r, DECK + lerp(2.6, 5.2, clamp(t / 7, 0, 1)), Math.cos(a) * r);
  o.look.set(0, DECK + lerp(1.9, 1.2, clamp(t / 7, 0, 1)), -1);
  o.fov = 40;
};
/** Four cars, one old year, and everybody holds A. */
export const lastShove: Ride = (_k, t, o) => {
  o.pos.set(-5.5 + t * 0.7, DECK + 4.6 - t * 0.25, 15.5 - t * 0.5);
  o.look.set(0, DECK + 1.7, 0);
  o.fov = 38;
};
/** The whole family, close; and then everything behind them as well: the stand, the big screen, the city and the fireworks. */
export const FAMILY: Shot[] = [shot(-6, 3.2, 14, 0, 2.7, 0, 42), shot(-1, 4.2, 18, 0, 4.4, -4, 44), shot(3, 6.4, 26, 0, 8.2, -14, 46)];
