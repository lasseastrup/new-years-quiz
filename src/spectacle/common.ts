import * as THREE from 'three';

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

const STREAK_VERT = /* glsl */ `
  attribute vec3 color;
  attribute float alpha;
  varying vec2 vUv;
  varying vec3 vCol;
  varying float vA;
  void main() {
    vUv = uv; vCol = color; vA = alpha;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const STREAK_FRAG = /* glsl */ `
  varying vec2 vUv;
  varying vec3 vCol;
  varying float vA;
  uniform float uHead;
  void main() {
    float across = 1.0 - abs(vUv.y * 2.0 - 1.0);
    float along = pow(vUv.x, uHead);
    float core = pow(across, 6.0);
    float a = (pow(across, 2.0) * 0.7 + core) * along * vA;
    gl_FragColor = vec4(vCol * (0.6 + core * 2.5) * a, 1.0);
  }
`;

/**
 * Camera-facing glowing ribbons, all in one draw call: shooting stars,
 * meteors, lasers, warp lines. The tail fades out; the head is brightest.
 */
export class Streaks {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private pos: Float32Array;
  private col: Float32Array;
  private alpha: Float32Array;
  private tmp = { dir: new THREE.Vector3(), view: new THREE.Vector3(), side: new THREE.Vector3() };

  constructor(readonly max: number, head = 1.6) {
    const g = new THREE.BufferGeometry();
    this.pos = new Float32Array(max * 4 * 3);
    this.col = new Float32Array(max * 4 * 3);
    this.alpha = new Float32Array(max * 4);
    const uv = new Float32Array(max * 4 * 2);
    const idx: number[] = [];
    for (let i = 0; i < max; i++) {
      uv.set([0, 0, 0, 1, 1, 0, 1, 1], i * 8);
      const o = i * 4;
      idx.push(o, o + 2, o + 1, o + 1, o + 2, o + 3);
    }
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('color', new THREE.BufferAttribute(this.col, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('alpha', new THREE.BufferAttribute(this.alpha, 1).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    g.setIndex(idx);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        vertexShader: STREAK_VERT,
        fragmentShader: STREAK_FRAG,
        uniforms: { uHead: { value: head } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.frustumCulled = false;
  }

  /** Streak `i` from `tail` to `head`. */
  set(i: number, tail: THREE.Vector3, head: THREE.Vector3, width: number, color: THREE.Color, alpha: number, cam: THREE.Vector3): void {
    const { dir, view, side } = this.tmp;
    dir.subVectors(head, tail);
    view.subVectors(cam, head);
    side.crossVectors(dir, view).normalize().multiplyScalar(width / 2);
    const p = this.pos;
    const o = i * 12;
    p[o] = tail.x - side.x; p[o + 1] = tail.y - side.y; p[o + 2] = tail.z - side.z;
    p[o + 3] = tail.x + side.x; p[o + 4] = tail.y + side.y; p[o + 5] = tail.z + side.z;
    p[o + 6] = head.x - side.x; p[o + 7] = head.y - side.y; p[o + 8] = head.z - side.z;
    p[o + 9] = head.x + side.x; p[o + 10] = head.y + side.y; p[o + 11] = head.z + side.z;
    for (let k = 0; k < 4; k++) {
      color.toArray(this.col, i * 12 + k * 3);
      this.alpha[i * 4 + k] = alpha;
    }
  }

  hide(i: number): void {
    for (let k = 0; k < 4; k++) this.alpha[i * 4 + k] = 0;
  }

  commit(): void {
    const a = this.mesh.geometry.attributes;
    a.position.needsUpdate = true;
    a.color.needsUpdate = true;
    a.alpha.needsUpdate = true;
  }
}

/** Points on a sphere around the origin: direction from azimuth/elevation in degrees. */
export function skyPoint(azimuthDeg: number, elevationDeg: number, dist: number): THREE.Vector3 {
  const az = THREE.MathUtils.degToRad(azimuthDeg);
  const el = THREE.MathUtils.degToRad(elevationDeg);
  return new THREE.Vector3(Math.sin(az) * Math.cos(el) * dist, Math.sin(el) * dist, -Math.cos(az) * Math.cos(el) * dist);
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
