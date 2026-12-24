import * as THREE from 'three';
import { enableShadows } from '../../engine/gfx/light.ts';
import { ball, cone, cyl, ring, taper } from '../../figures/shapes.ts';
import { hatOn } from '../../games/boss/friend.ts';
import { Kedezilla } from '../../games/boss/kedezilla.ts';
import { box, Build, Mats } from '../../games/worlds/kit.ts';
import { at } from './lake.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KEDEZILLA'S MOTHER. The little one has been out much too long, and now there's
//  somebody behind the wood who has come to fetch it: just as big and just as
//  grey as the monster was, but with reading glasses, pearls, a handbag and a
//  perm. She isn't angry. She has only been looking on all her slides.
//
//  Her feet are at y = 0 of `root`; she's about 50 high and looks along +z.
// ─────────────────────────────────────────────────────────────────────────────

const PINK = '#ff5fa2';

/** She's much too far away for the lamps: warm light from the lake down there, and a cold edge from the sky behind her. */
function lakeLight(root: THREE.Object3D, power: THREE.IUniform<number>): void {
  const done = new Set<THREE.Material>();
  root.traverse((o) => {
    const own = (o as THREE.Mesh).material;
    for (const m of Array.isArray(own) ? own : own ? [own] : []) {
      if (done.has(m) || !(m as THREE.MeshStandardMaterial).isMeshStandardMaterial) continue;
      done.add(m);
      const was = m.onBeforeCompile;
      const key = m.customProgramCacheKey();
      m.onBeforeCompile = (s, r) => {
        was.call(m, s, r);
        s.uniforms.uLake = power;
        s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nuniform float uLake;').replace(
          '#include <opaque_fragment>',
          `{
            mat3 mW = transpose(mat3(viewMatrix)); vec3 mP = mW * (-vViewPosition) + cameraPosition; vec3 mN = mW * normal;
            float warm = max(dot(mN, normalize(vec3(0.0, 10.0, 0.0) - mP)), 0.0);
            float edge = pow(1.0 - max(dot(normal, normalize(vViewPosition)), 0.0), 3.0) * (0.4 + 0.6 * max(mN.y, 0.0));
            outgoingLight += (diffuseColor.rgb * vec3(1.0, 0.62, 0.36) * warm * 0.95 + (diffuseColor.rgb + 0.12) * vec3(0.28, 0.66, 0.92) * edge * 0.8) * uLake;
          }
          #include <opaque_fragment>`,
        );
      };
      m.customProgramCacheKey = () => `${key}|lake`;
    }
  });
}
const q = new THREE.Quaternion();
const v = new THREE.Vector3();

export class Mum {
  readonly kede: Kedezilla;
  private readonly mats = new Mats(0.2, '#cfe0ff');
  private readonly bag = new THREE.Group();
  private hat: THREE.Group | null = null;
  private hatK = 0;
  private swing = 0;
  private swingV = 0;
  private readonly bagWas = new THREE.Vector3();
  /** How much of the light from the lake gets up to her. */
  readonly light = { value: 1 };
  /** How far her mouth is open (0–1). */
  talk = 0;
  /** What she looks at, in the world. */
  readonly eyes = new THREE.Vector3();
  /** Which foot is next. */
  private side: 0 | 1 = 0;

  /** `parent` mustn't be moved or turned (her slides live in the world): place `root`. */
  constructor(parent: THREE.Object3D) {
    const k = (this.kede = new Kedezilla(parent));
    k.gaze = this.eyes;
    k.face.set('look');
    k.speed = 3.4;
    this.dress();
    this.pose();
    k.settle();
    enableShadows(k.root);
    lakeLight(parent, this.light);
  }

  get root(): THREE.Object3D {
    return this.kede.root;
  }

  private dress(): void {
    const { kede, mats } = this;
    const gloss = mats.get('gloss');
    const knit = mats.get('knit', 1.6);
    const gold = mats.get('gold');
    const inner = kede as unknown as { neck: THREE.Object3D };
    // ── glasses, for reading very small slides ──
    const g = new Build();
    const Y = 5.95;
    const Z = 6.75;
    for (const s of [-1, 1]) {
      g.add(gloss, ring(1.78, 0.27, 10, 44), PINK, [s * 2.06, Y, Z], [0, 0, 0], [1.08, 0.92, 1]);
      // (cat's eyes: they were the fashion in 1987)
      g.add(gloss, cone(0.36, 1.7, 10), PINK, [s * 3.95, Y + 1.35, Z], [0, 0, -s * 0.95]);
      g.add(gloss, ball(0.17, 10, 8), '#ffffff', [s * 3.72, Y + 1.2, Z + 0.33]);
      g.add(gloss, taper([[s * 3.95, Y + 0.7, Z - 0.1], [s * 6.5, Y + 0.75, Z - 1], [s * 6.75, Y + 0.6, 1]], [0.2, 0.2, 0.16], 8, 14), PINK);
      // the chain they hang in when she isn't reading
      const beads = 13;
      for (let i = 0; i <= beads; i++) {
        const t = i / beads;
        g.add(gold, ball(0.17, 8, 6), '#ffd56b', [s * (6.75 + Math.sin(t * Math.PI) * 0.5 - t * 1.2), Y + 0.4 - Math.sin(t * Math.PI * 0.62) * 6.6, 1.2 - t * 5]);
      }
    }
    g.add(gloss, taper([[-0.5, Y + 0.35, Z], [0, Y + 0.75, Z + 0.1], [0.5, Y + 0.35, Z]], [0.24, 0.24, 0.24], 8, 10), PINK);
    // ── a perm, with a blue rinse, between the horns and down behind ──
    const curl = (x: number, y: number, z: number, r: number, i: number) => g.add(knit, ball(r, 14, 10), i % 3 ? '#b9b2e8' : '#cdc7f4', [x, y, z], [i, i * 2, 0]);
    let n = 0;
    for (let row = 0; row < 4; row++) for (let i = -3; i <= 3; i++) {
      const x = i * 1.55 + (row % 2) * 0.7 - 0.35;
      if (Math.abs(x) > 5.4) continue;
      curl(x, 10.2 + Math.cos((x / 6) * 1.4) * 1.1 - row * row * 0.16, 3.4 - row * 1.75, 1.18 + ((n * 7) % 5) * 0.06, n++);
    }
    for (const s of [-1, 1]) for (let i = 0; i < 4; i++) curl(s * (6.5 + (i % 2) * 0.25), 8.7 - i * 1.6, 0.4 - i * 0.35, 1.12 - i * 0.08, n++);
    // the bun, and two needles for when there's a moment left for knitting
    g.add(knit, ball(2.5, 20, 16), '#c3bcef', [0.4, 13.1, -0.6]);
    g.add(knit, ring(2.1, 0.32, 8, 30), PINK, [0.4, 11.9, -0.6], [Math.PI / 2, 0, 0]);
    for (const s of [-1, 1]) {
      g.add(gloss, cyl(0.16, 0.16, 9.4, 8), '#dfe5f0', [0.4, 13.4, -0.4], [0.1, 0, s * 0.95]);
      g.add(gloss, ball(0.52, 14, 10), s < 0 ? '#ffd23f' : '#38c6ff', [0.4 - s * 3.85, 13.4 + 2.75, -0.13]);
    }
    const head = new THREE.Group();
    g.into(head);
    kede.head.add(head);
    // ── pearls ──
    const p = new Build();
    const m = 22;
    for (let i = 0; i < m; i++) {
      const a = (i / m) * Math.PI * 2;
      p.add(gloss, ball(0.78 + 0.16 * Math.max(0, Math.cos(a)), 16, 12), '#fff4ea', [Math.sin(a) * 6.1, 0.6 - Math.max(0, Math.cos(a)) * 1.9, Math.cos(a) * 6 + 0.2]);
    }
    const pearls = new THREE.Group();
    p.into(pearls);
    inner.neck.add(pearls);
    // ── the handbag. Nobody knows what's in it ──
    const b = new Build();
    const leather = mats.get('gloss');
    b.add(leather, box(7.4, 5, 2.9, 0.9), '#8d2f56', [0, -5.6, 0]);
    b.add(leather, box(7.7, 1.9, 3.15, 0.8), '#a63c68', [0, -3.7, 0]);
    b.add(gold, ball(0.62, 16, 12), '#ffd56b', [0, -4.7, 1.75]);
    b.add(leather, taper([[-2.7, -3, 0], [-2.5, 0.2, 0], [0, 1.4, 0], [2.5, 0.2, 0], [2.7, -3, 0]], [0.32, 0.32, 0.34, 0.32, 0.32], 9, 30), '#7a2549');
    b.into(this.bag);
    kede.root.add(this.bag);
  }

  /** How she stands: the bag in front of her, and the other hand on her hip. */
  pose(): void {
    const { kede } = this;
    kede.hands[0].set(-7.4, 20.5, 8.6);
    kede.hands[1].set(12.2, 16.8, 3.4);
    kede.tail.swing = 0.22;
  }
  /** She points at the clock (or whatever is up there). */
  point(): void {
    this.kede.hands[1].set(9.5, 32, 11);
  }
  /** One arm up: hello. */
  wave(t: number): void {
    this.kede.hands[1].set(13 + Math.sin(t * 5) * 3, 37, 5);
  }

  /** A step on the spot: the ground shakes (`onStep` tells when). */
  tramp(secs = 0.62): Promise<void> {
    const i = this.side;
    this.side = i ? 0 : 1;
    const f = this.kede.feet[i];
    return this.kede.step(i, new THREE.Vector3(f.x, 0, f.z), secs, 6.5);
  }

  /** She stands at an angle from the middle of the lake, `r` out, and looks at it. */
  stand(a: number, r: number, y = 0): void {
    at(a, r, y, this.root.position);
    this.root.rotation.y = Math.PI * 2 - a;
  }
  /** Where she waits for midnight: beside the town, with the moon over her shoulder. */
  static readonly HOME = { a: -0.42, r: 118 };

  /** She stays, so she gets one too. */
  party(at = 0): void {
    if (this.hat) return;
    this.hat = hatOn(this.kede);
    // (between the bun and the horn there's just room for it)
    this.hat.position.set(-3.9, 10.9, 1.6);
    this.hat.rotation.z = 0.3;
    this.hatK = at;
    this.hat.scale.setScalar(Math.max(0.001, at));
  }

  update(dt: number): void {
    const { kede, bag } = this;
    kede.face.talk = this.talk;
    kede.update(dt);
    if (this.hat && this.hatK < 1) {
      this.hatK = Math.min(1, this.hatK + dt * 2.6);
      const k = this.hatK;
      this.hat.scale.setScalar(Math.max(0.001, 1 + 2.7 * Math.pow(k - 1, 3) + 1.7 * Math.pow(k - 1, 2)));
    }
    // the bag hangs from her arm, and comes along a bit late
    const at = v.copy(kede.hands[0]);
    kede.handPos(0, at);
    kede.root.worldToLocal(at);
    at.y -= 0.4;
    at.z += 0.3;
    if (dt > 0) {
      const push = (at.x - this.bagWas.x) / dt;
      const m = Math.max(1, Math.ceil(dt * 60));
      for (let i = 0; i < m; i++) {
        this.swingV += (-this.swing * 9 - this.swingV * 1.1 - push * 0.03) * (dt / m);
        this.swing += this.swingV * (dt / m);
      }
      this.swing = THREE.MathUtils.clamp(this.swing, -0.7, 0.7);
    }
    this.bagWas.copy(at);
    bag.position.copy(at);
    bag.quaternion.copy(q.setFromEuler(new THREE.Euler(0.06, 0.2, this.swing)));
  }

  dispose(): void {
    this.kede.dispose();
  }
}
