import * as THREE from 'three';
import { quality } from './quality.ts';
import { keep } from './revive.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Light for the 3D worlds: reflections of the sky on everything (so metal,
//  glass and lacquer look like what they are), and real shadows from the sun
//  or the moon that follow the action around.
// ─────────────────────────────────────────────────────────────────────────────

export interface SkyLight {
  top: THREE.ColorRepresentation;
  horizon: THREE.ColorRepresentation;
  ground: THREE.ColorRepresentation;
  sun?: { dir: THREE.Vector3; color: THREE.ColorRepresentation; strength: number; size?: number };
  /** Extra soft lamps in the sky (studio lights, neon signs, a city): seen in the reflections only. */
  lamps?: { dir: [number, number, number]; color: THREE.ColorRepresentation; strength: number; size: number }[];
}

const ENV_VERT = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const ENV_FRAG = /* glsl */ `
  #define LAMPS 6
  varying vec3 vDir;
  uniform vec3 uTop; uniform vec3 uHorizon; uniform vec3 uGround;
  uniform vec4 uLampDir[LAMPS];
  uniform vec3 uLampCol[LAMPS];
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(uHorizon, uTop, smoothstep(0.0, 0.7, d.y));
    col = mix(col, uGround, (1.0 - smoothstep(-0.12, 0.02, d.y)));
    for (int i = 0; i < LAMPS; i++) {
      float s = uLampDir[i].w;
      if (s <= 0.0) continue;
      float a = acos(clamp(dot(d, uLampDir[i].xyz), -1.0, 1.0));
      col += uLampCol[i] * (1.0 - smoothstep(s * 0.6, s, a));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** The sky as seen in shiny things. Give it to `scene.environment`, and dispose() it with the scene. */
export function skyEnvironment(renderer: THREE.WebGLRenderer, s: SkyLight): { texture: THREE.Texture; dispose(): void } {
  const dirs: THREE.Vector4[] = [];
  const cols: THREE.Color[] = [];
  const lamps = [
    ...(s.sun ? [{ dir: s.sun.dir.toArray() as [number, number, number], color: s.sun.color, strength: s.sun.strength, size: s.sun.size ?? 0.16 }] : []),
    ...(s.lamps ?? []),
  ];
  for (let i = 0; i < 6; i++) {
    const l = lamps[i];
    const d = l ? new THREE.Vector3(...l.dir).normalize() : new THREE.Vector3();
    dirs.push(new THREE.Vector4(d.x, d.y, d.z, l ? l.size : 0));
    cols.push(l ? new THREE.Color(l.color).multiplyScalar(l.strength) : new THREE.Color(0, 0, 0));
  }
  const mat = new THREE.ShaderMaterial({
    vertexShader: ENV_VERT,
    fragmentShader: ENV_FRAG,
    side: THREE.BackSide,
    depthWrite: false,
    toneMapped: false,
    uniforms: {
      uTop: { value: new THREE.Color(s.top) },
      uHorizon: { value: new THREE.Color(s.horizon) },
      uGround: { value: new THREE.Color(s.ground) },
      uLampDir: { value: dirs },
      uLampCol: { value: cols },
    },
  });
  const sky = new THREE.Mesh(new THREE.SphereGeometry(10, 32, 16), mat);
  const scene = new THREE.Scene();
  scene.add(sky);
  const target = keep(renderer, () => {
    const gen = new THREE.PMREMGenerator(renderer);
    const seen = gen.fromScene(scene, 0.02);
    gen.dispose();
    // (they're sent to the card again if it has to be done once more)
    sky.geometry.dispose();
    mat.dispose();
    return seen;
  });
  return { texture: target.texture, dispose: () => target.dispose() };
}

/**
 * Real shadows from one far light. The shadow map covers a square around the
 * action; call focus() whenever that moves (for every camera, if they are far
 * apart). Moves in whole shadow pixels, so the edges don't crawl.
 */
export class SunShadow {
  private readonly dir = new THREE.Vector3();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private range: number;
  private off: () => void;

  constructor(
    readonly light: THREE.DirectionalLight,
    dir: THREE.Vector3,
    opts: { range: number; depth?: number; softness?: number; strength?: number } = { range: 30 },
  ) {
    this.range = opts.range;
    this.turn(dir);
    const cam = light.shadow.camera;
    const depth = opts.depth ?? 160;
    cam.near = 1;
    cam.far = depth * 2;
    light.shadow.radius = opts.softness ?? 2.2;
    light.shadow.intensity = opts.strength ?? 0.92;
    this.depth = depth;
    this.apply();
    this.off = quality.onChange(() => this.apply());
    this.setRange(opts.range);
    this.focus(new THREE.Vector3());
  }

  private depth: number;

  /** The lamp is moved: from now on the light comes from there. (Call focus() afterwards.) */
  turn(dir: THREE.Vector3): void {
    this.dir.copy(dir).normalize();
    const ref = Math.abs(this.dir.y) > 0.95 ? new THREE.Vector3(0, 0, -1) : new THREE.Vector3(0, 1, 0);
    this.right.crossVectors(ref, this.dir).normalize();
    this.up.crossVectors(this.dir, this.right).normalize();
  }

  private apply(): void {
    const size = quality.tier.shadow;
    this.light.castShadow = size > 0;
    if (size > 0) this.light.shadow.mapSize.set(size, size);
    this.light.shadow.map?.dispose();
    this.light.shadow.map = null;
    this.setRange(this.range);
  }

  /** Half the width of the square that gets shadows (world units). Smaller = sharper. */
  setRange(range: number): void {
    this.range = range;
    const cam = this.light.shadow.camera;
    cam.left = cam.bottom = -range;
    cam.right = cam.top = range;
    cam.updateProjectionMatrix();
    // bigger pixels need a bigger nudge, or surfaces shade themselves in stripes
    const texel = (range * 2) / Math.max(256, this.light.shadow.mapSize.x);
    this.light.shadow.normalBias = texel * 1.6;
    this.light.shadow.bias = -0.0004;
  }

  focus(p: THREE.Vector3): void {
    const texel = (this.range * 2) / Math.max(256, this.light.shadow.mapSize.x);
    const a = Math.round(p.dot(this.right) / texel) * texel;
    const b = Math.round(p.dot(this.up) / texel) * texel;
    const c = p.dot(this.dir);
    const t = this.light.target.position;
    t.set(0, 0, 0).addScaledVector(this.right, a).addScaledVector(this.up, b).addScaledVector(this.dir, c);
    this.light.position.copy(t).addScaledVector(this.dir, this.depth);
    this.light.target.updateMatrixWorld();
    this.light.updateMatrixWorld();
  }

  dispose(): void {
    this.off();
    this.light.shadow.map?.dispose();
    this.light.shadow.map = null;
  }
}

/**
 * Let everything solid in `root` throw and catch shadows. Left out: see-through
 * and glowing things, skies, points, and whatever is marked userData.noShadow
 * (nothing at all) or userData.noCast (catches only).
 */
export function enableShadows(root: THREE.Object3D, o: { cast?: boolean; receive?: boolean } = {}): void {
  root.traverse((obj) => {
    const m = obj as THREE.Mesh;
    if (!m.isMesh || m.userData.noShadow) return;
    const mats = Array.isArray(m.material) ? m.material : [m.material];
    const lit = mats.some((x) => (x as THREE.MeshStandardMaterial).isMeshStandardMaterial || (x as THREE.MeshLambertMaterial).isMeshLambertMaterial);
    if (!lit) return;
    const solid = mats.some((x) => !x.transparent || x.alphaTest > 0);
    m.castShadow = (o.cast ?? true) && solid && !m.userData.noCast;
    m.receiveShadow = o.receive ?? true;
  });
}

/** Soft dark spots under things are only needed when there are no real shadows. */
export const realShadows = (): boolean => quality.tier.shadow > 0;
