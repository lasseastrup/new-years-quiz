import * as THREE from 'three';
import { Fur, type FurOpts } from '../../engine/gfx/fur.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Parts for the big animals: eyes that can look, blink and grow, and soft
//  arms and tails that bend.
// ─────────────────────────────────────────────────────────────────────────────

const clamp01 = (v: number) => (v < 0 ? 0 : v > 1 ? 1 : v);
const tmp = new THREE.Vector3();
const tmp2 = new THREE.Vector3();
const tmpQ = new THREE.Quaternion();
const Z = new THREE.Vector3(0, 0, 1);

export interface EyeOpts {
  radius: number;
  iris: string;
  /** A darker ring around the iris. */
  rim: string;
  /** Upright and narrow like a cat's (1) or round (0). */
  slit?: number;
  /** The eyelid's colour. */
  lid: string;
  /** How much of the eye the iris fills (0–1). */
  size?: number;
  white?: string;
}

/** An eyeball with eyelids. `root` faces +z. */
export class Eye {
  readonly root = new THREE.Group();
  private ball: THREE.Mesh;
  private lids: THREE.Mesh[] = [];
  private u: { uPupil: THREE.IUniform<number> };
  private blinkT = 1 + Math.random() * 4;
  private blink = 0;
  /** 0 = shut, 1 = wide open. */
  open = 1;
  /** How big the pupil is, 0–1 (big = excited, small = angry). */
  pupil = 0.5;
  private openNow = 1;
  private pupilNow = 0.5;
  /** Where it looks, relative to straight ahead (radians: sideways, up). */
  readonly aim = new THREE.Vector2();
  private aimNow = new THREE.Vector2();

  constructor(o: EyeOpts) {
    this.u = { uPupil: { value: 0.5 } };
    const m = new THREE.MeshPhysicalMaterial({ color: '#ffffff', roughness: 0.18, clearcoat: 1, clearcoatRoughness: 0.03 });
    const iris = new THREE.Color(o.iris);
    const rim = new THREE.Color(o.rim);
    const white = new THREE.Color(o.white ?? '#fffaf0');
    m.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.u, { uIris: { value: iris }, uRimC: { value: rim }, uWhite: { value: white } });
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nvarying vec3 vEye;').replace('#include <begin_vertex>', '#include <begin_vertex>\nvEye = normalize(position);');
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', '#include <common>\nvarying vec3 vEye; uniform float uPupil; uniform vec3 uIris; uniform vec3 uRimC; uniform vec3 uWhite;')
        .replace(
          '#include <color_fragment>',
          `{
            vec3 e = normalize(vEye);
            float r = acos(clamp(e.z, -1.0, 1.0));
            float R = ${((o.size ?? 0.8) * 1.05).toFixed(3)};
            float a = atan(e.y, e.x);
            float fibre = 0.5 + 0.5 * sin(a * 34.0 + sin(a * 9.0) * 2.0);
            vec3 ir = mix(uIris * 1.25, uRimC, smoothstep(R * 0.35, R, r)) * (0.86 + 0.24 * fibre * smoothstep(0.1, R, r));
            ir += uIris * 0.55 * (1.0 - smoothstep(-0.65, 0.35, e.y / max(R, 0.01)));
            vec2 q = e.xy / R;
            q.x *= mix(1.0, 2.9 - 2.0 * uPupil, ${(o.slit ?? 0).toFixed(2)});
            float p = length(q) / mix(0.34, 0.86, uPupil);
            ir = mix(vec3(0.004, 0.004, 0.008), ir, smoothstep(0.92, 1.06, p));
            vec3 c = mix(ir, uWhite, smoothstep(R * 0.97, R * 1.03, r));
            c *= 1.0 - 0.45 * smoothstep(R * 0.88, R * 0.99, r) * (1.0 - smoothstep(R * 1.0, R * 1.12, r));
            // two painted highlights: the eye looks alive in any light
            float hi = (1.0 - smoothstep(0.12, 0.17, length(e.xy - vec2(-0.27, 0.33)))) + 0.55 * (1.0 - smoothstep(0.05, 0.085, length(e.xy - vec2(0.26, -0.28))));
            diffuseColor.rgb = c;
            gHi = hi;
          }`,
        )
        .replace('void main() {', 'float gHi = 0.0;\nvoid main() {')
        .replace('#include <opaque_fragment>', 'outgoingLight += diffuseColor.rgb * 0.18 + vec3(gHi) * 1.1;\n#include <opaque_fragment>');
    };
    m.customProgramCacheKey = () => `eye|${o.slit ?? 0}|${o.size ?? 0.8}`;
    this.ball = new THREE.Mesh(new THREE.SphereGeometry(o.radius, 32, 24), m);
    this.root.add(this.ball);
    // the lids: halves of a slightly bigger ball that turn over the eye
    const lid = new THREE.MeshStandardMaterial({ color: o.lid, roughness: 0.85, side: THREE.DoubleSide });
    for (const s of [1, -1]) {
      const g = new THREE.SphereGeometry(o.radius * 1.05, 28, 12, 0, Math.PI * 2, 0, Math.PI / 2);
      if (s < 0) g.rotateX(Math.PI);
      const l = new THREE.Mesh(g, lid);
      this.lids.push(l);
      this.root.add(l);
    }
  }

  update(dt: number): void {
    this.blinkT -= dt;
    if (this.blinkT <= 0) {
      this.blink = 1;
      this.blinkT = 2.2 + Math.random() * 4.5;
    }
    this.blink = Math.max(0, this.blink - dt * 6.5);
    const k = 1 - Math.exp(-dt * 11);
    this.openNow += (this.open - this.openNow) * k;
    this.pupilNow += (this.pupil - this.pupilNow) * (1 - Math.exp(-dt * 7));
    this.aimNow.lerp(this.aim, 1 - Math.exp(-dt * 14));
    this.u.uPupil.value = this.pupilNow;
    this.ball.rotation.set(-this.aimNow.y, this.aimNow.x, 0);
    const shut = Math.sin(Math.min(1, this.blink) * Math.PI) * 1;
    const open = clamp01(this.openNow * (1 - shut));
    // open = the lids are turned back into the head
    this.lids[0].rotation.x = THREE.MathUtils.lerp(0.36, -1.02, open);
    this.lids[1].rotation.x = THREE.MathUtils.lerp(0.33, 1.08, open);
  }
}

/** A soft round limb along a bending line (an arm, a tail), covered in fur. */
export class FurTube {
  readonly fur: Fur;
  /** The middle line. Move the points, then call update(). */
  readonly points: THREE.Vector3[];
  private geo: THREE.BufferGeometry;
  private curve: THREE.CatmullRomCurve3;

  constructor(
    n: number,
    /** The radius along it (t = 0–1). */
    private radius: (t: number) => number,
    color: (t: number, a: number) => string,
    opts: FurOpts,
    fur: (t: number) => number = () => 1,
    private rings = 30,
    private sides = 14,
    /** How much of the length the round tip takes up. */
    private cap = 0.045,
  ) {
    this.points = [...Array(n).keys()].map((i) => new THREE.Vector3(0, 0, i));
    this.curve = new THREE.CatmullRomCurve3(this.points, false, 'centripetal');
    const count = (rings + 1) * (sides + 1);
    const g = (this.geo = new THREE.BufferGeometry());
    for (const [name, size] of [['position', 3], ['normal', 3], ['color', 3], ['fur', 1]] as const) g.setAttribute(name, new THREE.BufferAttribute(new Float32Array(count * size), size));
    const idx: number[] = [];
    const c = new THREE.Color();
    for (let i = 0; i <= rings; i++) {
      for (let j = 0; j <= sides; j++) {
        const q = i * (sides + 1) + j;
        c.set(color(this.along(i), (j / sides) * Math.PI * 2));
        (g.attributes.color as THREE.BufferAttribute).setXYZ(q, c.r, c.g, c.b);
        (g.attributes.fur as THREE.BufferAttribute).setX(q, fur(this.along(i)));
        if (i < rings && j < sides) idx.push(q, q + 1, q + sides + 1, q + 1, q + sides + 2, q + sides + 1);
      }
    }
    g.setIndex(idx);
    (g.attributes.position as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    (g.attributes.normal as THREE.BufferAttribute).setUsage(THREE.DynamicDrawUsage);
    this.fur = new Fur(g, opts);
    this.fur.skin.frustumCulled = false;
    this.update();
  }

  get root(): THREE.Group {
    return this.fur.root;
  }

  /** Where ring `i` sits (0–1): the last five are close together and make the round tip. */
  private along(i: number): number {
    const n = this.rings - 5;
    if (i <= n) return (i / n) * (1 - this.cap);
    return 1 - this.cap + this.cap * Math.sin(((i - n) / 5) * Math.PI * 0.5);
  }

  /** The radius with the round tip. */
  private thick(t: number): number {
    const x = Math.max(0, (t - (1 - this.cap)) / this.cap);
    return this.radius(t) * Math.sqrt(Math.max(0, 1 - x * x));
  }

  update(): void {
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const nor = this.geo.attributes.normal as THREE.BufferAttribute;
    this.curve.updateArcLengths();
    const side = tmp2;
    for (let i = 0; i <= this.rings; i++) {
      const t = this.along(i);
      const p = this.curve.getPoint(t);
      const d = this.curve.getTangent(t);
      // a frame that doesn't twist: carried along from straight ahead
      tmpQ.setFromUnitVectors(Z, d);
      const r = this.thick(t);
      const e = 0.006;
      const slope = i === this.rings ? -8 : (this.thick(Math.min(1, t + e)) - this.thick(Math.max(0, t - e))) / ((Math.min(1, t + e) - Math.max(0, t - e)) * Math.max(0.01, this.curve.getLength()));
      for (let j = 0; j <= this.sides; j++) {
        const a = (j / this.sides) * Math.PI * 2;
        side.set(Math.cos(a), Math.sin(a), 0).applyQuaternion(tmpQ);
        tmp.copy(p).addScaledVector(side, r);
        const q = i * (this.sides + 1) + j;
        pos.setXYZ(q, tmp.x, tmp.y, tmp.z);
        side.addScaledVector(d, -slope).normalize();
        nor.setXYZ(q, side.x, side.y, side.z);
      }
    }
    pos.needsUpdate = true;
    nor.needsUpdate = true;
  }
}
