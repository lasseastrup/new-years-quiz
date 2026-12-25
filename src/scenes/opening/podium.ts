import * as THREE from 'three';
import { letters } from '../../engine/gfx/letters.ts';
import { ease } from '../../engine/util.ts';
import { Build, box, type Mats } from '../../games/worlds/kit.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  What comes up through the floor and down from the ceiling when the family is
//  going to be looked at: podiums with rings of light, a box to stand on for the
//  team photo, and the teams' names in neon.
// ─────────────────────────────────────────────────────────────────────────────

/** How high one stands on a podium. */
export const HIGH = 1.15;
const R = 1.72;

const glowing = (color: THREE.ColorRepresentation, power: number): THREE.MeshBasicMaterial =>
  new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(power) });

/** A beam of light from the ceiling: brightest at the top, gone at the floor, and soft at the sides. */
export function beam(color: THREE.ColorRepresentation, r: number, high: number): THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> {
  const g = new THREE.CylinderGeometry(r * 0.2, r, high, 48, 1, true).translate(0, high / 2, 0);
  const m = new THREE.ShaderMaterial({
    uniforms: { uColor: { value: new THREE.Color(color).lerp(new THREE.Color('#ffffff'), 0.45) }, uK: { value: 0 }, uHigh: { value: high } },
    vertexShader: `
      varying float vY;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        vY = position.y;
        vec4 p = modelViewMatrix * vec4(position, 1.0);
        vN = normalMatrix * normal;
        vV = -p.xyz;
        gl_Position = projectionMatrix * p;
      }`,
    fragmentShader: `
      uniform vec3 uColor;
      uniform float uK;
      uniform float uHigh;
      varying float vY;
      varying vec3 vN;
      varying vec3 vV;
      void main() {
        float side = abs(dot(normalize(vN), normalize(vV)));
        float k = pow(side, 2.4) * mix(0.05, 0.34, pow(clamp(vY / uHigh, 0.0, 1.0), 1.4)) * smoothstep(0.0, 1.6, vY);
        gl_FragColor = vec4(uColor * k * uK, 1.0);
      }`,
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
    blending: THREE.AdditiveBlending,
  });
  const o = new THREE.Mesh(g, m);
  o.userData.noShadow = true;
  o.renderOrder = 6;
  return o;
}

export class Podium {
  readonly root = new THREE.Group();
  private readonly rings: { m: THREE.MeshBasicMaterial; on: THREE.Color; at: number }[] = [];
  private readonly light: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly top: THREE.MeshBasicMaterial;
  private readonly color: THREE.Color;
  /** 0–1: how much it shines. */
  on = 0;
  private level = 0;
  private cheer = 0;
  private t = Math.random() * 9;

  constructor(color: string, mats: Mats) {
    this.color = new THREE.Color(color);
    const b = new Build();
    const body = new THREE.LatheGeometry([[0, 0], [R + 0.16, 0], [R + 0.2, 0.06], [R + 0.2, 0.2], [R + 0.12, 0.27], [R, 0.3], [R, HIGH - 0.3], [R + 0.06, HIGH - 0.24], [R + 0.06, HIGH - 0.07], [R, HIGH], [0, HIGH]].map(([x, y]) => new THREE.Vector2(x, y)), 64);
    b.add(mats.get('gloss'), body, '#241a4d', [0, 0, 0]);
    b.add(mats.get('metal'), new THREE.TorusGeometry(R + 0.05, 0.035, 8, 72).rotateX(Math.PI / 2), '#cfd4ff', [0, HIGH - 0.02, 0]);
    // ribs all the way round
    for (let i = 0; i < 24; i++) {
      const a = (i / 24) * Math.PI * 2;
      b.add(mats.get('gloss'), box(0.16, HIGH - 0.66, 0.08, 0.03), '#3a2c74', [Math.sin(a) * R, HIGH / 2, Math.cos(a) * R], [0, a, 0]);
    }
    b.into(this.root);
    for (const [y, r, at] of [[0.29, R + 0.1, 0], [HIGH - 0.155, R + 0.075, 0.3]] as const) {
      const m = glowing(color, 0.05);
      const o = new THREE.Mesh(new THREE.TorusGeometry(r, 0.055, 10, 80).rotateX(Math.PI / 2), m);
      o.position.y = y;
      this.root.add(o);
      this.rings.push({ m, on: this.color.clone(), at });
    }
    // light in the floor one stands on
    this.top = glowing(color, 0.04);
    const disc = new THREE.Mesh(new THREE.RingGeometry(R * 0.74, R * 0.82, 64).rotateX(-Math.PI / 2), this.top);
    disc.position.y = HIGH + 0.012;
    disc.userData.noShadow = true;
    this.root.add(disc);
    this.light = beam(color, R * 1.12, 13);
    this.light.position.y = HIGH;
    this.root.add(this.light);
  }

  /** Whoever stands on it is ready. */
  hurray(): void {
    this.cheer = 1;
  }

  update(dt: number): void {
    this.t += dt;
    this.level += Math.sign(this.on - this.level) * Math.min(Math.abs(this.on - this.level), dt * 1.6);
    this.cheer *= Math.exp(-dt * 1.3);
    this.rings.forEach((r, i) => {
      const k = ease.inOutSine(THREE.MathUtils.clamp((this.level - r.at) / 0.7, 0, 1));
      r.m.color.copy(r.on).multiplyScalar(0.05 + k * (1.55 + 0.22 * Math.sin(this.t * 1.5 + i) + this.cheer * 1.3));
    });
    this.top.color.copy(this.color).multiplyScalar(0.04 + this.level * (0.95 + this.cheer));
    this.light.material.uniforms.uK.value = this.level * (0.62 + this.cheer * 0.7);
    this.light.visible = this.level > 0.01;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (m.isMesh) m.geometry.dispose();
    });
    for (const r of this.rings) r.m.dispose();
    this.top.dispose();
    this.light.material.dispose();
  }
}

/** A long box for those at the back of the team photo. */
export function bench(w: number, high: number, mats: Mats): THREE.Group {
  const g = new THREE.Group();
  const b = new Build();
  b.add(mats.get('gloss'), box(w, high, 2.3, 0.14), '#241a4d', [0, high / 2, 0]);
  b.add(mats.get('metal'), box(w + 0.06, 0.07, 2.36, 0.03), '#cfd4ff', [0, high - 0.1, 0]);
  b.into(g);
  const lamp = new THREE.Mesh(box(w - 0.5, 0.09, 0.06, 0.03), glowing('#ffd36b', 1.5));
  lamp.position.set(0, high - 0.3, 1.17);
  g.add(lamp);
  return g;
}

/** A team's name in neon, on wires from the ceiling. It swings when somebody pushes it. */
export class TeamSign {
  readonly root = new THREE.Group();
  private readonly board = new THREE.Group();
  private readonly tubes: { m: THREE.MeshBasicMaterial; at: number }[] = [];
  private readonly color: THREE.Color;
  /** How high it hangs. */
  y = 17;
  private at = 17;
  private v = 0;
  private swing = 0;
  private swingV = 0;
  /** 0–1: how much of it is lit. */
  on = 0;
  readonly width: number;
  private level = 0;
  private t = Math.random() * 9;

  constructor(text: string, color: string, mats: Mats) {
    this.color = new THREE.Color(color);
    const height = 1.12;
    const o = { height, depth: 0.2, gap: 0.1 };
    const body = letters(text, o);
    const front = letters(text, { ...o, depth: 0.03, bevel: 0 });
    const w = (this.width = body.reduce((a, l) => Math.max(a, Math.abs(l.x) + l.w / 2), 0) * 2 + 1.5);
    const h = 2.1;
    const b = new Build();
    b.add(mats.get('gloss'), box(w, h, 0.3, 0.14), '#1c1238', [0, height / 2, -0.32]);
    for (const s of [-1, 1]) {
      b.add(mats.get('metal'), new THREE.CylinderGeometry(0.028, 0.028, 20, 8), '#8d88b8', [s * w * 0.36, height / 2 + h / 2 + 10, -0.32]);
      b.add(mats.get('metal'), box(0.24, 0.2, 0.36, 0.05), '#cfd4ff', [s * w * 0.36, height / 2 + h / 2 + 0.03, -0.32]);
    }
    body.forEach((l, i) => {
      b.add(mats.get('gloss'), l.geo, '#2a1d52', [l.x, 0, 0]);
      const m = glowing(color, 0.06);
      const tube = new THREE.Mesh(front[i].geo, m);
      tube.position.set(front[i].x, 0, height * 0.15);
      this.board.add(tube);
      this.tubes.push({ m, at: 0.15 + (i / body.length) * 0.5 });
    });
    b.into(this.board);
    // … and one long tube round it all
    const path = new THREE.Path();
    const [x, y, r] = [w / 2 - 0.2, h / 2 - 0.2, 0.36];
    path.moveTo(-x + r, -y);
    path.lineTo(x - r, -y);
    path.quadraticCurveTo(x, -y, x, -y + r);
    path.lineTo(x, y - r);
    path.quadraticCurveTo(x, y, x - r, y);
    path.lineTo(-x + r, y);
    path.quadraticCurveTo(-x, y, -x, y - r);
    path.lineTo(-x, -y + r);
    path.quadraticCurveTo(-x, -y, -x + r, -y);
    const pts = path.getSpacedPoints(120).slice(0, 120).map((p) => new THREE.Vector3(p.x, p.y + height / 2, -0.13));
    const m = glowing(color, 0.06);
    this.board.add(new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts, true, 'centripetal'), 240, 0.045, 8, true), m));
    this.tubes.push({ m, at: 0 });
    // it hangs from a point far above, so it swings like a sign does
    this.board.position.y = -14;
    this.root.add(this.board);
    this.root.position.set(0, 14 + this.at, 0);
    this.root.visible = false;
  }

  nudge(v: number): void {
    this.swingV += v * 0.05;
  }

  update(dt: number): void {
    this.t += dt;
    const h = Math.min(dt, 1 / 30);
    this.v += ((this.y - this.at) * 42 - this.v * 8.5) * h;
    this.at += this.v * h;
    this.swingV += (-this.swing * 14 - this.swingV * 1.6) * h;
    this.swing += this.swingV * h;
    this.root.visible = this.at < 15.8;
    this.root.position.y = 14 + this.at;
    this.root.rotation.set(Math.sin(this.t * 0.7) * 0.004, 0, this.swing + Math.sin(this.t * 0.5) * 0.0035);
    this.level += Math.sign(this.on - this.level) * Math.min(Math.abs(this.on - this.level), dt * 1.1);
    for (const q of this.tubes) {
      const k = ease.inOutSine(THREE.MathUtils.clamp((this.level - q.at) / 0.35, 0, 1));
      q.m.color.copy(this.color).multiplyScalar(0.06 + k * 1.75);
    }
  }
}
