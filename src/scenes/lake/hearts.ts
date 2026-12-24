import * as THREE from 'three';
import { heartGeo, type Sheet } from './hang.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  HEARTS. Everybody with a controller throws them at the pictures they like:
//  they fly up from the edge of the screen and count when they hit. A heart that
//  hasn't got a picture to go to rises like a balloon instead.
// ─────────────────────────────────────────────────────────────────────────────

/** In the air at once. */
const MANY = 64;

interface Heart {
  on: boolean;
  t: number;
  secs: number;
  from: THREE.Vector3;
  via: THREE.Vector3;
  to: THREE.Vector3;
  size: number;
  spin: number;
  /** Where it's going (null = nowhere: a balloon). */
  sheet: Sheet | null;
}

/** A heart with a white edge (`part` = 0 the edge, 1 the heart itself). */
function drawing(): THREE.BufferGeometry {
  const [edge, heart] = [heartGeo(0.5), heartGeo(0.4)];
  const out = new THREE.BufferGeometry();
  const n = edge.attributes.position.count;
  const m = heart.attributes.position.count;
  const p = new Float32Array((n + m) * 3);
  const part = new Float32Array(n + m);
  p.set(edge.attributes.position.array, 0);
  p.set(heart.attributes.position.array, n * 3);
  part.fill(1, n);
  out.setAttribute('position', new THREE.BufferAttribute(p, 3));
  out.setAttribute('part', new THREE.BufferAttribute(part, 1));
  out.setIndex([...edge.index!.array, ...Array.from(heart.index!.array, (i) => i + n)]);
  edge.dispose();
  heart.dispose();
  return out;
}

const VERT = /* glsl */ `
  attribute vec4 spot; attribute vec4 tone; attribute float part;
  varying vec2 vP; varying vec4 vTone; varying float vPart;
  void main() {
    vP = position.xy; vTone = tone; vPart = part;
    vec4 p = viewMatrix * vec4(spot.xyz, 1.0);
    float a = tone.a;
    vec2 q = position.xy * spot.w;
    p.xyz += vec3(q.x * cos(a) - q.y * sin(a), q.x * sin(a) + q.y * cos(a), part * 0.02);
    gl_Position = projectionMatrix * p;
  }
`;
// (finished colours, see COMPOSITE_FRAG: a heart keeps the team's colour, whatever is burning behind it)
const FRAG = /* glsl */ `
  varying vec2 vP; varying vec4 vTone; varying float vPart;
  void main() {
    vec2 l = (vP - vec2(-0.17, 0.13)) / vec2(0.11, 0.075);
    vec3 c = mix(vec3(1.0), clamp(vTone.rgb * (0.9 + vP.y * 0.5) + (1.0 - smoothstep(0.6, 1.0, length(l))) * 0.55, 0.0, 1.0), step(0.5, vPart));
    gl_FragColor = cameraPosition.y < 0.0 ? vec4(pow(c, vec3(2.2)), 1.0) : vec4(c, 8.0);
  }
`;

const v = new THREE.Vector3();
const c = new THREE.Color();

export class Hearts {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly list: Heart[] = Array.from({ length: MANY }, () => ({ on: false, t: 0, secs: 1, from: new THREE.Vector3(), via: new THREE.Vector3(), to: new THREE.Vector3(), size: 1, spin: 0, sheet: null }));
  private readonly spot = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private readonly tone = new THREE.InstancedBufferAttribute(new Float32Array(MANY * 4), 4).setUsage(THREE.DynamicDrawUsage);
  private next = 0;
  /** One has got there (`sheet` is null when a balloon bursts). */
  onHit: (sheet: Sheet | null, at: THREE.Vector3, color: string) => void = () => {};
  private readonly colors: string[] = Array.from({ length: MANY }, () => '#fff');

  constructor() {
    const g = drawing();
    g.setAttribute('spot', this.spot);
    g.setAttribute('tone', this.tone);
    this.mesh = new THREE.InstancedMesh(g, new THREE.ShaderMaterial({ name: 'Hearts', vertexShader: VERT, fragmentShader: FRAG, blending: THREE.NoBlending, toneMapped: false }), MANY);
    this.mesh.frustumCulled = false;
    this.mesh.userData.noShadow = true;
    this.mesh.name = 'hearts';
  }

  /** From the lower edge of the screen (`x` = −1 left … 1 right) to a picture – or just up. */
  send(cam: THREE.PerspectiveCamera, x: number, color: string, sheet: Sheet | null): void {
    const i = this.next;
    this.next = (this.next + 1) % MANY;
    const h = this.list[i];
    this.colors[i] = color;
    cam.updateMatrixWorld();
    // a place just outside the picture, a few steps in front of whoever is watching
    v.set(x, -1.12, 0.5).unproject(cam).sub(cam.position).normalize();
    h.from.copy(cam.position).addScaledVector(v, 7);
    h.on = true;
    h.t = 0;
    h.sheet = sheet;
    h.spin = (Math.random() - 0.5) * 0.7;
    if (sheet) {
      h.secs = 0.72 + Math.random() * 0.12;
      h.size = 1.15;
      // (they'd all sit on the same spot otherwise)
      h.to.copy(sheet.middle);
      const side = sheet.mesh.rotation.y;
      const off = (Math.random() - 0.5) * sheet.w * 0.55;
      h.to.x += Math.cos(side) * off;
      h.to.z -= Math.sin(side) * off;
      h.to.y += (Math.random() - 0.5) * sheet.h * 0.45;
      h.via.lerpVectors(h.from, h.to, 0.5);
      h.via.y += 3.4 + Math.random() * 1.6;
    } else {
      h.secs = 2.6 + Math.random() * 1.2;
      h.size = 0.8;
      h.to.copy(h.from).addScaledVector(v.set((Math.random() - 0.5) * 3, 0, 0).applyQuaternion(cam.quaternion), 1);
      h.to.y += 7 + Math.random() * 2;
      h.via.lerpVectors(h.from, h.to, 0.4);
      h.via.x += (Math.random() - 0.5) * 2;
    }
  }

  update(dt: number): void {
    let any = false;
    this.list.forEach((h, i) => {
      if (!h.on) {
        this.spot.setW(i, 0);
        return;
      }
      any = true;
      h.t += dt / h.secs;
      if (h.t >= 1) {
        h.on = false;
        this.spot.setW(i, 0);
        if (h.sheet) h.sheet.like();
        this.onHit(h.sheet, h.to, this.colors[i]);
        return;
      }
      const k = h.sheet ? h.t * h.t * (1.6 - 0.6 * h.t) : h.t;
      const [a, b, d] = [(1 - k) * (1 - k), 2 * k * (1 - k), k * k];
      const wave = h.sheet ? 0 : Math.sin(h.t * 9 + i) * 0.25;
      const grow = Math.min(1, h.t * 7);
      this.spot.setXYZW(i, h.from.x * a + h.via.x * b + h.to.x * d + wave, h.from.y * a + h.via.y * b + h.to.y * d, h.from.z * a + h.via.z * b + h.to.z * d, h.size * grow * (1 + Math.sin(h.t * 16) * 0.07));
      c.set(this.colors[i]).convertLinearToSRGB();
      this.tone.setXYZW(i, c.r, c.g, c.b, h.spin * Math.sin(h.t * 6 + 1));
    });
    this.mesh.visible = any;
    this.spot.needsUpdate = this.tone.needsUpdate = true;
  }

  dispose(): void {
    this.mesh.dispose();
  }
}
