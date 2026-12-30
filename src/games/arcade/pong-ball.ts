import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  The ball in Pong-krigen. It's what everybody looks for all the time, so it
//  has a colour nothing else in the hall has, a dark edge that cuts it out of
//  whatever is behind it, and a bright ring on the floor that follows it.
// ─────────────────────────────────────────────────────────────────────────────

const LIME = '#e4ff2e';
const GOLD = '#ffb300';
/** How much bigger than the ball the edge and the ring are. */
const EDGE = 1.2;
const RING = 1.62;

const ball = new THREE.SphereGeometry(1, 36, 24);
/** The same ball, darker towards the bottom: it shines by itself, and would look like a flat coin without. */
const round = (() => {
  const g = ball.clone();
  const n = g.attributes.normal;
  const c = new Float32Array(n.count * 3);
  for (let i = 0; i < n.count; i++) c.fill(0.5 + 0.5 * THREE.MathUtils.smoothstep(n.getY(i) - 0.45 * n.getZ(i), -0.7, 0.75), i * 3, i * 3 + 3);
  g.setAttribute('color', new THREE.BufferAttribute(c, 3));
  return g;
})();
const flat = new THREE.PlaneGeometry(2, 2).rotateX(-Math.PI / 2);
let ringTex: THREE.CanvasTexture | null = null;

/** A sharp ring with a soft glow inside and outside it. */
function ringTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const g = c.getContext('2d')!;
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  for (const [at, a] of [[0, 0.5], [0.45, 0.34], [0.7, 0.2], [0.74, 1], [0.86, 1], [0.9, 0.24], [1, 0]]) gr.addColorStop(at, `rgba(255,255,255,${a})`);
  g.fillStyle = gr;
  g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c);
  t.anisotropy = 8;
  return t;
}

export class PongBall {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly core: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly edge: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly glint: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly ring: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private dark = false;
  private light = 1;
  private readonly gold: boolean;

  constructor(gold: boolean) {
    this.gold = gold;
    this.core = new THREE.Mesh(round, new THREE.MeshBasicMaterial({ vertexColors: true }));
    this.glint = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    this.glint.position.set(0, 0.84, -0.36);
    this.glint.scale.set(0.34, 0.12, 0.2);
    this.glint.rotation.x = -0.4;
    this.edge = new THREE.Mesh(ball, new THREE.MeshBasicMaterial({ color: '#05030d', side: THREE.BackSide }));
    this.edge.scale.setScalar(EDGE);
    this.ring = new THREE.Mesh(flat, new THREE.MeshBasicMaterial({ map: (ringTex ??= ringTexture()), transparent: true, depthWrite: false }));
    this.ring.renderOrder = 3;
    this.core.castShadow = true;
    this.edge.userData.noShadow = this.ring.userData.noShadow = this.glint.userData.noShadow = true;
    this.body.add(this.core, this.edge, this.glint);
    this.root.add(this.body, this.ring);
    this.dress(false, 1);
  }

  get visible(): boolean {
    return this.root.visible;
  }
  set visible(on: boolean) {
    this.root.visible = on;
  }

  /** On the oldest computers the table is light: there the ball is dark. `glow` = how much light the graphics can make. */
  dress(dark: boolean, glow: number): void {
    this.dark = dark;
    this.light = dark ? 1 : 1 + 0.75 * glow;
    this.edge.material.color.set(dark ? '#ffffff' : '#05030d');
    this.glint.visible = !dark;
    this.paint(false);
  }

  private paint(hot: boolean): void {
    const c = this.dark ? '#08060f' : this.gold ? GOLD : LIME;
    this.core.material.color.set(c).multiplyScalar(this.light);
    this.ring.material.color.set(this.dark ? '#08060f' : hot ? '#ff7a1f' : c).multiplyScalar(this.dark ? 1 : 0.55 + 0.6 * this.light);
  }

  /** Where it is, how big, and which way it's going (stretched along its path when it's fast). */
  place(x: number, y: number, z: number, r: number, vx: number, vz: number, hot: boolean, time: number): void {
    const s = this.gold ? r * (1 + Math.sin(time * 5) * 0.06) : r;
    const k = Math.min(0.34, Math.hypot(vx, vz) * 0.011);
    this.body.position.set(x, y, z);
    this.body.rotation.y = -Math.atan2(vz, vx);
    this.body.scale.set(s * (1 + k), s * (1 - k * 0.3), s * (1 - k * 0.3));
    this.ring.position.set(x, 0.07, z);
    this.ring.scale.setScalar(r * RING * (1.12 + Math.sin(time * 5) * 0.05));
    this.paint(hot);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const m of [this.core, this.edge, this.glint, this.ring]) m.material.dispose();
  }
}
