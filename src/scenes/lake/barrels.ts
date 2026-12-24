import * as THREE from 'three';
import { TOENDER } from '../../content/nytaar.ts';
import { enableShadows } from '../../engine/gfx/light.ts';
import { clamp, ease as E, rand } from '../../engine/util.ts';
import { cyl, ring, turned } from '../../figures/shapes.ts';
import { canvasTex, tube } from '../../games/kit.ts';
import { Particles } from '../../games/race/fx.ts';
import { Build, type Mats } from '../../games/worlds/kit.ts';
import { ICE } from './chairs.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  SEVEN BARRELS OF GUNPOWDER. The family fills them with every rocket it lets
//  off while it waits. A full one rolls in over the ice and jumps up on the
//  pile, with its bottom towards us: that's where it says what's in it. When its
//  number comes in the big show, the bottom flies out.
// ─────────────────────────────────────────────────────────────────────────────

const PI = Math.PI;
/** Half the width in the middle, and half the length. */
const R = 1.24;
const L = 1.5;
/** The left end of the pile, and how it's turned. */
export const PILE = new THREE.Vector3(-17.4, ICE, -12.6);
const TURN = 0.36;

/** Where each one lies: four below, three above. */
const SPOTS = [...Array(7)].map((_, i) => (i < 4 ? { x: (i - 1.5) * R * 2.03, y: R } : { x: (i - 5) * R * 2.03, y: R + R * 1.74 }));

interface Barrel {
  g: THREE.Group;
  /** The end with the picture on it. */
  lid: THREE.Mesh<THREE.CircleGeometry, THREE.MeshStandardMaterial>;
  mouth: THREE.Mesh<THREE.CircleGeometry, THREE.ShaderMaterial>;
  fuse: THREE.Object3D;
  /** Seconds since it began to roll (null = it isn't here). */
  t: number | null;
  /** Seconds since it went off. */
  gone: number | null;
  lv: THREE.Vector3;
  turn: number;
  kick: number;
}

const tone = new THREE.Color('#d39a57');

/** What's burnt into the wood. */
function bottom(icon: string): THREE.CanvasTexture {
  return canvasTex(512, 512, (g, w, h) => {
    const n = 7;
    for (let i = 0; i < n; i++) {
      const k = Math.abs(Math.sin(i * 47.3) * 91.7) % 1;
      g.fillStyle = `hsl(${27 + k * 6}, ${50 + k * 10}%, ${40 + k * 11}%)`;
      g.fillRect((i * w) / n, 0, w / n + 1, h);
      g.strokeStyle = 'rgba(70, 34, 12, .35)';
      g.lineWidth = 2;
      for (let j = 0; j < 5; j++) {
        const x = ((i + (j + 0.5) / 5) * w) / n;
        g.beginPath();
        g.moveTo(x, 0);
        g.bezierCurveTo(x + 5 * Math.sin(j + i), h * 0.33, x - 6 * Math.cos(j * 2 + i), h * 0.66, x, h);
        g.stroke();
      }
      g.fillStyle = 'rgba(40, 18, 6, .8)';
      g.fillRect((i * w) / n - 2, 0, 4, h);
    }
    const c = w / 2;
    g.fillStyle = '#fff2d2';
    g.beginPath();
    g.arc(c, c, 178, 0, 7);
    g.fill();
    g.lineWidth = 15;
    g.strokeStyle = '#d42a3c';
    g.stroke();
    g.lineWidth = 6;
    g.beginPath();
    g.arc(c, c, 158, 0, 7);
    g.stroke();
    g.font = '212px "Apple Color Emoji", "Segoe UI Emoji", "Noto Color Emoji", sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillText(icon, c, c + 14);
  });
}

const HOLE = /* glsl */ `
  varying vec2 vUv; uniform float uT;
  void main() {
    float r = length(vUv - 0.5) * 2.0;
    float glow = exp(-uT * 0.8);
    vec3 c = mix(vec3(1.0, 0.42, 0.1), vec3(1.0, 0.86, 0.5), glow) * (0.12 + 2.4 * glow) * (1.0 - smoothstep(0.35, 1.0, r));
    gl_FragColor = vec4(c + vec3(0.02, 0.01, 0.008), 1.0);
  }`;

export class Barrels {
  readonly root = new THREE.Group();
  /** One has just landed on the pile. */
  onLand: ((i: number) => void) | null = null;
  /** The fuses are burning (0–1). */
  lit = 0;
  private readonly list: Barrel[] = [];
  private readonly sparks = new Particles(260, 'glow', 1, 16);
  private readonly tip = new THREE.Vector3();
  private t = 0;

  constructor(mats: Mats) {
    this.root.position.copy(PILE);
    this.root.rotation.y = TURN;
    this.root.name = 'barrels';
    // (all of them share the same wood, hoops and fuse)
    const proto = new THREE.Group();
    const b = new Build();
    const wood = mats.get('wood', 1.1);
    const metal = mats.get('metal');
    const wide = (z: number) => R * (1 - 0.17 * (z / L) * (z / L));
    const prof: [number, number][] = [];
    for (let i = 0; i <= 12; i++) {
      const z = -L + (i / 12) * L * 2;
      prof.push([wide(z), z]);
    }
    const n = 18;
    const c = new THREE.Color();
    b.add(wood, turned([[0, -L + 0.12], [wide(L) - 0.12, -L + 0.12], ...prof, [wide(L) - 0.12, L], [wide(L) - 0.12, L - 0.16]], 72), (x, y, z, out) => {
      const a = Math.atan2(x, y) / (PI * 2) + 0.5;
      const s = Math.floor(a * n);
      const k = Math.abs(Math.sin(s * 12.99) * 437.5) % 1;
      const edge = Math.min((a * n) % 1, 1 - ((a * n) % 1));
      out.copy(c.set('#a9682f').lerp(tone, k)).multiplyScalar(edge < 0.07 ? 0.35 : 1);
      if (Math.abs(z) > L - 0.05) out.multiplyScalar(0.8);
    }, [0, 0, 0], [PI / 2, 0, 0]);
    for (const z of [-L + 0.22, -0.62, 0.62, L - 0.22]) b.add(metal, cyl(wide(z + 0.09) + 0.03, wide(z - 0.09) + 0.03, 0.18, 48, true), '#7d86a3', [0, 0, z], [PI / 2, 0, 0]);
    b.into(proto);
    const f = new Build();
    f.add(mats.get('cloth', 0.4), tube([new THREE.Vector3(0, 0, 0), new THREE.Vector3(0.02, 0.22, 0.06), new THREE.Vector3(0.14, 0.4, 0.1), new THREE.Vector3(0.12, 0.6, 0.02)], 0.045, 14, 7), '#efe3c4', [0, wide(0.95), 0.95]);
    f.add(metal, ring(0.12, 0.05, 18, 8), '#7d86a3', [0, wide(0.95) + 0.02, 0.95], [PI / 2, 0, 0]);
    const wick = new THREE.Group();
    f.into(wick);
    const end = new THREE.CircleGeometry(wide(L) - 0.1, 44);
    for (const t of TOENDER) {
      const g = new THREE.Group();
      g.add(...proto.clone().children);
      const tex = bottom(t.icon);
      const lid = new THREE.Mesh(end, new THREE.MeshStandardMaterial({ map: tex, roughness: 0.75, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.16 }));
      lid.position.z = L - 0.1;
      const mouth = new THREE.Mesh(end, new THREE.ShaderMaterial({
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: HOLE, uniforms: { uT: { value: 9 } },
      }));
      mouth.position.z = L - 0.5;
      mouth.visible = false;
      const fuse = wick.clone();
      g.add(lid, mouth, fuse);
      g.visible = false;
      this.root.add(g);
      this.list.push({ g, lid, mouth, fuse, t: null, gone: null, lv: new THREE.Vector3(), turn: rand(-0.12, 0.12), kick: 0 });
    }
    this.root.add(this.sparks.points);
    enableShadows(this.root);
  }

  /** Nº i comes rolling. */
  roll(i: number): void {
    const b = this.list[i];
    if (b && b.t === null) b.t = 0;
  }
  /** It has been here all the time. */
  put(i: number): void {
    const b = this.list[i];
    if (b && b.t === null) b.t = 99;
  }
  get here(): number {
    return this.list.filter((b) => b.t !== null).length;
  }

  /** Its number: the bottom flies out. Where that is, in the world. */
  blow(i: number, out: THREE.Vector3): THREE.Vector3 {
    const b = this.list[i];
    b.g.updateWorldMatrix(true, false);
    b.g.localToWorld(out.set(0, 0, L + 0.2));
    if (b.gone !== null) return out;
    b.gone = 0;
    b.kick = 1;
    b.lv.set(rand(-2, 2), rand(9, 12), rand(12, 17));
    b.mouth.visible = true;
    b.fuse.visible = false;
    this.sparks.emit(this.root.worldToLocal(this.tip.copy(out)), { count: 90, jitter: 0.6, spread: 9, vel: new THREE.Vector3(0, 6, 9), colors: ['#ffd98a', '#ff9a3c', '#fff3d0'], size: [0.14, 0.42], life: [0.4, 1.3], gravity: -9, drag: 1.4 });
    return out;
  }

  setScale(pixels: number, fov: number): void {
    this.sparks.setScale(pixels, fov);
  }

  update(dt: number): void {
    this.t += dt;
    this.list.forEach((b, i) => {
      const { g } = b;
      g.visible = b.t !== null;
      if (b.t === null) return;
      const was = b.t;
      b.t += dt;
      const to = SPOTS[i];
      const top = i > 3;
      // over the ice from the left, and then a jump if it has to get up on the others
      const T = 2.1;
      const J = 0.62;
      const x0 = -30;
      const stop = top ? SPOTS[0].x - R * 2.5 : to.x;
      const k = clamp(b.t / T);
      let x = x0 + (stop - x0) * (top ? E.outQuad(k) : E.outCubic(k));
      let y = R;
      if (top) {
        const j = clamp((b.t - T) / J);
        x += (to.x - stop) * j;
        y += (to.y - R) * j + Math.sin(j * PI) * 2.3;
      }
      const end = top ? T + J : T * 0.94;
      if (was < end && b.t >= end && b.t < end + 1) {
        this.onLand?.(i);
        for (const o of this.list) if (o !== b && o.t !== null) o.kick = Math.max(o.kick, 0.35);
      }
      // (it rolls without slipping, and lies with its picture the right way up)
      const after = Math.max(0, b.t - end);
      const settle = Math.exp(-after * 5) * Math.sin(after * 17) * 0.09;
      b.kick *= Math.exp(-dt * 5);
      g.position.set(x, y + b.kick * 0.18, -b.kick * 0.5);
      g.rotation.set(0, 0, -(x - to.x) / R + b.turn + (b.t > end ? settle : 0) + Math.sin(this.t * 31 + i) * 0.03 * b.kick);
      if (b.gone !== null) {
        b.gone += dt;
        b.mouth.material.uniforms.uT.value = b.gone;
        const { lid } = b;
        b.lv.y -= 16 * dt;
        lid.position.addScaledVector(b.lv, dt);
        lid.rotation.x += dt * 11;
        lid.rotation.y += dt * 7;
        lid.visible = b.gone < 2.4;
      } else if (this.lit > 0) {
        b.fuse.updateWorldMatrix(true, false);
        if (Math.random() < dt * 26 * this.lit) {
          this.root.worldToLocal(b.fuse.localToWorld(this.tip.set(0.12, R * 0.94 + 0.6, 0.97)));
          this.sparks.emit(this.tip, { count: 2, jitter: 0.03, spread: 2.2, vel: new THREE.Vector3(0, 1.6, 0), colors: ['#ffd98a', '#ffb04a', '#fff3d0'], size: [0.08, 0.2], life: [0.2, 0.6], gravity: -6, drag: 1.2 });
        }
      }
    });
    this.sparks.update(dt);
  }
}
