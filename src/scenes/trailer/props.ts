import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { ball, cyl, pill, plate, ring, taper, turned, type V3 } from '../../figures/shapes.ts';
import { onlyLight } from '../../games/final/bulbs.ts';
import { buildModel, type Make, type Model, wheelGeometry } from '../../games/big/race-karts.ts';
import { toyMaterial } from '../../games/big/race-toy.ts';
import { box, Build, type Mats, pillow } from '../../games/worlds/kit.ts';
import { flame } from '../../games/worlds/fire.ts';
import type { Actor } from './studio.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  WHAT THE ACTORS HOLD, AND WHAT THEY DRIVE. Everything one holds has the hand
//  at its origin, and the arm comes from above (+y).
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;

/** For treasure. One holds it in the middle, and the blade points down. */
export function spade(mats: Mats, color: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('wood', 0.5), cyl(0.045, 0.045, 1.5, 10), '#c08a4e', [0, 0.1, 0]);
  b.add(mats.get('gloss'), cyl(0.055, 0.055, 0.36, 10), color, [0, 0.88, 0], [0, 0, PI / 2]);
  const blade = plate((s) => {
    s.moveTo(-0.23, 0.26);
    s.lineTo(0.23, 0.26);
    s.lineTo(0.22, -0.1);
    s.quadraticCurveTo(0.14, -0.3, 0, -0.38);
    s.quadraticCurveTo(-0.14, -0.3, -0.22, -0.1);
    s.closePath();
  }, 0.035, 0.012);
  b.add(mats.get('metal'), blade, '#dfe4ee', [0, -0.85, 0]);
  b.add(mats.get('gloss'), cyl(0.07, 0.05, 0.22, 12), color, [0, -0.58, 0]);
  b.into(g);
  return g;
}

/** Stripes in the team's colour, and four tassels. Lies flat (its thin side is y). */
export function cushionOf(mats: Mats, color: string, size = 1): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('cloth', 0.45, { tint: 0.15 }), pillow(1.9, 0.95, 1.35, 0.8, 26), (x, _y, _z, c) => c.set(Math.abs(((x + 4) % 0.42) - 0.21) < 0.095 ? color : '#f3e9da'));
  for (const [x, z] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) b.add(mats.get('cloth', 0.5), ball(0.11, 12, 10), '#ffd76a', [x * 0.93, 0, z * 0.66]);
  b.into(g);
  g.scale.setScalar(size);
  return g;
}

/** A steering wheel that has come off. One holds it with both hands, as if nothing had happened. */
export function helm(mats: Mats, color: string): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('gloss'), ring(0.37, 0.058, 52, 16), (x, y, _z, c) => c.set(Math.abs(y) < 0.1 && Math.abs(x) > 0.2 ? color : '#241d2b'));
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * PI * 2 + PI / 2;
    b.add(mats.get('metal'), box(0.32, 0.075, 0.035, 0.012, 1), '#dfe4ee', [Math.cos(a) * 0.2, Math.sin(a) * 0.2, 0], [0, 0, a]);
  }
  b.add(mats.get('gloss'), ball(0.125, 26, 18), color, [0, 0, 0], [0, 0, 0], [1, 1, 0.55]);
  // what it was fastened to, and a spring that is still wondering
  b.add(mats.get('metal'), cyl(0.045, 0.045, 0.3, 14), '#aeb6c4', [0, 0, 0.16], [PI / 2, 0, 0]);
  const coil = Array.from({ length: 40 }, (_, i): V3 => [Math.cos(i * 0.95) * 0.055, Math.sin(i * 0.95) * 0.055 + (i / 39) ** 2 * 0.1, 0.3 + i * 0.0062]);
  b.add(mats.get('metal'), taper(coil, [0.011, 0.011], 6, 150), '#dfe4ee');
  b.into(g);
  return g;
}

/** Something bubbly, with gold on its neck. The hand holds it round the neck. */
export function bottle(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.at([0, -0.1, 0], [PI, 0, 0]);
  b.add(mats.get('gloss'), turned([[0, -1.02], [0.2, -1.0], [0.235, -0.92], [0.235, -0.42], [0.2, -0.24], [0.1, -0.06], [0.085, 0.16], [0, 0.17]], 36), (_x, y, _z, c) => c.set('#0f4a2a').multiplyScalar(0.8 + 0.4 * THREE.MathUtils.smoothstep(y, -1, 0)));
  b.add(mats.get('gold'), turned([[0.105, -0.1], [0.1, 0.0], [0.092, 0.14], [0.105, 0.2], [0.1, 0.27], [0, 0.31]], 28), '#ffcf5a');
  b.add(mats.get('matte'), turned([[0.238, -0.82], [0.24, -0.8], [0.24, -0.5], [0.238, -0.48]], 36), '#fff3d8');
  b.add(mats.get('gold'), plate((s) => { for (let i = 0; i < 10; i++) { const [a, r] = [(i / 10) * PI * 2 + PI / 2, i % 2 ? 0.045 : 0.1]; if (i) s.lineTo(Math.cos(a) * r, Math.sin(a) * r); else s.moveTo(Math.cos(a) * r, Math.sin(a) * r); } s.closePath(); }, 0.02, 0.006), '#ffb62e', [0, -0.65, 0.24]);
  b.into(g);
  return g;
}

/** A bowl of crisps. Nearly empty. */
export function crisps(mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('gloss'), turned([[0, 0], [0.3, 0], [0.34, 0.04], [0.56, 0.3], [0.6, 0.31], [0.61, 0.35], [0.54, 0.34], [0.3, 0.09], [0, 0.07]], 44), '#e5344f');
  for (const [x, z, r, s] of [[0.06, 0.1, 0.4, 1], [-0.16, -0.05, 1.7, 0.85]]) b.add(mats.get('sugar', 0.5), ball(0.15 * s, 18, 12), '#f0b63a', [x, 0.13, z], [0.5, r, 0.3], [1, 0.12, 0.75]);
  b.into(g);
  return g;
}

/** One of the vehicles from the big race, without its race. */
export class Ride {
  readonly root = new THREE.Group();
  /** On springs: lean and bounce this. */
  readonly body = new THREE.Group();
  readonly model: Model;
  readonly helm: THREE.Mesh;
  readonly fire: THREE.Mesh[] = [];
  readonly movers: THREE.Mesh[] = [];
  private readonly wheels: THREE.InstancedMesh;
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  private roll = 0;
  /** How hard the pipes burn (0–1), and which way it steers. */
  burn = 0;
  steer = 0;
  t = Math.random() * 9;

  constructor(make: Make, team: TeamId) {
    const m = (this.model = buildModel(make, team));
    const mat = toyMaterial();
    this.helm = new THREE.Mesh(m.helm.geo, mat);
    this.helm.position.set(...m.helm.at);
    this.helm.rotation.x = -m.helm.tilt;
    this.body.add(new THREE.Mesh(m.body, mat), this.helm);
    for (const v of m.movers) {
      const o = new THREE.Mesh(v.geo, mat);
      o.position.set(...v.at);
      this.movers.push(o);
      this.body.add(o);
    }
    this.wheels = new THREE.InstancedMesh(wheelGeometry(), mat, 4);
    this.wheels.frustumCulled = false;
    const c = new THREE.Color(CONFIG.teams[team].color);
    for (let i = 0; i < 4; i++) this.wheels.setColorAt(i, c);
    for (const at of m.exhaust) {
      const f = flame(0.9, 1.7, { hot: '#ffe9a0', cool: '#ff5a1a', power: 2.4 });
      f.position.set(at[0], at[1] - 0.35, at[2] - 0.25);
      onlyLight(f);
      this.fire.push(f);
      this.body.add(f);
    }
    this.root.add(this.body, this.wheels);
    enableShadows(this.root);
  }

  /** Somebody gets in. (They sit down with the hands on the wheel.) */
  board(a: Actor): void {
    const k = 0.92;
    a.at(0, 0, 0);
    this.body.add(a.root);
    a.root.scale.setScalar(k);
    a.root.position.set(this.model.seat[0], this.model.seat[1] - 0.72 * k, this.model.seat[2]);
    if (!this.model.legs) for (const l of a.fig.legs) l.visible = false;
    a.hold({ a0: [-1.2, 0.2], a1: [-1.2, 0.2], l0: [-1.42, 0.12], l1: [-1.42, 0.12] }, true);
  }

  update(dt: number, speed: number): void {
    this.t += dt;
    const { t } = this;
    this.roll += (speed / 0.45) * dt;
    let i = 0;
    for (const [n, [z, half, r]] of this.model.axles.entries())
      for (const s of [1, -1]) {
        this.e.set(this.roll, n === 0 ? this.steer * 0.5 : 0, 0, 'YXZ');
        this.wheels.setMatrixAt(i++, this.m.compose(new THREE.Vector3(s * half, r, z), this.q.setFromEuler(this.e), new THREE.Vector3(r, r, r)));
      }
    this.wheels.instanceMatrix.needsUpdate = true;
    this.helm.rotation.z = -this.steer * 1.2;
    this.movers.forEach((o, j) => o.rotation.set(Math.sin(t * 11 + j * 2) * 0.05 * Math.min(1, speed / 8), 0, Math.sin(t * 8.3 + j) * 0.08 * Math.min(1, speed / 8)));
    for (const f of this.fire) {
      f.visible = this.burn > 0.02;
      f.scale.setScalar(Math.max(0.01, this.burn));
    }
  }
}

/** Rounded and wobbly, a finger thick: what paint looks like when somebody has spilt it. */
export function puddle(seed: number, seg = 40): THREE.BufferGeometry {
  const r = (a: number) => 1 + 0.16 * Math.sin(a * 3 + seed) + 0.1 * Math.sin(a * 5 + seed * 2.7) + 0.09 * Math.sin(a * 8 + seed * 1.3) + 0.24 * Math.max(0, Math.sin(a * 2 + seed * 4.1)) ** 6;
  const pos: number[] = [0, 1, 0];
  const rings = [[0.5, 1], [0.8, 0.96], [0.92, 0.72], [0.985, 0.34], [1, 0]];
  const idx: number[] = [];
  for (const [k, y] of rings) for (let i = 0; i < seg; i++) {
    const a = (i / seg) * PI * 2;
    pos.push(Math.cos(a) * r(a) * k, y, Math.sin(a) * r(a) * k);
  }
  for (let i = 0; i < seg; i++) idx.push(0, 1 + ((i + 1) % seg), 1 + i);
  for (let n = 0; n < rings.length - 1; n++) for (let i = 0; i < seg; i++) {
    const [a, b] = [1 + n * seg + i, 1 + n * seg + ((i + 1) % seg)];
    idx.push(a, b, a + seg, b, b + seg, a + seg);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

/** A microphone, a torch, a lolly: a stick with something round on it. */
export const stick = (mats: Mats, color: string): THREE.Group => {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('gloss'), pill(0.05, 0.5, 12), '#20202c', [0, 0, 0]);
  b.add(mats.get('metal', 0.4), ball(0.12, 20, 14), color, [0, 0.34, 0]);
  b.into(g);
  return g;
};
