import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  A visible cone of light: what a spotlight looks like in cold or smoky air.
//  It doesn't light anything up by itself.
// ─────────────────────────────────────────────────────────────────────────────

const DOWN = new THREE.Vector3(0, -1, 0);

const VERT = /* glsl */ `
  varying float vK;
  varying float vFace;
  void main() {
    vK = uv.y;
    vec4 mv = modelViewMatrix * vec4(position, 1.0);
    vec3 n = normalize(normalMatrix * normal);
    vFace = abs(dot(n, normalize(-mv.xyz)));
    gl_Position = projectionMatrix * mv;
  }
`;
const FRAG = /* glsl */ `
  uniform vec3 uColor;
  uniform float uOpacity;
  varying float vK;
  varying float vFace;
  void main() {
    float a = uOpacity * pow(clamp(vFace, 0.0001, 1.0), 1.5) * (0.25 + 0.75 * vK);
    gl_FragColor = vec4(uColor, a);
  }
`;

export class Beam {
  readonly mesh: THREE.Mesh<THREE.ConeGeometry, THREE.ShaderMaterial>;

  constructor(color: THREE.ColorRepresentation, radius: number) {
    const geo = new THREE.ConeGeometry(radius, 1, 40, 1, true);
    geo.translate(0, -0.5, 0); // apex at the origin, opening downwards
    this.mesh = new THREE.Mesh(
      geo,
      new THREE.ShaderMaterial({
        vertexShader: VERT,
        fragmentShader: FRAG,
        uniforms: { uColor: { value: new THREE.Color(color) }, uOpacity: { value: 0 } },
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        side: THREE.DoubleSide,
      }),
    );
    this.mesh.renderOrder = 5;
    this.mesh.visible = false;
  }

  get color(): THREE.Color {
    return this.mesh.material.uniforms.uColor.value as THREE.Color;
  }
  get opacity(): number {
    return this.mesh.material.uniforms.uOpacity.value as number;
  }
  set opacity(v: number) {
    this.mesh.material.uniforms.uOpacity.value = v;
    this.mesh.visible = v > 0.002;
  }

  aim(from: THREE.Vector3, to: THREE.Vector3): void {
    const d = to.clone().sub(from);
    this.mesh.position.copy(from);
    this.mesh.scale.y = d.length();
    this.mesh.quaternion.setFromUnitVectors(DOWN, d.normalize());
  }
}
