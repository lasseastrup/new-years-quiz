import * as THREE from 'three';
import { Kurt3D } from '../engine/kurt3d.ts';
import { clamp, ease, lerp } from '../engine/util.ts';
import type { Pipeline } from '../engine/gfx/pipeline.ts';
import { DEN, DEN_CHAIR, DEN_CLOCK, DEN_FRAME, DEN_SIGN } from '../games/worlds/stue-land-den.ts';
import type { CatNap } from '../games/worlds/cat-nap.ts';
import { makeWorld, type World } from '../games/worlds/world.ts';
import { Slate } from './chalk.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT AT HOME. Somewhere in the evening there has to be a break, and then he
//  sits in his armchair by the fire with a blanket on his tummy, and sleeps.
//
//  This is only the place: who sits in it, what hangs on the wall, what time it
//  is. What happens there is in act-pause.ts, and what drives about on the floor
//  in sweepers.ts.
// ─────────────────────────────────────────────────────────────────────────────

const CHALK_PX = 34;
/** Kurt is as large as his chair. */
const KURT = 7.4;

const v0 = new THREE.Vector3();

export class Den {
  readonly world: World;
  readonly kurt = new Kurt3D();
  readonly cat: CatNap;
  /** What the blackboard says. */
  readonly slate = new Slate(DEN_SIGN.w * CHALK_PX, DEN_SIGN.h * CHALK_PX);
  /** The picture over the fire. */
  readonly frame = new Hanging();
  readonly clock: Cuckoo;
  /** 1 = sound asleep, 0 = wide awake … */
  sleep = 0;
  /** … and what it's on its way to. */
  private want = 0;
  /** Where one looks when one looks at him. */
  readonly face = new THREE.Vector3();
  private readonly cap: THREE.Object3D;
  private readonly blanket: THREE.Object3D;
  private capped = 1;
  private readonly capOff = new THREE.Vector3();
  private snort = 0;
  private t = 0;

  constructor(renderer: THREE.WebGLRenderer, scene: THREE.Scene, pipe: Pipeline) {
    const world = (this.world = makeWorld('stue', { renderer, seed: 3, extent: 62, free: () => true, heroes: DEN, shadows: 46 }));
    scene.add(world.root);
    world.shine(scene, pipe);
    this.cat = world.resident as CatNap;
    const thing = (name: string) => world.root.getObjectByName(`den:${name}`)!;

    const { kurt } = this;
    kurt.root.visible = true;
    kurt.root.scale.setScalar(KURT);
    kurt.root.position.set(DEN_CHAIR.x, 16.4, DEN_CHAIR.z);
    // (he's got his back against the back of the chair)
    kurt.root.position.x += Math.sin(DEN_CHAIR.rot) * -2.2;
    kurt.root.position.z += Math.cos(DEN_CHAIR.rot) * -2.2;
    kurt.root.rotation.y = DEN_CHAIR.rot;
    kurt.thrust = 0;
    kurt.calm = 1;
    kurt.hat.visible = false;
    kurt.chest.visible = false;
    kurt.poseSpeed = 2.4;
    kurt.puppet(REST);
    scene.add(kurt.root);
    this.cap = thing('cap');
    this.cap.scale.setScalar(1 / KURT);
    kurt.head.add(this.cap);
    this.blanket = thing('blanket');

    const slate = new THREE.Mesh(new THREE.PlaneGeometry(DEN_SIGN.w, DEN_SIGN.h), this.slate.material);
    slate.position.set(0, DEN_SIGN.h / 2, 0.02);
    const lean = new THREE.Group();
    lean.position.set(0, DEN_SIGN.y, DEN_SIGN.out);
    lean.rotation.x = -DEN_SIGN.lean;
    lean.add(slate);
    const sign = new THREE.Group();
    sign.position.set(DEN_SIGN.x, 0, DEN_SIGN.z);
    sign.rotation.y = DEN_SIGN.rot;
    sign.add(lean);
    slate.receiveShadow = true;
    scene.add(sign);

    this.frame.mesh.position.set(DEN_FRAME.x - 0.12, DEN_FRAME.y, DEN_FRAME.z);
    this.frame.mesh.rotation.y = DEN_FRAME.turn;
    scene.add(this.frame.mesh);
    this.clock = new Cuckoo(thing);
  }

  /** Something has pushed his chair. */
  jolt(k = 1): void {
    this.snort = Math.max(this.snort, k);
  }

  /** `mouth`, `speaking`: he talks in his sleep, or he has woken up. */
  update(dt: number, mouth: number, speaking: boolean): void {
    this.t += dt;
    const { kurt } = this;
    this.sleep += (this.want - this.sleep) * (1 - Math.exp(-dt * (this.want ? 1.3 : 9)));
    const { sleep } = this;
    this.world.update(dt);
    this.snort *= Math.exp(-dt * 2.6);
    kurt.calm = lerp(0.45, 1, sleep);
    kurt.update(dt, mouth, speaking);
    // his head has sunk down on one side; every breath lifts it a little
    kurt.head.rotation.z += sleep * (0.17 + Math.sin(this.t * 0.21) * 0.03 - kurt.breath * 0.012) + Math.sin(this.t * 46) * 0.05 * this.snort;
    kurt.head.rotation.y += sleep * 0.1;
    kurt.head.position.y = 2.25 + this.snort * 0.08;
    const up = 1 + (sleep * kurt.breath * 0.012 + this.snort * 0.03);
    this.blanket.scale.set(1, up, 1);
    // awake: off with the cap, it falls behind the chair
    if (this.capped < 1 && this.cap.visible) {
      this.capped = Math.max(0, this.capped - dt * 1.1);
      const k = 1 - this.capped;
      this.capOff.set(0.6 * k + 1.2 * k * k, 0.72 + 2.2 * k - 4.6 * k * k, -0.4 * k);
      if (!this.capped) this.cap.visible = false;
    } else if (this.capped === 1) this.capOff.set(0.09, 0.66, 0.02);
    this.cap.position.copy(this.capOff);
    this.cap.rotation.set(-0.1, 0, -0.05 - (1 - this.capped) * 5);
    this.frame.update(dt, this.t);
    this.clock.update(dt);
    kurt.head.getWorldPosition(this.face);
  }

  /** His eyes shut, and his head sinks down. */
  doze(): void {
    this.want = 1;
    this.kurt.setMood('sleep', 1e9);
    this.kurt.puppet(NAP);
  }
  /** One eye opens a little (while he says something in his sleep). */
  peek(on: boolean): void {
    if (this.want) this.kurt.setMood(on ? 'peek' : 'sleep', 1e9);
  }
  /** It tickles in his nose: head back (0–1) … and forwards. */
  tickle(k: number): void {
    this.kurt.puppet({ ...NAP, lean: NAP.lean - k * 0.12, nod: NAP.nod - k * 0.42, armL: [0.5 * k - 0.22, 0.92 + k * 0.5, 0.94], armR: [0.5 * k - 0.24, 0.8 + k * 0.5, 0.94] });
  }
  sneeze(): void {
    this.kurt.poseSpeed = 22;
    this.kurt.puppet({ ...NAP, lean: 0.26, nod: 0.42 });
    this.snort = 1;
  }
  /** (and he sleeps on) */
  settle(): void {
    this.kurt.poseSpeed = 2.4;
    this.kurt.puppet(NAP);
  }

  /** He wakes with a start. */
  wake(): void {
    const { kurt } = this;
    this.want = 0;
    this.capped = 0.999;
    kurt.poseSpeed = 11;
    kurt.setMood('wow', 1.1);
    kurt.puppet({ armL: [1.3, 1.1, 1], armR: [1.3, 1.1, 1], lean: 0.02, roll: 0, turn: 0, nod: -0.1 });
    kurt.bounce();
  }
  /** … and has found out where he is. */
  awake(): void {
    const { kurt } = this;
    kurt.poseSpeed = 6;
    kurt.setMood('happy', 1e9);
    kurt.puppet({ armL: [0.35, 0.5, 1], armR: [2.3, 0.2, 1], lean: 0.04, roll: 0, turn: 0, nod: 0 });
  }

  /** The sky follows the camera; the shadows are where the action is. */
  before(cam: THREE.Camera): void {
    this.world.beforeRender(cam);
  }
  focus(x: number, z: number): void {
    this.world.shadow.focus(v0.set(x, 0, z));
  }

  dispose(): void {
    this.slate.dispose();
    this.frame.dispose();
    this.world.dispose();
  }
}

/** Awake, but not for long. */
const REST = { armL: [-0.1, 0.8, 0.94], armR: [-0.12, 0.7, 0.94], lean: -0.08, roll: 0, turn: 0, nod: 0.02 } satisfies Parameters<Kurt3D['puppet']>[0];
/** Arms folded over the blanket, chin up, and leaning back. */
const NAP = { armL: [-0.22, 0.92, 0.94], armR: [-0.24, 0.8, 0.94], lean: -0.13, roll: 0.03, turn: 0, nod: -0.04 } satisfies Parameters<Kurt3D['puppet']>[0];

// ───────────────────────────── the picture over the fire ─────────────────────────────

const HANGING = /* glsl */ `
  uniform sampler2D tOld; uniform sampler2D tNew; uniform float uMix; uniform float uLit;
  varying vec2 vUv;
  void main() {
    // one picture gives way to the next, from the left
    float k = smoothstep(0.0, 1.0, uMix * 1.5 - vUv.x * 0.5);
    vec3 col = mix(texture2D(tOld, vUv).rgb, texture2D(tNew, vUv).rgb, k);
    vec2 size = vec2(${DEN_FRAME.w}.0, ${DEN_FRAME.h}.0);
    vec2 d = vec2(min(vUv.x, 1.0 - vUv.x) * size.x, (1.0 - vUv.y) * size.y);
    col *= mix(0.55, 1.0, smoothstep(0.0, 1.5, d.y)) * mix(0.8, 1.0, smoothstep(0.0, 0.7, d.x));
    // (finished colours: a photograph looks like it did on the phone, only a little darker)
    gl_FragColor = vec4(col * uLit, 8.0);
  }
`;

/** What hangs in the gold frame. */
class Hanging {
  readonly mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly blank: THREE.DataTexture;
  private pics: THREE.Texture[] = [];
  private k = 1;

  constructor() {
    this.blank = new THREE.DataTexture(new Uint8Array([22, 17, 14, 255]), 1, 1);
    this.blank.needsUpdate = true;
    this.mesh = new THREE.Mesh(
      new THREE.PlaneGeometry(DEN_FRAME.w, DEN_FRAME.h),
      new THREE.ShaderMaterial({
        name: 'DenPicture',
        vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
        fragmentShader: HANGING,
        blending: THREE.NoBlending,
        toneMapped: false,
        uniforms: { tOld: { value: this.blank }, tNew: { value: this.blank }, uMix: { value: 1 }, uLit: { value: 0.7 } },
      }),
    );
    this.mesh.name = 'den:picture';
  }

  /** The right shape for it: 20 to 13. */
  static readonly RATIO = DEN_FRAME.w / DEN_FRAME.h;
  get ratio(): number {
    return Hanging.RATIO;
  }

  show(pic: HTMLCanvasElement, atOnce = false): void {
    const u = this.mesh.material.uniforms;
    const t = new THREE.CanvasTexture(pic);
    t.colorSpace = THREE.NoColorSpace;
    t.anisotropy = 8;
    u.tOld.value = u.tNew.value;
    u.tNew.value = t;
    this.pics.push(t);
    // (only the last two are needed)
    while (this.pics.length > 2) this.pics.shift()!.dispose();
    this.k = atOnce ? 1 : 0;
  }

  update(dt: number, t: number): void {
    const u = this.mesh.material.uniforms;
    this.k = Math.min(1, this.k + dt / 2.4);
    u.uMix.value = this.k;
    u.uLit.value = 0.74 + Math.sin(t * 7.3) * 0.012 + Math.sin(t * 3.1) * 0.02;
  }

  dispose(): void {
    for (const p of this.pics) p.dispose();
    this.blank.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

// ───────────────────────────── the cuckoo clock ─────────────────────────────

class Cuckoo {
  /** Every time the bird calls. */
  onCall: ((left: number) => void) | null = null;
  /** What time it shows. */
  time = new Date();
  private readonly hour: THREE.Object3D;
  private readonly minute: THREE.Object3D;
  private readonly door: THREE.Object3D;
  private readonly bird: THREE.Object3D;
  private readonly pendulum: THREE.Object3D;
  private readonly inside: number;
  private t = 0;
  /** How many times it's going to call, and where it is in one (seconds). */
  private calls = 0;
  private beat = 0;
  private out = 0;

  constructor(thing: (name: string) => THREE.Object3D) {
    [this.hour, this.minute, this.door, this.bird, this.pendulum] = ['hour', 'minute', 'door', 'bird', 'pendulum'].map(thing);
    this.inside = this.bird.position.x;
    this.bird.visible = false;
  }

  call(n: number): void {
    this.calls = Math.max(this.calls, n);
  }
  get busy(): boolean {
    return this.calls > 0 || this.out > 0.02;
  }

  update(dt: number): void {
    this.t += dt;
    const { time, bird } = this;
    const m = time.getMinutes() + time.getSeconds() / 60;
    this.minute.rotation.z = (-m / 60) * Math.PI * 2;
    this.hour.rotation.z = (-((time.getHours() % 12) + m / 60) / 12) * Math.PI * 2;
    this.pendulum.rotation.z = Math.sin(this.t * 3.1) * 0.2;
    this.out = clamp(this.out + (this.calls ? dt * 4.2 : -dt * 3));
    const k = ease.outCubic(this.out);
    bird.visible = this.out > 0.01;
    // (the wall looks towards −x)
    bird.position.x = this.inside - k * 6.4;
    this.door.rotation.y = DEN_CLOCK.turn - Math.min(1, k * 1.5) * 2;
    let bow = 0;
    if (this.calls && this.out >= 1) {
      const was = this.beat;
      this.beat += dt;
      if (was === 0) this.onCall?.(this.calls);
      bow = Math.sin(clamp(this.beat / 0.55) * Math.PI);
      if (this.beat > 0.95) {
        this.beat = 0;
        this.calls--;
      }
    }
    bird.rotation.x = bow * 0.5;
    bird.position.y = DEN_CLOCK.y + 5.5 + bow * 0.25;
  }
}
