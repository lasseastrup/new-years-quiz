import * as THREE from 'three';

// ─────────────────────────────────────────────────────────────────────────────
//  A soap bubble around somebody nothing can hurt just now. The same sign in
//  every game – and a calm one: a figure that blinks on and off is a lot of
//  flashing on a big screen, and whatever it holds in its hands blinks too.
// ─────────────────────────────────────────────────────────────────────────────

let ball: THREE.SphereGeometry | null = null;

export class Bubble {
  readonly mesh: THREE.Mesh<THREE.SphereGeometry, THREE.ShaderMaterial>;

  constructor(radius: number) {
    ball ??= new THREE.SphereGeometry(1, 36, 24);
    this.mesh = new THREE.Mesh(
      ball,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        uniforms: { uCol: { value: new THREE.Color('#ffffff') }, uTime: { value: 0 }, uK: { value: 1 } },
        vertexShader: /* glsl */ `
          varying vec3 vN; varying vec3 vV; varying vec3 vP; uniform float uTime;
          void main() {
            vec3 p = position * (1.0 + 0.02 * sin(uTime * 3.0 + position.y * 4.0 + position.x * 2.0));
            vec4 mv = modelViewMatrix * vec4(p, 1.0);
            vN = normalMatrix * normal; vV = -mv.xyz; vP = position;
            gl_Position = projectionMatrix * mv;
          }`,
        fragmentShader: /* glsl */ `
          uniform vec3 uCol; uniform float uTime; uniform float uK; varying vec3 vN; varying vec3 vV; varying vec3 vP;
          void main() {
            vec3 n = normalize(vN);
            float f = max(1.0 - abs(dot(n, normalize(vV))), 0.0);
            vec3 film = 0.5 + 0.5 * cos(6.28 * (f * 1.4 + vP.y * 0.35 + uTime * 0.2) + vec3(0.0, 2.1, 4.2));
            float window = smoothstep(0.965, 0.985, dot(n, normalize(vec3(-0.5, 0.62, 0.6))));
            float a = pow(f, 2.4) * 0.72 + 0.04 + window * 0.4;
            gl_FragColor = vec4(mix(mix(uCol, film, 0.4), vec3(1.0), window), min(a, 1.0) * uK);
          }`,
      }),
    );
    this.mesh.scale.setScalar(radius);
    this.mesh.userData.shared = this.mesh.userData.noShadow = true;
    this.mesh.renderOrder = 4;
    this.mesh.visible = false;
  }

  /** `k` = how much of it there is (0 = gone). */
  show(k: number, time: number, color = '#ffffff'): void {
    this.mesh.visible = k > 0.01;
    if (!this.mesh.visible) return;
    const u = this.mesh.material.uniforms;
    u.uK.value = k;
    u.uTime.value = time;
    (u.uCol.value as THREE.Color).set(color);
  }
}
