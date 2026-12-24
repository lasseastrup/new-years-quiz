import * as THREE from 'three';
import { clamp, lerp, rand } from '../../engine/util.ts';
import { FONT_FUN, disposeObject } from '../../engine/textures.ts';
import { Bag, ball, cone, cyl, pill, plate, ring, taper, type Kind } from '../../figures/shapes.ts';
import { canvasTex } from '../../games/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurt's mother: an old beige terminal with curlers, reading glasses and pearls.
//  She is filmed by the phone in her own hand, so the camera is much too close,
//  upside down, or behind a finger. All of it is drawn into a picture of its own
//  (`texture`) that is shown on the giant phone.
// ─────────────────────────────────────────────────────────────────────────────

const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
const BEIGE = '#d9c9a2';
const SKIRT = '#b8486e';

export type MotherFace = 'open' | 'happy' | 'blink' | 'wow' | 'kiss';

export class MotherCam {
  /** The picture she sends: 540 × 1080. */
  readonly target = new THREE.WebGLRenderTarget(540, 1080, { type: THREE.HalfFloatType, samples: 4 });
  readonly scene = new THREE.Scene();
  readonly cam = new THREE.PerspectiveCamera(74, 0.5, 0.05, 40);
  /** 0 = at arm's length, 1 = with an eye right in the lens. */
  near = 1;
  /** The phone turned in her hand (radians). */
  roll = 0;
  /** A finger over the lens, 0–1. */
  thumb = 0;
  /** The photo she holds up: 0 = down, 1 = in front of the lens. */
  photo = 0;
  /** How much she shakes. */
  shake = 1;
  face: MotherFace = 'open';
  /** How open her mouth is, 0–1. */
  mouth = 0;
  private t = rand(0, 50);
  private blink = 2;
  private readonly head = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly hand = new THREE.Group();
  private readonly ears = new THREE.Group();
  private readonly finger = new THREE.Group();
  private readonly print = new THREE.Group();
  private readonly pendulum = new THREE.Group();
  private readonly faceCanvas = document.createElement('canvas');
  private readonly faceTex: THREE.CanvasTexture;
  private readonly photos: THREE.CanvasTexture[];
  private readonly sheet: THREE.MeshBasicMaterial;
  private drawn = '';

  constructor(captions: string[]) {
    this.faceCanvas.width = 72;
    this.faceCanvas.height = 56;
    this.faceTex = new THREE.CanvasTexture(this.faceCanvas);
    this.faceTex.colorSpace = THREE.SRGBColorSpace;
    this.faceTex.magFilter = THREE.NearestFilter;
    this.faceTex.minFilter = THREE.LinearFilter;
    this.faceTex.generateMipmaps = false;
    this.scene.background = new THREE.Color('#6d3a4c');
    this.scene.add(new THREE.HemisphereLight('#fff2dc', '#7a4458', 1.7));
    const lamp = new THREE.DirectionalLight('#ffe2b0', 2.3);
    lamp.position.set(-3, 4, 5);
    this.scene.add(lamp);
    this.room();
    this.mother();
    this.scene.add(this.cam);
    this.photos = captions.map((c, i) => babyPhoto(i, c));
    this.sheet = new THREE.MeshBasicMaterial({ map: this.photos[0], color: '#c9c2ba' });
    this.props();
    this.draw();
  }

  /** Which of the photos she's holding up. */
  show(i: number): void {
    this.sheet.map = this.photos[i % this.photos.length];
  }
  /** The filter with cat ears that she doesn't know is on. */
  set cat(on: boolean) {
    this.ears.visible = on;
  }

  private mat = (k: Kind): THREE.Material =>
    k === 'metal'
      ? new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.35 })
      : k === 'glow'
        ? new THREE.MeshBasicMaterial({ vertexColors: true })
        : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.62 });

  // ── her living room ──

  private room(): void {
    const wall = canvasTex(1024, 1024, (g) => {
      g.fillStyle = '#d99a6c';
      g.fillRect(0, 0, 1024, 1024);
      for (let x = 0; x < 9; x++) {
        g.fillStyle = x % 2 ? '#cf8a5e' : '#e3aa7e';
        g.fillRect(x * 128 - 30, 0, 60, 1024);
      }
      for (let y = 0; y < 9; y++) for (let x = 0; x < 9; x++) {
        const cx = x * 128 + 64 + (y % 2) * 64;
        const cy = y * 122 + 50;
        g.fillStyle = '#a8493f';
        for (let k = 0; k < 6; k++) {
          g.beginPath();
          g.ellipse(cx + Math.cos(k * 1.047) * 18, cy + Math.sin(k * 1.047) * 18, 13, 9, k * 1.047, 0, 7);
          g.fill();
        }
        g.fillStyle = '#ffd98a';
        g.beginPath();
        g.arc(cx, cy, 10, 0, 7);
        g.fill();
        g.fillStyle = '#6f7d3c';
        g.beginPath();
        g.ellipse(cx + 26, cy + 34, 16, 7, 0.8, 0, 7);
        g.fill();
      }
    });
    const back = new THREE.Mesh(new THREE.PlaneGeometry(13, 13), new THREE.MeshStandardMaterial({ map: wall, roughness: 0.95 }));
    back.position.set(0, 0.5, -4.2);
    this.scene.add(back);
    // Kurt, in a gold frame
    const kurt = canvasTex(256, 320, (g, w, h) => {
      const s = g.createLinearGradient(0, 0, 0, h);
      s.addColorStop(0, '#9fd3ff');
      s.addColorStop(1, '#5f8be0');
      g.fillStyle = s;
      g.fillRect(0, 0, w, h);
      g.fillStyle = '#eef3ff';
      g.beginPath();
      g.roundRect(48, 84, 160, 128, 34);
      g.roundRect(82, 224, 92, 100, 26);
      g.fill();
      g.fillStyle = '#16112e';
      g.beginPath();
      g.roundRect(64, 100, 128, 94, 22);
      g.fill();
      g.strokeStyle = g.fillStyle = '#3df5ff';
      g.lineWidth = 7;
      g.lineCap = 'round';
      g.beginPath();
      g.ellipse(104, 136, 8, 13, 0, 0, 7);
      g.fill();
      g.beginPath();
      g.ellipse(152, 136, 8, 13, 0, 0, 7);
      g.fill();
      g.beginPath();
      g.arc(128, 150, 24, 0.4, Math.PI - 0.4);
      g.stroke();
      // student cap: she's so proud
      g.fillStyle = '#fff';
      g.beginPath();
      g.ellipse(128, 74, 82, 24, 0, 0, 7);
      g.fill();
      g.fillStyle = '#b3122e';
      g.fillRect(62, 78, 132, 18);
      g.fillStyle = '#16112e';
      g.beginPath();
      g.ellipse(128, 100, 58, 11, 0, 0, Math.PI);
      g.fill();
    });
    const pic = new THREE.Mesh(new THREE.PlaneGeometry(1.5, 1.9), new THREE.MeshStandardMaterial({ map: kurt, roughness: 0.5 }));
    pic.position.set(-1.75, 2.35, -4.05);
    pic.rotation.z = 0.05;
    this.scene.add(pic);

    const b = new Bag();
    for (const [w, h, x, y] of [[1.8, 0.16, 0, 1.02], [1.8, 0.16, 0, -1.02], [0.16, 2.2, 0.82, 0], [0.16, 2.2, -0.82, 0]] as const) {
      b.add(new THREE.BoxGeometry(w, h, 0.14), '#d9a53a', [-1.75 + x - y * 0.05, 2.35 + y + x * 0.05, -4.0], [0, 0, 0.05], 1, 'metal');
    }
    // the armchair with a doily, a floor lamp with fringes, a plant
    b.add(new THREE.CapsuleGeometry(1.45, 1.5, 8, 24), '#5c6f3e', [0, -0.7, -1.9], [0, 0, 0], [1.25, 1, 0.45]);
    b.add(ball(0.62), '#4e6034', [-2.0, -1.2, -1.2], [0, 0, 0], [1, 1.5, 1.6]);
    b.add(ball(0.62), '#4e6034', [2.0, -1.2, -1.2], [0, 0, 0], [1, 1.5, 1.6]);
    b.add(cyl(0.05, 0.05, 5, 8), '#8a5a2c', [2.55, 0.2, -3]);
    b.add(cyl(0.95, 0.5, 0.95, 24, true), '#ffe0a0', [2.55, 2.4, -3], [0, 0, 0], 1, 'glow');
    for (let i = 0; i < 22; i++) {
      const a = (i / 22) * Math.PI * 2;
      b.add(pill(0.025, 0.2, 5), '#c9507a', [2.55 + Math.cos(a) * 0.94, 1.82, -3 + Math.sin(a) * 0.94]);
    }
    for (let i = 0; i < 9; i++) {
      const a = (i / 9) * Math.PI * 2;
      b.add(taper([[0, 0, 0], [Math.cos(a) * 0.4, 0.8, Math.sin(a) * 0.3], [Math.cos(a) * 1.0, 0.95 - (i % 3) * 0.2, Math.sin(a) * 0.6]], [0.09, 0.13, 0.01], 6, 8), i % 2 ? '#3f7d3a' : '#57a04a', [-2.9, -0.6, -3.1]);
    }
    b.add(cyl(0.34, 0.46, 0.7, 18), '#c4623a', [-2.9, -0.9, -3.1]);
    // a cuckoo clock
    b.add(new THREE.BoxGeometry(0.95, 1.05, 0.4), '#7a4a24', [1.05, 2.65, -3.95]);
    b.add(cone(0.95, 0.75, 4), '#5b3417', [1.05, 3.5, -3.95], [0, Math.PI / 4, 0], [1, 1, 0.5]);
    b.add(cyl(0.34, 0.34, 0.06, 24), '#fff3d6', [1.05, 2.62, -3.72], [Math.PI / 2, 0, 0]);
    b.add(new THREE.BoxGeometry(0.05, 0.26, 0.04), '#1d1020', [1.05, 2.73, -3.67]);
    b.add(new THREE.BoxGeometry(0.2, 0.05, 0.04), '#1d1020', [1.13, 2.62, -3.67]);
    this.scene.add(...b.build(this.mat));
    const p = new Bag();
    p.add(new THREE.BoxGeometry(0.04, 0.9, 0.03), '#c99a3c', [0, -0.45, 0]);
    p.add(cyl(0.15, 0.15, 0.05, 18), '#ffcf5a', [0, -0.95, 0], [Math.PI / 2, 0, 0], 1, 'metal');
    this.pendulum.add(...p.build(this.mat));
    this.pendulum.position.set(1.05, 2.15, -3.75);
    this.scene.add(this.pendulum);
  }

  // ── herself ──

  private mother(): void {
    const h = new Bag();
    // a terminal from the eighties: a deep box that narrows towards the back
    const box = (w: number, ht: number, d: number, r: number) => plate((s) => {
      const x = w / 2;
      const y = ht / 2;
      s.moveTo(-x + r, -y);
      s.lineTo(x - r, -y);
      s.quadraticCurveTo(x, -y, x, -y + r);
      s.lineTo(x, y - r);
      s.quadraticCurveTo(x, y, x - r, y);
      s.lineTo(-x + r, y);
      s.quadraticCurveTo(-x, y, -x, y - r);
      s.lineTo(-x, -y + r);
      s.quadraticCurveTo(-x, -y, -x + r, -y);
    }, d, 0.06);
    h.add(box(2.36, 1.95, 0.5, 0.3), BEIGE, [0, 0, 0.12]);
    h.add(box(2.0, 1.65, 0.8, 0.3), '#c9b78c', [0, 0, -0.5]);
    h.add(box(2.02, 1.5, 0.1, 0.26), '#a8946a', [0, 0.08, 0.42]);
    // a disk drive under the screen, with a disk she forgot
    h.add(new THREE.BoxGeometry(0.72, 0.07, 0.05), '#2a221c', [0.52, -0.83, 0.42]);
    h.add(new THREE.BoxGeometry(0.5, 0.045, 0.16), '#3a62c8', [0.52, -0.83, 0.46]);
    h.add(ball(0.045, 10, 8), '#7dff6a', [-0.85, -0.83, 0.42], [0, 0, 0], 1, 'glow');
    // the same ears and the same antenna as her son
    for (const x of [-1, 1]) {
      h.add(cyl(0.3, 0.24, 0.22, 20), '#b59f70', [x * 1.27, 0.05, 0], [0, 0, Math.PI / 2], 1, 'metal');
      // earrings: floppy disks
      h.add(cyl(0.012, 0.012, 0.22, 6), '#e8c45a', [x * 1.36, -0.32, 0.06], [0, 0, 0], 1, 'metal');
      h.add(new THREE.BoxGeometry(0.34, 0.34, 0.03), '#22222a', [x * 1.36, -0.58, 0.06], [0, x * 0.4, 0]);
      h.add(new THREE.BoxGeometry(0.17, 0.12, 0.04), '#c9ced8', [x * 1.36, -0.48, 0.062], [0, x * 0.4, 0], 1, 'metal');
      h.add(new THREE.BoxGeometry(0.22, 0.13, 0.036), '#f7e9c8', [x * 1.36, -0.66, 0.062], [0, x * 0.4, 0]);
    }
    h.add(cyl(0.03, 0.02, 0.5, 8), '#b59f70', [0.62, 1.42, -0.05], [0, 0, -0.35], 1, 'metal');
    h.add(ball(0.12), '#ff9ad0', [0.72, 1.7, -0.05], [0, 0, 0], 1, 'glow');
    // curlers
    const hair = '#c3bccd';
    h.add(ball(1), hair, [0, 0.92, -0.2], [0, 0, 0], [1.12, 0.36, 0.68]);
    const rolls: [number, number, number, number][] = [[-0.86, 1.17, 0.2, 0.42], [0, 1.4, 0.26, 0], [0.86, 1.17, 0.2, -0.42], [-0.46, 1.66, -0.24, 0.2], [0.46, 1.66, -0.24, -0.2]];
    rolls.forEach(([x, y, z, r], i) => {
      const tint = ['#ff6fa8', '#62cfe8', '#ffc94a', '#8fe07a', '#c78bff'][i];
      h.add(cyl(0.27, 0.27, 0.7, 20), tint, [x, y, z], [0, 0, Math.PI / 2 + r]);
      // what's inside a curler, seen from the ends
      h.add(cyl(0.17, 0.17, 0.72, 14), '#5a3350', [x, y, z], [0, 0, Math.PI / 2 + r]);
      for (const k of [-0.12, 0.12]) h.add(ring(0.275, 0.055, 22, 8), hair, [x + Math.cos(r) * k, y + Math.sin(r) * k, z], [0, Math.PI / 2, r]);
      h.add(cyl(0.022, 0.022, 0.86, 6), '#f2e8d8', [x, y + 0.02, z + 0.3], [0, 0, Math.PI / 2 + r]);
    });
    // reading glasses, far down, on a chain of beads
    for (const x of [-1, 1]) {
      h.add(ring(0.36, 0.045, 30, 8), '#d32a55', [x * 0.46, 0.14, 0.72], [0, 0, 0], [1.08, 0.86, 1]);
      h.add(taper([[0, 0, 0], [0.13, 0.1, 0], [0.24, 0.26, -0.03]], [0.05, 0.045, 0.012], 8, 6), '#d32a55', [x * 0.76, 0.34, 0.72], [0, x < 0 ? Math.PI : 0, 0]);
      h.add(cyl(0.025, 0.025, 0.72, 6), '#d32a55', [x * 1.02, 0.24, 0.42], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 9; i++) {
        const k = i / 8;
        h.add(ball(0.036, 8, 6), i % 2 ? '#ffd766' : '#ff9ad0', [x * (1.02 + Math.sin(k * Math.PI) * 0.16), 0.2 - Math.sin(k * 1.9) * 0.95, 0.1 + 0.3 * (1 - k)], [0, 0, 0], 1, 'metal');
      }
    }
    h.add(taper([[-0.1, 0, 0], [0, 0.05, 0.03], [0.1, 0, 0]], [0.03, 0.035, 0.03], 8, 6), '#d32a55', [0, 0.2, 0.73]);
    this.head.add(...h.build(this.mat));

    // the screen bulges, as they did
    const glass = new THREE.PlaneGeometry(1.86, 1.36, 14, 10);
    const p = glass.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i) / 0.93;
      const y = p.getY(i) / 0.68;
      p.setZ(i, 0.14 * (1 - x * x) * (1 - y * y));
    }
    const screen = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ map: this.faceTex, color: new THREE.Color(0.95, 0.95, 0.95) }));
    screen.position.set(0, 0.08, 0.545);
    const shine = canvasTex(128, 96, (g) => {
      const s = g.createLinearGradient(0, 0, 128, 96);
      s.addColorStop(0, 'rgba(255,255,255,.34)');
      s.addColorStop(0.3, 'rgba(255,255,255,.1)');
      s.addColorStop(0.34, 'rgba(255,255,255,0)');
      g.fillStyle = s;
      g.fillRect(0, 0, 128, 96);
    });
    const gloss = new THREE.Mesh(glass, new THREE.MeshBasicMaterial({ map: shine, transparent: true, depthWrite: false }));
    gloss.position.copy(screen.position).setZ(0.552);
    this.head.add(screen, gloss);

    // cat ears, whiskers and a pink nose – from the phone, not from her
    const c = new Bag();
    for (const x of [-1, 1]) {
      c.add(cone(0.5, 0.95, 4), '#ff8fc4', [x * 0.82, 1.62, 0.35], [0, Math.PI / 4, -x * 0.28], [1, 1, 0.55]);
      c.add(cone(0.3, 0.6, 4), '#fff0f8', [x * 0.82, 1.56, 0.56], [0, Math.PI / 4, -x * 0.28], [1, 1, 0.4]);
      for (const k of [-1, 0, 1]) c.add(taper([[0, 0, 0], [0.35, k * 0.08, 0.06], [0.72, k * 0.24, 0]], [0.028, 0.022, 0.008], 6, 8), '#ffffff', [x * 0.62, -0.18, 0.72], [0, x < 0 ? Math.PI : 0, 0], 1, 'glow');
      c.add(ball(0.17), '#ff6fae', [x * 0.72, -0.12, 0.62], [0, 0, 0], [1, 0.7, 0.3], 'glow');
    }
    c.add(ball(0.12), '#ff4f98', [0, -0.05, 0.78], [0, 0, 0], [1.25, 0.9, 0.8]);
    this.ears.add(...c.build(this.mat));
    this.ears.visible = false;
    this.head.add(this.ears);

    // her best dress, a shawl, and pearls
    const cloth = canvasTex(512, 512, (g) => {
      g.fillStyle = SKIRT;
      g.fillRect(0, 0, 512, 512);
      for (let i = 0; i < 60; i++) {
        const x = ((i * 137) % 512) + (i % 3) * 8;
        const y = (i * 211) % 512;
        g.fillStyle = ['#ffe3a8', '#ffd0e0', '#ffffff'][i % 3];
        for (let k = 0; k < 5; k++) {
          g.beginPath();
          g.arc(x + Math.cos(k * 1.257) * 11, y + Math.sin(k * 1.257) * 11, 8, 0, 7);
          g.fill();
        }
        g.fillStyle = '#e0a020';
        g.beginPath();
        g.arc(x, y, 6, 0, 7);
        g.fill();
      }
    }, { repeat: [2, 1] });
    const dress = new THREE.Mesh(new THREE.CapsuleGeometry(0.95, 1.5, 10, 28), new THREE.MeshStandardMaterial({ map: cloth, roughness: 0.8 }));
    dress.scale.set(1.12, 1, 0.8);
    dress.position.y = -2.72;
    const d = new Bag();
    d.add(cyl(0.28, 0.24, 0.5, 18), (_x, y, _z, c2) => c2.set(Math.sin(y * 60) > 0 ? '#a8946a' : '#8d7a54'), [0, -1.2, -0.1]);
    for (let i = 0; i < 25; i++) {
      const a = (i / 24) * Math.PI * 2;
      d.add(ball(0.082, 12, 9), '#fbf4e6', [Math.sin(a) * 0.62, -1.62 - Math.max(0, Math.cos(a)) * 0.3 + (1 - Math.max(0, Math.cos(a))) * 0.1, 0.02 + Math.cos(a) * 0.74], [0, 0, 0], 1, 'metal');
    }
    for (const x of [-1, 1]) {
      d.add(taper([[0, 0, -0.2], [0.55, -0.1, 0.1], [0.62, -0.8, 0.42], [0.2, -1.5, 0.62]], [0.36, 0.42, 0.36, 0.2], 14, 14), (px, y, _z, c2) => c2.set(Math.sin(y * 24 + px * 8) > 0.2 ? '#8b78b8' : '#a08dcb'), [x * 0.42, -1.72, 0], [0, x < 0 ? Math.PI * 0 : 0, 0], [x, 1, 1]);
    }
    this.body.add(dress, ...d.build(this.mat));

    // the hand that isn't holding the phone
    const w = new Bag();
    w.add(taper([[0, -1.5, -0.3], [0.1, -0.9, 0.1], [0, -0.28, 0.12]], [0.15, 0.15, 0.14], 12, 12), (_x, y, _z, c2) => c2.set(Math.sin(y * 42) > 0 ? '#a8946a' : '#8d7a54'), [0, 0, 0]);
    w.add(ball(0.27), BEIGE, [0, 0, 0.12], [0, 0, 0], [1, 1.05, 0.6]);
    for (let i = 0; i < 4; i++) {
      const x = (i - 1.5) * 0.14;
      w.add(pill(0.068, 0.24, 10), BEIGE, [x * 1.2, 0.36 - Math.abs(x) * 0.25, 0.14], [0, 0, -x * 0.9]);
      w.add(ball(0.06, 10, 8), '#e02650', [x * 1.42, 0.5 - Math.abs(x) * 0.26, 0.18], [0, 0, 0], [0.85, 1.1, 0.5]);
    }
    w.add(pill(0.075, 0.2, 10), BEIGE, [-0.32, 0.02, 0.16], [0, 0, 0.95]);
    this.hand.add(...w.build(this.mat));
    this.scene.add(this.head, this.body, this.hand);
  }

  /** What can get between her and the lens. */
  private props(): void {
    const f = new Bag();
    f.add(new THREE.CapsuleGeometry(0.17, 0.5, 10, 20), '#cdb98c', [0, -0.22, 0]);
    f.add(ball(0.12), '#d61f4a', [0, 0.1, 0.1], [0.25, 0, 0], [0.95, 1.25, 0.55]);
    this.finger.add(...f.build(this.mat));
    this.cam.add(this.finger);

    const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.88, 1.09), this.sheet);
    const g = new Bag();
    for (const x of [-1, 1]) {
      g.add(new THREE.CapsuleGeometry(0.066, 0.3, 8, 14), BEIGE, [x * 0.46, -0.42, 0.05], [0, 0, x * 0.9]);
      g.add(ball(0.045), '#e02650', [x * 0.33, -0.315, 0.1], [0, 0, x * 0.9], [0.8, 1.2, 0.5]);
    }
    this.print.add(paper, ...g.build(this.mat));
    this.print.position.z = -1.25;
    this.cam.add(this.print);
  }

  // ── every frame ──

  update(dt: number, renderer: THREE.WebGLRenderer): void {
    this.t += dt;
    const t = this.t;
    this.blink -= dt;
    if (this.blink < -0.13) this.blink = rand(1.6, 4);
    const S = Math.sin;
    // an old hand
    const j = 0.028 + 0.055 * this.shake;
    const jx = (S(t * 7.3) + S(t * 11.9 + 1) * 0.6 + S(t * 2.1) * 1.6) * j;
    const jy = (S(t * 8.1 + 2) + S(t * 13.3) * 0.5 + S(t * 1.7 + 1) * 1.5) * j;
    const n = clamp(this.near);
    // far: head and shoulders; near: one eye and the rim of her glasses
    this.cam.position.set(lerp(0.12, 0.42, n) + jx, lerp(0.16, 0.22, n) + jy, lerp(4.75, 1.5, n));
    this.cam.rotation.set(lerp(-0.075, -0.03, n) + jy * 0.25, lerp(0.02, -0.04, n) + jx * 0.25, this.roll + S(t * 1.3) * 0.045 * this.shake);
    this.head.rotation.set(S(t * 1.1) * 0.05 + (this.mouth * 0.09), S(t * 0.8) * 0.12, S(t * 1.45) * 0.06 + S(t * 9) * this.mouth * 0.025);
    this.head.position.set(S(t * 0.9) * 0.04, Math.abs(S(t * 4.5)) * 0.05 * this.mouth, 0);
    this.body.rotation.z = S(t * 0.9 + 0.4) * 0.03;
    this.hand.position.set(-1.28 + S(t * 0.7) * 0.05, this.waving ? -1.05 : -2.7, 0.85);
    this.hand.rotation.z = this.waving ? S(t * 8) * 0.34 : 0.1;
    this.pendulum.rotation.z = S(t * 3.1) * 0.3;
    this.finger.position.set(lerp(0.62, 0.05, this.thumb), lerp(-0.62, -0.03, this.thumb) + S(t * 6) * 0.01, -0.42);
    this.finger.rotation.z = 0.65;
    this.finger.visible = this.thumb > 0.01;
    this.print.position.set(S(t * 5) * 0.014, lerp(-1.75, 0.13, this.photo) + S(t * 7.7) * 0.012, -1.25);
    this.print.rotation.z = S(t * 2.2) * 0.03 + (1 - this.photo) * 0.5;
    this.print.visible = this.photo > 0.01;
    this.draw();

    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(this.target);
    renderer.clear();
    renderer.render(this.scene, this.cam);
    renderer.setRenderTarget(was);
  }
  waving = false;

  /** Her face, on a screen with seventy-two dots across. */
  private draw(): void {
    const f: MotherFace = this.blink < 0 && this.face === 'open' ? 'blink' : this.face;
    const m = Math.round(clamp(this.mouth) * 8);
    const row = Math.floor(this.t * 6) % 3;
    const key = `${f}${m}${row}`;
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.faceCanvas.getContext('2d')!;
    g.fillStyle = '#0c3320';
    g.fillRect(0, 0, 72, 56);
    const on = '#a8ffb4';
    const px = (x: number, y: number, w: number, h: number, c = on) => {
      g.fillStyle = c;
      g.fillRect(x, y, w, h);
    };
    for (const [cx, s] of [[20, -1], [52, 1]] as const) {
      if (f === 'happy' || f === 'kiss') {
        px(cx - 5, 21, 2, 3);
        px(cx - 3, 18, 2, 3);
        px(cx - 1, 17, 3, 2);
        px(cx + 2, 18, 2, 3);
        px(cx + 4, 21, 2, 3);
      } else if (f === 'blink') px(cx - 5, 21, 11, 2);
      else {
        const big = f === 'wow' ? 2 : 0;
        px(cx - 4 - big, 15 - big, 9 + big * 2, 12 + big * 2);
        px(cx - 5 - big, 17 - big, 11 + big * 2, 8 + big * 2);
        px(cx - 1, 18, 4, 6, '#0c3320');
        px(cx + 1, 18, 2, 2, '#ffffff');
      }
      // lashes and brows
      px(cx + s * 7 - 1, 13, 2, 2);
      px(cx + s * 9 - 1, 11, 2, 2);
      px(cx + s * 8 - 1, 17, 2, 1);
      px(cx + s * 10 - 1, 16, 2, 1);
      px(cx - 4 - (s > 0 ? 0 : 1), f === 'wow' ? 6 : 9, 10, 1);
      // rouge
      for (let y = 0; y < 3; y++) for (let x = (y % 2); x < 7; x += 2) px(cx + s * 6 - 3 + x, 31 + y * 2, 1, 1, '#ff7f9f');
    }
    // lipstick, on the glass
    const red = '#ff2f55';
    if (f === 'kiss') {
      px(33, 38, 6, 7, red);
      px(32, 40, 8, 3, red);
      px(35, 41, 2, 1, '#5a0d1c');
    } else {
      const h = m;
      px(28, 38, 16, 2, red);
      px(30, 36, 4, 2, red);
      px(38, 36, 4, 2, red);
      px(26, 39, 3, 2 + Math.ceil(h / 2), red);
      px(43, 39, 3, 2 + Math.ceil(h / 2), red);
      if (h > 1) {
        px(29, 40, 14, h, '#3a0713');
        px(31, 40, 10, Math.min(2, h - 1), '#f6fff2');
      }
      px(29, 40 + h, 14, 2, red);
      px(32, 42 + h, 8, 1, red);
    }
    for (let y = row; y < 56; y += 3) {
      g.fillStyle = 'rgba(0,20,8,.2)';
      g.fillRect(0, y, 72, 1);
    }
    this.faceTex.needsUpdate = true;
  }

  dispose(): void {
    this.target.dispose();
    this.faceTex.dispose();
    for (const p of this.photos) p.dispose();
    disposeObject(this.scene);
  }
}

// ── from the family album ──

/** Kurt as a pocket calculator: 0 = with a bonnet, 1 = in the bath, 2 = on the potty. */
function babyPhoto(kind: number, caption: string): THREE.CanvasTexture {
  return canvasTex(800, 992, (g, W, H) => {
    g.fillStyle = '#fdfaf0';
    g.fillRect(0, 0, W, H);
    g.save();
    g.beginPath();
    g.rect(52, 52, W - 104, 720);
    g.clip();
    const sky = g.createLinearGradient(0, 52, 0, 772);
    const [a, b] = [['#ffe9c2', '#f4b98a'], ['#c9ecf5', '#86c4dc'], ['#d9f0c8', '#9ccf8d']][kind % 3];
    sky.addColorStop(0, a);
    sky.addColorStop(1, b);
    g.fillStyle = sky;
    g.fillRect(0, 0, W, H);
    // tiles, checks or a carpet
    if (kind === 1) {
      g.strokeStyle = 'rgba(255,255,255,.7)';
      g.lineWidth = 6;
      for (let i = 0; i < 9; i++) {
        g.beginPath();
        g.moveTo(0, i * 92 + 40);
        g.lineTo(W, i * 92 + 40);
        g.moveTo(i * 100, 0);
        g.lineTo(i * 100, 800);
        g.stroke();
      }
    } else if (kind === 0) {
      g.fillStyle = '#e46b86';
      g.beginPath();
      g.ellipse(400, 760, 420, 150, 0, 0, 7);
      g.fill();
      g.fillStyle = '#f493a8';
      for (let i = 0; i < 9; i++) g.fillRect(i * 100, 640, 46, 200);
    } else {
      g.fillStyle = '#c98f5a';
      g.fillRect(0, 610, W, 240);
      g.fillStyle = '#b57c49';
      for (let i = 0; i < 6; i++) g.fillRect(0, 640 + i * 38, W, 5);
    }
    const y = [430, 350, 330][kind % 3];
    calculator(g, 400, y, 1, kind === 2 ? 'strain' : kind === 1 ? 'happy' : 'baby');
    if (kind === 0) {
      // a bonnet, and a dummy
      g.fillStyle = '#ffffff';
      g.strokeStyle = '#8fc4ff';
      g.lineWidth = 12;
      g.beginPath();
      g.moveTo(262, 330);
      g.bezierCurveTo(250, 130, 550, 130, 538, 330);
      g.bezierCurveTo(520, 220, 280, 220, 262, 330);
      g.fill();
      g.stroke();
      for (let i = 0; i < 9; i++) {
        const t = Math.PI + (i / 8) * Math.PI;
        g.beginPath();
        g.arc(400 + Math.cos(t) * 142, 318 + Math.sin(t) * 142, 21, 0, 7);
        g.fill();
        g.stroke();
      }
      g.fillStyle = '#ffd23f';
      g.beginPath();
      g.ellipse(400, 384, 44, 26, 0, 0, 7);
      g.fill();
      g.strokeStyle = '#ff6fa0';
      g.lineWidth = 11;
      g.beginPath();
      g.arc(400, 414, 24, 0, 7);
      g.stroke();
      g.font = `150px ${EMOJI}`;
      g.fillText('🧸', 556, 690);
    } else if (kind === 1) {
      // a tub full of foam
      const tub = g.createLinearGradient(0, 520, 0, 760);
      tub.addColorStop(0, '#f0f6ff');
      tub.addColorStop(1, '#a9bdd8');
      g.fillStyle = tub;
      g.beginPath();
      g.moveTo(120, 530);
      g.lineTo(680, 530);
      g.quadraticCurveTo(660, 770, 540, 772);
      g.lineTo(260, 772);
      g.quadraticCurveTo(140, 770, 120, 530);
      g.fill();
      g.fillStyle = '#ffffff';
      for (let i = 0; i < 22; i++) {
        g.beginPath();
        g.arc(136 + i * 25, 524 + Math.sin(i * 2.4) * 20, 36 + (i % 4) * 7, 0, 7);
        g.fill();
      }
      g.beginPath();
      g.arc(400, 178, 44, 0, 7);
      g.arc(360, 198, 30, 0, 7);
      g.arc(444, 196, 34, 0, 7);
      g.fill();
      g.font = `120px ${EMOJI}`;
      g.fillText('🦆', 572, 500);
      g.font = `70px ${EMOJI}`;
      g.fillText('🫧', 150, 330);
      g.fillText('🫧', 610, 260);
    } else {
      // the potty – and what comes out of a calculator
      g.fillStyle = '#ff9f3a';
      g.beginPath();
      g.ellipse(400, 560, 178, 40, 0, 0, 7);
      g.fill();
      g.beginPath();
      g.moveTo(240, 566);
      g.quadraticCurveTo(262, 706, 330, 714);
      g.lineTo(470, 714);
      g.quadraticCurveTo(538, 706, 560, 566);
      g.fill();
      g.fillStyle = '#ffffff';
      g.beginPath();
      g.moveTo(470, 640);
      g.bezierCurveTo(600, 640, 540, 740, 690, 724);
      g.lineTo(700, 664);
      g.bezierCurveTo(610, 690, 640, 590, 480, 590);
      g.fill();
      g.fillStyle = '#7a8794';
      g.font = '700 24px monospace';
      g.save();
      g.translate(560, 676);
      g.rotate(0.3);
      g.fillText('2+2=5', 0, 0);
      g.restore();
    }
    // old photos have a glow and a bit of brown over them
    g.fillStyle = 'rgba(150,90,30,.12)';
    g.fillRect(0, 0, W, 800);
    g.restore();
    g.fillStyle = '#3a2a55';
    g.textAlign = 'center';
    g.font = `600 84px ${FONT_FUN}`;
    g.save();
    g.translate(W / 2, 906);
    g.rotate(-0.03);
    g.fillText(caption, 0, 0, W - 120);
    g.restore();
  });
}

/** Kurt when he was little. */
export function calculator(g: CanvasRenderingContext2D, x: number, y: number, s: number, mood: 'baby' | 'happy' | 'strain'): void {
  g.save();
  g.translate(x, y);
  g.scale(s, s);
  g.textAlign = 'left';
  g.textBaseline = 'alphabetic';
  // legs and arms like pipe cleaners
  g.strokeStyle = '#8d95a8';
  g.lineCap = 'round';
  g.lineWidth = 17;
  for (const k of [-1, 1]) {
    g.beginPath();
    g.moveTo(k * 134, 10);
    g.quadraticCurveTo(k * 210, 30, k * 192, mood === 'strain' ? 96 : -50);
    g.stroke();
    g.beginPath();
    g.moveTo(k * 66, 210);
    g.quadraticCurveTo(k * 84, 270, k * 128, 262);
    g.stroke();
  }
  g.fillStyle = '#c3bda8';
  g.beginPath();
  g.roundRect(-142, -180, 284, 408, 40);
  g.fill();
  g.fillStyle = '#efe9d9';
  g.beginPath();
  g.roundRect(-142, -190, 284, 404, 40);
  g.fill();
  g.fillStyle = '#23301f';
  g.beginPath();
  g.roundRect(-112, -158, 224, 122, 16);
  g.fill();
  g.fillStyle = '#b4cf94';
  g.beginPath();
  g.roundRect(-102, -148, 204, 102, 10);
  g.fill();
  g.strokeStyle = g.fillStyle = '#23301f';
  g.lineWidth = 10;
  for (const k of [-1, 1]) {
    g.beginPath();
    if (mood === 'strain') {
      g.moveTo(k * 62, -122);
      g.lineTo(k * 34, -110);
      g.lineTo(k * 62, -98);
      g.stroke();
    } else {
      g.arc(k * 48, -108, 13, 0, 7);
      g.fill();
    }
  }
  g.beginPath();
  if (mood === 'strain') for (let i = 0; i <= 8; i++) g.lineTo(-28 + i * 7, -74 + (i % 2) * 8);
  else g.arc(0, -96, 26, 0.35, Math.PI - 0.35);
  g.stroke();
  const keys = ['7', '8', '9', '÷', '4', '5', '6', '×', '1', '2', '3', '+'];
  g.font = `700 34px ${FONT_FUN}`;
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  keys.forEach((k, i) => {
    const kx = -87 + (i % 4) * 58;
    const ky = 6 + Math.floor(i / 4) * 66;
    g.fillStyle = i % 4 === 3 ? '#ff8a3c' : '#5b6478';
    g.beginPath();
    g.roundRect(kx - 24, ky - 24, 48, 50, 12);
    g.fill();
    g.fillStyle = '#ffffff';
    g.fillText(k, kx, ky + 2);
  });
  g.restore();
}
