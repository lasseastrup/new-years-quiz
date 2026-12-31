import * as THREE from 'three';
import { quality } from '../../engine/gfx/quality.ts';
import { enableShadows, skyEnvironment, SunShadow } from '../../engine/gfx/light.ts';
import type { Grade } from '../../engine/gfx/pipeline.ts';
import { MAT_NOISE } from '../../engine/gfx/materials.ts';
import { studio as photoStudio } from '../../engine/gfx/studio.ts';
import type { Show } from '../../engine/show.ts';
import { allMembers, type Member } from '../../engine/state.ts';
import type { Figure, Pose } from '../../figures/figure.ts';
import { figureOf } from '../../figures/portrait.ts';
import type { V3 } from '../../figures/shapes.ts';
import { ArcadeView } from '../../games/arcade/view.ts';
import { onlyLight } from '../../games/final/bulbs.ts';
import { Particles } from '../../games/race/fx.ts';
import { Mats } from '../../games/worlds/kit.ts';
import { Lens } from '../gala/lens.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  KURT'S FILM STUDIO: where the trailer is shot. One hall with everything in it
//  – a sky that can be any sky, two big lamps, smoke, and the family as actors –
//  and the sets (sets.ts) are rolled in and out in front of it. Changing the
//  lamps' colour and place costs nothing; more lamps, or fewer, would mean new
//  shaders for everything. So there are always exactly as many.
//
//  Film time isn't real time: `slow` is how fast everything in the set moves.
// ─────────────────────────────────────────────────────────────────────────────

const damp = (k: number, dt: number) => 1 - Math.exp(-k * dt);

/** What a shot looks like: the sky, the lamps, the air. */
export interface Mood {
  /** The sky's colour at the top, halfway down and at the horizon. */
  sky: [string, string, string];
  /** The sun: where, how big (radians), its colour, how bright, how wide its halo is. `moon` = with a face of craters. */
  sun?: { at: V3; size: number; color: string; k: number; halo?: number; moon?: boolean };
  stars?: number;
  clouds?: number;
  fog: [color: string, density: number];
  /** The lamp with shadows, and the one from the other side. */
  key: { from: V3; color: string; k: number };
  rim: { from: V3; color: string; k: number };
  fill: { sky: string; ground: string; k: number };
  /** Shafts of light from the sun. */
  rays?: number;
  /** How much shiny things reflect. */
  env?: number;
  grade?: Partial<Grade>;
  exposure?: number;
  bloom?: [strength: number, radius: number, threshold: number];
  /** How wide an area gets shadows. */
  range?: number;
}

const SKY_FRAG = /* glsl */ `
  varying vec3 vDir;
  uniform vec3 uTop; uniform vec3 uMid; uniform vec3 uLow;
  uniform vec3 uSun; uniform vec3 uSunC; uniform float uSize; uniform float uHalo; uniform float uMoon;
  uniform float uStars; uniform float uClouds; uniform float uT;
  ${MAT_NOISE}
  float fbm(vec2 p) {
    float s = 0.0, a = 0.5;
    for (int i = 0; i < 5; i++) { s += a * mNoise(p); p = p * 2.07 + 11.3; a *= 0.5; }
    return s;
  }
  void main() {
    vec3 d = normalize(vDir);
    vec3 col = mix(uLow, uMid, smoothstep(0.0, 0.24, d.y));
    col = mix(col, uTop, smoothstep(0.14, 0.8, d.y));
    col = mix(col, uLow * 0.55, 1.0 - smoothstep(-0.12, 0.0, d.y));
    float a = acos(clamp(dot(d, uSun), -1.0, 1.0));
    // stars, but none in the haze
    if (uStars > 0.0) {
      vec2 q = vec2(atan(d.x, -d.z) * 42.0, d.y * 58.0);
      vec2 id = floor(q);
      float h = mHash(id);
      vec2 c = vec2(mHash(id + 3.7), mHash(id + 9.1)) * 0.7 + 0.15;
      float r = length(fract(q) - c);
      float tw = 0.75 + 0.25 * sin(uT * (1.0 + h * 3.0) + h * 40.0);
      col += vec3(0.8, 0.88, 1.0) * uStars * step(0.86, h) * (1.0 - smoothstep(0.02, 0.09 * h, r)) * tw * smoothstep(0.03, 0.3, d.y) * smoothstep(uSize, uSize * 1.5 + 0.1, a);
    }
    // the light round the sun
    float halo = exp(-max(a - uSize, 0.0) / max(uHalo, 0.001));
    // (a moon makes the night bluer, not greyer)
    col += uSunC * halo * 0.34 * mix(vec3(1.0), vec3(0.34, 0.5, 0.95), uMoon);
    // clouds in long stripes, lit from behind near the sun
    if (uClouds > 0.0) {
      float u = atan(d.x, -d.z);
      float n = fbm(vec2(u * 3.2 + uT * 0.004, d.y * 21.0 + fbm(vec2(u * 5.0, d.y * 9.0)) * 1.4));
      float c = smoothstep(0.52, 0.86, n) * smoothstep(0.0, 0.07, d.y) * (1.0 - smoothstep(0.3, 0.75, d.y)) * uClouds;
      vec3 lit = mix(uMid * 0.42, uSunC * 0.55 + uLow * 0.6, exp(-a * 2.6));
      col = mix(col, lit, c * 0.82);
    }
    // the sun itself, or a moon one can nearly touch
    if (uSize > 0.0) {
      float disc = 1.0 - smoothstep(uSize * 0.988, uSize, a);
      vec3 right = normalize(cross(vec3(0.0, 1.0, 0.0), uSun));
      vec3 up = cross(uSun, right);
      vec2 q = vec2(dot(d, right), dot(d, up)) / sin(uSize);
      float sea = smoothstep(0.38, 0.66, fbm(q * 1.35 + 4.2));
      float rough = fbm(q * 5.5 + 1.0);
      float rim = sqrt(max(0.0, 1.0 - dot(q, q)));
      float face = (0.98 - 0.36 * sea) * (0.78 + 0.34 * rough) * (0.72 + 0.28 * rim);
      vec3 s = uSunC * mix(1.0, face, uMoon);
      // (thin clouds go past in front of it)
      float veil = uClouds * smoothstep(0.5, 0.8, fbm(vec2(q.x * 1.1 + uT * 0.02, q.y * 5.5))) * 0.6;
      col = mix(col, mix(s, col * 1.2 + uSunC * 0.12, veil), disc * smoothstep(-0.03, 0.015, d.y));
    }
    gl_FragColor = vec4(col, 1.0);
  }
`;

/** Somebody in the film. */
export class Actor {
  /** What they do with their body: they glide into it (`quick` a second). */
  pose: Pose | null = null;
  quick = 9;
  /** Props in the hands: hidden until they're needed. */
  readonly props = new Map<string, THREE.Object3D>();
  /** Children are smaller. */
  readonly size: number;

  constructor(
    readonly who: Member,
    readonly fig: Figure,
  ) {
    this.size = who.team === 'kids' ? 1 : 1.13;
    fig.shadow.visible = false;
    fig.ring.visible = false;
  }

  get root(): THREE.Group {
    return this.fig.root;
  }

  /** On the set, as if nothing had happened. */
  at(x: number, y: number, z: number, turn = 0): this {
    const { fig } = this;
    fig.root.visible = true;
    fig.root.position.set(x, y, z);
    fig.root.rotation.set(0, turn, 0);
    fig.root.scale.setScalar(this.size);
    fig.body.scale.set(1, 1, 1);
    fig.sit(null);
    for (const l of fig.legs) l.visible = true;
    fig.play(null);
    fig.pose({}, 1);
    fig.mood('neutral');
    this.pose = null;
    this.quick = 9;
    for (const p of this.props.values()) p.visible = false;
    return this;
  }
  /** Take this pose, at once or bit by bit. */
  hold(p: Pose, now = false, quick = 9): this {
    this.fig.play(null);
    this.pose = p;
    this.quick = quick;
    if (now) this.fig.pose(p, 1);
    return this;
  }
  use(prop: string): this {
    for (const [k, p] of this.props) p.visible = k === prop;
    return this;
  }
  /** Something to hold: the hand is at the origin, and the arm points down (−y). */
  give(name: string, prop: THREE.Object3D, hand: 0 | 1 = 0): void {
    prop.position.add(new THREE.Vector3(0, -0.56, 0.05));
    prop.visible = false;
    enableShadows(prop);
    this.props.set(name, prop);
    this.fig.arms[hand].add(prop);
  }

  update(dt: number): void {
    if (!this.root.visible) return;
    if (this.pose) this.fig.pose(this.pose, damp(this.quick, dt));
    this.fig.update(dt);
  }
}

/** Something that is rolled in front of the camera. */
export interface FilmSet {
  readonly root: THREE.Group;
  /** Every frame while it's in the picture (`dt` = film time). */
  update?(dt: number, t: number): void;
}

export class Studio {
  readonly view: ArcadeView;
  readonly scene: THREE.Scene;
  readonly lens: Lens;
  readonly mats = new Mats(0, '#ffe2c4');
  readonly glow = new Particles(700, 'glow', 1, 70);
  readonly bits = new Particles(900, 'confetti', 1, 60);
  readonly dust = new Particles(260, 'soft', 0.55, 620);
  readonly actors: Actor[];
  /** A lamp for what flashes, burns or glows: dark when it isn't needed. */
  readonly lamp = new THREE.PointLight('#ffb04a', 0, 40, 1.4);
  /** How fast time goes in the film. */
  slow = 1;
  /** Seconds of film since the cut. */
  t = 0;
  /** What happens in this shot, every frame (it's over with the next cut). */
  act: ((t: number, dt: number) => void) | null = null;
  /** What gold things reflect. */
  readonly shine: THREE.WebGLRenderTarget;

  private readonly key = new THREE.DirectionalLight('#ffffff', 3);
  private readonly rim = new THREE.DirectionalLight('#ffffff', 2);
  private readonly fill = new THREE.HemisphereLight('#ffffff', '#404040', 0.4);
  private readonly shadow: SunShadow;
  private readonly sky: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly fog = new THREE.FogExp2('#000000', 0.01);
  private readonly env: { texture: THREE.Texture; dispose(): void };
  private readonly sets: FilmSet[] = [];
  private set: FilmSet | null = null;
  private readonly aim = new THREE.Vector3();
  private readonly sun = new THREE.Vector3(0, 0, -1);

  constructor(show: Show) {
    const { renderer } = show.stage;
    this.view = new ArcadeView(renderer, 1);
    const scene = (this.scene = this.view.scene);
    this.lens = new Lens(this.view.cam);
    scene.fog = this.fog;
    this.env = skyEnvironment(renderer, {
      top: '#39406a',
      horizon: '#c8b8c8',
      ground: '#3a2c30',
      lamps: [
        { dir: [-0.6, 0.55, 0.6], color: '#fff0d8', strength: 5, size: 0.32 },
        { dir: [0.8, 0.35, -0.4], color: '#a8c4ff', strength: 4, size: 0.3 },
        { dir: [0, 0.3, -1], color: '#ffd9a8', strength: 3, size: 0.42 },
      ],
    });
    scene.environment = this.env.texture;
    this.shine = photoStudio(renderer);
    this.shadow = new SunShadow(this.key, new THREE.Vector3(-0.4, 0.8, 0.5), { range: 14, depth: 90, softness: 3, strength: 0.9 });
    this.rim.castShadow = false;
    scene.add(this.key, this.key.target, this.rim, this.rim.target, this.fill, this.lamp);

    this.sky = new THREE.Mesh(
      new THREE.SphereGeometry(500, 48, 32),
      new THREE.ShaderMaterial({
        name: 'FilmSky',
        vertexShader: 'varying vec3 vDir; void main() { vDir = position; vec4 p = projectionMatrix * vec4(mat3(viewMatrix) * position, 1.0); gl_Position = p.xyww; }',
        fragmentShader: SKY_FRAG,
        side: THREE.BackSide,
        depthWrite: false,
        toneMapped: false,
        uniforms: {
          uTop: { value: new THREE.Color() }, uMid: { value: new THREE.Color() }, uLow: { value: new THREE.Color() },
          uSun: { value: this.sun }, uSunC: { value: new THREE.Color() }, uSize: { value: 0 }, uHalo: { value: 0.2 }, uMoon: { value: 0 },
          uStars: { value: 0 }, uClouds: { value: 0 }, uT: { value: 0 },
        },
      }),
    );
    this.sky.frustumCulled = false;
    this.sky.renderOrder = -10;
    scene.add(this.sky, this.dust.points, this.bits.points, this.glow.points);
    onlyLight(this.glow.points);

    this.actors = allMembers().map((m) => new Actor(m, figureOf(show.state, m)));
    for (const a of this.actors) {
      a.root.visible = false;
      enableShadows(a.root);
      scene.add(a.root);
    }
  }

  /** Roll it in, but behind the curtain. */
  add<T extends FilmSet>(set: T): T {
    set.root.visible = false;
    this.sets.push(set);
    this.scene.add(set.root);
    return set;
  }

  /** Cut! Another set, with another light. Everybody has left; those who are needed have to come back. */
  cut(set: FilmSet, mood: Mood): void {
    if (set !== this.set) {
      for (const s of this.sets) s.root.visible = s === set;
      this.set = set;
    }
    for (const a of this.actors) a.root.visible = false;
    this.clear();
    this.light(mood);
    this.act = null;
    this.slow = 1;
    this.t = 0;
    this.lamp.intensity = 0;
    this.view.fx.reset();
    this.view.pipe.dof.amount = 0;
  }

  /** No smoke, sparks or confetti from the shot before. */
  clear(): void {
    // (what's dead is only taken away the next time)
    for (const p of [this.glow, this.bits, this.dust]) {
      p.update(1e3);
      p.update(0);
    }
  }

  light(m: Mood): void {
    const u = this.sky.material.uniforms;
    u.uTop.value.set(m.sky[0]);
    u.uMid.value.set(m.sky[1]);
    u.uLow.value.set(m.sky[2]);
    this.sun.set(...(m.sun?.at ?? [0, -1, 0])).normalize();
    u.uSunC.value.set(m.sun?.color ?? '#000000').multiplyScalar(m.sun?.k ?? 0);
    u.uSize.value = m.sun?.size ?? 0;
    u.uHalo.value = m.sun?.halo ?? 0.2;
    u.uMoon.value = m.sun?.moon ? 1 : 0;
    u.uStars.value = m.stars ?? 0;
    u.uClouds.value = m.clouds ?? 0;
    this.fog.color.set(m.fog[0]);
    this.fog.density = m.fog[1];
    this.key.color.set(m.key.color);
    this.key.intensity = m.key.k;
    this.shadow.turn(new THREE.Vector3(...m.key.from));
    this.shadow.setRange(m.range ?? 12);
    this.rim.color.set(m.rim.color);
    this.rim.intensity = m.rim.k;
    this.rim.position.set(...m.rim.from).normalize().multiplyScalar(60);
    this.fill.color.set(m.fill.sky);
    this.fill.groundColor.set(m.fill.ground);
    this.fill.intensity = m.fill.k;
    this.scene.environmentIntensity = m.env ?? 0.35;
    const { pipe } = this.view;
    pipe.rays.dir = m.rays ? this.sun : null;
    pipe.rays.color.set(m.sun?.color ?? '#ffffff');
    pipe.rays.strength = m.rays ?? 0;
    pipe.setGrade({ contrast: 0.2, saturation: 1.12, vignette: 0.42, grain: 0.05, ...m.grade });
    this.view.exposure = m.exposure ?? 1.05;
    pipe.setBloom(m.bloom ?? [0.55, 0.6, 0.9]);
    pipe.clearColor.set(m.fog[0]);
  }

  /** Everything is sharp at this distance, and soft in front of and behind it. */
  focus(dist: number, range: number, amount = 1): void {
    Object.assign(this.view.pipe.dof, { focus: dist, range, amount });
  }

  /** Smoke that hangs in the air of a set: a few big, slow puffs. */
  haze(at: V3, size: V3, colors: string[], n = 1, puff: [number, number] = [2.4, 5], life: [number, number] = [3, 6], vel: V3 = [0.3, 0.05, 0]): void {
    const p = new THREE.Vector3();
    n = Math.max(1, Math.round(n * Math.max(0.5, Math.min(1, quality.tier.density))));
    for (let i = 0; i < n; i++) {
      p.set(at[0] + (Math.random() - 0.5) * size[0], at[1] + (Math.random() - 0.5) * size[1], at[2] + (Math.random() - 0.5) * size[2]);
      this.dust.emit(p, { count: 1, spread: 0.12, vel: this.aim.set(...vel), colors, size: puff, life, grow: 1.5, drag: 0.1 });
    }
  }

  /** `dt` is real seconds. (The view itself is the stage's business.) */
  update(dt: number): void {
    const d = dt * this.slow;
    this.t += d;
    this.sky.material.uniforms.uT.value += d;
    this.act?.(this.t, d);
    this.set?.update?.(d, this.t);
    for (const a of this.actors) a.update(d);
    // (the camera isn't slowed down: that's what makes slow motion look like slow motion)
    this.lens.update(dt);
    const { cam } = this.view;
    // the shadows are where one looks
    cam.getWorldDirection(this.aim);
    const far = this.aim.y < -0.02 ? Math.min(40, -cam.position.y / this.aim.y) : 14;
    this.shadow.focus(this.aim.multiplyScalar(Math.min(far, this.look)).add(cam.position));
    const h = this.view.pixelHeight;
    for (const p of [this.dust, this.bits, this.glow]) {
      p.setScale(h, cam.fov);
      p.update(d);
    }
  }
  /** How far in front of the camera the shadows are most important. */
  look = 12;

  dispose(): void {
    for (const a of this.actors) a.fig.dispose();
    this.shadow.dispose();
    this.view.dispose();
    this.env.dispose();
    this.shine.dispose();
  }
}
