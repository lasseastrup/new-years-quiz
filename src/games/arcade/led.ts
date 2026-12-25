import * as THREE from 'three';
import { CONFIG } from '../../config.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A floor of light tiles, like a modern dance floor: every tile lights up on
//  its own. Rings spread out from hits, tiles glow under whatever moves across
//  them, and it catches shadows and reflections like any other floor.
// ─────────────────────────────────────────────────────────────────────────────

const RINGS = 14;
const LAMPS = 10;

export interface LedOpts {
  /** Size in x and z. */
  w: number;
  h: number;
  /** Size of a tile. */
  tile?: number;
  /** The tiles when they are off, and the gaps between them. */
  base?: string;
  gap?: string;
  /** How strongly a tile glows by itself, and in which colour. */
  idle?: string;
  idleK?: number;
  /** Lines and markings: white = drawn, in this colour. Drawn with a canvas, x to the right, z downwards. */
  marks?: (g: CanvasRenderingContext2D, w: number, h: number) => void;
  markColor?: string;
  /** Two halves in the teams' colours: this much. */
  halves?: number;
  left?: string;
  right?: string;
  roughness?: number;
}

export class LedFloor {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshStandardMaterial>;
  private u: Record<string, THREE.IUniform>;
  private next = 0;
  private marks: THREE.CanvasTexture | null = null;

  constructor(o: LedOpts) {
    const tile = o.tile ?? 1;
    if (o.marks) {
      const c = document.createElement('canvas');
      c.width = 2048;
      c.height = Math.round((2048 * o.h) / o.w);
      const g = c.getContext('2d')!;
      g.fillStyle = '#000';
      g.fillRect(0, 0, c.width, c.height);
      g.fillStyle = g.strokeStyle = '#fff';
      o.marks(g, c.width, c.height);
      this.marks = new THREE.CanvasTexture(c);
      this.marks.anisotropy = 8;
    }
    this.u = {
      uTile: { value: tile },
      uHalf: { value: new THREE.Vector2(o.w / 2, o.h / 2) },
      uGap: { value: new THREE.Color(o.gap ?? '#0a0716') },
      uIdle: { value: new THREE.Color(o.idle ?? '#3a2a7a') },
      uIdleK: { value: o.idleK ?? 0.16 },
      uMarks: { value: this.marks },
      uMarkCol: { value: new THREE.Color(o.markColor ?? '#cfe6ff').multiplyScalar(1.1) },
      uHalves: { value: o.halves ?? 0 },
      uLeft: { value: new THREE.Color(o.left ?? '#ff9f1c') },
      uRight: { value: new THREE.Color(o.right ?? '#3d8bff') },
      uRings: { value: Array.from({ length: RINGS }, () => new THREE.Vector4(0, 0, 99, 0)) },
      uRingCol: { value: Array.from({ length: RINGS }, () => new THREE.Color()) },
      uLamps: { value: Array.from({ length: LAMPS }, () => new THREE.Vector4(0, 0, 1, 0)) },
      uLampCol: { value: Array.from({ length: LAMPS }, () => new THREE.Color()) },
      uBeat: { value: 0 },
      uTimeL: { value: 0 },
      uFlash: { value: new THREE.Color(0, 0, 0) },
      uPower: { value: 1 },
      uPlain: { value: new THREE.Color() },
      uPlainK: { value: 0 },
    };
    const mat = new THREE.MeshStandardMaterial({ color: o.base ?? '#241a4a', roughness: o.roughness ?? 0.32, metalness: 0.1 });
    mat.onBeforeCompile = (sh) => {
      Object.assign(sh.uniforms, this.u);
      sh.vertexShader = sh.vertexShader
        .replace('#include <common>', '#include <common>\nvarying vec2 vLed;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvLed = vec2(position.x, -position.y);');
      sh.fragmentShader = sh.fragmentShader
        .replace(
          '#include <common>',
          /* glsl */ `#include <common>
          varying vec2 vLed;
          uniform float uTile; uniform vec2 uHalf; uniform vec3 uGap; uniform vec3 uIdle; uniform float uIdleK;
          uniform sampler2D uMarks; uniform vec3 uMarkCol; uniform float uHalves; uniform vec3 uLeft; uniform vec3 uRight;
          uniform vec4 uRings[${RINGS}]; uniform vec3 uRingCol[${RINGS}]; uniform vec4 uLamps[${LAMPS}]; uniform vec3 uLampCol[${LAMPS}];
          uniform float uBeat; uniform float uTimeL; uniform vec3 uFlash; uniform float uPower; uniform vec3 uPlain; uniform float uPlainK;
          float ledHash(vec2 p) { return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }`,
        )
        .replace(
          '#include <color_fragment>',
          /* glsl */ `#include <color_fragment>
          vec2 ledG = (vLed + uHalf) / uTile;
          vec2 ledC = (floor(ledG) + 0.5) * uTile - uHalf;
          vec2 ledF = fract(ledG);
          vec2 ledW = fwidth(ledG) * 1.2;
          vec2 ledE = smoothstep(vec2(0.0), ledW + 0.045, min(ledF, 1.0 - ledF));
          float ledOn = ledE.x * ledE.y;
          diffuseColor.rgb = mix(uGap, diffuseColor.rgb, ledOn);
          diffuseColor.rgb = mix(diffuseColor.rgb, uPlain * (0.93 + 0.07 * ledOn), uPlainK);`,
        )
        .replace(
          '#include <roughnessmap_fragment>',
          /* glsl */ `#include <roughnessmap_fragment>
          roughnessFactor = mix(0.75, roughnessFactor, ledOn);`,
        )
        .replace(
          '#include <emissivemap_fragment>',
          /* glsl */ `#include <emissivemap_fragment>
          {
            float h = ledHash(floor(ledG));
            vec3 led = uIdle * uIdleK * (0.55 + 0.45 * sin(uTimeL * (0.4 + h) + h * 40.0)) * (1.0 + uBeat * 0.2);
            vec3 half_ = ledC.x < 0.0 ? uLeft : uRight;
            led += half_ * uHalves * (0.35 + 0.65 * smoothstep(0.0, uHalf.x, abs(ledC.x))) * (0.75 + 0.25 * h);
            for (int i = 0; i < ${RINGS}; i++) {
              vec4 r = uRings[i];
              if (r.w <= 0.001) continue;
              float d = length(ledC - r.xy) - r.z * 15.0;
              led += uRingCol[i] * exp(-d * d * 0.55) * r.w * exp(-r.z * 2.3);
            }
            for (int i = 0; i < ${LAMPS}; i++) {
              vec4 l = uLamps[i];
              if (l.w <= 0.001) continue;
              vec2 q = ledC - l.xy;
              led += uLampCol[i] * exp(-dot(q, q) / (l.z * l.z)) * l.w;
            }
            // a tile is a bit brighter in the middle
            vec2 m = ledF - 0.5;
            led *= ledOn * (1.12 - dot(m, m) * 1.1);
            totalEmissiveRadiance += (led + uFlash * ledOn) * uPower;
            ${o.marks ? 'totalEmissiveRadiance += uMarkCol * texture2D(uMarks, vec2(vLed.x, -vLed.y) / (uHalf * 2.0) + 0.5).r;' : ''}
          }`,
        );
    };
    mat.customProgramCacheKey = () => `led${o.marks ? 1 : 0}`;
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(o.w, o.h), mat);
    this.mesh.rotation.x = -Math.PI / 2;
    this.mesh.receiveShadow = true;
    this.mesh.userData.noCast = true;
  }

  /** A ring of light that spreads out from a point. */
  ring(x: number, z: number, color: THREE.ColorRepresentation, strength = 1): void {
    const i = this.next;
    this.next = (this.next + 1) % RINGS;
    (this.u.uRings.value as THREE.Vector4[])[i].set(x, z, 0, strength);
    (this.u.uRingCol.value as THREE.Color[])[i].set(color);
  }

  /** The tiles around a point shine (lamp 0–9). Strength 0 turns it off. */
  lamp(i: number, x: number, z: number, color: THREE.ColorRepresentation, radius = 2, strength = 1): void {
    (this.u.uLamps.value as THREE.Vector4[])[i].set(x, z, radius, strength);
    (this.u.uLampCol.value as THREE.Color[])[i].set(color);
  }

  /** The whole floor lights up for a moment. */
  flash(color: THREE.ColorRepresentation, k = 1): void {
    (this.u.uFlash.value as THREE.Color).set(color).multiplyScalar(k * CONFIG.look.flash);
  }

  /** Old computers can't do light: turn it down (0–1), and paint the floor a flat colour instead. */
  dress(power: number, plain: string | null): void {
    this.u.uPower.value = power;
    this.u.uPlainK.value = plain ? 1 : 0;
    if (plain) (this.u.uPlain.value as THREE.Color).set(plain);
  }

  /** How much the halves are lit in the teams' colours. */
  set halves(k: number) {
    this.u.uHalves.value = k;
  }

  update(dt: number, beat = 0): void {
    for (const r of this.u.uRings.value as THREE.Vector4[]) {
      if (r.w <= 0) continue;
      r.z += dt;
      if (r.z > 2.6) r.w = 0;
    }
    this.u.uTimeL.value += dt;
    this.u.uBeat.value = beat;
    (this.u.uFlash.value as THREE.Color).multiplyScalar(Math.exp(-dt * 3.5));
  }

  dispose(): void {
    this.marks?.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
