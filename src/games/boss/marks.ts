import * as THREE from 'three';
import { VIVID } from './scales.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Flat things on the snow that keep their colours: the red marks where
//  something is about to hit, and the blots of paint.
// ─────────────────────────────────────────────────────────────────────────────

const VERT = /* glsl */ `
  attribute vec4 iAt;
  attribute vec4 iBox;
  attribute vec3 iCol;
  varying vec2 vP;
  varying vec4 vBox;
  varying vec3 vCol;
  void main() {
    vP = position.xy * (iBox.xy + 0.4);
    vBox = iBox;
    vCol = iCol;
    float c = cos(iAt.w), s = sin(iAt.w);
    vec2 q = vec2(vP.x * c - vP.y * s, vP.x * s + vP.y * c);
    gl_Position = projectionMatrix * viewMatrix * vec4(iAt.x + q.x, iAt.y, iAt.z - q.y, 1.0);
  }`;
const FRAG = /* glsl */ `
  uniform float uTime;
  varying vec2 vP;
  varying vec4 vBox;
  varying vec3 vCol;
  void main() {
    // iBox: half width, half height, how far along (0-1), 1 = round
    float d;
    if (vBox.w > 0.5) d = (length(vP / vBox.xy) - 1.0) * min(vBox.x, vBox.y);
    else { vec2 q = abs(vP) - vBox.xy; d = max(q.x, q.y); }
    float full = min(vBox.x, vBox.y);
    // a frame in dashes that run, and hatching that fills it from the middle
    float round = vBox.w > 0.5 ? atan(vP.y, vP.x) * (vBox.x + vBox.y) * 0.5 : (abs(vP.x) / vBox.x > abs(vP.y) / vBox.y ? vP.y : vP.x);
    bool frame = d < 0.0 && d > -0.26 && fract(round * 0.55 - uTime * 0.9) < 0.72;
    bool fill = d < -(1.0 - vBox.z) * full && d < -0.26;
    if (!frame && !fill) discard;
    float stripe = frame ? 1.0 : step(fract((vP.x + vP.y) * 0.42 + uTime * 0.5), 0.5);
    gl_FragColor = vec4(vCol * mix(0.16, 1.0 + 0.5 * vBox.z, stripe), ${VIVID}.0);
  }`;

/** Red marks, drawn anew every frame: begin(), some rect()s and circle()s, end(). */
export class Marks {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private n = 0;
  private at: THREE.InstancedBufferAttribute;
  private box: THREE.InstancedBufferAttribute;
  private col: THREE.InstancedBufferAttribute;
  private c = new THREE.Color();

  constructor(private max = 64) {
    const g = new THREE.InstancedBufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(new Float32Array([-1, -1, 0, 1, -1, 0, 1, 1, 0, -1, 1, 0]), 3));
    g.setIndex([0, 1, 2, 0, 2, 3]);
    const attr = (n: number) => new THREE.InstancedBufferAttribute(new Float32Array(max * n), n).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    g.setAttribute('iAt', (this.at = attr(4)));
    g.setAttribute('iBox', (this.box = attr(4)));
    g.setAttribute('iCol', (this.col = attr(3)));
    g.instanceCount = 0;
    this.mesh = new THREE.Mesh(
      g,
      new THREE.ShaderMaterial({ vertexShader: VERT, fragmentShader: FRAG, uniforms: { uTime: { value: 0 } }, side: THREE.DoubleSide, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -4 }),
    );
    this.mesh.frustumCulled = false;
    this.mesh.userData.noShadow = true;
  }

  begin(dt: number): void {
    this.n = 0;
    this.mesh.material.uniforms.uTime.value += dt;
  }
  private put(x: number, z: number, hx: number, hz: number, k: number, round: number, color: THREE.ColorRepresentation, turn: number): void {
    if (this.n >= this.max || k <= 0) return;
    this.at.setXYZW(this.n, x, 0.06 + this.n * 0.0015, z, turn);
    this.box.setXYZW(this.n, hx, hz, Math.min(1, k), round);
    this.c.set(color);
    this.col.setXYZ(this.n, this.c.r, this.c.g, this.c.b);
    this.n++;
  }
  /** `k` = how close it is to happening (0–1). */
  rect(x: number, z: number, hx: number, hz: number, k: number, color: THREE.ColorRepresentation, turn = 0): void {
    this.put(x, z, hx, hz, k, 0, color, turn);
  }
  circle(x: number, z: number, r: number, k: number, color: THREE.ColorRepresentation): void {
    this.put(x, z, r, r, k, 1, color, 0);
  }
  end(): void {
    this.mesh.geometry.instanceCount = this.n;
    this.at.needsUpdate = this.box.needsUpdate = this.col.needsUpdate = true;
  }
}

/** Blots of wet paint on the snow. The oldest ones go when there are too many. */
export class Blots {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private list: { x: number; z: number; r: number; a: number; k: number }[] = [];
  private next = 0;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private s = new THREE.Vector3();
  private p = new THREE.Vector3();
  private c = new THREE.Color();
  private up = new THREE.Vector3(0, 1, 0);

  constructor(private max = 130) {
    const g = new THREE.PlaneGeometry(2.8, 2.8).rotateX(-Math.PI / 2);
    const mat = new THREE.MeshStandardMaterial({ roughness: 0.16, metalness: 0, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
    mat.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader
        .replace('#include <common>', '#include <common>\n varying vec2 vQ;\n varying float vSeed;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\n vQ = position.xz;\n vSeed = fract(float(gl_InstanceID) * 0.618034) * 9.0;');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          varying vec2 vQ;
          varying float vSeed;
          float bH(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
          float bN(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(bH(i), bH(i + vec2(1.0, 0.0)), f.x), mix(bH(i + vec2(0.0, 1.0)), bH(i + vec2(1.0, 1.0)), f.x), f.y); }
          float blot(vec2 q) {
            float d = length(q);
            vec2 dir = q / max(d, 0.001);
            float R = 0.74 + (bN(dir * 1.8 + vSeed * 7.3) - 0.5) * 0.34 + smoothstep(0.62, 0.9, bN(dir * 4.4 + vSeed * 3.1)) * 0.3;
            float a = 1.0 - smoothstep(R - 0.22, R, d);
            for (int i = 0; i < 5; i++) {
              float k = float(i) + vSeed * 17.0;
              float an = bH(vec2(k, 1.3)) * 6.2832;
              float r = 0.06 + 0.09 * bH(vec2(k, 4.7));
              a = max(a, 1.0 - smoothstep(r * 0.4, r, length(q - vec2(cos(an), sin(an)) * (1.02 + 0.26 * bH(vec2(k, 9.1))))));
            }
            return a;
          }`)
        .replace('#include <color_fragment>', '#include <color_fragment>\n float bThick = blot(vQ);\n if (bThick < 0.08) discard;')
        .replace('#include <normal_fragment_maps>', /* glsl */ `#include <normal_fragment_maps>
          {
            // the edge bulges
            vec2 h = vec2(dFdx(bThick), dFdy(bThick)) * 0.22;
            vec3 px = dFdx(-vViewPosition), py = dFdy(-vViewPosition);
            vec3 r1 = cross(py, normal), r2 = cross(normal, px);
            float det = dot(px, r1);
            if (abs(det) > 1e-7) normal = normalize(abs(det) * normal - sign(det) * (h.x * r1 + h.y * r2));
          }`)
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\n totalEmissiveRadiance += diffuseColor.rgb * 0.34;')
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a = ${VIVID}.0;`);
    };
    this.mesh = new THREE.InstancedMesh(g, mat, max);
    this.mesh.frustumCulled = false;
    this.mesh.receiveShadow = true;
    this.mesh.userData.noCast = true;
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < max; i++) {
      this.mesh.setMatrixAt(i, this.m);
      this.mesh.setColorAt(i, this.c.set('#fff'));
    }
  }

  add(x: number, z: number, r: number, color: THREE.Color): void {
    const i = this.next;
    this.next = (i + 1) % this.max;
    this.list[i] = { x, z, r, a: Math.random() * 6.28, k: 0 };
    this.mesh.setColorAt(i, color);
    this.mesh.instanceColor!.needsUpdate = true;
  }

  update(dt: number): void {
    let moved = false;
    this.list.forEach((b, i) => {
      if (b.k >= 1) return;
      moved = true;
      b.k = Math.min(1, b.k + dt / 0.16);
      const e = 1 - (1 - b.k) ** 3;
      this.m.compose(this.p.set(b.x, 0.03 + i * 0.0002, b.z), this.q.setFromAxisAngle(this.up, b.a), this.s.setScalar(b.r * (0.25 + 0.75 * e)));
      this.mesh.setMatrixAt(i, this.m);
    });
    if (moved) this.mesh.instanceMatrix.needsUpdate = true;
  }

  clear(): void {
    this.m.makeScale(0, 0, 0);
    for (let i = 0; i < this.max; i++) this.mesh.setMatrixAt(i, this.m);
    this.mesh.instanceMatrix.needsUpdate = true;
    this.list = [];
    this.next = 0;
  }
}
