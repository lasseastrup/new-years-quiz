import * as THREE from 'three';
import { FONT_FUN } from '../../engine/textures.ts';
import { clamp } from '../../engine/util.ts';
import { Bag, ball, cyl, dome, pill, plate, ring, turned, type Kind } from '../../figures/shapes.ts';
import { canvasTex } from '../../games/kit.ts';
import { PEGS, Spin } from './spin.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  The wheel of fortune itself: the disc with its fields, the pegs and the
//  flapper, a stand like the ones at a fair, and light bulbs all over it.
//  Also what can fall out of it: Kurt's old underpants.
// ─────────────────────────────────────────────────────────────────────────────

export type FieldId = 'points' | 'pants' | 'steal' | 'joker' | 'dare' | 'dance' | 'all' | 'jackpot';
export interface Field {
  id: FieldId;
  points: number;
  icon: string;
  label: string;
  color: string;
}

const EMOJI = '"Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
export const R = 4.25;
/** The middle of the wheel. */
export const HUB_Y = 5.35;
const Z = 0.55;
/** The golden one is this wide (degrees), in the middle between two pegs. */
const GOLD = 4.6;
const RIM = 48;
const tmp = new THREE.Color();

/** Twelve fields of the same size, clockwise. The golden one hides in the last. */
export function fields(t: Record<'pants' | 'steal' | 'joker' | 'dare' | 'dance' | 'all', string>): Field[] {
  const p = (points: number, color: string): Field => ({ id: 'points', points, icon: '', label: String(points), color });
  return [
    p(200, '#ff3d7a'),
    { id: 'dare', points: 300, icon: '🎤', label: t.dare, color: '#5b3df5' },
    p(400, '#ff8a1c'),
    { id: 'steal', points: 200, icon: '😈', label: t.steal, color: '#1c1433' },
    p(100, '#19b5e6'),
    { id: 'dance', points: 200, icon: '🕺', label: t.dance, color: '#e02bd0' },
    p(500, '#f0353a'),
    { id: 'pants', points: 50, icon: '🩲', label: t.pants, color: '#2fae62' },
    p(300, '#ffb01c'),
    { id: 'joker', points: 0, icon: '🃏', label: t.joker, color: '#3767ff' },
    { id: 'all', points: 200, icon: '🥳', label: t.all, color: '#12a594' },
    p(100, '#9a3df0'),
  ];
}
export const JACKPOT: Field = { id: 'jackpot', points: 2023, icon: '👑', label: '2.023', color: '#ffd23f' };

export class FortuneWheel {
  readonly root = new THREE.Group();
  readonly spin = new Spin();
  /** The part that turns, and the part that holds it. */
  readonly disc = new THREE.Group();
  readonly stand = new THREE.Group();
  private readonly flapper = new THREE.Group();
  /** Light bulbs: round the wheel (they go round with it), and along the base. */
  private readonly rim: THREE.InstancedMesh;
  private readonly foot: THREE.InstancedMesh;
  private readonly hub: THREE.MeshStandardMaterial;
  private readonly faces: THREE.Texture[];
  private readonly gold: THREE.MeshBasicMaterial;
  private t = 0;
  private run = 0;
  /** What the bulbs are doing, and how much of the rim is lit (0–1) in `color`. */
  lights: 'idle' | 'charge' | 'chase' | 'win' = 'idle';
  charge = 0;
  readonly color = new THREE.Color('#ffd23f');

  constructor(private readonly list: Field[]) {
    // ── the disc ──
    const face = new THREE.Mesh(
      new THREE.CircleGeometry(R, 120),
      new THREE.MeshStandardMaterial({ map: this.paint(), roughness: 0.32, metalness: 0.05 }),
    );
    face.material.emissiveMap = face.material.map;
    face.material.emissive.set('#ffffff');
    face.material.emissiveIntensity = 0.34;
    face.position.z = Z + 0.005;
    const bag = new Bag();
    bag.add(cyl(R, R, 0.5, 96), '#3b1a6e', [0, 0, Z - 0.25], [Math.PI / 2, 0, 0], 1, 'metal');
    bag.add(ring(R + 0.1, 0.24, 120, 14), '#ffc13a', [0, 0, Z], [0, 0, 0], 1, 'metal');
    bag.add(ring(1.02, 0.12, 60, 12), '#ffc13a', [0, 0, Z + 0.06], [0, 0, 0], 1, 'metal');
    for (let i = 0; i < PEGS; i++) {
      const a = Math.PI / 2 - (i / PEGS) * Math.PI * 2;
      bag.add(cyl(0.075, 0.06, 0.42, 12), '#fff3c4', [Math.cos(a) * (R - 0.16), Math.sin(a) * (R - 0.16), Z + 0.2], [Math.PI / 2, 0, 0], 1, 'metal');
      bag.add(ball(0.09, 12, 8), '#fff3c4', [Math.cos(a) * (R - 0.16), Math.sin(a) * (R - 0.16), Z + 0.42], [0, 0, 0], 1, 'metal');
    }
    // Kurt is in the middle, going round and round
    this.faces = [false, true].map((dizzy) => kurtFace(dizzy));
    this.hub = new THREE.MeshStandardMaterial({ map: this.faces[0], emissive: '#ffffff', emissiveMap: this.faces[0], emissiveIntensity: 0.6, roughness: 0.25 });
    const hub = new THREE.Mesh(new THREE.CircleGeometry(0.98, 48), this.hub);
    hub.position.z = Z + 0.1;
    this.gold = new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, opacity: 0.55, blending: THREE.AdditiveBlending, depthWrite: false });
    const half = ((GOLD / 2) * Math.PI) / 180;
    const mid = this.goldAt() * Math.PI * 2;
    const ray = new THREE.Mesh(new THREE.RingGeometry(1.1, R - 0.05, 6, 1, Math.PI / 2 - mid - half, half * 2), this.gold);
    ray.position.z = Z + 0.02;
    this.disc.add(face, hub, ray, ...bag.build((k) => this.material(k)));
    this.disc.position.y = HUB_Y;
    this.root.add(this.disc);

    // ── the stand ──
    const s = new Bag();
    const red = '#d81f4a';
    const cream = '#fff0d8';
    for (const x of [-1, 1]) {
      // two legs, striped like candy
      const from = new THREE.Vector3(x * 3.1, 0.7, -0.35);
      const to = new THREE.Vector3(x * 0.35, HUB_Y, -0.2);
      const len = from.distanceTo(to);
      const m = from.clone().add(to).multiplyScalar(0.5);
      const tilt = Math.atan2(from.x - to.x, to.y - from.y);
      s.add(new THREE.CylinderGeometry(0.24, 0.32, len, 18, 26), (px, py, _pz, c) => c.set(Math.sin((py * 1.0 + px * x * -0.35) * 4.6) > 0 ? red : cream), m.toArray(), [0, 0, tilt]);
      s.add(ball(0.42), '#ffc13a', from.toArray(), [0, 0, 0], 1, 'metal');
      // posts for the sign
      s.add(cyl(0.13, 0.13, 4.6, 12), '#ffc13a', [x * 2.7, HUB_Y + R - 0.9, -0.5], [0, 0, 0], 1, 'metal');
    }
    s.add(cyl(0.5, 0.42, 1.0, 26), '#ffc13a', [0, HUB_Y, -0.1], [Math.PI / 2, 0, 0], 1, 'metal');
    // the base: a big drum on its side
    s.add(turned([[0, 0], [4.5, 0], [4.7, 0.12], [4.7, 0.3], [4.4, 0.42], [4.4, 0.86], [4.55, 0.95], [4.55, 1.08], [4.3, 1.16], [0, 1.16]], 64), (px, y, pz, c) => {
      const a = Math.atan2(pz, px);
      if (y < 0.4 || y > 0.88) c.set('#ffc13a');
      else c.set(Math.sin(a * 16) > 0 ? red : cream);
    }, [0, 0, 0], [0, 0, 0], [1, 1, 0.42]);
    // the holder of the flapper
    s.add(cyl(0.2, 0.2, 1.3, 16), '#ffc13a', [0, HUB_Y + R + 0.72, 0.35], [Math.PI / 2, 0, 0], 1, 'metal');
    s.add(ball(0.26), red, [0, HUB_Y + R + 0.72, 1.0]);
    this.stand.add(...s.build((k) => this.material(k)));
    this.root.add(this.stand);

    const f = new Bag();
    f.add(plate((q) => {
      q.moveTo(-0.2, 0.05);
      q.lineTo(0.2, 0.05);
      q.lineTo(0.1, -0.78);
      q.quadraticCurveTo(0, -0.96, -0.1, -0.78);
      q.closePath();
    }, 0.1, 0.03), '#ffffff', [0, 0, 0]);
    f.add(ball(0.17), red, [0, 0, 0.08]);
    this.flapper.add(...f.build((k) => this.material(k)));
    this.flapper.position.set(0, HUB_Y + R + 0.72, Z + 0.3);
    this.stand.add(this.flapper);

    const bulbs = (n: number, at: (i: number) => THREE.Vector3): THREE.InstancedMesh => {
      const b = new THREE.InstancedMesh(new THREE.SphereGeometry(0.115, 12, 8), new THREE.MeshBasicMaterial({ color: '#ffffff', toneMapped: false }), n);
      const m = new THREE.Matrix4();
      for (let i = 0; i < n; i++) {
        b.setMatrixAt(i, m.setPosition(at(i)));
        b.setColorAt(i, new THREE.Color('#ffffff'));
      }
      b.frustumCulled = false;
      return b;
    };
    this.rim = bulbs(RIM, (i) => {
      const a = Math.PI / 2 - (i / RIM) * Math.PI * 2;
      return new THREE.Vector3(Math.cos(a) * (R + 0.1), Math.sin(a) * (R + 0.1), Z + 0.24);
    });
    this.disc.add(this.rim);
    this.foot = bulbs(24, (i) => {
      const a = (i / 23) * Math.PI;
      return new THREE.Vector3(Math.cos(a) * 4.56, 1.0, Math.sin(a) * 4.56 * 0.42 + 0.06);
    });
    this.stand.add(this.foot);
  }

  /** The board with the name, over the wheel. */
  sign(text: string): void {
    const tex = canvasTex(1024, 220, (g, w, h) => {
      const bg = g.createLinearGradient(0, 0, 0, h);
      bg.addColorStop(0, '#6d22d9');
      bg.addColorStop(1, '#38108a');
      g.fillStyle = bg;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = '#ffd23f';
      g.lineWidth = 14;
      g.strokeRect(12, 12, w - 24, h - 24);
      g.font = `700 132px ${FONT_FUN}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.lineJoin = 'round';
      g.lineWidth = 22;
      g.strokeStyle = '#2a0a5e';
      g.strokeText(text, w / 2, h / 2 + 8, w - 110);
      g.fillStyle = '#ffe14d';
      g.fillText(text, w / 2, h / 2 + 8, w - 110);
    });
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: '#ffffff', emissiveIntensity: 0.62, roughness: 0.4 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(6.9, 1.48, 0.34), [1, 2, 3, 4, 5, 6].map((i) => (i === 5 ? mat : new THREE.MeshStandardMaterial({ color: '#ffc13a', metalness: 0.6, roughness: 0.35 }))));
    box.position.set(0, HUB_Y + R + 1.95, 0.1);
    this.stand.add(box);
  }

  private material(k: Kind): THREE.Material {
    return k === 'metal'
      ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.72, roughness: 0.3, envMapIntensity: 2.2, emissive: '#7a4a10', emissiveIntensity: 0.16 })
      : new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0, roughness: 0.38 });
  }

  private goldAt(): number {
    return (this.list.length * 2 - 1.5) / PEGS;
  }

  /** The field under the flapper right now. */
  get field(): Field {
    const a = this.spin.at;
    if (Math.abs(a - this.goldAt()) * 360 < GOLD / 2) return JACKPOT;
    return this.list[Math.floor(a * this.list.length) % this.list.length];
  }

  update(dt: number): void {
    this.t += dt;
    const s = this.spin;
    s.update(dt);
    this.disc.rotation.z = s.angle;
    this.flapper.rotation.z = -s.flap * 0.62;
    const fast = Math.abs(s.speed) > 3.2;
    const map = this.faces[fast ? 1 : 0];
    if (this.hub.map !== map) this.hub.map = this.hub.emissiveMap = map;
    this.gold.opacity = 0.35 + 0.3 * Math.sin(this.t * 7);

    this.run += dt * clamp(Math.abs(s.speed) / 5, 0.12, 1.4) * 30;
    for (const b of [this.rim, this.foot]) {
      for (let i = 0; i < b.count; i++) b.setColorAt(i, this.bulb(b === this.rim, i));
      b.instanceColor!.needsUpdate = true;
    }
  }

  private bulb(rim: boolean, i: number): THREE.Color {
    const c = tmp.set('#ffcf66');
    if (this.lights === 'idle') return c.multiplyScalar((i + Math.floor(this.t * 3)) % 3 === 0 ? 1.5 : 0.35);
    if (this.lights === 'charge') {
      // fills up from the top, on both sides at once
      const p = rim ? (((i / RIM - this.disc.rotation.z / (Math.PI * 2)) % 1) + 1) % 1 : 0.5;
      return Math.min(p, 1 - p) * 2 <= this.charge ? c.copy(this.color).multiplyScalar(2.2) : c.multiplyScalar(0.25);
    }
    if (this.lights === 'chase') return c.multiplyScalar((this.run + i) % 12 < 4 ? 2 : 0.25);
    if (i % 2) c.copy(this.color);
    return c.multiplyScalar(Math.sin(this.t * 22 + (i % 2) * Math.PI) > 0 ? 2.4 : 0.4);
  }

  // ── the picture on the disc ──

  private paint(): THREE.CanvasTexture {
    const S = 2048;
    return canvasTex(S, S, (g) => {
      const C = S / 2;
      const n = this.list.length;
      const w = (Math.PI * 2) / n;
      g.translate(C, C);
      this.list.forEach((f, i) => {
        g.save();
        // 0 = straight up, clockwise
        g.rotate(i * w);
        g.beginPath();
        g.moveTo(0, 0);
        g.arc(0, 0, C, -Math.PI / 2, -Math.PI / 2 + w);
        g.closePath();
        const col = new THREE.Color(f.color);
        const shade = g.createRadialGradient(0, 0, C * 0.2, 0, 0, C);
        shade.addColorStop(0, `#${col.clone().multiplyScalar(0.5).getHexString()}`);
        shade.addColorStop(0.75, `#${col.getHexString()}`);
        shade.addColorStop(1, `#${col.clone().lerp(new THREE.Color('#ffffff'), 0.25).getHexString()}`);
        g.fillStyle = shade;
        g.fill();
        g.strokeStyle = '#ffd98a';
        g.lineWidth = 9;
        g.stroke();
        g.rotate(w / 2);
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        g.lineJoin = 'round';
        if (f.icon) {
          g.font = `205px ${EMOJI}`;
          g.fillText(f.icon, 0, -C * 0.785);
          word(g, f.label, 0, -C * 0.6, C * 0.31, 84);
        } else if (i < n - 1) word(g, f.label, 0, -C * 0.74, C * 0.42, 190);
        else {
          // it shares its field with the golden one
          g.rotate(-w * 0.2);
          word(g, f.label, 0, -C * 0.8, C * 0.235, 190);
        }
        g.restore();
      });
      // the golden one: hardly wide enough to see
      g.save();
      g.rotate(this.goldAt() * Math.PI * 2);
      const half = ((GOLD / 2) * Math.PI) / 180;
      g.beginPath();
      g.moveTo(0, 0);
      g.arc(0, 0, C, -Math.PI / 2 - half, -Math.PI / 2 + half);
      g.closePath();
      g.fillStyle = '#ffd21f';
      g.fill();
      g.strokeStyle = '#ffffff';
      g.lineWidth = 6;
      g.stroke();
      g.rotate(-Math.PI / 2);
      g.font = `700 62px ${FONT_FUN}`;
      g.fillStyle = '#7a3300';
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillText('2.023', C * 0.78, 3);
      g.restore();
    });
  }
}

/** A word with an outline, as large as it can be within `width`. */
function word(g: CanvasRenderingContext2D, t: string, x: number, y: number, width: number, size: number): void {
  g.font = `700 ${size}px ${FONT_FUN}`;
  const w = g.measureText(t).width;
  if (w > width) g.font = `700 ${Math.floor((size * width) / w)}px ${FONT_FUN}`;
  g.lineWidth = size * 0.17;
  g.strokeStyle = 'rgba(20,4,48,.85)';
  g.strokeText(t, x, y);
  g.fillStyle = '#ffffff';
  g.fillText(t, x, y);
}

function kurtFace(dizzy: boolean): THREE.CanvasTexture {
  return canvasTex(256, 256, (g) => {
    g.fillStyle = '#eef3ff';
    g.fillRect(0, 0, 256, 256);
    g.fillStyle = '#16112e';
    g.beginPath();
    g.roundRect(38, 62, 180, 136, 40);
    g.fill();
    g.strokeStyle = g.fillStyle = '#3df5ff';
    g.lineCap = 'round';
    g.lineWidth = 9;
    for (const x of [92, 164]) {
      if (dizzy) {
        g.beginPath();
        for (let i = 0; i < 40; i++) g.lineTo(x + Math.cos(i * 0.42) * i * 0.6, 116 + Math.sin(i * 0.42) * i * 0.6);
        g.stroke();
      } else {
        g.beginPath();
        g.ellipse(x, 116, 13, 19, 0, 0, 7);
        g.fill();
      }
    }
    g.beginPath();
    if (dizzy) for (let i = 0; i <= 20; i++) g.lineTo(88 + i * 4, 166 + Math.sin(i * 1.1) * 8);
    else g.arc(128, 142, 30, 0.35, Math.PI - 0.35);
    g.stroke();
  });
}

/** Kurt's old underpants. They're made of metal. */
export function underpants(): THREE.Group {
  const g = new THREE.Group();
  const b = new Bag();
  const steel = '#eef3ff';
  b.add(plate((s) => {
    s.moveTo(-1.15, 0.7);
    s.lineTo(1.15, 0.7);
    s.lineTo(1.2, 0.12);
    s.bezierCurveTo(0.7, 0.05, 0.42, -0.3, 0.34, -0.72);
    s.lineTo(-0.34, -0.72);
    s.bezierCurveTo(-0.42, -0.3, -0.7, 0.05, -1.2, 0.12);
    s.closePath();
  }, 0.62, 0.12), steel, [0, 0, 0], [0, 0, 0], 1, 'metal');
  b.add(plate((s) => {
    s.moveTo(-1.2, 0.94);
    s.lineTo(1.2, 0.94);
    s.lineTo(1.2, 0.62);
    s.lineTo(-1.2, 0.62);
    s.closePath();
  }, 0.74, 0.08), '#ff4d6d', [0, 0, 0]);
  for (let i = 0; i < 9; i++) b.add(ball(0.055, 10, 6), '#ffd23f', [-1 + i * 0.25, 0.78, 0.47], [0, 0, 0], 1, 'metal');
  for (const [x, y] of [[-0.72, 0.36], [0, 0.22], [0.72, 0.36], [0, -0.3]] as const) {
    b.add(plate((s) => {
      s.moveTo(0, -0.17);
      s.bezierCurveTo(-0.3, 0.05, -0.16, 0.24, 0, 0.1);
      s.bezierCurveTo(0.16, 0.24, 0.3, 0.05, 0, -0.17);
    }, 0.05, 0.015), '#ff2f5e', [x, y, 0.44]);
  }
  // a key to wind them up with
  b.add(cyl(0.05, 0.05, 0.4, 10), '#ffd23f', [1.42, 0.5, 0], [0, 0, Math.PI / 2], 1, 'metal');
  b.add(ring(0.17, 0.055, 18, 8), '#ffd23f', [1.72, 0.66, 0], [0, 0, 0], 1, 'metal');
  b.add(ring(0.17, 0.055, 18, 8), '#ffd23f', [1.72, 0.34, 0], [0, 0, 0], 1, 'metal');
  b.add(pill(0.05, 0.3), '#8b93a5', [0, -0.72, 0.3], [Math.PI / 2, 0, 0], 1, 'metal');
  b.add(dome(0.09, 1.6, 12, 6), '#8b93a5', [0, 0.55, 0.42], [Math.PI / 2, 0, 0], 1, 'metal');
  g.add(...b.build((k) => (k === 'metal'
    ? new THREE.MeshStandardMaterial({ vertexColors: true, metalness: 0.6, roughness: 0.26, envMapIntensity: 3, emissive: '#8fa4d8', emissiveIntensity: 0.22 })
    : new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }))));
  return g;
}
