import * as THREE from 'three';
import { Beam } from '../../engine/gfx/beam.ts';
import { canvasTex } from '../../games/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A whole discotheque that can come down from the sky: a mirror ball, beams of
//  light sweeping over the snow, and the spots that the ball throws around.
//  (Nothing here is a real light: that would mean compiling every material.)
// ─────────────────────────────────────────────────────────────────────────────

const MIRROR_VERT = /* glsl */ `
  varying vec3 vN;
  varying vec2 vUv;
  void main() {
    vN = normalize(mat3(modelMatrix) * normal);
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;
const MIRROR_FRAG = /* glsl */ `
  uniform float uT;
  uniform vec3 uHue;
  varying vec3 vN;
  varying vec2 vUv;
  void main() {
    vec2 cell = floor(vUv * vec2(26.0, 16.0));
    vec2 in_ = abs(fract(vUv * vec2(26.0, 16.0)) - 0.5);
    float h = fract(sin(dot(cell, vec2(12.9898, 78.233))) * 43758.5453);
    // each mirror shows its own bit of the sky, and now and then a lamp
    float sky = clamp(vN.y * 0.5 + 0.5 + (h - 0.5) * 0.7, 0.0, 1.0);
    vec3 c = mix(vec3(0.05, 0.06, 0.16), vec3(0.62, 0.68, 0.95), sky * sky);
    float glint = pow(max(0.0, sin(uT * (1.6 + h) + h * 53.0)), 18.0);
    c += glint * mix(vec3(2.6), uHue * 3.0, step(0.5, h));
    c *= 1.0 - 0.75 * smoothstep(0.42, 0.5, max(in_.x, in_.y));
    gl_FragColor = vec4(c, 1.0);
  }
`;

const COLOURS = ['#ff2f7d', '#29d3ff', '#ffd23f', '#8dff57', '#b45bff', '#ff7a1c'];
const FAR = 22;

export class Disco {
  readonly root = new THREE.Group();
  /** How much of it there is: 0 = nothing, 1 = full. */
  k = 0;
  /** One colour for everything (null = all of them). */
  only: string | null = null;
  private readonly ball = new THREE.Group();
  private readonly mirror = new THREE.ShaderMaterial({ vertexShader: MIRROR_VERT, fragmentShader: MIRROR_FRAG, uniforms: { uT: { value: 0 }, uHue: { value: new THREE.Color() } } });
  private readonly beams: Beam[] = [];
  private readonly pools: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly dots: THREE.Mesh<THREE.CircleGeometry, THREE.MeshBasicMaterial>[] = [];
  private t = 0;

  constructor(private readonly at: THREE.Vector3) {
    const mirror = new THREE.Mesh(new THREE.SphereGeometry(1.35, 52, 32), this.mirror);
    const steel = new THREE.MeshStandardMaterial({ color: '#c9cfe0', metalness: 0.9, roughness: 0.3, envMapIntensity: 2 });
    const cap = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.42, 0.34, 20), steel);
    cap.position.y = 1.42;
    const wire = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 40, 6), steel);
    wire.position.y = 21.5;
    this.ball.add(mirror, cap, wire);
    this.root.add(this.ball);

    const glow = canvasTex(256, 256, (g) => {
      const r = g.createRadialGradient(128, 128, 0, 128, 128, 128);
      r.addColorStop(0, 'rgba(255,255,255,1)');
      r.addColorStop(0.55, 'rgba(255,255,255,.5)');
      r.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = '#000';
      g.fillRect(0, 0, 256, 256);
      g.fillStyle = r;
      g.fillRect(0, 0, 256, 256);
    });
    for (let i = 0; i < 6; i++) {
      const b = new Beam(COLOURS[i], 2.5);
      this.beams.push(b);
      this.root.add(b.mesh);
      const p = new THREE.Mesh(new THREE.CircleGeometry(3.1, 40), new THREE.MeshBasicMaterial({ map: glow, color: COLOURS[i], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      p.rotation.x = -Math.PI / 2;
      p.position.y = 0.07 + i * 0.004;
      this.pools.push(p);
      this.root.add(p);
    }
    const spots = canvasTex(1024, 1024, (g) => {
      g.fillStyle = '#000';
      g.fillRect(0, 0, 1024, 1024);
      for (let ring = 1; ring < 9; ring++) {
        const r = 40 + ring * 54;
        const n = 5 + ring * 3;
        for (let i = 0; i < n; i++) {
          const a = ((i + (ring % 2) * 0.5) / n) * Math.PI * 2;
          const s = 5 + ring * 1.5;
          const x = 512 + Math.cos(a) * r;
          const y = 512 + Math.sin(a) * r;
          const q = g.createRadialGradient(x, y, 0, x, y, s * 1.6);
          q.addColorStop(0, 'rgba(255,255,255,1)');
          q.addColorStop(0.5, 'rgba(255,255,255,.8)');
          q.addColorStop(1, 'rgba(255,255,255,0)');
          g.fillStyle = q;
          g.fillRect(x - s * 2, y - s * 2, s * 4, s * 4);
        }
      }
    });
    for (let i = 0; i < 2; i++) {
      const d = new THREE.Mesh(new THREE.CircleGeometry(FAR, 60), new THREE.MeshBasicMaterial({ map: spots, color: ['#ffffff', '#ff9fd8'][i], transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false }));
      d.rotation.x = -Math.PI / 2;
      d.position.set(at.x, 0.1 + i * 0.01, at.z);
      this.dots.push(d);
      this.root.add(d);
    }
    this.update(0, 0);
  }

  /** `beat` = where the music is, in beats. */
  update(dt: number, beat: number): void {
    this.t += dt;
    const t = this.t;
    const k = this.k;
    const hit = Math.exp(-(((beat % 1) + 1) % 1) * 3);
    this.ball.visible = k > 0.001;
    this.ball.position.set(this.at.x + 5.6, 8.3 + (1 - k) * 16, this.at.z + 2.6);
    this.mirror.uniforms.uT.value = t;
    this.ball.rotation.y = t * 0.9;
    const step = Math.floor(beat / 2);
    (this.mirror.uniforms.uHue.value as THREE.Color).set(this.only ?? COLOURS[((step % 6) + 6) % 6]);
    this.beams.forEach((b, i) => {
      const side = i / 5 - 0.5;
      const from = new THREE.Vector3(this.at.x + side * 34, 19, this.at.z - 5 + Math.abs(side) * 9);
      const w = t * (0.9 + i * 0.13) + i * 1.7;
      const to = new THREE.Vector3(this.at.x + side * 13 + Math.sin(w) * 6.5, 0, this.at.z + 1.5 + Math.cos(w * 0.8) * 4.5);
      b.color.set(this.only ?? COLOURS[(((i + step) % 6) + 6) % 6]);
      b.opacity = k * (0.2 + 0.22 * hit);
      b.aim(from, to);
      const p = this.pools[i];
      p.position.x = to.x;
      p.position.z = to.z;
      p.material.color.copy(b.color);
      p.material.opacity = k * (0.35 + 0.3 * hit);
      p.visible = k > 0.001;
    });
    this.dots.forEach((d, i) => {
      d.rotation.z = t * (i ? -0.32 : 0.42);
      d.material.opacity = k * (0.5 + 0.3 * hit);
      d.visible = k > 0.001;
    });
  }
}
