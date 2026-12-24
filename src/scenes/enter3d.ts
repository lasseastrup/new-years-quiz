import '../styles/act3.css';
import * as THREE from 'three';
import type { TeamId } from '../config.ts';
import { DYBDE, DYBDE_TEKST } from '../content/dybde.ts';
import { CamRig } from '../engine/camrig.ts';
import { quality } from '../engine/gfx/quality.ts';
import type { KurtPose } from '../engine/kurt3d.ts';
import { Skin } from '../engine/gfx/skin.ts';
import { BTN_COLORS, type PadEvent } from '../engine/input.ts';
import { Scene } from '../engine/scene.ts';
import { ShatterWall } from '../engine/shatter.ts';
import { TEAM_IDS } from '../engine/state.ts';
import { disposeObject, textMesh } from '../engine/textures.ts';
import { clamp, ease, el, esc, lerp, rand } from '../engine/util.ts';
import { Particles } from '../games/race/fx.ts';
import { Furrow, KurtBalloon } from './balloon.ts';
import { Pancake } from './pancake.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  "Velkommen til 3D". Kurt is the last one who's still flat. The family pumps
//  him up, until the picture they're all looking at bulges out into the living
//  room and bursts. He flies off like a balloon that has been let go of, and it
//  turns out that the dull picture from 2023 was a window all along.
// ─────────────────────────────────────────────────────────────────────────────

type V3 = [number, number, number];
/** The camera of the "picture" on the 2023 slides (see act0). */
const PICTURE_CAM: V3 = [0, 14, 60];
const PICTURE_TARGET: V3 = [0, 60, -400];
/** How far in front of the camera the flat picture hangs. */
const DIST = 5;
/** So many strokes for every controller. */
const STROKES = 46;
/** … but it takes at least this long (seconds). */
const LEAST = 9.5;
/** Where he comes down, and where he stops (z). */
const DOWN_AT = -30;
const STOP_AT = -3.4;
/** Snow in the air at night. */
const SNOW = ['#7a8fd0', '#8fa4e0', '#a4b5ea'];
const UP = new THREE.Vector3(0, 1, 0);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

/** With that much air in him his arms can only stick out. */
const ROUND: KurtPose = { armL: [1.62, 0, 1.75], armR: [1.62, 0, 1.75], lean: 0, roll: 0, turn: 0, nod: 0 };

type Flight = 'none' | 'hang' | 'whizz' | 'far' | 'land' | 'slide';

/** A snowball that has hit something: big lumps in the middle, small ones thrown out from it. */
function snowball(): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = 220;
  const g = c.getContext('2d')!;
  const lumps = Array.from({ length: 34 }, () => ({ a: rand(0, Math.PI * 2), d: 92 * Math.random() ** 0.8 })).sort((p, q) => q.d - p.d);
  for (const { a, d } of lumps) {
    const r = lerp(38, 5, clamp(d / 88)) * rand(0.75, 1.2);
    const [x, y] = [110 + Math.cos(a) * d, 110 + Math.sin(a) * d];
    const light = g.createRadialGradient(x - r * 0.3, y - r * 0.4, 0, x, y, r);
    light.addColorStop(0, '#ffffff');
    light.addColorStop(0.7, '#eef3ff');
    light.addColorStop(1, '#bccbf5');
    g.fillStyle = light;
    g.beginPath();
    g.arc(x, y, r, 0, Math.PI * 2);
    g.fill();
  }
  return c;
}

export class Enter3D extends Scene {
  level = 2;
  mode = 'world' as const;
  private readonly bots = new URLSearchParams(location.search).has('bots');
  private rig!: CamRig;
  // ── the flat picture ──
  private pan!: Pancake;
  private flat!: THREE.CanvasTexture;
  private back: THREE.WebGLRenderTarget | null = null;
  private skin: Skin | null = null;
  private wall!: ShatterWall;
  /** The window it was made for. */
  private window: number[] = [];
  private stale = 0;
  private crack = 0;
  // ── the pumping ──
  private pumping = false;
  private given = 0;
  private quiet: Record<TeamId, number> = { kids: 0, adults: 0 };
  private since = 0;
  private said = 0;
  private full: (() => void) | null = null;
  private jelly = 0;
  private jellyV = 0;
  // ── out there ──
  private balloon!: KurtBalloon;
  private flight: Flight = 'none';
  private flightT = 0;
  private path: THREE.CatmullRomCurve3 | null = null;
  private readonly was = V();
  private prut = 0;
  private wave = 0;
  private furrow!: Furrow;
  /** What it says on the back of him, now as before. */
  private label!: THREE.Mesh;
  private shardsLeft = 0;
  private readonly puffs = new Particles(420, 'soft', 0.75, 420);
  private readonly bits = new Particles(500, 'glow', 1, 80);

  enter(): void {
    const { stage: st, audio, kurt, kurt3d } = this.show;
    const w = this.world;
    st.backdrop.mat.uniforms.uEnergy.value = 1;
    st.backdrop.setColors('#ff4d8d', '#3ddcff', '#a66bff', '#1a0b3d');
    audio.setMusic('groove');
    audio.setIntensity(0.5, 1);
    kurt.setLook('none');
    w.autoFireworks = 0;
    w.camera.fov = 50;
    w.camera.updateProjectionMatrix();
    // a bit behind the old "picture" camera, so that we dive right into that view
    const p = V(...PICTURE_CAM);
    const dir = V(...PICTURE_TARGET).sub(p).normalize();
    this.rig = new CamRig(w.camera, this.tl).set(p.addScaledVector(dir, -14), PICTURE_TARGET);

    this.pan = new Pancake(this.show, quality.tier.maxRatio >= 1.5 ? 1.4 : 1);
    this.flat = new THREE.CanvasTexture(this.pan.canvas);
    this.flat.premultiplyAlpha = true;
    this.flat.generateMipmaps = false;
    this.flat.minFilter = THREE.LinearFilter;
    this.pan.onAir = (t) => this.airArrives(t);
    this.hang();

    // Everything that will be seen later is here already, behind the picture: then nothing has to be
    // made ready in the very moment it bursts.
    kurt3d.reset();
    kurt3d.root.visible = true;
    kurt3d.root.position.copy(w.camera.position).addScaledVector(dir, 14).y -= 4;
    this.balloon = new KurtBalloon(kurt3d);
    this.label = textMesh(DYBDE_TEKST.bagside, 0.34, { color: '#8b93a8' });
    this.label.rotation.set(0, Math.PI, 0.06);
    this.label.position.set(0, 0.05, -0.69);
    kurt3d.head.add(this.label);
    this.furrow = new Furrow(DOWN_AT + 2, 0.4, '#8b96bd');
    this.furrow.root.visible = false;
    this.puffs.floor = 0;
    this.add3D(this.furrow.root);
    this.add3D(this.puffs.points);
    this.add3D(this.bits.points);
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: this.flat, roughness: 0.12, metalness: 0 }));
    glass.visible = false;
    this.add3D(glass);
    w.shadows(this.furrow.root);
    void st.prepare(w.scene, w.camera);

    void this.run(() => this.script());
  }

  // ═════════════════════════════ the script ═════════════════════════════

  private async script(): Promise<void> {
    const { audio: a, kurt } = this.show;
    const pan = this.pan;
    void this.tl.tween(1.3, (v) => (pan.title = v), ease.linear);
    a.play('thud', { delay: 0.3, pitch: 1.1 });
    a.play('thud', { delay: 0.55, pitch: 0.9 });
    await this.wait(0.7);
    await this.say(DYBDE.flad1);

    // ── as flat as he can be ──
    await this.say(DYBDE.flad2);
    kurt.hide();
    a.play('paper', { pitch: 0.8 });
    await this.tl.tween(0.9, (v) => (pan.flip = (v * Math.PI) / 2), ease.inOutCubic);
    await this.wait(0.55);
    await this.say(DYBDE.flad3, { bubble: false });
    await this.wait(0.35);
    a.play('paper', { pitch: 1.1 });
    a.play('paper', { pitch: 1.3, delay: 0.8 });
    void this.tl.tween(2, (v) => (pan.flip = Math.PI * (0.5 + 1.5 * v)), ease.inOutCubic);
    await this.say(DYBDE.flad4);
    kurt.hide();

    // ── air! ──
    a.play('boing');
    a.play('thud', { delay: 0.45 });
    await this.tl.tween(0.8, (v) => (pan.rise = v), ease.linear);
    const ask = this.html('air-ask', `${this.button('kids')}<b>${esc(DYBDE_TEKST.pump)}</b>${this.button('adults')}`);
    this.pumping = true;
    a.setIntensity(0.8, 2);
    await new Promise<void>((r) => (this.full = r));
    this.pumping = false;
    ask.classList.add('out');
    pan.wow = 1;
    kurt.skip();
    a.setMusic(null, 0.12);
    this.cracks(0.42);
    a.play('squeak', { pitch: 1.9, vol: 0.8 });
    await this.wait(1.15);
    await this.say(DYBDE.ups, { bubble: false });
    await this.wait(0.3);

    // ── bang ──
    await this.burst();
    ask.remove();
    await this.wait(0.9);
    await this.oldPicture();
    await this.landing();
    await this.hello();
  }

  private button(t: TeamId): string {
    const label = this.show.input.label(t, 'A', 0);
    return `<span class="btn-dot ${label.length > 1 ? 'sq' : ''}" style="--c:${BTN_COLORS.A}">${esc(label)}</span>`;
  }

  // ═════════════════════════════ the flat picture ═════════════════════════════

  /** Where a point of the 1920 × 1080 picture is on the wall. */
  private onWall(p: { x: number; y: number }): { x: number; y: number; unit: number } {
    const unit = (this.skin!.h * this.show.stage.scale) / innerHeight;
    return { x: (p.x - 960) * unit, y: (540 - p.y) * unit, unit };
  }

  private windowNow(): number[] {
    return [innerWidth, innerHeight, this.show.stage.scale, this.world.camera.aspect];
  }

  /** Hang the picture in front of the camera (again, if the window has changed). */
  private hang(): void {
    this.window = this.windowNow();
    const [W, H, s] = this.window;
    this.skin?.dispose();
    this.back?.dispose();
    this.back = new THREE.WebGLRenderTarget(W, H, { depthBuffer: false });
    const [w, h] = [(1920 * s) / W, (1080 * s) / H];
    this.skin = new Skin(this.world.camera, DIST, this.back.texture, this.flat, [(1 - w) / 2, (1 - h) / 2, w, h]);
    this.add3D(this.skin.mesh);
    const at = this.pan.middle();
    this.wall = new ShatterWall(W, H, [W / 2 + (at.x - 960) * s, H / 2 + (at.y - 60 - 540) * s], 170);
    this.pan.cracks = (g) => this.crack && this.wall.drawCracks(g, this.crack, 960 - W / 2 / s, 540 - H / 2 / s, 1 / s);
    this.paint();
  }

  /** The colours behind, and what's drawn on top of them. */
  private paint(): void {
    const { renderer: r, backdrop } = this.show.stage;
    const old = r.getRenderTarget();
    r.setRenderTarget(this.back);
    r.render(backdrop.scene, backdrop.camera);
    r.setRenderTarget(old);
    this.pan.draw();
    this.flat.needsUpdate = true;
  }

  private cracks(to: number): void {
    const from = this.crack;
    if (to <= from) return;
    this.crack = from + 0.001;
    void this.tl.tween(0.28, (v) => (this.crack = Math.max(this.crack, lerp(from, to, v))), ease.outCubic);
    this.show.audio.play('shatter', { vol: 0.16 + to * 0.5, pitch: 1.25 });
    this.show.audio.play('crunch', { vol: 0.5, pitch: 1.5 });
    for (const t of TEAM_IDS) this.show.input.rumble(t, 0.5, 0.8, 160);
  }

  // ── pumping ──

  private pump(team: TeamId): void {
    const n = clamp(this.show.input.connectedCount(), 2, 4);
    this.given += 1 / (STROKES * n);
    this.quiet[team] = 0;
    this.pan.stroke(team);
    this.show.audio.play('pump', { pitch: (team === 'kids' ? 1.15 : 0.92) + this.pan.air * 0.4, vol: 0.5 });
  }

  private airArrives(team: TeamId): void {
    this.jellyV += 1.1 + this.pan.air * 1.6;
    this.show.input.rumble(team, 0.15 + this.pan.air * 0.4, 0.25, 70);
    if (Math.random() < 0.45) this.show.audio.play('squeak', { pitch: 0.6 + this.pan.air * 0.9 + rand(-0.05, 0.05), vol: 0.3 });
  }

  private updatePumping(dt: number): void {
    const { kurt } = this.show;
    const pan = this.pan;
    this.since += dt;
    for (const t of TEAM_IDS) {
      this.quiet[t] += dt;
      // nobody has to stay flat because a controller has gone to sleep
      const wait = this.bots ? 0.13 : this.since > 16 ? 0.14 : this.since > 6 ? 0.7 : 99;
      if (this.quiet[t] > wait) this.pump(t);
    }
    if (this.since > 15) this.given += dt * 0.05;
    pan.air = Math.min(1, this.given, pan.air + dt / LEAST);
    kurt.voice = 1 + pan.air * 0.38;
    const lines: [number, string][] = [[0.24, DYBDE.pump1], [0.55, DYBDE.pump2], [0.84, DYBDE.pump3]];
    const next = lines[this.said];
    if (next && pan.air > next[0]) {
      this.said++;
      void kurt.say(next[1], { bubble: false });
    }
    if (pan.air > 0.46 && pan.depth === 0) {
      pan.depth = 0.001;
      void this.tl.tween(0.6, (v) => (pan.depth = Math.max(0.001, v)), ease.linear);
      this.show.audio.play('correct');
      this.show.audio.play('lock', { pitch: 0.7 });
    }
    for (const [at, to] of [[0.7, 0.07], [0.8, 0.14], [0.88, 0.22], [0.95, 0.3]]) if (pan.air > at && this.crack < to * 0.99) this.cracks(to);
    this.show.audio.setIntensity(0.5 + pan.air * 0.5, 0.3);
    if (pan.air >= 1) {
      this.full?.();
      this.full = null;
    }
  }

  /** What he does to the picture from behind. */
  private bulge(dt: number): void {
    const skin = this.skin!;
    const pan = this.pan;
    this.jellyV += (-this.jelly * 260 - this.jellyV * 7) * dt;
    this.jelly += this.jellyV * dt;
    const k = smooth(0.4, 1, pan.air) ** 1.15;
    const more = this.pumping || pan.air < 1 ? 0 : Math.sin(this.time * 7) * 0.05 + 0.1;
    const [belly, face, left, right] = skin.bumps;
    const m = this.onWall({ x: pan.middle().x, y: pan.middle().y - 40 });
    Object.assign(belly, { x: m.x, y: m.y, r: lerp(0.8, 1.52, k), h: k > 0 ? 2.75 * k * (1 + this.jelly * 0.5) + more : 0 });
    const f = this.onWall(pan.face());
    Object.assign(face, { x: f.x, y: f.y, r: 0.62, h: 1.1 * k });
    const h = smooth(0.55, 0.95, pan.air);
    ([[left, -1], [right, 1]] as const).forEach(([b, side]) => {
      const p = this.onWall(pan.hand(side));
      Object.assign(b, { x: p.x, y: p.y, r: 0.24, h: h * 0.42 });
    });
    const shake = smooth(0.66, 1, pan.air) * (pan.wow ? 0.018 : 0.045);
    skin.jolt.set(rand(-1, 1) * shake, rand(-1, 1) * shake);
    skin.update();
  }

  // ═════════════════════════════ bang ═════════════════════════════

  /** What's on the picture right now, for the glass it breaks into. */
  private snapshot(): THREE.CanvasTexture {
    const r = this.show.stage.renderer;
    const [W, H] = this.window;
    const buf = new Uint8Array(W * H * 4);
    r.readRenderTargetPixels(this.back!, 0, 0, W, H, buf);
    const img = new ImageData(W, H);
    for (let y = 0; y < H; y++) img.data.set(buf.subarray((H - 1 - y) * W * 4, (H - y) * W * 4), y * W * 4);
    for (let i = 3; i < img.data.length; i += 4) img.data[i] = 255;
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.putImageData(img, 0, 0);
    const s = this.show.stage.scale;
    g.drawImage(this.pan.canvas, (W - 1920 * s) / 2, (H - 1080 * s) / 2, 1920 * s, 1080 * s);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private async burst(): Promise<void> {
    const { audio: a, kurt } = this.show;
    const cam = this.world.camera;
    const skin = this.skin!;
    this.paint();
    this.wall.build(this.snapshot(), skin.w, skin.h, 0.05, 2.1, (x, y) => skin.lift(x, y));
    this.wall.group.position.copy(skin.mesh.position);
    this.wall.group.quaternion.copy(cam.quaternion);
    this.add3D(this.wall.group);
    this.shardsLeft = 6;
    skin.dispose();
    this.skin = null;

    document.body.dataset.level = '3';
    kurt.hide();
    const flash = this.html('white-flash');
    this.show.stage.flash(1, 1.3);
    void this.wait(1.4).then(() => flash.remove());
    a.play('shatter', { vol: 1.3 });
    a.play('boom', { vol: 1.1 });
    a.play('pop', { pitch: 0.5, vol: 1.2 });
    for (const t of TEAM_IDS) this.show.input.rumble(t, 1, 1, 700);
    this.rig.shake(0.35);
    const k = this.show.kurt3d;
    this.balloon.air = 1;
    this.balloon.tremble = 1;
    k.setMood('wow', 60);
    k.puppet(ROUND);
    k.poseSpeed = 60;
    this.fly('hang');
    // for a moment he hangs there and doesn't know what has happened
    this.balloon.shine = 0.62;
    void this.tl.tween(3.2, (v) => (this.balloon.shine = lerp(0.62, 0.14, v)), ease.linear);
    await this.wait(0.7);
    for (const [look, secs] of [[-1, 0.5], [1, 0.5], [0, 0.45]]) {
      k.eyeLook.set(look, 0);
      k.poseSpeed = 11;
      k.puppet({ ...ROUND, turn: look * -0.32 });
      a.play('squeak', { pitch: 0.75 + look * 0.08, vol: 0.5 });
      await this.wait(secs);
    }
    k.poseSpeed = 60;
    this.fly('whizz');
    void this.rig.to(PICTURE_CAM, PICTURE_TARGET, 2.8, ease.inOutCubic);
    a.play('whoosh', { vol: 0.9, pitch: 0.6 });
    await this.wait(0.95);
    this.fly('far');
    this.world.autoFireworks = 0.5;
    await this.wait(1.3);
    this.rig.sway = 0.4;
    a.setMusic('synthwave');
  }

  /** Show the grey 2023 slide around the view: the picture was a window all along! */
  private async oldPicture(): Promise<void> {
    const { hud, audio, kurt } = this.show;
    const cam = this.world.camera;
    hud.setVisible(false);
    const old = el('div', 's23 old-window');
    old.innerHTML = `<div class="img hole"></div>
      <div class="line title" style="font-size:106px">Hvor jeg igen har lavet ALT med AI</div>
      <div class="caption">For eksempel det her billede</div>
      <div class="prompt">*Make an image of fireworks over a snowy city on New Year’s Eve</div>`;
    old.style.opacity = '0';
    this.root.appendChild(old);
    const hole = old.querySelector<HTMLElement>('.hole')!;
    // the old picture showed the camera's full height in 806 px → widen the lens to match
    const fov0 = cam.fov;
    const fov1 = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(25)) * (1080 / 806)));
    this.rig.sway = 0.15;
    await this.tl.tween(1.2, (v) => {
      old.style.opacity = String(v);
      cam.fov = fov0 + (fov1 - fov0) * v;
      cam.updateProjectionMatrix();
    });
    const say = (line: string) => {
      kurt.voice = 1 + this.balloon.air * 0.38;
      return this.say(line);
    };
    await say(DYBDE.vindue1);
    const line2 = say(DYBDE.vindue2);
    await this.wait(1.6);
    audio.play('swoosh-up');
    const texts = old.querySelectorAll<HTMLElement>('.line, .caption, .prompt');
    await this.tl.tween(
      2.2,
      (v) => {
        hole.style.left = `${518 - 560 * v}px`;
        hole.style.top = `${192 - 232 * v}px`;
        hole.style.width = `${806 + 1194 * v}px`;
        hole.style.height = `${806 + 354 * v}px`;
        texts.forEach((t) => (t.style.opacity = String(1 - v)));
      },
      ease.inOutCubic,
    );
    old.remove();
    hud.setVisible(true);
    this.world.fireworks.salvo(12);
    await line2;
    await say(DYBDE.vindue3);
    kurt.hide();
  }

  // ═════════════════════════════ the landing ═════════════════════════════

  private async landing(): Promise<void> {
    const { audio: a, kurt3d: k, input } = this.show;
    const cam = this.world.camera;
    const from = k.root.position.clone();
    this.path = new THREE.CatmullRomCurve3([from, V(-52, 58, -90), V(20, 34, -120), V(30, 20, -84), V(2, 6, -52), V(0, 0.9, DOWN_AT)]);
    this.fly('land');
    a.play('swoosh-up', { pitch: 0.5, vol: 1.1 });
    const fov0 = cam.fov;
    this.rig.sway = 0.1;
    void this.rig.path([[11, 7, 33], [2, 1.55, 6.6]], [0, 1.4, -10], 2.9, ease.inOutCubic);
    void this.tl.tween(3, (v) => {
      cam.fov = lerp(fov0, 50, v);
      cam.updateProjectionMatrix();
    }, ease.inOutSine);
    void this.tl.tween(2.5, (v) => (this.balloon.air = lerp(0.42, 0.16, v)), ease.linear);
    await this.wait(2.5);

    // ── down, and face first through the snow ──
    this.fly('slide');
    this.furrow.root.visible = true;
    a.play('thud', { pitch: 0.7, vol: 1.4 });
    a.play('splat', { pitch: 0.6 });
    a.play('rattle', { pitch: 0.7, vol: 0.7, delay: 0.1 });
    for (const t of TEAM_IDS) input.rumble(t, 0.9, 0.5, 1500);
    this.rig.shake(0.5);
    this.puffs.emit(V(0, 0.5, DOWN_AT), { count: 34, jitter: 1.5, spread: 7, vel: V(0, 4, 3), colors: SNOW, size: [1.2, 2.8], life: [0.6, 1.4], gravity: -5, drag: 1.4, grow: 1.5 });
    await this.tl.tween(1.75, (v) => {
      k.root.position.set(0, 0.62 + Math.abs(Math.sin(v * 9)) * 1.1 * (1 - v) ** 2, lerp(DOWN_AT, STOP_AT, v));
      this.furrow.to = k.root.position.z + 3.4;
    }, ease.outCubic);
    this.balloon.tremble = 0;
    this.fly('none');
    k.thrust = 0;
    a.play('thud', { pitch: 1.1, vol: 0.7 });
    this.rig.shake(0.2);
    this.snowBurst(V(0, 0.6, 0.6), 26, 3);
    this.onLens();
    a.play('raspberry', { pitch: 2.1, vol: 0.35, delay: 0.55 });
    void this.tl.tween(0.9, (v) => (this.balloon.air = lerp(0.16, 0, v)), ease.inOutSine, 0.5);
    await this.rig.to([0, 3.6, 10], [0, 1.7, -0.8], 1.2);
    // his arms feel their way about
    k.poseSpeed = 14;
    for (const [l, r] of [[2.4, 0.5], [0.5, 2.4], [2.2, 2.2]]) {
      k.puppet({ armL: [l, -0.4, 1.1], armR: [r, -0.4, 1.1], lean: 0, roll: 0, turn: 0, nod: 0 });
      a.play('squeak', { pitch: 0.7 + l * 0.1, vol: 0.4 });
      await this.wait(0.3);
    }
    await this.wait(0.15);

    // ── plop ──
    a.play('plop', { vol: 1.3 });
    a.play('boing', { delay: 0.05 });
    this.snowBurst(V(0, 0.8, 0), 44, 5);
    const lying = k.root.quaternion.clone();
    const straight = new THREE.Quaternion();
    const p0 = k.root.position.clone();
    k.thrust = 1;
    k.setMood('wow', 60);
    void this.rig.to([0, 3.6, 10], [0, 2.5, 0], 0.7);
    await this.tl.tween(0.75, (v) => {
      k.root.position.lerpVectors(p0, V(), v);
      k.root.position.y = lerp(p0.y, 0, v) + Math.sin(v * Math.PI) * 2.6;
      k.root.quaternion.copy(lying).slerp(straight, Math.min(1, v * 1.25));
    }, ease.linear);
    k.root.quaternion.copy(straight);
    k.puppet({ armL: [0.9, 0, 1], armR: [0.9, 0, 1], lean: 0, roll: 0, turn: 0, nod: 0 });
    a.play('thud', { vol: 0.8 });
    this.rig.shake(0.15);
    this.snowBurst(V(0, 0.2, 0), 18, 3);
    await this.wait(0.35);
    // and shakes the snow off
    a.play('rattle', { pitch: 1.4 });
    for (let i = 0; i < 7; i++) {
      const s = i % 2 ? 1 : -1;
      k.puppet({ armL: [1, 0, 1], armR: [1, 0, 1], lean: 0.1, roll: 0.12 * s, turn: 0.55 * s, nod: 0.1 });
      this.snowBurst(k.root.position.clone().add(V(0, 3, 0.3)), 6, 2.4);
      await this.wait(0.085);
    }
    k.puppet(null);
    k.poseSpeed = 12;
  }

  private snowBurst(at: THREE.Vector3, count: number, power: number): void {
    this.puffs.emit(at, { count, jitter: 0.8, spread: power, vel: V(0, power * 0.6, power * 0.25), colors: SNOW, size: [0.35, 0.9 + power * 0.12], life: [0.4, 1.1], gravity: -6, drag: 1.6, grow: 1.2 });
  }

  /** He stops so close that the camera gets its share of the snow. */
  private onLens(): void {
    const lens = this.html('snow-lens');
    for (let i = 0; i < 12; i++) {
      const b = snowball();
      const s = rand(90, 330);
      // (most of them near the edge: he's in the middle)
      const x = i % 2 ? rand(-60, 520) : rand(1280, 1880);
      b.style.cssText = `left:${x}px;top:${rand(-60, 860)}px;width:${s}px;height:${s}px;animation-delay:${rand(0, 0.16)}s,${rand(0.5, 1.6)}s;animation-duration:.14s,${rand(1.6, 3)}s`;
      lens.appendChild(b);
    }
    this.show.audio.play('splat', { pitch: 1.2, vol: 0.6 });
    void this.wait(5).then(() => lens.remove());
  }

  private async hello(): Promise<void> {
    const { audio: a, kurt, kurt3d: k } = this.show;
    kurt.voice = 1;
    k.setMood('happy', 3);
    k.wave(3);
    a.play('tada');
    this.bits.emit(V(0, 0.5, 0), { count: 160, jitter: 0.6, spread: 6, vel: V(0, 5, 0), colors: ['#3df5ff', '#ffffff', '#ff9f1c', '#ff4d8d'], size: [0.12, 0.3], life: [0.7, 1.6], gravity: -7, drag: 1 });
    const line = this.say(DYBDE.hej);
    line.catch(() => {});
    // front, side … back. (He makes the most of it.)
    await this.wait(3.6);
    const [r, y] = [10, 3.6];
    void this.tl.tween(7.2, (v) => {
      const an = v * Math.PI * 2;
      // (a little closer when we get to the best part)
      const d = r - 2.4 * Math.sin(v * Math.PI) ** 2;
      this.rig.pos.set(Math.sin(an) * d, y, Math.cos(an) * d);
    }, ease.inOutSine);
    await this.wait(3);
    for (let i = 0; i < 8; i++) {
      const s = i % 2 ? 1 : -1;
      k.puppet({ armL: [0.9, 0, 1], armR: [0.9, 0, 1], lean: 0.12, roll: 0.2 * s, turn: 0.18 * s, nod: 0 });
      a.play('boing', { pitch: 1.5 + (i % 2) * 0.3, vol: 0.25 });
      await this.wait(0.24);
    }
    k.puppet(null);
    await line;
    k.twirl();
    k.setMood('happy', 2.5);
    this.world.fireworks.launch({ to: V(-45, 62, -300), shape: 'smiley', size: 2.6, colors: ['#ffd23f'] });
    await this.wait(1.6);
    this.rig.orbit = 0.05;
    this.world.autoFireworks = 1.4;
    await this.say(DYBDE.rundt);
    this.world.fireworks.launch({ to: V(25, 66, -280), text: '3D', hold: 3.5, colors: ['#3ddcff', '#ff4dd2', '#ffffff'] });
  }

  // ═════════════════════════════ a balloon that has been let go of ═════════════════════════════

  private fly(how: Flight): void {
    this.flight = how;
    this.flightT = 0;
    this.was.copy(this.show.kurt3d.root.position);
  }

  /** A point in front of the camera: x, y = −1 … 1 across the picture, d = how far away. */
  private inView(x: number, y: number, d: number, out: THREE.Vector3): THREE.Vector3 {
    const c = this.world.camera;
    const t = Math.tan(THREE.MathUtils.degToRad(c.fov / 2)) * d;
    return out.set(x * t * c.aspect, y * t, -d).applyQuaternion(c.quaternion).add(c.position);
  }

  private updateFlight(dt: number): void {
    const { audio: a, kurt3d: k } = this.show;
    if (this.flight === 'none' || dt <= 0) return;
    const p = k.root.position;
    const b = this.balloon;
    this.flightT += dt;
    const t = this.flightT;
    if (this.flight === 'hang') {
      // the ball is where the bulge was
      this.inView(rand(-1, 1) * 0.004, -1.16 + rand(-1, 1) * 0.004, 5.1, p);
      k.root.quaternion.copy(this.world.camera.quaternion);
      this.was.copy(p);
      return;
    }
    if (this.flight === 'whizz') {
      // right past the camera, and out of the picture
      const u = t / 0.55;
      this.inView(lerp(0, 1.9, u ** 2), lerp(-1.16, 1.3, u ** 1.7), Math.max(3.2, 5.1 - 2.6 * u), p);
    } else if (this.flight === 'far') {
      // loop after loop over the town, inside the old picture
      b.air = Math.max(0.42, b.air - dt * 0.042);
      const near = smooth(0, 2.2, t);
      const w = lerp(0.8, 0.27, smooth(1.5, 4, t));
      const x = w * Math.sin(t * 0.83 + 0.6) + 0.13 * Math.sin(t * 5.1) - 0.04;
      const y = 0.2 + 0.26 * Math.sin(t * 1.21) + 0.2 * Math.cos(t * 5.1);
      this.inView(x, y, lerp(16, 42 + 14 * Math.sin(t * 0.6), near), p);
    } else if (this.flight === 'land' && this.path) {
      this.path.getPoint(clamp(t / 2.5), p);
    }
    // head first, spinning
    const v = p.clone().sub(this.was).divideScalar(dt);
    this.was.copy(p);
    const speed = v.length();
    if (speed > 0.5) {
      const q = new THREE.Quaternion().setFromUnitVectors(UP, v.divideScalar(speed));
      if (this.flight === 'slide') q.setFromAxisAngle(V(1, 0, 0), Math.PI / 2 - 0.12);
      else q.multiply(new THREE.Quaternion().setFromAxisAngle(UP, t * 7));
      k.root.quaternion.slerp(q, 1 - Math.exp(-dt * (this.flight === 'slide' ? 16 : 11)));
    }
    k.thrust = this.flight === 'slide' ? 0.5 : 2.4;

    // ── what comes out of him ──
    const far = p.distanceTo(this.world.camera.position);
    const tail = p.clone();
    if (this.flight === 'slide') {
      // two waves of snow, one on each side
      this.wave += dt * (8 + speed * 2.2);
      for (; this.wave > 1; this.wave--) {
        const side = Math.random() < 0.5 ? -1 : 1;
        this.puffs.emit(V(p.x + side * 1.3, 0.3, p.z + rand(1.5, 3.6)), { count: 1, jitter: 0.3, spread: 1.6, vel: V(side * (2.5 + speed * 0.16), 2.4 + speed * 0.13, speed * 0.3), colors: SNOW, size: [0.5, 1.5], life: [0.45, 1], gravity: -9, drag: 1.2, grow: 1.3 });
      }
      return;
    }
    this.bits.emit(tail, { count: 5, jitter: 0.2, spread: 2 + far * 0.05, vel: V(), colors: ['#3df5ff', '#ffffff', '#ff9f1c'], size: [0.1 + far * 0.006, 0.18 + far * 0.011], life: [0.5, 1.5], gravity: -1, drag: 1.5 });
    if (Math.random() < dt * 30) this.puffs.emit(tail, { count: 1, jitter: 0.2, spread: 1, vel: V(), colors: ['#ffffff', '#dfe8ff'], size: [0.6 + far * 0.008, 1.1 + far * 0.012], life: [0.5, 1.1], gravity: 0.4, drag: 2, grow: 2 });
    this.prut -= dt;
    if (this.prut <= 0) {
      this.prut = rand(0.85, 1.15);
      const quiet = this.show.kurt.speaking ? 0.35 : 1;
      a.play('raspberry', { pitch: rand(0.8, 1.25) * (1.5 - b.air * 0.5), vol: clamp(16 / far, 0.28, 1) * quiet });
    }
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  update(dt: number): void {
    if (this.skin) {
      if (this.windowNow().some((v, i) => v !== this.window[i])) this.hang();
      const { kurt } = this.show;
      if (this.pumping) this.updatePumping(dt);
      this.pan.mouth = kurt.mouth;
      this.pan.speaking = kurt.speaking;
      this.pan.update(dt);
      // one photo at a time, while he talks
      if (this.time > 1.5 && Math.floor(this.time * 3) !== Math.floor((this.time - dt) * 3)) this.pan.shootNext();
      // (30 pictures a second are enough for a drawing)
      this.stale += dt;
      if (this.stale > 1 / 32) {
        this.stale = 0;
        this.paint();
      }
    }
    if (this.shardsLeft > 0) {
      this.shardsLeft -= dt;
      this.wall.update(dt, 7);
      if (this.shardsLeft <= 0) {
        this.world.content.remove(this.wall.group);
        disposeObject(this.wall.group);
      }
    }
    this.rig.update(dt);
    if (this.skin) this.bulge(dt);
    this.updateFlight(dt);
    this.balloon.update(dt);
    if (this.furrow.root.visible) this.furrow.update(dt);
    const h = this.show.stage.renderer.domElement.height;
    for (const p of [this.puffs, this.bits]) {
      p.setScale(h, this.world.camera.fov);
      p.update(dt);
    }
  }

  onPad(e: PadEvent): void {
    if (this.pumping && e.team && ['A', 'B', 'X', 'Y'].includes(e.btn)) this.pump(e.team);
  }

  next(): boolean {
    if (this.pumping) {
      // that's enough air
      this.given = 1;
      this.pan.air = Math.max(this.pan.air, 0.9);
      return true;
    }
    return this.skipLine();
  }

  exit(): void {
    this.skin?.dispose();
    this.back?.dispose();
    this.flat.dispose();
    this.balloon.dispose();
    this.label.removeFromParent();
    disposeObject(this.label);
    this.show.kurt3d.poseSpeed = 12;
    const cam = this.world.camera;
    cam.fov = 50;
    cam.updateProjectionMatrix();
  }
}
