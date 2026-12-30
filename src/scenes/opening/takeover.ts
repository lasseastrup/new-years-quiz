import '../../styles/act0.css';
import '../../styles/opening.css';
import * as THREE from 'three';
import { DYBDE } from '../../content/dybde.ts';
import { LINES } from '../../content/lines.ts';
import { CONFIG } from '../../config.ts';
import { CamRig } from '../../engine/camrig.ts';
import type { KurtPose } from '../../engine/kurt3d.ts';
import { Scene } from '../../engine/scene.ts';
import { ShatterWall } from '../../engine/shatter.ts';
import { TEAM_IDS } from '../../engine/state.ts';
import { disposeObject } from '../../engine/textures.ts';
import { clamp, ease, el, lerp, rand, type Ease } from '../../engine/util.ts';
import { Particles } from '../../games/race/fx.ts';
import { OldTown } from '../tivoli/oldtown.ts';
import { ALL_ON, Facade, LIGHT } from './facade.ts';
import { Furrow } from './furrow.ts';
import { SLIDES } from './slides.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  Kurt takes over the dull slides. The picture on one of them turns out to be
//  a window: he comes flying from the town behind it, flattens his nose against
//  the glass – and then he breaks right through the slide, and everything is in
//  full 3D from there. He lands in the snow on the square, shows himself from
//  all sides, and lets a whole arcade rise out of the ground. The town looks on.
// ─────────────────────────────────────────────────────────────────────────────

type V3 = [number, number, number];
/** The camera of the "picture" (see slides.ts), and where the picture is on the slide. */
const PIC_CAM: V3 = [0, 14, 60];
const PIC_LOOK: V3 = [0, 60, -400];
const PIC = { x: 518, y: 192, w: 806, h: 806 };
/** So far from the camera is the glass. */
const GLASS = 3;
/** From his feet to the middle of his screen, and how far it sticks out in front of him. */
const FACE_Y = 2.8;
const FACE_Z = 0.72;

/** He comes down in the snow over there, and slides across to the middle. */
const SLIDE = 0.6;
const DOWN_AT = -30;
const STOP_AT = -3.4;
/** Where the arcade comes up (its front), and how deep down it has been lying. */
const HALL_Z = -34;
const DEEP = 23;

/** Snow in the air at night. */
const SNOW = ['#7a8fd0', '#8fa4e0', '#a4b5ea'];
const UP = new THREE.Vector3(0, 1, 0);
const V = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
/** A place on the way he slides (0 = the middle, minus = back towards where he came down). */
const along = (d: number, y = 0) => V(Math.sin(SLIDE) * d, y, Math.cos(SLIDE) * d);
const pose = (o: Partial<KurtPose>): KurtPose => ({ armL: [0.35, 0, 1], armR: [0.35, 0, 1], lean: 0, roll: 0, turn: 0, nod: 0, ...o });
const outBack = ease.outBack;

const PICTURE = SLIDES.find((s) => s.picture === 'still')!.html;
const DISCLAIMER = SLIDES[SLIDES.length - 1].html;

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

export class Takeover extends Scene {
  level = 0;
  showScores = false;
  private term!: HTMLElement;
  /** 'door' = he's standing in it, and waits for them. */
  private stage: 'on' | 'door' | 'in' = 'on';
  private pressedAt = -9;
  /** Until when (the scene's own time) another "next" jumps over the whole opening. */
  private skipUntil = -9;
  // ── behind the glass ──
  private slide: HTMLElement | null = null;
  private hole!: HTMLElement;
  /** Where the middle of his screen is: across the picture (−1 … 1), so far away, and how flat he is against the glass. */
  private readonly me = { x: 0, y: 0, d: 330, flat: 0, roll: 0 };
  private inside = false;
  private knock = 0;
  private wall!: ShatterWall;
  private cracks: HTMLCanvasElement | null = null;
  private crack = 0;
  private drawn = -1;
  private letterGone = false;
  // ── out there ──
  private rig!: CamRig;
  private town!: OldTown;
  private facade!: Facade;
  private furrow!: Furrow;
  private flying = false;
  private sliding = false;
  private wave = 0;
  private rising = 0;
  private shardsLeft = 0;
  private readonly was = V();
  private readonly puffs = new Particles(700, 'soft', 0.75, 420);
  private readonly bits = new Particles(600, 'glow', 1, 80);

  enter(): void {
    const slide = el('div', 's23 g3', DISCLAIMER);
    this.root.append(slide);
    this.getReady();
    void this.run(async () => {
      await this.terminal(slide);
      await this.behindGlass();
      await this.throughIt();
      await this.landing();
      await this.hello();
      await this.arcade();
      this.stage = 'door';
    });
  }

  /** Everything that comes later is here from the start, so that nothing has to be made in the moment it's needed. */
  private getReady(): void {
    const { stage: st, kurt3d: k } = this.show;
    const w = this.world;
    st.worldPaused = false;
    w.camera.fov = 50;
    w.camera.aspect = 1;
    w.camera.updateProjectionMatrix();
    this.rig = new CamRig(w.camera, this.tl).set(PIC_CAM, PIC_LOOK);
    k.reset();
    k.root.visible = true;
    this.town = new OldTown(w);
    this.add3D(this.town.root);
    this.facade = new Facade();
    this.facade.root.position.set(0, -DEEP, HALL_Z);
    this.add3D(this.facade.root);
    this.furrow = new Furrow(DOWN_AT + 2, 0.4, '#8b96bd');
    this.furrow.root.rotation.y = SLIDE;
    this.furrow.root.visible = false;
    this.puffs.floor = 0;
    this.add3D(this.furrow.root);
    this.add3D(this.puffs.points);
    this.add3D(this.bits.points);
    // (what the slide will be broken into: a picture that shines by itself)
    const shard = new THREE.Mesh(new THREE.PlaneGeometry(0.01, 0.01), new THREE.MeshStandardMaterial({ color: '#000000', emissive: '#ffffff', emissiveMap: new THREE.CanvasTexture(document.createElement('canvas')), roughness: 0.12, metalness: 0 }));
    shard.visible = false;
    this.add3D(shard);
    w.shadows(this.furrow.root);
    void st.prepare(w.scene, w.camera);
    this.place();
  }

  // ═════════════════════════════ KURT-OS ═════════════════════════════

  private async terminal(slide: HTMLElement): Promise<void> {
    const a = this.show.audio;
    for (let k = 0; k < 3; k++) {
      a.play('glitch', { vol: 0.8 });
      slide.classList.add('tear');
      await this.wait(rand(0.25, 0.4));
      slide.classList.remove('tear');
      await this.wait(rand(0.3, 0.5));
    }
    a.play('error');
    slide.classList.add('crt-off');
    await this.wait(0.7);
    slide.remove();
    this.term = this.html('terminal');
    await this.wait(0.4);
    await this.type(`KURT-OS v26.12   (c) ${CONFIG.year} Kunstig Intelligens ApS`, '', 0.012);
    await this.wait(0.2);
    await this.type('> KEDELIGHEDS-ALARM!', 'warn big', 0.04);
    a.play('error');
    await this.wait(0.4);
    await this.type('> Scanner diasshow ...', '', 0.03);
    await this.wait(0.3);
    for (const [k, v] of [['Baggrund', 'grå'], ['Skrifttype', 'ARIAL'], ['Farver', '0'], ['Lyd', '0'], ['Eksplosioner', '0   (!!!)']]) {
      await this.type(`    ${k.padEnd(13, '.')} ${v}`, '', 0.012);
      a.play('beep', { vol: 0.3, pitch: 1.5 });
      await this.wait(0.16);
    }
    await this.wait(0.3);
    await this.type('> DIAGNOSE: Det her er så 2023.', 'warn', 0.035);
    await this.wait(0.7);
    const say = { look: 'ascii' as const };
    await this.say(LINES.takeover1, say);
    await this.say(LINES.takeover2, say);
    await this.say(LINES.takeover3, say);
    await this.say(LINES.takeover4, say);
    await this.say(LINES.takeover5, say);
    await this.say(LINES.takeover6, say);
  }

  private async type(text: string, cls: string, perChar: number): Promise<void> {
    const row = el('div', `row ${cls}`);
    this.term.appendChild(row);
    for (let k = 1; k <= text.length; k++) {
      row.textContent = text.slice(0, k);
      if (k % 2 === 0) this.show.audio.play('type', { vol: 1 });
      await this.wait(perChar);
    }
  }

  // ═════════════════════════════ behind the glass ═════════════════════════════

  private async behindGlass(): Promise<void> {
    const { audio: a, kurt, kurt3d: k, stage: st } = this.show;
    const w = this.world;
    const { me } = this;
    kurt.hide();
    kurt.setLook('none');
    a.setBehindGlass(true);

    // ── the old slide again: only the terminal has to go away in front of it ──
    const slide = (this.slide = el('div', 's23 op-slide', PICTURE));
    this.hole = el('div', 'img');
    slide.prepend(this.hole);
    this.root.prepend(slide);
    st.windowRect = { ...PIC };
    st.setMode('window');
    w.autoFireworks = 0.8;
    this.inside = true;
    a.play('poweroff', { vol: 0.35, pitch: 1.6 });
    this.term.classList.add('crt-off');
    await this.wait(0.55);
    this.term.remove();
    await this.wait(1.1);

    // ── there's somebody in the picture ──
    k.setMood('happy', 60);
    k.poseSpeed = 10;
    k.puppet(pose({ armL: [2.3, 0.3, 1], armR: [2.3, 0.3, 1] }));
    this.flying = true;
    a.play('hum', { vol: 0.25, pitch: 0.8 });
    a.play('whoosh', { vol: 0.4, pitch: 0.7, delay: 1.7 });
    let wow = false;
    await this.tl.tween(3.2, (v) => {
      // (so much nearer every second: that's how one sees something coming right at one)
      me.d = GLASS * 110 ** (1 - v);
      const u = (1 - v) ** 0.75;
      me.x = 0.62 * Math.sin(v * 8.5 + 0.4) * u;
      me.y = 0.42 * Math.cos(v * 6.2) * u + 0.1 * u;
      me.roll = -0.5 * Math.cos(v * 8.5 + 0.4) * u;
      if (v > 0.9 && !wow) {
        wow = true;
        k.setMood('wow', 60);
        k.poseSpeed = 30;
        k.puppet(pose({ armL: [1.5, 0.1, 1], armR: [1.5, 0.1, 1] }));
      }
    }, ease.linear);
    this.flying = false;

    // ── bonk ──
    a.play('slap', { pitch: 0.8 });
    a.play('thud', { pitch: 1.2, vol: 1.2 });
    a.play('squeak', { pitch: 0.55, vol: 0.7, delay: 0.05 });
    this.jolt(16);
    for (const t of TEAM_IDS) this.show.input.rumble(t, 0.6, 0.4, 180);
    const fog = el('i', 'op-fog');
    this.hole.append(fog);
    await this.tl.tween(0.07, (v) => (me.flat = v), ease.outQuad);
    await this.wait(0.75);
    for (let i = 0; i < 5; i++) a.play('squeak', { pitch: 0.95 - i * 0.11, vol: 0.45, delay: i * 0.24 });
    await this.tl.tween(1.3, (v) => {
      me.y = -1.35 * v;
      me.roll = 0.2 * v;
    }, ease.inQuad);
    await this.tl.tween(0.25, (v) => (me.y = lerp(-1.35, -3.2, v)), ease.linear);
    a.play('thud', { pitch: 0.8, vol: 0.6 });
    a.play('rattle', { pitch: 1.2, vol: 0.4, delay: 0.1 });
    await this.wait(0.8);

    // ── he has a look over the edge … and knocks ──
    Object.assign(me, { d: 4.5, flat: 0, roll: 0, x: 0.1 });
    k.setMood('normal');
    k.puppet(null);
    k.poseSpeed = 14;
    await this.tl.tween(0.6, (v) => (me.y = lerp(-3, -0.98, v)), ease.outCubic);
    for (const x of [-1, 1, 0]) {
      k.eyeLook.set(x, 0);
      await this.wait(0.32);
    }
    a.play('swoosh-up', { pitch: 1.3, vol: 0.6 });
    void this.tl.tween(0.5, (v) => {
      me.y = lerp(-0.98, -0.14, v);
      me.d = lerp(4.5, 4.1, v);
    }, outBack);
    await this.wait(0.45);
    fog.remove();
    k.poseSpeed = 26;
    const spot = V();
    for (let i = 0; i < 6; i++) {
      this.view(0.5, 0.06, i % 2 ? GLASS + 0.75 : GLASS + 0.06, spot);
      k.puppet(pose({ armR: k.reachFor(1, spot) }));
      await this.wait(i % 2 ? 0.1 : 0.13);
      if (i % 2) continue;
      a.play('lock', { pitch: 0.42, vol: 1.1 });
      a.play('thud', { pitch: 2.1, vol: 0.55 });
      this.jolt(6);
    }
    k.poseSpeed = 10;
    k.puppet(null);
    await this.wait(0.25);

    // ── "it's a window!" (and it is: one can look around the corner in it) ──
    k.setMood('happy', 60);
    const line = this.say(DYBDE.vindue);
    line.catch(() => {});
    await this.wait(1.9);
    w.fireworks.salvo(7, 0.7);
    void this.rig.to([-13, 15, 57], [6, 60, -400], 2.3, ease.inOutSine).then(() => this.rig.to(PIC_CAM, PIC_LOOK, 2.6, ease.inOutSine));
    k.puppet(pose({ armR: [1.75, -0.2, 1.15], turn: 0.35, roll: 0.06 }));
    await this.tl.tween(1.1, (v) => Object.assign(me, { x: -0.44 * v, y: lerp(-0.14, -0.3, v), d: lerp(4.1, 7.6, v) }), ease.inOutCubic);
    await line;

    // ── "I'm coming out!" ──
    k.puppet(pose({ armL: [1.2, 0.9, 1.1], armR: [1.2, 0.9, 1.1] }));
    const from = { ...me };
    await this.tl.tween(0.6, (v) => Object.assign(me, { x: lerp(from.x, 0, v), y: lerp(from.y, -0.06, v), d: lerp(from.d, 3.5, v) }), ease.inOutCubic);
    await this.say(DYBDE.ud);
    kurt.hide();
    k.puppet(null);
    k.setMood('happy', 60);
    a.play('whoosh', { pitch: 0.8, vol: 0.7 });
    this.flying = true;
    await this.tl.tween(1.5, (v) => {
      me.d = 3.5 * 60 ** v;
      me.y = lerp(-0.06, 0.16, v);
    }, ease.inOutSine);
    this.flying = false;
    a.play('sparkle', { vol: 0.8 });
    this.bits.emit(k.root.position, { count: 40, spread: 26, colors: ['#3df5ff', '#ffffff'], size: [2, 5], life: [0.4, 0.9], drag: 2 });
    await this.wait(0.55);

    // ── here he comes ──
    k.setMood('brave', 60);
    k.poseSpeed = 30;
    k.puppet(pose({ armL: [0.25, 1.5, 1.25], armR: [0.25, 1.5, 1.25], lean: 0.12 }));
    a.play('riser', { pitch: 1.2, vol: 0.9 });
    this.flying = true;
    await this.tl.tween(1.35, (v) => {
      me.d = GLASS * 70 ** (1 - v);
      me.y = 0.16 * (1 - v);
      me.roll = Math.sin(v * 12) * 0.12 * (1 - v);
    }, ease.linear);
    this.flying = false;
  }

  // ═════════════════════════════ right through it ═════════════════════════════

  private async throughIt(): Promise<void> {
    const { audio: a, input, kurt3d: k } = this.show;
    const { me } = this;
    const s = this.show.stage.scale;
    const [W, H] = [innerWidth, innerHeight];
    this.wall = new ShatterWall(W, H, [W / 2 + (PIC.x + PIC.w / 2 - 960) * s, H / 2 + (PIC.y + PIC.h / 2 - 540) * s], 190);
    this.cracks = el('canvas', 'op-cracks');
    this.cracks.width = 1920;
    this.cracks.height = 1080;
    this.slide!.append(this.cracks);
    k.setMood('wow', 60);
    k.puppet(pose({ armL: [1.45, 0.1, 1.1], armR: [1.45, 0.1, 1.1] }));
    this.world.autoFireworks = 0;
    a.play('shatter', { vol: 0.7, pitch: 1.2 });
    a.play('boom', { vol: 0.8 });
    a.play('slap');
    this.jolt(24);
    for (const t of TEAM_IDS) input.rumble(t, 1, 0.8, 300);
    void this.tl.tween(0.05, (v) => (me.flat = v), ease.linear);
    await this.tl.tween(0.26, (v) => (this.crack = 0.5 * v), ease.outCubic);

    // ── not a sound. Only a letter that can't hold on any longer ──
    await this.wait(0.55);
    for (const x of [-1, 1]) {
      k.eyeLook.set(x, 0);
      await this.wait(0.42);
    }
    k.eyeLook.set(0, -1);
    a.play('crunch', { pitch: 1.4, vol: 0.8 });
    await this.tl.tween(0.3, (v) => (this.crack = lerp(0.5, 0.78, v)), ease.outCubic);
    await this.wait(0.35);
    const letter = this.slide!.querySelector<HTMLElement>('.glitchy');
    a.play('slide', { vol: 0.5, pitch: 1.2 });
    await this.tl.tween(0.75, (v) => {
      if (letter) letter.style.transform = `translateY(${1150 * v}px) rotate(${v * 70}deg)`;
      k.eyeLook.y = lerp(-1, 1, v);
    }, ease.inQuad);
    this.letterGone = true;
    a.play('plop', { vol: 0.8 });
    await this.wait(0.45);
    k.eyeLook.set(0, 0);
    await this.say(DYBDE.ups, { bubble: false });
    await this.wait(0.3);
    this.burst();

    // ── and there's the whole world ──
    const world = this.world;
    const cam = world.camera;
    void this.tl.tween(3.4, (v) => {
      cam.fov = lerp(this.wide, 50, v);
      cam.updateProjectionMatrix();
    }, ease.inOutSine);
    void this.rig.to([0, 19, 66], [0, 52, -400], 3.6, ease.inOutSine);
    this.rig.sway = 0.35;
    // (he comes out like a cork, and he's gone over our heads)
    const out = [0.02, 0.35, 0.75, 1].map((q) => this.view(q * 0.9, lerp(-0.9, 2.6, q), lerp(3, -3.2, q), V()));
    k.puppet(pose({ armL: [0.4, 2.9, 1.1], armR: [0.4, 2.9, 1.1] }));
    a.play('whoosh', { pitch: 0.8 });
    await this.fly(out, 0.5, ease.linear);
    a.setMusic('synthwave', 0.05);
    a.setIntensity(0.9, 0.5);
    world.fireworks.salvo(12);
    world.autoFireworks = 1.2;
    await this.wait(1.5);
  }

  /** How wide the camera has to see for the world to be where it was in the picture. */
  private get wide(): number {
    return THREE.MathUtils.radToDeg(2 * Math.atan((Math.tan(THREE.MathUtils.degToRad(25)) * innerHeight) / (PIC.h * this.show.stage.scale)));
  }

  /** The slide as it looks right now, for the glass it breaks into. */
  private snapshot(): THREE.CanvasTexture {
    const st = this.show.stage;
    const [W, H, s] = [innerWidth, innerHeight, st.scale];
    const c = document.createElement('canvas');
    c.width = W;
    c.height = H;
    const g = c.getContext('2d')!;
    g.fillStyle = '#000';
    g.fillRect(0, 0, W, H);
    g.translate((W - 1920 * s) / 2, (H - 1080 * s) / 2);
    g.scale(s, s);
    g.fillStyle = '#212121';
    g.fillRect(0, 0, 1920, 1080);
    // (the picture is only there right after it has been drawn)
    st.render();
    const gl = st.renderer.domElement;
    const k = gl.width / W;
    const at = [(W - 1920 * s) / 2 + PIC.x * s, (H - 1080 * s) / 2 + PIC.y * s];
    g.drawImage(gl, at[0] * k, at[1] * k, PIC.w * s * k, PIC.h * s * k, PIC.x, PIC.y, PIC.w, PIC.h);
    // the texts, where the browser had put them (see act0.css)
    const ARIAL = 'Arial, "Liberation Sans", Helvetica, sans-serif';
    g.fillStyle = '#fff';
    g.textBaseline = 'alphabetic';
    g.font = `106px ${ARIAL}`;
    const [before, gone, after] = ['Hvor jeg igen har lavet ', 'A', 'LT med AI'];
    let x = 960 - g.measureText(before + gone + after).width / 2;
    for (const t of [before, gone, after]) {
      if (t !== gone || !this.letterGone) g.fillText(t, x, 134);
      x += g.measureText(t).width;
    }
    const lines = (text: string, size: number, color: string, x0: number, y0: number, w: number, high: number, center: boolean) => {
      g.font = `${size}px ${ARIAL}`;
      g.fillStyle = color;
      g.textAlign = center ? 'center' : 'left';
      let row = '';
      let y = y0;
      const put = () => {
        g.fillText(row, center ? x0 + w / 2 : x0, y);
        y += high;
      };
      for (const word of text.split(' ')) {
        const more = row ? `${row} ${word}` : word;
        if (g.measureText(more).width > w) {
          put();
          row = word;
        } else row = more;
      }
      put();
    };
    const text = (sel: string) => this.slide!.querySelector(sel)?.textContent?.trim() ?? '';
    lines(text('.caption'), 60, '#fff', 92, 490, 400, 67.2, true);
    lines(text('.prompt'), 21, '#ddd', 1350, 780, 420, 26.25, false);
    this.wall.drawCracks(g, this.crack, 960 - W / 2 / s, 540 - H / 2 / s, 1 / s);
    const tex = new THREE.CanvasTexture(c);
    tex.colorSpace = THREE.SRGBColorSpace;
    return tex;
  }

  private burst(): void {
    const { audio: a, input, stage: st, kurt3d: k, kurt } = this.show;
    const cam = this.world.camera;
    const tex = this.snapshot();
    kurt.hide();
    a.setBehindGlass(false);
    st.setMode('world');
    document.body.dataset.level = '3';
    this.slide?.remove();
    this.slide = this.cracks = null;
    cam.fov = this.wide;
    cam.aspect = innerWidth / innerHeight;
    cam.updateProjectionMatrix();
    const h = 2 * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)) * GLASS;
    this.wall.build(tex, h * cam.aspect, h, 0.03, 1.9);
    this.wall.group.position.copy(cam.position).add(V(0, 0, -GLASS).applyQuaternion(cam.quaternion));
    this.wall.group.quaternion.copy(cam.quaternion);
    this.add3D(this.wall.group);
    this.shardsLeft = 5;
    const flash = this.html('op-flash');
    flash.style.setProperty('--k', String(0.9 * CONFIG.look.flash + 0.1));
    void this.wait(1.3).then(() => flash.remove());
    a.play('shatter', { vol: 1.3 });
    a.play('boom', { vol: 1.1 });
    a.play('pop', { pitch: 0.5, vol: 1.2 });
    for (const t of TEAM_IDS) input.rumble(t, 1, 1, 700);
    this.rig.shake(0.35);
    this.inside = false;
    k.root.scale.setScalar(1);
    k.setMood('happy', 60);
  }

  // ═════════════════════════════ down into the snow ═════════════════════════════

  /** Head first along these points. */
  private async fly(points: THREE.Vector3[], secs: number, e: Ease): Promise<void> {
    const k = this.show.kurt3d.root;
    const path = new THREE.CatmullRomCurve3(points);
    const q0 = k.quaternion.clone();
    const q = new THREE.Quaternion();
    const roll = new THREE.Quaternion();
    this.flying = true;
    await this.tl.tween(secs, (v) => {
      path.getPointAt(v, k.position);
      q.setFromUnitVectors(UP, path.getTangentAt(Math.min(0.999, v))).multiply(roll.setFromAxisAngle(UP, v * secs * 2.6));
      k.quaternion.copy(q0).slerp(q, Math.min(1, v * secs * 5));
    }, e);
    this.flying = false;
  }

  private async landing(): Promise<void> {
    const { audio: a, kurt3d: k, input } = this.show;
    // ── over our heads, a round over the town … ──
    a.play('whoosh', { pitch: 0.9, vol: 1 });
    a.play('whoosh', { pitch: 0.7, vol: 0.5, delay: 1.8 });
    k.root.quaternion.setFromUnitVectors(UP, V(0, 0, -1));
    const round = this.fly([V(7, 30, 86), V(3, 24, 52), V(-20, 28, 8), V(-40, 44, -52), V(-14, 66, -112), V(24, 62, -122), V(38, 34, -92), V(6, 15, -62), along(DOWN_AT, 0.9)], 4.8, ease.inOutSine);
    await this.wait(2.5);
    this.rig.sway = 0.1;
    void this.rig.path([[11, 7, 33], [2, 1.55, 6.6]], [0, 1.4, -10], 2.5, ease.inOutCubic);
    a.play('swoosh-up', { pitch: 0.5, vol: 1.1, delay: 1.1 });
    await round;

    // ── … and face first through the snow ──
    const flat = new THREE.Quaternion().setFromAxisAngle(UP, SLIDE).multiply(new THREE.Quaternion().setFromAxisAngle(V(1, 0, 0), Math.PI / 2 - 0.12));
    this.furrow.root.visible = true;
    this.sliding = true;
    k.setMood('wow', 60);
    a.play('thud', { pitch: 0.7, vol: 1.4 });
    a.play('splat', { pitch: 0.6 });
    a.play('rattle', { pitch: 0.7, vol: 0.7, delay: 0.1 });
    for (const t of TEAM_IDS) input.rumble(t, 0.9, 0.5, 1500);
    this.rig.shake(0.5);
    this.puffs.emit(along(DOWN_AT, 0.5), { count: 34, jitter: 1.5, spread: 7, vel: V(0, 4, 3), colors: SNOW, size: [1.2, 2.8], life: [0.6, 1.4], gravity: -5, drag: 1.4, grow: 1.5 });
    await this.tl.tween(1.7, (v) => {
      const d = lerp(DOWN_AT, STOP_AT, v);
      k.root.position.copy(along(d, 0.62 + Math.abs(Math.sin(v * 9)) * 1.1 * (1 - v) ** 2));
      k.root.quaternion.slerp(flat, 0.25);
      this.furrow.to = d + 3.4;
    }, ease.outCubic);
    this.sliding = false;
    k.root.quaternion.copy(flat);
    k.thrust = 0;
    a.play('thud', { pitch: 1.1, vol: 0.7 });
    this.rig.shake(0.2);
    this.snowBurst(along(0.7, 0.6), 26, 3);
    this.onLens();
    a.play('raspberry', { pitch: 2.1, vol: 0.35, delay: 0.55 });
    await this.rig.to([0, 3.6, 10], [0, 1.7, -0.8], 1.2);
    // his arms feel their way about
    k.poseSpeed = 14;
    for (const [l, r] of [[2.4, 0.5], [0.5, 2.4], [2.2, 2.2]]) {
      k.puppet(pose({ armL: [l, -0.4, 1.1], armR: [r, -0.4, 1.1] }));
      a.play('squeak', { pitch: 0.7 + l * 0.1, vol: 0.4 });
      await this.wait(0.3);
    }
    await this.wait(0.15);

    // ── plop ──
    a.play('plop', { vol: 1.3 });
    a.play('boing', { delay: 0.05 });
    this.snowBurst(V(0, 0.8, 0), 44, 5);
    const straight = new THREE.Quaternion();
    const p0 = k.root.position.clone();
    k.thrust = 1;
    void this.rig.to([0, 3.6, 10], [0, 2.5, 0], 0.7);
    await this.tl.tween(0.75, (v) => {
      k.root.position.lerpVectors(p0, V(), v);
      k.root.position.y = lerp(p0.y, 0, v) + Math.sin(v * Math.PI) * 2.6;
      k.root.quaternion.copy(flat).slerp(straight, Math.min(1, v * 1.25));
    }, ease.linear);
    k.root.quaternion.copy(straight);
    k.puppet(pose({ armL: [0.9, 0, 1], armR: [0.9, 0, 1] }));
    a.play('thud', { vol: 0.8 });
    this.rig.shake(0.15);
    this.snowBurst(V(0, 0.2, 0), 18, 3);
    await this.wait(0.35);
    // and shakes the snow off
    a.play('rattle', { pitch: 1.4 });
    for (let i = 0; i < 7; i++) {
      const s = i % 2 ? 1 : -1;
      k.puppet(pose({ armL: [1, 0, 1], armR: [1, 0, 1], lean: 0.1, roll: 0.12 * s, turn: 0.55 * s, nod: 0.1 }));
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
    const { audio: a, kurt3d: k } = this.show;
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
      k.puppet(pose({ armL: [0.9, 0, 1], armR: [0.9, 0, 1], lean: 0.12, roll: 0.2 * s, turn: 0.18 * s }));
      a.play('boing', { pitch: 1.5 + (i % 2) * 0.3, vol: 0.25 });
      await this.wait(0.24);
    }
    k.puppet(null);
    await line;
    k.twirl();
    k.setMood('happy', 2.5);
    await this.wait(1);
    this.rig.orbit = 0.05;
    this.world.fireworks.launch({ to: V(25, 66, -280), text: '3D', hold: 4, colors: ['#3ddcff', '#ff4dd2', '#ffffff'] });
    await this.say(DYBDE.rundt);
    this.rig.orbit = 0;
  }

  // ═════════════════════════════ the arcade ═════════════════════════════

  private async arcade(): Promise<void> {
    const { audio: a, kurt, kurt3d: k, input } = this.show;
    // ── brrr ──
    void this.rig.to([1.5, 3.9, 9], [-1.5, 3.1, -8], 1.6);
    k.setMood('sad', 60);
    const line = this.say(DYBDE.hal1);
    line.catch(() => {});
    a.play('rattle', { pitch: 1.7, vol: 0.5 });
    for (let i = 0; i < 12; i++) {
      const s = i % 2 ? 1 : -1;
      k.puppet(pose({ armL: [-0.3, 0.9, 0.95], armR: [-0.3, 0.9, 0.95], lean: 0.12, roll: 0.045 * s, turn: 0.05 * s }));
      await this.wait(0.07);
    }
    await line;
    kurt.hide();
    k.puppet(null);

    // ── he goes aside, and snaps his fingers ──
    const p0 = k.root.position.clone();
    a.play('whoosh', { pitch: 1.3, vol: 0.5 });
    void this.rig.to([2, 4.4, 9], [0, 6.4, HALL_Z], 1.5);
    await this.tl.tween(1, (v) => {
      k.root.position.lerpVectors(p0, V(-6.6, 0.3, -7), v);
      k.root.position.y += Math.sin(v * Math.PI) * 1.2;
      k.root.rotation.y = 0.55 * v;
    }, ease.inOutCubic);
    k.setMood('happy', 60);
    k.poseSpeed = 18;
    k.puppet(pose({ armR: [2.75, 0.15, 1.1], roll: -0.08 }));
    await this.wait(0.4);
    a.play('click', { vol: 1.6 });
    a.play('sparkle', { vol: 1 });
    this.bits.emit(k.handR.getWorldPosition(V()), { count: 60, spread: 4, colors: ['#ffe08a', '#ffffff', '#ff5fae'], size: [0.12, 0.35], life: [0.4, 1], drag: 1.5 });
    k.puppet(pose({ armR: [2.4, 0.4, 1] }));
    await this.wait(0.7);

    // ── the ground shakes, and out of the snow comes … ──
    this.rising = 1;
    for (let i = 0; i < 5; i++) a.play('giant', { pitch: 0.8 + i * 0.05, vol: 0.5, delay: i * 0.62 });
    a.play('riser', { pitch: 0.6, vol: 0.5, delay: 1 });
    for (const t of TEAM_IDS) input.rumble(t, 0.5, 0.3, 3200);
    k.puppet(pose({ armL: [2.2, 0.2, 1.1], armR: [2.2, 0.2, 1.1], turn: 2.4 }));
    const g = this.facade.root;
    await this.tl.tween(3.6, (v) => {
      g.position.y = -DEEP * (1 - v);
      this.rising = 1 - v * 0.6;
    }, (t) => 1 - (1 - t) ** 2.2 * (1 + 0.6 * t));
    this.rising = 0;
    a.play('thud', { pitch: 0.6, vol: 1.3 });
    this.rig.shake(0.35);
    for (let i = 0; i < 40; i++) this.puffs.emit(V(rand(-20, 20), 0.6, HALL_Z + rand(0.5, 3)), { count: 1, spread: 3.4, vel: V(0, 2.2, 3), colors: SNOW, size: [1.6, 3.6], life: [0.8, 1.9], gravity: -3, drag: 1.4, grow: 1.6 });
    await this.wait(0.7);

    // ── lights! ──
    a.play('poweron');
    this.facade.lightUp();
    for (let i = 0; i < 9; i++) a.play('coin', { pitch: 0.7 + i * 0.07, vol: 0.35, delay: 0.6 + i * 0.1 });
    k.puppet(null);
    void this.rig.to([0, 4.6, 1], [0, 7.4, HALL_Z], 3.4, ease.inOutSine);
    // (he keeps up with us, so he's still in the picture when we get there)
    const near = k.root.position.clone();
    void this.tl.tween(2.8, (v) => k.root.position.lerpVectors(near, V(-7.8, 0.3, -12), v), ease.inOutSine, 0.2);
    await this.wait(ALL_ON - 0.5);
    a.play('fanfare', { vol: 0.8 });
    this.world.fireworks.salvo(9, 0.9);
    this.town.celebrate();
    this.facade.openDoors();
    k.root.rotation.y = 0.55;
    await this.say(DYBDE.hal2);

    // ── he's on the red carpet, and waves ──
    a.play('whoosh', { pitch: 1.1, vol: 0.6 });
    void this.rig.to([0, 3.4, HALL_Z + 21], [0, 4.6, HALL_Z], 2.4, ease.inOutSine);
    const from = k.root.position.clone();
    await this.tl.tween(1.5, (v) => {
      k.root.position.lerpVectors(from, V(0, 0.1, HALL_Z + 9), v);
      k.root.position.y += Math.sin(v * Math.PI) * 1.6;
      k.root.rotation.y = 0.55 + Math.sin(v * Math.PI) * 1.9 - 0.55 * v;
    }, ease.inOutCubic);
    k.wave(600);
  }

  /** In through the door, into the light. */
  private async goIn(): Promise<void> {
    const { audio: a, kurt3d: k, stage: st } = this.show;
    this.stage = 'in';
    k.wave(0);
    a.play('swoosh-up', { pitch: 0.8 });
    const from = k.root.position.clone();
    void this.tl.tween(0.9, (v) => {
      k.root.position.lerpVectors(from, V(0, 0.2, HALL_Z - 9), v);
      k.root.rotation.y = Math.PI * Math.min(1, v * 2.5);
    }, ease.inQuad);
    this.root.classList.add('wide');
    const light = this.html('op-light');
    light.style.background = LIGHT;
    void this.rig.path([[0, 3.6, HALL_Z + 9], [0, 3.5, HALL_Z - 1.5]], [0, 3.5, HALL_Z - 12], 2.1, ease.inQuad);
    void this.tl.tween(1.9, (v) => (this.facade.glare = v), ease.inQuad);
    await this.wait(1.2);
    void this.tl.tween(0.85, (v) => (light.style.opacity = String(v)), ease.inQuad);
    st.bars(1, LIGHT, 0.85);
    await this.wait(0.9);
    this.show.next();
  }

  // ═════════════════════════════ every frame ═════════════════════════════

  /** A place in front of the camera: x, y = −1 … 1 across the picture, d = how far away. */
  private view(x: number, y: number, d: number, out: THREE.Vector3): THREE.Vector3 {
    const c = this.world.camera;
    const t = Math.tan(THREE.MathUtils.degToRad(25)) * d;
    return out.set(x * t, y * t, -d).applyQuaternion(c.quaternion).add(c.position);
  }

  /** While he's in the picture he hangs in front of its camera. */
  private place(): void {
    const { me } = this;
    const k = this.show.kurt3d.root;
    k.scale.set(1 + 0.18 * me.flat, 1 + 0.08 * me.flat, 1 - 0.76 * me.flat);
    k.quaternion.copy(this.world.camera.quaternion).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), me.roll));
    this.view(me.x, me.y, me.d + FACE_Z * k.scale.z, k.position);
    k.position.sub(V(0, FACE_Y * k.scale.y, 0).applyQuaternion(k.quaternion));
  }

  /** Somebody has hit the glass: the picture hops in its frame. */
  private jolt(px: number): void {
    this.knock = px;
  }

  update(dt: number): void {
    this.rig.update(dt);
    if (this.inside) {
      this.place();
      const { stage: st } = this.show;
      this.knock *= Math.exp(-dt * 11);
      const [x, y] = [Math.sin(this.time * 31) * this.knock * 0.4, Math.cos(this.time * 37) * this.knock];
      st.windowRect.x = PIC.x + x;
      st.windowRect.y = PIC.y + y;
      this.hole.style.translate = `${x}px ${y}px`;
      if (this.cracks && this.crack !== this.drawn) {
        this.drawn = this.crack;
        const s = st.scale;
        const g = this.cracks.getContext('2d')!;
        g.clearRect(0, 0, 1920, 1080);
        this.wall.drawCracks(g, this.crack, 960 - innerWidth / 2 / s, 540 - innerHeight / 2 / s, 1 / s);
      }
    }
    if (this.shardsLeft > 0) {
      this.shardsLeft -= dt;
      this.wall.update(dt, 4.5);
      if (this.shardsLeft <= 0) {
        this.world.content.remove(this.wall.group);
        disposeObject(this.wall.group);
      }
    }
    if (dt > 0) this.trail(dt);
    if (this.rising > 0) this.shed(dt);
    this.facade.update(dt);
    const b = this.show.audio.beats();
    // (everybody's eyes are on him)
    this.town.update(dt, b === null ? 0 : (1 - (((b % 1) + 1) % 1)) ** 3, true, this.show.kurt3d.root.position);
    if (this.furrow.root.visible) this.furrow.update(dt);
    const h = this.show.stage.renderer.domElement.height;
    for (const p of [this.puffs, this.bits]) {
      p.setScale(h, this.world.camera.fov);
      p.update(dt);
    }
  }

  /** What he leaves behind him: sparks in the air, and two waves of snow on the ground. */
  private trail(dt: number): void {
    const p = this.show.kurt3d.root.position;
    const speed = p.distanceTo(this.was) / dt;
    this.was.copy(p);
    if (this.flying) {
      const far = p.distanceTo(this.world.camera.position);
      this.bits.emit(p, { count: 5, jitter: 0.2, spread: 2 + far * 0.05, vel: V(), colors: ['#3df5ff', '#ffffff', '#ff9f1c'], size: [0.1 + far * 0.006, 0.18 + far * 0.011], life: [0.5, 1.5], gravity: -1, drag: 1.5 });
    }
    if (!this.sliding) return;
    this.wave += dt * (8 + speed * 2.2);
    const [s, c] = [Math.sin(SLIDE), Math.cos(SLIDE)];
    for (; this.wave > 1; this.wave--) {
      const side = Math.random() < 0.5 ? -1 : 1;
      const ahead = rand(1.5, 3.6);
      const push = side * (2.5 + speed * 0.16);
      this.puffs.emit(V(p.x + side * 1.3 * c + ahead * s, 0.3, p.z - side * 1.3 * s + ahead * c), { count: 1, jitter: 0.3, spread: 1.6, vel: V(push * c + speed * 0.3 * s, 2.4 + speed * 0.13, -push * s + speed * 0.3 * c), colors: SNOW, size: [0.5, 1.5], life: [0.45, 1], gravity: -9, drag: 1.2, grow: 1.3 });
    }
  }

  /** The arcade on its way up: the ground shakes, and the snow slides off the roof. */
  private shed(dt: number): void {
    this.rig.shake(0.16 * this.rising);
    this.wave += dt * 90 * this.rising;
    const top = this.facade.root.position.y;
    for (; this.wave > 1; this.wave--) {
      if (Math.random() < 0.5) {
        this.puffs.emit(V(rand(-20, 20), 0.4, HALL_Z + rand(0.4, 2.5)), { count: 1, spread: 2, vel: V(0, 2.6, 2.4), colors: SNOW, size: [1.2, 3], life: [0.6, 1.5], gravity: -4, drag: 1.2, grow: 1.5 });
      } else {
        const x = rand(-18, 18);
        const y = top + (Math.abs(x) < 13 ? 17 : 13.5);
        if (y > 0.5) this.puffs.emit(V(x, y, HALL_Z - 0.5), { count: 1, jitter: 0.4, spread: 0.7, vel: V(0, 0.4, 2), colors: SNOW, size: [0.5, 1.6], life: [0.8, 1.6], gravity: -9, drag: 0.6, grow: 1.4 });
      }
    }
  }

  next(): boolean {
    if (this.stage === 'in') return false;
    if (this.stage === 'door') {
      void this.goIn();
      return true;
    }
    // (three times, and not two: it begins as a slide that doesn't do what it's told, and nobody should miss
    // the evening's first surprise because they pressed once more to see whether it had heard them)
    if (this.time < this.skipUntil) return false;
    if (this.time - this.pressedAt < 0.7) {
      this.skipUntil = this.time + 2;
      this.show.hud.toast('Tryk igen for at springe hele åbningen over', 2000);
    }
    this.pressedAt = this.time;
    // skip what he's saying, or hurry what he's doing along
    if (this.show.kurt.speaking) this.show.kurt.skip();
    else this.tl.update(2);
    return true;
  }

  exit(): void {
    const { audio, kurt3d } = this.show;
    audio.setBehindGlass(false);
    kurt3d.poseSpeed = 12;
    this.town?.dispose();
    const cam = this.world.camera;
    cam.fov = 50;
    cam.updateProjectionMatrix();
  }
}
