import * as THREE from 'three';
import { snowMaterial } from '../../engine/gfx/materials.ts';
import { quality } from '../../engine/gfx/quality.ts';
import { hillHeight } from '../../engine/world.ts';
import { ball, cyl, ring, turned } from '../../figures/shapes.ts';
import { Toy } from '../../games/big/race-toy.ts';
import { Rng, canvasTex } from '../../games/kit.ts';
import { spruce } from '../../games/worlds/skov-trees.ts';
import { CLOCK_AT } from '../../spectacle/landmarks.ts';
import { ROCKET_AT } from '../../spectacle/rocket.ts';
import { WHEEL_AT } from '../../spectacle/wheel.ts';
import { FRONTS, onFront, SILL, type Town } from './square.ts';
import { FairPaint } from './stuff.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE REST OF THE TOWN. The camera flies over the roofs every time the KAOS
//  package puts something up out there – and then there has to be something out
//  there: streets in rings round the square, seven hundred snowed-up houses
//  with a party behind the windows, lamps, chimneys, two trams, a church with
//  stairs round its spire, a round tower and a mill. Open squares are kept
//  free for the wheel, the clock tower and the rocket, and so is the view of
//  them. All the houses are two drawings; nothing here has a lamp of its own.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const TAU = PI * 2;
const [S, C] = [Math.sin, Math.cos];
/** The middle of all the rings: the fair. */
const MID = 5;
/** The first street lies here, and there's this far to the next one. */
const FIRST = 71;
const GAP = 28;
const LAST = 330;
/** From the middle of a street to the houses. */
const KERB = 4.4;

/** The open squares: where they are, how big, and where one looks at them from. */
const SQUARES = [
  { x: ROCKET_AT.x, z: ROCKET_AT.z, r: 28, from: [0, -30] },
  { x: CLOCK_AT.x, z: CLOCK_AT.z, r: 22, from: [CLOCK_AT.x + 31, CLOCK_AT.z + 61] },
  { x: WHEEL_AT.x, z: WHEEL_AT.z, r: 30, from: [WHEEL_AT.x - 31, WHEEL_AT.z + 44] },
] as const;
/** Parks with trees in them. */
const PARKS = [
  { x: 30, z: -148, r: 17 },
  { x: -104, z: -34, r: 18 },
  { x: -66, z: -168, r: 19 },
  { x: 132, z: -62, r: 20 },
  { x: 96, z: -196, r: 18 },
] as const;
/** The three one can see from far away. */
const CHURCH = { x: -139, z: -186, r: 19 } as const;
const TOWER = { x: 62, z: -188, r: 12 } as const;
const MILL = { x: 186, z: -166, r: 16 } as const;

/** Must there be nothing here (`q` = how much room it takes itself)? */
function open(x: number, z: number, q: number): boolean {
  for (const s of SQUARES) {
    if (Math.hypot(x - s.x, z - s.z) < s.r + q) return true;
    // the way one looks at it
    const [fx, fz] = s.from;
    const [dx, dz] = [s.x - fx, s.z - fz];
    const t = ((x - fx) * dx + (z - fz) * dz) / (dx * dx + dz * dz);
    if (t > -0.12 && t < 1 && Math.hypot(x - fx - dx * t, z - fz - dz * t) < 7 + (s.r * 0.86 - 7) * Math.max(0, t) + q) return true;
  }
  for (const p of [...PARKS, CHURCH, TOWER, MILL]) if (Math.hypot(x - p.x, z - p.z) < p.r + q) return true;
  return false;
}

/** Triangles for two drawings: walls (cut out of the picture of fronts) and roofs (painted corner by corner). */
class Houses {
  readonly wall = { pos: [] as number[], nor: [] as number[], uv: [] as number[] };
  readonly roof = { pos: [] as number[], nor: [] as number[], col: [] as number[] };
  /** Where smoke comes out. */
  readonly chimneys: THREE.Vector3[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly v = Array.from({ length: 4 }, () => new THREE.Vector3());
  private readonly n = new THREE.Vector3();
  private readonly n2 = new THREE.Vector3();
  private static readonly UP = new THREE.Vector3(0, 1, 0);

  /** Four corners, counter-clockwise from the outside. With `uv` it's a piece of wall, with `c` a piece of roof. */
  private quad(p: readonly (readonly [number, number, number])[], uv: readonly (readonly [number, number])[] | null, c?: THREE.Color): void {
    const { v, n, n2 } = this;
    p.forEach((a, i) => v[i].set(a[0], a[1], a[2]).applyMatrix4(this.m));
    n.subVectors(v[1], v[0]).cross(n2.subVectors(v[2], v[0])).normalize();
    const to = uv ? this.wall : this.roof;
    for (const i of p.length === 4 ? [0, 1, 2, 0, 2, 3] : [0, 1, 2]) {
      to.pos.push(v[i].x, v[i].y, v[i].z);
      to.nor.push(n.x, n.y, n.z);
      if (uv) this.wall.uv.push(uv[i][0], uv[i][1]);
      else this.roof.col.push(c!.r, c!.g, c!.b);
    }
  }

  /** One house. `yaw`: which way the front looks (0 = +z). `flat`: the ridge runs along the street. */
  add(x: number, y: number, z: number, yaw: number, wide: number, deep: number, high: number, peak: number, flat: boolean, kind: number, rng: Rng): void {
    this.m.compose(new THREE.Vector3(x, y, z), this.q.setFromAxisAngle(Houses.UP, yaw), new THREE.Vector3(1, 1, 1));
    const [W, D] = [wide / 2, deep / 2];
    const wall = (a: [number, number], b: [number, number], len: number, of: number) => {
      const u = Math.min(len, FRONTS.w - 0.1) / 2;
      this.quad([[a[0], 0, a[1]], [b[0], 0, b[1]], [b[0], high, b[1]], [a[0], high, a[1]]], [onFront(of, -u, 0.02), onFront(of, u, 0.02), onFront(of, u, high), onFront(of, -u, high)]);
    };
    wall([-W, D], [W, D], wide, kind);
    wall([W, -D], [-W, -D], wide, (kind + 5) % FRONTS.n);
    wall([W, D], [W, -D], deep, kind);
    wall([-W, -D], [-W, D], deep, kind);
    const snow = new THREE.Color('#b9c8ee').multiplyScalar(rng.range(0.74, 0.94));
    const under = new THREE.Color('#5a4a6a').multiplyScalar(rng.range(0.7, 1));
    // the roof: two slopes with snow on, and the edge of it
    const over = 0.34;
    const [half, long] = flat ? [D, W] : [W, D];
    const at = (a: number, h: number, l: number): [number, number, number] => (flat ? [l, h, a] : [a, h, l]);
    const slope = peak / half;
    const low = high - over * slope;
    for (const s of [-1, 1]) {
      const e = s * (half + over);
      const L = long + (flat ? 0 : over);
      const a: [number, number, number][] = [at(e, low + 0.34, -L), at(e, low + 0.34, L), at(0, high + peak + 0.34, L), at(0, high + peak + 0.34, -L)];
      // (which way round it is depends on the side, and on which way the ridge runs)
      const turn = s > 0 !== flat;
      this.quad(turn ? [a[1], a[0], a[3], a[2]] : a, null, snow);
      const b: [number, number, number][] = [at(e, low, -L), at(e, low, L), at(e, low + 0.34, L), at(e, low + 0.34, -L)];
      this.quad(turn ? [b[1], b[0], b[3], b[2]] : b, null, snow);
      if (flat) continue;
      // the thickness of the snow, seen from the street
      for (const l of [-L, L]) {
        const f: [number, number, number][] = [at(e, low, l), at(0, high + peak, l), at(0, high + peak + 0.34, l), at(e, low + 0.34, l)];
        this.quad(s > 0 === l > 0 ? [f[1], f[0], f[3], f[2]] : f, null, l > 0 ? snow : under);
      }
    }
    // the wall under it
    const mid = onFront(kind, 0, SILL - 0.27);
    const g: [number, number, number][] = [at(-half, high, long), at(half, high, long), at(0, high + peak, long)];
    const h: [number, number, number][] = [at(half, high, -long), at(-half, high, -long), at(0, high + peak, -long)];
    this.quad(flat ? [g[1], g[0], g[2]] : g, [mid, mid, mid]);
    this.quad(flat ? [h[1], h[0], h[2]] : h, [mid, mid, mid]);
    // a chimney or two
    for (let i = rng.next() < 0.35 ? 2 : 1; i > 0; i--) {
      const [a, l] = [half * rng.range(-0.42, 0.42), long * rng.range(-0.75, 0.75)];
      const foot = high + peak * (1 - Math.abs(a) / half) - 0.4;
      const top = high + peak + rng.range(0.7, 1.5);
      const brick = new THREE.Color('#b86a52').multiplyScalar(rng.range(0.75, 1.1));
      const w = 0.42;
      const [cx, , cz] = at(a, 0, l);
      const box = (y0: number, y1: number, r: number, c: THREE.Color) => {
        for (const [ax, az, bx, bz] of [[-r, r, r, r], [r, r, r, -r], [r, -r, -r, -r], [-r, -r, -r, r]]) this.quad([[cx + ax, y0, cz + az], [cx + bx, y0, cz + bz], [cx + bx, y1, cz + bz], [cx + ax, y1, cz + az]], null, c);
        this.quad([[cx - r, y1, cz + r], [cx + r, y1, cz + r], [cx + r, y1, cz - r], [cx - r, y1, cz - r]], null, c);
      };
      box(foot, top, w, brick);
      box(top, top + 0.22, w + 0.08, snow);
      if (i === 1) this.chimneys.push(new THREE.Vector3(cx, top + 0.3, cz).applyMatrix4(this.m));
    }
    // windows in the roof
    if (flat) for (const s of rng.next() < 0.55 ? [-1, 1] : [0]) {
      const [dx, dw, dh] = [s * W * 0.5, 0.72, 1.35];
      const y0 = high + peak * 0.16;
      const z1 = D * 0.84;
      const z0 = D * (1 - 0.16 - (dh / peak));
      const p0 = SILL + 2.5;
      const cx2 = ((rng.int(0, 2) + 0.5) / 3 - 0.5) * FRONTS.w;
      const light: [number, number][] = [onFront(kind, cx2 - 0.55, p0 + 0.1), onFront(kind, cx2 + 0.55, p0 + 0.1), onFront(kind, cx2 + 0.55, p0 + 1.4), onFront(kind, cx2 - 0.55, p0 + 1.4)];
      this.quad([[dx - dw, y0, z1], [dx + dw, y0, z1], [dx + dw, y0 + dh, z1], [dx - dw, y0 + dh, z1]], light);
      this.quad([[dx + dw, y0, z1], [dx + dw, y0 + dh, z0], [dx + dw, y0 + dh, z1]], [mid, mid, mid]);
      this.quad([[dx - dw, y0, z1], [dx - dw, y0 + dh, z1], [dx - dw, y0 + dh, z0]], [mid, mid, mid]);
      this.quad([[dx - dw - 0.12, y0 + dh, z1 + 0.16], [dx + dw + 0.12, y0 + dh, z1 + 0.16], [dx + dw + 0.12, y0 + dh + 0.24, z1 + 0.16], [dx - dw - 0.12, y0 + dh + 0.24, z1 + 0.16]], null, snow);
      this.quad([[dx - dw - 0.12, y0 + dh + 0.24, z1 + 0.16], [dx + dw + 0.12, y0 + dh + 0.24, z1 + 0.16], [dx + dw + 0.12, y0 + dh + 0.24, z0 - 0.4], [dx - dw - 0.12, y0 + dh + 0.24, z0 - 0.4]], null, snow);
    }
  }

  walls(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.wall.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.wall.nor, 3));
    g.setAttribute('uv', new THREE.Float32BufferAttribute(this.wall.uv, 2));
    return g;
  }
  roofs(): THREE.BufferGeometry {
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(this.roof.pos, 3));
    g.setAttribute('normal', new THREE.Float32BufferAttribute(this.roof.nor, 3));
    g.setAttribute('color', new THREE.Float32BufferAttribute(this.roof.col, 3));
    return g;
  }
}

/** The part of the ground the town lies on: x from −W to W, z from Z0 to Z1. */
const LAND = { w: 340, z0: -335, z1: 75 } as const;

export class Beyond {
  readonly root = new THREE.Group();
  private readonly paint = new FairPaint();
  private readonly roofs = snowMaterial({ color: '#ffffff', sparkle: 0.7, drift: 0.8 });
  private readonly u = { uTime: { value: 0 }, uPx: { value: 1080 }, uOn: { value: 1 } };
  private readonly trams: { car: THREE.Mesh; r: number; from: number; to: number; a: number; speed: number }[] = [];
  private readonly sails = new THREE.Group();
  private readonly glow: THREE.MeshBasicMaterial;
  private t = 0;

  /**
   * `first`: where the first street lies (the houses round the square have to have room inside it).
   * `posts`: lamps on the square itself, and `paths`: where people walk there.
   */
  constructor(town: Town, { first = FIRST, posts = [], paths }: { first?: number; posts?: readonly THREE.Vector3[]; paths?: (g: CanvasRenderingContext2D) => void } = {}) {
    /** (Nothing of this inside the ring of houses round the square.) */
    const clear = first - 9;
    this.root.name = 'beyond';
    this.roofs.vertexColors = true;
    const rng = new Rng(1649);
    const h = new Houses();
    const lamps: THREE.Vector3[] = [];
    const taken: [number, number][] = [];
    let last = 0;
    const house = (x: number, z: number, yaw: number, wide: number, deep: number, tall = 0) => {
      let kind = rng.int(0, FRONTS.n - 1);
      if (kind === last) kind = (kind + 3) % FRONTS.n;
      last = kind;
      const high = tall || rng.pick([5.7, 8.2, 8.2, 10.7]);
      const flat = rng.next() < 0.6;
      const y = Math.min(hillHeight(x + 4, z), hillHeight(x - 4, z), hillHeight(x, z + 4), hillHeight(x, z - 4)) - 0.35;
      h.add(x, y, z, yaw, wide, deep, high, flat ? rng.range(3, 3.8) : wide * rng.range(0.5, 0.64), flat, kind, rng);
      taken.push([x, z]);
    };

    // round every open square: houses that look at it
    for (const s of SQUARES) {
      const R = s.r + 5;
      for (let a = 0; a < TAU - 0.12; ) {
        const wide = rng.range(6.4, 8.2);
        const half = Math.atan(wide / 2 / (R - 4));
        const m = a + half;
        a += half * 2 + (rng.next() < 0.16 ? 0.16 : 0.006);
        const [x, z] = [s.x + S(m) * R, s.z + C(m) * R];
        if (Math.hypot(x, z - MID) < clear) continue;
        // (its own square is only just in front of it)
        if (SQUARES.some((o) => o !== s && Math.hypot(x - o.x, z - o.z) < o.r + 5) || [CHURCH, TOWER, MILL, ...PARKS].some((o) => Math.hypot(x - o.x, z - o.z) < o.r + 4)) continue;
        if (SQUARES.some((o) => { const [fx, fz] = o.from; const [dx, dz] = [o.x - fx, o.z - fz]; const t = ((x - fx) * dx + (z - fz) * dz) / (dx * dx + dz * dz); return t > -0.12 && t < 0.92 && Math.hypot(x - fx - dx * t, z - fz - dz * t) < 11 + (o.r * 0.86 - 7) * Math.max(0, t); })) continue;
        house(x, z, m + PI, wide, 7.6, rng.pick([8.2, 10.7, 10.7]));
      }
    }
    const round = taken.length;

    // the streets: one ring after the other
    const streets: { r: number; far: number; cross: number[] }[] = [];
    for (let r = first; r < LAST; r += GAP) {
      const far = Math.min(1.78, 1.86 - (r - first) * 0.0022);
      const n = Math.round((far * 2 * r) / 50);
      const cross = Array.from({ length: n + 1 }, (_, i) => -far + ((i + (i && i < n ? rng.range(-0.14, 0.14) : 0)) / n) * far * 2);
      streets.push({ r, far, cross });
      for (const [front, dir] of [[r - KERB, 1], [r + KERB, -1]] as const) for (let b = 0; b < n; b++) {
        let a = cross[b] + 3.6 / r;
        const end = cross[b + 1] - 3.6 / r;
        while (a < end) {
          const wide = rng.range(6.2, 8.4);
          const deep = rng.range(6.8, 8.6);
          const at = front - (dir * deep) / 2;
          const half = Math.atan(wide / 2 / (dir > 0 ? front : at));
          const m = a + half;
          a += half * 2 + (rng.next() < 0.07 ? 5 / r : 0.02 / r);
          if (m + half > end + 1 / r) break;
          const [x, z] = [S(m) * at, MID - C(m) * at];
          if (open(x, z, 4.4)) continue;
          let near = false;
          for (let i = 0; i < round && !near; i++) near = Math.hypot(x - taken[i][0], z - taken[i][1]) < 8.2;
          if (near) continue;
          house(x, z, dir > 0 ? PI - m : -m, wide, deep);
        }
      }
      for (let a = -far, i = 0; a < far; a += 13 / r, i++) {
        const q = r + (i % 2 ? 3 : -3);
        const [x, z] = [S(a) * q, MID - C(a) * q];
        if (!open(x, z, -4)) lamps.push(new THREE.Vector3(x, hillHeight(x, z) + 3.9, z));
      }
    }
    for (const s of SQUARES) for (let i = 0; i < 14; i++) {
      const a = (i / 14) * TAU;
      const [x, z] = [s.x + S(a) * (s.r - 0.6), s.z + C(a) * (s.r - 0.6)];
      if (Math.hypot(x, z - MID) > clear - 4) lamps.push(new THREE.Vector3(x, hillHeight(x, z) + 3.9, z));
    }
    lamps.push(...posts);
    const walls = new THREE.Mesh(h.walls(), town.mat);
    walls.name = 'far walls';
    const roofs = new THREE.Mesh(h.roofs(), this.roofs);
    roofs.name = 'far roofs';

    // the ground: trodden snow in the streets, and the light the lamps throw on it
    const px = 2048 / (LAND.w * 2);
    const tex = canvasTex(2048, Math.round((LAND.z1 - LAND.z0) * px), (g) => {
      g.scale(px, px);
      g.translate(LAND.w, -LAND.z0);
      g.lineCap = 'round';
      const lane = (wide: number, css: string) => {
        g.lineWidth = wide;
        g.strokeStyle = css;
        for (const s of streets) {
          g.beginPath();
          g.arc(0, MID, s.r, -PI / 2 - s.far, -PI / 2 + s.far);
          g.stroke();
          for (const a of s.cross) {
            g.beginPath();
            g.moveTo(S(a) * (s.r - 13), MID - C(a) * (s.r - 13));
            g.lineTo(S(a) * (s.r + 15), MID - C(a) * (s.r + 15));
            g.stroke();
          }
        }
      };
      // (several times on top of each other: then it has a soft edge)
      for (const w of [10.4, 9.2, 8, 6.6, 5]) lane(w, 'rgba(64,53,78,.2)');
      // (the streets end where a square begins)
      const spot = (o: { x: number; z: number; r: number }, css: string) => {
        const c = g.createRadialGradient(o.x, o.z, o.r * 0.8, o.x, o.z, o.r + 2.5);
        c.addColorStop(0, css);
        c.addColorStop(1, css.replace(/[\d.]+\)$/, '0)'));
        g.fillStyle = c;
        g.fillRect(o.x - o.r - 3, o.z - o.r - 3, o.r * 2 + 6, o.r * 2 + 6);
      };
      g.globalCompositeOperation = 'destination-out';
      for (const o of [...SQUARES, ...PARKS, CHURCH, TOWER, MILL]) spot(o, 'rgba(0,0,0,1)');
      g.globalCompositeOperation = 'source-over';
      for (const o of SQUARES) spot(o, 'rgba(104,92,128,.34)');
      paths?.(g);
      for (const p of PARKS) {
        g.strokeStyle = 'rgba(80,66,84,.6)';
        g.lineWidth = 2.6;
        for (let k = 0; k < 3; k++) {
          g.beginPath();
          g.moveTo(p.x + S(k * 2.1) * p.r, p.z + C(k * 2.1) * p.r);
          g.quadraticCurveTo(p.x, p.z, p.x + S(k * 2.1 + 2.4) * p.r, p.z + C(k * 2.1 + 2.4) * p.r);
          g.stroke();
        }
      }
      g.globalCompositeOperation = 'lighter';
      for (const l of lamps) {
        const c = g.createRadialGradient(l.x, l.z, 0.4, l.x, l.z, 8.5);
        c.addColorStop(0, 'rgba(255,178,92,.62)');
        c.addColorStop(0.4, 'rgba(255,146,66,.3)');
        c.addColorStop(1, 'rgba(255,130,60,0)');
        g.fillStyle = c;
        g.fillRect(l.x - 9, l.z - 9, 18, 18);
      }
    });
    tex.anisotropy = 8;
    this.glow = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    const land = new THREE.PlaneGeometry(LAND.w * 2, LAND.z1 - LAND.z0, 90, 56).rotateX(-PI / 2).translate(0, 0, (LAND.z0 + LAND.z1) / 2);
    const p = land.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const [x, z] = [p.getX(i), p.getZ(i)];
      p.setY(i, hillHeight(x, z) + 0.06 + Math.hypot(x, z) * 0.0016);
    }
    const ground = new THREE.Mesh(land, this.glow);
    ground.name = 'streets';
    ground.renderOrder = -1;

    this.root.add(walls, roofs, ground, this.trees(rng, clear - 2), this.lamps(lamps), this.smoke(h.chimneys.filter(() => rng.next() < 0.13), rng), this.marks());
    // (they only run where the street isn't interrupted by a square or a park)
    for (const [n, from, to, a, speed] of [[1, 0.33, 1.4, 0.42, 5], [3, -1.4, 0.05, -0.75, -5.5], [4, -0.2, 1.3, 0.3, 5.5]]) {
      const car = new THREE.Mesh(tram(), this.paint.mat);
      car.name = 'tram';
      this.trams.push({ car, r: first + GAP * n, from, to, a, speed });
      this.root.add(car);
    }
    this.root.traverse((o) => (o.userData.noShadow = true));
    this.update(0);
  }

  /** Snowed-up spruces in the parks, round the church and in the yards. */
  private trees(rng: Rng, clear: number): THREE.InstancedMesh {
    const spots: [number, number, number][] = [];
    const n = quality.tier.name === 'lav' ? 9 : 17;
    for (const p of [...PARKS, CHURCH, MILL]) for (let i = 0; i < n; i++) {
      const [a, r] = [rng.range(0, TAU), Math.sqrt(rng.range(p === CHURCH || p === MILL ? 0.6 : 0.03, 0.95)) * p.r];
      const [x, z] = [p.x + S(a) * r, p.z + C(a) * r];
      if (spots.every(([u, v]) => Math.hypot(u - x, v - z) > 3.2)) spots.push([x, z, rng.range(0.75, 1.35)]);
    }
    // … and one now and then in the squares, between the tents and the houses
    for (const s of SQUARES) for (let i = 0; i < 7; i++) {
      const a = (i / 7) * TAU + rng.range(0, 0.6);
      const [x, z] = [s.x + S(a) * (s.r - 1.4), s.z + C(a) * (s.r - 1.4)];
      if (Math.hypot(x, z - MID) > clear) spots.push([x, z, rng.range(0.6, 0.85)]);
    }
    const m = new THREE.InstancedMesh(spruce({ h: 7.4, r: 2.5, tiers: 7, paws: 7, droop: 0.55, snow: 1.05, seed: 32, lod: 0 }), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }), spots.length);
    const [at, q, up, c] = [new THREE.Matrix4(), new THREE.Quaternion(), new THREE.Vector3(0, 1, 0), new THREE.Color()];
    spots.forEach(([x, z, s], i) => {
      m.setMatrixAt(i, at.compose(new THREE.Vector3(x, hillHeight(x, z) - 0.2, z), q.setFromAxisAngle(up, rng.range(0, TAU)), new THREE.Vector3(s, s * rng.range(0.92, 1.15), s)));
      m.setColorAt(i, c.setScalar(rng.range(0.7, 0.95)));
    });
    m.name = 'far trees';
    return m;
  }

  /** All the street lamps: a warm ball of light each. */
  private lamps(at: THREE.Vector3[]): THREE.Points {
    const g = new THREE.BufferGeometry().setFromPoints(at);
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `
        uniform float uPx; varying float vK;
        void main() {
          vec4 mv = modelViewMatrix * vec4(position, 1.0); float d = max(1.0, -mv.z);
          float s = 2.3 * uPx / d; gl_PointSize = clamp(s, 3.0, 90.0);
          // (one that's too small to draw is drawn fainter instead)
          vK = min(1.0, s / 3.0) * exp(-d * d * 0.0021 * 0.0021);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        uniform float uOn; varying float vK;
        void main() {
          float r = length(gl_PointCoord - 0.5) * 2.0; if (r > 1.0) discard;
          float core = 1.0 - smoothstep(0.1, 0.24, r); float halo = pow(max(0.0, 1.0 - r), 2.4);
          gl_FragColor = vec4((vec3(1.0, 0.86, 0.6) * core * 1.5 + vec3(1.0, 0.58, 0.24) * halo * 0.6) * vK * uOn, 1.0);
        }`,
    }));
    p.name = 'far lamps';
    p.frustumCulled = false;
    return p;
  }

  /** There's a fire on everywhere: smoke that rises, spreads and bends in the wind. */
  private smoke(from: THREE.Vector3[], rng: Rng): THREE.Points {
    const PUFFS = 7;
    const pos: number[] = [];
    const when: number[] = [];
    for (const c of from) {
      const s = rng.next();
      for (let i = 0; i < PUFFS; i++) {
        pos.push(c.x, c.y, c.z);
        when.push(i / PUFFS, s);
      }
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.setAttribute('when', new THREE.Float32BufferAttribute(when, 2));
    const p = new THREE.Points(g, new THREE.ShaderMaterial({
      uniforms: this.u,
      transparent: true,
      depthWrite: false,
      vertexShader: /* glsl */ `
        attribute vec2 when; uniform float uTime; uniform float uPx; varying float vA; varying float vS;
        void main() {
          float k = fract(when.x + uTime * (0.05 + 0.02 * when.y) + when.y); vS = when.x + when.y;
          vec3 at = position + vec3(5.5 * k * k + 0.5 * sin(k * 7.0 + when.y * 20.0), 9.0 * k - 2.0 * k * k, 1.5 * k * k);
          vec4 mv = viewMatrix * vec4(at, 1.0); float d = max(1.0, -mv.z);
          vA = smoothstep(0.0, 0.08, k) * pow(max(0.0, 1.0 - k), 1.5) * 0.34 * exp(-d * d * 0.0021 * 0.0021);
          gl_PointSize = min(160.0, (0.9 + 4.6 * k) * uPx / d);
          gl_Position = projectionMatrix * mv;
        }`,
      fragmentShader: /* glsl */ `
        varying float vA; varying float vS;
        void main() {
          vec2 q = gl_PointCoord - 0.5; float r = length(q) * 2.0 + 0.16 * sin(q.x * 17.0 + vS * 40.0) * sin(q.y * 15.0 + vS * 23.0);
          float a = vA * (1.0 - smoothstep(0.25, 1.0, r)); if (a < 0.004) discard;
          gl_FragColor = vec4(mix(vec3(0.16, 0.18, 0.33), vec3(0.36, 0.41, 0.62), clamp(0.5 - q.y * 1.3 - q.x * 0.6, 0.0, 1.0)), a);
        }`,
    }));
    p.name = 'smoke';
    p.frustumCulled = false;
    p.renderOrder = 1;
    return p;
  }

  /** The church with stairs round its spire, the round tower and the mill. */
  private marks(): THREE.Group {
    const out = new THREE.Group();
    const t = new Toy();
    const snow: THREE.ColorRepresentation = '#c3d1f4';
    const brick = (tone: string) => (x: number, y: number, z: number, c: THREE.Color) => void c.set(tone).multiplyScalar(0.8 + 0.2 * S(y * 9) * S(x * 3 + z * 3) + 0.12 * C(y * 0.6));
    const lit = (hex: string, k: number) => (_x: number, _y: number, _z: number, c: THREE.Color) => void c.set(hex).multiplyScalar(k);
    /** A tall window with a round top. */
    const arch = (w: number, h2: number) => {
      const s = new THREE.Shape();
      s.moveTo(-w / 2, 0);
      s.lineTo(w / 2, 0);
      s.lineTo(w / 2, h2 - w / 2);
      s.absarc(0, h2 - w / 2, w / 2, 0, PI);
      return new THREE.ShapeGeometry(s, 8);
    };

    // ── the church ──
    const y0 = hillHeight(CHURCH.x, CHURCH.z) - 0.5;
    const yaw = 0.62;
    t.at([CHURCH.x, y0, CHURCH.z], [0, yaw, 0]);
    const RED = brick('#a4513c');
    for (const [w, d] of [[9, 25], [21, 9]]) {
      t.add('matte', new THREE.BoxGeometry(w, 11, d), RED, [0, 5.5, w > d ? -3 : -4]);
      const len = Math.max(w, d);
      const roof = new THREE.CylinderGeometry(5.4, 5.4, len + 0.6, 3, 1).rotateX(PI / 2).rotateZ(PI / 2 + PI).scale(1, 0.8, 1);
      t.add('matte', roof, snow, [0, 12.9, w > d ? -3 : -4], [0, w > d ? PI / 2 : 0, 0]);
    }
    for (let i = 0; i < 4; i++) for (const s of [-1, 1]) t.add('lamp', arch(1.5, 6), lit('#ffbf5e', 0.7), [s * 4.53, 2.6, -14 + i * 3.4 + (i > 1 ? 6.6 : 0)], [0, (s * PI) / 2, 0]);
    for (const x of [-8, -5.6, 5.6, 8]) t.add('lamp', arch(1.3, 6), lit('#ffbf5e', 0.7), [x, 2.6, 1.53]);
    t.add('matte', new THREE.BoxGeometry(8, 25, 8), RED, [0, 12.5, 11]);
    for (const y of [8, 16.5, 24.6]) t.add('matte', new THREE.BoxGeometry(8.7, 0.7, 8.7), '#d9cdb9', [0, y, 11]);
    for (let k = 0; k < 4; k++) {
      const [sx, sz] = [S((k * PI) / 2), C((k * PI) / 2)];
      for (const x of [-1.5, 1.5]) t.add('lamp', arch(1.4, 5), lit('#ffbf5e', 0.75), [sx * 4.04 + sz * x, 18, 11 + sz * 4.04 - sx * x], [0, (k * PI) / 2, 0]);
      t.add('matte', cyl(0.5, 0.42, 2.6, 8), '#d9cdb9', [sx * 3.9 + sz * 3.9, 26.2, 11 + sz * 3.9 - sx * 3.9]);
      t.add('gold', ball(0.6, 12, 8), '#ffcf5a', [sx * 3.9 + sz * 3.9, 27.9, 11 + sz * 3.9 - sx * 3.9]);
    }
    t.add('lamp', arch(2.6, 5.4), lit('#ffbf5e', 0.55), [0, 0.6, 15.04]);
    t.add('matte', cyl(3.7, 3.4, 3.4, 8), '#4f9c86', [0, 26.6, 11]);
    t.add('matte', turned([[3.6, 0], [3.0, 1.5], [2.45, 5], [1.7, 11], [1.0, 17], [0.36, 22.5], [0.2, 24]], 20), (_x, y, _z, c) => void c.set('#7cc7b2').multiplyScalar(0.8 + 0.12 * S(y * 3)), [0, 28, 11]);
    // the stairs outside, four times round: a gilded rail, and a lamp on every fourth step
    const N = 150;
    const step = (i: number): [number, number, number, number] => {
      const k = i / N;
      const r = 3.7 - 3.1 * Math.pow(k, 0.9);
      const a = -k * TAU * 4;
      return [S(a) * r, 28.4 + k * 22.4, 11 + C(a) * r, a];
    };
    for (let i = 0; i < N; i++) {
      const [x, y, z, a] = step(i);
      const [x2, y2, z2] = step(i + 1);
      const wide = 1.15 - 0.6 * (i / N);
      t.add('matte', new THREE.BoxGeometry(wide, 0.16, 0.16 + Math.hypot(x2 - x, z2 - z)), '#c3d1f4', [x * 1.02, y, 11 + (z - 11) * 1.02], [0, a + PI / 2, 0]);
      const k = 1.1 + 0.05 * (i / N);
      t.rod('gold', 0.05, 0.05, '#ffcf5a', [x * k, y + 0.7, 11 + (z - 11) * k], [x2 * k, y2 + 0.7, 11 + (z2 - 11) * k], 5);
      // a gilded band under the rail, that shines: one is to see from far away how it turns
      t.rod('lamp', 0.13, 0.13, lit('#ffb648', 0.62), [x * k, y + 0.1, 11 + (z - 11) * k], [x2 * k, y2 + 0.1, 11 + (z2 - 11) * k], 5);
      if (i % 2) t.rod('gold', 0.03, 0.03, '#ffcf5a', [x * k, y + 0.1, 11 + (z - 11) * k], [x * k, y + 0.7, 11 + (z - 11) * k], 4);
    }
    t.add('gold', ball(1.25, 22, 16), '#ffcf5a', [0, 52.6, 11]);
    t.rod('gold', 0.1, 0.07, '#ffcf5a', [0, 53.6, 11], [0, 57.4, 11], 6);
    t.add('gold', new THREE.BoxGeometry(1.7, 1.0, 0.08), '#ffcf5a', [0.85, 56.4, 11]);
    t.add('gold', ball(0.24, 10, 8), '#ffcf5a', [0, 57.5, 11]);

    // ── the round tower ──
    const y1 = hillHeight(TOWER.x, TOWER.z) - 0.5;
    t.at([TOWER.x, y1, TOWER.z]);
    t.add('matte', cyl(5.6, 5.4, 26, 36), (x, y, z, c) => void c.set(Math.round(((Math.atan2(x, z) + PI) / TAU) * 18) % 2 ? '#d9bd8e' : '#c9a878').multiplyScalar(0.86 + 0.14 * C(y * 0.4)), [0, 13, 0]);
    for (let i = 0; i < 26; i++) {
      // the way up winds round inside, and so do the windows
      const a = i * 0.52;
      const [x, z] = [S(a) * 5.56, C(a) * 5.56];
      t.add('lamp', arch(0.95, 2.4), lit('#ffc46a', 0.8), [x, 2 + i * 0.86, z], [0, a, 0]);
    }
    t.add('matte', cyl(6.1, 6.1, 0.8, 36), '#e6d2ac', [0, 26, 0]);
    t.add('matte', cyl(5.9, 5.9, 0.3, 36), snow, [0, 26.55, 0]);
    for (let i = 0; i < 28; i++) {
      const a = (i / 28) * TAU;
      t.rod('metal', 0.05, 0.05, '#2a2f45', [S(a) * 5.9, 26.4, C(a) * 5.9], [S(a) * 5.9, 28.2, C(a) * 5.9], 4);
      if (i % 2) t.add('lamp', ball(0.15, 8, 6), lit('#ffd890', 1.4), [S(a) * 5.9, 28.4, C(a) * 5.9]);
    }
    t.add('metal', ring(5.9, 0.07, 48, 5), '#2a2f45', [0, 28.2, 0], [PI / 2, 0, 0]);
    // the observatory: somebody's looking at the moon
    t.add('matte', cyl(2.5, 2.5, 2.2, 24), '#efe4cc', [0, 27.7, 0]);
    t.add('metal', new THREE.SphereGeometry(2.55, 26, 12, 0, TAU, 0, PI / 2), '#8fb7c9', [0, 28.8, 0]);
    t.rod('metal', 0.55, 0.7, '#e2e8f2', [0.4, 29.6, -0.4], [-2.6, 32.4, -3.4], 14);
    t.rod('gold', 0.74, 0.74, '#ffcf5a', [-2.45, 32.26, -3.25], [-2.7, 32.5, -3.5], 14);

    // ── the mill ──
    const y2 = hillHeight(MILL.x, MILL.z) - 0.4;
    t.at([MILL.x, y2, MILL.z], [0, -0.75, 0]);
    t.add('matte', cyl(5.2, 4.6, 5, 8), RED, [0, 2.5, 0]);
    t.add('wood', cyl(7.2, 7.2, 0.4, 24), '#8a5a3a', [0, 5.1, 0]);
    t.add('matte', cyl(7.1, 7.1, 0.16, 24), snow, [0, 5.38, 0]);
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * TAU;
      t.rod('wood', 0.09, 0.09, '#e9dfcf', [S(a) * 6.9, 5.3, C(a) * 6.9], [S(a) * 6.9, 6.7, C(a) * 6.9], 5);
      t.add('lamp', ball(0.16, 8, 6), lit('#ffd890', 1.4), [S(a) * 6.9, 6.85, C(a) * 6.9]);
    }
    t.add('matte', cyl(4.3, 2.7, 13, 8), (_x, y, _z, c) => void c.set('#d9d3e6').multiplyScalar(0.72 + 0.1 * S(y * 7)), [0, 11.5, 0]);
    t.add('matte', new THREE.SphereGeometry(3.05, 18, 9, 0, TAU, 0, PI / 2), snow, [0, 17.9, 0], [0, 0, 0], [1, 1.05, 1.1]);
    for (const [a, y] of [[0, 1], [0.8, 8.4], [-0.8, 11.6], [0, 14.4]]) t.add('lamp', arch(0.95, 1.7), lit('#ffbf5e', 0.8), [S(a) * (y < 5 ? 4.92 : 4.55 - (y - 5) * 0.115), y, C(a) * (y < 5 ? 4.92 : 4.55 - (y - 5) * 0.115)], [0, a, 0]);
    t.rod('wood', 0.42, 0.42, '#5a3a28', [0, 18.9, 1.5], [0, 18.9, 4.3], 10);
    const still = new THREE.Mesh(t.done(), this.paint.mat);
    still.name = 'landmarks';
    // floodlights: one for the church and one for its spire, one for the tower and one for the mill
    const from = (o: { x: number; z: number }, side: number, up: number, towards: number) => {
      const l = Math.hypot(o.x, o.z);
      return new THREE.Vector3(o.x - (o.x / l) * towards - (o.z / l) * side, hillHeight(o.x, o.z) + up, o.z - (o.z / l) * towards + (o.x / l) * side);
    };
    this.paint.spot(0, from(CHURCH, 9, 9, 26), '#ffdcb8', 44).spot(1, from(CHURCH, -10, 44, 20), '#d8f2e6', 40).spot(2, from(TOWER, -8, 12, 18), '#ffc48a', 44).spot(3, from(MILL, 8, 11, 20), '#ffd0a6', 46);
    const w = new Toy();
    for (let k = 0; k < 4; k++) {
      w.at([0, 0, 0], [0, 0, (k * PI) / 2]);
      w.add('wood', new THREE.BoxGeometry(0.3, 11.6, 0.26), '#6b4630', [0, 5.8, 0]);
      for (let i = 0; i < 11; i++) w.add('wood', new THREE.BoxGeometry(2.2, 0.12, 0.12), '#8a6244', [0.95, 1.7 + i * 0.95, 0]);
      for (const x of [0.75, 2.0]) w.add('wood', new THREE.BoxGeometry(0.12, 10, 0.12), '#8a6244', [x, 6.5, 0]);
      w.add('matte', new THREE.BoxGeometry(1.8, 6.6, 0.05), '#f1ead9', [1.1, 5.0, -0.07]);
      for (let i = 0; i < 9; i++) w.add('lamp', ball(0.17, 8, 6), lit(['#ff6f8f', '#ffd34f', '#5fdcff', '#6fe6a6'][k], 1.4), [0, 1.8 + i * 1.2, 0.26]);
    }
    w.at();
    w.add('gold', ball(0.7, 14, 10), '#ffcf5a', [0, 0, 0.2], [0, 0, 0], [1, 1, 0.6]);
    const cross = new THREE.Mesh(w.done(), this.paint.mat);
    cross.name = 'sails';
    const stand = new THREE.Group();
    stand.position.set(MILL.x, y2, MILL.z);
    stand.rotation.y = -0.75;
    this.sails.position.set(0, 18.9, 4.2);
    this.sails.add(cross);
    stand.add(this.sails);
    out.add(still, stand);
    return out;
  }

  /** How much light there is out there (0–1). (The windows go with the houses round the square.) */
  set light(k: number) {
    this.u.uOn.value = k;
    this.paint.on.value = k;
    this.glow.opacity = 0.35 + 0.65 * k;
  }

  update(dt: number): void {
    this.t += dt;
    this.u.uTime.value = this.t % 2000;
    this.u.uPx.value = window.innerHeight * Math.min(2, window.devicePixelRatio);
    this.sails.rotation.z = -this.t * 0.32;
    for (const t of this.trams) {
      // back and forth, slowing down at the end of the line
      const room = Math.min(t.a - t.from, t.to - t.a) * t.r;
      const out = t.speed > 0 ? (t.to - t.a) * t.r : (t.a - t.from) * t.r;
      if (out < 0.4) t.speed = -t.speed;
      t.a += (t.speed * dt * THREE.MathUtils.clamp(room / 14, 0.06, 1)) / t.r;
      const [x, z] = [S(t.a) * t.r, MID - C(t.a) * t.r];
      t.car.position.set(x, hillHeight(x, z) + 0.15, z);
      t.car.rotation.y = -t.a + (t.speed > 0 ? PI / 2 : -PI / 2);
    }
  }

  dispose(): void {
    this.paint.dispose();
    this.roofs.dispose();
    this.glow.map?.dispose();
    this.glow.dispose();
  }
}

/** A little tram, long along z, with everybody on their way home from a party. */
function tram(): THREE.BufferGeometry {
  const t = new Toy();
  const box = (w: number, h: number, d: number) => new THREE.BoxGeometry(w, h, d);
  for (const z of [-3.5, 3.5]) {
    t.add('gloss', box(2.3, 1.1, 6.6), '#f2b63a', [0, 1.05, z]);
    t.add('gloss', box(2.34, 0.16, 6.64), '#fff4e2', [0, 1.66, z]);
    t.add('gloss', box(2.3, 1.3, 6.6), '#8a2a2f', [0, 2.35, z]);
    t.add('matte', box(2.5, 0.26, 6.8), '#c9d6f6', [0, 3.14, z]);
    for (const s of [-1, 1]) for (let i = 0; i < 5; i++) t.add('lamp', new THREE.PlaneGeometry(0.98, 0.92).rotateY((s * PI) / 2), (_x, y, _z, c) => void c.set('#ffd58a').multiplyScalar(0.75 + 0.2 * (y - 2.3)), [s * 1.17, 2.36, z - 2.5 + i * 1.25]);
    t.add('rubber', box(1.8, 0.4, 4.4), '#1b1a26', [0, 0.36, z]);
  }
  for (const s of [-1, 1]) t.add('lamp', new THREE.PlaneGeometry(1.8, 0.9).rotateY(s > 0 ? 0 : PI), (_x, _y, _z, c) => void c.set('#ffe0a0').multiplyScalar(0.8), [0, 2.4, s * 6.82]);
  t.add('lamp', ball(0.24, 10, 8), (_x, _y, _z, c) => void c.set('#fff0c8').multiplyScalar(1.6), [0, 1.2, 6.86]);
  t.add('lamp', ball(0.16, 10, 8), (_x, _y, _z, c) => void c.set('#ff3a3a').multiplyScalar(1.2), [0, 1.2, -6.84]);
  return t.done();
}
