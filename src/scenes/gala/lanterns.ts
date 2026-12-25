import * as THREE from 'three';
import { clamp, rand } from '../../engine/util.ts';
import { LIGHT } from '../../games/final/bulbs.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SKY LANTERNS. When the last rocket has burnt out, all the pictures of the
//  evening go up as lanterns: past us, one at a time, so that everybody can see
//  them once more – and further away hundreds of plain ones, from the town and
//  from everybody on the other side of the wood.
// ─────────────────────────────────────────────────────────────────────────────

/** A paper bag upside down: nearly square, and round at the top. One unit is half its width. */
function bag(round: number, up: number): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const side: number[] = [];
  const idx: number[] = [];
  // (how wide it is at each height, and then over the top)
  const wide = (v: number) => (v < 0.72 ? 0.8 + 0.2 * Math.sin((v / 0.72) * Math.PI * 0.62) : (0.8 + 0.2 * Math.sin(Math.PI * 0.62)) * Math.sqrt(Math.max(0, 1 - ((v - 0.72) / 0.28) ** 2.4)));
  const H = 2.45;
  for (let j = 0; j <= up; j++) {
    const v = j / up;
    const s = wide(v);
    for (let i = 0; i <= round; i++) {
      const a = (i / round) * Math.PI * 2 + Math.PI / 4;
      const [c, d] = [Math.cos(a), Math.sin(a)];
      // a square with round corners
      const r = 1 / Math.pow(Math.abs(c) ** 5 + Math.abs(d) ** 5, 1 / 5);
      pos.push(c * r * s, v * H, d * r * s);
      // which of the four sides, and where on it
      const front = Math.abs(d) >= Math.abs(c);
      const x = front ? (c * r * s) * Math.sign(d) : -(d * r * s) * Math.sign(c);
      uv.push(x * 0.5 + 0.5, v);
      side.push(front ? 1 : 0);
    }
  }
  for (let j = 0; j < up; j++) for (let i = 0; i < round; i++) {
    const a = j * (round + 1) + i;
    const b = a + round + 1;
    idx.push(a, b, a + 1, a + 1, b, b + 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('aFront', new THREE.Float32BufferAttribute(side, 1));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

const PIC_VERT = /* glsl */ `
  attribute float aFront; varying vec2 vUv; varying float vF; varying vec3 vN; varying vec3 vP;
  uniform float uTime; uniform float uSeed;
  void main() {
    vUv = uv; vF = aFront;
    vec3 p = position;
    // the warm air in it makes it breathe
    p.xz *= 1.0 + 0.018 * sin(uTime * 2.1 + uSeed + p.y * 2.0);
    p.x += 0.03 * sin(uTime * 1.3 + uSeed) * (2.45 - p.y);
    vN = normalize(normalMatrix * normal);
    vec4 mv = modelViewMatrix * vec4(p, 1.0);
    vP = mv.xyz;
    gl_Position = projectionMatrix * mv;
  }`;
/** The pictures are shown as they are (see "finished colours" in gfx/pipeline.ts); the paper around them glows. */
const PIC_FRAG = /* glsl */ `
  uniform sampler2D tPic; uniform float uTime; uniform float uSeed; uniform float uRatio; uniform float uK; uniform float uLit;
  varying vec2 vUv; varying float vF; varying vec3 vN; varying vec3 vP;
  void main() {
    float flick = 0.94 + 0.06 * sin(uTime * 9.0 + uSeed) * sin(uTime * 5.3 + uSeed * 2.0);
    float up = vUv.y;
    vec3 paper = mix(vec3(1.0, 0.80, 0.46), vec3(0.93, 0.42, 0.17), smoothstep(0.05, 0.95, up)) * flick;
    // four ribs of bamboo, and a fold where the paper is glued
    float edge = abs(vUv.x - 0.5) * 2.0;
    paper *= 1.0 - 0.28 * smoothstep(0.88, 0.96, edge) - 0.2 * (1.0 - smoothstep(0.0, 0.02, abs(up - 0.04)));
    vec3 col = paper;
    // the print, glued on the front and on the back
    float W = 0.79;
    float H = W * uRatio * (2.0 / 2.45);
    vec2 q = vec2((vUv.x - 0.5) / W + 0.5, (up - 0.40) / H + 0.5);
    if (vF > 0.5 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0) {
      vec3 pic = texture2D(tPic, q).rgb;
      col = pic * vec3(1.0, 0.965, 0.9) * (0.95 + 0.05 * flick) + vec3(0.035, 0.018, 0.0);
    }
    float rim = 1.0 - abs(dot(normalize(vN), normalize(-vP)));
    col *= 1.0 - 0.34 * rim * rim;
    if (!gl_FrontFacing) col = vec3(1.0, 0.82, 0.5) * (1.0 - 0.6 * up);
    col = clamp(col * uLit, 0.0, 1.0);
    gl_FragColor = vec4(col, 8.0);
  }`;

const FLAME = /* glsl */ `
  varying vec2 vUv; uniform float uTime; uniform float uSeed; uniform float uK;
  void main() {
    vec2 p = (vUv - 0.5) * 2.0;
    float r = length(p);
    float halo = exp(-r * r * 3.6) - 0.028;
    float flick = 0.9 + 0.1 * sin(uTime * 11.0 + uSeed);
    gl_FragColor = vec4(vec3(1.0, 0.52, 0.18) * 0.62 * flick, max(0.0, halo) * uK);
  }`;

/** One with a picture on it. */
class Lantern {
  readonly root = new THREE.Group();
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly halo: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private tex: THREE.CanvasTexture | null = null;
  /** Seconds since it was let go (null = it's waiting). */
  t: number | null = null;
  from = new THREE.Vector3();
  drift = new THREE.Vector3();
  size = 1.5;
  secs = 12;
  turn = 0;
  private readonly seed = rand(0, 60);

  constructor(geo: THREE.BufferGeometry) {
    this.mesh = new THREE.Mesh(geo, new THREE.ShaderMaterial({
      name: 'Lantern', vertexShader: PIC_VERT, fragmentShader: PIC_FRAG, side: THREE.DoubleSide, blending: THREE.NoBlending, toneMapped: false,
      uniforms: { tPic: { value: null }, uTime: { value: 0 }, uSeed: { value: this.seed }, uRatio: { value: 0.94 }, uK: { value: 1 }, uLit: { value: 1 } },
    }));
    this.mesh.position.y = -1.1;
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(7.4, 7.4), new THREE.ShaderMaterial({
      name: 'LanternGlow', vertexShader: 'varying vec2 vUv; void main() { vUv = uv; vec4 mv = modelViewMatrix * vec4(0.0, 0.0, 0.0, 1.0); float s = length(modelMatrix[0].xyz); mv.xy += position.xy * s; mv.z -= 1.4 * s; gl_Position = projectionMatrix * mv; }',
      fragmentShader: FLAME, transparent: true, depthWrite: false, ...LIGHT,
      uniforms: { uTime: this.mesh.material.uniforms.uTime, uSeed: { value: this.seed }, uK: { value: 1 } },
    }));
    this.halo.renderOrder = 3;
    this.root.add(this.mesh, this.halo);
    this.root.visible = false;
    this.mesh.userData.noShadow = this.halo.userData.noShadow = true;
  }

  show(pic: HTMLCanvasElement): void {
    this.tex?.dispose();
    this.tex = new THREE.CanvasTexture(pic);
    this.tex.colorSpace = THREE.NoColorSpace;
    this.tex.anisotropy = 4;
    const u = this.mesh.material.uniforms;
    u.tPic.value = this.tex;
    u.uRatio.value = pic.height / pic.width;
  }

  update(dt: number, time: number): void {
    const { root } = this;
    if (this.t === null) return void (root.visible = false);
    this.t += dt;
    const k = this.t / this.secs;
    root.visible = this.t >= 0;
    if (!root.visible) return;
    this.mesh.material.uniforms.uTime.value = time;
    const slow = this.t * (0.55 + 0.45 * clamp(this.t / 3));
    root.position.copy(this.from).addScaledVector(this.drift, slow);
    root.position.x += Math.sin(time * 0.62 + this.seed) * 0.35;
    // (with the picture towards us most of the time)
    root.rotation.set(Math.sin(time * 0.9 + this.seed) * 0.05, this.turn + Math.sin(time * 0.43 + this.seed) * 0.42, Math.sin(time * 0.71 + this.seed * 2) * 0.07);
    root.scale.setScalar(this.size * clamp(this.t / 0.7));
    if (k >= 1) this.t = null;
  }

  dispose(): void {
    this.tex?.dispose();
  }
}

const FAR_VERT = /* glsl */ `
  attribute vec4 aAt; attribute vec3 aHow;
  uniform float uT; varying float vV; varying float vK; varying vec3 vN;
  void main() {
    // aAt = where from, and how big · aHow = when, how fast, seed
    float t = uT - aHow.x;
    float up = max(t, 0.0) * aHow.y;
    float far = 1.0 - smoothstep(190.0, 260.0, up);
    vec3 at = aAt.xyz + vec3(up * 0.16 + sin(t * 0.3 + aHow.z) * 2.0, up, sin(t * 0.21 + aHow.z * 2.0) * 2.0);
    float s = aAt.w * smoothstep(0.0, 2.0, t) * far;
    float a = t * 0.3 + aHow.z; float c = cos(a); float n = sin(a);
    vec3 p = position * s; p.xz = mat2(c, -n, n, c) * p.xz;
    vV = position.y / 2.45; vN = normal;
    vK = 0.86 + 0.14 * sin(t * 7.0 + aHow.z * 9.0);
    gl_Position = projectionMatrix * viewMatrix * vec4(at + p, 1.0);
  }`;
const FAR_FRAG = /* glsl */ `
  varying float vV; varying float vK; varying vec3 vN;
  void main() {
    vec3 c = mix(vec3(1.0, 0.72, 0.32), vec3(0.95, 0.26, 0.07), smoothstep(0.0, 1.0, vV));
    gl_FragColor = vec4(c * vK * 1.35, 1.0);
  }`;

export class Lanterns {
  readonly root = new THREE.Group();
  private readonly near: Lantern[] = [];
  private readonly far: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly pics: HTMLCanvasElement[] = [];
  private n = 0;
  private t = 0;
  /** They come past us, one at a time. */
  private stream = 0;
  private wait = 0;
  private place = 0;
  /** Somebody stands here (x) and wants to be seen: nothing flies past right in front of them. */
  keep: number | null = null;

  /** `past`: where they come up on their way past the camera (a little nearer or further away each time). */
  constructor(private readonly past: THREE.Vector3, many = 170) {
    const geo = bag(40, 14);
    for (let i = 0; i < 7; i++) {
      const l = new Lantern(geo);
      this.near.push(l);
      this.root.add(l.root);
    }
    const small = bag(12, 5);
    const at = new Float32Array(many * 4);
    const how = new Float32Array(many * 3);
    for (let i = 0; i < many; i++) {
      // from the shore to far out over the town; most of them where we look
      const a = (Math.random() ** 1.3) * (Math.random() < 0.5 ? -1 : 1) * 1.15;
      const r = 70 + (Math.random() ** 1.5) * 320;
      at.set([Math.sin(a) * r, 2, -Math.cos(a) * r, rand(0.9, 1.5) * (1 + r / 240)], i * 4);
      how.set([rand(0, 34) + r * 0.02, rand(3.2, 5.2) * (0.75 + r / 420), rand(0, 9)], i * 3);
    }
    small.setAttribute('aAt', new THREE.InstancedBufferAttribute(at, 4));
    small.setAttribute('aHow', new THREE.InstancedBufferAttribute(how, 3));
    this.far = new THREE.InstancedMesh(small, new THREE.ShaderMaterial({ name: 'FarLanterns', vertexShader: FAR_VERT, fragmentShader: FAR_FRAG, uniforms: { uT: { value: -1 } }, side: THREE.DoubleSide }), many);
    this.far.frustumCulled = false;
    this.far.visible = false;
    this.root.add(this.far);
    this.root.name = 'lanterns';
  }

  /** One more picture there is a lantern for. */
  add(pic: HTMLCanvasElement): void {
    this.pics.push(pic);
  }
  get count(): number {
    return this.pics.length;
  }
  /** (Pictures are put on in good time, so that nothing has to be fetched while they fly.) */
  ready(renderer: THREE.WebGLRenderer): void {
    for (const l of this.near) {
      this.next(l);
      const t = l.mesh.material.uniforms.tPic.value as THREE.Texture | null;
      if (t) renderer.initTexture(t);
    }
  }
  private next(l: Lantern): void {
    const pic = this.pics[this.n++ % Math.max(1, this.pics.length)];
    if (pic) l.show(pic);
  }

  /** Everybody lets go of one, from where they stand. */
  release(hands: THREE.Vector3[]): void {
    this.far.visible = true;
    this.t = 0;
    hands.slice(0, this.near.length).forEach((p, i) => {
      const l = this.near[i];
      l.from.copy(p);
      l.drift.set(rand(-0.12, 0.12) - p.x * 0.015, 1.5, 0.5);
      l.size = 0.62;
      l.secs = 11;
      l.turn = rand(-0.2, 0.2);
      l.t = -i * 0.16;
    });
    this.wait = 6.5;
  }
  /** From now on they come close by. */
  go(): void {
    this.stream = 1;
  }

  update(dt: number): void {
    this.t += dt;
    this.far.material.uniforms.uT.value = this.far.visible ? this.t : -1;
    if (this.stream && this.pics.length) {
      this.wait -= dt;
      if (this.wait <= 0) {
        const l = this.near.find((x) => x.t === null);
        if (l) {
          this.wait = 3.3;
          this.next(l);
          // left, right, left … never in the middle for long
          const free = [-6.6, 6.4, -3.1, 8.6, -8.9, 3.6].filter((x) => this.keep === null || Math.abs(x - this.keep) > 4);
          const x = free[this.place++ % free.length];
          l.from.set(x * 0.92, 0, (this.place % 3) * 0.9).add(this.past);
          l.drift.set(-x * 0.018 + rand(-0.05, 0.05), 1.42, -0.34);
          l.size = 1.42;
          l.secs = 14;
          l.turn = Math.atan2(-x, 12) * 0.8;
          l.t = 0;
        } else this.wait = 0.5;
      }
    }
    for (const l of this.near) l.update(dt, this.t);
  }

  dispose(): void {
    for (const l of this.near) l.dispose();
  }
}
