import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  Where the winners dance after an arcade game: a round stage that rises out
//  of the floor with rings of light, and spotlights sweeping from above.
// ─────────────────────────────────────────────────────────────────────────────

const BEAM_FRAG = /* glsl */ `
  uniform vec3 uCol; uniform float uK; varying vec2 vUv; varying vec3 vN; varying vec3 vV;
  void main() {
    float side = pow(abs(dot(normalize(vN), normalize(vV))), 2.2);
    gl_FragColor = vec4(uCol, side * (0.05 + 0.5 * pow(max(vUv.y, 0.0), 1.4)) * uK);
  }`;

export type LightBeam = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;

/** A cone of light in the haze, hanging down from its tip. `uniforms.uK` = how bright. */
export function lightBeam(color: THREE.ColorRepresentation, radius = 2.1, length = 17): LightBeam {
  const m = new THREE.Mesh(
    new THREE.ConeGeometry(radius, length, 40, 1, true).translate(0, -length / 2, 0),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      side: THREE.DoubleSide,
      blending: THREE.AdditiveBlending,
      uniforms: { uCol: { value: new THREE.Color(color).multiplyScalar(0.8) }, uK: { value: 0 } },
      vertexShader: 'varying vec2 vUv; varying vec3 vN; varying vec3 vV; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(position, 1.0); vN = normalMatrix * normal; vV = -mv.xyz; gl_Position = projectionMatrix * mv; }',
      fragmentShader: BEAM_FRAG,
    }),
  );
  m.userData.noShadow = true;
  m.renderOrder = 6;
  return m;
}

export class Podium {
  readonly root = new THREE.Group();
  /** The height the winners stand at. */
  readonly top = 1.25;
  private rings: THREE.MeshBasicMaterial[] = [];
  private beams: { m: LightBeam; p: number }[] = [];
  private t = 0;
  private base = new THREE.Color();

  constructor(
    color: string,
    /** How wide: 1 = for one player, 2 = for two. */
    size: number,
  ) {
    this.base.set(color);
    const dark = new THREE.MeshStandardMaterial({ color: '#221a44', roughness: 0.22, metalness: 0.5 });
    const top = new THREE.MeshStandardMaterial({ color, roughness: 0.28, emissive: color, emissiveIntensity: 0.18 });
    const R = 1.9 + size * 1.05;
    for (const [r, h, y] of [[R + 1.1, 0.42, 0.21], [R + 0.5, 0.42, 0.63], [R, 0.42, 1.04]]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(r, r + 0.06, h, 72), y > 1 ? [dark, top, dark] : dark);
      c.position.y = y;
      c.castShadow = c.receiveShadow = true;
      this.root.add(c);
      const m = new THREE.MeshBasicMaterial({ color: this.base });
      const ring = new THREE.Mesh(new THREE.TorusGeometry(r + 0.03, 0.06, 10, 96).rotateX(Math.PI / 2), m);
      ring.position.y = y + h / 2 - 0.02;
      ring.userData.noShadow = true;
      this.rings.push(m);
      this.root.add(ring);
    }
    // beams of light from above
    const cols = [color, '#ffffff', '#ffe14d', color, '#8ae6ff', color];
    cols.forEach((c, i) => {
      const m = lightBeam(c);
      m.position.set((i - 2.5) * 3.1, 15.5, -4.5);
      this.root.add(m);
      this.beams.push({ m, p: i * 1.3 });
    });
  }

  update(dt: number, beat = 0): void {
    this.t += dt;
    this.rings.forEach((m, i) => m.color.copy(this.base).multiplyScalar(1.5 + 0.6 * Math.sin(this.t * 2.4 - i * 1.4) + beat * 0.15));
    for (const b of this.beams) {
      b.m.rotation.z = Math.sin(this.t * 1.1 + b.p) * 0.42;
      b.m.rotation.x = 0.16 + Math.sin(this.t * 0.8 + b.p * 2) * 0.16;
      b.m.material.uniforms.uK.value = Math.min(1, this.t * 0.8) * (0.72 + beat * 0.08);
    }
  }
}
