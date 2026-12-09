import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

/** Value noise + fbm for shaders. */
export const NOISE_GLSL = /* glsl */ `
  float hash12(vec2 p) { vec3 p3 = fract(vec3(p.xyx) * 0.1031); p3 += dot(p3, p3.yzx + 33.33); return fract((p3.x + p3.y) * p3.z); }
  float vnoise(vec2 p) {
    vec2 i = floor(p); vec2 f = fract(p); vec2 u = f * f * (3.0 - 2.0 * f);
    return mix(mix(hash12(i), hash12(i + vec2(1.0, 0.0)), u.x), mix(hash12(i + vec2(0.0, 1.0)), hash12(i + vec2(1.0, 1.0)), u.x), u.y);
  }
  float fbm(vec2 p) { float v = 0.0; float a = 0.5; for (int i = 0; i < 5; i++) { v += a * vnoise(p); p = p * 2.03 + 7.1; a *= 0.5; } return v; }
`;

export function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, srgb = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

let glow: THREE.Texture | null = null;
/** Soft round glow (white in the middle, transparent at the edge). */
export function glowTexture(): THREE.Texture {
  glow ??= canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(255,255,255,0.75)');
    g.addColorStop(0.5, 'rgba(255,255,255,0.18)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  return glow;
}

/** An additive glowing sprite. */
export function glowSprite(color: THREE.ColorRepresentation, size: number, opacity = 1): THREE.Sprite {
  const s = new THREE.Sprite(
    new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }),
  );
  s.scale.setScalar(size);
  return s;
}

/** The camera position of the 3D board (round 2). */
export const BOARD_CAM = new THREE.Vector3(0, 7.4, 21.5);

/**
 * A point in the sky as seen from the board camera: azimuth (degrees, + is to
 * the right), elevation (degrees) and distance. The board itself covers about
 * ±19° × -15…17°; above it there's free sky up to the top of the screen at 25°.
 */
export function boardSky(azimuthDeg: number, elevationDeg: number, dist: number): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  return new THREE.Vector3(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, -Math.cos(az) * Math.cos(el) * dist).add(BOARD_CAM);
}

/** A camera move for showing off something at `target`, seen from `from`. */
export function lookAt(target: THREE.Vector3, from: THREE.Vector3Tuple = [0, 6, 32]): { pos: THREE.Vector3Tuple; target: THREE.Vector3Tuple } {
  return { pos: from, target: target.toArray() };
}

export const smooth = (t: number): number => t * t * (3 - 2 * t);
export const PARTY = ['#ff4d8d', '#ffd23f', '#3ddcff', '#4ce0a0', '#a66bff', '#ff9f1c'];

// ───────────────────────────── building props ─────────────────────────────

/** A lit material for the props (give dark ones a little `emissive`, or they vanish at night). */
export function std(color: THREE.ColorRepresentation, o: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness: 0.6, ...o });
}

/** A copy of `geo`, scaled, turned and moved: one piece for merge(). */
export function part(geo: THREE.BufferGeometry, pos: THREE.Vector3Tuple = [0, 0, 0], scale: THREE.Vector3Tuple | number = 1, rot: THREE.Vector3Tuple = [0, 0, 0]): THREE.BufferGeometry {
  const s = typeof scale === 'number' ? new THREE.Vector3(scale, scale, scale) : new THREE.Vector3(...scale);
  const m = new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), s);
  return (geo.index ? geo.toNonIndexed() : geo.clone()).applyMatrix4(m);
}

/** Many pieces as one geometry (one draw call). */
export function merge(parts: THREE.BufferGeometry[]): THREE.BufferGeometry {
  const g = mergeGeometries(parts);
  if (!g) throw new Error('merge: the pieces have different attributes');
  for (const p of parts) p.dispose();
  return g;
}

/** One step of a fade-in: 0 → 1 while `a` goes from `from` to `from + span`. */
export const stage = (a: number, from: number, span: number): number => THREE.MathUtils.clamp((a - from) / span, 0, 1);

/** Overshoots a little, then settles: for things that pop into place. */
export const pop = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : 1 + 2.7 * (t - 1) ** 3 + 1.7 * (t - 1) ** 2);

let blobTex: THREE.Texture | null = null;
/** A soft shadow on the snow under a prop. */
export function blob(radius: number, opacity = 0.5): THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial> {
  blobTex ??= canvasTexture(128, 128, (ctx) => {
    const g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
    g.addColorStop(0, 'rgba(14,16,48,1)');
    g.addColorStop(0.5, 'rgba(14,16,48,0.6)');
    g.addColorStop(1, 'rgba(14,16,48,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 128, 128);
  });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), new THREE.MeshBasicMaterial({ map: blobTex, transparent: true, opacity, depthWrite: false }));
  m.rotation.x = -Math.PI / 2;
  m.position.y = 0.05;
  return m;
}

/** Turn something standing at `at` so its front (+z) faces the board camera. */
export function faceBoard(obj: THREE.Object3D, at: THREE.Vector3): void {
  obj.rotation.y = Math.atan2(BOARD_CAM.x - at.x, BOARD_CAM.z - at.z);
}

let puffTex: THREE.Texture | null = null;
/** A soft round puff (smoke, steam, a cloud of snow). */
export function puffTexture(): THREE.Texture {
  puffTex ??= canvasTexture(64, 64, (ctx) => {
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.45, 'rgba(255,255,255,0.6)');
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
  });
  return puffTex;
}

/** A pool of smoke puffs that rise, grow and fade. */
export class Puffs {
  readonly group = new THREE.Group();
  private list: { s: THREE.Sprite; t: number; life: number; v: THREE.Vector3; grow: number }[] = [];
  private next = 0;

  constructor(n: number, color: THREE.ColorRepresentation = '#e6ebff', private opacity = 0.55) {
    for (let i = 0; i < n; i++) {
      const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), color, transparent: true, opacity: 0, depthWrite: false }));
      s.visible = false;
      this.group.add(s);
      this.list.push({ s, t: 0, life: 0, v: new THREE.Vector3(), grow: 1 });
    }
  }

  emit(at: THREE.Vector3, v: THREE.Vector3, size: number, life: number, grow = 1): void {
    const p = this.list[this.next];
    this.next = (this.next + 1) % this.list.length;
    p.s.position.copy(at);
    p.s.scale.setScalar(size);
    p.s.visible = true;
    p.t = 0;
    p.life = life;
    p.v.copy(v);
    p.grow = grow;
  }

  update(dt: number): void {
    for (const p of this.list) {
      if (!p.s.visible) continue;
      p.t += dt;
      if (p.t >= p.life) {
        p.s.visible = false;
        continue;
      }
      const k = p.t / p.life;
      p.s.position.addScaledVector(p.v, dt);
      p.v.multiplyScalar(Math.exp(-dt * 0.8));
      p.s.scale.multiplyScalar(1 + dt * p.grow);
      p.s.material.opacity = this.opacity * Math.min(1, k * 6) * (1 - k);
    }
  }

  clear(): void {
    for (const p of this.list) p.s.visible = false;
  }
}
