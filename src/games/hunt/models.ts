import * as THREE from 'three';
import { CONFIG, type TeamId } from '../../config.ts';
import { canvasTex, stripeTex } from '../kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Models for Skattejagt: the treasure chests, the two explorers (each team
//  sees the other one walking around) and Kurt's light beam that points out
//  a chest when nobody has found anything for a while.
// ─────────────────────────────────────────────────────────────────────────────

const W = 1.4; // chest width
const D = 0.95; // chest depth
const H = 0.75; // body height

/** Geometry and materials shared by all chests of one game. */
export class ChestKit {
  readonly wood: THREE.MeshStandardMaterial;
  readonly gold: THREE.MeshStandardMaterial;
  readonly coins: THREE.MeshStandardMaterial;
  readonly dark: THREE.MeshStandardMaterial;
  readonly body = new THREE.BoxGeometry(W, H, D);
  readonly inner = new THREE.BoxGeometry(W - 0.12, 0.04, D - 0.12);
  readonly band = new THREE.BoxGeometry(0.13, H + 0.03, D + 0.04);
  readonly rim = new THREE.BoxGeometry(W + 0.04, 0.09, D + 0.04);
  readonly lid: THREE.CylinderGeometry;
  readonly lidBand: THREE.CylinderGeometry;
  readonly lock = new THREE.BoxGeometry(0.22, 0.28, 0.07);
  readonly pile = new THREE.SphereGeometry(1, 18, 10, 0, Math.PI * 2, 0, Math.PI / 2);

  constructor() {
    const planks = canvasTex(128, 128, (c, w, h) => {
      for (let i = 0; i < 4; i++) {
        const y = (i * h) / 4;
        c.fillStyle = i % 2 ? '#7a4b22' : '#93602e';
        c.fillRect(0, y, w, h / 4);
        c.fillStyle = 'rgba(30, 14, 4, .55)';
        c.fillRect(0, y, w, 3);
        c.strokeStyle = 'rgba(50, 24, 8, .35)';
        c.lineWidth = 1.5;
        for (let k = 0; k < 3; k++) {
          const yy = y + 8 + k * 7;
          c.beginPath();
          c.moveTo(0, yy);
          c.bezierCurveTo(w * 0.3, yy + 3, w * 0.6, yy - 3, w, yy + 1);
          c.stroke();
        }
      }
    });
    // a faint glow of its own: never a black box in the shade (the Moon has almost no fill light)
    this.wood = new THREE.MeshStandardMaterial({ map: planks, roughness: 0.8, side: THREE.DoubleSide, emissive: '#ffffff', emissiveMap: planks, emissiveIntensity: 0.16 });
    this.gold = new THREE.MeshStandardMaterial({ color: '#ffc94a', metalness: 0.85, roughness: 0.28, emissive: '#ffae00', emissiveIntensity: 0.22 });
    this.coins = new THREE.MeshStandardMaterial({ color: '#ffd76a', metalness: 0.7, roughness: 0.3, emissive: '#ffb300', emissiveIntensity: 1.1 });
    this.dark = new THREE.MeshStandardMaterial({ color: '#2a170a', roughness: 1 });
    // half cylinder lying along x, round side up
    this.lid = new THREE.CylinderGeometry(D / 2, D / 2, W, 18, 1, false, 0, Math.PI);
    this.lid.rotateZ(Math.PI / 2);
    this.lidBand = new THREE.CylinderGeometry(D / 2 + 0.03, D / 2 + 0.03, 0.13, 18, 1, true, 0, Math.PI);
    this.lidBand.rotateZ(Math.PI / 2);
  }

  dispose(): void {
    for (const g of [this.body, this.inner, this.band, this.rim, this.lid, this.lidBand, this.lock, this.pile]) g.dispose();
    for (const m of [this.wood, this.gold, this.coins, this.dark]) {
      m.map?.dispose();
      m.dispose();
    }
  }
}

/** One treasure chest. Its lid opens when it is found, then it sinks away. */
export class Chest {
  readonly root = new THREE.Group();
  readonly pos: THREE.Vector3;
  found: TeamId | null = null;
  /** Seconds until the next glint of light. */
  glintT = Math.random();
  private lid = new THREE.Group();
  private pile: THREE.Mesh;
  private openT = -1;

  constructor(kit: ChestKit, x: number, y: number, z: number, rot: number) {
    this.pos = new THREE.Vector3(x, y, z);
    this.root.position.copy(this.pos);
    this.root.rotation.y = rot;
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, px: number, py: number, pz: number, parent: THREE.Object3D = this.root) => {
      const m = new THREE.Mesh(geo, mat);
      m.position.set(px, py, pz);
      parent.add(m);
      return m;
    };
    add(kit.body, kit.wood, 0, H / 2, 0);
    add(kit.inner, kit.dark, 0, H - 0.05, 0);
    for (const sx of [-0.45, 0.45]) add(kit.band, kit.gold, sx, H / 2, 0);
    add(kit.rim, kit.gold, 0, 0.045, 0);
    // the lid hinges on the back edge
    this.lid.position.set(0, H, -D / 2);
    this.root.add(this.lid);
    add(kit.lid, kit.wood, 0, 0, D / 2, this.lid);
    for (const sx of [-0.45, 0.45]) add(kit.lidBand, kit.gold, sx, 0, D / 2, this.lid);
    add(kit.lock, kit.gold, 0, -0.06, D + 0.02, this.lid);
    // gold inside, shown when the lid opens
    this.pile = add(kit.pile, kit.coins, 0, H - 0.06, 0);
    this.pile.scale.set(0.58, 0.26, 0.36);
    this.pile.visible = false;
    this.root.traverse((o) => {
      o.castShadow = false;
      o.receiveShadow = false;
    });
  }

  /** Where the gold sparkles come from. */
  get top(): THREE.Vector3 {
    return new THREE.Vector3(this.pos.x, this.pos.y + H + 0.35, this.pos.z);
  }

  open(): void {
    if (this.openT < 0) this.openT = 0;
    this.pile.visible = true;
  }

  /** Done (opened, shown and sunk away)? */
  get gone(): boolean {
    return this.openT >= 3.2;
  }

  update(dt: number, t: number): void {
    if (this.openT < 0) {
      // a tiny wobble now and then, as if something inside wants out
      const w = Math.max(0, Math.sin(t * 1.7 + this.pos.x) - 0.92) * 0.6;
      this.lid.rotation.x = -w;
      return;
    }
    this.openT += dt;
    const o = Math.min(1, this.openT / 0.45);
    this.lid.rotation.x = -1.95 * backOut(o);
    this.pile.scale.y = 0.26 + Math.min(1, this.openT / 0.6) * 0.18;
    // after a moment the chest sinks into the ground
    const s = THREE.MathUtils.clamp((this.openT - 2.2) / 1.0, 0, 1);
    this.root.position.y = this.pos.y - s * s * 1.6;
    this.root.scale.setScalar(1 - s * 0.6);
    this.root.visible = s < 1;
  }
}

function backOut(t: number): number {
  const c = 1.9;
  return 1 + (c + 1) * Math.pow(t - 1, 3) + c * Math.pow(t - 1, 2);
}

// ───────────────────────────── explorer ─────────────────────────────

/** A little explorer with a backpack and the team's hat (party hat or top hat). */
export class Explorer {
  readonly root = new THREE.Group();
  readonly shadow: THREE.Mesh;
  /** Hips and shoulders (the versus games pose them: throwing, cheering …). */
  readonly legs: THREE.Group[] = [];
  readonly arms: THREE.Group[] = [];
  readonly body = new THREE.Group();
  private mats: THREE.Material[] = [];
  private geos: THREE.BufferGeometry[] = [];

  constructor(team: TeamId) {
    const color = CONFIG.teams[team].color;
    const m = <T extends THREE.Material>(mat: T): T => {
      this.mats.push(mat);
      return mat;
    };
    const g = <T extends THREE.BufferGeometry>(geo: T): T => {
      this.geos.push(geo);
      return geo;
    };
    const cloth = m(new THREE.MeshStandardMaterial({ color, roughness: 0.75 }));
    const sleeve = m(new THREE.MeshStandardMaterial({ color: new THREE.Color(color).multiplyScalar(0.8), roughness: 0.75 }));
    const pants = m(new THREE.MeshStandardMaterial({ color: '#2b2d42', roughness: 0.85 }));
    const skin = m(new THREE.MeshStandardMaterial({ color: '#ffd5b0', roughness: 0.6 }));
    const black = m(new THREE.MeshStandardMaterial({ color: '#15121c', roughness: 0.5 }));
    const leather = m(new THREE.MeshStandardMaterial({ color: '#8a5a2b', roughness: 0.8 }));
    const add = (geo: THREE.BufferGeometry, mat: THREE.Material, x: number, y: number, z: number, parent: THREE.Object3D = this.body) => {
      const mesh = new THREE.Mesh(geo, mat);
      mesh.position.set(x, y, z);
      parent.add(mesh);
      return mesh;
    };
    this.root.add(this.body);

    // legs and arms swing from the hips and shoulders
    const legGeo = g(new THREE.CapsuleGeometry(0.13, 0.42, 4, 8));
    for (const sx of [-0.17, 0.17]) {
      const hip = new THREE.Group();
      hip.position.set(sx, 0.72, 0);
      this.body.add(hip);
      add(legGeo, pants, 0, -0.32, 0, hip);
      add(g(new THREE.BoxGeometry(0.22, 0.12, 0.34)), black, 0, -0.66, 0.05, hip);
      this.legs.push(hip);
    }
    add(g(new THREE.CapsuleGeometry(0.36, 0.5, 4, 12)), cloth, 0, 1.08, 0);
    const armGeo = g(new THREE.CapsuleGeometry(0.1, 0.42, 4, 8));
    for (const sx of [-0.47, 0.47]) {
      const sh = new THREE.Group();
      sh.position.set(sx, 1.36, 0);
      sh.rotation.z = sx < 0 ? -0.12 : 0.12;
      this.body.add(sh);
      add(armGeo, sleeve, 0, -0.26, 0, sh);
      add(g(new THREE.SphereGeometry(0.11, 10, 8)), skin, 0, -0.55, 0, sh);
      this.arms.push(sh);
    }
    // head with a happy face
    add(g(new THREE.SphereGeometry(0.31, 20, 16)), skin, 0, 1.8, 0);
    const eye = g(new THREE.SphereGeometry(0.05, 10, 8));
    for (const sx of [-0.11, 0.11]) add(eye, black, sx, 1.85, 0.27);
    const smile = add(g(new THREE.TorusGeometry(0.09, 0.02, 6, 14, Math.PI)), black, 0, 1.73, 0.28);
    smile.rotation.z = Math.PI;
    // backpack with a rolled-up blanket
    add(g(new THREE.BoxGeometry(0.48, 0.52, 0.24)), leather, 0, 1.1, -0.4);
    const roll = add(g(new THREE.CylinderGeometry(0.11, 0.11, 0.56, 12)), m(new THREE.MeshStandardMaterial({ color: '#c0392b', roughness: 0.9 })), 0, 1.44, -0.42);
    roll.rotation.z = Math.PI / 2;

    if (team === 'kids') {
      const tex = stripeTex(['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0'], 6, 'd');
      const hat = add(g(new THREE.ConeGeometry(0.24, 0.62, 18)), m(new THREE.MeshStandardMaterial({ map: tex, roughness: 0.6 })), 0, 2.33, 0);
      hat.rotation.z = 0.12;
      add(g(new THREE.SphereGeometry(0.08, 10, 8)), m(new THREE.MeshStandardMaterial({ color: '#ffffff', roughness: 0.9 })), -0.04, 2.66, 0);
    } else {
      add(g(new THREE.CylinderGeometry(0.4, 0.4, 0.05, 22)), black, 0, 2.05, 0);
      add(g(new THREE.CylinderGeometry(0.23, 0.25, 0.46, 18)), black, 0, 2.3, 0);
      add(g(new THREE.CylinderGeometry(0.255, 0.255, 0.08, 18)), m(new THREE.MeshStandardMaterial({ color: '#ffc94a', metalness: 0.7, roughness: 0.3 })), 0, 2.12, 0);
    }

    this.shadow = new THREE.Mesh(
      g(new THREE.CircleGeometry(0.62, 22)),
      m(new THREE.MeshBasicMaterial({ color: '#000000', transparent: true, opacity: 0.3, depthWrite: false })),
    );
    this.shadow.rotation.x = -Math.PI / 2;
  }

  /** phase = walk cycle, speed 0..1, air = jumping. */
  animate(phase: number, speed: number, air: boolean): void {
    const swing = air ? 0.6 : Math.sin(phase) * 0.75 * speed;
    this.legs[0].rotation.x = air ? -0.5 : swing;
    this.legs[1].rotation.x = air ? 0.3 : -swing;
    this.arms[0].rotation.x = air ? -2.4 : -swing * 0.9;
    this.arms[1].rotation.x = air ? -2.4 : swing * 0.9;
    this.body.position.y = air ? 0 : Math.abs(Math.sin(phase)) * 0.07 * speed;
  }

  dispose(): void {
    for (const g of this.geos) g.dispose();
    for (const m of this.mats) {
      (m as THREE.MeshStandardMaterial).map?.dispose();
      m.dispose();
    }
  }
}

// ───────────────────────────── light beam ─────────────────────────────

/** A tall column of golden light over a chest (Kurt's hint). */
export class Pillar {
  readonly root = new THREE.Group();
  private mats: THREE.MeshBasicMaterial[] = [];
  private t = 0;
  private dur = 0;
  private k = 0;

  constructor() {
    const fade = canvasTex(
      4,
      128,
      (c, w, h) => {
        const grad = c.createLinearGradient(0, 0, 0, h);
        grad.addColorStop(0, '#000000');
        grad.addColorStop(0.7, '#808080');
        grad.addColorStop(1, '#ffffff');
        c.fillStyle = grad;
        c.fillRect(0, 0, w, h);
      },
      { srgb: false },
    );
    const make = (r0: number, r1: number, color: string) => {
      const geo = new THREE.CylinderGeometry(r1, r0, 90, 20, 1, true);
      geo.translate(0, 45, 0);
      const mat = new THREE.MeshBasicMaterial({ color, alphaMap: fade, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide, fog: false });
      this.mats.push(mat);
      const mesh = new THREE.Mesh(geo, mat);
      mesh.frustumCulled = false;
      this.root.add(mesh);
    };
    make(1.7, 2.6, '#ffb84a');
    make(0.45, 0.8, '#fff2c4');
    this.root.visible = false;
  }

  show(at: THREE.Vector3, secs: number): void {
    this.root.position.copy(at);
    this.root.visible = true;
    this.t = 0;
    this.dur = secs;
  }

  hide(): void {
    if (this.root.visible && this.t < this.dur - 0.6) this.t = this.dur - 0.6;
  }

  get active(): boolean {
    return this.root.visible;
  }

  update(dt: number): void {
    if (!this.root.visible) return;
    this.t += dt;
    this.k = Math.min(1, this.t / 0.5) * Math.min(1, Math.max(0, (this.dur - this.t) / 0.6)) * (0.85 + Math.sin(this.t * 6) * 0.15);
    this.root.rotation.y += dt * 0.6;
    if (this.t >= this.dur) this.root.visible = false;
  }

  /** Call before each camera renders: the beam fades out when you stand in it (it would blind you). */
  setViewer(cam: THREE.Vector3): void {
    if (!this.root.visible) return;
    const p = this.root.position;
    const fade = THREE.MathUtils.smoothstep(Math.hypot(cam.x - p.x, cam.z - p.z), 3, 16);
    this.mats[0].opacity = 0.42 * this.k * fade;
    this.mats[1].opacity = 0.7 * this.k * fade;
  }

  dispose(): void {
    for (const m of this.mats) {
      m.alphaMap?.dispose();
      m.dispose();
    }
    this.root.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }
}
