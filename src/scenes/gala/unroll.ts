import * as THREE from 'three';
import { KAARING as K, KAARING_TEKST as T } from '../../content/kaaring.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { ease as E, lerp, pick } from '../../engine/util.ts';
import type { Emote } from '../../figures/figure.ts';
import { ball, cyl } from '../../figures/shapes.ts';
import { Build, shot } from '../../games/worlds/kit.ts';
import type { Ceremony } from './ceremony.ts';
import { drawPoster } from './poster.ts';
import { FLOOR } from './set.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  THE POSTER ROLLS OUT. Zorp comes down with something under his saucer, lets
//  go of the lower end – and there's the whole evening on a sheet of paper as
//  tall as a house. (What's on it is poster.ts.)
// ─────────────────────────────────────────────────────────────────────────────

/** How big it is, and where its upper edge hangs. */
const PW = 5.94;
const PH = 8.4;
const TOP = FLOOR + 0.6 + PH;
const Z = 3.2;
/** From the saucer down to the upper rod. */
const CORDS = 2.35;
/** The rod in the middle of the roll, and how thick the paper is. */
const CORE = 0.15;
const THICK = 0.055;

const VERT = /* glsl */ `
  uniform float uOpen; uniform float uTime; uniform float uWave;
  varying vec2 vUv; varying vec3 vN; varying float vS;
  const float PI = 3.14159265;
  void main() {
    vUv = uv;
    float s = -position.y;
    vS = s;
    vec3 p = vec3(position.x, -s, 0.0);
    vec3 n = vec3(0.0, 0.0, 1.0);
    float flat_ = min(s, uOpen);
    if (s > uOpen) {
      // still rolled up: a spiral, thinner and thinner towards the rod
      float rest = ${PH.toFixed(3)} - uOpen;
      float R = sqrt(${(CORE * CORE).toFixed(5)} + rest * ${THICK.toFixed(4)} / PI);
      float k = ${THICK.toFixed(4)} / (4.0 * PI);
      float t = s - uOpen;
      float a = (R - sqrt(max(0.0, R * R - 4.0 * k * t))) / (2.0 * k);
      float r = R - a * ${THICK.toFixed(4)} / (2.0 * PI);
      p.y = -uOpen - sin(a) * r;
      p.z = R - cos(a) * r;
      n = vec3(0.0, sin(a), cos(a));
    }
    // a draught, more the further down
    float w = flat_ / ${PH.toFixed(3)};
    p.z += sin(uTime * 1.7 - flat_ * 0.75) * 0.13 * w * uWave;
    n.y += cos(uTime * 1.7 - flat_ * 0.75) * 0.1 * w * uWave;
    vN = n;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(p, 1.0);
  }
`;
// (finished colours, like the photographs: what was drawn is what one sees)
const FRAG = /* glsl */ `
  uniform sampler2D tPic; uniform float uOpen;
  varying vec2 vUv; varying vec3 vN; varying float vS;
  void main() {
    vec3 n = normalize(vN) * (gl_FrontFacing ? 1.0 : -1.0);
    vec3 back = mix(vec3(0.95, 0.91, 0.82), vec3(0.90, 0.80, 0.62), step(0.5, fract(vUv.y * 26.0 + vUv.x * 7.0)) * 0.5);
    vec3 col = gl_FrontFacing ? texture2D(tPic, vUv).rgb : back;
    vec3 l = normalize(vec3(0.0, 0.5, 0.86));
    float lit = 0.5 + 0.5 * clamp(dot(n, l) / l.z, -0.3, 1.12);
    // the roll throws a shadow on what hangs above it
    float d = uOpen - vS;
    float rest = ${PH.toFixed(3)} - uOpen;
    if (d > 0.0) lit *= 1.0 - 0.45 * exp(-d * 2.2) * smoothstep(0.0, 1.2, rest);
    gl_FragColor = vec4(clamp(col * lit, 0.0, 1.0), 8.0);
  }
`;

const HAPPY: Emote[] = ['cheer', 'arms', 'jump', 'star', 'point', 'laugh', 'flex'];
/** All of it, with everybody. First with room below for what Kurt says. */
const TALK = shot([0, 5.3, 22.6], [0, 5.0, 0], 34);
const ALL = shot([0, 5.7, 18.9], [0, 5.72, 0], 34);
/** The title, the photographs, everybody's own card. */
const READ = [8.55, 6.15, 3.42].map((y) => shot([0, y + 0.05, Z + 6.1], [0, y, Z], 34));

export class Unroll {
  private readonly root = new THREE.Group();
  private readonly rod: THREE.Mesh;
  private readonly paper: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private canvas: HTMLCanvasElement | null = null;
  private made = false;
  private making = false;
  /** The part is over (somebody was in a hurry, and the drawing may not be finished yet). */
  private late = false;
  private swing = 0;
  private speed = 0;
  private t = 0;

  constructor(private readonly c: Ceremony) {
    const { hall } = c;
    const { mats } = hall;
    const gold = mats.get('gold');
    const b = new Build();
    const long = PW + 0.5;
    b.add(gold, cyl(0.11, 0.11, long, 16), '#ffc04a', [0, 0.02, 0], [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) {
      b.add(gold, ball(0.24, 20, 14), '#ffc04a', [(s * long) / 2, 0.02, 0]);
      // the cords
      const [from, to] = [new THREE.Vector3((s * PW) / 2, 0.1, 0), new THREE.Vector3(s * 0.9, CORDS, 0)];
      b.add(mats.get('cloth', 0.4), new THREE.TubeGeometry(new THREE.LineCurve3(from, to), 1, 0.045, 7), '#ffe6a8');
    }
    b.into(this.root);
    const low = new Build();
    low.add(gold, cyl(CORE * 0.9, CORE * 0.9, long, 16), '#ffc04a', [0, 0, 0], [0, 0, Math.PI / 2]);
    for (const s of [-1, 1]) low.add(gold, ball(0.26, 20, 14), '#ffc04a', [(s * long) / 2, 0, 0]);
    this.rod = new THREE.Group() as unknown as THREE.Mesh;
    low.into(this.rod);
    this.paper = new THREE.Mesh(
      new THREE.PlaneGeometry(PW, PH, 1, 260).translate(0, -PH / 2, 0),
      new THREE.ShaderMaterial({
        name: 'Poster',
        vertexShader: VERT,
        fragmentShader: FRAG,
        side: THREE.DoubleSide,
        blending: THREE.NoBlending,
        toneMapped: false,
        uniforms: { tPic: { value: null }, uOpen: { value: 0.02 }, uTime: { value: 0 }, uWave: { value: 0 } },
      }),
    );
    this.paper.frustumCulled = false;
    this.root.add(this.rod, this.paper);
    this.root.visible = false;
    this.open = 0.02;
    hall.root.add(this.root);
  }

  private get open(): number {
    return this.paper.material.uniforms.uOpen.value as number;
  }
  private set open(k: number) {
    this.paper.material.uniforms.uOpen.value = k;
    const rest = Math.max(0, PH - k);
    this.rod.position.set(0, -k - (rest < 0.01 ? CORE * 0.6 : 0), Math.sqrt(CORE * CORE + (rest * THICK) / Math.PI));
  }

  /** Draw it (while they're looking at something else). */
  async make(): Promise<void> {
    if (this.making) return;
    this.making = true;
    try {
      const { c } = this;
      const { show } = c.hall;
      const canvas = await drawPoster(show, { after: c.family.after });
      if (!c.alive) return;
      const tex = new THREE.CanvasTexture(canvas);
      tex.colorSpace = THREE.NoColorSpace;
      tex.anisotropy = 8;
      this.paper.material.uniforms.tPic.value = tex;
      show.stage.renderer.initTexture(tex);
      this.canvas = canvas;
      if (this.late) {
        this.root.visible = true;
        c.script.aside(() => this.fall());
      }
    } catch (e) {
      console.warn('Plakaten blev ikke til noget', e);
    }
    this.made = true;
  }

  /** The lower end drops. */
  private async fall(): Promise<void> {
    const { hall, script } = this.c;
    hall.sound('whoosh', { vol: 0.9, pitch: 0.8 });
    hall.sound('flap', { vol: 0.8, delay: 0.1 });
    await script.glide(0.95, (k) => (this.open = 0.02 + (PH - 0.02) * k), E.outBounce);
    hall.sound('slap', { vol: 0.7, pitch: 0.7 });
    this.kick(0.5);
  }

  /** The kids on the left, the grown-ups on the right, and the others where there's room. */
  private gather(): void {
    const { hall } = this.c;
    const { stars, press, show } = hall;
    for (const t of TEAM_IDS) {
      const side = t === 'kids' ? -1 : 1;
      const team = stars.filter((s) => s.team === t).sort((a, b) => a.seat - b.seat);
      team.forEach((s, i) => {
        const x = side * (3.95 + i * Math.min(1.2, 3.2 / Math.max(1, team.length - 1)));
        const z = 4.5 - (i % 2) * 1.1;
        s.hold(false);
        s.stand(hall.root, x, FLOOR, z, -side * 0.45);
        s.calm = 'idle';
        s.fig.play('idle');
        s.fig.mood('happy', 60);
      });
    }
    press.place(7.5, 6.0, -0.95);
    press.root.visible = press.camera.visible = true;
    const k = show.kurt3d;
    k.root.position.set(-6.9, FLOOR + 4.1, 1.6);
    k.root.rotation.set(0, 0.5, 0);
    k.puppet(null);
    k.setMood('happy', 60);
  }

  async play(): Promise<void> {
    const { c } = this;
    const { hall, script } = c;
    const { guests, lens, light, stadium } = hall;
    void this.make();
    await script.pause(12, () => this.made);
    this.gather();
    light.off();
    light.dark = 0;
    stadium.light = 0.55;
    c.music(0.5);
    // ── something comes down ──
    guests.saucer.set(3, 34, -8);
    guests.fly(0, TOP + CORDS, Z, 1.5);
    this.root.visible = !!this.canvas;
    this.open = 0.02;
    hall.eyes.set(0, 9, Z);
    lens.cut(shot([-1.6, 4.4, 24], [0, 7.4, 0], 42), shot([0, 4.6, 23], [0, 7.2, 0], 42), 5);
    hall.sound('wave', { vol: 0.6 });
    for (const s of hall.stars) s.fig.mood('wow', 3);
    let said = false;
    script.aside(async () => {
      await script.pause(0.5);
      await c.talk(K.poster, { hold: 0.2 });
      hall.show.kurt.hide();
      said = true;
    });
    if (this.canvas) {
      await script.pause(2.0);
      light.both(0, 6, Z, 5.4);
      hall.sound('drumroll', { vol: 0.5 });
      await script.pause(0.7);
      // ── and lets go ──
      hall.eyes.set(0, 4, Z);
      await this.fall();
      hall.thump(0.35);
      hall.puff(0, FLOOR + 0.3, Z + 0.4, { n: 14, size: 1.2 });
      hall.confetti(-3.6, FLOOR + 2, Z, 90);
      hall.confetti(3.6, FLOOR + 2, Z, 90);
      hall.sound('tada');
      hall.cheer('all', 1);
      for (const s of hall.stars) s.act(pick(HAPPY), 2.4);
      await script.pause(0.9);
      await script.pause(6, () => said);
      // ── what does it say about me? ──
      light.off();
      lens.sway = 0.02;
      this.wave(0.25);
      hall.sound('swoosh-up', { vol: 0.5 });
      lens.cut(READ[0], shot([0, 8.4, Z + 5.9], [0, 8.4, Z], 34), 3);
      await script.pause(1.9);
      lens.go(READ[1], 1.1);
      await script.pause(3.1);
      lens.go(READ[2], 1.1);
      await script.pause(1.1);
      await c.linger(5.5);
      lens.go(TALK, 1.7);
      this.wave(1);
      lens.sway = 0.05;
      await script.pause(1.2);
    } else {
      await script.pause(6, () => said);
      lens.go(TALK, 1.2);
    }
    this.fest();
    await c.talk(K.thanks, { hold: 0.4 });
    hall.show.kurt.hide();
    lens.go(ALL, 1.6);
    await script.pause(1.6);
  }

  /** Everybody's jumping, and the paper flies. */
  private fest(): void {
    const { c } = this;
    const { hall } = c;
    c.music(0.9);
    c.pads = 'hop';
    c.ui.help(T.jump);
    hall.party(14);
    hall.rockets(10, 6);
    hall.cheer('all', 1);
    hall.sound('cheer', { vol: 0.7 });
    for (const s of hall.stars) s.calm = pick(['cheer', 'floss', 'disco', 'arms', 'wave'] as const);
  }

  /** How it looks for the rest of the scene. */
  done(): void {
    const { c } = this;
    const { hall } = c;
    this.gather();
    this.late = true;
    void this.make();
    this.root.visible = !!this.canvas;
    this.open = this.canvas ? PH : 0.02;
    this.wave(1);
    hall.guests.saucer.set(0, TOP + CORDS, Z);
    hall.guests.fly(0, TOP + CORDS, Z, 1);
    hall.light.off();
    hall.stadium.light = 0.7;
    hall.eyes.set(0, 5, 14);
    hall.lens.sway = 0.05;
    hall.lens.cut(ALL);
    hall.show.kurt.hide();
    for (const s of hall.stars) s.calm = pick(['cheer', 'floss', 'disco', 'arms', 'wave'] as const);
    if (c.pads !== 'hop') this.fest();
  }

  private kick(k: number): void {
    this.speed += k;
  }
  private wave(k: number): void {
    this.paper.material.uniforms.uWave.value = k;
  }

  update(dt: number): void {
    if (!this.root.visible || dt <= 0) return;
    const { saucer } = this.c.hall.guests;
    this.t += dt;
    this.paper.material.uniforms.uTime.value = this.t;
    // it swings under the saucer like anything that hangs from something
    const x = this.root.position.x;
    this.root.position.set(saucer.x, saucer.y - CORDS, saucer.z);
    this.speed += (x - this.root.position.x) * 0.35 - this.swing * dt * 9;
    this.speed *= Math.exp(-dt * 1.5);
    this.swing += this.speed * dt;
    this.root.rotation.set(0, 0, lerp(0, this.swing, 0.35));
  }

  dispose(): void {
    (this.paper.material.uniforms.tPic.value as THREE.Texture | null)?.dispose();
  }
}
