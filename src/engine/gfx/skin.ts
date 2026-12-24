import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  The whole screen as a sheet of rubber: a flat picture that hangs right in
//  front of the camera and covers everything, until something behind it starts
//  to push. While it's flat it looks exactly like the picture on it (its colours
//  skip the pipeline, see COMPOSITE_FRAG); where it bulges it gets light and shade.
// ─────────────────────────────────────────────────────────────────────────────

/** Something that pushes from behind: where (0, 0 = the middle, in wall units), how wide and how far out. */
export interface Bump {
  x: number;
  y: number;
  r: number;
  h: number;
}
const BUMPS = 4;

/** How high a bump is `d` of its radii from its middle. The same as `bell` in the shader. */
const bell = (d: number) => 1 / (1 + d ** 4);

const SHAPE = /* glsl */ `
  uniform vec4 uBump[${BUMPS}];
  float bell(float d) { float q = d * d; return 1.0 / (1.0 + q * q); }
  float lift(vec2 p) {
    float z = 0.0;
    for (int i = 0; i < ${BUMPS}; i++) {
      vec4 b = uBump[i];
      if (b.w > 0.0) z = max(z, 0.0) + b.w * bell(length(p - b.xy) / b.z) * (1.0 - 0.75 * smoothstep(0.0, 2.4, z));
    }
    return z;
  }
`;

const VERT = /* glsl */ `
  ${SHAPE}
  varying vec2 vP;
  varying vec3 vView;
  void main() {
    vP = position.xy;
    vec4 v = modelViewMatrix * vec4(position.xy, lift(position.xy), 1.0);
    vView = v.xyz;
    gl_Position = projectionMatrix * v;
  }
`;

const FRAG = /* glsl */ `
  ${SHAPE}
  uniform sampler2D tBack;
  uniform sampler2D tFlat;
  uniform vec2 uWall;
  uniform vec4 uFrame;
  varying vec2 vP;
  varying vec3 vView;

  // A window with a cross in it, bent round the bump: how far from its middle and how wide (in its
  // radii), where on the way round it, and how much of that.
  float pane(vec4 b, vec2 at, float where, float wide, float bright) {
    vec2 d = (vP - b.xy) / b.z;
    vec2 q = vec2((atan(d.y, d.x + 1e-5) - where) / wide, (length(d) - at.x) / at.y);
    vec2 e = 1.0 - smoothstep(0.86, 1.0, abs(q));
    float bars = smoothstep(0.03, 0.09, abs(q.x)) * smoothstep(0.04, 0.12, abs(q.y));
    return e.x * e.y * bars * bright * smoothstep(0.5, 1.6, b.w);
  }

  void main() {
    vec2 uv = vP / uWall + 0.5;
    vec3 col = texture2D(tBack, clamp(uv, 0.0, 1.0)).rgb;
    vec4 f = texture2D(tFlat, clamp(uv * uFrame.zw + uFrame.xy, 0.0, 1.0));
    col = col * (1.0 - f.a) + f.rgb;

    float e = 0.006;
    float z = lift(vP);
    vec3 n = normalize(vec3(z - lift(vP + vec2(e, 0.0)), z - lift(vP + vec2(0.0, e)), e));
    // the light comes from the upper left; flat = exactly as it is
    vec3 l = normalize(vec3(-0.5, 0.72, 0.85));
    float lit = max(dot(n, l), 0.0) / l.z;
    float steep = 1.0 - n.z;
    col *= mix(1.0, 0.34 + 0.66 * min(lit, 1.45), min(1.0, steep * 9.0));
    // stretched rubber is a bit see-through
    col = mix(col, col * 0.7 + vec3(0.32, 0.27, 0.4), smoothstep(0.12, 0.6, steep) * 0.22);
    vec3 v = normalize(-vView);
    // the window of the living room is mirrored in the two big ones, up on the left
    float shine = pane(uBump[0], vec2(0.5, 0.12), 2.62, 0.3, 0.95) + pane(uBump[1], vec2(0.9, 0.09), 2.5, 0.16, 0.3) * step(0.4, uBump[1].w);
    col += vec3(1.0, 0.98, 0.95) * shine;
    col += vec3(0.45, 0.8, 1.0) * pow(clamp(1.0 - dot(n, v), 0.0, 1.0), 3.0) * smoothstep(0.05, 0.5, z) * 0.5;
    gl_FragColor = vec4(clamp(col, 0.0, 1.0), 8.0);
  }
`;

export class Skin {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  readonly bumps: Bump[] = Array.from({ length: BUMPS }, () => ({ x: 0, y: 0, r: 1, h: 0 }));
  /** Shaking: moved this much (wall units). */
  readonly jolt = new THREE.Vector2();
  /** The size of what the camera sees at its distance. */
  readonly w: number;
  readonly h: number;

  /**
   * `back` covers everything, `flat` (premultiplied) lies on top of it inside
   * `frame`: the part of the window it covers (x, y, w, h; 0–1 from the lower left).
   */
  constructor(
    private readonly cam: THREE.PerspectiveCamera,
    /** How far from the camera it hangs. */
    readonly dist: number,
    back: THREE.Texture,
    flat: THREE.Texture,
    frame: [x: number, y: number, w: number, h: number],
  ) {
    this.h = 2 * dist * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2));
    this.w = this.h * cam.aspect;
    const mat = new THREE.ShaderMaterial({
      vertexShader: VERT,
      fragmentShader: FRAG,
      blending: THREE.NoBlending,
      toneMapped: false,
      uniforms: {
        uBump: { value: this.bumps.map(() => new THREE.Vector4(0, 0, 1, 0)) },
        tBack: { value: back },
        tFlat: { value: flat },
        uWall: { value: new THREE.Vector2(this.w, this.h) },
        uFrame: { value: new THREE.Vector4(-frame[0] / frame[2], -frame[1] / frame[3], 1 / frame[2], 1 / frame[3]) },
      },
    });
    // (a little larger than the picture, so that it can shake)
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(this.w * 1.12, this.h * 1.12, 176, 100), mat);
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = this.mesh.receiveShadow = false;
    this.update();
  }

  /** How far out it is at this place (wall units). */
  lift(x: number, y: number): number {
    let z = 0;
    for (const b of this.bumps) if (b.h > 0) z += b.h * bell(Math.hypot(x - b.x, y - b.y) / b.r) * (1 - 0.75 * THREE.MathUtils.smoothstep(z, 0, 2.4));
    return z;
  }

  /** Every frame, after the camera has moved. */
  update(): void {
    const c = this.cam;
    c.updateMatrixWorld();
    this.mesh.quaternion.copy(c.quaternion);
    this.mesh.position.set(this.jolt.x, this.jolt.y, -this.dist).applyQuaternion(c.quaternion).add(c.position);
    const u = this.mesh.material.uniforms.uBump.value as THREE.Vector4[];
    this.bumps.forEach((b, i) => u[i].set(b.x, b.y, b.r, b.h));
  }

  dispose(): void {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
