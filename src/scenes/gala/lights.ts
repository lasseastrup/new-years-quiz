import * as THREE from 'three';
import { Beam } from '../../engine/gfx/beam.ts';
import type { World3D } from '../../engine/world.ts';
import { LIGHT } from '../../games/final/bulbs.ts';
import { Stadium } from '../../games/final/stadium.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  LIGHT AT THE GALA. The stadium's two floodlights can also be used as follow
//  spots: a hard circle of light on whoever is important, with a beam one can
//  see in the cold air. And the night itself can be turned down until there's
//  hardly anything else left.
//
//  No lamp is ever added or taken away: that would make the graphics card build
//  all its shaders once more, right in the middle of the big moment.
// ─────────────────────────────────────────────────────────────────────────────

const WARM = new THREE.Color('#fff0d6');
const COLD = new THREE.Color('#c4d4ff');
const v = new THREE.Vector3();
/** What the world is filmed with (see World3D.clearContent). */
const EXPOSURE = 1.05;

/** One of the two spots, as somebody who runs it sees it. */
export class Follow {
  /** Where it should point, and how fast it gets there. */
  readonly to = new THREE.Vector3(0, 0, 0);
  quick = 7;
  /** 0 = off (a floodlight like any other), 1 = on. */
  on = 0;
  /** How wide the circle is (radius in world units). */
  wide = 2.4;
  readonly color = new THREE.Color('#fff4dc');
  /** How much of the beam one sees in the air. */
  air = 1;
  /** How soft the edge of the circle is (0–1). */
  soft = 0.18;
  /** One lamp alone needs to be stronger than two together. */
  strong = 1;
  readonly at = new THREE.Vector3(0, 0, 0);
  readonly beam: Beam;
  private k = 0;

  constructor(readonly lamp: THREE.SpotLight) {
    this.beam = new Beam('#ffe9c0', 1);
    Object.assign(this.beam.mesh.material, LIGHT);
    this.beam.mesh.userData.noShadow = true;
    this.beam.mesh.frustumCulled = false;
  }

  /** Right there, without travelling. */
  jump(x: number, y: number, z: number): void {
    this.to.set(x, y, z);
    this.at.copy(this.to);
  }

  /** After the stadium has had its say about the lamp. */
  update(dt: number, power: number, more: number): void {
    this.at.lerp(this.to, 1 - Math.exp(-dt * this.quick));
    // (it's switched on with a clunk, not faded up)
    this.k += (this.on - this.k) * (1 - Math.exp(-dt * (this.on > this.k ? 26 : 12)));
    const { lamp, k } = this;
    if (k > 0.004) {
      const far = v.copy(lamp.position).distanceTo(this.at);
      lamp.target.position.lerp(this.at, Math.min(1, k * 3));
      lamp.angle = THREE.MathUtils.lerp(lamp.angle, Math.atan(this.wide / far), Math.min(1, k * 3));
      lamp.penumbra = THREE.MathUtils.lerp(0.75, this.soft, k);
      lamp.intensity += power * k * more * this.strong;
      lamp.color.set('#fff0d4').lerp(this.color, k);
      this.beam.aim(lamp.position, this.at);
      this.beam.mesh.scale.x = this.beam.mesh.scale.z = this.wide * 1.02;
      this.beam.color.copy(this.color);
    } else {
      lamp.penumbra = 0.75;
      lamp.color.set('#fff0d4');
    }
    this.beam.opacity = 0.085 * k * more * this.air;
  }
}

export class GalaLight {
  readonly left: Follow;
  readonly right: Follow;
  /** 0 = the night as it is, 1 = one can hardly see one's hand. */
  dark = 1;
  private now = 1;
  private readonly told: { env: number; sky: number; moon: number; moonColor: THREE.Color; aurora: number };
  private readonly sky: THREE.HemisphereLight | undefined;

  constructor(
    private readonly world: World3D,
    private readonly stadium: Stadium,
  ) {
    const lamps = stadium.root.children.filter((o): o is THREE.SpotLight => (o as THREE.SpotLight).isSpotLight);
    [this.left, this.right] = lamps.map((l) => new Follow(l));
    stadium.root.add(this.left.beam.mesh, this.right.beam.mesh);
    this.sky = world.ambience.children.find((o): o is THREE.HemisphereLight => (o as THREE.HemisphereLight).isHemisphereLight);
    const sun = world.shadow.light;
    this.told = { env: world.scene.environmentIntensity, sky: this.sky?.intensity ?? 0, moon: sun.intensity, moonColor: sun.color.clone(), aurora: this.aurora.value as number };
  }

  private get aurora(): THREE.IUniform {
    return this.world.sky.material.uniforms.uAurora;
  }

  /** Both of them on one thing. (`y` = its middle, not its feet: the circle on the floor falls behind it.) */
  both(x: number, y: number, z: number, wide = 2.4, jump = false): void {
    for (const f of [this.left, this.right]) {
      f.on = 1;
      f.wide = wide;
      if (jump) f.jump(x, y, z);
      else f.to.set(x, y, z);
    }
  }
  /** Do the beams show? (Not when something hangs in front of them.) */
  set air(k: number) {
    this.left.air = this.right.air = k;
  }
  off(): void {
    this.left.on = this.right.on = 0;
    this.left.strong = this.right.strong = 1;
    this.left.soft = this.right.soft = 0.18;
  }
  /** How dark it is right now. */
  get night(): number {
    return this.now;
  }
  /** At once, as dark as it should be. */
  settle(): void {
    this.now = this.dark;
  }

  /** (After stadium.update.) */
  update(dt: number): void {
    this.now += (this.dark - this.now) * (1 - Math.exp(-dt * 5));
    const k = this.now;
    const lit = this.stadium.light;
    // The darkness is the camera's: everything goes down, even what glows by
    // itself, and only the two lamps are strong enough to get through it.
    const e = THREE.MathUtils.lerp(EXPOSURE, 0.3, k);
    const more = EXPOSURE / e;
    this.world.pipe.exposure = e;
    this.world.pipe.setBloom([0.5, 0.5, 1.25 * more]);
    // (in full floodlight it takes more to be seen)
    this.left.update(dt, 1.15 + 0.35 * lit, more);
    this.right.update(dt, 1.15 + 0.35 * lit, more);
    const sun = this.world.shadow.light;
    sun.intensity = THREE.MathUtils.lerp(0.62, 1.4, lit) * (1 - 0.86 * k);
    sun.color.copy(COLD).lerp(WARM, lit * 0.8);
    this.world.scene.environmentIntensity = this.told.env * (1 - 0.72 * k);
    if (this.sky) this.sky.intensity = this.told.sky * (1 - 0.72 * k);
    this.aurora.value = this.told.aurora * (1 + k * 0.5);
  }

  /** As it was before. */
  restore(): void {
    this.world.pipe.exposure = EXPOSURE;
    this.world.pipe.setBloom([0.8, 0.55, 1.0]);
    const sun = this.world.shadow.light;
    sun.intensity = this.told.moon;
    sun.color.copy(this.told.moonColor);
    this.world.scene.environmentIntensity = this.told.env;
    if (this.sky) this.sky.intensity = this.told.sky;
    this.aurora.value = this.told.aurora;
  }
}
