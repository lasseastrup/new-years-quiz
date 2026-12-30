import * as THREE from 'three';
import { KURVE } from '../../content/spil/kurve.ts';
import { clamp, ease, lerp, pick, rand } from '../../engine/util.ts';
import { BOX } from '../tivoli/boxes.ts';
import type { Cube } from './homes.ts';
import { PaperBat } from './paperbat.ts';
import { Stage3D, V } from './stage3d.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A slide from 2023 flutters in from the dark, sits down on a box and drinks
//  its colour. Kurt chases it off. It was the only one, he says. (Behind him
//  the lights go out in the whole town, and there's somebody at every window.)
// ─────────────────────────────────────────────────────────────────────────────

/** From here you can see the houses behind Kurt. */
const LOOK_BACK = V(7.4, 5, 14.4);
const LOOK_AT = V(33, 2.4, -34);
const LOOK_FOV = 34;
/** How far the box comes out to see who it is. */
const CURIOUS = 0.65;

/** One of the others: how much its eyes are open, how much it wants to open them, and how long before it blinks. */
interface Eyes {
  at: THREE.Vector3;
  turn: THREE.Quaternion;
  w: number;
  open: number;
  want: number;
  blink: number;
}

const M = new THREE.Matrix4();
const S = new THREE.Vector3();

export class Nibble extends Stage3D {
  private bat = new PaperBat();
  private cube!: Cube;
  private was = new THREE.Color();
  private eyes: Eyes[] = [];
  private stare: THREE.InstancedMesh | null = null;
  private shooing = 0;
  private flapT = 0;
  private drank = 0;

  protected async script(): Promise<void> {
    const a = this.show.audio;
    const kurt = this.show.kurt3d;
    const cubes = this.home.cubes();
    // one that still has its colour, as high up as possible
    const free = cubes.filter((c) => !c.used && c.col > 0 && c.col < 4).sort((p, q) => p.row - q.row);
    this.cube = pick(free.length ? free.filter((c) => c.row === free[0].row) : cubes.filter((c) => c.row === 0));
    const c = this.cube;
    this.was.set(c.color);
    const at = c.home.clone();
    /** Straight out from the board, where the box hangs. */
    const out = V(Math.sin(c.yaw), 0, Math.cos(c.yaw));
    const bat = this.bat;
    this.set.add(bat.root);
    this.others();
    bat.root.position.set(-60, 30, -90);
    bat.update(0);
    this.ready();
    this.home.meter(false);
    a.setIntensity(0.12, 1.2);
    a.duck(false);

    // ── it comes flying ──
    const top = at.clone().addScaledVector(out, CURIOUS + 1.0).add(V(0, BOX.h / 2 + 1.0, 0));
    const path = new THREE.CatmullRomCurve3([
      V(-64, 34, -78), V(-30, 26, -40), V(4, 19, -14), V(16, 13.5, 5), V(7, 8.5, 15), V(-3.5, 9.6, 12.5), V(at.x - 1.5, at.y + 4.2, 6), top,
    ]);
    const o = V();
    const dir = V();
    void this.wait(2.35).then(() => this.sound('whoosh', { pitch: 1.2, vol: 1.1 }));
    void this.cam(V(at.x * 0.45 + 1, 8.6, 16), at.clone().add(V(0, 0.4, 0)), 4.2, ease.inOutSine);
    kurt.eyeLook.set(-0.6, 0.4);
    await this.tl.tween(4, (k) => {
      path.getPointAt(clamp(k), o);
      path.getTangentAt(clamp(k), dir);
      bat.root.position.copy(o);
      const sit = clamp((k - 0.86) / 0.14);
      const bank = clamp(dir.x * 0.9, -0.8, 0.8);
      bat.aim(dir, bank, 1 - ease.inOutSine(sit), out);
      // the box leans out to see who it is
      if (sit > 0) {
        this.home.hold(c, true);
        c.mesh.position.copy(at).addScaledVector(out, CURIOUS * ease.outCubic(sit));
        c.mesh.rotation.set(0, c.yaw, 0);
        c.mesh.scale.setScalar(1);
      }
      bat.span = lerp(1, 0.16, sit);
      bat.beat = lerp(13, 6, sit);
    }, ease.linear);
    this.sound('plop', { pitch: 0.7, vol: 0.8 });
    void this.tl.tween(0.5, (k) => (c.mesh.position.y = at.y - Math.sin(k * Math.PI * 2) * 0.16 * (1 - k)), ease.linear);

    // ── is anybody looking? ──
    for (const g of [-1, 1, 0]) {
      await this.tl.tween(0.14, (k) => (bat.gaze = lerp(bat.gaze, g, k)));
      await this.wait(0.3);
    }
    bat.look('–');
    await this.wait(0.12);
    bat.look('•');
    await this.wait(0.25);

    // ── it drinks ──
    this.sound('paper', { pitch: 0.8 });
    await this.tl.tween(0.45, (k) => (bat.bend = k * 3.05), ease.outBack);
    bat.look('^');
    for (let i = 0; i < 4; i++) {
      this.sound('gnaw', { pitch: 0.6 + i * 0.07, vol: 0.9 });
      this.sound('plop', { pitch: 1.6 - i * 0.18, delay: 0.16, vol: 0.6 });
      await this.tl.tween(0.36, (k) => {
        bat.gulp = 1 - k;
        this.drank = (i + k) / 4;
        c.box.drained = this.drank;
        bat.tint(this.was, this.drank);
        c.mesh.scale.setScalar(1 - Math.sin(k * Math.PI) * 0.05 - this.drank * 0.06);
      }, ease.linear);
    }
    bat.gulp = -1;

    // ── Kurt sees it ──
    kurt.setMood('wow', 4);
    kurt.bounce();
    const near = V(at.x + 4.3, Math.max(1.4, at.y - 2.6), 3.4);
    const from = kurt.root.position.clone();
    const turn = kurt.root.rotation.y;
    void this.say(KURVE.nib1, { bubble: false }).catch(() => {});
    await this.wait(1.0);
    await this.tl.tween(0.4, (k) => (bat.bend = 3.05 * (1 - k)), ease.outBack);
    bat.look('•');
    await this.tl.tween(0.2, (k) => (bat.gaze = k));
    await this.until(() => !this.show.kurt.speaking, 5);

    // ── "Ksch! Væk!" ──
    void this.cam(V(at.x * 0.6 + 2, 8.4, 17), at.clone().add(V(1.8, 0, 0)), 0.9);
    const line = this.say(KURVE.nib2, { bubble: false });
    line.catch(() => {});
    this.shooing = 1;
    this.sound('whoosh', { pitch: 1.4 });
    await this.tl.tween(0.55, (k) => {
      kurt.root.position.lerpVectors(from, near, k);
      kurt.root.position.y += Math.sin(k * Math.PI) * 1.4;
      kurt.root.rotation.y = lerp(turn, -1.25, k);
    }, ease.outCubic);
    bat.look('O');
    this.sound('squeak', { pitch: 1.4 });
    this.sound('paper', { pitch: 1.4 });
    // it drops what it has drunk
    this.spill(c);
    const away = new THREE.CatmullRomCurve3([bat.root.position.clone(), top.clone().add(V(1.5, 1.6, 2.2)), near.clone().add(V(-0.6, 4.4, 0.8)), V(at.x + 9, 14.5, 5), V(-6, 22, -14), V(-38, 28, -52), V(-70, 20, -95)]);
    void this.tl.tween(3.4, (k) => {
      away.getPointAt(k, o);
      away.getTangentAt(k, dir);
      bat.root.position.copy(o);
      bat.aim(dir, Math.sin(k * 30) * 0.3 * (1 - k), clamp(k * 6), V(0, 0, 1));
      bat.span = clamp(0.2 + k * 8);
      bat.beat = 19;
    }, ease.inOutSine);
    await this.wait(1.25);
    this.shooing = 0;

    // ── "Dem er der ikke flere af" ──
    await this.wait(0.9);
    void this.cam(LOOK_BACK, LOOK_AT, 1.3, ease.inOutCubic, LOOK_FOV);
    void this.tl.tween(1.2, (k) => {
      kurt.root.position.lerpVectors(near, from, k);
      kurt.root.rotation.y = lerp(-1.25, -0.42, k);
    }, ease.inOutCubic);
    kurt.eyeLook.set(0, 0);
    await this.wait(1.15);
    // behind him the lights go out, and then there's somebody at the windows: one, two … all of them
    const { fair } = this.home;
    this.sound('poweroff', { pitch: 1.2, vol: 0.45 });
    this.dusk(0.72, 0.5);
    void this.tl.tween(0.35, (k) => (fair.lights = fair.strings = lerp(1, 0.03, k)));
    for (const [i, e] of this.eyes.entries()) {
      void this.wait(0.45 + 1.9 * (1 - Math.exp(-i * 0.09))).then(() => {
        e.want = 1;
        if (i < 5 || i % 9 === 0) this.sound('tick', { pitch: 0.5, vol: 0.4 });
      });
    }
    await line;
    await this.wait(0.7);
    // he turns round – and there's nothing
    for (const e of this.eyes) e.want = 0;
    void this.wait(0.12).then(() => {
      fair.lights = fair.strings = 1;
      this.sound('tick', { pitch: 1.4 });
      this.dusk(1, 0.25);
    });
    this.sound('plop', { pitch: 0.5, vol: 0.5 });
    await this.tl.tween(0.5, (k) => (kurt.root.rotation.y = lerp(-0.42, 2.3, k)), ease.inOutCubic);
    await this.wait(0.7);
    void this.tl.tween(0.7, (k) => (kurt.root.rotation.y = lerp(2.3, -0.5, k)), ease.inOutCubic);
    await this.camHome(1.3);
  }

  /** The colour comes back all at once. */
  private spill(c: Cube): void {
    const at = c.mesh.getWorldPosition(V()).add(V(0, 0.6, 1.6));
    const p0 = c.mesh.position.clone();
    this.glow.emit(at, { count: 90, jitter: 0.5, spread: 5, vel: V(0, 3, 2), colors: [c.color, '#ffffff', c.color], size: [0.2, 0.55], life: [0.5, 1.2], gravity: -9, drag: 1 });
    this.bits.emit(at, { count: 70, jitter: 0.4, spread: 6, vel: V(0, 5, 2), colors: [c.color, '#ffffff'], size: [0.12, 0.26], life: [0.9, 1.9], gravity: -14, drag: 0.8 });
    this.sound('splat', { pitch: 1.2 });
    this.sound('sparkle', { delay: 0.1 });
    void this.tl.tween(0.6, (k) => {
      c.box.drained = 1 - clamp(k);
      c.mesh.position.lerpVectors(p0, c.home, clamp(k));
      this.bat.tint(this.was, 1 - clamp(k * 2));
      c.mesh.scale.setScalar(0.94 + 0.06 * k + Math.sin(k * Math.PI) * 0.12);
      c.mesh.rotation.z = Math.sin(k * 20) * 0.12 * (1 - k);
    }, ease.outCubic).then(() => this.home.hold(c, false));
  }

  /** The others. They live in the houses behind him. */
  private others(): void {
    const c = document.createElement('canvas');
    c.width = 256;
    c.height = 96;
    const g = c.getContext('2d')!;
    for (const x of [74, 182]) {
      g.fillStyle = '#ffe14a';
      g.beginPath();
      g.ellipse(x, 48, 40, 44, 0, 0, 7);
      g.fill();
      // they're looking at Kurt
      g.fillStyle = '#0a0714';
      g.beginPath();
      g.ellipse(x - 8, 56, 13, 21, 0, 0, 7);
      g.fill();
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const ahead = LOOK_AT.clone().sub(LOOK_BACK).setY(0).normalize();
    const up = V(0, 1, 0);
    const to = V();
    // (only the windows that the camera sees; the first ones to open their eyes are right behind him)
    const seen = this.home.fair.town.panes
      .map((p) => ({ p, off: to.set(p.x, 0, p.z).sub(LOOK_BACK).setY(0).normalize().dot(ahead) }))
      .filter((q) => q.off > 0.86)
      .sort((a, b) => b.off - a.off + rand(-0.03, 0.03));
    this.eyes = seen.map(({ p }) => ({
      at: V(p.x, p.y + rand(-0.12, 0.2), p.z),
      turn: new THREE.Quaternion().setFromAxisAngle(up, p.yaw).multiply(new THREE.Quaternion().setFromAxisAngle(V(0, 0, 1), rand(-0.1, 0.1))),
      w: p.w * rand(1.05, 1.35), open: 0, want: 0, blink: rand(0.6, 3),
    }));
    const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: new THREE.Color(1.8, 1.6, 1.15), fog: false });
    this.stare = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 0.375), mat, Math.max(1, this.eyes.length));
    this.stare.frustumCulled = false;
    this.stare.visible = false;
    this.stare.userData.noShadow = true;
    this.set.add(this.stare);
  }

  protected update(dt: number): void {
    const bat = this.bat;
    bat.update(dt);
    // the sound of its wings: louder when it's close
    this.flapT -= dt * bat.beat * 0.16;
    if (this.flapT < 0 && bat.span > 0.4) {
      this.flapT = 1;
      const d = bat.root.position.distanceTo(this.home.world.camera.position);
      const v = clamp(16 / Math.max(6, d));
      if (v > 0.12) this.sound('flap', { vol: v * 1.3, pitch: rand(0.85, 1.1) });
    }
    if (this.shooing) {
      const k = this.show.kurt3d;
      const t = this.time * 21;
      k.puppet({ armL: [1.5 + Math.sin(t) * 0.75, 0.9, 1], armR: [1.5 - Math.sin(t) * 0.75, 0.9, 1], lean: 0.24, roll: Math.sin(t * 0.5) * 0.1, turn: 0, nod: -0.15 });
    } else if (this.show.kurt3d.pose) this.show.kurt3d.puppet(null);
    if (!this.stare) return;
    let any = false;
    this.eyes.forEach((e, i) => {
      e.blink -= dt;
      if (e.blink < -0.12) e.blink = rand(1, 4);
      const want = e.blink < 0 ? Math.min(0.06, e.want) : e.want;
      e.open += (want - e.open) * (1 - Math.exp(-dt * 22));
      any ||= e.open > 0.02;
      this.stare!.setMatrixAt(i, M.compose(e.at, e.turn, S.set(e.w, Math.max(0.0001, e.open * e.w), 1)));
    });
    this.stare.instanceMatrix.needsUpdate = true;
    this.stare.visible = any;
  }

  protected tidy(): void {
    const k = this.show.kurt3d;
    if (k.pose) k.puppet(null);
    if (this.cube) this.cube.box.drained = 0;
    this.home.fair.lights = this.home.fair.strings = 1;
    super.tidy();
  }
}
