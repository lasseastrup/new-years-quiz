import * as THREE from 'three';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { DARK_SLIDES, LIGHT_SLIDES, slideAtlas, SLIDE_GLSL } from './slides.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KEDEZILLA's skin: hundreds of slides that lie over each other like scales.
//  Every one of them knows which bone it sits on, can be painted, and can fall
//  off. All of them are drawn at once.
// ─────────────────────────────────────────────────────────────────────────────

/** Slides are 16:9. */
const TALL = 9 / 16;
/** What a material writes as its alpha to keep its colours in a drained world (see pipeline.ts). */
export const VIVID = 4;

/** Slides lie around a bone in rows, like tiles on a tower. */
export interface Coat {
  bone: THREE.Object3D;
  /** Along the bone's y. */
  length: number;
  /** Half the width and half the depth at `v` (0–1 along the bone). */
  rx: (v: number) => number;
  rz: (v: number) => number;
  /** How wide one slide is at `v`. */
  size: (v: number) => number;
  /** 1 = the free edge hangs towards the bone's beginning, -1 = towards its end. */
  hang: 1 | -1;
  /** Round off the beginning or the end: how far the dome reaches past it (as a share of the length). */
  capA?: number;
  capB?: number;
  /** How likely a light slide is at an angle from the front (-π … π). */
  light?: (angle: number, v: number) => number;
}

interface Scale {
  bone: THREE.Object3D;
  local: THREE.Matrix4;
  /** Its middle and its outward direction in the bone's own space. */
  at: THREE.Vector3;
  out: THREE.Vector3;
  size: number;
  /** 0 on the body … 1 gone. While it falls it has a life of its own. */
  loose: { pos: THREE.Vector3; vel: THREE.Vector3; rot: THREE.Quaternion; axis: THREE.Vector3; spin: number; life: number; rest: boolean } | null;
  /** Seen from the front when the monster stands still: these are the ones to paint. */
  front: boolean;
  painted: boolean;
  grow: number;
}

const m4 = new THREE.Matrix4();
const q = new THREE.Quaternion();
const q2 = new THREE.Quaternion();
const v = new THREE.Vector3();
const v2 = new THREE.Vector3();
const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const E = new THREE.Euler();
const HIDDEN = new THREE.Matrix4().makeScale(0, 0, 0);

/** One slide: a thin sheet, one unit wide, that can bend. */
function sheet(): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(1, TALL, 0.022, 4, 3, 1);
  const n = g.attributes.normal as THREE.BufferAttribute;
  const face = new Float32Array(n.count);
  // 1 = the picture, -1 = the back, 0 = the edge
  for (let i = 0; i < n.count; i++) face[i] = Math.abs(n.getZ(i)) > 0.5 ? Math.sign(n.getZ(i)) : 0;
  g.setAttribute('aFace', new THREE.BufferAttribute(face, 1));
  return g;
}

export class Scales {
  readonly mesh: THREE.InstancedMesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  readonly list: Scale[] = [];
  readonly uniforms = {
    uTime: { value: 0 },
    /** The wind in the slides (a roar, a yawn): 0–1. */
    uFlutter: { value: 0 },
    /** The big ones on the back light up: 0–1. */
    uCharge: { value: 0 },
    /** How much the slides shine like screens. */
    uLit: { value: 0.32 },
  };
  /** Paint each slide gets: middle (its own space, one unit wide), radius and pattern; and the colour. */
  private readonly paint: THREE.InstancedBufferAttribute;
  private readonly ink: THREE.InstancedBufferAttribute;
  private readonly card: THREE.InstancedBufferAttribute;
  /** The floor that loose slides land on. */
  floor = 0;
  /** 0 = they whirl around in the air, 1 = they're all in their places. */
  gather = 1;
  private readonly storm: { a: number; r: number; y: number; v: number; born: number }[] = [];

  constructor(max: number) {
    const geo = sheet();
    this.card = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3);
    this.paint = new THREE.InstancedBufferAttribute(new Float32Array(max * 4), 4).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    this.ink = new THREE.InstancedBufferAttribute(new Float32Array(max * 3), 3).setUsage(THREE.DynamicDrawUsage) as THREE.InstancedBufferAttribute;
    geo.setAttribute('aCard', this.card);
    geo.setAttribute('aPaint', this.paint);
    geo.setAttribute('aInk', this.ink);
    const mat = new THREE.MeshStandardMaterial({ map: slideAtlas(), roughness: 0.55, metalness: 0, side: THREE.FrontSide });
    mat.onBeforeCompile = (s) => {
      Object.assign(s.uniforms, this.uniforms);
      s.vertexShader = s.vertexShader
        .replace('#include <common>', /* glsl */ `#include <common>
          attribute float aFace;
          attribute vec3 aCard;
          attribute vec4 aPaint;
          attribute vec3 aInk;
          uniform float uTime;
          uniform float uFlutter;
          varying vec3 vCard;
          varying vec4 vPaint;
          varying vec3 vInk;
          varying vec3 vSheet;`)
        .replace('#include <begin_vertex>', /* glsl */ `#include <begin_vertex>
          vCard = aCard;
          vPaint = aPaint;
          vInk = aInk;
          vSheet = vec3(position.xy, aFace);
          {
            // held at the top edge, free at the bottom
            float free = ${(TALL / 2).toFixed(4)} - position.y;
            float w = sin(uTime * (2.2 + aCard.y * 2.6) + aCard.y * 41.0 + position.x * 2.4);
            // (aCard.z: 0 = loose paper, 1 = one of the stiff plates that light up, 2 = lies on the ground)
            float soft = 1.0 - min(1.0, aCard.z);
            transformed.z += free * free * (0.1 + 0.55 * uFlutter + w * (0.12 + 0.6 * uFlutter)) * soft;
            transformed.z -= position.x * position.x * 0.22 * soft;
          }`);
      s.fragmentShader = s.fragmentShader
        .replace('#include <common>', /* glsl */ `#include <common>
          uniform float uCharge;
          uniform float uLit;
          varying vec3 vCard;
          varying vec4 vPaint;
          varying vec3 vInk;
          varying vec3 vSheet;
          float gInk;
          vec3 gSlide;
          ${MAT_NOISE}
          ${SLIDE_GLSL}`)
        .replace('#include <map_fragment>', /* glsl */ `
          {
            vec2 at = vec2(vSheet.x + 0.5, vSheet.y / ${TALL.toFixed(4)} + 0.5);
            gSlide = texture2D(map, slideUv(vCard.x, at)).rgb;
            vec3 plain = vec3(0.4) * (0.75 + 0.25 * step(0.06, abs(fract(at.y * 9.0) - 0.5)));
            diffuseColor.rgb = vSheet.z > 0.5 ? gSlide : (vSheet.z < -0.5 ? plain : vec3(0.75));
            // a splash of paint: a blob with fingers, and drops around it
            vec2 d = vSheet.xy - vPaint.xy;
            float ang = atan(d.y, d.x);
            float fingers = mNoise(vec2(ang * 2.2 + vPaint.w, vPaint.w * 3.0)) + 0.5 * mNoise(vec2(ang * 5.0 - vPaint.w, vPaint.w));
            float edge = vPaint.z * (0.62 + 0.42 * fingers);
            float blob = (1.0 - smoothstep(edge - 0.03, edge, length(d)));
            float drops = smoothstep(0.66, 0.7, mNoise(vSheet.xy * 17.0 + vPaint.w * 7.0)) * (1.0 - smoothstep(vPaint.z * 0.9, vPaint.z * 1.7, length(d)));
            gInk = vPaint.z > 0.001 ? max(blob, drops) : 0.0;
            diffuseColor.rgb = mix(diffuseColor.rgb, vInk, gInk);
          }`)
        .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\n roughnessFactor = mix(roughnessFactor, 0.2, gInk);')
        .replace('#include <emissivemap_fragment>', /* glsl */ `#include <emissivemap_fragment>
          totalEmissiveRadiance += (vSheet.z > 0.5 ? gSlide : vec3(0.0)) * uLit * (1.0 - gInk) + vInk * gInk * 0.3;
          totalEmissiveRadiance += step(0.5, vCard.z) * step(vCard.z, 1.5) * uCharge * vec3(2.6, 2.7, 3.0) * (0.35 + 0.65 * gSlide);`)
        .replace('#include <dithering_fragment>', `#include <dithering_fragment>\n gl_FragColor.a = mix(1.0, ${VIVID}.0, gInk);`);
    };
    this.mesh = new THREE.InstancedMesh(geo, mat, max);
    this.mesh.count = 0;
    this.mesh.frustumCulled = false;
    this.mesh.castShadow = true;
    this.mesh.receiveShadow = true;
    this.mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  }

  /** Put one slide on a bone. `plate` = one of the stiff ones that light up. */
  add(bone: THREE.Object3D, local: THREE.Matrix4, size: number, light = false, plate = false): void {
    const i = this.list.length;
    if (i >= this.mesh.instanceMatrix.count) return void console.warn('KEDEZILLA has run out of slides');
    const at = new THREE.Vector3().setFromMatrixPosition(local);
    const out = new THREE.Vector3().setFromMatrixColumn(local, 2).normalize();
    this.list.push({ bone, local: local.clone(), at, out, size, loose: null, front: false, painted: false, grow: 1 });
    const pile = light ? LIGHT_SLIDES : DARK_SLIDES;
    this.card.setXYZ(i, pile[Math.floor(Math.random() * pile.length)], Math.random(), plate ? 1 : 0);
    this.mesh.count = i + 1;
  }

  /** Cover a bone with slides, row by row. */
  coat(c: Coat): void {
    const [capA, capB] = [c.capA ?? 0, c.capB ?? 0];
    // the radius, rounded off to nothing at the capped ends
    const cap = (t: number) => {
      const k = t < 0 ? -t / capA : t > 1 ? (t - 1) / capB : 0;
      return Math.sqrt(Math.max(0.0004, 1 - k * k));
    };
    const at01 = (t: number) => Math.min(1, Math.max(0, t));
    const rx = (t: number) => c.rx(at01(t)) * cap(t);
    const rz = (t: number) => c.rz(at01(t)) * cap(t);
    let row = 0;
    let at = -capA;
    while (at < 1 + capB) {
      const size = c.size(at01(at));
      // rows follow the surface: where it's a dome they come closer together along the bone
      const e = 0.01;
      const slope = (rx(at + e) - rx(at - e)) / (2 * e * c.length);
      const step = (size * TALL * 0.66) / c.length / Math.sqrt(1 + Math.min(9, slope * slope));
      at += step * 0.5;
      if (at >= 1 + capB) break;
      const [a, b] = [rx(at), rz(at)];
      const round = Math.PI * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
      const n = Math.max(3, Math.round(round / (size * 0.84)));
      for (let i = 0; i < n; i++) {
        const ang = ((i + (row % 2) * 0.5) / n) * Math.PI * 2 + (Math.random() - 0.5) * 0.05;
        // the slope of the body here, so the slides lie flat on it
        Z.set(Math.sin(ang) / a, 0, Math.cos(ang) / b).normalize();
        Z.y = -slope;
        Z.normalize();
        Y.set(0, c.hang, 0).addScaledVector(Z, -c.hang * Z.y).normalize();
        X.crossVectors(Y, Z);
        const tilt = 0.17 + Math.random() * 0.1;
        m4.makeBasis(X, Y, Z);
        q.setFromRotationMatrix(m4);
        q.multiply(q2.setFromAxisAngle(v.set(1, 0, 0), -tilt)).multiply(q2.setFromAxisAngle(v.set(0, 0, 1), (Math.random() - 0.5) * 0.16));
        v.set(Math.sin(ang) * a, at * c.length, Math.cos(ang) * b).addScaledVector(Z, 0.12 + Math.random() * 0.1);
        const s = size * (0.94 + Math.random() * 0.16);
        const round2 = Math.atan2(Math.sin(ang), Math.cos(ang));
        this.add(c.bone, m4.compose(v, q, v2.setScalar(s)), s, Math.random() < (c.light?.(round2, at01(at)) ?? 0.12));
      }
      at += step * 0.5;
      row++;
    }
  }

  /** Remember which slides can be seen from the front (call it when the body stands as it should). */
  findFront(facing: THREE.Vector3): void {
    for (const s of this.list) {
      s.bone.updateWorldMatrix(true, false);
      v.copy(s.out).transformDirection(s.bone.matrixWorld);
      s.front = v.dot(facing) > 0.12;
    }
  }

  /** How much of the front has been painted (0–1). */
  get done(): number {
    let n = 0;
    let k = 0;
    for (const s of this.list) {
      if (!s.front) continue;
      n++;
      if (s.painted) k++;
    }
    return n ? k / n : 0;
  }

  /** Paint lands: colour every slide within `radius` of a point in the world. Returns how many were new. */
  splash(at: THREE.Vector3, radius: number, color: THREE.Color): number {
    let fresh = 0;
    this.list.forEach((s, i) => {
      if (s.loose) return;
      v.copy(s.at).applyMatrix4(s.bone.matrixWorld);
      const far = v.distanceTo(at);
      if (far > radius + s.size * 0.3) return;
      if (!s.painted) fresh++;
      s.painted = true;
      // where on this slide the middle of the splash is
      m4.multiplyMatrices(s.bone.matrixWorld, s.local).invert();
      v.copy(at).applyMatrix4(m4);
      const local = radius / s.size;
      this.paint.setXYZW(i, v.x * 0.55, v.y * 0.55, Math.max(0.42, Math.min(1.5, local * 1.25 - (far / s.size) * 0.5)), Math.random() * 20);
      this.ink.setXYZ(i, color.r, color.g, color.b);
      this.paint.needsUpdate = this.ink.needsUpdate = true;
    });
    return fresh;
  }

  /** Everything in one colour each (the happy ending) – or grey again (null). */
  paintAll(colors: THREE.Color[] | null): void {
    this.list.forEach((s, i) => {
      s.painted = !!colors;
      if (!colors) return void this.paint.setXYZW(i, 0, 0, 0, 0);
      const c = colors[i % colors.length];
      this.paint.setXYZW(i, 0, 0, 3, Math.random() * 20);
      this.ink.setXYZ(i, c.r, c.g, c.b);
    });
    this.paint.needsUpdate = this.ink.needsUpdate = true;
  }

  /** A slide to throw at: one that hasn't been painted, near `x` if possible. */
  target(x: number, spread: number): { index: number; at: THREE.Vector3 } | null {
    let best = -1;
    let low = Infinity;
    const at = new THREE.Vector3();
    for (let k = 0; k < 40; k++) {
      const i = Math.floor(Math.random() * this.list.length);
      const s = this.list[i];
      if (!s.front || s.loose) continue;
      v.copy(s.at).applyMatrix4(s.bone.matrixWorld);
      const cost = Math.abs(v.x - x) + Math.random() * spread + (s.painted ? 60 : 0);
      if (cost < low) {
        low = cost;
        best = i;
        at.copy(v);
      }
    }
    return best < 0 ? null : { index: best, at };
  }
  /** The slide in the middle of its front at this height (0 = the ground, 1 = the neck). */
  front(k: number): number {
    let best = 0;
    let low = Infinity;
    this.list.forEach((s, i) => {
      if (!s.front || s.loose) return;
      v.copy(s.at).applyMatrix4(s.bone.matrixWorld);
      const cost = Math.abs(v.y - k * 36) + Math.random() * 2.5;
      if (cost < low) [low, best] = [cost, i];
    });
    return best;
  }
  /** Where a slide is right now. */
  where(index: number, out: THREE.Vector3): THREE.Vector3 {
    const s = this.list[index];
    return out.copy(s.at).applyMatrix4(s.bone.matrixWorld);
  }

  /** Tear slides loose around a point (Infinity = all of them), away from it. `painted` = only the ones with paint on. */
  tear(at: THREE.Vector3, radius: number, force: number, share = 1, painted = false): number {
    let n = 0;
    for (const s of this.list) {
      if (s.loose || (painted && !s.painted) || Math.random() > share) continue;
      v.copy(s.at).applyMatrix4(s.bone.matrixWorld);
      if (v.distanceTo(at) > radius) continue;
      m4.multiplyMatrices(s.bone.matrixWorld, s.local);
      const rot = new THREE.Quaternion();
      const pos = new THREE.Vector3();
      m4.decompose(pos, rot, v2);
      const vel = v2.copy(s.out).transformDirection(s.bone.matrixWorld).multiplyScalar(force * (0.5 + Math.random())).clone();
      vel.addScaledVector(v.sub(at).normalize(), force * 0.5);
      vel.y += force * 0.6 * Math.random();
      s.loose = { pos, vel, rot, axis: new THREE.Vector3().randomDirection(), spin: 2 + Math.random() * 7, life: 0, rest: false };
      n++;
    }
    return n;
  }

  /**
   * Let the slides that have fallen off grow back, one by one, and grey. A
   * `share` under 1 leaves holes in it. The old ones stay on the ground.
   */
  heal(seconds = 1, share = 1): void {
    this.list.forEach((s, i) => {
      if (!s.loose) return;
      if (s.loose.life < 14) this.leave(i, s);
      s.painted = false;
      this.paint.setXYZW(i, 0, 0, 0, 0);
      if (Math.random() > share) {
        s.loose.life = 99;
        return;
      }
      s.loose = null;
      s.grow = -Math.random() * seconds * 3;
    });
    this.paint.needsUpdate = true;
  }

  /** Room for `n` slides that just lie on the ground (call it when the body is finished). */
  makeLitter(n: number): void {
    this.litter = { from: this.list.length, n: Math.min(n, this.mesh.instanceMatrix.count - this.list.length), next: 0 };
    this.mesh.count = this.list.length + this.litter.n;
    this.sweep();
  }
  private litter = { from: 0, n: 0, next: 0 };
  /** A slide that has fallen off stays where it landed, when a new one grows out in its place. */
  private leave(i: number, s: Scale): void {
    if (!this.litter.n || !s.loose) return;
    const to = this.litter.from + this.litter.next;
    this.litter.next = (this.litter.next + 1) % this.litter.n;
    this.card.setXYZ(to, this.card.getX(i), this.card.getY(i), 2);
    this.paint.setXYZW(to, this.paint.getX(i), this.paint.getY(i), this.paint.getZ(i), this.paint.getW(i));
    this.ink.setXYZ(to, this.ink.getX(i), this.ink.getY(i), this.ink.getZ(i));
    const at = v.copy(s.loose.pos).setY(this.floor + 0.05 + (to % 9) * 0.014);
    this.mesh.setMatrixAt(to, m4.compose(at, q.setFromEuler(E.set(-Math.PI / 2, 0, Math.random() * 6.28)), v2.setScalar(s.size)));
    this.card.needsUpdate = this.ink.needsUpdate = true;
  }
  /** Clear the ground. */
  sweep(): void {
    for (let i = 0; i < this.litter.n; i++) this.mesh.setMatrixAt(this.litter.from + i, HIDDEN);
    this.mesh.instanceMatrix.needsUpdate = true;
  }

  update(dt: number): void {
    this.uniforms.uTime.value += dt;
    const mesh = this.mesh;
    this.list.forEach((s, i) => {
      const l = s.loose;
      if (l) {
        l.life += dt;
        if (l.life > 14) {
          mesh.setMatrixAt(i, HIDDEN);
          return;
        }
        if (!l.rest) {
          // a sheet of paper sails: slow down, slide sideways, sink
          l.vel.y -= 11 * dt;
          l.vel.multiplyScalar(Math.exp(-dt * 0.9));
          l.vel.y = Math.max(l.vel.y, -7.5);
          l.vel.x += Math.sin(l.life * 3 + i) * 9 * dt;
          l.pos.addScaledVector(l.vel, dt);
          l.rot.premultiply(q.setFromAxisAngle(l.axis, l.spin * dt));
          if (l.pos.y < this.floor + 0.12) {
            l.pos.y = this.floor + 0.08 + (i % 7) * 0.012;
            l.rest = true;
            l.rot.setFromEuler(new THREE.Euler(-Math.PI / 2, 0, Math.random() * 6));
          }
        }
        mesh.setMatrixAt(i, m4.compose(l.pos, l.rot, v2.setScalar(s.size * Math.min(1, (14 - l.life) * 1.5))));
        return;
      }
      m4.multiplyMatrices(s.bone.matrixWorld, s.local);
      if (this.gather < 1) this.whirl(i, m4);
      if (s.grow < 1) {
        s.grow = Math.min(1, s.grow + dt * 3);
        m4.scale(v2.setScalar(Math.max(0, s.grow)));
      }
      mesh.setMatrixAt(i, m4);
    });
    mesh.instanceMatrix.needsUpdate = true;
  }

  /** A slide in the whirlwind on its way to its place in the body (`m` = that place). */
  private whirl(i: number, m: THREE.Matrix4): void {
    const w = (this.storm[i] ??= { a: Math.random() * 6.283, r: 7 + Math.random() * 26, y: Math.random() * 62, v: 1.6 + Math.random() * 1.5, born: Math.random() });
    m.decompose(v, q, v2);
    const size = v2.x;
    // the feet are finished first, the head last
    const turn = THREE.MathUtils.clamp(this.gather * 1.75 - Math.min(1, v.y / 44) * 0.5 - w.born * 0.25, 0, 1);
    const k = turn * turn * (3 - 2 * turn);
    if (k >= 1) return;
    const t = this.uniforms.uTime.value;
    const lift = (w.y + t * 7) % 62;
    const wide = w.r * (0.45 + (lift / 62) * 0.9) * (1 - 0.55 * k);
    const ang = w.a + t * w.v * (1 + k);
    X.set(this.eye.x + Math.sin(ang) * wide, lift, this.eye.z + Math.cos(ang) * wide);
    v.lerpVectors(X, v, k);
    q2.setFromEuler(E.set(t * w.v * 1.3 + w.a, ang, w.a * 2));
    q.slerp(q2, 1 - k);
    // they arrive in the storm a few at a time
    const here = THREE.MathUtils.clamp(this.gather * 9 - w.born * 1.2, 0, 1);
    m.compose(v, q, v2.setScalar(size * here));
  }
  /** The middle of the whirlwind. */
  readonly eye = new THREE.Vector3();

  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    this.mesh.dispose();
  }
}
