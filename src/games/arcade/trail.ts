import * as THREE from 'three';

/** A ribbon of light behind something fast, lying flat over the floor. */
export class Trail {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private pts: { x: number; y: number; z: number; w: number }[] = [];
  private pos: Float32Array;
  private uv: Float32Array;
  private readonly n: number;
  private last = new THREE.Vector3(1e6, 0, 0);

  constructor(length = 28, color: THREE.ColorRepresentation = '#ffffff') {
    this.n = length;
    this.pos = new Float32Array(length * 2 * 3);
    this.uv = new Float32Array(length * 2 * 2);
    const idx: number[] = [];
    for (let i = 0; i < length - 1; i++) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 2, a + 1, a + 3);
    }
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.pos, 3).setUsage(THREE.DynamicDrawUsage));
    g.setAttribute('uv', new THREE.BufferAttribute(this.uv, 2).setUsage(THREE.DynamicDrawUsage));
    g.setIndex(idx);
    g.setDrawRange(0, 0);
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({
        transparent: true,
        depthWrite: false,
        side: THREE.DoubleSide,
        blending: THREE.AdditiveBlending,
        uniforms: { uCol: { value: new THREE.Color(color) }, uK: { value: 1 } },
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: /* glsl */ `
          uniform vec3 uCol; uniform float uK; varying vec2 vUv;
          void main() {
            float side = 1.0 - abs(vUv.y * 2.0 - 1.0);
            float a = pow(max(0.0, vUv.x), 1.6) * smoothstep(0.0, 0.55, side) * uK;
            vec3 c = mix(uCol, vec3(1.0), smoothstep(0.55, 1.0, side) * vUv.x * 0.8);
            gl_FragColor = vec4(c * 1.7, a);
          }`,
      }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 4;
    this.mesh.userData.noShadow = true;
  }

  color(c: THREE.ColorRepresentation): void {
    (this.mesh.material.uniforms.uCol.value as THREE.Color).set(c);
  }
  get strength(): number {
    return this.mesh.material.uniforms.uK.value as number;
  }
  set strength(k: number) {
    this.mesh.material.uniforms.uK.value = k;
  }

  /** Start again somewhere else (after a jump). */
  cut(): void {
    this.pts.length = 0;
    this.last.x = 1e6;
    this.mesh.geometry.setDrawRange(0, 0);
  }

  /** Add the place where the thing is now. */
  add(p: THREE.Vector3, width: number): void {
    if (this.last.x < 1e5 && this.last.distanceToSquared(p) < 1e-5) return;
    this.last.copy(p);
    this.pts.push({ x: p.x, y: p.y, z: p.z, w: width });
    if (this.pts.length > this.n) this.pts.shift();
    const m = this.pts.length;
    if (m < 2) return;
    for (let i = 0; i < m; i++) {
      const a = this.pts[Math.max(0, i - 1)];
      const b = this.pts[Math.min(m - 1, i + 1)];
      const c = this.pts[i];
      let dx = b.x - a.x;
      let dz = b.z - a.z;
      const l = Math.hypot(dx, dz) || 1;
      dx /= l;
      dz /= l;
      const k = i / (m - 1);
      const w = c.w * (0.25 + 0.75 * k);
      const q = i * 6;
      this.pos[q] = c.x - dz * w;
      this.pos[q + 1] = c.y;
      this.pos[q + 2] = c.z + dx * w;
      this.pos[q + 3] = c.x + dz * w;
      this.pos[q + 4] = c.y;
      this.pos[q + 5] = c.z - dx * w;
      const u = i * 4;
      this.uv[u] = this.uv[u + 2] = k;
      this.uv[u + 1] = 0;
      this.uv[u + 3] = 1;
    }
    const g = this.mesh.geometry;
    g.attributes.position.needsUpdate = true;
    g.attributes.uv.needsUpdate = true;
    g.setDrawRange(0, (m - 1) * 6);
  }

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
