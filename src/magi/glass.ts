import * as THREE from 'three';
import { quality } from '../engine/gfx/quality.ts';
import { revive } from '../engine/gfx/revive.ts';
import { studio } from '../engine/gfx/studio.ts';
import type { Stage } from '../engine/stage.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE GLASS. A see-through 3D scene in front of the whole show: the TV's picture
//  is the plane z = 0 (19.2 × 10.8 units: one unit is a hundred of the frame's
//  pixels), and the family sits out where z is large. Things thrown at the TV fly
//  through it, land on it and throw real shadows on whatever is being shown.
//
//  It has a WebGL canvas of its own, because the show's canvas lies below the
//  slides and the boards. It's only there while there's something in it.
// ─────────────────────────────────────────────────────────────────────────────

export const WIDE = 19.2;
export const HIGH = 10.8;
/** From the middle to the window's edge: further than the picture's, on a screen that isn't 16:9. */
export const EDGE = { x: WIDE / 2, y: HIGH / 2 };
/** How far the camera is from the picture. */
export const FAR = 17;

export class Glass {
  readonly canvas = document.createElement('canvas');
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(36, 16 / 9, 0.5, 60);
  /** The lamp: up to the left, on the family's side. */
  readonly lamp = new THREE.DirectionalLight('#fff6e8', 2.5);
  /** Shadows on the picture. */
  readonly pane: THREE.Mesh<THREE.PlaneGeometry, THREE.ShadowMaterial>;
  /** Whoever needs it to be drawn. */
  private readonly users = new Set<object>();
  private readonly room: THREE.WebGLRenderTarget;

  constructor(private readonly stage: Stage) {
    this.canvas.className = 'magi-glass';
    this.renderer = new THREE.WebGLRenderer({ canvas: this.canvas, alpha: true, antialias: true, powerPreference: 'high-performance' });
    const r = this.renderer;
    r.setClearColor(0x000000, 0);
    r.toneMapping = THREE.NeutralToneMapping;
    r.shadowMap.enabled = true;
    r.shadowMap.type = THREE.PCFShadowMap;
    this.room = studio(r);
    this.scene.environment = this.room.texture;
    this.scene.environmentIntensity = 0.42;
    this.scene.add(new THREE.HemisphereLight('#dfe8ff', '#5a4a6a', 0.9));
    const l = this.lamp;
    l.position.set(-6.5, 9.5, 14);
    l.castShadow = true;
    l.shadow.mapSize.setScalar(2048);
    l.shadow.radius = 5;
    l.shadow.bias = -0.0006;
    l.shadow.normalBias = 0.03;
    Object.assign(l.shadow.camera, { left: -15, right: 15, top: 11, bottom: -11, near: 1, far: 40 });
    this.scene.add(l, l.target);
    this.pane = new THREE.Mesh(new THREE.PlaneGeometry(40, 30), new THREE.ShadowMaterial({ opacity: 0.42, depthWrite: false }));
    this.pane.receiveShadow = true;
    // (on top of the frost and the cream too)
    this.pane.position.z = 0.03;
    this.pane.renderOrder = -4;
    this.scene.add(this.pane);
    this.canvas.hidden = true;
    // (if the graphics card gives up, a canvas without a picture is white)
    this.canvas.addEventListener('webglcontextlost', () => (this.canvas.style.visibility = 'hidden'));
    this.canvas.addEventListener('webglcontextrestored', () => {
      revive(r);
      this.canvas.style.visibility = '';
    });
    stage.onResize.add(() => this.resize());
    this.resize();
  }

  /** `who` needs the glass (or is done with it). */
  use(who: object, on: boolean): void {
    if (on) this.users.add(who);
    else this.users.delete(who);
    this.canvas.hidden = this.users.size === 0;
  }
  get inUse(): boolean {
    return this.users.size > 0;
  }

  resize(): void {
    const [w, h] = [window.innerWidth, window.innerHeight];
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, quality.tier.maxRatio, Math.sqrt(quality.tier.maxPixels / (w * h)) || 1));
    this.renderer.setSize(w, h);
    const c = this.camera;
    c.aspect = w / h;
    // whatever shape the window has, the frame is 19.2 × 10.8 units in the middle of it
    c.fov = THREE.MathUtils.radToDeg(2 * Math.atan(h / this.stage.scale / 200 / FAR));
    c.position.set(0, 0, FAR);
    c.updateProjectionMatrix();
    EDGE.x = w / this.stage.scale / 200;
    EDGE.y = h / this.stage.scale / 200;
  }

  draw(): void {
    if (this.users.size) this.renderer.render(this.scene, this.camera);
  }

  /** From a place on the screen (0–1 from the top left) to the picture's plane. */
  static at(u: number, v: number, z = 0): THREE.Vector3 {
    return new THREE.Vector3((u - 0.5) * WIDE, (0.5 - v) * HIGH, z);
  }

  /** Compile the shaders for something before it's needed. */
  async prepare(thing: THREE.Object3D): Promise<void> {
    try {
      await this.renderer.compileAsync(thing, this.camera, this.scene);
    } catch {
      /* then it's compiled when it's shown */
    }
  }
}
