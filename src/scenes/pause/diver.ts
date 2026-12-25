import * as THREE from 'three';
import { clearGlass } from '../../engine/gfx/materials.ts';
import { Kurt3D, type KurtPose } from '../../engine/kurt3d.ts';
import { ball, cone, cyl, ring } from '../../figures/shapes.ts';
import { Build } from '../../games/worlds/kit.ts';
import { sand, TOP, type Tank } from './tank.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT IS DOWN THERE TOO. He's electric, so he has taken his precautions: a
//  glass ball over his head, water wings, a rubber duck round his tummy, and a
//  hose up to the air. (He doesn't breathe. It felt right.)
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
const AT = new THREE.Vector3(-6.6, 1.05, -1.5);
const SIZE = 0.68;
const RIBS = 58;

type Idle = 'float' | 'wave' | 'look' | 'balance' | 'dance';

export class Diver {
  readonly kurt = new Kurt3D();
  /** Whom he looks at (null = straight ahead). */
  look: THREE.Vector3 | null = null;
  private readonly hose: THREE.InstancedMesh;
  private readonly valve = new THREE.Object3D();
  private readonly curve = new THREE.CubicBezierCurve3(new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3());
  private readonly o = new THREE.Object3D();
  private readonly pose: KurtPose = { armL: [0.6, 0, 1], armR: [0.6, 0, 1], lean: 0, roll: 0, turn: 0, nod: 0 };
  private doing: Idle = 'float';
  private left = 6;
  private breathT = 3;
  private hello = 0;
  private t = 0;

  constructor(private readonly tank: Tank) {
    const { mats } = tank;
    const { kurt } = this;
    // (the tank has light enough, and every lamp more has to be paid for by everything in it)
    const lamps: THREE.Object3D[] = [];
    kurt.root.traverse((o) => void ((o as THREE.PointLight).isPointLight && lamps.push(o)));
    for (const l of lamps) l.removeFromParent();
    kurt.root.traverse((o) => void (o.castShadow = o.receiveShadow = true));
    kurt.root.visible = true;
    kurt.thrust = 0;
    kurt.poseSpeed = 2.2;
    kurt.hat.visible = false;
    kurt.root.scale.setScalar(SIZE);
    kurt.root.position.copy(AT).setY(AT.y + sand(AT.x, AT.z));

    // the ball of glass, on a collar of copper
    const glass = new THREE.Mesh(new THREE.SphereGeometry(1.62, 40, 28), clearGlass('#d6f4ff', 0.75));
    glass.position.y = 0.04;
    glass.renderOrder = 3;
    kurt.head.add(glass);
    const b = new Build();
    const copper = mats.get('metal', 1.2, { shine: 0.3 });
    const brass = mats.get('gold');
    b.add(copper, ring(0.98, 0.17, 40, 12), '#d98a4e', [0, -1.22, 0], [PI / 2, 0, 0]);
    b.add(copper, ring(0.8, 0.13, 36, 10), '#b96f3a', [0, -1.42, 0], [PI / 2, 0, 0]);
    for (let i = 0; i < 8; i++) b.add(brass, ball(0.085, 12, 10), '#ffd070', [Math.cos((i / 8) * PI * 2 + 0.2) * 1.1, -1.15, Math.sin((i / 8) * PI * 2 + 0.2) * 1.1]);
    b.add(brass, cyl(0.2, 0.24, 0.32, 18), '#ffd070', [-0.72, 1.36, -0.75], [-0.42, 0, 0.42]);
    // of course the hat has to be worn outside
    const paper = mats.get('gloss', 1, { wrap: 0.12 });
    const [blue, white] = [new THREE.Color('#2b9cff'), new THREE.Color('#ffffff')];
    b.add(paper, cone(0.52, 1.15, 36), (x, y, z, o) => o.copy(((Math.atan2(z - 0.1, x - 0.42) / (PI * 2) + y * 0.7 + 4) * 6) % 1 < 0.5 ? blue : white), [0.42, 2.08, 0.1], [0.06, 0, -0.24]);
    b.add(mats.get('knit', 0.4), ball(0.19, 16, 12), '#ffd23f', [0.56, 2.68, 0.14]);
    for (const m of b.into(kurt.head)) m.castShadow = m.receiveShadow = true;
    this.valve.position.set(-0.9, 1.5, -0.86);
    kurt.head.add(this.valve);

    // the duck
    const d = new Build();
    const rubber = mats.get('gloss', 1, { rimK: 0.35, wrap: 0.14 });
    const [yellow, orange] = ['#ffd22e', '#ff7a1a'];
    d.add(rubber, ring(0.98, 0.3, 44, 18), yellow, [0, 0.42, 0], [PI / 2, 0, 0], [1, 1, 0.95]);
    d.add(rubber, ball(0.36, 26, 20), yellow, [0, 0.98, 1.12]);
    d.add(rubber, ball(0.2, 18, 12), orange, [0, 0.9, 1.5], [0.12, 0, 0], [1, 0.34, 0.8]);
    for (const s of [-1, 1]) d.add(rubber, ball(0.062, 12, 10), '#1a1420', [s * 0.17, 1.06, 1.42]);
    d.add(rubber, cone(0.16, 0.4, 14), yellow, [0, 0.72, -1.2], [-0.9, 0, 0]);
    for (const m of d.into(kurt.body)) m.castShadow = m.receiveShadow = true;
    // the wings
    for (const h of [kurt.handL, kurt.handR]) {
      const w = new Build();
      w.add(rubber, ring(0.19, 0.12, 24, 12), '#ff5a3c', [0, 0.36, 0], [PI / 2, 0, 0]);
      w.add(rubber, ring(0.19, 0.12, 24, 12), '#ff8a3c', [0, 0.54, 0], [PI / 2, 0, 0]);
      for (const m of w.into(h)) m.castShadow = m.receiveShadow = true;
    }

    // rib by rib, up to where the air is
    const rib = ring(0.075, 0.036, 14, 8);
    this.hose = new THREE.InstancedMesh(rib, new THREE.MeshStandardMaterial({ color: '#e8b04a', roughness: 0.5 }), RIBS);
    this.hose.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.hose.frustumCulled = false;
    this.hose.castShadow = true;
    kurt.puppet(this.pose);
    tank.root.add(kurt.root, this.hose);
  }

  /** Somebody comes by: he says hello. */
  greet(): void {
    if (this.hello > 0) return;
    this.hello = 26;
    this.doing = 'wave';
    this.left = 2.6;
  }
  dance(secs: number): void {
    this.doing = 'dance';
    this.left = secs;
    this.kurt.setMood('happy', secs);
  }

  update(dt: number, mouth: number, speaking: boolean): void {
    const { kurt, tank, pose } = this;
    this.t += dt;
    const t = this.t;
    this.hello = Math.max(0, this.hello - dt);
    this.left -= dt;
    if (this.left <= 0) {
      const next: Idle[] = ['float', 'look', 'float', 'balance', 'float', 'wave'];
      this.doing = this.doing === 'float' ? next[Math.floor(Math.random() * next.length)] : 'float';
      this.left = this.doing === 'float' ? 9 + Math.random() * 12 : 3 + Math.random() * 3;
      if (this.doing === 'balance') kurt.setMood('wow', 2.4);
    }
    // everything is slow under water
    const s = Math.sin;
    let [lo, lf, ro, rf] = [0.95 + 0.2 * s(t * 0.9), 0.25 * s(t * 0.7), 0.95 + 0.2 * s(t * 0.9 + 1.4), 0.25 * s(t * 0.7 + 2)];
    let [lean, roll, turn, nod] = [0.05 * s(t * 0.6), 0.05 * s(t * 0.47), 0.14 + 0.08 * s(t * 0.33), 0];
    if (speaking) {
      ro = 1.2 + 0.3 * s(t * 2.3);
      rf = 0.7;
    } else if (this.doing === 'wave') {
      ro = 2.45 + 0.36 * s(t * 5.4);
      rf = 0.15;
    } else if (this.doing === 'look') nod = -0.3;
    else if (this.doing === 'balance') {
      roll = 0.32 * s(t * 1.9);
      lo = 1.5 + 0.5 * s(t * 1.9);
      ro = 1.5 - 0.5 * s(t * 1.9);
      lean = 0.14 * s(t * 1.3);
    } else if (this.doing === 'dance') {
      roll = 0.2 * s(t * 4.2);
      lo = 1.7 + 0.8 * s(t * 4.2);
      ro = 1.7 - 0.8 * s(t * 4.2);
      turn = 0.3 * s(t * 2.1);
    }
    const p = pose;
    p.armL[0] = lo;
    p.armL[1] = lf;
    p.armR[0] = ro;
    p.armR[1] = rf;
    p.lean = lean;
    p.roll = roll;
    p.turn = turn;
    p.nod = nod;
    kurt.root.position.set(AT.x + 0.16 * s(t * 0.31), AT.y + sand(AT.x, AT.z) + 0.28 * s(t * 0.52), AT.z);
    if (this.look) {
      const [dx, dy] = [this.look.x - kurt.root.position.x, this.look.y - kurt.root.position.y - 2];
      kurt.eyeLook.x += (THREE.MathUtils.clamp(dx / 5, -1, 1) - kurt.eyeLook.x) * Math.min(1, dt * 3);
      kurt.eyeLook.y += (THREE.MathUtils.clamp(dy / 5, -1, 1) - kurt.eyeLook.y) * Math.min(1, dt * 3);
    } else kurt.eyeLook.multiplyScalar(Math.exp(-dt * 2));
    kurt.update(dt, mouth, speaking);

    // the hose hangs from the surface and follows him
    kurt.root.updateMatrixWorld();
    const { v0, v1, v2, v3 } = this.curve;
    this.valve.getWorldPosition(v0);
    v1.set(-0.42, 1.0, -0.5).multiplyScalar(1.5).add(v0);
    v3.set(AT.x - 0.5 + 0.35 * s(t * 0.21), TOP + 0.5, AT.z - 2.2);
    v2.set(v3.x + 0.8 + 0.8 * s(t * 0.27 + 1), TOP - 5.4, v3.z + 0.5 * s(t * 0.33));
    const { o, hose } = this;
    for (let i = 0; i < RIBS; i++) {
      const k = i / (RIBS - 1);
      this.curve.getPoint(k, o.position);
      this.curve.getTangent(k, tan);
      o.quaternion.setFromUnitVectors(FWD, tan);
      o.scale.set(1, 1, 2.1);
      o.updateMatrix();
      hose.setMatrixAt(i, o.matrix);
    }
    hose.instanceMatrix.needsUpdate = true;

    this.breathT -= dt;
    if (this.breathT < 0) {
      this.breathT = speaking ? 0.5 + Math.random() * 0.5 : 3.4 + Math.random() * 2;
      for (let i = 0; i < (speaking ? 2 : 4); i++) tank.bubbles.blow(v0.x + (Math.random() - 0.5) * 0.2, v0.y + i * 0.12, v0.z + 0.5, 0.05 + Math.random() * 0.1, 0.2 + Math.random() * 0.3, 0.7, 0.2);
    }
  }

  dispose(): void {
    this.kurt.root.traverse((o) => {
      const m = o as THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
      if (m.isMesh) m.material.map?.dispose();
    });
  }
}
const FWD = new THREE.Vector3(0, 0, 1);
const tan = new THREE.Vector3();
