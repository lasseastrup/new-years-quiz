import * as THREE from 'three';
import type { BurstShape, FireSound } from '../fireworks.ts';
import { rand } from '../util.ts';
import { BEE, HOT, SPARK, SPARKLE, STROBE, type Ink, type Sheet, ink } from './sheet.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT A SHELL CAN TURN INTO. Most are named after what real ones are called:
//  a peony is a ball of stars, a chrysanthemum's stars leave tails, a willow
//  hangs down in gold, a crossette splits once more, and dragon's eggs crackle.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const TAU = PI * 2;
const GOLDEN = PI * (3 - Math.sqrt(5));

/** What rockets choose for themselves (the common ones more often). */
export const FAVOURITES: BurstShape[] = [
  'peony', 'peony', 'peony', 'chrys', 'chrys', 'ring', 'willow', 'crackle', 'palm', 'heart', 'brocade', 'strobe', 'dahlia', 'crossette', 'saturn', 'bees', 'horsetail', 'star',
];

const v = new THREE.Vector3();
const a1 = new THREE.Vector3();
const a2 = new THREE.Vector3();

/** Directions spread evenly over a ball, a little untidy. */
function ball(n: number, fn: (x: number, y: number, z: number, i: number) => void, mess = 0.05): void {
  const turn = rand(0, TAU);
  const tilt = rand(0, TAU);
  const c = Math.cos(tilt);
  const s = Math.sin(tilt);
  for (let i = 0; i < n; i++) {
    const y = 1 - (2 * (i + 0.5)) / n;
    const r = Math.sqrt(1 - y * y);
    const a = i * GOLDEN + turn;
    const x = Math.cos(a) * r;
    const z = Math.sin(a) * r;
    fn(x + rand(-mess, mess), y * c - z * s + rand(-mess, mess), y * s + z * c + rand(-mess, mess), i);
  }
}

/** Draws the burst. Returns what it sounds like afterwards. */
export function drawShape(s: Sheet, shape: BurstShape, k: number, colors: Ink[], right: THREE.Vector3, up: THREE.Vector3): FireSound | null {
  const speed = 26 * k;
  /** How big a star is. (A shell five times as big has more stars, and hardly bigger ones: that's how one sees that it's far away.) */
  const dot = k <= 1 ? k : Math.pow(k, 0.55);
  const many = (n: number, most = 1500) => Math.max(5, Math.round(Math.min(most, n * k) * s.plenty));
  /** A star's sparks: fewer on a small burst that's close by, where they'd only be a mess. */
  const sparks = (n: number) => Math.round(n * s.plenty * Math.min(1, 0.4 + k * 0.4));
  const col = (i: number) => colors[i % colors.length];
  const last = colors[colors.length - 1];
  /** Something flat, facing the viewer. */
  const flat = (x: number, y: number, fast = 1) => {
    v.copy(right).multiplyScalar(x).addScaledVector(up, y).multiplyScalar(speed * fast);
    s.star(v.x, v.y, v.z);
  };

  switch (shape) {
    case 'peony': {
      // every other one changes colour halfway
      const turns = Math.random() < 0.5;
      ball(many(400), (x, y, z, i) => {
        s.pen(rand(1.4, 2.2), rand(1.3, 2) * dot, 1.6, 1, HOT).color(turns ? col(0) : col(i), turns ? last : col(i));
        s.change = 0.5;
        const f = speed * rand(0.93, 1.05);
        s.star(x * f, y * f, z * f);
      });
      ball(many(110), (x, y, z) => {
        s.pen(rand(1.2, 1.8), rand(1.2, 1.7) * dot, 1.6, 1, HOT).color(last);
        const f = speed * 0.45;
        s.star(x * f, y * f, z * f);
      });
      return null;
    }
    case 'chrys': {
      ball(many(130, 330), (x, y, z, i) => {
        s.pen(rand(1.7, 2.3), rand(1.4, 1.9) * dot, 1.75, 0.9, HOT).color(col(i));
        const f = speed * rand(0.96, 1.08);
        s.star(x * f, y * f, z * f);
        s.trail(x * f, y * f, z * f, sparks(24), { life: 0.75, size: 0.75, until: 0.8, spread: 0.35 });
      }, 0.03);
      return null;
    }
    case 'willow': {
      const gold = ink('#ffcf6b');
      ball(many(100, 260), (x, y, z) => {
        s.pen(rand(3, 4.2), rand(1.1, 1.6) * dot, 1.8, 2).color(gold);
        const f = speed * rand(0.62, 0.98);
        s.star(x * f, y * f, z * f);
        s.trail(x * f, y * f, z * f, sparks(44), { life: 1.7, size: 0.8, sparkle: true, color: ink('#ffa83a'), until: 0.94, spread: 0.5, grav: 0.3 });
      });
      return 'sizzle';
    }
    case 'brocade': {
      const gold = ink('#ffd98a');
      ball(many(120, 300), (x, y, z) => {
        s.pen(rand(2.3, 3), rand(1.3, 1.8) * dot, 1.8, 1.2, HOT).color(gold);
        const f = speed * rand(0.98, 1.12);
        s.star(x * f, y * f, z * f);
        s.trail(x * f, y * f, z * f, sparks(36), { life: 1.25, size: 0.78, sparkle: true, color: ink('#ffb84a'), until: 0.92, spread: 0.45 });
      }, 0.04);
      return 'sizzle';
    }
    case 'horsetail': {
      const silver = Math.random() < 0.5;
      const n = many(80, 200);
      for (let i = 0; i < n; i++) {
        const a = rand(0, TAU);
        const r = Math.sqrt(Math.random()) * 0.62;
        s.pen(rand(3, 4), rand(1.1, 1.6) * dot, 1.25, 1.9).color(ink(silver ? '#e8f1ff' : '#ffd27a'));
        const vx = Math.cos(a) * r * speed;
        const vy = rand(0.45, 0.75) * speed;
        const vz = Math.sin(a) * r * speed;
        s.star(vx, vy, vz);
        s.trail(vx, vy, vz, sparks(44), { life: 1.5, size: 0.8, sparkle: true, color: ink(silver ? '#b9cdff' : '#ffa83a'), until: 0.95, spread: 0.45 });
      }
      return 'sizzle';
    }
    case 'palm': {
      const arms = 9;
      const turn = rand(0, TAU);
      for (let i = 0; i < arms; i++) {
        const a = (i / arms) * TAU + turn;
        v.set(Math.cos(a), i % 2 ? 0.95 : 0.5, Math.sin(a) * 0.9).normalize().multiplyScalar(speed * (i % 2 ? 0.92 : 1.05));
        for (let j = 0; j < 4; j++) {
          const m = 0.045 * speed;
          a1.set(v.x + rand(-m, m), v.y + rand(-m, m), v.z + rand(-m, m));
          s.pen(rand(1.9, 2.5), rand(1.9, 2.5) * dot, 1.5, 1.5, HOT).color(col(i));
          s.star(a1.x, a1.y, a1.z);
          s.trail(a1.x, a1.y, a1.z, sparks(60), { life: 1.15, size: 0.8, sparkle: j % 2 === 0, color: ink(j % 2 ? '#ffb347' : '#ffe2a0'), until: 0.92, spread: 0.7 * Math.min(1.6, k) });
        }
      }
      return null;
    }
    case 'crackle': {
      // dragon's eggs: every star ends as a handful of tiny bangs
      ball(many(260), (x, y, z, i) => {
        s.pen(rand(1, 1.7), rand(1.2, 1.7) * dot, 1.7, 0.8, HOT).color(col(i));
        const f = speed * rand(0.7, 1.05);
        s.star(x * f, y * f, z * f);
        const t = s.life * rand(0.9, 1.1);
        const p = s.where(x * f, y * f, z * f, t);
        const born = s.delay + t;
        for (let j = 0; j < 4; j++) {
          s.pen(rand(0.14, 0.3), rand(1.5, 2.3) * dot, 5, 0.3, 0).color(ink(j % 2 ? '#fff4cf' : '#ffffff'));
          s.delay = born + rand(0, 0.45);
          const e = 5 * k;
          s.star(rand(-e, e), rand(-e, e), rand(-e, e), p[0], p[1], p[2]);
        }
      });
      return 'crackle';
    }
    case 'strobe': {
      ball(many(200, 600), (x, y, z, i) => {
        s.pen(rand(2.6, 3.9), rand(1.9, 2.7) * dot, 1.5, 0.5, STROBE).color(i % 3 ? ink('#f4f8ff') : col(i));
        const f = speed * Math.cbrt(Math.random()) * 1.02;
        s.star(x * f, y * f, z * f);
      });
      return 'sizzle';
    }
    case 'dahlia': {
      ball(Math.round(44 * Math.min(1.6, 0.6 + k * 0.4)), (x, y, z, i) => {
        s.pen(rand(1.9, 2.5), rand(3, 3.8) * dot, 1.5, 0.9, HOT).color(col(i), last);
        s.change = 0.55;
        const f = speed * rand(0.95, 1.05);
        s.star(x * f, y * f, z * f);
        s.trail(x * f, y * f, z * f, sparks(26), { life: 0.55, size: 0.5, until: 0.7 });
      }, 0.02);
      return null;
    }
    case 'crossette': {
      ball(26, (x, y, z, i) => {
        const split = rand(0.62, 0.74);
        s.pen(split, 2.3 * dot, 1.3, 0.7).color(ink('#ffe9b8'));
        const f = speed * 0.92;
        s.star(x * f, y * f, z * f);
        s.trail(x * f, y * f, z * f, sparks(30), { life: 0.7, size: 0.62, until: 1, color: ink('#ffc35a') });
        const p = s.where(x * f, y * f, z * f, split);
        // four new ones in a cross, at right angles to the way it was going
        v.set(x, y, z).normalize();
        a1.set(0, 1, 0.001).cross(v).normalize();
        a2.copy(v).cross(a1);
        for (let j = 0; j < 4; j++) {
          const a = (j / 4) * TAU + PI / 4;
          const g = speed * 0.55;
          const vx = (a1.x * Math.cos(a) + a2.x * Math.sin(a)) * g + x * f * 0.2;
          const vy = (a1.y * Math.cos(a) + a2.y * Math.sin(a)) * g + y * f * 0.2;
          const vz = (a1.z * Math.cos(a) + a2.z * Math.sin(a)) * g + z * f * 0.2;
          s.pen(rand(1, 1.4), 2 * dot, 1.9, 0.9, HOT).color(col(i));
          s.delay = split;
          s.star(vx, vy, vz, p[0], p[1], p[2]);
          // (its sparks start where the split was)
          for (let q = 0; q < sparks(16); q++) {
            const t = rand(0.02, 0.75);
            const w = s.where(vx, vy, vz, t);
            const keep = [s.life, s.size, s.drag, s.grav] as const;
            s.pen(rand(0.35, 0.75), 1.35 * dot, 1.4, 0.25, SPARK).color(col(i));
            s.delay = split + t;
            s.star(rand(-0.4, 0.4), rand(-0.4, 0.4), rand(-0.4, 0.4), p[0] + w[0], p[1] + w[1], p[2] + w[2]);
            s.pen(keep[0], keep[1], keep[2], keep[3], HOT).color(col(i));
            s.delay = split;
          }
        }
      }, 0.02);
      return 'crackle';
    }
    case 'saturn': {
      ball(many(230), (x, y, z) => {
        s.pen(rand(1.5, 2.2), rand(1.3, 1.9) * dot, 1.6, 0.8, HOT).color(col(0));
        const f = speed * 0.6;
        s.star(x * f, y * f, z * f);
      });
      // the ring leans towards us
      const lean = rand(0.3, 0.6) * (Math.random() < 0.5 ? -1 : 1);
      const n = many(170);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        s.pen(rand(1.8, 2.4), rand(1.3, 1.8) * dot, 1.6, 0.8, HOT).color(last);
        const x = Math.cos(a);
        const y = Math.sin(a) * 0.3;
        v.copy(right).multiplyScalar(x * Math.cos(lean) - y * Math.sin(lean)).addScaledVector(up, x * Math.sin(lean) + y * Math.cos(lean));
        v.multiplyScalar(speed * rand(1.12, 1.2));
        s.star(v.x, v.y, v.z);
      }
      return null;
    }
    case 'spiral': {
      const n = many(420);
      const arms = 3;
      for (let i = 0; i < n; i++) {
        const r = Math.pow((i + 0.5) / n, 0.7);
        const a = (i % arms) * (TAU / arms) + r * 4.4;
        s.pen(rand(1.6, 2.3), rand(1.2, 1.8) * dot, 1.6, 0.35, SPARKLE).color(col(i % arms));
        s.delay = r * 0.35;
        flat(Math.cos(a) * r, Math.sin(a) * r, 1.12);
      }
      return null;
    }
    case 'bees': {
      ball(many(95, 240), (x, y, z, i) => {
        s.pen(rand(2.2, 3.4), rand(1.3, 1.9) * dot, 1.8, 0.12, BEE | SPARKLE).color(col(i));
        const f = speed * rand(0.4, 1);
        s.star(x * f, y * f, z * f);
      });
      return 'sizzle';
    }
    case 'ring': {
      const n = many(360);
      for (let i = 0; i < n; i++) {
        const a = (i / n) * TAU;
        s.pen(rand(1.4, 2.2), rand(1.3, 2) * dot, 1.6, 0.8, HOT).color(col(i));
        flat(Math.cos(a), Math.sin(a), rand(0.95, 1.05));
      }
      return null;
    }
    case 'heart': {
      const n = many(420);
      for (let i = 0; i < n; i++) {
        const t = (i / n) * TAU;
        const x = Math.sin(t) ** 3;
        const y = (13 * Math.cos(t) - 5 * Math.cos(2 * t) - 2 * Math.cos(3 * t) - Math.cos(4 * t)) / 16;
        // (every fourth one lies inside, so it's a full heart)
        const r = i % 4 === 3 ? rand(0.25, 0.9) : rand(0.98, 1.02);
        s.pen(rand(1.6, 2.4), rand(1.3, 2) * dot, 1.6, 0.3, HOT).color(col(i));
        flat(x * r, y * r, 1.1);
      }
      return null;
    }
    case 'star': {
      const n = many(380);
      for (let i = 0; i < n; i++) {
        const t = (i / n) * 10;
        const j = Math.floor(t);
        const f = t - j;
        const at = (q: number): [number, number] => {
          const a = (q / 10) * TAU;
          const r = q % 2 ? 0.45 : 1;
          return [Math.sin(a) * r, Math.cos(a) * r];
        };
        const [x0, y0] = at(j);
        const [x1, y1] = at(j + 1);
        s.pen(rand(1.6, 2.4), rand(1.3, 2) * dot, 1.6, 0.3, HOT).color(col(i));
        flat(x0 + (x1 - x0) * f, y0 + (y1 - y0) * f, 1.12);
      }
      return null;
    }
    case 'snowflake': {
      const n = many(46, 90);
      for (let arm = 0; arm < 6; arm++) {
        const a = (arm / 6) * TAU + PI / 6;
        const ax = Math.cos(a);
        const ay = Math.sin(a);
        const put = (x: number, y: number, c: Ink) => {
          s.pen(rand(2, 2.7), rand(1.3, 1.8) * dot, 1.6, 0.22, SPARKLE).color(c);
          flat(x, y, 1.15);
        };
        for (let i = 0; i < n; i++) put(ax * ((i + 0.5) / n), ay * ((i + 0.5) / n), i % 3 ? ink('#e9f5ff') : col(i));
        for (const [r, len] of [[0.42, 0.24], [0.68, 0.3]]) {
          for (const side of [-1, 1]) {
            const b = a + (side * PI) / 3;
            for (let i = 0; i < n * 0.35; i++) {
              const q = (i / (n * 0.35)) * len;
              put(ax * r + Math.cos(b) * q, ay * r + Math.sin(b) * q, i % 2 ? ink('#e9f5ff') : col(i));
            }
          }
        }
      }
      return null;
    }
    case 'smiley': {
      const n = many(420);
      for (let i = 0; i < n; i++) {
        const part = i % 10;
        s.pen(rand(1.6, 2.4), rand(1.3, 2) * dot, 1.6, 0.25, HOT).color(col(i));
        if (part < 6) {
          const a = rand(0, TAU);
          flat(Math.cos(a), Math.sin(a));
        } else if (part < 8) {
          const a = rand(PI * 1.15, PI * 1.85);
          flat(Math.cos(a) * 0.6, Math.sin(a) * 0.6);
        } else {
          const r = Math.sqrt(Math.random()) * 0.09;
          const a = rand(0, TAU);
          flat((part === 8 ? -0.33 : 0.33) + Math.cos(a) * r, 0.3 + Math.sin(a) * r * 1.4);
        }
      }
      return null;
    }
    case 'flag': {
      // Dannebrog: red field with a white cross
      const n = many(620);
      for (let i = 0; i < n; i++) {
        const x = rand(-1.3, 1.3);
        const y = rand(-0.95, 0.95);
        const white = Math.abs(x + 0.35) < 0.15 || Math.abs(y) < 0.15;
        s.pen(rand(2.2, 2.9), rand(1.3, 1.9) * dot, 1.6, 0.2).color(ink(white ? '#ffffff' : '#ff1f3d'));
        flat(x, y, 0.85);
      }
      return null;
    }
  }
}
