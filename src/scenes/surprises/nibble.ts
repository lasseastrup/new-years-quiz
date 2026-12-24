import * as THREE from 'three';
import { KURVE } from '../../content/spil/kurve.ts';
import { clamp, ease, lerp, pick, rand } from '../../engine/util.ts';
import type { Cube } from './homes.ts';
import { PaperBat } from './paperbat.ts';
import { Stage3D, V } from './stage3d.ts';

// ─────────────────────────────────────────────────────────────────────────────
//  A slide from 2023 flutters in from the dark, sits down on a cube and drinks
//  its colour. Kurt chases it off. It was the only one, he says. (Behind him
//  the forest is full of eyes.)
// ─────────────────────────────────────────────────────────────────────────────

const GREY = new THREE.Color('#6a6a6e');
/** From here you can see what's in the forest behind Kurt. */
const LOOK_BACK = V(6.2, 5, 14.5);

export class Nibble extends Stage3D {
  private bat = new PaperBat();
  private cube!: Cube;
  private was = new THREE.Color();
  private eyes: { mesh: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>; blink: number; open: number; want: number }[] = [];
  private shooing = 0;
  private flapT = 0;
  private drank = 0;

  protected async script(): Promise<void> {
    const a = this.show.audio;
    const kurt = this.show.kurt3d;
    const cubes = this.home.cubes();
    const free = cubes.filter((c) => !c.used && c.row === 0 && c.col > 0 && c.col < 5);
    this.cube = pick(free.length ? free : cubes.filter((c) => c.row === 0));
    const c = this.cube;
    this.was.copy(c.mesh.material.color);
    const at = c.home.clone();
    const bat = this.bat;
    this.set.add(bat.root);
    this.forest();
    bat.root.position.set(-60, 30, -90);
    bat.update(0);
    this.ready();
    this.home.meter(false);
    a.setIntensity(0.12, 1.2);
    a.duck(false);

    // ── it comes flying ──
    const top = at.clone().add(V(0, 1.15 + 0.96, 0.86));
    const path = new THREE.CatmullRomCurve3([
      V(-46, 26, -80), V(-24, 17, -34), V(9, 15, -10), V(17, 11, 6), V(6, 7.5, 15.5), V(-3.5, 9, 12), V(at.x - 1.5, at.y + 4.6, 5), top,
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
      bat.aim(dir, bank, 1 - ease.inOutSine(sit), V(0, 0, 1));
      bat.span = lerp(1, 0.16, sit);
      bat.beat = lerp(13, 6, sit);
    }, ease.linear);
    this.sound('plop', { pitch: 0.7, vol: 0.8 });
    this.wobble(c, 0.3);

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
    this.home.hold(c, true);
    this.sound('paper', { pitch: 0.8 });
    await this.tl.tween(0.45, (k) => (bat.bend = k * 3.05), ease.outBack);
    bat.look('^');
    const m = c.mesh.material;
    for (let i = 0; i < 4; i++) {
      this.sound('gnaw', { pitch: 0.6 + i * 0.07, vol: 0.9 });
      this.sound('plop', { pitch: 1.6 - i * 0.18, delay: 0.16, vol: 0.6 });
      await this.tl.tween(0.36, (k) => {
        bat.gulp = 1 - k;
        this.drank = (i + k) / 4;
        m.color.lerpColors(this.was, GREY, this.drank);
        m.emissive.setScalar(lerp(1, 0.3, this.drank));
        bat.tint(this.was, this.drank);
        c.mesh.scale.setScalar(1 - Math.sin(k * Math.PI) * 0.05 - this.drank * 0.06);
      }, ease.linear);
    }
    bat.gulp = -1;

    // ── Kurt sees it ──
    kurt.setMood('wow', 4);
    kurt.bounce();
    const near = V(at.x + 4.3, at.y - 2.6, 3.2);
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
    const away = new THREE.CatmullRomCurve3([bat.root.position.clone(), top.clone().add(V(1.5, 1.6, 2.2)), near.clone().add(V(-0.6, 4.4, 0.8)), V(at.x + 9, 13, 2), V(-6, 20, -14), V(-38, 22, -52), V(-70, 14, -95)]);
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
    void this.cam(LOOK_BACK, V(33, 6.6, -34), 1.3);
    void this.tl.tween(1.2, (k) => {
      kurt.root.position.lerpVectors(near, from, k);
      kurt.root.rotation.y = lerp(-1.25, -0.42, k);
    }, ease.inOutCubic);
    kurt.eyeLook.set(0, 0);
    this.dusk(0.6, 1.2);
    await this.wait(1.1);
    // behind him, one pair after the other
    for (const [i, e] of this.eyes.entries()) {
      void this.wait(i * 0.13 + rand(0, 0.1)).then(() => {
        e.want = 1;
        if (i % 3 === 0) this.sound('tick', { pitch: 0.5, vol: 0.35 });
      });
    }
    await line;
    await this.wait(0.7);
    // he turns round – and there's nothing
    for (const e of this.eyes) e.want = 0;
    this.dusk(1, 0.5);
    this.sound('plop', { pitch: 0.5, vol: 0.5 });
    await this.tl.tween(0.5, (k) => (kurt.root.rotation.y = lerp(-0.42, 2.3, k)), ease.inOutCubic);
    await this.wait(0.7);
    void this.tl.tween(0.7, (k) => (kurt.root.rotation.y = lerp(2.3, -0.5, k)), ease.inOutCubic);
    await this.camHome(1.3);
  }

  /** The colour comes back all at once. */
  private spill(c: Cube): void {
    const m = c.mesh.material;
    const at = c.mesh.getWorldPosition(V()).add(V(0, 0.6, 1.6));
    this.glow.emit(at, { count: 90, jitter: 0.5, spread: 5, vel: V(0, 3, 2), colors: [c.color, '#ffffff', c.color], size: [0.2, 0.55], life: [0.5, 1.2], gravity: -9, drag: 1 });
    this.bits.emit(at, { count: 70, jitter: 0.4, spread: 6, vel: V(0, 5, 2), colors: [c.color, '#ffffff'], size: [0.12, 0.26], life: [0.9, 1.9], gravity: -14, drag: 0.8 });
    this.sound('splat', { pitch: 1.2 });
    this.sound('sparkle', { delay: 0.1 });
    void this.tl.tween(0.6, (k) => {
      m.color.lerpColors(GREY, this.was, clamp(k));
      m.emissive.setScalar(lerp(0.3, 1, clamp(k)));
      this.bat.tint(this.was, 1 - clamp(k * 2));
      c.mesh.scale.setScalar(0.94 + 0.06 * k + Math.sin(k * Math.PI) * 0.12);
      c.mesh.rotation.z = Math.sin(k * 20) * 0.12 * (1 - k);
    }, ease.outCubic).then(() => this.home.hold(c, false));
  }

  private wobble(c: Cube, amount: number): void {
    const y = c.home.y;
    this.home.hold(c, true);
    void this.tl.tween(0.5, (k) => (c.mesh.position.y = y - Math.sin(k * Math.PI * 2) * amount * (1 - k)), ease.linear).then(() => this.home.hold(c, false));
  }

  /** The others. They're waiting in the forest. */
  private forest(): void {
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
      g.ellipse(x - 12, 54, 13, 21, 0, 0, 7);
      g.fill();
    }
    const map = new THREE.CanvasTexture(c);
    map.colorSpace = THREE.SRGBColorSpace;
    const geo = new THREE.PlaneGeometry(2.7, 1);
    for (let i = 0; i < 17; i++) {
      const mat = new THREE.MeshBasicMaterial({ map, transparent: true, depthWrite: false, color: new THREE.Color(1.7, 1.55, 1.2), fog: false });
      const mesh = new THREE.Mesh(geo, mat);
      // at the edge of the trees, spread over the part of the forest that the camera sees
      const a = lerp(0.2, 1.08, (i + rand(0.1, 0.9)) / 17);
      const r = rand(60, 65);
      const b = LOOK_BACK.x * Math.sin(a) - LOOK_BACK.z * Math.cos(a);
      const d = -b + Math.sqrt(b * b - (LOOK_BACK.x ** 2 + LOOK_BACK.z ** 2 - r * r));
      mesh.position.set(LOOK_BACK.x + Math.sin(a) * d, rand(2, 8.5), LOOK_BACK.z - Math.cos(a) * d);
      mesh.lookAt(LOOK_BACK);
      mesh.rotateZ(rand(-0.14, 0.14));
      const s = rand(1.5, 2.4);
      mesh.scale.set(s, 0.001, s);
      mesh.userData.s = s;
      this.set.add(mesh);
      this.eyes.push({ mesh, blink: rand(0.6, 3), open: 0, want: 0 });
    }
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
    for (const e of this.eyes) {
      e.blink -= dt;
      if (e.blink < -0.12) e.blink = rand(1, 4);
      const want = e.blink < 0 ? 0.06 : e.want;
      e.open += (want - e.open) * (1 - Math.exp(-dt * 22));
      e.mesh.scale.y = Math.max(0.001, e.open * (e.mesh.userData.s as number));
      e.mesh.visible = e.open > 0.02;
    }
  }

  protected tidy(): void {
    const k = this.show.kurt3d;
    if (k.pose) k.puppet(null);
    if (this.cube) {
      this.cube.mesh.material.color.copy(this.was);
      this.cube.mesh.material.emissive.setScalar(1);
    }
    super.tidy();
  }
}
