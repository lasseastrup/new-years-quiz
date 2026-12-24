import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { ball, cyl } from '../../figures/shapes.ts';
import { type GuardLook, PenguinView } from '../../games/final/guards.ts';
import { canvasTex } from '../../games/kit.ts';
import { box, Build, type Mats } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE PRESS. A penguin who sweeps the stage and has nothing at all behind its
//  back. (It's the one who has been taking pictures of everybody all evening.)
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;

export class Press {
  /** Place and turn this one: it looks along its own +z. */
  readonly root = new THREE.Group();
  /** The camera and the broom: visible or not. */
  readonly camera = new THREE.Group();
  readonly broom = new THREE.Group();
  readonly flash = new THREE.Vector3();
  private readonly bird: PenguinView;
  private readonly look: GuardLook = { x: 0, z: 0, vz: 0, down: 0, tired: 0, act: 0 };
  private t = 0;
  /** It sweeps (0–1). */
  sweeping = 0;
  /** Somebody else moves it along: how fast it waddles (as in walk(): 2.4). */
  marching = 0;
  /** What it looks at, seen from where it stands. */
  readonly eyes = new THREE.Vector3(0, 0, 10);
  private going: { from: THREE.Vector3; to: THREE.Vector3; t: number; secs: number; turn: number } | null = null;
  private bow = 0;

  constructor(mats: Mats) {
    this.bird = new PenguinView(mats, 0);
    this.bird.root.rotation.y = 0;
    this.root.add(this.bird.root);
    const gloss = mats.get('gloss');
    const b = new Build();
    b.add(gloss, box(0.86, 0.58, 0.42, 0.1), '#262b40');
    b.add(gloss, box(0.88, 0.14, 0.44, 0.05), '#c9d2ea', [0, 0.24, 0]);
    b.add(gloss, cyl(0.24, 0.27, 0.34, 26), '#3a4160', [0, -0.03, 0.34], [PI / 2, 0, 0]);
    b.add(mats.get('gold'), cyl(0.28, 0.28, 0.06, 26), '#ffc04a', [0, -0.03, 0.5], [PI / 2, 0, 0]);
    b.add(gloss, ball(0.2, 20, 12), '#7fb6ff', [0, -0.03, 0.48], [0, 0, 0], [1, 1, 0.4]);
    // the flash: a dish with a bulb in it, as in the old films
    b.add(gloss, cyl(0.03, 0.03, 0.44, 8), '#c9d2ea', [0.36, 0.42, 0]);
    b.add(gloss, new THREE.SphereGeometry(0.3, 24, 10, 0, PI * 2, 0, PI * 0.42).rotateX(-PI / 2), '#eef2ff', [0.36, 0.72, 0.22]);
    b.add(mats.get('glow'), ball(0.1, 12, 8), '#fff6d8', [0.36, 0.72, 0.06]);
    b.into(this.camera);
    this.camera.position.set(0, 1.42, 0.98);
    this.camera.visible = false;
    const s = new Build();
    s.add(mats.get('wood'), cyl(0.045, 0.045, 2.5, 10), '#c8924e', [0, 1.45, 0]);
    s.add(mats.get('gloss'), box(0.86, 0.12, 0.2, 0.05), '#d42a3c', [0, 0.27, 0]);
    s.add(mats.get('cloth', 0.4), box(0.82, 0.3, 0.16, 0.04), (_x, y, _z, c) => c.set('#e8c878').multiplyScalar(0.7 + y), [0, 0.13, 0]);
    s.into(this.broom);
    this.broom.position.set(0.42, 0, 0.95);
    // the card in its hat
    const card = canvasTex(256, 96, (g, w, h) => {
      g.fillStyle = '#fff6e6';
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#d42a3c';
      g.fillRect(0, 0, w, 14);
      g.fillStyle = '#20243a';
      g.font = `700 58px ${FONT_FUN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('PRESSE', w / 2, h / 2 + 10);
    });
    // (the same on both sides: it's also seen from behind)
    const paper = new THREE.MeshStandardMaterial({ map: card, roughness: 0.7 });
    const plaque = new THREE.Group();
    for (const turn of [0, PI]) {
      const side = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.24), paper);
      side.rotation.y = turn;
      side.position.z = turn ? -0.004 : 0.004;
      plaque.add(side);
    }
    plaque.position.set(0.2, 2.56, 0.56);
    plaque.rotation.set(-0.35, 0.2, 0.22);
    this.root.add(this.camera, this.broom, plaque);
    this.root.name = 'press';
  }

  /** It's there now, whatever it was on its way to. */
  place(x: number, z: number, turn: number): void {
    this.going = null;
    this.root.position.x = x;
    this.root.position.z = z;
    this.root.rotation.set(0, turn, 0);
  }
  /** Waddles there (its place in the parent), and then turns that way. */
  walk(x: number, z: number, secs: number, turn: number): void {
    this.going = { from: this.root.position.clone(), to: new THREE.Vector3(x, this.root.position.y, z), t: 0, secs, turn };
  }
  /** The camera jumps a little when it goes off. */
  click(): void {
    this.kick = 1;
  }
  private kick = 0;
  /** Very politely. */
  thank(): void {
    this.bow = 3;
  }

  update(dt: number): void {
    if (dt <= 0 || !this.root.visible) return;
    this.t += dt;
    const g = this.look;
    g.vz = this.marching;
    const go = this.going;
    if (go) {
      go.t += dt;
      const k = Math.min(1, go.t / go.secs);
      this.root.position.lerpVectors(go.from, go.to, k);
      this.root.rotation.y = Math.atan2(go.to.x - go.from.x, go.to.z - go.from.z);
      g.vz = 2.4;
      if (k >= 1) {
        this.going = null;
        this.root.rotation.y = go.turn;
      }
    }
    this.bow = Math.max(0, this.bow - dt);
    g.tired = this.bow;
    this.broom.rotation.set(0.16, 0, Math.sin(this.t * 5.2) * 0.3 * this.sweeping);
    this.broom.position.x = 0.42 + Math.sin(this.t * 5.2) * 0.26 * this.sweeping;
    this.kick = Math.max(0, this.kick - dt * 5);
    this.camera.position.set(0, 1.42 + Math.sin(this.t * 2.6) * 0.012 + this.kick * 0.09, 0.98);
    this.camera.rotation.x = -this.kick * 0.2;
    this.bird.update(dt, g, this.eyes.x, this.eyes.z);
    this.camera.updateWorldMatrix(true, false);
    this.camera.localToWorld(this.flash.set(0.36, 0.72, 0.3));
  }
}
